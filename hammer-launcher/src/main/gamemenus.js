'use strict';

/**
 * „Menu w grze” (the owner, 30 December: „2 opcje … klasyczny, tylko że w stylu Hammera, czy ten customowy z Hammera … i tak samo
 * w grze”): which look the game's own menus have – 'hammer', our own screens for servers, worlds, settings and Esc, or
 * 'classic', the arrangement of Minecraft in the Hammer style (Hammer Client 3.0.5, core/MenuStyle.java).
 *
 * One choice, two doors: here (Ustawienia → Gra) and in the game's panel. What was picked last counts:
 *   launcher → game   menus { at, style } in config/hammerclient-launcher.json (hammerclient.js)
 *   game → launcher   config/hammerclient-menus.json { at, style } – 'own': single screens were switched there by hand
 */

const fs = require('node:fs');
const path = require('node:path');

const TOLD = 'hammerclient-menus.json';
const STYLES = Object.freeze(['hammer', 'classic']);
/** A time from the game further ahead than this is a clock that was wrong – it counts as now. */
const AHEAD_MS = 60_000;

/** { at, style } as kept in the settings – null when nothing (sensible) was picked. */
function cleanMenus(raw) {
  if (!raw || typeof raw !== 'object' || ![...STYLES, 'own'].includes(raw.style)) return null;
  return { at: Number.isSafeInteger(raw.at) && raw.at > 0 ? raw.at : Date.now(), style: raw.style };
}

/** For the launcher's file: { menus: { at, style } } – {} while the player has picked nothing, or mixed the screens in the game. */
function menusOf(raw) {
  const menus = cleanMenus(raw);
  return menus && STYLES.includes(menus.style) ? { menus } : {};
}

function readTold(instanceDir) {
  const file = path.join(instanceDir, 'config', TOLD);
  try {
    if (fs.statSync(file).size > 4096) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Number.isSafeInteger(raw?.at) && raw.at > 0 ? cleanMenus(raw) : null;
  } catch {
    return null; // none, or half-written: the next look reads it
  }
}

/** What the game picked when that was later than what the launcher knows – else null. */
function newer(known, told, now = Date.now()) {
  if (!told) return null;
  const at = Math.min(told.at, now + AHEAD_MS);
  return at > (cleanMenus(known)?.at ?? 0) ? { ...told, at } : null;
}

/** When the game last wrote its file (ms, 0 = never). */
function toldAt(instanceDir) {
  try {
    return fs.statSync(path.join(instanceDir, 'config', TOLD)).mtimeMs;
  } catch {
    return 0;
  }
}

module.exports = { TOLD, STYLES, cleanMenus, menusOf, readTold, newer, toldAt };
