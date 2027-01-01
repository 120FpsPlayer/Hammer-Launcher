'use strict';

/**
 * What an active Hammer+ lends – the one place that says it (the owner's decision, 27 December: „wszystkie kosmetyki, oprócz
 * tych rzeczy z kodami i limitowanych rzeczy i tytułów … i to zostaje tylko dopóki masz ten Hammer+ aktywny”): every look of
 * the catalogue – every cape (moving ones too), wings, the whole wardrobe, item skins, emotes (for two as well),
 * entrances, ways of walking, poses, graffiti – while Hammer+ runs, „Hammer+ na zawsze” included.
 *
 * Never in it, whatever the switches say:
 *   · titles – they all cost młotki, also with Hammer+ (the earned ones and „CEO” have their own ways: src/web/titles.js).
 *     The one exception is the title „Hammer+” (PLUS_TITLES): it is nothing but Hammer+'s, so always in it, without a switch;
 *   · a limited edition (src/web/limited.js) – what Hammer+ only lends would leave with it and could not be bought any more;
 *   · the things of a season (src/web/seasonthings.js) – won in their month, or put into the Sklep by the owner;
 *   · items on a code – they are no things of the catalogue.
 *
 * Skies are not things of the Sklep (the owner, 18 December: „niebo to jest część klienta, a nie kosmetyków”): Hammer+
 * says yes to every sky (ALWAYS – no switch, no price). Since 30 December every sky is free for everybody anyway (Hammer
 * Client 3.0.5); the list only goes on for launchers and clients from before that.
 *
 * What stays whatever the set says: what an account owns (bought in the Sklep – also while Hammer+ ran: „Zostaw na
 * zawsze” –, an item on a code, a prize, a season – codes.ownedBy) and what is free for everybody (the capes Hammer and
 * Żar, the emotes Tak / Nie / Nie wiem, the duo „Piątka”, the first six skies, four graffiti). Hammer+ features that are
 * no thing of the catalogue (themes, own menu backgrounds…) stay Hammer+ features; Kreator peleryny and a cape from the
 * player's own picture are both: always in Hammer+, and sold for młotki to who has none (FEATURES).
 *
 * The owner can still take a single thing out in /admin → „Sklep” (the switch „W Hammer+” beside it). Kept in the shop's
 * data (store.shop()): plusSet { '<kind>/<id>': true | false } – only the things that differ from the default, so a later
 * default reaches every thing the owner never touched – and plusPercent, what a player with Hammer+ saves on everything the
 * catalogue sells (default 50, 0–90).
 *
 * The launcher keeps the same default (hammer-launcher/src/main/plusset.js – its test/plusset.test.js reads DEFAULT_KEYS
 * below and compares) for a start without a connection; the website's answer (GET /api/launcher/items → `plusSet`,
 * `plusPercent`) wins once it is there.
 */

const store = require('./store');
const limited = require('./limited');
const { seasonOf } = require('./seasonthings');

/**
 * The default set: '<kind>/<id>' – kind as the catalogue names it (an item skin's kind is its slot). Written out, not
 * worked out: the launcher and the mod compare their own lists with it. test/plusset.test.js says when a new thing of the
 * catalogue is missing here.
 */
const DEFAULT_KEYS = Object.freeze([
  'cape/gold', 'cape/royal', 'cape/frost', 'cape/crimson', 'cape/flame', 'cape/sparks', 'cape/waves', 'cape/aurora', 'cape/galaxy', 'cape/redsun', 'cape/synthwave',
  'cape/nightpeaks', 'cape/mistwood', 'cape/sakura', 'cape/planets', 'cape/dragoneye', 'cape/ace', 'cape/crest', 'cape/pirate', 'cape/whitered', 'cape/circuit',
  'cape/camo', 'cape/honey', 'cape/watermelon', 'cape/crystal', 'cape/pixelhearts', 'cape/sweater', 'cape/paintdrip', 'cape/panda', 'cape/pumpkin', 'cape/goldwings',
  'cape/arcade', 'cape/kitty', 'cape/rose', 'cape/lava', 'cape/digital', 'cape/winternight', 'cape/storm', 'cape/portal', 'cape/rainbow', 'cape/neoncity', 'cape/reef',
  'cape/equalizer', 'cape/fireworks',
  'cape/dragonfire', 'cape/jadedragon', 'cape/ronin', 'cape/blackhole', 'cape/wolfmoon', 'cape/nightexpress', 'cape/clockwork', 'cape/koipond', 'cape/skyisland', 'cape/stainedglass', 'cape/crystalcave', 'cape/spellbook',
  'wings/angel', 'wings/dragon', 'wings/butterfly', 'wings/phoenix', 'wings/icewings', 'wings/batwings', 'wings/fairy', 'wings/mech', 'wings/galaxy', 'wings/dragonfly',
  'wings/leafwings', 'wings/crystalwings', 'wings/bonewings', 'wings/pixelwings', 'wings/cloudwings', 'wings/blackwings',
  'wings/demonwings', 'wings/seraphwings', 'wings/isiswings', 'wings/steamwings',
  'halo/halo', 'halo/halofrost', 'halo/halofire', 'halo/halorainbow', 'halo/halovoid', 'halo/haloneon', 'halo/halonature', 'halo/halostar', 'halo/halocandy',
  'halo/haloroyal', 'halo/halocyber', 'halo/haloheart',
  'halo/halodragon', 'halo/haloclock',
  'halo/halosun', 'halo/haloblackhole', 'halo/halosakura', 'halo/halopixel',
  'hat/crown', 'hat/tophat', 'hat/santa', 'hat/wizard', 'hat/viking', 'hat/headphones', 'hat/catears', 'hat/devilhorns', 'hat/partyhat', 'hat/cap', 'hat/flowercrown',
  'hat/strawhat', 'hat/astronaut', 'hat/bunnyears', 'hat/pirate', 'hat/chef', 'hat/cowboy', 'hat/beanie', 'hat/propeller', 'hat/mushroom', 'hat/knighthelm', 'hat/kabuto',
  'hat/beret', 'hat/unicornhorn', 'hat/dinohood', 'hat/froghat', 'hat/cakehat', 'hat/antlers', 'hat/ushanka', 'hat/hardhat', 'hat/tvhead', 'hat/sombrero',
  'hat/dragonskull', 'hat/ravencrown', 'hat/crystalcrown', 'hat/jester', 'hat/cyberhood', 'hat/octohat', 'hat/volcano', 'hat/pharaoh',
  'hat/aviator', 'hat/wolfhood', 'hat/spartan', 'hat/ramhorns',
  'pet/fox', 'pet/babydragon', 'pet/ghost', 'pet/bee', 'pet/minihammer', 'pet/cat', 'pet/dog', 'pet/panda', 'pet/penguin', 'pet/owl', 'pet/axolotl', 'pet/slime',
  'pet/robot', 'pet/turtle', 'pet/bat', 'pet/bunny', 'pet/duck', 'pet/hedgehog', 'pet/parrot', 'pet/unicorn', 'pet/ufo', 'pet/snowman', 'pet/frog', 'pet/capybara',
  'pet/jellyfish',
  'pet/redpanda', 'pet/griffin', 'pet/golem', 'pet/octopus', 'pet/gloomling', 'pet/bluephoenix',
  'pet/cerberus', 'pet/clockowl', 'pet/scarab', 'pet/astrocat', 'pet/mimic', 'pet/mushroomling',
  'trail/sparkle', 'trail/flame', 'trail/hearts', 'trail/snow', 'trail/rainbow', 'trail/notes', 'trail/electric', 'trail/magic', 'trail/cherry', 'trail/stardust',
  'trail/souls', 'trail/leaves', 'trail/fireflies', 'trail/shadow', 'trail/ocean', 'trail/toxic',
  'shirt/hoodie', 'shirt/suit', 'shirt/leather', 'shirt/tracksuit', 'shirt/kimono', 'shirt/spacesuit', 'shirt/xmassweater', 'shirt/tshirt', 'shirt/jersey',
  'shirt/neonvest', 'shirt/flannel', 'shirt/puffer', 'shirt/knightarmor', 'shirt/samuraiarmor', 'shirt/piratecoat', 'shirt/varsity', 'shirt/basketball',
  'shirt/cybersuit', 'shirt/labcoat', 'shirt/hawaiian', 'shirt/wizardrobe', 'shirt/racing', 'shirt/skeletonhoodie', 'shirt/candysweater',
  'shirt/ninjagarb', 'shirt/dragonmail', 'shirt/royalcoat', 'shirt/streetjacket',
  'pants/jeans', 'pants/joggers', 'pants/camo', 'pants/shorts', 'pants/suitpants', 'pants/trackpants', 'pants/rippedjeans', 'pants/spacepants', 'pants/hakama',
  'pants/neonpants', 'pants/knightlegs', 'pants/samurailegs', 'pants/piratepants', 'pants/basketshorts', 'pants/cyberpants', 'pants/racingpants', 'pants/plaidpants',
  'pants/wizardpants',
  'pants/ninjapants', 'pants/dragonlegs', 'pants/streetcargo',
  'shoes/sneakers', 'shoes/boots', 'shoes/goldshoes', 'shoes/neonkicks', 'shoes/bunnyslippers', 'shoes/wingedshoes', 'shoes/knightboots', 'shoes/samuraisandals',
  'shoes/pirateboots', 'shoes/basketshoes', 'shoes/cyberboots', 'shoes/cowboyboots', 'shoes/flipflops', 'shoes/rocketboots',
  'shoes/tabi', 'shoes/dragonboots', 'shoes/highkicks',
  'shoes/rollerskates', 'shoes/pawslippers', 'shoes/demonhooves',
  'hands/mittens', 'hands/boxinggloves', 'hands/goldbracelets', 'hands/cybergauntlets', 'hands/knightgauntlets', 'hands/studbands', 'hands/fingerless', 'hands/watch',
  'hands/ninjabracers', 'hands/dragonclaws',
  'hands/demonfists', 'hands/steamglove', 'hands/rabands', 'hands/catpaws', 'hands/stormgauntlets', 'hands/lightgauntlets',
  'neck/scarf', 'neck/goldchain', 'neck/tie', 'neck/bowtie', 'neck/kerchief', 'neck/medal', 'neck/neckphones', 'neck/lei',
  'neck/eyeamulet', 'neck/snake',
  'neck/spikedcollar', 'neck/pharaohcollar', 'neck/wolfpelt', 'neck/pocketwatch', 'neck/monkbeads',
  'face/glasses', 'face/sunglasses', 'face/ninjamask', 'face/bandana', 'face/eyepatch', 'face/cybervisor', 'face/respirator', 'face/monocle', 'face/skigoggles',
  'face/glasses3d', 'face/heartglasses', 'face/onimask', 'face/beard', 'face/vrheadset',
  'face/kitsune', 'face/skullmask', 'face/ledmask',
  'face/anubis', 'face/pixelshades', 'face/plaguemask',
  'back/backpack', 'back/katana', 'back/jetpack', 'back/backguitar', 'back/quiver', 'back/backshield', 'back/turtleshell', 'back/balloons', 'back/skateboard',
  'back/teddy', 'back/banner', 'back/anchor', 'back/boombox', 'back/battleaxe',
  'back/twinblades', 'back/soulscythe', 'back/dragonegg', 'back/aquarium',
  'back/stormhammer', 'back/parasol', 'back/steamengine', 'back/arcade',
  'aura/magiccircle', 'aura/stars', 'aura/planets', 'aura/bubble', 'aura/lanterns', 'aura/firering', 'aura/energyrings', 'aura/stormcloud', 'aura/heartaura',
  'aura/blizzard', 'aura/butterflies', 'aura/musicaura',
  'aura/spiritdragon', 'aura/swordstorm', 'aura/lotus',
  'aura/hellgate', 'aura/gears', 'aura/koipond', 'aura/runestones',
  'elytra/elytra_dragon', 'elytra/elytra_angel', 'elytra/elytra_hussar', 'elytra/elytra_butterfly', 'elytra/elytra_galaxy', 'elytra/elytra_fire', 'elytra/elytra_ice', 'elytra/elytra_neon', 'elytra/elytra_mech', 'elytra/elytra_sakura',
  'elytra/elytra_demon', 'elytra/elytra_isis', 'elytra/elytra_canvas', 'elytra/elytra_glass',
  'boat/boat_drakkar', 'boat/boat_duck', 'boat/boat_flamingo', 'boat/boat_shark', 'boat/boat_gondola', 'boat/boat_pirate', 'boat/boat_rocket', 'boat/boat_icedragon',
  'boat/boat_bathtub', 'boat/boat_steamer',
  'horse/horse_knight', 'horse/horse_dragon', 'horse/horse_pegasus', 'horse/horse_royal', 'horse/horse_neon', 'horse/horse_travel', 'horse/horse_winter', 'horse/horse_sakura',
  'horse/horse_hell', 'horse/horse_steam',
  'emote/wave', 'emote/dance', 'emote/clap', 'emote/cheer', 'emote/bow', 'emote/facepalm', 'emote/point', 'emote/dab', 'emote/floss', 'emote/robot', 'emote/guitar',
  'emote/zombie', 'emote/salute', 'emote/tpose', 'emote/laugh', 'emote/cry', 'emote/kick', 'emote/think', 'emote/boxing', 'emote/jacks', 'emote/chicken', 'emote/backflip', 'emote/breakdance', 'emote/hero', 'emote/meditate', 'emote/dj', 'emote/rich', 'emote/trophy', 'emote/boom', 'emote/magic', 'emote/trumpet', 'emote/drums', 'emote/hug',
  'emote/duodance', 'emote/teamwave', 'emote/teamdance', 'emote/teamband', 'emote/teamcamp',
  'sword/sword_hammer', 'sword/sword_fire', 'sword/sword_ice', 'sword/sword_neon', 'sword/sword_emerald', 'sword/sword_cosmic', 'sword/sword_vampire', 'sword/sword_sakura', 'sword/sword_dragon', 'sword/sword_bone',
  'pickaxe/pickaxe_hammer', 'pickaxe/pickaxe_fire', 'pickaxe/pickaxe_ice', 'pickaxe/pickaxe_neon', 'pickaxe/pickaxe_emerald', 'pickaxe/pickaxe_cosmic', 'pickaxe/pickaxe_vampire', 'pickaxe/pickaxe_sakura', 'pickaxe/pickaxe_dragon', 'pickaxe/pickaxe_bone',
  'bow/bow_hammer', 'bow/bow_fire', 'bow/bow_ice', 'bow/bow_neon', 'bow/bow_emerald', 'bow/bow_cosmic', 'bow/bow_vampire', 'bow/bow_sakura', 'bow/bow_dragon', 'bow/bow_bone',
  'shield/shield_hammer', 'shield/shield_fire', 'shield/shield_ice', 'shield/shield_neon', 'shield/shield_emerald', 'shield/shield_cosmic', 'shield/shield_vampire', 'shield/shield_sakura', 'shield/shield_dragon', 'shield/shield_bone',
  'axe/axe_hammer', 'axe/axe_fire', 'axe/axe_ice', 'axe/axe_neon', 'axe/axe_emerald', 'axe/axe_cosmic', 'axe/axe_vampire', 'axe/axe_sakura', 'axe/axe_dragon', 'axe/axe_bone',
  'trident/trident_hammer', 'trident/trident_fire', 'trident/trident_ice', 'trident/trident_neon', 'trident/trident_emerald', 'trident/trident_cosmic', 'trident/trident_vampire', 'trident/trident_sakura', 'trident/trident_dragon', 'trident/trident_bone',
  'rod/rod_hammer', 'rod/rod_fire', 'rod/rod_ice', 'rod/rod_neon', 'rod/rod_emerald', 'rod/rod_cosmic', 'rod/rod_vampire', 'rod/rod_sakura', 'rod/rod_dragon', 'rod/rod_bone',
  'entrance/entrance_lightning', 'entrance/entrance_portal', 'entrance/entrance_fireworks', 'entrance/entrance_confetti', 'entrance/entrance_hammerfall',
  'entrance/entrance_meteor', 'entrance/entrance_smoke', 'entrance/entrance_beam', 'entrance/entrance_blossom', 'entrance/entrance_iceburst',
  'entrance/entrance_firepillar', 'entrance/entrance_glitch',
  'walk/walk_ninja', 'walk/walk_king', 'walk/walk_zombie', 'walk/walk_cool', 'walk/walk_robot', 'walk/walk_tiptoe', 'walk/walk_skip', 'walk/walk_soldier',
  'walk/walk_penguin', 'walk/walk_plane',
  'pose/pose_crossed', 'pose/pose_relax', 'pose/pose_back', 'pose/pose_think', 'pose/pose_guard', 'pose/pose_beat', 'pose/pose_salute', 'pose/pose_shy',
  'spray/spray_crown', 'spray/spray_flame', 'spray/spray_skull', 'spray/spray_dragon', 'spray/spray_heart', 'spray/spray_bolt', 'spray/spray_swords', 'spray/spray_ghost',
  'spray/spray_alien', 'spray/spray_rocket', 'spray/spray_pizza', 'spray/spray_rose', 'spray/spray_eye', 'spray/spray_bigwave', 'spray/spray_wolf', 'spray/spray_kitty',
  'spray/spray_duck', 'spray/spray_lol', 'spray/spray_rip', 'spray/spray_boom',
  'spray/spray_samurai', 'spray/spray_dragonring', 'spray/spray_shark', 'spray/spray_fireskull', 'spray/spray_astronaut', 'spray/spray_robot', 'spray/spray_stormwolf', 'spray/spray_can', 'spray/spray_dagger', 'spray/spray_tntcube', 'spray/spray_mushking', 'spray/spray_catmask', 'spray/spray_diamondhand', 'spray/spray_wow', 'spray/spray_koi',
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
/** The title „Hammer+” – codes.PLUS_TITLES as keys. */
const PLUS_TITLES = Object.freeze(['title/title_plus']);
const always = (key) => FEATURES.includes(key) || PLUS_TITLES.includes(key) || ALWAYS.includes(String(key).split('/')[0]);
/** What Hammer+ never lends: a title („tytuły kosztują wszystkie”) and the things of a season. */
const never = (key) => String(key).startsWith('title/') || seasonOf(key) !== null;
/** What a player with Hammer+ saves on the catalogue (percent) until the owner sets another number. */
const PERCENT = 50;
const MAX_PERCENT = 90;
/** The lists of the launcher's and the mod's `unlocked` shape, by the catalogue's kind. */
const SHAPE = Object.freeze({
  cape: 'capes', wings: 'wings', halo: 'halo', hat: 'hat', pet: 'pet', trail: 'trail', emote: 'emotes', sky: 'skies', sword: 'sword', pickaxe: 'pickaxe', bow: 'bow',
  shield: 'shield', axe: 'axe', trident: 'trident', rod: 'rod', elytra: 'elytra', boat: 'boat', horse: 'horse', title: 'title', entrance: 'entrance', walk: 'walk', pose: 'pose', spray: 'spray',
  shirt: 'shirt', pants: 'pants', shoes: 'shoes', hands: 'hands', neck: 'neck', face: 'face', back: 'back', aura: 'aura',
});

const data = () => store.shop(false);
const overrides = () => {
  const o = data().plusSet;
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
};

/** Does an active Hammer+ lend this thing ('<kind>/<id>') now? */
function covers(key) {
  if (always(key)) return true;
  if (never(key) || limited.isLimited(key)) return false;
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
 * emotes, skies, sword, pickaxe, bow, shield, axe, trident, rod, elytra, boat, horse, title, entrance, walk, pose, spray, shirt, pants, shoes, hands, neck,
 * face, back, aura } – the keys given (the catalogue's) decide what can be in it.
 */
function unlockedShape(keys) {
  const out = Object.fromEntries(Object.values(SHAPE).map((list) => [list, []]));
  for (const key of keys) {
    const [kind, id] = key.split('/');
    if (Object.hasOwn(SHAPE, kind) && !FEATURES.includes(key) && covers(key)) out[SHAPE[kind]].push(id);
  }
  // (no thing of the catalogue, so never among the keys)
  for (const key of PLUS_TITLES) if (!out.title.includes(key.slice(6))) out.title.push(key.slice(6));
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
    if (value === true && never(key)) throw Object.assign(new Error('Tytuły zawsze kosztują młotki – także z Hammer+. Nie da się ich dodać do Hammer+.'), { status: 409 });
    if (typeof value !== 'boolean') throw Object.assign(new Error('„W Hammer+”: true albo false.'), { status: 400 });
    // (the price list sends every switch at once – a limited thing's stands off there and that changes nothing: without the
    // limit it is what it was; only turning it on is refused)
    if (!value && limited.isLimited(key)) continue;
    if (limited.isLimited(key)) throw Object.assign(new Error('Rzecz z edycją limitowaną nie może być w Hammer+ – usuń najpierw jej limit w „Edycje limitowane”.'), { status: 409 });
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
  if (seasonOf(key)) return require('./seasons').refusal(key); // (asked late: seasons.js needs the shop, the shop this file)
  const late = limited.refusal(limited.editionOf(key), name || 'Ta rzecz'); // over, or still to come: not in the Sklep now
  if (late) return late;
  if (PLUS_TITLES.includes(key)) return 'Tytuł „Hammer+” nosi się tylko z włączonym Hammer+ – nie da się go kupić osobno.';
  if (String(key).startsWith('title/')) return `${what} to tytuł – tytuły kupuje się w Sklepie Hammer Launchera za młotki, także z Hammer+.`;
  if (plus) return `${what} nie wchodzi w Hammer+ – kupisz to w Sklepie Hammer Launchera za młotki (z Hammer+ taniej).`;
  if (covers(key)) return `${what} jest w Hammer+ – wpisz swój kod w Hammer Launcherze (Sklep → „Hammer+ i młotki” → „Mam kod”) albo kup to w Sklepie za młotki.`;
  return `${what} kupisz w Sklepie Hammer Launchera za młotki.`;
}

module.exports = { DEFAULT_KEYS, ALWAYS, FEATURES, PLUS_TITLES, never, PERCENT, MAX_PERCENT, SHAPE, covers, coversSlot, byDefault, percent, unlockedShape, nextOverrides, refusal };
