'use strict';

// GET /api/launcher/accounts?names= (src/web/launcher.js): on a server without Microsoft sign-in (offline mode) players
// get made-up ids, so Hammer Client asks which Hammer Launcher account a nickname belongs to – and then finds that
// player's cape, cosmetics, emotes and Tab badge under the real account. And an emote started counts as "playing on
// Hammer Client" for PUT presence, so the players around ask for it even when that player's own client never says so.
// Over real HTTP (a local server), so keep the real fetch the test setup replaces.
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const webStore = require('../src/web/store');
const sessions = require('../src/web/launcherSession');
const { createWebServer } = require('../src/web/server');

const account = () => {
  const id = crypto.randomBytes(16).toString('hex');
  return `${id.slice(0, 12)}4${id.slice(13)}`; // a real (version 4) Minecraft UUID nobody has used yet
};
const running = new Set();
const holders = new Map(); // accounts with Hammer+ → the nickname their code was written for

let site;
let base;
let ip = 0;
let from;

test.before(async () => {
  webStore.load();
  site = createWebServer({ featured: () => [], plus: { running: (mc) => running.has(mc) || holders.has(mc), holders: () => holders } });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => site?.close());

test.beforeEach(() => {
  from = `10.62.0.${++ip}`;
});

async function call(method, path, { session, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'x-forwarded-for': from, 'user-agent': 'HammerClient/2.7.2', ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed };
}
const accounts = (...names) => call('GET', `/api/launcher/accounts?names=${names.map(encodeURIComponent).join(',')}`);
const unique = (prefix) => `${prefix}${crypto.randomBytes(3).toString('hex')}`.slice(0, 16);

test('a nickname names its Hammer Launcher account, in any letter case, under the spelling asked for', async () => {
  const mc = account();
  const name = unique('Lampus');
  sessions.issue({ mc, name });
  const other = account();
  const friend = unique('Francuz');
  sessions.remember(other, friend);
  const res = await accounts(name.toLowerCase(), friend.toUpperCase(), unique('Nikt'));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { accounts: { [name.toLowerCase()]: mc, [friend.toUpperCase()]: other } });
});

test('names that cannot be nicknames, players not seen for 30 days and nobody are left out', async () => {
  const old = account();
  const name = unique('Dawno');
  sessions.remember(old, name, Date.now() - 31 * 86_400_000);
  const res = await accounts(name, '§aSklep', 'za-dlugi-nick-ponad-16', '');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { accounts: {} });
});

test('a name two accounts had goes to the one seen last', async () => {
  const name = unique('Nick');
  const before = account();
  const now = account();
  sessions.remember(before, name, Date.now() - 5 * 86_400_000);
  sessions.remember(now, name, Date.now() - 60_000);
  assert.deepEqual((await accounts(name)).body, { accounts: { [name]: now } });
});

test('at most 100 nicknames in one call, and only GET', async () => {
  const many = Array.from({ length: 101 }, (_, i) => `Gracz${i}`);
  const res = await accounts(...many);
  assert.equal(res.status, 400);
  assert.match(res.body.error, /100 nicków/);
  assert.equal((await call('POST', '/api/launcher/accounts', { body: {} })).status, 405);
});

test('an emote started says "playing on Hammer Client" (PUT presence) – a stopped one does not', async () => {
  const mc = account();
  const { session } = sessions.issue({ mc, name: unique('Emotka') });
  const presence = async () => (await call('PUT', '/api/launcher/presence', { body: { me: null, uuids: [mc] } })).body.players;
  assert.deepEqual(await presence(), {});
  // stopping nothing tells nobody anything
  assert.equal((await call('POST', '/api/launcher/emote', { session, body: { emote: null } })).status, 200);
  assert.deepEqual(await presence(), {});
  assert.equal((await call('POST', '/api/launcher/emote', { session, body: { emote: 'nod' } })).status, 200);
  assert.deepEqual(await presence(), { [mc]: 'h' });
});

test('one address speaks for at most 8 players – a player with their own launcher session counts past that (a shared mobile address)', async () => {
  const presence = async (me, uuids, session) =>
    (await call('PUT', '/api/launcher/presence', { session, body: { me, uuids } })).body.players;
  const crowd = Array.from({ length: 10 }, () => {
    const mc = account();
    return { mc, session: sessions.issue({ mc, name: unique('Tlum') }).session };
  });
  // without sessions (Hammer Client before 2.7.2): the first eight only
  for (const p of crowd) await presence(p.mc, []);
  const seen = await presence(null, crowd.map((p) => p.mc));
  assert.equal(Object.keys(seen).length, 8);
  // with their own sessions the other two count too – from the very same address
  for (const p of crowd.slice(8)) await presence(p.mc, [], p.session);
  assert.equal(Object.keys(await presence(null, crowd.map((p) => p.mc))).length, 10);
  // somebody else's session proves nothing: still the limit
  const stranger = account();
  await presence(stranger, [], crowd[0].session);
  assert.deepEqual(await presence(null, [stranger]), {});
});

test('the H+ badge follows the account: seen on any version, with other mods, without Hammer Client, with an old launcher', async () => {
  const ask = async (...uuids) => (await call('PUT', '/api/launcher/presence', { body: { me: null, uuids } })).body.players;
  const friend = account();
  const nick = unique('IceTea');
  assert.deepEqual(await ask(friend), {});
  holders.set(friend, nick);
  assert.deepEqual(await ask(friend), { [friend]: 'p' }, 'no game of theirs ever said anything');
  // on a server without Microsoft sign-in they are found by the nickname of their code – also when they never opened „Znajomi”
  assert.deepEqual((await accounts(nick.toLowerCase())).body, { accounts: { [nick.toLowerCase()]: friend } });
  // … by the newer name when they changed it, however long ago they were seen
  const renamed = unique('NowyNick');
  sessions.remember(friend, renamed, Date.now() - 200 * 86_400_000);
  assert.deepEqual((await accounts(renamed, nick)).body, { accounts: { [renamed]: friend } });
  // Hammer+ is over: no H+ any more
  holders.delete(friend);
  assert.deepEqual(await ask(friend), {});
});

test('a launcher that is open gives the H badge, also when the game itself says nothing', async () => {
  const mc = account();
  const { session } = sessions.issue({ mc, name: unique('Forge') });
  const badge = async () => (await call('PUT', '/api/launcher/presence', { body: { me: null, uuids: [mc] } })).body.players[mc];
  assert.equal(await badge(), undefined);
  await call('PUT', '/api/launcher/friends', { session, body: { me: { state: 'playing', version: '1.12.2', loader: 'forge' } } });
  assert.equal(await badge(), 'h');
  await call('PUT', '/api/launcher/friends', { session, body: { me: null } });
  assert.equal(await badge(), undefined);
});

test('„Pokazuj innym, że gram na Hammer Client” off: no badge at all, until the player switches it on again – only with their own session', async () => {
  const mc = account();
  const { session } = sessions.issue({ mc, name: unique('Cichy') });
  holders.set(mc, null);
  const badge = async () => (await call('PUT', '/api/launcher/presence', { body: { me: null, uuids: [mc] } })).body.players[mc];
  const other = sessions.issue({ mc: account(), name: unique('Obcy') }).session;
  await call('PUT', '/api/launcher/presence', { session: other, body: { me: null, hidden: true, uuids: [] } });
  await call('PUT', '/api/launcher/presence', { body: { me: null, hidden: true, uuids: [] } });
  assert.equal(await badge(), 'p', 'nobody else can hide it');
  await call('PUT', '/api/launcher/presence', { session, body: { me: null, hidden: true, uuids: [] } });
  assert.equal(await badge(), undefined);
  await call('PUT', '/api/launcher/presence', { body: { me: mc, uuids: [] } });
  assert.equal(await badge(), undefined, 'nor show it');
  await call('PUT', '/api/launcher/presence', { session, body: { me: mc, uuids: [] } });
  assert.equal(await badge(), 'p');
  holders.delete(mc);
});

test('what Hammer Client asks while playing has its own limits, not the general 120 a minute (many players behind one address)', async () => {
  const many = await Promise.all(Array.from({ length: 200 }, () => call('GET', `/api/launcher/capes?uuids=${account()}`)));
  assert.ok(many.every((r) => r.status === 200));
  const badges = await Promise.all(Array.from({ length: 200 }, () => call('PUT', '/api/launcher/presence', { body: { me: null, uuids: [] } })));
  assert.ok(badges.every((r) => r.status === 200));
  // the general limit is still there for everything else – and still untouched by the calls above
  assert.equal((await call('GET', '/api/launcher/health')).status, 200);
  const rest = await Promise.all(Array.from({ length: 125 }, () => call('GET', '/api/launcher/health')));
  assert.equal(rest.at(-1).status, 429);
  assert.equal((await accounts('Gracz')).status, 200, 'nicknames keep their own limit');
});
