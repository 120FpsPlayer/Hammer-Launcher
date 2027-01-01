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
const { plain } = require('./helpers/seasonIds');

const STEVE = { mc: '8667ba71b85a4004af54457a9734eed7', name: 'Steve' };
const publish = (version) => {
  webStore.saveRelease({ version, file: `Hammer-Launcher-Setup-${version}.exe`, at: Date.now(), size: 1 });
  webStore.setCurrentRelease(version);
};
const keysOf = (launcher) => shop.catalogue(STEVE, { launcher }).map((x) => x.key);
/** … and what came with 2.1.1: a way of walking, a pose, the new cosmetics of 30 December – waits for that one, whatever happened to 2.0.6. */
const in211 = (e) => shop.NEW_KINDS_IN_211.includes(e.kind) || Boolean(shop.NEW_IN_211[e.kind]?.includes(e.id));
/** … and with 2.1.2 (31 December): emotes for a crew, the looks of new places. */
const in212 = (e) => shop.NEW_KINDS_IN_212.includes(e.kind) || Boolean(shop.NEW_IN_212[e.kind]?.includes(e.id));
/** … and with 3.0.1 (1 January 2027): sets of a demon, a hero of light, an inventor, a pharaoh, a storm … */
const in301 = (e) => Boolean(shop.NEW_IN_301[e.kind]?.includes(e.id));
const LAST = shop.FOR_SALE.filter(in301).map((e) => e.key);
const NEWEST = shop.FOR_SALE.filter((e) => in212(e) || in301(e)).map((e) => e.key);
const LATER = shop.FOR_SALE.filter((e) => in211(e) || in212(e) || in301(e)).map((e) => e.key);
const NEW = shop.FOR_SALE.filter((e) => !in211(e) && !in212(e) && !in301(e)).filter((e) => !shop.onShelf(e) || codes.WARDROBE_SLOTS.includes(e.kind) || shop.NEW_KINDS_IN_206.includes(e.kind) || shop.NEW_IN_206[e.kind]?.includes(e.id)).map((e) => e.key);
test.before(() => webStore.load());

test('the list of what waits is what the catalogue really has: the whole wardrobe and the named new things', () => {
  for (const [kind, ids] of Object.entries(shop.NEW_IN_206)) {
    for (const id of ids) assert.ok(codes.UNLOCKS[kind].includes(id), `${kind}/${id} exists`);
    // what launchers before 2.0.6 know stays first in each list, in its old order
    const known = plain(kind, codes.UNLOCKS[kind]).filter((id) => !shop.NEW_IN_211[kind]?.includes(id) && !shop.NEW_IN_212[kind]?.includes(id) && !shop.NEW_IN_301[kind]?.includes(id)); // (the seasons' things stand after them and wait for 2.1.1 – they are not sold at all)
    assert.deepEqual(known.filter((id) => !ids.includes(id)), known.slice(0, known.length - ids.length));
  }
  for (const [kind, ids] of [...Object.entries(shop.NEW_IN_211), ...Object.entries(shop.NEW_IN_212), ...Object.entries(shop.NEW_IN_301)]) {
    for (const id of ids) assert.ok(shop.FOR_SALE.some((e) => e.key === `${kind}/${id}`), `${kind}/${id} is sold`);
  }
  assert.equal(NEW.length, 288); // 181 of the wardrobe and its kinds + 35 capes + Kreator peleryny and an own cape picture for młotki + 70 of the new kinds (20 titles, 12 entrances, 20 graffiti, 18 item skins)
  assert.ok(shop.NEW_KINDS_IN_206.every((kind) => shop.FOR_SALE.some((e) => e.kind === kind)));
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
  assert.equal(keysOf('2.1.1').length, shop.FOR_SALE.length - NEWEST.length, '… and his 2.1.1 build');
  assert.equal(keysOf('2.1.2').length, shop.FOR_SALE.length - LAST.length, '… and his 2.1.2 build');
  assert.equal(keysOf('3.0.1').length, shop.FOR_SALE.length, '… and his 3.0.1 build');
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

test('2.0.6 published: everybody gets everything, the picked deal counts', () => {
  publish('2.0.6');
  assert.ok(LATER.length > 60, String(LATER.length)); // 10 walks, 8 poses and the cosmetics of 30 December
  assert.ok(!keysOf('2.0.6').some((k) => LATER.includes(k)), 'but the walks and the poses: they wait for 2.1.1');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length - LATER.length);
  assert.equal(keysOf(null).length, shop.FOR_SALE.length - LATER.length);
  assert.deepEqual([shop.dealOf().key, shop.dealOf().picked], ['pet/cat', true]);
  publish('2.0.10');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length - LATER.length);
  publish('2.1.1');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length - NEWEST.length);
  publish('2.1.2');
  assert.equal(LAST.length, 51);
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length - LAST.length);
  publish('3.0.1');
  assert.equal(keysOf('2.0.5').length, shop.FOR_SALE.length);
});

test('the site: what a new launcher brings is on the pages once that launcher is published, never before', () => {
  const pages = require('../src/web/pages');
  const html = (id) => pages.render(pages.PAGES.find((p) => p.id === id), 'https://example.test');
  publish('2.1.2');
  const before = [html('pomoc'), html('funkcje')];
  assert.doesNotMatch(before[0], /id="dostroj"|id="straznik-fps"|launcher włącza to sam/);
  assert.match(before[0], /id="bez-ramki"[\s\S]*id="fps-na-live"/, 'the rest of an answer stands');
  assert.doesNotMatch(before[1], /Strażnik FPS/);
  const hats = (page) => Number(page.match(/<b>(\d+)<\/b><span>czapek/)[1]);
  const sold = shop.FOR_SALE.filter((e) => e.kind === 'hat');
  assert.equal(hats(before[1]), sold.filter((e) => !in301(e)).length, 'the page counts what the Sklep has for everybody');
  publish('3.0.1');
  const after = [html('pomoc'), html('funkcje')];
  assert.match(after[0], /id="dostroj"[\s\S]*id="straznik-fps"/);
  assert.match(after[0], /launcher włącza to sam/);
  assert.match(after[1], /Strażnik FPS/);
  assert.equal(hats(after[1]), sold.length);
  for (const page of [...before, ...after]) assert.doesNotMatch(page, /<!--\/?since/, 'no marker is left');
});
