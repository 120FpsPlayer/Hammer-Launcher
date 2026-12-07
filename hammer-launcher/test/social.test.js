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
  playing = { playing: true, server: 'mc.hypixel.net', hosting: { domain: 'ab-cd.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Świat' } };
  await s.friends.beat();
  assert.deepEqual(site.calls.at(-1).body.me, { state: 'playing', server: 'mc.hypixel.net', hosting: playing.hosting });
  s.friends.privacy({ shareServer: false });
  await s.friends.beat();
  assert.equal(site.calls.at(-1).body.me.server, '', '„Pokazuj serwer” off');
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
      { mc: ALA, name: 'Ala', status: 'playing', server: 'mc.example.com', hosting: { domain: 'javascript:alert(1)' }, since: 5 },
      { mc: 'zly', name: 'X' },
      { mc: 'b'.repeat(32), name: '<b>', status: 'hacked', server: 'x' },
    ],
    incoming: [{ mc: 'c'.repeat(32), name: 'Celina', at: 7 }, null],
    outgoing: 'nie lista',
  });
  assert.deepEqual(list.friends, [
    { mc: ALA, name: 'Ala', status: 'playing', server: 'mc.example.com', hosting: null, since: 5, seen: null },
    { mc: 'b'.repeat(32), name: '', status: 'offline', server: '', hosting: null, since: null, seen: null },
  ]);
  assert.deepEqual([list.incoming, list.outgoing], [[{ mc: 'c'.repeat(32), name: 'Celina', at: 7 }], []]);
});

/** The launcher's services with the fake website, an account and one Fabric instance. */
function services({ convertImage = null } = {}) {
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
  assert.deepEqual(beats().at(-1).body, { me: { state: 'playing', server: '', hosting: { domain: 'tender-jazz.us.e4mc.link', mc: '1.21.1', loader: 'fabric', name: `Świat gracza ${GRACZ.name}` } } });
  s.games.running.delete(instance.id);
  s.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0 });
  await settle();
  await settle();
  assert.deepEqual(beats().at(-1).body, { me: { state: 'online' } });
});

test('Profil gracza: „Połącz z Discordem” gives the website\'s own link only; the state and unlink are checked', async () => {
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
