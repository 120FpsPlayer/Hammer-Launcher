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
 *   node tools/record-launcher-clips.js --stills             the still pictures of the page instead (see STILLS below)
 *   node tools/record-launcher-clips.js --sheet=/tmp/sheets  also a contact sheet of every clip (to look at)
 *
 * Each clip becomes <out>/<name>.webm (VP9), <name>.mp4 (H.264) and <name>-poster.webp (the first frame), 1280×800,
 * 30 fps, looping seamlessly (the last moments fade into the first frame). After a change in the launcher (a new logo,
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
const WIDTH = 1280;
const HEIGHT = 800;
const SCALE = 2; // drawn at 2×, scaled down to 1280×800
const FPS = 30;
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
      { id: 'w3', title: 'Sklep i młotki w launcherze', body: 'Peleryny, skrzydła, zwierzaki i emotki – kupujesz za młotki, po jednej rzeczy i na zawsze. Z Hammer+ dostajesz zestaw za darmo, a resztę taniej.', tag: 'Nowość', date: date(now - day), at: now - day, url: null, image: null, pinned: true },
      { id: 'w2', title: 'Hammer Client od 1.8.9 po najnowszego Minecrafta', body: 'Menu Hammer, HUD i moduły na starych i nowych wersjach – launcher sam dobiera Javę i loader.', tag: 'Aktualizacja', date: date(now - day), at: now - day - 3600e3, url: null, image: null, pinned: false },
      { id: 'w1', title: 'Tryb foto i podsumowanie sesji', body: 'F6 – kamera krąży wokół Twojej postaci. J – czas gry, dystans i bloki z całej sesji na jednej karcie.', tag: 'Porada', date: date(now - 2 * day), at: now - 2 * day, url: null, image: null, pinned: false },
    ],
  });
  window.__self({ current: version });
  window.__noOffers = true; // the Sklep's banner shows Hammer+ and młotki, never an offer made up for the clip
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
  const self = {
    get frame() {
      return n;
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
        await page.clock.runFor(n % 3 === 2 ? 34 : 33);
        await page.evaluate(stepAnimations, STEP);
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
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
    /** Scrolls the launcher's page area smoothly by dy pixels over `seconds`. */
    async scroll(dy, seconds = 0.6) {
      const frames = Math.max(4, Math.round(seconds * FPS));
      const start = await page.evaluate(() => document.getElementById('view').scrollTop);
      for (let i = 1; i <= frames; i++) {
        const y = start + dy * ease(i / frames);
        await page.evaluate((v) => {
          const view = document.getElementById('view');
          view.style.scrollBehavior = 'auto';
          view.scrollTop = v;
        }, y);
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

/** Puts the launcher's scroll area at a heading at once (no smooth scrolling on the way). */
const viewTo = (page, selector, text, offset = 16) =>
  page.locator(selector, { hasText: text }).first().evaluate((el, off) => {
    const view = document.getElementById('view');
    view.style.scrollBehavior = 'auto';
    view.scrollTop = (el.closest('.card') ?? el).offsetTop - off;
    view.style.scrollBehavior = '';
  }, offset);
const nav = (page, title) => page.locator('.nav-item', { hasText: title }).first().click();
const noToasts = (page) => page.evaluate(() => document.getElementById('toasts')?.replaceChildren());

const CLIPS = {
  /** Graj: pick the instance, click GRAJ – the game downloads, starts and runs. */
  graj: {
    async before(page, r) {
      await page.evaluate(() => HS.state.selectInstance('survival'));
      await r.settle(800);
    },
    async run(page, r) {
      await r.wait(0.5);
      await r.click('.instance-pick', { seconds: 0.8 });
      await r.wait(0.45);
      const item = page.locator('.menu button, .menu .item, .menu [role="menuitem"]', { hasText: 'Hammer' }).first();
      await r.to(item, { seconds: 0.5 });
      await r.wait(0.2);
      await r.click();
      await r.wait(0.4);
      await r.click('.play-btn', { seconds: 0.65 });
      await r.wait(0.2);
      const stages = [
        ['Pobieranie Minecrafta', 0, 58, 1.2],
        ['Instalowanie Fabric', 58, 74, 0.5],
        ['Sprawdzanie modów', 74, 100, 0.7],
      ];
      for (const [label, from, to, seconds] of stages) {
        const frames = Math.round(seconds * FPS);
        for (let i = 0; i <= frames; i++) {
          const percent = Math.round(from + ((to - from) * i) / frames);
          await page.evaluate(([l, p]) => window.__emit('game:progress', { instanceId: 'hammershop', stage: 'minecraft', label: l, done: p * 10, total: 1000, percent: p }), [label, percent]);
          await r.tick();
        }
      }
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'starting' }));
      await r.wait(0.7);
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running' }));
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.8);
      await r.wait(1.1);
    },
  },

  /** Mody: search Modrinth, open a mod, install it. */
  mody: {
    async before(page, r) {
      await nav(page, 'Mody');
      await r.settle(900);
    },
    async run(page, r) {
      await r.wait(0.5);
      await r.click('.page input[type="search"], .view input[placeholder*="zukaj"]', { seconds: 0.8, fx: 0.25 });
      await r.wait(0.2);
      await r.type('iris');
      await r.wait(0.9);
      const row = page.locator('.project', { hasText: 'Iris' }).first();
      await r.click(row.locator('h3'), { seconds: 0.6 });
      await r.wait(1.6);
      await page.keyboard.press('Escape');
      await r.wait(0.45);
      await r.click(row.locator('.btn.primary'), { seconds: 0.6 });
      await r.wait(1.4);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.8);
      await r.wait(0.7);
    },
  },

  /** Optymalizacja: „Zoptymalizuj wszystko” – one click, and what was done; then the laptop mode. */
  optymalizacja: {
    async before(page, r) {
      await nav(page, 'Optymalizacja');
      await r.settle(900);
    },
    async run(page, r) {
      await r.wait(0.5);
      await r.click(page.locator('button', { hasText: 'Zoptymalizuj wszystko' }).first(), { seconds: 0.9 });
      await r.wait(2.6);
      await page.keyboard.press('Escape');
      await r.wait(0.4);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.6);
      await r.wait(0.4);
    },
  },

  /** Ustawienia → Wygląd (Hammer+): the themes with their moving backgrounds. */
  motywy: {
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await nav(page, 'Ustawienia');
      await r.settle(700);
      await viewTo(page, 'h2', 'Wygląd', 70);
      await r.settle(600);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(0.5);
      for (const [id, seconds] of [['nether', 1.35], ['end', 1.3], ['ocean', 1.2], ['cherry', 1.2], ['deepdark', 1.4]]) {
        await r.click(`.theme-tile[data-theme="${id}"]`, { seconds: 0.45 });
        await r.wait(seconds);
      }
    },
  },

  /** Skórka (Hammer+): the wardrobe – a cape, then wings, a halo, a hat and a pet, each at once on the figure. */
  skorka: {
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await nav(page, 'Skórka');
      await r.settle(900);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(0.5);
      await r.click('.wr-tab[data-tab="capes"]', { seconds: 0.7 });
      await r.wait(0.5);
      await r.click('.hcape[data-cape="royal"]', { seconds: 0.6 });
      await r.wait(0.8);
      await r.click('.wr-tab[data-tab="extras"]', { seconds: 0.6 });
      await r.wait(0.4);
      await r.click('.hcos[data-cosmetic="angel"]', { seconds: 0.55 });
      await r.wait(0.7);
      for (const [slot, id] of [['halo', 'halo'], ['hat', 'crown'], ['pet', 'fox']]) {
        await r.click(`.hcos-slot[data-slot="${slot}"]`, { seconds: 0.5 });
        await r.wait(0.25);
        await r.click(`.hcos[data-cosmetic="${id}"]`, { seconds: 0.5 });
        await r.wait(0.7);
      }
      await r.move(WIDTH * 0.3, HEIGHT * 0.82, 0.7);
      await r.wait(0.8);
    },
  },

  /** Sklep: Okazja dnia, the shelves, one thing opened – its price and „Kup”. */
  sklep: {
    async before(page, r) {
      await page.evaluate(() => window.__plus(true));
      await nav(page, 'Sklep');
      await r.settle(1200);
      await noToasts(page);
    },
    async run(page, r) {
      await r.wait(0.8);
      await r.scroll(470, 1.0);
      await r.wait(0.4);
      const tile = page.locator('.shop-item[data-key="cape/flame"]').first();
      await r.click(tile, { seconds: 0.8 });
      await r.wait(2.2);
      await page.keyboard.press('Escape');
      await r.wait(0.4);
      await r.scroll(-470, 0.9);
      await r.move(WIDTH * 0.62, HEIGHT * 0.66, 0.6);
      await r.wait(0.5);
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
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version, icon: serverIcon() });
  await page.goto(page0);
  await page.clock.runFor(1500);
  await page.evaluate(stepAnimations, 1500);
  if (cursor) await page.evaluate(cursorOverlay);
  return { context, page, errors };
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

  // The pictures → a 30 fps master, the last LOOP_FADE seconds fading into the first.
  const master = path.join(dir, 'master.mkv');
  const fade = LOOP_FADE;
  const length = r.frame / FPS;
  ffmpeg([
    '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.jpg'),
    '-filter_complex',
    `[0:v]scale=${WIDTH}:${HEIGHT}:flags=lanczos,setpts=PTS-STARTPTS,split[a][b];` +
      `[a]trim=end=${fade},setpts=PTS-STARTPTS[head];[b]trim=start=${fade},setpts=PTS-STARTPTS[body];` +
      `[body][head]xfade=transition=fade:duration=${fade}:offset=${(length - 2 * fade).toFixed(3)},format=yuv420p[v]`,
    '-map', '[v]', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', master,
  ]);

  fs.mkdirSync(OUT, { recursive: true });
  const webm = path.join(OUT, `${name}.webm`);
  const mp4 = path.join(OUT, `${name}.mp4`);
  const poster = path.join(OUT, `${name}-poster.webp`);
  ffmpeg(['-i', master, '-an', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '38', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-g', String(FPS * 4), '-pix_fmt', 'yuv420p', webm]);
  ffmpeg(['-i', master, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', String(FPS * 4), '-movflags', '+faststart', mp4]);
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
 * the hero (hero-1400.webp, hero-820.webp, graj.jpg), the feature tabs (instancje / mody / optymalizacja / sklep /
 * skorka / znajomi – .webp + .jpg, 1100 px), the theme deck (motyw-*.webp – the top 372 px of Graj in every theme,
 * Hammer+ on) and the picture for sharing (og.jpg, 1200×630: the Graj screen).
 */
const STILLS = [
  { name: 'graj', files: [['hero-1400.webp', 1400], ['hero-820.webp', 820], ['graj.jpg', 1400]], async before() {} },
  { name: 'instancje', files: [['instancje.webp', 1100], ['instancje.jpg', 1100]], before: (page) => nav(page, 'Instancje') },
  { name: 'mody', files: [['mody.webp', 1100], ['mody.jpg', 1100]], before: (page) => nav(page, 'Mody') },
  { name: 'optymalizacja', files: [['optymalizacja.webp', 1100], ['optymalizacja.jpg', 1100]], before: (page) => nav(page, 'Optymalizacja') },
  { name: 'sklep', plus: true, files: [['sklep.webp', 1100], ['sklep.jpg', 1100]], before: (page) => nav(page, 'Sklep') },
  {
    name: 'skorka',
    plus: true,
    files: [['skorka.webp', 1100], ['skorka.jpg', 1100]],
    async before(page, settle) {
      await nav(page, 'Skórka');
      await settle(900);
      await page.locator('.wr-tab[data-tab="extras"]').click();
      await settle(500);
      for (const [slot, id] of [['wings', 'angel'], ['halo', 'halo'], ['pet', 'fox']]) {
        await page.locator(`.hcos-slot[data-slot="${slot}"]`).click();
        await settle(300);
        await page.locator(`.hcos[data-cosmetic="${id}"]`).click();
        await settle(400);
      }
      await page.locator('.hcos-slot[data-slot="wings"]').click();
    },
  },
  { name: 'znajomi', files: [['znajomi.webp', 1100], ['znajomi.jpg', 1100]], before: (page) => nav(page, 'Znajomi') },
];
const THEME_STILLS = [['default', 'motyw-domyslny'], ['nether', 'motyw-nether'], ['end', 'motyw-end'], ['ocean', 'motyw-ocean'], ['cherry', 'motyw-wisnia'], ['deepdark', 'motyw-mrok']];

/** One PNG → the page's files: WebP (quality 78) or JPEG, scaled to the width given (or cut to w×h). */
function encodeStill(png, file, width, height = null) {
  const out = path.join(SHOTS, file);
  const scale = height ? `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height}:0:0` : `scale=${width}:-2:flags=lanczos`;
  if (file.endsWith('.webp')) ffmpeg(['-i', png, '-vf', scale, '-c:v', 'libwebp', '-quality', '78', '-compression_level', '6', out]);
  else ffmpeg(['-i', png, '-vf', scale, '-q:v', '4', out]);
  return `${file} ${Math.round(fs.statSync(out).size / 1024)} KB`;
}

async function stills(browser, mock, page0, version) {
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
      const { context, page, errors } = await open(browser, mock, page0, version, { width: 1240, height: 780, cursor: false });
      const settle = settler(page);
      if (still.plus) await page.evaluate(() => window.__plus(true));
      await settle(300);
      await still.before(page, settle);
      await settle(1600);
      await noToasts(page);
      const png = path.join(dir, `${still.name}.png`);
      await page.screenshot({ path: png });
      if (still.name === 'graj') console.log(`✓ ${encodeStill(png, 'og.jpg', 1200, 630)}`);
      await context.close();
      if (errors.length) console.warn(`  ${still.name}: błędy na stronie launchera: ${errors.join(' | ')}`);
      console.log(`✓ ${still.files.map(([file, width]) => encodeStill(png, file, width)).join(', ')}`);
    }
    const { context, page } = await open(browser, mock, page0, version, { width: 1240, height: 780, cursor: false });
    const settle = settler(page);
    await page.evaluate(() => window.__plus(true));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    for (const [id, file] of THEME_STILLS) {
      await nav(page, 'Ustawienia');
      await settle(600);
      await viewTo(page, 'h2', 'Wygląd', 70);
      await page.locator(`.theme-tile[data-theme="${id}"]`).first().click();
      await settle(500);
      await nav(page, 'Graj');
      await settle(1800);
      await noToasts(page);
      const png = path.join(dir, `${file}.png`);
      await page.screenshot({ path: png, clip: { x: 0, y: 0, width: 1240, height: 372 } });
      console.log(`✓ ${encodeStill(png, `${file}.webp`, 1240)}`);
    }
    await context.close();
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
  const unknown = names.filter((n) => !CLIPS[n]);
  if (unknown.length) throw new Error(`Nie ma takiego klipu: ${unknown.join(', ')} (są: ${Object.keys(CLIPS).join(', ')})`);
  const { chromium } = playwright();
  const browser = await chromium.launch();
  const where = STILLS_ONLY ? SHOTS : OUT;
  try {
    if (STILLS_ONLY) await stills(browser, mock, PAGE, version);
    else for (const name of names) await record(browser, mock, PAGE, name, CLIPS[name], version);
  } finally {
    await browser.close();
  }
  console.log(`Gotowe – pliki w ${path.relative(process.cwd(), where) || where}`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
