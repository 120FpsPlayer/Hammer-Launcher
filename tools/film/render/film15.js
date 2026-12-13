// „GITARA W MINECRAFCIE?!” – the timeline of TikTok #15 (Hammer Client's emotes with props and effects).
// 1080×1920, 60 fps, 16 bars of 84 frames (BEAT = 21 frames, 171.43 BPM, pop-punk – audio15.py has the same grid) =
// 1344 frames = 22.4 s. Bar 0: the hook (frame 0 = the cover: „Gitara” mid-strum under the headline; the hit on beat 1);
// bars 1–4: Gitara, Boks, Radość, Taniec; bars 5–6: Płacz, Robot, Kurczak, Hmm… (half a bar each); bar 7: a run on the
// 8ths through eight more; bars 8–9: the real emote wheel – H, the next page, „Gitara” picked; bars 10–11: the three
// free ones and „3 za darmo · 21 z Hammer+”; bar 12: the build („inni gracze Hammer Client też je widzą”); bars 13–15:
// the end card; the last half second winds back into frame 0.
// Every game picture is a recording of Minecraft + Hammer Client (takes15.py / wheel15.py on the slowed clock,
// convert15.py). Drawn here: comic type, bursts, halftone dots, stickers, key caps, the pointer, the end card.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit, type } = E;

const BEAT = 21;
const BAR = 4 * BEAT;
const E8 = BEAT / 2;
export const TOTAL = 16 * BAR; // 1344
const HOOK_HIT = 21;
const S = { hook: 0, guitar: 84, boxing: 168, cheer: 252, dance: 336, cry: 420, robot: 462, chicken: 504, think: 546, run: 588, wheel: 672, free: 840, plus: 924, build: 1008, end: 1092, loop: TOTAL - 30 };
const WHEEL = { key: 672, page: 714, hover: 756, pick: 798 };
const END_LINES = [1113, 1134, 1155, 1176];
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 text stays inside x 130–810

// ───────────────────────────── colours: sunny yellow, hot red, black ink ─────────────────────────────
const INK = '#150a08';
const YEL = '#ffd61f';
const YEL_HI = '#fff3a0';
const ORANGE = '#ff9a1a';
const RED = '#ff2d2d';
const RED_DARK = '#c4121c';
const CREAM = '#fff7df';
const CYAN = '#38d4ff';
const GREEN = '#5fe36a';
const F_YEL = [YEL_HI, YEL, ORANGE];
const F_WHITE = ['#ffffff', '#ffffff', '#ffe9c2'];
const F_RED = ['#ff8a6a', RED, RED_DARK];
const F_CYAN = ['#e2fbff', CYAN, '#1b9de0'];
const F_GREEN = ['#eaffd8', GREEN, '#22a83a'];

// ───────────────────────────── footage ─────────────────────────────
// takes/clips/<take>/0001.jpg …: 60 fps, 1080×1920 (convert15.py). `from`: the clip frame at the start of its shot.
const pad4 = (n) => String(n).padStart(4, '0');
const count = (clip) => (window.CLIP_COUNTS ?? {})[clip] ?? 1;
// a take that is not there yet is stood in for by another one and the frame says so in red (never in a finished film)
const MISSING = new Set();
const frame = (clip, i) => {
  if (!((window.CLIP_COUNTS ?? {})[clip] > 0)) {
    MISSING.add(clip);
    clip = 'boxing';
  }
  return E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, count(clip) - 1) + 1)}.jpg`);
};
const CLIPS = await (await fetch('/render/timeline15.json')).json();
const C = (name) => CLIPS[name] ?? { from: 0 };
const LOOK = 'brightness(1.05) contrast(1.1) saturate(1.3)'; // a little warmer and punchier – nothing is painted in

/**
 * The game picture filling the frame. The clips keep the whole 1080×2400 window of the take (the player's eyes in its
 * middle, row 1200); the 1080×1920 picture is cut from the row `y0` of timeline15.json and zoomed around (540, zy).
 */
async function foot(ctx, clip, i, { scale = 1, alpha = 1, look = null } = {}) {
  const c = C(clip);
  const im = await frame(clip, i);
  const y0 = c.y0 ?? 420;
  const z = scale * (c.scale ?? 1);
  const zy = c.zy ?? 900;
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = look ?? c.look ?? LOOK;
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2 + (c.dx ?? 0), zy);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -zy);
  ctx.drawImage(im, 0, y0, 1080, 1920, 0, 0, W, H);
  ctx.restore();
  // a warm wash, strongest at the top (soft-light: the picture keeps its own colours)
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.22;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#ffe45a');
  g.addColorStop(0.6, '#ff8a3a');
  g.addColorStop(1, '#c21a2a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  return im;
}

// ───────────────────────────── comic helpers ─────────────────────────────
const EMOJI = '"Noto Color Emoji"';
const HEAD = (w, s) => `${w} ${s}px Montserrat, ${EMOJI}, "DejaVu Sans", sans-serif`;

/** Halftone dots inside the circle (x, y, r): big in the middle, gone at the edge (or the other way with `inv`). */
function halftone(ctx, x, y, r, { color = INK, step = 28, max = 0.78, alpha = 1, rot = 0.42, pow = 1, inv = false, drift = 0 } = {}) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const n = Math.ceil(r / step) + 1;
  ctx.beginPath();
  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const gx = (i + (j & 1) * 0.5) * step + drift;
      const gy = j * step * 0.866;
      const d = Math.hypot(gx, gy) / r;
      if (d >= 1) continue;
      const px = x + gx * c - gy * s;
      const py = y + gx * s + gy * c;
      if (px < -step || px > W + step || py < -step || py > H + step) continue;
      const k = inv ? d ** pow : 1 - d ** pow;
      const rad = step * 0.5 * max * k;
      if (rad < 0.7) continue;
      ctx.moveTo(px + rad, py);
      ctx.arc(px, py, rad, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
}

function burstPath(ctx, rx, ry, { n = 14, inner = 0.74, rot = 0, seed = 1 } = {}) {
  ctx.beginPath();
  for (let i = 0; i < 2 * n; i++) {
    const a = rot + (i / (2 * n)) * Math.PI * 2;
    const j = 1 + (hash(i * 3.7 + seed) - 0.5) * 0.2;
    const k = (i % 2 ? inner : 1) * j;
    const px = Math.cos(a) * rx * k;
    const py = Math.sin(a) * ry * k;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

/** A comic burst: a spiky shape with a thick ink line, a hard shadow and (optionally) halftone dots in one corner. */
function burst(ctx, x, y, rx, ry, { n = 14, inner = 0.74, rot = 0, seed = 1, fill = YEL, ink = INK, line = 12, shadow = 16, alpha = 1, scale = 1, dots = RED, tilt = 0 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 6;
  if (shadow) {
    ctx.save();
    ctx.translate(shadow, shadow * 1.2);
    burstPath(ctx, rx, ry, { n, inner, rot, seed });
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.restore();
  }
  burstPath(ctx, rx, ry, { n, inner, rot, seed });
  ctx.fillStyle = fill;
  ctx.fill();
  if (dots) {
    ctx.save();
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    halftone(ctx, x + rx * 0.55 * scale, y + ry * 0.75 * scale, Math.max(rx, ry) * 0.95 * scale, { color: dots, step: 22, max: 0.8, alpha: alpha * 0.85, pow: 1.3 });
    ctx.restore();
  }
  burstPath(ctx, rx, ry, { n, inner, rot, seed });
  ctx.lineWidth = line;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.restore();
}

/**
 * Comic lettering: Montserrat 900 leaning forward, each letter a little off the line, a thick ink outline and a hard
 * block shadow in `shade`. Shrinks to maxWidth. Returns the drawn width.
 */
function comic(ctx, str, x, y, { size = 150, fill = F_YEL, ink = INK, shade = RED_DARK, maxWidth = 760, rot = -0.04, skew = -0.16, scale = 1, alpha = 1, jitter = 1, seed = 1, align = 'center', depth = 0.075, track = 0.01 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return 0;
  ctx.save();
  const chars = [...str];
  ctx.font = `900 ${size}px Montserrat`;
  // the advance of every letter with the font's own kerning (the pair's width less the next letter's)
  const widths = chars.map((ch, i) => (i + 1 < chars.length ? ctx.measureText(ch + chars[i + 1]).width - ctx.measureText(chars[i + 1]).width : ctx.measureText(ch).width) + track * size);
  let total = widths.reduce((s, w) => s + w, 0);
  const k = Math.min(1, maxWidth / total);
  const sz = size * k;
  total *= k;
  ctx.font = `900 ${sz}px Montserrat`;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.transform(1, 0, Math.tan(skew), 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  let cx = align === 'center' ? -total / 2 : align === 'right' ? -total : 0;
  const at = chars.map((ch, i) => {
    const w = widths[i] * k;
    const o = { ch, x: cx + w / 2, y: (hash(i * 5.3 + seed) - 0.5) * sz * 0.07 * jitter, r: (hash(i * 9.1 + seed * 2) - 0.5) * 0.09 * jitter, s: 1 + (hash(i * 2.9 + seed * 3) - 0.5) * 0.08 * jitter };
    cx += w;
    return o;
  });
  const each = (fn) => at.forEach((o) => {
    if (o.ch === ' ') return;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.r);
    ctx.scale(o.s, o.s);
    fn(o);
    ctx.restore();
  });
  const d = sz * depth;
  const lw = sz * 0.17;
  // the block shadow: the outline again and again down to the right
  ctx.strokeStyle = shade;
  ctx.fillStyle = shade;
  ctx.lineWidth = lw;
  for (let q = 4; q >= 1; q--) each((o) => ctx.strokeText(o.ch, (d * q) / 4, (d * 1.25 * q) / 4));
  // the ink outline
  ctx.strokeStyle = ink;
  ctx.lineWidth = lw;
  each((o) => ctx.strokeText(o.ch, 0, 0));
  // the fill
  if (Array.isArray(fill)) {
    const g = ctx.createLinearGradient(0, -sz * 0.76, 0, sz * 0.06);
    fill.forEach((c, i) => g.addColorStop(i / (fill.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = fill;
  each((o) => ctx.fillText(o.ch, 0, 0));
  ctx.restore();
  return total * scale;
}

/** A comic word that slams in at f0 (big → its size) and may leave at `out`. */
function slamComic(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 6));
  let a = clamp((f - f0 + 1) / 2);
  let s = lerp(o.from ?? 2.4, 1, e) * (1 + 0.035 * Math.sin(Math.min(1, (f - f0) / 12) * Math.PI));
  if (o.out != null && f >= o.out - 3) {
    const u = prog(f, o.out - 3, o.out);
    a *= 1 - u;
    s *= 1 + 0.25 * u;
  }
  comic(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * s, alpha: a * (o.alpha ?? 1), rot: (o.rot ?? -0.04) - 0.07 * (1 - e) });
}

/** A narration box: black words on a flat plate with an ink edge and a hard shadow. */
function box(ctx, str, x, y, { size = 40, fill = CREAM, ink = INK, color = INK, rot = -0.025, alpha = 1, scale = 1, maxWidth = 700, shadow = 9, weight = 800, padX = 0.62, shade = INK } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return 0;
  ctx.save();
  ctx.font = HEAD(weight, size);
  let tw = ctx.measureText(str).width;
  if (tw + size * 2 * padX > maxWidth) {
    size *= (maxWidth - size * 2 * padX) / tw;
    ctx.font = HEAD(weight, size);
    tw = ctx.measureText(str).width;
  }
  const w = tw + size * 2 * padX;
  const h = size * 1.62;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.transform(1, 0, -0.1, 1, 0, 0);
  ctx.fillStyle = shade;
  ctx.fillRect(-w / 2 + shadow, -h / 2 + shadow, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = Math.max(4, size * 0.13);
  ctx.strokeStyle = ink;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.transform(1, 0, 0.1, 1, 0, 0);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.06);
  ctx.restore();
  return w * scale;
}
function boxIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  const e = ease.outBack(prog(f, f0, f0 + 8), 2.2);
  let a = clamp((f - f0 + 1) / 2);
  if (o.out != null) a *= clamp((o.out - f) / 3);
  box(ctx, str, x, y + (1 - e) * 26, { ...o, scale: (o.scale ?? 1) * lerp(0.6, 1, e), alpha: a * (o.alpha ?? 1) });
}

/** An emoji in its own colours. */
function emoji(ctx, ch, x, y, size, { alpha = 1, align = 'left' } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px ${EMOJI}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ch, x, y);
  const w = ctx.measureText(ch).width;
  ctx.restore();
  return w;
}

/** The Hammer+ chip (every Hammer+ emote on screen carries it): a crown and „HAMMER+” on a gold plate with an ink edge. */
function plusChip(ctx, x, y, { size = 32, alpha = 1, scale = 1, align = 'left', rot = -0.035 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return 0;
  ctx.save();
  ctx.font = HEAD(900, size);
  const label = 'HAMMER+';
  const tw = ctx.measureText(label).width;
  const ew = size * 1.15;
  const w = size * 0.62 + ew + tw + size * 0.7;
  const h = size * 1.72;
  ctx.translate(align === 'left' ? x + (w * scale) / 2 : align === 'right' ? x - (w * scale) / 2 : x, y);
  ctx.scale(scale, scale);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  E.roundRect(ctx, -w / 2 + 7, -h / 2 + 8, w, h, h / 2);
  ctx.fillStyle = INK;
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#fff2a8');
  g.addColorStop(0.5, '#ffd23c');
  g.addColorStop(1, '#ffa51f');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = INK;
  ctx.stroke();
  emoji(ctx, '👑', -w / 2 + size * 0.5, size * 0.36, size * 0.95, { alpha });
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -w / 2 + size * 0.5 + ew + size * 0.05, size * 0.06);
  ctx.restore();
  return w * scale;
}
function chipIn(ctx, x, y, f, f0, o = {}) {
  if (f < f0) return;
  plusChip(ctx, x, y, { ...o, scale: (o.scale ?? 1) * ease.outBack(prog(f, f0, f0 + 8), 2.4), alpha: clamp((f - f0 + 1) / 2) });
}

/** Focus lines of a comic panel: ink wedges from the edges toward (cx, cy), for a few frames after a hit. */
function actionLines(ctx, f, f0, { cx = 540, cy = 1000, n = 44, inner = 520, life = 9, color = INK, alpha = 0.85, seed = 1 } = {}) {
  const t = f - f0;
  if (t < 0 || t > life) return;
  const a = alpha * (1 - t / life) ** 1.2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = a;
  ctx.translate(cx, cy);
  for (let i = 0; i < n; i++) {
    const k = i * 7.13 + seed + Math.floor(t / 2) * 31;
    const ang = (i / n) * Math.PI * 2 + (hash(k) - 0.5) * 0.12;
    const r0 = inner * (0.85 + 0.5 * hash(k * 1.7)) + t * 26;
    const wdt = 0.012 + 0.03 * hash(k * 2.3);
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    ctx.lineTo(Math.cos(ang - wdt) * 2400, Math.sin(ang - wdt) * 2400);
    ctx.lineTo(Math.cos(ang + wdt) * 2400, Math.sin(ang + wdt) * 2400);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** The corners of a panel: yellow dots top left, red dots bottom right, a thin ink frame. */
function panelEdges(ctx, f, { a = 1, top = YEL, bottom = RED, frame = true } = {}) {
  halftone(ctx, -40, -60, 560, { color: top, step: 30, max: 0.95, alpha: 0.9 * a, pow: 1.5 });
  halftone(ctx, W + 80, H + 60, 620, { color: bottom, step: 30, max: 0.95, alpha: 0.8 * a, pow: 1.4 });
  if (frame) {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, W - 18, H - 18);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.restore();
  }
}

/** A readable band behind the words at the top (ink, soft), so the type holds over a bright sky. */
function topShade(ctx, a = 0.34, y1 = 760) {
  const g = ctx.createLinearGradient(0, 0, 0, y1);
  g.addColorStop(0, `rgba(21,10,8,${a})`);
  g.addColorStop(0.65, `rgba(21,10,8,${a * 0.5})`);
  g.addColorStop(1, 'rgba(21,10,8,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}

/** The poster background: sun rays turning slowly, yellow and a darker yellow, dots toward the edges. */
function sunburst(ctx, f, { cx = 540, cy = 900, a = YEL, b = '#ffbd12', n = 18, speed = 0.0035, dots = RED, dotsAlpha = 0.5 } = {}) {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f * speed);
  ctx.fillStyle = b;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = a0 + Math.PI / n;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a0) * 2600, Math.sin(a0) * 2600);
    ctx.lineTo(Math.cos(a1) * 2600, Math.sin(a1) * 2600);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  if (dots) {
    halftone(ctx, 0, H, 900, { color: dots, step: 34, max: 0.92, alpha: dotsAlpha, pow: 1.2 });
    halftone(ctx, W, 0, 760, { color: dots, step: 34, max: 0.92, alpha: dotsAlpha, pow: 1.2 });
  }
  const g = ctx.createRadialGradient(cx, cy, 200, cx, cy, 1500);
  g.addColorStop(0, 'rgba(255,255,220,.55)');
  g.addColorStop(0.5, 'rgba(255,240,150,0)');
  g.addColorStop(1, 'rgba(200,60,20,.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/** A picture in a comic panel: an ink frame, a cream gutter, a hard shadow; tilted. `draw(ctx, w, h)` fills it. */
async function panel(ctx, x, y, w, h, draw, { rot = 0, scale = 1, alpha = 1, line = 12, shadow = 18, gutter = 8 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK;
  ctx.fillRect(-w / 2 + shadow, -h / 2 + shadow, w, h);
  ctx.fillStyle = CREAM;
  ctx.fillRect(-w / 2 - gutter, -h / 2 - gutter, w + 2 * gutter, h + 2 * gutter);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.clip();
  ctx.translate(-w / 2, -h / 2);
  await draw(ctx, w, h);
  ctx.restore();
  ctx.lineWidth = line;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(-w / 2 - gutter, -h / 2 - gutter, w + 2 * gutter, h + 2 * gutter);
  ctx.restore();
}

/** A key cap in the film's colours. */
function keycap(ctx, label, x, y, { size = 120, down = 0, alpha = 1, scale = 1, rot = -0.05 } = {}) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const w = size;
  const h = size;
  const dep = size * 0.16 * (1 - 0.75 * down);
  E.roundRect(ctx, -w / 2 + 6, -h / 2 + size * 0.16 + 8, w, h, size * 0.2);
  ctx.fillStyle = INK;
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2 + size * 0.16, w, h, size * 0.2);
  ctx.fillStyle = '#c9a21a';
  ctx.fill();
  ctx.lineWidth = size * 0.07;
  ctx.strokeStyle = INK;
  ctx.stroke();
  E.roundRect(ctx, -w / 2, -h / 2 + size * 0.16 - dep, w, h, size * 0.2);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#fffbe0');
  g.addColorStop(1, down > 0.5 ? '#ffd23c' : '#ffe98a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `900 ${size * 0.6}px Montserrat`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, size * 0.2 - dep);
  ctx.restore();
}

/** The mouse pointer (drawn: the recordings have none). */
function pointer(ctx, x, y, { scale = 1, alpha = 1, click = 0 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale * (1 - 0.12 * click), scale * (1 - 0.12 * click));
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 62);
  ctx.lineTo(15, 48);
  ctx.lineTo(26, 74);
  ctx.lineTo(38, 69);
  ctx.lineTo(27, 44);
  ctx.lineTo(46, 44);
  ctx.closePath();
  ctx.fillStyle = INK;
  ctx.translate(5, 6);
  ctx.fill();
  ctx.translate(-5, -6);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

function ringOut(ctx, x, y, f, f0, { r0 = 30, r1 = 180, frames = 14, color = INK, width = 12 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = (1 - u) ** 1.3;
  ctx.lineWidth = width * (1 - u) + 2;
  ctx.beginPath();
  ctx.arc(x, y, lerp(r0, r1, ease.outCubic(u)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** A speech bubble with its tail toward `tail` (frame coordinates): white, an ink line, a hard shadow, comic words. */
function bubble(ctx, str, x, y, { size = 130, tail = [600, 640], scale = 1, alpha = 1, rot = -0.04, fill = F_RED, shade = INK, maxWidth = 520, seed = 1 } = {}) {
  if (alpha <= 0.01 || scale <= 0.01) return;
  ctx.save();
  ctx.font = `900 ${size}px Montserrat`;
  const tw = Math.min(maxWidth, ctx.measureText(str).width);
  const rx = tw / 2 + size * 0.62;
  const ry = size * 0.86;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const tx = tail[0] - x;
  const ty = tail[1] - y;
  const th = Math.atan2(ty / ry, tx / rx);
  const shape = (ox, oy) => {
    ctx.beginPath();
    ctx.ellipse(ox, oy, rx, ry, rot, 0, Math.PI * 2);
    ctx.moveTo(ox + Math.cos(th - 0.3) * rx * 0.92, oy + Math.sin(th - 0.3) * ry * 0.92);
    ctx.lineTo(ox + tx, oy + ty);
    ctx.lineTo(ox + Math.cos(th + 0.3) * rx * 0.92, oy + Math.sin(th + 0.3) * ry * 0.92);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  shape(12, 15);
  ctx.fillStyle = INK;
  ctx.fill();
  shape(0, 0);
  ctx.lineWidth = 22;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, rot, 0, Math.PI * 2);
  ctx.clip();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  halftone(ctx, x + rx * 0.7 * scale, y + ry * 0.9 * scale, rx * 0.9 * scale, { color: YEL, step: 20, max: 0.85, alpha: alpha * 0.9, pow: 1.3 });
  ctx.restore();
  ctx.restore();
  comic(ctx, str, x, y + size * 0.36 * scale, { size, fill, shade, maxWidth, rot, scale, alpha, seed, depth: 0.06 });
}

/** Stage spotlights: two soft beams from the top corners that sway (screen blend – they only add light). */
function spotlights(ctx, f, { to = [540, 1000], a = 0.3 } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  [[-60, -80, '255,214,31', 0.0], [W + 60, -80, '255,70,70', 1.7]].forEach(([x, y, rgb, ph], i) => {
    const sway = Math.sin(f * 0.075 + ph) * 150;
    const tx = to[0] + sway * (i ? -1 : 1);
    const ang = Math.atan2(to[1] - y, tx - x);
    const len = 2300;
    const wdt = 0.16;
    const g = ctx.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.addColorStop(0, `rgba(${rgb},${a * 1.6})`);
    g.addColorStop(0.55, `rgba(${rgb},${a * 0.7})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang - wdt) * len, y + Math.sin(ang - wdt) * len);
    ctx.lineTo(x + Math.cos(ang + wdt) * len, y + Math.sin(ang + wdt) * len);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

// ───────────────────────────── bar 0: the hook (frame 0 = the cover) ─────────────────────────────
/** The cover's headline in its burst: „GITARA / W MINECRAFCIE?!” and the small „EMOTKI · HAMMER CLIENT”. */
function headline(ctx, f, { alpha = 1, scale = 1, fly = 0 } = {}) {
  if (alpha <= 0.01) return;
  const br = 1 + 0.014 * Math.sin(f * 0.19);
  const k = scale * br * (1 + 0.5 * fly);
  const dy = -fly * 420;
  ctx.save();
  ctx.translate(540, 630 + dy);
  ctx.scale(k, k);
  ctx.translate(-540, -630);
  burst(ctx, 540, 632, 512, 262, { n: 18, inner: 0.8, rot: 0.1 + f * 0.0016, seed: 4, fill: YEL, line: 13, shadow: 18, alpha, dots: RED, tilt: -0.04 });
  box(ctx, 'EMOTKI · HAMMER CLIENT', 540, 506, { size: 33, fill: INK, color: YEL, ink: INK, rot: -0.045, alpha, maxWidth: 620, shadow: 0 });
  comic(ctx, 'GITARA', 540, 666, { size: 180, fill: ['#ffffff', '#fff3d0', '#ffd9a0'], shade: RED_DARK, maxWidth: 680, rot: -0.045, alpha, seed: 3, depth: 0.085 });
  comic(ctx, 'W MINECRAFCIE?!', 540, 772, { size: 90, fill: F_RED, shade: INK, maxWidth: 700, rot: -0.045, alpha, seed: 8, depth: 0.07, jitter: 0.8 });
  ctx.restore();
}

async function shotHook(ctx, f, p) {
  const c = C('guitar-a');
  const push = 1 + 0.03 * (f / BAR) + 0.05 * hit(f, HOOK_HIT, 5);
  await foot(ctx, 'guitar-a', c.from + f, { scale: push });
  topShade(ctx, 0.2, 900);
  panelEdges(ctx, f, { a: 1 });
  actionLines(ctx, f, HOOK_HIT, { cx: 540, cy: 1180, n: 52, inner: 640, life: 10, color: CREAM, alpha: 0.9, seed: 5 });
  actionLines(ctx, f, HOOK_HIT, { cx: 540, cy: 1180, n: 40, inner: 760, life: 8, color: INK, alpha: 0.8, seed: 9 });
  // the headline: whole on frame 0 (the cover); it flies off on the hit
  if (f < HOOK_HIT + 7) {
    const fly = f >= HOOK_HIT ? ease.inCubic(prog(f, HOOK_HIT, HOOK_HIT + 7)) : 0;
    headline(ctx, f, { alpha: 1 - fly * 0.9, fly });
  }
  if (f >= HOOK_HIT) {
    burst(ctx, 330, 400, 250, 150, { n: 12, seed: 7, fill: RED, dots: null, line: 11, shadow: 13, tilt: -0.1, scale: ease.outBack(prog(f, HOOK_HIT, HOOK_HIT + 7), 2.2), rot: f * 0.002 });
    slamComic(ctx, 'TAK.', 330, 446, f, HOOK_HIT, { size: 150, fill: F_WHITE, shade: INK, maxWidth: 380, rot: -0.1, seed: 2 });
    slamComic(ctx, 'Z PRAWDZIWĄ', 560, 598, f, HOOK_HIT + BEAT, { size: 104, fill: F_YEL, shade: RED_DARK, maxWidth: 760, seed: 5 });
    slamComic(ctx, 'GITARĄ.', 560, 724, f, HOOK_HIT + BEAT + 6, { size: 150, fill: F_YEL, shade: RED_DARK, maxWidth: 700, seed: 6 });
    chipIn(ctx, 610, 400, f, HOOK_HIT + 6, { size: 36, rot: 0.04 });
  }
  p.sat = 1.08;
  p.contrast = 1.04;
}

// ───────────────────────────── bars 1–6: one emote per bar / half a bar ─────────────────────────────
const SHOTS = [
  { at: S.guitar, len: BAR, clip: 'guitar-b', name: 'GITARA', line: 'LECĄ Z NIEJ NUTY', fill: F_YEL, shade: RED_DARK, word: null },
  { at: S.boxing, len: BAR, clip: 'boxing', name: 'BOKS', line: 'W RĘKAWICACH', fill: F_RED, shade: INK, word: 'ŁUP!', beats: [0, 1, 2, 3] },
  { at: S.cheer, len: BAR, clip: 'cheer', name: 'RADOŚĆ', line: 'ISKRY I KONFETTI', fill: F_YEL, shade: RED_DARK, word: 'HURRA!', beats: [0] },
  { at: S.dance, len: BAR, clip: 'dance', name: 'TANIEC', line: 'NUTY I ŚWIATŁA', fill: F_CYAN, shade: INK, word: null },
  { at: S.cry, len: 2 * BEAT, clip: 'cry', name: 'PŁACZ', line: 'ŁZY LECĄ', fill: F_CYAN, shade: INK, word: 'BUUU…', beats: [0] },
  { at: S.robot, len: 2 * BEAT, clip: 'robot', name: 'ROBOT', line: 'SYPIE ISKRAMI', fill: F_WHITE, shade: RED_DARK, word: 'BIP-BOP', beats: [0] },
  { at: S.chicken, len: 2 * BEAT, clip: 'chicken', name: 'KURCZAK', line: 'MACHA SKRZYDEŁKAMI', fill: F_YEL, shade: RED_DARK, word: 'KO-KO!', beats: [0] },
  { at: S.think, len: 2 * BEAT, clip: 'think', name: 'HMM…', line: 'ZNAKI LECĄ DO GŁOWY', fill: F_WHITE, shade: INK, word: null },
];
const WORD_AT = [[818, 700, 0.12], [262, 700, -0.1]]; // where the sound words pop (above y 780: the whole width is free)

async function shotEmote(ctx, f, p) {
  let sh = SHOTS[0];
  for (const s of SHOTS) if (f >= s.at) sh = s;
  const lf = f - sh.at;
  const c = C(sh.clip);
  const zoom = 1 + 0.035 * (lf / sh.len) + 0.035 * hit(f, sh.at, 5);
  await foot(ctx, sh.clip, c.from + lf, { scale: zoom });
  if (sh.clip === 'dance') spotlights(ctx, f);
  topShade(ctx, 0.3, 780);
  panelEdges(ctx, f, { a: 0.9 });
  actionLines(ctx, f, sh.at, { cx: 540, cy: 1050, n: 40, inner: 700, life: 7, color: CREAM, alpha: 0.7, seed: sh.at });
  const half = sh.len < BAR;
  // the name in its burst
  const nameY = 424;
  slamComic(ctx, sh.name, 540, nameY, f, sh.at, { size: 168, fill: sh.fill, shade: sh.shade, maxWidth: 700, seed: sh.at % 13 });
  boxIn(ctx, sh.line, 540, nameY + 108, f, sh.at + (half ? 5 : 8), { size: 38, fill: CREAM, maxWidth: 660 });
  chipIn(ctx, SAFE.x0, 262, f, sh.at + 3, { size: 31 });
  // the sound word pops on its beats
  if (sh.word) {
    for (const b of sh.beats) {
      const fb = sh.at + b * BEAT;
      const next = sh.beats.includes(b + 1) ? fb + BEAT : sh.at + sh.len;
      if (f < fb + 2 || f >= next) continue;
      const [wx, wy, wr] = (c.wordAt ?? WORD_AT)[b % (c.wordAt ?? WORD_AT).length];
      const e = ease.outBack(prog(f, fb + 2, fb + 9), 2.6);
      const a = clamp((next - f) / 3);
      burst(ctx, wx, wy - 24, 168, 100, { n: 11, seed: b + 3, fill: CREAM, dots: YEL, line: 9, shadow: 11, tilt: wr, scale: e, alpha: a });
      comic(ctx, sh.word, wx, wy, { size: 70, fill: F_RED, shade: INK, maxWidth: 236, rot: wr, scale: e, alpha: a, seed: b + 1, depth: 0.06 });
    }
  }
  p.sat = 1.08;
  p.contrast = 1.04;
}

// ───────────────────────────── bar 7: the run on the 8ths ─────────────────────────────
const RUN = [
  ['dab', 'DAB', F_YEL], ['floss', 'FLOSS', F_CYAN], ['zombie', 'ZOMBIE', F_GREEN], ['salute', 'SALUT', F_WHITE],
  ['tpose', 'T-POSE', F_YEL], ['jacks', 'PAJACYKI', F_RED], ['kick', 'KOPNIAK', F_WHITE], ['laugh', 'BEKA', F_YEL],
];
async function shotRun(ctx, f, p) {
  const lf = f - S.run;
  const k = clamp(Math.floor(lf / E8), 0, 7);
  const f0 = S.run + Math.round(k * E8);
  const [clip, name, fill] = RUN[k];
  const c = C(clip);
  await foot(ctx, clip, c.from + (f - f0), { scale: 1.04 + 0.05 * hit(f, f0, 3) });
  topShade(ctx, 0.3, 780);
  panelEdges(ctx, f, { a: 0.9, top: k % 2 ? RED : YEL, bottom: k % 2 ? YEL : RED });
  const e = ease.outExpo(prog(f, f0, f0 + 4));
  const rot = (k % 2 ? 0.05 : -0.06);
  comic(ctx, name, 540, 440, { size: 164, fill, shade: k % 2 ? INK : RED_DARK, maxWidth: 720, rot, scale: lerp(1.7, 1, e), seed: k + 1 });
  plusChip(ctx, SAFE.x0, 262, { size: 31 });
  // a counter of the run's steps as dots
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(540 + (i - 3.5) * 46, 548, i === k ? 14 : 9, 0, Math.PI * 2);
    ctx.fillStyle = i <= k ? YEL : 'rgba(255,247,223,.55)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  p.sat = 1.08;
}

// ───────────────────────────── bars 8–9: the emote wheel ─────────────────────────────
// takes/clips/wheel: 1080×1080 – the middle of the 1920×1080 game window (the wheel with its title and the name under it)
async function shotWheel(ctx, f, p) {
  const lf = f - S.wheel;
  const c = C('wheel');
  if (f >= WHEEL.pick) {
    // „Gitara” picked: the character plays it at once
    const g = C('guitar-b');
    const t = f - WHEEL.pick;
    await foot(ctx, 'guitar-b', (g.pick ?? g.from) + t, { scale: 1.02 + 0.05 * hit(f, WHEEL.pick, 5) });
    topShade(ctx, 0.3, 780);
    panelEdges(ctx, f, { a: 0.9 });
    actionLines(ctx, f, WHEEL.pick, { cx: 540, cy: 1100, n: 44, inner: 680, life: 8, color: CREAM, alpha: 0.8, seed: 3 });
    slamComic(ctx, 'I GRASZ!', 540, 424, f, WHEEL.pick, { size: 160, fill: F_YEL, shade: RED_DARK, maxWidth: 700, seed: 4 });
    boxIn(ctx, 'KLIK I EMOTKA STARTUJE', 540, 532, f, WHEEL.pick + 6, { size: 38, maxWidth: 660 });
    chipIn(ctx, SAFE.x0, 262, f, WHEEL.pick + 3, { size: 31 });
    p.sat = 1.08;
    return;
  }
  sunburst(ctx, f, { cx: 540, cy: 880 });
  const im = await frame('wheel', c.from + lf);
  const inn = ease.outBack(prog(f, S.wheel, S.wheel + 9), 1.6);
  const size = 820;
  const py = 992;
  // the middle 900×900 of the take's 1080×1080 (the ring, its title above and the emote's name under it)
  const SRC = { x: 90, y: 55, s: 900 };
  await panel(ctx, 540, py, size, size, async (cx2, w, h) => {
    cx2.imageSmoothingQuality = 'high';
    cx2.drawImage(im, SRC.x, SRC.y, SRC.s, SRC.s, 0, 0, w, h);
    // the pointer: the grab has none – it follows the take's own mouse path (timeline15.json, from wheel-mouse.json)
    if (c.pointer && f >= WHEEL.hover - 6) {
      const [x0, y0] = c.pointer.from;
      const [x1, y1] = c.pointer.to;
      const u = ease.inOut(prog(f, WHEEL.hover, WHEEL.hover + (c.pointer.frames ?? 21)));
      const k = w / SRC.s;
      pointer(cx2, (lerp(x0, x1, u) - SRC.x) * k, (lerp(y0, y1, u) - SRC.y) * k, { scale: 1.1, alpha: clamp((f - WHEEL.hover + 6) / 4), click: hit(f, WHEEL.pick - 2, 3) });
    }
  }, { rot: -0.015, scale: lerp(0.5, 1, inn) * (1 + 0.02 * hit(f, WHEEL.page, 4)), alpha: clamp(lf / 3), line: 14, shadow: 22, gutter: 10 });
  panelEdges(ctx, f, { a: 0.0, frame: true });
  // the words
  slamComic(ctx, 'KOŁO EMOTEK', 540, 356, f, S.wheel, { size: 128, fill: ['#ffffff', '#fff3d0', '#ffd9a0'], shade: RED_DARK, maxWidth: 760, seed: 6 });
  // the key: H goes down on the beat
  const kd = hit(f, WHEEL.key, 5);
  if (f < WHEEL.hover) {
    keycap(ctx, 'H', 316, 458, { size: 92, down: kd, alpha: clamp(lf / 3) });
    boxIn(ctx, 'POD KLAWISZEM', 580, 452, f, S.wheel + 4, { size: 40, fill: INK, color: YEL, maxWidth: 440, shadow: 0, out: WHEEL.hover });
  } else {
    boxIn(ctx, '24 EMOTKI · 3 STRONY', 540, 452, f, WHEEL.hover, { size: 44, fill: INK, color: YEL, maxWidth: 700, shadow: 0 });
  }
  // what happens, on the top left corner of the panel (the slice of „Gitara” is bottom left – it stays clear)
  if (f >= WHEEL.page && f < WHEEL.hover) boxIn(ctx, 'NASTĘPNA STRONA', 356, 580, f, WHEEL.page, { size: 38, fill: RED, color: '#ffffff', maxWidth: 520, rot: -0.04 });
  if (f >= WHEEL.hover) boxIn(ctx, 'WYBIERASZ „GITARĘ”', 372, 580, f, WHEEL.hover + 8, { size: 38, fill: RED, color: '#ffffff', maxWidth: 560, rot: -0.04 });
  p.sat = 1.05;
  p.vig = 0.2;
}

// ───────────────────────────── bars 10–11: the three free ones ─────────────────────────────
const FREE = [['nod', 'TAK', F_GREEN], ['headshake', 'NIE', F_RED], ['shrug', 'NIE WIEM', F_YEL]];
async function triptych(ctx, f, t0, { y = 800, h = 420, alpha = 1 } = {}) {
  for (let i = 0; i < 3; i++) {
    const [clip, name] = FREE[i];
    const c = C(clip);
    const im = await frame(clip, (c.loop ?? c.from) + ((f - t0) % (c.loopLen ?? 80)));
    const e = ease.outBack(prog(f, t0 + i * 2, t0 + i * 2 + 8), 1.8);
    const x = 540 + (i - 1) * 268;
    const w = 236;
    await panel(ctx, x, y + (i - 1) * 14, w, h, async (cx2, pw, ph) => {
      cx2.imageSmoothingQuality = 'high';
      cx2.filter = LOOK;
      // the head and shoulders of the take: around (0.5, tri) of the picture
      // the head and shoulders: `tri` = [zoom, the window row in the middle of the panel, x offset]
      const sc = c.tri?.[0] ?? 0.62;
      const sw = pw / sc;
      const shh = ph / sc;
      cx2.drawImage(im, 540 - sw / 2 + (c.tri?.[2] ?? 0), (c.tri?.[1] ?? 1330) - shh / 2, sw, shh, 0, 0, pw, ph);
      cx2.filter = 'none';
    }, { rot: (i - 1) * 0.035, scale: lerp(0.4, 1, e), alpha: alpha * clamp((f - t0 - i * 2 + 1) / 2), line: 10, shadow: 14, gutter: 7 });
    box(ctx, name, x, y - h / 2 - 4 + (i - 1) * 14, { size: 32, fill: CREAM, maxWidth: 250, rot: (i - 1) * 0.035, alpha: alpha * clamp((f - t0 - i * 2 - 3) / 3), scale: e });
  }
}

async function shotFree(ctx, f, p) {
  const lf = f - S.free;
  const k = Math.min(3, Math.floor(lf / BEAT));
  if (k < 3) {
    const [clip, name, fill] = FREE[k];
    const f0 = S.free + k * BEAT;
    const c = C(clip);
    await foot(ctx, clip, c.from + (f - f0), { scale: 1.03 + 0.05 * hit(f, f0, 4) });
    topShade(ctx, 0.3, 780);
    panelEdges(ctx, f, { a: 0.9, top: GREEN, bottom: YEL });
    actionLines(ctx, f, f0, { cx: 540, cy: 1000, n: 40, inner: 700, life: 6, color: CREAM, alpha: 0.7, seed: k });
    const pop = ease.outBack(prog(f, f0, f0 + 7), 2.2);
    const bx = [440, 620, 540][k];
    bubble(ctx, name === 'NIE WIEM' ? 'NIE WIEM…' : `${name}!`, bx, 420, { size: k === 2 ? 104 : 150, tail: [c.head?.[0] ?? 560, c.head?.[1] ?? 640], scale: pop, alpha: clamp((f - f0 + 1) / 2), fill: k === 2 ? F_CYAN : fill, maxWidth: 560, seed: k + 2, rot: [-0.05, 0.04, -0.03][k] });
    const e = ease.outBack(prog(f, f0 + 3, f0 + 10), 2.4);
    box(ctx, 'ZA DARMO', [760, 300, 770][k], 268, { size: 40, fill: GREEN, maxWidth: 360, scale: e, alpha: clamp((f - f0 - 2) / 2), rot: [0.05, -0.05, 0.04][k] });
    p.sat = 1.08;
    return;
  }
  await shotPlus(ctx, f, p);
}

async function shotPlus(ctx, f, p) {
  const t0 = S.free + 3 * BEAT;
  sunburst(ctx, f, { cx: 540, cy: 800, a: '#ffd61f', b: '#ffc21a' });
  const r0 = S.plus + 2 * BEAT;
  const zk = lerp(1.18, 1, ease.inOut(prog(f, r0 - 5, r0 + 5)));
  ctx.save();
  ctx.translate(540, 560);
  ctx.scale(zk, zk);
  ctx.translate(-540, -560);
  await triptych(ctx, f, t0);
  ctx.restore();
  panelEdges(ctx, f, { a: 0, frame: true });
  slamComic(ctx, '3 EMOTKI', 540, 348, f, t0, { size: 136, fill: ['#ffffff', '#fff3d0', '#ffd9a0'], shade: RED_DARK, maxWidth: 720, seed: 3 });
  slamComic(ctx, 'ZA DARMO', 540, 486, f, t0 + 5, { size: 136, fill: F_GREEN, shade: INK, maxWidth: 720, seed: 5 });
  // beat 3 of bar 11: the rest comes with Hammer+
  if (f >= r0) {
    const e = ease.outBack(prog(f, r0, r0 + 9), 2.2);
    burst(ctx, SAFE.low, 1146, 350, 96, { n: 16, inner: 0.82, seed: 11, fill: INK, dots: null, line: 0, shadow: 0, scale: e, tilt: -0.03 });
    ctx.save();
    ctx.translate(SAFE.low, 1146);
    ctx.scale(e, e);
    ctx.rotate(-0.03);
    comic(ctx, 'RESZTA', -150, 22, { size: 62, fill: F_WHITE, shade: RED_DARK, maxWidth: 240, rot: 0, seed: 2, depth: 0.06 });
    plusChip(ctx, 132, 0, { size: 38, align: 'center', rot: 0.02 });
    ctx.restore();
    // … and there they are: four of the Hammer+ emotes playing under the words (pictures only, no text down here)
    const REST = ['guitar-b', 'boxing', 'cheer', 'dance'];
    for (let i = 0; i < REST.length; i++) {
      const rc = C(REST[i]);
      const rim = await frame(REST[i], rc.from + ((f - r0 + i * 7) % 60));
      const pe = ease.outBack(prog(f, r0 + 2 + i * 2, r0 + 11 + i * 2), 1.8);
      await panel(ctx, 168 + i * 248, 1480 + (i % 2 ? 16 : -10), 214, 300, async (cx2, pw, ph) => {
        cx2.imageSmoothingQuality = 'high';
        cx2.filter = rc.look ?? LOOK;
        const sc = rc.thumb?.[0] ?? 0.36;
        cx2.drawImage(rim, 540 - pw / sc / 2 + (rc.thumb?.[2] ?? 0), (rc.thumb?.[1] ?? 1420) - ph / sc / 2, pw / sc, ph / sc, 0, 0, pw, ph);
        cx2.filter = 'none';
      }, { rot: (i - 1.5) * 0.03, scale: lerp(0.4, 1, pe), alpha: clamp((f - r0 - 1 - i * 2) / 2), line: 9, shadow: 12, gutter: 6 });
    }
  }
  p.sat = 1.05;
  p.vig = 0.2;
}

// ───────────────────────────── bar 12: the build ─────────────────────────────
async function shotBuild(ctx, f, p) {
  const lf = f - S.build;
  const c = C('dance');
  // the dancer lower in the picture than in bar 4: three lines stand above the head
  const im = await frame('dance', (c.build ?? c.from) + lf);
  const z = 1.02 + 0.07 * (lf / BAR);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = c.look ?? LOOK;
  ctx.translate(W / 2, 1100);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -1100);
  ctx.drawImage(im, 0, c.y0b ?? 330, 1080, 1920, 0, 0, W, H);
  ctx.restore();
  spotlights(ctx, f, { a: 0.26, to: [540, 1150] });
  topShade(ctx, 0.5, 900);
  panelEdges(ctx, f, { a: 0.9, top: RED, bottom: YEL });
  slamComic(ctx, 'INNI GRACZE', 540, 366, f, S.build, { size: 116, fill: F_WHITE, shade: RED_DARK, maxWidth: 760, seed: 3 });
  slamComic(ctx, 'HAMMER CLIENT', 540, 496, f, S.build + BEAT, { size: 104, fill: F_YEL, shade: RED_DARK, maxWidth: 780, seed: 4 });
  slamComic(ctx, 'TEŻ JE WIDZĄ', 540, 640, f, S.build + 2 * BEAT, { size: 126, fill: F_CYAN, shade: INK, maxWidth: 760, seed: 5 });
  chipIn(ctx, SAFE.x0, 262, f, S.build + 3, { size: 31 });
  p.sat = 1.06;
}

// ───────────────────────────── bars 13–15: the end card ─────────────────────────────
let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));

async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  sunburst(ctx, f, { cx: 540, cy: 760, speed: 0.005 });
  actionLines(ctx, f, S.end, { cx: 540, cy: 700, n: 56, inner: 560, life: 12, color: RED, alpha: 0.9, seed: 21 });
  // the guitar again, in a panel (the real take goes on playing)
  const c = C('guitar-a');
  const im = await frame('guitar-a', (c.end ?? c.from) + t);
  const pe = ease.outBack(prog(f, S.end + 2, S.end + 12), 1.5);
  await panel(ctx, SAFE.low, 1440, 540, 560, async (cx2, w, h) => {
    cx2.imageSmoothingQuality = 'high';
    cx2.filter = LOOK;
    const sc = c.panel?.[2] ?? 0.78;
    const sw = w / sc;
    const sh = h / sc;
    cx2.drawImage(im, 540 - sw / 2 + (c.panel?.[0] ?? 0), (c.panel?.[1] ?? 1480) - sh / 2, sw, sh, 0, 0, w, h);
    cx2.filter = 'none';
  }, { rot: 0.03, scale: lerp(0.5, 1, pe), alpha: clamp((t - 1) / 3), line: 12, shadow: 18 });
  if (t >= 10) plusChip(ctx, SAFE.low - 262, 1180, { size: 30, scale: ease.outBack(prog(t, 10, 18), 2.2) });
  panelEdges(ctx, f, { a: 0, frame: true });
  // the headline
  const pulse = 1 + 0.02 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 6);
  burst(ctx, 540, 420, 500, 250, { n: 18, inner: 0.8, seed: 8, fill: RED, dots: RED_DARK, line: 13, shadow: 18, tilt: -0.04, scale: ease.outBack(prog(f, S.end, S.end + 8), 1.8) * pulse, rot: f * 0.0016 });
  slamComic(ctx, 'ZAGRAJ TO!', 540, 474, f, S.end, { size: 150, fill: ['#ffffff', '#fff6c0', YEL], shade: INK, maxWidth: 700, seed: 2, scale: pulse });
  boxIn(ctx, 'EMOTKI W HAMMER CLIENT', 540, 660, f, END_LINES[0], { size: 44, fill: INK, color: YEL, maxWidth: 760, shadow: 0 });
  // Hammer Launcher
  if (f >= END_LINES[1]) {
    const e = ease.outBack(prog(f, END_LINES[1], END_LINES[1] + 9), 1.8);
    ctx.save();
    ctx.globalAlpha = clamp((f - END_LINES[1] + 1) / 3);
    ctx.translate(540, 782);
    ctx.scale(e, e);
    ctx.font = '900 56px Montserrat';
    const w1 = ctx.measureText('HAMMER').width;
    const w2 = ctx.measureText('LAUNCHER').width;
    const total = 84 + 14 + w1 + 16 + w2;
    const x0 = -total / 2;
    ctx.drawImage(await logo(), x0, -62, 84, 84);
    type(ctx, 'HAMMER', x0 + 98, 0, { size: 56, fill: '#ffffff', align: 'left', lineWidth: 13, stroke: INK, shadow: INK });
    type(ctx, 'LAUNCHER', x0 + 98 + w1 + 16, 0, { size: 56, fill: YEL, align: 'left', lineWidth: 13, stroke: INK, shadow: INK });
    ctx.restore();
  }
  // the address
  if (f >= END_LINES[2]) {
    const e = ease.outBack(prog(f, END_LINES[2], END_LINES[2] + 9), 1.8);
    ctx.save();
    ctx.globalAlpha = clamp((f - END_LINES[2] + 1) / 3);
    ctx.translate(SAFE.low, 912);
    ctx.scale(e, e);
    ctx.rotate(-0.015);
    const w = 660;
    const h = 124;
    E.roundRect(ctx, -w / 2 + 10, -h / 2 + 12, w, h, h / 2);
    ctx.fillStyle = INK;
    ctx.fill();
    E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = HEAD(900, 60);
    ctx.fillStyle = INK;
    ctx.fillText('hammerclient.com', 0, 4);
    ctx.restore();
  }
  boxIn(ctx, 'POBIERZ ZA DARMO', SAFE.low, 1022, f, END_LINES[3], { size: 40, fill: GREEN, maxWidth: 520, rot: 0.02 });
  p.sat = 1.05;
  p.vig = 0.18;
}

/** The last half second: back to the strum of the cover, the headline lands – frame 0 follows. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop; // 0 … 29
  const c = C('guitar-a');
  const u = ease.inOut(prog(t, 0, 26));
  await foot(ctx, 'guitar-a', c.from - 30 + t, { scale: lerp(1.22, 1, u) });
  topShade(ctx, 0.2, 900);
  panelEdges(ctx, f, { a: 1 });
  if (t >= 10) {
    const e = ease.outExpo(prog(t, 10, 21));
    headline(ctx, f, { alpha: clamp((t - 10) / 3), scale: lerp(2.1, 1, e) });
  }
  // the end card's yellow leaves in a wipe of dots, never a dark or white frame
  const out = 1 - ease.outCubic(prog(t, 0, 9));
  if (out > 0.01) {
    ctx.fillStyle = `rgba(255,214,31,${0.85 * out})`;
    ctx.fillRect(0, 0, W, H);
    halftone(ctx, 540, 960, 1500, { color: RED, step: 46, max: 1.0 * out, alpha: 0.8 * out, pow: 0.6, inv: true });
  }
  p.sat = 1.08;
  p.contrast = 1.04;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HOOK_HIT, k: 0.85 }, { f: S.end, k: 1.15 }];
const CUTS = [
  { f: S.guitar, kind: 'whip', dir: 1 }, { f: S.boxing, kind: 'whipv', dir: -1 }, { f: S.cheer, kind: 'whip', dir: -1 }, { f: S.dance, kind: 'whipv', dir: 1 },
  { f: S.cry, kind: 'whip', dir: 1 }, { f: S.robot, kind: 'zoom', k: 0.7 }, { f: S.chicken, kind: 'whip', dir: -1 }, { f: S.think, kind: 'zoom', k: 0.7 },
  ...[1, 2, 3].map((b) => ({ f: S.boxing + b * BEAT, kind: 'zoom', k: 0.45 })),
  ...[S.guitar, S.cheer, S.dance].flatMap((s) => [1, 2, 3].map((q) => ({ f: s + q * BEAT, kind: 'tick' }))),
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ f: S.run + Math.round(k * E8), kind: 'zoom', k: 0.42 })),
  { f: S.wheel, kind: 'whipv', dir: -1 }, { f: WHEEL.page, kind: 'tick' }, { f: WHEEL.hover, kind: 'tick' }, { f: WHEEL.pick, kind: 'zoom', k: 0.9 },
  { f: S.free, kind: 'whip', dir: 1 }, { f: S.free + BEAT, kind: 'zoom', k: 0.6 }, { f: S.free + 2 * BEAT, kind: 'zoom', k: 0.6 }, { f: S.free + 3 * BEAT, kind: 'zoom', k: 0.7 },
  { f: S.plus, kind: 'tick' }, { f: S.plus + 2 * BEAT, kind: 'zoom', k: 0.45 },
  { f: S.build, kind: 'whipv', dir: 1 }, { f: S.build + BEAT, kind: 'tick' }, { f: S.build + 2 * BEAT, kind: 'tick' },
  ...END_LINES.map((f) => ({ f, kind: 'tick' })),
  { f: S.loop, kind: 'whip', dir: -1 },
];

function finishing(f, p) {
  for (const h of HITS) {
    const e = hit(f, h.f, 8) * h.k;
    p.shift[0] += noise(f * 1.9, h.f) * 50 * e;
    p.shift[1] += noise(f * 2.3, h.f + 9) * 64 * e;
    p.rot += noise(f * 1.3, h.f + 5) * 0.035 * e;
    p.split += 12 * hit(f, h.f, 4) * h.k;
    p.radial += 0.18 * hit(f, h.f, 3.2) * h.k;
    p.zoom *= 1 + 0.09 * hit(f, h.f, 5) * h.k;
    const d = f - h.f;
    // a warm yellow flash, never a pure white frame (a blink on a phone)
    if (d >= 0 && d <= 2) p.flashColor = '#ffe27a';
    p.flash += (d === 0 ? 0.3 : d === 1 ? 0.16 : d === 2 ? 0.06 : 0) * h.k;
  }
  // the build shakes more and more until the hit
  if (f >= S.build && f < S.end) {
    const r = prog(f, S.build, S.end) ** 2;
    p.shift[0] += noise(f * 2.7, 77) * 16 * r;
    p.shift[1] += noise(f * 3.1, 78) * 16 * r;
    p.zoom *= 1 + 0.05 * r;
    p.split += 4 * r;
  }
  for (const c of CUTS) {
    if (c.kind === 'tick') {
      const e = hit(f, c.f, 2.4);
      p.zoom *= 1 + 0.028 * e;
      p.shift[0] += noise(f * 3.1, c.f) * 9 * e;
      p.shift[1] += noise(f * 3.7, c.f + 2) * 9 * e;
      p.split += 2.5 * e;
    } else if (c.kind === 'zoom') {
      p.zoom *= 1 + 0.15 * hit(f, c.f, 3.4) * c.k;
      p.radial += 0.1 * hit(f, c.f, 2.6) * c.k;
      p.split += 5 * hit(f, c.f, 2.5) * c.k;
      p.shift[0] += noise(f * 2.2, c.f) * 16 * hit(f, c.f, 5) * c.k;
      p.shift[1] += noise(f * 2.6, c.f + 2) * 20 * hit(f, c.f, 5) * c.k;
    } else {
      const axis = c.kind === 'whip' ? 0 : 1;
      const size = axis === 0 ? W : H * 0.7;
      const before = c.f - f;
      if (before > 0 && before <= 3) {
        const u = 1 - (before - 1) / 3;
        p.shift[axis] += -c.dir * size * 0.5 * u ** 2.2;
        p.blur[axis] += size * 1.1 * u ** 1.3;
      } else if (before <= 0 && before > -4) {
        const u = 1 + before / 4;
        p.shift[axis] += c.dir * size * 0.5 * u ** 2.6;
        p.blur[axis] += size * 1.1 * u ** 1.6;
      }
      p.split += 4 * hit(f, c.f, 2.5);
    }
  }
}

const ORDER = [
  [S.hook, shotHook], [S.guitar, shotEmote], [S.run, shotRun], [S.wheel, shotWheel], [S.free, shotFree], [S.plus, shotPlus], [S.build, shotBuild],
  [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], bloom: 0.22, vig: 0.26, grain: 0.012 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = YEL;
  ctx.fillRect(0, 0, W, H);
  MISSING.clear();
  await shot(ctx, f, p);
  if (MISSING.size) {
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, W, 90);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px Montserrat';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`BRAK UJĘCIA: ${[...MISSING].join(', ')}`, 30, 46);
  }
  if (f === 0) {
    // the cover: nothing moves on it
    E.finish(f, { ...p, grain: 0.008 });
    return true;
  }
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover is frame 0 of the film (the film starts on it, and loops back into it). */
window.renderCover = async () => {
  await window.renderFrame(0);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
await E.fonts();
window.ready = true;
