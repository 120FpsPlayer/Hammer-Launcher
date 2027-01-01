'use strict';

/* „Słaby komp / laptop” and „Potato graphics” (maxfps.js + services.boost): everything they change goes back exactly,
   what the player changes in between is the player's, and „Tryb laptopa”, the graphics presets and the first start live
   with them. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createMaxFps, planLayer, same, cleanRecord, WEAK_OPTIONS, POTATO_OPTIONS, MOD_FILES, RECORD, RENDER_SCALE } = require('../src/main/maxfps');
const { PERFORMANCE_MODS, OPTION_PRESETS, presetValues, presetOfOptions, weakComputer } = require('../src/main/optimizer');
const { recommendMemory, weakMemory } = require('../src/main/jvm');
const { optionValues, readOptionsFile, writeOptionsFile, NAMED_KEYS } = require('../src/main/gameoptions');
const { GAME_EXTRAS } = require('../src/main/extras');
const { PACK_FILE } = require('../src/main/potato');
const { createServices } = require('../src/main/services');
const { launcherFile } = require('../src/main/hammerclient');
const { tmpDir, mockFetch, fabricJar } = require('./helpers');

const GB = 1024 ** 3;
const quiet = { put: async () => true, take: () => {} };
const instanceWith = (options = '', mcVersion = '1.21.1') => {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'options.txt'), options);
  return { id: 'x', dir, mcVersion, loader: 'fabric' };
};
const text = (i) => readOptionsFile(i.dir);
const values = (i) => optionValues(text(i));
const recorded = (i) => fs.existsSync(path.join(i.dir, RECORD));
const MINE = 'lang:pl_pl\nfov:0.5\nrenderDistance:14\nmaxFps:144\nenableVsync:true\nao:true\nrenderClouds:"true"\nmipmapLevels:4\nkey_key.jump:key.keyboard.space\n';

test('the values: lighter than „Słaby komputer” in every single key, without a frame limit and VSync', () => {
  const low = OPTION_PRESETS.low.values;
  for (const [key, value] of Object.entries(low)) if (!['maxFps', 'inactivityFpsLimit'].includes(key)) assert.ok(key in WEAK_OPTIONS, `${key}: ${value}`);
  for (const key of ['renderDistance', 'simulationDistance', 'entityDistanceScaling', 'biomeBlendRadius', 'mipmapLevels', 'weatherRadius', 'cloudRange']) assert.ok(Number(WEAK_OPTIONS[key]) <= Number(low[key]), key);
  assert.deepEqual([WEAK_OPTIONS.renderDistance, WEAK_OPTIONS.maxFps, WEAK_OPTIONS.enableVsync, WEAK_OPTIONS.ao, WEAK_OPTIONS.particles, WEAK_OPTIONS.renderClouds], ['4', '260', 'false', 'false', '2', '"false"']);
  assert.ok(Number(WEAK_OPTIONS.simulationDistance) >= 5, 'the game’s own least');
  for (const [key, value] of Object.entries(POTATO_OPTIONS)) assert.equal(WEAK_OPTIONS[key], value, `${key}: the two never disagree`);
  for (const key of ['renderDistance', 'maxFps', 'enableVsync', 'particles', 'entityDistanceScaling']) assert.ok(!(key in POTATO_OPTIONS), `${key}: Potato alone leaves it to the player`);
  // what Hammer Client and the laptop mode read from these values: the light preset
  assert.equal(presetOfOptions(new Map(Object.entries(WEAK_OPTIONS))), 'low');
  assert.ok(RENDER_SCALE >= 0.5 && RENDER_SCALE < 1);
});

test('memory: never more than the usual advice, room left for Windows, a big modpack keeps what it needs', () => {
  for (const gb of [3.8, 5.9, 7.9, 11.8, 15.9, 31.9]) {
    for (const modCount of [0, 30, 60, 150]) {
      const [weak, usual] = [weakMemory(gb * GB, { modCount, loader: 'fabric' }), recommendMemory(gb * GB, { modCount, loader: 'fabric' })];
      assert.ok(weak <= usual && weak >= 1024, `${gb} GB, ${modCount} mods`);
      if (modCount >= 80) assert.equal(weak, usual);
    }
  }
  assert.deepEqual([7.9, 15.9, 31.9].map((gb) => weakMemory(gb * GB, { modCount: 40, loader: 'fabric' })), [2560, 3072, 4096]);
  assert.deepEqual([weakComputer({ totalMem: 8 * GB, cpuCores: 8, gpu: 'NVIDIA GeForce RTX 3060' }), weakComputer({ totalMem: 16 * GB, cpuCores: 4, gpu: 'NVIDIA GeForce RTX 3060' }), weakComputer({ totalMem: 16 * GB, cpuCores: 12, gpu: 'Intel(R) UHD Graphics 620' }), weakComputer({ totalMem: 16 * GB, cpuCores: 12, gpu: 'NVIDIA GeForce RTX 3060' })], [true, true, true, false]);
});

test('the same value however it is written: numbers, quotes, and the way older games keep smooth lighting', () => {
  for (const [a, b, key] of [['0.0', '0'], ['"false"', 'false'], [0.75, '0.75'], [false, 'false'], ['0', 'false', 'ao'], ['2', 'true', 'ao'], [null, null]]) assert.ok(same(a, b, key), `${a} ≡ ${b}`);
  for (const [a, b, key] of [['4', '14'], [null, '0'], ['', '0'], ['0', 'false', 'particles'], ['true', 'false'], [null, false]]) assert.ok(!same(a, b, key), `${a} ≠ ${b}`);
});

test('on and off again: options.txt is byte for byte what it was – also after the game has written its own file', async () => {
  for (const mode of ['weak', 'potato']) {
    const i = instanceWith(MINE);
    const m = createMaxFps({ potato: quiet, now: () => 1000 });
    if (mode === 'weak') m.weakOn(i, {});
    else await m.setPotato(i, true);
    assert.equal(values(i).get('ao'), 'false');
    assert.equal(values(i).get('renderDistance'), mode === 'weak' ? '4' : '14', 'Potato leaves the view to the player');
    assert.equal(values(i).get('key_key.jump'), 'key.keyboard.space');
    assert.ok(recorded(i));
    // a fresh start of the launcher knows it from the disk alone
    const again = createMaxFps({ potato: quiet });
    assert.equal(again.status(i)[mode].on, true);
    // the game writes numbers its own way and drops keys its version does not know
    const lines = text(i).split('\n').filter((l) => !/^(graphicsPreset|cutoutLeaves|textureFiltering)/.test(l)).map((l) => l.replace('ao:false', 'ao:0').replace('chunkSectionFadeInTime:0.0', 'chunkSectionFadeInTime:0'));
    fs.writeFileSync(path.join(i.dir, 'options.txt'), lines.join('\n'));
    if (mode === 'weak') again.weakOff(i);
    else await again.setPotato(i, false);
    assert.equal(text(i), MINE);
    assert.ok(!recorded(i), 'nothing is on, nothing to remember');
  }
});

test('both on, off in any order: each takes back only its own part', async () => {
  for (const first of ['weak', 'potato']) {
    const i = instanceWith(MINE);
    const m = createMaxFps({ potato: quiet });
    await m.setPotato(i, true);
    m.weakOn(i, {});
    if (first === 'weak') m.weakOff(i);
    else await m.setPotato(i, false);
    const v = values(i);
    assert.equal(v.get('ao'), 'false', 'the other one still wants it');
    assert.equal(v.get('renderDistance'), first === 'weak' ? '14' : '4');
    if (first === 'weak') await m.setPotato(i, false);
    else m.weakOff(i);
    assert.equal(text(i), MINE);
  }
});

test('what the player changes in the game stays theirs – until the mode is switched on anew', () => {
  const i = instanceWith(MINE);
  const m = createMaxFps({ potato: quiet });
  m.weakOn(i, {});
  writeOptionsFile(i.dir, { renderDistance: '8', fov: '0.0' });
  m.weakOn(i, {}); // „Dobierz jeszcze raz”
  assert.equal(values(i).get('renderDistance'), '8');
  m.weakOff(i);
  assert.deepEqual([values(i).get('renderDistance'), values(i).get('fov'), values(i).get('maxFps')], ['8', '0.0', '144']);
  m.weakOn(i, {});
  assert.equal(values(i).get('renderDistance'), '4');
  m.weakOff(i);
  assert.equal(values(i).get('renderDistance'), '8', 'and the last own choice comes back');
});

test('a graphics preset: under the potato look, in place of the picture of „Słaby komp”', async () => {
  const preset = presetValues('quality', { refreshHz: 60, mcVersion: '1.21.1' });
  const i = instanceWith(MINE);
  const m = createMaxFps({ potato: quiet });
  assert.equal(m.preset(i, preset), false, 'nothing is on: the caller writes it as always');
  await m.setPotato(i, true);
  assert.equal(m.preset(i, preset), true);
  assert.deepEqual([values(i).get('ao'), values(i).get('renderDistance')], ['false', '16']);
  await m.setPotato(i, false);
  for (const [key, value] of Object.entries(preset)) assert.equal(values(i).get(key), value, key);

  m.weakOn(i, {});
  m.preset(i, presetValues('fps', { refreshHz: 60, mcVersion: '1.21.1' }));
  assert.deepEqual([values(i).get('renderDistance'), m.status(i).weak], ['8', { on: true, at: m.status(i).weak.at, graphics: 'own' }]);
  m.weakOff(i);
  assert.equal(values(i).get('renderDistance'), '8', 'the player picked it – it stays when the mode goes');
});

test('any order of switching, playing and changing: when nothing is on, every key is the player’s last own value', async () => {
  // a small, repeatable random walk (no Math.random: a failure can be run again)
  let seed = 20261224;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
  const keys = ['renderDistance', 'maxFps', 'ao', 'mipmapLevels', 'renderClouds', 'fov'];
  const pick = { renderDistance: ['4', '7', '20'], maxFps: ['60', '260', '30'], ao: ['true', 'false'], mipmapLevels: ['0', '2', '4'], renderClouds: ['"true"', '"false"', '"fast"'], fov: ['0.1', '0.9'] };
  for (let round = 0; round < 60; round += 1) {
    const i = instanceWith('');
    const m = createMaxFps({ potato: quiet });
    const own = new Map(); // what the player last had, as they see it
    const on = { weak: false, potato: false };
    for (let step = 0; step < 14; step += 1) {
      const what = rnd(4);
      if (what === 0) {
        on.weak = !on.weak;
        if (on.weak) m.weakOn(i, {});
        else m.weakOff(i);
      } else if (what === 1) {
        on.potato = !on.potato;
        await m.setPotato(i, on.potato);
      } else {
        const key = keys[rnd(keys.length)];
        const value = pick[key][rnd(pick[key].length)];
        const now = values(i).get(key) ?? null;
        if (same(now, value, key)) continue; // (nothing the player would notice – no change of theirs)
        writeOptionsFile(i.dir, { [key]: value });
        own.set(key, value);
      }
    }
    if (on.weak) m.weakOff(i);
    if (on.potato) await m.setPotato(i, false);
    for (const key of keys) assert.ok(same(values(i).get(key) ?? null, own.get(key) ?? null, key), `round ${round}: ${key} is ${values(i).get(key)}, the player had ${own.get(key)}`);
    assert.ok(!recorded(i), `round ${round}: no record left`);
  }
});

test('the mods’ own settings: only their keys, only where the mod is, a file made for it goes back to the mod', () => {
  const i = instanceWith(MINE);
  const sodium = path.join(i.dir, 'config', 'sodium-options.json');
  const m = createMaxFps({ potato: quiet });
  m.weakOn(i, {});
  assert.ok(!fs.existsSync(sodium), 'no Sodium in the instance – no file for it');
  m.weakOff(i);
  fs.writeFileSync(path.join(i.dir, 'mods', 'sodium-fabric-0.8.15+mc1.21.1.jar'), 'jar');
  m.weakOn(i, {});
  assert.deepEqual(JSON.parse(fs.readFileSync(sodium, 'utf8')), { quality: { weather_quality: 'FAST', leaves_quality: 'FAST', enable_vignette: false } });
  // Sodium fills the rest in at its start; the player changes one of ours there
  const mine = { quality: { weather_quality: 'FAST', leaves_quality: 'FANCY', enable_vignette: false, extra: 1 }, advanced: { cpu_render_ahead_limit: 2 } };
  fs.writeFileSync(sodium, JSON.stringify(mine));
  m.weakOff(i);
  assert.deepEqual(JSON.parse(fs.readFileSync(sodium, 'utf8')), { quality: { leaves_quality: 'FANCY', extra: 1 }, advanced: { cpu_render_ahead_limit: 2 } });
  // a file nobody can read is left for the mod to replace
  fs.writeFileSync(sodium, '{ broken');
  m.weakOn(i, {});
  assert.equal(fs.readFileSync(sodium, 'utf8'), '{ broken');
  // what a game version has no such keys for is not written: 1.21.11 moved them into the game's own options
  const j = instanceWith('', '1.21.11');
  fs.writeFileSync(path.join(j.dir, 'mods', 'sodium-fabric-0.8.15+mc1.21.11.jar'), 'jar');
  m.weakOn(j, {});
  assert.ok(!fs.existsSync(path.join(j.dir, 'config', 'sodium-options.json')));
  for (const f of MOD_FILES) assert.ok(f.file.startsWith('config/') && f.file.endsWith('.json') && f.mod instanceof RegExp);
});

test('old games get the values in their own words', () => {
  const i = instanceWith('', '1.8.9');
  createMaxFps({ potato: quiet }).weakOn(i, {});
  const v = values(i);
  assert.deepEqual([v.get('fancyGraphics'), v.get('renderClouds'), v.get('useVbo'), v.get('graphicsMode')], ['false', 'false', 'true', undefined]);
});

test('an instance moved to another game version gets the values in that version’s words before the start', async () => {
  const i = instanceWith('', '1.8.9');
  const m = createMaxFps({ potato: quiet });
  m.weakOn(i, {});
  await m.before({ ...i, mcVersion: '26.4.1' });
  assert.deepEqual([values(i).get('graphicsMode'), values(i).get('fancyGraphics'), values(i).get('renderClouds')], ['0', undefined, 'false']);
  m.weakOff({ ...i, mcVersion: '26.4.1' });
  assert.equal(text(i), '');
});

test('the list of packs comes back word for word, also after the game wrote it its own way and the launcher started again', async () => {
  for (const line of ['', 'resourcePacks:[]\n', 'resourcePacks:["vanilla","file/Moja.zip"]\n']) {
    const i = instanceWith(MINE + line, '26.4.1');
    await createMaxFps({ potato: quiet }).setPotato(i, true);
    // (what 26.4.1 makes of our line: names it does not know are dropped)
    writeOptionsFile(i.dir, { resourcePacks: values(i).get('resourcePacks').replace('"fabric",', '') });
    const later = createMaxFps({ potato: quiet });
    await later.before(i);
    await later.setPotato(i, false);
    assert.equal(text(i), MINE + line);
    assert.ok(!recorded(i));
  }
});

test('the pack taken off in the game’s own menu: Potato is off, with everything that came with it', async () => {
  const i = instanceWith(MINE);
  const taken = [];
  const m = createMaxFps({ potato: { put: async () => true, take: (x) => taken.push(x.id) } });
  await m.setPotato(i, true);
  assert.deepEqual(JSON.parse(values(i).get('resourcePacks')), ['vanilla', 'fabric', `file/${PACK_FILE}`]);
  assert.deepEqual(await m.before(i), {});
  writeOptionsFile(i.dir, { resourcePacks: '["vanilla","file/Moja.zip"]' });
  assert.deepEqual(await m.before(i), { potatoOff: true });
  assert.deepEqual([m.status(i).potato.on, values(i).get('ao'), values(i).get('resourcePacks'), taken], [false, 'true', '["vanilla","file/Moja.zip"]', ['x']]);
});

test('a key named in a file the game has not written yet comes with a version line – else the game drops every setting', () => {
  const i = instanceWith('lang:pl_pl\n', '1.21.11');
  fs.writeFileSync(path.join(i.dir, 'mods', 'renderscale-1.3.6.jar'), 'jar');
  const m = createMaxFps({ potato: quiet });
  m.weakOn(i, {});
  assert.deepEqual([values(i).get('version'), values(i).get('key_key.renderscale.options')], [NAMED_KEYS, 'key.keyboard.unknown']);
  m.weakOff(i);
  assert.equal(text(i), 'lang:pl_pl\n');
  // a file the game wrote has its own version: nothing to add
  const j = instanceWith('version:4671\nkey_key.renderscale.options:key.keyboard.u\n', '1.21.11');
  fs.writeFileSync(path.join(j.dir, 'mods', 'renderscale-1.3.6.jar'), 'jar');
  m.weakOn(j, {});
  assert.deepEqual([values(j).get('version'), values(j).get('key_key.renderscale.options')], ['4671', 'key.keyboard.unknown'], 'U is Hammer Client’s');
  m.weakOff(j);
  assert.equal(text(j), 'version:4671\nkey_key.renderscale.options:key.keyboard.u\n');
  // the same for any key the launcher writes („Szybkie ustawienia gry”)
  const k = instanceWith('lang:pl_pl\n');
  writeOptionsFile(k.dir, { 'key_key.jump': 'key.keyboard.b', fov: '0.1' });
  assert.match(text(k), new RegExp(`^version:${NAMED_KEYS}$`, 'm'));
  writeOptionsFile(k.dir, { 'key_key.jump': 'key.keyboard.c' });
  assert.equal(text(k).match(/^version:/gm).length, 1);
});

test('a setting that was as low before the mode: the player raises it in the game and keeps it', async () => {
  const i = instanceWith('version:4671\nentityShadows:false\nrenderDistance:12\n');
  const m = createMaxFps({ potato: quiet });
  m.weakOn(i, {});
  writeOptionsFile(i.dir, { entityShadows: 'true' });
  await m.before(i);
  assert.equal(values(i).get('entityShadows'), 'true');
  m.weakOff(i);
  assert.deepEqual([values(i).get('entityShadows'), values(i).get('renderDistance'), recorded(i)], ['true', '12', false]);
});

test('a record that is broken or from elsewhere changes nothing', () => {
  assert.equal(cleanRecord(null), null);
  const odd = cleanRecord({ weak: { added: ['ok', 7, '../x'], shaders: 'yes' }, potato: 5, files: { '../../evil.txt': { applied: { a: '1' }, values: { a: '2' } }, 'options.txt': { applied: { a: '1', b: { c: 1 }, d: '4' }, values: { a: null, b: '1' } } } });
  assert.deepEqual([odd.weak.added, odd.weak.shaders, odd.potato, Object.keys(odd.files), odd.files['options.txt'].applied], [['ok'], false, null, ['options.txt'], { a: '1' }]);
  const i = instanceWith(MINE);
  fs.mkdirSync(path.join(i.dir, '.hammer'), { recursive: true });
  fs.writeFileSync(path.join(i.dir, RECORD), '{ half a fi');
  const m = createMaxFps({ potato: quiet });
  assert.deepEqual([m.status(i).weak.on, m.weakOff(i), text(i)], [false, null, MINE]);
});

test('a launcher closed right after the record was written: the player’s settings are still the player’s', () => {
  const i = instanceWith(MINE);
  const plan = planLayer((k) => values(i).get(k) ?? null, null, { renderDistance: '4', ao: 'false' }, { fresh: true });
  fs.mkdirSync(path.join(i.dir, '.hammer'), { recursive: true });
  fs.writeFileSync(path.join(i.dir, RECORD), JSON.stringify({ mc: '1.21.1', weak: { at: 1 }, files: { 'options.txt': plan.layer } })); // … and options.txt never was
  createMaxFps({ potato: quiet }).weakOff(i);
  assert.equal(text(i), MINE);
});

/* ── through the services ── */

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const NEEDS = { renderscale: 'modmenu', moreculling: 'cloth-config', rsls: 'fabric-api' };
const version = (slug, loaders, mc) => ({ id: `${slug}-v`, project_id: `${slug}-id`, version_number: '1', version_type: 'release', loaders, game_versions: [mc] });
function launcher({ mcVersion = '1.21.1', loader = 'fabric', settings = {}, battery = false, optimized = false, client = null } = {}) {
  const events = [];
  const files = [];
  let onBattery = battery;
  let child = null;
  let clientDir = null;
  const ship = (v) => {
    clientDir ??= tmpDir('hammer-client');
    fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: v, jars: [{ file: 'x.jar', minecraft: [mcVersion], java: 17 }] }));
    fs.writeFileSync(path.join(clientDir, 'x.jar'), 'jar');
  };
  if (client) ship(client);
  const s = createServices({
    root: tmpDir(),
    clientDir,
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: mockFetch([]),
    gpuInfo: () => ({ name: 'Intel UHD Graphics', devices: ['Intel UHD Graphics'] }),
    display: () => ({ refreshHz: 60 }),
    onBattery: () => onBattery,
    prepareFn: async () => ({ versionId: mcVersion, javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async (options) => {
      files.push(fs.readFileSync(path.join(options.gamePath, 'options.txt'), 'utf8'));
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  s.settings.set({ laptopMode: battery || Boolean(settings.laptopMode), ...settings });
  s.modrinth.versions = async (slug, { loaders, gameVersions }) => [version(slug, loaders, gameVersions[0])];
  // an install that leaves a real jar and its line in the launcher's list, as content.install does
  s.content.install = async (instance, { projectId }) => {
    const slug = projectId.replace(/-id$/, '');
    // (a library comes along with the mods that need it, under a second id of its own – as Cloth Config does)
    if (NEEDS[slug] && !fs.existsSync(path.join(instance.dir, 'mods', `${NEEDS[slug]}-1.jar`))) await s.content.install(instance, { projectId: `${NEEDS[slug]}-id` });
    const jar = fabricJar({ id: slug, name: slug, version: '1', ...(slug === 'cloth-config' && { provides: ['cloth-config2'] }), depends: slug === 'iris' ? { sodium: '*' } : NEEDS[slug] === 'cloth-config' ? { 'cloth-config2': '*' } : NEEDS[slug] ? { [NEEDS[slug]]: '*' } : {} });
    fs.mkdirSync(path.join(instance.dir, 'mods'), { recursive: true });
    fs.writeFileSync(path.join(instance.dir, 'mods', `${slug}-1.jar`), jar);
    s.content.setIndexEntry(instance, 'mod', `${slug}-1.jar`, { size: jar.length, projectId, slug, title: slug, modId: slug, sha1: slug });
    return { installed: [slug], skipped: [], warnings: [] };
  };
  const instance = s.instances.create({ name: 'Hammer', mcVersion, loader, optimized });
  const play = async (during) => {
    await s.launch(instance.id);
    await during?.(child);
    child.emit('exit', 0, null);
  };
  const jars = () => fs.readdirSync(path.join(instance.dir, 'mods')).sort();
  return { s, instance, play, jars, files, toasts: () => events.filter((e) => e.channel === 'toast').map((e) => e.payload.text), setBattery: (v) => (onBattery = v), get: () => s.instances.get(instance.id) };
}

test('services: a game with Hammer Client 4.0.1 draws the world smaller by itself – no RenderScale, and the one from before rests', async () => {
  const ours = launcher({ client: '4.0.1' });
  const res = await ours.s.boost(ours.instance.id, { weak: true });
  assert.equal(res.summary.renderScale, RENDER_SCALE, 'the world is drawn in three quarters all the same');
  assert.ok(!res.summary.mods.added.some((m) => m.slug === 'renderscale'));
  assert.ok(ours.jars().includes('sodium-1.jar') && !ours.jars().some((f) => /renderscale/.test(f)), ours.jars().join());
  // an older client, and 1.8.9: as before
  for (const over of [{ client: '3.0.6' }, { client: '4.0.1', mcVersion: '1.8.9' }]) {
    const old = launcher(over);
    await old.s.boost(old.instance.id, { weak: true });
    assert.equal(old.jars().includes('renderscale-1.jar'), over.mcVersion !== '1.8.9', JSON.stringify(over));
  }
  // the mode was switched on with an older launcher: its RenderScale rests from the next start on, a RenderScale of the player's own stays
  for (const own of [false, true]) {
    const l = launcher({ client: '4.0.1' });
    await l.s.boost(l.instance.id, { weak: true });
    await l.s.content.install(l.get(), { projectId: 'renderscale-id' });
    if (!own) {
      const file = path.join(l.instance.dir, '.hammer', 'maxfps.json');
      const record = JSON.parse(fs.readFileSync(file, 'utf8'));
      record.weak.added.push('renderscale-id');
      fs.writeFileSync(file, JSON.stringify(record));
    }
    await l.play();
    assert.equal(l.jars().includes('renderscale-1.jar'), own, l.jars().join());
  }
});

test('services: the mode installs the whole set, sets everything – and one click gives it all back', async () => {
  const { s, instance, jars, get } = launcher();
  writeOptionsFile(instance.dir, { renderDistance: '14', enableVsync: 'true', fov: '0.4' });
  const was = { options: text(instance), instance: get() };
  await s.applyOptimization(instance.id, { extras: { on: ['fallingleaves', 'appleskin'] } });
  // the player has shaders on
  fs.mkdirSync(path.join(instance.dir, 'shaderpacks'), { recursive: true });
  fs.mkdirSync(path.join(instance.dir, 'config'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'config', 'iris.properties'), 'shaderPack=BSL.zip\nenableShaders=true\n');
  const before = jars();

  const res = await s.boost(instance.id, { weak: true });
  assert.deepEqual(res.done, ['weak-on']);
  const cores = os.cpus().length;
  const expected = PERFORMANCE_MODS.filter((m) => ['core', 'turbo', 'weak'].includes(m.tier) && (!m.threads || cores >= m.threads));
  const added = res.summary.mods.added.map((m) => m.slug);
  for (const slug of ['sodium', 'lithium', 'scalablelux', 'renderscale']) assert.ok(added.includes(slug), slug);
  assert.ok(added.every((slug) => expected.some((m) => m.slug === slug)) && res.summary.mods.added.every((m) => m.why.length > 10), 'every mod with its reason');
  assert.ok(!added.includes('iris'));
  const now = get();
  assert.deepEqual([now.memoryMb, now.jvmPreset, now.processPriority, now.optimized], [res.summary.memoryMb, 'recommended', 'high', true]);
  assert.deepEqual([values(instance).get('renderDistance'), values(instance).get('fov')], ['4', '0.4']);
  assert.deepEqual([res.summary.extrasOff, res.summary.shaders], [['fallingleaves'], true]);
  assert.match(fs.readFileSync(path.join(instance.dir, 'config', 'iris.properties'), 'utf8'), /enableShaders=false/);
  assert.ok(jars().includes('fallingleaves-1.jar.disabled') && jars().includes('appleskin-1.jar'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'renderscale.json'), 'utf8')).scale, RENDER_SCALE);
  const info = await s.optimizerInfo(instance.id);
  assert.deepEqual([info.boost.weak.on, info.boost.weak.graphics, info.boost.advised, info.current.graphics], [true, 'mode', true, 'low']);

  const back = await s.boost(instance.id, { weak: false });
  assert.deepEqual(back.done, ['weak-off']);
  assert.equal(text(instance), was.options);
  const after = get();
  for (const key of ['memoryMb', 'jvmPreset', 'processPriority', 'optimized']) assert.equal(after[key] ?? null, was.instance[key] ?? null, key);
  assert.match(fs.readFileSync(path.join(instance.dir, 'config', 'iris.properties'), 'utf8'), /enableShaders=true/);
  assert.deepEqual(jars().filter((f) => f.endsWith('.jar')), [...before, 'fabric-api-1.jar'].sort(), 'the very mods that were on before');
  // the mods and what came along for them – Mod Menu, Cloth Config; Fabric API stays, Hammer Client needs it
  assert.deepEqual([...back.undo.modsOff].sort(), [...added, 'cloth-config', 'modmenu'].sort());
  assert.ok(jars().includes('sodium-1.jar.disabled'), 'switched off, not deleted');

  // on again: the same files are switched on, nothing is downloaded a second time
  const again = await s.boost(instance.id, { weak: true });
  assert.equal(again.summary.mods.added.length, 0);
  assert.deepEqual(again.summary.mods.switchedOn.map((m) => m.name).sort(), [...added, 'cloth-config', 'modmenu'].sort());
  assert.ok(jars().includes('sodium-1.jar'));
  // a mod that came later and needs one of the libraries keeps it
  await s.content.install(s.instances.get(instance.id), { projectId: 'moreculling-addon-id' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'moreculling-addon-1.jar'), fabricJar({ id: 'addon', name: 'addon', version: '1', depends: { 'cloth-config2': '*' } }));
  await s.boost(instance.id, { weak: false });
  assert.deepEqual(jars().filter((f) => f.endsWith('.jar')), [...before, 'cloth-config-1.jar', 'fabric-api-1.jar', 'moreculling-addon-1.jar'].sort());
});

test('services: a mod another one needs by now stays; the usual set of an optimised instance is not the mode’s', async () => {
  const { s, instance, jars } = launcher();
  await s.boost(instance.id, { weak: true });
  await s.content.install(s.instances.get(instance.id), { projectId: 'iris-id' });
  const back = await s.boost(instance.id, { weak: false });
  assert.ok(jars().includes('sodium-1.jar') && jars().includes('iris-1.jar'), 'Iris came later and cannot start without Sodium');
  assert.ok(!back.undo.modsOff.includes('sodium') && back.undo.modsOff.includes('lithium'));

  const tuned = launcher({ optimized: true });
  await tuned.s.boost(tuned.instance.id, { weak: true });
  await tuned.s.boost(tuned.instance.id, { weak: false });
  assert.ok(tuned.jars().includes('sodium-1.jar') && tuned.jars().includes('lithium-1.jar'), 'the launcher keeps those in such an instance anyway');
  assert.ok(tuned.jars().includes('scalablelux-1.jar.disabled') && tuned.jars().includes('renderscale-1.jar.disabled'));
  assert.equal(tuned.get().optimized, true);
});

test('services: „Zoptymalizuj wszystko” after the mode switches the usual mods on again', async () => {
  const { s, instance, jars } = launcher();
  await s.boost(instance.id, { weak: true });
  await s.boost(instance.id, { weak: false });
  const res = await s.applyOptimization(instance.id, { mods: true, optionsPreset: 'fps' });
  assert.ok(jars().includes('sodium-1.jar') && !jars().includes('sodium-1.jar.disabled'));
  assert.ok(jars().includes('moreculling-1.jar') && jars().includes('cloth-config-1.jar'), 'with the library one of them needs');
  assert.ok(jars().includes('renderscale-1.jar.disabled') && jars().includes('modmenu-1.jar.disabled'), 'what only the mode has stays off');
  assert.ok(res.summary.mods.added.some((m) => m.slug === 'sodium'), 'and the report says so');
});

test('services: no internet – the settings go on all the same, and the player hears about the mods', async () => {
  const { s, instance } = launcher();
  s.modrinth.versions = async () => {
    throw new Error('offline');
  };
  const res = await s.boost(instance.id, { weak: true });
  assert.deepEqual([values(instance).get('renderDistance'), res.summary.mods.added.length, res.warnings.length], ['4', 0, 1]);
  await s.boost(instance.id, { weak: false });
  assert.equal(values(instance).get('renderDistance'), undefined);
});

test('services: vanilla gets the settings without a word about mods; a running game is never touched', async () => {
  const { s, instance, play } = launcher({ loader: 'vanilla' });
  const res = await s.boost(instance.id, { weak: true });
  assert.deepEqual([res.summary.mods, res.warnings, values(instance).get('maxFps')], [null, [], '260']);
  await play(async () => {
    await assert.rejects(s.boost(instance.id, { weak: false }), /Najpierw zamknij grę/);
    await assert.rejects(s.boost(instance.id, { potato: true }), /Najpierw zamknij grę/);
  });
  assert.equal(s.optimizer && (await s.boost(instance.id, {})).done.length, 0, 'nothing asked – nothing done');
});

test('services with „Tryb laptopa”: battery values lie on top, and neither record takes the other’s values for the player’s', async () => {
  const { s, instance, play, files, setBattery } = launcher({ battery: true, settings: { laptopMode: true, laptopLevel: 'light' } });
  writeOptionsFile(instance.dir, { renderDistance: '14', maxFps: '144', simulationDistance: '10', particles: '0', entityShadows: 'true', enableVsync: 'false' });
  const mine = text(instance);
  // battery first, then the mode, then the mode off – with a game after each
  await play();
  assert.match(files.at(-1), /renderDistance:8\n[\s\S]*maxFps:60\n|maxFps:60\n[\s\S]*renderDistance:8\n/);
  await s.boost(instance.id, { weak: true });
  await play();
  assert.equal(optionValues(files.at(-1)).get('renderDistance'), '4');
  assert.equal(optionValues(files.at(-1)).get('maxFps'), '60', 'on battery the battery’s frame limit still counts');
  setBattery(false);
  await play();
  assert.equal(optionValues(files.at(-1)).get('maxFps'), '260', 'on mains every frame there is');
  assert.equal(optionValues(files.at(-1)).get('entityShadows'), 'false');
  setBattery(true);
  await play();
  await s.boost(instance.id, { weak: false });
  assert.equal(text(instance), mine, 'the player’s own – not the mode’s 260 and not the battery’s 60');
  await play();
  assert.equal(optionValues(files.at(-1)).get('renderDistance'), '8');
  setBattery(false);
  await play();
  for (const [key, value] of optionValues(mine)) assert.equal(optionValues(files.at(-1)).get(key), value, key);
});

test('services: a first start with the mode or Potato on – nobody’s graphics are taken for the player’s own', async () => {
  // the mode: the picture is the mode's; after it goes the next start picks the preset, as for any new instance
  const a = launcher();
  await a.s.boost(a.instance.id, { weak: true });
  await a.play();
  assert.deepEqual([a.get().graphicsAuto, optionValues(a.files.at(-1)).get('renderDistance')], [undefined, '4']);
  await a.s.boost(a.instance.id, { weak: false });
  await a.play();
  assert.equal(a.get().graphicsAuto, 'fps', 'advised for this computer');
  assert.equal(optionValues(a.files.at(-1)).get('renderDistance'), '8');
  // Potato: the preset goes under it at the first start
  const b = launcher();
  const res = await b.s.boost(b.instance.id, { potato: true });
  assert.deepEqual([res.done, res.potatoLater], [['potato-on'], true], 'the game is not downloaded yet');
  await b.play();
  assert.deepEqual([b.get().graphicsAuto, optionValues(b.files.at(-1)).get('enableVsync'), optionValues(b.files.at(-1)).get('mipmapLevels')], ['fps', 'false', '0']);
  await b.s.boost(b.instance.id, { potato: false });
  assert.equal(values(b.instance).get('mipmapLevels'), OPTION_PRESETS.fps.values.mipmapLevels);
});

test('Hammer Client hears about the mode: the light side of everything and „Tryb turbo” – and nothing without it', () => {
  assert.equal(launcherFile({ turbo: true }).turbo, true);
  for (const turbo of [false, undefined, 'true']) assert.ok(!('turbo' in launcherFile({ turbo })));
});

test('„Ulepszenia gry” the mode puts to rest are the ones that cost frames', () => {
  const heavy = GAME_EXTRAS.filter((m) => m.heavy).map((m) => m.slug);
  assert.ok(heavy.includes('distanthorizons') && heavy.includes('lambdynamiclights') && !heavy.includes('modmenu') && !heavy.includes('appleskin'));
});

test('services: the instance moved to another game version keeps the mode – its new mods go with it', async () => {
  const { s, instance, play, jars } = launcher();
  const only = new Set(['sodium']); // at first Modrinth has just one of them
  const all = s.modrinth.versions;
  s.modrinth.versions = async (slug, q) => (only.has(slug) || q.gameVersions[0] !== '1.21.1' ? all(slug, q) : []);
  await s.boost(instance.id, { weak: true });
  assert.deepEqual(jars(), ['sodium-1.jar']);
  s.instances.update(instance.id, { mcVersion: '1.21.11' });
  s.instances.patchInternal(instance.id, { contentFrom: null }); // (matching the old mods is versionmove's own test)
  await play();
  assert.ok(jars().includes('lithium-1.jar') && jars().includes('renderscale-1.jar'));
  assert.equal(s.instances.get(instance.id).optimizedFor, '1.21.11|fabric');
  const back = await s.boost(instance.id, { weak: false });
  assert.ok(back.undo.modsOff.includes('lithium') && back.undo.modsOff.includes('sodium'));
  assert.deepEqual(jars().filter((f) => f.endsWith('.jar') && f !== 'fabric-api-1.jar'), []);
});

test('the pack cannot be made this moment: Potato is off again, nothing half done; a start goes on without it', async () => {
  const i = instanceWith(MINE);
  let broken = true;
  const m = createMaxFps({ potato: { put: async () => (broken ? Promise.reject(Object.assign(new Error('x'), { code: 'ENOSPC' })) : true), take: () => {} } });
  await assert.rejects(m.setPotato(i, true), /^Error: Nie udało się zrobić paczki Potato: /);
  assert.deepEqual([m.status(i).potato.on, text(i)], [false, MINE]);
  broken = false;
  await m.setPotato(i, true);
  broken = true;
  await assert.rejects(m.before(i));
  writeOptionsFile(i.dir, { resourcePacks: '["vanilla"]' }); // the game drops a pack whose file is missing
  broken = false;
  assert.deepEqual(await m.before(i), {}, 'that was not the player');
  assert.ok(m.status(i).potato.on && values(i).get('resourcePacks').includes(PACK_FILE));
});
