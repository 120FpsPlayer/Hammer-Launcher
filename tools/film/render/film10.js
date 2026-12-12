// „MAPA ŚWIATA POD M” – the timeline of TikTok #10 (Hammer Client: world map, minimap, waypoints, chunk borders).
// 1080×1920, 60 fps, 13 bars of 104 frames (138.46 BPM, epic trap in halftime) = 1352 frames = 22.53 s. The same grid
// as audio10.py (both read render/timeline10.json): frame 0 is the cover (the real map, „ZGUBIŁEŚ BAZĘ?”, the key M),
// the camera dives into the forest, M goes down on beat 3 of bar 0 (frame 78) and the real map opens, the drop on bar 1
// (104) zooms out over the explored world, one feature per bar from bar 2, the recap on bar 9, the title on bar 10,
// the end card on bar 11. Every game picture is a real recording of the game with Hammer Client (mc10-takes.py, slowed
// clock); the parchment, ink, compass, pins, key caps and the pointer are drawn here.
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, cover, soft, embers, sparks, speedLines, px } = E;

const T = await (await fetch('/render/timeline10.json')).json();
const BEAT = 26;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 13 * BAR; // 1352 frames
const S = { hook: 0, lost: T.lost, mkey: T.mkey, drop: T.drop, drag: T.drag, ppm: T.ppm, list: T.list, chat: T.chat, mini: T.mini, chunks: T.chunks, death: T.death, recap: T.recap[0], title: T.title, end: T.end, loop: T.loop };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)

// the palette: deep emerald / teal and old-map parchment gold
const GOLD = ['#fffbe8', '#f6da8a', '#d39b36'];
const WHITE = ['#ffffff', '#ffffff', '#dffcf2'];
const TEALT = ['#e8fff9', '#7ff0d6', '#1fb596'];
const RED = ['#fff0e8', '#ff9c7c', '#e0533e'];
const INK = '#2b1d0b';
const STROKE = '#03201a';
const SHADOW = 'rgba(1,14,11,.62)';
const SERIF = '"Liberation Serif", "DejaVu Serif", serif';
const EMOJI = '"Noto Color Emoji"';
const HEAD = (w, s) => `${w} ${s}px Montserrat, ${EMOJI}, "DejaVu Sans", sans-serif`;

// ───────────────────────────── footage ─────────────────────────────
// takes/clips/<take>/0001.jpg …: 60 fps, 1080×1920, each frame the average of five grabs of the slowed game
const CLIPS = { lost: 150, drag: 160, ppm: 156, list: 250, chat: 150, mini: 165, chunks: 174, death: 180 };
for (const [name, n] of Object.entries(window.CLIP_COUNTS ?? {})) if (name in CLIPS) CLIPS[name] = n;
const frame = (clip, i) => E.img(`/takes/clips/${clip}/${String(clamp(Math.round(i), 0, CLIPS[clip] - 1) + 1).padStart(4, '0')}.jpg`);
const still = (name) => E.img(`/takes/raw/${name}.png`);

// ───────────────────────────── small helpers ─────────────────────────────
/** Keyframes: keys = [{ t, …numbers or arrays, ease? }] → the values at local frame lf (ease belongs to the way INTO a key). */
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
/** Piecewise-linear time map: pairs [[film frame, take frame], …] → the take's frame at film frame lf. */
function remap(lf, pairs) {
  if (lf <= pairs[0][0]) return pairs[0][1] + (lf - pairs[0][0]);
  for (let i = 1; i < pairs.length; i++) {
    if (lf <= pairs[i][0]) {
      const [a0, b0] = pairs[i - 1];
      const [a1, b1] = pairs[i];
      return lerp(b0, b1, (lf - a0) / (a1 - a0));
    }
  }
  const [a, b] = pairs[pairs.length - 1];
  return b + (lf - a);
}

/** 2D value noise in 0…1 and its fractal sum (for the paper and the contour lines). */
function vnoise(x, y, seed = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const h = (a, b) => hash(a * 157.31 + b * 311.7 + seed * 71.9);
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(h(ix, iy), h(ix + 1, iy), u), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), u), v);
}
function fbm(x, y, seed = 0, oct = 4) {
  let s = 0;
  let a = 0.5;
  let n = 0;
  for (let o = 0; o < oct; o++) {
    s += vnoise(x, y, seed + o * 13) * a;
    n += a;
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s / n;
}

// ───────────────────────────── textures (made once) ─────────────────────────────
let PAPER = null;
/** Old-map parchment: warm, blotchy, with fibres and darker stains (540 × 960, drawn stretched). */
function paper() {
  if (PAPER) return PAPER;
  const w = 540;
  const h = 960;
  const c = E.canvas(w, h);
  const g = c.getContext('2d');
  const im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = fbm(x / 70, y / 70, 3, 4);
      const m = fbm(x / 9, y / 26, 7, 2);
      const stain = Math.max(0, fbm(x / 150, y / 150, 11, 3) - 0.58) * 2.4;
      const k = 0.8 + 0.26 * n + 0.07 * (m - 0.5) - 0.22 * stain;
      const i = (y * w + x) * 4;
      im.data[i] = clamp(238 * k - 10 * stain, 0, 255);
      im.data[i + 1] = clamp(219 * k - 24 * stain, 0, 255);
      im.data[i + 2] = clamp(168 * k - 40 * stain, 0, 255);
      im.data[i + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  PAPER = c;
  return c;
}

let CONTOURS = null;
/** Topographic contour lines and a faint graticule in gold, on a transparent sheet a bit larger than the frame. */
function contours() {
  if (CONTOURS) return CONTOURS;
  const cw = 1300;
  const ch = 2300;
  const c = E.canvas(cw, ch);
  const g = c.getContext('2d');
  const gx = 130;
  const gy = 230;
  const field = [];
  for (let j = 0; j <= gy; j++) {
    const row = [];
    for (let i = 0; i <= gx; i++) row.push(fbm(i / 26, j / 26, 21, 4));
    field.push(row);
  }
  const sx = cw / gx;
  const sy = ch / gy;
  g.lineCap = 'round';
  for (let L = 0; L < 14; L++) {
    const lev = 0.3 + L * 0.03;
    g.strokeStyle = L % 4 === 0 ? 'rgba(240,206,130,.55)' : 'rgba(240,206,130,.3)';
    g.lineWidth = L % 4 === 0 ? 2.4 : 1.4;
    g.beginPath();
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const a = field[j][i];
        const b = field[j][i + 1];
        const cc = field[j + 1][i + 1];
        const d = field[j + 1][i];
        const pts = [];
        const edge = (va, vb, x0, y0, x1, y1) => {
          if ((va < lev) !== (vb < lev)) {
            const t = (lev - va) / (vb - va);
            pts.push([(x0 + (x1 - x0) * t) * sx, (y0 + (y1 - y0) * t) * sy]);
          }
        };
        edge(a, b, i, j, i + 1, j);
        edge(b, cc, i + 1, j, i + 1, j + 1);
        edge(cc, d, i + 1, j + 1, i, j + 1);
        edge(d, a, i, j + 1, i, j);
        for (let k = 0; k + 1 < pts.length; k += 2) {
          g.moveTo(pts[k][0], pts[k][1]);
          g.lineTo(pts[k + 1][0], pts[k + 1][1]);
        }
      }
    }
    g.stroke();
  }
  g.strokeStyle = 'rgba(240,206,130,.16)';
  g.lineWidth = 1.5;
  g.setLineDash([10, 12]);
  for (let x = 50; x < cw; x += 180) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, ch);
    g.stroke();
  }
  for (let y = 40; y < ch; y += 180) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(cw, y);
    g.stroke();
  }
  CONTOURS = c;
  return c;
}

// ───────────────────────────── the stage: emerald, contours, gold dust ─────────────────────────────
function stage(ctx, f, { glow = 1, at = [540, 820], drift = 0, contour = 0.5, dust = 1, seed = 3 } = {}) {
  const g = ctx.createRadialGradient(at[0], at[1], 40, at[0], at[1], 1400);
  g.addColorStop(0, '#0f5a4b');
  g.addColorStop(0.35, '#08392f');
  g.addColorStop(0.75, '#04221c');
  g.addColorStop(1, '#021511');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (contour > 0) {
    ctx.save();
    ctx.globalAlpha = contour;
    const c = contours();
    const k = 1 + 0.04 * Math.sin(f * 0.004);
    ctx.translate(W / 2, H / 2);
    ctx.scale(k, k);
    ctx.drawImage(c, -c.width / 2 + Math.sin(f * 0.006) * 30 + drift, -c.height / 2 - f * 0.25 % 180);
    ctx.restore();
  }
  if (glow > 0) {
    const l = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 760);
    l.addColorStop(0, `rgba(255,214,130,${0.22 * glow})`);
    l.addColorStop(0.45, `rgba(60,210,170,${0.1 * glow})`);
    l.addColorStop(1, 'rgba(60,210,170,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = l;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (dust > 0) gold(ctx, f, { alpha: dust, seed });
}
/** Gold dust drifting up (the film's embers). */
function gold(ctx, f, { alpha = 1, seed = 3, n = 40, area = [0, 0, W, H] } = {}) {
  embers(ctx, f, { n, seed, speed: 0.8, alpha: 0.75 * alpha, area, size: [1.5, 5], color: [255, 214, 130] });
}
/** An emerald veil that darkens the edges (over footage): the film's colour without hiding the game. */
function veil(ctx, a = 0.55, { top = 0, bottom = 0 } = {}) {
  const g = ctx.createRadialGradient(W / 2, H * 0.47, H * 0.26, W / 2, H * 0.5, H * 0.76);
  g.addColorStop(0, 'rgba(2,24,19,0)');
  g.addColorStop(1, `rgba(2,24,19,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (top > 0) {
    const t = ctx.createLinearGradient(0, 150, 0, 760);
    t.addColorStop(0, `rgba(2,22,18,${top})`);
    t.addColorStop(0.6, `rgba(2,22,18,${top * 0.7})`);
    t.addColorStop(1, 'rgba(2,22,18,0)');
    ctx.fillStyle = t;
    ctx.fillRect(0, 0, W, 760);
  }
  if (bottom > 0) {
    const b = ctx.createLinearGradient(0, 860, 0, 1500);
    b.addColorStop(0, 'rgba(2,22,18,0)');
    b.addColorStop(0.5, `rgba(2,22,18,${bottom})`);
    b.addColorStop(1, `rgba(2,22,18,${bottom * 0.75})`);
    ctx.fillStyle = b;
    ctx.fillRect(0, 860, W, 1060);
  }
}
/** The gold double rule of an old map around the frame, with corner ornaments. */
function mapFrame(ctx, { inset = 34, alpha = 1, grow = 1 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const x0 = inset;
  const y0 = inset;
  const x1 = W - inset;
  const y1 = H - inset;
  ctx.lineJoin = 'miter';
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 8;
  const len = 2 * (x1 - x0 + y1 - y0);
  ctx.setLineDash([len * grow, len]);
  ctx.strokeStyle = 'rgba(244,210,130,.95)';
  ctx.lineWidth = 5;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = 'rgba(244,210,130,.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 + 14, y0 + 14, x1 - x0 - 28, y1 - y0 - 28);
  ctx.setLineDash([]);
  // the scale ticks along the inner rule
  ctx.strokeStyle = 'rgba(244,210,130,.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = x0 + 60; x < x1 - 40; x += 40) {
    ctx.moveTo(x, y0 + 4);
    ctx.lineTo(x, y0 + 12);
    ctx.moveTo(x, y1 - 4);
    ctx.lineTo(x, y1 - 12);
  }
  for (let y = y0 + 60; y < y1 - 40; y += 40) {
    ctx.moveTo(x0 + 4, y);
    ctx.lineTo(x0 + 12, y);
    ctx.moveTo(x1 - 4, y);
    ctx.lineTo(x1 - 12, y);
  }
  ctx.stroke();
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f4d282';
    ctx.fillRect(-11, -11, 22, 22);
    ctx.fillStyle = '#06302a';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.restore();
}

/** A compass rose: 16 points in gold and emerald, rings with ticks and an N. */
function compass(ctx, x, y, r, { rot = 0, alpha = 1, glow = 0 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  if (glow > 0) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.2);
    g.addColorStop(0, `rgba(255,220,140,${0.5 * glow})`);
    g.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(-r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = r * 0.12;
  ctx.shadowOffsetY = r * 0.05;
  ctx.strokeStyle = '#f2cf7e';
  ctx.lineWidth = r * 0.035;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = r * 0.018;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const l = i % 4 === 0 ? 0.1 : 0.05;
    ctx.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
    ctx.lineTo(Math.cos(a) * r * (0.86 + l), Math.sin(a) * r * (0.86 + l));
  }
  ctx.stroke();
  const point = (a, len, wid, light, dark) => {
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len);
    ctx.lineTo(wid, -wid);
    ctx.closePath();
    ctx.fillStyle = light;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len);
    ctx.lineTo(-wid, -wid);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.restore();
  };
  for (let i = 0; i < 16; i++) if (i % 2) point((i / 16) * Math.PI * 2, r * 0.5, r * 0.06, '#e9c46f', '#0d4a3f');
  for (let i = 0; i < 8; i += 2) point(((i + 1) / 8) * Math.PI * 2, r * 0.62, r * 0.09, '#f6dc94', '#0a3b33');
  for (let i = 0; i < 4; i++) point((i / 4) * Math.PI * 2, r * 0.84, r * 0.13, i === 0 ? '#fff3cf' : '#f2cf7e', i === 0 ? '#c8402e' : '#06302a');
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.07, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3cf';
  ctx.fill();
  ctx.font = `700 ${r * 0.26}px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3cf';
  ctx.strokeStyle = '#03201a';
  ctx.lineWidth = r * 0.04;
  ctx.strokeText('N', 0, -r * 1.16);
  ctx.fillText('N', 0, -r * 1.16);
  ctx.restore();
}

/** Ink: a dotted travel path drawn up to u (0…1) along the points, with a glowing nib at its head. */
function inkPath(ctx, pts, u, { color = '#ffe3a0', width = 9, dash = [4, 26], glow = 1, alpha = 1, nib = true } = {}) {
  if (u <= 0 || alpha <= 0) return null;
  const seg = [];
  let L = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    L += d;
  }
  const want = L * clamp(u);
  let acc = 0;
  let head = pts[0];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    acc = 0;
    for (let i = 1; i < pts.length; i++) {
      if (acc + seg[i - 1] >= want) {
        const t = (want - acc) / seg[i - 1];
        head = [lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t)];
        ctx.lineTo(head[0], head[1]);
        return;
      }
      acc += seg[i - 1];
      ctx.lineTo(pts[i][0], pts[i][1]);
      head = pts[i];
    }
  };
  ctx.setLineDash(dash.map((d) => d + width * 0.0));
  path();
  ctx.strokeStyle = 'rgba(3,22,18,.85)';
  ctx.lineWidth = width + 8;
  ctx.stroke();
  if (glow > 0) {
    ctx.shadowColor = `rgba(255,205,110,${0.9 * glow})`;
    ctx.shadowBlur = 18;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  if (nib && u < 1) {
    const g = ctx.createRadialGradient(head[0], head[1], 0, head[0], head[1], 40);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.3, 'rgba(255,214,120,.8)');
    g.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(head[0] - 40, head[1] - 40, 80, 80);
  }
  ctx.restore();
  return head;
}

/** A map pin that drops in at f0 with a bounce (the „clunk” of the music), with a paper tag. */
function pin(ctx, x, y, f, f0, { color = '#ff9f43', label = '', size = 1, tagSide = 1, alpha = 1, out = null } = {}) {
  if (f < f0 - 8 || (out != null && f >= out)) return;
  const t = f - f0;
  let dy = 0;
  let sq = 1;
  if (t < 0) dy = -260 * ease.inCubic(clamp(-t / 8));
  else {
    dy = -24 * Math.exp(-t / 5) * Math.abs(Math.sin(t * 0.55));
    sq = 1 - 0.18 * Math.exp(-t / 3);
  }
  const a = alpha * clamp((t + 8) / 4) * (out != null ? clamp((out - f) / 4) : 1);
  const s = 54 * size;
  ctx.save();
  ctx.globalAlpha = a;
  // shadow on the map
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.beginPath();
  ctx.ellipse(x, y + 4, s * 0.34 * (1 + dy / -400), s * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (t >= 0) ring(ctx, x, y, f, f0, { r0: s * 0.2, r1: s * 1.9, color: '255,214,130', frames: 18, width: 7 });
  ctx.translate(x, y + dy);
  ctx.scale(1 / sq, sq);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-s * 0.18, -s * 0.42, -s * 0.5, -s * 0.62, -s * 0.5, -s * 0.98);
  ctx.arc(0, -s * 0.98, s * 0.5, Math.PI, 0);
  ctx.bezierCurveTo(s * 0.5, -s * 0.62, s * 0.18, -s * 0.42, 0, 0);
  const g = ctx.createLinearGradient(0, -s * 1.5, 0, 0);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.18, color);
  g.addColorStop(1, shade(color, 0.55));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = s * 0.08;
  ctx.strokeStyle = STROKE;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -s * 0.98, s * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#fff6df';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  if (label) tag(ctx, label, x + tagSide * s * 0.62, y + dy - s * 0.98, { size: 36 * size, alpha: a * clamp((t - 2) / 5), side: tagSide });
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${Math.round(((n >> 16) & 255) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`;
};
/** A small paper tag with italic serif ink (the cartographer's hand). */
function tag(ctx, str, x, y, { size = 36, alpha = 1, side = 1, rot = -0.03 } = {}) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `italic 700 ${size}px ${SERIF}`;
  const w = ctx.measureText(str).width + size * 0.9;
  const h = size * 1.45;
  ctx.translate(x, y);
  ctx.rotate(rot);
  const x0 = side > 0 ? 0 : side < 0 ? -w : -w / 2;
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  E.roundRect(ctx, x0, -h / 2, w, h, 6);
  ctx.save();
  ctx.clip();
  ctx.drawImage(paper(), 0, 0, 270, 120, x0, -h / 2, w, h);
  ctx.restore();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(120,80,30,.9)';
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x0 + size * 0.45, size * 0.04);
  ctx.restore();
}

function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 170, color = '255,214,130', frames = 16, width = 9 } = {}) {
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

/** A keyboard key in the film's style (not part of the game's picture): which key a feature uses. */
function keycap(ctx, label, x, y, f, f0, { down = [], size = 150, out = null, rot = 0, scale = 1, note = '' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 9), 2.2);
  const pressed = down.some(([a, b]) => f >= a && f < b);
  const o = out != null ? prog(f, out - 5, out) : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(e * scale * (1 + 0.3 * o), e * scale * (1 + 0.3 * o));
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (1 - o);
  ctx.font = `900 ${size * 0.52}px Montserrat`;
  const w = Math.max(size, ctx.measureText(label).width + size * 0.6);
  const h = size;
  const dy = pressed ? size * 0.09 : 0;
  // the key's body
  E.roundRect(ctx, -w / 2, -h / 2 + size * 0.13, w, h, size * 0.2);
  ctx.fillStyle = '#021511';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2 + size * 0.08, w, h, size * 0.2);
  ctx.fillStyle = '#8a6524';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2 + dy, w, h - size * 0.04, size * 0.2);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  if (pressed) {
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(1, '#e0a63c');
  } else {
    g.addColorStop(0, '#12594b');
    g.addColorStop(1, '#073229');
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = size * 0.045;
  ctx.strokeStyle = pressed ? '#fff8dc' : '#f2cf7e';
  ctx.stroke();
  // the top face's inner bevel
  E.roundRect(ctx, -w / 2 + size * 0.1, -h / 2 + dy + size * 0.08, w - size * 0.2, h - size * 0.3, size * 0.14);
  ctx.lineWidth = size * 0.02;
  ctx.strokeStyle = pressed ? 'rgba(120,70,10,.4)' : 'rgba(242,207,126,.35)';
  ctx.stroke();
  ctx.fillStyle = pressed ? '#2b1906' : '#fff3cf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, dy + size * 0.0);
  if (note) {
    ctx.font = HEAD(900, size * 0.3);
    ctx.textAlign = 'left';
    ctx.lineWidth = size * 0.07;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = STROKE;
    ctx.strokeText(note, w / 2 + size * 0.18, size * 0.04);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(note, w / 2 + size * 0.18, size * 0.04);
  }
  ctx.restore();
  if (pressed) {
    for (const [a] of down) if (f >= a && f < a + 16) ring(ctx, x, y, f, a, { r0: size * 0.5, r1: size * 1.6, frames: 16, width: 10 });
  }
}

/** A mouse with the right button lit: PPM. */
function mouseIcon(ctx, x, y, f, f0, { press = [], size = 120, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 9), 2.2);
  const lit = press.some(([a, b]) => f >= a && f < b);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(e, e);
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 4) : 1);
  const w = size * 0.72;
  const h = size;
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  E.roundRect(ctx, -w / 2, -h / 2, w, h, w / 2);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#12594b');
  g.addColorStop(1, '#062b24');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = size * 0.045;
  ctx.strokeStyle = '#f2cf7e';
  ctx.stroke();
  // the right button
  ctx.save();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, w / 2);
  ctx.clip();
  ctx.fillStyle = lit ? '#ffd76a' : 'rgba(242,207,126,.22)';
  ctx.fillRect(0, -h / 2, w / 2, h * 0.42);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  ctx.lineTo(0, -h / 2 + h * 0.42);
  ctx.moveTo(-w / 2, -h / 2 + h * 0.42);
  ctx.lineTo(w / 2, -h / 2 + h * 0.42);
  ctx.lineWidth = size * 0.03;
  ctx.strokeStyle = '#f2cf7e';
  ctx.stroke();
  ctx.restore();
  if (lit) for (const [a] of press) if (f >= a && f < a + 16) ring(ctx, x + size * 0.18, y - size * 0.3, f, a, { r0: 10, r1: size, frames: 16, width: 8 });
}

// ───────────────────────────── type ─────────────────────────────
/** The film's kinetic type: Montserrat 900, dark emerald outline, gold or white fill. */
function gtype(ctx, str, x, y, o = {}) {
  return type(ctx, str, x, y, { fill: GOLD, stroke: STROKE, shadow: SHADOW, ...o });
}
/** A word that slams in at f0 (big → its size), optionally out at `out`. */
function gslam(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0) return null;
  const e = ease.outExpo(prog(f, f0, f0 + (o.frames ?? 7)));
  let alpha = clamp((f - f0 + 1) / 2);
  let s = lerp(o.from ?? 2.4, 1, e) * (1 + 0.03 * Math.sin(Math.min(1, (f - f0) / 14) * Math.PI) * (f - f0 < 14 ? 1 : 0));
  if (o.out != null) {
    if (f >= o.out) return null;
    const u = prog(f, o.out - 4, o.out);
    alpha *= 1 - u;
    s *= 1 + 0.25 * u * u;
  }
  const t = prog(f, f0, f0 + 7);
  if (t < 1) {
    for (let k = 3; k >= 1; k--) {
      const tk = clamp(t - k * 0.09);
      gtype(ctx, str, x, y, { ...o, scale: lerp(o.from ?? 2.4, 1, ease.outExpo(tk)), alpha: alpha * 0.16 * (4 - k), lineWidth: 0, shadow: null });
    }
  }
  return gtype(ctx, str, x, y, { ...o, scale: s, alpha: alpha * (o.alpha ?? 1), rot: (o.rot ?? -0.025) - 0.05 * (1 - e) });
}
/** Letters typed one after another from f0 (a cartographer's hand writing the word), each with a small pop. */
function typed(ctx, str, x, y, f, f0, { per = 3, size = 120, fill = WHITE, align = 'center', rot = -0.03, alpha = 1, maxWidth = 820 } = {}) {
  if (f < f0) return;
  ctx.save();
  ctx.font = `900 ${size}px Montserrat`;
  let total = ctx.measureText(str).width;
  const k = Math.min(1, maxWidth / total);
  const sz = size * k;
  ctx.font = `900 ${sz}px Montserrat`;
  total = ctx.measureText(str).width;
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  let cx = align === 'center' ? -total / 2 : 0;
  const chars = [...str];
  ctx.font = `900 ${sz}px Montserrat`;
  chars.forEach((ch, i) => {
    const w = ctx.measureText(ch).width;
    const fi = f0 + i * per;
    if (f >= fi) {
      const e = ease.outBack(prog(f, fi, fi + 6), 2.6);
      gtype(ctx, ch, cx + w / 2, 0, { size: sz, fill, scale: lerp(1.8, 1, e), alpha: alpha * clamp((f - fi + 1) / 2), align: 'center' });
    }
    cx += w;
  });
  ctx.restore();
}

/** A caption on an emerald plate with a gold rule and two small diamonds. */
function plate(ctx, str, x, y, f, f0, { size = 40, fill = '#ffffff', out = null, maxWidth = 680, accent = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(800, size);
  let tw = ctx.measureText(str).width;
  if (tw + size * 1.8 > maxWidth) {
    size *= (maxWidth - size * 1.8) / tw;
    ctx.font = HEAD(800, size);
    tw = ctx.measureText(str).width;
  }
  const w = tw + size * 1.8;
  const h = size * 1.8;
  const yy = y + (1 - e) * 36;
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, 10);
  ctx.fillStyle = 'rgba(3,30,24,.92)';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(242,207,126,.9)';
  ctx.stroke();
  E.roundRect(ctx, x - w / 2 + 7, yy - h / 2 + 7, w - 14, h - 14, 6);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(242,207,126,.4)';
  ctx.stroke();
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(x + sx * (w / 2 - size * 0.48), yy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#f2cf7e';
    ctx.fillRect(-size * 0.11, -size * 0.11, size * 0.22, size * 0.22);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (accent) {
    // „word ACCENT”: the accent part in gold
    const i = str.indexOf(accent);
    const a = str.slice(0, i);
    const b = str.slice(i + accent.length);
    const wa = ctx.measureText(a).width;
    const wb = ctx.measureText(accent).width;
    let cx = x - tw / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = fill;
    ctx.fillText(a, cx, yy + size * 0.05);
    cx += wa;
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(accent, cx, yy + size * 0.05);
    cx += wb;
    ctx.fillStyle = fill;
    ctx.fillText(b, cx, yy + size * 0.05);
  } else {
    ctx.fillStyle = fill;
    ctx.fillText(str, x, yy + size * 0.05);
  }
  ctx.restore();
}

/** The title band behind a headline: a dark emerald ribbon with gold edges, drawn in from the left. */
function ribbon(ctx, x, y, w, h, f, f0, { rot = -0.03, alpha = 1, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const u = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha * (out != null ? clamp((out - f) / 4) : 1);
  const ww = w * u;
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(-w / 2 - 30, -h / 2);
  ctx.lineTo(-w / 2 + ww, -h / 2);
  ctx.lineTo(-w / 2 + ww + 30, 0);
  ctx.lineTo(-w / 2 + ww, h / 2);
  ctx.lineTo(-w / 2 - 30, h / 2);
  ctx.lineTo(-w / 2, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, 'rgba(10,72,60,.95)');
  g.addColorStop(1, 'rgba(3,32,26,.95)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f2cf7e';
  ctx.stroke();
  ctx.restore();
}

// ───────────────────────────── the pointer (the recordings have none) ─────────────────────────────
const logs = {};
async function mouseLog(take) {
  if (!logs[take]) {
    const j = await (await fetch(`/takes/raw/${take}-mouse.json`)).json();
    logs[take] = j.log;
    logs[take].lead = (j.lead ?? 1.2) / (j.slow ?? 25);   // the log starts 1.2 s of real time after the grab
  }
  return logs[take];
}
const CURSOR = new Path2D('M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z');
/** Draws the pointer at take time tc (game seconds); map(x, y) → frame position. */
function pointer(ctx, log, tc, map = (x, y) => [x, y], { k = 2.8 } = {}) {
  let i = 0;
  while (i < log.length - 1 && (log[i + 1].t ?? 0) <= tc) i++;
  const pts = log.filter((e) => e.x != null);
  let a = pts[0];
  let b = pts[0];
  for (const e of pts) {
    if (e.t <= tc) a = e;
    if (e.t > tc) {
      b = e;
      break;
    }
    b = e;
  }
  const u = b.t > a.t ? clamp((tc - a.t) / (b.t - a.t)) : 0;
  const [x, y] = map(lerp(a.x, b.x, u), lerp(a.y, b.y, u));
  for (const e of log) {
    if (!(e.click || e.down) || tc < e.t || tc > e.t + 0.3) continue;
    const q = (tc - e.t) / 0.3;
    const [ex, ey] = map(e.x, e.y);
    ctx.save();
    ctx.globalAlpha = 1 - q;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,224,140,.98)';
    ctx.fillStyle = 'rgba(255,200,90,.25)';
    ctx.beginPath();
    ctx.arc(ex, ey, 16 + 46 * ease.outCubic(q), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x - 6, y - 5);
  ctx.scale(k, k);
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff';
  ctx.fill(CURSOR);
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#03201a';
  ctx.stroke(CURSOR);
  ctx.restore();
  return { x, y };
}

/** A part of a picture (src [x, y, w, h]) shown big in a gold-framed lens (dst [x, y, w, h]), optionally round. */
function lens(ctx, image, src, dst, { round = false, alpha = 1, frame = true, radius = 22 } = {}) {
  if (alpha <= 0) return;
  const [dx, dy, dw, dh] = dst;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  if (round) ctx.arc(dx + dw / 2, dy + dh / 2, dw / 2, 0, Math.PI * 2);
  else E.roundRect(ctx, dx, dy, dw, dh, radius);
  ctx.fillStyle = '#021511';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.save();
  ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, src[0], src[1], src[2], src[3], dx, dy, dw, dh);
  ctx.restore();
  if (frame) {
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#f2cf7e';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(3,32,26,.9)';
    ctx.beginPath();
    if (round) ctx.arc(dx + dw / 2, dy + dh / 2, dw / 2 - 7, 0, Math.PI * 2);
    else E.roundRect(ctx, dx + 7, dy + 7, dw - 14, dh - 14, Math.max(4, radius - 7));
    ctx.stroke();
  }
  ctx.restore();
}

// ── SHOTS ──
// ───────────────────────────── the map stills ─────────────────────────────
// takes/raw/map-*.png: the real world map (M) in a 1080×1920 window, opened in the forest (P0): as it opens (2 px per
// block), three and six wheel notches in, and the widest (1.70457 px per block); cover-0.png: the same map at its widest,
// dragged so the middle between the forest and home is in the centre. Hammer Client's screens use one UI unit per real
// pixel at this size: the map is the rectangle MAPR, the block at its centre (MC) is the still's centre c.
const MAPR = [12, 50, 1056, 1840];
const MC = [540, 970];
const ZMIN = 1.70457;                                   // WorldMapScreen.minZoom for a 1056 × 1840 map
const P0 = [1200.5, 150.5];                             // the forest (the player when the map opens)
const HOMEW = [1046.5, 545.5];                          // the „Dom” waypoint
const STILLS = [
  { name: 'cover-0', s: ZMIN, c: [T.coverC?.[0] ?? 1123.5, T.coverC?.[1] ?? 348] },
  { name: 'map-min', s: ZMIN, c: P0 },
  { name: 'map-open', s: 2, c: P0 },
  { name: 'map-in3', s: 2 * 1.25 ** 3, c: P0 },
  { name: 'map-in6', s: 2 * 1.25 ** 6, c: P0 },
];
const layers = {};
/** A still's map rectangle on its own canvas with its edges feathered (so the finer stills melt into the wider ones). */
async function layer(name, feather = 70) {
  if (layers[name]) return layers[name];
  const im = await still(name);
  const c = E.canvas(MAPR[2], MAPR[3]);
  const g = c.getContext('2d');
  g.drawImage(im, MAPR[0], MAPR[1], MAPR[2], MAPR[3], 0, 0, MAPR[2], MAPR[3]);
  if (feather > 0) {
    g.globalCompositeOperation = 'destination-in';
    const lx = g.createLinearGradient(0, 0, c.width, 0);
    lx.addColorStop(0, 'rgba(0,0,0,0)');
    lx.addColorStop(feather / c.width, 'rgba(0,0,0,1)');
    lx.addColorStop(1 - feather / c.width, 'rgba(0,0,0,1)');
    lx.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lx;
    g.fillRect(0, 0, c.width, c.height);
    const ly = g.createLinearGradient(0, 0, 0, c.height);
    ly.addColorStop(0, 'rgba(0,0,0,0)');
    ly.addColorStop(feather / c.height, 'rgba(0,0,0,1)');
    ly.addColorStop(1 - feather / c.height, 'rgba(0,0,0,1)');
    ly.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = ly;
    g.fillRect(0, 0, c.width, c.height);
  }
  layers[name] = c;
  return c;
}
/** A view of the map: s pixels per block, the world point wc at the screen point at. */
const view = (s, wc, at = MC) => ({ s, wc, at, p: (wx, wz) => [at[0] + (wx - wc[0]) * s, at[1] + (wz - wc[1]) * s] });
/** Draws the real map for a view from the stills: the widest first, the finer ones over it where they reach. */
async function mapView(ctx, v, { only = null, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingQuality = 'high';
  let first = true;
  for (const st of STILLS) {
    if (only && !only.includes(st.name)) continue;
    const k = v.s / st.s;
    if (!first && k * MAPR[2] < 160) continue;
    const c = await layer(st.name, first ? 0 : 70);
    const [ox, oy] = v.p(st.c[0], st.c[1]);
    ctx.drawImage(c, ox - (MC[0] - MAPR[0]) * k, oy - (MC[1] - MAPR[1]) * k, MAPR[2] * k, MAPR[3] * k);
    first = false;
  }
  ctx.restore();
}

/** The marker of a place on the map: a gold ring that breathes and a paper tag. */
function placeMark(ctx, x, y, f, f0, label, { side = 1, color = '255,214,130', out = null, r = 30 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const a = clamp((f - f0 + 1) / 4) * (out != null ? clamp((out - f) / 4) : 1);
  const e = ease.outBack(prog(f, f0, f0 + 10), 2.2);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.lineWidth = 6;
  ctx.strokeStyle = `rgba(${color},.95)`;
  ctx.shadowColor = `rgba(${color},.9)`;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(x, y, r * e * (1 + 0.08 * Math.sin(f * 0.25)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (f - f0 < 20) ring(ctx, x, y, f, f0, { r0: r, r1: r * 4, frames: 20, width: 8, color });
  if (label) tag(ctx, label, x + side * (r + 14), y, { size: 40, alpha: a * clamp((f - f0 - 2) / 5), side });
}

/** A gentle wiggle for the dotted path between two points (a hand-drawn route, the same every frame). */
function route(a, b, { n = 24, bend = 0.18, wob = 16, seed = 4 } = {}) {
  const pts = [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const nx = -dy;
  const ny = dx;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = Math.sin(t * Math.PI);
    const w = noise(t * 5, seed) * wob * s;
    const L = Math.hypot(dx, dy) || 1;
    pts.push([a[0] + dx * t + (nx * bend * s) + (nx / L) * w, a[1] + dy * t + (ny * bend * s) + (ny / L) * w]);
  }
  return pts;
}

// ───────────────────────────── 0: the cover and the dive into the forest ─────────────────────────────
const COVER = { s: 2.0, at: [540, 1000] };
const coverView = () => view(COVER.s, STILLS[0].c, COVER.at);
let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));

/** The cover's picture (frame 0) and its motion until the cut into the forest. t = frames since 0 (may be < 0 for the loop). */
async function coverScene(ctx, f, { dive = 0, text = 1, keyTo = 0, back = 0, fly = 0 } = {}) {
  stage(ctx, f, { glow: 0.6, contour: 0.45 });
  const v0 = coverView();
  const ty0 = v0.p(P0[0], P0[1]);
  // the dive: the map grows around the forest (TY) and the forest moves to the screen's centre
  const zoomK = Math.exp(dive * Math.log(9));
  const at = [lerp(COVER.at[0], COVER.at[0] + (540 - ty0[0]), ease.inOut(clamp(dive * 1.3))), lerp(COVER.at[1], COVER.at[1] + (900 - ty0[1]), ease.inOut(clamp(dive * 1.3)))];
  const tyAt = [ty0[0] + (at[0] - COVER.at[0]), ty0[1] + (at[1] - COVER.at[1])];
  const v = view(COVER.s * zoomK, [P0[0] - (tyAt[0] - at[0]) / (COVER.s * zoomK), P0[1] - (tyAt[1] - at[1]) / (COVER.s * zoomK)], at);
  await mapView(ctx, v);
  // the colour of the film over the map: emerald edges, a darker band for the headline
  veil(ctx, 0.62);
  const band = ctx.createLinearGradient(0, 700, 0, 1240);
  band.addColorStop(0, 'rgba(2,24,19,0)');
  band.addColorStop(0.3, `rgba(2,24,19,${0.55 * text})`);
  band.addColorStop(0.7, `rgba(2,24,19,${0.55 * text})`);
  band.addColorStop(1, 'rgba(2,24,19,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 700, W, 540);
  const ty = v.p(P0[0], P0[1]);
  const home = v.p(HOMEW[0], HOMEW[1]);
  const pathA = clamp(1 - dive * 3) * (1 - back);
  inkPath(ctx, route(ty, home, { bend: -0.22, wob: 22, seed: 7 }), 1, { alpha: pathA, nib: false });
  placeMark(ctx, ty[0], ty[1], f + 40, 0, 'TY', { side: -1, r: 26 + dive * 40 });
  if (pathA > 0) placeMark(ctx, home[0], home[1], f + 40, 0, 'DOM', { side: 1, out: null });
  mapFrame(ctx, { inset: 34, alpha: 1 - clamp(dive * 2) });
  compass(ctx, 205, 395, 110, { rot: -0.25 + dive * 2 + f * 0.002, alpha: 1 - clamp(dive * 2.5), glow: 0.4 });
  // the headline: „ZGUBIŁEŚ” / „BAZĘ?” – it breaks and flies apart in the dive
  if (text > 0) {
    ctx.save();
    ctx.globalAlpha = text * (1 - fly);
    const sc = 1 + fly * 1.6;
    ctx.translate(540, 900);
    ctx.scale(sc, sc);
    ctx.translate(-540, -900);
    ribbon(ctx, 540, 852, 900, 190, 100, 0, { rot: -0.035 });
    gtype(ctx, 'ZGUBIŁEŚ', 540 - fly * 300, 902, { size: 172, fill: WHITE, maxWidth: 790, rot: -0.035 - fly * 0.2, lineWidth: 26 });
    gtype(ctx, 'BAZĘ?', 540 + fly * 300, 1100, { size: 205, fill: GOLD, maxWidth: 760, rot: -0.035 + fly * 0.2, lineWidth: 30, glow: 'rgba(255,200,90,.55)' });
    ctx.restore();
  }
  // the key M: big at the bottom right on the cover, small at the bottom left while the player is lost
  const k = ease.inOut(clamp(keyTo));
  const kx = lerp(800, 250, k);
  const ky = lerp(1290, 1110, k) + 160 * Math.sin(Math.PI * k);
  keycap(ctx, 'M', kx, ky, f + 40, 0, { size: lerp(190, 120, k), rot: lerp(0.08, -0.05, k) });
  if (keyTo < 0.5) {
    ctx.save();
    ctx.globalAlpha = 1 - clamp(keyTo * 3);
    gtype(ctx, 'MAPA', 800, 1435, { size: 52, fill: GOLD, lineWidth: 10, rot: 0.04 });
    ctx.restore();
  }
}

async function shotHook(ctx, f, p) {
  const dive = f <= 0 ? 0 : ease.inCubic(prog(f, 0, S.lost));
  await coverScene(ctx, f, { dive, text: 1, keyTo: prog(f, 3, 17), fly: f <= 0 ? 0 : prog(f, 0, 10) ** 1.3 });
  if (f >= 4) speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.5 * dive, inner: 300, color: '255,226,160' });
  gold(ctx, f, { alpha: 0.8, seed: 9 });
  p.radial += 0.14 * dive * dive;
  p.zoom *= 1 + 0.12 * dive * dive;
  p.center = [0.5, 0.47];
  p.sat = 1.1;
  p.contrast = 1.05;
}

// ───────────────────────────── 1: lost in the forest, M, the map opens ─────────────────────────────
// lost: F1 (no HUD), the view looks round, M is tapped at clip frame LOSTM (the map's fade starts there)
const LOSTM = T.lostM ?? 85;
async function shotLost(ctx, f, p) {
  const l = f - S.lost;
  if (f < S.mkey) {
    cover(ctx, await frame('lost', LOSTM - (S.mkey - f)));
    veil(ctx, 0.7, { top: 0.55 });
    // a green haze: deep in the woods
    ctx.fillStyle = `rgba(6,40,30,${0.18 + 0.05 * Math.sin(f * 0.1)})`;
    ctx.fillRect(0, 0, W, H);
    gslam(ctx, 'GDZIE JA', 540, 470, f, S.lost, { size: 150, fill: WHITE, maxWidth: 800, lineWidth: 24 });
    gslam(ctx, 'JESTEM…?', 540, 640, f, S.lost + BEAT, { size: 150, fill: GOLD, maxWidth: 800, lineWidth: 24 });
    // the key M waits (it came down from the cover)
    keycap(ctx, 'M', 250, 1110, f, S.lost - 40, { size: 120, rot: -0.05 + 0.03 * Math.sin(l * 0.3) * prog(f, S.mkey - 26, S.mkey), scale: 1 + 0.12 * prog(f, S.mkey - 20, S.mkey) });
    p.shift[0] += noise(f * 0.6, 3) * 6;
    p.shift[1] += noise(f * 0.5, 4) * 6;
    return;
  }
  // M goes down: the real map of this very forest, close (six wheel notches in), the forest falls into it
  await mapScreen(ctx, dropView(f));
  const x = ease.inOut(prog(f, S.mkey + 2, S.mkey + 12));
  if (x < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - x;
    const z = 1 + 0.35 * ease.inCubic(prog(f, S.mkey, S.mkey + 12));
    ctx.translate(540, 900);
    ctx.scale(z, z);
    ctx.translate(-540, -900);
    cover(ctx, await frame('lost', LOSTM));
    ctx.restore();
  }
  veil(ctx, 0.4, { top: 0.5 });
  const ty = dropView(f).p(P0[0], P0[1]);
  placeMark(ctx, ty[0], ty[1], f, S.mkey + 10, 'TY', { side: 1, r: 30 });
  keycap(ctx, 'M', 250, 1110, f, S.lost - 40, { size: 132, down: [[S.mkey, S.mkey + 8]], out: S.mkey + 18 });
  pageSweep(ctx, f, S.mkey);
  const a = clamp((f - S.mkey - 8) / 6);
  if (a > 0) compass(ctx, 860, 1110, 92, { rot: (f - S.mkey) * 0.02, alpha: a * 0.9, glow: 0.3 });
  p.zoom *= 1 + 0.04 * hit(f, S.mkey, 10);
}
/** A sheet of parchment light sweeping across the frame as the map opens (a page turning). */
function pageSweep(ctx, f, f0) {
  const t = prog(f, f0, f0 + 12);
  if (t <= 0 || t >= 1) return;
  const x = lerp(-400, W + 400, ease.inOut(t));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(x - 260, 0, x + 260, 0);
  g.addColorStop(0, 'rgba(255,226,160,0)');
  g.addColorStop(0.5, `rgba(255,226,160,${0.45 * Math.sin(t * Math.PI)})`);
  g.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.setTransform(1, 0, -0.35, 1, 0, 0);
  ctx.fillStyle = g;
  ctx.fillRect(-400, 0, W + 1200, H);
  ctx.restore();
}

// ───────────────────────────── 2: THE DROP – the map zooms out over everything you have seen ─────────────────────────────
const DROP_END = S.drop + 30;
const DROP_S = [2 * 1.25 ** 6, 1.78];                    // from six notches in to just above the widest
const DROP_TY = [737, 523];                              // where the forest ends up (home then lands at about 463, 1227)
/** The map's view at frame f: close on the forest after M (a slow push), then at the drop out to nearly the widest. */
function dropView(f) {
  if (f < S.drop) return view(DROP_S[0] * (1 + 0.1 * ease.inOut(prog(f, S.mkey, S.drop))), P0, MC);
  const u = ease.outExpo(prog(f, S.drop, DROP_END));
  const s = Math.exp(lerp(Math.log(DROP_S[0] * 1.1), Math.log(DROP_S[1]), u));
  const drift = 0.03 * ease.inOut(prog(f, DROP_END, S.drag));
  return view(s * (1 + drift), P0, [lerp(MC[0], DROP_TY[0], u), lerp(MC[1], DROP_TY[1], u)]);
}
/** The real map screen (its title bar and footer from the still) with the map itself drawn for the view v. */
async function mapScreen(ctx, v) {
  ctx.drawImage(await still('map-open'), 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(MAPR[0], MAPR[1], MAPR[2], MAPR[3]);
  ctx.clip();
  ctx.fillStyle = '#15110d';
  ctx.fillRect(MAPR[0], MAPR[1], MAPR[2], MAPR[3]);
  await mapView(ctx, v);
  ctx.restore();
}
async function shotDrop(ctx, f, p) {
  const v = dropView(f);
  await mapScreen(ctx, v);
  veil(ctx, 0.55, { top: 0.72 });
  const ty = v.p(P0[0], P0[1]);
  const home = v.p(HOMEW[0], HOMEW[1]);
  const path = route(ty, home, { bend: -0.2, wob: 18, seed: 7 });
  inkPath(ctx, path, ease.inOut(prog(f, T.path0, T.path1)));
  placeMark(ctx, ty[0], ty[1], f, S.mkey + 10, 'TY', { side: 1, r: 30 });
  placeMark(ctx, home[0], home[1], f, T.path1, 'DOM', { side: 1, r: 30 });
  compass(ctx, 860, 1110, 96, { rot: -0.6 * (1 - ease.outExpo(prog(f, S.drop, S.drop + 40))) + f * 0.002, alpha: clamp((f - S.drop) / 6), glow: 0.35 + 0.5 * hit(f, S.drop, 10) });
  mapFrame(ctx, { inset: 34, grow: ease.outCubic(prog(f, S.drop, S.drop + 30)) });
  ribbon(ctx, 540, 372, 920, 176, f, S.drop, { rot: -0.03 });
  gslam(ctx, 'MAPA ŚWIATA', 540, 428, f, S.drop, { size: 132, fill: GOLD, maxWidth: 820, lineWidth: 22, glow: 'rgba(255,200,90,.5)' });
  if (f >= T.drop2) {
    gslam(ctx, 'POD', 318, 618, f, T.drop2, { size: 112, fill: WHITE, lineWidth: 20 });
    keycap(ctx, 'M', 565, 582, f, T.drop2, { size: 140, rot: 0.06, down: [[T.drop2, T.drop2 + 6]] });
  }
  gold(ctx, f, { alpha: 0.9, seed: 12 });
  p.sat = 1.08;
}

// ───────────────────────────── 3: the montage, one feature per bar ─────────────────────────────
// the pointer of a take: log time = clip frame / 60 - the log's lead (1 clip frame = 1/60 s of the take's own clock)
async function clipAt(ctx, take, i, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0 } = {}) {
  const im = await frame(take, i);
  cover(ctx, im, { scale, cx, cy, dx, dy });
  return im;
}
/** Where a point of a take's picture lands on the screen when the take is drawn with cover(scale, cx, cy, dx, dy). */
function clipMap({ scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0 } = {}) {
  const s = Math.max(W / 1080, H / 1920) * scale;
  const ox = (W - 1080 * s) * cx + dx;
  const oy = (H - 1920 * s) * cy + dy;
  return (x, y) => [ox + x * s, oy + y * s];
}

// drag: home is grabbed at the bottom left and pulled to the middle, then three notches in
const DRAG = T.dragMap ?? [[S.drag, 8], [S.drag + 5, 15], [S.drag + 64, 90], [S.ppm, 140]];
async function shotDrag(ctx, f, p) {
  const i = remap(f, DRAG);
  const o = { scale: 1.0 };
  await clipAt(ctx, 'drag', i, o);
  veil(ctx, 0.5, { top: 0.7 });
  const m = clipMap(o);
  pointer(ctx, await mouseLog('drag'), i / 60 - (await mouseLog('drag')).lead, m);
  gslam(ctx, 'WSZYSTKO, CO', 540, 360, f, S.drag, { size: 104, fill: WHITE, maxWidth: 800, lineWidth: 18 });
  gslam(ctx, 'WIDZIAŁEŚ', 540, 500, f, S.drag + S16 * 2, { size: 132, fill: WHITE, maxWidth: 800, lineWidth: 22 });
  gslam(ctx, 'ZOSTAJE NA MAPIE', 540, 650, f, S.drag + BEAT, { size: 96, fill: GOLD, maxWidth: 800, lineWidth: 18, glow: 'rgba(255,200,90,.4)' });
  plate(ctx, 'osobno dla każdego serwera', SAFE.low, 1120, f, S.drag + 2 * BEAT, { size: 40, maxWidth: 680 });
}

// PPM: the pointer goes to the village, a right click – a new point on the map. Its own label („Punkt z mapy %d” in
// Hammer Client 2.7.0 – Lang.t fills only %s) and the map's note at the top are under the film's paper tag / off screen.
const PPM = T.ppmMap ?? [[S.ppm, 8], [S.ppm + 26, 57], [S.list, 135]];
const PPM_CLICK = S.ppm + BEAT;
const PPM_AT = T.ppmAt ?? [438, 1056];                   // the click in the take
/** The ppm framing: the click point at (540, 1010), 1.3× – and after the click a slow push in on it. */
function ppmO(f) {
  const k = 1.3 + 0.22 * ease.inOut(prog(f, PPM_CLICK + 6, S.list));
  return { scale: k, cx: (540 - PPM_AT[0] * k) / (1080 - 1080 * k), cy: (1010 - PPM_AT[1] * k) / (1920 - 1920 * k) };
}
async function shotPpm(ctx, f, p) {
  const i = remap(f, PPM);
  const PPM_O = ppmO(f);
  await clipAt(ctx, 'ppm', i, PPM_O);
  veil(ctx, 0.5, { top: 0.7 });
  const m = clipMap(PPM_O);
  const lg = await mouseLog('ppm');
  const [px, py] = m(...PPM_AT);
  if (f >= PPM_CLICK) {
    ring(ctx, px, py, f, PPM_CLICK, { r0: 20, r1: 150, frames: 18, width: 8 });
    sparks(ctx, f, PPM_CLICK, px, py, { n: 40, power: 0.6, life: 24, color: '255,214,130' });
    // the paper tag sits over the point's own label (11.5 px above the point in the take)
    const e = ease.outBack(prog(f, PPM_CLICK + 1, PPM_CLICK + 9), 2);
    ctx.save();
    ctx.translate(px, py - 11.5 * PPM_O.scale);
    ctx.scale(e, e);
    tag(ctx, 'WIOSKA', 0, 0, { size: 44, side: 0, rot: -0.04 });
    ctx.restore();
  }
  pointer(ctx, lg, i / 60 - lg.lead, m);
  gslam(ctx, 'PPM', 340, 430, f, S.ppm, { size: 150, fill: GOLD, lineWidth: 24 });
  mouseIcon(ctx, 610, 380, f, S.ppm + 4, { size: 130, press: [[PPM_CLICK, PPM_CLICK + 10]] });
  gslam(ctx, '= WAYPOINT', 540, 590, f, S.ppm + S16 * 2, { size: 118, fill: WHITE, maxWidth: 800, lineWidth: 20 });
}

// B: the waypoint list – „Diamenty”, a colour, „Dodaj tutaj”, then „Wyślij na czat”
// (the list is a 540 × 420 panel at (270, 750) in the take; drawn 1.9× with its centre at (540, 760))
const LIST = T.listMap ?? [[S.list, 8], [S.list + 6, 20], [S.list + 30, 95], [S.list + 52, 140], [S.list + 78, 205], [S.chat, 250]];
const LIST_K = 1.9;
const LIST_O = { scale: LIST_K, cx: (540 - 540 * LIST_K) / (1080 - 1080 * LIST_K), cy: (760 - 960 * LIST_K) / (1920 - 1920 * LIST_K) };
async function shotList(ctx, f, p) {
  const i = remap(f, LIST);
  await clipAt(ctx, 'list', i, LIST_O);
  veil(ctx, 0.3, { top: 0.4 });
  const m = clipMap(LIST_O);
  const lg = await mouseLog('list');
  pointer(ctx, lg, i / 60 - lg.lead, m, { k: 3.4 });
  keycap(ctx, 'B', 300, 280, f, S.list, { size: 130, down: [[S.list + 3, S.list + 10]], rot: -0.05 });
  gslam(ctx, '= LISTA', 665, 290, f, S.list + 4, { size: 120, fill: GOLD, lineWidth: 20 });
  gslam(ctx, 'WYŚLIJ NA CZAT', SAFE.low, 960, f, T.list + 3 * BEAT, { size: 88, fill: WHITE, maxWidth: 680, lineWidth: 16 });
}

// chat: a friend's coordinates; the pointer on them shows the tip, a click adds the waypoint
// (clip frames: the pointer arrives at 47, the tip shows, the click at 81 – then Hammer's own line under it)
const CHAT = T.chatMap ?? [[S.chat, 10], [S.chat + 26, 50], [S.chat + 52, 81], [S.mini, 150]];
const CHAT_SRC = T.chatSrcs ?? [[0, [0, 1810, 420, 42]], [42, [0, 1810, 420, 42]], [52, [262, 1798, 380, 62]], [86, [262, 1798, 380, 62]], [96, [0, 1799, 505, 46]]];
/** The part of the chat shown in the lens at clip frame i: the line, then the line's end with the tip, then both lines. */
function chatSrc(i) {
  let k = 0;
  while (k < CHAT_SRC.length - 1 && CHAT_SRC[k + 1][0] <= i) k++;
  if (k === CHAT_SRC.length - 1) return CHAT_SRC[k][1];
  const [i0, a] = CHAT_SRC[k];
  const [i1, b] = CHAT_SRC[k + 1];
  const u = ease.inOut(clamp((i - i0) / (i1 - i0)));
  return a.map((v, j) => lerp(v, b[j], u));
}
async function shotChat(ctx, f, p) {
  const i = remap(f, CHAT);
  const im = await frame('chat', i);
  // behind: the real map, soft and dark, drifting; the chat (bottom left in the game) big in a lens in the middle
  stage(ctx, f, { glow: 0.5, contour: 0.3, dust: 0.6 });
  const bg = soft(await still('map-in3'), { scale: 1.15 + 0.0008 * (f - S.chat) });
  ctx.globalAlpha = 0.55;
  ctx.drawImage(bg, -40, -40, W + 80, H + 80);
  ctx.globalAlpha = 1;
  veil(ctx, 0.55);
  const src = chatSrc(i);
  // inside the safe area and above the app's column of buttons (y < 780 may reach x 950)
  const dw = 840;
  const dh = (dw * src[3]) / src[2];
  const dx = 120;
  const cyL = 728;
  const dy = cyL - dh / 2;
  const a = ease.outBack(prog(f, S.chat, S.chat + 10), 1.6);
  ctx.save();
  ctx.translate(dx + dw / 2, cyL);
  ctx.scale(a, a);
  ctx.rotate(-0.02);
  ctx.translate(-(dx + dw / 2), -cyL);
  lens(ctx, im, src, [dx, dy, dw, dh], { radius: 18 });
  const k = dw / src[2];
  const lg = await mouseLog('chat');
  pointer(ctx, lg, i / 60 - lg.lead, (x, y) => [dx + (x - src[0]) * k, dy + (y - src[1]) * k], { k: 3.2 });
  ctx.restore();
  gslam(ctx, 'KOORDY', 540, 400, f, S.chat, { size: 140, fill: WHITE, lineWidth: 22 });
  gslam(ctx, 'OD ZIOMKA?', 540, 560, f, S.chat + S16 * 2, { size: 120, fill: GOLD, lineWidth: 20, maxWidth: 800 });
  gslam(ctx, 'KLIK = WAYPOINT', SAFE.low, 960, f, T.chat + 2 * BEAT, { size: 84, fill: GOLD, maxWidth: 680, lineWidth: 16 });
}

// minimap: flying home over the river to the cherry island; the minimap (top right in the game) lifts out of its corner
// into the middle for two beats, goes back, and the „Dom” marker in the world gets a ring
const MINI = T.miniMap ?? [[S.mini, 20], [S.chunks, 124]];
const MINI_SRC = T.miniSrc ?? [634, 4, 442, 442];
const MINI_BACK = S.mini + 2 * BEAT;
/** Where the „Dom” marker is in the mini take at clip frame i (tracked from the take). */
function miniDom(i) {
  const d = T.miniDom ?? [[0, 600, 880]];
  let k = 0;
  while (k < d.length - 1 && d[k + 1][0] <= i) k++;
  if (k === d.length - 1) return [d[k][1], d[k][2]];
  const u = clamp((i - d[k][0]) / (d[k + 1][0] - d[k][0]));
  return [lerp(d[k][1], d[k + 1][1], u), lerp(d[k][2], d[k + 1][2], u)];
}
async function shotMini(ctx, f, p) {
  const i = remap(f, MINI);
  const im = await clipAt(ctx, 'mini', i, { scale: 1.0 });
  veil(ctx, 0.45, { top: 0.55 });
  const src = MINI_SRC;
  const a = ease.inOut(prog(f, S.mini + 4, S.mini + 16)) * (1 - ease.inOut(prog(f, MINI_BACK - 6, MINI_BACK + 6)));
  // the corner it left stays dark while it is away
  if (a > 0.01) {
    ctx.save();
    ctx.globalAlpha = 0.75 * a;
    ctx.fillStyle = '#04221c';
    E.roundRect(ctx, src[0] - 6, src[1] - 6, src[2] + 12, src[3] + 12, 16);
    ctx.fill();
    ctx.restore();
  }
  const size = lerp(src[2], 540, a);
  const cx = lerp(src[0] + src[2] / 2, 540, a);
  const cy = lerp(src[1] + src[3] / 2, 900, a);
  lens(ctx, im, src, [cx - size / 2, cy - size / 2, size, size], { radius: 20 });
  if (a > 0.01) compass(ctx, cx + size / 2 - 10, cy - size / 2 + 10, 58, { alpha: a, rot: f * 0.01 });
  // back in its corner: the marker in the world
  if (f >= MINI_BACK) {
    const [mx, my] = miniDom(i);
    placeMark(ctx, mx, my - 4, f, MINI_BACK, '', { r: 34 });
    plate(ctx, 'waypointy też w świecie', SAFE.low, 1060, f, MINI_BACK, { size: 42 });
  }
  gslam(ctx, 'MINIMAPA', 540, 380, f, S.mini, { size: 150, fill: GOLD, maxWidth: 800, lineWidth: 24, out: MINI_BACK });
  gslam(ctx, 'ZE STRZAŁKĄ', 540, 520, f, S.mini + BEAT, { size: 96, fill: WHITE, maxWidth: 800, lineWidth: 18, out: MINI_BACK });
}

// chunk borders: at home, the key (set in the controls) turns them on
const CHUNKS = T.chunksMap ?? [[S.chunks, 10], [S.chunks + 26, 36], [S.death, 150]];
async function shotChunks(ctx, f, p) {
  const i = remap(f, CHUNKS);
  await clipAt(ctx, 'chunks', i, { scale: 1.04 });
  veil(ctx, 0.45, { top: 0.65 });
  gslam(ctx, 'GRANICE', 540, 400, f, S.chunks, { size: 150, fill: WHITE, maxWidth: 800, lineWidth: 24 });
  gslam(ctx, 'CHUNKÓW', 540, 560, f, S.chunks + S16 * 2, { size: 150, fill: GOLD, maxWidth: 800, lineWidth: 24 });
  plate(ctx, 'ładniejsze niż F3+G', SAFE.low, 1040, f, S.chunks + 2 * BEAT, { size: 44, accent: 'F3+G' });
  plate(ctx, 'siatka co 2 bloki · Twoje kolory', SAFE.low, 1150, f, S.chunks + 3 * BEAT, { size: 38 });
}

// death: the death screen, „Odrodź się”, and the „Śmierć” point shows the way back
const DEATH = T.deathMap ?? [[S.death, 4], [S.death + 26, 40], [S.recap, 170]];
async function shotDeath(ctx, f, p) {
  const i = remap(f, DEATH);
  const o = { scale: 1.0 };
  await clipAt(ctx, 'death', i, o);
  veil(ctx, 0.5, { top: 0.6 });
  // the respawn: the loading screen is cut out, a short white flash covers the jump
  const rf = T.deathMap.find((k, n, a) => n > 0 && k[1] - a[n - 1][1] > 3 && k[0] - a[n - 1][0] <= 1);
  const resp = rf ? rf[0] : Infinity;
  const log = await mouseLog('death');
  // the pointer only on the death screen (in the game itself the mouse turns the view); its click ring rides the flash
  if (f < resp) pointer(ctx, log, i / 60 - log.lead, clipMap(o));
  else if (f < resp + 10) {
    const ck = log.find((e) => e.click) ?? { t: 0 };
    pointer(ctx, log, ck.t + (f - resp + 1) * 0.028, clipMap(o));
  }
  if (rf && f >= rf[0] && f < rf[0] + 8) {
    ctx.fillStyle = `rgba(255,248,235,${0.55 * (1 - (f - rf[0]) / 8)})`;
    ctx.fillRect(0, 0, W, H);
  }
  // the „Śmierć” point in the world once the view has turned to it
  const dm = T.deathMark ?? [908, 539, 930];
  if (f >= dm[0]) placeMark(ctx, dm[1], dm[2], f, dm[0], '', { r: 40, color: '255,150,120' });
  gslam(ctx, 'ZGINĄŁEŚ?', 540, 430, f, S.death, { size: 150, fill: RED, maxWidth: 800, lineWidth: 24, out: S.death + 2 * BEAT });
  gslam(ctx, 'PUNKT „ŚMIERĆ”', 540, 400, f, S.death + 2 * BEAT, { size: 112, fill: WHITE, maxWidth: 800, lineWidth: 20 });
  gslam(ctx, 'WSKAŻE DROGĘ', 540, 545, f, S.death + 2 * BEAT + S16 * 2, { size: 112, fill: GOLD, maxWidth: 800, lineWidth: 20 });
}

// ───────────────────────────── 4: the recap – four atlas cards, a word per beat ─────────────────────────────
const RECAP = T.recap;
/** A card of the atlas: a real picture in a parchment mount, pinned to the board, with its word under it. */
function card(ctx, picture, src, x, y, w, h, word, f, f0, { rot = 0, fill = GOLD } = {}) {
  if (f < f0) return;
  const e = ease.outBack(prog(f, f0, f0 + 9), 1.9);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot + 0.12 * (1 - e));
  ctx.scale(lerp(1.8, 1, e), lerp(1.8, 1, e));
  ctx.globalAlpha = clamp((f - f0 + 1) / 3);
  const m = 16;
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#e8d3a0';
  ctx.fillRect(-w / 2 - m, -h / 2 - m, w + 2 * m, h + 2 * m + 70);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(paper(), 0, 0, 540, 600, -w / 2 - m, -h / 2 - m, w + 2 * m, h + 2 * m + 70);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, src[0], src[1], src[2], src[3], -w / 2, -h / 2, w, h);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(90,60,20,.85)';
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.font = `900 ${Math.min(52, (w * 0.9) / (word.length * 0.62))}px Montserrat`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.fillText(word, 0, h / 2 + 38);
  // the pin
  ctx.beginPath();
  ctx.arc(0, -h / 2 - m + 4, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#d9483a';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = STROKE;
  ctx.stroke();
  ctx.restore();
  ring(ctx, x, y, f, f0, { r0: 60, r1: 320, frames: 16, width: 8 });
}
async function shotRecap(ctx, f, p) {
  stage(ctx, f, { glow: 0.8, contour: 0.55, at: [540, 760] });
  const push = ease.inExpo(prog(f, RECAP[3] + 10, S.title));
  ctx.save();
  ctx.translate(540, 760);
  ctx.scale(1 + 0.25 * push, 1 + 0.25 * push);
  ctx.translate(-540, -760);
  const map = await still('cover-0');
  const mini = await frame('mini', T.miniCard ?? 90);
  const pts = await still('drag-end');
  const ch = await frame('chunks', T.chunksCard ?? 120);
  const ms = MINI_SRC;
  card(ctx, map, T.mapCard ?? [160, 520, 760, 680], 320, 560, 330, 295, 'MAPA', f, RECAP[0], { rot: -0.05 });
  card(ctx, mini, [ms[0], ms[1] + ms[3] * 0.06, ms[2], ms[3] * 0.88], 730, 560, 330, 295, 'MINIMAPA', f, RECAP[1], { rot: 0.04 });
  card(ctx, pts, T.pointCard ?? [240, 640, 600, 535], 300, 980, 300, 268, 'WAYPOINTY', f, RECAP[2], { rot: 0.035 });
  card(ctx, ch, T.chunkCard ?? [240, 700, 600, 535], 650, 980, 300, 268, 'CHUNKI', f, RECAP[3], { rot: -0.045 });
  ctx.restore();
  gold(ctx, f, { alpha: 1, seed: 21 });
  // the build into the title: a light that grows from the middle
  if (push > 0) {
    const g = ctx.createRadialGradient(540, 760, 0, 540, 760, 900);
    g.addColorStop(0, `rgba(255,230,170,${0.5 * push})`);
    g.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// ───────────────────────────── 5: the title ─────────────────────────────
function rays(ctx, f, x, y, { power = 1, n = 18, len = 1400, seed = 1 } = {}) {
  if (power <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + f * 0.003 + hash(i + seed) * 0.3;
    const w = 0.035 + 0.05 * hash(i * 3.1 + seed);
    const al = power * (0.07 + 0.09 * hash(i * 7.7 + seed)) * (0.7 + 0.3 * Math.sin(f * 0.05 + i));
    const g = ctx.createRadialGradient(x, y, 0, x, y, len);
    g.addColorStop(0, `rgba(255,226,160,${al})`);
    g.addColorStop(1, 'rgba(255,226,160,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, a - w, a + w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
async function shotTitle(ctx, f, p) {
  const t = f - S.title;
  stage(ctx, f, { glow: 1.2, contour: 0.5, at: [540, 640] });
  // the map as a sheet behind
  const map = await still('cover-0');
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.translate(540, 900);
  ctx.rotate(-0.06);
  const k = 1.05 + 0.04 * ease.outCubic(clamp(t / 100));
  ctx.drawImage(map, MAPR[0], MAPR[1], MAPR[2], MAPR[3], -MAPR[2] * k / 2, -MAPR[3] * k / 2, MAPR[2] * k, MAPR[3] * k);
  ctx.restore();
  veil(ctx, 0.6);
  rays(ctx, f, 540, 640, { power: 1.2 * (0.6 + 0.4 * hit(f, S.title, 20)) });
  const ce = ease.outExpo(prog(f, S.title, S.title + 24));
  compass(ctx, 540, 640, 330 * lerp(1.6, 1, ce), { rot: lerp(-1.5, 0, ce) + t * 0.002, alpha: 0.55 * ce, glow: 0.6 });
  ribbon(ctx, 540, 560, 960, 190, f, S.title, { rot: -0.03 });
  gslam(ctx, 'HAMMER CLIENT', 540, 618, f, S.title, { size: 136, fill: WHITE, maxWidth: 860, lineWidth: 22, glow: 'rgba(255,220,140,.5)' });
  gslam(ctx, 'W HAMMER LAUNCHERZE', 540, 790, f, T.title2, { size: 82, fill: GOLD, maxWidth: 820, lineWidth: 16 });
  // the hammer as a small mark: a seal stamped on the map
  const sf = T.title2 + BEAT;
  if (f >= sf) {
    const e = ease.outBack(prog(f, sf, sf + 9), 2.4);
    ctx.save();
    ctx.translate(540, 1010);
    ctx.scale(e, e);
    ctx.beginPath();
    ctx.arc(0, 0, 84, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(-20, -20, 10, 0, 0, 90);
    g.addColorStop(0, '#16705d');
    g.addColorStop(1, '#063329');
    ctx.fillStyle = g;
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 20;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#f2cf7e';
    ctx.stroke();
    ctx.drawImage(await logo(), -58, -58, 116, 116);
    ctx.restore();
    ring(ctx, 540, 1010, f, sf, { r0: 80, r1: 260, frames: 18, width: 8 });
  }
  gold(ctx, f, { alpha: 1.2, seed: 31, n: 60 });
}

// ───────────────────────────── 6: the end card ─────────────────────────────
const ENDL = T.endlines;
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  stage(ctx, f, { glow: 1, contour: 0.55, at: [540, 700] });
  rays(ctx, f, 540, 700, { power: 0.7 });
  compass(ctx, 540, 700, 360, { rot: t * 0.0015, alpha: 0.18, glow: 0 });
  mapFrame(ctx, { inset: 34, grow: ease.outCubic(prog(f, S.end, S.end + 30)) });
  // the mark and the name
  const e0 = ease.outBack(prog(f, S.end, S.end + 10), 2);
  ctx.save();
  ctx.translate(540, 390);
  ctx.scale(e0, e0);
  ctx.font = '900 64px Montserrat';
  const w1 = ctx.measureText('HAMMER').width;
  const w2 = ctx.measureText('CLIENT').width;
  const total = 96 + 18 + w1 + 18 + w2;
  const x0 = -total / 2;
  ctx.drawImage(await logo(), x0, -70, 96, 96);
  type(ctx, 'HAMMER', x0 + 114, 4, { size: 64, fill: '#ffffff', align: 'left', lineWidth: 12, stroke: STROKE });
  type(ctx, 'CLIENT', x0 + 114 + w1 + 18, 4, { size: 64, fill: GOLD, align: 'left', lineWidth: 12, stroke: STROKE });
  ctx.restore();
  // the address on parchment
  const e1 = ease.outBack(prog(f, S.end + 6, S.end + 18), 1.6);
  if (e1 > 0) {
    ctx.save();
    ctx.translate(540, 640);
    ctx.rotate(-0.025);
    ctx.scale(e1, e1);
    const w = 820;
    const h = 190;
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#e8d3a0';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = 'transparent';
    ctx.drawImage(paper(), 0, 300, 540, 140, -w / 2, -h / 2, w, h);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(110,75,25,.9)';
    ctx.strokeRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24);
    ctx.font = '900 100px Montserrat';
    const fit = Math.min(100, (100 * (w - 90)) / ctx.measureText('hammerclient.com').width);
    ctx.font = `900 ${fit}px Montserrat`;
    ctx.textBaseline = 'middle';
    const a = ctx.measureText('hammerclient').width;
    const b = ctx.measureText('.com').width;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.fillText('hammerclient', -(a + b) / 2, 6);
    ctx.fillStyle = '#0d6b57';
    ctx.fillText('.com', -(a + b) / 2 + a, 6);
    ctx.restore();
  }
  plate(ctx, 'Mapa · minimapa · waypointy · chunki', SAFE.low, 900, f, ENDL[0], { size: 46, maxWidth: 680 });
  plate(ctx, 'Hammer Client w Hammer Launcherze', SAFE.low, 1010, f, ENDL[1], { size: 46, maxWidth: 680, accent: 'Hammer Launcherze' });
  if (f >= ENDL[2]) {
    keycap(ctx, 'M', 215, 1130, f, ENDL[2], { size: 96, rot: -0.05, down: [[ENDL[2] + 26, ENDL[2] + 32], [ENDL[2] + 78, ENDL[2] + 84]] });
    gslam(ctx, 'i wracasz do bazy', 565, 1150, f, ENDL[2] + 3, { size: 56, fill: WHITE, lineWidth: 11, maxWidth: 480 });
  }
  gold(ctx, f, { alpha: 1, seed: 41, n: 50 });
}

// ───────────────────────────── 7: the loop back into the cover ─────────────────────────────
async function shotLoop(ctx, f, p) {
  const fv = f - TOTAL; // frame 0 continues from here
  const u = prog(f, S.loop, TOTAL);
  await coverScene(ctx, fv, { dive: 0, text: 1, keyTo: 0 });
  // the end card leaves as a page turning over the cover
  if (u < 0.6) {
    ctx.save();
    const x = lerp(0, -W * 1.2, ease.inCubic(u / 0.6));
    ctx.beginPath();
    ctx.rect(x, 0, W, H);
    ctx.clip();
    ctx.translate(x, 0);
    stage(ctx, f, { glow: 1, contour: 0.55, at: [540, 700] });
    ctx.restore();
    pageSweep(ctx, f, S.loop);
  }
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: S.mkey, k: 0.6 }, { f: S.drop, k: 1 }, { f: T.drop2, k: 0.4 }, ...RECAP.map((x) => ({ f: x, k: 0.4 })), { f: S.title, k: 1.2 }];
const MONT = [S.drag, S.ppm, S.list, S.chat, S.mini, S.chunks, S.death];
const CUTS = [
  { f: S.lost, kind: 'zoom', k: 1 },
  ...MONT.map((x, i) => ({ f: x, kind: i % 2 ? 'whipv' : 'whip', dir: i % 4 < 2 ? 1 : -1 })),
  ...T.words.map((x) => ({ f: x, kind: 'tick' })),
  { f: S.recap, kind: 'whipv', dir: 1 },
  { f: S.end, kind: 'whip', dir: -1 },
  ...ENDL.map((x) => ({ f: x, kind: 'tick' })),
];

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
    if (d >= 0 && d <= 2) p.flashColor = '#ffe9b8';
    p.flash += (d === 0 ? 0.4 : d === 1 ? 0.22 : d === 2 ? 0.08 : 0) * Math.min(1, h.k);
  }
  // the build-up rumbles into the title
  if (f >= RECAP[3] && f < S.title) {
    const r = prog(f, RECAP[3], S.title) ** 2;
    p.shift[0] += noise(f * 2.7, 77) * 16 * r;
    p.shift[1] += noise(f * 3.1, 78) * 16 * r;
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

const ORDER = [
  [S.hook, shotHook], [S.lost, shotLost], [S.drop, shotDrop], [S.drag, shotDrag], [S.ppm, shotPpm], [S.list, shotList],
  [S.chat, shotChat], [S.mini, shotMini], [S.chunks, shotChunks], [S.death, shotDeath], [S.recap, shotRecap],
  [S.title, shotTitle], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

/** The two big hits' light: a gold burst from the middle (with the warm flash of finishing(): bright, no white frame). */
function hitGlow(ctx, f) {
  for (const [f0, at] of [[S.drop, [540, 520]], [S.title, [540, 640]]]) {
    const d = f - f0;
    if (d < 0 || d > 2) continue;
    const a = [0.85, 0.45, 0.18][d];
    const g = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 1500);
    g.addColorStop(0, `rgba(255,246,214,${a})`);
    g.addColorStop(0.2, `rgba(255,214,130,${0.8 * a})`);
    g.addColorStop(0.55, `rgba(60,200,160,${0.35 * a})`);
    g.addColorStop(1, `rgba(10,60,50,${0.3 * a})`);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.48], vig: 0.32, grain: 0.014, bloom: 0.3 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#04221c';
  ctx.fillRect(0, 0, W, H);
  E.hideAll3d();
  await shot(ctx, f, p);
  hitGlow(ctx, f);
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover is frame 0 of the film. */
window.renderCover = async () => {
  await window.renderFrame(0);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
