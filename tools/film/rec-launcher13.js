'use strict';
/**
 * TikTok #13 („ZNAJOMY WSZEDŁ DO GRY” – friends, the note above a full-screen game, joining a friend's world): the
 * recorder of #9 (rec-launcher9.js), pointed at a fresh copy of the launcher 1.0.6 (work/src13/hammer-launcher) with
 * the mock of scripts/preview.js. The friends are made up and nobody's real skin is shown (the launcher draws the first
 * letter of a nick when there is no skin): Ziomek_Buduje (a world opened for friends, „Wyspa”), KumpelZKlasy (in a game,
 * the server hidden – his own privacy setting), SasiadZBloku (in the launcher), Kuzyn_Lisek (offline), an invitation
 * from Ekipa_Nocna. The mock's third-party server address (Bartek2010 on a public server) is gone. Versions are blurred.
 *
 *   node rec-launcher13.js [clip …]     clips: zaproszenie13 znajomi13   (none = all)
 *   node rec-launcher13.js --stills     pictures of the pages used (work/probe/l13-*.png)
 *
 * Each clip becomes takes/launcher/<clip>/f00000.png … (2560×1600: a 1280×800 window drawn at 2×) and marks.json
 * (the frames of the clicks, the boxes of what the film frames). Virtual time as in #9: Playwright's clock drives the
 * page's timers and requestAnimationFrame, every CSS animation / transition is moved forward by hand, 1/60 s a picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src13', 'hammer-launcher');
const { mock, PAGE } = require(path.join(LAUNCHER, 'scripts', 'preview.js'));
const VERSION = JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'package.json'), 'utf8')).version;
// a narrow, tall window: Znajomi is one column (the page's own layout under 1100 px) – the shape of a phone picture
const W = Number((process.argv.find((a) => a.startsWith('--width=')) ?? '--width=1000').split('=')[1]);
const H = Number((process.argv.find((a) => a.startsWith("--height=")) ?? "--height=1200").split("=")[1]);
const SCALE = 2;
const ARGS = process.argv.slice(2);

/** After the launcher's mock, before its scripts: made-up friends, nothing versioned, no third-party addresses. */
function patch({ version }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mc = (c) => c.repeat(32);
  const ago = (min) => Date.now() - min * 60_000;
  const list = {
    me: { mc: mc('0'), name: 'HammerGracz' },
    friends: [
      { mc: mc('a'), name: 'Ziomek_Buduje', status: 'playing', server: '', hosting: { domain: 'zielony-lis.lon.e4mc.link', mc: '1.21.1', loader: 'fabric', name: 'Wyspa' }, since: ago(1), seen: ago(1) },
      { mc: mc('b'), name: 'KumpelZKlasy', status: 'playing', server: '', hosting: null, since: ago(35), seen: ago(1) },
      { mc: mc('c'), name: 'SasiadZBloku', status: 'online', server: '', hosting: null, since: ago(12), seen: ago(1) },
      { mc: mc('d'), name: 'Kuzyn_Lisek', status: 'offline', server: '', hosting: null, since: ago(400), seen: ago(140) },
    ],
    incoming: [{ mc: mc('e'), name: 'Ekipa_Nocna', at: ago(25) }],
    outgoing: [],
  };
  window.__friends = list;
  window.__feed({ season: 'christmas', news: [] });
  window.__self({ current: version });
  const hs = window.hs;
  const discord = hs.community.discord;
  hs.community.discord = async () => ({ ...(await discord()), name: 'Hammer Launcher', members: null, online: null, live: false });
  const info = hs.app.info;
  hs.app.info = async () => ({ ...(await info()), version });
  const privacy = { visible: true, shareServer: true };
  const view = () => structuredClone(list);
  hs.social.status = async () => ({ signedIn: true, account: { id: mc('0'), name: 'HammerGracz' }, friendsOn: true, visible: privacy.visible, shareServer: privacy.shareServer, incoming: list.incoming.length, reportDiscord: '' });
  hs.social.friends = async () => (await wait(120), view());
  hs.social.privacy = async (opts) => (Object.assign(privacy, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined))), { ...privacy });
  hs.social.answer = async (action, who) => {
    await wait(150);
    const inc = list.incoming.find((p) => p.mc === who);
    if (action === 'accept' && inc) list.friends.push({ ...inc, status: 'online', server: '', hosting: null, since: Date.now(), seen: Date.now() });
    for (const key of ['incoming', 'outgoing']) list[key] = list[key].filter((p) => p.mc !== who);
    return view();
  };
  if (hs.social.contest) hs.social.contest = async () => null;
  // the invitation: only the main instance fits (another one is a real modpack's name)
  const read = hs.invite.read;
  hs.invite.read = async (input) => {
    const res = await read(input);
    return { ...res, fits: res.fits.filter((f) => f.id === 'hammershop') };
  };
  // „Graj” after the invitation: the game „starts” (the mock's launch never ends – the launcher shows it preparing)
  // no version numbers: the line under the account; the game version of the invitation, of each instance in its picker
  const css = document.createElement('style');
  css.textContent = '.version-tag { visibility: hidden !important; } .modal .pick-row small, .modal .invite-head .chip, .modal .invite-head code, .modal .done-note p, .instance-pick small, .client-card > p.muted, .home-grid .row .grow > .dim, .grid-friends .card .set-row:last-child small { filter: blur(6px) !important; }';
  addEventListener('DOMContentLoaded', () => document.head.appendChild(css));
  hs.instances.newer = async () => null;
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
  await page.clock.install({ time: new Date('2026-12-12T18:30:00+01:00') }); // #13 is made on 12 December
  await page.clock.pauseAt(new Date('2026-12-12T18:30:01+01:00')); // time moves only with the pictures
  await page.addInitScript((list) => (window.__cosmetics = list), JSON.parse(fs.readFileSync(path.join(LAUNCHER, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8')));
  await page.addInitScript(mock);
  await page.addInitScript(patch, { version: VERSION });
  await page.goto(PAGE);
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay);
  return { context, page, errors };
}

/** The recorder of one clip: tick() = one frame of virtual time and one picture. */
function recorder(page, dir, { height = H, scale = SCALE } = {}) {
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
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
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
/** The list the launcher's heartbeat brings once a minute (friends:update) – friendsUi.joinByMc looks the friend up in it. */
const heartbeat = (page) => page.evaluate(() => window.__emit('friends:update', { list: structuredClone(window.__friends), incoming: window.__friends.incoming.length }));
const viewTo = (page, selector, text, offset = 16) =>
  page.locator(selector, { hasText: text }).first().evaluate((el, off) => {
    const view = document.getElementById('view');
    view.style.scrollBehavior = 'auto';
    view.scrollTop = (el.closest('.card') ?? el).offsetTop - off;
    view.style.scrollBehavior = '';
  }, offset);

const CLIPS = {
  /** The friend's note was clicked: the launcher is in front, on Znajomi, and main.js sends friends:open with the friend
   *  (app.js openFriends → friendsUi.joinByMc → the invitation to the world he opened for friends). The pointer takes
   *  „Dodaj serwer” (take frame 87), then „Graj” (141) – the launcher starts the game and joins the world.
   *  The film puts take frame 0 at its frame 399: the clicks fall on 486 and 540. */
  zaproszenie13: {
    async before(page) {
      await nav(page, 'Znajomi');
    },
    async run(page, r) {
      await r.settle(1500);
      await heartbeat(page);
      await noToasts(page);
      await r.place(930, 1130);
      await r.settle(300);
      await r.box('page', '.page');
      await r.tick(6);
      r.mark('open');
      await page.evaluate(() => window.__emit('friends:open', { join: 'a'.repeat(32) }));
      await r.tick(40);
      await r.box('modal', '.modal');
      await r.box('head', '.modal .invite-head');
      await r.box('note', '.modal .cloud-note');
      await r.box('go', '.modal .modal-foot .btn.primary');
      await r.to(page.locator('.modal .modal-foot .btn.primary').first(), 30);
      await r.tick(87 - r.frame);
      await r.click('dodaj');
      await r.tick(24);
      await r.box('done', '.modal');
      await r.to(page.locator('.modal .modal-foot .btn.primary').first(), 20);
      await r.tick(141 - r.frame);
      await r.box('graj', '.modal .modal-foot .btn.primary');
      await r.click('graj');
      await r.tick(36);
    },
  },
  /** Znajomi (the film's frames 648–863): the friends with their statuses, the pointer on Ziomek_Buduje's „Dołącz”,
   *  then Prywatność – „Pokazuj serwer, na którym grasz” off (take frame 135) and on again (162). */
  znajomi13: {
    async before(page) {
      await nav(page, 'Znajomi');
    },
    async run(page, r) {
      await r.settle(1500);
      await heartbeat(page);
      await noToasts(page);
      await r.place(560, 700);
      await r.settle(300);
      await r.box('page', '.page');
      await r.box('friends', '.friends');
      await r.box('friendsCard', page.locator('.card', { hasText: 'Twoi znajomi' }));
      await r.box('privacy', page.locator('.card', { hasText: 'Prywatność' }));
      for (const [i, name] of ['Ziomek_Buduje', 'KumpelZKlasy', 'SasiadZBloku', 'Kuzyn_Lisek'].entries()) await r.box(`row${i}`, page.locator('.friends .friend', { hasText: name }));
      await r.box('dolacz', '.friends .btn.primary');
      const toggles = page.locator('.card', { hasText: 'Prywatność' }).locator('.set-row');
      for (let i = 0; i < 3; i++) await r.box(`set${i}`, toggles.nth(i));
      await r.tick(6);
      await r.to(page.locator('.friends .btn.primary').first(), 24);
      await r.tick(100 - r.frame);
      await r.to(toggles.nth(1).locator('.ctl'), 28);
      await r.tick(135 - r.frame);
      await r.click('off');
      await r.tick(162 - r.frame);
      await r.click('on');
      await r.tick(10);
      await r.to(toggles.nth(2).locator('.ctl'), 18);
      await r.tick(220 - r.frame);
    },
  },
};

async function stills(browser) {
  const out = path.join(FILM, 'work', 'probe');
  fs.mkdirSync(out, { recursive: true });
  const { context, page, errors } = await open(browser, { scale: 1 });
  const r = recorder(page, path.join(out, 'still-frames'));
  await nav(page, 'Znajomi');
  await r.settle(1500);
  await heartbeat(page);
  await noToasts(page);
  await r.settle(300);
  await page.screenshot({ path: path.join(out, 'l13-znajomi.png') });
  await page.evaluate(() => window.__emit('friends:open', { join: 'a'.repeat(32) }));
  await r.settle(1200);
  await page.screenshot({ path: path.join(out, 'l13-zaproszenie.png') });
  await page.locator('.modal .modal-foot .btn.primary').first().click();
  await r.settle(1200);
  await page.screenshot({ path: path.join(out, 'l13-dodane.png') });
  await page.locator('.modal .modal-foot .btn.primary').first().click();
  await r.settle(1500);
  await page.screenshot({ path: path.join(out, 'l13-graj.png') });
  if (errors.length) console.log('page errors:', errors.join(' | '));
  await context.close();
  console.log('stills → work/probe/l13-*.png');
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
