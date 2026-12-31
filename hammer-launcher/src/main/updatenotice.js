'use strict';

/**
 * „Jest nowa aktualizacja” – the launcher's own update, told to the player the moment it is found (releasewatch.js: a minute
 * or two after it is published), once per version:
 *  - a note in the corner of the screen, above a full-screen game too (main.js, overlaynote.js kind 'update'),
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
 *  - loading: found, and the launcher fetches it by itself right now;
 *  - neither: found, but nothing downloads it by itself (automatic updates off, or a build that cannot update itself –
 *    then the shop's release says there is one).
 * `key` is what the settings keep (updateNotified); the same version is told once, whatever its state (`told`).
 */
function updateNotice(state) {
  if (!state) return null;
  if (state.status === 'ready' && state.latest) return { key: `ready:${state.latest}`, version: state.latest, ready: true };
  if ((state.status === 'available' || state.status === 'downloading') && state.latest) return { key: `new:${state.latest}`, version: state.latest, ready: false, ...(state.status === 'downloading' || state.auto ? { loading: true } : {}) };
  if (!state.supported && state.release?.version) return { key: `new:${state.release.version}`, version: state.release.version, ready: false, page: state.release.url ?? null };
  return null;
}

/** The player has heard of this version already – while it was still being fetched, or ready. */
const told = (key, notice) => Boolean(notice) && String(key ?? '').replace(/^(?:ready|new):/, '') === notice.version;

/** The notification's words in the launcher's language ('pl' or 'en'). */
function noticeText(notice, lang = 'pl') {
  const v = notice.version;
  if (lang === 'en') {
    return notice.ready
      ? { title: 'Hammer Launcher – new update', body: `Version ${v} is ready and installs by itself. Click to see what's new.` }
      : notice.loading
        ? { title: 'Hammer Launcher – new update', body: `Version ${v} is out! The launcher is already downloading it. Click to see what's new.` }
        : { title: 'Hammer Launcher – new update', body: `Version ${v} is out. Click to get it.` };
  }
  return notice.ready
    ? { title: 'Hammer Launcher – nowa aktualizacja', body: `Wersja ${v} jest gotowa i zainstaluje się sama. Kliknij, żeby zobaczyć, co nowego.` }
    : notice.loading
      ? { title: 'Hammer Launcher – nowa aktualizacja', body: `Wyszła wersja ${v}! Launcher już ją pobiera. Kliknij, żeby zobaczyć, co nowego.` }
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
    fs.writeFileSync(file, JSON.stringify({ version: notice.version, ready: notice.ready, ...(notice.loading && { loading: true }) }, null, 2));
    return true;
  } catch {
    return false;
  }
}

module.exports = { updateNotice, noticeText, told, writeGameNotice, GAME_FILE };
