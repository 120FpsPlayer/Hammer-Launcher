'use strict';

/* Minecraft 1.8 – 1.18 read some video settings their own way (read from each game's code): clouds without quotes
   before 1.19, „fancyGraphics” instead of „graphicsMode” before 1.16, vertex buffers (useVbo) before 1.14, and a
   language name with a capital region („pl_PL”) before 1.11. The launcher writes each version's own spelling, so a
   graphics preset works on every version, not only on the newest. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { presetValues, presetOfOptions, untouchedGraphics, writeOptionsPreset, forVersion, gameEra } = require('../src/main/optimizer');
const { optionValues, langFor } = require('../src/main/gameoptions');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

const map = (o) => new Map(Object.entries(o));

test('a game version as one number: 1.x in order, the year versions after all of them', () => {
  assert.ok(gameEra('1.8.9') < gameEra('1.12.2'));
  assert.ok(gameEra('1.12.2') < gameEra('1.16'));
  assert.ok(gameEra('1.18.2') < gameEra('1.19'));
  assert.ok(gameEra('1.21.11') < gameEra('26.1'));
  assert.equal(gameEra('1.8.9'), 809);
  assert.equal(gameEra(null), Infinity, 'no version: the newest keys');
});

test('each version gets the keys it reads: clouds, fast / fancy graphics, vertex buffers', () => {
  const v = (mc) => presetValues('fps', { refreshHz: 60, mcVersion: mc });
  // 1.19 and newer: as before.
  for (const mc of ['1.19', '1.20.1', '1.21.1', '26.4']) {
    assert.equal(v(mc).renderClouds, '"false"', mc);
    assert.equal(v(mc).graphicsMode, '0', mc);
    assert.equal(v(mc).fancyGraphics, undefined, mc);
    assert.equal(v(mc).useVbo, undefined, mc);
  }
  // 1.16 – 1.18: graphicsMode, clouds without quotes.
  for (const mc of ['1.16.5', '1.17.1', '1.18.2']) {
    assert.equal(v(mc).renderClouds, 'false', mc);
    assert.equal(v(mc).graphicsMode, '0', mc);
  }
  // Before 1.16: fancyGraphics; before 1.14 also vertex buffers.
  for (const mc of ['1.8.9', '1.12.2', '1.13.2', '1.14.4', '1.15.2']) {
    assert.equal(v(mc).fancyGraphics, 'false', mc);
    assert.equal(v(mc).graphicsMode, undefined, mc);
    assert.equal(v(mc).renderClouds, 'false', mc);
  }
  assert.equal(v('1.8.9').useVbo, 'true');
  assert.equal(v('1.12.2').fboEnable, 'true');
  assert.equal(v('1.14.4').useVbo, undefined, '1.14 has no such switch any more');
  assert.equal(presetValues('quality', { mcVersion: '1.8.9' }).fancyGraphics, 'true');
  assert.equal(presetValues('balanced', { mcVersion: '1.12.2' }).renderClouds, 'fast');
  assert.equal(presetValues('balanced', { mcVersion: '1.20.1' }).renderClouds, '"fast"');
  // The frame limit and the rest do not change with the version.
  assert.equal(v('1.8.9').maxFps, v('26.4').maxFps);
  assert.equal(v('1.8.9').enableVsync, 'false');
  assert.deepEqual(forVersion({ maxFps: '60' }, '1.8.9'), { maxFps: '60', useVbo: 'true', fboEnable: 'true' });
});

test('a preset is still told after an old game saved its settings again (numbers for smooth lighting, no quotes)', () => {
  // 1.8.9 keeps only the keys it knows, smooth lighting as 0 / 2.
  const saved189 = { ao: '0', renderClouds: 'false', mipmapLevels: '2', fancyGraphics: 'false', maxFps: '260', enableVsync: 'false', renderDistance: '8' };
  assert.equal(presetOfOptions(map(saved189)), 'fps');
  assert.equal(presetOfOptions(map({ ...saved189, mipmapLevels: '0' })), 'low');
  assert.equal(presetOfOptions(map({ ao: '2', renderClouds: 'fast', mipmapLevels: '4', fancyGraphics: 'true' })), 'balanced');
  assert.equal(presetOfOptions(map({ ao: '2', renderClouds: 'true', mipmapLevels: '4', biomeBlendRadius: '5' })), 'quality');
  // The game's own settings of 1.8.9 – 1.18 (clouds „true” without quotes, smooth lighting 2) are nobody's choice.
  const own = { enableVsync: 'true', maxFps: '120', renderDistance: '12', renderClouds: 'true', ao: '2', fancyGraphics: 'true', mipmapLevels: '4' };
  assert.equal(untouchedGraphics(map(own)), true);
  assert.equal(untouchedGraphics(map({ ...own, renderClouds: 'fast' })), false, 'fast clouds picked by the player');
  for (const mc of ['1.8.9', '1.12.2', '1.16.5', '1.18.2']) for (const preset of ['low', 'fps', 'balanced', 'quality']) assert.equal(presetOfOptions(map(presetValues(preset, { mcVersion: mc }))), preset, `${preset} on ${mc}`);
});

test('the language in each version’s spelling: pl_PL before 1.11, pl_pl later', () => {
  assert.equal(langFor('pl_pl', '1.8.9'), 'pl_PL');
  assert.equal(langFor('en_us', '1.10.2'), 'en_US');
  assert.equal(langFor('pl_PL', '1.12.2'), 'pl_pl');
  assert.equal(langFor('pl_PL', '26.4'), 'pl_pl');
  assert.equal(langFor('pl_pl', null), 'pl_pl');
  const dir = tmpDir();
  writeOptionsPreset(dir, 'fps', { mcVersion: '1.8.9' });
  assert.match(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), /^lang:pl_PL$/m, 'a file the preset makes itself');
});

/* ── through the services: a fake game ── */

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

function launcher() {
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: () => {},
    fetchFn: mockFetch([]),
    gpuInfo: () => ({ name: 'NVIDIA GeForce RTX 4060', devices: ['NVIDIA GeForce RTX 4060'] }),
    display: () => ({ refreshHz: 60 }),
    prepareFn: async () => ({ versionId: '1.8.9', javaPath: '/java/bin/java', javaMajor: 8 }),
    launchFn: async () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  const play = async (id) => {
    await s.launch(id);
    child.emit('exit', 0, null);
  };
  return { s, play };
}
const options = (instance) => optionValues(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'));

test('services: a new 1.8.9 instance starts in Polish with a preset 1.8.9 understands', async () => {
  const { s, play } = launcher();
  const instance = s.instances.create({ name: 'PvP', mcVersion: '1.8.9', loader: 'vanilla' });
  assert.equal(options(instance).get('lang'), 'pl_PL', 'written so by the new instance already');
  await play(instance.id);
  const after = options(instance);
  assert.equal(after.get('lang'), 'pl_PL');
  assert.equal(after.get('enableVsync'), 'false');
  assert.match(after.get('renderClouds'), /^(true|fast|false)$/, 'no quotes');
  assert.match(after.get('fancyGraphics'), /^(true|false)$/);
  assert.equal(after.get('useVbo'), 'true');
  assert.ok(s.instances.get(instance.id).graphicsAuto);
});

test('services: an instance moved to another version gets the language spelled for it at the next start', async () => {
  const { s, play } = launcher();
  const instance = s.instances.create({ name: 'Mody', mcVersion: '1.20.1', loader: 'vanilla' });
  assert.equal(options(instance).get('lang'), 'pl_pl');
  s.instances.update(instance.id, { mcVersion: '1.8.9' });
  await play(instance.id);
  assert.equal(options(instance).get('lang'), 'pl_PL');
  s.instances.update(instance.id, { mcVersion: '1.12.2' });
  await play(instance.id);
  assert.equal(options(instance).get('lang'), 'pl_pl', 'small letters from 1.11 on');
  s.instances.update(instance.id, { mcVersion: '1.21.1' });
  await play(instance.id);
  assert.equal(options(instance).get('lang'), 'pl_pl');
});

test('Sodium for 1.16 keeps clouds and smooth lighting in its own file – a preset is written there too', () => {
  const dir = tmpDir();
  const sodium = () => JSON.parse(fs.readFileSync(path.join(dir, 'config', 'sodium-options.json'), 'utf8'));
  // No Sodium in the instance: nothing is made.
  writeOptionsPreset(dir, 'fps', { mcVersion: '1.16.5' });
  assert.equal(fs.existsSync(path.join(dir, 'config', 'sodium-options.json')), false);
  // Sodium installed, its file not made yet: just the two keys.
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'mods', 'sodium-fabric-mc1.16.5-0.2.0+build.4.jar'), '');
  writeOptionsPreset(dir, 'fps', { mcVersion: '1.16.5' });
  assert.deepEqual(sodium(), { quality: { enable_clouds: false, smooth_lighting: 'OFF' } });
  // Sodium's own file: the rest stays as it was.
  fs.writeFileSync(path.join(dir, 'config', 'sodium-options.json'), JSON.stringify({ quality: { cloud_quality: 'DEFAULT', weather_quality: 'DEFAULT', enable_vignette: true, enable_clouds: false, smooth_lighting: 'OFF' }, advanced: { use_chunk_multidraw: true } }));
  writeOptionsPreset(dir, 'balanced', { mcVersion: '1.16.5' });
  assert.deepEqual(sodium(), { quality: { cloud_quality: 'FAST', weather_quality: 'DEFAULT', enable_vignette: true, enable_clouds: true, smooth_lighting: 'HIGH' }, advanced: { use_chunk_multidraw: true } });
  // 1.17 and newer: Sodium follows the game's own settings – its file is left alone.
  const before = fs.readFileSync(path.join(dir, 'config', 'sodium-options.json'), 'utf8');
  writeOptionsPreset(dir, 'fps', { mcVersion: '1.17.1' });
  writeOptionsPreset(dir, 'fps', { mcVersion: '1.21.1' });
  assert.equal(fs.readFileSync(path.join(dir, 'config', 'sodium-options.json'), 'utf8'), before);
});

test('a performance mod is not asked for below the version it really works on (Memory Leak Fix stops 1.14.4)', async () => {
  const { resolveMods, PERFORMANCE_MODS } = require('../src/main/optimizer');
  const leak = PERFORMANCE_MODS.find((m) => m.slug === 'memoryleakfix');
  assert.equal(leak.since, '1.16');
  const asked = [];
  const modrinth = { versions: async (slug, { gameVersions }) => (asked.push(`${slug}@${gameVersions[0]}`), [{ id: 'v1', project_id: 'p1', version_number: '1.1.5', game_versions: gameVersions, loaders: ['fabric'] }]) };
  const content = { installedProjects: () => new Set() };
  const [old] = await resolveMods({ modrinth, content, instance: { mcVersion: '1.14.4', loader: 'fabric' }, items: [leak] });
  assert.equal(old.available, false);
  assert.deepEqual(asked, [], 'Modrinth is not even asked');
  const [ok] = await resolveMods({ modrinth, content, instance: { mcVersion: '1.16.5', loader: 'fabric' }, items: [leak] });
  assert.equal(ok.available, true);
});

test('Memory Leak Fix is left out on 1.17 – 1.18.2, where its build crashes the game, and kept on 1.16 and 1.19+', async () => {
  const { resolveMods, PERFORMANCE_MODS } = require('../src/main/optimizer');
  const leak = PERFORMANCE_MODS.find((m) => m.slug === 'memoryleakfix');
  const asked = [];
  const modrinth = { versions: async (slug, { gameVersions }) => (asked.push(gameVersions[0]), [{ id: 'v1', project_id: 'p1', version_number: '1.1.5', game_versions: gameVersions, loaders: ['fabric'] }]) };
  const content = { installedProjects: () => new Set() };
  const on = async (mcVersion) => (await resolveMods({ modrinth, content, instance: { mcVersion, loader: 'fabric' }, items: [leak] }))[0].available;
  for (const v of ['1.17', '1.17.1', '1.18', '1.18.1', '1.18.2']) assert.equal(await on(v), false, v);
  for (const v of ['1.16.5', '1.19', '1.19.2', '1.20.1']) assert.equal(await on(v), true, v);
  assert.deepEqual(asked, ['1.16.5', '1.19', '1.19.2', '1.20.1'], 'Modrinth is not asked for the skipped versions');
});

test('a Memory Leak Fix put in by an older launcher on 1.18.2 is switched off before the start; 1.19.2 keeps it', () => {
  const { disableCrashing } = require('../src/main/optimizer');
  const make = (mcVersion) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-leak-'));
    fs.mkdirSync(path.join(dir, 'mods'));
    for (const f of ['memoryleakfix-fabric-1.17+-1.1.5.jar', 'sodium-fabric-mc1.18.2-0.4.1+build.15.jar']) fs.writeFileSync(path.join(dir, 'mods', f), 'jar');
    return { dir, mcVersion };
  };
  const old = make('1.18.2');
  assert.deepEqual(disableCrashing(old), ['Memory Leak Fix']);
  assert.deepEqual(fs.readdirSync(path.join(old.dir, 'mods')).sort(), ['memoryleakfix-fabric-1.17+-1.1.5.jar.disabled', 'sodium-fabric-mc1.18.2-0.4.1+build.15.jar']);
  assert.deepEqual(disableCrashing(old), [], 'nothing more the second time');
  const fine = make('1.19.2');
  assert.deepEqual(disableCrashing(fine), []);
  assert.ok(fs.existsSync(path.join(fine.dir, 'mods', 'memoryleakfix-fabric-1.17+-1.1.5.jar')));
  assert.deepEqual(disableCrashing({ dir: path.join(os.tmpdir(), 'hl-none-' + Date.now()), mcVersion: '1.18.2' }), [], 'no mods folder');
});

/* Hammer Client is built for Java 17; Minecraft up to 1.16.5 asks for Java 8 and 1.17.x for Java 16. An instance with
   the mod then starts on Java 17 (the games run on it the same), every other instance keeps the game's own Java. */
function clientFolder(jars) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-client-'));
  for (const j of jars) fs.writeFileSync(path.join(dir, j.file), 'jar');
  fs.writeFileSync(path.join(dir, 'versions.json'), JSON.stringify({ version: '3.0.1', jars }));
  return dir;
}

test('Hammer Client on an old game needs Java 17: versions.json names it per jar, 17 when it does not', () => {
  const { loadHammerClient, javaNeed } = require('../src/main/hammerclient');
  const dir = clientFolder([
    { file: 'hammer-client-1.17.1-3.0.1.jar', minecraft: ['1.17.1'], java: 17 },
    { file: 'hammer-client-1.21.11-3.0.1.jar', minecraft: ['1.21.11'], java: 21 },
    { file: 'hammer-client-1.16.5-3.0.1.jar', minecraft: ['1.16.5'] },
  ]);
  const client = loadHammerClient({ dir });
  assert.equal(client.javaFor('1.17.1'), 17);
  assert.equal(client.javaFor('1.21.11'), 21);
  assert.equal(client.javaFor('1.16.5'), 17, 'an index without java means 17');
  assert.equal(client.javaFor('1.12.2'), null);
  assert.equal(javaNeed({ mcVersion: '1.17.1', loader: 'fabric', hammerClient: true }, client), 17);
  assert.equal(javaNeed({ mcVersion: '1.16.5', loader: 'quilt' }, client), 17);
  assert.equal(javaNeed({ mcVersion: '1.17.1', loader: 'fabric', hammerClient: false }, client), null, 'the mod switched off');
  assert.equal(javaNeed({ mcVersion: '1.17.1', loader: 'vanilla' }, client), null);
  assert.equal(javaNeed({ mcVersion: '1.17.1', loader: 'forge' }, client), null);
  assert.equal(javaNeed({ mcVersion: '1.12.2', loader: 'fabric' }, client), null, 'no jar for that game');
  assert.equal(javaNeed({ mcVersion: '1.17.1', loader: 'fabric' }), null, 'no Hammer Client in the launcher');
});

test('the Java runtime for a Java major: 8 legacy, 16 alpha, 17 gamma, 21 delta, 25 epsilon', () => {
  const { componentFor, MAJOR } = require('../src/main/java');
  assert.equal(componentFor(8), 'jre-legacy');
  assert.equal(componentFor(16), 'java-runtime-alpha');
  assert.equal(componentFor(17), 'java-runtime-gamma');
  assert.equal(componentFor(21), 'java-runtime-delta');
  assert.equal(componentFor(25), 'java-runtime-epsilon');
  for (const major of [8, 16, 17, 21, 25]) assert.equal(MAJOR[componentFor(major)], major);
});

test('services: a 1.17.1 Fabric instance with Hammer Client is prepared on Java 17, the same without the mod is not', async () => {
  const asked = [];
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: () => {},
    fetchFn: mockFetch([]),
    clientDir: clientFolder([{ file: 'hammer-client-1.17.1-3.0.1.jar', minecraft: ['1.17.1'], java: 17 }]),
    prepareFn: async ({ minJava }) => (asked.push(minJava), { versionId: 'fabric-loader-0.16.10-1.17.1', javaPath: '/java/bin/java', javaMajor: minJava ?? 16 }),
    launchFn: async () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  const start = async (instance) => {
    try {
      await s.launch(instance.id);
      child?.emit('exit', 0, null);
    } catch {
      // the mod's Fabric API cannot be downloaded here – only the Java asked for matters
    }
  };
  await start(s.instances.create({ name: 'Z modem', mcVersion: '1.17.1', loader: 'fabric', optimized: false, hammerClient: true }));
  await start(s.instances.create({ name: 'Bez moda', mcVersion: '1.17.1', loader: 'fabric', optimized: false, hammerClient: false }));
  await start(s.instances.create({ name: 'Vanilla', mcVersion: '1.17.1', loader: 'vanilla' }));
  assert.deepEqual(asked, [17, null, null]);
});

test('disk cleanup keeps the Java an instance with Hammer Client starts on, though its game asks for another', () => {
  const cleanup = require('../src/main/cleanup');
  const root = tmpDir();
  const paths = { versions: path.join(root, 'versions'), runtime: path.join(root, 'runtime') };
  fs.mkdirSync(path.join(paths.versions, '1.16.5'), { recursive: true });
  fs.writeFileSync(path.join(paths.versions, '1.16.5', '1.16.5.json'), JSON.stringify({ id: '1.16.5', javaVersion: { component: 'jre-legacy', majorVersion: 8 } }));
  const used = cleanup.referenced(paths, [{ mcVersion: '1.16.5', runtime: 'java-runtime-gamma' }, { mcVersion: '1.16.5', runtime: '../x' }]);
  assert.ok(used.runtimes.has('jre-legacy'));
  assert.ok(used.runtimes.has('java-runtime-gamma'));
  assert.ok(![...used.runtimes].some((r) => r.includes('..')));
});
