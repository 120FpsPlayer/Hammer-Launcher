'use strict';

/**
 * „Z innego klienta” – worlds, the game's settings, the server list and packs of any other Minecraft on this computer (Lunar
 * Client, Dawn, Badlion, the official launcher, an instance of CurseForge, Modrinth … – otherclients.js), or of a folder the
 * player picks, copied into an instance one already has. The originals are only read; nothing in the instance is overwritten
 * but options.txt, whose old file stays beside it (official.js).
 *
 * A place = one folder of worlds, whoever plays in it: Lunar, Badlion and the official launcher share .minecraft, so their
 * worlds are shown once. The window gets tokens and descriptions, never paths. No Electron here.
 */

const fsp = require('node:fs/promises');
const path = require('node:path');
const clients = require('./otherclients');
const official = require('./official');
const serverList = require('./servers');
const { walk, isPlainName, explained } = require('./fsutil');

const { SOURCES, partOf, isDir, isFile, keyOf } = clients;
const PACKS = ['resourcepacks', 'shaderpacks'];
const MAX_PLACES = 400;

/** What was found → the places: every folder of worlds (or game folder without worlds) once, with everybody who uses it. */
async function placesOf(found, { minecraft = null } = {}) {
  const places = new Map();
  for (const item of found) {
    if (item.problem && !item.gameDir) continue;
    const saves = partOf(item, 'saves');
    const key = keyOf(saves ?? item.gameDir);
    const part = async (name, there) => {
      const full = partOf(item, name);
      return full && (await there(full)) ? full : null;
    };
    const own = {
      saves: await part('saves', isDir), options: await part('options.txt', async (f) => official.hasOptions({ options: f })), servers: await part('servers.dat', isFile),
      resourcepacks: await part('resourcepacks', isDir), shaderpacks: await part('shaderpacks', isDir),
    };
    const place = places.get(key);
    if (!place) places.set(key, { key, ...own, kinds: [item.kind], names: [item.name], shared: Boolean(item.shared), main: Boolean(minecraft) && keyOf(item.gameDir) === keyOf(minecraft) });
    else {
      for (const [name, value] of Object.entries(own)) place[name] ??= value;
      if (!place.kinds.includes(item.kind)) place.kinds.push(item.kind);
      place.names.push(item.name);
      place.shared ||= Boolean(item.shared);
    }
  }
  const counted = await Promise.all([...places.values()].slice(0, MAX_PLACES).map(async (p) => {
    const packs = async (dir) => (dir ? (await packsIn(dir)).length : 0);
    return { ...p, worldCount: p.saves ? (await worldFolders(p.saves)).length : 0, serverCount: p.servers ? serverList.countIn(p.servers) : 0, packCount: { resourcepacks: await packs(p.resourcepacks), shaderpacks: await packs(p.shaderpacks) } };
  }));
  return counted.filter((p) => p.worldCount || p.serverCount || p.options || p.packCount.resourcepacks || p.packCount.shaderpacks);
}
/** The folders with a level.dat in a saves folder. */
async function worldFolders(saves) {
  const entries = (await fsp.readdir(saves, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && isPlainName(e.name)).slice(0, 300);
  const there = await Promise.all(entries.map(async (e) => (await isFile(path.join(saves, e.name, 'level.dat'))) || isFile(path.join(saves, e.name, 'level.dat_old'))));
  return entries.filter((_, i) => there[i]).map((e) => e.name);
}
/** Packs in a folder: every .zip and every folder. */
async function packsIn(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => isPlainName(e.name) && (e.isDirectory() || (e.isFile() && /\.zip$/i.test(e.name)))).map((e) => ({ name: e.name, dir: e.isDirectory() }));
}

/** Copies the packs the instance does not have yet. → { copied, skipped } */
async function copyPacks(from, to, { onProgress } = {}) {
  const list = await packsIn(from);
  const files = [];
  let skipped = 0;
  let copied = 0;
  for (const pack of list) {
    if (await fsp.lstat(path.join(to, pack.name)).then(() => true, () => false)) {
      skipped += 1;
      continue;
    }
    copied += 1;
    if (!pack.dir) files.push({ path: path.join(from, pack.name), rel: pack.name, size: (await fsp.lstat(path.join(from, pack.name))).size });
    else await walk(path.join(from, pack.name), (f) => files.push({ path: f.path, rel: `${pack.name}/${f.rel}`, size: f.size }), { followRoot: false });
  }
  const total = files.reduce((sum, f) => sum + f.size, 0);
  await fsp.mkdir(to, { recursive: true });
  const free = await fsp.statfs(to).then((s) => s.bavail * s.bsize, () => Infinity);
  if (total > free) throw new Error('Za mało miejsca na dysku, żeby skopiować paczki.');
  let done = 0;
  onProgress?.({ done, total });
  for (const f of files) {
    const target = path.join(to, ...f.rel.split('/'));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.copyFile(f.path, target);
    done += f.size;
    onProgress?.({ done: Math.min(done, total), total });
  }
  return { copied, skipped };
}

/**
 * places: where to look (otherclients.roots()). The answers of list() and pick() are for one instance: its own folder is left out.
 */
function createBringer({ places = clients.roots() } = {}) {
  const known = new Map(); // token → place
  let counter = 0;

  const view = (list) => list.map((p) => {
    const token = `b${Date.now().toString(36)}${(counter += 1).toString(36)}`;
    known.set(token, p);
    while (known.size > MAX_PLACES * 5) known.delete(known.keys().next().value);
    return {
      token, kinds: p.kinds, sources: p.kinds.map((k) => SOURCES[k] ?? k), name: p.main || (p.shared && p.names.length > 1) ? null : p.names[0], main: p.main, shared: p.shared || p.names.length > 1,
      worlds: p.worldCount, servers: p.serverCount, options: Boolean(p.options), resourcepacks: p.packCount.resourcepacks, shaderpacks: p.packCount.shaderpacks,
    };
  });
  const need = (token) => {
    const place = known.get(String(token));
    if (!place) throw new Error('Ta lista jest już nieaktualna – otwórz okno jeszcze raz.');
    return place;
  };
  /** The places but the instance's own folder; the one with the most worlds first, the shared .minecraft before the rest. */
  const forInstance = async (found, instance) => {
    const list = await placesOf(found, places);
    const mine = keyOf(path.join(instance.dir, 'saves'));
    return view(list.filter((p) => p.key !== mine).sort((a, b) => b.main - a.main || (b.worldCount > 0) - (a.worldCount > 0)));
  };

  return {
    /** Everything there is to bring over: [{ token, kinds, sources, name, main, shared, worlds, servers, options, … }]. */
    list: async (instance) => forInstance(await clients.scan(places), instance),
    /** The same for a folder the player picked. */
    pick: async (instance, dir) => forInstance(await clients.readFolder(dir, places), instance),
    /** The worlds of one place, like worlds.list. */
    worlds: async (token) => official.listWorlds({ saves: need(token).saves }),
    copyWorld: (instance, token, folder, opts) => official.copyWorld(instance, { saves: need(token).saves }, folder, opts),
    options: (instance, token) => official.importOptions(instance, { options: need(token).options }),
    servers: (instance, token) => {
      const { servers } = need(token);
      return servers ? serverList.importFrom(instance, servers) : { found: false, added: 0, skipped: 0 };
    },
    /** kind: 'resourcepacks' | 'shaderpacks' → { copied, skipped } */
    packs: async (instance, token, kind, opts) => {
      const from = PACKS.includes(kind) ? need(token)[kind] : null;
      return from ? explained('Nie udało się skopiować paczek', () => copyPacks(from, path.join(instance.dir, kind), opts)) : { copied: 0, skipped: 0 };
    },
    has: (token) => known.has(String(token)),
  };
}

module.exports = { createBringer, placesOf, copyPacks, PACKS };
