'use strict';

/**
 * What an active Hammer+ gives for free (the owner's decision, 16 December): a starter set of looks – the four still
 * Hammer+ capes and the first four of every other kind. Everything else of the Sklep is bought with młotki (with Hammer+
 * for less – hammers.js, the website's `plusPercent`), and what an account owns (bought, an item on a code, a prize –
 * codeitems.js) is worn with or without Hammer+. Hammer+ features that are no thing of the catalogue (themes,
 * backups…) stay Hammer+ features. Kreator peleryny and a cape from one's own picture are both: always in Hammer+, never
 * listed in the set, and sold for młotki to who has none (cape/design, cape/custom – services.js mayMake).
 *
 * The website decides the set (/admin → „Sklep”: the switch „W Hammer+” beside every thing) and sends it with the
 * account's items (GET /api/launcher/items → `plusSet`, codeitems.js keeps it). DEFAULT_PLUS_SET is the same set as the
 * website's default (hammershop-bot/src/web/plusset.js – test/plusset.test.js compares them) for a start before the
 * website ever answered.
 *
 * Skies are no thing of the Sklep (the owner, 18 December: „niebo to jest część klienta, a nie kosmetyków”): Hammer+
 * gives every sky of the „Niebo” module (PLUS_SKIES – the skies after Hammer Client's free ones, Skies.java), whatever
 * the website's set says, so the game shows them all as Hammer+'s; a sky bought before stays in `unlocked`.
 *
 * Shape: the `unlocked` shape of Hammer Client – one list per LISTS below – and the launcher writes it into the game's file
 * as `plusSet` while Hammer+ runs (hammerclient.js), so Hammer Client 3.0.1 shows only these as Hammer+'s (older files
 * without it: Hammer+ = every look, as before).
 */

/**
 * The wardrobe (22 December): clothes over the skin (shirt, pants, shoes), a thing on the face and on the back and an
 * aura round the player – slots worn by id like wings or a hat. A website or a Hammer Client from before them knows
 * nothing of these slots and leaves them be.
 */
const WARDROBE_SLOTS = Object.freeze(['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura']);
/** Skórki przedmiotów: the items whose look in the hand can change (shield, axe, trident: Hammer Client 3.0.3). */
const ITEM_SKIN_SLOTS = Object.freeze(['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident']);
/** The title over the nickname and the entrance to a server (Hammer Client 3.0.3) – worn, one of each. */
const STYLE_SLOTS = Object.freeze(['title', 'entrance']);
const LISTS = Object.freeze(['capes', 'wings', 'halo', 'hat', 'pet', 'trail', 'emotes', 'skies', ...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS]);
/** The lists that came after 2.0.1: a website from before them names none – the default set of that kind holds until it does. */
const LATER_LISTS = Object.freeze(['shield', 'axe', 'trident', ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS]);
/** Every sky of Hammer Client's „Niebo” after its free ones, in the mod's order – all of them come with Hammer+. */
const PLUS_SKIES = Object.freeze([
  'sky_space', 'sky_blackhole', 'sky_eclipse', 'sky_retro', 'sky_nebula', 'sky_bloodmoon', 'sky_golden', 'sky_dawn', 'sky_pastel', 'sky_icy', 'sky_storm',
  'sky_toxic', 'sky_ocean', 'sky_alien', 'sky_rainbow', 'sky_cherry', 'sky_amethyst', 'sky_neon', 'sky_ringworld', 'sky_moonrise', 'sky_comet', 'sky_violet',
]);
const DEFAULT_PLUS_SET = Object.freeze({
  capes: Object.freeze(['gold', 'royal', 'frost', 'crimson']),
  wings: Object.freeze(['angel', 'dragon', 'butterfly', 'phoenix']),
  halo: Object.freeze(['halo', 'halofrost', 'halofire', 'halorainbow']),
  hat: Object.freeze(['crown', 'tophat', 'santa', 'wizard']),
  pet: Object.freeze(['fox', 'babydragon', 'ghost', 'bee']),
  trail: Object.freeze(['sparkle', 'flame', 'hearts', 'snow']),
  emotes: Object.freeze(['wave', 'dance', 'clap', 'cheer']),
  skies: PLUS_SKIES,
  sword: Object.freeze(['sword_hammer', 'sword_fire', 'sword_ice', 'sword_neon']),
  pickaxe: Object.freeze(['pickaxe_hammer', 'pickaxe_fire', 'pickaxe_ice', 'pickaxe_neon']),
  bow: Object.freeze(['bow_hammer', 'bow_fire', 'bow_ice', 'bow_neon']),
  shield: Object.freeze(['shield_hammer', 'shield_fire', 'shield_ice', 'shield_neon']),
  axe: Object.freeze(['axe_hammer', 'axe_fire', 'axe_ice', 'axe_neon']),
  trident: Object.freeze(['trident_hammer', 'trident_fire', 'trident_ice', 'trident_neon']),
  title: Object.freeze(['title_pvpking', 'title_builder', 'title_legend', 'title_boss']),
  entrance: Object.freeze(['entrance_lightning', 'entrance_portal', 'entrance_fireworks', 'entrance_confetti']),
  spray: Object.freeze(['spray_crown', 'spray_flame', 'spray_skull', 'spray_dragon']),
  // the wardrobe: the first four of each of its kinds
  shirt: Object.freeze(['hoodie', 'suit', 'leather', 'tracksuit']),
  pants: Object.freeze(['jeans', 'joggers', 'camo', 'shorts']),
  shoes: Object.freeze(['sneakers', 'boots', 'goldshoes', 'neonkicks']),
  hands: Object.freeze(['mittens', 'boxinggloves', 'goldbracelets', 'cybergauntlets']),
  neck: Object.freeze(['scarf', 'goldchain', 'tie', 'bowtie']),
  face: Object.freeze(['glasses', 'sunglasses', 'ninjamask', 'bandana']),
  back: Object.freeze(['backpack', 'katana', 'jetpack', 'backguitar']),
  aura: Object.freeze(['magiccircle', 'stars', 'planets', 'bubble']),
});
/** What a player with Hammer+ saves in the Sklep until the website says another number (percent). */
const DEFAULT_PLUS_PERCENT = 50;
const ID = /^[a-z0-9_-]{1,32}$/;
const MAX_IDS = 100;

/** The website's set, checked list by list – null when it is not a set at all (the caller keeps what it had). Skies: always every one. */
function cleanPlusSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const list of LISTS) {
    const ids = Array.isArray(raw[list]) ? raw[list] : LATER_LISTS.includes(list) && !(list in raw) ? DEFAULT_PLUS_SET[list] : [];
    out[list] = [...new Set(ids.filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, MAX_IDS);
  }
  out.skies = [...new Set([...PLUS_SKIES, ...out.skies])].slice(0, MAX_IDS);
  return out;
}
/** The website's percent – the default when it said none (0–90). */
const cleanPlusPercent = (raw) => (Number.isInteger(raw) && raw >= 0 && raw <= 90 ? raw : DEFAULT_PLUS_PERCENT);

/** The list of a slot: 'cape' → capes, 'emote' → emotes, 'sky' → skies; the others are named as they are. */
const listOf = (slot) => ({ cape: 'capes', emote: 'emotes', sky: 'skies' })[slot] ?? slot;
/** Does this set give the thing (slot: cape, emote, sky or a list's own name)? */
const plusCovers = (set, slot, id) => Boolean(id) && (set?.[listOf(slot)] ?? []).includes(id);

module.exports = { PLUS_SKIES, DEFAULT_PLUS_SET, DEFAULT_PLUS_PERCENT, LISTS, WARDROBE_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS, cleanPlusSet, cleanPlusPercent, plusCovers, listOf };
