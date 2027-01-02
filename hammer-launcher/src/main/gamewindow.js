'use strict';

/**
 * „Pełny ekran bez ramki” (the owner, 31 December – a streamer's live chat vanished behind the game's full screen): full screen is a plain window
 * without a frame, as large as the monitor, so windows that stay on top are seen over it. Hammer Client makes it (3.0.6, core/WindowFrame.java);
 * Minecraft 26.3 and newer has such a full screen of its own.
 *
 * Three choices: „Tylko na live” (by itself while a program to go live with runs – onair.js; so it is until something is picked), „Zawsze”, „Nigdy”.
 * One setting, two doors: here (Ustawienia → Gra) and in the game's panel. What was picked last counts:
 *   launcher → game   borderless { at, on, never } in config/hammerclient-launcher.json (hammerclient.js)
 *   game → launcher   config/hammerclient-window.json { at, on, never }
 *
 * 2.1.2 had a plain switch: { at, on: false } – switched off again – says nothing of „never”, so it is „Tylko na live” as well. (A streamer had tried
 * the switch and put it back; going live has to help them all the same.)
 */

const fs = require('node:fs');
const path = require('node:path');

const TOLD = 'hammerclient-window.json';
/** A time from the game further ahead than this is a clock that was wrong – it counts as now. */
const AHEAD_MS = 60_000;

/** { at, on, never } as kept in the settings – null when nothing (sensible) was picked. */
function cleanWindow(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.on !== 'boolean') return null;
  return { at: Number.isSafeInteger(raw.at) && raw.at > 0 ? raw.at : Date.now(), on: raw.on, ...(!raw.on && raw.never === true && { never: true }) };
}

/** Which of the three it is: 'live', 'always' or 'never'. (The settings page has the same three: views/settings.js.) */
const modeOf = (raw) => (raw?.on === true ? 'always' : raw?.never === true ? 'never' : 'live');

/** For the launcher's file: { borderless: { at, on, never } } – {} while the player has picked nothing. */
function windowOf(raw) {
  const borderless = cleanWindow(raw);
  return borderless ? { borderless } : {};
}

function readTold(instanceDir) {
  const file = path.join(instanceDir, 'config', TOLD);
  try {
    if (fs.statSync(file).size > 4096) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Number.isSafeInteger(raw?.at) && raw.at > 0 ? cleanWindow(raw) : null;
  } catch {
    return null; // none, or half-written: the next look reads it
  }
}

/** What the game picked when that was later than what the launcher knows – else null. */
function newer(known, told, now = Date.now()) {
  if (!told) return null;
  const at = Math.min(told.at, now + AHEAD_MS);
  return at > (cleanWindow(known)?.at ?? 0) ? { ...told, at } : null;
}

/** When the game last wrote its file (ms, 0 = never). */
function toldAt(instanceDir) {
  try {
    return fs.statSync(path.join(instanceDir, 'config', TOLD)).mtimeMs;
  } catch {
    return 0;
  }
}

module.exports = { TOLD, cleanWindow, modeOf, windowOf, readTold, newer, toldAt };
