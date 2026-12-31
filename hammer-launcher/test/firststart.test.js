'use strict';

// The first press of „GRAJ” on an optimised instance: the performance mods come from Modrinth right then, on the
// player's own connection. A download that fails must never leave the game unable to start – and is tried again.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { createOptimizer, visibleMods } = require('../src/main/optimizer');
const { readNbt } = require('../src/main/nbt');
const { redact } = require('../src/main/logshare');
const { tmpDir, fabricJar, mrVersion } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const jar = (id) => fabricJar({ id, name: id, version: '1.0.0' });
const FILES = { 'sodium.jar': jar('sodium'), 'moreculling.jar': jar('moreculling'), 'cloth-config.jar': jar('cloth-config') };
const SODIUM = mrVersion({ id: 'sod1', projectId: 'Psodium', file: { name: 'sodium.jar', body: FILES['sodium.jar'] } });
const CLOTH = mrVersion({ id: 'cloth1', projectId: 'Pcloth', file: { name: 'cloth-config.jar', body: FILES['cloth-config.jar'] } });
const CULLING = mrVersion({ id: 'more1', projectId: 'Pmore', deps: [{ project_id: 'Pcloth', dependency_type: 'required' }], file: { name: 'moreculling.jar', body: FILES['moreculling.jar'] } });
const VERSIONS = { sodium: [SODIUM], moreculling: [CULLING], Pcloth: [CLOTH] };
const PROJECTS = { Psodium: { id: 'Psodium', slug: 'sodium', title: 'Sodium' }, Pmore: { id: 'Pmore', slug: 'moreculling', title: 'More Culling' }, Pcloth: { id: 'Pcloth', slug: 'cloth-config', title: 'Cloth Config API' } };

/** A launcher whose Modrinth knows Sodium and More Culling (which needs Cloth Config). `net.clothDown`: that download fails. */
function launcher() {
  const net = { clothDown: false };
  const toasts = [];
  const games = [];
  const fetchFn = async (url) => {
    const u = String(url);
    const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (/cdn\.modrinth\.com\/data\//.test(u)) {
      const name = u.split('/').pop();
      if (name === 'cloth-config.jar' && net.clothDown) return new Response('busy', { status: 503 });
      return new Response(FILES[name], { status: 200, headers: { 'content-length': String(FILES[name].length) } });
    }
    if (/\/project\/[^/]+\/version/.test(u)) return json(VERSIONS[decodeURIComponent(u.split('/project/')[1].split('/')[0])] ?? []);
    if (/\/project\/[^/?]+$/.test(u)) return json(PROJECTS[decodeURIComponent(u.split('/project/')[1])] ?? null);
    if (/\/version\/[^/]+$/.test(u)) return json(Object.values(VERSIONS).flat().find((v) => v.id === u.split('/version/')[1]) ?? null);
    return Promise.reject(new Error('offline')); // the shop, the news – not part of this
  };
  const services = createServices({
    root: tmpDir(),
    config: { server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    // (the one-time „Ustawiono grafikę…” of a new instance is autographics.test.js's – these tests count the mods' notes)
    emit: (channel, payload) => channel === 'toast' && !/^Ustawiono grafikę/.test(payload.text) && toasts.push(payload.text),
    fetchFn,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => {
      const child = new EventEmitter();
      child.kill = () => child.emit('exit', 0, null);
      games.push(child);
      return child;
    },
  });
  const instance = services.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric', optimized: true });
  const mods = () => (fs.existsSync(path.join(instance.dir, 'mods')) ? fs.readdirSync(path.join(instance.dir, 'mods')).sort() : []);
  /** One game session: start, look, quit. */
  const play = async () => {
    await services.launch(instance.id);
    const seen = { mods: mods(), saved: services.instances.get(instance.id) };
    games.at(-1).emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 20));
    return seen;
  };
  return { services, instance, net, toasts, play, mods, games };
}

test('first start: a library that could not be downloaded keeps its mod out too (the game would not start with it) – the next start gets both', async () => {
  const { net, toasts, play } = launcher();
  net.clothDown = true;
  const first = await play();
  assert.deepEqual(first.mods, ['sodium.jar'], 'More Culling is not left behind without Cloth Config');
  assert.equal(first.saved.optimizedFor ?? null, null, 'not marked as done');
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /^Nie udało się pobrać modów wydajnościowych: More Culling\. Launcher spróbuje ponownie przy następnym starcie gry\.$/);

  net.clothDown = false;
  const second = await play();
  assert.deepEqual(second.mods, ['cloth-config.jar', 'moreculling.jar', 'sodium.jar']);
  assert.equal(second.saved.optimizedFor, '1.21.1|fabric');
  assert.equal(toasts.length, 1, 'nothing more to say');
});

test('first start: a mod that keeps failing is tried on three starts, then left to the Optymalizacja tab', async () => {
  const { net, toasts, play } = launcher();
  net.clothDown = true;
  assert.equal((await play()).saved.optimizedFor ?? null, null);
  assert.equal((await play()).saved.optimizedFor ?? null, null);
  const third = await play();
  assert.equal(third.saved.optimizedFor, '1.21.1|fabric', 'no fourth try – every start would wait for it');
  assert.deepEqual(third.mods, ['sodium.jar']);
  assert.match(toasts.at(-1), /Dodasz je w zakładce Optymalizacja\.$/);
  assert.equal(toasts.length, 3);
  await play();
  assert.equal(toasts.length, 3);
});

test('optimiser: a mod whose lookup failed may exist – its stand-in is not offered next to it, and it counts as "try again"', async () => {
  const pick = (list) => visibleMods(list).map((m) => m.slug);
  // Sodium could not be looked up: Embeddium (for when Sodium does not exist) stays out – both together crash the game.
  assert.deepEqual(pick([{ slug: 'sodium', available: false, error: true }, { slug: 'embeddium', available: true, insteadOf: ['sodium'] }]), ['sodium']);
  assert.deepEqual(pick([{ slug: 'sodium', available: false }, { slug: 'embeddium', available: true, insteadOf: ['sodium'] }]), ['embeddium'], 'really missing: the stand-in is used');

  const content = { installedProjects: () => new Map(), install: async (i, w) => (w.projectId === 'b' ? Promise.reject(new Error('HTTP 503')) : { installed: [w.projectId], skipped: [], warnings: [] }) };
  const { installMods } = createOptimizer({ modrinth: {}, content });
  const res = await installMods({}, { mods: [
    { name: 'A', available: true, installed: false, version: { projectId: 'a', id: 'a1' } },
    { name: 'B', available: true, installed: false, version: { projectId: 'b', id: 'b1' } },
    { name: 'C', available: false, error: true },
    { name: 'D', available: false },
  ] });
  assert.deepEqual([res.installed, res.failed.sort(), res.missing], [['a'], ['B', 'C'], ['D']]);
});

test('a made-up level.dat that unpacks into millions of tags is refused instead of taking the launcher\'s memory', () => {
  const zlib = require('node:zlib');
  const n = 20_000_000;
  const head = Buffer.from([10, 0, 0, 9, 0, 1, 0x61, 1, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const file = zlib.gzipSync(Buffer.concat([head, Buffer.alloc(n), Buffer.from([0])]));
  assert.ok(file.length < 64 * 1024, 'a small file on disk');
  assert.throws(() => readNbt(file), /too many tags/);
});

test('„Wyślij logi”: the Windows user name in paths does not leave the computer', () => {
  const log = [
    '[main/INFO]: Loading Minecraft 26.3 with Fabric Loader',
    'Source=file:/C:/Users/Jan%20Kowalski/AppData/Roaming/.hammer-launcher/instances/hammer/mods/sodium.jar',
    'at C:\\Users\\jkowa\\AppData\\Roaming\\.hammer-launcher\\instances\\hammer\\mods\\x.jar',
    'Game dir: /home/ania/.hammer-launcher/instances/hammer and /Users/Ola Nowak/Library/Application Support/x',
    '--accessToken eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc',
  ].join('\n');
  const out = redact(log);
  for (const name of ['Jan%20Kowalski', 'Jan Kowalski', 'jkowa', 'ania', 'Ola Nowak', 'eyJhbGci']) assert.ok(!out.includes(name), `${name} is still there:\n${out}`);
  assert.match(out, /C:\/Users\/<user>\/AppData\/Roaming\/\.hammer-launcher\/instances\/hammer\/mods\/sodium\.jar/);
  assert.match(out, /C:\\Users\\<user>\\AppData\\Roaming/);
  assert.match(out, /\/home\/<user>\/\.hammer-launcher/);
  assert.match(out, /Loading Minecraft 26\.3 with Fabric Loader/, 'the rest of the log is untouched');
});

test('removing an installed mod answers "done" – the list takes the row away (it used to look as if nothing happened)', async () => {
  const { services, instance, play } = launcher();
  await play();
  const file = services.content.list(instance, 'mod').find((m) => m.file === 'sodium.jar');
  assert.ok(file, 'sodium is installed');
  assert.equal(services.content.remove(instance, 'mod', 'sodium.jar'), true);
  assert.equal(fs.existsSync(path.join(instance.dir, 'mods', 'sodium.jar')), false);
  assert.equal(services.content.list(instance, 'mod').some((m) => m.file === 'sodium.jar'), false);
});

test('„Zoptymalizuj wszystko” pressed again while it works is refused – two installs never write the same files at once', async () => {
  const { services, instance } = launcher();
  const first = services.applyOptimization(instance.id, { mods: true });
  await assert.rejects(services.applyOptimization(instance.id, { mods: true }), /Poczekaj, aż skończy się poprzednia instalacja modów\./);
  const done = await first;
  assert.ok(done.installed.length >= 1, 'the first run did its work');
  // …and when it is done, the next one is welcome (also after a run that failed).
  assert.ok(await services.applyOptimization(instance.id, { mods: true }));
  await assert.rejects(services.applyOptimization(instance.id, { mods: false, optionsPreset: 'kosmos' }), /Nieznany preset/);
  assert.ok(await services.applyOptimization(instance.id, { mods: false, optionsPreset: 'low' }));
});

test('a graphics preset chosen while the game runs is saved when the game closes (the game writes its options on exit)', async () => {
  const { services, instance, games } = launcher();
  const options = path.join(instance.dir, 'options.txt');
  await services.launch(instance.id);
  fs.writeFileSync(options, 'renderDistance:32\nkey_key.jump:key.keyboard.space\n');
  const res = await services.applyOptimization(instance.id, { mods: false, optionsPreset: 'low' });
  assert.equal(res.summary.optionsPreset.later, true, 'the window says it waits for the game to close');
  assert.match(fs.readFileSync(options, 'utf8'), /^renderDistance:32$/m, 'not touched while the game runs');
  await assert.rejects(services.applyOptimization(instance.id, { mods: false, optionsPreset: 'kosmos' }), /Nieznany preset/);
  // The game closes and writes its own options one last time – then the preset goes in.
  fs.writeFileSync(options, 'renderDistance:32\nkey_key.jump:key.keyboard.space\n');
  games.at(-1).emit('exit', 0, null);
  await new Promise((r) => setTimeout(r, 30));
  if (/^renderDistance:32$/m.test(fs.readFileSync(options, 'utf8'))) assert.fail('the preset was not written after the game closed');
  assert.match(fs.readFileSync(options, 'utf8'), /^key_key\.jump:key\.keyboard\.space$/m, 'the keys stay');
  // With the game closed it is written at once.
  const now = await services.applyOptimization(instance.id, { mods: false, optionsPreset: 'quality' });
  assert.equal(now.summary.optionsPreset.later, false);
});

test('a performance mod with no build for this game yet goes in by itself once it is out – asked about once a day, never twice', async () => {
  const { services, instance, toasts, play } = launcher();
  const first = await play();
  assert.ok(first.saved.lateMods.slugs.includes('krypton'), 'remembered: nobody has made it for this game yet');
  assert.equal(first.saved.lateMods.for, '1.21.1|fabric');
  VERSIONS.krypton = [mrVersion({ id: 'kry1', projectId: 'Pkrypton', file: { name: 'krypton.jar', body: (FILES['krypton.jar'] = jar('krypton')) } })];
  PROJECTS.Pkrypton = { id: 'Pkrypton', slug: 'krypton', title: 'Krypton' };
  try {
    toasts.length = 0;
    assert.ok(!(await play()).mods.includes('krypton.jar'), 'the same day: not asked again');
    services.instances.patchInternal(instance.id, { lateMods: { ...first.saved.lateMods, at: Date.now() - 25 * 3600_000 } });
    const later = await play();
    assert.ok(later.mods.includes('krypton.jar'));
    assert.ok(!later.saved.lateMods?.slugs.includes('krypton'));
    assert.ok(toasts.some((t) => /^Krypton: wyszła wersja na Minecrafta 1\.21\.1/.test(t)), toasts.join(' | '));
  } finally {
    delete VERSIONS.krypton;
    delete PROJECTS.Pkrypton;
  }
});
