'use strict';

// Emotki dla ekipy – POST /api/launcher/duo { crew }: one Hammer Client player calls everybody around, all who join play the
// same emote from the same moment (src/web/launcher.js). Over real HTTP, so keep the real fetch the test setup replaces.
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
const sessions = require('../src/web/launcherSession');
const { createWebServer } = require('../src/web/server');

/** A Minecraft account nobody has used yet – a real (version 4) one, as Hammer Launcher accounts are. */
const account = () => {
  const hex = crypto.randomBytes(16).toString('hex');
  return `${hex.slice(0, 12)}4${hex.slice(13)}`;
};
const dashed = (mc) => `${mc.slice(0, 8)}-${mc.slice(8, 12)}-${mc.slice(12, 16)}-${mc.slice(16, 20)}-${mc.slice(20)}`;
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
    headers: { 'x-forwarded-for': from, 'user-agent': 'HammerClient/2.9.0', ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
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
/** A player with the community session; plus: Hammer+ runs; playing: announced as playing on Hammer Client. */
async function player({ plus = false, playing = true } = {}) {
  const mc = account();
  if (plus) running.add(mc);
  const { session } = sessions.issue({ mc, name: `Ekipa${++n}` });
  const me = {
    mc,
    session,
    announce: () => call('PUT', '/api/launcher/presence', { session, body: { me: mc, uuids: [] } }),
    emote: (emote) => call('POST', '/api/launcher/emote', { session, body: { emote } }),
    invite: (emote, to) => call('POST', '/api/launcher/duo', { session, body: { invite: emote, ...(to !== undefined && { to }) } }),
    accept: (who) => call('POST', '/api/launcher/duo', { session, body: { accept: who } }),
    crew: (emote, to) => call('POST', '/api/launcher/duo', { session, body: { crew: emote, ...(to !== undefined && { to }) } }),
    /** What this player's Hammer Client learns from its poll about the others (it sends its own session along). */
    poll: (...who) => call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`, { session }),
  };
  if (playing) assert.equal((await me.announce()).status, 200);
  return me;
}
const emotes = async (...who) => call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`);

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

const { CREW_WAIT_MS, DUO_LEAD_MS } = launcher;

test('the lists: one free emote for a crew, four of Hammer+ and the Sklep', () => {
  assert.deepEqual(launcher.CREW_EMOTES, ['teamhands', 'teamwave', 'teamdance', 'teamband', 'teamcamp']);
  assert.deepEqual(launcher.FREE_CREW_EMOTES, ['teamhands']);
  for (const id of codes.CREW_EMOTES) assert.ok(codes.UNLOCK_EMOTES.includes(id) && codes.NAMES.emote[id]);
  assert.deepEqual(shop.catalogue({ mc: account(), name: 'X' }).filter((e) => e.crew).map((e) => e.id), ['teamwave', 'teamdance', 'teamband', 'teamcamp']);
});

test('everybody asked joins: it starts for all of them at once, a moment later', async () => {
  reset();
  const [a, b, c, passer] = [await player(), await player(), await player(), await player()];
  const called = await a.crew('teamhands', [b.mc, dashed(c.mc)]);
  assert.equal(called.status, 200);
  assert.deepEqual([called.body.crew.joined, called.body.crew.asked, called.body.crew.emote, called.body.crew.from], [1, 3, 'teamhands', a.mc]);
  assert.ok(called.body.crew.in > CREW_WAIT_MS - 1000 && called.body.crew.in <= CREW_WAIT_MS);
  const seen = (await b.poll(a.mc)).body;
  assert.equal(seen.invite.from, a.mc);
  assert.equal(seen.invite.emote, 'teamhands');
  assert.ok(seen.invite.left <= CREW_WAIT_MS - DUO_LEAD_MS);
  assert.equal(seen.crew, undefined, 'not in it yet');
  assert.equal((await emotes(b.mc)).body.invite, undefined, 'nobody else learns of the invite');
  const joined = await b.accept(a.mc);
  assert.deepEqual([joined.status, joined.body.crew.joined], [200, 2]);
  assert.equal((await a.poll(a.mc)).body.crew.joined, 2, 'who called sees them come');
  assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {}, 'nothing plays yet');
  assert.equal((await c.accept(a.mc)).status, 200);
  // the last one: starts DUO_LEAD_MS from now, told to everybody around
  const now = (await passer.poll(a.mc, b.mc, c.mc)).body.emotes;
  for (const [i, p] of [a, b, c].entries()) {
    assert.deepEqual({ ...now[p.mc], ago: 0 }, { emote: 'teamhands', ago: 0, crew: [a.mc, b.mc, c.mc], role: i });
    assert.ok(now[p.mc].ago < 0 && now[p.mc].ago >= -DUO_LEAD_MS);
  }
  assert.equal((await b.poll(a.mc)).body.crew, undefined, 'the gathering is over');
  // one walks off: the others go on
  assert.equal((await b.emote(null)).status, 200);
  const rest = (await emotes(a.mc, b.mc, c.mc)).body.emotes;
  assert.deepEqual(Object.keys(rest).sort(), [a.mc, c.mc].sort());
});

test('not everybody comes: it starts with whoever joined when the time is up; alone nothing plays', async () => {
  reset();
  const [a, b, c] = [await player(), await player(), await player()];
  await a.crew('teamhands', [b.mc, c.mc]);
  await b.accept(a.mc);
  await later(CREW_WAIT_MS - DUO_LEAD_MS - 300, async () => assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {}));
  await later(CREW_WAIT_MS + 200, async () => {
    const e = (await emotes(a.mc, b.mc, c.mc)).body.emotes;
    assert.deepEqual([e[a.mc].crew, e[b.mc].role, e[c.mc]], [[a.mc, b.mc], 1, undefined]);
    isError(await c.accept(a.mc), 410, /wygasło/);
  });
  const [d, f] = [await player(), await player()];
  await d.crew('teamhands', [f.mc]);
  await later(CREW_WAIT_MS + 200, async () => assert.deepEqual((await emotes(d.mc, f.mc)).body.emotes, {}));
});

test('called off, left, refused – and only who calls must own it', async () => {
  reset();
  const [a, b, c, off] = [await player(), await player(), await player(), await player({ playing: false })];
  isError(await a.crew('teamdance', [b.mc]), 403, /„Taniec ekipy” jest w Hammer\+/);
  isError(await a.crew('hug', [b.mc]), 400, /Nieznana emotka dla ekipy/);
  isError(await a.crew('teamhands', []), 400, /to/);
  isError(await a.crew('teamhands', [off.mc]), 404, /Nikt obok/);
  running.add(a.mc);
  assert.equal((await a.crew('teamdance', [b.mc, c.mc, off.mc])).body.crew.asked, 3, 'only who plays on Hammer Client is asked');
  isError(await a.crew('teamhands', [b.mc]), 429, /./);
  await b.accept(a.mc);
  await b.crew(null);
  assert.equal((await a.poll(a.mc)).body.crew.joined, 1, 'b left again');
  await a.crew(null);
  assert.equal((await c.poll(a.mc)).body.invite, undefined, 'called off: the invite is gone');
  isError(await c.accept(a.mc), 410, /wygasło/);
  // five at most
  reset();
  const [host, ...many] = await Promise.all(Array.from({ length: 8 }, () => player()));
  assert.equal((await host.crew('teamhands', many.map((p) => p.mc))).body.crew.asked, 5);
});
