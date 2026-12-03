'use strict';

// The admin panel's „Społeczność” tab (BOT_PROFILE=launcher): the gallery's waiting pictures (look, approve, reject,
// delete), the FPS ranking (search, take a result out) and shutting an account out – over real HTTP, only for the
// panel's people, every change on the log channel.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const community = require('../src/web/community');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000601', username: 'devka', global_name: 'Devka', avatar: null };
const MEMBER = { id: '300000000000000602', username: 'gracz', global_name: 'Gracz', avatar: null };

let fakes;
let site;
let base;
let guild;
const sids = {};
const accounts = new Map();

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]);
  guild.addMember(MEMBER.id, [db.roleId(guild.id, 'member')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  launcher.setProfileFetch(async (url, init) => {
    const who = accounts.get(String(init.headers.authorization).replace(/^Bearer /, ''));
    return who ? new Response(JSON.stringify(who), { status: 200 }) : new Response('{}', { status: 401 });
  });
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    level: website.panelLevel, announce: website.announce, log: website.panelLog, roadmap: website.panelRoadmap,
    galleryAdded: website.galleryAdded,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, admin: ADMIN, member: MEMBER })) sids[name] = await signIn(user);
});
test.after(() => {
  launcher.setProfileFetch(null);
  site?.close();
  fakes?.server.close();
});

let ip = 0;
const nextIp = () => `10.89.${Math.floor(++ip / 250)}.${ip % 250}`;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
/** The panel → { status, body, type }. who: 'owner' | 'admin' | 'member' | null. */
async function panel(method, route, { who = 'admin', body } = {}) {
  const res = await fetch(`${base}/api/admin/${route}`, {
    method,
    headers: { 'x-forwarded-for': nextIp(), ...(who && { cookie: sids[who] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, type, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
/** A launcher signed in to the community as `name` → { session, mc }. */
async function player(name) {
  const mc = crypto.randomUUID().replace(/-/g, '');
  accounts.set(`token-${name}`, { id: mc, name });
  const res = await fetch(`${base}/api/launcher/session`, { method: 'POST', headers: { 'x-forwarded-for': nextIp(), 'x-minecraft-token': `token-${name}` } });
  return res.json();
}
const asPlayer = (s, method, route, body) =>
  fetch(`${base}/api/launcher/${route}`, { method, headers: { 'x-forwarded-for': nextIp(), 'x-hammer-session': s.session, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));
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
const logText = () => guild.channels.cache.get(db.channelId(guild.id, 'serverLogs')).messageList.map((m) => textOf(m.body)).join('\n');

test('only the panel\'s people see the tab', async () => {
  assert.equal((await panel('GET', 'community', { who: 'member' })).status, 403);
  assert.equal((await panel('GET', 'community', { who: null })).status, 401);
  const res = await panel('GET', 'community');
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['blocked', 'gallery', 'overview', 'ranking']);
  assert.ok('pending' in res.body.overview);
});

test('a new picture is announced on Discord, waits in the tab, is approved onto the page – or rejected, or deleted', async () => {
  const s = await player('Malarz');
  const up = await asPlayer(s, 'POST', 'gallery', { image: png(1920, 1080), title: 'Zamek na górze', world: 'Ekipa' });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  await new Promise((r) => setImmediate(r));
  assert.match(logText(), /Nowy zrzut do galerii graczy[\s\S]*Zamek na górze/);
  let tab = (await panel('GET', 'community?state=pending')).body;
  assert.ok(tab.gallery.pictures.some((p) => p.id === up.body.id && p.name === 'Malarz'));
  assert.ok(tab.gallery.counts.pending >= 1);
  const look = await panel('GET', `community/picture/${up.body.id}`);
  assert.deepEqual([look.status, look.type], [200, 'image/png']);
  assert.equal((await panel('GET', `community/picture/${up.body.id}`, { who: 'member' })).status, 403);
  assert.equal((await panel('PUT', `community/picture/${up.body.id}`, { body: { state: 'maybe' } })).status, 400);
  tab = (await panel('PUT', `community/picture/${up.body.id}`, { body: { state: 'approved' } })).body;
  assert.equal(tab.gallery.pictures.some((p) => p.id === up.body.id), false, 'no longer waiting');
  assert.match(logText(), /Galeria: „Zamek na górze” \(Malarz\) – zatwierdzony/);
  const page = await (await fetch(`${base}/api/community/gallery`, { headers: { 'x-forwarded-for': nextIp() } })).json();
  assert.ok(page.pictures.some((p) => p.id === up.body.id));
  // rejected: the player sees it in the launcher, the page does not
  const second = await asPlayer(s, 'POST', 'gallery', { image: png(1280, 720), title: 'Drugi zrzut' });
  await panel('PUT', `community/picture/${second.body.id}`, { body: { state: 'rejected' } });
  const mine = await fetch(`${base}/api/launcher/gallery`, { headers: { 'x-forwarded-for': nextIp(), 'x-hammer-session': s.session } }).then((r) => r.json());
  assert.equal(mine.pictures.find((p) => p.id === second.body.id).state, 'rejected');
  // deleted: gone with its file
  assert.equal((await panel('DELETE', `community/picture/${up.body.id}`)).status, 200);
  assert.equal(community.getPicture(up.body.id), null);
  assert.equal((await panel('DELETE', `community/picture/${up.body.id}`)).status, 404);
  assert.match(logText(), /Usunięto zrzut z galerii: „Zamek na górze”/);
});

test('the ranking can be searched and a result taken out; an account can be shut out and let back in', async () => {
  const s = await player('Oszust');
  await asPlayer(s, 'POST', 'ranking', { avg: 2900, low1: 2000, seconds: 20, gpu: 'GeForce GT 710', version: '1.21.1', loader: 'fabric' });
  const found = (await panel('GET', 'community?q=oszust')).body.ranking;
  assert.equal(found.length, 1);
  assert.equal(found[0].name, 'Oszust');
  assert.equal((await panel('DELETE', `community/ranking/${encodeURIComponent(found[0].id)}`)).status, 200);
  assert.equal((await panel('GET', 'community?q=oszust')).body.ranking.length, 0);
  assert.match(logText(), /Usunięto wynik z rankingu FPS/);
  // shut out
  const blocked = (await panel('PUT', `community/blocked/${s.mc}`, { body: { blocked: true, reason: 'fałszywe wyniki' } })).body.blocked;
  assert.ok(blocked.some((b) => b.mc === s.mc && b.name === 'Oszust' && b.reason === 'fałszywe wyniki'));
  assert.equal((await asPlayer(s, 'POST', 'ranking', { avg: 100, low1: 60, seconds: 20, gpu: 'GeForce GT 710', version: '1.21.1', loader: 'fabric' })).status, 403);
  assert.match(logText(), /Zablokowano konto w społeczności launchera/);
  await panel('PUT', `community/blocked/${s.mc}`, { body: { blocked: false } });
  assert.equal((await asPlayer(s, 'POST', 'ranking', { avg: 100, low1: 60, seconds: 20, gpu: 'GeForce GT 710', version: '1.21.1', loader: 'fabric' })).status, 200);
  assert.equal((await panel('PUT', 'community/blocked/nope', { body: { blocked: true } })).status, 404);
});
