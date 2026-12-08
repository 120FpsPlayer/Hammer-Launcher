'use strict';
/**
 * TikTok #9: records the launcher website's „Partnerzy” page (hammerclient.com/partnerzy) frame by frame, from a
 * fresh copy of the bot (work/src9/hammershop-bot, its own empty data folder work/site9-data, no network, a dummy
 * token). The page is real; its list of partners is the placeholder partner „Twój Serwer” (Discord + Minecraft,
 * mc.twojserwer.pl, no logo – the card shows the first letter –, no member count, an invite that is only a placeholder
 * and is never written on the page). The visitor is not signed in; the footer (it carries the contact address) is
 * never in the picture.
 *
 *   node rec-site9.js              → takes/launcher/partnerzy9/   (1280×800 window at 2× → 2560×1600)
 *                                    takes/launcher/partnerzy9m/  (390×844 phone at 3× → 1170×2532)
 *   node rec-site9.js --stills     → work/probe/s9-*.png
 *
 * In each take the pointer goes to „Kopiuj IP” and clicks; the page's own button turns into „Skopiowano!”.
 * Virtual time as in rec-launcher9.js; marks.json says at which frame the click happened.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const BOT = path.join(FILM, 'work', 'src9', 'hammershop-bot');
const DATA = path.join(FILM, 'work', 'site9-data');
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

/** The example partner as partners.publicList() gives it – nobody real. */
const EXAMPLE = {
  id: 'twoj-serwer',
  name: 'Twój Serwer',
  kind: 'both',
  kindLabel: 'Discord + Minecraft',
  description: 'Tu będzie opis Twojego serwera: tryby, eventy, społeczność i to, czym się wyróżnia.',
  image: null,
  invite: 'https://discord.gg/twojserwer',
  members: null,
  address: 'mc.twojserwer.pl',
  mc: null,
  loader: null,
};

const TAKES = {
  partnerzy9: { width: 1280, height: 800, scale: 2 },
  partnerzy9m: { width: 390, height: 844, scale: 3, mobile: true },
};

/** In the page: moves every CSS animation and transition forward by dt milliseconds (as in rec-launcher9.js). */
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
function cursorOverlay(size) {
  const box = document.createElement('div');
  box.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z" fill="#fff" stroke="#14100c" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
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

async function open(browser, base, take) {
  const context = await browser.newContext({ viewport: { width: take.width, height: take.height }, deviceScaleFactor: take.scale, locale: 'pl-PL', timezoneId: 'Europe/Warsaw', isMobile: Boolean(take.mobile), hasTouch: false, bypassCSP: true }); // (the hiding rules below are a <style> the page's CSP would refuse)
  // the clipboard: the page's „Kopiuj IP” must succeed
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  // a visitor who is not signed in; the Discord button of the page knows our invite (never shown as text)
  await page.route('**/api/shop/session', (r) => r.fulfill(json({ user: null })));
  await page.route('**/api/shop/store', (r) => r.fulfill(json({ discordUrl: 'https://discord.gg/hammerlauncher', authReady: true })));
  await page.clock.install({ time: new Date('2026-12-08T18:30:00+01:00') });
  await page.clock.pauseAt(new Date('2026-12-08T18:30:01+01:00'));
  // nothing personal on the page: no signed-in name, the footer (contact address) is never in the picture
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = '#who { visibility: hidden !important; } footer, .footer { display: none !important; } .reveal { opacity: 1 !important; transform: none !important; }';
    document.head.appendChild(css);
  }));
  await page.goto(`${base}/partnerzy`);
  await page.clock.runFor(1500);
  await page.evaluate(cursorOverlay, take.mobile ? 26 : 30);
  return { context, page, errors };
}

async function record(browser, base, name) {
  const take = TAKES[name];
  const { context, page, errors } = await open(browser, base, take);
  const dir = path.join(FILM, 'takes', 'launcher', name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^f\d+\.png$/.test(f)) fs.unlinkSync(path.join(dir, f));
  let n = 0;
  const marks = {};
  const at = take.mobile ? { x: 300, y: 300 } : { x: 1000, y: 300 };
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
  const box = async (key, sel) => {
    const b = await page.locator(sel).first().boundingBox();
    if (b) marks[`box:${key}`] = [b.x, b.y, b.width, b.height].map((v) => Math.round(v * take.scale));
  };
  // the card in the middle of the window (the phone: the card under the page's title)
  await page.evaluate((mobile) => {
    const card = document.querySelector('.partner-card');
    const top = card.getBoundingClientRect().top + scrollY;
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, 0); // both: the page's top – the title, the card and the „Prowadzisz serwer…” line are on one screen
    void top;
    void mobile;
  }, Boolean(take.mobile));
  await page.mouse.move(at.x, at.y);
  for (let t = 0; t < 600; t += 50) {
    await page.clock.runFor(50);
    await page.evaluate(stepAnimations, 50);
  }
  await box('card', '.partner-card');
  await box('copy', '.partner-card [data-copy]');
  await box('apply', '.partners-apply');
  await box('head', '.page-top');
  await tick(12);
  const b = await page.locator('.partner-card [data-copy]').first().boundingBox();
  await move(b.x + b.width * 0.5, b.y + b.height * 0.55, 22);
  await tick(3);
  marks.click = n;
  await page.mouse.down();
  await tick(3);
  await page.mouse.up();
  await tick(80);
  fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify({ frames: n, width: take.width * take.scale, height: take.height * take.scale, marks }, null, 1));
  console.log(`✓ ${name}: ${n} klatek${errors.length ? ` – błędy strony: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

async function main() {
  const server = createWebServer({
    catalog: () => [], info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), currency: () => 'eur', level: async () => null, log: () => null,
    partners: { info: () => null, list: () => [], publicList: () => [EXAMPLE], row: (p) => p, dropLogo: () => null },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    if (process.argv.includes('--stills')) {
      const out = path.join(FILM, 'work', 'probe');
      fs.mkdirSync(out, { recursive: true });
      for (const [name, take] of Object.entries(TAKES)) {
        const { context, page, errors } = await open(browser, base, { ...take, scale: 1 });
        await page.screenshot({ path: path.join(out, `s9-${name}.png`) });
        await page.screenshot({ path: path.join(out, `s9-${name}-full.png`), fullPage: true });
        console.log(name, errors.length ? `errors: ${errors.join(' | ')}` : 'ok');
        await context.close();
      }
      return;
    }
    const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    for (const name of names.length ? names : Object.keys(TAKES)) await record(browser, base, name);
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
