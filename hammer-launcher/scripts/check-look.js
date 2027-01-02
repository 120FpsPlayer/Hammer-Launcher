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
  const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const vis = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.35) return false; } return true; };
  for (let n; (n = walk.nextNode()); ) {
    const t = n.data.trim(); if (!t || !n.parentElement || /^(SCRIPT|STYLE|TITLE)$/.test(n.parentElement.tagName)) continue;
    const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); let L = q.left, T = q.top, Ri = q.right, B = q.bottom;
    // (only what one can see of it: an ellipsis, a scrolled row, a folded box cut it off)
    for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) { const st = getComputedStyle(e); if (st.overflowX !== 'visible' || st.overflowY !== 'visible') { const k = e.getBoundingClientRect(); L = Math.max(L, k.left); T = Math.max(T, k.top); Ri = Math.min(Ri, k.right); B = Math.min(B, k.bottom); } }
    const b = { left: L, top: T, right: Ri, bottom: B, width: Ri - L, height: B - T };
    if (b.width < 6 || b.height < Math.min(8, q.height * 0.7) || b.bottom < 0 || b.top > innerHeight || b.left > innerWidth || b.right < 0) continue;
    const el = n.parentElement, s = getComputedStyle(el); if (!vis(el)) continue;
    const mid = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, b.left + b.width / 2)), Math.min(innerHeight - 1, Math.max(0, b.top + b.height / 2)));
    if (!mid || !(el.contains(mid) || mid.contains(el) && !mid.matches('body,html,#app') || mid.closest('button,a,label')?.contains(el))) continue;
    let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
    const clip = s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text';
    if (clip) continue;
    out.push({ t: t.slice(0, 60), x: b.left, y: b.top, w: b.width, h: b.height, c: s.color, o, size: parseFloat(s.fontSize), weight: +s.fontWeight, cls: `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').slice(0, 2).join('.')}`, shadow: s.textShadow !== 'none' });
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
  const out = [], seen = new Set();
  const vis = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity < 0.1) return false; } return true; };
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ').slice(0, 3).join('.')}`;
  const say = (what, el, t) => { const k = what + name(el) + t; if (!seen.has(k)) { seen.add(k); const r = el.getBoundingClientRect(); out.push(`${what}  ${name(el)} @${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)} „${t.slice(0, 50)}”`); } };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const t = n.data.trim(); const el = n.parentElement; if (!t || !el || /^(SCRIPT|STYLE|TITLE|OPTION)$/.test(el.tagName) || !vis(el)) continue;
    const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (q.width < 2 || q.height < 4) continue;
    if (q.bottom < 0 || q.top > innerHeight) continue;
    if (q.right > innerWidth + 1 && ![...function* () { for (let e = el; e; e = e.parentElement) yield e; }()].some((e) => getComputedStyle(e).overflowX !== 'visible')) say('OUT OF THE WINDOW', el, t);
    // cut off by a box that does not scroll and does not say so with „…”
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const k = e.getBoundingClientRect();
      if (s.overflowX === 'hidden' || s.overflowX === 'clip') { if (q.right > k.right + 2 && q.left < k.right && s.textOverflow !== 'ellipsis' && !s.webkitMaskImage?.includes('gradient') && !e.closest('[class*=track]')) say('CUT ON THE RIGHT', el, t); }
      if ((s.overflowY === 'hidden' || s.overflowY === 'clip') && !+s.webkitLineClamp) { if (q.bottom > k.bottom + 3 && q.top < k.bottom) say('CUT BELOW', el, t); }
      break;
    }
    // sticks out of its own button / tile
    const box = el.closest('button,.btn,.chip,.pill,.wd-tile,.card,.auto-set,.opt-stat'); if (box && box !== document.body) { const k = box.getBoundingClientRect(); if (q.right > k.right + 2 || q.left < k.left - 2) { const s = getComputedStyle(el); if (s.textOverflow !== 'ellipsis' && ![...function* () { for (let e = el; e && e !== box; e = e.parentElement) yield e; }()].some((e) => getComputedStyle(e).overflowX !== 'visible')) say('STICKS OUT', el, t); } }
  }
  // two things one can press that lie over one another
  const hot = [...document.querySelectorAll('button,a[href],input,select,label.switch')].filter((e) => vis(e)).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 4 && r.height > 4 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0);
  for (const [e, r] of hot) { const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue; const top = document.elementFromPoint(x, y); if (!top || e.contains(top) || top.contains(e) || top.closest('label')?.contains(e) || e.closest('label')?.contains(top)) continue; let clipped = false; for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.overflowY !== 'visible' || s.overflowX !== 'visible') { const k = p.getBoundingClientRect(); if (y > k.bottom || y < k.top || x > k.right || x < k.left) clipped = true; } } if (!clipped && e.tagName !== 'INPUT') say(`UNDER ${name(top)}`, e, e.textContent.trim() || e.title || e.getAttribute('aria-label') || ''); }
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
