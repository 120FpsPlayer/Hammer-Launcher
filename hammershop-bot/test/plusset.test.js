'use strict';

// What an active Hammer+ lends (the owner, 27 December: „wszystkie kosmetyki, oprócz tych rzeczy z kodami i limitowanych
// rzeczy i tytułów … i to zostaje tylko dopóki masz ten Hammer+ aktywny, a za młotki masz już na zawsze”): the list, what
// is never in it, the owner's switches, and buying a lent thing for good.
process.env.HS_TEST_PROFILE = 'launcher';
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const webStore = require('../src/web/store');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const plusset = require('../src/web/plusset');
const seasonThings = require('../src/web/seasonthings');

const DAY = 86_400_000;
const WHO = { mc: 'a'.repeat(32), name: 'Kolekcjoner' };
const entry = (key, o) => shop.catalogue(WHO, o).find((e) => e.key === key);
test.before(() => webStore.load());
test.beforeEach(() => {
  const d = webStore.shop(true);
  for (const k of ['plusSet', 'limited', 'plusPercent']) delete d[k];
  d.wallets = {};
  shop.setSettings({ deal: 0 });
});

test('the default: every thing the Sklep sells but the titles – none missing when a new one comes', () => {
  const want = shop.FOR_SALE.filter((e) => e.kind !== 'title' && !plusset.FEATURES.includes(e.key)).map((e) => e.key);
  assert.deepEqual([...plusset.DEFAULT_KEYS], want, 'a new thing of the catalogue belongs into DEFAULT_KEYS (plusset.js), and into the launcher’s and the mod’s lists');
  assert.ok(new Set(want).size === want.length && want.length > 360, `${want.length} things, each once`);
  for (const kind of ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'emote', 'entrance', 'spray', ...codes.WARDROBE_SLOTS, ...codes.ITEM_SKIN_SLOTS]) {
    const all = shop.FOR_SALE.filter((e) => e.kind === kind);
    assert.ok(all.length && all.every((e) => plusset.covers(e.key)), kind);
  }
  assert.ok(['cape/fireworks', 'emote/hug', 'emote/duodance', 'entrance/entrance_glitch', 'sky/sky_neon', ...plusset.FEATURES].every(plusset.covers), 'moving capes, emotes for two, every sky, the cape makers');
  const lent = shop.plusUnlocked();
  assert.deepEqual([lent.title, lent.capes.length, lent.emotes.length, lent.skies.length], [['title_plus'], shop.FOR_SALE.filter((t) => t.kind === 'cape' && !['design', 'custom'].includes(t.id)).length, shop.FOR_SALE.filter((t) => t.kind === 'emote').length, 22], 'no title but „Hammer+” itself');
});

test('never: a title, a limited edition, a season’s thing – no switch can put one in', () => {
  for (const e of shop.BUILT_IN.filter((x) => x.kind === 'title')) assert.equal(plusset.covers(e.key), false, e.key);
  assert.throws(() => shop.setSettings({ plus: { 'title/title_legend': true } }), (err) => err.status === 409 && /Tytuły zawsze kosztują młotki – także z Hammer\+/.test(err.message));
  shop.setSettings({ plus: { 'title/title_legend': false } }); // (the price list sends every switch)
  assert.equal(webStore.shop().plusSet['title/title_legend'], undefined);
  // a switch from the old rule (the four titles were in the set, others could be put in) changes nothing
  webStore.shop().plusSet = { 'title/title_ninja': true };
  assert.equal(plusset.covers('title/title_ninja'), false);
  for (const key of seasonThings.BY_KEY.keys()) assert.equal(plusset.covers(key), false, key);
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until: Date.now() + DAY });
  assert.deepEqual([plusset.covers('wings/galaxy'), entry('wings/galaxy', { plus: true }).inPlus], [false, undefined]);
  assert.match(plusset.refusal('title/title_legend', 'Legenda', true), /„Legenda” to tytuł – tytuły kupuje się w Sklepie Hammer Launchera za młotki, także z Hammer\+/);
});

test('the owner’s switch takes one thing out – and an old one keeps what it said', () => {
  shop.setSettings({ plus: { 'pet/fox': false, 'pet/cat': true } });
  assert.deepEqual(webStore.shop().plusSet, { 'pet/fox': false });
  assert.deepEqual([plusset.covers('pet/fox'), plusset.covers('pet/cat')], [false, true]);
  assert.match(plusset.refusal('pet/fox', 'Lisek', true), /„Lisek” nie wchodzi w Hammer\+ – kupisz to w Sklepie/);
  assert.match(plusset.refusal('pet/cat', 'Kotek', false), /„Kotek” jest w Hammer\+ .+ albo kup to w Sklepie za młotki/);
  const row = shop.settingsJson().things.find((t) => t.key === 'pet/fox');
  assert.deepEqual([row.plus, row.plusDefault, row.plusNever], [false, true, undefined]);
  assert.equal(shop.settingsJson().things.filter((t) => t.plusNever).length, 20);
  shop.setSettings({ plus: { 'pet/fox': true } });
  assert.deepEqual(webStore.shop().plusSet, {});
});

test('„Kup na zawsze”: with Hammer+ a lent thing is bought for less and stays when Hammer+ is over', () => {
  shop.grant(WHO, 1000);
  const fox = entry('pet/fox', { plus: true });
  assert.deepEqual([fox.inPlus, fox.price, fox.was, fox.plusOff, fox.owned], [true, 400, 800, 50, false]);
  const done = shop.buy(WHO, 'pet/fox', { plus: true });
  assert.deepEqual([done.price, done.hammers], [400, 600]);
  assert.equal(codes.cosmeticUntil(WHO.mc, 'pet', 'fox'), 0, 'for good, whatever happens to Hammer+');
  assert.deepEqual([entry('pet/fox', {}).owned, entry('pet/fox', { plus: true }).inPlus], [true, undefined]);
  assert.throws(() => shop.buy(WHO, 'pet/fox', { plus: true }), (err) => err.status === 409 && /Masz już ten przedmiot/.test(err.message));
  // a title: for everybody the same way, with the Hammer+ price
  assert.equal(shop.buy(WHO, 'title/title_legend', { plus: true }).price, 100);
  // the cape makers too
  assert.equal(shop.buy(WHO, 'cape/design', { plus: true }).price, 250);
  assert.equal(codes.capeUntil(WHO.mc, 'design'), 0);
});
