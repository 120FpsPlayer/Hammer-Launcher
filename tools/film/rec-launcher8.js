'use strict';
/**
 * TikTok #8: the recorder of #6 (rec-launcher6.js), pointed at a fresh copy of the CURRENT launcher
 * (work/src8/hammer-launcher – the Hammer+ page with the „Zaproś znajomego” card, the skin page with the pet picker)
 * with the clips #8 needs. The version line at the bottom of the sidebar is hidden (no version numbers in the film).
 *
 *   node rec-launcher8.js [clip …]     clips: plus8 skorka8 motywy8   (none = all)
 *   node rec-launcher8.js --stills     pictures of the pages used (work/probe/l8-*.png)
 *
 * Each clip becomes takes/launcher/<clip>/f00000.png … (2560×1600: a 1280×800 window drawn at 2×).
 * Virtual time: Playwright's clock drives timers and requestAnimationFrame, and every CSS animation / transition
 * is paused and moved forward by hand (Web Animations API) – one step of 1/60 s per picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src8', 'hammer-launcher');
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
  // no version numbers in the film: the line under the account is hidden; the sign-in takes a moment (like the real one)
  const css = document.createElement('style');
  css.textContent = '.version-tag { visibility: hidden !important; }';
  addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
  if (hs.referral) hs.referral.status = async () => ({ confirm: false }); // the card as most people see it (no „Potwierdź”)
  // „Mój link polecający” opens the website in the browser: nothing to show in the launcher itself
  hs.app.openExternal = async () => true;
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

async function open(browser, { plus = false, height = H, scale = SCALE, noAccount = false } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height }, deviceScaleFactor: scale, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-08T18:30:00+01:00') }); // #8 is posted on 8 December
  await page.clock.pauseAt(new Date('2026-12-08T18:30:01+01:00')); // time moves only with the pictures
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version: VERSION });
  if (noAccount) await page.addInitScript(() => (window.__noAccount = true));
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
  /** Hammer+ page (Hammer+ off – no account chip): the „Zaproś znajomego” card, the pointer clicks „Mój link polecający”. */
  plus8: {
    async before(page) {
      await page.locator('.plus-pill, .tb-plus, button', { hasText: 'Hammer+' }).first().click();
    },
    async run(page, r) {
      await r.settle(900);
      await noToasts(page);
      await r.place(760, 300);
      await r.settle(300);
      await r.tick(10);
      await r.to(page.locator('.refer-card .btn').first(), 22);
      await r.tick(4);
      await r.click(4);
      await r.tick(50);
    },
  },
  /** Skórka (Hammer+): a moving cape, wings, a halo, then the pets Lisek and Smoczek – one click every 25 frames (one beat at 144 BPM). */
  skorka8: {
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
      for (const sel of ['.hcape[data-cape="flame"]', '.hcos[data-cosmetic="angel"]', '.hcos[data-cosmetic="halo"]']) {
        await r.to(sel, 14);
        r.mark(sel);
        await r.click(3);
        await r.tick(8);
      }
      // the pets: further down the same page
      await viewTo(page, 'h3', 'Zwierzak', 260);
      await r.tick(2);
      for (const sel of ['.hcos[data-cosmetic="fox"]', '.hcos[data-cosmetic="babydragon"]']) {
        await r.to(sel, 14);
        r.mark(sel);
        await r.click(3);
        await r.tick(30);
      }
      await r.tick(20);
    },
  },
  /** Motywy (Hammer+): the whole window changes its colours and moving background – a new theme every 25 frames. */
  motywy8: {
    plus: true,
    async run(page, r) {
      await r.place(-200, -200);
      await r.settle(600);
      await r.tick(25);
      for (const id of ['nether', 'ocean', 'cherry', 'end', 'deepdark']) {
        r.mark(id);
        await page.evaluate((theme) => HS.state.setSettings({ theme }), id);
        await r.tick(25);
      }
    },
  },
};

async function stills(browser) {
  const out = path.join(FILM, 'work', 'probe');
  fs.mkdirSync(out, { recursive: true });
  {
    const { context, page, errors } = await open(browser, {});
    const r = recorder(page, path.join(out, 'still-frames'));
    await page.locator('.plus-pill, .tb-plus, button', { hasText: 'Hammer+' }).first().click();
    await r.settle(1200);
    await noToasts(page);
    await page.screenshot({ path: path.join(out, 'l8-plus-off.png') });
    await viewTo(page, 'h2', 'Zaproś znajomego', 300);
    await r.settle(300);
    await page.screenshot({ path: path.join(out, 'l8-plus-off-karta.png') });
    if (errors.length) console.log('page errors:', errors.join(' | '));
    await context.close();
  }
  {
    const { context, page, errors } = await open(browser, { plus: true, height: 1100, scale: 1 });
    const r = recorder(page, path.join(out, 'still-frames'));
    await nav(page, 'Skórka');
    await r.settle(1200);
    await noToasts(page);
    await viewTo(page, 'h2', 'Peleryny', -118);
    await r.settle(300);
    await page.screenshot({ path: path.join(out, 'l8-skorka.png') });
    await viewTo(page, 'h3', 'Zwierzak', 260);
    await r.settle(300);
    await page.locator('.hcos[data-cosmetic="fox"]').first().click();
    await r.settle(1500);
    await page.screenshot({ path: path.join(out, 'l8-skorka-lisek.png') });
    if (errors.length) console.log('page errors:', errors.join(' | '));
    await context.close();
  }
  console.log('stills → work/probe/l8-*.png');
}

async function main() {
  const browser = await chromium.launch();
  try {
    if (ARGS.includes('--stills')) return await stills(browser);
    const names = ARGS.filter((a) => !a.startsWith('--'));
    for (const name of names.length ? names : Object.keys(CLIPS)) {
      const clip = CLIPS[name];
      const started = Date.now();
      const { context, page, errors } = await open(browser, { plus: Boolean(clip.plus), height: clip.height, scale: clip.scale, noAccount: Boolean(clip.noAccount) });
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
