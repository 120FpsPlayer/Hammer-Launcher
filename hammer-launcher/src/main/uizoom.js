'use strict';

/**
 * How much bigger the launcher draws itself in a big window: on a 1440p or 4K screen without Windows' own scaling a
 * maximised window has 2560×1400 points and everything in it would sit tiny in the corners. The interface is drawn for
 * windows up to about 1680×940; above that it grows with the window (at most twice), so a big screen shows the same
 * picture, only bigger. The usual window (1240×780, 1366×768…) stays at 1.
 */
const REF = { width: 1680, height: 940 };
const MAX = 2;

/** The zoom factor for a window's content of width × height points: 1 … 2, in steps of 0.05. */
function uiZoom(width, height) {
  const k = Math.min(Number(width) / REF.width, Number(height) / REF.height);
  if (!Number.isFinite(k) || k <= 1) return 1;
  return Math.min(MAX, Math.floor(k * 20 + 1e-6) / 20);
}

/** Keeps a window's zoom right while it is resized, maximised or moved to another screen. → fit(), for the first time. */
function keepZoom(win) {
  const fit = () => {
    if (win.isDestroyed?.() || win.isMinimized?.()) return;
    const [width, height] = win.getContentSize();
    const k = uiZoom(width, height);
    if (Math.abs((win.webContents.getZoomFactor?.() ?? 1) - k) > 0.005) win.webContents.setZoomFactor(k);
  };
  for (const event of ['resize', 'maximize', 'unmaximize', 'restore', 'show']) win.on(event, fit);
  win.webContents.on('did-finish-load', fit); // (a page starts at 1 again)
  return fit;
}

module.exports = { uiZoom, keepZoom, REF, MAX };
