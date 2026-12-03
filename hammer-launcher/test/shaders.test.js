'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createModrinth } = require('../src/main/modrinth');
const { createContent } = require('../src/main/content');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { createServices } = require('../src/main/services');
const { createShaders, suggest, supportOf, cardName, mergeProperties, parseProperties, escapeProperty, readIrisConfig, writeIrisConfig, SHADER_PACKS, SHADER_TIERS } = require('../src/main/shaders');
const { tmpDir, fabricJar, mrVersion } = require('./helpers');

const GB = 1024 ** 3;

/* ── a small Modrinth: Iris (requires Sodium), Sodium and the five packs – Solas has no build for 1.21.1 ── */

const PROJECTS = {
  iris: { id: 'YL57xq9U', slug: 'iris', title: 'Iris Shaders' },
  sodium: { id: 'AANobbMI', slug: 'sodium', title: 'Sodium' },
  'makeup-ultra-fast-shaders': { id: 'izsIPI7a', slug: 'makeup-ultra-fast-shaders', title: 'MakeUp - Ultra Fast' },
  'complementary-reimagined': { id: 'HVnmMxH1', slug: 'complementary-reimagined', title: 'Complementary Shaders - Reimagined' },
  'bsl-shaders': { id: 'Q1vvjJYV', slug: 'bsl-shaders', title: 'BSL Shaders' },
  'photon-shader': { id: 'lLqFfGNs', slug: 'photon-shader', title: 'Photon Shader' },
  'solas-shader': { id: 'EpQFjzrQ', slug: 'solas-shader', title: 'Solas Shader' },
};
const FILES = {
  'iris-fabric-1.8.1-mc1.21.1.jar': fabricJar({ id: 'iris', name: 'Iris', version: '1.8.1' }),
  'sodium-fabric-0.6.13-mc1.21.1.jar': fabricJar({ id: 'sodium', name: 'Sodium', version: '0.6.13' }),
  'MakeUp-UltraFast-9.4c.zip': Buffer.from('PK makeup'),
  'ComplementaryReimagined_r5.5.1.zip': Buffer.from('PK complementary r5.5.1'),
  'ComplementaryReimagined_r5.4.zip': Buffer.from('PK complementary r5.4'),
  'BSL_v10.0.zip': Buffer.from('PK bsl'),
  'photon_v1.2a.zip': Buffer.from('PK photon'),
  'Solas_v3.4.zip': Buffer.from('PK solas'),
};
const MODS = ['fabric', 'quilt', 'neoforge'];
const PACKS = ['iris', 'optifine'];
const v = (slug, id, number, file, more = {}) => mrVersion({ id, projectId: PROJECTS[slug].id, number, file: { name: file, body: FILES[file] }, ...more });
const VERSIONS = {
  iris: [v('iris', 'iris181', '1.8.1+1.21.1', 'iris-fabric-1.8.1-mc1.21.1.jar', { loaders: MODS, deps: [{ project_id: PROJECTS.sodium.id, dependency_type: 'required' }] })],
  sodium: [v('sodium', 'sod0613', 'mc1.21.1-0.6.13', 'sodium-fabric-0.6.13-mc1.21.1.jar', { loaders: MODS })],
  'makeup-ultra-fast-shaders': [v('makeup-ultra-fast-shaders', 'mk94c', '9.4c', 'MakeUp-UltraFast-9.4c.zip', { loaders: PACKS, mc: ['1.21.1', '1.21.4'] })],
  'complementary-reimagined': [v('complementary-reimagined', 'cr551', 'r5.5.1', 'ComplementaryReimagined_r5.5.1.zip', { loaders: PACKS }), v('complementary-reimagined', 'cr54', 'r5.4', 'ComplementaryReimagined_r5.4.zip', { loaders: PACKS })],
  'bsl-shaders': [v('bsl-shaders', 'bsl10', 'v10.0', 'BSL_v10.0.zip', { loaders: PACKS })],
  'photon-shader': [v('photon-shader', 'ph12a', 'v1.2a', 'photon_v1.2a.zip', { loaders: PACKS })],
  'solas-shader': [v('solas-shader', 'sol34', 'v3.4', 'Solas_v3.4.zip', { loaders: PACKS, mc: ['1.20.4'] })],
};
const slugOf = (key) => Object.keys(PROJECTS).find((s) => s === key || PROJECTS[s].id === key);

/** fetch for api.modrinth.com and its CDN; `files` replaces what the CDN sends (a damaged download). */
function fakeModrinth({ files = {}, offline = false } = {}) {
  const fn = async (url) => {
    const u = new URL(url);
    fn.calls.push(`${u.hostname}${decodeURIComponent(u.pathname)}`);
    if (offline) throw new TypeError('fetch failed');
    if (u.hostname === 'cdn.modrinth.com') {
      const body = files[path.basename(u.pathname)] ?? FILES[path.basename(u.pathname)];
      return body ? new Response(body, { status: 200, headers: { 'content-length': String(body.length) } }) : new Response('nope', { status: 404 });
    }
    const json = (x) => (x == null ? new Response('nope', { status: 404 }) : new Response(JSON.stringify(x), { status: 200 }));
    const p = decodeURIComponent(u.pathname.replace(/^\/v2/, ''));
    let m = /^\/project\/([^/]+)\/version$/.exec(p);
    if (m) {
      // The real API filters by loaders and game versions; so does this one.
      const loaders = JSON.parse(u.searchParams.get('loaders') ?? '[]');
      const games = JSON.parse(u.searchParams.get('game_versions') ?? '[]');
      return json((VERSIONS[slugOf(m[1])] ?? []).filter((x) => (!loaders.length || x.loaders.some((l) => loaders.includes(l))) && (!games.length || x.game_versions.some((g) => games.includes(g)))));
    }
    if ((m = /^\/project\/([^/]+)$/.exec(p))) return json(PROJECTS[slugOf(m[1])]);
    if ((m = /^\/version\/([^/]+)$/.exec(p))) return json(Object.values(VERSIONS).flat().find((x) => x.id === m[1]));
    if (p === '/version_files') return json({});
    if (p === '/projects') return json([]);
    return json(null);
  };
  fn.calls = [];
  return fn;
}

function setup(opts) {
  const fetchFn = fakeModrinth(opts);
  const instances = createInstances(createPaths(tmpDir('shaders')));
  const modrinth = createModrinth({ fetchFn, sleep: async () => {} });
  const content = createContent({ modrinth, fetchFn });
  const shaders = createShaders({ modrinth, content });
  const instance = instances.create({ name: 'Shadery', mcVersion: '1.21.1', loader: 'fabric' });
  return { shaders, content, instances, instance, fetchFn };
}

const irisFile = (instance) => path.join(instance.dir, 'config', 'iris.properties');
const files = (instance, sub) => (fs.existsSync(path.join(instance.dir, sub)) ? fs.readdirSync(path.join(instance.dir, sub)) : []);
const RTX = { gpu: 'NVIDIA GeForce RTX 3060', gpus: ['NVIDIA GeForce RTX 3060'], totalMem: 16 * GB, cpuCores: 8, platform: 'win32' };

/* ── which pack for which computer ── */

test('suggest: integrated, weak, unknown and software graphics get the light pack', () => {
  const pc = (gpu, more = {}) => suggest({ gpu, totalMem: 16 * GB, cpuCores: 8, platform: 'win32', ...more });
  for (const gpu of ['Intel(R) UHD Graphics 620', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) RX Vega 11 Graphics', 'Intel(R) Arc(TM) Graphics']) {
    const s = pc(gpu);
    assert.deepEqual([s.tier, s.pack, s.kind], ['light', 'makeup-ultra-fast-shaders', 'integrated'], gpu);
    assert.match(s.why, /Zintegrowana karta/);
  }
  for (const gpu of ['NVIDIA GeForce MX150', 'NVIDIA GeForce MX450', 'NVIDIA GeForce GT 1030', 'NVIDIA GeForce GTX 750 Ti', 'AMD Radeon R7 200 Series', 'AMD Radeon RX 550']) {
    const s = pc(gpu);
    assert.equal(s.tier, 'light', gpu);
    assert.match(s.why, /słabszych kart/, gpu);
  }
  assert.deepEqual([pc(null).tier, pc(null).card, pc(null).kind], ['light', null, 'unknown']);
  assert.match(pc(null).why, /Nie rozpoznałem/);
  assert.deepEqual([pc('Google SwiftShader').tier, pc('Google SwiftShader').kind], ['light', 'software']);
  assert.match(pc('llvmpipe (LLVM 15.0.7, 256 bits)').why, /na samym procesorze/);
  // A plain Apple M chip is integrated graphics; the Max is a strong one – but never gets the heavy weight.
  const m1 = suggest({ gpu: 'Apple M1', totalMem: 8 * GB, cpuCores: 8, platform: 'darwin' });
  assert.deepEqual([m1.tier, m1.apple, m1.kind], ['light', true, 'integrated']);
});

test('suggest: dedicated cards get the medium pack, only strong desktop ones with enough memory the heavy one', () => {
  const pc = (gpu, more = {}) => suggest({ gpu, totalMem: 16 * GB, cpuCores: 8, platform: 'win32', ...more });
  for (const gpu of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce GTX 1660 SUPER', 'NVIDIA GeForce RTX 4060 Ti', 'AMD Radeon RX 6600', 'Intel(R) Arc(TM) A750 Graphics']) {
    assert.deepEqual([pc(gpu).tier, pc(gpu).pack], ['medium', 'complementary-reimagined'], gpu);
  }
  for (const gpu of ['NVIDIA GeForce RTX 4070 SUPER', 'NVIDIA GeForce RTX 3080', 'NVIDIA GeForce RTX 5090', 'AMD Radeon RX 7900 XTX', 'AMD Radeon RX 6800 XT', 'AMD Radeon RX 9070 XT']) {
    assert.deepEqual([pc(gpu).tier, pc(gpu).pack], ['heavy', 'photon-shader'], gpu);
  }
  // A strong card, but the rest of the computer is not – one step down; at most 6 GB of memory – the lightest.
  assert.equal(pc('NVIDIA GeForce RTX 4080', { totalMem: 8 * GB }).tier, 'medium');
  assert.equal(pc('NVIDIA GeForce RTX 4080', { cpuCores: 4 }).tier, 'medium');
  assert.match(pc('NVIDIA GeForce RTX 4080', { cpuCores: 4 }).why, /reszta komputera/);
  const low = pc('NVIDIA GeForce RTX 4080', { totalMem: 5.8 * GB });
  assert.equal(low.tier, 'light');
  assert.match(low.why, /^Masz 6 GB pamięci RAM/);
  // A laptop: the strong card in it runs the game (not the integrated one that runs the launcher) – one step down.
  const laptop = suggest({ gpu: 'Intel(R) UHD Graphics 630', gpus: ['Intel(R) UHD Graphics 630', 'NVIDIA GeForce RTX 3070 Laptop GPU'], totalMem: 32 * GB, cpuCores: 16, platform: 'win32' });
  assert.deepEqual([laptop.tier, laptop.card, laptop.kind], ['medium', 'NVIDIA GeForce RTX 3070 Laptop GPU', 'highend']);
  assert.match(laptop.why, /laptopie/);
  const max = suggest({ gpu: 'Apple M2 Max', totalMem: 32 * GB, cpuCores: 12, platform: 'darwin' });
  assert.deepEqual([max.tier, max.apple], ['medium', true]);
  assert.match(max.why, /Apple/);
  // The name the card shows: without the ANGLE wrapper and the trade marks.
  assert.equal(pc('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)').card, 'NVIDIA GeForce RTX 3060');
  assert.equal(cardName('Intel(R) UHD Graphics 620'), 'Intel UHD Graphics 620');
  assert.equal(cardName(''), null);
  // Every weight proposes a pack of that weight.
  for (const tier of Object.keys(SHADER_TIERS)) assert.equal(SHADER_PACKS.find((p) => p.slug === suggest(tier === 'light' ? {} : tier === 'medium' ? RTX : { ...RTX, gpu: 'NVIDIA GeForce RTX 4090', gpus: [] }).pack).tier, tier);
});

/* ── config/iris.properties ── */

test('iris.properties: the two keys change, every other line stays – comments, order, duplicates, line endings', () => {
  const before = '#This file stores configuration options for Iris, such as the currently active shaderpack\r\n#Tue Dec 02 21:14:03 CET 2026\r\ncolorSpace=SRGB\r\nshaderPack=Sildurs.zip\r\nmaxShadowRenderDistance=32\r\nenableShaders=false\r\n\r\nshaderPack=older.zip\r\ndisableUpdateMessage=true\r\n';
  const after = mergeProperties(before, { shaderPack: 'ComplementaryReimagined_r5.5.1.zip', enableShaders: 'true' });
  assert.equal(after, '#This file stores configuration options for Iris, such as the currently active shaderpack\r\n#Tue Dec 02 21:14:03 CET 2026\r\ncolorSpace=SRGB\r\nshaderPack=ComplementaryReimagined_r5.5.1.zip\r\nmaxShadowRenderDistance=32\r\nenableShaders=true\r\n\r\ndisableUpdateMessage=true\r\n');
  assert.deepEqual(parseProperties(after), { colorSpace: 'SRGB', shaderPack: 'ComplementaryReimagined_r5.5.1.zip', maxShadowRenderDistance: '32', enableShaders: 'true', disableUpdateMessage: 'true' });
  // Missing keys go at the end; a file without CR keeps plain newlines; an empty one gets just the keys.
  assert.equal(mergeProperties('colorSpace=SRGB\n', { shaderPack: 'a.zip', enableShaders: 'true' }), 'colorSpace=SRGB\nshaderPack=a.zip\nenableShaders=true\n');
  assert.equal(mergeProperties('', { enableShaders: 'false' }), 'enableShaders=false\n');
  // Java's other spellings are read too: "key: value", "key value", a value going on in the next line.
  assert.deepEqual(parseProperties('a: 1\nb 2\n  ! comment\nshaderPack = My \\\n    Pack.zip\n'), { a: '1', b: '2', shaderPack: 'My Pack.zip' });
  assert.equal(mergeProperties('shaderPack = My \\\n    Pack.zip\nx=1\n', { shaderPack: 'B.zip' }), 'shaderPack=B.zip\nx=1\n');
});

test('iris.properties: names with spaces, signs and Polish letters are written the way Iris reads them', () => {
  const name = 'Pakiet #1: zielony = ładny – v2!.zip';
  const line = escapeProperty(name);
  assert.equal(line, 'Pakiet \\#1\\: zielony \\= \\u0142adny \\u2013 v2\\!.zip');
  assert.ok(/^[\x20-\x7e]*$/.test(line), 'ASCII only – the file is ISO-8859-1');
  assert.deepEqual(parseProperties(mergeProperties('', { shaderPack: name })), { shaderPack: name });
  assert.equal(escapeProperty(' leading'), '\\ leading', 'a leading space would be eaten');
  assert.equal(escapeProperty('a\\b'), 'a\\\\b');

  const dir = tmpDir('iris');
  assert.equal(readIrisConfig(dir), null, 'nothing written yet');
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(path.join(dir, 'config', 'iris.properties'), '#Iris\nshaderPack=Old.zip\ncolorSpace=SRGB\n', 'latin1');
  writeIrisConfig(dir, { shaderPack: name, enableShaders: 'true' });
  assert.equal(fs.readFileSync(path.join(dir, 'config', 'iris.properties'), 'latin1'), `#Iris\nshaderPack=${line}\ncolorSpace=SRGB\nenableShaders=true\n`);
  assert.deepEqual(readIrisConfig(dir), { shaderPack: name, colorSpace: 'SRGB', enableShaders: 'true' });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'config')), ['iris.properties'], 'no temp file left');
});

/* ── loaders Iris does not run on ── */

test('only Fabric, Quilt and NeoForge: other loaders and game versions without Iris get an explanation', async () => {
  assert.deepEqual(['fabric', 'quilt', 'neoforge', 'forge', 'vanilla'].map((loader) => supportOf({ loader }).ok), [true, true, true, false, false]);
  const { shaders, instances, fetchFn } = setup();
  const vanilla = instances.create({ name: 'V', mcVersion: '1.21.1', loader: 'vanilla' });
  const forge = instances.create({ name: 'F', mcVersion: '1.20.1', loader: 'forge' });
  const a = await shaders.info(vanilla, RTX);
  assert.deepEqual([a.supported, a.reason, a.packs, a.suggestion.pack], [false, 'loader', [], 'complementary-reimagined']);
  assert.match(a.note, /Fabric, Quilt albo NeoForge/);
  const b = await shaders.info(forge, RTX);
  assert.deepEqual([b.supported, b.reason], [false, 'loader']);
  assert.match(b.note, /Iris nie działa z Forge.*Oculus/);
  assert.equal(fetchFn.calls.length, 0, 'Modrinth is not even asked');
  await assert.rejects(shaders.apply(vanilla, { slug: 'complementary-reimagined', system: RTX }), /Fabric, Quilt albo NeoForge/);
  await assert.rejects(shaders.apply(forge, { slug: 'complementary-reimagined', system: RTX }), /Oculus/);
  for (const i of [vanilla, forge]) {
    assert.deepEqual([files(i, 'mods'), files(i, 'shaderpacks'), fs.existsSync(irisFile(i))], [[], [], false], 'nothing written');
  }
  // A loader Iris supports, but a game version it has no build for.
  const old = instances.create({ name: 'O', mcVersion: '1.8.9', loader: 'fabric' });
  const c = await shaders.info(old, RTX);
  assert.deepEqual([c.supported, c.reason], [false, 'version']);
  assert.match(c.note, /Iris nie ma jeszcze wersji dla Minecrafta 1\.8\.9 z loaderem Fabric/);
  await assert.rejects(shaders.apply(old, { slug: 'complementary-reimagined', system: RTX }), /Minecrafta 1\.8\.9/);
  // NeoForge and Quilt are fine.
  const neo = instances.create({ name: 'N', mcVersion: '1.21.1', loader: 'neoforge' });
  assert.equal((await shaders.info(neo, RTX)).supported, true);
  // Modrinth cannot be reached: said so, not "not supported".
  const offline = setup({ offline: true });
  await assert.rejects(offline.shaders.info(offline.instance, RTX), /Brak połączenia z Modrinth/);
});

/* ── one click ── */

test('info: the suggestion, every pack with its build for this game version, Iris not there yet', async () => {
  const { shaders, instance } = setup();
  const info = await shaders.info(instance, RTX);
  assert.deepEqual([info.supported, info.iris, info.current], [true, { installed: false, version: '1.8.1+1.21.1' }, null]);
  assert.deepEqual([info.suggestion.tier, info.suggestion.pack, info.suggestion.card], ['medium', 'complementary-reimagined', 'NVIDIA GeForce RTX 3060']);
  assert.deepEqual(info.tiers.map((t) => t.key), ['light', 'medium', 'heavy']);
  assert.deepEqual(info.packs.map((p) => [p.slug, p.tier, p.available, p.version, p.installed, p.blocked]), [
    ['makeup-ultra-fast-shaders', 'light', true, '9.4c', false, null],
    ['complementary-reimagined', 'medium', true, 'r5.5.1', false, null],
    ['bsl-shaders', 'medium', true, 'v10.0', false, null],
    ['photon-shader', 'heavy', true, 'v1.2a', false, null],
    ['solas-shader', 'heavy', false, null, false, null],
  ]);
});

test('apply: Iris with Sodium, the newest build of the pack in shaderpacks/ (checksum checked), iris.properties on', async () => {
  const { shaders, content, instance, fetchFn } = setup();
  fs.mkdirSync(path.dirname(irisFile(instance)), { recursive: true });
  fs.writeFileSync(irisFile(instance), '#Iris\ncolorSpace=SRGB\nmaxShadowRenderDistance=24\nenableShaders=false\n');
  const progress = [];
  const res = await shaders.apply(instance, { slug: 'complementary-reimagined', system: RTX, onProgress: (p) => progress.push(p) });
  assert.deepEqual(res.pack, { slug: 'complementary-reimagined', name: 'Complementary Reimagined', file: 'ComplementaryReimagined_r5.5.1.zip', version: 'r5.5.1' });
  assert.deepEqual(res.installed.sort(), ['Iris Shaders', 'Sodium']);
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'mods')).sort(), ['iris-fabric-1.8.1-mc1.21.1.jar', 'sodium-fabric-0.6.13-mc1.21.1.jar']);
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'shaderpacks')), ['ComplementaryReimagined_r5.5.1.zip']);
  assert.deepEqual(fs.readFileSync(path.join(instance.dir, 'shaderpacks', 'ComplementaryReimagined_r5.5.1.zip')), FILES['ComplementaryReimagined_r5.5.1.zip']);
  assert.ok(fetchFn.calls.some((c) => c.includes('/project/complementary-reimagined/version')), 'the pack was asked for');
  assert.equal(fs.readFileSync(irisFile(instance), 'latin1'), '#Iris\ncolorSpace=SRGB\nmaxShadowRenderDistance=24\nenableShaders=true\nshaderPack=ComplementaryReimagined_r5.5.1.zip\n', 'the player\'s own settings stay');
  assert.ok(progress.some((p) => p.label === 'Pobieranie: Complementary Reimagined' && p.done === 1));
  assert.ok(progress.some((p) => /^Instalacja: Iris/.test(p.label)));
  // The launcher's lists know it: the pack is a Modrinth shader, the card shows it as set.
  assert.deepEqual(content.list(instance, 'shader').map((x) => [x.file, x.slug, x.enabled]), [['ComplementaryReimagined_r5.5.1.zip', 'complementary-reimagined', true]]);
  assert.deepEqual(shaders.current(instance), { file: 'ComplementaryReimagined_r5.5.1.zip', title: 'Complementary Reimagined', slug: 'complementary-reimagined', enabled: true, present: true, removable: true });
  const info = await shaders.info(instance, RTX);
  assert.equal(info.iris.installed, true);
  assert.equal(info.packs.find((p) => p.slug === 'complementary-reimagined').installed, true);

  // The same pack again: nothing downloaded, only switched back on.
  writeIrisConfig(instance.dir, { enableShaders: 'false' });
  const downloads = fetchFn.calls.filter((c) => c.startsWith('cdn.')).length;
  const again = await shaders.apply(instance, { slug: 'complementary-reimagined', system: RTX });
  assert.deepEqual([again.installed, fetchFn.calls.filter((c) => c.startsWith('cdn.')).length], [[], downloads]);
  assert.equal(readIrisConfig(instance.dir).enableShaders, 'true');

  // Another pack: it goes next to the first one and Iris switches to it.
  const bsl = await shaders.apply(instance, { slug: 'bsl-shaders', system: RTX });
  assert.equal(bsl.pack.file, 'BSL_v10.0.zip');
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'shaderpacks')).sort(), ['BSL_v10.0.zip', 'ComplementaryReimagined_r5.5.1.zip']);
  assert.equal(readIrisConfig(instance.dir).shaderPack, 'BSL_v10.0.zip');
});

test('apply: a damaged download, a pack without a build and an unknown pack change nothing', async () => {
  const { shaders, instance } = setup({ files: { 'ComplementaryReimagined_r5.5.1.zip': Buffer.from('PK something else') } });
  await assert.rejects(shaders.apply(instance, { slug: 'complementary-reimagined', system: RTX }), /zła suma kontrolna/);
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'shaderpacks')), [], 'no damaged file left');
  assert.equal(readIrisConfig(instance.dir), null, 'Iris is not pointed at a pack that is not there');
  // Solas has no build for 1.21.1: said before anything is installed.
  const fresh = setup();
  await assert.rejects(fresh.shaders.apply(fresh.instance, { slug: 'solas-shader', system: RTX }), /^Error: Solas nie ma jeszcze wersji dla Minecrafta 1\.21\.1 – wybierz inną paczkę\.$/);
  assert.deepEqual([files(fresh.instance, 'mods'), files(fresh.instance, 'shaderpacks')], [[], []]);
  await assert.rejects(fresh.shaders.apply(fresh.instance, { slug: 'seus-ptgi', system: RTX }), /Nieznana paczka shaderów/);
  // Photon says it does not work on Apple graphics: not offered there, and refused.
  const mac = { gpu: 'Apple M2 Max', totalMem: 32 * GB, cpuCores: 12, platform: 'darwin' };
  const info = await fresh.shaders.info(fresh.instance, mac);
  assert.equal(info.packs.find((p) => p.slug === 'photon-shader').blocked, 'Nie działa na kartach Apple');
  assert.equal(info.packs.find((p) => p.slug === 'solas-shader').blocked, null);
  await assert.rejects(fresh.shaders.apply(fresh.instance, { slug: 'photon-shader', system: mac }), /Photon nie działa na kartach graficznych Apple/);
});

test('switching shaders off and on, and removing the pack', async () => {
  const { shaders, content, instance } = setup();
  assert.equal(shaders.setEnabled(instance, false), null, 'nothing to switch off');
  assert.ok(!fs.existsSync(irisFile(instance)), 'and no file written for it');
  assert.throws(() => shaders.setEnabled(instance, true), /Najpierw wybierz paczkę shaderów/);
  await shaders.apply(instance, { slug: 'makeup-ultra-fast-shaders', system: {} });
  fs.writeFileSync(path.join(content.folder(instance, 'shader'), 'MakeUp-UltraFast-9.4c.zip.txt'), 'SHADOWS=false\n'); // the pack's own settings, kept by Iris

  const off = shaders.setEnabled(instance, false);
  assert.deepEqual([off.enabled, off.file], [false, 'MakeUp-UltraFast-9.4c.zip']);
  assert.deepEqual(readIrisConfig(instance.dir), { shaderPack: 'MakeUp-UltraFast-9.4c.zip', enableShaders: 'false' }, 'the pack stays chosen');
  assert.equal(shaders.setEnabled(instance, true).enabled, true);

  assert.deepEqual(shaders.remove(instance), { title: 'MakeUp – Ultra Fast', file: 'MakeUp-UltraFast-9.4c.zip' });
  assert.deepEqual(fs.readdirSync(content.folder(instance, 'shader')), []);
  assert.deepEqual(readIrisConfig(instance.dir), { shaderPack: '', enableShaders: 'false' });
  assert.equal(shaders.current(instance), null);
  assert.ok(fs.existsSync(path.join(instance.dir, 'mods', 'iris-fabric-1.8.1-mc1.21.1.jar')), 'Iris stays');
  assert.throws(() => shaders.remove(instance), /W tej instancji nie ma ustawionej paczki shaderów/);

  // A pack the player chose in the game from a folder the launcher does not list: switched off, never deleted.
  writeIrisConfig(instance.dir, { shaderPack: 'Sildurs Vibrant.zip', enableShaders: 'true' });
  assert.deepEqual(shaders.current(instance), { file: 'Sildurs Vibrant.zip', title: 'Sildurs Vibrant.zip', slug: null, enabled: true, present: false, removable: false });
  assert.throws(() => shaders.remove(instance), /Paczki „Sildurs Vibrant\.zip” launcher nie usunie/);
  assert.equal(shaders.setEnabled(instance, false).enabled, false);
  // Iris's own "(internal)" pack is not a file at all.
  writeIrisConfig(instance.dir, { shaderPack: '(internal)' });
  assert.equal(shaders.current(instance), null);
});

test('services: shaders wait for the game to close and report their progress', async () => {
  const events = [];
  const services = createServices({ root: tmpDir(), config: {}, accounts: {}, fetchFn: fakeModrinth(), gpuInfo: () => 'NVIDIA GeForce RTX 3060', emit: (channel, payload) => events.push({ channel, ...payload }) });
  const instance = services.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  const info = await services.shaders.info(instance.id);
  assert.deepEqual([info.supported, info.suggestion.card], [true, 'NVIDIA GeForce RTX 3060']);
  services.games.running.set(instance.id, { process: { kill() {} }, startedAt: Date.now(), logs: [] });
  await assert.rejects(services.shaders.apply(instance.id, { slug: 'bsl-shaders' }), /Najpierw zamknij grę – Iris czyta ustawienia shaderów przy starcie gry/);
  await assert.rejects(services.shaders.setEnabled(instance.id, false), /Najpierw zamknij grę/);
  services.games.running.delete(instance.id);
  const res = await services.shaders.apply(instance.id, { slug: 'bsl-shaders' });
  assert.equal(res.pack.file, 'BSL_v10.0.zip');
  assert.ok(events.some((e) => e.channel === 'task:progress' && e.instanceId === instance.id && e.label === 'Pobieranie: BSL Shaders'));
  assert.equal((await services.shaders.setEnabled(instance.id, false)).enabled, false);
  assert.deepEqual(await services.shaders.remove(instance.id), { title: 'BSL Shaders', file: 'BSL_v10.0.zip' });
});
