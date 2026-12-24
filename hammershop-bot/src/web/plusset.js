'use strict';

/**
 * What an active Hammer+ unlocks for free – the one place that says it (the owner's decision, 16 December: Hammer+
 * gives a starter set, everything else of the Sklep is bought with młotki, and with Hammer+ for less).
 *
 * The set, until the owner changes it in /admin → „Sklep” (the switch „W Hammer+” beside every thing): the four still
 * Hammer+ capes and the first four of every other kind in the order of the lists (src/web/codes.js UNLOCKS,
 * UNLOCK_EMOTES; every item skin slot on its own). Moving capes, duo emotes and the rest are not in it. It holds for
 * everybody, „Hammer+ na zawsze” included – nothing is kept from before.
 *
 * Skies are not things of the Sklep (the owner, 18 December: „niebo to jest część klienta, a nie kosmetyków”): Hammer+
 * gives every sky of Hammer Client (ALWAYS – no switch, no price), the first six stay free for everybody.
 *
 * What stays whatever the set says: what an account owns (bought in the Sklep, an item on a code, a prize –
 * codes.ownedBy) and what is free for everybody (the capes Hammer and Żar, the emotes Tak / Nie / Nie wiem, the duo
 * „Piątka”, the first six skies, four graffiti) or earned (titles – src/web/titles.js). Hammer+ features that are no thing
 * of the catalogue (themes, own menu backgrounds…) stay Hammer+ features; Kreator peleryny and a cape from the player's
 * own picture are both: always in Hammer+, and sold for młotki to who has none (FEATURES).
 *
 * A limited edition (src/web/limited.js) is never in the set, whatever the switches say: Hammer+ only lends its set, and
 * a thing that can no longer be bought must not leave with it. The panel refuses the switch and offers to take a thing
 * out when its edition is set (shop.setLimited).
 *
 * Kept in the shop's data (store.shop()): plusSet { '<kind>/<id>': true | false } – only the things that differ from
 * the default, so a later default reaches every thing the owner never touched – and plusPercent, what a player with
 * Hammer+ saves on everything the catalogue sells (default 50, 0–90).
 *
 * The launcher keeps the same default (hammer-launcher/src/main/plusset.js – its test/plusset.test.js compares
 * them) for a start without a connection; the website's answer (GET /api/launcher/items → `plusSet`, `plusPercent`)
 * wins once it is there.
 */

const store = require('./store');
const limited = require('./limited');

/** The default set: '<kind>/<id>' – kind as the catalogue names it (an item skin's kind is its slot). */
const DEFAULT_KEYS = Object.freeze([
  'cape/gold', 'cape/royal', 'cape/frost', 'cape/crimson',
  'wings/angel', 'wings/dragon', 'wings/butterfly', 'wings/phoenix',
  'halo/halo', 'halo/halofrost', 'halo/halofire', 'halo/halorainbow',
  'hat/crown', 'hat/tophat', 'hat/santa', 'hat/wizard',
  'pet/fox', 'pet/babydragon', 'pet/ghost', 'pet/bee',
  'trail/sparkle', 'trail/flame', 'trail/hearts', 'trail/snow',
  // the wardrobe: the first four of each of its kinds
  'shirt/hoodie', 'shirt/suit', 'shirt/leather', 'shirt/tracksuit',
  'pants/jeans', 'pants/joggers', 'pants/camo', 'pants/shorts',
  'shoes/sneakers', 'shoes/boots', 'shoes/goldshoes', 'shoes/neonkicks',
  'hands/mittens', 'hands/boxinggloves', 'hands/goldbracelets', 'hands/cybergauntlets',
  'neck/scarf', 'neck/goldchain', 'neck/tie', 'neck/bowtie',
  'face/glasses', 'face/sunglasses', 'face/ninjamask', 'face/bandana',
  'back/backpack', 'back/katana', 'back/jetpack', 'back/backguitar',
  'aura/magiccircle', 'aura/stars', 'aura/planets', 'aura/bubble',
  'emote/wave', 'emote/dance', 'emote/clap', 'emote/cheer',
  'sword/sword_hammer', 'sword/sword_fire', 'sword/sword_ice', 'sword/sword_neon',
  'pickaxe/pickaxe_hammer', 'pickaxe/pickaxe_fire', 'pickaxe/pickaxe_ice', 'pickaxe/pickaxe_neon',
  'bow/bow_hammer', 'bow/bow_fire', 'bow/bow_ice', 'bow/bow_neon',
  // launcher 2.0.6: a shield, an axe, a trident, titles, entrances and graffiti – the first four of each
  'shield/shield_hammer', 'shield/shield_fire', 'shield/shield_ice', 'shield/shield_neon',
  'axe/axe_hammer', 'axe/axe_fire', 'axe/axe_ice', 'axe/axe_neon',
  'trident/trident_hammer', 'trident/trident_fire', 'trident/trident_ice', 'trident/trident_neon',
  'title/title_pvpking', 'title/title_builder', 'title/title_legend', 'title/title_boss',
  'entrance/entrance_lightning', 'entrance/entrance_portal', 'entrance/entrance_fireworks', 'entrance/entrance_confetti',
  'spray/spray_crown', 'spray/spray_flame', 'spray/spray_skull', 'spray/spray_dragon',
]);
const DEFAULT = new Set(DEFAULT_KEYS);
/** Kinds Hammer+ gives whole, whatever the switches say: the skies (a part of Hammer Client, not sold in the Sklep). */
const ALWAYS = Object.freeze(['sky']);
/**
 * Features of Hammer+ the Sklep also sells one by one (the owner, 23 December: „tylko z Hammer+ albo za 500 młotków”):
 * the cape designer and a cape from one's own picture. Always in Hammer+, no switch; not listed in the set's shape – a
 * launcher gives them with Hammer+ by itself.
 */
const FEATURES = Object.freeze(['cape/design', 'cape/custom']);
const always = (key) => FEATURES.includes(key) || ALWAYS.includes(String(key).split('/')[0]);
/** What a player with Hammer+ saves on the catalogue (percent) until the owner sets another number. */
const PERCENT = 50;
const MAX_PERCENT = 90;
/** The lists of the launcher's and the mod's `unlocked` shape, by the catalogue's kind. */
const SHAPE = Object.freeze({
  cape: 'capes', wings: 'wings', halo: 'halo', hat: 'hat', pet: 'pet', trail: 'trail', emote: 'emotes', sky: 'skies', sword: 'sword', pickaxe: 'pickaxe', bow: 'bow',
  shield: 'shield', axe: 'axe', trident: 'trident', title: 'title', entrance: 'entrance', spray: 'spray',
  shirt: 'shirt', pants: 'pants', shoes: 'shoes', hands: 'hands', neck: 'neck', face: 'face', back: 'back', aura: 'aura',
});

const data = () => store.shop(false);
const overrides = () => {
  const o = data().plusSet;
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
};

/** Is this thing ('<kind>/<id>') free with an active Hammer+ now? */
function covers(key) {
  if (always(key)) return true;
  if (limited.isLimited(key)) return false;
  const o = overrides();
  return Object.hasOwn(o, key) && typeof o[key] === 'boolean' ? o[key] : DEFAULT.has(key);
}
/** The same by slot and id, as the look and the emotes name them ('halo' for any halo style, 'emote' for an emote). */
const coversSlot = (slot, id) => Boolean(id) && covers(`${slot}/${id}`);
/** Is it in the default set (the panel shows which switches the owner moved)? */
const byDefault = (key) => DEFAULT.has(key) || FEATURES.includes(key);

/** The percent a player with Hammer+ saves on the catalogue (0 = none). */
function percent() {
  const p = data().plusPercent;
  return Number.isInteger(p) && p >= 0 && p <= MAX_PERCENT ? p : PERCENT;
}

/**
 * The set now in the `unlocked` shape of the launcher and Hammer Client: { capes, wings, halo, hat, pet, trail,
 * emotes, skies, sword, pickaxe, bow, shield, axe, trident, title, entrance, spray, shirt, pants, shoes, hands, neck,
 * face, back, aura } – the keys given (the catalogue's) decide what can be in it.
 */
function unlockedShape(keys) {
  const out = Object.fromEntries(Object.values(SHAPE).map((list) => [list, []]));
  for (const key of keys) {
    const [kind, id] = key.split('/');
    if (Object.hasOwn(SHAPE, kind) && !FEATURES.includes(key) && covers(key)) out[SHAPE[kind]].push(id);
  }
  return out;
}

/**
 * The owner's switches → what is stored: { key: true | false } of the things that differ from the default. known(key):
 * is it a thing of the catalogue. Only what is given changes; a key set back to its default is dropped.
 */
function nextOverrides(changes, known) {
  const next = { ...overrides() };
  for (const [key, value] of Object.entries(Object(changes))) {
    if (FEATURES.includes(key)) {
      if (value === true) continue;
      throw Object.assign(new Error('Kreator peleryny i własna peleryna są zawsze w Hammer+.'), { status: 400 });
    }
    if (!known(key) || always(key)) throw Object.assign(new Error(`Nie ma takiej rzeczy w sklepie: ${String(key).slice(0, 40)}.`), { status: 400 });
    if (typeof value !== 'boolean') throw Object.assign(new Error('„W Hammer+”: true albo false.'), { status: 400 });
    // (the price list sends every switch at once – a limited thing's stands off there; only turning it on is refused)
    if (value && limited.isLimited(key)) throw Object.assign(new Error('Rzecz z edycją limitowaną nie może być w zestawie Hammer+ – usuń najpierw jej limit w „Edycje limitowane”.'), { status: 409 });
    if (value === DEFAULT.has(key)) delete next[key];
    else next[key] = value;
  }
  return next;
}

/**
 * Why an account may not use a thing it asked for – a Polish sentence for the 403. name: what the thing is called.
 * plus: the account's Hammer+ runs.
 */
function refusal(key, name, plus) {
  const what = name ? `„${name}”` : 'To';
  const late = limited.refusal(limited.editionOf(key), name || 'Ta rzecz'); // over, or still to come: not in the Sklep now
  if (late) return late;
  if (plus) return `${what} nie wchodzi w Hammer+ – kupisz to w Sklepie Hammer Launchera za młotki (z Hammer+ taniej).`;
  if (covers(key)) return `${what} jest w Hammer+ – wpisz swój kod w Hammer Launcherze (Sklep → „Hammer+ i młotki” → „Mam kod”) albo kup to w Sklepie za młotki.`;
  return `${what} kupisz w Sklepie Hammer Launchera za młotki.`;
}

module.exports = { DEFAULT_KEYS, ALWAYS, FEATURES, PERCENT, MAX_PERCENT, SHAPE, covers, coversSlot, byDefault, percent, unlockedShape, nextOverrides, refusal };
