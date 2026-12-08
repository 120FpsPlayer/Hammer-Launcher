'use strict';
/**
 * TikTok #8: the recorder of #6 (rec-site6.js) on a fresh copy of the bot: records the launcher website's „Zaproś
 * znajomego” page (/polecaj – the launcher's „Mój link polecający” opens /launcher/polecaj, which the website sends to
 * /polecaj) frame by frame. The website is a local copy of the bot (work/src8/hammershop-bot, its own empty data folder
 * work/site8-data, no network); the page is real, its answers about the visitor are faked through Playwright routing:
 * signed in (no name shown), the example link https://hammerclient.com/r/TWOJKOD, every number at 0 – no real user,
 * no real code.
 *
 *   node rec-site8.js            → takes/launcher/polecaj8/f00000.png … (2560×1600: a 1280×800 window at 2×)
 *   node rec-site8.js --stills   → work/probe/s8-*.png
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const BOT = path.join(FILM, 'work', 'src8', 'hammershop-bot');
const DATA = path.join(FILM, 'work', 'site8-data');
fs.mkdirSync(DATA, { recursive: true });
Object.assign(process.env, { HS_DATA_DIR: DATA, BOT_PROFILE: 'launcher', DISCORD_TOKEN: 'film.token.value', PUBLIC_URL: 'https://hammerclient.com' });
global.fetch = async (url) => {
  throw new Error(`no network: ${url}`);
};
Object.assign(require(path.join(BOT, 'src', 'env')).env.mail, { pass: '', user: '', to: '', host: '127.0.0.1', port: 9 });
const db = require(path.join(BOT, 'src', 'lib', 'db'));
db.load();
require(path.join(BOT, 'src', 'web', 'store')).load();
const { createWebServer } = require(path.join(BOT, 'src', 'web', 'server'));

const W = 1280;
const H = 800;
const SCALE = 2;
const LINK = 'https://hammerclient.com/r/TWOJKOD';

/** In the page: moves every CSS animation and transition forward by dt milliseconds (as in rec-launcher.js). */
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
      // gone
    }
  }
}
function cursorOverlay() {
  const box = document.createElement('div');
  box.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z" fill="#fff" stroke="#14100c" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  Object.assign(box.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(-80px, -80px)', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.55))' });
  document.documentElement.appendChild(box);
  addEventListener('mousemove', (e) => (box.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 3}px)`), true);
  addEventListener('mousedown', (e) => {
    const ring = document.createElement('div');
    Object.assign(ring.style, { position: 'fixed', left: `${e.clientX - 22}px`, top: `${e.clientY - 22}px`, width: '44px', height: '44px', borderRadius: '50%', border: '3px solid rgba(255,190,90,.98)', background: 'rgba(255,160,60,.3)', zIndex: '2147483646', pointerEvents: 'none', transform: 'scale(.3)', opacity: '1', transition: 'transform .4s cubic-bezier(.2,.8,.2,1), opacity .4s ease-out' });
    document.documentElement.appendChild(ring);
    requestAnimationFrame(() => requestAnimationFrame(() => Object.assign(ring.style, { transform: 'scale(1.5)', opacity: '0' })));
    setTimeout(() => ring.remove(), 500);
  }, true);
}
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

async function open(browser, base) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
  // the clipboard: the page's „Kopiuj” must succeed
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/shop/session', (r) => r.fulfill(json({ user: { id: '0', name: '', username: '', avatar: null } })));
  await page.route('**/api/shop/store', (r) => r.fulfill(json({ discordUrl: 'https://discord.gg/hammerlauncher', authReady: true })));
  await page.route('**/api/shop/referrals', (r) => r.fulfill(json({ signedIn: true, rewardDays: 1, link: LINK, stats: { invited: 0, downloaded: 0, joined: 0, earned: 0, balance: 0 }, latest: null, claimReady: true })));
  await page.clock.install({ time: new Date('2026-12-08T18:30:00+01:00') });
  // time stands still between pictures (a screenshot takes real time): the toast stays its full 5 s of film time
  await page.clock.pauseAt(new Date('2026-12-08T18:30:01+01:00'));
  // nothing personal on the page: the signed-in name is hidden, the footer (contact address) is never in the picture
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = '#who { visibility: hidden !important; } footer, .footer { display: none !important; } .reveal { opacity: 1 !important; transform: none !important; }';
    document.head.appendChild(css);
  }));
  await page.goto(`${base}/launcher/polecaj`); // the address the launcher's button opens
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay);
  return { context, page, errors };
}

async function main() {
  const server = createWebServer({ catalog: () => [], info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), currency: () => 'eur', level: async () => null, log: () => null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const { context, page, errors } = await open(browser, base);
    if (process.argv.includes('--stills')) {
      const out = path.join(FILM, 'work', 'probe');
      await page.screenshot({ path: path.join(out, 's8-polecaj.png') });
      await page.screenshot({ path: path.join(out, 's8-polecaj-full.png'), fullPage: true });
      console.log('stills → work/probe/s8-*.png', errors.length ? `errors: ${errors.join(' | ')}` : '');
      return;
    }
    const dir = path.join(FILM, 'takes', 'launcher', 'polecaj8');
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (/^f\d+\.png$/.test(f)) fs.unlinkSync(path.join(dir, f));
    let n = 0;
    const marks = {};
    const at = { x: 1000, y: 640 };
    const tick = async (count = 1) => {
      for (let i = 0; i < count; i++) {
        await page.clock.runFor(n % 3 === 2 ? 16 : 17);
        await page.evaluate(stepAnimations, 1000 / 60);
        await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.png`) });
        n++;
      }
    };
    const move = async (x, y, frames) => {
      const from = { ...at };
      for (let i = 1; i <= frames; i++) {
        const t = easeInOut(i / frames);
        const arc = Math.sin(Math.PI * t);
        await page.mouse.move(from.x + (x - from.x) * t + (from.y - y) * 0.1 * arc, from.y + (y - from.y) * t + (x - from.x) * 0.06 * arc);
        await tick();
      }
      Object.assign(at, { x, y });
    };
    await page.mouse.move(at.x, at.y);
    for (let t = 0; t < 600; t += 50) {
      await page.clock.runFor(50);
      await page.evaluate(stepAnimations, 50);
    }
    await tick(8);
    const b = await page.locator('#ref-copy').boundingBox();
    await move(b.x + b.width * 0.5, b.y + b.height * 0.55, 18);
    await tick(2);
    marks.click = n;
    await page.mouse.down();
    await tick(3);
    await page.mouse.up();
    await tick(70);
    fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify({ frames: n, width: W * SCALE, height: H * SCALE, marks, link: LINK }, null, 1));
    console.log(`✓ polecaj8: ${n} klatek${errors.length ? ` – błędy strony: ${errors.join(' | ')}` : ''}`);
    await context.close();
  } finally {
    await browser.close();
    server.close();
    db.flush?.();
  }
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
