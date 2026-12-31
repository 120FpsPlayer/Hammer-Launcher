'use strict';

/* „Od razu, najwyżej 1–2 minuty” (src/main/releasewatch.js): one word a minute, the chat's answer at once, no storm when the website is away. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createReleaseWatch, EVERY, SPREAD, REST_MAX } = require('../src/main/releasewatch');

function setup(answers = []) {
  let t = 1_000_000;
  const found = [];
  const waits = [];
  let due = null;
  let asked = 0;
  const watch = createReleaseWatch({
    ask: async () => {
      asked += 1;
      const a = answers.length > 1 ? answers.shift() : answers[0];
      if (a instanceof Error) throw a;
      return a ?? null;
    },
    current: '2.1.2',
    found: (v) => found.push(v),
    now: () => t,
    random: () => 1,
    timers: { setTimeout: (fn, ms) => (waits.push(ms), (due = fn), { unref() {} }), clearTimeout: () => (due = null) },
  });
  return {
    watch, found, waits,
    asked: () => asked,
    tick: (ms) => (t += ms),
    async round() {
      t += waits.at(-1);
      await due();
      await new Promise((r) => setImmediate(r));
    },
  };
}

test('a version published while the launcher is open is found within 75 seconds, once', async () => {
  const s = setup(['2.1.2', '2.1.3']);
  s.watch.start();
  assert.ok(s.waits[0] <= EVERY + SPREAD && EVERY + SPREAD <= 75_000);
  await s.round();
  assert.deepEqual(s.found, [], 'the same version is no news');
  await s.round();
  assert.deepEqual(s.found, ['2.1.3']);
  await s.round();
  assert.deepEqual(s.found, ['2.1.3'], 'told once …');
  for (let i = 0; i < 5; i += 1) await s.round();
  assert.deepEqual(s.found, ['2.1.3', '2.1.3'], '… and looked at again after a few minutes, in case the first look failed');
});

test('the chat says it first: at once, and the minute’s question is left out', async () => {
  const s = setup(['2.1.3']);
  s.watch.start();
  assert.equal(s.watch.heard('2.1.3'), true);
  assert.equal(s.watch.heard('2.1.3'), false);
  assert.equal(s.watch.heard('2.1.1'), false, 'an older one (a version taken back)');
  assert.equal(s.watch.heard(null), false);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.found, ['2.1.3']);
  s.tick(-EVERY); // (heard a moment before the round)
  await s.round();
  assert.equal(s.asked(), 0);
});

test('the website is away: asked ever more rarely, at least every quarter of an hour; back → every minute again', async () => {
  const s = setup([new Error('x'), new Error('x'), new Error('x'), new Error('x'), new Error('x'), new Error('x'), '2.1.2']);
  s.watch.start();
  for (let i = 0; i < 6; i += 1) await s.round();
  assert.equal(s.waits.at(-1), REST_MAX + SPREAD);
  await s.round();
  assert.equal(s.waits.at(-1), EVERY + SPREAD);
  s.watch.stop();
});
