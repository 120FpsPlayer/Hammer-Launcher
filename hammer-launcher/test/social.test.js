'use strict';

// Społeczność (src/main/social.js): Znajomi, Ranking FPS, Zgłoś błąd and Galeria graczy on the website. The launcher
// signs in once with its Minecraft sign-in (POST /session) and sends only the session after that; a 401 renews it once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServices } = require('../src/main/services');
const { createSocial, cleanList, SocialError, OFFLINE } = require('../src/main/social');
const { createShopApi } = require('../src/main/shopapi');
const fpsTest = require('../src/main/benchmark');
const { tmpDir } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const ALA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const BASE = 'https://hammerclient.com/api/launcher';
const NOW = 1_800_000_000_000;

/** A website that speaks the community API (hammershop-bot src/web/community.js), as far as the launcher sees it. */
function fakeSite({ offline = false } = {}) {
  const site = { calls: [], sessions: 0, expireNext: 0, refuse: null, friends: { me: { mc: GRACZ.id, name: GRACZ.name }, friends: [], incoming: [], outgoing: [] } };
  site.fetchFn = async (url, init = {}) => {
    const u = new URL(String(url));
    const route = u.pathname.replace('/api/launcher', '');
    const body = init.body ? JSON.parse(init.body) : null;
    const headers = init.headers ?? {};
    site.calls.push({ method: init.method, route, search: u.search, body, session: headers['x-hammer-session'] ?? null, token: headers['x-minecraft-token'] ?? null, auth: headers.authorization ?? null });
    if (offline) throw new TypeError('fetch failed');
    const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (route === '/session') {
      if (!headers['x-minecraft-token']) return json(400, { error: 'Brak logowania Minecraft.' });
      site.sessions += 1;
      return json(200, { session: `HL1.${Buffer.from(JSON.stringify({ mc: GRACZ.id, n: site.sessions })).toString('base64url')}.${'s'.repeat(43)}`, mc: GRACZ.id, name: GRACZ.name, until: NOW + 7 * 86_400_000 });
    }
    if (site.expireNext > 0) {
      site.expireNext -= 1;
      return json(401, { error: 'Sesja launchera wygasła – zaloguj się ponownie.' });
    }
    if (site.refuse) return json(site.refuse.status, { error: site.refuse.error });
    if (route === '/friends') {
      if (init.method === 'POST' && body.name) return json(200, { state: 'sent', name: 'Ala' });
      if (init.method === 'POST') return json(200, { ...site.friends, friends: [{ mc: ALA, name: 'Ala', status: 'online', since: NOW }] });
      return json(200, site.friends);
    }
    if (route === '/ranking') {
      if (init.method === 'GET') return json(200, { gpu: 'rtx 3060', sameGpu: { players: 4, median: 180, best: 240 }, all: { players: 50, median: 120 } });
      if (init.method === 'DELETE') return json(200, { removed: 1 });
      return json(200, { saved: true, best: { avg: body.avg, low1: body.low1, at: NOW }, compare: { gpu: 'rtx 3060', sameGpu: { players: 5, rank: 2, betterThan: 75, median: 180, best: 240 } } });
    }
    if (route === '/report') return json(200, { id: 'HL-1234AB', state: 'ticket', url: 'https://discord.com/channels/1/2' });
    if (route === '/gallery') {
      if (init.method === 'POST') return json(200, { id: 'g_0123456789ab', state: 'pending' });
      if (init.method === 'DELETE') return json(200, { removed: true });
      return json(200, { pictures: [{ id: 'g_0123456789ab', title: 'Zamek', world: '', state: 'approved', at: NOW, url: '/galeria/img/g_0123456789ab.jpg' }, { id: 'zly', title: 'x' }] });
    }
    if (route === '/link/start') return json(200, { code: 'abcdefghjkmn', url: site.linkUrl ?? 'https://hammerclient.com/profil/polacz?kod=abcdefghjkmn', until: NOW + 600_000 });
    if (route === '/link') {
      if (init.method === 'DELETE') site.linked = false;
      return json(200, site.linked ? { linked: true, discord: { name: 'Ala#discord', avatar: site.avatar ?? 'https://hammerclient.com/api/profile/avatar/t0k3n' } } : { linked: false });
    }
    if (route === '/playtime') return json(200, { added: body.minutes, today: body.minutes, total: 100 + body.minutes });
    if (route === '/contest') return json(200, site.contest ?? { active: false });
    return json(404, { error: 'Nie znaleziono' });
  };
  return site;
}

function memorySettings(initial = {}) {
  let s = { friendsOn: false, friendsVisible: true, friendsShareServer: true, reportDiscord: '', ...initial };
  return { get: () => ({ ...s }), set: (patch) => ((s = { ...s, ...patch }), { ...s }) };
}

function social({ site = fakeSite(), account = GRACZ, settings = memorySettings(), activity, emit } = {}) {
  const shop = createShopApi({ config: { website: 'https://hammerclient.com' }, fetchFn: site.fetchFn, version: '2.13.0' });
  const asked = [];
  const accounts = { launchAuth: async (id) => (asked.push(id), { id, accessToken: `mc-token-${id.slice(0, 4)}` }) };
  return { site, settings, asked, social: createSocial({ shop, accounts, account: () => account, settings, activity, emit, now: () => NOW, heartbeatMs: 60_000 }) };
}

test('sign-in: the Minecraft sign-in goes once, to /session only – every other call carries only the session', async () => {
  const { site, asked, social: s } = social();
  await s.friends.list();
  await s.ranking.submit({ avg: 150, low1: 90, seconds: 20, gpu: 'RTX 3060' });
  await s.gallery.mine();
  assert.equal(site.sessions, 1, 'one session for all three');
  assert.deepEqual(asked, [GRACZ.id]);
  const [first, ...rest] = site.calls;
  assert.deepEqual([first.route, first.token, first.session], ['/session', 'mc-token-0123', null]);
  for (const c of rest) {
    assert.match(c.session, /^HL1\./, c.route);
    assert.equal(c.token, null, `${c.route}: no Minecraft sign-in`);
    assert.equal(c.auth, null, `${c.route}: no Hammer+ code`);
  }
});

test('a session the website no longer takes (401): one new session and the same call again – a second 401 is shown', async () => {
  const { site, social: s } = social();
  await s.friends.list();
  site.expireNext = 1;
  const list = await s.friends.list();
  assert.equal(site.sessions, 2);
  assert.deepEqual(list.friends, []);
  site.expireNext = 2;
  await assert.rejects(s.friends.list(), /Sesja launchera wygasła/);
});

test('no account, a website that does not answer, a refusal: one clear sentence each – nothing is sent without an account', async () => {
  const none = social({ account: null });
  await assert.rejects(none.social.friends.list(), (err) => err instanceof SocialError && err.code === 'signin');
  assert.equal(none.site.calls.length, 0);
  const off = social({ site: fakeSite({ offline: true }) });
  await assert.rejects(off.social.report({ text: 'Gra się wyłącza przy starcie.' }), (err) => err.code === 'offline' && err.message === OFFLINE);
  const refused = social();
  refused.site.refuse = { status: 403, error: 'To konto nie może wysyłać zrzutów, zgłoszeń ani zaproszeń.' };
  await assert.rejects(refused.social.gallery.upload(Buffer.from('x'), { title: 'Zamek' }), /nie może wysyłać/);
  // checked before anything goes out
  await assert.rejects(refused.social.friends.invite('a b'), /nick Minecraft/);
  await assert.rejects(refused.social.report({ text: 'krótko' }), /co najmniej 10 znaków/);
  await assert.rejects(refused.social.gallery.upload(Buffer.from('x'), { title: '' }), /tytuł/);
  await assert.rejects(refused.social.ranking.submit({ avg: 100, low1: 50, seconds: 20, gpu: '' }), /karty graficznej/);
  assert.equal(refused.site.calls.filter((c) => c.route !== '/session').length, 1, 'only the refused upload reached the website');
});

test('friends: off until switched on; then every list is a heartbeat – online, in game with the server, invisible', async () => {
  let playing = { playing: false };
  const updates = [];
  const { site, settings, social: s } = social({ activity: () => playing, emit: (channel, payload) => updates.push([channel, payload.incoming]) });
  await s.friends.list();
  assert.equal(site.calls.at(-1).method, 'GET', 'off: the list is only read – nothing about the player is said');
  assert.equal(await s.friends.beat(), null, 'no heartbeat while off');
  await s.friends.enable();
  s.friends.stop();
  assert.equal(settings.get().friendsOn, true);
  assert.deepEqual([site.calls.at(-1).method, site.calls.at(-1).body], ['PUT', { me: { state: 'online' } }]);
  playing = { playing: true, server: 'mc.hypixel.net', hosting: { domain: 'ab-cd.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Świat' }, version: '1.21.1', loader: 'fabric', place: 'server' };
  await s.friends.beat();
  assert.deepEqual(site.calls.at(-1).body.me, { state: 'playing', server: 'mc.hypixel.net', hosting: playing.hosting, version: '1.21.1', loader: 'fabric', place: 'server' });
  s.friends.privacy({ shareServer: false });
  await s.friends.beat();
  assert.deepEqual(site.calls.at(-1).body.me, { state: 'playing', server: '', hosting: playing.hosting, version: '1.21.1', loader: 'fabric', place: 'hidden' }, '„Pokazuj serwer” off: the version still goes, where the game is does not');
  s.friends.privacy({ shareServer: true });
  playing = { playing: true, server: 'javascript:1', hosting: null, version: '1.21.1<script>', loader: 'minecraft', place: 'mars' };
  await s.friends.beat();
  assert.deepEqual(site.calls.at(-1).body.me, { state: 'playing', server: 'javascript:1', hosting: null, version: '', loader: '', place: '' }, 'an unknown version, loader or place is not sent');
  playing = { playing: true, server: '', hosting: null };
  await s.friends.beat();
  assert.deepEqual(site.calls.at(-1).body.me, { state: 'playing', server: '', hosting: null, version: '', loader: '', place: '' }, 'nothing known about the game');
  s.friends.privacy({ visible: false });
  await s.friends.beat();
  assert.equal(site.calls.at(-1).body.me, null, 'invisible: nothing about the player');
  assert.ok(updates.every(([channel]) => channel === 'friends:update'));
  // an invitation, an answer
  assert.deepEqual((await s.friends.invite('@ala')).state, 'sent');
  assert.equal(site.calls.find((c) => c.body?.name).body.name, 'ala');
  const after = await s.friends.act('accept', ALA);
  assert.deepEqual(after.friends.map((f) => [f.name, f.status]), [['Ala', 'online']]);
  await assert.rejects(s.friends.act('ban', ALA), /Nieprawidłowa akcja/);
});

test('the window gets only checked fields of a friends list', () => {
  const list = cleanList({
    me: { mc: GRACZ.id, name: 'HammerGracz' },
    friends: [
      { mc: ALA, name: 'Ala', status: 'playing', server: 'mc.example.com', hosting: { domain: 'javascript:alert(1)' }, version: '1.21.8', loader: 'fabric', place: 'server', since: 5 },
      { mc: 'zly', name: 'X' },
      { mc: 'b'.repeat(32), name: '<b>', status: 'hacked', server: 'x', version: '1.21.8', loader: 'fabric', place: 'server' },
      { mc: 'd'.repeat(32), name: 'Dawid', status: 'playing', version: '<img src=x>', loader: 'hack', place: 'moon' },
      { mc: 'e'.repeat(32), name: 'Ewa', status: 'playing', version: '26.4.1', place: 'hidden' },
    ],
    incoming: [{ mc: 'c'.repeat(32), name: 'Celina', at: 7 }, null],
    outgoing: 'nie lista',
  });
  assert.deepEqual(list.friends, [
    { mc: ALA, name: 'Ala', status: 'playing', server: 'mc.example.com', hosting: null, version: '1.21.8', loader: 'fabric', place: 'server', since: 5, seen: null },
    { mc: 'b'.repeat(32), name: '', status: 'offline', server: '', hosting: null, version: '', loader: '', place: '', since: null, seen: null },
    { mc: 'd'.repeat(32), name: 'Dawid', status: 'playing', server: '', hosting: null, version: '', loader: '', place: '', since: null, seen: null },
    { mc: 'e'.repeat(32), name: 'Ewa', status: 'playing', server: '', hosting: null, version: '26.4.1', loader: '', place: 'hidden', since: null, seen: null },
  ]);
  assert.deepEqual([list.incoming, list.outgoing], [[{ mc: 'c'.repeat(32), name: 'Celina', at: 7 }], []]);
});

/** The launcher's services with the fake website, an account and one Fabric instance. */
function services({ convertImage = null, ...extra } = {}) {
  const site = fakeSite();
  const root = tmpDir();
  const s = createServices({
    root,
    config: { website: 'https://hammerclient.com', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async (id) => ({ id, name: GRACZ.name, accessToken: 'mc-token-0123' }) },
    fetchFn: site.fetchFn,
    gpuInfo: () => ({ name: 'NVIDIA GeForce RTX 3060', devices: [] }),
    convertImage,
    now: () => NOW,
    ...extra,
  });
  s.settings.set({ selectedAccount: GRACZ.id });
  const instance = s.instances.create({ name: 'Survival', mcVersion: '1.21.1', loader: 'fabric' });
  return { site, s, root, instance };
}

test('services: Ranking FPS sends the newest test with this computer\'s card – and asks the comparison without signing in', async () => {
  const { site, s, instance } = services();
  await assert.rejects(s.social.rankingSubmit(instance.id), /Najpierw zrób test FPS/);
  fpsTest.record(instance, { at: NOW - 1000, seconds: 20, avg: 182.4, low1: 101.2, min: 60, max: 260, mc: '1.21.1', loader: 'fabric', mods: 12, graphics: { renderDistance: 12 } });
  const res = await s.social.rankingSubmit(instance.id);
  assert.deepEqual([res.saved, res.compare.sameGpu.rank], [true, 2]);
  const sent = site.calls.find((c) => c.route === '/ranking' && c.method === 'POST').body;
  assert.equal(sent.gpu, 'NVIDIA GeForce RTX 3060');
  assert.deepEqual([sent.avg, sent.low1, sent.seconds, sent.version, sent.loader, sent.renderDistance], [182.4, 101.2, 20, '1.21.1', 'fabric', 12]);
  assert.ok(sent.cpu && sent.ramGb >= 1);
  const before = site.calls.length;
  const cmp = await s.social.rankingCompare();
  assert.equal(cmp.sameGpu.median, 180);
  const asked = site.calls.slice(before);
  assert.deepEqual(asked.map((c) => [c.method, c.route, c.search, c.session]), [['GET', '/ranking', '?gpu=NVIDIA%20GeForce%20RTX%203060', null]]);
  assert.deepEqual(await s.social.rankingRemove(), { removed: 1 });
});

test('services: „Zgłoś błąd” sends the computer and – only when asked – the logs, without sign-in tokens or the user name', async () => {
  const { site, s, instance } = services();
  fs.mkdirSync(path.join(instance.dir, 'logs'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'logs', 'latest.log'), '[main] start --accessToken eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijk\nC:\\Users\\Jan Kowalski\\AppData\\Roaming\\.hammer\\mods\nCaused by: java.lang.OutOfMemoryError\n');
  const res = await s.social.report({ text: 'Gra wyłącza się po 5 minutach.', kind: 'crash', discord: 'gracz_dc', logs: true, instanceId: instance.id });
  assert.deepEqual(res, { id: 'HL-1234AB', state: 'ticket', url: 'https://discord.com/channels/1/2' });
  const body = site.calls.find((c) => c.route === '/report').body;
  assert.deepEqual([body.kind, body.discord, body.game], ['crash', 'gracz_dc', 'Survival – Minecraft 1.21.1 Fabric']);
  assert.match(body.system.gpu, /RTX 3060/);
  assert.ok(body.system.system && body.system.cpu && body.system.ram);
  assert.match(body.logs.game, /OutOfMemoryError/);
  assert.doesNotMatch(body.logs.game, /eyJhbGci|Jan Kowalski/);
  assert.equal(s.settings.get().reportDiscord, 'gracz_dc', 'remembered for the next report');
  await s.social.report({ text: 'Przycisk Graj nie reaguje na kliknięcie.', logs: false });
  assert.equal(site.calls.filter((c) => c.route === '/report').at(-1).body.logs, undefined, 'no logs unless the box is ticked');
});

test('services: a screenshot for Galeria graczy is made a JPEG (not bigger than 2560×1440) and sent with its title', async () => {
  const seen = [];
  const { site, s, instance } = services({ convertImage: async (bytes, opts) => (seen.push(opts), Buffer.from('JPEG!')) });
  fs.mkdirSync(path.join(instance.dir, 'screenshots'));
  fs.writeFileSync(path.join(instance.dir, 'screenshots', 'zamek.png'), Buffer.from('PNG'));
  const res = await s.social.galleryUpload(instance.id, 'zamek.png', { title: '  Zamek  ', world: 'Survival' });
  assert.deepEqual(res, { id: 'g_0123456789ab', state: 'pending' });
  assert.deepEqual(seen, [{ maxWidth: 2560, maxHeight: 1440, format: 'jpeg', quality: 88 }]);
  const body = site.calls.find((c) => c.route === '/gallery' && c.method === 'POST').body;
  assert.deepEqual([Buffer.from(body.image, 'base64').toString(), body.title, body.world], ['JPEG!', 'Zamek', 'Survival']);
  // only screenshots of an instance – no path outside it
  await assert.rejects(s.social.galleryUpload(instance.id, '../../settings.json', { title: 'x x' }));
  const mine = await s.social.galleryMine();
  assert.deepEqual(mine.map((p) => [p.id, p.state, p.url]), [['g_0123456789ab', 'approved', '/galeria/img/g_0123456789ab.jpg']], 'junk entries dropped');
  assert.deepEqual(await s.social.galleryRemove('g_0123456789ab'), { removed: true });
  await assert.rejects(s.social.galleryRemove('../x'), /Nie ma takiego zrzutu/);
});

test('services: friends follow the settings; the status says what the window needs', async () => {
  const { site, s } = services();
  assert.deepEqual(s.social.status(), { signedIn: true, account: { id: GRACZ.id, name: GRACZ.name }, friendsOn: false, visible: true, shareServer: true, incoming: 0, reportDiscord: '' });
  await s.social.enableFriends();
  s.social.stop();
  assert.equal(s.settings.get().friendsOn, true);
  assert.deepEqual(site.calls.at(-1).body, { me: { state: 'online' } }, 'no game runs: „w launcherze”');
  assert.deepEqual(s.social.privacy({ visible: false }), { visible: false, shareServer: true });
  assert.equal(s.settings.get().friendsVisible, false);
});

test('services: a world opened with „Graj ze znajomymi” (e4mc) reaches friends at once – and is gone when the game ends', async () => {
  const { site, s, instance } = services();
  await s.social.enableFriends();
  s.social.stop();
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const beats = () => site.calls.filter((c) => c.method === 'PUT' && c.route === '/friends');
  s.games.running.set(instance.id, { process: { kill() {} }, startedAt: NOW, logs: [] });
  s.games.emit('state', { instanceId: instance.id, state: 'starting' });
  s.games.emit('state', { instanceId: instance.id, state: 'running' });
  const log = (line) => s.games.emit('log', { instanceId: instance.id, line, stream: 'stdout' });
  log('[14:05:10] [Server thread/INFO]: Started serving on 51234');
  log('[14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: tender-jazz.us.e4mc.link');
  await settle();
  await settle();
  assert.deepEqual(beats().at(-1).body, { me: { state: 'playing', server: '', hosting: { domain: 'tender-jazz.us.e4mc.link', mc: '1.21.1', loader: 'fabric', name: `Świat gracza ${GRACZ.name}` }, version: '1.21.1', loader: 'fabric', place: '' } });
  s.games.running.delete(instance.id);
  s.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0 });
  await settle();
  await settle();
  assert.deepEqual(beats().at(-1).body, { me: { state: 'online' } });
});

test('services: friends hear where the game is from its own log – a server joined in the game, a singleplayer world, back to the menu', async () => {
  const { site, s, instance } = services();
  await s.social.enableFriends();
  s.social.stop();
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const me = async () => {
    await settle();
    await settle();
    return site.calls.filter((c) => c.method === 'PUT' && c.route === '/friends').at(-1).body.me;
  };
  s.games.running.set(instance.id, { process: { kill() {} }, startedAt: NOW, logs: [] });
  s.games.emit('state', { instanceId: instance.id, state: 'starting' });
  s.games.emit('state', { instanceId: instance.id, state: 'running' });
  const log = (line, more = false) => s.games.emit('log', { instanceId: instance.id, line, stream: 'stdout', ...(more ? { more } : {}) });
  await s.social.friends();
  assert.deepEqual(await me(), { state: 'playing', server: '', hosting: null, version: '1.21.1', loader: 'fabric', place: '' }, 'in the menu: the version, no place yet');
  log('[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565');
  assert.deepEqual(await me(), { state: 'playing', server: 'mc.hypixel.net', hosting: null, version: '1.21.1', loader: 'fabric', place: 'server' }, 'joined from the multiplayer screen: heard at once');
  log('[14:06:00] [Render thread/INFO]: [CHAT] <Bob> [14:06:00] [Server Connector #1/INFO]: Connecting to evil.example, 25565');
  log('[14:06:01] [Render thread/INFO]: Connecting to evil.example, 25565', true);
  await s.social.friends();
  assert.equal((await me()).server, 'mc.hypixel.net', 'chat and continuation lines never move the place');
  log('[14:07:00] [Server Connector #2/INFO]: Connecting to 192.168.1.20, 25565');
  assert.deepEqual(await me(), { state: 'playing', server: '', hosting: null, version: '1.21.1', loader: 'fabric', place: 'server' }, 'a home-network server: „a server” without its address');
  log('[14:07:40] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1');
  assert.deepEqual(await me(), { state: 'playing', server: '', hosting: null, version: '1.21.1', loader: 'fabric', place: 'world' }, 'a singleplayer world');
  s.social.privacy({ shareServer: false });
  await s.social.friends();
  assert.deepEqual(await me(), { state: 'playing', server: '', hosting: null, version: '1.21.1', loader: 'fabric', place: 'hidden' }, '„Pokazuj serwer” off: only the version');
  s.social.privacy({ shareServer: true });
  log('[14:20:03] [Server thread/INFO]: Stopping server');
  assert.deepEqual(await me(), { state: 'playing', server: '', hosting: null, version: '1.21.1', loader: 'fabric', place: '' }, 'back in the menu');
  log('[14:21:00] [Server Connector #3/INFO]: Connecting to Play.Example.pl, 25570');
  assert.equal((await me()).server, 'play.example.pl:25570', 'another port stays with the address');
  s.games.running.delete(instance.id);
  s.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0 });
  assert.deepEqual(await me(), { state: 'online' });
});

test('Profil gracza: „Zobacz swój profil” gives the website\'s own link only; the state and unlink are checked', async () => {
  const { site, social: s } = social();
  assert.deepEqual(await s.profile.state(), { linked: false, discord: null });
  const link = await s.profile.start();
  assert.equal(link.url, 'https://hammerclient.com/profil/polacz?kod=abcdefghjkmn');
  assert.equal(link.until, NOW + 600_000);
  site.linkUrl = 'https://evil.example/profil/polacz?kod=abcdefghjkmn';
  await assert.rejects(s.profile.start(), /nieprawidłowy link/, 'a link to anywhere else is never opened');
  site.linked = true;
  assert.deepEqual(await s.profile.state(), { linked: true, discord: { name: 'Ala#discord', avatar: 'https://hammerclient.com/api/profile/avatar/t0k3n' } });
  site.avatar = 'https://cdn.discordapp.com/avatars/123/abc.png';
  assert.equal((await s.profile.state()).discord.avatar, null, 'an avatar only through our own site (no Discord ID in the launcher)');
  assert.deepEqual(await s.profile.unlink(), { linked: false, discord: null });
  assert.ok(site.calls.every((c) => c.route === '/session' || (c.session && !c.token)), 'only the session goes with these calls');
});

test('Profil gracza: play time goes after a game only for a linked account, in whole minutes, and never throws', async () => {
  const { site, social: s } = social();
  assert.equal(await s.profile.playtime(30 * 60_000), null, 'not linked → nothing is sent');
  assert.equal(site.calls.filter((c) => c.route === '/playtime').length, 0);
  site.linked = true;
  await s.profile.state(); // the settings card asked: the launcher knows it is linked now
  assert.equal(await s.profile.playtime(59_000), null, 'less than a minute');
  assert.deepEqual(await s.profile.playtime(95.5 * 60_000), { added: 95, total: 195 });
  assert.deepEqual(await s.profile.playtime(20 * 3_600_000), { added: 720, total: 820 }, 'at most 12 hours from one session');
  assert.deepEqual(site.calls.filter((c) => c.route === '/playtime').map((c) => c.body), [{ minutes: 95 }, { minutes: 720 }]);
  site.refuse = { status: 429, error: 'Za szybko.' };
  assert.equal(await s.profile.playtime(10 * 60_000), null, 'a refusal is swallowed – a game\'s end never waits on the website');
  const offline = social({ site: fakeSite({ offline: true }) }).social;
  assert.equal(await offline.profile.playtime(10 * 60_000), null);
  const nobody = social({ account: null });
  assert.equal(await nobody.social.profile.playtime(10 * 60_000), null, 'nobody signed in');
  assert.equal(nobody.site.calls.length, 0);
});

test('Konkurs: the banner shows a running or upcoming contest, every field checked; none when it is over or offline', async () => {
  const { site, social: s } = social();
  assert.equal(await s.contest(), null);
  const fresh = social();
  fresh.site.contest = { active: true, id: 'c_1', title: 'Najpiękniejsza budowla', description: 'Pokaż zamek', start: NOW - 1000, ends: NOW + 86_400_000, state: 'running', prize: { first: 30, second: 14, third: -5 }, entries: 7, url: 'https://hammerclient.com/konkurs' };
  const c = await fresh.social.contest();
  assert.deepEqual(c, { id: 'c_1', title: 'Najpiękniejsza budowla', description: 'Pokaż zamek', state: 'running', start: NOW - 1000, ends: NOW + 86_400_000, prize: { first: 30, second: 14, third: 0 }, entries: 7, url: 'https://hammerclient.com/konkurs' });
  const evil = social();
  evil.site.contest = { ...fresh.site.contest, url: 'https://evil.example/konkurs' };
  assert.equal((await evil.social.contest()).url, 'https://hammerclient.com/konkurs', 'a link elsewhere → our own contest page');
  const over = social();
  over.site.contest = { ...fresh.site.contest, ends: NOW - 1 };
  assert.equal(await over.social.contest(), null);
  assert.equal(await social({ site: fakeSite({ offline: true }) }).social.contest(), null);
  assert.ok(site.calls.every((c) => !c.session && !c.token), 'the contest is public – no session, no sign-in');
});

/* ── Znajomi → „Dołącz do gry” ── */

const BARTEK = 'b'.repeat(32);
const KUBA = 'c'.repeat(32);
const OLA = 'd'.repeat(32);
const FORGE_FRIEND = 'e'.repeat(32);
const HOST = 'f'.repeat(32);

/** The services with friends in a game, Minecraft's version lists and a server ping that answers from a table. */
async function joinSetup() {
  const pings = [];
  const answers = { 'play.old.pl': { online: true, version: 'Paper 1.21.4', players: { online: 12, max: 100 } }, 'mix.old.pl': { online: true, version: 'Requires MC 1.8 / 1.21' } };
  const versionsApi = {
    minecraftVersions: async ({ snapshots = false } = {}) => [['1.21.8', 'release'], ['1.21.4', 'release'], ['1.21.1', 'release'], ['1.20.1', 'release'], ['1.8.9', 'release'], ['25w41a', 'snapshot']].filter(([, type]) => snapshots || type === 'release').map(([id, type]) => ({ id, type })),
    loaderVersions: async (loader, mc) => (loader === 'fabric' && mc !== '1.8.9' ? [{ version: '0.16.10', stable: true }] : loader === 'forge' && mc === '1.20.1' ? [{ version: '47.3.0', stable: true }] : []),
  };
  const pingFn = async (address) => (pings.push(address), answers[address] ?? { online: false });
  const { site, s, instance } = services({ versionsApi, pingFn });
  const pvp = s.instances.create({ name: 'PvP', mcVersion: '1.8.9', loader: 'vanilla' });
  const nowa = s.instances.create({ name: 'Nowa', mcVersion: '1.21.8', loader: 'vanilla' });
  const game = (extra) => ({ status: 'playing', server: '', hosting: null, version: '', loader: '', place: '', since: NOW, ...extra });
  site.friends.friends = [
    { mc: BARTEK, name: 'Bartek', ...game({ server: 'mc.hypixel.net', version: '1.21.1', loader: 'fabric', place: 'server' }) },
    { mc: KUBA, name: 'Kuba', ...game({ version: '1.21.8', loader: 'fabric', place: 'hidden' }) },
    { mc: OLA, name: 'Ola', ...game({ server: 'play.old.pl' }) },
    { mc: FORGE_FRIEND, name: 'Franek', ...game({ server: 'forge.example.pl:25570', version: '1.20.1', loader: 'forge', place: 'server' }) },
    { mc: HOST, name: 'Ala', ...game({ hosting: { domain: 'tender-jazz.us.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Świat gracza Ala' }, version: '1.21.1', loader: 'fabric', place: 'world' }) },
    { mc: ALA, name: 'Celina', status: 'online', server: '', hosting: null, since: NOW },
  ];
  await s.social.friends();
  s.social.stop();
  return { site, s, instance, pvp, nowa, pings };
}

test('services: „Dołącz do gry” – the friend\'s server and version, the matching instances first, the server added once', async () => {
  const { s, instance, pvp, nowa, pings } = await joinSetup();
  const info = await s.invite.friend(BARTEK);
  assert.deepEqual([info.friend, info.where, info.address, info.typed], [{ mc: BARTEK, name: 'Bartek' }, 'server', 'mc.hypixel.net', false]);
  assert.deepEqual(info.game, { mc: '1.21.1', loader: 'fabric', from: 'friend', serverText: null });
  assert.deepEqual(pings, [], 'the friend said the version: no ping');
  assert.deepEqual(info.instances.map((i) => [i.name, i.match]), [['Survival', 'same'], ['Nowa', 'other'], ['PvP', 'other']], 'the version first, then the rest (the one played last first)');
  assert.deepEqual(info.create, { mc: '1.21.1', loader: 'fabric' });
  // an instance of another version can be picked too (the window warns); one with a running game cannot
  s.games.running.set(pvp.id, { process: { kill() {} }, startedAt: NOW, logs: [] });
  await assert.rejects(s.invite.acceptFriend(info.token, { instanceId: pvp.id }), /Instancja „PvP” już działa/);
  s.games.running.delete(pvp.id);
  await assert.rejects(s.invite.acceptFriend(info.token, { instanceId: 'nie-ma' }), /Nie ma takiej instancji/);
  const res = await s.invite.acceptFriend(info.token, { instanceId: instance.id });
  assert.deepEqual([res.instance.id, res.server, res.added, res.created], [instance.id, 'mc.hypixel.net', true, false]);
  assert.deepEqual(s.servers.list(instance.id).map((x) => [x.name, x.address]), [['mc.hypixel.net', 'mc.hypixel.net']]);
  await assert.rejects(s.invite.acceptFriend(info.token, { instanceId: instance.id }), /To okno nie jest już aktualne/, 'one window, one join');
  const again = await s.invite.friend(BARTEK);
  assert.equal(again.instances[0].hasServer, true);
  assert.equal((await s.invite.acceptFriend(again.token, { instanceId: instance.id })).added, false, 'not added twice');
  assert.equal(s.servers.list(nowa.id).length, 0);
});

test('services: „Dołącz do gry” – a hidden server: the version still picks the instance, a typed address is checked and joined', async () => {
  const { s, instance, nowa, pings } = await joinSetup();
  const info = await s.invite.friend(KUBA);
  assert.deepEqual([info.where, info.address, info.game.mc, info.game.from], ['hidden', null, '1.21.8', 'friend']);
  assert.deepEqual(info.instances.map((i) => [i.id, i.match]).slice(0, 1), [[nowa.id, 'same']]);
  await assert.rejects(s.invite.friend(KUBA, { server: 'http://zly adres' }), /adres/i);
  const typed = await s.invite.friend(KUBA, { server: ' MC.KubaGra.pl ' });
  assert.deepEqual([typed.address, typed.typed], ['MC.KubaGra.pl', true], 'trimmed and checked');
  assert.deepEqual(pings, [], 'the version is known: the typed server is not asked');
  // a new instance: Fabric on the friend's version, with the server the field holds at „Dołącz”
  const made = await s.invite.acceptFriend(typed.token, { server: 'mc.kubagra.pl' });
  assert.deepEqual([made.instance.name, made.instance.mcVersion, made.instance.loader, made.created, made.added, made.server], ['mc.kubagra.pl', '1.21.8', 'fabric', true, true, 'mc.kubagra.pl']);
  assert.equal(s.settings.get().selectedInstance, made.instance.id);
  // nothing typed: the game just starts
  const plain = await s.invite.friend(KUBA);
  const started = await s.invite.acceptFriend(plain.token, { instanceId: instance.id });
  assert.deepEqual([started.server, started.added], [null, false]);
  assert.equal(s.servers.list(instance.id).length, 0);
});

test('services: „Dołącz do gry” – an older launcher: the server\'s ping names the version, or nothing is recommended', async () => {
  const { s, site, pings } = await joinSetup();
  const info = await s.invite.friend(OLA);
  assert.deepEqual([info.where, info.address, info.game.mc, info.game.from, info.ping.players.online], ['server', 'play.old.pl', '1.21.4', 'server', 12]);
  assert.deepEqual(pings, ['play.old.pl']);
  assert.deepEqual(info.create, { mc: '1.21.4', loader: 'fabric' });
  assert.ok(info.instances.every((i) => i.match === 'other'), 'no instance has 1.21.4');
  site.friends.friends.find((f) => f.mc === OLA).server = 'mix.old.pl';
  await s.social.friends();
  s.social.stop();
  const mixed = await s.invite.friend(OLA);
  assert.deepEqual([mixed.game.mc, mixed.game.from, mixed.game.serverText], [null, null, 'Requires MC 1.8 / 1.21']);
  assert.ok(mixed.instances.every((i) => i.match === 'unknown'));
  assert.equal(mixed.instances[0].id, s.settings.get().selectedInstance ?? mixed.instances[0].id, 'without a version the selected instance goes first');
  assert.ok(mixed.create.mc, 'a new instance still has a version (like the first instance of the launcher)');
});

test('services: „Dołącz do gry” – a Forge server gets a Forge instance, a world opened for friends keeps its name; not playing is refused', async () => {
  const { s } = await joinSetup();
  const forge = await s.invite.friend(FORGE_FRIEND);
  assert.deepEqual([forge.game.mc, forge.game.loader, forge.create], ['1.20.1', 'forge', { mc: '1.20.1', loader: 'forge' }]);
  const made = await s.invite.acceptFriend(forge.token, {});
  assert.deepEqual([made.instance.loader, made.instance.mcVersion, made.server], ['forge', '1.20.1', 'forge.example.pl:25570']);
  const world = await s.invite.friend(HOST);
  assert.deepEqual([world.where, world.address, world.game.mc], ['hosting', 'tender-jazz.us.e4mc.link', '1.21.1']);
  const joined = await s.invite.acceptFriend(world.token, { instanceId: world.instances[0].id, server: 'evil.example' });
  assert.equal(joined.server, 'tender-jazz.us.e4mc.link', 'the friend\'s own address wins over anything sent along');
  assert.deepEqual(s.servers.list(joined.instance.id).map((x) => [x.name, x.address]), [['Świat gracza Ala', 'tender-jazz.us.e4mc.link']]);
  await assert.rejects(s.invite.friend(ALA), /Celina nie gra teraz/);
  await assert.rejects(s.invite.friend('9'.repeat(32)), /nie ma już na liście/);
});
