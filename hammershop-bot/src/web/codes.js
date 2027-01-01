'use strict';

/**
 * „Kody” (Hammer Launcher's site) – two kinds of codes the owner makes in the admin panel (tab „Kody”) or with Hammer AI:
 *
 * 1. Kody promocyjne and kody twórców – a discount on Hammer+ bought on the website and on packs of młotki bought in
 *    the launcher's „Sklep”. The buyer types the code in the „Dla którego konta Minecraft?” window (the page shows the
 *    new total: POST /api/shop/plus/promo, charged by POST /api/shop/checkout { kind: 'plus', …, promo }) or in the
 *    launcher's „Sklep” → „Hammer+ i młotki” (POST /api/launcher/shop/promo, charged by shop/checkout { pack, promo }). A creator
 *    code is the same thing given to one creator / streamer, and it always works on everything – every plan, every pack,
 *    every offer, and „Wspieraj twórcę” in the launcher's Sklep (everywhere(); a name, the Discord account picked by nick, their TikTok,
 *    Twitch, Kick and YouTube, their Minecraft account): the panel shows how many bought with it and for how much, and
 *    the bot sends the creator the code's details by DM – and a short note after each purchase
 *    (src/features/creatorCodes.js). A creator code may also pay its creator młotki 🔨 for every purchase made with it
 *    (reward – src/web/shop.js rewardCreator puts them in the wallet of the creator's Minecraft account).
 *
 *    promo = { code, kind ('promo' | 'creator'), percent (1–90 – a new code is always a percentage), amount | null (a fixed
 *      discount in the smallest currency unit – only codes made before; they keep working),
 *      percents { plans { <plan id>: 1–90 }, packs { <pack id>: 1–90 } } (a product's own percent – only for products
 *      the code works on; a product without one gets the code's main discount; missing: a code made before),
 *      maxUses | null, oncePerPerson, firstOnly (only a first purchase of that kind), expiresAt (ms) | null,
 *      plus (works on Hammer+; missing = true), plans [plan ids – empty: every plan],
 *      hammers (works on packs of młotki; missing = false – codes made before the shop), packs [pack ids – empty: every pack],
 *      offers (works on the offers and subscriptions of src/web/offers.js; missing = false), offerIds [offer ids – empty:
 *      every offer] – a subscription keeps the price with the code for as long as it runs (percents.offers: an offer's own),
 *      reward { type: 'fixed', value (młotki per purchase) } | { type: 'percent', value (1–100: that part of what the
 *      buyer paid, one młotek for each smallest currency unit – 100 🔨 a złoty) } | null (creator codes only),
 *      creator { name, discordId | null, discordName | null, mc | null, nick | null (the Minecraft account the reward
 *      goes to), streams { tiktok, twitch, kick, youtube – each a channel name or null }, told { at, ok } (the last
 *      details DM) | null } | null,
 *      note, active,
 *      support { buys, hammers, last, days { 'YYYY-MM-DD': { buys, hammers } } } (creator codes: purchases with młotki in the launcher's Sklep made while a player
 *      supported the code with „Wspieraj twórcę”, and the młotki its creator got for them – src/web/shop.js supportReward),
 *      uses [{ userId (a Discord id, or 'mc:<uuid>' for a pack bought in the launcher), orderId, at, amount (paid),
 *      discount, what ('plus' | 'hammers' | 'offer'), reward? (młotki the creator got) }], createdAt, createdBy }
 *
 *    A use is written when the order is paid (recordUse); until then an open payment page (a pending order younger than
 *    HOLD_MS) holds its code, so two buyers cannot both take its last use – nor one buyer take it on two pages.
 *
 * 2. Przedmioty na kod – cosmetics a player gets by typing a code in Hammer Launcher (Szafa → „Mam kod”): a cape made
 *    from a picture (Hammer Client downloads it: GET /api/launcher/items/<key>.png), a skin (it goes into the launcher's
 *    skin library), or anything the launcher has – a title over the nickname, an entrance, a graffiti, clothes, wings, a pet, an
 *    item skin, a cape, an emote… (UNLOCKS, UNLOCK_EMOTES) – unlocked without Hammer+, with limits on who and how many.
 *
 *    item = { id (10 hex), code, name, description, type ('cape' | 'skin' | 'cosmetic' | 'emote'),
 *      picture { file, hash, width, height } (cape, skin), variant ('classic' | 'slim', skin),
 *      ref { slot (a key of UNLOCKS: 'cape', 'wings', 'shirt', 'sword', 'title', 'entrance', 'spray'…), id } (cosmetic),
 *      emote (id, emote),
 *      og (an „OG” badge), maxPeople | null, plusOnly, nicks [only these Minecraft accounts, lower case] , startsAt (ms:
 *      nobody gets it before) | null, expiresAt (ms: the last moment it can be got, by the code and in the Sklep – after
 *      it only who has it has it; src/web/limited.js) | null, days (how long the item stays after redeeming) | null = forever, active,
 *      price (młotki 🔨 – the item is also sold in the launcher's „Sklep”, src/web/shop.js) | null = only on the code,
 *      owners [{ mc, nick, at, n (the serial number), until (ms) | null, shop? (bought with młotki) }], createdAt,
 *      createdBy }
 *
 * The codes of both kinds share one namespace (a code means one thing). The pictures are files in data/items/.
 *
 * What an account holds is always asked through ownedBy(mc): the items of the codes it redeemed, the ones it bought in
 * „Sklep”, and whatever another part of the site adds as a source (addSource – the shop's own catalogue: single Hammer+
 * cosmetics, emotes and trails bought with młotki – and skies bought before they left the Sklep on 18 December – as
 * items that live in no list).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../lib/db');
const store = require('./store');
const limited = require('./limited'); // „Edycja limitowana”: until when a thing can be got
const seasonThings = require('./seasonthings'); // what can only be won in one season – at the end of the lists below

const CODE = /^[A-Z0-9_-]{4,24}$/;
const PROMO_KINDS = ['promo', 'creator'];
/** A creator's channels, in the order the panel shows them. */
const CREATOR_PLATFORMS = ['tiktok', 'twitch', 'kick', 'youtube'];
const ITEM_TYPES = ['cape', 'skin', 'cosmetic', 'emote'];
const THINGS = ['cosmetic', 'emote']; // what the launcher has already – picked from a list, no picture of one's own
const MAX_PROMOS = 300;
const MAX_ITEMS = 200;
const MAX_OWNERS = 100_000;
const HOLD_MS = 3 * 3600_000; // as long as the site still asks Stripe about an open payment page (server.js recheckPending)
const MAX_DAYS = 36_500;
const MAX_PRICE = 1_000_000; // młotki
const REWARD_TYPES = ['fixed', 'percent'];
const MAX_REWARD = 100_000; // młotki for one purchase
const SUPPORT_DAYS_KEPT = 60; // „Wspieraj twórcę” day by day on a creator code
const MC = /^[0-9a-f]{32}$/;
const PICTURE_LIMIT = 256 * 1024;
const DAY = 86_400_000;
/** Item ids + the start of the picture's hash: a new picture is a new address, so it can be cached for good. */
const KEY = /^([0-9a-f]{10})([0-9a-f]{6})$/;

/**
 * Every look by its slot – the same lists as the launcher API (src/web/launcher.js) and the mod. A code may unlock any of
 * them but the ones of a season (src/web/seasonthings.js – added at the end of each list; itemFields refuses them).
 */
const UNLOCKS = seasonThings.withIds({
  cape: ['gold', 'royal', 'frost', 'crimson', 'flame', 'sparks', 'waves', 'aurora', 'galaxy',
    // „Peleryny 2”: still ones, then the moving ones (launcher 2.0.6)
    'redsun', 'synthwave', 'nightpeaks', 'mistwood', 'sakura', 'planets', 'dragoneye', 'ace', 'crest', 'pirate', 'whitered', 'circuit', 'camo', 'honey', 'watermelon',
    'crystal', 'pixelhearts', 'sweater', 'paintdrip', 'panda', 'pumpkin', 'goldwings', 'arcade', 'kitty', 'rose',
    'lava', 'digital', 'winternight', 'storm', 'portal', 'rainbow', 'neoncity', 'reef', 'equalizer', 'fireworks',
    'dragonfire', 'jadedragon', 'ronin', 'blackhole', 'wolfmoon', 'nightexpress', 'clockwork', 'koipond', 'skyisland', 'stainedglass', 'crystalcave', 'spellbook',
    // no pictures but the right to wear one's own: the cape designer and a cape from one's own picture (Hammer+ or bought)
    'design', 'custom',
  ],
  wings: ['angel', 'dragon', 'butterfly', 'phoenix', 'icewings', 'batwings', 'fairy', 'mech', 'galaxy',
    'dragonfly', 'leafwings', 'crystalwings', 'bonewings', 'pixelwings', 'cloudwings', 'blackwings',
    'demonwings', 'seraphwings', 'isiswings', 'steamwings',
  ],
  halo: ['halo', 'halofrost', 'halofire', 'halorainbow', 'halovoid', 'haloneon', 'halonature', 'halostar',
    'halocandy', 'haloroyal', 'halocyber', 'haloheart',
    'halodragon', 'haloclock',
    'halosun', 'haloblackhole', 'halosakura', 'halopixel',
  ],
  hat: ['crown', 'tophat', 'santa', 'wizard', 'viking', 'headphones', 'catears', 'devilhorns', 'partyhat', 'cap', 'flowercrown', 'strawhat', 'astronaut', 'bunnyears', 'pirate', 'chef', 'cowboy', 'beanie', 'propeller', 'mushroom',
    'knighthelm', 'kabuto', 'beret', 'unicornhorn', 'dinohood', 'froghat', 'cakehat', 'antlers', 'ushanka', 'hardhat', 'tvhead', 'sombrero',
    'dragonskull', 'ravencrown', 'crystalcrown', 'jester', 'cyberhood', 'octohat', 'volcano', 'pharaoh',
    'aviator', 'wolfhood', 'spartan', 'ramhorns',
  ],
  pet: ['fox', 'babydragon', 'ghost', 'bee', 'minihammer', 'cat', 'dog', 'panda', 'penguin', 'owl', 'axolotl', 'slime', 'robot', 'turtle', 'bat',
    'bunny', 'duck', 'hedgehog', 'parrot', 'unicorn', 'ufo', 'snowman', 'frog', 'capybara', 'jellyfish',
    'redpanda', 'griffin', 'golem', 'octopus', 'gloomling', 'bluephoenix',
    'cerberus', 'clockowl', 'scarab', 'astrocat', 'mimic', 'mushroomling',
  ],
  trail: ['sparkle', 'flame', 'hearts', 'snow', 'rainbow', 'notes', 'electric', 'magic', 'cherry', 'stardust',
    'souls', 'leaves', 'fireflies', 'shadow', 'ocean', 'toxic',
  ],
  // the wardrobe („Ubrania”, „Dodatki”, „Efekty” – hammer-client/tools/gen_wardrobe.py): clothes over the skin, things on
  // the face and the back, an aura round the player. Older Hammer Clients ignore these slots.
  shirt: ['hoodie', 'suit', 'leather', 'tracksuit', 'kimono', 'spacesuit', 'xmassweater', 'tshirt', 'jersey', 'neonvest', 'flannel', 'puffer',
    'knightarmor', 'samuraiarmor', 'piratecoat', 'varsity', 'basketball', 'cybersuit', 'labcoat', 'hawaiian', 'wizardrobe', 'racing', 'skeletonhoodie', 'candysweater',
    'ninjagarb', 'dragonmail', 'royalcoat', 'streetjacket',
  ],
  pants: ['jeans', 'joggers', 'camo', 'shorts', 'suitpants', 'trackpants', 'rippedjeans', 'spacepants', 'hakama', 'neonpants',
    'knightlegs', 'samurailegs', 'piratepants', 'basketshorts', 'cyberpants', 'racingpants', 'plaidpants', 'wizardpants',
    'ninjapants', 'dragonlegs', 'streetcargo',
  ],
  shoes: ['sneakers', 'boots', 'goldshoes', 'neonkicks', 'bunnyslippers', 'wingedshoes',
    'knightboots', 'samuraisandals', 'pirateboots', 'basketshoes', 'cyberboots', 'cowboyboots', 'flipflops', 'rocketboots',
    'tabi', 'dragonboots', 'highkicks',
    'rollerskates', 'pawslippers', 'demonhooves',
  ],
  // on the hands and round the neck (hammer-client/tools/gen_wardrobe2.py) – slots of their own, worn over a shirt
  hands: ['mittens', 'boxinggloves', 'goldbracelets', 'cybergauntlets', 'knightgauntlets', 'studbands', 'fingerless', 'watch',
    'ninjabracers', 'dragonclaws',
    'demonfists', 'steamglove', 'rabands', 'catpaws', 'stormgauntlets', 'lightgauntlets',
  ],
  neck: ['scarf', 'goldchain', 'tie', 'bowtie', 'kerchief', 'medal', 'neckphones', 'lei',
    'eyeamulet', 'snake',
    'spikedcollar', 'pharaohcollar', 'wolfpelt', 'pocketwatch', 'monkbeads',
  ],
  face: ['glasses', 'sunglasses', 'ninjamask', 'bandana', 'eyepatch', 'cybervisor',
    'respirator', 'monocle', 'skigoggles', 'glasses3d', 'heartglasses', 'onimask', 'beard', 'vrheadset',
    'kitsune', 'skullmask', 'ledmask',
    'anubis', 'pixelshades', 'plaguemask',
  ],
  back: ['backpack', 'katana', 'jetpack', 'backguitar', 'quiver', 'backshield',
    'turtleshell', 'balloons', 'skateboard', 'teddy', 'banner', 'anchor', 'boombox', 'battleaxe',
    'twinblades', 'soulscythe', 'dragonegg', 'aquarium',
    'stormhammer', 'parasol', 'steamengine', 'arcade',
  ],
  aura: ['magiccircle', 'stars', 'planets', 'bubble', 'lanterns', 'firering',
    'energyrings', 'stormcloud', 'heartaura', 'blizzard', 'butterflies', 'musicaura',
    'spiritdragon', 'swordstorm', 'lotus',
    'hellgate', 'gears', 'koipond', 'runestones',
  ],
  // item skins („Skórki przedmiotów” – Hammer Client 3.0.1, hammer-client/tools/itemskins.json): the look of a sword, pickaxe or bow
  sword: ['sword_hammer', 'sword_fire', 'sword_ice', 'sword_neon', 'sword_emerald', 'sword_cosmic', 'sword_vampire', 'sword_sakura', 'sword_dragon', 'sword_bone'],
  pickaxe: ['pickaxe_hammer', 'pickaxe_fire', 'pickaxe_ice', 'pickaxe_neon', 'pickaxe_emerald', 'pickaxe_cosmic', 'pickaxe_vampire', 'pickaxe_sakura', 'pickaxe_dragon', 'pickaxe_bone'],
  bow: ['bow_hammer', 'bow_fire', 'bow_ice', 'bow_neon', 'bow_emerald', 'bow_cosmic', 'bow_vampire', 'bow_sakura', 'bow_dragon', 'bow_bone'],
  // … and of a shield, an axe and a trident (launcher 2.0.6, Hammer Client 3.0.3)
  shield: ['shield_hammer', 'shield_fire', 'shield_ice', 'shield_neon', 'shield_emerald', 'shield_cosmic', 'shield_vampire', 'shield_sakura', 'shield_dragon', 'shield_bone'],
  axe: ['axe_hammer', 'axe_fire', 'axe_ice', 'axe_neon', 'axe_emerald', 'axe_cosmic', 'axe_vampire', 'axe_sakura', 'axe_dragon', 'axe_bone'],
  trident: ['trident_hammer', 'trident_fire', 'trident_ice', 'trident_neon', 'trident_emerald', 'trident_cosmic', 'trident_vampire', 'trident_sakura', 'trident_dragon', 'trident_bone'],
  // … and of a fishing rod (launcher 2.1.2, Hammer Client 3.0.6)
  rod: ['rod_hammer', 'rod_fire', 'rod_ice', 'rod_neon', 'rod_emerald', 'rod_cosmic', 'rod_vampire', 'rod_sakura', 'rod_dragon', 'rod_bone'],
  // „W drodze” (2.1.2): what the game draws on a player's elytra, things round their boat and on their horse
  elytra: ['elytra_dragon', 'elytra_angel', 'elytra_hussar', 'elytra_butterfly', 'elytra_galaxy', 'elytra_fire', 'elytra_ice', 'elytra_neon', 'elytra_mech', 'elytra_sakura', 'elytra_demon', 'elytra_isis', 'elytra_canvas', 'elytra_glass'],
  boat: ['boat_drakkar', 'boat_duck', 'boat_flamingo', 'boat_shark', 'boat_gondola', 'boat_pirate', 'boat_rocket', 'boat_icedragon', 'boat_bathtub', 'boat_steamer'],
  horse: ['horse_knight', 'horse_dragon', 'horse_pegasus', 'horse_royal', 'horse_neon', 'horse_travel', 'horse_winter', 'horse_sakura', 'horse_hell', 'horse_steam'],
  // a title over the nickname, as players with Hammer Client see it (2.0.6): the ones the Sklep sells, then the ones to
  // earn (EARNED_TITLES – src/web/titles.js). Never a rank of a server (admin, moderator, VIP…): nobody may be fooled.
  title: ['title_pvpking', 'title_builder', 'title_legend', 'title_boss', 'title_redstoner', 'title_miner', 'title_explorer', 'title_sniper', 'title_dragonslayer', 'title_nightowl', 'title_speedrunner', 'title_survivor',
    'title_ninja', 'title_afkmaster', 'title_millionaire', 'title_farmer', 'title_parkour', 'title_bedwars', 'title_collector', 'title_foodie',
    'title_og', 'title_regular', 'title_veteran', 'title_nolife', 'title_recruiter', 'title_photographer', 'title_champion', 'title_creator',
  ],
  // what is seen where a player joins a server (2.0.6)
  entrance: ['entrance_lightning', 'entrance_portal', 'entrance_fireworks', 'entrance_confetti', 'entrance_hammerfall', 'entrance_meteor', 'entrance_smoke', 'entrance_beam', 'entrance_blossom', 'entrance_iceburst', 'entrance_firepillar', 'entrance_glitch'],
  // how a player walks and how they stand when nothing happens (launcher 2.1.1, core/Moves.java in the mod) – looks only
  walk: ['walk_ninja', 'walk_king', 'walk_zombie', 'walk_cool', 'walk_robot', 'walk_tiptoe', 'walk_skip', 'walk_soldier', 'walk_penguin', 'walk_plane'],
  pose: ['pose_crossed', 'pose_relax', 'pose_back', 'pose_think', 'pose_guard', 'pose_beat', 'pose_salute', 'pose_shy'],
  // graffiti (2.0.6): our own designs only, put on a wall in the game – not worn. FREE_SPRAYS are for everybody and not here
  spray: ['spray_crown', 'spray_flame', 'spray_skull', 'spray_dragon', 'spray_heart', 'spray_bolt', 'spray_swords', 'spray_ghost', 'spray_alien', 'spray_rocket', 'spray_pizza', 'spray_rose', 'spray_eye', 'spray_bigwave', 'spray_wolf', 'spray_kitty', 'spray_duck', 'spray_lol', 'spray_rip', 'spray_boom',
    'spray_samurai', 'spray_dragonring', 'spray_shark', 'spray_fireskull', 'spray_astronaut', 'spray_robot', 'spray_stormwolf', 'spray_can', 'spray_dagger', 'spray_tntcube', 'spray_mushking', 'spray_catmask', 'spray_diamondhand', 'spray_wow', 'spray_koi'],
});
/** The slots of the item skins (a part of UNLOCKS): worn like cosmetics, drawn on the item in the hand. */
const ITEM_SKIN_SLOTS = Object.freeze(['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod']);
/** The slots of a style (a part of UNLOCKS): worn by id like a hat, but nothing on the figure – a title over the nickname, the entrance to a server (2.0.6), a way of walking and a pose (2.1.1). */
const STYLE_SLOTS = Object.freeze(['title', 'entrance', 'walk', 'pose']);
/** Graffiti: held like a cosmetic (slot 'spray') but never worn – picked in the game. These are everybody's (Sprays.FREE in the mod says the same). */
const FREE_SPRAYS = Object.freeze(['spray_hammer', 'spray_gg', 'spray_smile', 'spray_arrow']);
/** The titles nobody buys: earned by playing (src/web/titles.js), or handed out with a code. */
const EARNED_TITLES = Object.freeze(['title_og', 'title_regular', 'title_veteran', 'title_nolife', 'title_recruiter', 'title_photographer', 'title_champion', 'title_creator']);
/**
 * The title of the launcher's owner („CEO” – the owner, 23 December: „tylko ja mogę go mieć”). Deliberately not in UNLOCKS: no code,
 * prize, price or Hammer+ set can name it. src/web/titles.js hands it to one Minecraft account.
 */
const OWNER_TITLES = Object.freeze(['title_ceo']);
/** The title „Hammer+” (the owner, 28 December: „dla tych, którzy mają Hammer+”): worn while Hammer+ runs, never sold, given or won – not in UNLOCKS either. */
const PLUS_TITLES = Object.freeze(['title_plus']);
/** The slots of the wardrobe (a part of UNLOCKS): worn by id like wings or a hat – one thing per slot. */
const WARDROBE_SLOTS = Object.freeze(['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura']);
/** „W drodze” (launcher 2.1.2, a part of UNLOCKS): worn by id like the wardrobe, seen on the elytra, round the boat and on the horse – never reforged. */
const TRAVEL_SLOTS = Object.freeze(['elytra', 'boat', 'horse']);
/** The Hammer+ emotes played by two (Emotki w duecie) – only who invites must own one; the free „Piątka” is not here. */
const DUO_EMOTES = Object.freeze(['hug', 'duodance']);
/** Played by three to five (Hammer Client 3.0.6); the third, „Ręce na środek”, is free for everybody. */
const CREW_EMOTES = Object.freeze(['teamwave', 'teamdance', 'teamband', 'teamcamp']);
const UNLOCK_EMOTES = Object.freeze(['wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot', 'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken', 'backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic', 'trumpet', 'drums', ...DUO_EMOTES, ...CREW_EMOTES, ...seasonThings.idsOf('emote')]);
const SLOT_NAMES = {
  cape: 'Peleryna', wings: 'Skrzydła', halo: 'Aureola', hat: 'Czapka', pet: 'Zwierzak', trail: 'Smuga',
  shirt: 'Koszulka / bluza', pants: 'Spodnie', shoes: 'Buty', hands: 'Na dłonie', neck: 'Na szyję', face: 'Na twarz', back: 'Na plecy', aura: 'Aura',
  sword: 'Skórka miecza', pickaxe: 'Skórka kilofa', bow: 'Skórka łuku', shield: 'Skórka tarczy', axe: 'Skórka siekiery', trident: 'Skórka trójzębu', rod: 'Skórka wędki',
  elytra: 'Elytra', boat: 'Na łódkę', horse: 'Na konia',
  title: 'Tytuł nad nickiem', entrance: 'Wejście z efektem', walk: 'Chód', pose: 'Poza', spray: 'Graffiti',
};
/** Their Polish names – as the launcher (capes.json, cosmetics.json) and the mod (pl_pl.json) call them. */
const NAMES = seasonThings.withNames({
  cape: { gold: 'Złota', royal: 'Królewska', frost: 'Mróz', crimson: 'Karmazyn', flame: 'Płomień', sparks: 'Iskry', waves: 'Fale', aurora: 'Zorza', galaxy: 'Galaktyka',
    redsun: 'Czerwone słońce', synthwave: 'Synthwave', nightpeaks: 'Nocne szczyty', mistwood: 'Mglisty las', sakura: 'Kwitnąca wiśnia', planets: 'Planety',
    dragoneye: 'Smocze oko', ace: 'As pik', crest: 'Herb rycerza', pirate: 'Czarna bandera', whitered: 'Biało-czerwona', circuit: 'Układ scalony', camo: 'Moro',
    honey: 'Miodowa', watermelon: 'Arbuz', crystal: 'Kryształ', pixelhearts: 'Pikselowe serca', sweater: 'Zimowy sweter', paintdrip: 'Kapiąca farba', panda: 'Panda',
    pumpkin: 'Dynia', goldwings: 'Złote skrzydła', arcade: 'Automat do gier', kitty: 'Czarny kot', rose: 'Róża',
    lava: 'Lawa', digital: 'Cyfrowy deszcz', winternight: 'Zimowa noc', storm: 'Burza nad morzem', portal: 'Portal', rainbow: 'Tęczowe fale', neoncity: 'Neonowe miasto',
    reef: 'Rafa koralowa', equalizer: 'Mocny bas', fireworks: 'Fajerwerki',
    dragonfire: 'Smoczy ogień', jadedragon: 'Nefrytowy smok', ronin: 'Wędrowny samuraj', blackhole: 'Pożeracz gwiazd', wolfmoon: 'Wilczy księżyc', nightexpress: 'Nocny ekspres', clockwork: 'Serce zegara', koipond: 'Staw koi', skyisland: 'Podniebna wyspa', stainedglass: 'Witraż', crystalcave: 'Kryształowa grota', spellbook: 'Księga zaklęć',
    design: 'Kreator peleryny', custom: 'Własna peleryna z obrazka',
  },
  wings: { angel: 'Anielskie', dragon: 'Smocze', butterfly: 'Motyle', phoenix: 'Ogniste', icewings: 'Lodowe', batwings: 'Nietoperza', fairy: 'Wróżki', mech: 'Mechaniczne', galaxy: 'Galaktyczne',
    dragonfly: 'Ważki', leafwings: 'Liściaste', crystalwings: 'Kryształowe', bonewings: 'Kościane', pixelwings: 'Pikselowe', cloudwings: 'Chmurkowe', blackwings: 'Czarne',
    demonwings: 'Demoniczne', seraphwings: 'Serafina', isiswings: 'Izydy', steamwings: 'Wynalazcy',
  },
  halo: { halo: 'Złota', halofrost: 'Lodowa', halofire: 'Ognista', halorainbow: 'Tęczowa', halovoid: 'Mroczna', haloneon: 'Neonowa', halonature: 'Leśna', halostar: 'Gwiezdna',
    halocandy: 'Cukierkowa', haloroyal: 'Królewska', halocyber: 'Cyfrowa', haloheart: 'Serduszkowa',
    halodragon: 'Smocza', haloclock: 'Zegarowa',
    halosun: 'Słoneczna', haloblackhole: 'Czarna dziura', halosakura: 'Kwiaty wiśni', halopixel: 'Pikselowa',
  },
  hat: {
    crown: 'Korona', tophat: 'Cylinder', santa: 'Czapka Mikołaja', wizard: 'Kapelusz czarodzieja', viking: 'Hełm wikinga', headphones: 'Słuchawki', catears: 'Kocie uszy', devilhorns: 'Diabelskie rogi', partyhat: 'Imprezowa czapka', cap: 'Czapka z daszkiem', flowercrown: 'Wianek',
    strawhat: 'Kapelusz słomkowy', astronaut: 'Hełm astronauty', bunnyears: 'Uszy królika', pirate: 'Kapelusz pirata', chef: 'Czapka kucharza', cowboy: 'Kapelusz kowboja', beanie: 'Czapka z pomponem', propeller: 'Czapka ze śmigłem', mushroom: 'Kapelusz muchomora',
    knighthelm: 'Hełm rycerza', kabuto: 'Hełm samuraja', beret: 'Beret', unicornhorn: 'Róg jednorożca', dinohood: 'Kaptur dinozaura', froghat: 'Czapka żabka', cakehat: 'Tort na głowie', antlers: 'Rogi renifera', ushanka: 'Uszatka', hardhat: 'Kask budowlańca', tvhead: 'Telewizor na głowie', sombrero: 'Sombrero',
    dragonskull: 'Czaszka smoka', ravencrown: 'Krucza korona', crystalcrown: 'Ametystowa korona', jester: 'Czapka błazna', cyberhood: 'Cyber kaptur', octohat: 'Ośmiornica',
    volcano: 'Wulkan na głowie', pharaoh: 'Korona faraona',
    aviator: 'Pilotka', wolfhood: 'Kaptur wilka', spartan: 'Hełm Spartanina', ramhorns: 'Rogi władcy ognia',
  },
  pet: {
    fox: 'Lisek', babydragon: 'Smoczek', ghost: 'Duszek', bee: 'Pszczółka', minihammer: 'Młotek',
    cat: 'Kotek', dog: 'Piesek', panda: 'Panda', penguin: 'Pingwin', owl: 'Sowa', axolotl: 'Aksolotl', slime: 'Glutek', robot: 'Robocik', turtle: 'Żółwik', bat: 'Nietoperz',
    bunny: 'Króliczek', duck: 'Kaczuszka', hedgehog: 'Jeżyk', parrot: 'Papuga', unicorn: 'Jednorożec', ufo: 'Mały UFO', snowman: 'Bałwanek', frog: 'Żabka', capybara: 'Kapibara', jellyfish: 'Meduza',
    redpanda: 'Panda ruda', griffin: 'Mały gryf', golem: 'Kryształowy golem', octopus: 'Ośmiorniczka', gloomling: 'Mroczek', bluephoenix: 'Błękitny feniks',
    cerberus: 'Mały cerber', clockowl: 'Mechaniczna sowa', scarab: 'Złoty skarabeusz', astrocat: 'Kot astronauta', mimic: 'Mimik', mushroomling: 'Grzybek',
  },
  trail: { sparkle: 'Iskierki', flame: 'Ogień', hearts: 'Serduszka', snow: 'Śnieżynki', rainbow: 'Tęcza', notes: 'Nutki', electric: 'Błyskawice', magic: 'Magia', cherry: 'Płatki wiśni', stardust: 'Gwiezdny pył',
    souls: 'Dusze', leaves: 'Jesienne liście', fireflies: 'Świetliki', shadow: 'Cień', ocean: 'Morska bryza', toxic: 'Toksyczna',
  },
  shirt: {
    hoodie: 'Bluza Hammer', suit: 'Garnitur', leather: 'Skórzana kurtka', tracksuit: 'Bluza dresowa', kimono: 'Kimono', spacesuit: 'Skafander',
    xmassweater: 'Sweter świąteczny', tshirt: 'T-shirt z sercem', jersey: 'Koszulka piłkarska', neonvest: 'Neonowa bluza', flannel: 'Koszula w kratę', puffer: 'Puchówka',
    knightarmor: 'Zbroja rycerza', samuraiarmor: 'Zbroja samuraja', piratecoat: 'Płaszcz pirata', varsity: 'Kurtka baseballowa', basketball: 'Koszulka koszykarska', cybersuit: 'Cyber pancerz', labcoat: 'Fartuch naukowca', hawaiian: 'Koszula hawajska', wizardrobe: 'Szata czarodzieja', racing: 'Kombinezon rajdowca', skeletonhoodie: 'Bluza szkielet', candysweater: 'Sweter z pączkiem',
    ninjagarb: 'Strój ninja', dragonmail: 'Smocza zbroja', royalcoat: 'Królewski płaszcz', streetjacket: 'Kurtka uliczna',
  },
  pants: {
    jeans: 'Jeansy', joggers: 'Dresy', camo: 'Bojówki moro', shorts: 'Szorty', suitpants: 'Spodnie od garnituru', trackpants: 'Spodnie dresowe',
    rippedjeans: 'Dziurawe jeansy', spacepants: 'Spodnie skafandra', hakama: 'Hakama', neonpants: 'Neonowe spodnie',
    knightlegs: 'Nogawice rycerza', samurailegs: 'Spodnie samuraja', piratepants: 'Spodnie pirata', basketshorts: 'Spodenki koszykarskie', cyberpants: 'Cyber spodnie', racingpants: 'Spodnie rajdowca', plaidpants: 'Spodnie w kratę', wizardpants: 'Dół szaty czarodzieja',
    ninjapants: 'Spodnie ninja', dragonlegs: 'Smocze nogawice', streetcargo: 'Bojówki uliczne',
  },
  shoes: { sneakers: 'Trampki', boots: 'Glany', goldshoes: 'Złote buty', neonkicks: 'Neonowe buty', bunnyslippers: 'Kapcie króliczki', wingedshoes: 'Skrzydlate sandały',
    knightboots: 'Buty rycerza', samuraisandals: 'Sandały samuraja', pirateboots: 'Buty pirata', basketshoes: 'Buty koszykarskie', cyberboots: 'Cyber buty', cowboyboots: 'Kowbojki z ostrogami', flipflops: 'Klapki', rocketboots: 'Buty rakietowe',
    tabi: 'Buty ninja', dragonboots: 'Smocze buty', highkicks: 'Sneakersy',
    rollerskates: 'Wrotki', pawslippers: 'Kapcie łapki', demonhooves: 'Płonące kopyta',
  },
  hands: { mittens: 'Zimowe rękawiczki', boxinggloves: 'Rękawice bokserskie', goldbracelets: 'Złote bransolety', cybergauntlets: 'Cyber rękawice',
    knightgauntlets: 'Rękawice rycerza', studbands: 'Opaski z ćwiekami', fingerless: 'Rękawiczki bez palców', watch: 'Zegarek i bransoletka',
    ninjabracers: 'Karwasze ninja', dragonclaws: 'Smocze szpony',
    demonfists: 'Płonące pięści', steamglove: 'Rękawica wynalazcy', rabands: 'Bransolety Ra', catpaws: 'Kocie łapki', stormgauntlets: 'Rękawice burzy', lightgauntlets: 'Rękawice światła',
  },
  neck: { scarf: 'Szalik', goldchain: 'Złoty łańcuch', tie: 'Krawat', bowtie: 'Muszka', kerchief: 'Chusta kowboja', medal: 'Medal', neckphones: 'Słuchawki na szyi', lei: 'Wieniec hawajski',
    eyeamulet: 'Oko smoka', snake: 'Wąż na szyi',
    spikedcollar: 'Kolczasta obroża', pharaohcollar: 'Kołnierz faraona', wolfpelt: 'Wilcza skóra', pocketwatch: 'Zegarek na łańcuchu', monkbeads: 'Korale mnicha',
  },
  face: { glasses: 'Okulary', sunglasses: 'Okulary przeciwsłoneczne', ninjamask: 'Maska ninja', bandana: 'Bandana', eyepatch: 'Opaska pirata', cybervisor: 'Cyber wizjer',
    respirator: 'Cyber maska', monocle: 'Monokl', skigoggles: 'Gogle narciarskie', glasses3d: 'Okulary 3D', heartglasses: 'Okulary serduszka', onimask: 'Maska oni', beard: 'Broda pirata', vrheadset: 'Gogle VR',
    kitsune: 'Maska lisa', skullmask: 'Maska czaszki', ledmask: 'Maska LED',
    anubis: 'Maska Anubisa', pixelshades: 'Pikselowe okulary', plaguemask: 'Maska doktora plagi',
  },
  back: { backpack: 'Plecak', katana: 'Miecz na plecach', jetpack: 'Plecak odrzutowy', backguitar: 'Gitara na plecach', quiver: 'Kołczan', backshield: 'Tarcza na plecach',
    turtleshell: 'Skorupa żółwia', balloons: 'Balony', skateboard: 'Deskorolka na plecach', teddy: 'Miś w plecaku', banner: 'Sztandar samuraja', anchor: 'Kotwica na plecach', boombox: 'Boombox na plecach', battleaxe: 'Topór na plecach',
    twinblades: 'Ogień i lód', soulscythe: 'Kosa dusz', dragonegg: 'Smocze jajo', aquarium: 'Akwarium na plecach',
    stormhammer: 'Młot burzy', parasol: 'Parasolka z papieru', steamengine: 'Kocioł parowy', arcade: 'Automat na plecach',
  },
  aura: { magiccircle: 'Magiczny krąg', stars: 'Gwiezdny wir', planets: 'Układ planetarny', bubble: 'Tarcza energii', lanterns: 'Lampiony', firering: 'Krąg ognia',
    energyrings: 'Pierścienie energii', stormcloud: 'Burzowa chmura', heartaura: 'Wir serduszek', blizzard: 'Śnieżna zamieć', butterflies: 'Rój motyli', musicaura: 'Winyl i nutki',
    spiritdragon: 'Duch smoka', swordstorm: 'Krąg mieczy', lotus: 'Kwiat lotosu',
    hellgate: 'Brama piekieł', gears: 'Wirujące zębatki', koipond: 'Karpie koi', runestones: 'Kamienie runiczne',
  },
  sword: { sword_hammer: 'Hammer', sword_fire: 'Ognisty', sword_ice: 'Lodowy', sword_neon: 'Neonowy', sword_emerald: 'Szmaragdowy', sword_cosmic: 'Kosmiczny', sword_vampire: 'Wampirzy', sword_sakura: 'Sakura', sword_dragon: 'Smoczy', sword_bone: 'Kościany' },
  pickaxe: { pickaxe_hammer: 'Hammer', pickaxe_fire: 'Ognisty', pickaxe_ice: 'Lodowy', pickaxe_neon: 'Neonowy', pickaxe_emerald: 'Szmaragdowy', pickaxe_cosmic: 'Kosmiczny', pickaxe_vampire: 'Wampirzy', pickaxe_sakura: 'Sakura', pickaxe_dragon: 'Smoczy', pickaxe_bone: 'Kościany' },
  bow: { bow_hammer: 'Hammer', bow_fire: 'Ognisty', bow_ice: 'Lodowy', bow_neon: 'Neonowy', bow_emerald: 'Szmaragdowy', bow_cosmic: 'Kosmiczny', bow_vampire: 'Wampirzy', bow_sakura: 'Sakura', bow_dragon: 'Smoczy', bow_bone: 'Kościany' },
  shield: { shield_hammer: 'Hammer', shield_fire: 'Ognista', shield_ice: 'Lodowa', shield_neon: 'Neonowa', shield_emerald: 'Szmaragdowa', shield_cosmic: 'Kosmiczna', shield_vampire: 'Wampirza', shield_sakura: 'Sakura', shield_dragon: 'Smocza', shield_bone: 'Kościana' },
  axe: { axe_hammer: 'Hammer', axe_fire: 'Ognista', axe_ice: 'Lodowa', axe_neon: 'Neonowa', axe_emerald: 'Szmaragdowa', axe_cosmic: 'Kosmiczna', axe_vampire: 'Wampirza', axe_sakura: 'Sakura', axe_dragon: 'Smocza', axe_bone: 'Kościana' },
  trident: { trident_hammer: 'Hammer', trident_fire: 'Ognisty', trident_ice: 'Lodowy', trident_neon: 'Neonowy', trident_emerald: 'Szmaragdowy', trident_cosmic: 'Kosmiczny', trident_vampire: 'Wampirzy', trident_sakura: 'Sakura', trident_dragon: 'Smoczy', trident_bone: 'Kościany' },
  rod: { rod_hammer: 'Hammer', rod_fire: 'Ognista', rod_ice: 'Lodowa', rod_neon: 'Neonowa', rod_emerald: 'Szmaragdowa', rod_cosmic: 'Kosmiczna', rod_vampire: 'Wampirza', rod_sakura: 'Sakura', rod_dragon: 'Smocza', rod_bone: 'Kościana' },
  elytra: { elytra_dragon: 'Smocza elytra', elytra_angel: 'Anielska elytra', elytra_hussar: 'Husarska elytra', elytra_butterfly: 'Motyla elytra', elytra_galaxy: 'Galaktyczna elytra', elytra_fire: 'Płonąca elytra', elytra_ice: 'Lodowa elytra', elytra_neon: 'Neonowa elytra', elytra_mech: 'Mechaniczna elytra', elytra_sakura: 'Elytra Sakura', elytra_demon: 'Demoniczna elytra', elytra_isis: 'Elytra Izydy', elytra_canvas: 'Elytra wynalazcy', elytra_glass: 'Witrażowa elytra' },
  boat: { boat_drakkar: 'Drakkar', boat_duck: 'Gumowa kaczka', boat_flamingo: 'Dmuchany flaming', boat_shark: 'Rekin ludojad', boat_gondola: 'Gondola', boat_pirate: 'Statek piracki', boat_rocket: 'Odrzutowa motorówka', boat_icedragon: 'Lodowy smok', boat_bathtub: 'Wanna z pianą', boat_steamer: 'Parowiec' },
  horse: { horse_knight: 'Rycerski kropierz', horse_dragon: 'Smocza zbroja na konia', horse_pegasus: 'Skrzydła pegaza', horse_royal: 'Królewski czaprak', horse_neon: 'Neonowy rumak', horse_travel: 'Sakwy podróżnika', horse_winter: 'Zimowy kulig', horse_sakura: 'Gałęzie wiśni', horse_hell: 'Koń z piekieł', horse_steam: 'Mechaniczny rumak' },
  title: {
    title_pvpking: 'Król PvP', title_builder: 'Budowniczy', title_legend: 'Legenda', title_boss: 'Szef', title_redstoner: 'Mistrz redstone', title_miner: 'Górnik', title_explorer: 'Odkrywca', title_sniper: 'Snajper',
    title_dragonslayer: 'Pogromca smoka', title_nightowl: 'Nocny marek', title_speedrunner: 'Speedrunner', title_survivor: 'Ocalały', title_ninja: 'Ninja', title_afkmaster: 'Mistrz AFK', title_millionaire: 'Milioner',
    title_farmer: 'Farmer', title_parkour: 'Król parkouru', title_bedwars: 'Pogromca łóżek', title_collector: 'Kolekcjoner', title_foodie: 'Głodomór',
    title_og: 'OG', title_regular: 'Stały gracz', title_veteran: 'Weteran', title_nolife: 'No-life', title_recruiter: 'Rekruter', title_photographer: 'Fotograf', title_champion: 'Mistrz konkursu', title_creator: 'Twórca',
    title_ceo: 'CEO', title_plus: 'Hammer+',
  },
  entrance: {
    entrance_lightning: 'Piorun', entrance_portal: 'Portal', entrance_fireworks: 'Fajerwerki', entrance_confetti: 'Deszcz konfetti', entrance_hammerfall: 'Uderzenie młota', entrance_meteor: 'Meteor', entrance_smoke: 'Dym ninja',
    entrance_beam: 'Promień z nieba', entrance_blossom: 'Wir płatków', entrance_iceburst: 'Lodowy wybuch', entrance_firepillar: 'Słup ognia', entrance_glitch: 'Cyfrowy błąd',
  },
  walk: { walk_ninja: 'Ninja', walk_king: 'Królewski', walk_zombie: 'Zombie', walk_cool: 'Luzak', walk_robot: 'Robot', walk_tiptoe: 'Na palcach', walk_skip: 'Podskoki', walk_soldier: 'Defilada', walk_penguin: 'Pingwin', walk_plane: 'Samolot' },
  pose: { pose_crossed: 'Skrzyżowane ręce', pose_relax: 'Ręce za głową', pose_back: 'Ręce z tyłu', pose_think: 'Myśliciel', pose_guard: 'Na straży', pose_beat: 'W rytmie', pose_salute: 'Salut', pose_shy: 'Nieśmiałość' },
  spray: {
    spray_crown: 'Korona', spray_flame: 'Płomień', spray_skull: 'Czaszka', spray_dragon: 'Smok', spray_heart: 'Serce', spray_bolt: 'Błyskawica', spray_swords: 'Skrzyżowane miecze', spray_ghost: 'Duch', spray_alien: 'Kosmita',
    spray_rocket: 'Rakieta', spray_pizza: 'Pizza', spray_rose: 'Róża', spray_eye: 'Oko', spray_bigwave: 'Wielka fala', spray_wolf: 'Wilk', spray_kitty: 'Kotek', spray_duck: 'Kaczka', spray_lol: 'LOL', spray_rip: 'RIP', spray_boom: 'BUM!',
    spray_samurai: 'Samuraj', spray_dragonring: 'Smoczy krąg', spray_shark: 'Rekin ze ściany', spray_fireskull: 'Płonąca czaszka', spray_astronaut: 'Kosmiczne słodycze', spray_robot: 'Zbuntowany robot', spray_stormwolf: 'Burzowy wilk', spray_can: 'Szalona puszka', spray_dagger: 'Róża i sztylet', spray_tntcube: 'Zaraz wybuchnie', spray_mushking: 'Król grzybów', spray_catmask: 'Zamaskowany kot', spray_diamondhand: 'Diamentowa dłoń', spray_wow: 'WOW', spray_koi: 'Karp koi',
  },
  emote: { wave: 'Machanie', dance: 'Taniec', clap: 'Oklaski', cheer: 'Radość', bow: 'Ukłon', facepalm: 'Facepalm', point: 'Tam!', dab: 'Dab', floss: 'Floss', robot: 'Robot', guitar: 'Gitara', zombie: 'Zombie', salute: 'Salut', tpose: 'T-pose', laugh: 'Beka', cry: 'Płacz', kick: 'Kopniak', think: 'Hmm…', boxing: 'Boks', jacks: 'Pajacyki', chicken: 'Kurczak', backflip: 'Salto w tył', breakdance: 'Breakdance', hero: 'Superbohater', meditate: 'Medytacja', dj: 'DJ', rich: 'Deszcz monet', trophy: 'Zwycięstwo', boom: 'Wybuch', magic: 'Magik', hug: 'Przytulas', duodance: 'Taniec we dwoje', teamwave: 'Fala ekipy', teamdance: 'Taniec ekipy', trumpet: 'Trąbka', drums: 'Perkusja', teamband: 'Kapela', teamcamp: 'Ognisko' },
});
const TYPE_NAMES = { cape: 'Peleryna z obrazka', skin: 'Skin', cosmetic: 'Rzecz z launchera', emote: 'Emotka' };
/** What an item on a code is, in a word or three: „Tytuł nad nickiem”, „Skrzydła”, „Emotka”, „Peleryna z obrazka”. */
const kindName = (item) => (item.type === 'cosmetic' ? SLOT_NAMES[item.ref?.slot] : null) ?? TYPE_NAMES[item.type] ?? item.type;

const problem = (status, message) => Object.assign(new Error(message), { status });
const normalize = (code) => String(code ?? '').trim().toUpperCase();
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const data = (create = false) => {
  const c = store.codes(create);
  c.promos ??= [];
  c.items ??= [];
  for (const p of c.promos) if (p.kind === 'creator' && !coversAll(p)) everywhere(p);
  return c;
};

/*
 * A creator code works on everything (the owner, 18 December: „kod twórcy działa na wszystko automatycznie”): every
 * Hammer+ plan, every pack of młotki, every offer – each with the discount set in the panel – and, typed in the
 * launcher's „Wspieraj twórcę”, on the Sklep's things too (no discount there; the creator gets a part in młotki –
 * src/web/shop.js support). There is nothing to choose for it: a creator code made before with a narrower choice is
 * widened when the codes are read.
 */
const coversAll = (p) => p.plus === true && p.hammers === true && p.offers === true && !p.plans?.length && !p.packs?.length && !p.offerIds?.length;
function everywhere(p) {
  Object.assign(p, { plus: true, plans: [], hammers: true, packs: [], offers: true, offerIds: [] });
  return p;
}
const dir = () => path.join(db.dataDir, 'items');

// ───────────── Kody promocyjne i kody twórców ─────────────
const promos = () => data().promos;
const findPromo = (code) => promos().find((p) => p.code === normalize(code)) ?? null;
const items = () => data().items;
const findItem = (id) => items().find((i) => i.id === id) ?? null;
const itemByCode = (code) => items().find((i) => i.code === normalize(code)) ?? null;
const taken = (code, except = null) => {
  const c = normalize(code);
  return promos().some((p) => p.code === c && p !== except) || items().some((i) => i.code === c && i !== except) || (data().gifts ?? []).some((g) => g.code === c && g !== except); // + gift codes (src/web/giftcodes.js)
};

/** Stripe's smallest charge in this currency, in its smallest unit (2,00 zł in PLN). */
function minimum(currency) {
  const { MINIMUM, DECIMALS } = require('../features/stripe');
  const cur = String(currency ?? '').toLowerCase();
  return Math.round((MINIMUM[cur] ?? 0.5) * 10 ** (DECIMALS[cur] ?? 2));
}
const money = (units, currency) => `${(units / 100).toFixed(2).replace('.', ',')} ${String(currency || '').toLowerCase() === 'pln' ? 'zł' : String(currency || '').toUpperCase()}`.trim();

// ── A product's own percent: percents { plans { id: n }, packs { id: n } } beside the code's main discount ──
const GROUPS = { plus: 'plans', hammers: 'packs', offer: 'offers' };
/** The percent the code gives this one product on its own (what: 'plus' → a plan id, 'hammers' → a pack id) | null. */
function ownPercent(p, what, id) {
  const n = p?.percents?.[GROUPS[what] ?? 'plans']?.[id];
  return Number.isInteger(n) && n >= 1 && n <= 90 ? n : null;
}
/** The percent a product gets with the code: its own, else the main one – null: the fixed amount of an old code. */
const percentOf = (p, what, id) => ownPercent(p, what, id) ?? p.percent ?? null;
const discountLabel = (p, percent, currency) => (percent != null ? `−${percent}%` : `−${money(p.amount, currency)}`);

/**
 * What the code takes off each product it works on now: [{ what ('plus' | 'hammers'), id, name („Hammer+ na 30 dni” /
 * „paczka 1000”), hammers? (a pack), percent | null (an old fixed amount), own (the product's own percent), label }].
 */
function discounts(p, { currency, plans = store.plusPlans(), packs = require('./shop').packs(), offers = require('./offers').list() } = {}) {
  const out = [];
  const add = (what, list, chosen, name) => {
    for (const x of list) {
      if (chosen?.length && !chosen.includes(x.id)) continue;
      const percent = percentOf(p, what, x.id);
      out.push({ what, id: x.id, name: name(x), ...(what === 'hammers' && { hammers: x.hammers }), percent, own: ownPercent(p, what, x.id) != null, label: discountLabel(p, percent, currency) });
    }
  };
  if (p.plus !== false) add('plus', plans, p.plans, (x) => x.name);
  if (p.hammers === true) add('hammers', packs, p.packs, (x) => `paczka ${x.hammers}`);
  if (p.offers === true) add('offer', offers, p.offerIds, (x) => `oferta ${x.name}`);
  return out;
}

/**
 * One label for several products: all the same → that one („−10%”); percents that differ → the range („−5% do −25%”);
 * an old fixed amount beside percents → both („−2,00 zł albo −5% do −25%”). rows: [{ percent | null, label }] – '' for none.
 */
function spanLabel(rows) {
  const labels = [...new Set(rows.map((r) => r.label))];
  if (labels.length <= 1) return labels[0] ?? '';
  const percents = rows.map((r) => r.percent).filter((n) => n != null);
  const range = Math.min(...percents) === Math.max(...percents) ? `−${percents[0]}%` : `−${Math.min(...percents)}% do −${Math.max(...percents)}%`;
  const fixed = rows.find((r) => r.percent == null);
  return fixed ? `${fixed.label} albo ${range}` : range;
}
/** Do the products the code works on get different discounts? */
const mixed = (rows) => new Set(rows.map((r) => r.label)).size > 1;

/**
 * „−10%” / „−2,00 zł”. With a product ({ what: 'plus' | 'hammers', id }): what that plan or pack gets. Without one: the
 * whole code – the same as ever while every product gets the same, „−5% do −25%” when they differ.
 */
function promoLabel(p, currency, product = null) {
  if (product) return discountLabel(p, percentOf(p, product.what, product.id), currency);
  return spanLabel(discounts(p, { currency })) || discountLabel(p, p.percent, currency);
}

/**
 * Each product's discount in words, for a log line or Hammer AI – only when the products the code works on get
 * different ones: „Hammer+ na 30 dni −10%, Hammer+ na zawsze −25%, paczka 1000 −5%”. All the same: ''.
 */
function discountList(p, currency) {
  const rows = discounts(p, { currency });
  return mixed(rows) ? rows.map((r) => `${r.name} ${r.label}`).join(', ') : '';
}

/** The creator's channels from the panel (creatorTiktok, creatorTwitch…) → { tiktok, twitch, kick, youtube } (names | null). */
function creatorStreams(body, previous = null) {
  const streamers = require('../features/streamers');
  const out = {};
  for (const platform of CREATOR_PLATFORMS) {
    const key = `creator${platform[0].toUpperCase()}${platform.slice(1)}`;
    const raw = body[key] !== undefined ? body[key] : body.creator?.streams?.[platform] !== undefined ? body.creator.streams[platform] : previous?.[platform] ?? '';
    try {
      out[platform] = String(raw ?? '').trim() ? streamers.parse(platform, raw) : null;
    } catch (err) {
      throw problem(400, err.message);
    }
  }
  return out;
}

/**
 * „Młotki dla twórcy” from the panel: rewardType ('none' | 'fixed' | 'percent') and rewardValue → { type, value } | null.
 * Nothing sent: what the code had.
 */
function rewardFields(body, previous) {
  if (body.rewardType === undefined && body.rewardValue === undefined) return previous;
  const type = body.rewardType === undefined ? previous?.type ?? 'fixed' : String(body.rewardType);
  if (type === 'none' || type === '') return null;
  if (!REWARD_TYPES.includes(type)) throw problem(400, 'Młotki dla twórcy: wybierz stałą liczbę za zakup albo procent zapłaconej kwoty.');
  const value = body.rewardValue === undefined ? previous?.value : body.rewardValue === '' || body.rewardValue === null ? NaN : Number(body.rewardValue);
  if (type === 'fixed' && !(Number.isInteger(value) && value >= 1 && value <= MAX_REWARD)) throw problem(400, `Młotki dla twórcy za jeden zakup: liczba całkowita od 1 do ${MAX_REWARD}.`);
  if (type === 'percent' && !(Number.isInteger(value) && value >= 1 && value <= 100)) throw problem(400, 'Młotki dla twórcy w procentach zapłaconej kwoty: liczba całkowita od 1 do 100.');
  return { type, value };
}

/**
 * How many młotki the creator gets for one purchase paid with `paid` (the smallest currency unit). Never more than
 * one młotek for each unit paid (100 🔨 a złoty): a reward worth more than the purchase would pay for buying from oneself.
 */
function rewardOf(p, paid) {
  const r = p?.reward;
  const amount = Number.isInteger(paid) && paid > 0 ? paid : 0;
  if (!r || !amount) return 0;
  const wanted = r.type === 'percent' ? Math.round((amount * r.value) / 100) : r.value;
  return Math.max(0, Math.min(wanted, amount));
}

/** „100 🔨 za każdy zakup” / „10% zapłaconej kwoty w młotkach (10 zł = 100 🔨)” – null without a reward. */
function rewardLabel(p) {
  const r = p?.reward;
  if (!r) return null;
  return r.type === 'percent' ? `${r.value}% zapłaconej kwoty w młotkach (10 zł = ${r.value * 10} 🔨)` : `${r.value} 🔨 za każdy zakup`;
}

/**
 * „Własny procent” of one kind of product from the panel: { <id>: 1–90 | '' } → the clean map. Not sent: what the code
 * had (minus products that are gone). An empty value takes a product's own percent off – it gets the main discount
 * again. A percent stays only on a product the code works on (on: this kind at all; chosen: the ids ticked – none: all).
 */
function ownPercents(given, previous, { products, chosen, on, nameOf, gone }) {
  if (given !== undefined && given !== null && (typeof given !== 'object' || Array.isArray(given))) throw problem(400, 'Własne rabaty produktów: wyślij je jako listę „produkt → procent”.');
  const sent = given !== undefined;
  const out = {};
  for (const [id, raw] of Object.entries((sent ? given : previous) ?? {})) {
    if (raw === '' || raw === null || raw === undefined) continue;
    const product = products.find((x) => x.id === id);
    if (!product) {
      if (!sent) continue;
      throw problem(400, gone(line(id, 30)));
    }
    const n = Number(String(raw).replace('%', '').trim() || NaN);
    if (!Number.isInteger(n) || n < 1 || n > 90) throw problem(400, `Własny rabat (${nameOf(product)}): liczba całkowita od 1 do 90 – albo puste pole, wtedy działa rabat główny.`);
    if (on && (!chosen.length || chosen.includes(id))) out[id] = n;
  }
  return out;
}

/** The panel's fields (or Hammer AI's card) → a clean promo, checked; Polish sentences for what is wrong. */
function promoFields(body, { currency, plans = store.plusPlans(), packs = require('./shop').packs(), offers = require('./offers').list(), existing = null } = {}) {
  const code = normalize(body.code ?? existing?.code);
  if (!CODE.test(code)) throw problem(400, 'Kod: od 4 do 24 znaków – litery, cyfry, „-” i „_” (np. ZIMA10).');
  if (taken(code, existing)) throw problem(409, `Kod ${code} już jest – wymyśl inny.`);
  const kind = PROMO_KINDS.includes(body.kind) ? body.kind : existing?.kind ?? 'promo';
  // The discount is a percentage (the owner's choice – no fixed amounts). An old code with a fixed amount keeps it while
  // an edit leaves the discount alone; quote() still counts it.
  const given = [body.percent, body.value].find((v) => v !== undefined && v !== null && v !== '');
  let percent = null;
  let amount = null;
  if (given === undefined && existing && body.amount === undefined && body.discountType === undefined) {
    percent = existing.percent;
    amount = existing.amount;
  } else {
    if (body.discountType === 'amount' || (given === undefined && body.amount !== undefined)) throw problem(400, 'Rabat ustawiasz w procentach (od 1 do 90%) – stałej kwoty w złotych już nie ma.');
    percent = Number(String(given ?? '').replace('%', '').trim() || NaN);
    if (!Number.isInteger(percent) || percent < 1 || percent > 90) throw problem(400, 'Rabat w procentach: liczba całkowita od 1 do 90.');
  }
  const maxUses = body.maxUses === '' || body.maxUses == null ? null : Number(body.maxUses);
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1_000_000)) throw problem(400, 'Limit użyć: liczba całkowita od 1 (albo puste – bez limitu).');
  const expiresAt = body.expiresAt === '' || body.expiresAt == null ? null : Number(body.expiresAt);
  if (expiresAt !== null && !(Number.isFinite(expiresAt) && expiresAt > Date.now())) throw problem(400, 'Data ważności musi być w przyszłości (albo puste – bez końca).');
  const known = new Set(plans.map((p) => p.id));
  // What the code works on: Hammer+ on the website (a code made before the shop works there and nowhere else) and / or
  // packs of młotki in the launcher. A creator code works on everything – what is sent for it is not asked.
  const all = kind === 'creator';
  const chosen = !all && Array.isArray(body.plans) ? [...new Set(body.plans.map(String))].filter((id) => known.has(id)) : [];
  const flag = (value, fallback) => (all ? true : value === undefined ? fallback : value === true || value === 'true' || value === 'on' || value === '1');
  const plus = flag(body.plus, existing ? existing.plus !== false : true);
  const hammers = flag(body.hammers, existing?.hammers === true);
  const onOffers = flag(body.offers, existing?.offers === true);
  if (!plus && !hammers && !onOffers) throw problem(400, 'Zaznacz, na co działa kod: Hammer+, paczki młotków, oferty – albo kilka naraz.');
  const knownPacks = new Set(packs.map((p) => p.id));
  const chosenPacks = all ? [] : Array.isArray(body.packs) ? [...new Set(body.packs.map(String))].filter((id) => knownPacks.has(id)) : existing?.packs ?? [];
  const knownOffers = new Set(offers.map((o) => o.id));
  const chosenOffers = all ? [] : Array.isArray(body.offerIds) ? [...new Set(body.offerIds.map(String))].filter((id) => knownOffers.has(id)) : (existing?.offerIds ?? []).filter((id) => knownOffers.has(id));
  // A product's own percent (percents { plans, packs }) – everything else gets the main discount above.
  if (body.percents !== undefined && body.percents !== null && (typeof body.percents !== 'object' || Array.isArray(body.percents))) throw problem(400, 'Własne rabaty produktów: wyślij je jako listę „produkt → procent”.');
  const own = body.percents === null ? { plans: {}, packs: {} } : body.percents ?? {};
  const percents = {
    plans: ownPercents(own.plans, existing?.percents?.plans, {
      products: plans, chosen, on: plus, nameOf: (x) => x.name,
      gone: (id) => `Własny rabat: w cenniku nie ma już planu Hammer+ „${id}” – odśwież stronę i ustaw procenty jeszcze raz.`,
    }),
    packs: ownPercents(own.packs, existing?.percents?.packs, {
      products: packs, chosen: chosenPacks, on: hammers, nameOf: (x) => `paczka ${x.hammers} młotków`,
      gone: (id) => `Własny rabat: nie ma już paczki młotków „${id}” – odśwież stronę i ustaw procenty jeszcze raz.`,
    }),
  };
  // offers: only when an offer has its own percent – a code without one keeps the shape it always had
  const offerPercents = ownPercents(own.offers, existing?.percents?.offers, {
    products: offers, chosen: chosenOffers, on: onOffers, nameOf: (x) => `oferta ${x.name}`,
    gone: (id) => `Własny rabat: nie ma już oferty „${id}” – odśwież stronę i ustaw procenty jeszcze raz.`,
  });
  if (Object.keys(offerPercents).length) percents.offers = offerPercents;
  let creator = null;
  let reward = null;
  if (kind === 'creator') {
    const name = line(body.creatorName ?? body.creator?.name, 40);
    if (!name) throw problem(400, 'Kod twórcy potrzebuje nazwy twórcy (np. jego nicku z TikToka albo YouTube).');
    // (a nick from the panel is turned into the account's ID before this – src/web/admin.js, creators.resolve)
    const discordId = String(body.creatorDiscord ?? body.creator?.discordId ?? '').trim();
    if (discordId && !/^\d{17,20}$/.test(discordId)) throw problem(400, 'Discord twórcy: wybierz osobę z listy podpowiedzi (albo wklej ID konta – same cyfry) – albo zostaw puste.');
    const same = discordId && discordId === existing?.creator?.discordId;
    const discordName = discordId ? line(body.creatorDiscordName, 40) || (same ? existing.creator.discordName ?? null : null) : null;
    // The Minecraft account the reward goes to: the panel's nick is checked at Mojang before this (src/web/admin.js –
    // creatorAccount gives creatorMc and the nick as Mojang spells it). A nick field left empty takes the account off.
    const typed = body.creatorNick !== undefined || body.creatorMc !== undefined;
    const mc = typed ? String(body.creatorMc ?? '').trim().toLowerCase() : existing?.creator?.mc ?? '';
    if (typed && line(body.creatorNick, 16) && !MC.test(mc)) throw problem(400, 'Nie udało się sprawdzić nicku Minecraft twórcy – spróbuj ponownie za chwilę.');
    if (mc && !MC.test(mc)) throw problem(400, 'Konto Minecraft twórcy: wpisz jego nick z Minecrafta.');
    const nick = mc ? line(typed ? body.creatorNick : existing?.creator?.nick, 16) || null : null;
    creator = { name, discordId: discordId || null, discordName, mc: mc || null, nick, streams: creatorStreams(body, existing?.creator?.streams), told: same ? existing.creator.told ?? null : null };
    reward = rewardFields(body, existing?.reward ?? null);
    if (reward && !creator.mc) throw problem(400, 'Żeby twórca dostawał młotki, wpisz jego nick z Minecrafta – młotki trafiają na konto Minecraft, tak jak w Sklepie launchera.');
  }
  return {
    code, kind, percent, amount, percents, maxUses, expiresAt, plus, plans: chosen, hammers, packs: chosenPacks, offers: onOffers, offerIds: chosenOffers, reward, creator,
    oncePerPerson: body.oncePerPerson === undefined ? existing?.oncePerPerson ?? true : body.oncePerPerson !== false,
    firstOnly: body.firstOnly === undefined ? existing?.firstOnly ?? false : body.firstOnly === true,
    note: line(body.note ?? existing?.note, 140),
  };
}

function addPromo(body, by, ctx) {
  if (promos().length >= MAX_PROMOS) throw problem(409, `Jest już ${MAX_PROMOS} kodów – usuń stare, zanim dodasz nowe.`);
  const p = { ...promoFields(body, ctx), active: true, uses: [], createdAt: Date.now(), createdBy: by ?? null };
  data(true).promos.unshift(p);
  store.saveCodes();
  return p;
}

/** Changes a promo: { active } alone switches it on / off; anything else goes through promoFields. */
function updatePromo(code, body, ctx) {
  const p = findPromo(code);
  if (!p) throw problem(404, 'Nie ma takiego kodu.');
  if (Object.keys(body).length === 1 && body.active !== undefined) p.active = body.active !== false;
  else {
    const fields = promoFields({ ...body, code: p.code }, { ...ctx, existing: p });
    Object.assign(p, fields, { active: body.active === undefined ? p.active : body.active !== false });
  }
  store.saveCodes();
  return p;
}

function removePromo(code) {
  const c = data();
  const before = c.promos.length;
  c.promos = c.promos.filter((p) => p.code !== normalize(code));
  store.saveCodes();
  return c.promos.length < before;
}

/** The code is not for any number of purchases: a payment page that is open counts (heldBy, quote with `buying`). */
const isLimited = (p) => Boolean(p && (p.oncePerPerson || p.firstOnly || p.maxUses != null));

/** Open payment pages that hold this code: [{ userId, orderId }]. */
function heldBy(code, now = Date.now()) {
  return store
    .allOrders()
    .filter((o) => o.status === 'pending' && o.promo?.code === code && now - o.created * 1000 < HOLD_MS)
    .map((o) => ({ userId: o.userId, orderId: o.id }));
}

/**
 * The price of a Hammer+ plan (what: 'plus' – the buyer is a Discord account, mc: the account the Hammer+ is for) or of
 * a pack of młotki (what: 'hammers' – the buyer is 'mc:<uuid>', the account signed in to the launcher) with a code →
 * { promo, code, discount, total, label, percent, note? } or { error } (a Polish sentence for the window). label and
 * percent are this product's own (a code may give each plan and each pack another percent; percent: null on the fixed
 * amount of an old code). The total never goes below Stripe's smallest charge.
 * buying: a payment page is about to be opened with it (not only the price shown): then the buyer's OWN pages that hold
 * the code count too, like everybody else's – one „once per person” code was good for as many pages as they opened before
 * paying. server.js freeCode closes those pages first, so only one that is being paid (or opened) right now is left.
 */
function quote(codeRaw, plan, userId, { currency, now = Date.now(), what = 'plus', mc = null, buying = false } = {}) {
  const code = normalize(codeRaw);
  const offer = what === 'offer';
  // (an offer is bought in the launcher like a pack: the buyer is 'mc:<uuid>', the account signed in there)
  const pack = what === 'hammers' || offer;
  if (!code) return { error: pack ? 'Wpisz kod twórcy albo kod promocyjny.' : 'Wpisz kod promocyjny.' };
  const p = findPromo(code);
  if (!p) {
    if (itemByCode(code)) return { error: pack ? 'To kod na przedmiot, nie rabat – wpisz go w zakładce Szafa → „Mam kod”.' : 'To kod na przedmiot, nie rabat – wpisz go w Hammer Launcherze: Szafa → „Mam kod”.' };
    const gifts = require('./giftcodes');
    if (gifts.isGift(code)) return { error: pack ? `To kod-prezent, nie rabat – wpisz go w zakładce ${gifts.placeOf(code)}.` : `To kod-prezent, nie rabat – wpisz go w Hammer Launcherze: ${gifts.placeOf(code)}.`, gift: true };
    return { error: 'Nie ma takiego kodu – sprawdź pisownię.' };
  }
  if (!p.active) return { error: 'Ten kod już nie działa.' };
  if (p.expiresAt && now > p.expiresAt) return { error: 'Ten kod wygasł.' };
  if (offer) {
    if (p.offers !== true) return { error: 'Ten kod nie działa na oferty i subskrypcje.' };
    if (p.offerIds?.length && !p.offerIds.includes(plan.id)) {
      const names = require('./offers').list().filter((x) => p.offerIds.includes(x.id)).map((x) => x.name);
      return { error: `Ten kod działa tylko na: ${names.join(', ') || 'inne oferty'}.` };
    }
  } else if (pack) {
    if (p.hammers !== true) return { error: 'Ten kod działa na Hammer+ kupowany na stronie – wpisz go tam, w okienku zakupu.' };
    if (p.packs?.length && !p.packs.includes(plan.id)) {
      const names = require('./shop').packs().filter((x) => p.packs.includes(x.id)).map((x) => `${x.hammers} młotków`);
      return { error: `Ten kod działa tylko na: ${names.join(', ') || 'inne paczki'}.` };
    }
  } else {
    if (p.plus === false) return { error: `Ten kod działa na ${[p.hammers === true && 'paczki młotków', p.offers === true && 'oferty w launcherze'].filter(Boolean).join(' i ') || 'coś innego'} – wpisz go w Hammer Launcherze: Sklep → „Hammer+ i młotki”.` };
    if (p.plans?.length && !p.plans.includes(plan.id)) {
      const names = store.plusPlans().filter((x) => p.plans.includes(x.id)).map((x) => x.name);
      return { error: `Ten kod działa tylko na: ${names.join(', ') || 'inne plany'}.` };
    }
  }
  // A creator code is for the creator's viewers: not for their own Discord account, not for their own Minecraft account.
  const account = pack ? String(userId ?? '').replace(/^mc:/, '') : mc;
  if ((p.creator?.discordId && p.creator.discordId === userId) || (pack && p.creator?.mc && p.creator.mc === account)) return { error: 'To Twój kod twórcy – jest dla Twoich widzów, sam nie możesz go użyć.' };
  if (!pack && p.creator?.mc && account && p.creator.mc === account) return { error: 'Tym kodem nie kupisz Hammer+ dla konta jego twórcy – kod jest dla widzów.' };
  if (p.oncePerPerson && p.uses.some((u) => u.userId === userId)) return { error: 'Ten kod został już przez Ciebie wykorzystany.' };
  if (p.maxUses != null && p.uses.length >= p.maxUses) return { error: 'Ten kod został już wykorzystany – skończył się limit użyć.' };
  const held = heldBy(code, now);
  if (buying && isLimited(p) && held.some((h) => h.userId === userId)) return { error: 'Masz już otwartą stronę płatności z tym kodem – dokończ ją albo spróbuj ponownie za kilka minut.' };
  const others = held.filter((h) => h.userId !== userId).length;
  if (p.maxUses != null && p.uses.length + others >= p.maxUses) return { error: 'Ostatnie użycia tego kodu czekają na płatność innych osób – spróbuj ponownie za jakiś czas.' };
  const kindOf = offer ? 'offer' : pack ? 'hammers' : 'plus';
  if (p.firstOnly && store.allOrders().some((o) => o.userId === userId && o.kind === kindOf && o.status === 'paid')) return { error: offer ? 'Ten kod działa tylko przy pierwszym zakupie oferty.' : pack ? 'Ten kod działa tylko przy pierwszym zakupie młotków.' : 'Ten kod działa tylko przy pierwszym zakupie Hammer+.' };
  const least = minimum(currency);
  // The plan's or the pack's own percent when the code has one for it – else the code's main discount.
  const product = { what: kindOf, id: plan.id };
  const percent = percentOf(p, product.what, product.id);
  let discount = percent != null ? Math.round((plan.price * percent) / 100) : Math.min(p.amount, plan.price);
  let note = null;
  if (plan.price - discount < least) {
    discount = Math.max(0, plan.price - least);
    note = `Najmniejsza płatność kartą to ${money(least, currency)} – tyle zostaje do zapłaty.`;
  }
  if (discount <= 0) return { error: `${offer ? 'Ta oferta' : pack ? 'Ta paczka' : 'Ten plan'} kosztuje już najmniej, ile da się zapłacić kartą (${money(least, currency)}) – kod nic tu nie zmieni.` };
  return { promo: p, code, discount, total: plan.price - discount, label: promoLabel(p, currency, product), percent, creator: p.creator?.name ?? null, ...(note && { note }) };
}

/** A paid order with a code: one use written down (never twice for the same order). → the promo | null */
function recordUse(order) {
  const p = order?.promo?.code ? findPromo(order.promo.code) : null;
  if (!p || p.uses.some((u) => u.orderId === order.id)) return null;
  p.uses.push({ userId: order.userId, orderId: order.id, at: Date.now(), amount: order.amount, discount: order.promo.discount ?? 0, what: order.kind === 'hammers' ? 'hammers' : order.kind === 'offer' ? 'offer' : 'plus' });
  store.saveCodes();
  return p;
}

/**
 * The creator's młotki for one use are in their wallet (src/web/shop.js rewardCreator): written on the use, so it is
 * never paid twice. → the use | null (no such use, or it was rewarded already)
 */
function rewarded(code, orderId, hammers) {
  const use = findPromo(code)?.uses.find((u) => u.orderId === orderId);
  if (!use || use.reward != null) return null;
  use.reward = hammers;
  store.saveCodes();
  return use;
}

/**
 * „Wspieraj twórcę”: a purchase with młotki gave the code's creator `hammers` (src/web/shop.js supportReward) – counted
 * on the code for the panel, never who bought. → the promo | null
 */
function supported(code, hammers, now = Date.now()) {
  const p = findPromo(code);
  if (!p) return null;
  // days: the newest SUPPORT_DAYS_KEPT Polish days, for the bars of the creator's panel (src/web/creators.js)
  const day = require('./shop').dayOf(now);
  const days = { ...p.support?.days, [day]: { buys: (p.support?.days?.[day]?.buys ?? 0) + 1, hammers: (p.support?.days?.[day]?.hammers ?? 0) + hammers } };
  for (const old of Object.keys(days).sort().slice(0, -SUPPORT_DAYS_KEPT)) delete days[old];
  p.support = { buys: (p.support?.buys ?? 0) + 1, hammers: (p.support?.hammers ?? 0) + hammers, last: now, days };
  store.saveCodes();
  return p;
}

/** The creator's details DM went out (ok) or did not reach them – the panel shows it under the code. → the promo | null */
function told(code, ok, now = Date.now()) {
  const p = findPromo(code);
  if (!p?.creator) return null;
  p.creator.told = { at: now, ok: Boolean(ok) };
  store.saveCodes();
  return p;
}

/** A promo as the panel lists it (currency: for the label of an old fixed amount). */
function promoRow(p, { now = Date.now(), currency } = {}) {
  const revenue = p.uses.reduce((s, u) => s + (u.amount ?? 0), 0);
  const given = p.uses.reduce((s, u) => s + (u.discount ?? 0), 0);
  const state = !p.active ? 'off' : p.expiresAt && now > p.expiresAt ? 'expired' : p.maxUses != null && p.uses.length >= p.maxUses ? 'used' : 'on';
  // What each product the code works on gets: the own percents (for the form), every product's label (for the list).
  const rows = discounts(p, { currency });
  const own = (what) => Object.fromEntries(rows.filter((r) => r.what === what && r.own).map((r) => [r.id, r.percent]));
  return {
    code: p.code, kind: p.kind, percent: p.percent, amount: p.amount, maxUses: p.maxUses, oncePerPerson: p.oncePerPerson, firstOnly: p.firstOnly,
    percents: { plans: own('plus'), packs: own('hammers'), ...(Object.keys(own('offer')).length && { offers: own('offer') }) }, label: spanLabel(rows) || discountLabel(p, p.percent, currency), mixed: mixed(rows),
    discounts: rows.map((r) => ({ what: r.what, id: r.id, name: r.name, label: r.label, own: r.own })),
    expiresAt: p.expiresAt, plus: p.plus !== false, plans: p.plans ?? [], hammers: p.hammers === true, packs: p.packs ?? [], offers: p.offers === true, offerIds: p.offerIds ?? [],
    reward: p.reward ?? null, rewardLabel: rewardLabel(p), rewarded: p.uses.reduce((s, u) => s + (u.reward ?? 0), 0),
    // „Wspieraj twórcę” in the launcher's Sklep: purchases, the creator's młotki from them, who supports the code now
    support: p.kind === 'creator' ? { buys: p.support?.buys ?? 0, hammers: p.support?.hammers ?? 0, last: p.support?.last ?? null, now: require('./shop').supportersOf(p.code, now) } : null,
    creator: p.creator ? { ...p.creator, mc: p.creator.mc ?? null, nick: p.creator.nick ?? null, links: require('../features/streamers').links(p.creator.streams) } : null, note: p.note, active: p.active, state,
    uses: p.uses.length, usesPlus: p.uses.filter((u) => u.what !== 'hammers' && u.what !== 'offer').length, usesHammers: p.uses.filter((u) => u.what === 'hammers').length, usesOffers: p.uses.filter((u) => u.what === 'offer').length,
    held: heldBy(p.code, now).length, revenue, given, lastUse: p.uses.at(-1)?.at ?? null, createdAt: p.createdAt, createdBy: p.createdBy,
  };
}

// ───────────── Przedmioty na kod ─────────────
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** { width, height } of a PNG (signature + IHDR) – null for anything else. */
function pngSize(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG)) return null;
  if (buffer.readUInt32BE(8) !== 13 || buffer.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** Is this picture usable as a cape (2:1, 64×32 … 1024×512) or a skin (64×64, or the old 64×32)? → its size, or a 400. */
function checkPicture(buffer, type) {
  const size = pngSize(buffer);
  if (!size) throw problem(400, 'To nie jest obrazek PNG.');
  if (buffer.length > PICTURE_LIMIT) throw problem(413, 'Obrazek może mieć najwyżej 256 KB.');
  const { width: w, height: h } = size;
  if (type === 'cape' && !(w === h * 2 && w >= 64 && w <= 1024 && w % 64 === 0)) throw problem(400, `Peleryna musi mieć układ 2:1 – 64×32, 128×64 … do 1024×512 (ten obrazek ma ${w}×${h}).`);
  if (type === 'skin' && !(w === 64 && (h === 64 || h === 32))) throw problem(400, `Skin musi mieć 64×64 (albo stary układ 64×32) – ten obrazek ma ${w}×${h}.`);
  return size;
}

// Pictures sent before the item is saved (the panel uploads first, then saves the form): token → { buffer, type, size, at }.
const uploads = new Map();
const UPLOAD_TTL_MS = 60 * 60_000;
function stagePicture(buffer, type) {
  if (!['cape', 'skin'].includes(type)) throw problem(400, 'Obrazek jest dla peleryny albo skina.');
  const size = checkPicture(buffer, type);
  const now = Date.now();
  for (const [token, u] of uploads) if (now - u.at > UPLOAD_TTL_MS) uploads.delete(token);
  while (uploads.size >= 16) uploads.delete(uploads.keys().next().value);
  const token = crypto.randomBytes(12).toString('hex');
  uploads.set(token, { buffer, type, size, at: now });
  return { upload: token, ...size };
}

function savePicture(id, upload) {
  fs.mkdirSync(dir(), { recursive: true });
  const hash = crypto.createHash('sha256').update(upload.buffer).digest('hex');
  const file = `${id}-${hash.slice(0, 16)}.png`;
  fs.writeFileSync(path.join(dir(), file), upload.buffer);
  return { file, hash: hash.slice(0, 16), width: upload.size.width, height: upload.size.height };
}
function dropPicture(picture) {
  if (!picture?.file || !/^[0-9a-f]{10}-[0-9a-f]{16}\.png$/.test(picture.file)) return;
  fs.rmSync(path.join(dir(), picture.file), { force: true });
}

const keyOf = (item) => (item.picture ? `${item.id}${item.picture.hash.slice(0, 6)}` : null);
const capeId = (item) => (item.type === 'cape' && item.picture ? `item/${keyOf(item)}` : null);

/** The panel's fields → a clean item (without the picture, which comes as an upload token). */
function itemFields(body, { existing = null } = {}) {
  const code = normalize(body.code ?? existing?.code);
  if (!CODE.test(code)) throw problem(400, 'Kod: od 4 do 24 znaków – litery, cyfry, „-” i „_” (np. TEST2026).');
  if (taken(code, existing)) throw problem(409, `Kod ${code} już jest – wymyśl inny.`);
  const name = line(body.name ?? existing?.name, 40);
  if (!name) throw problem(400, 'Nazwij przedmiot – tak zobaczą go gracze w launcherze (np. „Peleryna Zima 2026”).');
  // (a thing of the launcher may be swapped for another one, also an emote for a hat – a picture stays the picture it is)
  const swap = existing && THINGS.includes(existing.type) && THINGS.includes(body.type);
  const type = existing && !swap ? existing.type : body.type;
  if (!ITEM_TYPES.includes(type)) throw problem(400, 'Wybierz, co daje kod: rzecz z launchera (tytuł, wejście, graffiti, ubranie…), peleryna z obrazka albo skin.');
  const out = { code, name, type, description: line(body.description ?? existing?.description, 140) };
  if (type === 'skin') out.variant = (body.variant ?? existing?.variant) === 'slim' ? 'slim' : 'classic';
  if (type === 'cosmetic') {
    const slot = body.slot ?? existing?.ref?.slot;
    const id = body.ref ?? body.id ?? existing?.ref?.id;
    if (!UNLOCKS[slot]?.includes(id)) throw problem(400, 'Wybierz rzecz, którą kod ma dawać.');
    out.ref = { slot, id };
  }
  if (type === 'emote') {
    const id = body.emote ?? existing?.emote;
    if (!UNLOCK_EMOTES.includes(id)) throw problem(400, 'Wybierz emotkę, którą kod ma dawać.');
    out.emote = id;
  }
  const gives = thingOf(out);
  if (seasonThings.seasonOf(gives)) throw problem(400, `„${seasonThings.BY_KEY.get(gives).name}” to nagroda z sezonu – można ją tylko wbić, nie da się jej dać kodem.`);
  // a limited edition that is over cannot be put on a new code (src/web/limited.js) – one that has it already may be edited
  if (gives && gives !== (existing && thingOf(existing))) {
    const late = limited.stateOf(limited.editionOf(gives)) === 'over' ? limited.refusal(limited.editionOf(gives), NAMES[out.ref?.slot ?? 'emote']?.[out.ref?.id ?? out.emote] ?? 'Ta rzecz', { after: 'Kod już nic by nie dał.' }) : null;
    if (late) throw problem(400, late);
  }
  const num = (value, fallback) => (value === undefined ? fallback : value === '' || value === null ? null : Number(value));
  out.maxPeople = num(body.maxPeople, existing?.maxPeople ?? null);
  if (out.maxPeople !== null && (!Number.isInteger(out.maxPeople) || out.maxPeople < 1 || out.maxPeople > MAX_OWNERS)) throw problem(400, 'Ile osób może go dostać: liczba od 1 (albo puste – bez limitu).');
  if (existing && out.maxPeople !== null && out.maxPeople < existing.owners.length) throw problem(400, `Ma go już ${existing.owners.length} osób – limit nie może być mniejszy.`);
  out.days = num(body.days, existing?.days ?? null);
  if (out.days !== null && (!Number.isInteger(out.days) || out.days < 1 || out.days > MAX_DAYS)) throw problem(400, 'Na ile dni: liczba od 1 (albo puste – na zawsze).');
  out.expiresAt = num(body.expiresAt, existing?.expiresAt ?? null);
  if (out.expiresAt !== null && !(Number.isFinite(out.expiresAt) && (out.expiresAt > Date.now() || out.expiresAt === existing?.expiresAt))) throw problem(400, 'Do kiedy można go zdobyć: data w przyszłości (albo puste – bez końca).');
  // a start that has passed already means „od zaraz”
  out.startsAt = num(body.startsAt, existing?.startsAt ?? null);
  if (out.startsAt !== null && !Number.isFinite(out.startsAt)) throw problem(400, 'Od kiedy: wybierz datę w kalendarzu (albo puste – od zaraz).');
  if (out.startsAt !== null && out.startsAt <= Date.now() && out.startsAt !== existing?.startsAt) out.startsAt = null;
  if (out.startsAt !== null && out.expiresAt !== null && out.expiresAt <= out.startsAt) throw problem(400, 'Koniec musi być po początku – popraw „Od kiedy” albo „Do kiedy”.');
  out.price = num(body.price, existing?.price ?? null);
  if (out.price !== null && (!Number.isInteger(out.price) || out.price < 1 || out.price > MAX_PRICE)) throw problem(400, `Cena w sklepie: liczba młotków od 1 do ${MAX_PRICE} (albo puste – przedmiot tylko na kod).`);
  out.og = body.og === undefined ? existing?.og ?? false : body.og === true;
  out.plusOnly = body.plusOnly === undefined ? existing?.plusOnly ?? false : body.plusOnly === true;
  const nicks = body.nicks === undefined ? existing?.nicks ?? [] : String(Array.isArray(body.nicks) ? body.nicks.join(',') : body.nicks ?? '').split(/[\s,;]+/).filter(Boolean);
  if (nicks.some((n) => !/^\w{3,16}$/.test(n))) throw problem(400, 'Tylko dla kont: nicki Minecraft oddzielone przecinkami (3–16 znaków: litery, cyfry, _).');
  out.nicks = [...new Set(nicks.map((n) => n.toLowerCase()))].slice(0, 200);
  return out;
}

function pictureOf(token, type) {
  const u = typeof token === 'string' ? uploads.get(token) : null;
  if (!u) throw problem(400, 'Wybierz obrazek jeszcze raz – od jego wgrania minęło za dużo czasu (albo bot był w międzyczasie uruchamiany ponownie).');
  if (u.type !== type) throw problem(400, type === 'cape' ? 'Ten obrazek był przygotowany jako skin – wgraj go jako pelerynę.' : 'Ten obrazek był przygotowany jako peleryna – wgraj go jako skin.');
  return u;
}

function addItem(body, by) {
  if (items().length >= MAX_ITEMS) throw problem(409, `Jest już ${MAX_ITEMS} przedmiotów – usuń stare, zanim dodasz nowe.`);
  const fields = itemFields(body);
  const needsPicture = fields.type === 'cape' || fields.type === 'skin';
  const upload = needsPicture ? pictureOf(body.picture, fields.type) : null;
  let id;
  do id = crypto.randomBytes(5).toString('hex');
  while (findItem(id));
  const item = { id, ...fields, ...(upload && { picture: savePicture(id, upload) }), active: true, owners: [], createdAt: Date.now(), createdBy: by ?? null };
  if (upload) uploads.delete(body.picture);
  data(true).items.unshift(item);
  store.saveCodes();
  return item;
}

function updateItem(id, body) {
  const item = findItem(id);
  if (!item) throw problem(404, 'Nie ma takiego przedmiotu.');
  if (Object.keys(body).length === 1 && body.active !== undefined) item.active = body.active !== false;
  else if (body.end === true) {
    // „Zakończ teraz”: over from this moment – who has it keeps it, nobody new gets it
    if (item.expiresAt && Date.now() >= item.expiresAt) throw problem(409, 'Ta edycja już się skończyła.');
    item.expiresAt = Date.now();
    if (item.startsAt > item.expiresAt) item.startsAt = null;
  } else {
    const fields = itemFields(body, { existing: item });
    if (body.picture && (item.type === 'cape' || item.type === 'skin')) {
      const upload = pictureOf(body.picture, item.type);
      const old = item.picture;
      item.picture = savePicture(item.id, upload);
      uploads.delete(body.picture);
      if (old?.file !== item.picture.file) dropPicture(old);
    }
    if (fields.type === 'emote') delete item.ref;
    if (fields.type === 'cosmetic') delete item.emote;
    Object.assign(item, fields, { active: body.active === undefined ? item.active : body.active !== false });
  }
  store.saveCodes();
  return item;
}

function removeItem(id) {
  const item = findItem(id);
  if (!item) return null;
  data().items = items().filter((i) => i !== item);
  dropPicture(item.picture);
  store.saveCodes();
  return item;
}

/** Takes an item back from one player (the panel's list of who has it). */
function takeBack(id, mc) {
  const item = findItem(id);
  if (!item) throw problem(404, 'Nie ma takiego przedmiotu.');
  const before = item.owners.length;
  item.owners = item.owners.filter((o) => o.mc !== mc);
  store.saveCodes();
  return item.owners.length < before;
}

const holds = (owner, now) => owner && (owner.until == null || owner.until > now);

/** The catalogue's key of what an item gives ('<kind>/<id>') – null for one with its own picture (a cape, a skin). */
const thingOf = (item) => (item.type === 'cosmetic' && item.ref ? `${item.ref.slot}/${item.ref.id}` : item.type === 'emote' ? `emote/${item.emote}` : null);
/**
 * When an item can be got: { from, until } – its own dates together with the limited edition of the catalogue thing it
 * gives (the later start, the earlier end) – null: always.
 */
function windowOf(item) {
  const key = thingOf(item);
  return limited.both({ from: item.startsAt, until: item.expiresAt }, key ? limited.editionOf(key) : null);
}
/**
 * The dates players are told as „Edycja limitowana” – null when there is no edition. An item's own date makes one when
 * the item is something nobody else sells: its own picture, an OG piece, a thing on the Sklep's „Tylko w Sklepie”. A
 * plain code for a thing the Sklep sells anyway only stops working – that is no edition, unless the thing itself has one.
 */
function editionOf(item) {
  const key = thingOf(item);
  const own = item.expiresAt && (!key || item.og || item.price != null) ? { from: item.startsAt, until: item.expiresAt } : null;
  return limited.both(own, key ? limited.editionOf(key) : null);
}
/**
 * Why nobody new can get the item now – a Polish sentence, or null when it can be got, as far as its dates go. An edition
 * says so (limited.refusal); a plain code only says when it worked – and never stops a prize the owner picked himself.
 */
function lateFor(item, { now = Date.now(), wonAt = null, prize = false, after = '' } = {}) {
  const edition = limited.refusal(editionOf(item), item.name, { now, wonAt, after });
  if (edition || prize) return edition;
  const win = windowOf(item);
  const state = limited.stateOf(win, now);
  if (state === 'over') return `Ten kod działał do ${limited.moment(win.until)}.`;
  return state === 'waits' ? `Ten kod zacznie działać ${limited.moment(win.from)} – wpisz go wtedy jeszcze raz.` : null;
}

/**
 * The item becomes the account's (a code typed in, or bought in „Sklep”): the rules of who may have it, the piece's
 * number, how long it stays. prize: a prize the owner picked himself (a Discord giveaway – shop.prizeThing): the code
 * being switched off, its nick list and Hammer+ only do not stop it – the number of pieces and the end of its edition do
 * (wonAt: when the right to it arose – a win before the end counts). → { item, owner, already }
 */
function take(item, account, { plus = false, now = Date.now(), shop = false, prize = false, wonAt = null } = {}) {
  const mine = item.owners.find((o) => o.mc === account.mc);
  if (holds(mine, now)) return { item, owner: mine, already: true };
  if (!prize && !item.active) throw problem(410, shop ? 'Tego przedmiotu nie ma już w sklepie.' : 'Ten kod już nie działa.');
  const late = lateFor(item, { now, wonAt, prize, after: shop ? 'Nic nie zostało pobrane.' : prize ? '' : 'Kod nie został zużyty.' });
  if (late) throw problem(410, late);
  if (!prize) {
    if (item.nicks?.length && !item.nicks.includes(String(account.name ?? '').toLowerCase())) throw problem(403, shop ? 'Ten przedmiot jest przypisany do innego konta Minecraft.' : 'Ten kod jest przypisany do innego konta Minecraft.');
    if (item.plusOnly && !plus) throw problem(403, 'Ten przedmiot jest tylko dla graczy z Hammer+ – wpisz najpierw swój kod Hammer+ (Sklep → „Hammer+ i młotki” → „Mam kod”).');
  }
  if (item.maxPeople != null && item.owners.filter((o) => o !== mine).length >= item.maxPeople) throw problem(410, `Wszystkie sztuki są już rozdane (${item.maxPeople} z ${item.maxPeople}).`);
  // the piece's number (OG #n): never given twice – a piece taken back („Zabierz”) keeps its number used (item.issued)
  const n = mine?.n ?? Math.max(item.issued ?? 0, ...item.owners.map((o) => o.n ?? 0)) + 1;
  const owner = { mc: account.mc, nick: line(account.name, 16), at: now, n, until: item.days ? now + item.days * DAY : null, ...(shop && { shop: true }) };
  if (mine) {
    delete mine.shop;
    Object.assign(mine, owner);
  } else {
    item.owners.push(owner);
    item.issued = n;
  }
  store.saveCodes();
  return { item, owner: mine ?? owner, already: false };
}

/**
 * A player types a code in the launcher. account: { mc, name } (checked with Mojang); plus: their Hammer+ runs.
 * → { item, owner, already } – or a problem with a Polish sentence.
 */
function redeem(codeRaw, account, { plus = false, now = Date.now() } = {}) {
  const code = normalize(codeRaw);
  if (!code) throw problem(400, 'Wpisz kod.');
  const item = itemByCode(code);
  if (!item) {
    if (findPromo(code)) throw problem(404, 'To kod promocyjny – wpisz go na stronie przy kupnie Hammer+, w okienku „Dla którego konta Minecraft?”.');
    throw problem(404, 'Nie ma takiego kodu – sprawdź pisownię.');
  }
  return take(item, account, { plus, now });
}

/** Can this account still get the item (in „Sklep”)? → null, or the Polish sentence why not. */
function unavailable(item, account, { plus = false, now = Date.now() } = {}) {
  if (!item.active || lateFor(item, { now })) return 'Nie ma go już w sklepie.';
  if (item.nicks?.length && !item.nicks.includes(String(account?.name ?? '').toLowerCase())) return 'Dla wybranych kont.';
  if (item.maxPeople != null && item.owners.length >= item.maxPeople) return 'Wyprzedane.';
  if (item.plusOnly && !plus) return 'Tylko dla graczy z Hammer+.';
  return null;
}

/** Other parts of the site that give accounts things (src/web/shop.js): (mc, now) → [{ item, owner }]. */
const sources = [];
const addSource = (fn) => (sources.includes(fn) ? null : sources.push(fn));

/** The items this account holds now (not run out): [{ item, owner }]. */
function ownedBy(mc, now = Date.now()) {
  const out = [];
  for (const item of items()) {
    const owner = item.owners.find((o) => o.mc === mc);
    if (holds(owner, now)) out.push({ item, owner });
  }
  for (const source of sources) out.push(...source(mc, now));
  return out;
}

/** For how long the account may use this: ms, 0 = for good – null when it does not hold it through a code. */
function untilOf(found) {
  if (!found.length) return null;
  return found.reduce((best, { owner }) => (best === 0 || owner.until == null ? 0 : Math.max(best, owner.until)), -1);
}
/** The item behind an item cape – by its id, so a cape worn before the picture changed is still that item. */
function itemOfCape(cape) {
  const m = typeof cape === 'string' ? /^item\/([0-9a-f]{10})[0-9a-f]{6}$/.exec(cape) : null;
  const item = m ? findItem(m[1]) : null;
  return item?.type === 'cape' && item.picture ? item : null;
}
/** A cape through a code: 'item/<key>' (a picture) or one of the Hammer+ capes unlocked. → until (ms, 0 = for good) | null */
function capeUntil(mc, cape, now = Date.now()) {
  const picture = itemOfCape(cape);
  return untilOf(ownedBy(mc, now).filter(({ item }) => (picture && item === picture) || (item.type === 'cosmetic' && item.ref.slot === 'cape' && item.ref.id === cape)));
}
/** What an item cape is called now (its picture may have changed since it was picked) – other capes as they are. */
const currentCape = (cape) => (isItemCape(cape) ? (itemOfCape(cape) ? capeId(itemOfCape(cape)) : null) : cape);
const cosmeticUntil = (mc, slot, id, now = Date.now()) => untilOf(ownedBy(mc, now).filter(({ item }) => item.type === 'cosmetic' && item.ref.slot === slot && item.ref.id === id));
const emoteUntil = (mc, emote, now = Date.now()) => untilOf(ownedBy(mc, now).filter(({ item }) => item.type === 'emote' && item.emote === emote));
/** An item cape by its key (GET /api/launcher/items/<key>.png) → the file | null */
function pictureFile(key) {
  const m = KEY.exec(String(key ?? ''));
  const item = m ? findItem(m[1]) : null;
  if (!item?.picture || keyOf(item) !== key) return null;
  const file = path.join(dir(), item.picture.file);
  return fs.existsSync(file) ? file : null;
}
const isItemCape = (cape) => typeof cape === 'string' && /^item\/[0-9a-f]{16}$/.test(cape);
/** Is there an item behind this 'item/<key>' cape? */
const itemCapeExists = (cape) => isItemCape(cape) && Boolean(itemOfCape(cape));

/** An item as the launcher shows it (owner: what this account has of it). limited: { until, from? } – its limited edition. */
function publicItem(item, owner = null) {
  const key = keyOf(item);
  const edition = limited.publicOf(editionOf(item));
  return {
    id: item.id, name: item.name, description: item.description || '', type: item.type, og: Boolean(item.og), plusOnly: Boolean(item.plusOnly),
    ...(item.maxPeople != null && { total: item.maxPeople }),
    ...(owner && { n: owner.n, until: owner.until ?? null, at: owner.at }),
    ...(item.type === 'cape' && key && { cape: capeId(item), picture: `/api/launcher/items/${key}.png` }),
    ...(item.type === 'skin' && key && { picture: `/api/launcher/items/${key}.png`, variant: item.variant ?? 'classic' }),
    ...(item.type === 'cosmetic' && { slot: item.ref.slot, ref: item.ref.id }),
    ...(item.type === 'emote' && { emote: item.emote }),
    ...(item.type === 'sky' && { sky: item.sky }),
    ...((item.shop || owner?.shop) && !item.season && { shop: true }), // bought with młotki in „Sklep”
    ...(item.season && { season: item.season }), // won in that season (src/web/seasons.js) – or its „OG” bought later
    ...(item.earned && { earned: true }), // a title earned by playing (src/web/titles.js)
    ...(edition && !item.earned && { limited: edition }),
  };
}

/**
 * What the launcher writes for Hammer Client – the ids usable without Hammer+: { capes, wings, halo, hat, pet, trail,
 * emotes, skies, sword, pickaxe, bow, shield, axe, trident, rod, shirt, pants, shoes, hands, neck, face, back, aura, elytra, boat, horse, title,
 * entrance, walk, pose, spray } (trail and the item skins: bought in
 * „Sklep” or on a code; skies: on a code or bought before 18 December – Hammer+ gives every sky; a launcher before
 * 2.0.1 does not read them; the wardrobe slots: a launcher or a Hammer Client that does not know them leaves them be).
 * season false: without the things won in a season.
 */
function unlocked(mc, now = Date.now(), { season = true } = {}) {
  const out = { capes: [], wings: [], halo: [], hat: [], pet: [], trail: [], emotes: [], skies: [], ...Object.fromEntries([...ITEM_SKIN_SLOTS, ...WARDROBE_SLOTS, ...TRAVEL_SLOTS, ...STYLE_SLOTS, 'spray'].map((slot) => [slot, []])) };
  for (const { item } of ownedBy(mc, now)) {
    if (item.season && !season) continue; // (a launcher and a Hammer Client that do not know the seasons' things)
    if (item.type === 'cape' && capeId(item)) out.capes.push(capeId(item));
    if (item.type === 'cosmetic') (item.ref.slot === 'cape' ? out.capes : out[item.ref.slot])?.push(item.ref.id);
    if (item.type === 'emote') out.emotes.push(item.emote);
    if (item.type === 'sky') out.skies.push(item.sky);
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])];
  return out;
}

/** An item as the panel lists it. */
/** One person who has an item on a code, as the panel lists them („Kto ma” – GET /api/admin/codes/items/<id>/owners). */
const ownerRow = (o, now = Date.now()) => ({ mc: o.mc, nick: o.nick, n: o.n, at: o.at, until: o.until ?? null, holds: holds(o, now) });

function itemRow(item, now = Date.now()) {
  const holding = item.owners.filter((o) => holds(o, now));
  const at = limited.stateOf(windowOf(item), now);
  const state = !item.active ? 'off' : at === 'over' ? 'expired' : item.maxPeople != null && item.owners.length >= item.maxPeople ? 'gone' : at === 'waits' ? 'waits' : 'on';
  return {
    id: item.id, code: item.code, name: item.name, description: item.description, type: item.type, typeName: kindName(item),
    variant: item.variant ?? null, ref: item.ref ?? null, refName: item.ref ? `${SLOT_NAMES[item.ref.slot]}: ${NAMES[item.ref.slot]?.[item.ref.id] ?? item.ref.id}` : item.emote ? `Emotka: ${NAMES.emote[item.emote] ?? item.emote}` : null, emote: item.emote ?? null,
    og: item.og, maxPeople: item.maxPeople, plusOnly: item.plusOnly, price: item.price ?? null, bought: item.owners.filter((o) => o.shop).length, nicks: item.nicks ?? [], startsAt: item.startsAt ?? null, expiresAt: item.expiresAt, days: item.days, active: item.active, state,
    // window: when it can really be got (its own dates and the edition of the thing it gives); edition: players see „Edycja limitowana”
    window: windowOf(item), edition: Boolean(editionOf(item)),
    picture: keyOf(item) ? `/api/launcher/items/${keyOf(item)}.png` : null, size: item.picture ? `${item.picture.width}×${item.picture.height}` : null,
    owners: item.owners.length, holding: holding.length,
    recent: item.owners.slice(-30).reverse().map((o) => ownerRow(o, now)),
    createdAt: item.createdAt, createdBy: item.createdBy,
  };
}

module.exports = {
  CODE, PROMO_KINDS, CREATOR_PLATFORMS, ITEM_TYPES, UNLOCKS, ITEM_SKIN_SLOTS, WARDROBE_SLOTS, TRAVEL_SLOTS, STYLE_SLOTS, FREE_SPRAYS, EARNED_TITLES, OWNER_TITLES, PLUS_TITLES, UNLOCK_EMOTES, DUO_EMOTES, CREW_EMOTES, SLOT_NAMES, TYPE_NAMES, kindName, NAMES, HOLD_MS, PICTURE_LIMIT,
  normalize, taken, promos, findPromo, addPromo, updatePromo, removePromo, promoFields, quote, recordUse, promoRow, promoLabel, told, supported, heldBy, isLimited, minimum, money,
  ownPercent, percentOf, discounts, spanLabel, discountList,
  REWARD_TYPES, MAX_REWARD, rewardOf, rewardLabel, rewarded,
  items, findItem, itemByCode, addItem, updateItem, removeItem, takeBack, stagePicture, checkPicture, pngSize, redeem, take, unavailable, thingOf, windowOf, editionOf, lateFor, addSource, ownedBy, MAX_PRICE,
  capeUntil, cosmeticUntil, emoteUntil, pictureFile, isItemCape, itemCapeExists, currentCape, itemOfCape, publicItem, unlocked, itemRow, ownerRow, keyOf, capeId,
};
