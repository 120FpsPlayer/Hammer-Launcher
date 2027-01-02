'use strict';

/**
 * Everything the launcher does, wired together – without Electron, so it can be tested.
 * main.js gives it the Electron bits (window events, safeStorage, dialogs, the login window).
 */

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { createPaths } = require('./paths');
const { createSettings, sanitize, plusOnly } = require('./settings');
const { createInstances } = require('./instances');
const versions = require('./versions');
const { prepareInstance, describeError } = require('./installer');
const fileCheck = require('./filecheck');
const { GameManager, buildLaunchOptions, countMods, memoryFor, priorityFor } = require('./launch');
const { createModrinth } = require('./modrinth');
const { createContent } = require('./content');
const { createModpacks } = require('./modpacks');
const { createOptimizer, disableCrashing, retireMods, isOurs, writeOptionsPreset, readGraphics, setGpuPreference, recommend, performanceModsIn, maxFpsFor, presetOfOptions, presetValues, untouchedGraphics, autoPreset, onlyCardInside, weakComputer, OPTION_PRESETS, PERFORMANCE_MODS } = require('./optimizer');
const { createShaders, readIrisConfig, writeIrisConfig } = require('./shaders');
const { GAME_EXTRAS } = require('./extras');
const { readJarMeta } = require('./jarmeta');
const { createProgress } = require('./progress');
const { ping } = require('./serverping');
const { createNewsFeed, alertVisible, closeAlert, newestAt } = require('./news');
const { createSelfUpdate, updatesBase, isNewer } = require('./selfupdate');
const { APP_VERSION, userAgent } = require('./net');
const { systemInfo, refreshRate } = require('./system');
const { majorOf, javaMajorFor, detectJavaMajor } = require('./java');
const { jvmArgs, effectivePreset, smoothFits, zgcSupported, initialMemory, weakMemory, ZGC_MIN_MB } = require('./jvm');
const { LOADER_NAMES } = require('./installer');
const { createCommunity } = require('./community');
const { listScreenshots, removeScreenshot, screenshotPath, readScreenshot, saveEdited } = require('./gallery');
const { loadHammerClient, syncHammerClient, rewriteLauncherFile, plusPage, javaNeed, supports, compareVersions } = require('./hammerclient');
const { isLegacy } = require('./legacyfabric');
const { updateNotice, writeGameNotice, told: updateTold } = require('./updatenotice');
const { createReleaseWatch } = require('./releasewatch');
const gameShare = require('./gameshare');
const gameEffects = require('./gameeffects');
const gameLook = require('./gamelook');
const gameMenus = require('./gamemenus');
const gameWindow = require('./gamewindow');
const { createNowPlaying } = require('./nowplaying');
const { createClips, listClips, clipPath } = require('./clips');
const { createClipEdit } = require('./clipedit');
const { createLyrics } = require('./lyrics');
const serverList = require('./servers');
const worldSaves = require('./worlds');
const diskCleanup = require('./cleanup');
const { shareLog, redact, tail } = require('./logshare');
const { createSocial } = require('./social');
const { createChat, cleanJoin } = require('./chat');
const { createHammers } = require('./hammers');
const { createWishWatch } = require('./wishwatch');
const { createEventNow } = require('./eventnow');
const { createSeason } = require('./season');
const { createReforge } = require('./reforge');
const { createBundles } = require('./bundles');
const { createSkins, MAX_LIBRARY, PLUS_LIBRARY } = require('./skins');
const { createPlus, cleanUuid } = require('./plus');
const { createShopApi } = require('./shopapi');
const { createCodeItems, isItemCape } = require('./codeitems');
const { plusCovers } = require('./plusset'); // what an active Hammer+ gives for free – the rest is bought in the Sklep
const { createPlaying } = require('./playing');
const { createHere } = require('./herenow');
const { createReferral } = require('./referral');
const { TIP: MEDAL_TIP } = require('./medal');
const { createLan, worldName: lanWorldName } = require('./lan');
const { createGamePlaces } = require('./gameplace');
const friendJoin = require('./friendjoin');
const cloudSync = require('./cloud');
const { createBackgrounds, createMenuBackground, EXTENSIONS, pngSize } = require('./background');
const { loadCapes, CUSTOM: CUSTOM_CAPE, DESIGN: DESIGN_CAPE } = require('./capes');
const capeDesigns = require('../renderer/js/capedesign2').any; // the codes of both kinds
const { loadCosmetics, cleanLook, wearsAny, SLOTS: COSMETIC_SLOTS, KEYS: COSMETIC_KEYS, STYLE_SLOTS, ITEM_SKIN_SLOTS, WARDROBE_SLOTS, TRAVEL_SLOTS } = require('./cosmetics');
/** The slots kept apart from the five first ones: item skins, the style (title, entrance, walk, pose), the wardrobe – each settings key holds an id or ''. */
const MORE_SLOTS = [...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, ...WARDROBE_SLOTS, ...TRAVEL_SLOTS];
const autoBackup = require('./autobackup');
const officialGame = require('./official');
const recipes = require('./recipe');
const invites = require('./invite');
const { createFeatured } = require('./featured');
const { createSpecialServers } = require('./specialservers');
const fpsTest = require('./benchmark');
const playSummary = require('./playsummary');
const { createUpdates, createUpdateWatch } = require('./updates');
const versionMove = require('./versionmove');
const { createScreenshotShare } = require('./screenshare');
const { createLaptop } = require('./laptop');
const { createPowerPlan } = require('./powerplan');
const gameOptions = require('./gameoptions');
const { createImporter } = require('./importer');
const { createBringer } = require('./bring');
const { rememberServer } = require('./shortcuts');
const drawApi = require('./drawapi');
const tuning = require('./tuning');
const steadyFps = require('./steadyfps');
const gameGpu = require('./gamegpu');
const modCheck = require('./modcheck');
const { createModScan } = require('./modscan');
const { createNetTest } = require('./nettest');
const modFit = require('./modfit');
const preflight = require('./preflight');
const { createPotato } = require('./potato');
const { createMaxFps, RENDER_SCALE } = require('./maxfps');
const { createHost } = require('./host');
const { createPlayit } = require('./playit');
const { ensureJava } = require('./java');
const { createDispatcher } = require('./installer');

/**
 * `trash(path)` moves a file or folder to the system trash (Electron's shell.trashItem in main.js). Without it –
 * in the tests – worlds and backups are simply deleted.
 * `clientDir` is the bundled Hammer Client folder (versions.json + one jar per Minecraft version); `clientJar` is the
 * old single jar for 1.21 / 1.21.1. `versionsApi` replaces the version lists in the tests.
 * `pickFile({ title, filters })` opens the system's file dialog and resolves with a path or null (Electron's
 * dialog in main.js); `saveFile({ title, defaultName, filters })` is the "save as" dialog. `convertImage(data, { maxWidth, maxHeight })` makes PNG bytes that fit that size out of a
 * picture (Electron's nativeImage). `capes` is the list of Hammer+ capes (capes.json). `prepareFn` installs what an
 * instance needs before a start (the tests replace it, so a start needs no downloads). `t(text)` gives the names
 * the launcher makes up itself ("(kopia)", "Skórka z konta") in the player's language (main.js: i18n.js); without it they are Polish.
 * `appVersion` is the running launcher's version (app.getVersion()). `updater` is electron-updater's autoUpdater
 * and `updateSupport` says whether this build can replace itself (selfupdate.js → updateSupport) – main.js loads
 * the updater only where it can; `updateLog(line)` writes the updater's log. Without them the launcher only
 * tells that a newer version exists. `onBattery()` says whether the computer runs on battery now (Electron's
 * powerMonitor – „Tryb laptopa”); `importPlaces` { minecraft, dirs [{ kind, dir }] }
 * replaces the usual folders of the other launchers and clients (otherclients.js) in tests.
 * `openUrl(url)` opens an https address in the system browser (main.js) – the payment page of a pack of młotki.
 * `mediaSource` reads the song that plays on the computer (mediasource.js) and `squarePicture(bytes)` makes its cover a
 * square PNG – „Co teraz gra” in the game; without them the game hears nothing about music.
 * recorder (recorder.js – a hidden window) + clipsDir(): „Klipy z gry”; without them nothing is recorded.
 * `hostParts` replaces pieces of „Mój serwer” in the tests (host.js, playit.js).
 */
function createServices({ root, config, accounts, emit = () => {}, fetchFn = (...a) => fetch(...a), presence = null, gpuInfo = () => null, display = () => null, launchFn, clientDir = null, clientJar = null, trash = null, versionsApi = versions, officialDir = null, pickFile = null, saveFile = null, convertImage = null, copyImage = null, capes = loadCapes(), now = () => Date.now(), prepareFn = prepareInstance, t = (text) => text, gameLanguage = () => 'pl_pl', appVersion = APP_VERSION, updater = null, updateSupport = { supported: false, reason: 'dev' }, updateLog = () => {}, downloadKey = () => null, medalRunning = async () => false, onAir = async () => null, airEvery = 20_000, onBattery = () => false, importPlaces = null, openUrl = null, powerRun = null, powerPlatform = process.platform, pingFn = ping, mediaSource = null, squarePicture = null, recorder = null, clipsDir = null, windowOpen = () => true, hostParts = {}, giftsSpread = 30_000 }) {
  const paths = createPaths(root);
  fs.mkdirSync(paths.instances, { recursive: true });
  // A launcher that has been used before (it has its settings) – told apart from a fresh install for „Co nowego”.
  const usedBefore = fs.existsSync(paths.settings);
  const store = createSettings(paths.settings);
  const instances = createInstances(paths, { t, lang: gameLanguage });
  // An instance whose copy or modpack install was cut off – the launcher was closed or the computer shut down half-way –
  // is only half there. It goes now, like one whose copy or install failed (tried again next time when a file is held).
  for (const leftover of instances.list().filter((i) => i.unfinished)) {
    try {
      instances.remove(leftover.id);
    } catch {
      // held by another program – the next start tries again
    }
  }

  /* ── Hammer+ ── */
  const allAccounts = () => accounts.list?.() ?? [];
  /** The account the launcher plays with: the selected one, else the first (like the PLAY button). */
  let actingFor = null; // (only inside asAccount)
  const selectedAccount = () => (actingFor && allAccounts().find((a) => a.id === actingFor)) || (allAccounts().find((a) => a.id === store.get().selectedAccount) ?? allAccounts()[0] ?? null);
  /** Its id – what a running game is remembered by. */
  const playerId = () => selectedAccount()?.id ?? store.get().selectedAccount ?? null;
  /**
   * What account `id` has and wears, also while another one is picked: a start takes a minute, and the game that comes up is
   * still the one's whose GRAJ it was. `fn` answers at once – nothing in it may be waited for.
   */
  function asAccount(id, fn) {
    const before = actingFor;
    actingFor = id;
    try {
      return fn();
    } finally {
      actingFor = before;
    }
  }
  const playsAs = new Map(); // instance id → the account its game was started with
  const clientIn = new Map(); // instance id → is Hammer Client in the game started last
  const plus = createPlus({ file: path.join(root, 'plus.json'), publicKey: config.plusPublicKey, selected: selectedAccount, accounts: allAccounts, now });
  const plusKey = (st) => JSON.stringify([st.active, st.until, st.reason, st.account?.id ?? null, st.selected?.id ?? null]);
  let plusSeen = plusKey(plus.status());
  let plusTimer = null;
  /**
   * Called whenever Hammer+ may have changed (a code pasted or removed, another account picked): tells the window
   * when it did, and wakes up again at the moment the code runs out – so Hammer+ ends while the launcher is open.
   */
  function plusChanged() {
    const st = plus.status();
    clearTimeout(plusTimer);
    if (st.active && st.until) {
      plusTimer = setTimeout(plusChanged, Math.min(Math.max(st.until * 1000 - now(), 0) + 500, 2 ** 31 - 1));
      plusTimer.unref?.();
    }
    if (plusKey(st) !== plusSeen) {
      plusSeen = plusKey(st);
      emit('plus:status', st);
      lookToGames(); // a game that runs now gets (or loses) the Hammer+ look at once
    }
    return st;
  }
  /**
   * Hammer+ picks up a longer code by itself – a renewal bought on the website or a „Zaproś znajomego” reward: the shop
   * is asked with the code the launcher holds (the window asks at start, every six hours and when the Hammer+ page
   * opens; at most every ten minutes) – and, when the selected account holds no code here, its own (restorePlus).
   * → { renewed, restored, status }
   */
  let plusAsked = -Infinity;
  async function refreshPlus({ force = false } = {}) {
    if (!plus.configured || (!force && now() - plusAsked < 10 * 60_000)) return { renewed: false, status: plus.status() };
    plusAsked = now();
    if (force) plusLooked.delete(cleanUuid(selectedAccount()?.id ?? '')); // Hammer+ was just paid in the Sklep: the account's own code now
    let renewed = false;
    let gone = false;
    for (const code of plus.held().slice(0, 5)) {
      const res = await shop.freshPlus(code).catch(() => null);
      if (res?.taken) gone = plus.taken(code, res.code) || gone; // the owner took Hammer+ from this account
      else if (res?.code && plus.adopt(res.code)) renewed = true;
    }
    const { restored } = await restorePlus({ quiet: true }).catch(() => ({ restored: false })); // no code here yet: the account's own
    await reportPlus(); // the codes held now – also a renewal just picked up – for the Discord role
    const status = plusChanged();
    if (gone) shareCape().catch(() => null); // what the account owns itself is still worn – others see that
    return { renewed, restored, status };
  }
  /**
   * Hammer+ belongs to the Minecraft account, not the computer: when the selected account holds no running code here (a
   * second computer, a fresh install), the shop is asked with the account's own Minecraft sign-in and hands back its
   * running code – the very code from the DM (shopapi.accountPlus). All by itself, nothing to click: at start, every six
   * hours, when the Hammer+ page opens and when an account is signed in or picked – at most every ten minutes per
   * account, and never for an account whose code was removed here by hand (until it signs in again). A code brought back
   * is told to the window as 'plus:restored' and to the shop for the Discord role (unless `quiet`: refreshPlus does both
   * itself). Never throws. → { restored, status }
   */
  const plusLooked = new Map(); // account → when the shop was last asked about it
  async function restorePlus({ quiet = false } = {}) {
    const me = selectedAccount();
    const answer = (restored) => ({ restored, status: plusChanged() });
    if (!plus.configured || !me || plus.token()) return answer(false);
    const mc = cleanUuid(me.id);
    if (plus.removedByHand(mc) || now() - (plusLooked.get(mc) ?? -Infinity) < 10 * 60_000) return answer(false);
    plusLooked.set(mc, now()); // before the first await: a call meanwhile (sign-in → account picked → refresh) does not ask again
    let res = null;
    try {
      const auth = await accounts.launchAuth(me.id);
      res = await shop.accountPlus(auth.accessToken);
    } catch {
      return answer(false); // offline, a sign-in to renew, an older shop – the next time asks again
    }
    // The account may have been switched meanwhile: restore() takes only a code of the account selected now.
    if (!res?.code || !plus.restore(res.code)) return answer(false);
    const done = answer(true);
    if (!quiet) {
      reportPlus().catch(() => null); // the 💎 Hammer+ role follows the code to this computer
      emit('plus:restored', done.status);
    }
    return done;
  }
  /**
   * The 💎 Hammer+ role on our Discord follows the code in this launcher: the shop is told which running codes are here
   * and which Discord account the Discord app on this computer is signed in to (discordrpc.js whoami – nothing else is
   * read) – after a code is pasted, with refreshPlus (start, every six hours, the Hammer+ page) – and that a code was
   * removed (plus.remove). The shop gives the role for as long as the code runs, and takes it away when it ends or
   * goes. → { role, name, at } – what the shop answered for the selected account's code (the Hammer+ page shows it),
   * role null when nothing was asked; told to the window as 'plus:role'.
   */
  let plusRole = { role: null, name: null, at: 0 };
  let plusBeside = null; // the Discord account the shop heard last with the code of the selected account – null: none yet
  async function reportPlus() {
    const running = plus.held().filter((code) => plus.runs(code)).slice(0, 5);
    if (!running.length) return plusRole;
    const me = (await presence?.whoami?.().catch(() => null)) ?? null;
    const mine = plus.token();
    let answer = null;
    for (const code of running) {
      const res = await shop.plusHolder(code, me?.id ?? null).catch(() => null);
      if (res && (code === mine || !answer)) answer = res;
    }
    if (answer) {
      plusBeside = me?.id && answer.role !== 'offline' ? `${mine}|${me.id}` : null; // (the bot away: said again)
      plusRole = { role: answer.role, name: me?.name ?? null, at: now() };
      emit('plus:role', plusRole);
    }
    return plusRole;
  }
  /**
   * Discord often starts after the launcher, or is not open when Hammer+ comes: a look every five minutes (main.js) – the
   * Discord app on this computer is asked, and the shop only when it names an account that was not told with this code yet.
   */
  async function watchPlusRole() {
    const mine = plus.token();
    if (!mine) return plusRole;
    const me = (await presence?.whoami?.().catch(() => null)) ?? null;
    return me?.id && plusBeside !== `${mine}|${me.id}` ? reportPlus() : plusRole;
  }
  /** A code (or every code of an account) left the launcher: the shop hears it, so the Discord role goes too. */
  function releasePlus(before) {
    const still = new Set(plus.held());
    for (const code of before) if (!still.has(code)) shop.plusRelease(code).catch(() => null);
    if (!plus.token()) {
      plusRole = { role: null, name: null, at: now() };
      emit('plus:role', plusRole);
    }
  }
  /**
   * A gift code just worked („Kod-prezent”, codeitems.js cleanGift): its Hammer+ code is stored like a pasted one (the
   * account is the selected one – the shop gave it to that sign-in), the wallet is asked again and a running game gets
   * the new looks. Never throws. → the gift for the window: `plus.active` says whether Hammer+ runs now; the code itself
   * stays here.
   */
  async function giftTaken(gift) {
    const { code: plusCode, ...plusRest } = gift.plus ?? {};
    if (plusCode) {
      try {
        plus.activate(plusCode);
        reportPlus().catch(() => null); // the 💎 Hammer+ role follows the code
      } catch {
        // not for this sign-in after all (an account switched meanwhile) – the shop brings it back with the account's own sign-in
        plusLooked.clear();
        restorePlus().catch(() => null);
      }
    }
    const st = plusChanged();
    if (gift.hammers) await hammers.refresh().catch(() => null); // 'hammers:update' – the balance in the title bar
    lookToGames();
    return { ...gift, plus: gift.plus ? { ...plusRest, active: Boolean(st.active) } : null };
  }
  /**
   * „Prezent dla Ciebie!”: the team gave this account something without a code (codeitems.js presents). The website is asked
   * at start, when an account is picked or signed in, every six hours – and within seconds of a new present with Znajomi
   * switched on (the chat's waiting question is answered – chat.js onGift), else within minutes: the news feed says when the
   * last one was given. What is new goes to the window ('gifts:new'), the wallet, Hammer+ and a
   * game that runs follow by themselves. At most one question at a time; never throws. → the presents not shown yet
   */
  let giftsAsked = null;
  function checkGifts() {
    giftsAsked ??= (async () => {
      const me = selectedAccount();
      if (!me) return [];
      await codeItems.refresh().catch(() => null); // offline, a sign-in to renew – the next time asks again
      return tellGifts(me);
    })().finally(() => (giftsAsked = null));
    return giftsAsked;
  }
  async function tellGifts(me = selectedAccount()) {
    const fresh = me && cleanUuid(selectedAccount()?.id ?? '') === cleanUuid(me.id) ? codeItems.presents(me.id) : [];
    if (!fresh.length) return [];
    if (fresh.some((g) => g.plus)) await refreshPlus({ force: true }).catch(() => null);
    if (fresh.some((g) => g.hammers)) await hammers.refresh().catch(() => null);
    lookToGames();
    const list = presentsNow(fresh);
    emit('gifts:new', list);
    return list;
  }
  /** As the window shows them: Hammer+ as it runs now, the wallet as it is now. */
  function presentsNow(list = codeItems.presents()) {
    const st = plus.status();
    const balance = hammers.state?.()?.balance;
    return list.map((g) => ({
      ...g,
      hammers: g.hammers ? { ...g.hammers, balance: Number.isInteger(balance) ? balance : null } : null,
      plus: g.plus ? { days: g.plus.days, had: g.plus.had, until: st.active ? st.until : 0, active: Boolean(st.active) } : null,
    }));
  }
  let codeItems = null; // Przedmioty na kod (codeitems.js) – made once the shop API is there (below)
  /**
   * What a code gives without Hammer+ (Przedmioty na kod): the selected account holds this cape (a picture on a code, or
   * a Hammer+ cape handed out with one) or this cosmetic – the Hammer+ gate lets it through.
   */
  function heldByCode(key, value, next) {
    if (!codeItems || !value) return false;
    const open = codeItems.unlocked();
    if (key === 'hammerCape') return isItemCape(value) ? Boolean(codeItems.capeItem(value)) : open.capes.includes(value);
    if (key === 'cosmeticHalo') return open.halo.includes(next.cosmeticHaloStyle || 'halo');
    const slot = { cosmeticWings: 'wings', cosmeticHat: 'hat', cosmeticPet: 'pet', cosmeticTrail: 'trail', ...Object.fromEntries(MORE_SLOTS.map((s) => [COSMETIC_KEYS[s], s])) }[key];
    return Boolean(slot) && (open[slot] ?? []).includes(value);
  }
  /** The look keys of the settings and the slot of the catalogue each one wears. */
  const LOOK_KEYS = [['hammerCape', 'cape'], ['cosmeticWings', 'wings'], ['cosmeticHalo', 'halo'], ['cosmeticHat', 'hat'], ['cosmeticPet', 'pet'], ['cosmeticTrail', 'trail'], ...MORE_SLOTS.map((s) => [COSMETIC_KEYS[s], s])];
  /** What a look key wears: the id ('' = nothing) – the halo by its style. */
  const lookId = (s, key) => (key === 'cosmeticHalo' ? (s.cosmeticHalo ? s.cosmeticHaloStyle || 'halo' : '') : String(s[key] ?? ''));
  /** Why a thing Hammer+ does not give cannot be worn – the Sklep sells it (with Hammer+ for less). */
  const outsideText = (name) => (plus.status().active ? `„${name}” nie wchodzi w Hammer+ – kupisz to w Sklepie za młotki (z Hammer+ taniej).` : `„${name}” kupisz w Sklepie za młotki.`);
  /**
   * A look picked now that neither Hammer+'s set (plusset.js – the website's switches) nor the account (bought, a code,
   * a prize) has: the sentence to refuse it with – null when every new pick is fine. The free capes, one's own picture,
   * a design and an item cape keep their own rules (capeAllowed).
   */
  function outsidePlus(before, next) {
    for (const [key, slot] of LOOK_KEYS) {
      const id = lookId(next, key);
      if (!id || id === lookId(before, key)) continue;
      if (key === 'hammerCape' && (isItemCape(id) || !capeInfo(id) || capeInfo(id).free)) continue;
      if (plusCovers(codeItems?.plusSet(), slot, id) || heldByCode(key, next[key], next)) continue;
      // a season's thing is only won („Sezon”) – unless the owner put it into the Sklep once its month was over
      const season = slot === 'cape' ? capeInfo(id)?.season : cosmeticList.find((c) => c.slot === slot && c.id === id)?.season;
      return season ? `„${nameOfLook(slot, id)}” to nagroda z sezonu – wbijasz ją, grając, w Sklepie → „Sezon”.` : outsideText(nameOfLook(slot, id));
    }
    return null;
  }
  let music = null; // „Co teraz gra” (nowplaying.js) – made below
  let clipper = null; // „Klipy z gry” (clips.js) – made below
  /** The settings with the Hammer+ gate in front: a change that switches a paid feature on needs Hammer+ (or a code). */
  const settings = {
    get: store.get,
    set(patch) {
      const before = store.get();
      const next = sanitize(patch ?? {}, before);
      const locked = plusOnly(before, next, heldByCode);
      if (locked.length) {
        // a look outside Hammer+'s set: the Sklep, whether Hammer+ runs or not
        const outside = outsidePlus(before, next);
        if (outside) throw new Error(outside);
        plus.need(locked[0]);
      }
      const saved = store.set(patch);
      if (saved.selectedAccount !== before.selectedAccount) {
        plusChanged();
        restorePlus().catch(() => null); // Hammer+ follows the account: its code comes from the shop when it is not here
        checkGifts().catch(() => null); // …and what the team gave it
      }
      if (saved.selectedAccount !== before.selectedAccount) here.beat();
      // Czat: another account's conversations, or friends switched on or off (a running game hears of it too).
      if (chatting && (saved.selectedAccount !== before.selectedAccount || saved.friendsOn !== before.friendsOn)) {
        chat.start();
        lookToGames();
      }
      // The background check for mod updates follows its switch at once.
      if (saved.modUpdateCheck && !before.modUpdateCheck) updateWatch.run().catch(() => null);
      if (!saved.modUpdateCheck && before.modUpdateCheck) updateWatch.clear();
      // „Aktualizuj automatycznie” switched on: an update that was only announced is fetched now.
      if (saved.autoUpdate !== before.autoUpdate) selfUpdate.refresh();
      // „Motyw świąteczny” switched: the window's icon follows at once (the hat on or off).
      if (saved.seasonTheme !== before.seasonTheme) emit('look:festive', seasonForGame() === 'christmas');
      // „Strażnik FPS” switched: a running game hears of it at once.
      if (saved.fpsGuard !== before.fpsGuard) {
        for (const kept of launchedWith.values()) kept.args.guard = saved.fpsGuard !== false;
        lookToGames();
      }
      // „Tryb laptopa” switched off: the player's own graphics come back now – in every instance, a running game with
      // Hammer Client included. Switched on: a game that runs on battery gets the lighter graphics at once.
      if (before.laptopMode !== false && saved.laptopMode === false) laptopOff();
      if (before.laptopMode === false && saved.laptopMode !== false) laptopOn();
      // Another strength of the mode: a game that runs on battery (with Hammer Client) follows at once.
      else if (saved.laptopMode !== false && saved.laptopLevel !== before.laptopLevel) laptopLevelChanged();
      // „Plan zasilania na czas gry” switched: off → the player's plan back now; on → a game that runs gets it now.
      if (Boolean(saved.powerPlan) !== Boolean(before.powerPlan)) (saved.powerPlan ? powerUp() : powerDown());
      // „Muzyka w grze” switched: a running game shows or drops the song at once.
      if (saved.musicInGame !== before.musicInGame) music?.changed();
      // „Klipy z gry”: on, off, longer, better – a game that runs is recorded so from now on.
      if (JSON.stringify(saved.clips) !== JSON.stringify(before.clips)) clipper?.changed();
      if (JSON.stringify([saved.gameMenus, saved.borderless]) !== JSON.stringify([before.gameMenus, before.borderless])) lookToGames();
      // „Pełny ekran bez ramki” back on „Tylko na live” while a game runs: is the player live right now?
      if (gameWindow.modeOf(saved.borderless) === 'live' && gameWindow.modeOf(before.borderless) !== 'live' && effectWatchers.size) lookOnAir(5000).then((news) => news && liveFound());
      return saved;
    },
  };
  const shop = createShopApi({ config, fetchFn, version: appVersion });
  /**
   * The website has just said that the selected account holds something else than the launcher knew (at the first start after an
   * install it knew nothing): what one wears of it shows in the window – the title over the head on Graj stayed away until the next
   * page (the owner, 30 December) – and in a game that runs.
   */
  function ownedChanged(mc) {
    if (cleanUuid(mc) !== cleanUuid(selectedAccount()?.id ?? '')) return;
    emit('codes:changed');
    lookToGames();
  }
  codeItems = createCodeItems({ dir: path.join(root, 'items'), shop, auth: () => accounts.launchAuth(settings.get().selectedAccount), account: () => selectedAccount(), now, onChange: ownedChanged, onPlusTaken: (mc, at) => plus.holdsFrom(mc, at) && refreshPlus({ force: true }).catch(() => null) });
  const backgrounds = createBackgrounds({ dir: path.join(root, 'theme') });
  const menuBackground = createMenuBackground({ dir: path.join(root, 'theme'), convert: convertImage });

  const modrinth = createModrinth({ fetchFn });
  const content = createContent({ modrinth, fetchFn });
  const modpacks = createModpacks({ modrinth, instances, fetchFn });
  // (the computer's graphics cards: a mod made for one kind of card is offered only where it can work)
  const optimizer = createOptimizer({ modrinth, content });
  const potatoPacks = createPotato({ paths });
  const maxFps = createMaxFps({ potato: potatoPacks, now });
  const shaders = createShaders({ modrinth, content });
  const bundles = createBundles({ modrinth, content });
  const skinStore = createSkins({ dir: path.join(root, 'skins'), fetchFn, t, limit: () => (plus.status().active ? PLUS_LIBRARY : MAX_LIBRARY) });
  const games = new GameManager(launchFn ? { launchFn } : {});
  games.setMaxListeners(40); // (every part of the launcher that follows a game listens by itself)
  /** What the launcher's file of each running game was written from at its start (syncClient) – see lookToGames. */
  const launchedWith = new Map();
  // „Gra teraz” on the Discord server: a random id per game session tells the website a game runs here (playing.js).
  const playingNow = createPlaying({ games, shop });
  // „Graj ze znajomymi”: the address e4mc gives a world opened to LAN, read from the game's output (lan.js).
  // (a world opened or closed is told to friends at once, not with the next minute's heartbeat)
  const lan = createLan({ games, modrinth, content, emit: (channel, payload) => (emit(channel, payload), channel === 'lan:state' && social.friends.beat()), instanceOf: (id) => instances.get(id), player: () => selectedAccount()?.name ?? null, website: config.website, now });
  // „Zaproś znajomego”: a Microsoft sign-in on this launcher is told to the website (referral.js).
  // (with the Discord app's account beside it – a referred friend counts by themselves, nothing to confirm)
  const referralSync = createReferral({ file: path.join(root, 'welcome.json'), accounts, shop, now, downloadKey, discordId: async () => (await presence?.whoami?.())?.id ?? null });
  const community = createCommunity({ config, fetchFn });
  // Znajomi, Ranking FPS, Zgłoś błąd, Galeria graczy – the website's community (social.js).
  const gameServers = new Map(); // instance id → the server a game was started into (friends see „gra na …”)
  // Where each game is now – a server joined from the game's own menu too, or a singleplayer world (gameplace.js);
  // a change reaches friends at once.
  const gamePlaces = createGamePlaces({ games, onChange: () => social.friends.beat() });
  const social = createSocial({ shop, accounts, account: () => selectedAccount(), settings: store, emit, now, activity: () => socialActivity() });
  // Czat (chat.js): messages between friends and in groups, with the same session.
  let chatting = false; // services.chat.start() was called (the launcher is up)
  const chat = createChat({ call: social.call, account: () => selectedAccount(), settings: store, emit, now, onRelease: (version) => releaseWatch.heard(version), onGift: () => setTimeout(() => (hammers.refresh().catch(() => null), checkGifts().catch(() => null)), Math.random() * Math.min(giftsSpread, 4000)).unref?.() });
  // Sklep i młotki 🔨 (hammers.js): the website keeps the wallet; what was bought is held like an item on a code, so a
  // running game hears about it at once (lookToGames).
  // „Taniej z Twojej listy życzeń” (wishwatch.js): the Sklep's state says it; asked again by itself a few minutes after the Polish midnight,
  // when „Okazja dnia” is another one – only for an account that has something on its list.
  const wishWatch = createWishWatch({ file: path.join(root, 'items', 'wishes.json'), emit, on: () => store.get().wishNotify !== false, now });
  let wishTimer = null;
  const wishState = (st) => {
    wishWatch.heard(st);
    clearTimeout(wishTimer);
    const left = st.daily?.resetsIn;
    if (!st.wishes?.keys.length || !(left > 0)) return;
    wishTimer = setTimeout(() => hammers.refresh().catch(() => null), left + (2 + Math.random() * 18) * 60_000);
    wishTimer.unref?.();
  };
  const hammers = createHammers({
    call: (...args) => social.call(...args),
    account: () => selectedAccount(),
    codeItems,
    pictureOf: (pathname) => shop.itemPicture(pathname),
    openUrl: async (url) => {
      if (!openUrl) throw new Error('Nie udało się otworzyć przeglądarki.');
      await openUrl(url);
    },
    emit,
    onChange: () => lookToGames(),
    // Hammer+ bought in „Hammer+ i młotki” (a plan or an offer): its code comes now, not with the six-hour round
    onPlus: () => refreshPlus({ force: true }),
    onXp: () => season.refresh(),
    onState: wishState,
    now,
  });
  // Przekuwanie (reforge.js): an own colour, a glow, specks and an engraved word on what one has for good.
  const reforge = createReforge({ dir: path.join(root, 'items'), call: (...args) => social.call(...args), account: () => selectedAccount(), emit, onChange: () => lookToGames(), onPaid: () => Promise.all([hammers.refresh(), season.refresh()]), now });
  // „Kto jest teraz online” on the team's panel (herenow.js): the launcher is open, or a game runs – every two minutes, nothing else.
  const here = createHere({
    call: (...args) => social.call(...args),
    account: () => selectedAccount(),
    accountOf: (instanceId) => playsAs.get(instanceId) ?? null,
    instance: (id) => ({ mcVersion: instances.get(id)?.mcVersion, client: clientIn.get(id) === true }),
    games,
    open: windowOpen,
  });
  // Sezon (season.js): 30 levels a month won by playing. What is taken is held like a bought thing.
  // „Wydarzenia” (eventnow.js): the mission of the day; its minutes are the season's.
  const eventNow = createEventNow({ call: (...args) => social.call(...args), emit, now });
  const season = createSeason({
    onPlayed: (answer) => eventNow.heard(answer),
    call: (...args) => social.call(...args),
    account: () => selectedAccount(),
    accountOf: (instanceId) => playsAs.get(instanceId) ?? playerId(),
    games,
    emit,
    pictureOf: (pathname) => shop.itemPicture(pathname),
    onGot: async (got) => {
      if (got.some((r) => r.type !== 'hammers')) await codeItems.refresh().catch(() => null);
      if (got.some((r) => r.type === 'hammers')) await hammers.refresh().catch(() => null);
      lookToGames();
    },
    onSpent: () => hammers.refresh(),
    now,
  });
  /** What the game draws, by slot, for the reforged extras – the cape too. */
  const wornForge = (cape = wornCape(), look = wornCosmetics()) => reforge.worn({ ...look, cape: capeInfo(cape) ? cape : '' });
  const busy = new Set(); // instances being prepared
  let longTasks = 0; // tasks with a progress bar that are running now (withProgress / withSteps)
  const making = new Map(); // instance id → 'copy' | 'modpack': still being copied or installed – on the list, not usable yet
  const copying = new Set(); // instances a copy is being made of („Duplikuj”) – one copy of each at a time
  // Read again each time it is needed – the index is tiny, and a rebuilt mod is picked up without a restart.
  const hammerClient = () => loadHammerClient({ dir: clientDir, jar: clientJar });
  const worldTasks = new Set(); // instances with a world backup or restore in progress
  const contentTasks = new Set(); // instances whose mods are being updated or put back
  const optimizing = new Set(); // instances „Zoptymalizuj wszystko” / „Zainstaluj” is working on
  const presetsWaiting = new Map(); // instance id → the graphics preset chosen while its game was running
  /** The main monitor's refresh rate in Hz (the graphics presets' frame limit follows it) – null when not known. */
  const refreshHz = () => {
    try {
      return refreshRate(display()?.refreshHz);
    } catch {
      return null;
    }
  };
  const benchRuns = new Map(); // instance id → the FPS test running there: { startedAt, seconds, world, worldName, snapshot }
  let lastSummary = null; // „Podsumowanie gry” of the last session, until it is dismissed or a game starts
  const updates = createUpdates({ content, modrinth });
  const updateWatch = createUpdateWatch({ list: () => instances.list(), check: (instance) => updates.check(instance), enabled: () => Boolean(store.get().modUpdateCheck), onChange: (status) => emit('updates:status', status), now });
  // „Udostępnij link”: the consent is the setting „Pytaj przed udostępnieniem zrzutu ekranu” switched off.
  const screenShare = createScreenshotShare({ config, fetchFn, now, consent: { given: () => !store.get().screenshotShareAsk, remember: () => store.set({ screenshotShareAsk: false }) } });
  const sessionWork = new Map(); // what still runs after a game session → what it does now: 'backup' (automatic backups), then 'cloud' (the cloud copy)
  const worldWork = new Set(); // world backups and restores the player started (worldTask)
  const QUIT_WAIT_MS = 3 * 60_000; // how long quitting waits for them at most (see beforeQuit)
  /** The cloud never reads or writes an instance whose game is running or being prepared. */
  const inGame = (instance) => games.isRunning(instance.id) || busy.has(instance.id);
  const cloud = cloudSync.createCloud({
    file: path.join(root, 'cloud.json'),
    api: shop,
    now,
    local: (previous) => cloudSync.collect({ settings: settings.get(), instances: instances.list(), skip: inGame, previous }),
    ready: () => codeItems.refresh(),
    take: (doc) => cloudSync.apply(doc, { settings, instances: instances.list(), skip: inGame, plusActive: plus.status().active }),
  });
  plusChanged(); // arms the timer for a code that ends while the launcher is open

  /* ── the shop's news and messages, and the launcher's own updates ── */
  /** The feed as the window gets it: without a message the player has closed, and with what „nowe” is measured against. */
  const feedView = (s) => ({ ...s, alert: alertVisible(s.alert, { closed: store.get().closedAlert, now: now() }) ? s.alert : null, seenAt: store.get().newsSeenAt });
  let giftsHeard; // the feed's `gifts` heard last (undefined: no answer since the start – the start asks by itself)
  const feed = createNewsFeed({
    api: shop,
    config,
    fetchFn,
    now,
    season: store.get().season, // the festive look from the first frame – the shop confirms (or ends) it a moment later
    onChange: (s) => {
      selfUpdate.setRelease(s.release, s.ok); // a newer version, and whether this one is still supported
      if (s.ok && s.season !== store.get().season) store.set({ season: s.season });
      if (s.ok) {
        // Something was given to players since the last look: this launcher asks for its own within half a minute – not all of them at once.
        if (giftsHeard !== undefined && s.gifts && s.gifts !== giftsHeard) setTimeout(() => checkGifts().catch(() => null), Math.random() * giftsSpread).unref?.();
        giftsHeard = s.gifts;
      }
      emit('news:update', feedView(s));
      emit('look:festive', (store.get().seasonTheme !== false ? s.season : null) === 'christmas'); // the window's icon (main.js)
    },
  });
  /** „Motyw sezonowy” as the game gets it: the shop's season, unless the player turned „Motyw świąteczny” off. */
  const seasonForGame = () => (store.get().seasonTheme !== false ? feed.peek().season : null);
  // A game that runs or is being started: the launcher never restarts or installs under it.
  const gameNoticed = new Map(); // instance → the version its running game was told about
  const selfUpdate = createSelfUpdate({
    updater,
    version: appVersion,
    feedUrl: updatesBase(config),
    support: updateSupport,
    publicKey: config.updatePublicKey,
    gameRunning: () => games.running.size > 0 || busy.size > 0,
    // …and never in the middle of an install, a copy, a world backup or a mod update: a restart would throw it away.
    working: () => making.size > 0 || copying.size > 0 || worldTasks.size > 0 || contentTasks.size > 0 || longTasks > 0,
    autoUpdate: () => store.get().autoUpdate !== false,
    onChange: (state) => {
      // „Co nowego” of a downloaded update is kept: after it installs it is shown once, even when the shop is offline then.
      if (state.status === 'ready' && state.latest && state.notes && store.get().updateNotes?.version !== state.latest) store.set({ updateNotes: { version: state.latest, notes: state.notes } });
      emit('selfupdate:state', state);
      // „Jest nowa aktualizacja”: a note above everything once per version (main.js) and a card and a line in the chat of
      // every game that runs now (updatenotice.js → Hammer Client).
      const notice = updateNotice(state);
      if (!notice) return;
      if (!updateTold(store.get().updateNotified, notice)) {
        store.set({ updateNotified: notice.key });
        emit('update:notify', notice);
      }
      for (const id of games.running.keys()) {
        if (gameNoticed.get(id) === notice.version) continue; // (the state changes with every per cent of the download)
        gameNoticed.set(id, notice.version);
        writeGameNotice(instances.get(id)?.dir, notice);
      }
    },
    log: updateLog,
    // An update that installed and still left this version running is not installed again by itself (a loop).
    tried: () => store.get().updateTried,
    remember: (attempt) => store.set({ updateTried: attempt }),
    now,
    userAgent: userAgent(appVersion),
  });
  // A new version is told within a minute or two of its publishing (releasewatch.js); the notes come with the shop's news.
  const releaseWatch = createReleaseWatch({
    ask: async () => (await shop.communityPublic('/release'))?.version ?? null,
    current: appVersion,
    found: () => Promise.all([selfUpdate.check(), feed.refresh({ force: true })]),
    now,
  });

  const sharing = recipes.createSharing({ instances, content, modrinth, versionsApi, serverList });
  const featured = createFeatured({ api: shop, now });
  const specialServers = createSpecialServers({ root, serverList, on: () => settings.get().specialServers !== false });
  // What the player is looking at before saying yes: a recipe read from a code or file, an invitation from a link.
  // The window gets a token and a description; the checked data itself stays here.
  const pendingRecipes = new Map();
  const pendingInvites = new Map();
  const remember = (map, value) => {
    const token = crypto.randomBytes(8).toString('hex');
    map.set(token, value);
    while (map.size > 8) map.delete(map.keys().next().value);
    return token;
  };

  games.on('log', (e) => emit('game:log', e));
  // Which graphics card the game draws on (gamegpu.js): Sodium names it once the game's window is up. A weak card
  // while the computer has a fast one is the usual reason for 20–30 FPS on a laptop: the window says so (main.js puts
  // a note above the game), Optymalizacja shows how to fix it and the FPS test remembers the card it measured.
  const gpuSeen = new Set(); // instances whose card was already seen in this run
  const javaUsed = new Map(); // instance id → the Java its game was started with (the file Windows' switch is for)
  games.on('state', (e) => {
    if (e.state === 'starting') gpuSeen.delete(e.instanceId);
  });
  games.on('log', (e) => {
    if (e.more || gpuSeen.has(e.instanceId)) return;
    const renderer = gameGpu.rendererOf(e.line);
    if (!renderer) return;
    gpuSeen.add(e.instanceId);
    try {
      const sys = systemInfo(gpuInfo(), display());
      const verdict = gameGpu.judge(renderer, sys.gpus.length ? sys.gpus : sys.gpu);
      if (instances.get(e.instanceId)) instances.patchInternal(e.instanceId, { gameGpu: { renderer, at: now(), java: javaUsed.get(e.instanceId) ?? null } });
      const bench = benchRuns.get(e.instanceId);
      if (bench) bench.snapshot.gpu = verdict.name;
      emit('game:gpu', { instanceId: e.instanceId, ...verdict });
    } catch {
      // only a hint – the game runs on whatever card it got
    }
  });
  // The card ran out of memory under Vulkan: this instance draws with OpenGL from now on, the others before their next start (drawapi.js).
  games.on('state', (e) => {
    if (e.state !== 'crashed' || !e.crash?.vulkan) return;
    const instance = instances.get(e.instanceId);
    if (!instance) return;
    e.crash = drawApi.afterCrash(instance, e.crash);
    if (!e.crash.fixed) return;
    try {
      instances.patchInternal(instance.id, { drawApi: drawApi.OPENGL });
      settings.set({ smallVram: true });
    } catch {
      // (written the next time it happens)
    }
  });
  /**
   * The computer's only card is the one inside the processor – or, asked about an instance, that game drew on such a card the last
   * time. (The cards are not known in the first seconds after the launcher's start → no: the next start asks again.)
   */
  function drawsInside(instance = null) {
    try {
      return onlyCardInside(systemInfo(gpuInfo(), display()).gpus) || onlyCardInside(instance?.gameGpu?.renderer ?? null);
    } catch {
      return false;
    }
  }
  // A crash, or no start at all: one of the game's own files may have gone bad on the disk – the next start reads all of them again.
  games.on('state', (e) => {
    if (e.state !== 'crashed' && !e.failed) return;
    const instance = instances.get(e.instanceId);
    if (instance) fileCheck.forget(paths, instance.mcVersion, instance.versionId);
  });
  games.on('state', (e) => emit('game:state', e));
  games.on('again', () => emit('toast', { kind: 'info', text: 'Mody potknęły się o siebie przy wczytywaniu, więc launcher uruchomił grę jeszcze raz.' }));
  games.on('state', () => selfUpdate.refresh()); // „Uruchom ponownie i zaktualizuj” is off while a game runs
  // Friends see „w grze” / „w launcherze” at once, not a minute later.
  games.on('state', (e) => {
    if (e.state === 'exited' || e.state === 'crashed') {
      gameServers.delete(e.instanceId);
      stopShare(e.instanceId);
      stopEffects(e.instanceId);
      music?.stopped(e.instanceId);
      clipper?.stopped(e.instanceId);
    }
    if (e.state === 'running' || e.state === 'exited' || e.state === 'crashed') social.friends.beat();
  });
  // A game ended. An FPS test is not a game session: it leaves its result and nothing else. After every real
  // session – also one that crashed – the play time is counted and the automatic world backups and the cloud
  // copy (Hammer+) run; one that ended normally gets its summary on the start screen.
  games.on('state', (e) => {
    if (e.state !== 'exited' && e.state !== 'crashed') return;
    if (!games.running.size) powerDown(); // the last game closed: Windows gets the player's power plan back
    if (e.failed) return; // it never started: nothing was played (the caller of start() shows the error)
    const bench = benchRuns.get(e.instanceId);
    benchRuns.delete(e.instanceId);
    const instance = instances.get(e.instanceId);
    if (!instance) return;
    // The graphics preset picked while this game was running: now that the game has written its options for the last time.
    const preset = presetsWaiting.get(e.instanceId);
    presetsWaiting.delete(e.instanceId);
    if (preset) {
      try {
        writePreset(instance, preset, refreshHz());
      } catch {
        // options.txt cannot be written this moment – the tab offers the preset again
      }
    }
    laptopAfterGame(instance); // „Tryb laptopa” turned off during the game: the player's graphics back right away
    if (e.benchmark || bench) {
      if (bench) finishBenchmark(instance, bench, e);
      return;
    }
    const playedMs = e.playedMs ?? 0;
    // The play time is a nicety. When instance.json cannot be written this very moment (a full disk, a file an
    // antivirus holds) the session still ends properly: an error thrown here would also keep the listeners after
    // this one from running – the launcher window would not come back.
    let after = instance;
    try {
      after = instances.patchInternal(instance.id, { playTimeMs: (instance.playTimeMs ?? 0) + playedMs }) ?? instance;
    } catch {
      after = instance;
    }
    // (the computer may have slept in between: what was played is shorter than the time since the start, and the worlds and
    // screenshots of this session are looked for since the start)
    const lastedMs = e.lastedMs ?? playedMs;
    afterSession(after, lastedMs);
    summarizeSession(after, e.state, playedMs, lastedMs);
    // The player profile on the website (a linked account only, never throws) and the last minutes of Sezon: „Zamknij launcher
    // po wyjściu z gry” waits for both – a moment, not for a website that is slow.
    tellBeforeQuit(Promise.allSettled([social.profile.playtime(playedMs, { as: playsAs.get(e.instanceId) }), season.settled()]));
  });

  const need = (id) => {
    const instance = instances.get(id);
    if (!instance) throw new Error('Nie ma takiej instancji.');
    return instance;
  };

  const MAKING = { copy: 'Ta instancja jeszcze się kopiuje – poczekaj, aż launcher skończy.', modpack: 'Ta paczka modów jeszcze się instaluje – poczekaj, aż launcher skończy.' };
  /** An instance still being copied or installed into is on the list, but nothing may start, change or remove it yet. */
  function complete(instance) {
    if (making.has(instance.id)) throw new Error(MAKING[making.get(instance.id)]);
    return instance;
  }

  /**
   * First start: one ready-to-play instance – Fabric with optimisation on, on the newest Minecraft release the
   * bundled Hammer Client has a jar for (custom menu, HUD). Without the mod: the configured version, else the newest.
   */
  /**
   * The newest Minecraft release the bundled Hammer Client has a jar for and `loader` has a build for – null without
   * the mod (or without a connection). `list`: Mojang's releases, newest first (asked for when not given).
   */
  async function newestForHammer(loader, list) {
    const client = hammerClient();
    if (!client.available || !['fabric', 'quilt'].includes(loader)) return null;
    list ??= await versionsApi.minecraftVersions();
    for (const id of [...client.versions].reverse()) {
      const release = list.find((v) => v.id === id && v.type === 'release');
      if (release && (await versionsApi.loaderVersions(loader, id).catch(() => [])).length) return release;
    }
    return null;
  }

  async function ensureDefaultInstance() {
    if (instances.list().length) return null;
    const def = config.defaultInstance ?? {};
    const list = await versionsApi.minecraftVersions();
    let loader = def.loader ?? 'fabric';
    const hasLoader = async (id) => (await versionsApi.loaderVersions(loader, id).catch(() => [])).length > 0;
    let mc = await newestForHammer(loader, list);
    if (!mc) {
      mc = (def.mcVersion && list.find((v) => v.id === def.mcVersion)) || list[0];
      if (loader !== 'vanilla' && !(await hasLoader(mc.id))) loader = 'vanilla';
    }
    const instance = instances.create({ name: def.name ?? config.brand ?? 'HammerShop', mcVersion: mc.id, loader, icon: 'hammer', optimized: loader !== 'vanilla' && def.optimized !== false, hammerClient: true });
    settings.set({ selectedInstance: instance.id });
    return instance;
  }

  const serwerow = (n) => `${n} ${n === 1 ? 'serwer' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'serwery' : 'serwerów'}`;

  /**
   * The server list is a file in the game folder, not part of the Microsoft account – a new instance would start
   * with an empty list. Once per instance the servers of the player's official Minecraft are added to it.
   */
  function seedServers(instance) {
    if (!officialDir || instance.serversImported || games.isRunning(instance.id)) return instance;
    let result;
    try {
      result = serverList.importFrom(instance, officialDir);
    } catch {
      return instance; // e.g. the list could not be saved – try again next time
    }
    if (!result.found) return instance; // no official Minecraft here (yet)
    if (result.added) emit('toast', { kind: 'ok', text: `Dodano ${serwerow(result.added)} z Twojego Minecrafta do instancji „${instance.name}”.` });
    return instances.patchInternal(instance.id, { serversImported: true }) ?? instance;
  }

  /**
   * Install everything, then start the game. Progress → 'game:progress', states → 'game:state'.
   * `server` ("host:port") joins that server, `world` (a folder in saves/) opens that world, `join` joins the
   * launcher's configured server. Returns { ok, memoryMb, versionId, worldOpened } – worldOpened is false when the
   * game version cannot open a world by itself and the player has to pick it in the game.
   * `benchmark` ({ seconds, worldName }, only from startBenchmark below) makes this start an FPS test: the two
   * arguments for Hammer Client are added to this one start – nothing of it is stored in the instance.
   */
  /**
   * Medal (a clip recorder) puts its own „Minecraft with Medal” on Discord, which may hide the launcher's status: once,
   * when a game starts while it runs, the player is told where Medal turns that off (medal.js). Never throws.
   */
  function medalTip() {
    if (!store.get().discordRpc || store.get().medalTipShown) return;
    Promise.resolve()
      .then(() => medalRunning())
      .then((running) => {
        if (!running || store.get().medalTipShown) return;
        store.set({ medalTipShown: true });
        emit('toast', { kind: 'info', text: MEDAL_TIP, ms: 20_000 });
      })
      .catch(() => null);
  }

  /* ── going live (onair.js): the program the player does it with, while a game runs – unless „Pełny ekran bez ramki” is „Zawsze” or „Nigdy” ── */
  let air = null;
  let airTimer = null;
  const asksAir = () => gameWindow.modeOf(settings.get().borderless) === 'live';
  /** Looks once; → true when that was news. A slow computer does not hold the start back. Never throws. */
  async function lookOnAir(ms = 1500) {
    if (air || !asksAir()) return false;
    const found = await Promise.race([Promise.resolve().then(onAir).catch(() => null), new Promise((r) => setTimeout(() => r(null), ms).unref?.())]);
    if (!found || !asksAir()) return false;
    air = found;
    return true;
  }
  /** Said once, and only when a game with Hammer Client really gets such a full screen. */
  function tellOnAir() {
    if (!air || !asksAir() || settings.get().liveTold) return;
    settings.set({ liveTold: true });
    emit('toast', { kind: 'info', text: `Działa ${air}, więc pełny ekran gry będzie bez ramki – okno czatu z live’a zostanie nad nim. Nie widać go? Odepnij czat jeszcze raz („Pop-out”). Zmienisz to w Ustawienia → Gra.`, ms: 18_000 });
    emit('game:live', { hides: false }); // (the launcher's window waits in the tray by now: main.js says it above the game)
  }
  /** Found while a game runs: the game hears about it, and so does the player. */
  function liveFound() {
    lookToGames();
    tellOnAir();
  }
  /**
   * A game without Hammer Client keeps its ordinary full screen (up to 26.2): whoever goes live hears why the chat will be gone – once per instance
   * while the launcher runs, at the start of the game or whenever the program is started later. Never in the way of the start, never throws.
   */
  const bareTold = new Set();
  async function liveWithoutClient(instance) {
    try {
      if (bareTold.has(instance.id) || gameWindow.modeOf(settings.get().borderless) === 'never' || compareVersions(instance.mcVersion, '26.3') >= 0) return;
      if (String(gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir)).get('fullscreen') ?? '').trim() !== 'true') return;
      const found = await onAir();
      if (!found || bareTold.has(instance.id)) return;
      bareTold.add(instance.id);
      emit('toast', { kind: 'warning', text: `Działa ${found}, a w tej instancji nie ma Hammer Client – na pełnym ekranie gra zasłoni okno czatu z live’a. Zagraj w oknie (F11) albo w instancji z Hammer Client.`, ms: 18_000 });
      emit('game:live', { hides: true });
    } catch {
      // not told
    }
  }
  /**
   * While a game runs: the program is mostly started after it (2 January, that streamer: „mam Minecrafta 1 odpalonego”), and it has to be found before
   * the player is back in the game – every 20 seconds, until it is known.
   */
  function watchOnAir() {
    if (airTimer) return;
    airTimer = setInterval(async () => {
      if (!games.running.size) {
        clearInterval(airTimer);
        airTimer = null;
        air = null;
        return;
      }
      if (effectWatchers.size && (await lookOnAir(5000))) liveFound();
      for (const id of [...games.running.keys()]) if (!effectWatchers.has(id) && instances.get(id)) await liveWithoutClient(instances.get(id));
    }, airEvery);
    airTimer.unref?.();
  }

  /* ── „Plan zasilania na czas gry” (powerplan.js, Windows) ── */
  const powerPlan = createPowerPlan({ file: path.join(root, 'powerplan.json'), run: powerRun, platform: powerPlatform, now });
  /** A game runs on mains power and the switch is on: Windows' „Wysoka wydajność” plan. Never in the way of anything. */
  function powerUp() {
    if (!powerPlan.supported || !settings.get().powerPlan || !games.running.size) return;
    try {
      if (onBattery()) return;
    } catch {
      // no power information: as on mains power
    }
    powerPlan.raise().catch(() => null);
  }
  /** The player's own plan back: no game runs any more, the laptop went on battery, or the switch was turned off. */
  function powerDown() {
    if (powerPlan.supported) powerPlan.lower().catch(() => null);
  }
  /** What the Optymalizacja tab shows: { supported, on, pending } – pending: the player's plan is waiting to go back. */
  const powerInfo = () => ({ supported: powerPlan.supported, on: Boolean(settings.get().powerPlan), pending: powerPlan.pending() });

  /* ── „Tryb laptopa” (laptop.js) ── */
  const laptop = createLaptop({ now });
  const laptopSent = new Map(); // instance id → { key: value }: what its running game was told to set since it started
  let orderId = 0;
  let powerTimer = null;
  const POWER_SETTLE_MS = 3000; // a cable that wobbles: the power source has to stay the same this long
  const batteryNow = () => {
    try {
      return Boolean(onBattery());
    } catch {
      return false; // no power information on this system: as on mains power
    }
  };
  const laptopToast = (kind, text, ms) => emit('toast', { kind, text, ...(ms ? { ms } : {}) });
  /** A running game with Hammer Client sets its video options the moment the launcher says so (not an FPS test). */
  const takesOrders = (instance) => games.isRunning(instance.id) && launchedWith.has(instance.id) && !benchRuns.has(instance.id);
  /**
   * Tells a running game to set these video options now (Hammer Client 2.8.1 reads its launcher file again within
   * two seconds). The order carries everything this game was told since it started, so one that was never read is
   * not lost. False when there is nothing to tell or the file could not be written.
   */
  function orderToGame(instance, set) {
    if (!Object.keys(set).length || !launchedWith.has(instance.id)) return false;
    const all = { ...(laptopSent.get(instance.id) ?? {}), ...set };
    orderId = Math.max(now(), orderId + 1);
    launchedWith.get(instance.id).options = { id: orderId, set: all };
    if (!writeGameFile(instance.id)) return false;
    laptopSent.set(instance.id, all);
    return true;
  }
  /**
   * Right before a game starts: on battery the lighter graphics for this session, on mains power (or with the switch
   * off) the player's own values back. A short note says what happened. Never in the way of the start. The switch is
   * read now – it may have been turned while the start was being prepared.
   */
  function laptopBefore(instance) {
    laptopSent.delete(instance.id);
    const battery = batteryNow();
    const res = laptop.before(instance, { on: settings.get().laptopMode !== false, battery, level: settings.get().laptopLevel });
    if (res.note) laptopToast('info', res.note, battery ? 9000 : 6000);
  }
  /**
   * Once per instance, right before its game starts: video settings that nobody has set yet (Minecraft's own – VSync
   * on, 120 FPS – see optimizer.untouchedGraphics) get the graphics preset advised for this computer, without VSync.
   * Looked at once (`graphicsAuto`: the preset written, or 'own' for settings the player had already set); not while
   * battery values of the laptop mode wait to go back. Settings taken from the official Minecraft are marked 'own'.
   */
  /**
   * The game's language in the spelling of the instance's version: before 1.11 „pl_PL”, later „pl_pl” – the other
   * spelling is not found and the game starts in English (a new instance, or one moved to another version).
   */
  function gameLangCase(instance) {
    try {
      const lang = String(gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir)).get('lang') ?? '').trim();
      if (!/^[a-z]{2,3}_[a-z]{2,3}$/i.test(lang)) return;
      const want = gameOptions.langFor(lang, instance.mcVersion);
      if (want !== lang) gameOptions.writeOptionsFile(instance.dir, { lang: want });
    } catch {
      // options.txt cannot be read or written this moment – the game keeps the language it finds
    }
  }
  /**
   * „Pełny ekran” in the launcher's settings, said in the game's own options (launch.js tells why not on its command line).
   * Switched off again, the instance gets its window back once (`fullScreen`: the launcher had switched it on there); a
   * player who goes full screen in the game itself (F11) with the switch off is left alone.
   */
  function fullScreen(instance) {
    const want = Boolean(settings.get().resolution?.fullscreen);
    try {
      const now = String(gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir)).get('fullscreen') ?? '').trim();
      if (want && now !== 'true') gameOptions.writeOptionsFile(instance.dir, { fullscreen: 'true' });
      if (!want && instance.fullScreen && now === 'true') gameOptions.writeOptionsFile(instance.dir, { fullscreen: 'false' });
      if (want !== Boolean(instance.fullScreen)) return instances.patchInternal(instance.id, { fullScreen: want }) ?? instance;
    } catch {
      // options.txt cannot be read or written this moment – the game opens the way it did last time
    }
    return instance;
  }
  /** A graphics preset into the instance – under „Potato graphics” when that is on, in place of the picture „Słaby komp” made (maxfps.js). */
  function writePreset(instance, preset, hz) {
    if (!maxFps.preset(instance, presetValues(preset, { refreshHz: hz, mcVersion: instance.mcVersion }))) writeOptionsPreset(instance.dir, preset, { refreshHz: hz, mcVersion: instance.mcVersion });
  }
  function autoGraphics(instance) {
    // (with „Słaby komp / laptop” the picture is the mode's – looked at at the first start after it was switched off)
    if (instance.graphicsAuto || laptop.has(instance) || maxFps.status(instance).weak.on) return instance;
    let values;
    try {
      values = maxFps.ownOptions(instance, gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir)));
    } catch {
      return instance; // options.txt cannot be read this moment – looked at again at the next start
    }
    let mark = 'own';
    if (untouchedGraphics(values)) {
      const hz = refreshHz();
      const sys = systemInfo(gpuInfo(), display());
      const preset = autoPreset(recommend({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, gpu: sys.gpus.length ? sys.gpus : sys.gpu, refreshHz: hz }, instance, countMods(instance.dir)).optionsPreset);
      try {
        writePreset(instance, preset, hz);
      } catch {
        return instance;
      }
      mark = preset;
      emit('toast', { kind: 'ok', text: `Ustawiono grafikę „${OPTION_PRESETS[preset].label}” – dobraną do Twojego komputera. Zmienisz ją w Optymalizacji.` });
    }
    try {
      return instances.patchInternal(instance.id, { graphicsAuto: mark }) ?? instance;
    } catch {
      return instance;
    }
  }
  /** What an instance would have without the laptop mode: its graphics preset, else the one advised for this computer. */
  function laptopBaseline(instance, current) {
    const hz = refreshHz();
    const own = presetOfOptions(current);
    if (own) return presetValues(own, { refreshHz: hz, mcVersion: instance.mcVersion });
    const sys = systemInfo(gpuInfo(), display());
    const advised = recommend({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, gpu: sys.gpus.length ? sys.gpus : sys.gpu, refreshHz: hz }, instance, 0);
    return presetValues(advised.optionsPreset, { refreshHz: hz, mcVersion: instance.mcVersion });
  }
  /**
   * Once, with the switch off: battery values that stayed in an options.txt with no record (Hammer Launcher 1.0.5
   * left them when the switch was turned off during a game) are taken off – the frame limit and the view go back
   * to what the instance's graphics preset says. Returns the names of the instances that were put right. An instance
   * that is busy this moment is looked at the next time (the launcher's next start, or the switch turned off again).
   */
  function laptopCleanup() {
    if (settings.get().laptopMode !== false || store.get().laptopCleaned) return [];
    const names = [];
    let complete = true;
    for (const instance of instances.list()) {
      if (games.isRunning(instance.id) || busy.has(instance.id) || making.has(instance.id)) {
        complete = false;
        continue;
      }
      try {
        if (laptop.repair(instance, (current) => laptopBaseline(instance, current)).changed.length) names.push(instance.name);
      } catch {
        complete = false; // options.txt held by something this moment
      }
    }
    if (complete) store.set({ laptopCleaned: true });
    return names;
  }
  const cleanedNote = (names) => `Tryb laptopa jest wyłączony – z instancji „${names[0]}”${names.length > 1 ? ` i ${names.length - 1} ${names.length === 2 ? 'innej' : 'innych'}` : ''} zdjęta lżejsza grafika, która po nim została (limit 60 FPS, krótszy zasięg widzenia).`;
  /**
   * The switch was turned off – off means off, everywhere and now:
   *   - an instance that is not running gets the player's own values back (the record stays until the next start
   *     checks them – a game the launcher does not know about may still write over them);
   *   - a running game with Hammer Client is told to set them at once; any other running game gets them the moment
   *     it closes (see the game's end above), and the player hears so;
   *   - battery values an old version left behind with no record are taken off (laptopCleanup).
   */
  function laptopOff() {
    let restored = 0;
    let live = 0;
    let waiting = 0;
    for (const instance of instances.list()) {
      if (!laptop.kept(instance)) continue;
      if (busy.has(instance.id) || making.has(instance.id)) {
        if (laptop.has(instance)) waiting += 1;
        continue;
      }
      if (games.isRunning(instance.id)) {
        if (!laptop.has(instance)) continue; // that game was told already
        if (takesOrders(instance)) {
          const { set } = laptop.liveOff(instance, laptopSent.get(instance.id));
          if (!Object.keys(set).length) continue; // nothing of the battery profile is left in that game
          if (orderToGame(instance, set)) live += 1;
          else waiting += 1; // (the record is kept: the game's end puts the values back)
        } else waiting += 1;
        continue;
      }
      if (laptop.restore(instance, { keep: true }).restored.length) restored += 1;
    }
    const cleaned = laptopCleanup();
    if (waiting) laptopToast('info', 'Tryb laptopa wyłączony – Twoje ustawienia grafiki wrócą, gdy zamkniesz grę.', 8000);
    else if (live) laptopToast('ok', 'Tryb laptopa wyłączony – Twoje ustawienia grafiki wróciły, także w otwartej grze.', 7000);
    else if (restored) laptopToast('ok', 'Tryb laptopa wyłączony – wróciły Twoje ustawienia grafiki.');
    else if (cleaned.length) laptopToast('ok', cleanedNote(cleaned), 9000);
  }
  /** Lighter graphics for the games that run with Hammer Client, now (the laptop is on battery). Returns how many. */
  function laptopLiveOn() {
    let live = 0;
    for (const instance of instances.list()) {
      if (!takesOrders(instance)) continue;
      const { set } = laptop.liveOn(instance, laptopSent.get(instance.id), settings.get().laptopLevel);
      if (!Object.keys(set).length) continue;
      if (orderToGame(instance, set)) live += 1;
      else laptop.restore(instance, { keep: true }); // not told: nothing is lighter there, the next start decides anew
    }
    return live;
  }
  /** The switch was turned on: a game that runs on battery (with Hammer Client) gets the lighter graphics at once. */
  function laptopOn() {
    if (!batteryNow()) return;
    if (laptopLiveOn()) laptopToast('info', 'Tryb laptopa włączony – laptop jest na baterii, więc otwarta gra przechodzi na lżejszą grafikę. Twoje ustawienia wrócą na zasilaczu.', 9000);
  }
  /** Another strength was picked: on battery, an open game with Hammer Client gets its values now. */
  function laptopLevelChanged() {
    if (!batteryNow()) return;
    if (laptopLiveOn()) laptopToast('info', 'Tryb laptopa: nowa moc oszczędzania działa już w otwartej grze.', 7000);
  }
  /**
   * The power cable was plugged in or pulled out (main.js, powerMonitor): with the switch on, a game that runs with
   * Hammer Client follows at once – lighter on battery, the player's own graphics on mains power. Other games follow
   * at their next start, as before. Waits a moment first: a wobbling cable must not flip the graphics back and forth.
   */
  function laptopPower() {
    if (powerTimer) clearTimeout(powerTimer);
    powerTimer = setTimeout(() => {
      powerTimer = null;
      try {
        // „Plan zasilania na czas gry”: never on battery, back when the cable is in again
        if (batteryNow()) powerDown();
        else powerUp();
        if (settings.get().laptopMode === false) return;
        if (batteryNow()) {
          if (laptopLiveOn()) laptopToast('info', 'Laptop na baterii – otwarta gra przechodzi na lżejszą grafikę. Twoje ustawienia wrócą na zasilaczu.', 9000);
          return;
        }
        let live = 0;
        for (const instance of instances.list()) {
          if (!takesOrders(instance) || !laptop.has(instance)) continue;
          const { set } = laptop.liveOff(instance, laptopSent.get(instance.id));
          if (orderToGame(instance, set)) live += 1;
        }
        if (live) laptopToast('ok', 'Laptop na zasilaczu – w otwartej grze wróciły Twoje ustawienia grafiki.', 7000);
      } catch {
        // the next start of the game decides anyway
      }
    }, POWER_SETTLE_MS);
    powerTimer.unref?.();
  }
  /**
   * The launcher started with the switch off: nothing of the laptop mode may be left anywhere. A record that is still
   * there (the launcher was closed while a game ran, or before the game closed) gives the player's values back, and
   * values an old version left behind are taken off once. Quiet unless something was put right.
   */
  function laptopStart() {
    try {
      if (settings.get().laptopMode !== false) return;
      let restored = 0;
      for (const instance of instances.list()) {
        if (!laptop.kept(instance) || games.isRunning(instance.id) || busy.has(instance.id) || making.has(instance.id)) continue;
        // (kept and checked once more at the next start: a game from before this launcher started may still be open)
        if (laptop.restore(instance, { keep: true }).restored.length) restored += 1;
      }
      const cleaned = laptopCleanup();
      if (cleaned.length) laptopToast('ok', cleanedNote(cleaned), 9000);
      else if (restored) laptopToast('ok', 'Tryb laptopa jest wyłączony – wróciły Twoje ustawienia grafiki.');
    } catch {
      // never in the way of the launcher's start
    }
  }
  /* ── performance mods with no build for this game yet ── */
  const LATE_EVERY = 20 * 3600_000;
  const LATE_WAIT = 4000;
  /** After an optimisation: the mods whose authors have not made a build for this game yet – asked about again once a day. */
  function lateOf(instance, planned) {
    const slugs = planned.mods.filter((m) => !m.available && !m.error).map((m) => m.slug);
    return slugs.length ? { for: `${instance.mcVersion}|${instance.loader}`, slugs, at: now() } : null;
  }
  /** Before a start: did one of them come out in the meantime? Then it goes in by itself. Never in the way of the start: four seconds at most. */
  async function takeLateMods(instance, progress) {
    const late = instance.lateMods;
    if (!instance.optimized || !late?.slugs?.length || late.for !== `${instance.mcVersion}|${instance.loader}` || Math.abs(now() - late.at) < LATE_EVERY) return instance;
    let timer;
    try {
      const planned = await Promise.race([optimizer.plan(instance, { only: late.slugs }), new Promise((r) => (timer = setTimeout(r, LATE_WAIT, null)))]);
      if (!planned) return instances.patchInternal(instance.id, { lateMods: { ...late, at: now() } }) ?? instance;
      const done = planned.mods.some((m) => m.available && !m.installed) ? await optimizer.installMods(instance, planned, { onProgress: (p) => progress.update('mods', p.done, p.total, p.label) }) : null;
      const names = (done?.added ?? []).map((m) => m.name);
      if (names.length) {
        emit('toast', { kind: 'ok', text: `${names.join(', ')}: wyszła wersja na Minecrafta ${instance.mcVersion}, więc launcher dodał to do modów FPS.` });
        emit('instances:changed', { instanceId: instance.id });
      }
      const failed = new Set(done?.failed ?? []);
      const left = planned.mods.filter((m) => m.error || !m.available || failed.has(m.name)).map((m) => m.slug);
      return instances.patchInternal(instance.id, { lateMods: left.length ? { ...late, slugs: left, at: now() } : null }) ?? instance;
    } catch {
      return instances.patchInternal(instance.id, { lateMods: { ...late, at: now() } }) ?? instance; // (no connection: tomorrow)
    } finally {
      clearTimeout(timer);
    }
  }

  /** A game closed with the switch off: what it wrote last may be the battery values – the player's go back now. */
  function laptopAfterGame(instance) {
    laptopSent.delete(instance.id);
    if (settings.get().laptopMode !== false || !laptop.kept(instance)) return;
    if (laptop.restore(instance).restored.length) laptopToast('ok', 'Tryb laptopa wyłączony – wróciły Twoje ustawienia grafiki.');
  }

  async function launch(instanceId, { join, server, world, benchmark = null } = {}) {
    let instance = complete(need(instanceId));
    // „Wymagana aktualizacja”: the shop no longer supports this version – only what it said just now counts.
    if (selfUpdate.status().required) throw new Error('Ta wersja launchera nie jest już wspierana. Zaktualizuj launcher, żeby grać dalej.');
    if (games.isRunning(instance.id)) throw new Error('Ta instancja już działa.');
    if (busy.has(instance.id)) throw new Error('Gra jest już przygotowywana.');
    // The game would change worlds while they are being read – the copy could get half of a save.
    if (copying.has(instance.id)) throw new Error('Poczekaj, aż launcher skończy kopiować tę instancję – potem uruchom grę.');
    if (worldTasks.has(instance.id)) throw new Error('Poczekaj, aż launcher skończy kopię zapasową świata – potem uruchom grę.');
    if (contentTasks.has(instance.id)) throw new Error('Poczekaj, aż launcher skończy aktualizację modów – potem uruchom grę.');
    // Half a set of mods (Iris in, its Sodium still on the way) does not start.
    if (optimizing.has(instance.id)) throw new Error('Poczekaj, aż launcher skończy instalację modów – potem uruchom grę.');
    recoverWorlds(instance); // a world swap a crash cut off is finished before the game sees the saves folder
    const joinAddress = server ? serverList.cleanAddress(server) : undefined;
    const openWorld = world && !joinAddress ? path.basename(worldSaves.worldDir(instance, world)) : undefined;
    busy.add(instance.id);
    const progress = createProgress((p) => emit('game:progress', { instanceId: instance.id, ...p }));
    try {
      const s = settings.get();
      const mine = playerId(); // (another account may be picked while this start is being prepared)
      const account = await accounts.launchAuth(s.selectedAccount);
      let prepared;
      try {
        prepared = await prepareFn({ paths, instance, settings: s, progress, instances, minJava: javaNeed(instance, hammerClient()) });
      } catch (err) {
        throw new Error(`Nie udało się przygotować gry: ${describeError(err)}. Sprawdź internet i spróbuj ponownie.`, { cause: err });
      }
      instance = seedServers(need(instance.id));
      // A new game version or loader in this instance: its mods are matched to it first (versionmove.js) – the old
      // builds would stop the game from starting. Without Modrinth the start waits: the next one tries again.
      if (versionMove.needsMatching(instance)) {
        progress.stage('mods', `Dopasowanie modów do Minecrafta ${instance.mcVersion}`);
        let moved;
        try {
          moved = await versionMove.matchMods({ content, modrinth, updates, instance, now: new Date(now()), onProgress: (p) => progress.update('mods', p.done, p.total, p.label) });
        } catch (err) {
          throw new Error(`Nie udało się dopasować modów do Minecrafta ${instance.mcVersion}: ${describeError(err)}. Sprawdź internet i spróbuj ponownie – mody dla poprzedniej wersji nie uruchomią się w nowej.`, { cause: err });
        }
        instance = instances.patchInternal(instance.id, { contentFrom: null }) ?? instance;
        const line = versionMove.summary(moved, instance.mcVersion);
        if (line) emit('toast', { kind: moved.disabled.length ? 'warning' : 'ok', text: line });
        updateWatch.set(instance.id, []); // what the check found was for the old version
        if (moved.updated.length || moved.disabled.length) emit('instances:changed', { instanceId: instance.id });
      }
      // Optimised instance: performance mods for this game version (once per version / loader).
      const optKey = `${instance.mcVersion}|${instance.loader}`;
      if (instance.optimized && instance.optimizedFor !== optKey && instance.loader !== 'vanilla') {
        progress.stage('mods', 'Instalacja modów wydajnościowych');
        try {
          const weakOn = maxFps.status(instance).weak.on; // („Słaby komp / laptop” keeps its whole set on another game version too)
          const planned = await optimizer.plan(instance, { turbo: weakOn, weak: weakOn, threads: weakOn ? os.cpus().length : null, without: clientScales(instance) ? ['renderscale'] : [] });
          const before = weakOn ? content.list(instance, 'mod') : [];
          const done = await optimizer.installMods(instance, planned, { onProgress: (p) => progress.update('mods', p.done, p.total, p.label) });
          // Something could not be downloaded this time (a blink of the network, Modrinth busy): the game starts
          // without it and the next two starts try again – not for ever, a mod may be gone for good.
          if (weakOn) modeTakes(instance, planned, before);
          const failed = [...new Set(done?.failed ?? [])];
          const tries = failed.length ? (instance.optimizeTries ?? 0) + 1 : 0;
          const giveUp = tries >= 3;
          instance = instances.patchInternal(instance.id, !failed.length || giveUp ? { optimizedFor: optKey, optimizeTries: 0, lateMods: lateOf(instance, planned) } : { optimizeTries: tries });
          if (failed.length) emit('toast', { kind: 'warning', text: giveUp ? `Nie udało się pobrać modów wydajnościowych: ${failed.join(', ')}. Dodasz je w zakładce Optymalizacja.` : `Nie udało się pobrać modów wydajnościowych: ${failed.join(', ')}. Launcher spróbuje ponownie przy następnym starcie gry.` });
        } catch (err) {
          emit('toast', { kind: 'warning', text: `Nie udało się dodać modów wydajnościowych: ${err.message}` });
        }
      }
      if (!benchmark) instance = await takeLateMods(instance, progress);
      // A performance mod an earlier launcher put in where its build crashes this game version is switched off.
      const crashing = disableCrashing(instance);
      if (crashing.length) emit('toast', { kind: 'info', text: `Wyłączono ${crashing.join(', ')} – ta wersja moda nie działa z Minecraftem ${instance.mcVersion} i psuła start gry.` });
      // A mod the launcher gives no more, because the game did not close with it: off once, the player may switch it on
      // again. (Not for an FPS test: it measures the instance as it is.)
      const gone = benchmark ? null : retireMods(instance);
      if (!benchmark && maxFps.status(instance).weak.on) scaleOurselves(instance);
      if (gone && gone.retired.length !== (instance.retired ?? []).length) instance = instances.patchInternal(instance.id, { retired: gone.retired });
      if (gone?.off.length) emit('toast', { kind: 'info', text: `Wyłączono ${gone.off.join(', ')} – przez niego Minecraft mógł zostać w tle po wyjściu z gry.` });
      // A performance mod (or Iris) that wants another Sodium than the one here stops the whole game: another version of it,
      // else it goes off. Only the launcher's own mods, and only when mods/ has changed since the last look.
      const fitted = await modFit.beforeStart(instance, { content, modrinth, may: isOurs }).catch(() => null);
      if (fitted?.changed.length) emit('toast', { kind: 'info', text: `Dopasowano ${fitted.changed.join(', ')} do reszty modów w Minecrafcie ${instance.mcVersion}.` });
      const misfits = fitted?.off.filter((name) => !fitted.why[name]) ?? [];
      if (misfits.length) emit('toast', { kind: 'warning', text: `Wyłączono ${misfits.join(', ')} – nie pasuje do reszty modów w Minecrafcie ${instance.mcVersion} i gra by się nie uruchomiła.` });
      for (const [name, why] of Object.entries(fitted?.why ?? {})) emit('toast', { kind: 'info', text: `Wyłączono ${name}, bo ${why}. Wróci sam, gdy usuniesz tamten mod.` });
      if (fitted?.changed.length || fitted?.off.length || fitted?.back.length) emit('instances:changed', { instanceId: instance.id });
      // „Potato graphics” and „Słaby komp / laptop”: the pack of this game version (the game is on the disk now) and
      // the options in its spelling. What goes wrong here never stands in the way of the start.
      try {
        const on = maxFps.status(instance);
        // (what „Tryb laptopa” lowered for the last session goes off first – laptopBefore() below works it out anew)
        if (on.weak.on || on.potato.on) laptop.restore(instance);
        const { potatoOff } = await maxFps.before(instance);
        if (potatoOff) emit('toast', { kind: 'info', text: 'Zdjęto paczkę Potato w menu gry, więc Potato graphics jest wyłączone – wróciły zwykłe tekstury i ustawienia.' });
      } catch {
        emit('toast', { kind: 'warning', text: 'Nie udało się przygotować paczki Potato – gra uruchomi się ze zwykłymi teksturami.' });
      }
      // Video settings nobody has set yet: the preset for this computer, before Hammer Client is told which one it is.
      // Not for an FPS test – it measures the settings as they are and leaves the instance untouched.
      if (!benchmark) instance = autoGraphics(instance);
      // Two frame limits nobody asked for: 30 FPS after a minute without a touch, 1 FPS behind another window (steadyfps.js).
      const steady = benchmark ? null : steadyFps.before(instance, { ours: Boolean(instance.optimized || OPTION_PRESETS[instance.graphicsAuto] || graphicsPreset(instance)), client: fpsTest.availability(instance, hammerClient()).ok });
      if (steady) instance = instances.patchInternal(instance.id, { steady }) ?? instance;
      gameLangCase(instance);
      if (!benchmark) instance = fullScreen(instance);
      if ((settings.get().smallVram || drawsInside()) && drawApi.before(instance)) instance = instances.patchInternal(instance.id, { drawApi: drawApi.OPENGL }) ?? instance;
      // „Serwer specjalny” on the game's own server list, once per instance (specialservers.js). The list is usually known
      // already (Graj shows it); a slow website holds the game back for a second and a half at most.
      if (!benchmark) {
        let late;
        try {
          const servers = await Promise.race([featured.list(), new Promise((r) => (late = setTimeout(r, 1500, [])))]);
          for (const name of specialServers.before(instance, servers)) emit('toast', { kind: 'info', text: `Dodano serwer partnera „${name}” do listy serwerów w grze. Usuniesz go tam jednym kliknięciem – sam nie wróci.` });
        } catch {
          // (servers.dat busy or damaged – tried again at the next start)
        } finally {
          clearTimeout(late);
        }
      }
      // Hammer Client (custom menu, module panel, HUD) for supported Fabric versions.
      let clientActive = false;
      try {
        // not awaited: the shop being slow or offline never holds the game back; said again now and then, so a look the
        // website lost comes back by itself
        shareCape({ atStart: true, as: mine }).catch(() => null);
        const res = await syncClient(instance, mine);
        clientActive = res.active;
        if (!res.active && res.reason === 'missing') emit('toast', { kind: 'warning', text: `Brak pliku Hammer Client dla Minecrafta ${instance.mcVersion} w launcherze – gra uruchomi się bez własnego menu.` });
      } catch (err) {
        emit('toast', { kind: 'warning', text: `Nie udało się przygotować Hammer Client: ${err.message}` });
      }
      if (!benchmark && !clientActive) liveWithoutClient(instance);
      // The FPS test is measured by the mod – without it the game would start and never close by itself.
      if (benchmark && !clientActive) throw new Error('Nie udało się przygotować Hammer Client w tej instancji, a to on mierzy FPS. Spróbuj ponownie.');
      if (s.gpuPreference || maxFps.status(instance).weak.on) await setGpuPreference(prepared.javaPath);
      javaUsed.set(instance.id, prepared.javaPath);
      progress.stage('launch');
      const modCount = countMods(instance.dir);
      let options = buildLaunchOptions({ paths, instance, settings: s, account, versionId: prepared.versionId, javaPath: prepared.javaPath, javaMajor: prepared.javaMajor, totalMem: os.totalmem(), cpuCores: os.cpus().length, modCount, config, join: join ? true : undefined, server: joinAddress, world: openWorld });
      // Optymalizacja: mods that fight each other and what would spoil this start, said once (startNotes).
      if (!benchmark) startNotes(instance, options.maxMemory, modCount);
      if (benchmark) {
        if (!options.quickPlaySingleplayer) throw new Error('Ta wersja Minecrafta nie otwiera świata sama, więc test FPS w niej nie zadziała.');
        const tunes = benchmark.tune != null; // „Dostrój do mojego komputera”: the game tries its settings instead (tuning.js)
        options = tunes ? tuning.withTuning(options, benchmark.tune) : fpsTest.withBenchmark(options, benchmark.seconds);
        if (tunes) tuning.before(instance);
        else fpsTest.clearResult(instance); // a result left by an earlier run must not be taken for this one
        benchRuns.set(instance.id, {
          startedAt: now(),
          ...(tunes && { tune: tuning.clampGoal(benchmark.tune) }),
          seconds: fpsTest.clampSeconds(benchmark.seconds),
          world: openWorld,
          worldName: benchmark.worldName ?? openWorld,
          // What the test ran with – remembered next to its numbers.
          snapshot: { mc: instance.mcVersion, loader: instance.loader, mods: modCount, optimization: performanceModsIn(content.list(instance, 'mod').filter((m) => m.enabled)), memoryMb: options.maxMemory, graphics: readGraphics(instance.dir) },
        });
      } else instances.patchInternal(instance.id, { lastPlayed: Date.now() });
      // A new game: the summary of the one before has had its time.
      if (lastSummary) {
        lastSummary = null;
        emit('play:summary', null);
      }
      // „Tryb laptopa”: not for an FPS test – it measures the player's own settings.
      if (!benchmark) laptopBefore(instance);
      let child = null;
      playsAs.set(instance.id, mine);
      clientIn.set(instance.id, clientActive);
      try {
        child = await games.start({ instance, options, priority: priorityFor(instance, s), benchmark: Boolean(benchmark), onExit: () => presence?.clear() });
        powerUp();
      } catch (err) {
        benchRuns.delete(instance.id);
        throw err;
      }
      if (benchmark) return { ok: true, memoryMb: options.maxMemory, versionId: prepared.versionId, worldOpened: true, benchmark: true };
      if (clientActive) startShare(instance);
      if (clientActive) watchEffects(instance);
      watchOnAir();
      if (clientActive) music?.started(instance.id, instance.dir);
      if (clientActive) clipper?.started(instance.id, instance.dir, instance.mcVersion);
      if (joinAddress) {
        gameServers.set(instance.id, joinAddress);
        // The Jump List's „Dołącz” (shortcuts.js): the servers joined last.
        store.set({ recentServers: rememberServer(store.get().recentServers, { instance: instance.id, address: joinAddress, at: now() }) });
      } else gameServers.delete(instance.id);
      const invite = await community.inviteSoon(300).catch(() => null); // the game runs already – Discord's card does not wait for the site
      // Discord's card: our Discord and the launcher's website (hammerclient.com); the shop only when there is no website.
      const site = /^https:\/\//.test(config.website ?? '') ? { label: 'Strona HammerClient', url: config.website } : config.shopUrl && { label: `Sklep ${config.brand ?? 'HammerShop'}`.slice(0, 32), url: config.shopUrl };
      const buttons = [invite && { label: 'Dołącz do Discorda', url: `https://discord.gg/${invite}` }, site].filter(Boolean);
      presence?.set({
        details: `Minecraft ${instance.mcVersion}${instance.loader !== 'vanilla' ? ` · ${LOADER_NAMES[instance.loader]}` : ''}`,
        state: `Gra przez ${config.name ?? 'Hammer Launcher'}`,
        timestamps: { start: Date.now() },
        // The launcher icon straight from the website – nothing has to be uploaded to the Discord application.
        assets: { large_image: /^https:\/\//.test(config.website ?? '') ? `${config.website.replace(/\/+$/, '')}/assets/launcher-icon.png` : 'logo', large_text: config.name ?? 'Hammer Launcher' },
        ...(buttons.length ? { buttons } : {}),
        // the game's own process: the status belongs to the running game, above other programs' (discordrpc.js)
      }, { pid: Number.isInteger(child?.pid) ? child.pid : null });
      medalTip();
      return { ok: true, memoryMb: options.maxMemory, versionId: prepared.versionId, worldOpened: openWorld ? Boolean(options.quickPlaySingleplayer) : undefined };
    } finally {
      busy.delete(instance.id);
    }
  }

  /** The graphics preset the instance's options.txt was written from („Słaby komputer” = low …), null for none. */
  function graphicsPreset(instance) {
    // „Słaby komp / laptop”: the light side of everything in Hammer Client – unless the player picked a preset over it
    if (maxFps.status(instance).weak.graphics === 'mode') return 'low';
    try {
      return presetOfOptions(gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir)));
    } catch {
      return null;
    }
  }

  /**
   * Puts Hammer Client into the instance (or takes it out) and writes what the mod needs to know from the
   * launcher: the Discord / shop links and Hammer+ of the account that plays – active until when, the cape, the
   * shop API. With Hammer+ the player's own menu picture goes along (config/hammerclient/menu.png); without it
   * the launcher takes its picture back.
   */
  async function syncClient(instance, as = playerId()) {
    const invite = await community.inviteSoon().catch(() => null); // never holds the start back for a slow site
    // what the account holds through codes, asked again – a slow site does not hold the start back (the copy from before counts)
    if (as === playerId()) await Promise.race([Promise.all([codeItems.refresh().catch(() => null), reforge.refresh().catch(() => null)]), new Promise((r) => setTimeout(r, 1500).unref?.())]);
    if (!effectWatchers.size) air = null; // (no game runs: looked at anew)
    await lookOnAir();
    // a game started while an update waits hears about it in its chat; after the update the old note goes
    const update = updateNotice(selfUpdate.status());
    writeGameNotice(instance.dir, update);
    if (update) gameNoticed.set(instance.id, update.version);
    menusFromGame(instance);
    windowFromGame(instance);
    effectsFromGame(instance); // changed in this game's panel while the launcher was closed
    if (as === playerId()) lookFromGame(instance); // (an item skin picked in its „Kuźnia stylów” the same)
    const args = { links: { discordUrl: invite ? `https://discord.gg/${invite}` : '', shopUrl: config.shopUrl, plusUrl: plusPage(config), brand: config.brand }, ...asAccount(as, lookForGame), api: shop.base(), season: seasonForGame(), graphics: graphicsPreset(instance), turbo: maxFps.status(instance).weak.on, guard: settings.get().fpsGuard !== false, cardInside: drawsInside(instance) };
    const { cape, plus: st } = args;
    const res = await syncHammerClient({ instance, client: hammerClient(), content, ...args });
    if (res.active) tellOnAir();
    if (res.active) launchedWith.set(instance.id, { args, account: as });
    else launchedWith.delete(instance.id);
    try {
      deliverCustomCape(instance, cape === CUSTOM_CAPE && res.active);
    } catch (err) {
      emit('toast', { kind: 'warning', text: `Nie udało się przygotować Twojej peleryny (${err.code ?? err.message}). Gra uruchomi się bez niej.` });
    }
    try {
      menuBackground.deliver(instance, { active: st.active && res.active });
    } catch (err) {
      emit('toast', { kind: 'warning', text: `Nie udało się przygotować tła menu w grze (${err.code ?? err.message}). Gra uruchomi się bez niego.` });
    }
    return res;
  }

  /* ── Test FPS and „Podsumowanie gry” ── */

  /** Everything the „Test FPS” card shows: whether the test can run here, the worlds to run it in, the history. */
  async function benchmarkInfo(instanceId) {
    const instance = need(instanceId);
    const can = fpsTest.availability(instance, hammerClient());
    const worlds = can.ok ? (await worldSaves.list(instance)).filter((w) => !w.broken).map((w) => ({ folder: w.folder, name: w.name, lastPlayed: w.lastPlayed, iconUrl: w.iconUrl })) : [];
    const history = fpsTest.history(instance);
    return { available: can.ok, reason: can.reason, note: can.note, lengths: [...fpsTest.LENGTHS], seconds: fpsTest.DEFAULT_SECONDS, worlds, running: benchRuns.has(instance.id), tunes: can.ok && tuning.clientTunes(hammerClient()), screenHz: refreshHz() ?? null, tuned: tuning.last(instance), history, comparison: fpsTest.compare(history[1], history[0]), advice: history.length ? benchmarkAdvice(instance, history[0]) : [] };
  }

  /** „Co dalej?” under the newest result: tips from its numbers, the computer and the instance as it is now. */
  function benchmarkAdvice(instance, run) {
    try {
      const s = settings.get();
      const sys = systemInfo(gpuInfo(), display());
      const java = javaOf(instance, s);
      const modCount = countMods(instance.dir);
      const rec = recommend({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, javaMajor: java.major, gpu: sys.gpus.length ? sys.gpus : sys.gpu, refreshHz: sys.refreshHz }, instance, modCount);
      const heap = memoryFor({ instance, settings: s, totalMem: sys.totalMem, modCount });
      return fpsTest.advice(run, {
        graphics: readGraphics(instance.dir),
        refreshHz: sys.refreshHz,
        gpus: sys.gpus.length ? sys.gpus : [sys.gpu].filter(Boolean),
        memoryMb: rec.memoryMb,
        memoryAuto: instance.memoryMb == null && s.memoryMb == null,
        turbo: rec.turbo,
        zgc: smoothFits({ javaMajor: java.major, memoryMb: heap, cpuCores: sys.cpuCores, modCount }),
        jvmPreset: effectivePreset(instance.jvmPreset || s.jvmPreset || 'recommended', java.major, heap, { cpuCores: sys.cpuCores, modCount }),
      });
    } catch {
      return []; // tips are a nicety – the result is shown all the same
    }
  }

  /** „Uruchom test”: starts the game straight into `world` with the test arguments for this one start. */
  async function startBenchmark(instanceId, { world, worldName, seconds, tune = null } = {}) {
    const instance = need(instanceId);
    const can = fpsTest.availability(instance, hammerClient());
    if (!can.ok) throw new Error(can.note);
    if (!world) throw new Error('Wybierz świat, w którym launcher ma zmierzyć FPS.');
    if (tune != null && !tuning.clientTunes(hammerClient())) throw new Error('Ta wersja Hammer Client nie umie jeszcze dostrajać gry. Zaktualizuj launcher.');
    const folder = path.basename(worldSaves.worldDir(instance, world)); // throws when there is no such world
    return launch(instance.id, { world: folder, benchmark: { ...(tune != null && { tune: tuning.clampGoal(tune) }), seconds: fpsTest.clampSeconds(seconds), worldName: short(worldName, 80) || folder } });
  }

  /**
   * The game of an FPS test closed: the result is read (only one written after the test was started; the file
   * is removed either way), goes into the history of the instance and to the window – 'benchmark:done' with
   * { instanceId, ok: true, run, previous, comparison } or { instanceId, ok: false, reason, reasons }.
   */
  function finishBenchmark(instance, bench, e) {
    if (bench.tune != null) return finishTuning(instance, bench, e);
    const taken = fpsTest.takeResult(instance, { since: bench.startedAt });
    let payload;
    if (taken.ok) {
      const r = taken.result;
      const run = { at: r.finishedAt, seconds: r.seconds ?? bench.seconds, world: bench.world, worldName: bench.worldName, avg: r.avg, low1: r.low1, min: r.min, max: r.max, frames: r.frames, ...bench.snapshot, mc: r.mc ?? bench.snapshot.mc, client: r.version };
      try {
        const saved = fpsTest.record(instance, run);
        payload = { instanceId: instance.id, ok: true, run: saved.run, previous: saved.previous, comparison: fpsTest.compare(saved.previous, saved.run) };
      } catch {
        payload = { instanceId: instance.id, ok: true, run: fpsTest.cleanRun(run), previous: null, comparison: null }; // the history could not be saved – the result still counts
      }
    } else {
      const stopped = Boolean(e.stopped) || (e.state === 'crashed' && e.code == null); // stopped from the launcher
      payload = { instanceId: instance.id, ok: false, reason: taken.reason, reasons: fpsTest.failureReasons(taken.reason, { crashed: e.state === 'crashed' && !stopped, stopped }) };
    }
    emit('benchmark:done', payload);
    return payload;
  }

  /** The same for „Dostrój do mojego komputera”: 'benchmark:done' with { instanceId, ok, tuning } – what was, what is, what was changed for it. */
  function finishTuning(instance, bench, e) {
    const taken = tuning.take(instance, { since: bench.startedAt, world: bench.world, worldName: bench.worldName });
    const stopped = Boolean(e.stopped) || (e.state === 'crashed' && e.code == null);
    const payload = taken.ok
      ? { instanceId: instance.id, ok: true, tuning: taken.result }
      : { instanceId: instance.id, ok: false, tuning: null, reason: taken.reason, reasons: tuning.failureReasons(taken.reason, { crashed: e.state === 'crashed' && !stopped, stopped }), tuned: true };
    if (taken.ok && Object.keys(taken.result.now).length) instances.patchInternal(instance.id, { graphicsAuto: 'own' }); // (these settings are this player's now: no preset goes over them by itself)
    emit('benchmark:done', payload);
    return payload;
  }

  /** „Cofnij”: the settings from before the last tuning of this instance. → { back: how many settings } */
  function undoTuning(instanceId) {
    const instance = idle(instanceId, 'zapisuje ustawienia jeszcze raz przy wyjściu');
    return { back: tuning.undo(instance).length };
  }

  /** „Podsumowanie gry” for a session that just ended – kept until it is dismissed or the next game starts. */
  function summarizeSession(instance, state, playedMs, lastedMs = playedMs) {
    if (!playSummary.worthShowing({ state, playedMs, enabled: settings.get().playSummary })) return null;
    let summary = null;
    try {
      // The gentle pointer to the FPS test: only where it can run and never has.
      const suggestBenchmark = fpsTest.availability(instance, hammerClient()).ok && !fpsTest.history(instance).length;
      summary = playSummary.summarize({ instance, state, playedMs, lastedMs, endedAt: now(), suggestBenchmark });
    } catch {
      summary = null; // a summary is a nicety – it never gets in the way of what follows a session
    }
    if (!summary) return null;
    lastSummary = summary;
    emit('play:summary', summary);
    return summary;
  }

  /** One update (or undo) of an instance's mods at a time – never under a running game, which holds those files. */
  async function contentTask(instanceId, what, fn) {
    const instance = idle(instanceId, what);
    if (contentTasks.has(instance.id)) throw new Error('Poczekaj, aż skończy się poprzednia aktualizacja.');
    if (optimizing.has(instance.id)) throw new Error('Poczekaj, aż skończy się poprzednia instalacja modów.');
    contentTasks.add(instance.id);
    try {
      return await fn(instance);
    } finally {
      contentTasks.delete(instance.id);
    }
  }

  /** „Skaner modów” (modscan.js): asked for by the player, by itself when a jar appears, and before a start (views/modscan.js). */
  const modScanner = createModScan({ content, modrinth, mayHaveHammer: (i) => supports(i, hammerClient()) && i.hammerClient !== false, file: path.join(paths.root, 'modscan.json'), instances: () => instances.list(), now, log: updateLog, say: ({ instance, items }) => emit('modscan:found', { instanceId: instance.id, name: instance.name, items }) });
  const netTest = createNetTest({ ping: pingFn, fetchFn, now });
  /** „Zamień na wersję z Modrinth”: the project's own file goes in, the one nobody published is switched off – never deleted. */
  const swapMod = (id, file) =>
    contentTask(id, 'podmiana moda zmienia pliki, których gra właśnie używa', async (instance) => {
      const like = modScanner.last(instance)?.items.find((i) => i.file === file)?.like;
      if (!like) throw new Error('Najpierw przeskanuj mody jeszcze raz.');
      content.setIndexEntry(instance, 'mod', file, null); // (what the list remembers about this file is not true: without it the real one would count as installed)
      const res = await content.install(instance, { projectId: like.id });
      const here = content.list(instance, 'mod');
      if (here.some((m) => m.projectId === like.id && m.file !== file)) content.setEnabled(instance, 'mod', file, false);
      return { title: like.title, warnings: res.warnings };
    });

  /**
   * The Java an instance starts with: its own Java, else what the game version asks for (a guess until installed) –
   * raised to Java 17 for Hammer Client on an old game (prepareInstance does the same).
   */
  function javaOf(instance, s = settings.get()) {
    const own = instance.javaPath || s.javaPath;
    const ownMajor = own && fs.existsSync(own) ? detectJavaMajor(own) : null;
    if (ownMajor) return { major: ownMajor, known: true, own: true };
    const need = javaNeed(instance, hammerClient()) ?? 0;
    try {
      return { major: Math.max(need, majorOf(JSON.parse(fs.readFileSync(path.join(paths.versions, instance.mcVersion, `${instance.mcVersion}.json`), 'utf8')))), known: true, own: false };
    } catch {
      return { major: Math.max(need, javaMajorFor(instance.mcVersion)), known: false, own: false }; // not installed yet
    }
  }

  /**
   * Optymalizacja → „Kontrola modów” and „Przed startem”: what is wrong or risky in an instance right now –
   * { conflicts (modcheck.js), warnings (preflight.js) }. Never throws: a file that cannot be read is simply not judged.
   */
  function healthOf(instance, { memoryMb, modCount, sys, advisedMb, gpuClass }) {
    let conflicts = [];
    let warnings = [];
    try {
      conflicts = modCheck.check(instance, content.list(instance, 'mod'));
    } catch {
      conflicts = [];
    }
    try {
      const values = gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir));
      const view = Number(values.get('renderDistance'));
      warnings = preflight.check({ memoryMb, advisedMb, totalMem: sys.totalMem, freeMem: sys.freeMem, diskFree: preflight.diskFreeOf(instance.dir), modCount, viewDistance: values.has('renderDistance') && Number.isFinite(view) ? view : null, gpuClass, packs: preflight.packsOf(instance.dir, values.get('resourcePacks')) });
    } catch {
      warnings = [];
    }
    return { conflicts, warnings };
  }
  /** How much memory the launcher would pick itself – less with „Słaby komp / laptop” on (jvm.js weakMemory). */
  const advisedMemory = (instance, usual, totalMem, modCount) => (maxFps.status(instance).weak.on ? weakMemory(totalMem, { modCount, loader: instance.loader }) : usual);
  /** The same for an instance as it is this moment – { conflicts: [], warnings: [] } when the computer cannot be read. */
  function healthNow(instance, memoryMb, modCount) {
    try {
      const sys = systemInfo(gpuInfo(), display());
      const rec = recommend({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, gpu: sys.gpus.length ? sys.gpus : sys.gpu, refreshHz: sys.refreshHz }, instance, modCount);
      return healthOf(instance, { memoryMb, modCount, sys, advisedMb: advisedMemory(instance, rec.memoryMb, sys.totalMem, modCount), gpuClass: rec.gpuClass });
    } catch {
      return { conflicts: [], warnings: [] };
    }
  }
  /**
   * Right before a game starts: mods that will stop it and what would spoil it are said in one toast – each thing once
   * per instance per launcher run, so a player who chose to play anyway is not told again at every start.
   */
  const startNoted = new Map();
  function startNotes(instance, memoryMb, modCount) {
    try {
      const health = healthNow(instance, memoryMb, modCount);
      const told = startNoted.get(instance.id) ?? new Set();
      startNoted.set(instance.id, told);
      const fresh = [...health.conflicts.filter((c) => c.level === 'error'), ...health.warnings.filter((w) => w.level === 'warning')].filter((f) => !told.has(f.key));
      if (!fresh.length) return;
      for (const f of fresh) told.add(f.key);
      const more = fresh.length > 1 ? ` (i jeszcze ${fresh.length - 1})` : '';
      const text = fresh[0].off ? `Przed startem: ${fresh[0].title}${more}. Naprawisz to jednym kliknięciem w zakładce Optymalizacja.` : `Przed startem: ${fresh[0].title}${more}. Szczegóły i rady w zakładce Optymalizacja.`;
      emit('toast', { kind: 'warning', ms: 12000, text });
    } catch {
      // a note is a nicety – it never stands between the player and the game
    }
  }

  /**
   * Everything the Optymalizacja tab shows: the computer, the recommendation with its reasons ("Dlaczego?"), the
   * Java of the instance and the exact flags each preset would start the game with.
   */
  const canTune = (instance) => fpsTest.availability(instance, hammerClient()).ok && tuning.clientTunes(hammerClient());
  async function optimizerInfo(instanceId) {
    const instance = need(instanceId);
    const s = settings.get();
    const sys = systemInfo(gpuInfo(), display());
    const java = javaOf(instance, s);
    const modCount = countMods(instance.dir);
    const memoryMb = memoryFor({ instance, settings: s, totalMem: sys.totalMem, modCount });
    const flags = (preset) => jvmArgs({ preset, javaMajor: java.major, memoryMb, modCount, cpuCores: sys.cpuCores });
    const runs = (preset) => effectivePreset(preset, java.major, memoryMb, { cpuCores: sys.cpuCores, modCount });
    // The card the game drew on last time (gamegpu.js) – judged against the computer as it is now.
    const seen = instance.gameGpu?.renderer ? { ...gameGpu.judge(instance.gameGpu.renderer, sys.gpus.length ? sys.gpus : sys.gpu), at: instance.gameGpu.at ?? null, java: instance.gameGpu.java ?? null } : null;
    const recommendation = recommend({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, javaMajor: java.major, gpu: sys.gpus.length ? sys.gpus : sys.gpu, refreshHz: sys.refreshHz }, instance, modCount);
    // „Stan tej instancji”: the graphics preset the game's settings were written from (null: the player's own), and
    // whether nobody has set them yet (the game's own defaults – the launcher sets a preset at the next start).
    const current = (() => {
      try {
        const values = gameOptions.optionValues(gameOptions.readOptionsFile(instance.dir));
        const graphics = presetOfOptions(values);
        return { graphics, untouched: !graphics && untouchedGraphics(values) };
      } catch {
        return { graphics: null, untouched: false };
      }
    })();
    return {
      system: sys,
      current,
      // „Silnik grafiki” (26.2 and newer): Vulkan or OpenGL
      drawApi: drawApi.shown(instance),
      // „Strażnik FPS” lives in Hammer Client
      guard: canTune(instance),
      tuned: tuning.last(instance),
      // „Słaby komp / laptop” and „Potato graphics” – what is on here, and whether this looks like a computer for them
      boost: { ...maxFps.status(instance), tunes: canTune(instance), advised: weakComputer({ totalMem: sys.totalMem, cpuCores: sys.cpuCores, gpu: sys.gpus.length ? sys.gpus : sys.gpu }), memoryMb: weakMemory(sys.totalMem, { modCount, loader: instance.loader }) },
      gameGpu: seen,
      modCount,
      recommendation,
      // „Kontrola modów” and „Przed startem” – what is wrong or risky in this instance right now.
      health: healthOf(instance, { memoryMb, modCount, sys, advisedMb: advisedMemory(instance, recommendation.memoryMb, sys.totalMem, modCount), gpuClass: recommendation.gpuClass }),
      presets: Object.fromEntries(Object.entries(OPTION_PRESETS).map(([k, v]) => [k, v.label])),
      // The frame limit each preset would write on this monitor.
      maxFps: Object.fromEntries(Object.keys(OPTION_PRESETS).map((k) => [k, maxFpsFor(k, sys.refreshHz)])),
      java: { major: java.major, known: java.known, own: java.own, zgc: zgcSupported(java.major) },
      // The heap the game starts with (-Xms) under each preset – the whole heap with the tuned flags on a computer with memory to spare.
      // (zgcMinMb: below this heap ZGC is not used – the tuned G1 runs instead; zgcRuns, runs: what „ZGC” and „Zalecane” really start with)
      jvm: { memoryMb, zgcMinMb: ZGC_MIN_MB, zgcRuns: runs('zgc'), runs: runs('recommended'), flags: Object.fromEntries(['recommended', 'g1', 'zgc', 'vanilla'].map((p) => [p, flags(p)])), initialMb: Object.fromEntries(['recommended', 'g1', 'zgc', 'vanilla'].map((p) => [p, initialMemory({ preset: runs(p), maxMemory: memoryMb, totalMem: sys.totalMem }) ?? null])) },
    };
  }

  /**
   * Applies what the tab asked for and says what was done: { installed, skipped, warnings, missing, summary }.
   * summary: { mods, memoryMb, memoryAuto, jvmPreset, javaMajor, optionsPreset, priority, turbo, shaders } – the
   * "Gotowe" window after "Zoptymalizuj wszystko" is built from it.
   */
  async function applyOptimization(instanceId, options = {}) {
    // One at a time per instance: two runs download the same files to the same places and trip over each other.
    if (optimizing.has(instanceId) || contentTasks.has(instanceId)) throw new Error('Poczekaj, aż skończy się poprzednia instalacja modów.');
    // (a start that is being prepared puts mods in as well; a graphics preset alone is in nobody's way)
    if (busy.has(instanceId) && (options.mods !== false || options.extras || options.fix)) throw new Error('Gra właśnie się przygotowuje – poczekaj, aż się uruchomi, i spróbuj ponownie.');
    optimizing.add(instanceId);
    try {
      return await optimize(instanceId, options);
    } finally {
      optimizing.delete(instanceId);
    }
  }
  async function optimize(instanceId, { mods = true, turbo = false, shaders = false, optionsPreset = null, memoryMb, jvmPreset, extras = null, fix = null, engine = null } = {}) {
    let instance = need(instanceId);
    if (engine) {
      instance = idle(instanceId, 'zapisuje ustawienia jeszcze raz przy wyjściu');
      instance = instances.patchInternal(instance.id, drawApi.choose(instance, engine)) ?? instance;
      return { drawApi: drawApi.shown(instance) };
    }
    // ── Optymalizacja: „Ulepszenia gry” (switches) and the one-click fix of mods that fight each other ──
    // Both are single small jobs of their own: nothing else of an optimisation runs with them.
    const strings = (list) => [list].flat().filter((x) => typeof x === 'string').slice(0, 64);
    if (extras) {
      const done = await optimizer.setExtras(instance, { on: strings(extras.on), off: strings(extras.off) }, { onProgress: (p) => emit('task:progress', { instanceId, ...p }) });
      return { ...done, later: games.isRunning(instance.id) };
    }
    if (fix) return { fixed: modCheck.fix(instance, strings(fix), { content }), later: games.isRunning(instance.id) };
    const patch = {};
    if (memoryMb !== undefined) patch.memoryMb = memoryMb;
    if (jvmPreset !== undefined) patch.jvmPreset = jvmPreset;
    if (Object.keys(patch).length) instance = instances.update(instance.id, patch);
    let result = { installed: [], skipped: [], warnings: [], missing: [] };
    const withMods = mods && instance.loader !== 'vanilla';
    if (withMods) {
      const planned = await optimizer.plan(instance, { turbo, shaders });
      result = await optimizer.installMods(instance, planned, { onProgress: (p) => emit('task:progress', { instanceId, ...p }) });
      // Mods „Słaby komp / laptop” switched off when it went are in the folder already: the ones wanted here go on again.
      const undone = maxFps.record(instance)?.undone ?? [];
      const back = planned.mods.filter((m) => m.installed && m.off && undone.includes(m.version?.projectId));
      for (const m of back) {
        const file = content.installedProjects(instance).get(m.version.projectId)?.file;
        if (file) content.setEnabled(instance, 'mod', file, true);
        result.installed.push(m.name);
        result.added?.push({ slug: m.slug, name: m.name, why: m.why, tier: m.tier });
      }
      if (back.length) maxFps.taken(instance, [...back.map((m) => m.version.projectId), ...wakeLibraries(instance, undone)]);
      instance = instances.patchInternal(instance.id, { optimized: true, optimizedFor: `${instance.mcVersion}|${instance.loader}`, lateMods: lateOf(instance, planned) });
      // The newest builds of some Turbo mods ask for a current mod loader.
      if (turbo && instance.loaderVersion) result.warnings.push('Dodatki Turbo mogą wymagać najnowszego loadera – jeśli gra zgłosi niezgodne mody, ustaw w instancji wersję loadera „Najnowsza zalecana”.');
    }
    // Minecraft writes options.txt again when it closes: while the game runs the preset waits for that (see the
    // 'state' listener) instead of being silently lost.
    const presetLater = Boolean(optionsPreset) && games.isRunning(instance.id);
    if (presetLater) {
      if (!OPTION_PRESETS[optionsPreset]) throw new Error('Nieznany preset grafiki.');
      presetsWaiting.set(instance.id, optionsPreset);
    } else if (optionsPreset) {
      if (!OPTION_PRESETS[optionsPreset]) throw new Error('Nieznany preset grafiki.');
      writePreset(instance, optionsPreset, refreshHz());
    }
    const s = settings.get();
    const java = javaOf(instance, s);
    const modCount = countMods(instance.dir);
    const preset = instance.jvmPreset || s.jvmPreset || 'recommended';
    const heapMb = memoryFor({ instance, settings: s, totalMem: os.totalmem(), modCount });
    const summary = {
      // `added`: what went in this time, each with the reason it is there ({ name, why, tier })
      mods: withMods ? { installed: result.installed, already: result.skipped.length, missing: result.missing, added: result.added ?? [], failed: result.failed ?? [] } : null,
      memoryMb: heapMb,
      memoryAuto: instance.memoryMb == null && s.memoryMb == null,
      modCount,
      jvmPreset: effectivePreset(preset, java.major, heapMb, { cpuCores: os.cpus().length, modCount }),
      // What is still wrong after the work (mods that fight each other, things that would spoil a start).
      health: healthNow(instance, heapMb, modCount),
      javaMajor: java.major,
      optionsPreset: optionsPreset ? { key: optionsPreset, label: OPTION_PRESETS[optionsPreset].label, later: presetLater, maxFps: maxFpsFor(optionsPreset, refreshHz()), vsync: OPTION_PRESETS[optionsPreset].values.enableVsync === 'true', refreshHz: refreshHz() } : null,
      priority: priorityFor(instance, s),
      turbo: withMods && turbo,
      shaders: withMods && shaders,
    };
    return { ...result, summary };
  }

  /**
   * „Słaby komp / laptop” and „Potato graphics” on or off: { weak?: boolean, potato?: boolean } (maxfps.js – what they
   * write and how it goes back). Never under a running game: it writes its options once more when it closes.
   * Returns { status, done: [what was switched: 'weak-on' | 'weak-off' | 'potato-on' | 'potato-off'], summary? (mode on),
   * undo? (mode off), warnings }.
   */
  async function boost(instanceId, { weak, potato } = {}) {
    const instance = idle(instanceId, 'zapisuje ustawienia jeszcze raz przy wyjściu');
    if (optimizing.has(instance.id) || contentTasks.has(instance.id)) throw new Error('Poczekaj, aż skończy się poprzednia instalacja modów.');
    optimizing.add(instance.id);
    try {
      // Battery values of „Tryb laptopa” go off first (the next start on battery puts them back over what is set now),
      // so neither record takes the other's values for the player's.
      laptop.restore(instance);
      const was = maxFps.status(instance);
      const out = { done: [], warnings: [] };
      if (weak === true) {
        out.summary = await weakOn(instance, out);
        out.done.push('weak-on');
      } else if (weak === false && was.weak.on) {
        out.undo = weakOff(instance);
        out.done.push('weak-off');
      }
      if (typeof potato === 'boolean' && potato !== was.potato.on) {
        const res = await maxFps.setPotato(instance, potato);
        if (potato) out.potatoLater = !res.placed; // the game is not downloaded yet: the pack is made before its first start
        out.done.push(potato ? 'potato-on' : 'potato-off');
      }
      return { ...out, status: maxFps.status(instance) };
    } finally {
      optimizing.delete(instance.id);
    }
  }
  /** The shader pack of an instance switched off / on again in Iris' settings. True when that changed something. */
  function shaderSwitch(instance, on) {
    const conf = readIrisConfig(instance.dir);
    if (!conf?.shaderPack || (conf.enableShaders !== 'false') === on) return false;
    writeIrisConfig(instance.dir, { enableShaders: on ? 'true' : 'false' });
    return true;
  }
  /** Everything „Słaby komp / laptop” does. What it changes is written into its record before it is changed. */
  async function weakOn(start, out) {
    let instance = start;
    const modded = instance.loader !== 'vanilla';
    const earlier = maxFps.record(instance);
    const again = earlier?.weak ?? null; // switched on already: new mods come along, the player's own changes since stay
    const mods = { added: [], already: 0, missing: [], failed: [], installed: [], switchedOn: [] };
    const added = new Set(again?.added ?? []);
    let extrasOff = again?.extrasOff ?? [];
    let extraNames = [];
    let shaders = Boolean(again?.shaders);
    const heavy = new Set(GAME_EXTRAS.filter((m) => m.heavy).map((m) => m.slug));
    const changes = (more = {}) => ({ added: [...added], extrasOff, shaders, ...more });

    if (modded) {
      let planned = null;
      try {
        planned = await optimizer.plan(instance, { turbo: true, weak: true, threads: os.cpus().length, without: clientScales(instance) ? ['renderscale'] : [] });
      } catch (err) {
        out.warnings.push(`Mody nie zostały pobrane – brak połączenia z Modrinth (${err.message}). Reszta jest ustawiona; kliknij „Dobierz jeszcze raz”, gdy internet wróci.`);
      }
      const items = content.list(instance, 'mod');
      // Mods the last „Wróć” switched off are simply switched on again – they are this mode's own.
      for (const id of earlier?.undone ?? []) {
        const item = items.find((m) => m.projectId === id && !m.enabled);
        if (!item) continue;
        added.add(id);
        mods.switchedOn.push({ id, name: item.title, file: item.file });
      }
      // „Podstawowe” of an instance the launcher optimises anyway are not this mode's: they stay when it goes.
      const todo = planned?.mods.filter((m) => m.available && !m.installed) ?? [];
      const mine = todo.filter((m) => !(instance.optimized && m.tier === 'core'));
      for (const m of mine) added.add(m.version.projectId);
      // Heavy „Ulepszenia gry” (moving light, far terrain, falling leaves, echo…) rest as long as the mode is on.
      const off = items.filter((m) => m.enabled && m.projectId && heavy.has(m.slug));
      extrasOff = [...new Set([...extrasOff, ...off.map((m) => m.projectId)])];
      extraNames = off.map((m) => m.title);
      maxFps.weakOn(instance, changes());
      for (const m of mods.switchedOn) content.setEnabled(instance, 'mod', m.file, true);
      for (const m of off) content.setEnabled(instance, 'mod', m.file, false);
      scaleOurselves(instance);
      if (planned) {
        const res = await optimizer.installMods(instance, planned, { onProgress: (p) => emit('task:progress', { instanceId: instance.id, ...p }) });
        out.warnings.push(...res.warnings);
        for (const m of mine) added.delete(m.version.projectId); // (what did not come is not ours to switch off later)
        for (const id of cameSince(instance, items, todo.filter((m) => !mine.includes(m)))) added.add(id);
        Object.assign(mods, { added: res.added, already: planned.mods.filter((m) => m.installed).length, missing: res.missing, failed: res.failed, installed: res.installed });
        mods.leftOut = [...new Set(PERFORMANCE_MODS.filter((m) => m.threads > os.cpus().length).map((m) => m.name))]; // (they spread work over threads this processor does not have)
      }
    }

    // Shaders off (Iris keeps the pack and its settings).
    const conf = readIrisConfig(instance.dir);
    if (conf?.shaderPack && conf.enableShaders !== 'false') shaders = true;

    // Memory, Java flags and priority of this instance; what was there stays in the record.
    const modCount = countMods(instance.dir);
    const want = { memoryMb: weakMemory(os.totalmem(), { modCount, loader: instance.loader }), jvmPreset: 'recommended', processPriority: 'high' };
    const fields = { ...(again?.instance ?? {}) };
    for (const [key, set] of Object.entries(want)) if (!fields[key] || instance[key] === fields[key].set) fields[key] = { was: fields[key] ? fields[key].was : (instance[key] ?? null), set };
    if (modded && !fields.optimized) fields.optimized = { was: Boolean(instance.optimized), set: true, for: instance.optimizedFor ?? null };
    const patch = Object.fromEntries(Object.keys(want).filter((key) => fields[key].set === want[key]).map((key) => [key, want[key]]));

    maxFps.weakOn(instance, changes({ instance: fields, undone: [] }));
    if (shaders) shaderSwitch(instance, false);
    instance = instances.update(instance.id, patch);
    if (modded) instance = instances.patchInternal(instance.id, { optimized: true, optimizedFor: `${instance.mcVersion}|${instance.loader}` }) ?? instance;
    const scaled = content.list(instance, 'mod').some((m) => m.enabled && m.slug === 'renderscale');
    return {
      mods: modded ? mods : null,
      extrasOff: extraNames,
      shaders,
      memoryMb: instance.memoryMb ?? want.memoryMb, // (on „Dobierz jeszcze raz” the player's own number may stand here)
      memoryWas: fields.memoryMb.was,
      renderScale: scaled || clientScales(instance) ? RENDER_SCALE : null,
      turboMode: clientInGame(instance),
      health: healthNow(instance, instance.memoryMb ?? want.memoryMb, countMods(instance.dir)),
    };
  }
  /**
   * The projects that are in the instance now and were not in `before` (content.list) – the mods of the mode and what they
   * need (Mod Menu for RenderScale, Cloth Config…): all of it goes when the mode goes, unless something else needs it by
   * then. Not `usual` (planned mods the launcher puts into such an instance anyway) and never Fabric API: mods name its
   * parts, and Hammer Client needs it as well.
   */
  function cameSince(instance, before, usual) {
    const known = new Set([...before.map((x) => x.projectId), ...usual.map((m) => m.version?.projectId)]);
    return content.list(instance, 'mod').filter((x) => x.projectId && !known.has(x.projectId) && x.slug !== 'fabric-api').map((x) => x.projectId);
  }
  /** Mods „Słaby komp / laptop” got on another game version join its list, so they go with it. */
  function modeTakes(instance, planned, before) {
    const weak = maxFps.record(instance)?.weak;
    if (!weak) return;
    const usual = weak.instance.optimized?.was ? planned.mods.filter((m) => m.tier === 'core') : [];
    const mine = cameSince(instance, before, usual);
    if (mine.length) maxFps.weakOn(instance, { added: [...weak.added, ...mine] });
  }
  /** „Wróć do poprzednich ustawień”: exactly what the mode changed goes back; what the player changed since stays. */
  function weakOff(instance) {
    const record = maxFps.record(instance)?.weak;
    const list = instance.loader === 'vanilla' ? [] : content.list(instance, 'mod');
    // Its mods are switched off, not deleted – except one that another mod needs by now (Sodium for an Iris that came later).
    const mine = list.filter((m) => m.enabled && m.projectId && record.added.includes(m.projectId));
    const off = withoutNeeded(instance, list, mine);
    const undo = maxFps.weakOff(instance, { undone: off.map((m) => m.projectId) });
    const problems = [];
    const flip = (item, on) => {
      try {
        content.setEnabled(instance, 'mod', item.file, on);
        return true;
      } catch (err) {
        problems.push(err.message);
        return false;
      }
    };
    const modsOff = off.filter((m) => flip(m, false)).map((m) => m.title);
    const extrasOn = list.filter((m) => !m.enabled && record.extrasOff.includes(m.projectId)).filter((m) => flip(m, true)).map((m) => m.title);
    const shaders = undo.shaders && shaderSwitch(instance, true);
    const patch = {};
    for (const key of ['memoryMb', 'jvmPreset', 'processPriority']) {
      const f = undo.instance[key];
      if (f && instance[key] === f.set) patch[key] = f.was;
    }
    let after = Object.keys(patch).length ? instances.update(instance.id, patch) : instance;
    const opt = undo.instance.optimized;
    if (opt && !opt.was) after = instances.patchInternal(instance.id, { optimized: false, optimizedFor: opt.for ?? null }) ?? after;
    return { modsOff, extrasOn, shaders, graphics: undo.back.length > 0, memoryMb: 'memoryMb' in patch ? patch.memoryMb : undefined, problems };
  }
  /** Of these mods the ones no other switched-on mod needs (read from the jars: `depends`, by the ids they answer to). */
  function withoutNeeded(instance, list, wanted) {
    let off = [...wanted];
    const meta = new Map();
    const metaOf = (m) => {
      if (!meta.has(m.file)) meta.set(m.file, readJarMeta(path.join(content.folder(instance, 'mod'), m.file)));
      return meta.get(m.file);
    };
    const byId = new Map(off.flatMap((m) => [m.modId, metaOf(m)?.id, ...(metaOf(m)?.provides ?? [])].filter(Boolean).map((id) => [id, m])));
    for (let changed = true; changed && off.length; ) {
      changed = false;
      const stay = list.filter((m) => m.enabled && !off.includes(m));
      for (const id of new Set(stay.flatMap((m) => metaOf(m)?.depends ?? []))) {
        const needed = byId.get(id);
        if (!needed || !off.includes(needed)) continue;
        off = off.filter((m) => m !== needed);
        changed = true;
      }
    }
    return off;
  }
  /** Switched-off libraries among these projects that a switched-on mod needs go on again. → their project ids. */
  function wakeLibraries(instance, projectIds) {
    const woken = [];
    const meta = (m) => readJarMeta(path.join(content.folder(instance, 'mod'), m.enabled ? m.file : `${m.file}.disabled`));
    for (let more = true; more; ) {
      more = false;
      const list = content.list(instance, 'mod');
      const needs = new Set(list.filter((m) => m.enabled).flatMap((m) => meta(m)?.depends ?? []));
      for (const m of list.filter((x) => !x.enabled && projectIds.includes(x.projectId))) {
        const own = meta(m);
        if (!own || ![own.id, ...own.provides].some((id) => needs.has(id))) continue;
        content.setEnabled(instance, 'mod', m.file, true);
        woken.push(m.projectId);
        more = true;
      }
    }
    return woken;
  }
  /**
   * Hammer Client 4.0.1 draws the world smaller by itself („Rozdzielczość świata”: sharpened, on 1.16.5 and newer) – its module goes on
   * with the mode. RenderScale, which draws it in squares and needs two more mods, is for games without our client.
   */
  const clientScales = (instance) => clientInGame(instance) && compareVersions(hammerClient().version ?? '0', '4.0.1') >= 0 && !isLegacy(instance.mcVersion);
  /** RenderScale the mode put into the instance before that rests from now on: two that do the same would do it twice. */
  function scaleOurselves(instance) {
    if (!clientScales(instance)) return;
    const mine = maxFps.record(instance)?.weak?.added ?? [];
    for (const m of content.list(instance, 'mod')) {
      if (!m.enabled || m.slug !== 'renderscale' || !mine.includes(m.projectId)) continue;
      try {
        content.setEnabled(instance, 'mod', m.file, false);
      } catch {
        // (held by a running game: with it there our own rests – RenderScale goes on doing it)
      }
    }
  }
  const clientInGame = (instance) => instance.hammerClient !== false && ['fabric', 'quilt'].includes(instance.loader) && hammerClient().versions.includes(instance.mcVersion);

  /**
   * „Shadery dopasowane do komputera” changes iris.properties and may install Iris and Sodium: never under a running
   * game (Iris reads its settings when the game starts), and – like „Zoptymalizuj wszystko” – one install per instance.
   */
  async function shaderTask(instanceId, fn) {
    const instance = idle(instanceId, 'Iris czyta ustawienia shaderów przy starcie gry');
    if (optimizing.has(instance.id) || contentTasks.has(instance.id)) throw new Error('Poczekaj, aż skończy się poprzednia instalacja modów.');
    optimizing.add(instance.id);
    try {
      return await fn(instance);
    } finally {
      optimizing.delete(instance.id);
    }
  }

  /** Changes that the running game would overwrite or trip over wait until it is closed. */
  const idle = (id, what) => {
    const instance = complete(need(id));
    if (games.isRunning(instance.id) || busy.has(instance.id)) throw new Error(`Najpierw zamknij grę – ${what}.`);
    if (worldTasks.has(instance.id)) throw new Error('Poczekaj, aż skończy się kopia zapasowa albo przywracanie świata.');
    if (copying.has(instance.id)) throw new Error('Poczekaj, aż launcher skończy kopiować tę instancję.');
    return instance;
  };

  /** One backup or restore per instance at a time; the game cannot be started in the middle of it. Quitting waits for it. */
  async function worldTask(instance, label, fn) {
    worldTasks.add(instance.id);
    const work = withProgress(label, fn);
    worldWork.add(work);
    try {
      return await work;
    } finally {
      worldWork.delete(work);
      worldTasks.delete(instance.id);
    }
  }

  /**
   * „Duplikuj” (instances.duplicate): one copy of an instance at a time, never while its game runs. The copy is on the
   * list at once – „Kopiowanie…”, with the bar in the sidebar – and cannot be started or removed until it is done.
   */
  async function duplicateInstance(id) {
    const original = complete(need(id));
    if (copying.has(original.id)) throw new Error('Ta instancja jest już kopiowana – poczekaj, aż launcher skończy.');
    idle(original.id, 'gra zmienia pliki, które trzeba skopiować');
    copying.add(original.id);
    const where = { scope: 'copy' }; // read at every progress event: the copy's id joins it once the copy exists
    let copyId = null;
    try {
      return await withProgress(
        `Kopiowanie instancji „${original.name}”`,
        (onProgress) =>
          instances.duplicate(original.id, {
            onProgress,
            onCreated: (copy) => {
              copyId = copy.id;
              making.set(copy.id, 'copy');
              where.instanceId = copy.id;
              emit('instances:changed', { instanceId: copy.id });
              onProgress({ done: 0, total: 0 }); // the bar is there before the files are counted
            },
          }),
        where,
      );
    } finally {
      copying.delete(original.id);
      if (copyId) {
        making.delete(copyId);
        emit('instances:changed', { instanceId: copyId });
      }
    }
  }

  /**
   * „Nowy Minecraft”: { current, newest } when `id` is a Fabric / Quilt instance with Hammer Client on an older
   * release than the newest one the bundled mod supports (newestForHammer) – null otherwise: a snapshot or a version
   * newer than that, a modpack (its mods are pinned to its version), the mod switched off, the offer closed for this
   * version (dismissNewer), or no connection.
   */
  async function newerMinecraft(id) {
    const instance = need(id);
    if (!['fabric', 'quilt'].includes(instance.loader) || instance.hammerClient === false || instance.modpack || making.has(instance.id)) return null;
    const list = await versionsApi.minecraftVersions().catch(() => null);
    if (!list) return null;
    const newest = await newestForHammer(instance.loader, list);
    if (!newest || newest.id === instance.mcVersion || instance.newerDismissed === newest.id) return null;
    const current = list.find((v) => v.id === instance.mcVersion); // releases only: a snapshot is not offered a "newer" release
    if (!current || Date.parse(current.releaseTime) >= Date.parse(newest.releaseTime)) return null;
    return { current: instance.mcVersion, newest: newest.id };
  }

  /**
   * „Przenieś na …”: the instance goes to the newest release newerMinecraft offers. With `backup`, every world is backed
   * up first (Kopie zapasowe in the Światy tab) – Minecraft converts a world when the new version opens it, and the
   * old one cannot open it any more. The mods are matched at the next start (versionmove.js), Hammer Client's jar is
   * swapped there too. Returns { instance, from, to, backups }.
   */
  async function moveToNewest(id, { backup = true } = {}) {
    const offer = await newerMinecraft(id);
    if (!offer) throw new Error('Ta instancja ma już najnowszą wersję Minecrafta, którą wspiera Hammer Client.');
    let instance = idle(id, 'gra używa plików tej instancji');
    if (optimizing.has(instance.id) || contentTasks.has(instance.id)) throw new Error('Poczekaj, aż skończy się instalacja albo aktualizacja modów.');
    let backups = 0;
    if (backup) {
      const worlds = (await worldSaves.list(instance)).filter((w) => !w.broken);
      if (worlds.length) {
        await worldTask(instance, `Kopia światów przed Minecraftem ${offer.newest}`, async (onProgress) => {
          for (const [i, w] of worlds.entries()) {
            await worldSaves.backup(instance, w.folder, { now: new Date(now()), onProgress: (p) => onProgress({ done: i * 100 + Math.round((100 * (p.done ?? 0)) / Math.max(1, p.total ?? 1)), total: worlds.length * 100 }) });
            backups += 1;
          }
        });
        emit('worlds:backups', { instanceId: instance.id });
      }
    }
    instance = instances.update(instance.id, { mcVersion: offer.newest });
    emit('instances:changed', { instanceId: instance.id });
    return { instance, from: offer.current, to: offer.newest, backups };
  }

  /**
   * A modpack install (a .mrpack file, Modrinth, an invitation): the instance it makes is on the list from the start,
   * „Instalowanie…” – it cannot be started, edited, copied or removed until the last file is in. A failed install
   * removes it, as before (modpacks.js). `install({ onCreated, onProgress })` runs the install itself.
   */
  async function installModpack(install, onProgress) {
    let made = null;
    try {
      return await install({
        onCreated: (instance) => {
          made = instance.id;
          making.set(made, 'modpack');
          emit('instances:changed', { instanceId: made });
        },
        onProgress: (p) => onProgress?.(made ? { ...p, instanceId: made } : p),
      });
    } finally {
      if (made) {
        making.delete(made);
        emit('instances:changed', { instanceId: made });
      }
    }
  }
  const installs = {
    installFile: (file, opts = {}) => installModpack((hooks) => modpacks.installFile(file, { ...opts, ...hooks }), opts.onProgress),
    installFromModrinth: (what, opts = {}) => installModpack((hooks) => modpacks.installFromModrinth(what, { ...opts, ...hooks }), opts.onProgress),
  };

  /* ── Import z innych launcherów (importer.js) ── */
  const importer = createImporter({ instances, versionsApi, ...(importPlaces ? { places: importPlaces } : {}), hammerFits: (mc) => supports({ mcVersion: mc, loader: 'fabric' }, hammerClient()) });
  const bringer = createBringer(importPlaces ? { places: importPlaces } : {});
  /**
   * What another launcher or client plays becomes a Hammer instance: on the list at once („Kopiowanie…”, the
   * bar on its card and in the sidebar) like „Duplikuj”, complete when every file is in. Resolves with
   * { instance, notes, files, bytes }.
   */
  async function importInstance(token, { hammerClient = true, mc = null, take } = {}) {
    const what = importer.peek(token);
    const where = { scope: 'copy' }; // the new instance's id joins it once the instance exists
    let madeId = null;
    try {
      return await withProgress(
        `Import instancji „${what?.name ?? ''}”`,
        (onProgress) =>
          importer.install(token, {
            hammerClient,
            mc,
            take,
            onProgress,
            onCreated: (created) => {
              madeId = created.id;
              making.set(created.id, 'copy');
              where.instanceId = created.id;
              emit('instances:changed', { instanceId: created.id });
              onProgress({ done: 0, total: 0 });
            },
          }),
        where,
      );
    } finally {
      if (madeId) {
        making.delete(madeId);
        emit('instances:changed', { instanceId: madeId });
      }
    }
  }

  /* ── „Szybkie ustawienia gry” (gameoptions.js) ── */
  /** What the dialog shows: the game's numbers and bindings, and whether the game runs (then nothing can be saved). */
  function readQuickOptions(id) {
    const instance = complete(need(id));
    const quick = gameOptions.readQuick(gameOptions.readOptionsFile(instance.dir), { mcVersion: instance.mcVersion });
    return { ...quick, running: games.isRunning(instance.id) || busy.has(instance.id), mcVersion: instance.mcVersion };
  }
  /** Saves what the player changed – never under a running game: it writes its own options.txt when it closes. */
  function writeQuickOptions(id, input) {
    const instance = idle(id, 'gra zapisuje swoje ustawienia przy zamknięciu i nadpisałaby te zmiany');
    const current = gameOptions.readQuick(gameOptions.readOptionsFile(instance.dir), { mcVersion: instance.mcVersion });
    const values = gameOptions.quickValues(gameOptions.changedQuick(current, input ?? {}), { legacy: current.legacyKeys, mcVersion: instance.mcVersion });
    if (Object.keys(values).length) gameOptions.writeOptionsFile(instance.dir, values);
    return { ...readQuickOptions(instance.id), changed: Object.keys(values).length };
  }

  /**
   * Runs a long task with a progress bar in the sidebar ('task:progress', a few events per second at most).
   * A bar that was shown always ends at 100 % – also when the task fails – so it never hangs there.
   */
  async function withProgress(label, fn, extra = {}) {
    let last = 0;
    const update = ({ done, total }) => {
      const now = Date.now();
      if (now - last < 150) return;
      last = now;
      emit('task:progress', { ...extra, label, done, total });
    };
    longTasks += 1;
    try {
      return await fn(update);
    } finally {
      longTasks -= 1;
      if (last) emit('task:progress', { ...extra, label, done: 1, total: 1 });
    }
  }

  /** A task that reports its own steps ({ label, done, total }) to the same bar; the bar always ends at 100 % too. */
  async function withSteps(scope, fn) {
    let label = null;
    longTasks += 1;
    try {
      return await fn((p) => {
        label = p.label ?? label;
        emit('task:progress', { scope, ...p });
      });
    } finally {
      longTasks -= 1;
      if (label != null) emit('task:progress', { scope, label, done: 1, total: 1 });
    }
  }

  /* ── the official Minecraft, recipes, invitations ── */

  /** The version manifest, newest first, as ids – null when it cannot be had quickly (the numbers decide then). */
  function versionOrder() {
    const wait = new Promise((resolve) => setTimeout(resolve, 2500, null).unref?.());
    return Promise.race([versionsApi.minecraftVersions({ snapshots: true }).then((list) => list.map((v) => v.id), () => null), wait]);
  }

  /** A recipe that passed every check → what the window shows before „Utwórz instancję”. */
  async function previewRecipe(recipe) {
    const { loaderVersion, notes } = await sharing.check(recipe);
    return { token: remember(pendingRecipes, recipe), summary: { ...recipes.summary(recipe), loaderVersion }, notes };
  }

  const loaderName = (loader) => recipes.LOADER_NAMES[loader] ?? loader;
  const sameAddress = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const short = (value, max) => String(value ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

  /**
   * The game a new instance for an invitation gets: the version and loader the link asks for; what it leaves
   * open is filled in like for the first instance of the launcher (Fabric on the newest version Hammer Client
   * supports, else the newest release). Throws InviteError when the loader has no build for that version.
   */
  async function gameFor({ mc = null, loader = null }) {
    const offline = () => new invites.InviteError('Nie udało się sprawdzić wersji gry – sprawdź internet i spróbuj ponownie.');
    const hasLoader = async (l, id) => (l === 'vanilla' ? true : (await versionsApi.loaderVersions(l, id).catch(() => [])).length > 0);
    const wanted = loader ?? 'fabric';
    if (mc) {
      if (await hasLoader(wanted, mc)) return { mc, loader: wanted };
      if (loader) throw new invites.InviteError(`${loaderName(loader)} nie ma wersji dla Minecrafta ${mc} – poproś o nowe zaproszenie.`);
      return { mc, loader: 'vanilla' };
    }
    const releases = await versionsApi.minecraftVersions().catch(() => {
      throw offline();
    });
    if (!releases.length) throw offline();
    const client = hammerClient();
    const preferred = client.available && ['fabric', 'quilt'].includes(wanted) ? [...client.versions].reverse().filter((id) => releases.some((v) => v.id === id)) : [];
    for (const id of [...preferred, ...releases.slice(0, 8).map((v) => v.id)]) if (await hasLoader(wanted, id)) return { mc: id, loader: wanted };
    if (loader) throw new invites.InviteError(`${loaderName(loader)} nie ma jeszcze wersji dla najnowszego Minecrafta – poproś o zaproszenie z wersją gry.`);
    return { mc: releases[0].id, loader: 'vanilla' };
  }

  /**
   * Everything the invitation window shows: the checked link, the modpack it asks for (name and author from
   * Modrinth), the instances that fit and what a new one would be. Nothing is changed here.
   */
  async function describeInvite(invite) {
    if (invite.mc) {
      const versions = await versionsApi.minecraftVersions({ snapshots: true }).catch(() => {
        throw new invites.InviteError('Nie udało się sprawdzić wersji gry z zaproszenia – sprawdź internet i spróbuj ponownie.');
      });
      if (!versions.some((v) => v.id === invite.mc)) throw new invites.InviteError(`To zaproszenie prosi o Minecrafta ${invite.mc}, a takiej wersji gry nie ma.`);
    }
    let pack = null;
    if (invite.pack) {
      const project = await modrinth.project(invite.pack);
      if (!project || project.project_type !== 'modpack' || !recipes.MODRINTH_ID.test(String(project.id))) throw new invites.InviteError('Paczki modów z tego zaproszenia nie ma na Modrinth.');
      const title = short(project.title, 80) || 'Paczka modów';
      const loaders = invite.loader && invite.loader !== 'vanilla' ? [invite.loader] : undefined;
      const version = (await modrinth.versions(project.id, { loaders, gameVersions: invite.mc ? [invite.mc] : undefined }))[0];
      if (!version) throw new invites.InviteError(`Paczka „${title}” nie ma wersji${invite.mc ? ` dla Minecrafta ${invite.mc}` : ''}${loaders ? ` (${loaderName(invite.loader)})` : ''}.`);
      const author = await modrinth.author(project.id).catch(() => null);
      const gameVersions = Array.isArray(version.game_versions) ? version.game_versions.filter((v) => typeof v === 'string' && invites.MC_VERSION.test(v)) : [];
      pack = {
        id: project.id,
        versionId: version.id,
        title,
        author: short(author, 40) || null,
        iconUrl: invites.cleanIcon(project.icon_url),
        version: short(version.version_number, 40) || null,
        mc: invite.mc ?? gameVersions.at(-1) ?? null,
        loader: invite.loader ?? (Array.isArray(version.loaders) ? version.loaders.find((l) => recipes.LOADER_NAMES[l]) : null) ?? null,
      };
    }
    const mc = invite.mc ?? pack?.mc ?? null;
    const loader = invite.loader ?? pack?.loader ?? null;
    const fits = instances
      .list()
      .filter((i) => (!mc || i.mcVersion === mc) && (!loader || i.loader === loader))
      .map((i) => ({
        id: i.id,
        name: i.name,
        mcVersion: i.mcVersion,
        loader: i.loader,
        icon: i.icon,
        modpack: i.modpack?.iconUrl ? { iconUrl: i.modpack.iconUrl } : null,
        hasPack: Boolean(pack && i.modpack?.projectId === pack.id),
        hasServer: serverList.list(i).some((s) => sameAddress(s.address, invite.server)),
      }))
      .sort((a, b) => b.hasPack - a.hasPack);
    const create = pack ? { mc: pack.mc, loader: pack.loader, name: pack.title } : { ...(await gameFor({ mc: invite.mc, loader: invite.loader })), name: invite.name ?? invite.server };
    const token = remember(pendingInvites, { invite, pack, fits: fits.map((f) => f.id), create });
    return { token, invite, pack: pack && { title: pack.title, author: pack.author, iconUrl: pack.iconUrl, version: pack.version, mc: pack.mc, loader: pack.loader }, fits, create };
  }

  /**
   * The player said yes: the server goes onto the list of the chosen instance – or of a new one, made the way the
   * invitation asks (with `pack`, through the usual modpack install). Returns { instance, server, added, created }.
   */
  async function acceptInvite(token, { instanceId = null } = {}) {
    const pending = pendingInvites.get(token);
    if (!pending) throw new Error('To zaproszenie nie jest już otwarte – kliknij link jeszcze raz.');
    const { invite, pack, create } = pending;
    let instance;
    if (instanceId) {
      instance = need(instanceId);
      if (!pending.fits.includes(instance.id)) throw new Error('Ta instancja nie pasuje do zaproszenia – wybierz inną albo utwórz nową.');
    } else if (pack) {
      instance = await withSteps('modpack', (onProgress) => installs.installFromModrinth({ projectId: pack.id, versionId: pack.versionId }, { onProgress }));
    } else {
      instance = instances.create({ name: sharing.freeInstanceName(short(create.name, 48) || 'Serwer'), mcVersion: create.mc, loader: create.loader, icon: 'hammer', optimized: create.loader !== 'vanilla', hammerClient: true });
    }
    const added = !serverList.list(instance).some((s) => sameAddress(s.address, invite.server));
    if (added) serverList.add(instance, { name: invite.name ?? invite.server, address: invite.server });
    if (!instanceId) settings.set({ selectedInstance: instance.id });
    pendingInvites.delete(token);
    return { instance: instances.get(instance.id), server: invite.server, name: invite.name ?? invite.server, added, created: !instanceId };
  }

  /* ── Znajomi → „Dołącz do gry” (friendjoin.js) ── */

  /**
   * Everything the „Dołącz do gry” window shows for a friend in a game – found by the friend's account in the newest
   * friends list (what the window holds is not trusted): where the friend is, the version to recommend (the friend's
   * own; from an older launcher, the one the server's ping names), the player's instances with that version first and
   * what a new instance would be. `server`: an address the player typed for a friend who does not show theirs.
   * Nothing is changed here.
   */
  async function describeFriend(mc, { server: typed = '' } = {}) {
    const friend = (social.friends.last()?.list.friends ?? []).find((f) => f.mc === mc);
    if (!friend) throw new Error('Tego znajomego nie ma już na liście – odśwież ją.');
    const nick = friend.name || 'Znajomy';
    if (friend.status !== 'playing') throw new Error(`${nick} nie gra teraz – „Dołącz do gry” pojawi się, gdy wejdzie do gry.`);
    const where = friendJoin.whereOf(friend);
    const own = where === 'hosting' ? friend.hosting.domain : where === 'server' ? friend.server : null;
    const typedAddress = !own && String(typed ?? '').trim() ? serverList.cleanAddress(typed) : null;
    const address = own ?? typedAddress;
    const game = friendJoin.gameOf(friend);
    let from = game.mc ? 'friend' : null;
    let answer = null;
    let serverText = null;
    if (!game.mc && address) {
      answer = await Promise.resolve(pingFn(address, { timeout: 2500 })).catch(() => null);
      if (answer?.online) {
        const found = friendJoin.versionOfServer(answer.version, await versionOrder());
        if (found) [game.mc, from] = [found, 'server'];
        else serverText = short(answer.version, 60) || null;
      }
    }
    const list = friendJoin.rankInstances(instances.list(), game, { selected: settings.get().selectedInstance }).map(({ instance: i, match }) => ({
      id: i.id,
      name: i.name,
      mcVersion: i.mcVersion,
      loader: i.loader,
      icon: i.icon,
      modpack: i.modpack?.iconUrl ? { iconUrl: i.modpack.iconUrl } : null,
      match,
      running: inGame(i),
      hasServer: Boolean(address) && serverList.list(i).some((s) => sameAddress(s.address, address)),
    }));
    const loader = friendJoin.loaderForNew(game.loader);
    let create;
    try {
      create = await gameFor({ mc: game.mc, loader });
    } catch (err) {
      if (!loader) throw err;
      create = await gameFor({ mc: game.mc }); // (no build of that loader for this version: the usual choice)
    }
    const serverName = where === 'hosting' ? (lanWorldName(nick) ?? address) : address;
    // (only the friend's own address is kept – one the player typed comes again with „Dołącz”, as it is in the field then)
    const token = remember(pendingInvites, { friend: { mc, name: nick }, address: own, serverName, create, ids: list.map((i) => i.id) });
    return { token, friend: { mc, name: nick }, where, address, typed: Boolean(typedAddress), game: { mc: game.mc, loader: game.loader, from, serverText }, ping: answer, instances: list, create: { mc: create.mc, loader: create.loader } };
  }

  /**
   * The player picked an instance in „Dołącz do gry” (or a new one): the server goes onto its list – the friend's, or
   * the one typed in the window – and the window then starts the game into it. Returns { instance, server, added,
   * created }; `server` is null when there is no address (the game starts without joining).
   */
  async function acceptFriend(token, { instanceId = null, server: typed = '' } = {}) {
    const pending = pendingInvites.get(token);
    if (!pending?.friend) throw new Error('To okno nie jest już aktualne – kliknij „Dołącz do gry” jeszcze raz.');
    const address = pending.address ?? (String(typed ?? '').trim() ? serverList.cleanAddress(typed) : null);
    let instance;
    if (instanceId) {
      instance = need(instanceId);
      if (!pending.ids.includes(instance.id)) throw new Error('Tej instancji nie było na liście – kliknij „Dołącz do gry” jeszcze raz.');
      if (inGame(instance)) throw new Error(`Instancja „${instance.name}” już działa – zamknij w niej grę albo wybierz inną.`);
    } else {
      const { create } = pending;
      // (named after the server it joins – the one in the field now, when the player typed it)
      instance = instances.create({ name: sharing.freeInstanceName(short(address, 48) || `Minecraft ${create.mc}`), mcVersion: create.mc, loader: create.loader, icon: 'hammer', optimized: create.loader !== 'vanilla', hammerClient: true });
      settings.set({ selectedInstance: instance.id });
    }
    let added = false;
    if (address) {
      added = !serverList.list(instance).some((s) => sameAddress(s.address, address));
      if (added) serverList.add(instance, { name: (pending.address && pending.serverName) || address, address });
    }
    pendingInvites.delete(token);
    return { instance: instances.get(instance.id), server: address, added, created: !instanceId };
  }

  /** „Zaproś”: the link for one server of an instance, with the instance's game version and loader. */
  function inviteLink(instanceId, address, { pack = true } = {}) {
    const instance = need(instanceId);
    const server = serverList.list(instance).find((s) => s.address === address);
    if (!server) throw new Error('Nie ma już takiego serwera na liście – odśwież ją.');
    const packId = recipes.MODRINTH_ID.test(String(instance.modpack?.projectId ?? '')) ? instance.modpack.projectId : null;
    const name = short(String(server.name ?? '').replace(/§[0-9a-fk-or]/gi, ''), invites.MAX_NAME);
    let link;
    try {
      link = invites.buildInvite({ server: server.address, name: name === server.address ? null : name, mc: instance.mcVersion, loader: instance.loader, pack: pack && packId ? packId : null }, { website: config.website });
    } catch {
      throw new Error('Dla tego adresu nie da się zrobić zaproszenia – zaproszenie przyjmuje tylko adres w postaci host albo host:port.');
    }
    return { link, web: link.startsWith('https://'), server: { name: name || server.address, address: server.address }, mc: instance.mcVersion, loader: instance.loader, pack: packId ? { name: short(instance.modpack.name, 80) || 'Paczka modów', included: Boolean(pack) } : null };
  }

  /**
   * „Graj ze znajomymi”: e4mc and what it requires go into the instance (lan.js). When they are already there and on,
   * nothing changes – also while the game runs; otherwise the files change only while its game is closed (a mod added
   * under a running game would not load until the next start anyway). Returns lan.status() plus what was installed.
   */
  async function lanPrepare(id) {
    const instance = complete(need(id));
    const state = await lan.status(instance);
    if (!state.supported) throw new Error(state.reason);
    if (state.ready) return { ...state, installed: [], enabled: [], warnings: [] };
    const done = await contentTask(instance.id, 'e4mc wczyta się dopiero przy następnym uruchomieniu gry', (inst) => withProgress('Instalacja e4mc', (onProgress) => lan.ensure(inst, { onProgress }), { scope: 'lan', instanceId: inst.id }));
    return { ...state, ready: true, adds: [], installed: done.installed, enabled: done.enabled, warnings: done.warnings };
  }

  /* ── Hammer+: what the launcher does by itself after a game session ── */

  /**
   * Automatyczne kopie światów: packs the worlds played since `since` and keeps the newest few automatic backups
   * of each. The instance is held like during a manual backup, so the game cannot be started in the middle –
   * and nothing happens when it already runs again.
   */
  async function autoBackupWorlds(instance, since) {
    const s = settings.get();
    if (!s.autoBackup || !plus.status().active) return null;
    if (inGame(instance) || worldTasks.has(instance.id)) return null;
    worldTasks.add(instance.id);
    try {
      const result = await autoBackup.run(instance, {
        since,
        keep: s.autoBackupKeep,
        now,
        stop: () => inGame(instance),
        backup: (world) => withProgress(`Automatyczna kopia: ${world}`, (onProgress) => worldSaves.backup(instance, world, { auto: true, onProgress })),
      });
      const names = result.made.map((b) => `„${b.world}”`);
      if (names.length) emit('toast', { kind: 'ok', text: names.length === 1 ? `Automatyczna kopia świata ${names[0]} jest gotowa.` : `Automatyczne kopie światów są gotowe: ${names.join(', ')}.` });
      for (const f of result.failed) emit('toast', { kind: 'warning', text: `Nie udało się zrobić automatycznej kopii świata „${f.world}”. ${f.error}` });
      if (result.made.length) emit('worlds:backups', { instanceId: instance.id });
      return result;
    } finally {
      worldTasks.delete(instance.id);
    }
  }

  /* ── Kopia zapasowa światów: a world back to an earlier version, in place (Hammer+) ── */

  /** A swap that a crash cut off is finished first (never under a running game or a world task of this instance). */
  function recoverWorlds(instance) {
    if (inGame(instance) || worldTasks.has(instance.id)) return [];
    return worldSaves.recoverSwaps(instance);
  }

  /** The worlds of an instance, each with `previous`: the backup „Przywróć wczorajszą wersję” puts back (or null). */
  async function worldList(id) {
    const instance = need(id);
    recoverWorlds(instance);
    const [list, backups] = await Promise.all([worldSaves.list(instance), worldSaves.listBackups(instance)]);
    return list.map((w) => ({ ...w, previous: autoBackup.previousVersion(backups, w.folder, now()) }));
  }

  /**
   * Puts a backup of a world in its place (worlds.restoreInPlace): refused while the instance's game runs or is
   * being prepared, and during another backup or restore. Hammer+ – except a backup made before a restore
   * („Cofnij”), so the way back never depends on Hammer+. Returns { folder, safety, from }.
   */
  async function restoreWorldInPlace(id, folder, file) {
    const instance = idle(id, 'gra nadpisałaby przywrócony świat');
    return worldTask(instance, `Przywracanie świata: ${folder}`, async (onProgress) => {
      const backup = (await worldSaves.listBackups(instance)).find((b) => b.file === file);
      if (!backup) throw new Error('Nie ma już takiej kopii zapasowej – odśwież listę.');
      if (backup.world !== folder) throw new Error('Ta kopia zapasowa jest z innego świata.');
      if (!backup.safety) plus.need('Przywracanie wcześniejszej wersji świata');
      worldSaves.recoverSwaps(instance); // what an earlier swap left behind goes first (the game is not running – see idle)
      const result = await worldSaves.restoreInPlace(instance, folder, file, { onProgress, now: new Date(now()) });
      // Backups from before a restore stay a week (the newest one always); older ones go now.
      if (plus.status().active) await autoBackup.prune(instance, folder, settings.get().autoBackupKeep, { now: now(), auto: false }).catch(() => null);
      return result;
    });
  }

  /** The account the cloud copy belongs to – its code and Minecraft UUID. Throws without Hammer+. */
  function cloudAccount() {
    const st = plus.need('Chmura');
    return { code: plus.token(), mc: cleanUuid(st.account.id) };
  }
  let cloudNote = null; // why the last try did not reach the shop (shown in the Chmura card)
  /** Runs one cloud call. A shop that is not online is an answer – { offline, note } – not an error. */
  async function cloudCall(fn) {
    const { code, mc } = cloudAccount();
    try {
      const res = await fn(code, mc);
      cloudNote = null;
      return res;
    } catch (err) {
      if (!err?.offline) throw err;
      cloudNote = err.message;
      return { offline: true, note: err.message };
    }
  }

  /** Automatic cloud copy after a game session; a newer copy in the cloud is a question for the player. */
  async function autoCloudPush() {
    if (!settings.get().cloudAuto || !plus.status().active) return null;
    try {
      const res = await cloudCall((code, mc) => cloud.afterSession(code, mc));
      if (res.conflict) emit('cloud:conflict', res);
      else if (res.ok) emit('cloud:synced', { at: res.at, direction: 'push' });
      return res;
    } catch (err) {
      emit('toast', { kind: 'warning', text: `Nie udało się wysłać kopii do chmury. ${err.message}` });
      return null;
    }
  }

  /**
   * A game session ended: first the automatic backups of the worlds played (the instance is held from this very
   * moment), then the cloud copy. Runs in the background – `sessionWork` keeps track of it.
   */
  function afterSession(instance, lastedMs) {
    const work = (async () => {
      await autoBackupWorlds(instance, now() - lastedMs).catch(() => null);
      sessionWork.set(work, 'cloud');
      await autoCloudPush();
    })();
    sessionWork.set(work, 'backup');
    work.finally(() => sessionWork.delete(work));
  }

  /** A short word to the website about the session that ended: quitting waits for it, TELL_MS at most. */
  const TELL_MS = 3000;
  function tellBeforeQuit(said) {
    let timer = null;
    const work = Promise.race([said, new Promise((resolve) => (timer = setTimeout(resolve, TELL_MS)))]).finally(() => {
      clearTimeout(timer);
      sessionWork.delete(work);
    });
    sessionWork.set(work, 'cloud');
  }

  /** Resolves when everything started by the last game sessions is done (main.js waits for it before quitting). */
  async function afterSessions() {
    await new Promise((resolve) => setImmediate(resolve)); // a session that ended this very moment has registered by then
    await Promise.allSettled([...sessionWork.keys()]);
  }

  /**
   * What quitting right now would cut off: 'server' („Mój serwer” runs: it saves the world and stops first), 'backup' (a world backup or restore – automatic after a game, or one the
   * player started), 'cloud' (only the cloud copy after a game is still being sent) or null. main.js asks before it quits.
   */
  function quitWork() {
    if (host.busy()) return 'server';
    if (worldWork.size || [...sessionWork.values()].includes('backup')) return 'backup';
    return sessionWork.size ? 'cloud' : null;
  }

  /**
   * Quitting waits for what quitWork() names – at most `maxMs`. A backup of a huge world on a slow disk must not keep
   * the launcher alive for ever: after that it quits anyway, and the next backup of the instance clears the
   * half-written .part (worlds.js). → { waited, finished }: whether there was anything to wait for, and whether it ended.
   */
  async function beforeQuit({ maxMs = QUIT_WAIT_MS } = {}) {
    await new Promise((resolve) => setImmediate(resolve)); // (as in afterSessions)
    if (!quitWork()) return { waited: false, finished: true };
    let timer = null;
    const cap = new Promise((resolve) => (timer = setTimeout(resolve, maxMs, false)));
    const done = (async () => {
      await host.close();
      await afterSessions();
      await Promise.allSettled([...worldWork]);
      return true;
    })();
    const finished = await Promise.race([done, cap]);
    clearTimeout(timer);
    return { waited: true, finished };
  }

  /* ── Peleryny: the Hammer capes (two for everybody, the rest with Hammer+ or bought), one's own and the switch ── */
  const CUSTOM_FILE = path.join(root, 'capes', 'custom.png');
  const CUSTOM_MAX = 512 * 1024;
  const hasCustomCape = () => fs.existsSync(CUSTOM_FILE);
  const capeInfo = (id) => capes.find((c) => c.id === id) ?? null;
  /** The player's designed cape (Kreator peleryny): its code, '' when there is none (or it is broken). */
  const savedDesign = () => capeDesigns.clean(settings.get().capeDesign);
  /**
   * One's own cape – from a picture (CUSTOM_CAPE) or from Kreator peleryny (DESIGN_CAPE): with Hammer+, or bought once in
   * the Sklep (cape/custom, cape/design – each on its own; the owner, 23 December: „tylko z Hammer+ albo za 500 młotków”).
   */
  const mayMake = (id) => plus.status().active || codeItems.unlocked().capes.includes(id);
  /** Throws a Polish sentence with both ways to get it unless the player may make this cape. */
  function needMaker(id) {
    if (mayMake(id)) return;
    throw new Error(`${id === CUSTOM_CAPE ? 'Własną pelerynę z obrazka' : 'Kreator peleryny'} masz z Hammer+ albo po jednym zakupie w Sklepie za młotki – wtedy zostaje na zawsze.`);
  }
  /**
   * May this cape be worn right now? Free capes always; one's own picture and one's design with Hammer+ or bought
   * (mayMake); a Hammer+ cape while Hammer+ runs and its set has it (plusset.js) – or for as long as the account holds it.
   */
  function capeAllowed(id) {
    if (!id) return true;
    if (capeInfo(id)?.free) return true;
    // Przedmioty na kod: a cape from a picture, or a Hammer+ cape handed out with a code – for as long as it is held
    if (isItemCape(id)) return Boolean(codeItems.capeItem(id));
    if (capeInfo(id) && codeItems.unlocked().capes.includes(id)) return true;
    if (id === DESIGN_CAPE) return Boolean(savedDesign()) && mayMake(id);
    if (id === CUSTOM_CAPE) return hasCustomCape() && mayMake(id);
    return plus.status().active && Boolean(capeInfo(id)) && plusCovers(codeItems.plusSet(), 'cape', id);
  }
  /** The Hammer cape the game draws: '' when the switch is off or the cape is not allowed (any more). */
  function wornCape() {
    const s = settings.get();
    if (s.capeOn === false) return '';
    // an item cape whose picture was changed since: the same item, its new picture
    if (isItemCape(s.hammerCape)) return codeItems.capeItem(s.hammerCape)?.cape ?? '';
    return capeAllowed(s.hammerCape) ? s.hammerCape : '';
  }
  /** One's own cape goes into the instance as config/hammerclient/cape.png – and out again when it is not worn. */
  function deliverCustomCape(instance, on) {
    const target = path.join(instance.dir, 'config', 'hammerclient', 'cape.png');
    if (on && hasCustomCape()) {
      const mine = fs.readFileSync(CUSTOM_FILE);
      if (fs.existsSync(target) && fs.readFileSync(target).equals(mine)) return 'kept';
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, mine);
      return 'copied';
    }
    if (!fs.existsSync(target)) return 'none';
    fs.rmSync(target, { force: true });
    return 'removed';
  }
  const customDataUrl = () => {
    try {
      return hasCustomCape() ? `data:image/png;base64,${fs.readFileSync(CUSTOM_FILE).toString('base64')}` : null;
    } catch {
      return null;
    }
  };
  /** Everything the Peleryny card shows. */
  function capeState() {
    const s = settings.get();
    const held = codeItems.state();
    return {
      capes: capes.map((c) => ({ ...c })),
      selected: isItemCape(s.hammerCape) ? (codeItems.capeItem(s.hammerCape)?.cape ?? '') : capeAllowed(s.hammerCape) ? s.hammerCape : '',
      // Przedmioty na kod: the capes from pictures the account holds ({ cape, name, image, og, n, total, until }) and the
      // Hammer+ capes a code unlocked
      items: held.items.filter((i) => i.type === 'cape'),
      owned: held.unlocked.capes.filter((id) => !isItemCape(id)),
      inPlus: held.plusSet.capes, // the capes an active Hammer+ gives (the rest: bought in the Sklep)
      on: s.capeOn !== false,
      lastMojang: s.lastMojangCape || '',
      custom: customDataUrl(),
      design: savedDesign(),
      mayDesign: mayMake(DESIGN_CAPE), // Kreator peleryny / a cape from one's own picture: Hammer+ or bought in the Sklep
      mayCustom: mayMake(CUSTOM_CAPE),
      plus: plus.status().active,
    };
  }

  /**
   * A look picked while a game runs (a trail, wings, a hat, a cape, Hammer+ pasted or removed …): the launcher's file of
   * every running game with Hammer Client is written again – Hammer Client 2.7.2 picks it up within two seconds, no
   * restart. Only for the account that game was started with; the links, the shop API and the season stay as they
   * were at its start. Never throws.
   */
  function lookToGames() {
    try {
      for (const id of games.running.keys()) {
        const started = launchedWith.get(id);
        if (!started || started.account !== playerId()) continue;
        const look = lookForGame();
        const instance = instances.get(id);
        // One's own picture first: the game looks for it the moment the file names it.
        if (look.cape === CUSTOM_CAPE && instance) deliverCustomCape(instance, true);
        writeGameFile(id, look);
      }
    } catch {
      // the next start writes the file anyway
    }
  }

  /** What the launcher's file says about the player: Hammer+, everything worn and held (the selected account's, or asAccount). */
  function lookForGame() {
    const st = plus.status();
    const cape = wornCape();
    return { plus: { active: st.active, until: st.until }, cape, capeDesign: cape === DESIGN_CAPE ? savedDesign() : '', cosmetics: wornCosmetics(), unlocked: codeItems.unlocked(), plusSet: codeItems.plusSet(), effects: settings.get().gameEffects, friends: settings.get().friendsOn, forge: wornForge(cape), itemsAt: settings.get().gameLookAt, menus: settings.get().gameMenus, borderless: settings.get().borderless, live: Boolean(air) && asksAir() };
  }

  /**
   * The launcher's file of one running game, written again: with a new look (look – it stays for the writes after
   * this one) and with the order for the game's video options, when „Tryb laptopa” gave one (orderToGame). False
   * when that game has no Hammer Client or the file could not be written. Never throws.
   */
  function writeGameFile(id, look = null) {
    try {
      const started = launchedWith.get(id);
      const dir = instances.get(id)?.dir;
      if (!started || !dir) return false;
      if (look) started.args = { ...started.args, ...look };
      return rewriteLauncherFile(dir, { ...started.args, options: started.options ?? null });
    } catch {
      return false;
    }
  }

  /**
   * Best effort: tells the shop which cape the player wears, so the games of other players can show it. With
   * Hammer+ the code proves the account – and the cosmetics (Dodatki) go along; a free cape without Hammer+ is proven
   * with the account's own Minecraft sign-in. One's own picture is never sent (only the player sees it).
   * { shared, note } – never throws.
   */
  /** How long a look the website has is trusted: a game started later says it again (the website may have lost it). */
  const LOOK_RESEND_MS = 6 * 60 * 60_000;

  /**
   * atStart: a game is starting – the look is said again when the last time was LOOK_RESEND_MS ago or more. as: the account
   * that game plays with (another one may be picked by now); everything of it is read before the first wait.
   */
  async function shareCape({ atStart = false, as = playerId() } = {}) {
    lookToGames();
    const { cape, design, st, code, look, allowed } = asAccount(as, () => {
      const worn = wornCape();
      const status = plus.status();
      return { cape: worn, design: worn === DESIGN_CAPE ? savedDesign() : '', st: status, code: status.active ? plus.token() : null, look: wornCosmetics(), allowed: !worn || worn === CUSTOM_CAPE || capeAllowed(worn) };
    });
    const sent = cape === CUSTOM_CAPE ? '' : cape;
    const sentKey = design ? `${DESIGN_CAPE}:${design}` : sent; // a new design is a change, like another cape
    const ownNote = cape === CUSTOM_CAPE ? 'Własną pelerynę widzisz tylko Ty – inni gracze z Hammer Client nie widzą wtedy żadnej peleryny Hammer.' : null;
    try {
      if (code) {
        const mc = cleanUuid(st.account.id);
        // The cosmetics go along once any are worn (null takes them off again) – sent again when they change and with
        // a new code, so a renewed Hammer+ shows them to others again. Without any the request is the same as before.
        const lookSent = wearsAny(look) ? JSON.stringify([look, st.until ?? 0]) : '';
        const before = cloud.state(mc);
        const stale = atStart && now() - (before.sentAt ?? 0) >= LOOK_RESEND_MS;
        if (stale || before.capeSent !== sentKey || (before.lookSent ?? '') !== lookSent) {
          await shop.putCape(code, sent || null, lookSent ? look : before.lookSent ? null : undefined, design || undefined);
          cloud.remember(mc, { capeSent: sentKey, lookSent, sentAt: now() });
        }
        return { shared: true, note: ownNote };
      }
      if (!allowed) return { shared: false, note: null };
      // No Hammer+: the account's own sign-in instead – without one (not signed in, no connection) nothing is said.
      const auth = await Promise.resolve()
        .then(() => accounts.launchAuth?.(as))
        .catch(() => null);
      if (!auth?.accessToken || !auth?.id) return { shared: false, note: null };
      const mc = cleanUuid(auth.id);
      // Without Hammer+ the cosmetics worn are the ones held through codes (Przedmioty na kod) – they go along too.
      const lookSent = wearsAny(look) ? JSON.stringify(look) : '';
      const before = cloud.state(mc);
      const same = (before.capeSent ?? '') === sentKey && lookSent === (before.lookSent ?? '');
      const stale = atStart && now() - (before.sentAt ?? 0) >= LOOK_RESEND_MS && Boolean(sent || lookSent);
      // (nothing was ever said and nothing is worn: nothing to say – the sign-in token stays on this computer)
      if (same && !stale) return { shared: true, note: ownNote };
      await shop.putFreeCape(auth.accessToken, sent || null, lookSent ? look : before.lookSent ? null : undefined, design || undefined);
      cloud.remember(mc, { capeSent: sentKey, lookSent, sentAt: now() });
      return { shared: true, note: ownNote };
    } catch (err) {
      return { shared: false, note: err?.offline ? 'Inni gracze zobaczą ją, gdy serwer Hammer Launcher będzie dostępny.' : String(err?.message ?? err) };
    }
  }

  /** Picks a cape: an id from capes.json, 'custom' (one's own picture) or ''/null for none. Picking one switches capes on. */
  async function setHammerCape(id) {
    const cape = id == null ? '' : String(id);
    if (cape && !capeAllowed(cape)) {
      if (cape === CUSTOM_CAPE || cape === DESIGN_CAPE) {
        needMaker(cape);
        throw new Error(cape === CUSTOM_CAPE ? 'Najpierw wgraj własną pelerynę.' : 'Najpierw zaprojektuj pelerynę w kreatorze.');
      }
      if (isItemCape(cape)) throw new Error('Tej peleryny z kodu już nie masz – odśwież zakładkę.');
      if (!capeInfo(cape)) throw new Error('Nie ma takiej peleryny – odśwież zakładkę.');
      // a cape Hammer+ does not give: a season's is only won, any other is bought in the Sklep
      if (capeInfo(cape).season) throw new Error(`„${capeInfo(cape).name}” to nagroda z sezonu – wbijasz ją, grając, w Sklepie → „Sezon”.`);
      if (!plusCovers(codeItems.plusSet(), 'cape', cape)) throw new Error(outsideText(capeInfo(cape).name));
      plus.need('Peleryny Hammer+');
    }
    settings.set({ hammerCape: cape, ...(cape ? { capeOn: true } : {}) });
    return { ...capeState(), ...(await shareCape()) };
  }

  /** The cape switch. lastMojang: the Mojang cape to bring back when it goes on again ('' = none). */
  async function setCapeOn(on, lastMojang) {
    settings.set({ capeOn: Boolean(on), ...(typeof lastMojang === 'string' ? { lastMojangCape: lastMojang } : {}) });
    return { ...capeState(), ...(await shareCape()) };
  }

  /** Hammer+ or bought: one's own cape – a PNG in the cape layout (2:1, 64×32 up to 2048×1024), at most 512 KB. null = cancelled. */
  async function pickCustomCape() {
    needMaker(CUSTOM_CAPE);
    const file = await pickFile?.({ title: 'Wybierz obraz peleryny (PNG 64×32)', filters: [{ name: 'Peleryna (PNG)', extensions: ['png'] }] });
    if (!file) return null;
    const buf = fs.readFileSync(file);
    if (buf.length > CUSTOM_MAX) throw new Error('Plik peleryny jest za duży – najwyżej 512 KB.');
    const size = pngSize(buf);
    if (!size) throw new Error('To nie jest obraz PNG. Peleryna musi być plikiem PNG w układzie peleryny Minecrafta (np. 64×32).');
    const { width, height } = size;
    if (width !== height * 2 || width < 64 || width > 2048 || width % 64 !== 0) throw new Error(`Peleryna musi mieć układ peleryny Minecrafta: 64×32 albo jego wielokrotność (np. 128×64, 512×256). Ten obraz ma ${width}×${height}.`);
    fs.mkdirSync(path.dirname(CUSTOM_FILE), { recursive: true });
    fs.writeFileSync(CUSTOM_FILE, buf);
    settings.set({ hammerCape: CUSTOM_CAPE, capeOn: true });
    return { ...capeState(), ...(await shareCape()) };
  }

  /** Kreator peleryny (Hammer+ or bought): saves the design (a code – renderer/js/capedesign2.js) and puts it on at once. */
  async function saveCapeDesign(code) {
    needMaker(DESIGN_CAPE);
    if (!capeDesigns.valid(code)) throw new Error('Ten projekt peleryny jest uszkodzony – zaprojektuj ją jeszcze raz.');
    settings.set({ capeDesign: code, hammerCape: DESIGN_CAPE, capeOn: true });
    return { ...capeState(), ...(await shareCape()) };
  }

  /** Removing one's own cape is always allowed; the copies in the instances go at their next start. */
  async function removeCustomCape() {
    fs.rmSync(CUSTOM_FILE, { force: true });
    if (settings.get().hammerCape === CUSTOM_CAPE) settings.set({ hammerCape: '' });
    return { ...capeState(), ...(await shareCape()) };
  }

  /*
   * ── Dodatki na postać: wings, a halo, a hat, a pet and a trail Hammer Client draws on / by the player (Hammer+), next
   *    to the capes – the item skins (the look of the item in the hand), the title over the nickname and the entrance to a
   *    server are kept the same way ──
   */
  const cosmeticList = loadCosmetics();
  const NO_LOOK = Object.freeze({ wings: '', halo: '', hat: '', pet: '', trail: '', ...Object.fromEntries(MORE_SLOTS.map((s) => [s, ''])) });
  /** What the player picked – kept while Hammer+ is off, so it comes back with Hammer+. The halo: on / off and which one. */
  function pickedCosmetics() {
    const s = settings.get();
    return cleanLook({ wings: s.cosmeticWings, halo: s.cosmeticHalo ? s.cosmeticHaloStyle || 'halo' : '', hat: s.cosmeticHat, pet: s.cosmeticPet, trail: s.cosmeticTrail, ...Object.fromEntries(MORE_SLOTS.map((slot) => [slot, s[COSMETIC_KEYS[slot]]])) }, cosmeticList);
  }
  /**
   * What the game draws and other players see: of the pick, what Hammer+'s set gives while Hammer+ is active
   * (plusset.js) and what the account holds (bought in „Sklep”, codes, prizes) – with or without Hammer+.
   */
  function wornCosmetics() {
    const picked = pickedCosmetics();
    const open = codeItems.unlocked();
    const set = plus.status().active ? codeItems.plusSet() : null;
    const keep = (slot) => (picked[slot] && (plusCovers(set, slot, picked[slot]) || (open[slot] ?? []).includes(picked[slot])) ? picked[slot] : '');
    return { ...NO_LOOK, wings: keep('wings'), halo: keep('halo'), hat: keep('hat'), pet: keep('pet'), trail: keep('trail'), ...Object.fromEntries(MORE_SLOTS.map((slot) => [slot, keep(slot)])) };
  }
  /**
   * Everything the Dodatki card shows: { items: [{ id, slot, name }], wings, halo, hat, pet, trail, plus, owned } – owned: the
   * ids a code unlocked per slot (Przedmioty na kod), worn without Hammer+.
   */
  function cosmeticState() {
    const open = codeItems.unlocked();
    const set = codeItems.plusSet();
    const slots = COSMETIC_SLOTS;
    // inPlus: per slot, the ids an active Hammer+ gives (the rest: bought in the Sklep)
    return { items: cosmeticList.map((c) => ({ ...c })), ...wornCosmetics(), plus: plus.status().active, owned: Object.fromEntries(slots.map((s) => [s, open[s] ?? []])), inPlus: Object.fromEntries(slots.map((s) => [s, set[s] ?? []])) };
  }
  /** A look's name for a sentence: the cape's or the cosmetic's own (Polish) name. */
  function nameOfLook(slot, id) {
    try {
      return (slot === 'cape' ? capeInfo(id)?.name : cosmeticList.find((c) => c.slot === slot && c.id === id)?.name) ?? id;
    } catch {
      return id; // (asked before the lists are read – never in practice)
    }
  }
  /** Puts one on or takes it off: a slot (cosmetics.js SLOTS) with an id ('' or null = none; for the halo also true / false – the golden one). */
  async function setCosmetic(slot, value) {
    if (!COSMETIC_SLOTS.includes(slot)) throw new Error('Nie ma takiego miejsca na dodatek.');
    const next = slot === 'halo' && typeof value === 'boolean' ? (value ? 'halo' : '') : value == null ? '' : String(value);
    if (next && !cosmeticList.some((c) => c.slot === slot && c.id === next)) throw new Error('Nie ma takiego dodatku – odśwież zakładkę.');
    // putting one on needs Hammer+ (PLUS_ONLY), taking it off never does; the halo keeps on / off and which one apart
    settings.set(slot === 'halo' ? { cosmeticHalo: Boolean(next), ...(next && { cosmeticHaloStyle: next }) } : { [COSMETIC_KEYS[slot]]: next });
    return { ...cosmeticState(), ...(await shareCape()) };
  }

  /** Everything worn besides the skin, for an outfit: { cape (the Hammer one, '' = none), design?, cosmetics { slot: id } }. */
  function outfitLook() {
    const cape = wornCape();
    const cosmetics = Object.fromEntries(Object.entries(wornCosmetics()).filter(([, id]) => id));
    return { cape, ...(cape === DESIGN_CAPE && { design: savedDesign() }), cosmetics };
  }
  /** The settings that put these on, place by place. What the account may not wear now is named in `missing` – its place stays empty. */
  function patchOf(wanted, slots, missing) {
    const open = codeItems.unlocked();
    const set = plus.status().active ? codeItems.plusSet() : null;
    const patch = {};
    for (const slot of slots) {
      let next = wanted[slot];
      if (next && !plusCovers(set, slot, next) && !(open[slot] ?? []).includes(next)) {
        missing.push(nameOfLook(slot, next));
        next = '';
      }
      if (slot === 'halo') Object.assign(patch, { cosmeticHalo: Boolean(next), ...(next && { cosmeticHaloStyle: next }) });
      else patch[COSMETIC_KEYS[slot]] = next;
    }
    return patch;
  }
  /** Several places at once – „Gotowe zestawy” (renderer/js/readysets.js) and the way back from one: { slot: id | '' } → the state as of setCosmetic + missing: [names]. */
  async function wearMany(looks) {
    const slots = COSMETIC_SLOTS.filter((slot) => looks && typeof looks === 'object' && Object.hasOwn(looks, slot));
    const missing = [];
    settings.set(patchOf(cleanLook(looks, cosmeticList), slots, missing));
    return { ...cosmeticState(), ...(await shareCape()), missing };
  }
  /**
   * The rest of an outfit goes on after its skin: what it names and the account may wear now; places it leaves empty are
   * emptied. What Hammer+ no longer gives, or the account no longer has, is left out – `warning` names it.
   */
  async function wearOutfit(id, res) {
    const look = skinStore.outfits().find((o) => o.id === id)?.look;
    if (!look) return res;
    const missing = [];
    const patch = patchOf(cleanLook(look.cosmetics, cosmeticList), COSMETIC_SLOTS, missing);
    const design = look.cape === DESIGN_CAPE ? capeDesigns.clean(look.design) : '';
    if (design && mayMake(DESIGN_CAPE)) patch.capeDesign = design;
    const cape = typeof look.cape === 'string' ? look.cape : '';
    if (cape === DESIGN_CAPE ? Boolean(patch.capeDesign) : capeAllowed(cape)) Object.assign(patch, { hammerCape: cape, ...(cape && { capeOn: true }) });
    else if (cape) missing.push(capeInfo(cape)?.name ?? 'Peleryna');
    settings.set(patch);
    await shareCape();
    return missing.length ? { ...res, warning: `${res.warning ? `${res.warning} ` : ''}Bez: ${missing.join(', ')} – tego teraz nie możesz założyć.` } : res;
  }

  /**
   * Puts on an item the account holds through a code: a cape (from a picture, or a Hammer+ cape), a cosmetic (its slot),
   * a skin (onto the Microsoft account – it lands in „Twoje skórki” too). An emote is used in the game (H).
   */
  async function wearCodeItem(id) {
    const item = codeItems.held().find((i) => i.id === String(id ?? ''));
    if (!item) throw new Error('Nie masz już tego przedmiotu – odśwież zakładkę.');
    if (item.type === 'cape') return { kind: 'cape', res: await setHammerCape(item.cape) };
    if (item.type === 'cosmetic' && item.slot === 'cape') return { kind: 'cape', res: await setHammerCape(item.ref) };
    if (item.type === 'cosmetic' && item.slot === 'spray') return { kind: 'spray', res: null }; // (picked and sprayed in the game – G)
    if (item.type === 'cosmetic') return { kind: 'cosmetic', res: await setCosmetic(item.slot, item.ref) };
    if (item.type === 'skin') {
      const png = await codeItems.pictureBytes(item);
      return { kind: 'skin', res: await withSkins((auth) => skinStore.upload(auth, { png, variant: item.variant, name: item.name })) };
    }
    return { kind: 'emote', res: null };
  }

  /**
   * "Napraw instancję": the next start installs the mod loader again and checks every game file against Mojang's
   * checksums. Worlds, mods and settings are not touched.
   */
  function repairInstance(instanceId) {
    const instance = idle(instanceId, 'naprawa zmienia pliki, których gra właśnie używa');
    return instances.patchInternal(instance.id, { versionId: null, installedFor: null, verifyFiles: true });
  }

  /** The log of the last (or running) game of an instance; after a launcher restart the game's own latest.log. */
  function currentLog(instance) {
    const lines = games.logs(instance.id);
    if (lines.length) return lines.map((l) => l.line).join('\n');
    try {
      const file = path.join(instance.dir, 'logs', 'latest.log');
      const size = fs.statSync(file).size;
      const length = Math.min(size, 12 * 1024 * 1024);
      const buf = Buffer.alloc(length);
      const fd = fs.openSync(file, 'r');
      try {
        fs.readSync(fd, buf, 0, length, size - length);
      } finally {
        fs.closeSync(fd);
      }
      return buf.toString('utf8');
    } catch {
      return '';
    }
  }

  const cleanupOptions = () => ({ javaPaths: [settings.get().javaPath], runtimes: host.runtimes() });
  /** Restarting the launcher would throw everybody off „Mój serwer”: the player stops it first. */
  const noServer = () => {
    const s = host.active();
    if (s) throw new Error(`Najpierw zatrzymaj „${s.name}” (Mój serwer) – aktualizacja uruchamia launcher od nowa.`);
  };

  /* ── „Mój serwer” (host.js): a real server on this computer, its public address from playit.gg (playit.js) ── */
  const hostDir = path.join(root, 'hosting');
  const tunnel = createPlayit({
    dir: hostDir,
    fetchFn,
    version: appVersion,
    openUrl: async (url) => {
      if (!openUrl) throw new Error('Nie udało się otworzyć przeglądarki.');
      await openUrl(url);
    },
    onChange: (state) => {
      emit('host:tunnel', state);
      host.tunnelChanged(); // the server's own name leads to this address (hostdomain.js)
      social.friends.beat(); // friends get (or lose) the address at once
    },
    now,
    ...hostParts.tunnel,
  });
  let friendsKnow = null; // the address of „Mój serwer” friends were told last
  const host = createHost({
    dir: hostDir,
    content,
    modrinth,
    instances,
    versionsApi,
    fetchFn,
    emit: (channel, payload) => {
      emit(channel, payload);
      if (channel !== 'host:state') return;
      const address = hostedServer()?.domain ?? null;
      if (address === friendsKnow) return;
      friendsKnow = address;
      social.friends.beat(); // it runs now, or its own name works
    },
    trash,
    now,
    tunnel,
    website: config.website,
    buildInvite: invites.buildInvite,
    domains: { ask: (method, body) => social.call(method, '/server-address', body), about: () => shop.communityPublic('/server-address') },
    t,
    owner: () => selectedAccount(),
    isPlaying: (id) => games.isRunning(id) || busy.has(id),
    icon: path.join(__dirname, '..', 'renderer', 'assets', 'server-icon.png'),
    /** Mojang's own Java for the server's game version, in the launcher's runtime/ like the games' – java.exe, whose console the launcher reads. */
    prepareJava: async (component, report) => {
      const dispatcher = createDispatcher(settings.get().concurrentDownloads);
      try {
        const java = await ensureJava(paths, component, { dispatcher, fetchFn, progress: createProgress((e) => report(e.label, e.done, e.total)) });
        const plain = java.replace(/javaw\.exe$/i, 'java.exe');
        return fs.existsSync(plain) ? plain : java;
      } finally {
        dispatcher.close().catch(() => null);
      }
    },
    ...hostParts.host,
  });
  /** Your own server as the friends' launchers know a hosted world – only with an address they can use, and unless it is switched off. */
  const hostedServer = () => {
    const s = host.active();
    const address = s?.state === 'running' && s.showFriends ? host.publicAddress(s.port) : null;
    return address ? { domain: address, mc: s.mcVersion, loader: s.kind === 'fabric' ? 'fabric' : '', name: s.name } : null;
  };
  /** The window „Wejdź na swój serwer”: like an invitation – which instance, or a new one of that version. */
  const joinHost = (id) => {
    const s = host.get(id);
    return describeInvite(invites.cleanInvite({ server: s.address.local, name: s.name, mc: s.mcVersion, loader: s.kind === 'fabric' ? 'fabric' : null }));
  };

  /**
   * Skins and capes of the selected account. Each change answers with the new state; the account's head in the
   * launcher follows it. A token the Minecraft services refuse is refreshed once (force) before the player is asked
   * to sign in again.
   */
  async function withSkins(fn) {
    const id = settings.get().selectedAccount;
    const res = await fn((force) => accounts.launchAuth(id, { force }));
    accounts.setSkin?.(res.account.id, { skinUrl: res.skin?.url ?? null, skinVariant: res.skin?.variant ?? 'classic' });
    return res;
  }

  const stamp = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 64) ? v : undefined;

  /* ── Społeczność (social.js) ── */
  /** A world this computer opened for friends right now ({ domain, mc, loader, name }) – „Graj ze znajomymi” (lan.js). */
  const hostingNow = () => {
    const open = lan.current();
    return open ? { domain: open.domain, mc: open.mc ?? '', loader: open.loader ?? '', name: open.name ?? '' } : hostedServer();
  };
  /**
   * What friends may see of this computer: a game runs (an FPS test does not count), its Minecraft version and loader,
   * where it is – the server read from its log or the one it was started into, a singleplayer world – and the world
   * it hosts. (social.js me() decides what of it leaves the computer.)
   */
  function socialActivity() {
    const ids = [...games.running.keys()].filter((id) => !benchRuns.has(id));
    if (!ids.length) return { playing: false };
    const id = ids.find((i) => gamePlaces.get(i)) ?? ids.find((i) => gameServers.has(i)) ?? ids[0];
    const instance = instances.get(id);
    const place = gamePlaces.get(id);
    const server = place ? (place.kind === 'server' ? (place.address ?? (place.port ? host.publicAddress(place.port) : null) ?? '') : '') : (gameServers.get(id) ?? '');
    return { playing: true, server, hosting: hostingNow() ?? null, version: instance?.mcVersion ?? '', loader: instance?.loader ?? '', place: place?.kind ?? (gameServers.has(id) ? 'server' : '') };
  }
  /**
   * Where this player can be joined right now – what „Zaproś do gry” in Czat offers first: a world opened for friends or
   * „Mój serwer”, and the server the game is on. → [{ server, version, loader, name, world }]
   */
  function chatPlaces() {
    const out = [];
    const hosting = hostingNow();
    if (hosting?.domain) out.push({ server: hosting.domain, version: hosting.mc, loader: hosting.loader, name: hosting.name, world: true });
    const a = socialActivity();
    if (a.playing && a.server && !out.some((p) => p.server === a.server)) out.push({ server: a.server, version: a.version, loader: a.loader, name: '', world: false });
    return out.filter((p) => cleanJoin(p));
  }
  /** The newest FPS test of an instance as the ranking takes it – with this computer's card, processor and memory. */
  function rankingResult(instance) {
    const run = fpsTest.history(instance)[0];
    if (!run) throw new Error('Najpierw zrób test FPS w tej instancji.');
    const sys = systemInfo(gpuInfo(), display());
    return { avg: run.avg, low1: run.low1, seconds: run.seconds ?? fpsTest.DEFAULT_SECONDS, gpu: sys.gpu ?? '', cpu: sys.cpuModel, ramGb: Math.round(sys.totalMem / 1024 ** 3), version: run.mc ?? instance.mcVersion, loader: run.loader || instance.loader, renderDistance: run.graphics?.renderDistance ?? null, preset: '' };
  }
  const PLATFORM_NAMES = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' };
  /** The computer, for „Zgłoś błąd” – nothing that names the player. */
  function reportSystem() {
    const sys = systemInfo(gpuInfo(), display());
    const s = settings.get();
    return { system: `${PLATFORM_NAMES[sys.platform] ?? sys.platform} ${sys.osRelease} (${sys.arch})`, cpu: `${sys.cpuModel} · ${sys.cpuCores} wątków`, ram: `${Math.round(sys.totalMem / 1024 ** 3)} GB`, gpu: sys.gpu || 'nieznana', memory: s.memoryMb ? `${s.memoryMb} MB` : 'automatycznie', java: s.javaPath ? 'własna' : 'z Mojang' };
  }
  /** The newest part of the launcher's own log (its updates) – '' when there is none. */
  function launcherLog() {
    try {
      return fs.readFileSync(path.join(paths.logs, 'launcher-update.log'), 'utf8');
    } catch {
      return '';
    }
  }
  async function sendReport(input = {}) {
    const discord = String(input.discord ?? '').trim();
    if (discord !== (store.get().reportDiscord || '')) store.set({ reportDiscord: discord });
    const instance = input.instanceId ? instances.get(String(input.instanceId)) : null;
    const logs = input.logs ? { launcher: tail(redact(launcherLog()), 120 * 1024), game: instance ? tail(redact(currentLog(instance) ?? ''), 360 * 1024) : '' } : null;
    const game = instance ? `${instance.name} – Minecraft ${instance.mcVersion}${instance.loader !== 'vanilla' ? ` ${LOADER_NAMES[instance.loader] ?? instance.loader}` : ''}` : '';
    return social.report({ text: input.text, kind: input.kind, discord: store.get().reportDiscord, version: appVersion, game, system: reportSystem(), logs });
  }
  /*
   * „Zrzut → link w grze” (gameshare.js): while a game with Hammer Client runs, its chat buttons under „Zrzut zapisany”
   * copy the picture to the clipboard or send it to Galeria graczy – the same jobs as the launcher's Galeria tab.
   */
  /*
   * ── „Efekty” (gameeffects.js): the same options here and in the game's module panel – what was touched last counts ──
   */
  const effectPictures = gameEffects.loadPictures();
  const effectWatchers = new Map(); // instance id → the timer that looks for a change made in its panel
  /** Takes what was changed in this instance's game panel; true when the launcher learned something new. Never throws. */
  function effectsFromGame(instance) {
    try {
      const next = gameEffects.mergeTold(settings.get().gameEffects, gameEffects.readTold(instance.dir), now());
      if (!next) return false;
      settings.set({ gameEffects: next });
      emit('effects:changed', effectState());
      return true;
    } catch {
      return false; // (the game writes it again with the next change)
    }
  }
  /**
   * An item skin put on (or taken off) in this game's „Kuźnia stylów” → „Z Szafy” is worn in the Szafa too (gamelook.js), and the
   * website hears of it, so other players see it. Only for the account the launcher has picked – another one's wardrobe is
   * not touched. True when something was new. Never throws.
   */
  function lookFromGame(instance) {
    try {
      const found = gameLook.newer(settings.get().gameLookAt, gameLook.readTold(instance.dir), now());
      if (!found) return false;
      settings.set({ gameLookAt: found.at });
      const started = launchedWith.get(instance.id);
      if (started && started.account !== playerId()) return true;
      let any = false;
      for (const [slot, id] of Object.entries(found.picks)) {
        const key = COSMETIC_KEYS[slot];
        if (!key || (settings.get()[key] ?? '') === id || (id && !cosmeticList.some((c) => c.slot === slot && c.id === id))) continue;
        try {
          settings.set({ [key]: id });
          any = true;
        } catch {
          // Hammer+ has just run out, or the thing went back: the game hears so with the file written again
        }
      }
      if (any) {
        emit('look:changed', {});
        shareCape().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }
  /** „Menu w grze” picked in this game's panel (gamemenus.js). True when that was news. Never throws. */
  function menusFromGame(instance) {
    try {
      const found = gameMenus.newer(settings.get().gameMenus, gameMenus.readTold(instance.dir), now());
      if (!found) return false;
      settings.set({ gameMenus: found });
      emit('menus:changed', found);
      return true;
    } catch {
      return false;
    }
  }
  /** „Pełny ekran bez ramki” switched in this game's panel (gamewindow.js). True when that was news. Never throws. */
  function windowFromGame(instance) {
    try {
      const found = gameWindow.newer(settings.get().borderless, gameWindow.readTold(instance.dir), now());
      if (!found) return false;
      settings.set({ borderless: found });
      emit('menus:changed', found);
      return true;
    } catch {
      return false;
    }
  }
  function watchEffects(instance) {
    stopEffects(instance.id, { look: false });
    let seen = gameEffects.toldAt(instance.dir);
    let seenLook = gameLook.toldAt(instance.dir);
    let seenMenus = gameMenus.toldAt(instance.dir);
    let seenWindow = gameWindow.toldAt(instance.dir);
    const timer = setInterval(() => {
      const [at, lookAt, menusAt] = [gameEffects.toldAt(instance.dir), gameLook.toldAt(instance.dir), gameMenus.toldAt(instance.dir)];
      if (menusAt !== seenMenus) {
        seenMenus = menusAt;
        if (menusFromGame(instance)) lookToGames();
      }
      const windowAt = gameWindow.toldAt(instance.dir);
      if (windowAt !== seenWindow) {
        seenWindow = windowAt;
        if (windowFromGame(instance)) lookToGames();
      }
      if (at === seen && lookAt === seenLook) return;
      const [effects, look] = [at !== seen && effectsFromGame(instance), lookAt !== seenLook && lookFromGame(instance)];
      [seen, seenLook] = [at, lookAt];
      if (effects || look) lookToGames(); // another game that runs shows the same – and this one learns how a skin was reforged
    }, 2000);
    timer.unref?.();
    effectWatchers.set(instance.id, timer);
  }
  function stopEffects(instanceId, { look = true } = {}) {
    if (!effectWatchers.has(instanceId)) return;
    clearInterval(effectWatchers.get(instanceId));
    effectWatchers.delete(instanceId);
    const instance = look ? instances.get(instanceId) : null; // changed in the last moment before the game closed
    if (instance) (menusFromGame(instance), windowFromGame(instance), effectsFromGame(instance), lookFromGame(instance));
  }
  /** What the „Efekty” tab shows: every effect with its options, the pictures and what is picked ({ id: { at, on, set } }). */
  const effectState = () => ({ effects: gameEffects.LIST, pictures: effectPictures, picked: settings.get().gameEffects, plus: plus.status().active });
  /** Switches an effect on or off and / or changes its options ({ on?, set? }) – a running game has it within two seconds. */
  function setEffect(id, patch) {
    const effect = gameEffects.LIST.find((e) => e.id === id);
    // (an effect that is nothing but a Hammer+ option: the colour of the glint)
    if (patch?.on === true && effect && effect.settings.every((s) => s.plus) && !plus.status().active) throw new Error(`„${effect.name}” to funkcja Hammer+.`);
    settings.set({ gameEffects: gameEffects.pickEffect(settings.get().gameEffects, id, patch, now()) });
    lookToGames();
    return effectState();
  }

  const shareWatchers = new Map();
  function startShare(instance) {
    stopShare(instance.id);
    const copy = async (file) => {
      if (!copyImage) throw new Error('kopiowanie obrazków nie działa w tej wersji launchera');
      await copyImage(file);
    };
    // the gallery wants a title: a plain one – the player can see the picture in the Galeria tab, the moderators approve it
    const upload = async (name) => {
      await uploadPicture(instance.id, name, { title: 'Zrzut z gry' });
    };
    shareWatchers.set(instance.id, gameShare.watch(instance.dir, { copy, upload }));
  }
  function stopShare(instanceId) {
    shareWatchers.get(instanceId)?.();
    shareWatchers.delete(instanceId);
  }

  /*
   * „Co teraz gra” (nowplaying.js): the song playing on this computer for the game's HUD – read only while a game with
   * Hammer Client asks for it and „Muzyka w grze” is on. main.js gives the source (Windows only) and the picture tool.
   */
  if (mediaSource && squarePicture) {
    music = createNowPlaying({ source: mediaSource, square: squarePicture, enabled: () => settings.get().musicInGame !== false, now, lyrics: createLyrics({ cacheDir: path.join(paths.cache, 'lyrics'), fetchFn, version: appVersion ?? undefined }) });
  }

  /*
   * „Klipy z gry” (clips.js): while a game with Hammer Client runs and the switch is on, its last seconds are kept; a key in the
   * game makes them a video in the player's Filmy → Hammer Klipy. The window hears of a new one (Galeria → Klipy).
   */
  if (recorder && clipsDir) {
    clipper = createClips({ recorder, folder: clipsDir, settings: () => settings.get().clips, now, log: updateLog, onClip: (clip) => clip.file && emit('clips:new', { file: clip.name, seconds: clip.seconds, why: clip.why }) });
  }
  const clipEdit = clipsDir ? createClipEdit({ folder: clipsDir, dir: path.join(paths.root, 'clip-projects'), pickFile, now }) : null; // „Montaż”

  /** A screenshot for Galeria graczy: made a JPEG of at most 2560×1440 (a PNG from a 4K screen is too big) and sent. */
  async function uploadPicture(instanceId, file, opts = {}) {
    let bytes = fs.readFileSync(screenshotPath(need(instanceId), file));
    if (convertImage) bytes = Buffer.from(await convertImage(bytes, { maxWidth: 2560, maxHeight: 1440, format: 'jpeg', quality: 88 }));
    return social.gallery.upload(bytes, { title: opts.title, world: opts.world });
  }

  return {
    playingNow,
    here,
    /** Whether the window wears the festive icon now: the shop's „Motyw sezonowy” and the player's „Motyw świąteczny”. */
    festive: () => seasonForGame() === 'christmas',
    /** Znajomi, Ranking FPS, Zgłoś błąd, Galeria graczy – the website's community (social.js). */
    social: {
      status: () => social.status(),
      friends: () => social.friends.list(),
      enableFriends: async () => {
        const list = await social.friends.enable();
        if (chatting) chat.start();
        return list;
      },
      invite: (name) => social.friends.invite(name),
      answer: (action, mc) => social.friends.act(action, mc),
      privacy: (opts) => social.friends.privacy(opts ?? {}),
      start: () => social.friends.start(),
      stop: () => social.friends.stop(),
      /** The world this computer hosts for friends – „Graj ze znajomymi” hands its getter over. */
      rankingCompare: async () => social.ranking.compare(systemInfo(gpuInfo(), display()).gpu),
      rankingSubmit: async (instanceId) => social.ranking.submit(rankingResult(need(instanceId))),
      rankingRemove: () => social.ranking.remove(),
      report: (input) => sendReport(input ?? {}),
      galleryMine: () => social.gallery.mine(),
      galleryUpload: (instanceId, file, opts) => uploadPicture(instanceId, file, opts ?? {}),
      galleryRemove: (id) => social.gallery.remove(id),
      /** Profil gracza: is the account linked to Discord, a one-time link for the website, unlink. */
      linkState: () => social.profile.state(),
      linkStart: () => social.profile.start(),
      unlink: () => social.profile.unlink(),
      /** The screenshot contest for the banner – null when none runs. */
      contest: () => social.contest(),
    },
    /** Czat ze znajomymi (chat.js). inGame(): a game with Hammer Client runs – it tells about a new message itself. */
    chat: {
      state: () => chat.state(),
      start: () => ((chatting = true), chat.start()),
      wake: () => chatting && chat.wake(),
      room: (id, before) => chat.room(id, before),
      send: (input) => chat.send(input),
      act: (action, input) => chat.act(action, input),
      setOn: (on) => chat.setOn(on),
      places: () => chatPlaces(),
      inGame: () => [...games.running.keys()].some((id) => launchedWith.has(id) && !benchRuns.has(id)),
    },
    /**
     * „Zaproś znajomego”: signedIn(id) right after a Microsoft sign-in, retry() at start, watch() every few minutes
     * (only asks when the Discord app names a new account) – see referral.js. Nothing to confirm; nothing here throws.
     */
    referral: {
      signedIn: (id) => referralSync.signedIn(id),
      retry: () => referralSync.retry(allAccounts().map((a) => a.id)),
      watch: () => referralSync.watch(allAccounts().map((a) => a.id)),
    },
    paths,
    settings,
    instances: {
      ...instances,
      /** The list for the window: an instance still being copied or installed carries `pending` – 'copy' | 'modpack'. */
      list: () => instances.list().map((i) => (making.has(i.id) ? { ...i, pending: making.get(i.id) } : i)),
      /** Edytuj / Usuń: not while the instance is still being copied or installed. */
      update: (id, patch) => instances.update(complete(need(id)).id, patch),
      remove: (id) => instances.remove(complete(need(id)).id),
      /** „Duplikuj” – see duplicateInstance. Asynchronous: resolves with the finished copy. */
      duplicate: (id) => duplicateInstance(id),
      /** „Nowy Minecraft” on the start screen – see newerMinecraft / moveToNewest. */
      newer: (id) => newerMinecraft(id),
      moveToNewest: (id, opts) => moveToNewest(id, { backup: opts?.backup !== false }),
      dismissNewer: (id, version) => {
        const instance = need(id);
        if (typeof version === 'string' && /^[\w.\-+]{1,40}$/.test(version)) instances.patchInternal(instance.id, { newerDismissed: version });
        return true;
      },
    },
    /** A change that the game – running, or still being prepared – or a world backup would trip over is refused. */
    whenIdle: (id, what) => idle(id, what),
    /** Import z innych launcherów: the usual folders, a folder the player picked, and the import of one instance. */
    importer: {
      scan: () => importer.scan(),
      read: (dir) => importer.read(dir),
      parts: (token) => importer.parts(String(token ?? '')),
      install: (token, opts) => importInstance(String(token ?? ''), { hammerClient: opts?.hammerClient !== false, mc: typeof opts?.mc === 'string' ? opts.mc : null, ...(Array.isArray(opts?.take) && { take: opts.take.filter((x) => typeof x === 'string') }) }),
    },
    /** „Z innego klienta” (bring.js): worlds, settings, servers and packs of any other Minecraft into an instance. */
    bring: {
      list: async (id) => bringer.list(need(id)),
      pick: async (id, dir) => bringer.pick(need(id), dir),
      /** The worlds of one place, newest first – plus `newer`: last opened in a newer game than this instance has. */
      worlds: async (id, token) => {
        const instance = need(id);
        const [list, order] = await Promise.all([bringer.worlds(token), versionOrder()]);
        return list.map((w) => ({ ...w, newer: !w.broken && officialGame.isNewer(w.version, instance.mcVersion, order) }));
      },
      /**
       * Copies what was ticked: { worlds: [folder], options, servers, resourcepacks, shaderpacks } → { copied, failed (worlds),
       * options { backup } | null, servers { added, skipped } | null, packs { copied, skipped } | null, errors [sentence] }.
       * One thing that fails does not stop the others.
       */
      take: async (id, token, what = {}) => {
        const instance = idle(id, 'świat skopiowany w trakcie gry mógłby się nie wczytać, a gra nadpisałaby ustawienia');
        const out = { copied: [], failed: [], options: null, servers: null, packs: null, errors: [] };
        const scope = { scope: 'bring' };
        worldTasks.add(instance.id);
        try {
          if (what.worlds?.length) {
            Object.assign(out, await officialGame.copyWorlds(what.worlds, (folder, i, count) =>
              withProgress(`Kopiowanie świata: ${folder}${count > 1 ? ` (${i + 1}/${count})` : ''}`, (onProgress) => bringer.copyWorld(instance, token, folder, { onProgress }), scope),
            ));
          }
          const attempt = async (fn) => fn().catch((err) => out.errors.push(err.message));
          for (const kind of ['resourcepacks', 'shaderpacks']) {
            if (!what[kind]) continue;
            await attempt(async () => {
              const res = await withProgress(kind === 'shaderpacks' ? 'Kopiowanie shaderów' : 'Kopiowanie paczek zasobów', (onProgress) => bringer.packs(instance, token, kind, { onProgress }), scope);
              out.packs = { copied: (out.packs?.copied ?? 0) + res.copied, skipped: (out.packs?.skipped ?? 0) + res.skipped };
            });
          }
          if (what.options) {
            await attempt(async () => {
              out.options = { backup: bringer.options(instance, token).backup };
              instances.patchInternal(id, { graphicsAuto: 'own' }); // the player's own settings: the launcher never swaps them for a preset
            });
          }
          if (what.servers) await attempt(async () => (out.servers = bringer.servers(instance, token)));
          return out;
        } finally {
          worldTasks.delete(instance.id);
        }
      },
    },
    /** „Szybkie ustawienia gry”: options.txt of an instance without starting the game. */
    gameOptions: { read: readQuickOptions, write: writeQuickOptions },
    /**
     * „Tryb laptopa”. has(id): whether an instance has the player's values put aside for a battery session.
     * start(): the launcher has started – with the switch off nothing of the mode stays behind (laptopStart).
     * power(): the power cable was plugged in or pulled out (main.js) – a running game follows (laptopPower).
     */
    laptop: { has: (id) => laptop.has(need(id)), start: laptopStart, power: laptopPower },
    /**
     * „Plan zasilania na czas gry” (Windows). info(): { supported, on, pending }. start(): the launcher has started –
     * a plan written down by a launcher that was closed during a game goes back now.
     */
    power: { info: powerInfo, start: () => (games.running.size ? null : powerDown()) },
    modrinth,
    content,
    /** Modpacks: the instance being installed is marked until it is complete – see installModpack. */
    modpacks: { ...modpacks, ...installs },
    optimizer,
    games,
    versions: versionsApi,
    ensureDefaultInstance,
    launch,
    optimizerInfo,
    applyOptimization,
    boost,
    /** „Shadery dopasowane do komputera” (Optymalizacja) – a pack picked for the graphics card, see shaders.js. */
    shaders: {
      info: async (id) => shaders.info(need(id), systemInfo(gpuInfo(), display())),
      apply: (id, opts) => shaderTask(id, (instance) => shaders.apply(instance, { slug: opts?.slug, system: systemInfo(gpuInfo(), display()), onProgress: (p) => emit('task:progress', { instanceId: instance.id, ...p }) })),
      setEnabled: (id, enabled) => shaderTask(id, async (instance) => shaders.setEnabled(instance, Boolean(enabled))),
      remove: (id) =>
        shaderTask(id, async (instance) => {
          const res = shaders.remove(instance);
          const left = updateWatch.items(instance.id).filter((u) => !(u.type === 'shader' && u.file === res.file)); // nothing to update any more
          if (left.length !== updateWatch.items(instance.id).length) updateWatch.set(instance.id, left);
          return res;
        }),
    },
    ping: (address) => ping(address),
    /** „Test internetu” (nettest.js): the way from the computer to the player's servers, measured in about fifteen seconds. Event: 'nettest:step'. */
    netTest: {
      start: async (id) => {
        const instance = id ? instances.get(id) : null;
        const own = instance ? serverList.list(instance).map((s) => ({ name: s.name || s.address, address: s.address, own: true })) : [];
        const others = (await featured.list().catch(() => [])).map((s) => ({ name: s.name, address: s.address, own: false }));
        return netTest.start({ servers: [...own, ...others], onStep: (step, result) => emit('nettest:step', { step, result }) });
      },
    },
    /** Aktualności and the message bar – from the shop's /news (or newsUrl), else the built-in tips. Nothing here throws. */
    news: {
      /** { news, source, alert, release, ok, fetchedAt, seenAt } – the first call waits a moment for the shop, never long. */
      feed: async () => feedView(await feed.current()),
      /** Asks the shop again (at most once a minute; `force`: now) – the 'news:update' event brings what changed. */
      refresh: async (opts) => feedView(await feed.refresh({ force: opts?.force === true })),
      /** The player closed the message bar: it stays closed until the shop sends another message. A critical one stays. */
      closeAlert: () => {
        const s = feed.peek();
        store.set({ closedAlert: closeAlert(s.alert, store.get().closedAlert) });
        const view = feedView(s);
        emit('news:update', view);
        return view;
      },
      /** The home screen showed the news: what is there now is no longer „nowe” the next time. */
      markSeen: () => {
        const newest = newestAt(feed.peek().news);
        if (newest > store.get().newsSeenAt) store.set({ newsSeenAt: newest });
        return store.get().newsSeenAt;
      },
      start: () => feed.start(),
      stop: () => feed.stop(),
    },
    /** Aktualizacje launchera – see selfupdate.js for the state ({ status, latest, percent, release, required, … }). */
    selfUpdate: {
      status: () => selfUpdate.status(),
      /** „Sprawdź teraz”: asks the shop about the newest version and – where the launcher can update itself – the update server. */
      check: async () => {
        await feed.refresh({ force: true });
        return selfUpdate.check();
      },
      download: () => selfUpdate.download(),
      /** Restarting waits for what the last game session left running (automatic backups, the cloud copy). */
      install: async () => {
        noServer();
        await afterSessions();
        return selfUpdate.install();
      },
      update: async () => {
        noServer();
        await afterSessions();
        return selfUpdate.update();
      },
      /** Asks for the newest version once a minute from now on (main.js, once the launcher has started). */
      watch: () => releaseWatch.start(),
      installOnQuit: (exitCode) => selfUpdate.installOnQuit(exitCode),
      /** The launcher sits in the tray with no window: the update installs quietly – after what the last game session left running. */
      installQuietly: async () => {
        if (host.busy()) return false; // friends play on „Mój serwer” – the update waits
        await afterSessions();
        return selfUpdate.installQuietly();
      },
      /**
       * „Co nowego” right after the launcher updated itself: { version, from, notes } once, then null. The notes are
       * the ones kept when the update was downloaded, else the shop's for this version. A fresh install has nothing to tell.
       */
      whatsNew: async () => {
        const s = store.get();
        if (!s.seenVersion && !usedBefore) {
          store.set({ seenVersion: appVersion });
          return null;
        }
        if (s.seenVersion && !isNewer(appVersion, s.seenVersion)) return null;
        let notes = s.updateNotes?.version === appVersion ? s.updateNotes.notes : null;
        if (!notes) {
          // Not kept from the download (an older launcher installed it): the shop's notes for this version – the
          // first look at the shop is waited for a moment, so the window does not open before they are here.
          const { release } = await feed.current().catch(() => feed.peek());
          notes = release?.version === appVersion ? release.notes : null;
        }
        return { version: appVersion, from: s.seenVersion || null, notes: notes || null };
      },
      /** The window „Co nowego” was closed: not shown again for this version. */
      seen: () => {
        store.set({ seenVersion: appVersion, updateNotes: null });
        return true;
      },
      start: () => selfUpdate.start(),
      stop: () => selfUpdate.stop(),
    },
    system: () => systemInfo(gpuInfo(), display()),
    community,
    /** { versions: every supported Minecraft version, oldest → newest; version: the mod's version; available }. */
    hammerClient: {
      info: () => {
        const { versions: list, version, available } = hammerClient();
        return { versions: [...list], version, available };
      },
      /** What every start does for the mod (see syncClient) – { active, reason? }. */
      sync: (id) => syncClient(need(id)),
    },
    gallery: {
      list: (instanceId) => listScreenshots(instances, instanceId ? [need(instanceId)] : instances.list()),
      remove: (instanceId, file) => removeScreenshot(need(instanceId), file),
      file: (instanceId, file) => screenshotPath(need(instanceId), file),
      /** Edytor zrzutów: the bytes of a screenshot, and the edited picture saved as a new PNG next to it. */
      read: (instanceId, file) => readScreenshot(need(instanceId), file),
      saveEdit: (instanceId, file, bytes) => saveEdited(need(instanceId), file, bytes),
      /** „Udostępnij link”: { available, hours, service, ask } – without `available` the button is not shown. */
      shareInfo: () => screenShare.info(),
      /** Uploads one screenshot of an instance to the configured host: { url, hours, expiresAt }. Needs the player's yes. */
      share: (instanceId, file, opts) => screenShare.share(screenshotPath(need(instanceId), file), { agreed: opts?.agreed === true, remember: opts?.remember === true }),
    },
    /** „Klipy z gry”: the videos in the folder; removing one puts it into the system's trash. */
    clips: {
      list: () => (clipsDir ? listClips(clipsDir()) : []),
      file: (file) => clipPath(clipsDir(), file),
      folder: () => clipsDir(),
      remove: async (file) => {
        await trash(clipPath(clipsDir(), file));
        clipEdit?.forget(file);
        return true;
      },
      /** „Montaż” – see clipedit.js. */
      edit: clipEdit,
      status: () => ({ available: Boolean(clipper), ...clipper?.status() }),
    },
    /** Test FPS (Optymalizacja): the card's data, the start, and which instances are being measured right now. */
    benchmark: { info: benchmarkInfo, start: startBenchmark, undoTuning, running: () => [...benchRuns.keys()] },
    /** „Podsumowanie gry”: the summary of the last session (null when there is none) and its dismissal. */
    play: {
      summary: () => lastSummary,
      dismiss: () => {
        lastSummary = null;
        return true;
      },
    },
    /** Aktualizacje modów: the background check, updating with a restore point, and the way back. */
    updates: {
      /** { checkedAt, total, instances: [{ id, name, count }] } – what the badges and the start screen show. */
      status: () => updateWatch.status(),
      /** What is known to have an update in one instance (from the last check): [{ type, file, title, current, latest }]. */
      list: (id) => updateWatch.items(need(id).id),
      /** Asks Modrinth now – every kind of content of the instance. */
      check: async (id) => {
        const instance = need(id);
        const items = await updates.check(instance);
        updateWatch.set(instance.id, items);
        return items;
      },
      /** „Aktualizuj wszystko” and single updates: { point, updated, failed } – see updates.js. */
      apply: (id, items) =>
        contentTask(id, 'aktualizacja podmienia pliki, których gra właśnie używa', async (instance) => {
          const res = await withSteps('updates', (onProgress) => updates.apply(instance, items, { onProgress, now: new Date(now()) }));
          const gone = new Set(res.updated.map((u) => `${u.type}/${u.file}`));
          updateWatch.set(instance.id, updateWatch.items(instance.id).filter((u) => !gone.has(`${u.type}/${u.file}`)));
          return res;
        }),
      /** „Cofnij ostatnią aktualizację”: { point, restored }. */
      undo: (id) => contentTask(id, 'cofnięcie aktualizacji podmienia pliki, których gra właśnie używa', async (instance) => updates.undo(instance)),
      /** The restore points of an instance, newest first (at most three). */
      points: (id) => updates.points(need(id)),
      /** A file was removed from the instance: it no longer counts as something to update. */
      forget: (id, type, file) => {
        const left = updateWatch.items(id).filter((u) => !(u.type === type && u.file === file));
        if (left.length !== updateWatch.items(id).length) updateWatch.set(id, left);
      },
      /** The background check: armed by main.js once the launcher is up; `run` is one round right now. */
      start: () => updateWatch.start(),
      stop: () => updateWatch.stop(),
      run: () => updateWatch.run(),
    },
    repairInstance,
    /** „Skaner modów”: scan(id) → what is known about every jar (modscan.js), before(id) → the dangerous ones, off / allow / replace(id, file). */
    modScan: {
      scan: (id) => modScanner.scan(need(id), { onProgress: (p) => emit('task:progress', { instanceId: id, scope: 'modscan', ...p }) }),
      last: (id) => modScanner.last(need(id)),
      before: (id) => modScanner.before(need(id)),
      allow: (id, file) => modScanner.allow(need(id), file),
      off: (id, file) => content.setEnabled(need(id), 'mod', file, false),
      replace: swapMod,
      look: () => modScanner.look(),
      soon: () => modScanner.soon(),
      start: () => modScanner.start(),
      stop: () => modScanner.stop(),
    },
    servers: {
      list: (id) => serverList.list(seedServers(need(id))),
      /** Whether this computer has an official Minecraft with a server list to bring over. */
      official: () => ({ available: Boolean(officialDir) && fs.existsSync(path.join(officialDir, serverList.FILE)) }),
      /** The button in the Serwery tab: adds the official Minecraft's servers that are not on the list yet. */
      importOfficial: (id) => {
        const instance = need(id);
        const result = officialDir ? serverList.importFrom(instance, officialDir) : { found: false, added: 0, skipped: 0 };
        if (!result.found) throw new Error('Nie znalazłem listy serwerów zwykłego Minecrafta na tym komputerze. Uruchom go raz i dodaj w nim serwer – wtedy lista się pojawi.');
        instances.patchInternal(instance.id, { serversImported: true });
        return { added: result.added, skipped: result.skipped, servers: serverList.list(instance) };
      },
      add: (id, data) => serverList.add(need(id), data ?? {}),
      update: (id, index, patch, expected) => serverList.update(need(id), index, patch ?? {}, expected),
      remove: (id, index, expected) => serverList.remove(need(id), index, expected),
      move: (id, from, to) => serverList.move(need(id), from, to),
    },
    worlds: {
      list: async (id) => worldList(id),
      dir: (id, folder) => worldSaves.worldDir(need(id), folder),
      rename: async (id, folder, name) => worldSaves.rename(idle(id, 'gra mogłaby nadpisać zmianę nazwy'), folder, name),
      remove: async (id, folder) => worldSaves.remove(idle(id, 'świat może być właśnie otwarty'), folder, { trash }),
      backup: async (id, folder) => {
        const instance = idle(id, 'kopia otwartego świata mogłaby być niekompletna');
        return worldTask(instance, `Kopia zapasowa: ${folder}`, (onProgress) => worldSaves.backup(instance, folder, { onProgress }));
      },
      listBackups: async (id) => worldSaves.listBackups(need(id)),
      restoreBackup: async (id, file) => {
        const instance = idle(id, 'gra pokazałaby na liście świat przywrócony tylko w połowie');
        return worldTask(instance, 'Przywracanie świata z kopii', (onProgress) => worldSaves.restoreBackup(instance, file, { onProgress }));
      },
      removeBackup: async (id, file) => worldSaves.removeBackup(need(id), file, { trash }),
      /** Kopia zapasowa światów: a backup put IN PLACE of the world (Hammer+; „Cofnij” always) – see restoreWorldInPlace. */
      restoreInPlace: async (id, folder, file) => restoreWorldInPlace(id, folder, file),
    },
    /** The player's "normal" Minecraft (the official launcher's folder): what it has, and bringing it over. */
    official: {
      /** { available, options } – what there is to bring over on this computer. (Worlds and the rest: „bring”.) */
      info: () => {
        const dir = officialDir && fs.existsSync(officialDir) ? officialDir : null;
        return { available: Boolean(dir), options: officialGame.hasOptions(dir) };
      },
      /** Replaces the instance's options.txt with the official Minecraft's: { backup, lines }. */
      importOptions: async (id) => {
        const res = officialGame.importOptions(idle(id, 'przy zamykaniu gra zapisałaby z powrotem swoje ustawienia'), officialDir);
        instances.patchInternal(id, { graphicsAuto: 'own' }); // the player's own settings: the launcher never swaps them for a preset
        return res;
      },
    },
    /** Udostępnianie: an instance as a recipe – a code or a .hammerpack file. Nothing is uploaded. */
    share: {
      /** What „Udostępnij” shows: { summary, excluded, code, codeLength, maxCode, fileName, hasOptions, optionsLeftOut }. */
      export: async (id, opts) => {
        const instance = need(id);
        const exp = await sharing.exportRecipe(instance, { options: Boolean(opts?.options) });
        return { summary: exp.summary, excluded: exp.excluded, code: exp.code, codeLength: exp.codeLength, maxCode: recipes.MAX_CODE, fileName: exp.fileName, hasOptions: fs.existsSync(path.join(instance.dir, 'options.txt')), optionsLeftOut: exp.optionsLeftOut };
      },
      /** Asks where to save and writes <nazwa>.hammerpack: { file } – null when the dialog was closed. */
      save: async (id, opts) => {
        const exp = await sharing.exportRecipe(need(id), { options: Boolean(opts?.options), identify: false });
        const picked = await saveFile?.({ title: 'Zapisz przepis instancji', defaultName: exp.fileName, filters: [{ name: 'Przepis instancji Hammer Launchera', extensions: [recipes.EXTENSION] }] });
        if (!picked) return null;
        const target = path.extname(picked).toLowerCase() === `.${recipes.EXTENSION}` ? picked : `${picked}.${recipes.EXTENSION}`;
        try {
          fs.writeFileSync(target, exp.json);
        } catch (err) {
          throw new Error(`Nie udało się zapisać pliku (${err.code ?? err.message}). Wybierz inny folder.`, { cause: err });
        }
        return { file: path.basename(target) };
      },
      /** A pasted code / a .hammerpack file → { token, summary, notes } for the preview. Throws what is wrong with it. */
      readCode: async (code) => previewRecipe(recipes.decode(code)),
      readFile: async (file) => previewRecipe(recipes.readFile(file)),
      /** Opens the file dialog for a .hammerpack; null when it was closed. */
      pick: async () => {
        const file = await pickFile?.({ title: 'Wybierz przepis instancji', filters: [{ name: 'Przepis instancji Hammer Launchera', extensions: [recipes.EXTENSION] }] });
        return file ? previewRecipe(recipes.readFile(file)) : null;
      },
      /** Builds the instance of a previewed recipe: { instance, installed, missing, notes }. */
      install: async (token) => {
        const recipe = pendingRecipes.get(token);
        if (!recipe) throw new Error('Ten przepis nie jest już wczytany – wklej kod albo wybierz plik jeszcze raz.');
        pendingRecipes.delete(token);
        const result = await withSteps('recipe', (onProgress) => sharing.install(recipe, { onProgress }));
        settings.set({ selectedInstance: result.instance.id });
        return result;
      },
    },
    /** Zaproszenia (hammer://join) and the same flow for a featured server. */
    invite: {
      /** A link, or { featured: "<id>" } → what the invitation window shows. Nothing is changed. */
      read: async (input) => {
        if (input && typeof input === 'object') {
          const server = typeof input.featured === 'string' ? await featured.find(input.featured) : null;
          if (!server) throw new invites.InviteError('Tego serwera nie ma już na liście polecanych – odśwież ją.');
          return describeInvite(invites.cleanInvite({ server: server.address, name: server.name, mc: server.mc, loader: server.loader, pack: server.pack, icon: server.icon }));
        }
        return describeInvite(invites.parseInvite(input));
      },
      accept: (token, choice) => acceptInvite(String(token), { instanceId: choice?.instanceId ? String(choice.instanceId) : null }),
      link: (id, address, opts) => inviteLink(id, String(address ?? ''), { pack: opts?.pack !== false }),
      /** Znajomi → „Dołącz do gry”: a friend's account id (+ an address the player typed) → what the window shows. */
      friend: (mc, opts) => describeFriend(String(mc ?? ''), { server: typeof opts?.server === 'string' ? opts.server.slice(0, 300) : '' }),
      /** The pick in „Dołącz do gry” → { instance, server, added, created }. */
      acceptFriend: (token, choice) => acceptFriend(String(token), { instanceId: choice?.instanceId ? String(choice.instanceId) : null, server: typeof choice?.server === 'string' ? choice.server.slice(0, 300) : '' }),
    },
    /** „Mój serwer” – see host.js; tunnel: the public address (playit.js). join(id) answers what „Wejdź na serwer” shows. */
    host: { ...host, join: joinHost, tunnel },
    owner: () => (selectedAccount() ? { name: selectedAccount().name } : null),
    /** „Graj ze znajomymi” (e4mc): current() → { domain, instanceId, mc, loader, since, name, link, web } | null – also sent as 'lan:state'. */
    lan: { current: () => lan.current(), status: (id) => lan.status(complete(need(String(id)))), prepare: (id) => lanPrepare(String(id)) },
    /** Polecane serwery: [{ id, name, address, description, tags, icon, mc, loader, pack }] – [] when there is nothing to show. */
    featured: { list: () => featured.list() },
    cleanup: {
      usage: () => diskCleanup.usage(paths, instances.list()),
      plan: () => diskCleanup.plan(paths, instances.list(), cleanupOptions()),
      apply: async (keys) => {
        // Nothing is deleted while a game runs or is being installed – it may be using exactly those files.
        if (games.running.size || busy.size) throw new Error('Najpierw zamknij grę – sprzątanie usuwa pliki, których gra może używać.');
        return diskCleanup.apply(paths, instances.list(), keys, cleanupOptions());
      },
    },
    shareLog: async (id) => shareLog(currentLog(need(id)), { fetchFn }),
    bundles: {
      list: () => bundles.list(),
      plan: (id, bundleId) => bundles.plan(need(id), bundleId),
      install: (id, bundleId) => bundles.install(need(id), bundleId, { onProgress: (p) => emit('task:progress', { instanceId: id, ...p }) }),
    },
    skins: {
      get: () => withSkins((auth) => skinStore.state(auth)),
      upload: ({ png, variant, name } = {}) => withSkins((auth) => skinStore.upload(auth, { png, variant, name })),
      use: (id, variant) => withSkins((auth) => skinStore.use(auth, id, variant)),
      reset: () => withSkins((auth) => skinStore.reset(auth)),
      cape: (capeId) => withSkins((auth) => skinStore.setCape(auth, capeId ?? null)),
      forget: (id) => skinStore.forget(id),
      inspect: (png, name) => skinStore.inspect(png, name),
      /** Zestawy (Hammer+). Removing one is always allowed. */
      // (whole: with everything that is worn now, not only the skin – „Zapisz zestaw” in the Szafa)
      saveOutfit: (data) => (plus.need('Zestawy skórek'), skinStore.saveOutfit({ ...data, look: data?.whole === true ? outfitLook() : null })),
      applyOutfit: (id) => (plus.need('Zestawy skórek'), withSkins((auth) => skinStore.applyOutfit(auth, id)).then((res) => wearOutfit(id, res))),
      removeOutfit: (id) => skinStore.removeOutfit(id),
    },
    /**
     * Przedmioty na kod („Mam kod” on the Skórka page – codeitems.js): { items, unlocked } of the selected account.
     * redeem answers { item, already, items, unlocked, gift? }; wear puts an item on: { kind: 'cape' | 'cosmetic' | 'skin' | 'emote' }.
     * A gift code (`gift`) is taken in whole here: its Hammer+ code is stored, the wallet and a running game follow.
     * redeem(code, { from: 'shop' }) – Sklep → „Hammer+ i młotki” → „Mam kod”: only a code for młotki or Hammer+.
     */
    codes: {
      state: () => codeItems.state(),
      refresh: async () => {
        const res = await codeItems.refresh();
        tellGifts().catch(() => null); // a present may have come with it
        return res;
      },
      /** „Prezent dla Ciebie!”: asks the website and answers what has not been shown yet; seen(id) – shown. */
      presents: () => checkGifts(),
      presentSeen: (id) => codeItems.presentSeen(id),
      /** Told with the note on the screen (main.js giftNotify): not a second time. */
      presentNoted: (id) => codeItems.presentNoted(id),
      redeem: async (code, opts) => {
        const res = await codeItems.redeem(code, { from: opts?.from === 'shop' ? 'shop' : null });
        return res.gift ? { ...res, gift: await giftTaken(res.gift) } : res;
      },
      wear: (id) => wearCodeItem(id),
    },
    /**
     * Sklep i młotki 🔨 (hammers.js): state() – the last answer of the website for the selected account (null before
     * the first one); refresh({ check }) asks again (check: look at Stripe for a pack just paid); buy(key) →
     * { bought, shop }; claim() → { claimed, shop } (the daily młotki of Hammer+); promo(code) → what a creator / promo
     * code does to the packs; checkout(pack | { pack | plan | offer }, code?, consent) opens the payment page (consent:
     * the ticked box „Chcę dostać zakup od razu…” – required);
     * subscription(id, 'cancel' | 'resume'); promo(code, { all: true }) – the code field of the pay window (plans,
     * offers and packs); code(text) – „Masz kod?” of 2.0.1 → { promo } | { redeemed };
     * support(code) → { support, shop } – „Wspieraj twórcę” (prices stay, the creator gets a part); stopSupport() → { shop }.
     */
    hammers: {
      state: () => hammers.state(),
      refresh: (opts) => hammers.refresh({ check: opts?.check === true }),
      buy: (key, price) => hammers.buy(key, price),
      giftOffer: (key) => hammers.giftOffer(key),
      gift: (body) => hammers.gift(body),
      wish: (key, on) => hammers.wish(key, on),
      wishesHidden: (hidden) => hammers.wishesHidden(hidden),
      wishesOf: (mc) => hammers.wishesOf(mc),
      claim: () => hammers.claim(),
      promo: (code, opts) => hammers.promo(code, { all: opts?.all === true }),
      checkout: (what, code, consent) => hammers.checkout(what, code, consent),
      subscription: (id, action) => hammers.subscription(id, action),
      code: (code) => hammers.code(code),
      support: (code) => hammers.support(code),
      stopSupport: () => hammers.stopSupport(),
    },
    /**
     * Sezon (season.js): state() – the website's last answer for the selected account (null before the first), refresh()
     * asks it, claim({ level, path } | { all: true }) → { got, failed, state }, buyPass(price) – the battle pass for młotki. Events: 'season:update' (a new state) and
     * 'season:level' (a level was reached while playing).
     */
    event: { state: () => eventNow.state(), refresh: () => eventNow.refresh(), watch: () => eventNow.watch() },
    season: {
      state: () => season.state(),
      refresh: () => season.refresh(),
      claim: (what) => season.claim(what),
      buyPass: (price) => season.buyPass(price),
    },
    /**
     * Przekuwanie (reforge.js): state() – prices and what is reforged ('<kind>/<id>' → Forge), refresh(), apply(key, { buy,
     * set }) → { forge, hammers, state }, share(design) → { code }, find(code) → { code, design }, worn() – the extras of what is worn now, by slot (the 3D figure). Event: 'reforge:update'.
     */
    reforge: {
      state: () => reforge.state(),
      refresh: () => reforge.refresh(),
      apply: (key, what) => reforge.apply(key, what),
      /** Another style of a thing, or the original (0): for nothing. */
      wear: (key, id) => reforge.wearStyle(key, id),
      share: (design) => reforge.share(design),
      find: (code) => reforge.find(code),
      worn: () => wornForge(),
    },
    afterSessions,
    quitWork,
    beforeQuit,
    plus: {
      /** { active, until, account, reason, text, … } – see plus.js. */
      status: () => plus.status(),
      activate: (code) => (plus.activate(code), reportPlus().catch(() => null), plusChanged()),
      /** A longer code of the account picked up from the shop – see refreshPlus. */
      renew: () => refreshPlus(),
      remove: () => {
        const before = plus.held();
        plus.remove();
        releasePlus(before);
        return plusChanged();
      },
      /** The 💎 Hammer+ role on Discord as the shop answered last: { role, name, at } – see reportPlus. check: ask again now. */
      role: (check = false) => (check ? reportPlus() : plusRole),
      /** Discord opened after the launcher (or another account there): the role follows – see watchPlusRole. */
      watchRole: () => watchPlusRole(),
      /**
       * An account signed in (accounts:login, before it is picked): its Hammer+ follows it again – also after its code
       * was removed here by hand – and the shop is asked about it at once (restorePlus, when it is picked or refreshed).
       */
      signedIn: (id) => {
        plus.signedIn(id);
        plusLooked.delete(cleanUuid(id));
      },
      /** Looks again (an account was added or removed) and tells the window when something changed. */
      refresh: () => {
        restorePlus().catch(() => null); // a new sign-in: the account's Hammer+ comes with it
        checkGifts().catch(() => null);
        return plusChanged();
      },
      /** Peleryny: { capes: [{ id, name, free }], selected, on, lastMojang, custom (data URL | null), plus }. */
      capes: () => capeState(),
      setCape: (id) => setHammerCape(id),
      setCapeOn: (on, lastMojang) => setCapeOn(on, lastMojang),
      pickCape: () => pickCustomCape(),
      removeCape: () => removeCustomCape(),
      saveDesign: (code) => saveCapeDesign(code),
      /** Dodatki na postać: { items: [{ id, slot, name }], wings, halo, hat, plus } – setCosmetic answers the same (+ shared, note). */
      cosmetics: () => cosmeticState(),
      setCosmetic: (slot, value) => setCosmetic(slot, value),
      wearMany: (looks) => wearMany(looks),
    },
    /** „Efekty” (Skórka): { effects, pictures, picked, plus } – set answers the same. */
    effects: {
      state: () => effectState(),
      set: (id, patch) => setEffect(id, patch),
    },
    theme: {
      /** The player's own background picture as a file:// address – null without one (or without Hammer+). */
      background: () => ({ url: plus.status().active ? backgrounds.url(settings.get().background) : null }),
      /** Opens the file dialog and copies the picked picture into the launcher folder. null = cancelled. */
      pickBackground: async () => {
        plus.need('Własne tło launchera');
        const file = await pickFile?.({ title: 'Wybierz obraz na tło launchera', filters: [{ name: 'Obrazy (PNG, JPG, WebP)', extensions: EXTENSIONS }] });
        if (!file) return null;
        const name = backgrounds.store(file);
        return { settings: settings.set({ background: name }), url: backgrounds.url(name) };
      },
      clearBackground: () => {
        const saved = settings.set({ background: '' });
        backgrounds.clear();
        return { settings: saved, url: null };
      },
      /** Tło menu w grze: the stored picture as a file:// address – null without one (or without Hammer+). */
      menuBackground: () => ({ url: plus.status().active ? menuBackground.url() : null }),
      /** Opens the file dialog and stores the picked picture as a PNG of at most 1920×1080. null = cancelled. */
      pickMenuBackground: async () => {
        plus.need('Własne tło menu w grze');
        const file = await pickFile?.({ title: 'Wybierz obraz na tło menu w grze', filters: [{ name: 'Obrazy (PNG, JPG)', extensions: ['png', 'jpg', 'jpeg'] }] });
        if (!file) return null;
        await menuBackground.store(file);
        return { url: menuBackground.url() };
      },
      /** Removing is always allowed; the copies in the instances go at their next start. */
      clearMenuBackground: () => {
        menuBackground.clear();
        return { url: null };
      },
    },
    cloud: {
      /** { active, auto, last: { at, direction, updatedAt } | null, note } for the Chmura card. */
      status: () => {
        const st = plus.status();
        return { active: st.active, auto: st.active && Boolean(settings.get().cloudAuto), last: st.active ? cloud.last(cleanUuid(st.account.id)) : null, note: cloudNote };
      },
      /** "Wyślij do chmury" – { ok, at } | { conflict, updatedAt, at, cloud, local } | { offline, note }. */
      push: (opts) => cloudCall((code, mc) => cloud.push(code, mc, { force: Boolean(opts?.force), baseUpdatedAt: stamp(opts?.baseUpdatedAt) })),
      /** "Pobierz z chmury" – { ok, at, look, changed, skipped, missing } | { empty } | { offline, note }. */
      pull: () => cloudCall((code, mc) => cloud.pull(code, mc)),
      /** Automatic sync when the launcher starts; { skipped } unless it is switched on. */
      startup: async () => (settings.get().cloudAuto && plus.status().active ? cloudCall((code, mc) => cloud.startup(code, mc)) : { skipped: true }),
    },
  };
}

module.exports = { createServices };
