// „TWÓJ SERWER. WSZĘDZIE.” – the timeline of TikTok #9 (partnerships: a partner's server in the launcher, on our Discord
// and on the website). 1080×1920, 60 fps, 13 bars of 108 frames (133.33 BPM, bass house) = 1404 frames = 23.4 s. The
// same grid as audio9.py: the hammer smashes the glass on beat 2 of bar 0 (frame 27), the launcher beat starts on bar 1
// (frame 108), Discord on bar 4 (432), the website on bar 7 (756), the three places lock together on bar 9 (972, 999,
// 1026), the big hammer hit that opens the end card on bar 10 (1080). Launcher and website pictures are real recordings
// (rec-launcher9.js, rec-site9.js); the Discord window is drawn here from the bot's real card and announcement text
// (hammershop-bot/src/features/partners.js) – there is no way to film Discord in this container.
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, embers, sparks, speedLines, px } = E;

const BEAT = 27;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 13 * BAR; // 1404 frames
const HIT1 = BEAT;
const S = { hook: 0, launcher: BAR, serwery: 2 * BAR + 2 * BEAT, discord: 4 * BAR, announce: 6 * BAR, site: 7 * BAR, phone: 7 * BAR + 2 * BEAT, recap: 9 * BAR, build: 9 * BAR + 3 * BEAT, end: 10 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];
// the moments the music marks too (audio9.py)
const ROWS = [HIT1 + Math.round(S16), HIT1 + Math.round(2 * S16), HIT1 + Math.round(3 * S16)]; // 34, 41, 47: the three places pop in
const CLICK_GRAJ = 2 * BAR; // 216: „Graj” on the home screen's strip
const CLICK_DODAJ = 3 * BAR + BEAT; // 351: „Dodaj” on the Serwery page
const NEW_CH = S.discord + BEAT; // 459: the partner's channel appears
const CARD = [0, 1, 2, 3, 4].map((i) => S.discord + 2 * BEAT + Math.round(i * S16)); // 486 … 513: the card builds up
const BUTTON = 5 * BAR + 2 * BEAT; // 594: the „Dołącz do serwera” button
const ROLE = S.announce + 2 * BEAT; // 702: the role 🤝 Partner
const URL_HIT = S.site + BEAT; // 783
const CLICK_COPY = 8 * BAR; // 864: „Kopiuj IP” → „Skopiowano!”
const LOCKS = [S.recap, S.recap + BEAT, S.recap + 2 * BEAT]; // 972, 999, 1026
const END_LINES = [S.end + BEAT, S.end + 2 * BEAT, S.end + 3 * BEAT]; // 1107, 1134, 1161

// ───────────────────────────── footage ─────────────────────────────
const pad5 = (n) => String(n).padStart(5, '0');
// launcher / website recordings: takes/launcher/<clip>/f00000.png … (graj9 2560×2600, serwery9 / partnerzy9 2560×1600, partnerzy9m 1170×2532)
const LAUNCHER = { graj9: 126, serwery9: 162, partnerzy9: 120, partnerzy9m: 120 };
const uiFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad5(clamp(Math.round(i), 0, LAUNCHER[clip] - 1))}.png`);
// crops: right of the sidebar (account) and below the title bar (a developer's handle); the Serwery crop starts below
// the server list (its mock servers show versions and invented player counts) – only the „Polecane serwery” card
const GRAJ_CROP = [480, 100, 2080, 2480];
const SERW_CROP = [500, 1030, 2060, 570];
const TILE_CROP = [548, 1140, 968, 360];
const SITE_CROP = [0, 0, 2560, 1400];
const PHONE_CROP = [0, 120, 1170, 2300];
const PHONE_CARD = [48, 957, 1074, 440];

// ───────────────────────────── helpers (as in film8.js) ─────────────────────────────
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

/** A small caption on a dark plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', weight = 800, out = null, maxWidth = 680 } = {}) {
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
  ctx.fillStyle = 'rgba(16,10,6,.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.75)';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, yy + size * 0.05);
  ctx.restore();
}

/** A caption of two lines on one dark plate. */
function caption2(ctx, lines, x, y, f, f0, { size = 34, out = null, maxWidth = 680, fills = ['#ffffff', '#ffd23c'] } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(800, size);
  let tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (tw + size * 1.4 > maxWidth) {
    size *= (maxWidth - size * 1.4) / tw;
    ctx.font = HEAD(800, size);
    tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
  }
  const w = tw + size * 1.4;
  const lh = size * 1.3;
  const h = lh * lines.length + size * 0.9;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, size * 0.8);
  ctx.fillStyle = 'rgba(16,10,6,.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.75)';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => {
    ctx.fillStyle = fills[i % fills.length];
    ctx.fillText(l, x, yy - ((lines.length - 1) * lh) / 2 + i * lh + size * 0.05);
  });
  ctx.restore();
}

function scrim(ctx, y0 = 180, y1 = 660, a = 0.62) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(12,8,5,${a})`);
  g.addColorStop(0.55, `rgba(12,8,5,${a * 0.8})`);
  g.addColorStop(1, 'rgba(12,8,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}

function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}

function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 170, color = '255,170,70', frames = 16, width = 9 } = {}) {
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

/** Snow: soft flakes that fall with a sway. Stateless – every flake's place follows from the frame number. */
function snow(ctx, f, { n = 80, seed = 5, alpha = 0.85, speed = 1, burst = null } = {}) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const r1 = hash(i * 3.7 + seed);
    const r2 = hash(i * 9.1 + seed * 1.7);
    const r3 = hash(i * 5.3 + seed * 2.3);
    const depth = 0.4 + r3 * 0.9;
    const v = (1.3 + 2.2 * r2) * depth * speed;
    const y = ((r1 * 7.3 * (H + 80) + f * v) % (H + 80)) - 40;
    const x = ((r2 * 13.1 + i * 0.618) % 1) * (W + 60) - 30 + Math.sin(f * 0.025 * depth + i * 1.3) * 26 * depth;
    const s = (2 + 5.5 * r3 * r3) * depth;
    const a = alpha * (0.45 + 0.55 * depth);
    let bx = 0;
    let by = 0;
    if (burst) {
      const t = f - burst.f;
      if (t >= 0 && t < 40) {
        const dx = x - burst.x;
        const dy = y - burst.y;
        const d = Math.hypot(dx, dy) + 1;
        const push = 260 * Math.exp(-d / 420) * ease.outCubic(clamp(t / 12)) * (1 - t / 40);
        bx = (dx / d) * push;
        by = (dy / d) * push;
      }
    }
    const g = ctx.createRadialGradient(x + bx, y + by, 0, x + bx, y + by, s * 2.2);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.45, `rgba(240,246,255,${a * 0.55})`);
    g.addColorStop(1, 'rgba(240,246,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x + bx - s * 2.2, y + by - s * 2.2, s * 4.4, s * 4.4);
  }
  ctx.restore();
}

/** Light rays from a point. */
function rays(ctx, f, x, y, { power = 1, n = 16, color = '255,190,100', len = 1500, seed = 1 } = {}) {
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

/** The dark stage: the brand's near-black, a warm light with slow rays. */
function darkStage(ctx, f, { at = [540, 620], power = 1, rays: withRays = true, tint = '255,130,44' } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#191009');
  base.addColorStop(0.5, '#120c08');
  base.addColorStop(1, '#0a0705');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  glowAt(ctx, at[0], at[1], 1050, tint, 0.5 * power);
  if (withRays) rays(ctx, f, at[0], at[1], { power: 0.6 * power, n: 18, seed: 9 });
}

function shockwave(ctx, f, f0, x, y) {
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
    ctx.strokeStyle = `rgba(255,200,120,${a * 0.9})`;
    ctx.lineWidth = wdt * (1 - tt / 30);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A tilted sticker: dark words on an orange plate with a dark edge (emoji keep their own colours). */
function sticker(ctx, str, x, y, { size = 78, rot = -0.1, scale = 1, alpha = 1, colors = ['#ffb24a', '#ff7f1c'], ink = '#1a1006', maxWidth = 0 } = {}) {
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
  ctx.strokeStyle = '#1a1006';
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.08);
  ctx.restore();
  return (tw + size) * scale;
}
/** A sticker that slams in at f0 (big → its size) and then breathes a little. */
function stickerIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0) return;
  const k = lerp(2.6, 1, ease.outExpo(prog(f, f0, f0 + 7))) * (1 + 0.03 * Math.sin((f - f0) * 0.2));
  sticker(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * k, alpha: clamp((f - f0 + 1) / 2) * (o.alpha ?? 1) });
}

/** The step number: a round orange badge. */
function stepBadge(ctx, n, x, y, f, f0, k0 = 1) {
  if (f < f0) return;
  const k = ease.outBack(prog(f, f0, f0 + 9), 2.4) * k0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.rotate(-0.08 * (1 - k));
  ctx.beginPath();
  ctx.arc(6, 9, 62, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  const g = ctx.createLinearGradient(0, -62, 0, 62);
  g.addColorStop(0, '#ffc56e');
  g.addColorStop(1, '#f07a1c');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#1a1006';
  ctx.stroke();
  ctx.fillStyle = '#1a1006';
  ctx.font = '900 80px Montserrat';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 2, 6);
  ctx.restore();
}

/** A small pill with a check: „NA LIŚCIE”, „LAUNCHER”… */
function okPill(ctx, str, x, y, f, f0, { size = 40, color = '#35c46a', out = null, rot = -0.04, align = 'center' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const k = ease.outBack(prog(f, f0, f0 + 8), 2) * (out != null ? 1 - ease.inCubic(prog(f, out - 4, out)) : 1);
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
  ctx.strokeStyle = '#0d2414';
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

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}
/** The Discord mark (white, with a dark edge) centred on (x, y), s = its width. */
function discordMark(ctx, mark, x, y, s, { color = '#ffffff', edge = true } = {}) {
  const k = s / 576;
  ctx.save();
  ctx.translate(x - s / 2, y - (512 * k) / 2);
  ctx.scale(k, k);
  if (edge) {
    ctx.lineWidth = 46;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#120b06';
    ctx.stroke(mark);
  }
  ctx.fillStyle = color;
  ctx.fill(mark);
  ctx.restore();
}

/** An emoji in its own colours (no outline – a stroke would draw it twice), with a soft drop shadow. */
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

/** Several coloured parts on one line (e.g. „TWÓJ” white + „SERWER” yellow; fill 'emoji' = an emoji), shrunk together to fit maxWidth. */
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
    else type(ctx, str, cx, 0, { size: sz, fill, align: 'left', lineWidth: (lineWidth ?? size * 0.13) * k, alpha });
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

/** Width of a line where „→” is drawn as an arrow (current ctx.font). */
function arrowWidth(ctx, str, size) {
  return str.split('→').reduce((w, part, i) => w + ctx.measureText(part).width + (i ? size * 1.05 : 0), 0);
}
/** Draws a line left-aligned at (x, y) with „→” drawn as an arrow; stroke first when lineWidth > 0. */
function arrowText(ctx, str, x, y, size, { lineWidth = 0, stroke = '#120b06' } = {}) {
  let cx = x;
  str.split('→').forEach((part, i) => {
    if (i) {
      const a0 = cx + size * 0.2;
      const a1 = cx + size * 0.85;
      const ay = y - size * 0.32;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pathA = () => {
        ctx.beginPath();
        ctx.moveTo(a0, ay);
        ctx.lineTo(a1, ay);
        ctx.moveTo(a1 - size * 0.24, ay - size * 0.22);
        ctx.lineTo(a1, ay);
        ctx.lineTo(a1 - size * 0.24, ay + size * 0.22);
      };
      if (lineWidth > 0) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = size * 0.13 + lineWidth;
        pathA();
        ctx.stroke();
      }
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = size * 0.13;
      pathA();
      ctx.stroke();
      ctx.restore();
      cx += size * 1.05;
    }
    if (lineWidth > 0) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = stroke;
      ctx.strokeText(part, cx, y);
    }
    ctx.fillText(part, cx, y);
    cx += ctx.measureText(part).width;
  });
  return cx - x;
}
/** The small caption on a dark plate, for a line with „→”. */
function captionArrow(ctx, str, x, y, f, f0, { size = 36, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(800, size);
  const tw = arrowWidth(ctx, str, size);
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(16,10,6,.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.75)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  arrowText(ctx, str, x - tw / 2, yy + size * 0.38, size);
  ctx.restore();
}

/** A globe (the website), orange with a dark edge, centred on (x, y), r = its radius. */
function globeIcon(ctx, x, y, r, { color = '#ffb04a' } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(-r * 0.86, -r * 0.5);
    ctx.quadraticCurveTo(0, -r * 0.36, r * 0.86, -r * 0.5);
    ctx.moveTo(-r * 0.86, r * 0.5);
    ctx.quadraticCurveTo(0, r * 0.36, r * 0.86, r * 0.5);
    ctx.moveTo(0, -r);
    ctx.ellipse(0, 0, r * 0.45, r, 0, -Math.PI / 2, Math.PI * 1.5);
  };
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,18,8,.9)';
  ctx.fill();
  ctx.strokeStyle = '#120b06';
  ctx.lineWidth = r * 0.36;
  path();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.15;
  path();
  ctx.stroke();
  ctx.restore();
}

/** A thick hand-drawn arrow from (x0, y0) to (x1, y1), bending a little; it draws itself in (u 0…1). */
function arrowTo(ctx, x0, y0, x1, y1, u, { bend = 0.25, width = 14, color = '#ffffff' } = {}) {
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
  ctx.strokeStyle = '#120b06';
  ctx.lineWidth = width + 10;
  draw();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  draw();
  ctx.stroke();
  ctx.restore();
}

/** The role chip as Discord lists it: a dark pill, the role's green dot, „🤝 Partner”. */
function rolePill(ctx, x, y, size, { alpha = 1, rot = -0.04, scale = 1, glow = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = HEAD(800, size);
  const label = 'Partner';
  const tw = ctx.measureText(label).width;
  const ew = size * 1.15;
  const w = size * 1.4 + ew + tw + size * 1.0;
  const h = size * 1.9;
  if (glow > 0.01) glowAt(ctx, 0, 0, w * 0.75, '74,222,128', 0.45 * glow);
  E.roundRect(ctx, -w / 2 + 6, -h / 2 + 9, w, h, h * 0.3);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.3);
  ctx.fillStyle = '#1c1714';
  ctx.fill();
  ctx.lineWidth = size * 0.09;
  ctx.strokeStyle = '#4ade80';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-w / 2 + size * 0.85, 0, size * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#4ade80';
  ctx.fill();
  emoji(ctx, '🤝', -w / 2 + size * 1.4, size * 0.36, size * 0.95, { shadow: false, alpha });
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -w / 2 + size * 1.4 + ew + size * 0.15, size * 0.06);
  ctx.restore();
}

/** The address bar of a browser, drawn: a globe and „hammerclient.com/partnerzy”. */
function urlPill(ctx, x, y, size, { alpha = 1, scale = 1, rot = -0.02 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = HEAD(800, size);
  const a = 'hammerclient.com';
  const b = '/partnerzy';
  const wa = ctx.measureText(a).width;
  const wb = ctx.measureText(b).width;
  const w = size * 2.1 + wa + wb + size * 0.8;
  const h = size * 1.9;
  E.roundRect(ctx, -w / 2 + 6, -h / 2 + 9, w, h, h / 2);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(22,14,9,.95)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ff9a3c';
  ctx.stroke();
  globeIcon(ctx, -w / 2 + size * 1.05, 0, size * 0.48);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(a, -w / 2 + size * 1.85, size * 0.06);
  ctx.fillStyle = '#ffd23c';
  ctx.fillText(b, -w / 2 + size * 1.85 + wa, size * 0.06);
  ctx.restore();
  return w * scale;
}

// ───────────────────────────── floating windows (as in film8.js) ─────────────────────────────
const win = E.makeWindow();
const win2 = E.makeWindow();
const win3 = E.makeWindow();

/** A recording (or a part of it) in a tilted floating window. crop: [x, y, w, h] in the picture's pixels. */
function floatWin(w0, image, f, lf, { crop, cam, z = 0, alpha = 1, glowColor = '#ff8a2a', sweepAt = 6, glowAlpha = 0.34 }) {
  const c = kf(lf, cam);
  const cw = crop ? crop[2] : image.width;
  const ch = crop ? crop[3] : image.height;
  const w = c.w;
  const h = (w * ch) / cw;
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], z), { w, h, u: c.poi[0], v: c.poi[1], rot });
  const uv = crop ? [crop[0] / image.width, crop[1] / image.height, cw / image.width, ch / image.height] : [0, 0, 1, 1];
  w0.set(image, { w, h, pos, rot, crop: uv, sweep: lerp(-0.3, 1.5, prog(lf, sweepAt, sweepAt + 34)), glowAlpha, glowColor, radius: 22 * Math.min(1.6, w / 1000), alpha });
  return { w, h, pos, rot };
}

/** The section head: the step badge and its word, left of centre (e.g. ① W LAUNCHERZE). */
function sectionHead(ctx, n, word, f, f0, { y = 330, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  stepBadge(ctx, n, 198, y, f, f0, 0.82);
  slam(ctx, word, 282, y + 36, f, f0 + 2, { size: 100, maxWidth: 660, fill: WHITE, from: 2.4, skew: -0.08, lineWidth: 15, align: 'left', out });
}

// ───────────────────────────── the Discord window (drawn from the bot's real texts) ─────────────────────────────
// Not a copy of Discord's app: a dark glass window in the film's own style, with the server's real channel names (the
// bot's style.channelName), the partner card of partners.js card() and the announcement of partners.js + announce.js.
const DC = { w: 1000, h: 930, hp: 690, k: 1.6 }; // hp: the height shown for the partner's channel (the announcement needs all of h)
const dcPics = [E.canvas(DC.w * DC.k, DC.h * DC.k), E.canvas(DC.w * DC.k, DC.h * DC.k)];
const dcStatic = E.canvas(DC.w * DC.k, DC.h * DC.k);
let dcTurn = 0;
const UI = (w, s) => `${w} ${s}px Inter, ${EMOJI}, "DejaVu Sans", sans-serif`;
const MONO = (s) => `600 ${s}px "JetBrains Mono", "DejaVu Sans Mono", monospace`;
const CH = { partner: '🤝┃ᴛᴡᴏᴊ-ꜱᴇʀᴡᴇʀ', ann: '📢┃ᴏɢᴌᴏꜱᴢᴇɴɪᴀ', coop: '📋┃ᴡꜱᴘᴏᴌᴘʀᴀᴄᴀ' };
const SIDEBAR = [
  { cat: '〔 👋 WITAMY 〕' }, { ch: '📌┃ɪɴꜰᴏʀᴍᴀᴄᴊᴇ' }, { ch: CH.ann, key: 'ann' },
  { cat: '〔 🔨 LAUNCHER 〕' }, { ch: '📥┃ᴘᴏʙɪᴇʀᴢ' }, { ch: '🚀┃ᴀᴋᴛᴜᴀʟɪᴢᴀᴄᴊᴇ' },
  { cat: '〔 🤝 PARTNERSTWA 〕', key: 'cat' }, { ch: CH.coop, key: 'coop' }, { ch: CH.partner, key: 'partner', isNew: true },
  { cat: '〔 🎧 POMOC 〕' }, { ch: '🎫┃ᴛɪᴄᴋᴇᴛʏ' }, { ch: '💡┃ᴘʀᴏᴘᴏᴢʏᴄᴊᴇ' },
];
const TEXT = {
  desc: 'Tu będzie opis Twojego serwera: tryby, eventy, społeczność i to, czym się wyróżnia.',
  inLauncher: 'Ten serwer Minecraft znajdziesz też w Hammer Launcherze, w „Polecanych serwerach”.',
  since: 'Discord + Minecraft · partner Hammer Launcher od 8 grudnia 2026',
  coopHead: 'Partnerstwa',
  coop: 'Współpracujemy z serwerami, które lubimy – na Discordzie i w Minecrafcie. Każdy partner z serwerem Discord ma w tej kategorii swój kanał z przyciskiem „Dołącz do serwera”, a serwery Minecraft naszych partnerów znajdziesz też w launcherze, w Polecanych serwerach.',
  annTitle: 'Nowe partnerstwo: Twój Serwer',
  annLead: ['Z radością ogłaszamy, że ', 'Twój Serwer', ' zostaje naszym partnerem! 🧡'],
  annMc: ' – znajdziesz go też w launcherze, w „Polecanych serwerach”',
};

function wrap(g, str, maxW) {
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const wd of words) {
    const t = line ? `${line} ${wd}` : wd;
    if (g.measureText(t).width > maxW && line) {
      lines.push(line);
      line = wd;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
/** Lines of rich text: runs [str, font, color] wrapped word by word; returns the y after the last line. */
function richText(g, runs, x, y, maxW, lh, alpha = 1) {
  const words = [];
  for (const [str, font, color, extra] of runs) {
    str.split(/(\s+)/).forEach((wd) => wd && words.push({ wd, font, color, extra }));
  }
  let cx = x;
  let cy = y;
  g.save();
  g.globalAlpha *= alpha;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  for (const w of words) {
    g.font = w.font;
    const ww = g.measureText(w.wd).width + (w.extra === 'code' ? 14 : 0);
    if (/^\s+$/.test(w.wd)) {
      if (cx > x) cx += ww;
      continue;
    }
    if (cx + ww > x + maxW && cx > x) {
      cx = x;
      cy += lh;
    }
    if (w.extra === 'code') {
      E.roundRect(g, cx, cy - lh * 0.68, ww, lh * 0.86, 5);
      g.fillStyle = '#2a221c';
      g.fill();
      g.fillStyle = w.color;
      g.fillText(w.wd, cx + 7, cy);
    } else if (w.extra === 'mention') {
      E.roundRect(g, cx - 3, cy - lh * 0.68, ww + 6, lh * 0.86, 5);
      g.fillStyle = 'rgba(88,101,242,.3)';
      g.fill();
      g.fillStyle = w.color;
      g.fillText(w.wd, cx, cy);
    } else {
      g.fillStyle = w.color;
      g.fillText(w.wd, cx, cy);
    }
    cx += ww;
  }
  g.restore();
  return cy + lh;
}
/** The group icon of the bot's „Dołącz do serwera” button: two heads. */
function groupIcon(g, x, y, s, color = '#ffffff') {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x - s * 0.18, y - s * 0.16, s * 0.2, 0, Math.PI * 2);
  g.arc(x + s * 0.24, y - s * 0.2, s * 0.16, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(x - s * 0.18, y + s * 0.32, s * 0.36, s * 0.22, 0, Math.PI, 0);
  g.ellipse(x + s * 0.26, y + s * 0.24, s * 0.28, s * 0.18, 0, Math.PI, 0);
  g.fill();
  g.restore();
}
function linkIcon(g, x, y, s, color = '#c9c0b8') {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = s * 0.14;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - s * 0.3, y + s * 0.3);
  g.lineTo(x + s * 0.32, y - s * 0.32);
  g.moveTo(x - s * 0.02, y - s * 0.34);
  g.lineTo(x + s * 0.34, y - s * 0.34);
  g.lineTo(x + s * 0.34, y + s * 0.02);
  g.stroke();
  g.restore();
}
function dcButton(g, x, y, label, icon, { pulse = 0 } = {}) {
  g.font = UI(700, 17);
  const tw = g.measureText(label).width;
  const w = tw + 92;
  const h = 40;
  if (pulse > 0.01) {
    g.save();
    g.shadowColor = `rgba(255,170,70,${pulse})`;
    g.shadowBlur = 26 * pulse;
    E.roundRect(g, x, y, w, h, 7);
    g.fillStyle = '#3d352e';
    g.fill();
    g.restore();
  }
  E.roundRect(g, x, y, w, h, 7);
  g.fillStyle = pulse > 0.01 ? `rgb(${Math.round(61 + 120 * pulse)},${Math.round(53 + 60 * pulse)},${Math.round(46 + 10 * pulse)})` : '#3d352e';
  g.fill();
  if (icon === 'group') groupIcon(g, x + 26, y + 19, 20);
  else emoji(g, '🔗', x + 14, y + 27, 18, { shadow: false });
  g.fillStyle = '#ffffff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.font = UI(700, 17);
  g.fillText(label, x + 46, y + 26);
  linkIcon(g, x + w - 24, y + 20, 16);
}
function divider(g, x, y, w) {
  g.fillStyle = 'rgba(255,255,255,.1)';
  g.fillRect(x, y, w, 2);
}
/** A line that appears: alpha and a small rise, k = 0…1. */
function appear(g, k, fn) {
  if (k <= 0) return;
  g.save();
  g.globalAlpha *= clamp(k);
  g.translate(0, (1 - ease.outCubic(clamp(k))) * 10);
  fn();
  g.restore();
}

/**
 * Draws the window. s: { grow: the new channel's row 0…1, glow: its highlight 0…1, sel: 'coop' | 'partner' | 'ann',
 * card: 0…5 parts of the partner card shown, btn: the button's pulse 0…1, ann: 0…5 parts of the announcement }.
 */
function drawDiscord(g, s, mark, avatar, banner) {
  g.save();
  g.setTransform(DC.k, 0, 0, DC.k, 0, 0);
  g.clearRect(0, 0, DC.w, DC.h);
  // window: the film's warm near-black, the sidebar a shade darker
  const bg = g.createLinearGradient(0, 0, 0, DC.h);
  bg.addColorStop(0, '#1b1511');
  bg.addColorStop(1, '#130f0c');
  g.fillStyle = bg;
  g.fillRect(0, 0, DC.w, DC.h);
  g.fillStyle = '#0e0b09';
  g.fillRect(0, 0, DC.w, 64);
  const hh = s.sel === 'ann' ? DC.h : DC.hp;
  g.fillStyle = '#120e0b';
  g.fillRect(0, 64, 300, hh - 64);
  discordMark(g, mark, 40, 33, 38, { color: '#8f9bff', edge: false });
  g.fillStyle = '#ffffff';
  g.font = UI(800, 22);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText('🎄 Hammer Launcher', 76, 41);
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.fillRect(0, 63, DC.w, 1);
  g.fillRect(299, 64, 1, hh - 64);
  // the channel list
  let y = 102;
  for (const it of SIDEBAR) {
    if (it.cat) {
      y += it === SIDEBAR[0] ? 0 : 16;
      g.font = UI(800, 14);
      g.fillStyle = it.key === 'cat' ? '#e8c9a8' : '#8a8077';
      if ('letterSpacing' in g) g.letterSpacing = '0.5px';
      g.fillText(it.cat, 18, y);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
      y += 30;
      continue;
    }
    const k = it.isNew ? ease.outBack(clamp(s.grow), 1.4) : 1;
    const rh = 42 * clamp(it.isNew ? s.grow * 1.6 : 1);
    if (rh < 0.5) continue;
    g.save();
    g.beginPath();
    g.rect(0, y - 6, 300, rh + 2);
    g.clip();
    const sel = s.sel === it.key;
    if (it.isNew && s.glow > 0.01) {
      E.roundRect(g, 10, y - 4, 280, 38, 7);
      g.fillStyle = `rgba(255,154,60,${0.32 * s.glow})`;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = `rgba(255,190,110,${0.9 * s.glow})`;
      g.stroke();
    } else if (sel) {
      E.roundRect(g, 10, y - 4, 280, 38, 7);
      g.fillStyle = 'rgba(255,255,255,.1)';
      g.fill();
    }
    g.translate(it.isNew ? (1 - k) * -60 : 0, 0);
    g.font = UI(500, 24);
    g.fillStyle = sel ? '#e9e2db' : '#7d746c';
    g.fillText('#', 22, y + 24);
    g.font = UI(600, 19);
    g.fillStyle = sel || (it.isNew && s.glow > 0.3) ? '#ffffff' : '#a69c93';
    g.fillText(it.ch, 46, y + 23);
    if (it.isNew && s.glow > 0.01) {
      g.font = UI(800, 11);
      E.roundRect(g, 232, y + 6, 48, 20, 10);
      g.fillStyle = `rgba(255,120,40,${s.glow})`;
      g.fill();
      g.fillStyle = `rgba(255,255,255,${s.glow})`;
      g.fillText('NOWY', 240, y + 20);
    }
    g.restore();
    y += rh;
  }
  // the channel's header
  const chName = { coop: CH.coop, partner: CH.partner, ann: CH.ann }[s.sel];
  g.font = UI(500, 26);
  g.fillStyle = '#8a8077';
  g.fillText('#', 326, 108);
  g.font = UI(700, 20);
  g.fillStyle = '#ffffff';
  g.fillText(chName, 352, 106);
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.fillRect(300, 128, DC.w - 300, 1);
  // the message: the bot's avatar and name
  const msg = () => {
    g.save();
    g.beginPath();
    g.arc(342, 174, 24, 0, Math.PI * 2);
    g.clip();
    g.drawImage(avatar, 318, 150, 48, 48);
    g.restore();
    g.font = UI(700, 19);
    g.fillStyle = '#ffb86a';
    g.fillText('Hammer Launcher', 380, 166);
    const nw = g.measureText('Hammer Launcher').width;
    E.roundRect(g, 380 + nw + 8, 151, 38, 18, 4);
    g.fillStyle = '#5865f2';
    g.fill();
    g.font = UI(800, 11);
    g.fillStyle = '#ffffff';
    g.fillText('BOT', 380 + nw + 15, 164);
    g.font = UI(500, 14);
    g.fillStyle = '#8a8077';
    g.fillText('dziś o 18:30', 380 + nw + 56, 165);
  };
  const box = (top, bottom) => {
    E.roundRect(g, 380, top, 590, bottom - top, 8);
    g.fillStyle = '#211a15';
    g.fill();
    g.fillStyle = '#ff9f43';
    E.roundRect(g, 380, top, 5, bottom - top, [8, 0, 0, 8]);
    g.fill();
  };
  const X0 = 404;
  const TW = 545;
  if (s.sel === 'coop') {
    msg();
    box(188, 560);
    g.font = HEAD(900, 30);
    g.fillStyle = '#ffffff';
    g.fillText(`🤝 ${TEXT.coopHead}`, X0, 232);
    g.font = UI(500, 18);
    let yy = 266;
    for (const l of wrap(g, TEXT.coop, TW)) {
      g.fillStyle = '#ddd5cd';
      g.fillText(l, X0, yy);
      yy += 26;
    }
    divider(g, X0, yy - 6, TW);
    g.font = HEAD(800, 21);
    g.fillStyle = '#ffffff';
    g.fillText('✏️ Jak zostać partnerem?', X0, yy + 30);
    g.fillStyle = '#4a423b';
    g.fillRect(X0, yy + 46, 4, 60);
    g.font = UI(500, 17);
    g.fillStyle = '#ddd5cd';
    g.fillText('1. Napisz do nas – … ticketem 🤝 Partnerstwo', X0 + 16, yy + 66);
    g.fillText('2. Opowiedz o swoim serwerze …', X0 + 16, yy + 94);
  } else if (s.sel === 'partner') {
    if (s.card > 0) {
      msg();
      // the container grows with the parts
      const parts = s.card;
      const bottom = lerp(230, 560, clamp(parts / 5));
      box(188, bottom);
      g.save();
      g.beginPath();
      g.rect(380, 188, 590, bottom - 188);
      g.clip();
      appear(g, parts, () => {
        g.font = HEAD(900, 34);
        g.fillStyle = '#ffffff';
        g.fillText('🤝 Twój Serwer', X0, 236);
      });
      let yy = 274;
      appear(g, parts - 1, () => {
        g.font = UI(500, 19);
        g.fillStyle = '#e8e1da';
        for (const l of wrap(g, TEXT.desc, TW)) {
          g.fillText(l, X0, yy);
          yy += 27;
        }
      });
      yy = 274 + 27 * 3;
      appear(g, parts - 2, () => {
        divider(g, X0, yy - 8, TW);
        g.fillStyle = '#4a423b';
        g.fillRect(X0, yy + 8, 4, 28);
        richText(g, [['🎮 ', UI(500, 19), '#ffffff'], ['Serwer Minecraft:', UI(800, 19), '#ffffff'], [' ', UI(500, 19), '#fff'], ['mc.twojserwer.pl', MONO(17), '#ffd9a8', 'code']], X0 + 16, yy + 30, TW, 27);
        g.font = UI(500, 15);
        g.fillStyle = '#9a9088';
        let y2 = yy + 66;
        for (const l of wrap(g, TEXT.inLauncher, TW)) {
          g.fillText(l, X0, y2);
          y2 += 21;
        }
      });
      yy += 112;
      appear(g, parts - 3, () => {
        divider(g, X0, yy - 4, TW);
        g.font = UI(500, 15);
        g.fillStyle = '#9a9088';
        g.fillText(TEXT.since, X0, yy + 24);
      });
      appear(g, parts - 4, () => dcButton(g, X0, yy + 44, 'Dołącz do serwera', 'group', { pulse: s.btn }));
      g.restore();
    }
  } else if (s.sel === 'ann') {
    msg();
    const parts = s.ann;
    const bottom = lerp(230, 818, clamp(parts / 5));
    box(188, bottom);
    g.save();
    g.beginPath();
    g.rect(380, 188, 590, bottom - 188);
    g.clip();
    appear(g, parts, () => g.drawImage(banner, X0, 204, TW, (TW * 400) / 1080));
    let yy = 204 + (TW * 400) / 1080 + 44;
    appear(g, parts - 1, () => {
      g.font = HEAD(900, 27);
      g.fillStyle = '#ffffff';
      g.fillText(`🤝 ${TEXT.annTitle}`, X0, yy);
      richText(g, [[TEXT.annLead[0], UI(500, 18), '#e8e1da'], [TEXT.annLead[1], UI(800, 18), '#ffffff'], [TEXT.annLead[2], UI(500, 18), '#e8e1da']], X0, yy + 36, TW, 26);
    });
    yy += 100;
    appear(g, parts - 2, () => {
      g.fillStyle = '#4a423b';
      g.fillRect(X0, yy - 18, 4, 186);
      g.font = UI(500, 18);
      let y2 = yy;
      for (const l of wrap(g, TEXT.desc, TW - 20)) {
        g.fillStyle = '#e8e1da';
        g.fillText(l, X0 + 16, y2);
        y2 += 26;
      }
      y2 += 8;
      g.save();
      groupIcon(g, X0 + 26, y2 - 7, 18, '#e8e1da');
      g.restore();
      richText(g, [['Ich serwer Discord:', UI(500, 18), '#e8e1da'], [' ', UI(500, 18), '#fff'], [`#${CH.partner}`, UI(600, 18), '#c9cdff', 'mention']], X0 + 44, y2, TW - 40, 26);
      richText(g, [['🎮 Serwer Minecraft:', UI(500, 18), '#e8e1da'], [' ', UI(500, 18), '#fff'], ['mc.twojserwer.pl', MONO(16), '#ffd9a8', 'code'], [TEXT.annMc, UI(500, 18), '#e8e1da']], X0 + 16, y2 + 28, TW - 20, 26);
    });
    yy += 196;
    appear(g, parts - 3, () => {
      divider(g, X0, yy, TW);
      g.font = UI(500, 15);
      g.fillStyle = '#9a9088';
      g.fillText('📢 Ogłoszenie · Hammer Launcher', X0, yy + 28);
    });
    appear(g, parts - 4, () => dcButton(g, X0, yy + 46, 'Dołącz do serwera', 'link'));
    g.restore();
  }
  // a read-only channel: no typing
  E.roundRect(g, 326, hh - 74, DC.w - 352, 48, 9);
  g.fillStyle = '#1f1914';
  g.fill();
  g.font = UI(500, 15);
  g.fillStyle = '#7d746c';
  g.fillText('Nie masz uprawnień do wysyłania wiadomości na tym kanale.', 346, hh - 44);
  g.restore();
}
let dcAssets = null;
async function discordAssets() {
  if (!dcAssets) dcAssets = { mark: await getDiscord(), avatar: await E.img('/assets/img9/avatar.png'), banner: await E.img('/assets/img9/banner-announcements.png') };
  return dcAssets;
}
/** The window's picture for frame f (two canvases in turn, so the texture is uploaded again every frame). */
async function discordPicture(state) {
  const a = await discordAssets();
  dcTurn = 1 - dcTurn;
  const c = dcPics[dcTurn];
  drawDiscord(c.getContext('2d'), state, a.mark, a.avatar, a.banner);
  return c;
}
let dcStaticDone = false;
async function discordStatic() {
  if (!dcStaticDone) {
    const a = await discordAssets();
    drawDiscord(dcStatic.getContext('2d'), { grow: 1, glow: 0, sel: 'partner', card: 5, btn: 0, ann: 0 }, a.mark, a.avatar, a.banner);
    dcStaticDone = true;
  }
  return dcStatic;
}
const DC_CARD_CROP = [380 * DC.k, 140 * DC.k, 590 * DC.k, 430 * DC.k];

// ───────────────────────────── the hook: „MASZ SERWER?” on glass, the hammer smashes it ─────────────────────────────
const IMPACT = [540, 1010];
const glass = E.makeGlass({ impact: IMPACT, seed: 29, rays: 17 });
let glassPicture = null;
/** The glass pane: the Serwery page frozen, grey, frosted (nothing readable), with the question on it. Made once. */
async function getGlass() {
  if (glassPicture) return glassPicture;
  const c = E.canvas();
  const ctx = c.getContext('2d');
  const image = await uiFrame('serwery9', 0);
  ctx.filter = 'grayscale(1) brightness(0.55) contrast(0.8) blur(11px)';
  const [sx, sy, sw, sh] = [520, 80, 1980, 1500];
  const s = Math.max(W / sw, H / sh) * 1.05;
  ctx.drawImage(image, sx, sy, sw, sh, (W - sw * s) * 0.3, (H - sh * s) * 0.5, sw * s, sh * s);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(30,38,58,0.34)';
  ctx.fillRect(0, 0, W, H);
  const edge = ctx.createRadialGradient(W / 2, H * 0.5, H * 0.3, W / 2, H * 0.5, H * 0.75);
  edge.addColorStop(0, 'rgba(6,8,14,0)');
  edge.addColorStop(1, 'rgba(6,8,14,0.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
  const px8 = ctx.getImageData(0, 0, W, H);
  const R = E.rng(77);
  for (let i = 0; i < px8.data.length; i += 4) {
    const n = (R() - 0.5) * 7;
    px8.data[i] += n;
    px8.data[i + 1] += n;
    px8.data[i + 2] += n;
  }
  ctx.putImageData(px8, 0, 0);
  hookQuestion(ctx);
  glassPicture = c;
  return c;
}
function hookQuestion(ctx, alpha = 1) {
  type(ctx, 'MASZ', SAFE.cx, 470, { size: 210, maxWidth: 820, fill: '#e4e8f0', alpha, lineWidth: 24, rot: -0.03 });
  type(ctx, 'SERWER?', SAFE.cx, 676, { size: 210, maxWidth: 820, fill: '#e4e8f0', alpha, lineWidth: 24, rot: -0.03 });
}

/** The swing: the hammer comes down from the upper right, away from the camera, into the glass at frame 27. */
function hookHammer(ft) {
  const pivot = px(IMPACT[0] + 470, IMPACT[1] + 440, 120);
  let rz;
  let rx;
  let ry = -28;
  let off = [0, 0, 0];
  if (ft <= HIT1) {
    const u = Math.max(0, ft / HIT1) ** 2.3;
    rz = lerp(-22, 52, u);
    rx = lerp(44, -22, u);
    ry = lerp(-40, -26, u);
  } else if (ft <= HIT1 + 5) {
    const v = ease.outCubic((ft - HIT1) / 5);
    rz = 52 - 10 * v;
    rx = -22 + 22 * v;
  } else {
    const w = ease.inCubic(clamp((ft - HIT1 - 5) / 13));
    rz = 42 - 80 * w;
    rx = 0 + 34 * w;
    off = [900 * w, -620 * w, 700 * w];
  }
  E.setHammer({ pos: pivot.add(new THREE.Vector3(...off)), rot: [rx, ry, rz], voxel: 47, pivot: 14, heat: 0.75 * hit(ft, HIT1, 3), rim: 0.6 });
}

let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));

/** One of the three places: its icon and its words, sliding in from the left at f0 (left-aligned at x). */
async function placeRow(ctx, kind, str, x, y, f, f0, { size = 64, maxWidth = 660, fill = WHITE } = {}) {
  if (f < f0) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  const a = clamp((f - f0 + 1) / 2);
  ctx.save();
  ctx.translate((1 - e) * -120, 0);
  ctx.globalAlpha = a;
  const ix = x + 46;
  const iy = y - size * 0.36;
  const k = lerp(1.8, 1, ease.outBack(prog(f, f0, f0 + 9), 2.2));
  ctx.save();
  ctx.translate(ix, iy);
  ctx.scale(k, k);
  if (kind === 'launcher') {
    glowAt(ctx, 0, 0, 80, '255,150,60', 0.5);
    ctx.drawImage(await logo(), -46, -46, 92, 92);
  } else if (kind === 'discord') {
    glowAt(ctx, 0, 0, 80, '110,120,255', 0.55);
    discordMark(ctx, await getDiscord(), 0, 0, 84, { color: '#8f9bff' });
  } else {
    glowAt(ctx, 0, 0, 80, '255,150,60', 0.5);
    globeIcon(ctx, 0, 0, 38);
  }
  ctx.restore();
  ctx.restore();
  type(ctx, str, x + 108 + (1 - e) * -120, y, { size, maxWidth: maxWidth - 108, fill, align: 'left', alpha: a, lineWidth: size * 0.15, skew: -0.06 });
  ring(ctx, ix, iy, f, f0, { r0: 30, r1: 120, frames: 12 });
}

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  if (t >= 0) {
    darkStage(ctx, f, { at: [540, 900], power: 0.9 + 1.2 * hit(f, HIT1, 14) });
    speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.45 * clamp(t / 8) * (1 - 0.6 * prog(f, HIT1 + 30, BAR)), n: 46, inner: 420 });
    snow(ctx, f, { n: 60, seed: 5, alpha: 0.6, burst: { f: HIT1, x: IMPACT[0], y: IMPACT[1] } });
    embers(ctx, f, { n: 30, seed: 3, alpha: 0.7 });
  }
  const pane = await getGlass();
  E.hideAll3d();
  glass.set(pane, t / 60, {});
  E.draw3d(ctx, { samples: f < HIT1 + 26 ? 7 : 1, shutter: 0.75, setup: (dt) => {
    hookHammer(f + dt);
    glass.set(pane, (t + dt) / 60, {});
  } });
  if (t >= 0) {
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 120, power: 1.6, life: 30, seed: 2 });
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 60, power: 0.9, life: 44, seed: 9, color: '255,255,255' });
    scrim(ctx, 160, 820, 0.45 * clamp(t / 4));
    stickerIn(ctx, 'ROBIMY PARTNERSTWA 🤝', SAFE.cx, 380, f, HIT1 + 2, { size: 58, rot: -0.06, maxWidth: 800 });
    slam(ctx, 'TWÓJ SERWER', SAFE.cx, 600, f, HIT1 + 4, { size: 150, maxWidth: 820, fill: YELLOW, from: 3, frames: 6, rot: -0.03, lineWidth: 20 });
    await placeRow(ctx, 'launcher', 'W LAUNCHERZE', 140, 770, f, ROWS[0], { size: 72 });
    await placeRow(ctx, 'discord', 'NA DISCORDZIE', 140, 900, f, ROWS[1], { size: 72 });
    await placeRow(ctx, 'web', 'I NA STRONIE', 140, 1030, f, ROWS[2], { size: 72, fill: YELLOW });
  }
  p.sat = 1.16;
  p.contrast = 1.06;
}

// ───────────────────────────── 1 · the launcher ─────────────────────────────
// graj9: the home screen, „Polecane serwery” strip; the pointer clicks „Graj” at take frame 43 → film frame 216
async function shotGraj(ctx, f, p) {
  const lf = f - S.launcher;
  darkStage(ctx, f, { at: [540, 1000], power: 0.7 });
  snow(ctx, f, { n: 36, seed: 11, alpha: 0.45 });
  E.hideAll3d();
  const image = await uiFrame('graj9', f - (CLICK_GRAJ - 43));
  const enter = ease.outExpo(prog(lf, 0, 12));
  floatWin(win, image, f, lf, {
    crop: GRAJ_CROP,
    z: -600 * (1 - enter),
    sweepAt: 2,
    cam: [
      { t: 0, w: 980, rot: [12, -18, 3], poi: [0.5, 0.26], at: [540, 1040] },
      { t: 12, w: 1080, rot: [9, -10, 1], poi: [0.5, 0.3], at: [540, 1060], ease: ease.outExpo },
      { t: 27, w: 1160, rot: [8, -7, 1], poi: [0.5, 0.42], at: [540, 1040] },
      { t: 54, w: 1850, rot: [6, 6, -1], poi: [0.29, 0.905], at: [540, 1150], ease: ease.inOut },
      { t: 104, w: 1950, rot: [5, 8, -1], poi: [0.3, 0.91], at: [540, 1150] },
      { t: 124, w: 1320, rot: [7, 4, 0], poi: [0.39, 0.52], at: [540, 1040], ease: ease.inOut },
      { t: 162, w: 1380, rot: [6, 2, 0], poi: [0.385, 0.5], at: [540, 1040] },
    ],
  });
  E.draw3d(ctx, {});
  ring(ctx, 540, 1150, f, CLICK_GRAJ, { r0: 30, r1: 190, frames: 16, width: 12 });
  embers(ctx, f + 300, { n: 7, seed: 12, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 700, 0.78);
  sectionHead(ctx, 1, 'W LAUNCHERZE', f, S.launcher);
  slam(ctx, 'POLECANE SERWERY', SAFE.cx, 520, f, S.launcher + BEAT, { size: 110, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 16, out: CLICK_GRAJ + 10 });
  // „TWÓJ SERWER” with an arrow to the tile in the strip (the camera holds its „Graj” at (540, 1150))
  if (f >= S.launcher + 2 * BEAT && f < CLICK_GRAJ + 6) {
    const o = 1 - prog(f, CLICK_GRAJ, CLICK_GRAJ + 6);
    stickerIn(ctx, 'TWÓJ SERWER', 380, 860, f, S.launcher + 2 * BEAT, { size: 58, rot: -0.08, alpha: o });
    ctx.save();
    ctx.globalAlpha = o;
    arrowTo(ctx, 330, 918, 230, 1092, prog(f, S.launcher + 2 * BEAT + 3, S.launcher + 2 * BEAT + 12), { bend: 0.3 });
    ctx.restore();
  }
  slam(ctx, 'GRACZE DODAJĄ GO', SAFE.cx, 500, f, CLICK_GRAJ + BEAT, { size: 112, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 16 });
  slam(ctx, 'W DWA KLIKNIĘCIA', SAFE.cx, 630, f, CLICK_GRAJ + BEAT + 7, { size: 96, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// the name and the description inside the tile (take pixels): the part a partner writes himself
const TILE_TEXT = [680, 1176, 806, 150];
const markPics = [E.canvas(2560, 1600), E.canvas(2560, 1600)];
let markTurn = 0;
/** The take frame with an orange frame drawing itself round the tile's name and description (it moves with the footage). */
function markTile(image, u, alpha) {
  const g = markPics[(markTurn = 1 - markTurn)].getContext('2d');
  g.globalAlpha = 1;
  g.drawImage(image, 0, 0);
  const [x, y, w, h] = TILE_TEXT;
  const len = 2 * (w + h);
  g.save();
  g.globalAlpha = alpha;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.setLineDash([len * u, len]);
  E.roundRect(g, x, y, w, h, 22);
  g.shadowColor = 'rgba(255,150,40,.9)';
  g.shadowBlur = 34;
  g.lineWidth = 16;
  g.strokeStyle = '#1a1006';
  g.stroke();
  g.shadowBlur = 0;
  g.lineWidth = 9;
  g.strokeStyle = '#ffb24a';
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = alpha * 0.12 * clamp(u * 2);
  g.fillStyle = '#ffb24a';
  g.fill();
  g.restore();
  return g.canvas;
}

// serwery9: the Serwery page, „Polecane serwery · wybiera Hammer Launcher”; „Dodaj” at take frame 69 → film frame 351
async function shotSerwery(ctx, f, p) {
  const lf = f - S.serwery;
  darkStage(ctx, f, { at: [540, 1000], power: 0.75 });
  snow(ctx, f, { n: 36, seed: 13, alpha: 0.45 });
  E.hideAll3d();
  let image = await uiFrame('serwery9', f - (CLICK_DODAJ - 69));
  const marking = f >= S.serwery + BEAT && f < CLICK_DODAJ;
  const markAlpha = 1 - prog(f, CLICK_DODAJ - 6, CLICK_DODAJ);
  if (marking) image = markTile(image, ease.inOut(prog(f, S.serwery + BEAT + 2, S.serwery + BEAT + 13)), markAlpha);
  floatWin(win, image, f, lf, {
    crop: SERW_CROP,
    sweepAt: 3,
    cam: [
      { t: 0, w: 1500, rot: [10, 16, -2], poi: [0.3, 0.42], at: [540, 1030] },
      { t: 10, w: 1950, rot: [7, 8, -1], poi: [0.265, 0.5], at: [540, 1030], ease: ease.outExpo },
      { t: 54, w: 2050, rot: [6, 4, 0], poi: [0.3, 0.58], at: [540, 1040] },
      { t: 81, w: 2150, rot: [6, -2, 0], poi: [0.35, 0.68], at: [540, 1050], ease: ease.inOut },
      { t: 104, w: 2150, rot: [6, -4, 0], poi: [0.36, 0.68], at: [540, 1050] },
      { t: 135, w: 1250, rot: [8, -10, 1], poi: [0.55, 0.62], at: [540, 1050], ease: ease.inOut },
      { t: 162, w: 1200, rot: [8, -12, 1], poi: [0.56, 0.62], at: [540, 1050] },
    ],
  });
  E.draw3d(ctx, {});
  ring(ctx, 540, 1050, f, CLICK_DODAJ, { r0: 30, r1: 190, frames: 16, width: 12 });
  embers(ctx, f + 300, { n: 7, seed: 14, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 700, 0.78);
  slam(ctx, 'TAK BĘDZIE WYGLĄDAŁ', SAFE.cx, 380, f, S.serwery, { size: 96, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 14 });
  slam(ctx, 'TWÓJ SERWER', SAFE.cx, 540, f, S.serwery + 7, { size: 140, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 19 });
  // the tag „partner” and the description: the viewer's own words go here
  if (marking) stickerIn(ctx, 'TWOJA NAZWA I OPIS ✍️', 470, 1290, f, S.serwery + BEAT, { size: 46, rot: 0.04, alpha: markAlpha, maxWidth: 680 });
  captionArrow(ctx, '„Dodaj” → serwer na liście gracza', SAFE.low, 1290, f, CLICK_DODAJ + 8, { size: 34 });
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// ───────────────────────────── 2 · Discord (drawn) ─────────────────────────────
async function shotDiscord(ctx, f, p) {
  const lf = f - S.discord;
  darkStage(ctx, f, { at: [540, 1000], power: 0.8, tint: '120,110,255' });
  glowAt(ctx, 540, 1100, 900, '255,140,50', 0.25);
  snow(ctx, f, { n: 30, seed: 21, alpha: 0.4 });
  E.hideAll3d();
  const announce = f >= S.announce;
  const state = {
    grow: prog(f, NEW_CH - 2, NEW_CH + 8),
    glow: f < CARD[0] ? clamp((f - NEW_CH) / 4) : 1 - prog(f, CARD[0], CARD[0] + 30),
    sel: announce ? 'ann' : f >= CARD[0] - 2 ? 'partner' : 'coop',
    card: CARD.reduce((n, c, i) => (f >= c ? i + 1 + clamp((f - c) / 6) - 1 : n), 0),
    btn: hit(f, BUTTON, 18) * (f >= BUTTON ? 1 : 0),
    ann: [0, 1, 2, 3, 4].reduce((n, i) => {
      const c = S.announce + 4 + Math.round(i * S16);
      return f >= c ? i + clamp((f - c) / 6) : n;
    }, 0),
  };
  const pic = await discordPicture(state);
  const enter = ease.outExpo(prog(lf, 0, 12));
  const camPartner = [
    { t: 0, w: 1300, rot: [12, 18, -3], poi: [0.16, 0.5], at: [540, 1060] },
    { t: 12, w: 1600, rot: [8, 10, -1], poi: [0.15, 0.56], at: [540, 1040], ease: ease.outExpo },
    { t: 27, w: 1700, rot: [7, 8, -1], poi: [0.15, 0.63], at: [540, 1040] },
    { t: 50, w: 1720, rot: [7, 6, -1], poi: [0.15, 0.64], at: [540, 1040] },
    { t: 66, w: 1400, rot: [7, -6, 1], poi: [0.66, 0.52], at: [540, 1060], ease: ease.inOut },
    { t: 108, w: 1450, rot: [6, -8, 1], poi: [0.66, 0.55], at: [540, 1060] },
    { t: 162, w: 1650, rot: [6, -6, 0], poi: [0.57, 0.76], at: [540, 1060], ease: ease.inOut },
    { t: 216, w: 1600, rot: [7, -4, 0], poi: [0.6, 0.72], at: [540, 1060] },
  ];
  const camAnn = [
    { t: 0, w: 1250, rot: [10, 14, -2], poi: [0.6, 0.38], at: [540, 1080] },
    { t: 10, w: 1500, rot: [7, 8, -1], poi: [0.66, 0.42], at: [540, 1060], ease: ease.outExpo },
    { t: 54, w: 1550, rot: [6, 4, 0], poi: [0.66, 0.58], at: [540, 1060], ease: ease.inOut },
    { t: 108, w: 1300, rot: [8, -6, 1], poi: [0.6, 0.6], at: [540, 1030], ease: ease.inOut },
  ];
  floatWin(win, pic, f, announce ? f - S.announce : lf, {
    crop: [0, 0, DC.w * DC.k, (announce ? DC.h : DC.hp) * DC.k],
    alpha: 1 - 0.45 * prog(f, ROLE + 2, ROLE + 10),
    z: -600 * (1 - enter),
    glowColor: '#7a84ff',
    sweepAt: announce ? 2 : 4,
    cam: announce ? camAnn : camPartner,
  });
  E.draw3d(ctx, {});
  if (f >= BUTTON && !announce) ring(ctx, 540, 1060, f, BUTTON, { r0: 40, r1: 220, frames: 18, width: 12 });
  embers(ctx, f + 300, { n: 7, seed: 22, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 700, 0.8);
  sectionHead(ctx, 2, 'NA DISCORDZIE', f, S.discord);
  slam(ctx, 'WŁASNY KANAŁ', SAFE.cx, 520, f, NEW_CH, { size: 130, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 18, out: 5 * BAR });
  slam(ctx, 'Z TWOJĄ KARTĄ', SAFE.cx, 520, f, 5 * BAR, { size: 130, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 18, out: S.announce });
  if (f >= BUTTON && f < S.announce) caption(ctx, 'i przyciskiem „Dołącz do serwera”', SAFE.low, 1300, f, BUTTON + 4, { size: 34, out: S.announce });
  if (announce) {
    slamRow(ctx, [['OGŁOSZENIE', YELLOW], ['NA #', YELLOW], ['📢', 'emoji']], SAFE.cx, 520, f, S.announce, { size: 110, maxWidth: 820, align: 'center', out: ROLE, gap: 0.22 });
    slamRow(ctx, [['RANGA', WHITE], ['🤝', 'emoji'], ['PARTNER', YELLOW]], SAFE.cx, 520, f, ROLE, { size: 120, maxWidth: 820, align: 'center' });
    if (f >= ROLE) {
      const e = ease.outBack(prog(f, ROLE + 3, ROLE + 13), 2);
      if (f >= ROLE + 3) {
        glowAt(ctx, SAFE.low, 1180, 420, '74,222,128', 0.35 * hit(f, ROLE + 3, 20));
        rolePill(ctx, SAFE.low, 1180, 66, { scale: e * (1 + 0.02 * Math.sin((f - ROLE) * 0.2)), glow: 0.6 + 0.4 * hit(f, ROLE + 3, 10), rot: -0.05 });
        sparks(ctx, f, ROLE + 3, SAFE.low, 1180, { n: 60, power: 1, life: 30, seed: 7, color: '140,255,180' });
        ring(ctx, SAFE.low, 1180, f, ROLE + 3, { r0: 60, r1: 330, frames: 18, color: '120,255,170', width: 12 });
      }
    }
  }
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// ───────────────────────────── 3 · the website ─────────────────────────────
// partnerzy9 (desktop, the nav with „Partnerzy”) for half a bar, then partnerzy9m (390 px phone): „Kopiuj IP” at take
// frame 37 → film frame 864, „Skopiowano!” and the page's own toast follow
async function shotSite(ctx, f, p) {
  const lf = f - S.site;
  darkStage(ctx, f, { at: [540, 1000], power: 0.8 });
  snow(ctx, f, { n: 40, seed: 31, alpha: 0.5 });
  E.hideAll3d();
  if (f < S.phone) {
    const image = await uiFrame('partnerzy9', lf);
    const enter = ease.outExpo(prog(lf, 0, 10));
    floatWin(win, image, f, lf, {
      crop: SITE_CROP,
      z: -500 * (1 - enter),
      sweepAt: 2,
      cam: [
        { t: 0, w: 2400, rot: [10, -16, 2], poi: [0.52, 0.05], at: [540, 900] },
        { t: 10, w: 2600, rot: [7, -8, 1], poi: [0.53, 0.06], at: [540, 900], ease: ease.outExpo },
        { t: 27, w: 2700, rot: [6, -4, 0], poi: [0.52, 0.12], at: [540, 930] },
        { t: 54, w: 1800, rot: [7, 4, -1], poi: [0.4, 0.4], at: [540, 1000], ease: ease.inOut },
      ],
    });
  } else {
    const t = f - S.phone;
    const image = await uiFrame('partnerzy9m', f - (CLICK_COPY - 37));
    floatWin(win, image, f, t, {
      crop: PHONE_CROP,
      sweepAt: 3,
      cam: [
        { t: 0, w: 640, rot: [10, 20, -4], poi: [0.5, 0.5], at: [540, 1180] },
        { t: 10, w: 760, rot: [7, 12, -2], poi: [0.5, 0.55], at: [540, 1120], ease: ease.outExpo },
        { t: 40, w: 1150, rot: [6, 4, -1], poi: [0.66, 0.671], at: [540, 1080], ease: ease.inOut },
        { t: 64, w: 1250, rot: [5, 2, 0], poi: [0.7, 0.691], at: [540, 1080] },
        { t: 100, w: 1050, rot: [6, -6, 1], poi: [0.5, 0.831], at: [540, 1130], ease: ease.inOut },
        { t: 162, w: 980, rot: [7, -9, 1], poi: [0.5, 0.831], at: [540, 1130] },
      ],
    });
  }
  E.draw3d(ctx, {});
  ring(ctx, 540, 1080, f, CLICK_COPY, { r0: 30, r1: 190, frames: 16, width: 12 });
  embers(ctx, f + 300, { n: 7, seed: 32, alpha: 0.5, size: [16, 30], speed: 2.4 });
  if (f < S.phone) scrim(ctx, 160, 760, 0.8);
  else scrim(ctx, 200, lerp(780, 920, prog(f, CLICK_COPY - 10, CLICK_COPY + 20)), lerp(0.9, 0.97, prog(f, CLICK_COPY - 10, CLICK_COPY + 20)));
  sectionHead(ctx, 3, 'NA STRONIE', f, S.site, { out: CLICK_COPY });
  if (f >= URL_HIT && f < CLICK_COPY) {
    const e = ease.outExpo(prog(f, URL_HIT, URL_HIT + 8));
    urlPill(ctx, SAFE.cx, 520, 46, { scale: lerp(2.2, 1, e) * (1 + 0.02 * Math.sin((f - URL_HIT) * 0.2)), alpha: clamp((f - URL_HIT + 1) / 2) * (1 - prog(f, CLICK_COPY - 4, CLICK_COPY)) });
  }
  slam(ctx, 'GRACZE KOPIUJĄ IP', SAFE.cx, 360, f, CLICK_COPY, { size: 110, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 16 });
  slam(ctx, 'I WBIJAJĄ NA SERWER', SAFE.cx, 495, f, CLICK_COPY + BEAT, { size: 104, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// ───────────────────────────── recap: three places lock together, build-up ─────────────────────────────
const RECAP = [
  { f: LOCKS[0], label: 'LAUNCHER', at: [540, 720], w: 780, rot: [8, -12, -2] },
  { f: LOCKS[1], label: 'DISCORD', at: [500, 1000], w: 720, rot: [8, 12, 2] },
  { f: LOCKS[2], label: 'STRONA', at: [520, 1270], w: 700, rot: [8, -10, -1] },
];
async function recapPictures() {
  return [
    { image: await uiFrame('serwery9', 161), crop: TILE_CROP },
    { image: await discordStatic(), crop: DC_CARD_CROP },
    { image: await uiFrame('partnerzy9m', 119), crop: PHONE_CARD },
  ];
}
async function shotRecap(ctx, f, p) {
  const lf = f - S.recap;
  const b = ease.inCubic(prog(f, S.build, S.end));
  darkStage(ctx, f, { at: [540, 900], power: 0.8 + 0.8 * hit(f, S.recap, 18) + 1.2 * b });
  snow(ctx, f, { n: 50, seed: 41, alpha: 0.5, speed: 1 + 2 * b });
  speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.5 * b, n: 50, inner: 380 });
  E.hideAll3d();
  const pics = await recapPictures();
  const wins = [win, win2, win3];
  RECAP.forEach((r, i) => {
    if (f < r.f - 3) return;
    const e = ease.outExpo(prog(f, r.f - 3, r.f + 5));
    const at = [lerp(r.at[0], 540, b), lerp(r.at[1] + 420 * (1 - e), 860, b)];
    const w = lerp(r.w * 1.9, r.w, e) * lerp(1, 0.45, b);
    floatWin(wins[i], pics[i].image, f, 100, {
      crop: pics[i].crop,
      z: -900 * (1 - e) - 300 * b,
      alpha: clamp((f - r.f + 3) / 3) * (1 - 0.7 * b),
      glowColor: i === 1 ? '#7a84ff' : '#ff8a2a',
      glowAlpha: 0.34 + 0.5 * hit(f, r.f, 10),
      cam: [{ t: 0, w, rot: [r.rot[0], r.rot[1] * (1 - b), r.rot[2] + (i - 1) * 6 * b], poi: [0.5, 0.5], at }],
    });
  });
  E.draw3d(ctx, {});
  RECAP.forEach((r, i) => {
    if (f < r.f) return;
    const x0 = (i === 0 ? 540 : r.at[0]) - r.w / 2 + 20;
    const y0 = r.at[1] - 130;
    sparks(ctx, f, r.f, r.at[0], r.at[1], { n: 50, power: 0.9, life: 26, seed: 11 + i });
    ring(ctx, r.at[0], r.at[1], f, r.f, { r0: 60, r1: 380, frames: 16, width: 12 });
    if (b < 0.6) {
      ctx.save();
      ctx.globalAlpha = 1 - b / 0.6;
      okPill(ctx, r.label, Math.max(140, x0), y0, f, r.f + 1, { size: 40, align: 'left', rot: -0.05 });
      ctx.restore();
    }
  });
  embers(ctx, f + 300, { n: 8, seed: 42, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 560, 0.75);
  slam(ctx, 'JEDNO PARTNERSTWO', SAFE.cx, 350, f, S.recap, { size: 100, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 15, out: S.build + 8 });
  slam(ctx, 'TRZY MIEJSCA', SAFE.cx, 490, f, LOCKS[1], { size: 120, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 17, out: S.build + 8 });
  if (f >= S.build) {
    glowAt(ctx, 540, 860, 700, '255,170,80', 0.6 * b);
    slam(ctx, 'TWÓJ SERWER…', SAFE.cx, 520, f, S.build + 8, { size: 130, maxWidth: 820, fill: WHITE, from: 2.2, skew: -0.08, lineWidth: 18, scale: 1 + 0.12 * b });
  }
  p.bloom = 0.34 + 0.3 * b;
  p.contrast = 1.05;
  p.sat = 1.12;
}

// ───────────────────────────── the end card ─────────────────────────────
const TITLE_HIT = [540, 520];
function titleHammer(ft) {
  const t = ft - S.end;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  // after the hit: a bounce, then it drifts down to rest below the card and slowly turns
  const b = ease.outCubic(clamp(t / 10));
  const down = ease.inOut(clamp((t - 6) / 30));
  const rz = lerp(90, 28, down) - 10 * Math.sin(Math.PI * b) * (1 - down);
  const fl = Math.sin(ft * 0.04) * 10;
  const rest = px(870, 1730 + fl, 0);
  E.setHammer({ pos: start.lerp(rest, down), rot: [lerp(0, 14, down), lerp(-24, 30, down) + Math.sin(ft * 0.022) * 24 * down, rz + Math.sin(ft * 0.018) * 5 * down], voxel: lerp(36, 24, down), pivot: 14, heat: 0.8 * hit(ft, S.end, 4), rim: 0.75 });
}

async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [540, 560], power: 0.8 + 0.7 * hit(f, S.end, 16) });
  snow(ctx, f, { n: 70, seed: 31, alpha: 0.6, burst: { f: S.end, x: TITLE_HIT[0], y: TITLE_HIT[1] } });
  embers(ctx, f, { n: 46, seed: 41, alpha: 0.8 });
  shockwave(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1] + 20);
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3 });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  const X = 130;
  stickerIn(ctx, 'ZOSTAŃ PARTNEREM 🤝', SAFE.cx, 300, f, S.end, { size: 58, rot: -0.05, maxWidth: 800 });
  const pulse = 1 + 0.026 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  if (f >= S.end + 1) {
    const e = ease.outExpo(prog(f, S.end + 1, S.end + 7));
    typeRow(ctx, [['TWÓJ SERWER.', WHITE]], SAFE.cx, 480, { size: 132, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp(t / 2), rot: -0.02 });
  }
  if (f >= S.end + 4) {
    const e = ease.outExpo(prog(f, S.end + 4, S.end + 11));
    typeRow(ctx, [['WSZĘDZIE.', YELLOW]], SAFE.cx, 650, { size: 190, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp((t - 3) / 2), rot: -0.02 });
  }
  // a light sweep over the headline now and then
  const sw = ((t - 40) % 150) / 46;
  if (t > 40 && sw > 0 && sw < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-100, W + 500, sw);
    const g = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
    g.addColorStop(0, 'rgba(255,240,200,0)');
    g.addColorStop(0.5, 'rgba(255,240,200,0.17)');
    g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 370, W * 1.8, 320);
    ctx.restore();
  }
  // the three places again (beat 1): icon + word, one line above y 780
  const r0 = END_LINES[0];
  if (f >= r0) {
    const items = [['launcher', 'w launcherze'], ['discord', 'na Discordzie'], ['web', 'na stronie']];
    ctx.save();
    const fs = 34;
    ctx.font = HEAD(800, fs);
    const ws = items.map(([, s]) => ctx.measureText(s).width);
    const gap = 22;
    const iw = 50;
    const total = ws.reduce((a, b) => a + b, 0) + items.length * (iw + 10) + gap * (items.length - 1);
    const kk = Math.min(1, 812 / total);
    ctx.translate(SAFE.cx, 0);
    ctx.scale(kk, kk);
    ctx.translate(-SAFE.cx, 0);
    let x = SAFE.cx - total / 2;
    const y = 742 / kk;
    for (let i = 0; i < items.length; i++) {
      const fi = r0 + i * 4;
      if (f < fi) break;
      const e = ease.outBack(prog(f, fi, fi + 9), 2);
      ctx.save();
      ctx.globalAlpha = clamp((f - fi + 1) / 3);
      ctx.translate(x + iw / 2, y);
      ctx.scale(e, e);
      if (items[i][0] === 'launcher') ctx.drawImage(await logo(), -iw / 2, -iw / 2, iw, iw);
      else if (items[i][0] === 'discord') discordMark(ctx, await getDiscord(), 0, 0, iw * 0.92, { color: '#8f9bff' });
      else globeIcon(ctx, 0, 0, iw * 0.42);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = clamp((f - fi + 1) / 3);
      ctx.font = HEAD(800, fs);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#120b06';
      ctx.strokeText(items[i][1], x + iw + 10, y + 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(items[i][1], x + iw + 10, y + 3);
      ctx.restore();
      x += iw + 10 + ws[i] + gap;
    }
    ctx.restore();
  }
  // Discord: write to us – the ticket 🤝 Partnerstwo (beat 2)
  const d0 = END_LINES[1];
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = X;
    const y = 808 + (1 - e) * 60;
    const w = 680;
    const h = 196;
    ctx.save();
    ctx.globalAlpha = clamp((f - d0) / 5);
    E.roundRect(ctx, x + 6, y + 9, w, h, 32);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, x, y, w, h, 32);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#6673ff');
    g.addColorStop(1, '#4752d8');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.stroke();
    discordMark(ctx, await getDiscord(), x + 72, y + 70, 90, { edge: false });
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = HEAD(800, 34);
    ctx.fillText('Napisz do nas: ticket', x + 140, y + 56);
    ctx.font = HEAD(900, 50);
    ctx.fillText('🤝 Partnerstwo', x + 140, y + 114);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(x + 30, y + 136, w - 60, 3);
    ctx.fillStyle = '#fff';
    ctx.font = HEAD(800, 34);
    const a = 'na Discordzie ';
    ctx.fillText(a, x + 30, y + 178);
    const aw = ctx.measureText(a).width;
    ctx.fillText('👉', x + 30 + aw + 12 * Math.abs(Math.sin(((f - d0) / BEAT) * Math.PI * 0.5)), y + 178);
    ctx.font = HEAD(900, 34);
    ctx.fillText('link w bio', x + 30 + aw + 62, y + 178);
    ctx.restore();
  }
  // the website (beat 3)
  const u0 = END_LINES[2];
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 1030 + (1 - e) * 50;
    const w = 680;
    const h = 156;
    E.roundRect(ctx, X + 6, y + 9, w, h, 32);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, X, y, w, h, 32);
    ctx.fillStyle = 'rgba(20,13,8,.92)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff9a3c';
    ctx.stroke();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = HEAD(800, 32);
    ctx.fillStyle = 'rgba(255,240,225,.85)';
    ctx.fillText('albo', X + 34, y + 64);
    const aw = ctx.measureText('albo ').width;
    ctx.font = HEAD(900, 52);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('hammerclient', X + 34 + aw, y + 66);
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('.com', X + 34 + aw + ctx.measureText('hammerclient').width, y + 66);
    ctx.font = HEAD(800, 34);
    ctx.fillStyle = '#ffffff';
    arrowText(ctx, '→ Kontakt → Współpraca', X + 34, y + 124, 34);
    ctx.restore();
  }
}

/** The last half second: back to the frosted pane with the question, the hammer rises – frame 0 follows without a seam. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop;
  const pane = await getGlass();
  E.hideAll3d();
  glass.set(pane, -1, {});
  E.draw3d(ctx, { samples: 4, shutter: 0.7, setup: (dt) => {
    const k = ease.outCubic(clamp((t + dt) / 30));
    const pivot = px(IMPACT[0] + 470 + 700 * (1 - k), IMPACT[1] + 440 + 500 * (1 - k), 120);
    E.setHammer({ pos: pivot, rot: [lerp(10, 44, k), lerp(-20, -40, k), lerp(40, -22, k)], voxel: 47, pivot: 14, rim: 0.6 });
  } });
  p.sat = 1.16;
  p.contrast = 1.06;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, ...LOCKS.map((f) => ({ f, k: 0.45 })), { f: S.end, k: 1.25 }];
const CUTS = [
  { f: S.launcher, kind: 'whipv', dir: 1 }, { f: S.launcher + BEAT, kind: 'zoom', k: 0.5 }, { f: S.launcher + 2 * BEAT, kind: 'tick' },
  { f: CLICK_GRAJ, kind: 'zoom', k: 0.5 }, { f: CLICK_GRAJ + BEAT, kind: 'zoom', k: 0.5 },
  { f: S.serwery, kind: 'whip', dir: -1 }, { f: S.serwery + BEAT, kind: 'tick' }, { f: CLICK_DODAJ, kind: 'zoom', k: 0.45 },
  { f: S.discord, kind: 'whipv', dir: 1 }, { f: NEW_CH, kind: 'zoom', k: 0.6 }, { f: 5 * BAR, kind: 'zoom', k: 0.5 }, { f: BUTTON, kind: 'tick' },
  { f: S.announce, kind: 'whip', dir: 1 }, { f: ROLE, kind: 'zoom', k: 0.7 },
  { f: S.site, kind: 'whip', dir: -1 }, { f: URL_HIT, kind: 'zoom', k: 0.5 }, { f: S.phone, kind: 'whipv', dir: 1 },
  { f: CLICK_COPY, kind: 'zoom', k: 0.5 }, { f: CLICK_COPY + BEAT, kind: 'zoom', k: 0.4 },
  { f: S.build, kind: 'zoom', k: 0.6 },
  ...END_LINES.map((f, i) => ({ f, kind: i ? 'zoom' : 'tick', k: 0.35 })),
  { f: S.loop, kind: 'whipv', dir: 1 },
];
for (const t of ROWS) CUTS.push({ f: t, kind: 'tick' });
for (const t of CARD) CUTS.push({ f: t, kind: 'tick' });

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
      // the two big hits flash warm orange-white, not pure white: a white frame is a blinding blink on a phone
      // (THREE.Color takes the hex as sRGB and the shader mixes in linear light: #ffe0c0 shows as about #ffbe86)
      if (d >= 0 && d <= 2) p.flashColor = '#ffe0c0';
      p.flash += d === 0 ? 0.36 : d === 1 ? 0.2 : d === 2 ? 0.08 : 0;
    } else {
      p.flash += (d === 0 ? 0.92 : d === 1 ? 0.5 : d === 2 ? 0.2 : 0) * h.k;
    }
  }
  // the build-up rumbles more and more until the big hit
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
  [S.hook, shotHook], [S.launcher, shotGraj], [S.serwery, shotSerwery], [S.discord, shotDiscord], [S.site, shotSite],
  [S.recap, shotRecap], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

/** The big hits' light: a burst from the point of impact, cream in the middle, orange at the edges (with the warm
 *  flash of finishing() it peaks at about Y 160 – bright, but no white frame). */
function hitGlow(ctx, f) {
  for (const [f0, at] of [[HIT1, IMPACT], [S.end, TITLE_HIT]]) {
    const d = f - f0;
    if (d < 0 || d > 2) continue;
    const a = [1, 0.55, 0.22][d];
    const g = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 1500);
    g.addColorStop(0, `rgba(255,244,214,${a})`);
    g.addColorStop(0.18, `rgba(255,196,110,${0.85 * a})`);
    g.addColorStop(0.5, `rgba(255,130,40,${0.55 * a})`);
    g.addColorStop(1, `rgba(150,60,15,${0.35 * a})`);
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
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.48] };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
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

/** The cover (1080×1920; the profile grid shows about y 240–1680, important things inside x 90–990). */
window.renderCover = async () => {
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], grain: 0.008, vig: 0.4, bloom: 0.3, sat: 1.15, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  darkStage(ctx, 30, { at: [540, 1060], power: 1.0 });
  glowAt(ctx, 540, 1040, 620, '255,150,60', 0.42);
  rays(ctx, 30, 540, 1040, { power: 0.8, n: 20, seed: 3 });
  snow(ctx, 40, { n: 80, seed: 5, alpha: 0.8 });
  E.hideAll3d();
  // the launcher's „Polecane serwery” tile with Twój Serwer, big and tilted, the hammer coming down on it
  const tile = await uiFrame('serwery9', 161);
  floatWin(win, tile, 0, 100, { crop: TILE_CROP, glowAlpha: 0.6, cam: [{ t: 0, w: 900, rot: [10, -14, -4], poi: [0.5, 0.5], at: [540, 1050] }] });
  E.draw3d(ctx, { samples: 3, shutter: 0.3, setup: (dt) => {
    E.setHammer({ pos: px(1010 + dt * 6, 1250 + dt * 4, 220), rot: [6 - dt * 4, -30, 16 + dt * 8], voxel: 32, pivot: 14, rim: 0.6, heat: 0.15 });
  } });
  sparks(ctx, HIT1 + 4, HIT1, 860, 900, { n: 60, power: 1.1, life: 30, seed: 2 });
  const bottom = ctx.createLinearGradient(0, 1250, 0, 1680);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(0.45, 'rgba(10,7,5,0.6)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.9)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1250, W, 670);
  const top = ctx.createLinearGradient(0, 240, 0, 800);
  top.addColorStop(0, 'rgba(10,7,5,0.7)');
  top.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 240, W, 560);
  typeRow(ctx, [['TWÓJ SERWER', WHITE]], 540, 470, { size: 170, maxWidth: 860, align: 'center', lineWidth: 28, rot: -0.03 });
  typeRow(ctx, [['W LAUNCHERZE', YELLOW]], 540, 650, { size: 170, maxWidth: 860, align: 'center', lineWidth: 28, rot: -0.03 });
  sticker(ctx, 'PARTNERSTWA 🤝', 470, 800, { size: 70, rot: -0.08, maxWidth: 680 });
  typeRow(ctx, [['+', YELLOW], ['DISCORD', WHITE], ['+', YELLOW], ['STRONA', WHITE]], 540, 1420, { size: 96, maxWidth: 780, align: 'center', lineWidth: 18, rot: -0.025 });
  ctx.font = '900 62px Montserrat';
  const w1 = ctx.measureText('HAMMER').width * 1.02;
  const w2 = ctx.measureText('LAUNCHER').width * 1.02;
  const total = 104 + 14 + w1 + 16 + w2;
  const x0 = 540 - total / 2;
  ctx.drawImage(await logo(), x0, 1510, 104, 104);
  type(ctx, 'HAMMER', x0 + 118, 1586, { size: 62, fill: '#ffffff', align: 'left', lineWidth: 13, spacing: 0.02 });
  type(ctx, 'LAUNCHER', x0 + 118 + w1 + 16, 1586, { size: 62, fill: ORANGE, align: 'left', lineWidth: 13, spacing: 0.02 });
  E.finish(3, p);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
