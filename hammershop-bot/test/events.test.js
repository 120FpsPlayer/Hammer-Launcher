'use strict';

// „Wydarzenia” (src/web/events.js – the owner, 31 December): the random missions drawn for a week, minutes counted by the website's
// own clock, a reward that comes by itself and once, the caps, double XP, the owner's own events, the panel's routes and what the
// launcher is told. Over real HTTP against a local copy of the website, with the clock moved by hand.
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
const shop = require('../src/web/shop');
const seasons = require('../src/web/seasons');
const events = require('../src/web/events');
const chat = require('../src/web/chat');
const eventsadmin = require('../src/web/eventsadmin');
const activity = require('../src/web/activity');
const { createWebServer } = require('../src/web/server');

const MC = { Ola: '8667ba71b85a4004af54457a9734eed7', Kuba: '6ab4317889fd490597f60f67d9d76fd9', Iga: '069a79f444e94726a5befca90e38aaf5' };
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (text) => Date.parse(text);
const clock = (ms) => test.mock.timers.setTime(ms);
const hourOf = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }).format(ms));
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const plus = new Set();
let site;
let base;
let ip = 0;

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
  site = createWebServer({ catalog: website.catalog, info: () => ({}), log: async () => {}, plus: { ...website.panelPlus, running: (mc) => plus.has(mc), until: () => null }, shopBought: async () => null });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  test.mock.timers.enable({ apis: ['Date'], now: at('2027-01-04T00:01:00+01:00') });
});
test.after(() => {
  test.mock.timers.reset();
  site?.close();
  launcher.setProfileFetch(null);
});
/** Nothing planned, nobody has anything; no random missions unless a test wants them. */
function fresh(now, { random = false } = {}) {
  clock(now);
  const d = webStore.shop(true);
  for (const k of ['events', 'seasons', 'prizes']) delete d[k];
  d.wallets = {};
  const week = events.weekOf(now);
  if (!random) d.events = { settings: { on: false }, weeks: Object.fromEntries([week, events.weekOf(now + 7 * DAY)].map((w) => [w, now])), list: [] };
}
async function call(method, route, { nick, body, headers = {} } = {}) {
  const res = await fetch(`${base}/api/launcher/${route}`, {
    method,
    headers: { 'x-forwarded-for': `10.62.${Math.floor(++ip / 250)}.${ip % 250}`, ...(nick && { 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}
const ok = (res) => (assert.equal(res.status, 200, JSON.stringify(res.body)), res.body);
/** A launcher that plays: every five minutes it says five minutes. → the last answer */
async function plays(nick, minutes, { from = Date.now() } = {}) {
  let last = null;
  for (let t = 5; t <= minutes; t += 5) {
    clock(from + t * MIN);
    last = ok(await call('POST', 'season/play', { nick, body: { minutes: 5 } }));
  }
  return last;
}

test('a week gets its missions ahead: days, hours and rewards within the limits, never two on one day', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const now = at('2027-01-04T00:01:00+01:00'); // a Monday, Sezon 1 runs
    fresh(now, { random: true });
    events.tick({ now, rnd: rnd(seed) });
    const list = events.list();
    const weeks = Map.groupBy(list, (e) => events.weekOf(e.from));
    assert.deepEqual([...weeks.keys()].sort(), ['2027-01-04', '2027-01-11'], 'this week and the next one');
    for (const [week, mine] of weeks) {
      assert.equal(mine.length, 3, `seed ${seed}: three a week`);
      assert.equal(new Set(mine.map((e) => shop.dayOf(e.from))).size, 3, 'each on another day');
      assert.ok(events.weekBudget(week) <= events.WEEK_MAX, 'the młotki of one week');
      assert.ok(mine.filter((e) => e.kind === 'double').length <= 1);
      for (const e of mine) {
        assert.ok(hourOf(e.from) >= events.FROM_HOUR && (hourOf(e.from) < events.TO_HOUR || (hourOf(e.from) === events.TO_HOUR && e.from % HOUR === 0)), `starts at ${hourOf(e.from)}`);
        assert.equal(e.from % (5 * MIN), 0);
        if (e.kind === 'play') {
          assert.ok(events.MINUTES.includes(e.minutes) && e.hammers <= events.MAX_REWARD && (e.hammers || e.xp));
          assert.equal(e.until, at(`${shop.dayOf(e.from)}T23:59:00+01:00`));
          assert.ok(e.until - e.from >= 4 * HOUR);
        } else assert.equal(e.until - e.from, 3 * HOUR);
      }
    }
    events.tick({ now: now + MIN, rnd: rnd(seed + 99) });
    assert.deepEqual(events.list().map((e) => e.id), list.map((e) => e.id), 'drawn once');
  }
  // before Sezon 1 there is nothing with XP; the first plan comes on a Thursday: only for the days that are left
  fresh(at('2026-12-31T12:00:00+01:00'), { random: true });
  events.plan({ rnd: rnd(5) });
  const first = events.list().filter((e) => events.weekOf(e.from) === '2026-12-28');
  assert.equal(first.length, 2, 'three a week – two for the four days that are left');
  for (const e of first) if (e.from < at('2027-01-01T00:00:00+01:00')) assert.ok(e.kind === 'play' && e.hammers && !e.xp);
});

test('an old published launcher counts no minutes: nothing is drawn until the one that does is out', () => {
  const real = webStore.currentRelease;
  try {
    fresh(at('2027-01-04T00:01:00+01:00'), { random: true });
    webStore.currentRelease = () => ({ version: '2.0.7' });
    assert.equal(events.waits(), '2.1.1');
    events.tick({ rnd: rnd(3) });
    assert.equal(events.list().length, 0);
    webStore.currentRelease = () => ({ version: '2.1.1' });
    events.tick({ rnd: rnd(3) });
    assert.equal(events.list().length, 6);
  } finally {
    webStore.currentRelease = real;
  }
});

test('30 minutes of play: the reward comes by itself, once, with a present and a wallet line', async () => {
  const start = at('2027-01-05T15:00:00+01:00');
  fresh(start);
  const e = events.create({ title: 'Wieczór z Hammerem', from: start, until: start + 8 * HOUR, minutes: 30, hammers: 100 }, { by: '1' });
  const said = ok(await call('GET', 'event'));
  assert.deepEqual({ ...said.event }, { id: e.id, kind: 'play', title: 'Wieczór z Hammerem', text: 'Zagraj 30 minut przez Hammer Launcher do 23:00 – nagroda (100 młotków) przyjdzie sama.', from: start, until: start + 8 * HOUR, minutes: 30, reward: { hammers: 100 }, me: null });
  const anyone = await call('GET', 'event');
  assert.match(anyone.headers.get('cache-control'), /public, max-age=30/);
  assert.equal((await call('GET', 'event', { nick: 'Ola' })).headers.get('cache-control'), 'no-store');
  assert.equal((await call('GET', 'event', { headers: { 'x-hammer-session': 'wrong' } })).status, 401);
  assert.equal((await call('POST', 'event', { nick: 'Ola', body: {} })).status, 405);

  assert.equal(chat._waiters.size, 0);
  const half = await plays('Ola', 15, { from: start });
  assert.deepEqual(half.event, { id: e.id, need: 30, minutes: 15, done: false });
  assert.equal(shop.balanceOf(MC.Ola), 0);
  assert.equal(events.lastFor(MC.Ola), null);
  const whole = await plays('Ola', 15);
  assert.deepEqual(whole.event, { id: e.id, need: 30, minutes: 30, done: true, hammers: 100 });
  assert.equal(shop.balanceOf(MC.Ola), 100);
  assert.deepEqual(shop.walletOf(MC.Ola).ledger.map((l) => [l.d, l.why, l.text]), [[100, 'event', 'Misja: Wieczór z Hammerem']]);
  assert.equal(events.lastFor(MC.Ola), Date.now(), 'its waiting launcher hears of it');
  assert.ok(shop.prizePaid(`event:${e.id}:${MC.Ola}`));

  // more play, another ask: nothing more comes
  const more = await plays('Ola', 60);
  assert.deepEqual(more.event, { id: e.id, need: 30, minutes: 30, done: true, hammers: 100 });
  assert.equal(shop.balanceOf(MC.Ola), 100);
  assert.deepEqual(ok(await call('GET', 'event', { nick: 'Ola' })).event.me, { minutes: 30, done: true, hammers: 100 });
  assert.deepEqual(ok(await call('GET', 'event', { nick: 'Kuba' })).event.me, { minutes: 0, done: false });

  // „Prezent dla Ciebie!” – in the launcher of today too
  const items = ok(await call('GET', 'items', { headers: { 'x-minecraft-token': 'token-Ola', 'user-agent': 'Hammer-Launcher/2.1.1' } }));
  const gift = items.gifts.find((g) => g.id === e.id);
  assert.match(gift.id, /^[a-z0-9]{6,20}$/);
  assert.deepEqual([gift.name, gift.hammers, gift.plus, gift.things, gift.notify], ['Misja: Wieczór z Hammerem', { amount: 100 }, null, [], { title: 'Misja wykonana!', text: 'Wieczór z Hammerem – masz +100 młotków' }]);
  assert.ok(!events.forAccount(MC.Ola, Date.now(), { launcher: '2.0.7' })[0].notify, 'an older launcher knows no notes');
  assert.equal(events.newestAt() % (30 * MIN), 0);

  // a launcher that does not know the line's kind yet reads it as a present
  assert.equal(shop.stateFor({ mc: MC.Ola, name: 'Ola' }, { launcher: '2.1.1' }).history[0].why, 'gift');
  assert.equal(shop.stateFor({ mc: MC.Ola, name: 'Ola' }, { launcher: '2.1.2' }).history[0].why, 'event');
  assert.equal(shop.stateFor({ mc: MC.Ola, name: 'Ola' }, {}).history[0].why, 'event');
});

test('the word of a launcher alone gives nothing: only time that really passed, and only since the mission began', async () => {
  const start = at('2027-01-06T15:00:00+01:00');
  fresh(start);
  events.create({ title: 'Misja', from: start, until: start + 6 * HOUR, minutes: 30, hammers: 100 }, {});
  clock(start + MIN);
  for (let i = 0; i < 20; i += 1) ok(await call('POST', 'season/play', { nick: 'Kuba', body: { minutes: 1440 } }));
  let me = ok(await call('GET', 'event', { nick: 'Kuba' })).event.me;
  assert.ok(me.minutes <= 1 && !me.done, 'a minute went by, a minute counts');
  // the first word of an account: six minutes at most, however long ago the mission began
  clock(start + 2 * HOUR);
  ok(await call('POST', 'season/play', { nick: 'Iga', body: { minutes: 60 } }));
  me = ok(await call('GET', 'event', { nick: 'Iga' })).event.me;
  assert.equal(me.minutes, 6);
  // played before it began: does not count
  fresh(start);
  events.create({ title: 'Później', from: start + 20 * MIN, until: start + 6 * HOUR, minutes: 30, hammers: 100 }, {});
  assert.equal((await plays('Ola', 15, { from: start })).event, undefined);
  assert.equal((await plays('Ola', 5)).event.minutes, 0, 'it begins this very moment');
  const res = await plays('Ola', 25);
  assert.deepEqual([res.event.minutes, res.event.done], [25, false]);
  assert.equal((await call('POST', 'season/play', { body: { minutes: 5 } })).status, 401, 'nobody without a session');
  assert.equal(shop.balanceOf(MC.Ola), 0);
});

test('the last minutes are told after the end – and count; later ones do not', async () => {
  const start = at('2027-01-06T20:00:00+01:00');
  fresh(start);
  events.create({ title: 'Krótka', from: start, until: start + 40 * MIN, minutes: 20, hammers: 50 }, {});
  clock(start + 23 * MIN);
  events.play({ mc: MC.Ola, name: 'Ola' }, 3); // the game started at 20:20
  for (const m of [28, 33, 38]) {
    clock(start + m * MIN);
    events.play({ mc: MC.Ola, name: 'Ola' }, 5);
  }
  assert.equal(shop.balanceOf(MC.Ola), 0);
  clock(start + 43 * MIN);
  const last = events.play({ mc: MC.Ola, name: 'Ola' }, 5);
  assert.deepEqual([last.done, last.minutes], [true, 20], '3 + 15 + the two minutes until the end');
  assert.equal(shop.balanceOf(MC.Ola), 50);
  clock(start + 50 * MIN);
  assert.equal(events.play({ mc: MC.Kuba, name: 'Kuba' }, 5), null);
});

test('XP of the season: as a reward and doubled for playing', async () => {
  const start = at('2027-01-07T16:00:00+01:00');
  fresh(start);
  // half an hour without anything: 200 + 250 + 300 + 400
  assert.equal((await plays('Kuba', 30, { from: start })).me.total, 1150);
  fresh(start);
  webStore.shop(true).events.list.push({ id: 'aaaaaaaaaa', source: 'random', kind: 'double', from: start, until: start + 3 * HOUR, ping: true, at: start, by: null });
  let said = ok(await call('GET', 'event', { nick: 'Ola' }));
  assert.deepEqual([said.event.kind, said.event.title, said.event.reward, said.event.minutes, said.event.me], ['double', 'Podwójne XP sezonu', { double: 2 }, null, null]);
  const before = ok(await call('GET', 'season', { nick: 'Ola' })).me;
  assert.deepEqual([before.times, before.daily.map((d) => d.xp), before.every.xp], [2, [400, 500, 600, 1100], 800], 'the numbers say what one really gets');
  const res = await plays('Ola', 30, { from: start });
  assert.equal(res.me.total, 2300);
  assert.equal(res.event, undefined, 'no minutes to count');
  assert.equal(res.me.daily[0].xp, 200, 'what was earned already stands as it is');
  clock(start + 3 * HOUR + MIN);
  assert.equal(ok(await call('GET', 'season', { nick: 'Ola' })).me.times, undefined);
  // XP as the reward, with what Hammer+ adds
  fresh(start);
  plus.add(MC.Iga);
  events.create({ title: 'Po XP', from: start, until: start + 5 * HOUR, minutes: 20, xp: 500 }, {});
  const xp = await plays('Iga', 20, { from: start });
  plus.clear();
  assert.deepEqual(xp.event, { id: events.list()[0].id, need: 20, minutes: 20, done: true, xp: 550 });
  assert.equal(xp.me.total, 220 + 275 + 550);
  assert.equal(xp.me.gains[0].why, 'event');
  assert.equal(events.forAccount(MC.Iga).length, 0, 'no młotki – no present, the season shows it');
});

test('between seasons the XP part is left out, and a mission of XP alone is called off', () => {
  const before = at('2026-12-31T15:00:00+01:00');
  fresh(before);
  const d = webStore.shop(true).events;
  const one = { source: 'random', from: before, until: before + 8 * HOUR, ping: true, at: before, by: null };
  d.list.push({ id: 'bbbbbbbbbb', kind: 'play', minutes: 60, hammers: 100, xp: 500, ...one });
  assert.deepEqual(events.tick({}).started.map((e) => [e.id, e.hammers, e.xp]), [['bbbbbbbbbb', 100, 0]]);
  d.list = [{ id: 'cccccccccc', kind: 'play', minutes: 45, hammers: 0, xp: 250, ...one }, { id: 'dddddddddd', kind: 'double', ...one }];
  const { dropped, started } = events.tick({});
  assert.equal(started.length, 0);
  assert.deepEqual(dropped.map((x) => [x.event.id, x.why]), [['cccccccccc', 'nie trwa żaden sezon, a nagrodą było samo XP'], ['dddddddddd', 'nie trwa żaden sezon']]);
  assert.equal(events.list().length, 0);
});

test('one thing with a reward at a time, 100 for one and 200 for a week', () => {
  const now = at('2027-01-12T12:00:00+01:00'); // Tuesday
  fresh(now);
  const make = (body) => events.create({ title: 'X', minutes: 30, hammers: 100, ...body }, { now });
  assert.throws(() => make({ from: now, until: now + 5 * HOUR, hammers: 101 }), /od 0 do 100/);
  assert.throws(() => make({ from: now, until: now + 5 * HOUR, hammers: 0 }), /co gracz dostaje/);
  assert.throws(() => make({ from: now, until: now + 5 * HOUR, minutes: 5 }), /od 10 do 240/);
  assert.throws(() => make({ from: now, until: now + 35 * MIN }), /za krótkie/);
  assert.throws(() => make({ from: now - DAY, until: now - HOUR }), /w przyszłości/);
  assert.throws(() => make({ title: '', from: now, until: now + 5 * HOUR }), /Nazwij wydarzenie/);
  make({ title: 'Pierwsze', from: now + HOUR, until: now + 6 * HOUR });
  assert.throws(() => make({ from: now + 2 * HOUR, until: now + 9 * HOUR }), /trwa już „Pierwsze”/);
  assert.ok(events.create({ title: 'Turniej bez nagrody', from: now + 2 * HOUR, until: now + 9 * HOUR }, { now }), 'without a reward it may');
  make({ title: 'Drugie', from: now + DAY, until: now + DAY + 5 * HOUR });
  assert.throws(() => make({ from: now + 2 * DAY, until: now + 2 * DAY + 5 * HOUR, hammers: 10 }), /już razem 200 młotków/);
  assert.ok(make({ title: 'Za tydzień', from: now + 7 * DAY, until: now + 7 * DAY + 5 * HOUR }));

  // a random one gives way to the owner's, and none is drawn onto such a day
  fresh(now, { random: true });
  events.plan({ now, rnd: rnd(11) });
  const planned = events.list()[0];
  const mine = events.create({ title: 'Moje', from: planned.from - HOUR, until: planned.from + 4 * HOUR, minutes: 20, hammers: 20 }, { now });
  assert.ok(!events.byId(planned.id));
  events.setSettings({ perWeek: 7 }, { now, rnd: rnd(4) });
  assert.ok(!events.list().some((e) => e.source === 'random' && shop.dayOf(e.from) === shop.dayOf(mine.from)));
});

test('„Zrób nową losową teraz”, another hour, the settings, taking one off', () => {
  const now = at('2027-01-13T18:30:00+01:00');
  fresh(now, { random: true });
  events.plan({ now, rnd: rnd(2) });
  const e = events.randomNow({ by: '1', now, rnd: rnd(8) });
  assert.ok(e.begun && e.until - e.from >= 3 * HOUR);
  assert.throws(() => events.randomNow({ now }), /tylko jedna naraz/);
  assert.ok(!events.list().some((x) => x !== e && x.source === 'random' && shop.dayOf(x.from) === '2027-01-13'), "today's planned one gave way");
  assert.throws(() => events.edit(e.id, { from: now + HOUR }, { now }), /już trwa/);
  const { stopped } = events.remove(e.id, { now: now + 10 * MIN });
  assert.ok(stopped);
  assert.equal(events.current(now + 11 * MIN).task, null);
  // late in the evening a mission still lasts four hours
  const late = events.randomNow({ now: at('2027-01-13T22:30:00+01:00'), rnd: () => 0.9 });
  assert.ok(late.kind === 'double' || late.until - late.from === 4 * HOUR);

  const next = events.list().find((x) => !x.begun && x.kind === 'play');
  const day = shop.dayOf(next.from);
  events.edit(next.id, { from: at(`${day}T10:00:00+01:00`) }, { now });
  assert.deepEqual([next.from, next.until], [at(`${day}T10:00:00+01:00`), at(`${day}T23:59:00+01:00`)]);
  assert.throws(() => events.edit(next.id, { from: at(`${day}T21:00:00+01:00`) }, { now }), /co najmniej 4 godziny/);
  assert.throws(() => events.edit(next.id, { from: now - HOUR }, { now }), /w przyszłości/);
  events.remove(next.id, { now });
  assert.equal(events.byId(next.id), null);

  assert.throws(() => events.setSettings({ perWeek: 8 }, { now }), /od 0 do 7/);
  assert.throws(() => events.setSettings({ plays: { 30: { hammers: 150 } } }, { now }), /od 0 do 100/);
  assert.throws(() => events.setSettings({ plays: { 30: { hammers: 0, xp: 0 } } }, { now }), /wpisz młotki albo XP/);
  assert.throws(() => events.setSettings({ double: { on: false }, plays: Object.fromEntries([20, 30, 45, 60].map((m) => [m, { on: false }])) }, { now }), /choć jeden rodzaj/);
  events.setSettings({ on: false }, { now });
  assert.equal(events.list().filter((x) => !x.begun).length, 0, 'off: nothing is planned any more');
  events.setSettings({ on: true, perWeek: 1, plays: { 20: { on: false }, 45: { on: false }, 60: { on: false }, 30: { hammers: 40 } }, double: { on: false } }, { now, rnd: rnd(6) });
  const only = events.list().filter((x) => !x.begun);
  assert.ok(only.length >= 1 && only.every((x) => x.kind === 'play' && x.minutes === 30 && x.hammers === 40));
});

test('a mission the bot slept through is called off; one that is over is told once with its sums; after a month only the sums stay', async () => {
  const day = at('2027-01-19T00:00:00+01:00');
  fresh(day);
  const list = webStore.shop(true).events.list;
  const from = day + 15 * HOUR;
  list.push({ id: 'eeeeeeeeee', source: 'random', kind: 'play', minutes: 30, hammers: 100, xp: 0, from, until: day + 23 * HOUR + 59 * MIN, ping: true, at: day, by: null });
  assert.deepEqual(events.tick({ now: day + 23 * HOUR + 30 * MIN }).dropped.map((x) => x.why), ['bot był wtedy wyłączony']);
  list.push({ id: 'ffffffffff', source: 'random', kind: 'play', minutes: 30, hammers: 100, xp: 0, from, until: day + 23 * HOUR + 59 * MIN, ping: true, at: day, by: null });
  clock(from);
  webStore.shop(true).events.list = [list.at(-1)];
  assert.deepEqual(events.tick({}).started.map((e) => e.id), ['ffffffffff']);
  assert.deepEqual(events.tick({}).started, [], 'told once');
  await plays('Ola', 30, { from });
  await plays('Kuba', 10);
  clock(day + DAY + MIN);
  assert.equal(events.tick({}).ended.length, 0, 'the last minutes may still come');
  clock(day + DAY + 10 * MIN);
  const [ended] = events.tick({}).ended;
  assert.deepEqual(events.sumsOf(ended), { people: 2, done: 1, hammers: 100, xp: 0 });
  assert.equal(events.tick({}).ended.length, 0);
  const [row] = events.history();
  assert.deepEqual([row.title, row.people, row.done, row.given, row.hammers], ['Zagraj 30 minut', 2, 1, 100, 100]);
  clock(day + 40 * DAY);
  events.tick({});
  assert.equal(events.byId('ffffffffff').got, undefined);
  assert.equal(shop.prizePaid(`event:ffffffffff:${MC.Ola}`), null);
  assert.equal(events.history()[0].given, 100);
  assert.equal(shop.balanceOf(MC.Ola), 100);
});

test('the panel: everybody of the team sees it, only the owner changes it; the log and the journal say what was done', async () => {
  const now = at('2027-02-02T12:00:00+01:00');
  fresh(now);
  const logs = [];
  const run = async (method, arg, body, owner = true) => {
    let out = null;
    const h = { send: (_res, status, b) => (out = { status, body: b }), fail: (_res, status, error) => (out = { status, body: { error } }), jsonBody: async () => body };
    try {
      await eventsadmin.handle({}, {}, h, { arg, method, owner, user: { id: '1' }, log: async (t) => logs.push(t) });
    } catch (err) {
      out = { status: err.status, body: { error: err.message } };
    }
    return out;
  };
  assert.equal((await run('GET', null, null, false)).body.canEdit, false);
  assert.equal((await run('POST', 'random', {}, false)).status, 403);
  const set = await run('PUT', 'settings', { on: true, perWeek: 2 });
  assert.equal(set.body.settings.perWeek, 2);
  assert.ok(set.body.plan.length >= 2);
  const made = await run('POST', null, { title: 'Turniej budowania', text: 'Wpadnij na czat.', from: now + HOUR, until: now + 3 * HOUR, ping: false });
  assert.equal(made.status, 200, made.body.error);
  assert.deepEqual([made.body.made.title, made.body.made.ping, made.body.made.kind], ['Turniej budowania', false, 'info']);
  const id = made.body.made.id;
  assert.equal((await run('PUT', id, { title: 'Turniej!' })).body.coming[0].title, 'Turniej!');
  assert.equal((await run('DELETE', id)).body.coming.length, 0);
  assert.equal((await run('DELETE', id)).status, 404);
  assert.match(logs[0], /^📅 Losowe misje: 2 w tygodniu \(włączone\)/);
  assert.equal(logs.length, 4);
  for (const l of logs) assert.equal(activity.record(l).area, 'events');
  // what players see ahead: the owner's events and the next season, never a random mission
  assert.ok(events.coming().every((x) => x.kind === 'season' || x.kind === 'info' || x.kind === 'play'));
  assert.ok(!events.coming().some((x) => events.byId(x.id)?.source === 'random'));
  assert.deepEqual(events.stateFor(null).next, { kind: 'season', title: 'Sezon 3 · Królestwo Głębin', from: at('2027-03-01T00:00:00+01:00') });
  assert.ok(JSON.stringify(eventsadmin.forAgent({ full: true })).length < 2500);
  assert.ok(eventsadmin.forAgent({}).length < 120, eventsadmin.forAgent({}));
  assert.equal(seasons.numberAt(now), 2);
});
