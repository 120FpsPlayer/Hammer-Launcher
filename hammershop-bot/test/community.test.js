'use strict';

// Hammer Launcher's community (src/web/community.js): the session, friends, the FPS ranking, „Zgłoś błąd”, the gallery
// and the panel's „Społeczność” – called over real HTTP (a local server), so keep the real fetch the setup replaces.
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const community = require('../src/web/community');
const sessions = require('../src/web/launcherSession');
const bugreports = require('../src/features/bugreports');
const { createWebServer } = require('../src/web/server');
const { buildServer } = require('../src/builder/executor');

let site;
let base;
let ip = 0;
let from;
const reports = [];
const pictures = [];
/** Mojang's profile answer for each fake sign-in token: "token-<name>" → that player. */
const accounts = new Map();
const account = (name) => {
  const mc = crypto.createHash('md5').update(name).digest('hex').replace(/^(.{12})./, '$14'); // a version-4-looking id
  accounts.set(`token-${name}`, { id: mc, name });
  return mc;
};

test.before(async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  webStore.load();
  launcher.setProfileFetch(async (url, init) => {
    const who = accounts.get(String(init.headers.authorization).replace(/^Bearer /, ''));
    return who ? new Response(JSON.stringify(who), { status: 200 }) : new Response('{}', { status: 401 });
  });
  site = createWebServer({
    featured: website.featuredServers, plus: website.panelPlus,
    bugReport: async (report, file) => (reports.push({ report, file }), report.discord === 'ticket' ? { state: 'ticket', url: 'https://discord.com/channels/1/2' } : { state: 'staff' }),
    galleryAdded: (picture) => pictures.push(picture),
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => {
  launcher.setProfileFetch(null);
  site?.close();
});

async function call(method, route, { session, body, headers = {} } = {}) {
  const res = await fetch(base + route, {
    method,
    headers: { 'x-forwarded-for': from, ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a picture or a page
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
/** A launcher signed in as `name` → its session. */
async function signIn(name) {
  from = `10.77.0.${++ip}`;
  account(name);
  const res = await call('POST', '/api/launcher/session', { headers: { 'x-minecraft-token': `token-${name}` } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

test('session: a Minecraft sign-in (checked with Mojang) becomes a signed 7-day session; a forged or old one is refused', async () => {
  const s = await signIn('Kowal');
  assert.match(s.session, /^HL1\.[\w-]+\.[\w-]{43}$/);
  assert.equal(s.name, 'Kowal');
  assert.ok(Math.abs(s.until - (Date.now() + 7 * 86_400_000)) < 5000);
  assert.deepEqual(sessions.verify(s.session).mc, s.mc);
  // a changed payload, a changed signature, a session past its time, junk
  const [v, body, sig] = s.session.split('.');
  const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), mc: 'f'.repeat(32) })).toString('base64url');
  for (const bad of [`${v}.${other}.${sig}`, `${v}.${body}.${'A'.repeat(43)}`, 'HL1.x.y', '', null]) assert.equal(sessions.verify(bad), null, String(bad));
  assert.equal(sessions.verify(s.session, Date.now() + 8 * 86_400_000), null);
  const refused = await call('GET', '/api/launcher/friends', { session: `${v}.${other}.${sig}` });
  assert.equal(refused.status, 401);
  assert.match(refused.body.error, /zaloguj się ponownie/);
  // Mojang does not know the token: no session
  const no = await call('POST', '/api/launcher/session', { headers: { 'x-minecraft-token': 'token-nobody' } });
  assert.equal(no.status, 401);
  const missing = await call('POST', '/api/launcher/session');
  assert.equal(missing.status, 400);
});

test('friends: invite by nickname, accept, see each other online (and the e4mc world), invisible, remove', async () => {
  const a = await signIn('Ala');
  const b = await signIn('Bartek');
  const c = await signIn('Celina');
  // only players who signed in from a launcher can be found
  const unknown = await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'Nieznany' } });
  assert.equal(unknown.status, 404);
  assert.match(unknown.body.error, /musi choć raz zalogować się w Hammer Launcherze/);
  assert.equal((await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'ala' } })).status, 400, 'not yourself');
  const sent = await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'bartek' } });
  assert.deepEqual(sent.body, { state: 'sent', name: 'Bartek' });
  assert.deepEqual((await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'Bartek' } })).body.state, 'sent', 'asking twice changes nothing');
  let listB = (await call('GET', '/api/launcher/friends', { session: b.session })).body;
  assert.deepEqual(listB.incoming.map((p) => p.name), ['Ala']);
  assert.deepEqual((await call('GET', '/api/launcher/friends', { session: a.session })).body.outgoing.map((p) => p.name), ['Bartek']);
  listB = (await call('POST', '/api/launcher/friends', { session: b.session, body: { action: 'accept', mc: a.mc } })).body;
  assert.deepEqual([listB.friends.map((f) => f.name), listB.incoming.length], [['Ala'], 0]);
  assert.equal(listB.friends[0].status, 'offline');
  // C invites B, B invites C back: friends at once
  await call('POST', '/api/launcher/friends', { session: c.session, body: { name: 'Bartek' } });
  assert.equal((await call('POST', '/api/launcher/friends', { session: b.session, body: { name: 'Celina' } })).body.state, 'friends');
  // heartbeats: A plays and hosts an e4mc world – B sees it; junk is cleaned
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', server: 'mc.hypixel.net', hosting: { domain: 'Ab-Cd.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Świat Ali' } } } });
  await call('PUT', '/api/launcher/friends', { session: c.session, body: { me: { state: 'online', server: '<script>' } } });
  listB = (await call('PUT', '/api/launcher/friends', { session: b.session, body: { me: { state: 'online' } } })).body;
  const ala = listB.friends.find((f) => f.name === 'Ala');
  assert.deepEqual([ala.status, ala.server, ala.hosting], ['playing', 'mc.hypixel.net', { domain: 'ab-cd.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Świat Ali' }]);
  assert.deepEqual([listB.friends[0].name, listB.friends.find((f) => f.name === 'Celina').server], ['Ala', ''], 'playing first; no junk address');
  // invisible: friends see offline
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: null } });
  assert.equal((await call('GET', '/api/launcher/friends', { session: b.session })).body.friends.find((f) => f.name === 'Ala').status, 'offline');
  // three minutes without a heartbeat: offline too
  community._activity.set(c.mc, { state: 'online', server: '', hosting: null, until: Date.now() - 1 });
  assert.equal((await call('GET', '/api/launcher/friends', { session: b.session })).body.friends.find((f) => f.name === 'Celina').status, 'offline');
  // remove: gone on both sides
  await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'remove', mc: b.mc } });
  assert.deepEqual((await call('GET', '/api/launcher/friends', { session: b.session })).body.friends.map((f) => f.name), ['Celina']);
  assert.equal((await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'nope', mc: b.mc } })).status, 400);
});

test('friends: the game a friend plays – its version, loader and where it is go along (checked); an older launcher says none of it', async () => {
  const a = await signIn('Gracjan');
  const b = await signIn('Hania');
  await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'Hania' } });
  await call('POST', '/api/launcher/friends', { session: b.session, body: { action: 'accept', mc: a.mc } });
  const seen = async () => (await call('GET', '/api/launcher/friends', { session: b.session })).body.friends.find((f) => f.name === 'Gracjan');
  const pick = (f) => ({ status: f.status, server: f.server, version: f.version, loader: f.loader, place: f.place });
  // a server shared
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', server: 'mc.hypixel.net', version: '1.21.8', loader: 'fabric', place: 'server' } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: 'mc.hypixel.net', version: '1.21.8', loader: 'fabric', place: 'server' });
  // „Pokazuj serwer” off: only the version
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', server: '', version: '26.4.1', loader: 'neoforge', place: 'hidden' } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: '', version: '26.4.1', loader: 'neoforge', place: 'hidden' });
  // a singleplayer world
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', version: '1.8.9', loader: 'vanilla', place: 'world' } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: '', version: '1.8.9', loader: 'vanilla', place: 'world' });
  // junk is cleaned, never passed on
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', version: '1.21<img src=x>', loader: 'minecraft', place: 'moon' } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: '', version: '', loader: '', place: '' });
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', version: 1.21, loader: ['fabric'], place: { kind: 'server' } } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: '', version: '', loader: '', place: '' });
  // an older launcher: the server alone, the rest not known
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'playing', server: 'mc.example.pl', hosting: null } } });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: 'mc.example.pl', version: '', loader: '', place: '' });
  // not in a game: nothing about a game, also when a launcher sends it
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: { state: 'online', version: '1.21.8', loader: 'fabric', place: 'server' } } });
  assert.deepEqual(pick(await seen()), { status: 'online', server: '', version: '', loader: '', place: '' });
  await call('PUT', '/api/launcher/friends', { session: a.session, body: { me: null } });
  assert.deepEqual(pick(await seen()), { status: 'offline', server: '', version: '', loader: '', place: '' });
  // an entry kept in memory by a bot from before (no version fields): '' too
  community._activity.set(a.mc, { state: 'playing', server: 'mc.example.pl', hosting: null, until: Date.now() + 60_000 });
  assert.deepEqual(pick(await seen()), { status: 'playing', server: 'mc.example.pl', version: '', loader: '', place: '' });
});

test('friends: „come and play with me” – only to a friend, a server address only, ten minutes, dismissed, gone with the friendship', async () => {
  const a = await signIn('Dawid');
  const b = await signIn('Ewa');
  const c = await signIn('Franek');
  await call('POST', '/api/launcher/friends', { session: a.session, body: { name: 'Ewa' } });
  await call('POST', '/api/launcher/friends', { session: b.session, body: { action: 'accept', mc: a.mc } });
  // not a friend, not a server
  const stranger = await call('POST', '/api/launcher/friends', { session: c.session, body: { action: 'call', mc: b.mc, server: 'mc.example.com' } });
  assert.equal(stranger.status, 404);
  for (const server of ['', '<b>x</b>', 'a b', 'x'.repeat(130), 42]) {
    const bad = await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'call', mc: b.mc, server } });
    assert.equal(bad.status, 400, String(server));
  }
  const sent = await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'call', mc: b.mc, server: 'Play.Example.com:25566' } });
  assert.deepEqual(sent.body, { state: 'called', name: 'Ewa' });
  let listB = (await call('GET', '/api/launcher/friends', { session: b.session })).body;
  assert.deepEqual(listB.calls.map((x) => [x.name, x.server]), [['Dawid', 'play.example.com:25566']]);
  assert.deepEqual((await call('GET', '/api/launcher/friends', { session: a.session })).body.calls, [], 'only the one asked sees it');
  // asking again replaces it; dismissed: gone
  await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'call', mc: b.mc, server: 'mc.hypixel.net' } });
  listB = (await call('GET', '/api/launcher/friends', { session: b.session })).body;
  assert.deepEqual(listB.calls.map((x) => x.server), ['mc.hypixel.net']);
  listB = (await call('POST', '/api/launcher/friends', { session: b.session, body: { action: 'dismiss', mc: a.mc } })).body;
  assert.deepEqual(listB.calls, []);
  // ten minutes later it is gone by itself
  await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'call', mc: b.mc, server: 'mc.hypixel.net' } });
  assert.equal(community.friendsList(b.mc, Date.now() + 11 * 60_000).calls.length, 0);
  // no longer friends: gone
  await call('POST', '/api/launcher/friends', { session: a.session, body: { action: 'remove', mc: b.mc } });
  assert.deepEqual((await call('GET', '/api/launcher/friends', { session: b.session })).body.calls, []);
});

test('ranking: the best result per card is kept, compared with the same card; believable values only; public page data; delete', async () => {
  assert.equal(community.gpuKey('NVIDIA GeForce RTX 3060 Laptop GPU'), 'rtx 3060 laptop');
  assert.equal(community.gpuKey('AMD Radeon RX 6600'), 'radeon rx 6600');
  assert.equal(community.gpuKey('Intel(R) UHD Graphics 620'), 'intel uhd 620');
  const run = (avg, extra = {}) => ({ avg, low1: Math.round(avg * 0.6), seconds: 20, version: '1.21.1', loader: 'fabric', gpu: 'NVIDIA GeForce RTX 3060', cpu: 'Ryzen 5 5600', ramGb: 16, renderDistance: 12, preset: 'Zrównoważona', ...extra });
  const players = [];
  for (const [name, avg] of [['Rafal', 140], ['Sara', 220], ['Tomek', 180]]) {
    const s = await signIn(name);
    players.push(s);
    const res = await call('POST', '/api/launcher/ranking', { session: s.session, body: run(avg) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
  const me = players[0];
  const better = await call('POST', '/api/launcher/ranking', { session: me.session, body: run(200) });
  assert.equal(better.body.saved, true);
  assert.deepEqual([better.body.compare.sameGpu.players, better.body.compare.sameGpu.rank, better.body.compare.sameGpu.betterThan, better.body.compare.sameGpu.best], [3, 2, 50, 220]);
  const worse = await call('POST', '/api/launcher/ranking', { session: me.session, body: run(90) });
  assert.deepEqual([worse.body.saved, worse.body.best.avg], [false, 200], 'a worse run does not replace the best one');
  // another card is another entry
  await call('POST', '/api/launcher/ranking', { session: me.session, body: run(60, { gpu: 'Intel(R) UHD Graphics 620' }) });
  // nonsense is refused
  for (const bad of [run(5000), run(100, { low1: 300 }), run(100, { seconds: 2 }), run(100, { gpu: '' })]) assert.equal((await call('POST', '/api/launcher/ranking', { session: me.session, body: bad })).status, 400, JSON.stringify(bad));
  // a comparison without sending
  const cmp = await call('GET', '/api/launcher/ranking?gpu=GeForce%20RTX%203060');
  assert.deepEqual([cmp.body.sameGpu.players, cmp.body.sameGpu.median], [3, 200]);
  // the website
  const pub = await call('GET', '/api/community/ranking');
  assert.equal(pub.status, 200);
  assert.ok(pub.body.cards.some((c) => c.key === 'rtx 3060' && c.players === 3 && c.median === 200));
  assert.deepEqual(pub.body.entries.slice(0, 3).map((e) => e.name), ['Sara', 'Rafal', 'Tomek']);
  assert.ok(!('mc' in pub.body.entries[0]), 'no account ids on the page');
  const card = await call('GET', '/api/community/ranking?gpu=intel%20uhd%20620');
  assert.deepEqual(card.body.entries.map((e) => [e.name, e.avg]), [['Rafal', 60]]);
  // out of the ranking
  assert.deepEqual((await call('DELETE', '/api/launcher/ranking', { session: me.session })).body, { removed: 2 });
  assert.equal((await call('GET', '/api/community/ranking?gpu=rtx%203060')).body.entries.length, 2);
});

test('report: text, the computer and the logs (tokens taken out) – saved, handed to Discord, the launcher learns where it went', async () => {
  const s = await signIn('Zglaszacz');
  assert.equal((await call('POST', '/api/launcher/report', { session: s.session, body: { text: 'za krótko' } })).status, 400);
  const res = await call('POST', '/api/launcher/report', {
    session: s.session,
    body: { text: 'Gra wyłącza się po wejściu do świata.\nZa każdym razem.', kind: 'crash', discord: 'ticket', version: '2.13.0', game: '1.21.1 Fabric', system: { os: 'Windows 11', gpu: 'RTX 3060', '<bad key>': 'x' }, logs: { launcher: 'start\n--accessToken eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop\nok', game: 'Caused by: java.lang.NullPointerException' } },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.id, /^HL-\d{4}[0-9A-F]{2}$/);
  assert.deepEqual([res.body.state, res.body.url], ['ticket', 'https://discord.com/channels/1/2']);
  const { report, file } = reports.at(-1);
  assert.deepEqual([report.kind, report.name, report.system.os, '<bad key>' in report.system, report.hasLogs], ['crash', 'Zglaszacz', 'Windows 11', false, true]);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /Gra wyłącza się po wejściu do świata/);
  assert.match(text, /NullPointerException/);
  assert.doesNotMatch(text, /eyJhbGciOiJIUzI1NiJ9/, 'the sign-in token is taken out');
  assert.equal(community.getReport(res.body.id).state, 'ticket');
  // without a Discord name: the team's channel
  const staff = await call('POST', '/api/launcher/report', { session: s.session, body: { text: 'Nie działa przycisk Graj w nowej instancji.' } });
  assert.equal(staff.body.state, 'staff');
  // a blocked account cannot report
  community.setBlocked(s.mc, true);
  assert.equal((await call('POST', '/api/launcher/report', { session: s.session, body: { text: 'Jeszcze jedno zgłoszenie testowe.' } })).status, 403);
  community.setBlocked(s.mc, false);
});

test('report on Discord: a linked account gets a ticket; a named member is asked in DMs first; otherwise the team\'s channel', async () => {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId }); // ticket categories and the log channel
  guild.addMember('555');
  const report = { id: 'HL-1234AB', mc: 'a'.repeat(32), name: 'Gracz', text: 'Coś nie działa w launcherze.', kind: 'bug', discord: '@USER555', version: '2.13.0', game: '', system: {}, at: Date.now(), hasLogs: false };
  const res = await bugreports.deliver(guild, report, null);
  assert.equal(res.state, 'confirm', JSON.stringify(res));
  const dm = guild.dms.find((d) => d.to === '555');
  assert.deepEqual(dm.payload.components[0].components.map((b) => b.data.custom_id), ['lbug:yes:HL-1234AB', 'lbug:no:HL-1234AB']);
  // closed DMs: the team's channel
  guild.closedDms.add('555');
  assert.equal((await bugreports.deliver(guild, report, null)).state, 'staff');
  // confirmed once (the DM's „Tak”) → straight into a ticket, with the report in it
  community.setLink(report.mc, '555');
  const ticket = await bugreports.deliver(guild, report, null);
  assert.equal(ticket.state, 'ticket', JSON.stringify(ticket));
  const channel = [...guild.channels.cache.values()].find((c) => ticket.url.endsWith(`/${c.id}`));
  assert.ok(channel, ticket.url);
  assert.deepEqual(await bugreports.deliver(null, report, null), { state: 'saved' });
  const nobody = await bugreports.deliver(guild, { ...report, mc: 'b'.repeat(32), discord: '' }, null);
  assert.equal(nobody.state, 'staff');
});

test('gallery: a PNG or JPEG of a believable size waits for the team; approved ones are on the page; limits; delete', async () => {
  const s = await signIn('Fotograf');
  const png = (w, h) => {
    const b = Buffer.alloc(64);
    b.writeUInt32BE(0x89504e47, 0);
    b.write('\r\n\x1a\n', 4, 'latin1');
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'latin1');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b.toString('base64');
  };
  assert.deepEqual(community.pictureInfo(Buffer.from(png(1920, 1080), 'base64')), { type: 'png', width: 1920, height: 1080 });
  assert.equal((await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: Buffer.from('GIF89a').toString('base64'), title: 'Gif' } })).status, 400);
  assert.equal((await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: png(100, 100), title: 'Mały' } })).status, 400);
  assert.equal((await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: png(1920, 1080), title: '' } })).status, 400);
  const up = await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: `data:image/png;base64,${png(1920, 1080)}`, title: 'Zachód słońca nad wioską', world: 'Survival z ekipą' } });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.deepEqual(up.body.state, 'pending');
  assert.equal(pictures.at(-1).title, 'Zachód słońca nad wioską', 'the team hears about it');
  const picture = community.getPicture(up.body.id);
  assert.equal((await call('GET', `/galeria/img/${picture.file}`)).status, 404, 'not on the page before the team approves it');
  assert.equal((await call('GET', '/api/community/gallery')).body.pictures.some((p) => p.id === up.body.id), false);
  community.setPictureState(up.body.id, 'approved', { by: '1' });
  const page = await call('GET', '/api/community/gallery');
  const shown = page.body.pictures.find((p) => p.id === up.body.id);
  assert.deepEqual([shown.title, shown.name, shown.width, 'mc' in shown], ['Zachód słońca nad wioską', 'Fotograf', 1920, false]);
  const img = await fetch(base + shown.url);
  assert.deepEqual([img.status, img.headers.get('content-type')], [200, 'image/png']);
  assert.equal((await call('GET', '/api/launcher/gallery', { session: s.session })).body.pictures[0].state, 'approved');
  // at most 5 waiting at once
  for (let i = 0; i < 5; i += 1) await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: png(1280, 720), title: `Zrzut ${i}` } });
  assert.equal((await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: png(1280, 720), title: 'Za dużo' } })).status, 429);
  // only one's own pictures can be deleted
  const other = await signIn('Ktos');
  assert.equal((await call('DELETE', `/api/launcher/gallery?id=${up.body.id}`, { session: other.session })).status, 404);
  assert.deepEqual((await call('DELETE', `/api/launcher/gallery?id=${up.body.id}`, { session: s.session })).body, { removed: true });
  assert.equal(fs.existsSync(path.join(db.dataDir, 'gallery', picture.file)), false, 'the file goes too');
});

test('blocked: no uploads, invitations or results – and what the account had is off the website', async () => {
  const s = await signIn('Psotnik');
  await call('POST', '/api/launcher/ranking', { session: s.session, body: { avg: 999, low1: 500, seconds: 20, gpu: 'GeForce GTX 1050', version: '1.21.1', loader: 'fabric' } });
  assert.ok((await call('GET', '/api/community/ranking?gpu=gtx%201050')).body.entries.length === 1);
  community.setBlocked(s.mc, true, { by: '1', reason: 'spam' });
  assert.equal((await call('GET', '/api/community/ranking?gpu=gtx%201050')).body.entries.length, 0);
  assert.equal((await call('POST', '/api/launcher/friends', { session: s.session, body: { name: 'Ala' } })).status, 403);
  assert.equal((await call('POST', '/api/launcher/gallery', { session: s.session, body: { image: 'AAAA', title: 'x' } })).status, 403);
  assert.ok(community.blockedList().some((b) => b.mc === s.mc && b.reason === 'spam'));
  community.setBlocked(s.mc, false);
  assert.ok((await call('GET', '/api/community/ranking?gpu=gtx%201050')).body.entries.length === 1);
});

test('„Start od zera” empties the community but keeps the secret – the launchers\' sessions keep working', async () => {
  const s = await signIn('Przedpremierowy');
  const before = webStore.startOver();
  assert.ok(before.players >= 1);
  const state = webStore._state().community;
  assert.deepEqual(Object.keys(state).sort(), ['secret', 'secretNo']); // (the number says it is the current one – see store.js SECRET_NO)
  assert.ok(sessions.verify(s.session), 'the session still holds');
});
