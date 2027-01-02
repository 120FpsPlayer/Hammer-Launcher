'use strict';

/**
 * Looks at every page of the launcher the way a tired player would, on the fake launcher of preview.js:
 *
 *   node scripts/check-look.js words [width] [height] [theme] [page …]   does every word stand out from what is behind it (WCAG contrast of the real picture)?
 *   node scripts/check-look.js fit [width] [height] [pl|en] [page …]     is a word cut off without „…”, does one stick out of its button, do two buttons lie over one another?
 *
 * Pages are named as in preview.js (Graj, Szafa, Sezon …); none named: all of them. A minute a round. Nothing to do with the tests: what it
 * prints is to be looked at (a word under a fading edge or on a switched-off button is meant to be pale).
 */

const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { mock, PAGE, openPage } = require('./preview');

const RENDERER = path.join(__dirname, '..', 'src', 'renderer');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(RENDERER, ...p), 'utf8'));
const PAGES = ['Graj', 'Instancje', 'Mody', 'Światy', 'Galeria', 'Serwery', 'Mój serwer', 'Znajomi', 'Czat', 'Szafa', 'Sezon', 'Sklep', 'Katalog', 'Hammer+ i młotki', 'Przekuwanie', 'Optymalizacja', 'Ustawienia', 'Konsola'];
const DATA = {
  __capes: read('assets', 'capes', 'capes.json'), __cosmetics: read('assets', 'cosmetics', 'cosmetics.json'), __itemskins: read('assets', 'itemskins', 'itemskins.json').items,
  __styles: read('assets', 'styles', 'styles.json'), __effects: { effects: read('assets', 'effects', 'effects.json').effects, pictures: read('assets', 'effects', 'pictures.json') },
};

async function open(browser, width, height, settings) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('ERROR', e.message));
  for (const [name, data] of Object.entries(DATA)) await page.addInitScript(([k, v]) => (window[k] = v), [name, data]);
  await page.addInitScript(mock);
  await page.addInitScript((s) => window.hs.settings.set({ themeMotion: false, ...s }), settings);
  await page.goto(PAGE);
  await page.waitForSelector('#app:not(.booting)');
  await page.evaluate(() => window.__plus(true));
  return page;
}

/** Every word one can see: where it is (only what is not cut off), its colour and size. */
const WORDS = () => {
  const out = [];
  const visible = (el) => {
    if (!el.checkVisibility()) return false; // (a folded <details> has its places too)
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || +s.opacity < 0.35) return false;
    }
    return true;
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const t = n.data.trim();
    const el = n.parentElement;
    if (!t || !el || /^(SCRIPT|STYLE|TITLE)$/.test(el.tagName)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
    // (only what one can see of it: an ellipsis, a scrolled row, a folded box cut it off)
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const k = e.getBoundingClientRect();
      [left, top, right, bottom] = [Math.max(left, k.left), Math.max(top, k.top), Math.min(right, k.right), Math.min(bottom, k.bottom)];
    }
    const [w, h] = [right - left, bottom - top];
    if (w < 6 || h < Math.min(8, r.height * 0.7) || bottom < 0 || top > innerHeight || left > innerWidth || right < 0 || !visible(el)) continue;
    const s = getComputedStyle(el);
    if (s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text') continue; // (letters filled with a picture)
    const mid = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, left + w / 2)), Math.min(innerHeight - 1, Math.max(0, top + h / 2)));
    if (!mid || !(el.contains(mid) || (mid.contains(el) && !mid.matches('body,html,#app')) || mid.closest('button,a,label')?.contains(el))) continue;
    let o = 1;
    for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
    const cls = `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').slice(0, 2).join('.')}`;
    out.push({ t: t.slice(0, 60), x: left, y: top, w, h, c: s.color, o, size: parseFloat(s.fontSize), weight: +s.fontWeight, cls });
  }
  return out;
};

/** The contrast of each word with the picture behind it: its worst 12 points. */
const RATIOS = async ([png, words]) => {
  const im = new Image(); im.src = `data:image/png;base64,${png}`; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const lum = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
  return words.map((q) => {
    const m = /rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/.exec(q.c); if (!m) return null;
    const a = (m[4] === undefined ? 1 : +m[4]) * q.o; const x = Math.max(0, Math.round(q.x)), y = Math.max(0, Math.round(q.y)), w = Math.max(1, Math.min(c.width - x, Math.round(q.w))), h = Math.max(1, Math.min(c.height - y, Math.round(q.h)));
    const d = g.getImageData(x, y, w, h).data; const ratios = [];
    // (in strips of 12 points: the worst tenth of a word is what one cannot read)
    for (let sx = 0; sx < w; sx += 12) { let r = 0, gg = 0, b = 0, n = 0; for (let yy = 0; yy < h; yy++) for (let xx = sx; xx < Math.min(w, sx + 12); xx++) { const i = (yy * w + xx) * 4; r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } r /= n; gg /= n; b /= n; const back = lum(r, gg, b), fore = lum(m[1] * a + r * (1 - a), m[2] * a + gg * (1 - a), m[3] * a + b * (1 - a)); ratios.push((Math.max(back, fore) + 0.05) / (Math.min(back, fore) + 0.05)); }
    return { ...q, ratio: Math.min(...ratios) };
  }).filter(Boolean);
};

/** What is cut off, sticks out or lies under something else. */
const FITS = () => {
  const out = [];
  const seen = new Set();
  const parents = function* (el, end = null) {
    for (let e = el; e && e !== end; e = e.parentElement) yield e;
  };
  const shown = (el) => el.checkVisibility({ visibilityProperty: true }) && [...parents(el)].every((e) => +getComputedStyle(e).opacity >= 0.1);
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').slice(0, 3).join('.')}`;
  const say = (what, el, t) => {
    const key = what + name(el) + t;
    if (seen.has(key)) return;
    seen.add(key);
    const r = el.getBoundingClientRect();
    out.push(`${what}  ${name(el)} @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)} „${t.slice(0, 50)}”`);
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const t = n.data.trim();
    const el = n.parentElement;
    if (!t || !el || /^(SCRIPT|STYLE|TITLE|OPTION)$/.test(el.tagName) || !shown(el)) continue;
    if (el.offsetWidth === 1 && el.offsetHeight === 1) continue; // (a heading for screen readers only)
    const range = document.createRange();
    range.selectNodeContents(n);
    const q = range.getBoundingClientRect();
    if (q.width < 2 || q.height < 4 || q.bottom < 0 || q.top > innerHeight) continue;
    if (q.right > innerWidth + 1 && [...parents(el)].every((e) => getComputedStyle(e).overflowX === 'visible')) say('OUT OF THE WINDOW', el, t);
    // cut off by the nearest box that hides what is too much and does not say so with „…”
    for (const e of parents(el, document.body)) {
      const s = getComputedStyle(e);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const k = e.getBoundingClientRect();
      const told = s.textOverflow === 'ellipsis' || s.webkitMaskImage?.includes('gradient') || e.closest('[class*=track]');
      if (['hidden', 'clip'].includes(s.overflowX) && q.right > k.right + 2 && q.left < k.right && !told) say('CUT ON THE RIGHT', el, t);
      if (['hidden', 'clip'].includes(s.overflowY) && !+s.webkitLineClamp && q.bottom > k.bottom + 3 && q.top < k.bottom) say('CUT BELOW', el, t);
      break;
    }
    // sticks out of its own button or tile
    const box = el.closest('button,.btn,.chip,.pill,.wd-tile,.card,.auto-set,.opt-stat');
    const k = box?.getBoundingClientRect();
    if (k && (q.right > k.right + 2 || q.left < k.left - 2) && getComputedStyle(el).textOverflow !== 'ellipsis' && [...parents(el, box)].every((e) => getComputedStyle(e).overflowX === 'visible')) say('STICKS OUT', el, t);
  }
  // two things one can press that lie over one another
  for (const e of document.querySelectorAll('button,a[href],select,label.switch')) {
    const r = e.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    if (r.width <= 4 || r.height <= 4 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || !shown(e)) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || e.contains(top) || top.contains(e) || top.closest('label')?.contains(e) || e.closest('label')?.contains(top)) continue;
    const scrolledAway = [...parents(e.parentElement)].some((p) => {
      const s = getComputedStyle(p);
      const k = p.getBoundingClientRect();
      return (s.overflowY !== 'visible' || s.overflowX !== 'visible') && (y > k.bottom || y < k.top || x > k.right || x < k.left);
    });
    if (!scrolledAway) say(`UNDER ${name(top)}`, e, e.textContent.trim() || e.title || e.getAttribute('aria-label') || '');
  }
  if (document.documentElement.scrollWidth > innerWidth) out.push(`THE PAGE IS ${document.documentElement.scrollWidth} WIDE`);
  return out;
};

async function words(browser, width, height, theme, pages) {
  const page = await open(browser, width, height, theme ? { theme } : {});
  const canvas = await browser.newPage();
  for (const name of pages) {
    await openPage(page, name);
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(WORDS);
    const style = await page.addStyleTag({ content: '*,*::before,*::after{color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important}' });
    const shot = (await page.screenshot({ animations: 'disabled' })).toString('base64');
    await style.evaluate((el) => el.remove());
    const all = await canvas.evaluate(RATIOS, [shot, seen]);
    const pale = all.filter((w) => w.ratio < (w.size >= 18 || (w.size >= 14 && w.weight >= 700) ? 2.4 : 3)).sort((a, b) => a.ratio - b.ratio);
    console.log(`== ${name}: ${all.length} words, ${pale.length} hard to read`);
    for (const w of pale.slice(0, 14)) console.log(`   ${w.ratio.toFixed(2)}  ${w.size}px ${Math.round(w.x)},${Math.round(w.y)}  ${w.cls}  „${w.t}”`);
  }
}

async function fit(browser, width, height, language, pages) {
  const page = await open(browser, width, height, language && language !== 'pl' ? { language } : {});
  for (const name of pages) {
    await openPage(page, name);
    await page.waitForTimeout(1800);
    const bad = await page.evaluate(FITS);
    console.log(`== ${name}: ${bad.length}`);
    for (const line of bad.slice(0, 14)) console.log(`   ${line}`);
  }
}

async function main() {
  const [what, width = 1506, height = 809, which = '', ...pages] = process.argv.slice(2);
  if (!['words', 'fit'].includes(what)) throw new Error('words or fit? (see the top of this file)');
  const browser = await chromium.launch();
  try {
    await (what === 'words' ? words : fit)(browser, Number(width), Number(height), which, pages.length ? pages : PAGES);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
