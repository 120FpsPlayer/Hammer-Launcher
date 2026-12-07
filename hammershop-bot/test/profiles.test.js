'use strict';

// Player profiles on Hammer Launcher's own site (src/web/profiles.js): linking a Minecraft account to a Discord account
// (a one-time code from the launcher, confirmed with the Discord sign-in), „Mój profil”, the public /u/<nick> page, play
// time from the launcher and the 💎 Hammer+ role for linked accounts. Over real HTTP against a local copy of the
// website, with fake Discord and Mojang.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const plusrole = require('../src/features/plusrole');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const community = require('../src/web/community');
const profiles = require('../src/web/profiles');
const contests = require('../src/web/contests');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ALA = person('200000000000000041', 'Ala');
const BOLEK = person('200000000000000042', 'Bolek');
const CELA = person('200000000000000043', 'Cela');
const mcOf = (name) => crypto.createHash('md5').update(`mc:${name}`).digest('hex');

let fakes;
let site;
let base;
let guild;
let ip = 0;
const changedCalls = [];

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  for (const u of [ALA, BOLEK, CELA]) guild.addMember(u.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    onLogin: website.onLogin, isMember: website.isMember, level: website.panelLevel, log: website.panelLog, plus: website.panelPlus,
    profiles: { changed: async (ids) => (changedCalls.push(ids), website.panelProfiles.changed(ids)), prize: website.panelProfiles.prize },
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
});
test.after(() => {
  profiles.setSkinFetch(null);
  site?.close();
  fakes?.server.close();
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';

async function call(method, pathname, { sid = '', session, body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.20.${Math.floor(++ip / 250)}.${ip % 250}`, ...(sid && { cookie: sid }), ...(method !== 'GET' && { origin: base }), ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a page or a picture
  }
  return { status: res.status, body: parsed, headers: res.headers, location: res.headers.get('location') };
}

/** The Discord sign-in, step by step → the session cookie (signIn.landed: where it ended). */
async function signIn(user, query = '') {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start${query}`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: [cookieOf(first, 'hs_oauth'), cookieOf(first, 'hs_next')].filter(Boolean).join('; ') }, redirect: 'manual' });
  signIn.landed = back.headers.get('location');
  return cookieOf(back, 'hs_sid');
}

/** A launcher signed in with the Minecraft account `name` → its HL1 session. */
const launcherOf = (name) => sessions.issue({ mc: mcOf(name), name });
/** The launcher starts a link → the code. */
async function linkCode(name, headers = {}) {
  const res = await call('POST', '/api/launcher/link/start', { session: launcherOf(name).session, headers });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.code;
}
/** `name` linked to the signed-in `sid` (the whole way: launcher code → page → confirm). */
async function link(sid, name) {
  const res = await call('POST', '/api/profile/link', { sid, body: { kod: await linkCode(name) } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

test('linking needs the launcher\'s HL1 session; the code works once, for 10 minutes; the page shows what it links only to a signed-in player', async () => {
  // no session, a forged one: 401 for every launcher path
  for (const [method, route] of [['POST', 'link/start'], ['GET', 'link'], ['DELETE', 'link'], ['POST', 'playtime']]) {
    assert.equal((await call(method, `/api/launcher/${route}`, { body: method === 'POST' ? {} : undefined })).status, 401, `${method} ${route} without a session`);
    assert.equal((await call(method, `/api/launcher/${route}`, { session: 'HL1.abcdefghijkl.' + 'A'.repeat(43), body: method === 'POST' ? {} : undefined })).status, 401, `${method} ${route} with a forged session`);
  }
  const steve = launcherOf('Steve');
  const started = await call('POST', '/api/launcher/link/start', { session: steve.session });
  assert.equal(started.status, 200);
  assert.match(started.body.code, /^[a-hjkmnp-z2-9]{12}$/);
  assert.equal(started.body.url, `${base}/profil/polacz?kod=${started.body.code}`);
  assert.ok(Math.abs(started.body.until - (Date.now() + profiles.CODE_MS)) < 5000);
  assert.deepEqual((await call('GET', '/api/launcher/link', { session: steve.session })).body, { linked: false });

  // the page: signed out it learns nothing; signed in it shows the account and the Discord name
  assert.deepEqual((await call('GET', `/api/profile/link?kod=${started.body.code}`)).body, { signedIn: false });
  const sid = await signIn(ALA);
  const shown = (await call('GET', `/api/profile/link?kod=${started.body.code}`, { sid })).body;
  assert.equal(shown.state, 'ok');
  assert.deepEqual([shown.account.name, shown.you.name, shown.already, shown.moving, shown.full], ['Steve', 'Ala', false, false, false]);
  assert.equal(JSON.stringify(shown).includes(ALA.id), false, 'never the Discord id');

  // CSRF: another site's page cannot confirm
  assert.equal((await call('POST', '/api/profile/link', { sid, body: { kod: started.body.code }, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('POST', '/api/profile/link', { body: { kod: started.body.code } })).status, 401, 'signed out');
  const done = await call('POST', '/api/profile/link', { sid, body: { kod: started.body.code } });
  assert.deepEqual(done.body, { linked: { mc: steve.mc, name: 'Steve' }, moved: false, already: false });
  assert.deepEqual(changedCalls.at(-1), [ALA.id], 'the 💎 role follows the link');
  // used up
  const again = await call('POST', '/api/profile/link', { sid, body: { kod: started.body.code } });
  assert.equal(again.status, 410);
  assert.match(again.body.error, /już użyty/);
  assert.equal((await call('GET', `/api/profile/link?kod=${started.body.code}`, { sid })).body.state, 'used');
  // the launcher sees the Discord name and avatar – never the id
  const status = (await call('GET', '/api/launcher/link', { session: steve.session })).body;
  assert.deepEqual(status, { linked: true, discord: { name: 'Ala', avatar: null } });

  // expired: 10 minutes later the code says so
  const late = await linkCode('Alex');
  profiles._codes.get(late).until = Date.now() - 1;
  assert.equal((await call('GET', `/api/profile/link?kod=${late}`, { sid })).body.state, 'expired');
  const lateTry = await call('POST', '/api/profile/link', { sid, body: { kod: late } });
  assert.equal(lateTry.status, 410);
  assert.match(lateTry.body.error, /wygasł/);
  // unknown and malformed codes
  for (const bad of ['zzzzzzzzzzzz', 'ABC', '../../admin', '']) {
    assert.equal((await call('GET', `/api/profile/link?kod=${encodeURIComponent(bad)}`, { sid })).body.state, 'unknown', bad);
    assert.equal((await call('POST', '/api/profile/link', { sid, body: { kod: bad } })).status, 410, bad);
  }
  // a code is single use within the time too: the store has it marked used
  assert.equal(profiles.codeState(started.body.code).state, 'used');
});

test('sign-in from the link page comes back to it with the code – and only with a real code (no open redirect)', async () => {
  const code = await linkCode('Notch');
  await signIn(CELA, `?next=polacz&kod=${code}`);
  assert.equal(signIn.landed, `/profil/polacz?kod=${code}&connected=1`);
  await signIn(CELA, `?next=polacz&kod=${code.toUpperCase()}`);
  assert.equal(signIn.landed, `/profil/polacz?kod=${code}&connected=1`, 'letter case does not matter');
  for (const bad of ['https://evil.example', '//evil.example', 'abc/../../admin', '%2F%2Fevil', 'abcdefghijk1']) {
    await signIn(CELA, `?next=polacz&kod=${encodeURIComponent(bad)}`);
    assert.equal(signIn.landed, '/profil/polacz?connected=1', bad);
  }
  await signIn(CELA, '?next=profil');
  assert.equal(signIn.landed, '/profil?connected=1');
  // a forged hs_next cookie: back to the start page
  fakes.state.user = CELA;
  const first = await fetch(`${base}/api/shop/auth/start?next=polacz&kod=${code}`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  for (const forged of ['/profil/polacz?kod=abcdefghjkmn&x=//evil.example', '//evil.example/profil/polacz?kod=abcdefghjkmn', 'https://evil.example']) {
    const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: `${cookieOf(first, 'hs_oauth')}; hs_next=${encodeURIComponent(forged)}` }, redirect: 'manual' });
    assert.equal(back.headers.get('location'), '/?connected=1', forged);
  }
});

test('one Minecraft account – one Discord account (a fresh code moves it); at most 3 per Discord account', async () => {
  const ala = await signIn(ALA);
  const bolek = await signIn(BOLEK);
  // Bolek links Steve (Ala's) with a new code from the launcher: it moves
  const moved = await link(bolek, 'Steve');
  assert.deepEqual([moved.moved, moved.already], [true, false]);
  assert.deepEqual(changedCalls.at(-1).sort(), [ALA.id, BOLEK.id].sort(), 'both lose / get the role as it fits');
  assert.equal(profiles.linkOf(mcOf('Steve')), BOLEK.id);
  assert.deepEqual(profiles.accountsOf(ALA.id).map((a) => a.name), []);
  // linking it again to the same account: nothing changes
  assert.deepEqual((await link(bolek, 'Steve')).already, true);
  // Ala: three accounts, the fourth is refused – and its code still works after one is unlinked
  for (const name of ['Ala1', 'Ala2', 'Ala3']) await link(ala, name);
  const fourth = await linkCode('Ala4');
  assert.equal((await call('GET', `/api/profile/link?kod=${fourth}`, { sid: ala })).body.full, true);
  const refused = await call('POST', '/api/profile/link', { sid: ala, body: { kod: fourth } });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /3 połączone konta/);
  assert.equal(profiles.codeState(fourth).state, 'ok', 'the code is not used up by a refusal');
  // unlinking: only your own account
  assert.equal((await call('DELETE', `/api/profile/accounts/${mcOf('Steve')}`, { sid: ala })).status, 404);
  const after = await call('DELETE', `/api/profile/accounts/${mcOf('Ala2')}`, { sid: ala });
  assert.equal(after.status, 200);
  assert.deepEqual(after.body.accounts.map((a) => a.name), ['Ala1', 'Ala3']);
  assert.equal((await call('POST', '/api/profile/link', { sid: ala, body: { kod: fourth } })).status, 200);
  assert.deepEqual(profiles.accountsOf(ALA.id).map((a) => a.name), ['Ala1', 'Ala3', 'Ala4']);
  // the launcher unlinks its own account
  const unlinked = await call('DELETE', '/api/launcher/link', { session: launcherOf('Ala4').session });
  assert.deepEqual(unlinked.body, { linked: false });
  assert.equal(profiles.linkOf(mcOf('Ala4')), null);
  assert.deepEqual(changedCalls.at(-1), [ALA.id]);
  // codes are rate-limited per address
  let limited = 0;
  const s = launcherOf('Spammer').session;
  for (let i = 0; i < 12; i++) if ((await call('POST', '/api/launcher/link/start', { session: s, headers: { 'x-forwarded-for': '10.99.0.1' } })).status === 429) limited += 1;
  assert.ok(limited >= 2, `limited ${limited}`);
  // and a fourth live code of one account pushes the oldest out
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push(profiles.issueCode({ mc: mcOf('Many'), name: 'Many' }).code);
  assert.deepEqual(codes.map((c) => profiles.codeState(c).state), ['unknown', 'ok', 'ok', 'ok']);
});

test('opened from the launcher\'s own network the page may link without asking; another network or a move still asks', async () => {
  // (their own people: the tests after this one count Cela's and Bolek's accounts)
  const fela = await signIn(person('200000000000000051', 'Fela'));
  const home = { 'x-forwarded-for': '198.51.100.23' };
  const what = async (code, headers = {}, sid = fela) => (await call('GET', `/api/profile/link?kod=${code}`, { sid, headers })).body;
  const same = await linkCode('Siec1', home);
  assert.equal((await what(same, home)).auto, true);
  assert.equal((await what(same, { 'x-forwarded-for': '198.51.100.24' })).auto, false, 'another address is another home');
  assert.equal((await call('GET', `/api/profile/link?kod=${same}`, { headers: home })).body.auto, undefined, 'nothing for somebody signed out');
  // IPv6: one home is one /64 (the rest of the address changes by itself)
  const v6 = await linkCode('Siec2', { 'x-forwarded-for': '2001:db8:1:2::10' });
  assert.equal((await what(v6, { 'x-forwarded-for': '2001:db8:1:2:abcd::99' })).auto, true);
  assert.equal((await what(v6, { 'x-forwarded-for': '2001:db8:1:3::10' })).auto, false);
  // linked to somebody else: moving it always asks, even from the same network
  assert.equal((await call('POST', '/api/profile/link', { sid: fela, body: { kod: same } })).status, 200);
  const gucio = await signIn(person('200000000000000052', 'Gucio'));
  const moving = await what(await linkCode('Siec1', home), home, gucio);
  assert.deepEqual([moving.moving, moving.auto], [true, false]);
  // already yours: nothing to do (the page goes straight on to the profile)
  const mine = await what(await linkCode('Siec1', home), home);
  assert.deepEqual([mine.already, mine.auto], [true, false]);
  // the network is kept as a salted hash only, never the address
  const kept = profiles.codeState(await linkCode('Siec3', home));
  assert.match(kept.net, /^[\w-]{22}$/);
  assert.equal(kept.net.includes('198.51'), false);
});

test('play time: 1–720 minutes a call, at most 30 calls an hour per account count, at most 24 h a day', async () => {
  const s = launcherOf('Gracz').session;
  for (const bad of [0, 721, 1.5, '30', -5, null]) {
    const res = await call('POST', '/api/launcher/playtime', { session: s, body: { minutes: bad } });
    assert.equal(res.status, 400, String(bad));
    assert.match(res.body.error, /od 1 do 720/);
  }
  assert.equal((await call('POST', '/api/launcher/playtime', { session: s, body: [] })).status, 400, 'an object, not an array');
  const one = await call('POST', '/api/launcher/playtime', { session: s, body: { minutes: 45 } });
  assert.deepEqual(one.body, { added: 45, today: 45, total: 45 });
  await call('POST', '/api/launcher/playtime', { session: s, body: { minutes: 720 } });
  const capped = await call('POST', '/api/launcher/playtime', { session: s, body: { minutes: 720 } });
  assert.deepEqual(capped.body, { added: 675, today: 1440, total: 1440 }, '24 h a day at most');
  assert.equal((await call('POST', '/api/launcher/playtime', { session: s, body: { minutes: 10 } })).body.added, 0);
  // the next (UTC) day counts again
  const tomorrow = Date.now() + 86_400_000;
  assert.deepEqual(profiles.addPlaytime(mcOf('Gracz'), 30, tomorrow), { added: 30, today: 30, total: 1470 });
  // 30 calls an hour per account: the 31st is ignored (and says so)
  profiles._playCalls.clear();
  const mc = mcOf('Klikacz');
  for (let i = 0; i < 30; i++) assert.equal(profiles.addPlaytime(mc, 1).added, 1);
  assert.deepEqual(profiles.addPlaytime(mc, 1), { added: 0, today: 30, total: 30, ignored: true });
  assert.equal(profiles.addPlaytime(mc, 1, Date.now() + 3_600_001).added, 1, 'an hour later it counts again');
  assert.equal(profiles.playtimeOf(mcOf('Gracz')), 1470);
});

test('„Mój profil”: the accounts and their numbers, „O mnie” (200 characters, no swearing, no links), the switches', async () => {
  const sid = await signIn(CELA);
  assert.deepEqual((await call('GET', '/api/profile/me')).body, { user: null }, 'signed out: nothing, no error');
  assert.equal((await call('PUT', '/api/profile/me', { body: { about: 'x' } })).status, 401);
  await link(sid, 'Cela');
  profiles.addPlaytime(mcOf('Cela'), 125);
  const me = (await call('GET', '/api/profile/me', { sid })).body;
  assert.deepEqual([me.user.name, me.accounts.map((a) => a.name), me.accounts[0].stats.playtime, me.max], ['Cela', ['Cela'], 125, 3]);
  assert.deepEqual(me.settings, { about: '', public: true, showDiscord: false }, 'public by default, the Discord hidden by default');
  assert.equal(JSON.stringify(me).includes(CELA.id), false, 'no Discord id even for its owner');
  for (const [about, why] of [['a'.repeat(201), /najwyżej 200/], ['ty kurwa', /słowa, których nie przepuszczamy/], ['wbijaj na discord.gg/abc', /linków/], ['moja strona: example.com', /linków/], [42, /tekstem/]]) {
    const res = await call('PUT', '/api/profile/me', { sid, body: { about } });
    assert.equal(res.status, 400, String(about));
    assert.match(res.body.error, why);
  }
  assert.equal((await call('PUT', '/api/profile/me', { sid, body: { public: 'yes' } })).status, 400);
  assert.equal((await call('PUT', '/api/profile/me', { sid, body: { about: 'x' }, headers: { origin: 'https://evil.example' } })).status, 403);
  const saved = await call('PUT', '/api/profile/me', { sid, body: { about: 'Buduję zamki <b>i</b> gram w 1.21.4', showDiscord: true } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.settings, { about: 'Buduję zamki <b>i</b> gram w 1.21.4', public: true, showDiscord: true });
});

test('the public profile /u/<nick>: only public and linked accounts, the Discord name only when allowed – never ids', async () => {
  const sid = await signIn(BOLEK);
  // Steve is Bolek's (moved above); the page is public by default, the Discord hidden
  await call('PUT', '/api/profile/me', { sid, body: { about: '<script>alert(1)</script> Gram co wieczór.' } });
  const page = await call('GET', '/u/steve');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  assert.match(page.body, /<meta name="robots" content="noindex">/);
  assert.match(page.body, /<title>Steve – profil gracza – Hammer Launcher<\/title>/);
  assert.match(page.body, /<h1 id="page-h">Steve<\/h1>/);
  assert.match(page.body, /<link rel="canonical" href="[^"]+\/u\/Steve">/);
  assert.ok(page.body.includes('&lt;script&gt;alert(1)&lt;/script&gt; Gram co wieczór.'), 'what the player wrote is escaped');
  assert.equal(page.body.includes('<script>alert'), false);
  assert.equal(page.body.includes('Bolek'), false, 'the Discord name is hidden by default');
  for (const secret of [BOLEK.id, ALA.id]) assert.equal(page.body.includes(secret), false, secret);
  assert.doesNotMatch(page.body, /\{\{|<!--|style="|\u0000/);
  // allowed: the name shows (never the id or the avatar's address, which holds the id)
  await call('PUT', '/api/profile/me', { sid, body: { showDiscord: true } });
  const shown = (await call('GET', '/u/Steve')).body;
  assert.match(shown, /Discord: <b>Bolek<\/b>/);
  assert.equal(shown.includes(BOLEK.id), false);
  // private: a plain 404 (the same as a nick nobody has)
  await call('PUT', '/api/profile/me', { sid, body: { public: false } });
  for (const nick of ['Steve', 'NikogoTakiego', 'Ala2']) {
    const missing = await call('GET', `/u/${nick}`);
    assert.equal(missing.status, 404, nick);
    assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
    assert.equal(missing.body.includes('Gram co wieczór'), false, nick);
  }
  await call('PUT', '/api/profile/me', { sid, body: { public: true } });
  // blocked in the community: no public profile either
  community.setBlocked(mcOf('Steve'), true, { by: OWNER.id });
  assert.equal((await call('GET', '/u/Steve')).status, 404);
  community.setBlocked(mcOf('Steve'), false, { by: OWNER.id });
  assert.equal((await call('GET', '/u/Steve')).status, 200);
  // not a nick: the address is nothing
  for (const bad of ['/u/a-b', '/u/' + 'x'.repeat(17), '/u/', '/u/Steve/x']) assert.equal((await call('GET', bad)).status, 404, bad);
  // robots.txt keeps the players' pages out of search engines; the sitemap does not list them
  const robots = (await call('GET', '/robots.txt')).body;
  assert.match(robots, /Disallow: \/profil\nDisallow: \/u\//);
  assert.equal((await call('GET', '/sitemap.xml')).body.includes('/profil'), false);
  // the own pages are noindex too
  for (const own of ['/profil', '/profil/polacz']) {
    const res = await call('GET', own);
    assert.equal(res.status, 200, own);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex', own);
    assert.equal(res.body.match(/<h1[ >]/g).length, 1, own);
  }
});

/** A 64×64 skin PNG: a face in `color` (where skins keep it) and hair on the hat layer. */
function skinPng(color) {
  const w = 64;
  const raw = Buffer.alloc((w * 4 + 1) * w);
  const put = (x, y, rgba) => raw.set(rgba, y * (w * 4 + 1) + 1 + x * 4);
  for (let y = 8; y < 16; y++) {
    for (let x = 8; x < 16; x++) put(x, y, y < 10 ? [70, 45, 30, 255] : y === 12 && (x === 9 || x === 14) ? [255, 255, 255, 255] : y === 12 && (x === 10 || x === 13) ? [40, 90, 200, 255] : y === 14 && x > 9 && x < 14 ? [120, 70, 50, 255] : color);
    for (let x = 40; x < 48; x++) if (y < 9) put(x, y, [60, 38, 25, 255]);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const COLORS = [[201, 154, 116, 255], [240, 196, 160, 255], [150, 105, 75, 255], [224, 172, 130, 255]];
/** Mojang, faked: every known account has a skin on textures.minecraft.net; `evil` points elsewhere. */
function fakeMojang({ evil = new Set() } = {}) {
  const asked = [];
  profiles.setSkinFetch(async (url) => {
    asked.push(String(url));
    const profile = /sessionserver\.mojang\.com\/session\/minecraft\/profile\/([0-9a-f]{32})$/.exec(url);
    if (profile) {
      const texture = evil.has(profile[1]) ? 'https://evil.example/skin.png' : `http://textures.minecraft.net/texture/${profile[1]}`;
      const value = Buffer.from(JSON.stringify({ textures: { SKIN: { url: texture } } })).toString('base64');
      return new Response(JSON.stringify({ id: profile[1], properties: [{ name: 'textures', value }] }), { status: 200 });
    }
    const skin = /^https:\/\/textures\.minecraft\.net\/texture\/([0-9a-f]{32})$/.exec(url);
    if (skin) return new Response(skinPng(COLORS[parseInt(skin[1][0], 16) % COLORS.length]), { status: 200 });
    if (/^https:\/\/cdn\.discordapp\.com\/avatars\/\d+\/[0-9a-f]{32}\.png\?size=128$/.test(url)) return new Response(skinPng(COLORS[0]), { status: 200 });
    return new Response('nope', { status: 404 });
  });
  return asked;
}

test('the head on the pages: Mojang\'s skin through this site – only for known players and only from textures.minecraft.net', async () => {
  profiles._skins.clear();
  const asked = fakeMojang({ evil: new Set([mcOf('Zly')]) });
  const steve = await call('GET', `/api/profile/skin/${mcOf('Steve')}`);
  assert.deepEqual([steve.status, steve.headers.get('content-type')], [200, 'image/png']);
  assert.ok(asked.some((u) => u === `https://textures.minecraft.net/texture/${mcOf('Steve')}`), 'fetched over https');
  // cached: no second trip to Mojang
  const before = asked.length;
  await call('GET', `/api/profile/skin/${mcOf('Steve')}`);
  assert.equal(asked.length, before);
  // an account the site never saw: the drawn face, and Mojang is not asked (not an open proxy)
  const unknown = await call('GET', `/api/profile/skin/${'0'.repeat(32)}`);
  assert.deepEqual([unknown.status, unknown.headers.get('content-type')], [200, 'image/svg+xml']);
  assert.equal(asked.some((u) => u.includes('0'.repeat(32))), false);
  // a texture address from elsewhere is never fetched
  launcherOf('Zly');
  const evil = await call('GET', `/api/profile/skin/${mcOf('Zly')}`);
  assert.equal(evil.headers.get('content-type'), 'image/svg+xml');
  assert.equal(asked.some((u) => u.includes('evil.example')), false);
  assert.equal((await call('GET', '/api/profile/skin/not-an-id')).status, 404);

  // the launcher's Discord avatar: this site's address – Discord's own one has the Discord ID in it
  const ala = webStore._state().users[ALA.id];
  ala.avatar = 'ab'.repeat(16);
  try {
    const linked = (await call('GET', '/api/launcher/link', { session: launcherOf('Ala1').session })).body;
    assert.equal(linked.discord.name, 'Ala');
    assert.match(linked.discord.avatar, new RegExp(`^${base}/api/profile/avatar/[0-9a-f]{32}$`));
    assert.equal(JSON.stringify(linked).includes(ALA.id), false, 'never the Discord id');
    const picture = await call('GET', new URL(linked.discord.avatar).pathname);
    assert.deepEqual([picture.status, picture.headers.get('content-type')], [200, 'image/png']);
    assert.ok(asked.includes(`https://cdn.discordapp.com/avatars/${ALA.id}/${'ab'.repeat(16)}.png?size=128`));
    // a token of nobody linked: nothing fetched
    const trips = asked.length;
    assert.equal((await call('GET', `/api/profile/avatar/${'0'.repeat(32)}`)).status, 404);
    assert.equal(asked.length, trips);
  } finally {
    ala.avatar = null;
  }
});

test('the 💎 Hammer+ role: a Discord account counts for the Hammer+ of its LINKED Minecraft accounts too', async () => {
  // Cela's linked account gets Hammer+ from somebody else's /hammerplus grant (no Discord account named on it)
  const before = plusrole.activeUsers(guild.id);
  assert.equal(before.has(CELA.id), false);
  hammerplus.grantKnown(guild.id, { mc: mcOf('Cela'), nick: 'Cela', days: 30, by: OWNER.id });
  assert.equal(plusrole.activeUsers(guild.id).has(CELA.id), true);
  assert.equal(await plusrole.sync(guild, CELA.id), 'added');
  assert.ok(guild.members.cache.get(CELA.id).roles.cache.some((r) => r.name === plusrole.ROLE_NAME));
  // the profile shows it
  const sid = await signIn(CELA);
  const me = (await call('GET', '/api/profile/me', { sid })).body;
  assert.ok(me.accounts[0].plus.until > Date.now() + 29 * 86_400_000);
  // unlinked: the role goes with the next sync (the website calls it right away)
  await call('DELETE', `/api/profile/accounts/${mcOf('Cela')}`, { sid });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(plusrole.activeUsers(guild.id).has(CELA.id), false);
  assert.equal(guild.members.cache.get(CELA.id).roles.cache.some((r) => r.name === plusrole.ROLE_NAME), false);
});

// ───────────── In a real browser: /profil, /u/<nick>, /profil/polacz, /konkurs at 1366 and 390 px ─────────────
function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();
const GALLERY = path.join(db.dataDir, 'gallery');
/** A screenshot in the gallery (a real picture from the site's own assets). */
function addPicture(name, title, { state = 'approved', source = 'graj.jpg', ago = 0 } = {}) {
  const id = `g_${crypto.randomBytes(6).toString('hex')}`;
  const file = `${id}.jpg`;
  fs.mkdirSync(GALLERY, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', source), path.join(GALLERY, file));
  const list = webStore.communityPart('gallery', () => []);
  list.unshift({ id, mc: mcOf(name), name, title, world: 'Survival', file, width: 1280, height: 720, bytes: 1, state, at: Date.now() - ago });
  webStore.communitySave();
  return id;
}

test('the profile, link and contest pages in a browser – both widths, no errors, nothing wider than the screen', { skip: !pw && 'Playwright is not installed' }, async () => {
  fakeMojang();
  profiles._skins.clear();
  const DAWID = person('200000000000000044', 'Dawid');
  const EWA = person('200000000000000045', 'Ewa');
  for (const u of [DAWID, EWA]) guild.addMember(u.id);
  const dawid = await signIn(DAWID);
  const ewa = await signIn(EWA);
  const ala = await signIn(ALA);
  await link(dawid, 'Dawid_PL');
  await link(dawid, 'DawidAlt');
  await link(ewa, 'EwaBuduje');
  // Ala keeps Ala1 and Ala3 (linked above) – she votes
  await call('PUT', '/api/profile/me', { sid: dawid, body: { about: 'Gram głównie na survivalu i budowaniu. Szukam ekipy do wspólnego miasta – piszcie na Discordzie!', showDiscord: true } });
  for (const [name, minutes] of [['Dawid_PL', 720], ['Dawid_PL', 600], ['DawidAlt', 95], ['EwaBuduje', 430]]) profiles.addPlaytime(mcOf(name), minutes);
  const results = webStore.communityPart('ranking', () => ({}));
  results[`${mcOf('Dawid_PL')}:rtx3060`] = { mc: mcOf('Dawid_PL'), name: 'Dawid_PL', gpu: 'NVIDIA GeForce RTX 3060', gpuKey: 'rtx3060', avg: 412, low1: 188, at: Date.now() };
  const pics = {
    zamek: addPicture('Dawid_PL', 'Zamek nad jeziorem', { source: 'graj.jpg', ago: 9000 }),
    noc: addPicture('Dawid_PL', 'Nocne miasto', { source: 'instancje.jpg', ago: 8000 }),
    las: addPicture('DawidAlt', 'Las o zachodzie', { source: 'mody.jpg', ago: 7000 }),
    wioska: addPicture('EwaBuduje', 'Wioska w górach', { source: 'optymalizacja.jpg', ago: 6000 }),
    ogrod: addPicture('EwaBuduje', 'Ogród z wiśniami', { source: 'klient.jpg', ago: 5000 }),
    ala: addPicture('Ala1', 'Wieża w chmurach', { source: 'og.jpg', ago: 4000 }),
  };
  // a past contest, settled with a real prize (the code goes onto Dawid_PL), then the one that runs now
  const owner = await signIn(OWNER);
  const made = await call('POST', '/api/admin/contests', { sid: owner, body: { title: 'Najpiękniejsza budowla', description: 'Pokaż swoją najlepszą budowlę.', start: null, end: Date.now() + 86_400_000, prizes: [30, 14, 7] } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const past = contests.all()[0];
  assert.equal((await call('POST', '/api/contest/entry', { sid: dawid, body: { contest: past.id, picture: pics.zamek } })).status, 200);
  assert.equal((await call('POST', '/api/contest/entry', { sid: ewa, body: { contest: past.id, picture: pics.wioska } })).status, 200);
  const entryOf = (c, picture) => contests.get(c.id).entries.find((e) => e.picture === picture).id;
  await call('POST', '/api/contest/vote', { sid: ala, body: { contest: past.id, entry: entryOf(past, pics.zamek) } });
  await call('POST', '/api/contest/vote', { sid: ewa, body: { contest: past.id, entry: entryOf(past, pics.zamek) } });
  await call('POST', '/api/contest/vote', { sid: dawid, body: { contest: past.id, entry: entryOf(past, pics.wioska) } });
  Object.assign(contests.get(past.id), { start: Date.now() - 8 * 86_400_000, end: Date.now() - 86_400_000 });
  const settled = await call('POST', `/api/admin/contests/${past.id}/winners`, { sid: owner, body: { announce: false } });
  assert.equal(settled.status, 200, JSON.stringify(settled.body));
  const now = await call('POST', '/api/admin/contests', { sid: owner, body: { title: 'Zimowy klimat', description: 'Śnieg, lód i światła – pokaż najbardziej zimowy zrzut ze swojego świata.\nNagrody dla trzech najlepszych!', start: null, end: Date.now() + 3 * 86_400_000 + 5 * 3_600_000, prizes: [30, 14, 7] } });
  assert.equal(now.status, 200, JSON.stringify(now.body));
  const running = contests.current();
  for (const [sid, picture] of [[dawid, pics.noc], [ewa, pics.ogrod], [ala, pics.ala], [dawid, pics.las]]) assert.equal((await call('POST', '/api/contest/entry', { sid, body: { contest: running.id, picture } })).status, 200);
  await call('POST', '/api/contest/vote', { sid: ewa, body: { contest: running.id, entry: entryOf(running, pics.noc) } });
  await call('POST', '/api/contest/vote', { sid: dawid, body: { contest: running.id, entry: entryOf(running, pics.ogrod) } });
  const linkFor = await linkCode('NowyGracz');
  // made from the address the browser comes from below: the launcher on the same computer
  const laptop = { 'x-forwarded-for': '10.31.0.7' };
  const sameComputer = await linkCode('EwaNaLaptopie', laptop);

  const sidValue = (cookie) => cookie.split('=').slice(1).join('=');
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const open = async (who) => {
        const context = await browser.newContext({ viewport });
        if (who) await context.addCookies([{ name: 'hs_sid', value: sidValue(who), url: base }]);
        await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.30.${w % 250}.${++ip % 250}` });
        const tab = await context.newPage();
        const problems = [];
        tab.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
        tab.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
        return { context, tab, problems };
      };
      const fits = (tab) => tab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      const shot = async (tab, name) => {
        if (!shots) return;
        await tab.evaluate(() => { document.querySelectorAll('.reveal').forEach((n) => n.classList.add('in')); window.scrollTo({ top: 0, behavior: 'instant' }); });
        await tab.waitForTimeout(150);
        await tab.screenshot({ path: `${shots}/${name}-${w}.png`, fullPage: true });
      };

      // „Mój profil” – signed out: the sign-in button
      let v = await open(null);
      await v.tab.goto(`${base}/profil`);
      await v.tab.locator('#profile-out').waitFor();
      assert.equal(await fits(v.tab), true);
      assert.deepEqual(v.problems, [], `signed-out /profil at ${w}`);
      await v.context.close();

      // „Mój profil” – Dawid: two accounts, numbers, a prize with its code, screenshots
      v = await open(dawid);
      await v.tab.goto(`${base}/profil`);
      await v.tab.locator('#profile-in').waitFor();
      await v.tab.waitForFunction(() => [...document.querySelectorAll('.mc-head img')].every((i) => i.complete && i.naturalWidth > 0));
      assert.equal(await v.tab.locator('#profile-name').textContent(), 'Dawid');
      assert.deepEqual(await v.tab.locator('.profile-account b').allTextContents(), ['Dawid_PL', 'DawidAlt']);
      assert.equal(await v.tab.locator('#profile-time').textContent(), '23 h 35 min');
      assert.equal(await v.tab.locator('#profile-fps').textContent(), '412 FPS');
      assert.equal(await v.tab.locator('#profile-public').isChecked(), true);
      assert.equal(await v.tab.locator('#profile-discord').isChecked(), true);
      assert.match(await v.tab.locator('#profile-prize-list').textContent(), /1\. miejsce – Najpiękniejsza budowla/);
      assert.match(await v.tab.locator('#profile-prize-list input').inputValue(), /^HP1\./);
      assert.equal(await v.tab.locator('#who').getAttribute('role'), 'link', 'the name in the header leads to the profile');
      // „O mnie”: the counter, then saving
      await v.tab.locator('#profile-about').fill('Gram głównie na survivalu i budowaniu. Szukam ekipy do wspólnego miasta – piszcie!');
      assert.match(await v.tab.locator('#profile-about-left').textContent(), /^\d+ znak/);
      await v.tab.locator('#profile-save').click();
      await v.tab.waitForFunction(() => document.getElementById('toast').textContent === 'Zapisano profil.');
      assert.equal(await fits(v.tab), true, `/profil at ${w}`);
      await shot(v.tab, 'profil');
      assert.deepEqual(v.problems, [], `/profil at ${w}`);
      // the header name opens the profile from another page
      await v.tab.goto(`${base}/galeria`);
      await v.tab.locator('#who[role="link"]').click();
      await v.tab.waitForURL(`${base}/profil`);
      await v.context.close();

      // the public profile – a visitor without an account
      v = await open(null);
      await v.tab.goto(`${base}/u/Dawid_PL`);
      await v.tab.waitForFunction(() => [...document.querySelectorAll('.mc-head img')].every((i) => i.complete && i.naturalWidth > 0));
      assert.equal(await v.tab.locator('h1').textContent(), 'Dawid_PL');
      assert.match(await v.tab.locator('.profile-discord').textContent(), /Dawid/);
      assert.equal(await fits(v.tab), true, `/u/ at ${w}`);
      await shot(v.tab, 'u-gracz');
      assert.deepEqual(v.problems, [], `/u/ at ${w}`);
      await v.context.close();

      // linking: Ala opens the launcher's link (her two accounts + this one = 3, still fine)
      v = await open(ala);
      await v.tab.goto(`${base}/profil/polacz?kod=${linkFor}`);
      await v.tab.locator('#link-ask').waitFor();
      assert.equal(await v.tab.locator('#link-mc').textContent(), 'NowyGracz');
      assert.equal(await v.tab.locator('#link-you').textContent(), 'Ala');
      assert.equal(await fits(v.tab), true, `/profil/polacz at ${w}`);
      await shot(v.tab, 'profil-polacz');
      if (w === 390) {
        // confirmed: straight on to the profile, which says what was linked (once – the address loses it)
        await v.tab.locator('#link-yes').click();
        await v.tab.waitForURL(`${base}/profil`);
        await v.tab.waitForFunction(() => document.getElementById('toast').textContent === 'Połączono konto NowyGracz z Twoim Discordem.');
        await v.tab.locator('.profile-account b', { hasText: 'NowyGracz' }).waitFor();
        await shot(v.tab, 'profil-polacz-gotowe');
      }
      assert.deepEqual(v.problems, [], `/profil/polacz at ${w}`);
      await v.context.close();
      // the launcher's „Zobacz swój profil” on the same computer: linked without a click, then the profile
      if (w === 1366) {
        v = await open(ewa);
        await v.context.setExtraHTTPHeaders(laptop);
        await v.tab.goto(`${base}/profil/polacz?kod=${sameComputer}`);
        await v.tab.waitForURL(`${base}/profil`);
        await v.tab.waitForFunction(() => document.getElementById('toast').textContent === 'Połączono konto EwaNaLaptopie z Twoim Discordem.');
        assert.equal(profiles.linkOf(mcOf('EwaNaLaptopie')), EWA.id);
        // the same link again (already linked): the profile at once, nothing said
        await v.tab.goto(`${base}/profil/polacz?kod=${await linkCode('EwaNaLaptopie', laptop)}`);
        await v.tab.waitForURL(`${base}/profil`);
        assert.deepEqual(v.problems, [], `/profil/polacz (same computer) at ${w}`);
        await v.context.close();
      }
      // signed out with a code: the sign-in button keeps the code
      v = await open(null);
      await v.tab.goto(`${base}/profil/polacz?kod=${linkFor}`);
      await v.tab.locator('#link-out').waitFor();
      assert.equal(await v.tab.locator('#link-login').getAttribute('href'), `/api/shop/auth/start?next=polacz&kod=${linkFor}`);
      await v.tab.goto(`${base}/profil/polacz?kod=zle`);
      await v.tab.locator('#link-bad').waitFor();
      assert.deepEqual(v.problems, [], `/profil/polacz signed out at ${w}`);
      await v.context.close();

      // the contest – Ewa votes, sees her own entry marked, the past results under it
      v = await open(ewa);
      await v.tab.goto(`${base}/konkurs`);
      await v.tab.locator('#contest-now').waitFor();
      await v.tab.waitForFunction(() => document.querySelectorAll('.contest-entry').length === 4);
      assert.equal(await v.tab.locator('#contest-title').textContent(), 'Zimowy klimat');
      assert.match(await v.tab.locator('#contest-clock').textContent(), /^3 dni 0[45]:\d\d:\d\d$/);
      assert.equal(await v.tab.locator('.contest-entry .pill', { hasText: 'Twój zrzut' }).count(), 1);
      assert.match(await v.tab.locator('#contest-past-list').textContent(), /Najpiękniejsza budowla.*1\. Dawid_PL \(2 głosy\)/);
      if (w === 1366) {
        const target = v.tab.locator('.contest-entry', { hasText: 'Wieża w chmurach' });
        await target.locator('button', { hasText: 'Głosuj' }).click();
        await v.tab.waitForFunction(() => /Oddano głos/.test(document.getElementById('toast').textContent));
        await v.tab.locator('.contest-entry.voted', { hasText: 'Wieża w chmurach' }).waitFor();
      }
      assert.equal(await fits(v.tab), true, `/konkurs at ${w}`);
      await shot(v.tab, 'konkurs');
      assert.deepEqual(v.problems, [], `/konkurs at ${w}`);
      await v.context.close();
    }
  } finally {
    await browser.close();
  }
});
