'use strict';
/**
 * TikTok #16: the launcher's real page Skórka → „Styl” (its own renderer with the preview's fake backend) in virtual time,
 * 60 pictures a second at 2×: the slot „Wejście” is clicked on frame 38, the entrance „Piorun” on frame 63.
 *   node rec-launcher16.js     → takes/clips/styl/0001.jpg … + takes/styl.json (the card's place, the pointer's way)
 */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = '/home/user/ironfront/hammer-launcher';
const { chromium } = require('playwright');
const { mock } = require(path.join(ROOT, 'scripts', 'preview.js'));
const A = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/renderer/assets', f), 'utf8'));
const out = path.join(__dirname, 'takes', 'clips', 'styl');
const FRAMES = 112, CLICK1 = 38, CLICK2 = 63;
const step = (dt) => {
  const seen = (window.__vt ??= new WeakMap());
  for (const a of document.getAnimations()) {
    let t = seen.get(a);
    try {
      if (t === undefined) { t = a.currentTime ?? 0; a.pause(); } else t += dt;
      seen.set(a, t);
      const end = a.effect?.getComputedTiming().endTime;
      if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t;
    } catch { /* gone */ }
  }
};
(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.addInitScript((x) => { window.__capes = x[0]; window.__cosmetics = x[1]; window.__itemskins = x[2]; window.__styles = x[3]; }, [A('capes/capes.json').capes ?? A('capes/capes.json'), A('cosmetics/cosmetics.json'), A('itemskins/itemskins.json').items, A('styles/styles.json')]);
  await page.addInitScript(mock);
  await page.clock.install();
  await page.goto('file://' + ROOT + '/src/renderer/index.html');
  const settle = async (ms) => { for (let t = 0; t < ms; t += 50) { await page.clock.runFor(50); await page.evaluate(step, 50); } };
  await settle(3000);
  await page.waitForSelector('#app:not(.booting)', { timeout: 8000 });
  await page.evaluate(() => window.__plus(true));
  await page.addStyleTag({ content: '#toasts,.version-tag{display:none !important}' });
  await page.evaluate(() => HS.skinUi.open('effects', 'title'));
  await settle(1500);
  await page.waitForSelector('.wd-place[data-slot="entrance"]');
  const box = async (sel) => page.locator(sel).first().boundingBox();
  const mid = (r) => [r.x + r.width / 2, r.y + r.height / 2];
  const card = await box('.wd-panel');
  const slot = mid(await box('.wd-place[data-slot="entrance"]'));
  let at = [card.x + card.width * 0.82, card.y + card.height * 0.86], from = at, goal = slot, f0 = 6, f1 = CLICK1 - 3;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const track = [];
  for (let f = 0; f < FRAMES; f++) {
    const u = ease(Math.min(1, Math.max(0, (f - f0) / (f1 - f0))));
    at = [from[0] + (goal[0] - from[0]) * u, from[1] + (goal[1] - from[1]) * u];
    await page.mouse.move(at[0], at[1]);
    if (f === CLICK1 || f === CLICK2) await page.mouse.down();
    if (f === CLICK1 + 2 || f === CLICK2 + 2) await page.mouse.up();
    if (f === CLICK1 + 4) {
      await page.clock.runFor(16);
      from = at; goal = mid(await box('.wd-tile[data-thing="entrance/entrance_lightning"]')); f0 = CLICK1 + 5; f1 = CLICK2 - 2;
    }
    await page.clock.runFor(f % 3 ? 17 : 16);
    await page.evaluate(step, 1000 / 60);
    await page.screenshot({ path: path.join(out, `${String(f + 1).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
    track.push(at.map((v) => Math.round(v * 10) / 10));
  }
  fs.writeFileSync(path.join(__dirname, 'takes', 'styl.json'), JSON.stringify({ card, track, clicks: [CLICK1, CLICK2] }));
  console.log('card', card, 'slot', slot);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
