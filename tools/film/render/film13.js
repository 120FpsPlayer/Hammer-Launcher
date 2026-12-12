// „ZNAJOMY WSZEDŁ DO GRY” – the timeline of TikTok #13 (the launcher's friends: the note above a full-screen game, the
// Znajomi page, joining a friend's world). 1080×1920, 60 fps, 11 bars of 108 frames (133.33 BPM, UK garage) = 1188
// frames = 19.8 s. The same grid as audio13.py. Frame 0 is the cover (window.renderCover renders exactly frame 0).
//
// What is real: the note (takes/note13 – the launcher's own src/renderer/note.html recorded frame by frame with its own
// slide-in and time bar, rec-note13.js) and the launcher (takes/launcher/zaproszenie13, znajomi13 – the launcher's own
// renderer with the mock backend, rec-launcher13.js). What is drawn here: the „other game” (our own voxel arena made
// with three.js – no real game, no brand), the monitor, the pointer in the game, the island of the payoff and the
// generic voxel heads (nobody real).
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, embers, sparks, speedLines, px } = E;

const BEAT = 27;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 11 * BAR; // 1188 frames
// the timeline (frames) – the same numbers as audio13.py
const PUNCH = 27; // the headline punches
const ZOOM = 54; // the headline flies off, the camera dives into the note
const STICK = 61; // NAWET NAD GRĄ NA PEŁNYM EKRANIE
const GAME = 108; // the other game, full screen
const GAME_HITS = [108, 135, 162, 243]; // targets tagged on the beats
const MONITOR = 189; // whip: the game is a screen, seen from outside
const NOTE_IN = 216; // the note slides in (its real chime)
const ESC = 324; // Esc: the game pauses, a pointer appears
const CLICK_NOTE = 378; // the click on the note
const MODAL = 405; // the invitation opens (take zaproszenie13 frame 6)
const ZAP_OFF = MODAL - 6; // film frame of take frame 0
const CLICK_DODAJ = ZAP_OFF + 87; // 486: „Dodaj serwer” (take frame 87)
const CLICK_GRAJ = ZAP_OFF + 141; // 540: „Graj” (take frame 141)
const TOGETHER = 567; // I GRACIE RAZEM
const HEADS = [581, 588];
const ZNAJOMI = 648; // the Znajomi page (take znajomi13 frame 0)
const STATUS = [675, 682, 689, 695]; // the four statuses light up
const PRIVACY = 756;
const CLICK_OFF = ZNAJOMI + 135; // 783 (take frame 135)
const CLICK_ON = ZNAJOMI + 162; // 810 (take frame 162)
const NOTIFY = 837;
const RECAP = [864, 891, 918];
const BUILD = 945;
const END = 972;
const END_LINES = [999, 1026, 1053];
const LOOP = TOTAL - 30; // 1158: back into the cover

const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 text stays inside x 130–810
const WHITE = ['#ffffff', '#ffffff', '#e6ecff'];
const GREEN = ['#d6ffe2', '#5eea8f', '#1fb85a'];
const ORANGE = ['#ffd08a', '#ff9a3c', '#f07a1c'];
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const G_RGB = '74,222,128';
const O_RGB = '255,154,60';
const I_RGB = '110,120,255';

// ───────────────────────────── footage ─────────────────────────────
const pad5 = (n) => String(n).padStart(5, '0');
const CLIPS = { zaproszenie13: 180, znajomi13: 220 };
const uiFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad5(clamp(Math.round(i), 0, CLIPS[clip] - 1))}.jpg`);
const NOTE_FRAMES = 330;
const noteFrame = (i) => E.img(`/takes/note13/f${pad5(clamp(Math.round(i), 0, NOTE_FRAMES - 1))}.png`);
const NOTE_REST = 60; // a take frame where the note is in place (the time bar a little run down)
const NOTE_AR = 1176 / 324;
const NOTE_DOT = [0.177, 0.673]; // the green „online” dot on the note's icon (u, v of the note picture)
// launcher takes (2000×2400): right of the sidebar (x ≥ 420 holds only its empty edge – the account chip ends at 220)
// and below the title bar (a developer's handle)
const PAGE_CROP = [420, 76, 1580, 2245];
const uvOf = (x, y) => [(x - PAGE_CROP[0]) / PAGE_CROP[2], (y - PAGE_CROP[1]) / PAGE_CROP[3]];
const BOX = {
  modal: [440, 598, 1120, 1205],
  head: [482, 778, 1036, 206],
  e4mc: [482, 1032, 1036, 153],
  go: [1229, 1696, 289, 76],
  done: [440, 793, 1120, 815],
  graj: [1356, 1501, 162, 76],
  friendsCard: [524, 917, 1416, 682],
  rows: [[562, 1047, 1340, 117], [562, 1180, 1340, 117], [562, 1312, 1340, 117], [562, 1445, 1340, 117]],
  dolacz: [1611, 1073, 181, 64],
  privacy: [524, 1631, 1416, 610],
  set1: [562, 1884, 1340, 139],
  set2: [562, 2023, 1340, 180],
};
const centre = (b) => uvOf(b[0] + b[2] / 2, b[1] + b[3] / 2);

// ───────────────────────────── helpers (as in film9.js) ─────────────────────────────
function kf(lf, keys) {
  if (lf <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (lf <= keys[i].t) {
      const a = keys[i - 1];
      const b = keys[i];
      const u = (b.ease ?? ease.outCubic)((lf - a.t) / (b.t - a.t));
      const out = {};
      for (const k of Object.keys(b)) {
        if (k === 't' || k === 'ease') continue;
        const va = a[k] ?? b[k];
        out[k] = Array.isArray(b[k]) ? b[k].map((x, j) => lerp(va[j], x, u)) : lerp(va, b[k], u);
      }
      return out;
    }
  }
  return keys[keys.length - 1];
}

const EMOJI = '"Noto Color Emoji"';
const HEAD = (w, s) => `${w} ${s}px Montserrat, ${EMOJI}, "DejaVu Sans", sans-serif`;
const PLATE = 'rgba(8,11,30,.9)';

/** A small caption on a dark glass plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', weight = 800, out = null, maxWidth = 680, edge = `rgba(${G_RGB},.8)` } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(weight, size);
  let tw = ctx.measureText(str).width;
  if (tw + size * 1.1 > maxWidth) {
    size *= (maxWidth - size * 1.1) / tw;
    ctx.font = HEAD(weight, size);
    tw = ctx.measureText(str).width;
  }
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = PLATE;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, yy + size * 0.05);
  ctx.restore();
}

function scrim(ctx, y0 = 180, y1 = 660, a = 0.62) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(4,6,18,${a})`);
  g.addColorStop(0.55, `rgba(4,6,18,${a * 0.8})`);
  g.addColorStop(1, 'rgba(4,6,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}

function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}
/** A point on a floating window (u, v of its picture), lifted dz along its normal → world position. */
function onWindow(info, u, v, dz = 0) {
  const off = new THREE.Vector3((u - 0.5) * info.w, (0.5 - v) * info.h, dz);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(info.rot[0]), THREE.MathUtils.degToRad(info.rot[1]), THREE.MathUtils.degToRad(info.rot[2]), 'ZYX'));
  return info.pos.clone().add(off);
}
/** World position → screen pixels. */
function toScreen(v) {
  const p = v.clone().project(E.camera);
  return [((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H];
}

/** A notification ping: a ring that grows and fades (green by default). */
function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 170, color = G_RGB, frames = 16, width = 9 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(${color},${(1 - u) ** 1.5})`;
  ctx.lineWidth = width * (1 - u) + 1;
  ctx.beginPath();
  ctx.arc(x, y, lerp(r0, r1, ease.outCubic(u)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
/** Pings every `every` frames (phase: how far the first ring is at frame 0). */
function pings(ctx, x, y, f, { every = BEAT, phase = 10, r0 = 20, r1 = 150, frames = 26, width = 7, color = G_RGB, from = -1e9 } = {}) {
  const k0 = Math.floor((f + phase) / every);
  for (let k = k0 - 1; k <= k0; k++) {
    const f0 = k * every - phase;
    if (f0 < from) continue;
    ring(ctx, x, y, f, f0, { r0, r1, frames, width, color });
  }
}

function rays(ctx, f, x, y, { power = 1, n = 16, color = I_RGB, len = 1500, seed = 1 } = {}) {
  if (power <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + f * 0.004 + hash(i * 3.3 + seed) * 0.3;
    const w = 0.03 + 0.06 * hash(i * 5.1 + seed);
    const al = (0.05 + 0.09 * hash(i * 7.7 + seed)) * power;
    const rg = ctx.createRadialGradient(0, 0, 30, 0, 0, len);
    rg.addColorStop(0, `rgba(${color},${al})`);
    rg.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, len, a - w, a + w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function glowAt(ctx, x, y, r, color, a) {
  if (a <= 0.005) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 10, x, y, r);
  g.addColorStop(0, `rgba(${color},${a})`);
  g.addColorStop(0.4, `rgba(${color},${a * 0.35})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
}

/** Stars: tiny points that twinkle (stateless). */
function stars(ctx, f, { n = 90, seed = 3, alpha = 0.8, y1 = H } = {}) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const x = hash(i * 7.1 + seed) * W;
    const y = hash(i * 3.9 + seed * 2.1) * y1;
    const s = 1 + 2.4 * hash(i * 5.3 + seed) ** 3;
    const tw = 0.55 + 0.45 * Math.sin(f * (0.04 + 0.05 * hash(i * 1.7)) + i);
    ctx.globalAlpha = alpha * tw;
    ctx.fillStyle = i % 9 === 0 ? '#c9ffd9' : '#e8ecff';
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
}

/** The night stage: deep navy → indigo, a soft glow with slow rays, stars. */
function nightStage(ctx, f, { at = [540, 900], power = 1, tint = I_RGB, green = 0.35 } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#0d1238');
  base.addColorStop(0.5, '#090d28');
  base.addColorStop(1, '#05071a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  stars(ctx, f, { n: 80, alpha: 0.6 });
  glowAt(ctx, at[0], at[1], 1050, tint, 0.42 * power);
  glowAt(ctx, at[0], at[1] + 120, 700, G_RGB, green * 0.3 * power);
  rays(ctx, f, at[0], at[1], { power: 0.55 * power, n: 18, seed: 9 });
}

function shockwave(ctx, f, f0, x, y, color = '170,255,200') {
  const t = f - f0;
  if (t < 0 || t > 26) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [delay, speed, wdt] of [[0, 62, 26], [2, 44, 12]]) {
    const tt = t - delay;
    if (tt < 0) continue;
    const r = speed * tt * (1 - tt / 80) + 30;
    const a = (1 - tt / 24) ** 2;
    if (a <= 0) continue;
    ctx.strokeStyle = `rgba(${color},${a * 0.9})`;
    ctx.lineWidth = wdt * (1 - tt / 30);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A tilted sticker: dark words on a coloured plate with a dark edge (emoji keep their own colours). */
function sticker(ctx, str, x, y, { size = 78, rot = -0.1, scale = 1, alpha = 1, colors = ['#7dffa8', '#2fcf6c'], ink = '#06140b', maxWidth = 0 } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  if (maxWidth && ctx.measureText(str).width + size > maxWidth) size *= maxWidth / (ctx.measureText(str).width + size);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const h = size * 1.74;
  const r = size * 0.38;
  E.roundRect(ctx, -tw / 2 - size * 0.5 + size * 0.1, -h / 2 + size * 0.15, tw + size, h, r);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -tw / 2 - size * 0.5, -h / 2, tw + size, h, r);
  const sg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  sg.addColorStop(0, colors[0]);
  sg.addColorStop(1, colors[1]);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.lineWidth = size * 0.13;
  ctx.strokeStyle = '#070a18';
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.08);
  ctx.restore();
  return (tw + size) * scale;
}
const ORANGE_STICKER = { colors: ['#ffc56e', '#ff8a2a'], ink: '#1a1006' };
/** A sticker that slams in at f0 (big → its size), breathes a little, optionally leaves at `out`. */
function stickerIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  let k = lerp(2.6, 1, ease.outExpo(prog(f, f0, f0 + 7))) * (1 + 0.03 * Math.sin((f - f0) * 0.2));
  let a = clamp((f - f0 + 1) / 2);
  if (o.out != null) {
    const u = prog(f, o.out - 5, o.out);
    a *= 1 - u;
    k *= 1 - 0.3 * u;
  }
  sticker(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * k, alpha: a * (o.alpha ?? 1) });
}

/** The step number: a round badge (orange, green when done). */
function stepBadge(ctx, n, x, y, f, f0, { k0 = 1, out = null, color = ['#ffc56e', '#f07a1c'] } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  let k = ease.outBack(prog(f, f0, f0 + 9), 2.4) * k0;
  if (out != null) k *= 1 - ease.inCubic(prog(f, out - 5, out));
  if (k <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.rotate(-0.08 * (1 - k));
  ctx.beginPath();
  ctx.arc(6, 9, 52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  const g = ctx.createLinearGradient(0, -52, 0, 52);
  g.addColorStop(0, color[0]);
  g.addColorStop(1, color[1]);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#070a18';
  ctx.stroke();
  ctx.fillStyle = '#120b06';
  ctx.font = '900 66px Montserrat';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 2, 5);
  ctx.restore();
}

/** A small pill with a check: „NIE ZABIERA MYSZKI”… */
function okPill(ctx, str, x, y, f, f0, { size = 40, color = '#2fcf6c', out = null, rot = -0.04, align = 'center' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const k = ease.outBack(prog(f, f0, f0 + 8), 2) * (out != null ? 1 - ease.inCubic(prog(f, out - 4, out)) : 1);
  if (k <= 0.01) return;
  ctx.save();
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const w = tw + size * 2.2;
  const h = size * 1.7;
  ctx.translate(align === 'left' ? x + w / 2 : x, y);
  ctx.scale(k, k);
  ctx.rotate(rot);
  E.roundRect(ctx, -w / 2 + 5, -h / 2 + 7, w, h, h / 2);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#06140b';
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.17;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cx = -w / 2 + size * 0.95;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.3, 0);
  ctx.lineTo(cx - size * 0.08, size * 0.24);
  ctx.lineTo(cx + size * 0.32, -size * 0.24);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, cx + size * 0.6, size * 0.06);
  ctx.restore();
}

/** An emoji in its own colours, with a soft drop shadow. */
function emoji(ctx, ch, x, y, size, { alpha = 1, align = 'left', shadow = true } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px ${EMOJI}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (shadow) {
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowOffsetX = size * 0.04;
    ctx.shadowOffsetY = size * 0.07;
    ctx.shadowBlur = size * 0.05;
  }
  ctx.fillText(ch, x, y);
  const w = ctx.measureText(ch).width;
  ctx.restore();
  return w;
}

/** Several coloured parts on one line (fill 'emoji' = an emoji), shrunk together to fit maxWidth. */
function typeRow(ctx, parts, x, y, { size = 120, maxWidth = 820, align = 'left', lineWidth = null, rot = 0, alpha = 1, scale = 1, gap = 0.25 } = {}) {
  ctx.save();
  const widths = parts.map(([str, fill]) => {
    ctx.font = fill === 'emoji' ? `${size * 0.9}px ${EMOJI}` : `900 ${size}px Montserrat`;
    return ctx.measureText(str).width;
  });
  ctx.restore();
  const g = size * gap;
  let total = widths.reduce((s, w) => s + w, 0) + g * (parts.length - 1);
  const k = Math.min(1, maxWidth / total);
  const sz = size * k;
  total *= k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  let cx = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
  parts.forEach(([str, fill], i) => {
    if (fill === 'emoji') emoji(ctx, str, cx, sz * 0.04, sz * 0.9, { alpha });
    else type(ctx, str, cx, 0, { size: sz, fill, align: 'left', lineWidth: (lineWidth ?? size * 0.13) * k, alpha, stroke: '#070a18' });
    cx += widths[i] * k + g * k;
  });
  ctx.restore();
  return { width: total, size: sz };
}
/** typeRow that slams in at f0 (big → its size), optionally out at `out`. */
function slamRow(ctx, parts, x, y, f, f0, o = {}) {
  if (f < f0) return null;
  const e = ease.outExpo(prog(f, f0, f0 + 7));
  let alpha = clamp((f - f0 + 1) / 2);
  let s = lerp(o.from ?? 2.6, 1, e);
  if (o.out != null) {
    if (f >= o.out) return null;
    const u = prog(f, o.out - 4, o.out);
    alpha *= 1 - u;
    s *= 1 + 0.25 * u * u;
  }
  return typeRow(ctx, parts, x, y, { ...o, scale: s, alpha, rot: (o.rot ?? -0.02) - 0.06 * (1 - e) });
}
const ink = (o) => ({ stroke: '#070a18', ...o });

/** A thick hand-drawn arrow from (x0, y0) to (x1, y1), bending a little; it draws itself in (u 0…1). */
function arrowTo(ctx, x0, y0, x1, y1, u, { bend = 0.25, width = 13, color = '#ffffff' } = {}) {
  if (u <= 0) return;
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend;
  const my = (y0 + y1) / 2 + (x1 - x0) * bend;
  const N = 30;
  const pts = [];
  for (let i = 0; i <= N * u; i++) {
    const t = i / N;
    pts.push([(1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1]);
  }
  if (pts.length < 2) return;
  const [ex, ey] = pts[pts.length - 1];
  const [px0, py0] = pts[pts.length - 2];
  const a = Math.atan2(ey - py0, ex - px0);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const draw = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.moveTo(ex + Math.cos(a + 2.5) * width * 2.6, ey + Math.sin(a + 2.5) * width * 2.6);
    ctx.lineTo(ex, ey);
    ctx.lineTo(ex + Math.cos(a - 2.5) * width * 2.6, ey + Math.sin(a - 2.5) * width * 2.6);
  };
  ctx.strokeStyle = 'rgba(0,0,0,.45)';
  ctx.lineWidth = width + 12;
  ctx.translate(4, 7);
  draw();
  ctx.stroke();
  ctx.translate(-4, -7);
  ctx.strokeStyle = '#070a18';
  ctx.lineWidth = width + 10;
  draw();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  draw();
  ctx.stroke();
  ctx.restore();
}

/** A keyboard key cap („ESC”), pressed down at f0. */
function keyCap(ctx, label, x, y, f, f0, { size = 150, out = null } = {}) {
  if (f < f0 - 4 || (out != null && f >= out)) return;
  const inK = ease.outBack(prog(f, f0 - 4, f0 + 4), 2);
  const press = hit(f, f0, 5);
  const o = out != null ? 1 - prog(f, out - 5, out) : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.08);
  ctx.scale(inK, inK);
  ctx.globalAlpha = o;
  const s = size;
  const depth = s * 0.16 * (1 - 0.7 * press);
  E.roundRect(ctx, -s / 2 + 8, -s / 2 + 14, s, s, s * 0.18);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -s / 2, -s / 2 + depth * 0.3, s, s, s * 0.18);
  ctx.fillStyle = '#1b2148';
  ctx.fill();
  const top = -s / 2 - depth + s * 0.16;
  E.roundRect(ctx, -s / 2, top, s, s * 0.86, s * 0.16);
  const g = ctx.createLinearGradient(0, top, 0, top + s * 0.86);
  g.addColorStop(0, '#f4f6ff');
  g.addColorStop(1, '#c3c9ea');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#070a18';
  ctx.stroke();
  ctx.fillStyle = '#10142e';
  ctx.font = `900 ${s * 0.34}px Montserrat`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, top + s * 0.43);
  ctx.restore();
  if (press > 0.05) glowAt(ctx, x, y, s * 1.4, G_RGB, 0.4 * press);
}

/** A mouse pointer (arrow), tip at (x, y). */
function pointer(ctx, x, y, s = 1, { alpha = 1, press = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s * (1 - 0.12 * press), s * (1 - 0.12 * press));
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 44);
  ctx.lineTo(11, 34);
  ctx.lineTo(19, 52);
  ctx.lineTo(27, 48);
  ctx.lineTo(19, 31);
  ctx.lineTo(33, 31);
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0a0d1e';
  ctx.stroke();
  ctx.restore();
}

let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));
/** The brand: the logo and HAMMER LAUNCHER, centred on (x, y). */
async function brand(ctx, x, y, size, { alpha = 1, scale = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = `900 ${size}px Montserrat`;
  const w1 = ctx.measureText('HAMMER').width * 1.02;
  const w2 = ctx.measureText('LAUNCHER').width * 1.02;
  const ls = size * 1.6;
  const total = ls + size * 0.25 + w1 + size * 0.28 + w2;
  const x0 = -total / 2;
  glowAt(ctx, x0 + ls / 2, 0, ls * 1.2, O_RGB, 0.35 * alpha);
  ctx.drawImage(await logo(), x0, -ls / 2 - size * 0.08, ls, ls);
  type(ctx, 'HAMMER', x0 + ls + size * 0.25, size * 0.36, { size, fill: '#ffffff', align: 'left', lineWidth: size * 0.2, spacing: 0.02, alpha, stroke: '#070a18' });
  type(ctx, 'LAUNCHER', x0 + ls + size * 0.25 + w1 + size * 0.28, size * 0.36, { size, fill: ORANGE, align: 'left', lineWidth: size * 0.2, spacing: 0.02, alpha, stroke: '#070a18' });
  ctx.restore();
  return total * scale;
}

// ───────────────────────────── the „other game”: our own voxel arena (three.js) ─────────────────────────────
// Nothing from a real game: a dark indigo arena of blocks with orange and green neon strips, a glowing gate far away,
// floating target cubes that burst into voxels when tagged, and a minimal HUD drawn by us (no weapon, no numbers).
const AR = (() => {
  const scene = new THREE.Scene();
  const FOG = new THREE.Color('#151440');
  scene.fog = new THREE.Fog(FOG, 16, 95);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP;
        void main() {
          float h = vP.y;
          vec3 top = vec3(0.025, 0.03, 0.10);
          vec3 hor = vec3(0.082, 0.078, 0.25);
          vec3 c = mix(hor, top, smoothstep(0.0, 0.55, h));
          c += vec3(0.34, 0.14, 0.40) * exp(-abs(h - 0.02) * 10.0) * 0.45;
          c += vec3(0.12, 0.50, 0.30) * exp(-abs(h - 0.06) * 26.0) * 0.12;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);
  // stars
  {
    const R = E.rng(91);
    const pos = [];
    for (let i = 0; i < 700; i++) {
      const a = R() * Math.PI * 2;
      const h = 0.08 + R() * 0.9;
      const r = 250;
      pos.push(Math.cos(a) * r * Math.sqrt(1 - h * h), h * r, Math.sin(a) * r * Math.sqrt(1 - h * h));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#dfe6ff', size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
  }
  // the floor: dark tiles with glowing indigo seams
  const floorTex = (() => {
    const c = E.canvas(128, 128);
    const g = c.getContext('2d');
    g.fillStyle = '#0c1030';
    g.fillRect(0, 0, 128, 128);
    const R = E.rng(5);
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
      g.fillStyle = `rgba(${R() < 0.5 ? '40,50,120' : '8,10,30'},${0.25 * R()})`;
      g.fillRect(x, y, 8, 8);
    }
    g.strokeStyle = 'rgba(90,110,255,.35)';
    g.lineWidth = 10;
    g.strokeRect(0, 0, 128, 128);
    g.strokeStyle = '#6f7dff';
    g.lineWidth = 3;
    g.strokeRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(70, 70);
    t.anisotropy = 8;
    return t;
  })();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshBasicMaterial({ map: floorTex }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -20);
  scene.add(floor);
  // block texture: voxel noise in indigo
  const blockTex = (tone) => {
    const c = E.canvas(16, 16);
    const g = c.getContext('2d');
    const R = E.rng(tone.length * 13);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const k = 0.82 + 0.3 * R();
      const [r, gg, b] = tone;
      g.fillStyle = `rgb(${Math.round(r * k)},${Math.round(gg * k)},${Math.round(b * k)})`;
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = 'rgba(0,0,0,.35)';
    g.fillRect(0, 0, 16, 1);
    g.fillRect(0, 15, 16, 1);
    g.fillRect(0, 0, 1, 16);
    g.fillRect(15, 0, 1, 16);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
    return t;
  };
  const matA = new THREE.MeshLambertMaterial({ map: blockTex([46, 54, 120]) });
  const matB = new THREE.MeshLambertMaterial({ map: blockTex([34, 38, 92]) });
  const matC = new THREE.MeshLambertMaterial({ map: blockTex([70, 60, 130]) });
  const neonO = new THREE.MeshBasicMaterial({ color: '#ff9a3c' });
  const neonG = new THREE.MeshBasicMaterial({ color: '#4ade80' });
  const box = (x, y, z, w, h, d, mat = matA) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    scene.add(m);
    return m;
  };
  const strip = (x, y, z, w, h, d, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    scene.add(m);
  };
  // side walls: tall segments with gaps, neon on the inner edges
  for (const side of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const z = 10 - k * 6;
      const h = 4 + 2.5 * hash(k * 3.1 + side);
      box(side * 11, 0, z, 2.4, h, 4.6, k % 2 ? matA : matB);
      strip(side * (11 - 1.22), h - 0.15, z, 0.08, 0.12, 4.6, neonO);
      strip(side * (11 - 1.22), 0.12, z, 0.08, 0.08, 4.6, neonG);
      if (k % 3 === 1) box(side * 11, h, z, 1.4, 1.2, 1.4, matC);
    }
  }
  // cover blocks
  for (const [x, z, w, h, d, m] of [
    [-3.2, -2, 2, 1.2, 2, matB], [3.8, -4.5, 1.6, 2.2, 1.6, matA], [-5.4, -10, 2.2, 2.6, 2.2, matA], [1.4, -12.5, 3.2, 1.1, 1.6, matB],
    [5.8, -17, 2, 3.2, 2, matC], [-2.4, -20, 2, 1.6, 2, matB], [-6.6, -26, 2.6, 3.6, 2.6, matA], [3, -28, 2.2, 2.2, 2.2, matB],
    [0, -34, 4, 1.4, 2, matA], [-1.6, 4, 1.2, 1.2, 1.2, matC], [6.5, 2, 1.8, 1.4, 1.8, matB],
  ]) {
    box(x, 0, z, w, h, d, m);
    strip(x, h + 0.02, z + d / 2 + 0.01, w * 0.9, 0.07, 0.04, hash(x * 3 + z) > 0.5 ? neonO : neonG);
  }
  // the far wall and the gate
  for (let i = -6; i <= 6; i++) box(i * 2.2, 0, -44, 2.2, 5 + 4 * hash(i * 7.7), 2.2, i % 2 ? matA : matB);
  const gate = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.24, 10, 64), new THREE.MeshBasicMaterial({ color: '#ffa24a', fog: false }));
  gate.position.set(0, 7.2, -42);
  scene.add(gate);
  const gate2 = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.09, 8, 64), new THREE.MeshBasicMaterial({ color: '#5eea8f', fog: false }));
  gate2.position.set(0, 7.2, -41.8);
  scene.add(gate2);
  scene.add(new THREE.HemisphereLight('#a8b2ff', '#24143e', 3.4));
  const sun = new THREE.DirectionalLight('#ffc89a', 2.4);
  sun.position.set(6, 12, 5);
  scene.add(sun);
  const fill = new THREE.PointLight('#ff9a3c', 30, 30, 1.6);
  fill.position.set(0, 6, -36);
  scene.add(fill);

  // targets: glowing cubes that float and turn; each bursts at its hit frame
  const TARGETS = [
    { p: [-2.6, 2.4, -4.5], hitAt: GAME_HITS[0] },
    { p: [3.4, 3.1, -8.5], hitAt: GAME_HITS[1] },
    { p: [-1.2, 4.2, -15], hitAt: GAME_HITS[2] },
    { p: [4.6, 2.2, -11.5], hitAt: GAME_HITS[3] },
    { p: [-5.2, 3.6, -19], hitAt: 1e9 },
    { p: [1.8, 5.0, -24], hitAt: 1e9 },
    { p: [1.3, 0.62, 4.73], hitAt: 1e9, coverOnly: true, scale: 0.72 }, // the one under the cover's crosshair (hook and end only)
  ];
  const tgtMat = new THREE.MeshLambertMaterial({ color: '#ffb35a', emissive: '#ff7a1c', emissiveIntensity: 0.9 });
  const edgeMat = new THREE.LineBasicMaterial({ color: '#fff1c8' });
  const tgtGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  const edgeGeo = new THREE.EdgesGeometry(tgtGeo);
  for (const t of TARGETS) {
    t.mesh = new THREE.Mesh(tgtGeo, tgtMat);
    t.mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), neonG);
    core.scale.setScalar(1.25);
    t.mesh.add(core);
    scene.add(t.mesh);
  }
  const SHARDS = 36;
  const shardMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.17, 0.17), new THREE.MeshBasicMaterial({ color: '#ffffff' }), TARGETS.length * SHARDS);
  shardMesh.frustumCulled = false;
  scene.add(shardMesh);
  const shardCol = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const sv = new THREE.Vector3();
  const pv = new THREE.Vector3();

  /** Places everything at time ft (frames; may be fractional). paused: the pause freezes the world. */
  function pose(ft) {
    gate.rotation.z = ft * 0.004;
    gate2.rotation.z = -ft * 0.006;
    let n = 0;
    TARGETS.forEach((t, i) => {
      const bob = Math.sin(ft * 0.045 + i * 1.7) * 0.18;
      t.mesh.position.set(t.p[0], t.p[1] + bob, t.p[2]);
      t.mesh.scale.setScalar(t.scale ?? 1);
      t.mesh.rotation.set(ft * 0.021 + i, ft * 0.033 + i * 2, 0);
      const d = ft - t.hitAt;
      t.mesh.visible = d < 0 && !(t.coverOnly && ft >= GAME);
      for (let k = 0; k < SHARDS; k++) {
        const idx = i * SHARDS + k;
        if (d < 0 || d > 46) {
          m4.makeScale(0, 0, 0);
          shardMesh.setMatrixAt(idx, m4);
          continue;
        }
        const s = d / 60;
        const a = hash(idx * 1.3) * Math.PI * 2;
        const b = Math.acos(2 * hash(idx * 2.7) - 1);
        const sp = 3 + 6 * hash(idx * 4.1);
        pv.set(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)).multiplyScalar(sp * s * (1 - 0.35 * s));
        pv.y -= 4.5 * s * s;
        pv.add(t.mesh.position);
        eul.set(d * 0.2 + k, d * 0.13 + k * 2, 0);
        q.setFromEuler(eul);
        const sc = (1 - d / 46) * (0.6 + 0.8 * hash(idx * 5.9));
        sv.setScalar(sc);
        m4.compose(pv, q, sv);
        shardMesh.setMatrixAt(idx, m4);
        shardCol.set(k % 3 === 0 ? '#4ade80' : k % 3 === 1 ? '#ffd08a' : '#ff9a3c');
        shardMesh.setColorAt(idx, shardCol);
      }
    });
    shardMesh.instanceMatrix.needsUpdate = true;
    if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;
  }

  const make = (w, h) => {
    const c = E.canvas(w, h);
    const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    const cam = new THREE.PerspectiveCamera(70, w / h, 0.05, 600);
    return { c, r, cam };
  };
  const V = make(W, H); // the phone-shaped view (cover, hook, the game full screen, the end card)
  const M = make(1920, 1080); // the monitor's view (16:9)
  V.cam.fov = 76;
  M.cam.fov = 62;
  V.cam.updateProjectionMatrix();
  M.cam.updateProjectionMatrix();
  return { scene, TARGETS, pose, V, M };
})();

/** Camera pose → aims (yaw, pitch in radians) at a point from a position. */
function aimAt(from, to) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  return [Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))];
}
/** The player's eyes during the game (frames 108 … 377): walks slowly, flicks onto each target to tag it on the beat. */
function playerCam(ft) {
  const t = Math.min(ft, ESC);
  const pos = [0.3 + 0.4 * Math.sin(t * 0.01), 1.75 + 0.03 * Math.sin(t * 0.22), lerp(6.5, 2.2, prog(t, GAME, ESC))];
  const tg = (i) => {
    const T = AR.TARGETS[i];
    const bob = Math.sin(T.hitAt * 0.045 + i * 1.7) * 0.18;
    const p0 = [0.3 + 0.4 * Math.sin(T.hitAt * 0.01), 1.75, lerp(6.5, 2.2, prog(T.hitAt, GAME, ESC))];
    return aimAt(p0, [T.p[0], T.p[1] + bob, T.p[2]]);
  };
  // aim keys: on each hit exactly on its target; between them a look around, then a fast flick
  const keys = [
    { f: GAME - 30, a: [tg(0)[0] + 0.35, tg(0)[1] - 0.12] },
    { f: GAME, a: tg(0) },
    { f: GAME_HITS[1] - 10, a: [tg(0)[0] - 0.05, tg(0)[1] + 0.02] },
    { f: GAME_HITS[1], a: tg(1) },
    { f: GAME_HITS[2] - 10, a: [tg(1)[0] + 0.04, tg(1)[1] - 0.01] },
    { f: GAME_HITS[2], a: tg(2) },
    { f: NOTE_IN, a: [tg(2)[0] - 0.2, tg(2)[1] - 0.12] },
    { f: GAME_HITS[3] - 10, a: [tg(2)[0] - 0.26, tg(2)[1] - 0.14] },
    { f: GAME_HITS[3], a: tg(3) },
    { f: ESC, a: [tg(3)[0] + 0.12, tg(3)[1] - 0.05] },
  ];
  let a = keys[0].a;
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].f) {
      const k0 = keys[i - 1];
      const k1 = keys[i];
      const flick = k1.f === GAME || GAME_HITS.includes(k1.f);
      const u = prog(t, k0.f, k1.f);
      const e = flick ? ease.inOut(u) ** 1.6 : ease.inOut(u);
      a = [lerp(k0.a[0], k1.a[0], e), lerp(k0.a[1], k1.a[1], e)];
      break;
    }
    a = keys[i].a;
  }
  const sway = [noise(t * 0.03, 4) * 0.012, noise(t * 0.03, 8) * 0.008];
  return { pos, yaw: a[0] + sway[0], pitch: a[1] + sway[1] };
}
/** The calm camera of the cover / hook / end card (ft may be negative: the loop leads into frame 0). */
function hookCam(ft) {
  return { pos: [0.4 + 0.25 * Math.sin(ft * 0.006), 2.1, 11.5 - 0.018 * ft], yaw: 0.05 + 0.03 * Math.sin(ft * 0.008), pitch: 0.07 };
}
/** Renders the arena into one of its views. */
function renderArena(view, ft, cam) {
  AR.pose(ft);
  view.cam.position.set(...cam.pos);
  view.cam.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ');
  view.r.render(AR.scene, view.cam);
  return view.c;
}
/** Screen position of a target in a view (for the hit marker), or null. */
function targetOnScreen(view, i, w, h) {
  const p = AR.TARGETS[i].mesh.position.clone().project(view.cam);
  if (p.z > 1) return null;
  return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
}

/** The game's HUD (ours): crosshair, tag beam + hit marker on hits, a health bar without numbers. (w, h): the screen. */
function gameHud(g, w, h, ft, { k = 1, paused = false } = {}) {
  const cx = w / 2;
  const cy = h / 2;
  g.save();
  // the tag beam and the hit marker
  for (const hf of GAME_HITS) {
    const d = ft - hf;
    if (d >= -1 && d < 7 && !paused) {
      const a = d < 0 ? 0.5 : 1 - d / 7;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      for (const [lw, col] of [[26 * k, `rgba(${O_RGB},${0.25 * a})`], [9 * k, `rgba(255,220,160,${0.8 * a})`], [3 * k, `rgba(255,255,255,${a})`]]) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(w * 0.78, h * 1.02);
        g.lineTo(cx + 4 * k, cy + 6 * k);
        g.stroke();
      }
      g.restore();
    }
    if (d >= 0 && d < 16 && !paused) {
      const a = 1 - d / 16;
      const r0 = (14 + d * 1.2) * k;
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = 5 * k;
      g.lineCap = 'round';
      g.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.moveTo(cx + sx * r0, cy + sy * r0);
        g.lineTo(cx + sx * (r0 + 16 * k), cy + sy * (r0 + 16 * k));
      }
      g.stroke();
    }
  }
  // crosshair
  if (!paused) {
    g.strokeStyle = '#070a18';
    g.lineWidth = 8 * k;
    g.lineCap = 'round';
    const arm = (draw) => {
      g.beginPath();
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        g.moveTo(cx + sx * 12 * k, cy + sy * 12 * k);
        g.lineTo(cx + sx * 30 * k, cy + sy * 30 * k);
      }
      draw();
    };
    arm(() => g.stroke());
    g.strokeStyle = '#5eea8f';
    g.lineWidth = 4 * k;
    arm(() => g.stroke());
    g.fillStyle = '#5eea8f';
    g.beginPath();
    g.arc(cx, cy, 3.5 * k, 0, Math.PI * 2);
    g.fill();
  }
  // health bar (no numbers)
  const bx = 60 * k;
  const by = h - 90 * k;
  E.roundRect(g, bx, by, 360 * k, 26 * k, 13 * k);
  g.fillStyle = 'rgba(6,8,24,.7)';
  g.fill();
  g.lineWidth = 3 * k;
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.stroke();
  E.roundRect(g, bx + 5 * k, by + 5 * k, 290 * k, 16 * k, 8 * k);
  const hg = g.createLinearGradient(bx, 0, bx + 300 * k, 0);
  hg.addColorStop(0, '#2fcf6c');
  hg.addColorStop(1, '#8dffb4');
  g.fillStyle = hg;
  g.fill();
  // a little compass strip at the top (ours)
  g.fillStyle = 'rgba(6,8,24,.5)';
  E.roundRect(g, cx - 170 * k, 34 * k, 340 * k, 30 * k, 15 * k);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = -6; i <= 6; i++) {
    const x = cx + i * 26 * k - ((ft * 0.6 * k) % (26 * k));
    if (Math.abs(x - cx) > 160 * k) continue;
    g.fillRect(x - 1.5 * k, 42 * k, 3 * k, (i % 3 === 0 ? 14 : 8) * k);
  }
  g.fillStyle = '#ff9a3c';
  g.beginPath();
  g.moveTo(cx, 70 * k);
  g.lineTo(cx - 8 * k, 80 * k);
  g.lineTo(cx + 8 * k, 80 * k);
  g.fill();
  g.restore();
}

/** The game's own pause screen (drawn by us): dim, „PAUZA”, three menu lines. */
function pauseScreen(g, w, h, u) {
  if (u <= 0) return;
  g.save();
  g.fillStyle = `rgba(5,7,20,${0.62 * u})`;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = u;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '900 110px Montserrat';
  g.lineWidth = 14;
  g.lineJoin = 'round';
  g.strokeStyle = '#070a18';
  g.strokeText('PAUZA', w / 2, h * 0.32);
  g.fillStyle = '#ffffff';
  g.fillText('PAUZA', w / 2, h * 0.32);
  ['WRÓĆ DO GRY', 'USTAWIENIA', 'WYJDŹ'].forEach((s, i) => {
    const y = h * 0.47 + i * 96;
    E.roundRect(g, w / 2 - 230, y - 38, 460, 76, 18);
    g.fillStyle = i ? 'rgba(30,36,80,.85)' : 'rgba(47,207,108,.9)';
    g.fill();
    g.font = '800 38px Montserrat';
    g.fillStyle = i ? '#dfe4ff' : '#06140b';
    g.fillText(s, w / 2, y + 2);
  });
  g.restore();
}

// ───────────────────────────── the note in 3D (a plane with alpha, the real recording on it) ─────────────────────────────
function makeNotePlane() {
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.NoColorSpace; // the picture is already display-ready
  tex.premultiplyAlpha = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = E.renderer.capabilities.getMaxAnisotropy();
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uAlpha: { value: 1 }, uBright: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float uAlpha; uniform float uBright; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb * uBright * uAlpha, c.a * uAlpha); }',
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.renderOrder = 10;
  mesh.visible = false;
  E.scene.add(mesh);
  return {
    set(image, { w, pos, rot = [0, 0, 0], alpha = 1, bright = 1 }) {
      if (tex.image !== image) {
        tex.image = image;
        tex.needsUpdate = true;
      }
      mesh.visible = alpha > 0.002;
      mesh.position.copy(pos);
      mesh.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX');
      mesh.scale.set(w, w / NOTE_AR, 1);
      mat.uniforms.uAlpha.value = alpha;
      mat.uniforms.uBright.value = bright;
      return { w, h: w / NOTE_AR, pos, rot };
    },
  };
}
const note3d = makeNotePlane();
/** The note as a free card (cover, hook, end): centre (x, y) in screen pixels, width w; returns the dot's screen position. */
function freeNote(image, x, y, w, { rot = [4, -8, -2], z = 0, alpha = 1, bright = 1 } = {}) {
  const info = note3d.set(image, { w, pos: px(x, y, z), rot, alpha, bright });
  return toScreen(onWindow(info, NOTE_DOT[0], NOTE_DOT[1], 2));
}

// ───────────────────────────── floating windows ─────────────────────────────
const win = E.makeWindow();
const win2 = E.makeWindow();
const win3 = E.makeWindow();

function floatWin(w0, image, f, lf, { crop, cam, z = 0, alpha = 1, glowColor = '#5a6bff', sweepAt = 6, glowAlpha = 0.34, sway = 0.8 }) {
  const c = kf(lf, cam);
  const cw = crop ? crop[2] : image.width;
  const ch = crop ? crop[3] : image.height;
  const w = c.w;
  const h = (w * ch) / cw;
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * sway, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], z + (c.z ?? 0)), { w, h, u: c.poi[0], v: c.poi[1], rot });
  const uv = crop ? [crop[0] / image.width, crop[1] / image.height, cw / image.width, ch / image.height] : [0, 0, 1, 1];
  w0.set(image, { w, h, pos, rot, crop: uv, sweep: lerp(-0.3, 1.5, prog(lf, sweepAt, sweepAt + 34)), glowAlpha, glowColor, radius: 22 * Math.min(1.6, w / 1000), alpha });
  return { w, h, pos, rot };
}

// ───────────────────────────── 0 · the hook (frame 0 = the cover) ─────────────────────────────
const HL = { x: 140, y: [590, 735, 880], size: 140 }; // the headline, left-aligned; lines 2–3 stay inside x 140–800
const NOTE_C = { x: 470, y: 1022, w: 680 }; // the note on the cover (inside x 130–810)
/** The headline „ZNAJOMY / WSZEDŁ / DO GRY”; fly: 0…1 per line (0 = in place). */
function headline(ctx, { fly = [0, 0, 0], punch = 0, alpha = 1 } = {}) {
  const lines = [['ZNAJOMY', WHITE, 810], ['WSZEDŁ', WHITE, 660], ['DO GRY', GREEN, 660]];
  lines.forEach(([str, fill, mw], i) => {
    const u = fly[i];
    if (u >= 1) return;
    const e = ease.inCubic(u);
    type(ctx, str, HL.x - 380 * e * (i % 2 ? -1 : 1), HL.y[i] - 260 * e, {
      size: HL.size, maxWidth: mw, fill, align: 'left', lineWidth: 20, rot: -0.035 - 0.25 * e * (i % 2 ? -1 : 1), scale: 1 + 0.08 * punch + 0.6 * e, alpha: alpha * (1 - u), stroke: '#070a18',
      glow: i === 2 ? `rgba(${G_RGB},0.55)` : null,
    });
  });
}
/** The cover's look of the arena: the game behind, darkened at the top for the headline. */
function coverArena(ctx, ft, { blur = 0, dim = 0 } = {}) {
  const c = renderArena(AR.V, ft, hookCam(ft));
  if (blur > 0.2) {
    ctx.filter = `blur(${blur.toFixed(1)}px)`;
    ctx.drawImage(c, -30, -30, W + 60, H + 60);
    ctx.filter = 'none';
  } else ctx.drawImage(c, 0, 0);
  const g = ctx.createLinearGradient(0, 300, 0, 1300);
  g.addColorStop(0, 'rgba(4,6,18,.72)');
  g.addColorStop(0.55, 'rgba(4,6,18,.45)');
  g.addColorStop(1, 'rgba(4,6,18,.25)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 1300);
  const b = ctx.createLinearGradient(0, 1250, 0, H);
  b.addColorStop(0, 'rgba(4,6,18,.25)');
  b.addColorStop(1, 'rgba(4,6,18,.75)');
  ctx.fillStyle = b;
  ctx.fillRect(0, 1250, W, H - 1250);
  if (dim > 0) {
    ctx.fillStyle = `rgba(4,6,18,${dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}
/** The game's crosshair, small, in the middle of the cover's arena (the „other game”). */
function coverCrosshair(ctx, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha * 0.85;
  ctx.translate(0, 0);
  const cx = 770;
  const cy = 1330;
  ctx.lineCap = 'round';
  for (const [lw, col] of [[8, '#070a18'], [4, '#5eea8f']]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(cx + sx * 11, cy + sy * 11);
      ctx.lineTo(cx + sx * 27, cy + sy * 27);
    }
    ctx.stroke();
  }
  ctx.restore();
}
/** The cover composition at time ft (ft ≤ 0 inside the loop, 0 on the cover itself); k: how far it has come in (1 = the cover). */
async function coverScene(ctx, f, ft, p, { lines = [1, 1, 1], noteIn = 1, brandIn = 1 } = {}) {
  coverArena(ctx, ft);
  coverCrosshair(ctx, 1);
  embers(ctx, f + 400, { n: 18, seed: 13, alpha: 0.55, size: [2, 5], color: [120, 255, 170], speed: 0.6 });
  // the note: the real recording, in place (take frame NOTE_REST)
  E.hideAll3d();
  const nk = ease.outBack(clamp(noteIn), 1.6);
  let dot = null;
  if (noteIn > 0) {
    dot = freeNote(await noteFrame(NOTE_REST), NOTE_C.x + 260 * (1 - clamp(noteIn)), NOTE_C.y, NOTE_C.w * lerp(0.6, 1, nk), { alpha: clamp(noteIn * 2) });
    glowAt(ctx, NOTE_C.x, NOTE_C.y, 520, O_RGB, 0.22 * clamp(noteIn));
  }
  E.draw3d(ctx, {});
  if (dot) {
    glowAt(ctx, dot[0], dot[1], 120, G_RGB, 0.55 * clamp(noteIn));
    pings(ctx, dot[0], dot[1], f, { phase: 12, r1: 170 });
  }
  if (brandIn > 0) await brand(ctx, SAFE.cx, 380, 40, { alpha: clamp(brandIn), scale: lerp(1.4, 1, ease.outExpo(clamp(brandIn))) });
  headline(ctx, { fly: lines.map((k) => 1 - clamp(k)) });
  p.sat = 1.14;
  p.contrast = 1.06;
  p.bloom = 0.4;
}

async function shotHook(ctx, f, p) {
  if (f === 0) return coverScene(ctx, 0, 0, p);
  const zoom = ease.inOut(prog(f, ZOOM, ZOOM + 20));
  const build = prog(f, 81, GAME);
  coverArena(ctx, f, { blur: 14 * zoom, dim: 0.35 * zoom });
  coverCrosshair(ctx, 1 - zoom);
  embers(ctx, f + 400, { n: 18, seed: 13, alpha: 0.55, size: [2, 5], color: [120, 255, 170], speed: 0.6 });
  speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.5 * build ** 1.5, n: 50, inner: 420, color: '170,255,200' });
  // the note: in place, then the camera dives at it (it grows and climbs to the centre)
  E.hideAll3d();
  const pun = hit(f, PUNCH, 6);
  const nx = lerp(NOTE_C.x, 540, zoom);
  const ny = lerp(NOTE_C.y, 930, zoom);
  const nw = NOTE_C.w * (1 + 0.06 * pun) * lerp(1, 1.5, zoom) * (1 + 0.06 * build ** 2);
  const shake = build ** 2 * 6;
  const dot = freeNote(await noteFrame(NOTE_REST + f * 0.5), nx + noise(f * 1.7, 3) * shake, ny + noise(f * 1.9, 5) * shake, nw, { rot: [lerp(4, 2, zoom), lerp(-8, 6, zoom) + 4 * Math.sin(f * 0.04) * zoom, lerp(-2, 1, zoom)] });
  glowAt(ctx, nx, ny, 560 + 200 * zoom, O_RGB, 0.22 + 0.2 * zoom + 0.3 * pun);
  E.draw3d(ctx, {});
  glowAt(ctx, dot[0], dot[1], 130, G_RGB, 0.55 + 0.4 * pun);
  pings(ctx, dot[0], dot[1], f, { phase: 12, r1: 170 + 60 * zoom });
  ring(ctx, dot[0], dot[1], f, PUNCH, { r0: 40, r1: 420, frames: 22, width: 14 });
  // the headline punches on beat 2 and flies off on beat 3
  if (f < ZOOM + 14) {
    await brand(ctx, SAFE.cx, 380, 40, { alpha: 1 - prog(f, ZOOM - 2, ZOOM + 4) });
    headline(ctx, { punch: pun, fly: [0, 1, 2].map((i) => prog(f, ZOOM - 2 + i * 2, ZOOM + 8 + i * 2)) });
  }
  // beat 2: the sticker under the note
  stickerIn(ctx, 'HAMMER DA CI ZNAĆ 🔔', SAFE.low, 1182, f, PUNCH + 1, { size: 44, rot: -0.05, maxWidth: 680, out: ZOOM + 2 });
  // beat 3½: above the note, the promise
  if (f >= STICK) {
    scrim(ctx, 160, 760, 0.6 * prog(f, STICK, STICK + 6));
    slamRow(ctx, [['NAWET', WHITE], ['NAD', WHITE], ['GRĄ', WHITE]], SAFE.cx, 470, f, STICK, { size: 128, maxWidth: 820, align: 'center' });
    slamRow(ctx, [['NA PEŁNYM EKRANIE', GREEN]], SAFE.cx, 610, f, STICK + 5, { size: 96, maxWidth: 820, align: 'center' });
    stickerIn(ctx, 'np. gdy grasz w inną grę', SAFE.low, 1170, f, 81, { size: 40, rot: 0.04, maxWidth: 660, colors: ['#2b3478', '#1a2056'], ink: '#ffffff' });
  }
  p.sat = 1.14;
  p.contrast = 1.06;
  p.bloom = 0.4 + 0.2 * zoom;
}

// ───────────────────────────── 1 · the other game, full screen ─────────────────────────────
async function shotGame(ctx, f, p) {
  const cam = playerCam(f);
  ctx.drawImage(renderArena(AR.V, f, cam), 0, 0);
  E.hideAll3d();
  gameHud(ctx, W, H, f, { k: 1.25 });
  for (const [i, hf] of GAME_HITS.slice(0, 3).entries()) {
    if (f >= hf && f < hf + 10) sparks(ctx, f, hf, W / 2, H / 2, { n: 40, power: 0.8, life: 22, seed: 5 + i, color: i % 2 ? '255,200,120' : '140,255,180' });
  }
  scrim(ctx, 160, 820, 0.7);
  slam(ctx, 'GRASZ W INNĄ GRĘ…', SAFE.cx, 430, f, GAME + 2, ink({ size: 100, maxWidth: 820, fill: WHITE, from: 2.6, lineWidth: 15, rot: -0.03, out: GAME_HITS[2] + 1 }));
  slam(ctx, '…A ZIOMEK WŁAŚNIE', SAFE.cx, 430, f, GAME_HITS[2] + 2, ink({ size: 92, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 14, rot: -0.03 }));
  slam(ctx, 'ODPALA MINECRAFTA', SAFE.cx, 560, f, GAME_HITS[2] + 7, ink({ size: 96, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 14, rot: -0.03 }));
  p.sat = 1.12;
  p.contrast = 1.06;
  p.bloom = 0.45;
}

// ───────────────────────────── 2 · the monitor: the note above the game ─────────────────────────────
const MON = { w: 2000, h: 1160, b: 40 }; // the monitor picture: a 1920×1080 screen in a thin bezel
// the note's place on that screen: bottom right of the work area (taskbar 48 px), MARGIN 18 (overlaynote.js notePlace)
const NOTE_ON_SCREEN = { x: 1920 - 18 - 392, y: 1080 - 48 - 18 - 108, w: 392, h: 108 };
const NOTE_UV = [(MON.b + NOTE_ON_SCREEN.x + NOTE_ON_SCREEN.w / 2) / MON.w, (MON.b + NOTE_ON_SCREEN.y + NOTE_ON_SCREEN.h / 2) / MON.h];
const monPics = [E.canvas(MON.w, MON.h), E.canvas(MON.w, MON.h)];
let monTurn = 0;
/** The monitor's picture at frame f: the arena as the player sees it, the HUD, the pause screen, the bezel. */
function monitorPicture(f) {
  const g = monPics[(monTurn = 1 - monTurn)].getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#05060d';
  g.fillRect(0, 0, MON.w, MON.h);
  const paused = f >= ESC;
  const ft = Math.min(f, ESC + 2);
  g.drawImage(renderArena(AR.M, ft, playerCam(ft)), MON.b, MON.b);
  g.save();
  g.translate(MON.b, MON.b);
  g.beginPath();
  g.rect(0, 0, 1920, 1080);
  g.clip();
  gameHud(g, 1920, 1080, ft, { k: 1, paused });
  pauseScreen(g, 1920, 1080, ease.outCubic(prog(f, ESC, ESC + 8)));
  g.restore();
  // bezel: a soft edge light and a tiny green power light
  g.strokeStyle = 'rgba(140,150,255,.35)';
  g.lineWidth = 4;
  g.strokeRect(MON.b - 3, MON.b - 3, 1926, 1086);
  g.fillStyle = '#4ade80';
  g.beginPath();
  g.arc(MON.w / 2, MON.h - MON.b / 2, 5, 0, Math.PI * 2);
  g.fill();
  return g.canvas;
}

const MON_CAM = [
  { t: 0, w: 1180, rot: [8, -20, 3], poi: [0.5, 0.5], at: [540, 900] },
  { t: 14, w: 960, rot: [5, -12, 2], poi: [0.55, 0.53], at: [540, 900], ease: ease.outExpo },
  { t: 33, w: 975, rot: [5, -11, 2], poi: [0.56, 0.54], at: [540, 900] },
  { t: 41, w: 1500, rot: [4, -8, 1], poi: [NOTE_UV[0], NOTE_UV[1]], at: [540, 1000], ease: ease.inOut },
  { t: 54, w: 3300, rot: [3, -6, 1], poi: [NOTE_UV[0], NOTE_UV[1]], at: [540, 1010], ease: ease.inOut },
  { t: 118, w: 3450, rot: [3, -4, 1], poi: [NOTE_UV[0], NOTE_UV[1]], at: [540, 1010] },
  { t: 140, w: 1120, rot: [5, -9, 2], poi: [0.56, 0.5], at: [540, 1010], ease: ease.inOut },
  { t: 160, w: 1140, rot: [5, -8, 2], poi: [0.57, 0.5], at: [540, 1010] },
  { t: 186, w: 2300, rot: [4, -5, 1], poi: [NOTE_UV[0] - 0.04, NOTE_UV[1] - 0.03], at: [560, 1010], ease: ease.inOut },
  { t: 189, w: 2320, rot: [4, -5, 1], poi: [NOTE_UV[0] - 0.04, NOTE_UV[1] - 0.03], at: [560, 1010] },
];
/** Where the pointer is on the game's screen (u, v of the monitor picture) and how pressed it is. */
function gamePointer(f) {
  const start = [0.5, 0.56];
  const u = ease.inOut(prog(f, 340, 372));
  const end = [NOTE_UV[0] - 0.02, NOTE_UV[1] - 0.006];
  const arc = Math.sin(u * Math.PI) * 0.05;
  return { uv: [lerp(start[0], end[0], u), lerp(start[1], end[1], u) - arc], alpha: clamp((f - 336) / 4), press: hit(f, CLICK_NOTE, 4) };
}

async function shotMonitor(ctx, f, p) {
  const lf = f - MONITOR;
  nightStage(ctx, f, { at: [540, 980], power: 0.9 });
  glowAt(ctx, 540, 1000, 900, G_RGB, 0.12 + 0.25 * hit(f, NOTE_IN, 30));
  embers(ctx, f + 200, { n: 16, seed: 17, alpha: 0.5, size: [2, 5], color: [120, 140, 255], speed: 0.5 });
  E.hideAll3d();
  const out = ease.inCubic(prog(f, CLICK_NOTE, CLICK_NOTE + 16));
  const info = floatWin(win, monitorPicture(f), f, lf, { cam: MON_CAM, glowColor: '#5a6bff', glowAlpha: 0.45, sweepAt: 2, z: -900 * out, alpha: 1 - 0.75 * out, sway: 0.4 });
  // the note: the real slide-in (take frame 0 = NOTE_IN); a click closes it at once (overlaynote.js: destroy)
  let dot = null;
  let noteC = null;
  if (f >= NOTE_IN && f < CLICK_NOTE + 1) {
    const nw = (info.w * NOTE_ON_SCREEN.w) / MON.w;
    const pos = onWindow(info, NOTE_UV[0], NOTE_UV[1], 1.5);
    const ni = note3d.set(await noteFrame(f - NOTE_IN), { w: nw, pos, rot: info.rot, alpha: 1 - out });
    dot = toScreen(onWindow(ni, NOTE_DOT[0], NOTE_DOT[1], 2));
    noteC = toScreen(pos);
  }
  E.draw3d(ctx, {});
  if (dot && f >= NOTE_IN + 6) {
    glowAt(ctx, dot[0], dot[1], 140, G_RGB, 0.5 * (1 - out));
    pings(ctx, dot[0], dot[1], f, { phase: 0, from: NOTE_IN + 6, r1: 190, color: G_RGB });
  }
  if (noteC) ring(ctx, noteC[0], noteC[1], f, NOTE_IN + 4, { r0: 80, r1: 520, frames: 24, width: 16 });
  // the pointer after Esc (above the note: it is the system's pointer)
  if (f >= 336 && f < CLICK_NOTE + 10) {
    const gp = gamePointer(f);
    const at = toScreen(onWindow(info, gp.uv[0], gp.uv[1], 3));
    const s = clamp(info.w / 1400, 0.8, 2.2);
    if (f >= CLICK_NOTE) {
      ring(ctx, at[0], at[1], f, CLICK_NOTE, { r0: 20, r1: 220, frames: 16, width: 12, color: O_RGB });
      sparks(ctx, f, CLICK_NOTE, at[0], at[1], { n: 40, power: 0.8, life: 22, seed: 23, color: '140,255,180' });
    }
    pointer(ctx, at[0], at[1], s, { alpha: gp.alpha * (1 - out), press: gp.press });
    stepBadge(ctx, 1, at[0] + 90, at[1] - 70, f, CLICK_NOTE, { k0: 0.8 });
  }
  // texts
  scrim(ctx, 160, 700, 0.7);
  if (f < NOTE_IN) {
    slam(ctx, 'GRASZ DALEJ…', SAFE.cx, 440, f, MONITOR + 2, ink({ size: 110, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 16, rot: -0.03, out: NOTE_IN }));
  }
  if (f >= NOTE_IN && f < ESC) {
    slamRow(ctx, [['DZYŃ!', GREEN], ['🔔', 'emoji']], SAFE.cx, 430, f, NOTE_IN + 1, { size: 130, maxWidth: 820, align: 'center', out: GAME_HITS[3] });
    slamRow(ctx, [['NOTKA', WHITE], ['NAD', WHITE], ['GRĄ', GREEN]], SAFE.cx, 420, f, GAME_HITS[3] + 1, { size: 120, maxWidth: 820, align: 'center', out: ESC });
    slam(ctx, 'NA PEŁNYM EKRANIE', SAFE.cx, 545, f, GAME_HITS[3] + 6, ink({ size: 80, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 12, rot: -0.02, out: ESC }));
    okPill(ctx, 'NIE ZABIERA MYSZKI', 140, 680, f, 270, { size: 40, align: 'left', rot: -0.04, out: ESC });
    okPill(ctx, 'CICHY DŹWIĘK', 140, 775, f, 270 + 2 * S16, { size: 40, align: 'left', rot: -0.03, out: ESC });
  }
  if (f >= ESC) {
    slam(ctx, 'CHCESZ DO NIEGO?', SAFE.cx, 430, f, ESC + 2, ink({ size: 100, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 15, rot: -0.03, out: CLICK_NOTE + 4 }));
    keyCap(ctx, 'ESC', 230, 575, f, ESC, { size: 130, out: CLICK_NOTE - 4 });
    if (f >= 351) caption(ctx, 'myszka wolna → klik w notkę', 610, 580, f, 351, { size: 32, maxWidth: 560, out: CLICK_NOTE + 2 });
  }
  p.sat = 1.12;
  p.contrast = 1.05;
  p.bloom = 0.4;
}

// ───────────────────────────── 3 · the launcher: the invitation to the friend's world ─────────────────────────────
const MOD_C = centre(BOX.modal);
const GO_C = centre(BOX.go);
const GRAJ_C = centre(BOX.graj);
const E4MC_C = centre(BOX.e4mc);
const ZAP_CAM = [
  { t: 0, w: 760, rot: [14, -24, 6], poi: [0.5, 0.5], at: [760, 1180], z: -500 },
  { t: 22, w: 960, rot: [6, -8, 1], poi: [0.45, 0.5], at: [540, 980], z: 0, ease: ease.outExpo },
  { t: 40, w: 1060, rot: [5, -5, 1], poi: [MOD_C[0] + 0.01, MOD_C[1] - 0.01], at: [540, 960], z: 0, ease: ease.inOut },
  { t: 92, w: 1090, rot: [5, -2, 0], poi: [MOD_C[0] + 0.01, MOD_C[1]], at: [540, 960], z: 0 },
  { t: 104, w: 1450, rot: [4, 4, -1], poi: [GO_C[0] - 0.03, GO_C[1] - 0.05], at: [600, 1020], z: 0, ease: ease.inOut },
  { t: 112, w: 1470, rot: [4, 4, -1], poi: [GO_C[0] - 0.03, GO_C[1] - 0.05], at: [600, 1020], z: 0 },
  { t: 130, w: 1100, rot: [5, -2, 0], poi: [MOD_C[0] + 0.02, MOD_C[1] + 0.02], at: [540, 980], z: 0, ease: ease.inOut },
  { t: 150, w: 1450, rot: [4, 5, -1], poi: [GRAJ_C[0] - 0.04, GRAJ_C[1] - 0.03], at: [600, 1020], z: 0, ease: ease.inOut },
  { t: 168, w: 1480, rot: [4, 6, -1], poi: [GRAJ_C[0] - 0.04, GRAJ_C[1] - 0.03], at: [600, 1020], z: 0 },
];
const markPics = [E.canvas(2000, 2400), E.canvas(2000, 2400)];
let markTurn = 0;
/** A take frame with a glowing frame drawing itself round a box (it moves with the footage). */
function markBox(image, box, u, alpha, color = '#5eea8f', glow = 'rgba(74,222,128,.9)', r = 18) {
  const g = markPics[(markTurn = 1 - markTurn)].getContext('2d');
  g.globalAlpha = 1;
  g.drawImage(image, 0, 0);
  if (alpha <= 0) return g.canvas;
  const [x, y, w, h] = box;
  const len = 2 * (w + h);
  g.save();
  g.globalAlpha = alpha;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.setLineDash([len * u, len]);
  E.roundRect(g, x - 8, y - 8, w + 16, h + 16, r);
  g.shadowColor = glow;
  g.shadowBlur = 30;
  g.lineWidth = 14;
  g.strokeStyle = '#070a18';
  g.stroke();
  g.shadowBlur = 0;
  g.lineWidth = 8;
  g.strokeStyle = color;
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = alpha * 0.1 * clamp(u * 2);
  g.fillStyle = color;
  g.fill();
  g.restore();
  return g.canvas;
}

async function shotLauncher(ctx, f, p) {
  // under it, for the first frames, the monitor leaves (drawn by shotMonitor's own logic)
  if (f < MODAL + 4) await shotMonitor(ctx, f, p);
  else nightStage(ctx, f, { at: [540, 1000], power: 0.85 });
  if (f >= MODAL + 4) embers(ctx, f + 200, { n: 14, seed: 19, alpha: 0.5, size: [2, 5], color: [120, 255, 170], speed: 0.5 });
  const lf = f - CLICK_NOTE;
  const tk = f - ZAP_OFF;
  let image = await uiFrame('zaproszenie13', tk);
  // the e4mc line of the invitation lights up (the world is opened by the friend: no server needed)
  const markA = f >= 459 && f < CLICK_DODAJ - 4 ? 1 - prog(f, CLICK_DODAJ - 10, CLICK_DODAJ - 4) : 0;
  if (markA > 0) image = markBox(image, BOX.e4mc, ease.inOut(prog(f, 460, 472)), markA);
  if (f >= MODAL + 4) E.hideAll3d();
  else {
    // shotMonitor already set its windows: keep them, add the launcher in front
  }
  const info = floatWin(win2, image, f, lf, { crop: PAGE_CROP, cam: ZAP_CAM, glowColor: '#4ade80', glowAlpha: 0.3, sweepAt: 24, alpha: clamp((f - CLICK_NOTE) / 6), sway: 0.5 });
  E.draw3d(ctx, {});
  // the clicks: rings and step badges where the pointer clicks
  const at = (uv) => toScreen(onWindow(info, uv[0], uv[1], 2));
  if (f >= CLICK_DODAJ - 2) {
    const a = at(GO_C);
    ring(ctx, a[0], a[1], f, CLICK_DODAJ, { r0: 20, r1: 220, frames: 16, width: 12, color: O_RGB });
    stepBadge(ctx, 2, a[0] - 230, a[1] - 90, f, CLICK_DODAJ, { k0: 0.8, out: CLICK_DODAJ + 30 });
  }
  if (f >= CLICK_GRAJ - 2) {
    const a = at(GRAJ_C);
    ring(ctx, a[0], a[1], f, CLICK_GRAJ, { r0: 20, r1: 220, frames: 16, width: 12, color: O_RGB });
    sparks(ctx, f, CLICK_GRAJ, a[0], a[1], { n: 50, power: 0.9, life: 24, seed: 29, color: '140,255,180' });
    stepBadge(ctx, 3, a[0] - 200, a[1] - 100, f, CLICK_GRAJ, { k0: 0.8 });
  }
  if (f >= MODAL) {
    scrim(ctx, 160, 600, 0.75);
    slam(ctx, 'LAUNCHER OD RAZU', SAFE.cx, 330, f, MODAL + 1, ink({ size: 76, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 12, rot: -0.02, out: 432 }));
    slam(ctx, 'ZAPROSZENIE', SAFE.cx, 340, f, 432, ink({ size: 96, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 14, rot: -0.02, out: CLICK_DODAJ }));
    slam(ctx, 'DO JEGO ŚWIATA', SAFE.cx, 470, f, 432 + 5, ink({ size: 104, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 15, rot: -0.02, out: CLICK_DODAJ }));
    if (f < 432) slam(ctx, 'OTWIERA…', SAFE.cx, 460, f, MODAL + 6, ink({ size: 116, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 16, rot: -0.02, out: 432 }));
    if (f >= 459 && f < CLICK_DODAJ) {
      const hd = at([0.3, centre(BOX.head)[1]]);
      okPill(ctx, 'BEZ SERWERA', hd[0], hd[1] + 14, f, 459, { size: 38, align: 'left', rot: -0.05, out: CLICK_DODAJ - 6 });
    }
    slam(ctx, 'DODAJ SERWER', SAFE.cx, 380, f, CLICK_DODAJ + 1, ink({ size: 108, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 15, rot: -0.02, out: CLICK_GRAJ }));
    slam(ctx, 'I GRAJ', SAFE.cx, 380, f, CLICK_GRAJ + 1, ink({ size: 150, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 19, rot: -0.02 }));
  }
  p.sat = 1.1;
  p.contrast = 1.05;
  p.bloom = 0.36;
}

// ───────────────────────────── 4 · you play together (drawn: an island, two generic heads) ─────────────────────────────
const SKIN = ['#f2c7a0', '#e0a77c', '#c98d5f', '#a86b43', '#7d4f31', '#f5d2b3'];
const HAIR = ['#4a2d1a', '#1c1512', '#d8b45a', '#b5532a', '#6b4a2e', '#2a1f3a', '#e8e1d6'];
const EYES = ['#3b6fd8', '#2f8f5b', '#5a3a22', '#3a3a52'];
const HATS = [null, 'beanie', null, 'cap', null, 'beanie', null, null, 'cap', 'beanie'];
function friendLook(i) {
  return { skin: SKIN[(i * 5 + 1) % SKIN.length], hair: HAIR[(i * 3 + 2) % HAIR.length], eye: EYES[(i * 7) % EYES.length], hat: HATS[i % HATS.length] };
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(clamp(v * k, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
/** One generic head as a little voxel cube (as in film8.js). (x, y) = centre of the face. */
function head(ctx, i, x, y, size, { alpha = 1, rot = 0 } = {}) {
  const L = friendLook(i);
  const p = size / 8;
  const d = size * 0.28;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  const x0 = -size / 2 - d * 0.35;
  const y0 = -size / 2 + d * 0.35;
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(x0 + 8, y0 + 12, size + d, size);
  const topColor = L.hat === 'beanie' ? '#d8283a' : L.hat === 'cap' ? '#ff8a2a' : L.hair;
  ctx.fillStyle = shade(topColor, 1.18);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + d, y0 - d);
  ctx.lineTo(x0 + size + d, y0 - d);
  ctx.lineTo(x0 + size, y0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(L.hat ? topColor : L.hair, 0.62);
  ctx.beginPath();
  ctx.moveTo(x0 + size, y0);
  ctx.lineTo(x0 + size + d, y0 - d);
  ctx.lineTo(x0 + size + d, y0 - d + size);
  ctx.lineTo(x0 + size, y0 + size);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(L.skin, 0.62);
  ctx.beginPath();
  ctx.moveTo(x0 + size, y0 + p * 3);
  ctx.lineTo(x0 + size + d, y0 + p * 3 - d);
  ctx.lineTo(x0 + size + d, y0 - d + size);
  ctx.lineTo(x0 + size, y0 + size);
  ctx.closePath();
  ctx.fill();
  const rows = ['HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SWPSSPWS', 'SSSNNSSS', 'SSMMMMSS', 'SSSSSSSS'];
  if (L.hat === 'beanie') {
    rows[0] = 'RRRRRRRR';
    rows[1] = 'BBBBBBBB';
  } else if (L.hat === 'cap') {
    rows[0] = 'CCCCCCCC';
    rows[1] = 'CCCCCCCC';
  }
  const col = { H: L.hair, S: L.skin, W: '#ffffff', P: L.eye, N: shade(L.skin, 0.86), M: shade(L.skin, 0.66), R: '#d8283a', B: '#f4f4f4', C: '#ff8a2a' };
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const k = rows[r][c];
      const lift = 1 + 0.06 * (hash(i * 31 + r * 8 + c) - 0.5);
      ctx.fillStyle = col[k].startsWith('#') ? shade(col[k], lift) : col[k];
      ctx.fillRect(x0 + c * p, y0 + r * p, p + 0.6, p + 0.6);
    }
  }
  if (L.hat === 'beanie') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0 + size / 2 + d / 2, y0 - d / 2 - p * 0.6, p * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = Math.max(2, size * 0.03);
  ctx.strokeStyle = 'rgba(10,8,20,.9)';
  ctx.strokeRect(x0, y0, size, size);
  ctx.restore();
}

/** An isometric block (top centre at (x, y), s = half width). */
function isoBlock(ctx, x, y, s, kind, seed) {
  const h = s * 1.15;
  const top = kind === 'grass' ? '#5fc24e' : kind === 'leaf' ? '#3f9a45' : kind === 'sand' ? '#e6d08f' : kind === 'wood' ? '#8a6038' : '#2f6fd8';
  const side = kind === 'grass' ? '#8a5a3a' : kind === 'leaf' ? '#357f3a' : kind === 'sand' ? '#cdb46e' : kind === 'wood' ? '#6b4628' : '#2558b8';
  const P = (pts, fill) => {
    ctx.beginPath();
    pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  P([[x, y - s * 0.5], [x + s, y], [x, y + s * 0.5], [x - s, y]], shade(top, 1 + 0.08 * (hash(seed) - 0.5)));
  P([[x - s, y], [x, y + s * 0.5], [x, y + s * 0.5 + h], [x - s, y + h]], shade(side, 0.86));
  P([[x + s, y], [x, y + s * 0.5], [x, y + s * 0.5 + h], [x + s, y + h]], shade(side, 0.64));
  if (kind === 'grass') {
    P([[x - s, y], [x, y + s * 0.5], [x, y + s * 0.5 + h * 0.22], [x - s, y + h * 0.22]], shade('#5fc24e', 0.8));
    P([[x + s, y], [x, y + s * 0.5], [x, y + s * 0.5 + h * 0.22], [x + s, y + h * 0.22]], shade('#5fc24e', 0.62));
  }
  ctx.strokeStyle = 'rgba(10,10,30,.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - s, y);
  ctx.lineTo(x, y + s * 0.5);
  ctx.lineTo(x + s, y);
  ctx.moveTo(x, y + s * 0.5);
  ctx.lineTo(x, y + s * 0.5 + h);
  ctx.stroke();
}
// the island: a 6×6 patch, heights 1–2, a small tree
const ISLAND = (() => {
  const cells = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const edge = i === 0 || j === 0 || i === 5 || j === 5;
    if ((i === 0 || i === 5) && (j === 0 || j === 5)) continue;
    cells.push({ i, j, k: 0, kind: edge ? 'sand' : 'grass' });
    if (!edge && (i + j) % 3 === 0 && i > 1) cells.push({ i, j, k: 1, kind: 'grass' });
  }
  cells.push({ i: 1, j: 3, k: 1, kind: 'wood' }, { i: 1, j: 3, k: 2, kind: 'wood' }, { i: 1, j: 3, k: 3, kind: 'leaf' }, { i: 1, j: 2, k: 3, kind: 'leaf' }, { i: 1, j: 4, k: 3, kind: 'leaf' }, { i: 0, j: 3, k: 3, kind: 'leaf' }, { i: 2, j: 3, k: 3, kind: 'leaf' }, { i: 1, j: 3, k: 4, kind: 'leaf' });
  cells.sort((a, b) => a.i + a.j - (b.i + b.j) || a.k - b.k);
  return cells;
})();
function island(ctx, cx, cy, s, f, rise) {
  const h = s * 1.15;
  ISLAND.forEach((c, n) => {
    const x = cx + (c.i - c.j) * s;
    const y0 = cy + (c.i + c.j) * s * 0.5 - c.k * h;
    const d = clamp(rise * 1.6 - n / ISLAND.length * 0.6);
    if (d <= 0) return;
    const y = y0 + (1 - ease.outBack(d, 1.6)) * 260;
    ctx.save();
    ctx.globalAlpha = clamp(d * 3);
    isoBlock(ctx, x, y, s, c.kind, n * 1.7);
    ctx.restore();
  });
}

async function shotTogether(ctx, f, p) {
  const t = f - TOGETHER;
  // dusk sky over the friend's world
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0d1240');
  sky.addColorStop(0.45, '#3a2a78');
  sky.addColorStop(0.7, '#c25a7a');
  sky.addColorStop(0.85, '#ff9a5c');
  sky.addColorStop(1, '#2a3f9a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  stars(ctx, f, { n: 70, alpha: 0.7, y1: 800 });
  glowAt(ctx, 540, 1300, 900, O_RGB, 0.4);
  // the sea
  const sea = ctx.createLinearGradient(0, 1330, 0, H);
  sea.addColorStop(0, '#2d5fc8');
  sea.addColorStop(1, '#0e1d5a');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 1330, W, H - 1330);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const y = 1350 + i * 38 + Math.sin(f * 0.05 + i) * 4;
    ctx.fillStyle = `rgba(255,190,140,${0.12 - i * 0.007})`;
    ctx.fillRect(540 - 260 + Math.sin(f * 0.03 + i * 2) * 30, y, 520 - i * 18, 4);
  }
  ctx.restore();
  const s = 58;
  const cx = 540;
  const cy = 1020;
  island(ctx, cx, cy, s, f, prog(f, TOGETHER - 2, TOGETHER + 16));
  // the two heads pop onto the island
  const seats = [[cx - s * 2.1, cy + s * 1.2 - 150, 3, 'Ziomek_Buduje', HEADS[0]], [cx + s * 2.5, cy + s * 2.3 - 150, 1, 'Ty', HEADS[1]]];
  for (const [x, y, look, name, f0] of seats) {
    if (f < f0) continue;
    const k = ease.outBack(prog(f, f0, f0 + 10), 2.6);
    const bob = Math.sin((f - f0) * 0.12) * 6;
    glowAt(ctx, x, y, 200, G_RGB, 0.35 * hit(f, f0, 20) + 0.15);
    head(ctx, look, x, y - 40 * (1 - k) + bob, 150 * k, { rot: look === 3 ? -0.08 : 0.08 });
    ring(ctx, x, y, f, f0, { r0: 40, r1: 260, frames: 18, width: 12 });
    sparks(ctx, f, f0, x, y, { n: 40, power: 0.8, life: 24, seed: f0, color: '140,255,180' });
    if (f >= f0 + 4) {
      ctx.save();
      ctx.globalAlpha = clamp((f - f0 - 4) / 4);
      ctx.font = HEAD(800, 30);
      const tw = ctx.measureText(name).width;
      E.roundRect(ctx, x - tw / 2 - 34, y - 160, tw + 54, 48, 24);
      ctx.fillStyle = 'rgba(8,11,30,.82)';
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(x - tw / 2 - 12, y - 136, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, x - tw / 2 + 4, y - 135);
      ctx.restore();
    }
  }
  embers(ctx, f, { n: 26, seed: 33, alpha: 0.6, size: [2, 5], color: [255, 210, 150], speed: 0.5 });
  scrim(ctx, 160, 700, 0.5);
  slamRow(ctx, [['I', WHITE], ['GRACIE', WHITE], ['RAZEM', GREEN], ['🤝', 'emoji']], SAFE.cx, 460, f, TOGETHER + 2, { size: 120, maxWidth: 820, align: 'center' });
  caption(ctx, 'w świecie „Wyspa” Ziomka', SAFE.cx, 600, f, TOGETHER + 14, { size: 36, maxWidth: 680 });
  stickerIn(ctx, '3 KLIKNIĘCIA', SAFE.low, 1200, f, 621, { size: 54, rot: -0.06, maxWidth: 660, ...ORANGE_STICKER });
  p.sat = 1.12;
  p.contrast = 1.05;
  p.bloom = 0.42;
}

// ───────────────────────────── 5 · the Znajomi page ─────────────────────────────
const FRIENDS_C = centre(BOX.friendsCard);
const PRIV_C = centre(BOX.privacy);
const SET2_C = centre(BOX.set2);
const DOL_C = centre(BOX.dolacz);
const ZN_CAM = [
  { t: 0, w: 900, rot: [12, 18, -3], poi: [0.5, 0.45], at: [540, 980] },
  { t: 12, w: 1040, rot: [7, 8, -1], poi: [0.5, 0.42], at: [540, 1000], ease: ease.outExpo },
  { t: 27, w: 1240, rot: [6, 4, -1], poi: [FRIENDS_C[0], FRIENDS_C[1]], at: [540, 960], ease: ease.inOut },
  // from „Dołącz” on, the right edge of the page (the button, the switches) stays left of x ≈ 820: TikTok's column of
  // buttons covers x ≈ 880–980 below y ≈ 780
  { t: 70, w: 1270, rot: [6, -1, 0], poi: [FRIENDS_C[0] + 0.015, FRIENDS_C[1] + 0.008], at: [540, 960] },
  { t: 81, w: 975, rot: [5, -3, 0], poi: [0.578, FRIENDS_C[1] + 0.01], at: [540, 960], ease: ease.inOut },
  { t: 100, w: 990, rot: [5, -3, 0], poi: [0.578, FRIENDS_C[1] + 0.01], at: [540, 960] },
  { t: 114, w: 870, rot: [5, -2, 0], poi: [0.615, PRIV_C[1] - 0.01], at: [540, 960], ease: ease.inOut },
  { t: 176, w: 880, rot: [5, -2, 0], poi: [0.615, PRIV_C[1]], at: [540, 960] },
  { t: 192, w: 900, rot: [5, -1, 0], poi: [0.612, SET2_C[1] - 0.01], at: [540, 960], ease: ease.inOut },
  { t: 220, w: 910, rot: [5, 0, 0], poi: [0.612, SET2_C[1] - 0.01], at: [540, 960] },
];
const rowPics = [E.canvas(2000, 2400), E.canvas(2000, 2400)];
let rowTurn = 0;
/** The rows of „Twoi znajomi” light up one by one (a green frame and a sweep), then stay softly lit. */
function markRows(image, f) {
  const g = rowPics[(rowTurn = 1 - rowTurn)].getContext('2d');
  g.drawImage(image, 0, 0);
  const fade = 1 - prog(f, PRIVACY - 10, PRIVACY);
  if (fade <= 0) return g.canvas;
  BOX.rows.forEach((b, i) => {
    const f0 = STATUS[i];
    if (f < f0) return;
    const a = (0.35 + 0.65 * hit(f, f0, 14)) * fade;
    g.save();
    g.globalAlpha = a;
    E.roundRect(g, b[0] - 12, b[1] - 6, b[2] + 24, b[3] + 12, 16);
    g.shadowColor = 'rgba(74,222,128,.9)';
    g.shadowBlur = 26;
    g.lineWidth = 6;
    g.strokeStyle = '#5eea8f';
    g.stroke();
    g.shadowBlur = 0;
    g.globalAlpha = a * 0.08;
    g.fillStyle = '#5eea8f';
    g.fill();
    g.restore();
    const sw = prog(f, f0, f0 + 14);
    if (sw > 0 && sw < 1) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const x = lerp(b[0] - 200, b[0] + b[2] + 200, sw);
      const gr = g.createLinearGradient(x - 160, 0, x + 160, 0);
      gr.addColorStop(0, 'rgba(120,255,170,0)');
      gr.addColorStop(0.5, `rgba(120,255,170,${0.22 * fade})`);
      gr.addColorStop(1, 'rgba(120,255,170,0)');
      g.fillStyle = gr;
      g.fillRect(b[0], b[1], b[2], b[3]);
      g.restore();
    }
  });
  return g.canvas;
}

async function shotZnajomi(ctx, f, p) {
  const lf = f - ZNAJOMI;
  nightStage(ctx, f, { at: [540, 1000], power: 0.85 });
  embers(ctx, f + 200, { n: 14, seed: 23, alpha: 0.5, size: [2, 5], color: [120, 255, 170], speed: 0.5 });
  E.hideAll3d();
  let image = await uiFrame('znajomi13', lf);
  if (f < PRIVACY) image = markRows(image, f);
  else if (f >= NOTIFY - 2) image = markBox(image, BOX.set2, ease.inOut(prog(f, NOTIFY, NOTIFY + 12)), 1);
  const info = floatWin(win, image, f, lf, { crop: PAGE_CROP, cam: ZN_CAM, glowColor: '#4ade80', glowAlpha: 0.3, sweepAt: 3 });
  E.draw3d(ctx, {});
  const at = (uv, dz = 2) => toScreen(onWindow(info, uv[0], uv[1], dz));
  STATUS.forEach((f0, i) => {
    const b = BOX.rows[i];
    const d = at(uvOf(b[0] + 30, b[1] + 80));
    ring(ctx, d[0], d[1], f, f0, { r0: 10, r1: 110, frames: 16, width: 8 });
  });
  if (f >= CLICK_OFF - 2) {
    const b = BOX.set1;
    const sw = at(uvOf(b[0] + b[2] - 30, b[1] + 60));
    ring(ctx, sw[0], sw[1], f, CLICK_OFF, { r0: 16, r1: 150, frames: 14, width: 10, color: O_RGB });
    ring(ctx, sw[0], sw[1], f, CLICK_ON, { r0: 16, r1: 150, frames: 14, width: 10, color: G_RGB });
  }
  scrim(ctx, 160, 640, 0.78);
  slam(ctx, 'ZAKŁADKA', SAFE.cx, 340, f, ZNAJOMI + 1, ink({ size: 84, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 13, rot: -0.02, out: 702 }));
  slam(ctx, 'ZNAJOMI', SAFE.cx, 490, f, ZNAJOMI + 5, ink({ size: 150, maxWidth: 820, fill: GREEN, from: 2.4, lineWidth: 19, rot: -0.02, out: 702 }));
  slamRow(ctx, [['WIDZISZ,', WHITE], ['KTO', WHITE], ['GRA', WHITE]], SAFE.cx, 350, f, 702, { size: 104, maxWidth: 820, align: 'center', out: PRIVACY });
  slamRow(ctx, [['I', WHITE], ['GDZIE', GREEN], ['👀', 'emoji']], SAFE.cx, 495, f, 707, { size: 130, maxWidth: 820, align: 'center', out: PRIVACY });
  if (f >= 729 && f < PRIVACY) {
    const d = at(DOL_C);
    caption(ctx, '„Dołącz” → zaproszenie do świata', SAFE.low, 1210, f, 729, { size: 34, maxWidth: 680, out: PRIVACY });
    ctx.save();
    ctx.globalAlpha = 1 - prog(f, PRIVACY - 4, PRIVACY);
    arrowTo(ctx, 560, 1165, d[0] - 10, d[1] + 40, prog(f, 731, 741), { bend: -0.25, width: 11, color: '#5eea8f' });
    ctx.restore();
  }
  slamRow(ctx, [['TY', WHITE], ['DECYDUJESZ,', WHITE]], SAFE.cx, 350, f, PRIVACY + 1, { size: 100, maxWidth: 820, align: 'center' });
  slamRow(ctx, [['CO', WHITE], ['WIDAĆ', GREEN], ['🔒', 'emoji']], SAFE.cx, 495, f, PRIVACY + 6, { size: 130, maxWidth: 820, align: 'center' });
  caption(ctx, 'wyłączone: znajomi widzą tylko „W grze”', SAFE.low, 1210, f, CLICK_OFF + 3, { size: 32, maxWidth: 680, out: CLICK_ON + 4, edge: `rgba(${O_RGB},.8)` });
  caption(ctx, '🔔 powiadomienia też wyłączysz', SAFE.low, 1210, f, NOTIFY, { size: 34, maxWidth: 680 });
  p.sat = 1.1;
  p.contrast = 1.05;
  p.bloom = 0.36;
}

// ───────────────────────────── 6 · recap and the build ─────────────────────────────
const RECAP_ITEMS = [
  { f: RECAP[0], icon: '🔔', a: 'NOTKA', b: 'NAD GRĄ' },
  { f: RECAP[1], icon: '👀', a: 'KTO GRA', b: 'I GDZIE' },
  { f: RECAP[2], icon: '▶️', a: 'DOŁĄCZASZ', b: 'DO ŚWIATA' },
];
async function shotRecap(ctx, f, p) {
  const b = ease.inCubic(prog(f, BUILD, END));
  nightStage(ctx, f, { at: [540, 900], power: 0.85 + 0.8 * hit(f, RECAP[0], 18) + 1.2 * b, green: 0.6 });
  speedLines(ctx, f, { cx: 540, cy: 860, alpha: 0.55 * b, n: 50, inner: 380, color: '170,255,200' });
  embers(ctx, f + 300, { n: 30, seed: 42, alpha: 0.7, size: [2, 6], color: [120, 255, 170], speed: 1 + 2 * b });
  embers(ctx, f + 900, { n: 12, seed: 47, alpha: 0.6, size: [2, 5], color: [255, 170, 80], speed: 1 + 2 * b });
  E.hideAll3d();
  // the real note floats behind the cards, turning slowly
  freeNote(await noteFrame(NOTE_REST + (f - RECAP[0]) * 0.5), 470, lerp(1260, 980, b), lerp(560, 300, b), { rot: [10, -14 + 8 * Math.sin(f * 0.03), -3], z: -300, alpha: 0.75 * (1 - b) * clamp((f - RECAP[0]) / 8), bright: 0.85 });
  E.draw3d(ctx, {});
  RECAP_ITEMS.forEach((r, i) => {
    if (f < r.f) return;
    const e = ease.outExpo(prog(f, r.f, r.f + 9));
    const y0 = 540 + i * 215;
    const y = lerp(y0, 860, b);
    const x = 140;
    const w = 660;
    const h = 186;
    const k = lerp(1.6, 1, e) * lerp(1, 0.4, b);
    ctx.save();
    ctx.translate(x + w / 2 + (1 - e) * -200, y);
    ctx.scale(k, k);
    ctx.rotate(-0.03 + (i - 1) * 0.015);
    ctx.globalAlpha = clamp((f - r.f + 1) / 3) * (1 - b * 0.9);
    E.roundRect(ctx, -w / 2 + 6, -h / 2 + 9, w, h, 34);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, -w / 2, -h / 2, w, h, 34);
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, 'rgba(40,48,120,.92)');
    g.addColorStop(1, 'rgba(16,20,56,.92)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = i === 0 ? '#ff9a3c' : '#5eea8f';
    ctx.stroke();
    glowAt(ctx, -w / 2 + 92, 0, 110, i === 0 ? O_RGB : G_RGB, 0.4);
    emoji(ctx, r.icon, -w / 2 + 92, 34, 92, { align: 'center' });
    type(ctx, r.a, -w / 2 + 180, -8, { size: 58, maxWidth: w - 210, fill: WHITE, align: 'left', lineWidth: 10, stroke: '#070a18' });
    type(ctx, r.b, -w / 2 + 180, 58, { size: 58, maxWidth: w - 210, fill: i === 0 ? ORANGE : GREEN, align: 'left', lineWidth: 10, stroke: '#070a18' });
    ctx.restore();
    ring(ctx, x + 92, y0, f, r.f, { r0: 30, r1: 200, frames: 16, width: 10, color: i === 0 ? O_RGB : G_RGB });
  });
  scrim(ctx, 160, 420, 0.6);
  slam(ctx, 'ZNAJOMI W LAUNCHERZE', SAFE.cx, 340, f, RECAP[0] + 1, ink({ size: 76, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 12, rot: -0.02, out: BUILD + 6 }));
  if (f >= BUILD) {
    glowAt(ctx, 540, 860, 700, G_RGB, 0.5 * b);
    slam(ctx, 'EKIPA WCHODZI…', SAFE.low, 1180, f, BUILD + 4, ink({ size: 100, maxWidth: 660, fill: WHITE, from: 2.2, lineWidth: 15, rot: -0.03, scale: 1 + 0.08 * b }));
  }
  p.sat = 1.12;
  p.contrast = 1.05;
  p.bloom = 0.38 + 0.3 * b;
}

// ───────────────────────────── 7 · the end card ─────────────────────────────
const END_NOTE = { x: 470, y: 860, w: 680 };
async function shotEnd(ctx, f, p) {
  const t = f - END;
  const loopOut = ease.inCubic(prog(f, LOOP - 3, LOOP + 5)); // the end card leaves for the loop (inside the whip)
  coverArena(ctx, f - TOTAL, { blur: 12 * (1 - ease.inOut(prog(f, LOOP, TOTAL - 4))), dim: 0.45 * (1 - ease.inOut(prog(f, LOOP, TOTAL - 4))) });
  glowAt(ctx, 540, 820, 900, G_RGB, (0.35 + 0.6 * hit(f, END, 16)) * (1 - loopOut));
  rays(ctx, f, 540, 820, { power: 0.8 * (1 - loopOut), n: 18, seed: 5, color: '120,255,170' });
  embers(ctx, f, { n: 40, seed: 41, alpha: 0.7 * (1 - loopOut), size: [2, 6], color: [140, 255, 180] });
  if (loopOut > 0) embers(ctx, f - TOTAL + 400, { n: 18, seed: 13, alpha: 0.55 * loopOut, size: [2, 5], color: [120, 255, 170], speed: 0.6 });
  shockwave(ctx, f, END, END_NOTE.x, END_NOTE.y);
  E.hideAll3d();
  // the note slams in (the hit), then rests and breathes with the bars; in the loop it slides into the cover's place
  const inK = ease.outExpo(prog(f, END, END + 8));
  const pulse = 1 + 0.025 * hit(f, END + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  const back = ease.inOut(prog(f, LOOP + 6, TOTAL - 1));
  const nx = lerp(END_NOTE.x, NOTE_C.x, back);
  const ny = lerp(END_NOTE.y, NOTE_C.y, back);
  const nw = lerp(END_NOTE.w * lerp(2.2, 1, inK) * pulse, NOTE_C.w, back);
  const rot = [lerp(lerp(-10, 4, inK), 4, back), lerp(-8, -8, back), lerp(lerp(6, -2, inK), -2, back)];
  const dot = freeNote(await noteFrame(lerp(NOTE_REST + Math.max(0, t) * 0.4, NOTE_REST, back)), nx, ny, nw, { rot, alpha: clamp((t + 1) / 2) });
  glowAt(ctx, nx, ny, lerp(560, 520, back), O_RGB, lerp(0.25 + 0.4 * hit(f, END, 14), 0.22, back));
  E.draw3d(ctx, {});
  glowAt(ctx, dot[0], dot[1], lerp(130, 120, back), G_RGB, lerp(0.6, 0.55, back));
  pings(ctx, dot[0], dot[1], f, { phase: 12, r1: 190, from: END });
  sparks(ctx, f, END, END_NOTE.x, END_NOTE.y, { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 2, color: '140,255,180' });
  sparks(ctx, f, END, END_NOTE.x, END_NOTE.y, { n: 60, power: 1.1, life: 50, seed: 37, color: '255,200,120', spread: Math.PI * 2 });
  const out = 1 - loopOut;
  if (out > 0) {
    ctx.save();
    ctx.globalAlpha = out;
    ctx.translate(0, -120 * loopOut);
    const tp = 1 + 0.026 * hit(f, END + BAR * Math.max(1, Math.floor(t / BAR)), 7);
    if (f >= END + 1) {
      const e = ease.outExpo(prog(f, END + 1, END + 7));
      typeRow(ctx, [['NIE', WHITE], ['PRZEGAPISZ,', WHITE]], SAFE.cx, 390, { size: 92, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * tp, alpha: clamp(t / 2), rot: -0.02 });
    }
    if (f >= END + 4) {
      const e = ease.outExpo(prog(f, END + 4, END + 11));
      typeRow(ctx, [['GDY', WHITE], ['EKIPA', GREEN]], SAFE.cx, 530, { size: 132, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * tp, alpha: clamp((t - 3) / 2), rot: -0.02 });
    }
    if (f >= END + 7) {
      const e = ease.outExpo(prog(f, END + 7, END + 14));
      typeRow(ctx, [['WCHODZI!', GREEN]], SAFE.cx, 672, { size: 150, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * tp, alpha: clamp((t - 6) / 2), rot: -0.02 });
    }
    // a light sweep over the headline now and then
    const swp = ((t - 40) % 120) / 40;
    if (t > 40 && swp > 0 && swp < 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const x = lerp(-100, W + 500, swp);
      const g = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
      g.addColorStop(0, 'rgba(200,255,220,0)');
      g.addColorStop(0.5, 'rgba(200,255,220,0.16)');
      g.addColorStop(1, 'rgba(200,255,220,0)');
      ctx.fillStyle = g;
      ctx.transform(1, 0, -0.35, 1, 0, 0);
      ctx.fillRect(0, 290, W * 1.8, 420);
      ctx.restore();
    }
    // end lines: the brand, the address, free
    if (f >= END_LINES[0]) {
      const e = ease.outBack(prog(f, END_LINES[0], END_LINES[0] + 10), 1.8);
      await brand(ctx, SAFE.low, 1012, 44, { alpha: clamp((f - END_LINES[0]) / 3), scale: e });
    }
    if (f >= END_LINES[1]) {
      const e = ease.outExpo(prog(f, END_LINES[1], END_LINES[1] + 10));
      ctx.save();
      ctx.globalAlpha *= clamp((f - END_LINES[1]) / 4);
      ctx.translate(SAFE.low, 1108 + (1 - e) * 40);
      ctx.rotate(-0.02);
      ctx.font = HEAD(900, 52);
      const a = 'hammerclient';
      const b = '.com';
      const wa = ctx.measureText(a).width;
      const wb = ctx.measureText(b).width;
      const w = wa + wb + 80;
      const h = 92;
      E.roundRect(ctx, -w / 2 + 6, -h / 2 + 9, w, h, h / 2);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fill();
      E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
      ctx.fillStyle = 'rgba(8,11,30,.94)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#5eea8f';
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(a, -w / 2 + 40, 4);
      ctx.fillStyle = '#5eea8f';
      ctx.fillText(b, -w / 2 + 40 + wa, 4);
      ctx.restore();
    }
    stickerIn(ctx, 'POBIERZ ZA DARMO', SAFE.low, 1196, f, END_LINES[2], { size: 46, rot: -0.05, maxWidth: 640, ...ORANGE_STICKER });
    ctx.restore();
  }
  // the loop: the cover's headline and brand come back (they are in place on the last frame, as on frame 0)
  if (f >= LOOP + 6) {
    const k = (i) => ease.outExpo(prog(f, LOOP + 8 + i * 3, LOOP + 20 + i * 3));
    await brand(ctx, SAFE.cx, 380, 40, { alpha: k(0), scale: lerp(1.4, 1, k(0)) });
    headline(ctx, { fly: [0, 1, 2].map((i) => 1 - k(i)) });
    coverCrosshair(ctx, prog(f, LOOP + 10, LOOP + 20));
  }
  p.sat = 1.14;
  p.contrast = 1.06;
  p.bloom = 0.4 + 0.15 * (1 - loopOut);
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: PUNCH, k: 0.55 }, { f: GAME, k: 0.6 }, { f: NOTE_IN, k: 0.5 }, { f: END, k: 1.25 }];
const CUTS = [
  { f: ZOOM, kind: 'zoom', k: 0.8 }, { f: STICK, kind: 'tick' }, { f: 81, kind: 'zoom', k: 0.4 },
  { f: GAME, kind: 'whipv', dir: -1 }, { f: GAME_HITS[1], kind: 'zoom', k: 0.35 }, { f: GAME_HITS[2], kind: 'zoom', k: 0.35 },
  { f: MONITOR, kind: 'whip', dir: 1 }, { f: GAME_HITS[3], kind: 'zoom', k: 0.5 }, { f: 270, kind: 'tick' }, { f: 297, kind: 'tick' },
  { f: ESC, kind: 'zoom', k: 0.5 }, { f: CLICK_NOTE, kind: 'zoom', k: 0.6 }, { f: MODAL, kind: 'tick' }, { f: 432, kind: 'zoom', k: 0.4 }, { f: 459, kind: 'tick' },
  { f: CLICK_DODAJ, kind: 'zoom', k: 0.5 }, { f: CLICK_GRAJ, kind: 'zoom', k: 0.6 },
  { f: TOGETHER, kind: 'whipv', dir: 1 }, { f: 621, kind: 'tick' },
  { f: ZNAJOMI, kind: 'whip', dir: -1 }, { f: 702, kind: 'zoom', k: 0.45 }, { f: PRIVACY, kind: 'whipv', dir: 1 },
  { f: CLICK_OFF, kind: 'tick' }, { f: CLICK_ON, kind: 'tick' }, { f: NOTIFY, kind: 'tick' },
  ...RECAP.map((f) => ({ f, kind: 'zoom', k: 0.5 })), { f: BUILD, kind: 'zoom', k: 0.6 },
  ...END_LINES.map((f, i) => ({ f, kind: i ? 'zoom' : 'tick', k: 0.35 })),
  { f: LOOP, kind: 'whipv', dir: -1 },
];
for (const t of STATUS) CUTS.push({ f: t, kind: 'tick' });
for (const t of HEADS) CUTS.push({ f: t, kind: 'tick' });

function finishing(f, p) {
  for (const h of HITS) {
    const e = hit(f, h.f, 8) * h.k;
    p.shift[0] += noise(f * 1.9, h.f) * 54 * e;
    p.shift[1] += noise(f * 2.3, h.f + 9) * 70 * e;
    p.rot += noise(f * 1.3, h.f + 5) * 0.04 * e;
    p.split += 15 * hit(f, h.f, 4) * h.k;
    p.radial += 0.2 * hit(f, h.f, 3.2) * h.k;
    p.zoom *= 1 + 0.1 * hit(f, h.f, 5) * h.k;
    const d = f - h.f;
    if (h.k >= 1) {
      // the big hit flashes a soft mint, not white (a white frame is a blinding blink on a phone)
      if (d >= 0 && d <= 2) p.flashColor = '#c8ffd8';
      p.flash += d === 0 ? 0.34 : d === 1 ? 0.18 : d === 2 ? 0.07 : 0;
    } else {
      if (d >= 0 && d <= 2) p.flashColor = '#d0ffe0';
      p.flash += (d === 0 ? 0.5 : d === 1 ? 0.25 : d === 2 ? 0.1 : 0) * h.k;
    }
  }
  if (f >= BUILD && f < END) {
    const r = prog(f, BUILD, END) ** 2;
    p.shift[0] += noise(f * 2.7, 77) * 16 * r;
    p.shift[1] += noise(f * 3.1, 78) * 16 * r;
    p.zoom *= 1 + 0.05 * r;
    p.split += 4 * r;
  }
  for (const c of CUTS) {
    if (c.kind === 'tick') {
      const e = hit(f, c.f, 2.4);
      p.zoom *= 1 + 0.03 * e;
      p.shift[0] += noise(f * 3.1, c.f) * 10 * e;
      p.shift[1] += noise(f * 3.7, c.f + 2) * 10 * e;
      p.split += 3 * e;
    } else if (c.kind === 'zoom') {
      p.zoom *= 1 + 0.16 * hit(f, c.f, 3.6) * c.k;
      p.radial += 0.11 * hit(f, c.f, 2.6) * c.k;
      p.split += 5 * hit(f, c.f, 2.5) * c.k;
      p.shift[0] += noise(f * 2.2, c.f) * 18 * hit(f, c.f, 5) * c.k;
      p.shift[1] += noise(f * 2.6, c.f + 2) * 22 * hit(f, c.f, 5) * c.k;
    } else {
      const axis = c.kind === 'whip' ? 0 : 1;
      const size = axis === 0 ? W : H * 0.7;
      const before = c.f - f;
      if (before > 0 && before <= 3) {
        const u = 1 - (before - 1) / 3;
        p.shift[axis] += -c.dir * size * 0.5 * u ** 2.2;
        p.blur[axis] += size * 1.15 * u ** 1.3;
      } else if (before <= 0 && before > -5) {
        const u = 1 + before / 5;
        p.shift[axis] += c.dir * size * 0.5 * u ** 2.6;
        p.blur[axis] += size * 1.15 * u ** 1.6;
      }
      p.split += 4 * hit(f, c.f, 2.5);
    }
  }
}

/** The big hit's light: a burst from the note, mint in the middle, indigo at the edges. */
function hitGlow(ctx, f) {
  const d = f - END;
  if (d < 0 || d > 2) return;
  const a = [0.9, 0.5, 0.2][d];
  const g = ctx.createRadialGradient(END_NOTE.x, END_NOTE.y, 0, END_NOTE.x, END_NOTE.y, 1500);
  g.addColorStop(0, `rgba(230,255,236,${a})`);
  g.addColorStop(0.2, `rgba(120,255,170,${0.8 * a})`);
  g.addColorStop(0.55, `rgba(70,90,255,${0.5 * a})`);
  g.addColorStop(1, `rgba(20,20,80,${0.35 * a})`);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

const ORDER = [
  [0, shotHook], [GAME, shotGame], [MONITOR, shotMonitor], [CLICK_NOTE, shotLauncher], [TOGETHER, shotTogether],
  [ZNAJOMI, shotZnajomi], [RECAP[0], shotRecap], [END, shotEnd],
];
const ctx = E.comp.getContext('2d');

async function frame(f) {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5] };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#05071a';
  ctx.fillRect(0, 0, W, H);
  E.hideAll3d();
  await shot(ctx, f, p);
  hitGlow(ctx, f);
  finishing(f, p);
  E.finish(f, p);
}
window.renderFrame = async (f) => {
  await frame(f);
  return true;
};
/** The cover is frame 0 itself. */
window.renderCover = async () => {
  await frame(0);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
