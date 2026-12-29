'use strict';

// „Sezon” (src/web/seasons.js – the owner, 27 December): 30 levels a month won by playing, counted by the website's clock,
// the free and the golden path, what is left at the end of a month handed out by itself, the months nobody made, the
// archive – and that a season's things come from nowhere else. Over real HTTP against a local copy of the website, with
// the clock moved by hand.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const seasons = require('../src/web/seasons');
const seasonThings = require('../src/web/seasonthings');
const xp = require('../src/web/seasonxp');
const plusset = require('../src/web/plusset');
const drops = require('../src/web/drops');
const giftcodes = require('../src/web/giftcodes');
const offers = require('../src/web/offers');
const rewards = require('../src/features/giveawayrewards');
const agentActions = require('../src/web/agentactions');
const seasonpass = require('../src/features/seasonpass');
const { createWebServer } = require('../src/web/server');

const MC = { Ola: '8667ba71b85a4004af54457a9734eed7', Kuba: '6ab4317889fd490597f60f67d9d76fd9', Iga: '069a79f444e94726a5befca90e38aaf5', Tymek: '853c80ef3c3749fdaa49938b674adae6' };
const plusUntil = new Map(); // mc → unix s, 0 = forever
const running = (mc) => plusUntil.has(mc) && (plusUntil.get(mc) === 0 || plusUntil.get(mc) * 1000 > Date.now());
const MIN = 60_000;
const DAY = 86_400_000;
const at = (text) => Date.parse(text);
const JAN = at('2027-01-01T00:00:00+01:00');
const FEB = at('2027-02-01T00:00:00+01:00');

let site;
let base;
let ip = 0;
const logs = [];
const clock = (ms) => test.mock.timers.setTime(ms);

test.before(async () => {
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  website._setClient(guild.client);
  webStore.load();
  launcher.setProfileFetch(async (url, { headers }) => {
    const nick = String(headers.authorization).replace('Bearer token-', '');
    return MC[nick] ? { ok: true, status: 200, json: async () => ({ id: MC[nick], name: nick }) } : { ok: false, status: 401, json: async () => ({}) };
  });
  site = createWebServer({ catalog: website.catalog, info: () => ({}), log: async (t) => logs.push(t), plus: { ...website.panelPlus, running, until: (mc) => (plusUntil.has(mc) ? plusUntil.get(mc) : null) }, shopBought: async () => null });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  test.mock.timers.enable({ apis: ['Date'], now: at('2026-12-28T12:00:00+01:00') });
});
test.after(() => {
  test.mock.timers.reset();
  site?.close();
  launcher.setProfileFetch(null);
});

async function call(method, route, { nick, body, headers = {} } = {}) {
  const res = await fetch(`${base}/api/launcher/${route}`, {
    method,
    headers: { 'x-forwarded-for': `10.61.${Math.floor(++ip / 250)}.${ip % 250}`, ...(nick && { 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}
const ok = (res) => (assert.equal(res.status, 200, JSON.stringify(res.body)), res.body);
const refused = (res, status, pattern) => (assert.equal(res.status, status, JSON.stringify(res.body)), assert.match(res.body.error, pattern));
const play = async (nick, minutes) => ok(await call('POST', 'season/play', { nick, body: { minutes } })).me;
const claim = (nick, body) => call('POST', 'season/claim', { nick, body });
const items = (nick, version = null) => call('GET', 'items', { headers: { 'x-minecraft-token': `token-${nick}`, ...(version && { 'user-agent': `Hammer-Launcher/${version} (Windows)` }) } });
const who = (nick) => ({ mc: MC[nick], name: nick });
/** An evening of play: a call every five minutes, as the launcher makes them. */
function evening(nick, start, minutes) {
  for (let t = 5; t <= minutes; t += 5) seasons.play(who(nick), 5, { plus: running(MC[nick]), now: start + t * MIN });
}
/** Puts an account on a level without the days it takes. */
function onLevel(n, nick, level, { plus = false, now = Date.now() } = {}) {
  seasons.current(now);
  const s = webStore.shop(true).seasons;
  (s.players[n] ??= {})[MC[nick]] = { nick, x: level * 1000, s: 0, d: null, t: 0, b: [], y: 0, r: 0, m: 0, z: [], at: now, p: plus, f: [], g: [] };
}

test('the three ready seasons: every thing of the contract once, five of them free, 300 młotków on the free path, a golden reward on every level', () => {
  const names = { 1: ['Kuźnia Feniksa', '2027-01', 'phoenix'], 2: ['Lodowe Serce', '2027-02', 'ice'], 3: ['Królestwo Głębin', '2027-03', 'abyss'] };
  for (const n of [1, 2, 3]) {
    const s = seasons.season(n);
    assert.deepEqual([s.name, s.month, s.theme], names[n]);
    assert.equal(s.levels.length, 30);
    assert.ok(s.levels.every(([free, plus]) => free.length <= 1 && plus.length === 1), 'one reward in a place, a golden one on every level – the second and the third are the owner\'s');
    const [free, plus] = [0, 1].map((i) => s.levels.map((l) => l[i][0]));
    assert.equal(free.filter((r) => r?.type === 'hammers').reduce((sum, r) => sum + r.amount, 0), 300);
    assert.equal(free.filter((r) => r?.type === 'thing').length, 5);
    const things = Object.keys(seasonThings.THINGS[n]);
    assert.equal(things.length, 26);
    assert.deepEqual([...free, ...plus].filter((r) => r?.key).map((r) => r.key).sort(), [...things].sort());
    assert.match(plus[29].key, /^wings\//, 'the last golden level: the wings');
    assert.match(plus[14].key, /^pet\//, 'the middle: the pet');
    assert.match(plus[0].key, /^title\//);
    assert.match(free[0].key, /^spray\//);
    for (const r of [...free, ...plus]) if (r?.type === 'hammers') assert.ok(r.amount >= 20 && r.amount <= 70);
    for (const key of things) assert.equal(seasons.usedIn(key), n);
  }
  assert.deepEqual(seasons.unused(), []);
});

test('the months in Polish time, and a month nobody made: „Sezon <n>”, młotki only', () => {
  assert.deepEqual([1, 2, 12, 13].map(seasons.monthOf), ['2027-01', '2027-02', '2027-12', '2028-01']);
  assert.deepEqual([seasons.startOf(1), seasons.startOf(2)], [JAN, FEB]);
  assert.equal(seasons.startOf(7), at('2027-07-01T00:00:00+02:00'), 'summer time');
  assert.deepEqual([JAN - 1, JAN, FEB - 1, FEB].map((t) => seasons.numberAt(t)), [0, 1, 1, 2]);
  const s = seasons.season(9);
  assert.deepEqual([s.name, s.auto, s.theme], ['Sezon 9', true, 'plain']);
  assert.ok(s.levels.flat(2).every((r) => r.type === 'hammers'));
  assert.equal(s.levels.reduce((sum, [free]) => sum + (free[0]?.amount ?? 0), 0), 300);
  assert.deepEqual([s.levels[0][1][0].amount, s.levels[29][1][0].amount], [20, 60]);
  assert.ok(s.levels.every(([free, plus]) => free.length <= 1 && plus.length === 1 && plus[0].amount >= 20 && plus[0].amount <= 60));
});

test('before Sezon 1: the page counts down, play changes nothing, there is nothing to take', async () => {
  const st = ok(await call('GET', 'season', { nick: 'Ola' }));
  assert.deepEqual([st.season, st.me, st.next, st.now], [null, null, { n: 1, name: 'Kuźnia Feniksa', from: JAN }, Date.now()]);
  assert.equal((await play('Ola', 5)), null);
  refused(await claim('Ola', { all: true }), 409, /Sezon 1 rusza 1 stycznia 2027/);
  assert.equal(ok(await items('Ola')).season, undefined);
});

test('the numbers: 30 levels of 1000 XP – 90 minutes a day finish a season in 12 days, 11 with Hammer+, half an hour a day within the month', () => {
  const r = xp.RULES;
  assert.deepEqual([xp.DAILY_MINUTES, [...r.daily], r.each, r.level, xp.total(r)], [[10, 20, 30, 60], [200, 250, 300, 550], 400, 1000, 30_000]);
  assert.ok(r.daily.every((v, i) => !i || v > r.daily[i - 1]) && r.daily[3] > r.daily[2] * 1.5, 'the hour gives clearly more than the others');
  assert.deepEqual([90, 30, 60, 180].map((m) => xp.daysAt(r, m)), [12, 27, 15, 9]);
  assert.equal(xp.daysAt(r, 90, { plus: true }), 11);
  assert.ok(xp.daysAt(r, 24 * 60) >= 4, 'even who never turns the game off needs days');
  for (const n of [1, 2, 3, 9]) assert.deepEqual(seasons.season(n).xp, xp.rulesOf(null), 'every battle pass alike');
  // purchases are a help, not a way through: at most five of the thirty levels
  assert.equal(r.shopMax, 5 * r.level);
  assert.deepEqual([xp.bought(r, { hammers: 350 }), xp.bought(r, { hammers: 3 }), xp.bought(r, { grosze: 800 }), xp.bought(r, { grosze: 5000 }), xp.bought(r, {})], [175, 1, 400, 2500, 0]);
});

test('playing: what counts is the website’s clock – never more than what passed; four gains a day, one more every half an hour', async () => {
  clock(JAN + 2 * MIN);
  let me = await play('Ola', 5);
  assert.deepEqual([me.level, me.xp, me.minutes], [0, 0, 2], 'two minutes of the season have passed – the five it says cannot be');
  assert.deepEqual([me.need, me.every, me.daily[0], me.shop, me.bonus], [1000, { minutes: 30, xp: 400, left: 28 }, { minutes: 10, xp: 200, done: false }, { got: 0, max: 5000 }, 0]);
  clock(JAN + 12 * 3_600_000);
  assert.equal((await play('Ola', 6)).minutes, 8);
  assert.equal((await play('Ola', 5)).minutes, 8, 'and again at once: nothing passed');
  clock(Date.now() + 30_000);
  assert.equal((await play('Ola', 5)).minutes, 8, 'half a minute more');
  clock(Date.now() + 30_000);
  assert.equal((await play('Ola', 5)).minutes, 9, 'the seconds add up');
  clock(Date.now() + MIN);
  me = await play('Ola', 5);
  assert.deepEqual([me.minutes, me.xp, me.need, me.today, me.daily.map((d) => d.done), me.gains], [10, 200, 800, 200, [true, false, false, false], [{ at: Date.now(), xp: 200, why: 'daily', minutes: 10 }]], 'ten minutes: the first gain of the day');
  refused(await call('POST', 'season/play', { nick: 'Ola', body: { minutes: 'x' } }), 400, /liczba minut/);
  refused(await call('POST', 'season/play', { nick: 'Ola', body: { minutes: -4 } }), 400, /liczba minut/);
  refused(await call('POST', 'season/play', { body: { minutes: 5 } }), 401, /Sesja launchera wygasła/);
  // a new Polish day: the four again, and the ten minutes of yesterday count on towards the next half an hour
  clock(at('2027-01-02T15:00:00+01:00'));
  seasons.play(who('Ola'), 0, { now: Date.now() });
  evening('Ola', Date.now(), 90);
  me = seasons.meJson(seasons.season(1), MC.Ola, { now: Date.now() + 90 * MIN });
  assert.deepEqual([me.minutes, me.today, me.total, me.level, me.xp, me.need], [90, 2500, 2700, 2, 700, 300]);
  assert.deepEqual([me.daily.every((d) => d.done), me.every.left], [true, 20]);
  // two launchers at once say the same minutes: they count once
  clock(at('2027-01-03T00:05:00+01:00'));
  await play('Ola', 0);
  clock(Date.now() + 10 * MIN);
  await play('Ola', 10);
  me = await play('Ola', 10);
  assert.deepEqual([me.minutes, me.today, me.daily.map((d) => d.done)], [10, 200, [true, false, false, false]]);
  clock(Date.now() + 10 * MIN);
  me = await play('Ola', 10);
  assert.deepEqual([me.minutes, me.today, me.total, me.level], [20, 850, 3550, 3], 'the second gain, and the half an hour begun the day before');
});

test('a day has its end: what counts is eight hours – nobody has to leave the game on for the night', () => {
  const nocna = { mc: 'e'.repeat(32), name: 'Nocna' };
  const start = at('2027-01-05T00:00:00+01:00');
  let me;
  for (let t = 0; t <= 23 * 60; t += 30) me = seasons.play(nocna, 30, { now: start + t * MIN });
  assert.deepEqual([me.minutes, me.today, me.every.left], [480, 1300 + 16 * 400, null]);
  delete webStore.shop().seasons.players[1][nocna.mc];
});

test('Hammer+: ten per cent more of every XP', () => {
  const zlota = { mc: 'd'.repeat(32), name: 'Zlota' };
  const start = at('2027-01-05T16:00:00+01:00');
  seasons.play(zlota, 0, { plus: true, now: start });
  let me;
  for (let t = 30; t <= 90; t += 30) me = seasons.play(zlota, 30, { plus: true, now: start + t * MIN });
  assert.deepEqual([me.today, me.bonus, me.every.xp, me.daily.map((d) => d.xp)], [2750, 10, 440, [220, 275, 330, 605]]);
  delete webStore.shop().seasons.players[1][zlota.mc];
});

test('the site did not answer for a while: the launcher says the whole time at once and it counts – an account\'s very first call does not', () => {
  const nowa = { mc: 'f'.repeat(32), name: 'Nowa' };
  const start = at('2027-01-05T18:00:00+01:00');
  // Nobody knows since when a new account has played: six minutes, whatever it says.
  assert.equal(seasons.play(nowa, 30, { now: start }).minutes, 6);
  // Four calls were lost (the site restarted): the fifth says 25 minutes, and 25 minutes really passed.
  assert.equal(seasons.play(nowa, 25, { now: start + 25 * MIN }).minutes, 31);
  // More than what passed, or than half an hour a call, is still only words.
  assert.equal(seasons.play(nowa, 30, { now: start + 35 * MIN }).minutes, 41);
  assert.equal(seasons.play(nowa, 300, { now: start + 300 * MIN }).minutes, 71);
  delete webStore.shop().seasons.players[1][nowa.mc]; // (the tests below count the season's players)
});

test('purchases give a little XP: młotki spent in the Sklep, a present, przekuwanie and money paid – up to five levels a season', async () => {
  const kupiec = { mc: 'c'.repeat(32), name: 'Kupiec' };
  const now = Date.now();
  shop.grant(kupiec, 5000);
  const wings = shop.buy(kupiec, 'wings/angel', { now });
  assert.deepEqual(wings.season, { xp: Math.floor(wings.price / 2), level: 0, up: false });
  const paid = shop.spend(kupiec, 100, 'reforge', 'Przekuwanie: próba', { plus: true, now });
  assert.deepEqual(paid.season, { xp: 55, level: 0, up: false }, 'with Hammer+ ten per cent more');
  const plus = seasons.bought(kupiec, { grosze: 5000 }, { now });
  assert.deepEqual([plus.xp, plus.up], [2500, true]);
  let me = seasons.meJson(seasons.season(1), kupiec.mc, { now });
  assert.deepEqual([me.shop.got, me.total, me.gains.map((g) => g.why), me.minutes], [me.total, wings.season.xp + 55 + 2500, ['money', 'hammers', 'hammers'], 0]);
  // the season's part of purchases is full: the rest is played
  assert.equal(seasons.bought(kupiec, { grosze: 100_000 }, { now }).xp, 5000 - me.shop.got);
  assert.equal(seasons.bought(kupiec, { grosze: 5000 }, { now }), null);
  assert.equal(shop.buy(kupiec, 'hat/crown', { now }).season, undefined);
  me = seasons.meJson(seasons.season(1), kupiec.mc, { now });
  assert.deepEqual([me.level, me.shop], [5, { got: 5000, max: 5000 }]);
  // no season runs, nobody known: nothing, and nothing breaks
  assert.equal(seasons.bought(kupiec, { grosze: 5000 }, { now: JAN - DAY }), null);
  assert.equal(seasons.bought({ mc: null }, { grosze: 5000 }, { now }), null);
  delete webStore.shop().seasons.players[1][kupiec.mc];
});

test('the answer: 30 levels, both paths, what waits – the golden one only with Hammer+ – and GET items says how many wait', async () => {
  const st = ok(await call('GET', 'season', { nick: 'Ola' }));
  assert.deepEqual([st.season.n, st.season.name, st.season.theme, st.season.colors.length, st.season.from, st.season.until], [1, 'Kuźnia Feniksa', 'phoenix', 2, JAN, FEB]);
  assert.deepEqual(st.season.xp, { level: 1000, daily: [{ minutes: 10, xp: 200 }, { minutes: 20, xp: 250 }, { minutes: 30, xp: 300 }, { minutes: 60, xp: 550 }], every: { minutes: 30, xp: 400 }, dayMinutes: 480, hammers: 50, zloty: 50, shopMax: 5000, plus: 10 });
  assert.deepEqual(st.season.levels.map((l) => l.level), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.deepEqual(st.season.levels[0], { level: 1, free: [{ type: 'thing', key: 'spray/spray_s1forge', kind: 'spray', id: 'spray_s1forge', name: 'Herb kuźni', season: 1 }], plus: [{ type: 'thing', key: 'title/title_s1phoenix', kind: 'title', id: 'title_s1phoenix', name: 'Feniks', season: 1 }] });
  assert.deepEqual(st.season.levels[1], { level: 2, free: [], plus: [{ type: 'hammers', amount: 30 }] });
  assert.deepEqual(st.season.levels[24].plus, [{ type: 'thing', key: 'cape/s1phoenix', kind: 'cape', id: 's1phoenix', name: 'Peleryna Feniksa', season: 1, moving: true }]);
  assert.deepEqual(st.next, { n: 2, name: 'Lodowe Serce', from: FEB });
  assert.deepEqual([st.me.level, st.me.plus, st.me.claimed, st.me.waiting, st.me.locked], [3, false, { free: [], plus: [] }, 2, 3]);
  // nobody signed in: the season without „me”; an old session: sign in again
  assert.equal(ok(await call('GET', 'season')).me, null);
  refused(await call('GET', 'season', { headers: { 'x-hammer-session': 'HL1.old.one' } }), 401, /Sesja/);
  refused(await call('DELETE', 'season', { nick: 'Ola' }), 405, /metoda/);
  assert.deepEqual(ok(await items('Ola')).season, { waiting: 2 });
});

test('„Odbierz”: a click takes it once, the golden path needs Hammer+ now – and then gives every level reached before it', async () => {
  const before = shop.balanceOf(MC.Ola);
  const first = ok(await claim('Ola', { level: 1, path: 'free' }));
  assert.deepEqual([first.got.map((r) => r.key), first.me.claimed.free, first.me.waiting, first.hammers], [['spray/spray_s1forge'], [1], 1, before]);
  assert.ok(codes.cosmeticUntil(MC.Ola, 'spray', 'spray_s1forge') === 0, 'for good');
  refused(await claim('Ola', { level: 1, path: 'free' }), 409, /już odebrana/);
  refused(await claim('Ola', { level: 2, path: 'free' }), 409, /nie ma nagrody za darmo/);
  refused(await claim('Ola', { level: 4, path: 'plus' }), 409, /jeszcze przed Tobą/);
  refused(await claim('Ola', { level: 1, path: 'plus' }), 403, /Złota ścieżka jest z Hammer\+/);
  refused(await claim('Ola', { level: 99, path: 'free' }), 400, /Wybierz poziom/);
  refused(await claim('Ola', { level: 1, path: 'gold' }), 400, /Wybierz poziom/);
  refused(await claim('Kuba', { level: 1, path: 'free' }), 409, /jeszcze przed Tobą/);
  const all = ok(await claim('Ola', { all: true }));
  assert.deepEqual([all.got, all.hammers, all.me.waiting], [[{ type: 'hammers', amount: 20 }], before + 20, 0]);
  assert.equal(shop.walletOf(MC.Ola).ledger[0].why, 'season');
  assert.match(shop.walletOf(MC.Ola).ledger[0].text, /Sezon 1 „Kuźnia Feniksa” – poziom 3/);
  assert.deepEqual(ok(await claim('Ola', { all: true })).got, [], 'nothing more to take');
  // Hammer+ bought now: the three golden levels are waiting
  plusUntil.set(MC.Ola, Math.floor((Date.now() + 30 * DAY) / 1000));
  assert.deepEqual(ok(await items('Ola')).season, { waiting: 3 });
  const gold = ok(await claim('Ola', { all: true }));
  assert.deepEqual(gold.got.map((r) => r.key ?? r.amount), ['title/title_s1phoenix', 30, 'pickaxe/pickaxe_phoenix']);
  assert.deepEqual([gold.me.claimed.plus, gold.me.locked, gold.hammers], [[1, 2, 3], 0, before + 50]);
  // … and Hammer+ over: what was won stays, the next golden levels wait again
  plusUntil.delete(MC.Ola);
  assert.equal(codes.cosmeticUntil(MC.Ola, 'title', 'title_s1phoenix'), 0);
  assert.ok(codes.unlocked(MC.Ola).title.includes('title_s1phoenix'));
  const mine = ok(await items('Ola'));
  assert.deepEqual(mine.items.filter((i) => i.season).map((i) => [i.ref, i.season, i.shop ?? false, i.name]).sort(), [['pickaxe_phoenix', 1, false, 'Kilof Feniksa'], ['spray_s1forge', 1, false, 'Herb kuźni'], ['title_s1phoenix', 1, false, 'Feniks']].sort());
});

test('what was won is worn and seen by others; an older launcher and an older Hammer Client get what they can draw', async () => {
  const look = { wings: null, halo: false, hat: null, pet: null, trail: null, title: 'title_s1phoenix', pickaxe: 'pickaxe_phoenix' };
  const wear = (nick, body) => call('PUT', 'cape', { body, headers: { 'x-minecraft-token': `token-${nick}` } });
  shop.giveThing(who('Ola'), 'cape/s1phoenix', { season: 1 });
  assert.equal(ok(await wear('Ola', { cape: 's1phoenix', cosmetics: look })).cape, 's1phoenix');
  const seen = async (client) => (await call('GET', `capes?uuids=${MC.Ola}`, { headers: client ? { 'user-agent': `HammerClient/${client} (1.21.8)` } : {} })).body;
  const now = await seen('3.0.5');
  assert.deepEqual([now.capes[MC.Ola], now.looks[MC.Ola].cape, now.looks[MC.Ola].title, now.looks[MC.Ola].pickaxe], ['ember', 's1phoenix', 'title_s1phoenix', 'pickaxe_phoenix']);
  assert.equal((await seen('3.0.4')).looks[MC.Ola].cape, 'ember', 'a client that cannot draw it is told a still one');
  // somebody without it: the reason names the season
  refused(await wear('Kuba', { cape: 's1phoenix' }), 403, /„Peleryna Feniksa” to nagroda sezonu „Kuźnia Feniksa” – wbijesz ją, grając/);
  refused(await wear('Kuba', { cape: null, cosmetics: { ...look, title: null, pickaxe: 'pickaxe_frostheart' } }), 403, /„Kilof Lodowego Serca” to nagroda sezonu „Lodowe Serce” – będzie do zdobycia od 1 lutego 2027/);
  // launcher 2.0.7 has no pictures of them: neither among the items nor in the game's list
  const old = ok(await items('Ola', '2.0.7'));
  assert.deepEqual([old.items.filter((i) => i.season || /s1|phoenix/.test(i.ref)).length, old.unlocked.capes, old.unlocked.title], [0, [], ['title_og']]);
  assert.ok(ok(await items('Ola', '2.1.1')).unlocked.capes.includes('s1phoenix'));
});

test('„Sprawdź gracza” in the panel names what was won in a season, and „Zabierz” takes it', () => {
  const player = require('../src/web/thingsadmin').playerJson({ plus: {} }, { mc: MC.Ola, nick: 'Ola' });
  const pick = player.things.find((x) => x.key === 'pickaxe/pickaxe_phoenix');
  assert.deepEqual([pick.name, pick.group, pick.via, pick.season], ['Kilof Feniksa', 'pickaxe', 'season', 1]);
  assert.equal(shop.takeThing(MC.Ola, 'pickaxe/pickaxe_phoenix'), true);
  assert.equal(codes.cosmeticUntil(MC.Ola, 'pickaxe', 'pickaxe_phoenix'), null);
});

test('the emote of a season: only who won it may start it', async () => {
  const emote = (nick) => call('POST', 'emote', { nick, body: { emote: 's1forging' } });
  plusUntil.set(MC.Kuba, 0);
  refused(await emote('Kuba'), 403, /„Kucie” to nagroda sezonu/);
  shop.giveThing(who('Kuba'), 'emote/s1forging', { season: 1 });
  ok(await emote('Kuba'));
  plusUntil.delete(MC.Kuba);
});

test('a season’s thing comes from nowhere else: not Hammer+, the Sklep, the deal, a code, a gift, an offer, a giveaway, a rozdanie, Hammer AI', async () => {
  const things = [...seasonThings.BY_KEY.keys()];
  const forSale = new Set(shop.FOR_SALE.map((e) => e.key));
  const pick = new Set(rewards.things({ withOver: true }).map((t) => t.key));
  const looks = new Set(rewards.looks().map((t) => t.key));
  const offered = new Set(offers.adminJson().things.map((t) => t.key));
  const listed = new Set(shop.catalogue(who('Iga'), { plus: true }).map((e) => e.key));
  for (const key of things) {
    assert.equal(plusset.covers(key), false, key);
    for (const [name, set] of Object.entries({ forSale, pick, looks, offered, listed })) assert.ok(!set.has(key), `${key}: ${name}`);
    assert.equal(shop.priceFor(shop.BY_KEY.get(key)), 0);
    assert.throws(() => shop.giveThing(who('Iga'), key), /nagroda sezonu/);
    assert.throws(() => shop.prizeThing(`x:${key}`, who('Iga'), key), /nagroda sezonu/);
    assert.throws(() => shop.setSettings({ items: { [key]: 5 } }), /Nie ma takiej rzeczy/);
    assert.throws(() => shop.setSettings({ plus: { [key]: true } }), /Nie ma takiej rzeczy/);
    assert.throws(() => shop.setSettings({ dealPick: { key } }), /Nie ma takiej rzeczy/);
    assert.throws(() => shop.setLimited({ key, until: Date.now() + DAY }), /Wybierz rzecz/);
  }
  assert.deepEqual(Object.values(shop.plusUnlocked()).flat().filter((id) => /^(\w+_)?s\d|_(phoenix|frostheart|abyss)$/.test(id)), []);
  assert.throws(() => codes.addItem({ type: 'cosmetic', slot: 'wings', ref: 's1phoenix', name: 'Skrzydła', code: 'FENIKS' }, '1'), /nagroda z sezonu/);
  assert.throws(() => codes.addItem({ type: 'emote', emote: 's2skate', name: 'Łyżwy', code: 'LYZWY' }, '1'), /nagroda z sezonu/);
  assert.throws(() => giftcodes.create({ parts: [{ type: 'thing', key: 'wings/s1phoenix' }] }), /nie ma już/);
  await assert.rejects(() => drops.create({ parts: [{ type: 'thing', key: 'wings/s1phoenix' }], who: { type: 'all' } }), /nie ma już/);
  assert.throws(() => rewards.clean({ all: [{ type: 'thing', key: 'pet/s1phoenix' }] }), /nie ma już/);
  refused(await call('POST', 'shop/buy', { nick: 'Ola', body: { key: 'wings/s1phoenix' } }), 404, /„Skrzydła Feniksa” to nagroda sezonu „Kuźnia Feniksa” – wbijesz ją, grając/);
  const ctx = { actions: [], userId: '1' };
  assert.match(agentActions.prepare('przedmiot_na_kod', { rodzaj: 'wings', ktory: 's1phoenix', kod: 'FENIKS', nazwa: 'Skrzydła', opis: '', ile_osob: 1, na_ile_dni: 0, kod_dziala_dni: 0, tylko_hammer_plus: false, og: false, cena_mlotki: 0, nicki: '' }, ctx), /„Skrzydła Feniksa” to nagroda sezonu .+ Nie da się jej dać kodem ani kartą/);
  assert.doesNotMatch(agentActions.prepare('przedmiot_na_kod', { rodzaj: 'wings', ktory: 'cokolwiek', nazwa: 'Skrzydła' }, ctx), /s1phoenix/);
  assert.equal(ctx.actions.length, 0);
});

test('the month is over: what was reached and not taken is given by itself – golden levels only to who had Hammer+; once', async () => {
  logs.length = 0;
  clock(at('2027-01-31T20:00:00+01:00'));
  onLevel(1, 'Kuba', 30, { plus: false }); // Hammer+ never
  onLevel(1, 'Iga', 15, { plus: true }); // had it at the last credit, it has run out since
  onLevel(1, 'Tymek', 2, { plus: false }); // bought it after his last game – it runs at the end
  plusUntil.set(MC.Tymek, Math.floor((FEB + 10 * DAY) / 1000));
  const [kuba, tymek] = [shop.balanceOf(MC.Kuba), shop.balanceOf(MC.Tymek)];
  const ends = { plusUntil: (mc) => (plusUntil.has(mc) ? plusUntil.get(mc) : null) };
  assert.equal(seasons.finish(1, ends), null, 'not while it runs');
  clock(FEB + 30_000);
  assert.deepEqual(seasons.tick({ ...ends, ready: false }).length, 1, 'only the new month’s start: without the bot on its server nobody knows who has Hammer+');
  const lines = seasons.tick(ends);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^🏅 Skończył się \*\*Sezon 1 „Kuźnia Feniksa”\*\* – grało: 4, najwyższy poziom wbiło: 1/);
  assert.deepEqual(seasons.tick(ends), [], 'once');
  // the free path for everybody
  assert.equal(shop.balanceOf(MC.Kuba), kuba + 300);
  const has = (nick) => [...shop.heldKeys(MC[nick])].filter((k) => seasonThings.seasonOf(k) === 1).sort();
  assert.deepEqual(has('Kuba'), ['axe/axe_phoenix', 'emote/s1forging', 'neck/s1amulet', 'shoes/s1magma', 'spray/spray_s1forge', 'title/title_s1smith']);
  assert.ok(has('Iga').includes('pet/s1phoenix') && !has('Iga').includes('wings/s1phoenix'));
  assert.deepEqual([has('Tymek'), shop.balanceOf(MC.Tymek)], [['spray/spray_s1forge', 'title/title_s1phoenix'], tymek + 30]);
  // the launcher is told what came by itself, for three weeks
  const st = ok(await call('GET', 'season', { nick: 'Tymek' }));
  assert.deepEqual([st.season.n, st.me.level, st.last.n, st.last.level, st.last.got.map((r) => r.key ?? r.amount)], [2, 0, 1, 2, ['spray/spray_s1forge', 'title/title_s1phoenix', 30]]);
  clock(FEB + 25 * DAY);
  assert.equal(ok(await call('GET', 'season', { nick: 'Tymek' })).last, undefined);
  // the archive keeps the season and its numbers; nobody gets its things any more
  const s = seasons.season(1);
  assert.deepEqual([s.people, s.reached[30], s.got.f1, s.got.p30 ?? 0], [4, 1, 4, 0]);
  refused(await claim('Kuba', { level: 1, path: 'plus' }), 409, /jeszcze przed Tobą/);
  assert.match(seasons.refusal('wings/s1phoenix'), /„Kuźnia Feniksa”, który już się skończył – mają ją tylko ci, którzy ją wbili/);
  // … also when the code's own list changes: the running and the past ones are copies
  assert.notEqual(webStore.shop().seasons.list[1].levels, seasons.READY[1].levels);
});

test('„Dodaj do Sklepu”: only the owner’s hand, only after the season – its own price, no Hammer+ discount, „OG”, never the random deal', async () => {
  assert.throws(() => seasons.shelve('wings/s2queen', { price: 500 }), /jeszcze trwa/);
  assert.throws(() => seasons.shelve('wings/angel', { price: 500 }), /Nie ma takiej rzeczy w archiwum/);
  assert.throws(() => seasons.shelve('wings/s1phoenix', { price: 0 }), /Cena: liczba młotków od 1/);
  assert.throws(() => seasons.shelve('wings/s1phoenix', { price: 900, until: Date.now() - 1 }), /datę w przyszłości/);
  const until = Date.now() + 3 * DAY;
  assert.deepEqual(seasons.shelve('wings/s1phoenix', { price: 900, until }, { by: '1' }), { key: 'wings/s1phoenix', price: 900, until, at: Date.now(), by: '1' });
  const row = (nick, launcherVersion) => shop.catalogue(who(nick), { plus: running(MC[nick]), launcher: launcherVersion }).find((e) => e.key === 'wings/s1phoenix');
  plusUntil.set(MC.Iga, 0);
  assert.deepEqual(row('Iga', '2.1.1'), { key: 'wings/s1phoenix', kind: 'wings', id: 's1phoenix', name: 'Skrzydła Feniksa', price: 900, owned: false, plus: false, og: true, season: 1, seasonName: 'Kuźnia Feniksa', limited: { until } });
  assert.equal(row('Iga', '2.0.7'), undefined, 'an older launcher has no pictures of it');
  for (let d = 0; d < 400; d += 1) assert.ok(!seasonThings.seasonOf(shop.dealOf(Date.now() + d * DAY).key));
  assert.equal(plusset.covers('wings/s1phoenix'), false);
  assert.ok(shop.limitedNow().some((x) => x.key === 'wings/s1phoenix' && x.name === 'Skrzydła Feniksa (OG – Sezon 1)'));
  shop.grant(who('Iga'), 2000);
  const had = shop.balanceOf(MC.Iga);
  const bought = ok(await call('POST', 'shop/buy', { nick: 'Iga', body: { key: 'wings/s1phoenix' } }));
  assert.deepEqual([bought.bought.price, bought.bought.hammers], [900, had - 900]);
  refused(await call('POST', 'shop/buy', { nick: 'Iga', body: { key: 'wings/s1phoenix' } }), 409, /Masz już/);
  // its time in the Sklep is over; then taken off it
  clock(until + 1000);
  refused(await call('POST', 'shop/buy', { nick: 'Ola', body: { key: 'wings/s1phoenix' } }), 410, /Nic nie zostało pobrane/);
  assert.equal(row('Ola'), undefined);
  assert.equal(seasons.shelve('wings/s1phoenix', {}), null);
  refused(await call('POST', 'shop/buy', { nick: 'Ola', body: { key: 'wings/s1phoenix' } }), 404, /już się skończył/);
  assert.equal(codes.cosmeticUntil(MC.Iga, 'wings', 's1phoenix'), 0, 'who has it keeps it');
  plusUntil.delete(MC.Iga);
});

test('a season made by the owner: checked, a season’s thing in one season only, a running one changes only above everybody', () => {
  clock(at('2027-02-26T12:00:00+01:00'));
  const pairs = (over = {}) => seasons.automatic(0).levels.map(([free, plus], i) => ({ free, plus, ...over[i + 1] }));
  const make = (body, n = 4) => seasons.save(n, { name: 'Wiosna', line: 'Kwitną wiśnie.', theme: 'plain', colors: ['#FF88AA', '#33aa55'], levels: pairs(), ...body }, { by: '1' });
  assert.throws(() => make({ name: '' }), /Nazwij sezon/);
  assert.throws(() => make({ name: 'x'.repeat(41) }), /najwyżej 40 znaków/);
  assert.throws(() => make({ theme: 'neon' }), /wygląd sezonu/);
  assert.throws(() => make({ colors: ['red', '#fff'] }), /dwa kolory/);
  assert.throws(() => make({ xp: { level: 4 } }), /XP na poziom: liczba od 100 do 20000/);
  assert.throws(() => make({ xp: { daily: [1, 2, 3] } }), /cztery liczby/);
  assert.throws(() => make({ xp: { daily: [0, 0, 0, 0], each: 0 } }), /Samo granie musi dawać XP/);
  assert.throws(() => make({ xp: { level: 5000 } }, 2), /Sezon 2 „Wiosna” trwałby 28 dni, a nawet przy 3 godzinach gry dziennie 30 poziomów wbija się w 41 dni/);
  assert.deepEqual(make({ xp: { each: 500, plus: 20 } }).season.xp, { ...xp.rulesOf(null), each: 500, plus: 20 });
  assert.equal(seasons.drop(4), true);
  assert.throws(() => make({ levels: pairs().slice(1) }), /30 poziomów/);
  assert.throws(() => make({ levels: pairs({ 4: { plus: null } }) }), /Poziom 4, złota ścieżka: .*wybierz ją/);
  assert.throws(() => make({ levels: pairs({ 4: { free: { type: 'hammers', amount: 6000 } } }) }), /od 1 do 5000/);
  assert.throws(() => make({ levels: pairs({ 4: { plus: { type: 'thing', key: 'wings/s3manta' } } }) }), /„Skrzydła manty” jest już nagrodą w sezonie 3/);
  assert.throws(() => make({ levels: pairs({ 4: { plus: { type: 'thing', key: 'sky/sky_neon' } } }) }), /wybierz nagrodę z listy/);
  assert.throws(() => make({ levels: pairs({ 4: { plus: { type: 'thing', key: 'hat/crown' } }, 9: { free: { type: 'thing', key: 'hat/crown' } } }) }), /jest (już na innym poziomie|w dwóch miejscach)/);
  assert.throws(() => make({}, 1), /już się skończył/);
  assert.throws(() => make({}, 40), /do przodu/);
  assert.throws(() => make({}, NaN), /Wybierz miesiąc/);
  const picture = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'cap', name: 'Czapka wiosny', code: 'WIOSNA27', og: true }, '1');
  const few = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'beret', name: 'Tylko dla trzech', code: 'TRZECH', maxPeople: 3 }, '1');
  assert.throws(() => make({ levels: pairs({ 4: { free: { type: 'item', key: `item/${few.id}` } } }) }), /ograniczoną liczbę sztuk/);
  const { season: s, created } = make({ levels: pairs({ 30: { free: { type: 'thing', key: 'hat/crown' }, plus: { type: 'item', key: `item/${picture.id}` } } }) });
  assert.deepEqual([created, s.n, s.name, s.auto, s.colors, seasons.isReady(4)], [true, 4, 'Wiosna', undefined, ['#ff88aa', '#33aa55'], true]);
  assert.deepEqual(seasons.publicSeason(s).levels[29], { level: 30, free: [{ type: 'thing', key: 'hat/crown', kind: 'hat', id: 'crown', name: 'Korona' }], plus: [{ type: 'item', key: `item/${picture.id}`, name: 'Czapka wiosny', picture: null, kind: 'hat', id: 'cap', og: true }] });
  // a ready one can be changed before its month: what leaves it is free for another one
  const march = seasons.season(3).levels.map(([free, plus]) => ({ free, plus }));
  march[29].plus = { type: 'hammers', amount: 500 };
  seasons.save(3, { levels: march }, { by: '1' });
  assert.deepEqual(seasons.unused().map((t) => t.key), ['wings/s3manta']);
  assert.equal(seasons.drop(3), true);
  assert.deepEqual([seasons.unused(), seasons.season(3).levels[29][1][0].key], [[], 'wings/s3manta'], 'and back as it was');
  // the running one: nobody above level 12 – the levels up to it are fixed
  onLevel(2, 'Ola', 12);
  const feb = () => seasons.season(2).levels.map(([free, plus]) => ({ free, plus }));
  const [low, high] = [feb(), feb()];
  low[11].plus = { type: 'hammers', amount: 77 };
  assert.throws(() => seasons.save(2, { levels: low }, { by: '1' }), /Poziom 12 ktoś już wbił – jego nagród nie można zmienić, można tylko dodać młotków/);
  high[12].plus = { type: 'hammers', amount: 77 };
  assert.equal(seasons.save(2, { levels: high }, { by: '1' }).season.levels[12][1][0].amount, 77);
  assert.throws(() => seasons.drop(2), /już trwa/);
  // … but one more reward can still be put beside what is there – who took the level already gets it at once
  const tak = webStore.shop().seasons.players[2][MC.Ola];
  tak.f.push(1);
  webStore.shop().seasons.list[2].got.f1 = 1;
  const more = () => seasons.season(2).levels.map(([free, plus]) => ({ free, plus }));
  const two = more();
  two[0].free = [...two[0].free, { type: 'hammers', amount: 15 }, { type: 'thing', key: 'hat/crown' }];
  two[1].free = [{ type: 'hammers', amount: 5 }];
  const had = shop.balanceOf(MC.Ola);
  const wide = seasons.save(2, { levels: two }, { by: '1' });
  assert.deepEqual([wide.handed, shop.balanceOf(MC.Ola), shop.heldKeys(MC.Ola).has('hat/crown')], [2, had + 15, true]);
  assert.deepEqual([tak.f, tak.h, webStore.shop().seasons.list[2].got.f1], [[1], {}, 1]);
  assert.ok(seasons.meJson(seasons.season(2), MC.Ola).waiting >= 1, 'an empty free place that got something is there to be taken');
  const taken = seasons.claim(who('Ola'), { level: 2, path: 'free' });
  assert.deepEqual(taken.got, [{ type: 'hammers', amount: 5 }]);
  const four = more();
  four[4].plus = [1, 2, 3, 4].map((amount) => ({ type: 'hammers', amount }));
  assert.throws(() => seasons.save(2, { levels: four }, { by: '1' }), /Poziom 5, złota ścieżka: najwyżej 3 nagrody w jednym miejscu/);
  const less = more();
  less[0].free = less[0].free.slice(0, 2);
  assert.throws(() => seasons.save(2, { levels: less }, { by: '1' }), /ktoś już wbił/);
  // a longer level: everybody keeps the level they have
  seasons.save(2, { xp: { level: 1500 } }, { by: '1' });
  assert.deepEqual([seasons.meJson(seasons.season(2), MC.Ola).level, webStore.shop().seasons.players[2][MC.Ola].x], [12, 12 * 1500]);
});

test('an ordinary thing and an item on a code as rewards – what is owned already is said, not doubled', async () => {
  clock(at('2027-04-02T12:00:00+02:00'));
  shop.giveThing(who('Tymek'), 'hat/crown');
  onLevel(4, 'Tymek', 30, { plus: true });
  plusUntil.set(MC.Tymek, 0);
  const done = ok(await claim('Tymek', { all: true }));
  assert.deepEqual(done.got.slice(-1)[0].name, 'Czapka wiosny');
  assert.equal(done.got.find((r) => r.key === 'hat/crown').had, true);
  assert.ok(codes.ownedBy(MC.Tymek).some((x) => x.item.name === 'Czapka wiosny'));
  assert.equal(done.me.waiting, 0);
});

test('a place with two and three rewards: a click takes all of it; one that cannot be given now does not keep the others', async () => {
  const n = seasons.current().n;
  const kept = webStore.shop().seasons.list[n];
  const old = structuredClone(kept.levels);
  const gone = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'beret', name: 'Beret z sezonu', code: 'BERET27' }, '1');
  kept.levels[4] = [[{ type: 'hammers', amount: 10 }], [{ type: 'hammers', amount: 11 }, { type: 'thing', key: 'hat/beret' }, { type: 'item', key: `item/${gone.id}`, name: 'Beret z sezonu' }]];
  onLevel(n, 'Kuba', 5, { plus: true });
  plusUntil.set(MC.Kuba, 0);
  const st = ok(await call('GET', 'season', { nick: 'Kuba' }));
  assert.deepEqual([st.season.levels[4].free.length, st.season.levels[4].plus.length], [1, 3]);
  // the item on a code is gone from „Kody”: the rest is given, the place stays open
  const find = codes.findItem;
  codes.findItem = () => null;
  let done;
  try {
    done = ok(await claim('Kuba', { level: 5, path: 'plus' }));
  } finally {
    codes.findItem = find;
  }
  assert.deepEqual([done.got.map((r) => r.key ?? r.amount), done.failed.length, done.me.claimed.plus.includes(5)], [[11, 'hat/beret'], 1, false]);
  // młotki raised meanwhile: the difference comes to who has that part of the place already – and only once
  const levels = seasons.season(n).levels.map(([free, plus]) => ({ free, plus }));
  levels[4].plus = [{ type: 'hammers', amount: 21 }, ...levels[4].plus.slice(1)];
  const wallet = shop.balanceOf(MC.Kuba);
  const whole = Object.values(webStore.shop().seasons.players[n]).filter((p) => p.g.includes(5)).length; // (the others of this season who took it all)
  assert.equal(seasons.save(n, { levels }, { by: '1' }).topped, 10 * (whole + 1));
  assert.equal(shop.balanceOf(MC.Kuba), wallet + 10);
  const later = ok(await claim('Kuba', { level: 5, path: 'plus' }));
  assert.deepEqual([later.got.map((r) => r.name), later.me.claimed.plus.includes(5)], [['Beret z sezonu'], true], 'only what was missing');
  refused(await claim('Kuba', { level: 5, path: 'plus' }), 409, /już odebrana/);
  kept.levels = old;
  delete webStore.shop().seasons.players[n][MC.Kuba];
  plusUntil.delete(MC.Kuba);
});

test('another length of a level while the season runs: the same level and nearly the same way to the next one – never one more', () => {
  const n = seasons.current().n;
  onLevel(n, 'Tymek', 6);
  const p = webStore.shop().seasons.players[n][MC.Tymek];
  const length = seasons.season(n).xp.level;
  p.x = 7 * length - 1; // (one XP before level 7)
  seasons.save(n, { xp: { level: length / 2 } }, { by: '1' });
  assert.deepEqual([seasons.levelOf(seasons.season(n), p), p.x], [6, (7 * length) / 2 - 1]);
  p.x = 6 * (length / 2);
  seasons.save(n, { xp: { level: length } }, { by: '1' });
  assert.deepEqual([seasons.levelOf(seasons.season(n), p), p.x], [6, 6 * length]);
  delete webStore.shop().seasons.players[n][MC.Tymek];
});

test('the launcher reads the answer whole: the season, its XP numbers and the player\'s own come out of its check as they went in', async () => {
  const { cleanState } = require('../../hammer-launcher/src/main/season');
  const n = seasons.current().n;
  onLevel(n, 'Tymek', 6);
  const old = structuredClone(webStore.shop().seasons.list[n].levels);
  webStore.shop().seasons.list[n].levels[1][1].push({ type: 'hammers', amount: 7 }, { type: 'thing', key: 'pet/fox' });
  seasons.play({ mc: MC.Tymek, name: 'Tymek' }, 10);
  seasons.bought({ mc: MC.Tymek, name: 'Tymek' }, { hammers: 300 }, { plus: true });
  const st = ok(await call('GET', 'season', { nick: 'Tymek' }));
  const read = cleanState(structuredClone(st));
  const plain = (season) => ({ ...season, levels: season.levels.map((l) => [l.level, ...[l.free, l.plus].map((list) => list.map((r) => r.key ?? r.amount))]) }); // (an item on a code has a shape of its own in the launcher)
  assert.deepEqual(plain(read.season), plain(st.season));
  assert.deepEqual(read.me, st.me);
  assert.equal(read.season.levels[1].plus.length, 3);
  assert.deepEqual(read.me.gains[0], { at: Date.now(), xp: 165, why: 'hammers' }, '300 młotków: 150 XP and what Hammer+ adds');
  webStore.shop().seasons.list[n].levels = old;
  delete webStore.shop().seasons.players[n][MC.Tymek];
});

test('nobody made the next one: the team hears seven days before, once – then it makes itself', async () => {
  // (Sezon 5 = May, not made by anybody)
  clock(at('2027-04-23T23:00:00+02:00'));
  assert.deepEqual(seasons.tick({}).filter((x) => /nikt go jeszcze nie przygotował/.test(x)), []);
  clock(at('2027-04-24T00:01:00+02:00'));
  logs.length = 0;
  const said = await seasonpass.round();
  assert.equal(said.length, 1);
  assert.match(said[0], /^🏅 \*\*Sezon 5\*\* rusza 1 maja 2027, 00:00, a nikt go jeszcze nie przygotował/);
  assert.deepEqual(await seasonpass.round(), []);
  assert.equal(require('../src/web/activity').page({ q: '', page: 1, limit: 5 }, { owner: true }).items[0].area, 'seasons');
  clock(at('2027-05-01T00:00:30+02:00'));
  const may = ok(await call('GET', 'season')).season;
  assert.deepEqual([may.n, may.name, may.theme, may.levels.every((l) => l.plus.every((r) => r.type === 'hammers'))], [5, 'Sezon 5', 'plain', true]);
  const lines = seasons.tick({});
  assert.match(lines[0], /Wystartował \*\*Sezon 5 „Sezon 5”\*\* – 30 poziomów do 1 czerwca 2027, 00:00 \(zrobił się sam/);
  // everything of all the months is still there; the players' numbers of long past ones go
  assert.deepEqual(Object.keys(webStore.shop().seasons.list), ['1', '2', '3', '4', '5']);
  assert.deepEqual([webStore.shop().seasons.players[1], seasons.season(1).people], [undefined, 4]);
});

test('„Start od zera” keeps the seasons, and Hammer AI knows the one that runs', () => {
  const agent = require('../src/web/seasonsadmin').forAgent({ full: true });
  assert.match(agent.teraz, /^Sezon 5 „Sezon 5” do 1 czerwca 2027/);
  assert.match(agent.nastepny, /nieprzygotowany – zrobi się sam/);
  assert.equal(agent.poziomy.length, 30);
  assert.match(agent.zasady, /^poziom = 1000 XP; raz dziennie za granie: 10 min \+200, .+60 min \+550; co każde 30 min \+400 .+Hammer\+ daje 10% więcej; przy 90 min dziennie 30 poziomów w 12 dni/);
  assert.deepEqual(agent.archiwum, ['Sezon 4 „Wiosna”', 'Sezon 3 „Królestwo Głębin”', 'Sezon 2 „Lodowe Serce”', 'Sezon 1 „Kuźnia Feniksa”']);
  webStore.startOver();
  assert.equal(seasons.season(4).name, 'Wiosna');
});
