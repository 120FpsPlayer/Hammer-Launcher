'use strict';

// Hammer+ belongs to the Minecraft account, not the computer: a launcher that holds no code for the selected account
// (a second computer, a fresh install) gets it from the shop by itself – the account proves itself with its own
// Minecraft sign-in, and the shop answers with the very code from the DM.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServices } = require('../src/main/services');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const DRUGI = { id: 'fedcba9876543210fedcba9876543210', name: 'DrugieKonto' };
const BASE = 'https://hammerclient.com/api/launcher';
const NOW = 1_800_000_000_000; // ms
const DAY = 86_400;
const flush = () => new Promise((resolve) => setImmediate(resolve));

/** answer(keys, mc) → the shop's answer for that account's sign-in ({ code, until }), or null = refused / offline. */
function setup(answer, { stored = null, list = [GRACZ], signIn = (id) => ({ id, accessToken: `mc-token-${id}` }) } = {}) {
  const keys = plusKeys();
  const root = tmpDir();
  if (stored) fs.writeFileSync(path.join(root, 'plus.json'), JSON.stringify(stored(keys)));
  const asked = [];
  const events = [];
  let clock = NOW;
  const fetchFn = async (url, init = {}) => {
    if (String(url) === `${BASE}/plus` && (init.method ?? 'GET') === 'GET') {
      const token = init.headers?.['x-minecraft-token'] ?? null;
      asked.push({ token, authorization: init.headers?.authorization ?? null });
      const mc = token?.replace(/^mc-token-/, '');
      const body = token ? answer(keys, mc) : null;
      if (body === 'offline') return new Response('', { status: 503 });
      if (body === 'old') return new Response(JSON.stringify({ error: 'Brak kodu Hammer+.' }), { status: 401, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify(body ?? { error: 'Mojang nie przyjął logowania tego konta – zaloguj się ponownie w launcherze.' }), { status: body ? 200 : 401, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ error: 'nie ma' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => list, launchAuth: async (id) => signIn(id) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn,
    now: () => clock,
  });
  return { s, keys, asked, events, root, tick: (ms) => (clock += ms) };
}

test('a second computer: the account’s Hammer+ comes from the shop by itself – asked with the Minecraft sign-in, never with a code', async () => {
  const exp = NOW / 1000 + 30 * DAY;
  const { s, asked, root, tick } = setup((k, mc) => (mc === GRACZ.id ? { code: k.code({ id: 'aaaaaaaaaaaaaaaa', mc, exp }), until: exp } : { code: null, until: null }));
  assert.equal(s.plus.status().active, false, 'a fresh install holds no code');
  const res = await s.plus.renew(); // what the window asks soon after start
  assert.deepEqual([res.restored, res.status.active, res.status.until], [true, true, exp]);
  assert.deepEqual(asked, [{ token: `mc-token-${GRACZ.id}`, authorization: null }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'plus.json'), 'utf8')).codes.length, 1, 'stored – it works offline from now on');
  // Holding a running code, the account is not asked about again (renewals go through the code itself).
  tick(11 * 60_000);
  s.plus.refresh();
  await flush();
  assert.equal(asked.filter((a) => a.token).length, 1);
});

test('signing in or picking another account brings its Hammer+ along; the window hears it came back', async () => {
  const { s, events, asked } = setup((k, mc) => (mc === DRUGI.id ? { code: k.code({ mc, exp: 0 }), until: 0 } : { code: null, until: null }), { list: [GRACZ, DRUGI] });
  s.settings.set({ selectedAccount: DRUGI.id });
  await flush();
  await flush();
  assert.equal(s.plus.status().active, true);
  assert.equal(s.plus.status().account.name, DRUGI.name);
  const told = events.find((e) => e.channel === 'plus:restored');
  assert.ok(told, 'the window is told (a short note – nothing to click)');
  assert.deepEqual([told.payload.active, told.payload.until, told.payload.account.name], [true, 0, DRUGI.name]);
  // Back to the first account (no Hammer+): asked once, nothing to take – and not asked again within ten minutes.
  s.settings.set({ selectedAccount: GRACZ.id });
  await flush();
  await flush();
  assert.equal(s.plus.status().active, false);
  const before = asked.length;
  s.plus.refresh();
  await flush();
  assert.equal(asked.length, before, 'at most every ten minutes per account');
  // …unless the account signs in again (accounts:login → plus.signedIn, then refresh): asked at once.
  s.plus.signedIn(GRACZ.id);
  s.plus.refresh();
  await flush();
  assert.equal(asked.length, before + 1);
});

test('removed by hand: not brought back by itself – until the account signs in again (or the code is pasted)', async () => {
  const exp = NOW / 1000 + 10 * DAY;
  const { s, keys, asked, tick, root, events } = setup((k, mc) => ({ code: k.code({ id: 'cccccccccccccccc', mc, exp }), until: exp }));
  const removed = () => JSON.parse(fs.readFileSync(path.join(root, 'plus.json'), 'utf8')).removed ?? [];
  s.plus.activate(keys.code({ id: 'cccccccccccccccc', mc: GRACZ.id, exp }));
  s.plus.remove();
  assert.equal(s.plus.status().active, false);
  assert.deepEqual(removed(), [GRACZ.id]);
  tick(11 * 60_000);
  assert.equal((await s.plus.renew()).restored, false);
  s.plus.refresh();
  await flush();
  assert.equal(asked.length, 0, 'the shop is not even asked');
  // Signing in with the account again: its Hammer+ follows it once more.
  s.plus.signedIn(GRACZ.id);
  assert.deepEqual(removed(), []);
  s.plus.refresh();
  await flush();
  await flush();
  assert.equal(s.plus.status().active, true);
  assert.equal(asked.length, 1);
  assert.ok(events.some((e) => e.channel === 'plus:restored'));
  // Pasting a code clears it too.
  s.plus.remove();
  assert.deepEqual(removed(), [GRACZ.id]);
  s.plus.activate(keys.code({ mc: GRACZ.id, exp }));
  assert.deepEqual(removed(), []);
  assert.equal(s.plus.status().active, true);
});

test('nothing is taken that does not belong here: another account’s code, a forged one, an expired one – and no error ever shows', async () => {
  let offer = null;
  const { s, keys, tick, asked, events } = setup(() => offer);
  const ask = async () => {
    tick(11 * 60_000);
    s.plus.refresh();
    await flush();
    await flush();
    return s.plus.status().active;
  };
  offer = { code: plusKeys().code({ mc: GRACZ.id, exp: 0 }), until: 0 };
  assert.equal(await ask(), false, 'not signed by the shop');
  offer = { code: keys.code({ mc: DRUGI.id, exp: 0 }), until: 0 };
  assert.equal(await ask(), false, 'another account');
  offer = { code: keys.code({ mc: GRACZ.id, exp: NOW / 1000 - DAY }), until: null };
  assert.equal(await ask(), false, 'run out');
  offer = { code: null, until: null };
  assert.equal(await ask(), false, 'the account has no Hammer+');
  offer = 'offline';
  assert.equal(await ask(), false);
  offer = null; // Mojang did not take the sign-in
  assert.equal(await ask(), false);
  assert.equal(asked.length, 6, 'asked each time');
  assert.equal(events.filter((e) => e.channel === 'plus:restored').length, 0);
});

test('no account, a sign-in that cannot be refreshed, an older shop without the route: quietly nothing', async () => {
  const noAccount = setup(() => ({ code: null, until: null }), { list: [] });
  assert.equal((await noAccount.s.plus.renew()).restored, false);
  const expired = setup(() => ({ code: null, until: null }), {
    signIn: () => {
      throw new Error('Sesja konta HammerGracz wygasła – zaloguj się ponownie w zakładce Konta.');
    },
  });
  assert.equal((await expired.s.plus.renew()).restored, false);
  assert.equal(expired.asked.length, 0);
  // A shop from before this route answers „Brak kodu Hammer+.” – treated as "not there yet".
  const old = setup(() => 'old');
  assert.equal((await old.s.plus.renew()).restored, false);
  assert.equal(old.s.plus.status().active, false);
});
