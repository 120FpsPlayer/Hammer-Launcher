'use strict';
// „Gotowe zestawy” (src/renderer/js/readysets.js): every outfit names things that are there and sold, and the main process puts on what
// the account may wear – several places at once, the rest of the look untouched (services.js wearMany).

const test = require('node:test');
const assert = require('node:assert/strict');
const { SETS, BODY } = require('../src/renderer/js/readysets');
const { loadCosmetics, WARDROBE_SLOTS } = require('../src/main/cosmetics');
const { createServices } = require('../src/main/services');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

test('every outfit: a name of its own, real things in the right places, all of them on the website’s shelves', () => {
  const list = loadCosmetics();
  const { FOR_SALE } = require('../../hammershop-bot/src/web/shop');
  const sold = new Set(FOR_SALE.map((e) => e.key));
  assert.equal(new Set(SETS.map((s) => s.id)).size, SETS.length);
  assert.equal(new Set(SETS.map((s) => s.name)).size, SETS.length);
  for (const s of SETS) {
    assert.ok(Object.keys(s.wears).length >= 5, `${s.name}: an outfit, not one thing`);
    for (const [slot, id] of Object.entries(s.wears)) {
      assert.ok(BODY.includes(slot), `${s.name}: ${slot} is no place on the body`);
      assert.ok(list.some((c) => c.slot === slot && c.id === id && !c.season), `${s.name}: there is no ${slot}/${id}`);
      assert.ok(sold.has(`${slot}/${id}`), `${s.name}: ${slot}/${id} cannot be got`);
    }
    // (two things for the same head or back would stand in one another)
    assert.ok(!(s.wears.wings && s.wears.back), `${s.name}: wings and something on the back`);
  }
  // what came with this launcher is in an outfit, but for what has no place on the body
  const { NEW_IN_301 } = require('../../hammershop-bot/src/web/shop');
  const used = new Set(SETS.flatMap((s) => Object.entries(s.wears).map(([slot, id]) => `${slot}/${id}`)));
  const left = BODY.flatMap((slot) => (NEW_IN_301[slot] ?? []).filter((id) => !used.has(`${slot}/${id}`)).map((id) => `${slot}/${id}`));
  assert.ok(left.length <= 6, `new things in no outfit: ${left.join(', ')}`);
  for (const slot of BODY) assert.ok(['wings', 'halo', 'hat', 'pet', ...WARDROBE_SLOTS].includes(slot), slot);
});

test('wearMany: what Hammer+ lends goes on at once, places left empty are emptied, the trail and the title stay; without Hammer+ the missing things are named', async () => {
  const keys = plusKeys();
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    fetchFn: async () => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } }),
    launchFn: async () => {},
  });
  const hell = SETS.find((x) => x.id === 'hell');
  const all = Object.fromEntries(BODY.map((slot) => [slot, hell.wears[slot] ?? '']));
  const none = await s.plus.wearMany(all);
  assert.equal(none.missing.length, Object.keys(hell.wears).length, 'nothing is this account’s');
  assert.ok(none.missing.includes('Mały cerber'), none.missing.join(', '));
  s.plus.activate(keys.code({ mc: GRACZ.id }));
  s.settings.set({ cosmeticTrail: 'flame', cosmeticHalo: true, cosmeticHaloStyle: 'halofrost' });
  const on = await s.plus.wearMany(all);
  assert.deepEqual(on.missing, []);
  const worn = await s.plus.cosmetics();
  for (const slot of BODY) assert.equal(worn[slot] || '', hell.wears[slot] ?? '', slot);
  assert.equal(worn.trail, 'flame', 'what stands not on the body is left alone');
  // one place only, and nonsense: nothing else changes, nothing breaks
  await s.plus.wearMany({ pet: 'fox', shirt: 'no-such-shirt', __proto__: null });
  const later = await s.plus.cosmetics();
  assert.deepEqual([later.pet, later.shirt || '', later.wings], ['fox', '', 'demonwings']);
  await s.plus.wearMany(null);
  assert.equal((await s.plus.cosmetics()).wings, 'demonwings');
});
