'use strict';

/**
 * The multiplayer server list of an instance. It lives in the game's own servers.dat (plain NBT:
 * { servers: [ { name, ip, icon?, acceptTextures?, hidden? … } ] }), so a server added in the launcher shows up in
 * the game and the other way round. Entries are changed in place – icons and fields the launcher does not know
 * stay as they are. "Hidden" entries (the game's history of direct connections) are never shown and never touched.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readNbt, writeNbt, tag, get, text, number } = require('./nbt');
const { parseAddress } = require('./launch');
const { replaceFile } = require('./store');

const FILE = 'servers.dat';
const MAX_NAME = 48;
const MAX_ICON = 256 * 1024; // base64 characters; the game's icons are 64×64 PNGs of a few kB

/** "mc.example.pl" or "mc.example.pl:25570" – trimmed and checked; throws a Polish message otherwise. */
function cleanAddress(address) {
  const raw = String(address ?? '').trim();
  const parsed = raw.length <= 260 ? parseAddress(raw) : null;
  const hostOk = parsed && parsed.ip.length <= 253 && /^[\p{L}\p{N}_]([\p{L}\p{N}._-]*[\p{L}\p{N}_])?$/u.test(parsed.ip) && !parsed.ip.includes('..');
  if (!hostOk || parsed.port < 1 || parsed.port > 65535) throw new Error('Podaj poprawny adres serwera, np. mc.hammershop.pl albo 192.168.1.10:25565.');
  return /:\d+$/.test(raw) ? `${parsed.ip}:${parsed.port}` : parsed.ip;
}

function cleanName(name, fallback) {
  const cleaned = String(name ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (cleaned.length > MAX_NAME) throw new Error(`Nazwa serwera może mieć najwyżej ${MAX_NAME} znaków.`);
  return cleaned || fallback;
}

const isHidden = (entry) => Boolean(number(get(entry, 'hidden')));

/**
 * servers.dat as tags: { root, entries } – a new empty list when the file is missing or damaged (like the game).
 * A file that is there but cannot be read right now (held by another program, no permission) is not "empty": saving
 * a change then would replace the player's whole list with one entry, so that is an error – unless `lenient` (reading only).
 */
function load(instance, { lenient = false } = {}) {
  let root = null;
  let bytes = null;
  try {
    bytes = fs.readFileSync(path.join(instance.dir, FILE));
  } catch (err) {
    if (err.code !== 'ENOENT' && !lenient) throw new Error('Nie udało się odczytać listy serwerów – plik servers.dat jest teraz zajęty przez inny program. Spróbuj ponownie za chwilę.', { cause: err });
  }
  try {
    root = bytes ? readNbt(bytes) : null;
  } catch {
    root = null;
  }
  root ??= Object.assign(tag.compound(), { name: '', gzipped: false });
  let list = get(root, 'servers');
  if (list?.type !== 'list' || (list.value.length && list.elementType !== 'compound')) {
    list = tag.list('compound');
    root.value.set('servers', list);
  }
  return { root, list };
}

/** Writes the list back: shown servers in their order, then the hidden ones. The old file stays as servers.dat_old. */
function save(instance, { root, list }, shown) {
  const hidden = list.value.filter(isHidden);
  list.elementType = 'compound';
  list.value = [...shown, ...hidden];
  const file = path.join(instance.dir, FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(instance.dir, { recursive: true });
    fs.writeFileSync(tmp, writeNbt(root, { gzip: false }));
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, `${file}_old`);
    } catch {
      // the backup copy is a courtesy – the list is still saved
    }
    replaceFile(tmp, file); // (tried again a few times when Windows says the file is busy for a moment)
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    // Only a locked or read-only file is about another program – anything else is our fault, so say it plainly.
    const locked = ['EBUSY', 'EPERM', 'EACCES'].includes(err.code);
    throw new Error(
      locked
        ? `Nie udało się zapisać listy serwerów (${err.code}). Sprawdź, czy plik servers.dat nie jest otwarty w innym programie (np. w grze).`
        : `Nie udało się zapisać listy serwerów (${err.code ?? err.message}). Spróbuj jeszcze raz – a jeśli to się powtarza, zgłoś błąd na naszym Discordzie.`,
      { cause: err },
    );
  }
}

function describe(entry, index) {
  const icon = text(get(entry, 'icon'));
  const textures = number(get(entry, 'acceptTextures'));
  return {
    index,
    name: text(get(entry, 'name')) ?? '',
    address: text(get(entry, 'ip')) ?? '',
    icon: icon && icon.length <= MAX_ICON && /^[A-Za-z0-9+/=]+$/.test(icon) ? `data:image/png;base64,${icon}` : null,
    acceptTextures: textures == null ? null : Boolean(textures),
  };
}

const shownOf = (list) => list.value.filter((e) => !isHidden(e));

/** [{ index, name, address, icon (data URL or null), acceptTextures (true / false / null = ask) }] */
function list(instance) {
  return shownOf(load(instance, { lenient: true }).list).map(describe);
}

/** The entry at `index` of the shown servers; `expected` (its address) guards against a list changed by the game. */
function pick(shown, index, expected) {
  const entry = Number.isInteger(index) ? shown[index] : undefined;
  if (!entry || (expected != null && text(get(entry, 'ip')) !== String(expected))) throw new Error('Lista serwerów zmieniła się w międzyczasie – odśwież ją i spróbuj ponownie.');
  return entry;
}

function add(instance, { name, address } = {}) {
  const ip = cleanAddress(address);
  const data = load(instance);
  const shown = shownOf(data.list);
  if (shown.length >= 500) throw new Error('Lista serwerów jest pełna – usuń któryś, żeby dodać nowy.');
  shown.push(tag.compound({ name: tag.string(cleanName(name, ip)), ip: tag.string(ip) }));
  save(instance, data, shown);
  return list(instance);
}

function update(instance, index, patch = {}, expected) {
  const data = load(instance);
  const shown = shownOf(data.list);
  const entry = pick(shown, index, expected);
  // An address that was not touched is not checked again: the game took it as it is (an IPv6 address, a name that
  // ends with a dot), and the form sends it back with every change of the name.
  if (patch.address !== undefined && String(patch.address) !== text(get(entry, 'ip'))) {
    const ip = cleanAddress(patch.address);
    if (ip !== text(get(entry, 'ip'))) {
      entry.value.set('ip', tag.string(ip));
      entry.value.delete('icon'); // the icon belonged to the old address; the game fetches the new one
    }
  }
  if (patch.name !== undefined) entry.value.set('name', tag.string(cleanName(patch.name, text(get(entry, 'ip')) ?? '')));
  save(instance, data, shown);
  return list(instance);
}

function remove(instance, index, expected) {
  const data = load(instance);
  const shown = shownOf(data.list);
  shown.splice(shown.indexOf(pick(shown, index, expected)), 1);
  save(instance, data, shown);
  return list(instance);
}

function move(instance, from, to) {
  const data = load(instance);
  const shown = shownOf(data.list);
  const entry = pick(shown, from);
  if (!Number.isInteger(to) || to < 0 || to >= shown.length) throw new Error('Nie można przenieść serwera w to miejsce.');
  shown.splice(from, 1);
  shown.splice(to, 0, entry);
  save(instance, data, shown);
  return list(instance);
}

/**
 * Makes the shown list equal to `entries` ([{ name, address }], in that order) – used when a copy from the cloud
 * is taken. A server that stays (same address) keeps its icon and resource-pack choice; entries with a bad
 * address are left out – unless this instance has a server under exactly that address already (the game was
 * less strict). Returns true when the list changed – an equal list is not written again.
 */
function replace(instance, entries) {
  const data = load(instance);
  const shown = shownOf(data.list);
  const key = (list) => JSON.stringify(list.map((e) => [text(get(e, 'name')), text(get(e, 'ip'))]));
  const before = key(shown);
  const have = shown.map((entry) => ({ entry, address: text(get(entry, 'ip')) ?? '', used: false }));
  const next = [];
  for (const item of Array.isArray(entries) ? entries.slice(0, 500) : []) {
    const raw = typeof item?.address === 'string' ? item.address : '';
    let ip = null;
    try {
      ip = cleanAddress(item?.address);
    } catch {
      // An address the launcher would not take itself, but the game did (IPv6, a name ending with a dot): the
      // server that is here under exactly that address stays – taking a copy never costs the player a server.
      ip = raw && have.some((x) => !x.used && x.address === raw) ? raw : null;
    }
    if (!ip) continue;
    const name = String(item?.name ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, MAX_NAME) || ip;
    const old = have.find((x) => !x.used && x.address === ip);
    if (old) {
      old.used = true;
      old.entry.value.set('name', tag.string(name));
      next.push(old.entry);
    } else next.push(tag.compound({ name: tag.string(name), ip: tag.string(ip) }));
  }
  if (key(next) === before) return false;
  save(instance, data, next);
  return true;
}

/**
 * Adds the servers of another game folder (the official Minecraft's) that this instance does not have yet.
 * A server is "already here" when its address matches. Names, icons and resource-pack choices come along;
 * hidden entries (the game's history of direct connections) do not.
 * from: a game folder, or the servers.dat itself. Returns { found, added, skipped } – found is false when there is no readable
 * server list.
 */
function theirServers(from) {
  try {
    const list = get(readNbt(fs.readFileSync(path.basename(from) === FILE ? from : path.join(from, FILE))), 'servers');
    return list?.type === 'list' ? list : null;
  } catch {
    return null;
  }
}
/** How many servers a list of another client shows (its hidden entries do not count). */
const countIn = (from) => {
  const theirs = theirServers(from);
  return theirs?.elementType === 'compound' ? theirs.value.filter((e) => String(text(get(e, 'ip')) ?? '').trim() && !isHidden(e)).length : 0;
};
function importFrom(instance, from) {
  const theirs = theirServers(from);
  if (!theirs) return { found: false, added: 0, skipped: 0 };
  const data = load(instance);
  const shown = shownOf(data.list);
  const key = (entry) => String(text(get(entry, 'ip')) ?? '').trim().toLowerCase();
  const have = new Set(shown.map(key));
  let added = 0;
  let skipped = 0;
  for (const entry of theirs.elementType === 'compound' ? theirs.value : []) {
    const address = key(entry);
    if (!address || isHidden(entry)) continue;
    if (have.has(address) || shown.length >= 500) {
      skipped += 1;
      continue;
    }
    have.add(address);
    shown.push(entry);
    added += 1;
  }
  if (added) save(instance, data, shown);
  return { found: true, added, skipped };
}

module.exports = { list, add, update, remove, move, replace, importFrom, countIn, cleanAddress, FILE };
