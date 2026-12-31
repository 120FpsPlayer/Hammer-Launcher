'use strict';

// „Lista życzeń” (src/web/wishes.js): what goes on it, what leaves it, what costs less, who may see it.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
require('./helpers/setup');
const store = require('../src/web/store');
const shop = require('../src/web/shop');
const community = require('../src/web/community');
const wishes = require('../src/web/wishes');

const ANNA = { mc: 'a'.repeat(31) + '1', name: 'Anna' };
const OLEK = { mc: 'b'.repeat(31) + '2', name: 'Olek' };
const OBCY = { mc: 'c'.repeat(31) + '3', name: 'Obcy' };
const NOW = Date.UTC(2027, 0, 4, 10);
const refused = (fn, status, words) => assert.throws(fn, (e) => e.status === status && words.test(e.message));

before(() => {
  store.load();
  // no deal of the day in the way: it is on something nobody wishes for here
  shop.setSettings({ dealPick: { key: 'hat/chef', today: false } });
  const friends = new Set([`${ANNA.mc}:${OLEK.mc}`, `${OLEK.mc}:${ANNA.mc}`]);
  community.areFriends = (a, b) => friends.has(`${a}:${b}`);
  community.nameOf = (mc) => [ANNA, OLEK, OBCY].find((p) => p.mc === mc)?.name ?? null;
});

test('a heart on, a heart off, the newest first – and what one has for good is no wish', () => {
  wishes.change(ANNA, { key: 'wings/dragon', on: true }, { now: NOW });
  wishes.change(ANNA, { key: 'pet/cat', on: true }, { now: NOW });
  wishes.change(ANNA, { key: 'wings/dragon', on: true }, { now: NOW });
  assert.deepEqual(wishes.stateFor(ANNA.mc, { now: NOW }), { keys: ['wings/dragon', 'pet/cat'], hidden: false, cheaper: [] });
  wishes.change(ANNA, { key: 'pet/cat', on: false }, { now: NOW });
  assert.deepEqual(wishes.keysOf(ANNA.mc, NOW), ['wings/dragon']);
  shop.giveThing(ANNA, 'wings/dragon', { now: NOW });
  assert.deepEqual(wishes.keysOf(ANNA.mc, NOW), [], 'had for good now');
  refused(() => wishes.change(ANNA, { key: 'wings/dragon', on: true }, { now: NOW }), 409, /na zawsze/);
  refused(() => wishes.change(ANNA, { key: 'sky/sky_neon', on: true }, { now: NOW }), 404, /./);
  refused(() => wishes.change(ANNA, { key: '__proto__', on: true }, { now: NOW }), 404, /./);
  refused(() => wishes.change(ANNA, { key: 'pet/dog' }, { now: NOW }), 400, /./);
});

test('thirty at most', () => {
  const keys = shop.FOR_SALE.filter((e) => e.kind === 'hat').slice(0, 31).map((e) => e.key);
  for (const key of keys.slice(0, 30)) wishes.change(OBCY, { key, on: true }, { now: NOW });
  refused(() => wishes.change(OBCY, { key: keys[30], on: true }, { now: NOW }), 409, /30 rzeczy/);
  assert.equal(wishes.keysOf(OBCY.mc, NOW).length, 30);
});

test('cheaper: „Okazja dnia”, or a lower price since it was wished for', () => {
  wishes.change(OLEK, { key: 'pet/dog', on: true }, { now: NOW });
  wishes.change(OLEK, { key: 'pet/panda', on: true }, { now: NOW });
  const usual = shop.basePrice(shop.BY_KEY.get('pet/dog'));
  shop.setSettings({ dealPick: { key: 'pet/dog', today: false } });
  let c = wishes.stateFor(OLEK.mc, { now: NOW }).cheaper;
  assert.deepEqual(c.map((t) => [t.key, t.was]), [['pet/dog', usual]]);
  assert.ok(c[0].price < usual);
  assert.equal(wishes.stateFor(OLEK.mc, { now: NOW, plus: true }).cheaper[0].was, shop.withPlus(usual), 'with Hammer+ both prices are one’s own');
  shop.setSettings({ dealPick: { key: 'hat/chef', today: false }, items: { 'pet/panda': 200 } });
  c = wishes.stateFor(OLEK.mc, { now: NOW }).cheaper;
  assert.deepEqual(c.map((t) => [t.key, t.price, t.was]), [['pet/panda', 200, shop.KINDS.pet?.price ?? 800]]);
  shop.setSettings({ items: {} });
});

test('friends see it, strangers do not, and it can be hidden', () => {
  assert.deepEqual(wishes.ofFriend(ANNA, OLEK.mc, { now: NOW }).things.map((t) => t.key), ['pet/panda', 'pet/dog']);
  assert.equal(wishes.wants(OLEK.mc, 'pet/dog', NOW), true);
  refused(() => wishes.ofFriend(OBCY, OLEK.mc, { now: NOW }), 403, /tylko znajomi/);
  refused(() => wishes.ofFriend(ANNA, 'x', { now: NOW }), 403, /./);
  wishes.change(OLEK, { hidden: true }, { now: NOW });
  assert.deepEqual(wishes.ofFriend(ANNA, OLEK.mc, { now: NOW }), { name: 'Olek', hidden: true, things: [] });
  assert.equal(wishes.wants(OLEK.mc, 'pet/dog', NOW), false);
  assert.equal(wishes.keysOf(OLEK.mc, NOW).length, 2, 'the own list stays');
  wishes.change(OLEK, { hidden: false }, { now: NOW });
});
