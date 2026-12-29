'use strict';

/* Where the other launchers and clients keep worlds and settings (src/main/otherclients.js), and bringing them over: a whole
   instance (importer.js), or worlds, settings, servers and packs into an instance one has (bring.js). Every folder here is made
   up after what is described at the top of otherclients.js – no such client runs in the tests. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const clients = require('../src/main/otherclients');
const { createImporter, copyInstance } = require('../src/main/importer');
const { createBringer } = require('../src/main/bring');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { writeNbt, tag } = require('../src/main/nbt');
const { tmpDir } = require('./helpers');

const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};
const level = (name, version = '1.21.1', played = 1_700_000_000_000) => zlib.gzipSync(writeNbt({ name: '', type: 'compound', value: new Map([['Data', tag.compound({ LevelName: tag.string(name), LastPlayed: tag.long(BigInt(played)), Version: tag.compound({ Name: tag.string(version) }) })]]) }, { gzip: false }));
const world = (saves, folder, version, played) => write(path.join(saves, folder, 'level.dat'), level(folder, version, played));
const OPTIONS = 'version:3955\nfov:0.5\nkey_key.jump:key.keyboard.space\n';
const servers = (...list) => writeNbt({ name: '', type: 'compound', value: new Map([['servers', tag.list('compound', list.map((ip) => tag.compound({ name: tag.string(ip), ip: tag.string(ip) })))]]) }, { gzip: false });
function database(file, sql) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  for (const s of sql) db.exec(s);
  db.close();
}
/** A Windows user's folders, made up. */
function computer() {
  const home = tmpDir('gracz');
  const app = path.join(home, 'AppData', 'Roaming');
  const local = path.join(home, 'AppData', 'Local');
  const mc = path.join(app, '.minecraft');
  return { home, app, local, mc, places: clients.roots({ platform: 'win32', env: { USERPROFILE: home, APPDATA: app, LOCALAPPDATA: local }, home }) };
}
const short = (list) => list.map((x) => [x.kind, x.name, x.mc, x.loader, x.mods, x.worlds]);
const tree = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map((x) => String(x).replaceAll('\\', '/')).filter((x) => fs.statSync(path.join(dir, x)).isFile()).sort() : []);

test('roots: every launcher and client in its usual place on each system', () => {
  const { places, app, home } = computer();
  const at = (kind) => places.dirs.filter((d) => d.kind === kind).map((d) => d.dir);
  assert.equal(places.minecraft, path.join(app, '.minecraft'));
  assert.deepEqual([at('lunar'), at('feather'), at('modrinth')[0], at('prism')[0]], [[path.join(home, '.lunarclient')], [path.join(app, '.feather')], path.join(app, 'ModrinthApp'), path.join(app, 'PrismLauncher')]);
  assert.ok(at('dawn').includes(path.join(app, '.dawn')) && at('curseforge')[0].endsWith(path.join('curseforge', 'minecraft', 'Instances')));
  const kinds = new Set(Object.keys(clients.SOURCES).filter((k) => k !== 'folder'));
  for (const platform of ['win32', 'darwin', 'linux']) {
    const list = clients.roots({ platform, env: {}, home: '/home/gracz' });
    assert.deepEqual([...kinds].filter((k) => !list.dirs.some((d) => d.kind === k)), [], `${platform}: every one has a place`);
    assert.ok(list.dirs.every((d) => typeof d.dir === 'string' && d.dir));
  }
  // „Dokumenty” moved into OneDrive carries the system's own name for it: only the system can tell
  const documents = path.join(home, 'OneDrive', 'Dokumenty');
  const curse = clients.roots({ platform: 'win32', env: { USERPROFILE: home, OneDrive: path.join(home, 'OneDrive') }, home, documents }).dirs.filter((d) => d.kind === 'curseforge').map((d) => d.dir);
  assert.ok(curse.includes(path.join(documents, 'curseforge', 'minecraft', 'Instances')));
  assert.equal(new Set(curse).size, curse.length);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8'), /importPlaces: importRoots\(\{ documents: documentsDir\(\) \}\)/);
  assert.ok(clients.roots({ platform: 'linux', env: {}, home: '/home/gracz' }).dirs.some((d) => d.dir.includes('org.prismlauncher.PrismLauncher')), 'the Flatpak too');
});

test('version names of every launcher', () => {
  const pick = (id) => Object.values(clients.fromVersionId(id) ?? {});
  assert.deepEqual(pick('fabric-loader-0.16.9-1.21.4'), ['1.21.4', 'fabric', '0.16.9']);
  assert.deepEqual(pick('quilt-loader-0.23.1-1.20.1'), ['1.20.1', 'quilt', '0.23.1']);
  assert.deepEqual(pick('1.20.1-forge-47.2.0'), ['1.20.1', 'forge', '47.2.0']);
  assert.deepEqual(pick('1.8.9-forge1.8.9-11.15.1.2318-1.8.9'), ['1.8.9', 'forge', '11.15.1.2318-1.8.9']);
  assert.deepEqual(pick('neoforge-21.1.77'), ['1.21.1', 'neoforge', '21.1.77']);
  assert.deepEqual(pick('neoforge-21.0.10'), ['1.21', 'neoforge', '21.0.10']);
  assert.deepEqual([pick('26.4.1'), pick('1.8.9'), pick('24w14a'), pick('OptiFine'), pick(null)], [['26.4.1', 'vanilla', null], ['1.8.9', 'vanilla', null], ['24w14a', 'vanilla', null], [], []]);
});

test('Lunar Client: the profiles of its database, the shared game folder, only the player’s own mods', async () => {
  const c = computer();
  const lunar = path.join(c.home, '.lunarclient');
  world(path.join(c.mc, 'saves'), 'Survival', '1.21.11');
  write(path.join(c.mc, 'options.txt'), OPTIONS);
  write(path.join(c.mc, 'mods', 'cudzy.jar'), 'from the official launcher');
  database(path.join(lunar, 'db', 'profiles.db'), [
    'CREATE TABLE profiles (id TEXT, name TEXT, path TEXT, type TEXT, game_version TEXT, loaders TEXT, loader_version TEXT, game_directory TEXT, mods_directory TEXT, is_badlion INTEGER)',
    'CREATE TABLE secrets (token TEXT)',
    `INSERT INTO profiles VALUES ('1', '1.21.11', 'p1', 'lunar', '1.21.11', '["ichor","fabric"]', '0.17.2', NULL, '${path.join(lunar, 'profiles', 'p1', 'mods')}', 0)`,
    "INSERT INTO profiles VALUES ('2', '1.8.9', 'p2', 'lunar', '1.8.9', '[\"ichor\"]', NULL, NULL, NULL, 0)",
    "INSERT INTO profiles VALUES ('3', 'Osobny', 'p3', 'lunar', '1.20.1', '[]', NULL, NULL, NULL, 0)",
    "INSERT INTO profiles VALUES ('4', 'PvP', 'p4', 'badlion', '1.8.9', '[]', NULL, NULL, NULL, 1)",
    "INSERT INTO profiles VALUES ('5', 'Zły', '../../x', 'lunar', '1.21.1', '[]', NULL, NULL, NULL, 0)",
  ]);
  write(path.join(lunar, 'profiles', 'p1', 'mods', 'fabric-1.21.11', 'moj.jar'), 'x');
  write(path.join(lunar, 'profiles', 'p1', 'mods', 'fabric-1.21.11', 'lunar-client.jar'), 'x');
  write(path.join(lunar, 'profiles', 'p1', 'mods', 'fabric-1.21.11', 'dependencies', 'lib.jar'), 'x');
  // a profile with a folder of its own (Isolated Profiles)
  world(path.join(lunar, 'profiles', 'p3', 'saves'), 'Moj', '1.20.1');
  const copies = () => fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith('hammer-import-'));
  const before = copies();
  const list = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => d.kind === 'lunar') });
  assert.deepEqual(short(list), [
    ['lunar', 'Lunar 1.21.11', '1.21.11', 'fabric', 1, 1], ['lunar', 'Lunar 1.8.9', '1.8.9', 'vanilla', 0, 1], ['lunar', 'Osobny', '1.20.1', 'vanilla', 0, 1], ['badlion', 'PvP', '1.8.9', 'vanilla', 0, 1], ['lunar', 'Zły', '1.21.1', 'vanilla', 0, 1],
  ]);
  assert.deepEqual(list.map((x) => x.shared), [true, true, false, true, true]);
  const target = tmpDir('cel');
  await copyInstance(list[0], target);
  assert.deepEqual(tree(target), ['mods/moj.jar', 'options.txt', 'saves/Survival/level.dat'], 'no client’s own mod, no libraries, nobody else’s mods');
  assert.deepEqual(copies().filter((x) => !before.includes(x)), [], 'the copy of the database is gone');
  // the game folder set in Lunar's settings; without a database there is still one entry, and the window asks for the version
  const other = path.join(c.home, 'Gry', 'mc');
  world(path.join(other, 'saves'), 'Inny', '1.19.4');
  fs.rmSync(path.join(lunar, 'db'), { recursive: true });
  write(path.join(lunar, 'settings', 'launcher.json'), { settings: { gameDirectory: other } });
  const [one] = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => d.kind === 'lunar') });
  assert.deepEqual([one.gameDir, one.mc, one.ask, one.worlds], [other, '1.19.4', true, 1]);
});

test('Dawn: a profile that syncs has its worlds with the group, its mods and packs with itself', async () => {
  const c = computer();
  const dawn = path.join(c.app, '.dawn');
  const profile = path.join(dawn, 'profiles', 'dawn-perf');
  const group = path.join(dawn, 'auto-sync', 'groups', 'default');
  write(path.join(profile, 'profile.json'), { schemaVersion: 4, profile: { id: 'dawn-perf', name: 'Dawn', minecraftVersion: '1.21.4', loader: { kind: 'Fabric', version: '0.16.9' }, settings: { autoSyncMembership: { kind: 'Member', groupId: 'default' } } } });
  write(path.join(profile, 'dawn-managed-client-mods.json'), { mods: [{ fileName: 'Core.jar' }] });
  for (const jar of ['core.jar', 'dawn-client.jar', 'sodium.jar']) write(path.join(profile, 'private-game-content', 'mods', jar), jar);
  write(path.join(profile, 'private-game-content', 'resourcepacks', 'Paczka.zip'), 'zip');
  write(path.join(profile, 'private-game-content', 'options.txt'), 'fullscreen:false\n');
  world(path.join(group, 'saves'), 'Teraz', '1.21.4');
  write(path.join(group, 'servers.dat'), servers('mc.example.net'));
  write(path.join(group, 'feather', 'mc_options_v2.txt'), OPTIONS);
  world(path.join(profile, '.minecraft', 'saves'), 'Stary', '1.20.1');
  // one that does not sync plays in its own .minecraft
  write(path.join(dawn, 'profiles', 'sam', 'profile.json'), { schemaVersion: 4, profile: { id: 'sam', name: 'Budowanie', minecraftVersion: '1.20.1', loader: { kind: 'Vanilla' } } });
  world(path.join(dawn, 'profiles', 'sam', '.minecraft', 'saves'), 'Zamek', '1.20.1');
  write(path.join(dawn, 'accounts.local.json'), { token: 'secret' });
  const list = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => d.kind === 'dawn') });
  assert.deepEqual(short(list), [['dawn', 'Dawn', '1.21.4', 'fabric', 1, 1], ['dawn', 'Budowanie', '1.20.1', 'vanilla', 0, 1]]);
  const target = tmpDir('cel');
  await copyInstance(list[0], target);
  assert.deepEqual(tree(target), ['mods/sodium.jar', 'options.txt', 'resourcepacks/Paczka.zip', 'saves/Teraz/level.dat', 'servers.dat']);
  assert.equal(fs.readFileSync(path.join(target, 'options.txt'), 'utf8'), OPTIONS, 'the real settings, under the game’s own name');
  // its folder moved to another place
  const moved = path.join(c.home, 'D', 'dawn');
  fs.mkdirSync(path.dirname(moved), { recursive: true });
  fs.renameSync(dawn, moved);
  write(path.join(dawn, 'launcher-home.local.json'), { schemaVersion: 1, launcherHome: moved });
  assert.equal((await clients.scan({ ...c.places, dirs: [{ kind: 'dawn', dir: dawn }] })).length, 2);
});

test('Feather, Badlion, LabyMod: they play in .minecraft – the worlds are there, the mods are kept apart', async () => {
  const c = computer();
  world(path.join(c.mc, 'saves'), 'Bedwars', '1.8.9', 2_000);
  write(path.join(c.mc, 'options.txt'), OPTIONS);
  write(path.join(c.mc, 'mods', 'cudzy.jar'), 'x');
  write(path.join(c.app, '.feather', 'settings.json'), { mcPath: c.mc });
  write(path.join(c.app, '.feather', 'mods', 'feather-mods.json'), { selectedVersion: '1.21.4-fabric' });
  write(path.join(c.app, '.feather', 'user-mods', '1.20.1-fabric', 'moj.jar'), 'x');
  write(path.join(c.app, 'Badlion Client', 'Data', '1.8.9.jar'), 'x');
  write(path.join(c.mc, 'labymod-neo', 'fabric', '1.21.11', 'mods', 'a.jar'), 'x');
  const list = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => ['feather', 'badlion', 'labymod'].includes(d.kind)) });
  assert.deepEqual(short(list), [
    ['feather', 'Feather 1.21.4', '1.21.4', 'fabric', 0, 1], ['feather', 'Feather 1.20.1', '1.20.1', 'fabric', 1, 1], ['badlion', 'Badlion 1.8.9', '1.8.9', 'vanilla', 0, 1], ['labymod', 'LabyMod 1.21.11', '1.21.11', 'fabric', 1, 1],
  ]);
  assert.ok(list.every((x) => x.shared));
  assert.equal(list[2].ask, true, 'Badlion plays many versions in one folder: the window asks');
});

test('the official launcher: profiles with their own folders, versions by their own files, folders of single versions', async () => {
  const c = computer();
  write(path.join(c.mc, 'versions', 'version_manifest_v2.json'), { latest: { release: '26.4.1', snapshot: '27w01a' } });
  write(path.join(c.mc, 'versions', 'Moj Fabric', 'Moj Fabric.json'), { id: 'Moj Fabric', inheritsFrom: '1.21.4', libraries: [{ name: 'org.ow2.asm:asm:9' }, { name: 'net.fabricmc:fabric-loader:0.16.9' }] });
  write(path.join(c.mc, 'versions', 'ForgeOptiFine 1.20.1', 'ForgeOptiFine 1.20.1.json'), { inheritsFrom: '1.20.1', arguments: { game: ['--fml.forgeVersion', '47.2.0', '--fml.mcVersion', '1.20.1'] }, libraries: [{ name: 'net.minecraftforge:fmlloader:1.20.1-47.2.0' }] });
  world(path.join(c.mc, 'versions', 'ForgeOptiFine 1.20.1', 'saves'), 'W wersji', '1.20.1');
  world(path.join(c.mc, 'saves'), 'Glowny', '26.4.1');
  write(path.join(c.mc, 'mods', 'fabricowy.jar'), 'x');
  const own = path.join(c.home, 'Osobny folder');
  world(path.join(own, 'saves'), 'Osobny', '1.21.4');
  write(path.join(c.mc, 'launcher_profiles.json'), {
    profiles: {
      a: { type: 'latest-release', lastVersionId: 'latest-release', lastUsed: '2026-12-20T10:00:00Z', name: '' },
      b: { type: 'latest-snapshot', lastVersionId: 'latest-snapshot', lastUsed: '1970-01-01T00:00:00Z' },
      c: { type: 'custom', name: 'Fabryka', lastVersionId: 'Moj Fabric', lastUsed: '2026-12-10T10:00:00Z', gameDir: own },
      d: { type: 'custom', name: 'Fabric tutaj', lastVersionId: 'Moj Fabric', lastUsed: '2026-12-09T10:00:00Z' },
      e: { type: 'custom', name: 'Znikl', lastVersionId: '1.8.9', lastUsed: '2026-12-08T10:00:00Z', gameDir: path.join(c.home, 'nie ma') },
    },
    authenticationDatabase: { x: { accessToken: 'secret' } },
  });
  const list = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => d.kind === 'official') });
  assert.deepEqual(short(list), [
    ['official', 'Minecraft 26.4.1', '26.4.1', 'vanilla', 0, 1], ['official', 'Fabryka', '1.21.4', 'fabric', 0, 1], ['official', 'Fabric tutaj', '1.21.4', 'fabric', 1, 1], ['official', 'ForgeOptiFine 1.20.1', '1.20.1', 'forge', 0, 1],
  ]);
  assert.deepEqual(list.map((x) => [x.shared ?? false, x.loaderVersion]), [[true, null], [false, '0.16.9'], [true, '0.16.9'], [false, '47.2.0']]);
});

test('Modrinth App, NoRisk Client, OneClient: their databases; the Modrinth App from before it had one', async () => {
  const c = computer();
  const app = path.join(c.app, 'ModrinthApp');
  const custom = path.join(c.home, 'modrinth');
  database(path.join(app, 'app.db'), [
    'CREATE TABLE settings (custom_dir TEXT)', `INSERT INTO settings VALUES ('${custom}')`,
    'CREATE TABLE instances (id TEXT, path TEXT, name TEXT, applied_content_set_id TEXT)', 'CREATE TABLE instance_content_sets (id TEXT, game_version TEXT, loader TEXT, loader_version TEXT)',
    "INSERT INTO instances VALUES ('1', 'Fabulously', 'Fabulously Optimized', 's1'), ('2', '../../etc', 'zle', 's1'), ('3', 'Nie ma', 'Nie ma', 's1')", "INSERT INTO instance_content_sets VALUES ('s1', '1.21.4', 'fabric', '0.16.9')",
  ]);
  write(path.join(custom, 'profiles', 'Fabulously', 'mods', 'a.jar'), 'x');
  world(path.join(custom, 'profiles', 'Fabulously', 'saves'), 'Swiat', '1.21.4');
  // the version before: one table „profiles”
  const old = path.join(c.app, 'com.modrinth.theseus');
  write(path.join(old, 'profiles', 'Stary', 'profile.json'), { metadata: { name: 'Stary modpack', game_version: '1.19.2', loader: 'forge', loader_version: { id: '43.2.0' } } });
  database(path.join(c.app, 'noriskclientv3', 'meta', 'app.db'), ['CREATE TABLE profiles (id TEXT, name TEXT, path TEXT, game_version TEXT, loader TEXT, loader_version TEXT)', "INSERT INTO profiles VALUES ('1', 'NoRisk', 'main', '1.21.11', 'fabric', NULL), ('2', 'zly', '../../../x', '1.21', 'fabric', NULL)"]);
  write(path.join(c.app, 'noriskclientv3', 'profiles', 'main', 'custom_mods', 'moj.jar'), 'x');
  write(path.join(c.app, 'noriskclientv3', 'profiles', 'main', 'custom_mods', 'nrc-core.jar'), 'x');
  const one = path.join(c.app, 'Polyfrost', 'OneClient');
  database(path.join(one, 'user_data.db'), ['CREATE TABLE clusters (name TEXT, folder_name TEXT, mc_version TEXT, mc_loader INTEGER, mc_loader_version TEXT)', "INSERT INTO clusters VALUES ('1.8.9 PvP', '1.8.9 forge', '1.8.9', 1, NULL), ('Ornithe', 'orn', '1.8.9', 5, NULL)"]);
  write(path.join(one, 'clusters', '1.8.9 forge', 'mods', 'm.jar'), 'x');
  world(path.join(one, '.minecraft', 'saves'), 'Wspolny', '1.8.9');
  const list = await clients.scan({ ...c.places, dirs: c.places.dirs.filter((d) => ['modrinth', 'norisk', 'oneclient'].includes(d.kind)) });
  const by = (kind) => short(list.filter((x) => x.kind === kind));
  assert.deepEqual(by('modrinth'), [['modrinth', 'Fabulously Optimized', '1.21.4', 'fabric', 1, 1], ['modrinth', 'Stary modpack', '1.19.2', 'forge', 0, 0]]);
  assert.deepEqual(by('norisk'), [['norisk', 'NoRisk', '1.21.11', 'fabric', 1, 0]]);
  assert.deepEqual(by('oneclient').map((x) => x.slice(1, 4)), [['1.8.9 PvP', '1.8.9', 'forge'], ['Ornithe', '1.8.9', null]]);
  assert.match(list.find((x) => x.name === 'Ornithe').problem, /nie obsługuje loadera Ornithe/);
});

test('ATLauncher, GDLauncher (both), FTB App, Technic, SKlauncher', async () => {
  const c = computer();
  write(path.join(c.app, 'ATLauncher', 'instances', 'Pack', 'instance.json'), { id: '1.20.1', launcher: { name: 'Paczka AT', loaderVersion: { type: 'Forge', version: '47.2.0' }, account: 'x' } });
  write(path.join(c.app, 'gdlauncher_carbon', 'data', 'instances', 'a', 'instance.json'), { _version: '1', name: 'Carbon', game_configuration: { version: { release: '1.21.1', modloaders: [{ type: 'Neoforge', version: '21.1.77' }] } } });
  world(path.join(c.app, 'gdlauncher_carbon', 'data', 'instances', 'a', 'instance', 'saves'), 'GD', '1.21.1');
  write(path.join(c.app, 'gdlauncher_next', 'instances', 'Stary GD', 'config.json'), { loader: { loaderType: 'forge', mcVersion: '1.16.5', loaderVersion: '1.16.5-36.2.39' } });
  write(path.join(c.app, 'gdlauncher_next', 'instances', 'Stary GD', 'mods', '__JLF__.jar'), 'x');
  write(path.join(c.home, '.ftba', 'instances', 'uuid', 'instance.json'), { name: 'FTB Pack', mcVersion: '1.20.1', modLoader: '1.20.1-forge-47.3.0' });
  write(path.join(c.app, '.technic', 'modpacks', 'tekkit', 'bin', 'version.json'), { id: '1.12.2-forge-14.23.5.2860', inheritsFrom: '1.12.2' });
  world(path.join(c.app, '.sklauncher', 'instances', 'Moja', 'saves'), 'SK', '1.21.4');
  write(path.join(c.app, '.sklauncher', 'instances', 'Moja', 'logs', 'latest.log'), '[main/INFO]: Loading Minecraft 1.21.4 with Fabric Loader 0.16.9\n');
  const list = await clients.scan(c.places);
  assert.deepEqual(short(list), [
    ['atlauncher', 'Paczka AT', '1.20.1', 'forge', 0, 0], ['gdlauncher', 'Carbon', '1.21.1', 'neoforge', 0, 1], ['gdlauncher', 'Stary GD', '1.16.5', 'forge', 0, 0], ['ftb', 'FTB Pack', '1.20.1', 'forge', 0, 0],
    ['technic', 'tekkit', '1.12.2', 'forge', 0, 0], ['sklauncher', 'Moja', '1.21.4', 'fabric', 0, 1],
  ]);
  assert.deepEqual(list.map((x) => x.loaderVersion), ['47.2.0', '21.1.77', '36.2.39', '47.3.0', '14.23.5.2860', '0.16.9']);
});

test('damaged files, wrong databases and links: the others are still found', async () => {
  const c = computer();
  write(path.join(c.home, '.lunarclient', 'db', 'profiles.db'), 'this is not a database');
  write(path.join(c.app, 'ModrinthApp', 'app.db'), '');
  write(path.join(c.app, '.dawn', 'profiles', 'x', 'profile.json'), '{ nope');
  write(path.join(c.mc, 'launcher_profiles.json'), '{"profiles": 7}');
  world(path.join(c.mc, 'saves'), 'Jest', '1.21.1');
  world(path.join(c.home, 'gdzie indziej'), 'Cudzy', '1.21.1');
  let linked = true;
  try {
    fs.symlinkSync(path.join(c.home, 'gdzie indziej'), path.join(c.app, 'link'), 'dir');
  } catch {
    linked = false; // Windows without the right to make links
  }
  const list = await clients.scan(c.places);
  assert.deepEqual([...new Set(list.map((x) => x.kind))], ['official', 'lunar']);
  assert.ok(list.every((x) => x.ask && x.mc === '1.21.1' && x.worlds === 1));
  if (linked) assert.deepEqual(await clients.readFolder(path.join(c.app, 'link'), c.places), []);
});

test('a folder picked by hand: .minecraft of anything, saves, one world, a client’s whole folder', async () => {
  const c = computer();
  const any = path.join(c.home, 'Jakis Klient', 'game');
  world(path.join(any, 'saves'), 'A', '1.20.4', 5_000);
  world(path.join(any, 'saves'), 'B', '1.19.4', 1_000);
  write(path.join(any, 'options.txt'), OPTIONS);
  const pick = async (dir) => (await clients.readFolder(dir, c.places)).map((x) => [x.kind, x.mc, x.worlds, Boolean(x.ask)]);
  assert.deepEqual(await pick(any), [['folder', '1.20.4', 2, true]], 'the version of the world played last');
  assert.deepEqual(await pick(path.join(any, 'saves')), [['folder', '1.20.4', 2, true]]);
  assert.deepEqual(await pick(path.join(any, 'saves', 'B')), [['folder', '1.20.4', 2, true]]);
  assert.deepEqual(await pick(path.join(c.home, 'Jakis Klient')), []);
  write(path.join(c.home, 'dawn', 'profiles', 'p', 'profile.json'), { profile: { name: 'P', minecraftVersion: '1.21.4', loader: { kind: 'Fabric' } } });
  world(path.join(c.home, 'dawn', 'profiles', 'p', '.minecraft', 'saves'), 'W', '1.21.4');
  assert.deepEqual(await pick(path.join(c.home, 'dawn')), [['dawn', '1.21.4', 1, false]]);
  assert.deepEqual(await pick(path.join(c.home, 'dawn', 'profiles', 'p')), [['dawn', '1.21.4', 1, false]]);
});

const versionsApi = { minecraftVersions: async () => ['26.4.1', '1.21.4', '1.21.1', '1.8.9'].map((id) => ({ id })), loaderVersions: async (loader) => (loader === 'fabric' ? [{ version: '0.17.2' }] : []) };

test('import: what one plays in a client becomes an instance – the asked version, Fabric with Hammer Client, only what was ticked', async () => {
  const c = computer();
  world(path.join(c.mc, 'saves'), 'Bedwars', '1.8.9');
  write(path.join(c.mc, 'options.txt'), OPTIONS);
  write(path.join(c.mc, 'servers.dat'), servers('mc.example.net'));
  write(path.join(c.app, 'Badlion Client', 'Data', '1.8.9.jar'), 'x');
  const instances = createInstances(createPaths(path.join(c.home, 'launcher')));
  const importer = createImporter({ instances, versionsApi, places: { ...c.places, dirs: c.places.dirs.filter((d) => d.kind === 'badlion') }, hammerFits: (mc) => mc !== '1.21.1' });
  const [it] = await importer.scan();
  assert.deepEqual([it.source, it.name, it.mc, it.ask, it.shared], ['Badlion Client', 'Badlion 1.8.9', '1.8.9', true, true]);
  const there = await importer.parts(it.token);
  assert.deepEqual(Object.entries(there).filter(([, v]) => v).map(([k]) => k), ['saves', 'options.txt', 'servers.dat']);
  assert.ok(there.saves.size > 0);
  const { instance } = await importer.install(it.token, { mc: '1.21.4', take: ['saves', 'nope'] });
  assert.deepEqual([instance.name, instance.mcVersion, instance.loader, instance.hammerClient, instance.serversImported], ['Badlion 1.21.4', '1.21.4', 'fabric', true, undefined]);
  assert.ok(fs.existsSync(path.join(instance.dir, 'saves', 'Bedwars', 'level.dat')) && !fs.existsSync(path.join(instance.dir, 'servers.dat')));
  // without the client, or where it does not run, a plain Minecraft stays plain
  assert.equal((await importer.install(it.token, { mc: '1.21.4', hammerClient: false })).instance.loader, 'vanilla');
  assert.equal((await importer.install(it.token, { mc: '1.21.1' })).instance.loader, 'vanilla');
  await assert.rejects(importer.install(it.token, { mc: '9.9' }), /nie zna Minecrafta 9\.9/);
  await assert.rejects(importer.install(it.token, { mc: '../x' }), /Wybierz wersję/);
});

test('„Z innego klienta”: one folder of worlds once, whoever plays in it – and into an instance only what was ticked', async () => {
  const c = computer();
  world(path.join(c.mc, 'saves'), 'Survival', '1.21.4', 9_000);
  world(path.join(c.mc, 'saves'), 'Nowszy', '26.4.1', 5_000);
  write(path.join(c.mc, 'saves', 'nie swiat', 'x.txt'), 'x');
  write(path.join(c.mc, 'options.txt'), OPTIONS);
  write(path.join(c.mc, 'servers.dat'), servers('mc.example.net', 'pvp.example.net'));
  write(path.join(c.mc, 'resourcepacks', 'Paczka.zip'), 'zip');
  write(path.join(c.mc, 'resourcepacks', 'Folder', 'pack.mcmeta'), '{}');
  write(path.join(c.mc, 'resourcepacks', 'notatka.txt'), 'x');
  write(path.join(c.app, 'Badlion Client', 'Data', '1.8.9.jar'), 'x');
  write(path.join(c.home, '.lunarclient', 'settings', 'launcher.json'), {});
  world(path.join(c.app, '.dawn', 'profiles', 'p', '.minecraft', 'saves'), 'Zamek', '1.20.1');
  write(path.join(c.app, '.dawn', 'profiles', 'p', 'profile.json'), { profile: { name: 'Budowanie', minecraftVersion: '1.20.1', loader: { kind: 'Vanilla' } } });
  const instances = createInstances(createPaths(path.join(c.home, 'launcher')));
  const instance = instances.create({ name: 'Moja', mcVersion: '1.21.4', loader: 'fabric' });
  const bringer = createBringer({ places: c.places });
  const list = await bringer.list(instance);
  assert.deepEqual(list.map((p) => [p.name, p.main, p.sources, p.worlds, p.servers, p.options, p.resourcepacks, p.shaderpacks]), [
    [null, true, ['Minecraft Launcher', 'Lunar Client', 'Badlion Client'], 2, 2, true, 2, 0], ['Budowanie', false, ['Dawn'], 1, 0, false, 0, 0],
  ]);
  assert.ok(!JSON.stringify(list).includes(c.home), 'the window never gets a path');
  const [main] = list;
  assert.deepEqual((await bringer.worlds(main.token)).filter((w) => !w.broken).map((w) => [w.name, w.version]), [['Survival', '1.21.4'], ['Nowszy', '26.4.1']]);
  const before = tree(c.mc);
  write(path.join(instance.dir, 'resourcepacks', 'Paczka.zip'), 'moja');
  write(path.join(instance.dir, 'options.txt'), 'lang:pl_pl\n');
  assert.equal((await bringer.copyWorld(instance, main.token, 'Survival')).folder, 'Survival');
  assert.equal((await bringer.copyWorld(instance, main.token, 'Survival')).folder, 'Survival (2)');
  await assert.rejects(bringer.copyWorld(instance, main.token, '..'), /Nie ma już takiego świata/);
  assert.deepEqual(await bringer.packs(instance, main.token, 'resourcepacks'), { copied: 1, skipped: 1 });
  assert.equal(fs.readFileSync(path.join(instance.dir, 'resourcepacks', 'Paczka.zip'), 'utf8'), 'moja', 'a pack that is there stays');
  assert.deepEqual(await bringer.packs(instance, main.token, 'shaderpacks'), { copied: 0, skipped: 0 });
  assert.equal(bringer.options(instance, main.token).backup, 'options.txt.przed-importem');
  assert.match(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), /key_key\.jump/);
  assert.deepEqual(bringer.servers(instance, main.token), { found: true, added: 2, skipped: 0 });
  assert.deepEqual(tree(c.mc), before, 'the originals are only read');
  assert.throws(() => bringer.options(instance, 'nope'), /nieaktualna/);
  // the instance itself is never offered
  assert.deepEqual(await bringer.pick(instance, instance.dir), []);
  assert.equal((await bringer.pick(instance, path.join(c.mc, 'saves')))[0].worlds, 2);
});
