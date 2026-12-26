'use strict';

/* What an active Hammer+ gives for free (the owner's decision, 16 December): the launcher's default set
   (src/main/plusset.js – used until the website first answered) is the website's (hammershop-bot/src/web/plusset.js),
   and an answer from the website is checked list by list before it counts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLUS_SKIES, DEFAULT_PLUS_SET, DEFAULT_PLUS_PERCENT, LISTS, WARDROBE_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS, cleanPlusSet, cleanPlusPercent, plusCovers, listOf } = require('../src/main/plusset');
const { launcherFile } = require('../src/main/hammerclient');

const REPO = path.join(__dirname, '..', '..');
const SHAPE = { ...Object.fromEntries(LISTS.map((list) => [list, list])), cape: 'capes', emote: 'emotes', sky: 'skies' };

test('the default set is the website\'s: four still capes and the first four of every kind – 50 % off the rest', () => {
  const bot = fs.readFileSync(path.join(REPO, 'hammershop-bot', 'src', 'web', 'plusset.js'), 'utf8');
  const keys = /const DEFAULT_KEYS = Object\.freeze\(\[([\s\S]*?)\]\);/.exec(bot)[1].match(/'[a-z]+\/[a-z0-9_-]+'/g).map((k) => k.slice(1, -1));
  const fromBot = Object.fromEntries(LISTS.map((list) => [list, []]));
  for (const key of keys) {
    const [kind, id] = key.split('/');
    fromBot[SHAPE[kind]].push(id);
  }
  // skies are no thing of the Sklep (the owner, 18 December): Hammer+ gives every one – the mod's skies after its free ones
  assert.deepEqual(fromBot.skies, [], 'the website\'s set has no sky – they are always all');
  assert.match(bot, /const ALWAYS = Object\.freeze\(\['sky'\]\);/);
  const java = fs.readFileSync(path.join(REPO, 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Skies.java'), 'utf8');
  const ids = [...java.slice(java.indexOf('String[] IDS'), java.indexOf('};', java.indexOf('String[] IDS'))).matchAll(/"(sky_[a-z]+)"/g)].map((m) => m[1]);
  fromBot.skies = ids.slice(Number(/int FREE = (\d+)/.exec(java)[1]));
  assert.deepEqual([...PLUS_SKIES], fromBot.skies);
  assert.deepEqual(structuredClone(DEFAULT_PLUS_SET), fromBot);
  assert.equal(DEFAULT_PLUS_PERCENT, Number(/const PERCENT = (\d+);/.exec(bot)[1]));
  assert.deepEqual(LISTS.map((list) => DEFAULT_PLUS_SET[list].length), LISTS.map((list) => (list === 'skies' ? 22 : 4)));
  // the slots are named the same in the website's code and here, and every id of the set has its picture
  const site = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js'));
  assert.deepEqual([[...WARDROBE_SLOTS], [...ITEM_SKIN_SLOTS], [...STYLE_SLOTS]], [[...site.WARDROBE_SLOTS], [...site.ITEM_SKIN_SLOTS], [...site.STYLE_SLOTS]]);
  for (const slot of WARDROBE_SLOTS) for (const id of DEFAULT_PLUS_SET[slot]) assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'cosmetics', `${id}-front.png`)), `${slot}/${id}`);
  // no moving cape and no emote for two
  for (const id of ['flame', 'sparks', 'waves', 'aurora', 'galaxy']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'cape', id), false, id);
  for (const id of ['hug', 'duodance']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'emote', id), false, id);
  assert.ok(Object.isFrozen(DEFAULT_PLUS_SET) && Object.isFrozen(DEFAULT_PLUS_SET.capes));
});

test('titles, entrances and graffiti: styles.json is the website\'s list, with its names', () => {
  const site = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js'));
  const { items, sprays } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8'));
  for (const slot of STYLE_SLOTS) {
    const mine = items.filter((i) => i.slot === slot);
    assert.deepEqual(mine.filter((i) => !i.owner).map((i) => i.id), [...site.UNLOCKS[slot]], slot);
    assert.ok(mine.every((i) => i.name === site.NAMES[slot][i.id]), slot);
  }
  assert.deepEqual(items.filter((i) => i.earned && !i.owner).map((i) => i.id), [...site.EARNED_TITLES]);
  assert.deepEqual(items.filter((i) => i.owner).map((i) => [i.id, i.earned]), site.OWNER_TITLES.map((id) => [id, true]), '„CEO”: never for sale');
  assert.deepEqual(sprays.map((i) => i.id), [...site.FREE_SPRAYS, ...site.UNLOCKS.spray]);
  assert.deepEqual(sprays.filter((i) => i.free).map((i) => i.id), [...site.FREE_SPRAYS]);
  assert.ok(sprays.every((i) => i.name && (i.free || i.name === site.NAMES.spray[i.id])));
  // the pages' own lists (views/shop.js: the graffiti's names; views/skin.js: what a title asks for) say the same
  const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'shop.js'), 'utf8');
  const listOf = (name) => Object.fromEntries([...new RegExp(`const ${name} = \\{([^}]*)\\}`).exec(page)[1].matchAll(/(spray_\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(listOf('FREE_SPRAYS'), Object.fromEntries(sprays.filter((i) => i.free).map((i) => [i.id, i.name])));
  assert.deepEqual(listOf('SPRAYS'), Object.fromEntries(sprays.filter((i) => !i.free).map((i) => [i.id, i.name])));
  const how = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'skin.js'), 'utf8');
  const goals = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'titles.js')).EARNED; // (as the code has them – the owner may change a rule in the panel)
  for (const id of site.EARNED_TITLES) {
    const said = new RegExp(`${id}: '([^']+)'`).exec(how)?.[1];
    assert.equal(said, goals.find((t) => t.id === id)?.how, id);
  }
});

test('the website\'s set and percent are checked; a slot finds its list', () => {
  assert.equal(cleanPlusSet(null), null);
  assert.equal(cleanPlusSet([]), null);
  assert.equal(cleanPlusSet('all'), null);
  const clean = cleanPlusSet({ capes: ['gold', 'flame', 'gold', '../x', 5], hat: 'crown', admin: ['x'], skies: ['sky_space'] });
  // (a website from before a kind names no list of it: the default set of that kind holds until it does)
  const later = Object.fromEntries(['shield', 'axe', 'trident', 'spray', ...STYLE_SLOTS, ...WARDROBE_SLOTS].map((slot) => [slot, [...DEFAULT_PLUS_SET[slot]]]));
  assert.deepEqual(clean, { capes: ['gold', 'flame'], wings: [], halo: [], hat: [], pet: [], trail: [], emotes: [], skies: [...PLUS_SKIES], sword: [], pickaxe: [], bow: [], ...later });
  // … and once the website names them, its word counts – also an empty list (the owner switched every one off)
  assert.deepEqual([cleanPlusSet({ shirt: [], pants: ['hakama', 'x y'] }).shirt, cleanPlusSet({ shirt: [], pants: ['hakama', 'x y'] }).pants, cleanPlusSet({ shirt: [] }).aura], [[], ['hakama'], [...DEFAULT_PLUS_SET.aura]]);
  assert.deepEqual(cleanPlusSet({ skies: [] }).skies, [...PLUS_SKIES], 'an older website with four skies in the set – Hammer+ still gives every sky');
  assert.equal(cleanPlusSet({ capes: Array.from({ length: 150 }, (_, i) => `c${i}`) }).capes.length, 100);
  assert.deepEqual([cleanPlusPercent(25), cleanPlusPercent(0), cleanPlusPercent(90), cleanPlusPercent(91), cleanPlusPercent('50'), cleanPlusPercent(undefined)], [25, 0, 90, 50, 50, 50]);
  assert.deepEqual(['cape', 'emote', 'sky', 'wings', 'bow'].map(listOf), ['capes', 'emotes', 'skies', 'wings', 'bow']);
  assert.equal(plusCovers(clean, 'cape', 'flame'), true);
  assert.equal(plusCovers(clean, 'sky', 'sky_space'), true);
  assert.equal(plusCovers(clean, 'hat', 'crown'), false);
  assert.equal(plusCovers(null, 'cape', 'gold'), false);
  assert.equal(plusCovers(clean, 'cape', ''), false);
});

test('the game\'s file carries the set – every list, cleaned; without it Hammer Client 3.0.1 keeps the old rule', () => {
  const on = launcherFile({ plus: { active: true, until: 0 }, plusSet: { ...DEFAULT_PLUS_SET, capes: ['royal', 'flame', 'bad id'] } });
  assert.deepEqual(on.plusSet, { ...structuredClone(DEFAULT_PLUS_SET), capes: ['royal', 'flame'] });
  // without Hammer+ too: the game then marks what Hammer+ gives „Hammer+” and the rest „Sklep”
  assert.deepEqual(launcherFile({ plus: { active: false, until: 0 }, plusSet: DEFAULT_PLUS_SET }).plusSet, structuredClone(DEFAULT_PLUS_SET));
  assert.equal(launcherFile({ plus: { active: true, until: 0 } }).plusSet, undefined, 'no set given – none written');
  // an empty list is written too: nothing of that kind comes with Hammer+
  assert.deepEqual(launcherFile({ plus: { active: true, until: 0 }, plusSet: { capes: [] } }).plusSet.capes, []);
});
