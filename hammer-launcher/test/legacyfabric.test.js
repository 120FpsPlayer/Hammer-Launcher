'use strict';

/* Fabric before Minecraft 1.14 is Legacy Fabric (meta.legacyfabric.net): the same loader with its own names, its own
   LWJGL 2 build and its own mods on Modrinth („legacy-fabric”). For the player it stays „Fabric”. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isLegacy, legacyVersions, installLegacyFabric, repairLegacyFabric, versionIdOf, withLwjgl, withNativeUrls, mavenPath, META, LWJGL } = require('../src/main/legacyfabric');
const { loadersFor } = require('../src/main/modrinth');
const { tmpDir, mockFetch } = require('./helpers');

const PROFILE = {
  id: 'fabric-loader-0.20.1-1.8.9',
  inheritsFrom: '1.8.9',
  type: 'release',
  mainClass: 'net.fabricmc.loader.impl.launch.knot.KnotClient',
  libraries: [
    { name: 'net.fabricmc:fabric-loader:0.20.1', url: 'https://maven.fabricmc.net/' },
    { name: 'net.legacyfabric:intermediary:1.8.9', url: 'https://maven.legacyfabric.net/' },
    {
      name: 'org.lwjgl.lwjgl:lwjgl-platform:2.9.4+legacyfabric.18',
      url: 'https://maven.legacyfabric.net/',
      extract: { exclude: ['META-INF/'] },
      natives: { linux: 'natives-linux', osx: 'natives-osx', windows: 'natives-windows' },
    },
    { name: 'org.lwjgl.lwjgl:lwjgl:2.9.4+legacyfabric.18', url: 'https://maven.legacyfabric.net/' },
  ],
};

test('Legacy Fabric is Fabric for Minecraft 1.3 – 1.13.2 only', () => {
  for (const v of ['1.8.9', '1.8', '1.12.2', '1.13.2', '1.7.10', '1.3.2']) assert.equal(isLegacy(v), true, v);
  for (const v of ['1.14', '1.14.4', '1.16.5', '1.20.1', '1.21.11', '26.4', '1.2.5', 'b1.7.3', '1.8.9-pre1', '', null, undefined]) {
    assert.equal(isLegacy(v), false, String(v));
  }
});

test('loader versions come from the Legacy Fabric meta server, newest first', async () => {
  const fetchFn = mockFetch([
    { match: /\/v2\/versions\/loader\/1\.8\.9$/, json: [{ loader: { version: '0.20.1', stable: true } }, { loader: { version: '0.19.0', stable: false } }, { nope: 1 }] },
    { match: /\/v2\/versions\/loader\/1\.0$/, status: 400, json: { error: 'no' } },
  ]);
  assert.deepEqual(await legacyVersions('1.8.9', { fetchFn }), [{ version: '0.20.1', stable: true }, { version: '0.19.0', stable: false }]);
  assert.equal(fetchFn.calls[0].url, `${META}/v2/versions/loader/1.8.9`);
  assert.deepEqual(await legacyVersions('1.0', { fetchFn }), [], 'a version without Legacy Fabric: an empty list');
  await assert.rejects(legacyVersions('1.12.2', { fetchFn: mockFetch([{ match: /./, status: 503, json: {} }]) }), /HTTP 503/);
});

test('the profile is saved under its own id and LWJGL 2 natives get their download address', async () => {
  const dir = tmpDir();
  const fetchFn = mockFetch([{ match: /\/loader\/1\.8\.9\/0\.20\.1\/profile\/json$/, json: PROFILE }]);
  const id = await installLegacyFabric({ minecraftVersion: '1.8.9', version: '0.20.1', minecraft: dir, fetchFn });
  assert.equal(id, '1.8.9-legacyfabric0.20.1');
  assert.equal(id, versionIdOf('1.8.9', '0.20.1'));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'versions', id, `${id}.json`), 'utf8'));
  assert.equal(saved.id, id);
  assert.equal(saved.inheritsFrom, '1.8.9');
  assert.equal(saved.mainClass, PROFILE.mainClass);
  // without this the library installer looks for Legacy Fabric's natives at libraries.minecraft.net (an empty file)
  const natives = saved.libraries[2].downloads.classifiers;
  assert.equal(natives['natives-windows'].url, 'https://maven.legacyfabric.net/org/lwjgl/lwjgl/lwjgl-platform/2.9.4+legacyfabric.18/lwjgl-platform-2.9.4+legacyfabric.18-natives-windows.jar');
  assert.equal(natives['natives-linux'].path, 'org/lwjgl/lwjgl/lwjgl-platform/2.9.4+legacyfabric.18/lwjgl-platform-2.9.4+legacyfabric.18-natives-linux.jar');
  assert.ok(natives['natives-osx']);
  assert.deepEqual(saved.libraries[2].extract, { exclude: ['META-INF/'] }, 'the rest of the entry stays');
  assert.equal(saved.libraries[0].downloads, undefined, 'plain libraries keep their url');
});

test('a profile without LWJGL 2 gets Legacy Fabric’s own build, also one saved before', async () => {
  const dir = tmpDir();
  // what their server answers since 25 December
  const bare = { ...PROFILE, libraries: PROFILE.libraries.slice(0, 2) };
  const fetchFn = mockFetch([{ match: /\/profile\/json$/, json: bare }]);
  const id = await installLegacyFabric({ minecraftVersion: '1.8.9', version: '0.20.1', minecraft: dir, fetchFn });
  const file = path.join(dir, 'versions', id, `${id}.json`);
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).libraries;
  assert.deepEqual(saved().slice(2).map((l) => l.name), ['lwjgl', 'lwjgl_util', 'lwjgl-platform'].map((a) => `org.lwjgl.lwjgl:${a}:${LWJGL}`));
  assert.match(saved()[4].downloads.classifiers['natives-windows'].url, /^https:\/\/maven\.legacyfabric\.net\/.*-natives-windows\.jar$/);

  const args = { minecraftVersion: '1.8.9', id, minecraft: dir };
  assert.equal(repairLegacyFabric(args), false, 'nothing is missing');
  fs.writeFileSync(file, JSON.stringify({ ...bare, id }));
  assert.equal(repairLegacyFabric(args), true);
  assert.equal(saved().length, 5);

  assert.equal(withLwjgl('1.12.2', bare.libraries).length, 5);
  assert.equal(withLwjgl('1.13.2', bare.libraries).length, 2, '1.13 has LWJGL 3 of its own');
  assert.equal(withLwjgl('1.8.9', PROFILE.libraries), PROFILE.libraries, 'a profile that names it stays as it is');
});

test('a wrong answer or a strange version is refused before anything is written', async () => {
  const dir = tmpDir();
  const other = mockFetch([{ match: /./, json: { ...PROFILE, inheritsFrom: '1.12.2' } }]);
  await assert.rejects(installLegacyFabric({ minecraftVersion: '1.8.9', version: '0.20.1', minecraft: dir, fetchFn: other }), /zły profil/);
  const noMain = mockFetch([{ match: /./, json: { ...PROFILE, mainClass: '' } }]);
  await assert.rejects(installLegacyFabric({ minecraftVersion: '1.8.9', version: '0.20.1', minecraft: dir, fetchFn: noMain }), /zły profil/);
  await assert.rejects(installLegacyFabric({ minecraftVersion: '1.8.9', version: '../../x', minecraft: dir, fetchFn: other }), /Zła wersja/);
  assert.equal(fs.existsSync(path.join(dir, 'versions')), false);
});

test('natives with ${arch} get both widths; an entry that has its own downloads is left alone', () => {
  const [lib] = withNativeUrls([{ name: 'a.b:c:1', url: 'https://m.example/', natives: { windows: 'natives-windows-${arch}' } }]);
  assert.deepEqual(Object.keys(lib.downloads.classifiers).sort(), ['natives-windows-32', 'natives-windows-64']);
  const own = { name: 'a.b:c:1', url: 'https://m.example', natives: { linux: 'natives-linux' }, downloads: { classifiers: { x: {} } } };
  assert.equal(withNativeUrls([own])[0], own);
  assert.equal(mavenPath('org.lwjgl.lwjgl:lwjgl:2.9.4'), 'org/lwjgl/lwjgl/lwjgl/2.9.4/lwjgl-2.9.4.jar');
  assert.deepEqual(withNativeUrls(null), []);
});

test('mods for an old Fabric game are searched under Legacy Fabric on Modrinth', () => {
  assert.deepEqual(loadersFor('mod', 'fabric', '1.8.9'), ['legacy-fabric']);
  assert.deepEqual(loadersFor('modpack', 'fabric', '1.12.2'), ['legacy-fabric']);
  assert.deepEqual(loadersFor('mod', 'fabric', '1.16.5'), ['fabric']);
  assert.deepEqual(loadersFor('mod', 'fabric'), ['fabric'], 'no version: as before');
  assert.deepEqual(loadersFor('resourcepack', 'fabric', '1.8.9'), ['minecraft']);
  assert.deepEqual(loadersFor('shader', 'fabric', '1.8.9'), ['iris', 'optifine']);
});
