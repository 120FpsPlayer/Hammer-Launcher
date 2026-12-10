'use strict';

/* Import z innych launcherów (src/main/importer.js): CurseForge, Prism Launcher and MultiMC instances in made-up
   folders – what is read from them, and what a Hammer instance gets copied. Nothing of the computer running the
   tests is looked at. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createImporter, defaultDirs, parseCurseForge, parseMmcPack, parseInstanceCfg, readInstance, readFolder, scanDefaults, copyInstance } = require('../src/main/importer');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { tmpDir } = require('./helpers');

const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};

/** A CurseForge instance: minecraftinstance.json, the game in the folder itself. */
function curseForge(dir, { name = 'All the Mods', mc = '1.20.1', loader = 'forge-47.2.0', mods = 3 } = {}) {
  write(path.join(dir, 'minecraftinstance.json'), { name, gameVersion: mc, baseModLoader: loader ? { name: loader, minecraftVersion: mc } : null, installedAddons: [] });
  for (let i = 0; i < mods; i++) write(path.join(dir, 'mods', `mod${i}.jar`), `jar ${i}`);
  write(path.join(dir, 'mods', 'off.jar.disabled'), 'off');
  write(path.join(dir, 'config', 'a.toml'), 'x = 1');
  write(path.join(dir, 'saves', 'Swiat', 'level.dat'), 'level');
  write(path.join(dir, 'saves', 'Swiat', 'session.lock'), '');
  write(path.join(dir, 'options.txt'), 'fov:0.25\n');
  write(path.join(dir, 'logs', 'latest.log'), 'not copied');
  write(path.join(dir, 'crash-reports', 'c.txt'), 'not copied');
  return dir;
}

/** A Prism / MultiMC instance: instance.cfg + mmc-pack.json, the game in .minecraft (or minecraft). */
function mmc(dir, { name = 'Fabric 1.21', prism = true, components, gameDir = '.minecraft', mods = 2 } = {}) {
  write(path.join(dir, 'instance.cfg'), `${prism ? '[General]\n' : ''}InstanceType=OneSix\nname=${name}\niconKey=default\n`);
  write(path.join(dir, 'mmc-pack.json'), { formatVersion: 1, components: components ?? [{ uid: 'org.lwjgl3', version: '3.3.3' }, { uid: 'net.minecraft', version: '1.21.1' }, { uid: 'net.fabricmc.intermediary', version: '1.21.1' }, { uid: 'net.fabricmc.fabric-loader', version: '0.16.9' }] });
  for (let i = 0; i < mods; i++) write(path.join(dir, gameDir, 'mods', `m${i}.jar`), `m${i}`);
  write(path.join(dir, gameDir, 'resourcepacks', 'pack.zip'), 'zip');
  write(path.join(dir, gameDir, 'shaderpacks', 'shader.zip'), 'zip');
  write(path.join(dir, gameDir, 'servers.dat'), 'nbt');
  write(path.join(dir, gameDir, 'saves', 'World', 'level.dat'), 'lvl');
  return dir;
}

const versionsApi = {
  minecraftVersions: async () => [{ id: '1.21.1' }, { id: '1.20.1' }, { id: '1.19.2' }],
  loaderVersions: async (loader) => ({ fabric: [{ version: '0.16.9' }, { version: '0.16.5' }], forge: [{ version: '47.2.0' }], quilt: [], neoforge: [{ version: '21.1.80' }] })[loader] ?? [],
};

test('defaultDirs: CurseForge and Prism in their usual places on each system', () => {
  const win = defaultDirs({ platform: 'win32', env: { USERPROFILE: 'C:\\Users\\Gracz', APPDATA: 'C:\\Users\\Gracz\\AppData\\Roaming' }, home: 'C:\\Users\\Gracz' });
  assert.deepEqual(win.map((d) => d.kind), ['curseforge', 'prism']);
  assert.ok(win[0].dir.endsWith(path.join('curseforge', 'minecraft', 'Instances')));
  assert.ok(win[1].dir.endsWith(path.join('PrismLauncher', 'instances')));
  const linux = defaultDirs({ platform: 'linux', env: {}, home: '/home/gracz' });
  assert.ok(linux.every((d) => d.kind === 'prism'));
  assert.ok(linux.some((d) => d.dir.includes('org.prismlauncher.PrismLauncher')), 'the Flatpak too');
  assert.equal(defaultDirs({ platform: 'darwin', env: {}, home: '/Users/g' })[0].kind, 'curseforge');
});

test('parseCurseForge: every loader name CurseForge writes', () => {
  const pick = (r) => [r.mc, r.loader, r.loaderVersion, r.problem];
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.20.1', baseModLoader: { name: 'forge-47.2.0' } })), ['1.20.1', 'forge', '47.2.0', null]);
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.20.1', baseModLoader: { name: 'fabric-0.15.7-1.20.1' } })), ['1.20.1', 'fabric', '0.15.7', null]);
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.20.1', baseModLoader: { name: 'quilt-0.23.1-1.20.1' } })), ['1.20.1', 'quilt', '0.23.1', null]);
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.21.1', baseModLoader: { name: 'neoforge-21.1.80' } })), ['1.21.1', 'neoforge', '21.1.80', null]);
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.20.1', baseModLoader: { type: 1, forgeVersion: '1.20.1-47.1.3' } })), ['1.20.1', 'forge', '47.1.3', null], 'by the type code');
  assert.deepEqual(pick(parseCurseForge({ name: 'A', gameVersion: '1.21.4', baseModLoader: null })), ['1.21.4', 'vanilla', null, null]);
  assert.match(parseCurseForge({ name: 'A', gameVersion: '1.12.2', baseModLoader: { name: 'liteloader-1.12.2' } }).problem, /nie obsługuje loadera liteloader/);
  assert.match(parseCurseForge({ name: 'A', gameVersion: '' }).problem, /wersji Minecrafta/);
  assert.equal(parseCurseForge({ name: 'Zażółć\u202e\ngęślą', gameVersion: '1.20.1' }).name, 'Zażółć gęślą', 'control and direction characters cleaned');
  assert.throws(() => parseCurseForge(null), /CurseForge/);
});

test('parseMmcPack / parseInstanceCfg: Prism and MultiMC components and names', () => {
  const pack = (uid, version) => ({ components: [{ uid: 'net.minecraft', version: '1.20.1' }, ...(uid ? [{ uid, version }] : [])] });
  assert.deepEqual(parseMmcPack(pack('net.fabricmc.fabric-loader', '0.15.11')), { mc: '1.20.1', loader: 'fabric', loaderVersion: '0.15.11', problem: null });
  assert.equal(parseMmcPack(pack('org.quiltmc.quilt-loader', '0.26.0')).loader, 'quilt');
  assert.equal(parseMmcPack(pack('net.minecraftforge', '47.3.0')).loader, 'forge');
  assert.equal(parseMmcPack(pack('net.neoforged', '20.4.190')).loader, 'neoforge');
  assert.equal(parseMmcPack(pack(null)).loader, 'vanilla');
  assert.equal(parseMmcPack({ components: [{ uid: 'net.minecraft', cachedVersion: '1.8.9' }] }).mc, '1.8.9', 'cachedVersion when there is no version');
  assert.match(parseMmcPack(pack('com.mumfrey.liteloader', '1')).problem, /LiteLoader/);
  assert.throws(() => parseMmcPack({}), /Prism/);
  assert.deepEqual(parseInstanceCfg('[General]\nname=Moja \\"paczka\\"\nname=druga\n'), { name: 'Moja "paczka"', prism: true });
  assert.deepEqual(parseInstanceCfg('InstanceType=OneSix\r\nname=Stara MultiMC\r\n'), { name: 'Stara MultiMC', prism: false });
});

test('readInstance / readFolder: an instance, a folder of instances, a Prism folder with instances\\ inside', async () => {
  const root = tmpDir();
  const cf = curseForge(path.join(root, 'cf', 'All the Mods'));
  const found = await readInstance(cf);
  assert.equal(found.kind, 'curseforge');
  assert.equal(found.name, 'All the Mods');
  assert.equal(found.mods, 4, 'switched-off mods count too');
  assert.equal(found.worlds, 1);
  assert.equal(found.gameDir, cf);

  const prismRoot = path.join(root, 'PrismLauncher');
  mmc(path.join(prismRoot, 'instances', 'Fabric'));
  mmc(path.join(prismRoot, 'instances', 'Stara'), { name: 'Stara', prism: false, gameDir: 'minecraft', components: [{ uid: 'net.minecraft', version: '1.8.9' }] });
  fs.mkdirSync(path.join(prismRoot, 'instances', '_LAUNCHER_TEMP'), { recursive: true });
  fs.mkdirSync(path.join(prismRoot, 'instances', 'not-an-instance'), { recursive: true });
  const list = await readFolder(prismRoot);
  assert.deepEqual(list.map((i) => [i.name, i.kind, i.mc, i.loader]), [
    ['Fabric 1.21', 'prism', '1.21.1', 'fabric'],
    ['Stara', 'multimc', '1.8.9', 'vanilla'],
  ]);
  assert.ok(list[1].gameDir.endsWith(`${path.sep}minecraft`), 'the game folder without the dot');
  assert.equal((await readFolder(path.join(prismRoot, 'instances'))).length, 2);
  assert.equal((await readFolder(path.join(prismRoot, 'instances', 'Fabric'))).length, 1);
  assert.deepEqual(await readFolder(path.join(root, 'nothing-here')), []);

  // a broken file: the instance is listed with the reason, not dropped silently
  write(path.join(root, 'broken', 'minecraftinstance.json'), '{ not json');
  const broken = await readInstance(path.join(root, 'broken'));
  assert.match(broken.problem, /Nie udało się odczytać tej instancji/);
});

test('scanDefaults: every usual folder that exists, each instance once', async () => {
  const root = tmpDir();
  curseForge(path.join(root, 'cf', 'Pack A'));
  mmc(path.join(root, 'prism', 'Pack B'));
  const dirs = [{ kind: 'curseforge', dir: path.join(root, 'cf') }, { kind: 'prism', dir: path.join(root, 'prism') }, { kind: 'prism', dir: path.join(root, 'prism') }, { kind: 'prism', dir: path.join(root, 'missing') }];
  const list = await scanDefaults(dirs);
  assert.deepEqual(list.map((i) => i.name), ['All the Mods', 'Fabric 1.21']);
});

test('copyInstance: mods, settings, worlds, packs, options and servers – no logs, crash reports or world locks', async () => {
  const root = tmpDir();
  const found = await readInstance(curseForge(path.join(root, 'cf', 'A')));
  const target = path.join(root, 'target');
  fs.mkdirSync(target);
  const seen = [];
  const res = await copyInstance(found, target, { onProgress: (p) => seen.push(p) });
  assert.ok(fs.existsSync(path.join(target, 'mods', 'mod0.jar')));
  assert.ok(fs.existsSync(path.join(target, 'mods', 'off.jar.disabled')));
  assert.ok(fs.existsSync(path.join(target, 'config', 'a.toml')));
  assert.ok(fs.existsSync(path.join(target, 'saves', 'Swiat', 'level.dat')));
  assert.equal(fs.readFileSync(path.join(target, 'options.txt'), 'utf8'), 'fov:0.25\n');
  assert.equal(fs.existsSync(path.join(target, 'saves', 'Swiat', 'session.lock')), false);
  assert.equal(fs.existsSync(path.join(target, 'logs')), false);
  assert.equal(fs.existsSync(path.join(target, 'crash-reports')), false);
  assert.equal(res.servers, false);
  assert.equal(seen.at(-1).done, seen.at(-1).total);
  // too little space: nothing copied
  const empty = path.join(root, 'empty');
  fs.mkdirSync(empty);
  await assert.rejects(copyInstance(found, empty, { freeBytes: 3 }), /zabrakło miejsca/);
  assert.deepEqual(fs.readdirSync(empty), []);
});

test('createImporter: scan → a token per instance, install → a Hammer instance with the same game and the files', async () => {
  const root = tmpDir();
  const prism = path.join(root, 'prism');
  mmc(path.join(prism, 'Fabric'));
  curseForge(path.join(root, 'cf', 'Forge'), { name: 'Forge Pack', loader: 'forge-47.2.0' });
  curseForge(path.join(root, 'cf', 'Lite'), { name: 'Lite', mc: '1.12.2', loader: 'liteloader-1.12.2' });
  const instances = createInstances(createPaths(path.join(root, 'launcher')));
  const importer = createImporter({ instances, versionsApi, dirs: [{ kind: 'curseforge', dir: path.join(root, 'cf') }, { kind: 'prism', dir: prism }] });
  const list = await importer.scan();
  assert.deepEqual(list.map((i) => [i.name, i.source, i.loaderName, i.mods]), [
    ['Forge Pack', 'CurseForge', 'Forge', 4],
    ['Lite', 'CurseForge', null, 4],
    ['Fabric 1.21', 'Prism Launcher', 'Fabric', 2],
  ]);
  assert.ok(list.every((i) => typeof i.token === 'string' && !('dir' in i) && !('gameDir' in i)), 'the window never gets paths');

  const created = [];
  const res = await importer.install(list[2].token, { onCreated: (i) => created.push(i.id), onProgress: () => {} });
  assert.equal(res.instance.name, 'Fabric 1.21');
  assert.equal(res.instance.mcVersion, '1.21.1');
  assert.equal(res.instance.loader, 'fabric');
  assert.equal(res.instance.loaderVersion, '0.16.9');
  assert.equal(res.instance.unfinished, undefined);
  assert.equal(res.instance.serversImported, true, 'the copied server list is not filled again from the official Minecraft');
  assert.deepEqual(res.instance.importedFrom, { kind: 'prism', name: 'Fabric 1.21' });
  assert.deepEqual(created, [res.instance.id]);
  for (const f of ['mods/m0.jar', 'resourcepacks/pack.zip', 'shaderpacks/shader.zip', 'servers.dat', 'saves/World/level.dat']) assert.ok(fs.existsSync(path.join(res.instance.dir, f)), f);
  // the original is only read
  assert.ok(fs.existsSync(path.join(prism, 'Fabric', '.minecraft', 'mods', 'm0.jar')));

  // a second import of the same instance gets a free name
  const again = await importer.install(list[2].token);
  assert.equal(again.instance.name, 'Fabric 1.21 (2)');

  // a loader version that is on the list is kept as it was
  const forge = await importer.install(list[0].token);
  assert.equal(forge.instance.loaderVersion, '47.2.0');

  // an unsupported loader and a broken token are refused, and nothing is left behind
  const before = instances.list().length;
  await assert.rejects(importer.install(list[1].token), /nie obsługuje loadera/);
  await assert.rejects(importer.install('nope'), /Wybierz instancję jeszcze raz/);
  assert.equal(instances.list().length, before);
});

test('createImporter: a version the launcher does not know, a loader without builds, a loader version not on the list', async () => {
  const root = tmpDir();
  mmc(path.join(root, 'a'), { name: 'Old', components: [{ uid: 'net.minecraft', version: '1.0.0' }] });
  mmc(path.join(root, 'b'), { name: 'Quilt', components: [{ uid: 'net.minecraft', version: '1.20.1' }, { uid: 'org.quiltmc.quilt-loader', version: '0.26.0' }] });
  mmc(path.join(root, 'c'), { name: 'Fabric old loader', components: [{ uid: 'net.minecraft', version: '1.21.1' }, { uid: 'net.fabricmc.fabric-loader', version: '0.1.0' }] });
  const instances = createInstances(createPaths(path.join(root, 'launcher')));
  const importer = createImporter({ instances, versionsApi, dirs: [] });
  const [a] = await importer.read(path.join(root, 'a'));
  await assert.rejects(importer.install(a.token), /nie zna Minecrafta 1\.0\.0/);
  const [b] = await importer.read(path.join(root, 'b'));
  await assert.rejects(importer.install(b.token), /Quilt nie ma wersji dla Minecrafta 1\.20\.1/);
  const [c] = await importer.read(path.join(root, 'c'));
  const res = await importer.install(c.token);
  assert.equal(res.instance.loaderVersion, null);
  assert.match(res.notes[0], /Fabric 0\.1\.0 nie ma na liście wersji/);
  assert.equal(instances.list().length, 1);
  // offline: a clear message, nothing made
  const offline = createImporter({ instances, versionsApi: { minecraftVersions: async () => Promise.reject(new Error('offline')) }, dirs: [] });
  const [c2] = await offline.read(path.join(root, 'c'));
  await assert.rejects(offline.install(c2.token), /sprawdź internet/);
  assert.equal(instances.list().length, 1);
});
