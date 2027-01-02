'use strict';

/**
 * „Powiadomienie nad grą”: the launcher's own small note in the corner of the screen, above every other window – also
 * above a game in full screen (borderless, or the full screen Windows composes itself, as CS2, Valorant or Minecraft
 * use), where Windows keeps its own notifications quiet („Nie przeszkadzać” while a game plays). Used for „Znajomy
 * wszedł do gry” when the launcher's window is not in front.
 *
 * It never takes anything away from the game: the window cannot be focused and is shown without being activated, so
 * the game keeps the keyboard and the mouse; it goes by itself after a few seconds. A click on it runs the note's
 * action (Znajomi). One note at a time – a new one replaces the one on the screen. The page (src/renderer/note.html)
 * gets the texts in its address and shows them as plain text; it plays a short chime unless the launcher is muted.
 *
 * kind 'gift': a present from the team (giftnotice.js) – golden, with a gift in place of the hammer, a line taller and on the
 * screen a little longer. kind 'update': a new version of the launcher (updatenotice.js) – an arrow in the place of the green dot.
 * kind 'wish': something on the player's „Lista życzeń” costs less (wishwatch.js) – a heart there. kind 'live': the player goes live
 * (onair.js) – the dot is red.
 *
 * createOverlayNotes({ BrowserWindow, screen, page, platform }) → { show({ title, body, sound, onClick, kind }) → true | false,
 * close() }. show() is false when no note could be made – the caller then uses the system notification instead.
 */

const { pathToFileURL } = require('node:url');

const WIDTH = 392;
const HEIGHT = 108;
const MARGIN = 18;
const SHOW_MS = 7000;
const KINDS = { gift: { ms: 10_000, height: 126 }, update: { ms: 10_000, height: 126 }, wish: { ms: 9000, height: 126 }, live: { ms: 12_000, height: 126 } }; // the kinds with a look of their own: how long they stay, how tall (three lines of words)
const MAX_TEXT = 160;

/** The place of the note: the bottom right corner of the screen's work area (above the taskbar), MARGIN from the edges. */
function notePlace(area, { width = WIDTH, height = HEIGHT, margin = MARGIN } = {}) {
  const a = area && Number.isFinite(area.width) && Number.isFinite(area.height) ? area : { x: 0, y: 0, width: 1280, height: 720 };
  return {
    x: Math.round((a.x || 0) + a.width - width - margin),
    y: Math.round((a.y || 0) + a.height - height - margin),
    width,
    height,
  };
}

const clip = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

/** The address of the page with the note's texts in it (a file: URL – never anything from the network). */
function noteUrl(page, { title, body, sound = true, ms = SHOW_MS, kind = null }) {
  const url = pathToFileURL(page);
  url.searchParams.set('title', clip(title));
  url.searchParams.set('body', clip(body));
  url.searchParams.set('sound', sound ? '1' : '0');
  url.searchParams.set('ms', String(ms));
  if (Object.hasOwn(KINDS, kind ?? '')) url.searchParams.set('kind', kind);
  return url.toString();
}

function createOverlayNotes({ BrowserWindow, screen, page, platform = process.platform, showMs = SHOW_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let current = null; // { win, timer }

  function close() {
    const note = current;
    current = null;
    if (!note) return;
    clearTimer(note.timer);
    try {
      if (!note.win.isDestroyed()) note.win.destroy();
    } catch {
      // already gone
    }
  }

  function show({ title, body, sound = true, onClick = null, kind = null } = {}) {
    const own = Object.hasOwn(KINDS, kind ?? '') ? KINDS[kind] : null;
    const ms = own ? Math.max(showMs, own.ms) : showMs;
    if (!BrowserWindow || !page || !clip(title)) return false;
    close();
    let win;
    try {
      // the screen the player looks at: where the mouse is (a game on the second monitor gets the note there)
      const display = screen?.getDisplayNearestPoint?.(screen.getCursorScreenPoint()) ?? screen?.getPrimaryDisplay?.();
      const place = notePlace(display?.workArea, { height: own?.height ?? HEIGHT });
      win = new BrowserWindow({
        ...place,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        focusable: false, // the game keeps the keyboard and the mouse
        alwaysOnTop: true,
        ...(platform === 'linux' ? { type: 'notification' } : platform === 'win32' ? { type: 'toolbar' } : {}),
        // (a session of its own: Chromium keeps one zoom for all pages of an address, and this file would take the big window's – uizoom.js)
        webPreferences: { partition: 'launcher-note', contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
      });
    } catch {
      return false;
    }
    const note = { win, timer: null };
    current = note;
    try {
      // above full screen windows too ('screen-saver' is the highest level Electron has)
      win.setAlwaysOnTop(true, 'screen-saver');
      if (platform === 'darwin') win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
      // a click: the page marks it in its address (#open) – nothing else may navigate the note
      win.webContents.on('did-navigate-in-page', (_e, url) => {
        if (!String(url).endsWith('#open')) return;
        if (current === note) close();
        try {
          onClick?.();
        } catch {
          // the action failed – the note is gone all the same
        }
      });
      win.webContents.on('will-navigate', (e) => e.preventDefault());
      win.webContents.setWindowOpenHandler?.(() => ({ action: 'deny' }));
      win.once('ready-to-show', () => {
        if (current === note && !win.isDestroyed()) win.showInactive();
      });
      win.on('closed', () => {
        if (current === note) {
          clearTimer(note.timer);
          current = null;
        }
      });
      note.timer = setTimer(() => {
        if (current === note) close();
      }, ms + 600); // (the page fades out by itself just before)
      win.loadURL(noteUrl(page, { title, body, sound, ms, kind })).catch(() => {
        if (current === note) close();
      });
    } catch {
      if (current === note) close();
      return false;
    }
    return true;
  }

  return { show, close, isShowing: () => Boolean(current) };
}

module.exports = { createOverlayNotes, notePlace, noteUrl, KINDS, WIDTH, HEIGHT, MARGIN, SHOW_MS, MAX_TEXT };
