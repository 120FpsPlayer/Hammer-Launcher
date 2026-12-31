'use strict';

// The 💎 Hammer+ role on our Discord follows the code in the launcher: the shop is told which code is here and which
// Discord account the Discord app on this computer is signed in to – and that the code was removed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServices } = require('../src/main/services');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const BASE = 'https://hammerclient.com/api/launcher';
const NOW = 1_800_000_000_000; // ms
const DAY = 86_400;
const wait = () => new Promise((r) => setTimeout(r, 20));

function setup({ discord = { id: '300000000000000042', name: 'Kowal' }, role = 'added' } = {}) {
  const keys = plusKeys();
  const calls = [];
  const events = [];
  let clock = NOW;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchFn = async (url, init = {}) => {
    const route = String(url).slice(BASE.length);
    calls.push({ method: init.method, route, code: init.headers?.authorization?.replace(/^Bearer /, '') ?? null, body: init.body ? JSON.parse(init.body) : null });
    if (route === '/plus/holder') return json({ role: typeof role === 'function' ? role() : role, until: 0 });
    if (route === '/plus' && init.method === 'DELETE') return json({ removed: true });
    if (route === '/plus') return json({ code: null, until: null });
    return json({ error: 'nie ma' }, 404);
  };
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [GRACZ] },
    fetchFn,
    presence: { set: async () => true, clear: async () => {}, whoami: async () => (typeof discord === 'function' ? discord() : discord) },
    emit: (channel, payload) => events.push({ channel, payload }),
    now: () => clock,
  });
  return { s, keys, calls, events, tick: (ms) => (clock += ms) };
}

test('a pasted code is reported with the Discord account of this computer – the page hears the answer', async () => {
  const { s, keys, calls, events } = setup();
  const code = keys.code({ mc: GRACZ.id, exp: NOW / 1000 + 30 * DAY });
  s.plus.activate(code);
  await wait();
  assert.deepEqual(calls.filter((c) => c.route === '/plus/holder'), [{ method: 'PUT', route: '/plus/holder', code, body: { discord: '300000000000000042' } }]);
  assert.deepEqual(s.plus.role(), { role: 'added', name: 'Kowal', at: NOW });
  assert.deepEqual(events.filter((e) => e.channel === 'plus:role').at(-1).payload, { role: 'added', name: 'Kowal', at: NOW });
  // At start and every few hours (refreshPlus) it is said again – also after a renewal.
  await s.plus.renew();
  assert.equal(calls.filter((c) => c.route === '/plus/holder').length, 2);
});

test('removed from the launcher → the shop hears it with that code; nothing is reported any more', async () => {
  const { s, keys, calls, events } = setup();
  const code = keys.code({ mc: GRACZ.id, exp: 0 });
  s.plus.activate(code);
  await wait();
  s.plus.remove();
  await wait();
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE'), [{ method: 'DELETE', route: '/plus', code, body: null }]);
  assert.deepEqual(events.filter((e) => e.channel === 'plus:role').at(-1).payload, { role: null, name: null, at: NOW });
  assert.equal((await s.plus.role(true)).role, null, 'no code: nothing to ask');
  assert.equal(calls.filter((c) => c.route === '/plus/holder').length, 1);
});

test('no Discord app on this computer: the code is reported without an account; „Sprawdź ponownie” asks again', async () => {
  let role = 'no-discord';
  const { s, keys, calls } = setup({ discord: null, role: () => role });
  s.plus.activate(keys.code({ mc: GRACZ.id, exp: NOW / 1000 + 3 * DAY }));
  await wait();
  assert.deepEqual(calls.find((c) => c.route === '/plus/holder').body, { discord: null });
  assert.equal(s.plus.role().role, 'no-discord');
  role = 'not-member';
  assert.equal((await s.plus.role(true)).role, 'not-member');
});

test('Discord opened after the launcher: a look every five minutes tells the shop once – and again only for another account or code', async () => {
  let who = null;
  let role = 'offline';
  const { s, keys, calls } = setup({ discord: () => who, role: () => role });
  const told = () => calls.filter((c) => c.route === '/plus/holder').map((c) => c.body.discord);
  await s.plus.watchRole();
  assert.deepEqual(told(), [], 'no Hammer+: nobody is asked');
  s.plus.activate(keys.code({ mc: GRACZ.id, exp: NOW / 1000 + 3 * DAY }));
  await wait();
  await s.plus.watchRole();
  assert.deepEqual(told(), [null], 'Discord still closed: nothing new to say');
  who = { id: '300000000000000042', name: 'Kowal' };
  await s.plus.watchRole();
  assert.deepEqual(told(), [null, who.id]);
  role = 'added'; // the bot was away for a moment: said again
  assert.equal((await s.plus.watchRole()).role, 'added');
  await s.plus.watchRole();
  assert.deepEqual(told(), [null, who.id, who.id], 'told once');
  who = { id: '300000000000000043', name: 'Brat' };
  await s.plus.watchRole();
  assert.equal(told().at(-1), who.id);
  s.plus.activate(keys.code({ mc: GRACZ.id, exp: 0 }));
  await wait();
  await s.plus.watchRole();
  assert.equal(told().length, 5, 'another code: told with it, once');
});

test('an expired code is not reported for the role – the shop takes it away by itself when the code ends', async () => {
  const { s, keys, calls, tick } = setup();
  s.plus.activate(keys.code({ mc: GRACZ.id, exp: NOW / 1000 + DAY }));
  await wait();
  tick(2 * DAY * 1000);
  await s.plus.role(true);
  assert.equal(calls.filter((c) => c.route === '/plus/holder').length, 1, 'only while it ran');
});
