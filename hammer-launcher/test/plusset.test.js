'use strict';

/* What an active Hammer+ gives (the owner's decision, 27 December: every look but titles, limited editions, items on a code
   and what a season gives): the launcher's default set (src/main/plusset.js – used until the website first answered) is
   everything the website sells, and an answer from the website is checked list by list before it counts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLUS_SKIES, PLUS_TITLES, DEFAULT_PLUS_SET, DEFAULT_PLUS_PERCENT, LISTS, WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS, cleanPlusSet, cleanPlusPercent, plusCovers, listOf } = require('../src/main/plusset');
const { launcherFile } = require('../src/main/hammerclient');

const REPO = path.join(__dirname, '..', '..');
const SHAPE = { ...Object.fromEntries(LISTS.map((list) => [list, list])), cape: 'capes', emote: 'emotes', sky: 'skies' };

test('the default set is everything the website sells – all kinds, moving capes, emotes for two – but no title but „Hammer+”; 50 % off', () => {
  const shop = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'shop.js'));
  const wants = Object.fromEntries(LISTS.map((list) => [list, []]));
  for (const { key } of shop.FOR_SALE) {
    const [kind, id] = key.split('/');
    // (one's own capes come with Hammer+ as a feature – services.js mayMake –, they are never listed)
    if (kind !== 'title' && !['cape/design', 'cape/custom'].includes(key)) wants[SHAPE[kind]].push(id);
  }
  // skies are no thing of the Sklep (the owner, 18 December) and free for everybody since Hammer Client 3.0.5; the list says which ones an older client asks Hammer+ for – all after the first six
  assert.deepEqual(wants.skies, []);
  const java = fs.readFileSync(path.join(REPO, 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Skies.java'), 'utf8');
  const ids = [...java.slice(java.indexOf('String[] IDS'), java.indexOf('};', java.indexOf('String[] IDS'))).matchAll(/"(sky_[a-z]+)"/g)].map((m) => m[1]);
  wants.title = ['title_plus'];
  wants.skies = ids.slice(6);
  assert.deepEqual([...PLUS_SKIES], wants.skies);
  for (const list of LISTS) assert.deepEqual([...DEFAULT_PLUS_SET[list]].sort(), [...wants[list]].sort(), list);
  // … and just what the website itself says Hammer+ gives (written out there, key by key)
  const { DEFAULT_KEYS } = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'plusset.js'));
  assert.deepEqual(LISTS.filter((l) => l !== 'skies').flatMap((l) => DEFAULT_PLUS_SET[l].filter((id) => !PLUS_TITLES.includes(id)).map((id) => `${{ capes: 'cape', emotes: 'emote' }[l] ?? l}/${id}`)).sort(), [...DEFAULT_KEYS].sort());
  assert.deepEqual([DEFAULT_PLUS_SET.title, DEFAULT_PLUS_SET.spray.includes('spray_hammer')], [['title_plus'], false], 'no title but „Hammer+” itself; what is free for all is not listed');
  assert.deepEqual([...PLUS_TITLES], [...require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js')).PLUS_TITLES]);
  assert.deepEqual(cleanPlusSet({ title: [] }).title, ['title_plus'], 'whatever the website says');
  const bot = fs.readFileSync(path.join(REPO, 'hammershop-bot', 'src', 'web', 'plusset.js'), 'utf8');
  assert.equal(DEFAULT_PLUS_PERCENT, Number(/const PERCENT = (\d+);/.exec(bot)[1]));
  // the slots are named the same in the website's code and here; every id fits the shape the game reads
  const site = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js'));
  assert.deepEqual([[...WARDROBE_SLOTS], [...TRAVEL_SLOTS], [...ITEM_SKIN_SLOTS], [...STYLE_SLOTS]], [[...site.WARDROBE_SLOTS], [...site.TRAVEL_SLOTS], [...site.ITEM_SKIN_SLOTS], [...site.STYLE_SLOTS]]);
  assert.deepEqual(cleanPlusSet(DEFAULT_PLUS_SET), structuredClone(DEFAULT_PLUS_SET));
  for (const id of ['flame', 'galaxy']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'cape', id), true, id);
  for (const id of ['hug', 'duodance']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'emote', id), true, id);
  // a season's thing is only won
  assert.ok(![...DEFAULT_PLUS_SET.capes, ...DEFAULT_PLUS_SET.wings, ...DEFAULT_PLUS_SET.entrance].some((id) => /^(entrance_)?s\d/.test(id)));
  assert.ok(Object.isFrozen(DEFAULT_PLUS_SET) && Object.isFrozen(DEFAULT_PLUS_SET.capes));
});

test('titles, entrances and graffiti: styles.json is the website\'s list, with its names', () => {
  const site = require(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js'));
  const { items, sprays } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8'));
  // (a season's things stand in the website's lists before their pictures reach this copy of the launcher)
  const here = (ids) => ids.filter((id) => !/_s\d+[a-z]/.test(id) || [...items, ...sprays].some((i) => i.id === id));
  for (const slot of STYLE_SLOTS) {
    const mine = items.filter((i) => i.slot === slot);
    assert.deepEqual(mine.filter((i) => !i.owner && !i.plus).map((i) => i.id), here([...site.UNLOCKS[slot]]), slot);
    assert.ok(mine.every((i) => i.name === site.NAMES[slot][i.id]), slot);
  }
  assert.deepEqual(items.filter((i) => i.earned && !i.owner).map((i) => i.id), [...site.EARNED_TITLES]);
  assert.deepEqual(items.filter((i) => i.owner).map((i) => [i.id, i.earned]), site.OWNER_TITLES.map((id) => [id, true]), '„CEO”: never for sale');
  assert.deepEqual(items.filter((i) => i.plus).map((i) => [i.id, i.name]), site.PLUS_TITLES.map((id) => [id, 'Hammer+']), '„Hammer+”: only with it');
  assert.deepEqual(sprays.map((i) => i.id), here([...site.FREE_SPRAYS, ...site.UNLOCKS.spray]));
  assert.deepEqual(sprays.filter((i) => i.free).map((i) => i.id), [...site.FREE_SPRAYS]);
  assert.ok(sprays.every((i) => i.name && (i.free || i.name === site.NAMES.spray[i.id])));
  // the pages' own lists (views/shop.js: the graffiti's names; views/skin.js: what a title asks for) say the same
  const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'shop.js'), 'utf8');
  const listOf = (name) => Object.fromEntries([...new RegExp(`const ${name} = \\{([^}]*)\\}`).exec(page)[1].matchAll(/(spray_\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(listOf('FREE_SPRAYS'), Object.fromEntries(sprays.filter((i) => i.free).map((i) => [i.id, i.name])));
  assert.deepEqual(Object.fromEntries(Object.entries(listOf('SPRAYS')).filter(([id]) => here([id]).length)), Object.fromEntries(sprays.filter((i) => !i.free).map((i) => [i.id, i.name])));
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
  const later = Object.fromEntries(['shield', 'axe', 'trident', 'rod', 'spray', ...STYLE_SLOTS, ...WARDROBE_SLOTS, ...TRAVEL_SLOTS].map((slot) => [slot, [...DEFAULT_PLUS_SET[slot]]]));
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
