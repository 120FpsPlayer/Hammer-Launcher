'use strict';

/**
 * Renders the launcher interface in Chromium with a fake window.hs (no Electron, no network) and saves a
 * screenshot of every screen. Usage: node scripts/preview.js [outDir] [scale] [--lang=en] [--collect] [--compare=<dir>]
 * Needs Playwright with Chromium (npx playwright install chromium) – used for development only.
 *
 * --only=tools: just „Montaż klipów”, „Skaner modów” and „Test internetu” (scripts/preview-tools.js).
 * Without switches the run is Polish. --lang=en (or HAMMER_LANG=en) runs the same steps in English and fails
 * when Polish is left on a screen; --collect lists every text of the interface – see scripts/preview-i18n.js.
 */

const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createPreviewLanguage } = require('./preview-i18n');

const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const SWITCH = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')).map(([k, v]) => [k, v ?? true]));
const OUT = path.resolve(ARGS[0] ?? 'preview');
const SCALE = Number(ARGS[1] ?? 1);
const LANG = (SWITCH.lang ?? process.env.HAMMER_LANG) === 'en' ? 'en' : 'pl';
const PAGE = `file://${path.join(__dirname, '..', 'src', 'renderer', 'index.html')}`;

// The capes the launcher really has: the mock lists them, the checks below count them.
const CAPE_LIST = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'capes', 'capes.json'), 'utf8'));
const PAID_CAPES = CAPE_LIST.filter((c) => !c.free && !c.season).length;
// … and how much of everything else the Sklep sells: [kind of the shelf → things], from the same lists the launcher reads.
const listOf = (...p) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', ...p), 'utf8'));
const COSMETIC_LIST = listOf('cosmetics', 'cosmetics.json').filter((c) => !c.season);
const ITEM_LIST = listOf('itemskins', 'itemskins.json').items.filter((c) => !c.season);
const SPRAY_LIST = listOf('styles', 'styles.json').sprays.filter((c) => !c.season);
const PAID_EMOTES = require('../src/main/plusset').EMOTES.length;
const FREE_EMOTES = 5; // Tak, Nie, Nie wiem, „Piątka” and „Ręce na środek”
const sold = (...slots) => COSMETIC_LIST.filter((c) => slots.includes(c.slot)).length;

/* Runs inside the page before the app scripts: a believable fake launcher. */
function mock() {
  const GB = 1024 ** 3;
  const listeners = new Map();
  const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  window.__emit = (channel, payload) => (listeners.get(channel) ?? []).forEach((fn) => fn(payload));

  // Square "logo" icons as data URLs (Modrinth icons are not reachable offline).
  const logo = (text, c1, c2) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="96" height="96" rx="20" fill="url(#g)"/><text x="48" y="62" font-family="Arial" font-weight="900" font-size="40" fill="#fff" text-anchor="middle">${text}</text></svg>`)}`;

  // A server icon the way a ping answers it: a PNG data URL.
  function pngLogo(text, c1, c2) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const fill = g.createLinearGradient(0, 0, 64, 64);
    fill.addColorStop(0, c1);
    fill.addColorStop(1, c2);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#fff';
    g.font = '900 34px Arial';
    g.textAlign = 'center';
    g.fillText(text, 32, 44);
    return c.toDataURL();
  }

  // Product art and "screenshots" as SVG data URLs.
  const shopArt = (text, c1, c2) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><g fill="#fff" opacity=".12"><rect x="20" y="20" width="60" height="60"/><rect x="240" y="100" width="60" height="60"/></g><text x="160" y="104" font-family="Arial" font-weight="900" font-size="38" fill="#fff" text-anchor="middle">${text}</text></svg>`)}`;
  const scene = (sky, ground, label) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky}"/><stop offset="1" stop-color="#ffffff" stop-opacity=".6"/></linearGradient></defs><rect width="640" height="360" fill="url(#s)"/><circle cx="500" cy="80" r="34" fill="#fff6c7" opacity=".9"/><path d="M0 250 L80 200 L160 230 L240 170 L330 220 L420 180 L520 230 L640 190 L640 360 L0 360Z" fill="${ground}"/><g fill="${ground}" opacity=".7">${Array.from({ length: 16 }, (_, i) => `<rect x="${i * 40}" y="${290 + (i % 3) * 8}" width="40" height="80"/>`).join('')}</g><text x="20" y="340" font-family="Arial" font-size="18" fill="#fff" opacity=".7">${label}</text></svg>`)}`;

  // A whole 64×64 skin (both layers), so the Skórka tab has something to draw from the front and from behind.
  function fullSkin({ tone = '#c98b5e', hair = '#4a2c17', shirt = '#3a6fd8', pants = '#2d3a66', shoes = '#3b3b44', trim = '#ff9f43', eye = '#2b4a9c', slim = false, legacy = false } = {}) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = legacy ? 32 : 64;
    const g = c.getContext('2d');
    const rect = (x, y, w, hgt, col) => ((g.fillStyle = col), g.fillRect(x, y, w, hgt));
    // head: sides, front and back in one strip; hair on top, a fringe in front, long hair behind
    rect(0, 8, 32, 8, tone), rect(8, 0, 8, 8, hair), rect(16, 0, 8, 8, tone);
    rect(0, 8, 32, 2, hair), rect(0, 8, 8, 5, hair), rect(16, 8, 8, 5, hair), rect(24, 8, 8, 7, hair);
    rect(9, 12, 2, 1, '#fff'), rect(10, 12, 1, 1, eye), rect(13, 12, 2, 1, '#fff'), rect(13, 12, 1, 1, eye), rect(11, 14, 2, 1, '#8a4c33');
    // body, right arm, right leg
    rect(16, 16, 24, 16, shirt), rect(20, 25, 8, 2, trim), rect(32, 22, 8, 3, trim);
    rect(40, 16, 16, 16, shirt), rect(40, 28, 16, 4, tone);
    rect(0, 16, 16, 16, pants), rect(0, 29, 16, 3, shoes);
    // hat layer: a cap with a brim in front
    rect(40, 0, 8, 8, trim), rect(32, 8, 32, 2, trim), rect(40, 10, 8, 1, '#00000055');
    if (!legacy) {
      rect(16, 48, 16, 16, pants), rect(16, 61, 16, 3, shoes);
      rect(32, 48, 16, 16, shirt), rect(32, 60, 16, 4, tone);
      rect(20, 36, 2, 12, trim), rect(26, 36, 2, 12, trim), rect(32, 36, 8, 2, trim); // an open jacket
      rect(44, 36, 4, 2, trim), rect(52, 52, 4, 2, trim); // cuffs
      if (slim) g.clearRect(54, 16, 2, 16), g.clearRect(46, 48, 2, 16), g.clearRect(54, 32, 2, 16), g.clearRect(62, 48, 2, 16);
    }
    return c.toDataURL();
  }
  // A cape texture (64×32): the outer side is the 10×16 block at 1,1.
  function capeArt(c1, c2) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const g = c.getContext('2d');
    g.fillStyle = c1;
    g.fillRect(0, 0, 22, 17);
    g.fillStyle = c2;
    g.fillRect(3, 4, 6, 2), g.fillRect(5, 6, 2, 7), g.fillRect(3, 13, 6, 1);
    return c.toDataURL();
  }

  // An item cape from a picture (Przedmioty na kod): a night-purple cape with a gold dragon-eye and a flame rim.
  function itemCapeArt() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 17);
    grad.addColorStop(0, '#3b1a6e');
    grad.addColorStop(1, '#12081f');
    g.fillStyle = grad;
    g.fillRect(0, 0, 22, 17);
    g.fillStyle = '#ff9d2e';
    g.fillRect(1, 14, 10, 3), g.fillRect(2, 12, 1, 2), g.fillRect(5, 11, 1, 3), g.fillRect(8, 12, 1, 2);
    g.fillStyle = '#ffd166';
    g.fillRect(4, 5, 4, 3), g.fillRect(3, 6, 6, 1);
    g.fillStyle = '#1a0b00';
    g.fillRect(5, 5, 2, 3);
    return c.toDataURL();
  }

  const now = Date.now();
  const settings = { clips: { on: false, seconds: 30, quality: 'normal', sound: true }, memoryMb: null, jvmPreset: 'recommended', customJvmArgs: '', javaPath: '', afterLaunch: 'hide', processPriority: 'above_normal', resolution: { width: 1280, height: 720, fullscreen: false }, showSnapshots: false, discordRpc: true, gpuPreference: true, concurrentDownloads: 16, selectedInstance: 'hammershop', selectedAccount: 'acc1', closeOnExit: false, language: 'auto', accent: 'orange', accentColor: '', background: '', heroStyle: 'classic', autoBackup: true, autoBackupKeep: 5, hammerCape: '', cloudAuto: false, playSummary: true, modUpdateCheck: true, screenshotShareAsk: true, autoUpdate: true, closedAlert: '', newsSeenAt: now - 30 * 3600e3, tutorialDone: true, laptopMode: true, laptopLevel: 'light', powerPlan: false, friendNotify: true, soundMuted: false, musicOn: true, musicVolume: 25, uiSounds: true, recentServers: [] };
  const instances = [
    { id: 'hammershop', name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, memoryMb: null, playTimeMs: 46 * 3600e3 + 25 * 60e3, lastPlayed: now - 3 * 3600e3, createdAt: now - 40 * 864e5 },
    { id: 'survival', name: 'Survival z ekipą', mcVersion: '1.20.1', loader: 'forge', icon: 'grass', optimized: true, memoryMb: 6144, playTimeMs: 12 * 3600e3, lastPlayed: now - 2 * 864e5, createdAt: now - 20 * 864e5 },
    { id: 'fo', name: 'Fabulously Optimized', mcVersion: '1.21.1', loader: 'fabric', icon: 'star', optimized: true, modpack: { name: 'Fabulously Optimized', version: '6.4.0', iconUrl: logo('FO', '#6dd3ff', '#2563eb') }, playTimeMs: 5 * 3600e3, lastPlayed: now - 6 * 864e5 },
    { id: 'pvp', name: 'PvP 1.8.9', mcVersion: '1.8.9', loader: 'vanilla', icon: 'sword', optimized: false, playTimeMs: 0, lastPlayed: null },
  ];
  const accounts = [{ id: 'acc1', name: 'HammerGracz', skinUrl: null, addedAt: now - 9 * 864e5, needsLogin: false }];
  const MODS = [
    ['Sodium', 'jellysquid3', 'Nowoczesny silnik renderowania – ogromny wzrost FPS.', 92e6, 21000, 'S', '#7ad7a0', '#1f7a4c', ['optimization']],
    ['Iris Shaders', 'coderbot', 'Shadery kompatybilne z OptiFine, działające razem z Sodium.', 61e6, 14800, 'I', '#b18cff', '#5b35c9', ['decoration', 'optimization']],
    ['Lithium', 'jellysquid3', 'Optymalizuje fizykę, AI mobów i ładowanie chunków.', 48e6, 9800, 'L', '#8be3ff', '#2a86c9', ['optimization']],
    ["Xaero's Minimap", 'xaero96', 'Minimapa z waypointami, radarem jaskiń i mobów.', 38e6, 7400, 'X', '#ffd27a', '#c77a12', ['adventure', 'utility']],
    ['Create', 'simibubi', 'Maszyny, przekładnie i automatyzacja w klimacie steampunk.', 27e6, 12100, 'C', '#ffb36b', '#b8571a', ['technology', 'decoration']],
    ['AppleSkin', 'squeek502', 'Pokazuje nasycenie i wartości jedzenia na pasku głodu.', 31e6, 6200, 'A', '#ff8f8f', '#c0392b', ['food', 'utility']],
    ["Farmer's Delight", 'vectorwing', 'Uprawy, kuchnia i ponad 40 nowych potraw.', 19e6, 5900, 'F', '#b5e48c', '#4f8f2f', ['food', 'decoration']],
    ['Jade', 'Snownee', 'Podpowiada, na jaki blok lub moba patrzysz.', 22e6, 4300, 'J', '#8ff0d2', '#1b9a7a', ['utility']],
  ];
  const hit = (m, i) => ({ project_id: `p${i}`, slug: m[0].toLowerCase().replace(/\W+/g, '-'), title: m[0], author: m[1], description: m[2], downloads: m[3], follows: m[4], icon_url: logo(m[5], m[6], m[7]), display_categories: m[8], date_modified: new Date(now - (i + 1) * 3.7 * 864e5).toISOString() });
  const installed = [
    { file: 'sodium-fabric-0.6.5+mc1.21.4.jar', title: 'Sodium', versionNumber: 'mc1.21.4-0.6.5', enabled: true, size: 1.1e6, projectId: 'p0', iconUrl: logo('S', '#7ad7a0', '#1f7a4c') },
    { file: 'lithium-fabric-0.14.3.jar', title: 'Lithium', versionNumber: 'mc1.21.4-0.14.3', enabled: true, size: 720e3, projectId: 'p2', iconUrl: logo('L', '#8be3ff', '#2a86c9') },
    { file: 'ferritecore-7.1.1-fabric.jar', title: 'FerriteCore', versionNumber: '7.1.1', enabled: true, size: 140e3, projectId: 'fc', iconUrl: logo('Fe', '#d6c7a1', '#7d6a3a') },
    { file: 'Xaeros_Minimap_25.0.0_Fabric_1.21.4.jar', title: "Xaero's Minimap", versionNumber: '25.0.0', enabled: true, size: 2.4e6, projectId: 'p3', iconUrl: logo('X', '#ffd27a', '#c77a12') },
    { file: 'appleskin-fabric-mc1.21.4-3.0.6.jar', title: 'AppleSkin', versionNumber: '3.0.6', enabled: false, size: 95e3, projectId: 'p5', iconUrl: logo('A', '#ff8f8f', '#c0392b') },
    { file: 'fabric-api-0.114.0+1.21.4.jar', title: 'Fabric API', versionNumber: '0.114.0+1.21.4', enabled: true, size: 2.2e6, projectId: 'fapi', iconUrl: logo('FA', '#e6d3b3', '#8a6d3b') },
  ];
  const LOG = [
    '[12:41:02] [main/INFO]: Loading Minecraft 1.21.4 with Fabric Loader 0.16.10',
    '[12:41:02] [main/INFO]: Loading 38 mods:',
    '[12:41:03] [main/INFO]: [Sodium] Sodium 0.6.5 – Starting the renderer',
    '[12:41:04] [main/WARN]: Mod resource-pack-overrides uses deprecated API, it may break in future versions',
    '[12:41:05] [Render thread/INFO]: Backend library: LWJGL version 3.3.3-snapshot',
    '[12:41:07] [Render thread/INFO]: OpenGL: NVIDIA GeForce RTX 3060/PCIe/SSE2 GL version 4.6.0',
    '[12:41:11] [Render thread/INFO]: Reloading ResourceManager: vanilla, fabric, sodium, lithium, xaerominimap',
    '[12:41:14] [Render thread/INFO]: Sound engine started',
    '[12:41:15] [Render thread/INFO]: Created: 2048x1024x4 minecraft:textures/atlas/blocks.png-atlas',
    '[12:52:40] [Render thread/ERROR]: Unreported exception thrown!',
    'java.lang.OutOfMemoryError: Java heap space',
    '\tat net.minecraft.class_2818.method_12011(class_2818.java:212)',
    '\tat net.minecraft.class_3898.method_17979(class_3898.java:744)',
  ];

  // Serwery: the list (servers.dat) and what each address answers to a ping. One address never answers (spinner).
  const servers = [
    { name: 'HammerShop', address: 'mc.hammershop.pl' },
    { name: 'Survival ze znajomymi', address: '83.12.45.201:25570' },
    { name: 'Hypixel', address: 'mc.hypixel.net' },
    { name: 'Serwer testowy u Kuby', address: 'kuba.example.pl:25566' },
    { name: 'Nowy serwer', address: 'nowy.example.pl' },
  ];
  const PINGS = {
    'mc.hammershop.pl': { online: true, latency: 23, version: 'Paper 1.21.1', players: { online: 137, max: 500, sample: ['HammerGracz', 'Kowal', 'Mlotek'] }, motd: 'HammerShop – survival, skyblock i eventy co weekend!', favicon: logo('H', '#ffc27e', '#ff8a2b') },
    '83.12.45.201:25570': { online: true, latency: 148, version: 'Fabric 1.20.1', players: { online: 3, max: 10, sample: [] }, motd: 'Nasz survival · wipe dopiero w grudniu', favicon: null },
    'mc.hypixel.net': { online: true, latency: 312, version: 'Requires MC 1.8 / 1.21', players: { online: 28431, max: 200000, sample: [] }, motd: 'Hypixel Network [1.8-1.21] · SKYBLOCK · BEDWARS · SKYWARS', favicon: logo('Hy', '#ffe08a', '#d49a12') },
    'kuba.example.pl:25566': { online: false, error: 'Serwer jest offline.' },
    // Polecane serwery
    'sky.hammershop.pl': { online: true, latency: 31, version: 'Paper 1.21.1', players: { online: 58, max: 200, sample: [] }, motd: 'Hammer Skyblock', favicon: pngLogo('S', '#8be3ff', '#2a86c9') },
    'fo.example.pl:25570': { online: true, latency: 64, version: 'Fabric 1.21.1', players: { online: 12, max: 40, sample: [] }, motd: 'Wspólny świat', favicon: null },
    'pvp.example.pl': { online: false, error: 'Serwer jest offline.' },
  };
  // Only the main instance has servers, worlds and backups – the others show the empty states.
  const serverList = (id = 'hammershop') => (id === 'hammershop' ? servers.map((x, index) => ({ index, icon: null, acceptTextures: null, ...x })) : []);

  // Światy: square world icons like the game's icon.png.
  const worldIcon = (sky, ground) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${sky}"/><circle cx="48" cy="14" r="7" fill="#fff6c7"/><path d="M0 40 L12 30 L24 38 L38 26 L52 36 L64 30 L64 64 L0 64Z" fill="${ground}"/><rect y="50" width="64" height="14" fill="${ground}" opacity=".6"/></svg>`)}`;
  const worlds = [
    { folder: 'Nasz survival', name: 'Nasz survival', gameType: 0, gameMode: 'Przetrwanie', hardcore: false, version: '1.21.1', lastPlayed: now - 3 * 3600e3, size: 1.42 * GB, sizePartial: false, iconUrl: worldIcon('#7cc8ff', '#2f7a3f'), broken: false },
    { folder: 'New World', name: 'Miasto kreatywne', gameType: 1, gameMode: 'Kreatywny', hardcore: false, version: '1.21.1', lastPlayed: now - 2 * 864e5, size: 312e6, sizePartial: false, iconUrl: worldIcon('#ffd36b', '#8a5a2b'), broken: false },
    { folder: 'Hardcore 3', name: 'Hardcore – podejście trzecie', gameType: 0, gameMode: 'Przetrwanie', hardcore: true, version: '1.21.1', lastPlayed: now - 9 * 864e5, size: 86e6, sizePartial: false, iconUrl: null, broken: false },
    { folder: 'Stary swiat', name: 'Stary swiat', gameType: null, gameMode: null, hardcore: false, version: null, lastPlayed: now - 200 * 864e5, size: 4.2e6, sizePartial: false, iconUrl: null, broken: true },
  ];
  const backups = [
    { file: 'Nasz survival-2026-11-09_21-14.zip', size: 688e6, createdAt: now - 20 * 3600e3, world: 'Nasz survival', auto: false },
    { file: '2026-10-28_18-02-51_New World.zip', size: 121e6, createdAt: now - 13 * 864e5, world: 'New World', auto: false },
  ];
  // What the launcher makes by itself after game sessions (Hammer+) – added by window.__autoBackups().
  // Kopia zapasowa światów: dated on real days around "now" – today, yesterday evening and three days ago.
  const midnight = (n = 0) => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.setDate(d.getDate() - n);
  };
  const pad = (n) => String(n).padStart(2, '0');
  const fileStamp = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`; };
  const autoBackup = (ms, size, world = 'Nasz survival') => ({ file: `${world}-${fileStamp(ms)}-auto.zip`, size, createdAt: ms, world, auto: true, safety: false });
  window.__autoBackups = () =>
    backups.unshift(
      autoBackup(Math.max(midnight(0) + 4 * 60e3, now - 2 * 3600e3), 702e6),
      autoBackup(Math.max(midnight(0) + 2 * 60e3, now - 4 * 3600e3), 699e6),
      autoBackup(midnight(1) + (21 * 60 + 40) * 60e3, 695e6),
      autoBackup(midnight(1) + (16 * 60 + 5) * 60e3, 690e6),
      autoBackup(midnight(3) + (19 * 60 + 12) * 60e3, 671e6),
      autoBackup(midnight(4) + (17 * 60 + 30) * 60e3, 298e6, 'New World'), // not played since: „Przywróć wersję z <dnia>”
    ) && backups.sort((a, b) => b.createdAt - a.createdAt);
  /** „Przywróć wczorajszą wersję”: the newest automatic backup of a world from before today (like autobackup.previousVersion). */
  const previousVersion = (folder) => {
    const b = backups.filter((x) => x.auto && x.world === folder && x.createdAt < midnight(0)).sort((x, y) => y.createdAt - x.createdAt)[0];
    return b ? { file: b.file, createdAt: b.createdAt, size: b.size, yesterday: b.createdAt >= midnight(1) } : null;
  };

  // Skórka: the account's skin and capes, and the library of skins used before.
  const hex = (ch) => ch.repeat(40);
  const SKINS = {
    kowal: fullSkin(),
    rycerz: fullSkin({ shirt: '#8d99ae', pants: '#4a4e69', trim: '#e63946', hair: '#22223b' }),
    alex: fullSkin({ tone: '#e0ac8a', hair: '#d9822b', shirt: '#4c9a5b', pants: '#6b4a2f', trim: '#ffe08a', eye: '#2f6f3a', slim: true }),
    zima: fullSkin({ shirt: '#e8f1f8', pants: '#5d7a99', trim: '#7cc4ff', hair: '#f4f4f4' }),
    stara: fullSkin({ shirt: '#00a8a8', pants: '#3c2a8f', trim: '#00a8a8', legacy: true }),
    nowa: fullSkin({ shirt: '#2b2d42', pants: '#1b1b2f', trim: '#b08cff', hair: '#111', tone: '#d9a074' }),
  };
  const skinLib = [
    { id: hex('a'), name: 'Kowal Hammer', variant: 'classic', dataUrl: SKINS.kowal, addedAt: now - 3 * 864e5, usedAt: now - 3600e3 },
    { id: hex('b'), name: 'Rycerz w czerwieni', variant: 'classic', dataUrl: SKINS.rycerz, addedAt: now - 9 * 864e5, usedAt: now - 2 * 864e5 },
    { id: hex('c'), name: 'Alex z lasu', variant: 'slim', dataUrl: SKINS.alex, addedAt: now - 20 * 864e5, usedAt: now - 12 * 864e5 },
    { id: hex('d'), name: 'Zimowy', variant: 'classic', dataUrl: SKINS.zima, addedAt: now - 40 * 864e5, usedAt: now - 30 * 864e5 },
    { id: hex('e'), name: 'Stara skórka z 2013 (64×32)', variant: 'classic', dataUrl: SKINS.stara, addedAt: now - 300 * 864e5, usedAt: now - 200 * 864e5 },
  ];
  const wardrobe = { worn: hex('a'), capes: [{ id: 'migrator', name: 'Migrator', url: capeArt('#b3261e', '#ffd166'), active: true }, { id: 'vanilla', name: 'Vanilla', url: capeArt('#2f7a3f', '#e7f7ff'), active: false }, { id: 'mcc15', name: '15th Anniversary', url: capeArt('#3a2a6b', '#b08cff'), active: false }] };
  // Zestawy (Hammer+): looks saved under a name.
  const outfits = [
    { id: 'aaaaaaaaaaa1', name: 'Na PvP', skin: hex('b'), variant: 'classic', cape: 'migrator', capeName: 'Migrator', createdAt: now - 2 * 864e5 },
    { id: 'aaaaaaaaaaa2', name: 'Na budowanie', skin: hex('c'), variant: 'slim', cape: null, capeName: null, createdAt: now - 5 * 864e5 },
    { id: 'aaaaaaaaaaa3', name: 'Zimowe wieczory na serwerze', skin: hex('d'), variant: 'classic', cape: 'vanilla', capeName: 'Vanilla', createdAt: now - 9 * 864e5 },
  ];
  const outfitList = () => outfits.filter((o) => skinLib.some((x) => x.id === o.skin)).map((o) => ({ ...o, skinName: skinLib.find((x) => x.id === o.skin).name, dataUrl: skinLib.find((x) => x.id === o.skin).dataUrl }));
  const skinState = () => {
    const worn = skinLib.find((x) => x.id === wardrobe.worn);
    return { account: { id: 'acc1', name: 'HammerGracz' }, skin: worn ? { url: `https://textures.minecraft.net/texture/${worn.id}`, variant: worn.variant, dataUrl: worn.dataUrl, libraryId: worn.id } : null, capes: wardrobe.capes.map((c) => ({ ...c })), library: skinLib.map((x) => ({ ...x, active: x.id === wardrobe.worn })), limit: plus.active ? 200 : 24, outfits: outfitList() };
  };

  // Hammer+: off until the preview switches it on with window.__plus(true); `why` sets another reason for "off".
  const plus = { active: false, why: null, cape: 'gold', capeOn: true, lastMojang: '', customCape: null, menuUrl: null, bgUrl: null, cloud: 'offline', last: null };
  const UNTIL = Math.floor(new Date(2026, 11, 11, 12).getTime() / 1000);
  const WHY = {
    none: 'Nie masz jeszcze Hammer+. Kod dostaniesz po zakupie na stronie – e-mailem i w wiadomości od bota na Discordzie.',
    expired: 'Twój Hammer+ wygasł 3 listopada 2026. Przedłuż go w sklepie – bot wyśle Ci nowy kod.',
    'wrong-account': 'Twój kod Hammer+ jest dla konta Kowal, a teraz wybrane jest konto HammerGracz. Przełącz konto (prawy górny róg), żeby korzystać z Hammer+.',
  };
  const plusStatus = () =>
    plus.active
      ? { active: true, until: UNTIL, account: { id: 'acc1', name: 'HammerGracz' }, reason: 'ok', text: 'Hammer+ jest aktywny do 11 grudnia 2026 na koncie HammerGracz.', configured: true, hasCode: true, codeId: 'a1b2c3d4e5f60718', selected: { id: 'acc1', name: 'HammerGracz' } }
      : { active: false, until: plus.why === 'expired' ? UNTIL - 38 * 86400 : 0, account: plus.why === 'wrong-account' ? { id: 'acc2', name: 'Kowal' } : plus.why === 'expired' ? { id: 'acc1', name: 'HammerGracz' } : null, reason: plus.why ?? 'none', text: WHY[plus.why ?? 'none'], configured: true, hasCode: Boolean(plus.why), codeId: plus.why ? 'a1b2c3d4e5f60718' : null, selected: { id: 'acc1', name: 'HammerGracz' } };
  window.__plusStatus = () => plusStatus();
  window.__plus = (active, why = null) => {
    Object.assign(plus, { active, why });
    window.__emit('plus:status', plusStatus());
  };
  window.__cloud = (mode) => (plus.cloud = mode);
  window.__clearCodes = () => {
    plus.codeItems = [];
    if ('capeBeforeCodes' in plus) plus.cape = plus.capeBeforeCodes;
    plus.look = { ...NO_LOOK };
  };
  // The launcher's own list (assets/capes/capes.json, handed over as window.__capes) – the first eleven without it.
  const CAPES = window.__capes?.map(({ id, name, free, frames, fps, season }) => ({ id, name, free: Boolean(free), ...(frames && { frames, fps }), ...(season && { season }) })) ?? [
    ...[['hammer', 'Hammer', true], ['gold', 'Złota'], ['ember', 'Żar', true], ['royal', 'Królewska'], ['frost', 'Mróz'], ['crimson', 'Karmazyn']].map(([id, name, free]) => ({ id, name, free: Boolean(free) })),
    ...[['flame', 'Płomień'], ['sparks', 'Iskry'], ['waves', 'Fale'], ['aurora', 'Zorza'], ['galaxy', 'Galaktyka']].map(([id, name]) => ({ id, name, free: false, frames: 24, fps: 12 })),
  ];
  // Dodatki na postać (Hammer+): the real list (cosmetics.json, put on the page by the preview script before this) –
  // and the item skins of Przedmioty (itemskins.json: the seven items in the hand).
  // (the wardrobe – shirt, pants, shoes, hands, neck, face, back, aura – is worn the same way)
  // (… and „W drodze”: the elytra, a boat, a horse)
  const WARDROBE = ['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'elytra', 'boat', 'horse'];
  const NO_LOOK = { wings: '', halo: '', hat: '', pet: '', trail: '', sword: '', pickaxe: '', bow: '', shield: '', axe: '', trident: '', rod: '', title: '', entrance: '', walk: '', pose: '', ...Object.fromEntries(WARDROBE.map((slot) => [slot, ''])) };
  const ITEM_SKINS = (window.__itemskins ?? []).map((i) => ({ id: i.id, slot: i.slot, name: i.name, full: i.full, frames: i.frames ?? 1, frameMs: i.frameMs ?? 200, ...(i.season && { season: i.season }), front: null, back: null }));
  // Styl (styles.json): the titles over the nickname and the entrances – worn like a cosmetic; the graffiti – had, picked in the game
  const STYLES = (window.__styles?.items ?? []).map((i) => ({ id: i.id, slot: i.slot, name: i.name, ...(i.earned && { earned: true }), ...(i.owner && { owner: true }), ...(i.plus && { plus: true }), ...(i.season && { season: i.season }), front: null, back: null }));
  const SPRAYS = (window.__styles?.sprays ?? []).filter((i) => !i.free);
  const HELD = [...ITEM_SKINS, ...STYLES];
  // The titles to earn (hammershop-bot/src/web/titles.js): two done, the rest on the way
  const GOALS = [
    ['title_og', 'Zaloguj się w Hammer Launcherze przed 2027 rokiem', 1, 1], ['title_regular', 'Zagraj 10 godzin z Hammer Launcherem', 10, 10], ['title_veteran', 'Zagraj 100 godzin z Hammer Launcherem', 41, 100], ['title_nolife', 'Zagraj 500 godzin z Hammer Launcherem', 41, 500],
    ['title_recruiter', 'Zaproś 5 znajomych – liczy się znajomy, który zagra', 2, 5], ['title_photographer', 'Miej 3 zrzuty ekranu w galerii na stronie', 1, 3], ['title_champion', 'Wygraj konkurs na zrzut ekranu', 0, 1], ['title_creator', 'Miej własny kod twórcy', 0, 1],
  ].map(([id, how, have, need]) => ({ id, how, have, need, done: have >= need }));
  const EARNED = STYLES.length ? GOALS.filter((t) => t.done).map((t) => t.id) : [];
  plus.look = { ...NO_LOOK };
  // Przedmioty na kod („Mam kod”): TEST2026 → an OG cape from a picture (#7 of 50), KORONA → the Hammer+ crown for 30 days,
  // LUK → the neon bow skin (Przedmioty) for good.
  plus.codeItems = [];
  const CODE_ITEMS = {
    TEST2026: () => ({ id: 'a1b2c3d4e5', name: 'Smocza peleryna', description: 'Edycja na start kodów – tylko 50 sztuk.', type: 'cape', og: true, plusOnly: false, total: 50, n: 7, until: null, at: Date.now(), cape: 'item/a1b2c3d4e5f6a7b8', picture: '/api/launcher/items/a1b2c3d4e5f6a7b8.png', image: itemCapeArt() }),
    KORONA: () => ({ id: 'b2c3d4e5f6', name: 'Korona z konkursu', description: '', type: 'cosmetic', og: false, plusOnly: false, n: 12, until: Date.now() + 30 * 86400e3, at: Date.now(), slot: 'hat', ref: 'crown' }),
    LUK: () => ({ id: 'c3d4e5f6a7', name: 'Neonowy łuk z turnieju', description: '', type: 'cosmetic', og: false, plusOnly: false, n: 3, until: null, at: Date.now(), slot: 'bow', ref: 'bow_neon' }),
    // what came with 2.0.6: a title, clothes, an entrance, a graffiti (test/renderer.test.js)
    TYTUL: () => ({ id: 'd1d2d3d4d5', name: 'Tytuł: Legenda', description: 'Dla zwycięzcy turnieju.', type: 'cosmetic', og: true, plusOnly: false, total: 10, n: 1, until: null, at: Date.now(), slot: 'title', ref: 'title_legend' }),
    BLUZA: () => ({ id: 'd2d3d4d5d6', name: 'Bluza ze streama', description: '', type: 'cosmetic', og: false, plusOnly: false, n: 5, until: null, at: Date.now(), slot: 'shirt', ref: 'hoodie' }),
    PORTAL: () => ({ id: 'd3d4d5d6d7', name: 'Wejście z portalu', description: '', type: 'cosmetic', og: false, plusOnly: false, n: 2, until: null, at: Date.now(), slot: 'entrance', ref: 'entrance_portal' }),
    PIZZA: () => ({ id: 'd4d5d6d7d8', name: 'Graffiti z konkursu', description: '', type: 'cosmetic', og: false, plusOnly: false, n: 8, until: null, at: Date.now(), slot: 'spray', ref: 'spray_pizza' }),
  };
  // HG-ZIMA-2026-WYGR: a giveaway's gift code – 500 młotków, Hammer+ na 30 dni, the angel wings and a numbered OG cape.
  const GIFT_CODE = 'HG-ZIMA-2026-WYGR';
  let giftUsed = false;
  function giftRedeem() {
    const already = giftUsed;
    if (!giftUsed) {
      giftUsed = true;
      wallet.hammers += 500;
      wallet.history.unshift({ d: 500, why: 'gift', text: `Kod-prezent ${GIFT_CODE}`, at: Date.now() });
      plus.codeItems.unshift(
        { id: '5000000901', name: 'Skrzydła: Anielskie', description: '', og: false, plusOnly: false, until: null, at: Date.now(), shop: true, shopKey: 'wings/angel', type: 'cosmetic', slot: 'wings', ref: 'angel' },
        { id: 'd4e5f6a7b8', name: 'Peleryna Zimy 2026', description: 'Nagroda z giveawayu – 20 sztuk, każda z numerem.', type: 'cape', og: true, plusOnly: false, total: 20, n: 4, until: null, at: Date.now(), cape: 'item/d4e5f6a7b8c9d0e1', picture: '/api/launcher/items/d4e5f6a7b8c9d0e1.png', image: capeArt('#0c4a6e', '#7dd3fc') },
      );
      Object.assign(plus, { active: true, why: null });
      window.__emit('plus:status', plusStatus());
      shopTell();
    }
    const gift = {
      code: GIFT_CODE, name: 'Hammer+ 30 dni + 500 młotków + 2 rzeczy', already,
      hammers: { amount: 500, balance: wallet.hammers },
      plus: { days: 30, until: UNTIL, had: false, active: plus.active },
      things: [{ key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Skrzydła: Anielskie', had: false }, { key: 'item/d4e5f6a7b8', kind: 'item', id: 'd4e5f6a7b8', name: 'Peleryna Zimy 2026', had: false, n: 4 }],
      failed: [],
    };
    return { item: plus.codeItems.find((i) => i.id === 'd4e5f6a7b8'), already, ...codesState(), gift };
  }
  /** „Prezent dla Ciebie!”: window.__present() plays the team giving everybody something (services.js 'gifts:new'). */
  const presentsSeen = [];
  window.__presentsSeen = presentsSeen;
  window.__present = (over = {}) => {
    wallet.hammers += 250;
    plus.codeItems.unshift({ id: '5000000902', name: 'Tytuł: OG', description: '', og: false, plusOnly: false, until: null, at: Date.now(), shop: true, shopKey: 'title/title_og', type: 'cosmetic', slot: 'title', ref: 'title_og' });
    shopTell();
    const gift = {
      id: 'aa11bb22cc', text: 'Dzięki, że jesteście z nami!', at: Date.now(), code: '', name: 'Prezent na święta', already: false, hammers: { amount: 250, balance: wallet.hammers }, plus: null,
      things: [{ key: 'title/title_og', kind: 'title', id: 'title_og', name: 'Tytuł: OG', had: false }, { key: 'hat/santa', kind: 'hat', id: 'santa', name: 'Czapka: Mikołaja', had: true }], failed: [], ...over,
    };
    window.__emit('gifts:new', [gift]);
    return gift;
  };
  const codeUnlocked = () => {
    const out = { capes: [], wings: [], halo: [], hat: [], pet: [], trail: [], sword: [], pickaxe: [], bow: [], shield: [], axe: [], trident: [], rod: [], title: [...EARNED, ...(window.__ceo ? ['title_ceo'] : [])], entrance: [], walk: [], pose: [], spray: [], emotes: [], skies: [], ...Object.fromEntries(WARDROBE.map((slot) => [slot, []])) };
    for (const i of plus.codeItems) {
      if (i.type === 'cape') out.capes.push(i.cape);
      if (i.type === 'cosmetic') (i.slot === 'cape' ? out.capes : out[i.slot]).push(i.ref);
      if (i.type === 'emote') out.emotes.push(i.emote);
      if (i.type === 'sky') out.skies.push(i.sky);
    }
    return out;
  };
  // What an active Hammer+ gives (src/main/plusset.js – the website's default set, the owner's rule of 27 December: every look
  // but titles and a season's things) and what it takes off the rest of the Sklep; window.__plusSet(set) plays the owner
  // changing the set in /admin.
  const sold = (list, slot) => list.filter((c) => c.slot === slot && !c.season && !c.earned && !c.owner).map((c) => c.id);
  const PLUS_SET = {
    capes: CAPES.filter((c) => !c.free && !c.season).map((c) => c.id),
    ...Object.fromEntries(['wings', 'halo', 'hat', 'pet', 'trail', ...WARDROBE].map((slot) => [slot, sold(window.__cosmetics ?? [], slot)])),
    ...Object.fromEntries(['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod'].map((slot) => [slot, sold(ITEM_SKINS, slot)])),
    title: STYLES.filter((c) => c.plus).map((c) => c.id), entrance: sold(STYLES, 'entrance'), walk: sold(STYLES, 'walk'), pose: sold(STYLES, 'pose'), spray: SPRAYS.filter((c) => !c.season).map((c) => c.id),
    emotes: ['wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot', 'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken', 'backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic', 'trumpet', 'drums', 'hug', 'duodance', 'teamwave', 'teamdance', 'teamband', 'teamcamp'],
    skies: ['sky_space', 'sky_blackhole', 'sky_eclipse', 'sky_retro'],
  };
  plus.set = structuredClone(PLUS_SET);
  window.__plusSet = (set) => (plus.set = structuredClone(set ?? PLUS_SET));
  const PLUS_PERCENT = 50;
  const LIST_OF = { cape: 'capes', emote: 'emotes', sky: 'skies' };
  // „Edycja limitowana” (hammershop-bot/src/web/limited.js): window.__limited({ 'wings/galaxy': { until, from? } }) – such a
  // thing is on the shelves only while it runs, never in Hammer+'s set, and stays with whoever has it. None by default.
  let editions = {};
  const editionState = (key) => (!editions[key] ? null : Date.now() >= editions[key].until ? 'over' : editions[key].from > Date.now() ? 'waits' : 'runs');
  const keyOfItem = (i) => (i.type === 'cosmetic' ? `${i.slot}/${i.ref}` : i.type === 'emote' ? `emote/${i.emote}` : `item/${i.id}`);
  const inPlusSet = (slot, id) => !editions[`${slot}/${id}`] && (plus.set[LIST_OF[slot] ?? slot] ?? []).includes(id);
  const viaPlus = (slot, id) => plus.active && inPlusSet(slot, id);
  const codesState = () => ({ items: plus.codeItems.map((i) => ({ ...i, ...(editions[keyOfItem(i)] && { limited: { ...editions[keyOfItem(i)] } }) })), unlocked: codeUnlocked(), plusSet: structuredClone(plus.set), plusPercent: PLUS_PERCENT, titles: STYLES.length ? GOALS.map((t) => ({ ...t })) : [] });
  const wornLook = () => Object.fromEntries(Object.entries(plus.look).map(([slot, id]) => [slot, id && (viaPlus(slot, id) || (codeUnlocked()[slot] ?? []).includes(id)) ? id : '']));
  const LOOK_SLOTS = ['wings', 'halo', 'hat', 'pet', 'trail', 'sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod', 'title', 'entrance', 'walk', 'pose', ...WARDROBE];
  const cosmeticState = () => ({ items: [...(window.__cosmetics ?? []).map((c) => ({ id: c.id, slot: c.slot, name: c.name, ...(c.file && { file: c.file }), ...(c.frames && { frames: c.frames, frameMs: c.frameMs }), ...(c.season && { season: c.season }), front: c.front, back: c.back })), ...HELD.map((c) => ({ ...c }))], ...NO_LOOK, ...wornLook(), plus: plus.active, owned: Object.fromEntries(LOOK_SLOTS.map((slot) => [slot, codeUnlocked()[slot]])), inPlus: Object.fromEntries(LOOK_SLOTS.map((slot) => [slot, [...plus.set[slot]]])) });
  // one's own cape: with Hammer+, or bought once in the Sklep (services.js mayMake)
  const mayMake = (id) => plus.active || codeUnlocked().capes.includes(id);
  const needMaker = (id) => {
    if (!mayMake(id)) throw new Error(`${id === 'custom' ? 'Własną pelerynę z obrazka' : 'Kreator peleryny'} masz z Hammer+ albo po jednym zakupie w Sklepie za młotki – wtedy zostaje na zawsze.`);
  };
  const capeOk = (id) => !id || CAPES.find((c) => c.id === id)?.free || (id === 'custom' || id === 'design' ? mayMake(id) && Boolean(id === 'custom' ? plus.customCape : plus.capeDesign) : codeUnlocked().capes.includes(id) || (plus.active && inPlusSet('cape', id)));
  const capeState = () => ({ capes: CAPES.map((c) => ({ ...c })), selected: capeOk(plus.cape) ? plus.cape : '', on: plus.capeOn, lastMojang: plus.lastMojang, custom: plus.customCape, design: plus.capeDesign ?? '', mayDesign: mayMake('design'), mayCustom: mayMake('custom'), plus: plus.active, items: plus.codeItems.filter((i) => i.type === 'cape').map((i) => ({ ...i })), owned: codeUnlocked().capes.filter((id) => !id.startsWith('item/')), inPlus: [...plus.set.capes] });
  /** The launcher's own refusal of a look Hammer+'s set does not have (services.js outsideText). */
  const outside = (name) => new Error(plus.active ? `„${name}” nie wchodzi w Hammer+ – kupisz to w Sklepie za młotki (z Hammer+ taniej).` : `„${name}” kupisz w Sklepie za młotki.`);
  const NOTE = 'Chmura zadziała, gdy serwer Hammer Launcher będzie dostępny.';

  // Sklep i młotki 🔨 (src/main/hammers.js): the wallet of the account, the website's catalogue with its default prices
  // (hammershop-bot/src/web/shop.js), two things only the Sklep has, the day's deal and three packs. What is bought is
  // held like an item on a code (shop: true), so the wardrobe opens it.
  const SHOP_PRICE = { emote: 150, trail: 300, halo: 300, hat: 350, cape: 400, sword: 450, pickaxe: 450, bow: 450, shield: 450, axe: 450, trident: 450, rod: 450, elytra: 500, boat: 500, horse: 500, title: 200, entrance: 450, walk: 400, pose: 300, spray: 200, wings: 700, pet: 800, shirt: 500, pants: 400, shoes: 250, hands: 250, neck: 250, face: 250, back: 400, aura: 600 };
  const SHOP_EMOTES = ['wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab', 'floss', 'robot', 'guitar', 'zombie', 'salute', 'tpose', 'laugh', 'cry', 'kick', 'think', 'boxing', 'jacks', 'chicken', 'backflip', 'breakdance', 'hero', 'meditate', 'dj', 'rich', 'trophy', 'boom', 'magic', 'trumpet', 'drums', 'hug', 'duodance', 'teamwave', 'teamdance', 'teamband', 'teamcamp'];
  const SHOP_DEAL = { key: 'pet/fox', percent: 30 };
  const SHOP_PACKS = [{ id: 'p1000', hammers: 1000, price: 1000, text: '10,00 zł', bonus: 0 }, { id: 'p2500', hammers: 2500, price: 2200, text: '22,00 zł', bonus: 14 }, { id: 'p5000', hammers: 5000, price: 4000, text: '40,00 zł', bonus: 25 }];
  const wallet = {
    hammers: 1650, claimed: false, pending: null, payments: true, sold: 63, support: null, supportEnded: null,
    history: [{ d: 650, why: 'gift', text: 'Nagroda za konkurs', at: Date.now() - 2 * 86400e3 }, { d: 1000, why: 'pack', text: 'Paczka 1000 młotków', at: Date.now() - 5 * 86400e3 }],
  };
  const shopOwned = (key) => plus.codeItems.some((i) => i.shopKey === key);
  /** The website's rounding of a discount (hammershop-bot/src/web/codes.js discounted): to 5 młotki, at least 5. */
  const discounted = (price, percent) => Math.max(5, Math.round((price * (100 - percent)) / 100 / 5) * 5);
  const shopCatalogue = () => {
    // as the website answers (shop.js catalogue): plus – in Hammer+'s set; price – what this account pays (the day's
    // deal, then Hammer+'s discount on top); was – the price before; plusOff / plusPrice – Hammer+'s part, said plainly
    const built = (kind, id, name, extra = {}) => {
      const key = `${kind}/${id}`;
      const base = (extra.moving ? 600 : SHOP_PRICE[kind]);
      const deal = key === SHOP_DEAL.key && !shopOwned(key);
      const normal = deal ? discounted(base, SHOP_DEAL.percent) : base;
      const cheaper = Math.min(normal, discounted(normal, PLUS_PERCENT));
      const price = plus.active ? cheaper : normal;
      return { key, kind, id, name, price, owned: shopOwned(key), plus: inPlusSet(kind, id), ...(plus.active && !shopOwned(key) && inPlusSet(kind, id) && { inPlus: true }), ...(plus.active && cheaper < normal && { giftPrice: normal }), ...(price < base && { was: base }), ...(deal && { deal: SHOP_DEAL.percent }), ...(cheaper < normal && (plus.active ? { plusOff: PLUS_PERCENT } : { plusPrice: cheaper })), ...extra };
    };
    const left = 100 - wallet.sold;
    const og = new Set((window.__ogThings ?? []).map(([key]) => key)); // (a stand-in is no longer the ordinary thing)
    return [
      { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'Peleryna Kowala', description: 'Pierwsza peleryna tylko ze Sklepu – 100 sztuk, każda z numerem.', type: 'cape', price: 1200, owned: shopOwned('item/c0ffee1234'), plus: false, og: true, plusOnly: false, total: 100, left, cape: 'item/c0ffee1234c0ffee', picture: '/api/launcher/items/c0ffee1234c0ffee.png', image: capeArt('#7c2d12', '#fbbf24') },
      { key: 'item/5eed5eed01', kind: 'exclusive', id: '5eed5eed01', name: 'Rycerz Hammera', description: 'Skórka w zbroi w kolorach Hammer Launcher.', type: 'skin', price: 500, owned: shopOwned('item/5eed5eed01'), plus: false, og: false, plusOnly: false, variant: 'classic', picture: '/api/launcher/items/5eed5eed015eed5e.png', image: skinLib[1].dataUrl },
      ...CAPES.filter((c) => !c.free && !c.season).map((c) => built('cape', c.id, c.name, c.frames ? { moving: true } : {})),
      // „Twoja własna peleryna”: 500 🔨 each, once – always in Hammer+, never cheaper with it (there is nothing left to buy)
      ...[['design', 'Kreator peleryny'], ['custom', 'Własna peleryna z obrazka']].map(([id, name]) => ({ key: `cape/${id}`, kind: 'cape', id, name, price: 500, owned: shopOwned(`cape/${id}`), plus: true, ...(plus.active && !shopOwned(`cape/${id}`) && { inPlus: true }) })),
      ...(window.__cosmetics ?? []).filter((c) => !c.season).map((c) => built(c.slot, c.id, c.name)),
      ...ITEM_SKINS.filter((c) => !c.season).map((c) => built(c.slot, c.id, c.name)),
      ...STYLES.filter((c) => !c.earned && !c.season && !c.plus).map((c) => built(c.slot, c.id, c.name)),
      ...SPRAYS.filter((c) => !c.season).map((c) => built('spray', c.id, c.name)),
      ...SHOP_EMOTES.map((id) => built('emote', id, id, ['hug', 'duodance'].includes(id) ? { duo: true } : /^team/.test(id) ? { crew: true } : {})),
      // no skies: they are part of the client, not sold (hammershop-bot/src/web/shop.js FOR_SALE)
      // „OG”: a thing of a season that is over, put into the Sklep by the owner (window.__ogThings = [[key, name, season]])
      ...(window.__ogThings ?? []).map(([key, name, n]) => ({ ...built(key.split('/')[0], key.split('/')[1], name), price: SHOP_PRICE[key.split('/')[0]], was: undefined, inPlus: undefined, plusOff: undefined, plusPrice: undefined, plus: false, og: true, season: n, seasonName: SEASONS[n]?.name ?? `Sezon ${n}` })),
    ].filter((e) => e.og || !og.has(e.key));
  };
  // „Hammer+ i młotki” (hammershop-bot/src/web/offerpay.js): Hammer+ for this account, the owner's offers (window.__featuredOffers
  // of them in the banner – 1 by default) and the account's subscriptions; a pack, a plan or an offer paid in the browser
  // is confirmed by Stripe at the second look.
  const SHOP_PLANS = [{ id: 'p7', name: 'Hammer+ na 7 dni', days: 7, price: 800, text: '8,00 zł' }, { id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1400, text: '14,00 zł' }, { id: 'p90', name: 'Hammer+ na 90 dni', days: 90, price: 2500, text: '25,00 zł' }, { id: 'pinf', name: 'Hammer+ na zawsze', days: 0, price: 5000, text: '50,00 zł' }];
  const bannerArt = (c1, c2, c3) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="460"><defs><radialGradient id="a" cx=".78" cy=".3" r=".7"><stop offset="0" stop-color="${c1}"/><stop offset=".55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></radialGradient><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient></defs><rect width="1200" height="460" fill="url(#a)"/>${Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 137) % 1200}" cy="${(i * 71) % 300}" r="${1 + (i % 3)}" fill="#fff" opacity="${0.25 + (i % 5) / 10}"/>`).join('')}<path d="M0 360 L120 300 L230 340 L360 260 L470 320 L600 250 L720 310 L860 240 L980 300 L1100 260 L1200 300 L1200 460 L0 460Z" fill="${c3}" opacity=".85"/><path d="M0 410 L160 370 L320 400 L480 350 L640 395 L820 345 L1000 390 L1200 360 L1200 460 L0 460Z" fill="#000" opacity=".35"/><rect width="1200" height="460" fill="url(#g)"/></svg>`)}`;
  const iconArt = (c1, c2) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><defs><linearGradient id="i" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#i)"/><path d="M64 22 L78 52 L110 56 L86 78 L92 110 L64 94 L36 110 L42 78 L18 56 L50 52Z" fill="#fff" opacity=".92"/></svg>`)}`;
  const SHOP_OFFERS = [
    { id: 'o0000000001', name: 'Pakiet Króla', line: 'Hammer+ na zawsze, 5000 młotków i Peleryna Płomień – wszystko naraz, taniej niż osobno.', price: 6999, text: '69,99 zł', billing: 'once', plus: { forever: true }, hammers: 5000, things: [{ key: 'cape/flame', name: 'Peleryna Płomień' }], gives: 'Hammer+ na zawsze + 5000 🔨 + Peleryna Płomień', icon: '👑', colors: ['#ffb02e', '#5b1d07'], badge: 'Hit zimy', featured: true, bannerImage: bannerArt('#ffd36b', '#d9581b', '#3b1207'), banner: '/api/launcher/offers/00000000000000a1.jpg' },
    { id: 'o0000000002', name: 'Klub Hammer+', line: 'Hammer+ i 600 młotków co miesiąc. Anulujesz jednym kliknięciem.', price: 1299, text: '12,99 zł', billing: 'month', plus: { monthly: true }, hammers: 600, things: [], gives: 'Hammer+ na każdy opłacony miesiąc + 600 🔨 co miesiąc', icon: '', iconImage: iconArt('#8fd3ff', '#3b47d6'), iconPicture: '/api/launcher/offers/00000000000000b2.png', colors: ['#5aa9ff', '#1b1650'], badge: 'Nowość', featured: true, bannerImage: bannerArt('#a6e1ff', '#4a5be0', '#120f3a'), banner: '/api/launcher/offers/00000000000000b3.jpg' },
    { id: 'o0000000003', name: 'Zestaw Smoka', line: 'Smocze skrzydła i Smoczek u boku – na zawsze, bez Hammer+.', price: 1999, text: '19,99 zł', billing: 'once', plus: null, hammers: 0, things: [{ key: 'wings/dragon', name: 'Smocze skrzydła' }, { key: 'pet/dragon', name: 'Smoczek' }], gives: 'Smocze skrzydła + Smoczek', icon: '🐉', colors: ['#4fd68a', '#0c3b22'], badge: '', featured: true },
    { id: 'o0000000004', name: 'Paczka startowa', line: '1500 młotków i 7 dni Hammer+ na dobry początek.', price: 1499, text: '14,99 zł', billing: 'once', plus: { days: 7 }, hammers: 1500, things: [], gives: 'Hammer+ na 7 dni + 1500 🔨', icon: '🎁', colors: ['#ff6fae', '#3a0b22'], badge: '−20%', featured: false },
  ];
  const SHOP_EXTRA = { id: 'o0000000005', name: 'Zimowy zestaw', line: 'Peleryna Mróz, Lodowe skrzydła i 1000 młotków na ferie.', price: 2499, text: '24,99 zł', billing: 'once', plus: null, hammers: 1000, things: [{ key: 'wings/ice', name: 'Lodowe skrzydła' }], gives: 'Lodowe skrzydła + 1000 🔨', icon: '❄️', colors: ['#9fe6ff', '#0b2a44'], badge: 'Ferie', featured: false };
  // window.__passOffer: an offer with a battle pass – for the season that runs, or the next one when the account has it
  const passOffer = () => ({ id: 'o0000000006', name: 'Pakiet sezonu', line: '1000 młotków i battle pass na start sezonu.', price: 1499, text: '14,99 zł', billing: 'once', plus: null, hammers: 1000, pass: true, passFor: se.hasPass ? { n: 2, name: 'Lodowe Serce', first: false } : { n: 1, name: 'Kuźnia Feniksa', first: true }, things: [], gives: '1000 🔨 + Battle pass', icon: '🔥', colors: ['#ff9a3c', '#7c2d12'], badge: '', featured: false });
  const subs = [];
  window.__subscriptions = (list) => (subs.splice(0, subs.length, ...list), shopTell());
  const shopOffers = () => {
    const n = window.__featuredOffers ?? 1;
    const live = new Set(subs.filter((x) => x.state !== 'ended').map((x) => x.offer));
    // More than three asked for (a screenshot of a full carousel): every offer is featured, plus a fifth one for 5.
    const all = [...(n > 3 ? [...SHOP_OFFERS, ...(n > 4 ? [SHOP_EXTRA] : [])] : SHOP_OFFERS), ...(window.__passOffer ? [passOffer()] : [])];
    return (window.__noOffers ? [] : all).map((o, i) => ({ ...o, featured: (o.featured || n > 3) && i < n, ...(live.has(o.id) && { subscribed: true }) }));
  };
  const plusUntil = () => (plus.active ? Math.max(UNTIL * 1000, Date.now() + 25 * 864e5) : null);
  /** The shelves with the limited editions as the website leaves them: outside its dates only the owner gets an entry. */
  const shelvesNow = () =>
    shopCatalogue()
      .filter((e) => e.owned || !['over', 'waits'].includes(editionState(e.key)))
      .map((e) => (editions[e.key] ? { ...e, limited: { ...editions[e.key] }, ...(e.owned && { got: plus.codeItems.find((i) => i.shopKey === e.key)?.at ?? Date.now() }) } : e));
  // „Lista życzeń” – window.__noWishes: a website before it
  const wishes = { keys: [], hidden: false };
  window.__wishes = wishes;
  const wishThing = (key) => shopCatalogue().filter((e) => e.key === key).map((e) => ({ key, name: e.name, price: e.price, ...(e.was && { was: e.was }) }))[0];
  const wishState = () => ({ keys: [...wishes.keys], hidden: wishes.hidden, cheaper: wishes.keys.map(wishThing).filter((t) => t?.was) });
  const shopState = () => ({
    wishes: window.__noWishes ? null : wishState(),
    skew: 0, limited: Object.fromEntries(Object.entries(editions).filter(([key]) => !key.startsWith('item/')).map(([key, x]) => [key, { ...x }])),
    hammers: wallet.hammers, plus: plus.active, plusPercent: PLUS_PERCENT, daily: { amount: 10, available: plus.active && !wallet.claimed, claimed: wallet.claimed, resetsIn: 7 * 3600e3 + 12 * 60e3 },
    payments: wallet.payments, packs: SHOP_PACKS.map((p) => ({ ...p })), currency: 'pln', deal: shopOwned(SHOP_DEAL.key) ? null : { ...SHOP_DEAL, endsIn: 7 * 3600e3 + 12 * 60e3 },
    catalogue: shelvesNow(), history: wallet.history.map((l) => ({ ...l })), at: Date.now(), account: { id: 'acc1', name: 'HammerGracz' },
    plans: window.__noPlans ? [] : SHOP_PLANS.map((p) => ({ ...p })), offers: shopOffers(), subscriptions: subs.map((x) => ({ ...x })), plusUntil: plusUntil(),
    // „Wspieraj twórcę” (hammershop-bot/src/web/shop.js supportJson) – window.__noSupport: a website before 2.0.1
    ...(!window.__noSupport && { supportPercent: 10, supportDays: 14, support: wallet.support && { ...wallet.support }, supportEnded: wallet.supportEnded && { ...wallet.supportEnded } }),
  });
  window.__event = (kind = 'play', over = {}) => {
    const t = Date.now();
    const base = { id: 'ab12cd34ef', from: t - 3600e3, until: t + 5 * 3600e3, text: '', minutes: null, reward: null, me: null };
    const one = {
      play: { ...base, kind: 'play', title: 'Misja: zagraj 30 minut', minutes: 30, reward: { hammers: 100 }, me: { minutes: 12, done: false } },
      done: { ...base, kind: 'play', title: 'Misja: zagraj 30 minut', minutes: 30, reward: { hammers: 100 }, me: { minutes: 30, done: true, hammers: 100 } },
      double: { ...base, kind: 'double', title: 'Podwójne XP sezonu', text: 'Każda minuta gry liczy się podwójnie.', reward: { double: 2 } },
      info: { ...base, kind: 'info', title: 'Sezon 2 „Lodowe Serce” wystartował!', text: 'Nowe skrzydła, zwierzak i 30 poziomów nagród czekają w Sklepie → Sezon.' },
    }[kind];
    window.__eventNow = { event: one ? { ...one, ...over } : null, next: null, skew: 0 };
    window.__emit('event:update', window.__eventNow);
  };
  const shopTell = () => {
    const st = shopState();
    window.__emit('hammers:update', st);
    return st;
  };
  window.__limited = (map) => ((editions = { ...map }), shopTell());
  // „Wspieraj twórcę”: the support of the account – running (days left), ended after its 14 days, or none
  window.__support = (state = 'on', code = 'STREAM10', creator = 'StreamerPL') => {
    const since = state === 'ended' ? Date.now() - 15 * 864e5 : Date.now() - 3 * 864e5;
    const s = { code, creator, since, until: since + 14 * 864e5 };
    wallet.support = state === 'on' ? s : null;
    wallet.supportEnded = state === 'ended' ? { ...s, why: 'time' } : null;
    return shopTell();
  };
  // The owner of a creator code: somebody bought with it – the reward lands in the wallet's history.
  window.__creatorReward = (code = 'HAMMERGRACZ', amount = 200) => {
    wallet.hammers += amount;
    wallet.history.unshift({ d: amount, why: 'creator', text: `Kod twórcy ${code}`, at: Date.now() });
    return shopTell();
  };
  const shopGuard = () => {
    if (window.__noAccount) throw new Error('Zaloguj się kontem Microsoft, żeby wejść do Sklepu.');
    if (window.__noShop) throw new Error('Ta funkcja zadziała, gdy strona Hammer Launchera będzie dostępna. Sprawdź internet i spróbuj ponownie.');
  };
  window.__wallet = (patch) => (Object.assign(wallet, patch), shopTell());
  /* ── Sezon (src/main/season.js, the website's seasons.js): 30 levels, a free path and a golden one. window.__season(what) sets
     where it stands: 'run' (the default: level 12 of Sezon 1, some rewards taken, two waiting), 'before' (Sezon 1 is still to come),
     'plain' (a month nobody made: młotki only), 'offline' (the website does not answer), or { n, level, xp (of this level), minutes (played today), days,
     more { '13:plus': [rewards beside the first one] } … } ── */
  const H = (amount) => ({ type: 'hammers', amount });
  const FREE_H = { 3: 20, 5: 20, 10: 40, 12: 20, 18: 40, 20: 40, 25: 50, 28: 70 };
  const SEASONS = {
    1: {
      name: 'Kuźnia Feniksa', line: 'Piec znowu płonie, a z żaru wstaje feniks.', theme: 'phoenix', colors: ['#ffb347', '#ff4d1f'],
      free: { 1: ['spray/spray_s1forge', 'Herb kuźni'], 8: ['axe/axe_phoenix', 'Siekiera Feniksa'], 15: ['neck/s1amulet', 'Amulet Feniksa'], 22: ['shoes/s1magma', 'Buty z magmy'], 30: ['title/title_s1smith', 'Mistrz kuźni'] },
      plus: {
        1: ['title/title_s1phoenix', 'Feniks'], 2: 30, 3: ['pickaxe/pickaxe_phoenix', 'Kilof Feniksa'], 4: ['hands/s1lava', 'Rękawice z lawy'], 5: ['trail/s1ash', 'Popiół i żar'], 6: 30, 7: ['bow/bow_phoenix', 'Łuk Feniksa'], 8: ['pants/s1smith', 'Spodnie kowala'], 9: 40, 10: ['halo/s1embers', 'Korona żaru'],
        11: ['spray/spray_s1phoenix', 'Feniks w ogniu'], 12: ['hat/s1smith', 'Hełm kowala'], 13: 40, 14: ['shield/shield_phoenix', 'Tarcza Feniksa'], 15: ['pet/s1phoenix', 'Mały feniks'], 16: 40, 17: ['face/s1ashmask', 'Maska popiołu'], 18: ['trident/trident_phoenix', 'Trójząb Feniksa'], 19: 50, 20: ['aura/s1forge', 'Krąg kuźni'],
        21: ['emote/s1forging', 'Kucie'], 22: 50, 23: ['shirt/s1apron', 'Fartuch mistrza'], 24: ['back/s1hammer', 'Młot na plecach'], 25: ['cape/s1phoenix', 'Peleryna Feniksa'], 26: 60, 27: ['sword/sword_phoenix', 'Miecz Feniksa'], 28: ['entrance/entrance_s1rebirth', 'Odrodzenie'], 29: 60, 30: ['wings/s1phoenix', 'Skrzydła Feniksa'],
      },
    },
    2: {
      name: 'Lodowe Serce', line: 'Mróz skuł cały świat, ale pod lodem bije serce.', theme: 'ice', colors: ['#8fe3ff', '#ff7ac6'],
      free: { 1: ['spray/spray_s2wolf', 'Biały wilk'], 8: ['pickaxe/pickaxe_frostheart', 'Kilof Lodowego Serca'], 15: ['face/s2mask', 'Maska szronu'], 22: ['pants/s2frost', 'Mroźne spodnie'], 30: ['title/title_s2heart', 'Lodowe serce'] },
      plus: {
        1: ['title/title_s2winter', 'Władca zimy'], 2: 30, 3: ['axe/axe_frostheart', 'Siekiera Lodowego Serca'], 4: ['neck/s2locket', 'Serce z lodu'], 5: ['trail/s2hearts', 'Zmrożone serca'], 6: 30, 7: ['bow/bow_frostheart', 'Łuk Lodowego Serca'], 8: ['shoes/s2skates', 'Łyżwy'], 9: 40, 10: ['halo/s2icecrown', 'Lodowa korona'],
        11: ['spray/spray_s2heart', 'Serce w lodzie'], 12: ['hat/s2hood', 'Śnieżny kaptur'], 13: 40, 14: ['trident/trident_frostheart', 'Trójząb Lodowego Serca'], 15: ['pet/s2wolf', 'Śnieżny wilk'], 16: 40, 17: ['hands/s2frost', 'Lodowe pięści'], 18: ['shield/shield_frostheart', 'Tarcza Lodowego Serca'], 19: 50, 20: ['aura/s2aurora', 'Krąg zorzy'],
        21: ['emote/s2skate', 'Jazda na lodzie'], 22: 50, 23: ['shirt/s2coat', 'Płaszcz zimy'], 24: ['back/s2shards', 'Kryształy na plecach'], 25: ['cape/s2aurora', 'Peleryna Zorzy'], 26: 60, 27: ['sword/sword_frostheart', 'Miecz Lodowego Serca'], 28: ['entrance/entrance_s2blizzard', 'Zamieć'], 29: 60, 30: ['wings/s2queen', 'Skrzydła Królowej Lodu'],
      },
    },
    3: {
      name: 'Królestwo Głębin', line: 'Zejdź na samo dno – tam perły świecą w ciemności.', theme: 'abyss', colors: ['#2fd6c3', '#1f5eff'],
      free: { 1: ['spray/spray_s3shell', 'Perła w muszli'], 8: ['bow/bow_abyss', 'Łuk Głębin'], 15: ['shoes/s3fins', 'Płetwy'], 22: ['neck/s3pearls', 'Naszyjnik z pereł'], 30: ['title/title_s3diver', 'Nurek głębinowy'] },
      plus: {
        1: ['title/title_s3abyss', 'Pan głębin'], 2: 30, 3: ['pickaxe/pickaxe_abyss', 'Kilof Głębin'], 4: ['face/s3diver', 'Maska nurka'], 5: ['trail/s3bubbles', 'Bąble głębin'], 6: 30, 7: ['axe/axe_abyss', 'Siekiera Głębin'], 8: ['hands/s3coral', 'Koralowe rękawice'], 9: 40, 10: ['halo/s3pearls', 'Perłowa aureola'],
        11: ['spray/spray_s3kraken', 'Kraken'], 12: ['pants/s3scale', 'Łuskowe spodnie'], 13: 40, 14: ['shield/shield_abyss', 'Tarcza Głębin'], 15: ['pet/s3jelly', 'Meduza'], 16: 40, 17: ['hat/s3poseidon', 'Korona Posejdona'], 18: ['sword/sword_abyss', 'Miecz Głębin'], 19: 50, 20: ['aura/s3whirl', 'Wir głębin'],
        21: ['emote/s3swim', 'Pływanie'], 22: 50, 23: ['shirt/s3scale', 'Łuskowa zbroja'], 24: ['back/s3shell', 'Muszla na plecach'], 25: ['cape/s3tide', 'Peleryna Otchłani'], 26: 60, 27: ['trident/trident_abyss', 'Trójząb Głębin'], 28: ['entrance/entrance_s3wave', 'Wielka fala'], 29: 60, 30: ['wings/s3manta', 'Skrzydła manty'],
      },
    },
  };
  // (a thing whose pictures are not in this copy of the launcher yet stands in as one of the same kind)
  const STAND_IN = { wings: 'phoenix', cape: 'flame', pet: 'parrot', halo: 'halofire', hat: 'knighthelm', aura: 'firering', trail: 'flame', shirt: 'leather', pants: 'knightlegs', shoes: 'boots', hands: 'goldbracelets', neck: 'medal', face: 'onimask', back: 'battleaxe', emote: 'cheer', title: 'title_legend', entrance: 'entrance_fireworks', spray: 'spray_flame' };
  const SKIN_OF = { phoenix: 'fire', frostheart: 'ice', abyss: 'emerald' };
  const drawn = (kind, id) => (kind === 'cape' ? CAPES.some((c) => c.id === id) : kind === 'spray' ? SPRAYS.some((c) => c.id === id) : kind === 'emote' ? (window.__cosmetics ?? []).some((c) => c.season) : [...(window.__cosmetics ?? []), ...HELD].some((c) => c.slot === kind && c.id === id));
  const thing = (raw) => {
    if (!raw) return null;
    if (typeof raw === 'number') return H(raw);
    let [kind, id] = raw[0].split('/');
    if (!drawn(kind, id)) id = STAND_IN[kind] ?? `${kind}_${SKIN_OF[id.split('_').pop()] ?? 'fire'}`;
    return { type: 'thing', key: `${kind}/${id}`, kind, id, name: raw[1] };
  };
  const XP = { level: 1000, daily: [{ minutes: 10, xp: 200 }, { minutes: 20, xp: 250 }, { minutes: 30, xp: 300 }, { minutes: 60, xp: 550 }], every: { minutes: 30, xp: 400 }, dayMinutes: 480, hammers: 50, zloty: 50, shopMax: 5000, plus: 10 };
  const seasonAt = (n) => {
    const s = SEASONS[n];
    const levels = Array.from({ length: 30 }, (_, i) => {
      const level = i + 1;
      const [free, gold] = s ? [thing(s.free[level] ?? FREE_H[level] ?? null), thing(s.plus[level])] : [level % 3 ? null : H(5 + level + (level % 2 ? 2 : 4)), H(20 + Math.round((i / 29) * 8) * 5)];
      const place = (r, path) => [...(r ? [r] : []), ...(se.more?.[`${level}:${path}`] ?? []).map(thing)];
      return { level, free: place(free, 'free'), plus: place(gold, 'plus') };
    });
    const days = se.days ?? 18;
    return { n, name: s?.name ?? `Sezon ${n}`, line: s?.line ?? 'Graj i wbijaj poziomy – na każdym czekają młotki.', theme: s?.theme ?? 'plain', colors: s?.colors ?? ['#ffb45e', '#ff6a2b'], from: Date.now() - (31 - days) * 864e5, until: Date.now() + days * 864e5 - 5 * 3600e3, xp: XP, pass: se.pass, levels };
  };
  // pass { price, full?, percent?, until? }: the battle pass for młotki (null: not sold); hasPass: this account has it
  const se = { pass: { price: 600 }, hasPass: false, mode: 'run', n: 1, level: 12, xp: 640, minutes: 42, shop: 150, claimed: { free: [1, 3, 5, 8, 10], plus: [] }, last: null };
  const seasonMe = () => {
    const s = seasonAt(se.n);
    const open = (path) => s.levels.filter((l) => l.level <= se.level && l[path].length && !se.claimed[path].includes(l.level)).length;
    const gives = (n) => (plus.active ? Math.round(n * 1.1) : n);
    const daily = XP.daily.map((d) => ({ minutes: d.minutes, xp: gives(d.xp), done: se.minutes >= d.minutes }));
    const top = se.level >= 30;
    const gains = [...daily].reverse().filter((d) => d.done).map((d, i) => ({ at: Date.now() - (i * 12 + 9) * 60_000, xp: d.xp, why: 'daily', minutes: d.minutes }));
    return {
      level: se.level, xp: top ? 0 : se.xp, need: top ? 0 : 1000 - se.xp, total: top ? 30_000 : se.level * 1000 + se.xp, today: daily.reduce((n, d) => n + (d.done ? d.xp : 0), 0) + Math.floor(se.minutes / 30) * gives(400), minutes: se.minutes,
      daily, every: { minutes: 30, xp: gives(400), left: se.minutes >= 480 ? null : 30 - (se.minutes % 30) }, shop: { got: se.shop, max: 5000 }, bonus: plus.active ? 10 : 0,
      gains: [...gains, ...(se.shop ? [{ at: Date.now() - 26 * 3600e3, xp: se.shop, why: 'hammers' }] : [])], plus: plus.active || se.hasPass, hammerPlus: plus.active, pass: se.hasPass, claimed: structuredClone(se.claimed), waiting: open('free') + (plus.active || se.hasPass ? open('plus') : 0), locked: plus.active || se.hasPass ? 0 : open('plus'),
    };
  };
  /** What a purchase with młotki gives in the season that runs. */
  const seasonBuy = (price) => {
    const xp = Math.min(5000 - se.shop, Math.floor(price / 2));
    if (se.mode === 'before' || se.mode === 'offline' || se.level >= 30 || xp <= 0) return null;
    se.shop += xp;
    const sum = se.level * 1000 + se.xp + xp;
    const up = Math.floor(sum / 1000) > se.level;
    Object.assign(se, { level: Math.min(30, Math.floor(sum / 1000)), xp: sum % 1000 });
    setTimeout(seasonTell, 60);
    return { xp, level: se.level, up };
  };
  const seasonState = () => {
    if (se.mode === 'before') return { season: null, next: { n: 1, name: 'Kuźnia Feniksa', from: se.from ?? Date.now() + (4 * 24 + 7) * 3600e3 }, me: null, last: null, skew: 0, at: Date.now(), account: 'acc1' };
    const n = se.mode === 'plain' ? 7 : se.n;
    return { season: seasonAt(n), next: { n: n + 1, name: SEASONS[n + 1]?.name ?? `Sezon ${n + 1}`, from: seasonAt(n).until }, me: seasonMe(), last: se.last, skew: 0, at: Date.now(), account: 'acc1' };
  };
  const seasonTell = () => {
    const st = seasonState();
    window.__emit('season:update', st);
    return st;
  };
  window.__season = (what) => (Object.assign(se, typeof what === 'string' ? { mode: what } : what), seasonTell());
  const seasonTake = (level, path, got) => {
    const list = seasonAt(se.mode === 'plain' ? 7 : se.n).levels[level - 1]?.[path] ?? [];
    if (!list.length || level > se.level || se.claimed[path].includes(level) || (path === 'plus' && !plus.active && !se.hasPass)) return;
    se.claimed[path].push(level);
    for (const r of list) {
      got.push(r);
      if (r.type === 'hammers') (wallet.hammers += r.amount), wallet.history.unshift({ d: r.amount, why: 'season', text: `Sezon ${se.n} „${SEASONS[se.n]?.name ?? `Sezon ${se.n}`}” – poziom ${level}`, at: Date.now() });
      else plus.codeItems.unshift({ id: `7${String(plus.codeItems.length).padStart(9, '0')}`, name: r.name, description: '', og: false, plusOnly: false, until: null, at: Date.now(), shop: true, season: se.n, shopKey: r.key, ...(r.kind === 'emote' ? { type: 'emote', emote: r.id } : { type: 'cosmetic', slot: r.kind, ref: r.id }) });
    }
  };

  /* ── Przekuwanie (src/main/reforge.js, the website's reforge.js) ── */
  const forge = { on: true, prices: { color: 100, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 }, recs: {}, codes: {} };
  // (a thing: { on, last, own (a pet's name and its letters), styles { number: values } }, as the website keeps it)
  const ownOf = (key) => (key.startsWith('pet/') ? ['name', 'font', 'tint'] : []);
  const oneOf = (rec, id) => {
    const style = rec.styles[id] ?? null;
    return { ...style, ...rec.own, has: [...(style?.has ?? []), ...(rec.own?.has ?? [])] };
  };
  const stylesNow = (rec) => ({ on: rec.styles[rec.on] ? rec.on : 0, list: Object.keys(rec.styles).map((id) => ({ id: Number(id), ...oneOf(rec, id) })) });
  const recOf = (key, list) => {
    const rec = { on: 0, last: 0, own: null, styles: {} };
    for (const f of [list].flat()) {
      const pick = (own) => ({ ...Object.fromEntries(Object.entries(f).filter(([k, v]) => k !== 'has' && v !== undefined && ownOf(key).includes(k) === own)), has: (f.has ?? []).filter((k) => ownOf(key).includes(k) === own) });
      const [own, looks] = [pick(true), pick(false)];
      if (own.has.length) rec.own = own;
      if (looks.has.length) rec.styles[(rec.on = rec.last += 1)] = looks;
    }
    return rec;
  };
  const FORGED = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...WARDROBE.filter((slot) => !['elytra', 'boat', 'horse'].includes(slot)), 'sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod'];
  const forgeState = () => ({ on: forge.on, prices: { ...forge.prices }, things: structuredClone(Object.fromEntries(Object.entries(forge.recs).map(([k, rec]) => [k, oneOf(rec, rec.on)]).filter(([, f]) => f.has.length))), styles: structuredClone(Object.fromEntries(Object.entries(forge.recs).filter(([, rec]) => rec.last).map(([k, rec]) => [k, stylesNow(rec)]))), maxStyles: 3, locked: [...(window.__forgeLocked ?? [])], at: Date.now() });
  /** { key: how it is reforged – or a list: its styles, the last one is worn }. */
  window.__forge = (things) => (Object.assign(forge.recs, Object.fromEntries(Object.entries(things).map(([k, f]) => [k, recOf(k, f)]))), window.__emit('reforge:update', forgeState()));
  const forgeWorn = () => {
    const out = {};
    for (const [slot, id] of Object.entries({ ...wornLook(), cape: capeOk(plus.cape) ? plus.cape : '' })) {
      const rec = id && forge.recs[`${slot}/${id}`];
      const f = rec && oneOf(rec, rec.on);
      if (f && ['color', 'glow', 'specks', 'text', 'name'].some((k) => f[k])) out[slot] = Object.fromEntries(['color', 'glow', 'pulse', 'specks', 'text', 'at', 'font', 'ink', 'text2', 'at2', 'text3', 'at3', 'name', 'tint'].filter((k) => f[k]).map((k) => [k, f[k]]));
    }
    return Object.keys(out).length ? out : null;
  };

  const cloudAnswer = (direction) => {
    if (plus.cloud === 'offline') return { offline: true, note: NOTE };
    if (plus.cloud === 'conflict') return { conflict: true, updatedAt: 1794300000, at: now - 26 * 3600e3, cloud: { instances: 3, servers: 9 }, local: { instances: 4, servers: 5 } };
    plus.last = { at: Date.now(), direction, updatedAt: 1794400000 };
    return direction === 'pull' ? { ok: true, at: plus.last.at, updatedAt: 1794400000, look: true, changed: ['Hammer'], skipped: [], missing: [] } : { ok: true, at: plus.last.at, updatedAt: 1794400000 };
  };

  /* ── the official Minecraft, instance recipes, invitations, featured servers ── */
  // Long tasks pause while window.__hold is set (so a screenshot can show them half-way); window.__release() lets them finish.
  const gate = (ms = 150) => (window.__hold ? new Promise((resolve) => (window.__release = () => ((window.__hold = false), resolve()))) : wait(ms));
  const officialWorlds = [
    { folder: 'Survival 2024', name: 'Survival 2024', gameType: 0, gameMode: 'Przetrwanie', hardcore: false, version: '1.21.1', lastPlayed: now - 5 * 864e5, size: 2.31 * GB, sizePartial: false, iconUrl: worldIcon('#7cc8ff', '#2f7a3f'), broken: false, newer: false },
    { folder: 'Testy 26', name: 'Testy nowej wersji', gameType: 1, gameMode: 'Kreatywny', hardcore: false, version: '26.1', lastPlayed: now - 864e5, size: 96e6, sizePartial: false, iconUrl: worldIcon('#b18cff', '#1c1036'), broken: false, newer: true },
    { folder: 'New World', name: 'Zamek na wyspie', gameType: 1, gameMode: 'Kreatywny', hardcore: false, version: '1.20.4', lastPlayed: now - 40 * 864e5, size: 412e6, sizePartial: false, iconUrl: worldIcon('#ffd36b', '#8a5a2b'), broken: false, newer: false },
    { folder: 'Hardcore z Kuba', name: 'Hardcore z Kubą – nie umieramy', gameType: 0, gameMode: 'Przetrwanie', hardcore: true, version: '1.21.1', lastPlayed: now - 70 * 864e5, size: 188e6, sizePartial: false, iconUrl: null, broken: false, newer: false },
    { folder: 'Stary swiat 1.7', name: 'Stary swiat 1.7', gameType: null, gameMode: null, hardcore: false, version: null, lastPlayed: now - 900 * 864e5, size: 3.1e6, sizePartial: false, iconUrl: null, broken: true, newer: false },
  ];
  const b62 = (n, seed = 7) => Array.from({ length: n }, (_, i) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[(i * 31 + seed * 17 + ((i * i) % 23)) % 64]).join('');
  const RECIPE_CODE = `HL1.${b62(1376)}`;
  const recipeOf = (id, withOptions) => {
    const i = instances.find((x) => x.id === id) ?? instances[0];
    const pack = id === 'fo';
    return {
      summary: { name: i.name, mc: i.mcVersion, loader: i.loader, loaderVersion: null, hammerClient: i.loader === 'fabric', mods: pack ? 214 : 6, resourcepacks: pack ? 3 : 2, shaders: pack ? 2 : 1, servers: id === 'hammershop' ? servers.length : 0, options: Boolean(withOptions) },
      excluded: pack ? [] : [{ type: 'mod', file: 'OptiFine_1.21.1_HD_U_J1.jar', title: 'OptiFine' }, { type: 'mod', file: 'moj-mod-testowy-0.3.jar', title: 'Mój mod testowy' }, { type: 'resourcepack', file: 'Paczka od Oli (HD).zip', title: 'Paczka od Oli (HD)' }],
      code: pack ? null : withOptions ? `HL1.${b62(2104, 3)}` : RECIPE_CODE,
      codeLength: pack ? 7312 : withOptions ? 2108 : RECIPE_CODE.length,
      maxCode: 6000,
      fileName: `${i.name}.hammerpack`,
      hasOptions: true,
      optionsLeftOut: false,
    };
  };
  const recipePreview = (name, notes = []) => ({ token: `t${Date.now()}`, summary: { name, mc: '1.21.1', loader: 'fabric', loaderVersion: notes.length ? null : '0.16.10', hammerClient: true, mods: 38, resourcepacks: 2, shaders: 1, servers: 3, options: true }, notes });
  const NOT_INVITE = 'To nie wygląda na zaproszenie do Hammer Launchera. Zaproszenie zaczyna się od „hammer://join” albo prowadzi do strony …/join.';
  // The servers take turns at the top (main: featured.js): Hammer SMP's turn now, until the next even UTC hour.
  const FEATURED = [
    { id: 'hammer-smp', name: 'Hammer SMP', address: 'mc.hammershop.pl', description: 'Survival bez wipe’ów: działki, ekonomia i eventy co weekend. Spokojna społeczność i aktywna administracja.', tags: ['survival', 'ekonomia', 'eventy'], icon: null, mc: '1.21.1', loader: 'fabric', pack: null, bumped: true, bumpedUntil: Math.ceil((now + 60e3) / 7200e3) * 7200e3 },
    { id: 'skyblock', name: 'Hammer Skyblock', address: 'sky.hammershop.pl', description: 'Wyspy, misje i ranking wysp. Nowy sezon co trzy miesiące.', tags: ['skyblock'], icon: null, mc: '1.21.1', loader: null, pack: null },
    { id: 'fo-smp', name: 'Wspólny świat z paczką Fabulously Optimized', address: 'fo.example.pl:25570', description: 'Serwer dla graczy z paczką FO – shadery, mapa i głosowy czat zbliżeniowy.', tags: ['shadery', 'bez pvp'], icon: null, mc: '1.20.4', loader: 'fabric', pack: 'fabulously-optimized' },
    { id: 'pvp', name: 'Arena PvP 1.8', address: 'pvp.example.pl', description: 'Klasyczne PvP: kity, duele i turnieje w każdą sobotę.', tags: ['pvp', 'turnieje'], icon: null, mc: '1.8.9', loader: 'vanilla', pack: null },
  ];
  const inviteOf = (fields) => {
    const pack = fields.pack ? { title: 'Fabulously Optimized', author: 'robotkoer', iconUrl: null, version: '5.8.0', mc: fields.mc ?? '1.21.1', loader: fields.loader ?? 'fabric' } : null;
    const mc = fields.mc ?? pack?.mc ?? null;
    const loader = fields.loader ?? pack?.loader ?? null;
    const fits = instances.filter((i) => (!mc || i.mcVersion === mc) && (!loader || i.loader === loader)).map((i) => ({ id: i.id, name: i.name, mcVersion: i.mcVersion, loader: i.loader, icon: i.icon, modpack: i.modpack ?? null, hasPack: Boolean(pack && i.modpack), hasServer: i.id === 'hammershop' && servers.some((x) => x.address === fields.server) }));
    return { token: `i${Date.now()}`, invite: { server: fields.server, name: fields.name ?? null, mc: fields.mc ?? null, loader: fields.loader ?? null, pack: fields.pack ?? null, icon: null }, pack, fits, create: pack ? { mc: pack.mc, loader: pack.loader, name: pack.title } : { mc: mc ?? '1.21.1', loader: loader ?? 'fabric', name: fields.name ?? fields.server } };
  };
  let lastInvite = null;
  // Znajomi (social.js): the friends of the sample account – three in a game: a world opened for friends, a server
  // they share, a server they keep hidden (each with the game's version, as a new launcher sends it).
  const ago = (min) => Date.now() - min * 60_000;
  const friendId = (c) => c.repeat(32);
  const FRIENDS = [
    { mc: friendId('a'), name: 'Ala_Buduje', status: 'playing', server: '', hosting: { domain: 'zielony-lis.lon.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Wyspa' }, version: '1.21.1', loader: 'fabric', place: 'world', since: ago(9000), seen: ago(1) },
    { mc: friendId('b'), name: 'Bartek2010', status: 'playing', server: 'mc.hypixel.net', hosting: null, version: '1.21.1', loader: 'fabric', place: 'server', since: ago(20000), seen: ago(1) },
    { mc: friendId('7'), name: 'Kuba_Gra', status: 'playing', server: '', hosting: null, version: '1.21.8', loader: 'fabric', place: 'hidden', since: ago(15000), seen: ago(1) },
    { mc: friendId('c'), name: 'CelinaPL', status: 'online', server: '', hosting: null, version: '', loader: '', place: '', since: ago(4000), seen: ago(1) },
    { mc: friendId('d'), name: 'Dawid_Kopie', status: 'offline', server: '', hosting: null, version: '', loader: '', place: '', since: ago(30000), seen: ago(140) },
  ];
  /** „Dołącz do gry” (main: services.js describeFriend + friendjoin.js) on the sample friends. */
  let lastFriendJoin = null;
  // (the preview takes an instance made by „Dołącz do gry” away again, so the later screens look as before)
  window.__dropInstance = (id) => {
    const at = instances.findIndex((i) => i.id === id);
    if (at >= 0) instances.splice(at, 1);
  };
  function friendJoinOf(mc, opts = {}) {
    const f = FRIENDS.find((x) => x.mc === mc);
    if (!f) throw new Error('Tego znajomego nie ma już na liście – odśwież ją.');
    const where = f.hosting ? 'hosting' : f.server ? 'server' : f.place === 'world' ? 'world' : f.place === 'hidden' ? 'hidden' : f.place === 'server' ? 'unlisted' : 'unknown';
    const own = f.hosting?.domain ?? (f.server || null);
    const typed = !own && String(opts.server ?? '').trim() ? String(opts.server).trim().toLowerCase() : null;
    if (typed && !/^[a-z0-9.-]+(:\d{1,5})?$/.test(typed)) throw new Error('Podaj poprawny adres serwera, np. mc.hammershop.pl albo 192.168.1.10:25565.');
    const address = own ?? typed;
    let mcv = f.version || f.hosting?.mc || null;
    let from = mcv ? 'friend' : null;
    let ping = null;
    let serverText = null;
    if (!mcv && address) {
      ping = PINGS[address] ?? { online: true, latency: 40, version: 'Paper 1.21.4', players: { online: 21, max: 100 } };
      const found = [...new Set(String(ping.version ?? '').match(/(?<![\w.])\d{1,2}\.\d{1,3}(?:\.\d{1,3})?(?![\w.])/g) ?? [])];
      if (ping.online && found.length === 1) [mcv, from] = [found[0], 'server'];
      else if (ping.online) serverText = ping.version;
    }
    const rows = instances
      .map((i) => ({ id: i.id, name: i.name, mcVersion: i.mcVersion, loader: i.loader, icon: i.icon, modpack: i.modpack ?? null, match: mcv ? (i.mcVersion === mcv ? 'same' : 'other') : 'unknown', running: Boolean(window.HS?.state.running.has(i.id)), hasServer: i.id === 'hammershop' && Boolean(address) && servers.some((x) => x.address === address), score: mcv ? (i.mcVersion === mcv ? 2 : 0) + (i.loader === f.loader ? 1 : 0) : i.id === settings.selectedInstance ? 1 : 0 }))
      .sort((a, b) => b.score - a.score)
      .map(({ score, ...i }) => i);
    lastFriendJoin = { token: `f${Date.now()}`, friend: { mc: f.mc, name: f.name }, where, address, typed: Boolean(typed), game: { mc: mcv, loader: f.loader || f.hosting?.loader || null, from, serverText }, ping, instances: rows, create: { mc: mcv ?? '26.4.1', loader: 'fabric' } };
    return structuredClone(lastFriendJoin);
  }

  // Zestawy: which parts of a set exist for the instance and which are already there.
  const BUNDLES = [
    { id: 'pvp', name: 'PvP', icon: 'shield', description: 'Czytelna gra na serwerach: ping w tabeli, głowy graczy na czacie i obsługa paczek tekstur jak w OptiFine.', note: 'Tylko dodatki dozwolone na większości serwerów – żadnych cheatów ani ułatwień w walce.', mods: [['3D Skin Layers', 'Druga warstwa skórki (czapki, kurtki) jest wypukła.', 2], ['Chat Heads', 'Głowa gracza przy każdej wiadomości na czacie.', 1], ['Better Ping Display', 'Ping w milisekundach na liście graczy (Tab).', 1], ['Entity Texture Features', 'Tekstury mobów i graczy z paczek do OptiFine.', 1], ['Entity Model Features', 'Własne modele z paczek tekstur do OptiFine.', 1], ['Continuity', 'Łączone tekstury (szkło bez ramek) z paczek tekstur.', 1], ['LambDynamicLights', 'Pochodnia w ręce naprawdę świeci.', 1], ['Shulker Box Tooltip', 'Podgląd zawartości shulkera po najechaniu myszką.', 1]] },
    { id: 'survival', name: 'Survival+', icon: 'compass', description: 'Wszystko, czego brakuje w zwykłym survivalu: minimapa, mapa świata, receptury i wygodny ekwipunek.', note: 'Niektóre serwery nie pozwalają na minimapy – przed grą zerknij do regulaminu.', mods: [["Xaero's Minimap", 'Minimapa z punktami, do których chcesz wrócić.', 2], ["Xaero's World Map", 'Mapa całego odkrytego świata pod klawiszem M.', 1], ['Just Enough Items', 'Wszystkie receptury i zastosowania przedmiotów.', 1], ['Jade', 'Podpowiada, na jaki blok albo moba patrzysz.', 1], ['AppleSkin', 'Pokazuje, ile głodu i nasycenia da jedzenie.', 2], ['Mouse Tweaks', 'Przenoszenie przedmiotów przeciąganiem i kółkiem myszy.', 1], ['Inventory Profiles Next', 'Sortowanie ekwipunku i skrzyń jednym przyciskiem.', 1], ['Enchantment Descriptions', 'Opis każdego zaklęcia na przedmiocie.', 1], ['Shulker Box Tooltip', 'Podgląd zawartości shulkera po najechaniu myszką.', 1]] },
    { id: 'building', name: 'Budowanie', icon: 'bricks', description: 'Narzędzia budowniczego: szybkie kopiowanie i wypełnianie, schematy budowli i duże zrzuty ekranu.', note: 'WorldEdit i Axiom działają w grze jednoosobowej; na serwerze potrzebujesz uprawnień od administracji.', mods: [['WorldEdit', 'Kopiowanie, wypełnianie i zamiana tysięcy bloków naraz.', 1], ['WorldEdit CUI', 'Pokazuje zaznaczony obszar WorldEdita liniami.', 1], ['Axiom', 'Edytor świata w grze: pędzle, kształty, płynne budowanie.', 1], ['Litematica', 'Wyświetla schemat budowli jako podpowiedź, gdzie stawiać bloki.', 1], ['Fabrishot', 'Zrzuty ekranu w ogromnej rozdzielczości (F9).', 0]] },
    { id: 'shaders', name: 'Shadery', icon: 'sun', description: 'Iris i trzy lubiane paczki shaderów: cienie, falująca woda i ciepłe światło.', note: 'Shader wybierasz w grze: Opcje → Ustawienia graficzne → Paczki shaderów. Potrzebna jest dobra karta graficzna.', mods: [['Iris Shaders', 'Obsługa shaderów – działa razem z Sodium.', 2], ['Complementary Reimagined', 'Najpopularniejszy shader – ładny i w stylu Minecrafta.', 2, 'shader'], ['BSL Shaders', 'Miękkie światło i filmowe kolory.', 2, 'shader'], ['MakeUp – Ultra Fast', 'Lekki shader dla słabszych kart graficznych.', 2, 'shader']] },
    { id: 'visuals', name: 'Wygląd i klimat', icon: 'sparkles', description: 'Gra wygląda i brzmi ładniej bez shaderów: animacje postaci, spadające liście, odgłosy otoczenia.', note: 'Same ozdoby – nie zmieniają rozgrywki i działają na każdym serwerze.', mods: [['Not Enough Animations', 'Postać naprawdę je, trzyma mapę i wiosłuje.', 1], ['3D Skin Layers', 'Druga warstwa skórki (czapki, kurtki) jest wypukła.', 2], ['Wavey Capes', 'Peleryna faluje na wietrze.', 1], ['Visuality', 'Drobne efekty: iskry, bąbelki, krople.', 1], ['Falling Leaves', 'Z drzew spadają liście.', 1], ['Particle Rain', 'Deszcz, śnieg i burze piaskowe z prawdziwych kropel.', 1], ['AmbientSounds', 'Odgłosy lasu, jaskiń i morza w tle.', 1], ['Presence Footsteps', 'Inny odgłos kroków na każdym podłożu.', 1], ['LambDynamicLights', 'Pochodnia w ręce naprawdę świeci.', 1]] },
  ];
  const bundleMeta = (b) => ({ id: b.id, name: b.name, icon: b.icon, description: b.description, note: b.note, size: b.mods.length });
  // state of a part: 0 = no version for this game, 1 = available, 2 = installed

  /* ── Test FPS, „Podsumowanie gry”, mod updates with restore points, screenshot links ── */
  // Test FPS: the history of the main instance (newest first) – one test before „Zoptymalizuj”, one after.
  const benchRun = (at, avg, low1, min, max, more = {}) => ({ at, seconds: 20, world: 'Nasz survival', worldName: 'Nasz survival', avg, low1, min, max, frames: Math.round(avg * 20), mc: '1.21.1', loader: 'fabric', mods: 14, optimization: ['Sodium', 'Lithium', 'FerriteCore'], memoryMb: 4096, client: '2.2.1', ...more });
  const benchRuns = [
    benchRun(now - 26 * 3600e3, 174.3, 88.1, 61, 300.2, { mods: 9, optimization: [] }),
    benchRun(now - 4 * 864e5, 168.9, 84.6, 58.2, 291, { mods: 9, optimization: [], seconds: 10, memoryMb: 2560 }),
    benchRun(now - 9 * 864e5, 152.4, 71, 44.9, 262.7, { mods: 8, optimization: [], world: 'New World', worldName: 'Miasto kreatywne', memoryMb: 2560 }),
  ];
  const benchCompare = (prev, run) => {
    if (!prev || !run) return null;
    const pct = (a, b) => Math.round(((a - b) / b) * 100);
    const avg = pct(run.avg, prev.avg);
    return { avg, low1: pct(run.low1, prev.low1), text: avg === 0 ? 'bez zmian średnio' : `${avg > 0 ? '+' : '−'}${Math.abs(avg)}% średnio`, sameWorld: prev.world === run.world };
  };
  // „Co dalej?” – what the launcher's advice() says for these numbers (a run without performance mods / a smooth one).
  const benchAdvice = (run) =>
    !run
      ? []
      : run.optimization.length
        ? [{ kind: 'ok', text: `Płynnie – nawet najwolniejsze klatki (1% low: ${Math.round(run.low1)} FPS) nadążają za monitorem. Masz zapas na ładniejszą grafikę i dalszy widok.`, action: { type: 'preset', preset: 'balanced' } }]
        : [{ kind: 'tip', text: 'Ten test był bez modów wydajnościowych. „Zoptymalizuj wszystko” doda Sodium, Lithium i resztę zestawu – zwykle to największa różnica.', action: { type: 'optimize' } }, { kind: 'info', text: 'Dużo przycięć (1% low daleko od średniej) – w pierwszych sekundach gra często jeszcze wczytuje teren. Test 30 s da pewniejszy wynik.' }];
  const benchInfo = (id) => {
    const i = instances.find((x) => x.id === id) ?? instances[0];
    const base = { lengths: [10, 20, 30], seconds: 20, worlds: [], running: false, history: [], comparison: null, advice: [], tunes: false, screenHz: 144, tuned: null };
    if (!['fabric', 'quilt'].includes(i.loader)) return { ...base, available: false, reason: 'loader', note: 'Test FPS mierzy Hammer Client, a on działa tylko w instancjach Fabric i Quilt.' };
    if (i.hammerClient === false) return { ...base, available: false, reason: 'off', note: 'W tej instancji Hammer Client jest wyłączony – włącz go w edycji instancji, żeby zmierzyć FPS.' };
    const mine = id === 'hammershop';
    const history = mine ? benchRuns.map((r) => ({ ...r })) : [];
    return { ...base, available: true, reason: null, note: null, tunes: true, tuned: tunedOf.get(id) ?? null, worlds: mine ? worlds.filter((w) => !w.broken).map((w) => ({ folder: w.folder, name: w.name, lastPlayed: w.lastPlayed, iconUrl: w.iconUrl })) : [], history, comparison: benchCompare(history[1], history[0]), advice: benchAdvice(history[0]) };
  };
  let benchNow = null; // the test that "runs": { id, world, worldName, seconds, tune }
  // „Dostrój do mojego komputera”: what the last one of an instance brought; window.__tuneDone('better' | 'same' | 'short' | false) – the game that tuned itself closes
  const tunedOf = new Map();
  window.__tuneDone = (how = 'better') => {
    const t = benchNow;
    benchNow = null;
    window.__emit('game:state', { instanceId: t.id, state: 'exited', code: 0, playedMs: 128000, benchmark: true });
    if (!how) return window.__emit('benchmark:done', { instanceId: t.id, ok: false, tuning: null, tuned: true, reason: 'missing', reasons: ['Gra została zamknięta, zanim skończyła – nie zamykaj jej, zamknie się sama. Twoje ustawienia są takie, jak były.', 'Świat się nie wczytał (albo bardzo długo) – otwórz go raz zwykłym „Graj” i spróbuj ponownie.'] });
    const same = how === 'same';
    const tuning = {
      goal: t.tune, before: same ? [212.4, 131] : [47.2, 22.6], after: same ? [212.4, 131] : how === 'short' ? [52.1, 24.2] : [88.3, 51.4],
      taken: same ? [] : [{ id: 'clouds_off', gain: 0.12 }, { id: 'world_75', gain: 0.21 }, { id: 'glass', gain: 0.06 }], useless: [{ id: 'shadows', gain: 0.002 }],
      old: same ? {} : { clouds: 'fancy', world: '100', glass: '70', renderDistance: '12' }, now: same ? {} : { clouds: 'off', world: '75', glass: '0', renderDistance: '9' },
      mc: '1.21.1', version: '4.0.1', finishedAt: Date.now(), world: t.world, worldName: t.worldName, undone: false,
    };
    tunedOf.set(t.id, tuning);
    return window.__emit('benchmark:done', { instanceId: t.id, ok: true, tuning });
  };
  /** The game of the running test closed: with a result (ok) or without one. */
  window.__benchDone = (ok) => {
    const t = benchNow;
    benchNow = null;
    window.__emit('game:state', { instanceId: t.id, state: 'exited', code: 0, playedMs: 41000, benchmark: true });
    if (!ok) return window.__emit('benchmark:done', { instanceId: t.id, ok: false, reason: 'missing', reasons: ['Gra została zamknięta, zanim pomiar się skończył – po starcie nie zamykaj jej, zamknie się sama.', 'Świat się nie wczytał (albo wczytywał się bardzo długo) – otwórz go raz zwykłym „Graj” i spróbuj ponownie.'] });
    const previous = benchRuns[0];
    const run = benchRun(Date.now(), 240.6, 121.3, 88, 412.5, { seconds: t.seconds, world: t.world, worldName: t.worldName });
    benchRuns.unshift(run);
    return window.__emit('benchmark:done', { instanceId: t.id, ok: true, run, previous, comparison: benchCompare(previous, run) });
  };

  // „Podsumowanie gry”: what the launcher sends after a session; window.__session(shots, suggest) plays one.
  let summary = null;
  window.__session = (count = 3, suggestBenchmark = true) => {
    const art = [['#7cc8ff', '#2f7a3f', 'Zamek'], ['#ffb36b', '#4a2b14', 'Nether'], ['#9be7ff', '#e7f7ff', 'Góry'], ['#b18cff', '#1c1036', 'End'], ['#ffd36b', '#2f7a3f', 'Wioska']];
    summary = { instanceId: 'hammershop', name: 'Hammer', playedMs: 72 * 60e3, totalMs: 47 * 3600e3 + 37 * 60e3, endedAt: Date.now() - 20e3, screenshots: { count, shots: art.slice(0, Math.min(count, 5)).map(([c1, c2, label], n) => ({ file: `2026-11-11_18.2${n}.11.png`, url: scene(c1, c2, label), takenAt: Date.now() - n * 9 * 60e3 })) }, suggestBenchmark };
    window.__emit('play:summary', summary);
  };

  // Mod updates: off until the preview switches the background check's answer on with window.__updates(true).
  const upd = (type, file, title, current, to) => ({ type, file, title, current, latest: { id: `v-${title}`, versionNumber: to } });
  const updSeed = () => [upd('mod', installed[3].file, "Xaero's Minimap", '25.0.0', '25.1.0'), upd('mod', installed[0].file, 'Sodium', 'mc1.21.4-0.6.5', 'mc1.21.4-0.6.6'), upd('shader', 'ComplementaryReimagined_r5.3.zip', 'Complementary Reimagined', 'r5.3', 'r5.4')];
  const updFound = { hammershop: updSeed(), survival: [upd('mod', 'jei-1.20.1-forge-15.20.0.105.jar', 'Just Enough Items', '15.20.0.105', '15.20.0.112'), upd('mod', 'embeddium-0.3.30.jar', 'Embeddium', '0.3.30', '0.3.31')] };
  let updOn = false;
  let updMany = false;
  const updPoints = []; // the restore points of the main instance, newest first
  const updStatus = () => {
    const rows = updOn ? instances.filter((i) => (i.id === 'hammershop' || updMany) && updFound[i.id]?.length).map((i) => ({ id: i.id, name: i.name, count: updFound[i.id].length })) : [];
    return { checkedAt: updOn ? now : null, total: rows.reduce((sum, r) => sum + r.count, 0), instances: rows };
  };
  window.__updates = (on, many = false) => {
    updOn = on;
    updMany = many;
    if (many) updFound.hammershop = updSeed(); // a later check found them again
    window.__emit('updates:status', updStatus());
  };
  // An update that was cut off half-way (the launcher was closed in the middle).
  window.__interrupted = () => updPoints.unshift({ id: '2026-11-11_20-41-07', createdAt: Date.now() - 5 * 60e3, interrupted: true, entries: [{ type: 'mod', title: 'Lithium', old: { file: 'lithium-fabric-0.14.3.jar', versionNumber: 'mc1.21.4-0.14.3' }, new: { file: 'lithium-fabric-0.14.4.jar', versionNumber: 'mc1.21.4-0.14.4' }, state: 'done' }, { type: 'mod', title: 'FerriteCore', old: { file: 'ferritecore-7.1.1-fabric.jar', versionNumber: '7.1.1' }, new: { file: 'ferritecore-7.1.2-fabric.jar', versionNumber: '7.1.2' }, state: 'planned' }] });

  /* ── Aktualności and the message bar from the shop's admin panel, the launcher's own updates ── */
  // The shop's news (already sorted: pinned first, then newest); two of them are newer than the last visit.
  const NEWS = [
    { id: 'n_4', title: 'Hammer+ taniej o 20% do niedzieli', body: 'Własne kolory, animowane tła, automatyczne kopie światów i chmura.\nKod rabatowy: HAMMER20', tag: 'Promocja', date: '12.11.2026', at: now - 2 * 3600e3, url: 'https://hammerclient.com/launcher#plus', image: shopArt('−20%', '#ffb36b', '#c2410c'), pinned: true },
    { id: 'n_3', title: 'Launcher 2.6.0: aktualności i komunikaty prosto ze sklepu', body: 'Od tej wersji launcher aktualizuje się sam, a nowości ze sklepu widzisz od razu na ekranie Graj.', tag: 'Nowość', date: '11.11.2026', at: now - 26 * 3600e3, url: null, image: null, pinned: false },
    { id: 'n_2', title: 'Turniej PvP w sobotę o 18:00', body: 'Zapisy na Discordzie do piątku. Do wygrania rangi i Hammer+ na 3 miesiące.', tag: 'Event', date: '9.11.2026', at: now - 3 * 864e5, url: 'https://discord.gg/hammershop', image: null, pinned: false },
    { id: 'n_1', title: 'Nowe polecane serwery', body: 'W zakładce Serwery znajdziesz serwery, które polecamy – z liczbą graczy na żywo.', tag: null, date: '2.11.2026', at: now - 10 * 864e5, url: null, image: null, pinned: false },
  ];
  // The built-in tips – what the start screen shows while the shop is away or has no news.
  const TIPS = [
    { title: 'Witaj w Hammer Launcherze!', body: 'Zaloguj się kontem Microsoft, wybierz instancję i kliknij GRAJ. Launcher sam pobierze grę, Javę i mody.', tag: 'Start' },
    { title: 'Jedno kliknięcie – więcej FPS', body: 'Zakładka Optymalizacja dobiera RAM, flagi Javy i mody wydajnościowe (Sodium, Lithium, FerriteCore…) pod Twoją wersję gry.', tag: 'Wydajność' },
    { title: 'Tysiące modów w zakładce Mody', body: 'Szukaj modów, paczek tekstur, shaderów i całych paczek modów z Modrinth – zależności instalują się same.', tag: 'Mody' },
  ];
  const feed = { news: NEWS, source: 'shop', alert: null, release: null, ok: true, fetchedAt: now };
  const feedView = () => ({ ...feed, news: feed.news.map((n) => ({ ...n })), alert: feed.alert && (feed.alert.level === 'critical' || feed.alert.id !== settings.closedAlert) ? { ...feed.alert } : null, seenAt: settings.newsSeenAt });
  /** The shop said something else: window.__feed({ alert }) / ({ news: 'tips' }) – the window hears it like from the launcher. */
  window.__feed = (patch) => {
    Object.assign(feed, patch.news === 'tips' ? { ...patch, news: TIPS, source: 'builtin', ok: false } : patch.news === 'shop' ? { ...patch, news: NEWS, source: 'shop', ok: true } : patch);
    window.__emit('news:update', feedView());
  };
  // The launcher's own update: up to date until the preview says otherwise with window.__self({ … }).
  const self = { status: 'idle', supported: true, reason: null, current: '2.6.0', latest: null, percent: null, notes: null, error: null, checkedAt: now - 40 * 60e3, upToDate: true, gameRunning: false, release: null, required: null };
  const selfState = () => ({ ...self, auto: settings.autoUpdate !== false });
  window.__self = (patch) => {
    Object.assign(self, patch);
    window.__emit('selfupdate:state', selfState());
  };

  // The language: the run's own (window.__i18n, set by preview-i18n.js) while the setting says "auto".
  const i18n = window.__i18n ?? { lang: 'pl', dict: null };
  const languageNow = () => {
    const lang = settings.language === 'auto' ? i18n.lang : settings.language;
    return lang === 'en' && i18n.dict ? { lang: 'en', dict: i18n.dict } : { lang: 'pl', dict: null };
  };

  // „Graj ze znajomymi” (e4mc): Fabric gets e4mc with Fabric API, Forge e4mc alone, Vanilla is refused. The game's
  // output is window.__lan({ domain, … } | null) – what lan.js reads from the log.
  let lanState = null;
  const lanReady = new Set();
  const lanStatus = (id) => {
    const i = instances.find((x) => x.id === id);
    if (!i || i.loader === 'vanilla') return { supported: false, reason: 'e4mc to mod, a ta instancja to czysty Minecraft (Vanilla). Zmień jej loader na Fabric w ustawieniach instancji albo utwórz nową instancję z Fabric.', installed: false, ready: false, adds: [] };
    if (lanReady.has(id)) return { supported: true, installed: true, ready: true, adds: [] };
    return { supported: true, installed: false, ready: false, adds: i.loader === 'fabric' && !i.modpack ? ['e4mc', 'Fabric API'] : ['e4mc'] };
  };
  window.__lan = (next) => {
    lanState = next;
    window.__emit('lan:state', next);
  };

  /* ── Edytor zrzutów: each screenshot is also real PNG bytes – the same scene drawn on a canvas – and an edited copy
     joins the list like a new file in the screenshots folder ── */
  const SHOTS = [
    ['#7cc8ff', '#2f7a3f', 'Zachód słońca', 'hammershop'], ['#ffb36b', '#4a2b14', 'Nether', 'survival'], ['#9be7ff', '#e7f7ff', 'Góry', 'hammershop'], ['#b18cff', '#1c1036', 'End', 'fo'],
    ['#ffd36b', '#2f7a3f', 'Wioska', 'survival'], ['#7cc8ff', '#1d4ed8', 'Ocean', 'hammershop'], ['#ff8f8f', '#3b1010', 'Baza', 'survival'], ['#c3f07c', '#225c2a', 'Las', 'fo'],
  ].map(([c1, c2, label, inst], i) => ({ c1, c2, label, instanceId: inst, file: `2026-11-0${(i % 9) + 1}_18.2${i}.11.png`, takenAt: now - i * 7.3 * 3600e3 }));
  const edited = [];
  async function shotBytes(file) {
    const s = SHOTS.find((x) => x.file === file) ?? SHOTS[0];
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 900;
    const g = c.getContext('2d');
    g.scale(2.5, 2.5); // the 640×360 scene of scene() at a screenshot's size
    const sky = g.createLinearGradient(0, 0, 0, 360);
    sky.addColorStop(0, s.c1);
    sky.addColorStop(1, 'rgba(255,255,255,.6)');
    g.fillStyle = sky;
    g.fillRect(0, 0, 640, 360);
    g.fillStyle = 'rgba(255,246,199,.9)';
    g.beginPath();
    g.arc(500, 80, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = s.c2;
    g.beginPath();
    [[0, 250], [80, 200], [160, 230], [240, 170], [330, 220], [420, 180], [520, 230], [640, 190], [640, 360], [0, 360]].forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
    g.globalAlpha = 0.7;
    for (let i = 0; i < 16; i += 1) g.fillRect(i * 40, 290 + (i % 3) * 8, 40, 80);
    g.globalAlpha = 1;
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }
  const pngUrl = (bytes) => new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(new Blob([bytes], { type: 'image/png' }));
  });

  /* ── Import z innych launcherów: what the launcher finds in CurseForge's and Prism's folders, and a MultiMC folder picked by hand ── */
  const importFound = [
    { token: 'imp1', kind: 'lunar', source: 'Lunar Client', name: 'Lunar 1.21.11', folder: 'p1', mc: '1.21.11', loader: 'fabric', loaderName: 'Fabric', loaderVersion: null, mods: 3, worlds: 5, ask: false, shared: true, problem: null },
    { token: 'imp6', kind: 'badlion', source: 'Badlion Client', name: 'Badlion 1.8.9', folder: '.minecraft', mc: '1.8.9', loader: 'vanilla', loaderName: 'Vanilla', loaderVersion: null, mods: 0, worlds: 5, ask: true, shared: true, problem: null },
    { token: 'imp7', kind: 'dawn', source: 'Dawn', name: 'Dawn PvP', folder: 'dawn-pvp', mc: '1.21.4', loader: 'fabric', loaderName: 'Fabric', loaderVersion: '0.16.10', mods: 12, worlds: 2, ask: false, shared: false, problem: null },
    { token: 'imp2', kind: 'curseforge', source: 'CurseForge', name: 'All the Mods 9', folder: 'All the Mods 9', mc: '1.20.1', loader: 'forge', loaderName: 'Forge', loaderVersion: '47.2.0', mods: 412, worlds: 2, ask: false, shared: false, problem: null },
    { token: 'imp3', kind: 'prism', source: 'Prism Launcher', name: 'Fabulous Fabric', folder: 'Fabulous Fabric', mc: '1.21.1', loader: 'fabric', loaderName: 'Fabric', loaderVersion: '0.16.10', mods: 124, worlds: 3, ask: false, shared: false, problem: null },
    { token: 'imp4', kind: 'prism', source: 'Prism Launcher', name: 'Stary LiteLoader', folder: 'Stary LiteLoader', mc: '1.12.2', loader: null, loaderName: null, loaderVersion: null, mods: 9, worlds: 1, ask: false, shared: false, problem: 'Hammer Launcher nie obsługuje loadera LiteLoader.' },
  ];
  const importPicked = [{ token: 'imp5', kind: 'multimc', source: 'MultiMC', name: 'MultiMC Survival', folder: 'MultiMC Survival', mc: '1.21.1', loader: 'quilt', loaderName: 'Quilt', loaderVersion: '0.27.1', mods: 22, worlds: 4, ask: false, shared: false, problem: null }];
  const importParts = (it) => ({ mods: it.mods ? { size: it.mods * 1.9e6 } : null, config: it.mods ? { size: 3.1e6 } : null, saves: it.worlds ? { size: it.worlds * 0.46 * GB } : null, resourcepacks: { size: 214e6 }, shaderpacks: it.kind === 'prism' ? { size: 38e6 } : null, 'options.txt': { size: 5200 }, 'servers.dat': { size: 900 } });
  // „Z innego klienta”: the places on this computer (the shared .minecraft first), and a folder picked by hand
  const bringPlace = (token, kinds, name, more) => ({ token, kinds, sources: kinds, name, main: false, shared: false, worlds: 0, servers: 0, options: false, resourcepacks: 0, shaderpacks: 0, ...more });
  const bringPlaces = [
    bringPlace('br1', ['official', 'lunar', 'badlion'], null, { main: true, shared: true, worlds: 5, servers: 7, options: true, resourcepacks: 12, shaderpacks: 2 }),
    bringPlace('br2', ['dawn'], 'Dawn PvP', { worlds: 2, servers: 3, options: true }),
    bringPlace('br3', ['modrinth'], 'Fabulously Optimized', { worlds: 1, options: true, shaderpacks: 4 }),
    bringPlace('br4', ['curseforge'], 'All the Mods 9', { worlds: 2, options: true, resourcepacks: 1 }),
  ];
  const bringPicked = [bringPlace('br5', ['folder'], 'Kopia z laptopa', { worlds: 1 })];

  /* ── Szybkie ustawienia gry: options.txt of each instance; window.__goRun(id, on) – that instance's game runs ── */
  const KEYS = { 'key.forward': 'key.keyboard.w', 'key.left': 'key.keyboard.a', 'key.back': 'key.keyboard.s', 'key.right': 'key.keyboard.d', 'key.jump': 'key.keyboard.space', 'key.sneak': 'key.keyboard.left.shift', 'key.sprint': 'key.keyboard.left.control', 'key.inventory': 'key.keyboard.e', 'key.drop': 'key.keyboard.q', 'key.swapOffhand': 'key.keyboard.f', 'key.chat': 'key.keyboard.t', 'key.command': 'key.keyboard.slash', 'key.playerlist': 'key.keyboard.tab', 'key.togglePerspective': 'key.keyboard.f5', 'key.screenshot': 'key.keyboard.f2', 'key.attack': 'key.mouse.left', 'key.use': 'key.mouse.right', 'key.pickItem': 'key.mouse.middle' };
  const quick = new Map();
  const quickOf = (id) => {
    if (!quick.has(id)) quick.set(id, { exists: true, fov: 90, sensitivity: 110, brightness: 65, guiScale: 3, renderDistance: 12, lang: 'pl_pl', keys: { ...KEYS, 'key.sprint': 'key.keyboard.r' }, legacyKeys: false });
    return quick.get(id);
  };
  const goRunning = new Set();
  window.__goRun = (id, on) => {
    if (on) goRunning.add(id);
    else goRunning.delete(id);
    window.__emit('game:state', { instanceId: id, state: on ? 'running' : 'exited', code: 0, playedMs: 1000 });
  };

  // Optymalizacja → „Ulepszenia gry”: what main/extras.js offers (a shorter list), and what is switched on per instance.
  const OPT_EXTRA_GROUPS = [
    { key: 'wyglad', title: 'Wygląd', icon: 'sparkles', text: 'Ładniejszy świat bez shaderów – same ozdoby.' },
    { key: 'dzwiek', title: 'Dźwięk', icon: 'volume', text: 'Kroki, echo i odgłosy otoczenia.' },
    { key: 'wygoda', title: 'Wygoda', icon: 'mouse', text: 'Drobiazgi, które ułatwiają życie – bez grania za Ciebie.' },
  ];
  const OPT_EXTRAS = [
    { slug: 'lambdynamiclights', name: 'LambDynamicLights', group: 'wyglad', why: 'Pochodnia w ręce naprawdę świeci – oświetla jaskinię, zanim ją postawisz.' },
    { slug: 'continuity', name: 'Continuity', group: 'wyglad', why: 'Łączone tekstury: szkło bez ramek i ładniejsze półki z książkami (z paczek tekstur).' },
    { slug: 'bettergrassify', name: 'BetterGrassify', group: 'wyglad', why: 'Trawa i śnieg schodzą po bokach bloków – wzgórza bez pasków ziemi.' },
    { slug: 'fallingleaves', name: 'Falling Leaves', group: 'wyglad', why: 'Z drzew spadają liście w kolorze korony.' },
    { slug: 'not-enough-animations', name: 'Not Enough Animations', group: 'wyglad', why: 'Postać naprawdę je, pije, trzyma mapę i wiosłuje – widać to w F5 i u innych graczy.' },
    { slug: 'distanthorizons', name: 'Distant Horizons', group: 'wyglad', why: 'Daleki teren w uproszczonej wersji – widzisz góry kilka razy dalej niż sięga zwykły zasięg widzenia.', note: 'Tylko mocny komputer: potrzebuje dobrej karty graficznej, kilku GB pamięci i miejsca na dysku.' },
    { slug: 'presence-footsteps', name: 'Presence Footsteps', group: 'dzwiek', why: 'Inny odgłos kroków na trawie, drewnie, kamieniu i w wodzie.' },
    { slug: 'sound-physics-remastered', name: 'Sound Physics Remastered', group: 'dzwiek', why: 'Echo w jaskiniach i dźwięk stłumiony przez ściany – słychać, skąd coś dobiega.', lib: 'Cloth Config API' },
    { slug: 'ambientsounds', name: 'AmbientSounds', group: 'dzwiek', why: 'Odgłosy otoczenia: ptaki w lesie, wiatr w górach, szum morza, krople w jaskiniach.', lib: 'CreativeCore' },
    { slug: 'modmenu', name: 'Mod Menu', group: 'wygoda', why: 'Lista modów w menu gry – ustawienia każdego moda pod jednym przyciskiem.' },
    { slug: 'appleskin', name: 'AppleSkin', group: 'wygoda', why: 'Pokazuje na pasku głodu, ile da jedzenie, które trzymasz.' },
    { slug: 'mouse-tweaks', name: 'Mouse Tweaks', group: 'wygoda', why: 'Przenoszenie przedmiotów przeciąganiem i kółkiem myszy – Ty klikasz, mod nic nie robi sam.' },
    { slug: 'controlify', name: 'Controlify', group: 'wygoda', why: 'Gra na padzie (Xbox, PlayStation, Switch) z wygodnymi menu.', available: false },
    { slug: 'jei', name: 'Just Enough Items', group: 'wygoda', why: 'Receptury i zastosowania każdego przedmiotu pod ręką w ekwipunku.' },
    { slug: 'enchantment-descriptions', name: 'Enchantment Descriptions', group: 'wygoda', why: 'Opis każdego zaklęcia na przedmiocie i książce.', lib: 'Bookshelf' },
    { slug: 'cubes-without-borders', name: 'Cubes Without Borders', group: 'wygoda', why: 'Pełny ekran bez ramki – Alt+Tab do Discorda działa od razu, bez czarnego ekranu.' },
  ];
  const optExtras = new Map([['hammershop', ['modmenu', 'appleskin']]]); // instance id → slugs switched on
  const optBoosts = new Map(); // instance id → what is on of „Słaby komp / laptop” and „Potato graphics”
  const optBoost = (id) => optBoosts.get(id) ?? (optBoosts.set(id, { weak: { on: false, at: null, graphics: null }, potato: { on: false } }), optBoosts.get(id));
  const optExtrasOn = (id) => optExtras.get(id) ?? [];
  const optExtrasPlan = (id) => {
    const i = instances.find((x) => x.id === id) ?? instances[0];
    if (i.loader === 'vanilla') return { supported: false, mods: [], groups: [] };
    const on = optExtrasOn(id);
    const mods = OPT_EXTRAS.map(({ lib, ...m }) => ({ ...m, available: m.available !== false, installed: on.includes(m.slug), on: on.includes(m.slug), version: m.available === false ? null : { number: '1.0.0' }, companions: [] }));
    return { supported: true, mods: [], groups: OPT_EXTRA_GROUPS.map((g) => ({ ...g, mods: mods.filter((m) => m.group === g.key) })) };
  };
  const NET = {
    at: 1, link: { kind: 'wifi', signal: 47, band: '2.4', vpn: false, hotspot: false, known: true },
    router: { ms: 9, jitter: 31, worst: 214, loss: 0.2, sent: 10 }, internet: { ms: 38, jitter: 36, worst: 260, loss: 0.1, sent: 10, ok: true }, dns: { ms: 24, failed: 0, asked: 3 }, speed: { mbps: 21.4, loaded: 96 },
    servers: [{ name: 'Survival z ekipą', address: 'a.pl', own: true, online: true, ms: 44, jitter: 29, worst: 190, loss: 0, sent: 5 }, { name: 'Hypixel', address: 'mc.hypixel.net', own: true, online: true, ms: 121, jitter: 33, worst: 240, loss: 0.2, sent: 5 }, { name: 'Stary serwer', address: 'b.pl', own: true, online: false, ms: null, jitter: 0, worst: null, loss: 0, sent: 0 }],
    computer: { cpu: 0.23, freeMb: 6240, totalMb: 16384 },
  };
  // what „Skaner modów” finds here: the mods of the list are known, one file calls itself Zoomify, one nobody knows
  const verdicts = (items) => ({ at: Date.now(), offline: false, items, counts: Object.fromEntries(['danger', 'changed', 'unknown', 'unchecked', 'known', 'ours'].map((v) => [v, items.filter((i) => i.verdict === v).length])) });
  const scanned = () => verdicts([
    { file: 'Zoomify-2.14.2-modified.jar', enabled: true, title: 'Zoomify', version: '2.14.2', icon: null, verdict: 'changed', signs: [], like: { id: 'zoom', title: 'Zoomify', slug: 'zoomify' }, known: null, allowed: false },
    { file: 'moj-mod-1.0.jar', enabled: true, title: 'Mój mod', version: '1.0', icon: null, verdict: 'unknown', signs: [], like: null, known: null, allowed: false },
    ...installed.map((m) => ({ file: m.file, enabled: m.enabled, title: m.title, version: m.versionNumber ?? null, icon: m.iconUrl ?? null, verdict: 'known', signs: [], like: null, known: {}, allowed: false })),
  ]);
  const changedBy = (res, what, file) => verdicts(res.items.map((i) => (i.file !== file ? i : what === 'off' ? { ...i, enabled: false } : what === 'replace' ? { ...i, verdict: 'known', signs: [] } : { ...i, allowed: true })));
  window.hs = {
    on(ch, fn) {
      if (!listeners.has(ch)) listeners.set(ch, new Set());
      listeners.get(ch).add(fn);
      return () => listeners.get(ch).delete(fn);
    },
    i18n: { ...languageNow(), load: async () => languageNow() },
    pathForFile: (file) => (/\.hammerpack$/i.test(file?.name ?? '') ? `C:\\Users\\Gracz\\Downloads\\${file.name}` : null),
    app: { info: async () => ({ plus: plusStatus(), version: '2.6.0', platform: 'win32', config: { name: 'Hammer Launcher', brand: 'HammerShop', channel: 'stable', website: 'https://hammerclient.com', shopUrl: 'https://hammershop.pl', discordInvite: '', server: { name: '', address: '' } }, root: 'C:\\Users\\Gracz\\AppData\\Roaming\\.hammer-launcher', secureStorage: true, hammerClient: { versions: ['1.21', '1.21.1', '1.21.2', '1.21.3', '1.21.4', '1.21.5', '1.21.6', '1.21.7', '1.21.8', '1.21.9', '1.21.10', '1.21.11', '26.1', '26.1.1', '26.1.2', '26.2', '26.3'], version: '2.2.1', available: true }, background: { tray: true, startWithSystem: true } }), openExternal: async () => true, openFolder: async () => '', gpuSettings: async () => true },
    window: { minimize: async () => {}, maximize: async () => {}, close: async () => {} },
    settings: {
      get: async () => ({ ...settings }),
      set: async (p) => {
        Object.assign(settings, p);
        if ('modUpdateCheck' in p) window.__updates(Boolean(p.modUpdateCheck) && updOn, updMany); // switched off: the badges go at once
        if ('autoUpdate' in p) window.__self(p.autoUpdate && self.status === 'available' ? { status: 'downloading', percent: 0 } : {}); // switched on: an announced update is fetched
        return { ...settings };
      },
    },
    system: { info: async () => ({}) },
    news: {
      feed: async () => (await wait(), feedView()),
      refresh: async () => feedView(),
      closeAlert: async () => {
        if (feed.alert && feed.alert.level !== 'critical') settings.closedAlert = feed.alert.id;
        return feedView();
      },
      seen: async () => (settings.newsSeenAt = Math.max(settings.newsSeenAt, ...feed.news.map((n) => n.at ?? 0))),
    },
    selfUpdate: {
      status: async () => selfState(),
      // „Sprawdź teraz”: a moment of „Sprawdzam…”, then what the preview prepared (window.__selfNext) – else "up to date".
      check: async () => {
        window.__self({ status: 'checking', error: null });
        await gate(250);
        window.__self(window.__selfNext ?? { status: 'idle', upToDate: true, latest: null });
        return selfState();
      },
      download: async () => (window.__self({ status: 'downloading', percent: 0 }), selfState()),
      install: async () => {
        if (self.gameRunning) throw new Error('Najpierw zamknij grę – aktualizacja uruchamia launcher ponownie.');
        window.__installed = (window.__installed ?? 0) + 1;
        return selfState();
      },
      // „Co nowego” after an update: what the preview prepared in window.__whatsNew, until it is closed.
      whatsNew: async () => window.__whatsNew ?? null,
      seen: async () => ((window.__seen = (window.__seen ?? 0) + 1), (window.__whatsNew = null), true),
      update: async () => {
        if (self.gameRunning) throw new Error('Najpierw zamknij grę – aktualizacja uruchamia launcher ponownie.');
        if (self.status === 'ready') window.__installed = (window.__installed ?? 0) + 1;
        else window.__self({ status: 'downloading', percent: 0, latest: self.latest ?? self.required?.version ?? null, error: null });
        return selfState();
      },
    },
    // „Test internetu” (src/main/nettest.js): window.__net = what was measured
    netTest: {
      start: async () => {
        const r = structuredClone(window.__net ?? NET);
        const pace = window.__netPace ?? 250;
        for (const [step, result] of [['link', r.link], ['router', r.router], ['servers', r.servers], ['internet', r.internet], ['speed', r.speed]]) (await wait(pace), window.__emit('nettest:step', { step, result }));
        await wait(pace);
        return r;
      },
    },
    server: { ping: async (address) => (address === 'nowy.example.pl' ? new Promise(() => {}) : (await wait(), PINGS[address] ?? { online: true, latency: 23, version: '1.21.4', players: { online: 137, max: 500 } })) },
    accounts: { list: async () => (window.__noAccount ? [] : accounts.map((a) => ({ ...a, skinUrl: skinLib.find((x) => x.id === wardrobe.worn)?.dataUrl ?? null }))), login: async () => accounts[0], remove: async () => true, select: async () => true },
    versions: {
      minecraft: async () => ['26.3', '26.2', '26.1.2', '26.1.1', '26.1', '1.21.11', '1.21.10', '1.21.8', '1.21.4', '1.21.3', '1.21.1', '1.21', '1.20.6', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5', '1.12.2', '1.8.9'].map((id) => ({ id, type: 'release' })),
      loaders: async (l) => (l === 'vanilla' ? [] : [{ version: '0.16.10', stable: true }, { version: '0.16.9', stable: true }, { version: '0.16.8', stable: true }]),
    },
    instances: { list: async () => instances.map((i) => ({ ...i })), ensureDefault: async () => null, create: async (d) => (instances.push({ id: `nowa-${instances.length}`, playTimeMs: 0, lastPlayed: null, createdAt: Date.now(), ...d }), { ...instances.at(-1) }), update: async (id, p) => Object.assign(instances.find((i) => i.id === id), p), remove: async () => true, duplicate: async () => ({}), repair: async () => ({}), select: async () => true, newer: async (id) => (id === instances[0]?.id && instances[0].mcVersion !== '26.3' && !instances[0].newerDismissed ? { current: instances[0].mcVersion, newest: '26.3' } : null), moveToNewest: async (id) => (Object.assign(instances.find((i) => i.id === id), { mcVersion: '26.3' }), { to: '26.3', from: '1.21.1', backups: 1 }), dismissNewer: async (id, v) => (Object.assign(instances.find((i) => i.id === id), { newerDismissed: v }), true) },
    game: { launch: async () => new Promise(() => {}), stop: async (id) => (benchNow?.id === id && window.__benchDone(false), true), logs: async () => LOG.map((line) => ({ line })), running: async () => [] },
    content: {
      list: async (id, type) => (type === 'mod' ? installed.map((x) => ({ ...x })) : []),
      identify: async () => 0,
      toggle: async () => true,
      remove: async () => true,
      install: async () => ({ installed: ['x'], skipped: [], warnings: [] }),
      import: async () => [],
    },
    // „Skaner modów” (src/main/modscan.js): window.__modscan = another answer, window.__risk = what stands in the way of a start
    modScan: {
      scan: async (id) => {
        for (const [n, m] of installed.entries()) (window.__emit('task:progress', { instanceId: id, scope: 'modscan', done: n, total: installed.length, label: m.title }), await wait(25));
        window.__emit('task:progress', { instanceId: id, scope: 'modscan', done: 1, total: 1, label: 'Porównuję z Modrinth…' });
        return structuredClone(window.__modscan ?? scanned());
      },
      last: async () => null,
      before: async () => window.__risk ?? [],
      ...Object.fromEntries(['allow', 'off', 'replace'].map((what) => [what, async (id, file) => (await wait(60), (window.__modscanned ??= []).push([what, file]), window.__modscan && (window.__modscan = changedBy(window.__modscan, what, file)), what === 'replace' ? { title: 'Zoomify', warnings: [] } : true)])),
    },
    // „Klipy z gry” (src/main/clips.js): window.__clips = the videos of the folder
    clips: {
      list: async () => (await wait(80), (window.__clips ?? []).map((c) => ({ ...c }))),
      status: async () => ({ available: true, on: settings.clips.on, recording: false, games: 0, error: window.__clipsBroke ?? null }),
      show: async (file) => (window.__clipShown = file, true), play: async (file) => (window.__clipPlayed = file, true), folder: async () => (window.__clipShown = 'folder', true),
      remove: async (file) => ((window.__clips = window.__clips.filter((c) => c.file !== file)), true),
      // „Montaż”: the real clipedit.js behind it, on real files (scripts/preview-clips.js)
      montage: Object.fromEntries(['open', 'read', 'save', 'pick', 'music', 'start', 'write', 'done', 'cancel'].map((name) => [name, (...a) => window.__montage(name, a)])),
    },
    benchmark: {
      info: async (id) => (await wait(120), { ...benchInfo(id), running: benchNow?.id === id }),
      start: async (id, opts) => {
        benchNow = { id, world: opts.world, worldName: opts.worldName, seconds: opts.seconds, tune: opts.tune ?? null };
        await wait(200);
        window.__emit('game:state', { instanceId: id, state: 'starting', benchmark: true });
        return { ok: true, memoryMb: 4096, benchmark: true };
      },
      running: async () => (benchNow ? [benchNow.id] : []),
      undoTuning: async (id) => (await wait(120), tunedOf.set(id, { ...tunedOf.get(id), undone: true }), { back: 4 }),
    },
    play: { summary: async () => summary, dismiss: async () => ((summary = null), true) },
    updates: {
      status: async () => updStatus(),
      list: async (id) => (updOn ? (updFound[id] ?? []).map((u) => ({ ...u, latest: { ...u.latest } })) : []),
      check: async (id) => (await wait(200), (updFound[id] ?? []).map((u) => ({ ...u, latest: { ...u.latest } }))),
      apply: async (id, items) => {
        window.__emit('task:progress', { scope: 'updates', label: `Aktualizacja: ${items[0].title}`, done: 0, total: items.length });
        await wait(350);
        window.__emit('task:progress', { scope: 'updates', label: `Aktualizacja: ${items.at(-1).title}`, done: 1, total: 1 });
        const entries = [];
        for (const item of items) {
          const mod = installed.find((x) => x.file === item.file);
          const next = item.file.replace(item.current.replace(/^mc[\d.]+-/, ''), item.latest.versionNumber.replace(/^mc[\d.]+-/, ''));
          entries.push({ type: item.type, title: item.title, old: { file: item.file, versionNumber: item.current }, new: { file: next, versionNumber: item.latest.versionNumber }, state: 'done' });
          if (mod) Object.assign(mod, { file: next, versionNumber: item.latest.versionNumber });
          updFound[id] = (updFound[id] ?? []).filter((u) => u.file !== item.file);
        }
        updPoints.unshift({ id: `2026-11-11_14-0${5 + updPoints.length}-33`, createdAt: Date.now(), interrupted: false, entries });
        updPoints.splice(3);
        window.__emit('updates:status', updStatus());
        return { point: updPoints[0].id, updated: items.map((u) => ({ type: u.type, file: u.file, title: u.title, from: u.current, to: u.latest.versionNumber })), failed: [] };
      },
      undo: async (id) => {
        await wait(250);
        const point = updPoints.shift();
        for (const e of point.entries) {
          const mod = installed.find((x) => x.file === e.new.file);
          if (mod) Object.assign(mod, { file: e.old.file, versionNumber: e.old.versionNumber });
        }
        return { point: point.id, restored: point.entries.filter((e) => e.state === 'done').map((e) => ({ type: e.type, title: e.title, from: e.new.versionNumber, to: e.old.versionNumber })) };
      },
      points: async (id) => (id === 'hammershop' ? updPoints.map((p) => ({ ...p, entries: p.entries.map((e) => ({ ...e })) })) : []),
    },
    modrinth: {
      search: async ({ type }) => (await wait(80), type === 'modpack' ? { hits: [hit(['Fabulously Optimized', 'robotkoer', 'Najlepsza paczka na FPS – wygląda jak vanilla, działa dużo szybciej.', 9.1e6, 3100, 'FO', '#6dd3ff', '#2563eb', ['optimization']], 0), hit(['Cobblemon Official', 'Cobblemon', 'Oficjalna paczka Cobblemon z kompletem modów.', 4.2e6, 2500, 'Co', '#ff9fb2', '#c2185b', ['adventure']], 1)], total_hits: 2 } : { hits: MODS.map(hit), total_hits: 18432 }),
      project: async (id) => ({ id, body: '## Co robi?\nTen mod znacząco poprawia wydajność gry – zwykle wyraźnie więcej FPS.\n\n## Funkcje\n- szybszy rendering chunków\n- mniej zużytej pamięci\n- działa z Iris (shadery)\n\nDziała z większością innych modów i nie zmienia wyglądu gry.', gallery: [] }),
      versions: async () => [
        { id: 'v1', version_number: 'mc1.21.4-0.6.5', version_type: 'release', loaders: ['fabric', 'quilt'], date_published: new Date(now - 4 * 864e5).toISOString() },
        { id: 'v2', version_number: 'mc1.21.4-0.6.4', version_type: 'release', loaders: ['fabric'], date_published: new Date(now - 19 * 864e5).toISOString() },
        { id: 'v3', version_number: 'mc1.21.4-0.6.5-beta.2', version_type: 'beta', loaders: ['fabric'], date_published: new Date(now - 26 * 864e5).toISOString() },
      ],
      categories: async () => ['adventure', 'decoration', 'economy', 'equipment', 'food', 'game-mechanics', 'library', 'magic', 'mobs', 'optimization', 'storage', 'technology', 'transportation', 'utility', 'worldgen'].map((name) => ({ name, project_type: 'mod', header: 'categories' })),
    },
    modpacks: { install: async () => ({}), import: async () => null },
    community: {
      discord: async () => (await wait(), { code: 'hammershop', url: 'https://discord.gg/hammershop', name: 'HammerShop', description: null, iconUrl: logo('H', '#ffc27e', '#ff8a2b'), bannerUrl: null, members: 1284, online: 213, live: true }),
      shop: async () => (await wait(), { url: 'https://hammershop.pl', currency: 'PLN', products: [
        { id: '1', name: 'Ranga VIP', category: 'Rangi', description: 'Kolorowy nick, /kit vip, prefiks na czacie i dostęp do strefy VIP.', price: 19.99, image: shopArt('VIP', '#ffb36b', '#c2410c'), instant: true },
        { id: '2', name: 'Ranga SVIP', category: 'Rangi', description: 'Wszystko z VIP + /fly w lobby, 2× więcej domów i własne cząsteczki.', price: 39.99, image: shopArt('SVIP', '#c4b5fd', '#6d28d9'), instant: true },
        { id: '3', name: 'Plugin: Hammer Auctions', category: 'Pluginy', description: 'Dom aukcyjny z GUI, podatkami i historią – gotowy w 5 minut.', price: 49.0, image: shopArt('PLUG', '#86efac', '#15803d'), instant: true },
        { id: '4', name: 'Konfiguracja serwera', category: 'Usługi', description: 'Postawimy i zoptymalizujemy Twój serwer Paper/Velocity.', price: 149.0, image: shopArt('SETUP', '#7dd3fc', '#0369a1'), instant: false },
      ] }),
    },
    gallery: {
      list: async (id) => [...edited.map((x) => ({ ...x })), ...SHOTS.map((x) => ({ instanceId: x.instanceId, instanceName: instances.find((i) => i.id === x.instanceId).name, file: x.file, url: scene(x.c1, x.c2, x.label), size: 2.1e6, takenAt: x.takenAt }))].filter((x) => !id || x.instanceId === id),
      remove: async () => true, copy: async () => true, show: async () => true,
      read: async (id, file) => (await wait(150), shotBytes(edited.some((x) => x.file === file) ? SHOTS[0].file : file)),
      saveEdit: async (id, file, bytes) => {
        await wait(200);
        const base = `${file.replace(/\.(png|jpe?g)$/i, '').replace(/-edytowany( \(\d+\))?$/, '')}-edytowany`;
        let name = `${base}.png`;
        for (let n = 2; edited.some((x) => x.file === name); n += 1) name = `${base} (${n}).png`;
        const entry = { instanceId: id, instanceName: instances.find((i) => i.id === id).name, file: name, url: await pngUrl(bytes), size: bytes.length, takenAt: Date.now() };
        edited.unshift(entry);
        window.__savedEdit = { file: name, size: bytes.length, png: bytes[0] === 0x89 && bytes[1] === 0x50 };
        return { ...entry };
      },
      // „Udostępnij link”: window.__noShare = no host configured, window.__shareFails = the host does not answer.
      shareInfo: async () => (window.__noShare ? { available: false, hours: null, service: null, ask: true } : { available: true, hours: 72, service: 'litterbox.catbox.moe', ask: settings.screenshotShareAsk !== false }),
      share: async (id, file, opts) => {
        if (settings.screenshotShareAsk !== false && opts?.agreed !== true) throw new Error('Najpierw potwierdź, że zrzut ekranu może zostać wysłany do zewnętrznego serwisu.');
        if (opts?.remember) settings.screenshotShareAsk = false;
        await gate(250);
        if (window.__shareFails) throw new Error('Nie udało się wysłać zrzutu ekranu – serwis nie odpowiada. Sprawdź internet i spróbuj ponownie za chwilę.');
        return { url: 'https://litter.catbox.moe/k3x9wq.png', hours: 72, expiresAt: Date.now() + 72 * 3600e3 };
      },
    },
    optimizer: {
      // „Słaby komp / laptop” and „Potato graphics” (src/main/maxfps.js) – what the services answer
      boost: async (id, opts) => {
        await wait(250);
        const b = optBoost(id);
        const out = { done: [], warnings: [] };
        if (opts?.weak === true) {
          b.weak = { on: true, at: Date.now(), graphics: 'mode' };
          instances.find((x) => x.id === id).memoryMb = 3072;
          out.done.push('weak-on');
          out.summary = {
            mods: {
              added: [
                { slug: 'modernfix', name: 'ModernFix', why: 'Szybsze uruchamianie i mniej zużytej pamięci.', tier: 'core' },
                { slug: 'entityculling', name: 'Entity Culling', why: 'Nie rysuje mobów i skrzyń, których nie widać.', tier: 'core' },
                { slug: 'scalablelux', name: 'ScalableLux', why: 'Szybszy silnik światła – płynniejsze ładowanie nowych terenów.', tier: 'turbo' },
                { slug: 'renderscale', name: 'RenderScale', why: 'Świat rysowany w mniejszej rozdzielczości, a HUD i napisy w pełnej – największa ulga dla słabej karty graficznej.', tier: 'weak' },
              ],
              already: 4, missing: [], failed: [], installed: ['ModernFix', 'Entity Culling', 'ScalableLux', 'RenderScale', 'Cloth Config API'], switchedOn: [], leftOut: [],
            },
            extrasOff: ['LambDynamicLights'], shaders: true, memoryMb: 3072, memoryWas: null, renderScale: 0.75, turboMode: true, health: { conflicts: [], warnings: [] },
          };
        }
        if (opts?.weak === false && b.weak.on) {
          b.weak = { on: false, at: null, graphics: null };
          instances.find((x) => x.id === id).memoryMb = null;
          out.done.push('weak-off');
          out.undo = { modsOff: ['ModernFix', 'Entity Culling', 'ScalableLux', 'RenderScale'], extrasOn: ['LambDynamicLights'], shaders: true, graphics: true, memoryMb: null, problems: [] };
        }
        if (typeof opts?.potato === 'boolean') {
          b.potato = { on: opts.potato };
          out.done.push(opts.potato ? 'potato-on' : 'potato-off');
          if (opts.potato) out.potatoLater = false;
        }
        return { ...out, status: b };
      },
      info: async (id) => {
        const i = instances.find((x) => x.id === id) ?? instances[0];
        const major = /^26/.test(i.mcVersion) ? 25 : /^1\.(21|20\.[5-9])/.test(i.mcVersion) ? 21 : /^1\.(1[89]|20)/.test(i.mcVersion) ? 17 : 8;
        const g1 = ['-XX:+IgnoreUnrecognizedVMOptions', '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-XX:+UseG1GC', '-XX:+ParallelRefProcEnabled', '-XX:MaxGCPauseMillis=37', '-XX:+UnlockExperimentalVMOptions', '-XX:+UnlockDiagnosticVMOptions', '-XX:+DisableExplicitGC', '-XX:G1NewSizePercent=23', '-XX:G1MaxNewSizePercent=40', '-XX:G1HeapRegionSize=16M', '-XX:G1ReservePercent=20', '-XX:G1HeapWastePercent=5', '-XX:G1MixedGCCountTarget=3', '-XX:InitiatingHeapOccupancyPercent=20', '-XX:G1MixedGCLiveThresholdPercent=90', '-XX:SurvivorRatio=32', '-XX:MaxTenuringThreshold=1', '-XX:+PerfDisableSharedMem', '-XX:+UseStringDeduplication', '-XX:+UseFastUnorderedTimeStamps', '-XX:+OmitStackTraceInFastThrow', '-XX:-DontCompileHugeMethods', '-XX:MaxNodeLimit=240000', '-XX:NodeLimitFudgeFactor=8000'];
        const zgc = ['-XX:+IgnoreUnrecognizedVMOptions', '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-XX:+UseZGC', '-XX:+ZGenerational', '-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem', '-XX:+OmitStackTraceInFastThrow'];
        return {
          system: { platform: 'win32', totalMem: 16 * GB, freeMem: 7.4 * GB, cpuModel: 'AMD Ryzen 5 5600X 6-Core Processor', cpuCores: 12, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', gpus: ['NVIDIA GeForce RTX 3060'], refreshHz: 144 },
          modCount: 14 + optExtrasOn(i.id).length,
          // „Stan tej instancji” and „Do sprawdzenia” (a step sets window.__optHealth to show problems)
          current: { graphics: window.__optGraphics ?? null, untouched: !window.__optGraphics },
          boost: { ...optBoost(i.id), tunes: benchInfo(i.id).tunes, advised: Boolean(window.__optWeakPc), memoryMb: 3072 },
          guard: benchInfo(i.id).tunes,
          tuned: benchInfo(i.id).tuned,
          health: i.loader === 'vanilla' ? { conflicts: [], warnings: [] } : (window.__optHealth ?? { conflicts: [], warnings: [] }),
          recommendation: {
            memoryMb: 4096, jvmPreset: 'recommended', optionsPreset: 'balanced', turbo: true, gpuClass: 'highend',
            reasons: [
              { key: 'memory', title: 'Pamięć: 4 GB', text: 'Masz 16 GB pamięci i 14 modów w instancji. Gra dostanie 4 GB – nigdy więcej niż połowę, bo system, Discord i przeglądarka też jej potrzebują, a zbyt duża pamięć spowalnia Javę.' },
              major >= 21
                ? { key: 'jvm', title: 'Flagi Javy: zalecane (ZGC)', text: `Twój procesor ma 12 wątków, a gra dostaje 4 GB pamięci – ZGC sprząta ją w tle, więc gra się przy tym nie zatrzymuje. Ta instancja działa na Javie ${major}.` }
                : { key: 'jvm', title: 'Flagi Javy: zalecane (G1GC)', text: `Dostrojony G1GC: krótkie przerwy na sprzątanie pamięci. Flagi są dobrane do Javy ${major}, na której działa ta instancja.` },
              { key: 'options', title: 'Grafika: Zrównoważony', text: 'Twój komputer spokojnie uciągnie ładną grafikę przy wysokim FPS. Limit klatek: 144 FPS – tyle pokazuje Twój monitor (144 Hz), więcej tylko grzałoby komputer.' },
              { key: 'mods', title: 'Mody: zestaw podstawowy', text: 'Sprawdzone mody, bezpieczne dla każdego komputera. Twój procesor ma 12 wątków, więc możesz też włączyć dodatki Turbo (przełącznik przy liście modów) – szybciej wczytują świat.' },
            ],
          },
          drawApi: window.__drawApi ?? null, // („Silnik grafiki”: Minecraft 26.2 and newer)
          presets: { low: 'Słaby komputer', fps: 'Maks. FPS', balanced: 'Zrównoważony', quality: 'Jakość' },
          maxFps: { low: 120, fps: 260, balanced: 144, quality: 260 },
          java: { major, known: true, own: false, zgc: major >= 21 },
          jvm: { memoryMb: optBoost(i.id).weak.on ? 3072 : 4096, zgcMinMb: 4096, zgcRuns: major >= 21 ? 'zgc' : 'g1', runs: major >= 21 ? 'zgc' : 'g1', flags: { recommended: major >= 21 ? zgc : g1, g1: major >= 25 ? [...g1, '-XX:+UseCompactObjectHeaders'] : g1, zgc, vanilla: g1.slice(0, 3) }, initialMb: { recommended: 4096, g1: 4096, zgc: 4096, vanilla: null } },
        };
      },
      plan: async (id, opts) => (await wait(), opts?.extras ? optExtrasPlan(id) : { supported: true, mods: [
        { slug: 'sodium', name: 'Sodium', why: 'Nowy silnik renderowania – zwykle wyraźnie więcej FPS.', tier: 'core', available: true, installed: true, version: { number: '0.6.5' } },
        { slug: 'lithium', name: 'Lithium', why: 'Szybsza logika gry: moby, fizyka, redstone.', tier: 'core', available: true, installed: true, version: { number: '0.14.3' } },
        { slug: 'ferrite-core', name: 'FerriteCore', why: 'Gra zużywa mniej pamięci RAM.', tier: 'core', available: true, installed: true, version: { number: '7.1.1' } },
        { slug: 'modernfix', name: 'ModernFix', why: 'Szybsze uruchamianie i mniej zużytej pamięci.', tier: 'core', available: true, installed: false, version: { number: '5.20.2' } },
        { slug: 'entityculling', name: 'Entity Culling', why: 'Nie rysuje mobów i skrzyń, których nie widać.', tier: 'core', available: true, installed: false, version: { number: '1.7.3' } },
        { slug: 'immediatelyfast', name: 'ImmediatelyFast', why: 'Szybsze rysowanie tekstu, map i interfejsu.', tier: 'core', available: true, installed: false, version: { number: '1.3.4' } },
        { slug: 'better-block-entities', name: 'Better Block Entities', why: 'Skrzynie, shulkery, łóżka i znaki rysowane jak zwykłe bloki – dużo więcej FPS w bazach pełnych skrzyń.', tier: 'core', available: true, installed: false, version: { number: '1.4.1' } },
        { slug: 'particle-core', name: 'Particle Core', why: 'Nie liczy i nie rysuje cząsteczek, których nie widać – mniej przycięć przy farmach, wybuchach i w walce.', tier: 'core', available: true, installed: false, version: { number: '0.3.3' } },
        { slug: 'dynamic-fps', name: 'Dynamic FPS', why: 'Mniej FPS w tle – laptop się nie grzeje, gdy grasz w innym oknie.', tier: 'core', available: true, installed: false, version: { number: '3.8.0' } },
        { slug: 'krypton', name: 'Krypton', why: 'Lżejsza obsługa sieci na serwerach.', tier: 'core', available: false, installed: false, version: null },
        ...(opts?.turbo ? [
          { slug: 'c2me-fabric', name: 'C2ME', why: 'Generuje i wczytuje chunki na wielu rdzeniach procesora naraz.', tier: 'turbo', available: true, installed: false, version: { number: '0.4.0-alpha.0.30+1.21.1' } },
          { slug: 'scalablelux', name: 'ScalableLux', why: 'Szybszy silnik światła – płynniejsze ładowanie nowych terenów.', tier: 'turbo', available: true, installed: false, version: { number: '0.3.0' } },
          { slug: 'ksyxis', name: 'Ksyxis', why: 'Świat otwiera się szybciej – gra nie czeka na chunki wokół spawnu.', tier: 'turbo', available: true, installed: true, version: { number: '1.4.6' } },
          { slug: 'asyncparticles', name: 'AsyncParticles', why: 'Cząsteczki liczone na innych rdzeniach procesora – FPS nie spada przy wielkich wybuchach i farmach.', tier: 'turbo', available: true, installed: false, version: { number: '21.1.4' } },
          { slug: 'fastquit', name: 'FastQuit', why: 'Wychodzisz ze świata od razu – zapis kończy się w tle.', tier: 'turbo', available: true, installed: false, version: { number: '3.0.0' } },
        ] : []),
        ...(opts?.weak ? [{ slug: 'renderscale', name: 'RenderScale', why: 'Świat rysowany w mniejszej rozdzielczości, a HUD i napisy w pełnej – największa ulga dla słabej karty graficznej.', tier: 'weak', available: true, installed: true, version: { number: '1.2' } }] : []),
        ...(opts?.shaders ? [{ slug: 'iris', name: 'Iris Shaders', why: 'Shadery na Sodium – ładniejsza grafika, gdy masz mocny komputer.', tier: 'shaders', available: true, installed: false, version: { number: '1.8.8' } }] : []),
      ] }),
      apply: async (id, opts) => {
        await wait(200);
        if (opts?.engine) return { drawApi: (window.__drawApi = { value: opts.engine, picked: null }) };
        // „Ulepszenia gry”: a switch → the mod goes in (with its library) or its file is switched off.
        if (opts?.extras) {
          const on = optExtrasOn(id);
          const names = (list) => (list ?? []).map((slug) => OPT_EXTRAS.find((m) => m.slug === slug)).filter(Boolean);
          const added = names(opts.extras.on).filter((m) => m.available !== false && !on.includes(m.slug));
          const removed = names(opts.extras.off).filter((m) => on.includes(m.slug));
          optExtras.set(id, [...on.filter((slug) => !removed.some((m) => m.slug === slug)), ...added.map((m) => m.slug)]);
          return { installed: added.flatMap((m) => [m.name, ...(m.lib ? [m.lib] : [])]), skipped: [], warnings: [], missing: [], failed: [], added: added.map((m) => ({ slug: m.slug, name: m.name, why: m.why, tier: 'extra' })), enabled: [], disabled: removed.map((m) => m.name), later: false };
        }
        // „Napraw”: the files of the findings get switched off.
        if (opts?.fix) {
          const health = window.__optHealth ?? { conflicts: [], warnings: [] };
          const all = opts.fix.includes('*');
          const fixed = health.conflicts.filter((c) => all || opts.fix.includes(c.key));
          window.__optHealth = { ...health, conflicts: health.conflicts.filter((c) => !fixed.includes(c)) };
          return { fixed: fixed.map((c) => ({ key: c.key, title: c.title, names: c.names })), later: false };
        }
        if (opts?.optionsPreset) window.__optGraphics = opts.optionsPreset;
        const added = opts?.mods
          ? [
              { slug: 'modernfix', name: 'ModernFix', why: 'Szybsze uruchamianie i mniej zużytej pamięci.', tier: 'core' },
              { slug: 'entityculling', name: 'Entity Culling', why: 'Nie rysuje mobów i skrzyń, których nie widać.', tier: 'core' },
              { slug: 'immediatelyfast', name: 'ImmediatelyFast', why: 'Szybsze rysowanie tekstu, map i interfejsu.', tier: 'core' },
              { slug: 'dynamic-fps', name: 'Dynamic FPS', why: 'Mniej FPS w tle – laptop się nie grzeje, gdy grasz w innym oknie.', tier: 'core' },
              ...(opts.turbo ? [{ slug: 'c2me-fabric', name: 'C2ME', why: 'Generuje i wczytuje chunki na wielu rdzeniach procesora naraz.', tier: 'turbo' }, { slug: 'scalablelux', name: 'ScalableLux', why: 'Szybszy silnik światła – płynniejsze ładowanie nowych terenów.', tier: 'turbo' }] : []),
            ]
          : [];
        const installed = [...added.map((m) => m.name), ...(added.length ? ['Fabric API'] : [])];
        return {
          installed, skipped: ['Sodium', 'Lithium', 'FerriteCore'], warnings: [], missing: opts?.mods ? ['Krypton'] : [], added,
          summary: { mods: opts?.mods ? { installed, already: 3, missing: ['Krypton'], added, failed: [] } : null, modCount: 14 + installed.length, memoryMb: 4096, memoryAuto: true, jvmPreset: 'recommended', javaMajor: 21, optionsPreset: opts?.optionsPreset ? { key: opts.optionsPreset, label: { low: 'Słaby komputer', fps: 'Maks. FPS', balanced: 'Zrównoważony', quality: 'Jakość' }[opts.optionsPreset], maxFps: { low: 120, fps: 260, balanced: 144, quality: 260 }[opts.optionsPreset], vsync: opts.optionsPreset === 'quality', later: false } : null, priority: 'above_normal', turbo: Boolean(opts?.turbo), shaders: Boolean(opts?.shaders), health: window.__optHealth ?? { conflicts: [], warnings: [] } },
        };
      },
    },
    // „Shadery dopasowane do komputera”: the RTX 3060 of the preview → Complementary Reimagined (src/main/shaders.js).
    shaders: (() => {
      const packs = [
        { slug: 'makeup-ultra-fast-shaders', name: 'MakeUp – Ultra Fast', tier: 'light', why: 'Najlżejsza z tych paczek – każdy efekt (cienie, chmury, odbicia) można wyłączyć.', version: '9.4c', file: 'MakeUp-UltraFast-9.4c.zip' },
        { slug: 'complementary-reimagined', name: 'Complementary Reimagined', tier: 'medium', why: 'Najpopularniejsza paczka: wygląda jak Minecraft, tylko ładniej. Ma profile od „Potato” do „Ultra”.', version: 'r5.5.1', file: 'ComplementaryReimagined_r5.5.1.zip' },
        { slug: 'bsl-shaders', name: 'BSL Shaders', tier: 'medium', why: 'Klasyka: jasne, kolorowe światło i miękkie cienie.', version: 'v10.0', file: 'BSL_v10.0.zip' },
        { slug: 'photon-shader', name: 'Photon', tier: 'heavy', why: 'Półrealistyczne niebo, chmury, mgła i światło.', version: 'v1.2a', file: 'photon_v1.2a.zip' },
        { slug: 'solas-shader', name: 'Solas', tier: 'heavy', why: 'Baśniowy styl z kolorowym światłem.', version: 'v3.4', file: 'Solas_v3.4.zip' },
      ];
      const set = {}; // instance id → { slug, enabled }
      const have = new Set(); // packs in shaderpacks/
      let iris = false;
      const current = (id) => {
        const p = packs.find((x) => x.slug === set[id]?.slug);
        return p ? { file: p.file, title: p.name, slug: p.slug, enabled: set[id].enabled, present: true, removable: true } : null;
      };
      const loaderNote = { vanilla: 'Shadery potrzebują moda Iris, a on działa z loaderem Fabric, Quilt albo NeoForge. Zmień loader instancji, żeby je włączyć.', forge: 'Iris nie działa z Forge – shadery jednym kliknięciem działają w instancjach Fabric, Quilt i NeoForge. Na Forge shadery daje mod Oculus (Mody → Zestawy → Shadery), a paczkę wybiera się wtedy w grze.' };
      return {
        info: async (id) => {
          await wait(120);
          const i = instances.find((x) => x.id === id) ?? instances[0];
          const base = { suggestion: { tier: 'medium', pack: 'complementary-reimagined', card: 'NVIDIA GeForce RTX 3060', kind: 'highend', apple: false, why: 'Karta dedykowana – to dobry poziom na popularne, dobrze zoptymalizowane paczki.' }, tiers: [{ key: 'light', label: 'Lekkie' }, { key: 'medium', label: 'Średnie' }, { key: 'heavy', label: 'Ciężkie' }], packs: [], iris: null, current: null };
          if (loaderNote[i.loader]) return { ...base, supported: false, reason: 'loader', note: loaderNote[i.loader] };
          return { ...base, supported: true, reason: null, note: null, iris: { installed: iris, version: '1.8.8+1.21.1' }, packs: packs.map(({ file, ...p }) => ({ ...p, available: true, error: false, installed: have.has(p.slug), blocked: null })), current: current(id) };
        },
        apply: async (id, opts) => {
          await wait(300);
          const p = packs.find((x) => x.slug === opts?.slug);
          const installed = iris ? [] : ['Iris Shaders', 'Sodium'];
          iris = true;
          have.add(p.slug);
          set[id] = { slug: p.slug, enabled: true };
          return { pack: { slug: p.slug, name: p.name, file: p.file, version: p.version }, installed, skipped: [], warnings: [] };
        },
        enable: async (id, on) => {
          if (on && !set[id]) throw new Error('Najpierw wybierz paczkę shaderów i kliknij „Zainstaluj i włącz”.');
          if (set[id]) set[id].enabled = Boolean(on);
          return current(id);
        },
        remove: async (id) => {
          const c = current(id);
          have.delete(c.slug);
          delete set[id];
          return { title: c.title, file: c.file };
        },
      };
    })(),
    servers: {
      list: async (id) => (await wait(), serverList(id)),
      official: async () => ({ available: true }),
      importOfficial: async () => {
        const before = servers.length;
        for (const s of [{ name: 'Hypixel', address: 'mc.hypixel.net' }, { name: 'CraftMC', address: 'craftmc.pl' }]) if (!servers.some((x) => x.address === s.address)) servers.push(s);
        return { added: servers.length - before, skipped: 2 - (servers.length - before), servers: serverList() };
      },
      add: async (id, d) => (servers.push({ name: d.name || d.address, address: d.address }), serverList()),
      update: async (id, index, d) => (Object.assign(servers[index], { name: d.name || d.address, address: d.address }), serverList()),
      remove: async (id, index) => (servers.splice(index, 1), serverList()),
      move: async (id, from, to) => (servers.splice(to, 0, ...servers.splice(from, 1)), serverList()),
    },
    worlds: {
      list: async (id) => (await wait(), id === 'hammershop' ? worlds.map((w) => ({ ...w, previous: previousVersion(w.folder) })) : []),
      rename: async (id, folder, name) => Object.assign(worlds.find((w) => w.folder === folder), { name }),
      remove: async (id, folder) => (worlds.splice(worlds.findIndex((w) => w.folder === folder), 1), true),
      open: async () => '',
      backup: async (id, folder) => (await wait(300), backups.unshift({ file: `${folder}-2026-11-10_18-05.zip`, size: 702e6, createdAt: Date.now(), world: folder }), backups[0]),
      backups: async (id) => (id === 'hammershop' ? backups.map((b) => ({ ...b })) : []),
      restore: async (id, file) => ({ folder: `${backups.find((b) => b.file === file).world} (2)` }),
      removeBackup: async (id, file) => (backups.splice(backups.findIndex((b) => b.file === file), 1), true),
      // Kopia zapasowa światów: the backup goes in place of the world; the state before becomes a backup („Cofnij”).
      restoreInPlace: async (id, folder, file) => {
        const from = backups.find((b) => b.file === file);
        if (!from.safety && !plus.active) throw new Error('Przywracanie wcześniejszej wersji świata to funkcja Hammer+. Włączysz go w Sklepie → „Hammer+ i młotki”: kupisz go tam albo wpiszesz kod w „Mam kod”.');
        const label = `Przywracanie świata: ${folder}`;
        window.__emit('task:progress', { label, done: 0.4, total: 1 });
        await wait(400);
        window.__emit('task:progress', { label, done: 1, total: 1 });
        const at = Date.now();
        const safety = { file: `${folder}-${fileStamp(at)}-przed-przywroceniem${backups.some((b) => b.file === `${folder}-${fileStamp(at)}-przed-przywroceniem.zip`) ? ' (2)' : ''}.zip`, size: 706e6, createdAt: at, world: folder, auto: false, safety: true };
        backups.unshift(safety);
        return { folder, safety: { file: safety.file, size: safety.size, createdAt: at }, from: { file, createdAt: from.createdAt } };
      },
    },
    official: {
      info: async () => ({ available: true, options: true }),
      importOptions: async () => (await wait(150), { backup: 'options.txt.przed-importem', lines: 142 }),
    },
    bring: {
      list: async () => (await wait(200), structuredClone(window.__bringNone ? [] : bringPlaces)),
      pick: async () => (await wait(150), structuredClone(window.__bringPickNone ? [] : bringPicked)),
      worlds: async (id, token) => (await wait(120), token === 'br1' ? officialWorlds.map((w) => ({ ...w })) : officialWorlds.slice(0, [...bringPlaces, ...bringPicked].find((p) => p.token === token).worlds).map((w) => ({ ...w, newer: false }))),
      take: async (id, token, what) => {
        const copied = [];
        for (const [n, folder] of what.worlds.entries()) {
          const w = officialWorlds.find((x) => x.folder === folder);
          const label = `Kopiowanie świata: ${folder}${what.worlds.length > 1 ? ` (${n + 1}/${what.worlds.length})` : ''}`;
          window.__emit('task:progress', { scope: 'bring', label, done: w.size * 0.37, total: w.size });
          await gate();
          window.__emit('task:progress', { scope: 'bring', label, done: 1, total: 1 });
          const taken = worlds.some((x) => x.folder === folder);
          worlds.unshift({ ...w, folder: taken ? `${folder} (2)` : folder, lastPlayed: w.lastPlayed });
          copied.push({ source: folder, folder: taken ? `${folder} (2)` : folder, files: 412, size: w.size });
        }
        return { copied, failed: [], options: what.options ? { backup: 'options.txt.przed-importem' } : null, servers: what.servers ? { found: true, added: 2, skipped: 5 } : null, packs: what.resourcepacks || what.shaderpacks ? { copied: 12, skipped: 0 } : null, errors: [] };
      },
    },
    share: {
      export: async (id, opts) => (await wait(200), recipeOf(id, opts?.options)),
      save: async (id) => (await wait(100), { file: recipeOf(id).fileName }),
      readCode: async (code) => {
        await wait(120);
        if (!/^HL1\./.test(String(code).trim())) throw new Error('To nie wygląda na kod instancji. Kod zaczyna się od „HL1.” – skopiuj go w całości.');
        return recipePreview('Survival z ekipą');
      },
      readFile: async (file) => (await wait(120), recipePreview(String(file).split(/[\\/]/).pop().replace(/\.hammerpack$/i, ''), ['Fabric 0.15.2 nie ma już na liście – launcher użyje najnowszej zalecanej wersji.'])),
      pick: async () => (await wait(120), recipePreview('Budowanie u Oli')),
      install: async () => {
        window.__emit('task:progress', { scope: 'recipe', label: 'Sprawdzanie dodatków na Modrinth', done: 0, total: 0 });
        await wait(120);
        window.__emit('task:progress', { scope: 'recipe', label: 'Pobieranie dodatków (17/41)', done: 17, total: 41 });
        await gate();
        window.__emit('task:progress', { scope: 'recipe', label: 'Pobieranie dodatków (41/41)', done: 41, total: 41 });
        instances.push({ id: `przepis-${instances.length}`, name: 'Survival z ekipą', mcVersion: '1.21.1', loader: 'fabric', icon: 'rocket', optimized: false, hammerClient: true, playTimeMs: 0, lastPlayed: null, createdAt: Date.now() });
        settings.selectedInstance = instances.at(-1).id;
        return { instance: { ...instances.at(-1) }, installed: 39, missing: window.__allFound ? [] : [{ type: 'mod', file: 'stary-mod-od-kolegi-1.2.0.jar', reason: 'gone' }, { type: 'resourcepack', file: 'Paczka świąteczna 2023.zip', reason: 'failed' }], notes: [] };
      },
    },
    invite: {
      pending: async () => window.__pendingInvite ?? null,
      read: async (input) => {
        await wait(150);
        if (input && typeof input === 'object') {
          const s = FEATURED.find((x) => x.id === input.featured);
          return (lastInvite = inviteOf({ server: s.address, name: s.name, mc: s.mc, loader: s.loader, pack: s.pack }));
        }
        const text = String(input ?? '').trim();
        if (!text) throw new Error('Wklej link z zaproszeniem.');
        if (!/^(hammer:\/\/join|https:\/\/[^/]+\/join)\?/.test(text)) throw new Error(NOT_INVITE);
        const q = new URL(text).searchParams;
        if (!q.get('server')) throw new Error('W tym zaproszeniu brakuje adresu serwera.');
        return (lastInvite = inviteOf({ server: q.get('server'), name: q.get('name'), mc: q.get('mc'), loader: q.get('loader'), pack: q.get('pack') }));
      },
      accept: async (token, choice) => {
        const { invite, pack, create } = lastInvite;
        let instance = instances.find((i) => i.id === choice?.instanceId);
        const created = !instance;
        if (created) {
          if (pack) {
            window.__emit('task:progress', { scope: 'modpack', label: `Pobieranie paczki ${pack.title}`, done: 0, total: 0 });
            await wait(150);
            window.__emit('task:progress', { scope: 'modpack', label: 'Pobieranie plików paczki (61/148)', done: 61, total: 148 });
            await gate();
            window.__emit('task:progress', { scope: 'modpack', label: 'Pobieranie plików paczki (148/148)', done: 148, total: 148 });
          }
          instance = { id: `zaproszenie-${instances.length}`, name: create.name, mcVersion: create.mc, loader: create.loader, icon: pack ? 'star' : 'hammer', optimized: true, hammerClient: true, playTimeMs: 0, lastPlayed: null, createdAt: Date.now(), ...(pack ? { modpack: { name: pack.title, version: pack.version, iconUrl: logo('FO', '#6dd3ff', '#2563eb') } } : {}) };
          instances.push(instance);
          settings.selectedInstance = instance.id;
        } else await wait(150);
        const has = instance.id === 'hammershop' && servers.some((x) => x.address === invite.server);
        if (instance.id === 'hammershop' && !has) servers.push({ name: invite.name ?? invite.server, address: invite.server });
        return { instance: { ...instance }, server: invite.server, name: invite.name ?? invite.server, added: !has, created };
      },
      friend: async (mc, opts) => (await wait(180), friendJoinOf(mc, opts)),
      acceptFriend: async (token, choice) => {
        await wait(150);
        const info = lastFriendJoin;
        let instance = instances.find((i) => i.id === choice?.instanceId);
        const created = !instance;
        if (created) {
          instance = { id: `znajomy-${instances.length}`, name: info.address ?? `Minecraft ${info.create.mc}`, mcVersion: info.create.mc, loader: info.create.loader, icon: 'hammer', optimized: true, hammerClient: true, playTimeMs: 0, lastPlayed: null, createdAt: Date.now() };
          instances.push(instance);
          settings.selectedInstance = instance.id;
        }
        const server = (info.typed ? null : info.address) ?? (String(choice?.server ?? '').trim().toLowerCase() || null);
        const has = Boolean(server) && instance.id === 'hammershop' && servers.some((x) => x.address === server);
        if (server && instance.id === 'hammershop' && !has) servers.push({ name: server, address: server });
        window.__friendJoined = { instanceId: instance.id, server, created };
        return { instance: { ...instance }, server, added: Boolean(server) && !has, created };
      },
      link: async (id, address, opts) => {
        await wait(80);
        const i = instances.find((x) => x.id === id);
        const server = servers.find((x) => x.address === address) ?? { name: address, address };
        const pack = i.modpack ? { name: i.modpack.name, included: opts?.pack !== false } : null;
        const q = new URLSearchParams({ server: server.address, ...(server.name !== server.address ? { name: server.name } : {}), mc: i.mcVersion, loader: i.loader, ...(pack?.included ? { pack: '1KVo5zza' } : {}) });
        return { link: `https://hammerclient.com/join?${q}`, web: true, server: { name: server.name, address: server.address }, mc: i.mcVersion, loader: i.loader, pack };
      },
    },
    featured: { list: async () => (await wait(100), (window.__featured ?? FEATURED).map((x) => ({ ...x, tags: [...x.tags] }))) },
    lan: {
      current: async () => lanState,
      status: async (id) => (await wait(120), lanStatus(id)),
      prepare: async (id) => {
        const before = lanStatus(id);
        if (!before.supported) throw new Error(before.reason);
        window.__emit('task:progress', { scope: 'lan', label: 'Instalacja e4mc', done: 0, total: 0 });
        await wait(150);
        window.__emit('task:progress', { scope: 'lan', label: 'Instalacja e4mc', done: 1, total: 1 });
        lanReady.add(id);
        return { ...before, ready: true, adds: [], installed: before.adds, enabled: [], warnings: [] };
      },
    },
    // „Mój serwer” (views/host.js): servers that „run” here – window.__hosts sets them, window.__tunnel the address.
    host: (() => {
      const H = {
        servers: structuredClone(window.__hosts ?? []),
        tunnel: { supported: true, linked: false, claim: null, phase: 'off', address: null, message: null, help: null, progress: null, ...(window.__tunnel ?? {}) },
        people: { ops: ['HammerGracz'], whitelist: ['HammerGracz', 'Kowal'], banned: ['Psuj_99'], owner: 'HammerGracz' },
        rules: { keepInventory: true, mobGriefing: true, daylight: true, weather: true, pvp: true },
        addons: [
          { file: 'EssentialsX.jar', enabled: true, title: 'EssentialsX', versionNumber: '2.22.0', projectId: 'essentialsx', slug: 'essentialsx', iconUrl: logo('E', '#8fd3ff', '#2b6cb0') },
          { file: 'GriefPrevention.jar', enabled: true, title: 'GriefPrevention', versionNumber: '16.18.5', projectId: 'griefprevention', slug: 'griefprevention', iconUrl: logo('G', '#ffd27a', '#b7791f') },
          { file: 'VeinMiner.jar', enabled: false, title: 'VeinMiner', versionNumber: '2.4.1', projectId: 'veinminer', slug: 'veinminer', iconUrl: logo('V', '#b5e48c', '#4f8f2f') },
        ],
        backups: [
          { file: 'a.zip', size: 214e6, createdAt: Date.now() - 5 * 3600e3, auto: true, before: false },
          { file: 'b.zip', size: 209e6, createdAt: Date.now() - 29 * 3600e3, auto: true, before: false },
          { file: 'c.zip', size: 187e6, createdAt: Date.now() - 4 * 864e5, auto: false, before: true },
        ],
        log: ['[18:02:11 INFO]: Starting minecraft server version 26.4.1', '[18:02:12 INFO]: Preparing level "world"', '[18:02:19 INFO]: Done (8.214s)! For help, type "help"', '[18:04:40 INFO]: Kowal joined the game', '[18:05:02 INFO]: <Kowal> hej, gdzie baza?', "[18:07:31 WARN]: Can't keep up! Is the server overloaded? Running 2140ms or 42 ticks behind", '[18:09:12 INFO]: Ola_xd joined the game'].map((line) => ({ line, level: / WARN\]/.test(line) ? 'warn' : null, at: Date.now() })),
        fields: { motd: '§6§lSurvival z ekipą\n§7Postawiony w Hammer Launcherze', 'max-players': 10, gamemode: 'survival', difficulty: 'normal', hardcore: false, 'white-list': true, 'online-mode': true, 'view-distance': 8, 'simulation-distance': 6, 'spawn-protection': 0, 'allow-flight': true },
      };
      window.__host = H;
      const find = (id) => H.servers.find((s) => s.id === id);
      const tell = (s) => window.__emit('host:state', structuredClone(s));
      const change = (id, patch) => (Object.assign(find(id), patch), tell(find(id)), structuredClone(find(id)));
      const road = (patch) => (Object.assign(H.tunnel, patch), window.__emit('host:tunnel', structuredClone(H.tunnel)), structuredClone(H.tunnel));
      const people = (id) => ({ online: find(id).players, knocking: find(id).knocking, ...structuredClone(H.people) });
      const blank = { beta: false, memoryMb: 4096, port: 25565, autoAddress: true, showFriends: true, instanceId: null, state: 'stopped', progress: null, working: null, startedAt: null, stoppingSince: null, lastStarted: null, players: [], knocking: [], maxPlayers: 10, whitelist: true, onlineMode: true, error: null, restart: false, address: { local: 'localhost', lan: '192.168.1.14' }, domain: { name: null, address: null, ready: false, waiting: false }, world: false };
      // the server's own name (window.__zone: 'hammerclient.com' – null: the website gives none)
      const zone = () => (window.__zone === undefined ? 'hammerclient.com' : window.__zone);
      const nameIt = (id, name, ready = true) => zone() && change(id, { domain: { name, address: `${name}.${zone()}`, ready, waiting: !ready } });
      const NAMES = { paper: 'Paper', fabric: 'Fabric', vanilla: 'Vanilla' };
      return {
        info: async () => (await wait(60), { servers: structuredClone(H.servers), tunnel: structuredClone(H.tunnel), defaults: { memoryMb: 4096, maxMemory: 12288, totalMb: 16384 }, kinds: [], owner: { name: 'HammerGracz' } }),
        versions: async (kind) => (await wait(120), { paper: ['26.4', '26.3', '1.21.11', '1.21.8', '1.21.1', '1.20.1', '1.8.8'], fabric: ['26.4.1', '26.4', '26.3', '1.21.11', '1.21.8', '1.21.1', '1.20.1'], vanilla: ['26.4.1', '26.4', '26.3', '1.21.11', '1.21.8', '1.21.1', '1.20.1', '1.8.9'] }[kind]),
        create: async (d) => {
          await wait(150);
          if (!d.eula) throw new Error('Serwer Minecrafta można postawić dopiero po zgodzie na regulamin Minecrafta (EULA).');
          window.__hostCreated = d;
          const s = { ...structuredClone(blank), id: `serwer-${H.servers.length + 1}`, name: d.name, kind: d.kind, kindName: NAMES[d.kind], mcVersion: d.mcVersion, memoryMb: d.memoryMb, whitelist: d.fields?.['white-list'] !== false };
          H.servers.unshift(s);
          tell(s);
          return structuredClone(s);
        },
        start: async (id) => {
          change(id, { state: 'preparing', error: null, progress: { label: 'Pobieram pliki serwera', percent: 40 } });
          await wait(150);
          await gate(100);
          change(id, { state: 'starting', progress: { label: 'Serwer się uruchamia', percent: null } });
          await wait(150);
          if (H.tunnel.linked) {
            road({ phase: 'online', address: 'hammer-ekipa.gl.joinmc.link' });
            if (!find(id).domain.address) nameIt(id, window.HS_DOMAIN.clean(find(id).name));
          }
          return change(id, { state: 'running', progress: null, startedAt: Date.now(), world: true });
        },
        stop: async (id) => {
          change(id, { state: 'stopping', stoppingSince: Date.now() });
          await wait(150);
          road({ phase: 'off' });
          change(id, { state: 'stopped', players: [], startedAt: null, stoppingSince: null, restart: false });
          return true;
        },
        kill: async (id) => (change(id, { state: 'stopped' }), true),
        restart: async (id) => change(id, { restart: false }),
        remove: async (id) => ((H.servers = H.servers.filter((s) => s.id !== id)), window.__emit('host:removed', { id }), true),
        command: async (id, line) => (window.__emit('host:log', { id, lines: [{ line: `> ${line}`, level: null, at: Date.now() }] }), true),
        log: async () => structuredClone(H.log),
        people: async (id) => (await wait(60), people(id)),
        person: async (id, action, name) => {
          await wait(80);
          const P = H.people;
          const drop = (list) => list.filter((x) => x !== name);
          if (action === 'allow') P.whitelist = [...drop(P.whitelist), name].sort();
          if (action === 'deny') P.whitelist = drop(P.whitelist);
          if (action === 'op') P.ops = [...drop(P.ops), name];
          if (action === 'deop') P.ops = drop(P.ops);
          if (action === 'ban') P.banned = [...drop(P.banned), name];
          if (action === 'pardon') P.banned = drop(P.banned);
          const s = find(id);
          change(id, { knocking: s.knocking.filter((k) => k.name !== name), players: ['kick', 'ban'].includes(action) ? s.players.filter((p) => p.name !== name) : s.players });
          return people(id);
        },
        settings: async (id) => (await wait(60), { ...structuredClone(find(id)), fields: structuredClone(H.fields), maxMemory: 12288, recommended: 4096 }),
        set: async (id, patch) => {
          await wait(40);
          const { fields, ...rest } = patch;
          Object.assign(H.fields, fields ?? {});
          const s = change(id, { ...rest, ...(fields && 'white-list' in fields ? { whitelist: fields['white-list'] } : {}), restart: find(id).state === 'running' && Boolean(fields && !('white-list' in fields)) });
          return { ...s, fields: structuredClone(H.fields), maxMemory: 12288, recommended: 4096 };
        },
        site: async () => (await wait(30), zone() ? { domain: zone(), max: 24 } : null),
        domain: async (id, text) => {
          await wait(80);
          const name = window.HS_DOMAIN.clean(text);
          if (name === 'zajety') throw new Error(`Adres zajety.${zone()} jest już zajęty – wolny jest np. zajety2.`);
          if (H.tunnel.address) nameIt(id, name, false);
          else change(id, { domain: { name, address: null, ready: false, waiting: false } });
          return { ...structuredClone(find(id)), fields: structuredClone(H.fields), maxMemory: 12288, recommended: 4096 };
        },
        rules: async () => (await wait(60), structuredClone(H.rules)),
        setRule: async (_id, key, on) => ((H.rules[key] = on), structuredClone(H.rules)),
        changeVersion: async (id, mc) => (change(id, { mcVersion: mc }), {}),
        usage: async () => (await wait(60), { world: 512e6, backups: 610e6, total: 1.4e9 }),
        backup: async () => (await wait(150), H.backups.unshift({ file: `n${H.backups.length}.zip`, size: 215e6, createdAt: Date.now(), auto: false, before: false }), { file: 'n.zip', backups: structuredClone(H.backups) }),
        backups: async () => (await wait(40), structuredClone(H.backups)),
        removeBackup: async (_id, file) => ((H.backups = H.backups.filter((b) => b.file !== file)), structuredClone(H.backups)),
        restoreBackup: async () => (await wait(150), structuredClone(H.backups)),
        replaceWorld: async (id, d) => ((window.__hostWorld = d), change(id, { world: Boolean(d.world) })),
        exportWorld: async (id, instanceId) => ({ folder: find(id).name, instance: instances.find((i) => i.id === instanceId).name }),
        addons: async () => (await wait(60), structuredClone(H.addons)),
        searchAddons: async (_id, { query }) => (await wait(80), { total_hits: 2, hits: [hit(['TabTPS', 'jmp', 'Lista graczy z opóźnieniem i obciążeniem serwera.', 361686, 900, 'T', '#8be3ff', '#2a86c9', ['utility']], 90), hit(['Maintenance', 'kennytv', 'Tryb przerwy technicznej – na serwer wejdzie tylko obsługa.', 156511, 400, 'M', '#ff8f8f', '#c0392b', ['utility']], 91)].filter((h) => query !== 'nic') }),
        installAddon: async (_id, what) => (await wait(120), H.addons.push({ file: `${what.projectId}.jar`, enabled: true, title: what.projectId, versionNumber: '1.0.0', projectId: what.projectId, slug: what.projectId, iconUrl: null }), { installed: [what.projectId], warnings: [], items: structuredClone(H.addons) }),
        toggleAddon: async (_id, file, on) => ((H.addons.find((a) => a.file === file).enabled = on), structuredClone(H.addons)),
        removeAddon: async (_id, file) => ((H.addons = H.addons.filter((a) => a.file !== file)), structuredClone(H.addons)),
        updateAddons: async () => (await wait(150), { updated: ['EssentialsX'], items: structuredClone(H.addons) }),
        importAddons: async () => ({ added: [], items: structuredClone(H.addons) }),
        invite: async (id) => {
          const address = find(id).domain?.ready ? find(id).domain.address : H.tunnel.address;
          return { address, link: `https://hammerclient.com/join?server=${address}&mc=${find(id).mcVersion}` };
        },
        join: async (id) => window.hs.invite.read(`hammer://join?server=localhost:25565&name=Test&mc=${find(id).mcVersion}`),
        folder: async () => '',
        tunnel: async (what) => {
          await wait(40);
          if (what === 'link') {
            setTimeout(() => H.tunnel.claim && !window.__claimWaits && road({ linked: true, claim: null, phase: H.servers.some((s) => s.state === 'running') ? 'online' : 'off', address: 'hammer-ekipa.gl.joinmc.link' }), 500);
            return road({ claim: { url: 'https://playit.gg/claim/0123456789', opened: false }, message: null });
          }
          if (what === 'cancel') return road({ claim: null });
          if (what === 'unlink') return road({ linked: false, address: null, phase: 'off' });
          if (what === 'retry') return road({ phase: 'online', message: null, address: 'hammer-ekipa.gl.joinmc.link' });
          return structuredClone(H.tunnel);
        },
      };
    })(),
    clipboard: { read: async () => window.__clipboard ?? '', write: async (text) => ((window.__clipboard = String(text)), true) },
    cleanup: {
      usage: async () => (await wait(150), {
        total: 12.18 * GB,
        instances: [{ id: 'hammershop', name: 'Hammer', size: 5.2 * GB }, { id: 'survival', name: 'Survival z ekipą', size: 2.1 * GB }, { id: 'fo', name: 'Fabulously Optimized', size: 0.9 * GB }, { id: 'pvp', name: 'PvP 1.8.9', size: 118e6 }],
        versions: 0.31 * GB, libraries: 0.62 * GB, assets: 1.9 * GB, runtime: 0.94 * GB, runtimes: [{ name: 'java-runtime-delta', size: 0.5 * GB }, { name: 'java-runtime-gamma', size: 0.44 * GB }], cache: 96e6, logs: 2.1e6,
      }),
      plan: async () => (await wait(), {
        total: 12.4e6 + 96e6 + 412e6 + 0.44 * GB,
        groups: [
          { key: 'logs', size: 12.4e6, count: 48, items: [] },
          { key: 'cache', size: 96e6, count: 12, items: [] },
          { key: 'versions', size: 412e6, count: 2, items: [{ name: '1.19.4', size: 380e6 }, { name: 'fabric-loader-0.15.11-1.19.4', size: 32e6 }] },
          { key: 'runtimes', size: 0.44 * GB, count: 1, items: [{ name: 'java-runtime-gamma', size: 0.44 * GB, java: 17 }] },
        ],
      }),
      apply: async () => ({ freed: 993e6, removed: 63, failed: 0 }),
    },
    logs: { share: async () => (await wait(200), { url: 'https://mclo.gs/HaMm3rX', id: 'HaMm3rX' }) },
    bundles: {
      list: async () => BUNDLES.map(bundleMeta),
      plan: async (id, bundleId) => {
        await wait(120);
        const b = BUNDLES.find((x) => x.id === bundleId);
        return { ...bundleMeta(b), supported: true, mods: b.mods.map(([name, why, st, type]) => ({ slug: name.toLowerCase().replace(/\W+/g, '-'), name, why, type: type ?? 'mod', available: st > 0, installed: st === 2, version: st ? { number: '1.0.0' } : null })) };
      },
      install: async (id, bundleId) => {
        await wait(300);
        const b = BUNDLES.find((x) => x.id === bundleId);
        const added = b.mods.filter((m) => m[2] === 1).map((m) => m[0]);
        b.mods.forEach((m) => m[2] === 1 && (m[2] = 2));
        return { installed: [...added, 'Fabric API'], skipped: [], warnings: [], missing: b.mods.filter((m) => m[2] === 0).map((m) => m[0]) };
      },
    },
    // Społeczność (social.js): friends in every state, the ranking, „Zgłoś błąd” and the players' gallery.
    social: (() => {
      const mc = friendId;
      const social = {
        friendsOn: true,
        visible: true,
        shareServer: true,
        list: {
          me: { mc: mc('0'), name: 'HammerGracz' },
          friends: FRIENDS,
          incoming: [{ mc: mc('e'), name: 'EwaGra', at: ago(25) }],
          outgoing: [{ mc: mc('f'), name: 'Filip_MC', at: ago(300) }],
        },
        pictures: [
          { id: 'g_0000000000a1', title: 'Zamek na górze', world: 'Survival z ekipą', state: 'approved', at: ago(3000), url: '/galeria/img/g_0000000000a1.jpg', note: null },
          { id: 'g_0000000000a2', title: 'Wioska nocą', world: '', state: 'pending', at: ago(40), url: null, note: null },
        ],
      };
      const view = () => structuredClone(social.list);
      return {
        status: async () => ({ signedIn: true, account: { id: mc('0'), name: 'HammerGracz' }, friendsOn: social.friendsOn, visible: social.visible, shareServer: social.shareServer, incoming: social.list.incoming.length, reportDiscord: '' }),
        friends: async () => (await wait(120), view()),
        enableFriends: async () => ((social.friendsOn = true), view()),
        invite: async (name) => {
          await wait(200);
          if (!/^\w{3,16}$/.test(String(name))) throw new Error('Wpisz nick Minecraft znajomego (3–16 liter, cyfr albo _).');
          social.list.outgoing.unshift({ mc: mc('9'), name, at: Date.now() });
          return { state: 'sent', name, list: view() };
        },
        answer: async (action, who) => {
          await wait(150);
          const inc = social.list.incoming.find((p) => p.mc === who);
          if (action === 'accept' && inc) social.list.friends.push({ ...inc, status: 'online', server: '', hosting: null, version: '', loader: '', place: '', since: Date.now(), seen: Date.now() });
          for (const key of ['incoming', 'outgoing']) social.list[key] = social.list[key].filter((p) => p.mc !== who);
          if (action === 'remove') social.list.friends = social.list.friends.filter((f) => f.mc !== who);
          return view();
        },
        privacy: async (opts) => (Object.assign(social, opts.visible === undefined ? {} : { visible: opts.visible }, opts.shareServer === undefined ? {} : { shareServer: opts.shareServer }), { visible: social.visible, shareServer: social.shareServer }),
        rankingCompare: async () => ({ gpu: 'rtx 3060', sameGpu: { players: 37, median: 164, best: 291, top: [] }, all: { players: 812, median: 121 } }),
        rankingSubmit: async () => (await wait(250), { saved: true, best: { avg: 187, low1: 104, at: Date.now() }, compare: { gpu: 'rtx 3060', sameGpu: { players: 38, rank: 12, betterThan: 70, median: 164, best: 291, top: [] }, all: { players: 813, median: 121 } } }),
        rankingRemove: async () => ({ removed: 1 }),
        report: async () => (await wait(400), { id: 'HL-4821A7', state: 'ticket', url: 'https://discord.com/channels/1/2' }),
        galleryMine: async () => (await wait(150), structuredClone(social.pictures)),
        galleryUpload: async (id, file, opts) => (await wait(300), social.pictures.unshift({ id: 'g_0000000000a3', title: opts.title, world: opts.world, state: 'pending', at: Date.now(), url: null, note: null }), { id: 'g_0000000000a3', state: 'pending' }),
        galleryRemove: async (id) => ((social.pictures = social.pictures.filter((p) => p.id !== id)), { removed: true }),
        linkState: async () => (await wait(150), social.linked ? { linked: true, discord: { name: 'HammerGracz', avatar: null } } : { linked: false, discord: null }),
        linkStart: async () => (await wait(200), (social.linked = true), { until: Date.now() + 600_000 }),
        unlink: async () => ((social.linked = false), { linked: false, discord: null }),
        contest: async () => ({ id: 'c_podglad', title: 'Najpiękniejsza budowla', description: '', state: 'running', start: Date.now() - 86_400_000, ends: Date.now() + 9 * 86_400_000, prize: { first: 30, second: 14, third: 7 }, entries: 0, url: 'https://hammerclient.com/konkurs' }),
      };
    })(),
    // Czat (chat.js): two friends, a group and somebody who types; what is sent lands in the page's own list
    chat: (() => {
      const mc = friendId;
      const me = mc('0');
      const people = { [me]: 'HammerGracz', [mc('a')]: 'Ala_Buduje', [mc('b')]: 'Bartek2010', [mc('7')]: 'Kuba_Gra', [mc('c')]: 'CelinaPL', [mc('d')]: 'Dawid_Kopie' };
      const DM = `d_${'1'.repeat(16)}`;
      const GROUP = `g_${'2'.repeat(16)}`;
      let next = 100;
      const said = (by, min, text, more = {}) => ({ id: (next += 1), by: mc(by), at: ago(min), text, ...more });
      const talks = {
        [GROUP]: [said('0', 1500, '', { sys: { kind: 'create', who: null, name: 'Ekipa z survivala' } }), said('a', 1490, 'hej wszystkim!'), said('b', 1489, 'no siema 😄'), said('b', 1488, 'kto dziś buduje?'), said('0', 62, 'ja mogę po 18, mam nowy projekt zamku'), said('a', 60, 'pokażesz?'), said('a', 59, 'tu są plany: https://hammerclient.com/galeria', {}), said('b', 6, '', { join: { server: 'mc.hypixel.net', version: '1.21.1', loader: 'fabric', name: '', world: false } }), said('b', 5, 'wbijajcie, czekam na was przy spawnie')],
        [DM]: [said('0', 200, 'masz może jeszcze te diamenty?'), said('c', 190, 'mam 12, dam Ci jak wejdę'), said('0', 189, 'dzięki!! 💎'), said('c', 40, 'będę za godzinę')],
      };
      const rooms = {
        [GROUP]: { id: GROUP, kind: 'group', name: 'Ekipa z survivala', icon: 'fire', owner: me, members: [me, mc('a'), mc('b')], unread: 2, muted: false, can: true, why: '' },
        [DM]: { id: DM, kind: 'dm', name: '', icon: 'users', owner: null, members: [me, mc('c')], unread: 0, muted: false, can: true, why: '' },
      };
      let blocks = [];
      let off = false;
      const out = (r) => ({ ...r, last: talks[r.id].at(-1) ?? null });
      const state = () => {
        const list = Object.values(rooms).map(out).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
        const isOn = !off && window.__chatFriendsOn !== false;
        return structuredClone({ on: isOn, friendsOn: window.__chatFriendsOn !== false, chatOn: !off, status: isOn ? (window.__chatStatus ?? 'on') : 'off', me, rooms: isOn ? list : [], people, blocks, ban: window.__chatBan ?? null, typing: window.__chatTyping ?? [], limits: { text: 500, members: 20, days: 30 }, unread: isOn ? list.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0) : 0 });
      };
      const tell = (fresh = {}) => window.__emit('chat:update', { ...state(), fresh, stale: [] });
      /** Somebody writes (the checks below): __chatSay(room, who, text). */
      window.__chatSay = (id, by, text, more = {}) => {
        const m = said(by, 0, text, more);
        talks[id].push(m);
        rooms[id].unread += 1;
        tell({ [id]: [m] });
        window.__emit('chat:toast', { room: id, mc: m.by, from: people[m.by], group: rooms[id].kind === 'group' ? rooms[id].name : '', text, join: more.join ?? null, count: 1 });
      };
      window.__chatTell = tell;
      return {
        state: async () => state(),
        places: async () => [{ server: 'moj-survival.example.com', version: '1.21.8', loader: 'fabric', name: 'Mój survival', world: true }],
        seen: async () => true,
        setOn: async (on) => ((off = !on), tell(), state()),
        room: async (id) => (await wait(80), structuredClone({ id, messages: talks[id], more: false, people })),
        send: async (input) => {
          await wait(120);
          if (window.__chatFail) throw new Error('Ta funkcja zadziała, gdy strona Hammer Launchera będzie dostępna. Sprawdź internet i spróbuj ponownie.');
          let id = input.room;
          if (!id) {
            id = `d_${input.to.slice(0, 16)}`;
            rooms[id] ??= { id, kind: 'dm', name: '', icon: 'users', owner: null, members: [me, input.to], unread: 0, muted: false, can: true, why: '' };
            talks[id] ??= [];
          }
          const m = said('0', 0, input.text, { nonce: input.nonce, ...(input.join && { join: input.join }) });
          talks[id].push(m);
          rooms[id].unread = 0;
          tell({ [id]: [m] });
          return { message: m, room: out(rooms[id]) };
        },
        act: async (action, input) => {
          await wait(60);
          (window.__chatActs ??= []).push([action, input]);
          let r = rooms[input.room] ?? null;
          let fresh = {};
          if (action === 'group') {
            const id = `g_${String(Object.keys(rooms).length).repeat(16).slice(0, 16)}`;
            r = rooms[id] = { id, kind: 'group', name: input.name, icon: input.icon, owner: me, members: [me, ...input.members], unread: 0, muted: false, can: true, why: '' };
            talks[id] = [said('0', 0, '', { sys: { kind: 'create', who: null, name: input.name } })];
          }
          if (action === 'read') r.unread = 0;
          if (action === 'mute') r.muted = input.on;
          if (action === 'edit') Object.assign(r, { name: input.name, icon: input.icon });
          if (action === 'add') r.members.push(input.mc);
          if (action === 'kick') r.members = r.members.filter((m) => m !== input.mc);
          if (action === 'delete') {
            const m = talks[r.id].find((x) => x.id === input.id);
            Object.assign(m, { text: '', deleted: true });
            delete m.join;
            fresh = { [r.id]: [m] };
          }
          if (action === 'block') blocks = [...blocks, input.mc];
          if (action === 'unblock') blocks = blocks.filter((m) => m !== input.mc);
          if (['leave', 'close', 'hide'].includes(action)) delete rooms[input.room];
          tell(fresh);
          return { room: r && rooms[r.id] ? out(r) : null, ...(action === 'report' && { already: false }) };
        },
      };
    })(),
    // „Efekty”: the real list and pictures; what is picked lives in the page
    effects: {
      state: async () => ({ ...window.__effects, picked: structuredClone(window.__effectsPicked ?? {}), plus: plus.active }),
      set: async (id, patch) => {
        await wait();
        const all = (window.__effectsPicked ??= {});
        const was = all[id] ?? { at: 0, on: false, set: {} };
        all[id] = { at: Date.now(), on: patch.on ?? was.on, set: { ...was.set, ...patch.set } };
        return { ...window.__effects, picked: structuredClone(all), plus: plus.active };
      },
    },
    plus: {
      status: async () => plusStatus(),
      activate: async (code) => {
        if (!/^HP1\./.test(String(code).trim())) throw new Error('To nie wygląda na kod Hammer+. Kod zaczyna się od „HP1.” – skopiuj go w całości z e-maila albo z wiadomości bota.');
        Object.assign(plus, { active: true, why: null });
        return plusStatus();
      },
      remove: async () => (Object.assign(plus, { active: false, why: null }), plusStatus()),
      paste: async () => 'HP1.eyJpZCI6ImExYjJjM2Q0ZTVmNjA3MTgiLCJtYyI6IjAxMjM0NTY3ODlhYmNkZWYwMTIzNDU2Nzg5YWJjZGVmIiwiZXhwIjoxNzk3MDczMjAwLCJpYXQiOjE3OTQ0ODEyMDB9.pX9mK2vQ7LwT4zRb8NcY1sHd6EfJ3uGa0oIhVtWqBnMxCkDlSyUjZeFrPgAi5T-_w8Q2',
      capes: async () => capeState(),
      setCape: async (id) => {
        await wait(150);
        const cape = CAPES.find((c) => c.id === id);
        if (cape && !cape.free && !codeUnlocked().capes.includes(id) && !viaPlus('cape', id)) {
          if (plus.active || !inPlusSet('cape', id)) throw outside(cape.name);
          throw new Error('Peleryny Hammer+ to funkcja Hammer+. Włączysz go w Sklepie → „Hammer+ i młotki”: kupisz go tam albo wpiszesz kod w „Mam kod”.');
        }
        plus.cape = id ?? '';
        if (id) plus.capeOn = true;
        return { ...capeState(), shared: false, note: 'Inni gracze zobaczą ją, gdy serwer Hammer Launcher będzie dostępny.' };
      },
      setCapeOn: async (on, last) => (await wait(120), (plus.capeOn = Boolean(on)), typeof last === 'string' && (plus.lastMojang = last), { ...capeState(), shared: true, note: null }),
      pickCape: async () => (await wait(150), needMaker('custom'), (plus.customCape = capeArt('#1d4ed8', '#93c5fd')), (plus.cape = 'custom'), (plus.capeOn = true), { ...capeState(), shared: true, note: 'Własną pelerynę widzisz tylko Ty – inni gracze z Hammer Client nie widzą wtedy żadnej peleryny Hammer.' }),
      removeCape: async () => (await wait(120), (plus.customCape = null), plus.cape === 'custom' && (plus.cape = ''), { ...capeState(), shared: true, note: null }),
      // Kreator peleryny: the design is a short code – the launcher checks it with js/capedesign2.js.
      saveDesign: async (code) => (await wait(150), needMaker('design'), window.HS_CAPE_DESIGN2.any.valid(code) ? Object.assign(plus, { capeDesign: code, cape: 'design', capeOn: true }) : null, { ...capeState(), shared: true, note: null }),
      cosmetics: async () => cosmeticState(),
      setCosmetic: async (slot, value) => {
        await wait(120);
        const id = slot === 'halo' && value === true ? 'halo' : value;
        if (value && !(codeUnlocked()[slot] ?? []).includes(id) && !viaPlus(slot, id)) {
          if (plus.active || !inPlusSet(slot, id)) throw outside([...(window.__cosmetics ?? []), ...HELD].find((c) => c.slot === slot && c.id === id)?.name ?? id);
          throw new Error('Dodatki na postać to funkcja Hammer+. Włączysz go w Sklepie → „Hammer+ i młotki”: kupisz go tam albo wpiszesz kod w „Mam kod”.');
        }
        plus.look[slot] = slot === 'halo' && typeof value === 'boolean' ? (value ? 'halo' : '') : value || '';
        return { ...cosmeticState(), shared: true, note: null };
      },
      wearMany: async (looks) => {
        await wait(160);
        const missing = [];
        for (const [slot, id] of Object.entries(looks)) {
          const may = !id || (codeUnlocked()[slot] ?? []).includes(id) || viaPlus(slot, id);
          if (!may) missing.push([...(window.__cosmetics ?? []), ...HELD].find((c) => c.slot === slot && c.id === id)?.name ?? id);
          plus.look[slot] = may ? id : '';
        }
        return { ...cosmeticState(), shared: true, note: null, missing };
      },
    },
    theme: {
      background: async () => ({ url: plus.active ? plus.bgUrl : null }),
      pickBackground: async () => ((plus.bgUrl = scene('#3a6fd8', '#1f4d2c', '')), (settings.background = 'background-0a1b2c3d.png'), { settings: { ...settings }, url: plus.bgUrl }),
      clearBackground: async () => ((plus.bgUrl = null), (settings.background = ''), { settings: { ...settings }, url: null }),
      menuBackground: async () => ({ url: plus.active ? plus.menuUrl : null }),
      pickMenuBackground: async () => ((plus.menuUrl = scene('#b18cff', '#1c1036', '')), { url: plus.menuUrl }),
      clearMenuBackground: async () => ((plus.menuUrl = null), { url: null }),
    },
    cloud: {
      status: async () => ({ active: plus.active, auto: plus.active && Boolean(settings.cloudAuto), last: plus.last, note: plus.cloud === 'offline' && plus.asked ? NOTE : null }),
      push: async () => (await wait(200), (plus.asked = true), cloudAnswer('push')),
      pull: async () => (await wait(200), (plus.asked = true), cloudAnswer('pull')),
      startup: async () => ({ skipped: true }),
    },
    // „Wydarzenia”: window.__event('play' | 'done' | 'double' | 'info' | null)
    event: { state: async () => window.__eventNow ?? null },
    season: {
      state: async () => (window.__noAccount || se.mode === 'offline' ? null : seasonState()),
      refresh: async () => {
        await wait(80);
        shopGuard();
        if (se.mode === 'offline') throw new Error('Sezon jest teraz niedostępny – spróbuj za chwilę.');
        return seasonTell();
      },
      claim: async (what) => {
        await wait(250);
        shopGuard();
        const got = [];
        if (what?.all) for (let level = 1; level <= se.level; level += 1) for (const path of ['free', 'plus']) seasonTake(level, path, got);
        else seasonTake(what.level, what.path, got);
        if (!got.length) throw new Error(what?.path === 'plus' && !plus.active ? 'Ta nagroda jest na złotej ścieżce – odbierzesz ją z aktywnym Hammer+.' : 'Tę nagrodę masz już odebraną.');
        shopTell();
        return { got, failed: [], state: seasonTell(), hammers: wallet.hammers };
      },
      buyPass: async (price) => {
        await new Promise((r) => setTimeout(r, 300));
        if (price < se.pass.price) throw new Error(`Cena się zmieniła – teraz to ${se.pass.price} młotków. Sprawdź i kup jeszcze raz.`);
        const name = `Battle pass – Sezon ${se.n} „${seasonAt(se.n).name}”`;
        wallet.hammers -= se.pass.price;
        wallet.history.unshift({ d: -se.pass.price, why: 'buy', text: name, at: Date.now() });
        const season = seasonBuy(se.pass.price);
        se.hasPass = true;
        shopTell();
        return { bought: { name, price: se.pass.price, ...(season && { season }) }, state: seasonTell(), hammers: wallet.hammers };
      },
    },
    reforge: {
      state: async () => forgeState(),
      refresh: async () => (await wait(80), shopGuard(), window.__emit('reforge:update', forgeState()), forgeState()),
      worn: async () => forgeWorn(),
      wear: async (key, id) => {
        await wait(120);
        shopGuard();
        const rec = forge.recs[key];
        if (!rec || (id && !rec.styles[id])) throw new Error('Nie ma takiego stylu – odśwież launcher.');
        rec.on = id;
        window.__emit('reforge:update', forgeState());
        return { forge: oneOf(rec, rec.on), styles: rec.last ? stylesNow(rec) : null, state: forgeState() };
      },
      apply: async (key, { buy = [], set = {}, style = null } = {}) => {
        await wait(250);
        shopGuard();
        const kind = key.split('/')[0];
        if (!FORGED.includes(kind)) throw new Error('Tego nie da się przekuć.');
        const rec = (forge.recs[key] ??= { on: 0, last: 0, own: null, styles: {} });
        const at = style === 'new' ? 0 : (style ?? rec.on);
        const f = structuredClone(oneOf(rec, at));
        const cost = buy.filter((k) => !f.has.includes(k)).reduce((n, k) => n + forge.prices[k], 0);
        if (wallet.hammers < cost) throw new Error(`Brakuje Ci ${cost - wallet.hammers} młotków.`);
        if (/admin/i.test([set.text, set.text2, set.text3, set.name].filter(Boolean).join(' '))) throw new Error('Tego słowa nie da się wykuć – wybierz inne.');
        wallet.hammers -= cost;
        if (cost) wallet.history.unshift({ d: -cost, why: 'reforge', text: 'Przekuwanie', key, at: Date.now() });
        f.has = [...new Set([...f.has, ...buy])];
        for (const [k, v] of Object.entries(set)) if (f.has.includes(k)) f[k] = v || null;
        for (const [k, extra] of [['at', 'text'], ['at2', 'text2'], ['at3', 'text3'], ['ink', 'text'], ['tint', 'name']]) if (k in set && f.has.includes(extra)) f[k] = set[k];
        const mine = (own) => ({ ...Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'has' && ownOf(key).includes(k) === own)), has: f.has.filter((k) => ownOf(key).includes(k) === own) });
        if (!at && mine(false).has.length && Object.keys(rec.styles).length >= 3) throw new Error('Ta rzecz ma już 3 style – więcej się nie zmieści. Wybierz jeden u góry, żeby go zmienić.');
        if (mine(true).has.length) rec.own = mine(true);
        if (mine(false).has.length) rec.styles[(rec.on = at || (rec.last += 1))] = mine(false);
        shopTell();
        window.__emit('reforge:update', forgeState());
        const season = cost ? seasonBuy(cost) : null;
        return { forge: { ...f, has: [...f.has] }, styles: rec.last ? stylesNow(rec) : null, hammers: wallet.hammers, state: forgeState(), ...(season && { season }) };
      },
      share: async (design) => {
        await wait(200);
        shopGuard();
        const code = `KU-7K2M-${String(2000 + Object.keys(forge.codes).length)}`;
        forge.codes[code] = structuredClone(design);
        return { code };
      },
      find: async (typed) => {
        await wait(200);
        const code = String(typed).trim().toUpperCase();
        if (!forge.codes[code]) throw new Error('Nie ma takiego kodu projektu – sprawdź pisownię.');
        const { v, ...design } = forge.codes[code];
        return { code, design: structuredClone(design) };
      },
    },
    hammers: {
      state: async () => (window.__noAccount || window.__noShop ? null : shopState()),
      refresh: async ({ check = false } = {}) => {
        await wait(120);
        shopGuard();
        // a pack, a plan or an offer paid in the browser: Stripe confirms it at the second look
        if (check && wallet.pending && ++wallet.pending.looks >= 2) {
          const { pack, plan, offer } = wallet.pending;
          wallet.pending = null;
          if (pack) {
            wallet.hammers += pack.hammers;
            wallet.history.unshift({ d: pack.hammers, why: 'pack', text: `Paczka ${pack.hammers} młotków`, at: Date.now() });
          }
          if (plan) window.__plus(true);
          if (offer) {
            if (offer.hammers) (wallet.hammers += offer.hammers), wallet.history.unshift({ d: offer.hammers, why: 'gift', text: offer.name, at: Date.now() });
            if (offer.billing === 'month') subs.unshift({ id: `sub_preview${subs.length + 1}`, offer: offer.id, name: offer.name, price: offer.price, text: offer.text, state: 'active', periodEnd: Date.now() + 30 * 864e5, since: Date.now(), payments: 1, gives: offer.gives, plus: Boolean(offer.plus?.monthly), hammers: offer.hammers });
            if (offer.plus) window.__plus(true);
          }
        }
        return shopTell();
      },
      buy: async (key, price) => {
        await wait(250);
        shopGuard();
        const entry = shopCatalogue().find((e) => e.key === key);
        // dearer than the window showed: nothing is taken, the launcher loads the Sklep anew (hammers.js buy)
        if (entry && !entry.owned && Number.isInteger(price) && entry.price > price) {
          shopTell();
          throw new Error(`Cena się zmieniła – teraz to ${entry.price} młotków. Sprawdź i kup jeszcze raz.`);
        }
        if (editionState(key) === 'over') throw new Error(`„${entry?.name}” to edycja limitowana – można ją było zdobyć do 31 grudnia 2026, 18:00. Mają ją już tylko ci, którzy zdążyli. Nic nie zostało pobrane.`);
        if (!entry) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
        if (entry.owned) throw new Error('Masz już tę rzecz.'); // the bot's own words (hammershop-bot/src/web/shop.js)
        if (wallet.hammers < entry.price) throw new Error(`Brakuje Ci ${entry.price - wallet.hammers} młotków.`);
        wallet.hammers -= entry.price;
        wallet.history.unshift({ d: -entry.price, why: 'buy', text: entry.name, key, at: Date.now() });
        const held = { id: entry.kind === 'exclusive' ? entry.id : `5${String(plus.codeItems.length).padStart(9, '0')}`, name: entry.name, description: '', og: Boolean(entry.og), plusOnly: false, until: null, at: Date.now(), shop: true, shopKey: key };
        if (entry.kind === 'exclusive') {
          if (entry.og) Object.assign(held, { total: entry.total, n: ++wallet.sold });
          Object.assign(held, entry.type === 'cape' ? { type: 'cape', cape: entry.cape, picture: entry.picture, image: entry.image } : { type: 'skin', variant: entry.variant, picture: entry.picture, image: entry.image });
        } else if (entry.kind === 'emote') Object.assign(held, { type: 'emote', emote: entry.id });
        else if (entry.kind === 'sky') Object.assign(held, { type: 'sky', sky: entry.id });
        else Object.assign(held, { type: 'cosmetic', slot: entry.kind, ref: entry.id });
        plus.codeItems.unshift(held);
        // a running „Wspieraj twórcę”: the creator gets 10% of the price (the buyer paid the same)
        const given = wallet.support ? Math.floor(entry.price / 10) : 0;
        const support = given ? { amount: given, creator: wallet.support.creator, code: wallet.support.code } : null;
        const season = seasonBuy(entry.price);
        return { bought: { key, name: entry.name, price: entry.price, hammers: wallet.hammers, ...(support && { support }), ...(season && { season }) }, shop: shopTell() };
      },
      // „Prezent dla znajomego” – the bot's own answers (hammershop-bot/src/web/friendgifts.js); window.__given: what went out
      wish: async (key, on) => {
        await wait(80);
        shopGuard();
        wishes.keys = [...(on ? [key] : []), ...wishes.keys.filter((k) => k !== key)];
        return shopTell();
      },
      wishesHidden: async (hidden) => ((wishes.hidden = hidden), shopTell()),
      wishesOf: async (mc) => ({ name: FRIENDS.find((f) => f.mc === mc)?.name ?? '', hidden: false, things: (window.__friendWishes ?? []).map(wishThing).filter(Boolean) }),
      giftOffer: async (key) => {
        await wait(150);
        shopGuard();
        const entry = shopCatalogue().find((e) => e.key === key);
        if (!entry) throw new Error('Tego nie ma już w sklepie.');
        const price = entry.giftPrice ?? entry.price;
        return { key, name: entry.name, price, was: entry.deal ? entry.was : null, balance: wallet.hammers, left: 20 - (window.__given ?? []).length, text: 60, friends: (window.__noFriends ? [] : FRIENDS).map((f) => ({ mc: f.mc, name: f.name, status: f.status, has: f.name === 'Bartek2010' || (window.__given ?? []).some((g) => g.key === key && g.to === f.mc), ...((window.__friendWishes ?? []).includes(key) && f.status === 'offline' && { wants: true }) })), requestId: '00000000-0000-4000-8000-000000000001' };
      },
      gift: async (body) => {
        await wait(250);
        shopGuard();
        const entry = shopCatalogue().find((e) => e.key === body.key);
        const friend = FRIENDS.find((f) => f.mc === body.to);
        const price = entry.giftPrice ?? entry.price;
        if (/www/.test(body.text ?? '')) throw new Error('W dopisku nie może być linków ani adresów.');
        if (wallet.hammers < price) throw new Error(`Brakuje Ci ${price - wallet.hammers} młotków.`);
        (window.__given ??= []).push({ ...body });
        wallet.hammers -= price;
        wallet.history.unshift({ d: -price, why: 'present', text: `Prezent dla ${friend.name}: ${entry.name}`, key: body.key, at: Date.now() });
        const season = seasonBuy(price);
        return { given: { id: 'abcdef0123', key: body.key, name: entry.name, to: { mc: friend.mc, name: friend.name }, price, ...(season && { season }) }, shop: shopTell() };
      },
      claim: async () => {
        await wait(200);
        shopGuard();
        if (!plus.active) throw new Error('Codzienne młotki są dla graczy z aktywnym Hammer+.');
        if (wallet.claimed) throw new Error('Dzisiejsze młotki są już odebrane – wróć jutro.');
        wallet.claimed = true;
        wallet.hammers += 10;
        wallet.history.unshift({ d: 10, why: 'daily', text: 'Codzienne młotki z Hammer+', at: Date.now() });
        return { claimed: 10, shop: shopTell() };
      },
      // A creator / promo code – the bot's own answers (hammershop-bot/src/web/codes.js, shop.js promoFor, offerpay.js
      // promo). all: the field of the window before paying – the answer also names the plans and the offers.
      promo: async (code, all) => {
        await wait(250);
        shopGuard();
        const typed = String(code).trim().toUpperCase();
        window.__promoAsked = (window.__promoAsked ?? 0) + 1;
        if (typed === 'ZIMA10') throw new Error(all === true ? 'Ten kod nie działa na nic, co jest teraz w Sklepie.' : 'Ten kod działa na Hammer+ kupowany na stronie – wpisz go tam, w okienku zakupu.');
        if (typed !== 'STREAM10') throw new Error(all === true ? 'Nie ma takiego kodu twórcy ani promocyjnego – sprawdź pisownię. Kod na przedmiot albo kod-prezent wpiszesz w Szafa → „Mam kod”.' : 'Nie ma takiego kodu – sprawdź pisownię.');
        // every product with its own percent (the owner sets them with the code)
        const packs = [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent: 10 }, { id: 'p2500', price: 2200, discount: 330, total: 1870, text: '18,70 zł', percent: 15 }];
        if (all !== true) return { code: 'STREAM10', label: '−10% do −15%', creator: 'StreamerPL', packs };
        return {
          code: 'STREAM10', label: '−10% do −15%', creator: 'StreamerPL', packs,
          plans: [{ id: 'p30', price: 1400, discount: 140, total: 1260, text: '12,60 zł', percent: 10 }, { id: 'pinf', price: 5000, discount: 750, total: 4250, text: '42,50 zł', percent: 15 }],
          offers: [{ id: 'o0000000002', price: 1299, discount: 130, total: 1169, text: '11,69 zł', percent: 10 }],
        };
      },
      checkout: async (what, code, consent) => {
        await wait(250);
        shopGuard();
        // the website refuses a payment without the ticked box (hammershop-bot/src/web/consent.js)
        if (consent !== true) throw new Error('Zaznacz zgodę na natychmiastowe dostarczenie, żeby przejść do płatności.');
        window.__paidConsent = consent;
        const want = typeof what === 'string' ? { pack: what } : what ?? {};
        window.__paidFor = want;
        window.__paidWith = code || '';
        if (want.plan) {
          const plan = SHOP_PLANS.find((p) => p.id === want.plan);
          if (!plan) throw new Error('Nie ma już takiego planu Hammer+ – odśwież Sklep i wybierz ponownie.');
          wallet.pending = { plan, looks: 0 };
          return { opened: true, order: 'o-preview' };
        }
        if (want.offer) {
          const offer = [...SHOP_OFFERS, passOffer()].find((o) => o.id === want.offer);
          if (!offer) throw new Error('Tej oferty nie ma już w Sklepie – odśwież Sklep.');
          wallet.pending = { offer, looks: 0 };
          return { opened: true, order: 'o-preview' };
        }
        const pack = SHOP_PACKS.find((p) => p.id === want.pack);
        if (!pack) throw new Error('Nie ma już takiej paczki – odśwież Sklep.');
        wallet.pending = { pack, looks: 0 };
        return { opened: true, order: 'o-preview' };
      },
      // „Wspieraj twórcę” – the bot's own answers (hammershop-bot/src/web/shop.js support / stopSupport)
      support: async (code) => {
        await wait(250);
        shopGuard();
        if (code && typeof code === 'object' && code.stop === true) {
          wallet.support = null;
          wallet.supportEnded = null;
          return { shop: shopTell() };
        }
        const typed = String(code ?? '').trim().toUpperCase();
        window.__supportTyped = [...(window.__supportTyped ?? []), typed];
        if (!typed) throw new Error('Wpisz kod twórcy.');
        if (typed === 'ZIMA10') throw new Error('To kod promocyjny, nie kod twórcy – wpisz go przy zakupie w zakładce „Hammer+ i młotki” (pole „Kod twórcy albo promocyjny” w okienku zakupu).');
        if (typed === 'HAMMERGRACZ') throw new Error('To Twój kod twórcy – jest dla Twoich widzów, sam nie możesz się wspierać.');
        const creator = { STREAM10: 'StreamerPL', KAZGRA: 'KazGra' }[typed];
        if (!creator) throw new Error('Nie ma takiego kodu twórcy – sprawdź pisownię.');
        wallet.support = { code: typed, creator, since: Date.now(), until: Date.now() + 14 * 864e5 };
        wallet.supportEnded = null;
        return { support: { ...wallet.support }, shop: shopTell() };
      },
      // „Anuluj subskrypcję” / „Wznów” (hammershop-bot/src/web/offerpay.js → subscription)
      subscription: async (id, action) => {
        await wait(200);
        shopGuard();
        const sub = subs.find((x) => x.id === id);
        if (!sub) throw new Error('Nie ma takiej subskrypcji na tym koncie.');
        sub.state = action === 'cancel' ? 'ending' : 'active';
        window.__subActions = [...(window.__subActions ?? []), [id, action]];
        const shop = shopTell();
        return { subscription: { ...sub }, shop };
      },
      // „Masz kod?” of 2.0.1 (kept with the API): a promo / creator code → its prices for packs, plans and offers; anything
      // else is a code for an item (codes.redeem below – the website's 404 makes main try it there).
      code: async (code) => {
        await wait(250);
        shopGuard();
        const typed = String(code).trim().toUpperCase();
        window.__codesTyped = [...(window.__codesTyped ?? []), typed];
        if (typed === 'STREAM10') {
          return {
            promo: {
              code: 'STREAM10', label: '−10% do −15%', creator: 'StreamerPL',
              packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent: 10 }, { id: 'p2500', price: 2200, discount: 330, total: 1870, text: '18,70 zł', percent: 15 }],
              plans: [{ id: 'p30', price: 1400, discount: 140, total: 1260, text: '12,60 zł', percent: 10 }, { id: 'pinf', price: 5000, discount: 750, total: 4250, text: '42,50 zł', percent: 15 }],
              offers: [{ id: 'o0000000002', price: 1299, discount: 130, total: 1169, text: '11,69 zł', percent: 10 }],
            },
          };
        }
        if (typed === 'ZIMA10') throw new Error('Ten kod nie działa na nic, co jest teraz w Sklepie.');
        const make = CODE_ITEMS[typed];
        if (!make) throw new Error('Nie ma takiego kodu – sprawdź pisownię.'); // the bot's own words (hammershop-bot/src/web/codes.js)
        const item = make();
        const had = plus.codeItems.find((i) => i.id === item.id);
        if (!had) plus.codeItems.unshift(item);
        return { redeemed: { item: had ?? item, already: Boolean(had), ...codesState() }, shop: shopTell() };
      },
    },
    codes: {
      state: async () => codesState(),
      refresh: async () => (await wait(200), codesState()),
      presents: async () => [],
      presentSeen: async (id) => void presentsSeen.push(id),
      redeem: async (code, opts) => {
        await wait(300);
        const typed = String(code).trim().toUpperCase();
        window.__redeemed = [...(window.__redeemed ?? []), [typed, opts?.from ?? null]];
        // A gift code („Kod-prezent” – hammershop-bot/src/web/giftcodes.js): młotki, Hammer+ and looks in one code, as
        // services.js giftTaken hands it to the window (the Hammer+ code itself stays in the main process).
        if (typed === GIFT_CODE) return giftRedeem();
        // the Sklep's „Mam kod” (from: 'shop'): only młotki / Hammer+ – the website's words (src/web/launcher.js notForShop)
        if (opts?.from === 'shop') {
          if (CODE_ITEMS[typed]) throw new Error('To kod na przedmiot – wpisz go w Szafa → „Mam kod”.');
          if (typed === 'STREAM10') throw new Error('To kod twórcy – wpisz go w okienku przed płatnością albo w „Wspieraj twórcę” na górze Sklepu.');
        }
        const make = CODE_ITEMS[typed];
        if (!make) throw new Error('Nie ma takiego kodu – sprawdź pisownię.'); // the bot's own words (hammershop-bot/src/web/codes.js)
        const item = make();
        const had = plus.codeItems.find((i) => i.id === item.id);
        if (!had) plus.codeItems.unshift(item);
        return { item: had ?? item, already: Boolean(had), ...codesState() };
      },
      wear: async (id) => {
        await wait(150);
        const item = plus.codeItems.find((i) => i.id === id);
        if (!('capeBeforeCodes' in plus)) plus.capeBeforeCodes = plus.cape;
        if (item.type === 'cape') return (Object.assign(plus, { cape: item.cape, capeOn: true }), { kind: 'cape', res: { ...capeState(), shared: true, note: null } });
        if (item.type === 'skin') return { kind: 'skin', res: skinState() };
        if (item.type === 'emote' || item.type === 'sky') return { kind: 'emote', res: null };
        if (item.slot === 'spray') return { kind: 'spray', res: null };
        if (item.slot === 'cape') return (Object.assign(plus, { cape: item.ref, capeOn: true }), { kind: 'cape', res: { ...capeState(), shared: true, note: null } });
        plus.look[item.slot] = item.ref;
        return { kind: 'cosmetic', res: { ...cosmeticState(), shared: true, note: null } };
      },
    },
    skins: {
      saveOutfit: async (d) => (outfits.unshift({ id: `bbbbbbbbbbb${outfits.length}`, name: d.name || 'Zestaw', skin: d.skin, variant: d.variant, cape: d.cape, capeName: d.capeName || null, createdAt: Date.now(), ...(d.whole && { look: { cape: capeOk(plus.cape) ? plus.cape : '', cosmetics: Object.fromEntries(Object.entries(wornLook()).filter(([, id]) => id)) } }) }), outfitList()),
      applyOutfit: async (id) => {
        await wait(250);
        const o = outfits.find((x) => x.id === id);
        wardrobe.worn = o.skin;
        skinLib.find((x) => x.id === o.skin).variant = o.variant;
        wardrobe.capes.forEach((c) => (c.active = c.id === o.cape));
        if (o.look) Object.assign(plus, { look: { ...NO_LOOK, ...o.look.cosmetics }, cape: o.look.cape });
        return skinState();
      },
      removeOutfit: async (id) => (outfits.splice(outfits.findIndex((x) => x.id === id), 1), outfitList()),
      get: async () => (await wait(150), skinState()),
      pick: async () => ({ name: 'Nocny łowca', dataUrl: SKINS.nowa, legacy: false }),
      upload: async ({ png, variant, name }) => {
        await wait(250);
        const entry = { id: hex(String(skinLib.length)), name: name || 'Skórka', variant, dataUrl: png, addedAt: Date.now(), usedAt: Date.now() };
        skinLib.unshift(entry);
        wardrobe.worn = entry.id;
        return skinState();
      },
      use: async (id) => (await wait(250), (wardrobe.worn = id), skinState()),
      reset: async () => (await wait(250), (wardrobe.worn = null), skinState()),
      cape: async (capeId) => (await wait(200), wardrobe.capes.forEach((c) => (c.active = c.id === capeId)), skinState()),
      forget: async (id) => (skinLib.splice(skinLib.findIndex((x) => x.id === id), 1), skinLib.map((x) => ({ ...x }))),
    },
    importer: {
      scan: async () => (await wait(250), structuredClone(window.__importNone ? [] : importFound)),
      pick: async () => (await wait(150), structuredClone(window.__importPickNone ? [] : importPicked)),
      parts: async (token) => (await wait(120), importParts([...importFound, ...importPicked].find((x) => x.token === token))),
      install: async (token, opts) => {
        const it = [...importFound, ...importPicked].find((x) => x.token === token);
        if (!it || it.problem) throw new Error(it?.problem ?? 'Wybierz instancję jeszcze raz – lista się zmieniła.');
        await wait(150);
        const id = `import-${instances.length}`;
        instances.push({ id, name: it.name, mcVersion: opts?.mc ?? it.mc, loader: it.loader, icon: { curseforge: 'nether', prism: 'diamond', multimc: 'pickaxe' }[it.kind], playTimeMs: 0, lastPlayed: null, createdAt: Date.now(), optimized: false, hammerClient: opts?.hammerClient !== false && ['fabric', 'quilt'].includes(it.loader), pending: 'copy' });
        window.__emit('instances:changed', { instanceId: id });
        const label = `Import instancji „${it.name}”`;
        for (let done = 0; done <= 6; done += 1) {
          window.__emit('task:progress', { label, done: done * 120, total: 1200, scope: 'copy', instanceId: id });
          await wait(60);
        }
        await gate(300); // window.__hold: the copy waits half-way for a screenshot
        window.__emit('task:progress', { label, done: 1200, total: 1200, scope: 'copy', instanceId: id });
        delete instances.at(-1).pending;
        window.__emit('instances:changed', { instanceId: id });
        return { instance: { ...instances.at(-1) }, notes: it.kind === 'curseforge' ? ['Forge 47.2.0 nie ma na liście wersji – launcher użyje najnowszej zalecanej.'] : [], files: 1200, bytes: 2.4e9 };
      },
    },
    shortcuts: {
      desktop: async (id) => (await wait(120), (window.__shortcut = id), { file: `${instances.find((i) => i.id === id).name} – Hammer Launcher.lnk` }),
      pending: async () => ({ shortcut: null, friends: null }),
    },
    gameOptions: {
      read: async (id) => (await wait(120), { ...structuredClone(quickOf(id)), running: goRunning.has(id), mcVersion: instances.find((i) => i.id === id).mcVersion }),
      write: async (id, input) => {
        await wait(150);
        if (goRunning.has(id)) throw new Error('Najpierw zamknij grę – gra zapisuje swoje ustawienia przy zamknięciu i nadpisałaby te zmiany.');
        const cur = quickOf(id);
        let changed = 0;
        for (const k of ['fov', 'sensitivity', 'brightness', 'guiScale', 'renderDistance', 'lang']) if (input[k] != null && input[k] !== cur[k]) ((cur[k] = input[k]), (changed += 1));
        for (const [a, v] of Object.entries(input.keys ?? {})) if (cur.keys[a] && cur.keys[a] !== v) ((cur.keys[a] = v), (changed += 1));
        window.__optionsWritten = { id, changed, keys: { ...cur.keys } };
        return { ...structuredClone(cur), running: false, mcVersion: instances.find((i) => i.id === id).mcVersion, changed };
      },
    },
  };
}

let whenStepFails = null; // set in main(): the language lists of the run are written even when a step fails

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1240, height: 780 }, deviceScaleFactor: SCALE });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // The language of this run: in English the steps below find their buttons through the dictionary (T).
  const language = createPreviewLanguage({ lang: LANG, collect: Boolean(SWITCH.collect), compare: typeof SWITCH.compare === 'string' ? path.resolve(SWITCH.compare) : null, out: OUT });
  const T = language.T;
  await page.addInitScript(language.init, language.initArg);
  await page.addInitScript((list) => (window.__capes = list), CAPE_LIST);
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript((list) => (window.__itemskins = list), JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'itemskins', 'itemskins.json'), 'utf8')).items);
  await page.addInitScript((d) => (window.__effects = d), Object.assign(...['effects', 'pictures'].map((f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'effects', `${f}.json`), 'utf8'))).map((d, i) => (i ? { pictures: d } : d))));
  await page.addInitScript((list) => (window.__styles = list), JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8')));
  await page.addInitScript(mock);
  language.patch(page);
  whenStepFails = async () => {
    const found = [...errors]; // (what was found before the step that did not come – else it would be lost)
    await language.finish(page, found);
    if (found.length) console.error(found.join('\n'));
  };
  await page.goto(PAGE);
  await page.waitForTimeout(400);

  const shot = async (name) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    await language.afterShot(page, name);
    console.log(`✓ ${name}`);
  };
  // Ustawienia shows one category at a time; the walks below reach into every card, so they open „Wszystkie naraz”
  // (the categories themselves are walked and photographed in their own part, further down).
  const nav = async (title) => {
    await openPage(page, title);
    if (title === 'Ustawienia') await page.evaluate(() => window.HS.settingsUi.show('all'));
  };
  const closeModal = () => page.keyboard.press('Escape');

  if (SWITCH.only === 'tools') {
    await require('./preview-tools').walk({ page, shot, errors });
    await language.finish(page, errors);
    await browser.close();
    if (errors.length) (console.error(errors.join('\n')), (process.exitCode = 1));
    return;
  }
  await shot('01-graj');
  await page.locator('.view').evaluate((v) => (v.scrollTop = v.scrollHeight));
  await shot('01b-graj-sklep');
  await page.locator('.view').evaluate((v) => (v.scrollTop = 0));
  // „Nowy Minecraft 26.3” – the card above (the instance is on 1.21.1) and the question it opens.
  if ((await page.locator('.newer-line').count()) !== 1) errors.push('Graj: brak karty „Nowy Minecraft”');
  await page.locator('.newer-line .btn.primary').click();
  await page.waitForSelector('.modal');
  await shot('01e-graj-nowy-minecraft');
  await closeModal();
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    HS.state.running.set('hammershop', 'preparing');
    HS.bus.emit('game'); // (as HS.play does: the button says PRZYGOTOWANIE; progress alone only moves the bar)
    window.__emit('game:progress', { instanceId: 'hammershop', stage: 'minecraft', label: 'Pobieranie Minecrafta', done: 412, total: 1000, percent: 41 });
  });
  await shot('02-graj-pobieranie');
  await page.evaluate(() => {
    HS.state.running.clear();
    HS.state.progress.clear();
    HS.bus.emit('game');
  });

  await nav('Instancje');
  await shot('03-instancje');
  await page.locator('[data-view="isles"]').click();
  await page.waitForTimeout(500);
  await shot('03a-instancje-wyspy');
  await page.locator('[data-view="grid"]').click();
  await page.locator('.page-head .new-inst').click();
  await shot('04-nowa-instancja');
  await closeModal();

  await nav('Mody');
  await page.waitForTimeout(300);
  await shot('05-mody-przegladaj');
  await page.locator('.project h3').first().click();
  await shot('06-mod-szczegoly');
  await closeModal();
  await page.locator('.seg button', { hasText: 'Zainstalowane' }).click();
  await page.waitForTimeout(200);
  await page.locator('button', { hasText: 'Sprawdź aktualizacje' }).click();
  await shot('07-mody-zainstalowane');

  await nav('Serwery');
  await page.waitForTimeout(400);
  await shot('14-serwery');
  await page.locator('.page-head .btn.primary').click();
  await page.locator('.modal input').nth(0).fill('Skyblock u Oli');
  await page.locator('.modal input').nth(1).fill('mc.hammershop.pl');
  await page.locator('.modal button', { hasText: 'Sprawdź' }).click();
  await shot('15-serwer-dodaj');
  await closeModal();

  await nav('Światy');
  await page.waitForTimeout(300);
  await shot('16-swiaty');
  await page.locator('.world-row button[title="Zmień nazwę"]').first().click();
  await shot('17-swiat-zmiana-nazwy');
  await closeModal();

  // The new lists at the smallest window size (nothing may overflow or wrap badly).
  await page.setViewportSize({ width: 1040, height: 660 });
  await shot('16b-swiaty-male-okno');
  await nav('Serwery');
  await page.waitForTimeout(400);
  await shot('14b-serwery-male-okno');
  await page.setViewportSize({ width: 1240, height: 780 });

  // An instance without servers and worlds.
  await page.evaluate(() => HS.state.selectInstance('pvp'));
  await page.waitForTimeout(300);
  await shot('14c-serwery-pusto');
  await nav('Światy');
  await page.waitForTimeout(300);
  await shot('16c-swiaty-pusto');
  await page.evaluate(() => HS.state.selectInstance('hammershop'));

  await nav('Instancje');
  await page.locator('.inst-card .more').first().click();
  await shot('03b-instancja-menu');
  await page.mouse.click(1180, 740); // (next to the menu – it is long enough to reach down to 700 × 720)

  // „Duplikuj”: what stays with the original; then the copy on the list while it is being made, next to a modpack that
  // is still installing – both „…” with their bars, Graj blocked – and the Graj screen with the modpack picked.
  await page.locator('.inst-card .more').first().click();
  await page.locator('.menu button', { hasText: 'Duplikuj' }).click();
  await shot('03c-duplikuj-pytanie');
  await page.evaluate(() => {
    const list = window.hs.instances.list;
    const duplicate = window.hs.instances.duplicate;
    const making = [
      { id: 'hammer-kopia', name: 'Hammer (kopia)', mcVersion: '1.21.1', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, playTimeMs: 0, lastPlayed: null, pending: 'copy' },
      { id: 'cobblemon', name: 'Cobblemon Official', mcVersion: '1.21.1', loader: 'fabric', icon: 'star', optimized: true, playTimeMs: 0, lastPlayed: null, modpack: { name: 'Cobblemon Official', version: '1.6.1' }, pending: 'modpack' },
    ];
    window.hs.instances.list = async () => [...(await list()), ...making.map((i) => ({ ...i }))];
    window.hs.instances.duplicate = () => new Promise(() => {}); // a big instance: the copy goes on
    window.__madeDone = () => {
      window.hs.instances.list = list;
      window.hs.instances.duplicate = duplicate;
      for (const i of making) window.__emit('task:progress', { scope: i.pending, instanceId: i.id, label: 'Gotowe', done: 1, total: 1 });
    };
  });
  await page.locator('.modal .btn.primary').click();
  await page.evaluate(() => {
    window.__emit('instances:changed', { instanceId: 'hammer-kopia' });
    window.__emit('task:progress', { scope: 'modpack', instanceId: 'cobblemon', label: 'Pobieranie plików paczki (61/148)', done: 61, total: 148 });
    window.__emit('task:progress', { scope: 'copy', instanceId: 'hammer-kopia', label: 'Kopiowanie instancji „Hammer”', done: 2.3e9, total: 5.1e9 });
  });
  await page.locator('.inst-card.making').nth(1).waitFor();
  await shot('03d-instancje-kopiowanie-i-instalowanie');
  await page.locator('.inst-card.making .more').first().click();
  await shot('03e-kopiowana-instancja-menu');
  await page.mouse.click(1180, 740); // (next to the menu – it is long enough to reach down to 700 × 720)
  await page.evaluate(() => HS.state.selectInstance('cobblemon'));
  await nav('Graj');
  await shot('01d-graj-paczka-instaluje-sie');
  await page.evaluate(async () => {
    window.__madeDone();
    await HS.state.selectInstance('hammershop');
    await HS.state.refreshInstances();
  });
  await page.waitForTimeout(1600); // the sidebar's task card goes away after its 100 %

  await nav('Optymalizacja');
  await page.waitForTimeout(300);
  await shot('08-optymalizacja');
  await page.locator('.view').evaluate((v) => (v.scrollTop = v.scrollHeight));
  await shot('09-optymalizacja-dol');

  await page.evaluate(() => HS.state.crashes.set('hammershop', { title: 'Zabrakło pamięci RAM dla gry', hints: ['Zwiększ pamięć w zakładce Optymalizacja (np. do 6 GB).', 'Zamknij przeglądarkę i inne programy, które zużywają dużo pamięci.'], details: 'java.lang.OutOfMemoryError: Java heap space' }));
  await nav('Konsola');
  await page.waitForTimeout(300);
  await shot('10-konsola');
  await page.locator('button', { hasText: 'Wyślij logi' }).click();
  await shot('18-logi-pytanie');
  await page.locator('.modal .btn.primary').click();
  await page.waitForTimeout(300);
  await shot('19-logi-link');
  await closeModal();

  await nav('Galeria');
  await page.waitForTimeout(300);
  await shot('12-galeria');
  await page.locator('.shot').first().click();
  await shot('13-galeria-podglad');
  await page.keyboard.press('Escape');

  await nav('Ustawienia');
  await shot('11-ustawienia');
  // „Zobacz swój profil”: the website links the account (the mock at once); back in the window the card asks again
  await page.locator('.link-box button', { hasText: 'Zobacz swój profil' }).click();
  await page.waitForTimeout(400);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  // the sentence carries the Discord name, so the dictionary has it as a pattern – the start is looked for in each language
  await page.locator('.link-box', { hasText: LANG === 'en' ? 'Linked to Discord' : 'Połączone z Discordem' }).waitFor();
  await shot('11b-ustawienia-profil-polaczony');
  await page.waitForTimeout(300);
  const diskTop = () => page.locator('.card', { hasText: 'Miejsce na dysku' }).evaluate((card) => (document.getElementById('view').scrollTop = card.offsetTop - 16));
  await diskTop();
  await shot('20-ustawienia-dysk');
  await page.locator('.clean-row').first().click();
  await page.locator('button', { hasText: 'Zwolnij' }).click();
  await shot('21-sprzatanie-pytanie');
  await closeModal();
  await page.setViewportSize({ width: 1040, height: 660 });
  await diskTop();
  await shot('20b-ustawienia-dysk-male-okno');
  await page.setViewportSize({ width: 1240, height: 780 });

  // Click through the new actions once (no screenshots) – an error in any handler fails the preview.
  const confirm = () => page.locator('.modal-foot .btn').last().click();
  const count = async (selector, expected) => {
    // (what a click brings is waited for – a slow machine draws the 3D scenes with its processor; what never comes is an error)
    await page.waitForTimeout(250);
    let n = await page.locator(selector).count();
    for (let i = 0; n !== expected && i < 40; i++) {
      await page.waitForTimeout(250);
      n = await page.locator(selector).count();
    }
    if (n !== expected) errors.push(`${selector}: ${n} zamiast ${expected}`);
  };
  /** Nothing in the open dialog may stick out of it. */
  const modalFits = async (where) => {
    const bad = await page.evaluate(() => {
      const box = document.querySelector('.overlay:last-child .modal');
      if (!box) return ['nie ma okna'];
      const out = [];
      const b = box.getBoundingClientRect();
      if (b.right > innerWidth - 8 || b.bottom > innerHeight - 8 || b.left < 8 || b.top < 8) out.push('okno nie mieści się w launcherze');
      const body = box.querySelector('.modal-body');
      if (body.scrollWidth > body.clientWidth + 1) out.push(`treść okna jest szersza niż okno o ${body.scrollWidth - body.clientWidth} px`);
      for (const el of box.querySelectorAll('.modal-foot .btn, .modal-body .btn, .modal-body .chip, .modal-body .input, .modal-body .cdz-tab')) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > b.right - 4 || r.left < b.left + 4)) out.push(`element wystaje poza okno (${el.textContent.trim().slice(0, 30) || el.className})`);
      }
      return out;
    });
    for (const text of bad) errors.push(`${where}: ${text}`);
  };
  await nav('Serwery');
  await count('.server-row', 5);
  await page.locator('.server-row button[title="Przesuń niżej"]').first().click();
  await page.locator('.server-row button[title="Edytuj"]').first().click();
  await page.locator('.modal input').nth(0).fill('Zmieniona nazwa');
  await confirm();
  await page.locator('.server-row button[title="Usuń"]').last().click();
  await confirm();
  await count('.server-row', 4);
  await page.locator('.page-head .btn.primary').click();
  // A window puts the cursor in its first field 30 ms after it opens: typing before that would land in „Nazwa”.
  await page.waitForSelector('.modal input:focus');
  await page.locator('.modal .field .row input').fill('nowy.example.com:25570'); // the address field itself (it stands beside „Sprawdź”)
  await confirm();
  await count('.server-row', 5);
  await count('.server-row small:has-text("nowy.example.com:25570")', 1); // the new server kept its address
  await page.locator('button[title="Odśwież status"]').click();
  await count('.server-row', 5);

  await nav('Światy');
  await count('.world-row', 4);
  await page.locator('.world-row button', { hasText: 'Kopia zapasowa' }).first().click();
  await page.waitForTimeout(500);
  await count('.card .installed-row', 3);
  await page.locator('.backup-row button', { hasText: 'Jako nowy świat' }).first().click();
  await page.locator('button[title="Usuń kopię"]').last().click();
  await confirm();
  await count('.card .installed-row', 2);
  await page.locator('.world-row button[title="Zmień nazwę"]').first().click();
  await page.locator('.modal input').fill('Nowa nazwa świata');
  await confirm();
  await page.locator('.world-row button[title="Usuń"]').last().click();
  await confirm();
  await count('.world-row', 3);

  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await page.locator('button', { hasText: 'Zwolnij' }).click();
  await confirm();
  await page.waitForTimeout(300);
  await page.locator('button[title="Policz ponownie"]').click();
  await page.waitForTimeout(400);

  /* ── optimisation: explanations, exact flags, Turbo, the summary of "Zoptymalizuj wszystko" ── */
  // (scrolls at once: the page's smooth scrolling would still be on its way when the screenshot is taken)
  const viewTop = (selector, text) =>
    page.locator(selector, { hasText: text }).first().evaluate((el) => {
      // Ustawienia shows one category at a time: the one this heading belongs to is opened first
      const cat = el.closest('.settings > [data-cat]');
      if (cat?.hidden) window.HS.settingsUi.show(cat.dataset.cat);
      const view = document.getElementById('view');
      view.style.scrollBehavior = 'auto';
      view.scrollTop = (el.closest('.card') ?? el).offsetTop - 16;
      view.style.scrollBehavior = '';
    });
  /** Szafa: opens a tab of the wardrobe (and a place of it) – `skins`, `capes`, `extras` with any slot, `items`, `styles` (spray, emote), `effects` (an effect, title, entrance), `codes`, `outfits`. */
  const wardrobe = async (tab, slot) => {
    await page.evaluate(([t, s]) => HS.skinUi.open(t, s), [tab, slot ?? null]);
    await page.waitForTimeout(350);
  };
  const thing = (key, more = '') => `.wd-tile${more}[data-thing="${key}"]`;
  const noToasts = () => page.evaluate(() => document.getElementById('toasts').replaceChildren());
  /** Optymalizacja: shows one of its sections (mods, extras, gfx, java, system, fps) – as a click on its tab does. */
  const optOpen = async (key) => {
    await page.evaluate((k) => HS.optimizeUi.open(k), key);
    await page.waitForTimeout(250);
  };
  await noToasts();
  await nav('Optymalizacja');
  await page.waitForTimeout(400);
  await page.locator('button', { hasText: 'Dlaczego?' }).click();
  await shot('22-optymalizacja-dlaczego');
  await closeModal();
  await optOpen('java');
  await page.locator('button', { hasText: 'Pokaż flagi' }).click();
  await count('.modal .flags code:has-text("-Xms4096M")', 1);
  await shot('23-optymalizacja-flagi');
  await closeModal();
  await optOpen('mods');
  await page.locator('label.check', { hasText: 'Turbo' }).click();
  await page.locator('label.check', { hasText: 'z shaderami' }).click();
  await page.waitForTimeout(300);
  await page.locator('.tier-head', { hasText: 'Turbo' }).evaluate((el) => (document.getElementById('view').scrollTop += el.getBoundingClientRect().top - 330));
  await shot('24-optymalizacja-turbo');
  await page.locator('.view').evaluate((v) => (v.scrollTop = 0));
  await page.locator('button[data-install="all"]').click();
  await page.waitForTimeout(600);
  await shot('25-optymalizacja-gotowe');
  await closeModal();
  // The graphics presets with the frame limit each one sets on this monitor (144 Hz in the preview).
  await optOpen('gfx');
  await viewTop('h2', 'Ustawienia grafiki');
  await count('.preset .preset-limit', 3);
  await shot('25b-optymalizacja-grafika');
  // „System”: the power plan for the time of a game (Windows), „Tryb laptopa” and how strong it is on battery.
  await optOpen('system');
  await viewTop('h2', 'System');
  await count('.set-row b:has-text("Plan zasilania na czas gry")', 1);
  await count('.laptop-level .seg button', 3);
  await count('.laptop-level .seg button.on:has-text("Lekki")', 1);
  await shot('25c-optymalizacja-system');
  await page.locator('.laptop-level .seg button', { hasText: 'Maks. bateria' }).click();
  await page.waitForTimeout(200);
  await count('.laptop-level small:has-text("30 FPS")', 1); // a fragment that reads the same in English
  await count('.laptop-level .seg button.on:has-text("Maks. bateria")', 1);
  await shot('25d-optymalizacja-system-maks-bateria');
  // the mode switched off: no strength to pick
  await page.locator('.set-row:has(b:has-text("Tryb laptopa")) label.switch').click();
  await page.waitForTimeout(200);
  await count('.laptop-level', 0);
  await page.locator('.set-row:has(b:has-text("Tryb laptopa")) label.switch').click();
  await page.waitForTimeout(200);
  await page.locator('.laptop-level .seg button', { hasText: 'Lekki' }).click();
  await page.waitForTimeout(200);
  await page.setViewportSize({ width: 1040, height: 660 });
  await optOpen('system');
  await viewTop('h2', 'System');
  await shot('25e-optymalizacja-system-male-okno');
  await page.setViewportSize({ width: 1240, height: 780 });
  await optOpen('gfx');
  await viewTop('h2', 'Ustawienia grafiki');
  await page.setViewportSize({ width: 1040, height: 660 });
  await shot('08b-optymalizacja-male-okno');
  await optOpen('java');
  await viewTop('h2', 'Flagi Javy');
  await shot('09b-optymalizacja-dol-male-okno');
  await page.locator('button', { hasText: 'Dlaczego?' }).click();
  await shot('22b-optymalizacja-dlaczego-male-okno');
  await closeModal();
  await page.setViewportSize({ width: 1240, height: 780 });
  // An old vanilla instance: Java 8 has no ZGC, and there are no mods without a loader.
  await page.evaluate(() => HS.state.selectInstance('pvp'));
  await page.waitForTimeout(400);
  await optOpen('java');
  await viewTop('h2', 'Flagi Javy');
  await shot('26-optymalizacja-java8');
  // Shadery dopasowane do komputera: why there are none on vanilla and Forge; the card with the pack proposed for the
  // RTX 3060; another pack installed and switched on; switched off; removed; the small window.
  const shaderTop = () => optOpen('gfx').then(() => viewTop('h2', 'Shadery dopasowane do komputera'));
  const shaderBottom = () =>
    page.locator('.shader-card').evaluate((el) => {
      const view = document.getElementById('view');
      view.style.scrollBehavior = 'auto';
      view.scrollTop += el.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom + 16;
      view.style.scrollBehavior = '';
    });
  await shaderTop();
  await count('.shader-card .cloud-note .btn', 1);
  await shot('26b-shadery-vanilla');
  await page.evaluate(() => HS.state.selectInstance('survival'));
  await page.waitForTimeout(400);
  await shaderTop();
  await count('.shader-card .cloud-note .btn', 1);
  await shot('26c-shadery-forge');
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  await page.waitForTimeout(400);
  await noToasts();
  await shaderTop();
  await count('.shader-packs .preset', 5);
  await count('.shader-packs .preset.on', 1);
  await count('.shader-now.off', 1);
  await shot('26d-shadery');
  await page.locator('.shader-packs .preset', { hasText: 'BSL Shaders' }).click();
  await page.locator('.shader-acts .btn.primary').click();
  await page.waitForTimeout(700);
  await shaderBottom();
  await count('.shader-now:not(.off)', 1);
  await count('.shader-acts .btn', 3);
  await shot('26e-shadery-wlaczone');
  await noToasts();
  await page.locator('.shader-acts .btn', { hasText: 'Wyłącz shadery' }).click();
  await page.waitForTimeout(400);
  await shaderBottom();
  await count('.shader-now.off', 1);
  await shot('26f-shadery-wylaczone');
  await noToasts();
  await page.locator('.shader-acts .btn', { hasText: 'Usuń paczkę' }).click();
  await shot('26g-shadery-usun-pytanie');
  await confirm();
  await page.waitForTimeout(400);
  await count('.shader-acts .btn', 1);
  await page.setViewportSize({ width: 1040, height: 660 });
  await shaderTop();
  await shot('26h-shadery-male-okno');
  await page.setViewportSize({ width: 1240, height: 780 });
  await noToasts();
  await page.evaluate(() => HS.state.selectInstance('hammershop'));

  /* ── Mody → Zestawy ── */
  await nav('Mody');
  await page.locator('.seg button', { hasText: 'Zestawy' }).click();
  await page.waitForTimeout(500);
  await shot('27-zestawy');
  await page.locator('.view').evaluate((v) => (v.scrollTop = v.scrollHeight));
  await shot('27b-zestawy-dol');
  await page.locator('.view').evaluate((v) => (v.scrollTop = 0));
  await page.locator('.bundle', { hasText: 'Budowanie' }).locator('.btn.primary').click();
  await page.waitForTimeout(700);
  await count('.bundle .btn.primary:disabled', 2); // Shadery was complete, Budowanie is now
  await noToasts();
  await page.setViewportSize({ width: 1040, height: 660 });
  await shot('27c-zestawy-male-okno');
  await page.setViewportSize({ width: 1240, height: 780 });
  await page.evaluate(() => HS.state.selectInstance('pvp'));
  await page.waitForTimeout(300);
  await shot('27d-zestawy-vanilla');
  await page.evaluate(() => HS.state.selectInstance('hammershop'));

  /* ── Skórka ── */
  await nav('Szafa');
  await page.waitForTimeout(600);
  await shot('28-szafa');
  await wardrobe('skins');
  await shot('28a-szafa-skorki');
  await page.locator('button', { hasText: 'Wgraj skórkę' }).click();
  await page.waitForTimeout(400);
  await shot('29-skorka-nowa');
  await page.locator('.modal .seg button', { hasText: 'Smukły' }).click();
  await page.locator('.modal input').fill('Nocny łowca');
  await confirm();
  await page.waitForTimeout(700);
  await count('.wd-tile.k-skin', 6);
  await count('.wd-tile.k-skin.on', 1);
  await noToasts();
  await shot('30-skorka-po-zmianie');
  await page.locator('.wd-tile.k-skin', { hasText: 'Alex z lasu' }).locator('.wd-skin').click();
  await page.waitForTimeout(600);
  // Peleryny: a Mojang cape stands among one's own; the switch takes the cape off and puts the same one back.
  await wardrobe('capes');
  await page.locator('[data-thing="mojang:vanilla"]').click();
  await page.waitForTimeout(500);
  await count(thing('mojang:vanilla', '.on'), 1);
  await page.locator('.cape-switch .switch').click();
  await page.waitForTimeout(600);
  await count('.wd-tile.on', 0);
  await page.locator('.cape-switch .switch').click();
  await page.waitForTimeout(700);
  await count(thing('mojang:vanilla', '.on'), 1);
  await count('.wd-worn[data-worn="cape"]', 1);
  await noToasts();
  await shot('30b-szafa-peleryny');
  await wardrobe('skins');
  await page.locator('.wd-tile.k-skin').last().hover();
  await page.locator('.wd-tile.k-skin .wd-del').last().click();
  await confirm();
  await count('.wd-tile.k-skin', 5);
  await noToasts();
  await page.setViewportSize({ width: 1040, height: 660 });
  await shot('28b-szafa-skorki-male-okno');
  await wardrobe('capes');
  await shot('28c-szafa-peleryny-male-okno');
  await wardrobe('skins');
  await page.setViewportSize({ width: 1240, height: 780 });
  await page.locator('button', { hasText: 'Przywróć domyślną' }).click();
  await shot('31-skorka-domyslna-pytanie');
  await confirm();
  await page.waitForTimeout(600);
  await noToasts();
  await shot('32-skorka-domyslna');
  // Not signed in.
  await page.evaluate(async () => {
    window.__noAccount = true;
    await HS.state.refreshAccounts();
  });
  await page.waitForTimeout(300);
  await shot('33-szafa-bez-konta');
  await page.evaluate(async () => {
    window.__noAccount = false;
    await HS.state.refreshAccounts();
  });
  await page.waitForTimeout(500);
  await count('.wd-dock:not([hidden])', 1);

  /* ── Ustawienia → Wygląd: the launcher's colour ── */
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Wygląd');
  await shot('34-ustawienia-wyglad');
  for (const [label, file] of [['Niebieski', '35-kolor-niebieski'], ['Zielony', '36-kolor-zielony'], ['Fioletowy', '37-kolor-fioletowy'], ['Czerwony', '38-kolor-czerwony'], ['Złoty', '39-kolor-zloty']]) {
    await nav('Ustawienia');
    await viewTop('h2', 'Wygląd');
    await page.locator(`.swatch[title="${label}"]`).click();
    await page.waitForTimeout(150);
    await nav(file === '36-kolor-zielony' ? 'Optymalizacja' : file === '37-kolor-fioletowy' ? 'Instancje' : file === '38-kolor-czerwony' ? 'Skórka' : 'Graj');
    await page.waitForTimeout(500);
    await shot(file);
  }
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.swatch[title="Pomarańczowy"]').click();
  await count('.swatch.on[title="Pomarańczowy"]', 1);

  // Ten tabs and the task card still fit in the smallest window.
  await page.setViewportSize({ width: 1040, height: 660 });
  await page.evaluate(() => window.__emit('task:progress', { label: 'Instalacja: Sodium', done: 3, total: 8 }));
  await nav('Graj');
  await shot('01c-graj-male-okno');
  const overflow = await page.locator('.sidebar').evaluate((el) => el.scrollHeight - el.clientHeight);
  if (overflow > 0) errors.push(`Pasek boczny nie mieści się w najmniejszym oknie (o ${overflow} px).`);
  // (the menu itself may scroll when it has to – with a task card in the smallest window it must not have to)
  const menuOverflow = await page.locator('#nav').evaluate((el) => el.scrollHeight - el.clientHeight);
  if (menuOverflow > 0) errors.push(`Menu nie mieści się w najmniejszym oknie bez przewijania (o ${menuOverflow} px).`);
  await page.setViewportSize({ width: 1240, height: 780 });

  /* ── Hammer+ ── */
  const small = async (name, prepare) => {
    await page.setViewportSize({ width: 1040, height: 660 });
    await prepare?.();
    await shot(name);
    await page.setViewportSize({ width: 1240, height: 780 });
  };
  const jump = (to) => page.locator('.view').evaluate((v, where) => ((v.style.scrollBehavior = 'auto'), (v.scrollTop = where === 'top' ? 0 : v.scrollHeight), (v.style.scrollBehavior = '')), to);
  const top = () => jump('top');
  const bottom = () => jump('bottom');
  /** Nothing may stick out of the window: the title bar keeps its credit, and no page scrolls sideways. */
  const fits = async (where) => {
    const bad = await page.evaluate(() => {
      const out = [];
      const view = document.getElementById('view');
      if (view.scrollWidth > view.clientWidth + 1) out.push(`strona jest szersza niż okno o ${view.scrollWidth - view.clientWidth} px`);
      const bar = document.querySelector('.titlebar');
      if (bar.scrollWidth > bar.clientWidth + 1) out.push('pasek tytułu się nie mieści');
      const dev = document.querySelector('.tb-dev').getBoundingClientRect();
      const pill = document.getElementById('tb-sound').getBoundingClientRect();
      if (!dev.width || dev.right > pill.left - 8) out.push('„developed by 120FpsPlayer” nachodzi na przycisk dźwięku');
      for (const el of document.querySelectorAll('#view .card, #view .plus-hero')) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue; // (a card that is not shown: Ustawienia shows one category at a time)
        const v = view.getBoundingClientRect();
        if (r.right > v.right + 1 || r.left < v.left - 1) out.push(`karta wystaje poza stronę (${el.querySelector('h2,h1')?.textContent ?? '?'})`);
      }
      for (const el of document.querySelectorAll('#view .set-row .ctl, #view .cloud-acts, #view .code-row, #view .plus-acts')) {
        const card = el.closest('.card, .plus-hero').getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        if (r.right > card.right - 4 || r.left < card.left + 4) out.push(`kontrolka wystaje poza kartę (${el.closest('.set-row')?.querySelector('b')?.firstChild?.textContent ?? el.className})`);
      }
      return out;
    });
    for (const text of bad) errors.push(`${where}: ${text}`);
  };
  // (the title bar has no Hammer+ pill any more: the page opens from the Sklep – „Co daje Hammer+?”)
  const plusPill = () => page.evaluate(() => HS.go('plus'));

  // Off: the page behind the pill – what it gives, where the code goes.
  await page.evaluate(() => window.__emit('task:progress', { label: 'Instalacja: Sodium', done: 8, total: 8 })); // the task card from before goes away
  await page.waitForTimeout(1700);
  await noToasts();
  await plusPill();
  await count('#tb-plus', 0);
  await count('.plus-badge', 0);
  await count('.perk', 13); // (the skies are free for everybody since 2.1.1)
  await shot('40-hammerplus-wylaczony');
  await fits('Hammer+ wyłączony');
  await small('40b-hammerplus-wylaczony-male-okno', () => fits('Hammer+ wyłączony, małe okno'));
  // A code that is not a code.
  await page.locator('.input.code').fill('moj-kod-123');
  await page.locator('button', { hasText: 'Aktywuj' }).click();
  await shot('41-hammerplus-zly-kod');
  await noToasts();
  // A code for another account, and one that ran out.
  await page.evaluate(() => window.__plus(false, 'wrong-account'));
  await shot('42-hammerplus-inne-konto');
  await page.evaluate(() => window.__plus(false, 'expired'));
  await shot('43-hammerplus-wygasl');
  await page.evaluate(() => window.__plus(false));
  // Hammer+ belongs to the Minecraft account: on a second computer it comes back by itself after signing in – nothing to
  // click, only a short note (services → restorePlus tells the window 'plus:restored').
  await page.evaluate(() => {
    window.__plus(true);
    window.__emit('plus:restored', window.__plusStatus());
  });
  await page.waitForSelector('.plus-badge', { timeout: 20000 }).catch(() => null);
  await count('.plus-badge', 1);
  await page.waitForTimeout(400);
  await shot('43b-hammerplus-wrocil-sam-z-konta');
  await noToasts();
  await page.evaluate(() => window.__plus(false));
  await count('.plus-badge', 0);

  // The locked features, each with its gold marker.
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await shot('44-wyglad-bez-hammerplus');
  await fits('Wygląd bez Hammer+');
  await small('44b-wyglad-bez-hammerplus-male-okno', async () => {
    await viewTop('h2', 'Wygląd');
    await fits('Wygląd bez Hammer+, małe okno');
  });
  await viewTop('h2', 'Kopie światów i chmura');
  await shot('45-kopie-chmura-bez-hammerplus');
  await page.locator('.plus-locked').first().click(); // a locked control leads to the Hammer+ page
  await count('.plus-page', 1);
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.swatch.custom.locked').click();
  await count('.plus-page', 1);
  // Motywy launchera without Hammer+: „Domyślny” is on, the other themes are locked and lead to the Hammer+ page.
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await count('.theme-tile', 6);
  await count('.theme-tile.locked', 5);
  await count('.theme-tile.locked .theme-lock', 5);
  await count('.theme-tile.on[data-theme="default"]', 1);
  await page.locator('.theme-tile[data-theme="nether"]').click();
  await count('.plus-page', 1);
  await count('html[data-theme]', 0);
  await nav('Światy');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Kopie zapasowe');
  await shot('46-swiaty-kopie-bez-hammerplus');
  /* ── Szafa without Hammer+: what is locked carries its price ── */
  await nav('Szafa');
  await page.waitForTimeout(600);
  await wardrobe('outfits');
  await count('.k-outfit[data-outfit]', 3);
  await count('.k-outfit .plus-locked', 3);
  await shot('47-szafa-zestawy-bez-hammerplus');
  // The two free Hammer capes can be worn, the others and one's own picture are dark with a lock and their price in młotki
  // (the designer opens for everyone – trying designs is free).
  await wardrobe('capes');
  await count('.wd-tile.k-cape.locked', PAID_CAPES + 1);
  await count('.wd-tile.k-cape.locked .hm-amt', PAID_CAPES + 1);
  await count(thing('designer', ':not(.locked)'), 1);
  await page.locator(thing('cape/ember')).click();
  await page.waitForTimeout(400);
  await count(thing('cape/ember', '.on'), 1);
  await noToasts();
  await shot('48-szafa-peleryny-bez-hammerplus');
  // A locked cape opens the Sklep's window for it (the price against the wallet) – Hammer+ is one click from there.
  await page.locator(thing('cape/gold')).click();
  await page.waitForTimeout(900);
  await count('.modal .shop-buy', 1);
  await shot('48a-szafa-peleryna-z-klodka-w-sklepie');
  await page.locator('.shop-buy-plus').click();
  await count('.plus-page', 1);
  // Every place: „Bez …” is on, everything of the clothes, wings, halos, hats, pets, trails… is dark with a price.
  let lockedLooks = 0;
  const allLooks = await page.evaluate(() => window.__cosmetics.filter((c) => !c.season).length);
  for (const slot of ['shirt', 'pants', 'shoes', 'hands', 'hat', 'face', 'neck', 'back', 'wings', 'pet', 'elytra', 'boat', 'horse', 'halo', 'aura', 'trail']) {
    await wardrobe('extras', slot);
    await count('.wd-tile.on', 1);
    await count('.wd-tile.locked:not(:has(.hm-amt))', 0);
    lockedLooks += await page.locator('.wd-tile.locked').count();
  }
  if (lockedLooks !== allLooks) errors.push(`Szafa bez Hammer+: ${lockedLooks} zamkniętych kafelków zamiast ${allLooks}`);
  await wardrobe('extras', 'shirt');
  await shot('48b0-szafa-ubrania-bez-hammerplus');
  await wardrobe('extras', 'wings');
  await shot('48b-szafa-dodatki-bez-hammerplus');
  await small('48b2-szafa-dodatki-bez-hammerplus-male-okno', () => fits('Szafa → Dodatki, małe okno'));
  // Przedmioty: the six items one at a time, every skin with a price; a locked one in the Sklep's window – in the figure's hand.
  let lockedItems = 0;
  for (const slot of ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod']) {
    await wardrobe('items', slot);
    await count('.wd-tile.on', 1);
    lockedItems += await page.locator('.wd-tile.locked').count();
  }
  if (lockedItems !== ITEM_LIST.length) errors.push(`Szafa → Przedmioty bez Hammer+: ${lockedItems} zamkniętych kafelków zamiast ${ITEM_LIST.length}`);
  await wardrobe('items', 'sword');
  await count('.wd-tile .isk-pic.moving', ITEM_LIST.filter((c) => c.slot === 'sword' && c.frames > 1).length);
  await shot('48b4-szafa-przedmioty-bez-hammerplus');
  await fits('Szafa → Przedmioty');
  await page.locator(thing('sword/sword_fire')).click();
  await page.waitForTimeout(1200);
  await count('.modal .shop-buy', 1);
  await shot('48b6-szafa-przedmiot-w-sklepie');
  await closeModal();
  // Efekty: free for everybody (the colour of the glint is Hammer+) – nine kill effects, their options once one is on.
  await wardrobe('effects', 'killfx');
  await count('.wd-tile.fxt', 10);
  await count('.wd-tile .fxp', 9);
  await page.locator('[data-effect="kill_cards"]').click();
  await page.waitForTimeout(400);
  await count('.fxo-row', 5);
  await count('.wd-worn[data-worn="effects"]', 1);
  await shot('48b7-szafa-efekty-zabojstwo');
  await fits('Szafa → Efekty');
  await wardrobe('effects', 'swordtrail');
  await page.locator('[data-effect="trail_gradient"]').click();
  await page.waitForTimeout(400);
  await count('.fxo-row', 9);
  await page.locator('.fxo').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot('48b7b-szafa-efekty-slad-miecza');
  await small('48b7c-szafa-efekty-male-okno', () => fits('Szafa → Efekty, małe okno'));
  for (const id of ['hitfx', 'aura', 'jumpring', 'dissolve']) {
    await wardrobe('effects', id);
    await count('.wd-tile.fxt.locked', 0);
  }
  await wardrobe('effects', 'glintcolor');
  await count('.wd-tile.fxt.locked', 9);
  await shot('48b7d-szafa-efekty-polysk');
  for (const id of ['killfx', 'swordtrail']) {
    await wardrobe('effects', id);
    await page.locator(`[data-effect="${id}:none"]`).click();
    await page.waitForTimeout(300);
  }
  await count('.wd-worn[data-worn="effects"]', 0);
  // Energia, live round the figure and with the player's own skin on the tiles; the jump ring; a kill beside the figure.
  await wardrobe('effects', 'aura');
  await page.locator('[data-effect="aura_circle"]').click();
  await page.waitForFunction(() => HS.figure3d.debug().stages.some((s) => s.layer?.energy?.style === 'aura_circle') && document.querySelectorAll('.wd-tile .fxp>.own-fig.there').length === 4, null, { timeout: 30000 }).catch(() => errors.push('Szafa → Efekty: Energia nie biegnie wokół postaci albo kafelki nie mają skórki gracza'));
  await page.waitForTimeout(700);
  await shot('48b7e-szafa-energia-na-postaci');
  await wardrobe('effects', 'jumpring');
  await page.locator('[data-effect="ring_double"]').click();
  await page.waitForTimeout(700);
  await shot('48b7f-szafa-krag-skoku-na-postaci');
  await wardrobe('effects', 'killfx');
  await page.locator('[data-effect="kill_bolt"]').click();
  await page.waitForTimeout(500);
  await count('.wd-show:not([hidden]) .fxp.big', 1);
  await shot('48b7g-szafa-zabojstwo-obok-postaci');
  for (const id of ['killfx', 'jumpring', 'aura']) {
    await wardrobe('effects', id);
    await page.locator(`[data-effect="${id}:none"]`).click();
    await page.waitForTimeout(300);
  }
  await count('.wd-show:not([hidden])', 0);
  // … and at the end of the row: 20 titles for sale, „Hammer+”, and 8 to earn (two are done), 12 entrances.
  await wardrobe('effects', 'title');
  await count('.wd-tile.k-title.locked', 21); // (twenty for sale and „Hammer+”, for who has it)
  await count('.ttl-goal', 8);
  await count('.ttl-goal.done', 2);
  await count('.ttl-word', 0); // every title has its picture
  await shot('48b8-szafa-efekty-tytuly');
  await page.locator('.ttl-earn').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot('48b9-szafa-efekty-do-zdobycia');
  await small('48b9b-szafa-tytuly-male-okno', () => fits('Szafa → Efekty → Tytuł, małe okno'));
  await wardrobe('effects', 'entrance');
  await count('.wd-tile.k-entrance.locked', 12);
  await page.waitForFunction(() => document.querySelectorAll('.wd-tile.k-entrance .own-fig.there').length === 12, null, { timeout: 30000 }).catch(() => errors.push('Szafa → Wejście: nie na każdym kafelku stoi skórka gracza'));
  await shot('48b10-szafa-efekty-wejscia');
  await page.locator(thing('entrance/entrance_portal')).hover();
  await page.waitForTimeout(900);
  await count('.wd-figure>.ent-stage', 2);
  await shot('48b10b-szafa-wejscie-wokol-postaci');
  await page.mouse.move(300, 300);
  // Styl: ten ways of walking and eight poses, each on the player's own skin; one under the mouse is played by the figure at once.
  for (const [slot, n, id] of [['walk', 10, 'walk/walk_ninja'], ['pose', 8, 'pose/pose_think']]) {
    await wardrobe('styles', slot);
    await count('.wd-tile.k-emote.locked', n);
    await page.waitForFunction((k) => document.querySelectorAll('.wd-tile .hemote-ico.has-fig canvas.emote-still').length === k, n, { timeout: 30000 }).catch(() => errors.push(`Szafa → Styl: ${slot} – nie każdy kafelek ma figurkę`));
    await page.locator(thing(id)).hover();
    await page.waitForFunction((k) => HS.figure3d.debug().stages[0]?.moves === k, id.split('/')[1], { timeout: 30000 }).catch(() => errors.push(`Szafa → Styl: figura nie pokazuje „${id}”`));
    await page.waitForTimeout(700);
    await shot(`48b10-szafa-styl-${slot === 'walk' ? 'chod' : 'poza'}`);
    await fits(`Szafa → Styl → ${slot}`);
  }
  await small('48b10b-szafa-styl-male-okno', () => fits('Szafa → Styl, małe okno'));
  // … the graffiti (four are free) and the emotes.
  await wardrobe('styles', 'spray');
  await count('.wd-tile.k-spray', SPRAY_LIST.length);
  await count('.wd-tile.k-spray:not(.locked)', 4);
  await shot('48b11-szafa-styl-graffiti');
  // Emotki: four free ones (the high five is played by two), the others with a price; every one shows its figure.
  await wardrobe('styles', 'emote');
  await count('.wd-tile.k-emote', PAID_EMOTES + FREE_EMOTES);
  await count('.wd-tile.k-emote.locked', PAID_EMOTES);
  await count('.wd-tile.k-emote .wd-duo', 8); // three for two, five for a crew
  await page.waitForFunction((n) => document.querySelectorAll('.wd-tile .hemote-ico.has-fig canvas.emote-still').length === n, PAID_EMOTES + FREE_EMOTES, { timeout: 30000 }).catch(() => errors.push('Szafa → Emotki: nie każda emotka ma figurkę'));
  await shot('48b3-szafa-emotki-bez-hammerplus');
  await page.locator(thing('emote/shrug')).click();
  await page.waitForSelector('.modal .emote-view .shop-stage.live .emote-canvas', { timeout: 30000 }).catch(() => errors.push('Szafa → Emotki: emotka nie gra w oknie'));
  await page.waitForTimeout(900);
  await count('.modal .emote-view .emote-name', 1);
  await count('.modal .emote-view .shop-buy-own', 1);
  await shot('48b8-szafa-emotka-gra');
  await closeModal();
  await page.locator(thing('emote/highfive')).click();
  await page.waitForSelector('.modal .emote-view .emote-stage.duo .emote-canvas', { timeout: 30000 }).catch(() => errors.push('Szafa → Emotki: emotka w duecie nie gra w oknie'));
  await page.waitForTimeout(1500);
  await count('.modal .emote-view .emote-name', 2);
  await shot('48b9-szafa-emotka-w-duecie-z-botem');
  await closeModal();
  await count('.modal', 0);
  // Szukaj: over every kind at once.
  await page.locator('.wd-panel .wd-search-input').fill('ognist');
  await page.waitForTimeout(500);
  await count('.wd-tile', 9);
  await shot('48b12-szafa-szukaj');
  await page.locator('.wd-panel .wd-search-input').press('Escape');

  /* ── Sklep (without Hammer+): the season, the Witryna, the catalogue, buying, the packs ── */
  await nav('Sezon');
  await page.waitForTimeout(900);
  await count('.sn-slot.plus', 30);
  await count('.sn-slot.open', 1);
  await noToasts();
  await shot('48s-sezon');
  await fits('Sezon');
  await small('48s2-sezon-male-okno', () => fits('Sezon, małe okno'));
  await page.locator('.sn-slot[data-reward="15:plus"]').click();
  await page.waitForTimeout(900);
  await shot('48s3-sezon-nagroda');
  await closeModal();
  // the battle pass with a promotion: on the card, in its window, on „Hammer+ i młotki” (further down)
  await page.evaluate(() => window.__season({ pass: { price: 420, full: 600, percent: 30, until: Date.now() + 2 * 864e5 + 4 * 3600e3 } }));
  await page.waitForTimeout(300);
  await shot('48s3b-battle-pass-promocja');
  await small('48s3c-battle-pass-male-okno', () => fits('Battle pass, małe okno'));
  await page.locator('.sn-pass .shop-plus-go').click();
  await page.waitForTimeout(700);
  await shot('48s3d-battle-pass-okno');
  await closeModal();
  for (const [name, what] of [['48s4-sezon-2', { n: 2, level: 21 }], ['48s5-sezon-3', { n: 3, level: 5 }], ['48s6-sezon-przed-startem', 'before']]) {
    await page.evaluate((w) => window.__season(w), what);
    await page.waitForTimeout(900);
    await shot(name);
  }
  await page.evaluate(() => window.__season({ mode: 'run', n: 1, level: 12 }));
  await nav('Sklep');
  await page.waitForTimeout(900);
  await count('.shop-podium.figured', 3);
  await count('.shop-mini', 5);
  await count('.shop-plus-card', 1);
  await count('#tb-hammers:not([hidden])', 1);
  await count('.shop-banner .sb-slide', 1); // the owner's featured offer in the dock (one by default here)
  await count('.shop-banner .sb-dot', 0);
  await noToasts();
  await shot('48g-sklep');
  await fits('Sklep');
  await small('48g2-sklep-male-okno', () => fits('Sklep, małe okno'));
  await page.locator('.shop-all').click();
  await page.waitForTimeout(500);
  await count('.shop-tab', 19); // „Wszystko”, „Nowe rzeczy” and the 17 shelves – no sky shelf (skies are not sold)
  await shot('48h-katalog');
  await small('48h0-katalog-male-okno', () => fits('Katalog, małe okno'));
  for (const [tab, n] of [['clothes', sold('shirt', 'pants', 'shoes', 'hands')], ['cape', PAID_CAPES + 2], ['wings', sold('wings')], ['halo', sold('halo')], ['hat', sold('hat')], ['gear', sold('face', 'neck', 'back')], ['pet', sold('pet')], ['aura', sold('aura')], ['trail', sold('trail')], ['title', 20], ['entrance', 12], ['moves', 18], ['spray', SPRAY_LIST.filter((c) => !c.free).length], ['items', ITEM_LIST.length], ['emote', PAID_EMOTES]]) {
    await page.locator(`.shop-tab[data-tab="${tab}"]`).click();
    await page.waitForTimeout(150);
    await page.locator('.shop-scroll').evaluate((el) => ((el.scrollTop = el.scrollHeight), new Promise((r) => setTimeout(r, 120))));
    await count('.shop-item', n);
    await page.locator('.shop-scroll').evaluate((el) => (el.scrollTop = 0));
    if (tab === 'emote') await count('.shop-item .duo-mark', 6); // two for two, four for a crew
    if (['clothes', 'gear', 'aura', 'cape', 'pet', 'title', 'entrance', 'moves', 'spray', 'items', 'emote'].includes(tab)) {
      await page.waitForTimeout(350);
      await shot(`48h-katalog-${tab}`);
    }
  }
  await fits('Katalog → Emotki');
  // Styl in the Sklep: a title stands over the player's own nickname, an entrance goes off round the player, a graffiti is on a wall.
  for (const [tab, key, part] of [['title', 'title/title_boss', '.shop-stage-tag .ttl-nick, .sty-figure .ttl-nick'], ['entrance', 'entrance/entrance_smoke', '.ent-stage.front img'], ['spray', 'spray/spray_wolf', '.spr-pic.big']]) {
    await page.locator(`.shop-tab[data-tab="${tab}"]`).click();
    await page.locator(`.shop-item[data-key="${key}"]`).click();
    await page.waitForTimeout(900);
    await count(`.modal .shop-stage :is(${part})`, 1);
    await shot(`48h1-sklep-okno-${tab}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
  await page.locator('.shop-tab[data-tab="emote"]').click();
  // Emotki in the Sklep: every tile shows the emote on the player's own skin; its window plays it in a loop – a duo
  // emote together with Hammer Bot, with „Ty” and „Hammer Bot” under the two.
  await page.waitForFunction((n) => document.querySelectorAll('.shop-item .shop-emote.has-fig canvas.emote-still').length === n, PAID_EMOTES, { timeout: 30000 }).catch(() => errors.push('Sklep → Emotki: nie każda emotka ma figurkę'));
  await page.locator('.shop-item[data-key="emote/jacks"]').click();
  await page.waitForSelector('.modal .shop-stage.live .emote-canvas', { timeout: 30000 }).catch(() => errors.push('Sklep: emotka nie gra w oknie'));
  await page.waitForTimeout(1300);
  await count('.modal .shop-stage.live .emote-name', 1);
  await shot('48h3-sklep-okno-emotki');
  await small('48h4-sklep-okno-emotki-male-okno');
  await closeModal();
  await page.locator('.shop-item[data-key="emote/duodance"]').click();
  await page.waitForSelector('.modal .shop-stage.live .emote-stage.duo .emote-canvas', { timeout: 30000 }).catch(() => errors.push('Sklep: emotka w duecie nie gra w oknie'));
  await page.waitForTimeout(1700);
  await count('.modal .shop-stage.live .emote-name', 2);
  await shot('48h5-sklep-okno-emotki-w-duecie');
  await closeModal();
  await count('.modal', 0);
  // One thing: the window with it on the player's own figure and the price against the wallet – bought, it is put on at once.
  await page.locator('.shop-tab[data-tab="wings"]').click();
  await page.locator('.shop-item[data-key="wings/angel"]').click();
  await page.waitForTimeout(1100);
  await count('.modal .shop-buy', 1);
  await shot('48i-sklep-okno-rzeczy');
  await small('48i2-sklep-okno-rzeczy-male-okno');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(700);
  await count('.modal .shop-buy-own', 1);
  await noToasts();
  await shot('48j-sklep-kupione');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await count('.shop-item.owned[data-key="wings/angel"]', 1);
  await noToasts();
  // A skin of the sword (Przedmioty): bought, it goes into the hand.
  await page.locator('.shop-tab[data-tab="items"]').click();
  await page.locator('.shop-item[data-key="sword/sword_fire"]').click();
  await page.waitForTimeout(1100);
  await shot('48i3-sklep-okno-skorki-miecza');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(700);
  await count('.modal .shop-buy-own', 1);
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await count('.shop-item.owned[data-key="sword/sword_fire"]', 1);
  await noToasts();
  // Not enough młotki: the window says how many are missing and leads to the packs.
  await page.locator('.shop-tab[data-tab="exclusive"]').click();
  await count('.shop-item.excl', 2);
  await page.waitForTimeout(300);
  await shot('48k-sklep-tylko-w-sklepie');
  await page.locator('.shop-item[data-key="item/c0ffee1234"]').click();
  await page.waitForTimeout(500);
  await count('.modal .shop-buy-line.short', 1);
  await shot('48l-sklep-brakuje-mlotkow');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(300);
  await count('.modal', 0);
  await count('.shop-pack', 3);
  await count('.shop-pack.best', 1);
  await count('.shop-hist-row', 4);
  await shot('48m-sklep-mlotki');
  await fits('Sklep → Młotki');
  await small('48m2-sklep-mlotki-male-okno', () => fits('Sklep → Młotki, małe okno'));
  // „Zaproś znajomego” stands where „Masz kod?” was (the owner, 18 December) – the code goes in the window before paying.
  await count('.shop-money .refer-card', 1);
  await count('.shop-money .shop-code', 0);
  await page.locator('.shop-money .refer-card').scrollIntoViewIfNeeded();
  await shot('48m3-sklep-zapros-znajomego');
  await small('48m3b-sklep-zapros-znajomego-male-okno', async () => (await page.locator('.shop-money .refer-card').scrollIntoViewIfNeeded(), fits('Sklep → Młotki z „Zaproś znajomego”, małe okno')));
  // A pack: first the window before Stripe – „Kod twórcy albo promocyjny” right above the box „Chcę dostać zakup od
  // razu…”, and „Przejdź do płatności” waits for the box.
  await page.locator('.shop-pack[data-pack="p2500"] .btn').click();
  await page.waitForTimeout(400);
  await count('.modal .sm-buy-codebox .shop-code-form', 1);
  await count('.modal .sm-consent-input:not(:checked)', 1);
  await count('.modal .sm-consent-pay[disabled]', 1);
  if (!(await page.evaluate(() => document.querySelector('.modal .sm-buy-codebox')?.nextElementSibling?.matches('.sm-consent')))) throw new Error('The code field must stand right above the consent box');
  await shot('48m6-sklep-zgoda-przed-platnoscia');
  // a code that is not for this says why under the field; a good one names the creator and lowers the price at once
  await page.locator('.modal .shop-code-form .input').fill('zima10');
  await page.locator('.modal .shop-code-form .btn').click();
  await page.waitForTimeout(500);
  await count('.modal .shop-code-error:not([hidden])', 1);
  await noToasts();
  await shot('48m4-sklep-kod-nie-dziala');
  await page.locator('.modal .shop-code-form .input').fill('stream10');
  if ((await page.locator('.modal .shop-code-form .input').inputValue()) !== 'STREAM10') throw new Error('The code field must write in capitals');
  await count('.modal .shop-code-error:not([hidden])', 0);
  await page.locator('.modal .shop-code-form .btn').click();
  await page.waitForTimeout(500);
  await count('.modal .sm-buy-on', 1);
  await count('.modal .sm-buy-price s', 1); // the price before the code, crossed out
  if ((await page.locator('.modal .sm-buy-price b').innerText()) !== '18,70 zł') throw new Error('The pack must cost its price with the code');
  if (!/−15%/.test(await page.locator('.modal .shop-code-off').innerText())) throw new Error('The code must show the pack\'s own percent');
  await shot('48m5-sklep-kod-tworcy');
  await small('48m5b-sklep-kod-tworcy-male-okno');
  await page.locator('.modal .sm-consent').click();
  await count('.modal .sm-consent-pay:not([disabled])', 1);
  await page.locator('.modal .sm-consent-pay').click();
  await page.waitForTimeout(500);
  await count('.modal .shop-pay', 1);
  if ((await page.evaluate(() => window.__paidConsent)) !== true) throw new Error('The payment must go with the ticked box');
  if ((await page.evaluate(() => window.__paidWith)) !== 'STREAM10') throw new Error('The pack must be paid with the typed code');
  await shot('48n-sklep-platnosc');
  await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
  await page.waitForTimeout(500);
  await count('.modal .shop-pay', 1);
  await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
  await page.waitForTimeout(600);
  await count('.modal', 0);
  await count('.shop-hist-row', 5);
  // STREAM10 is a creator code and the account supported nobody, so it started „Wspieraj twórcę” too: the next window
  // before paying fills that code in by itself („Wpisany sam”) – „Usuń kod” leaves it out.
  if (JSON.stringify(await page.evaluate(() => window.__supportTyped)) !== '["STREAM10"]') throw new Error('A creator code typed when buying must start „Wspieraj twórcę” once');
  await page.locator('.sm-plan[data-plan="p30"] .btn').click();
  await page.waitForTimeout(700);
  await count('.modal .sm-buy-on .shop-code-from', 1);
  if ((await page.locator('.modal .sm-buy-price b').innerText()) !== '12,60 zł') throw new Error('Hammer+ must cost its price with the supported creator\'s code');
  await shot('48n2-sklep-kod-wpisany-sam');
  await page.locator('.modal .sm-buy-on button', { hasText: 'Usuń kod' }).click();
  await page.waitForTimeout(300);
  await count('.modal .sm-buy-on', 0); // removed by hand – the field is empty again
  await count('.modal .sm-buy-price s', 0);
  await page.locator('.modal-foot .btn', { hasText: 'Anuluj' }).click();
  await page.waitForTimeout(300);
  await count('.modal', 0);
  await noToasts();
  await top();
  await shot('48o-sklep-mlotki-po-zakupie');
  // The player has a creator code of their own and somebody bought with it: the reward is in the history.
  await page.evaluate(() => window.__creatorReward());
  await page.waitForTimeout(300);
  await count('.shop-hist-row', 6);
  await count('.shop-hist-code', 1);
  await page.locator('.shop-hist-card').scrollIntoViewIfNeeded();
  await shot('48o2-sklep-nagroda-za-kod-tworcy');
  await top();
  // Now the shop-only cape (an OG edition with a number) can be bought – and worn without Hammer+.
  await page.evaluate(() => HS.shopUi.openCatalog('exclusive'));
  await page.waitForTimeout(400);
  await page.locator('.shop-item[data-key="item/c0ffee1234"]').click();
  await page.waitForTimeout(500);
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(700);
  await count('.modal .shop-buy-own', 1);
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await noToasts();
  // The wardrobe shows what was bought: the wings and the cape are open and on, without Hammer+.
  await nav('Szafa');
  await page.waitForTimeout(700);
  await wardrobe('extras', 'wings');
  await count(thing('wings/angel', '.on:not(.locked)'), 1);
  await count('.wd-strip', 1);
  await shot('48q-szafa-z-zakupami');
  await fits('Szafa z zakupami');
  await wardrobe('capes');
  await count(thing('item/c0ffee1234c0ffee', '.on'), 1);
  await count('.wd-worn[data-worn]', 3); // the cape, the wings and the sword
  // Przekuwanie: the sword one has bought – a colour, a glow, specks and a word, before and after.
  await page.evaluate(() => HS.reforgeUi.open('sword/sword_fire'));
  await page.waitForTimeout(1000);
  await count('.rf-figure.figured', 2);
  await shot('48t-przekuwanie');
  await page.locator('.x-color [data-color="38b6ff"]').click();
  await page.locator('.x-glow [data-color="a86bff"]').click();
  await page.locator('.x-specks [data-speck="snow"]').click();
  await page.locator('.rf-word').fill('Kowal');
  await page.waitForTimeout(700);
  await shot('48t2-przekuwanie-wybrane');
  await fits('Przekuwanie');
  await small('48t3-przekuwanie-male-okno', () => fits('Przekuwanie, małe okno'));
  // where the word stands: the sword up close, three sliders
  await page.locator('.rf-where').click();
  await page.waitForTimeout(800);
  await count('.rf-place-view.figured', 1);
  await page.locator('.rf-slide input').first().fill('45');
  await page.waitForTimeout(300);
  await shot('48t5-przekuwanie-miejsce-napisu');
  await fits('Przekuwanie, miejsce napisu');
  await small('48t6-przekuwanie-miejsce-male-okno', () => fits('Przekuwanie, miejsce napisu, małe okno'));
  await page.locator('.rf-place footer .btn.primary').click();
  await page.locator('.rf-go').click();
  await page.waitForTimeout(900);
  await count('.rf-extra .chip.ok', 4);
  // … it is the thing's first style now: worn, with the original and „Nowy styl” beside it
  await count('.rf-styles .rf-style', 3);
  await count('.rf-styles [data-style="1"].worn', 1);
  await shot('48t7-przekuwanie-style');
  await noToasts();
  await page.locator('.rf-pick').click();
  await page.waitForTimeout(300);
  await shot('48t4-przekuwanie-lista');
  await page.keyboard.press('Escape');
  // „Edycje limitowane” (js/limited.js): on the podiums with countdowns, the window of one that runs, the wardrobe – the
  // player's own with its day, one that can still be got, one that is over, one still to come.
  await page.evaluate(() => {
    const [H, now] = [3600e3, Date.now()];
    window.__limited({
      'wings/angel': { until: now + 20 * 24 * H }, 'wings/galaxy': { until: now + 53 * H + 60e3 }, 'title/title_legend': { until: now + 7.2 * H }, 'entrance/entrance_meteor': { until: now + 42 * 60e3 },
      'wings/fairy': { until: now - 24 * H }, 'wings/mech': { from: now + 48 * H, until: now + 200 * H },
    });
  });
  await nav('Sklep');
  await page.waitForTimeout(900);
  await noToasts();
  await shot('48q3-sklep-limitowane');
  await page.evaluate(() => HS.shopUi.openCatalog('limited'));
  await page.waitForTimeout(400);
  await count('.shop-items .shop-item', 4);
  await count('.shop-item .lim-left', 3); // (the wings the player has: „Twoje”, no countdown)
  await count('.shop-item .lim-left.hot', 1);
  await shot('48q4-katalog-limitowane');
  await page.locator('.shop-item[data-key="wings/galaxy"]').click();
  await page.waitForTimeout(900);
  await count('.modal .lim-box .lim-num', 1);
  await shot('48q5-sklep-limitowana-okno');
  await closeModal();
  await wardrobe('extras', 'wings');
  await count(`${thing('wings/angel')} .lim-mark.own`, 1);
  await count(`${thing('wings/galaxy')} .lim-mark:not(.own)`, 1);
  await count('.wd-tile.closed', 2);
  await shot('48q6-szafa-limitowane');
  await page.locator(thing('wings/fairy')).click();
  await page.waitForTimeout(900);
  await count('.modal .lim-box.over', 1);
  await count('.modal .shop-buy-price', 0);
  await count('.modal-foot button', 1);
  await shot('48q7-szafa-juz-niedostepna');
  await closeModal();
  await page.evaluate(() => window.__limited({}));
  // Without the Sklep (no connection): the page says so.
  await page.evaluate(() => {
    window.__clearCodes();
    window.__noShop = true;
    HS.state.hammers = null;
  });
  await nav('Sklep');
  await page.waitForTimeout(500);
  await count('.shop-missing', 1);
  await shot('48r-sklep-niedostepny');
  await page.evaluate(() => (window.__noShop = false));
  await page.locator('.shop-missing .btn').click();
  await page.waitForTimeout(900);
  await count('.shop-podium.main .shop-plate', 1);
  // „Mam kod” without Hammer+: a wrong code says so; TEST2026 gives the OG cape from a picture (the window, then „Załóż teraz”),
  // KORONA the Hammer+ crown – both worn without Hammer+, the crown's tile is no longer locked.
  await nav('Szafa');
  await page.waitForTimeout(600);
  await wardrobe('codes');
  await count('.codes-card .code-item', 0);
  await shot('48c-szafa-mam-kod');
  const redeem = async (code) => {
    await page.locator('.code-input').fill(code);
    await page.locator('.code-redeem button').click();
    await page.waitForTimeout(600);
  };
  await redeem('zly-kod');
  await count('.toast', 1);
  await noToasts();
  await redeem('test2026');
  await count('.modal .code-got-pic.og', 1);
  await shot('48d-szafa-kod-nowy-przedmiot');
  await page.locator('.modal button', { hasText: 'Załóż teraz' }).click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await count('.code-item.og.on', 1);
  await redeem('KORONA');
  await page.locator('.modal button', { hasText: 'Załóż teraz' }).click();
  await page.waitForTimeout(500);
  await count('.code-item', 2);
  await count('.wd-code i', 1);
  await noToasts();
  await shot('48e-szafa-przedmioty-z-kodow');
  await wardrobe('extras', 'hat');
  await count(thing('hat/crown', '.on:not(.locked)'), 1);
  await wardrobe('capes');
  await count(thing('item/a1b2c3d4e5f6a7b8', '.on'), 1);
  await shot('48f-szafa-peleryna-z-kodu');
  // LUK: a bow skin on a code – in the hand at once, without Hammer+; its tile in Przedmioty is open.
  await wardrobe('codes');
  await redeem('LUK');
  await count('.modal .code-got-pic .isk-pic', 1);
  await shot('48f2-szafa-kod-na-skorke-luku');
  await page.locator('.modal button', { hasText: 'Załóż teraz' }).click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await count('.code-item.on .code-pic .isk-pic', 1);
  await noToasts();
  await wardrobe('items', 'bow');
  await count(thing('bow/bow_neon', '.on:not(.locked)'), 1);
  await shot('48f3-szafa-luk-z-kodu');
  // the items go before Hammer+ is switched on below (the shots after it show Hammer+ alone)
  await page.evaluate(() => window.__clearCodes());
  await plusPill();
  await count('.plus-page', 1);

  // Paste + activate: everything unlocks, the pill turns gold, the account gets its "+".
  await page.locator('button', { hasText: 'Wklej' }).click();
  await shot('49-hammerplus-wklejony-kod');
  await page.locator('button', { hasText: 'Aktywuj' }).click();
  await page.waitForTimeout(400);
  await count('.plus-badge', 1);
  await count('.plus-hero.on', 1);
  await count('.plus-role', 0); // the 💎 Hammer+ role on Discord follows the code without a box on this page
  await shot('50-hammerplus-aktywny');
  await fits('Hammer+ aktywny');
  await noToasts();
  // Backgrounds and the cloud on the Hammer+ page.
  await page.locator('.picture-ctl button', { hasText: 'Wybierz obraz' }).last().click(); // the in-game menu picture
  await page.waitForTimeout(200);
  await bottom();
  await page.locator('button', { hasText: 'Wyślij do chmury' }).click(); // the shop is not online yet
  await page.waitForTimeout(500);
  await count('.cloud-note', 1);
  await shot('51-hammerplus-chmura-offline');
  await noToasts();
  await small('50b-hammerplus-aktywny-male-okno', async () => {
    await top();
    await fits('Hammer+ aktywny, małe okno');
  });
  await small('51b-hammerplus-chmura-male-okno', async () => {
    await bottom();
    await fits('Hammer+ chmura, małe okno');
  });
  // The shop is online: a copy is sent; then another computer sent a newer one.
  await page.evaluate(() => window.__cloud('ok'));
  await bottom();
  await page.locator('button', { hasText: 'Wyślij do chmury' }).click();
  await page.waitForTimeout(500);
  await count('.cloud-note', 0);
  await shot('52-hammerplus-chmura-wyslana');
  await noToasts();
  await page.evaluate(() => window.__cloud('conflict'));
  await page.locator('button', { hasText: 'Wyślij do chmury' }).click();
  await page.waitForTimeout(500);
  await shot('53-chmura-ktora-kopie');
  await small('53b-chmura-ktora-kopie-male-okno');
  await page.evaluate(() => window.__cloud('ok'));
  await page.locator('.modal button', { hasText: 'Zostaw tę z chmury' }).click();
  await page.waitForTimeout(600);
  await count('.modal', 0);
  await noToasts();
  await bottom();
  await page.locator('button', { hasText: 'Pobierz z chmury' }).click();
  await shot('54-chmura-pobierz-pytanie');
  await confirm();
  await page.waitForTimeout(600);
  await noToasts();
  // The same question when the launcher finds a newer copy by itself after a game.
  await page.evaluate(() => window.__emit('cloud:conflict', { conflict: true, updatedAt: 1, at: Date.now() - 3600e3, cloud: { instances: 1, servers: 1 }, local: { instances: 2, servers: 22 } }));
  await count('.modal', 1);
  await closeModal();

  // Ustawienia → Wygląd with Hammer+: an own colour, an animated background, own pictures.
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.swatch.custom input').evaluate((el) => {
    el.value = '#00007f'; // far too dark for a dark launcher → lightened, and the card says so
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await count('.look-note', 1);
  await shot('55-wyglad-kolor-za-ciemny');
  await page.locator('.swatch.custom input').evaluate((el) => {
    el.value = '#3de0b4';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await count('.look-note', 0);
  await count('.swatch.custom.on', 1);
  await page.locator('.picture-ctl button', { hasText: 'Wybierz obraz' }).first().click(); // the launcher background
  await page.waitForTimeout(300);
  await count('.backdrop.on', 1);
  await viewTop('h2', 'Wygląd');
  await shot('56-wyglad-hammerplus');
  await fits('Wygląd z Hammer+');
  await small('56b-wyglad-hammerplus-male-okno', async () => {
    await viewTop('h2', 'Wygląd');
    await fits('Wygląd z Hammer+, małe okno');
  });
  await nav('Graj');
  await page.waitForTimeout(500);
  await shot('57-graj-wlasny-kolor-i-tlo');
  await nav('Instancje');
  await shot('57b-instancje-wlasne-tlo');
  await nav('Mody');
  await page.waitForTimeout(400);
  await shot('57c-mody-wlasne-tlo');
  // The three animated backgrounds (without the own picture, so they also show behind the other pages).
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.picture-ctl button[title="Usuń tło launchera"]').click();
  await count('.backdrop.on', 0);
  for (const [label, file] of [['Zorza', '58-graj-zorza'], ['Kuźnia', '59-graj-kuznia'], ['Gwiazdy', '60-graj-gwiazdy']]) {
    await nav('Ustawienia');
    await viewTop('h2', 'Wygląd');
    await page.locator('.fx-tile', { hasText: label }).click();
    await count('.fx-tile.on', 1);
    if (label === 'Zorza') {
      await viewTop('h2', 'Wygląd');
      await shot('58a-wyglad-animowane-tla');
    }
    await nav('Graj');
    await page.waitForTimeout(900);
    await shot(file);
  }
  await nav('Serwery');
  await page.waitForTimeout(400);
  await shot('60b-serwery-gwiazdy-w-tle');
  await small('60c-graj-gwiazdy-male-okno', () => nav('Graj'));
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.fx-tile', { hasText: 'Klasyczne' }).click();
  await page.locator('.swatch[title="Pomarańczowy"]').click();
  await count('.swatch.on[title="Pomarańczowy"]', 1);

  /* ── Motywy launchera (Hammer+): the picker, and the whole window in each theme ── */
  const pickTheme = async (id) => {
    await nav('Ustawienia');
    await viewTop('h2', 'Wygląd');
    await page.locator(`.theme-tile[data-theme="${id}"]`).click();
    await count(`.theme-tile.on[data-theme="${id}"]`, 1);
    await count(id === 'default' ? 'html[data-theme]' : `html[data-theme="${id}"]`, id === 'default' ? 0 : 1);
  };
  const stillBackground = (expected) => count('#theme-bg.still', expected ? 1 : 0);
  const motionSwitch = () => page.locator('.set-row', { has: page.locator('.txt > b', { hasText: 'Ruchome tło' }) }).locator('.switch');
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // the window is in front: nothing holds the background
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await count('.theme-tile.locked', 0);
  await count('.theme-pic canvas', 6);
  await shot('58m-wyglad-motywy');
  await pickTheme('nether');
  await count('#theme-bg canvas', 1);
  await count('.swatches.theme-off', 1);
  await count('.fx-pick.theme-off', 1);
  await stillBackground(false);
  await viewTop('h2', 'Wygląd');
  await shot('58n-wyglad-motyw-nether');
  await nav('Graj');
  await page.waitForTimeout(1200);
  await shot('58o-graj-nether');
  await pickTheme('end');
  await count('#theme-bg', 1);
  await nav('Graj');
  await page.waitForTimeout(1200);
  await shot('58p-graj-end');
  await small('58p2-graj-end-male-okno', () => nav('Graj'));
  await nav('Mody');
  await page.waitForTimeout(500);
  await shot('58q-mody-end');
  for (const id of ['ocean', 'cherry', 'deepdark']) {
    await pickTheme(id);
    await nav('Graj');
    await page.waitForTimeout(1200);
    await shot(`58r-graj-${id}`);
  }
  // The background stands still while the game runs, with „Ruchome tło” off and when the system limits animations.
  await pickTheme('nether');
  await page.evaluate(() => (HS.state.running.set('hammershop', 'running'), HS.bus.emit('game')));
  await stillBackground(true);
  await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
  await stillBackground(false);
  await viewTop('h2', 'Wygląd');
  await motionSwitch().click();
  await stillBackground(true);
  await motionSwitch().click();
  await stillBackground(false);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stillBackground(true);
  await nav('Graj');
  await shot('58s-graj-nether-bez-ruchu');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await stillBackground(false);
  // Hammer+ ends: the default look comes back at once (the theme stays stored for when Hammer+ is back).
  await page.evaluate(() => window.__plus(false, 'expired'));
  await page.waitForTimeout(400);
  await count('html[data-theme]', 0);
  await count('#theme-bg', 0);
  await page.evaluate(() => window.__plus(true));
  await page.waitForTimeout(400);
  await count('html[data-theme="nether"]', 1);
  await pickTheme('default');
  await count('#theme-bg', 0);
  await noToasts();

  /* ── Święta: the shop switches the seasonal look on (the admin panel's „Motyw sezonowy”) – snow and lights for
     everyone, a theme the player picked stays on top, „Motyw świąteczny” turns it off, the end of the season brings
     the normal look back ── */
  const seasonRow = () => page.locator('.set-row', { has: page.locator('.txt > b', { hasText: 'Motyw świąteczny' }) });
  await count('.set-row:has(.txt > b:has-text("Motyw świąteczny"))', 0);
  await page.evaluate(() => window.__feed({ season: 'christmas' }));
  await count('html[data-theme="christmas"]', 1);
  await count('#theme-bg canvas', 1);
  await count('.set-row:has(.txt > b:has-text("Motyw świąteczny"))', 1);
  await count('.theme-tile.on[data-theme="default"]', 1);
  await count('.swatches.theme-off', 1);
  await viewTop('h2', 'Wygląd');
  await page.waitForTimeout(800);
  await shot('58t-wyglad-swieta');
  await nav('Graj');
  await page.waitForTimeout(1500);
  await shot('58u-graj-swieta');
  await nav('Mody');
  await page.waitForTimeout(600);
  await shot('58v-mody-swieta');
  await pickTheme('end'); // the player's own theme wins
  await nav('Ustawienia');
  await viewTop('h2', 'Wygląd');
  await page.locator('.theme-tile[data-theme="default"]').click();
  await count('html[data-theme="christmas"]', 1);
  await seasonRow().locator('.switch').click();
  await count('html[data-theme]', 0);
  await count('#theme-bg', 0);
  await seasonRow().locator('.switch').click();
  await count('html[data-theme="christmas"]', 1);
  await page.evaluate(() => window.__feed({ season: null })); // „Zwykły” in the panel, or 6 January
  await count('html[data-theme]', 0);
  await count('#theme-bg', 0);
  await count('.set-row:has(.txt > b:has-text("Motyw świąteczny"))', 0);
  await noToasts();

  // Automatic world backups and the cloud in Ustawienia and Światy.
  await viewTop('h2', 'Kopie światów i chmura');
  // (automatic backups are on by default – with Hammer+ the switch is simply on)
  await count('.set-row:has-text("Automatyczne kopie światów") input:checked', 1);
  await page.locator('.set-row', { hasText: 'Automatyczne kopie światów' }).locator('select').selectOption('8');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Kopie światów i chmura');
  await shot('61-kopie-chmura-hammerplus');
  await fits('Kopie światów i chmura');
  await small('61b-kopie-chmura-male-okno', async () => {
    await viewTop('h2', 'Kopie światów i chmura');
    await fits('Kopie światów i chmura, małe okno');
  });
  await page.evaluate(() => window.__autoBackups());
  await nav('Światy');
  await page.waitForTimeout(400);
  await viewTop('h2', 'Kopie zapasowe');
  await count('.auto-backup input:checked', 1);
  await shot('62-swiaty-kopie-automatyczne');
  await fits('Światy z Hammer+');
  await small('62b-swiaty-kopie-automatyczne-male-okno', async () => {
    await viewTop('h2', 'Kopie zapasowe');
    await fits('Światy z Hammer+, małe okno');
  });
  // A backup the launcher finished by itself shows up without a click.
  await page.evaluate(() => window.__emit('worlds:backups', { instanceId: 'hammershop' }));
  await page.evaluate(() => window.__emit('toast', { kind: 'ok', text: 'Automatyczna kopia świata „Nasz survival” jest gotowa.' }));
  await top();
  await shot('62c-swiaty-kopia-gotowa');
  await noToasts();

  // Sklep with Hammer+: the day's młotki wait (a gift in the menu, a dot on the counter) – one click takes them.
  await nav('Sklep');
  await page.waitForTimeout(900);
  await count('.shop-daily.ready', 1);
  await count('#tb-hammers.gift', 1);
  await noToasts();
  await shot('62d-sklep-hammerplus');
  await page.locator('.shop-daily .btn.primary').click();
  await page.waitForTimeout(600);
  await count('.shop-daily.done', 1);
  await count('#tb-hammers.gift', 0);
  await noToasts();
  await shot('62e-sklep-mlotki-odebrane');
  // A thing Hammer+ lends can be kept for good, for less.
  await page.locator('.shop-podium.main .shop-plate').click();
  await page.waitForTimeout(900);
  await count('.modal .shop-buy-lent', 1);
  await count('.modal .shop-buy-line.off', 2);
  await shot('62f-sklep-zostaw-na-zawsze');
  await closeModal();
  await nav('Sezon');
  await page.waitForTimeout(900);
  await count('.sn-slot.plus.locked', 0);
  await shot('62g-sezon-hammerplus');
  await page.locator('.sn-all').click();
  await page.waitForTimeout(2200);
  await count('.modal .sn-got', 1);
  await shot('62h-sezon-nagrody-odebrane');
  await closeModal();
  await count('.sn-slot.open', 0);
  await page.evaluate(() => window.__clearCodes());
  await nav('Hammer+ i młotki');
  await page.waitForTimeout(400);
  await shot('62i-hammerplus-i-mlotki');

  await nav('Szafa');
  await page.waitForTimeout(700);
  // Everything but titles is open; what is on can be kept for good.
  for (const [slot, id] of [['wings', 'angel'], ['halo', 'halo'], ['hat', 'crown'], ['shirt', 'hoodie'], ['pants', 'jeans'], ['shoes', 'sneakers'], ['hands', 'goldbracelets'], ['face', 'sunglasses'], ['neck', 'goldchain'], ['aura', 'magiccircle'], ['pet', 'fox'], ['trail', 'hearts']]) {
    await wardrobe('extras', slot);
    await count('.wd-tile.locked', 0);
    await page.locator(thing(`${slot}/${id}`)).click();
    await page.waitForTimeout(300);
    await count(thing(`${slot}/${id}`, '.on'), 1);
    await page.locator(`.wd-strip[data-strip="${slot}/${id}"] .btn`).first().waitFor({ timeout: 20000 }).catch(() => errors.push(`Szafa: pasek rzeczy ${slot}/${id} się nie pokazał`));
  }
  for (const [slot, id] of [['sword', 'sword_neon'], ['shield', 'shield_ice']]) {
    await wardrobe('items', slot);
    await count('.wd-tile.locked', 0);
    await page.locator(thing(`${slot}/${id}`)).click();
    await page.waitForTimeout(300);
  }
  await noToasts();
  await wardrobe('extras', 'wings');
  await page.waitForTimeout(600);
  await shot('63-szafa-hammerplus');
  await fits('Szafa z Hammer+');
  await small('63b-szafa-hammerplus-male-okno', () => fits('Szafa z Hammer+, małe okno'));
  await wardrobe('effects', 'title');
  await count('.wd-tile.k-title.locked', 20);
  await wardrobe('effects', 'entrance');
  await count('.wd-tile.k-entrance.locked', 0);
  await wardrobe('styles', 'emote');
  await count('.wd-tile.k-emote.locked', 0);
  await shot('68m-szafa-emotki-hammerplus');
  // Zestawy: everything worn under one name – with a skin of the library (the walk put the default one back before).
  await wardrobe('skins');
  if (!(await page.locator('.wd-tile.k-skin.on').count())) await page.locator('.wd-tile.k-skin', { hasText: 'Alex z lasu' }).locator('.wd-skin').click();
  await count('.wd-tile.k-skin.on', 1);
  await noToasts();
  await page.locator('.wd-save-btn').click();
  await page.waitForTimeout(900);
  await page.locator('.modal input').fill('Na budowanie w nocy');
  await shot('65-nowy-zestaw');
  await small('65b-nowy-zestaw-male-okno');
  await confirm();
  await page.waitForTimeout(600);
  await count('.k-outfit[data-outfit]', 4);
  await count('.k-outfit[data-outfit].on', 1);
  await noToasts();
  await page.waitForTimeout(600);
  await shot('64-szafa-zestawy');
  await page.locator('.k-outfit[data-outfit]', { hasText: 'Na PvP' }).locator('.btn.primary').click();
  await page.waitForTimeout(700);
  await noToasts();
  await page.locator('.k-outfit button[title="Usuń zestaw"]').last().click();
  await confirm();
  await count('.k-outfit[data-outfit]', 3);
  // everything off again, one by one, from „Na sobie”
  for (let n = await page.locator('.wd-worn[data-worn]:not([data-worn="cape"])').count(); n > 0; n -= 1) {
    const one = page.locator('.wd-worn[data-worn]:not([data-worn="cape"])').last();
    await one.hover();
    await one.locator('.wd-worn-off').click();
    await page.waitForTimeout(250);
  }
  await count('.wd-worn[data-worn]:not([data-worn="cape"])', 0);
  await noToasts();
  await wardrobe('capes');
  await count('.wd-tile.locked', 0);
  await page.locator(thing('cape/flame')).click();
  await page.waitForTimeout(500);
  await count(thing('cape/flame', '.on'), 1);
  await noToasts();
  await shot('67-szafa-peleryny-hammerplus');
  // Kreator peleryny (Hammer+): shapes put on the cape, each in its place, over a ground with a trim, seen on the figure – saved, it goes on at once.
  await page.locator(thing('designer')).click();
  await page.waitForTimeout(500);
  await count('.cdz-layer', 3);
  await count('.cdz-figure canvas', 1);
  await shot('68f2-kreator-peleryny');
  await page.locator('.cdz-tab[data-tab="ground"]').click();
  await page.locator('.cdz-tile[data-id="stars"]').click();
  await page.locator('.cdz-swatch[title="#3b1f7a"]').first().click();
  await shot('68f2b-kreator-peleryny-tlo');
  await page.locator('.cdz-tab[data-tab="shapes"]').click();
  await page.locator('.cdz-shape[data-shape="moon"]').click();
  await page.locator('.cdz-act[data-do="mirror"]').click();
  await page.waitForTimeout(400);
  await count('.cdz-layer', 4);
  await count('.cdz-frame.twin:not([hidden])', 1);
  await shot('68f3-kreator-peleryny-projekt');
  await modalFits('Kreator peleryny');
  await small('68f3b-kreator-peleryny-male-okno', () => modalFits('Kreator peleryny, małe okno'));
  await page.locator('.cdz-tab[data-tab="trim"]').click();
  await page.locator('.cdz-tile[data-id="studs"]').click();
  await shot('68f3c-kreator-peleryny-obszycie');
  await page.locator('.cdz-tab[data-tab="ready"]').click();
  await count('.cdz-tile[data-ready]', 12);
  await shot('68f3d-kreator-peleryny-gotowe');
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await count(thing('design', '.on'), 1);
  await shot('68f4-peleryna-z-kreatora');
  // One's own cape (Hammer+): uploaded, worn at once, shown on the figure from behind – then the switch turns it off.
  await page.locator(thing('custom')).click();
  await page.waitForTimeout(500);
  await count(thing('custom', '.on'), 1);
  await count('.cape-own-acts', 1);
  await noToasts();
  await shot('69b-wlasna-peleryna');
  await page.locator('.cape-switch .switch').click();
  await page.waitForTimeout(500);
  await count('.wd-tile.on', 0);
  await page.locator(thing('cape/gold')).click();
  await page.waitForTimeout(400);
  await count(thing('cape/gold', '.on'), 1);
  await count('.cape-switch input:checked', 1);

  // Hammer+ runs out while the launcher is open: the look and the locks follow at once.
  await nav('Graj');
  await page.evaluate(() => window.__plus(false, 'expired'));
  await page.waitForTimeout(400);
  await count('.plus-badge', 0);
  await plusPill();
  await count('.plus-hero.on', 0);
  await page.locator('button', { hasText: 'Usuń kod' }).click();
  await shot('69-hammerplus-usun-kod');
  await confirm();
  await page.waitForTimeout(300);
  await count('button:has-text("Usuń kod")', 0);

  /* ── bringing things over and passing them on: the official Minecraft, recipes, invitations, featured servers ── */
  const modalBtn = (text) => page.locator('.modal button', { hasText: text }).last();
  const menuItem = (text) => page.locator('.menu button', { hasText: text });
  const release = () => page.evaluate(() => window.__release?.());
  await noToasts();
  await page.evaluate(() => HS.state.selectInstance('hammershop'));

  /* ── Kopia zapasowa światów: „Przywróć wczorajszą wersję”, the confirmation, „Cofnij”, „Inna wersja…” ── */
  // (the automatic backups of the Hammer+ steps above are still there: today, yesterday evening, three days ago)
  await page.evaluate(() => window.__plus(true));
  await nav('Światy');
  await page.waitForTimeout(400);
  await top();
  await page.locator('.world-row .restore-prev').first().waitFor();
  await count('.world-row .restore-prev', 2);
  await count('.world-row .other-version', 2);
  await shot('63-swiaty-wczorajsza-wersja');
  await fits('Światy – wczorajsza wersja');
  await small('63b-swiaty-wczorajsza-wersja-male-okno', () => fits('Światy – wczorajsza wersja, małe okno'));
  await page.locator('.world-row .restore-prev').first().click();
  await count('.modal', 1);
  await shot('64-swiat-przywroc-potwierdzenie');
  await modalFits('Przywróć wczorajszą wersję – potwierdzenie');
  await small('64b-swiat-przywroc-potwierdzenie-male-okno', () => modalFits('Przywróć wczorajszą wersję – potwierdzenie, małe okno'));
  await confirm();
  await page.locator('.toast button', { hasText: 'Cofnij' }).waitFor();
  await page.waitForTimeout(400);
  await shot('65-swiat-przywrocony-cofnij');
  await count('.backup-row .undo-restore', 1);
  await page.locator('.toast button', { hasText: 'Cofnij' }).click();
  await page.waitForTimeout(700);
  await count('.backup-row .undo-restore', 2);
  await noToasts();
  await page.locator('.world-row .other-version').first().click();
  await count('.modal .ver-row', 9); // five automatic, two made by hand, the two from before the restore and its undo
  await shot('66-swiat-inna-wersja');
  await modalFits('Inna wersja świata');
  await small('66b-swiat-inna-wersja-male-okno', () => modalFits('Inna wersja świata, małe okno'));
  // Picking a version asks the same question first; „Anuluj” leaves the world alone.
  await page.locator('.modal .ver-row button').nth(3).click();
  await count('.modal', 1);
  await page.locator('.modal-foot .btn', { hasText: 'Anuluj' }).click();
  await count('.modal', 0);
  // A backup from before a restore: „Cofnij” in the list asks too.
  await viewTop('h2', 'Kopie zapasowe');
  await shot('67-swiaty-kopie-cofnij');
  await page.locator('.backup-row .undo-restore').first().click();
  await count('.modal', 1);
  await closeModal();
  await noToasts();
  // Without Hammer+: the one-click restore is dimmed with the padlock – „Cofnij” and „Jako nowy świat” stay.
  await page.evaluate(() => window.__plus(false));
  await page.waitForTimeout(500);
  await top();
  await count('.world-row .world-versions .plus-locked', 3);
  await count('.world-row .restore-prev', 0);
  await shot('68-swiaty-bez-hammerplus');
  await fits('Światy bez Hammer+');
  await viewTop('h2', 'Kopie zapasowe');
  await count('.backup-row .undo-restore', 2);
  await noToasts();

  // Serwery: „Mam zaproszenie”, „Zaproś” on each server, and the card of featured servers under the list.
  await nav('Serwery');
  await page.waitForTimeout(600);
  await count('.feat', 4);
  await shot('70-serwery-zaproszenia');
  await fits('Serwery');
  await viewTop('h2', 'Polecane serwery');
  await shot('71-polecane-serwery');
  await small('70b-serwery-male-okno', async () => {
    await top();
    await fits('Serwery, małe okno');
  });
  await small('71b-polecane-serwery-male-okno', async () => {
    await viewTop('h2', 'Polecane serwery');
    await fits('Polecane serwery, małe okno');
  });
  await viewTop('h2', 'Polecane serwery');
  // a click on a server opens its own window: what it says about itself, „Dodaj” – Hammer SMP is on this instance's list already
  await page.locator('.srv-top .feat', { hasText: 'Hammer SMP' }).click();
  await count('.modal button:has-text("Na liście")', 1);
  await shot('71c-polecany-serwer');
  await modalFits('Polecany serwer');
  await modalBtn('Zamknij').click();
  await page.locator('.srv-top .feat', { hasText: 'Hammer Skyblock' }).click();
  await modalBtn('Dodaj').click();
  await count('.modal button:has-text("Na liście")', 1);
  await modalBtn('Zamknij').click();
  await noToasts();
  // every one of them at once, with a field to look one up
  await page.locator('.srv-top button', { hasText: 'Wszystkie' }).click();
  await count('.modal .feat', 4);
  await shot('71d-polecane-serwery-wszystkie');
  await page.locator('.modal input[type=search]').fill('nie ma takiego');
  await count('.modal .feat', 0);
  await modalBtn('Zamknij').click();
  // „Graj” on a featured server asks the same question as an invitation.
  await page.locator('.srv-top .feat', { hasText: 'Hammer SMP' }).locator('.btn.primary').click();
  await page.waitForTimeout(400);
  await count('.modal .pick-row', 3); // Hammer, Fabulously Optimized (both Fabric 1.21.1) and "a new instance"
  await shot('72-polecany-graj');
  await closeModal();

  // A clicked hammer://join link: the window comes to the front and asks.
  await page.evaluate(() => window.__emit('invite:link', 'hammer://join?server=mc.kowalscy.pl:25566&name=Serwer%20Kowalskich&mc=1.21.1&loader=fabric'));
  await page.waitForTimeout(500);
  await count('.modal .pick-row input:checked', 1);
  await shot('73-zaproszenie');
  await modalFits('Zaproszenie');
  await small('73b-zaproszenie-male-okno', () => modalFits('Zaproszenie, małe okno'));
  await modalBtn('Dodaj serwer').click();
  await page.waitForTimeout(500);
  await count('.modal button:has-text("Graj")', 1);
  await shot('74-zaproszenie-graj');
  await modalBtn('Zamknij').click();
  await count('.server-row', 7); // the invitation's server is on the list (and the featured one added before)
  // No instance fits and the link asks for a modpack: its name and author first, then the usual modpack install.
  await page.evaluate(() => window.__emit('invite:link', 'https://hammerclient.com/join?server=fo.example.pl:25570&name=Wsp%C3%B3lny%20%C5%9Bwiat&mc=1.20.4&loader=fabric&pack=fabulously-optimized'));
  await page.waitForTimeout(500);
  await count('.modal .pick-row', 1);
  await shot('75-zaproszenie-z-paczka');
  await modalFits('Zaproszenie z paczką');
  await page.evaluate(() => (window.__hold = true));
  await modalBtn('Zainstaluj paczkę').click();
  await page.waitForTimeout(500);
  await shot('76-zaproszenie-instalacja-paczki');
  await release();
  await page.waitForTimeout(500);
  await shot('77-zaproszenie-z-paczka-gotowe');
  await small('77b-zaproszenie-gotowe-male-okno', () => modalFits('Zaproszenie gotowe, małe okno'));
  await modalBtn('Zamknij').click();
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  await page.waitForTimeout(1700); // the task card in the sidebar goes away by itself
  // „Mam zaproszenie”: something that is not an invitation gets a calm sentence; a real link opens the question.
  await nav('Serwery');
  await page.waitForTimeout(400);
  await page.locator('.page-head button[aria-label="Mam zaproszenie"]').click();
  await page.locator('.modal input').fill('https://discord.gg/hammershop');
  await modalBtn('Dalej').click();
  await page.waitForTimeout(300);
  await count('.modal .warn', 1);
  await shot('78-mam-zaproszenie-zly-link');
  await page.evaluate(() => (window.__clipboard = 'https://hammerclient.com/join?server=sky.hammershop.pl&name=Hammer+Skyblock'));
  await modalBtn('Wklej').click();
  await modalBtn('Dalej').click();
  await page.waitForTimeout(400);
  await count('.modal .invite-head', 1);
  await count('.modal .pick-row', 6); // any instance fits a link that names no game version
  await shot('79-zaproszenie-dowolna-wersja');
  await modalFits('Zaproszenie bez wersji');
  await small('79b-zaproszenie-dowolna-wersja-male-okno', () => modalFits('Zaproszenie bez wersji, małe okno'));
  await closeModal();
  // „Zaproś”: the link for a server of this instance.
  await page.locator('.server-row button[aria-label="Zaproś na: HammerShop"]').click();
  await page.waitForTimeout(300);
  await shot('80-zapros');
  await modalFits('Zaproś');
  if (!/^https:\/\/hammerclient\.com\/join\?/.test(await page.locator('.modal textarea').inputValue())) errors.push('Zaproś: w oknie nie widać linku');
  await modalBtn('Kopiuj link').click();
  await page.waitForTimeout(200);
  const copied = await page.evaluate(() => window.__clipboard);
  if (!/^https:\/\/hammerclient\.com\/join\?server=mc\.hammershop\.pl&name=HammerShop&mc=1\.21\.1&loader=fabric$/.test(copied)) errors.push(`Zaproś: w schowku jest „${copied}”`);
  await closeModal();
  await noToasts();
  // The start screen: the compact strip.
  await nav('Graj');
  await page.waitForTimeout(600);
  await page.locator('[data-board="servers"]').click();
  await count('.featured-strip .feat', 3);
  await viewTop('h2', 'Polecane serwery');
  await shot('81-graj-polecane');
  await fits('Graj z polecanymi');
  await small('81b-graj-polecane-male-okno', async () => {
    await viewTop('h2', 'Polecane serwery');
    await fits('Graj z polecanymi, małe okno');
  });
  // The shop has no list (or is not reachable): no card anywhere, and nothing complains.
  await page.evaluate(() => (window.__featured = []));
  await nav('Serwery');
  await page.waitForTimeout(500);
  await count('.featured', 0);
  await nav('Graj');
  await page.waitForTimeout(500);
  await count('.featured-strip', 0);
  await page.locator('[data-board="news"]').click(); // (the card on Graj remembers its tab)
  await page.evaluate(() => (window.__featured = null));
  await count('.toast', 0);

  // Światy → „Z innego klienta”: the worlds of every other Minecraft on the computer, copied into the instance.
  await nav('Światy');
  await page.waitForTimeout(400);
  await shot('82-swiaty-z-innego-klienta-przycisk');
  const worldsBefore = await page.locator('.world-row').count();
  await page.locator('.page-head button', { hasText: 'Z innego klienta' }).click();
  await page.waitForTimeout(500);
  await count('.modal .bring-place', 4);
  await count('.modal .bring-place.on', 1);
  await count('.modal .pick-row:not(.bring-extra)', 5);
  await count('.modal .bring-extra', 4);
  await page.locator('.modal .pick-row', { hasText: 'Survival 2024' }).click();
  await page.locator('.modal .pick-row', { hasText: 'Testy nowej wersji' }).click();
  await page.locator('.modal .bring-extra[data-extra="options"]').click();
  await count('.modal .pick-row input:checked', 3);
  await shot('83-swiaty-z-innego-klienta');
  await modalFits('Z innego klienta');
  await small('83b-swiaty-z-innego-klienta-male-okno', () => modalFits('Z innego klienta, małe okno'));
  await page.evaluate(() => (window.__hold = true));
  await modalBtn('Skopiuj zaznaczone').click();
  await page.waitForTimeout(400);
  await shot('84-swiaty-kopiowanie');
  await release();
  await page.waitForTimeout(700);
  await count('.modal', 0);
  await count('.world-row', worldsBefore + 2);
  await shot('85-swiaty-skopiowane');
  await noToasts();
  // another client on the left, a folder picked by hand, and nothing found at all
  await page.locator('.page-head button', { hasText: 'Z innego klienta' }).click();
  await page.waitForTimeout(500);
  await page.locator('.modal .bring-place', { hasText: 'Dawn PvP' }).click();
  await page.waitForTimeout(300);
  await count('.modal .pick-row:not(.bring-extra)', 2);
  await count('.modal .pick-row input:checked', 0);
  await page.locator('.modal-foot button', { hasText: 'Wybierz folder…' }).click();
  await page.waitForTimeout(400);
  await count('.modal .bring-place', 5);
  await shot('85b-z-innego-klienta-folder');
  await modalBtn('Anuluj').click();
  await page.evaluate(() => (window.__bringNone = true));
  await page.locator('.page-head button', { hasText: 'Z innego klienta' }).click();
  await page.waitForTimeout(500);
  await shot('85c-z-innego-klienta-nic');
  await modalFits('Z innego klienta, nic nie znaleziono');
  await modalBtn('Anuluj').click();
  await page.evaluate(() => (window.__bringNone = false));
  await page.waitForTimeout(1700); // the task card in the sidebar goes away by itself

  // Instancje: „Z kodu lub pliku”, and „Udostępnij” / „Przenieś z innego klienta” in the instance menu.
  await nav('Instancje');
  await page.waitForTimeout(300);
  await shot('86-instancje');
  await fits('Instancje');
  await small('86b-instancje-male-okno', () => fits('Instancje, małe okno'));
  await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
  await shot('87-instancja-menu');
  await menuItem('Przenieś z innego klienta').click();
  await page.waitForTimeout(500);
  await count('.modal .bring-place', 4);
  await page.locator('.modal .bring-extra[data-extra="servers"]').click();
  await modalBtn('Skopiuj zaznaczone').click();
  await page.waitForTimeout(500);
  await count('.modal', 0);
  await shot('89-serwery-przeniesione');
  await noToasts();
  await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
  await menuItem('Udostępnij').click();
  await page.waitForTimeout(500);
  await shot('90-udostepnij');
  await modalFits('Udostępnij');
  if (!/^HL1\./.test(await page.locator('.modal textarea').inputValue())) errors.push('Udostępnij: w oknie nie widać kodu');
  await small('90b-udostepnij-male-okno', () => modalFits('Udostępnij, małe okno'));
  await page.locator('.modal .switch').click();
  await page.waitForTimeout(500);
  await count('.modal .chip:has-text("ustawienia gry")', 1);
  await modalBtn('Kopiuj kod').click();
  await modalBtn('Zapisz plik').click();
  await page.waitForTimeout(400);
  if (!/^HL1\./.test(await page.evaluate(() => window.__clipboard))) errors.push('Udostępnij: kod nie trafił do schowka');
  await page.locator('.modal .modal-body').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await shot('91-udostepnij-kod-i-plik');
  await noToasts();
  await closeModal();
  // A big modpack: the code would be too long – only the file is offered, and the window says why.
  await page.locator('.inst-card', { hasText: 'Fabulously Optimized' }).first().locator('.more').click();
  await menuItem('Udostępnij').click();
  await page.waitForTimeout(500);
  await count('.modal button:has-text("Kopiuj kod"):visible', 0);
  await count('.modal .btn.primary:has-text("Zapisz plik")', 1);
  await count('.modal .cloud-note', 1);
  await shot('92-udostepnij-tylko-plik');
  await closeModal();
  // Import: a wrong code, then a real one → the preview → the install with its progress → what is missing.
  await page.locator('.page-head .more-ways').click();
  await shot('92b-instancje-wiecej-sposobow');
  await page.locator('.menu button', { hasText: 'Z kodu lub pliku' }).click();
  await shot('93-z-kodu-lub-pliku');
  await modalFits('Z kodu lub pliku');
  await page.locator('.modal textarea').fill('moj-kod-od-kolegi');
  await modalBtn('Dalej').click();
  await page.waitForTimeout(300);
  await shot('94-z-kodu-zly-kod');
  await noToasts();
  await modalBtn('Wklej').click();
  await modalBtn('Dalej').click();
  await page.waitForTimeout(400);
  await count('.modal .recipe-name', 1);
  await shot('95-przepis-podglad');
  await modalFits('Podgląd przepisu');
  await small('95b-przepis-podglad-male-okno', () => modalFits('Podgląd przepisu, małe okno'));
  const instancesBefore = await page.locator('.inst-card:not(.new-card)').count();
  await page.evaluate(() => (window.__hold = true));
  await modalBtn('Utwórz instancję').click();
  await page.waitForTimeout(500);
  await shot('96-przepis-instalacja');
  await release();
  await page.waitForTimeout(700);
  await count('.inst-card:not(.new-card)', instancesBefore + 1);
  await count('.modal .share-out .installed-row', 2);
  await shot('97-przepis-czego-brakuje');
  await modalFits('Przepis – czego brakuje');
  await modalBtn('Zamknij').click();
  await page.waitForTimeout(1700); // the task card in the sidebar goes away by itself
  // A .hammerpack file dropped on the window opens the same preview (here with a note about the loader version).
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['{}'], 'Skyblock od Oli.hammerpack'));
    document.getElementById('view').dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(400);
  await count('.modal .recipe-name', 1);
  await count('.modal .cloud-note', 1);
  await shot('98-przepis-z-upuszczonego-pliku');
  await page.evaluate(() => (window.__allFound = true));
  await modalBtn('Utwórz instancję').click();
  await page.waitForTimeout(700);
  await count('.modal', 0);
  await noToasts();
  await page.waitForTimeout(1700); // the task card in the sidebar goes away by itself
  // A new instance: one quiet offer to bring the settings of the official Minecraft over.
  await page.locator('.page-head .new-inst').click();
  await page.locator('.modal input').first().fill('Budowanie');
  await page.waitForTimeout(300);
  await confirm();
  await page.waitForTimeout(600);
  await count('.toast button', 1);
  await shot('99-nowa-instancja-propozycja-ustawien');
  await page.locator('.toast button').click();
  await count('.modal .why-item', 2);
  await closeModal();
  await page.waitForTimeout(1700);

  /* ── Test FPS, „Podsumowanie gry”, mod updates with a way back, a screenshot as a link ── */
  await noToasts();
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  const cardTop = (selector) =>
    page.locator(selector).first().evaluate((el) => {
      const view = document.getElementById('view');
      view.style.scrollBehavior = 'auto';
      view.scrollTop = el.offsetTop - 16;
      view.style.scrollBehavior = '';
    });

  /* ── Optymalizacja 2: „Szybko” with the state of the instance, six sections, „Ulepszenia gry”, the report of
        „Zoptymalizuj wszystko” and „Do sprawdzenia” (mods that fight each other, warnings before a start) ── */
  await nav('Optymalizacja');
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  await optOpen('mods');
  await page.waitForTimeout(500);
  await top();
  await count('.opt-quick button[data-install="all"]', 1);
  await count('.opt-boost', 3);
  await count('.opt-boost.on', 0);
  await count('.opt-stat', 6);
  await count('.opt-tab', 6);
  await count('.opt-section[data-section="mods"]', 1);
  await count('.opt-notes', 0);
  await shot('400-optymalizacja-szybko');
  await fits('Optymalizacja – Szybko');
  await small('400b-optymalizacja-szybko-male-okno', top);
  // „Słaby komp / laptop”: the report says what was set and what it costs; then „Potato graphics”; then all of it goes back
  await page.evaluate(() => (window.__optWeakPc = true));
  await page.locator('.opt-boost.weak button.primary').click();
  await page.waitForTimeout(900);
  await count('.modal .opt-added', 1);
  await count('.modal .opt-added li', 4);
  await shot('404-optymalizacja-slaby-komp-raport');
  await small('404b-optymalizacja-slaby-komp-raport-male-okno');
  await closeModal();
  await count('.opt-boost.weak.on', 1);
  await count('.opt-boost.potato.on', 0);
  await page.locator('.opt-boost.potato label.switch').click();
  await page.waitForTimeout(700);
  await count('.opt-boost.on', 2);
  await noToasts();
  await top();
  await shot('405-optymalizacja-slaby-komp-wlaczony');
  await fits('Optymalizacja – Słaby komp i Potato włączone');
  await small('405b-optymalizacja-slaby-komp-wlaczony-male-okno', top);
  // „Zoptymalizuj wszystko” would take the mode's place: it asks first
  await page.locator('button[data-install="all"]').click();
  await page.waitForTimeout(300);
  await count('.modal', 1);
  await closeModal();
  await count('.opt-boost.weak.on', 1);
  await page.locator('.opt-boost.weak button', { hasText: LANG === 'en' ? 'Go back' : 'Wróć do poprzednich ustawień' }).click();
  await page.waitForTimeout(800);
  await count('.opt-boost.weak.on', 0);
  await count('.toast', 1);
  await noToasts();
  await page.locator('.opt-boost.potato label.switch').click();
  await page.waitForTimeout(700);
  await count('.opt-boost.on', 0);
  await noToasts();
  await top();
  await shot('406-optymalizacja-slaby-komp-polecany');
  await page.evaluate(() => {
    delete window.__optWeakPc;
    HS.refreshView();
  });
  await page.waitForTimeout(500);
  // „Ulepszenia gry”: switches in three groups; one mod has no build for this game version
  await page.locator('.opt-tab[data-section="extras"]').click();
  await count('.opt-section[data-section="extras"] .opt-extra', 16);
  await count('.opt-extra.on', 2);
  await count('.opt-extra.na', 1);
  await shot('401-optymalizacja-ulepszenia');
  await fits('Optymalizacja – Ulepszenia gry');
  await page.locator('.opt-extra[data-extra="fallingleaves"] label.switch').click();
  await page.waitForTimeout(900);
  await count('.opt-extra.on', 3);
  await count('.opt-extra.on[data-extra="fallingleaves"]', 1);
  await small('401b-optymalizacja-ulepszenia-male-okno');
  await noToasts();
  // the report of „Zoptymalizuj wszystko”: every mod it added with its reason – and no „Ulepszenia gry” among them
  await top();
  await page.locator('button[data-install="all"]').click();
  await page.waitForTimeout(700);
  await count('.modal .opt-added', 1);
  if (await page.locator('.modal .opt-added li', { hasText: 'Falling Leaves' }).count()) errors.push('„Zoptymalizuj wszystko” dodało coś z „Ulepszeń gry”');
  await shot('402-optymalizacja-raport');
  await small('402b-optymalizacja-raport-male-okno');
  await closeModal();
  await count('.opt-extra.on', 3);
  await page.locator('.opt-extra[data-extra="fallingleaves"] label.switch').click();
  await page.waitForTimeout(900);
  await count('.opt-extra.on', 2);
  await noToasts();
  // „Do sprawdzenia”, worded by the real main-process checks (modcheck.js, preflight.js) for a made-up mods folder
  {
    const jar = (file, modId, title, versionNumber) => ({ file, modId, title, versionNumber, enabled: true });
    const health = {
      conflicts: require('../src/main/modcheck').check(
        { id: 'hammershop', loader: 'fabric', mcVersion: '1.21.1', dir: '/nowhere' },
        [jar('hammer-client.jar', 'hammerclient', 'Hammer Client', '3.0.2'), jar('hammer-client-2.7.2.jar', 'hammerclient', 'Hammer Client', '2.7.2'), jar('OptiFine_1.21.1_HD_U_J1.jar', 'optifine', 'OptiFine', 'HD_U_J1'), jar('sodium-fabric-0.6.5+mc1.21.1.jar', 'sodium', 'Sodium', '0.6.5'), jar('lithium-fabric-0.13.0.jar', 'lithium', 'Lithium', '0.13.0'), jar('lithium-fabric-0.14.3.jar', 'lithium', 'Lithium', '0.14.3')],
        { loaders: () => ['fabric'] },
      ),
      warnings: require('../src/main/preflight').check({ memoryMb: 6144, advisedMb: 4096, totalMem: 16 * 1024 ** 3, freeMem: 3.1 * 1024 ** 3, diskFree: 3.8 * 1024 ** 3, modCount: 16, viewDistance: 24, gpuClass: 'integrated', packs: [] }),
    };
    if (health.conflicts.length < 3 || health.warnings.length < 2) errors.push(`Do sprawdzenia: za mało przykładów (${health.conflicts.length} + ${health.warnings.length})`);
    await page.evaluate((h) => (window.__optHealth = h), health);
    await nav('Graj');
    await nav('Optymalizacja');
    await page.waitForTimeout(600);
    await count('.opt-notes', 1);
    await count('.opt-note', health.conflicts.length + health.warnings.length);
    await count('.opt-notes .card-head button[data-install="fix"]', 1);
    await page.locator('.opt-notes').evaluate((el) => (document.getElementById('view').scrollTop += el.getBoundingClientRect().top - 90));
    await shot('403-optymalizacja-do-sprawdzenia');
    await fits('Optymalizacja – Do sprawdzenia');
    await small('403b-optymalizacja-do-sprawdzenia-male-okno');
    await page.locator('.opt-notes .card-head button[data-install="fix"]').click(); // „Napraw wszystko (N)”
    await page.waitForTimeout(1100);
    await count('.opt-notes button[data-install="fix"]', 0);
    await count('.opt-note', health.warnings.length);
    await noToasts();
    await page.evaluate(() => delete window.__optHealth);
    await nav('Graj');
    await nav('Optymalizacja');
    await page.waitForTimeout(400);
    await count('.opt-notes', 0);
  }
  // each of the other sections opens from its tab
  for (const [key, mark] of [['gfx', '.preset'], ['java', '.set-row, .jvm, .card'], ['system', '[data-tour="laptop"]'], ['fps', '.bench'], ['mods', '.tier-head']]) {
    await page.locator(`.opt-tab[data-section="${key}"]`).click();
    await page.waitForTimeout(300);
    await count(`.opt-section[data-section="${key}"]`, 1);
    if (!(await page.locator(`.opt-section[data-section="${key}"]`).locator(mark).count())) errors.push(`Optymalizacja: sekcja „${key}” jest pusta`);
    await fits(`Optymalizacja – sekcja ${key}`);
  }

  // „Dostrój do mojego komputera”: the question, the game at work, what came of it, back again.
  await nav('Optymalizacja');
  await count('.opt-boost.tune', 1);
  await shot('99-dostroj');
  await small('99b-dostroj-male-okno', () => fits('Więcej FPS z „Dostrój”, małe okno'));
  await page.locator('.opt-boost.tune button', { hasText: 'Dostrój' }).click();
  await count('.tune-goal', 3);
  await page.waitForTimeout(400);
  await shot('99c-dostroj-pytanie');
  await page.locator('.tune-goal').nth(0).click();
  await page.waitForTimeout(400);
  await count('.modal .tune', 0);
  await noToasts();
  await page.evaluate(() => window.__tuneDone('better'));
  await count('.tune-rows li', 4);
  await page.waitForTimeout(400);
  await shot('99d-dostroj-wynik');
  await page.locator('.modal button', { hasText: 'Zostaw tak' }).click();
  await count('.opt-boost.tune.on', 1);
  await page.waitForTimeout(400);
  await shot('99e-dostroj-dostrojone');
  await page.locator('.opt-boost.tune button', { hasText: 'Cofnij' }).click();
  await count('.opt-boost.tune.on', 0);
  await noToasts();

  // Optymalizacja → Test FPS: the form, the last result next to the one before, the history.
  await nav('Optymalizacja');
  await optOpen('fps');
  await page.waitForTimeout(500);
  await count('.bench', 1);
  await count('.bench-stat', 4);
  // the broken world is not offered (how many worlds there are depends on the earlier "Z Minecrafta" steps)
  await count('.bench .bench-form select', 1);
  await count('.bench .bench-form select option:has-text("Stary swiat")', 0);
  await cardTop('.bench');
  await shot('100-test-fps');
  await fits('Test FPS');
  // „Co dalej?”: the last test ran without performance mods – the tip leads to „Zoptymalizuj wszystko”.
  await count('.bench-advice .bench-tip', 2);
  await count('.bench-advice button:has-text("Zoptymalizuj wszystko")', 1);
  await page.locator('.bench-history summary').click();
  await cardTop('.bench-result');
  await shot('101-test-fps-historia');
  await small('100b-test-fps-male-okno', async () => {
    await cardTop('.bench');
    await fits('Test FPS, małe okno');
  });
  await small('101b-test-fps-historia-male-okno', () => cardTop('.bench-result'));
  // „Uruchom test”: the game starts as a test – the card and the start screen say that it closes by itself.
  await page.locator('.bench .seg button', { hasText: '30 s' }).click();
  await page.locator('.bench button', { hasText: 'Uruchom test' }).click();
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running', benchmark: true }));
  await count('.bench-run', 1);
  await count('.bench button:has-text("Uruchom test")', 0);
  await cardTop('.bench');
  await shot('102-test-fps-trwa');
  await nav('Graj');
  await page.waitForTimeout(300);
  if (!(await page.locator('.play-progress').innerText()).includes(T('Trwa test FPS – gra zamknie się sama'))) errors.push('Graj: nie widać, że trwa test FPS');
  await shot('103-graj-test-fps');
  // The game closed with a result: a message with „Zobacz wynik”, then the new result next to the previous one.
  await noToasts();
  await page.evaluate(() => window.__benchDone(true));
  await page.waitForTimeout(300);
  await count('.toast button', 1);
  await shot('104-test-fps-koniec');
  await page.locator('.toast button').click();
  await page.waitForTimeout(600);
  await count('.bench-run', 0);
  await count('.bench .chip.ok', 1);
  if (!(await page.locator('.bench .chip.ok').innerText()).includes(T('+38% średnio'))) errors.push('Test FPS: nie widać różnicy „+38% średnio”');
  await noToasts();
  await shot('105-test-fps-wynik');
  await fits('Test FPS – wynik');
  // „Co dalej?” after the new result: smooth, with room for nicer graphics – one click sets the preset.
  await count('.bench-advice .bench-tip.kind-ok', 1);
  await page.locator('.bench-advice').evaluate((el) => (document.getElementById('view').scrollTop += el.getBoundingClientRect().top - 300));
  await shot('105c-test-fps-co-dalej');
  await page.locator('.bench-advice .bench-tip.kind-ok button').click();
  await page.waitForTimeout(500);
  if (!(await page.locator('#toasts').innerText()).includes(T('Ustawiono grafikę „Zrównoważony”.'))) errors.push('Test FPS: „Ustaw” w „Co dalej?” nie ustawił grafiki');
  await noToasts();
  await small('105b-test-fps-wynik-male-okno', async () => {
    await cardTop('.bench');
    await fits('Test FPS – wynik, małe okno');
  });
  // A test that left no result: „Test nie został ukończony” with the likely reasons; the last good result stays.
  await page.locator('.bench button', { hasText: 'Uruchom test' }).click();
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running', benchmark: true }));
  await page.locator('.bench-run button', { hasText: 'Przerwij' }).click();
  await page.waitForTimeout(500);
  await count('.bench-fail', 1);
  await count('.bench-fail li', 2);
  await noToasts();
  await cardTop('.bench');
  await shot('106-test-fps-nieukonczony');
  await small('106b-test-fps-nieukonczony-male-okno', () => cardTop('.bench'));
  await page.locator('.bench-fail button[title="Ukryj"]').click();
  await count('.bench-fail', 0);
  // Instances the test cannot run in get one line; one without a world is told to make one first.
  await page.evaluate(() => HS.state.selectInstance('survival'));
  await page.waitForTimeout(500);
  await count('.bench .cloud-note', 1);
  await count('.bench-form', 0);
  await cardTop('.bench');
  await shot('107-test-fps-forge');
  await page.evaluate(() => HS.state.selectInstance('fo'));
  await page.waitForTimeout(500);
  await count('.bench .cloud-note', 1);
  await count('.bench button:has-text("Uruchom test")', 0);
  await cardTop('.bench');
  await shot('108-test-fps-bez-swiata');
  await page.evaluate(() => HS.state.selectInstance('hammershop'));

  // „Podsumowanie gry” on the start screen after a session: how long, the total, the screenshots, a pointer to the FPS test.
  await nav('Graj');
  await page.evaluate(() => window.__session(3, true));
  await page.waitForTimeout(400);
  await count('.summary-card', 1);
  await count('.sum-shot', 3);
  await count('.sum-hint', 1);
  await shot('110-podsumowanie-gry');
  await fits('Podsumowanie gry');
  await small('110b-podsumowanie-gry-male-okno', () => fits('Podsumowanie gry, małe okno'));
  await page.locator('.sum-shot').first().click(); // a thumbnail opens the gallery of that instance
  await page.waitForTimeout(400);
  await count('.shot', 3);
  if ((await page.locator('.page-head select').inputValue()) !== 'hammershop') errors.push('Podsumowanie gry: Galeria nie pokazuje zrzutów tej instancji');
  await shot('111-podsumowanie-galeria');
  await nav('Graj');
  await count('.summary-card', 1); // still there after a look elsewhere
  await page.locator('.sum-hint button').click(); // the gentle link leads to the FPS test
  await page.waitForTimeout(500);
  await count('.bench', 1);
  await nav('Graj');
  await page.locator('.summary-card button[title="Zamknij"]').click();
  await count('.summary-card', 0);
  // Many screenshots and no pointer (the FPS test was run already).
  await page.evaluate(() => window.__session(12, false));
  await page.waitForTimeout(300);
  await count('.sum-shot', 6);
  await count('.sum-hint', 0);
  await shot('112-podsumowanie-duzo-zrzutow');
  await small('112b-podsumowanie-duzo-zrzutow-male-okno', () => fits('Podsumowanie gry (dużo zrzutów), małe okno'));
  // The switch in Ustawienia → Gra.
  await nav('Ustawienia');
  await viewTop('h2', 'Gra');
  await shot('113-ustawienia-podsumowanie');
  await page.locator('.set-row', { hasText: 'Podsumowanie po grze' }).locator('.switch').click();
  await nav('Graj');
  await count('.summary-card', 0);
  await nav('Ustawienia');
  await page.locator('.set-row', { hasText: 'Podsumowanie po grze' }).locator('.switch').click();
  await nav('Graj');
  await count('.summary-card', 1);
  await page.locator('.summary-card button[title="Zamknij"]').click();

  // Mod updates found in the background: one card on the start screen, a badge on the instance, the list.
  await page.evaluate(() => window.__updates(true));
  await page.waitForTimeout(300);
  await count('.update-line', 1);
  if (!(await page.locator('.update-line').innerText()).includes(T('Aktualizacje modów: 3 w „Hammer”'))) errors.push('Graj: zła treść karty aktualizacji');
  await shot('120-graj-aktualizacje-modow');
  await fits('Graj z aktualizacjami');
  await small('120b-graj-aktualizacje-modow-male-okno', () => fits('Graj z aktualizacjami, małe okno'));
  await nav('Instancje');
  await count('.update-badge', 1);
  await shot('121-instancje-znaczek-aktualizacji');
  await small('121b-instancje-znaczek-male-okno', () => fits('Instancje ze znaczkiem, małe okno'));
  await page.locator('.update-badge').click(); // → Mody → Zainstalowane, with what the check found
  await page.waitForTimeout(500);
  await count('.installed-row button.chip.accent', 2);
  await count('button:has-text("Aktualizuj wszystko (3)")', 1);
  await count('button:has-text("Cofnij ostatnią aktualizację"):visible', 0);
  await shot('122-mody-aktualizacje');
  // One update: a restore point appears, and with it „Cofnij ostatnią aktualizację”.
  await page.locator('.installed-row', { hasText: 'Sodium' }).locator('button.chip.accent').click();
  await page.waitForTimeout(800);
  await count('.installed-row button.chip.accent', 1);
  await count('button:has-text("Cofnij ostatnią aktualizację"):visible', 1);
  await shot('123-mody-po-aktualizacji');
  await noToasts();
  await small('123b-mody-po-aktualizacji-male-okno', () => fits('Mody po aktualizacji, małe okno'));
  await page.locator('button', { hasText: 'Aktualizuj wszystko (2)' }).click();
  await page.waitForTimeout(800);
  await count('.installed-row button.chip.accent', 0);
  await count('button:has-text("Aktualizuj wszystko"):visible', 0);
  await noToasts();
  await nav('Graj');
  await count('.update-line', 0); // nothing left to update
  await nav('Mody');
  await page.locator('.seg button', { hasText: 'Zainstalowane' }).click();
  await page.waitForTimeout(400);
  // The way back: what exactly is reversed, then the old versions are there again.
  await page.locator('button', { hasText: 'Cofnij ostatnią aktualizację' }).click();
  await page.waitForTimeout(300);
  await count('.modal .installed-row', 2);
  await shot('124-cofnij-aktualizacje');
  await modalFits('Cofnij aktualizację');
  await small('124b-cofnij-aktualizacje-male-okno', () => modalFits('Cofnij aktualizację, małe okno'));
  await modalBtn('Cofnij aktualizację').click();
  await page.waitForTimeout(700);
  await count('.modal', 0);
  if (!(await page.locator('.installed-row', { hasText: "Xaero's Minimap" }).innerText()).includes('25.0.0')) errors.push('Cofnij: stara wersja nie wróciła na listę');
  await shot('125-mody-po-cofnieciu');
  await noToasts();
  // An update that was cut off half-way: the list says so, and the same button puts things back.
  await page.evaluate(() => window.__interrupted());
  await nav('Graj');
  await nav('Mody');
  await page.locator('.seg button', { hasText: 'Zainstalowane' }).click();
  await page.waitForTimeout(400);
  await count('.page .cloud-note', 1);
  await shot('126-mody-przerwana-aktualizacja');
  await page.locator('button', { hasText: 'Cofnij ostatnią aktualizację' }).click();
  await page.waitForTimeout(300);
  await count('.modal .cloud-note', 1);
  await shot('127-cofnij-przerwana-aktualizacja');
  await modalBtn('Cofnij aktualizację').click();
  await page.waitForTimeout(700);
  await count('.page .cloud-note', 0);
  await noToasts();
  // Several instances have updates: still one card, with a way into each.
  await page.evaluate(() => window.__updates(true, true));
  await nav('Graj');
  await page.waitForTimeout(300);
  await count('.update-line', 1);
  await count('.update-line .chip', 2);
  await shot('128-graj-aktualizacje-kilka-instancji');
  await fits('Graj – aktualizacje w kilku instancjach');
  await small('128b-graj-aktualizacje-kilka-instancji-male-okno', () => fits('Graj – aktualizacje w kilku instancjach, małe okno'));
  await page.locator('.update-line .chip', { hasText: 'Survival z ekipą' }).click();
  await page.waitForTimeout(500);
  await count('button:has-text("Aktualizuj wszystko (2)")', 1);
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  // The switch in Ustawienia → Pobieranie i pliki: off – the card and the badges go.
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Pobieranie i pliki');
  await count('.set-row:has-text("Pytaj przed udostępnieniem zrzutu ekranu")', 1);
  await shot('129-ustawienia-pobieranie-i-pliki');
  await fits('Ustawienia – pobieranie i pliki');
  await small('129b-ustawienia-pobieranie-i-pliki-male-okno', async () => {
    await viewTop('h2', 'Pobieranie i pliki');
    await fits('Ustawienia – pobieranie i pliki, małe okno');
  });
  await page.locator('.set-row', { hasText: 'Sprawdzaj aktualizacje modów w tle' }).locator('.switch').click();
  await nav('Graj');
  await count('.update-line', 0);
  await nav('Instancje');
  await count('.update-badge', 0);
  await nav('Ustawienia');
  await page.locator('.set-row', { hasText: 'Sprawdzaj aktualizacje modów w tle' }).locator('.switch').click();

  // Galeria → a screenshot → „Udostępnij link”: the question first, then the link (on the clipboard).
  await nav('Galeria');
  await page.waitForTimeout(400);
  await page.locator('.shot').first().click();
  await count('.lightbox button:has-text("Udostępnij link")', 1);
  await shot('130-galeria-udostepnij-link');
  await small('130b-galeria-udostepnij-link-male-okno');
  await page.locator('.lightbox button', { hasText: 'Udostępnij link' }).click();
  await page.waitForTimeout(300);
  await count('.modal .why-item', 4);
  await shot('131-udostepnij-link-zgoda');
  await modalFits('Udostępnij link – zgoda');
  await small('131b-udostepnij-link-zgoda-male-okno', () => modalFits('Udostępnij link – zgoda, małe okno'));
  // „Anuluj”: nothing is sent, the viewer stays open (Escape closes the dialog, not the picture).
  await page.keyboard.press('Escape');
  await count('.modal', 0);
  await count('.lightbox', 1);
  if (await page.evaluate(() => window.__clipboard === 'https://litter.catbox.moe/k3x9wq.png')) errors.push('Udostępnij link: link w schowku mimo anulowania');
  await page.locator('.lightbox button', { hasText: 'Udostępnij link' }).click();
  await page.locator('.modal label.check').click(); // „Nie pytaj ponownie”
  await page.evaluate(() => (window.__hold = true));
  await modalBtn('Wyślij i skopiuj link').click();
  await page.waitForTimeout(300);
  await shot('132-udostepnij-link-wysylanie');
  await release();
  await page.waitForTimeout(500);
  await count('.modal input[readonly]', 1);
  if ((await page.evaluate(() => window.__clipboard)) !== 'https://litter.catbox.moe/k3x9wq.png') errors.push('Udostępnij link: linku nie ma w schowku');
  await shot('133-udostepnij-link-gotowe');
  await modalFits('Udostępnij link – gotowe');
  await small('133b-udostepnij-link-gotowe-male-okno', () => modalFits('Udostępnij link – gotowe, małe okno'));
  await modalBtn('Gotowe').click();
  await noToasts();
  // „Nie pytaj ponownie” was ticked: the next one goes straight to the link.
  await page.keyboard.press('ArrowRight');
  await page.locator('.lightbox button', { hasText: 'Udostępnij link' }).click();
  await page.waitForTimeout(600);
  await count('.modal .why-item', 0);
  await count('.modal input[readonly]', 1);
  await modalBtn('Gotowe').click();
  await noToasts();
  // The host does not answer: a calm message, nothing on the clipboard changes.
  await page.evaluate(() => ((window.__shareFails = true), (window.__clipboard = 'coś innego')));
  await page.locator('.lightbox button', { hasText: 'Udostępnij link' }).click();
  await page.waitForTimeout(600);
  await count('.modal', 0);
  await count('.toast.err', 1);
  if ((await page.evaluate(() => window.__clipboard)) !== 'coś innego') errors.push('Udostępnij link: schowek zmieniony mimo błędu');
  await shot('134-udostepnij-link-blad');
  await noToasts();
  await page.evaluate(() => (window.__shareFails = false));
  // The delete question of the viewer is on top of the picture as well.
  await page.locator('.lightbox button', { hasText: 'Usuń' }).click();
  await page.waitForTimeout(300);
  await modalFits('Usuń zrzut');
  const onTop = await page.evaluate(() => {
    const box = document.querySelector('.modal').getBoundingClientRect();
    return Boolean(document.elementFromPoint(box.left + box.width / 2, box.top + 30)?.closest('.modal'));
  });
  if (!onTop) errors.push('Galeria: okno z pytaniem jest pod podglądem zrzutu');
  await shot('135-galeria-pytanie-nad-podgladem');
  await page.keyboard.press('Escape');
  await count('.lightbox', 1);
  await page.keyboard.press('Escape');
  await count('.lightbox', 0);
  // Ustawienia: the question can be switched back on.
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await count('.set-row:has-text("Pytaj przed udostępnieniem zrzutu ekranu") input:checked', 0);
  await page.locator('.set-row', { hasText: 'Pytaj przed udostępnieniem zrzutu ekranu' }).locator('.switch').click();
  await nav('Galeria');
  await page.waitForTimeout(400);
  await page.locator('.shot').first().click();
  await page.locator('.lightbox button', { hasText: 'Udostępnij link' }).click();
  await count('.modal .why-item', 4);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // No host in launcher.config.json: the button is not there at all (and neither is the switch in Ustawienia).
  await page.evaluate(() => (window.__noShare = true));
  await nav('Graj');
  await nav('Galeria');
  await page.waitForTimeout(400);
  await page.locator('.shot').first().click();
  await count('.lightbox button:has-text("Udostępnij link")', 0);
  await shot('136-galeria-bez-udostepniania');
  await page.keyboard.press('Escape');
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await count('.set-row:has-text("Pytaj przed udostępnieniem zrzutu ekranu")', 0);
  await page.evaluate(() => (window.__noShare = false));

  /* ── the name without „BETA”, the shop's news and message bar, the launcher's own updates, „Kup Hammer+” ── */
  await noToasts();
  // (as at the start of the launcher: two news items came since the start screen was last seen)
  await nav('Instancje');
  await page.evaluate(() => window.hs.settings.set({ newsSeenAt: Date.now() - 30 * 3600e3 }).then((saved) => (HS.state.settings = saved)));
  await nav('Graj');
  await page.waitForTimeout(300);
  // (no „BETA” any more – from 3.0.1 on the name stands alone)
  await count('.beta-pill', 0);
  await page.locator('.account-chip').click();
  await count('.beta-pill', 0);
  await shot('100b-konto');
  await page.keyboard.press('Escape');
  if ((await page.title()) !== 'Hammer Launcher') errors.push(`tytuł okna to „${await page.title()}”`);
  // Aktualności from the shop: a pinned item, tags, dates, the „nowe” mark on what came since the last visit.
  await count('.news-item', 4);
  await count('.news-item.pinned .news-pin', 1);
  await count('.news-item .news-new', 2);
  await count('.news-item.clickable', 2);
  await count('.news-item .news-img', 1);
  await viewTop('h3', 'Aktualności');
  await shot('150-aktualnosci-ze-sklepu');
  await fits('Aktualności ze sklepu');
  await small('150b-aktualnosci-ze-sklepu-male-okno', async () => {
    await viewTop('h3', 'Aktualności');
    await fits('Aktualności ze sklepu, małe okno');
  });
  // Seen: the mark stays during this visit and is gone the next time the start screen is opened.
  if (!(await page.evaluate(() => HS.state.settings.newsSeenAt > Date.now() - 3 * 3600e3))) errors.push('Aktualności: launcher nie zapamiętał, co zostało pokazane');
  await page.evaluate(() => HS.go('home'));
  await count('.news-item .news-new', 2);
  await nav('Instancje');
  await nav('Graj');
  await page.waitForTimeout(200);
  await count('.news-item .news-new', 0);
  // The shop is away (or has no news): the built-in tips, like before.
  await page.evaluate(() => window.__feed({ news: 'tips' }));
  await count('.news-item', 3);
  await count('.news-item .news-pin', 0);
  await viewTop('h3', 'Aktualności');
  await shot('151-aktualnosci-wbudowane');
  await page.evaluate(() => window.__feed({ news: 'shop' }));
  await count('.news-item', 4);

  // The message bar: on every screen, under the title bar.
  await top();
  await page.evaluate(() => window.__feed({ alert: { id: 'a_17', level: 'info', text: 'W ten weekend na serwerze Hammer SMP podwójne nagrody za zadania.', url: 'https://hammershop.pl/aktualnosci/weekend', until: Date.now() + 3 * 3600e3 } }));
  await count('.alert-bar.info:visible', 1);
  await count('.alert-bar button:has-text("Więcej")', 1);
  await shot('152-komunikat-informacja');
  await fits('Komunikat – informacja');
  await nav('Mody');
  await page.waitForTimeout(300);
  await count('.alert-bar.info:visible', 1);
  // Closing it: gone on every screen, and it stays closed while the shop keeps sending the same message.
  await page.locator('.alert-bar button[title="Zamknij komunikat"]').click();
  await count('.alert-bar:visible', 0);
  if ((await page.evaluate(() => window.hs.settings.get().then((x) => x.closedAlert))) !== 'a_17') errors.push('Komunikat: zamknięty komunikat nie został zapamiętany');
  await page.evaluate(() => window.__feed({}));
  await count('.alert-bar:visible', 0);
  // Another message (a new id) shows again – amber for a warning, two lines at most in the smallest window.
  await page.evaluate(() => window.__feed({ alert: { id: 'a_18', level: 'warning', text: 'Dziś między 22:00 a 23:30 przerwa techniczna sklepu HammerShop: w tym czasie nie zadziała chmura Hammer+, polecane serwery ani aktualności. Granie działa normalnie – niczego nie musisz robić, po przerwie wszystko wróci samo.', url: null, until: null } }));
  await count('.alert-bar.warning:visible', 1);
  await count('.alert-bar button:has-text("Więcej")', 0);
  await shot('153-komunikat-ostrzezenie');
  await small('153b-komunikat-ostrzezenie-male-okno', async () => {
    await fits('Komunikat – ostrzeżenie, małe okno');
    const tall = await page.locator('.alert-bar').evaluate((el) => el.offsetHeight);
    if (tall > 60) errors.push(`Komunikat: pasek ma ${tall} px wysokości w małym oknie`);
    const overflowNow = await page.locator('.sidebar').evaluate((el) => el.scrollHeight - el.clientHeight);
    if (overflowNow > 0) errors.push(`Pasek boczny nie mieści się w najmniejszym oknie z komunikatem (o ${overflowNow} px).`);
    const menuNow = await page.locator('#nav').evaluate((el) => el.scrollHeight - el.clientHeight);
    if (menuNow > 0) errors.push(`Menu nie mieści się w najmniejszym oknie z komunikatem bez przewijania (o ${menuNow} px).`);
  });
  // A critical one is red and cannot be closed.
  await page.evaluate(() => window.__feed({ alert: { id: 'a_19', level: 'critical', text: 'Logowanie Microsoft ma awarię – uruchamianie gry może teraz nie działać. To nie jest wina launchera.', url: 'https://hammershop.pl/status', until: null } }));
  await count('.alert-bar.critical:visible', 1);
  await count('.alert-bar button[title="Zamknij komunikat"]', 0);
  await nav('Graj');
  await shot('154-komunikat-krytyczny');
  // Past its time a message goes by itself.
  await page.evaluate(() => window.__feed({ alert: { id: 'a_20', level: 'info', text: 'Za chwilę zniknę.', url: null, until: Date.now() + 700 } }));
  await count('.alert-bar:visible', 1);
  await page.waitForTimeout(1600);
  await count('.alert-bar:visible', 0);
  await page.evaluate(() => window.__feed({ alert: null }));

  // The launcher's own update on the start screen. Automatic updates off: it only tells, with „Pobierz i zainstaluj”.
  const NOTES = 'Aktualności i komunikaty prosto ze sklepu.\nLauncher aktualizuje się sam – także w tle, gdy grasz.\nPoprawki w zakładce Skórka i szybsze sprawdzanie modów.';
  await top();
  await count('.update-card', 0);
  await page.evaluate(() => window.hs.settings.set({ autoUpdate: false }));
  await page.evaluate((notes) => window.__self({ status: 'available', latest: '2.6.1', upToDate: false, notes }), NOTES);
  await count('.update-card', 1);
  await count('.update-card button:has-text("Pobierz i zainstaluj")', 1);
  await shot('155-aktualizacja-dostepna');
  await fits('Aktualizacja dostępna');
  await page.locator('.update-card button', { hasText: 'Pobierz i zainstaluj' }).click();
  await page.evaluate(() => window.__self({ percent: 42 }));
  await count('.update-card .progress', 1);
  if (!(await page.locator('.update-card').innerText()).includes('42%')) errors.push('Aktualizacja: nie widać postępu pobierania');
  await shot('156-aktualizacja-pobieranie');
  await page.evaluate(() => window.__self({ status: 'ready', percent: null }));
  await count('.update-card button:has-text("Zaktualizuj teraz"):not([disabled])', 1);
  if (!(await page.locator('.update-card').innerText()).includes(T('Nowa wersja 2.6.1 jest gotowa'))) errors.push('Aktualizacja: nie widać „Nowa wersja 2.6.1 jest gotowa”');
  await shot('157-aktualizacja-gotowa');
  await fits('Aktualizacja gotowa');
  await small('157b-aktualizacja-gotowa-male-okno', () => fits('Aktualizacja gotowa, małe okno'));
  // A game runs: no restart – the button is grey and the card says why.
  await page.evaluate(() => {
    HS.state.running.set('hammershop', 'running');
    HS.bus.emit('game');
    window.__self({ gameRunning: true });
  });
  await count('.update-card button:has-text("Zaktualizuj teraz")[disabled]', 1);
  if (!(await page.locator('.update-card').innerText()).includes(T('Zainstaluje się, gdy skończysz grać – gra nigdy nie zostanie przerwana.'))) errors.push('Aktualizacja: nie widać, że gra nie zostanie przerwana');
  await shot('158-aktualizacja-gotowa-gra-dziala');
  await page.evaluate(() => {
    HS.state.running.clear();
    HS.bus.emit('game');
    window.__self({ gameRunning: false });
  });
  await page.locator('.update-card button', { hasText: 'Zaktualizuj teraz' }).click();
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__installed)) !== 1) errors.push('Aktualizacja: „Zaktualizuj teraz” nie uruchomiło instalacji');

  // Right after an update: „Co nowego” in a window in the middle of the Graj screen – once, until it is closed.
  await page.evaluate((notes) => ((window.__whatsNew = { version: '2.6.1', from: '2.6.0', notes }), (HS.state.whatsNewAsked = false)), NOTES);
  await nav('Instancje');
  await nav('Graj');
  await count('.modal .whats-new-top', 1);
  if (!(await page.locator('.modal').innerText()).includes(T('Launcher zaktualizował się z wersji 2.6.0.'))) errors.push('Co nowego: nie widać, z jakiej wersji launcher się zaktualizował');
  await shot('173-co-nowego');
  await small('173b-co-nowego-male-okno');
  await page.locator('.modal button', { hasText: 'Super, gramy!' }).click();
  await count('.modal .whats-new-top', 0);
  if ((await page.evaluate(() => window.__seen)) !== 1) errors.push('Co nowego: po zamknięciu okno nie zapamiętało, że je widziano');
  await nav('Instancje');
  await nav('Graj');
  await count('.modal .whats-new-top', 0);

  // Ustawienia → Aktualizacje launchera: the version, the state, „Sprawdź teraz” and the switch.
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Aktualizacje launchera');
  await count('.set-row:has-text("Aktualizuj automatycznie") input:checked', 0);
  await count('.card:has-text("Aktualizacje launchera") button:has-text("Uruchom ponownie i zaktualizuj")', 1);
  await count('.set-row:has-text("Uruchamiaj razem z Windows") input:checked', 1);
  await count('.set-row:has-text("Zamknięcie okna zostawia launcher w tle") input:checked', 1);
  await shot('159-ustawienia-aktualizacja-gotowa');
  await fits('Ustawienia – aktualizacja gotowa');
  await page.evaluate(() => window.__self({ status: 'idle', latest: null, notes: null, upToDate: true }));
  await page.locator('.set-row', { hasText: 'Aktualizuj automatycznie' }).locator('.switch').click();
  await count('.set-row:has-text("Aktualizuj automatycznie") input:checked', 1);
  const updateState = () => page.locator('.update-state').innerText();
  if (!(await updateState()).includes(T('Masz najnowszą wersję'))) errors.push('Ustawienia: nie widać „Masz najnowszą wersję”');
  await viewTop('h2', 'Aktualizacje launchera');
  await shot('160-ustawienia-aktualizacje');
  await small('160b-ustawienia-aktualizacje-male-okno', async () => {
    await viewTop('h2', 'Aktualizacje launchera');
    await fits('Ustawienia – aktualizacje, małe okno');
  });
  // „Sprawdź teraz”: „Sprawdzam…”, then the answer – here a new version that starts downloading at once.
  await page.evaluate((notes) => ((window.__hold = true), (window.__selfNext = { status: 'downloading', latest: '2.6.1', percent: 42, upToDate: false, notes })), NOTES);
  await page.locator('button', { hasText: 'Sprawdź teraz' }).click();
  await page.waitForTimeout(200);
  if (!(await updateState()).includes(T('Sprawdzam…'))) errors.push('Ustawienia: nie widać „Sprawdzam…”');
  await count('button:has-text("Sprawdź teraz")[disabled]', 1);
  await shot('161-ustawienia-aktualizacje-sprawdzam');
  await release();
  await page.waitForTimeout(400);
  if (!(await updateState()).includes(T('Pobieram 42%'))) errors.push('Ustawienia: nie widać „Pobieram 42%”');
  await count('.card:has-text("Aktualizacje launchera") .progress', 1);
  await shot('162-ustawienia-aktualizacje-pobieram');
  // An update without the owner's signature is refused – in calm words.
  await page.evaluate(() => window.__self({ status: 'error', percent: null, latest: '2.6.1', notes: null, error: 'Aktualizacja 2.6.1 nie ma podpisu HammerShop, więc launcher jej nie zainstaluje. Jeśli to się powtarza, daj nam znać na Discordzie.' }));
  await count('.update-state.warn', 1);
  await shot('163-ustawienia-aktualizacje-brak-podpisu');
  await fits('Ustawienia – aktualizacja bez podpisu');
  await page.evaluate(() => window.__self({ status: 'error', error: 'Nie udało się sprawdzić aktualizacji launchera. Spróbuję ponownie później.' }));
  await count('.update-state.warn', 1);
  await page.evaluate(() => (window.__selfNext = null));

  // A build that cannot replace itself (the portable exe): it only tells – the button opens the download page.
  const RELEASE = { version: '2.6.1', notes: NOTES, url: 'https://hammerclient.com', size: 257000000, date: Date.now() - 3600e3 };
  await page.evaluate((release) => window.__self({ status: 'unsupported', supported: false, reason: 'portable', error: null, latest: null, notes: release.notes, release }), RELEASE);
  await count('.set-row:has-text("Aktualizuj automatycznie")', 0);
  await count('.card:has-text("Aktualizacje launchera") button:has-text("Pobierz ze strony")', 1);
  await viewTop('h2', 'Aktualizacje launchera');
  await shot('164-ustawienia-aktualizacje-wersja-przenosna');
  await fits('Ustawienia – wersja przenośna');
  await nav('Graj');
  await page.waitForTimeout(300);
  await count('.update-card button:has-text("Pobierz ze strony")', 1);
  await shot('165-nowa-wersja-wersja-przenosna');
  await fits('Nowa wersja – wersja przenośna');
  await page.evaluate(() => window.__self({ release: null, notes: null }));
  await count('.update-card', 0);
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  if (!(await updateState()).includes(T('Wersja przenośna nie aktualizuje się sama – nową pobierzesz ze strony.'))) errors.push('Ustawienia: nie widać, dlaczego wersja przenośna się nie aktualizuje');
  await page.evaluate(() => window.__self({ reason: 'dev' }));
  await page.waitForTimeout(200);
  if (!(await updateState()).includes(T('Wersja deweloperska nie aktualizuje się sama.'))) errors.push('Ustawienia: nie widać, że wersja deweloperska się nie aktualizuje');

  // „O launcherze”: the name and the version, no BETA mark and no line about it.
  await bottom();
  await count('.beta-pill, .beta-note', 0);
  await shot('166-o-launcherze');
  await fits('O launcherze');
  await small('166b-o-launcherze-male-okno', async () => {
    await bottom();
    await fits('O launcherze – beta, małe okno');
  });

  // „Wymagana aktualizacja”: nothing else can be done – but the window can still be minimised or closed.
  await nav('Graj');
  await page.evaluate((notes) => window.__self({ status: 'available', supported: true, reason: null, latest: '2.6.1', notes, upToDate: false, required: { version: '2.6.1', minVersion: '2.6.1' }, release: { version: '2.6.1', notes, url: 'https://hammerclient.com', size: 257000000, date: Date.now() } }), NOTES);
  await count('.overlay.must .modal', 1);
  await count('.update-card', 0);
  await shot('167-wymagana-aktualizacja');
  await modalFits('Wymagana aktualizacja');
  await page.keyboard.press('Escape');
  await page.mouse.click(60, 400);
  await count('.overlay.must .modal', 1); // neither Escape nor a click next to it closes it
  const behind = await page.evaluate(() => ({ shell: document.querySelector('.shell').inert, play: Boolean(document.elementFromPoint(900, 420)?.closest('.overlay.must')), bar: Boolean(document.elementFromPoint(1217, 19)?.closest('.tb-close')) }));
  if (!behind.shell || !behind.play) errors.push('Wymagana aktualizacja: da się kliknąć w launcher pod oknem');
  if (!behind.bar) errors.push('Wymagana aktualizacja: okno zasłania przyciski paska tytułu');
  await page.locator('.overlay.must button', { hasText: 'Zaktualizuj teraz' }).click();
  await page.evaluate(() => window.__self({ percent: 64 }));
  await count('.overlay.must .progress', 1);
  await count('.overlay.must button:has-text("Zaktualizuj teraz")[disabled]', 1);
  await shot('168-wymagana-aktualizacja-pobieranie');
  await small('168b-wymagana-aktualizacja-male-okno', () => modalFits('Wymagana aktualizacja, małe okno'));
  // A game is still running: the update waits, and the window says why.
  await page.evaluate(() => window.__self({ status: 'ready', percent: null, gameRunning: true }));
  await count('.overlay.must button:has-text("Zaktualizuj teraz")[disabled]', 1);
  await shot('169-wymagana-aktualizacja-gra-dziala');
  await page.evaluate(() => window.__self({ gameRunning: false }));
  await page.locator('.overlay.must button', { hasText: 'Zaktualizuj teraz' }).click();
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__installed)) !== 2) errors.push('Wymagana aktualizacja: „Zaktualizuj teraz” nie uruchomiło instalacji');
  // The launcher's own update failed: the download page is the way out.
  await page.evaluate(() => window.__self({ status: 'error', error: 'Nie udało się pobrać aktualizacji launchera. Spróbuję ponownie później.' }));
  await count('.overlay.must button:has-text("Pobierz ze strony")', 1);
  await shot('170-wymagana-aktualizacja-blad');
  await modalFits('Wymagana aktualizacja – błąd');
  // On a build that cannot replace itself the button opens the download page.
  await page.evaluate(() => window.__self({ status: 'unsupported', supported: false, reason: 'portable', error: null, latest: null }));
  await count('.overlay.must button:has-text("Pobierz nową wersję")', 1);
  await count('.overlay.must button:has-text("Zaktualizuj teraz")', 0);
  await shot('171-wymagana-aktualizacja-wersja-przenosna');
  await modalFits('Wymagana aktualizacja – wersja przenośna');
  // The shop stops answering (or the launcher is new enough): nothing is blocked any more.
  await page.evaluate(() => window.__self({ status: 'idle', supported: true, reason: null, required: null, release: null, latest: null, notes: null, upToDate: true }));
  await count('.overlay.must', 0);
  if (await page.evaluate(() => document.querySelector('.shell').inert)) errors.push('Wymagana aktualizacja: launcher został zablokowany po zamknięciu okna');

  // Hammer+: „Kup Hammer+” next to „Mam kod” – it leads to the launcher's own Sklep → „Hammer+ i młotki” (the plans,
  // paid on Stripe); the website's page only when the bot sells no plans.
  await page.evaluate(() => window.__plus(false));
  await plusPill();
  await count('.plus-acts button:has-text("Kup Hammer+")', 1);
  await count('.plus-acts button:has-text("Mam kod")', 1);
  await page.evaluate(() => (window.__opened = []) && (window.hs.app.openExternal = async (url) => (window.__opened.push(url), true)));
  await page.locator('.plus-acts button', { hasText: 'Kup Hammer+' }).click();
  await page.waitForFunction(() => HS.nav.current() === 'money' && document.querySelector('.sm-plus-card'), null, { timeout: 30000 }).catch(() => errors.push('Hammer+: „Kup Hammer+” nie otworzyło Sklepu → „Hammer+ i młotki”'));
  if (await page.evaluate(() => window.__opened.length)) errors.push(`Hammer+: „Kup Hammer+” otwiera ${await page.evaluate(() => window.__opened.join())}`);
  await shot('172-hammerplus-kup');
  await fits('Hammer+ – Kup Hammer+');
  await small('172b-hammerplus-kup-male-okno', () => fits('Hammer+ – Kup Hammer+, małe okno'));
  await plusPill();
  // „Zaproś znajomego”: a card for everybody (with Hammer+ or without) – its button opens the referral card of the website.
  await count('.refer-card', 1);
  await viewTop('h2', 'Zaproś znajomego');
  await page.evaluate(() => (window.__opened = []));
  await page.locator('.refer-card button', { hasText: 'Mój link polecający' }).click();
  if ((await page.evaluate(() => window.__opened.join())) !== 'https://hammerclient.com/launcher/polecaj') errors.push(`Zaproś znajomego: przycisk otwiera ${await page.evaluate(() => window.__opened.join())}`);
  // Nothing to confirm any more – a friend's sign-in counts by itself (the owner, 18 December).
  await count('.refer-confirm', 0);
  await count('.refer-card .refer-auto', 1);
  await shot('180-hammerplus-zapros-znajomego');
  await fits('Hammer+ – Zaproś znajomego');
  await small('180b-hammerplus-zapros-znajomego-male-okno', async () => {
    await viewTop('h2', 'Zaproś znajomego');
    await fits('Hammer+ – Zaproś znajomego, małe okno');
  });
  await page.evaluate(() => window.__plus(true));
  await count('.plus-hero.on', 1);
  await count('.refer-card', 1);
  await viewTop('h2', 'Zaproś znajomego');
  await shot('181-hammerplus-aktywny-zapros-znajomego');
  await page.evaluate(() => window.__plus(false));

  /* ── One's own cape without Hammer+: a picture and Kreator peleryny – each bought once for młotki, then used like with Hammer+ ── */
  await page.evaluate(() => window.__wallet({ hammers: 1650 }));
  await nav('Szafa');
  await wardrobe('capes');
  await count('.wd-tile.locked[data-thing="custom"] .hm-amt', 1);
  await shot('182-peleryny-wlasne-bez-hammerplus');
  await small('182b-peleryny-wlasne-male-okno', async () => {
      await fits('Szafa → Peleryny bez Hammer+, małe okno');
  });
  await page.locator('.wd-tile[data-thing="custom"]').click();
  await page.waitForTimeout(500);
  await count('.modal .shop-buy-line', 3);
  await shot('183-wlasna-peleryna-zakup');
  await modalFits('Własna peleryna z obrazka – zakup');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(700);
  await count('.modal .shop-buy-own', 1);
  await page.locator('.shop-buy-foot .btn.primary').click(); // „Wgraj obrazek”
  await page.waitForTimeout(600);
  await count('.modal', 0);
  await count('.wd-tile.on[data-thing="custom"]', 1);
  await noToasts();
  // The designer opens for everybody; saving asks for Hammer+ or the purchase – the design waits behind the Sklep's window.
  await page.locator('.wd-tile[data-thing="designer"]').click();
  await page.waitForTimeout(500);
  await page.locator('.cdz-shape[data-shape="crown"]').click();
  await count('.cdz-foot .btn', 3);
  await shot('184-kreator-peleryny-bez-hammerplus');
  await modalFits('Kreator peleryny bez Hammer+');
  await small('184b-kreator-peleryny-bez-hammerplus-male-okno', () => modalFits('Kreator peleryny bez Hammer+, małe okno'));
  await page.locator('.cdz-foot .btn.primary').click();
  await page.waitForTimeout(500);
  await count('.modal', 2);
  await shot('185-kreator-peleryny-zakup');
  await modalFits('Kreator peleryny – zakup');
  await page.locator('.shop-buy-foot .btn.primary').click();
  await page.waitForTimeout(700);
  await page.locator('.shop-buy-foot .btn.primary').click(); // „Wróć do projektu”
  await page.waitForTimeout(400);
  await count('.modal', 1);
  await count('.cdz-layer', 5); // the four of the design they had, and the crown
  await count('.cdz-foot .btn', 2);
  await page.locator('.cdz-foot .btn.primary').click();
  await page.waitForTimeout(600);
  await count('.modal', 0);
  await count('.wd-tile.on[data-thing="design"]', 1);
  await count('.wd-tile.locked[data-thing="custom"], .wd-tile.locked[data-thing="design"]', 0);
  if ((await page.evaluate(() => HS.state.shop?.hammers ?? null)) === 1650) errors.push('Własna peleryna: młotki nie zostały pobrane');
  await noToasts();
  await shot('186-peleryny-wlasne-kupione');

  /* ── Graj ze znajomymi (e4mc): the button next to GRAJ, the guide that gets the instance ready, the open world ── */
  await noToasts();
  await page.evaluate(() => HS.state.selectInstance('hammershop'));
  await nav('Graj');
  await top();
  await count('.play-bar .lan-btn', 1);
  await shot('190-graj-ze-znajomymi-przycisk');
  await small('190b-graj-ze-znajomymi-przycisk-male-okno', () => fits('Graj ze znajomymi – przycisk, małe okno'));
  await page.locator('.play-bar .lan-btn').click();
  await count('.modal .lan-steps li', 5);
  await count('.modal .lan-check .chip', 2); // e4mc and Fabric API
  await shot('191-graj-ze-znajomymi-poradnik');
  await modalFits('Graj ze znajomymi – poradnik');
  await small('191b-graj-ze-znajomymi-poradnik-male-okno', () => modalFits('Graj ze znajomymi – poradnik, małe okno'));
  // „Przygotuj i uruchom grę”: e4mc goes in, the window closes and the game starts.
  await page.evaluate(() => {
    window.__launched = [];
    window.hs.game.launch = async (id) => (window.__launched.push(id), new Promise(() => {}));
  });
  await modalBtn('Przygotuj i uruchom grę').click();
  await count('.modal', 0);
  if ((await page.evaluate(() => window.__launched.join())) !== 'hammershop') errors.push('Graj ze znajomymi: „Przygotuj i uruchom grę” nie uruchomiło gry');
  // The world is opened to LAN in the game – e4mc's address comes from the log: a toast and the card with the invitation.
  await noToasts();
  await page.evaluate(() => {
    window.__emit('game:state', { instanceId: 'hammershop', state: 'running' });
    const link = 'https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat+gracza+HammerGracz&mc=1.21.1&loader=fabric';
    window.__lan({ domain: 'tender-jazz.us.e4mc.link', instanceId: 'hammershop', mc: '1.21.1', loader: 'fabric', since: Date.now(), name: 'Świat gracza HammerGracz', link, web: true });
  });
  await count('.lan-card', 1);
  await count('.play-bar .lan-btn.on', 1);
  await count('#toasts .toast', 1);
  await shot('192-swiat-otwarty-dla-znajomych');
  await fits('Graj ze znajomymi – świat otwarty');
  await small('192b-swiat-otwarty-dla-znajomych-male-okno', () => fits('Graj ze znajomymi – świat otwarty, małe okno'));
  await noToasts();
  await page.locator('.lan-card button', { hasText: 'Kopiuj link zaproszenia' }).click();
  if (!(await page.evaluate(() => window.__clipboard)).startsWith('https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&')) errors.push(`Graj ze znajomymi: skopiowany link to ${await page.evaluate(() => window.__clipboard)}`);
  await page.locator('.lan-card button', { hasText: 'Kopiuj adres' }).last().click();
  if ((await page.evaluate(() => window.__clipboard)) !== 'tender-jazz.us.e4mc.link') errors.push(`Graj ze znajomymi: skopiowany adres to ${await page.evaluate(() => window.__clipboard)}`);
  // The guide again while the world is open: the address on top, the game already running.
  await noToasts();
  await page.locator('.play-bar .lan-btn').click();
  await count('.modal .lan-card', 1);
  await count('.modal .lan-check.ok', 1);
  await count('.modal-foot button:has-text("Gra działa")[disabled]', 1);
  await shot('193-graj-ze-znajomymi-poradnik-swiat-otwarty');
  await modalFits('Graj ze znajomymi – poradnik, świat otwarty');
  await closeModal();
  // The game ends: the card goes.
  await page.evaluate(() => {
    window.__lan(null);
    HS.state.running.clear();
    HS.state.progress.clear();
    HS.bus.emit('game');
  });
  await count('.lan-card', 0);
  await count('.play-bar .lan-btn.on', 0);
  // A Vanilla instance from its menu: a clear „no”, nothing to start.
  await noToasts();
  await nav('Instancje');
  await page.locator('.inst-card', { hasText: 'PvP 1.8.9' }).locator('.more').click();
  await menuItem('Graj ze znajomymi').click();
  await count('.modal .cloud-note.warn', 1);
  await count('.modal .lan-steps', 0);
  await shot('194-graj-ze-znajomymi-vanilla');
  await modalFits('Graj ze znajomymi – Vanilla');
  await closeModal();
  // The friend's side: the invitation to an e4mc world says what it needs.
  await page.evaluate(() => HS.inviteUi.fromLink('https://hammerclient.com/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat+gracza+Kowal&mc=1.21.1&loader=fabric'));
  await count('.modal .invite-head', 1);
  await count('.modal .cloud-note', 1);
  await shot('195-zaproszenie-do-swiata-e4mc');
  await modalFits('Zaproszenie do świata e4mc');
  await closeModal();
  await noToasts();

  /* ── Społeczność: Znajomi, „Zgłoś błąd”, the FPS ranking and the players' gallery (src/main/social.js) ── */
  await noToasts();
  await nav('Znajomi');
  await page.waitForTimeout(600);
  await count('.friends .friend', 5);
  await count('.friend .btn:has-text("Akceptuj")', 1);
  // every friend in a game has „Dołącz do gry” – also one who keeps the server hidden
  await count('.friends .btn:has-text("Dołącz do gry")', 3);
  await count('.fdot.playing', 3);
  await count('.friend:has-text("Bartek2010") small:has-text("Minecraft 1.21.1")', 1);
  await shot('200-znajomi');
  await fits('Znajomi');
  await small('200b-znajomi-male-okno', () => fits('Znajomi, małe okno'));
  await page.locator('.friend-add input').fill('NowyKolega');
  await page.locator('.friend-add button[type="submit"]').click();
  await page.waitForTimeout(400);
  await count('.friend:has-text("NowyKolega")', 1);
  await page.locator('.friend .btn:has-text("Akceptuj")').click();
  await page.waitForTimeout(400);
  await count('.friends .friend', 6);
  await noToasts();
  // a world opened for friends: the invitation window, as before
  await page.locator('.friends .btn:has-text("Dołącz do gry")').first().click();
  await page.waitForTimeout(500);
  await count('.modal', 1);
  await count('.modal .invite-head', 1);
  await shot('201-znajomi-dolacz');
  await closeModal();
  await page.waitForTimeout(300);

  // Czat: the list, a group with an invitation to a game, somebody who types, the group's people, a new group.
  await nav('Czat');
  await page.waitForTimeout(400);
  await count('.chat-room[data-room]', 2);
  await page.locator('.chat-room[data-room^="g_"]').click();
  await page.waitForTimeout(400);
  await count('.chat-join button', 1);
  await page.evaluate(() => ((window.__chatTyping = [{ room: `g_${'2'.repeat(16)}`, mc: 'a'.repeat(32), until: Date.now() + 60_000 }]), window.__chatTell()));
  await shot('201h-czat');
  await fits('Czat');
  await small('201i-czat-male-okno', () => fits('Czat, małe okno'));
  await page.evaluate(() => ((window.__chatTyping = []), window.__chatTell()));
  await page.locator('.chat-head .btn', { hasText: LANG === 'en' ? 'People' : 'Osoby' }).click();
  await shot('201j-czat-osoby');
  await modalFits('Czat – osoby w grupie');
  await closeModal();
  await page.locator('.chat-new').click();
  await shot('201k-czat-nowa-grupa');
  await modalFits('Czat – nowa grupa');
  await closeModal();
  await nav('Znajomi');
  await page.waitForTimeout(400);

  // „Dołącz do gry” to a friend on a server: the version like theirs, the instances with it first, a new one with it.
  await page.locator('.friend', { hasText: 'Bartek2010' }).locator('.join-game').click();
  await page.waitForTimeout(700);
  await count('.modal .fj-hero', 1);
  await count('.modal .fj-ver b:has-text("Minecraft 1.21.1")', 1);
  await count('.modal .fj-where code', 1);
  const atLeast = async (selector, min) => {
    const n = await page.locator(selector).count();
    if (n < min) errors.push(`${selector}: ${n} zamiast co najmniej ${min}`);
  };
  await atLeast('.modal .pick-row', 5); // (the invitations above made instances of their own)
  await atLeast('.modal .pick-row .chip.ok', 3);
  await count('.modal .fj-group', 2);
  await count('.modal .pick-row input:checked', 1);
  await count('.modal .pick-row:has(.chip.ok) input:checked', 1);
  await shot('201b-dolacz-do-gry-serwer');
  await modalFits('Dołącz do gry');
  await small('201c-dolacz-do-gry-male-okno', () => modalFits('Dołącz do gry, małe okno'));
  // another version picked: a warning
  await page.locator('.modal .pick-row', { hasText: 'PvP 1.8.9' }).click();
  await count('.modal .cloud-note.warn', 1);
  await shot('201d-dolacz-do-gry-inna-wersja');
  await closeModal();
  await page.waitForTimeout(300);

  // A friend who hides the server: a plain note, a field for the address, a new instance with their version.
  await page.locator('.friend', { hasText: 'Kuba_Gra' }).locator('.join-game').click();
  await page.waitForTimeout(700);
  await count('.modal .fj-field input', 1);
  await count('.modal .fj-ver b:has-text("Minecraft 1.21.8")', 1);
  await count('.modal .pick-row:has(.fj-new) input:checked', 1);
  await shot('201e-dolacz-do-gry-ukryty-serwer');
  await modalFits('Dołącz do gry – ukryty serwer');
  await page.locator('.modal .fj-field input').fill('mc.kubagra.pl');
  await page.locator('.modal .fj-field .btn').click();
  await page.waitForTimeout(600);
  await count('.modal .fj-where code', 1);
  await shot('201f-dolacz-do-gry-wpisany-adres');
  await small('201g-dolacz-do-gry-wpisany-adres-male-okno', () => modalFits('Dołącz do gry – wpisany adres, małe okno'));
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(600);
  await count('.modal', 0);
  const joined = await page.evaluate(() => window.__friendJoined);
  if (!joined?.created || joined.server !== 'mc.kubagra.pl') errors.push(`Dołącz do gry: nowa instancja i serwer – ${JSON.stringify(joined)}`);
  await page.evaluate(async (id) => {
    window.__dropInstance(id);
    HS.state.running.clear();
    HS.state.progress.clear();
    await HS.state.refreshInstances();
    await HS.state.selectInstance('hammershop');
    HS.bus.emit('game');
  }, joined?.instanceId);
  await noToasts();
  await page.waitForTimeout(300);

  // „Zgłoś błąd” in the account's window: the form, then the ticket on Discord.
  await page.locator('.account-chip').click();
  await page.locator('.report-link').click();
  await page.waitForTimeout(400);
  await count('.modal textarea', 1);
  await shot('202-zglos-blad');
  await small('202b-zglos-blad-male-okno');
  await page.locator('.modal textarea').fill('Gra wyłącza się po wejściu do Netheru, za każdym razem.');
  await page.locator('.modal .btn.primary').click();
  await page.waitForTimeout(700);
  await count('.report-id', 1);
  await shot('203-zglos-blad-ticket');
  await closeModal();
  await page.waitForTimeout(300);

  // Ranking FPS next to the last test: what goes public, then the place among players with the same card.
  await nav('Optymalizacja');
  await optOpen('fps');
  await page.waitForTimeout(600);
  await count('.bench-rank', 1);
  await cardTop('.bench-rank');
  await shot('204-ranking-fps');
  await page.locator('.bench-rank .btn.primary').click();
  await page.waitForTimeout(600);
  await count('.bench-rank.done', 1);
  await cardTop('.bench-rank');
  await shot('205-ranking-fps-wyslany');
  await small('205b-ranking-fps-wyslany-male-okno', async () => {
    await cardTop('.bench-rank');
    await fits('Ranking FPS, małe okno');
  });
  await noToasts();

  // Galeria → „Do galerii graczy” and „Moje zrzuty w galerii”.
  await nav('Galeria');
  await page.waitForTimeout(400);
  await page.locator('.shot').first().click();
  await page.waitForTimeout(300);
  await page.locator('button:has-text("Do galerii graczy")').click();
  await page.waitForTimeout(400);
  await count('.upload-preview', 1);
  await page.locator('.modal input').first().fill('Zachód słońca nad wioską');
  await shot('206-galeria-wyslij');
  await page.locator('.modal .btn.primary').click();
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await noToasts();
  await page.locator('.page-head button[title="Moje zrzuty w galerii"]').click();
  await page.waitForTimeout(500);
  await count('.my-picture', 3);
  await shot('207-galeria-moje-zrzuty');
  await closeModal();
  await page.waitForTimeout(300);

  /* ── The seven features of 1.0.4: sound, laptop mode, import from other launchers, shortcuts, quick game settings,
     the screenshot editor and the note when a friend starts playing – each screen at 1366×768 ── */
  await page.setViewportSize({ width: 1366, height: 768 });
  await noToasts();
  // Ustawienia → Dźwięk i powiadomienia, the speaker in the title bar, Tryb laptopa
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await count('#tb-sound', 1);
  await count('#tb-sound.off', 0);
  await viewTop('h2', 'Dźwięk i powiadomienia');
  await shot('300-ustawienia-dzwiek');
  await fits('Dźwięk i powiadomienia');
  await page.locator('#tb-sound').click();
  await page.waitForTimeout(300);
  await count('#tb-sound.off', 1);
  await count('.sound-muted', 1);
  if ((await page.evaluate(() => window.hs.settings.get())).soundMuted !== true) errors.push('Dźwięk: głośnik na pasku nie wyciszył launchera');
  await shot('301-dzwiek-wyciszony');
  await fits('Dźwięk wyciszony');
  await page.locator('.sound-muted button').click();
  await page.waitForTimeout(300);
  await count('#tb-sound.off', 0);
  await count('.sound-muted', 0);
  await viewTop('h2', 'Gra');
  await count('.set-row b:text-is("Tryb laptopa")', 1);
  await shot('302-ustawienia-tryb-laptopa');
  await fits('Tryb laptopa');
  await small('302b-ustawienia-dzwiek-male-okno', async () => {
    await viewTop('h2', 'Dźwięk i powiadomienia');
    await fits('Dźwięk i powiadomienia, małe okno');
  });
  await page.setViewportSize({ width: 1366, height: 768 });

  // Instancje → „Z innego launchera”: what was found, one picked, a MultiMC folder, the copy in the background
  await nav('Instancje');
  await page.waitForTimeout(300);
  await top();
  await shot('303-instancje-z-innego-launchera');
  await fits('Instancje z importem');
  await page.locator('.page-head .more-ways').click();
  await page.locator('.menu button', { hasText: 'Z innego launchera' }).click();
  await page.waitForTimeout(600);
  await count('.import-item', 6);
  await count('.import-item.off', 1);
  await count('.import-kind', 6);
  await shot('304-import-lista');
  await modalFits('Import z innego launchera');
  // a client that plays many versions in one folder: the version is asked for, plain Minecraft gets Fabric with Hammer Client
  await page.locator('.import-kind', { hasText: 'Badlion Client' }).click();
  await count('.import-item', 1);
  await page.locator('.import-item').click();
  await page.waitForTimeout(400);
  await count('.import-ask select', 1);
  await page.locator('.import-ask select').selectOption('1.21.1');
  await page.waitForTimeout(150);
  await count('.import-hc .switch', 1);
  await page.locator('.import-part[data-part="servers.dat"]').click();
  await count('.import-part:not(.on)', 1);
  await shot('304b-import-klient');
  await modalFits('Import – klient');
  await page.locator('.import-kind', { hasText: 'Wszystko' }).click();
  await page.locator('.import-item', { hasText: 'Fabulous Fabric' }).click();
  await count('.import-item.on', 1);
  await count('.import-hc .switch', 1);
  await shot('305-import-wybrana');
  await modalFits('Import – wybrana instancja');
  await page.locator('.modal-foot button', { hasText: 'Wybierz folder…' }).click();
  await page.waitForTimeout(500);
  await count('.import-item', 7);
  await count('.import-item.on[data-kind="multimc"]', 1);
  await shot('306-import-folder-multimc');
  await modalFits('Import – folder z MultiMC');
  await small('306b-import-male-okno', () => modalFits('Import, małe okno'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('.import-item', { hasText: 'Fabulous Fabric' }).click();
  await page.evaluate(() => (window.__hold = true));
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(900);
  await count('.modal', 0);
  await count('.inst-card.making', 1);
  await shot('307-import-kopiowanie');
  await fits('Import – kopiowanie');
  await release();
  await page.waitForTimeout(900);
  await count('.inst-card.making', 0);
  await count('.inst-card h3:text-is("Fabulous Fabric")', 1);
  await shot('308-import-gotowe');
  await noToasts();
  await page.waitForTimeout(1700); // the task card in the sidebar goes away by itself

  // The instance menu: „Szybkie ustawienia gry” and „Skrót na pulpicie” (Windows)
  await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
  await count('.menu button:has-text("Szybkie ustawienia gry")', 1);
  await count('.menu button:has-text("Skrót na pulpicie")', 1);
  await shot('309-instancja-menu-skrot-i-ustawienia');
  await menuItem('Skrót na pulpicie').click();
  await page.waitForTimeout(400);
  if (!(await page.evaluate(() => window.__shortcut))) errors.push('Skrót na pulpicie: launcher nie dostał prośby o skrót');
  await count('#toasts .toast', 1);
  await shot('310-skrot-na-pulpicie');
  await noToasts();
  await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
  await menuItem('Szybkie ustawienia gry').click();
  await page.waitForTimeout(500);
  await count('.go-key', 18);
  await count('.go-key.changed', 1); // Sprint on R in the sample options.txt
  await shot('311-szybkie-ustawienia');
  await modalFits('Szybkie ustawienia gry');
  await page.locator('.modal .modal-body').evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.locator('.go-key').first().click();
  await page.waitForTimeout(150);
  await count('.go-key.listening', 1);
  await shot('312-szybkie-ustawienia-nowy-klawisz');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(150);
  await count('.go-key.listening', 0);
  await count('.go-key.changed', 2);
  await shot('313-szybkie-ustawienia-klawisz-zmieniony');
  await modalFits('Szybkie ustawienia gry – klawisze');
  await small('313b-szybkie-ustawienia-male-okno', () => modalFits('Szybkie ustawienia gry, małe okno'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(400);
  await count('.modal', 0);
  const written = await page.evaluate(() => window.__optionsWritten);
  if (written?.keys?.['key.forward'] !== 'key.keyboard.up') errors.push(`Szybkie ustawienia gry: zapisany klawisz „do przodu” to ${written?.keys?.['key.forward']}`);
  await shot('314-szybkie-ustawienia-zapisane');
  await noToasts();
  // …and while that instance's game runs: everything locked, with the reason
  await page.evaluate(() => window.__goRun('hammershop', true));
  await page.waitForTimeout(300);
  await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
  await menuItem('Szybkie ustawienia gry').click();
  await page.waitForTimeout(500);
  await count('.modal .cloud-note.warn', 1);
  await count('.modal-foot .btn.primary:disabled', 1);
  await shot('315-szybkie-ustawienia-gra-dziala');
  await modalFits('Szybkie ustawienia gry – gra działa');
  await closeModal();
  await page.evaluate(() => window.__goRun('hammershop', false));
  await page.waitForTimeout(300);
  await noToasts();

  // Galeria → a screenshot → „Edytuj”: crop, a caption, the gold frame and badge – saved as a new file
  await nav('Galeria');
  await page.waitForTimeout(500);
  await page.locator('.shot').first().click();
  await page.waitForTimeout(300);
  await page.locator('.lb-top button', { hasText: 'Edytuj' }).click();
  await page.waitForSelector('.se-stage.ready', { timeout: 30000 }).catch(() => {}); // the picture is decoded – slow on a busy machine
  await page.waitForTimeout(300);
  await count('.se-stage.ready', 1);
  await shot('316-edytor-zrzutu');
  await modalFits('Edytor zrzutów');
  await page.locator('.se-section .seg button', { hasText: '9:16' }).click();
  await page.locator('.se-section input.input').fill('Zamek na wyspie');
  await page.locator('.se-section.gold .switch').first().click();
  await page.locator('.se-section.gold .switch').last().click();
  await page.waitForTimeout(300);
  await shot('317-edytor-9-16-napis-ramka');
  await page.locator('.se-section .seg button', { hasText: '1:1' }).click();
  await page.locator('.se-section select').selectOption('pixel');
  await page.locator('.se-swatch.gold').click();
  await page.waitForTimeout(200);
  // the bottom-right corner dragged in: a smaller square
  const before = await page.locator('.se-crop').boundingBox();
  const corner = await page.locator('.se-handle.se').boundingBox();
  await page.mouse.move(corner.x + 8, corner.y + 8);
  await page.mouse.down();
  await page.mouse.move(corner.x - 80, corner.y - 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const after = await page.locator('.se-crop').boundingBox();
  if (!(after.width < before.width - 20) || Math.abs(after.width - after.height) > 3) errors.push(`Edytor zrzutów: róg kadru 1:1 nie zmniejszył kwadratu (${Math.round(before.width)} → ${Math.round(after.width)}×${Math.round(after.height)})`);
  await page.mouse.move(after.x + after.width / 2, after.y + after.height / 2);
  await page.mouse.down();
  await page.mouse.move(after.x + after.width / 2 + 60, after.y + after.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  await shot('318-edytor-kwadrat-piksele-zloty');
  await modalFits('Edytor zrzutów – kwadrat');
  await small('318b-edytor-male-okno', () => modalFits('Edytor zrzutów, małe okno'));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.waitForTimeout(300);
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(800);
  await count('.modal', 0);
  const saved = await page.evaluate(() => window.__savedEdit);
  if (!saved?.png || !/-edytowany\.png$/.test(saved.file)) errors.push(`Edytor zrzutów: zapisany plik ${JSON.stringify(saved)}`);
  await count('.lightbox', 1);
  await shot('319-edytor-zapisany-w-podgladzie');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  if (!/-edytowany\.png$/.test((await page.locator('.shot').first().getAttribute('title')) ?? '')) errors.push('Edytor zrzutów: nowy plik nie jest pierwszy w Galerii');
  await shot('320-galeria-z-edytowanym');
  await noToasts();

  // Mój serwer: the welcome, the window that makes one, its page tab by tab, the address through playit.gg
  await nav('Mój serwer');
  await count('.host-hero', 1);
  await shot('330-moj-serwer');
  await page.locator('[data-act="create"]').click();
  await page.locator('.host-form .select').first().waitFor();
  await shot('331-moj-serwer-nowy');
  await modalFits('Nowy serwer');
  await page.locator('.host-eula input').check();
  await page.locator('.modal-foot .btn.primary').click();
  await page.locator('.host-state.running').waitFor();
  await noToasts();
  await shot('332-moj-serwer-dziala');
  await page.evaluate(() => {
    window.__claimWaits = true;
    window.__emit('host:state', { ...window.__host.servers[0], players: [{ name: 'Kowal', since: Date.now() - 24e5 }, { name: 'Ola_xd', since: Date.now() - 6e5 }], knocking: [{ name: 'Marek2012', at: Date.now() }] });
  });
  await page.locator('[data-act="link"]').click();
  await page.locator('.host-wait').waitFor();
  await shot('333-moj-serwer-lacze-playit');
  await page.evaluate(() => ((window.__claimWaits = false), window.__emit('host:tunnel', { supported: true, linked: true, claim: null, phase: 'online', address: 'hammer-ekipa.gl.joinmc.link', message: null, help: null, progress: null })));
  await page.locator('.host-address.on').waitFor();
  await noToasts();
  await shot('334-moj-serwer-adres');
  // the server's own name instead of playit.gg's words, and the window that changes it
  await page.evaluate(() => window.__emit('host:state', { ...window.__host.servers[0], state: 'running', domain: { name: 'nasz-swiat', address: 'nasz-swiat.hammerclient.com', ready: true, waiting: false } }));
  await page.locator('.host-address [data-act="domain"]').click();
  await page.locator('.host-domain input').waitFor();
  await shot('334b-moj-serwer-wlasny-adres');
  await modalFits('Adres serwera');
  await page.keyboard.press('Escape');
  await count('.modal', 0);
  for (const [tab, name] of [['console', '335-moj-serwer-konsola'], ['players', '336-moj-serwer-gracze'], ['addons', '337-moj-serwer-pluginy'], ['world', '338-moj-serwer-swiat'], ['settings', '339-moj-serwer-ustawienia']]) {
    await page.locator(`.hub-tab[data-tab="${tab}"]`).click();
    await page.waitForFunction(() => !document.querySelector('.hub-pane .skeleton'));
    await shot(name);
  }
  await page.evaluate(() => window.__emit('host:state', { ...window.__host.servers[0], state: 'stopped', players: [], error: 'Port 25565 jest zajęty przez inny program – pewnie działa już drugi serwer Minecrafta. Zamknij go albo ustaw tu inny port.' }));
  await page.locator('.hub-tab[data-tab="overview"]').click();
  await count('.hub-note.err', 1);
  await noToasts();
  await shot('340-moj-serwer-blad');

  // „Znajomy wszedł do gry” with the launcher in front: a toast with „Dołącz”
  await page.evaluate(() => window.__emit('friends:started', { title: 'Ola gra teraz', body: 'Gra na skyblock.example.net. Kliknij, żeby dołączyć.', join: 'Ola' }));
  await page.waitForTimeout(300);
  await count('#toasts .toast', 1);
  await shot('321-znajomy-gra-teraz');
  await noToasts();
  await page.setViewportSize({ width: 1240, height: 780 });

  /* ── How the launcher is organised: the menu's groups, Szukaj (Ctrl+K), the instance's page, Ustawienia by category ── */
  {
    const wide = async (where) => {
      const over = await page.evaluate(() => {
        const out = [];
        for (const sel of ['.palette', '.key-sheet', '.hub-head', '.hub-tabs', '.set-layout', '#activity', '#nav']) {
          const el = document.querySelector(sel);
          if (el && el.scrollWidth > el.clientWidth + 1) out.push(`${sel} jest szersze niż jego miejsce o ${el.scrollWidth - el.clientWidth} px`);
          const r = el?.getBoundingClientRect();
          if (r && r.width && (r.right > window.innerWidth + 1 || r.left < -1)) out.push(`${sel} wystaje poza okno`);
        }
        return out;
      });
      for (const line of over) errors.push(`${where}: ${line}`);
    };
    await page.evaluate(() => window.HS.go('home'));
    await count('.nav-item', 8);
    await count('#tb-search', 1);
    // Szukaj: nothing typed, a word, a setting, nothing found
    await page.keyboard.press('Control+k');
    await page.locator('.palette').waitFor();
    await shot('400-szukaj');
    await wide('Szukaj');
    await page.locator('.pal-input').fill('mody');
    await shot('400b-szukaj-wyniki');
    await page.locator('.pal-filter[data-filter="setting"]').click();
    await page.locator('.pal-input').fill('ram');
    await shot('400c-szukaj-ustawienia');
    await small('400d-szukaj-male-okno', () => wide('Szukaj, małe okno'));
    await page.locator('.pal-input').fill('qqqzzzxx');
    await page.locator('.pal-empty').waitFor();
    await shot('400e-szukaj-nic');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await count('.palette', 0);
    // the sheet with the shortcuts
    await page.evaluate(() => window.HS.paletteUi.shortcuts());
    await page.locator('.key-sheet').waitFor();
    await shot('401-skroty');
    await small('401b-skroty-male-okno', () => wide('Skróty, małe okno'));
    await closeModal();
    // the instance's page, tab by tab
    await page.evaluate(() => window.HS.instanceUi.open('hammershop', 'overview'));
    await page.locator('.hub-overview').waitFor();
    await shot('402-strona-instancji');
    await fits('Strona instancji');
    await wide('Strona instancji');
    for (const [tab, name] of [['mods', '402b-strona-instancji-mody'], ['worlds', '402c-strona-instancji-swiaty'], ['servers', '402d-strona-instancji-serwery'], ['shots', '402e-strona-instancji-zrzuty'], ['console', '402f-strona-instancji-konsola'], ['settings', '402g-strona-instancji-ustawienia']]) {
      await page.locator(`.hub-tab[data-tab="${tab}"]`).click();
      await page.waitForTimeout(350);
      await shot(name);
      await fits(`Strona instancji – ${tab}`);
      await wide(`Strona instancji – ${tab}`);
    }
    await small('402h-strona-instancji-male-okno', async () => {
      await page.locator('.hub-tab[data-tab="overview"]').click();
      await page.waitForTimeout(250);
      await fits('Strona instancji, małe okno');
      await wide('Strona instancji, małe okno');
    });
    await small('402i-strona-instancji-mody-male-okno', async () => {
      await page.locator('.hub-tab[data-tab="mods"]').click();
      await page.waitForTimeout(350);
      await fits('Strona instancji – mody, małe okno');
      await wide('Strona instancji – mody, małe okno');
    });
    // Ustawienia: every category by itself, then the search
    await page.evaluate(() => window.HS.go('settings'));
    await page.locator('.set-cats').waitFor();
    await count('.set-cat:not(.set-all)', 11);
    for (const id of ['accounts', 'game', 'java', 'sound', 'files', 'look', 'backup', 'disk', 'updates', 'about']) {
      await page.evaluate((cat) => window.HS.settingsUi.show(cat), id);
      await count('.settings > .card:not([hidden])', 1);
      await shot(`403-ustawienia-${id}`);
      await fits(`Ustawienia – ${id}`);
      await wide(`Ustawienia – ${id}`);
    }
    await small('403b-ustawienia-kategorie-male-okno', async () => {
      await page.evaluate(() => window.HS.settingsUi.show('game'));
      await fits('Ustawienia – kategorie, małe okno');
      await wide('Ustawienia – kategorie, małe okno');
    });
    await page.locator('.set-search input').fill('ram');
    await page.locator('.settings.searching .hit').first().waitFor();
    await shot('403c-ustawienia-szukaj');
    await fits('Ustawienia – szukanie');
    await page.locator('.set-search input').fill('qqqzzzxx');
    await page.waitForTimeout(200);
    await shot('403d-ustawienia-szukaj-nic');
    await page.locator('.set-search input').fill('');
    await page.evaluate(() => window.HS.settingsUi.show('accounts'));
  }

  /* ── Montaż klipów, Skaner modów, Test internetu (scripts/preview-tools.js; alone: --only=tools) ── */
  await require('./preview-tools').walk({ page, shot, errors });

  /* ── Ustawienia → Język / Language: the other language applies at once; back again, every text is as it was ── */
  await nav('Ustawienia');
  await page.waitForTimeout(300);
  await viewTop('h2', 'Wygląd');
  await shot('140-ustawienia-jezyk');
  await fits('Ustawienia – język');
  await small('140b-ustawienia-jezyk-male-okno', async () => {
    await viewTop('h2', 'Wygląd');
    await fits('Ustawienia – język, małe okno');
  });
  const other = LANG === 'en' ? 'pl' : 'en';
  const languageSelect = () => page.locator('.set-row select:has(option[value="auto"])');
  const everyText = () => page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[title],[aria-label],[placeholder]')].map((el) => `${el.getAttribute('title') ?? ''}|${el.getAttribute('aria-label') ?? ''}|${el.getAttribute('placeholder') ?? ''}`)].join('\n'));
  await count('html[lang="' + LANG + '"]', 1);
  const textBefore = await everyText();
  await language.pause(page, true);
  await languageSelect().selectOption(other);
  await page.waitForTimeout(700);
  await count('html[lang="' + other + '"]', 1);
  const textOther = await everyText();
  if (textOther === textBefore) errors.push('Język: po zmianie języka strona wygląda tak samo');
  if (!textOther.includes(other === 'en' ? 'Settings' : 'Ustawienia')) errors.push('Język: strona nie przeszła na wybrany język');
  await top();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, '141-jezyk-zmieniony.png') });
  console.log('✓ 141-jezyk-zmieniony');
  await languageSelect().selectOption('auto');
  await page.waitForTimeout(700);
  await language.pause(page, false);
  await count('html[lang="' + LANG + '"]', 1);
  if ((await everyText()) !== textBefore) errors.push('Język: po powrocie do pierwszego języka teksty na stronie nie są takie jak przedtem');

  await language.finish(page, errors);
  await browser.close();
  if (errors.length) {
    console.error('Błędy w konsoli strony:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
}

/**
 * Opens a page of the launcher the way a player does – by the name the walks and the tests know it by: a place of the
 * rail, a tab of a place (Mój serwer, Czat, Konsola), or a page that lives in the instance (Mody, Światy, Galeria:
 * HS.go, what Szukaj calls). Instancje opens on its cards (every instance at once); `isles: true` leaves the islands.
 */
const PLACES = {
  Graj: ['home'], Instancje: ['instances'], Serwery: ['servers'], 'Mój serwer': ['servers', 'host'], Znajomi: ['friends', 'friends'], Czat: ['friends', 'chat'],
  Mody: ['', 'mods'], Światy: ['', 'worlds'], Galeria: ['', 'gallery'], Optymalizacja: ['optimize'], Skórka: ['skin'], Szafa: ['skin'], Sezon: ['shop', 'season'], Sklep: ['shop', 'shop'], Katalog: ['', 'catalog'], 'Hammer+ i młotki': ['shop', 'money'], Przekuwanie: ['shop', 'reforge'], Ustawienia: ['settings', 'settings'], Konsola: ['settings', 'console'],
  Play: ['home'], Instances: ['instances'], Servers: ['servers'], Friends: ['friends', 'friends'], Optimization: ['optimize'], Skin: ['skin'], Shop: ['shop', 'shop'], Catalogue: ['', 'catalog'], Settings: ['settings', 'settings'],
};
async function openPage(page, title, { isles = false } = {}) {
  const [place, tab] = PLACES[title] ?? [title];
  if (!place) return page.evaluate((id) => window.HS.go(id), tab);
  await page.locator(`.nav-item[data-page="${place}"]`).click();
  if (tab) await page.locator(`#subtabs .subtab[data-page="${tab}"]`).click();
  if (place === 'instances' && !isles) await page.locator('[data-view="grid"]').click();
  return undefined;
}

// The fake launcher is also used by the website's clip recorder (hammershop-bot/tools/record-launcher-clips.js).
module.exports = { mock, PAGE, openPage };

if (require.main === module) {
  main().catch(async (err) => {
    console.error(err);
    await whenStepFails?.().catch(() => {});
    process.exit(1);
  });
}
