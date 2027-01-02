'use strict';

/**
 * Hammer Launcher – Electron main process: the window, the bridge to the interface (IPC) and the Electron
 * pieces of the services (login window, keychain, dialogs, opening links and folders).
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { app, BrowserWindow, ipcMain, shell, safeStorage, dialog, Menu, Tray, nativeImage, utilityProcess, clipboard, ClipboardItem, Notification, screen, powerMonitor, powerSaveBlocker, desktopCapturer } = require('electron');
const { loadConfig } = require('./config');
const { defaultRoot } = require('./paths');
const { findDownloadKey } = require('./referral');
const { medalRunning } = require('./medal');
const { onAir } = require('./onair');
const { createMediaSource } = require('./mediasource');
const { squarePicture } = require('./nowplaying');
const { createAccounts, createCrypt } = require('./accounts');
const { createServices } = require('./services');
const { createPresence } = require('./discordrpc');
const { safeName } = require('./net');
const { fromDataUrl } = require('./skins');
const { useSystemProxy } = require('./proxy');
const { officialMinecraftDir } = require('./official');
const { inviteFromArgs } = require('./invite');
const { loginItemChange } = require('./autostart');
const { tr, bootInfo, resolveLanguage } = require('./i18n');
const { updateSupport, updatesBase } = require('./selfupdate');
const { noticeText } = require('./updatenotice');
const { shortcutFromArgs, shortcutArgs, joinArgs, launchTarget, shortcutName, jumpList } = require('./shortcuts');
const { friendsStarted, friendNote } = require('./friendnotice');
const { keepZoom, startSize, leastSize } = require('./uizoom');
const { staysHidden } = require('./windowlife');
const { roots: importRoots } = require('./otherclients');
const { createOverlayNotes } = require('./overlaynote');
const { createRecorder } = require('./recorder');
const { registerClipEdit } = require('./clipedit');
const { registerModScan } = require('./modscan');
const { plan: planGifts } = require('./giftnotice');
const { words: wishWords } = require('./wishwatch');
const { freeName } = require('./fsutil');

useSystemProxy(); // networks that require a proxy (HTTPS_PROXY) – without it the launcher would look offline there

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const config = loadConfig();
  let win = null;
  let services = null;
  let presence = null;
  let gpu = null;
  let gpuKnown = Promise.resolve();
  const ASKS_GPU = /^(system|optimizer|shaders|benchmark|social:r(anking|eport)|game:launch)/; // (the channels whose answer depends on it)
  let tray = null;
  // The app icon (the voxel hammer on a dark tile). Windows gets the .ico: its 16/24/32 px sizes are hand-drawn pixel art,
  // so the taskbar and Alt+Tab stay sharp instead of a blurred 256 px picture.
  const ASSETS = path.join(__dirname, '..', 'renderer', 'assets');
  const ICON = path.join(ASSETS, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  // „Motyw sezonowy” (Święta): the hammer in a Santa hat on the window and the taskbar while the shop has the season on and
  // the player kept „Motyw świąteczny”. The tray keeps the plain hammer (there is no room for a hat at 16 px), and so does
  // the shortcut on the desktop (Windows takes that one from the .exe).
  const ICON_XMAS = path.join(ASSETS, process.platform === 'win32' ? 'icon-christmas.ico' : 'icon-christmas.png');
  let festive = false;
  const appIcon = () => (festive && fs.existsSync(ICON_XMAS) ? ICON_XMAS : ICON);
  const setFestive = (on) => {
    if (Boolean(on) === festive) return;
    festive = Boolean(on);
    try {
      if (win && !win.isDestroyed()) win.setIcon(nativeImage.createFromPath(appIcon()));
    } catch {
      /* the plain icon stays */
    }
  };
  // The tray: the hammer alone, pixel art. tray.ico on Windows; elsewhere tray.png + tray@1.5x/@2x.png (Electron picks by scale).
  const TRAY_ICON = path.join(ASSETS, process.platform === 'win32' ? 'tray.ico' : 'tray.png');
  // „BETA” next to the name (launcher.config.json → channel); the product itself keeps its name.
  const beta = String(config.channel ?? '').trim().toLowerCase() === 'beta';
  const windowTitle = beta ? `${config.name} (beta)` : config.name;

  /* ── language: Polish, or English from the dictionary (Ustawienia → Język; "auto" follows the system) ── */
  const language = () => resolveLanguage(services?.settings.get().language, app.getLocale());
  /** A native text of the launcher (tray, file dialogs, login window) in the current language. */
  const T = (text) => tr(text, language());
  const filtersIn = (filters) => filters?.map((f) => ({ ...f, name: T(f.name) }));

  /* ── the background: the tray, starting with Windows, the window that comes and goes ── */
  // Windows only: there the tray is always available. The launcher then lives on after its window is closed and
  // installs its own updates while nobody plays (see quietInstall below).
  const TRAY_OS = process.platform === 'win32';
  // Starting with the system: only the installed build – the portable exe unpacks itself into a temporary folder.
  const loginItems = () => TRAY_OS && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
  /** „Mój serwer” (host.js) runs: friends may be on it. */
  const serverRunning = () => Boolean(services?.host.active());
  /** The close button leaves the launcher in the tray (Ustawienia → „Zamknięcie okna zostawia launcher w tle”) – and always while „Mój serwer” runs. */
  const residentTray = () => TRAY_OS && (services?.settings.get().closeToTray !== false || serverRunning());
  const gameRunning = () => Boolean(services?.games.running.size);
  let gameHidden = false; // the window steps aside while the game runs (Ustawienia → „Po uruchomieniu gry”)
  let quitting = false;
  let quitWaited = false; // quitting has waited for a world backup once – the app.quit() after it (or a second „Zamknij launcher”) goes through
  let sessionEnding = false; // Windows is shutting down or logging off: nothing may hold the launcher back then

  let balloonAction = null; // what a click on the note shown last in the corner does besides opening the window
  /** A note in the corner of the screen (Windows: the tray's balloon). `action` runs after the window opened on a click. */
  function balloon({ title, content }, action = null) {
    tray.displayBalloon({ title, content, iconType: 'info' });
    balloonAction = action;
  }

  let ready = false; // the services and the window's channels are up (the end of app.whenReady below)
  let windowWanted = false; // someone asked for the window before that – it opens as soon as the launcher is ready

  let parked = false; // the player closed the window and it is only hidden (windowlife.js): for everything here it is closed
  const hasWindow = () => Boolean(win && !win.isDestroyed() && !parked);

  /** Brings the launcher in front – it opens a new window when the old one was closed to the tray. */
  function showWindow() {
    // Still starting (a second click on the icon, or a hammer:// link, within the first second): a window opened
    // now would have nothing to talk to. The start itself opens it.
    if (!ready) {
      windowWanted = true;
      return;
    }
    if (!win || win.isDestroyed()) {
      createWindow();
      return;
    }
    parked = false;
    services?.here.beat();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  /** The tray icon: while the launcher lives in the background, and while the game runs with the window hidden. */
  function syncTray() {
    const wanted = !quitting && (residentTray() || (gameHidden && gameRunning()));
    if (!wanted) {
      tray?.destroy();
      tray = null;
      return;
    }
    if (!tray) {
      tray = new Tray(nativeImage.createFromPath(TRAY_ICON));
      tray.on('click', showWindow);
      tray.on('balloon-click', showWindow); // a note in the corner (a new update, a world open to friends) opens the launcher
      // A friend's note also opens Znajomi. Every other note shown after it clears that (balloonAction belongs to the
      // note shown last).
      tray.on('balloon-click', () => {
        const action = balloonAction;
        balloonAction = null;
        action?.();
      });
      const display = tray.displayBalloon.bind(tray);
      tray.displayBalloon = (options) => {
        balloonAction = null;
        display(options);
      };
    }
    tray.setToolTip(gameRunning() ? `${config.name} – ${T('gra działa')}` : config.name);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: T('Pokaż launcher'), click: showWindow },
        // „Mój serwer”: its address for friends and the way to stop it, without the window
        ...(serverRunning() && services.host.tunnel.view().phase === 'online' ? [{ label: T('Kopiuj adres serwera'), click: () => clipboard.writeText(services.host.tunnel.view().address ?? '') }] : []),
        ...(serverRunning() ? [{ label: T('Zatrzymaj serwer'), click: () => services.host.stop(services.host.active()?.id).catch(() => null) }] : []),
        ...(gameRunning() ? [{ label: T('Zatrzymaj grę'), click: () => [...(services?.games.running.keys() ?? [])].forEach((id) => services.games.stop(id)) }] : []),
        // „Graj ze znajomymi”: while a world is open through e4mc its invitation is one click away, without the window.
        ...(lanNow() ? [{ label: T('Kopiuj link zaproszenia'), click: () => clipboard.writeText(lanNow()?.link ?? lanNow()?.domain ?? '') }, { label: T('Kopiuj adres świata'), click: () => clipboard.writeText(lanNow()?.domain ?? '') }] : []),
        { type: 'separator' },
        { label: T('Zamknij launcher'), click: () => app.quit() },
      ]),
    );
  }

  const lanNow = () => services?.lan.current() ?? null;
  /**
   * A world was opened to friends (or closed again) – lan.js. The tray menu follows; and since the game is in front
   * then, a short note says the address is there (the tray has the link, the window the whole card).
   */
  function lanChanged(state) {
    syncTray();
    if (!state?.domain || (win && !win.isDestroyed() && win.isFocused())) return;
    const content = T(`Twój świat jest otwarty dla znajomych: ${state.domain}`);
    try {
      if (tray && process.platform === 'win32') tray.displayBalloon({ title: config.name, content, iconType: 'info' });
      else if (Notification.isSupported()) new Notification({ title: config.name, body: content, icon: appIcon(), silent: true }).show();
    } catch {
      // no note on this system – the tray menu and the window still have the address
    }
  }

  /**
   * „Jest nowa aktualizacja” – a note in the corner of the screen, once per version (services.js and updatenotice.js
   * decide when). A click opens the launcher, where the update waits; the game that runs hears it in its chat.
   */
  function updateNotify(notice) {
    const { title, body } = noticeText(notice, language() === 'en' ? 'en' : 'pl');
    // the launcher's own note first: Windows keeps its notifications quiet while a game runs in full screen
    if (overlayNotes.show({ title, body, kind: 'update', sound: services?.settings.get().soundMuted !== true, onClick: showWindow })) return;
    try {
      if (tray && process.platform === 'win32') tray.displayBalloon({ title, content: body, iconType: 'info' });
      else if (Notification.isSupported()) {
        const note = new Notification({ title, body, icon: appIcon() });
        note.on('click', showWindow);
        note.show();
      }
    } catch {
      // no note on this system – the window still shows the update
    }
  }

  /* ── „Znajomy wszedł do gry” (friendnotice.js): a note when a friend starts playing ── */
  // The launcher's own note above the game (overlaynote.js): Windows keeps its notifications quiet while a game runs in
  // full screen („Nie przeszkadzać”), so a friend who starts playing while you are in CS would go unnoticed.
  const overlayNotes = createOverlayNotes({ BrowserWindow, screen, page: path.join(__dirname, '..', 'renderer', 'note.html') });
  let friendsBefore = null; // the friends list before this one – null: none yet since start, or another account's
  let friendsOf = null; // whose list that was
  let friendsNoted = new Map(); // friend → when the last note about them was shown
  function friendWatch(payload) {
    const list = Array.isArray(payload?.list?.friends) ? payload.list.friends : null;
    if (!list) return;
    const me = payload.list.me?.mc ?? null;
    const prev = me === friendsOf ? friendsBefore : null;
    friendsOf = me;
    friendsBefore = list;
    const { started, noted } = friendsStarted(prev, list, friendsNoted);
    friendsNoted = noted;
    if (!started.length || services?.settings.get().friendNotify === false) return;
    const note = friendNote(started);
    // The player is looking at the launcher: the window shows it itself, with „Dołącz”.
    if (win && !win.isDestroyed() && win.isFocused()) return void send('friends:started', note);
    const title = T(note.title);
    const body = T(note.body);
    const open = () => openFriends(note.join);
    // above everything – also above a game in full screen; the system notification only when that note cannot be made
    if (overlayNotes.show({ title, body, sound: services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
      else if (Notification.isSupported()) {
        const shown = new Notification({ title, body, icon: appIcon(), silent: true });
        shown.on('click', () => {
          showWindow();
          open();
        });
        shown.show();
      }
    } catch {
      // no note on this system – Znajomi still shows who plays
    }
  }

  /* ── Czat (chat.js): a new message ── */
  let chatOpen = null; // the conversation the window shows
  let chatChimed = 0; // when a note last made a sound – a talk is not a row of bells
  /** In front of the launcher a toast (the window's own); behind it the note above everything – unless the game shows it. */
  function chatNote(note) {
    if (!note?.room || services?.settings.get().chatNotify === false) return;
    if (win && !win.isDestroyed() && win.isFocused()) {
      if (chatOpen !== note.room) send('chat:toast', note);
      return;
    }
    if (services?.chat.inGame()) return; // Hammer Client shows it in the game, where one can also answer
    const title = note.group ? `${note.from} · ${note.group}` : note.from;
    const preview = services?.settings.get().chatPreview !== false;
    const body = note.join ? T('Zaprasza Cię do gry – kliknij, żeby zobaczyć.') : preview && note.text ? note.text : T('Napisał(a) do Ciebie wiadomość.');
    const open = () => openChat(note.room);
    const chime = Date.now() - chatChimed > 8000;
    if (chime) chatChimed = Date.now();
    if (overlayNotes.show({ title, body, sound: chime && services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
    } catch {
      // no note on this system – the badge in the menu still counts it
    }
  }
  function openChat(room) {
    showWindow();
    if (windowReady && win && !win.isDestroyed()) send('chat:open', { room });
    else pendingChat = room;
  }

  /* ── „Masz prezent!” (giftnotice.js): the team gave this account something and wants it told at once – while the
     launcher sits in the background or a game runs. One note for a present, ever; a click brings the launcher up. ── */
  let pendingGifts = null; // { page } – the note was clicked before the window was there
  function giftNotify(list) {
    const { noted, seen, note } = planGifts(list, { on: services?.settings.get().giftNotify !== false, focused: Boolean(win && !win.isDestroyed() && win.isFocused()), t: T });
    for (const id of noted) services?.codes.presentNoted(id);
    for (const id of seen) services?.codes.presentSeen(id);
    if (!note) return;
    const { title, body, page } = note;
    const open = () => openGifts(page);
    if (overlayNotes.show({ title, body, kind: 'gift', sound: services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
    } catch {
      // no note on this system – the window still shows the present
    }
  }
  /* ── „Taniej z Twojej listy życzeń” (wishwatch.js): not while the launcher is in front – the heart in the Sklep says it there. ── */
  function wishNotify({ things, key }) {
    if (win && !win.isDestroyed() && win.isFocused()) return;
    const { title, body } = wishWords(things, T);
    const open = () => openGifts('catalog', key);
    if (overlayNotes.show({ title, body, kind: 'wish', sound: services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
    } catch {
      // no note on this system – the Sklep shows it
    }
  }
  function openGifts(page, thing = null) {
    showWindow();
    if (windowReady && win && !win.isDestroyed()) send('gifts:open', { page, thing });
    else pendingGifts = { page, thing };
  }

  /* ── „Gra działa na słabszej karcie” (gamegpu.js): the game draws on the card built into the processor although the
     computer has a fast one – the usual reason for 20–30 FPS on a laptop. A note above the game, once per instance
     while the launcher runs; a click opens Optymalizacja, where the steps are. ── */
  const gpuNoted = new Set();
  let pendingGpu = null; // { instanceId } – the note was clicked before the window was there
  function gpuNote(payload) {
    if (!payload?.wrong || !payload.instanceId || gpuNoted.has(payload.instanceId)) return;
    gpuNoted.add(payload.instanceId);
    if (win && !win.isDestroyed() && win.isFocused()) return; // the window says it itself (game:gpu)
    const title = T('Gra działa na słabszej karcie graficznej');
    const body = T('Minecraft nie korzysta z szybszej karty Twojego komputera – stąd mało FPS. Kliknij, a pokażę, jak to naprawić.');
    const open = () => openGpuHelp(payload.instanceId);
    if (overlayNotes.show({ title, body, sound: services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
    } catch {
      // no note on this system – Optymalizacja still shows it
    }
  }
  function openGpuHelp(instanceId) {
    showWindow();
    if (windowReady && win && !win.isDestroyed()) send('gpu:help', { instanceId });
    else pendingGpu = { instanceId };
  }

  /* ── going live (onair.js): the launcher's window waits in the tray while a game runs, so what it says there is said above everything too.
     Without the chime: it would be heard on the live. ── */
  function liveNote({ hides } = {}) {
    if (win && !win.isDestroyed() && win.isFocused()) return; // the window says it itself
    const title = hides ? T('Gra zasłoni czat z live’a') : T('Czat z live’a zostanie nad grą');
    const body = hides
      ? T('Ta instancja nie ma Hammer Client. Zagraj w oknie (F11) albo w instancji z Hammer Client.')
      : T('Pełny ekran gry będzie bez ramki. Nie widać czatu? Odepnij go jeszcze raz („Pop-out”).');
    if (overlayNotes.show({ title, body, kind: 'live', sound: false, onClick: showWindow })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, showWindow);
    } catch {
      // no note on this system
    }
  }

  /* ── „Mój serwer” (host.js) ── */
  let awake = null; // the computer does not go to sleep while friends can be on the server
  let hostSeen = false;
  function hostChanged() {
    const on = serverRunning();
    if (on && awake == null) awake = powerSaveBlocker.start('prevent-app-suspension');
    else if (!on && awake != null) {
      powerSaveBlocker.stop(awake);
      awake = null;
    }
    syncTray();
    // The server has just stopped and the launcher has neither a window nor the tray: nothing would ever close it.
    if (hostSeen && !on && !quitting && !hasWindow() && !residentTray() && !gameRunning()) app.quit();
    // A window that was only hidden for the server closes for real („window-all-closed” goes on from there).
    else if (!on && parked && win && !win.isDestroyed()) win.destroy();
    hostSeen = on;
  }
  /** Somebody who is not on the white list tried to come in: a note above the game, a click opens the server's page. */
  function hostKnock({ name } = {}) {
    if (!name || (win && !win.isDestroyed() && win.isFocused())) return; // the page shows it itself
    const title = T('Ktoś chce wejść na Twój serwer');
    const body = `${name} – ${T('kliknij, żeby go wpuścić.')}`;
    const open = () => {
      showWindow();
      if (windowReady && win && !win.isDestroyed()) send('host:open', {});
    };
    if (overlayNotes.show({ title, body, sound: services?.settings.get().soundMuted !== true, onClick: open })) return;
    try {
      if (tray && process.platform === 'win32') balloon({ title, content: body }, open);
    } catch {
      // no note on this system – the server's page still shows who knocks
    }
  }

  /* ── things the window does once it is up: a shortcut's game, Znajomi from a friend's note ── */
  let windowReady = false; // the window has asked for what waits (launch:pending) and takes the rest as events
  let pendingShortcut = shortcutFromArgs(process.argv); // „Skrót na pulpicie” / the Jump List: the game to start
  let pendingChat = null; // the conversation of a note that was clicked before the window was there
  let pendingFriends = null; // { join } – a friend's note was clicked before the window was there
  /** A click on a friend's note: Znajomi, and the question about joining when the friend plays somewhere one can join. */
  function openFriends(join) {
    showWindow();
    if (windowReady && win && !win.isDestroyed()) send('friends:open', { join: join ?? null });
    else pendingFriends = { join: join ?? null };
  }
  /** A shortcut or the Jump List started the launcher (or reached the one open): its game starts in the window. */
  function openShortcut(target) {
    showWindow();
    if (windowReady && win && !win.isDestroyed()) send('shortcut:play', target);
    else pendingShortcut = target;
  }

  /* ── Skróty (shortcuts.js): the desktop shortcut and the Jump List of the taskbar icon (Windows) ── */
  /** What a shortcut starts – the installed exe, the portable file the player keeps, or Electron in development. */
  const shortcutTarget = () => launchTarget({ execPath: process.execPath, defaultApp: Boolean(process.defaultApp), appPath: process.argv[1] ? path.resolve(process.argv[1]) : null, portable: process.env.PORTABLE_EXECUTABLE_FILE || null });
  let jumpTimer = null;
  /** The Jump List follows the instances, the servers joined and the language – a moment after a change. */
  function refreshJumpList() {
    if (process.platform !== 'win32' || !services) return;
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(() => {
      try {
        const { target, args } = shortcutTarget();
        const lists = new Map(); // instance id → its servers (servers.dat is read once per refresh)
        const serverName = (instance, address) => {
          try {
            if (!lists.has(instance.id)) lists.set(instance.id, services.servers.list(instance.id));
            return lists.get(instance.id).find((x) => String(x.address).toLowerCase() === address)?.name || null;
          } catch {
            return null;
          }
        };
        const categories = jumpList({ instances: services.instances.list(), recentServers: services.settings.get().recentServers, target, baseArgs: args, icon: target, T, serverName });
        const result = app.setJumpList(categories.length ? categories : null);
        // „Pokazuj ostatnio otwierane elementy” switched off in Windows: own categories are refused, tasks are not.
        if (result === 'customCategoryAccessDeniedError') app.setJumpList([{ type: 'tasks', items: categories[0]?.items ?? [] }]);
      } catch {
        // the taskbar menu stays as it was
      }
    }, 1500);
    jumpTimer.unref?.();
  }
  /** „Skrót na pulpicie”: a .lnk on the desktop that starts the launcher and this instance. Returns its file name. */
  function desktopShortcut(instance) {
    if (process.platform !== 'win32') throw new Error('Skróty na pulpicie działają tylko w Windows.');
    const desktop = app.getPath('desktop');
    const name = shortcutName(instance.name, config.name);
    const ours = shortcutArgs(instance.id)[0];
    let file = path.join(desktop, name);
    if (fs.existsSync(file)) {
      let same = false;
      try {
        same = String(shell.readShortcutLink(file).args ?? '').split(' ').includes(ours);
      } catch {
        same = false;
      }
      // the same instance: its old shortcut is replaced; another instance of the same name keeps its own
      if (!same) file = path.join(desktop, freeName(desktop, name.slice(0, -'.lnk'.length), '.lnk'));
    }
    const { target, args } = shortcutTarget();
    const ok = shell.writeShortcutLink(file, fs.existsSync(file) ? 'replace' : 'create', { target, args: joinArgs([...args, ...shortcutArgs(instance.id)]), description: `${T('Uruchom grę')}: ${instance.name} – ${config.name}`.slice(0, 250), icon: target, iconIndex: 0 });
    if (!ok) throw new Error('Nie udało się utworzyć skrótu na pulpicie.');
    return { file: path.basename(file) };
  }

  /** Ustawienia → „Uruchamiaj razem z Windows”: the launcher starts in the tray (--background), with no window. */
  function applyLoginItem({ asked = false } = {}) {
    if (!loginItems() || !services) return;
    try {
      // An entry the player switched off in Task Manager stays off – only the launcher's own switch writes it (autostart.js).
      const item = { path: process.execPath, args: ['--background'] };
      const change = loginItemChange({ want: services.settings.get().startWithSystem !== false, asked, state: asked ? null : app.getLoginItemSettings(item), execPath: process.execPath });
      if (change) app.setLoginItemSettings(change);
    } catch {
      // not allowed on this system – the launcher simply starts when the player opens it
    }
  }

  // A quiet update restarts the launcher; this note says it should come back to the tray, not open its window.
  const hiddenNote = () => path.join(defaultRoot(app.getPath('appData')), '.start-hidden');
  function takeHiddenNote() {
    try {
      const at = Number(fs.readFileSync(hiddenNote(), 'utf8'));
      fs.rmSync(hiddenNote(), { force: true });
      return Number.isFinite(at) && Date.now() - at < 15 * 60 * 1000;
    } catch {
      return false;
    }
  }

  let quietTimer = null;
  /**
   * The update that is here installs on its own – but only while the launcher is in the background: no window
   * open (the player is not using it), no game running, the last session's backups done, automatic updates on.
   * It waits a little first, so a window that is closed and opened again right away is not cut short. The
   * launcher then starts again in the tray, and „Co nowego” waits for the next time the window opens.
   */
  function quietInstall(delay = 45 * 1000) {
    clearTimeout(quietTimer);
    if (!services || quitting) return;
    quietTimer = setTimeout(async () => {
      if (quitting || hasWindow() || gameRunning() || serverRunning()) return;
      if (services.selfUpdate.status().status !== 'ready') return;
      try {
        fs.writeFileSync(hiddenNote(), String(Date.now()));
      } catch {
        // without the note the launcher opens its window after the update – no harm
      }
      const started = await services.selfUpdate.installQuietly().catch(() => false);
      if (!started) fs.rmSync(hiddenNote(), { force: true });
    }, delay);
  }

  const send = (channel, payload) => {
    if (win && !win.isDestroyed()) win.webContents.send('hs:event', { channel, payload });
  };

  /* ── invitations: hammer://join?… ── */
  // A link the launcher was started with (Windows and Linux pass it as an argument) waits here until the window asks.
  let pendingInvite = inviteFromArgs(process.argv);
  let windowAsked = false; // the window has started and takes links as they come

  /**
   * Makes this launcher the program that opens hammer:// links for the current user. (The macOS and Linux
   * packages also declare it – "protocols" in package.json.) The "--" keeps anything in a link from being read
   * as a switch of the program.
   */
  function registerProtocol() {
    try {
      if (process.defaultApp) {
        // Started as "electron ." (development): a link has to start Electron with this app's folder.
        if (process.argv[1]) app.setAsDefaultProtocolClient('hammer', process.execPath, [path.resolve(process.argv[1]), '--']);
      } else if (process.env.PORTABLE_EXECUTABLE_FILE) {
        // The portable build unpacks itself into a temporary folder – a link must start the file the player keeps.
        app.setAsDefaultProtocolClient('hammer', process.env.PORTABLE_EXECUTABLE_FILE, ['--']);
      } else app.setAsDefaultProtocolClient('hammer', process.execPath, ['--']);
    } catch {
      // not allowed on this system – an invitation can still be pasted in the Serwery tab
    }
  }

  /**
   * A clicked link arrives: the window comes to the front and gets the link. Nothing is done with it here –
   * the window checks it through the services and asks the player before anything happens.
   */
  function openInvite(link) {
    showWindow();
    if (!link) return;
    if (windowAsked && win && !win.isDestroyed()) send('invite:link', link);
    else pendingInvite = link;
  }

  /** Only https links (and the configured Discord invite) leave the app – in the system browser. */
  const openExternal = (url) => {
    const u = new URL(String(url));
    if (u.protocol !== 'https:') throw new Error('Można otwierać tylko adresy https.');
    return shell.openExternal(u.toString());
  };

  function createWindow() {
    windowAsked = false;
    windowReady = false;
    const room = screen.getPrimaryDisplay()?.workAreaSize;
    const least = leastSize(room);
    win = new BrowserWindow({
      ...startSize(room), // roomy, and whole on a small screen (uizoom.js)
      minWidth: least.width,
      minHeight: least.height,
      frame: false,
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
      backgroundColor: '#0e0b09',
      show: false,
      title: windowTitle,
      icon: appIcon(),
      webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
    });
    Menu.setApplicationMenu(null);
    // a big window: the interface grows with it; a laptop's scaled screen: it steps back (uizoom.js)
    keepZoom(win, (w) => screen.getDisplayMatching(w.getBounds()).scaleFactor);
    const opened = win;
    // on another screen: the smallest size that one allows
    win.on('moved', () => {
      const { width, height } = leastSize(screen.getDisplayMatching(opened.getBounds()).workAreaSize);
      opened.setMinimumSize(width, height);
    });
    parked = false;
    services?.here.beat();
    win.once('ready-to-show', () => opened.show());
    win.on('close', (event) => {
      if (!staysHidden({ tray: TRAY_OS, server: serverRunning(), quitting, sessionEnding })) return;
      event.preventDefault();
      parked = true;
      services?.here.beat(); // (in the tray: no longer „in the launcher”)
      opened.hide();
      syncTray();
    });
    win.on('show', () => {
      parked = false;
    });
    win.on('closed', () => {
      if (win !== opened) return;
      win = null;
      parked = false;
      services?.here.beat(); // (in the tray: no longer „in the launcher”)
    });
    // Back in front of the player: a quiet look at the shop's news and messages (never more often than once a minute).
    win.on('focus', () => services?.news.refresh().catch(() => null));
    win.on('focus', () => services?.chat.wake());
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => {
      try {
        openExternal(url).catch(() => null);
      } catch {
        // not an https link – ignored
      }
      return { action: 'deny' };
    });
    // Windows ends the session: it gives a few seconds, so quitting does not wait for a backup (its .part is cleared later).
    // („Mój serwer” hears „stop” at once: the world is saved in those seconds.)
    win.on('session-end', () => {
      sessionEnding = true;
      services?.host.close({ ms: 4000 }).catch(() => null);
    });
    win.on('maximize', () => send('window:state', { maximized: true }));
    win.on('unmaximize', () => send('window:state', { maximized: false }));
    // Muzyka w launcherze pauses while nobody sees the window (minimised, hidden in the tray).
    for (const [event, shown] of [['minimize', false], ['hide', false], ['restore', true], ['show', true]]) win.on(event, () => send('window:visible', { shown }));
    win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }

  function documentsDir() {
    try {
      return app.getPath('documents');
    } catch {
      return null; // (a folder Windows points to that is gone)
    }
  }

  /** The log of the launcher's own updates: <launcher folder>/logs/launcher-update.log – it starts over when it grows big. */
  function updateLogger(root) {
    const file = path.join(root, 'logs', 'launcher-update.log');
    return (line) => {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (fs.existsSync(file) && fs.statSync(file).size > 256 * 1024) fs.rmSync(file, { force: true });
        fs.appendFileSync(file, `${new Date().toISOString()} ${String(line).replace(/\s+/g, ' ').slice(0, 600)}\n`);
      } catch {
        // a log that cannot be written never gets in the way
      }
    };
  }

  /**
   * Can this build replace itself (the installed Windows build and the AppImage can), and with what: electron-updater
   * is loaded only then – a portable exe, a development run and other packages never touch it.
   */
  function setupUpdater(log) {
    const support = updateSupport({
      platform: process.platform,
      packaged: app.isPackaged,
      portable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
      appImage: Boolean(process.env.APPIMAGE),
      hasConfig: app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml')),
    });
    if (!support.supported || !updatesBase(config)) return { support, updater: null };
    try {
      return { support, updater: require('electron-updater').autoUpdater };
    } catch (err) {
      log(`electron-updater could not be loaded: ${err?.message ?? err}`);
      return { support: { supported: false, reason: 'config' }, updater: null };
    }
  }

  function setupServices() {
    const root = defaultRoot(app.getPath('appData'));
    fs.mkdirSync(root, { recursive: true });
    const updateLog = updateLogger(root);
    const { support: updateBuild, updater } = setupUpdater(updateLog);
    const crypt = createCrypt({
      safeStorage,
      keyFile: path.join(root, '.key'),
      readKey: (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null),
      writeKey: (f, k) => fs.writeFileSync(f, k, { mode: 0o600 }),
    });
    const accounts = createAccounts({
      file: path.join(root, 'accounts.json'),
      crypt,
      config,
      // (Read when the login window opens: the title follows the language chosen by then, and the window belongs to
      // the launcher window open at that moment – it is created after the services.)
      windowProperties: {
        width: 520,
        height: 680,
        resizable: false,
        get title() {
          return T('Logowanie Microsoft');
        },
        get icon() {
          return appIcon();
        },
        get parent() {
          return win && !win.isDestroyed() ? win : undefined;
        },
        get modal() {
          return Boolean(win && !win.isDestroyed());
        },
        autoHideMenuBar: true,
      },
    });
    presence = createPresence(config.discordClientId);
    // Hammer Client: versions.json and one jar per Minecraft version (built by `./gradlew dist` in hammer-client/).
    const clientDir = app.isPackaged ? path.join(process.resourcesPath, 'hammer-client') : path.join(__dirname, '..', '..', 'resources', 'hammer-client');
    services = createServices({
      root,
      config,
      accounts,
      clientDir,
      officialDir: officialMinecraftDir(),
      openUrl: (url) => openExternal(url),
      emit: (channel, payload) => {
        send(channel, payload);
        if (channel === 'selfupdate:state' && payload?.status === 'ready') quietInstall();
        if (channel === 'lan:state') lanChanged(payload);
        if (channel === 'update:notify') updateNotify(payload);
        if (channel === 'host:state' || channel === 'host:tunnel' || channel === 'host:removed') hostChanged();
        if (channel === 'host:knock') hostKnock(payload);
        if (channel === 'look:festive') setFestive(payload);
        if (channel === 'friends:update') friendWatch(payload);
        if (channel === 'chat:note') chatNote(payload);
        if (channel === 'gifts:new') giftNotify(payload);
        if (channel === 'wish:cheaper') wishNotify(payload);
        if (channel === 'game:gpu') gpuNote(payload);
        if (channel === 'game:live') liveNote(payload);
        if (channel === 'instances:changed' || (channel === 'game:state' && payload?.state === 'running')) refreshJumpList();
      },
      // „Tryb laptopa”: a game started on battery gets lighter graphics for that session.
      onBattery: () => powerMonitor.isOnBatteryPower(),
      // „Plan zasilania na czas gry” (Windows): powercfg, Windows' own tool – its answer as text.
      powerRun:
        process.platform === 'win32'
          ? (file, args) => new Promise((resolve, reject) => execFile(file, args, { windowsHide: true, timeout: 8000 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout)))))
          : null,
      t: T, // the names the launcher makes up itself (a copied instance, a skin taken from the account)
      gameLanguage: () => (language() === 'en' ? 'en_us' : 'pl_pl'), // the language a new instance starts the game in
      // The launcher's own version and updates (selfupdate.js).
      appVersion: app.getVersion(),
      updater,
      updateSupport: updateBuild,
      updateLog,
      // „Zaproś znajomego”: the download key in the name of the installer this launcher came from – the installer writes
      // its name down (build/installer.nsh), else the Downloads folder is looked through (referral.js findDownloadKey)
      downloadKey: () => {
        let downloads = null;
        try {
          downloads = app.getPath('downloads');
        } catch {
          downloads = null;
        }
        return findDownloadKey({ note: path.join(root, 'installer.txt'), downloads });
      },
      // What friends see in Discord follows the launcher's language as well.
      presence: { set: (a, opts) => (services?.settings.get().discordRpc ? presence.set({ ...a, state: T(a.state), ...(a.buttons ? { buttons: a.buttons.map((b) => ({ ...b, label: T(b.label).slice(0, 32) })) } : {}) }, opts) : null), clear: () => presence.clear(), whoami: () => presence.whoami() },
      medalRunning: () => medalRunning(),
      onAir: () => onAir(),
      gpuInfo: () => gpu,
      // The main monitor (the game opens there): the graphics presets' frame limit follows its refresh rate.
      display: () => {
        try {
          return { refreshHz: screen.getPrimaryDisplay()?.displayFrequency ?? null };
        } catch {
          return null;
        }
      },
      // „Z innego launchera”: CurseForge keeps its instances in „Dokumenty” – where that is, only the system knows.
      importPlaces: importRoots({ documents: documentsDir() }),
      // Worlds and backups the player removes go to the system trash, never straight off the disk.
      trash: (target) => shell.trashItem(target).catch(() => Promise.reject(new Error('Nie udało się przenieść do kosza. Zamknij programy, które mogą używać tych plików, i spróbuj ponownie.'))),
      // The system's file dialog (the backgrounds of Hammer+).
      pickFile: async ({ title, filters }) => {
        const res = await dialog.showOpenDialog(win, { title: T(title), properties: ['openFile'], filters: filtersIn(filters) });
        return res.canceled ? null : res.filePaths[0] ?? null;
      },
      // "Save as" for an instance recipe (.hammerpack) – starts in the player's documents.
      saveFile: async ({ title, defaultName, filters }) => {
        const res = await dialog.showSaveDialog(win, { title: T(title), defaultPath: path.join(app.getPath('documents'), defaultName), filters: filtersIn(filters) });
        return res.canceled ? null : res.filePath || null;
      },
      // „Kopiuj obrazek” under a screenshot in the game's chat (gameshare.js) – the same copy as the Galeria tab's.
      copyImage: (file) => copyImageFile(file),
      // „Co teraz gra” in the game (nowplaying.js): Windows' media session, read in a process of its own – and its cover.
      mediaSource: createMediaSource({ fork: (...a) => utilityProcess.fork(...a) }),
      squarePicture: (data) => squarePicture(nativeImage, data),
      // „Klipy z gry”: a hidden window that records only the game's own window (recorder.js), and the folder of the videos.
      recorder: createRecorder({ BrowserWindow, ipcMain, desktopCapturer, page: path.join(__dirname, '..', 'renderer', 'recorder.html'), preload: path.join(__dirname, '..', 'recorder-preload.js') }),
      windowOpen: hasWindow,
      clipsDir: () => path.join(app.getPath('videos'), 'Hammer Klipy'),
      // Tło menu w grze: any picture → PNG that fits the given size, proportions kept (Hammer Client takes 1920×1080).
      convertImage: (data, { maxWidth, maxHeight, format = 'png', quality = 88 }) => {
        const image = nativeImage.createFromBuffer(data);
        if (image.isEmpty()) throw new Error('Nie udało się wczytać tego obrazu. Wybierz plik PNG albo JPG.');
        const { width, height } = image.getSize();
        const scale = Math.min(1, maxWidth / width, maxHeight / height);
        const fitted = scale < 1 ? image.resize({ width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)), quality: 'best' }) : image;
        return format === 'jpeg' ? fitted.toJPEG(quality) : fitted.toPNG(); // JPEG: Galeria graczy (a screenshot of at most a few hundred KB)
      },
    });
    setFestive(services.festive()); // the season the launcher remembers from last time – the shop confirms it a moment later
    services.accounts = accounts;

    // The launcher window steps aside while the game runs and comes back when it closes.
    services.games.on('state', ({ state, benchmark }) => {
      const after = services.settings.get().afterLaunch;
      const ended = state === 'exited' || state === 'crashed';
      const open = hasWindow();
      if (state === 'running' && open) {
        if (after === 'hide') {
          gameHidden = true;
          win.hide();
        } else if (after === 'minimize') win.minimize();
      }
      if (ended && !gameRunning()) gameHidden = false;
      syncTray();
      if (!ended) return;
      // Automatic world backups and the cloud copy finish first – quitting would cut them off.
      // (Not after an FPS test: its result is what the player is waiting for.)
      const closeAfter = state === 'exited' && !benchmark && services.settings.get().closeOnExit && !serverRunning();
      if (!open) {
        // The window was closed while the game ran. In the tray: an update waiting for the game can install now.
        // Without the tray nothing would ever close the launcher – it goes once the session's work is done.
        if (gameRunning()) return;
        if (residentTray() && !closeAfter) quietInstall();
        else services.afterSessions().finally(() => !gameRunning() && app.quit());
        return;
      }
      if (!win.isVisible()) win.show();
      if (win.isMinimized()) win.restore();
      if (closeAfter && !gameRunning()) services.afterSessions().finally(() => !gameRunning() && app.quit());
    });
  }

  /** A picture file onto the system clipboard (Galeria's „Kopiuj” and „Kopiuj obrazek” in the game's chat). */
  async function copyImageFile(file) {
    const image = nativeImage.createFromPath(file);
    if (image.isEmpty()) throw new Error('Nie udało się wczytać obrazu.');
    // Newer Electron has the promise-based clipboard (write + ClipboardItem), older ones writeImage.
    if (typeof clipboard.writeImage === 'function') clipboard.writeImage(image);
    else await clipboard.write([new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) })]);
  }

  /** ipcMain.handle with one answer shape: { ok, data } or { ok: false, error } (Polish message). */
  function handle(channel, fn) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (event.senderFrame?.url && !event.senderFrame.url.startsWith('file://')) return { ok: false, error: 'Niedozwolone źródło.' };
      try {
        if (ASKS_GPU.test(channel)) await gpuKnown;
        return { ok: true, data: await fn(...args) };
      } catch (err) {
        return { ok: false, error: err?.message ?? String(err) };
      }
    });
  }

  function registerIpc() {
    const s = () => services;
    // The language the window starts in (asked synchronously by preload.js, before the page builds anything) and
    // the same answer again after the setting changed. English comes with its dictionary; Polish needs none.
    const fromWindow = (event) => !event.senderFrame?.url || event.senderFrame.url.startsWith('file://');
    ipcMain.on('i18n:boot', (event) => {
      try {
        event.returnValue = fromWindow(event) ? bootInfo(s().settings.get().language, app.getLocale()) : { lang: 'pl', dict: null };
      } catch {
        event.returnValue = { lang: 'pl', dict: null };
      }
    });
    handle('i18n:load', () => bootInfo(s().settings.get().language, app.getLocale()));
    handle('app:info', () => ({
      version: app.getVersion(),
      platform: process.platform,
      config: { name: config.name, brand: config.brand, channel: beta ? 'beta' : '', website: config.website, shopUrl: config.shopUrl, discordInvite: config.discordInvite, server: config.server },
      root: s().paths.root,
      secureStorage: safeStorage.isEncryptionAvailable(),
      hammerClient: s().hammerClient.info(),
      plus: s().plus.status(),
      background: { tray: TRAY_OS, startWithSystem: loginItems() },
    }));
    handle('app:open-external', (url) => openExternal(url));
    // Windows' own page „Ustawienia grafiki” (System → Ekran → Grafika), where a program gets the fast graphics card.
    handle('app:gpu-settings', () => {
      if (process.platform !== 'win32') throw new Error('To ustawienie jest tylko w Windows.');
      return shell.openExternal('ms-settings:display-advancedgraphics');
    });
    handle('app:open-folder', (instanceId, sub) => {
      const base = instanceId ? inst(instanceId).dir : s().paths.root; // (a known instance – never a path made of the id)
      const dir = sub ? path.join(base, safeName(sub)) : base;
      fs.mkdirSync(dir, { recursive: true });
      return shell.openPath(dir);
    });
    handle('window:minimize', () => win?.minimize());
    handle('window:maximize', () => (win?.isMaximized() ? win.unmaximize() : win?.maximize()));
    handle('window:close', () => win?.close());

    handle('settings:get', () => s().settings.get());
    handle('settings:set', (patch) => {
      const saved = s().settings.set(patch);
      if (patch && 'startWithSystem' in patch) applyLoginItem({ asked: true });
      if (patch && ('closeToTray' in patch || 'language' in patch)) syncTray(); // (the tray menu follows the language at once)
      if (patch && 'language' in patch) refreshJumpList();
      return saved;
    });
    handle('system:info', () => s().system());
    // Aktualności and the message bar (the shop's /news), and the launcher's own updates.
    handle('news:feed', () => s().news.feed());
    handle('news:refresh', () => s().news.refresh());
    handle('news:close-alert', () => s().news.closeAlert());
    handle('news:seen', () => s().news.markSeen());
    handle('selfupdate:status', () => s().selfUpdate.status());
    handle('selfupdate:check', () => s().selfUpdate.check());
    handle('selfupdate:download', () => s().selfUpdate.download());
    handle('selfupdate:install', () => s().selfUpdate.install());
    handle('selfupdate:update', () => s().selfUpdate.update());
    handle('selfupdate:whats-new', () => s().selfUpdate.whatsNew());
    handle('selfupdate:seen', () => s().selfUpdate.seen());
    handle('nettest:start', (id) => s().netTest.start(str(id)));
    handle('server:ping', (address) => s().ping(address || config.server?.address));

    handle('accounts:list', () => s().accounts.list());
    handle('accounts:login', async () => {
      const account = await s().accounts.login();
      s().plus.signedIn(account.id); // Hammer+ belongs to the account: it comes along by itself, also to a second computer
      s().settings.set({ selectedAccount: account.id });
      s().plus.refresh(); // Hammer+ follows the account
      s().referral.signedIn(account.id); // „Zaproś znajomego”: the website hears of the sign-in (in the background)
      return account;
    });
    handle('accounts:remove', (id) => {
      s().accounts.remove(id);
      if (s().settings.get().selectedAccount === id) s().settings.set({ selectedAccount: s().accounts.list()[0]?.id ?? null });
      s().plus.refresh();
      return true;
    });
    handle('accounts:select', (id) => s().settings.set({ selectedAccount: id }));

    handle('versions:minecraft', (opts) => s().versions.minecraftVersions(opts));
    handle('versions:loaders', (loader, mc) => s().versions.loaderVersions(loader, mc));

    handle('instances:list', () => s().instances.list());
    handle('instances:ensure-default', () => s().ensureDefaultInstance());
    handle('instances:create', (data) => {
      const instance = s().instances.create(data);
      s().settings.set({ selectedInstance: instance.id });
      refreshJumpList();
      return instance;
    });
    handle('instances:update', (id, patch) => {
      const instance = s().instances.update(id, patch);
      refreshJumpList(); // (a new name)
      return instance;
    });
    handle('instances:remove', (id) => {
      // Not while the game runs or is still being prepared (its downloads would recreate the folder), nor during a world backup.
      s().whenIdle(id, 'instancja jest właśnie w użyciu');
      const removed = s().instances.remove(id);
      refreshJumpList();
      return removed;
    });
    handle('instances:duplicate', (id) => s().instances.duplicate(id));
    handle('instances:repair', (id) => s().repairInstance(id));
    handle('instances:select', (id) => s().settings.set({ selectedInstance: id }));
    handle('instances:newer', (id) => s().instances.newer(id));
    handle('instances:move-to-newest', (id, opts) => s().instances.moveToNewest(id, { backup: opts?.backup !== false }));
    handle('instances:dismiss-newer', (id, version) => s().instances.dismissNewer(id, version));

    const str = (v) => (typeof v === 'string' && v ? v : undefined);
    handle('game:launch', (id, opts) => s().launch(id, { join: Boolean(opts?.join), server: str(opts?.server), world: str(opts?.world) }));
    handle('game:stop', (id) => s().games.stop(id));
    handle('game:logs', (id) => s().games.logs(id));
    handle('game:running', () => [...s().games.running.keys()]);

    const inst = (id) => {
      const i = s().instances.get(id);
      if (!i) throw new Error('Nie ma takiej instancji.');
      return i;
    };
    handle('content:list', (id, type) => s().content.list(inst(id), type));
    handle('content:identify', (id, type) => s().content.identify(inst(id), type));
    handle('content:toggle', (id, type, file, enabled) => s().content.setEnabled(inst(id), type, file, enabled));
    handle('content:remove', (id, type, file) => {
      const res = s().content.remove(inst(id), type, file);
      s().updates.forget(id, type, file); // a removed file has nothing to update any more
      return res;
    });
    handle('content:install', (id, what) => s().content.install(inst(id), what));
    handle('content:import', async (id, type, filePaths) => {
      const instance = inst(id);
      let files = filePaths;
      if (!files?.length) {
        const ext = type === 'mod' ? ['jar'] : ['zip'];
        const res = await dialog.showOpenDialog(win, { title: T('Dodaj pliki'), properties: ['openFile', 'multiSelections'], filters: [{ name: T(type === 'mod' ? 'Mody (.jar)' : 'Paczki (.zip)'), extensions: ext }] });
        if (res.canceled) return [];
        files = res.filePaths;
      }
      if (type === 'mod') s().modScan.soon();
      return s().content.importFiles(instance, type, files); // only .jar for mods and .zip for packs – see content.js
    });

    registerModScan(handle, () => s().modScan); // „Skaner modów”

    handle('modrinth:search', (params) => s().modrinth.search(params));
    handle('modrinth:project', (id) => s().modrinth.project(id));
    handle('modrinth:versions', (id, filters) => s().modrinth.versions(id, filters));
    handle('modrinth:categories', () => s().modrinth.categories());

    handle('modpacks:install', async (what) => {
      const instance = await s().modpacks.installFromModrinth(what, { onProgress: (p) => send('task:progress', { scope: 'modpack', ...p }) });
      s().settings.set({ selectedInstance: instance.id });
      return instance;
    });
    handle('modpacks:import', async () => {
      const res = await dialog.showOpenDialog(win, { title: T('Importuj paczkę modów'), properties: ['openFile'], filters: [{ name: T('Paczka Modrinth (.mrpack)'), extensions: ['mrpack'] }] });
      if (res.canceled || !res.filePaths[0]) return null;
      const instance = await s().modpacks.installFile(res.filePaths[0], { onProgress: (p) => send('task:progress', { scope: 'modpack', ...p }) });
      s().settings.set({ selectedInstance: instance.id });
      return instance;
    });

    handle('community:discord', () => s().community.discord());
    handle('community:shop', (opts) => s().community.shop(opts));

    handle('gallery:list', (id) => s().gallery.list(id || null));
    handle('gallery:remove', (id, file) => s().gallery.remove(id, file));
    handle('gallery:copy', async (id, file) => {
      await copyImageFile(s().gallery.file(id, file));
      return true;
    });
    handle('gallery:show', (id, file) => shell.showItemInFolder(s().gallery.file(id, file)));
    // „Udostępnij link”: the upload to the configured host happens here, and only after the player's yes.
    handle('gallery:share-info', () => s().gallery.shareInfo());
    handle('gallery:share', (id, file, opts) => s().gallery.share(id, file, { agreed: opts?.agreed === true, remember: opts?.remember === true }));

    // „Klipy z gry”: the videos of Filmy → Hammer Klipy.
    handle('clips:list', () => s().clips.list());
    handle('clips:status', () => s().clips.status());
    handle('clips:show', (file) => shell.showItemInFolder(s().clips.file(str(file))));
    handle('clips:play', async (file) => {
      const problem = await shell.openPath(s().clips.file(str(file)));
      if (problem) throw new Error('Windows nie ma programu, który otwiera filmy MP4.');
      return true;
    });
    handle('clips:remove', (file) => s().clips.remove(str(file)));
    registerClipEdit(handle, () => s().clips.edit); // „Montaż”
    handle('clips:folder', () => {
      const dir = s().clips.folder();
      fs.mkdirSync(dir, { recursive: true });
      return shell.openPath(dir);
    });

    // Test FPS, the summary after a game, and mod updates with their restore points.
    handle('benchmark:info', (id) => s().benchmark.info(id));
    handle('benchmark:start', (id, opts) => s().benchmark.start(id, { world: str(opts?.world), worldName: str(opts?.worldName), seconds: Number(opts?.seconds), tune: Number.isFinite(opts?.tune) ? Number(opts.tune) : null }));
    handle('benchmark:undo-tuning', (id) => s().benchmark.undoTuning(id));
    handle('benchmark:running', () => s().benchmark.running());
    handle('power:info', () => s().power.info());
    handle('play:summary', () => s().play.summary());
    handle('play:dismiss', () => s().play.dismiss());
    handle('updates:status', () => s().updates.status());
    handle('updates:list', (id) => s().updates.list(id));
    handle('updates:check', (id) => s().updates.check(id));
    handle('updates:apply', (id, items) => s().updates.apply(id, Array.isArray(items) ? items.slice(0, 2000).map((u) => ({ type: u?.type, file: u?.file, title: u?.title, current: u?.current, latest: { id: u?.latest?.id, versionNumber: u?.latest?.versionNumber } })) : []));
    handle('updates:undo', (id) => s().updates.undo(id));
    handle('updates:points', (id) => s().updates.points(id));

    handle('servers:list', (id) => s().servers.list(id));
    handle('servers:official', () => s().servers.official());
    handle('servers:importOfficial', (id) => s().servers.importOfficial(id));
    handle('servers:add', (id, data) => s().servers.add(id, data));
    handle('servers:update', (id, index, patch, expected) => s().servers.update(id, index, patch, expected));
    handle('servers:remove', (id, index, expected) => s().servers.remove(id, index, expected));
    handle('servers:move', (id, from, to) => s().servers.move(id, from, to));

    handle('worlds:list', (id) => s().worlds.list(id));
    handle('worlds:rename', (id, folder, name) => s().worlds.rename(id, folder, name));
    handle('worlds:remove', (id, folder) => s().worlds.remove(id, folder));
    handle('worlds:open', (id, folder) => shell.openPath(s().worlds.dir(id, folder)));
    handle('worlds:backup', (id, folder) => s().worlds.backup(id, folder));
    handle('worlds:backups', (id) => s().worlds.listBackups(id));
    handle('worlds:restore', (id, file) => s().worlds.restoreBackup(id, file));
    handle('worlds:remove-backup', (id, file) => s().worlds.removeBackup(id, file));
    // Kopia zapasowa światów: a backup put in place of the world („Przywróć wczorajszą wersję”, „Inna wersja…”, „Cofnij”).
    handle('worlds:restore-in-place', (id, folder, file) => s().worlds.restoreInPlace(id, folder, file));

    handle('cleanup:usage', () => s().cleanup.usage());
    handle('cleanup:plan', () => s().cleanup.plan());
    handle('cleanup:apply', (keys) => s().cleanup.apply(keys));

    handle('logs:share', (id) => s().shareLog(id));

    // Społeczność: Znajomi, Ranking FPS, Zgłoś błąd, Galeria graczy (social.js).
    handle('social:status', () => s().social.status());
    handle('social:friends', () => s().social.friends());
    handle('social:enable-friends', () => s().social.enableFriends());
    handle('social:invite', (name) => s().social.invite(str(name)));
    handle('social:answer', (action, mc) => s().social.answer(str(action), str(mc)));
    handle('social:privacy', (opts) => s().social.privacy({ visible: typeof opts?.visible === 'boolean' ? opts.visible : undefined, shareServer: typeof opts?.shareServer === 'boolean' ? opts.shareServer : undefined }));
    handle('social:ranking-compare', () => s().social.rankingCompare());
    handle('social:ranking-submit', (id) => s().social.rankingSubmit(str(id)));
    handle('social:ranking-remove', () => s().social.rankingRemove());
    handle('social:report', (input) => s().social.report({ text: str(input?.text), kind: str(input?.kind), discord: str(input?.discord), logs: input?.logs === true, instanceId: str(input?.instanceId) || null }));
    handle('social:gallery-mine', () => s().social.galleryMine());
    handle('social:gallery-upload', (id, file, opts) => s().social.galleryUpload(str(id), str(file), { title: str(opts?.title), world: str(opts?.world) }));
    handle('social:gallery-remove', (id) => s().social.galleryRemove(str(id)));
    handle('social:link-state', () => s().social.linkState());
    handle('social:link-start', async () => {
      const link = await s().social.linkStart();
      await openExternal(link.url); // the website links it to the Discord account signed in there, then shows the profile
      return { until: link.until };
    });
    handle('social:unlink', () => s().social.unlink());
    handle('social:contest', () => s().social.contest());

    // Czat ze znajomymi (chat.js). chat:seen – the conversation the window shows (null: none): nothing to tell about it.
    const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    handle('chat:state', () => s().chat.state());
    handle('chat:room', (id, before) => s().chat.room(str(id), Number(before) || 0));
    handle('chat:send', (input) => s().chat.send(obj(input)));
    handle('chat:act', (action, input) => s().chat.act(str(action), obj(input)));
    handle('chat:set-on', (on) => s().chat.setOn(on === true));
    handle('chat:places', () => s().chat.places());
    handle('chat:seen', (room) => {
      chatOpen = typeof room === 'string' ? room : null;
      return true;
    });

    handle('bundles:list', () => s().bundles.list());
    handle('bundles:plan', (id, bundleId) => s().bundles.plan(id, bundleId));
    handle('bundles:install', (id, bundleId) => s().bundles.install(id, bundleId));

    // Skórka: the picture always travels as PNG data and is checked here (64×64 PNG) before anything is sent.
    handle('skins:get', () => s().skins.get());
    handle('skins:pick', async () => {
      const res = await dialog.showOpenDialog(win, { title: T('Wybierz skórkę'), properties: ['openFile'], filters: [{ name: T('Skórka Minecraft (.png)'), extensions: ['png'] }] });
      if (res.canceled || !res.filePaths[0]) return null;
      if (fs.statSync(res.filePaths[0]).size > 1024 * 1024) throw new Error('Ten plik jest za duży na skórkę. Skórka to mały obrazek PNG 64×64 pikseli.');
      return s().skins.inspect(fs.readFileSync(res.filePaths[0]), path.basename(res.filePaths[0]));
    });
    handle('skins:upload', (data) => s().skins.upload({ png: fromDataUrl(data?.png), variant: data?.variant, name: data?.name }));
    handle('skins:use', (id, variant) => s().skins.use(id, variant));
    handle('skins:reset', () => s().skins.reset());
    handle('skins:cape', (capeId) => s().skins.cape(capeId));
    handle('skins:forget', (id) => s().skins.forget(id));
    handle('skins:outfit-save', (data) => s().skins.saveOutfit({ name: data?.name, skin: data?.skin, variant: data?.variant, cape: data?.cape ?? null, capeName: data?.capeName, whole: data?.whole === true }));
    handle('skins:outfit-apply', (id) => s().skins.applyOutfit(id));
    handle('skins:outfit-remove', (id) => s().skins.removeOutfit(id));
    // „Mam kod”: items on a code (codeitems.js) – the shop checks the code and the account's own Minecraft sign-in.
    handle('codes:state', () => s().codes.state());
    handle('codes:refresh', () => s().codes.refresh());
    handle('codes:presents', () => s().codes.presents());
    handle('codes:present-seen', (id) => s().codes.presentSeen(typeof id === 'string' ? id.slice(0, 20) : ''));
    handle('codes:redeem', (code, opts) => s().codes.redeem(typeof code === 'string' ? code.slice(0, 40) : '', { from: opts?.from === 'shop' ? 'shop' : null }));
    handle('codes:wear', (id) => s().codes.wear(typeof id === 'string' ? id.slice(0, 20) : ''));
    // Sklep i młotki 🔨 (hammers.js): the website keeps the wallet, the launcher's session says whose it is.
    handle('hammers:state', () => s().hammers.state());
    handle('hammers:refresh', (opts) => s().hammers.refresh({ check: opts?.check === true }));
    handle('hammers:buy', (key, price) => s().hammers.buy(typeof key === 'string' ? key.slice(0, 60) : '', price));
    handle('hammers:claim', () => s().hammers.claim());
    handle('hammers:gift-offer', (key) => s().hammers.giftOffer(typeof key === 'string' ? key.slice(0, 60) : ''));
    handle('hammers:wish', (key, on) => s().hammers.wish(typeof key === 'string' ? key.slice(0, 60) : '', on === true));
    handle('hammers:wishes-hidden', (hidden) => s().hammers.wishesHidden(hidden === true));
    handle('hammers:wishes-of', (mc) => s().hammers.wishesOf(typeof mc === 'string' ? mc.slice(0, 40) : ''));
    handle('hammers:gift', (b) => s().hammers.gift(Object.fromEntries(['key', 'to', 'text', 'requestId'].filter((k) => typeof b?.[k] === 'string').map((k) => [k, b[k].slice(0, 200)]).concat([['price', b?.price]]))));
    handle('hammers:promo', (code, all) => s().hammers.promo(typeof code === 'string' ? code.slice(0, 40) : '', { all: all === true }));
    // what to pay: a pack id, or { pack } | { plan } | { offer } – only that one short field is passed on
    const payWhat = (what) => {
      if (typeof what === 'string') return what.slice(0, 12);
      const field = ['plan', 'offer', 'pack'].find((k) => typeof what?.[k] === 'string');
      return field ? { [field]: what[field].slice(0, 32) } : '';
    };
    handle('hammers:checkout', (what, code, consent) => s().hammers.checkout(payWhat(what), typeof code === 'string' ? code.slice(0, 40) : '', consent === true));
    handle('hammers:subscription', (id, action) => s().hammers.subscription(typeof id === 'string' ? id.slice(0, 90) : '', action === 'resume' ? 'resume' : action === 'cancel' ? 'cancel' : ''));
    handle('hammers:code', (code) => s().hammers.code(typeof code === 'string' ? code.slice(0, 64) : ''));
    // „Wspieraj twórcę”: a creator code to support (prices stay) – or { stop: true }
    handle('hammers:support', (code) => (code && typeof code === 'object' && code.stop === true ? s().hammers.stopSupport() : s().hammers.support(typeof code === 'string' ? code.slice(0, 40) : '')));
    // Sezon (season.js) and Przekuwanie (reforge.js)
    handle('event:state', () => s().event.state());
    handle('season:state', () => s().season.state());
    handle('season:refresh', () => s().season.refresh());
    handle('season:claim', (what) => s().season.claim(what?.all === true ? { all: true } : { level: Number(what?.level), path: what?.path === 'plus' ? 'plus' : 'free' }));
    handle('season:pass', (price) => s().season.buyPass(Number(price)));
    handle('reforge:state', () => s().reforge.state());
    handle('reforge:refresh', () => s().reforge.refresh());
    handle('reforge:worn', () => s().reforge.worn());
    handle('reforge:apply', (key, what) => s().reforge.apply(typeof key === 'string' ? key.slice(0, 60) : '', { buy: Array.isArray(what?.buy) ? what.buy.slice(0, 9).map(String) : [], set: what?.set && typeof what.set === 'object' ? what.set : {}, style: what?.style === 'new' || Number.isInteger(what?.style) ? what.style : null }));
    handle('reforge:wear', (key, id) => s().reforge.wear(typeof key === 'string' ? key.slice(0, 60) : '', Number(id)));

    handle('reforge:share', (design) => s().reforge.share(design && typeof design === 'object' ? design : {}));
    handle('reforge:find', (code) => s().reforge.find(typeof code === 'string' ? code.slice(0, 40) : ''));

    // Hammer+: the code is checked here, in the main process – and so is every feature it unlocks.
    handle('plus:status', () => s().plus.status());
    handle('plus:renew', () => s().plus.renew());
    handle('plus:activate', (code) => s().plus.activate(code));
    handle('plus:remove', () => s().plus.remove());
    // (await: readText answers at once in older Electron and with a promise in newer ones)
    handle('plus:paste', async () => String((await clipboard.readText()) ?? '').trim().slice(0, 2000));
    handle('plus:capes', () => s().plus.capes());
    handle('plus:cape', (id) => s().plus.setCape(typeof id === 'string' ? id : null));
    handle('plus:cape-on', (on, lastMojang) => s().plus.setCapeOn(Boolean(on), typeof lastMojang === 'string' ? lastMojang : undefined));
    handle('plus:cape-pick', () => s().plus.pickCape());
    handle('plus:cape-remove', () => s().plus.removeCape());
    handle('plus:cape-design', (code) => s().plus.saveDesign(typeof code === 'string' ? code.slice(0, 400) : ''));
    handle('plus:cosmetics', () => s().plus.cosmetics());
    handle('plus:wear-many', (looks) => s().plus.wearMany(looks && typeof looks === 'object' ? looks : {}));
    handle('plus:cosmetic', (slot, value) => s().plus.setCosmetic(typeof slot === 'string' ? slot : '', typeof value === 'string' || typeof value === 'boolean' ? value : null));
    handle('effects:state', () => s().effects.state());
    handle('effects:set', (id, patch) => s().effects.set(typeof id === 'string' ? id : '', patch && typeof patch === 'object' ? { ...(typeof patch.on === 'boolean' && { on: patch.on }), ...(patch.set && typeof patch.set === 'object' && { set: patch.set }) } : {}));
    handle('theme:background', () => s().theme.background());
    handle('theme:pick-background', () => s().theme.pickBackground());
    handle('theme:clear-background', () => s().theme.clearBackground());
    handle('theme:menu-background', () => s().theme.menuBackground());
    handle('theme:pick-menu-background', () => s().theme.pickMenuBackground());
    handle('theme:clear-menu-background', () => s().theme.clearMenuBackground());
    handle('cloud:status', () => s().cloud.status());
    handle('cloud:push', (opts) => s().cloud.push({ force: Boolean(opts?.force), baseUpdatedAt: opts?.baseUpdatedAt }));
    handle('cloud:pull', () => s().cloud.pull());
    handle('cloud:startup', () => s().cloud.startup());

    // The official Minecraft: settings to bring over right after a new instance (the server list has its own handlers above).
    handle('official:info', () => s().official.info());
    handle('official:import-options', (id) => s().official.importOptions(id));
    // „Z innego klienta”: worlds, settings, servers and packs of any other Minecraft on this computer, or of a picked folder.
    const token = (t) => (typeof t === 'string' ? t.slice(0, 64) : '');
    handle('bring:list', (id) => s().bring.list(id));
    handle('bring:pick', async (id) => {
      const res = await dialog.showOpenDialog(win, { title: T('Wybierz folder Minecrafta, klienta albo światów'), properties: ['openDirectory', 'showHiddenFiles'] });
      return res.canceled || !res.filePaths[0] ? null : s().bring.pick(id, res.filePaths[0]);
    });
    handle('bring:worlds', (id, t) => s().bring.worlds(id, token(t)));
    handle('bring:take', (id, t, what) => s().bring.take(id, token(t), {
      worlds: Array.isArray(what?.worlds) ? what.worlds.filter((f) => typeof f === 'string') : [], options: what?.options === true, servers: what?.servers === true, resourcepacks: what?.resourcepacks === true, shaderpacks: what?.shaderpacks === true,
    }));

    // Udostępnianie: an instance as a code or a .hammerpack file. Codes and files are checked in the services.
    handle('share:export', (id, opts) => s().share.export(id, { options: Boolean(opts?.options) }));
    handle('share:save', (id, opts) => s().share.save(id, { options: Boolean(opts?.options) }));
    handle('share:read-code', (code) => s().share.readCode(typeof code === 'string' ? code : ''));
    handle('share:read-file', (file) => s().share.readFile(typeof file === 'string' ? file : ''));
    handle('share:pick', () => s().share.pick());
    handle('share:install', (token) => s().share.install(String(token)));

    // Zaproszenia (hammer://join) and featured servers. A link only ever leads to a question in the window.
    handle('invite:pending', () => {
      const link = pendingInvite;
      pendingInvite = null;
      windowAsked = true;
      return link;
    });
    handle('invite:read', (input) => s().invite.read(typeof input === 'string' ? input : typeof input?.featured === 'string' ? { featured: input.featured } : ''));
    handle('invite:accept', (token, choice) => s().invite.accept(token, { instanceId: typeof choice?.instanceId === 'string' ? choice.instanceId : null }));
    handle('invite:link', (id, address, opts) => s().invite.link(id, address, { pack: opts?.pack !== false }));
    handle('invite:friend', (mc, opts) => s().invite.friend(str(mc), { server: str(opts?.server) }));
    handle('invite:friend-accept', (token, choice) => s().invite.acceptFriend(str(token), { instanceId: typeof choice?.instanceId === 'string' ? choice.instanceId : null, server: str(choice?.server) }));
    handle('lan:current', () => s().lan.current());
    handle('lan:status', (id) => s().lan.status(id));
    handle('lan:prepare', (id) => s().lan.prepare(id));
    handle('featured:list', () => s().featured.list());

    // The clipboard for codes and links (await: Electron's clipboard answers with promises).
    handle('clipboard:read', async () => String((await clipboard.readText()) ?? '').trim().slice(0, 16384));
    handle('clipboard:write', async (text) => {
      await clipboard.writeText(String(text ?? '').slice(0, 16384));
      return true;
    });

    handle('optimizer:info', (id) => s().optimizerInfo(id));
    handle('optimizer:plan', (id, opts) => s().optimizer.plan(inst(id), opts));
    handle('optimizer:apply', (id, opts) => s().applyOptimization(id, opts));
    // „Słaby komp / laptop” and „Potato graphics” (maxfps.js): { weak?: boolean, potato?: boolean }
    handle('optimizer:boost', (id, opts) => s().boost(id, { ...(typeof opts?.weak === 'boolean' && { weak: opts.weak }), ...(typeof opts?.potato === 'boolean' && { potato: opts.potato }) }));
    // „Shadery dopasowane do komputera”: Iris and a shader pack picked for the graphics card (shaders.js).
    handle('shaders:info', (id) => s().shaders.info(id));
    handle('shaders:apply', (id, opts) => s().shaders.apply(id, { slug: str(opts?.slug) }));
    handle('shaders:enable', (id, on) => s().shaders.setEnabled(id, on === true));
    handle('shaders:remove', (id) => s().shaders.remove(id));

    // Import z innych launcherów i klientów: everything in their usual folders, any folder the player picks.
    handle('importer:scan', () => s().importer.scan());
    handle('importer:pick', async () => {
      const res = await dialog.showOpenDialog(win, { title: T('Wybierz folder instancji, launchera albo klienta'), properties: ['openDirectory', 'showHiddenFiles'] });
      if (res.canceled || !res.filePaths[0]) return null;
      return s().importer.read(res.filePaths[0]);
    });
    handle('importer:parts', (t) => s().importer.parts(token(t)));
    handle('importer:install', async (t, opts) => {
      const res = await s().importer.install(token(t), { hammerClient: opts?.hammerClient !== false, mc: str(opts?.mc), take: opts?.take });
      s().settings.set({ selectedInstance: res.instance.id });
      return res;
    });

    // Skróty: the desktop shortcut of an instance (Windows), and what the window starts with (a shortcut, a friend's note).
    handle('shortcuts:desktop', (id) => desktopShortcut(inst(id)));
    handle('launch:pending', () => {
      const out = { shortcut: pendingShortcut, friends: pendingFriends, gpu: pendingGpu, chat: pendingChat, gifts: pendingGifts };
      pendingChat = null;
      pendingGifts = null;
      pendingShortcut = null;
      pendingFriends = null;
      pendingGpu = null;
      windowReady = true;
      return out;
    });

    // „Mój serwer” (host.js) and its public address (playit.js).
    const H = () => s().host;
    const id_ = (id) => String(id ?? '');
    const flat = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    const worldOf = (w) => (w && typeof w === 'object' ? { instanceId: str(w.instanceId), folder: str(w.folder) } : null);
    handle('host:info', () => ({ servers: H().list(), tunnel: H().tunnel.view(), defaults: H().defaults(), kinds: H().kinds(), owner: s().owner() }));
    handle('host:versions', (kind) => H().versions(id_(kind)));
    handle('host:create', (d) => H().create({ name: str(d?.name), kind: str(d?.kind), mcVersion: str(d?.mcVersion), memoryMb: Number(d?.memoryMb), eula: d?.eula === true, seed: str(d?.seed) ?? '', fields: flat(d?.fields), world: worldOf(d?.world), instanceId: str(d?.instanceId) ?? null }));
    handle('host:start', (id, opts) => H().start(id_(id), { repair: opts?.repair === true }));
    handle('host:stop', (id) => H().stop(id_(id)));
    handle('host:kill', (id) => H().kill(id_(id)));
    handle('host:restart', (id) => H().restart(id_(id)));
    handle('host:remove', (id) => H().remove(id_(id)));
    handle('host:command', (id, line) => H().command(id_(id), id_(line)));
    handle('host:log', (id) => H().log(id_(id)));
    handle('host:people', (id) => H().people(id_(id)));
    handle('host:person', (id, action, name) => H().person(id_(id), id_(action), id_(name)));
    handle('host:settings', (id) => H().settings(id_(id)));
    handle('host:set', (id, patch) => H().setSettings(id_(id), flat(patch)));
    handle('host:site', () => H().site());
    handle('host:domain', (id, name) => H().setDomain(id_(id), id_(name)));
    handle('host:rules', (id) => H().rules(id_(id)));
    handle('host:rule', (id, key, on) => H().setRule(id_(id), id_(key), on === true));
    handle('host:version', (id, mc) => H().changeVersion(id_(id), id_(mc)));
    handle('host:usage', (id) => H().usage(id_(id)));
    handle('host:backup', (id) => H().backup(id_(id)));
    handle('host:backups', (id) => H().backups(id_(id)));
    handle('host:backup-remove', (id, file) => H().removeBackup(id_(id), id_(file)));
    handle('host:backup-restore', (id, file) => H().restoreBackup(id_(id), id_(file)));
    handle('host:world', (id, d) => H().replaceWorld(id_(id), { seed: str(d?.seed) ?? '', world: worldOf(d?.world) }));
    handle('host:world-export', (id, instanceId) => H().exportWorld(id_(id), id_(instanceId)));
    handle('host:addons', (id) => H().addons.list(id_(id)));
    handle('host:addon-search', (id, q) => H().addons.search(id_(id), { query: str(q?.query) ?? '', sort: str(q?.sort), offset: Number(q?.offset) || 0 }));
    handle('host:addon-install', (id, what) => H().addons.install(id_(id), { projectId: str(what?.projectId), versionId: str(what?.versionId) }));
    handle('host:addon-toggle', (id, file, on) => H().addons.toggle(id_(id), id_(file), on === true));
    handle('host:addon-remove', (id, file) => H().addons.remove(id_(id), id_(file)));
    handle('host:addon-update', (id) => H().addons.update(id_(id)));
    handle('host:addon-import', async (id, paths) => {
      let list = Array.isArray(paths) ? paths.filter((p) => typeof p === 'string').slice(0, 200) : null;
      if (!list) {
        const res = await dialog.showOpenDialog(win, { title: T('Wybierz pliki .jar'), properties: ['openFile', 'multiSelections'], filters: filtersIn([{ name: 'Pliki .jar', extensions: ['jar'] }]) });
        if (res.canceled) return null;
        list = res.filePaths;
      }
      return H().addons.importFiles(id_(id), list);
    });
    handle('host:invite', (id) => H().invite(id_(id)));
    handle('host:join', (id) => H().join(id_(id)));
    handle('host:folder', (id, what) => shell.openPath(H().dir(id_(id), id_(what))));
    handle('host:tunnel', (what) => {
      const t = H().tunnel;
      const act = { link: t.link, cancel: t.cancelLink, unlink: t.unlink, retry: t.retry, view: t.view }[id_(what)];
      if (!act) throw new Error('Nieznana czynność.');
      return act();
    });

    // „Szybkie ustawienia gry”: options.txt of an instance without the game – the values are checked in gameoptions.js.
    handle('gameoptions:read', (id) => s().gameOptions.read(id));
    handle('gameoptions:write', (id, input) => {
      const keys = input?.keys && typeof input.keys === 'object' ? Object.fromEntries(Object.entries(input.keys).slice(0, 64).map(([k, v]) => [String(k).slice(0, 64), String(v ?? '').slice(0, 64)])) : undefined;
      const n = (v) => (typeof v === 'number' || typeof v === 'string' ? v : undefined);
      return s().gameOptions.write(id, { fov: n(input?.fov), sensitivity: n(input?.sensitivity), brightness: n(input?.brightness), guiScale: n(input?.guiScale), renderDistance: n(input?.renderDistance), lang: typeof input?.lang === 'string' ? input.lang.slice(0, 16) : undefined, keys });
    });

    // Edytor zrzutów: the bytes of a screenshot for the canvas, and the edited PNG saved next to it (never over it).
    handle('gallery:read', (id, file) => s().gallery.read(id, file));
    handle('gallery:save-edit', (id, file, bytes) => s().gallery.saveEdit(id, file, bytes instanceof Uint8Array ? bytes : null));
  }

  // A second start (a click on a hammer:// link while the launcher is open, or its icon): this window comes to the front.
  // (A start with Windows while the launcher already runs changes nothing.)
  // „Skrót na pulpicie” or the Jump List while the launcher is open: that game starts.
  app.on('second-instance', (_event, argv) => {
    if (argv.includes('--background')) return;
    const target = shortcutFromArgs(argv);
    if (target) openShortcut(target);
    else openInvite(inviteFromArgs(argv));
  });
  // macOS hands a clicked link over this way – also before the window exists.
  app.on('open-url', (event, url) => {
    event.preventDefault();
    openInvite(inviteFromArgs([url]));
  });

  app.whenReady().then(async () => {
    const gpuAsked = app
      .getGPUInfo('complete')
      .then((info) => {
        // Every graphics card of the computer: on a laptop the launcher window may use the weak one, the game the fast one.
        const VENDORS = { 0x10de: 'NVIDIA', 0x1002: 'AMD', 0x8086: 'Intel' };
        const name = (d) => `${d.vendorString || VENDORS[d.vendorId] || ''} ${d.deviceString ?? ''}`.trim();
        const device = info?.gpuDevice?.find((d) => d.active) ?? info?.gpuDevice?.[0];
        gpu = { name: info?.auxAttributes?.glRenderer || (device ? name(device) : '') || null, devices: (info?.gpuDevice ?? []).map(name).filter(Boolean) };
      })
      .catch(() => {
        gpu = null;
      });
    // The window does not wait for the graphics driver (on Windows it may take two seconds to answer): only what asks about the
    // card does – Więcej FPS, shaders, a start (handle) – and not for ever: one that never answers is an unknown card.
    gpuKnown = Promise.race([gpuAsked, new Promise((resolve) => setTimeout(resolve, 2500))]);
    registerProtocol();
    setupServices();
    registerIpc();
    applyLoginItem();
    // Started with Windows (--background) or by a quiet update: only the tray. A click on the icon opens the window.
    const afterQuietUpdate = takeHiddenNote(); // (always read, so an old note never lingers)
    const hidden = TRAY_OS && residentTray() && (process.argv.includes('--background') || afterQuietUpdate);
    ready = true;
    if (!hidden || windowWanted || pendingShortcut) createWindow();
    syncTray();
    refreshJumpList(); // Windows: „Graj” and „Dołącz” in the taskbar icon's menu
    services.selfUpdate.start(); // the launcher's own update: a first look a few seconds from now, then every hour
    services.event.watch(); // „Wydarzenia”: what goes on now (eventnow.js)
    services.selfUpdate.watch(); // … and one word a minute: is there a newer one? (releasewatch.js)
    // „Tryb laptopa”: switched off → nothing of it stays in any instance; the power cable is followed while a game runs
    setTimeout(() => services?.laptop.start(), 5000).unref?.(); // (a little after the start: its note needs the window)
    services.power.start(); // a power plan a closed launcher left switched for a game goes back
    for (const event of ['on-ac', 'on-battery']) powerMonitor.on(event, () => services?.laptop.power());
    services.modScan.start(); // „Skaner modów”: a jar that appears by itself is looked at
    services.updates.start(); // mod updates: a quiet look shortly after the start, then every six hours
    services.news.start(); // the shop's news and messages: a quiet look every ten minutes
    // „Zaproś znajomego”: a sign-in that has not counted yet is told again – a little after the start, and whenever the
    // Discord app names a new account (a look every five minutes, nothing sent when nothing is new) – no „Potwierdź”.
    setTimeout(() => services.referral.retry().catch(() => null), 20_000).unref?.();
    setInterval(() => services.referral.watch().catch(() => null), 5 * 60_000).unref?.();
    // The 💎 Hammer+ role on Discord: the Discord app opened after the launcher (the same look, nothing sent when nothing is new).
    setInterval(() => services.plus.watchRole().catch(() => null), 5 * 60_000).unref?.();
    services.chat.start(); // Czat: only with Znajomi switched on
    services.here.start();
    services.social.start(); // Znajomi: „jestem w launcherze” every minute – only once the player switched friends on
  });

  // „Zamknij launcher” (tray), Cmd+Q, the last window closed: a world backup still being packed is finished first – at
  // most a few minutes (services → beforeQuit). The window goes away at once and a note says why the launcher stays.
  app.on('before-quit', (event) => {
    quitting = true;
    clearTimeout(quietTimer);
    const work = !quitWaited && !sessionEnding ? services?.quitWork() : null;
    if (!work) return;
    event.preventDefault();
    quitWaited = true;
    if (win && !win.isDestroyed()) win.hide();
    if (work === 'backup' || work === 'server') {
      const content = work === 'server' ? T('Zapisuję świat i zamykam Twój serwer – launcher zamknie się sam, gdy skończy.') : T('Kończę kopię zapasową świata – launcher zamknie się sam, gdy skończy.');
      try {
        if (tray && process.platform === 'win32') tray.displayBalloon({ title: config.name, content, iconType: 'info' });
        else if (Notification.isSupported()) new Notification({ title: config.name, body: content, icon: appIcon(), silent: true }).show();
      } catch {
        // no note on this system – the launcher still closes by itself
      }
    }
    services.beforeQuit().finally(() => app.quit());
  });

  // The launcher is closing: an update that was downloaded installs now – never under a running game (selfupdate.js).
  app.on('quit', (_event, exitCode) => services?.selfUpdate.installOnQuit(exitCode));

  app.on('window-all-closed', () => {
    // In the tray the launcher lives on: it updates itself there while nobody plays (quietInstall).
    if (residentTray() && !quitting) {
      syncTray();
      quietInstall();
      return;
    }
    // A running game keeps the launcher alive (play time, logs); it quits when the game ends. So does „Mój serwer”.
    if (services?.games.running.size || serverRunning()) return;
    // An automatic world backup that is still being packed is finished first – before-quit waits for it.
    presence?.close();
    app.quit();
  });

  app.on('activate', () => {
    if (ready && BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
