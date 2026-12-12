'use strict';
/**
 * TikTok #12 („PRZENIEŚ SWOJE PACZKI” – import from the CurseForge App, Prism Launcher and MultiMC): the recorder of #9
 * (rec-launcher9.js), pointed at a fresh copy of the launcher (work/src12/hammer-launcher) with the importer's data
 * made up for the film. The mock of scripts/preview.js has importer data with a real modpack's name and a name close to
 * another real one – here they are replaced by plain invented instances („Survival z ekipą”, „Technika i magia”, …),
 * and the mock's own instances by neutral ones (no third-party modpack). The window is 1440×900 (drawn at 2×): wider
 * than 1400 px, so the page head shows the words „Z innego launchera” and „Importuj .mrpack” (narrower windows show
 * only their icons). Default look (no seasonal theme), the version line under the account hidden.
 *
 *   node rec-launcher12.js [clip …]     clips: import12 folder12 skrot12   (none = all)
 *   node rec-launcher12.js --stills     pictures of the pages used (work/probe/l12-*.jpg)
 *
 * Each clip becomes takes/launcher/<clip>/f00000.jpg … (2880×1800, JPEG q95) and marks.json (the frames of the clicks
 * and the boxes of the elements the film frames). Virtual time: Playwright's clock drives timers and
 * requestAnimationFrame, and every CSS animation / transition is paused and moved forward by hand – one step of 1/60 s
 * per picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src12', 'hammer-launcher');
const { mock, PAGE } = require(path.join(LAUNCHER, 'scripts', 'preview.js'));
const VERSION = JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'package.json'), 'utf8')).version;
const W = 1440;
const H = 900;
const SCALE = 2;
const ARGS = process.argv.slice(2);

/** What „Z innego launchera” finds in the usual folders (CurseForge and Prism) – invented, nobody's real modpack. */
const FOUND = [
  { token: 'imp1', kind: 'curseforge', source: 'CurseForge', name: 'Technika i magia', folder: 'Technika i magia', mc: '1.20.1', loader: 'forge', loaderName: 'Forge', loaderVersion: '47.3.0', mods: 96, worlds: 2, problem: null },
  { token: 'imp2', kind: 'curseforge', source: 'CurseForge', name: 'Wielka przygoda', folder: 'Wielka przygoda', mc: '1.21.1', loader: 'neoforge', loaderName: 'NeoForge', loaderVersion: '21.1.77', mods: 64, worlds: 1, problem: null },
  { token: 'imp3', kind: 'prism', source: 'Prism Launcher', name: 'Survival z ekipą', folder: 'Survival z ekipą', mc: '1.21.1', loader: 'fabric', loaderName: 'Fabric', loaderVersion: '0.16.9', mods: 38, worlds: 3, problem: null },
  { token: 'imp4', kind: 'prism', source: 'Prism Launcher', name: 'Moja paczka', folder: 'Moja paczka', mc: '1.21.4', loader: 'fabric', loaderName: 'Fabric', loaderVersion: '0.16.10', mods: 21, worlds: 1, problem: null },
];
/** What „Wybierz folder…” reads from a MultiMC folder (MultiMC is portable – its folder is picked by the player). */
const PICKED = [{ token: 'imp5', kind: 'multimc', source: 'MultiMC', name: 'Skyblock na luzie', folder: 'Skyblock na luzie', mc: '1.21.1', loader: 'fabric', loaderName: 'Fabric', loaderVersion: '0.16.9', mods: 17, worlds: 2, problem: null }];

/** After the launcher's mock, before its scripts: the film's instances and importer, nothing versioned in sight. */
function patch({ version, found, picked, imported }) {
  const now = Date.now();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__feed({ news: [] });
  window.__self({ current: version });
  const hs = window.hs;
  const discord = hs.community.discord;
  hs.community.discord = async () => ({ ...(await discord()), name: 'Hammer Launcher', members: null, online: null, live: false });
  const bench = hs.benchmark.info;
  hs.benchmark.info = async (id) => ({ ...(await bench(id)), history: [] });
  const info = hs.app.info;
  hs.app.info = async () => ({ ...(await info()), version, platform: 'win32' }); // „Skrót na pulpicie” is a Windows item
  hs.app.openExternal = async () => true;
  hs.instances.newer = async () => null;
  if (hs.social?.contest) hs.social.contest = async () => null;
  if (hs.referral) hs.referral.status = async () => ({ confirm: false });

  // the instances of the film: the launcher's own „Hammer” and a plain PvP one – no third-party modpack
  const list = [
    { id: 'hammershop', name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, memoryMb: null, playTimeMs: 46 * 3600e3 + 25 * 60e3, lastPlayed: now - 3 * 3600e3, createdAt: now - 40 * 864e5 },
    { id: 'pvp', name: 'PvP z kumplami', mcVersion: '1.8.9', loader: 'vanilla', icon: 'sword', optimized: false, playTimeMs: 7 * 3600e3 + 40 * 60e3, lastPlayed: now - 5 * 864e5, createdAt: now - 30 * 864e5 },
  ];
  const icons = { curseforge: 'nether', prism: 'diamond', multimc: 'pickaxe' };
  const asInstance = (it, id) => ({ id, name: it.name, mcVersion: it.mc, loader: it.loader, icon: icons[it.kind], playTimeMs: 0, lastPlayed: null, createdAt: now - 60e3, optimized: false, hammerClient: ['fabric', 'quilt'].includes(it.loader), importedFrom: { kind: it.kind, name: it.name } });
  // a clip that starts after the import: the instance is on the list already
  for (const token of imported) list.push(asInstance(found.find((x) => x.token === token), `import-${token}`));
  hs.instances.list = async () => list.map((i) => ({ ...i }));
  hs.instances.update = async (id, p) => Object.assign(list.find((i) => i.id === id), p);

  // the importer of src/main/importer.js, as the window sees it: scan → the list, pick → a MultiMC folder, install →
  // the instance on the list at once („Kopiowanie…”), the bar filling as the files are copied, then ready
  hs.importer.scan = async () => (await wait(400), structuredClone(found));
  hs.importer.pick = async () => (await wait(350), structuredClone(picked));
  hs.importer.install = async (token, opts) => {
    const it = [...found, ...picked].find((x) => x.token === token);
    await wait(120);
    const id = `import-${token}`;
    list.push({ ...asInstance(it, id), hammerClient: opts?.hammerClient !== false && ['fabric', 'quilt'].includes(it.loader), pending: 'copy' });
    window.__emit('instances:changed', { instanceId: id });
    const label = `Import instancji „${it.name}”`;
    const total = 2.4e9;
    window.__emit('task:progress', { label, done: 0, total: 0, scope: 'copy', instanceId: id }); // counting the files
    await wait(260);
    const steps = 48; // the bar moves on smoothly: one step every 34 ms, a little uneven like real files
    for (let k = 1; k <= steps; k += 1) {
      const u = k / steps;
      const done = total * Math.min(1, u + 0.02 * Math.sin(u * 17));
      window.__emit('task:progress', { label, done: k === steps ? total : done, total, scope: 'copy', instanceId: id });
      await wait(34);
    }
    delete list.at(-1).pending;
    window.__emit('instances:changed', { instanceId: id });
    return { instance: { ...list.at(-1) }, notes: [], files: 1840, bytes: total };
  };
  hs.shortcuts.desktop = async (id) => (await wait(120), (window.__shortcut = id), { file: `${list.find((i) => i.id === id).name} – Hammer Launcher.lnk` });

  const css = document.createElement('style');
  css.textContent = '.version-tag { visibility: hidden !important; }';
  addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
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

async function open(browser, { imported = [] } = {}) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: new Date('2026-12-12T18:30:00+01:00') });
  await page.clock.pauseAt(new Date('2026-12-12T18:30:01+01:00')); // time moves only with the pictures
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version: VERSION, found: FOUND, picked: PICKED, imported });
  await page.goto(PAGE);
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay);
  return { context, page, errors };
}

/** The recorder of one clip: tick() = one frame of virtual time and one picture. */
function recorder(page, dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^f\d+\.(png|jpg)$/.test(f)) fs.unlinkSync(path.join(dir, f));
  let n = 0;
  const at = { x: W * 0.7, y: H * 0.72 };
  const marks = {};
  const self = {
    get frame() {
      return n;
    },
    mark: (name) => (marks[name] = n),
    marks,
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
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95 });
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
    /** Where an element is in the recorded picture (2880×1800 pixels) – for the film's crops and frames. */
    async box(name, locator) {
      const b = await (typeof locator === 'string' ? page.locator(locator).first() : locator).boundingBox().catch(() => null);
      if (b) marks[`box:${name}`] = [b.x, b.y, b.width, b.height].map((v) => Math.round(v * SCALE));
    },
    finish() {
      fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify({ frames: n, width: W * SCALE, height: H * SCALE, marks }, null, 1));
    },
  };
  return self;
}

const nav = (page, title) => page.locator('.nav-item', { hasText: title }).first().click();
const noToasts = (page) => page.evaluate(() => document.getElementById('toasts')?.replaceChildren());

const CLIPS = {
  /** Instancje → „Z innego launchera” → the list of what was found → „Survival z ekipą” (Prism Launcher) → „Importuj” →
   *  the instance is on the list at once, its bar fills while the files are copied, then „Gotowe”. */
  import12: {
    async before(page) {
      await nav(page, 'Instancje');
    },
    async run(page, r) {
      await r.settle(1200);
      await noToasts(page);
      await r.place(1150, 640);
      await r.settle(300);
      await r.box('head', '.page-head .actions');
      await r.box('btnImport', page.locator('.page-head button', { hasText: 'Z innego launchera' }));
      await r.box('btnMrpack', page.locator('.page-head button', { hasText: 'Importuj .mrpack' }));
      await r.box('grid', '.inst-grid');
      await r.tick(8);
      await r.to(page.locator('.page-head button', { hasText: 'Z innego launchera' }), 20);
      await r.tick(4);
      await r.click('open');
      await r.tick(10);
      await r.box('modal', '.modal');
      await r.tick(30); // the skeletons, then the list
      await r.box('modal', '.modal');
      await r.box('list', '.import-list');
      await r.box('hero', '.import-hero');
      await r.box('item3', page.locator('.import-item', { hasText: 'Survival z ekipą' }));
      await r.tick(10);
      await r.to(page.locator('.import-item', { hasText: 'Survival z ekipą' }), 20, { fx: 0.35 });
      await r.tick(4);
      await r.click('pick');
      await r.tick(8);
      await r.box('modal2', '.modal');
      await r.box('what', '.import-what');
      await r.box('item3on', page.locator('.import-item', { hasText: 'Survival z ekipą' }));
      for (let i = 0; i < 7; i++) await r.box(`chip${i}`, page.locator('.import-chips .chip').nth(i));
      await r.box('hc', '.import-hc');
      await r.tick(34);
      await r.to('.modal-foot .btn.primary', 20);
      await r.tick(4);
      await r.box('go', '.modal-foot .btn.primary');
      await r.click('importuj');
      await r.tick(16);
      await r.box('newcard', page.locator('.inst-card', { hasText: 'Survival z ekipą' }));
      await r.box('toast', '#toasts .toast');
      // the pointer steps aside: the card and its bar are free to see
      await r.move(1180, 760, 18);
      await r.box('bar', page.locator('.inst-card', { hasText: 'Survival z ekipą' }).locator('.making-bar'));
      for (let i = 0; i < 200; i++) {
        await r.tick();
        if (!r.marks.done && (await page.locator('.inst-card.making').count()) === 0) r.mark('done');
        if (r.marks.done && r.frame - r.marks.done >= 44) break;
      }
      await r.box('newcard2', page.locator('.inst-card', { hasText: 'Survival z ekipą' }));
      await r.box('toast2', '#toasts .toast >> nth=-1');
    },
  },
  /** The import window again: „Wybierz folder…” reads a MultiMC folder – its instance comes first and is picked. */
  folder12: {
    async before(page) {
      await nav(page, 'Instancje');
      await page.clock.runFor(800);
      await page.locator('.page-head button', { hasText: 'Z innego launchera' }).click();
    },
    async run(page, r) {
      await r.settle(1200);
      await noToasts(page);
      await r.place(980, 520);
      await r.settle(200);
      await r.box('modal', '.modal');
      await r.box('pickBtn', page.locator('.modal-foot button', { hasText: 'Wybierz folder…' }));
      await r.tick(8);
      await r.to(page.locator('.modal-foot button', { hasText: 'Wybierz folder…' }), 20);
      await r.tick(4);
      await r.click('folder');
      await r.tick(30);
      await r.box('modal2', '.modal');
      await r.box('itemMmc', page.locator('.import-item', { hasText: 'Skyblock na luzie' }));
      await r.move(1010, 420, 16);
      await r.tick(50);
    },
  },
  /** After the import: the instance's menu (…) → „Skrót na pulpicie” → the launcher's „Gotowe – skrót jest na pulpicie…”. */
  skrot12: {
    imported: ['imp3'],
    async before(page) {
      await nav(page, 'Instancje');
    },
    async run(page, r) {
      await r.settle(1200);
      await noToasts(page);
      await r.place(1100, 700);
      await r.settle(300);
      const card = page.locator('.inst-card', { hasText: 'Survival z ekipą' }).first();
      await r.box('card', card);
      await r.tick(6);
      await r.to(card.locator('.more'), 20);
      await r.tick(3);
      await r.click('more');
      await r.tick(8);
      await r.box('menu', '.menu');
      const item = page.locator('.menu button', { hasText: 'Skrót na pulpicie' }).first();
      await r.box('item', item);
      await r.tick(8);
      await r.to(item, 22, { fx: 0.3 });
      await r.tick(14);
      await r.click('skrot');
      await r.tick(14);
      await r.box('toast', '#toasts .toast');
      await r.move(1160, 820, 16);
      await r.tick(60);
    },
  },
};

async function stills(browser) {
  const out = path.join(FILM, 'work', 'probe');
  fs.mkdirSync(out, { recursive: true });
  const { context, page, errors } = await open(browser);
  const r = recorder(page, path.join(out, 'still-frames'));
  const shot = (name) => page.screenshot({ path: path.join(out, `l12-${name}.jpg`), type: 'jpeg', quality: 85 });
  await nav(page, 'Instancje');
  await r.settle(1500);
  await noToasts(page);
  await shot('instancje');
  await page.locator('.page-head button', { hasText: 'Z innego launchera' }).click();
  await r.settle(1200);
  await shot('import-lista');
  await page.locator('.import-item', { hasText: 'Survival z ekipą' }).click();
  await r.settle(600);
  await shot('import-wybrana');
  await page.locator('.modal-foot button', { hasText: 'Wybierz folder…' }).click();
  await r.settle(900);
  await shot('import-multimc');
  await page.locator('.import-item', { hasText: 'Survival z ekipą' }).click();
  await r.settle(300);
  await page.locator('.modal-foot .btn.primary').click();
  await r.settle(700);
  await shot('import-kopiowanie');
  await r.settle(3000);
  await shot('import-gotowe');
  await noToasts(page);
  await page.locator('.inst-card', { hasText: 'Survival z ekipą' }).first().locator('.more').click();
  await r.settle(500);
  await shot('menu');
  await page.locator('.menu button', { hasText: 'Skrót na pulpicie' }).click();
  await r.settle(600);
  await shot('skrot');
  if (errors.length) console.log('page errors:', errors.join(' | '));
  await context.close();
  console.log('stills → work/probe/l12-*.jpg');
}

async function main() {
  const browser = await chromium.launch();
  try {
    if (ARGS.includes('--stills')) return await stills(browser);
    const names = ARGS.filter((a) => !a.startsWith('--'));
    for (const name of names.length ? names : Object.keys(CLIPS)) {
      const clip = CLIPS[name];
      const started = Date.now();
      const { context, page, errors } = await open(browser, { imported: clip.imported ?? [] });
      if (clip.before) await clip.before(page);
      const r = recorder(page, path.join(FILM, 'takes', 'launcher', name));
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
