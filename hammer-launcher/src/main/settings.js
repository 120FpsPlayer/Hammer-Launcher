'use strict';

/** Launcher settings (settings.json). Every setting has a default, so new versions add settings safely. */

const { lookJson, writeJson } = require('./store');
const { PRESETS } = require('./jvm');
const { freeCapes } = require('./capes');
const capeDesign = require('../renderer/js/capedesign2').any;
/** Capes everybody may wear – picking one of them needs no Hammer+ (capes.json → free). */
const FREE_CAPES = freeCapes();
const { idsOf } = require('./cosmetics');
const { cleanEffects } = require('./gameeffects');
const { cleanAt: cleanLookAt } = require('./gamelook');
const { cleanMenus } = require('./gamemenus');
const { cleanWindow } = require('./gamewindow');
const { DEFAULTS: CLIP_DEFAULTS, cleanClips } = require('./clips');
/** Dodatki na postać: the wings, hats and pets that exist (cosmetics.json). */
const WINGS = idsOf('wings');
const HATS = idsOf('hat');
const PETS = idsOf('pet');
const TRAILS = idsOf('trail');
const HALOS = idsOf('halo');
const ITEM_SKINS = {
  cosmeticSword: idsOf('sword'), cosmeticPickaxe: idsOf('pickaxe'), cosmeticBow: idsOf('bow'), cosmeticShield: idsOf('shield'), cosmeticAxe: idsOf('axe'), cosmeticTrident: idsOf('trident'), cosmeticRod: idsOf('rod'),
  cosmeticTitle: idsOf('title'), cosmeticEntrance: idsOf('entrance'), // the title over the nickname, the entrance to a server (Hammer Client 3.0.3)
  cosmeticWalk: idsOf('walk'), cosmeticPose: idsOf('pose'), // how the player walks and how they stand (launcher 2.1.1)
  // the wardrobe (cosmetics.js WARDROBE_SLOTS): kept and checked the same way – an id of its slot, or ''
  cosmeticShirt: idsOf('shirt'), cosmeticPants: idsOf('pants'), cosmeticShoes: idsOf('shoes'), cosmeticHands: idsOf('hands'), cosmeticNeck: idsOf('neck'), cosmeticFace: idsOf('face'), cosmeticBack: idsOf('back'), cosmeticAura: idsOf('aura'),
  cosmeticElytra: idsOf('elytra'), cosmeticBoat: idsOf('boat'), cosmeticHorse: idsOf('horse'), // „W drodze” (cosmetics.js TRAVEL_SLOTS)
};

const DEFAULT_SETTINGS = Object.freeze({
  memoryMb: null, // null = picked automatically from the computer's RAM and the number of mods
  jvmPreset: 'recommended', // recommended (the launcher picks) | g1 | zgc | vanilla | custom
  customJvmArgs: '',
  javaPath: '', // empty = Java downloaded from Mojang for each game version
  afterLaunch: 'hide', // hide | minimize | keep – what the launcher window does while the game runs
  processPriority: 'above_normal', // normal | above_normal | high
  resolution: { width: 1280, height: 720, fullscreen: false },
  showSnapshots: false,
  discordRpc: true,
  musicInGame: true, // „Muzyka w grze”: the song that plays on the computer for Hammer Client's „Co teraz gra” (nowplaying.js)
  clips: CLIP_DEFAULTS, // „Klipy z gry”: { on, seconds, quality, sound } – off until the player switches it on (clips.js)
  specialServers: true, // „Serwer specjalny na liście”: a partner's special server is added once to the game's server list (specialservers.js)
  medalTipShown: false, // Medal's own Discord status: where to turn it off was said once (medal.js)
  liveTold: false, // the player goes live, so the game has a full screen without a frame: said once (onair.js)
  fpsGuard: true, // „Strażnik FPS”: Hammer Client keeps the game from falling below 60 FPS (Hammer Client 4.0.1, module `fpsguard`; the game's own switch wins)
  gpuPreference: true, // Windows: ask for the faster graphics card for Java (laptops with two GPUs)
  concurrentDownloads: 16,
  selectedInstance: null,
  selectedAccount: null,
  closeOnExit: false,
  accent: 'orange', // the launcher's colour: orange | gold | red | blue | green | purple – or custom (Hammer+)
  playSummary: true, // the „Podsumowanie gry” card on the start screen after a game session
  modUpdateCheck: true, // look for mod updates in the background (when the launcher starts and every six hours)
  screenshotShareAsk: true, // ask before a screenshot is uploaded for a link („Nie pytaj ponownie” switches it off)
  language: 'auto', // the launcher's language: auto (the system's: Polish for pl, English otherwise) | pl | en – see i18n.js
  autoUpdate: true, // „Aktualizuj automatycznie”: fetch a new launcher version in the background (off = only tell that there is one)
  startWithSystem: true, // Windows: the launcher starts with the system, in the tray – updates arrive before it is even opened
  closeToTray: true, // Windows: the window's close button leaves the launcher in the tray (it updates itself there)
  seenVersion: '', // the launcher version whose „Co nowego” the player has seen ('' = not known yet)
  updateNotes: null, // { version, notes }: „Co nowego” of the update that was downloaded – shown after it is installed
  updateTried: null, // { version, from }: the update the launcher last started installing, and the version it ran then (selfupdate.js)
  updateNotified: '', // „ready:1.0.4” / „new:1.0.4”: the update the Windows notification has already told about (updatenotice.js)
  closedAlert: '', // the id of the shop's message the player closed – it stays closed until the shop sends another one
  eventClosed: '', // the event of „Wydarzenia” whose plate on Graj was closed
  homeFolded: false, // Graj: the card on the right („Nowości”, „Serwery”, „Więcej”) is folded to its head
  instancesView: 'isles', // Instancje: 'isles' – the floating islands, 'grid' – all of them as cards
  closedContest: '', // the id of the screenshot contest whose home-screen banner the player closed
  season: null, // the seasonal look the shop named last ('christmas' | null) – the festive look is there from the first frame
  seasonTheme: true, // „Motyw świąteczny”: the player's own switch – off = the normal look also while the season is on
  newsSeenAt: 0, // the time (`at`) of the newest news item the home screen has shown – newer ones get the „nowe” dot
  tutorialDone: false, // Samouczek (views/tour.js) was finished or skipped – false also for installs from before it existed
  tutorialAgain: false, // the tour shows once more after the update that made it longer (migrate → version 3): its first card says it is new
  // Znajomi (social.js): off until the player opens the tab – only then does the launcher say „I am here” every minute
  friendsOn: false,
  friendsVisible: true, // off = invisible: friends see the player offline (the team's panel still does – herenow.js)
  friendsShareServer: true, // friends see the server the player is on (off = only „w grze”)
  reportDiscord: '', // „Zgłoś błąd”: the Discord name the player gave last time
  // Hammer+ (the values below only work while Hammer+ is active – see PLUS_ONLY)
  accentColor: '', // "#rrggbb" for accent: 'custom'
  background: '', // the player's own background picture: a file name in <launcher folder>/theme/
  heroStyle: 'classic', // classic | aurora | forge | stars – the animated background
  autoBackup: true, // back up the worlds played after each game session – on by default since 2.10 (see migrate)
  autoBackupKeep: 5, // automatic backups kept per world (1–20)
  hammerCape: '', // the cape Hammer Client draws: an id from capes.json, 'custom' (the player's own picture), 'design' (capeDesign) – both with Hammer+ or bought – or 'item/<key>' (a cape on a code – codeitems.js)
  capeDesign: '', // Kreator peleryny (Hammer+ or bought): the player's design, a code (js/capedesign2.js; from before the layers one like "stripes-1b2a4a-ffbd78-hammer-ffd166-gold"), '' = none yet
  capeOn: true, // the cape switch: off = no cape at all (neither Hammer nor Mojang)
  lastMojangCape: '', // the Mojang cape that was on when the switch went off – it comes back when it goes on
  cosmeticWings: '', // Dodatki na postać (Hammer Client): wings from cosmetics.json ('' = none)
  cosmeticHalo: false, // … the halo (on / off)
  cosmeticHaloStyle: '', // … which halo – an id from cosmetics.json ('' = the golden one, 'halo')
  cosmeticHat: '', // … a hat ('' = none)
  cosmeticPet: '', // … a pet that follows the player – the fox walks, the others fly ('' = none)
  cosmeticTrail: '', // … a trail of particles behind the walking player (Hammer Client 2.7, '' = none)
  cosmeticSword: '', // Skórki przedmiotów (Hammer Client 2.9): the look of the sword in the hand – an id from itemskins.json ('' = the game's own)
  cosmeticPickaxe: '', // … of the pickaxe
  cosmeticBow: '', // … of the bow
  cosmeticShield: '', // … of the shield, the axe and the trident (Hammer Client 3.0.3)
  cosmeticAxe: '',
  cosmeticTrident: '',
  cosmeticRod: '', // … of the fishing rod (Hammer Client 3.0.6)
  cosmeticTitle: '', // Tytuł nad nickiem (Hammer Client 3.0.3): an id from styles.json ('' = none)
  cosmeticEntrance: '', // Wejście z efektem: what shows where the player joins a server ('' = nothing)
  cosmeticWalk: '', // Chód (launcher 2.1.1): how the player walks – an id from styles.json ('' = as the game does it)
  cosmeticPose: '', // Poza: how the player stands when nothing happens
  // ── the wardrobe (22 December; Hammer Client 3.0.3 draws it): an id from cosmetics.json, '' = none ──
  cosmeticShirt: '', // a shirt, hoodie or jacket over the skin (body + arms)
  cosmeticPants: '', // trousers (legs)
  cosmeticShoes: '', // shoes
  cosmeticHands: '', // gloves, bracelets, a watch
  cosmeticNeck: '', // a scarf, a chain, a tie
  cosmeticFace: '', // glasses, a mask…
  cosmeticBack: '', // a backpack, a sword on the back…
  cosmeticAura: '', // an effect round the player
  cosmeticElytra: '', // „W drodze” (2.1.2, Hammer Client 3.0.6): the look of the elytra …
  cosmeticBoat: '', // … what stands round the boat one steers
  cosmeticHorse: '', // … and on the horse one rides
  // ── end of the wardrobe ──
  gameLookAt: {}, // { sword: ms, … } – up to which pick of an item skin made in the game (Kuźnia stylów) the launcher knows (gamelook.js)
  borderless: null, // „Pełny ekran bez ramki”: { at, on, never } – the same choice as in the game's panel; null = only while the player goes live (gamewindow.js)
  gameMenus: null, // „Menu w grze”: { at, style: 'hammer' | 'classic' | 'own' } – the look of the game's menus, the same in its panel (gamemenus.js); null = never picked
  gameEffects: {}, // Efekty (Hammer Client 3.0.3): { killfx: { at, on, set }, … } – what one sees on one's own screen, the same in the game's panel (gameeffects.js)
  cloudAuto: false, // cloud copy: fetch at start, send after each game session
  // Motywy launchera: the colours of the whole window and a moving background behind it (src/renderer/js/themes.js)
  theme: 'default', // default (the look above: accent + heroStyle) | nether | end | ocean | cherry | deepdark – Hammer+
  glassBlur: true, // „Rozmycie szkła”: the panes of glass blur what is behind them (off = the same colours, more solid – for a weak computer)
  themeMotion: true, // „Ruchome tło”: the scene follows the mouse, its embers rise, a theme's particles move (off = a still picture) – free
  // „Tryb laptopa” (laptop.js): a game started on battery gets lighter graphics for that session; mains power puts the player's back
  laptopMode: true,
  laptopLevel: 'light', // how strong on battery: 'light' (60 FPS) | 'saver' (40) | 'max' (30) – laptop.js PROFILES
  smallVram: false, // the graphics card once ran out of its own memory under Vulkan: games from 26.2 on draw with OpenGL (drawapi.js)
  // Windows: the „Wysoka wydajność” power plan while a game runs on mains power, the player's plan back afterwards (powerplan.js)
  powerPlan: false,
  laptopCleaned: false, // battery values Hammer Launcher 1.0.5 left behind were looked for and taken off once (laptop.js planRepair)
  // „Znajomy wszedł do gry” (friendnotice.js): a note in the corner of the screen when a friend starts playing
  friendNotify: true,
  wishNotify: true, // „Taniej z Twojej listy życzeń” (wishwatch.js): a note when something on it costs less
  giftNotify: true, // „Masz prezent!” (giftnotice.js): a note when the team gives this account something
  // Czat (chat.js): messages between friends and in groups – with Znajomi switched on. (The chat itself is on or off for the
  // account, kept by the website: the same in the game and on another computer.)
  chatNotify: true, // a note about a new message
  chatPreview: true, // …with what it says (off: only who wrote)
  // Muzyka w launcherze (js/sound.js): our own calm music and soft clicks – the top bar's button mutes everything
  soundMuted: false,
  musicOn: true,
  musicVolume: 25, // 0–100, low by default
  uiSounds: true,
  // Jump List („Dołącz: …”, shortcuts.js): the servers the player last joined from the launcher, newest first
  recentServers: [],
});

const AFTER = ['hide', 'minimize', 'keep'];
const PRIORITY = ['normal', 'above_normal', 'high'];
const ACCENTS = ['orange', 'gold', 'red', 'blue', 'green', 'purple'];
const HERO_STYLES = ['classic', 'aurora', 'forge', 'stars'];
const LANGUAGES = ['auto', 'pl', 'en'];
const THEMES = ['default', 'nether', 'end', 'ocean', 'cherry', 'deepdark']; // the ids of src/renderer/js/themes.js (a test keeps them equal)

/**
 * Settings only Hammer+ may switch on: key → [is this the free value?, what the feature is called in a message].
 * Switching one off is always allowed, so nobody is stuck with a setting after Hammer+ ends.
 */
const PLUS_ONLY = {
  accent: [(v) => v !== 'custom', 'Własny kolor launchera'],
  background: [(v) => !v, 'Własne tło launchera'],
  heroStyle: [(v) => v === 'classic', 'Animowane tło'],
  autoBackup: [(v) => !v, 'Automatyczne kopie światów'],
  hammerCape: [(v) => !v || FREE_CAPES.has(v), 'Peleryny Hammer+'],
  cosmeticWings: [(v) => !v, 'Dodatki na postać'],
  cosmeticHalo: [(v) => !v, 'Dodatki na postać'],
  cosmeticHat: [(v) => !v, 'Dodatki na postać'],
  cosmeticPet: [(v) => !v, 'Dodatki na postać'],
  cosmeticTrail: [(v) => !v, 'Dodatki na postać'],
  cosmeticSword: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticPickaxe: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticBow: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticShield: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticAxe: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticTrident: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticRod: [(v) => !v, 'Skórki przedmiotów'],
  cosmeticTitle: [(v) => !v, 'Tytuły nad nickiem'],
  cosmeticEntrance: [(v) => !v, 'Wejścia z efektem'],
  cosmeticWalk: [(v) => !v, 'Chód i pozy'],
  cosmeticPose: [(v) => !v, 'Chód i pozy'],
  cosmeticShirt: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticPants: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticShoes: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticHands: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticNeck: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticFace: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticBack: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticAura: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticElytra: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticBoat: [(v) => !v, 'Ubrania i dodatki'],
  cosmeticHorse: [(v) => !v, 'Ubrania i dodatki'],
  cloudAuto: [(v) => !v, 'Automatyczna synchronizacja z chmurą'],
  theme: [(v) => v === 'default', 'Motywy launchera'],
};

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

/** Keeps only known keys with valid values. */
function sanitize(patch, base = DEFAULT_SETTINGS) {
  const out = { ...base };
  if ('memoryMb' in patch) out.memoryMb = patch.memoryMb == null ? null : clampInt(patch.memoryMb, 1024, 65536, base.memoryMb);
  if (PRESETS.includes(patch.jvmPreset)) out.jvmPreset = patch.jvmPreset;
  if (typeof patch.customJvmArgs === 'string') out.customJvmArgs = patch.customJvmArgs.slice(0, 2000);
  if (typeof patch.javaPath === 'string') out.javaPath = patch.javaPath.trim();
  if (AFTER.includes(patch.afterLaunch)) out.afterLaunch = patch.afterLaunch;
  if (PRIORITY.includes(patch.processPriority)) out.processPriority = patch.processPriority;
  if (patch.resolution && typeof patch.resolution === 'object') {
    out.resolution = {
      width: clampInt(patch.resolution.width, 640, 7680, base.resolution.width),
      height: clampInt(patch.resolution.height, 480, 4320, base.resolution.height),
      fullscreen: Boolean(patch.resolution.fullscreen),
    };
  }
  if (ACCENTS.includes(patch.accent) || patch.accent === 'custom') out.accent = patch.accent;
  if (LANGUAGES.includes(patch.language)) out.language = patch.language;
  if (typeof patch.accentColor === 'string' && /^(#[0-9a-f]{6})?$/i.test(patch.accentColor)) out.accentColor = patch.accentColor.toLowerCase();
  if (typeof patch.background === 'string' && /^(background-[0-9a-f]{8}\.(png|jpg|webp))?$/.test(patch.background)) out.background = patch.background;
  if (HERO_STYLES.includes(patch.heroStyle)) out.heroStyle = patch.heroStyle;
  if ('autoBackupKeep' in patch) out.autoBackupKeep = clampInt(patch.autoBackupKeep, 1, 20, base.autoBackupKeep);
  if (typeof patch.hammerCape === 'string' && (/^[a-z0-9_-]{0,32}$/.test(patch.hammerCape) || /^item\/[0-9a-f]{16}$/.test(patch.hammerCape))) out.hammerCape = patch.hammerCape;
  if (typeof patch.capeDesign === 'string' && (!patch.capeDesign || capeDesign.valid(patch.capeDesign))) out.capeDesign = patch.capeDesign;
  if (typeof patch.lastMojangCape === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(patch.lastMojangCape)) out.lastMojangCape = patch.lastMojangCape;
  // Dodatki na postać: only the ids that exist
  if (typeof patch.cosmeticWings === 'string' && (!patch.cosmeticWings || WINGS.has(patch.cosmeticWings))) out.cosmeticWings = patch.cosmeticWings;
  if (typeof patch.cosmeticHat === 'string' && (!patch.cosmeticHat || HATS.has(patch.cosmeticHat))) out.cosmeticHat = patch.cosmeticHat;
  if (typeof patch.cosmeticPet === 'string' && (!patch.cosmeticPet || PETS.has(patch.cosmeticPet))) out.cosmeticPet = patch.cosmeticPet;
  if (typeof patch.cosmeticTrail === 'string' && (!patch.cosmeticTrail || TRAILS.has(patch.cosmeticTrail))) out.cosmeticTrail = patch.cosmeticTrail;
  for (const [key, ids] of Object.entries(ITEM_SKINS)) if (typeof patch[key] === 'string' && (!patch[key] || ids.has(patch[key]))) out[key] = patch[key];
  if (patch.gameEffects && typeof patch.gameEffects === 'object') out.gameEffects = cleanEffects(patch.gameEffects);
  if (patch.clips && typeof patch.clips === 'object') out.clips = cleanClips({ ...out.clips, ...patch.clips });
  if ('gameMenus' in patch) out.gameMenus = cleanMenus(patch.gameMenus);
  if ('borderless' in patch) out.borderless = cleanWindow(patch.borderless);
  if (patch.gameLookAt && typeof patch.gameLookAt === 'object') out.gameLookAt = cleanLookAt(patch.gameLookAt);
  if ('cosmeticHalo' in patch) out.cosmeticHalo = Boolean(patch.cosmeticHalo);
  if (typeof patch.cosmeticHaloStyle === 'string' && (!patch.cosmeticHaloStyle || HALOS.has(patch.cosmeticHaloStyle))) out.cosmeticHaloStyle = patch.cosmeticHaloStyle;
  for (const key of ['showSnapshots', 'discordRpc', 'musicInGame', 'specialServers', 'medalTipShown', 'liveTold', 'gpuPreference', 'closeOnExit', 'autoBackup', 'cloudAuto', 'playSummary', 'modUpdateCheck', 'screenshotShareAsk', 'autoUpdate', 'startWithSystem', 'closeToTray', 'capeOn']) if (key in patch) out[key] = Boolean(patch[key]);
  if (typeof patch.seenVersion === 'string' && /^(\d{1,9}\.\d{1,9}\.\d{1,9}(-[0-9A-Za-z.-]{1,40})?)?$/.test(patch.seenVersion)) out.seenVersion = patch.seenVersion;
  if ('updateNotes' in patch) {
    const n = patch.updateNotes;
    out.updateNotes = n && typeof n === 'object' && typeof n.version === 'string' && /^\d{1,9}\.\d{1,9}\.\d{1,9}(-[0-9A-Za-z.-]{1,40})?$/.test(n.version) ? { version: n.version, notes: typeof n.notes === 'string' ? n.notes.slice(0, 4000) : null } : null;
  }
  if ('updateTried' in patch) {
    const t = patch.updateTried;
    const v = (x) => typeof x === 'string' && /^\d{1,9}\.\d{1,9}\.\d{1,9}(-[0-9A-Za-z.-]{1,40})?$/.test(x);
    out.updateTried = t && typeof t === 'object' && v(t.version) && v(t.from) ? { version: t.version, from: t.from } : null;
  }
  if (typeof patch.updateNotified === 'string' && /^((ready|new):\d{1,9}\.\d{1,9}\.\d{1,9}(-[0-9A-Za-z.-]{1,40})?)?$/.test(patch.updateNotified)) out.updateNotified = patch.updateNotified;
  if (typeof patch.closedAlert === 'string' && /^[A-Za-z0-9_.:-]{0,64}$/.test(patch.closedAlert)) out.closedAlert = patch.closedAlert;
  if (['isles', 'grid'].includes(patch.instancesView)) out.instancesView = patch.instancesView;
  if ('eventClosed' in patch) out.eventClosed = /^[0-9a-f]{0,32}$/.test(patch.eventClosed ?? '') ? patch.eventClosed : '';
  if ('homeFolded' in patch) out.homeFolded = Boolean(patch.homeFolded);
  if (typeof patch.closedContest === 'string' && /^[A-Za-z0-9_.:-]{0,64}$/.test(patch.closedContest)) out.closedContest = patch.closedContest;
  if ('season' in patch) out.season = patch.season === 'christmas' ? 'christmas' : null;
  if ('seasonTheme' in patch) out.seasonTheme = Boolean(patch.seasonTheme);
  if ('newsSeenAt' in patch) out.newsSeenAt = clampInt(patch.newsSeenAt, 0, 1e14, base.newsSeenAt);
  if ('tutorialDone' in patch) out.tutorialDone = Boolean(patch.tutorialDone);
  if ('tutorialAgain' in patch) out.tutorialAgain = Boolean(patch.tutorialAgain);
  for (const key of ['friendsOn', 'friendsVisible', 'friendsShareServer']) if (key in patch) out[key] = Boolean(patch[key]);
  if (typeof patch.reportDiscord === 'string') out.reportDiscord = patch.reportDiscord.replace(/[^\w.@-]/g, '').slice(0, 40);
  if ('concurrentDownloads' in patch) out.concurrentDownloads = clampInt(patch.concurrentDownloads, 1, 64, base.concurrentDownloads);
  for (const key of ['selectedInstance', 'selectedAccount']) if (key in patch) out[key] = patch[key] ? String(patch[key]) : null;
  // Motywy launchera
  if (THEMES.includes(patch.theme)) out.theme = patch.theme;
  if ('glassBlur' in patch) out.glassBlur = Boolean(patch.glassBlur);
  if ('themeMotion' in patch) out.themeMotion = Boolean(patch.themeMotion);
  // Tryb laptopa, Znajomy wszedł do gry, Muzyka w launcherze
  for (const key of ['laptopMode', 'laptopCleaned', 'fpsGuard', 'smallVram', 'powerPlan', 'friendNotify', 'giftNotify', 'wishNotify', 'chatNotify', 'chatPreview', 'soundMuted', 'musicOn', 'uiSounds']) if (key in patch) out[key] = Boolean(patch[key]);
  if (['light', 'saver', 'max'].includes(patch.laptopLevel)) out.laptopLevel = patch.laptopLevel;
  if ('musicVolume' in patch) out.musicVolume = clampInt(patch.musicVolume, 0, 100, base.musicVolume);
  if ('recentServers' in patch) out.recentServers = cleanRecentServers(patch.recentServers);
  return out;
}

const RECENT_SERVERS = 5;
/**
 * The servers the player last joined from the launcher (the Jump List's „Dołącz”): [{ instance, address, at }], newest
 * first, at most five, one per address – an instance id and a plain host[:port], nothing else.
 */
function cleanRecentServers(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const instance = String(item.instance ?? '');
    const address = String(item.address ?? '').trim().toLowerCase();
    // (the same shape as servers.cleanAddress gives: a host of letters, digits, dots, dashes, and an optional port)
    if (!/^[a-z0-9-]{1,48}$/.test(instance) || address.length > 260 || !/^[\p{L}\p{N}_]([\p{L}\p{N}._-]*[\p{L}\p{N}_])?(:\d{1,5})?$/u.test(address)) continue;
    if (out.some((o) => o.address === address)) continue;
    const at = Number(item.at);
    out.push({ instance, address, at: Number.isFinite(at) && at > 0 ? Math.round(at) : 0 });
    if (out.length >= RECENT_SERVERS) break;
  }
  return out;
}

/**
 * The Hammer+ features a change would switch on: the names of the settings that go from `before` to a paid value.
 * held(key, value, next): the account holds that value through a code (Przedmioty na kod) – then it is not paid for here.
 */
function plusOnly(before, next, held = () => false) {
  return Object.entries(PLUS_ONLY)
    .filter(([key, [free]]) => next[key] !== before[key] && !free(next[key]) && !held(key, next[key], next))
    .map(([, [, label]]) => label);
}

/* ── Kopia zapasowa światów: one-time change of a stored default ── */
/**
 * The version of the settings file. Files without it (before 2.10) hold `autoBackup: false` only because that
 * was the default then – automatic world backups are on by default for Hammer+ now, so such a file gets them
 * switched on once. A player who switches them off after that keeps them off: the file says version 2 by then.
 */
const SETTINGS_VERSION = 4;
/**
 * Settings written by an older launcher. 1 → 2: automatic world backups on. 2 → 3 (the longer Samouczek with the
 * „Więcej FPS” chapter – the owner, 17 December: „żeby każdy, kto już zainstalował, miał od nowa tutorial”): the tour
 * shows once more for everybody; tutorialAgain marks a player who had seen the old one. 3 → 4 (the launcher rebuilt over
 * 3D scenes, with eight places in place of the long menu): the same once more, so nobody has to look for their things.
 */
function migrate(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const from = Number(raw.settingsVersion) || 1;
  let out = raw;
  if (from < 2) out = { ...out, autoBackup: true };
  if (from < 4) out = { ...out, tutorialDone: false, tutorialAgain: raw.tutorialDone === true };
  return out;
}

function createSettings(file) {
  const taken = (data) => ({ ...sanitize(migrate(data)), settingsVersion: SETTINGS_VERSION });
  const first = lookJson(file, {});
  let current = taken(first.data);
  // The file is there and another program holds it: these are the standard settings, not the player's. Nothing is written
  // over them – they are read as soon as the file is let go, and what was changed meanwhile goes on top.
  let waiting = first.held ? {} : null;
  const again = () => {
    if (!waiting) return;
    const { data, held } = lookJson(file, {}, 1);
    if (held) return;
    current = { ...sanitize(waiting, taken(data)), settingsVersion: SETTINGS_VERSION };
    const changed = Object.keys(waiting).length > 0;
    waiting = null;
    try {
      if (changed) writeJson(file, current);
    } catch {
      // (held again the next moment – the next change writes everything)
    }
  };
  return {
    get: () => (again(), structuredClone(current)),
    set(patch) {
      again();
      current = { ...sanitize(patch ?? {}, current), settingsVersion: SETTINGS_VERSION };
      if (waiting) waiting = { ...waiting, ...patch };
      else writeJson(file, current);
      return structuredClone(current);
    },
  };
}

module.exports = { createSettings, sanitize, plusOnly, migrate, cleanRecentServers, RECENT_SERVERS, DEFAULT_SETTINGS, ACCENTS, HERO_STYLES, LANGUAGES, THEMES, PLUS_ONLY, SETTINGS_VERSION };
