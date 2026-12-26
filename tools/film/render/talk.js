// What a talking film needs on top of voxel.js: the lines (word by word, the same clock as audiotalk.py), the captions, the
// comment cards, the transitions between the scenes.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, hit } = E;
const VOWELS = /[aąeęioóuyAĄEĘIOÓUY]/g;
/** How long a word is said, in frames – audiotalk.py counts the same. */
export const wordLen = (w) => 6 + 5 * Math.max(1, (w.replace(/i(?=[aąeęioóuy])/gi, '').match(VOWELS) ?? []).length) + (/[.,!?…]$/.test(w) ? 5 : 0);
/** lines: [{ f, t: 'TEXT with *marked* words', face?, who? }] → words with their frames. */
export function schedule(lines) {
  return lines.map((l) => { let f = l.f; const words = l.t.split(' ').map((raw) => { const mark = /^\*.*\*[.,!?…]*$/.test(raw), text = raw.replace(/\*/g, ''), w = { text, mark, f0: f, f1: f + wordLen(text) }; f = w.f1; return w; }); return { ...l, words, end: f }; });
}
export const lineAt = (S, f) => S.findLast((l) => f >= l.f - 1 && f < (l.until ?? l.end + 16)) ?? null;
/** 0…1: how open the mouth is now (null: nobody talks). */
export function talking(S, f, who = null) {
  const l = lineAt(S, f); if (!l || (who && (l.who ?? 'bot') !== who)) return 0;
  const w = l.words.find((x) => f >= x.f0 && f < x.f1 - 2); if (!w) return 0;
  return clamp(0.35 + 0.65 * Math.abs(Math.sin((f - w.f0) * 0.62)) * (0.7 + 0.3 * hash(Math.floor(f / 3))));
}
const HOT = ['#fff6d8', '#ffd36a', '#ff9a2e', '#ff6a1c'], RED = ['#ffd9cf', '#ff8a70', '#ff4a34', '#d81f1f'], GREEN = ['#eaffdf', '#a8f58a', '#4fd84a', '#1fa83a'], WHITE = ['#ffffff', '#ffffff', '#e9e2f4'];
export const FILL = { hot: HOT, red: RED, green: GREEN, white: WHITE };
/** The caption: the words of the line so far, the one being said jumps; two rows at most, a row holds what fits. */
export function caption(ctx, S, f, { y = 560, size = 96, width = 860, x = 540 } = {}) {
  const l = lineAt(S, f); if (!l) return;
  ctx.save(); ctx.font = `900 ${size}px Montserrat`;
  // rows are made of the whole line, so nothing jumps to the next row while it is said
  const rows = [[]]; let w = 0; const gap = size * 0.4, big = l.size ?? 1;
  for (const wd of l.words) { const ww = ctx.measureText(wd.text).width * (wd.mark ? 1.12 : 1) * big; if ((w && w + gap + ww > width) || (wd.br)) { rows.push([]); w = 0; } rows.at(-1).push({ ...wd, w: ww }); w += (w ? gap : 0) + ww; }
  // pages of two rows
  const pages = []; for (let i = 0; i < rows.length; i += 2) pages.push(rows.slice(i, i + 2));
  const page = pages.findLast((p) => f >= p[0][0].f0) ?? pages[0], out = 1 - prog(f, (l.until ?? l.end + 16) - 5, l.until ?? l.end + 16);
  ctx.restore();
  page.forEach((row, r) => {
    const total = row.reduce((a, b) => a + b.w, 0) + gap * (row.length - 1); let left = x - total / 2; const k = Math.min(1, width / total);
    for (const wd of row) {
      const g = f - wd.f0, cx = x + (left + wd.w / 2 - x) * k; left += wd.w + gap;
      if (g < 0) continue;
      const pop = g < 5 ? lerp(0.35, 1.16, ease.outCubic(g / 5)) : g < 10 ? lerp(1.16, 1, (g - 5) / 5) : 1, now = f < wd.f1, fill = wd.mark ? FILL[l.fill ?? 'hot'] : now ? ['#ffffff', '#fff3c9', '#ffe08a'] : WHITE;
      E.type(ctx, wd.text, cx, y + r * size * 1.16 * big + (g < 5 ? (1 - g / 5) * 40 : 0), { size: size * big * k * (wd.mark ? 1.12 : 1), fill, stroke: '#120a08', lineWidth: size * 0.2, shadow: 'rgba(0,0,0,.6)', scale: pop, rot: (hash(wd.f0) - 0.5) * 0.05 * (g < 10 ? 1.6 - g / 16 : 1), alpha: out, skew: -0.06, glow: wd.mark ? { hot: 'rgba(255,140,30,.7)', red: 'rgba(255,50,30,.8)', green: 'rgba(70,230,80,.7)', white: null }[l.fill ?? 'hot'] : null });
    }
  });
}
/** A comment under a film, as the app draws it – nobody's: no name, a grey head. */
export function comment(ctx, str, x, y, f, f0, { rot = -0.03, scale = 1, out = null, stamp = null, stampAt = 0, seed = 1, dark = true } = {}) {
  if (f < f0 || (out != null && f > out + 14)) return;
  const e = ease.outBack(prog(f, f0, f0 + 10), 1.6), o = out == null ? 0 : ease.inCubic(prog(f, out, out + 14));
  ctx.save(); ctx.translate(x, y - o * 260); ctx.rotate(rot + (1 - e) * 0.2 + o * 0.5); ctx.scale(e * scale, e * scale); ctx.globalAlpha = 1 - o;
  ctx.font = '800 50px Montserrat'; const words = str.split(' '), rows = ['']; for (const w of words) { const t = rows.at(-1) ? `${rows.at(-1)} ${w}` : w; if (ctx.measureText(t).width > 590 && rows.at(-1)) rows.push(w); else rows[rows.length - 1] = t; }
  const w = Math.max(430, Math.max(...rows.map((r) => ctx.measureText(r).width)) + 200), h = 130 + rows.length * 60;
  ctx.fillStyle = 'rgba(0,0,0,.45)'; E.roundRect(ctx, -w / 2 + 8, -h / 2 + 14, w, h, 34); ctx.fill();
  ctx.fillStyle = dark ? '#1d1c24' : '#ffffff'; E.roundRect(ctx, -w / 2, -h / 2, w, h, 34); ctx.fill(); ctx.strokeStyle = dark ? '#3d3b4a' : '#d9d6e6'; ctx.lineWidth = 3; ctx.stroke();
  const L = -w / 2 + 40, col = ['#6d6a80', '#7f6a6a', '#5f7480'][seed % 3];
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(L + 38, -h / 2 + 66, 40, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(L + 38, -h / 2 + 54, 14, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(L + 38, -h / 2 + 92, 25, 16, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = dark ? '#9a97ab' : '#8a879a'; ctx.font = '700 28px Montserrat'; ctx.fillText('komentarz', L + 100, -h / 2 + 52);
  ctx.fillStyle = dark ? '#fff' : '#14131a'; ctx.font = '800 50px Montserrat'; rows.forEach((r, i) => ctx.fillText(r, L + 100, -h / 2 + 112 + i * 60));
  if (stamp && f >= stampAt) { const s = lerp(3, 1, ease.outExpo(prog(f, stampAt, stampAt + 6))); ctx.translate(w * 0.36, h * 0.4); ctx.rotate(-0.14); ctx.scale(s * 0.8, s * 0.8); ctx.globalAlpha *= clamp((f - stampAt + 1) / 3); ctx.font = '900 92px Montserrat'; ctx.textAlign = 'center'; const sw = ctx.measureText(stamp).width + 60, c = stamp === 'PRAWDA' || stamp === 'TAK' ? '#3ddc5a' : '#ff3b2e'; ctx.strokeStyle = c; ctx.lineWidth = 12; ctx.fillStyle = 'rgba(20,8,8,.35)'; E.roundRect(ctx, -sw / 2, -62, sw, 124, 18); ctx.fill(); ctx.stroke(); ctx.fillStyle = c; ctx.textBaseline = 'middle'; ctx.fillText(stamp, 0, 6); }
  ctx.restore();
}
/** Plate with a short text (a label, an address). */
export function plate(ctx, str, x, y, f, f0, { size = 60, bg = '#ffd36a', ink = '#1c0a00', out = null, line = null, icon = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 9), 1.7); ctx.save(); ctx.translate(x, y); ctx.scale(e, e); ctx.font = `900 ${size}px Montserrat`;
  const w = ctx.measureText(str).width + size * 0.95, h = size * 1.6; ctx.fillStyle = 'rgba(0,0,0,.4)'; E.roundRect(ctx, -w / 2 + 6, -h / 2 + 10, w, h, size * 0.36); ctx.fill(); ctx.fillStyle = bg; E.roundRect(ctx, -w / 2, -h / 2, w, h, size * 0.36); ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = 5; ctx.stroke(); }
  ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, 0, size * 0.05); ctx.restore(); void icon;
}
export function shade(ctx, top = 0.4, h = 760, bottom = 0.35, tint = '12,6,14') {
  let g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(${tint},${top})`); g.addColorStop(1, `rgba(${tint},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, h);
  g = ctx.createLinearGradient(0, H - 560, 0, H); g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${bottom})`); ctx.fillStyle = g; ctx.fillRect(0, H - 560, W, 560);
}
/** Into and out of a scene [a, b): 'whip' (the camera is thrown aside), 'zoom', 'flash', 'smash'. */
export function cut(post, f, a, b, { inn = 'whip', out = 'whip', dir = 1, color = '#ffffff' } = {}) {
  const i = 1 - prog(f, a, a + 7), o = prog(f, b - 6, b);
  if (inn === 'whip' && i > 0) { const k = i * i; post.shift = [post.shift[0] + 520 * k * dir, post.shift[1]]; post.blur = [150 * i, 0]; }
  if (inn === 'zoom' && i > 0) { post.zoom *= 1 + 0.5 * i * i; post.radial = 0.2 * i; }
  if (inn === 'flash') { post.flash = Math.max(post.flash, 0.9 * hit(f, a, 3)); post.flashColor = color; }
  if (inn === 'smash') { post.flash = Math.max(post.flash, 0.5 * hit(f, a, 2.5)); post.flashColor = color; post.split = Math.max(post.split, 16 * hit(f, a, 5)); post.zoom *= 1 + 0.16 * hit(f, a, 5); }
  if (out === 'whip' && o > 0) { const k = o * o; post.shift = [post.shift[0] - 520 * k * dir, post.shift[1]]; post.blur = [150 * o, 0]; }
  if (out === 'zoom' && o > 0) { post.zoom *= 1 + 0.6 * o * o; post.radial = 0.22 * o; }
}
