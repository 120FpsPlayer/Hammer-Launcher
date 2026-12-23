'use strict';

/* What an active Hammer+ gives for free (the owner's decision, 16 December): the launcher's default set
   (src/main/plusset.js – used until the website first answered) is the website's (hammershop-bot/src/web/plusset.js),
   and an answer from the website is checked list by list before it counts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLUS_SKIES, DEFAULT_PLUS_SET, DEFAULT_PLUS_PERCENT, LISTS, WARDROBE_SLOTS, cleanPlusSet, cleanPlusPercent, plusCovers, listOf } = require('../src/main/plusset');
const { launcherFile } = require('../src/main/hammerclient');

const REPO = path.join(__dirname, '..', '..');
const SHAPE = { cape: 'capes', wings: 'wings', halo: 'halo', hat: 'hat', pet: 'pet', trail: 'trail', emote: 'emotes', sky: 'skies', sword: 'sword', pickaxe: 'pickaxe', bow: 'bow', shirt: 'shirt', pants: 'pants', shoes: 'shoes', hands: 'hands', neck: 'neck', face: 'face', back: 'back', aura: 'aura' };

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
  assert.deepEqual(LISTS.map((list) => DEFAULT_PLUS_SET[list].length), [4, 4, 4, 4, 4, 4, 4, 22, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]);
  // the wardrobe's slots are named the same in the website's code and here, and every id of the set has its picture
  assert.deepEqual([...WARDROBE_SLOTS], /const WARDROBE_SLOTS = Object\.freeze\(\[([^\]]*)\]\)/.exec(fs.readFileSync(path.join(REPO, 'hammershop-bot', 'src', 'web', 'codes.js'), 'utf8'))[1].match(/[a-z]+/g));
  for (const slot of WARDROBE_SLOTS) for (const id of DEFAULT_PLUS_SET[slot]) assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'cosmetics', `${id}-front.png`)), `${slot}/${id}`);
  // no moving cape and no emote for two
  for (const id of ['flame', 'sparks', 'waves', 'aurora', 'galaxy']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'cape', id), false, id);
  for (const id of ['hug', 'duodance']) assert.equal(plusCovers(DEFAULT_PLUS_SET, 'emote', id), false, id);
  assert.ok(Object.isFrozen(DEFAULT_PLUS_SET) && Object.isFrozen(DEFAULT_PLUS_SET.capes));
});

test('the website\'s set and percent are checked; a slot finds its list', () => {
  assert.equal(cleanPlusSet(null), null);
  assert.equal(cleanPlusSet([]), null);
  assert.equal(cleanPlusSet('all'), null);
  const clean = cleanPlusSet({ capes: ['gold', 'flame', 'gold', '../x', 5], hat: 'crown', admin: ['x'], skies: ['sky_space'] });
  // (a website from before the wardrobe names none of its lists: the default set of those kinds holds until it does)
  const wardrobe = Object.fromEntries(WARDROBE_SLOTS.map((slot) => [slot, [...DEFAULT_PLUS_SET[slot]]]));
  assert.deepEqual(clean, { capes: ['gold', 'flame'], wings: [], halo: [], hat: [], pet: [], trail: [], emotes: [], skies: [...PLUS_SKIES], sword: [], pickaxe: [], bow: [], ...wardrobe });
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
