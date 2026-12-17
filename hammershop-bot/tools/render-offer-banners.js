'use strict';

/**
 * The animated banners of #🔥 oferty-dnia on the Hammer Launcher server (src/features/offersboard.js): looping GIFs –
 * Discord animates a GIF shown in a card, nothing else in a card moves. The brand's look (the dark warm background,
 * gold, embers) like assets/banners-launcher/*.png, with motion: embers rising, stars twinkling, a light drifting across
 * the background, a shine sweeping over the title, the młotek coin turning once in a gold halo of slowly turning rays and
 * a light running along the bottom line. Everything is a function of the loop's phase, so the last frame flows into the
 * first.
 *
 *   node tools/render-offer-banners.js                 → assets/banners-launcher/offers-day.gif, offers-new.gif, offers-sale.gif
 *   node tools/render-offer-banners.js day             → just that one
 *   node tools/render-offer-banners.js day --frames D  → also keeps the PNG frames in D (to look at them)
 *
 * Needs Playwright with Chromium (`require('playwright')`) and ffmpeg (palettegen / paletteuse). Each GIF must stay under
 * MAX_BYTES – the script fails otherwise (every board and announcement uploads it again).
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'banners-launcher');
const FONT_DIR = path.join(path.dirname(require.resolve('@fontsource/montserrat/package.json')), 'files');

const WIDTH = 960;
const HEIGHT = 300;
const FPS = 15;
const SECONDS = 3;
const MAX_BYTES = 2 * 1024 * 1024;

/** The three banners: the title, the line under it and the badge on the coin. */
const BANNERS = {
  day: { title: 'OFERTY DNIA', sub: 'CODZIENNIE COŚ TANIEJ · SKLEP W LAUNCHERZE', badge: 'DZIŚ' },
  new: { title: 'NOWA OFERTA', sub: 'ŚWIEŻO W SKLEPIE HAMMER LAUNCHERA', badge: 'NOWE' },
  sale: { title: 'PRZECENA', sub: 'TANIEJ W SKLEPIE HAMMER LAUNCHERA', badge: '−%' },
};

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const font = (weight, subset) => dataUrl(path.join(FONT_DIR, `montserrat-${subset}-${weight}-normal.woff2`), 'font/woff2');

function pageHtml(spec) {
  const coin = dataUrl(path.join(ROOT, 'assets', 'emojis-launcher', 'mlotek.svg'), 'image/svg+xml');
  const mark = dataUrl(path.join(ROOT, 'assets', 'brand', 'logo-launcher-mark.png'), 'image/png');
  const fonts = [700, 800, 900].flatMap((w) => [
    { w, url: font(w, 'latin'), range: 'U+0000-00FF, U+2000-206F, U+2212' },
    { w, url: font(w, 'latin-ext'), range: 'U+0100-024F, U+1E00-1EFF' },
  ]);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#0b0806;overflow:hidden}canvas{display:block}
</style></head><body><canvas id="c" width="${WIDTH}" height="${HEIGHT}"></canvas><script>
const SPEC = ${JSON.stringify(spec)};
const FONTS = ${JSON.stringify(fonts)};
const W = ${WIDTH}, H = ${HEIGHT}, TAU = Math.PI * 2;
const cv = document.getElementById('c'); const g = cv.getContext('2d');
const coin = new Image(); coin.src = ${JSON.stringify(coin)};
const mark = new Image(); mark.src = ${JSON.stringify(mark)};

// A seeded random: the same embers in every frame and on every run.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const EMBERS = Array.from({ length: 46 }, () => ({ x: rnd() * W, ph: rnd(), loops: 1 + Math.floor(rnd() * 2), sway: 6 + rnd() * 16, sw: 1 + Math.floor(rnd() * 2), sp: rnd(), r: 1.1 + rnd() * 2.4, hot: rnd() }));
const STARS = [[868, 46, 15], [918, 92, 8], [610, 34, 9], [70, 40, 10], [760, 250, 7], [905, 228, 12], [470, 262, 6], [330, 30, 7]].map(([x, y, s], i) => ({ x, y, s, ph: i / 8, m: 1 + (i % 3) }));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const wave = (t, m = 1, ph = 0) => Math.sin(TAU * (m * t + ph));

function star(x, y, s, a, color) {
  g.save(); g.translate(x, y); g.globalAlpha = a; g.fillStyle = color; g.shadowColor = 'rgba(255,200,120,.9)'; g.shadowBlur = s * 0.9;
  g.beginPath(); g.moveTo(0, -s);
  g.bezierCurveTo(s * 0.08, -s * 0.4, s * 0.4, -s * 0.08, s, 0); g.bezierCurveTo(s * 0.4, s * 0.08, s * 0.08, s * 0.4, 0, s);
  g.bezierCurveTo(-s * 0.08, s * 0.4, -s * 0.4, s * 0.08, -s, 0); g.bezierCurveTo(-s * 0.4, -s * 0.08, -s * 0.08, -s * 0.4, 0, -s);
  g.fill(); g.restore();
}

function background(t) {
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0b0806'); bg.addColorStop(0.55, '#110b07'); bg.addColorStop(1, '#2a1509');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, stops) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([o, c]) => rg.addColorStop(o, c)); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  glow(W * 0.62, H * 0.3, W * 0.42, [[0, 'rgba(70,52,42,.85)'], [1, 'rgba(28,20,16,0)']]);
  glow(W * 0.16, H * 1.25, W * 0.46, [[0, 'rgba(255,150,58,.78)'], [0.42, 'rgba(234,98,18,.34)'], [1, 'rgba(0,0,0,0)']]);
  glow(W * 0.9, H * 1.2, W * 0.36, [[0, 'rgba(234,98,18,.55)'], [1, 'rgba(0,0,0,0)']]);
  // the faint grid of the static banners
  g.save(); g.globalAlpha = 0.06; g.strokeStyle = '#fff'; g.lineWidth = 1;
  for (let x = 0.5; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0.5; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.restore();
  const fade = g.createRadialGradient(W * 0.55, H * 0.45, H * 0.3, W * 0.55, H * 0.45, W * 0.62); fade.addColorStop(0, 'rgba(11,8,6,0)'); fade.addColorStop(1, 'rgba(11,8,6,.9)');
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
  // a soft beam of light drifting across the background in the first half of the loop, while the coin turns (off-screen
  // at both ends; a moving gradient costs the GIF the most bytes, so it rests in the second half)
  if (t < 0.55) {
    const bx = -320 + ease(t / 0.55) * (W + 640);
    g.save(); g.translate(bx, 0); g.rotate(0.32);
    const beam = g.createLinearGradient(-130, 0, 130, 0); beam.addColorStop(0, 'rgba(255,190,120,0)'); beam.addColorStop(0.5, 'rgba(255,190,120,.11)'); beam.addColorStop(1, 'rgba(255,190,120,0)');
    g.fillStyle = beam; g.fillRect(-130, -H, 260, H * 3); g.restore();
  }
}

function embers(t) {
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const e of EMBERS) {
    const p = (e.ph + e.loops * t) % 1;
    const y = H + 16 - p * (H + 50);
    const x = e.x + e.sway * wave(t, e.sw, e.sp);
    const a = Math.min(1, p * 5) * Math.min(1, (1 - p) * 2.2) * (0.55 + 0.45 * wave(t, 3, e.sp));
    const c = e.hot > 0.6 ? '255,226,160' : '255,170,70';
    g.fillStyle = 'rgba(' + c + ',' + (0.85 * a).toFixed(3) + ')'; g.shadowColor = 'rgba(255,140,40,' + a.toFixed(3) + ')'; g.shadowBlur = 10;
    g.beginPath(); g.arc(x, y, e.r, 0, TAU); g.fill();
  }
  g.restore();
}

function halo(cx, cy, t) {
  g.save(); g.translate(cx, cy);
  const pulse = 1;
  const rg = g.createRadialGradient(0, 0, 10, 0, 0, 118 * pulse); rg.addColorStop(0, 'rgba(255,196,90,.55)'); rg.addColorStop(0.45, 'rgba(255,140,40,.22)'); rg.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 130, 0, TAU); g.fill();
  // 12 rays turning one ray-step per loop – the same picture again at the loop's end
  g.rotate((TAU / 12) * t); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i += 1) {
    g.rotate(TAU / 12);
    const len = i % 2 ? 104 : 124;
    const ray = g.createLinearGradient(0, 0, 0, -len); ray.addColorStop(0, 'rgba(255,200,110,.30)'); ray.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = ray; g.beginPath(); g.moveTo(-9, 0); g.lineTo(0, -len); g.lineTo(9, 0); g.closePath(); g.fill();
  }
  g.restore();
}

function coinAt(cx, cy, size, t) {
  // a coin flip in the first half of the loop, then it rests facing us
  const turn = t < 0.5 ? ease(t / 0.5) : 0;
  const ang = TAU * turn;
  const sx = Math.cos(ang);
  const bob = 4 * wave(t, 1, 0.25);
  g.save(); g.translate(cx, cy + bob);
  g.shadowColor = 'rgba(255,150,40,.85)'; g.shadowBlur = 26;
  // the rim: a darker gold disc a little behind the face, so the coin has a thickness while it turns
  const edge = 7 * Math.sin(ang);
  g.fillStyle = '#9a5c07'; g.beginPath(); g.ellipse(edge, 0, Math.max(3, Math.abs(sx) * size / 2), size / 2, 0, 0, TAU); g.fill();
  g.shadowBlur = 0;
  g.save(); g.scale(Math.abs(sx) < 0.02 ? 0.02 : sx, 1); g.drawImage(coin, -size / 2, -size / 2, size, size); g.restore();
  if (sx < 0) { g.fillStyle = 'rgba(60,30,0,.25)'; g.beginPath(); g.ellipse(0, 0, Math.abs(sx) * size / 2, size / 2, 0, 0, TAU); g.fill(); }
  g.restore();
}

function badge(cx, cy, text, t) {
  const s = 1 + 0.06 * Math.max(0, wave(t, 2, 0.1));
  g.save(); g.translate(cx, cy); g.scale(s, s); g.rotate(-0.12);
  g.shadowColor = 'rgba(255,90,20,.9)'; g.shadowBlur = 16;
  const pts = 14;
  g.beginPath();
  for (let i = 0; i < pts * 2; i += 1) { const r = i % 2 ? 26 : 33; const a = (i / (pts * 2)) * TAU; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
  const fill = g.createLinearGradient(0, -33, 0, 33); fill.addColorStop(0, '#ff7a2f'); fill.addColorStop(1, '#d9370f');
  g.fillStyle = fill; g.fill(); g.shadowBlur = 0;
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,230,190,.85)'; g.stroke();
  g.fillStyle = '#fff8ee'; g.font = '900 ' + (text.length > 3 ? 14 : 17) + 'px Montserrat'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 0, 1);
  g.restore();
}

function title(t) {
  const x = 262, y = 128;
  let size = 104;
  g.font = '900 ' + size + 'px Montserrat';
  while (g.measureText(SPEC.title).width > W - x - 40 && size > 60) { size -= 2; g.font = '900 ' + size + 'px Montserrat'; }
  const w = g.measureText(SPEC.title).width;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // glow under the letters, breathing slowly
  g.save(); g.shadowColor = 'rgba(255,140,40,.62)'; g.shadowBlur = 30; g.fillStyle = 'rgba(255,170,80,.35)'; g.fillText(SPEC.title, x, y); g.restore();
  g.save(); g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 14; g.shadowOffsetY = 8;
  const fill = g.createLinearGradient(0, y - size * 0.8, 0, y + 6); fill.addColorStop(0, '#ffffff'); fill.addColorStop(0.42, '#fff1da'); fill.addColorStop(0.75, '#ffc978'); fill.addColorStop(1, '#f39a32');
  g.fillStyle = fill; g.fillText(SPEC.title, x, y); g.restore();
  // the shine: a bright band sweeping across the letters in the second half of the loop
  const p = (t - 0.5) / 0.42;
  if (p > 0 && p < 1) {
    g.save();
    const off = document.createElement('canvas'); off.width = W; off.height = H; const o = off.getContext('2d');
    o.font = g.font; o.textBaseline = 'alphabetic'; o.fillStyle = '#fff'; o.fillText(SPEC.title, x, y);
    o.globalCompositeOperation = 'source-in';
    const sx = x - 160 + ease(p) * (w + 320);
    const band = o.createLinearGradient(sx - 70, 0, sx + 70, 0); band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,.95)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = band; o.save(); o.translate(sx, y - size / 2); o.transform(1, 0, -0.35, 1, 0, 0); o.translate(-sx, -(y - size / 2)); o.fillRect(sx - 90, 0, 180, H); o.restore();
    g.globalCompositeOperation = 'lighter'; g.drawImage(off, 0, 0); g.restore();
  }
  // the line under the title, letter-spaced gold
  g.save(); g.font = '800 17px Montserrat'; g.fillStyle = '#ffcf9c'; g.shadowColor = 'rgba(255,140,40,.6)'; g.shadowBlur = 8;
  let sx = x + 4; const sy = y + 40;
  for (const ch of SPEC.sub) { g.fillText(ch, sx, sy); sx += g.measureText(ch).width + 3.2; }
  g.restore();
  return { x, y, w, size };
}

function pill() {
  const x = 22, y = 246, h = 34, label = ['HAMMER', ' LAUNCHER'];
  g.save(); g.font = '900 14px Montserrat';
  const tw = g.measureText(label.join('')).width + 14 * 0.08 * 15;
  const w = 14 + 26 + 8 + tw + 16;
  g.shadowColor = 'rgba(255,150,58,.45)'; g.shadowBlur = 14;
  g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fillStyle = 'rgba(12,8,5,.9)'; g.fill(); g.shadowBlur = 0;
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,150,58,.95)'; g.stroke();
  g.drawImage(mark, x + 9, y + 3, 28, 28);
  let lx = x + 44; g.textBaseline = 'middle';
  for (const [i, part] of label.entries()) {
    g.fillStyle = i ? '#ffc27e' : '#ffffff';
    for (const ch of part) { g.fillText(ch, lx, y + h / 2 + 1); lx += g.measureText(ch).width + 1.1; }
  }
  g.restore();
}

function bottomLine(t) {
  const y = H - 3;
  const base = g.createLinearGradient(0, 0, W, 0); base.addColorStop(0, 'rgba(255,150,58,0)'); base.addColorStop(0.3, 'rgba(255,150,58,.55)'); base.addColorStop(0.5, 'rgba(255,214,168,.6)'); base.addColorStop(0.7, 'rgba(255,150,58,.55)'); base.addColorStop(1, 'rgba(255,150,58,0)');
  g.fillStyle = base; g.fillRect(0, y, W, 3);
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const k of [-1, 0]) {
    const hx = (t + k) * (W + 240) + 120;
    const hl = g.createRadialGradient(hx, y + 1, 0, hx, y + 1, 120); hl.addColorStop(0, 'rgba(255,236,200,.95)'); hl.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = hl; g.fillRect(hx - 120, y - 10, 240, 13);
  }
  g.restore();
}

function vignette() {
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, W * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
}

window.draw = (t) => {
  g.clearRect(0, 0, W, H);
  background(t);
  for (const s of STARS) star(s.x, s.y, s.s, 0.25 + 0.6 * Math.abs(wave(t, s.m / 2, s.ph)), s.s > 10 ? '#fff' : '#ffcf9c');
  embers(t);
  halo(140, 128, t);
  coinAt(140, 128, 138, t);
  badge(196, 70, SPEC.badge, t);
  title(t);
  vignette();
  pill();
  bottomLine(t);
};

window.ready = (async () => {
  for (const f of FONTS) { const face = new FontFace('Montserrat', 'url(' + f.url + ')', { weight: String(f.w), unicodeRange: f.range }); document.fonts.add(await face.load()); }
  await Promise.all([coin, mark].map((img) => (img.complete && img.naturalWidth ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
  await document.fonts.ready;
  return true;
})();
</script></body></html>`;
}

function loadPlaywright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // the next place
    }
  }
  throw new Error('Playwright is needed to render the banners.');
}

function ffmpeg(args) {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg: ${run.stderr || run.error?.message}`);
}

async function main() {
  const args = process.argv.slice(2);
  const framesAt = args.includes('--frames') ? args[args.indexOf('--frames') + 1] : null;
  const only = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--frames');
  const keys = only ? [only] : Object.keys(BANNERS);
  for (const key of keys) if (!BANNERS[key]) throw new Error(`No banner „${key}” – ${Object.keys(BANNERS).join(', ')}.`);
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  try {
    for (const key of keys) {
      // a fresh page for each banner – its script declares the same constants again
      const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
      const dir = framesAt ? path.join(framesAt, key) : fs.mkdtempSync(path.join(os.tmpdir(), `offer-${key}-`));
      fs.mkdirSync(dir, { recursive: true });
      await page.setContent(pageHtml(BANNERS[key]), { waitUntil: 'load' });
      await page.evaluate(() => window.ready);
      const count = FPS * SECONDS;
      for (let i = 0; i < count; i += 1) {
        await page.evaluate((t) => window.draw(t), i / count);
        await page.locator('#c').screenshot({ path: path.join(dir, `f${String(i).padStart(3, '0')}.png`) });
      }
      const palette = path.join(dir, 'palette.png');
      const out = path.join(OUT, `offers-${key}.gif`);
      ffmpeg(['-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'), '-vf', 'palettegen=max_colors=200:stats_mode=diff:reserve_transparent=1', palette]);
      ffmpeg(['-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'), '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', '-loop', '0', out]);
      const bytes = fs.statSync(out).size;
      process.stdout.write(`offers-${key}.gif – ${(bytes / 1024).toFixed(0)} KB, ${count} klatek\n`);
      if (bytes > MAX_BYTES) throw new Error(`offers-${key}.gif is ${(bytes / 1048576).toFixed(2)} MB – more than ${MAX_BYTES / 1048576} MB.`);
      if (!framesAt) fs.rmSync(dir, { recursive: true, force: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { BANNERS, WIDTH, HEIGHT, FPS, SECONDS, MAX_BYTES, pageHtml };
