'use strict';

/**
 * Featured servers – the Minecraft servers Hammer Launcher recommends on its start page. The team manages the list
 * with /featured (src/commands/featured.js); the launcher reads it from the website: GET /api/launcher/featured
 * (src/web/launcher.js, handed over by src/features/website.js).
 *
 *   db.guild(id).featuredServers = [{ id, name, address, description, tags, icon, mc, loader, pack, addedBy, addedAt, updatedAt? }]
 *     (a partner's Minecraft server – src/features/partners.js – is one of them, with the tag „partner”; a streamer's
 *     own server too, with the tag „streamer”)
 *     id – from the name ("hammer-smp") · address – host or host:port, lowercase · tags – up to 6 short words
 *     special – „Serwer specjalny” (true | left out): ticked in the panel at a partner's Minecraft server – always above the
 *     others, with a golden frame in the launcher; it takes no turns, the bumps go on under it
 *     icon – an https picture or null · mc – "1.21.4" or null · loader – one of LOADERS or null · pack – a Modrinth slug / id or null
 *
 * Bumps („podbicie”): the servers take turns at the top of the launcher's list, so every one of them gets its time
 * there. Time is cut into slots of BUMP_HOURS (2 h, counted from the Unix epoch: every even UTC hour); each new slot
 * puts the next server of the cycle on top. The cycle is the order the servers were added in (addedAt, then id), so a
 * server added later joins the end of the round and nobody else moves; a removed one simply drops out, and when it was
 * the one on top, the next one of the cycle takes over at once. Which server is on top is kept in
 *   db.guild(id).featuredBump = { id, addedAt, slot }   (slot = Math.floor(time / BUMP_MS) of the moment it got there)
 * and moved on lazily, when the list is asked for (bump()). With fewer than two servers there is no turn (null).
 * Special servers are not in the cycle: they stand above it all the time (two or more of them change places among
 * themselves every slot, so each is first equally often).
 */

const db = require('../lib/db');
const { UserError } = require('../lib/utils');

const LOADERS = ['fabric', 'quilt', 'forge', 'neoforge', 'vanilla'];
const MAX_SERVERS = 100; // (the owner, 1 January – it was 25; the launcher's own limit is the same, launcher-contracts.test.js)
const MAX_TAGS = 6;
const LIMITS = { name: 40, description: 200, tag: 20, icon: 300, pack: 200 };
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MC_VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/;

const BUMP_HOURS = 2;
const BUMP_MS = BUMP_HOURS * 60 * 60 * 1000;

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const list = (guildId) => db.guild(guildId).featuredServers;
const find = (guildId, id) => list(guildId).find((s) => s.id === id) ?? null;

/** "Play.Example.pl:25566" → "play.example.pl:25566". Throws a UserError when it isn't host or host:port. */
function parseAddress(raw) {
  const bad = () => new UserError('Podaj adres serwera jako **host** albo **host:port**, np. `mc.hammershop.pl` albo `mc.hammershop.pl:25566` – bez `https://` i bez spacji.');
  const text = String(raw ?? '').trim().toLowerCase();
  const m = /^([^:\s/]+)(?::(\d{1,5}))?$/.exec(text);
  if (!m) throw bad();
  const [, host, port] = m;
  const labels = host.split('.');
  // A name people can reach: a domain (mc.example.pl) or an IPv4 address – "localhost" or a lone word is a typo here.
  if (host.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l))) throw bad();
  if (labels.every((l) => /^\d+$/.test(l)) && !(labels.length === 4 && labels.every((l) => Number(l) <= 255))) throw bad();
  if (port !== undefined && !(Number(port) >= 1 && Number(port) <= 65_535)) throw new UserError('Port serwera musi być liczbą od 1 do 65535.');
  return port === undefined ? host : `${host}:${Number(port)}`;
}

/** The icon must be an https picture address – http, data: and anything else is refused. */
function parseIcon(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let url = null;
  try {
    url = new URL(text);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password || text.length > LIMITS.icon) {
    throw new UserError(`Ikona musi być adresem obrazka zaczynającym się od \`https://\` (najwyżej ${LIMITS.icon} znaków).`);
  }
  return url.href;
}

/** A Modrinth project id or slug – exactly what Hammer Launcher takes (hammer-launcher/src/main/invite.js → PACK). */
const PACK = /^[0-9A-Za-z][\w.+!-]{2,63}$/;

/**
 * The modpack: its Modrinth slug or id ("fabulously-optimized"), or a link to it on modrinth.com (the slug is taken from
 * it). Anything else – a pack's display name with spaces, another site – the launcher could not install, so it is
 * refused here instead of being dropped there without a word.
 */
function parsePack(raw) {
  const text = clean(raw);
  if (!text) return null;
  const link = /^(?:https?:\/\/)?(?:www\.)?modrinth\.com\/(?:modpack|project)\/([^/?#\s]+)/i.exec(text);
  const id = link ? link[1] : text;
  if (!PACK.test(id)) throw new UserError('Paczkę modów podaj jako link z Modrinth (`https://modrinth.com/modpack/…`) albo jej skrót z tego linku, np. `fabulously-optimized` – sama nazwa paczki ze spacjami nie wystarczy.');
  return id;
}

/** "Survival, PvP ,  survival" → ['survival', 'pvp'] */
function parseTags(raw) {
  const tags = [...new Set(String(raw ?? '').split(',').map((t) => clean(t).toLowerCase()).filter(Boolean))];
  if (tags.length > MAX_TAGS) throw new UserError(`Podaj najwyżej ${MAX_TAGS} tagów, oddzielonych przecinkami.`);
  const long = tags.find((t) => t.length > LIMITS.tag);
  if (long) throw new UserError(`Tag „${long.slice(0, 30)}” jest za długi – najwyżej ${LIMITS.tag} znaków.`);
  return tags;
}

/** "Hammer SMP ⚒" → "hammer-smp" (and "hammer-smp-2" when taken). */
function newId(guildId, name) {
  const base =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ł/g, 'l')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'serwer';
  let id = base;
  for (let n = 2; find(guildId, id); n += 1) id = `${base}-${n}`;
  return id;
}

/**
 * The fields, checked and tidied → the entry as it is stored (without its id and who added it) – a UserError says what
 * is wrong. except: the id of the entry being changed (its own address is no clash, and it needs no free place).
 */
function check(guildId, { name, address, description, tags = null, icon = null, mc = null, loader = null, pack = null, special = false }, { except = null } = {}) {
  const servers = list(guildId);
  const entry = {
    name: clean(name),
    address: parseAddress(address),
    description: clean(description),
    tags: parseTags(tags),
    icon: parseIcon(icon),
    mc: clean(mc) || null,
    loader: clean(loader).toLowerCase() || null,
    pack: parsePack(pack),
    special: special === true,
  };
  if (!entry.name || entry.name.length > LIMITS.name) throw new UserError(`Nazwa serwera musi mieć od 1 do ${LIMITS.name} znaków.`);
  if (!entry.description || entry.description.length > LIMITS.description) throw new UserError(`Opis musi mieć od 1 do ${LIMITS.description} znaków.`);
  if (entry.mc && !MC_VERSION.test(entry.mc)) throw new UserError('Wersję Minecrafta podaj jako same liczby, np. `1.21.4` albo `1.20`.');
  if (entry.loader && !LOADERS.includes(entry.loader)) throw new UserError(`Nieznany loader. Do wyboru: ${LOADERS.join(', ')}.`);
  if (entry.pack && entry.pack.length > LIMITS.pack) throw new UserError(`Paczka może mieć najwyżej ${LIMITS.pack} znaków.`);
  const same = servers.find((s) => s.address === entry.address && s.id !== except);
  if (same) throw new UserError(`Serwer **${entry.address}** jest już na liście polecanych jako **${same.name}** – usuń go najpierw, jeśli chcesz dodać go od nowa.`);
  if (!servers.some((s) => s.id === except) && servers.length >= MAX_SERVERS) throw new UserError(`Na liście polecanych może być najwyżej ${MAX_SERVERS} serwerów – usuń któryś, żeby dodać nowy.`);
  return entry;
}

/** Adds a server to the list (checked first – a UserError says what is wrong). → the new entry. */
function add(guildId, fields) {
  const entry = check(guildId, fields);
  const server = { id: newId(guildId, entry.name), ...entry, addedBy: fields.addedBy ?? null, addedAt: Date.now() };
  list(guildId).push(server);
  db.save();
  return server;
}

/** Changes a server in place – the same checks, the same id and place on the list. → the entry, or null when there is none. */
function update(guildId, id, fields) {
  const server = find(guildId, id);
  if (!server) return null;
  Object.assign(server, check(guildId, fields, { except: id }), { updatedAt: Date.now() });
  db.save();
  return server;
}

/** → the removed entry, or null when there was no such server. */
function remove(guildId, id) {
  const g = db.guild(guildId);
  const server = find(guildId, id);
  if (!server) return null;
  g.featuredServers = g.featuredServers.filter((s) => s.id !== id);
  db.save();
  return server;
}

/** The list as the launcher gets it – exactly the fields of the API, nothing about who added what. */
const publicList = (guildId) =>
  list(guildId).map((s) => ({
    id: s.id,
    name: s.name,
    address: s.address,
    description: s.description,
    tags: [...(s.tags ?? [])],
    icon: s.icon ?? null,
    mc: s.mc ?? null,
    loader: s.loader ?? null,
    pack: s.pack ?? null,
    ...(s.special === true && { special: true }),
  }));

/* ── bumps: every BUMP_HOURS the next server of the cycle stands first ── */

/** The order of the turns: the oldest server first (addedAt, then id – the same order however the list was edited). */
const before = (a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cycle = (guildId) => list(guildId).filter((s) => s.special !== true).sort(before);
/** The special servers in the order they stand in now: the first place goes round among them, one per slot. */
function specials(guildId, now = Date.now()) {
  const all = list(guildId).filter((s) => s.special === true).sort(before);
  const from = all.length ? ((slotOf(now) % all.length) + all.length) % all.length : 0;
  return [...all.slice(from), ...all.slice(0, from)];
}
const slotOf = (time) => Math.floor(time / BUMP_MS);
/** „co 2 godziny” – how often the server on top changes, in words (the panel, Hammer AI and /featured say it). */
const BUMP_EVERY = BUMP_HOURS === 1 ? 'co godzinę' : `co ${BUMP_HOURS} ${BUMP_HOURS % 10 >= 2 && BUMP_HOURS % 10 <= 4 && (BUMP_HOURS % 100 < 12 || BUMP_HOURS % 100 > 14) ? 'godziny' : 'godzin'}`;

/**
 * The server on top now: { server, at, next } (at / next – when this turn began and when the next one comes, ms) –
 * null when there are fewer than two servers to take turns (special ones do not). Moves the kept pointer on by the slots that passed since it was last
 * asked; the very first turn starts at the server the slot number points to (not always the oldest one).
 */
function bump(guildId, now = Date.now()) {
  const servers = cycle(guildId);
  const n = servers.length;
  if (n < 2) return null;
  const slot = slotOf(now);
  const g = db.guild(guildId);
  const was = g.featuredBump && Number.isFinite(g.featuredBump.slot) ? g.featuredBump : null;
  let index;
  if (!was) index = ((slot % n) + n) % n;
  else {
    const steps = Math.max(0, slot - was.slot); // (a clock that went back changes nothing)
    const place = servers.findIndex((s) => s.id === was.id);
    if (place >= 0) index = (place + steps) % n;
    else {
      // The server on top left the list: the one after it in the cycle takes over now (it would have been next anyway).
      const after = servers.findIndex((s) => before(s, { id: String(was.id ?? ''), addedAt: Number(was.addedAt) || 0 }) > 0);
      index = ((after < 0 ? 0 : after) + Math.max(0, steps - 1)) % n;
    }
  }
  const server = servers[index];
  const since = Math.max(slot, was?.slot ?? slot);
  if (was?.id !== server.id || was?.slot !== since) {
    g.featuredBump = { id: server.id, addedAt: server.addedAt ?? 0, slot: since };
    db.save();
  }
  return { server, at: slot * BUMP_MS, next: (slot + 1) * BUMP_MS };
}

/**
 * The list as GET /api/launcher/featured answers it: the servers in the order of the turns – the one on top first,
 * then the ones whose turn comes next – each with `bumped` (true only for the first), and when that turn began and
 * when the next one comes (ISO 8601; null without a turn, i.e. with fewer than two servers). A launcher that knows
 * nothing about bumps (1.0.9) still shows the servers in this order.
 * Special servers („Serwer specjalny”) come before all of them, `special: true` on each.
 * knowsSpecial: false – for a launcher older than that (2.0.7 and before), which puts the server marked `bumped` first by
 * itself: with a special server on the list it gets no mark and no times, so it keeps the order as sent.
 */
function launcherList(guildId, now = Date.now(), { knowsSpecial = true } = {}) {
  const top = bump(guildId, now);
  const above = specials(guildId, now).map((s) => s.id);
  const order = cycle(guildId).map((s) => s.id);
  const first = top ? order.indexOf(top.server.id) : 0;
  const rank = (id) => (above.includes(id) ? above.indexOf(id) - above.length : (order.indexOf(id) - first + order.length) % order.length);
  const mark = Boolean(top) && (knowsSpecial || !above.length);
  // (without a turn and without a special one the order stays the one of the list)
  const servers = top || above.length ? publicList(guildId).sort((a, b) => rank(a.id) - rank(b.id)) : publicList(guildId);
  if (!mark) return { servers: servers.map((s) => ({ ...s, bumped: false })), bumpedAt: null, nextBumpAt: null };
  return {
    servers: servers.map((s) => ({ ...s, bumped: s.id === top.server.id })),
    bumpedAt: new Date(top.at).toISOString(),
    nextBumpAt: new Date(top.next).toISOString(),
  };
}

module.exports = { LOADERS, MAX_SERVERS, MAX_TAGS, LIMITS, BUMP_HOURS, BUMP_MS, BUMP_EVERY, list, find, check, add, update, remove, publicList, bump, launcherList, parseAddress, parseIcon, parseTags, parsePack };
