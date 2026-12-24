// „WEJŚCIE Z EFEKTEM” – the timeline of TikTok #16 (Hammer Client: the twelve entrances, the camera, the titles).
// 1080×1920, 60 fps, 15 bars of 100 frames (BEAT = 25 frames, 144 BPM half-time dubstep – audio16.py has the same grid)
// = 1500 frames = 25.0 s. Bar 0: the hook (frame 0 = the cover: the lightning over the player) – „TAK WCHODZI KAŻDY”: the
// player simply pops up; bar 1: the same place, the lightning; bars 2–6: ten entrances, half a bar each; bar 7: the
// digital fault, then the camera takes off; bar 8 the flight, bar 9 the strike on its way back; bar 10: eight titles
// over the name; bar 11: three players enter at once; bar 12: where it is picked (the launcher's real page); bars 13–14:
// the end card, whose last half second winds back into frame 0.
// Every game picture is a recording of Minecraft + Hammer Client (takes16.py on the slowed clock). Drawn here: the type,
// the plates, the lightning along the letters, the sparks, the pointer, the end card.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit } = E;
const BEAT = 25, BAR = 100;
export const TOTAL = 15 * BAR;
const COVER_OUT = 12, POP = 40, DROP = 100, GLITCH = 700, FLIGHT = 790, STRIKE = 900, TITLES = 1000, CREW = 1100, SHOP = 1200, CLICKS = [1238, 1263], END = 1300, LOOP = 1470;

// ───────────────────────────── colours: a storm at sunset ─────────────────────────────
const INK = '#060a18', ICE = '#dff4ff', SKY = '#7cc8ff', VOLT = '#3f8dff', GOLD = '#ffc65a', GOLD_HI = '#fff0c0', AMBER = '#ff8b2e';
const F_ICE = ['#ffffff', '#f2faff', '#8fd0ff'], F_GOLD = ['#fffdf0', '#ffe39a', '#ffa93c'];

// ───────────────────────────── footage ─────────────────────────────
const pad4 = (n) => String(n).padStart(4, '0');
const COUNTS = window.CLIP_COUNTS ?? {};
const MISSING = new Set();
const frame = (clip, i) => {
  if (!(COUNTS[clip] > 0)) { MISSING.add(clip); clip = COUNTS.bolt ? 'bolt' : 'plain'; }
  return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, COUNTS[clip] - 1) + 1)}.jpg`);
};
// per take: the clip frame its shot starts with, the row the 1080×1920 picture is cut from (the window is 2040 high),
// the zoom and what it is zoomed round
const C = await (await fetch('/render/timeline16.json')).json();
async function foot(ctx, clip, i, { scale = 1, dx = 0, dy = 0, alpha = 1, look = 'contrast(1.07) saturate(1.14)', y0 = null } = {}) {
  const c = C[clip] ?? {};
  const im = await frame(clip, i);
  const z = scale * (c.scale ?? 1), zy = c.zy ?? 960;
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = c.look ?? look;
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2 + dx, zy + dy);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -zy);
  ctx.drawImage(im, 0, y0 ?? c.y0 ?? 60, 1080, 1920, 0, 0, W, H);
  ctx.restore();
}
/** Darkens the top so the words stand out, and a little of the bottom. */
function shade(ctx, a = 0.62, h = 760, b = 0.5) {
  let g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(6,10,24,${a})`); g.addColorStop(0.55, `rgba(6,10,24,${a * 0.55})`); g.addColorStop(1, 'rgba(6,10,24,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  g = ctx.createLinearGradient(0, H - 560, 0, H);
  g.addColorStop(0, 'rgba(6,10,24,0)'); g.addColorStop(1, `rgba(6,10,24,${b})`);
  ctx.fillStyle = g; ctx.fillRect(0, H - 560, W, 560);
}

// ───────────────────────────── drawing helpers ─────────────────────────────
const FONT = (w, s) => `${w} ${s}px Montserrat, "Noto Color Emoji", sans-serif`;

/** A jagged bolt from a to b (additive, a white core in a blue glow). */
function bolt(ctx, x0, y0, x1, y1, seed, { width = 5, alpha = 1, jag = 0.16, color = '110,180,255' } = {}) {
  if (alpha <= 0.02) return;
  const n = 11, d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d, ny = (x1 - x0) / d;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [w, a, c] of [[width * 5, 0.16, color], [width * 2.3, 0.42, color], [width, 0.95, '240,250,255']]) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = i && i < n ? (hash(i * 3.17 + seed) - 0.5) * 2 * jag * d * Math.sin(Math.PI * t) ** 0.6 : 0;
      const x = lerp(x0, x1, t) + nx * k, y = lerp(y0, y1, t) + ny * k;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.lineWidth = w; ctx.strokeStyle = `rgba(${c},${a * alpha})`; ctx.stroke();
  }
  ctx.restore();
}

/**
 * The film's lettering: Montserrat 900 leaning forward like cut metal – a deep dark edge, a gradient face with a hard
 * horizon line through the middle, an electric glow behind it.
 */
function metal(ctx, str, x, y, { size = 170, fill = F_ICE, glow = 'rgba(70,150,255,.95)', maxWidth = 780, scale = 1, alpha = 1, skew = -0.14, track = -0.015, align = 'center', edge = INK, blur = 0.34, seed = 0, arc = 0 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return { size, width: 0 };
  ctx.save();
  ctx.font = FONT(900, size);
  ctx.letterSpacing = `${track * size}px`;
  let w = ctx.measureText(str).width;
  if (w > maxWidth) { size *= maxWidth / w; ctx.font = FONT(900, size); ctx.letterSpacing = `${track * size}px`; w = ctx.measureText(str).width; }
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.transform(1, 0, skew, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
  // the glow, twice: wide and near
  ctx.shadowColor = glow; ctx.shadowBlur = size * blur; ctx.lineWidth = size * 0.2; ctx.strokeStyle = edge;
  ctx.strokeText(str, 0, 0);
  ctx.shadowBlur = size * blur * 0.4; ctx.strokeText(str, 0, 0);
  ctx.shadowBlur = 0;
  // the block under it
  for (let q = 4; q >= 1; q--) ctx.strokeText(str, size * 0.012 * q, size * 0.022 * q);
  const g = ctx.createLinearGradient(0, -size * 0.74, 0, size * 0.03);
  g.addColorStop(0, fill[0]); g.addColorStop(0.5, fill[1]); g.addColorStop(0.52, fill[2]); g.addColorStop(1, fill[0]);
  ctx.fillStyle = g;
  ctx.fillText(str, 0, 0);
  ctx.lineWidth = size * 0.012; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.strokeText(str, 0, 0);
  ctx.restore();
  if (arc > 0) for (let k = 0; k < 3; k++) {
    const s = seed + k * 17.3, a = x - (w * scale) / 2 + hash(s) * w * scale, b = x - (w * scale) / 2 + hash(s + 1) * w * scale;
    bolt(ctx, a, y - size * scale * (0.1 + 0.7 * hash(s + 2)), b, y - size * scale * (0.1 + 0.7 * hash(s + 3)), s, { width: 2.4, alpha: arc * (0.4 + 0.6 * hash(s + 4)), jag: 0.2 });
  }
  return { size, width: w * scale };
}
/** Slams in at f0, leaves at `out`. */
function slam(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  const t = prog(f, f0, f0 + 7), e = ease.outExpo(t);
  let a = clamp((f - f0 + 1) / 2) * (o.alpha ?? 1), s = lerp(o.from ?? 2.2, 1, e), xx = x + (1 - e) * (o.slide ?? 0);
  if (o.out != null && f >= o.out - 4) { const u = prog(f, o.out - 4, o.out); a *= 1 - u; s *= 1 + 0.2 * u; }
  if (t < 1) for (let k = 2; k >= 1; k--) metal(ctx, str, x + (1 - ease.outExpo(clamp(t - k * 0.1))) * (o.slide ?? 0), y, { ...o, scale: lerp(o.from ?? 2.2, 1, ease.outExpo(clamp(t - k * 0.1))), alpha: a * 0.18, arc: 0 });
  metal(ctx, str, xx, y, { ...o, scale: s, alpha: a, seed: Math.floor(f / 2) + f0, arc: Math.max(o.arc ?? 0, 0.95 * Math.exp(-(f - f0) / 9)) });
}
/** Small wide-spaced words on a thin plate with cut corners. */
function plate(ctx, str, x, y, { size = 36, color = ICE, bg = 'rgba(6,12,30,.78)', line = SKY, alpha = 1, scale = 1, track = 0.06, maxWidth = 760, align = 'center', weight = 800 } = {}) {
  if (alpha <= 0.01) return 0;
  ctx.save();
  ctx.font = FONT(weight, size); ctx.letterSpacing = `${track * size}px`;
  let tw = ctx.measureText(str).width;
  const lim = maxWidth - size * 1.6;
  if (tw > lim) { size *= lim / tw; ctx.font = FONT(weight, size); ctx.letterSpacing = `${track * size}px`; tw = ctx.measureText(str).width; }
  const w = tw + size * 1.6, h = size * 1.75, c = h * 0.32;
  ctx.translate(align === 'left' ? x + (w * scale) / 2 : align === 'right' ? x - (w * scale) / 2 : x, y);
  ctx.scale(scale, scale); ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + c, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, h / 2 - c); ctx.lineTo(w / 2 - c, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(-w / 2, -h / 2 + c); ctx.closePath();
  ctx.fillStyle = bg; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 3; ctx.strokeStyle = line; ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(str, (track * size) / 2, size * 0.05);
  ctx.restore();
  return w * scale;
}
function plateIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return 0;
  const e = ease.outBack(prog(f, f0, f0 + 9), 1.8);
  return plate(ctx, str, x, y + (1 - e) * 22, { ...o, scale: (o.scale ?? 1) * lerp(0.7, 1, e), alpha: clamp((f - f0 + 1) / 3) * (o.out != null ? clamp((o.out - f) / 4) : 1) * (o.alpha ?? 1) });
}
const plus = (ctx, x, y, f, f0, o = {}) => plateIn(ctx, '👑 HAMMER+', x, y, f, f0, { size: 34, color: '#2a1500', bg: '#ffcf5e', line: '#fff3c8', weight: 900, track: 0.03, ...o });
const shopChip = (ctx, x, y, f, f0, o = {}) => plateIn(ctx, 'W SKLEPIE', x, y, f, f0, { size: 34, color: GOLD_HI, bg: 'rgba(40,22,4,.85)', line: GOLD, weight: 900, track: 0.05, ...o });

/** The line the game's chat shows when somebody joins (drawn in the film's own type). */
function joinLine(ctx, nick, x, y, { alpha = 1, size = 38 } = {}) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.font = FONT(700, size);
  const s = `${nick} dołączył do gry`, w = ctx.measureText(s).width + 44;
  ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.fillRect(x - w / 2, y - size * 0.95, w, size * 1.6);
  ctx.fillStyle = '#ffe95c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y - size * 0.12);
  ctx.restore();
}
/** Thin glowing frame corners that breathe – the film's own border on the montage. */
function corners(ctx, f, a = 0.8, color = SKY) {
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.shadowColor = VOLT; ctx.shadowBlur = 16;
  const m = 46, l = 92 + 10 * Math.sin(f * 0.11);
  for (const [x, y, sx, sy] of [[m, m + 60, 1, 1], [W - m, m + 60, -1, 1], [m, H - m - 60, 1, -1], [W - m, H - m - 60, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x + l * sx, y); ctx.lineTo(x, y); ctx.lineTo(x, y + l * sy); ctx.stroke(); }
  ctx.restore();
}
function pointer(ctx, x, y, s = 1, press = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s * (1 - 0.14 * press), s * (1 - 0.14 * press));
  ctx.beginPath(); for (const [a, b] of [[0, 0], [0, 46], [11, 35], [19, 53], [28, 49], [20, 32], [35, 32]]) ctx.lineTo(a, b); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 3.4; ctx.strokeStyle = '#0a0f1e'; ctx.stroke();
  ctx.restore();
}

// ───────────────────────────── the entrances ─────────────────────────────
// clip, name, number, in the Hammer+ set?, colours of the name, the colour of the sparks
const SHOW = [
  ['portal', 'PORTAL', 2, true, ['#ffffff', '#f3dcff', '#b06bff'], 'rgba(160,80,255,.95)', '190,120,255'],
  ['fireworks', 'FAJERWERKI', 3, true, ['#ffffff', '#fff2b8', '#ff7ab8'], 'rgba(255,90,170,.9)', '255,150,200'],
  ['confetti', 'DESZCZ KONFETTI', 4, true, ['#ffffff', '#fff7c0', '#5fe0ff'], 'rgba(255,190,60,.9)', '255,220,90'],
  ['hammer', 'UDERZENIE MŁOTA', 5, false, F_GOLD, 'rgba(255,140,30,.95)', '255,190,90'],
  ['meteor', 'METEOR', 6, false, ['#fffbe8', '#ffd08a', '#ff5a1f'], 'rgba(255,80,20,.95)', '255,140,60'],
  ['smoke', 'DYM NINJA', 7, false, ['#ffffff', '#e2e0ff', '#8c86ff'], 'rgba(90,70,220,.95)', '170,160,255'],
  ['beam', 'PROMIEŃ Z NIEBA', 8, false, F_GOLD, 'rgba(255,200,90,.95)', '255,230,150'],
  ['blossom', 'WIR PŁATKÓW', 9, false, ['#ffffff', '#ffe3f0', '#ff8fc0'], 'rgba(255,110,170,.9)', '255,170,210'],
  ['ice', 'LODOWY WYBUCH', 10, false, ['#ffffff', '#e8fbff', '#6fe0ff'], 'rgba(60,190,255,.95)', '170,235,255'],
  ['fire', 'SŁUP OGNIA', 11, false, ['#fffbe0', '#ffd45a', '#ff4a12'], 'rgba(255,90,10,.95)', '255,150,50'],
];
const TITLE_CLIPS = ['title_pvpking', 'title_legend', 'title_ninja', 'title_boss', 'title_dragonslayer', 'title_speedrunner', 'title_millionaire', 'title_nightowl'];

function nameBlock(ctx, f, f0, out, [, name, n, inPlus, fill, glow], arc = 0) {
  const words = name.split(' '), two = name.length > 11;
  ctx.save();
  plateIn(ctx, `${String(n).padStart(2, '0')} / 12`, 540, 268, f, f0 + 2, { size: 32, out });
  if (two) {
    const cut = words.length === 3 ? [`${words[0]}`, `${words[1]} ${words[2]}`] : words;
    slam(ctx, cut[0], 540, 430, f, f0, { size: 148, fill, glow, out, slide: -260, from: 1.25, arc });
    slam(ctx, cut[1], 540, 572, f, f0 + 2, { size: 148, fill, glow, out, slide: 260, from: 1.25, arc });
  } else slam(ctx, name, 540, 480, f, f0, { size: 176, fill, glow, out, from: 1.9, arc });
  (inPlus ? plus : shopChip)(ctx, 540, two ? 652 : 566, f, f0 + 7, { out });
  ctx.restore();
}

const win = E.makeWindow();
const STYL = await (await fetch('/takes/styl.json')).json();
const CARD = [640, 226, 518, 434]; // the part of the launcher's page the film shows (CSS px)

// ───────────────────────────── the shots ─────────────────────────────
function headline(ctx, f, a, k = 1) {
  metal(ctx, 'WEJŚCIE', 540, 470, { size: 218, fill: F_ICE, alpha: a, scale: k, seed: Math.floor(f / 2), arc: 0.9, maxWidth: 790 });
  metal(ctx, 'Z EFEKTEM', 540, 650, { size: 176, fill: F_GOLD, glow: 'rgba(255,140,40,.95)', alpha: a, scale: k, seed: Math.floor(f / 2) + 40, arc: 0.5, maxWidth: 790 });
  plate(ctx, '12 WEJŚĆ NA SERWER', 540, 268, { size: 40, alpha: a, scale: k });
}
async function coverShot(ctx, f) {
  await foot(ctx, 'bolt', C.bolt.strike + 1 + f * 0.9, { scale: 1.06 + 0.002 * f });
  shade(ctx, 0.72, 860);
}

async function draw(ctx, f, post) {
  E.hideAll3d();
  if (f < COVER_OUT) {                                             // the cover: the strike under the headline
    await coverShot(ctx, f);
    const u = prog(f, 2, COVER_OUT), e = ease.inCubic(u);
    headline(ctx, f, 1 - e, 1 + 0.5 * e);
    post.zoom = 1 + 0.16 * e; post.radial = 0.05 * e; post.split = 5 * e;
  } else if (f < DROP) {                                           // everybody's entrance: they just stand there
    const g = f - COVER_OUT;
    await foot(ctx, 'plain', C.plain.from + g, { scale: 1.02 + 0.0005 * g, look: 'saturate(.55) contrast(.96) brightness(.95)' });
    shade(ctx, 0.6, 760, 0.3);
    if (f < 90) {
      const a = clamp((f - 13) / 4);
      metal(ctx, 'TAK WCHODZI', 540, 420, { size: 116, fill: ['#ffffff', '#e8ecf2', '#a9b4c4'], glow: 'rgba(0,0,0,.6)', alpha: a, blur: 0.14 });
      metal(ctx, 'KAŻDY', 540, 545, { size: 132, fill: ['#ffffff', '#e8ecf2', '#a9b4c4'], glow: 'rgba(0,0,0,.6)', alpha: a, blur: 0.14 });
    }
    if (f >= POP) joinLine(ctx, 'NowyGracz', 540, 1290, { alpha: clamp((f - POP + 1) / 3) });
    if (f >= 60 && f < 92) { ctx.save(); ctx.font = FONT(700, 110); ctx.textAlign = 'center'; ctx.globalAlpha = clamp((f - 60) / 4); ctx.translate(760, 960 - 14 * ease.outCubic(prog(f, 60, 76))); ctx.rotate(0.12); ctx.fillText('🥱', 0, 0); ctx.restore(); }
    const r = prog(f, 56, 92);
    post.zoom = 1 + 0.14 * r * r; post.vig = 0.25 + 0.75 * r; post.shift = [noise(f * 0.9, 1) * 9 * r * r, noise(f * 0.9, 2) * 9 * r * r];
    post.fade = f >= 92 ? 0.12 : 1;
  } else if (f < 200) {                                            // the lightning
    const g = f - DROP;
    await foot(ctx, 'bolt', C.bolt.strike + g, { scale: 1.12 - 0.05 * ease.outExpo(prog(g, 0, 30)) + 0.0006 * g });
    shade(ctx, 0.5);
    slam(ctx, 'A TY TAK!', 540, 500, f, DROP, { size: 210, out: 146, arc: 0.7 });
    if (f >= 150) nameBlock(ctx, f, 150, 200, ['bolt', 'PIORUN', 1, true, F_ICE, 'rgba(70,150,255,.95)'], 0.6);
    E.sparks(ctx, f, DROP, 540, 1230, { n: 80, seed: 5, power: 1.2, color: '170,215,255', life: 40 });
    corners(ctx, f, 0.7 * prog(f, 120, 150));
    post.flash = 0.5 * hit(f, DROP, 3.2); post.flashColor = '#cfe6ff'; post.split = 14 * hit(f, DROP, 8); post.zoom = 1 + 0.12 * hit(f, DROP, 7) + 0.03 * hit(f, 150, 6);
    post.shift = [noise(f * 1.7, 3) * 26 * hit(f, DROP, 11), noise(f * 1.7, 4) * 26 * hit(f, DROP, 11)]; post.bloom = 0.35 + 0.5 * hit(f, DROP, 14);
  } else if (f < GLITCH) {                                         // ten more, half a bar each
    const k = Math.floor((f - 200) / 50), f0 = 200 + 50 * k, g = f - f0, s = SHOW[k], c = C[s[0]] ?? {};
    await foot(ctx, s[0], (c.from ?? 0) + g, { scale: 1.02 + 0.0011 * g });
    shade(ctx, 0.52);
    nameBlock(ctx, f, f0, null, s, 0);
    E.sparks(ctx, f, f0, 540, 1180, { n: 34, seed: 11 + k, power: 0.9, color: s[6], life: 30 });
    corners(ctx, f, 0.7, s[4][2]);
    const h = hit(f, f0, 4), dir = k % 2 ? 1 : -1;
    post.blur = k % 3 === 2 ? [0, 150 * h * (g < 5 ? 1 : 0)] : [170 * h * dir * (g < 5 ? 1 : 0), 0];
    post.shift = k % 3 === 2 ? [0, 120 * h] : [150 * h * dir, 0];
    post.flash = 0.26 * hit(f, f0, 2.4); post.flashColor = s[4][2]; post.zoom = 1 + 0.07 * h; post.split = 6 * h;
    if (c.boom != null) { const b = f0 + c.boom - (c.from ?? 0); post.shift = [noise(f * 1.8, 7) * 24 * hit(f, b, 8) + post.shift[0] * (f < b ? 1 : 0), noise(f * 1.8, 8) * 24 * hit(f, b, 8)]; post.zoom += 0.07 * hit(f, b, 6); }
  } else if (f < 750) {                                            // the digital fault
    const g = f - GLITCH, c = C.glitch ?? {};
    await foot(ctx, 'glitch', (c.from ?? 0) + g, { scale: 1.03 + 0.001 * g });
    shade(ctx, 0.52);
    nameBlock(ctx, f, GLITCH, null, ['glitch', 'CYFROWY BŁĄD', 12, false, ['#ffffff', '#d9fff4', '#22f0c0'], 'rgba(20,240,190,.9)'], 0);
    corners(ctx, f, 0.7, '#38ffd0');
    post.glitch = 0.9 * hit(f, GLITCH, 6) + (f > 738 ? 0.9 * prog(f, 738, 750) : 0) + (hash(Math.floor(f / 4)) > 0.8 ? 0.25 : 0); post.split = 9 * hit(f, GLITCH, 8) + 3;
  } else if (f < TITLES) {                                         // the camera's own flight, as the game does it
    // the clip's own strike falls on the drop. Before the camera leaves the eyes and after it is back in them the picture is
    // the look out of the eyes from the end of the clip (cut a little tighter: the game's own notice is outside); the few
    // pictures from inside the player's head are left out
    let i = C.flight.strike - (STRIKE - f) + 1;
    const eyes = i < 19 || i >= 187, out0 = STRIKE - C.flight.strike + 18, in0 = STRIKE - C.flight.strike + 186;
    if (i < 19) i = lerp(198, 242, prog(f, 750, out0));
    else if (i >= 187) i += 11;
    await foot(ctx, 'flight', i, eyes ? { scale: 1.07 + (f < STRIKE ? 0.1 * ease.inQuad(prog(f, 750, out0)) : 0.0006 * (f - in0)), y0: 82 } : {});
    if (f < out0) E.speedLines(ctx, f, { cy: 960, n: 34, alpha: 0.5 * prog(f, 770, out0), inner: 520, color: '190,220,255' });
    const rush = hit(f, out0, 4) + hit(f, in0, 5) + (f < out0 && f > out0 - 5 ? 0.5 * prog(f, out0 - 5, out0) : 0) + (f < in0 && f > in0 - 6 ? 0.7 * prog(f, in0 - 6, in0) : 0);
    shade(ctx, 0.42, 700, 0.35);
    if (f < 806) {
      slam(ctx, 'WCHODZISZ', 540, 400, f, 752, { size: 150, out: 804, from: 1.4 });
      slam(ctx, 'NA SERWER', 540, 540, f, 758, { size: 150, out: 804, from: 1.4 });
    } else if (f < STRIKE) {
      slam(ctx, 'KAMERA ROBI LOT', 540, 420, f, 812, { size: 128, out: 896, fill: F_GOLD, glow: 'rgba(255,150,50,.95)', from: 1.4 });
      plateIn(ctx, 'dookoła Twojej postaci', 540, 500, f, 822, { size: 36, out: 896 });
    } else if (f < 948) slam(ctx, 'BUM!', 540, 480, f, STRIKE, { size: 250, out: 944, arc: 0.8 });
    if (f >= 974) slam(ctx, 'I GRASZ!', 540, 470, f, 974, { size: 170, out: 1000, from: 1.5 });
    post.flash = 0.42 * hit(f, STRIKE, 3.2); post.flashColor = '#cfe6ff'; post.split = 12 * hit(f, STRIKE, 8); post.zoom = 1 + 0.08 * hit(f, STRIKE, 7);
    post.shift = [noise(f * 1.7, 5) * 24 * hit(f, STRIKE, 10), noise(f * 1.7, 6) * 24 * hit(f, STRIKE, 10)]; post.bloom = 0.35 + 0.4 * hit(f, STRIKE, 14);
    post.glitch = 0.9 * hit(f, 750, 4); post.radial = 0.14 * rush; post.zoom += 0.1 * rush;
  } else if (f < CREW) {                                           // the title over the name
    const k = Math.min(7, Math.floor((f - TITLES) / 12.5)), f0 = TITLES + 12.5 * k;
    await foot(ctx, TITLE_CLIPS[k], 2 + (f - f0), { scale: 1.05 + 0.0005 * (f - TITLES), y0: 100 });
    shade(ctx, 0.66, 620, 0.55);
    slam(ctx, '+ TYTUŁ', 540, 300, f, TITLES, { size: 150, fill: F_GOLD, glow: 'rgba(255,150,50,.95)', from: 1.8 });
    metal(ctx, 'NAD NICKIEM', 540, 400, { size: 92, alpha: prog(f, TITLES + 4, TITLES + 9), blur: 0.24 });
    plateIn(ctx, '20 w Sklepie · 8 do zdobycia', 470, 1190, f, TITLES + 20, { size: 40, maxWidth: 680 });
    post.zoom = 1 + 0.045 * hit(f, f0, 3); post.flash = 0.12 * hit(f, f0, 2); post.flashColor = GOLD; post.split = 4 * hit(f, f0, 3);
  } else if (f < SHOP) {                                           // three at once
    const c = C.crew ?? {};
    await foot(ctx, 'crew', (c.from ?? 0) + (f - CREW), { scale: 1.02 + 0.0004 * (f - CREW) });
    shade(ctx, 0.62, 760);
    slam(ctx, 'WCHODŹCIE', 540, 380, f, CREW, { size: 150, from: 1.6 });
    slam(ctx, 'CAŁĄ EKIPĄ', 540, 515, f, CREW + 12, { size: 140, fill: F_GOLD, glow: 'rgba(255,150,50,.95)', from: 1.6 });
    plateIn(ctx, 'widzą to gracze z Hammer Client', 540, 600, f, CREW + 30, { size: 36 });
    post.zoom = 1 + 0.08 * hit(f, CREW, 6); post.flash = 0.25 * hit(f, CREW, 3); post.flashColor = SKY; post.split = 8 * hit(f, CREW, 6);
  } else if (f < END) {                                            // where it is picked
    const g = f - SHOP;
    await foot(ctx, 'beam', 60 + g * 0.5, { scale: 1.25, look: 'blur(14px) brightness(.42) saturate(1.2)' });
    E.embers(ctx, f, { n: 34, seed: 3, alpha: 0.7, color: [120, 190, 255] });
    // (the page draws the shelf anew on a click and fades it in: those few dark pictures are left out)
    const im = await frame('styl', g >= 40 && g < 46 ? 46 : g === 65 ? 66 : g);
    const e = ease.outExpo(prog(f, SHOP, SHOP + 18)), w = 900, h = (w * CARD[3]) / CARD[2], cx = 540, cy = 860;
    const rot = [lerp(26, 3, e), lerp(-30, -7 + 4 * prog(f, SHOP, END), e), lerp(6, 0, e)];
    win.set(im, { w, h, pos: E.px(cx, cy + (1 - e) * 500, 0), rot, radius: 26, crop: [CARD[0] / 1180, CARD[1] / 900, CARD[2] / 1180, CARD[3] / 900], glowColor: VOLT, glowAlpha: 0.5, sweep: lerp(-0.3, 1.5, prog(f, SHOP + 10, SHOP + 50)), bright: 1.12 });
    E.draw3d(ctx);
    // the pointer follows the recording's own mouse, projected with the window
    const m = STYL.track[clamp(g, 0, STYL.track.length - 1)], v = new E.THREE.Vector3(((m[0] - CARD[0]) / CARD[2] - 0.5) * w, (0.5 - (m[1] - CARD[1]) / CARD[3]) * h, 2);
    v.applyEuler(win.group.rotation).add(win.group.position).project(E.camera);
    const mx = ((v.x + 1) / 2) * W, my = ((1 - v.y) / 2) * H;
    for (const c0 of CLICKS) { const u = prog(f, c0, c0 + 16); if (u > 0 && u < 1) { ctx.save(); ctx.globalAlpha = 1 - u; ctx.strokeStyle = GOLD; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(mx, my, 16 + 70 * ease.outCubic(u), 0, 7); ctx.stroke(); ctx.restore(); } }
    if (e > 0.8) pointer(ctx, mx, my, 1.5, Math.max(...CLICKS.map((c0) => hit(f, c0, 5))));
    slam(ctx, 'WYBIERASZ', 540, 330, f, SHOP, { size: 140, from: 1.5 });
    slam(ctx, 'W LAUNCHERZE', 540, 450, f, SHOP + 5, { size: 118, fill: F_GOLD, glow: 'rgba(255,150,50,.95)', from: 1.5 });
    plateIn(ctx, 'Skórka → Styl → Wejście', 470, 1225 + 60, f, SHOP + 22, { size: 40, maxWidth: 660 });
    post.zoom = 1 + 0.03 * CLICKS.reduce((s, c0) => s + hit(f, c0, 5), 0); post.flash = 0.16 * hit(f, SHOP, 3); post.flashColor = SKY;
  } else {                                                          // the end card
    const g = f - END, back = prog(f, LOOP, TOTAL);
    await foot(ctx, 'beam', (C.beam?.from ?? 0) + 20 + g * 0.62, { scale: 1.1 + 0.0006 * g, look: `brightness(${lerp(0.62, 1, back)}) saturate(1.15) contrast(1.05)` });
    if (back > 0) await foot(ctx, 'bolt', C.bolt.strike - (TOTAL - f) * 0.4, { scale: 1.06, alpha: ease.inCubic(back) });
    shade(ctx, 0.7, 900, 0.55);
    E.embers(ctx, f, { n: 40, seed: 8, alpha: 0.8 * (1 - back), color: [255, 190, 90] });
    const a = 1 - prog(f, LOOP, LOOP + 14), e = ease.outBack(prog(f, END, END + 16), 1.3);
    if (a > 0) {
      E.setHammer({ pos: E.px(540, 1090 + 14 * Math.sin(f * 0.05) + (1 - e) * -900, 60), rot: [12, 32 + 14 * Math.sin(f * 0.035), 34], voxel: 25, heat: 0.12 + 0.1 * Math.sin(f * 0.09), alpha: a, pivot: 5 });
      E.draw3d(ctx);
      const o = { out: null };
      slam(ctx, 'WEJDŹ', 540, 380, f, END, { size: 210, from: 1.8, alpha: a, ...o });
      slam(ctx, 'JAK SZEF', 540, 545, f, END + 8, { size: 180, fill: F_GOLD, glow: 'rgba(255,150,50,.95)', from: 1.8, alpha: a });
      plateIn(ctx, 'HAMMER LAUNCHER', 540, 660, f, END + 25, { size: 46, weight: 900, alpha: a });
      plateIn(ctx, 'hammerclient.com', 540, 760, f, END + 50, { size: 58, color: '#2a1500', bg: '#ffcf5e', line: '#fff3c8', weight: 900, track: 0.01, alpha: a, scale: 1 + 0.02 * Math.sin(f * 0.13) });
      plateIn(ctx, 'POBIERZ ZA DARMO', 470, 1330, f, END + 75, { size: 44, weight: 900, alpha: a, maxWidth: 660 });
    }
    if (f >= LOOP + 12) headline(ctx, 0, ease.outCubic(prog(f, LOOP + 12, TOTAL - 1)), lerp(1.35, 1, ease.outExpo(prog(f, LOOP + 12, TOTAL - 1))));
    for (const b of [END + 100]) if (a > 0 && f >= b && f < b + 26) { bolt(ctx, 540 + 330 * (hash(b) - 0.5), 0, 540, 1000, Math.floor(f / 3) + b, { width: 9, alpha: hit(f, b, 9), jag: 0.12 }); E.sparks(ctx, f, b, 540, 1010, { n: 60, seed: 21, color: '170,215,255', life: 30 }); }
    post.zoom = 1 + 0.1 * hit(f, END, 6) + 0.035 * (hit(f, END + 50, 6) + hit(f, END + 100, 6) + hit(f, END + 150, 6)); post.flash = 0.3 * hit(f, END, 3) + 0.2 * back * back; post.flashColor = f > LOOP ? '#cfe6ff' : GOLD; post.split = 7 * hit(f, END, 6);
  }
  if (MISSING.size) { ctx.save(); ctx.fillStyle = 'red'; ctx.font = '40px sans-serif'; ctx.fillText(`BRAK: ${[...MISSING].join(', ')}`, 60, 1880); ctx.restore(); }
}

window.renderFrame = async (f) => {
  const ctx = E.comp.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, W, H);
  MISSING.clear();
  const post = { ...E.POST0, vig: 0.28, center: [0.5, 0.5] };
  await draw(ctx, f, post);
  E.finish(f, post);
};
window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
await E.fonts();
window.ready = true;
