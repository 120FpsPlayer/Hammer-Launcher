'use strict';

/**
 * One wardrobe, two doors: an item skin (a sword's, a pickaxe's …) picked in the game – Hammer Client 3.0.5, „Kuźnia stylów” →
 * „Z Szafy” – is worn in the launcher's Szafa too, and seen by other players like any other pick.
 *
 *   game → launcher   config/hammerclient-look.json: { items: { sword: { at: ms it was picked, id: 'sword_fire' | '' } } },
 *                     read every two seconds while the game runs, when it closes and before a start (the launcher may have
 *                     been closed meanwhile). What was picked last counts: `at` up to which the launcher knows is kept per
 *                     place (settings gameLookAt), so an old pick never comes back over a newer one made in the Szafa
 *   launcher → game   itemsAt in config/hammerclient-launcher.json (hammerclient.js) – the same numbers: the game keeps a pick
 *                     the launcher has not seen yet
 */

const fs = require('node:fs');
const path = require('node:path');

const TOLD = 'hammerclient-look.json';
/** A time from the game further ahead than this is a clock that was wrong – it counts as now. */
const AHEAD_MS = 60_000;
const SLOTS = Object.freeze(['sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident', 'rod']);

/** { sword: ms, … } – known places with a whole number only (settings.json, the launcher's file). */
function cleanAt(raw) {
  const out = {};
  for (const slot of SLOTS) if (Number.isSafeInteger(raw?.[slot]) && raw[slot] > 0) out[slot] = raw[slot];
  return out;
}

/** The game's file of an instance → { sword: { at, id } }; {} without one, or a broken one. */
function readTold(instanceDir) {
  const file = path.join(instanceDir, 'config', TOLD);
  const out = {};
  try {
    if (fs.statSync(file).size > 64 * 1024) return out;
    const items = JSON.parse(fs.readFileSync(file, 'utf8'))?.items;
    for (const slot of SLOTS) {
      const pick = items?.[slot];
      if (Number.isSafeInteger(pick?.at) && pick.at > 0 && typeof pick.id === 'string' && (pick.id === '' || /^[a-z0-9_]{1,40}$/.test(pick.id))) out[slot] = { at: pick.at, id: pick.id };
    }
  } catch {
    // none, or half-written: the next look reads it
  }
  return out;
}

/** What the game picked since the launcher looked last: { picks: { slot: id }, at: the new gameLookAt } – null when nothing is new. */
function newer(seen, told, now = Date.now()) {
  const picks = {};
  const at = cleanAt(seen);
  for (const [slot, pick] of Object.entries(told)) {
    const when = pick.at > now + AHEAD_MS ? now : pick.at;
    if (when <= (at[slot] ?? 0)) continue;
    picks[slot] = pick.id;
    // (the game compares with its own number: that one is kept, also when its clock is ahead)
    at[slot] = Math.max(when, pick.at);
  }
  return Object.keys(picks).length ? { picks, at } : null;
}

/** When the game last wrote its file (ms, 0 = never). */
function toldAt(instanceDir) {
  try {
    return fs.statSync(path.join(instanceDir, 'config', TOLD)).mtimeMs;
  } catch {
    return 0;
  }
}

module.exports = { TOLD, SLOTS, cleanAt, readTold, newer, toldAt };
