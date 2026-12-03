'use strict';

/**
 * The seasonal look – one switch in the admin panel (Komunikat → „Motyw sezonowy”):
 *
 *   auto       „Automatycznie” (the default): Christmas from 1 December to 6 January, Polish time, otherwise the normal look
 *   christmas  „Świąteczny” – on until it is switched back
 *   normal     „Zwykły” – off, also inside the Christmas window
 *
 * What follows it: Hammer Launcher (GET /api/launcher/news → season: snow and lights, the player can turn it off),
 * Hammer Client (the launcher passes it on to the game's menu) and the Discord server (src/features/season.js: the
 * festive icon and a 🎄 in front of the name). The normal look itself is never changed – „Zwykły”, or the end of the
 * window, brings it back exactly as it was.
 */

const MODES = Object.freeze(['auto', 'christmas', 'normal']);
const CHRISTMAS = 'christmas';
const WINDOW = Object.freeze({ from: { month: 12, day: 1 }, to: { month: 1, day: 6 } });

const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', month: 'numeric', day: 'numeric' });
/** { month, day } of `now` in Poland. */
function polishDate(now = Date.now()) {
  const out = {};
  for (const p of parts.formatToParts(new Date(now))) if (p.type === 'month' || p.type === 'day') out[p.type] = Number(p.value);
  return out;
}

/** Inside 1 December – 6 January (Polish time)? */
function inChristmasWindow(now = Date.now()) {
  const { month, day } = polishDate(now);
  return month === WINDOW.from.month ? day >= WINDOW.from.day : month === WINDOW.to.month && day <= WINDOW.to.day;
}

const cleanMode = (mode) => (MODES.includes(mode) ? mode : 'auto');

/** The look that is on now for a mode: 'christmas' or null (the normal look). */
function current(mode, now = Date.now()) {
  const m = cleanMode(mode);
  if (m === 'christmas') return CHRISTMAS;
  if (m === 'normal') return null;
  return inChristmasWindow(now) ? CHRISTMAS : null;
}

const LABELS = Object.freeze({ auto: 'Automatycznie (1 grudnia – 6 stycznia)', christmas: 'Świąteczny', normal: 'Zwykły' });

module.exports = { MODES, CHRISTMAS, LABELS, current, cleanMode, inChristmasWindow, polishDate };
