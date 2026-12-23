'use strict';

// What came with launcher 2.0.6 (the wardrobe, the new pets, hats, wings, halos and trails) waits in the Sklep until
// that launcher is PUBLISHED (src/web/shop.js NEW_IN_206): a launcher before it has no pictures of those things and its
// Hammer Client cannot draw them. So the bot can be deployed first – an older launcher's catalogue, the deal of the day
// and the Discord news leave them out; a 2.0.6 build sees them at once; once 2.0.6 is the published one, everybody does.
process.env.HS_TEST_PROFILE = 'launcher';
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const webStore = require('../src/web/store');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');

const STEVE = { mc: '8667ba71b85a4004af54457a9734eed7', name: 'Steve' };
const publish = (version) => {
  webStore.saveRelease({ version, file: `Hammer-Launcher-Setup-${version}.exe`, at: Date.now(), size: 1 });
  webStore.setCurrentRelease(version);
};
const keysOf = (launcher) => shop.catalogue(STEVE, { launcher }).map((x) => x.key);
const LATER = shop.FOR_SALE.filter((e) => shop.NEW_KINDS_IN_207.includes(e.kind)).map((e) => e.key); // what waits for 2.0.7
const NEW = shop.FOR_SALE.filter((e) => codes.WARDROBE_SLOTS.includes(e.kind) || shop.NEW_IN_206[e.kind]?.includes(e.id)).map((e) => e.key);
test.before(() => webStore.load());

test('the list of what waits is what the catalogue really has: the whole wardrobe and the named new things', () => {
  for (const [kind, ids] of Object.entries(shop.NEW_IN_206)) {
    for (const id of ids) assert.ok(codes.UNLOCKS[kind].includes(id), `${kind}/${id} exists`);
    // what launchers before 2.0.6 know stays first in each list, in its old order
    assert.deepEqual(codes.UNLOCKS[kind].filter((id) => !ids.includes(id)), codes.UNLOCKS[kind].slice(0, codes.UNLOCKS[kind].length - ids.length));
  }
  assert.equal(NEW.length, 218); // 181 of the wardrobe and its kinds + 35 capes + Kreator peleryny and an own cape picture for młotki
  assert.deepEqual([shop.olderThan('2.0.5', '2.0.6'), shop.olderThan('2.0.6', '2.0.6'), shop.olderThan('2.0.10', '2.0.6'), shop.olderThan('1.9.9', '2.0.6'), shop.olderThan(null, '2.0.6')], [true, false, false, true, true]);
});

test('nothing published (a fresh server): everything is on the shelves', () => {
  assert.equal(webStore.currentRelease(), null);
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length);
  assert.ok(NEW.every((k) => keysOf(null).includes(k)));
});

test('2.0.5 is the published launcher: an older launcher, the deal and the Discord news do not get the new things – a 2.0.6 build does', () => {
  publish('2.0.5');
  const old = keysOf('2.0.5');
  assert.equal(old.length, shop.FOR_SALE.length - NEW.length - LATER.length);
  assert.ok(NEW.every((k) => !old.includes(k)), 'no new thing for 2.0.5');
  assert.ok(old.includes('pet/fox') && old.includes('hat/crown') && old.includes('emote/dance'), 'what it knows stays');
  assert.equal(keysOf(null).length, old.length, 'a launcher that does not say its version is treated as old');
  assert.equal(keysOf('2.0.6').length, shop.FOR_SALE.length - LATER.length, 'the owner’s 2.0.6 build before publishing');
  assert.equal(keysOf('2.0.7').length, shop.FOR_SALE.length, 'the owner’s 2.0.7 build before publishing');
  assert.equal(shop.stateFor(STEVE, { launcher: '2.0.5' }).catalogue.length, old.length);

  // the deal of the day: never a waiting thing, on any day – and not one the owner picked
  for (let day = 0; day < 400; day += 1) {
    const deal = shop.dealOf(Date.parse('2026-12-22T12:00:00Z') + day * 86_400_000);
    assert.ok(deal && !NEW.includes(deal.key), `day ${day}: ${deal?.key}`);
  }
  shop.setSettings({ dealPick: { key: 'pet/cat', today: false } });
  assert.notEqual(shop.dealOf().key, 'pet/cat');
  assert.equal(shop.dealOf().picked, false);
  // the price of the shelf (what the Discord news compares): 0 while it waits; the owner's price list keeps the real one
  const cat = shop.FOR_SALE.find((e) => e.key === 'pet/cat');
  assert.deepEqual([shop.shelfPrice(cat), shop.basePrice(cat) > 0], [0, true]);
  assert.ok(shop.settingsJson().things.find((t) => t.key === 'pet/cat').price > 0);
  // a thing the account already owns (a giveaway prize, a gift code) is always in its catalogue
  shop.prizeThing('test:waiting', STEVE, 'shirt/hoodie');
  assert.ok(keysOf('2.0.5').includes('shirt/hoodie'));
});

test('2.0.6 published: everybody gets what came with it, the picked deal counts – what came with 2.0.7 still waits', () => {
  publish('2.0.6');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length - LATER.length);
  assert.equal(keysOf(null).length, shop.FOR_SALE.length - LATER.length);
  assert.ok(LATER.every((k) => !keysOf('2.0.6').includes(k)) && LATER.every((k) => keysOf('2.0.7').includes(k)));
  assert.deepEqual([shop.dealOf().key, shop.dealOf().picked], ['pet/cat', true]);
  publish('2.0.7');
  assert.equal(keysOf('2.0.6').length, shop.FOR_SALE.length, '2.0.7 published: everybody gets everything');
  publish('2.0.10');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length);
});
