'use strict';

// Graffiti, „Wejście z efektem”, sztuczki zwierzaka (src/web/ingame.js) and the titles to earn (src/web/titles.js) – over
// real HTTP (a local server), so keep the real fetch the test setup replaces.
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const ingame = require('../src/web/ingame');
const titles = require('../src/web/titles');
const profiles = require('../src/web/profiles');
const sessions = require('../src/web/launcherSession');
const { createWebServer } = require('../src/web/server');

/** A Minecraft account nobody has used yet – a real (version 4) one, as Hammer Launcher accounts are. */
const account = () => {
  const hex = crypto.randomBytes(16).toString('hex');
  return `${hex.slice(0, 12)}4${hex.slice(13)}`;
};
const running = new Set(); // the accounts whose Hammer+ runs

let site;
let base;
let ip = 0;
let from; // every test calls from its own address, so the per-IP limits of one never reach another

test.before(async () => {
  webStore.load();
  site = createWebServer({ featured: () => [], plus: { running: (mc) => running.has(mc) } });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => site?.close());

function reset() {
  from = `10.72.0.${++ip}`;
}

/** → { status, body, headers } */
async function call(method, where, { session, body, headers = {} } = {}) {
  const res = await fetch(base + where, {
    method,
    headers: { 'x-forwarded-for': from, 'user-agent': 'HammerClient/3.0.3', ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
const isError = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body), ['error'], 'errors are { error }');
  assert.match(res.body.error, pattern);
};

let n = 0;
/** A player with the launcher's session; plus: Hammer+ runs. */
function player({ plus = false } = {}) {
  const mc = account();
  if (plus) running.add(mc);
  const { session } = sessions.issue({ mc, name: `Gracz${++n}` });
  const post = (route) => (body) => call('POST', `/api/launcher/${route}`, { session, body });
  return { mc, session, spray: post('spray'), enter: post('entrance'), trick: post('trick') };
}
const emotes = async (...who) => (await call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`)).body;
const cell = () => crypto.randomBytes(16).toString('hex');
const place = (extra = {}) => ({ spray: 'spray_gg', cell: cell(), x: 12.5, y: 71.25, z: 63.999, face: 'north', turn: 0, ...extra });
const sprays = async (...cells) => (await call('GET', `/api/launcher/sprays?cells=${cells.join(',')}`)).body.sprays;

/** Runs fn with Date.now moved ms ahead of the real clock. */
async function later(ms, fn) {
  const clock = Date.now;
  Date.now = () => clock() + ms;
  try {
    return await fn();
  } finally {
    Date.now = clock;
  }
}

test('graffiti: a free one for everybody, the rest with Hammer+ or bought; others nearby get it, and it washes off', async (t) => {
  reset();
  t.after(ingame._reset);
  const me = player();
  const at = place();
  isError(await call('POST', '/api/launcher/spray', { body: at }), 401, /Sesja launchera/);
  const put = await me.spray(at);
  assert.equal(put.status, 200);
  assert.match(put.body.id, /^[0-9a-f]{12}$/);
  const [seen] = await sprays(at.cell);
  assert.ok(seen.ago >= 0 && seen.ago < 2000);
  delete seen.ago;
  assert.deepEqual(seen, { id: put.body.id, by: me.mc, spray: 'spray_gg', cell: at.cell, x: 12.5, y: 71.25, z: 63.999, face: 'north', turn: 0 });
  assert.deepEqual(await sprays(cell()), [], 'only who knows the place can ask for it');
  isError(await me.spray(place()), 429, /Zwolnij/);

  // not free: with Hammer+, or when it is held; one the owner took out of Hammer+ only when it is held
  shop.setSettings({ plus: { 'spray/spray_wolf': false } });
  t.after(() => shop.setSettings({ plus: { 'spray/spray_wolf': true } }));
  isError(await me.spray(place({ spray: 'spray_crown' })), 403, /„Korona” jest w Hammer\+/);
  isError(await me.spray(place({ spray: 'spray_wolf' })), 403, /„Wilk”.*w Sklepie/);
  const plus = player({ plus: true });
  assert.equal((await plus.spray(place({ spray: 'spray_crown' }))).status, 200);
  isError(await plus.spray(place({ spray: 'spray_wolf' })), 403, /„Wilk” nie wchodzi w Hammer\+/);
  shop.grant({ mc: me.mc, name: 'Sprejer' }, 1000);
  shop.buy({ mc: me.mc, name: 'Sprejer' }, 'spray/spray_wolf');
  await later(ingame.SPRAY_GAP_MS + 100, async () => assert.equal((await me.spray(place({ spray: 'spray_wolf' }))).status, 200));

  // ten minutes, three at a time, all of one's own washed off
  await later(ingame.SPRAY_MS + 60_000, async () => assert.deepEqual(await sprays(at.cell), []));
  const here = cell();
  const crowd = player();
  for (let i = 0; i < 4; i += 1) await later((i + 1) * 4000, async () => assert.equal((await crowd.spray(place({ cell: here, x: i }))).status, 200));
  await later(20_000, async () => {
    assert.deepEqual((await sprays(here)).map((s) => s.x), [3, 2, 1], 'the newest first, the oldest of an account goes');
    assert.equal((await crowd.spray({ spray: null })).status, 200);
    assert.deepEqual(await sprays(here), []);
  });
});

test('graffiti: nonsense is refused, a wall holds so many, and nobody learns a place from the website', async (t) => {
  reset();
  t.after(ingame._reset);
  const me = player();
  isError(await me.spray(place({ spray: 'spray_nic' })), 400, /Nieznane graffiti/);
  for (const bad of [{ cell: 'mc.serwer.pl' }, { cell: 'A'.repeat(32) }, { x: -1 }, { z: 65 }, { y: 99999 }, { x: '5' }, { y: null }, { face: 'left' }, { turn: 4 }, { turn: 1.5 }]) {
    isError(await me.spray(place(bad)), 400, /nie da się zrobić graffiti/);
  }
  isError(await call('GET', `/api/launcher/sprays?cells=${Array.from({ length: ingame.MAX_CELLS + 1 }, cell).join(',')}`), 400, /Najwyżej 16/);
  isError(await call('GET', '/api/launcher/sprays?cells=spawn'), 400, /Nieprawidłowe miejsce/);
  isError(await call('GET', '/api/launcher/spray'), 405, /metoda/);
  const wall = cell();
  for (let i = 0; i < ingame.MAX_IN_CELL + 5; i += 1) assert.equal(typeof ingame.addSpray(account(), place({ cell: wall, x: i % 64 })), 'string');
  const all = await sprays(wall);
  assert.equal(all.length, ingame.MAX_IN_CELL);
  assert.equal(all[0].x, (ingame.MAX_IN_CELL + 4) % 64);
});

test('„Wejście z efektem”: only one the account may use, seen by the players around for a few seconds, once in a while', async (t) => {
  reset();
  t.after(ingame._reset);
  const plain = player();
  isError(await plain.enter({ entrance: 'entrance_lightning' }), 403, /„Piorun” jest w Hammer\+/);
  isError(await plain.enter({ entrance: 'entrance_boom' }), 400, /Nieznane wejście/);
  const me = player({ plus: true });
  shop.setSettings({ plus: { 'entrance/entrance_glitch': false } });
  t.after(() => shop.setSettings({ plus: { 'entrance/entrance_glitch': true } }));
  isError(await me.enter({ entrance: 'entrance_glitch' }), 403, /„Cyfrowy błąd” nie wchodzi w Hammer\+/);
  isError(await me.enter({ entrance: 'entrance_s1rebirth' }), 403, /„Odrodzenie” to nagroda sezonu/);
  assert.equal((await me.enter({ entrance: 'entrance_portal' })).status, 200);
  const { entrances } = await emotes(me.mc, plain.mc);
  assert.deepEqual(Object.keys(entrances), [me.mc]);
  assert.equal(entrances[me.mc].entrance, 'entrance_portal');
  assert.ok(entrances[me.mc].ago < 2000);
  isError(await me.enter({ entrance: 'entrance_portal' }), 429, /Zwolnij/);
  await later(ingame.ENTRANCE_MS + 500, async () => assert.equal((await emotes(me.mc)).entrances, undefined, 'over'));
  await later(ingame.ENTRANCE_GAP_MS + 500, async () => assert.equal((await me.enter({ entrance: 'entrance_confetti' })).status, 200));
});

test('a pet\'s tricks: free, „siad” holds until the player says otherwise, the others end by themselves', async (t) => {
  reset();
  t.after(ingame._reset);
  const me = player();
  isError(await me.trick({ trick: 'fly' }), 400, /Nieznana sztuczka/);
  assert.equal((await me.trick({ trick: 'spin' })).status, 200);
  assert.equal((await emotes(me.mc)).tricks[me.mc].trick, 'spin');
  isError(await me.trick({ trick: 'sit' }), 429, /Zwolnij/);
  await later(ingame.TRICK_MS + 500, async () => {
    assert.equal((await emotes(me.mc)).tricks, undefined);
    assert.equal((await me.trick({ trick: 'sit' })).status, 200);
  });
  await later(ingame.TRICK_MS + 60_000, async () => {
    assert.equal((await emotes(me.mc)).tricks[me.mc].trick, 'sit');
    assert.equal((await me.trick({ trick: null })).status, 200);
    assert.equal((await emotes(me.mc)).tricks, undefined);
  });
});

test('titles to earn: what the website knows about the account gives them, they are worn like bought ones and never sold', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') }); // („OG”: who signed in before 2027)
  reset();
  titles.forget();
  const me = player();
  require('../src/web/store').communityPart('players', () => ({}))[me.mc].first = Date.UTC(2026, 11, 20); // (the title OG: here before 2027, whatever day the test runs on)
  const done = () => titles.progress(me.mc).filter((x) => x.done).map((x) => x.id);
  assert.deepEqual(titles.EARNED.map((x) => x.id), codes.EARNED_TITLES);
  assert.deepEqual(done(), ['title_og'], 'signed in before 2027');
  const row = (id) => titles.progress(me.mc).find((x) => x.id === id);
  assert.deepEqual(row('title_veteran'), { id: 'title_veteran', name: 'Weteran', how: 'Zagraj 100 godzin z Hammer Launcherem', have: 0, need: 100, done: false });

  // 100 hours of play: the regular and the veteran
  const real = profiles.playtimeOf;
  t.after(() => {
    profiles.playtimeOf = real;
    titles.forget();
  });
  profiles.playtimeOf = (mc) => (mc === me.mc ? 6100 : 0);
  assert.deepEqual(done(), ['title_og'], 'worked out once a minute');
  titles.forget(me.mc);
  assert.deepEqual(done(), ['title_og', 'title_regular', 'title_veteran']);
  assert.deepEqual([row('title_veteran').have, row('title_nolife').have], [100, 101]);
  assert.deepEqual(codes.unlocked(me.mc).title, ['title_og', 'title_regular', 'title_veteran']);
  assert.ok(codes.EARNED_TITLES.every((id) => !shop.FOR_SALE.some((e) => e.id === id)));
  assert.throws(() => shop.buy({ mc: me.mc, name: 'Weteran' }, 'title/title_nolife'), /nie ma już w sklepie/);

  // an account first seen in 2027 is no „OG”
  const late = await later(Date.parse('2027-02-01') - Date.now(), async () => player());
  assert.equal(titles.progress(late.mc).find((x) => x.id === 'title_og').done, false);
});

test('„Hammer+” is the title of who has Hammer+: nobody can buy, win or be given it', () => {
  reset();
  const me = player();
  const plusset = require('../src/web/plusset');
  assert.ok(launcher.COSMETICS.title.includes('title_plus'));
  assert.ok(plusset.coversSlot('title', 'title_plus') && shop.plusUnlocked().title.includes('title_plus'), 'a running Hammer+ wears it');
  assert.ok(!codes.unlocked(me.mc).title.includes('title_plus') && !codes.UNLOCKS.title.includes('title_plus'));
  assert.throws(() => shop.buy({ mc: me.mc, name: 'Ktoś' }, 'title/title_plus'), /nie ma/);
  assert.ok(!shop.BUILT_IN.some((e) => e.id === 'title_plus'), 'not in the catalogue, so not in the deal, the prizes and the offers');
  assert.throws(() => codes.addItem({ code: 'PLUSTYTUL', name: 'Hammer+', type: 'cosmetic', slot: 'title', ref: 'title_plus' }, null), /Wybierz rzecz, którą kod ma dawać/);
  assert.throws(() => shop.setSettings({ plus: { 'title/title_plus': false } }), /Nie ma takiej rzeczy/);
  assert.match(plusset.refusal('title/title_plus', 'Hammer+', false), /tylko z włączonym Hammer\+/);
});

test('„CEO” is the title of one Minecraft account: nobody else can wear, buy, win or be given it', async () => {
  reset();
  const { OWNER } = titles;
  const me = player();
  // the owner's account has it without doing anything – and may wear it
  assert.ok(codes.unlocked(OWNER.mc).title.includes('title_ceo'));
  assert.equal(codes.cosmeticUntil(OWNER.mc, 'title', 'title_ceo'), 0, 'for good');
  assert.ok(launcher.COSMETICS.title.includes('title_ceo'));
  // everybody else: not even with Hammer+
  assert.ok(!codes.unlocked(me.mc).title.includes('title_ceo'));
  assert.equal(codes.cosmeticUntil(me.mc, 'title', 'title_ceo'), null);
  assert.ok(!titles.progress(me.mc).some((x) => x.id === 'title_ceo') && !titles.progress(OWNER.mc).some((x) => x.id === 'title_ceo'), 'it is no goal to reach');
  assert.throws(() => shop.buy({ mc: me.mc, name: 'Ktoś' }, 'title/title_ceo'), /nie ma/);
  assert.ok(!shop.BUILT_IN.some((e) => e.id === 'title_ceo'), 'not in the catalogue, so not in the deal, the prizes and the offers');
  assert.ok(!codes.UNLOCKS.title.includes('title_ceo'), 'a code cannot name it');
  assert.ok(!require('../src/web/plusset').coversSlot('title', 'title_ceo'));
  assert.throws(() => codes.addItem({ code: 'CEODLAMNIE', name: 'CEO', type: 'cosmetic', slot: 'title', ref: 'title_ceo' }, null), /Wybierz rzecz, którą kod ma dawać/);
});
