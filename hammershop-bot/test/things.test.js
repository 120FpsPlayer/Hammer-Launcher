'use strict';

// „Przedmioty” (the owner, 26 December): „Daj teraz” – a thing for everybody at once and for whoever comes until a day, „Cofnij”,
// the titles to earn whose rules the owner changes (OG: until when), who has a thing, one player – src/web/drops.js,
// src/web/titles.js, src/web/thingsadmin.js, and what the launcher gets of it. Over real HTTP; fakes for Mojang and Discord.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const hammerplus = require('../src/features/hammerplus');
const plus = require('../src/lib/plus');
const launcher = require('../src/web/launcher');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const drops = require('../src/web/drops');
const titles = require('../src/web/titles');
const profiles = require('../src/web/profiles');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000077', 'Admin');
const DAY = 86_400_000;
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Grumm: 'e6b5c088068044df9e1b9bf11792291b', Nowy: '0f0e0d0c0b0a49098807060504030201' };
const account = (nick) => ({ mc: MC[nick], name: nick });

let fakes;
let site;
let base;
let ip = 0;
const logs = [];
const sids = {};
const nextIp = () => `10.91.${Math.floor(++ip / 250)}.${(ip % 250) + 1}`;

test.before(async () => {
  // (a fixed day before the first season: what a season or a year changes must not depend on when the tests run)
  test.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') });
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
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
    catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: async (id) => (id === ADMIN.id ? 'admin' : website.panelLevel(id)), log: async (t) => logs.push(t), plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals, creators: website.panelCreators,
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
  hammerplus.setFetch(null);
  launcher.setProfileFetch(null);
  site?.close();
  fakes?.server.close();
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
async function admin(method, route, body, user = OWNER) {
  const res = await realFetch(`${base}/api/admin/${route}`, { method, headers: { cookie: sids[user.id], origin: base, 'x-forwarded-for': nextIp(), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
/** The launcher's own question: what does this account hold? */
const items = async (nick, version = '2.0.6') => (await realFetch(`${base}/api/launcher/items`, { headers: { 'x-minecraft-token': `token-${nick}`, 'user-agent': `HammerLauncher/${version}`, 'x-forwarded-for': nextIp() } })).json();

function reset() {
  for (const k of ['drops', 'wallets', 'titleRules', 'limited', 'welcome']) delete webStore.shop(true)[k];
  webStore.shop(true).wallets = {};
  const players = webStore.communityPart('players', () => ({}));
  for (const k of Object.keys(players)) delete players[k];
  webStore.codes(true).items = [];
  titles.forget();
  logs.length = 0;
}
/** Steve has been here for a year, Alex for a month, Notch came ages ago and plays no more. */
function seed(now = Date.now()) {
  reset();
  sessions.remember(MC.Steve, 'Steve', now - 300 * DAY);
  sessions.remember(MC.Steve, 'Steve', now - 2 * 3_600_000);
  sessions.remember(MC.Alex, 'Alex', now - 20 * DAY);
  sessions.remember(MC.Notch, 'Notch', now - 200 * DAY);
}
const holds = (nick, key) => shop.heldKeys(MC[nick]).has(key);

test('„Daj teraz” for everybody: it is on every account at once, had before = nothing doubled, and „Cofnij” takes only that', async () => {
  seed();
  shop.giveThing(account('Alex'), 'wings/galaxy', { now: Date.now() - DAY }); // hers already
  const body = { parts: [{ type: 'thing', key: 'wings/galaxy' }, { type: 'hammers', amount: 250 }], who: { type: 'all' }, name: 'Święta!', text: 'Dzięki, że gracie' };
  const before = await admin('POST', 'things/drops/preview', body);
  assert.equal(before.status, 200);
  assert.deepEqual([before.body.people, before.body.hammers, before.body.whoText], [3, 750, 'wszyscy gracze launchera']);
  assert.equal(drops.list().length, 0, 'a preview gives nothing');

  const r = await admin('POST', 'things/drops', body);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.done, { people: 3, had: 0, failed: 0, why: null });
  for (const nick of ['Steve', 'Alex', 'Notch']) {
    assert.ok(holds(nick, 'wings/galaxy'), nick);
    assert.equal(shop.balanceOf(MC[nick]), 250);
  }
  assert.match(logs.at(-1), /^🎀 Rozdanie „Święta!”: 250 młotków, Skrzydła: Galaktyczne|^🎀 Rozdanie „Święta!”: Skrzydła: Galaktyczne, 250 młotków/);
  // the launcher: the thing among the items, usable, and the present to show – hers without the wings she had
  const steve = await items('Steve');
  assert.ok(steve.unlocked.wings.includes('galaxy'));
  assert.equal(steve.gifts.length, 1);
  assert.deepEqual([steve.gifts[0].name, steve.gifts[0].text, steve.gifts[0].hammers.amount, steve.gifts[0].things[0].key, steve.gifts[0].things[0].had], ['Święta!', 'Dzięki, że gracie', 250, 'wings/galaxy', false]);
  assert.equal((await items('Alex')).gifts[0].things[0].had, true);

  // „Cofnij”: Steve spent some; Alex keeps her own wings
  shop.grant(account('Steve'), -200, { note: 'wydane' });
  const id = r.body.drop.id;
  const undone = await admin('DELETE', `things/drops/${id}`);
  assert.deepEqual(undone.body.undone, { people: 3, things: 2, hammers: 550 });
  assert.deepEqual(['Steve', 'Alex', 'Notch'].map((n) => [holds(n, 'wings/galaxy'), shop.balanceOf(MC[n])]), [[false, 0], [true, 0], [false, 0]]);
  assert.deepEqual((await items('Steve')).gifts, []);
  assert.equal((await admin('DELETE', `things/drops/${id}`)).status, 409, 'only once');
});

test('„Wyślij też powiadomienie na ekran”: the owner\'s title and words go to the launcher; without the window only a launcher that knows notes is told', async () => {
  seed();
  const parts = [{ type: 'hammers', amount: 50 }];
  const give = async (body) => (await admin('POST', 'things/drops', { parts, who: { type: 'nicks', nicks: 'Steve' }, ...body })).body.drop;
  // not ticked: no note
  assert.equal((await give({ name: 'Cicho' })).notify, null);
  assert.equal((await items('Steve', '2.1.1')).gifts[0].notify, undefined);
  assert.doesNotMatch(logs.at(-1), /powiadomieniem/);
  // ticked: trimmed to what the note has room for; the older launcher gets its window as before
  const d = await give({ name: 'Święta', notify: { title: `  Wesołych\nświąt! ${'x'.repeat(60)}`, text: 'y'.repeat(300), extra: 1 } });
  assert.deepEqual([d.notify.title.length, d.notify.title.startsWith('Wesołych świąt!'), d.notify.text.length, Object.keys(d.notify)], [30, true, 120, ['title', 'text']]);
  assert.match(logs.at(-1), /🔔 z powiadomieniem na ekranie/);
  assert.deepEqual((await items('Steve', '2.1.1')).gifts[0].notify, d.notify);
  assert.equal((await items('Steve', '2.1.1')).gifts[0].window, undefined);
  assert.equal((await items('Steve', '2.0.7')).gifts.length, 2);
  // the note alone, in the launcher's own words: a launcher that would open its window instead is not told
  const only = await give({ name: 'Samo powiadomienie', quiet: true, notify: {} });
  assert.deepEqual(only.notify, { title: '', text: '' });
  const fresh = (await items('Steve', '2.1.1')).gifts[0];
  assert.deepEqual([fresh.id, fresh.window, fresh.notify], [only.id, false, { title: '', text: '' }]);
  assert.equal((await items('Steve', '2.0.7')).gifts.some((g) => g.id === only.id), false);
  assert.equal(drops.newestAt(), drops.byId(only.id).at, 'the news feed makes launchers ask for it too');
  assert.equal(drops.lastFor(MC.Steve), drops.byId(only.id).got[MC.Steve].at);
  assert.equal(drops.lastFor(MC.Alex), null, 'it was not for Alex');
  // neither: nobody is told
  const silent = await give({ quiet: true });
  assert.ok(drops.newestAt() < drops.byId(silent.id).at || drops.newestAt() === drops.byId(only.id).at);
  assert.equal((await items('Steve', '2.1.1')).gifts.some((g) => g.id === silent.id), false);
  // changed later, taken off
  assert.deepEqual((await admin('PUT', `things/drops/${only.id}`, { notify: { title: 'Hej!', text: '' } })).body.drops.find((x) => x.id === only.id).notify, { title: 'Hej!', text: '' });
  assert.equal((await admin('PUT', `things/drops/${only.id}`, { notify: null })).body.drops.find((x) => x.id === only.id).notify, null);
  assert.equal((await items('Steve', '2.1.1')).gifts.some((g) => g.id === only.id), false);
  // the panel says it while the published launcher is older than the one that shows notes
  const real = webStore.currentRelease;
  try {
    for (const [version, waits] of [['2.0.7', true], ['2.1.1', false], ['2.2.0', false]]) {
      webStore.currentRelease = () => ({ version });
      const { notifyWaits, notifyFrom, limits } = (await admin('GET', 'things')).body;
      assert.deepEqual([version, notifyWaits, notifyFrom, limits.notify], [version, waits, '2.1.1', { title: 30, text: 120 }]);
    }
  } finally {
    webStore.currentRelease = real;
  }
});

test('whom it is for: who plays, who came before a date, who has Hammer+, chosen nicknames – and new players until a day', async () => {
  const now = Date.now();
  seed(now);
  const who = (w) => drops.audience({ type: 'all', ...w }, { now, plusOf: (mc) => mc === MC.Notch }).map((p) => p.name).sort();
  assert.deepEqual(who({}), ['Alex', 'Notch', 'Steve']);
  assert.deepEqual(who({ type: 'active', days: 7 }), ['Steve']);
  assert.deepEqual(who({ type: 'active', days: 30 }), ['Alex', 'Steve']);
  assert.deepEqual(who({ type: 'before', before: now - 100 * DAY }), ['Notch', 'Steve']);
  assert.deepEqual(who({ type: 'plus' }), ['Notch']);

  // chosen nicknames: also one who has never opened the launcher; an unknown one stops it before anything is given
  const part = [{ type: 'thing', key: 'hat/crown' }];
  const typo = await admin('POST', 'things/drops', { parts: part, who: { type: 'nicks', nicks: 'Jeb, NieMaTakiego' } });
  assert.equal(typo.status, 400);
  assert.match(typo.body.error, /NieMaTakiego/);
  assert.ok(!holds('Jeb', 'hat/crown'));
  const one = await admin('POST', 'things/drops', { parts: part, who: { type: 'nicks', nicks: 'jeb' } });
  assert.deepEqual([one.status, one.body.done.people], [200, 1]);
  assert.ok(holds('Jeb', 'hat/crown'));
  assert.ok(!holds('Steve', 'hat/crown'));
  assert.match(logs.at(-1), /`Jeb` · dostało 1 osoba/);

  // until a day: Grumm signs in for the first time and has it – nothing typed, nothing clicked, and only once
  const open = await admin('POST', 'things/drops', { parts: [{ type: 'thing', key: 'title/title_og' }, { type: 'hammers', amount: 100 }], who: { type: 'all' }, until: now + 3 * DAY });
  assert.equal(open.body.drop.state, 'open');
  assert.ok(!holds('Grumm', 'title/title_og'));
  const first = await items('Grumm');
  assert.ok(first.unlocked.title.includes('title_og'));
  assert.equal(first.gifts[0].hammers.amount, 100);
  await items('Grumm');
  assert.equal(shop.balanceOf(MC.Grumm), 100, 'never twice');
  // „Zakończ teraz”, and the date can be moved again
  const id = open.body.drop.id;
  assert.equal((await admin('PUT', `things/drops/${id}`, { end: true })).body.drops.find((d) => d.id === id).state, 'over');
  assert.equal((await admin('PUT', `things/drops/${id}`, { until: now + 9 * DAY, name: 'Dla nowych' })).body.drops.find((d) => d.id === id).name, 'Dla nowych');
  assert.ok(drops.open(drops.byId(id)));
  assert.equal((await admin('PUT', `things/drops/${id}`, { until: now - DAY })).status, 400);
  // „Kto dostał”, searched by nick
  const people = await admin('GET', `things/drops/${id}/people?q=grumm`);
  assert.deepEqual(people.body.items.map((p) => [p.nick, p.status]), [['Grumm', 'given']]);
});

test('„Prezent na start”: a switch – every account that comes for the first time gets it once, whatever it gives later; who was here gets nothing', async () => {
  seed();
  const parts = [{ type: 'thing', key: 'wings/galaxy' }, { type: 'hammers', amount: 100 }];
  assert.deepEqual([(await admin('GET', 'things')).body.welcome.on, (await admin('GET', 'things')).body.welcome.name], [false, 'Prezent na start']);
  assert.equal((await admin('PUT', 'things/welcome', { on: true, parts })).status, 200);
  assert.equal((await admin('PUT', 'things/welcome', { on: true, parts }, ADMIN)).status, 403, 'only the owner');
  assert.match(logs.at(-1), /Prezent na start \*\*włączony\*\*: każdy nowy gracz dostaje .*100 młotków/);

  await items('Steve'); // here for a year
  assert.ok(!holds('Steve', 'wings/galaxy'));
  sessions.remember(MC.Nowy, 'Nowy', Date.now()); // the launcher signs in, then asks what the account holds
  const first = await items('Nowy');
  assert.deepEqual([first.gifts.length, first.gifts[0].name, first.gifts[0].hammers.amount, first.unlocked.wings.includes('galaxy')], [1, 'Prezent na start', 100, true]);
  await items('Nowy');
  assert.equal(shop.balanceOf(MC.Nowy), 100, 'once');

  // other words: the same present goes on; other things: a new one – and nobody gets two
  let w = (await admin('PUT', 'things/welcome', { name: 'Witaj!', text: 'Miło, że jesteś' })).body.welcome;
  const running = w.drop;
  assert.deepEqual([w.on, w.name, w.people, drops.byId(running).name], [true, 'Witaj!', 1, 'Witaj!']);
  w = (await admin('PUT', 'things/welcome', { parts: [{ type: 'hammers', amount: 40 }] })).body.welcome;
  assert.notEqual(w.drop, running);
  assert.deepEqual([drops.open(drops.byId(running)), drops.open(drops.byId(w.drop)), w.people], [false, true, 1]);
  await items('Nowy');
  assert.equal(shop.balanceOf(MC.Nowy), 100);

  // the running one is changed in its own place only; off = the next newcomer gets nothing, the set waits
  assert.equal((await admin('PUT', `things/drops/${w.drop}`, { end: true })).status, 409);
  assert.equal((await admin('DELETE', `things/drops/${w.drop}`)).status, 409);
  w = (await admin('PUT', 'things/welcome', { on: false })).body.welcome;
  assert.deepEqual([w.on, w.parts.length, w.drop, drops.list().some((d) => drops.open(d))], [false, 1, null, false]);
  const players = webStore.communityPart('players', () => ({}));
  delete players[MC.Nowy];
  for (const d of drops.list()) delete d.got[MC.Nowy];
  sessions.remember(MC.Nowy, 'Nowy', Date.now());
  assert.equal((await items('Nowy')).gifts.length, 0);
  // on again: who came while it was off is no newcomer any more
  assert.equal((await admin('PUT', 'things/welcome', { on: true })).status, 200);
  players[MC.Nowy].first -= 60_000;
  assert.equal((await items('Nowy')).gifts.length, 0);

  // nothing to give: said, and the switch stays as it was
  const none = await admin('PUT', 'things/welcome', { parts: [] });
  assert.equal(none.status, 400);
  assert.match(none.body.error, /Wybierz, co dostaje nowy gracz/);
  assert.equal((await admin('GET', 'things')).body.welcome.on, true);
});

test('„Prezent na start” from an offer; a limited edition that ended falls out of it, the rest is still given', async () => {
  seed();
  const offer = require('../src/web/offers').add({ name: 'Pakiet startowy', price: 1500, billing: 'once', plus: 'days', plusDays: 7, hammers: 500, things: ['pet/duck'], active: false }, OWNER.id);
  const set = (await admin('GET', 'things')).body.offers.find((o) => o.id === offer.id);
  assert.deepEqual(set.parts, [{ type: 'plus', days: 7 }, { type: 'hammers', amount: 500 }, { type: 'thing', key: 'pet/duck' }]);
  await admin('PUT', 'things/welcome', { on: true, parts: [{ type: 'hammers', amount: 30 }, { type: 'thing', key: 'pet/duck' }] });
  webStore.shop(true).limited = { 'pet/duck': { from: null, until: Date.now() - 1000, at: Date.now() - DAY, by: OWNER.id } };
  sessions.remember(MC.Nowy, 'Nowy', Date.now());
  const got = await items('Nowy');
  assert.equal(shop.balanceOf(MC.Nowy), 30);
  assert.ok(!holds('Nowy', 'pet/duck'), 'nobody new gets a thing whose time is over');
  assert.equal(got.gifts[0].hammers.amount, 30);
  assert.equal((await admin('GET', 'things')).body.welcome.now.failed, 1);
});

test('an item with a number of pieces: the longest here get them first, the rest is told and tried again; Hammer+ comes with it', async () => {
  seed();
  const item = codes.addItem({ type: 'cosmetic', slot: 'cape', ref: 'galaxy', name: 'OG peleryna', code: 'OGCAPE', og: true, maxPeople: 2 }, '1');
  const body = { parts: [{ type: 'thing', key: `item/${item.id}` }], who: { type: 'all' } };
  assert.deepEqual((await admin('POST', 'things/drops/preview', body)).body.short, [{ name: 'OG peleryna', left: 2 }]);
  const r = await admin('POST', 'things/drops', body);
  assert.deepEqual([r.body.done.people, r.body.done.failed], [2, 1]);
  assert.match(r.body.done.why, /Wszystkie sztuki są już rozdane/);
  assert.deepEqual(item.owners.map((o) => [o.nick, o.n]), [['Steve', 1], ['Notch', 2]]);
  // more pieces: Alex gets hers when her launcher asks
  codes.updateItem(item.id, { maxPeople: 5 });
  const alex = await items('Alex');
  assert.equal(alex.gifts[0].things[0].n, 3);
  assert.deepEqual(drops.counts(drops.byId(r.body.drop.id)), { people: 3, had: 0, failed: 0, why: null });

  const plus = await admin('POST', 'things/drops', { parts: [{ type: 'plus', days: 7 }], who: { type: 'nicks', nicks: 'Steve' } });
  assert.equal(plus.body.done.people, 1);
  const until = website.panelPlus.until(MC.Steve);
  assert.ok(Math.abs(until * 1000 - (Date.now() + 7 * DAY)) < 60_000);
  await items('Steve');
  assert.equal(website.panelPlus.until(MC.Steve), until, 'no second week');
});

test('a limited edition that is over is given to nobody new, and what the form lacks is said', async () => {
  seed();
  shop.setLimited({ outOfPlus: true, key: 'pet/unicorn', until: Date.now() + DAY });
  shop.setLimited({ key: 'pet/unicorn', end: true });
  const late = await admin('POST', 'things/drops', { parts: [{ type: 'thing', key: 'pet/unicorn' }], who: { type: 'all' } });
  assert.equal(late.status, 400);
  assert.ok(!holds('Steve', 'pet/unicorn'));
  for (const [body, why] of [
    [{ parts: [], who: { type: 'all' } }, /Wybierz/], [{ parts: [{ type: 'hammers', amount: 5 }], who: {} }, /komu/], [{ parts: [{ type: 'hammers', amount: 5 }], who: { type: 'active', days: 0 } }, /od 1 do/],
    [{ parts: [{ type: 'hammers', amount: 5 }], who: { type: 'all' }, until: 5 }, /w przyszłości/], [{ parts: [{ type: 'thing', key: 'title/title_ceo' }], who: { type: 'all' } }, /./],
  ]) {
    const r = await admin('POST', 'things/drops', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.error, why);
  }
  assert.equal(drops.list().length, 0);
});

test('titles to earn: the owner moves the date of OG and the hours, who has a title keeps it unless told otherwise', async (t) => {
  const now = Date.now();
  const year = Math.min(now, Date.UTC(2026, 11, 28)); // (OG is for who came before 2027 – whatever day the test runs on)
  seed(year);
  const real = profiles.playtimeOf;
  t.after(() => {
    profiles.playtimeOf = real;
    titles.forget();
  });
  profiles.playtimeOf = (mc) => ({ [MC.Steve]: 60 * 150, [MC.Alex]: 60 * 40 })[mc] ?? 0;
  const has = (nick, id) => (titles.forget(), codes.unlocked(MC[nick]).title.includes(id));
  const row = async (id) => (await admin('GET', 'things')).body.titles.find((x) => x.id === id);
  assert.deepEqual([(await row('title_og')).earned, (await row('title_veteran')).earned, (await row('title_og')).changed], [3, 1, false]);

  // OG only for who came before a day 30 days ago: said first what happens, everybody keeps it
  const before = year - 30 * DAY;
  const look = await admin('POST', 'things/titles/title_og/preview', { before, keep: false });
  assert.deepEqual([look.body.had, look.body.after, look.body.lost], [3, 2, 1]);
  assert.equal((await row('title_og')).earned, 3, 'only a preview');
  const kept = await admin('PUT', 'things/titles/title_og', { before });
  assert.deepEqual(kept.body.change, { had: 3, after: 3, lost: 0, kept: 1 });
  assert.ok(has('Alex', 'title_og'));
  const jeb = await items('Jeb');
  sessions.remember(MC.Jeb, 'Jeb', now);
  assert.ok(!has('Jeb', 'title_og'), 'who comes now is late');
  assert.match(titles.progress(MC.Jeb).find((x) => x.id === 'title_og').how, /^Zaloguj się w Hammer Launcherze przed: \d+ \p{L}+ \d{4}/u);
  assert.ok(Array.isArray(jeb.titles));
  // … and without keeping: Alex loses hers
  const strict = await admin('PUT', 'things/titles/title_og', { before, keep: false });
  assert.equal(strict.body.change.lost, 1);
  assert.deepEqual([has('Steve', 'title_og'), has('Alex', 'title_og')], [true, false]);
  assert.match(logs.at(-1), /^🎀 Tytuł \*\*OG\*\*: warunek „Zaloguj się .+” · ma go 2 osoby \(straciło: 1\)/);
  // the website's Funkcje says the same
  const funkcje = async () => (await realFetch(`${base}/funkcje`, { headers: { 'x-forwarded-for': nextIp() } })).text();
  assert.match(await funkcje(), /data-earn="title_og">zaloguj się w Hammer Launcherze przed: /);
  // as it was
  assert.equal((await admin('PUT', 'things/titles/title_og', { reset: true })).body.titles[0].changed, false);
  assert.deepEqual([has('Alex', 'title_og'), has('Jeb', 'title_og')], [true, now < Date.UTC(2026, 11, 31, 23)], 'Jeb came just now');
  assert.equal(webStore.shop().titleRules.title_og, undefined, 'nothing is kept that is as in the code');

  assert.match(await funkcje(), /data-earn="title_og">zaloguj się w&nbsp;launcherze przed 2027 rokiem</);

  // the hours: fewer → more people; until a day: after it only who made it
  await admin('PUT', 'things/titles/title_veteran', { need: 30, until: now + DAY });
  assert.ok(has('Alex', 'title_veteran'));
  assert.equal(titles.progress(MC.Notch).find((x) => x.id === 'title_veteran').need, 30);
  const later = now + 2 * DAY;
  assert.ok(titles.progress(MC.Alex, later).find((x) => x.id === 'title_veteran').done, 'earned in time');
  profiles.playtimeOf = () => 60 * 1000;
  titles.forget();
  const missed = titles.progress(MC.Notch, later).find((x) => x.id === 'title_veteran');
  assert.deepEqual([missed.done, missed.how], [false, 'Nie można go już zdobyć – mają go ci, którzy zdążyli']);
  assert.equal((await admin('PUT', 'things/titles/title_veteran', { need: 0 })).status, 400);
  assert.equal((await admin('PUT', 'things/titles/title_veteran', { until: now - DAY })).status, 400);
  assert.equal((await admin('PUT', 'things/titles/title_ceo', { need: 1 })).status, 404, 'the owner’s title is no goal');
});

test('who has a thing, one player’s things, „Zabierz” – and only the owner changes anything', async () => {
  seed();
  const now = Date.now();
  shop.giveThing(account('Steve'), 'hat/crown', { now: now - DAY });
  const item = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona na kod', code: 'KORONA' }, '1');
  codes.redeem('KORONA', account('Alex'));
  const all = await admin('GET', 'things');
  const crown = all.body.things.find((x) => x.key === 'hat/crown');
  assert.deepEqual([crown.owners, crown.price > 0, crown.plus], [2, true, true]);
  assert.equal(all.body.things.find((x) => x.key === `item/${item.id}`).owners, 1);
  assert.equal(all.body.things.find((x) => x.key === 'title/title_og').owners, 3, 'who earned it counts');
  assert.ok(!all.body.things.some((x) => x.key === 'title/title_ceo' || x.key.startsWith('sky/')));
  assert.deepEqual([all.body.players.all, all.body.players.week, all.body.players.month], [3, 1, 2]);
  const owners = await admin('GET', 'things/owners?key=hat/crown');
  assert.deepEqual(owners.body.items.map((o) => [o.nick, o.via]), [['Alex', 'item'], ['Steve', 'wallet']]);

  const steve = await admin('GET', 'things/player?nick=steve');
  assert.deepEqual([steve.body.account.nick, steve.body.hammers], ['Steve', 0]);
  assert.deepEqual(steve.body.things.map((x) => [x.key, x.via]), [['hat/crown', 'wallet'], ['title/title_og', 'earned']]);

  // „Zabierz”: a thing from the wallet, one from a code, a title that was earned – and that one does not come back by itself
  assert.equal((await admin('POST', 'things/take', { key: 'hat/crown', mc: MC.Steve })).status, 200);
  assert.equal((await admin('POST', 'things/take', { key: 'hat/crown', mc: MC.Alex, item: item.id })).status, 200);
  assert.equal((await admin('POST', 'things/take', { key: 'title/title_og', mc: MC.Steve })).status, 200);
  assert.ok(!holds('Steve', 'hat/crown') && !holds('Alex', 'hat/crown') && !holds('Steve', 'title/title_og'));
  assert.equal((await items('Steve')).unlocked.title.length, 0);
  assert.equal((await admin('POST', 'things/take', { key: 'hat/crown', mc: MC.Steve })).status, 404);
  assert.match(logs.at(-1), /Zabrano „Tytuł nad nickiem: OG” graczowi `Steve`/);
  // given by hand it is back
  await admin('POST', 'things/drops', { parts: [{ type: 'thing', key: 'title/title_og' }], who: { type: 'nicks', nicks: 'Steve' } });
  assert.ok((await items('Steve')).unlocked.title.includes('title_og'));

  // another admin looks, and that is all
  const seen = await admin('GET', 'things', null, ADMIN);
  assert.deepEqual([seen.status, seen.body.canEdit], [200, false]);
  for (const [method, route, body] of [['POST', 'things/drops', { parts: [{ type: 'hammers', amount: 5 }], who: { type: 'all' } }], ['DELETE', 'things/drops/x'], ['PUT', 'things/titles/title_og', { reset: true }], ['POST', 'things/take', { key: 'hat/crown', mc: MC.Alex }]]) {
    assert.equal((await admin(method, route, body, ADMIN)).status, 403, `${method} ${route}`);
  }
});

test('taken from a player: Hammer+ (its code is worth nothing from then on, a new one works) and młotki – with a line in the log, only by the owner', async () => {
  seed();
  const guildId = website.guildOf().id;
  const launcherAsks = async (code, method = 'GET', route = 'plus', body = null) => {
    const res = await realFetch(`${base}/api/launcher/${route}`, { method, headers: { authorization: `Bearer ${code}`, 'x-forwarded-for': nextIp(), ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  // two codes on one account (bought twice) and one written down nowhere (issued elsewhere with the same key)
  const old = hammerplus.grantKnown(guildId, { mc: MC.Steve, nick: 'Steve', days: 30, now: Date.now() - 5 * DAY });
  const forever = hammerplus.grantKnown(guildId, { mc: MC.Steve, nick: 'Steve', days: 0, now: Date.now() - 3 * DAY });
  const foreign = plus.issue({ mc: MC.Steve, days: 0, now: Date.now() - 2 * DAY });
  const alex = hammerplus.grantKnown(guildId, { mc: MC.Alex, nick: 'Alex', days: 30 });
  webStore.setCape(MC.Steve, 'galaxy', 0);
  webStore.setCosmetics(MC.Steve, { wings: 'galaxy' }, 0);
  assert.equal(webStore.capeOf(MC.Steve), 'galaxy');
  shop.giveHammers(account('Steve'), 500, 'na start');
  shop.giveThing(account('Steve'), 'hat/crown');
  assert.equal((await admin('GET', 'things/player?nick=steve')).body.plus, 0);

  assert.equal((await admin('POST', 'things/take', { mc: MC.Steve, plus: true }, ADMIN)).status, 403, 'only the owner');
  assert.equal(website.panelPlus.until(MC.Steve), 0);
  assert.equal((await admin('POST', 'things/take', { mc: MC.Steve, plus: true })).status, 200);
  assert.deepEqual([website.panelPlus.until(MC.Steve), website.panelPlus.running(MC.Steve), website.panelPlus.holders().has(MC.Steve)], [null, false, false]);
  assert.deepEqual([webStore.capeOf(MC.Steve), webStore.cosmeticsOf(MC.Steve)], [null, null], 'nobody sees it any more');
  assert.match(logs.at(-1), /Zabrano Hammer\+ graczowi `Steve` – miał\(a\) na zawsze/);
  // the launcher is told: this code is gone – whichever of them it holds
  for (const code of [old.code, forever.code, foreign]) {
    assert.deepEqual((await launcherAsks(code)).body, { code: null, until: null, taken: true });
    assert.match((await launcherAsks(code, 'PUT', 'plus/holder', { discord: null })).body.error, /wyłączony|wygasł/);
  }
  assert.equal(website.panelPlus.running(MC.Steve), false, 'reporting it brings nothing back');
  assert.ok((await items('Steve', '2.1.1')).plusTaken > 0);
  assert.equal('plusTaken' in (await items('Alex', '2.1.1')), false);
  assert.deepEqual([website.panelPlus.running(MC.Alex), 'taken' in (await launcherAsks(alex.code)).body], [true, false], 'nobody else is touched');
  assert.ok(holds('Steve', 'hat/crown'), 'what was bought stays');
  assert.equal((await admin('POST', 'things/take', { mc: MC.Steve, plus: true })).status, 409, 'nothing left to take');
  // given again: a new code works, and a launcher that still holds the old one gets it
  const again = hammerplus.grantKnown(guildId, { mc: MC.Steve, nick: 'Steve', days: 7 });
  assert.equal(website.panelPlus.until(MC.Steve), again.record.exp);
  assert.deepEqual((await launcherAsks(forever.code)).body, { code: again.code, until: again.record.exp, taken: true });
  assert.equal('taken' in (await launcherAsks(again.code)).body, false);

  // młotki: some, never more than there are, all
  const take = (hammers, user) => admin('POST', 'things/take', { mc: MC.Steve, hammers }, user);
  assert.equal((await take(100, ADMIN)).status, 403);
  for (const bad of [0, -5, 1.5, 'dużo']) assert.equal((await take(bad)).status, 400, String(bad));
  const before = shop.toldAt(MC.Steve);
  const some = await take(120);
  assert.deepEqual([some.body.taken, some.body.hammers, shop.balanceOf(MC.Steve)], [120, 380, 380]);
  assert.ok(shop.toldAt(MC.Steve) >= before);
  assert.match(logs.at(-1), /Zabrano 120 🔨 graczowi `Steve` – zostało 380 🔨/);
  assert.equal(shop.walletOf(MC.Steve).ledger[0].why, 'taken');
  assert.deepEqual((await take(9999)).body.hammers, 0);
  assert.equal((await take('all')).status, 409);
});
