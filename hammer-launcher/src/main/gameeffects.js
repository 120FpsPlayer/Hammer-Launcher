'use strict';

/**
 * „Efekty” on the Skórka page: what Hammer Client (3.0.3) shows on the player's own screen – kill and hit effects, the
 * sword trail, „Energia”, the jump ring, the dissolve, the colour of the enchantment glint. The very same options are in
 * the module panel in the game (right Shift); whichever was touched last counts, for every instance:
 *
 *   launcher → game   `effects` in config/hammerclient-launcher.json (hammerclient.js launcherFile):
 *                     { killfx: { at: ms it was picked, on, set: { kill_style: 'kill_cards', … } } } – the mod takes what is
 *                     newer than its own, at its start and, in a running game, within two seconds
 *   game → launcher   config/hammerclient-effects.json, the same form, written when the player changes one in the panel
 *
 * The list of effects with all their options (src/renderer/assets/effects/effects.json) is written from the mod's own
 * modules (hammer-client EffectSyncTest) and pictures.json / <option>.webp – strips of frames – from the code that draws
 * them in the game (EffectPictures).
 */

const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'renderer', 'assets', 'effects');
const TOLD = 'hammerclient-effects.json';
/** A time from the game further ahead than this is a clock that was wrong – it counts as now. */
const AHEAD_MS = 60_000;

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** effects.json → [{ id, name, settings: [{ key, type, … }] }] – a missing or broken file is an empty list (no tab). */
function loadEffects(dir = DIR) {
  const raw = readJson(path.join(dir, 'effects.json'));
  return (Array.isArray(raw?.effects) ? raw.effects : []).filter((e) => typeof e?.id === 'string' && Array.isArray(e.settings));
}
/** pictures.json → { option: { frames, ms, best } }. */
function loadPictures(dir = DIR) {
  const raw = readJson(path.join(dir, 'pictures.json'));
  return raw && typeof raw === 'object' ? raw : {};
}

const LIST = loadEffects();

/** Only options the effect has, each of its own kind and inside its limits – what the mod does with the file too. */
function cleanSet(effect, set) {
  const out = {};
  if (!set || typeof set !== 'object') return out;
  for (const s of effect.settings) {
    const v = set[s.key];
    if (s.type === 'switch' && typeof v === 'boolean') out[s.key] = v;
    if (s.type === 'slider' && typeof v === 'number' && Number.isFinite(v)) out[s.key] = Math.round(Math.min(s.max, Math.max(s.min, v)) * 1000) / 1000;
    if (s.type === 'choice' && s.options.some((o) => o.id === v)) out[s.key] = v;
    if (s.type === 'color') {
      if (Number.isInteger(v) && v >= 0 && v <= 0xffffffff) out[s.key] = v;
      if (s.rainbow && typeof set[`${s.key}.chroma`] === 'boolean') out[`${s.key}.chroma`] = set[`${s.key}.chroma`];
    }
  }
  return out;
}

/** { killfx: { at, on, set } } – known effects with a time only (settings.json, or a file from the game). */
function cleanEffects(raw, list = LIST) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const effect of list) {
    const e = raw[effect.id];
    if (!e || typeof e !== 'object' || !Number.isSafeInteger(e.at) || e.at <= 0) continue;
    out[effect.id] = { at: e.at, on: e.on === true, set: cleanSet(effect, e.set) };
  }
  return out;
}

/** The effects after one was changed in the launcher: { on?, set? } – what is not named stays. Throws for an unknown one. */
function pickEffect(state, id, patch, now = Date.now(), list = LIST) {
  const effect = list.find((e) => e.id === id);
  if (!effect) throw new Error('Nie ma takiego efektu – odśwież zakładkę.');
  const was = state[id] ?? { at: 0, on: false, set: {} };
  return { ...state, [id]: { at: Math.max(now, was.at + 1), on: typeof patch?.on === 'boolean' ? patch.on : was.on, set: { ...was.set, ...cleanSet(effect, patch?.set) } } };
}

/** What a game told, taken over where it is newer than what the launcher has – null when nothing is. */
function mergeTold(state, told, now = Date.now()) {
  let next = null;
  for (const [id, e] of Object.entries(told)) {
    const at = e.at > now + AHEAD_MS ? now : e.at;
    if (at <= (state[id]?.at ?? 0)) continue;
    next = { ...(next ?? state), [id]: { ...e, at } };
  }
  return next;
}

/** The game's file of an instance (what the player changed in the module panel) – {} without one, or a broken one. */
function readTold(instanceDir, list = LIST) {
  const file = path.join(instanceDir, 'config', TOLD);
  try {
    if (fs.statSync(file).size > 64 * 1024) return {};
  } catch {
    return {};
  }
  return cleanEffects(readJson(file)?.effects, list);
}

/** When the game last wrote its file (ms, 0 = never) – looked at every two seconds while it runs. */
function toldAt(instanceDir) {
  try {
    return fs.statSync(path.join(instanceDir, 'config', TOLD)).mtimeMs;
  } catch {
    return 0;
  }
}

module.exports = { LIST, TOLD, loadEffects, loadPictures, cleanEffects, pickEffect, mergeTold, readTold, toldAt };
