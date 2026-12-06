'use strict';
/**
 * Records the real launcher interface (a copy of the repo's hammer-launcher, run in Chromium with its own fake
 * backend from scripts/preview.js) frame by frame for the film: 60 frames per second of *virtual* time, so every
 * frame is sharp and complete however slow the machine is.
 *
 *   node rec-launcher.js [clip …]      clips: graj opt mody skorka motywy   (none = all)
 *   node rec-launcher.js --stills      one picture of every page used (work/probe/launcher-*.png)
 *
 * Each clip becomes takes/launcher/<clip>/f00000.png … (2560×1600: a 1280×800 window drawn at 2×).
 * Virtual time: Playwright's clock drives timers and requestAnimationFrame, and every CSS animation / transition
 * is paused and moved forward by hand (Web Animations API) – one step of 1/60 s per picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src', 'hammer-launcher');
const { mock, PAGE } = require(path.join(LAUNCHER, 'scripts', 'preview.js'));
const VERSION = JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'package.json'), 'utf8')).version;
const W = 1280;
const H = 800;
const SCALE = 2;
const ARGS = process.argv.slice(2);

/** After the launcher's mock, before its scripts: nothing that contradicts „start 6 grudnia”, no invented numbers. */
function patch({ version }) {
  const day = 864e5;
  const now = Date.now();
  const date = (ms) => new Date(ms).toLocaleDateString('pl-PL');
  window.__feed({
    news: [
      { id: 'w2', title: 'Hammer Client: znaczek Hammer w Tab', body: 'Na serwerach widać, kto gra na Hammer Client – młotek przed nickiem. Do tego nowe moduły HUD.', tag: 'Aktualizacja', date: date(now - day), at: now - day - 3600e3, url: null, image: null, pinned: false },
      { id: 'w1', title: 'Optymalizacja jednym kliknięciem', body: 'Zakładka Optymalizacja dobierze RAM, flagi Javy i mody wydajnościowe pod Twój komputer.', tag: 'Porada', date: date(now - 2 * day), at: now - 2 * day, url: null, image: null, pinned: false },
    ],
  });
  window.__self({ current: version });
  const hs = window.hs;
  const discord = hs.community.discord;
  hs.community.discord = async () => ({ ...(await discord()), name: 'Hammer Launcher', members: null, online: null, live: false });
  const bench = hs.benchmark.info;
  hs.benchmark.info = async (id) => ({ ...(await bench(id)), history: [] }); // no sample FPS results – they would read as measured
  const info = hs.app.info;
  hs.app.info = async () => ({ ...(await info()), version });
}

/** A drawn mouse cursor (screenshots have none) with a ripple on every click. */
function cursorOverlay() {
  const box = document.createElement('div');
  box.id = 'rec-cursor';
  box.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z" fill="#fff" stroke="#14100c" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  Object.assign(box.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(-80px, -80px)', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.55))' });
  document.documentElement.appendChild(box);
  addEventListener('mousemove', (e) => (box.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 3}px)`), true);
  addEventListener(
    'mousedown',
    (e) => {
      const ring = document.createElement('div');
      Object.assign(ring.style, { position: 'fixed', left: `${e.clientX - 22}px`, top: `${e.clientY - 22}px`, width: '44px', height: '44px', borderRadius: '50%', border: '3px solid rgba(255,190,90,.98)', background: 'rgba(255,160,60,.3)', zIndex: '2147483646', pointerEvents: 'none', transform: 'scale(.3)', opacity: '1', transition: 'transform .4s cubic-bezier(.2,.8,.2,1), opacity .4s ease-out' });
      document.documentElement.appendChild(ring);
      requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(ring.style, { transform: 'scale(1.5)', opacity: '0' })));
      setTimeout(() => ring.remove(), 500);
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
        t = 0;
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

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;

async function open(browser, { plus = false, height = H, scale = SCALE } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height }, deviceScaleFactor: scale, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-02T18:30:00+01:00') });
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version: VERSION });
  await page.goto(PAGE);
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay);
  if (plus) {
    await page.evaluate(() => window.__plus(true));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.clock.runFor(600);
  }
  return { context, page, errors };
}

/** The recorder of one clip: tick() = one frame of virtual time and one picture. */
function recorder(page, dir, { height = H, scale = SCALE } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^f\d+\.png$/.test(f)) fs.unlinkSync(path.join(dir, f));
  let n = 0;
  const at = { x: W * 0.7, y: H * 0.72 };
  const marks = {};
  const self = {
    get frame() {
      return n;
    },
    mark: (name) => (marks[name] = n),
    marks,
    /** Lets the page settle without recording (virtual milliseconds). */
    async settle(ms = 500) {
      for (let t = 0; t < ms; t += 50) {
        await page.clock.runFor(50);
        await page.evaluate(stepAnimations, 50);
      }
    },
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        await page.clock.runFor(n % 3 === 2 ? 16 : 17);
        await page.evaluate(stepAnimations, 1000 / 60);
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.png`) });
        n++;
      }
    },
    async place(x, y) {
      at.x = x;
      at.y = y;
      await page.mouse.move(x, y);
    },
    /** A hand-like move (slightly curved) that takes `frames` frames. */
    async move(x, y, frames = 14, ease = easeInOut) {
      const from = { ...at };
      const bend = { x: (from.y - y) * 0.1, y: (x - from.x) * 0.06 };
      for (let i = 1; i <= frames; i++) {
        const t = ease(i / frames);
        const arc = Math.sin(Math.PI * t);
        await page.mouse.move(from.x + (x - from.x) * t + bend.x * arc, from.y + (y - from.y) * t + bend.y * arc);
        await self.tick();
      }
      at.x = x;
      at.y = y;
    },
    async to(locator, frames = 14, { fx = 0.5, fy = 0.5 } = {}) {
      const target = typeof locator === 'string' ? page.locator(locator).first() : locator;
      const b = await target.boundingBox();
      await self.move(b.x + b.width * fx, b.y + b.height * fy, frames);
    },
    async click(hold = 3) {
      self.mark(`click${Object.keys(marks).filter((k) => k.startsWith('click')).length}`);
      await page.mouse.down();
      await self.tick(hold);
      await page.mouse.up();
    },
    finish() {
      fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify({ frames: n, width: W * scale, height: height * scale, marks }, null, 1));
    },
  };
  return self;
}

const nav = (page, title) => page.locator('.nav-item', { hasText: title }).first().click();
const noToasts = (page) => page.evaluate(() => document.getElementById('toasts')?.replaceChildren());
const viewTo = (page, selector, text, offset = 16) =>
  page.locator(selector, { hasText: text }).first().evaluate((el, off) => {
    const view = document.getElementById('view');
    view.style.scrollBehavior = 'auto';
    view.scrollTop = (el.closest('.card') ?? el).offsetTop - off;
    view.style.scrollBehavior = '';
  }, offset);

const CLIPS = {
  /** Graj: one click on GRAJ – the game downloads, starts, runs. */
  graj: {
    async run(page, r) {
      await r.place(900, 560);
      await r.settle(600);
      await r.tick(8);
      await r.to('.play-btn', 16);
      await r.tick(2);
      await r.click(3);
      await r.tick(2);
      const stages = [['Pobieranie Minecrafta', 0, 58, 22], ['Instalowanie Fabric', 58, 74, 8], ['Sprawdzanie modów', 74, 100, 12]];
      for (const [label, from, to, frames] of stages) {
        for (let i = 0; i <= frames; i++) {
          const percent = Math.round(from + ((to - from) * i) / frames);
          await page.evaluate(([l, p]) => window.__emit('game:progress', { instanceId: 'hammershop', stage: 'minecraft', label: l, done: p * 10, total: 1000, percent: p }), [label, percent]);
          await r.tick();
        }
      }
      r.mark('starting');
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'starting' }));
      await r.tick(14);
      r.mark('running');
      await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running' }));
      await r.tick(26);
    },
  },

  /** Optymalizacja: „Zoptymalizuj wszystko” – one click and what was done. The row with the names of the
   *  processor and the graphics card is scrolled out of the picture (no hardware names in the film). */
  opt: {
    async before(page) {
      await nav(page, 'Optymalizacja');
    },
    async run(page, r) {
      await r.settle(900);
      await page.locator('button', { hasText: 'Zoptymalizuj wszystko' }).first().evaluate((el) => {
        const view = document.getElementById('view');
        view.style.scrollBehavior = 'auto';
        view.scrollTop = el.closest('.card').offsetTop - 22;
      });
      // the list of performance mods quotes "2–3× więcej FPS" for one of them: no FPS numbers in the film – blurred
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('#view *')) if (!el.children.length && /\d\s*[–-]\s*\d\s*×|\d×/.test(el.textContent)) el.style.filter = 'blur(7px)';
      });
      await r.place(940, 600);
      await r.settle(400);
      await r.tick(8);
      await r.to(page.locator('button', { hasText: 'Zoptymalizuj wszystko' }).first(), 16);
      await r.tick(2);
      await r.click(3);
      await r.tick(100);
    },
  },

  /** Mody: the Modrinth list flies by, one click installs a mod. */
  mody: {
    async before(page) {
      await nav(page, 'Mody');
    },
    async run(page, r) {
      await r.place(880, 300);
      await r.settle(900);
      await r.tick(6);
      for (let i = 0; i < 26; i++) {
        await page.mouse.wheel(0, 9 + 26 * Math.sin((Math.PI * i) / 25));
        await r.tick();
      }
      await r.tick(4);
      const row = page.locator('.project', { hasText: 'Create' }).first();
      await r.to(row.locator('.btn.primary'), 14);
      await r.tick(2);
      await r.click(3);
      await r.tick(50);
    },
  },

  /** Skórka (Hammer+): a moving cape, wings and a halo on the character – one click every 21 frames (one beat). */
  skorka: {
    plus: true,
    height: 1100,
    scale: 3,
    async before(page) {
      await nav(page, 'Skórka');
    },
    async run(page, r) {
      await r.settle(900);
      await viewTo(page, 'h2', 'Peleryny', -118);
      await noToasts(page);
      await r.place(1010, 500);
      await r.settle(500);
      await r.tick(4);
      for (const sel of ['.hcape[data-cape="flame"]', '.hcos[data-cosmetic="angel"]', '.hcos[data-cosmetic="halo"]', '.hcape[data-cape="sparks"]']) {
        await r.to(sel, 12);
        await r.click(3);
        await r.tick(6);
      }
      await r.tick(40);
    },
  },

  /** Motywy (Hammer+): the whole window changes its colours and moving background – a new theme every 21 frames. */
  motywy: {
    plus: true,
    async run(page, r) {
      await r.place(-200, -200);
      await r.settle(600);
      await r.tick(21);
      for (const id of ['nether', 'ocean', 'cherry', 'end', 'deepdark']) {
        r.mark(id);
        await page.evaluate((theme) => HS.state.setSettings({ theme }), id);
        await r.tick(30);
      }
    },
  },
};

async function stills(browser) {
  const out = path.join(FILM, 'work', 'probe');
  fs.mkdirSync(out, { recursive: true });
  const { context, page, errors } = await open(browser, { plus: true });
  const r = recorder(page, path.join(FILM, 'work', 'probe', 'still-frames'));
  for (const title of ['Graj', 'Mody', 'Optymalizacja', 'Skórka']) {
    await nav(page, title);
    await r.settle(1200);
    await noToasts(page);
    await page.screenshot({ path: path.join(out, `launcher-${title.toLowerCase().replace('ó', 'o')}.png`) });
    console.log(`✓ ${title}`);
  }
  if (errors.length) console.log('page errors:', errors.join(' | '));
  await context.close();
}

async function main() {
  const browser = await chromium.launch();
  try {
    if (ARGS.includes('--stills')) return await stills(browser);
    const names = ARGS.filter((a) => !a.startsWith('--'));
    for (const name of names.length ? names : Object.keys(CLIPS)) {
      const clip = CLIPS[name];
      const started = Date.now();
      const { context, page, errors } = await open(browser, { plus: Boolean(clip.plus), height: clip.height, scale: clip.scale });
      if (clip.before) await clip.before(page);
      const r = recorder(page, path.join(FILM, 'takes', 'launcher', name), { height: clip.height, scale: clip.scale });
      await clip.run(page, r);
      r.finish();
      await context.close();
      console.log(`✓ ${name}: ${r.frame} klatek, ${Math.round((Date.now() - started) / 1000)} s${errors.length ? ` – błędy strony: ${errors.join(' | ')}` : ''}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
