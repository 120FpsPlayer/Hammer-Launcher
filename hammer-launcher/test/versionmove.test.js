'use strict';

// Nowa wersja gry w instancji: the mods made for the old one are matched to the new one before the first start.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createModrinth } = require('../src/main/modrinth');
const { createContent } = require('../src/main/content');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { createUpdates } = require('../src/main/updates');
const { createServices } = require('../src/main/services');
const versionMove = require('../src/main/versionmove');
const { tmpDir, fabricJar, mrVersion } = require('./helpers');

const BODIES = new Map();
const version = (id, projectId, number, name, mc) => {
  const body = fabricJar({ id: projectId.toLowerCase(), name: id, version: number });
  BODIES.set(name, body);
  return mrVersion({ id, projectId, number, mc, file: { name, body } });
};
const SODIUM_OLD = version('sod121', 'AANobbMI', '0.6.0', 'sodium-0.6.0+mc1.21.1.jar', ['1.21.1']);
const SODIUM_NEW = version('sod263', 'AANobbMI', '0.9.4', 'sodium-0.9.4+mc26.3.jar', ['26.3']);
const LITHIUM_OLD = version('lit121', 'gvQqBUqZ', '0.14.0', 'lithium-0.14.0.jar', ['1.21.1']); // nothing for 26.3
const CULLING = version('cull', 'NNAgCjsB', '1.12.2', 'entityculling-1.12.2.jar', ['1.21.1', '26.3']); // one jar for both
const API_OLD = version('api121', 'P7dR8mSH', '0.116.0', 'fabric-api-0.116.0+1.21.1.jar', ['1.21.1']);
const API_NEW = version('api263', 'P7dR8mSH', '0.169.0', 'fabric-api-0.169.0+26.3.jar', ['26.3']);
const ALL = [SODIUM_OLD, SODIUM_NEW, LITHIUM_OLD, CULLING, API_OLD, API_NEW];
const FOR_263 = { [SODIUM_OLD.id]: SODIUM_NEW, [CULLING.id]: CULLING, [API_OLD.id]: API_NEW };
const PROJECTS = [
  { id: 'AANobbMI', slug: 'sodium', title: 'Sodium' },
  { id: 'gvQqBUqZ', slug: 'lithium', title: 'Lithium' },
  { id: 'NNAgCjsB', slug: 'entityculling', title: 'Entity Culling' },
  { id: 'P7dR8mSH', slug: 'fabric-api', title: 'Fabric API' },
];

/** A Modrinth that knows the builds above: `version_files/update` answers for the game version it is asked about. */
function fakeModrinth() {
  const state = { offline: false, broken: null, asked: [] };
  const byHash = new Map(ALL.map((v) => [v.files[0].hashes.sha1, v]));
  const json = (data) => new Response(JSON.stringify(data), { status: 200 });
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (state.offline) throw new Error('offline');
    if (/cdn\.modrinth\.com\/data\//.test(u)) {
      const name = decodeURIComponent(u.split('/').pop());
      const body = BODIES.get(name);
      if (!body || name === state.broken) return new Response('nope', { status: 503 });
      return new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });
    }
    if (/version_files\/update$/.test(u)) {
      const body = JSON.parse(init.body);
      state.asked.push({ game: body.game_versions, loaders: body.loaders });
      const out = {};
      for (const hash of body.hashes) {
        const current = byHash.get(hash);
        const build = body.game_versions.includes('26.3') ? (current?.game_versions.includes('26.3') ? current : FOR_263[current?.id]) : current;
        if (build) out[hash] = build;
      }
      return json(out);
    }
    if (/version_files$/.test(u)) {
      const out = {};
      for (const hash of JSON.parse(init.body).hashes) if (byHash.has(hash)) out[hash] = byHash.get(hash);
      return json(out);
    }
    if (/\/versions\?/.test(u)) return json(JSON.parse(new URL(u).searchParams.get('ids')).map((id) => ALL.find((v) => v.id === id)).filter(Boolean));
    if (/\/projects\?/.test(u)) return json(JSON.parse(new URL(u).searchParams.get('ids')).map((id) => PROJECTS.find((p) => p.id === id)).filter(Boolean));
    if (/\/version\/[^/]+$/.test(u)) return json(ALL.find((v) => v.id === u.split('/version/')[1]) ?? null);
    return new Response('nope', { status: 404 });
  };
  return { fetchFn, state };
}

/** An instance on 1.21.1 with: Sodium, Lithium, Entity Culling and Fabric API from Modrinth, a mod copied in by hand,
 *  a mod the player switched off, and Hammer Client's own jar. */
async function setup() {
  const { fetchFn, state } = fakeModrinth();
  const instances = createInstances(createPaths(tmpDir()));
  let instance = instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  const modrinth = createModrinth({ fetchFn, sleep: async () => {} });
  const content = createContent({ modrinth, fetchFn });
  const updates = createUpdates({ content, modrinth });
  for (const [v, p] of [[SODIUM_OLD, 0], [LITHIUM_OLD, 1], [CULLING, 2], [API_OLD, 3]]) await content.installVersion(instance, 'mod', v, PROJECTS[p]);
  const mods = path.join(instance.dir, 'mods');
  fs.writeFileSync(path.join(mods, 'moj-mod-z-internetu.jar'), fabricJar({ id: 'mojmod', name: 'Mój mod', version: '1.0' }));
  fs.writeFileSync(path.join(mods, 'stary-wylaczony.jar.disabled'), fabricJar({ id: 'stary', name: 'Stary', version: '0.1' }));
  fs.writeFileSync(path.join(mods, 'hammer-client.jar'), 'hammer client for 1.21.1');
  const files = () => fs.readdirSync(mods).sort();
  return { instances, instance, content, updates, modrinth, state, files, move: (mc) => (instance = instances.update(instance.id, { mcVersion: mc })) };
}

test('a new game version: the instance remembers where its mods came from – and forgets it when it goes back', async () => {
  const { instances, instance } = await setup();
  assert.equal(instance.contentFrom, undefined);
  assert.equal(versionMove.needsMatching(instance), false);
  let next = instances.update(instance.id, { name: 'Inna nazwa', memoryMb: 4096 });
  assert.equal(next.contentFrom, undefined, 'other changes leave it alone');
  next = instances.update(instance.id, { mcVersion: '26.3' });
  assert.equal(next.contentFrom, '1.21.1|fabric');
  assert.equal(versionMove.needsMatching(next), true);
  next = instances.update(instance.id, { mcVersion: '26.2' });
  assert.equal(next.contentFrom, '1.21.1|fabric', 'still the version the files were made for');
  next = instances.update(instance.id, { mcVersion: '1.21.1' });
  assert.equal(next.contentFrom, null, 'back where the files came from: nothing to match');
  assert.equal(versionMove.needsMatching(next), false);
  next = instances.update(instance.id, { mcVersion: '26.3', loader: 'vanilla' });
  assert.equal(versionMove.needsMatching(next), false, 'vanilla loads no mods');
  next = instances.update(instance.id, { loader: 'quilt' });
  assert.equal(next.contentFrom, '1.21.1|fabric');
  assert.equal(versionMove.needsMatching(next), true);
});

test('matching: a build for the new version replaces the old one, a jar for both stays, the rest is switched off – Hammer Client and switched-off mods untouched', async () => {
  const { instance, move, content, updates, modrinth, state, files } = await setup();
  const moved = move('26.3');
  const res = await versionMove.matchMods({ content, modrinth, updates, instance: moved, now: new Date(2026, 11, 4, 18, 0, 0) });
  assert.deepEqual(state.asked.at(-1), { game: ['26.3'], loaders: ['fabric'] });
  assert.deepEqual(res.updated.sort(), ['Fabric API', 'Sodium']);
  assert.deepEqual(res.disabled.sort(), ['Lithium', 'Mój mod']);
  assert.equal(res.point, '2026-12-04_18-00-00');
  assert.deepEqual(files(), [
    'entityculling-1.12.2.jar',
    'fabric-api-0.169.0+26.3.jar',
    'hammer-client.jar',
    'lithium-0.14.0.jar.disabled',
    'moj-mod-z-internetu.jar.disabled',
    'sodium-0.9.4+mc26.3.jar',
    'stary-wylaczony.jar.disabled',
  ]);
  assert.equal(fs.readFileSync(path.join(moved.dir, 'mods', 'hammer-client.jar'), 'utf8'), 'hammer client for 1.21.1', 'the launcher swaps it itself');
  // The way back: the old builds wait in the restore point.
  assert.deepEqual(updates.points(moved).map((p) => p.entries.map((e) => `${e.title} ${e.old.versionNumber} → ${e.new.versionNumber}`).sort()), [['Fabric API 0.116.0 → 0.169.0', 'Sodium 0.6.0 → 0.9.4']]);
  assert.equal(versionMove.summary(res, '26.3'), 'Mody dopasowane do Minecrafta 26.3: zaktualizowano 2 mody; wyłączono Lithium, Mój mod – nie mają wersji na Minecrafta 26.3 (włączysz je w zakładce Mody, gdy się pojawią).');
  // Run again on the matched folder: nothing left to do.
  const again = await versionMove.matchMods({ content, modrinth, updates, instance: moved });
  assert.deepEqual(again, { updated: [], disabled: [], point: null });
  assert.equal(versionMove.summary(again, '26.3'), null);
});

test('matching: without Modrinth nothing is touched; a build that cannot be downloaded leaves its mod switched off', async () => {
  const { instance, move, content, updates, modrinth, state, files } = await setup();
  const before = files();
  const moved = move('26.3');
  state.offline = true;
  await assert.rejects(versionMove.matchMods({ content, modrinth, updates, instance: moved }), /Modrinth/);
  assert.deepEqual(files(), before);
  state.offline = false;
  state.broken = 'sodium-0.9.4+mc26.3.jar';
  const res = await versionMove.matchMods({ content, modrinth, updates, instance: moved });
  assert.deepEqual(res.updated, ['Fabric API']);
  assert.deepEqual(res.disabled.sort(), ['Lithium', 'Mój mod', 'Sodium']);
  assert.ok(files().includes('sodium-0.6.0+mc1.21.1.jar.disabled'), 'the old build must not start with the new game');
  assert.equal(instance.id, moved.id);
});

test('launch: the first start on the new version matches the mods once, says what it did, and the next start skips it', async () => {
  const { fetchFn, state } = fakeModrinth();
  const events = [];
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'Gracz', accessToken: 't' }) },
    emit: (channel, payload) => events.push({ channel, ...payload }),
    fetchFn,
    clientDir: tmpDir('hc'), // no Hammer Client in this launcher build
    prepareFn: async ({ instance }) => ({ versionId: `fabric-loader-0.20.1-${instance.mcVersion}`, javaPath: '/java/bin/java', javaMajor: 25 }),
    launchFn: async () => {
      child = new EventEmitter();
      child.kill = () => child.emit('exit', 0, null);
      return child;
    },
  });
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  const content = createContent({ modrinth: createModrinth({ fetchFn, sleep: async () => {} }), fetchFn });
  await content.installVersion(instance, 'mod', SODIUM_OLD, PROJECTS[0]);
  await content.installVersion(instance, 'mod', LITHIUM_OLD, PROJECTS[1]);
  s.instances.update(instance.id, { mcVersion: '26.3' });
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
    await s.afterSessions?.();
  };
  // No connection: the start is refused with a clear message, the files stay and the next start tries again.
  state.offline = true;
  await assert.rejects(s.launch(instance.id), /Nie udało się dopasować modów do Minecrafta 26\.3.*mody dla poprzedniej wersji nie uruchomią się w nowej/);
  assert.equal(s.instances.get(instance.id).contentFrom, '1.21.1|fabric');
  state.offline = false;
  await play();
  const mods = fs.readdirSync(path.join(instance.dir, 'mods')).sort();
  assert.deepEqual(mods, ['lithium-0.14.0.jar.disabled', 'sodium-0.9.4+mc26.3.jar']);
  assert.equal(s.instances.get(instance.id).contentFrom, null);
  const toast = events.find((e) => e.channel === 'toast' && /Mody dopasowane/.test(e.text));
  assert.equal(toast?.kind, 'warning');
  assert.match(toast.text, /zaktualizowano 1 mod; wyłączono Lithium/);
  assert.ok(events.some((e) => e.channel === 'game:progress' && /Dopasowanie modów do Minecrafta 26\.3/.test(e.label ?? '')));
  const asked = state.asked.length;
  const toasts = events.filter((e) => e.channel === 'toast').length;
  await play();
  assert.equal(state.asked.length, asked, 'the second start does not ask Modrinth again');
  assert.equal(events.filter((e) => e.channel === 'toast' && /Mody dopasowane/.test(e.text)).length, 1);
  assert.ok(events.filter((e) => e.channel === 'toast').length >= toasts);
});

test('„Nowy Minecraft”: offered for an older release only; moving backs the worlds up first and leaves the mods to the next start; „Nie teraz” closes it for that version', async () => {
  const { writeNbt, tag } = require('../src/main/nbt');
  const clientDir = tmpDir('hc');
  const jars = [['1.21.1', '1.21.1'], ['26.2', '26.2'], ['26.3', '26.3'], ['26.4-rc-1', '26.4-rc-1']];
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.6.0', jars: jars.map(([f, mc]) => ({ file: `hammer-client-${f}.jar`, minecraft: [mc] })) }));
  for (const [f] of jars) fs.writeFileSync(path.join(clientDir, `hammer-client-${f}.jar`), 'jar');
  const RELEASES = [
    { id: '26.3', type: 'release', releaseTime: '2026-09-15T10:00:00+00:00' },
    { id: '26.2', type: 'release', releaseTime: '2026-06-16T10:00:00+00:00' },
    { id: '1.21.1', type: 'release', releaseTime: '2024-08-08T10:00:00+00:00' },
  ];
  const net = { offline: false };
  const versionsApi = {
    minecraftVersions: async ({ snapshots = false } = {}) => {
      if (net.offline) throw new Error('Nie udało się pobrać listy wersji Minecrafta – sprawdź internet i spróbuj ponownie.');
      return snapshots ? [{ id: '26.4-rc-1', type: 'snapshot', releaseTime: '2026-12-03T10:00:00+00:00' }, ...RELEASES] : RELEASES;
    },
    loaderVersions: async () => [{ version: '0.20.1', stable: true }],
  };
  const s = createServices({ root: tmpDir(), config: { brand: 'HammerShop', server: { address: '' } }, accounts: {}, clientDir, versionsApi, fetchFn: async () => Promise.reject(new Error('offline')) });
  const old = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  const world = path.join(old.dir, 'saves', 'Nasz świat');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  fs.writeFileSync(path.join(world, 'level.dat'), writeNbt(Object.assign(tag.compound({ Data: tag.compound({ LevelName: tag.string('Nasz świat'), GameType: tag.int(0), LastPlayed: tag.long(1762790400000n) }) }), { name: '' }), { gzip: true }));
  fs.writeFileSync(path.join(world, 'region', 'r.0.0.mca'), Buffer.alloc(2000));

  assert.deepEqual(await s.instances.newer(old.id), { current: '1.21.1', newest: '26.3' });
  const none = async (data) => s.instances.newer(s.instances.create({ name: 'X', loader: 'fabric', ...data }).id);
  assert.equal(await none({ mcVersion: '26.3' }), null, 'already the newest');
  assert.equal(await none({ mcVersion: '26.4-rc-1' }), null, 'a test version is not offered a release');
  assert.equal(await none({ mcVersion: '1.21.1', loader: 'vanilla' }), null, 'no Hammer Client in vanilla');
  assert.equal(await none({ mcVersion: '1.21.1', hammerClient: false }), null, 'the mod switched off');
  assert.equal(await none({ mcVersion: '1.21.1', modpack: { name: 'Paczka', id: 'abc' } }), null, 'a modpack keeps its version');
  net.offline = true;
  assert.equal(await s.instances.newer(old.id), null, 'no connection: no card');
  net.offline = false;

  s.games.running.set(old.id, { process: { kill() {} }, startedAt: Date.now(), logs: [] });
  await assert.rejects(s.instances.moveToNewest(old.id), /Najpierw zamknij grę/);
  s.games.running.delete(old.id);
  const res = await s.instances.moveToNewest(old.id, { backup: true });
  assert.deepEqual([res.from, res.to, res.backups], ['1.21.1', '26.3', 1]);
  const moved = s.instances.get(old.id);
  assert.deepEqual([moved.mcVersion, moved.contentFrom], ['26.3', '1.21.1|fabric']);
  assert.deepEqual((await s.worlds.listBackups(old.id)).map((b) => b.world), ['Nasz świat']);
  assert.ok(fs.existsSync(path.join(world, 'level.dat')), 'the world itself is untouched – the new game converts it');
  assert.equal(await s.instances.newer(old.id), null);
  await assert.rejects(s.instances.moveToNewest(old.id), /ma już najnowszą wersję Minecrafta/);

  const other = s.instances.create({ name: 'Druga', mcVersion: '26.2', loader: 'quilt' });
  assert.deepEqual(await s.instances.newer(other.id), { current: '26.2', newest: '26.3' });
  const plain = await s.instances.moveToNewest(other.id, { backup: false });
  assert.equal(plain.backups, 0);
  s.instances.update(other.id, { mcVersion: '26.2' });
  s.instances.dismissNewer(other.id, '26.3');
  assert.equal(await s.instances.newer(other.id), null, '„Nie teraz” – until a newer one comes');
});
