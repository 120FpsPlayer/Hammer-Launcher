'use strict';

/* Optymalizacja 2: the mods added on 22 December are offered only where their whole set was really started
   (LIVE_STARTS), „Ulepszenia gry” are switches of their own that „Zoptymalizuj wszystko” never touches, and the page
   gets the state of the instance, the mod check and the warnings before a start. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createOptimizer, PERFORMANCE_MODS, LIVE_STARTS, startedLive, gameEra } = require('../src/main/optimizer');
const { GAME_EXTRAS, EXTRA_GROUPS, COMPANIONS } = require('../src/main/extras');
const { jvmArgs, effectivePreset, smoothFits, recommendMemory, ZGC_MIN_MB } = require('../src/main/jvm');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

const version = (slug, loaders, mc) => ({ id: `${slug}-v`, project_id: `${slug}-id`, version_number: '1', version_type: 'release', loaders, game_versions: [mc] });
/** Modrinth where every asked mod exists for every loader and game version. */
const everything = { versions: async (slug, { loaders, gameVersions }) => [version(slug, loaders, gameVersions[0])] };
const none = { installedProjects: () => new Map() };
const LIVE = { loader: 'fabric', mcVersion: '1.21.1' };
const slugs = (mods) => mods.map((m) => m.slug);

test('the catalogue of „Ulepszenia gry”: looks, sounds and comfort – nothing that plays or reveals, nothing Hammer Client does', () => {
  const groups = EXTRA_GROUPS.map((g) => g.key);
  assert.deepEqual(EXTRA_GROUPS.map((g) => g.title), ['Wygląd', 'Dźwięk', 'Wygoda']);
  assert.equal(new Set(slugs(GAME_EXTRAS)).size, GAME_EXTRAS.length);
  for (const m of GAME_EXTRAS) {
    assert.match(m.slug, /^[a-z0-9-]+$/);
    assert.ok(groups.includes(m.group), m.slug);
    assert.ok(m.why.length >= 20 && /[.!]$/.test(m.why), `${m.slug}: one plain sentence on what it gives`);
    assert.ok(!/\d+ ?%|\bFPS\b/.test(m.why), `${m.slug}: no numbers and no FPS promises here`);
    for (const c of m.with ?? []) assert.ok(COMPANIONS.some((x) => x.slug === c), `${m.slug} → ${c}`);
    for (const other of m.insteadOf ?? []) assert.ok(GAME_EXTRAS.some((x) => x.slug === other), `${m.slug} → ${other}`);
    assert.ok(!PERFORMANCE_MODS.some((p) => p.slug === m.slug), `${m.slug} is not a performance mod as well`);
  }
  for (const g of EXTRA_GROUPS) assert.ok(GAME_EXTRAS.some((m) => m.group === g.key), g.title);
  // what must never be offered: it plays for the player, shows what the game hides, or doubles Hammer Client
  const never = /jade|wthit|waila|minimap|xaero|journeymap|voxelmap|zoom|logical|ok-?zoomer|litematica|schemati|inventory-?(profiles|sort)|sorter|tweakeroo|itemscroller|freecam|replay|baritone|x-?ray|radar|(^|-)esp(-|$)|tracers?|health-?(bar|indicator)|damage|auto-?(click|totem|fish|tool)|autoclicker|waypoint|shulker-?box-?tooltip|(^|-)(capes?|skins?)$/;
  for (const m of [...GAME_EXTRAS, ...COMPANIONS]) assert.ok(!never.test(m.slug) && !never.test(m.name.toLowerCase().replace(/ /g, '-')), m.slug);
});

test('new mods are offered only where their set was really started: Fabric, the listed game versions', async () => {
  assert.deepEqual(LIVE_STARTS.loaders, ['fabric']);
  assert.ok(LIVE_STARTS.versions.length >= 5 && LIVE_STARTS.versions.every((v) => /^\d+\.\d+(\.\d+)?$/.test(v)));
  // the four versions every set had to reach the menu on, and the newest one
  for (const v of ['1.16.5', '1.20.1', '1.21.1', '1.21.11', '26.4.1']) assert.ok(LIVE_STARTS.versions.includes(v), v);
  assert.deepEqual([...LIVE_STARTS.versions].sort((a, b) => gameEra(a) - gameEra(b)), LIVE_STARTS.versions, 'kept in the order of the game versions');
  assert.ok(!LIVE_STARTS.versions.some((v) => gameEra(v) < gameEra('1.14')), 'Legacy Fabric was not started');
  assert.deepEqual([startedLive(LIVE), startedLive({ loader: 'quilt', mcVersion: '1.21.1' }), startedLive({ loader: 'forge', mcVersion: '1.20.1' }), startedLive({ loader: 'neoforge', mcVersion: '1.21.1' }), startedLive({ loader: 'fabric', mcVersion: '1.99.9' }), startedLive({ loader: 'fabric', mcVersion: '1.8.9' }), startedLive(null)], [true, false, false, false, false, false, false]);

  const fresh = PERFORMANCE_MODS.filter((m) => m.live);
  assert.deepEqual(slugs(fresh.filter((m) => m.live === true)), ['cull-leaves', 'sodiumleafculling', 'smoothboot-fabric', 'vmp-fabric', 'structure-layout-optimizer']);
  const { plan } = createOptimizer({ modrinth: everything, content: none });
  const all = { turbo: true, shaders: true };
  const on = await plan(LIVE, all);
  assert.ok(on.mods.some((m) => m.slug === 'vmp-fabric' && m.available) && on.mods.some((m) => m.slug === 'structure-layout-optimizer' && m.available));
  for (const instance of [{ loader: 'quilt', mcVersion: '1.21.1' }, { loader: 'forge', mcVersion: '1.20.1' }, { loader: 'neoforge', mcVersion: '1.21.1' }, { loader: 'fabric', mcVersion: '1.99.9' }]) {
    const off = await plan(instance, all);
    assert.ok(off.mods.length > 5, 'the mods that were there before are still offered');
    for (const m of fresh) assert.ok(!off.mods.some((x) => x.slug === m.slug), `${m.slug} is neither offered nor listed as missing on ${instance.loader} ${instance.mcVersion}`);
  }
});

test('the mods of 24 December: each one only on the versions it was started on, and never a second mod for one job', async () => {
  const listed = PERFORMANCE_MODS.filter((m) => Array.isArray(m.live));
  assert.deepEqual(slugs(listed).sort(), ['cerulean-advancements', 'gnetum', 'jasione', 'kerria-opt', 'phosphor-legacy', 'quick-pack', 'renderscale', 'rsls', 'server-resource-pack-checker', 'servercore', 'smart-particles']);
  for (const m of listed) {
    const versions = m.slug === 'phosphor-legacy' ? ['1.8.9'] : LIVE_STARTS.versions; // (Legacy Fabric has a set of its own: two mods)
    assert.ok(m.live.length && m.live.every((v) => versions.includes(v)), `${m.slug}: only versions the whole set was started on`);
    assert.ok(m.why.length >= 20 && /[.!]$/.test(m.why) && !/\d+ ?(%|FPS)/.test(m.why), `${m.slug}: a plain reason without a promised number`);
  }
  const { plan } = createOptimizer({ modrinth: everything, content: none });
  for (const mcVersion of [...LIVE_STARTS.versions, '1.20.4', '1.21.5', '1.8.9']) {
    const got = slugs((await plan({ loader: 'fabric', mcVersion }, { turbo: true, weak: true })).mods);
    for (const m of listed) assert.equal(got.includes(m.slug), m.live.includes(mcVersion), `${m.slug} on ${mcVersion}`);
  }
  for (const loader of ['quilt', 'forge', 'neoforge']) {
    const got = slugs((await plan({ loader, mcVersion: '1.21.1' }, { turbo: true, weak: true })).mods);
    for (const m of listed) assert.ok(!got.includes(m.slug), `${m.slug} on ${loader}`);
  }
  // looked at and left out: they change the rules of the game, hide sounds or players, cannot live with a mod that is here,
  // or take the log away the launcher reads (src/main/optimizer.js says which is which)
  for (const s of ['lmd', 'immersive-optimization', 'does-it-tick', 'methane', 'exordium', 'asynclogger', 'moonrise-opt', 'vulkanmod', 'dashloader', 'fpspluslf', 'fastserverpings', 'sound-culling', 'tmp', 'forcecloseworldloadingscreen', 'smooth-join']) assert.ok(!PERFORMANCE_MODS.some((m) => m.slug === s), s);
});

test('what costs looks comes only with „Słaby komp / laptop”, and mods for many threads stay out on a processor with few', async () => {
  const { plan } = createOptimizer({ modrinth: everything, content: none });
  assert.ok(!slugs((await plan(LIVE, { turbo: true, shaders: true })).mods).includes('renderscale'));
  const weak = await plan(LIVE, { turbo: true, weak: true, threads: 2 });
  assert.ok(slugs(weak.mods).includes('renderscale') && slugs(weak.mods).includes('scalablelux'));
  assert.ok(!slugs(weak.mods).includes('c2me-fabric') && !slugs(weak.mods).includes('asyncparticles'), 'nowhere to move the work to');
  assert.ok(slugs((await plan(LIVE, { turbo: true, weak: true, threads: 4 })).mods).includes('c2me-fabric'));
  assert.ok(slugs((await plan(LIVE, { turbo: true })).mods).includes('c2me-fabric'), 'the player’s own „Turbo” is not second-guessed');
});

test('ports and successors of the new mods step in only where the first choice does not exist', async () => {
  const having = (missing) => ({ versions: async (slug, { loaders, gameVersions }) => (missing.includes(slug) ? [] : [version(slug, loaders, gameVersions[0])]) });
  const available = async (missing) => slugs((await createOptimizer({ modrinth: having(missing), content: none }).plan(LIVE, { turbo: true })).mods.filter((m) => m.available));
  const full = await available([]);
  for (const s of ['cull-leaves', 'sodiumleafculling', 'smoothboot-fabric']) assert.ok(!full.includes(s), `${s} waits while its first choice exists`);
  const noCulling = await available(['moreculling']);
  assert.ok(noCulling.includes('cull-leaves') && !noCulling.includes('sodiumleafculling'));
  const newest = await available(['moreculling', 'cull-leaves', 'threadtweak']);
  assert.ok(newest.includes('sodiumleafculling') && newest.includes('smoothboot-fabric'));
  // never two for one job
  for (const list of [full, noCulling, newest]) {
    assert.ok(list.filter((s) => ['moreculling', 'cull-leaves', 'sodiumleafculling'].includes(s)).length <= 1);
    assert.ok(list.filter((s) => ['threadtweak', 'smoothboot-fabric'].includes(s)).length <= 1);
  }
  // left out on purpose (see the catalogue's note): they stay out. Fast Noise breaks the biomes of worlds from before 1.18.
  for (const s of ['nvidium', 'alternate-current', 'zfastnoise', 'zmaterial-rule-compiler']) assert.ok(!PERFORMANCE_MODS.some((m) => m.slug === s), s);
});

test('„Ulepszenia gry” come through their own question and never with „Zoptymalizuj wszystko”', async () => {
  const { plan, extras } = createOptimizer({ modrinth: everything, content: none });
  const normal = await plan(LIVE, { turbo: true, shaders: true });
  assert.equal(normal.groups, undefined);
  for (const m of [...GAME_EXTRAS, ...COMPANIONS]) assert.ok(!normal.mods.some((x) => x.slug === m.slug), m.slug);

  const asked = await plan(LIVE, { extras: true, turbo: true, shaders: true });
  assert.deepEqual([asked.supported, asked.mods], [true, []]);
  assert.deepEqual(asked.groups.map((g) => g.title), ['Wygląd', 'Dźwięk', 'Wygoda']);
  const mods = asked.groups.flatMap((g) => g.mods);
  assert.ok(mods.length >= 18);
  assert.ok(mods.every((m) => m.on === false && m.installed === false && m.why && Array.isArray(m.companions)));
  assert.ok(!mods.some((m) => m.companion), 'a helper is never a switch of its own');
  assert.deepEqual(await extras(LIVE), { supported: asked.supported, groups: asked.groups });

  // where the set was not started: no switches, and the page is told which versions were
  for (const instance of [{ loader: 'forge', mcVersion: '1.20.1' }, { loader: 'quilt', mcVersion: '1.21.1' }, { loader: 'fabric', mcVersion: '1.99.9' }]) {
    const off = await plan(instance, { extras: true });
    assert.deepEqual([off.supported, off.untested, off.groups, off.mods], [false, true, [], []]);
    assert.deepEqual(off.started, { loaders: LIVE_STARTS.loaders, versions: LIVE_STARTS.versions });
    assert.notEqual(off.started.versions, LIVE_STARTS.versions, 'a copy – the page cannot change the list');
  }
  assert.deepEqual(await plan({ loader: 'vanilla', mcVersion: '1.21.1' }, { extras: true }), { mods: [], supported: false, groups: [] });
});

test('limits seen live: Controlify from 1.20.2, Distant Horizons from 1.20, Indium only before 1.21', async () => {
  const { extras } = createOptimizer({ modrinth: everything, content: none });
  const of = async (mcVersion) => new Map((await extras({ loader: 'fabric', mcVersion })).groups.flatMap((g) => g.mods).map((m) => [m.slug, m]));
  const [old, mid, now] = [await of('1.16.5'), await of('1.20.1'), await of('1.21.1')];
  assert.deepEqual([old.get('controlify').available, mid.get('controlify').available, now.get('controlify').available], [false, false, true]);
  assert.deepEqual([old.get('distanthorizons').available, mid.get('distanthorizons').available, now.get('distanthorizons').available], [false, true, true]);
  assert.deepEqual([slugs(mid.get('continuity').companions), slugs(now.get('continuity').companions)], [['indium'], []]);
  assert.deepEqual([slugs(mid.get('bettergrassify').companions), slugs(now.get('bettergrassify').companions)], [['indium'], []]);
  assert.ok(mid.get('distanthorizons').note.startsWith('Tylko mocny komputer'), 'the honest warning stands beside the switch');
});

/** A mods folder in a temp dir: install writes a jar, setEnabled renames it to „.disabled” – as content.js does. */
function fakeContent() {
  const dir = tmpDir();
  const have = new Map();
  const calls = [];
  return {
    calls,
    files: () => fs.readdirSync(dir).sort(),
    installedProjects: () => have,
    folder: () => dir,
    install: async (instance, what) => {
      const name = what.projectId.replace(/-id$/, '');
      calls.push(`install ${name}`);
      if (name === 'rrls') throw new Error('HTTP 502');
      fs.writeFileSync(path.join(dir, `${name}.jar`), 'x');
      have.set(what.projectId, { file: `${name}.jar`, type: 'mod' });
      return { installed: [name], skipped: [], warnings: [] };
    },
    setEnabled: (instance, type, file, on) => {
      calls.push(`${on ? 'on' : 'off'} ${file}`);
      const [from, to] = on ? [`${file}.disabled`, file] : [file, `${file}.disabled`];
      if (!fs.existsSync(path.join(dir, from))) return false;
      fs.renameSync(path.join(dir, from), path.join(dir, to));
      return true;
    },
  };
}

test('a switch of „Ulepszenia gry”: on installs the mod with its helper, off only switches the file off, on again brings it back', async () => {
  const content = fakeContent();
  const { extras, setExtras } = createOptimizer({ modrinth: everything, content });
  const old = { loader: 'fabric', mcVersion: '1.20.1' };
  const state = async (slug) => (await extras(old)).groups.flatMap((g) => g.mods).find((m) => m.slug === slug);

  const first = await setExtras(old, { on: ['continuity', 'appleskin'] });
  assert.deepEqual(content.calls, ['install indium', 'install continuity', 'install appleskin'], 'Indium goes in right before the mod that needs it');
  assert.deepEqual([first.installed, slugs(first.added), first.enabled, first.disabled, first.failed, first.missing], [['indium', 'continuity', 'appleskin'], ['indium', 'continuity', 'appleskin'], [], [], [], []]);
  assert.equal(first.added.find((a) => a.slug === 'appleskin').why, GAME_EXTRAS.find((m) => m.slug === 'appleskin').why);
  assert.deepEqual([(await state('continuity')).on, (await state('appleskin')).on, (await state('modmenu')).on], [true, true, false]);

  content.calls.length = 0;
  const off = await setExtras(old, { off: ['appleskin', 'modmenu'] });
  assert.deepEqual([content.calls, off.disabled, off.installed], [['off appleskin.jar'], ['AppleSkin'], []], 'only what is on is switched off – and nothing is deleted');
  assert.ok(content.files().includes('appleskin.jar.disabled'));
  const waiting = await state('appleskin');
  assert.deepEqual([waiting.installed, waiting.off, waiting.on], [true, true, false]);

  content.calls.length = 0;
  const again = await setExtras(old, { on: 'appleskin' });
  assert.deepEqual([content.calls, again.enabled, again.installed], [['on appleskin.jar'], ['AppleSkin'], []], 'no second download');
  assert.equal((await state('appleskin')).on, true);

  // a download that fails is named; a slug that is no „Ulepszenie gry” is ignored (a performance mod cannot come in this way)
  content.calls.length = 0;
  const bad = await setExtras(old, { on: ['rrls', 'sodium', 'controlify', 'no-such-mod'] });
  assert.deepEqual([content.calls, bad.installed, bad.failed, bad.missing], [['install rrls'], [], ['Remove Reloading Screen'], ['Controlify']], 'Controlify has no build that works on 1.20.1');
  assert.match(bad.warnings[0], /^Remove Reloading Screen: HTTP 502$/);

  await assert.rejects(setExtras({ loader: 'forge', mcVersion: '1.20.1' }, { on: ['appleskin'] }), /nie były jeszcze sprawdzone/);
  await assert.rejects(setExtras({ loader: 'vanilla', mcVersion: '1.21.1' }, { on: ['appleskin'] }), /Mody wymagają loadera/);
});

test('Java flags: ZGC only on Java 21+ and from 4 GB of game memory – below that the tuned G1 runs', () => {
  assert.equal(ZGC_MIN_MB, 4096);
  assert.deepEqual([effectivePreset('zgc', 21, 8192), effectivePreset('zgc', 21, 4096), effectivePreset('zgc', 21, 4095), effectivePreset('zgc', 25, 2048), effectivePreset('zgc', 17, 8192), effectivePreset('zgc', 21), effectivePreset('zgc', 21, null)], ['zgc', 'zgc', 'g1', 'g1', 'g1', 'zgc', 'zgc']);
  for (const p of ['g1', 'vanilla', 'custom']) assert.equal(effectivePreset(p, 21, 1024), p);
  const big = jvmArgs({ preset: 'zgc', javaMajor: 21, memoryMb: 8192, modCount: 0 });
  assert.ok(big.includes('-XX:+UseZGC') && big.includes('-XX:+UseStringDeduplication') && !big.includes('-XX:+UseG1GC'));
  const small = jvmArgs({ preset: 'zgc', javaMajor: 21, memoryMb: 3072, modCount: 0 });
  assert.ok(small.includes('-XX:+UseG1GC') && !small.includes('-XX:+UseZGC'));
  assert.deepEqual(small, jvmArgs({ preset: 'recommended', javaMajor: 21, memoryMb: 3072, modCount: 0 }), 'exactly the recommended set');
  // „Zalecane”: ZGC where it has a new Java, room and threads of its own – and a Windows that can run it; the tuned G1 everywhere else
  const pc = { javaMajor: 21, memoryMb: 4096, cpuCores: 6, platform: 'linux' };
  assert.equal(smoothFits(pc), true);
  for (const [less, why] of [[{ javaMajor: 17 }, 'the older games'], [{ memoryMb: 3840 }, 'little memory for the game'], [{ cpuCores: 4 }, 'a processor with four threads'], [{ cpuCores: null }, 'nobody knows the processor'], [{ memoryMb: null }, 'nobody knows the memory'], [{ platform: 'win32', release: '10.0.16299' }, 'Windows 10 before 1803: Java would not start'], [{ platform: 'win32', release: '6.1.7601' }, 'Windows 7']]) assert.equal(smoothFits({ ...pc, ...less }), false, why);
  for (const release of ['10.0.17134', '10.0.19045', '10.0.26100']) assert.equal(smoothFits({ ...pc, platform: 'win32', release }), true, release);
  // many mods fill the memory for good: ZGC needs its room beside them (the launcher's own advice for that many mods is always enough)
  for (const [modCount, memoryMb, fits] of [[39, 4096, true], [80, 4096, false], [80, 5120, true], [200, 6144, false], [200, 6656, true]]) assert.equal(smoothFits({ ...pc, modCount, memoryMb }), fits, `${modCount} mods in ${memoryMb} MB`);
  for (const modCount of [0, 45, 90, 160, 300]) assert.equal(smoothFits({ ...pc, modCount, memoryMb: recommendMemory(32 * 1024 ** 3, { modCount, loader: 'fabric' }) }), true, `${modCount} mods, memory picked by the launcher`);
  const auto = jvmArgs({ preset: 'recommended', modCount: 0, ...pc });
  assert.deepEqual(auto, jvmArgs({ preset: 'zgc', javaMajor: 21, memoryMb: 4096, modCount: 0 }), 'exactly the set of „ZGC”');
  assert.equal(effectivePreset('zgc', 21, 8192, { platform: 'win32', release: '10.0.16299' }), 'g1', 'picked by hand it does not stop the game on an old Windows either');
  assert.ok(jvmArgs({ ...pc, preset: 'g1' }).includes('-XX:+UseG1GC'), 'G1 stays a choice of one\'s own');
  // the same flag never twice, and unknown ones never stop the game
  for (const args of [big, small, auto]) {
    assert.equal(new Set(args).size, args.length);
    assert.equal(args[0], '-XX:+IgnoreUnrecognizedVMOptions');
  }
});

/* ── through the services ── */

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
function launcher({ mcVersion = '1.21.1', gpu = 'NVIDIA GeForce RTX 3060' } = {}) {
  const events = [];
  const installs = [];
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: mockFetch([]),
    gpuInfo: () => ({ name: gpu, devices: [gpu] }),
    display: () => ({ refreshHz: 60 }),
    prepareFn: async () => ({ versionId: mcVersion, javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  s.modrinth.versions = everything.versions;
  s.content.install = async (instance, what) => (installs.push(what.projectId.replace(/-id$/, '')), { installed: [what.projectId.replace(/-id$/, '')], skipped: [], warnings: [] });
  const instance = s.instances.create({ name: 'Hammer', mcVersion, loader: 'fabric' });
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
  };
  const toasts = () => events.filter((e) => e.channel === 'toast').map((e) => e.payload);
  const put = (...files) => {
    fs.mkdirSync(path.join(instance.dir, 'mods'), { recursive: true });
    for (const f of files) fs.writeFileSync(path.join(instance.dir, 'mods', f), 'jar');
  };
  return { s, instance, installs, play, toasts, put };
}

test('services: „Zoptymalizuj wszystko” reports every mod it added with the reason – and installs no „Ulepszenia gry”', async () => {
  const { s, instance, installs } = launcher();
  const res = await s.applyOptimization(instance.id, { mods: true, turbo: true, shaders: true, optionsPreset: 'balanced' });
  for (const m of [...GAME_EXTRAS, ...COMPANIONS]) assert.ok(!installs.includes(m.slug), `${m.slug} was installed without being asked for`);
  const { mods, modCount, health } = res.summary;
  assert.ok(mods.added.length >= 20 && mods.added.every((a) => a.name && a.why.length > 10 && ['core', 'turbo', 'shaders'].includes(a.tier)));
  assert.deepEqual(slugs(mods.added), installs);
  assert.deepEqual([mods.failed, typeof modCount, health], [[], 'number', { conflicts: [], warnings: health.warnings }]);

  // a switch of „Ulepszenia gry” is a job of its own: nothing else of an optimisation runs with it
  installs.length = 0;
  const before = fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8');
  const sw = await s.applyOptimization(instance.id, { extras: { on: ['appleskin', 'fallingleaves'] }, optionsPreset: 'low', mods: true, turbo: true });
  assert.deepEqual([installs, sw.installed, sw.later, sw.summary], [['fallingleaves', 'appleskin'], ['fallingleaves', 'appleskin'], false, undefined]); // (in the catalogue's order)
  assert.equal(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), before, 'the graphics stay as they were');
  // only strings, and not endlessly many
  await s.applyOptimization(instance.id, { extras: { on: [{ slug: 'jei' }, 7, null], off: 'nope' } });
  assert.deepEqual(installs, ['fallingleaves', 'appleskin']);
});

test('services: the page gets the state of the instance, the mod check and the warnings; „Napraw” switches the files off', async () => {
  const { s, instance, put } = launcher();
  const clean = await s.optimizerInfo(instance.id);
  assert.deepEqual([clean.current, clean.health.conflicts], [{ graphics: null, untouched: true }, []]);
  assert.deepEqual([clean.jvm.zgcMinMb, typeof clean.jvm.zgcRuns, typeof clean.modCount], [4096, 'string', 'number']);
  await s.applyOptimization(instance.id, { mods: false, optionsPreset: 'fps' });
  assert.deepEqual((await s.optimizerInfo(instance.id)).current, { graphics: 'fps', untouched: false });

  put('OptiFine_1.21.1_HD_U_J1.jar', 'sodium-fabric-0.6.5+mc1.21.1.jar', 'hammer-client-2.7.2.jar');
  fs.appendFileSync(path.join(instance.dir, 'options.txt'), 'renderDistance:48\n');
  const info = await s.optimizerInfo(instance.id);
  assert.deepEqual(info.health.conflicts.map((c) => c.key), ['old-hammer', 'optifine-sodium']);
  assert.equal(info.health.warnings.find((w) => w.key === 'view').fix.kind, 'view');

  const one = await s.applyOptimization(instance.id, { fix: ['optifine-sodium'] });
  assert.deepEqual([one.fixed.map((f) => f.key), one.later, one.summary], [['optifine-sodium'], false, undefined]);
  const all = await s.applyOptimization(instance.id, { fix: '*' });
  assert.deepEqual(all.fixed.map((f) => f.key), ['old-hammer']);
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'mods')).sort(), ['OptiFine_1.21.1_HD_U_J1.jar.disabled', 'hammer-client-2.7.2.jar.disabled', 'sodium-fabric-0.6.5+mc1.21.1.jar'], 'switched off, not deleted');
  assert.deepEqual((await s.optimizerInfo(instance.id)).health.conflicts, []);
  assert.deepEqual((await s.applyOptimization(instance.id, { fix: '*' })).fixed, [], 'nothing left to fix');
});

test('services: before a start the player is told once what will stop or spoil the game', async () => {
  const { s, instance, put, play, toasts } = launcher();
  const notes = () => toasts().filter((t) => /^Przed startem: /.test(t.text));
  await play();
  assert.deepEqual(notes(), [], 'a clean instance starts without a word');
  put('OptiFine_1.21.1_HD_U_J1.jar', 'sodium-fabric-0.6.5+mc1.21.1.jar');
  await play();
  assert.equal(notes().length, 1);
  assert.deepEqual([notes()[0].kind, notes()[0].text], ['warning', 'Przed startem: OptiFine i sodium-fabric-0.6.5+mc1.21.1 naraz. Naprawisz to jednym kliknięciem w zakładce Optymalizacja.']);
  await play();
  assert.equal(notes().length, 1, 'said once per launcher run – the player chose to play anyway');
  // a new problem is still named
  put('hammer-client-2.7.2.jar');
  await play();
  assert.equal(notes().length, 2);
  assert.match(notes()[1].text, /^Przed startem: Stara kopia Hammer Client w folderze mods\. Naprawisz to jednym kliknięciem/);
});
