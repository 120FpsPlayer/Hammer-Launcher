'use strict';

/* „Graj ze znajomymi” (src/main/lan.js): the address e4mc gives a world opened to LAN, read from the game's output;
   the invitation made from it; e4mc and its dependencies put into an instance – or a clear Polish „no” – and the state
   gone again when the game ends. Modrinth is a stand-in modelled on the real listing of e4mc (checked 2026-12-03). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createLan, parseLine, inviteFor, worldName, E4MC } = require('../src/main/lan');
const { parseInvite, cleanInvite } = require('../src/main/invite');
const { GameManager } = require('../src/main/launch');
const { createModrinth } = require('../src/main/modrinth');
const { createContent } = require('../src/main/content');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { createServices } = require('../src/main/services');
const { tmpDir, fabricJar, mrVersion } = require('./helpers');

/* ── what the game writes ── */

// As the launcher's log reader (launch.js) turns the game's XML log into lines – e4mc 6.2.3 on Fabric 1.21.1.
const REAL = {
  logger: '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: tender-jazz.us.e4mc.link',
  loggerNio: '[14:05:12] [Netty Client IO #1/INFO]: Domain assigned: quiet-moss.eu.e4mc.link',
  // Forge's own text log (logs/latest.log, and the console of a game without the XML layout): logger name in brackets.
  forge: '[03Dec2026 14:05:12.345] [Netty Client IO #0/INFO] [e4mc/]: Domain assigned: brave-otter.e4mc.link',
  chat: '[14:05:12] [Render thread/INFO]: [System] [CHAT] Local game hosted on domain [tender-jazz.us.e4mc.link] (Click here to stop)',
  chatOld: '[14:05:12] [Render thread/INFO]: [CHAT] Local game hosted on domain [old-pine.e4mc.link] (Click here to stop)',
  serving: '[14:05:10] [Server thread/INFO]: Started serving on 51234',
  stop: '[14:30:00] [Server thread/INFO]: Stopping server',
  leave: '[14:30:00] [Render thread/INFO]: Stopping singleplayer server as player logged out',
  stopped: '[14:20:00] [Render thread/INFO]: [System] [CHAT] Local game no longer publicly hosted',
};

test('parseLine: the lines e4mc and the game really write', () => {
  assert.deepEqual(parseLine(REAL.logger), { domain: 'tender-jazz.us.e4mc.link', from: 'log' });
  assert.deepEqual(parseLine(REAL.loggerNio), { domain: 'quiet-moss.eu.e4mc.link', from: 'log' });
  assert.deepEqual(parseLine(REAL.forge), { domain: 'brave-otter.e4mc.link', from: 'log' });
  assert.deepEqual(parseLine(REAL.chat), { domain: 'tender-jazz.us.e4mc.link', from: 'chat' });
  assert.deepEqual(parseLine(REAL.chatOld), { domain: 'old-pine.e4mc.link', from: 'chat' }, 'before 1.19 chat had no [System] tag');
  assert.deepEqual(parseLine(REAL.serving), { serving: true });
  for (const line of [REAL.stop, REAL.leave]) assert.deepEqual(parseLine(line), { stopped: 'world' }, line);
  assert.deepEqual(parseLine(REAL.stopped), { stopped: 'e4mc' });
  // Tolerant where it costs nothing: colours, case, spaces at the end, a port, a header without the date.
  assert.deepEqual(parseLine(`\x1b[32m${REAL.logger.replace('tender-jazz.us.e4mc.link', 'Tender-Jazz.US.e4mc.LINK')}\x1b[0m  `), { domain: 'tender-jazz.us.e4mc.link', from: 'log' });
  assert.deepEqual(parseLine('[Netty Epoll Client IO #0/INFO]: Domain assigned: xyz.e4mc.link'), { domain: 'xyz.e4mc.link', from: 'log' });
  assert.deepEqual(parseLine('[14:05:12 INFO]: Domain assigned: relay.example.net:25570'), { domain: 'relay.example.net:25570', from: 'log' });
  assert.deepEqual(parseLine('[14:05:12] [Render thread/INFO]: [System] [CHAT] Local game hosted on domain [xyz.e4mc.link]'), { domain: 'xyz.e4mc.link', from: 'chat' });
});

test('parseLine: junk, chat of other players and look-alikes are not an address', () => {
  const junk = [
    '',
    null,
    'Domain assigned: evil.example.com', // no log header: a continuation line or plain text
    '[14:05:12] [Render thread/INFO]: [CHAT] <Steve> Domain assigned: evil.example.com',
    '[14:05:12] [Render thread/INFO]: [System] [CHAT] Domain assigned: evil.example.com',
    '[14:05:12] [Render thread/INFO]: [CHAT] <Steve> Local game hosted on domain [evil.example.com]',
    '[14:05:12] [Render thread/INFO]: Connecting to Domain assigned: evil.example.com',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: evil.example.com and more',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: https://evil.example.com/x',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: bad_host!.com',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: localhost',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: 192.168.1.10',
    '[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: xyz.e4mc.link:99999',
    '[14:05:12] [Render thread/INFO]: [System] [CHAT] Local game hosted on domain [hidden, click to copy] (Click here to stop)',
    `[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: ${'a'.repeat(700)}.e4mc.link`,
    '[14:05:12] [Render thread/INFO]: [CHAT] Started serving on 25565',
    '[14:05:12] [Render thread/WARN]: Started serving on the moon',
    '[14:05:12] [Render thread/INFO]: Loaded 1290 recipes',
    'java.lang.IllegalStateException: Domain assigned: evil.example.com',
    '\tat link.e4mc.QuiclimeSession.channelRead0(QuiclimeSession.java:120)',
  ];
  for (const line of junk) assert.equal(parseLine(line), null, String(line));
});

/* ── the invitation ── */

test('the invitation: <website>/join with the domain, „Świat gracza <nick>”, the game version and loader', () => {
  const link = inviteFor({ domain: 'xyz.e4mc.link', mc: '1.21.1', loader: 'fabric', player: 'Steve' }, { website: 'https://hammerclient.com/' });
  assert.equal(link, 'https://hammerclient.com/join?server=xyz.e4mc.link&name=%C5%9Awiat+gracza+Steve&mc=1.21.1&loader=fabric');
  // The friend's launcher reads it like any invitation – the e4mc domain is an ordinary server address there.
  assert.deepEqual(parseInvite(link), { server: 'xyz.e4mc.link', name: 'Świat gracza Steve', mc: '1.21.1', loader: 'fabric', pack: null, icon: null });
  assert.equal(cleanInvite({ server: 'tender-jazz.us.e4mc.link:25565' }).server, 'tender-jazz.us.e4mc.link:25565');
  // No https website: the launcher's own link. No nick: no name. A nick is only letters, digits and _.
  assert.equal(inviteFor({ domain: 'xyz.e4mc.link', mc: '1.20.1', loader: 'forge', player: null }, { website: '' }), 'hammer://join?server=xyz.e4mc.link&mc=1.20.1&loader=forge');
  assert.equal(inviteFor({ domain: 'xyz.e4mc.link', mc: '1.21.1', loader: 'quilt', player: 'Kowal' }, { website: 'http://insecure.example' }), 'hammer://join?server=xyz.e4mc.link&name=%C5%9Awiat+gracza+Kowal&mc=1.21.1&loader=quilt');
  assert.equal(worldName('Ste<ve>&x=1'), 'Świat gracza Stevex1');
  assert.equal(worldName('   '), null);
});

/* ── the state while a game runs ── */

function lanWith(opts = {}) {
  const games = new EventEmitter();
  const events = [];
  const instances = { a: { id: 'a', mcVersion: '1.21.1', loader: 'fabric' }, b: { id: 'b', mcVersion: '1.20.1', loader: 'forge' } };
  let t = 1_000;
  const lan = createLan({ games, modrinth: {}, content: {}, emit: (channel, payload) => events.push({ channel, payload }), instanceOf: (id) => instances[id] ?? null, player: () => 'Steve', website: 'https://hammerclient.com', now: () => (t += 1000), ...opts });
  const log = (instanceId, line, more) => games.emit('log', { instanceId, line, stream: 'stdout', ...(more ? { more: true } : {}) });
  const state = (instanceId, s, extra = {}) => games.emit('state', { instanceId, state: s, ...extra });
  return { lan, games, events, log, state };
}

test('state: the address while the game runs – with what the invitation needs – and gone when the game ends', () => {
  const { lan, events, log, state } = lanWith();
  assert.equal(lan.current(), null);
  log('a', REAL.logger); // no game known yet (a log line from before the launcher watched)
  assert.equal(lan.current(), null);

  state('a', 'starting');
  state('a', 'running');
  log('a', REAL.serving);
  log('a', REAL.logger);
  assert.deepEqual(lan.current(), {
    domain: 'tender-jazz.us.e4mc.link',
    instanceId: 'a',
    mc: '1.21.1',
    loader: 'fabric',
    since: 2000,
    name: 'Świat gracza Steve',
    link: 'https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat+gracza+Steve&mc=1.21.1&loader=fabric',
    web: true,
  });
  log('a', REAL.chat); // the same address again (the chat line follows the logger line): no second event
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { channel: 'lan:state', payload: lan.current() });

  // Another game ending changes nothing; this one ending clears it.
  state('b', 'starting');
  state('b', 'exited');
  assert.equal(lan.current()?.instanceId, 'a');
  state('a', 'exited', { code: 0 });
  assert.equal(lan.current(), null);
  assert.deepEqual(events.at(-1), { channel: 'lan:state', payload: null });

  // A crash clears it too.
  state('a', 'starting');
  log('a', REAL.forge);
  assert.equal(lan.current()?.domain, 'brave-otter.e4mc.link');
  state('a', 'crashed', { code: 1 });
  assert.equal(lan.current(), null);
});

test('state: leaving the world or /e4mc stop closes it; the chat line only counts once the world serves', () => {
  const { lan, log, state } = lanWith();
  state('a', 'starting');
  log('a', REAL.chat); // the world is not open to LAN: somebody's text, not e4mc
  assert.equal(lan.current(), null);
  log('a', REAL.serving);
  log('a', REAL.chat);
  assert.equal(lan.current()?.domain, 'tender-jazz.us.e4mc.link');
  log('a', REAL.stopped);
  assert.equal(lan.current(), null);
  log('a', REAL.chat); // still serving to LAN – e4mc started again
  assert.equal(lan.current()?.domain, 'tender-jazz.us.e4mc.link');
  log('a', REAL.leave);
  assert.equal(lan.current(), null);
  log('a', REAL.chat); // left the world: no longer serving
  assert.equal(lan.current(), null);
  log('a', REAL.loggerNio); // the next world, opened again
  assert.equal(lan.current()?.domain, 'quiet-moss.eu.e4mc.link');
  log('a', REAL.stop);
  assert.equal(lan.current(), null);
});

test('state: continuation lines, FPS tests and a restarted game never bring an address', () => {
  const { lan, log, state } = lanWith();
  state('a', 'starting');
  log('a', REAL.serving);
  log('a', REAL.logger, true); // the second line of some message that only looks like e4mc's
  assert.equal(lan.current(), null);
  state('a', 'exited');
  state('a', 'starting', { benchmark: true });
  log('a', REAL.logger);
  assert.equal(lan.current(), null, 'an FPS test is not a game session');
  state('a', 'exited', { benchmark: true });
  state('a', 'starting');
  log('a', REAL.logger);
  assert.equal(lan.current()?.domain, 'tender-jazz.us.e4mc.link');
  state('a', 'starting'); // (a new start of the same instance – the old address is gone)
  assert.equal(lan.current(), null);
});

test('state: a game version the invitation does not take still shows the address', () => {
  const { lan, log, state } = lanWith({ instanceOf: () => ({ id: 'a', mcVersion: 'bad version!', loader: 'fabric' }), player: () => null, website: '' });
  state('a', 'starting');
  log('a', REAL.logger);
  assert.equal(lan.current().domain, 'tender-jazz.us.e4mc.link');
  assert.equal(lan.current().link, null);
  assert.equal(lan.current().name, null);
});

test('the real game manager: a line break inside a message never passes for e4mc (launch.js marks it `more`)', async () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => child.emit('exit', null, 'SIGTERM');
  const games = new GameManager({ launchFn: async () => child });
  const lan = createLan({ games, modrinth: {}, content: {}, instanceOf: () => ({ mcVersion: '1.21.1', loader: 'fabric' }), player: () => 'Steve' });
  const event = (thread, message, ts = 1764767112000) => `<log4j:Event logger="x" timestamp="${ts}" level="INFO" thread="${thread}">\n  <log4j:Message><![CDATA[${message}]]></log4j:Message>\n</log4j:Event>\n`;
  await games.start({ instance: { id: 'a', dir: tmpDir() }, options: {} });
  // A server's kick reason with a line break and a made-up header in it.
  child.stdout.write(event('Render thread', 'Disconnected: You were kicked\n[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: evil.example.com'));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(lan.current(), null);
  child.stdout.write(event('Netty Epoll Client IO #0', 'Domain assigned: tender-jazz.us.e4mc.link'));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(lan.current()?.domain, 'tender-jazz.us.e4mc.link');
  child.emit('exit', 0, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(lan.current(), null, 'the game ended');
});

/* ── e4mc into an instance ── */

const jar = (id, version) => fabricJar({ id, name: id, version });
const FILES = {};
const v = (o) => {
  const body = jar(o.mod, o.number);
  FILES[o.file] = body;
  return mrVersion({ ...o, file: { name: o.file, body } });
};
const API = 'P7dR8mSH';
const MCQOY = 'tNmWwdI2';
// The shape of the real listing: Fabric/Quilt builds need Fabric API (McQoy optional), NeoForge and Forge builds need nothing.
const E4MC_VERSIONS = [
  v({ id: 'HXD8kS5O', projectId: E4MC.id, mod: 'e4mc', name: 'e4mc 6.2.3 (NeoForge)', number: '6.2.3-neoforge', mc: ['1.20.2', '1.20.4', '1.21', '1.21.1'], loaders: ['neoforge'], deps: [{ project_id: MCQOY, dependency_type: 'optional' }], file: 'e4mc-neoforge-6.2.3.jar' }),
  v({ id: '8wsUJ306', projectId: E4MC.id, mod: 'e4mc', name: 'e4mc 6.2.3 (Fabric)', number: '6.2.3-fabric', mc: ['1.18.2', '1.19.4', '1.20.1', '1.20.4', '1.21', '1.21.1', '1.21.4', '1.21.10'], loaders: ['fabric', 'quilt'], deps: [{ project_id: API, dependency_type: 'required' }, { project_id: MCQOY, dependency_type: 'optional' }], file: 'e4mc-fabric-6.2.3.jar' }),
  v({ id: 'f0rge623', projectId: E4MC.id, mod: 'e4mc', name: 'e4mc 6.2.3 (Forge)', number: '6.2.3-forge', mc: ['1.18.2', '1.19.4', '1.20.1', '1.20.4'], loaders: ['forge'], deps: [{ project_id: MCQOY, dependency_type: 'optional' }], file: 'e4mc-forge-6.2.3.jar' }),
  v({ id: 'old320fa', projectId: E4MC.id, mod: 'e4mc_minecraft', name: 'e4mc 3.2.0', number: '3.2.0+1.17.1-fabric', mc: ['1.17', '1.17.1'], loaders: ['fabric'], deps: [{ project_id: API, dependency_type: 'required' }, { project_id: 'Ha28R6CL', dependency_type: 'required' }], file: 'e4mc-3.2.0-fabric.jar' }),
];
const API_VERSIONS = [v({ id: 'api1211', projectId: API, mod: 'fabric-api', name: 'Fabric API', number: '0.116.7', mc: ['1.21.1'], loaders: ['fabric'], file: 'fabric-api-0.116.7.jar' })];
const PROJECTS = { [E4MC.id]: { id: E4MC.id, slug: 'e4mc', title: 'e4mc' }, [API]: { id: API, slug: 'fabric-api', title: 'Fabric API' }, [MCQOY]: { id: MCQOY, slug: 'mcqoy', title: 'McQoy' } };

/** fetch like Modrinth's: /project/<id>/version filtered by the loaders and game_versions it is asked for. */
function modrinthFetch({ offline = false } = {}) {
  const calls = [];
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
  const fn = async (url) => {
    const u = new URL(String(url));
    calls.push(u.pathname);
    if (offline) throw new TypeError('fetch failed');
    if (u.hostname === 'cdn.modrinth.com') {
      const body = FILES[u.pathname.split('/').pop()];
      return body ? new Response(body, { status: 200, headers: { 'content-length': String(body.length) } }) : new Response('nope', { status: 404 });
    }
    let m = /^\/v2\/project\/([^/]+)\/version$/.exec(u.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const list = id === E4MC.id || id === 'e4mc' ? E4MC_VERSIONS : id === API ? API_VERSIONS : [];
      const loaders = u.searchParams.has('loaders') ? JSON.parse(u.searchParams.get('loaders')) : null;
      const games = u.searchParams.has('game_versions') ? JSON.parse(u.searchParams.get('game_versions')) : null;
      return json(list.filter((x) => (!loaders || x.loaders.some((l) => loaders.includes(l))) && (!games || x.game_versions.some((g) => games.includes(g)))));
    }
    m = /^\/v2\/project\/([^/]+)$/.exec(u.pathname);
    if (m) return PROJECTS[m[1]] ? json(PROJECTS[m[1]]) : json({}, 404);
    m = /^\/v2\/version\/([^/]+)$/.exec(u.pathname);
    if (m) {
      const found = [...E4MC_VERSIONS, ...API_VERSIONS].find((x) => x.id === m[1]);
      return found ? json(found) : json({}, 404);
    }
    return new Response('nope', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

function installSetup({ loader = 'fabric', mc = '1.21.1', offline = false } = {}) {
  const fetchFn = modrinthFetch({ offline });
  const instances = createInstances(createPaths(tmpDir()));
  const instance = instances.create({ name: 'Ze znajomymi', mcVersion: mc, loader });
  const modrinth = createModrinth({ fetchFn, sleep: async () => {} });
  const content = createContent({ modrinth, fetchFn });
  const lan = createLan({ games: new EventEmitter(), modrinth, content });
  const mods = () => (fs.existsSync(path.join(instance.dir, 'mods')) ? fs.readdirSync(path.join(instance.dir, 'mods')).sort() : []);
  return { lan, instance, content, fetchFn, mods };
}

test('install: Fabric – e4mc with Fabric API, the optional McQoy left out; a second time changes nothing', async () => {
  const { lan, instance, content, mods } = installSetup();
  assert.deepEqual(await lan.status(instance), { supported: true, installed: false, ready: false, adds: ['e4mc', 'Fabric API'] });
  const res = await lan.ensure(instance);
  assert.deepEqual(res.installed.sort(), ['Fabric API', 'e4mc']);
  assert.deepEqual(res.enabled, []);
  assert.deepEqual(mods(), ['e4mc-fabric-6.2.3.jar', 'fabric-api-0.116.7.jar']);
  assert.equal(content.list(instance, 'mod').find((m) => m.file === 'e4mc-fabric-6.2.3.jar').projectId, E4MC.id);
  assert.deepEqual(await lan.status(instance), { supported: true, installed: true, ready: true, adds: [] });
  const again = await lan.ensure(instance);
  assert.deepEqual(again.installed, []);
  assert.deepEqual(mods(), ['e4mc-fabric-6.2.3.jar', 'fabric-api-0.116.7.jar']);
});

test('install: Quilt takes the Fabric build (with Fabric API); NeoForge needs nothing else', async () => {
  const quilt = installSetup({ loader: 'quilt' });
  await quilt.lan.ensure(quilt.instance);
  assert.deepEqual(quilt.mods(), ['e4mc-fabric-6.2.3.jar', 'fabric-api-0.116.7.jar']);

  const neo = installSetup({ loader: 'neoforge' });
  assert.deepEqual((await neo.lan.status(neo.instance)).adds, ['e4mc']);
  const res = await neo.lan.ensure(neo.instance);
  assert.deepEqual(res.installed, ['e4mc']);
  assert.deepEqual(neo.mods(), ['e4mc-neoforge-6.2.3.jar']);
});

test('install: e4mc or Fabric API switched off by the player is switched back on', async () => {
  const { lan, instance, content, mods } = installSetup();
  await lan.ensure(instance);
  content.setEnabled(instance, 'mod', 'e4mc-fabric-6.2.3.jar', false);
  content.setEnabled(instance, 'mod', 'fabric-api-0.116.7.jar', false);
  const before = await lan.status(instance);
  assert.equal(before.ready, false);
  assert.deepEqual(before.adds, []);
  const res = await lan.ensure(instance);
  assert.deepEqual(res.enabled.sort(), ['Fabric API', 'e4mc']);
  assert.deepEqual(mods(), ['e4mc-fabric-6.2.3.jar', 'fabric-api-0.116.7.jar']);
  assert.equal((await lan.status(instance)).ready, true);
});

test('install: an e4mc added by hand is used as it is – never a second copy', async () => {
  const { lan, instance, mods } = installSetup();
  fs.mkdirSync(path.join(instance.dir, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'e4mc-own.jar'), jar('e4mc', '6.0.0'));
  assert.equal((await lan.status(instance)).installed, true);
  await lan.ensure(instance);
  assert.deepEqual(mods(), ['e4mc-own.jar']);
});

test('install: no e4mc – Vanilla, a loader without a build for this version, too old, too new – said plainly in Polish', async () => {
  const vanilla = installSetup({ loader: 'vanilla' });
  const no = await vanilla.lan.status(vanilla.instance);
  assert.equal(no.supported, false);
  assert.match(no.reason, /^e4mc to mod, a ta instancja to czysty Minecraft \(Vanilla\)\. Zmień jej loader na Fabric/);
  await assert.rejects(vanilla.lan.ensure(vanilla.instance), /czysty Minecraft \(Vanilla\)/);
  assert.equal(vanilla.fetchFn.calls.length, 0, 'nothing asked for');
  assert.deepEqual(vanilla.mods(), []);

  const forge = installSetup({ loader: 'forge', mc: '1.21.1' });
  await assert.rejects(forge.lan.ensure(forge.instance), { message: 'e4mc nie ma wersji dla Minecrafta 1.21.1 z loaderem Forge. Dla tej wersji gry jest na: Fabric, Quilt, NeoForge – utwórz instancję z jednym z tych loaderów.' });
  assert.deepEqual(forge.mods(), []);

  const old = installSetup({ loader: 'fabric', mc: '1.16.5' });
  assert.equal((await old.lan.status(old.instance)).reason, 'e4mc działa od Minecrafta 1.17 (Fabric), a ta instancja ma 1.16.5. Utwórz instancję z nowszą wersją gry.');

  const fresh = installSetup({ loader: 'neoforge', mc: '26.1' });
  assert.equal((await fresh.lan.status(fresh.instance)).reason, 'e4mc nie ma jeszcze wersji dla Minecrafta 26.1 (NeoForge). Najnowsza, na której działa, to 1.21.1 – spróbuj za kilka dni.');

  const gap = installSetup({ loader: 'forge', mc: '1.19.2' });
  assert.equal((await gap.lan.status(gap.instance)).reason, 'e4mc nie ma wersji dla Minecrafta 1.19.2 (Forge).');
});

test('install: offline – an e4mc that is already there is enough, a missing one is an error', async () => {
  const ready = installSetup();
  await ready.lan.ensure(ready.instance);
  const off = installSetup({ offline: true });
  await assert.rejects(off.lan.status(off.instance));
  await assert.rejects(off.lan.ensure(off.instance));
  fs.mkdirSync(path.join(off.instance.dir, 'mods'), { recursive: true });
  fs.copyFileSync(path.join(ready.instance.dir, 'mods', 'e4mc-fabric-6.2.3.jar'), path.join(off.instance.dir, 'mods', 'e4mc-fabric-6.2.3.jar'));
  assert.deepEqual(await off.lan.status(off.instance), { supported: true, installed: true, ready: true, adds: [], offline: true });
  assert.equal((await off.lan.ensure(off.instance)).offline, true);
});

/* ── through the services ── */

test('services: lan.prepare installs, refuses to change files under a running game, and the state reaches the window', async () => {
  const events = [];
  const services = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', server: { address: '' } },
    accounts: { list: () => [{ id: 'u1', name: 'Steve' }], launchAuth: async () => Promise.reject(new Error('Zaloguj się kontem Microsoft.')) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: modrinthFetch(),
  });
  const instance = services.instances.create({ name: 'Ze znajomymi', mcVersion: '1.21.1', loader: 'fabric' });
  const vanilla = services.instances.create({ name: 'Czysta', mcVersion: '1.21.1', loader: 'vanilla' });
  await assert.rejects(services.lan.prepare(vanilla.id), /czysty Minecraft \(Vanilla\)/);

  services.games.running.set(instance.id, { process: { kill() {} }, startedAt: Date.now(), logs: [] });
  await assert.rejects(services.lan.prepare(instance.id), { message: 'Najpierw zamknij grę – e4mc wczyta się dopiero przy następnym uruchomieniu gry.' });
  services.games.running.delete(instance.id);

  const res = await services.lan.prepare(instance.id);
  assert.deepEqual([res.ready, res.installed.sort()], [true, ['Fabric API', 'e4mc']]);
  assert.ok(events.some((e) => e.channel === 'task:progress' && e.payload.scope === 'lan' && e.payload.instanceId === instance.id));
  // Ready: under a running game too, nothing changes and nothing is refused.
  services.games.running.set(instance.id, { process: { kill() {} }, startedAt: Date.now(), logs: [] });
  assert.deepEqual((await services.lan.prepare(instance.id)).installed, []);
  services.games.running.delete(instance.id);

  // The game's output → lan.current() and 'lan:state'.
  services.games.emit('state', { instanceId: instance.id, state: 'starting' });
  services.games.emit('log', { instanceId: instance.id, line: REAL.logger, stream: 'stdout' });
  assert.deepEqual(services.lan.current(), events.findLast((e) => e.channel === 'lan:state').payload);
  assert.equal(services.lan.current().link, 'https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat+gracza+Steve&mc=1.21.1&loader=fabric');
  services.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0 });
  assert.equal(services.lan.current(), null);
  assert.equal(events.findLast((e) => e.channel === 'lan:state').payload, null);

  // The friend's side: the link fits an instance with the same game version and loader, and the world's address goes onto its list.
  const info = await services.invite.read('https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat+gracza+Steve&mc=1.21.1&loader=fabric');
  assert.deepEqual(info.fits.map((f) => f.id), [instance.id]);
  assert.deepEqual(info.create, { mc: '1.21.1', loader: 'fabric', name: 'Świat gracza Steve' });
  const joined = await services.invite.accept(info.token, { instanceId: instance.id });
  assert.deepEqual([joined.server, joined.name, joined.added], ['tender-jazz.us.e4mc.link', 'Świat gracza Steve', true]);
});
