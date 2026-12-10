'use strict';

/**
 * „Jest nowa aktualizacja” – the launcher's own update, told to the player twice:
 *  - a Windows notification in the corner of the screen (main.js shows it; once per version and state),
 *  - a line in the game's chat: the launcher writes config/hammerclient-update.json into the instance that plays,
 *    Hammer Client reads it (core/UpdateNotice.java) and says it once.
 *
 * No Electron here – the state comes from selfupdate.js (its snapshot), the tests bring their own.
 */

const fs = require('node:fs');
const path = require('node:path');

const GAME_FILE = 'hammerclient-update.json';

/**
 * What is worth telling about this state of the launcher's update, or null:
 *  - ready: downloaded, installs by itself when the launcher closes;
 *  - new: found, but nothing downloads it by itself (automatic updates off, or a build that cannot update itself –
 *    then the shop's release says there is one).
 * `key` tells one notice from the next: the same version found again is not told again.
 */
function updateNotice(state) {
  if (!state) return null;
  if (state.status === 'ready' && state.latest) return { key: `ready:${state.latest}`, version: state.latest, ready: true };
  if (state.status === 'available' && state.latest && !state.auto) return { key: `new:${state.latest}`, version: state.latest, ready: false };
  if (!state.supported && state.release?.version) return { key: `new:${state.release.version}`, version: state.release.version, ready: false, page: state.release.url ?? null };
  return null;
}

/** The notification's words in the launcher's language ('pl' or 'en'). */
function noticeText(notice, lang = 'pl') {
  const v = notice.version;
  if (lang === 'en') {
    return notice.ready
      ? { title: 'Hammer Launcher – new update', body: `Version ${v} is ready and installs by itself. Click to see what's new.` }
      : { title: 'Hammer Launcher – new update', body: `Version ${v} is out. Click to get it.` };
  }
  return notice.ready
    ? { title: 'Hammer Launcher – nowa aktualizacja', body: `Wersja ${v} jest gotowa i zainstaluje się sama. Kliknij, żeby zobaczyć, co nowego.` }
    : { title: 'Hammer Launcher – nowa aktualizacja', body: `Wyszła wersja ${v}. Kliknij, żeby ją pobrać.` };
}

/**
 * Tells the game in this instance about the update (config/hammerclient-update.json), or – with no notice – takes
 * an old note away, so a game started after the update never hears about it again. Never throws: a game without
 * the line in chat is no harm.
 */
function writeGameNotice(instanceDir, notice) {
  if (!instanceDir) return false;
  const file = path.join(instanceDir, 'config', GAME_FILE);
  try {
    if (!notice) {
      fs.rmSync(file, { force: true });
      return true;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: notice.version, ready: notice.ready }, null, 2));
    return true;
  } catch {
    return false;
  }
}

module.exports = { updateNotice, noticeText, writeGameNotice, GAME_FILE };
