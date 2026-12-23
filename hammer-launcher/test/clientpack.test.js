'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { split, join } = require('../src/main/clientpack');
const { loadHammerClient, syncHammerClient } = require('../src/main/hammerclient');
const { tmpDir } = require('./helpers');

/** A picture's bytes: nothing a zip can make smaller. */
const CAPE = Buffer.concat(Array.from({ length: 900 }, (_, i) => crypto.createHash('sha512').update(String(i)).digest()));
/** What each fake jar holds: the capes are the same everywhere, the class and the manifest differ, one file is only in one jar. */
const contents = (mc) => ({
  'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0\n',
  'fabric.mod.json': JSON.stringify({ id: 'hammerclient', depends: { minecraft: mc } }),
  'pl/hammershop/client/fabric/Platform.class': `class for ${mc}`,
  'assets/hammerclient/capes.json': '["portal"]',
  'assets/hammerclient/textures/capes/zażółć.png': CAPE,
  ...(mc === '26.4' ? { 'assets/hammerclient/post_effect/grade.json': '{}' } : {}),
});
function bundle(versions = ['1.8.9', '1.21.1', '26.4']) {
  const dir = tmpDir('hcpack');
  for (const mc of versions) {
    const zip = new AdmZip();
    for (const [name, data] of Object.entries(contents(mc))) zip.addFile(name, Buffer.from(data));
    zip.writeZip(path.join(dir, `hammer-client-${mc}-3.0.3.jar`));
  }
  fs.writeFileSync(path.join(dir, 'versions.json'), JSON.stringify({ version: '3.0.3', jars: versions.map((mc) => ({ file: `hammer-client-${mc}-3.0.3.jar`, minecraft: [mc] })) }));
  return dir;
}
const filesOf = (buf) => Object.fromEntries(new AdmZip(buf).getEntries().map((e) => [e.entryName, e.getData().toString('latin1')]));
const expected = (mc) => Object.fromEntries(Object.entries(contents(mc)).map(([n, d]) => [n, Buffer.from(d).toString('latin1')]));

test('the installer carries what all jars share once; the launcher puts the whole jar into the instance', async () => {
  const dir = bundle();
  const sizeOf = () => fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
  const before = sizeOf();
  const done = split(dir);
  assert.deepEqual([done.shared, done.entries], ['hammer-client-shared-3.0.3.zip', 2]);
  assert.ok(sizeOf() < before * 0.5, `${before} → ${sizeOf()}`);
  assert.deepEqual(Object.keys(filesOf(fs.readFileSync(path.join(dir, done.shared)))).sort(), ['assets/hammerclient/capes.json', 'assets/hammerclient/textures/capes/zażółć.png']);
  assert.equal(filesOf(fs.readFileSync(path.join(dir, 'hammer-client-26.4-3.0.3.jar')))['assets/hammerclient/capes.json'], undefined, 'the jar itself is thin now');
  assert.equal(split(dir), null, 'packed once – a second run changes nothing');

  const client = loadHammerClient({ dir });
  assert.equal(client.available, true);
  for (const mc of ['1.8.9', '1.21.1', '26.4']) assert.deepEqual(filesOf(client.bytesFor(mc)), expected(mc), `the jar for ${mc} is whole again`);
  assert.equal(client.bytesFor('1.20.1'), null);

  const instance = { dir: tmpDir('inst'), loader: 'fabric', mcVersion: '26.4', hammerClient: true };
  const content = { install: async (i) => fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-1.jar'), 'api') };
  assert.deepEqual(await syncHammerClient({ instance, client, content }), { active: true });
  const target = path.join(instance.dir, 'mods', 'hammer-client.jar');
  assert.deepEqual(filesOf(fs.readFileSync(target)), expected('26.4'));
  // the same jar is not written again at the next start (a running game holds it open on Windows)
  const old = new Date('2026-01-01T00:00:00Z');
  fs.utimesSync(target, old, old);
  await syncHammerClient({ instance, client, content });
  assert.equal(fs.statSync(target).mtimeMs, old.getTime());
});

test('without its shared part, or with a damaged one, a jar is never put into the game half-empty', async () => {
  const dir = bundle();
  const { shared } = split(dir);
  const instance = { dir: tmpDir('inst'), loader: 'fabric', mcVersion: '26.4', hammerClient: true };
  const content = { install: async () => {} };
  fs.writeFileSync(path.join(dir, shared), 'not a zip');
  assert.deepEqual(await syncHammerClient({ instance, client: loadHammerClient({ dir }), content }), { active: false, reason: 'missing' });
  fs.rmSync(path.join(dir, shared));
  const client = loadHammerClient({ dir });
  assert.deepEqual([client.available, client.bytesFor('26.4')], [false, null]);
  // a name that leads out of the folder is never followed
  fs.writeFileSync(path.join(dir, 'versions.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(dir, 'versions.json'), 'utf8')), shared: '../x.zip' }));
  assert.equal(loadHammerClient({ dir }).available, false);
});

test('jars with nothing in common, and a single jar, stay as they are; a file in both parts is refused', () => {
  const one = bundle(['26.4']);
  assert.equal(split(one), null);
  assert.deepEqual(filesOf(loadHammerClient({ dir: one }).bytesFor('26.4')), expected('26.4'));
  const jar = fs.readFileSync(path.join(one, 'hammer-client-26.4-3.0.3.jar'));
  assert.throws(() => join(jar, jar), /w obu częściach/);
  assert.throws(() => join(jar, Buffer.from('x')), /nie jest archiwum/);
});
