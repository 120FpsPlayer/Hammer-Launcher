'use strict';

/**
 * Where every other launcher and client on this computer keeps the player's things (the owner, 28 December: „zrób też, że można
 * wgrać światy itd. z innych klientów niż te, które teraz są – Lunar Client, Dawn i ogólnie”). Used by the import of a whole
 * instance (importer.js) and by „Z innego klienta” – worlds, settings, servers and packs into an instance one has (bring.js).
 *
 * One thing found = { kind, dir (its own folder), gameDir, name, mc, loader, loaderVersion, parts?, shared?, ask?, flatMods?,
 *                     skipMods?, problem }
 *   parts    { saves, config, 'options.txt', 'servers.dat', mods, resourcepacks, shaderpacks } – where one of them is when it is
 *            not in the game folder; null = this one has none (partOf)
 *   shared   the game folder is one several clients play in (usually .minecraft): its worlds are everybody's
 *   ask      nothing says which Minecraft it is for sure – the window asks (mc: the best guess, or null)
 *   flatMods only the .jar files right in the mods folder are the player's · skipMods: file names that are the client's own
 *
 * Where from (Windows; the other systems beside it in roots()):
 *   Minecraft Launcher  %APPDATA%\.minecraft            launcher_profiles.json (also …_microsoft_store.json), versions\<id>\<id>.json
 *   Lunar Client        %USERPROFILE%\.lunarclient      db\profiles.db (SQLite), settings\launcher.json → the game folder
 *   Dawn                %APPDATA%\.dawn                 profiles\<id>\profile.json; a profile that syncs has its worlds, servers and
 *                                                       settings in auto-sync\groups\<group>\, its mods and packs in private-game-content\
 *   Feather Client      %APPDATA%\.feather              (Dawn's old name) settings.json → mcPath, user-mods\<version>\
 *   Badlion, LabyMod    play in .minecraft              Badlion Client\Data\<version>.jar · labymod-neo\fabric\<version>\mods
 *   NoRisk Client       %APPDATA%\norisk… \meta\app.db  OneClient  %APPDATA%\Polyfrost\OneClient\user_data.db
 *   Modrinth App        %APPDATA%\ModrinthApp\app.db    CurseForge, Prism Launcher, PolyMC, MultiMC, ATLauncher, GDLauncher, FTB App,
 *                                                       Technic, TLauncher and SKlauncher: files in every instance's folder
 *
 * Everything there is only read. A database is read from a copy of its own in a private temporary folder, deleted at once, and
 * only the tables with the profiles are asked – never a file or a table with accounts. All of it is data from outside: names are
 * cut and cleaned, a path has to be absolute and exist, a folder name out of a database has to be one plain name, links are not
 * followed. Where these places are was learnt from the players' side (their own folders and public descriptions); of the clients
 * only what is described above was looked at – none of them was run here. No Electron here.
 */

const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { isPlainName, fileReason, mapLimit } = require('./fsutil');
const { readNbt, get, text: nbtText, number: nbtNumber } = require('./nbt');

const SOURCES = Object.freeze({
  official: 'Minecraft Launcher', lunar: 'Lunar Client', dawn: 'Dawn', feather: 'Feather Client', badlion: 'Badlion Client', labymod: 'LabyMod', norisk: 'NoRisk Client', oneclient: 'OneClient',
  curseforge: 'CurseForge', modrinth: 'Modrinth App', prism: 'Prism Launcher', multimc: 'MultiMC', polymc: 'PolyMC', atlauncher: 'ATLauncher', gdlauncher: 'GDLauncher', ftb: 'FTB App', technic: 'Technic',
  tlauncher: 'TLauncher', sklauncher: 'SKlauncher', folder: 'Inny folder',
});
/** What is taken from a game folder: folders whole, files as they are. */
const PARTS = Object.freeze(['mods', 'config', 'saves', 'resourcepacks', 'shaderpacks', 'options.txt', 'servers.dat']);
const MAX_INSTANCES = 200; // read from one launcher
const MAX_JSON = 8 * 1024 * 1024; // minecraftinstance.json lists every add-on – big packs have a few MB
const MAX_DB = 1024 * 1024 * 1024;
const MC_VERSION = /^[0-9A-Za-z][\w.\-+ ]{0,39}$/;
const LOADER_VERSION = /^[\w.\-+]{1,64}$/;
/** The clients' own mods: they run only inside their client. */
const OWN_MODS = /^(dawn|feather|norisk|nrc|lunar|badlion|labymod)[-_.]?(client|core|loader|\d|-)/i;

/** One line of plain text from a file of another program. */
const line = (text, max) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const isDir = async (dir) => Boolean(dir && (await fsp.lstat(dir).catch(() => null))?.isDirectory());
const isFile = async (file) => Boolean(file && (await fsp.lstat(file).catch(() => null))?.isFile());
const readText = async (file, max = MAX_JSON) => {
  const stat = await fsp.stat(file);
  if (!stat.isFile() || stat.size > max) throw new Error('za duży plik');
  return fsp.readFile(file, 'utf8');
};
/** A JSON file – null when it is not there or damaged. */
const json = async (file, max) => {
  try {
    return JSON.parse((await readText(file, max)).replace(/^\ufeff/, ''));
  } catch {
    return null;
  }
};
/** The real folders in a folder (no links, nothing hidden): full paths, in order. */
async function foldersIn(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_')).slice(0, MAX_INSTANCES * 2).map((e) => path.join(dir, e.name)).sort((a, b) => a.localeCompare(b));
}
/** A path another program wrote down → a folder that is there, or null. */
async function folderAt(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 1024 || /[\u0000-\u001f]/.test(text)) return null;
  const full = path.normalize(process.platform === 'win32' ? text.replace(/\//g, '\\') : text);
  return path.isAbsolute(full) && (await isDir(full)) ? full : null;
}
/** Two ways to write one folder are one folder. */
const keyOf = (dir) => (process.platform === 'linux' ? path.resolve(dir) : path.resolve(dir).toLowerCase());

const LOADER_WORDS = [['neoforge', 'neoforge'], ['quilt', 'quilt'], ['fabric', 'fabric'], ['forge', 'forge']];
/** „Fabric”, „FABRIC”, „NeoForge” → the launcher's own name; null for anything unknown, 'vanilla' for nothing. */
function loaderNamed(value) {
  const text = String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!text || text === 'vanilla' || text === 'minecraft' || text === 'none') return 'vanilla';
  return LOADER_WORDS.find(([word]) => text === word || text === `${word}loader`)?.[1] ?? null;
}

/** „1.20.1”, „fabric”, „0.15.7” checked: { mc, loader, loaderVersion, problem } – problem is a Polish sentence or null. */
function checked({ mc, loader, loaderVersion = null, unknown = null }) {
  const version = String(mc ?? '').trim();
  if (!MC_VERSION.test(version)) return { mc: null, loader: null, loaderVersion: null, problem: 'Nie udało się odczytać wersji Minecrafta tej instancji.' };
  if (unknown) return { mc: version, loader: null, loaderVersion: null, problem: `Hammer Launcher nie obsługuje loadera ${line(unknown, 40)}.` };
  const lv = loader !== 'vanilla' && LOADER_VERSION.test(String(loaderVersion ?? '').trim()) ? String(loaderVersion).trim() : null;
  return { mc: version, loader, loaderVersion: lv, problem: null };
}
/** The same from a loader's name as another launcher writes it. */
const versioned = (mc, loaderName, loaderVersion) => {
  const loader = loaderNamed(loaderName);
  return checked({ mc, loader, loaderVersion, unknown: loader ? null : String(loaderName) });
};

/* ───────────── what a game folder holds ───────────── */
/** Where one part of what was found is – null: it has none. */
const partOf = (found, name) => (found.parts && Object.hasOwn(found.parts, name) ? found.parts[name] : path.join(found.gameDir, name));
const names = async (dir) => (dir && (await isDir(dir)) ? fsp.readdir(dir, { withFileTypes: true }).catch(() => []) : []);
/** Is this jar the player's (and not the client's own)? */
const playersMod = (found, name) => /\.jar(\.disabled)?$/i.test(name) && !(found.skipMods ?? []).includes(name.toLowerCase()) && !(found.flatMods && OWN_MODS.test(name));

/** How many mods (.jar, also switched off) and worlds there are. */
async function countContent(found) {
  const mods = (await names(partOf(found, 'mods'))).filter((e) => e.isFile() && playersMod(found, e.name)).length;
  const worlds = (await names(partOf(found, 'saves'))).filter((e) => e.isDirectory() && !e.name.startsWith('.')).length;
  return { mods, worlds };
}
/** A folder with something in it – the first of these; null: none. */
async function filled(...dirs) {
  for (const dir of dirs) if ((await names(dir)).length) return dir;
  return null;
}
/** The game's settings, wherever the client keeps them: of these files the one saved last that really holds key bindings. */
async function realOptions(...files) {
  let best = null;
  for (const file of files) {
    const stat = await fsp.lstat(file).catch(() => null);
    if (!stat?.isFile() || stat.size > 1024 * 1024 || (best && best.at >= stat.mtimeMs)) continue;
    if (/^key_/m.test(await fsp.readFile(file, 'utf8').catch(() => ''))) best = { file, at: stat.mtimeMs };
  }
  return best?.file ?? null;
}
/** Dawn and Feather move the settings to feather/mc_options_v<N>.txt: [every such file]. */
const layerOptions = async (gameDir) => (await names(path.join(gameDir, 'feather'))).filter((e) => e.isFile() && /^mc_options(_v\d+)?\.txt$/i.test(e.name)).map((e) => path.join(gameDir, 'feather', e.name));

/* ───────────── which Minecraft ───────────── */
/** „fabric-loader-0.16.9-1.21.4”, „1.20.1-forge-47.2.0”, „neoforge-21.1.77”, „1.21.4” → { mc, loader, loaderVersion } | null */
function fromVersionId(id) {
  const text = String(id ?? '').trim();
  let m = /^(fabric|quilt)-loader-([^-]+(?:-beta[.\d]*)?)-(.+)$/i.exec(text);
  if (m) return { mc: m[3], loader: m[1].toLowerCase(), loaderVersion: m[2] };
  m = /^neoforge-(\d+)\.(\d+)\.(.+)$/i.exec(text);
  if (m) return { mc: Number(m[1]) >= 26 ? null : `1.${m[1]}${m[2] === '0' ? '' : `.${m[2]}`}`, loader: 'neoforge', loaderVersion: `${m[1]}.${m[2]}.${m[3]}` };
  m = /^(\d+\.\d+(?:\.\d+)?)-(neoforge|forge)-?(.+)$/i.exec(text);
  if (m) return { mc: m[1], loader: m[2].toLowerCase(), loaderVersion: m[3].replace(new RegExp(`^${m[1].replace(/\./g, '\\.')}-`), '') };
  m = /^(\d+\.\d+(?:\.\d+)?)(?:-optifine.*)?$/i.exec(text) ?? /^(\d{2}w\d{2}[a-z]|\d+\.\d+(?:\.\d+)?-(?:pre|rc|snapshot)-?\d+)$/i.exec(text);
  return m ? { mc: m[1], loader: 'vanilla', loaderVersion: null } : null;
}
const LIBRARIES = [[/^net\.fabricmc:fabric-loader:(.+)$/, 'fabric'], [/^org\.quiltmc:quilt-loader:(.+)$/, 'quilt'], [/^net\.neoforged(?:\.fancymodloader)?:(?:neoforge|loader):(.+)$/, 'neoforge'], [/^net\.minecraftforge:(?:forge|fmlloader):(.+)$/, 'forge']];
/** A version of a .minecraft folder: what its own file says (inheritsFrom, the loader among the libraries), else what its id says. */
async function versionIn(minecraft, id) {
  const guess = fromVersionId(id);
  if (!isPlainName(id)) return guess;
  const file = await json(path.join(minecraft, 'versions', id, `${id}.json`), 4 * 1024 * 1024);
  if (!file || typeof file !== 'object') return guess;
  const args = Array.isArray(file.arguments?.game) ? file.arguments.game : [];
  const arg = (name) => (args.includes(name) ? String(args[args.indexOf(name) + 1] ?? '') : null);
  const mc = arg('--fml.mcVersion') || (typeof file.inheritsFrom === 'string' && file.inheritsFrom) || (typeof file.jar === 'string' && fromVersionId(file.jar)?.mc) || guess?.mc || (file.type === 'release' || file.type === 'snapshot' ? String(file.id ?? id) : null);
  for (const lib of Array.isArray(file.libraries) ? file.libraries : []) {
    for (const [pattern, loader] of LIBRARIES) {
      const m = pattern.exec(String(lib?.name ?? ''));
      if (!m) continue;
      const said = arg('--fml.neoForgeVersion') || arg('--fml.forgeVersion') || guess?.loaderVersion || m[1].split(':')[0];
      return { mc, loader, loaderVersion: mc && said.startsWith(`${mc}-`) ? said.slice(mc.length + 1) : said };
    }
  }
  return { mc, loader: guess?.loader ?? 'vanilla', loaderVersion: guess?.loaderVersion ?? null };
}

/** What the game itself wrote at its last start (logs/latest.log): { mc, loader, loaderVersion } | null */
async function fromLog(gameDir) {
  const file = path.join(gameDir, 'logs', 'latest.log');
  if (!(await isFile(file))) return null;
  let handle;
  let text = '';
  try {
    handle = await fsp.open(file, 'r');
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0);
    text = buffer.toString('utf8', 0, bytesRead);
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => null);
  }
  let m = /Loading Minecraft (\S+) with (Fabric|Quilt) Loader (\S+)/.exec(text);
  if (m) return { mc: m[1], loader: m[2].toLowerCase(), loaderVersion: m[3] };
  const arg = (name) => new RegExp(`${name.replace(/[.-]/g, '\\$&')},\\s*([^,\\]\\s]+)`).exec(text)?.[1] ?? null;
  const [mc, neo, forge] = [arg('--fml.mcVersion'), arg('--fml.neoForgeVersion'), arg('--fml.forgeVersion')];
  if (mc && (neo || forge)) return { mc, loader: neo ? 'neoforge' : 'forge', loaderVersion: neo ?? forge };
  m = /Forge Mod Loader version (\S+) for Minecraft (\S+) loading/.exec(text);
  return m ? { mc: m[2], loader: 'forge', loaderVersion: m[1] } : null;
}
/** The Minecraft the last played world was opened in – null when no world says. */
async function fromWorlds(saves) {
  const worlds = [];
  for (const e of (await names(saves)).filter((x) => x.isDirectory()).slice(0, 60)) {
    const stat = await fsp.lstat(path.join(saves, e.name, 'level.dat')).catch(() => null);
    if (stat?.isFile() && stat.size < 4 * 1024 * 1024) worlds.push({ file: path.join(saves, e.name, 'level.dat'), at: stat.mtimeMs });
  }
  let best = null;
  for (const { file } of worlds.sort((a, b) => b.at - a.at).slice(0, 5)) {
    try {
      const data = get(readNbt(await fsp.readFile(file)), 'Data');
      const version = fromVersionId(nbtText(get(data, 'Version', 'Name')))?.mc;
      const at = nbtNumber(get(data, 'LastPlayed')) || 0;
      if (version && (!best || at > best.at)) best = { mc: version, at };
    } catch {
      // damaged – the next one says
    }
  }
  return best?.mc ?? null;
}
/** A game folder that says nothing about its version by itself → what is found, with `ask` for the window. */
async function guessed(kind, dir, gameDir, name, extra = {}) {
  const found = { kind, dir, gameDir, name: line(name, 48) || 'Minecraft', problem: null, ...extra };
  const log = await fromLog(gameDir);
  const mods = (await names(partOf(found, 'mods'))).some((e) => e.isFile() && playersMod(found, e.name));
  const mc = log?.mc ?? extra.mc ?? (await fromWorlds(partOf(found, 'saves')));
  return { ...found, mc: MC_VERSION.test(mc ?? '') ? mc : null, loader: log?.loader ?? extra.loader ?? (mods ? 'fabric' : 'vanilla'), loaderVersion: log?.loaderVersion ?? null, ask: true };
}
/** Does a folder look like one the game was played in? */
const isGameDir = async (dir) => (await isFile(path.join(dir, 'options.txt'))) || (await isDir(path.join(dir, 'saves'))) || (await isDir(path.join(dir, 'mods')));

/* ───────────── databases ───────────── */
/** Reads a SQLite database of another program from a copy of our own – the copy is gone when this returns. null: not readable */
async function withDatabase(file, read) {
  const stat = await fsp.lstat(file).catch(() => null);
  if (!stat?.isFile() || stat.size > MAX_DB) return null;
  let sqlite;
  try {
    sqlite = require('node:sqlite');
  } catch {
    return null;
  }
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'hammer-import-')).catch(() => null);
  if (!dir) return null;
  try {
    const copy = path.join(dir, 'copy.db');
    await fsp.copyFile(file, copy);
    await fsp.copyFile(`${file}-wal`, `${copy}-wal`).catch(() => null); // (what a running program has not written into the file yet)
    const db = new sqlite.DatabaseSync(copy);
    try {
      return read({
        tables: new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)),
        columns: (table) => new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map((r) => r.name)),
        rows: (sql) => db.prepare(sql).all().slice(0, MAX_INSTANCES),
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  } finally {
    await fsp.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => null);
  }
}

/* ───────────── the official Minecraft ───────────── */
async function readOfficial(root) {
  if (!(await isDir(root))) return [];
  const profiles = [];
  for (const file of ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json']) {
    const list = (await json(path.join(root, file)))?.profiles;
    if (list && typeof list === 'object') profiles.push(...Object.values(list).filter((p) => p && typeof p === 'object'));
  }
  const newest = (await json(path.join(root, 'versions', 'version_manifest_v2.json')))?.latest ?? {};
  const out = [];
  const seen = new Set();
  const used = (p) => Date.parse(p.lastUsed ?? '') > Date.parse('2009-01-01');
  for (const p of profiles.sort((a, b) => (Date.parse(b.lastUsed ?? '') || 0) - (Date.parse(a.lastUsed ?? '') || 0)).slice(0, MAX_INSTANCES)) {
    if (!used(p)) continue; // („Latest release” of a launcher where it was never played)
    const latest = { 'latest-release': newest.release, 'latest-snapshot': newest.snapshot }[p.lastVersionId] ?? (p.type === 'latest-release' ? newest.release : p.type === 'latest-snapshot' ? newest.snapshot : null);
    const version = latest ? { mc: latest, loader: 'vanilla', loaderVersion: null } : await versionIn(root, String(p.lastVersionId ?? ''));
    const own = await folderAt(p.gameDir);
    if (p.gameDir && !own) continue; // its folder is gone
    const gameDir = own ?? root;
    const said = version?.mc ? checked(version) : { mc: null, loader: 'vanilla', loaderVersion: null, problem: null, ask: true };
    const key = `${keyOf(gameDir)}|${said.mc}|${said.loader}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      kind: 'official', dir: gameDir, gameDir, name: line(p.name, 48) || (said.mc ? `Minecraft ${said.mc}` : 'Minecraft'), ...said, shared: keyOf(gameDir) === keyOf(root),
      ...(said.loader === 'vanilla' && { parts: { mods: null } }), // (mods/ of a shared folder belongs to another version)
    });
  }
  // versions that keep a game folder of their own (versions/<id>/saves …)
  for (const dir of await foldersIn(path.join(root, 'versions'))) {
    if (!(await isGameDir(dir))) continue;
    const id = path.basename(dir);
    const version = await versionIn(root, id);
    out.push(version?.mc ? { kind: 'official', dir, gameDir: dir, name: line(id, 48), ...checked(version) } : await guessed('official', dir, dir, id));
  }
  if (!out.some((x) => keyOf(x.gameDir) === keyOf(root)) && (await isGameDir(root))) out.push(await guessed('official', root, root, 'Minecraft', { shared: true, parts: { mods: null } }));
  return out;
}

/* ───────────── clients ───────────── */
const clientName = (client, name, mc) => (name && !/^\d+(\.\d+)*$/.test(name) ? name : `${client} ${name || mc || ''}`.trim());

async function readLunar(root, { minecraft }) {
  if (!(await isDir(root))) return [];
  const settings = await json(path.join(root, 'settings', 'launcher.json'), 1024 * 1024);
  const usual = (await folderAt(settings?.settings?.gameDirectory)) ?? minecraft;
  const rows = await withDatabase(path.join(root, 'db', 'profiles.db'), (db) => {
    if (!db.tables.has('profiles')) return null;
    const has = db.columns('profiles');
    const wanted = ['name', 'path', 'type', 'game_version', 'loaders', 'loader_version', 'game_directory', 'mods_directory', 'is_badlion'].filter((c) => has.has(c));
    return wanted.includes('game_version') ? db.rows(`SELECT ${wanted.join(', ')} FROM profiles`) : null;
  });
  const out = [];
  for (const row of rows ?? []) {
    const own = isPlainName(row.path) ? path.join(root, 'profiles', row.path) : null;
    // its own folder counts only when it was played in – else it just holds the profile's mods
    const played = own && ((await isDir(path.join(own, 'saves'))) || (await isFile(path.join(own, 'options.txt')))) ? own : null;
    const gameDir = (await folderAt(row.game_directory)) ?? played ?? usual ?? own;
    if (!gameDir || !(await isDir(gameDir))) continue;
    const modsRoot = (await folderAt(row.mods_directory)) ?? (own && path.join(own, 'mods'));
    const mods = modsRoot && (await filled(path.join(modsRoot, `fabric-${row.game_version}`), path.join(modsRoot, `forge-${row.game_version}`), modsRoot));
    let loaders = [];
    try {
      loaders = JSON.parse(row.loaders ?? '[]').map((l) => String(typeof l === 'string' ? l : (l?.type ?? l?.name ?? l?.id ?? '')));
    } catch {
      // not said
    }
    const has = mods && (await names(mods)).some((e) => e.isFile() && /\.jar/i.test(e.name));
    const loader = loaders.map(loaderNamed).find((l) => l && l !== 'vanilla') ?? (has ? (/^forge-/i.test(path.basename(mods)) ? 'forge' : 'fabric') : 'vanilla');
    const badlion = Boolean(row.is_badlion) || row.type === 'badlion';
    out.push({
      kind: badlion ? 'badlion' : 'lunar', dir: own ?? gameDir, gameDir, name: clientName(badlion ? 'Badlion' : 'Lunar', line(row.name, 40), row.game_version), ...checked({ mc: row.game_version, loader, loaderVersion: row.loader_version }),
      shared: !own || !keyOf(gameDir).startsWith(keyOf(own)), flatMods: true, parts: { mods: has ? mods : null },
    });
  }
  if (!out.length && usual && (await isGameDir(usual))) out.push(await guessed('lunar', root, usual, 'Lunar Client', { shared: true, flatMods: true, parts: { mods: null } }));
  return out;
}

async function readDawn(root, ctx) {
  const moved = await folderAt((await json(path.join(root, 'launcher-home.local.json'), 64 * 1024))?.launcherHome);
  if (moved && keyOf(moved) !== keyOf(root)) return readDawn(moved, ctx);
  const out = [];
  for (const dir of (await foldersIn(path.join(root, 'profiles'))).slice(0, MAX_INSTANCES)) {
    const p = (await json(path.join(dir, 'profile.json'), 1024 * 1024))?.profile;
    if (!p || typeof p !== 'object') continue;
    const sync = p.settings?.autoSyncMembership ?? p.autoSyncMembership;
    const group = sync?.kind === 'Member' && isPlainName(sync.groupId) ? path.join(root, 'auto-sync', 'groups', sync.groupId) : null;
    const [mine, game] = [path.join(dir, 'private-game-content'), path.join(dir, '.minecraft')];
    // a profile that syncs links these into its .minecraft only while it plays – what lies there then is old
    const order = group ? [group, mine, game] : [game, mine];
    const inOrder = async (name) => filled(...order.map((d) => path.join(d, name)));
    const file = async (name) => {
      for (const d of order) if (await isFile(path.join(d, name))) return path.join(d, name);
      return null;
    };
    const own = group ? [mine, group, game] : [game, mine];
    const parts = {
      saves: await inOrder('saves'), config: await inOrder('config'), 'servers.dat': await file('servers.dat'),
      'options.txt': await realOptions(...(await Promise.all(order.map(layerOptions))).flat(), ...order.map((d) => path.join(d, 'options.txt'))),
      mods: await filled(...own.map((d) => path.join(d, 'mods'))), resourcepacks: await filled(...own.map((d) => path.join(d, 'resourcepacks'))), shaderpacks: await filled(...own.map((d) => path.join(d, 'shaderpacks'))),
    };
    const managed = (await json(path.join(dir, 'dawn-managed-client-mods.json'), 1024 * 1024))?.mods;
    const version = versioned(p.minecraftVersion, p.loader?.kind, p.loader?.version);
    out.push({
      kind: 'dawn', dir, gameDir: (await isDir(game)) ? game : mine, name: clientName('Dawn', line(p.name, 48), p.minecraftVersion), ...version, parts, flatMods: true,
      skipMods: (Array.isArray(managed) ? managed : []).map((m) => String(m?.fileName ?? '').toLowerCase()).filter(Boolean),
    });
  }
  return out.length ? out : readFeather(root, ctx, 'dawn');
}

/** Feather Client – and Dawn while it still used Feather's folders: one shared game folder, the player's mods by version. */
async function readFeather(root, { minecraft }, kind = 'feather') {
  const settings = await json(path.join(root, 'settings.json'), 1024 * 1024);
  const versions = await foldersIn(path.join(root, 'user-mods'));
  if (!settings && !versions.length) return [];
  const gameDir = (await folderAt(settings?.mcPath)) ?? minecraft;
  if (!gameDir || !(await isDir(gameDir))) return [];
  const chosen = await json(path.join(root, 'mods', 'feather-mods.json'));
  const keys = new Set([...(typeof chosen?.selectedVersion === 'string' ? [chosen.selectedVersion] : []), ...versions.map((d) => path.basename(d))]);
  const options = await realOptions(path.join(gameDir, 'options.txt'), ...(await layerOptions(gameDir)));
  const out = [];
  const client = SOURCES[kind].split(' ')[0];
  for (const key of keys) {
    const m = /^(\d+\.\d+(?:\.\d+)?)(?:-(fabric|forge|neoforge))?$/i.exec(key);
    if (!m) continue;
    const mods = await filled(path.join(root, 'user-mods', key));
    out.push({ kind, dir: root, gameDir, name: `${client} ${m[1]}`, ...checked({ mc: m[1], loader: (m[2] ?? (mods ? 'fabric' : 'vanilla')).toLowerCase() }), shared: true, flatMods: true, parts: { mods, 'options.txt': options } });
  }
  if (!out.length && (await isGameDir(gameDir))) out.push(await guessed(kind, root, gameDir, SOURCES[kind], { shared: true, flatMods: true, parts: { mods: null, 'options.txt': options } }));
  return out;
}

async function readBadlion(root, { minecraft }) {
  if (!minecraft || !(await isGameDir(minecraft)) || !((await isDir(root)) || (await isFile(path.join(minecraft, 'badlion_settings.json'))))) return [];
  // the version it played last: Data\<version>.jar
  let last = null;
  for (const e of (await names(path.join(root, 'Data'))).filter((x) => x.isFile() && /^\d+\.\d+(\.\d+)?\.jar$/.test(x.name))) {
    const stat = await fsp.lstat(path.join(root, 'Data', e.name)).catch(() => null);
    if (stat && (!last || stat.mtimeMs > last.at)) last = { mc: e.name.slice(0, -4), at: stat.mtimeMs };
  }
  return [{ kind: 'badlion', dir: minecraft, gameDir: minecraft, name: clientName('Badlion', '', last?.mc), mc: last?.mc ?? (await fromWorlds(path.join(minecraft, 'saves'))), loader: 'vanilla', loaderVersion: null, problem: null, ask: true, shared: true, parts: { mods: null } }];
}

async function readLabyMod(minecraft) {
  if (!minecraft || !((await isDir(path.join(minecraft, 'labymod-neo'))) || (await isDir(path.join(minecraft, 'LabyMod'))))) return [];
  const out = [];
  for (const dir of await foldersIn(path.join(minecraft, 'labymod-neo', 'fabric'))) {
    const mods = await filled(path.join(dir, 'mods'));
    if (mods && MC_VERSION.test(path.basename(dir))) out.push({ kind: 'labymod', dir, gameDir: minecraft, name: `LabyMod ${path.basename(dir)}`, ...checked({ mc: path.basename(dir), loader: 'fabric' }), shared: true, flatMods: true, parts: { mods } });
  }
  if (!out.length) out.push({ ...(await guessed('labymod', minecraft, minecraft, 'LabyMod', { shared: true, parts: { mods: null } })), loader: 'vanilla', loaderVersion: null });
  return out;
}

async function readNoRisk(root) {
  const rows = await withDatabase(path.join(root, 'meta', 'app.db'), (db) => {
    if (!db.tables.has('profiles')) return null;
    const has = db.columns('profiles');
    const wanted = ['name', 'path', 'game_version', 'loader', 'loader_version'].filter((c) => has.has(c));
    return wanted.includes('path') ? db.rows(`SELECT ${wanted.join(', ')} FROM profiles`) : null;
  });
  const out = [];
  for (const row of rows ?? []) {
    const dir = path.resolve(root, 'profiles', String(row.path ?? ''));
    if (!row.path || !keyOf(dir).startsWith(keyOf(root) + path.sep) || !(await isDir(dir))) continue;
    out.push({ kind: 'norisk', dir, gameDir: dir, name: clientName('NoRisk', line(row.name, 48), row.game_version), ...versioned(row.game_version, row.loader, row.loader_version), flatMods: true, parts: { mods: await filled(path.join(dir, 'custom_mods'), path.join(dir, 'mods')) } });
  }
  return out;
}

async function readOneClient(root) {
  const rows = await withDatabase(path.join(root, 'user_data.db'), (db) => (db.tables.has('clusters') ? db.rows('SELECT name, folder_name, mc_version, mc_loader, mc_loader_version FROM clusters') : null));
  const out = [];
  for (const row of rows ?? []) {
    if (!isPlainName(row.folder_name)) continue;
    const dir = path.join(root, 'clusters', row.folder_name);
    const own = await isFile(path.join(dir, '.dedicated_directory'));
    const gameDir = own ? dir : path.join(root, '.minecraft');
    if (!(await isDir(gameDir))) continue;
    const loader = { 0: 'vanilla', 1: 'forge', 2: 'neoforge', 3: 'quilt', 4: 'fabric' }[row.mc_loader];
    out.push({ kind: 'oneclient', dir, gameDir, name: clientName('OneClient', line(row.name, 48), row.mc_version), ...versioned(row.mc_version, loader ?? 'Ornithe', row.mc_loader_version), shared: !own, parts: { mods: await filled(path.join(dir, 'mods')) } });
  }
  return out;
}

/* ───────────── launchers ───────────── */
/**
 * CurseForge's minecraftinstance.json → { name, mc, loader, loaderVersion, problem }. The loader is
 * baseModLoader.name: "forge-47.2.0", "fabric-0.15.7-1.20.1", "quilt-0.23.1-1.20.1", "neoforge-20.4.190" (its `type`
 * – 1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge – when the name says nothing); no baseModLoader = vanilla.
 */
function parseCurseForge(data) {
  if (!data || typeof data !== 'object') throw new Error('To nie jest instancja CurseForge.');
  const base = data.baseModLoader && typeof data.baseModLoader === 'object' ? data.baseModLoader : null;
  const mc = String(data.gameVersion || base?.minecraftVersion || '').trim();
  const name = line(data.name, 48);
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
function parseMmcPack(data) {
  const components = Array.isArray(data?.components) ? data.components : null;
  if (!components) throw new Error('To nie jest instancja Prism Launchera ani MultiMC.');
  const version = (c) => String(c?.version ?? c?.cachedVersion ?? '').trim();
  const mc = version(components.find((c) => c?.uid === 'net.minecraft'));
  const found = components.find((c) => UIDS[c?.uid]);
  const other = components.find((c) => UNSUPPORTED[c?.uid]);
  if (!found && other) return checked({ mc, unknown: UNSUPPORTED[other.uid] });
  return found ? checked({ mc, loader: UIDS[found.uid], loaderVersion: version(found) }) : checked({ mc, loader: 'vanilla' });
}

/** An INI file (key=value, maybe under [General]) → { key: value }. */
function parseIni(text) {
  const values = {};
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const m = /^\s*([^=#;[\]]+?)\s*=(.*)$/.exec(raw);
    if (m && !(m[1] in values)) values[m[1]] = m[2].trim();
  }
  return values;
}
/** instance.cfg → { name, prism } – prism: Prism writes the [General] section. */
function parseInstanceCfg(text) {
  const unquote = (v) =>
    String(v ?? '')
      .replace(/^"(.*)"$/s, '$1')
      .replace(/\\(.)/g, (_, c) => ({ n: ' ', t: ' ', r: ' ' })[c] ?? c);
  return { name: line(unquote(parseIni(text).name), 48), prism: /^\s*\[General\]\s*$/m.test(String(text ?? '')) };
}

/**
 * One folder of a launcher that describes every instance in a file of its own → what is found; null when it is none of them.
 * `kind` is a guess for a folder picked by hand (Prism, PolyMC and MultiMC write the same files).
 */
async function readInstance(dir, { kind = null } = {}) {
  if (!(await isDir(dir))) return null;
  const folder = line(path.basename(dir), 48);
  const at = (...rest) => path.join(dir, ...rest);
  try {
    if (await isFile(at('minecraftinstance.json'))) {
      const parsed = parseCurseForge(JSON.parse(await readText(at('minecraftinstance.json'))));
      return { kind: 'curseforge', dir, gameDir: dir, ...parsed, name: parsed.name || folder };
    }
    if ((await isFile(at('instance.cfg'))) && (await isFile(at('mmc-pack.json')))) {
      const cfg = parseInstanceCfg(await readText(at('instance.cfg'), 256 * 1024));
      const pack = parseMmcPack(JSON.parse(await readText(at('mmc-pack.json'), 1024 * 1024)));
      let gameDir = at('.minecraft');
      if (!(await isDir(gameDir)) && (await isDir(at('minecraft')))) gameDir = at('minecraft');
      return { kind: ['prism', 'multimc', 'polymc'].includes(kind) ? kind : cfg.prism ? 'prism' : 'multimc', dir, gameDir, name: cfg.name || folder, ...pack };
    }
    if (await isFile(at('instance.json'))) {
      const data = JSON.parse(await readText(at('instance.json'), 32 * 1024 * 1024));
      const game = data?.game_configuration?.version;
      if (game && typeof game === 'object') {
        // GDLauncher (now): the game in instance\
        const loader = Array.isArray(game.modloaders) ? game.modloaders[0] : null;
        return { kind: 'gdlauncher', dir, gameDir: at('instance'), name: line(data.name, 48) || folder, ...versioned(game.release, loader?.type, String(loader?.version ?? '').replace(`${game.release}-`, '')) };
      }
      if (data?.launcher && typeof data.launcher === 'object') {
        const loader = data.launcher.loaderVersion;
        return { kind: 'atlauncher', dir, gameDir: dir, name: line(data.launcher.name, 48) || folder, ...versioned(data.id, loader?.type, String(loader?.version ?? '').replace(`${data.id}-`, '')) };
      }
      if (data && (data.mcVersion || data.modLoader)) {
        const said = fromVersionId(data.modLoader) ?? { mc: null, loader: 'vanilla', loaderVersion: null };
        return { kind: 'ftb', dir, gameDir: dir, name: line(data.name, 48) || folder, ...checked({ ...said, mc: data.mcVersion || said.mc }) };
      }
    }
    if (await isFile(at('config.json'))) {
      // GDLauncher (the old one): "loader" { loaderType, mcVersion, loaderVersion }, in the oldest files a list "modloader"
      const data = JSON.parse(await readText(at('config.json')));
      const loader = data?.loader ?? (Array.isArray(data?.modloader) ? { loaderType: data.modloader[0], mcVersion: data.modloader[1], loaderVersion: data.modloader[2] } : null);
      if (loader?.mcVersion) return { kind: 'gdlauncher', dir, gameDir: dir, name: folder, ...versioned(loader.mcVersion, loader.loaderType, String(loader.loaderVersion ?? '').replace(`${loader.mcVersion}-`, '')), skipMods: ['__jlf__.jar'] };
    }
  } catch (err) {
    return { kind: kind ?? 'curseforge', dir, gameDir: dir, name: folder, mc: null, loader: null, loaderVersion: null, parts: Object.fromEntries(PARTS.map((p) => [p, null])), problem: `Nie udało się odczytać tej instancji (${err?.code ? fileReason(err) : 'uszkodzony plik'}).` };
  }
  return null;
}
/** Every instance in a folder of instances. */
async function readInstances(dir, kind) {
  const list = await mapLimit((await foldersIn(dir)).slice(0, MAX_INSTANCES), 8, (d) => readInstance(d, { kind }));
  return list.filter(Boolean);
}

/** Prism, PolyMC, MultiMC: the folder of instances can be set in their own settings (only that line is read). */
async function readMmc(root, kind) {
  for (const file of ['prismlauncher.cfg', 'polymc.cfg', 'multimc.cfg']) {
    if (!(await isFile(path.join(root, file)))) continue;
    const set = parseIni(await readText(path.join(root, file), 1024 * 1024).catch(() => '')).InstanceDir?.replace(/^"(.*)"$/, '$1');
    if (set && (path.isAbsolute(set) || !set.split(/[\\/]/).includes('..'))) return readInstances(path.resolve(root, set), kind);
  }
  return readInstances(path.join(root, 'instances'), kind);
}

async function readModrinth(root) {
  const data = await withDatabase(path.join(root, 'app.db'), (db) => {
    const custom = db.tables.has('settings') && db.columns('settings').has('custom_dir') ? db.rows('SELECT custom_dir FROM settings')[0]?.custom_dir : null;
    if (db.tables.has('instances') && db.tables.has('instance_content_sets')) {
      return { custom, rows: db.rows('SELECT i.path AS path, i.name AS name, s.game_version AS mc, s.loader AS loader, s.loader_version AS version FROM instances i JOIN instance_content_sets s ON s.id = i.applied_content_set_id') };
    }
    return { custom, rows: db.tables.has('profiles') ? db.rows('SELECT path, name, game_version AS mc, mod_loader AS loader, mod_loader_version AS version FROM profiles') : [] };
  });
  const base = path.join((await folderAt(data?.custom)) ?? root, 'profiles');
  const out = [];
  for (const row of data?.rows ?? []) {
    if (!isPlainName(row.path) || !(await isDir(path.join(base, row.path)))) continue;
    const dir = path.join(base, row.path);
    out.push({ kind: 'modrinth', dir, gameDir: dir, name: line(row.name, 48) || line(row.path, 48), ...versioned(row.mc, row.loader, row.version) });
  }
  if (out.length) return out;
  // a database we cannot read (or the app from before it had one): the folders themselves
  for (const dir of (await foldersIn(base)).slice(0, MAX_INSTANCES)) {
    const old = (await json(path.join(dir, 'profile.json'), 32 * 1024 * 1024))?.metadata;
    if (old?.game_version) out.push({ kind: 'modrinth', dir, gameDir: dir, name: line(old.name, 48) || line(path.basename(dir), 48), ...versioned(old.game_version, old.loader, old.loader_version?.id) });
    else if (await isGameDir(dir)) out.push(await guessed('modrinth', dir, dir, path.basename(dir)));
  }
  return out;
}

async function readGdLauncher(root) {
  const redirect = async (file) => folderAt(await readText(path.join(root, file), 4096).catch(() => ''));
  const home = (await redirect('runtime_path_override')) ?? (await redirect('override.data')) ?? ((await isDir(path.join(root, 'data', 'instances'))) ? path.join(root, 'data') : root);
  return readInstances(path.join(home, 'instances'), 'gdlauncher');
}

async function readTechnic(root) {
  const out = [];
  for (const dir of (await foldersIn(path.join(root, 'modpacks'))).slice(0, MAX_INSTANCES)) {
    const file = await json(path.join(dir, 'bin', 'version.json'), 4 * 1024 * 1024);
    const said = fromVersionId(file?.id);
    const mc = typeof file?.inheritsFrom === 'string' ? file.inheritsFrom : said?.mc;
    if (mc) out.push({ kind: 'technic', dir, gameDir: dir, name: line(path.basename(dir), 48), ...checked({ mc, loader: said?.loader ?? 'forge', loaderVersion: said?.loaderVersion }) });
    else if (await isGameDir(dir)) out.push(await guessed('technic', dir, dir, path.basename(dir)));
  }
  return out;
}
/** SKlauncher: a folder per instance, the game right in it (or in .minecraft\ inside). */
async function readSkLauncher(root) {
  const out = [];
  for (const dir of (await foldersIn(path.join(root, 'instances'))).slice(0, MAX_INSTANCES)) {
    for (const gameDir of [dir, path.join(dir, '.minecraft'), path.join(dir, 'minecraft')]) {
      if (!(await isGameDir(gameDir))) continue;
      out.push(await guessed('sklauncher', dir, gameDir, path.basename(dir)));
      break;
    }
  }
  return out;
}
/** TLauncher plays in .minecraft – its own folders there are found with the official one; here only that it was used. */
async function readTLauncher(root, { minecraft }) {
  if (!minecraft || !((await isDir(root)) || (await isFile(path.join(minecraft, 'TlauncherProfiles.json')))) || !(await isGameDir(minecraft))) return [];
  const found = await guessed('tlauncher', minecraft, minecraft, 'TLauncher', { shared: true });
  return [found.loader === 'vanilla' ? { ...found, parts: { mods: null } } : found];
}

/* ───────────── everything at once ───────────── */
/**
 * Every place looked into on this system: [{ kind, dir }] (they may not exist); minecraft: the official game folder.
 * documents: the real „Dokumenty” as the system tells it (main.js) – OneDrive moves it and names it in the system's language
 * („OneDrive\Dokumenty”), so it cannot be guessed.
 */
function roots({ platform = process.platform, env = process.env, home = os.homedir(), documents = null } = {}) {
  const out = [];
  const add = (kind, ...dirs) => dirs.forEach((dir) => dir && out.push({ kind, dir }));
  if (platform === 'win32') {
    const user = env.USERPROFILE || home;
    const app = env.APPDATA || path.join(user, 'AppData', 'Roaming');
    const local = env.LOCALAPPDATA || path.join(user, 'AppData', 'Local');
    const papers = [...new Set([documents, path.join(user, 'Documents'), env.OneDrive && path.join(env.OneDrive, 'Documents')].filter(Boolean))];
    const minecraft = path.join(app, '.minecraft');
    add('official', minecraft);
    add('lunar', path.join(user, '.lunarclient'));
    add('dawn', env.DAWN_LAUNCHER_HOME, path.join(app, '.dawn'), path.join(user, '.dawn'));
    add('feather', path.join(app, '.feather'));
    add('badlion', path.join(app, 'Badlion Client'));
    add('labymod', minecraft);
    add('norisk', path.join(app, 'noriskclientv3'), path.join(app, 'NoRiskClient'), path.join(app, 'gg.norisk.app'), path.join(app, 'norisk'));
    add('oneclient', path.join(app, 'Polyfrost', 'OneClient'), path.join(local, 'Polyfrost', 'OneClient', 'data'));
    add('curseforge', path.join(user, 'curseforge', 'minecraft', 'Instances'), ...papers.flatMap((d) => [path.join(d, 'curseforge', 'minecraft', 'Instances'), path.join(d, 'Curse', 'Minecraft', 'Instances')]));
    add('modrinth', env.THESEUS_CONFIG_DIR, path.join(app, 'ModrinthApp'), path.join(app, 'com.modrinth.theseus'));
    add('prism', env.PRISMLAUNCHER_DATA_DIR, path.join(app, 'PrismLauncher'), path.join(user, 'scoop', 'persist', 'prismlauncher'));
    add('polymc', path.join(app, 'PolyMC'));
    add('multimc', path.join(app, 'MultiMC'), path.join(user, 'MultiMC'), path.join(user, 'Desktop', 'MultiMC'), path.join(user, 'Downloads', 'MultiMC'), 'C:\\MultiMC');
    add('atlauncher', path.join(app, 'ATLauncher'));
    add('gdlauncher', path.join(app, 'gdlauncher_carbon'), path.join(app, 'gdlauncher_next'));
    add('ftb', path.join(user, '.ftba'), path.join(local, '.ftba'), path.join(local, 'FTBApp'));
    add('technic', path.join(app, '.technic'));
    add('tlauncher', path.join(app, '.tlauncher'));
    add('sklauncher', path.join(app, '.sklauncher'));
    return { minecraft, dirs: out };
  }
  const mac = platform === 'darwin';
  const support = path.join(home, 'Library', 'Application Support');
  const data = mac ? support : env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const config = mac ? support : env.XDG_CONFIG_HOME || path.join(home, '.config');
  const flatpak = (id, ...rest) => (mac ? null : path.join(home, '.var', 'app', id, ...rest));
  const minecraft = mac ? path.join(support, 'minecraft') : path.join(home, '.minecraft');
  add('official', minecraft, flatpak('com.mojang.Minecraft', '.minecraft'));
  add('lunar', path.join(home, '.lunarclient'), flatpak('com.lunarclient.LunarClient', '.lunarclient'));
  add('dawn', env.DAWN_LAUNCHER_HOME, path.join(home, '.dawn'), mac && path.join(support, '.dawn'));
  add('feather', path.join(home, '.feather'), mac && path.join(support, '.feather'));
  add('badlion', path.join(config, 'Badlion Client'));
  add('labymod', minecraft);
  add('norisk', path.join(data, 'noriskclientv3'), path.join(data, 'NoRiskClient'), path.join(data, 'norisk'));
  add('oneclient', path.join(data, 'Polyfrost', 'OneClient'), path.join(data, 'oneclient'));
  add('curseforge', ...[...new Set([documents, path.join(home, 'Documents'), home].filter(Boolean))].map((d) => path.join(d, 'curseforge', 'minecraft', 'Instances')));
  add('modrinth', path.join(data, 'ModrinthApp'), path.join(data, 'com.modrinth.theseus'), flatpak('com.modrinth.ModrinthApp', 'data', 'ModrinthApp'));
  add('prism', path.join(data, 'PrismLauncher'), flatpak('org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher'));
  add('polymc', path.join(data, 'PolyMC'));
  add('multimc', path.join(data, 'multimc'), path.join(home, 'MultiMC'), mac && '/Applications/MultiMC.app/Data');
  add('atlauncher', path.join(data, mac ? 'ATLauncher' : 'atlauncher'));
  add('gdlauncher', path.join(data, 'gdlauncher_carbon'), path.join(config, 'gdlauncher_next'));
  add('ftb', path.join(home, '.ftba'));
  add('technic', path.join(mac ? support : home, mac ? 'technic' : '.technic'));
  add('tlauncher', path.join(mac ? support : home, mac ? 'tlauncher' : '.tlauncher'));
  add('sklauncher', path.join(mac ? support : home, mac ? 'sklauncher' : '.sklauncher'));
  return { minecraft, dirs: out };
}

const READERS = {
  official: readOfficial, lunar: readLunar, dawn: readDawn, feather: readFeather, badlion: readBadlion, labymod: readLabyMod, norisk: readNoRisk, oneclient: readOneClient,
  curseforge: (dir) => readInstances(dir, 'curseforge'), prism: (dir) => readMmc(dir, 'prism'), polymc: (dir) => readMmc(dir, 'polymc'), multimc: (dir) => readMmc(dir, 'multimc'),
  modrinth: readModrinth, atlauncher: (dir) => readInstances(path.join(dir, 'instances'), 'atlauncher'), gdlauncher: readGdLauncher, ftb: (dir) => readInstances(path.join(dir, 'instances'), 'ftb'),
  technic: readTechnic, tlauncher: readTLauncher, sklauncher: readSkLauncher,
};

/** What was found, counted: + mods, worlds. Two entries for the same thing are one. */
async function finish(list) {
  const seen = new Set();
  const unique = list.filter((x) => {
    const key = [x.kind, keyOf(x.gameDir), x.mc, x.loader, keyOf(partOf(x, 'mods') ?? x.gameDir)].join('|');
    return !seen.has(key) && seen.add(key);
  });
  return mapLimit(unique, 8, async (x) => ({ ...x, ...(await countContent(x)) }));
}

/** Everything the other launchers and clients have in their usual places – one that cannot be read does not stop the others. */
async function scan(places = roots()) {
  const minecraft = (await isDir(places.minecraft)) ? places.minecraft : null;
  const lists = await mapLimit(places.dirs, 4, async ({ kind, dir }) => {
    if (kind !== 'badlion' && kind !== 'tlauncher' && !(await isDir(dir))) return [];
    try {
      return (await READERS[kind](dir, { minecraft })).slice(0, MAX_INSTANCES);
    } catch {
      return [];
    }
  });
  return finish(lists.flat());
}

/**
 * A folder the player picked: an instance, a folder of instances, the whole folder of a launcher or a client, a game folder
 * (.minecraft), a saves folder or a single world. → [found]; [] = nothing of Minecraft there.
 */
async function readFolder(dir, places = roots()) {
  if (!(await isDir(dir))) return []; // (a link is not followed)
  const minecraft = (await isDir(places.minecraft)) ? places.minecraft : null;
  const self = await readInstance(dir);
  if (self) return finish([self]);
  const known = places.dirs.find((p) => keyOf(p.dir) === keyOf(dir) && p.kind !== 'labymod');
  const attempts = [
    ...(known ? [() => READERS[known.kind](dir, { minecraft })] : []),
    () => readInstances(dir),
    () => readMmc(dir),
    async () => ((await isFile(path.join(dir, 'db', 'profiles.db'))) ? readLunar(dir, { minecraft }) : []),
    async () => ((await isDir(path.join(dir, 'profiles'))) && !(await isFile(path.join(dir, 'app.db'))) ? readDawn(dir, { minecraft: null }) : []),
    async () => ((await isFile(path.join(dir, 'app.db'))) || (await isDir(path.join(dir, 'profiles'))) ? readModrinth(dir) : []),
    async () => ((await isFile(path.join(dir, 'user_data.db'))) ? readOneClient(dir) : []),
    async () => ((await isFile(path.join(dir, 'meta', 'app.db'))) ? readNoRisk(dir) : []),
    async () => ((await isFile(path.join(dir, 'launcher_profiles.json'))) ? readOfficial(dir) : []),
    async () => ((await isDir(path.join(dir, 'data', 'instances'))) ? readGdLauncher(dir) : []),
    async () => ((await isDir(path.join(dir, 'modpacks'))) ? readTechnic(dir) : []),
    async () => {
      // one profile of Dawn, one of the Modrinth App
      const root = path.dirname(path.dirname(dir));
      if (path.basename(path.dirname(dir)) !== 'profiles') return [];
      const list = [...(await readDawn(root, { minecraft: null })), ...(await readModrinth(root))];
      return list.filter((x) => keyOf(x.dir) === keyOf(dir));
    },
    async () => ((await isGameDir(dir)) ? [await guessed('folder', dir, dir, path.basename(dir))] : []),
    async () => {
      // the folder saves\ itself, one with worlds in it, or a single world
      const worldIn = async (d) => (await isFile(path.join(d, 'level.dat'))) || (await isFile(path.join(d, 'level.dat_old')));
      const saves = (await worldIn(dir)) ? path.dirname(dir) : (await Promise.all((await foldersIn(dir)).map(worldIn))).some(Boolean) ? dir : null;
      if (!saves) return [];
      const none = Object.fromEntries(PARTS.map((p) => [p, null]));
      return [await guessed('folder', dir, saves, path.basename(dir), { parts: { ...none, saves } })];
    },
    async () => readInstances(path.join(dir, 'instances')),
    async () => {
      for (const sub of ['.minecraft', 'minecraft']) if (await isGameDir(path.join(dir, sub))) return [await guessed('folder', dir, path.join(dir, sub), path.basename(dir))];
      return [];
    },
  ];
  for (const attempt of attempts) {
    const list = await attempt().catch(() => []);
    if (list.length) return finish(list.slice(0, MAX_INSTANCES));
  }
  return [];
}

module.exports = {
  SOURCES, PARTS, MAX_INSTANCES, roots, scan, readFolder, readInstance, readInstances, partOf, playersMod, countContent, isDir, isFile, keyOf, line,
  parseCurseForge, parseMmcPack, parseInstanceCfg, fromVersionId, versionIn, fromLog, withDatabase, loaderNamed,
};
