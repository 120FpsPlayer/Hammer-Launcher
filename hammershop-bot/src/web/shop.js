'use strict';

/**
 * „Sklep” – Hammer Launcher's shop and its currency, młotki 🔨 (Hammer Launcher's own site).
 *
 * A wallet belongs to a Minecraft account, like Hammer+. Młotki come from:
 *   · packs bought by card – the launcher's „Sklep” → „Hammer+ i młotki” opens Stripe's page for the account that is signed in
 *     (POST /api/launcher/shop/checkout, src/web/server.js – an order of the kind 'hammers'; paid → creditOrder);
 *   · the daily gift of an active Hammer+ (claim – once a Polish day);
 *   · a creator code (src/web/codes.js): someone bought Hammer+ or a pack with the creator's code – the creator's
 *     reward lands in the wallet of their Minecraft account (rewardCreator – once per order);
 *   · „Wspieraj twórcę” (support): a player typed a creator's code in the launcher's Sklep – for SUPPORT_DAYS days every
 *     purchase with młotki in the Sklep gives the code's creator SUPPORT_PERCENT of what was paid (new młotki, the
 *     price does not change; why: 'support'); then the code has to be typed again;
 *   · the owner (grant – the panel's „Daj młotki”, Hammer AI).
 *   · (a present from a friend is a thing, never młotki: src/web/friendgifts.js)
 *   · a prize (prize – a Discord giveaway with młotki, src/features/ai/prizes.js): once per win, whatever asks twice;
 * and are spent on:
 *   · the shop's own catalogue: one cape, cosmetic, emote, trail or item skin for good ('<kind>/<id>' – kept in the
 *     wallet's `owned`; an item skin's kind is its slot: 'sword/sword_fire'). An active Hammer+ lends every one of them
 *     but the titles (src/web/plusset.js – the owner's switches „W Hammer+”) for as long as it runs and makes buying
 *     cheaper (plusset.percent(), 50 % until the owner sets another number): what is bought is the account's for good, also
 *     what was bought while Hammer+ lent it („Kup na zawsze”). Skies are no longer sold (the owner, 18
 *     December: „niebo to jest część klienta, a nie kosmetyków”): Hammer+ gives every one of them (plusset.ALWAYS) –
 *     they stay in BUILT_IN only so a sky bought or won before still counts as the account's (not on sale: FOR_SALE);
 *   · items on a code that have a price (src/web/codes.js – 'item/<id>'): capes from a picture, skins, limited „OG”
 *     pieces – what Hammer+ does not unlock. Buying one adds the account to the item's owners, with its piece number;
 *   · przekuwanie: an own colour, glow, specks, an engraved word on a thing one has for good (src/web/reforge.js).
 *
 * A thing can also be won (prizeThing – a Discord giveaway): it becomes the account's the very way a purchase makes it
 * (`owned` for the catalogue, codes.take for an item on a code), once per win, and nothing is taken for it.
 *
 * A thing of the catalogue can be a limited edition (src/web/limited.js – the owner, 24 December): from a day, until a
 * day. Then it is on the shelves only while the edition runs; after its end nobody new gets it by any way, and whoever has
 * it keeps it (setLimited, limitedRows – /admin → „Sklep” → „Edycje limitowane”).
 *
 * The things of a season (src/web/seasonthings.js, seasons.js) are in the catalogue but not for sale: they are won in
 * their month and nothing here gives or sells one – until the owner puts one of a season that is over into the Sklep by
 * hand (/admin → „Sezony”: seasonShelf { '<kind>/<id>': { price, until | null, at, by } }). Such a thing has its own price
 * (Hammer+ neither lends it nor takes anything off), an „OG” mark with its season, and is never the random deal.
 *
 * What an account bought counts wherever an item on a code counts (codes.ownedBy – this module is one of its sources):
 * wearing it, other players seeing it, Hammer Client's `unlocked` list – also in launchers that know nothing of a shop.
 *
 * Prices are whole młotki. The defaults follow the Hammer+ price list (100 🔨 ≈ 1 zł). „Okazja dnia”: one thing of the
 * catalogue is cheaper each Polish day (the same one for everybody); with Hammer+ its discount comes on top
 * (priceFor – both are shown). The packs, the prices, the daily gift, the deal, what Hammer+ gives for free and its
 * discount are the owner's to change in the panel („Sklep”).
 *
 * The launcher's API is in src/web/launcher.js (GET shop, POST shop/buy, shop/claim, shop/support, shop/checkout), with the
 * community session (X-Hammer-Session) saying whose wallet it is.
 */

const crypto = require('node:crypto');
const store = require('./store');
const codes = require('./codes');
const plusset = require('./plusset'); // what Hammer+ gives for free, and its discount on the rest
const limited = require('./limited'); // „Edycja limitowana”: until when a thing can be got
const seasonThings = require('./seasonthings'); // what can only be won in one season
/** (asked for only when a sentence needs it: utils brings discord.js along, and the launcher's tests read this list without the bot's packages) */
const count = (...of) => require('../lib/utils').count(...of);
const seasonOf = seasonThings.seasonOf;

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const HAMMER = '🔨';
const MAX_BALANCE = 100_000_000;
const MAX_GRANT = 1_000_000;
const MAX_PRIZE = 100_000; // młotki one winner can get from one prize
const MAX_PACKS = 6;
const LEDGER = 30;
const DAILY = 10;
const DEAL = 30; // percent
const SUPPORT_PERCENT = 10; // „Wspieraj twórcę”: the creator's part of a purchase, until the owner sets another
const SUPPORT_DAYS = 14; // how long a typed creator code holds
const MAX_SUPPORT_PERCENT = 50;
const MAX_SUPPORT_DAYS = 60;
const DAY_MS = 86_400_000;
const GONE = 'Tego nie ma już w sklepie – odśwież sklep.';
const PROMO_LABEL = 16; // what the launcher keeps of a code's label (hammer-launcher/src/main/hammers.js cleanPromo)

/** The moving capes cost more than the still ones (the launcher's capes.json says which move). */
const MOVING_CAPES = ['flame', 'sparks', 'waves', 'aurora', 'galaxy', 'lava', 'digital', 'winternight', 'storm', 'portal', 'rainbow', 'neoncity', 'reef', 'equalizer', 'fireworks', 'dragonfire', 'jadedragon', 'ronin', 'blackhole', 'wolfmoon', 'nightexpress', 'clockwork', 'koipond', 'skyisland', 'stainedglass', 'crystalcave', 'spellbook', ...seasonThings.idsOf('cape')];
/** No cape of its own but the right to wear one's own: the designer and a cape from one's own picture (plusset.FEATURES). */
const CAPE_MAKERS = ['design', 'custom'];
/**
 * The Hammer+ skies of Hammer Client (core/Skies.java – IDS after the first FREE) and their Polish names (pl_pl.json).
 * Not sold any more – Hammer+ gives them all; kept for the skies accounts bought or won before (still theirs).
 */
const SKIES = Object.freeze({
  sky_space: 'Kosmos', sky_blackhole: 'Czarna dziura', sky_eclipse: 'Zaćmienie', sky_retro: 'Retro', sky_nebula: 'Mgławica', sky_bloodmoon: 'Krwawy księżyc',
  sky_golden: 'Złota godzina', sky_dawn: 'Świt', sky_pastel: 'Pastele', sky_icy: 'Lodowe', sky_storm: 'Burza', sky_toxic: 'Toksyczne',
  sky_ocean: 'Głębia oceanu', sky_alien: 'Obca planeta', sky_rainbow: 'Tęcza', sky_cherry: 'Wiśniowe', sky_amethyst: 'Ametyst', sky_neon: 'Neon',
  sky_ringworld: 'Planeta pierścieni', sky_moonrise: 'Wschód księżyca', sky_comet: 'Kometa', sky_violet: 'Fioletowa zorza',
});
/** What the catalogue sells, with the price a kind has until the owner sets another one. */
const KINDS = Object.freeze({
  emote: { name: 'Emotka', price: 150 },
  trail: { name: 'Smuga', price: 300 },
  halo: { name: 'Aureola', price: 300 },
  hat: { name: 'Czapka', price: 350 },
  cape: { name: 'Peleryna', price: 400 },
  capeMoving: { name: 'Ruchoma peleryna', price: 600 },
  capeMaker: { name: 'Twoja własna peleryna', price: 500 }, // „Kreator peleryny” and „Własna peleryna z obrazka” (the owner's price)
  wings: { name: 'Skrzydła', price: 700 },
  pet: { name: 'Zwierzak', price: 800 },
  // the wardrobe: clothes over the skin, things on the face and the back, an aura round the player
  shirt: { name: 'Koszulka / bluza', price: 500 },
  pants: { name: 'Spodnie', price: 400 },
  shoes: { name: 'Buty', price: 250 },
  hands: { name: 'Na dłonie', price: 250 },
  neck: { name: 'Na szyję', price: 250 },
  face: { name: 'Na twarz', price: 250 },
  back: { name: 'Na plecy', price: 400 },
  aura: { name: 'Aura', price: 600 },
  // the price of every item skin (sword, pickaxe, bow, shield, axe, trident, rod – codes.ITEM_SKIN_SLOTS), whichever slot it dresses
  itemSkin: { name: 'Skórka przedmiotu', price: 450 },
  // launcher 2.0.6: a title over the nickname, what is seen where a player joins, graffiti for the walls
  title: { name: 'Tytuł nad nickiem', price: 200 },
  entrance: { name: 'Wejście z efektem', price: 450 },
  // launcher 2.1.1: how a player walks and how they stand
  walk: { name: 'Chód', price: 400 },
  pose: { name: 'Poza', price: 300 },
  spray: { name: 'Graffiti', price: 200 },
  // launcher 2.1.2: the look of the elytra, things round the boat and on the horse (codes.TRAVEL_SLOTS)
  elytra: { name: 'Elytra', price: 500 },
  boat: { name: 'Na łódkę', price: 500 },
  horse: { name: 'Na konia', price: 500 },
});
/** The packs until the owner sets his own: price in the smallest unit of the site's currency (grosze). */
const DEFAULT_PACKS = Object.freeze([
  Object.freeze({ id: 'p1000', hammers: 1000, price: 1000 }),
  Object.freeze({ id: 'p2500', hammers: 2500, price: 2200 }),
  Object.freeze({ id: 'p5000', hammers: 5000, price: 4000 }),
]);

/**
 * The shop's own catalogue: [{ key '<kind>/<id>', kind, id, name, priceKind, sale, season? }] – every Hammer+ look, sold one by
 * one. sale false: a thing that is not sold (the skies – no longer; the titles to earn – never; a season's things – only
 * won) – it only stays an account's own when it was bought or won before (BY_KEY); the shelves, the prices, the deal and
 * every picker use FOR_SALE.
 */
const BUILT_IN = (() => {
  const out = [];
  const add = (kind, id, name, priceKind = kind, sale = true) => {
    const season = seasonOf(`${kind}/${id}`);
    out.push(Object.freeze({ key: `${kind}/${id}`, kind, id, name, priceKind, sale: sale && !season, ...(season && { season }) }));
  };
  for (const id of codes.UNLOCKS.cape) add('cape', id, codes.NAMES.cape[id], MOVING_CAPES.includes(id) ? 'capeMoving' : CAPE_MAKERS.includes(id) ? 'capeMaker' : 'cape');
  for (const slot of ['wings', 'halo', 'hat', 'pet', 'trail', ...codes.WARDROBE_SLOTS, ...codes.TRAVEL_SLOTS]) for (const id of codes.UNLOCKS[slot]) add(slot, id, codes.NAMES[slot][id]);
  for (const id of codes.UNLOCK_EMOTES) add('emote', id, codes.NAMES.emote[id]);
  for (const [id, name] of Object.entries(SKIES)) add('sky', id, name, null, false);
  for (const slot of codes.ITEM_SKIN_SLOTS) for (const id of codes.UNLOCKS[slot]) add(slot, id, codes.NAMES[slot][id], 'itemSkin');
  // (the titles to earn – src/web/titles.js – are in the catalogue but never on a shelf: a code or a prize can still give one)
  for (const slot of [...codes.STYLE_SLOTS, 'spray']) {
    for (const id of codes.UNLOCKS[slot]) {
      const sale = slot !== 'title' || !codes.EARNED_TITLES.includes(id);
      add(slot, id, codes.NAMES[slot][id], sale ? slot : null, sale);
    }
  }
  return Object.freeze(out);
})();
const BY_KEY = new Map(BUILT_IN.map((e) => [e.key, e]));
/** What the Sklep sells (and the owner prices, puts in the deal, gives in offers, giveaways and gift codes). */
const FOR_SALE = Object.freeze(BUILT_IN.filter((e) => e.sale));
const SALE = new Map(FOR_SALE.map((e) => [e.key, e]));
// (a look of the elytra says the word itself – „Smocza elytra” –, after its kind it is said once: „Elytra: Smocza”)
const labelOf = (entry) => (entry.priceKind === 'capeMaker' || entry.season ? entry.name : `${KINDS[entry.kind]?.name ?? (entry.kind === 'sky' ? 'Niebo' : codes.SLOT_NAMES[entry.kind])}: ${entry.kind === 'elytra' ? entry.name.replace(/\s?elytra\s?/i, '') : entry.name}`);

/**
 * A bought thing of the catalogue as an item (codes.js reads it like an item on a code). Its id is made from the key,
 * so a launcher from before the shop lists it among „Twoje przedmioty” and can wear it.
 */
const virtualId = (key) => crypto.createHash('sha1').update(`shop:${key}`).digest('hex').slice(0, 10);
const VIRTUAL = new Map(
  BUILT_IN.map((e) => {
    const base = { id: virtualId(e.key), name: labelOf(e), description: '', og: false, plusOnly: false, owners: [], shop: true, ...(e.season && { season: e.season }) };
    if (e.kind === 'emote') return [e.key, Object.freeze({ ...base, type: 'emote', emote: e.id })];
    if (e.kind === 'sky') return [e.key, Object.freeze({ ...base, type: 'sky', sky: e.id })];
    return [e.key, Object.freeze({ ...base, type: 'cosmetic', ref: Object.freeze({ slot: e.kind, id: e.id }) })];
  }),
);

// ───────────── Polish days ─────────────
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' });
const CLOCK_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/** 'YYYY-MM-DD' in Poland. */
const dayOf = (now = Date.now()) => DAY_FORMAT.format(new Date(now));
/** Milliseconds until the Polish day ends (an hour off on the two nights the clocks change – good enough for a countdown). */
function untilMidnight(now = Date.now()) {
  const [h, m, s] = CLOCK_FORMAT.format(new Date(now)).split(':').map(Number);
  return Math.max(1000, (86_400 - (h * 3600 + m * 60 + s)) * 1000);
}

/**
 * The limited edition of a thing by its key – a catalogue thing's own, or the one of an item on a code ('item/<id>') –
 * { from, until } | null. What the pickers (giveaways, gift codes) and the offers ask.
 */
function editionOf(key) {
  const id = /^item\/([0-9a-f]{10})$/.exec(String(key ?? ''))?.[1];
  if (!id) return limited.editionOf(key);
  const item = codes.findItem(id);
  return item ? codes.editionOf(item) : null;
}

// ───────────── Settings ─────────────
const data = (create = false) => store.shop(create);
const whole = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : null);
const dailyAmount = () => whole(data().daily, 0, 1000) ?? DAILY;
const dealPercent = () => whole(data().deal, 0, 90) ?? DEAL;
const supportPercent = () => whole(data().supportPercent, 0, MAX_SUPPORT_PERCENT) ?? SUPPORT_PERCENT;
const supportDays = () => whole(data().supportDays, 1, MAX_SUPPORT_DAYS) ?? SUPPORT_DAYS;
const kindPrice = (kind) => whole(data().kinds?.[kind], 1, codes.MAX_PRICE) ?? KINDS[kind].price;
/**
 * A season's thing the owner put into the Sklep by hand: { key, price, until (ms) | null, at, by } – null when it is not
 * there (the usual: a season's things are only won).
 */
function shelfOf(key) {
  const all = data().seasonShelf;
  const rec = seasonOf(key) && all && Object.hasOwn(all, key) ? all[key] : null;
  const price = whole(rec?.price, 1, codes.MAX_PRICE);
  return price ? { key, price, until: Number.isFinite(rec.until) ? rec.until : null, at: rec.at ?? 0, by: rec.by ?? null } : null;
}
/** Until when a thing can be got: its limited edition – for a season's thing the end of its time in the Sklep. */
const windowOf = (key) => (seasonOf(key) ? shelfOf(key) : limited.editionOf(key));
/** A thing's price without the deal – 0: the owner took it off the shelf (or it is no longer sold at all). */
const basePrice = (entry) => (entry.season ? shelfOf(entry.key)?.price ?? 0 : entry.sale ? whole(data().items?.[entry.key], 0, codes.MAX_PRICE) ?? kindPrice(entry.priceKind) : 0);
const discounted = (price, percent) => Math.max(5, Math.round((price * (100 - percent)) / 100 / 5) * 5);

/**
 * The thing the owner picked for „Okazja dnia” (/admin → Sklep): its entry while the pick holds – for good
 * (dealDay null) or only on that Polish day – and the thing is on sale; null: the day's own random thing.
 */
/** The capes that came with launcher 2.1.1 (NEW_IN_211 – the list of 2.0.6 beside it is „everything since redsun” without them). */
const NEW_CAPES_IN_211 = Object.freeze(['dragonfire', 'jadedragon', 'ronin', 'blackhole', 'wolfmoon', 'nightexpress', 'clockwork', 'koipond', 'skyisland', 'stainedglass', 'crystalcave', 'spellbook']);
/**
 * What came with launcher 2.0.6 (22–23 December): the whole wardrobe and the new capes, pets, hats, wings, halos and
 * trails – and the cape designer / own cape picture sold for młotki (an older launcher has only Hammer+ for them). A
 * launcher before it has no pictures of them and its Hammer Client cannot draw them, so while the PUBLISHED launcher is
 * older (store.currentRelease) they are not on the shelves: not in the catalogue of an older launcher, not in the deal
 * of the day, not on the Discord cards. The bot can then be deployed before that launcher is out; a 2.0.6 build itself
 * (the owner trying it before publishing) sees them at once. With no release published at all – a fresh server, the
 * tests – nothing waits. The panel's price list and the pickers (offers, giveaways, gift codes) show everything.
 */
const NEW_IN_206 = Object.freeze({
  cape: codes.UNLOCKS.cape.slice(codes.UNLOCKS.cape.indexOf('redsun')).filter((id) => !seasonOf(`cape/${id}`) && !NEW_CAPES_IN_211.includes(id)),
  wings: ['batwings', 'fairy', 'mech', 'galaxy',
    'dragonfly', 'leafwings', 'crystalwings', 'bonewings', 'pixelwings', 'cloudwings',
  ],
  halo: ['haloneon', 'halonature', 'halostar',
    'halocandy', 'haloroyal', 'halocyber', 'haloheart',
  ],
  hat: ['strawhat', 'astronaut', 'bunnyears', 'pirate', 'chef', 'cowboy', 'beanie', 'propeller', 'mushroom',
    'knighthelm', 'kabuto', 'beret', 'unicornhorn', 'dinohood', 'froghat', 'cakehat', 'antlers', 'ushanka', 'hardhat', 'tvhead', 'sombrero',
  ],
  pet: ['cat', 'dog', 'panda', 'penguin', 'owl', 'axolotl', 'slime', 'robot', 'turtle', 'bat',
    'bunny', 'duck', 'hedgehog', 'parrot', 'unicorn', 'ufo', 'snowman', 'frog', 'capybara', 'jellyfish',
  ],
  trail: ['notes', 'electric', 'magic', 'cherry', 'stardust',
    'souls', 'leaves', 'fireflies', 'shadow', 'ocean', 'toxic',
  ],
});
const WAITS_FOR = '2.0.6';
/** … and whole kinds: graffiti, entrances, titles, the looks of a shield, an axe and a trident. */
const NEW_KINDS_IN_206 = Object.freeze(['spray', 'entrance', 'title', 'shield', 'axe', 'trident']);
/** Whole kinds that came with launcher 2.1.1 (the owner, 29 December): a way of walking, a pose, a name for the pet. */
const NEW_KINDS_IN_211 = Object.freeze(['walk', 'pose', 'petName']);
/** … and single things: the black wings (30 December; the big wings made anew keep their old ids – an older launcher draws the old ones). */
const NEW_IN_211 = Object.freeze({
  cape: NEW_CAPES_IN_211,
  emote: ['backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic'],
  spray: ['spray_samurai', 'spray_dragonring', 'spray_shark', 'spray_fireskull', 'spray_astronaut', 'spray_robot', 'spray_stormwolf', 'spray_can', 'spray_dagger', 'spray_tntcube', 'spray_mushking', 'spray_catmask', 'spray_diamondhand', 'spray_wow', 'spray_koi'],
  wings: ['blackwings'],
  pet: ['redpanda', 'griffin', 'golem', 'octopus', 'gloomling', 'bluephoenix'],
  halo: ['halodragon', 'haloclock'],
  hat: ['dragonskull', 'ravencrown', 'crystalcrown', 'jester', 'cyberhood', 'octohat', 'volcano', 'pharaoh'],
  shirt: ['ninjagarb', 'dragonmail', 'royalcoat', 'streetjacket'],
  pants: ['ninjapants', 'dragonlegs', 'streetcargo'],
  shoes: ['tabi', 'dragonboots', 'highkicks'],
  hands: ['ninjabracers', 'dragonclaws'],
  neck: ['eyeamulet', 'snake'],
  face: ['kitsune', 'skullmask', 'ledmask'],
  back: ['twinblades', 'soulscythe', 'dragonegg', 'aquarium'],
  aura: ['spiritdragon', 'swordstorm', 'lotus'],
  sword: ['sword_vampire', 'sword_sakura', 'sword_dragon', 'sword_bone'],
  pickaxe: ['pickaxe_vampire', 'pickaxe_sakura', 'pickaxe_dragon', 'pickaxe_bone'],
  bow: ['bow_vampire', 'bow_sakura', 'bow_dragon', 'bow_bone'],
  shield: ['shield_vampire', 'shield_sakura', 'shield_dragon', 'shield_bone'],
  axe: ['axe_vampire', 'axe_sakura', 'axe_dragon', 'axe_bone'],
  trident: ['trident_vampire', 'trident_sakura', 'trident_dragon', 'trident_bone'],
});
/** What came with launcher 2.1.2 (31 December): the emotes for a crew – and whole kinds: the look of a fishing rod, of the elytra, things for a boat and a horse. */
const NEW_IN_212 = Object.freeze({
  emote: ['teamwave', 'teamdance', 'teamband', 'teamcamp', 'trumpet', 'drums'],
});
const NEW_KINDS_IN_212 = Object.freeze(['rod', 'elytra', 'boat', 'horse']);
/** What came with launcher 3.0.1 (1 January 2027): things that belong together – a demon's, a hero's of light, an inventor's, a pharaoh's, a storm's – and a few to hug. */
const NEW_IN_301 = Object.freeze({
  wings: ['demonwings', 'seraphwings', 'isiswings', 'steamwings'],
  halo: ['halosun', 'haloblackhole', 'halosakura', 'halopixel'],
  hat: ['aviator', 'wolfhood', 'spartan', 'ramhorns'],
  pet: ['cerberus', 'clockowl', 'scarab', 'astrocat', 'mimic', 'mushroomling'],
  shoes: ['rollerskates', 'pawslippers', 'demonhooves'],
  hands: ['demonfists', 'steamglove', 'rabands', 'catpaws', 'stormgauntlets', 'lightgauntlets'],
  neck: ['spikedcollar', 'pharaohcollar', 'wolfpelt', 'pocketwatch', 'monkbeads'],
  face: ['anubis', 'pixelshades', 'plaguemask'],
  back: ['stormhammer', 'parasol', 'steamengine', 'arcade'],
  aura: ['hellgate', 'gears', 'koipond', 'runestones'],
  elytra: ['elytra_demon', 'elytra_isis', 'elytra_canvas', 'elytra_glass'],
  boat: ['boat_bathtub', 'boat_steamer'],
  horse: ['horse_hell', 'horse_steam'],
});
/** The launcher a thing came with, when an older one cannot draw it – null: every launcher of the shop has it. */
const sinceOf = (e) => (e.season ? seasonThings.LAUNCHER : NEW_IN_301[e.kind]?.includes(e.id) ? '3.0.1' : NEW_KINDS_IN_212.includes(e.kind) || NEW_IN_212[e.kind]?.includes(e.id) ? '2.1.2' : NEW_KINDS_IN_211.includes(e.kind) || NEW_IN_211[e.kind]?.includes(e.id) ? '2.1.1' : codes.WARDROBE_SLOTS.includes(e.kind) || NEW_KINDS_IN_206.includes(e.kind) || NEW_IN_206[e.kind]?.includes(e.id) ? WAITS_FOR : null);
/** Is version a older than version b ('2.0.5' < '2.0.6' < '2.0.10')? An unreadable one counts as older. */
function olderThan(a, b) {
  const parts = (v) => (/^\d{1,4}\.\d{1,4}\.\d{1,4}/.test(String(v ?? '')) ? String(v).split('.').slice(0, 3).map((n) => parseInt(n, 10)) : [0, 0, 0]);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}
/** Is the launcher of that version still to come – one is published, and it is older? */
const waiting = (version) => {
  const published = store.currentRelease()?.version;
  return Boolean(published) && olderThan(published, version);
};
/** Is the thing on the shelves – for everybody (the deal, the Discord cards), or for a launcher of this version? */
function onShelf(entry, launcher = null) {
  const since = sinceOf(entry);
  // (a season's thing: never to a launcher that is known to be too old for it, whatever is published)
  if (entry.season && launcher && olderThan(launcher, since)) return false;
  return !since || !waiting(since) || Boolean(launcher && !olderThan(launcher, since));
}
/**
 * An item on a code that the asking launcher does not know yet: the version that brought its thing – null when it does
 * (or the launcher says no version). A launcher before 2.0.6 took such a code without a word and showed nothing.
 */
function needsLauncher(item, launcher) {
  const entry = item?.type === 'cosmetic' ? BY_KEY.get(`${item.ref?.slot}/${item.ref?.id}`) : null;
  const since = entry && launcher ? sinceOf(entry) : null;
  return since && olderThan(launcher, since) ? since : null;
}
/** The version a thing waits for, while the published launcher is older (the pickers say it) – null: everybody has it. */
const waitsFor = (entry) => (onShelf(entry) ? null : sinceOf(entry));
/** The thing's price on the shelves: 0 while it waits for its launcher, and outside its limited edition. */
const shelfPrice = (entry, launcher = null, now = Date.now()) => (onShelf(entry, launcher) && open(entry.key, now) ? basePrice(entry) : 0);
/** Can it be got now, as far as its dates go? */
const open = (key, now = Date.now()) => [null, 'runs'].includes(limited.stateOf(windowOf(key), now));

function pickedDeal(day, now = Date.now()) {
  const d = data();
  const entry = typeof d.dealKey === 'string' ? SALE.get(d.dealKey) : null;
  if (!entry || (d.dealDay && d.dealDay !== day) || !(shelfPrice(entry, null, now) > 0)) return null;
  return entry;
}
/**
 * „Okazja dnia”: { key, percent, was, price, day, picked } – the same thing for everybody: the one the owner picked,
 * else another one each Polish day.
 */
function dealOf(now = Date.now()) {
  const percent = dealPercent();
  // (the random deal passes over the cape makers – everybody with Hammer+ has them – and over every limited edition: one
  // that ends at 18:00 would change everybody's deal in the middle of the day; the owner can still pick either)
  const list = percent ? FOR_SALE.filter((e) => shelfPrice(e, null, now) > 0 && e.priceKind !== 'capeMaker' && !limited.isLimited(e.key)) : [];
  if (!list.length) return null;
  const day = dayOf(now);
  const picked = pickedDeal(day, now);
  const entry = picked ?? list[crypto.createHash('sha1').update(`deal:${day}`).digest().readUInt32BE(0) % list.length];
  const was = basePrice(entry);
  const price = discounted(was, percent);
  return price < was ? { key: entry.key, percent, was, price, day, picked: Boolean(picked) } : null;
}
/** What a thing of the catalogue costs now – 0: not sold (also before and after its limited edition). */
function priceOf(entry, now = Date.now()) {
  if (!open(entry.key, now)) return 0;
  const deal = dealOf(now);
  return deal?.key === entry.key ? deal.price : basePrice(entry);
}
/** A price with Hammer+'s discount (plusset.percent(); 0 % – the price as it is). */
function withPlus(price) {
  const percent = plusset.percent();
  return percent && price ? Math.min(price, discounted(price, percent)) : price;
}
/** What this account pays for a thing of the catalogue now: the day's deal, then Hammer+'s discount on top – 0: not sold. A season's thing costs everybody the same. */
const priceFor = (entry, now = Date.now(), plus = false) => (plus && !entry.season ? withPlus(priceOf(entry, now)) : priceOf(entry, now));

// ───────────── Wallets ─────────────
/** One account's wallet – null when it never had one (create: an empty one is made). */
function walletOf(mc, create = false) {
  const d = data(create);
  d.wallets ??= {};
  if (!d.wallets[mc] && create) d.wallets[mc] = { nick: '', balance: 0, owned: {}, day: null, got: 0, spent: 0, ledger: [] };
  return d.wallets[mc] ?? null;
}
const balanceOf = (mc) => walletOf(mc)?.balance ?? 0;

/** Młotki in or out, with a line in the wallet's history. → the wallet */
function move(mc, delta, why, text, { nick = null, now = Date.now(), capped = true, key = null } = {}) {
  const w = walletOf(mc, true);
  if (w.balance + delta < 0) throw problem(402, `Masz za mało młotków (${w.balance} ${HAMMER}).`);
  if (capped && w.balance + delta > MAX_BALANCE) throw problem(409, 'W tym portfelu nie zmieści się więcej młotków.');
  w.balance += delta;
  if (delta > 0) w.got = (w.got ?? 0) + delta;
  else w.spent = (w.spent ?? 0) - delta;
  if (nick) w.nick = line(nick, 16);
  // key: what was bought – the launcher names it in the player's language
  w.ledger = [{ at: now, d: delta, why, text: line(text, 80), ...(key && { key }) }, ...(w.ledger ?? [])].slice(0, LEDGER);
  store.saveShop();
  return w;
}

/** What the catalogue's things an account bought look like to codes.ownedBy: [{ item, owner }]. */
function boughtBy(mc) {
  const w = walletOf(mc);
  if (!w?.owned) return [];
  const out = [];
  for (const [key, at] of Object.entries(w.owned)) {
    const item = VIRTUAL.get(key);
    if (item) out.push({ item, owner: { mc, nick: w.nick, at, n: null, until: null, shop: true } });
  }
  return out;
}
codes.addSource(boughtBy);

/** When the account got each catalogue thing it holds: Map('<kind>/<id>' → ms) – the first time, whichever way. */
function gotAt(mc, now = Date.now()) {
  const out = new Map();
  for (const { item, owner } of codes.ownedBy(mc, now)) {
    const key = codes.thingOf(item);
    if (key && Number.isFinite(owner?.at)) out.set(key, Math.min(out.get(key) ?? Infinity, owner.at));
  }
  return out;
}

/**
 * The catalogue keys an account holds whichever way – a code, the shop: Set('<kind>/<id>' | 'item/<id>').
 * forGood: only what stays (bought, won, or from a code without an end) – not what a code gave for some days.
 */
function heldKeys(mc, now = Date.now(), { forGood = false } = {}) {
  const keys = new Set();
  for (const { item, owner } of codes.ownedBy(mc, now)) {
    if (forGood && owner?.until != null) continue;
    if (item.type === 'cosmetic') keys.add(`${item.ref.slot}/${item.ref.id}`);
    else if (item.type === 'emote') keys.add(`emote/${item.emote}`);
    else if (item.type === 'sky') keys.add(`sky/${item.sky}`);
    if (!item.shop) keys.add(`item/${item.id}`);
  }
  return keys;
}
/**
 * The catalogue keys an account has because of a code: a cosmetic behind an item on a code it did not pay młotki for, a thing
 * out of a code-gift (the prize `gift:<id>:<account>:…` written at the very moment the thing came). Set('<kind>/<id>'). What the
 * account also bought or won is not among them.
 */
function codeKeys(mc, now = Date.now()) {
  const keys = new Set();
  const owned = walletOf(mc)?.owned ?? {};
  for (const { item, owner } of codes.ownedBy(mc, now)) {
    if (item.type !== 'cosmetic' || item.shop || owner?.shop) continue; // (item.shop: a line of the wallet, looked at below)
    const key = `${item.ref.slot}/${item.ref.id}`;
    if (!Object.hasOwn(owned, key)) keys.add(key);
  }
  for (const [key, prize] of Object.entries(data().prizes ?? {})) {
    if (key.startsWith('gift:') && prize?.mc === mc && !prize.had && prize.thing && owned[prize.thing] === prize.at) keys.add(prize.thing);
  }
  return keys;
}
/** A thing of the catalogue becomes the account's for good – what a purchase and a prize both do. */
function own(mc, key, now = Date.now()) {
  walletOf(mc, true).owned[key] = now;
}

// ───────────── What the launcher shows ─────────────
/** The packs as a price list: [{ id, hammers, price, text '10,00 zł', bonus (percent more młotki than the dearest rate) }]. */
const packs = () => (Array.isArray(data().packs) ? data().packs : DEFAULT_PACKS);
function packsJson(currency) {
  const list = packs();
  const dearest = Math.max(...list.map((p) => p.price / p.hammers));
  return list.map((p) => ({ id: p.id, hammers: p.hammers, price: p.price, text: codes.money(p.price, currency), bonus: Math.round((dearest / (p.price / p.hammers) - 1) * 100), ...(p.badge && { badge: p.badge }) }));
}

/**
 * Everything on the shelves for one account: the catalogue's things and the priced items on a code (kind 'exclusive').
 * Each: { key, kind, id, name, price (what this account pays), owned, plus, … }. plus: free with an active Hammer+
 * (plusset.covers); inPlus: this account's running Hammer+ lends it now – it is worn without buying, and „Zostaw na
 * zawsze” buys it for good. was: the price before any discount (the day's deal – deal: its percent – and, for an account with
 * Hammer+, Hammer+'s own – plusOff: its percent); plusPrice: what an account without Hammer+ would pay with it.
 * moving (a moving cape), duo (an emote for two); left / total / endsAt / og / picture… on an exclusive one, locked
 * (why this account cannot buy it). An exclusive thing has its own price – Hammer+ takes nothing off it.
 * limited: { until, from? } – a limited edition: outside it only its owners get the entry (got: when they got it), so a
 * launcher that knows nothing of editions simply has no such thing to sell.
 * og, season, seasonName: a thing of a season that is over, put into the Sklep by the owner (its own price for
 * everybody; limited: until when it stays there).
 */
function catalogue(account, { plus = false, now = Date.now(), launcher = null } = {}) {
  const held = account?.mc ? codes.ownedBy(account.mc, now) : [];
  const keys = account?.mc ? heldKeys(account.mc, now) : new Set();
  const deal = dealOf(now);
  const out = [];
  for (const item of codes.items()) {
    if (item.price == null) continue;
    const owner = held.find((h) => h.item === item)?.owner ?? null;
    const why = owner ? null : codes.unavailable(item, account, { plus, now });
    const gone = !item.active || codes.lateFor(item, { now }) || (item.nicks?.length && why);
    if (gone && !owner) continue;
    out.push({
      ...codes.publicItem(item, owner),
      key: `item/${item.id}`, kind: 'exclusive', price: item.price, owned: Boolean(owner), plus: false,
      ...(item.maxPeople != null && { left: Math.max(0, item.maxPeople - item.owners.length) }),
      ...(item.expiresAt && { endsAt: item.expiresAt }),
      ...(owner && { got: owner.at }),
      ...(why && { locked: why }),
    });
  }
  const got = keys.size ? gotAt(account.mc, now) : new Map();
  for (const e of FOR_SALE) {
    const base = basePrice(e);
    const owned = keys.has(e.key);
    if ((!base || !onShelf(e, launcher)) && !owned) continue; // (launcher: the asking launcher's version – see NEW_IN_206)
    const edition = limited.editionOf(e.key);
    if (edition && !owned && limited.stateOf(edition, now) !== 'runs') continue;
    const today = deal?.key === e.key;
    const normal = today ? deal.price : base; // without Hammer+
    const cheaper = withPlus(normal); // with Hammer+
    const price = plus ? cheaper : normal;
    out.push({
      key: e.key, kind: e.kind, id: e.id, name: e.name, price, owned, plus: plusset.covers(e.key), ...(plus && !owned && plusset.covers(e.key) && { inPlus: true }),
      ...(plus && cheaper < normal && data().giftPlus !== true && { giftPrice: normal }), // (a present for a friend: friendgifts.js)
      ...(price < base && { was: base }), ...(today && { deal: deal.percent }),
      ...(cheaper < normal && (plus ? { plusOff: plusset.percent() } : e.priceKind !== 'capeMaker' && { plusPrice: cheaper })),
      ...(e.priceKind === 'capeMoving' && { moving: true }), ...(e.kind === 'emote' && codes.DUO_EMOTES.includes(e.id) && { duo: true }), ...(e.kind === 'emote' && codes.CREW_EMOTES.includes(e.id) && { crew: true }),
      ...(edition && { limited: limited.publicOf(edition), ...(owned && got.has(e.key) && { got: got.get(e.key) }) }),
    });
  }
  // what the owner put back from a season that is over („OG”)
  for (const key of Object.keys(data().seasonShelf ?? {})) {
    const e = BY_KEY.get(key);
    const price = e?.season ? shelfPrice(e, launcher, now) : 0;
    if (!price) continue;
    const owned = keys.has(key);
    const edition = limited.publicOf(windowOf(key));
    out.push({
      key, kind: e.kind, id: e.id, name: e.name, price, owned, plus: false, og: true, season: e.season, seasonName: seasonName(e.season),
      ...(e.priceKind === 'capeMoving' && { moving: true }), ...(edition && { limited: edition, ...(owned && got.has(key) && { got: got.get(key) }) }),
    });
  }
  return out;
}
/** „Kuźnia Feniksa” (seasons.js needs this file, so it is asked late). */
const seasonName = (n) => require('./seasons').nameOf(n);

/**
 * What an active Hammer+ gives for free now, in the `unlocked` shape of the launcher and Hammer Client ({ capes, wings,
 * halo, hat, pet, trail, emotes, skies, sword, pickaxe, bow }) – GET /api/launcher/items hands it to the launcher, which
 * writes it into the game's file.
 */
const plusUnlocked = () => plusset.unlockedShape(BUILT_IN.map((e) => e.key));
/** What Hammer+ takes off the catalogue now (percent, 0 = nothing). */
const plusPercent = () => plusset.percent();

/** The daily gift for one account: { amount, available, claimed, resetsIn (ms) }. */
function dailyOf(mc, { plus = false, now = Date.now() } = {}) {
  const amount = dailyAmount();
  const claimed = walletOf(mc)?.day === dayOf(now);
  return { amount, available: Boolean(plus && amount > 0 && !claimed), claimed, resetsIn: untilMidnight(now) };
}

/**
 * Every limited edition of the catalogue this launcher knows, running or not: { '<kind>/<id>': { until, from? } } – the
 * launcher's wardrobe says „Już niedostępna” (or „Wkrótce”) on a thing the shelves no longer (or do not yet) have.
 */
const editionsFor = (launcher = null) => Object.fromEntries(limited.editions().filter((x) => SALE.has(x.key) && onShelf(SALE.get(x.key), launcher)).map((x) => [x.key, limited.publicOf(x)]));

/** The whole shop for one account – what GET /api/launcher/shop answers. */
function stateFor(account, { plus = false, now = Date.now(), currency = 'pln', payments = false, launcher = null } = {}) {
  const w = walletOf(account.mc);
  const deal = dealOf(now);
  return {
    now, // the website's clock – the launcher counts the limited editions down by it, not by the computer's own
    hammers: w?.balance ?? 0,
    plus: Boolean(plus),
    plusPercent: plusset.percent(), // what Hammer+ takes off the catalogue
    limited: editionsFor(launcher),
    daily: dailyOf(account.mc, { plus, now }),
    payments: Boolean(payments),
    packs: packsJson(currency),
    currency,
    deal: deal ? { key: deal.key, percent: deal.percent, endsIn: untilMidnight(now) } : null,
    catalogue: catalogue(account, { plus, now, launcher }),
    // (a launcher drops the lines of a kind it does not know: to one from before the missions such a line is a present)
    history: (w?.ledger ?? []).slice(0, 12).map((l) => (l.why === 'event' && launcher && olderThan(launcher, EVENT_WHY_FROM) ? { ...l, why: 'gift' } : l)),
    // „Wspieraj twórcę”: the percent and the days (percent 0 – the owner turned it off), the creator supported now and
    // the support that ended (its days are over, or the code stopped working) – the launcher asks for the code again
    supportPercent: supportPercent(),
    supportDays: supportDays(),
    ...supportJson(account.mc, now),
  };
}

// ───────────── What an account does ─────────────
/**
 * One thing bought with młotki. account: { mc, name }. → { key, name, price, hammers (left), item? }
 * seen: the price the player had in front of them (a newer launcher sends it). Dearer meanwhile – midnight ended „Okazja
 * dnia”, Hammer+ ran out, the owner changed it – nothing is taken before they saw the new one; cheaper: the lower price.
 */
function buy(account, keyRaw, { plus = false, seen = null, now = Date.now() } = {}) {
  const key = String(keyRaw ?? '');
  const dearer = (price) => {
    if (Number.isInteger(seen) && seen >= 0 && price > seen) throw problem(409, `Cena się zmieniła – teraz to ${count(price, 'młotek', 'młotki', 'młotków')}. Sprawdź i kup jeszcze raz.`);
  };
  const balance = balanceOf(account.mc);
  const short = (price) => problem(402, `Brakuje Ci ${price - balance} ${HAMMER} – to kosztuje ${price} ${HAMMER}, a masz ${balance} ${HAMMER}. Młotki kupisz w zakładce „Hammer+ i młotki”.`);
  const itemId = /^item\/([0-9a-f]{10})$/.exec(key)?.[1];
  if (itemId) {
    const item = codes.findItem(itemId);
    if (!item || item.price == null) throw problem(404, GONE);
    if (codes.ownedBy(account.mc, now).some((h) => h.item === item)) throw problem(409, 'Masz już ten przedmiot.');
    const late = codes.lateFor(item, { now, after: 'Nic nie zostało pobrane.' });
    if (late) throw problem(410, late); // (said before „brakuje Ci młotków” – more młotki would not help)
    dearer(item.price);
    if (balance < item.price) throw short(item.price);
    const got = codes.take(item, account, { plus, now, shop: true }); // says why not: sold out, Hammer+ only, gone
    const w = move(account.mc, -item.price, 'buy', item.name, { nick: account.name, now, key });
    return { key, name: item.name, price: item.price, hammers: w.balance, item: codes.publicItem(item, got.owner), ...brings(account, item.price, { plus, now }) };
  }
  const entry = BY_KEY.get(key);
  if (entry && heldKeys(account.mc, now).has(key)) throw problem(409, 'Masz już ten przedmiot.');
  if (entry?.season && !shelfOf(key)) throw problem(404, require('./seasons').refusal(key));
  // A limited edition: the website's clock at this very moment decides – a page left open past the end buys nothing.
  const late = entry ? limited.refusal(windowOf(key), labelOf(entry), { now, after: 'Nic nie zostało pobrane.' }) : null;
  if (late) throw problem(410, late);
  const price = entry ? priceFor(entry, now, plus) : 0;
  if (!price) throw problem(404, GONE);
  // What the account's running Hammer+ lends can be bought too – „Kup na zawsze” (the owner, 27 December: „za młotki masz
  // już na zawsze, nawet jeżeli … potem jak go nie będziesz miał”).
  dearer(price);
  if (balance < price) throw short(price);
  own(account.mc, key, now);
  const w = move(account.mc, -price, 'buy', labelOf(entry), { nick: account.name, now, key });
  return { key, name: labelOf(entry), price, hammers: w.balance, ...brings(account, price, { plus, now }) };
}

/**
 * What młotki paid in the Sklep bring beside the thing itself: the supported creator's part („Wspieraj twórcę”) and XP in the
 * season that runs (seasons.bought). → { support?, season? { xp, level, up } }
 */
function brings(account, price, { plus = false, now = Date.now() } = {}) {
  const support = supportReward(account, price, now);
  const season = require('./seasons').bought(account, { hammers: price }, { plus, now }); // (asked late: seasons.js needs this file)
  return { ...(support && { support }), ...(season && { season }) };
}

/**
 * Młotki paid for something that is no thing of the shelves (przekuwanie – src/web/reforge.js): out of the wallet with a line
 * in its history, and everything else a purchase in the Sklep brings. → { hammers (left), support?, season? }
 */
function spend(account, price, why, text, { key = null, plus = false, now = Date.now() } = {}) {
  const w = move(account.mc, -price, why, text, { nick: account.name, now, key });
  return { hammers: w.balance, ...brings(account, price, { plus, now }) };
}

// ───────────── „Wspieraj twórcę” ─────────────
/** How a creator is named to the players who support them. */
const creatorName = (p) => line(p.creator?.name || p.creator?.nick || p.code, 40);

/** Why this account cannot support this code now – a Polish sentence – or null. */
function supportRefusal(p, mc, now) {
  if (!p.active) return 'Ten kod twórcy już nie działa.';
  if (p.expiresAt && now > p.expiresAt) return 'Ten kod twórcy wygasł.';
  if (p.kind !== 'creator' || !p.creator) return 'To kod promocyjny, nie kod twórcy – wpisz go przy zakupie w zakładce „Hammer+ i młotki” (pole „Kod twórcy albo promocyjny” w okienku zakupu).';
  if (!p.creator.mc) return 'Ten twórca nie ma jeszcze podpiętego konta Minecraft, więc nie ma dokąd wysłać młotków – daj nam znać ticketem na Discordzie.';
  if (p.creator.mc === mc) return 'To Twój kod twórcy – jest dla Twoich widzów, sam nie możesz się wspierać.';
  return null;
}

/**
 * The account's „Wspieraj twórcę” → { support { code, creator, since, until } | null, supportEnded { code, creator,
 * since, until, why: 'time' | 'off' } | null }. support: the creator gets their part of every purchase until `until`;
 * supportEnded: the days are over ('time') or the code no longer works ('off') – the launcher asks for it again.
 */
function supportJson(mc, now = Date.now()) {
  const s = walletOf(mc)?.support;
  if (!s?.code) return { support: null, supportEnded: null };
  const p = codes.findPromo(s.code);
  const base = { code: s.code, creator: p ? creatorName(p) : line(s.creator, 40) || s.code, since: s.at, until: s.at + supportDays() * DAY_MS };
  if (!p || supportRefusal(p, mc, now)) return { support: null, supportEnded: { ...base, why: 'off' } };
  if (now >= base.until) return { support: null, supportEnded: { ...base, why: 'time' } };
  return { support: base, supportEnded: null };
}

/**
 * „Wspieraj twórcę” in the launcher's Sklep: the account supports the creator of this code for supportDays() days from
 * now (the same code typed again starts the days anew). Prices do not change. → the support (supportJson)
 */
function support(account, codeRaw, now = Date.now()) {
  if (!supportPercent()) throw problem(409, 'Wspieranie twórców jest teraz wyłączone.');
  const code = codes.normalize(codeRaw);
  if (!code) throw problem(400, 'Wpisz kod twórcy.');
  const p = codes.findPromo(code);
  if (!p) {
    if (codes.itemByCode(code)) throw problem(409, 'To kod na przedmiot, nie kod twórcy – wpisz go w zakładce Szafa → „Mam kod”.');
    if (require('./giftcodes').isGift(code)) throw problem(409, 'To kod-prezent, nie kod twórcy – wpisz go w zakładce Szafa → „Mam kod”.');
    throw problem(404, 'Nie ma takiego kodu twórcy – sprawdź pisownię.');
  }
  const why = supportRefusal(p, account.mc, now);
  if (why) throw problem(409, why);
  const w = walletOf(account.mc, true);
  if (account.name) w.nick = line(account.name, 16);
  w.support = { code: p.code, creator: creatorName(p), at: now };
  store.saveShop();
  return supportJson(account.mc, now).support;
}

/** The account stops supporting its creator (or forgets the support that ended). → true when there was one */
function stopSupport(account) {
  const w = walletOf(account.mc);
  if (!w?.support) return false;
  delete w.support;
  store.saveShop();
  return true;
}

/**
 * A purchase with młotki while the account supports a creator: the creator's part of what was paid (supportPercent(),
 * rounded down – the buyer pays the same) lands in the wallet of the creator's Minecraft account as new młotki.
 * → { amount, creator, code } | null (no support, nothing to give)
 */
function supportReward(account, paid, now = Date.now()) {
  const percent = supportPercent();
  const s = supportJson(account.mc, now).support;
  if (!percent || !s || !(paid > 0)) return null;
  const amount = Math.floor((paid * percent) / 100);
  if (amount < 1) return null;
  const p = codes.findPromo(s.code);
  move(p.creator.mc, amount, 'support', `Wsparcie od widza – kod ${p.code}`, { nick: p.creator.nick, now, capped: false });
  codes.supported(p.code, amount, now);
  return { amount, creator: s.creator, code: p.code };
}

/** What „Wspieraj twórcę” gives now → { percent, days } | null (switched off). */
const supportTerms = () => (supportPercent() ? { percent: supportPercent(), days: supportDays() } : null);

/** How many accounts support this code now. */
function supportersOf(codeRaw, now = Date.now()) {
  const code = codes.normalize(codeRaw);
  let n = 0;
  for (const [mc, w] of Object.entries(data().wallets ?? {})) if (w.support?.code === code && supportJson(mc, now).support) n++;
  return n;
}

/** The daily gift of an active Hammer+. → { amount, hammers } */
function claim(account, { plus = false, now = Date.now() } = {}) {
  const amount = dailyAmount();
  if (!amount) throw problem(409, 'Codzienne młotki są teraz wyłączone.');
  if (!plus) throw problem(403, `Codzienne młotki (${amount} ${HAMMER} dziennie) dostają gracze z aktywnym Hammer+.`);
  const today = dayOf(now);
  const w = walletOf(account.mc, true);
  if (w.day === today) throw problem(409, 'Dzisiejsze młotki są już odebrane – wróć jutro.');
  w.day = today;
  move(account.mc, amount, 'daily', 'Codzienne młotki z Hammer+', { nick: account.name, now });
  return { amount, hammers: w.balance };
}

// ───────────── Packs bought by card ─────────────
/**
 * What an order of a pack keeps (server.js makes the order): { pack, amount, mc, nick } and the pack itself. promoCode:
 * a promo / creator code typed in the launcher – checked again here (the launcher's prices are only a preview) →
 * promo { code, discount, kind, label, creator? } and the amount to charge. A code may give each pack its own percent:
 * the discount and the label are this pack's.
 */
function packOrder(packId, account, { promoCode = '', currency = 'pln', now = Date.now() } = {}) {
  const pack = packs().find((p) => p.id === String(packId ?? ''));
  if (!pack) throw problem(400, 'Nie ma już takiej paczki młotków – odśwież sklep i wybierz ponownie.');
  let promo = null;
  if (String(promoCode ?? '').trim()) {
    const q = codes.quote(promoCode, pack, `mc:${account.mc}`, { currency, now, what: 'hammers', buying: true });
    if (q.error) throw problem(409, `${q.error} Nic nie zostało pobrane.`);
    promo = { code: q.code, discount: q.discount, kind: q.promo.kind, label: q.label, ...(q.creator && { creator: q.creator }) };
  }
  return { pack, promo, amount: pack.price - (promo?.discount ?? 0), hammers: { pack: pack.id, amount: pack.hammers, mc: account.mc, nick: line(account.name, 16) } };
}

/**
 * The code field of the launcher's pay window („Hammer+ i młotki”; „Masz kod?” in 2.0.1): what each pack costs with this code for this account →
 * { code, label, creator, packs: [{ id, price, discount, total, text, percent?, note? }] }. A code that works on none
 * of the packs is refused with the reason (a Polish sentence). Each pack is counted with its own percent (percent –
 * left out on the fixed amount of an old code); label speaks for the whole code: „−10%” when every pack listed gets
 * the same, the range „−5% do −15%” when they differ. The launcher checks every pack (total < price, price − discount
 * = total) and keeps PROMO_LABEL characters of the label – a longer one is not sent at all, the packs say the rest.
 */
function promoFor(codeRaw, account, { currency = 'pln', now = Date.now() } = {}) {
  const out = [];
  const seen = [];
  let refusal = null;
  for (const pack of packs()) {
    const q = codes.quote(codeRaw, pack, `mc:${account.mc}`, { currency, now, what: 'hammers' });
    if (q.error) {
      refusal ??= q.error;
      continue;
    }
    seen.push(q);
    out.push({ id: pack.id, price: pack.price, discount: q.discount, total: q.total, text: codes.money(q.total, currency), ...(q.percent != null && { percent: q.percent }), ...(q.note && { note: q.note }) });
  }
  if (!seen.length) throw problem(409, refusal ?? 'Paczki młotków są teraz niedostępne.');
  const label = codes.spanLabel(seen);
  return { code: seen[0].code, label: label.length <= PROMO_LABEL ? label : '', creator: seen[0].creator ?? null, packs: out };
}

/**
 * A paid order with a creator code that pays its creator (codes.recordUse wrote the use just before): the reward lands
 * in the wallet of the creator's Minecraft account – once per order. → { amount, hammers, nick, mc } | null (no reward
 * set, no Minecraft account, paid already)
 */
function rewardCreator(promo, order, now = Date.now()) {
  const c = promo?.creator;
  if (!promo?.reward || !c?.mc || order?.status !== 'paid') return null;
  const amount = codes.rewardOf(promo, order.amount);
  if (!amount) return null;
  if (!codes.rewarded(promo.code, order.id, amount)) return null;
  const w = move(c.mc, amount, 'creator', `Kod twórcy ${promo.code}`, { nick: c.nick, now, capped: false });
  return { amount, hammers: w.balance, nick: c.nick ?? '', mc: c.mc };
}

/** A paid order of a pack → the młotki land in the wallet, once. → { amount, hammers, nick } | null (nothing to do) */
function creditOrder(order, now = Date.now()) {
  const h = order?.hammers;
  if (order?.kind !== 'hammers' || order.status !== 'paid' || !h?.mc || !Number.isInteger(h.amount) || h.amount < 1 || h.creditedAt) return null;
  store.updateOrder(order.id, { hammers: { ...h, creditedAt: now } });
  const w = move(h.mc, h.amount, 'pack', `Paczka ${h.amount} młotków`, { nick: h.nick, now, capped: false });
  return { amount: h.amount, hammers: w.balance, nick: h.nick };
}

// ───────────── Prizes ─────────────
const EVENT_WHY_FROM = '2.1.2'; // the first launcher that knows the wallet lines of missions (why: 'event')
/**
 * A prize in młotki, paid once. `key` names the win (a giveaway: 'giveaway:<guild>:<giveaway>:<winner>'); the payment
 * is written under it in the same save as the wallet, so whoever asks again – a second click, another route, a bot
 * that restarted in between – gets the first payment back and nothing moves. The amount is the caller's own number
 * (the giveaway record), never anything a player sent. why: the kind of the wallet's line ('event': a mission – events.js).
 * → { amount, hammers (the balance now), mc, nick, at, already }
 */
function prize(keyRaw, account, amountRaw, { note = '', now = Date.now(), why = 'gift' } = {}) {
  const key = line(keyRaw, 120);
  const amount = Number(amountRaw);
  if (!key) throw problem(400, 'Nagroda bez klucza – nie wiadomo, za co jest.');
  if (!/^[0-9a-f]{32}$/.test(String(account?.mc ?? ''))) throw problem(400, 'Nagroda w młotkach potrzebuje konta Minecraft.');
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PRIZE) throw problem(400, `Nagroda w młotkach: liczba całkowita od 1 do ${MAX_PRIZE}.`);
  const d = data(true);
  d.prizes ??= {};
  const paid = Object.hasOwn(d.prizes, key) ? d.prizes[key] : null;
  if (paid) return { ...paid, hammers: balanceOf(paid.mc), already: true };
  const w = move(account.mc, amount, why, line(note, 80) || 'Nagroda od Hammer Launchera', { nick: account.name ?? account.nick, now, capped: false });
  d.prizes[key] = { amount, mc: account.mc, nick: w.nick, at: now };
  store.saveShop();
  return { ...d.prizes[key], hammers: w.balance, already: false };
}
/**
 * A thing handed over, whatever for: `thing` is a key of the catalogue ('<kind>/<id>' – `owned` in the wallet) or an item
 * on a code ('item/<id>' – the item's owners, with its piece number). Nothing here remembers what it was given for – who
 * asks does (prizeThing by its key, a „rozdanie” by its list: src/web/drops.js). Throws the Polish sentence why not.
 * season: the season that is being handed out (its number) – the only one that may give its own things.
 * → { thing, name, mc, nick, at, had (it was the account's for good already), n? }
 */
function giveThing(account, thing, { now = Date.now(), wonAt = null, season = null } = {}) {
  const name = line(account.name ?? account.nick, 16);
  const itemId = /^item\/([0-9a-f]{10})$/.exec(thing)?.[1];
  if (itemId) {
    const item = codes.findItem(itemId);
    if (!item) throw problem(404, 'Tego przedmiotu już nie ma – zespół wyda nagrodę ręcznie.');
    const got = codes.take(item, { mc: account.mc, name }, { now, prize: true, wonAt });
    return { thing, name: item.name, mc: account.mc, nick: got.owner.nick || name, at: now, had: got.already, ...(Number.isInteger(got.owner.n) && { n: got.owner.n }) };
  }
  const entry = BY_KEY.get(thing);
  if (!entry) throw problem(404, 'Tej rzeczy nie ma już w Sklepie – zespół wyda nagrodę ręcznie.');
  if (entry.season && entry.season !== season) throw problem(409, require('./seasons').refusal(thing)); // no code, prize or „rozdanie” gives one
  const had = heldKeys(account.mc, now, { forGood: true }).has(thing);
  const late = had || entry.season ? null : limited.refusal(limited.editionOf(thing), labelOf(entry), { now, wonAt });
  if (late) throw problem(410, late);
  if (!had) own(account.mc, thing, now);
  const w = walletOf(account.mc, true);
  if (name) w.nick = name;
  return { thing, name: labelOf(entry), mc: account.mc, nick: w.nick, at: now, had };
}
/** Młotki handed over (a „rozdanie”; why 'season': a level of the season) – a line in the wallet's history, never refused for a full wallet. → the balance */
function giveHammers(account, amount, text, { now = Date.now(), why = 'gift' } = {}) {
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PRIZE) throw problem(400, `Młotki: liczba całkowita od 1 do ${MAX_PRIZE}.`);
  return move(account.mc, amount, why, line(text, 80) || 'Prezent od Hammer Launchera', { nick: account.name ?? account.nick, now, capped: false }).balance;
}
/**
 * A catalogue thing taken out of an account's wallet (the panel's „Zabierz”, „Cofnij rozdanie”). at: only the one got at
 * that very moment – what the account had before or bought since stays. An item on a code: codes.takeBack. → was it there?
 */
function takeThing(mc, thing, { at = null } = {}) {
  const owned = walletOf(mc)?.owned;
  if (!owned || !Object.hasOwn(owned, thing) || (at !== null && owned[thing] !== at)) return false;
  delete owned[thing];
  store.saveShop();
  return true;
}

/**
 * A thing as a prize, given once – the twin of prize() for a look instead of młotki. `thing`: a key of the catalogue
 * ('<kind>/<id>', whatever kinds BUILT_IN has) or an item on a code ('item/<id>'). It becomes the account's the very way
 * a purchase makes it: `owned` in the wallet, or the item's owners with its piece number (codes.take – the number of
 * pieces still counts; the code being off or over does not, the owner picked it). Written under `key` in the same save,
 * so asking again – a second click, another route, a restart – gives the first answer back and hands nothing out.
 * An account that already holds it for good gets nothing new (had: true) – nothing is doubled and nothing paid instead.
 * A limited edition that is over gives nothing any more (410 with the sentence, nothing written) – unless the right to the
 * prize arose while it ran: wonAt (a giveaway drawn, a contest ended, an offer's payment page opened in time).
 * → { thing, name, mc, nick, at, had, n?, already }
 */
function prizeThing(keyRaw, account, thingRaw, { now = Date.now(), wonAt = null } = {}) {
  const key = line(keyRaw, 160);
  const thing = String(thingRaw ?? '');
  if (!key) throw problem(400, 'Nagroda bez klucza – nie wiadomo, za co jest.');
  if (!/^[0-9a-f]{32}$/.test(String(account?.mc ?? ''))) throw problem(400, 'Ta nagroda potrzebuje konta Minecraft.');
  const d = data(true);
  d.prizes ??= {};
  if (Object.hasOwn(d.prizes, key)) return { ...d.prizes[key], already: true };
  const record = giveThing(account, thing, { now, wonAt });
  d.prizes[key] = record;
  store.saveShop();
  return { ...record, already: false };
}

/** What was paid (or given) for this win – null when nothing was. */
const prizePaid = (key) => {
  const paid = data().prizes;
  return paid && Object.hasOwn(paid, key) ? { ...paid[key] } : null;
};

/** Przekuwanie (src/web/reforge.js needs this file – asked late). */
const reforge = () => require('./reforge');

// ───────────── The owner's side (the panel's „Sklep”, Hammer AI) ─────────────
/** Something was taken from this account: its launcher, when it waits with the chat's question, asks for everything again (chat.js lastGift). */
function told(mc, now = Date.now()) {
  walletOf(mc, true).told = now;
  store.saveShop();
}
const toldAt = (mc) => walletOf(mc)?.told ?? null;
/** Młotki given (or taken: a negative number, never below zero) by the owner. → { amount, hammers } */
function grant(account, amountRaw, { note = '', now = Date.now() } = {}) {
  const amount = Number(amountRaw);
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_GRANT) throw problem(400, `Ile młotków: liczba całkowita od 1 do ${MAX_GRANT} (z minusem, żeby zabrać).`);
  const delta = Math.max(amount, -balanceOf(account.mc));
  if (!delta) throw problem(409, `${account.name} nie ma żadnych młotków do zabrania.`);
  const w = move(account.mc, delta, delta > 0 ? 'gift' : 'taken', line(note, 80) || (delta > 0 ? 'Prezent od Hammer Launchera' : 'Korekta'), { nick: account.name, now });
  return { amount: delta, hammers: w.balance };
}

/**
 * The packs from the panel's form (/admin → Hammer+ → „Paczki młotków”): [{ hammers, price, badge? }] → saved, cheapest
 * first. badge: the pack's own flag in the launcher („Hit”, „Najlepsza cena”) – none: the launcher picks its own. An
 * empty list: the defaults again.
 */
function setPacks(list, { currency = 'pln' } = {}) {
  if (!Array.isArray(list) || list.length > MAX_PACKS) throw problem(400, `Paczki: lista, najwyżej ${MAX_PACKS}.`);
  const minimum = codes.minimum(currency);
  const seen = new Set();
  const clean = list.map((p) => {
    const hammers = Number(p?.hammers);
    const price = Number(p?.price);
    if (!Number.isInteger(hammers) || hammers < 10 || hammers > 1_000_000) throw problem(400, 'Ile młotków w paczce: liczba od 10 do 1 000 000.');
    if (!Number.isInteger(price) || price < minimum || price > 100_000_00) throw problem(400, `Cena paczki: co najmniej ${codes.money(minimum, currency)} (najmniejsza płatność kartą).`);
    if (seen.has(hammers)) throw problem(400, `Dwie paczki po ${hammers} młotków – zostaw jedną.`);
    seen.add(hammers);
    const badge = line(p?.badge, 24);
    return { id: `p${hammers}`, hammers, price, ...(badge && { badge }) };
  });
  const d = data(true);
  if (clean.length) d.packs = clean.sort((a, b) => a.hammers - b.hammers);
  else delete d.packs;
  store.saveShop();
  return packsJson(currency);
}

/**
 * The shop's switches from the panel: { daily (0 = off), deal (percent, 0 = off), dealPick { key ('<kind>/<id>' – the
 * day's deal; null / '' – a random thing each day), today (true: only for today's Polish day, false: until changed) },
 * kinds { kind: price } (no longer in the panel – every thing has its own price there), items { '<kind>/<id>': price |
 * 0 (not sold) | null (the standard price again) }, plus { '<kind>/<id>': free with Hammer+ (true / false) },
 * plusPercent (what Hammer+ takes off the rest, 0 = nothing), supportPercent („Wspieraj twórcę”: the creator's part of
 * a purchase, 0 = off), supportDays (how long a typed creator code holds), reforge { on, color, glow, specks, text }
 * (przekuwanie: switched on, and the price of each extra – src/web/reforge.js) } – only what is given changes.
 */
function setSettings(body = {}, now = Date.now()) {
  const d = data(true);
  const number = (value, min, max, what) => {
    const n = Number(value);
    if (value === '' || value === null || !Number.isInteger(n) || n < min || n > max) throw problem(400, `${what}: liczba od ${min} do ${max}.`);
    return n;
  };
  const next = { daily: d.daily, deal: d.deal, dealKey: d.dealKey, dealDay: d.dealDay, kinds: { ...(d.kinds ?? {}) }, items: { ...(d.items ?? {}) }, plusPercent: d.plusPercent, supportPercent: d.supportPercent, supportDays: d.supportDays, plusSet: plusset.nextOverrides(body.plus, (key) => SALE.has(key)) };
  if (body.reforge !== undefined) next.reforge = reforge().cleanSettings(body.reforge);
  if (body.giftPlus !== undefined) next.giftPlus = body.giftPlus === true; // the giver's Hammer+ discount on a present for a friend (src/web/friendgifts.js)
  if (body.daily !== undefined) next.daily = number(body.daily, 0, 1000, 'Młotki dziennie z Hammer+');
  if (body.deal !== undefined) next.deal = number(body.deal, 0, 90, 'Okazja dnia (procent zniżki)');
  if (body.plusPercent !== undefined) next.plusPercent = number(body.plusPercent, 0, plusset.MAX_PERCENT, 'Zniżka z Hammer+ (procent)');
  if (body.supportPercent !== undefined) next.supportPercent = number(body.supportPercent, 0, MAX_SUPPORT_PERCENT, 'Wspieraj twórcę – procent dla twórcy');
  if (body.supportDays !== undefined) next.supportDays = number(body.supportDays, 1, MAX_SUPPORT_DAYS, 'Wspieraj twórcę – ile dni działa kod');
  for (const [kind, value] of Object.entries(Object(body.kinds))) {
    if (!Object.hasOwn(KINDS, kind)) throw problem(400, `Nieznany rodzaj rzeczy: ${line(kind, 30)}.`);
    next.kinds[kind] = number(value, 1, codes.MAX_PRICE, `Cena (${KINDS[kind].name})`);
  }
  for (const [key, value] of Object.entries(Object(body.items))) {
    if (!SALE.has(key)) throw problem(400, `Nie ma takiej rzeczy w sklepie: ${line(key, 40)}.`);
    if (value === null || value === '') delete next.items[key];
    else next.items[key] = number(value, 0, codes.MAX_PRICE, `Cena (${labelOf(BY_KEY.get(key))})`);
  }
  if (body.dealPick !== undefined) {
    const pick = Object(body.dealPick);
    const key = body.dealPick === null || pick.key === null || pick.key === undefined || pick.key === '' ? null : String(pick.key);
    if (key && !SALE.has(key)) throw problem(400, `Nie ma takiej rzeczy w sklepie: ${line(key, 40)}.`);
    next.dealKey = key;
    next.dealDay = key && pick.today === true ? dayOf(now) : null;
  }
  // a thing picked now must be on sale with the prices as they are about to be saved (one taken off the shelf later
  // simply gives the day back to a random thing – dealOf)
  if (body.dealPick !== undefined && next.dealKey) {
    const entry = SALE.get(next.dealKey);
    const price = whole(next.items[entry.key], 0, codes.MAX_PRICE) ?? whole(next.kinds[entry.priceKind], 1, codes.MAX_PRICE) ?? KINDS[entry.priceKind].price;
    if (!price) throw problem(400, `Okazja dnia: „${labelOf(entry)}” nie jest w sprzedaży (cena 0) – wybierz inną rzecz albo „Losowa”.`);
    if (!limited.open(entry.key, now) && next.dealKey !== d.dealKey) throw problem(400, `Okazja dnia: „${labelOf(entry)}” to edycja limitowana, której teraz nie można kupić – wybierz inną rzecz albo „Losowa”.`);
  }
  Object.assign(d, next);
  if (!d.dealKey) {
    delete d.dealKey;
    delete d.dealDay;
  }
  store.saveShop();
  return settingsJson(now);
}

function settingsJson(now = Date.now()) {
  const deal = dealOf(now);
  return {
    daily: dailyAmount(), deal: dealPercent(), plusPercent: plusset.percent(), plusStandard: plusset.PERCENT,
    giftPlus: data().giftPlus === true,
    supportPercent: supportPercent(), supportDays: supportDays(), supportStandard: { percent: SUPPORT_PERCENT, days: SUPPORT_DAYS },
    reforge: reforge().settings(), reforgeStandard: { ...reforge().PRICES },
    today: deal ? { key: deal.key, name: labelOf(BY_KEY.get(deal.key)), was: deal.was, price: deal.price, picked: deal.picked } : null,
    // the owner's pick: { key, name, today (only for today) , holds (it is today's deal) } | null (random)
    dealPick: typeof data().dealKey === 'string' && SALE.has(data().dealKey)
      ? { key: data().dealKey, name: labelOf(SALE.get(data().dealKey)), today: Boolean(data().dealDay), holds: Boolean(deal?.picked) }
      : null,
    kinds: Object.entries(KINDS).map(([id, k]) => ({ id, name: k.name, price: kindPrice(id), standard: k.price, things: FOR_SALE.filter((e) => e.priceKind === id).length })),
    // plus: lent by Hammer+ now, plusDefault: as the code has it, plusNever: a title – always bought
    things: FOR_SALE.map((e) => ({ key: e.key, kind: e.priceKind, name: labelOf(e), price: basePrice(e), own: Number.isInteger(data().items?.[e.key]), plus: plusset.covers(e.key), plusDefault: plusset.byDefault(e.key), ...(plusset.FEATURES.includes(e.key) && { plusFixed: true }), ...(plusset.never(e.key) && { plusNever: true }), ...(limited.isLimited(e.key) && { limited: { ...limited.publicOf(limited.editionOf(e.key)), state: limited.stateOf(limited.editionOf(e.key), now) } }) })),
  };
}

// ───────────── „Edycje limitowane” – the owner's side ─────────────
/** How many accounts have a catalogue thing now, whichever way: bought, won, or from an item on a code that gives it. */
function ownersOf(key, now = Date.now()) {
  const who = new Set();
  for (const [mc, w] of Object.entries(data().wallets ?? {})) if (w.owned && Object.hasOwn(w.owned, key)) who.add(mc);
  for (const item of codes.items()) if (codes.thingOf(item) === key) for (const o of item.owners) if (o.until == null || o.until > now) who.add(o.mc);
  return who.size;
}
/** How many accounts have each thing, in one pass: Map('<kind>/<id>' | 'item/<id>' → number) – the panel's list of things. */
function ownerCounts(now = Date.now()) {
  const who = new Map();
  const add = (key, mc) => (who.get(key) ?? who.set(key, new Set()).get(key)).add(mc);
  for (const [mc, w] of Object.entries(data().wallets ?? {})) for (const key of Object.keys(w.owned ?? {})) add(key, mc);
  for (const item of codes.items()) {
    const key = codes.thingOf(item);
    for (const o of item.owners) {
      if (o.until != null && o.until <= now) continue;
      add(`item/${item.id}`, o.mc);
      if (key) add(key, o.mc);
    }
  }
  return new Map([...who].map(([key, set]) => [key, set.size]));
}
/**
 * Who has a catalogue thing, the newest first: [{ mc, nick, at, via: 'wallet' | 'item', item? { id, name, code }, until }] –
 * from the wallet (bought, won, given) and through an item on a code that gives it.
 */
function ownerRows(key, now = Date.now()) {
  const out = [];
  for (const [mc, w] of Object.entries(data().wallets ?? {})) if (w.owned && Object.hasOwn(w.owned, key)) out.push({ mc, nick: w.nick, at: w.owned[key], via: 'wallet', until: null });
  for (const item of codes.items()) {
    if (codes.thingOf(item) !== key) continue;
    for (const o of item.owners) if (o.until == null || o.until > now) out.push({ mc: o.mc, nick: o.nick, at: o.at, via: 'item', item: { id: item.id, name: item.name, code: item.code }, until: o.until ?? null });
  }
  return out.sort((a, b) => b.at - a.at);
}
/** The editions as the panel lists them: what runs (the nearest end first), what waits, what is over (the newest first). */
function limitedRows(now = Date.now()) {
  const ORDER = { runs: 0, waits: 1, over: 2 };
  return limited
    .editions()
    .filter((x) => SALE.has(x.key))
    .map((x) => {
      const e = SALE.get(x.key);
      return { key: x.key, name: labelOf(e), kind: e.kind, from: x.from, until: x.until, at: x.at, state: limited.stateOf(x, now), price: basePrice(e), owners: ownersOf(x.key, now), ...(waitsFor(e) && { waits: waitsFor(e) }) };
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (a.state === 'over' ? b.until - a.until : a.state === 'waits' ? a.from - b.from : a.until - b.until));
}
/**
 * The limited editions anybody can buy in the Sklep right now, the nearest end first – what #🔥 oferty-dnia tells: things
 * of the catalogue and priced items on a code (not one for chosen accounts, nor one that is sold out), only what the
 * PUBLISHED launcher has (onShelf). → [{ key, name, price, until, from | null, at (names the edition), left | null }]
 */
function limitedNow(now = Date.now()) {
  const out = [];
  for (const x of limited.editions()) {
    const e = SALE.get(x.key);
    const price = e ? shelfPrice(e, null, now) : 0;
    if (price > 0) out.push({ key: x.key, name: labelOf(e), price, until: x.until, from: x.from, at: x.at, left: null });
  }
  // an „OG” of a past season that is in the Sklep until a day
  for (const [key, rec] of Object.entries(data().seasonShelf ?? {})) {
    const e = BY_KEY.get(key);
    const price = e?.season && rec.until ? shelfPrice(e, null, now) : 0;
    if (price > 0) out.push({ key, name: titleOf(e), price, until: rec.until, from: null, at: rec.at, left: null });
  }
  for (const item of codes.items()) {
    const win = item.price != null && item.active ? codes.editionOf(item) : null;
    const thing = BY_KEY.get(codes.thingOf(item) ?? '');
    const left = item.maxPeople != null ? Math.max(0, item.maxPeople - item.owners.length) : null;
    if (!win || limited.stateOf(win, now) !== 'runs' || item.nicks?.length || left === 0 || (thing && !onShelf(thing))) continue;
    out.push({ key: `item/${item.id}`, name: item.name, price: item.price, until: win.until, from: win.from, at: item.createdAt, left });
  }
  return out.sort((a, b) => a.until - b.until);
}
/** How a card or a log names a thing: a season's one with its season – „Skrzydła Feniksa (OG – Sezon 1)”. */
const titleOf = (entry) => (entry.season ? `${labelOf(entry)} (OG – Sezon ${entry.season})` : labelOf(entry));
/**
 * A season's thing into the Sklep (price, until (ms) | null) or off it again (price null) – seasons.js checks that its
 * season is over and that the owner asks. → the shelf's entry | null
 */
function setShelf(key, { price = null, until = null } = {}, { by = null, now = Date.now() } = {}) {
  if (!seasonOf(key) || !BY_KEY.has(key)) throw problem(404, 'To nie jest rzecz z sezonu.');
  const d = data(true);
  d.seasonShelf ??= {};
  if (price === null) {
    delete d.seasonShelf[key];
    store.saveShop();
    return null;
  }
  if (!Number.isInteger(price) || price < 1 || price > codes.MAX_PRICE) throw problem(400, `Cena: liczba młotków od 1 do ${codes.MAX_PRICE.toLocaleString('pl-PL')}.`);
  if (until !== null && !(Number.isFinite(until) && until > now)) throw problem(400, 'Do kiedy: wybierz datę w przyszłości (albo zostaw puste – bez końca).');
  const before = shelfOf(key);
  d.seasonShelf[key] = { price, until, at: before && open(key, now) ? before.at : now, by: by ?? null };
  store.saveShop();
  return shelfOf(key);
}

/**
 * Sets, changes, ends or takes off the limited edition of a catalogue thing: { key, from (ms | null – from now), until
 * (ms), outOfPlus (true: take it out of Hammer+'s set too) } | { key, end: true } | { key, clear: true }.
 * A thing Hammer+ lends is refused with inPlus: true until the owner says to take it out: what is only lent would go
 * away with Hammer+ and could never be bought. „Usuń limit” makes it an ordinary thing again, in Hammer+ too. → { change: 'set' | 'changed' |
 * 'ended' | 'cleared', row (as limitedRows – null after clear), outOfPlus }
 */
function setLimited(body = {}, { by = null, now = Date.now() } = {}) {
  const key = String(body.key ?? '');
  const entry = SALE.get(key);
  if (!entry) throw problem(400, 'Wybierz rzecz ze Sklepu.');
  if (plusset.FEATURES.includes(key)) throw problem(400, 'Kreator peleryny i własna peleryna są zawsze w Hammer+ – nie mogą być edycją limitowaną.');
  const rowOf = () => limitedRows(now).find((r) => r.key === key) ?? null;
  if (body.clear === true) {
    if (!limited.clear(key)) throw problem(404, 'Ta rzecz nie jest limitowana – odśwież stronę.');
    return { change: 'cleared', row: null, name: labelOf(entry), outOfPlus: false };
  }
  if (body.end === true) {
    limited.end(key, now);
    return { change: 'ended', row: rowOf(), name: labelOf(entry), outOfPlus: false };
  }
  const before = limited.editionOf(key);
  const win = limited.cleanWindow({ from: body.from, until: body.until }, { before, now });
  const inPlus = plusset.covers(key);
  if (inPlus && body.outOfPlus !== true) {
    throw Object.assign(problem(409, `„${labelOf(entry)}” jest teraz w Hammer+ – a limitowana rzecz nie może w nim być: kto nosi ją dzięki Hammer+, będzie musiał ją kupić. Zaznacz „Wyjmij z Hammer+” i zapisz jeszcze raz.`), { inPlus: true });
  }
  // (nothing to switch: while it is limited it is out of Hammer+ by itself – plusset.covers – and without the limit back in)
  limited.set(key, win, { by, now });
  return { change: before ? 'changed' : 'set', row: rowOf(), name: labelOf(entry), outOfPlus: inPlus };
}

/** One wallet as the panel shows it – null when the account never had one. */
function walletRow(mc) {
  const w = walletOf(mc);
  if (!w) return null;
  return {
    mc, nick: w.nick, hammers: w.balance, got: w.got ?? 0, spent: w.spent ?? 0, day: w.day ?? null,
    owned: Object.entries(w.owned ?? {}).map(([key, at]) => ({ key, name: BY_KEY.has(key) ? labelOf(BY_KEY.get(key)) : key, at })).sort((a, b) => b.at - a.at),
    ledger: w.ledger ?? [],
  };
}

/** „Sklep” as the panel shows it: the packs, the switches, the numbers, the richest wallets and the newest moves. */
/** Every wallet as the panel's „Najbogatsze portfele” lists it – the most młotki first (its pages: GET shop/wallets). */
function walletRows() {
  return Object.entries(data().wallets ?? {})
    .map(([mc, w]) => ({ mc, nick: w.nick, hammers: w.balance, things: Object.keys(w.owned ?? {}).length, spent: w.spent ?? 0 }))
    .sort((a, b) => b.hammers - a.hammers);
}
/**
 * Every wallet's lines together, the newest first – the panel's „Ostatnie ruchy” (its pages: GET shop/moves). Each
 * wallet keeps its newest LEDGER lines (walletOf), so this is never more than LEDGER × the wallets.
 */
function moveRows() {
  return Object.entries(data().wallets ?? {})
    .flatMap(([mc, w]) => (w.ledger ?? []).map((l) => ({ ...l, mc, nick: w.nick })))
    .sort((a, b) => b.at - a.at);
}

function adminJson(currency = 'pln', now = Date.now()) {
  const all = Object.entries(data().wallets ?? {});
  const sum = (pick) => all.reduce((s, [, w]) => s + (pick(w) || 0), 0);
  const recent = moveRows().slice(0, 40);
  const top = walletRows().slice(0, 10);
  return {
    packs: packsJson(currency), standardPacks: !Array.isArray(data().packs), maxPacks: MAX_PACKS,
    ...settingsJson(now),
    limited: limitedRows(now), now,
    currency, minimum: codes.minimum(currency),
    stats: { wallets: all.length, hammers: sum((w) => w.balance), got: sum((w) => w.got), spent: sum((w) => w.spent), things: sum((w) => Object.keys(w.owned ?? {}).length) },
    top, recent,
  };
}

module.exports = {
  BY_KEY, GONE, discounted, waiting, seasonOf, shelfOf, windowOf, move, setShelf, titleOf, sinceOf,
  HAMMER, KINDS, SKIES, MOVING_CAPES, CAPE_MAKERS, DEFAULT_PACKS, BUILT_IN, FOR_SALE, NEW_IN_206, NEW_KINDS_IN_206, NEW_IN_211, NEW_KINDS_IN_211, NEW_IN_212, NEW_KINDS_IN_212, NEW_IN_301, onShelf, waitsFor, needsLauncher, shelfPrice, olderThan, DAILY, DEAL, MAX_PACKS, MAX_PRIZE, SUPPORT_PERCENT, SUPPORT_DAYS,
  support, stopSupport, supportJson, supportReward, supportersOf, supportTerms,
  dayOf, untilMidnight, dealOf, priceOf, priceFor, withPlus, plusUnlocked, plusPercent, basePrice, packs, packsJson, catalogue, dailyOf, stateFor, balanceOf, walletOf, walletRow,
  buy, spend, brings, claim, packOrder, promoFor, rewardCreator, creditOrder, grant, told, toldAt, prize, prizeThing, giveThing, giveHammers, takeThing, prizePaid, heldKeys, codeKeys, setPacks, setSettings, settingsJson, setLimited, limitedRows, limitedNow, ownersOf, ownerCounts, ownerRows, editionsFor, editionOf, adminJson, walletRows, moveRows, virtualId, labelOf,
};
