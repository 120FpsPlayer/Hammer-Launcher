'use strict';

// „Prezent dla znajomego” (the owner, 29 December: „kupujesz rzecz komuś z listy znajomych, a jemu wyskakuje „Prezent od…””) –
// src/web/friendgifts.js over real HTTP: who may get what, the price, one gift for one click, what the friend's launcher shows.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { plain, theirs } = require('./helpers/seasonIds');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const plusset = require('../src/web/plusset');
const agentActions = require('../src/web/agentactions');
const agentMore = require('../src/web/agentmore');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000041', 'Pomocnik');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Grumm: 'b6f3c1d2e4a54b7c9d8e0f1a2b3c4d5e', Kaz: '4b1d0e7a9c2f4e3b8a6d5c4b3a291807', Cennik: '5c2e1f8b0d3a4f4c9b7e6d5c4b3a2918' };
const plusRunning = new Set();

let fakes;
let guild;
let site;
const logs = [];
let base;
let ip = 0;
const sids = {};

test.before(async () => {
  // (a fixed day: what a season, a month or a year changes must not depend on when the tests run)
  test.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') });
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  guild.addMember(ADMIN.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  launcher.setProfileFetch(async (url, { headers }) => {
    const nick = String(headers.authorization).replace('Bearer token-', '');
    return MC[nick] ? { ok: true, status: 200, json: async () => ({ id: MC[nick], name: nick }) } : { ok: false, status: 401, json: async () => ({}) };
  });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: async (id) => (id === OWNER.id ? 'owner' : id === ADMIN.id ? 'admin' : null), log: async (t) => logs.push(t), plus: { ...website.panelPlus, running: (mc) => plusRunning.has(mc) },
    featuredAdmin: website.panelFeatured, referrals: website.panelReferrals, shopBought: async (who, bought) => logs.push(`bought ${who.name} ${bought.key} dla ${bought.to?.name}`),
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, ADMIN]) sids[u.id] = await signIn(u);
});
test.after(() => {
  test.mock.timers.reset();
  site?.close();
  fakes?.server.close();
  launcher.setProfileFetch(null);
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function call(method, pathname, { who, body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.7.${Math.floor(++ip / 250)}.${ip % 250}`, ...(who && { cookie: sids[who.id] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a page
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
const ok = (res) => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const refused = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.match(res.body.error, pattern);
};
/** The launcher of one player: its community session in X-Hammer-Session. */
const sessionOf = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
const shopOf = (nick, query = '') => call('GET', `/api/launcher/shop${query}`, { headers: sessionOf(nick) });
const buy = (nick, key) => call('POST', '/api/launcher/shop/buy', { body: { key }, headers: sessionOf(nick) });
const claim = (nick) => call('POST', '/api/launcher/shop/claim', { body: {}, headers: sessionOf(nick) });
const checkout = (nick, pack) => call('POST', '/api/launcher/shop/checkout', { body: { consent: true, pack, requestId: crypto.randomUUID() }, headers: sessionOf(nick) });
const mcToken = (nick) => ({ 'x-minecraft-token': `token-${nick}` });
const wear = (nick, body) => call('PUT', '/api/launcher/cape', { body, headers: mcToken(nick) });
const entry = (state, key) => state.catalogue.find((e) => e.key === key);
const give = (nick, amount) => shop.grant({ mc: MC[nick], name: nick }, amount);


const community = require('../src/web/community');
const chat = require('../src/web/chat');
const friendgifts = require('../src/web/friendgifts');
const limited = require('../src/web/limited');

function befriend(a, b) {
  const all = webStore.communityPart('friends', () => ({}));
  for (const [x, y] of [[a, b], [b, a]]) {
    all[MC[x]] ??= { friends: {}, incoming: {}, outgoing: {} };
    all[MC[x]].friends[MC[y]] = 1;
  }
}
const offer = (nick, key) => call('GET', `/api/launcher/shop/gift?key=${encodeURIComponent(key)}`, { headers: sessionOf(nick) });
const gift = (nick, to, key, more = {}) => call('POST', '/api/launcher/shop/gift', { body: { key, to: MC[to] ?? to, requestId: crypto.randomUUID(), ...more }, headers: sessionOf(nick) });
const items = async (nick, launcherVersion = '2.1.1') => ok(await call('GET', '/api/launcher/items', { headers: { ...mcToken(nick), 'user-agent': `Hammer-Launcher/${launcherVersion} (Windows)` } }));
/** A thing that is not today's deal (its price would not be the kind's). */
const plainKey = (kind, from = 0) => shop.FOR_SALE.filter((e) => e.kind === kind && e.key !== shop.dealOf()?.key && !limited.isLimited(e.key))[from].key;

test('a thing for a friend: paid by the giver at the full price, on the friend\'s account at once, „Prezent od…” in their launcher', async () => {
  for (const n of ['Steve', 'Alex', 'Jeb']) sessionOf(n); // (they have been in the launcher)
  befriend('Steve', 'Alex');
  const hat = plainKey('hat', 1);
  const name = shop.labelOf(shop.BY_KEY.get(hat));
  give('Steve', 1000);
  plusRunning.add(MC.Steve); // Hammer+ makes one's own things cheaper, not a friend's
  try {
    const { gift: o } = ok(await offer('Steve', hat));
    assert.deepEqual({ ...o, friends: o.friends.map((f) => [f.name, f.has]) }, { key: hat, name, price: 350, balance: 1000, left: friendgifts.A_DAY, text: 60, friends: [['Alex', false]] });
    const waiting = call('GET', '/api/launcher/chat?since=0&wait=0', { headers: sessionOf('Alex') });
    assert.equal(ok(await waiting).gifts, null);
    const { given, shop: after } = ok(await gift('Steve', 'Alex', hat, { text: '  Wszystkiego   najlepszego! ', price: 350 }));
    const { season: _xp, ...told } = given; // (XP of the season that runs – only when one does)
    assert.deepEqual({ ...told, id: 0 }, { id: 0, key: hat, name, to: { mc: MC.Alex, name: 'Alex' }, price: 350, hammers: 650 });
    assert.equal(after.hammers, 650);
    assert.equal(logs.at(-1), `bought Steve ${hat} dla Alex`, 'the team\'s log says for whom');
    assert.equal(entry(after, hat).owned, false, 'the giver has not got it');
    assert.equal(entry(ok(await shopOf('Alex')).shop, hat).owned, true);
    assert.equal(ok(await shopOf('Alex')).shop.hammers, 0, 'never młotki');
    const line = after.history.find((l) => l.why === 'present');
    assert.deepEqual([line.d, line.text, line.key], [-350, `Prezent dla Alex: ${name}`, hat]);
    // the friend's launcher: the answer it waits for names a newer present, and asks for it
    assert.ok(ok(await call('GET', '/api/launcher/chat?since=0&wait=0', { headers: sessionOf('Alex') })).gifts >= Date.now() - 5000);
    const [mine] = (await items('Alex')).gifts;
    assert.deepEqual({ ...mine, at: 0, id: 0 }, {
      id: 0, at: 0, text: 'Wszystkiego najlepszego!', from: { mc: MC.Steve, name: 'Steve' }, notify: { title: 'Prezent od Steve', text: `${name} – „Wszystkiego najlepszego!”` },
      code: '', name: 'Prezent od Steve', already: false, hammers: null, plus: null, things: [{ key: hat, kind: 'hat', id: hat.split('/')[1], name, had: false }], failed: [],
    });
    assert.equal((await items('Alex', '2.0.7')).gifts[0].notify, undefined, 'an older launcher has only the window');
    // a second one of the same makes no sense
    assert.deepEqual(ok(await offer('Steve', hat)).gift.friends.map((f) => f.has), [true]);
    refused(await gift('Steve', 'Alex', hat), 409, /Alex ma to już na zawsze/);
    assert.equal(shop.balanceOf(MC.Steve), 650);
  } finally {
    plusRunning.delete(MC.Steve);
  }
});

test('one click is one gift, whatever the internet does with it', async () => {
  befriend('Steve', 'Jeb');
  give('Steve', 2000);
  const key = plainKey('trail', 2);
  const requestId = crypto.randomUUID();
  const before = shop.balanceOf(MC.Steve);
  const first = ok(await gift('Steve', 'Jeb', key, { requestId })).given;
  const again = ok(await gift('Steve', 'Jeb', key, { requestId })).given;
  assert.equal(again.id, first.id);
  assert.equal(again.already, true);
  assert.equal(shop.balanceOf(MC.Steve), before - 300);
  refused(await gift('Steve', 'Jeb', plainKey('trail', 3), { requestId: 'x' }), 400, /jeszcze raz/);
});

test('only friends, only what is sold, never dearer than what was seen, never for nothing', async () => {
  const key = plainKey('halo', 1);
  refused(await gift('Steve', 'Notch', key), 403, /listy znajomych/);
  refused(await gift('Steve', 'Steve', key), 403, /listy znajomych/);
  refused(await gift('Steve', 'zle', key), 403, /listy znajomych/);
  refused(await gift('Steve', 'Alex', 'sky/sky_neon'), 404, /Tego nie ma już/);
  refused(await gift('Steve', 'Alex', 'title/title_ceo'), 404, /Tego nie ma już/);
  refused(await gift('Steve', 'Alex', 'wings/s1phoenix'), 404, /Tego nie ma już/);
  refused(await gift('Steve', 'Alex', key, { price: 10 }), 409, /Cena się zmieniła – teraz to 300/);
  refused(await gift('Alex', 'Steve', key), 402, /Brakuje Ci 300/);
  assert.equal(shop.heldKeys(MC.Steve).has(key), false);
  refused(await call('GET', '/api/launcher/shop/gift?key=hat/crown'), 401, /Sesja launchera/);
  refused(await call('PUT', '/api/launcher/shop/gift', { body: {}, headers: sessionOf('Steve') }), 405, /Niedozwolona/);
});

test('the words that go with it: short, clean, no links', async () => {
  const key = plainKey('halo', 2);
  refused(await gift('Steve', 'Alex', key, { text: 'x'.repeat(61) }), 400, /najwyżej 60/);
  for (const text of ['wejdź na www.cos.com', 'https://zlo.example', 'discord.gg/abc', 'darmowe-skiny.xyz']) refused(await gift('Steve', 'Alex', key, { text }), 400, /linków/);
  refused(await gift('Steve', 'Alex', key, { text: 'ty k.u.r.w.o' }), 400, /nie można użyć/);
  assert.equal(shop.heldKeys(MC.Alex).has(key), false);
  ok(await gift('Steve', 'Alex', key, { text: 'Łap, żółwiu! :) 100%' }));
});

test('what only their Hammer+ lends can be given; an item on a code too; an edition that is over cannot', async () => {
  give('Steve', 5000);
  const key = plainKey('neck', 1);
  plusRunning.add(MC.Alex);
  try {
    assert.equal(shop.heldKeys(MC.Alex, Date.now(), { forGood: true }).has(key), false);
    ok(await gift('Steve', 'Alex', key));
    assert.equal(shop.heldKeys(MC.Alex, Date.now(), { forGood: true }).has(key), true);
  } finally {
    plusRunning.delete(MC.Alex);
  }
  const item = codes.addItem({ code: 'OGDLAKOLEGI', name: 'Korona założycieli', type: 'cosmetic', slot: 'hat', ref: 'crown', maxPeople: 1, og: true, price: 500 }, OWNER.id);
  const given = ok(await gift('Steve', 'Alex', `item/${item.id}`)).given;
  assert.deepEqual([given.name, given.price], ['Korona założycieli', 500]);
  assert.ok(codes.ownedBy(MC.Alex).some((h) => h.item.id === item.id));
  assert.equal((await items('Alex')).gifts.find((g) => g.id === given.id).things[0].item.name, 'Korona założycieli');
  refused(await gift('Steve', 'Jeb', `item/${item.id}`), 409, /Nic nie zostało pobrane|zabrakło|już nie/i);
  const over = plainKey('back', 2);
  shop.setLimited({ key: over, until: Date.now() + 1_200_000, outOfPlus: true }, { by: OWNER.id });
  assert.throws(() => friendgifts.give({ mc: MC.Steve, name: 'Steve' }, { key: over, to: MC.Alex, requestId: crypto.randomUUID() }, { now: Date.now() + 1_300_000 }), (e) => e.status === 410);
});

test('the owner\'s switch: a Hammer+ discount on presents, off until he says so', async () => {
  const key = plainKey('shoes', 3);
  plusRunning.add(MC.Steve);
  try {
    assert.equal(ok(await offer('Steve', key)).gift.price, 250);
    const saved = ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { giftPlus: true } }));
    assert.equal(JSON.stringify(saved).includes('"giftPlus":true'), true);
    assert.equal(ok(await offer('Steve', key)).gift.price, 125);
    shop.setSettings({ daily: 10 });
    assert.equal(friendgifts.plusCounts(), true, 'another change leaves it');
    shop.setSettings({ giftPlus: false });
    assert.equal(ok(await offer('Steve', key)).gift.price, 250);
  } finally {
    plusRunning.delete(MC.Steve);
  }
});

test('twenty a day; a friend who left the list gets nothing more', () => {
  const who = { mc: MC.Steve, name: 'Steve' };
  give('Steve', 50_000);
  const now = Date.now();
  const left = friendgifts.offer(who, plainKey('emote'), { now }).left;
  const keys = shop.FOR_SALE.filter((e) => e.kind === 'emote').map((e) => e.key);
  for (let i = 0; i < left; i += 1) friendgifts.give(who, { key: keys[i], to: MC.Jeb, requestId: crypto.randomUUID() }, { now });
  assert.throws(() => friendgifts.give(who, { key: keys[left], to: MC.Jeb, requestId: crypto.randomUUID() }, { now }), (e) => e.status === 429);
  friendgifts.give(who, { key: keys[left], to: MC.Jeb, requestId: crypto.randomUUID() }, { now: now + 86_400_000 });
  assert.equal(friendgifts.forAccount(MC.Jeb, now + 86_400_000).length, 5, 'the newest five');
  assert.equal(friendgifts.forAccount(MC.Jeb, now + 40 * 86_400_000).length, 0);
  community.unfriend?.(MC.Steve, MC.Jeb);
  delete webStore.communityPart('friends', () => ({}))[MC.Steve].friends[MC.Jeb];
  assert.throws(() => friendgifts.give(who, { key: keys[left + 1], to: MC.Jeb, requestId: crypto.randomUUID() }, { now: now + 2 * 86_400_000 }), (e) => e.status === 403);
  chat._reset({ wipe: true });
});
