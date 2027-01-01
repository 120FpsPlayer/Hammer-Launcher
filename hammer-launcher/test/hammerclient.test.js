'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadHammerClient, syncHammerClient, launcherFile, plusPage, supports, compareVersions } = require('../src/main/hammerclient');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { createServices } = require('../src/main/services');
const { tmpDir, plusKeys } = require('./helpers');
const { DEFAULT_PLUS_SET } = require('../src/main/plusset');

const JARS = [
  { file: 'hammer-client-26.3-2.0.0.jar', minecraft: ['26.3'] },
  { file: 'hammer-client-1.21.1-2.0.0.jar', minecraft: ['1.21', '1.21.1'] },
  { file: 'hammer-client-1.21.10-2.0.0.jar', minecraft: ['1.21.9', '1.21.10'] },
  { file: 'hammer-client-1.21.3-2.0.0.jar', minecraft: ['1.21.2', '1.21.3'] },
  { file: 'hammer-client-26.1.2-2.0.0.jar', minecraft: ['26.1', '26.1.1', '26.1.2'] },
];

/** A hammer-client folder like `./gradlew dist` makes: versions.json and one (fake) jar per entry. */
function bundle(jars = JARS, index = { version: '2.0.0', jars }) {
  const dir = tmpDir('hc');
  for (const j of jars) if (typeof j?.file === 'string' && !/[\\/]/.test(j.file)) fs.writeFileSync(path.join(dir, j.file), `jar for ${j.minecraft}`);
  if (index !== null) fs.writeFileSync(path.join(dir, 'versions.json'), typeof index === 'string' ? index : JSON.stringify(index));
  return dir;
}

function setup() {
  const root = tmpDir();
  const instances = createInstances(createPaths(root));
  const dir = bundle();
  const installs = [];
  const content = { install: async (instance, what) => (installs.push(what.projectId), fs.writeFileSync(path.join(instance.dir, 'mods', `fabric-api-0.116.0+${instance.mcVersion}.jar`), 'api')) };
  return { root, instances, dir, client: loadHammerClient({ dir }), content, installs };
}
const modJar = (i) => path.join(i.dir, 'mods', 'hammer-client.jar');

test('versions are ordered as numbers: 1.21.9 < 1.21.10 < 26.1, a pre-release before its release', () => {
  const sorted = ['26.1', '1.21.10', '1.21.9', '1.21', '26.3', '1.21.1', '26.1.2', '1.20.6', '26.1-pre1', '1.8.9'].sort(compareVersions);
  assert.deepEqual(sorted, ['1.8.9', '1.20.6', '1.21', '1.21.1', '1.21.9', '1.21.10', '26.1-pre1', '26.1', '26.1.2', '26.3']);
  assert.equal(compareVersions('1.21', '1.21.0'), 0);
  assert.ok(compareVersions('26.4-snapshot-7', '26.3') > 0 && compareVersions('26.4-snapshot-7', '26.4') < 0);
  const builds = ['26.4', '26.4-rc-1', '26.4-pre-3', '26.4-snapshot-10', '26.4-pre-1', '26.4-snapshot-2', '26.3'].sort(compareVersions);
  assert.deepEqual(builds, ['26.3', '26.4-snapshot-2', '26.4-snapshot-10', '26.4-pre-1', '26.4-pre-3', '26.4-rc-1', '26.4'], 'snapshots, pre-releases, release candidates, the release');
});

test('the index lists every supported Minecraft version, oldest first, with the jar for each', () => {
  const dir = bundle();
  const client = loadHammerClient({ dir });
  assert.equal(client.version, '2.0.0');
  assert.equal(client.available, true);
  assert.deepEqual(client.versions, ['1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.9', '1.21.10', '26.1', '26.1.1', '26.1.2', '26.3']);
  assert.equal(client.jarFor('1.21'), path.join(dir, 'hammer-client-1.21.1-2.0.0.jar'));
  assert.equal(client.jarFor('26.1.1'), path.join(dir, 'hammer-client-26.1.2-2.0.0.jar'));
  assert.equal(client.jarFor('1.20.1'), null);
  assert.equal(supports({ loader: 'fabric', mcVersion: '26.3' }, client), true);
  assert.equal(supports({ loader: 'quilt', mcVersion: '1.21' }, client), true);
  assert.equal(supports({ loader: 'forge', mcVersion: '1.21.1' }, client), false);
  assert.equal(supports({ loader: 'neoforge', mcVersion: '26.3' }, client), false);
  assert.equal(supports({ loader: 'fabric', mcVersion: '1.20.1' }, client), false);
  assert.equal(supports({ loader: 'fabric', mcVersion: '1.21.4' }, client), false, 'a version between two jars is not guessed');
  assert.equal(supports(null, client), false);
});

test('a missing or broken index supports nothing and never throws', () => {
  for (const client of [
    loadHammerClient(),
    loadHammerClient({ dir: path.join(tmpDir(), 'nie-ma') }),
    loadHammerClient({ dir: bundle(JARS, null) }),
    loadHammerClient({ dir: bundle(JARS, '{ "version": "2.0.0", "jars": [') }),
    loadHammerClient({ dir: bundle(JARS, { version: '2.0.0' }) }),
    loadHammerClient({ dir: bundle(JARS, 'null') }),
    loadHammerClient({ dir: bundle([], { version: 5, jars: [null, 7, { file: 'a.jar' }, { minecraft: ['1.21.1'] }, { file: 'a.jar', minecraft: 'x' }] }) }),
  ]) {
    assert.deepEqual([client.versions, client.available, client.jarFor('1.21.1'), client.version], [[], false, null, null]);
    assert.equal(supports({ loader: 'fabric', mcVersion: '1.21.1' }, client), false);
  }
  assert.equal(supports({ loader: 'fabric', mcVersion: '1.21.1' }), false, 'no bundle at all');
  // The index lists a jar that was not shipped: the version is known, but there is nothing to install.
  const empty = bundle([], { version: '2.0.0', jars: [{ file: 'hammer-client-26.3-2.0.0.jar', minecraft: ['26.3'] }] });
  assert.deepEqual([loadHammerClient({ dir: empty }).versions, loadHammerClient({ dir: empty }).available], [['26.3'], false]);
});

test('jar names that are not plain file names are refused', () => {
  const outside = path.join(tmpDir(), 'evil.jar');
  fs.writeFileSync(outside, 'evil');
  const dir = bundle([{ file: 'ok-1.21.1.jar', minecraft: ['1.21.1'] }], {
    version: '../2.0.0',
    jars: [
      { file: '../evil.jar', minecraft: ['26.1'] },
      { file: 'sub/evil.jar', minecraft: ['26.2'] },
      { file: 'sub\\evil.jar', minecraft: ['26.2'] },
      { file: outside, minecraft: ['26.3'] },
      { file: '..', minecraft: ['1.21.3'] },
      { file: 'a..jar', minecraft: ['1.21.4'] },
      { file: 'notes.txt', minecraft: ['1.21.5'] },
      { file: 'ok-1.21.1.jar', minecraft: ['1.21.1', '../../1.21', 42] },
    ],
  });
  const client = loadHammerClient({ dir });
  assert.deepEqual(client.versions, ['1.21.1']);
  assert.equal(client.version, null, 'a version that is not a plain version text is dropped');
  for (const mc of ['26.1', '26.2', '26.3', '1.21.3', '1.21.4', '1.21.5']) assert.equal(client.jarFor(mc), null);
});

test('the old single jar still works for 1.21 / 1.21.1 – and an index wins over it', () => {
  const jar = path.join(tmpDir(), 'hammer-client.jar');
  const legacy = loadHammerClient({ jar });
  assert.deepEqual([legacy.versions, legacy.available, legacy.version], [['1.21', '1.21.1'], false, null]);
  fs.writeFileSync(jar, 'jar-v1');
  const ready = loadHammerClient({ jar });
  assert.deepEqual([ready.available, ready.jarFor('1.21'), ready.jarFor('1.21.1'), ready.jarFor('26.3')], [true, jar, jar, null]);
  assert.equal(supports({ loader: 'fabric', mcVersion: '1.21.1' }, ready), true);
  assert.equal(supports({ loader: 'fabric', mcVersion: '26.3' }, ready), false);
  assert.equal(loadHammerClient({ dir: bundle(), jar }).jarFor('26.3').endsWith('hammer-client-26.3-2.0.0.jar'), true);
  assert.equal(loadHammerClient({ dir: bundle(JARS, null), jar }).jarFor('1.21.1'), jar, 'no index → the single jar');
});

test('new instances skip the narrator onboarding and have Hammer Client on', () => {
  const { instances } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  assert.equal(i.hammerClient, true);
  assert.match(fs.readFileSync(path.join(i.dir, 'options.txt'), 'utf8'), /onboardAccessibility:false/);
});

test('sync puts the jar for the instance version and Fabric API in place and writes the launcher links', async () => {
  const { instances, dir, client, content, installs } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  const res = await syncHammerClient({ instance: i, client, content, links: { discordUrl: 'https://discord.gg/x', shopUrl: 'http://not-https', brand: 'HammerShop' } });
  assert.deepEqual(res, { active: true });
  assert.equal(fs.readFileSync(modJar(i), 'utf8'), 'jar for 1.21,1.21.1');
  assert.deepEqual(fs.readdirSync(path.join(i.dir, 'mods')).sort(), ['fabric-api-0.116.0+1.21.1.jar', 'hammer-client.jar'], 'always under the same name');
  assert.deepEqual(installs, ['fabric-api']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8')), { discordUrl: 'https://discord.gg/x', shopUrl: '', brand: 'HammerShop', plus: { active: false, until: 0 }, cape: '', api: '', share: true });

  // A newer launcher ships a newer mod → replaced; Fabric API is not installed twice.
  fs.writeFileSync(path.join(dir, 'hammer-client-1.21.1-2.0.0.jar'), 'jar-v2');
  await syncHammerClient({ instance: i, client, content });
  assert.equal(fs.readFileSync(modJar(i), 'utf8'), 'jar-v2');
  assert.deepEqual(installs, ['fabric-api']);

  // An unchanged jar is left alone (same hash → no copy).
  const before = fs.statSync(modJar(i)).mtimeMs;
  await new Promise((r) => setTimeout(r, 15));
  await syncHammerClient({ instance: i, client, content });
  assert.equal(fs.statSync(modJar(i)).mtimeMs, before);
});

test('Fabric API cannot be fetched (Modrinth offline): no Hammer Client either – Fabric would refuse to start the game', async () => {
  const { instances, client } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  const offline = { install: async () => Promise.reject(new Error('fetch failed')) };
  await assert.rejects(syncHammerClient({ instance: i, client, content: offline }), /Fabric API.*bez Hammer Client/);
  assert.equal(fs.existsSync(modJar(i)), false, 'the mod is not left without its dependency');
});

test('Fabric API switched off in the mods list is switched on again: without it Fabric would not start the game at all', async () => {
  const { instances, client } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.116.0+1.21.1.jar.disabled'), 'api');
  const nothingToDo = { install: async () => ({ installed: [], skipped: ['Fabric API'] }) }; // (what content.install says about a mod that is on the list)
  assert.deepEqual(await syncHammerClient({ instance: i, client, content: nothingToDo }), { active: true });
  assert.deepEqual(fs.readdirSync(path.join(i.dir, 'mods')).sort(), ['fabric-api-0.116.0+1.21.1.jar', 'hammer-client.jar']);
});

test('the launcher file tells the mod about Hammer+: active until when, the cape and the shop API', async () => {
  const { instances, client, content } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  const read = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  const links = { discordUrl: 'https://discord.gg/x', shopUrl: 'https://hammershop.pl', brand: 'HammerShop' };
  await syncHammerClient({ instance: i, client, content, links, plus: { active: true, until: 1765000000 }, cape: 'gold', api: 'https://hammershop.pl/api/launcher' });
  assert.deepEqual(read(), { discordUrl: 'https://discord.gg/x', shopUrl: 'https://hammershop.pl', brand: 'HammerShop', plus: { active: true, until: 1765000000 }, cape: 'gold', api: 'https://hammershop.pl/api/launcher', share: true });
  assert.deepEqual(Object.keys(read()), ['discordUrl', 'shopUrl', 'brand', 'plus', 'cape', 'api', 'share'], 'the old fields first, as before');
  // A code that never ends: until 0. No cape picked: "".
  await syncHammerClient({ instance: i, client, content, links, plus: { active: true, until: 0 }, cape: '', api: 'https://hammershop.pl/api/launcher' });
  assert.deepEqual([read().plus, read().cape], [{ active: true, until: 0 }, '']);
  // Without Hammer+ `until` says nothing. The cape goes as the services decided (a free one is fine without Hammer+);
  // the mod itself draws a Hammer+ cape only while its Hammer+ is active.
  await syncHammerClient({ instance: i, client, content, links, plus: { active: false, until: 1765000000 }, cape: 'ember', api: 'https://hammershop.pl/api/launcher' });
  assert.deepEqual([read().plus, read().cape, read().api], [{ active: false, until: 0 }, 'ember', 'https://hammershop.pl/api/launcher']);
  // Whatever arrives is checked: only a plain cape id, a whole number, a web address.
  assert.deepEqual(launcherFile({ plus: { active: 'yes', until: '2030' }, cape: '../../x', api: 'file:///etc/passwd' }), { discordUrl: '', shopUrl: '', brand: 'HammerShop', plus: { active: true, until: 0 }, cape: '', api: '', share: true });
  assert.deepEqual(launcherFile(), { discordUrl: '', shopUrl: '', brand: 'HammerShop', plus: { active: false, until: 0 }, cape: '', api: '', share: true });
  // The seasonal look (Święta) for the mod's menu: only while it is on – an old file without it is the normal menu.
  await syncHammerClient({ instance: i, client, content, links, plus: { active: false }, cape: '', api: '', season: 'christmas' });
  assert.equal(read().season, 'christmas');
  await syncHammerClient({ instance: i, client, content, links, plus: { active: false }, cape: '', api: '', season: null });
  assert.equal('season' in read(), false, 'switched back: the key is gone');
  assert.equal('season' in launcherFile({ season: 'easter' }), false, 'only a known season');
});

test('changing the game version of an instance swaps the jar; a version without a jar removes it', async () => {
  const { instances, client, content } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  await syncHammerClient({ instance: i, client, content });
  const newer = instances.update(i.id, { mcVersion: '26.3' });
  assert.deepEqual(await syncHammerClient({ instance: newer, client, content }), { active: true });
  assert.equal(fs.readFileSync(modJar(i), 'utf8'), 'jar for 26.3');
  const quilt = instances.update(i.id, { mcVersion: '1.21.10', loader: 'quilt' });
  await syncHammerClient({ instance: quilt, client, content });
  assert.equal(fs.readFileSync(modJar(i), 'utf8'), 'jar for 1.21.9,1.21.10');
  const between = instances.update(i.id, { mcVersion: '1.21.4' });
  assert.deepEqual(await syncHammerClient({ instance: between, client, content }), { active: false, reason: 'unsupported' });
  assert.equal(fs.existsSync(modJar(i)), false);
  const forge = instances.update(i.id, { mcVersion: '1.21.1', loader: 'neoforge' });
  assert.equal((await syncHammerClient({ instance: forge, client, content })).reason, 'unsupported');
});

test('sync removes the mod when switched off or unsupported, and respects a .disabled file', async () => {
  const { instances, dir, client, content } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  await syncHammerClient({ instance: i, client, content });
  const off = instances.update(i.id, { hammerClient: false });
  assert.deepEqual(await syncHammerClient({ instance: off, client, content }), { active: false, reason: 'off' });
  assert.equal(fs.existsSync(modJar(i)), false);

  const old = instances.create({ name: 'B', mcVersion: '1.20.1', loader: 'fabric' });
  assert.equal((await syncHammerClient({ instance: old, client, content })).reason, 'unsupported');
  assert.equal((await syncHammerClient({ instance: off, content })).reason, 'unsupported', 'no bundle → nothing is supported');

  const on = instances.update(i.id, { hammerClient: true });
  fs.writeFileSync(`${modJar(i)}.disabled`, 'x');
  assert.equal((await syncHammerClient({ instance: on, client, content })).reason, 'disabled');
  assert.equal(fs.existsSync(modJar(i)), false, 'a mod switched off in the list is not put back');
  fs.rmSync(`${modJar(i)}.disabled`);

  // The jar for this version is not in the launcher: nothing to install, and no stale jar of another version stays.
  fs.writeFileSync(modJar(i), 'jar of another version');
  fs.rmSync(path.join(dir, 'hammer-client-1.21.1-2.0.0.jar'));
  assert.deepEqual(await syncHammerClient({ instance: on, client: loadHammerClient({ dir }), content }), { active: false, reason: 'missing' });
  assert.equal(fs.existsSync(modJar(i)), false);
});

/** Services with fake version lists: Mojang's releases (newest first) and the versions Fabric / Quilt support. */
function services({ clientDir = null, clientJar = null, releases, fabric = releases, config = {} }) {
  return createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' }, defaultInstance: { name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric', optimized: true }, ...config },
    accounts: {},
    clientDir,
    clientJar,
    versionsApi: {
      minecraftVersions: async () => releases.map((id) => ({ id, type: 'release' })),
      loaderVersions: async (loader, mc) => (['fabric', 'quilt'].includes(loader) && fabric.includes(mc) ? [{ version: '0.20.1', stable: true }] : []),
    },
  });
}
const RELEASES = ['26.4', '26.3', '26.2', '26.1.2', '1.21.11', '1.21.10', '1.21.1', '1.21', '1.20.1'];

test('services: the launcher tells the window which versions Hammer Client supports', () => {
  const info = services({ clientDir: bundle(), releases: RELEASES }).hammerClient.info();
  assert.deepEqual(info, { versions: ['1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.9', '1.21.10', '26.1', '26.1.1', '26.1.2', '26.3'], version: '2.0.0', available: true });
  assert.deepEqual(services({ releases: RELEASES }).hammerClient.info(), { versions: [], version: null, available: false });
  assert.deepEqual(services({ clientDir: path.join(tmpDir(), 'brak'), releases: RELEASES }).hammerClient.info(), { versions: [], version: null, available: false });
});

test('the first instance uses the newest release that Hammer Client and Fabric both support', async () => {
  // 26.4 is newer but the mod has no jar for it yet.
  const newest = await services({ clientDir: bundle(), releases: RELEASES }).ensureDefaultInstance();
  assert.deepEqual([newest.mcVersion, newest.loader, newest.optimized, newest.hammerClient, newest.name], ['26.3', 'fabric', true, true, 'Hammer']);

  // Fabric is not out for 26.3 yet → the next supported version; a version that is not a release is skipped.
  const s = services({ clientDir: bundle(), releases: RELEASES.filter((v) => v !== '26.1.2'), fabric: ['1.21.10', '1.21.1', '1.20.1'] });
  const created = await s.ensureDefaultInstance();
  assert.equal(created.mcVersion, '1.21.10');
  assert.equal(s.settings.get().selectedInstance, created.id);
  assert.equal(await s.ensureDefaultInstance(), null, 'only when there is no instance yet');

  // No bundle (or nothing usable in it) → the configured version, then the newest release.
  assert.equal((await services({ releases: RELEASES }).ensureDefaultInstance()).mcVersion, '1.21.1');
  assert.equal((await services({ clientDir: bundle(), releases: RELEASES, fabric: [] }).ensureDefaultInstance()).loader, 'vanilla');
  assert.equal((await services({ clientDir: bundle(JARS, null), releases: RELEASES, config: { defaultInstance: { loader: 'fabric' } } }).ensureDefaultInstance()).mcVersion, '26.4');
  // The old single jar keeps the old behaviour.
  const jar = path.join(tmpDir(), 'hammer-client.jar');
  fs.writeFileSync(jar, 'jar');
  assert.equal((await services({ clientJar: jar, releases: RELEASES }).ensureDefaultInstance()).mcVersion, '1.21.1');
  // A Forge default instance never follows the mod.
  const forge = await services({ clientDir: bundle(), releases: RELEASES, config: { defaultInstance: { name: 'F', mcVersion: '1.20.1', loader: 'forge' } } }).ensureDefaultInstance();
  assert.deepEqual([forge.mcVersion, forge.loader], ['1.20.1', 'vanilla']);
});

test('services: every start writes Hammer+ of the playing account into the mod\'s launcher file', async () => {
  const keys = plusKeys();
  const gracz = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
  const kowal = { id: 'fedcba9876543210fedcba9876543210', name: 'Kowal' };
  const s = createServices({ root: tmpDir(), config: { brand: 'HammerShop', website: 'https://hammershop.pl', shopUrl: 'https://hammershop.pl/sklep', discordInvite: 'https://discord.gg/hammer', plusPublicKey: keys.publicKey }, accounts: { list: () => [gracz, kowal] }, clientDir: bundle(), fetchFn: async () => Promise.reject(new TypeError('offline')) });
  s.settings.set({ selectedAccount: gracz.id });
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.116.0+1.21.1.jar'), 'api');
  const read = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));

  assert.deepEqual(await s.hammerClient.sync(i.id), { active: true });
  // plusSet: what Hammer+ gives (the shop is offline – the default set), written with or without Hammer+
  assert.deepEqual(read(), { discordUrl: 'https://discord.gg/hammer', shopUrl: 'https://hammershop.pl/sklep', plusUrl: 'https://hammershop.pl/launcher#plus', brand: 'HammerShop', plus: { active: false, until: 0 }, cape: '', api: 'https://hammershop.pl/api/launcher', plusSet: structuredClone(DEFAULT_PLUS_SET), share: true, guard: true });

  const until = Math.floor(Date.now() / 1000) + 30 * 86400;
  s.plus.activate(keys.code({ mc: gracz.id, exp: until }));
  await s.plus.setCape('royal'); // the shop is offline – the cape is still the player's choice
  await s.hammerClient.sync(i.id);
  assert.deepEqual([read().plus, read().cape, read().api], [{ active: true, until }, 'royal', 'https://hammershop.pl/api/launcher']);

  // Another account plays: no Hammer+ for it, so no cape either.
  s.settings.set({ selectedAccount: kowal.id });
  await s.hammerClient.sync(i.id);
  assert.deepEqual([read().plus, read().cape], [{ active: false, until: 0 }, '']);
  // A code without an end.
  s.plus.activate(keys.code({ mc: kowal.id, exp: 0 }));
  await s.hammerClient.sync(i.id);
  assert.deepEqual([read().plus, read().cape], [{ active: true, until: 0 }, 'royal']);
});

test('services: the shop\'s seasonal look (Święta) reaches the mod\'s menu – unless the player turned „Motyw świąteczny” off', async () => {
  const root = tmpDir();
  const me = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
  const make = (fetchFn) => createServices({ root, config: { brand: 'HammerShop', website: 'https://hammershop.pl' }, accounts: { list: () => [me] }, clientDir: bundle(), fetchFn });
  const shop = (season) => async (url) => (String(url).endsWith('/api/launcher/news') ? new Response(JSON.stringify({ news: [], alert: null, release: null, season })) : Promise.reject(new TypeError('offline')));
  const s = make(shop('christmas'));
  s.settings.set({ selectedAccount: me.id });
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.116.0+1.21.1.jar'), 'api');
  const read = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  await s.news.refresh({ force: true });
  assert.equal(s.settings.get().season, 'christmas', 'kept for a start without internet');
  await s.hammerClient.sync(i.id);
  assert.equal(read().season, 'christmas');
  s.settings.set({ seasonTheme: false });
  await s.hammerClient.sync(i.id);
  assert.equal('season' in read(), false, '„Motyw świąteczny” off: the normal menu');
  s.settings.set({ seasonTheme: true });
  // the next start has no internet: the last answer stays
  const offline = make(async () => Promise.reject(new TypeError('offline')));
  await offline.hammerClient.sync(i.id);
  assert.equal(read().season, 'christmas');
});

test('services: the window\'s festive icon (the hammer in a Santa hat) follows the season and „Motyw świąteczny”', async () => {
  const root = tmpDir();
  const looks = [];
  const make = (fetchFn) => createServices({ root, config: { brand: 'HammerShop', website: 'https://hammershop.pl' }, accounts: { list: () => [] }, fetchFn, emit: (channel, payload) => channel === 'look:festive' && looks.push(payload) });
  const shop = (season) => async (url) => (String(url).endsWith('/api/launcher/news') ? new Response(JSON.stringify({ news: [], alert: null, release: null, season })) : Promise.reject(new TypeError('offline')));
  const s = make(shop('christmas'));
  assert.equal(s.festive(), false, 'the first start knows no season yet');
  await s.news.refresh({ force: true });
  assert.equal(s.festive(), true);
  assert.equal(looks.at(-1), true, 'main.js puts the festive icon on the window');
  s.settings.set({ seasonTheme: false });
  assert.deepEqual([s.festive(), looks.at(-1)], [false, false], '„Motyw świąteczny” off: the plain icon at once');
  s.settings.set({ seasonTheme: true });
  assert.deepEqual([s.festive(), looks.at(-1)], [true, true]);
  // The next start remembers the season (the window opens festive before the shop answers); the season ends → plain.
  const next = make(shop(null));
  assert.equal(next.festive(), true);
  await next.news.refresh({ force: true });
  assert.deepEqual([next.festive(), looks.at(-1)], [false, false]);
  for (const file of ['icon-christmas.ico', 'icon-christmas.png']) assert.ok(fs.statSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', file)).size > 1000, file);
});

test('services: the game hears its graphics preset, so Hammer Client lowers its sky for „Słaby komputer” and „Maks. FPS”', async () => {
  const { writeOptionsPreset } = require('../src/main/optimizer');
  const s = createServices({ root: tmpDir(), config: { brand: 'HammerShop' }, accounts: { list: () => [] }, clientDir: bundle(), fetchFn: async () => Promise.reject(new TypeError('offline')) });
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.116.0+1.21.1.jar'), 'api');
  const read = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  await s.hammerClient.sync(i.id);
  assert.equal(read().graphics, undefined, 'no preset picked: nothing said');
  for (const preset of ['low', 'fps', 'balanced', 'quality']) {
    writeOptionsPreset(i.dir, preset);
    await s.hammerClient.sync(i.id);
    assert.equal(read().graphics, preset);
  }
  // only the four presets ever reach the game
  assert.equal(launcherFile({ graphics: '../x' }).graphics, undefined);
  assert.equal(launcherFile({ graphics: 'low' }).graphics, 'low');
});

test('the mod\'s Hammer+ button („Zobacz w sklepie”) is sent to Hammer+ on the website – the shop (shopUrl) sells plugins', () => {
  assert.equal(plusPage({ website: 'https://hammerclient.com' }), 'https://hammerclient.com/launcher#plus');
  assert.equal(plusPage({ website: 'https://hammerclient.com/' }), 'https://hammerclient.com/launcher#plus');
  for (const website of ['', 'http://hammerclient.com', 'hammerclient.com', undefined]) assert.equal(plusPage({ website }), '');
  const file = launcherFile({ links: { shopUrl: 'https://hammershop.pl', plusUrl: plusPage({ website: 'https://hammerclient.com' }) } });
  assert.deepEqual([file.shopUrl, file.plusUrl], ['https://hammershop.pl', 'https://hammerclient.com/launcher#plus']);
  assert.equal(launcherFile({ links: { plusUrl: 'javascript:alert(1)' } }).plusUrl, undefined, 'only https');
  // The production config: the website really is where Hammer+ is sold, and not the shop.
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'launcher.config.json'), 'utf8'));
  assert.notEqual(plusPage(config), '');
  assert.ok(!plusPage(config).startsWith(config.shopUrl));
});

test('a launcher file that cannot be written never leaves yesterday\'s Hammer+ for the mod to read', async () => {
  const { instances, client, content } = setup();
  const i = instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  const file = path.join(i.dir, 'config', 'hammerclient-launcher.json');
  await syncHammerClient({ instance: i, client, content, plus: { active: true, until: 0 }, cape: 'ember' });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).plus.active, true);

  // Hammer+ has ended and the file cannot be written this time (a full disk): the old file goes, the mod runs with defaults.
  const { writeFileSync, rmSync } = fs;
  fs.writeFileSync = (target, ...rest) => {
    if (String(target) === file) throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    return writeFileSync(target, ...rest);
  };
  try {
    assert.deepEqual(await syncHammerClient({ instance: i, client, content, plus: { active: false, until: 0 } }), { active: true });
    assert.equal(fs.existsSync(file), false, 'the stale file is gone');
    assert.equal(fs.existsSync(modJar(i)), true, 'the mod still starts – with its defaults');

    // Not even that (the file is locked): the game starts without Hammer Client, and the player is told why.
    writeFileSync(file, JSON.stringify({ plus: { active: true, until: 0 } }));
    fs.rmSync = (target, ...rest) => {
      if (String(target) === file) throw Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' });
      return rmSync(target, ...rest);
    };
    await assert.rejects(syncHammerClient({ instance: i, client, content, plus: { active: false, until: 0 } }), /nie udało się zapisać ustawień Hammer Client \(ENOSPC\) – gra uruchomi się bez Hammer Client/);
    assert.equal(fs.existsSync(modJar(i)), false, 'no mod next to a file that says Hammer+ is on');
  } finally {
    fs.writeFileSync = writeFileSync;
    fs.rmSync = rmSync;
  }
  // The disk is fine again: everything back in place.
  assert.deepEqual(await syncHammerClient({ instance: i, client, content, plus: { active: false, until: 0 } }), { active: true });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).plus.active, false);
  assert.equal(fs.existsSync(modJar(i)), true);
});
