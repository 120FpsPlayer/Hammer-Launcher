'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { check, fix, loadersOfJar, loaderFits, sodiumVersion, OWN_CLIENT_JAR } = require('../src/main/modcheck');
const { PERFORMANCE_MODS } = require('../src/main/optimizer');
const { GAME_EXTRAS } = require('../src/main/extras');
const { tmpDir } = require('./helpers');

const jar = (file, modId, title, versionNumber, more = {}) => ({ file, modId, title, versionNumber, enabled: true, ...more });
const fabric = { id: 'a', loader: 'fabric', mcVersion: '1.21.1', dir: '/nowhere' };
const forge = { id: 'b', loader: 'forge', mcVersion: '1.20.1', dir: '/nowhere' };
const anyLoader = { loaders: () => [] }; // (the jars of these tests are not on the disk)
const keys = (found) => found.map((f) => f.key);
const one = (found, key) => found.find((f) => f.key === key);

test('modcheck: nothing to say about a vanilla instance, an empty folder or a clean set', () => {
  assert.deepEqual(check({ ...fabric, loader: 'vanilla' }, [jar('OptiFine.jar', 'optifine', 'OptiFine', '1'), jar('sodium.jar', 'sodium', 'Sodium', '0.6.5')], anyLoader), []);
  assert.deepEqual(check(fabric, [], anyLoader), []);
  assert.deepEqual(check(fabric, null, anyLoader), []);
  const clean = [jar(OWN_CLIENT_JAR, 'hammerclient', 'Hammer Client', '3.0.2'), jar('sodium-fabric-0.6.5.jar', 'sodium', 'Sodium', '0.6.5'), jar('lithium-fabric-0.14.3.jar', 'lithium', 'Lithium', '0.14.3'), jar('iris-1.8.8.jar', 'iris', 'Iris', '1.8.8'), jar('moreculling-1.jar', 'moreculling', 'More Culling', '1'), jar('enhancedblockentities-1.jar', 'enhancedblockentities', 'Enhanced Block Entities', '1'), jar('scalablelux-1.jar', 'scalablelux', 'ScalableLux', '1')];
  assert.deepEqual(check(fabric, clean, anyLoader), []);
});

test('modcheck: an old copy of Hammer Client is found – the launcher’s own jar never is', () => {
  const found = check(fabric, [jar(OWN_CLIENT_JAR, 'hammerclient', 'Hammer Client', '3.0.2'), jar('hammer-client-2.7.2.jar', 'hammerclient', 'Hammer Client', '2.7.2'), jar('HammerClient-old.jar', null, null, null)], anyLoader);
  assert.deepEqual(keys(found), ['old-hammer']);
  assert.deepEqual(found[0].off, ['hammer-client-2.7.2.jar', 'HammerClient-old.jar']);
  assert.equal(found[0].level, 'error');
  assert.ok(found[0].action && found[0].title && found[0].text.length > 20);
});

test('modcheck: OptiFine beside Sodium – OptiFine goes, Sodium stays; two renderers keep the loader’s own', () => {
  const a = check(fabric, [jar('OptiFine_1.21.1_HD_U_J1.jar', 'optifine', 'OptiFine', 'J1'), jar('sodium-fabric-0.6.5.jar', 'sodium', 'Sodium', '0.6.5')], anyLoader);
  assert.deepEqual(keys(a), ['optifine-sodium']);
  assert.deepEqual(a[0].off, ['OptiFine_1.21.1_HD_U_J1.jar']);
  assert.match(a[0].title, /OptiFine i Sodium naraz/);
  // a jar nobody identified is still known by its file name
  assert.deepEqual(keys(check(fabric, [jar('OptiFine_1.20.1.jar', null, null, null), jar('iris-1.7.jar', 'iris', 'Iris', '1.7')], anyLoader)), ['optifine-sodium']);
  // OptiFine alone is the player's choice
  assert.deepEqual(check(fabric, [jar('OptiFine_1.20.1.jar', 'optifine', 'OptiFine', '1')], anyLoader), []);

  const two = [jar('sodium-fabric-0.5.8.jar', 'sodium', 'Sodium', '0.5.8'), jar('embeddium-0.3.jar', 'embeddium', 'Embeddium', '0.3'), jar('rubidium-0.7.jar', 'rubidium', 'Rubidium', '0.7')];
  const onFabric = one(check(fabric, two, anyLoader), 'two-renderers');
  assert.deepEqual(onFabric.off, ['embeddium-0.3.jar', 'rubidium-0.7.jar']);
  assert.match(onFabric.text, /Zostaje Sodium\./);
  const onForge = one(check(forge, two, anyLoader), 'two-renderers');
  assert.deepEqual(onForge.off, ['sodium-fabric-0.5.8.jar', 'rubidium-0.7.jar']);
  assert.match(onForge.text, /Zostaje Embeddium\./);
});

test('modcheck: Indium only clashes with Sodium 0.6 and newer', () => {
  const indium = jar('indium-1.0.30.jar', 'indium', 'Indium', '1.0.30');
  assert.deepEqual(keys(check(fabric, [indium, jar('sodium.jar', 'sodium', 'Sodium', 'mc1.21.1-0.6.5-fabric')], anyLoader)), ['indium-sodium']);
  assert.deepEqual(check({ ...fabric, mcVersion: '1.20.1' }, [indium, jar('sodium.jar', 'sodium', 'Sodium', 'mc1.20.1-0.5.11')], anyLoader), []);
  // the version cannot be read: the game version decides (Sodium 0.6 came with 1.21)
  assert.deepEqual(keys(check(fabric, [indium, jar('sodium.jar', 'sodium', 'Sodium', null)], anyLoader)), ['indium-sodium']);
  assert.deepEqual(check({ ...fabric, mcVersion: '1.20.4' }, [indium, jar('sodium.jar', 'sodium', 'Sodium', null)], anyLoader), []);
  assert.deepEqual(check(fabric, [indium], anyLoader), [], 'Indium alone harms nobody');
  assert.deepEqual([sodiumVersion({ versionNumber: 'mc1.21.1-0.6.5-fabric' }), sodiumVersion({ versionNumber: '0.5.11+mc1.20.1' }), sodiumVersion({ versionNumber: 'abc' })], [[0, 6], [0, 5], null]);
});

test('modcheck: the same mod twice – the newest file stays', () => {
  const found = check(fabric, [jar('lithium-fabric-0.13.0.jar', 'lithium', 'Lithium', '0.13.0'), jar('lithium-fabric-0.14.3.jar', 'lithium', 'Lithium', '0.14.3'), jar('lithium-fabric-0.14.jar', 'lithium', 'Lithium', '0.14')], anyLoader);
  assert.deepEqual(keys(found), ['duplicate:lithium']);
  assert.deepEqual(found[0].off, ['lithium-fabric-0.14.jar', 'lithium-fabric-0.13.0.jar']);
  assert.match(found[0].text, /jest w folderze 3 razy/);
  assert.match(found[0].text, /Zostaje najnowszy plik: lithium-fabric-0\.14\.3\.jar\./);
  // a file that is switched off does not count
  assert.deepEqual(check(fabric, [jar('lithium-0.13.jar', 'lithium', 'Lithium', '0.13', { enabled: false }), jar('lithium-0.14.jar', 'lithium', 'Lithium', '0.14')], anyLoader), []);
});

test('modcheck: a jar made for another loader', () => {
  const mods = [jar('sodium.jar', 'sodium', 'Sodium', '0.6.5'), jar('create-forge.jar', 'create', 'Create', '0.5'), jar('jei-forge.jar', 'jei', 'JEI', '15')];
  const made = { loaders: (file) => (/forge/.test(file) ? ['forge'] : ['fabric']) };
  const found = one(check(fabric, mods, made), 'wrong-loader');
  assert.deepEqual(found.off, ['create-forge.jar', 'jei-forge.jar']);
  assert.match(found.title, /Mody dla innego loadera \(2\)/);
  assert.match(found.text, /Te pliki są dla Forge, a ta instancja ma Fabric/);
  assert.match(one(check(fabric, mods.slice(0, 2), made), 'wrong-loader').title, /Mod dla innego loadera: Create/);
  // Sinytra Connector loads Fabric mods on NeoForge: nothing is called wrong then
  assert.equal(one(check({ ...forge, loader: 'neoforge' }, [jar('fabric-thing.jar', 'thing', 'Thing', '1'), jar('connector-1.jar', 'connector', 'Connector', '1')], { loaders: () => ['fabric'] }), 'wrong-loader'), undefined);
  // what each loader really takes
  assert.deepEqual([loaderFits(['fabric'], 'quilt', '1.20.1'), loaderFits(['quilt'], 'fabric', '1.20.1'), loaderFits(['forge'], 'neoforge', '1.20.1'), loaderFits(['forge'], 'neoforge', '1.21.1'), loaderFits(['neoforge'], 'forge', '1.20.1'), loaderFits([], 'fabric', '1.20.1'), loaderFits(['fabric', 'forge'], 'forge', '1.20.1')], [true, false, true, false, false, true, true]);
});

test('modcheck: the loader of a real jar is read from the files inside it', () => {
  const dir = tmpDir();
  const make = (name, entries) => {
    const zip = new AdmZip();
    for (const e of entries) zip.addFile(e, Buffer.from('{}'));
    zip.writeZip(path.join(dir, 'mods', name));
  };
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  make('a-fabric.jar', ['fabric.mod.json']);
  make('b-forge.jar', ['META-INF/mods.toml']);
  make('c-both.jar', ['fabric.mod.json', 'META-INF/neoforge.mods.toml']);
  make('d-old.jar', ['mcmod.info']);
  fs.writeFileSync(path.join(dir, 'mods', 'e-broken.jar'), 'not a zip');
  const of = (name) => loadersOfJar(path.join(dir, 'mods', name));
  assert.deepEqual([of('a-fabric.jar'), of('b-forge.jar'), of('c-both.jar'), of('d-old.jar'), of('e-broken.jar'), of('missing.jar')], [['fabric'], ['forge'], ['fabric', 'neoforge'], ['forge'], [], []]);
  // …and check() reads them itself when nobody hands the loaders in
  const found = check({ ...fabric, dir }, [jar('a-fabric.jar', 'a', 'A', '1'), jar('b-forge.jar', 'b', 'B', '1'), jar('e-broken.jar', 'e', 'E', '1')]);
  assert.deepEqual(one(found, 'wrong-loader').off, ['b-forge.jar']);
});

test('modcheck: two mods for one job – leaves, light, chests, Lithium ports', () => {
  const leaves = one(check(fabric, [jar('cull-leaves.jar', 'cullleaves', 'Cull Leaves', '1'), jar('moreculling.jar', 'moreculling', 'More Culling', '1')], anyLoader), 'two-leaf-culling');
  assert.deepEqual([leaves.level, leaves.off], ['warning', ['cull-leaves.jar']]);
  const light = one(check(fabric, [jar('starlight.jar', 'starlight', 'Starlight', '1'), jar('scalablelux.jar', 'scalablelux', 'ScalableLux', '1')], anyLoader), 'two-light-engines');
  assert.deepEqual([light.level, light.off], ['error', ['starlight.jar']]);
  const chests = one(check(fabric, [jar('bbe.jar', 'betterblockentities', 'Better Block Entities', '1'), jar('ebe.jar', 'enhancedblockentities', 'Enhanced Block Entities', '1')], anyLoader), 'two-block-entities');
  assert.deepEqual([chests.level, chests.off], ['warning', ['bbe.jar']]);
  const physics = one(check(forge, [jar('canary.jar', 'canary', 'Canary', '1'), jar('radium.jar', 'radium', 'Radium', '1')], anyLoader), 'two-lithium');
  assert.deepEqual(physics.off, ['canary.jar']);
});

test('modcheck: a file is switched off by one finding only; every text is a whole Polish sentence', () => {
  // Embeddium is both „beside OptiFine” (kept: the renderer) and „a second renderer” (dropped there)
  const found = check(fabric, [jar('OptiFine.jar', 'optifine', 'OptiFine', '1'), jar('sodium.jar', 'sodium', 'Sodium', '0.6.5'), jar('embeddium.jar', 'embeddium', 'Embeddium', '1'), jar('lithium-1.jar', 'lithium', 'Lithium', '1'), jar('lithium-2.jar', 'lithium', 'Lithium', '2')], anyLoader);
  const off = found.flatMap((f) => f.off);
  assert.equal(new Set(off).size, off.length);
  assert.deepEqual(off.sort(), ['OptiFine.jar', 'embeddium.jar', 'lithium-1.jar']);
  for (const f of found) {
    assert.ok(/^[A-ZŁŚŻŹĆ„]/.test(f.title) && /[.!]$/.test(f.text), `${f.key}: ${f.text}`);
    assert.equal(f.names.length, f.off.length);
    assert.ok(!/undefined|null|\[object/.test(f.title + f.text));
  }
});

test('modcheck: what the launcher itself installs is never called a conflict', () => {
  // every catalogue mod of one instance at once, under its Modrinth slug as its id (ports of other loaders left out)
  const ours = [...PERFORMANCE_MODS, ...GAME_EXTRAS].filter((m) => !m.insteadOf && !m.legacy).map((m) => jar(`${m.slug}-1.jar`, m.slug.replace(/-/g, ''), m.name, '1', { slug: m.slug }));
  const found = check({ ...fabric, mcVersion: '1.21.11' }, ours, anyLoader);
  assert.deepEqual(keys(found), [], JSON.stringify(found.map((f) => [f.key, f.names])));
});

test('modcheck: fix switches the files of the picked findings off – nothing is deleted', () => {
  const mods = [jar('OptiFine.jar', 'optifine', 'OptiFine', '1'), jar('sodium.jar', 'sodium', 'Sodium', '0.6.5'), jar('lithium-1.jar', 'lithium', 'Lithium', '1'), jar('lithium-2.jar', 'lithium', 'Lithium', '2')];
  const fake = () => {
    const off = [];
    return { off, content: { list: () => mods.filter((m) => !off.includes(m.file)), setEnabled: (instance, type, file, on) => (assert.deepEqual([type, on], ['mod', false]), off.push(file), true) } };
  };
  const single = fake();
  assert.deepEqual(fix(fabric, ['duplicate:lithium'], { content: single.content, ...anyLoader }), [{ key: 'duplicate:lithium', title: 'Ten sam mod w dwóch plikach: Lithium', names: ['Lithium'] }]);
  assert.deepEqual(single.off, ['lithium-1.jar']);
  const all = fake();
  assert.deepEqual(fix(fabric, '*', { content: all.content, ...anyLoader }).map((f) => f.key), ['optifine-sodium', 'duplicate:lithium']);
  assert.deepEqual(all.off, ['OptiFine.jar', 'lithium-1.jar']);
  assert.deepEqual(check(fabric, all.content.list(), anyLoader), [], 'nothing left to fix');
  const none = fake();
  assert.deepEqual(fix(fabric, ['no-such-key'], { content: none.content, ...anyLoader }), []);
  assert.deepEqual(none.off, []);
});
