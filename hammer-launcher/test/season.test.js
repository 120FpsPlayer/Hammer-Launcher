'use strict';

/* „Sezon” (src/main/season.js) against a stand-in of the website's API (hammershop-bot/src/web/seasons.js): what comes is
   checked field by field, play is said every five minutes while a real game runs, and taking a reward tells the rest. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createSeason, cleanState, REPORT_MS } = require('../src/main/season');

const FROM = Date.UTC(2026, 11, 31, 23);
const levels = Array.from({ length: 30 }, (_, i) => ({ level: i + 1, free: i % 3 ? null : { type: 'hammers', amount: 20 }, plus: i === 29 ? { type: 'thing', key: 'wings/s1phoenix', kind: 'wings', id: 's1phoenix', name: 'Skrzydła Feniksa' } : { type: 'hammers', amount: 30 } }));
const SEASON = { n: 1, name: 'Kuźnia Feniksa', line: 'Piec znowu płonie.', theme: 'phoenix', colors: ['#ffb347', '#ff4d1f'], from: FROM, until: FROM + 31 * 864e5, minutesPerLevel: 30, maxPerDay: 3, levels };
const ME = { level: 4, minutes: 12, today: 1, todayMinutes: 42, todayMax: 90, plus: false, claimed: { free: [1], plus: [] }, waiting: 1, locked: 4 };

/** A launcher with one account, a clock and timers of its own, and a website that answers from `site`. */
function make({ site = {}, account = { id: 'a1' } } = {}) {
  const t = { now: FROM + 5 * 864e5, timers: [], calls: [], events: [], got: [] };
  const who = { account };
  const games = Object.assign(new EventEmitter(), { live: new Set(), isRunning: (id) => games.live.has(id) });
  const call = async (method, path, body) => {
    t.calls.push([method, path, body]);
    if (site.fail) throw Object.assign(new Error('offline'), { offline: true });
    if (path === '/season') return { now: t.now + 3000, season: SEASON, next: { n: 2, name: 'Lodowe Serce', from: SEASON.until }, me: { ...ME } };
    if (path === '/season/play') return { me: { ...ME, ...site.me } };
    return { got: site.got ?? [levels[3].free], me: { ...ME, claimed: { free: [1, 4], plus: [] }, waiting: 0 }, hammers: 1670 };
  };
  const season = createSeason({ call, account: () => who.account, games, emit: (channel, payload) => t.events.push([channel, payload]), onGot: async (got) => t.got.push(got), pictureOf: async () => Buffer.from('png'), now: () => t.now, timers: { setTimeout: (fn, ms) => (t.timers.push([fn, ms]), t.timers.length), clearTimeout: () => t.timers.pop() } });
  /** The clock goes on and the next beat comes. */
  const beat = async (ms) => {
    t.now += ms;
    const [fn] = t.timers.pop();
    await fn();
  };
  return { t, season, games, who, beat, plays: () => t.calls.filter((c) => c[1] === '/season/play').map((c) => c[2].minutes) };
}

test('the answer is checked: thirty levels, the rewards by kind, what is broken is left out', () => {
  const st = cleanState({ now: 5, season: { ...SEASON, theme: 'x', colors: ['red', '#ffffff'], levels: [{ level: 2, free: { type: 'thing', key: '../x' }, plus: { type: 'item', key: 'item/0123456789', name: '  Peleryna\u0007 X ', picture: '/api/launcher/items/0123456789abcdef.png' } }, { level: 99 }] }, next: { n: 2, name: 'Lodowe Serce', from: 9 }, me: { ...ME, claimed: { free: [1, 1, 40, 'x'], plus: null } } });
  assert.equal(st.season.levels.length, 30);
  assert.deepEqual(st.season.levels[1], { level: 2, free: null, plus: { type: 'item', key: 'item/0123456789', kind: 'item', id: '0123456789', name: 'Peleryna X', picture: '/api/launcher/items/0123456789abcdef.png' } });
  assert.deepEqual([st.season.theme, st.season.colors, st.season.levels[0].plus], ['plain', ['#ffb45e', '#ff6a2b'], null]);
  assert.deepEqual(st.me.claimed, { free: [1], plus: [] });
  assert.equal(cleanState({ error: 'x' }), null, 'a website from before the seasons');
  assert.deepEqual(cleanState({ now: 1, season: null, next: { n: 1, name: 'Kuźnia Feniksa', from: FROM }, me: null }), { now: 1, season: null, next: { n: 1, name: 'Kuźnia Feniksa', from: FROM }, me: null, last: null });
});

test('refresh keeps the answer per account, with the website\'s clock; no account – no question', async () => {
  const { t, season, who } = make();
  assert.equal(season.state(), null);
  const st = await season.refresh();
  assert.equal(st.skew, 3000);
  assert.equal(season.state().season.levels[29].plus.key, 'wings/s1phoenix');
  assert.deepEqual(t.events.map((e) => e[0]), ['season:update']);
  who.account = { id: 'b2' };
  assert.equal(season.state(), null, 'the other account was not asked about yet');
  who.account = null;
  await assert.rejects(season.refresh(), /Zaloguj się/);
});

test('a running game: „played” every five minutes and once more at its end; an FPS test and another account say nothing', async () => {
  const { t, season, games, who, beat, plays } = make({ site: {} });
  await season.refresh();
  games.live.add('i1');
  games.emit('state', { instanceId: 'i1', state: 'starting' });
  games.emit('state', { instanceId: 'i1', state: 'running' });
  assert.deepEqual(t.timers.map((x) => x[1]), [REPORT_MS], 'one clock for the game');
  await beat(REPORT_MS);
  await beat(REPORT_MS);
  assert.deepEqual(plays(), [5, 5]);
  // the player switched to another account meanwhile: this play is not that one's
  who.account = { id: 'b2' };
  await beat(REPORT_MS);
  assert.equal(plays().length, 2);
  who.account = { id: 'a1' };
  t.now += 90_000;
  games.live.delete('i1');
  games.emit('state', { instanceId: 'i1', state: 'exited' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(plays().slice(2), [6.5], 'everything since the last time it was said');
  games.emit('state', { instanceId: 'i2', state: 'running', benchmark: true });
  assert.equal(t.timers.length, 0, 'an FPS test is no play');
});

test('a silent website: asked again after a minute with all the time gone by, then left alone; a game whose end was missed stops', async () => {
  const site = { fail: true };
  const { t, games, beat, plays } = make({ site });
  games.live.add('i1');
  games.emit('state', { instanceId: 'i1', state: 'running' });
  await beat(REPORT_MS);
  assert.equal(t.timers[0][1], 60_000);
  await beat(60_000);
  assert.deepEqual(plays(), [5, 6]);
  await beat(60_000);
  await beat(60_000);
  assert.equal(t.timers[0][1], 20 * 60_000);
  site.fail = false;
  games.live.clear();
  await beat(20 * 60_000);
  assert.equal(t.timers.length, 0, 'the game is not there any more');
  assert.equal(plays().length, 4);
});

test('a level reached while playing is told; taking a reward goes to the wardrobe, the wallet and the game', async () => {
  const { t, season, games, beat } = make({ site: { me: { level: 5, minutes: 0, waiting: 2 } } });
  await season.refresh();
  games.live.add('i1');
  games.emit('state', { instanceId: 'i1', state: 'running' });
  await beat(REPORT_MS);
  assert.deepEqual(t.events.find((e) => e[0] === 'season:level')[1], { level: 5, waiting: 2, locked: 4, name: 'Kuźnia Feniksa', n: 1 });
  const res = await season.claim({ level: 4, path: 'free' });
  assert.deepEqual(t.calls.at(-1), ['POST', '/season/claim', { level: 4, path: 'free' }]);
  assert.deepEqual([res.got, res.hammers, res.state.me.claimed.free, t.got.length], [[{ type: 'hammers', amount: 20 }], 1670, [1, 4], 1]);
  await season.claim({ all: true });
  assert.deepEqual(t.calls.at(-1)[2], { all: true });
  await assert.rejects(season.claim({ level: 31, path: 'free' }), /Nie ma takiej nagrody/);
  await assert.rejects(season.claim({ level: 3, path: 'x' }), /Nie ma takiej nagrody/);
});
