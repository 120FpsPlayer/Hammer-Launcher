'use strict';

/**
 * Rzeczy sezonów – what can only be won in one season (src/web/seasons.js; the owner, 27 December: „te rzeczy z tych 30
 * poziomów nie można już dostać, kupić”): 26 looks a season. Only the names and which season each belongs to – the
 * levels are in seasons.js, the models and pictures in the launcher and the mod (hammer-client/tools/gen_season*.py), where
 * every one of them carries `"season": <n>`.
 *
 * codes.js puts these ids at the end of its lists (UNLOCKS, NAMES, UNLOCK_EMOTES), so that wearing them, telling other
 * players and Hammer Client's `unlocked` list work as for any other look. What must never hand one out asks seasonOf():
 * the Sklep and its deal, codes, gift codes, offers, giveaways, contests, „Daj graczom”, Hammer+'s set. The one way after
 * its month: the owner puts it into the Sklep by hand (/admin → „Sezony” → archive).
 *
 * This file needs nothing: codes.js, plusset.js and shop.js all read it.
 */

/** The looks of a sword … trident of one season: „Miecz Feniksa”. */
const skins = (suffix, words) => ({
  [`sword/sword_${suffix}`]: `Miecz ${words}`, [`pickaxe/pickaxe_${suffix}`]: `Kilof ${words}`, [`axe/axe_${suffix}`]: `Siekiera ${words}`,
  [`bow/bow_${suffix}`]: `Łuk ${words}`, [`shield/shield_${suffix}`]: `Tarcza ${words}`, [`trident/trident_${suffix}`]: `Trójząb ${words}`,
});

/** { season: { '<kind>/<id>': its Polish name } } – a later season's things are added here (and in the launcher and the mod). */
const THINGS = Object.freeze({
  // Sezon 1 – „Kuźnia Feniksa”: fire, gold, dark steel
  1: Object.freeze({
    'cape/s1phoenix': 'Peleryna Feniksa', 'wings/s1phoenix': 'Skrzydła Feniksa', 'halo/s1embers': 'Korona żaru', 'hat/s1smith': 'Hełm kowala', 'pet/s1phoenix': 'Mały feniks',
    'trail/s1ash': 'Popiół i żar', 'aura/s1forge': 'Krąg kuźni', 'shirt/s1apron': 'Fartuch mistrza', 'pants/s1smith': 'Spodnie kowala', 'shoes/s1magma': 'Buty z magmy',
    'hands/s1lava': 'Rękawice z lawy', 'neck/s1amulet': 'Amulet Feniksa', 'face/s1ashmask': 'Maska popiołu', 'back/s1hammer': 'Młot na plecach',
    ...skins('phoenix', 'Feniksa'),
    'title/title_s1phoenix': 'Feniks', 'title/title_s1smith': 'Mistrz kuźni', 'entrance/entrance_s1rebirth': 'Odrodzenie',
    'spray/spray_s1phoenix': 'Feniks w ogniu', 'spray/spray_s1forge': 'Herb kuźni', 'emote/s1forging': 'Kucie',
  }),
  // Sezon 2 – „Lodowe Serce”: ice, an aurora, pink hearts
  2: Object.freeze({
    'cape/s2aurora': 'Peleryna Zorzy', 'wings/s2queen': 'Skrzydła Królowej Lodu', 'halo/s2icecrown': 'Lodowa korona', 'hat/s2hood': 'Śnieżny kaptur', 'pet/s2wolf': 'Śnieżny wilk',
    'trail/s2hearts': 'Zmrożone serca', 'aura/s2aurora': 'Krąg zorzy', 'shirt/s2coat': 'Płaszcz zimy', 'pants/s2frost': 'Mroźne spodnie', 'shoes/s2skates': 'Łyżwy',
    'hands/s2frost': 'Lodowe pięści', 'neck/s2locket': 'Serce z lodu', 'face/s2mask': 'Maska szronu', 'back/s2shards': 'Kryształy na plecach',
    ...skins('frostheart', 'Lodowego Serca'),
    'title/title_s2winter': 'Władca zimy', 'title/title_s2heart': 'Lodowe serce', 'entrance/entrance_s2blizzard': 'Zamieć',
    'spray/spray_s2heart': 'Serce w lodzie', 'spray/spray_s2wolf': 'Biały wilk', 'emote/s2skate': 'Jazda na lodzie',
  }),
  // Sezon 3 – „Królestwo Głębin”: the deep sea, pearls, coral
  3: Object.freeze({
    'cape/s3tide': 'Peleryna Otchłani', 'wings/s3manta': 'Skrzydła manty', 'halo/s3pearls': 'Perłowa aureola', 'hat/s3poseidon': 'Korona Posejdona', 'pet/s3jelly': 'Meduza',
    'trail/s3bubbles': 'Bąble głębin', 'aura/s3whirl': 'Wir głębin', 'shirt/s3scale': 'Łuskowa zbroja', 'pants/s3scale': 'Łuskowe spodnie', 'shoes/s3fins': 'Płetwy',
    'hands/s3coral': 'Koralowe rękawice', 'neck/s3pearls': 'Naszyjnik z pereł', 'face/s3diver': 'Maska nurka', 'back/s3shell': 'Muszla na plecach',
    ...skins('abyss', 'Głębin'),
    'title/title_s3abyss': 'Pan głębin', 'title/title_s3diver': 'Nurek głębinowy', 'entrance/entrance_s3wave': 'Wielka fala',
    'spray/spray_s3kraken': 'Kraken', 'spray/spray_s3shell': 'Perła w muszli', 'emote/s3swim': 'Pływanie',
  }),
});

/** '<kind>/<id>' → { season, kind, id, name }, in the order above. */
const BY_KEY = new Map(
  Object.entries(THINGS).flatMap(([season, things]) => Object.entries(things).map(([key, name]) => [key, Object.freeze({ key, season: Number(season), kind: key.split('/')[0], id: key.split('/')[1], name })])),
);
/** The season a thing belongs to (its number) – null for every other thing. */
const seasonOf = (key) => BY_KEY.get(String(key ?? ''))?.season ?? null;
const idsOf = (kind) => [...BY_KEY.values()].filter((t) => t.kind === kind).map((t) => t.id);

/** The lists { kind: [id] } with the season's ids at the end of each (codes.UNLOCKS). */
const withIds = (lists) => Object.freeze(Object.fromEntries(Object.entries(lists).map(([kind, ids]) => [kind, [...ids, ...idsOf(kind)]])));
/** The names { kind: { id: name } } with the season's after them (codes.NAMES). */
const withNames = (names) =>
  Object.freeze(Object.fromEntries(Object.entries(names).map(([kind, map]) => [kind, { ...map, ...Object.fromEntries([...BY_KEY.values()].filter((t) => t.kind === kind).map((t) => [t.id, t.name])) }])));

/** The launcher that brings the pictures and the models of these seasons – an older one, and its Hammer Client, cannot draw them. */
const LAUNCHER = '2.1.1';

module.exports = { THINGS, BY_KEY, LAUNCHER, seasonOf, idsOf, withIds, withNames };
