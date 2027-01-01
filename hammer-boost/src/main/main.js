'use strict';

/**
 * Hammer Boost – the window. Started with FLAG (elevated.js) it is only the helper with administrator rights: no window, a few jobs, the end.
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, net, powerMonitor, protocol, safeStorage, session: sessions, shell } = require('electron');
const { FLAG, serve } = require('./elevated');
const { createApp, helperTools } = require('./app');

const TOOL = app.isPackaged ? path.join(process.resourcesPath, 'tools', 'PresentMon.exe') : path.join(__dirname, '..', '..', 'resources', 'tools', 'PresentMon.exe');
const ICON = path.join(__dirname, '..', 'renderer', 'assets', 'icon.png');
const PAGES = path.join(__dirname, '..', 'renderer');

if (process.argv.some((a) => a.startsWith(FLAG))) {
  app.disableHardwareAcceleration();
  serve(process.argv, helperTools({ tool: TOOL })).then(() => app.exit(0), (err) => {
    console.error(err.message);
    app.exit(2);
  });
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else start();

/** What the window may open outside: these pages of Windows and https addresses of these places. */
const WINDOWS = { perf: ['SystemPropertiesPerformance.exe'], coreisolation: 'windowsdefender://coreisolation/', graphics: 'ms-settings:display-advancedgraphics', display: 'ms-settings:display', power: 'ms-settings:powersleep', taskmgr: ['Taskmgr.exe'], update: 'ms-settings:windowsupdate' };
const LINKS = /^https:\/\/(www\.|devblogs\.|learn\.)?(zmy\.io|techspot\.com|tomshardware\.com|notebookcheck\.net|digitaltrends\.com|microsoft\.com|hammerclient\.com|checkout\.stripe\.com|nvidia\.com|amd\.com|intel\.com|epicgames\.com|discord\.gg)(\/|$)/;
const GAMES = /^(steam|com\.epicgames\.launcher|battlenet|uplay|origin2|link2ea|roblox):\/\//;

function start() {
  let win = null;
  let tray = null;
  let boost = null;
  let quitting = false;
  protocol.registerSchemesAsPrivileged([{ scheme: 'hb', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
  app.setAppUserModelId('pl.hammershop.boost');
  const background = process.argv.includes('--background');

  const send = (name, data) => win && !win.isDestroyed() && win.webContents.send('hb:event', name, data);
  const show = () => {
    if (!win) return createWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return undefined;
  };

  function createWindow() {
    win = new BrowserWindow({
      width: 1320, height: 840, minWidth: 1040, minHeight: 660, show: false, frame: false, backgroundColor: '#1a0b10', title: 'Hammer Boost', icon: ICON,
      webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    win.removeMenu();
    win.once('ready-to-show', () => win.show());
    for (const e of ['maximize', 'unmaximize']) win.on(e, () => send('window', { max: win.isMaximized() }));
    for (const [e, on] of [['hide', false], ['minimize', false], ['show', true], ['restore', true]]) win.on(e, () => send('seen', on));
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('close', (e) => {
      if (quitting || !boost.settings().tray) return;
      e.preventDefault();
      win.hide();
      if (!boost.settings().trayTold) {
        boost.saveSettings({ trayTold: true });
        tray?.displayBalloon?.({ title: 'Hammer Boost działa dalej', content: 'Pilnuje gier z ikony przy zegarze. Wyłączysz to w Ustawieniach.', icon: nativeImage.createFromPath(ICON) });
      }
    });
    win.on('session-end', () => boost.end()); // (Windows is switched off: the player's plan goes back if there is still time)
    win.on('closed', () => {
      win = null;
      boost.stopWatch();
      if (!quitting) app.quit();
    });
    win.loadURL('hb://app/index.html');
  }

  const open = async (what, isDir) => {
    if (isDir) return shell.openPath(what);
    if (GAMES.test(what) || LINKS.test(what)) return shell.openExternal(what);
    throw new Error('Tego adresu nie otworzymy.');
  };

  app.on('second-instance', show);
  app.on('before-quit', () => (quitting = true));
  app.on('window-all-closed', () => app.quit());
  let ended = false;
  app.on('will-quit', (e) => {
    if (ended || !boost) return;
    e.preventDefault();
    ended = true;
    Promise.race([boost.end(), new Promise((r) => setTimeout(r, 4000))]).finally(() => app.exit(0)); // (the player's own power plan goes back; a second quit() after a held one does nothing)
  });

  app.whenReady().then(() => {
    sessions.defaultSession.setPermissionRequestHandler((_w, _p, answer) => answer(false));
    boost = createApp({
      dir: path.join(app.getPath('userData'), 'boost'),
      emit: (name, data) => {
        send(name, data);
        if (name === 'session') tray?.setToolTip(data ? `Hammer Boost – ${data.name}` : 'Hammer Boost');
      },
      exe: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()], tool: TOOL, open,
      battery: async () => powerMonitor.isOnBatteryPower(),
      startExe: (exe, args) => spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore' }).on('error', () => shell.openPath(exe)).unref(),
      pickExe: async () => (await dialog.showOpenDialog(win, { title: 'Wskaż plik gry', filters: [{ name: 'Program gry', extensions: ['exe'] }], properties: ['openFile'] })).filePaths?.[0] ?? null,
      iconOf: async (exe) => (await app.getFileIcon(exe, { size: 'large' })).toDataURL(),
      // what the website said about the access is sealed by Windows for this user (DPAPI)
      seal: safeStorage.isEncryptionAvailable() ? { seal: (text) => safeStorage.encryptString(text), open: (data) => safeStorage.decryptString(data) } : undefined,
      // (the portable file unpacks itself into a folder that is gone afterwards: Windows has to start the file the player has)
      onSettings: (s) => app.isPackaged && app.setLoginItemSettings({ openAtLogin: s.login, args: ['--background'], ...(process.env.PORTABLE_EXECUTABLE_FILE && { path: process.env.PORTABLE_EXECUTABLE_FILE }) }),
    });
    // hb://app/… = the window's own files · hb://art/<game> = the cover of a game that was found, from the player's own disk. Nothing else.
    const fileOf = (f) => net.fetch(pathToFileURL(f).href);
    protocol.handle('hb', (req) => {
      const url = new URL(req.url);
      const name = decodeURIComponent(url.pathname.slice(1));
      if (url.host === 'art') {
        const f = boost.artOf(name);
        return f && fs.existsSync(f) ? fileOf(f) : new Response('', { status: 404 });
      }
      const f = path.normalize(path.join(PAGES, name));
      return url.host === 'app' && f.startsWith(PAGES + path.sep) && fs.existsSync(f) ? fileOf(f) : new Response('', { status: 404 });
    });
    ipcMain.handle('hb:call', async (e, name, input) => {
      if (e.senderFrame !== win?.webContents.mainFrame) return { error: 'Nie stąd.' };
      try {
        if (name === 'window') {
          if (input === 'min') win.minimize();
          if (input === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
          if (input === 'close') win.close();
          return { ok: null };
        }
        if (name === 'open') {
          const w = Object.hasOwn(WINDOWS, input) ? WINDOWS[input] : null;
          if (Array.isArray(w)) await shell.openPath(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', w[0])); // (the Task Manager asks for more rights itself)
          else if (w) await shell.openExternal(w);
          else await open(String(input));
          return { ok: null };
        }
        if (!Object.hasOwn(boost.api, name)) return { error: 'Nieznane polecenie.' };
        return { ok: (await boost.api[name](input ?? {})) ?? null };
      } catch (err) {
        return { error: err?.message || 'Coś poszło nie tak.' };
      }
    });
    if (process.platform === 'win32') {
      tray = new Tray(path.join(PAGES, 'assets', 'tray.ico'));
      tray.setToolTip('Hammer Boost');
      tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Otwórz Hammer Boost', click: show }, { type: 'separator' }, { label: 'Zakończ', click: () => ((quitting = true), app.quit()) }]));
      tray.on('click', show);
    }
    boost.begin();
    powerMonitor.on('on-battery', () => boost.cable(true).catch(() => null));
    powerMonitor.on('on-ac', () => boost.cable(false).catch(() => null));
    if (background && boost.settings().tray && tray) {
      setTimeout(() => boost.api.look().catch(() => null), 20_000); // (without the window nobody else looks at the computer and its games)
    } else createWindow();
  });
}
