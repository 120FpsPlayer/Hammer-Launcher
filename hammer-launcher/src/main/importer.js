'use strict';

/**
 * Import z innych launcherów i klientów: an instance of another launcher – or what one plays in Lunar Client, Dawn, Badlion … –
 * becomes a Hammer instance: the same Minecraft version and loader, and a copy of its mods, settings, worlds, resource and
 * shader packs, options.txt and server list (the player picks which). The originals are only read, never changed or moved.
 *
 * Where everything is found and how it is read: otherclients.js. Everything there is data from outside: names are cut and
 * cleaned, versions checked against the real version lists, and only the listed folders and files are copied – links are
 * never followed. Worlds, settings and packs into an instance one already has: bring.js. No Electron here.
 */

const fsp = require('node:fs/promises');
const path = require('node:path');
const { walk, dirSize, fileReason } = require('./fsutil');
const { LOADERS } = require('./instances');
const clients = require('./otherclients');

const { SOURCES, PARTS, MAX_INSTANCES, partOf, playersMod, isDir, isFile, line } = clients;
const LOADER_NAMES = { vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };
/** The picture of the new instance (assets of the launcher's own icons). */
const ICONS = { curseforge: 'nether', prism: 'diamond', multimc: 'pickaxe', polymc: 'pickaxe', modrinth: 'creeper', lunar: 'end', dawn: 'star', feather: 'star', badlion: 'sword', labymod: 'rocket', norisk: 'sword', oneclient: 'rocket' };
const MC = /^[0-9A-Za-z][\w.\-+ ]{0,39}$/;

/** What the window gets for one instance found – never its path beyond the folder's own name. */
function describe(found) {
  return {
    kind: found.kind, source: SOURCES[found.kind] ?? found.kind, name: found.name, folder: line(path.basename(found.dir), 60), mc: found.mc, loader: found.loader, loaderName: LOADER_NAMES[found.loader] ?? null, loaderVersion: found.loaderVersion,
    mods: found.mods, worlds: found.worlds, ask: Boolean(found.ask), shared: Boolean(found.shared), problem: found.problem ?? null,
  };
}

/** The parts that are there: { mods: 'dir' | 'file' | null, … }. */
async function partsOf(found) {
  const out = {};
  for (const name of PARTS) {
    const full = partOf(found, name);
    if (!full) out[name] = null;
    else if (/\.(txt|dat)$/.test(name)) out[name] = (await isFile(full)) ? 'file' : null;
    else out[name] = (await isDir(full)) && (await fsp.readdir(full).catch(() => [])).length ? 'dir' : null;
  }
  return out;
}

/**
 * The files to copy: [{ path, rel, size }] from the parts asked for (links are never followed – a link inside counts as
 * not there; the world locks of a running game are left out, and so is a client's own mod).
 */
async function filesToCopy(found, take = PARTS) {
  const files = [];
  for (const name of PARTS) {
    const full = take.includes(name) ? partOf(found, name) : null;
    const stat = full && (await fsp.lstat(full).catch(() => null));
    if (!stat) continue;
    if (stat.isFile()) files.push({ path: full, rel: name, size: stat.size });
    else if (stat.isDirectory()) {
      const mine = (rel) => name !== 'mods' || (found.flatMods ? !rel.includes('/') && playersMod(found, rel) : !(found.skipMods ?? []).includes(rel.toLowerCase()));
      const { partial } = await walk(full, (f) => path.posix.basename(f.rel) !== 'session.lock' && mine(f.rel) && files.push({ path: f.path, rel: `${name}/${f.rel}`, size: f.size }), { followRoot: false });
      if (partial) throw new Error('ta instancja ma za dużo plików');
    }
  }
  return files;
}

/**
 * Copies the files of `found` into the game folder `target` (a new instance): onProgress({ done, total }) in bytes.
 * Returns { files, bytes, servers } – servers: the server list came along.
 */
async function copyInstance(found, target, { onProgress, freeBytes = null, take = PARTS } = {}) {
  const files = await filesToCopy(found, take);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const free = freeBytes ?? (await fsp.statfs(target).then((s) => s.bavail * s.bsize, () => Infinity));
  if (total > free) throw new Error(`na dysku zabrakło miejsca (import potrzebuje około ${Math.max(1, Math.ceil(total / 1024 ** 3))} GB)`);
  let done = 0;
  onProgress?.({ done, total });
  const made = new Set();
  for (const f of files) {
    const to = path.join(target, ...f.rel.split('/'));
    if (!made.has(path.dirname(to))) {
      await fsp.mkdir(path.dirname(to), { recursive: true });
      made.add(path.dirname(to));
    }
    await fsp.copyFile(f.path, to);
    done += f.size;
    onProgress?.({ done: Math.min(done, total), total });
  }
  return { files: files.length, bytes: total, servers: files.some((f) => f.rel === 'servers.dat') };
}

/**
 * The import itself, on top of the launcher's instances: scan() the usual folders, read(dir) a folder picked by hand,
 * install(token, { hammerClient, mc, take, onCreated, onProgress }) the instance the window chose. The window only ever gets
 * tokens and descriptions – the paths stay here. versionsApi checks the game and loader versions first; hammerFits(mc): does
 * Hammer Client run on this Minecraft (a plain Minecraft then becomes Fabric with it).
 */
function createImporter({ instances, versionsApi, places = clients.roots(), hammerFits = () => false }) {
  const found = new Map(); // token → instance found
  let counter = 0;
  const token = (item) => {
    const t = `i${Date.now().toString(36)}${(counter += 1).toString(36)}`;
    found.set(t, item);
    while (found.size > MAX_INSTANCES * 10) found.delete(found.keys().next().value);
    return t;
  };
  const view = (list) => list.map((item) => ({ token: token(item), ...describe(item) }));

  /** Checks the version and loader against the real lists → { loaderVersion, notes } (throws a Polish message). */
  async function check(item) {
    const notes = [];
    let list;
    try {
      list = await versionsApi.minecraftVersions({ snapshots: true });
    } catch {
      throw new Error('Nie udało się sprawdzić wersji Minecrafta – sprawdź internet i spróbuj ponownie.');
    }
    if (!list.some((v) => v.id === item.mc)) throw new Error(`Hammer Launcher nie zna Minecrafta ${item.mc}.`);
    if (item.loader === 'vanilla') return { loaderVersion: null, notes };
    let versions;
    try {
      versions = await versionsApi.loaderVersions(item.loader, item.mc);
    } catch {
      throw new Error(`Nie udało się sprawdzić wersji ${LOADER_NAMES[item.loader]} – sprawdź internet i spróbuj ponownie.`);
    }
    if (!versions.length) throw new Error(`${LOADER_NAMES[item.loader]} nie ma wersji dla Minecrafta ${item.mc}.`);
    if (item.loaderVersion && versions.some((v) => v.version === item.loaderVersion)) return { loaderVersion: item.loaderVersion, notes };
    if (item.loaderVersion) notes.push(`${LOADER_NAMES[item.loader]} ${item.loaderVersion} nie ma na liście wersji – launcher użyje najnowszej zalecanej.`);
    return { loaderVersion: null, notes };
  }

  /** "Nazwa", "Nazwa (2)" … – a name no instance has yet. */
  function freeName(name) {
    const taken = new Set(instances.list().map((i) => i.name));
    const base = name || 'Import';
    if (!taken.has(base)) return base;
    for (let n = 2; ; n += 1) {
      const suffix = ` (${n})`;
      const candidate = `${base.slice(0, 48 - suffix.length)}${suffix}`;
      if (!taken.has(candidate)) return candidate;
    }
  }

  const known = (tok) => {
    const item = found.get(String(tok));
    if (!item) throw new Error('Wybierz instancję jeszcze raz – lista się zmieniła.');
    return item;
  };

  /** What this one has and how much of it: { mods: { size } | null, saves: … } – for the window's list of what comes along. */
  async function parts(tok) {
    const item = known(tok);
    const there = await partsOf(item);
    const out = {};
    for (const name of PARTS) {
      if (!there[name]) out[name] = null;
      else if (there[name] === 'file') out[name] = { size: (await fsp.stat(partOf(item, name)).catch(() => null))?.size ?? 0 };
      else {
        const { size, partial } = await dirSize(partOf(item, name), { maxEntries: 50_000 });
        out[name] = { size, ...(partial && { partial: true }) };
      }
    }
    return out;
  }

  async function install(tok, { hammerClient = true, mc = null, take = PARTS, onCreated, onProgress } = {}) {
    const picked = known(tok);
    if (picked.problem) throw new Error(picked.problem);
    if (!LOADERS.includes(picked.loader)) throw new Error('Hammer Launcher nie obsługuje loadera tej instancji.');
    if (!(await isDir(picked.gameDir))) throw new Error('Tej instancji już nie ma w tamtym folderze.');
    const item = { ...picked };
    if (item.ask) {
      if (mc && !MC.test(String(mc))) throw new Error('Wybierz wersję Minecrafta.');
      if (mc && mc !== item.mc) Object.assign(item, { mc: String(mc), loaderVersion: null });
      if (!item.mc) throw new Error('Wybierz wersję Minecrafta.');
      if (/^(Badlion|LabyMod|Lunar Client|Minecraft)( [\d.]+)?$/.test(item.name)) item.name = `${item.name.replace(/ [\d.]+$/, '')} ${item.mc}`;
    }
    // Hammer Client needs Fabric: a plain Minecraft gets it together with the client
    if (hammerClient && item.loader === 'vanilla' && hammerFits(item.mc)) Object.assign(item, { loader: 'fabric', loaderVersion: null });
    const { loaderVersion, notes } = await check(item);
    const created = instances.create({ name: freeName(item.name), mcVersion: item.mc, loader: item.loader, loaderVersion, icon: ICONS[item.kind] ?? 'grass', optimized: false, hammerClient: Boolean(hammerClient) }, { unfinished: 'copy' });
    onCreated?.(created);
    try {
      const copied = await copyInstance(item, created.dir, { onProgress, take: PARTS.filter((p) => take.includes(p)) });
      const instance = instances.patchInternal(created.id, { unfinished: undefined, importedFrom: { kind: item.kind, name: item.name }, ...(copied.servers ? { serversImported: true } : {}) });
      return { instance, notes, files: copied.files, bytes: copied.bytes };
    } catch (err) {
      await fsp.rm(created.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => null);
      throw new Error(`Nie udało się zaimportować instancji: ${fileReason(err)}.`, { cause: err });
    }
  }

  return {
    /** Everything in the usual folders of the other launchers and clients: [{ token, kind, source, name, mc, loader, … }]. */
    scan: async () => view(await clients.scan(places)),
    /** The instances in a folder the player picked (an instance, a folder of them, a launcher's or a client's folder, .minecraft). */
    read: async (dir) => view(await clients.readFolder(dir, places)),
    /** What the window was shown for a token – null when it is not known (any more). */
    peek: (tok) => (found.has(String(tok)) ? describe(found.get(String(tok))) : null),
    parts,
    install,
  };
}

module.exports = { createImporter, filesToCopy, copyInstance, describe, partsOf, PARTS, SOURCES };
