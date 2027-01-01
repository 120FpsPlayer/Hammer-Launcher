// What the films #24 – #29 share: footage, big letters, what is said (a few words at a time), the end card, the frame loop.
// Every film keeps its own timeline (film24.js …); numbers are frames of the 60 fps film.
import * as E from '/render/engine.js';
export { E };
export const { W, H, clamp, lerp, prog, ease, noise, hit } = E;
export const INK = '#120a06', GOLD = '#ffc24a', ORANGE = '#ff8a2a', WHITE = '#ffffff';
export const F_GOLD = ['#fff6da', '#ffe08a', '#ffc24a', '#ff9a2a', '#ff7a1a'], F_FIRE = ['#fffbe6', '#ffe48a', '#ffb03a', '#ff6a1f', '#e0330f'], F_WHITE = ['#ffffff', '#ffffff', '#ffe9d2'], F_ICE = ['#ffffff', '#d8f6ff', '#7fd8ff', '#2f9dff'], F_PINK = ['#ffffff', '#ffe0f2', '#ff9ad2', '#ff4fa6'], F_RED = ['#fff0ea', '#ffb09a', '#ff5a3a', '#d8200f'], F_LIME = ['#fbffe8', '#e0ff9a', '#9df04a', '#3fbf3a'], F_VIO = ['#ffffff', '#ecdcff', '#b98aff', '#7a3cff'];
const pad4 = (n) => String(n).padStart(4, '0'), COUNTS = window.CLIP_COUNTS ?? {}; export const MISSING = new Set();
export const has = (clip) => (COUNTS[clip] ?? 0) > 0, count = (clip) => COUNTS[clip] ?? 0;
export const pic = (clip, i) => { if (!has(clip)) { MISSING.add(clip); return null; } return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, COUNTS[clip] - 1) + 1)}.jpg`); };
/** Fills the rect with a picture, zoomed about (cx, cy) of it; y0 / cut = rows left out above and below. */
export function put(ctx, im, { z = 1, cx = 0.5, cy = 0.5, x = 0, y = 0, w = W, h = H, y0 = 0, cut = 0, look = null, alpha = 1, mirror = false } = {}) {
  if (!im) return; const ih = im.height - y0 - cut, k = Math.max(w / im.width, h / ih) * z, sw = w / k, sh = h / k, sx = clamp(cx * im.width - sw / 2, 0, im.width - sw), sy = y0 + clamp(cy * ih - sh / 2, 0, ih - sh);
  ctx.save(); ctx.globalAlpha *= alpha; ctx.imageSmoothingQuality = 'high'; if (look) ctx.filter = look; if (mirror) { ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); } ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h); ctx.restore();
}
const GAME = 'contrast(1.07) saturate(1.2)';
/** The game (its window is 2040 rows high: the hotbar stays outside). */
export const game = async (ctx, clip, i, o = {}) => put(ctx, await pic(clip, i), { y0: 34, cut: 110, look: GAME, ...o });
/** A shot of the 3D room or world: n = its picture, 30 a second, from 1. */
const rough = async (name, n) => { for (let k = 1 + 6 * Math.floor((Math.max(1, n) - 1) / 6); k > 0; k -= 6) { const im = await E.img(`/work/story/draft/${name}/${pad4(k)}.jpg`).catch(() => null); if (im) return im; } return null; };
export const shot = async (ctx, name, n, o = {}) => put(ctx, window.DRAFT ? await rough(name, n) : await pic(`3d-${name}`, n - 1), { look: 'contrast(1.05) saturate(1.22) brightness(.89)', ...o });
/** The picture of a cover: the same moment in full size and without the blur of movement (work/story/covers), else the film's own. */
export const poster = async (ctx, name, n, o = {}) => { const im = await E.img(`/work/story/covers/${name}.jpg`).catch(() => null); return im ? put(ctx, im, { look: 'contrast(1.03) saturate(1.22) brightness(.87)', ...o }) : shot(ctx, name, n, o); };
export const back = (t, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
export function solid(ctx) { ctx.save(); ctx.filter = 'saturate(1.75) contrast(1.12) brightness(.97) drop-shadow(0 18px 26px rgba(0,0,0,.65))'; E.draw3d(ctx); ctx.restore(); }
export function shade(ctx, top = 0.6, bottom = 0.6, h1 = 700, h2 = 800, tint = '14,7,3') {
  let g = ctx.createLinearGradient(0, 0, 0, h1); g.addColorStop(0, `rgba(${tint},${top})`); g.addColorStop(1, `rgba(${tint},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, h1);
  g = ctx.createLinearGradient(0, H - h2, 0, H); g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${bottom})`); ctx.fillStyle = g; ctx.fillRect(0, H - h2, W, h2);
}
/** Letters that come down white hot and cool to their colour. */
export function forged(ctx, str, y, f, f0, { x = W / 2, size = 130, max = 796, out = null, fill = F_GOLD, skew = -0.08, sparks = true, glow = '255,140,40', ink = INK } = {}) {
  if (f < f0 || (out != null && f >= out)) return; const heat = Math.exp(-(f - f0) / 9);
  E.slam(ctx, str, x, y, f, f0, { size, maxWidth: max, fill: heat > 0.35 ? '#ffffff' : fill, stroke: ink, lineWidth: size * 0.17, skew, frames: 7, from: 2.2, out, glow: `rgba(${glow},${0.4 + 0.5 * heat})` });
  if (sparks && heat > 0.05) E.sparks(ctx, f, f0 + 2, x, y - size * 0.3, { n: 40, power: 0.9, life: 26, seed: f0 });
}
export function pill(ctx, str, x, y, size = 36, a = 1, { bg = 'rgba(20,10,4,.84)', fill = GOLD, line = 'rgba(255,194,74,.8)' } = {}) {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.font = `800 ${size}px Montserrat`; const w = ctx.measureText(str).width + size * 1.6, h = size * 1.8; E.roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = line; ctx.stroke(); ctx.fillStyle = fill; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y + size * 0.05); ctx.restore();
}
export const FREE = { bg: 'rgba(12,40,18,.88)', fill: '#a9ffbb', line: '#6fe08a' };
/** A name (one or two lines) and, when it is a thing of the Szafa, an honest tag under it. */
export function title(ctx, a, b, f, f0, f1, { y = 380, size = 140, size2 = null, fill = F_GOLD, fill2 = F_WHITE, tag = null, tagLook, sub = null, glow, max, x } = {}) {
  if (f < f0 || f >= f1) return; forged(ctx, a, y, f, f0, { size, out: f1, fill, glow, max, x }); let y1 = y; if (b) { y1 = y + (size2 ?? size) * 0.98; forged(ctx, b, y1, f, f0 + 7, { size: size2 ?? size * 0.94, out: f1, fill: fill2, glow, max, x }); }
  const k = (d) => ease.outCubic(prog(f, f0 + d, f0 + d + 9)) * (1 - prog(f, f1 - 5, f1)); if (sub) { y1 += 74; E.type(ctx, sub, W / 2, y1, { size: 48, weight: 800, maxWidth: 760, alpha: k(8), lineWidth: 11 }); } if (tag) pill(ctx, tag, W / 2, y1 + 78, 36, k(11), tagLook);
}
/** What is said: a few words at a time, the word at work in gold. VOICE = { id: frame }, WORDS = { id: text }, WHO = { id: colours }. */
export function captions(ctx, f, { VOICE, WORDS, MOUTH, y = () => 1172, WHO = {}, size = 92 }) {
  const said = Object.entries(VOICE).filter(([k, f0]) => WORDS[k] && f >= f0 - 1).sort((a, b) => a[1] - b[1]).slice(-1);
  for (const [k, f0] of said) {
    const len = (MOUTH[k]?.sec ?? 1.2) * 60; if (f > f0 + len + 10) continue;
    const words = WORDS[k].split(' '), w = words.map((x) => x.replace(/[^\p{L}]/gu, '').length + (/[…!?,]/.test(x) ? 2.4 : 1.1)), all = w.reduce((a, b) => a + b, 0); let acc = 0; const at = w.map((x) => { const a = acc; acc += x; return f0 + (a / all) * len; });
    let cur = 0; at.forEach((a, i) => { if (f >= a) cur = i; });
    const groups = []; let g = []; words.forEach((x, i) => { g.push(i); const n = g.reduce((a, j) => a + words[j].length, 0); if (/[!?…]$/.test(x) || n > 13 || (words[i + 1] && n + words[i + 1].length > 17)) { groups.push(g); g = []; } }); if (g.length) groups.push(g);
    const G = groups.find((x) => x.includes(cur)), t0 = at[G[0]], pop = f < t0 + 7 ? back(prog(f, t0 - 1, t0 + 7), 2.2) : 1, out = 1 - prog(f, f0 + len + 4, f0 + len + 10), hot = WHO[k] ?? F_GOLD;
    ctx.save(); ctx.globalAlpha = out; ctx.translate(y(f, k) > 760 ? 505 : W / 2, y(f, k)); ctx.scale(pop, pop); ctx.font = `900 ${size}px Montserrat`; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; const gap = 26, ws = G.map((i) => ctx.measureText(words[i].toUpperCase()).width), tw = ws.reduce((a, b) => a + b, 0) + gap * (G.length - 1); const mw = y(f, k) > 760 ? 655 : 790; if (tw > mw) ctx.scale(mw / tw, mw / tw); let x = -tw / 2;
    G.forEach((i, n) => { const word = words[i].toUpperCase(), on = i === cur, k2 = on ? 1 + 0.07 * hit(f, at[i], 4) : 1; ctx.save(); ctx.translate(x + ws[n] / 2, 0); ctx.scale(k2, k2); ctx.textAlign = 'center'; ctx.lineWidth = 24; ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.strokeText(word, 0, 0); const gr = ctx.createLinearGradient(0, -size * 0.72, 0, 4); const c = on ? hot : ['#ffffff', '#fff6ee']; c.forEach((q, j) => gr.addColorStop(j / Math.max(1, c.length - 1), q)); ctx.fillStyle = gr; ctx.fillText(word, 0, 0); ctx.restore(); x += ws[n] + gap; });
    ctx.restore();
  }
}
export const HAMMER_OFF = () => E.setHammer({ pos: E.px(0, 0), alpha: 0 });
/** The end: the hammer, the name, the address. g = its own frame, a = how much of it is there. */
export function endCard(ctx, f, f0, { a = 1, head = 'HAMMER LAUNCHER', line = 'Pobierz za darmo – link w bio', small = null, fill = F_WHITE } = {}) {
  const g = f - f0; if (g < 0 || a <= 0) return; ctx.save(); ctx.globalAlpha = a; shade(ctx, 0.6, 0.8, 900, 1000); const e = ease.outBack(prog(g, 0, 14), 1.4);
  E.setHammer({ pos: E.px(540, 400 + (1 - e) * -900 + 12 * Math.sin(g * 0.07), 60), rot: [10, 28 + 20 * Math.sin(g * 0.05), 34], voxel: 30, heat: 0.04 + 0.6 * hit(g, 12, 7), alpha: a, pivot: 5, rim: 0.16, deep: 1 }); solid(ctx); HAMMER_OFF(); E.sparks(ctx, g, 12, 540, 600, { n: 100, power: 1.5, life: 46 });
  E.slam(ctx, head, 540, 660, f, f0 + 6, { size: 120, maxWidth: 780, fill, stroke: INK, lineWidth: 22, skew: -0.07 }); const p = (1 + 0.025 * Math.sin(g * 0.2)) * ease.outBack(prog(g, 16, 28), 1.6);
  if (p > 0) { ctx.save(); ctx.translate(530, 758); ctx.scale(p, p); ctx.shadowColor = ORANGE; ctx.shadowBlur = 70; const gr = ctx.createLinearGradient(0, -70, 0, 70); gr.addColorStop(0, '#ffd672'); gr.addColorStop(1, '#ff7a1f'); ctx.fillStyle = gr; E.roundRect(ctx, -355, -64, 710, 128, 38); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = '#1a0805'; ctx.font = '900 76px Montserrat'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('hammerclient.com', 0, 4, 650); ctx.restore(); }
  E.type(ctx, line, 530, 890, { size: 48, weight: 800, maxWidth: 650, alpha: a * prog(g, 28, 38), lineWidth: 11 }); if (small) E.type(ctx, small, 530, 955, { size: 36, weight: 700, maxWidth: 640, alpha: 0.9 * a * prog(g, 34, 44), lineWidth: 8 }); ctx.restore();
}
/** A cut that is felt: zoom, flash, split, shake. */
export function drop(post, f, f0, k = 1, color = '#ffd9a0') { post.zoom += 0.14 * k * hit(f, f0, 7); const fl = 0.7 * k * hit(f, f0, 4); if (fl > post.flash) { post.flash = fl; post.flashColor = color; } post.split = Math.max(post.split, 14 * k * hit(f, f0, 7)); post.shift = [post.shift[0] + 18 * k * noise(f * 1.1, 1) * hit(f, f0, 9), post.shift[1] + 18 * k * noise(f * 1.1, 2) * hit(f, f0, 9)]; }
export function cut(post, f, f0) { post.zoom += 0.05 * hit(f, f0, 5); post.flash = Math.max(post.flash, 0.16 * hit(f, f0, 2.5)); post.split = Math.max(post.split, 6 * hit(f, f0, 4)); }
export function cursor(ctx, x, y, f, clicks = [], s = 1.5) {
  for (const c of clicks) if (f >= c && f < c + 18) { const t = (f - c) / 18; ctx.save(); ctx.strokeStyle = `rgba(255,200,110,${1 - t})`; ctx.lineWidth = 10 * (1 - t) + 2; ctx.beginPath(); ctx.arc(x, y, 14 + 90 * ease.outCubic(t), 0, 7); ctx.stroke(); ctx.restore(); }
  const p = Math.max(0, ...clicks.map((c) => (f >= c - 3 && f < c + 5 ? 1 : 0))); ctx.save(); ctx.translate(x, y); ctx.scale(s * (1 - 0.14 * p), s * (1 - 0.14 * p)); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 44); ctx.lineTo(10, 34); ctx.lineTo(18, 52); ctx.lineTo(26, 48); ctx.lineTo(18, 31); ctx.lineTo(32, 31); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.lineWidth = 3; ctx.strokeStyle = '#1a0d05'; ctx.stroke(); ctx.restore();
}
/** A key of the keyboard, pressed at f0. */
export function keycap(ctx, str, x, y, f, f0, { size = 260, out = null } = {}) {
  if (f < f0 - 12 || (out != null && f >= out)) return; const e = ease.outBack(prog(f, f0 - 12, f0 - 3), 1.6), p = f >= f0 ? Math.exp(-(f - f0) / 7) : 0, d = 34 * (1 - p), s = size, a = out == null ? 1 : 1 - prog(f, out - 6, out); ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(e, e); ctx.rotate(-0.05);
  ctx.shadowColor = `rgba(255,150,40,${0.5 + 0.5 * p})`; ctx.shadowBlur = 50 + 70 * p; E.roundRect(ctx, -s / 2, -s / 2 + 34, s, s, s * 0.2); ctx.fillStyle = '#5a2a0a'; ctx.fill(); ctx.shadowBlur = 0; const g = ctx.createLinearGradient(0, -s / 2, 0, s / 2); g.addColorStop(0, '#fff3da'); g.addColorStop(0.5, '#ffd68a'); g.addColorStop(1, '#ffae4a'); E.roundRect(ctx, -s / 2, -s / 2 + 34 - d, s, s, s * 0.2); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#fff8ea'; ctx.stroke();
  ctx.fillStyle = '#2a1204'; ctx.font = `900 ${s * (str.length > 1 ? 0.48 : 0.62)}px Montserrat`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, 0, 40 - d); ctx.restore();
}
/** A part of a recorded window as a card with a golden edge: [sx, sy, sw, sh] in parts of the picture, the card w wide at (x, y); a = how much of it is there. */
export function card(ctx, im, [sx, sy, sw, sh], x, y, w, a = 1) {
  if (!im || a <= 0) return 0; const h = (w * sh * im.height) / (sw * im.width); ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.5); ctx.translate(0, (1 - ease.outBack(a, 1.3)) * 420); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; E.roundRect(ctx, x, y, w, h, 34); ctx.fillStyle = '#1a0c08'; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.save(); ctx.clip(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, sx * im.width, sy * im.height, sw * im.width, sh * im.height, x, y, w, h); ctx.restore(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,194,74,.8)'; E.roundRect(ctx, x, y, w, h, 34); ctx.stroke(); ctx.restore(); return h;
}
/** The frame loop: draw(ctx, f, post); cover(ctx) = the still of the cover. */
export async function film({ draw, cover, post0 = {} }) {
  const wipe = (ctx) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); MISSING.clear(); };
  const post = () => ({ ...E.POST0, shift: [0, 0], blur: [0, 0], vig: 0.28, center: [0.5, 0.5], grain: 0.012, bloom: 0.3, ...post0 });
  const lost = (ctx) => { if (MISSING.size) { ctx.save(); ctx.fillStyle = 'red'; ctx.font = '34px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(`BRAK: ${[...MISSING].join(', ')}`, 40, 1890); ctx.restore(); } };
  window.renderFrame = async (f) => { const ctx = E.comp.getContext('2d'); wipe(ctx); const p = post(); await draw(ctx, f, p); lost(ctx); E.finish(f, p); };
  window.grab = (q) => document.getElementById('out').toDataURL('image/jpeg', q);
  window.renderCover = async () => { const ctx = E.comp.getContext('2d'); wipe(ctx); const p = post(); await cover(ctx, p); E.finish(0, p); return document.getElementById('out').toDataURL('image/png'); };
  await E.fonts(); window.ready = true;
}
