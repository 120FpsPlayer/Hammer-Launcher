'use strict';

/**
 * Znajomi → „Dołącz do gry”: what the window shows for a friend who is in a game. The friend's launcher says (social.js
 * me()) which Minecraft version and loader its game runs, where it is – a server (its address when the friend shares
 * it), a singleplayer world, or „hidden” – and a world it opened for friends. From that this module works out the
 * version to recommend and the order of the player's own instances: the ones with that version first.
 *
 * A friend with an older launcher (or an older website) sends no version: then a server's own answer to a ping may
 * name one („Paper 1.21.8”) – only a single version that really exists counts; „Requires MC 1.8 / 1.21” names none.
 * No Electron, no network here.
 */

const { LOADERS } = require('./instances');

const VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/;
/** A version number standing alone in a text: „1.21.8” in „Paper 1.21.8”, not „1.8” in „1.8.x”. */
const VERSION_IN_TEXT = /(?<![\w.])\d{1,2}\.\d{1,3}(?:\.\d{1,3})?(?![\w.])/g;
/** Without the version list: only what looks like a Minecraft release (1.x, 1.x.y, 2x.y, 2x.y.z). */
const RELEASE_LIKE = /^(?:1\.\d{1,2}(?:\.\d{1,2})?|2\d\.\d{1,2}(?:\.\d{1,2})?)$/;

/**
 * Where a friend in a game is: 'hosting' (a world opened for friends), 'server' (an address to join), 'world'
 * (a singleplayer world, not opened), 'hidden' (the friend does not show where), 'unlisted' (a server the launcher
 * cannot name – a local one) or 'unknown' (an older launcher says nothing more).
 */
function whereOf(friend) {
  if (friend?.hosting?.domain) return 'hosting';
  if (friend?.server) return 'server';
  if (friend?.place === 'world') return 'world';
  if (friend?.place === 'hidden') return 'hidden';
  if (friend?.place === 'server') return 'unlisted';
  return 'unknown';
}

/** The game of a friend: { mc, loader } – each null when not known. */
function gameOf(friend) {
  const mc = [friend?.version, friend?.hosting?.mc].find((v) => typeof v === 'string' && VERSION.test(v)) ?? null;
  const loader = [friend?.loader, friend?.hosting?.loader].find((v) => LOADERS.includes(v)) ?? null;
  return { mc, loader };
}

/**
 * The one Minecraft version a server's ping answer names („Paper 1.21.8” → "1.21.8", „Velocity 3.4.0 (1.21.1)” →
 * "1.21.1") – null when it names none or several. `known`: the ids of every Minecraft version (a Set or an array), or
 * null when the list could not be had (then only what looks like a release counts).
 */
function versionOfServer(text, known = null) {
  const real = known ? (v) => (known instanceof Set ? known.has(v) : known.includes(v)) : (v) => RELEASE_LIKE.test(v);
  const found = [...new Set(String(text ?? '').slice(0, 200).match(VERSION_IN_TEXT) ?? [])].filter(real);
  return found.length === 1 ? found[0] : null;
}

/**
 * The player's instances for the window, the best first: the recommended version (`match: 'same'`, the friend's loader
 * before others), then the rest (`match: 'other'`); without a recommended version every instance is `match: 'unknown'`
 * and the selected one goes first. Within a group the one played last goes first.
 */
function rankInstances(list, { mc = null, loader = null } = {}, { selected = null } = {}) {
  const score = (i) => (mc ? (i.mcVersion === mc ? 2 : 0) + (loader && i.loader === loader ? 1 : 0) : i.id === selected ? 1 : 0);
  return (Array.isArray(list) ? list : [])
    .map((i) => ({ instance: i, score: score(i), match: mc ? (i.mcVersion === mc ? 'same' : 'other') : 'unknown' }))
    .sort((a, b) => b.score - a.score || (b.instance.lastPlayed ?? 0) - (a.instance.lastPlayed ?? 0) || String(a.instance.name).localeCompare(String(b.instance.name), 'pl'))
    .map(({ instance, match }) => ({ instance, match }));
}

/**
 * The loader a new instance for joining a friend gets: the friend's own when it is a mod loader other than Fabric
 * (a modded server needs it), else Fabric – Hammer Client and the optimisation mods (null = the usual choice).
 */
const loaderForNew = (loader) => (['quilt', 'forge', 'neoforge'].includes(loader) ? loader : null);

module.exports = { whereOf, gameOf, versionOfServer, rankInstances, loaderForNew, VERSION };
