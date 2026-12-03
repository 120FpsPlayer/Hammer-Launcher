'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { createServices } = require('../src/main/services');
const { writeNbt, tag } = require('../src/main/nbt');
const { tmpDir, mockFetch } = require('./helpers');

function setup(extra = {}) {
  const events = [];
  const trashed = [];
  const services = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { launchAuth: async () => Promise.reject(new Error('Zaloguj się kontem Microsoft.')) },
    emit: (channel, payload) => events.push({ channel, ...payload }),
    trash: async (target) => {
      trashed.push(target);
      fs.rmSync(target, { recursive: true, force: true });
    },
    ...extra,
  });
  const instance = services.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  const world = path.join(instance.dir, 'saves', 'Nasz świat');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  const level = Object.assign(tag.compound({ Data: tag.compound({ LevelName: tag.string('Nasz świat'), GameType: tag.int(0), LastPlayed: tag.long(1762790400000n) }) }), { name: '' });
  fs.writeFileSync(path.join(world, 'level.dat'), writeNbt(level, { gzip: true }));
  fs.writeFileSync(path.join(world, 'region', 'r.0.0.mca'), Buffer.alloc(2000));
  const running = (on = true) => (on ? services.games.running.set(instance.id, { process: { kill() {} }, startedAt: Date.now(), logs: [] }) : services.games.running.delete(instance.id));
  return { services, instance, events, trashed, world, running };
}

test('services: server list and worlds of an instance, world removal through the trash', async () => {
  const { services, instance, trashed, world } = setup();
  assert.deepEqual(services.servers.add(instance.id, { name: 'HammerShop', address: 'mc.hammershop.pl' }).map((s) => s.address), ['mc.hammershop.pl']);
  assert.deepEqual(services.servers.list(instance.id).map((s) => s.name), ['HammerShop']);
  assert.throws(() => services.servers.list('nie-ma'), /Nie ma takiej instancji/);
  assert.throws(() => services.servers.add(instance.id, null), /Podaj poprawny adres/);
  assert.deepEqual((await services.worlds.list(instance.id)).map((w) => [w.folder, w.gameMode]), [['Nasz świat', 'Przetrwanie']]);
  assert.equal(services.worlds.dir(instance.id, 'Nasz świat'), world);
  assert.throws(() => services.worlds.dir(instance.id, '../mods'), /Nieprawidłowa nazwa świata/);
  assert.equal(await services.worlds.remove(instance.id, 'Nasz świat'), true);
  assert.deepEqual(trashed, [world]);
  assert.deepEqual(await services.worlds.list(instance.id), []);
});

test('services: a world backup reports progress in the sidebar and the bar always ends', async () => {
  const { services, instance, events, trashed } = setup();
  const made = await services.worlds.backup(instance.id, 'Nasz świat');
  const progress = events.filter((e) => e.channel === 'task:progress');
  assert.ok(progress.length >= 1);
  assert.deepEqual(progress.at(-1), { channel: 'task:progress', label: 'Kopia zapasowa: Nasz świat', done: 1, total: 1 });
  assert.deepEqual((await services.worlds.listBackups(instance.id)).map((b) => b.file), [made.file]);
  assert.deepEqual(await services.worlds.restoreBackup(instance.id, made.file), { folder: 'Nasz świat (2)' });
  events.length = 0;
  await assert.rejects(services.worlds.restoreBackup(instance.id, 'nie-ma.zip'), /Nie ma już takiej kopii/);
  await assert.rejects(services.worlds.backup(instance.id, 'Nie ma'), /Nie ma już takiego świata/);
  assert.deepEqual(events, [], 'a task that fails before it starts shows no bar');
  // A restore that fails half-way (the second file has a wrong checksum) still closes the bar it opened.
  const zip = new AdmZip();
  zip.addFile('W/a.bin', Buffer.alloc(40_000, 1));
  zip.addFile('W/level.dat', Buffer.from('level'));
  const bytes = zip.toBuffer();
  const central = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  bytes.writeUInt32LE(0xdeadbeef, bytes.indexOf(central, bytes.indexOf(central) + 4) + 16);
  fs.writeFileSync(path.join(instance.dir, 'backups', 'zepsuta.zip'), bytes);
  await assert.rejects(services.worlds.restoreBackup(instance.id, 'zepsuta.zip'), /sumę kontrolną/);
  assert.ok(events.length >= 2);
  assert.deepEqual(events.at(-1), { channel: 'task:progress', label: 'Przywracanie świata z kopii', done: 1, total: 1 });
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'saves')).sort(), ['Nasz świat', 'Nasz świat (2)'], 'and leaves no half-restored world');
  await services.worlds.removeBackup(instance.id, made.file);
  assert.deepEqual(trashed.map((p) => path.basename(p)), [made.file]);
});

test('services: nothing is changed under a running game', async () => {
  const { services, instance, running, world } = setup();
  running();
  await assert.rejects(services.worlds.remove(instance.id, 'Nasz świat'), /Najpierw zamknij grę/);
  await assert.rejects(services.worlds.rename(instance.id, 'Nasz świat', 'Inna'), /Najpierw zamknij grę/);
  await assert.rejects(services.worlds.backup(instance.id, 'Nasz świat'), /Najpierw zamknij grę/);
  await assert.rejects(services.worlds.restoreBackup(instance.id, 'x.zip'), /Najpierw zamknij grę/);
  assert.throws(() => services.repairInstance(instance.id), /Najpierw zamknij grę/);
  await assert.rejects(services.cleanup.apply(['cache']), /Najpierw zamknij grę/);
  assert.ok(fs.existsSync(world));
  // Looking is always fine.
  assert.equal((await services.worlds.list(instance.id)).length, 1);
  assert.deepEqual(await services.cleanup.plan(), { total: 0, groups: [] });
  running(false);
  assert.equal((await services.worlds.rename(instance.id, 'Nasz świat', 'Inna')).name, 'Inna');
  fs.mkdirSync(services.paths.cache, { recursive: true });
  fs.writeFileSync(path.join(services.paths.cache, 'x.part'), 'abc');
  assert.deepEqual(await services.cleanup.apply(['cache']), { freed: 3, removed: 1, failed: 0 });
  assert.equal((await services.cleanup.usage()).instances[0].id, instance.id);
});

test('services: while a world is being backed up the game cannot start and the world cannot be changed', async () => {
  const { services, instance, world } = setup();
  fs.writeFileSync(path.join(world, 'region', 'r.1.0.mca'), Buffer.alloc(3_000_000, 1));
  const backup = services.worlds.backup(instance.id, 'Nasz świat');
  await assert.rejects(services.launch(instance.id), /Poczekaj, aż launcher skończy kopię zapasową/);
  await assert.rejects(services.worlds.remove(instance.id, 'Nasz świat'), /Poczekaj, aż skończy się kopia/);
  await assert.rejects(services.worlds.backup(instance.id, 'Nasz świat'), /Poczekaj, aż skończy się kopia/);
  const made = await backup;
  assert.ok(made.size > 0);
  await assert.rejects(services.launch(instance.id), /Zaloguj się kontem Microsoft/, 'free again once the backup is done');
});

test('services: "Napraw instancję" asks for a fresh loader install and a full file check on the next start', () => {
  const { services, instance } = setup();
  services.instances.patchInternal(instance.id, { versionId: 'fabric-loader-0.16.9-1.21.1', installedFor: '1.21.1|fabric|', optimizedFor: '1.21.1|fabric', playTimeMs: 5000 });
  const fixed = services.repairInstance(instance.id);
  assert.deepEqual([fixed.versionId, fixed.installedFor, fixed.verifyFiles], [null, null, true]);
  assert.deepEqual([fixed.name, fixed.mcVersion, fixed.loader, fixed.optimizedFor, fixed.playTimeMs], ['Hammer', '1.21.1', 'fabric', '1.21.1|fabric', 5000], 'nothing else changes');
  assert.equal(services.instances.get(instance.id).verifyFiles, true, 'saved in instance.json');
  // The installer clears the flag with `verifyFiles: undefined` once the check is done.
  assert.equal('verifyFiles' in services.instances.patchInternal(instance.id, { verifyFiles: undefined }), false);
  assert.throws(() => services.repairInstance('nie-ma'), /Nie ma takiej instancji/);
});

test('services: launching on a server or in a world checks what the window sent before anything starts', async () => {
  const { services, instance } = setup();
  await assert.rejects(services.launch(instance.id, { server: 'to nie adres' }), /Podaj poprawny adres serwera/);
  await assert.rejects(services.launch(instance.id, { server: 'x.pl; rm -rf' }), /Podaj poprawny adres serwera/);
  await assert.rejects(services.launch(instance.id, { world: '../../etc' }), /Nieprawidłowa nazwa świata/);
  await assert.rejects(services.launch(instance.id, { world: 'Nie ma takiego' }), /Nie ma już takiego świata/);
  // A refused start leaves the instance free: the next try gets as far as the login.
  await assert.rejects(services.launch(instance.id, { world: 'Nasz świat' }), /Zaloguj się kontem Microsoft/);
  await assert.rejects(services.launch(instance.id, { server: 'mc.hammershop.pl:25565' }), /Zaloguj się kontem Microsoft/);
});

test('services: "Wyślij logi" sends the log of the last game, or the game\'s latest.log after a restart', async () => {
  const fetchFn = mockFetch([{ match: /api\.mclo\.gs\/1\/log$/, json: { success: true, id: 'abc', url: 'https://mclo.gs/abc' } }]);
  const { services, instance, running } = setup({ fetchFn });
  await assert.rejects(services.shareLog(instance.id), /Nie ma jeszcze żadnych logów/);
  fs.mkdirSync(path.join(instance.dir, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'logs', 'latest.log'), '[main/INFO]: from latest.log --accessToken SECRET123\n');
  assert.deepEqual(await services.shareLog(instance.id), { url: 'https://mclo.gs/abc', id: 'abc' });
  assert.equal(new URLSearchParams(fetchFn.calls.at(-1).init.body).get('content'), '[main/INFO]: from latest.log --accessToken <ukryty token>\n');
  running();
  services.games.running.get(instance.id).logs.push({ line: '[Render thread/INFO]: live line 1' }, { line: '[Render thread/ERROR]: live line 2' });
  await services.shareLog(instance.id);
  assert.equal(new URLSearchParams(fetchFn.calls.at(-1).init.body).get('content'), '[Render thread/INFO]: live line 1\n[Render thread/ERROR]: live line 2');
  await assert.rejects(services.shareLog('nie-ma'), /Nie ma takiej instancji/);
});

/** A folder that stands for the official Minecraft's game folder, with two servers on its list. */
function officialFolder() {
  const dir = tmpDir();
  const root = Object.assign(tag.compound({ servers: tag.list('compound', [tag.compound({ name: tag.string('Hypixel'), ip: tag.string('mc.hypixel.net') }), tag.compound({ name: tag.string('HammerShop'), ip: tag.string('mc.hammershop.pl') })]) }), { name: '' });
  fs.writeFileSync(path.join(dir, 'servers.dat'), writeNbt(root));
  return dir;
}

test('services: the servers of the official Minecraft are added to an instance once, and on request', () => {
  const officialDir = officialFolder();
  const { services, instance, events } = setup({ officialDir });
  services.servers.add(instance.id, { name: 'Mój', address: 'moj.serwer.pl' });

  assert.deepEqual(services.servers.official(), { available: true });
  // First look at the list: the official servers join the instance's own one.
  assert.deepEqual(services.servers.list(instance.id).map((s) => s.address), ['moj.serwer.pl', 'mc.hypixel.net', 'mc.hammershop.pl']);
  assert.match(events.find((e) => e.channel === 'toast')?.text ?? '', /Dodano 2 serwery z Twojego Minecrafta/);
  assert.equal(services.instances.get(instance.id).serversImported, true);

  // Only once: a server the player removes does not come back by itself…
  services.servers.remove(instance.id, 1, 'mc.hypixel.net');
  assert.deepEqual(services.servers.list(instance.id).map((s) => s.address), ['moj.serwer.pl', 'mc.hammershop.pl']);
  assert.equal(events.filter((e) => e.channel === 'toast').length, 1);
  // …but the button brings it back.
  const result = services.servers.importOfficial(instance.id);
  assert.deepEqual([result.added, result.skipped, result.servers.map((s) => s.address)], [1, 1, ['moj.serwer.pl', 'mc.hammershop.pl', 'mc.hypixel.net']]);
});

test('services: without an official Minecraft nothing is imported and the button explains why', () => {
  const none = setup(); // no folder configured (tests, live check)
  assert.deepEqual(none.services.servers.official(), { available: false });
  assert.deepEqual(none.services.servers.list(none.instance.id), []);
  assert.throws(() => none.services.servers.importOfficial(none.instance.id), /Nie znalazłem listy serwerów zwykłego Minecrafta/);

  const missing = setup({ officialDir: path.join(tmpDir(), '.minecraft') }); // configured, but the game was never installed
  assert.deepEqual(missing.services.servers.official(), { available: false });
  assert.deepEqual(missing.services.servers.list(missing.instance.id), []);
  assert.equal(missing.services.instances.get(missing.instance.id).serversImported, undefined, 'it is tried again once the game exists');
  assert.equal(missing.events.filter((e) => e.channel === 'toast').length, 0);
});

/**
 * Holds every file copy of „Duplikuj” until the test lets them go – a big instance on a slow disk. `started` resolves
 * at the first file. Returns { started, release, restore }.
 */
function slowCopy() {
  const fsp = require('node:fs/promises');
  const real = fsp.copyFile;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let begin;
  const started = new Promise((resolve) => (begin = resolve));
  fsp.copyFile = async (from, to) => {
    begin();
    await gate;
    return real(from, to);
  };
  return { started, release, restore: () => (fsp.copyFile = real) };
}

test('services: „Duplikuj” copies in the background – the copy is marked, one copy at a time, never under a running game', async () => {
  const { services, instance, events, running } = setup();
  for (const [rel, body] of Object.entries({ 'mods/sodium.jar': 'jar', 'config/sodium.json': '{}', '.hammer/content.json': '{}', 'logs/latest.log': 'log', 'crash-reports/crash-1.txt': 'crash', 'backups/Nasz świat-2026-11-10_18-05.zip': 'zip', 'screenshots/2026-11-10_18.05.33.png': 'png', '.hammer/przywracanie/2026-11-11_14-05-33/manifest.json': '{}', '.hammer/benchmarks.json': '[]' })) {
    fs.mkdirSync(path.dirname(path.join(instance.dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(instance.dir, rel), body);
  }
  // The game runs: nothing is copied.
  running();
  await assert.rejects(services.instances.duplicate(instance.id), /^Error: Najpierw zamknij grę/);
  running(false);
  assert.equal(services.instances.list().length, 1);

  const slow = slowCopy();
  let copy = null;
  try {
    const job = services.instances.duplicate(instance.id);
    assert.ok(job instanceof Promise, 'the window is not held while files are copied');
    await slow.started;
    // The copy is on the list at once, marked – and nothing can start, change, copy or remove it yet.
    const listed = services.instances.list().find((i) => i.id !== instance.id);
    assert.deepEqual([listed.name, listed.pending], ['Hammer (kopia)', 'copy']);
    assert.deepEqual(events.filter((e) => e.channel === 'instances:changed').map((e) => e.instanceId), [listed.id]);
    await assert.rejects(services.launch(listed.id), /Ta instancja jeszcze się kopiuje – poczekaj, aż launcher skończy\./);
    assert.throws(() => services.whenIdle(listed.id, 'instancja jest właśnie w użyciu'), /jeszcze się kopiuje/);
    assert.throws(() => services.instances.remove(listed.id), /jeszcze się kopiuje/);
    assert.throws(() => services.instances.update(listed.id, { name: 'Inna' }), /jeszcze się kopiuje/);
    await assert.rejects(services.instances.duplicate(listed.id), /jeszcze się kopiuje/);
    // A second click on „Duplikuj” makes no second copy; the original is not started in the middle of it either.
    await assert.rejects(services.instances.duplicate(instance.id), /Ta instancja jest już kopiowana/);
    await assert.rejects(services.launch(instance.id), /Poczekaj, aż launcher skończy kopiować tę instancję/);
    assert.throws(() => services.whenIdle(instance.id, 'instancja jest właśnie w użyciu'), /Poczekaj, aż launcher skończy kopiować tę instancję/);
    slow.release();
    copy = await job;
  } finally {
    slow.restore();
  }
  assert.equal(copy.name, 'Hammer (kopia)');
  assert.equal(services.instances.list().find((i) => i.id === copy.id).pending, undefined, 'done: an instance like any other');
  assert.equal(services.instances.get(copy.id).unfinished, undefined);
  // What the copy needs is there; what tells the story of the original stays with it.
  const has = (rel) => fs.existsSync(path.join(copy.dir, rel));
  assert.deepEqual(['mods/sodium.jar', 'config/sodium.json', '.hammer/content.json', 'saves/Nasz świat/level.dat', 'saves/Nasz świat/region/r.0.0.mca'].filter((rel) => !has(rel)), []);
  assert.deepEqual(['logs', 'crash-reports', 'backups', 'screenshots', '.hammer/przywracanie', '.hammer/benchmarks.json'].filter(has), []);
  assert.ok(fs.existsSync(path.join(instance.dir, 'backups', 'Nasz świat-2026-11-10_18-05.zip')), 'the original keeps everything');
  // The bar in the sidebar follows the copy (bytes) and always ends at 100 %.
  const bar = events.filter((e) => e.channel === 'task:progress' && e.scope === 'copy');
  assert.ok(bar.length >= 2);
  assert.deepEqual(bar.at(-1), { channel: 'task:progress', scope: 'copy', instanceId: copy.id, label: 'Kopiowanie instancji „Hammer”', done: 1, total: 1 });
  assert.deepEqual(events.filter((e) => e.channel === 'instances:changed').map((e) => e.instanceId), [copy.id, copy.id]);
  // Free again: the original starts (as far as the login) and can be copied once more.
  await assert.rejects(services.launch(instance.id), /Zaloguj się kontem Microsoft/);
  await assert.rejects(services.launch(copy.id), /Zaloguj się kontem Microsoft/);
  assert.equal((await services.instances.duplicate(instance.id)).name, 'Hammer (kopia)');
});

test('services: a copy or modpack install cut off by closing the launcher is removed at the next start', () => {
  const { services, instance } = setup();
  const root = path.dirname(services.paths.instances);
  // What a launcher closed in the middle leaves: the instance with its mark, half of the files.
  const half = services.instances.create({ name: 'Hammer (kopia)', mcVersion: '1.21.1', loader: 'fabric' }, { unfinished: 'copy' });
  const pack = services.instances.create({ name: 'Paczka', mcVersion: '1.21.1', loader: 'fabric' }, { unfinished: 'modpack' });
  fs.writeFileSync(path.join(half.dir, 'mods', 'polowa.jar'), 'ja');
  const next = createServices({ root, config: { brand: 'HammerShop' }, accounts: {} });
  assert.deepEqual(next.instances.list().map((i) => i.id), [instance.id]);
  assert.ok(!fs.existsSync(half.dir) && !fs.existsSync(pack.dir), 'nothing of them is left on the disk');
});

test('capes: a player without Hammer+ and without a cape never sends the sign-in token to the website', async () => {
  const { loadCapes } = require('../src/main/capes');
  const free = loadCapes().find((c) => c.free)?.id;
  assert.ok(free, 'the launcher ships at least one free cape');
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', token: new Headers(init.headers ?? {}).get('x-minecraft-token'), body: init.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ cape: null }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const account = 'a'.repeat(32);
  const { services } = setup({
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', shopApi: 'https://hammerclient.com', server: { address: '' } },
    accounts: { launchAuth: async () => ({ id: account, name: 'Gracz', accessToken: 'sekret-logowania' }) },
    fetchFn,
  });
  const capeCalls = () => calls.filter((c) => /\/api\/launcher\/cape$/.test(c.url));

  // A fresh install, nothing worn: the switch moves, a game starts – there is nothing to tell anyone.
  await services.plus.setCapeOn(true);
  await services.plus.setCape('');
  assert.deepEqual(capeCalls(), [], 'no request, so no token leaves the computer');

  // A free cape is put on: now other players have to hear about it, and the sign-in proves whose cape it is.
  await services.plus.setCape(free);
  assert.equal(capeCalls().length, 1);
  assert.deepEqual([capeCalls()[0].method, capeCalls()[0].token, capeCalls()[0].body], ['PUT', 'sekret-logowania', { cape: free }]);
  await services.plus.setCape(free);
  assert.equal(capeCalls().length, 1, 'the same cape is said once');

  // …and taking it off is said too, so nobody keeps seeing it.
  await services.plus.setCape('');
  assert.equal(capeCalls().length, 2);
  assert.deepEqual(capeCalls()[1].body, { cape: null });
});
