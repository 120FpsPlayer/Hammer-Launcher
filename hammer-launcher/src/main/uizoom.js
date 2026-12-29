'use strict';

/**
 * How much bigger the launcher draws itself in a big window: on a 1440p or 4K screen without Windows' own scaling a
 * maximised window has 2560×1400 points and everything in it would sit tiny in the corners. The interface is drawn for
 * windows up to about 1680×940; above that it grows with the window (at most twice), so a big screen shows the same
 * picture, only bigger. The usual window (1240×780, 1366×768…) stays at 1.
 *
 * A laptop with Windows' scaling at 125 – 150 % is the other way round: its 1920×1080 screen leaves the window 1280×690
 * points, and everything in it stands large and cramped. There the interface steps back until the window holds what a
 * 1440×800 one does – only as far as the letters stay at least as big as on a screen without scaling.
 */
const REF = { width: 1680, height: 940 };
const MAX = 2;
const ROOMY = { width: 1440, height: 800 }; // what a window on a scaled screen should hold
const MIN = 0.8;

/** The zoom factor for a window's content of width × height points on a screen scaled by `scale` (1.5 = 150 %): 0.8 … 2, in steps of 0.05. */
function uiZoom(width, height, scale = 1) {
  const [w, h] = [Number(width), Number(height)];
  const k = Math.min(w / REF.width, h / REF.height);
  if (!Number.isFinite(k) || k <= 0) return 1;
  if (k > 1) return Math.min(MAX, Math.floor(k * 20 + 1e-6) / 20);
  if (!(scale > 1)) return 1;
  const least = Math.max(MIN, 1.1 / scale);
  const small = Math.max(least, Math.min(1, w / ROOMY.width, h / ROOMY.height));
  return Math.min(1, Math.floor(small * 20 + 1e-6) / 20);
}

const START = { width: 1360, height: 820 };
const LEAST = { width: 1040, height: 660 }; // what the pages need at least

/**
 * The smallest the window may be made on a screen with this room: LEAST – or the whole of a screen that has less (a 1366×768
 * laptop scaled to 125 % leaves 566 points of height; there the interface steps back, see uiZoom). A bigger minimum would push
 * GRAJ under the taskbar.
 */
function leastSize(workArea) {
  const fit = (side) => {
    const room = Math.floor(Number(workArea?.[side]));
    return room > 0 ? Math.min(LEAST[side], room) : LEAST[side];
  };
  return { width: fit('width'), height: fit('height') };
}

/**
 * The size the window opens in: roomy where the screen has the place, and always whole on a small one – GRAJ stands in
 * the dock at the foot of the window, so nothing of it may hang below a 1366×768 laptop's screen.
 */
function startSize(workArea) {
  const least = leastSize(workArea);
  const fit = (side) => {
    const room = Number(workArea?.[side]);
    return Number.isFinite(room) && room > 0 ? Math.max(least[side], Math.min(START[side], Math.floor(room) - 24)) : START[side];
  };
  return { width: fit('width'), height: fit('height') };
}

/** Keeps a window's zoom right while it is resized, maximised or moved to another screen (scaleOf(win): how far Windows scales that one). → fit(), for the first time. */
function keepZoom(win, scaleOf = () => 1) {
  const fit = () => {
    if (win.isDestroyed?.() || win.isMinimized?.()) return;
    const [width, height] = win.getContentSize();
    const k = uiZoom(width, height, Number(scaleOf(win)) || 1);
    if (Math.abs((win.webContents.getZoomFactor?.() ?? 1) - k) > 0.005) win.webContents.setZoomFactor(k);
  };
  for (const event of ['resize', 'maximize', 'unmaximize', 'restore', 'show', 'moved']) win.on(event, fit);
  win.webContents.on('did-finish-load', fit); // (a page starts at 1 again)
  return fit;
}

module.exports = { uiZoom, keepZoom, startSize, leastSize, REF, MAX, MIN, ROOMY, START, LEAST };
