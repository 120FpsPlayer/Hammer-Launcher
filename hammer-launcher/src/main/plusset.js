'use strict';

/**
 * What an active Hammer+ gives (the owner, 27 December: „Hammer+: do tego wszystkie kosmetyki, jakby wszystko, oprócz rzeczy
 * z kodami i limitowanych rzeczy i tytułów”): EVERY look of the Sklep – every cape, wing, hat, pet, piece of clothes, item
 * skin, entrance, way of walking, pose, graffiti and emote – for as long as it runs. Not in it:
 *   – titles: they all cost młotki, also with Hammer+ (or are earned by playing) – but for the title „Hammer+” itself
 *     (PLUS_TITLES), which goes with a running Hammer+ and cannot be had in any other way,
 *   – limited editions and items on a code: only who got one has it,
 *   – the things of a season („Sezon”): only won, in their month.
 * What an account owns (bought – also during Hammer+, „Kup na zawsze” –, an item on a code, a prize, a season) is worn
 * with or without Hammer+. Kreator peleryny and a cape from one's own picture come with it too; they are never listed in
 * the set and are sold for młotki to who has none (cape/design, cape/custom – services.js mayMake).
 *
 * The website decides the set (/admin → „Sklep”: the switch „W Hammer+” beside every thing) and sends it with the
 * account's items (GET /api/launcher/items → `plusSet`, codeitems.js keeps it). DEFAULT_PLUS_SET – every thing of the
 * launcher's own lists that is for sale, without the titles – is for a start before the website ever answered.
 *
 * Skies are no thing of the Sklep (the owner, 18 December: „niebo to jest część klienta, a nie kosmetyków”);
 * since Hammer Client 3.0.5 every one is free for everybody (30 December). PLUS_SKIES – those that needed Hammer+ before – still go
 * into the game's file, for an older Hammer Client somebody may have there.
 *
 * Shape: the `unlocked` shape of Hammer Client – one list per LISTS below – and the launcher writes it into the game's file
 * as `plusSet` (hammerclient.js), so Hammer Client shows these as Hammer+'s and the rest as the Sklep's.
 */

const fs = require('node:fs');
const path = require('node:path');

/**
 * The wardrobe (22 December): clothes over the skin (shirt, pants, shoes), a thing on the face and on the back and an
 * aura round the player – slots worn by id like wings or a hat. A website or a Hammer Client from before them knows
 * nothing of these slots and leaves them be.
 */
const WARDROBE_SLOTS = Object.freeze(['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura']);
/** „W drodze” (launcher 2.1.2, Hammer Client 3.0.6): the look of the elytra, what stands round one's boat and on one's horse – worn by id in the same way. */
const TRAVEL_SLOTS = Object.freeze(['elytra', 'boat', 'horse']);
/** Skórki przedmiotów: the items whose look in the hand can change (shield, axe, trident: Hammer Client 3.0.3; the fishing rod: 3.0.6). */
const ITEM_SKIN_SLOTS = Object.freeze(['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod']);
/** The title over the nickname and the entrance to a server (Hammer Client 3.0.3), how the player walks and how they stand (launcher 2.1.1) – worn, one of each. */
const STYLE_SLOTS = Object.freeze(['title', 'entrance', 'walk', 'pose']);
const LISTS = Object.freeze(['capes', 'wings', 'halo', 'hat', 'pet', 'trail', 'emotes', 'skies', ...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS, ...TRAVEL_SLOTS]);
/** The lists that came after 2.0.1: a website from before them names none – the default set of that kind holds until it does. */
const LATER_LISTS = Object.freeze(['shield', 'axe', 'trident', 'rod', ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS, ...TRAVEL_SLOTS]);
/** The skies of Hammer Client's „Niebo” that needed Hammer+ before 3.0.5, in the mod's order. */
const PLUS_SKIES = Object.freeze([
  'sky_space', 'sky_blackhole', 'sky_eclipse', 'sky_retro', 'sky_nebula', 'sky_bloodmoon', 'sky_golden', 'sky_dawn', 'sky_pastel', 'sky_icy', 'sky_storm',
  'sky_toxic', 'sky_ocean', 'sky_alien', 'sky_rainbow', 'sky_cherry', 'sky_amethyst', 'sky_neon', 'sky_ringworld', 'sky_moonrise', 'sky_comet', 'sky_violet',
]);
/** The title of who has Hammer+ (styles.json `plus`) – always in the set, whatever the website's says. */
const PLUS_TITLES = Object.freeze(['title_plus']);
/** The emotes of the Sklep (Hammer Client's wheel; the last four are played with others) – named only in the pages otherwise. */
const EMOTES = Object.freeze(['wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot', 'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken', 'backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic', 'trumpet', 'drums', 'hug', 'duodance', 'teamwave', 'teamdance', 'teamband', 'teamcamp']);
/** Everything the launcher knows that is sold, by list – without titles, seasons' things and what is free or only earned. */
function everything() {
  const read = (...file) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'assets', ...file), 'utf8'));
    } catch {
      return null;
    }
  };
  const list = (v) => (Array.isArray(v) ? v : []).filter((e) => e && typeof e.id === 'string' && !e.season && !e.free && !e.earned && !e.owner && !e.plus);
  const styles = read('styles', 'styles.json');
  const things = [...list(read('cosmetics', 'cosmetics.json')), ...list(read('itemskins', 'itemskins.json')?.items), ...list(styles?.items)];
  const out = Object.fromEntries(LISTS.map((name) => [name, name === 'title' ? [...PLUS_TITLES] : things.filter((e) => e.slot === name).map((e) => e.id)]));
  return { ...out, capes: list(read('capes', 'capes.json')).map((c) => c.id), emotes: [...EMOTES], skies: [...PLUS_SKIES], spray: list(styles?.sprays).map((c) => c.id) };
}
const DEFAULT_PLUS_SET = Object.freeze(Object.fromEntries(Object.entries(everything()).map(([name, ids]) => [name, Object.freeze(ids)])));
/** What a player with Hammer+ saves in the Sklep until the website says another number (percent). */
const DEFAULT_PLUS_PERCENT = 50;
const ID = /^[a-z0-9_-]{1,32}$/;
const MAX_IDS = 100;

/** The website's set, checked list by list – null when it is not a set at all (the caller keeps what it had). Skies: always every one; the title „Hammer+”: always. */
function cleanPlusSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const list of LISTS) {
    const ids = Array.isArray(raw[list]) ? raw[list] : LATER_LISTS.includes(list) && !(list in raw) ? DEFAULT_PLUS_SET[list] : [];
    out[list] = [...new Set(ids.filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, MAX_IDS);
  }
  out.skies = [...new Set([...PLUS_SKIES, ...out.skies])].slice(0, MAX_IDS);
  out.title = [...new Set([...PLUS_TITLES, ...out.title])].slice(0, MAX_IDS);
  return out;
}
/** The website's percent – the default when it said none (0–90). */
const cleanPlusPercent = (raw) => (Number.isInteger(raw) && raw >= 0 && raw <= 90 ? raw : DEFAULT_PLUS_PERCENT);

/** The list of a slot: 'cape' → capes, 'emote' → emotes, 'sky' → skies; the others are named as they are. */
const listOf = (slot) => ({ cape: 'capes', emote: 'emotes', sky: 'skies' })[slot] ?? slot;
/** Does this set give the thing (slot: cape, emote, sky or a list's own name)? */
const plusCovers = (set, slot, id) => Boolean(id) && (set?.[listOf(slot)] ?? []).includes(id);

module.exports = { PLUS_SKIES, PLUS_TITLES, EMOTES, DEFAULT_PLUS_SET, DEFAULT_PLUS_PERCENT, LISTS, WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS, cleanPlusSet, cleanPlusPercent, plusCovers, listOf };
