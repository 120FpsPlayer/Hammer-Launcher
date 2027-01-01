'use strict';
// The launcher for TikToks #22 and #23: its real pages in an upright window (1040×1849 at 1.5×), frame by frame at 60 fps with the camera of the
// site's clips (hammershop-bot/tools/record-launcher-clips.js).   node rec-launcher22.js [--fast] take …  → takes/launcher22/<take>/0001.jpg … + cams.json
// (--fast: 6 pictures a second at 1×, to look at)
const path = require('node:path'); const fs = require('node:fs');
const FAST = process.argv.includes('--fast'); const WIDE = process.argv.includes('--wide'); // --wide: 60 pictures of Graj for the monitor in the 3D room
const SIDE = process.argv.includes('--side'); // --side: a window that lies (the wings do not go behind the panel); the film cuts the figure out
process.env.REC_SIZE = WIDE ? '1600x900x1' : SIDE ? `1600x900x${FAST ? 1 : 2}` : FAST ? '1040x1849x1' : '1040x1849x1.5'; process.env.REC_FPS = WIDE ? '30' : FAST ? '10' : '60';
const T = require('../../hammershop-bot/tools/record-launcher-clips.js'); const { mock, PAGE } = require(path.join(T.LAUNCHER, 'scripts', 'preview.js'));
const [W, H] = SIDE ? [1600, 900] : [1040, 1849]; const thing = (k) => `.wd-panel [data-thing="${k}"]`;
const HERO = { wings: 'dragon', shirt: 'streetjacket', pants: 'streetcargo', shoes: 'highkicks', hat: 'headphones', pet: 'fox' };
const S1 = { wings: 's1phoenix', shirt: 's1apron', pants: 's1smith', shoes: 's1magma', hands: 's1lava', hat: 's1smith', pet: 's1phoenix', neck: 's1amulet' };
const go = (page, id) => page.evaluate((x) => HS.go(x), id);
/** Hammer+ on, and what his figure has on (as if picked in the Szafa). */
const plus = async (page, wears) => { await page.evaluate(() => window.__plus(true)); await page.evaluate((w) => { for (const [k, v] of Object.entries(w ?? {})) window.hs.plus.setCosmetic(k, v).catch((e) => console.warn(k, e.message)); }, wears); for (let i = 0; i < 6; i++) { await page.clock.runFor(100); await page.evaluate(() => 0); } await page.evaluate(() => HS.bus?.emit('looks')); };
const TAKES = {
  /** Graj: the figure in the forge, GRAJ clicked. */
  home: { page: 'home', wears: HERO, async run(page, r) { await r.wait(1.0); await r.click('.play-btn', { seconds: 0.4 }); await r.wait(0.6); } },
  /** Szafa: four pairs of wings, one after the other, on his own figure. */
  wings: { page: 'skin', wears: HERO, async before(page, r) { await page.locator('.wd-tab[data-tab="extras"]').click(); await page.locator('.wd-place[data-slot="wings"]').click(); await r.settle(600); await r.place(W * 0.62, H * 0.3); },
    async run(page, r) { for (const k of ['wings/angel', 'wings/phoenix', 'wings/galaxy', 'wings/dragon']) { await r.click(thing(k), { seconds: 0.18 }); await r.wait(0.24); } } },
  /** The same in a lying window (--side), where the whole width of the wings is seen beside the panel. */
  spread: { page: 'skin', wears: HERO, async before(page, r) { await TAKES.wings.before(page, r); await r.place(W * 0.7, H * 0.5); }, run: (page, r) => TAKES.wings.run(page, r) },
  /** Szafa: a boat, another one, then a horse (TikTok #26). */
  ride: { page: 'skin', wears: HERO, async before(page, r) { await page.locator('.wd-tab[data-tab="extras"]').click(); await page.locator('.wd-place[data-slot="boat"]').click(); await r.settle(600); await r.place(W * 0.62, H * 0.3); },
    async run(page, r) { const marks = [], pick = async (sel, wait) => { await r.click(page.locator(sel).first(), { seconds: 0.18 }); marks.push(r.frame); await r.wait(wait); }, one = (slot, k) => `.wd-panel [data-thing^="${slot}/"][data-thing*="${k}"]`;
      await r.wait(0.1); await pick(one('boat', 'duck'), 0.35); await pick(one('boat', 'pirate'), 0.35); await pick('.wd-place[data-slot="horse"]', 0.1); await pick(one('horse', 'pegasus'), 0.6); console.log('picked at', marks.join(' ')); } },
  /** Kreator peleryny: ready designs, a shape dragged across the cape. */
  cape: { page: 'skin', wears: HERO, async before(page, r) { await page.locator('.wd-tab[data-tab="capes"]').click(); await r.settle(400); await page.locator('.wd-panel', { hasText: 'Kreator' }).locator('text=Kreator').first().click(); await r.settle(900); await page.locator('.cdz-tab[data-tab="ready"]').click(); await r.settle(500); await r.place(W * 0.6, H * 0.55); },
    async run(page, r) { const t = page.locator('[data-ready]'); for (const n of [3, 7, 1]) { await r.click(t.nth(n), { seconds: 0.2 }); await r.wait(0.3); } await r.wait(0.3); } },
  /** Sezon 1. */
  season: { page: 'season', wears: S1, async before(page, r) { await page.evaluate(() => window.__season({ n: 1, level: 12, claimed: { free: [1, 3, 5, 8, 10], plus: [1, 2, 3, 4, 5, 6, 7, 8, 9] } })); await r.settle(900); },
    async run(page, r) { await r.wait(1.2); await r.click('.sn-all', { seconds: 0.4 }); await r.wait(2.4); } },
  /** Sezon 1, the last level: 29 → 30, and the reward (TikTok #28). */
  level: { page: 'season', wears: S1, async before(page, r) { const all = Array.from({ length: 29 }, (_, i) => i + 1); await page.evaluate((c) => window.__season({ n: 1, level: 29, xp: 960, claimed: { free: [...c], plus: [...c] } }), all); await r.settle(1600); },
    async run(page, r) { await r.wait(0.7); await page.evaluate(() => window.__season({ n: 1, level: 30, xp: 0 })); await r.wait(0.5); await r.click('.sn-all', { seconds: 0.3 }); console.log('claimed at', r.frame); await r.wait(1.2); } },
  /** Przekuwanie: a colour, a glow, specks – at once on the wings. */
  forge: { page: 'reforge', wears: HERO, async before(page, r) { await page.evaluate(() => { window.__plus(true, null); window.__wallet({ hammers: 1500 }); }); await r.settle(900); },
    async run(page, r) { await r.wait(0.25); await r.click('.rf-extra.x-color .swatch:nth-child(6)', { seconds: 0.25 }); await r.wait(0.35); await r.click('.rf-extra.x-glow .swatch:nth-child(5)', { seconds: 0.25 }); await r.wait(0.35); await r.click('.rf-speck[data-speck]:nth-child(3)', { seconds: 0.25 }); await r.wait(0.7); } },
  /** Więcej FPS: one click. */
  fps: { page: 'optimize', wears: HERO, async run(page, r) { await r.wait(0.3); await r.click('button[data-install="all"]', { seconds: 0.35 }); await r.wait(1.1); } },
};
(async () => {
  const names = WIDE ? ['home'] : process.argv.slice(2).filter((a) => !a.startsWith('--')); const b = await T.playwright().chromium.launch(); const version = JSON.parse(fs.readFileSync(path.join(T.LAUNCHER, 'package.json'), 'utf8')).version;
  for (const name of names.length ? names : Object.keys(TAKES)) {
    const t = WIDE ? { ...TAKES.home, run: (page, r) => r.wait(2) } : TAKES[name], dir = WIDE ? path.join(__dirname, 'work', 'story', 'screens', 'launcher') : path.join(__dirname, 'takes', FAST ? 'launcher22-look' : 'clips', FAST ? name : `l-${name}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); const at = Date.now();
    const { context, page, errors } = await T.open(b, mock, PAGE, version, { cursor: !WIDE }); const r = T.recorder(page, dir);
    await plus(page, t.wears); await page.addStyleTag({ content: '#toasts, .version-tag, .tb-by { display: none !important; }' }); await go(page, t.page); await r.settle(1500); await t.before?.(page, r); await r.settle(200); await t.run(page, r); await context.close();
    for (const f of fs.readdirSync(dir)) fs.renameSync(path.join(dir, f), path.join(dir, `${String(Number(f.slice(1, 6)) + 1).padStart(4, '0')}.jpg`));
    fs.writeFileSync(path.join(dir, 'cams.json'), JSON.stringify(r.cams)); console.log(name, r.frame, 'pictures', Math.round((Date.now() - at) / 1000), 's', errors.slice(0, 2).join(' | '));
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
