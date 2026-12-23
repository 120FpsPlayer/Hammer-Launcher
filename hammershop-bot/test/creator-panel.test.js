'use strict';

// „Panel twórcy” on /profil (src/web/creators.js): a creator sees their own code's numbers – never who bought and never
// the money – and nobody else gets a panel at all.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const store = require('../src/web/store');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const profiles = require('../src/web/profiles');
const creators = require('../src/web/creators');

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-23T12:00:00Z');
const KAZ = '200000000000000051';
const mcOf = (name) => crypto.createHash('md5').update(`mc:${name}`).digest('hex');
const MC = { kaz: mcOf('KazGra'), ala: mcOf('Ala') };
const SITE = 'https://hammerclient.com';

test.before(() => {
  db.guild('1');
  store.load();
  codes.addPromo({ code: 'KAZGRA', kind: 'creator', percent: 10, creatorName: 'KazGra', creatorDiscord: KAZ, creatorNick: 'KazGra', creatorMc: MC.kaz, reward: { type: 'fixed', value: 100 } }, '1', { currency: 'pln' });
  codes.addPromo({ code: 'ZWYKLY5', percent: 5, plus: true, hammers: true }, '1', { currency: 'pln' });
});

const buy = (id, userId, at, amount, reward, kind = 'plus') => {
  const p = codes.recordUse({ id, userId, amount, kind, promo: { code: 'KAZGRA', discount: 100 } });
  p.uses.at(-1).at = at;
  if (reward) codes.rewarded('KAZGRA', id, reward);
};

test('nobody without a creator code gets a panel', () => {
  assert.equal(creators.panelOf('200000000000000099', [], { site: SITE, currency: 'pln', now: NOW }), null);
  assert.equal(creators.panelOf('', [], { now: NOW }), null, 'an empty account matches nothing');
  assert.equal(creators.panelOf('200000000000000099', [MC.ala], { now: NOW }), null);
});

test('the creator sees purchases, people, młotki and 30 days – never who and never the money', () => {
  buy('o1', '200000000000000061', NOW - 40 * DAY, 1500, 100);
  buy('o2', '200000000000000062', NOW - 2 * DAY, 1500, 100);
  buy('o3', '200000000000000062', NOW - 2 * DAY, 2500, 100, 'hammers');
  buy('o4', `mc:${MC.ala}`, NOW, 4900, 100, 'offer');
  codes.supported('KAZGRA', 25, NOW - DAY);
  codes.supported('KAZGRA', 15, NOW - DAY);
  const panel = creators.panelOf(KAZ, [], { site: `${SITE}/`, currency: 'pln', now: NOW });
  assert.equal(panel.name, 'KazGra');
  assert.equal(panel.account.nick, 'KazGra');
  assert.equal(panel.codes.length, 1);
  const [c] = panel.codes;
  assert.equal(c.link, 'https://hammerclient.com/hammer-plus?kod=KAZGRA');
  assert.deepEqual([c.state, c.buys, c.people, c.fromCode, c.fromSupport, c.earned], ['on', 4, 3, 400, 40, 440]);
  assert.equal(c.support.buys, 2);
  assert.equal(c.days.length, 30);
  assert.equal(c.days.at(-1).day, shop.dayOf(NOW));
  assert.deepEqual(c.days.slice(-3).map((d) => [d.buys, d.hammers]), [[2, 200], [2, 40], [1, 100]]);
  assert.equal(c.days.reduce((s, d) => s + d.buys, 0), 5, 'the purchase from 40 days ago is out of the bars');
  assert.deepEqual(c.recent.map((u) => u.what), ['Oferta', 'Paczka młotków', 'Hammer+', 'Hammer+']);
  const text = JSON.stringify(panel);
  for (const secret of ['200000000000000061', '200000000000000062', MC.ala, MC.kaz, KAZ, '4900', '2500']) assert.ok(!text.includes(secret), `not said: ${secret}`);
});

test('a linked Minecraft account of the creator opens the same panel; the days of support stay bounded', () => {
  assert.equal(creators.panelOf('200000000000000077', [MC.kaz], { now: NOW }).codes[0].code, 'KAZGRA');
  for (let i = 0; i < 80; i++) codes.supported('KAZGRA', 1, NOW + i * DAY);
  assert.equal(Object.keys(codes.findPromo('KAZGRA').support.days).length, 60);
});

test('„Mój profil” carries the panel for the creator only', () => {
  const me = profiles.meJson({ id: KAZ, username: 'kaz' }, { site: SITE, currency: 'pln' }, NOW);
  assert.equal(me.creator.codes[0].code, 'KAZGRA');
  assert.equal(profiles.meJson({ id: '200000000000000098', username: 'x' }, { site: SITE, currency: 'pln' }, NOW).creator, null);
});
