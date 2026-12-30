'use strict';

/**
 * The Electron side of „Klipy z gry” (clips.js decides, renderer/js/recorder.js records): one hidden window, made only while something is to be
 * recorded and gone right after – with the switch off there is nothing.
 *
 * createRecorder({ BrowserWindow, ipcMain, desktopCapturer, page, preload }) → { windows(), start(options), size(inner), save(order), stop(), on(fn) }
 */
function createRecorder({ BrowserWindow, ipcMain, desktopCapturer, page, preload, idleMs = 3000 }) {
  let win = null;
  let ready = null; // resolves when the page listens
  let listener = () => {};
  let closing = null;

  const mine = (event) => win && !win.isDestroyed() && event.sender === win.webContents;
  let opened = () => {};
  ipcMain.on('clips:ready', (event) => mine(event) && opened());
  for (const what of ['state', 'file']) ipcMain.on(`clips:${what}`, (event, payload) => mine(event) && listener(what, Object(payload)));

  function open() {
    if (win && !win.isDestroyed()) return ready;
    ready = new Promise((ok) => (opened = ok));
    win = new BrowserWindow({
      show: false,
      width: 320,
      height: 200,
      skipTaskbar: true,
      focusable: false,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false },
    });
    const made = win;
    // this page and nothing else: no other address, no new window; of all permissions only the picture it was made for
    made.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    made.webContents.on('will-navigate', (e) => e.preventDefault());
    made.webContents.on('render-process-gone', () => {
      if (win === made) win = null;
      listener('state', { on: false, error: 'okno nagrywania się zamknęło' });
      if (!made.isDestroyed()) made.destroy();
    });
    made.on('closed', () => win === made && (win = null));
    made.loadFile(page);
    return ready;
  }
  const send = (order, payload) => win && !win.isDestroyed() && win.webContents.send(`clips:${order}`, payload);

  return {
    async windows() {
      const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
      return list.map(({ id, name }) => ({ id, name }));
    },
    async start(options) {
      clearTimeout(closing);
      closing = null;
      await open();
      send('start', options);
    },
    size: (inner) => send('size', inner),
    save: (order) => send('save', order),
    stop() {
      send('stop', {});
      // the window stays a moment (a switch turned back on, a resized game), then it is gone with everything it kept
      clearTimeout(closing);
      closing = setTimeout(() => {
        if (win && !win.isDestroyed()) win.destroy();
        win = null;
      }, idleMs);
      closing.unref?.();
    },
    on: (fn) => (listener = fn),
  };
}

module.exports = { createRecorder };
