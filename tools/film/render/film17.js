// „KAŻDY KILL = EFEKT” – the timeline of TikTok #17 (Hammer Client: „Efekty zabójstwa”, „Efekty trafienia”, „Ślad miecza”,
// „Energia”, „Krąg skoku”, „Siatka” and „Klimaty” – all free). 1080×1920, 60 fps, 16 bars of 88 frames (BEAT = 22 frames,
// 163.6 BPM, an arcade machine – audio17.py has the same grid) = 1408 frames = 23.5 s. Bar 0: the hook (frame 0 = the
// cover): the game's own kill, then a coin drops; bars 1–4: the eight kill effects, two beats each; bar 5: all eight on the
// 8ths – the combo; bar 6: the eight hit effects; bar 7: four sword trails; bar 8: energy, the jump ring, the grid; bars
// 9–11: the ten moods over one and the same place, a beat each; bar 12: free, only a look – the client's real panel; bars
// 13–15: the end card, whose last half second goes back to frame 0.
// Every game picture is a recording of Minecraft + Hammer Client without Hammer+ (takes17.py on the slowed clock). Drawn
// here: the pixel lettering (pixelfont.js), the arcade's frame, the mosaic between the shots, the plates, the end card.
import * as E from '/render/engine.js';
import { pixels } from '/render/pixelfont.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit } = E;
const BEAT = 22, BAR = 88;
export const TOTAL = 16 * BAR;
const COVER_OUT = 12, PLAIN_HIT = 44, COIN = 66, KILL0 = 88, COMBO = 440, HITS = 528, TRAILS = 616, MORE = [704, 726, 748, 792], MOODS = 792, MOOD0 = 814, BACK = 1034, FREE = 1056, CLICKS = [1078, 1100, 1122], END = 1144, LOOP = 1378;

const INK = '#0a0614', LIME = '#a6ff3d', PINK = '#ff3d9a', CYAN = '#36e4ff', YEL = '#ffe14a', ORANGE = '#ff8a2a', WHITE = '#ffffff';
const F_LIME = ['#f2ffd8', '#d6ff8a', LIME, LIME, '#6fdc1c', '#4db510'], F_PINK = ['#ffe3f1', '#ff9ecb', PINK, PINK, '#e01f7c', '#b3125f'], F_YEL = ['#fffbe0', '#fff09a', YEL, YEL, '#ffc02a', '#ff9a1c'], F_CYAN = ['#eaffff', '#a8f6ff', CYAN, CYAN, '#17b6e6', '#0b86c4'], F_WHITE = ['#ffffff', '#ffffff', '#ffffff', '#e8e4ff', '#cfc8f2', '#b3a9e6'];

// ───────────────────────────── footage ─────────────────────────────
const pad4 = (n) => String(n).padStart(4, '0');
const COUNTS = window.CLIP_COUNTS ?? {};
const MISSING = new Set();
const C = await (await fetch('/render/timeline17.json')).json();
const frame = (clip, i) => {
  if (!(COUNTS[clip] > 0)) { MISSING.add(clip); clip = Object.keys(COUNTS)[0]; }
  return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, COUNTS[clip] - 1) + 1)}.jpg`);
};
const mos = E.canvas(W, H);
// (the window is 2040 rows high: the game's own notice in the upper corner and the hotbar stay outside the cut)
/** The game's picture; block > 1 draws it as a mosaic of that many pixels (the arcade's way from shot to shot). */
async function foot(ctx, clip, i, { scale = 1, dx = 0, block = 1, look = 'contrast(1.08) saturate(1.2)', y0 = null, zy = 900, alpha = 1 } = {}) {
  const c = C[clip] ?? {}, im = await frame(clip, i), top = y0 ?? c.y0 ?? 100, z = Math.max(1.06, scale * (c.scale ?? 1)), sw = 1080 / z, sh = 1920 / z, sx = 540 - sw / 2 - dx, sy = top + zy - zy / z;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (block > 1) {
    const m = mos.getContext('2d'), w = Math.round(W / block), h = Math.round(H / block);
    m.imageSmoothingEnabled = true; m.filter = look; m.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); m.filter = 'none';
    ctx.imageSmoothingEnabled = false; ctx.drawImage(mos, 0, 0, w, h, 0, 0, W, H); ctx.imageSmoothingEnabled = true;
  } else { ctx.imageSmoothingQuality = 'high'; ctx.filter = c.look ?? look; ctx.drawImage(im, sx, sy, sw, sh, 0, 0, W, H); }
  ctx.restore();
}
const block = (g) => (g < 1 ? 60 : g < 2 ? 36 : g < 3 ? 20 : g < 4 ? 10 : 1);
function shade(ctx, a = 0.6, h = 720, b = 0.45, tint = '10,6,20') {
  let g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(${tint},${a})`); g.addColorStop(0.6, `rgba(${tint},${a * 0.5})`); g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  g = ctx.createLinearGradient(0, H - 520, 0, H);
  g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${b})`);
  ctx.fillStyle = g; ctx.fillRect(0, H - 520, W, 520);
}

// ───────────────────────────── the arcade ─────────────────────────────
/** A block word that drops in with two bounces of whole pixels. */
function drop(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  const g = f - f0, k = [-9, -5, -2, 0, 1, 1, 0][Math.min(6, g)] ?? 0, px = o.px ?? 15;
  const s = g < 2 ? 1.35 : g < 4 ? 1.12 : 1;
  if (g < 4) for (const [c, d] of [[CYAN, -1], [PINK, 1]]) pixels(ctx, str, x + d * px * (4 - g) * 0.7, y + k * px * 0.5, { ...o, px, fill: c, edge: 'rgba(0,0,0,0)', drop: null, alpha: 0.5 * (o.alpha ?? 1), scale: s });
  pixels(ctx, str, x, y + k * px * 0.5, { ...o, px, scale: s * (o.scale ?? 1) });
}
/** A pixel plate with stepped corners. */
function tag(ctx, str, x, y, { px = 5, bg = INK, fill = WHITE, line = LIME, alpha = 1, maxWidth = 700, scale = 1 } = {}) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalAlpha = alpha;
  const w0 = Math.min(maxWidth - px * 10, measure(str) * px * scale), p = w0 / measure(str), w = w0 + p * 8, h = p * 15, l = x - w / 2, t = y - h / 2, u = p * 1.2;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; steps(ctx, l + u, t + u, w, h, u);
  ctx.fillStyle = line; steps(ctx, l - u, t - u, w + 2 * u, h + 2 * u, u);
  ctx.fillStyle = bg; steps(ctx, l, t, w, h, u);
  ctx.restore();
  pixels(ctx, str, x, t + p * 11.5, { px: p, fill, edge: 'rgba(0,0,0,0)', alpha, maxWidth: 9999 });
}
function steps(ctx, x, y, w, h, u) { ctx.fillRect(x + u, y, w - 2 * u, h); ctx.fillRect(x, y + u, w, h - 2 * u); }
const measured = new Map();
function measure(s) { if (!measured.has(s)) measured.set(s, pixels(mos.getContext('2d'), s, -9999, -9999, { px: 1, maxWidth: 1e9 })); return measured.get(s); }
function tagIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  const g = f - f0;
  tag(ctx, str, x, y + ([-18, -9, 0, 5][g] ?? 0), { ...o, alpha: (o.alpha ?? 1) * (g < 1 ? 0.6 : 1) });
}
/** The machine's screen: thin scan lines, a dotted border that runs. */
function crt(ctx, f, color = LIME, a = 1) {
  ctx.save();
  ctx.globalAlpha = 0.1; ctx.fillStyle = '#000';
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2);
  ctx.globalAlpha = a; const m = 26, s = 12, st = 36, run = Math.floor(f / 3);
  const put = (x, y, i) => { ctx.fillStyle = (i + run) % 4 === 0 ? WHITE : color; ctx.globalAlpha = a * ((i + run) % 2 ? 0.35 : 0.95); ctx.fillRect(x, y, s, s); };
  let i = 0;
  for (let x = m; x < W - m; x += st) { put(x, m, i); put(W - m - (x - m) - s, H - m - s, i); i++; }
  for (let y = m; y < H - m; y += st) { put(W - m - s, y, i); put(m, H - m - (y - m) - s, i); i++; }
  ctx.restore();
}
/** Square sparks that fly out in whole steps. */
function bits(ctx, f, f0, x, y, colors, { n = 46, power = 1, seed = 1, life = 26 } = {}) {
  const t = f - f0;
  if (t < 0 || t > life) return;
  const tt = Math.floor(t / 2) * 2;
  for (let i = 0; i < n; i++) {
    const a = hash(i * 1.7 + seed) * 6.283, v = (9 + 26 * hash(i * 4.1 + seed)) * power, s = 8 + 16 * hash(i * 2.3 + seed), k = 1 - tt / life;
    if (hash(i * 9.7 + tt) > 0.4 + k) continue;
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(Math.round((x + Math.cos(a) * v * tt * 0.86) / 8) * 8, Math.round((y + Math.sin(a) * v * tt * 0.86 + tt * tt * 0.4) / 8) * 8, s * k + 4, s * k + 4);
  }
}
function flashRing(ctx, f, f0, x, y, color) {
  const t = f - f0;
  if (t < 0 || t > 10) return;
  ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha = 1 - t / 10; ctx.lineWidth = 26 - 2.3 * t;
  const r = Math.round((60 + t * 62) / 12) * 12; ctx.strokeRect(x - r, y - r, 2 * r, 2 * r); ctx.restore();
}

const KILLS = [
  ['bolt', 'PIORUN', F_CYAN, [CYAN, WHITE, '#7a9bff']], ['cards', 'TALIA KART', ['#fff', '#ffc9c9', '#ff5a5a', '#ff3a3a', '#d81f2e', '#a50f22'], ['#ff3a3a', WHITE, '#3a62ff']], ['hearts', 'SERCA', F_PINK, [PINK, '#ff9ecb', WHITE]],
  ['party', 'KONFETTI', F_YEL, [YEL, PINK, CYAN, LIME]], ['soul', 'DUSZA', ['#f4ffff', '#c9fbff', '#7af0ff', '#4fd8ff', '#3aa6ff', '#2f74e0'], ['#7af0ff', WHITE]], ['shock', 'FALA', ['#fff7e0', '#ffd890', ORANGE, ORANGE, '#f0651a', '#c4440c'], [ORANGE, YEL]],
  ['pixels', 'PIKSELE', F_LIME, [LIME, WHITE]], ['coins', 'MONETY', F_YEL, [YEL, ORANGE, WHITE]],
];
const HIT = [['hit_stars', 'GWIAZDKI', F_YEL], ['hit_sparks', 'ISKRY', F_YEL], ['hit_slashes', 'CIĘCIA', F_WHITE], ['hit_hearts', 'SERCA', F_PINK], ['hit_snow', 'ŚNIEG', F_CYAN], ['hit_notes', 'NUTY', F_LIME], ['hit_zaps', 'PIORUNY', F_CYAN], ['hit_pixels', 'PIKSELE', F_WHITE]];
const TRAIL = [['trail_fire', 'OGIEŃ', ['#fff7e0', '#ffd890', ORANGE, ORANGE, '#f0651a', '#c4440c']], ['trail_ice', 'LÓD', F_CYAN], ['trail_storm', 'BURZA', ['#ffffff', '#efeaff', '#c9b8ff', '#a48cff', '#7f66f0', '#5a46c8']], ['trail_rainbow', 'TĘCZA', ['#ff5a5a', ORANGE, YEL, LIME, CYAN, '#b06bff']]];
const EXTRA = [['aura', 'ENERGIA', F_YEL], ['jumpring', 'KRĄG SKOKU', F_CYAN], ['neongrid', 'SIATKA', F_PINK]];
const MOOD = [['noir', 'NOIR', '#c9ccd6'], ['violet', 'FIOLETOWA NOC', '#b06bff'], ['inferno', 'PŁONĄCY ŚWIAT', '#ff6a2a'], ['sakura', 'SAKURA', '#ff9ecb'], ['winter', 'ZIMOWA CISZA', '#bfe6ff'], ['cyber', 'CYBER', '#36e4ff'], ['dream', 'SEN', '#ffc0f0'], ['ocean', 'GŁĘBIA OCEANU', '#2f9dff'], ['golden', 'ZŁOTA GODZINA', '#ffc44a'], ['cosmos', 'KOSMOS', '#8f6bff']];
const steps6 = (c) => ['#ffffff', '#ffffff', c, c, c, c];

const win = E.makeWindow();
async function killShot(ctx, f, f0, k, len, { mirror = false } = {}) {
  const [clip] = KILLS[k], c = C[`kill-${clip}`] ?? {}, g = f - f0;
  await foot(ctx, `kill-${clip}`, (c.boom ?? 20) - 3 + (g < 4 ? g : 4 + (g - 4) * (c.speed ?? 1)), { scale: 1.06 + 0.05 * hit(f, f0, 6) + 0.0008 * g, block: block(g) });
}
function headline(ctx, f, a = 1, s = 1) {
  pixels(ctx, 'KAŻDY KILL', 540, 460, { px: 14.5, fill: F_LIME, drop: '#1f5c08', alpha: a, scale: s, depth: 1.4, maxWidth: 800 });
  pixels(ctx, '= EFEKT!', 540, 660, { px: 18, fill: F_PINK, drop: '#6d0b3d', alpha: a, scale: s, depth: 1.4, maxWidth: 800 });
  tag(ctx, 'HAMMER CLIENT · ZA DARMO', 540, 272, { px: 5, alpha: a, scale: s, line: YEL });
}

async function draw(ctx, f, post) {
  E.hideAll3d();
  let edge = LIME;
  if (f < COVER_OUT) {
    await foot(ctx, `kill-${C.cover.clip}`, C.cover.frame + f * 0.7, { scale: 1.08 + 0.003 * f });
    shade(ctx, 0.62, 860);
    const u = prog(f, 3, COVER_OUT);
    headline(ctx, f, 1 - ease.inCubic(u), 1 + 0.35 * ease.inCubic(u));
    post.split = 8 * u * u;
  } else if (f < KILL0) {                                           // what the game itself shows
    const c = C['kill-plain'] ?? {}, g = f - COVER_OUT;
    await foot(ctx, 'kill-plain', (c.boom ?? 20) - (PLAIN_HIT - f), { scale: 1.02, block: block(g), look: 'saturate(.35) contrast(.95) brightness(.9)' });
    shade(ctx, 0.6, 700);
    edge = '#6b6580';
    if (f < COIN) { drop(ctx, 'ZWYKŁY KILL', 540, 420, f, COVER_OUT + 2, { px: 12.5, fill: F_WHITE, drop: '#2b2440' }); if (f >= PLAIN_HIT + 6) tagIn(ctx, 'PUF. KONIEC.', 540, 520, f, PLAIN_HIT + 6, { px: 5.4, line: '#8b84a6' }); }
    else { drop(ctx, 'A TERAZ:', 540, 440, f, COIN, { px: 17, fill: F_YEL, drop: '#7a3d00' }); edge = YEL; }
    const r = prog(f, COIN, 84);
    post.zoom = 1 + 0.12 * r * r; post.split = 7 * r * r; post.fade = f >= 84 ? 0.08 : 1; post.flash = 0.25 * hit(f, COIN, 3); post.flashColor = YEL;
  } else if (f < COMBO) {                                           // the eight kill effects
    const k = Math.floor((f - KILL0) / 44), f0 = KILL0 + 44 * k, [, name, fill, colors] = KILLS[k], b = f0 + 3;
    await killShot(ctx, f, f0, k);
    shade(ctx, 0.46, 640);
    drop(ctx, name, 540, 470, f, f0 + 1, { px: 17, fill, drop: INK, depth: 1.5, maxWidth: 800 });
    tagIn(ctx, `KILL ${k + 1}/8`, 540, 272, f, f0, { px: 5.4, line: colors[0] });
    if (k === 0 && f > f0 + 14) tagIn(ctx, 'EFEKTY ZABÓJSTWA · ZA DARMO', 470, 1190, f, f0 + 14, { px: 4.4, line: LIME, maxWidth: 650 });
    if (k > 0) tag(ctx, 'EFEKTY ZABÓJSTWA · ZA DARMO', 470, 1190, { px: 4.4, line: LIME, maxWidth: 650 });
    bits(ctx, f, b, 540, 1010, colors, { seed: k * 7 + 1, power: 1.1 });
    flashRing(ctx, f, b, 540, 1010, colors[0]);
    edge = colors[0];
    post.shift = [noise(f * 1.9, k) * 22 * hit(f, b, 7), noise(f * 1.9, k + 9) * 22 * hit(f, b, 7)]; post.flash = 0.22 * hit(f, b, 2.4); post.flashColor = colors[0]; post.split = 9 * hit(f, b, 6); post.bloom = 0.35 + 0.35 * hit(f, b, 10);
  } else if (f < HITS) {                                            // the combo
    const k = Math.floor((f - COMBO) / 11), f0 = COMBO + 11 * k, [clip, , fill, colors] = KILLS[k], g = f - f0, c = C[`kill-${clip}`] ?? {};
    await foot(ctx, `kill-${clip}`, (c.boom ?? 20) + (c.best ?? 8) + g * 1.4, { scale: 1.34 + 0.03 * k + 0.006 * g, block: g < 1 ? 30 : g < 2 ? 14 : 1 });
    shade(ctx, 0.4, 640);
    pixels(ctx, 'COMBO', 540, 350, { px: 16, fill: F_WHITE, drop: INK, depth: 1.4 });
    drop(ctx, `×${k + 1}`, 540, 690, f, f0, { px: 27 + k * 0.8, fill, drop: INK, depth: 1.5 });
    bits(ctx, f, f0, 540, 1010, colors, { seed: k * 3 + 50, n: 30, life: 14, power: 1.3 });
    edge = colors[0];
    post.shift = [noise(f * 2, k + 3) * 20 * hit(f, f0, 5), noise(f * 2, k + 5) * 20 * hit(f, f0, 5)]; post.split = 6 * hit(f, f0, 5); post.zoom = 1 + 0.05 * hit(f, f0, 4);
  } else if (f < TRAILS) {                                          // the hit effects
    const k = Math.floor((f - HITS) / 11), f0 = HITS + 11 * k, [clip, name, fill] = HIT[k], g = f - f0, c = C[clip] ?? {};
    await foot(ctx, clip, (c.boom ?? 12) + g, { scale: 1.42 + 0.006 * g, block: g < 1 ? 30 : g < 2 ? 14 : 1 });
    shade(ctx, 0.5, 640);
    pixels(ctx, 'EFEKTY TRAFIENIA', 540, 318, { px: 8.6, fill: F_WHITE, drop: INK });
    drop(ctx, name, 540, 530, f, f0, { px: 16, fill, drop: INK, depth: 1.5, maxWidth: 800 });
    edge = fill[3];
    post.zoom = 1 + 0.06 * hit(f, f0, 4); post.split = 5 * hit(f, f0, 4); post.shift = [noise(f * 2, k) * 12 * hit(f, f0, 4), 0];
  } else if (f < MORE[0]) {                                         // the sword trails
    const k = Math.floor((f - TRAILS) / 22), f0 = TRAILS + 22 * k, [clip, name, fill] = TRAIL[k], g = f - f0, c = C[clip] ?? {};
    await foot(ctx, clip, (c.boom ?? 8) + g * 0.8, { scale: 1.12 + 0.002 * g, block: block(g) });
    shade(ctx, 0.5, 640);
    pixels(ctx, 'ŚLAD MIECZA', 540, 318, { px: 10.5, fill: F_WHITE, drop: INK });
    drop(ctx, name, 540, 540, f, f0, { px: 17, fill, drop: INK, depth: 1.5, maxWidth: 800 });
    edge = fill[2];
    post.shift = [60 * hit(f, f0, 3) * (k % 2 ? 1 : -1), 0]; post.split = 7 * hit(f, f0, 5); post.zoom = 1 + 0.04 * hit(f, f0, 5);
  } else if (f < MOODS) {                                           // energy, the jump ring, the grid
    const k = f < MORE[1] ? 0 : f < MORE[2] ? 1 : 2, f0 = MORE[k], [clip, name, fill] = EXTRA[k], g = f - f0, c = C[clip] ?? {};
    await foot(ctx, clip, (c.from ?? 6) + g, { scale: 1.06 + 0.002 * g, block: block(g) });
    shade(ctx, 0.6, 700);
    drop(ctx, name, 540, 480, f, f0, { px: 16, fill, drop: INK, depth: 1.5, maxWidth: 800 });
    tagIn(ctx, 'I JESZCZE...', 540, 262, f, MORE[0], { px: 5.4, line: YEL });
    edge = fill[2];
    post.flash = 0.14 * hit(f, f0, 2.5); post.flashColor = fill[2]; post.split = 6 * hit(f, f0, 5);
  } else if (f < FREE) {                                            // one place, ten moods
    const k = f < MOOD0 ? -1 : f < BACK ? Math.floor((f - MOOD0) / 22) : 10, f0 = k < 0 ? MOODS : MOOD0 + 22 * k, g = f - f0, on = k >= 0 && k < 10, m = on ? MOOD[k] : ['off', '', WHITE];
    await foot(ctx, `mood-${m[0]}`, 3 + ((f - MOODS) * 0.5) % 38, { scale: 1.05, block: block(g), look: on ? 'contrast(1.04) saturate(1.1)' : 'none' });
    shade(ctx, 0.56, 700, 0.5);
    if (k < 0) { drop(ctx, 'JEDEN KLIK', 540, 430, f, MOODS, { px: 14, fill: F_WHITE, drop: INK, depth: 1.4 }); }
    else if (on) { drop(ctx, m[1], 540, 470, f, f0, { px: 15, fill: steps6(m[2]), drop: INK, depth: 1.5, maxWidth: 800 }); tag(ctx, 'KLIMATY · ZA DARMO', 540, 262, { px: 5, line: m[2] }); }
    else { drop(ctx, 'WYŁĄCZASZ', 540, 400, f, BACK, { px: 13, fill: F_WHITE, drop: INK }); pixels(ctx, 'I WSZYSTKO WRACA', 540, 510, { px: 8.4, fill: F_LIME, drop: INK }); }
    // the ten keys of the machine: the one that is on stands up
    for (let i = 0; i < 10; i++) { const x = 176 + i * 62, sel = i === k, y = sel ? 1176 : 1192; ctx.fillStyle = INK; ctx.fillRect(x - 28, y - 28, 56, 56); ctx.fillStyle = MOOD[i][2]; ctx.globalAlpha = sel ? 1 : 0.55; ctx.fillRect(x - 21, y - 21, 42, 42); ctx.globalAlpha = 1; if (sel) { ctx.strokeStyle = WHITE; ctx.lineWidth = 6; ctx.strokeRect(x - 28, y - 28, 56, 56); } }
    edge = m[2];
    post.flash = 0.12 * hit(f, f0, 2); post.flashColor = m[2]; post.split = 4 * hit(f, f0, 4);
  } else if (f < END) {                                             // free, and only a look
    const g = f - FREE;
    await foot(ctx, 'kill-party', (C['kill-party']?.boom ?? 20) + 10 + g * 0.5, { scale: 1.3, look: 'blur(12px) brightness(.4) saturate(1.3)' });
    const k = CLICKS.filter((c) => f >= c).length, im = await E.img(`/takes/panel/p${Math.min(3, k)}.png`), e = ease.outExpo(prog(f, FREE, FREE + 14)), P = C.panel;
    const w = 900, h = (w * P.crop[3]) / P.crop[2];
    win.set(im, { w, h, pos: E.px(540, 940 + (1 - e) * 700, 0), rot: [lerp(24, 2, e), lerp(24, 6 - 5 * prog(f, FREE, END), e), 0], radius: 18, crop: [P.crop[0] / P.w, P.crop[1] / P.h, P.crop[2] / P.w, P.crop[3] / P.h], glowColor: PINK, glowAlpha: 0.55, bright: 1.1, sweep: lerp(-0.3, 1.5, prog(f, FREE + 8, FREE + 44)) });
    E.draw3d(ctx);
    const L = [['ZERO CHEATÓW', F_LIME], ['TYLKO WYGLĄD', F_CYAN], ['ZA DARMO', F_YEL]];
    if (k === 0) drop(ctx, 'LEGIT?', 540, 490, f, FREE, { px: 19, fill: F_WHITE, drop: INK, depth: 1.5 });
    else drop(ctx, L[k - 1][0], 540, 480, f, CLICKS[k - 1], { px: 15, fill: L[k - 1][1], drop: INK, depth: 1.5, maxWidth: 800 });
    tagIn(ctx, k < 3 ? 'WIDZISZ TO TYLKO TY' : 'EFEKTY I KLIMATY', 540, 262, f, k < 3 ? FREE + 6 : CLICKS[2], { px: 5, line: PINK });
    tagIn(ctx, 'PRAWY SHIFT → EFEKTY ZABÓJSTWA', 470, 1220, f, FREE + 18, { px: 4.4, line: YEL, maxWidth: 660 });
    edge = PINK;
    for (const c0 of CLICKS) { post.zoom += 0.03 * hit(f, c0, 5); post.split += 5 * hit(f, c0, 4); }
  } else {                                                          // the end card
    const g = f - END, back = prog(f, LOOP, TOTAL), a = 1 - prog(f, LOOP, LOOP + 10), k = Math.floor(g / 44) % 8, clip = `kill-${KILLS[k][0]}`;
    await foot(ctx, clip, (C[clip]?.boom ?? 20) + (g % 44), { scale: 1.2, block: block(g % 44) === 1 ? 1 : block(g % 44), look: 'brightness(.5) saturate(1.25)' });
    if (back > 0) await foot(ctx, `kill-${C.cover.clip}`, C.cover.frame - (TOTAL - f) * 0.3, { scale: 1.08, alpha: ease.inCubic(back) });
    shade(ctx, 0.66, 900, 0.5);
    if (a > 0) {
      const e = ease.outBack(prog(f, END, END + 14), 1.4);
      E.setHammer({ pos: E.px(540, 1100 + 14 * Math.sin(f * 0.06) + (1 - e) * -900, 60), rot: [10, 30 + 18 * Math.sin(f * 0.04), 34], voxel: 25, heat: 0.12 + 0.1 * Math.sin(f * 0.1), alpha: a, pivot: 5 });
      E.draw3d(ctx);
      drop(ctx, 'KAŻDY KILL', 540, 400, f, END, { px: 14.5, fill: F_LIME, drop: '#1f5c08', depth: 1.4, alpha: a });
      drop(ctx, '= EFEKT!', 540, 570, f, END + 6, { px: 17, fill: F_PINK, drop: '#6d0b3d', depth: 1.4, alpha: a });
      tagIn(ctx, 'HAMMER LAUNCHER', 540, 680, f, END + 22, { px: 6.4, line: ORANGE, alpha: a });
      tagIn(ctx, 'HAMMERCLIENT.COM', 540, 800, f, END + 44, { px: 7.4, bg: YEL, fill: INK, line: WHITE, alpha: a, maxWidth: 800 });
      if (f >= END + 66 && (Math.floor((f - END) / 16) % 4 !== 3)) tag(ctx, '▶ POBIERZ ZA DARMO', 470, 1370, { px: 6, line: LIME, fill: LIME, alpha: a, maxWidth: 660 });
    }
    if (f >= LOOP + 8) headline(ctx, 0, ease.outCubic(prog(f, LOOP + 8, TOTAL - 1)), lerp(1.3, 1, ease.outExpo(prog(f, LOOP + 8, TOTAL - 1))));
    edge = [LIME, PINK, CYAN, YEL][Math.floor(g / 22) % 4];
    post.zoom = 1 + 0.08 * hit(f, END, 6); post.flash = 0.22 * hit(f, END, 3); post.flashColor = YEL; post.split = 8 * hit(f, END, 6);
  }
  crt(ctx, f, edge, f < COVER_OUT ? 1 : 0.9);
  if (MISSING.size) { ctx.save(); ctx.fillStyle = 'red'; ctx.font = '40px sans-serif'; ctx.fillText(`BRAK: ${[...MISSING].join(', ')}`, 60, 1880); ctx.restore(); }
}

window.renderFrame = async (f) => {
  const ctx = E.comp.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  MISSING.clear();
  const post = { ...E.POST0, vig: 0.3, center: [0.5, 0.5], grain: 0.012 };
  await draw(ctx, f, post);
  E.finish(f, post);
};
window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
await E.fonts();
window.ready = true;
