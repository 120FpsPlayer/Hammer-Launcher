'use strict';

// What a code (and a giveaway) can give: the one list of everything the launcher has – its pictures on the website, the
// panel's shelves, and Hammer AI finding a thing by the name the owner says.

process.env.BOT_PROFILE = 'launcher';
process.env.DATA_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'hs-things-'));

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const rewards = require('../src/features/giveawayrewards');
const actions = require('../src/web/agentactions');

const PUBLIC = path.join(__dirname, '..', 'web', 'public');
const looks = rewards.looks();

test('everything a code can unlock is on the list – the titles to earn too, never a sky or the owner’s title', () => {
  const keys = looks.map((t) => t.key);
  // (a season's things are only won – test/seasons.test.js)
  const every = [...Object.entries(codes.UNLOCKS).flatMap(([slot, ids]) => ids.map((id) => `${slot}/${id}`)), ...codes.UNLOCK_EMOTES.map((id) => `emote/${id}`)].filter((key) => !shop.seasonOf(key));
  assert.deepEqual([...keys].sort(), every.sort());
  assert.deepEqual(looks.filter((t) => t.earned).map((t) => t.key.slice('title/'.length)), [...codes.EARNED_TITLES]);
  assert.ok(!keys.some((key) => key.startsWith('sky/') || key.includes('ceo')));
  // a prize too: a giveaway or a gift code gives „OG” by name
  assert.deepEqual(rewards.resolve('Tytuł nad nickiem: Weteran').part, { type: 'thing', key: 'title/title_veteran', name: 'Tytuł nad nickiem: Weteran' });
});

test('every thing has its small picture on the website (tools/render-things.js, render-styles.py, render-capes.py)', () => {
  const none = looks.filter((t) => !t.picture).map((t) => t.key);
  assert.deepEqual(none, ['cape/design', 'cape/custom'], 'only one’s own cape has no picture');
  for (const t of looks) if (t.picture) assert.ok(fs.statSync(path.join(PUBLIC, t.picture)).size > 60, t.key);
  // nothing left behind by a thing that is gone
  // (the seasons' things: the pictures of all of them, or of none yet – they come with the models)
  const season = [...rewards.seasonLooks().values()];
  assert.ok(season.every((t) => t.picture) || season.every((t) => !t.picture), `without a picture: ${season.filter((t) => !t.picture).map((t) => t.key).join(', ')}`);
  const used = new Set([...looks, ...season].map((t) => path.basename(t.picture ?? '')));
  assert.deepEqual(fs.readdirSync(path.join(PUBLIC, 'assets', 'launcher', 'rzeczy')).filter((f) => !used.has(f)), []);
});

test('the panel has a shelf for every kind', () => {
  const src = fs.readFileSync(path.join(PUBLIC, 'assets', 'admin.js'), 'utf8');
  const block = src.slice(src.indexOf('var SHELVES = ['), src.indexOf('];', src.indexOf('var SHELVES = [')));
  const onShelves = [...block.matchAll(/kinds: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]));
  assert.equal(new Set(onShelves).size, onShelves.length, 'no kind on two shelves');
  assert.deepEqual([...new Set(looks.map((t) => t.group))].filter((kind) => !onShelves.includes(kind)), []);
});

test('Hammer AI: przedmiot_na_kod takes what the owner says – a title by its name, any kind; the owner’s own title is refused', async () => {
  const ask = async (rodzaj, ktory) => {
    const ctx = { actions: [] };
    const said = await actions.prepare('przedmiot_na_kod', { nazwa: 'Nagroda', kod: 'NAGRODA1', rodzaj, ktory, ile_osob: 0, na_ile_dni: 0, og: false, tylko_hammer_plus: false, nicki: '' }, ctx);
    return { said, card: ctx.actions.at(-1)?.fields ?? null };
  };
  for (const [kind, words, id] of [
    ['title', 'Król PvP', 'title_pvpking'], ['title', 'tytuł legenda', 'title_legend'], ['title', 'og', 'title_og'], ['title', 'title_boss', 'title_boss'],
    ['entrance', 'portal', 'entrance_portal'], ['walk', 'ninja', 'walk_ninja'], ['pose', 'skrzyżowane ręce', 'pose_crossed'], ['spray', 'pizza', 'spray_pizza'], ['shield', 'ognista', 'shield_fire'], ['wings', 'anielskie skrzydła', 'angel'], ['shirt', 'hoodie', 'hoodie'], ['emote', 'Taniec we dwoje', 'duodance'],
  ]) {
    const { said, card } = await ask(kind, words);
    assert.deepEqual([card?.slot, card?.id], [kind, id], `${kind} „${words}”: ${said}`);
  }
  assert.equal((await ask('title', 'Legenda')).card.label, 'Tytuł nad nickiem: Legenda');
  const own = { actions: [] };
  await actions.prepare('przedmiot_na_kod', { nazwa: 'Nagroda', kod: '', rodzaj: 'title', ktory: 'Król PvP', ile_osob: 1, na_ile_dni: 0, og: false, tylko_hammer_plus: false, nicki: '' }, own);
  assert.match(own.actions[0].fields.code, /^KROLPVP\d{3}$/, 'a code made of the thing’s name');
  const ceo = await ask('title', 'CEO');
  assert.equal(ceo.card, null);
  assert.match(ceo.said, /„CEO” ma tylko właściciel/);
  const plusTitle = await ask('title', 'Hammer+');
  assert.equal(plusTitle.card, null);
  assert.match(plusTitle.said, /„Hammer\+” nosi każdy, kto ma włączony Hammer\+/);
  const unknown = await ask('title', 'Admin');
  assert.equal(unknown.card, null);
  assert.match(unknown.said, /Do wyboru: .*title_pvpking \(Król PvP\)/);
  assert.match((await ask('nic', 'x')).said, /Rodzaj: emote, cape, .*title, entrance, walk, pose, spray/);
  // the kinds the model may name are all there are
  const { enum: kinds } = actions.TOOLS.find((t) => t.name === 'przedmiot_na_kod').input_schema.properties.rodzaj;
  assert.deepEqual([...kinds].sort(), ['emote', ...Object.keys(codes.UNLOCKS)].sort());
});

test('while the launcher that brings a thing is not published, the pickers say which one it needs', () => {
  const store = require('../src/web/store');
  const real = store.currentRelease;
  try {
    store.currentRelease = () => ({ version: '2.0.5' });
    const now = rewards.looks();
    assert.equal(now.find((t) => t.key === 'title/title_legend').waits, '2.0.6');
    assert.equal(now.find((t) => t.key === 'cape/gold').waits, undefined);
    store.currentRelease = () => ({ version: '2.0.6' });
    const in301 = (t) => Boolean(shop.NEW_IN_301[t.group]?.includes(t.key.split('/')[1]));
    const in212 = (t) => shop.NEW_KINDS_IN_212.includes(t.group) || Boolean(shop.NEW_IN_212[t.group]?.includes(t.key.split('/')[1]));
    const in211 = (t) => shop.NEW_KINDS_IN_211.includes(t.group) || Boolean(shop.NEW_IN_211[t.group]?.includes(t.key.split('/')[1]));
    assert.deepEqual(rewards.looks().filter((t) => t.waits).map((t) => `${t.key} ${t.waits}`), rewards.looks().filter((t) => in301(t) || in212(t) || in211(t)).map((t) => `${t.key} ${in301(t) ? '3.0.1' : in212(t) ? '2.1.2' : '2.1.1'}`));
    assert.equal(rewards.looks().find((t) => t.key === 'pet/redpanda').waits, '2.1.1');
    store.currentRelease = () => ({ version: '2.1.1' });
    assert.deepEqual(rewards.looks().filter((t) => t.waits).map((t) => t.key), rewards.looks().filter((t) => in301(t) || in212(t)).map((t) => t.key));
    assert.equal(rewards.looks().find((t) => t.key === 'boat/boat_duck').waits, '2.1.2');
    store.currentRelease = () => ({ version: '2.1.2' });
    assert.deepEqual(rewards.looks().filter((t) => t.waits).map((t) => t.key), rewards.looks().filter(in301).map((t) => t.key));
    assert.equal(rewards.looks().find((t) => t.key === 'back/stormhammer').waits, '3.0.1');
    store.currentRelease = () => ({ version: '3.0.1' });
    assert.ok(rewards.looks().every((t) => !t.waits));
  } finally {
    store.currentRelease = real;
  }
  assert.equal(shop.needsLauncher({ type: 'cosmetic', ref: { slot: 'title', id: 'title_og' } }, '2.0.5'), '2.0.6');
  assert.equal(shop.needsLauncher({ type: 'cosmetic', ref: { slot: 'title', id: 'title_og' } }, '2.0.10'), null);
  assert.equal(shop.needsLauncher({ type: 'cosmetic', ref: { slot: 'hat', id: 'crown' } }, '2.0.1'), null);
  assert.equal(shop.needsLauncher({ type: 'cape' }, '2.0.1'), null);
});
