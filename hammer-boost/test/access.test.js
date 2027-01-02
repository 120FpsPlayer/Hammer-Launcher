'use strict';

/** Who may use the app: the free days, codes, buying, no internet, a clock turned back, and what stays open without access. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAccess, clean, PLANS, DAY, OFFLINE_DAYS } = require('../src/main/access');
const { createApp, OPEN_ALWAYS } = require('../src/main/app');

const T0 = Date.UTC(2027, 0, 1, 12);
/** A stand-in for the website: answers with `state`, remembers what it was asked; mode: 'ok' | 'down' | 'old' (it does not know the app yet) */
function website() {
  const w = { mode: 'ok', calls: [], trialAt: null, until: null, kind: null, code: null, sub: null, now: T0, refuse: null, paid: false };
  w.answer = () => {
    const paid = w.until === 0 || (w.until ?? 0) > w.now;
    const trial = w.trialAt ? w.trialAt + 3 * DAY : null;
    const state = paid ? 'active' : trial > w.now ? 'trial' : trial || w.until ? 'over' : 'new';
    return { now: w.now, state, until: paid ? w.until : trial ?? w.until, kind: w.kind, code: w.code, trial: { days: 3, used: Boolean(w.trialAt), until: trial }, sub: w.sub, plans: PLANS, ready: true };
  };
  w.fetch = async (url, o = {}) => {
    const route = new URL(url).pathname.split('/').pop();
    const body = o.body ? JSON.parse(o.body) : null;
    w.calls.push({ route, body, headers: o.headers, check: url.includes('check=1') });
    if (w.mode === 'down') throw new Error('ENOTFOUND');
    if (w.mode === 'old') return new Response('<!doctype html>nie ma', { status: 404 });
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
    if (w.refuse) return json({ error: w.refuse }, 409);
    if (route === 'trial') w.trialAt ??= body.startedAt ?? w.now;
    if (route === 'code') {
      if (body.code !== 'HB-GOOD-GOOD-GOOD') return json({ error: 'Nie ma takiego kodu.' }, 404);
      Object.assign(w, { until: w.now + 31 * DAY, kind: 'gift', code: body.code });
    }
    if (route === 'checkout') return json({ url: w.link ?? 'https://checkout.stripe.com/c/pay/cs_1', order: 'HS-1' });
    if (route === 'access' && url.includes('check=1') && w.paid) Object.assign(w, { until: w.now + 31 * DAY, kind: 'month', code: 'HB-PAID-PAID-PAID' });
    return json(w.answer());
  };
  return w;
}
function made(w, extra = {}) {
  const dir = extra.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'hb-access-'));
  const opened = [];
  const heard = [];
  const clock = { now: T0 };
  const a = createAccess({ dir, fetch: w.fetch, readId: async () => extra.id ?? 'ABCD-1234', openUrl: async (u) => opened.push(u), onChange: (v) => heard.push(v), now: () => clock.now, pollEvery: 15, ...extra.opts });
  return { a, dir, opened, heard, clock };
}

test('a new computer: nothing until somebody chooses; the free days begin with one click and end by themselves', async () => {
  const w = website();
  const { a, clock } = made(w);
  await a.start();
  assert.equal(a.allowed(), false);
  assert.equal((await a.view()).state, 'new');
  assert.match(w.calls[0].headers['x-boost-device'], /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(w.calls).includes('ABCD-1234'), 'Windows\' own id never leaves the computer');
  const v = await a.trial();
  assert.deepEqual([v.ok, v.state, v.left], [true, 'trial', 3 * DAY]);
  clock.now += 3 * DAY + 1;
  assert.equal(a.allowed(), false);
  assert.equal((await a.view()).state, 'over');
  a.stop();
});

test('the website is not there, or does not know the app yet: the free days begin here and are told later', async () => {
  for (const mode of ['down', 'old']) {
    const w = website();
    w.mode = mode;
    const { a, dir, clock } = made(w);
    await a.start();
    const v = await a.trial();
    assert.deepEqual([v.state, v.there], ['trial', false]);
    await assert.rejects(a.enter('HB-GOOD-GOOD-GOOD'), /hammerclient\.com/);
    await assert.rejects(a.buy({ plan: 'month', consent: true }), /hammerclient\.com/);
    a.stop();
    // the next start, a day later, with the website
    w.mode = 'ok';
    w.now = clock.now = T0 + DAY;
    const next = made(w, { dir });
    next.clock.now = clock.now;
    await next.a.start();
    assert.equal(w.trialAt, T0, 'counted from the day they really began');
    assert.equal((await next.a.view()).left, 2 * DAY);
    next.a.stop();
  }
});

test('free days used already: a second try, a deleted folder and a clock turned back give nothing', async () => {
  const w = website();
  w.trialAt = T0 - 10 * DAY;
  const { a, clock } = made(w);
  await a.start();
  assert.equal((await a.view()).state, 'over');
  assert.equal((await a.trial()).state, 'over');
  w.mode = 'down';
  await assert.rejects(a.trial());
  clock.now = T0 - 9 * DAY;
  assert.equal(a.allowed(), false, 'the clock back in the free days');
  a.stop();
});

test('a code opens the app; without the internet it goes on for two weeks, then asks', async () => {
  const w = website();
  const { a, clock, dir } = made(w);
  await a.start();
  await assert.rejects(a.enter('  '), /Wpisz kod/);
  await assert.rejects(a.enter('HB-ZLYK-ZLYK-ZLYK'), /Nie ma takiego kodu/);
  assert.equal((await a.enter('HB-GOOD-GOOD-GOOD')).code, 'HB-GOOD-GOOD-GOOD');
  a.stop();
  w.mode = 'down';
  const next = made(w, { dir });
  next.clock.now = clock.now + (OFFLINE_DAYS - 1) * DAY;
  await next.a.start();
  assert.equal(next.a.allowed(), true);
  next.clock.now += 2 * DAY;
  assert.equal((await next.a.view()).state, 'ask');
  w.mode = 'ok';
  w.now = next.clock.now;
  assert.equal((await next.a.refresh()).state, 'active');
  next.a.stop();
  // the file on another computer is worth nothing
  const other = made(w, { dir, id: 'INNY-KOMPUTER' });
  w.mode = 'down';
  await other.a.start();
  assert.equal((await other.a.view()).state, 'new');
  other.a.stop();
});

test('buying: Stripe\'s page in the browser, then the app opens by itself; only Stripe\'s address is opened', async () => {
  const w = website();
  const { a, opened, heard } = made(w);
  await a.start();
  await assert.rejects(a.buy({ plan: 'zawsze', consent: true }), /Wybierz/);
  const v = await a.buy({ plan: 'month', consent: true });
  assert.deepEqual(v.waiting, { plan: 'month' });
  assert.deepEqual(opened, ['https://checkout.stripe.com/c/pay/cs_1']);
  assert.equal(w.calls.at(-1).body.consent, true);
  await a.again();
  assert.equal(opened.length, 2);
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(w.calls.filter((c) => c.check).length >= 2, 'it asks whether it was paid');
  w.paid = true;
  await new Promise((r) => setTimeout(r, 80));
  const last = heard.at(-1);
  assert.deepEqual([last.ok, last.waiting, last.code], [true, null, 'HB-PAID-PAID-PAID']);
  const n = w.calls.length;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(w.calls.length, n, 'and stops asking');
  w.link = 'https://zly.example/pay';
  await assert.rejects(a.buy({ plan: 'year', consent: true }), /strony płatności/);
  w.refuse = 'Masz już subskrypcję – odnawia się sama co miesiąc.';
  await assert.rejects(a.buy({ plan: 'sub', consent: true }), /Masz już subskrypcję/);
  a.stop();
});

test('an answer in the wrong shape is no answer', () => {
  for (const bad of [null, 'ok', {}, { state: 'król' }, []]) assert.equal(clean(bad), null);
  const a = clean({ state: 'active', until: '9', plans: [{ id: 'x', text: '1' }, { id: 'month', text: '5,00 zł' }], code: { a: 1 }, trial: null });
  assert.deepEqual([a.until, a.plans.length, a.code, a.trial.days], [null, 1, null, 3]);
});

test('without access the app changes nothing – but takes everything back', async () => {
  let ok = false;
  const seen = [];
  const fakes = { run: async () => ({ code: 0, out: '' }), ps: async () => null, reg: { get: async () => null, key: async () => new Map(), set: async () => seen.push('set'), restore: async () => {} }, elevate: async () => (seen.push('elevate'), []) };
  const app = createApp({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'hb-app-')), tool: null, parts: { ...fakes, access: { allowed: () => ok, view: async () => ({ ok }), start: async () => {}, stop() {}, refresh: async () => ({ ok }) } } });
  for (const name of Object.keys(app.api).filter((n) => !OPEN_ALWAYS.has(n))) await assert.rejects(async () => app.api[name]({ ids: ['gamemode'], id: 'x', list: [], target: {}, what: 'hz' }), /dostęp się skończył/, name);
  assert.deepEqual(seen, []);
  assert.deepEqual((await app.api.revert({ ids: null })).failed, []);
  assert.equal((await app.api.start()).access.ok, false);
  ok = true;
  assert.deepEqual(app.api.closeApps({ list: ['x.exe'] }).closeApps, ['x.exe']);
});

test('the games of the last time can be started at once, before anything is looked at or switched on', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-games-'));
  const [here, gone] = ['jest', 'usunieta'].map((n) => path.join(dir, n));
  [here, gone].forEach((d) => fs.mkdirSync(d));
  const g = (id, d) => ({ id, name: id, dir: d, exe: null, exes: [`${id}.exe`], from: 'steam', start: { url: `steam://rungameid/${id.length}` }, art: null, known: false });
  const opened = [];
  const said = [];
  const app = (finder) => createApp({ dir, tool: null, open: async (u) => opened.push(u), emit: (n, v) => said.push([n, v]), parts: { run: async () => ({ code: 0, out: '' }), ps: async () => null, reg: { get: async () => null, key: async () => new Map() }, elevate: async () => [], finder, access: { allowed: () => true, view: async () => ({ ok: true }), start: async () => {}, stop() {}, refresh: async () => ({ ok: true }) } } });
  const first = app({ find: async () => [g('woz', here), g('gra', gone)] });
  await first.api.games();
  await first.api.games();
  assert.deepEqual(said.filter(([n]) => n === 'games').map(([, v]) => v.map((x) => x.id)), [['woz', 'gra']], 'told once, not at every round');
  fs.rmdirSync(gone);
  const next = app({ find: () => new Promise(() => {}) });
  assert.deepEqual((await next.api.start()).games.map((x) => [x.id, x.canStart]), [['woz', true]]);
  await next.api.play({ id: 'woz' });
  assert.deepEqual(opened, ['steam://rungameid/3']);
});
