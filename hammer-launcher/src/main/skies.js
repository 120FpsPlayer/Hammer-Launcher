'use strict';

/**
 * Niebo (Hammer Client 2.8): the skies the mod draws in the game – the ids and the order of the mod's core/Skies.java
 * (a test keeps them equal), the Polish names of its panel. The first FREE are for everyone, the rest with Hammer+.
 * The launcher's pictures are src/renderer/assets/skies/<id without "sky_">.png, made by the mod's build
 * (gradlew :common:skyPictures) from the very code that draws the sky.
 */
const SKIES = Object.freeze([
  ['sky_blue', 'Błękit'], ['sky_sunset', 'Zachód słońca'], ['sky_starry', 'Gwiaździsta noc'], ['sky_galaxy', 'Galaktyka'],
  ['sky_aurora', 'Zorza polarna'], ['sky_hellfire', 'Piekielny ogień'], ['sky_space', 'Kosmos'], ['sky_blackhole', 'Czarna dziura'],
  ['sky_eclipse', 'Zaćmienie'], ['sky_retro', 'Retro'], ['sky_nebula', 'Mgławica'], ['sky_bloodmoon', 'Krwawy księżyc'],
  ['sky_golden', 'Złota godzina'], ['sky_dawn', 'Świt'], ['sky_pastel', 'Pastele'], ['sky_icy', 'Lodowe'],
  ['sky_storm', 'Burza'], ['sky_toxic', 'Toksyczne'], ['sky_ocean', 'Głębia oceanu'], ['sky_alien', 'Obca planeta'],
  ['sky_rainbow', 'Tęcza'], ['sky_cherry', 'Wiśniowe'], ['sky_amethyst', 'Ametyst'], ['sky_neon', 'Neon'],
].map(([id, name], i) => Object.freeze({ id, name, free: i < 6, picture: `assets/skies/${id.slice(4)}.png` })));

const FREE = 6;
const IDS = new Set(SKIES.map((s) => s.id));

/** A sky the mod knows ('' = the game's own sky – no Niebo). */
const isSky = (id) => typeof id === 'string' && (id === '' || IDS.has(id));
/** Free for everyone ('' too). */
const isFreeSky = (id) => id === '' || SKIES.some((s) => s.id === id && s.free);

module.exports = { SKIES, FREE, isSky, isFreeSky };
