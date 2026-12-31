#!/usr/bin/env node
'use strict';

/**
 * Records the short looping clips of Hammer Launcher that the website shows („gify” – really muted looping videos,
 * about ten times smaller than a GIF): the real launcher interface in Chromium with the launcher's own fake backend
 * (hammer-launcher/scripts/preview.js → mock), a drawn mouse cursor that moves smoothly, and natural pauses.
 *
 *   node tools/record-launcher-clips.js                      all clips
 *   node tools/record-launcher-clips.js graj sklep           only these
 *   node tools/record-launcher-clips.js --launcher=../hammer-launcher --out=web/public/assets/launcher/clips --keep
 *   node tools/record-launcher-clips.js --stills [names]     the still pictures of the page instead (see STILLS below)
 *   node tools/record-launcher-clips.js --sheet=/tmp/sheets  also a contact sheet of every clip (to look at)
 *
 * Each clip becomes <out>/<name>.webm (VP9), <name>.mp4 (H.264) and <name>-poster.webp (the first frame), 1280×800,
 * 30 fps, looping seamlessly (the last moments fade into the first frame). The clips are: graj, szukaj, instancja,
 * mody, optymalizacja, motywy, skorka (the Szafa), sezon, sklep (the Witryna), przekuwanie. A clip has a camera: r.zoom() moves in on the part that matters (the
 * window is drawn at 2×, so a zoom up to 2× stays sharp) – every picture is cut and scaled by a canvas in a second
 * Chromium page, to a fraction of a pixel, so a slow zoom does not shake. After a change in the launcher (a new logo,
 * a new look) run it again – the website picks the files up as they are (their addresses carry a stamp of the content).
 *
 * Virtual time: Playwright's clock drives the launcher's timers and requestAnimationFrame, and every CSS animation /
 * transition is paused and moved forward by hand – one step of 1/30 s per picture. So a clip is as smooth on a slow
 * machine as on a fast one, and the same every time. Drawn at 2× and scaled down, so the text stays sharp.
 *
 * Needs: Playwright with Chromium (the launcher's devDependency is enough) and ffmpeg with libvpx-vp9 and libx264.
 * Nothing goes to the internet: the launcher runs from its files with fake data (news, mods, an account…). Nothing
 * on screen is a measured number (no FPS results) or an invented offer; the launcher's version line is hidden.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ARGS = process.argv.slice(2);
const opt = (name, fallback) => (ARGS.find((a) => a.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=').slice(1).join('=');
const LAUNCHER = path.resolve(opt('launcher', path.join(__dirname, '..', '..', 'hammer-launcher')));
const OUT = path.resolve(opt('out', path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', 'clips')));
const KEEP = ARGS.includes('--keep'); // keep the raw frames (in the system's temp folder) for a look
const SHEET = opt('sheet', '') || null; // --sheet=<folder>: a contact sheet of every clip there (to look at, not served)
const STILLS_ONLY = ARGS.includes('--stills'); // the still screenshots of the page (into --shots=, default: the folder above the clips)
const SHOTS = path.resolve(opt('shots', path.dirname(OUT)));
// (the films of tools/film take other sizes: REC_SIZE=1040x1849x2 REC_FPS=60)
const [WIDTH, HEIGHT, SCALE] = (process.env.REC_SIZE ?? '1280x800x2').split('x').map(Number); // drawn at 2×, scaled down to 1280×800
const FPS = Number(process.env.REC_FPS ?? 30);
const STEP = 1000 / FPS;
const LOOP_FADE = 0.7; // seconds: the end fades into the beginning, so the loop has no jump

function playwright() {
  const places = [path.join(LAUNCHER, 'node_modules', 'playwright'), 'playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright'];
  for (const p of places) {
    try {
      return require(p);
    } catch {
      // the next place
    }
  }
  throw new Error('Playwright nie jest zainstalowany – w folderze launchera: npm install && npx playwright install chromium');
}

/* ───────────── In the page: the launcher's own data made fit for a public website ───────────── */

/** Runs after the launcher's mock, before its scripts: plain news (no version numbers), no invented member counts,
 *  contests, offers or FPS results, neutral instances (no third-party modpack), and our Discord server's real icon. */
function patch({ version, icon }) {
  const day = 864e5;
  const now = Date.now();
  const date = (ms) => new Date(ms).toLocaleDateString('pl-PL');
  window.__feed({
    news: [
      { id: 'w3', title: 'Nowy sezon co miesiąc', body: 'Grasz, wbijasz poziomy i zbierasz rzeczy, które da się zdobyć tylko w tym sezonie.', tag: 'Nowość', date: date(now - day), at: now - day, url: null, image: null, pinned: true },
      { id: 'w2', title: 'Hammer Client od 1.8.9 po najnowszego Minecrafta', body: 'Menu Hammer, HUD i moduły na starych i nowych wersjach – launcher sam dobiera Javę i loader.', tag: 'Aktualizacja', date: date(now - day), at: now - day - 3600e3, url: null, image: null, pinned: false },
      { id: 'w1', title: 'Tryb foto i podsumowanie sesji', body: 'F6 – kamera krąży wokół Twojej postaci. J – czas gry, dystans i bloki z całej sesji na jednej karcie.', tag: 'Porada', date: date(now - 2 * day), at: now - 2 * day, url: null, image: null, pinned: false },
    ],
  });
  window.__self({ current: version });
  window.__noOffers = true; // the Sklep's banner shows Hammer+ and młotki, never an offer made up for the clip
  window.__featured = []; // no made-up „Polecane serwery” with player counts
  const hs = window.hs;
  const discord = hs.community.discord;
  hs.community.discord = async () => ({ ...(await discord()), name: 'Hammer Launcher', ...(icon ? { iconUrl: icon } : {}), members: null, online: null, live: false });
  // No sample FPS-test results on the Optymalizacja page – they would read as measured numbers.
  const bench = hs.benchmark.info;
  hs.benchmark.info = async (id) => ({ ...(await bench(id)), history: [] });
  const info = hs.app.info;
  hs.app.info = async () => ({ ...(await info()), version });
  hs.app.openExternal = async () => true;
  hs.instances.newer = async () => null; // no „Nowy Minecraft …” strip
  // No address that looks like somebody's home connection (Szukaj lists the servers with their addresses).
  const servers = hs.servers.list;
  hs.servers.list = async (...args) => {
    const list = await servers(...args);
    if (!Array.isArray(list)) return list;
    return list.filter((s) => s.name !== 'Hypixel').map((s) => (/^\d+\.\d+\.\d+\.\d+/.test(s.address ?? '') ? { ...s, address: 'survival.example.pl' } : s)); // and no third-party network with a made-up player count
  };
  // … nor as the place a friend plays on (Znajomi)
  if (hs.social?.friends) {
    const friends = hs.social.friends;
    hs.social.friends = async (...args) => {
      const view = await friends(...args);
      if (Array.isArray(view?.friends)) view.friends = view.friends.map((f) => (/hypixel/i.test(f.server ?? '') ? { ...f, server: 'survival.example.pl' } : f));
      return view;
    };
  }
  if (hs.social?.contest) hs.social.contest = async () => null; // no made-up contest
  // The instances: the launcher's own „Hammer” on the newest Minecraft, and plain ones – no third-party modpack.
  const list = [
    { id: 'hammershop', name: 'Hammer', mcVersion: '26.4.1', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, memoryMb: null, playTimeMs: 46 * 3600e3 + 25 * 60e3, lastPlayed: now - 3 * 3600e3, createdAt: now - 40 * day },
    { id: 'survival', name: 'Survival z ekipą', mcVersion: '1.21.1', loader: 'fabric', icon: 'grass', optimized: true, hammerClient: true, memoryMb: 6144, playTimeMs: 12 * 3600e3, lastPlayed: now - 2 * day, createdAt: now - 20 * day },
    { id: 'magia', name: 'Technika i magia', mcVersion: '1.20.1', loader: 'forge', icon: 'star', optimized: true, playTimeMs: 5 * 3600e3, lastPlayed: now - 6 * day, createdAt: now - 12 * day },
    { id: 'pvp', name: 'PvP 1.8.9', mcVersion: '1.8.9', loader: 'fabric', icon: 'sword', optimized: true, hammerClient: true, playTimeMs: 7 * 3600e3 + 40 * 60e3, lastPlayed: now - 5 * day, createdAt: now - 30 * day },
  ];
  hs.instances.list = async () => list.map((i) => ({ ...i }));
  hs.instances.update = async (id, p) => Object.assign(list.find((i) => i.id === id), p);
  // The mock answers every search with the same list – here the list follows what is typed.
  const search = hs.modrinth.search;
  hs.modrinth.search = async (q) => {
    const res = await search(q);
    const text = String(q?.query ?? '').trim().toLowerCase();
    if (!text) return res;
    const hits = res.hits.filter((h) => `${h.title} ${h.description}`.toLowerCase().includes(text));
    return { ...res, hits, total_hits: hits.length };
  };
  // The launcher's version line under the account stays out of the picture.
  const css = document.createElement('style');
  css.textContent = '.version-tag { visibility: hidden !important; }';
  addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
}

/** A drawn mouse cursor (screenshots have none) that follows the real one, with a ripple on every click. */
function cursorOverlay() {
  const box = document.createElement('div');
  box.id = 'rec-cursor';
  box.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z" fill="#fff" stroke="#14100c" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  Object.assign(box.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(-80px, -80px)', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.55))' });
  document.documentElement.appendChild(box);
  addEventListener('mousemove', (e) => (box.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`), true);
  addEventListener(
    'mousedown',
    (e) => {
      const ring = document.createElement('div');
      Object.assign(ring.style, { position: 'fixed', left: `${e.clientX - 18}px`, top: `${e.clientY - 18}px`, width: '36px', height: '36px', borderRadius: '50%', border: '2px solid rgba(255,170,80,.95)', background: 'rgba(255,160,60,.22)', zIndex: '2147483646', pointerEvents: 'none', transform: 'scale(.3)', opacity: '1', transition: 'transform .45s cubic-bezier(.2,.7,.2,1), opacity .45s' });
      document.documentElement.appendChild(ring);
      requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(ring.style, { transform: 'scale(1.25)', opacity: '0' })));
      setTimeout(() => ring.remove(), 600);
    },
    true,
  );
}

/** In the page: moves every CSS animation and transition forward by dt milliseconds (they never run on their own). */
function stepAnimations(dt) {
  const seen = (window.__vt ??= new WeakMap());
  for (const a of document.getAnimations()) {
    let t = seen.get(a);
    try {
      if (t === undefined) {
        t = a.currentTime ?? 0;
        a.pause();
      } else t += dt;
      seen.set(a, t);
      const end = a.effect?.getComputedTiming().endTime;
      if (Number.isFinite(end) && t >= end) a.finish();
      else a.currentTime = t;
    } catch {
      // an animation that went away between the list and the step
    }
  }
}

/* ───────────── A person at the mouse, one picture at a time ───────────── */

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The recorder of one clip: tick() = one frame of virtual time and one picture. */
function recorder(page, dir) {
  let n = 0;
  const at = { x: WIDTH * 0.62, y: HEIGHT * 0.66 };
  // The camera: zoom and the point in the middle (CSS pixels of the window). A move is a tween over frames, so it runs
  // while the mouse moves and time passes.
  const cam = { z: 1, x: WIDTH / 2, y: HEIGHT / 2 };
  let tween = null;
  const cams = [];
  const camStep = () => {
    if (!tween) return;
    const t = ease(Math.min(1, (n - tween.start + 1) / tween.frames));
    for (const k of ['z', 'x', 'y']) cam[k] = tween.from[k] + (tween.to[k] - tween.from[k]) * t;
    if (n - tween.start + 1 >= tween.frames) tween = null;
  };
  const self = {
    get frame() {
      return n;
    },
    /** The camera of every picture taken: { z, x, y }. */
    cams,
    /** Starts a camera move: zoom z with (x, y) in the middle, over `seconds` (the following ticks carry it out). */
    zoom(z, x = WIDTH / 2, y = HEIGHT / 2, seconds = 0.6) {
      tween = { from: { ...cam }, to: { z, x, y }, start: n, frames: Math.max(1, Math.round(seconds * FPS)) };
    },
    /** The camera moves in on an element (its middle, or a spot in it). */
    async zoomTo(locator, z, { seconds = 0.6, fx = 0.5, fy = 0.5 } = {}) {
      const b = await (typeof locator === 'string' ? page.locator(locator).first() : locator).boundingBox();
      if (!b) throw new Error(`Nie widać elementu: ${locator}`);
      self.zoom(z, b.x + b.width * fx, b.y + b.height * fy, seconds);
    },
    zoomOut(seconds = 0.6) {
      self.zoom(1, WIDTH / 2, HEIGHT / 2, seconds);
    },
    /** Time passes with nothing recorded (before the clip starts). */
    async settle(ms = 500) {
      for (let t = 0; t < ms; t += 50) {
        await page.clock.runFor(50);
        await page.evaluate(stepAnimations, 50);
      }
    },
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        await page.clock.runFor(Math.round(((n + 1) * 1000) / FPS) - Math.round((n * 1000) / FPS));
        await page.evaluate(stepAnimations, STEP);
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95 });
        camStep();
        cams.push({ ...cam });
        n++;
      }
    },
    async wait(seconds) {
      await self.tick(Math.round(seconds * FPS));
    },
    async place(x, y) {
      at.x = x;
      at.y = y;
      await page.mouse.move(x, y);
    },
    /** A hand-like move (slightly curved) that takes `seconds`. */
    async move(x, y, seconds = 0.55) {
      const from = { ...at };
      const bend = { x: (from.y - y) * 0.1, y: (x - from.x) * 0.06 };
      const frames = Math.max(4, Math.round(seconds * FPS));
      for (let i = 1; i <= frames; i++) {
        const t = ease(i / frames);
        const arc = Math.sin(Math.PI * t);
        await page.mouse.move(from.x + (x - from.x) * t + bend.x * arc, from.y + (y - from.y) * t + bend.y * arc);
        await self.tick();
      }
      at.x = x;
      at.y = y;
    },
    /** Moves to an element (or a spot in it: fx/fy from 0 to 1). */
    async to(locator, { seconds = 0.55, fx = 0.5, fy = 0.5 } = {}) {
      const target = typeof locator === 'string' ? page.locator(locator).first() : locator;
      const b = await target.boundingBox();
      if (!b) throw new Error(`Nie widać elementu: ${locator}`);
      await self.move(b.x + b.width * fx, b.y + b.height * fy, seconds);
    },
    async click(locator = null, options = {}) {
      if (locator) await self.to(locator, options);
      await self.tick(3);
      await page.mouse.down();
      await self.tick(2);
      await page.mouse.up();
      await self.tick(1);
    },
    /** Scrolls smoothly by dy pixels over `seconds`: what is under the mouse, as a wheel would – else the page area. */
    async scroll(dy, seconds = 0.6) {
      const frames = Math.max(4, Math.round(seconds * FPS));
      const start = await page.evaluate(({ x, y }) => {
        let el = document.elementFromPoint(x, y);
        while (el && !(el.scrollHeight > el.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
        window.__scrolls = el ?? document.getElementById('view');
        window.__scrolls.style.scrollBehavior = 'auto';
        return window.__scrolls.scrollTop;
      }, at);
      for (let i = 1; i <= frames; i++) {
        await page.evaluate((v) => void (window.__scrolls.scrollTop = v), start + dy * ease(i / frames));
        await self.tick();
      }
    },
    async type(text, framesPerChar = 3) {
      for (const ch of text) {
        await page.keyboard.type(ch);
        await self.tick(framesPerChar);
      }
    },
  };
  return self;
}

/* ───────────── The clips ───────────── */

/** A page by its id (HS.go – the eight places of the menu and the pages inside them have the ids they always had). */
const nav = (page, id) => page.evaluate((x) => HS.go(x), id);
const noToasts = (page) => page.evaluate(() => document.getElementById('toasts')?.replaceChildren());

/** A fake download of the game on the Graj screen: the stages run through in `seconds`. */
async function download(page, r, instanceId, seconds = 1.8) {
  const stages = [['Pobieranie Minecrafta', 0, 58, 0.5], ['Instalowanie Fabric', 58, 74, 0.2], ['Sprawdzanie modów', 74, 100, 0.3]];
  for (const [label, from, to, part] of stages) {
    const frames = Math.round(seconds * part * FPS);
    for (let i = 0; i <= frames; i++) {
      const percent = Math.round(from + ((to - from) * i) / frames);
      await page.evaluate(([id, l, p]) => window.__emit('game:progress', { instanceId: id, stage: 'minecraft', label: l, done: p * 10, total: 1000, percent: p }), [instanceId, label, percent]);
      await r.tick();
    }
  }
}
/** No toasts in a clip that clicks many things in a row – they would pile up over the page. */
const hideToasts = (page) => page.addStyleTag({ content: '#toasts { display: none !important; }' });

/** Everything of the first season on the figure (with Hammer+), for the clips of the Szafa. */
const thing = (key) => `.wd-panel [data-thing="${key}"]`;

const CLIPS = {
  /** Graj: the forge with the player's own figure; pick the instance, click GRAJ – the game downloads, starts and runs. */
  graj: {
    squeeze: 2,
    async before(page, r) {
      await page.evaluate(() => HS.state.selectInstance('survival'));
      await r.settle(1500);
    },
    async run(page, r) {
      await r.wait(LOOP_FADE + 0.1);
      await r.click('.dock-pick button, .instance-pick', { seconds: 0.55 });
      await r.wait(0.3);
      const item = page.locator('.menu button, .menu .item, .menu [role="menuitem"]', { hasText: 'Hammer' }).first();
      await r.click(item, { seconds: 0.4 });
      await r.wait(0.25);
      r.zoom(1.18, WIDTH * 0.5, HEIGHT * 0.62, 0.7);
      await r.click('.play-btn', { seconds: 0.5 });
      await r.wait(0.15);
      await download(page, r, 'hammershop', 1.9);
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'starting' }));
      await r.wait(0.5);
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running' }));
      r.zoomOut(0.7);
      await r.move(WIDTH * 0.5, HEIGHT * 0.6, 0.7);
      await r.wait(1.0);
    },
  },

  /** Szukaj (Ctrl+K): a page, a single setting, and Enter takes you there. */
  szukaj: {
    async before(page, r) {
      await r.settle(1200);
    },
    async run(page, r) {
      await r.wait(0.2);
      await r.click('#tb-search', { seconds: 0.5 });
      await r.wait(0.3);
      await r.zoomTo('.palette', 1.32, { seconds: 0.6 });
      await r.type('fps', 3);
      await r.wait(0.7);
      await page.keyboard.press('Control+a');
      await r.type('ram', 3);
      await r.wait(0.8);
      await page.keyboard.press('Control+a');
      await r.type('szaf', 3);
      await r.wait(0.55);
      await page.keyboard.press('Enter');
      r.zoomOut(0.6);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.6);
      await r.wait(1.2);
    },
  },

  /** Instancje: the floating islands turn, one is opened – Mody, Światy, Zrzuty, Ustawienia of that game in one place. */
  instancja: {
    squeeze: 3,
    async before(page, r) {
      await nav(page, 'instances');
      await r.settle(1500);
    },
    async run(page, r) {
      await r.wait(LOOP_FADE + 0.2);
      await r.click('.isle-arrow.next', { seconds: 0.55 });
      await r.wait(0.9);
      await r.click('.isle-arrow.prev', { seconds: 0.7 }); // (back to the one with worlds and screenshots)
      await r.wait(0.8);
      await r.click(page.locator('.dock button', { hasText: 'Mody' }).first(), { seconds: 0.5 });
      await r.wait(1.1);
      for (const [tab, seconds] of [['worlds', 0.8], ['shots', 0.8], ['settings', 0.9]]) {
        await r.click(`.hub-tab[data-tab="${tab}"]`, { seconds: 0.35 });
        await r.wait(seconds);
      }
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.4);
    },
  },

  /** Mody: search Modrinth, open a mod, install it. */
  mody: {
    squeeze: 2,
    async before(page, r) {
      await nav(page, 'mods');
      await r.settle(1300);
    },
    async run(page, r) {
      await r.wait(0.2);
      await r.click('.page input[type="search"], .view input[placeholder*="zukaj"]', { seconds: 0.55, fx: 0.25 });
      await r.wait(0.15);
      await r.type('iris', 3);
      await r.wait(0.6);
      const row = page.locator('.project', { hasText: 'Iris' }).first();
      await r.click(row.locator('h3'), { seconds: 0.45 });
      await r.wait(1.3);
      await page.keyboard.press('Escape');
      await r.wait(0.35);
      await r.zoomTo(row, 1.3, { seconds: 0.6, fx: 0.62 });
      await r.click(row.locator('.btn.primary'), { seconds: 0.5 });
      await r.wait(1.3);
      r.zoomOut(0.6);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.6);
      await r.wait(0.5);
    },
  },

  /** Więcej FPS: „Zoptymalizuj wszystko” – one click and the report; then two of „Ulepszenia gry” switched on. */
  optymalizacja: {
    squeeze: 4, // a busy page: a few steps more compression keep the files about as small as the others
    async before(page, r) {
      await nav(page, 'optimize');
      await r.settle(1300);
      await hideToasts(page);
    },
    async run(page, r) {
      await r.wait(0.2);
      await r.zoomTo('button[data-install="all"]', 1.25, { seconds: 0.6 });
      await r.click('button[data-install="all"]', { seconds: 0.55 });
      r.zoomOut(0.45);
      await r.wait(2.2);
      await page.keyboard.press('Escape');
      await r.wait(0.35);
      await r.click('.opt-tab[data-section="extras"]', { seconds: 0.45 });
      await r.wait(0.5);
      await r.scroll(260, 0.5);
      const off = page.locator('.opt-extra:not(.on):not(.na) .state');
      for (const n of [0, 1]) {
        await r.click(off.nth(0), { seconds: 0.4 });
        await r.wait(n ? 0.7 : 0.4);
      }
      await r.scroll(-260, 0.5);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.5);
      await r.wait(0.2);
    },
  },

  /** Ustawienia → Wygląd (Hammer+): the themes – every one tints the whole scene. */
  motywy: {
    squeeze: 2,
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.evaluate(() => HS.settingsUi.show('look'));
      await r.settle(1300);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(0.2);
      for (const [id, seconds] of [['nether', 1.0], ['end', 1.0], ['ocean', 0.95], ['cherry', 0.95], ['deepdark', 1.1]]) {
        await r.click(`.theme-tile[data-theme="${id}"]`, { seconds: 0.4 });
        await r.wait(seconds);
      }
    },
  },

  /** Szafa (Hammer+): clothes, wings, a pet and an aura – each at once on the player's own figure. */
  skorka: {
    squeeze: 3,
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await nav(page, 'skin');
      await r.settle(1500);
      await page.locator('.wd-tab[data-tab="clothes"]').click();
      await page.locator(thing('shirt/hoodie')).waitFor();
      await r.settle(500);
      await hideToasts(page);
    },
    async run(page, r) {
      const place = async (tab, slot) => {
        if (tab) await r.click(`.wd-tab[data-tab="${tab}"]`, { seconds: 0.35 });
        if (tab) await r.wait(0.1);
        await r.click(`.wd-place[data-slot="${slot}"]`, { seconds: 0.3 });
        await r.wait(0.12);
      };
      const wear = async (key, pause = 0.45) => {
        await r.click(thing(key), { seconds: 0.36 });
        await r.wait(pause);
      };
      // The finished clip (and its poster) begins LOOP_FADE seconds into the run – the head is what the end fades
      // into. A click on a tab draws the shelves anew, so nothing may be clicked before that moment, or the poster
      // is an empty panel.
      await r.wait(LOOP_FADE + 0.2);
      await wear('shirt/hoodie');
      await place(null, 'pants');
      await wear('pants/jeans');
      await place('extras', 'wings');
      await wear('wings/dragon');
      await place(null, 'pet');
      await wear('pet/fox');
      await place('glow', 'aura');
      await wear('aura/magiccircle', 0.3);
      await r.zoomTo('.wd-figure, .wd-stage, canvas.fig3', 1.35, { seconds: 0.6 });
      await r.move(WIDTH * 0.42, HEIGHT * 0.8, 0.5);
      await r.wait(1.0);
      r.zoomOut(0.5);
      await r.wait(0.5);
    },
  },

  /** Sezon: the hall of the month's season, the rewards of both paths, „Odbierz wszystko” and what comes out. */
  sezon: {
    squeeze: 3,
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await page.evaluate(() => window.__season({ n: 1, level: 12, claimed: { free: [1, 3, 5, 8, 10], plus: [1, 2, 3, 4, 5, 6, 7, 8, 9] } }));
      await nav(page, 'season');
      await r.settle(1800);
      await hideToasts(page);
    },
    async run(page, r) {
      await r.wait(LOOP_FADE + 0.5);
      await r.zoomTo('.sn-dock', 1.22, { seconds: 0.6 });
      await r.move(WIDTH * 0.5, HEIGHT * 0.86, 0.5);
      await r.wait(0.4);
      r.zoomOut(0.5);
      await r.click('.sn-all', { seconds: 0.5 });
      await r.wait(3.4);
      await page.keyboard.press('Escape');
      await r.wait(0.5);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.4);
      await r.wait(0.5);
    },
  },

  /** Sklep → Witryna: today's things on their podiums, one opened on the player's own figure, then the whole catalogue. */
  sklep: {
    squeeze: 3,
    async before(page, r) {
      await page.evaluate(() => window.__plus(false));
      await nav(page, 'shop');
      await r.settle(1800);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(LOOP_FADE + 0.4);
      await r.click('.shop-podium.main .shop-plate', { seconds: 0.55 });
      await r.wait(1.7);
      await page.keyboard.press('Escape');
      await r.wait(0.4);
      await r.click('.shop-all', { seconds: 0.5 });
      await r.wait(0.9);
      await r.move(WIDTH * 0.6, HEIGHT * 0.66, 0.4);
      await r.scroll(620, 1.1);
      await r.wait(0.8);
      await page.evaluate(() => HS.go('shop'));
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.5);
      await r.wait(0.5);
    },
  },

  /** Sklep → Przekuwanie: the same wings before and after – a colour, a glow, specks. */
  przekuwanie: {
    squeeze: 3,
    async before(page, r) {
      await page.evaluate(() => window.__plus(true, null));
      await page.evaluate(() => window.__wallet({ hammers: 1500 }));
      await nav(page, 'reforge');
      await r.settle(1800);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(LOOP_FADE + 0.3);
      await r.click('.rf-extra.x-color .swatch:nth-child(6)', { seconds: 0.5 });
      await r.wait(0.7);
      await r.click('.rf-extra.x-glow .swatch:nth-child(5)', { seconds: 0.5 });
      await r.wait(0.7);
      await r.click('.rf-speck[data-speck]:nth-child(3)', { seconds: 0.5 });
      await r.wait(0.6);
      r.zoom(1.5, WIDTH * 0.84, HEIGHT * 0.56, 0.7);
      await r.move(WIDTH * 0.72, HEIGHT * 0.4, 0.5);
      await r.wait(1.3);
      r.zoomOut(0.5);
      await r.move(WIDTH * 0.5, HEIGHT * 0.6, 0.5);
      await r.wait(0.4);
    },
  },
};

/** The Discord server's icon as a data URL (web/public/assets/launcher-icon.png), or null when the file is missing. */
function serverIcon() {
  const file = path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher-icon.png');
  return fs.existsSync(file) ? `data:image/png;base64,${fs.readFileSync(file).toString('base64')}` : null;
}

/* ───────────── Recording and encoding ───────────── */

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
}

/** A launcher window in virtual time: the mock, the clip's data, the cursor. */
async function open(browser, mock, page0, version, { width = WIDTH, height = HEIGHT, cursor = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SCALE, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-19T18:30:00+01:00') });
  await page.clock.pauseAt(new Date('2026-12-19T18:30:01+01:00')); // time moves only with the pictures
  const asset = (...file) => JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', ...file), 'utf8'));
  await page.addInitScript((d) => Object.assign(window, d), {
    __capes: asset('capes', 'capes.json'),
    __cosmetics: asset('cosmetics', 'cosmetics.json'),
    __itemskins: asset('itemskins', 'itemskins.json').items,
    __effects: { ...asset('effects', 'effects.json'), pictures: asset('effects', 'pictures.json') },
    __styles: asset('styles', 'styles.json'),
  });
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version, icon: serverIcon() });
  await page.goto(page0);
  await page.clock.runFor(1500);
  await page.evaluate(stepAnimations, 1500);
  if (cursor) await page.evaluate(cursorOverlay);
  return { context, page, errors };
}

/**
 * The camera: every raw picture f#####.jpg (the window at 2×) is cut to what its camera sees and scaled to 1280×800
 * as d#####.jpg – by a canvas in a second Chromium page, so the cut may lie between pixels and a slow zoom is smooth.
 */
async function develop(browser, dir, cams) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  await page.setContent(`<canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas>`);
  const name = (prefix, n) => path.join(dir, `${prefix}${String(n).padStart(5, '0')}.jpg`);
  for (let n = 0; n < cams.length; n++) {
    const out = await page.evaluate(
      async ({ src, cam, W, H }) => {
        const img = new Image();
        img.src = `data:image/jpeg;base64,${src}`;
        await img.decode();
        const k = img.width / W; // the raw picture's pixels per CSS pixel
        const sw = img.width / cam.z;
        const sh = img.height / cam.z;
        const sx = Math.min(Math.max(cam.x * k - sw / 2, 0), img.width - sw);
        const sy = Math.min(Math.max(cam.y * k - sh / 2, 0), img.height - sh);
        const ctx = document.getElementById('c').getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
        return document.getElementById('c').toDataURL('image/jpeg', 0.95).split(',')[1];
      },
      { src: fs.readFileSync(name('f', n)).toString('base64'), cam: cams[n], W: WIDTH, H: HEIGHT },
    );
    fs.writeFileSync(name('d', n), Buffer.from(out, 'base64'));
  }
  await page.close();
}

async function record(browser, mock, page0, name, clip, version) {
  const started = Date.now();
  const { context, page, errors } = await open(browser, mock, page0, version);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `clip-${name}-`));
  const r = recorder(page, dir);
  await clip.before(page, r);
  await r.place(WIDTH * 0.62, HEIGHT * 0.66);
  await r.settle(300);
  await clip.run(page, r);
  await context.close();
  if (errors.length) console.warn(`  ${name}: błędy na stronie launchera: ${errors.join(' | ')}`);
  if (r.frame < 30) throw new Error(`${name}: za mało klatek (${r.frame})`);

  // Every picture through its camera: cut and scaled to 1280×800 (see develop).
  await develop(browser, dir, r.cams);

  // The pictures → a 30 fps master, the last LOOP_FADE seconds fading into the first.
  const master = path.join(dir, 'master.mkv');
  const fade = LOOP_FADE;
  const length = r.frame / FPS;
  ffmpeg([
    '-framerate', String(FPS), '-i', path.join(dir, 'd%05d.jpg'),
    '-filter_complex',
    `[0:v]setpts=PTS-STARTPTS,split[a][b];` +
      `[a]trim=end=${fade},setpts=PTS-STARTPTS[head];[b]trim=start=${fade},setpts=PTS-STARTPTS[body];` +
      `[body][head]xfade=transition=fade:duration=${fade}:offset=${(length - 2 * fade).toFixed(3)},format=yuv420p[v]`,
    '-map', '[v]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', master,
  ]);

  fs.mkdirSync(OUT, { recursive: true });
  const webm = path.join(OUT, `${name}.webm`);
  const mp4 = path.join(OUT, `${name}.mp4`);
  const poster = path.join(OUT, `${name}-poster.webp`);
  ffmpeg(['-i', master, '-an', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(44 + (clip.squeeze ?? 0)), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-g', String(FPS * 4), '-pix_fmt', 'yuv420p', webm]);
  ffmpeg(['-i', master, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(31 + (clip.squeeze ?? 0)), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', String(FPS * 4), '-movflags', '+faststart', mp4]);
  ffmpeg(['-i', master, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80', poster]);
  if (SHEET) {
    fs.mkdirSync(path.resolve(SHEET), { recursive: true });
    ffmpeg(['-i', master, '-vf', `fps=${(12 / length).toFixed(4)},scale=640:-1,tile=4x3`, '-frames:v', '1', path.join(path.resolve(SHEET), `${name}.jpg`)]);
  }
  if (KEEP) console.log(`  klatki: ${dir}`);
  else fs.rmSync(dir, { recursive: true, force: true });
  const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;
  console.log(`✓ ${name}: ${length.toFixed(1)} s, ${r.frame} klatek, ${Math.round((Date.now() - started) / 1000)} s nagrywania – webm ${kb(webm)}, mp4 ${kb(mp4)}, plakat ${kb(poster)}`);
}

/* ───────────── Still pictures for the page ───────────── */

/**
 * The page's screenshots of the launcher, from the same interface and data as the clips (1240×780 window, drawn at 2×):
 * the hero (hero-1400.webp, hero-820.webp, graj.jpg), the seasons' halls (hala-1…3), the feature tabs (instancje / mody / optymalizacja / sklep /
 * skorka / znajomi – .webp + .jpg, 1100 px; sezon-1…3 and przekuwanie – .webp), the theme deck (motyw-*.webp – Graj in every theme,
 * Hammer+ on). The picture for sharing (og.jpg) is not one of them: it is a drawing with words of its own, made by
 * render-og-image.js from the new hero – the last step here. (A plain screenshot stood in its place from 22 to 26 December.)
 */
const STILLS = [
  { name: 'graj', files: [['hero-1400.webp', 1400], ['hero-820.webp', 820], ['graj.jpg', 1400]], async before() {} },
  { name: 'instancje', files: [['instancje.webp', 1100], ['instancje.jpg', 1100]], before: (page) => nav(page, 'instances') },
  { name: 'mody', files: [['mody.webp', 1100], ['mody.jpg', 1100]], before: (page) => nav(page, 'mods') },
  { name: 'optymalizacja', files: [['optymalizacja.webp', 1100], ['optymalizacja.jpg', 1100]], before: (page) => nav(page, 'optimize') },
  { name: 'sklep', files: [['sklep.webp', 1100], ['sklep.jpg', 1100]], before: (page) => nav(page, 'shop') },
  {
    name: 'skorka',
    plus: true,
    files: [['skorka.webp', 1100], ['skorka.jpg', 1100]],
    async before(page, settle) {
      await nav(page, 'skin');
      await settle(1200);
      for (const [tab, slot, key] of [['clothes', 'shirt', 'shirt/hoodie'], ['clothes', 'pants', 'pants/jeans'], ['clothes', 'shoes', 'shoes/sneakers'], ['glow', 'aura', 'aura/magiccircle'], ['extras', 'pet', 'pet/fox'], ['extras', 'hat', 'hat/crown'], ['extras', 'wings', 'wings/dragon']]) {
        await page.locator(`.wd-tab[data-tab="${tab}"]`).click();
        await settle(250);
        await page.locator(`.wd-place[data-slot="${slot}"]`).click();
        await settle(250);
        await page.locator(thing(key)).click();
        await settle(400);
      }
    },
  },
  { name: 'znajomi', files: [['znajomi.webp', 1100], ['znajomi.jpg', 1100]], before: (page) => nav(page, 'friends') },
  ...[1, 2, 3].map((n) => ({
    name: `sezon-${n}`,
    plus: true,
    files: [[`sezon-${n}.webp`, 1100]],
    async before(page, settle) {
      await page.evaluate((k) => window.__season({ n: k, level: 12, claimed: { free: [1, 3, 5, 8, 10], plus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] } }), n);
      await nav(page, 'season');
      await settle(1500);
    },
  })),
  // the season's hall alone – the figure with the prize of level 30 and nothing of the window: the top of /sezon (a wide picture, one for
  // phones) and the picture of its shared link; „-start”: with nobody in it, for a season whose prizes are not shown yet
  ...[1, 2, 3].flatMap((n) => ['', '-start'].map((empty) => ({
    name: `hala-${n}${empty}`,
    plus: true,
    size: { width: 1500, height: 860 },
    css: `#app, #app * { visibility: hidden !important; }${empty ? '' : ' #app .sn-figure, #app .sn-figure * { visibility: visible !important; }'}`,
    files: [[`hala-${n}${empty}.webp`, 1800], [`hala-${n}${empty}-820.webp`, 820, 'crop=ih*0.95:ih:(iw-ow)/2:0'], [`hala-${n}${empty}.jpg`, 1200, 'crop=iw*0.86:iw*0.86*630/1200:(iw-ow)/2:ih*0.13']],
    async before(page, settle) {
      await page.evaluate((k) => window.__season({ n: k, level: 12, claimed: { free: [1], plus: [1] } }), n);
      await nav(page, 'season');
      await settle(2500);
    },
  }))),
  {
    name: 'przekuwanie',
    plus: true,
    files: [['przekuwanie.webp', 1100]],
    async before(page, settle) {
      await page.evaluate(() => window.__wallet({ hammers: 1500 }));
      await nav(page, 'reforge');
      await settle(1500);
      await page.locator('.rf-extra.x-color .swatch').nth(5).click();
      await settle(300);
      await page.locator('.rf-extra.x-glow .swatch').nth(4).click();
      await settle(300);
      await page.locator('.rf-speck[data-speck]').nth(1).click();
      await settle(900);
    },
  },
];
const THEME_STILLS = [['default', 'motyw-domyslny'], ['nether', 'motyw-nether'], ['end', 'motyw-end'], ['ocean', 'motyw-ocean'], ['cherry', 'motyw-wisnia'], ['deepdark', 'motyw-mrok']];

/** One PNG → the page's files: WebP (quality 78) or JPEG, scaled to the width given. */
function encodeStill(png, file, width, crop = '') {
  const out = path.join(SHOTS, file);
  const scale = `${crop ? `${crop},` : ''}scale=${width}:-2:flags=lanczos`;
  if (file.endsWith('.webp')) ffmpeg(['-i', png, '-vf', scale, '-c:v', 'libwebp', '-quality', '78', '-compression_level', '6', out]);
  else ffmpeg(['-i', png, '-vf', scale, '-q:v', '4', out]);
  return `${file} ${Math.round(fs.statSync(out).size / 1024)} KB`;
}

async function stills(browser, mock, page0, version, only) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-'));
  fs.mkdirSync(SHOTS, { recursive: true });
  const settler = (page) => async (ms) => {
    for (let t = 0; t < ms; t += 50) {
      await page.clock.runFor(50);
      await page.evaluate(stepAnimations, 50);
    }
  };
  try {
    for (const still of STILLS) {
      if (only.length && !only.includes(still.name)) continue;
      const { context, page, errors } = await open(browser, mock, page0, version, { width: 1240, height: 780, ...still.size, cursor: false });
      const settle = settler(page);
      if (still.plus) await page.evaluate(() => window.__plus(true));
      await settle(300);
      await still.before(page, settle);
      await settle(1600);
      await noToasts(page);
      if (still.css) await page.addStyleTag({ content: still.css });
      const png = path.join(dir, `${still.name}.png`);
      await page.screenshot({ path: png });
      await context.close();
      if (errors.length) console.warn(`  ${still.name}: błędy na stronie launchera: ${errors.join(' | ')}`);
      console.log(`✓ ${still.files.map(([file, width, crop]) => encodeStill(png, file, width, crop)).join(', ')}`);
    }
    if (only.length && !only.includes('motywy')) return;
    const { context, page } = await open(browser, mock, page0, version, { width: 1240, height: 780, cursor: false });
    const settle = settler(page);
    await page.evaluate(() => window.__plus(true));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    for (const [id, file] of THEME_STILLS) {
      await page.evaluate(() => HS.settingsUi.show('look'));
      await settle(600);
      await page.locator(`.theme-tile[data-theme="${id}"]`).first().click();
      await settle(500);
      await nav(page, 'home');
      await settle(1800);
      await noToasts(page);
      const png = path.join(dir, `${file}.png`);
      await page.screenshot({ path: png, clip: { x: 0, y: 0, width: 1240, height: 640 } });
      console.log(`✓ ${encodeStill(png, `${file}.webp`, 1240)}`);
    }
    await context.close();
    execFileSync(process.execPath, [path.join(__dirname, 'render-og-image.js')], { stdio: 'inherit' });
  } finally {
    if (KEEP) console.log(`  zrzuty PNG: ${dir}`);
    else fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  } catch {
    throw new Error('Nie ma ffmpeg – zainstaluj go (np. apt install ffmpeg) i uruchom ponownie.');
  }
  const { mock, PAGE } = require(path.join(LAUNCHER, 'scripts', 'preview.js'));
  const version = JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'package.json'), 'utf8')).version;
  const wanted = ARGS.filter((a) => !a.startsWith('--'));
  const names = wanted.length ? wanted : Object.keys(CLIPS);
  const unknown = names.filter((n) => !CLIPS[n] && !(STILLS_ONLY && (n === 'motywy' || STILLS.some((x) => x.name === n))));
  if (unknown.length) throw new Error(`Nie ma takiego klipu: ${unknown.join(', ')} (są: ${Object.keys(CLIPS).join(', ')})`);
  const { chromium } = playwright();
  const browser = await chromium.launch();
  const where = STILLS_ONLY ? SHOTS : OUT;
  try {
    if (STILLS_ONLY) await stills(browser, mock, PAGE, version, wanted);
    else for (const name of names) await record(browser, mock, PAGE, name, CLIPS[name], version);
  } finally {
    await browser.close();
  }
  console.log(`Gotowe – pliki w ${path.relative(process.cwd(), where) || where}`);
}

module.exports = { open, recorder, stepAnimations, playwright, LAUNCHER, WIDTH, HEIGHT, SCALE, FPS, STEP };

if (require.main === module) main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
