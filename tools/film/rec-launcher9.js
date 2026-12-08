'use strict';
/**
 * TikTok #9 („TWÓJ SERWER. WSZĘDZIE.” – partnerships): the recorder of #8 (rec-launcher8.js), pointed at a fresh copy
 * of the launcher (work/src9/hammer-launcher) with ONE featured server – the placeholder partner „Twój Serwer”
 * (mc.twojserwer.pl, tags partner / survival / eventy, no game version, no loader, no picture). The mock's own examples
 * (Hammer SMP, Skyblock, …) are gone: window.__featured = [the example]. The mock's ping never answers for that address,
 * so the tile shows its small „checking” spinner and no invented player count. The launcher is in its Christmas look
 * (the shop's „Motyw sezonowy”, as now), the version line under the account is hidden.
 *
 *   node rec-launcher9.js [clip …]     clips: graj9 serwery9   (none = all)
 *   node rec-launcher9.js --stills     pictures of the pages used (work/probe/l9-*.png)
 *
 * Each clip becomes takes/launcher/<clip>/f00000.png … (2560×1600: a 1280×800 window drawn at 2×) and marks.json
 * (the frames of the clicks). Virtual time: Playwright's clock drives timers and requestAnimationFrame, and every CSS
 * animation / transition is paused and moved forward by hand (Web Animations API) – one step of 1/60 s per picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src9', 'hammer-launcher');
const { mock, PAGE } = require(path.join(LAUNCHER, 'scripts', 'preview.js'));
const VERSION = JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'package.json'), 'utf8')).version;
const W = Number((process.argv.find((a) => a.startsWith('--width=')) ?? '--width=1280').split('=')[1]);
const H = 800;
const SCALE = 2;
const ARGS = process.argv.slice(2);

/** The example partner – nobody real: the name says it is the viewer's own server. */
const EXAMPLE = {
  id: 'twoj-serwer',
  name: 'Twój Serwer',
  address: 'mc.twojserwer.pl',
  description: 'Tu będzie opis Twojego serwera: tryby, eventy, społeczność i to, czym się wyróżnia.',
  tags: ['partner', 'survival', 'eventy'],
  icon: null,
  mc: null,
  loader: null,
  pack: null,
};

/** After the launcher's mock, before its scripts: only the example partner, no invented numbers, nothing versioned. */
function patch({ version, example }) {
  const day = 864e5;
  const now = Date.now();
  const date = (ms) => new Date(ms).toLocaleDateString('pl-PL');
  window.__featured = [example];
  window.__feed({
    season: 'christmas', // the shop's „Motyw sezonowy” – the launcher's Christmas look of December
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
  // the example server has no real address: its ping never answers (the tile's spinner) – no invented player count
  const ping = hs.server.ping;
  hs.server.ping = (address) => (address === example.address ? new Promise(() => {}) : ping(address));
  // „Graj” on a featured server: the mock looks the id up in its own list – the example goes in as the same question
  // a link to that server asks (no game version, no loader: „dowolna wersja gry”)
  const read = hs.invite.read;
  hs.invite.read = async (input) => {
    if (!(input && typeof input === 'object' && input.featured === example.id)) return read(input);
    const info = await read(`hammer://join?server=${encodeURIComponent(example.address)}&name=${encodeURIComponent(example.name)}`);
    // two of the mock's instances (one of the others has a game version in its name)
    return { ...info, fits: info.fits.filter((f) => f.id === 'hammershop' || /^Survival/.test(f.name)) };
  };
  // no version numbers in the film: the line under the account is hidden; the game version of each instance in the
  // invitation's picker is blurred (the film shows the question, not which Minecraft the instances have)
  const css = document.createElement('style');
  css.textContent = '.version-tag { visibility: hidden !important; } .modal .pick-row small, .instance-pick small, .client-card > p.muted, .home-grid .row .grow > .dim { filter: blur(5px) !important; }';
  addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
  // the player has closed the two lines under the hero before („Nowy Minecraft …” names game versions; the contest)
  hs.instances.newer = async () => null;
  if (hs.social?.contest) hs.social.contest = async () => null;
  // versions in the picture, blurred where they are written: the instance picker of the hero, „Wybrana instancja”,
  // the Hammer Client card's line, the invitation's instance list
  if (hs.referral) hs.referral.status = async () => ({ confirm: false });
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

async function open(browser, { height = H, scale = SCALE } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height }, deviceScaleFactor: scale, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-08T18:30:00+01:00') }); // #9 is posted on 8 December
  await page.clock.pauseAt(new Date('2026-12-08T18:30:01+01:00')); // time moves only with the pictures
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version: VERSION, example: EXAMPLE });
  await page.goto(PAGE);
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay);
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
    /** Called before every picture (e.g. to keep a card in its place while the page above it grows). */
    before: null,
    async tick(count = 1) {
      for (let i = 0; i < count; i++) {
        await page.clock.runFor(n % 3 === 2 ? 16 : 17);
        await page.evaluate(stepAnimations, 1000 / 60);
        if (self.before) await self.before();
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
    async click(name = null, hold = 3) {
      self.mark(name ?? `click${Object.keys(marks).filter((k) => k.startsWith('click')).length}`);
      await page.mouse.down();
      await self.tick(hold);
      await page.mouse.up();
    },
    /** Where an element is in the recorded picture (2560×1600 pixels) – for the film's crops and blurs. */
    async box(name, locator) {
      const b = await (typeof locator === 'string' ? page.locator(locator).first() : locator).boundingBox();
      if (b) marks[`box:${name}`] = [b.x, b.y, b.width, b.height].map((v) => Math.round(v * scale));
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
  /** Graj (home): the „Polecane serwery” strip with Twój Serwer; the pointer goes to its „Graj” and clicks – the real
   *  invitation question („Do której instancji dodać ten serwer?”) opens. */
  graj9: {
    height: 1300, // a tall window: the hero and the strip under the two columns are on one picture
    async run(page, r) {
      await r.settle(1200);
      await noToasts(page);
      await r.place(700, 1010);
      await r.settle(300);
      await r.box('strip', '.featured-strip');
      await r.tick(14);
      await r.to(page.locator('.featured-strip .feat .btn.primary').first(), 24);
      await r.tick(5);
      await r.click('graj');
      await r.tick(40);
      await r.box('modal', '.modal');
      await r.tick(40);
    },
  },
  /** Serwery: the page scrolled to „Polecane serwery · wybiera Hammer Launcher”; the pointer goes over the tile (the
   *  tag „partner”, the address) and clicks „Dodaj” – the button turns into „Na liście”. */
  serwery9: {
    async before(page) {
      await nav(page, 'Serwery');
    },
    async run(page, r) {
      await r.settle(1200);
      await viewTo(page, 'h2', 'Polecane serwery', 120);
      await noToasts(page);
      await r.place(980, 230);
      await r.settle(400);
      await r.box('card', '.featured');
      await r.box('tile', '.featured .feat');
      await r.tick(10);
      await r.to(page.locator('.featured .feat .chip-row').first(), 22, { fx: 0.2 });
      await r.tick(10);
      await r.to(page.locator('.featured .feat-acts .btn').first(), 22);
      await r.tick(5);
      // „Dodaj” puts the server on the instance's list above: the list grows by a row and would push the card down –
      // the view scrolls with it, so the card stays where it is in the picture (the list above is not in the film)
      const top = await page.locator('.featured').first().evaluate((el) => el.getBoundingClientRect().top);
      r.before = () => page.locator('.featured').first().evaluate((el, want) => {
        const view = document.getElementById('view');
        view.style.scrollBehavior = 'auto';
        view.scrollTop += el.getBoundingClientRect().top - want;
      }, top);
      await r.click('dodaj');
      await r.tick(10);
      // the pointer moves off the button: „Na liście” is readable
      const b = await page.locator('.featured .feat-acts .btn').first().boundingBox();
      await r.move(b.x + b.width * 0.5 - 20, b.y + b.height + 26, 16);
      await r.tick(64);
    },
  },
};

async function stills(browser) {
  const out = path.join(FILM, 'work', 'probe');
  fs.mkdirSync(out, { recursive: true });
  const tag = W === 1280 ? '' : `-${W}`;
  {
    const { context, page, errors } = await open(browser, { scale: 1, height: 1300 });
    const r = recorder(page, path.join(out, 'still-frames'));
    await r.settle(1500);
    await noToasts(page);
    await page.screenshot({ path: path.join(out, `l9-graj${tag}.png`) });
    console.log(await page.evaluate(() => {
      const v = document.getElementById('view');
      const at = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return [Math.round(b.x), Math.round(b.y + v.scrollTop), Math.round(b.width), Math.round(b.height)];
      };
      return JSON.stringify({ scrollHeight: v.scrollHeight, clientHeight: v.clientHeight, hero: at('.hero'), notes: at('.home-notes'), grid: at('.home-grid'), strip: at('.featured-strip'), shop: at('.featured-strip + *') });
    }));
    await viewTo(page, '.featured-strip h2', 'Polecane serwery', 420);
    await r.settle(300);
    await page.screenshot({ path: path.join(out, `l9-graj-strip${tag}.png`) });
    await page.locator('.featured-strip .feat .btn.primary').first().click();
    await r.settle(1200);
    await page.screenshot({ path: path.join(out, `l9-graj-modal${tag}.png`) });
    if (errors.length) console.log('page errors:', errors.join(' | '));
    await context.close();
  }
  {
    const { context, page, errors } = await open(browser, { scale: 1 });
    const r = recorder(page, path.join(out, 'still-frames'));
    await nav(page, 'Serwery');
    await r.settle(1500);
    await noToasts(page);
    await page.screenshot({ path: path.join(out, `l9-serwery${tag}.png`) });
    await viewTo(page, 'h2', 'Polecane serwery', 120);
    await r.settle(300);
    await page.screenshot({ path: path.join(out, `l9-serwery-polecane${tag}.png`) });
    await page.locator('.featured .feat-acts .btn').first().click();
    await r.settle(1200);
    await page.screenshot({ path: path.join(out, `l9-serwery-dodane${tag}.png`) });
    if (errors.length) console.log('page errors:', errors.join(' | '));
    await context.close();
  }
  console.log('stills → work/probe/l9-*.png');
}

async function main() {
  const browser = await chromium.launch();
  try {
    if (ARGS.includes('--stills')) return await stills(browser);
    const names = ARGS.filter((a) => !a.startsWith('--'));
    for (const name of names.length ? names : Object.keys(CLIPS)) {
      const clip = CLIPS[name];
      const started = Date.now();
      const { context, page, errors } = await open(browser, { height: clip.height, scale: clip.scale });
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
