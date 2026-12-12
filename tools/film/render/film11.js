// „SMUGA ZA TOBĄ” – the timeline of TikTok #11 (the Hammer+ trails and the glint colour of Hammer Client 2.7.1).
// 1080×1920, 60 fps, 14 bars of 92 frames (156.52 BPM, future bass – audio11.py has the same grid) = 1288 frames =
// 21.47 s. Bar 0: the hook (the headline over a sprint with the rainbow trail, then the trail switches on the 8ths –
// the same run recorded once per trail); bars 1–5: one trail per bar in its own place; bar 6: standing still; bar 7:
// the glint colour; bar 8: the real launcher picking the trails (its real clicks on the beats); bar 9: the build with
// the launcher's own words („inni gracze Hammer Client też ją widzą”); bars 10–11: the drop; bars 12–13: the end card;
// the last half second winds back into frame 0 (= the cover). Every game picture is a real recording of Minecraft +
// Hammer Client (takes11.py, slow motion with /tick rate 1, mc-convert11.sh); the launcher is its own renderer
// (rec-launcher11.js). Drawn here: type, stickers, glows, light leaks, the voxel hammer of the end card.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit, type, slam, embers, sparks, px } = E;

const BEAT = 23;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 14 * BAR; // 1288
const HOOK_HIT = 23; // the headline flies apart, the trails start switching
const SWITCH = [23, 35, 46, 58, 69]; // the 8ths of bar 0 (audio11.py SWITCH)
const S = { hook: 0, trails: BAR, glow: 6 * BAR, glint: 7 * BAR, pick: 8 * BAR, build: 9 * BAR, drop: 10 * BAR, end: 12 * BAR, loop: TOTAL - 30 };
const GLINT_HITS = [S.glint, S.glint + 2 * BEAT, S.glint + 3 * BEAT]; // 644, 690, 713: the glint changes colour
const CLICKS = [S.pick, S.pick + BEAT, S.pick + 2 * BEAT, S.pick + 3 * BEAT, S.build]; // 736 … 828: the launcher's clicks
const END_LINES = [S.end + BEAT, S.end + 2 * BEAT, S.end + 3 * BEAT]; // 1127, 1150, 1173
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 text stays inside x 130–810

// ───────────────────────────── colours ─────────────────────────────
const INK = '#16071f';
const WHITE = ['#ffffff', '#ffffff', '#f0e4ff'];
const VIOLET = ['#f6e8ff', '#c98bff', '#8f4dff'];
const MAGENTA = ['#ffe3f8', '#ff6fd8', '#e0249a'];
const CYAN = ['#eafdff', '#6ee8ff', '#25a8f5'];
const RAINBOW = ['#ff4d6d', '#ff9f3c', '#ffe14d', '#5dff8a', '#4dc8ff', '#9b6bff', '#ff5fd2'];
const TRAILS = [
  { key: 'sparkle', name: 'ISKIERKI', fill: ['#fff7cc', '#ffd23c', '#ff9f1c'], plate: ['#ffe27a', '#ffb01f'], tint: '255,200,70', line: 'złoty pył przy każdym kroku' },
  { key: 'flame', name: 'OGIEŃ', fill: ['#fff1b8', '#ff8a2a', '#e8361c'], plate: ['#ffb057', '#ff5a1f'], tint: '255,110,40', line: 'płomienie pod stopami' },
  { key: 'hearts', name: 'SERDUSZKA', fill: ['#ffe6f3', '#ff7ab8', '#ff2e86'], plate: ['#ff9fd0', '#ff4f9e'], tint: '255,90,170', line: 'serduszka za każdym krokiem' },
  { key: 'snow', name: 'ŚNIEŻYNKI', fill: ['#ffffff', '#dff4ff', '#86ccff'], plate: ['#f2fbff', '#a9dcff'], tint: '160,220,255', line: 'płatki śniegu w biegu' },
  { key: 'rainbow', name: 'TĘCZA', fill: 'rainbow', plate: 'rainbow', tint: '190,120,255', line: 'kolory tęczy jeden po drugim' },
];
const BY = Object.fromEntries(TRAILS.map((t) => [t.key, t]));

// ───────────────────────────── footage ─────────────────────────────
// takes/clips/<take>/0001.jpg …: 60 fps, 1080×1920, every frame the average of five grabs (mc-convert11.sh)
const pad4 = (n) => String(n).padStart(4, '0');
const count = (clip) => (window.CLIP_COUNTS ?? {})[clip] ?? 1;
const frame = (clip, i) => E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, count(clip) - 1) + 1)}.jpg`);
// where the takes are used (frame of the take at the start of the shot) – set from the contact sheets
const RUN0 = 50; // run-*: the sprint at full speed, the trail long behind (frame 0 = the cover)
const BEAUTY0 = { sparkle: 60, flame: 55, hearts: 66, snow: 50, rainbow: 60 };
// per take: the white flakes on the pale ice want more contrast; the white snow under the rainbow must not burn out
const LOOK = { 'beauty-snow': 'brightness(1.04) contrast(1.14) saturate(0.9)', 'beauty-rainbow': 'brightness(1.02) contrast(1.06) saturate(1.22)' };
// bar 6: the fire embers first, the rainbow specks from beat 3 (both on the frozen lake; the game camera 4 blocks away,
// pitch 36°: the feet at y ≈ 1427 – above the app's caption – and the picture zoomed in around them)
const IDLE = [{ clip: 'idle-flame', from: 20 }, { clip: 'idle-rainbow', from: 20 }];
// each from the frame where its glint is strongest (the glint runs on the real clock: it sweeps the armour slowly)
const GLINT = [{ clip: 'glint-snow', color: '#38d8ff', from: 80 }, { clip: 'glint-hearts', color: '#ff4fc8', from: 84 }, { clip: 'glint-sparkle', color: '#ffc83a', from: 100 }];
// bar 10: parts of the takes not seen in bars 1–5 (snow on the meadow: the flakes stand out on the grass)
const DROP_SHOTS = [
  { clip: 'beauty-rainbow', from: 160 }, { clip: 'beauty-flame', from: 150 }, { clip: 'beauty-hearts', from: 160 }, { clip: 'run-snow', from: 120 },
];
const FEET = [545, 1560]; // the player's feet in the run takes (for the rings of the switches)
const sunRun = (i) => [1090 - 1.2 * i, 300]; // the setting sun in the run takes (the camera drifts left: it moves)

// launcher: takes/launcher/smuga11/f00000.jpg … (2560×1800 = 1280×900 at scale 2), the clicks on frames 12, 35, 58, 81, 104
const UI_FRAMES = 167;
const uiFrame = (i) => E.img(`/takes/launcher/smuga11/f${String(clamp(Math.round(i), 0, UI_FRAMES - 1)).padStart(5, '0')}.jpg`);
const UI_OFF = CLICKS[0] - 12; // film frame − 724 = the clip's frame: its clicks land on the beats
// crops: below the title bar (a developer's handle, the Hammer+ chip) and right of the sidebar (the account)
const UI_CROP = [500, 112, 1420, 1150]; // the skin preview (the trail at the feet) + the Smuga column
const TOAST_CROP = [1764, 1590, 780, 180]; // the note after a click: „…a inni gracze Hammer Client też ją widzą.”

// ───────────────────────────── helpers ─────────────────────────────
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

function glowAt(ctx, x, y, r, color, a) {
  if (a <= 0.005) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 4, x, y, r);
  g.addColorStop(0, `rgba(${color},${a})`);
  g.addColorStop(0.4, `rgba(${color},${a * 0.35})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
}

function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 220, color = '255,255,255', frames = 16, width = 9, squash = 1 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(${color},${(1 - u) ** 1.5})`;
  ctx.lineWidth = width * (1 - u) + 1;
  ctx.beginPath();
  const r = lerp(r0, r1, ease.outCubic(u));
  ctx.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function rays(ctx, f, x, y, { power = 1, n = 16, color = '200,150,255', len = 1500, seed = 1 } = {}) {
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

/** An emoji in its own colours with a soft drop shadow. */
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

/** Several coloured parts on one line, shrunk together to fit maxWidth. fill 'emoji' = an emoji. */
function typeRow(ctx, parts, x, y, { size = 120, maxWidth = 820, align = 'left', lineWidth = null, rot = 0, alpha = 1, scale = 1, gap = 0.25, stroke = INK, glow = null } = {}) {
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
    else type(ctx, str, cx, 0, { size: sz, fill, align: 'left', lineWidth: (lineWidth ?? size * 0.13) * k, alpha, stroke, glow });
    cx += widths[i] * k + g * k;
  });
  ctx.restore();
  return { width: total, size: sz };
}

/** A word in the colours of the rainbow, letter by letter. */
function rainbowParts(str, shift = 0) {
  return [...str].map((ch, i) => [ch, ch === ' ' ? '#fff' : [lighten(RAINBOW[(i + shift) % RAINBOW.length]), RAINBOW[(i + shift) % RAINBOW.length], RAINBOW[(i + shift + 1) % RAINBOW.length]]]);
}
function lighten(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * 0.6));
  return `rgb(${c.join(',')})`;
}

/** A word that slams in at f0 (big → its size), optionally out at `out`. fill 'rainbow' = letter by letter. */
function slamWord(ctx, str, x, y, f, f0, { size = 150, fill = WHITE, maxWidth = 760, out = null, align = 'center', rot = -0.03, from = 2.6, glow = null, shift = 0 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 7));
  let alpha = clamp((f - f0 + 1) / 2);
  let s = lerp(from, 1, e) * (1 + 0.03 * Math.sin(Math.min(1, (f - f0) / 14) * Math.PI) * (f - f0 < 14 ? 1 : 0));
  if (out != null && f >= out - 4) {
    const o = prog(f, out - 4, out);
    alpha *= 1 - o;
    s *= 1 + 0.3 * o * o;
  }
  const parts = fill === 'rainbow' ? rainbowParts(str, shift) : [[str, fill]];
  const gap = fill === 'rainbow' ? 0 : 0.25;
  if (e < 1) {
    for (let k = 3; k >= 1; k--) {
      const ek = ease.outExpo(clamp(prog(f, f0, f0 + 7) - k * 0.09));
      typeRow(ctx, parts, x, y, { size, maxWidth, align, scale: lerp(from, 1, ek), alpha: alpha * 0.16, rot: rot - 0.06 * (1 - ek), gap, lineWidth: 0 });
    }
  }
  typeRow(ctx, parts, x, y, { size, maxWidth, align, scale: s, alpha, rot: rot - 0.06 * (1 - e), gap, glow });
}

/** A small caption on a dark violet plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', out = null, maxWidth = 680, edge = 'rgba(200,130,255,.8)' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(800, size);
  let tw = arrowWidth(ctx, str, size);
  if (tw + size * 1.1 > maxWidth) {
    size *= (maxWidth - size * 1.1) / tw;
    ctx.font = HEAD(800, size);
    tw = arrowWidth(ctx, str, size);
  }
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(20,8,30,.86)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  arrowText(ctx, str, x - tw / 2, yy + size * 0.36, size);
  ctx.restore();
}

/** Width of a line where „→” is drawn as an arrow (current ctx.font). */
function arrowWidth(ctx, str, size) {
  return str.split('→').reduce((w, part, i) => w + ctx.measureText(part).width + (i ? size * 1.05 : 0), 0);
}
/** Draws a line left-aligned at (x, y) with „→” drawn as an arrow. */
function arrowText(ctx, str, x, y, size) {
  let cx = x;
  str.split('→').forEach((part, i) => {
    if (i) {
      const a0 = cx + size * 0.2;
      const a1 = cx + size * 0.85;
      const ay = y - size * 0.32;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = size * 0.13;
      ctx.beginPath();
      ctx.moveTo(a0, ay);
      ctx.lineTo(a1, ay);
      ctx.moveTo(a1 - size * 0.24, ay - size * 0.22);
      ctx.lineTo(a1, ay);
      ctx.lineTo(a1 - size * 0.24, ay + size * 0.22);
      ctx.stroke();
      ctx.restore();
      cx += size * 1.05;
    }
    ctx.fillText(part, cx, y);
    cx += ctx.measureText(part).width;
  });
  return cx - x;
}

/** A tilted sticker: dark words on a coloured plate with a dark edge. colors 'rainbow' = a rainbow plate. */
function sticker(ctx, str, x, y, { size = 70, rot = -0.08, scale = 1, alpha = 1, colors = ['#d9a6ff', '#9b5cff'], ink = INK, maxWidth = 0 } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  if (maxWidth && ctx.measureText(str).width + size > maxWidth) size *= maxWidth / (ctx.measureText(str).width + size);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const h = size * 1.7;
  const r = size * 0.38;
  E.roundRect(ctx, -tw / 2 - size * 0.5 + size * 0.1, -h / 2 + size * 0.15, tw + size, h, r);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -tw / 2 - size * 0.5, -h / 2, tw + size, h, r);
  let sg;
  if (colors === 'rainbow') {
    sg = ctx.createLinearGradient(-tw / 2 - size * 0.5, 0, tw / 2 + size * 0.5, 0);
    RAINBOW.forEach((c, i) => sg.addColorStop(i / (RAINBOW.length - 1), lighten(c)));
  } else {
    sg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    sg.addColorStop(0, colors[0]);
    sg.addColorStop(1, colors[1]);
  }
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.lineWidth = size * 0.12;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.08);
  ctx.restore();
  return (tw + size) * scale;
}
function stickerIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0 || (o.out != null && f >= o.out)) return;
  let k = lerp(2.4, 1, ease.outExpo(prog(f, f0, f0 + 7))) * (1 + 0.03 * Math.sin((f - f0) * 0.2));
  let a = clamp((f - f0 + 1) / 2);
  if (o.out != null && f >= o.out - 3) {
    const u = prog(f, o.out - 3, o.out);
    a *= 1 - u;
    k *= 1 + 0.2 * u;
  }
  sticker(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * k, alpha: a * (o.alpha ?? 1) });
}

/** The Hammer+ chip (every shot of a cosmetic carries it): a crown and „HAMMER+” on a violet plate. */
function plusChip(ctx, x, y, { size = 34, alpha = 1, scale = 1, align = 'left', glow = 0 } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  const label = 'HAMMER+';
  const tw = ctx.measureText(label).width;
  const ew = size * 1.15;
  const w = size * 0.7 + ew + tw + size * 0.75;
  const h = size * 1.75;
  ctx.translate(align === 'left' ? x + (w * scale) / 2 : align === 'right' ? x - (w * scale) / 2 : x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.03);
  ctx.globalAlpha = alpha;
  if (glow > 0.01) glowAt(ctx, 0, 0, w * 0.9, '190,110,255', 0.5 * glow);
  E.roundRect(ctx, -w / 2 + 4, -h / 2 + 7, w, h, h / 2);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#8f4dff');
  g.addColorStop(1, '#e0249a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = size * 0.11;
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.stroke();
  emoji(ctx, '👑', -w / 2 + size * 0.55, size * 0.36, size * 0.95, { shadow: false, alpha });
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -w / 2 + size * 0.55 + ew + size * 0.05, size * 0.06);
  ctx.restore();
  return w * scale;
}

// ───────────────────────────── the look: grade, light leaks, glints, twinkles ─────────────────────────────
/** The violet night of the film over the game picture: soft-light colour, a cool shadow, light leaks drifting in. */
function grade(ctx, f, { power = 1, leak = 1, tint = null } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.3 * power;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgb(140,60,255)');
  g.addColorStop(0.5, 'rgb(255,80,200)');
  g.addColorStop(1, 'rgb(40,20,120)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  leaks(ctx, f, { a: leak, tint });
}

function leaks(ctx, f, { a = 1, tint = null } = {}) {
  if (a <= 0.01) return;
  const blobs = [
    [-0.08, 0.16, 760, tint ?? '255,70,200', 0],
    [1.08, 0.82, 820, '80,200,255', 1],
    [0.95, -0.04, 560, '170,100,255', 2],
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [bx, by, r, color, i] of blobs) {
    const x = bx * W + Math.sin(f * 0.013 + i * 2.1) * 110;
    const y = by * H + Math.cos(f * 0.011 + i * 1.3) * 150;
    const al = a * (0.2 + 0.07 * Math.sin(f * 0.045 + i * 1.7));
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${color},${al})`);
    rg.addColorStop(0.5, `rgba(${color},${al * 0.35})`);
    rg.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.restore();
}

/** A lens glint on a bright light (the sun): halo, a long anamorphic streak, coloured ghosts toward the middle. */
function lensGlint(ctx, f, x, y, { power = 1, color = '255,210,170' } = {}) {
  if (power <= 0.01) return;
  const fl = 1 + 0.06 * Math.sin(f * 0.21) + 0.04 * Math.sin(f * 0.53);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowAt(ctx, x, y, 260 * fl, color, 0.38 * power);
  const sw = 1100 * fl;
  const gs = ctx.createLinearGradient(x - sw / 2, 0, x + sw / 2, 0);
  gs.addColorStop(0, 'rgba(170,120,255,0)');
  gs.addColorStop(0.45, `rgba(200,170,255,${0.32 * power})`);
  gs.addColorStop(0.5, `rgba(255,255,255,${0.75 * power})`);
  gs.addColorStop(0.55, `rgba(150,220,255,${0.32 * power})`);
  gs.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = gs;
  ctx.fillRect(x - sw / 2, y - 3.5 * fl, sw, 7 * fl);
  // ghosts along the line through the middle of the frame
  const ghosts = [[0.35, 50, '255,90,210'], [0.62, 26, '90,210,255'], [0.85, 80, '170,110,255'], [1.25, 34, '255,200,120']];
  for (const [t, r, c] of ghosts) {
    const gx = lerp(x, W / 2, t);
    const gy = lerp(y, H * 0.5, t);
    glowAt(ctx, gx, gy, r * 2.2, c, 0.16 * power);
  }
  ctx.restore();
}

/** Twinkling four-point stars (glitter) – each one blinks on its own; stateless. */
function twinkles(ctx, f, { n = 24, seed = 1, color = '255,255,255', area = [0, 0, W, H], size = 16, alpha = 1, speed = 1 } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const x = area[0] + hash(i * 3.1 + seed) * area[2];
    const y = area[1] + hash(i * 7.7 + seed * 1.3) * area[3] - ((f * (0.4 + hash(i * 2.2 + seed)) * speed) % 60);
    const ph = hash(i * 5.9 + seed * 2.1) * Math.PI * 2;
    const tw = Math.max(0, Math.sin(f * 0.11 * (0.7 + hash(i + seed)) + ph)) ** 3;
    if (tw < 0.02) continue;
    const s = size * (0.5 + hash(i * 9.3 + seed)) * (0.6 + 0.4 * tw);
    ctx.globalAlpha = alpha * tw;
    ctx.fillStyle = `rgba(${color},1)`;
    for (const [dx, dy] of [[1, 0.12], [0.12, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x - s * dx, y);
      ctx.quadraticCurveTo(x, y, x, y - s * dy);
      ctx.quadraticCurveTo(x, y, x + s * dx, y);
      ctx.quadraticCurveTo(x, y, x, y + s * dy);
      ctx.quadraticCurveTo(x, y, x - s * dx, y);
      ctx.fill();
    }
    glowAt(ctx, x, y, s * 1.6, color, 0.25 * tw * alpha);
  }
  ctx.restore();
}

/** Darkens the top (behind the type) and the bottom a little. */
function scrim(ctx, { top = 0.55, y1 = 760, bottom = 0.35 } = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, y1);
  g.addColorStop(0, `rgba(14,5,24,${top})`);
  g.addColorStop(0.6, `rgba(14,5,24,${top * 0.6})`);
  g.addColorStop(1, 'rgba(14,5,24,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
  if (bottom > 0) {
    const b = ctx.createLinearGradient(0, H - 520, 0, H);
    b.addColorStop(0, 'rgba(14,5,24,0)');
    b.addColorStop(1, `rgba(14,5,24,${bottom})`);
    ctx.fillStyle = b;
    ctx.fillRect(0, H - 520, W, 520);
  }
}

/** The game picture filling the frame, zoomed around (cx, cy). */
async function foot(ctx, clip, i, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, alpha = 1, light = 1.14, look = null } = {}) {
  const im = await frame(clip, i);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = look ?? LOOK[clip] ?? `brightness(${light}) saturate(1.2)`; // the sunset is dim in the game: a little more light and colour
  E.cover(ctx, im, { scale, cx, cy, dx, dy, alpha });
  ctx.restore();
  return im;
}

// ───────────────────────────── the hook (bar 0) ─────────────────────────────
function trailAt(f) {
  let k = -1;
  for (let i = 0; i < SWITCH.length; i++) if (f >= SWITCH[i]) k = i;
  return k < 0 ? BY.rainbow : TRAILS[k];
}

/** The headline of the cover: HAMMER+ / SMUGA / ZA TOBĄ (frame 0 shows it whole – the film starts on the cover). */
function headline(ctx, f, { alpha = 1, scale = 1, burst = 0 } = {}) {
  if (alpha <= 0.01) return;
  const br = 1 + 0.018 * Math.sin(f * 0.16);
  const k = scale * br;
  const lift = burst * 120;
  sticker(ctx, '👑 HAMMER+', 540, 410 - lift * 1.4, { size: 58, rot: -0.07, scale: k * (1 + 0.4 * burst), alpha, colors: ['#d9a6ff', '#a259ff'], ink: '#ffffff', maxWidth: 560 });
  typeRow(ctx, [['SMUGA', WHITE]], 540, 626 - lift, { size: 214, maxWidth: 640, align: 'center', scale: k * (1 + 0.5 * burst), alpha, rot: -0.035, lineWidth: 32, glow: 'rgba(190,110,255,.9)' });
  typeRow(ctx, rainbowParts('ZA TOBĄ'), 540, 742 - lift * 0.4, { size: 170, maxWidth: 620, align: 'center', scale: k * (1 + 0.6 * burst), alpha, rot: -0.035, gap: 0, lineWidth: 28 });
}

async function shotHook(ctx, f, p) {
  const tr = trailAt(f);
  const sw = SWITCH.findIndex((s, i) => f >= s && (i === SWITCH.length - 1 || f < SWITCH[i + 1]));
  const since = sw >= 0 ? f - SWITCH[sw] : 99;
  await foot(ctx, `run-${tr.key}`, RUN0 + f, { scale: 1.06 + 0.04 * hit(f, SWITCH[Math.max(0, sw)], 5) * (sw >= 0 ? 1 : 0) });
  grade(ctx, f, { tint: sw >= 0 ? tr.tint : null });
  lensGlint(ctx, f, ...sunRun(RUN0 + f), { power: 0.85 });
  scrim(ctx, { top: f < HOOK_HIT ? 0.42 : 0.3, y1: 1000, bottom: 0.15 });
  twinkles(ctx, f, { n: 22, seed: 3, color: '230,190,255', area: [60, 260, 960, 1100], size: 18, alpha: 0.9 });
  // the headline: whole on frame 0 (the cover), it flies apart on the hit
  if (f < HOOK_HIT + 6) {
    const b = f >= HOOK_HIT ? ease.outCubic(prog(f, HOOK_HIT, HOOK_HIT + 6)) : 0;
    headline(ctx, f, { alpha: 1 - b, burst: b });
  }
  if (f >= HOOK_HIT) {
    // the small head that stays: SMUGA ZA TOBĄ + HAMMER+
    const e = ease.outExpo(prog(f, HOOK_HIT + 2, HOOK_HIT + 10));
    ctx.save();
    ctx.globalAlpha = e;
    typeRow(ctx, [['SMUGA', WHITE], ...rainbowParts('ZA TOBĄ').map((q, i) => (i === 0 ? [' ' + q[0], q[1]] : q))], 540, 330 - 30 * (1 - e), { size: 92, maxWidth: 760, align: 'center', gap: 0, lineWidth: 15, rot: -0.02 });
    ctx.restore();
    plusChip(ctx, 540, 425, { size: 32, align: 'center', alpha: e });
  }
  // the trail's name on each switch, with a ring round the feet and a flash of its colour
  if (sw >= 0) {
    const t = TRAILS[sw];
    const next = SWITCH[sw + 1] ?? S.trails;
    stickerIn(ctx, t.name, SAFE.cx, 640, f, SWITCH[sw], { size: 80, rot: -0.06, colors: t.plate, maxWidth: 700, out: next });
    ring(ctx, FEET[0], FEET[1], f, SWITCH[sw], { r0: 60, r1: 420, color: t.tint, frames: 14, width: 14, squash: 0.32 });
    glowAt(ctx, FEET[0], FEET[1], 700, t.tint, 0.4 * hit(f, SWITCH[sw], 4));
    p.split += 7 * hit(f, SWITCH[sw], 3);
    const n = `${sw + 1}/5`;
    if (since >= 0) {
      ctx.save();
      ctx.globalAlpha = clamp(since / 3) * (f >= next - 2 ? 0 : 1);
      type(ctx, n, SAFE.x1 - 10, 560, { size: 46, fill: VIOLET, lineWidth: 9, rot: -0.06, align: 'right' });
      ctx.restore();
    }
  }
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── bars 1–5: one trail per bar ─────────────────────────────
async function shotTrail(ctx, f, p) {
  const i = clamp(Math.floor((f - S.trails) / BAR), 0, 4);
  const t = TRAILS[i];
  const f0 = S.trails + i * BAR;
  const lf = f - f0;
  await foot(ctx, `beauty-${t.key}`, BEAUTY0[t.key] + lf, { scale: 1.04 + 0.05 * (lf / BAR) });
  grade(ctx, f, { tint: t.tint, power: t.key === 'snow' || t.key === 'rainbow' ? 0.45 : 0.8 }); // the ice is blue already
  scrim(ctx, { top: 0.5, y1: 760, bottom: 0.15 });
  twinkles(ctx, f, { n: 26, seed: 11 + i, color: t.tint, area: [40, 300, 1000, 1300], size: 20, alpha: 0.9 });
  embers(ctx, f, { n: 26, seed: 5 + i, alpha: 0.55, color: t.tint.split(',').map(Number), size: [2, 5] });
  slamWord(ctx, t.name, SAFE.cx, 455, f, f0 + 1, { size: 168, fill: t.fill === 'rainbow' ? 'rainbow' : t.fill, maxWidth: 760, glow: `rgba(${t.tint},.85)` });
  caption(ctx, t.line, SAFE.cx, 572, f, f0 + 8, { size: 38, edge: `rgba(${t.tint},.85)` });
  plusChip(ctx, SAFE.x0, 262, { size: 30, alpha: clamp((lf - 2) / 4) });
  ctx.save();
  ctx.globalAlpha = clamp((lf - 4) / 4);
  type(ctx, `${i + 1}/5`, SAFE.x1, 282, { size: 50, fill: VIOLET, align: 'right', lineWidth: 10 });
  ctx.restore();
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── bar 6: standing still ─────────────────────────────
async function shotGlow(ctx, f, p) {
  const lf = f - S.glow;
  const half = lf >= 2 * BEAT ? 1 : 0;
  const id = IDLE[half];
  await foot(ctx, id.clip, id.from + lf - half * 2 * BEAT, { scale: 1.28 + 0.04 * (lf / BAR) + 0.05 * hit(f, S.glow + 2 * BEAT, 5) * half, cx: 0.5, cy: 0.743 });
  grade(ctx, f, { tint: '190,120,255', power: 0.9, leak: 0.8 });
  scrim(ctx, { top: 0.55, y1: 760, bottom: 0.2 });
  twinkles(ctx, f, { n: 34, seed: 21, color: '220,180,255', area: [40, 250, 1000, 1400], size: 18, alpha: 0.85, speed: 0.5 });
  slamWord(ctx, 'NAWET', SAFE.cx, 350, f, S.glow + 1, { size: 130, fill: WHITE });
  slamWord(ctx, 'GDY STOISZ', SAFE.cx, 505, f, S.glow + BEAT, { size: 150, fill: VIOLET, glow: 'rgba(190,110,255,.9)' });
  caption(ctx, 'blask przy stopach', SAFE.cx, 600, f, S.glow + 2 * BEAT);
  // the label sits by the feet here (the head fills the top): the glow is a Hammer+ thing too
  plusChip(ctx, SAFE.x0, 1185, { size: 34, alpha: clamp(lf / 4) });
  p.vig = 0.45;
  p.bloom = 0.5;
  p.sat = 1.1;
}

// ───────────────────────────── bar 7: the glint colour ─────────────────────────────
async function shotGlint(ctx, f, p) {
  const lf = f - S.glint;
  const k = f >= GLINT_HITS[2] ? 2 : f >= GLINT_HITS[1] ? 1 : 0;
  const g = GLINT[k];
  await foot(ctx, g.clip, g.from + f - (k ? GLINT_HITS[k] : S.glint), { scale: 1.05 + 0.06 * (lf / BAR) + 0.03 * hit(f, GLINT_HITS[k], 5) });
  grade(ctx, f, { power: 0.6, leak: 0.7 });
  scrim(ctx, { top: 0.6, y1: 760, bottom: 0.3 });
  const rgb = g.color.match(/\w\w/g).map((h) => parseInt(h, 16)).join(',');
  glowAt(ctx, 540, 1000, 900, rgb, 0.22 * hit(f, GLINT_HITS[k], 8));
  twinkles(ctx, f, { n: 18, seed: 31 + k, color: rgb, area: [200, 600, 680, 1100], size: 22, alpha: 0.9 });
  slamWord(ctx, 'KOLOR', SAFE.cx, 390, f, S.glint + 1, { size: 140, fill: WHITE });
  slamWord(ctx, 'POŁYSKU', SAFE.cx, 550, f, S.glint + 6, { size: 150, fill: [lighten(g.color), g.color, g.color], glow: `rgba(${rgb},.9)` });
  caption(ctx, 'zbroja i miecz w Twoim kolorze', SAFE.cx, 670, f, S.glint + BEAT);
  plusChip(ctx, SAFE.x0, 262, { size: 30, alpha: clamp(lf / 4) });
  // a swatch for each colour, in a row
  for (let j = 0; j <= k; j++) {
    const fj = GLINT_HITS[j];
    const e = ease.outBack(prog(f, fj, fj + 9), 2.2);
    const x = SAFE.low - 150 + j * 150;
    const y = 1150;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(e, e);
    ctx.beginPath();
    ctx.arc(4, 7, 50, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    ctx.fillStyle = GLINT[j].color;
    ctx.fill();
    ctx.lineWidth = j === k ? 9 : 6;
    ctx.strokeStyle = j === k ? '#ffffff' : INK;
    ctx.stroke();
    ctx.restore();
    ring(ctx, x, y, f, fj, { r0: 50, r1: 140, color: GLINT[j].color.match(/\w\w/g).map((h) => parseInt(h, 16)).join(','), frames: 12, width: 8 });
  }
  p.sat = 1.1;
}

// ───────────────────────────── bars 8–9: the launcher, the build ─────────────────────────────
const win = E.makeWindow();
const win2 = E.makeWindow();

function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new E.THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new E.THREE.Euler(E.THREE.MathUtils.degToRad(rot[0]), E.THREE.MathUtils.degToRad(rot[1]), E.THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}
function floatWin(w0, image, f, lf, { crop, cam, z = 0, alpha = 1, glowColor = '#b06bff', sweepAt = 6, glowAlpha = 0.4 }) {
  const c = kf(lf, cam);
  const cw = crop[2];
  const ch = crop[3];
  const w = c.w;
  const h = (w * ch) / cw;
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], z), { w, h, u: c.poi[0], v: c.poi[1], rot });
  const uv = [crop[0] / image.width, crop[1] / image.height, cw / image.width, ch / image.height];
  w0.set(image, { w, h, pos, rot, crop: uv, sweep: lerp(-0.3, 1.5, prog(lf, sweepAt, sweepAt + 34)), glowAlpha, glowColor, radius: 22 * Math.min(1.6, w / 1000), alpha });
  return { w, h, pos, rot };
}

/** The dark violet stage behind the windows. */
function stage(ctx, f, { at = [540, 900], power = 1 } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#1a0a2b');
  base.addColorStop(0.5, '#12061f');
  base.addColorStop(1, '#0a0414');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  glowAt(ctx, at[0], at[1], 1100, '150,80,255', 0.42 * power);
  glowAt(ctx, at[0] + 260, at[1] + 420, 800, '255,70,200', 0.2 * power);
  rays(ctx, f, at[0], at[1], { power: 0.5 * power, n: 18, seed: 9 });
}

async function shotPick(ctx, f, p) {
  const lf = f - S.pick;
  const ui = await uiFrame(f - UI_OFF);
  stage(ctx, f, { at: [540, 980] });
  // the launcher itself, soft and big behind
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.drawImage(E.soft(ui, { scale: 1.6, cx: 0.45, cy: 0.35 }), 0, 0, W, H);
  ctx.restore();
  leaks(ctx, f, { a: 0.7 });
  twinkles(ctx, f, { n: 22, seed: 41, color: '220,180,255', area: [0, 200, W, 1600], size: 16, alpha: 0.7 });
  E.hideAll3d();
  floatWin(win, ui, f, lf, {
    crop: UI_CROP,
    cam: [
      { t: 0, w: 1240, rot: [8, -16, -3], poi: [0.5, 0.5], at: [450, 1060] },
      { t: 10, w: 940, rot: [5, -9, -2], poi: [0.5, 0.5], at: [425, 1010] },
      { t: 92, w: 960, rot: [3, -5, -1.5], poi: [0.6, 0.45], at: [420, 1000], ease: ease.inOut },
    ],
  });
  E.draw3d(ctx, { samples: lf < 10 ? 4 : 1, shutter: 0.5 });
  scrim(ctx, { top: 0.5, y1: 640, bottom: 0 });
  slamWord(ctx, 'W LAUNCHERZE', SAFE.cx, 380, f, S.pick + 1, { size: 128, fill: VIOLET, glow: 'rgba(190,110,255,.9)' });
  caption(ctx, 'Skórka → Smuga → Załóż', SAFE.cx, 500, f, S.pick + 8, { size: 38 });
  // the trail just picked, on each click
  for (let j = 0; j < 4; j++) {
    const fj = CLICKS[j];
    if (f >= fj && f < (CLICKS[j + 1] ?? S.build)) stickerIn(ctx, TRAILS[j].name, 770, 640, f, fj + 2, { size: 50, rot: 0.06, colors: TRAILS[j].plate, maxWidth: 330 });
  }
  p.sat = 1.08;
}

async function shotBuild(ctx, f, p) {
  const lf = f - S.build;
  const ui = await uiFrame(f - UI_OFF);
  stage(ctx, f, { at: [540, 1000], power: 1 + 0.6 * prog(f, S.build + 2 * BEAT, S.drop) });
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.drawImage(E.soft(ui, { scale: 1.6, cx: 0.6, cy: 0.8 }), 0, 0, W, H);
  ctx.restore();
  leaks(ctx, f, { a: 0.8 + 0.8 * prog(f, S.build + 2 * BEAT, S.drop) });
  E.hideAll3d();
  // the launcher goes back, the note (toast) comes forward big: the launcher's own words
  floatWin(win, ui, f, lf + 92, {
    crop: UI_CROP, alpha: 1 - 0.55 * prog(lf, 14, 24),
    cam: [
      { t: 92, w: 960, rot: [3, -5, -1.5], poi: [0.6, 0.45], at: [420, 1000] },
      { t: 104, w: 960, rot: [3, -5, -1.5], poi: [0.6, 0.45], at: [420, 1000] },
      { t: 120, w: 860, rot: [6, -12, -3], poi: [0.5, 0.5], at: [560, 820] },
    ],
  });
  const toastIn = UI_OFF + 104 + 8; // the note shows a few frames after the click
  if (f >= toastIn) {
    // the clip swaps the previous note for the new one on its frames 116–125: the window shows the settled note
    const note = await uiFrame(Math.max(126, f - UI_OFF));
    floatWin(win2, note, f, f - toastIn, {
      crop: TOAST_CROP, z: 120, glowColor: '#4ade80', glowAlpha: 0.45,
      cam: [
        { t: 0, w: 560, rot: [0, 14, 2], poi: [0.5, 0.5], at: [480, 1140] },
        { t: 10, w: 740, rot: [2, 6, -1], poi: [0.5, 0.5], at: [470, 1090] },
        { t: 80, w: 760, rot: [2, 2, -1], poi: [0.5, 0.5], at: [470, 1080], ease: ease.inOut },
      ],
    });
  }
  E.draw3d(ctx, { samples: 1 });
  scrim(ctx, { top: 0.55, y1: 760, bottom: 0 });
  slamWord(ctx, 'INNI GRACZE', SAFE.cx, 340, f, S.build + 1, { size: 120, fill: WHITE });
  slamWord(ctx, 'HAMMER CLIENT', SAFE.cx, 480, f, S.build + BEAT, { size: 112, fill: VIOLET, glow: 'rgba(190,110,255,.9)' });
  slamWord(ctx, 'TEŻ JĄ WIDZĄ', SAFE.cx, 630, f, S.build + 2 * BEAT, { size: 124, fill: MAGENTA, glow: 'rgba(255,90,200,.8)' });
  twinkles(ctx, f, { n: 30, seed: 51, color: '255,220,255', area: [0, 200, W, 1500], size: 18, alpha: 0.6 + 0.4 * prog(f, S.build + 2 * BEAT, S.drop) });
  p.sat = 1.08;
}

// ───────────────────────────── bars 10–11: the drop ─────────────────────────────
async function shotDrop(ctx, f, p) {
  const lf = f - S.drop;
  let key;
  let f0;
  if (lf < BAR) {
    // bar 10: a cut on every beat – the trails in their own places, at full sprint
    const b = Math.floor(lf / BEAT);
    const d = DROP_SHOTS[b];
    f0 = S.drop + b * BEAT;
    key = d.clip.split('-')[1];
    await foot(ctx, d.clip, d.from + (f - f0), { scale: 1.12 - 0.05 * ((f - f0) / BEAT) + 0.04 * hit(f, f0, 4) });
  } else {
    // bar 11: the switch run again, twice as fast – a cut on every 8th, closer; the last three 8ths: WYBIERZ SWOJĄ
    const e8 = Math.min(5, Math.floor((lf - BAR) / (2 * S16)));
    f0 = S.drop + BAR + Math.round(e8 * 2 * S16);
    key = e8 < 5 ? TRAILS[e8].key : 'rainbow';
    await foot(ctx, `run-${key}`, RUN0 + 20 + (lf - BAR), { scale: (e8 < 5 ? 1.32 : 1.12) + 0.05 * hit(f, f0, 4), cx: 0.56, cy: 0.62 });
  }
  const t = BY[key];
  grade(ctx, f, { tint: t.tint });
  scrim(ctx, { top: 0.45, y1: 760, bottom: 0.15 });
  twinkles(ctx, f, { n: 30, seed: 61 + Math.floor(lf / BEAT), color: t.tint, area: [0, 250, W, 1300], size: 22 });
  const pulse = 1 + 0.05 * hit(f, f0, 6);
  if (lf < BAR + Math.round(10 * S16)) {
    stickerIn(ctx, t.name, SAFE.cx, 600, f, f0, { size: 84, rot: (Math.floor(lf / BEAT) % 2 ? 0.05 : -0.06), colors: t.plate, maxWidth: 700 });
    plusChip(ctx, SAFE.cx, 380, { size: 50, align: 'center', scale: pulse, glow: hit(f, f0, 8) });
  } else {
    const w0 = S.drop + BAR + Math.round(10 * S16);
    slamWord(ctx, 'WYBIERZ', SAFE.cx, 470, f, w0, { size: 150, fill: WHITE });
    slamWord(ctx, 'SWOJĄ', SAFE.cx, 650, f, w0 + 6, { size: 170, fill: 'rainbow', glow: 'rgba(190,110,255,.9)' });
  }
  // the wobble: the picture breathes in 16th-triplets with the chords
  const tri = (S16 * 4) / 3;
  const wob = 0.5 + 0.5 * Math.cos((2 * Math.PI * (f - S.drop)) / tri);
  p.zoom *= 1 + 0.012 * wob;
  p.split += 2.5 * wob;
  p.sat = 1.14;
  p.contrast = 1.06;
}

// ───────────────────────────── bars 12–13: the end card ─────────────────────────────
let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));
const TITLE_HIT = [540, 560];
function titleHammer(ft) {
  const t = ft - S.end;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  const b = ease.outCubic(clamp(t / 10));
  const down = ease.inOut(clamp((t - 6) / 30));
  const rz = lerp(90, 28, down) - 10 * Math.sin(Math.PI * b) * (1 - down);
  const fl = Math.sin(ft * 0.04) * 10;
  const rest = px(860, 1620 + fl, 0);
  E.setHammer({ pos: start.lerp(rest, down), rot: [lerp(0, 14, down), lerp(-24, 30, down) + Math.sin(ft * 0.022) * 24 * down, rz + Math.sin(ft * 0.018) * 5 * down], voxel: lerp(36, 22, down), pivot: 14, heat: 0.8 * hit(ft, S.end, 4), rim: 0.75 });
}

async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  // behind: the rainbow run, dark and soft
  const im = await frame('run-rainbow', RUN0 + 40 + t * 0.5);
  ctx.drawImage(E.soft(im, { scale: 1.1, strong: false }), 0, 0, W, H);
  ctx.fillStyle = 'rgba(16,6,28,.52)';
  ctx.fillRect(0, 0, W, H);
  glowAt(ctx, 540, 600, 1100, '150,80,255', 0.45 + 0.4 * hit(f, S.end, 16));
  rays(ctx, f, 540, 600, { power: 0.6 + 0.6 * hit(f, S.end, 20), n: 20, seed: 13 });
  leaks(ctx, f, { a: 0.9 });
  twinkles(ctx, f, { n: 40, seed: 81, color: '230,200,255', area: [0, 150, W, 1700], size: 20, alpha: 0.85, speed: 0.6 });
  embers(ctx, f, { n: 40, seed: 41, alpha: 0.7, color: [210, 140, 255] });
  // the warm light the hammer rests in (bottom right, where it floats after the hit)
  glowAt(ctx, 760, 1440, 520, '255,190,90', 0.32 * ease.inOut(clamp((t - 6) / 30)) * (1 + 0.15 * Math.sin(f * 0.09)));
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3, color: '220,170,255' });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  const pulse = 1 + 0.024 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  if (f >= S.end + 1) {
    const e = ease.outExpo(prog(f, S.end + 1, S.end + 7));
    typeRow(ctx, [['SMUGA', WHITE]], SAFE.cx, 495, { size: 170, maxWidth: 760, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp(t / 2), rot: -0.03, lineWidth: 26, glow: 'rgba(190,110,255,.9)' });
  }
  if (f >= S.end + 4) {
    const e = ease.outExpo(prog(f, S.end + 4, S.end + 11));
    typeRow(ctx, rainbowParts('ZA TOBĄ'), SAFE.cx, 662, { size: 150, maxWidth: 760, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp((t - 3) / 2), rot: -0.03, gap: 0, lineWidth: 24 });
  }
  if (f >= S.end + 8) plusChip(ctx, SAFE.cx, 282, { size: 40, align: 'center', scale: ease.outBack(prog(f, S.end + 8, S.end + 16), 2), glow: 0.6 });
  // a light sweep over the title now and then
  const sw = ((t - 40) % 150) / 46;
  if (t > 40 && sw > 0 && sw < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-100, W + 500, sw);
    const g = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
    g.addColorStop(0, 'rgba(240,220,255,0)');
    g.addColorStop(0.5, 'rgba(240,220,255,0.18)');
    g.addColorStop(1, 'rgba(240,220,255,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 330, W * 1.8, 360);
    ctx.restore();
  }
  // beat 1: what is in it
  caption(ctx, '5 smug + kolor połysku', SAFE.low, 812, f, END_LINES[0], { size: 40 });
  // beat 2: Hammer Launcher
  if (f >= END_LINES[1]) {
    const e = ease.outBack(prog(f, END_LINES[1], END_LINES[1] + 10), 1.8);
    ctx.save();
    ctx.globalAlpha = clamp((f - END_LINES[1]) / 4);
    ctx.translate(SAFE.low, 950);
    ctx.scale(e, e);
    // the row stays inside x 130–810 (below y 780 the app's buttons sit on the right)
    ctx.font = '900 50px Montserrat';
    const w1 = ctx.measureText('HAMMER').width * 1.02;
    const w2 = ctx.measureText('LAUNCHER').width * 1.02;
    const total = 80 + 12 + w1 + 14 + w2;
    const x0 = -total / 2;
    ctx.drawImage(await logo(), x0, -58, 80, 80);
    type(ctx, 'HAMMER', x0 + 92, 2, { size: 50, fill: '#ffffff', align: 'left', lineWidth: 11, spacing: 0.02 });
    type(ctx, 'LAUNCHER', x0 + 92 + w1 + 14, 2, { size: 50, fill: VIOLET, align: 'left', lineWidth: 11, spacing: 0.02 });
    ctx.restore();
  }
  // beat 3: the address
  if (f >= END_LINES[2]) {
    const e = ease.outExpo(prog(f, END_LINES[2], END_LINES[2] + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - END_LINES[2]) / 5);
    const w = 660;
    const h = 130;
    const x = SAFE.low - w / 2;
    const y = 1050 + (1 - e) * 50;
    E.roundRect(ctx, x + 6, y + 9, w, h, h / 2);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, x, y, w, h, h / 2);
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#8f4dff');
    g.addColorStop(1, '#e0249a');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = HEAD(900, 60);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('hammerclient.com', SAFE.low, y + h / 2 + 3);
    ctx.restore();
  }
  p.sat = 1.12;
}

/** The last half second: back to the sprint with the rainbow trail, the headline comes in – frame 0 follows. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop; // 0 … 29
  const u = ease.inOut(prog(t, 0, 26));
  await foot(ctx, 'run-rainbow', RUN0 - 30 + t, { scale: lerp(1.25, 1.06, u) });
  grade(ctx, f, {});
  lensGlint(ctx, f, ...sunRun(RUN0 - 30 + t), { power: 0.85 * u });
  scrim(ctx, { top: 0.5, y1: 1100, bottom: 0.3 });
  twinkles(ctx, f, { n: 22, seed: 3, color: '230,190,255', area: [60, 260, 960, 1100], size: 18, alpha: 0.9 });
  if (t >= 12) {
    const e = ease.outExpo(prog(t, 12, 22));
    headline(ctx, f, { alpha: clamp((t - 12) / 3), scale: lerp(2.2, 1, e) });
  }
  // the end card's dark fades away over the first frames
  ctx.fillStyle = `rgba(16,6,28,${0.2 * (1 - ease.outCubic(prog(t, 0, 10)))})`; // a short violet dip, never a black frame
  ctx.fillRect(0, 0, W, H);
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HOOK_HIT, k: 0.8 }, { f: S.drop, k: 1 }, { f: S.end, k: 1.2 }];
const CUTS = [
  ...SWITCH.slice(1).map((f) => ({ f, kind: 'zoom', k: 0.5 })),
  ...[1, 2, 3, 4, 5].map((b) => ({ f: b * BAR, kind: b % 2 ? 'whip' : 'whipv', dir: b % 2 ? 1 : -1 })),
  ...[1, 2, 3, 4, 5].flatMap((b) => [1, 2, 3].map((q) => ({ f: b * BAR + q * BEAT, kind: 'tick' }))),
  { f: S.glow, kind: 'whipv', dir: 1 }, { f: S.glow + 2 * BEAT, kind: 'zoom', k: 0.45 },
  { f: S.glint, kind: 'whip', dir: -1 }, { f: GLINT_HITS[1], kind: 'zoom', k: 0.6 }, { f: GLINT_HITS[2], kind: 'zoom', k: 0.6 },
  { f: S.pick, kind: 'whipv', dir: -1 }, ...CLICKS.slice(1, 4).map((f) => ({ f, kind: 'zoom', k: 0.35 })),
  { f: S.build, kind: 'zoom', k: 0.6 }, { f: S.build + BEAT, kind: 'tick' }, { f: S.build + 2 * BEAT, kind: 'tick' },
  ...[1, 2, 3].map((b) => ({ f: S.drop + b * BEAT, kind: 'zoom', k: 0.55 })),
  { f: S.drop + BAR, kind: 'whipv', dir: 1 }, ...[1, 2, 3, 4, 5].map((k) => ({ f: S.drop + BAR + Math.round(k * 2 * S16), kind: 'zoom', k: 0.4 })),
  ...END_LINES.map((f, i) => ({ f, kind: i ? 'zoom' : 'tick', k: 0.35 })),
  { f: S.loop, kind: 'whipv', dir: -1 },
];

function finishing(f, p) {
  for (const h of HITS) {
    const e = hit(f, h.f, 8) * h.k;
    p.shift[0] += noise(f * 1.9, h.f) * 54 * e;
    p.shift[1] += noise(f * 2.3, h.f + 9) * 70 * e;
    p.rot += noise(f * 1.3, h.f + 5) * 0.04 * e;
    p.split += 16 * hit(f, h.f, 4) * h.k;
    p.radial += 0.2 * hit(f, h.f, 3.2) * h.k;
    p.zoom *= 1 + 0.1 * hit(f, h.f, 5) * h.k;
    const d = f - h.f;
    // a violet-white flash, never a pure white frame (a blink on a phone)
    if (d >= 0 && d <= 2) p.flashColor = '#e8d0ff';
    p.flash += (d === 0 ? 0.34 : d === 1 ? 0.18 : d === 2 ? 0.07 : 0) * h.k;
  }
  // the glitch fills of the music (audio11.py stutter): the picture jumps with them
  for (const [a, b, amt] of [[Math.round(14 * S16), BAR, 1], [5 * BAR + Math.round(12 * S16), 6 * BAR, 1.2], [11 * BAR + Math.round(14 * S16), 12 * BAR, 0.8]]) {
    if (f >= a && f < b) {
      const step = Math.floor((f - a) / 2);
      p.glitch += 0.6 * amt;
      p.shift[0] += (hash(step * 7.1 + a) - 0.5) * 90 * amt;
      p.split += 10 * amt;
      p.zoom *= 1 + 0.04 * hash(step * 3.3 + a) * amt;
    }
  }
  // the build rumbles more and more until the drop
  if (f >= S.build && f < S.drop) {
    const r = prog(f, S.build, S.drop) ** 2;
    p.shift[0] += noise(f * 2.7, 77) * 18 * r;
    p.shift[1] += noise(f * 3.1, 78) * 18 * r;
    p.zoom *= 1 + 0.06 * r;
    p.split += 5 * r;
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
      p.split += 6 * hit(f, c.f, 2.5) * c.k;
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
      p.split += 5 * hit(f, c.f, 2.5);
    }
  }
}

const ORDER = [
  [S.hook, shotHook], [S.trails, shotTrail], [S.glow, shotGlow], [S.glint, shotGlint], [S.pick, shotPick], [S.build, shotBuild],
  [S.drop, shotDrop], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

/** The big hits' light: a burst, violet-white in the middle, magenta at the edges. */
function hitGlow(ctx, f) {
  for (const [f0, at] of [[S.drop, [540, 900]], [S.end, TITLE_HIT]]) {
    const d = f - f0;
    if (d < 0 || d > 2) continue;
    const a = [0.9, 0.5, 0.2][d];
    const g = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 1500);
    g.addColorStop(0, `rgba(245,230,255,${a})`);
    g.addColorStop(0.2, `rgba(200,140,255,${0.8 * a})`);
    g.addColorStop(0.55, `rgba(255,70,200,${0.5 * a})`);
    g.addColorStop(1, `rgba(90,20,140,${0.35 * a})`);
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
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], bloom: 0.38, vig: 0.32 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#12061f';
  ctx.fillRect(0, 0, W, H);
  await shot(ctx, f, p);
  // the hammer of the big hit swings in over the last frames before it
  if (f >= S.end - 14 && f < S.end) {
    E.hideAll3d();
    E.draw3d(ctx, { samples: 6, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  }
  hitGlow(ctx, f);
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
window.ready = E.fonts().then(() => true);
