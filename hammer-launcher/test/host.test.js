'use strict';

/* „Mój serwer” (src/main/host.js and its parts) without Minecraft: a fake server that talks like the real one. What real
   servers say was read from 1.8.9, 1.16.5, 1.20.1, 1.21.11 and 26.4.1; scripts/check-host.js runs real ones in CI. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { tmpDir, mockFetch } = require('./helpers');
const { createHost, offlineUuid, recommendServerMemory, lanAddress } = require('../src/main/host');
const { createServices } = require('../src/main/services');
const { createHostFiles, LOG4J } = require('../src/main/hostfiles');
const { parseProperties, readFields, cleanFields, writeFields } = require('../src/main/hostprops');
const { meaning, explain, levelOf, plain } = require('../src/main/hostlog');

const ME = { id: '069a79f444e94726a5befca90e38aaf5', name: 'Szef' };
const KOWAL = '61699b2e-d327-4a01-9f1e-0ea8c3f06bc6';
const until = async (fn, ms = 3000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('it did not happen in time');
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** A server that answers its console the way Minecraft does. */
function fakeServer({ boot = true } = {}) {
  const started = [];
  const spawnFn = (java, args, opts) => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), pid: undefined, java, args, cwd: opts.cwd, env: opts.env, heard: [] });
    const say = (text, level = 'INFO') => child.stdout.write(`[12:00:00] [Server thread/${level}]: ${text}\r\n`);
    const over = (code) => setImmediate(() => child.emit('exit', code));
    child.say = say;
    child.over = over;
    child.kill = () => over(1);
    let rest = '';
    child.stdin.on('data', (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        child.heard.push(line);
        if (line === 'stop') {
          say('Stopping the server');
          fs.mkdirSync(path.join(child.cwd, 'world'), { recursive: true });
          fs.writeFileSync(path.join(child.cwd, 'world', 'level.dat'), 'swiat');
          over(0);
        }
        const rule = /^gamerule (\S+)$/.exec(line);
        if (rule) say(rule[1] === 'mobGriefing' ? 'No game rule called' : `Gamerule ${rule[1]} is currently set to: true`);
        if (/^save-all/.test(line)) say('Saved the game');
      }
    });
    if (boot) setImmediate(() => (say('Preparing level "world"'), say('Done (1.234s)! For help, type "help"')));
    started.push(child);
    return child;
  };
  return { spawnFn, started };
}

function setup({ server = fakeServer(), instances = [], fetchFn = mockFetch([]), tunnel = null, extra = {} } = {}) {
  const dir = path.join(tmpDir('host'), 'hosting');
  const events = [];
  const files = {
    versions: async () => ['1.21.8', '1.21.1', '1.20.1'],
    install: async ({ kind, mc, dir: target }) => (fs.mkdirSync(target, { recursive: true }), { jar: 'server.jar', component: 'java-runtime-delta', major: 21, args: ['-Dproba=1'], installed: { key: `${kind}|${mc}`, component: 'java-runtime-delta', major: 21 } }),
  };
  const content = { list: () => [], indexEntry: () => null, setIndexEntry: () => {} };
  const host = createHost({
    dir, content, modrinth: { projects: async () => [] }, files, fetchFn, tunnel,
    instances: { list: () => instances, get: (id) => instances.find((i) => i.id === id) ?? null },
    prepareJava: async () => '/java', owner: () => ME, spawnFn: server.spawnFn, freePort: async () => true, isOurs: async () => false,
    totalMem: 16 * 1024 ** 3, emit: (channel, payload) => events.push([channel, payload]),
    buildInvite: ({ server: s, mc }) => `https://hammerclient.com/join?server=${s}&mc=${mc}`,
    ...extra,
  });
  const make = (more = {}) => host.create({ name: 'Zażółć świat', kind: 'paper', mcVersion: '1.21.1', eula: true, ...more });
  const run = async (id) => {
    await host.start(id);
    await until(() => host.get(id).state === 'running');
    return server.started.at(-1);
  };
  const props = (id) => fs.readFileSync(path.join(dir, id, 'server', 'server.properties'), 'utf8');
  const listOf = (id, name) => JSON.parse(fs.readFileSync(path.join(dir, id, 'server', name), 'utf8'));
  return { host, dir, events, make, run, props, listOf, server };
}

test('host: a new server needs the EULA tick, has the owner on its lists and safe settings', async () => {
  const { host, dir, make, props, listOf } = setup();
  await assert.rejects(make({ eula: false }), /regulamin Minecrafta \(EULA\)/);
  await assert.rejects(make({ name: ' \u0000§ ' }), /Podaj nazwę serwera/);
  await assert.rejects(make({ mcVersion: '1.8.8; rm' }), /Wybierz wersję/);
  await assert.rejects(make({ kind: 'forge' }), /rodzaj serwera/);
  assert.equal(host.list().length, 0, 'nothing is left of a server that was not made');

  const s = await make({ seed: 'hammer', fields: { 'max-players': 500, gamemode: 'creative', cheat: true } });
  assert.deepEqual([s.name, s.kind, s.state, s.whitelist, s.onlineMode, s.maxPlayers, s.world], ['Zażółć świat', 'paper', 'stopped', true, true, 100, false]);
  assert.equal(fs.readFileSync(path.join(dir, s.id, 'server', 'eula.txt'), 'utf8'), 'eula=true\n');
  const text = props(s.id);
  for (const line of ['white-list=true', 'online-mode=true', 'gamemode=creative', 'level-seed=hammer', 'server-port=25565']) assert.ok(text.includes(`${line}\n`), line);
  assert.ok(!text.includes('cheat'), 'only settings the launcher knows');
  assert.match(text, /motd=\\u00a76\\u00a7lZa\\u017c/, 'Polish letters as Java reads them');
  assert.deepEqual(listOf(s.id, 'whitelist.json'), [{ uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', name: 'Szef' }]);
  assert.equal(listOf(s.id, 'ops.json')[0].level, 4);
  // a second one of the same name gets its own folder
  assert.notEqual((await make()).id, s.id);
});

test('host: start → running → players → stop; the console, one server at a time', async () => {
  const { host, events, make, run } = setup();
  const s = await make();
  const other = await make({ name: 'Drugi' });
  const child = await run(s.id);
  assert.equal(child.java, '/java');
  assert.ok(child.args.includes('-Dproba=1') && child.args.includes('-Dfile.encoding=UTF-8') && child.args.includes('-Dstdin.encoding=UTF-8'), 'Polish letters both ways');
  assert.ok(child.args.includes('-Xmx4096M'), 'four of sixteen gigabytes');
  assert.deepEqual(child.args.slice(-3), ['-jar', 'server.jar', 'nogui']);
  await assert.rejects(host.start(other.id), /naraz może działać jeden/);

  child.say('Kowal joined the game');
  child.say('<Kowal> Obcy joined the game'); // a chat line is never the game's sentence
  await until(() => host.get(s.id).players.length);
  assert.deepEqual(host.get(s.id).players.map((p) => p.name), ['Kowal']);
  assert.equal(host.active().id, s.id);
  child.say('System chat: Kowal left the game');
  await until(() => !host.get(s.id).players.length);

  host.command(s.id, '/say Cześć\nop Zly');
  await until(() => child.heard.length);
  assert.deepEqual(child.heard, ['say Cześć op Zly'], 'one line, without the slash');
  assert.ok(host.log(s.id).some((l) => l.line === '> say Cześć op Zly'));

  assert.equal(await host.stop(s.id), true);
  const v = host.get(s.id);
  assert.deepEqual([v.state, v.error, v.world], ['stopped', null, true]);
  assert.equal(host.active(), null);
  await until(() => events.some(([c]) => c === 'host:log'));
  const states = events.filter(([c, p]) => c === 'host:state' && p.id === s.id).map(([, p]) => p.state);
  assert.deepEqual([...new Set(states)], ['stopped', 'preparing', 'starting', 'running', 'stopping']);
});

test('host: a stranger knocks and is let in – by the id the server printed', async () => {
  const { host, events, make, run, listOf } = setup();
  const s = await make();
  const child = await run(s.id);
  child.say(`UUID of player Kowal is ${KOWAL}`);
  child.say('Disconnecting Kowal (/127.0.0.1:44442): You are not white-listed on this server!');
  await until(() => host.get(s.id).knocking.length);
  child.say('Disconnecting Kowal (/127.0.0.1:44443): You are not white-listed on this server!');
  assert.deepEqual(events.filter(([c]) => c === 'host:knock').map(([, p]) => p), [{ id: s.id, name: 'Kowal' }], 'one notice, however often they try');
  const people = await host.person(s.id, 'allow', 'Kowal');
  assert.deepEqual([people.whitelist, people.knocking], [['Kowal', 'Szef'], []]);
  assert.equal(listOf(s.id, 'whitelist.json').find((x) => x.name === 'Kowal').uuid, KOWAL);
  assert.ok(child.heard.includes('whitelist reload'));
  await assert.rejects(host.person(s.id, 'op', 'Zły nick\nstop'), /Nick Minecraft/);
  await host.person(s.id, 'ban', 'Kowal');
  assert.ok(child.heard.includes('ban Kowal'));
  await host.stop(s.id);
});

test('host: a nick typed by hand is looked up at Mojang; without premium accounts the id is made from the nick', async () => {
  const fetchFn = mockFetch([{ match: /lookup\/name\/kowal$/i, json: { id: KOWAL.replace(/-/g, ''), name: 'Kowal' } }, { match: /lookup\/name\/Nikt$/, status: 404, json: {} }]);
  const { host, make, listOf } = setup({ fetchFn });
  const s = await make();
  await host.person(s.id, 'allow', 'kowal');
  assert.deepEqual(listOf(s.id, 'whitelist.json').at(-1), { uuid: KOWAL, name: 'Kowal' }, 'spelled like the account');
  await assert.rejects(host.person(s.id, 'allow', 'Nikt'), /Nie ma konta Minecraft/);

  // „Tylko konta premium” off: everyone already let in gets the id such a server gives them – and back
  host.setSettings(s.id, { fields: { 'online-mode': false } });
  await until(() => listOf(s.id, 'whitelist.json').every((x) => x.uuid[14] === '3'));
  assert.deepEqual(listOf(s.id, 'whitelist.json').map((x) => [x.name, x.uuid]).sort(), [['Kowal', offlineUuid('Kowal')], ['Szef', offlineUuid('Szef')]]);
  assert.equal(listOf(s.id, 'ops.json')[0].uuid, offlineUuid('Szef'));
  host.setSettings(s.id, { fields: { 'online-mode': true } });
  await until(() => listOf(s.id, 'whitelist.json').every((x) => x.uuid[14] === '4'));
  assert.equal(listOf(s.id, 'whitelist.json').find((x) => x.name === 'Kowal').uuid, KOWAL);
  assert.equal(offlineUuid('Obcy'), '6818c01f-209a-39e0-a712-4b0749ef1165', 'the very id a real server printed');
});

test('host: settings – a running server takes what it can at once, the rest waits for the next start', async () => {
  const { host, make, run, props } = setup();
  const s = await make();
  host.setSettings(s.id, { fields: { 'view-distance': 99 } });
  assert.match(props(s.id), /view-distance=32\n/);
  const child = await run(s.id);
  const live = host.setSettings(s.id, { fields: { difficulty: 'hard', 'white-list': false } });
  assert.deepEqual([live.restart, live.fields.difficulty, live.whitelist], [false, 'hard', false]);
  await until(() => child.heard.length >= 2);
  assert.ok(child.heard.includes('difficulty hard') && child.heard.some((x) => /^whitelist off$/.test(x)));
  assert.equal(host.setSettings(s.id, { fields: { motd: 'Nowy opis' }, memoryMb: 2048 }).restart, true);
  assert.doesNotMatch(props(s.id), /Nowy opis/, 'a running server would write over it');
  await host.stop(s.id);
  await run(s.id);
  assert.match(props(s.id), /motd=Nowy opis\n/);
  assert.match(props(s.id), /difficulty=hard\n/);
  assert.ok(!host.get(s.id).restart);
  assert.deepEqual(await host.rules(s.id), { keepInventory: true, daylight: true, weather: true }, 'a rule this version does not have is left out');
  await assert.rejects(host.setRule(s.id, 'rm -rf', true), /Tej zasady nie ma/);
  await host.stop(s.id);
  assert.throws(() => host.setSettings(s.id, { port: 80 }), /od 1024 do 65535/);
});

test('host: a server that stops by itself says why', async () => {
  const server = fakeServer({ boot: false });
  const { host, make } = setup({ server });
  const s = await make();
  await host.start(s.id);
  server.started[0].say('**** FAILED TO BIND TO PORT!', 'WARN');
  server.started[0].over(0);
  await until(() => host.get(s.id).state === 'stopped');
  assert.match(host.get(s.id).error, /^Port 25565 jest zajęty przez inny program/);
  await host.start(s.id);
  assert.equal(host.get(s.id).error, null, 'a new start forgets the old reason');
  server.started[1].over(3);
  await until(() => host.get(s.id).state === 'stopped');
  assert.match(host.get(s.id).error, /\(kod 3\)/);
});

test('host: copies of the world – made while it runs, restored, one a day by itself', async () => {
  let clock = Date.parse('2026-12-24T18:00:00Z');
  const { host, dir, make, run } = setup({ extra: { now: () => clock } });
  const s = await make();
  await assert.rejects(host.backup(s.id), /nie ma jeszcze świata/);
  let child = await run(s.id);
  await host.stop(s.id);
  const level = path.join(dir, s.id, 'server', 'world', 'level.dat');
  assert.equal(fs.readFileSync(level, 'utf8'), 'swiat');
  child = await run(s.id);
  const auto = (await host.backups(s.id)).filter((b) => b.auto);
  assert.equal(auto.length, 1, 'the second start of a server with a world makes the day’s copy');
  const made = await host.backup(s.id);
  assert.deepEqual(child.heard.slice(-3), ['save-off', 'save-all flush', 'save-on'], 'the server keeps its hands off meanwhile');
  await assert.rejects(host.restoreBackup(s.id, made.file), /Najpierw zatrzymaj serwer/);
  await host.stop(s.id);
  fs.writeFileSync(level, 'zepsuty');
  const list = await host.restoreBackup(s.id, made.file);
  assert.equal(fs.readFileSync(level, 'utf8'), 'swiat');
  assert.ok(list.some((b) => b.before), 'the world that was there is in a copy too');
  for (const bad of ['../server.json', 'brak.zip', '']) await assert.rejects(async () => host.restoreBackup(s.id, bad), /Nie ma już takiej kopii/);
  await host.replaceWorld(s.id, { seed: 'nowy' });
  assert.equal(host.get(s.id).world, false);
  clock += 1000;
});

test('host: the version only goes up once there is a world, with a copy first', async () => {
  const { host, make, run } = setup();
  const s = await make();
  await run(s.id);
  await assert.rejects(host.changeVersion(s.id, '1.21.8'), /Najpierw zatrzymaj/);
  await host.stop(s.id);
  await assert.rejects(host.changeVersion(s.id, '1.20.1'), /nie da się cofnąć/);
  await assert.rejects(host.changeVersion(s.id, '9.9.9'), /Nie ma takiej wersji/);
  await host.changeVersion(s.id, '1.21.8');
  assert.equal(host.get(s.id).mcVersion, '1.21.8');
  assert.equal((await host.backups(s.id)).filter((b) => b.before).length, 1);
});

test('host: the public address follows the server, and quitting closes it properly', async () => {
  const calls = [];
  const tunnel = { start: async (port) => calls.push(['start', port]), stop: async () => calls.push(['stop']), view: () => ({ phase: 'online', address: 'ekipa.gl.joinmc.link' }) };
  const { host, make, run } = setup({ tunnel });
  const s = await make();
  assert.equal(host.publicAddress(25565), null);
  const child = await run(s.id);
  assert.deepEqual(calls[0], ['start', 25565]);
  assert.equal(host.publicAddress(25565), 'ekipa.gl.joinmc.link');
  assert.equal(host.publicAddress(25566), null, 'another server of this computer');
  assert.deepEqual(host.invite(s.id), { address: 'ekipa.gl.joinmc.link', link: 'https://hammerclient.com/join?server=ekipa.gl.joinmc.link&mc=1.21.1' });
  assert.equal(host.busy(), true);
  assert.equal(await host.close(), true);
  assert.ok(child.heard.includes('stop'), 'the world is saved');
  assert.deepEqual([host.busy(), calls.at(-1)], [false, ['stop']]);
});

test('host: the server\'s own name goes to friends once it works – and back to the website with the server', async () => {
  const asked = [];
  const srv = { name: 'ekipa.gl.joinmc.link', port: 41234 };
  let known = false;
  let phase = 'online';
  const tunnel = { start: async () => null, stop: async () => null, view: () => ({ phase, address: 'ekipa.gl.joinmc.link' }) };
  const domains = {
    about: async () => ({ domain: 'hammerclient.com', max: 24 }),
    ask: async (method, body) => {
      const fresh = !asked.some(([, name]) => name === body.name);
      if (fresh || method === 'DELETE') asked.push([method, body.name, body.target]);
      return { name: body.name, address: `${body.name}.hammerclient.com`, fresh };
    },
    resolveSrv: async (host) => {
      if (/hammerclient/.test(host) && !known) throw Object.assign(new Error('none'), { code: 'ENOTFOUND' });
      return [srv];
    },
    sleep: () => new Promise((r) => setTimeout(r, 5)),
  };
  const { host, make, run } = setup({ tunnel, extra: { domains } });
  const s = await make({ name: 'Żółty Smok' });
  assert.deepEqual(host.get(s.id).domain, { name: null, address: null, ready: false, waiting: false });
  await run(s.id);
  await until(() => host.get(s.id).domain.waiting);
  assert.deepEqual(asked, [['PUT', 'zolty-smok', 'ekipa.gl.joinmc.link']]);
  assert.equal(host.publicAddress(25565), 'ekipa.gl.joinmc.link', 'not in DNS yet');
  known = true;
  await until(() => host.get(s.id).domain.ready);
  assert.equal(host.publicAddress(25565), 'zolty-smok.hammerclient.com');
  assert.deepEqual(host.invite(s.id), { address: 'zolty-smok.hammerclient.com', link: `https://hammerclient.com/join?server=zolty-smok.hammerclient.com&mc=${s.mcVersion}` });
  assert.equal((await host.setDomain(s.id, 'Nasz Smok')).domain.address, 'nasz-smok.hammerclient.com');
  await until(() => host.get(s.id).domain.ready);
  phase = 'off';
  host.tunnelChanged();
  assert.equal(host.publicAddress(25565), null);
  await host.stop(s.id);
  await host.remove(s.id);
  assert.deepEqual(asked.at(-1), ['DELETE', 'nasz-smok', undefined]);
  await host.close();
});

test('host: a world from a newer game is refused; ids from the window stay inside the folder', async () => {
  const { host, make } = setup();
  await assert.rejects(make({ world: { instanceId: 'brak', folder: 'Swiat' } }), /Wybierz świat z listy/);
  for (const id of ['../x', '', null, 'brak', 'A'.repeat(60)]) assert.throws(() => host.get(id), /Nie ma już takiego serwera/);
});

test('host: memory and the home address', () => {
  const GB = 1024 ** 3;
  assert.deepEqual([4, 8, 16, 32, 64].map((n) => recommendServerMemory(n * GB)), [1536, 2048, 4096, 6144, 6144]);
  const v4 = (address) => [{ family: 'IPv4', internal: false, address }];
  assert.equal(lanAddress({ 'vEthernet (WSL)': v4('172.20.0.1'), 'Wi-Fi': v4('192.168.1.14') }), '192.168.1.14');
  assert.equal(lanAddress({ lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] }), null);
});

test('services: the whole way – a copy of a singleplayer world, „Wejdź na serwer” into the right instance, quitting waits for it', async () => {
  const server = fakeServer();
  const events = [];
  const services = createServices({
    root: tmpDir('launcher'),
    config: { server: { address: '' }, website: 'https://hammerclient.com' },
    accounts: { list: () => [ME], launchAuth: async () => ({ ...ME, accessToken: 'x' }) },
    emit: (channel, payload) => events.push([channel, payload]),
    fetchFn: async () => Promise.reject(new Error('offline')),
    versionsApi: { minecraftVersions: async () => [{ id: '1.21.1' }], loaderVersions: async () => [] },
    hostParts: {
      host: {
        spawnFn: server.spawnFn, freePort: async () => true, isOurs: async () => false, prepareJava: async () => '/java',
        files: { versions: async () => ['1.21.1'], install: async ({ dir }) => (fs.mkdirSync(dir, { recursive: true }), { jar: 'server.jar', component: 'java-runtime-delta', major: 21, args: [], installed: { component: 'java-runtime-delta' } }) },
      },
    },
  });
  services.settings.set({ selectedAccount: ME.id });
  const instance = services.instances.create({ name: 'Survival', mcVersion: '1.21.1', loader: 'vanilla' });
  const world = path.join(instance.dir, 'saves', 'Nasz świat');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  fs.writeFileSync(path.join(world, 'level.dat'), 'x');
  fs.writeFileSync(path.join(world, 'session.lock'), 'x');
  const s = await services.host.create({ name: 'Ekipa', kind: 'vanilla', mcVersion: '1.21.1', eula: true, world: { instanceId: instance.id, folder: 'Nasz świat' } });
  const copied = fs.readdirSync(path.join(services.host.dir(s.id), 'world'));
  assert.ok(copied.includes('level.dat') && !copied.includes('session.lock'), 'a copy the server can open');
  assert.ok(fs.existsSync(path.join(world, 'level.dat')), 'the player keeps their own');
  assert.equal(services.quitWork(), null);

  await services.host.start(s.id);
  await until(() => services.host.get(s.id).state === 'running');
  const info = await services.host.join(s.id);
  assert.match(JSON.stringify(info), /localhost/);
  assert.ok(info.fits.some((i) => i.id === instance.id), 'the instance of the same version is offered');
  assert.ok(events.some(([c, p]) => c === 'host:state' && p.state === 'running'));

  assert.equal(services.quitWork(), 'server');
  assert.deepEqual(await services.beforeQuit(), { waited: true, finished: true });
  assert.deepEqual([server.started[0].heard.at(-1), services.host.active(), services.quitWork()], ['stop', null, null]);
});

/* ── what the console says ── */

test('host log: joins, leaves, the white list and the server being ready – never from the chat', () => {
  const at = (text, head = '[21:59:47] [Server thread/INFO]: ') => meaning(head + text);
  assert.deepEqual(at('Done (9.784s)! For help, type "help"'), { ready: true });
  assert.deepEqual(meaning('[12:00:00 INFO]: Done (3,1s)! For help, type "help"'), { ready: true }, 'Paper');
  assert.deepEqual(meaning('[12:00:00] [Server thread/INFO] (Minecraft) Obcy joined the game'), { joined: 'Obcy' }, 'Fabric');
  assert.deepEqual(meaning('\u001b[93m> [12:00:00 INFO]: Obcy left the game\u001b[0m'.replace('> ', '')), { left: 'Obcy' });
  assert.deepEqual(at('Disconnecting com.mojang.authlib.GameProfile@38fd9bb7[id=6818c01f-209a-39e0-a712-4b0749ef1165,name=Obcy,properties={},legacy=false] (/127.0.0.1:1): You are not white-listed on this server!'), { denied: 'Obcy', uuid: '6818c01f-209a-39e0-a712-4b0749ef1165' });
  for (const text of ['<Zly> Obcy joined the game', '[Zly] Done (1.0s)! For help', '* Zly Obcy left the game', 'Obcy joined the game now']) assert.equal(at(text), null, text);
  assert.equal(meaning('Obcy joined the game'), null, 'a line without the server’s header');
  assert.equal(levelOf('[12:00:00 WARN]: x'), 'warn');
  assert.equal(levelOf('\tat net.minecraft.Foo.bar(Foo.java:1)'), 'error');
  assert.equal(plain('\u001b[31mtekst\u001b[0m'), 'tekst');
  assert.deepEqual(at('§eObcy joined the game'), { joined: 'Obcy' }, 'Paper 1.12 leaves the game’s colour codes in');
  assert.equal(at('<Zly§f> §eObcy joined the game'), null);
  assert.equal(plain('[§fServer§f] §f§fZażółć§f §fjaźń'), '[Server] Zażółć jaźń');
  assert.match(explain(['java.lang.OutOfMemoryError: Java heap space']), /skończyła się pamięć/);
  assert.equal(explain(['wszystko dobrze']), null);
});

test('server.properties: only the lines that change are touched, old versions get their numbers', () => {
  const props = parseProperties('#Minecraft server properties\nmotd=A\\u0105 \\: b\ncustom-thing=zostaje\ndifficulty=1\n');
  assert.equal(props.get('motd'), 'Aą : b');
  writeFields(props, cleanFields({ difficulty: 'hard', motd: 'x\u0000y\nz', 'max-players': 'abc', hardcore: 'yes' }), '1.8.9');
  assert.equal(props.text(), '#Minecraft server properties\nmotd=x y\\nz\ncustom-thing=zostaje\ndifficulty=3\nhardcore=false\n');
  assert.equal(readFields(props, '1.8.9').difficulty, 'hard');
  const now = parseProperties('');
  writeFields(now, cleanFields({ pvp: false, difficulty: 'easy' }), '26.4.1');
  assert.equal(now.text(), 'difficulty=easy\n', 'pvp is a game rule there');
});

/* ── the files ── */

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

test('host files: Paper – the newest stable build with its checksum, a test build only when there is nothing else', async () => {
  const jar = Buffer.from('paper jar');
  const build = (id, channel, sum = sha256(jar)) => ({ id, channel, downloads: { 'server:default': { url: `https://fill-data.papermc.io/v1/objects/x/paper-${id}.jar`, size: jar.length, checksums: { sha256: sum } } } });
  let builds = [build(7, 'BETA'), build(6, 'STABLE'), build(5, 'STABLE')];
  const fetchFn = mockFetch([
    { match: /projects\/paper$/, json: { versions: { '1.21': ['1.21.8', '1.21.8-rc1', '1.21.1'], '26.4': ['26.4'], '1.7': ['1.7.10'], '1.8': ['1.8.8'] } } },
    { match: /versions\/[\d.]+\/builds$/, json: () => builds },
    { match: /version_manifest/, json: { versions: [{ id: '1.21.8', url: 'https://piston-meta.mojang.com/a.json' }, { id: '1.16.5', url: 'https://piston-meta.mojang.com/a.json' }] } },
    { match: /a\.json$/, json: { downloads: { server: { url: 'https://piston-data.mojang.com/server.jar', sha1: sha1(jar), size: jar.length } }, javaVersion: { component: 'java-runtime-delta', majorVersion: 21 } } },
    { match: /paper-\d+\.jar$/, body: jar },
  ]);
  const dir = tmpDir('paper');
  const files = createHostFiles({ fetchFn, versionsApi: {} });
  assert.deepEqual(await files.versions('paper'), ['26.4', '1.21.8', '1.21.1', '1.8.8']);
  const got = await files.install({ kind: 'paper', mc: '1.21.8', dir });
  assert.deepEqual([got.jar, got.component, got.installed.build, got.installed.beta, got.args], ['paper.jar', 'java-runtime-delta', 6, false, []]);
  assert.equal(fs.readFileSync(path.join(dir, 'paper.jar'), 'utf8'), 'paper jar');
  const before = fetchFn.calls.length;
  await files.install({ kind: 'paper', mc: '1.21.8', dir, have: got.installed });
  assert.equal(fetchFn.calls.length, before, 'what is there is not downloaded again');

  builds = [build(9, 'ALPHA')];
  const early = await createHostFiles({ fetchFn, versionsApi: {} }).install({ kind: 'paper', mc: '1.21.8', dir: tmpDir('paper') });
  assert.equal(early.installed.beta, true);
  builds = [build(9, 'STABLE', sha256('inny plik'))];
  const bad = tmpDir('paper');
  await assert.rejects(createHostFiles({ fetchFn, versionsApi: {} }).install({ kind: 'paper', mc: '1.21.8', dir: bad }));
  assert.ok(!fs.existsSync(path.join(bad, 'paper.jar')), 'a file with another checksum never stays');
});

test('host files: Log4Shell – a server of 1.8 – 1.16 never starts without Mojang’s settings', async () => {
  const jar = Buffer.from('serwer');
  const fetchFn = mockFetch([
    { match: /version_manifest/, json: { versions: [{ id: '1.16.5', url: 'https://piston-meta.mojang.com/a.json' }] } },
    { match: /a\.json$/, json: { downloads: { server: { url: 'https://piston-data.mojang.com/server.jar', sha1: sha1(jar), size: jar.length } }, javaVersion: { component: 'jre-legacy', majorVersion: 8 } } },
    { match: /server\.jar$/, body: jar },
    { match: /log4j2_112-116\.xml$/, body: 'podmieniony plik' },
  ]);
  const dir = tmpDir('log4j');
  await assert.rejects(createHostFiles({ fetchFn, versionsApi: {} }).install({ kind: 'vanilla', mc: '1.16.5', dir }), 'the settings are checked by their checksum');
  assert.ok(fetchFn.calls.some((c) => c.url.includes(LOG4J.mid.sha1)));
  // Paper below 1.12: its console would fall silent, and its last builds carry their own fix
  const old = await createHostFiles({ fetchFn: mockFetch([
    { match: /version_manifest/, json: { versions: [{ id: '1.8.8', url: 'https://piston-meta.mojang.com/a.json' }] } },
    { match: /a\.json$/, json: { downloads: { server: { url: 'https://piston-data.mojang.com/server.jar', sha1: sha1(jar), size: jar.length } }, javaVersion: { component: 'jre-legacy', majorVersion: 8 } } },
    { match: /builds$/, json: [{ id: 445, channel: 'STABLE', downloads: { 'server:default': { url: 'https://fill-data.papermc.io/v1/objects/x/paper.jar', size: jar.length, checksums: { sha256: sha256(jar) } } } }] },
    { match: /paper\.jar$/, body: jar },
  ]), versionsApi: {} }).install({ kind: 'paper', mc: '1.8.8', dir: tmpDir('log4j') });
  assert.deepEqual(old.args, ['-Dlog4j2.formatMsgNoLookups=true']);
});
