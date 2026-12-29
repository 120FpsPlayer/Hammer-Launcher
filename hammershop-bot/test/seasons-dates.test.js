'use strict';

// When each season runs is the owner's (28 December: „żebym mógł dyktować, od i do którego battle pass jest czynny, i żebym mógł
// zmieniać nagrody młotkowe w nich”): own dates, what follows by itself from them, days without a season, and more młotki on
// a level somebody has already taken.
process.env.HS_TEST_PROFILE = 'launcher';
require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const webStore = require('../src/web/store');
const shop = require('../src/web/shop');
const seasons = require('../src/web/seasons');
const admin = require('../src/web/seasonsadmin');

const at = (text) => Date.parse(text);
const OLA = '8667ba71b85a4004af54457a9734eed7';
const KUBA = '6ab4317889fd490597f60f67d9d76fd9';
const DEC28 = at('2026-12-28T12:00:00+01:00');
const [JAN, FEB, MAR, APR, MAY] = ['2027-01-01T00:00:00+01:00', '2027-02-01T00:00:00+01:00', '2027-03-01T00:00:00+01:00', '2027-04-01T00:00:00+02:00', '2027-05-01T00:00:00+02:00'].map(at);
const span = (n) => [seasons.fromOf(n), seasons.untilOf(n)];
const set = (n, body, now) => seasons.save(n, body, { by: '1', now }).season;
function fresh() {
  webStore.load();
  const d = webStore.shop(true);
  delete d.seasons;
  d.wallets = {};
}
function player(n, mc, level, taken = {}) {
  const people = (webStore.shop(true).seasons.players[n] ??= {});
  people[mc] = { nick: 'Ola', x: level * 1000, s: 0, d: null, t: 0, b: [], y: 0, r: 0, m: 0, z: [], at: 0, p: false, f: [], g: [], ...taken };
}

test('nobody set a date: every season is its month', () => {
  fresh();
  assert.deepEqual([span(1), span(2), span(3)], [[JAN, FEB], [FEB, MAR], [MAR, APR]]);
  assert.deepEqual([seasons.stateAt(1, DEC28), seasons.stateAt(1, JAN), seasons.stateAt(1, FEB)], ['coming', 'running', 'past']);
  assert.equal(admin.monthName(1), 'styczeń 2027');
});

test('the end moved: the next season follows it – and is never shorter than two weeks', () => {
  fresh();
  const later = at('2027-02-14T18:00:00+01:00');
  set(1, { until: later }, DEC28);
  assert.deepEqual([span(1), span(2), span(3)], [[JAN, later], [later, MAR], [MAR, APR]], 'February starts when January’s ends');
  assert.equal(admin.monthName(1), '1 stycznia – 14 lutego 2027');
  // …to the end of February: the next one would have a day, so it runs to the end of March, and the one after it moves on
  const end = at('2027-02-27T00:00:00+01:00');
  set(1, { until: end }, DEC28);
  assert.deepEqual([span(2), span(3)], [[end, APR], [APR, MAY]]);
  // …earlier: there are days without a season
  const early = at('2027-01-20T12:00:00+01:00');
  set(1, { until: early }, DEC28);
  assert.deepEqual([span(1), span(2)], [[JAN, early], [FEB, MAR]]);
  // and back to the calendar
  set(1, { until: null }, DEC28);
  assert.deepEqual([span(1), span(2)], [[JAN, FEB], [FEB, MAR]]);
});

test('the start moved: at once when none runs, and the season before ends then', () => {
  fresh();
  set(1, { from: at('2026-12-28T09:00:00+01:00') }, DEC28);
  assert.equal(seasons.current(DEC28).n, 1, '„today” starts at once');
  assert.deepEqual(span(1), [at('2026-12-28T09:00:00+01:00'), FEB]);
  const soon = at('2027-01-20T00:00:00+01:00');
  set(2, { from: soon }, DEC28);
  assert.deepEqual([span(1)[1], span(2)], [soon, [soon, MAR]], 'nobody set January’s end: it ends when February starts');
});

test('what cannot be is refused with a sentence, and nothing changes', () => {
  fresh();
  const no = (n, body, pattern, now = DEC28) => {
    const before = JSON.stringify(webStore.shop().seasons?.list ?? {});
    assert.throws(() => set(n, body, now), pattern);
    assert.equal(JSON.stringify(webStore.shop().seasons?.list ?? {}), before);
  };
  no(1, { from: at('2026-12-20T00:00:00+01:00') }, /Start sezonu nie może być w przeszłości/);
  no(1, { until: at('2026-12-28T11:00:00+01:00') }, /Koniec sezonu musi być w przyszłości/);
  no(1, { until: 'jutro' }, /wybierz dzień i godzinę/);
  no(1, { until: at('2026-12-30T00:00:00+01:00') }, /kończyłby się, zanim się zacznie/);
  no(1, { until: at('2027-01-06T00:00:00+01:00') }, /Sezon 1 „Kuźnia Feniksa” trwałby 5 dni, a nawet przy 3 godzinach gry dziennie 30 poziomów wbija się w 9 dni/);
  no(1, { until: at('2028-06-01T00:00:00+02:00') }, /ponad rok/);
  set(1, { until: at('2027-02-10T00:00:00+01:00') }, DEC28);
  no(2, { from: at('2027-02-05T00:00:00+01:00') }, /Sezon 1 „Kuźnia Feniksa” trwa do 10 lutego 2027, 00:00 – ten może ruszyć najwcześniej wtedy/);
  set(2, { from: at('2027-02-12T00:00:00+01:00') }, DEC28);
  no(1, { until: at('2027-02-15T00:00:00+01:00') }, /Sezon 2 „Lodowe Serce” ma ustawiony start 12 lutego 2027, 00:00/);
  // the running one: only its end; a past one: nothing
  const now = at('2027-01-15T12:00:00+01:00');
  seasons.current(now);
  no(1, { from: at('2027-01-20T00:00:00+01:00') }, /już trwa od 1 stycznia 2027, 00:00 – można zmienić tylko jego koniec/, now);
  assert.equal(set(1, { from: JAN, until: at('2027-02-11T00:00:00+01:00') }, now).until, at('2027-02-11T00:00:00+01:00'));
  no(1, { until: at('2027-03-11T00:00:00+01:00') }, /już się skończył/, at('2027-02-11T00:00:01+01:00'));
});

test('days between two seasons: nothing runs, nothing counts, the launcher is told when the next one starts', () => {
  fresh();
  const end = at('2027-01-20T12:00:00+01:00');
  set(1, { until: end }, DEC28);
  seasons.tick({ now: JAN + 60_000 });
  player(1, OLA, 5);
  const gap = at('2027-01-25T12:00:00+01:00');
  assert.equal(seasons.current(gap), null);
  const lines = seasons.tick({ now: gap });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Skończył się \*\*Sezon 1 „Kuźnia Feniksa”\*\*.*rozdane same: 3 \(40 🔨\)/, 'closed at its own end, not with the month');
  const state = seasons.stateFor({ mc: OLA, name: 'Ola' }, { now: gap });
  assert.deepEqual([state.season, state.me, state.next, state.last.n, state.last.got.length], [null, null, { n: 2, name: 'Lodowe Serce', from: FEB }, 1, 3]);
  assert.equal(seasons.play({ mc: OLA, name: 'Ola' }, 5, { now: gap }), null);
  assert.equal(seasons.waitingFor(OLA, { now: gap }), null);
  assert.throws(() => seasons.claim({ mc: OLA }, { all: true }, { now: gap }), /Sezon 2 rusza 1 lutego 2027, 00:00 – teraz nie ma czego odbierać/);
  const page = admin.overview({ owner: true, now: gap });
  assert.deepEqual([page.running, page.coming[0].n, page.archive.map((s) => s.n)], [null, 2, [1]]);
  assert.match(admin.forAgent({ now: gap }), /^teraz żaden – Sezon 2 „Lodowe Serce” rusza 1 lutego 2027/);
  assert.match(seasons.refusal('wings/s1phoenix', gap), /który już się skończył/);
  // the end stands for good: nothing of the next one moves it any more
  assert.deepEqual([webStore.shop().seasons.list[1].until, seasons.tick({ now: gap + 60_000 })], [end, []]);
  assert.match(seasons.tick({ now: FEB })[0], /Wystartował \*\*Sezon 2 „Lodowe Serce”\*\* – 30 poziomów do 1 marca 2027/);
});

test('only dates or młotki of a month nobody made: it still makes itself, and the team is still reminded', () => {
  fresh();
  const s = set(4, { until: at('2027-04-20T00:00:00+02:00') }, DEC28);
  assert.deepEqual([s.auto, s.name, seasons.isReady(4)], [true, 'Sezon 4', false]);
  assert.ok(admin.overview({ owner: true, now: DEC28 }).months.some((m) => m.n === 4));
  assert.equal(set(4, { name: 'Wiosna' }, DEC28).until, at('2027-04-20T00:00:00+02:00'), 'made later, it keeps the dates');
  assert.equal(seasons.isReady(4), true);
  assert.equal(seasons.drop(4, DEC28), true);
  assert.deepEqual(span(4), [APR, MAY]);
});

test('młotki on a level somebody has: only more – who took them already gets the difference, once', () => {
  fresh();
  const now = at('2027-01-10T12:00:00+01:00');
  seasons.current(now);
  player(1, OLA, 6);
  player(1, KUBA, 6);
  seasons.claim({ mc: OLA, name: 'Ola' }, { level: 3, path: 'free' }, { now });
  assert.equal(shop.balanceOf(OLA), 20);
  const levels = (change) => { const l = seasons.season(1).levels.map(([free, plus]) => ({ free, plus })); change(l); return { levels: l }; };
  assert.throws(() => set(1, levels((l) => { l[2].free = { type: 'hammers', amount: 10 }; }), now), /Poziom 3 ktoś już wbił – młotków można tam tylko dodać \(jest 20\)/);
  assert.throws(() => set(1, levels((l) => { l[0].free = { type: 'hammers', amount: 10 }; }), now), /jego nagród nie można zmienić/);
  const { topped, season } = seasons.save(1, levels((l) => { l[2].free = { type: 'hammers', amount: 50 }; l[19].free = { type: 'hammers', amount: 5 }; }), { by: '1', now });
  assert.deepEqual([topped, season.levels[2][0][0].amount, season.levels[19][0][0].amount, shop.balanceOf(OLA), shop.balanceOf(KUBA)], [30, 50, 5, 50, 0]);
  seasons.claim({ mc: KUBA, name: 'Kuba' }, { level: 3, path: 'free' }, { now });
  assert.equal(shop.balanceOf(KUBA), 50);
  assert.equal(seasons.save(1, { name: 'Kuźnia' }, { by: '1', now }).topped, undefined);
  assert.equal(shop.balanceOf(OLA), 50);
});
