'use strict';

/**
 * Import z innych launcherów: instances of the CurseForge App, Prism Launcher and MultiMC become Hammer instances –
 * the same Minecraft version and loader, and a copy of their mods, settings, worlds, resource and shader packs,
 * options.txt and server list. The originals are only read, never changed or moved.
 *
 *   CurseForge   <USERPROFILE>\curseforge\minecraft\Instances\<name>\  minecraftinstance.json; the folder is the game
 *   Prism        %APPDATA%\PrismLauncher\instances\<name>\              instance.cfg + mmc-pack.json; the game in
 *                                                                        .minecraft\ (or minecraft\)
 *   MultiMC      the same format as Prism – portable, so its folder is picked by the player
 *
 * Any such folder can also be picked by hand: an instance itself, a folder of instances, or a Prism / MultiMC folder
 * with its instances\ inside. Everything in these folders is data from outside: names are cut and cleaned, versions
 * checked against the real version lists, and only the listed folders and files are copied – links are never
 * followed. No Electron here.
 */

const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { walk, fileReason } = require('./fsutil');
const { LOADERS } = require('./instances');

/** What is copied from the game folder of the other launcher: folders whole, files as they are. */
const COPIED = ['mods', 'config', 'saves', 'resourcepacks', 'shaderpacks', 'options.txt', 'servers.dat'];
const SOURCES = { curseforge: 'CurseForge', prism: 'Prism Launcher', multimc: 'MultiMC' };
const LOADER_NAMES = { vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };
const MAX_INSTANCES = 200; // instances read from one folder
const MAX_JSON = 8 * 1024 * 1024; // minecraftinstance.json lists every add-on – big packs have a few MB
const MC_VERSION = /^[0-9A-Za-z][\w.\-+ ]{0,39}$/;
const LOADER_VERSION = /^[\w.\-+]{1,64}$/;

/** One line of plain text from a file of another program. */
const line = (text, max) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Where the other launchers keep their instances on this system: [{ kind, dir }] (folders that may not exist). */
function defaultDirs({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === 'win32') {
    const profile = env.USERPROFILE || home;
    const appData = env.APPDATA || path.join(profile, 'AppData', 'Roaming');
    return [
      { kind: 'curseforge', dir: path.join(profile, 'curseforge', 'minecraft', 'Instances') },
      { kind: 'prism', dir: path.join(appData, 'PrismLauncher', 'instances') },
    ];
  }
  if (platform === 'darwin') {
    return [
      { kind: 'curseforge', dir: path.join(home, 'Documents', 'curseforge', 'minecraft', 'Instances') },
      { kind: 'prism', dir: path.join(home, 'Library', 'Application Support', 'PrismLauncher', 'instances') },
    ];
  }
  const data = env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return [
    { kind: 'prism', dir: path.join(data, 'PrismLauncher', 'instances') },
    { kind: 'prism', dir: path.join(home, '.var', 'app', 'org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher', 'instances') },
  ];
}

/** "1.20.1", "fabric", "0.15.7" checked: { mc, loader, loaderVersion, problem } – problem is a Polish sentence or null. */
function checked({ mc, loader, loaderVersion = null, unknown = null }) {
  const version = String(mc ?? '').trim();
  if (!MC_VERSION.test(version)) return { mc: null, loader: null, loaderVersion: null, problem: 'Nie udało się odczytać wersji Minecrafta tej instancji.' };
  if (unknown) return { mc: version, loader: null, loaderVersion: null, problem: `Hammer Launcher nie obsługuje loadera ${line(unknown, 40)}.` };
  const lv = loader !== 'vanilla' && LOADER_VERSION.test(String(loaderVersion ?? '').trim()) ? String(loaderVersion).trim() : null;
  return { mc: version, loader, loaderVersion: lv, problem: null };
}

/**
 * CurseForge's minecraftinstance.json → { name, mc, loader, loaderVersion, problem }. The loader is
 * baseModLoader.name: "forge-47.2.0", "fabric-0.15.7-1.20.1", "quilt-0.23.1-1.20.1", "neoforge-20.4.190" (its `type`
 * – 1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge – when the name says nothing); no baseModLoader = vanilla.
 */
function parseCurseForge(json) {
  if (!json || typeof json !== 'object') throw new Error('To nie jest instancja CurseForge.');
  const base = json.baseModLoader && typeof json.baseModLoader === 'object' ? json.baseModLoader : null;
  const mc = String(json.gameVersion || base?.minecraftVersion || '').trim();
  const name = line(json.name, 48);
  if (!base) return { name, ...checked({ mc, loader: 'vanilla' }) };
  const raw = String(base.name ?? '').trim();
  const m = /^(forge|neoforge|fabric|quilt)-(.+)$/i.exec(raw);
  const BY_TYPE = { 1: 'forge', 4: 'fabric', 5: 'quilt', 6: 'neoforge' };
  const loader = m ? m[1].toLowerCase() : BY_TYPE[base.type];
  if (!loader) return { name, ...checked({ mc, unknown: raw || `#${line(base.type, 8)}` }) };
  let version = m ? m[2] : String(base.forgeVersion ?? '').trim();
  if (loader === 'fabric' || loader === 'quilt') version = version.replace(new RegExp(`-${mc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '');
  if (loader === 'forge' && version.startsWith(`${mc}-`)) version = version.slice(mc.length + 1);
  return { name, ...checked({ mc, loader, loaderVersion: version }) };
}

/** The components of Prism's / MultiMC's mmc-pack.json → { mc, loader, loaderVersion, problem }. */
const UIDS = { 'net.fabricmc.fabric-loader': 'fabric', 'org.quiltmc.quilt-loader': 'quilt', 'net.minecraftforge': 'forge', 'net.neoforged': 'neoforge', 'net.neoforged.neoforge': 'neoforge' };
const UNSUPPORTED = { 'com.mumfrey.liteloader': 'LiteLoader', 'optifine.OptiFine': null };
function parseMmcPack(json) {
  const components = Array.isArray(json?.components) ? json.components : null;
  if (!components) throw new Error('To nie jest instancja Prism Launchera ani MultiMC.');
  const version = (c) => String(c?.version ?? c?.cachedVersion ?? '').trim();
  const mc = version(components.find((c) => c?.uid === 'net.minecraft'));
  const found = components.find((c) => UIDS[c?.uid]);
  const other = components.find((c) => UNSUPPORTED[c?.uid]);
  if (!found && other) return checked({ mc, unknown: UNSUPPORTED[other.uid] });
  return found ? checked({ mc, loader: UIDS[found.uid], loaderVersion: version(found) }) : checked({ mc, loader: 'vanilla' });
}

/** instance.cfg (INI: key=value, maybe under [General]) → { name, prism } – prism: Prism writes the [General] section. */
function parseInstanceCfg(text) {
  const values = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*([^=#;[\]]+?)\s*=(.*)$/.exec(raw);
    if (m && !(m[1] in values)) values[m[1]] = m[2].trim();
  }
  const unquote = (v) =>
    String(v ?? '')
      .replace(/^"(.*)"$/s, '$1')
      .replace(/\\(.)/g, (_, c) => ({ n: ' ', t: ' ', r: ' ' })[c] ?? c);
  return { name: line(unquote(values.name), 48), prism: /^\s*\[General\]\s*$/m.test(String(text ?? '')) };
}

const readText = async (file, max = MAX_JSON) => {
  const stat = await fsp.stat(file);
  if (!stat.isFile() || stat.size > max) throw new Error('za duży plik');
  return fsp.readFile(file, 'utf8');
};
const isDir = async (dir) => Boolean((await fsp.lstat(dir).catch(() => null))?.isDirectory());
const isFile = async (file) => Boolean((await fsp.lstat(file).catch(() => null))?.isFile());

/** How many mods (.jar, also switched off) and worlds a game folder has. */
async function countContent(gameDir) {
  const names = async (sub) => fsp.readdir(path.join(gameDir, sub), { withFileTypes: true }).catch(() => []);
  const mods = (await names('mods')).filter((e) => e.isFile() && /\.jar(\.disabled)?$/i.test(e.name)).length;
  const worlds = (await names('saves')).filter((e) => e.isDirectory() && !e.name.startsWith('.')).length;
  return { mods, worlds };
}

/**
 * One folder of another launcher → { kind, dir, gameDir, name, mc, loader, loaderVersion, mods, worlds, problem } –
 * null when it is not an instance of CurseForge, Prism or MultiMC. `kind` is a guess for a folder picked by hand.
 */
async function readInstance(dir, { kind = null } = {}) {
  if (!(await isDir(dir))) return null;
  const folder = line(path.basename(dir), 48);
  try {
    if (await isFile(path.join(dir, 'minecraftinstance.json'))) {
      const parsed = parseCurseForge(JSON.parse(await readText(path.join(dir, 'minecraftinstance.json'))));
      return { kind: 'curseforge', dir, gameDir: dir, ...parsed, name: parsed.name || folder, ...(await countContent(dir)) };
    }
    if ((await isFile(path.join(dir, 'instance.cfg'))) && (await isFile(path.join(dir, 'mmc-pack.json')))) {
      const cfg = parseInstanceCfg(await readText(path.join(dir, 'instance.cfg'), 256 * 1024));
      const pack = parseMmcPack(JSON.parse(await readText(path.join(dir, 'mmc-pack.json'), 1024 * 1024)));
      let gameDir = path.join(dir, '.minecraft');
      if (!(await isDir(gameDir)) && (await isDir(path.join(dir, 'minecraft')))) gameDir = path.join(dir, 'minecraft');
      const label = kind === 'prism' || kind === 'multimc' ? kind : cfg.prism ? 'prism' : 'multimc';
      return { kind: label, dir, gameDir, name: cfg.name || folder, ...pack, ...(await countContent(gameDir)) };
    }
  } catch (err) {
    return { kind: kind ?? 'curseforge', dir, gameDir: dir, name: folder, mc: null, loader: null, loaderVersion: null, mods: 0, worlds: 0, problem: `Nie udało się odczytać tej instancji (${err?.code ? fileReason(err) : 'uszkodzony plik'}).` };
  }
  return null;
}

/** The instances in a folder: [instance] for an instance itself, else those in it (or in its instances\ folder). */
async function readFolder(dir, { kind = null } = {}) {
  const self = await readInstance(dir, { kind });
  if (self) return [self];
  const base = (await isDir(path.join(dir, 'instances'))) && !(await isFile(path.join(dir, 'minecraftinstance.json'))) ? path.join(dir, 'instances') : dir;
  const entries = await fsp.readdir(base, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const e of entries.filter((x) => x.isDirectory() && !x.name.startsWith('.') && !x.name.startsWith('_')).slice(0, MAX_INSTANCES)) {
    const found = await readInstance(path.join(base, e.name), { kind });
    if (found) out.push(found);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every instance the other launchers have in their usual folders: [instance], CurseForge first. */
async function scanDefaults(dirs) {
  const out = [];
  const seen = new Set();
  for (const { kind, dir } of dirs) {
    if (!(await isDir(dir))) continue;
    for (const found of await readFolder(dir, { kind })) {
      const key = path.resolve(found.dir).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(found);
    }
  }
  return out;
}

/** What the window gets for one instance found – never its path beyond the folder's own name. */
function describe(found) {
  return { kind: found.kind, source: SOURCES[found.kind] ?? found.kind, name: found.name, folder: line(path.basename(found.dir), 60), mc: found.mc, loader: found.loader, loaderName: LOADER_NAMES[found.loader] ?? null, loaderVersion: found.loaderVersion, mods: found.mods, worlds: found.worlds, problem: found.problem ?? null };
}

/**
 * The files to copy: [{ path, rel, size }] from the listed folders and files of the game folder (links are never
 * followed – a link inside counts as not there; the world locks of a running game are left out).
 */
async function filesToCopy(gameDir) {
  const files = [];
  for (const name of COPIED) {
    const full = path.join(gameDir, name);
    const stat = await fsp.lstat(full).catch(() => null);
    if (!stat) continue;
    if (stat.isFile()) files.push({ path: full, rel: name, size: stat.size });
    else if (stat.isDirectory()) {
      const { partial } = await walk(full, (f) => path.posix.basename(f.rel) !== 'session.lock' && files.push({ path: f.path, rel: `${name}/${f.rel}`, size: f.size }), { followRoot: false });
      if (partial) throw new Error('ta instancja ma za dużo plików');
    }
  }
  return files;
}

/**
 * Copies the files of `found` into the game folder `target` (a new instance): onProgress({ done, total }) in bytes.
 * Returns { files, bytes, servers } – servers: the server list came along.
 */
async function copyInstance(found, target, { onProgress, freeBytes = null } = {}) {
  const files = await filesToCopy(found.gameDir);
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
 * install(token, { hammerClient, onCreated, onProgress }) the instance the window chose. The window only ever gets
 * tokens and descriptions – the paths stay here. versionsApi checks the game and loader versions first.
 */
function createImporter({ instances, versionsApi, dirs = defaultDirs() }) {
  const found = new Map(); // token → instance found
  let counter = 0;
  const token = (item) => {
    const t = `i${Date.now().toString(36)}${(counter += 1).toString(36)}`;
    found.set(t, item);
    while (found.size > MAX_INSTANCES * 2) found.delete(found.keys().next().value);
    return t;
  };
  const view = (list) => list.map((item) => ({ token: token(item), ...describe(item) }));

  /** Checks the version and loader against the real lists → { loaderVersion, notes } (throws a Polish message). */
  async function check(item) {
    if (item.problem) throw new Error(item.problem);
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

  async function install(tok, { hammerClient = true, onCreated, onProgress } = {}) {
    const item = found.get(String(tok));
    if (!item) throw new Error('Wybierz instancję jeszcze raz – lista się zmieniła.');
    if (!LOADERS.includes(item.loader)) throw new Error(item.problem ?? 'Hammer Launcher nie obsługuje loadera tej instancji.');
    if (!(await isDir(item.gameDir))) throw new Error('Tej instancji już nie ma w tamtym folderze.');
    const { loaderVersion, notes } = await check(item);
    const icons = { curseforge: 'nether', prism: 'diamond', multimc: 'pickaxe' };
    const created = instances.create({ name: freeName(item.name), mcVersion: item.mc, loader: item.loader, loaderVersion, icon: icons[item.kind] ?? 'grass', optimized: false, hammerClient: Boolean(hammerClient) }, { unfinished: 'copy' });
    onCreated?.(created);
    try {
      const copied = await copyInstance(item, created.dir, { onProgress });
      const instance = instances.patchInternal(created.id, { unfinished: undefined, importedFrom: { kind: item.kind, name: item.name }, ...(copied.servers ? { serversImported: true } : {}) });
      return { instance, notes, files: copied.files, bytes: copied.bytes };
    } catch (err) {
      await fsp.rm(created.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => null);
      throw new Error(`Nie udało się zaimportować instancji: ${fileReason(err)}.`, { cause: err });
    }
  }

  return {
    /** The instances in the usual folders of CurseForge and Prism: [{ token, kind, source, name, mc, loader, … }]. */
    scan: async () => view(await scanDefaults(dirs)),
    /** The instances in a folder the player picked (an instance, a folder of instances, a Prism / MultiMC folder). */
    read: async (dir) => view(await readFolder(dir)),
    /** What the window was shown for a token – null when it is not known (any more). */
    peek: (tok) => (found.has(String(tok)) ? describe(found.get(String(tok))) : null),
    install,
  };
}

module.exports = { createImporter, defaultDirs, parseCurseForge, parseMmcPack, parseInstanceCfg, readInstance, readFolder, scanDefaults, filesToCopy, copyInstance, describe, COPIED, SOURCES };
