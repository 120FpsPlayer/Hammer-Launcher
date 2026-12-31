'use strict';

/**
 * Small pictures of every thing a code, a giveaway or a contest can give (/admin → „Kody”, „Konkursy”):
 * web/public/assets/launcher/rzeczy/<kind>-<id>.webp – made from the launcher's own pictures
 * (hammer-launcher/src/renderer/assets), an emote, a way of walking and a pose as Hammer Bot really doing it (js/emotefigure.js, the same frame as on
 * the Sklep's tiles). Capes and titles have their pictures already (cape-<id>.png, styl/title_*.webp). The seasons'
 * things of every kind have a big picture in the launcher (assets/season/<kind>-<id>.webp – hammer-client/tools/
 * season_pictures.py): here it is made smaller.
 *
 *   node tools/render-things.js            (Playwright's Chromium; about half a minute)
 *   node tools/render-things.js --season   (only the seasons' things)
 *   node tools/render-things.js --missing  (only what has no picture yet)
 *
 * Run it after a new cosmetic, item skin, entrance, walk, pose, graffiti or emote – test/code-things.test.js says which are missing.
 */

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

process.env.BOT_PROFILE = 'launcher';
const shop = require('../src/web/shop');

const LAUNCHER = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer');
const OUT = path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', 'rzeczy');
const SIZE = 128;
const SEASON_SIZE = 192;
const BACK = ['wings', 'back']; // seen from behind, as in the launcher (views/shop.js BACK_PICS)
const ITEM_SKINS = ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod'];
const BIG = ['elytra', 'boat', 'horse']; // smooth pictures; the elytra's is a film like a moving item skin

/** Where the launcher keeps the picture of a thing – null: drawn (an emote) or on the website already (a cape, a title). */
function source({ kind, id, season }) {
  if (season) return `assets/season/${kind}-${id}.webp`; // (the ids of a season's things repeat between slots)
  if (['cape', 'title', 'emote', 'walk', 'pose'].includes(kind)) return null;
  if (kind === 'spray') return `assets/sprays/${id}.png`;
  if (kind === 'entrance') return `assets/entrances/${id}.png`;
  if (ITEM_SKINS.includes(kind)) return `assets/itemskins/${id}.png`;
  if (kind === 'elytra') return `assets/elytra/${id}.webp`;
  if (BIG.includes(kind)) return `assets/rides/${id}.webp`;
  return `assets/cosmetics/${id}-${BACK.includes(kind) ? 'back' : 'front'}.png`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const things = shop.BUILT_IN.filter((e) => e.season || (!process.argv.includes('--season') && !['sky', 'cape', 'title'].includes(e.kind)))
    .filter((e) => !process.argv.includes('--missing') || !fs.existsSync(path.join(OUT, `${e.kind}-${e.id}.webp`)));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  page.on('pageerror', (err) => console.error('page:', err.message));
  // an empty page with only what emotefigure.js needs: HS.h
  await page.setContent('<!doctype html><meta charset="utf-8"><title>things</title>');
  await page.evaluate(() => {
    window.HS = {
      h(tag, props, ...kids) {
        const [name, ...classes] = tag.split('.');
        const el = document.createElement(name);
        el.className = classes.join(' ');
        for (const [k, v] of Object.entries(props ?? {})) if (typeof v !== 'object') el.setAttribute(k, v);
        el.append(...kids.flat().filter((x) => x instanceof Node));
        return el;
      },
    };
  });
  for (const file of ['assets/emotes/rigs.js', 'assets/emotes/moves.js', 'assets/emotes/hammer-bot.js', 'js/emotefigure.js']) await page.addScriptTag({ path: path.join(LAUNCHER, file) });

  let total = 0;
  let made = 0;
  for (const e of things) {
    const file = source(e);
    if (e.season && file && !fs.existsSync(path.join(LAUNCHER, file))) {
      console.warn(`${e.key}: no picture in the launcher yet`);
      continue;
    }
    const src = file ? `data:image/${path.extname(file).slice(1)};base64,${fs.readFileSync(path.join(LAUNCHER, file)).toString('base64')}` : null;
    const url = await page.evaluate(
      async ({ src, id, kind, SIZE, skin, season }) => {
        const out = document.createElement('canvas');
        out.width = out.height = SIZE;
        const g = out.getContext('2d');
        if (!src) {
          const pic = await window.HS.emoteFigure.still(id, { skin: { src: window.HS_HAMMER_BOT.src ?? window.HS_HAMMER_BOT, slim: false }, width: SIZE, height: SIZE, tall: 0.86, over: 0.03 });
          if (!pic) return null;
          g.drawImage(pic, 0, 0, SIZE, SIZE);
          return out.toDataURL('image/webp', 0.86);
        }
        const img = new Image();
        img.src = src;
        await img.decode();
        // a moving item skin is a strip of frames: the first one
        const w = skin || kind === 'elytra' ? img.naturalHeight : img.naturalWidth;
        const h = img.naturalHeight;
        if (skin || season || ['spray', 'entrance', 'elytra', 'boat', 'horse'].includes(kind)) {
          const k = Math.min(1, SIZE / Math.max(w, h));
          g.imageSmoothingQuality = 'high';
          g.drawImage(img, 0, 0, w, h, Math.round((SIZE - w * k) / 2), Math.round((SIZE - h * k) / 2), Math.round(w * k), Math.round(h * k));
          return out.toDataURL('image/webp', skin ? 1 : 0.84);
        }
        // a small pixel picture: the empty edge cut off, whole pixels, a square as big as it needs (the page makes it fit)
        const probe = document.createElement('canvas');
        probe.width = w;
        probe.height = h;
        const pg = probe.getContext('2d', { willReadFrequently: true });
        pg.drawImage(img, 0, 0);
        const px = pg.getImageData(0, 0, w, h).data;
        let [x0, y0, x1, y1] = [w, h, -1, -1];
        for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (px[(y * w + x) * 4 + 3] > 24) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        const cw = x1 - x0 + 1;
        const ch = y1 - y0 + 1;
        const k = Math.max(1, Math.round((SIZE - 8) / Math.max(cw, ch)));
        const side = Math.max(cw, ch) * k + 8;
        out.width = out.height = side;
        g.imageSmoothingEnabled = false;
        g.drawImage(probe, x0, y0, cw, ch, Math.round((side - cw * k) / 2), Math.round((side - ch * k) / 2), cw * k, ch * k);
        return out.toDataURL('image/webp', 1);
      },
      { src, id: e.id, kind: e.kind, SIZE: e.season ? SEASON_SIZE : SIZE, skin: !e.season && ITEM_SKINS.includes(e.kind), season: Boolean(e.season) },
    );
    if (!url) throw new Error(`no picture of ${e.key}`);
    const bytes = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, `${e.kind}-${e.id}.webp`), bytes);
    total += bytes.length;
    made += 1;
  }
  await browser.close();
  console.log(`${made} pictures, ${Math.round(total / 1024)} KB`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
