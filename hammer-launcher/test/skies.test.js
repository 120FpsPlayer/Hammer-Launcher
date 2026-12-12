'use strict';

// Niebo w grze (Hammer Client 2.8): the sky picked on the Skórka page goes into the game's file and the game puts it on once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { SKIES, FREE, isSky, isFreeSky } = require('../src/main/skies');
const { sanitize, plusOnly } = require('../src/main/settings');
const { launcherFile } = require('../src/main/hammerclient');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const MOD = path.join(__dirname, '..', '..', 'hammer-client');

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', 0, null);
  return child;
}

function setup({ plus = false } = {}) {
  const keys = plusKeys();
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.8.0', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  let clock = 1_765_000_000_000;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token-minecrafta' }) },
    fetchFn: async () => new Response(JSON.stringify({ error: 'nie ma' }), { status: 404, headers: { 'content-type': 'application/json' } }),
    clientDir,
    now: () => clock,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  if (plus) s.plus.activate(keys.code({ mc: GRACZ.id }));
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  const file = () => JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  return { s, file, instance, child: () => child, tick: (ms) => (clock += ms) };
}

test('the list is the mod\'s: the same ids in the same order, the panel\'s names, a picture for each', () => {
  const java = fs.readFileSync(path.join(MOD, 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Skies.java'), 'utf8');
  const ids = [...java.match(/IDS = \{([^}]*)\}/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(SKIES.map((x) => x.id), ids);
  assert.equal(Number(java.match(/FREE = (\d+)/)[1]), FREE, 'as many free as in the game');
  const lang = fs.readFileSync(path.join(MOD, 'tools', 'gen_lang.py'), 'utf8');
  for (const sky of SKIES) {
    assert.equal(lang.match(new RegExp(`'${sky.id}': \\('([^']+)'`))?.[1], sky.name, `${sky.id}: the name the game shows`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', sky.picture)), sky.picture);
  }
  assert.deepEqual(SKIES.filter((x) => x.free).map((x) => x.name), ['Błękit', 'Zachód słońca', 'Gwiaździsta noc', 'Galaktyka', 'Zorza polarna', 'Piekielny ogień']);
  assert.ok(isSky('') && isSky('sky_neon') && !isSky('sky_nope') && !isSky(5));
  assert.ok(isFreeSky('') && isFreeSky('sky_blue') && !isFreeSky('sky_blackhole'));
});

test('settings: a Hammer+ sky needs Hammer+ (only picking it), only skies that exist are kept', () => {
  const base = sanitize({});
  assert.equal(base.worldSky, '');
  assert.equal(base.worldSkyAt, 0, 'never picked: the game keeps its own');
  const free = sanitize({ worldSky: 'sky_galaxy', worldSkyAt: 123 }, base);
  assert.deepEqual([free.worldSky, free.worldSkyAt], ['sky_galaxy', 123]);
  assert.deepEqual(plusOnly(base, free), []);
  const paid = sanitize({ worldSky: 'sky_blackhole' }, free);
  assert.deepEqual(plusOnly(free, paid), ['Nieba Hammer+']);
  assert.deepEqual(plusOnly(paid, base), [], 'going back to the game\'s own sky never needs Hammer+');
  assert.equal(sanitize({ worldSky: '../x' }, free).worldSky, 'sky_galaxy');
  assert.equal(sanitize({ worldSkyAt: -5 }, free).worldSkyAt, 0);
  assert.equal(sanitize({ worldSkyAt: 'jutro' }, free).worldSkyAt, 0);
});

test('the game\'s file: world { sky, at } only after a pick', () => {
  assert.equal(launcherFile({}).world, undefined, 'the file stays as it was for everybody else');
  assert.deepEqual(launcherFile({ world: { sky: 'sky_aurora', at: 42 } }).world, { sky: 'sky_aurora', at: 42 });
  assert.deepEqual(launcherFile({ world: { sky: '', at: 42 } }).world, { sky: '', at: 42 }, 'the game\'s own sky');
  assert.deepEqual(launcherFile({ world: { sky: '"><x', at: 42 } }).world, { sky: '', at: 42 });
  assert.equal(launcherFile({ world: { sky: 'sky_aurora', at: 0 } }).world, undefined);
});

test('without Hammer+: the six free skies can be picked, the rest are locked; the pick goes to the next game', async () => {
  const { s, file, child, instance } = setup();
  const state = s.plus.skies();
  assert.equal(state.skies.length, 24);
  assert.equal(state.selected, null);
  assert.equal(state.plus, false);
  await s.launch(instance.id);
  assert.equal(file().world, undefined, 'nothing picked yet: the game keeps its own choice');
  child().emit('exit', 0, null);
  await s.afterSessions();
  assert.throws(() => s.plus.setSky('sky_blackhole'), /Nieba Hammer\+/);
  assert.throws(() => s.plus.setSky('sky_nope'), /Nie ma takiego nieba/);
  const picked = s.plus.setSky('sky_sunset');
  assert.equal(picked.selected, 'sky_sunset');
  await s.launch(instance.id);
  assert.deepEqual(file().world, { sky: 'sky_sunset', at: 1_765_000_000_000 });
  child().emit('exit', 0, null);
  await s.afterSessions();
});

test('with Hammer+: every sky; one picked while the game runs reaches it at once (a new `at`, put on once)', async () => {
  const { s, file, child, instance, tick } = setup({ plus: true });
  s.plus.setSky('sky_galaxy');
  await s.launch(instance.id);
  assert.deepEqual(file().world, { sky: 'sky_galaxy', at: 1_765_000_000_000 });
  tick(60_000);
  assert.equal(s.plus.setSky('sky_blackhole').selected, 'sky_blackhole');
  assert.deepEqual(file().world, { sky: 'sky_blackhole', at: 1_765_000_060_000 }, 'the running game\'s file is written again');
  tick(1000);
  assert.equal(s.plus.setSky('').selected, '', 'the game\'s own sky again');
  assert.deepEqual(file().world, { sky: '', at: 1_765_000_061_000 });
  child().emit('exit', 0, null);
  await s.afterSessions();
});
