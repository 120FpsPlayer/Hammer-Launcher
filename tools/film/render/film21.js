// „JAK TY TO MASZ?!” – the timeline of TikTok #21, cut from the owner's own recordings (cut21.sh). 1080×1920, 60 fps, 13 bars
// of 96 frames (BEAT = 24 frames, 150 BPM – audio21.py has the same grid) = 1248 frames = 20.8 s. Frame 0 is the cover. Bar 0:
// POV – a server at three in the morning; bar 1: the camera comes close, he looks up; bar 2: the drop – Saturn, a shot a
// beat; bar 3: the run with the fire behind; bar 4: everything stops, the friend asks; bar 5: two clicks in the real panel;
// bar 6: the sky is there; bar 7: a third click, violet; bar 8: orange / violet on the 8ths; bar 9: the photo mode; bars
// 10–12: the end card, which runs back into frame 0.
// Real: every picture of the game and of the panel. Drawn: letters, the two messages, the pointer's ring, frames, the end card.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit } = E;
const BEAT = 24, BAR = 96;
export const TOTAL = 13 * BAR;
const COVER_OUT = 10, UP = 96, DROP = 192, RUN = 288, STOP = 384, REPLY = 444, PANEL = 480, CLICK1 = 504, CLICK2 = 552, THERE = 576, VIOLET = 672, CLICK3 = 696, PROSZE = 720, SWAP = 768, PHOTO = 864, SHOTS = [864, 900, 930], END = 960, LOOP = 1222;

const INK = '#0b0714', ORANGE = '#ff9a2e', GOLD = '#ffd36a', VIOLET_ = '#b06bff', PINK = '#ff5fc8', WHITE = '#ffffff';
const HOT = ['#fff6d8', '#ffd36a', '#ff9a2e', '#ff6a1c'], COLD = ['#ffffff', '#e9d6ff', '#c08bff', '#8a4dff'], SNOW = ['#ffffff', '#ffffff', '#dcd3f2'];

const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const pad4 = (n) => String(n).padStart(4, '0');
const COUNTS = window.CLIP_COUNTS ?? {};
const MISSING = new Set();
const frame = (clip, i) => {
  if (!(COUNTS[clip] > 0)) { MISSING.add(clip); clip = Object.keys(COUNTS)[0]; }
  return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, COUNTS[clip] - 1) + 1)}.jpg`);
};
const HEARTS = new Set(['forest21', 'run21c', 'viol21', 'violb21', 'rush21']);
const LOOK = 'brightness(1.16) contrast(1.12) saturate(1.28)';
async function foot(ctx, clip, i, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, look = LOOK, alpha = 1 } = {}) {
  const im = await frame(clip, i);
  if (HEARTS.has(clip)) { scale *= 1.06; cy = 0; }                    // (the hearts start at the lower edge of these)
  ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.filter = look; E.cover(ctx, im, { scale, cx, cy, dx, dy, alpha }); ctx.restore();
}
/** The way of a velocity edit: every beat starts fast and brakes. g frames into a beat of `len` → 0…1. */
const velo = (g, len = BEAT) => lerp(g / len, ease.outExpo(clamp(g / len)), 0.72);

function shade(ctx, top = 0.6, h = 760, bottom = 0.5, tint = '10,5,20') {
  let g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(${tint},${top})`); g.addColorStop(0.55, `rgba(${tint},${top * 0.5})`); g.addColorStop(1, `rgba(${tint},0)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  g = ctx.createLinearGradient(0, H - 620, 0, H);
  g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${bottom})`);
  ctx.fillStyle = g; ctx.fillRect(0, H - 620, W, 620);
}
const words = (o) => ({ skew: -0.12, lineWidth: 0, ...o });
/** Big letters: a dark body behind, a hot gradient in front. */
function big(ctx, str, x, y, f, f0, o = {}) {
  const size = o.size ?? 190;
  E.slam(ctx, str, x, y, f, f0, words({ size, fill: HOT, stroke: INK, lineWidth: size * 0.16, shadow: 'rgba(0,0,0,.6)', maxWidth: 800, from: 2.2, frames: 7, rotFrom: -0.05, ...o }));
}
/** The label people write on their films: black on white, round corners. */
function label(ctx, str, x, y, f, f0, { size = 62, out = null, bg = '#fff', ink = '#0d0d12' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 9), 1.7);
  ctx.save(); ctx.translate(x, y); ctx.scale(e, e); ctx.font = `800 ${size}px Montserrat`;
  const w = ctx.measureText(str).width + size * 0.8, h = size * 1.5;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; E.roundRect(ctx, -w / 2 + 5, -h / 2 + 8, w, h, size * 0.34); ctx.fill();
  ctx.fillStyle = bg; E.roundRect(ctx, -w / 2, -h / 2, w, h, size * 0.34); ctx.fill();
  ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, 0, size * 0.04); ctx.restore();
}
/** „Hammer+” said plainly wherever something of it is on the screen. */
function plus(ctx, str, f, f0, { y = 1205, x = 470 } = {}) {
  if (f < f0) return;
  const e = ease.outCubic(prog(f, f0, f0 + 8));
  ctx.save(); ctx.globalAlpha = e; ctx.translate(x, y + (1 - e) * 30); ctx.font = '800 34px Montserrat';
  if (ctx.measureText(str).width > 600) ctx.font = `800 ${(34 * 600) / ctx.measureText(str).width}px Montserrat`;
  const w = ctx.measureText(str).width + 60;
  ctx.fillStyle = 'rgba(14,8,24,.78)'; E.roundRect(ctx, -w / 2, -34, w, 68, 34); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, 0, 2); ctx.restore();
}
function message(ctx, who, str, y, f, f0, { mine = false, size = 66 } = {}) {
  if (f < f0) return;
  const e = ease.outBack(prog(f, f0, f0 + 10), 1.5);
  ctx.save(); ctx.font = `800 ${size}px Montserrat`;
  const w = Math.max(ctx.measureText(str).width + 90, 330), h = size * 1.02 + 82, x = mine ? 805 - w : 150;
  ctx.translate(mine ? x + w : x, y + h); ctx.scale(e, e); ctx.translate(mine ? -w : 0, -h);
  ctx.fillStyle = 'rgba(0,0,0,.4)'; E.roundRect(ctx, 6, 10, w, h, 44); ctx.fill();
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, mine ? '#ffb347' : '#ffffff'); g.addColorStop(1, mine ? '#ff7a1c' : '#ece6fa');
  ctx.fillStyle = g; E.roundRect(ctx, 0, 0, w, h, [44, 44, mine ? 10 : 44, mine ? 44 : 10]); ctx.fill();
  ctx.fillStyle = mine ? '#4a1c00' : '#7a6a99'; ctx.font = `700 30px Montserrat`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(who, 44, 46);
  ctx.fillStyle = mine ? '#1c0a00' : '#120b1e'; ctx.font = `900 ${size}px Montserrat`; ctx.fillText(str, 44, h - 32); ctx.restore();
}
/** A photo of the photo mode on an upright picture: its sky goes on above it, its ground below. */
async function still(ctx, name, { scale = 1.42, cx = 960, y = 900, look = 'none', k = 0 } = {}) {
  const im = await E.img(`/takes/still21/${name}.png`), T = 142, B = 936, s = scale * (1 + k), h = (B - T) * s, x0 = W / 2 - cx * s, y0 = y - h / 2, m = still.c ??= E.canvas(W, H), c = m.getContext('2d');
  ctx.save(); ctx.filter = look;
  ctx.filter = `${look === 'none' ? '' : look} blur(46px)`; ctx.drawImage(im, cx - 330, T, 660, 60, -120, -120, W + 240, y0 + 360); ctx.drawImage(im, name === 'desert' ? 830 : cx - 330, B - 34, name === 'desert' ? 540 : 660, 30, -120, y0 + h - 170, W + 240, H - y0 - h + 340); ctx.filter = look;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
  c.drawImage(im, 0, T, 1920, B - T, x0, y0, 1920 * s, h);
  c.globalCompositeOperation = 'destination-in'; const g = c.createLinearGradient(0, y0, 0, y0 + h);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.14, '#000'); g.addColorStop(name === 'space' ? 0.86 : 0.97, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H); ctx.drawImage(m, 0, 0); ctx.restore();
}
function stars(ctx, f, n = 70, a = 0.8) {
  ctx.save();
  for (let i = 0; i < n; i++) { const x = hash(i * 3.1) * W, y = hash(i * 7.7) * 620, s = 1.5 + 3 * hash(i * 1.9), t = 0.45 + 0.55 * Math.sin(f * (0.05 + 0.08 * hash(i)) + i); ctx.globalAlpha = a * clamp(t); ctx.fillStyle = '#fff'; ctx.fillRect(x, y, s, s); }
  ctx.restore();
}
/** The violet and the orange light of the film, over a picture without colour. */
function light(ctx, a = 1) {
  ctx.save(); ctx.globalCompositeOperation = 'color'; let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(96,48,220,${0.85 * a})`); g.addColorStop(0.45, `rgba(176,84,255,${0.75 * a})`); g.addColorStop(0.75, `rgba(255,120,60,${0.35 * a})`); g.addColorStop(1, `rgba(120,60,200,${0.6 * a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'screen'; g = ctx.createRadialGradient(540, 860, 40, 540, 860, 640); g.addColorStop(0, `rgba(255,150,80,${0.12 * a})`); g.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}
async function coverArt(ctx, f, a = 1, s = 1) {
  await still(ctx, 'desert', { scale: 1.5, y: 990, look: 'contrast(1.3) brightness(.74)', k: 0.0012 * f });
  light(ctx, 0.8); stars(ctx, f + 40, 60, 0.7);
  // the crown keeps its fire: the photo's own colours come back round it
  const im = await E.img('/takes/still21/desert.png');
  ctx.save(); const g = ctx.createRadialGradient(540, 1010, 60, 540, 1010, 330); ctx.beginPath(); ctx.ellipse(570, 1050, 330, 420, 0, 0, 7); ctx.clip(); ctx.globalAlpha = 1; ctx.filter = 'contrast(1.18) saturate(1.45) brightness(1.02)';
  const S = 1.5 * (1 + 0.0012 * f), h = 794 * S; ctx.globalCompositeOperation = 'source-over'; const m = coverArt.c ??= E.canvas(W, H), c = m.getContext('2d'); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
  c.drawImage(im, 0, 142, 1920, 794, 540 - 960 * S, 990 - h / 2, 1920 * S, h); c.globalCompositeOperation = 'destination-in'; const r = c.createRadialGradient(570, 1040, 150, 570, 1050, 330); r.addColorStop(0, '#000'); r.addColorStop(0.5, 'rgba(0,0,0,.8)'); r.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = r; c.fillRect(0, 0, W, H);
  ctx.drawImage(m, 0, 0); ctx.restore(); void g;
  shade(ctx, 0.62, 780, 0.66);
  if (a <= 0) return;
  E.type(ctx, 'JAK TY', 540, 430, words({ size: 190, fill: SNOW, stroke: INK, lineWidth: 34, alpha: a, scale: s, maxWidth: 800 }));
  E.type(ctx, 'TO MASZ?!', 540, 610, words({ size: 190, fill: HOT, stroke: INK, lineWidth: 34, alpha: a, scale: s, maxWidth: 820, glow: 'rgba(255,140,40,.8)' }));
}
const win = E.makeWindow();
/** The panel as it is on his screen, close to what is clicked: `at` = the pointer's place in the recording. */
async function panel(ctx, clip, i, { u, v, zoom, e = 1, tilt = 0, glow = '#ff8a2a' }) {
  const im = await frame(clip, i), w = 960, h = 860, cw = clamp(1 / zoom, 0.2, 0.9), ch = (cw * 1918 * h) / w / 1078;
  win.set(im, { w, h, pos: E.px(540, 930 + (1 - e) * 1200, 0), rot: [lerp(30, 4, e) + tilt, lerp(-26, -5 + tilt * 2, e), lerp(8, 0, e)], radius: 26, crop: [clamp(u - cw / 2, 0.03, 0.97 - cw), clamp(v - ch / 2, 0.02, 0.98 - ch), cw, ch], glowColor: glow, glowAlpha: 0.6, bright: 1.22, sweep: -1 });
  E.draw3d(ctx);
}
function ring(ctx, f, f0, x, y, color = GOLD) {
  const t = f - f0;
  if (t < 0 || t > 22) return;
  ctx.save(); ctx.strokeStyle = color;
  for (const d of [0, 5]) { const k = clamp((t - d) / 17); if (t < d) continue; ctx.globalAlpha = 1 - k; ctx.lineWidth = 18 * (1 - k) + 2; ctx.beginPath(); ctx.arc(x, y, 30 + 330 * ease.outCubic(k), 0, 7); ctx.stroke(); }
  ctx.restore();
}

async function draw(ctx, f, post) {
  E.hideAll3d();
  if (f < COVER_OUT) { await coverArt(ctx, f); post.bloom = 0.3; return; }
  if (f < UP) {                                                     // POV
    const g = f - COVER_OUT;
    await foot(ctx, 'night21', 8 + g * 1.15, { scale: 1.04 + 0.0009 * g });
    shade(ctx, 0.5, 760, 0.45);
    label(ctx, 'POV: wchodzisz na serwer', 540, 380, f, COVER_OUT + 2, { size: 56 });
    label(ctx, 'o 3 w nocy', 540, 486, f, 48, { size: 70 });
    post.flash = 0.5 * hit(f, COVER_OUT, 3); post.flashColor = '#ffffff'; post.split = 10 * hit(f, COVER_OUT, 4) + 5 * hit(f, 48, 4);
    if (f > UP - 10) { post.radial = 0.1 * prog(f, UP - 10, UP); post.zoom = 1 + 0.12 * ease.inCubic(prog(f, UP - 10, UP)); }
  } else if (f < DROP) {                                            // he looks up
    const g = f - UP, p = g < 48 ? 34 * velo(g, 48) + 14 : 48 + 100 * ((g - 48) / 48) ** 1.5;
    await foot(ctx, 'rush21', p, { scale: 1.02 + 0.001 * g });
    shade(ctx, 0.5, 700, 0.35);
    if (f < 168) { label(ctx, 'patrzysz w górę', 540, 400, f, UP + 6, { size: 66 }); label(ctx, 'a tam…', 540, 510, f, UP + 48, { size: 76 }); }
    post.flash = 0.22 * hit(f, UP, 3); post.split = 6 * hit(f, UP, 5);
    const r = prog(f, 168, DROP); post.zoom = 1 + 0.22 * ease.inCubic(r); post.radial = 0.16 * r * r; post.shift = [noise(f * 0.9, 1) * 16 * r, noise(f * 0.9, 2) * 16 * r]; post.sat = 1 - 0.5 * r; post.fade = 1 - 0.75 * prog(f, DROP - 5, DROP - 1);
  } else if (f < RUN) {                                             // the drop: a shot a beat
    const k = Math.floor((f - DROP) / BEAT), f0 = DROP + k * BEAT, g = f - f0, v = velo(g);
    const cut = [['rush21', 196 + 60 * v, 1.02], ['planet21', 6 + 50 * v, 1.12], ['forest21', 8 + 62 * v, 1.0], ['run21c', 2 + 58 * v, 1.0]][k];
    await foot(ctx, cut[0], cut[1], { scale: cut[2] + 0.14 * hit(f, f0, 5) });
    shade(ctx, 0.52, 760, 0.42);
    big(ctx, ['SATURN', 'NAD', 'TWOJĄ', 'GŁOWĄ'][k], 540, k === 0 ? 520 : 500, f, f0, { size: k === 0 ? 210 : 230, fill: k === 0 ? HOT : k % 2 ? SNOW : HOT, glow: k === 0 ? 'rgba(255,140,40,.9)' : null });
    if (k === 0) E.sparks(ctx, f, DROP, 540, 760, { n: 110, power: 1.5, life: 40 });
    plus(ctx, 'TO NIEBO I SKRZYDŁA: HAMMER+', f, DROP + 6);
    post.flash = (k ? 0.24 : 0.85) * hit(f, f0, k ? 2.5 : 4); post.flashColor = k ? '#fff' : '#ffd9a0'; post.split = (k ? 9 : 18) * hit(f, f0, 5); post.shift = [noise(f * 1.3, 3) * 26 * hit(f, f0, 6), noise(f * 1.3, 4) * 26 * hit(f, f0, 6)]; post.rot = 0.02 * hit(f, f0, 6) * (k % 2 ? -1 : 1); post.bloom = 0.35 + 0.5 * hit(f, DROP, 12);
  } else if (f < STOP) {                                            // the run
    const a = f < RUN + 36, f0 = a ? RUN : RUN + 36 + Math.floor((f - RUN - 36) / BEAT) * BEAT, k = Math.floor((f - RUN - 36) / BEAT), g = f - f0;
    if (a) await foot(ctx, 'burn21', 8 + 86 * velo(g, 36), { scale: 1.05 + 0.1 * hit(f, RUN, 6) });
    else await foot(ctx, 'run21', [24, 92, 158][k] + 64 * velo(g), { scale: [1.12, 1.04, 1.16][k] + 0.12 * hit(f, f0, 5), cy: 0.42 });
    shade(ctx, 0.5, 740, 0.42);
    if (a) big(ctx, 'A ZA TOBĄ', 540, 500, f, RUN, { size: 150, fill: SNOW });
    else { big(ctx, 'OGIEŃ', 540, 540, f, RUN + 36, { size: 250, glow: 'rgba(255,110,20,.95)' }); E.embers(ctx, f, { n: 60, seed: 5, speed: 1.6, alpha: 0.9 }); }
    plus(ctx, 'SMUGA OGNIA: HAMMER+', f, RUN + 40);
    post.flash = 0.22 * hit(f, f0, 2.5); post.flashColor = '#ffcf90'; post.split = 8 * hit(f, f0, 5); post.shift = [noise(f, 5) * 20 * hit(f, f0, 6), noise(f, 6) * 20 * hit(f, f0, 6)]; post.radial = 0.06 * hit(f, f0, 6);
  } else if (f < PANEL) {                                           // stop: the friend asks
    const g = f - STOP;
    await foot(ctx, 'run21', 222, { scale: 1.16 + 0.0012 * g, cy: 0.42, look: `brightness(${0.62}) contrast(1.1) saturate(${lerp(1.2, 0.12, prog(f, STOP, STOP + 6))}) blur(${3 * prog(f, STOP, STOP + 8)}px)` });
    shade(ctx, 0.45, 700, 0.4);
    message(ctx, 'KUMPEL', 'EEE… CO?!', 470, f, STOP + 12, { size: 62 });
    message(ctx, 'KUMPEL', 'JAK TY TO MASZ?!', 640, f, STOP + 34, { size: 68 });
    message(ctx, 'TY', 'DWA KLIKI', 860, f, REPLY, { mine: true, size: 84 });
    post.vig = 0.5; post.split = 12 * hit(f, STOP, 4); post.zoom = 1 + 0.05 * hit(f, STOP + 34, 5) + 0.05 * hit(f, REPLY, 5); post.glitch = 0.7 * hit(f, STOP, 4);
  } else if (f < THERE) {                                           // two clicks
    const e = ease.outExpo(prog(f, PANEL, PANEL + 16)), one = f < CLICK1 + 10, i = f < CLICK1 ? lerp(0, 12, prog(f, PANEL, CLICK1)) : f < CLICK2 ? lerp(12, 99, inOut(prog(f, CLICK1, CLICK2))) : 99 + (f - CLICK2) * 0.8;
    await foot(ctx, 'night21', 30 + (f - PANEL) * 0.4, { scale: 1.2, look: 'blur(14px) brightness(.55) saturate(1.3)' });
    const z = inOut(prog(f, CLICK1 + 6, CLICK2 - 8));
    await panel(ctx, 'panel21', i, { u: lerp(0.36, 0.665, z), v: lerp(0.3, 0.52, z), zoom: lerp(1.9, 3.1, z), e, tilt: 0.6 * Math.sin(f * 0.05) });
    big(ctx, one ? 'KLIK' : f < CLICK2 ? 'WYBIERASZ' : 'KLIK', 540, 400, f, one ? CLICK1 - 1 : f < CLICK2 ? CLICK1 + 10 : CLICK2, { size: one || f >= CLICK2 ? 210 : 130, fill: f >= CLICK2 ? HOT : SNOW });
    if (f < CLICK1) label(ctx, 'Prawy Shift → Świat → Niebo', 540, 380, f, PANEL + 4, { size: 48, bg: INK, ink: GOLD });
    ring(ctx, f, CLICK1, 725, 785); ring(ctx, f, CLICK2, 560, 940);
    for (const c of [CLICK1, CLICK2]) { post.zoom += 0.06 * hit(f, c, 5); post.split += 7 * hit(f, c, 4); }
    post.flash = 0.2 * hit(f, PANEL, 4); if (f > THERE - 8) { post.radial = 0.14 * prog(f, THERE - 8, THERE); post.zoom += 0.2 * prog(f, THERE - 8, THERE) ** 2; }
  } else if (f < VIOLET) {                                          // there it is
    const a = f < THERE + 48, f0 = a ? THERE : THERE + 48, g = f - f0;
    if (a) await foot(ctx, 'planet21', 10 + 92 * velo(g, 48), { scale: 1.02 + 0.18 * hit(f, f0, 8) }); else await foot(ctx, 'run21c', 40 + 100 * velo(g, 48), { scale: 1.03 + 0.12 * hit(f, f0, 6) });
    shade(ctx, 0.5, 740, 0.42);
    if (a) big(ctx, 'I JUŻ.', 540, 520, f, THERE, { size: 260, glow: 'rgba(255,140,40,.9)' }); else { big(ctx, 'BEZ RESTARTU', 540, 440, f, f0, { size: 130, fill: SNOW }); big(ctx, 'BEZ KOMEND', 540, 590, f, f0 + 24, { size: 150 }); }
    if (a) E.sparks(ctx, f, THERE, 540, 700, { n: 90, power: 1.4, life: 36 });
    plus(ctx, 'NIEBO, SKRZYDŁA, SMUGA: HAMMER+', f, THERE + 6);
    post.flash = (a ? 0.8 : 0.22) * hit(f, f0, a ? 4 : 3); post.flashColor = '#ffe0b0'; post.split = 12 * hit(f, f0, 5); post.shift = [noise(f, 8) * 22 * hit(f, f0, 7), noise(f, 9) * 22 * hit(f, f0, 7)]; post.bloom = 0.35 + 0.4 * hit(f, f0, 10);
  } else if (f < SWAP) {                                            // the third click: violet
    if (f < PROSZE) {
      const e = ease.outExpo(prog(f, VIOLET, VIOLET + 12));
      await foot(ctx, 'run21c', 140, { scale: 1.15, look: 'blur(14px) brightness(.5) saturate(1.2)' });
      await panel(ctx, 'panelc21', f < CLICK3 ? lerp(8, 33, prog(f, VIOLET, CLICK3)) : 33 + (f - CLICK3) * 0.7, { u: 0.36, v: 0.62, zoom: 3, e, tilt: 0.5 * Math.sin(f * 0.06), glow: VIOLET_ });
      big(ctx, 'WOLISZ FIOLET?', 540, 400, f, VIOLET + 2, { size: 130, fill: COLD }); ring(ctx, f, CLICK3, 540, 960, '#d9b3ff');
      post.zoom += 0.06 * hit(f, CLICK3, 5) + 0.2 * prog(f, PROSZE - 7, PROSZE) ** 2; post.radial = 0.14 * prog(f, PROSZE - 7, PROSZE); post.split = 7 * hit(f, CLICK3, 4);
    } else {
      const g = f - PROSZE;
      await foot(ctx, 'violb21', 116 + 92 * velo(g, 48), { scale: 1.02 + 0.18 * hit(f, PROSZE, 8) });
      shade(ctx, 0.42, 740, 0.4); big(ctx, 'PROSZĘ.', 540, 520, f, PROSZE, { size: 220, fill: COLD, glow: 'rgba(170,90,255,.95)' });
      E.sparks(ctx, f, PROSZE, 540, 700, { n: 90, power: 1.4, life: 36, color: '200,150,255' }); plus(ctx, 'TO NIEBO TEŻ: HAMMER+', f, PROSZE + 6);
      post.flash = 0.8 * hit(f, PROSZE, 4); post.flashColor = '#d9b3ff'; post.split = 14 * hit(f, PROSZE, 5); post.shift = [noise(f, 8) * 22 * hit(f, PROSZE, 7), noise(f, 9) * 22 * hit(f, PROSZE, 7)]; post.bloom = 0.35 + 0.5 * hit(f, PROSZE, 10);
    }
  } else if (f < PHOTO) {                                           // orange, violet, orange, violet
    const k = Math.floor((f - SWAP) / 12), f0 = SWAP + 12 * k, g = f - f0, v = k % 2 === 1, late = f >= SWAP + 48;
    if (v) await foot(ctx, 'viol21', 20 + 18 * k + 24 * velo(g, 12), { scale: 1.02 + 0.1 * hit(f, f0, 4) }); else await foot(ctx, 'run21c', 16 + 16 * k + 24 * velo(g, 12), { scale: 1.02 + 0.1 * hit(f, f0, 4) });
    shade(ctx, 0.52, 760, 0.42);
    big(ctx, late ? '6 ZA DARMO' : '28 NIEB', 540, 520, f, late ? SWAP + 48 : SWAP, { size: late ? 170 : 220, fill: v ? COLD : HOT });
    label(ctx, late ? 'dla każdego, bez Hammer+' : 'w jednym panelu', 540, 650, f, late ? SWAP + 52 : SWAP + 8, { size: 44, out: late ? null : SWAP + 48 });
    post.flash = 0.16 * hit(f, f0, 2); post.flashColor = v ? '#c08bff' : '#ffb347'; post.split = 6 * hit(f, f0, 4); post.zoom = 1 + 0.03 * hit(f, f0, 4);
  } else if (f < END) {                                             // the photo mode
    const k = f < SHOTS[1] ? 0 : f < SHOTS[2] ? 1 : 2, f0 = SHOTS[k], g = f - f0;
    if (k === 1) { await still(ctx, 'space', { scale: 1.36, y: 960, k: 0.0014 * g, look: 'brightness(1.25) contrast(1.1) saturate(1.2)' }); stars(ctx, f, 80); }
    else { await still(ctx, 'desert', { scale: k ? 2.0 : 1.36, y: k ? 940 : 960, cx: k ? 985 : 960, k: 0.0014 * g, look: 'contrast(1.12)' }); if (k === 0) light(ctx, 0.35); }
    shade(ctx, 0.5, 700, 0.5);
    // the viewfinder
    const b = 74 + 30 * hit(f, f0, 5), L = 90; ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.globalAlpha = 0.9;
    for (const [x, y, sx, sy] of [[b, 690, 1, 1], [W - b, 690, -1, 1], [b, 1330, 1, -1], [W - b, 1330, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x + L * sx, y); ctx.lineTo(x, y); ctx.lineTo(x, y + L * sy); ctx.stroke(); }
    ctx.restore();
    big(ctx, 'F6', 540, 420, f, PHOTO, { size: 210, fill: GOLD ? HOT : SNOW }); big(ctx, 'I MASZ FOTĘ', 540, 580, f, SHOTS[1], { size: 130, fill: SNOW });
    post.flash = 0.95 * hit(f, f0, 3.2); post.flashColor = '#ffffff'; post.zoom = 1 + 0.06 * hit(f, f0, 6);
  } else {                                                          // the end card
    const g = f - END, a = 1 - prog(f, LOOP, LOOP + 8), back = prog(f, LOOP, TOTAL);
    await foot(ctx, 'violb21', 10 + g * 0.72, { scale: 1.16 + 0.0004 * g, look: 'brightness(.62) contrast(1.1) saturate(1.35) blur(5px)' });
    if (back > 0) { ctx.save(); ctx.globalAlpha = 1; const s = lerp(1.25, 1, ease.outExpo(prog(f, LOOP + 8, TOTAL - 1))); if (f >= LOOP + 8) await coverArt(ctx, f - TOTAL, 1, s); ctx.restore(); }
    if (f < LOOP + 8) {
      shade(ctx, 0.62, 900, 0.6); E.embers(ctx, f, { n: 60, seed: 11, speed: 1, alpha: 0.9 * a });
      const e = ease.outBack(prog(f, END, END + 16), 1.3), sw = f < END + 48 ? 0 : hit(f, END + 48, 9);
      E.setHammer({ pos: E.px(500, 820 + 12 * Math.sin(f * 0.06) + (1 - e) * -1000, 60), rot: [10 + 26 * sw, 26 + 20 * Math.sin(f * 0.035), 32 - 30 * sw], voxel: 27, heat: 0.12 + 0.12 * Math.sin(f * 0.1) + 0.6 * sw, alpha: a, pivot: 5 }); E.draw3d(ctx);
      if (a > 0.5) {
        big(ctx, 'TWOJE NIEBO.', 540, 400, f, END, { size: 128, fill: SNOW }); big(ctx, 'TWOJE ZASADY.', 540, 540, f, END + 24, { size: 128 });
        label(ctx, 'Hammer Launcher – za darmo', 470, 1085, f, END + 48, { size: 42, bg: INK, ink: GOLD });
        label(ctx, 'hammerclient.com', 470, 1190, f, END + 72, { size: 66, bg: GOLD, ink: '#1c0a00' });
        E.sparks(ctx, f, END + 48, 500, 1000, { n: 70, power: 1.1, life: 34 });
      }
    }
    post.flash = 0.5 * hit(f, END, 4) + 0.7 * hit(f, LOOP + 8, 3); post.flashColor = f > LOOP ? '#fff' : '#d9b3ff'; post.split = 10 * hit(f, END, 6) + 6 * hit(f, END + 48, 5); post.zoom = 1 + 0.08 * hit(f, END, 6) + 0.05 * hit(f, END + 48, 5); post.bloom = 0.45;
  }
  if (MISSING.size) { ctx.save(); ctx.fillStyle = 'red'; ctx.font = '40px sans-serif'; ctx.fillText(`BRAK: ${[...MISSING].join(', ')}`, 60, 1880); ctx.restore(); }
}

window.renderFrame = async (f) => {
  const ctx = E.comp.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
  MISSING.clear();
  const post = { ...E.POST0, vig: 0.28, center: [0.5, 0.5], grain: 0.014 };
  await draw(ctx, f, post);
  E.finish(f, post);
};
window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
window.renderCover = async () => { await window.renderFrame(0); return document.getElementById('out').toDataURL('image/png'); };
await E.fonts();
window.ready = true;
