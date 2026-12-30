'use strict';

/* „Kto jest teraz online”: what the launcher says of itself every two minutes, and when it says nothing. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createHere, REST_MAX } = require('../src/main/herenow');

function world(over = {}) {
  const w = { calls: [], account: { id: 'ala' }, open: true, online: true, games: Object.assign(new EventEmitter(), { live: new Set(), isRunning: (id) => w.games.live.has(id) }), tick: null };
  w.here = createHere({
    call: async (method, path, body, { as }) => {
      assert.deepEqual([method, path], ['PUT', '/here']);
      w.calls.push([as, body]);
      if (!w.online) throw new Error('offline');
    },
    account: () => w.account,
    accountOf: (id) => (id === 'gra2' ? 'bartek' : null),
    instance: (id) => ({ mcVersion: '1.21.4', client: id === 'gra' }),
    games: w.games,
    open: () => w.open,
    timers: { setInterval: (fn) => ((w.tick = fn), { unref() {} }), clearInterval: () => (w.tick = null) },
    ...over,
  });
  w.state = async (instanceId, state, more = {}) => {
    if (state === 'running') w.games.live.add(instanceId);
    else w.games.live.delete(instanceId);
    w.games.emit('state', { instanceId, state, ...more });
    await w.here.beat();
  };
  w.last = () => w.calls.at(-1);
  return w;
}

test('the window open, a game, back again – and never more than the state, the version and whether Hammer Client is there', async () => {
  const w = world();
  w.here.start();
  await w.here.beat();
  assert.deepEqual(w.last(), ['ala', { state: 'launcher' }]);
  await w.state('gra', 'running');
  assert.deepEqual(w.last(), ['ala', { state: 'game', client: true, version: '1.21.4' }]);
  await w.state('gra', 'exited');
  assert.deepEqual(w.last(), ['ala', { state: 'launcher' }]);
  await w.state('test', 'running', { benchmark: true });
  assert.deepEqual(w.last(), ['ala', { state: 'launcher' }], 'an FPS test is no game');
});

test('the tray says nothing; another account takes the first one back', async () => {
  const w = world();
  await w.here.beat();
  assert.equal(w.calls.length, 0, 'not started: not a word');
  w.here.start();
  await w.here.beat();
  w.account = { id: 'celina' };
  await w.here.beat();
  assert.deepEqual(w.calls.slice(-2), [['ala', { state: 'gone' }], ['celina', { state: 'launcher' }]]);
  await w.state('gra2', 'running'); // started with another account than the one picked now
  assert.deepEqual(w.calls.slice(-1), [['bartek', { state: 'game', client: false, version: '1.21.4' }]]);
  await w.state('gra2', 'exited');
  w.open = false;
  await w.here.beat();
  assert.deepEqual(w.last(), ['celina', { state: 'gone' }]);
  const n = w.calls.length;
  await w.here.beat();
  assert.equal(w.calls.length, n, 'closed to the tray: not a word');
  w.account = null;
  w.open = true;
  await w.here.beat();
  assert.equal(w.calls.length, n, 'nobody signed in');
});

test('offline, or a website that does not know it: fewer and fewer tries, and at once again when it answers', async () => {
  const w = world();
  w.online = false;
  w.here.start();
  await w.here.beat();
  w.calls.length = 0;
  for (let i = 0; i < 100; i += 1) {
    w.tick();
    await new Promise((r) => setImmediate(r));
  }
  assert.ok(w.calls.length <= Math.ceil(100 / REST_MAX) + 4, `${w.calls.length} tries in 100 beats`);
  w.online = true;
  w.calls.length = 0;
  for (let i = 0; i <= REST_MAX; i += 1) {
    w.tick();
    await new Promise((r) => setImmediate(r));
  }
  assert.ok(w.calls.length >= 1);
  w.calls.length = 0;
  for (let i = 0; i < 5; i += 1) {
    w.tick();
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(w.calls.length, 5);
});
