'use strict';

/**
 * The animated banners of #🔥 oferty-dnia on the Hammer Launcher server (src/features/offersboard.js): looping GIFs –
 * Discord animates a GIF shown in a card, nothing else in a card moves. The brand's look (the dark warm background,
 * gold, embers) like assets/banners-launcher/*.png, turned up („jeszcze bardziej dowalony … pro i z aurą” – the owner,
 * 18 December): aurora ribbons drifting through the background, soft bokeh lights, two sets of god rays turning in
 * opposite directions behind the młotek coin, a breathing aura with shock-wave rings, lights orbiting the coin (behind
 * and in front of it), the coin flipping and landing with a flash and a burst of sparks, a specular sweep and a glint on
 * its face, a gold metal title with a bevel, an outline, a pulsing glow, a shine and an anamorphic flare, a light running
 * round the whole frame and along the bottom line, and rising embers with trails. Everything is a function of the
 * loop's phase t ∈ [0, 1), so the last frame flows into the first.
 *
 *   node tools/render-offer-banners.js                 → assets/banners-launcher/offers-day.gif, offers-new.gif, offers-sale.gif, offers-limited.gif
 *   node tools/render-offer-banners.js day             → just that one
 *   node tools/render-offer-banners.js day --frames D  → also keeps the PNG frames in D (to look at them)
 *
 * Needs Playwright with Chromium (`require('playwright')`), ffmpeg (palettegen / paletteuse) and gifsicle (`apt-get install
 * gifsicle` – its lossy LZW takes about half the bytes off a banner whose rays and aurora move in every frame). Each GIF
 * must stay under MAX_BYTES – the script fails otherwise (every board and announcement uploads it again; Discord takes
 * 10 MB, but a lighter picture starts moving sooner on a phone).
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
const FPS = 20;
const SECONDS = 3;
const MAX_BYTES = 4 * 1024 * 1024;
const LOSSY = 35; // gifsicle --lossy: higher = smaller and grainier

/**
 * The four banners: the title, the line under it (parts joined by a gold diamond), the badge on the coin and its
 * colours (hot = the badge's top, deep = its bottom), and the aurora's tint.
 */
const BANNERS = {
  day: { title: 'OFERTY DNIA', sub: ['CODZIENNIE COŚ TANIEJ', 'SKLEP W LAUNCHERZE'], badge: 'DZIŚ', hot: '#ff7a2f', deep: '#d9370f', aurora: ['255,150,40', '255,90,30', '255,200,90'] },
  new: { title: 'NOWA OFERTA', sub: ['ŚWIEŻO W SKLEPIE', 'HAMMER LAUNCHER'], badge: 'NOWE', hot: '#ffb02e', deep: '#e0620c', aurora: ['255,170,60', '255,120,40', '255,225,140'] },
  limited: { title: 'LIMITOWANE', sub: ['KTO ZDĄŻY, TEN MA', 'SKLEP W LAUNCHERZE'], badge: 'CZAS', hot: '#ff5a3c', deep: '#a3160c', aurora: ['255,120,50', '230,60,60', '255,205,110'] },
  sale: { title: 'PRZECENA', sub: ['TANIEJ W SKLEPIE', 'HAMMER LAUNCHER'], badge: '−%', hot: '#ff4d3a', deep: '#b3140c', aurora: ['255,110,40', '240,60,40', '255,190,90'] },
};

const dataUrl = (file, type) => `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
const font = (weight, subset) => dataUrl(path.join(FONT_DIR, `montserrat-${subset}-${weight}-normal.woff2`), 'font/woff2');

function pageHtml(spec) {
  const coin = dataUrl(path.join(ROOT, 'assets', 'emojis-launcher', 'mlotek.svg'), 'image/svg+xml');
  const mark = dataUrl(path.join(ROOT, 'assets', 'brand', 'logo-launcher-mark.png'), 'image/png');
  const fonts = [700, 800, 900].flatMap((w) => [
    { w, url: font(w, 'latin'), range: 'U+0000-00FF, U+2000-206F, U+2212, U+25C6' },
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
const CX = 152, CY = 140, COIN = 150; // the coin's middle and size
const LAND = 0.42; // the moment the flipping coin lands (flash, sparks, rings)

// A seeded random: the same lights in every frame and on every run.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const EMBERS = Array.from({ length: 64 }, () => ({ x: rnd() * W, ph: rnd(), loops: 1 + Math.floor(rnd() * 2), sway: 6 + rnd() * 18, sw: 1 + Math.floor(rnd() * 2), sp: rnd(), r: 1 + rnd() * 2.4, hot: rnd() }));
const BOKEH = Array.from({ length: 16 }, () => ({ x: 260 + rnd() * (W - 260), y: rnd() * H, r: 10 + rnd() * 30, ph: rnd(), ax: 10 + rnd() * 26, ay: 6 + rnd() * 12, a: 0.05 + rnd() * 0.07 }));
const SPARKS = Array.from({ length: 34 }, (_, i) => ({ ang: (i / 34) * TAU + (rnd() - 0.5) * 0.3, sp: 110 + rnd() * 190, r: 1 + rnd() * 1.8, life: 0.2 + rnd() * 0.22, hot: rnd() }));
const ORBIT = Array.from({ length: 14 }, (_, i) => ({ ph: i / 14 + rnd() * 0.02, r: 1.6 + rnd() * 1.8, ring: i % 2 }));
const STARS = [[880, 40, 14], [926, 88, 8], [640, 28, 9], [60, 34, 10], [770, 262, 7], [912, 236, 12], [500, 270, 6], [340, 22, 7], [452, 36, 5], [690, 214, 5]].map(([x, y, s], i) => ({ x, y, s, ph: i / 10, m: 1 + (i % 3) }));
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outBack = (x) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
const wave = (t, m = 1, ph = 0) => Math.sin(TAU * (m * t + ph));
const clamp = (x) => Math.max(0, Math.min(1, x));

function star(x, y, s, a, color) {
  g.save(); g.translate(x, y); g.globalAlpha = a; g.fillStyle = color; g.shadowColor = 'rgba(255,200,120,.95)'; g.shadowBlur = s * 1.1;
  g.beginPath(); g.moveTo(0, -s);
  g.bezierCurveTo(s * 0.08, -s * 0.4, s * 0.4, -s * 0.08, s, 0); g.bezierCurveTo(s * 0.4, s * 0.08, s * 0.08, s * 0.4, 0, s);
  g.bezierCurveTo(-s * 0.08, s * 0.4, -s * 0.4, s * 0.08, -s, 0); g.bezierCurveTo(-s * 0.4, -s * 0.08, -s * 0.08, -s * 0.4, 0, -s);
  g.fill(); g.restore();
}

const glow = (x, y, r, stops) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([o, c]) => rg.addColorStop(o, c)); g.fillStyle = rg; g.fillRect(0, 0, W, H); };

function background(t) {
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0a0705'); bg.addColorStop(0.55, '#120b07'); bg.addColorStop(1, '#2c1408');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  glow(W * 0.62, H * 0.3, W * 0.42, [[0, 'rgba(74,52,40,.85)'], [1, 'rgba(28,20,16,0)']]);
  glow(W * 0.14, H * 1.2, W * 0.48, [[0, 'rgba(255,150,58,.8)'], [0.42, 'rgba(234,98,18,.34)'], [1, 'rgba(0,0,0,0)']]);
  glow(W * 0.92, H * 1.18, W * 0.38, [[0, 'rgba(234,98,18,.6)'], [1, 'rgba(0,0,0,0)']]);
  // aurora ribbons: three soft bands of light waving through the background (whole waves per loop – seamless)
  g.save(); g.globalCompositeOperation = 'lighter'; g.filter = 'blur(16px)'; g.lineCap = 'round';
  SPEC.aurora.forEach((rgb, k) => {
    const base = H * (0.3 + k * 0.2);
    g.beginPath();
    for (let x = -40; x <= W + 40; x += 16) {
      const y = base + 26 * Math.sin(x / (150 + k * 40) + TAU * t * (k % 2 ? -1 : 1) + k * 1.7) + 12 * Math.sin(x / 61 - TAU * t * 2 + k);
      if (x === -40) g.moveTo(x, y); else g.lineTo(x, y);
    }
    const band = g.createLinearGradient(0, 0, W, 0);
    band.addColorStop(0, 'rgba(' + rgb + ',0)'); band.addColorStop(0.3, 'rgba(' + rgb + ',' + (0.2 + 0.08 * wave(t, 1, k / 3)).toFixed(3) + ')');
    band.addColorStop(0.7, 'rgba(' + rgb + ',' + (0.14 + 0.08 * wave(t, 1, 0.5 + k / 3)).toFixed(3) + ')'); band.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.strokeStyle = band; g.lineWidth = 34 - k * 6; g.stroke();
  });
  g.restore();
  // the faint grid of the static banners
  g.save(); g.globalAlpha = 0.05; g.strokeStyle = '#fff'; g.lineWidth = 1;
  for (let x = 0.5; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0.5; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.restore();
  // bokeh: big soft lights floating gently (each on its own small loop)
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const b of BOKEH) {
    const x = b.x + b.ax * wave(t, 1, b.ph), y = b.y + b.ay * wave(t, 1, b.ph + 0.25);
    const a = b.a * (0.7 + 0.3 * wave(t, 2, b.ph));
    const rg = g.createRadialGradient(x, y, b.r * 0.55, x, y, b.r);
    rg.addColorStop(0, 'rgba(255,200,130,' + a.toFixed(3) + ')'); rg.addColorStop(0.85, 'rgba(255,170,90,' + (a * 0.8).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, b.r, 0, TAU); g.fill();
  }
  g.restore();
  const fade = g.createRadialGradient(W * 0.55, H * 0.45, H * 0.3, W * 0.55, H * 0.45, W * 0.62); fade.addColorStop(0, 'rgba(11,8,6,0)'); fade.addColorStop(1, 'rgba(11,8,6,.85)');
  g.fillStyle = fade; g.fillRect(0, 0, W, H);
}

/** Two sets of god rays turning in opposite directions (one ray-step each per loop – the same picture at the end). */
function rays(t) {
  g.save(); g.translate(CX, CY); g.globalCompositeOperation = 'lighter';
  const pulse = 0.85 + 0.15 * wave(t, 2, 0.1);
  for (const [count, len, width, alpha, dir] of [[16, 360, 20, 0.2, 1], [10, 250, 30, 0.13, -1]]) {
    g.save(); g.rotate(dir * (TAU / count) * t);
    for (let i = 0; i < count; i += 1) {
      g.rotate(TAU / count);
      const l = len * (i % 2 ? 0.72 : 1) * pulse;
      const ray = g.createLinearGradient(0, 0, 0, -l); ray.addColorStop(0, 'rgba(255,205,120,' + alpha + ')'); ray.addColorStop(0.55, 'rgba(255,170,80,' + (alpha * 0.4).toFixed(3) + ')'); ray.addColorStop(1, 'rgba(255,160,70,0)');
      g.fillStyle = ray; g.beginPath(); g.moveTo(-width / 2, 0); g.lineTo(-1.5, -l); g.lineTo(1.5, -l); g.lineTo(width / 2, 0); g.closePath(); g.fill();
    }
    g.restore();
  }
  g.restore();
}

/** The aura: a breathing glow, a flash when the coin lands and two shock-wave rings a loop. */
function aura(t) {
  const pulse = 0.5 + 0.5 * wave(t, 2, 0.15);
  g.save(); g.globalCompositeOperation = 'lighter';
  const rg = g.createRadialGradient(CX, CY, 20, CX, CY, 150 + 26 * pulse);
  rg.addColorStop(0, 'rgba(255,214,120,' + (0.5 + 0.2 * pulse).toFixed(3) + ')'); rg.addColorStop(0.4, 'rgba(255,150,50,' + (0.24 + 0.1 * pulse).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(255,110,30,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(CX, CY, 180, 0, TAU); g.fill();
  const since = t - LAND;
  if (since >= 0 && since < 0.16) {
    const f = 1 - since / 0.16;
    glow(CX, CY, 260, [[0, 'rgba(255,245,215,' + (0.75 * f * f).toFixed(3) + ')'], [0.35, 'rgba(255,190,90,' + (0.35 * f).toFixed(3) + ')'], [1, 'rgba(255,150,60,0)']]);
  }
  for (const k of [0, 0.5]) {
    const q = (t - LAND + 1 + k) % 1;
    if (q > 0.6) continue;
    const p = q / 0.6, r = 80 + ease(p) * 260, a = Math.pow(1 - p, 2) * 0.6;
    g.lineWidth = 1 + 4 * (1 - p); g.strokeStyle = 'rgba(255,205,130,' + a.toFixed(3) + ')'; g.shadowColor = 'rgba(255,150,50,' + a.toFixed(3) + ')'; g.shadowBlur = 18;
    g.beginPath(); g.ellipse(CX, CY, r, r * 0.92, 0, 0, TAU); g.stroke();
  }
  g.restore();
}

/** Lights orbiting the coin on two tilted rings; back = the half behind the coin, drawn before it. */
function orbit(t, back) {
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [ring, rx, ry, tilt, speed] of [[0, 112, 30, -0.32, 1], [1, 96, 24, 0.5, -1]]) {
    if (back) {
      g.save(); g.translate(CX, CY); g.rotate(tilt); g.strokeStyle = 'rgba(255,200,120,.13)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.stroke(); g.restore();
    }
    for (const o of ORBIT.filter((x) => x.ring === ring)) {
      const a = TAU * (o.ph + speed * t);
      const depth = Math.sin(a);
      if ((depth < 0) !== back) continue;
      const lx = Math.cos(a) * rx, ly = Math.sin(a) * ry;
      const x = CX + lx * Math.cos(tilt) - ly * Math.sin(tilt), y = CY + lx * Math.sin(tilt) + ly * Math.cos(tilt);
      const s = o.r * (1 + 0.45 * depth), al = 0.55 + 0.45 * depth;
      g.fillStyle = 'rgba(255,236,190,' + Math.max(0.15, al).toFixed(3) + ')'; g.shadowColor = 'rgba(255,170,60,1)'; g.shadowBlur = 12;
      g.beginPath(); g.arc(x, y, Math.max(0.8, s), 0, TAU); g.fill();
    }
  }
  g.restore();
}

function coinAt(t) {
  // the coin jumps, flips twice and lands at LAND, then rests facing us, bobbing gently
  const fly = t < LAND ? t / LAND : 0;
  const ang = TAU * 2 * ease(fly);
  const sx = Math.cos(ang);
  const hop = t < LAND ? -26 * Math.sin(Math.PI * fly) : 0;
  const settle = t >= LAND && t < LAND + 0.12 ? 1 + 0.06 * Math.sin(((t - LAND) / 0.12) * Math.PI) : 1;
  const bob = 4 * wave(t, 1, 0.25);
  g.save(); g.translate(CX, CY + bob + hop); g.scale(settle, settle);
  g.shadowColor = 'rgba(255,150,40,.95)'; g.shadowBlur = 34;
  // the rim: a darker gold disc a little behind the face, so the coin has a thickness while it turns
  const edge = 8 * Math.sin(ang);
  g.fillStyle = '#9a5c07'; g.beginPath(); g.ellipse(edge, 0, Math.max(3, (Math.abs(sx) * COIN) / 2), COIN / 2, 0, 0, TAU); g.fill();
  g.shadowBlur = 0;
  g.save(); g.scale(Math.abs(sx) < 0.02 ? 0.02 : sx, 1); g.drawImage(coin, -COIN / 2, -COIN / 2, COIN, COIN); g.restore();
  if (sx < 0) { g.fillStyle = 'rgba(60,30,0,.28)'; g.beginPath(); g.ellipse(0, 0, (Math.abs(sx) * COIN) / 2, COIN / 2, 0, 0, TAU); g.fill(); }
  // a specular sweep across the resting face
  const p = (t - 0.6) / 0.22;
  if (p > 0 && p < 1) {
    g.save(); g.beginPath(); g.arc(0, 0, COIN / 2 - 2, 0, TAU); g.clip(); g.globalCompositeOperation = 'lighter';
    const x = -COIN + ease(p) * COIN * 2;
    g.translate(x, 0); g.rotate(0.5);
    const band = g.createLinearGradient(-26, 0, 26, 0); band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,250,230,.55)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band; g.fillRect(-26, -COIN, 52, COIN * 2); g.restore();
  }
  g.restore();
  // a glint on the rim after the sweep
  const gp = (t - 0.8) / 0.12;
  if (gp > 0 && gp < 1) star(CX + 44, CY + bob - 46, 16 * Math.sin(gp * Math.PI), 1, '#fffaf0');
}

/** The sparks that burst out when the coin lands: streaks flying outwards, falling a little, fading. */
function sparks(t) {
  const since = t - LAND;
  if (since < 0) return;
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  for (const s of SPARKS) {
    const q = since / s.life;
    if (q >= 1) continue;
    const at = (k) => { const d = s.sp * k * (1 - 0.35 * k); return [CX + Math.cos(s.ang) * d, CY + Math.sin(s.ang) * d * 0.85 + 70 * k * k]; };
    const [x1, y1] = at(q), [x0, y0] = at(Math.max(0, q - 0.12));
    const a = Math.pow(1 - q, 1.4);
    g.strokeStyle = 'rgba(' + (s.hot > 0.5 ? '255,222,160' : '255,168,70') + ',' + a.toFixed(3) + ')'; g.shadowColor = 'rgba(255,140,40,' + a.toFixed(3) + ')'; g.shadowBlur = 10;
    g.lineWidth = s.r * 1.6; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  g.restore();
}

function embers(t) {
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const e of EMBERS) {
    const p = (e.ph + e.loops * t) % 1;
    const y = H + 16 - p * (H + 50);
    const x = e.x + e.sway * wave(t, e.sw, e.sp);
    const a = Math.min(1, p * 5) * Math.min(1, (1 - p) * 2.2) * (0.55 + 0.45 * wave(t, 3, e.sp));
    const c = e.hot > 0.6 ? '255,226,160' : '255,170,70';
    // a short trail under the ember
    const tr = g.createLinearGradient(x, y, x, y + 14 + e.r * 4); tr.addColorStop(0, 'rgba(' + c + ',' + (0.45 * a).toFixed(3) + ')'); tr.addColorStop(1, 'rgba(' + c + ',0)');
    g.fillStyle = tr; g.fillRect(x - e.r * 0.5, y, e.r, 14 + e.r * 4);
    g.fillStyle = 'rgba(' + c + ',' + (0.9 * a).toFixed(3) + ')'; g.shadowColor = 'rgba(255,140,40,' + a.toFixed(3) + ')'; g.shadowBlur = 10;
    g.beginPath(); g.arc(x, y, e.r, 0, TAU); g.fill(); g.shadowBlur = 0;
  }
  g.restore();
}

function badge(text, t) {
  const pop = 1 + 0.08 * Math.max(0, wave(t, 2, 0.1));
  g.save(); g.translate(CX + 62, CY - 60); g.scale(pop, pop); g.rotate(-0.14 + 0.05 * wave(t, 1));
  // a halo of light behind the badge
  g.save(); g.globalCompositeOperation = 'lighter';
  const rg = g.createRadialGradient(0, 0, 10, 0, 0, 54); rg.addColorStop(0, 'rgba(255,120,40,.5)'); rg.addColorStop(1, 'rgba(255,80,20,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 54, 0, TAU); g.fill(); g.restore();
  g.shadowColor = 'rgba(255,90,20,.95)'; g.shadowBlur = 18;
  const pts = 16;
  g.beginPath();
  for (let i = 0; i < pts * 2; i += 1) { const r = i % 2 ? 27 : 35; const a = (i / (pts * 2)) * TAU; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
  const fill = g.createLinearGradient(0, -35, 0, 35); fill.addColorStop(0, SPEC.hot); fill.addColorStop(1, SPEC.deep);
  g.fillStyle = fill; g.fill(); g.shadowBlur = 0;
  g.lineWidth = 2.2; g.strokeStyle = 'rgba(255,236,200,.9)'; g.stroke();
  g.fillStyle = '#fff8ee'; g.font = '900 ' + (text.length > 3 ? 14 : 18) + 'px Montserrat'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(80,10,0,.6)'; g.shadowBlur = 4; g.shadowOffsetY = 1;
  g.fillText(text, 0, 1);
  g.restore();
}

function title(t) {
  const x = 300, y = 132;
  let size = 108;
  g.font = '900 ' + size + 'px Montserrat';
  while (g.measureText(SPEC.title).width > W - x - 36 && size > 60) { size -= 2; g.font = '900 ' + size + 'px Montserrat'; }
  const w = g.measureText(SPEC.title).width;
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.lineJoin = 'round';
  const pulse = 0.5 + 0.5 * wave(t, 1, 0.3);
  // the glow under the letters, breathing slowly
  g.save(); g.shadowColor = 'rgba(255,140,40,' + (0.55 + 0.3 * pulse).toFixed(3) + ')'; g.shadowBlur = 30 + 16 * pulse; g.fillStyle = 'rgba(255,170,80,.4)'; g.fillText(SPEC.title, x, y); g.restore();
  // a dark outline that gives the letters depth
  g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 14; g.shadowOffsetY = 8; g.lineWidth = 9; g.strokeStyle = '#2a1204'; g.strokeText(SPEC.title, x, y); g.restore();
  // gold metal: bright at the top, deep orange in the middle, a reflected light at the bottom
  const fill = g.createLinearGradient(0, y - size * 0.78, 0, y + 4);
  fill.addColorStop(0, '#fffdf6'); fill.addColorStop(0.3, '#ffeec4'); fill.addColorStop(0.52, '#ffc35e'); fill.addColorStop(0.78, '#ee8a1a'); fill.addColorStop(1, '#ffd88a');
  g.fillStyle = fill; g.fillText(SPEC.title, x, y);
  // the shine: a bright band sweeping across the letters, an anamorphic flare riding with it
  const p = (t - 0.5) / 0.4;
  if (p > 0 && p < 1) {
    const sx = x - 160 + ease(p) * (w + 320);
    const off = document.createElement('canvas'); off.width = W; off.height = H; const o = off.getContext('2d');
    o.font = g.font; o.textBaseline = 'alphabetic'; o.fillStyle = '#fff'; o.fillText(SPEC.title, x, y);
    o.globalCompositeOperation = 'source-in';
    const band = o.createLinearGradient(sx - 70, 0, sx + 70, 0); band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,.78)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = band; o.save(); o.translate(sx, y - size / 2); o.transform(1, 0, -0.35, 1, 0, 0); o.translate(-sx, -(y - size / 2)); o.fillRect(sx - 90, 0, 180, H); o.restore();
    g.save(); g.globalCompositeOperation = 'lighter'; g.drawImage(off, 0, 0);
    const fy = y - size * 0.36, fa = Math.sin(p * Math.PI);
    const flare = g.createLinearGradient(sx - 300, 0, sx + 300, 0); flare.addColorStop(0, 'rgba(255,200,140,0)'); flare.addColorStop(0.5, 'rgba(255,236,210,' + (0.85 * fa).toFixed(3) + ')'); flare.addColorStop(1, 'rgba(255,200,140,0)');
    g.fillStyle = flare; g.fillRect(sx - 300, fy - 1.5, 600, 3);
    glow(sx, fy, 60, [[0, 'rgba(255,240,215,' + (0.5 * fa).toFixed(3) + ')'], [1, 'rgba(255,190,110,0)']]);
    g.restore();
  }
  // the line under the title, letter-spaced gold, parts joined by a diamond
  g.save(); g.font = '800 17px Montserrat'; g.fillStyle = '#ffd3a2'; g.shadowColor = 'rgba(255,140,40,.65)'; g.shadowBlur = 9;
  let lx = x + 4; const ly = y + 42;
  SPEC.sub.forEach((part, i) => {
    if (i) {
      g.save(); g.fillStyle = '#ffb347'; g.translate(lx + 12, ly - 6); g.rotate(Math.PI / 4); g.fillRect(-3.5, -3.5, 7, 7); g.restore();
      lx += 28;
    }
    for (const ch of part) { g.fillText(ch, lx, ly); lx += g.measureText(ch).width + 3.2; }
  });
  g.restore();
  // a thin gold rule under it, lit in the middle
  const rule = g.createLinearGradient(x, 0, x + w, 0); rule.addColorStop(0, 'rgba(255,170,80,0)'); rule.addColorStop(0.15, 'rgba(255,170,80,.7)'); rule.addColorStop(0.5, 'rgba(255,230,180,.9)'); rule.addColorStop(0.85, 'rgba(255,170,80,.7)'); rule.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = rule; g.fillRect(x, y + 60, w, 1.5);
  return { x, y, w, size };
}

function pill() {
  const x = 22, y = 248, h = 34, label = ['HAMMER', ' LAUNCHER'];
  g.save(); g.font = '900 14px Montserrat';
  const tw = g.measureText(label.join('')).width + 14 * 0.08 * 15;
  const w = 14 + 26 + 8 + tw + 16;
  g.shadowColor = 'rgba(255,150,58,.55)'; g.shadowBlur = 16;
  g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fillStyle = 'rgba(12,8,5,.92)'; g.fill(); g.shadowBlur = 0;
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,150,58,.95)'; g.stroke();
  g.drawImage(mark, x + 9, y + 3, 28, 28);
  let lx = x + 44; g.textBaseline = 'middle';
  for (const [i, part] of label.entries()) {
    g.fillStyle = i ? '#ffc27e' : '#ffffff';
    for (const ch of part) { g.fillText(ch, lx, y + h / 2 + 1); lx += g.measureText(ch).width + 1.1; }
  }
  g.restore();
}

/** A gold frame with two lights running round it (a conic gradient turning once a loop). */
function frame(t) {
  g.save();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,170,80,.28)'; g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 14); g.stroke();
  const cg = g.createConicGradient(TAU * t - Math.PI / 2, W / 2, H / 2);
  for (const k of [0, 0.5]) {
    cg.addColorStop(k, 'rgba(255,240,210,.95)'); cg.addColorStop(k + 0.07, 'rgba(255,170,80,.0)'); if (k) cg.addColorStop(k - 0.001, 'rgba(255,170,80,0)');
  }
  cg.addColorStop(0.999, 'rgba(255,170,80,0)');
  g.globalCompositeOperation = 'lighter'; g.shadowColor = 'rgba(255,170,60,1)'; g.shadowBlur = 12;
  g.lineWidth = 3; g.strokeStyle = cg; g.beginPath(); g.roundRect(1.5, 1.5, W - 3, H - 3, 14); g.stroke();
  g.restore();
}

function bottomLine(t) {
  const y = H - 4;
  const base = g.createLinearGradient(0, 0, W, 0); base.addColorStop(0, 'rgba(255,150,58,0)'); base.addColorStop(0.3, 'rgba(255,150,58,.55)'); base.addColorStop(0.5, 'rgba(255,214,168,.65)'); base.addColorStop(0.7, 'rgba(255,150,58,.55)'); base.addColorStop(1, 'rgba(255,150,58,0)');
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
  for (const s of STARS) star(s.x, s.y, s.s, 0.25 + 0.65 * Math.abs(wave(t, s.m / 2, s.ph)), s.s > 10 ? '#fff' : '#ffcf9c');
  rays(t);
  aura(t);
  embers(t);
  orbit(t, true);
  coinAt(t);
  orbit(t, false);
  sparks(t);
  badge(SPEC.badge, t);
  title(t);
  vignette();
  pill();
  bottomLine(t);
  frame(t);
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

function gifsicle(args) {
  const run = spawnSync('gifsicle', args, { encoding: 'utf8' });
  if (run.error?.code === 'ENOENT') throw new Error('gifsicle is needed (apt-get install gifsicle).');
  if (run.status !== 0) throw new Error(`gifsicle: ${run.stderr || run.error?.message}`);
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
      const raw = path.join(dir, 'raw.gif');
      ffmpeg(['-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'), '-vf', 'palettegen=max_colors=255:stats_mode=diff:reserve_transparent=1', palette]);
      ffmpeg(['-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'), '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', raw]);
      gifsicle(['-O3', `--lossy=${LOSSY}`, raw, '-o', out]);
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

module.exports = { BANNERS, WIDTH, HEIGHT, FPS, SECONDS, MAX_BYTES, LOSSY, pageHtml };
