'use strict';

/**
 * The clock of „Sezon” (src/web/seasons.js): once a minute it writes down the season whose month has come, closes the one
 * before (what was reached and not taken is handed out) and tells the team on #📋 logi-serwera – also seven days ahead when
 * nobody has made the next one. (Not the seasonal theme – that is season.js.)
 */

const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const LOOK_MS = 60_000;
const FIRST_LOOK_MS = 20_000; // after the start – the website and its data are there first

const website = () => require('./website');

/** One look. → the lines it told */
async function round(now = Date.now()) {
  if (!require('../web/store').isLoaded()) return [];
  const { guildOf, panelLog, panelPlus } = website();
  // who has Hammer+ is known only with the bot on its server: a month is not closed without it
  const lines = require('../web/seasons').tick({ plusUntil: panelPlus.until, ready: Boolean(guildOf()), now });
  for (const text of lines) {
    require('../web/activity').record(text, { source: 'bot' });
    await panelLog(text, { coin: true });
  }
  return lines;
}

let timer = null;
hooks.on('ready', () => {
  if (!profile.launcher || timer) return;
  const look = () => round().catch((err) => console.warn('🏅 Sezon:', err?.message ?? err));
  setTimeout(look, FIRST_LOOK_MS).unref?.();
  timer = setInterval(look, LOOK_MS);
  timer.unref?.();
});

module.exports = { round };
