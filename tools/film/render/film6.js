// „+1 DZIEŃ HAMMER+ ZA ZNAJOMEGO” – the timeline of TikTok #6 (the referral programme). 1080×1920, 60 fps,
// 13 bars of 96 frames (150 BPM, hardstyle) = 1248 frames = 20.8 s. The same grid as audio6.py: the hammer smashes the
// gift on beat 2 of bar 0 (frame 24), the drop of the multiplier is on bar 6 (frame 576), the big hammer hit that opens
// the end card on bar 9 (frame 864). Launcher and website pictures are real recordings (rec-launcher6.js, rec-site6.js,
// rec-launcher.js); friends, the gift, the counter and the notification are motion graphics.
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, cover, soft, embers, sparks, speedLines, px } = E;

const BEAT = 24;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 13 * BAR; // 1248 frames
const HIT1 = BEAT;
const S = { hook: 0, step1: BAR, step2: 2 * BAR, step3: 3 * BAR, multi: 4 * BAR, build: 5 * BAR, sum: 6 * BAR, skins: 7 * BAR, themes: 8 * BAR, end: 9 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];
// the friends pop in on these local frames of the multiplier (bars 4–5): quarters, then eighths – the same in audio6.py
const POPS = [0, 24, 48, 72, 96, 120, 144, 156, 168, 180];

// ───────────────────────────── footage ─────────────────────────────
const GAME = { canyon: 246, cherry: 210, village: 222, sunset: 486 };
for (const [name, n] of Object.entries(window.CLIP_COUNTS ?? {})) if (name in GAME) GAME[name] = n;
const pad5 = (n) => String(n).padStart(5, '0');
const gameFrame = (clip, i) => E.img(`/takes/clips/${clip}/${pad5(clamp(Math.round(i), 0, GAME[clip] - 1))}.jpg`);
// launcher / website recordings: takes/launcher/<clip>/f00000.png … (2560×1600; skorka 3840×3300)
const LAUNCHER = { polecaj: 101, zaloguj: 97, plus6: 112, skorka: 128, motywy: 171 };
const uiFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad5(clamp(Math.round(i), 0, LAUNCHER[clip] - 1))}.png`);
const still = (name) => E.img(`/takes/launcher/stills6/${name}.png`);
/**
 * A copy of a launcher frame with small parts blurred beyond reading: the game version in the instance picker
 * („Minecraft 1.x · Fabric”) – no version numbers on screen. rects: [x, y, w, h] in the picture's pixels.
 */
function masked(image, rects) {
  const c = E.canvas(image.width, image.height);
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0);
  for (const [x, y, w, h] of rects) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.filter = 'blur(16px)';
    g.drawImage(image, 0, 0);
    g.drawImage(image, 0, 0);
    g.restore();
  }
  return c;
}
const PICKER = [700, 584, 310, 48]; // the instance picker's second line on the signed-in home view (2560×1600)
const PICKER_LOGIN = [700, 768, 310, 48]; // the same line while the „Zaloguj się kontem Microsoft” banner is shown
/** Camera keys written for the whole picture (poi in its uv, w = its width on screen) → keys for a crop of it. */
function camToCrop(keys, crop, iw, ih) {
  return keys.map((k) => ({ ...k, w: (k.w * crop[2]) / iw, poi: [(k.poi[0] * iw - crop[0]) / crop[2], (k.poi[1] * ih - crop[1]) / crop[3]] }));
}

/** A dark, out-of-focus backdrop made from gameplay: depth behind the floating windows. */
async function backdrop(ctx, f, { clip = 'sunset', idx = 0, tint = '18,10,5', dim = 0.62, glow = '255,140,50', glowAt = [0.5, 0.45], drift = 0 } = {}) {
  const s = soft(await gameFrame(clip, idx), { scale: 1.25 });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s, -20 + Math.max(-100, drift), -40, W + 160, H + 80);
  ctx.fillStyle = `rgba(${tint},${dim})`;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * glowAt[0], H * glowAt[1], 40, W * glowAt[0], H * glowAt[1], 900);
  g.addColorStop(0, `rgba(${glow},0.34)`);
  g.addColorStop(0.5, `rgba(${glow},0.1)`);
  g.addColorStop(1, `rgba(${glow},0)`);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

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

/** A small caption on a dark plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', weight = 800, out = null, maxWidth = 680 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = `${weight} ${size}px Montserrat`;
  let tw = ctx.measureText(str).width;
  if (tw + size * 1.1 > maxWidth) {
    size *= (maxWidth - size * 1.1) / tw;
    ctx.font = `${weight} ${size}px Montserrat`;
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
    let a = alpha * (0.45 + 0.55 * depth);
    // a gust: the flakes near the hit are blown out for a moment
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

/** Confetti from a burst at (x, y) at frame f0: paper bits that fly up, flutter and fall. */
const CONFETTI = ['#ff9a3c', '#ffd23c', '#ffffff', '#e8283c', '#ffb86a', '#3cd6a0'];
function confetti(ctx, f, f0, x, y, { n = 130, seed = 4, power = 1, spread = Math.PI * 1.25, dir = -Math.PI / 2, life = 150 } = {}) {
  const t = f - f0;
  if (t < 0 || t > life) return;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const a = dir + (hash(i * 1.3 + seed) - 0.5) * spread;
    const v = (16 + 30 * hash(i * 4.7 + seed)) * power;
    const drag = 0.06 + 0.04 * hash(i * 2.2 + seed);
    const k = (1 - Math.exp(-t * drag)) / drag;
    const fall = 1.4 + 1.2 * hash(i * 6.6 + seed);
    const px0 = x + Math.cos(a) * v * k + Math.sin(t * 0.12 + i) * 18 * clamp(t / 30);
    const py0 = y + Math.sin(a) * v * k + fall * Math.max(0, t - 8) * clamp(t / 40) * 1.6;
    const alpha = 1 - clamp((t - life * 0.6) / (life * 0.4));
    if (alpha <= 0) continue;
    const s = 10 + 12 * hash(i * 8.8 + seed);
    const spin = t * (0.12 + 0.2 * hash(i * 3.9 + seed)) + i;
    ctx.save();
    ctx.translate(px0, py0);
    ctx.rotate(spin);
    ctx.scale(1, Math.abs(Math.cos(spin * 1.7)) * 0.9 + 0.1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = CONFETTI[i % CONFETTI.length];
    ctx.fillRect(-s / 2, -s * 0.3, s, s * 0.6);
    ctx.restore();
  }
  ctx.restore();
}

/** Light rays from a point (the gift opening, the title hit). */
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
function darkStage(ctx, f, { at = [540, 620], power = 1, rays: withRays = true } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#191009');
  base.addColorStop(0.5, '#120c08');
  base.addColorStop(1, '#0a0705');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  glowAt(ctx, at[0], at[1], 1050, '255,130,44', 0.5 * power);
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

/** A tilted sticker: dark words on an orange plate with a dark edge. */
function sticker(ctx, str, x, y, { size = 78, rot = -0.1, scale = 1, alpha = 1, colors = ['#ffb24a', '#ff7f1c'], ink = '#1a1006' } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${size}px Montserrat`;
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
  return tw + size;
}
/** A sticker that slams in at f0 (big → its size) and then breathes a little. */
function stickerIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0) return;
  const k = lerp(2.6, 1, ease.outExpo(prog(f, f0, f0 + 7))) * (1 + 0.03 * Math.sin((f - f0) * 0.2));
  sticker(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * k, alpha: clamp((f - f0 + 1) / 2) });
}

/** The „Hammer+” badge: Hammer+ things are on the shot. */
function plusBadge(ctx, x, y, f, f0, scale = 1) {
  if (f < f0) return;
  const s = scale * lerp(2.2, 1, ease.outExpo(prog(f, f0, f0 + 7)));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.07);
  ctx.scale(s, s);
  ctx.globalAlpha = clamp((f - f0 + 1) / 2);
  ctx.font = '900 62px Montserrat';
  const tw = ctx.measureText('Hammer+').width;
  const bw = tw + 70;
  E.roundRect(ctx, -bw / 2 + 5, -50 + 7, bw, 100, 28);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -bw / 2, -50, bw, 100, 28);
  const g = ctx.createLinearGradient(0, -50, 0, 50);
  g.addColorStop(0, '#ffe27a');
  g.addColorStop(1, '#ffb52e');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#1a1006';
  ctx.stroke();
  ctx.fillStyle = '#1a1006';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Hammer+', 0, 4);
  ctx.restore();
}

/** The step number: a round orange badge. */
function stepBadge(ctx, n, x, y, f, f0) {
  if (f < f0) return;
  const k = ease.outBack(prog(f, f0, f0 + 9), 2.4);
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

// ───────────────────────────── the friends: generic voxel heads (drawn, nobody real) ─────────────────────────────
const SKIN = ['#f2c7a0', '#e0a77c', '#c98d5f', '#a86b43', '#7d4f31', '#f5d2b3'];
const HAIR = ['#4a2d1a', '#1c1512', '#d8b45a', '#b5532a', '#6b4a2e', '#2a1f3a', '#e8e1d6'];
const EYES = ['#3b6fd8', '#2f8f5b', '#5a3a22', '#3a3a52'];
const HATS = [null, 'beanie', null, 'cap', null, 'beanie', null, null, 'cap', 'beanie'];
function friendLook(i) {
  return { skin: SKIN[(i * 5 + 1) % SKIN.length], hair: HAIR[(i * 3 + 2) % HAIR.length], eye: EYES[(i * 7) % EYES.length], hat: HATS[i % HATS.length], shirt: ['#3c7be0', '#e05a3c', '#3cbf7a', '#9b5de5', '#f0b429'][i % 5] };
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(clamp(v * k, 0, 255)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
/** One head as a little voxel cube: 8×8 face, a top and a right side in perspective. (x, y) = centre of the face. */
function head(ctx, i, x, y, size, { alpha = 1, rot = 0, glow = 0 } = {}) {
  const L = friendLook(i);
  const p = size / 8;
  const d = size * 0.28; // depth of the cube in the drawing
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  if (glow > 0.01) {
    ctx.shadowColor = `rgba(255,170,60,${glow})`;
    ctx.shadowBlur = size * 0.5;
  }
  const x0 = -size / 2 - d * 0.35;
  const y0 = -size / 2 + d * 0.35;
  // shadow under
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(x0 + 8, y0 + 12, size + d, size);
  ctx.shadowBlur = 0;
  // top face
  const topColor = L.hat === 'beanie' ? '#d8283a' : L.hat === 'cap' ? '#ff8a2a' : L.hair;
  ctx.fillStyle = shade(topColor, 1.18);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + d, y0 - d);
  ctx.lineTo(x0 + size + d, y0 - d);
  ctx.lineTo(x0 + size, y0);
  ctx.closePath();
  ctx.fill();
  // right face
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
  // the face, pixel by pixel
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
      ctx.fillStyle = shade(col[k].startsWith('#') ? col[k] : '#888888', lift);
      if (!col[k].startsWith('#')) ctx.fillStyle = col[k];
      ctx.fillRect(x0 + c * p, y0 + r * p, p + 0.6, p + 0.6);
    }
  }
  if (L.hat === 'beanie') {
    // the pompom on the top face
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0 + size / 2 + d / 2, y0 - d / 2 - p * 0.6, p * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = Math.max(2, size * 0.03);
  ctx.strokeStyle = 'rgba(20,12,6,.9)';
  ctx.strokeRect(x0, y0, size, size);
  ctx.restore();
}

// ───────────────────────────── the gift (3D voxels) ─────────────────────────────
const GIFT = (() => {
  const N = 9;
  const RED = [new THREE.Color('#e3263a'), new THREE.Color('#c81d31')];
  const GOLD = [new THREE.Color('#ffd23c'), new THREE.Color('#ffb02e')];
  const cells = [];
  const mid = (N - 1) / 2;
  for (let x = 0; x < N; x++)
    for (let y = 0; y < N; y++)
      for (let z = 0; z < N; z++) {
        if (x > 0 && x < N - 1 && y > 0 && y < N - 1 && z > 0 && z < N - 1) continue;
        const ribbon = x === mid || z === mid;
        const c = (ribbon ? GOLD : RED)[hash(x * 13 + y * 7 + z * 3) < 0.5 ? 0 : 1];
        cells.push({ p: [x - mid, y - mid, z - mid], c });
      }
  // the bow on top
  const bow = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]];
  for (const [bx, bz] of bow) cells.push({ p: [bx, mid + 1, bz], c: GOLD[0] });
  for (const [bx, bz] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-3, 0], [3, 0]]) cells.push({ p: [bx, mid + 2, bz], c: GOLD[1] });
  for (const [bx, bz] of [[-2, 0], [2, 0]]) cells.push({ p: [bx, mid + 3, bz], c: GOLD[0] });
  const R = E.rng(66);
  for (const c of cells) {
    const [x, y, z] = c.p;
    const d = Math.hypot(x, y * 0.7, z) + 0.5;
    const sp = 16 + 34 * R() + 10 * (y > 0 ? 1 : 0);
    c.v = [(x / d + (R() - 0.5) * 0.7) * sp, (y / d * 0.6 + 0.9 + R() * 0.8) * sp * 0.75, (z / d + (R() - 0.5) * 0.7) * sp];
    c.axis = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    c.spin = (3 + 9 * R()) * (R() < 0.5 ? -1 : 1);
    c.life = 0.42 + 0.42 * R();
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Vector3(0.35, 0.85, 0.55).normalize() }, uHeat: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: `
      varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
      void main() {
        vColor = instanceColor; vUv = uv;
        mat4 m = modelMatrix * instanceMatrix;
        vN = normalize(mat3(m) * normal);
        vec4 wp = m * vec4(position, 1.0);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uLight; uniform float uHeat; uniform float uAlpha;
      varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        float d = max(dot(n, uLight), 0.0);
        float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float seam = mix(0.7, 1.0, smoothstep(0.0, 0.08, edge));
        vec3 col = vColor * (0.62 + 0.55 * d) * seam;
        vec3 h = normalize(uLight + vView);
        col += vec3(1.0, 0.94, 0.82) * pow(max(dot(n, h), 0.0), 30.0) * 0.32;
        float rim = pow(1.0 - max(dot(n, vView), 0.0), 2.4);
        col += vec3(1.0, 0.6, 0.25) * rim * 0.35;
        col = mix(col, vec3(1.0, 0.93, 0.75), uHeat);
        gl_FragColor = vec4(col * uAlpha, uAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, cells.length);
  cells.forEach((c, i) => mesh.setColorAt(i, c.c));
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  group.visible = false;
  E.scene.add(group);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const gLocal = new THREE.Vector3();
  return {
    /** at: screen point of the centre; voxel: px per voxel; rot: degrees; t: seconds since the burst (< 0 = whole). */
    set({ at, voxel = 36, rot = [18, 32, 0], t = -1, squash = 0, heat = 0, alpha = 1 }) {
      group.visible = alpha > 0;
      group.position.copy(px(at[0], at[1], 0));
      group.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'XYZ');
      group.scale.setScalar(voxel);
      group.updateMatrixWorld();
      gLocal.set(0, -44, 0).applyQuaternion(group.quaternion.clone().invert());
      mat.uniforms.uHeat.value = heat;
      mat.uniforms.uAlpha.value = alpha;
      cells.forEach((c, i) => {
        if (t < 0) {
          pos.set(c.p[0], c.p[1] * (1 - squash) - squash * 2, c.p[2]);
          q.identity();
          sc.set(1 + squash * 0.25, 1 - squash * 0.1, 1 + squash * 0.25);
        } else {
          const k = (1 - Math.exp(-t * 2.4)) / 2.4;
          pos.set(c.p[0] + c.v[0] * k + gLocal.x * t * t * 0.5, c.p[1] + c.v[1] * k + gLocal.y * t * t * 0.5, c.p[2] + c.v[2] * k + gLocal.z * t * t * 0.5);
          q.setFromAxisAngle(c.axis, c.spin * t);
          sc.setScalar(Math.max(0.001, 1 - clamp((t - c.life * 0.55) / (c.life * 0.45)) ** 1.5));
        }
        m4.compose(pos, q, sc);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    hide() {
      group.visible = false;
    },
  };
})();

// ───────────────────────────── the hook ─────────────────────────────
const BOX = { x: 540, y: 1030, voxel: 34 };
const IMPACT = [540, 880];
function giftAt(ft, { t = null } = {}) {
  const tt = t ?? (ft - HIT1) / 60;
  const before = ft < HIT1;
  const squash = before ? 0.35 * ease.inCubic(clamp((ft - (HIT1 - 2)) / 2)) : 0;
  const bob = Math.sin(ft * 0.07) * 8;
  GIFT.set({ at: [BOX.x, BOX.y + bob], voxel: BOX.voxel, rot: [20, 34 + Math.sin(ft * 0.035) * 9, -3], t: before && t == null ? -1 : tt, squash, heat: before ? 0.15 * Math.max(0, Math.sin(ft * 0.2)) ** 8 : 0.7 * hit(ft, HIT1, 3) });
}
const RAISED = { rz: -40, rx: 50, ry: -44, dx: 60, dy: 30 };
function hookHammer(ft) {
  const pivot = px(IMPACT[0] + 420, IMPACT[1] + 393, 150);
  let rz;
  let rx;
  let ry = -28;
  let off = [0, 0, 0];
  if (ft <= HIT1) {
    const u = Math.max(0, ft / HIT1) ** 2.3;
    rz = lerp(RAISED.rz, 52, u);
    rx = lerp(RAISED.rx, -22, u);
    ry = lerp(RAISED.ry, -26, u);
    off = [RAISED.dx * (1 - u), RAISED.dy * (1 - u), 0];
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
  E.setHammer({ pos: pivot.add(new THREE.Vector3(...off)), rot: [rx, ry, rz], voxel: 42, pivot: 14, heat: 0.75 * hit(ft, HIT1, 3), rim: 0.6, alpha: ft > HIT1 + 19 ? 0 : 1 });
}

/** The picture behind the hook (also the loop's last half second): a December evening, out of focus, snow. */
async function hookStage(ctx, f, ft) {
  await backdrop(ctx, f, { clip: 'sunset', idx: 150 + Math.max(0, ft) * 0.5, dim: 0.5, glow: '255,120,40', glowAt: [0.5, 0.52] });
  // the gift glows a little from inside before the hit, a lot after it
  const after = ft >= HIT1 ? hit(ft, HIT1, 26) : 0;
  glowAt(ctx, BOX.x, BOX.y - 40, 560, '255,150,60', 0.32 + 0.6 * after);
  rays(ctx, f, BOX.x, BOX.y - 60, { power: 0.25 + 1.6 * after, n: 20, seed: 3 });
}
function question(ctx, f, alpha = 1, dy = 0, rot = 0) {
  type(ctx, 'HAMMER+', SAFE.cx, 420 + dy, { size: 150, maxWidth: 800, fill: WHITE, alpha, lineWidth: 19, rot: -0.03 + rot });
  type(ctx, 'ZA DARMO?', SAFE.cx, 600 + dy * 1.3, { size: 170, maxWidth: 820, fill: YELLOW, alpha, lineWidth: 21, rot: -0.03 - rot });
}
/** „+1 DZIEŃ HAMMER+”: out of the gift, then the hero of the whole film. */
function reward(ctx, f, f0, { y1 = 760, y2 = 930, k = 1, alpha = 1 } = {}) {
  if (f < f0) return;
  const t = f - f0;
  const e = ease.outBack(clamp(t / 10), 1.9);
  const fromY = BOX.y;
  const s = lerp(0.15, 1, e) * k * (1 + 0.04 * hit(f, f0 + BEAT * 2, 6));
  type(ctx, '+1 DZIEŃ', SAFE.cx, lerp(fromY, y1, ease.outCubic(clamp(t / 9))), { size: 210, maxWidth: 830, fill: YELLOW, lineWidth: 25, scale: s, alpha, glow: `rgba(255,150,40,${0.6 * hit(f, f0, 14)})`, rot: -0.03 });
  type(ctx, 'HAMMER+', SAFE.low, lerp(fromY, y2, ease.outCubic(clamp((t - 2) / 9))), { size: 150, maxWidth: 660, fill: WHITE, lineWidth: 19, scale: lerp(0.15, 1, ease.outBack(clamp((t - 2) / 10), 1.9)) * k, alpha: alpha * clamp((t - 1) / 2), rot: -0.03 });
}

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  await hookStage(ctx, f, f);
  snow(ctx, f, { n: 70, seed: 5, alpha: 0.75, burst: { f: HIT1, x: BOX.x, y: BOX.y } });
  E.hideAll3d();
  E.draw3d(ctx, { samples: f >= HIT1 - 6 && f < HIT1 + 20 ? 7 : 1, shutter: 0.75, setup: (dt) => {
    giftAt(f + dt);
    hookHammer(f + dt);
  } });
  if (t >= 0) {
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1] + 30, { n: 120, power: 1.6, life: 30, seed: 2 });
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1] + 30, { n: 50, power: 1.0, life: 44, seed: 9, color: '255,255,255' });
    confetti(ctx, f, HIT1, BOX.x, BOX.y - 60, { n: 150, power: 1.15 });
    ring(ctx, BOX.x, BOX.y - 40, f, HIT1, { r0: 60, r1: 620, width: 30, frames: 16, color: '255,220,160' });
  }
  if (t < 0) question(ctx, f);
  else if (t < 9) {
    const u = ease.outCubic(t / 9);
    question(ctx, f, 1 - u, -360 * u, 0.12 * u);
  }
  // out of the gift: the reward; then the equation's left side and „OD DZIŚ”
  reward(ctx, f, HIT1 + 1);
  if (f >= HIT1 + BEAT) {
    slam(ctx, 'ZAPROŚ ZNAJOMEGO', SAFE.cx, 400, f, HIT1 + BEAT, { size: 116, maxWidth: 820, fill: WHITE, from: 2.8, lineWidth: 15, rot: -0.03 });
    slam(ctx, '=', SAFE.cx, 560, f, HIT1 + BEAT + 3, { size: 150, fill: ORANGE, from: 3, lineWidth: 18 });
  }
  stickerIn(ctx, 'OD DZIŚ!', SAFE.low + 60, 1110, f, HIT1 + 2 * BEAT, { size: 84, rot: -0.09 });
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── the three steps ─────────────────────────────
const win = E.makeWindow();
const win2 = E.makeWindow();
const win3 = E.makeWindow();

/** A recording (or a part of it) in a tilted floating window. crop: [x, y, w, h] in the picture's pixels. */
function floatWin(w0, image, f, lf, { crop, cam, z = 0, alpha = 1, glowColor = '#ff8a2a', sweepAt = 6 }) {
  const c = kf(lf, cam);
  const cw = crop ? crop[2] : image.width;
  const ch = crop ? crop[3] : image.height;
  const w = c.w;
  const h = (w * ch) / cw;
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], z), { w, h, u: c.poi[0], v: c.poi[1], rot });
  const uv = crop ? [crop[0] / image.width, crop[1] / image.height, cw / image.width, ch / image.height] : [0, 0, 1, 1];
  w0.set(image, { w, h, pos, rot, crop: uv, sweep: lerp(-0.3, 1.5, prog(lf, sweepAt, sweepAt + 34)), glowAlpha: 0.34, glowColor, radius: 22 * Math.min(1.6, w / 1000), alpha });
  return { w, h, pos, rot };
}

/** The link chip: our own drawing of the copied link (the real field is in the window behind). */
function linkChip(ctx, x, y, { scale = 1, alpha = 1, rot = 0, done = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.font = '800 40px Montserrat';
  const str = 'hammerclient.com/r/TWOJKOD';
  const tw = ctx.measureText(str).width;
  const w = tw + 140;
  const h = 92;
  E.roundRect(ctx, -w / 2 + 6, -h / 2 + 9, w, h, 46);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, 46);
  ctx.fillStyle = '#1b130d';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffb04a';
  ctx.stroke();
  // a link icon: two rings
  ctx.save();
  ctx.translate(-w / 2 + 56, 0);
  ctx.rotate(-0.7);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#ffd23c';
  E.roundRect(ctx, -22, -11, 26, 22, 11);
  ctx.stroke();
  E.roundRect(ctx, -4, -11, 26, 22, 11);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('hammerclient.com/r/', -w / 2 + 98, 2);
  const w1 = ctx.measureText('hammerclient.com/r/').width;
  ctx.fillStyle = '#ffd23c';
  ctx.fillText('TWOJKOD', -w / 2 + 98 + w1, 2);
  if (done > 0) {
    const k = ease.outBack(clamp(done), 2.2);
    ctx.save();
    ctx.translate(w / 2 - 6, -h / 2 + 6);
    ctx.scale(k, k);
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#35c46a';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#0d2414';
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-13, 1);
    ctx.lineTo(-4, 10);
    ctx.lineTo(13, -9);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  return w * scale;
}

/** A small pill with a check: „SKOPIOWANO”, „ZALOGOWANY”… */
function okPill(ctx, str, x, y, f, f0, { size = 40, color = '#35c46a', out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const k = ease.outBack(prog(f, f0, f0 + 8), 2) * (out != null ? 1 - ease.inCubic(prog(f, out - 4, out)) : 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.rotate(-0.04);
  ctx.font = `900 ${size}px Montserrat`;
  const tw = ctx.measureText(str).width;
  const w = tw + size * 2.2;
  const h = size * 1.7;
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

// the website take (rec-site6.js): the card of /polecaj; „Kopiuj” clicked at take frame 28 → on beat 2 (local 24)
const SITE = { crop: [120, 180, 2320, 1380], copyU: 0.906, copyV: 0.316, linkU: 0.72, linkV: 0.316 };
async function shotStep1(ctx, f, p) {
  const lf = f - S.step1;
  await backdrop(ctx, f, { clip: 'village', idx: 60 + lf * 0.6, glow: '255,140,50', drift: -lf * 0.6 });
  snow(ctx, f, { n: 40, seed: 11, alpha: 0.5 });
  E.hideAll3d();
  const image = await uiFrame('polecaj', lf + 4);
  floatWin(win, image, f, lf, {
    crop: SITE.crop,
    cam: [
      { t: 0, w: 1250, rot: [12, -22, 3], poi: [0.3, 0.3], at: [560, 1000] },
      { t: 8, w: 1700, rot: [8, -12, 1], poi: [0.2, 0.2], at: [540, 960], ease: ease.outExpo },
      { t: 13, w: 1760, rot: [7, -9, 1], poi: [0.22, 0.2], at: [540, 960] },
      { t: 22, w: 2300, rot: [6, -5, 0], poi: [0.77, 0.3], at: [540, 990], ease: ease.inOut },
      { t: 46, w: 2450, rot: [5, 4, -1], poi: [0.8, 0.31], at: [540, 990], ease: ease.inOut },
      { t: 60, w: 1900, rot: [6, 8, -1], poi: [0.62, 0.42], at: [560, 1000], ease: ease.inOut },
      { t: 96, w: 1800, rot: [7, 12, -1], poi: [0.58, 0.45], at: [560, 1010] },
    ],
  });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 40, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 640, 0.7);
  stepBadge(ctx, 1, SAFE.cx, 300, f, S.step1);
  slam(ctx, 'WYŚLIJ LINK', SAFE.cx, 500, f, S.step1 + 2, { size: 150, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 19 });
  // the copied link jumps out of the field (beat 3) and flies off to the friend (beat 4)
  const c0 = S.step1 + 2 * BEAT;
  if (f >= c0) {
    const e = ease.outBack(prog(f, c0, c0 + 10), 1.7);
    const fly = ease.inCubic(prog(f, S.step1 + 3 * BEAT + 6, S.step1 + BAR));
    const x = lerp(560, 540, e) + fly * 900;
    const y = lerp(930, 700, ease.outCubic(prog(f, c0, c0 + 10))) - fly * 160;
    linkChip(ctx, x, y, { scale: lerp(0.6, 1, e) * (1 - 0.3 * fly), rot: -0.04 + fly * 0.2, done: prog(f, c0 + 6, c0 + 14), alpha: 1 - fly * 0.3 });
    if (fly > 0) speedLines(ctx, f, { cx: x, cy: y, alpha: 0.3 * fly, n: 22, inner: 120 });
  }
  okPill(ctx, 'SKOPIOWANO', SAFE.low, 820, f, S.step1 + BEAT + 2, { out: S.step1 + 2 * BEAT, size: 44 });
  caption(ctx, 'link bierzesz z hammerclient.com/polecaj', SAFE.low, 1210, f, S.step1 + 4, { size: 34, out: S.step1 + 2 * BEAT + 4 }); // then the page's own toast shows
  p.bloom = 0.3;
  p.contrast = 1.05;
  p.sat = 1.1;
}

/** The download bar of step 2: our own drawing (the launcher installer is not filmed). */
function downloadBar(ctx, x, y, u, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 560;
  const h = 96;
  E.roundRect(ctx, x - w / 2 + 6, y - h / 2 + 9, w, h, 26);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  E.roundRect(ctx, x - w / 2, y - h / 2, w, h, 26);
  ctx.fillStyle = '#1b130d';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,170,80,.8)';
  ctx.stroke();
  const logo = LOGO;
  if (logo) ctx.drawImage(logo, x - w / 2 + 18, y - 32, 64, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 32px Montserrat';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(u >= 1 ? 'Hammer Launcher ✓' : 'Hammer Launcher', x - w / 2 + 100, y - 6);
  E.roundRect(ctx, x - w / 2 + 100, y + 12, w - 130, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,.12)';
  ctx.fill();
  E.roundRect(ctx, x - w / 2 + 100, y + 12, Math.max(16, (w - 130) * clamp(u)), 16, 8);
  const g = ctx.createLinearGradient(x - w / 2 + 100, 0, x + w / 2, 0);
  g.addColorStop(0, '#ffc56e');
  g.addColorStop(1, '#ff8a22');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}
let LOGO = null;

// the launcher take „zaloguj” (rec-launcher6.js): no account → „Zaloguj się” at take frame 24 → signed in
const LOGIN = { crop: [500, 100, 2030, 820], u: 0.9, v: 0.125 };
async function shotStep2(ctx, f, p) {
  const lf = f - S.step2;
  await backdrop(ctx, f, { clip: 'canyon', idx: 40 + lf * 0.6, glow: '255,140,50', drift: -lf * 0.6 });
  snow(ctx, f, { n: 40, seed: 12, alpha: 0.5 });
  E.hideAll3d();
  const enter = ease.outExpo(prog(lf, BEAT, BEAT + 12));
  if (lf >= BEAT - 2) {
    const zi = clamp(lf - BEAT, 0, LAUNCHER.zaloguj - 1);
    const image = masked(await uiFrame('zaloguj', zi), zi < 30 ? [PICKER_LOGIN] : zi > 37 ? [PICKER] : [PICKER_LOGIN, PICKER]);
    floatWin(win, image, f, lf - BEAT, {
      crop: LOGIN.crop,
      z: -600 * (1 - enter),
      alpha: clamp((lf - BEAT + 2) / 3),
      cam: [
        { t: 0, w: 1300, rot: [14, 20, -3], poi: [0.5, 0.3], at: [540, 1000] },
        { t: 10, w: 2350, rot: [8, 10, -1], poi: [0.8, 0.13], at: [560, 930], ease: ease.outExpo },
        { t: 24, w: 2500, rot: [6, 6, -1], poi: [0.84, 0.13], at: [560, 930], ease: ease.inOut },
        { t: 36, w: 1700, rot: [6, -6, 1], poi: [0.55, 0.35], at: [540, 960], ease: ease.inOut },
        { t: 72, w: 1550, rot: [6, -10, 1], poi: [0.5, 0.38], at: [540, 980] },
      ],
    });
    E.draw3d(ctx, {});
  }
  embers(ctx, f + 300, { n: 7, seed: 41, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 660, 0.7);
  stepBadge(ctx, 2, SAFE.cx, 290, f, S.step2);
  slam(ctx, 'ZNAJOMY POBIERA', SAFE.cx, 460, f, S.step2 + 2, { size: 110, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 15 });
  slam(ctx, 'I SIĘ LOGUJE', SAFE.cx, 600, f, S.step2 + BEAT, { size: 130, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 17 });
  // the friend: the link lands, the launcher downloads; then the friend sits on the corner of the launcher window
  const hx = lerp(470, 200, enter);
  const hy = lerp(860, 742, enter);
  const hs = lerp(200, 112, enter) * ease.outBack(prog(lf, 0, 9), 2);
  if (lf < BEAT + 10) {
    const land = prog(lf, 0, 6);
    if (land < 1) linkChip(ctx, lerp(-300, hx, ease.outCubic(land)), lerp(560, hy, ease.outCubic(land)), { scale: lerp(0.8, 0.3, land), alpha: 1 - land, rot: 0.2 * (1 - land) });
    downloadBar(ctx, SAFE.low, 1080, prog(lf, 4, 21), 1 - enter);
  }
  head(ctx, 0, hx, hy, hs, { glow: 0.6 * hit(lf, 6, 8) });
  ring(ctx, hx, hy, lf, 6, { r0: 40, r1: 200, frames: 14 });
  if (enter > 0.5) {
    ctx.save();
    ctx.globalAlpha = clamp((enter - 0.5) * 3);
    ctx.font = '900 30px Montserrat';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(16,10,6,.95)';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.strokeText('ZNAJOMY', hx + 10, hy + 98);
    ctx.fillText('ZNAJOMY', hx + 10, hy + 98);
    ctx.restore();
  }
  okPill(ctx, 'ZALOGOWANY', SAFE.low + 40, 1150, f, S.step2 + 2 * BEAT + 3, { size: 44 });
  caption(ctx, 'z Twojego linku, swoim kontem Minecraft', SAFE.low, 1222, f, S.step2 + 2 * BEAT + 8, { size: 32 });
  p.bloom = 0.3;
  p.contrast = 1.05;
  p.sat = 1.1;
}

/** The reward as a notification – our own design (not any app's interface); the code is never readable. */
function notice(ctx, x, y, { scale = 1, alpha = 1, rot = 0, f = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const w = 780;
  const h = 250;
  E.roundRect(ctx, -w / 2 + 8, -h / 2 + 12, w, h, 36);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, 36);
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#2a1d12');
  g.addColorStop(1, '#1a120b');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffb04a';
  ctx.stroke();
  // the gift tile
  E.roundRect(ctx, -w / 2 + 30, -h / 2 + 34, 120, 120, 28);
  const tg = ctx.createLinearGradient(0, -h / 2 + 34, 0, -h / 2 + 154);
  tg.addColorStop(0, '#ffc56e');
  tg.addColorStop(1, '#f07a1c');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.font = '900 70px Montserrat';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🎁', -w / 2 + 90, -h / 2 + 98);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffb04a';
  ctx.font = '800 26px Montserrat';
  ctx.fillText('NAGRODA ZA ZNAJOMEGO · TERAZ', -w / 2 + 178, -h / 2 + 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px Montserrat';
  ctx.fillText('+1 dzień Hammer+', -w / 2 + 178, -h / 2 + 124);
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.font = '700 28px Montserrat';
  ctx.fillText('Twój kod Hammer+ od bota:', -w / 2 + 30, -h / 2 + 206);
  // the code: only blurred bars, never letters
  ctx.save();
  ctx.filter = 'blur(5px)';
  for (let i = 0; i < 6; i++) {
    const bx = -w / 2 + 410 + i * 54;
    E.roundRect(ctx, bx, -h / 2 + 184, 44, 30, 8);
    ctx.fillStyle = i % 2 ? 'rgba(255,210,60,.65)' : 'rgba(255,255,255,.6)';
    ctx.fill();
  }
  ctx.restore();
  // a shine passing over the card
  const sw = ((f * 9) % 1600) - 400;
  ctx.save();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, 36);
  ctx.clip();
  const sg = ctx.createLinearGradient(sw - 120, 0, sw + 120, 0);
  sg.addColorStop(0, 'rgba(255,230,180,0)');
  sg.addColorStop(0.5, 'rgba(255,230,180,0.12)');
  sg.addColorStop(1, 'rgba(255,230,180,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(-w / 2 - 400, -h / 2, w + 800, h);
  ctx.restore();
  ctx.restore();
}

// the launcher take „plus6”: the Hammer+ page with the „Zaproś znajomego” card; Hammer+ comes on at take frame 52
const PLUS = { crop: [500, 100, 2030, 1020] };
async function shotStep3(ctx, f, p) {
  const lf = f - S.step3;
  await backdrop(ctx, f, { clip: 'cherry', idx: 40 + lf * 0.6, glow: '255,150,60', drift: -lf * 0.6 });
  snow(ctx, f, { n: 40, seed: 13, alpha: 0.5 });
  E.hideAll3d();
  const enter = ease.outExpo(prog(lf, BEAT, BEAT + 12));
  if (lf >= BEAT - 2) {
    // take frame 52 is the page re-rendering (empty): the flash on beat 3 jumps over it straight into the fade-in
    const image = await uiFrame('plus6', lf < 2 * BEAT ? lf + 4 : lf + 8);
    floatWin(win, image, f, lf - BEAT, {
      crop: PLUS.crop,
      z: -600 * (1 - enter),
      alpha: clamp((lf - BEAT + 2) / 3),
      glowColor: lf >= 2 * BEAT ? '#ffc23c' : '#ff8a2a',
      cam: [
        { t: 0, w: 1040, rot: [14, -20, 3], poi: [0.5, 0.5], at: [540, 1060] },
        { t: 12, w: 1500, rot: [8, -10, 1], poi: [0.4, 0.17], at: [540, 1010], ease: ease.outExpo },
        { t: 24, w: 1560, rot: [6, -6, 0], poi: [0.4, 0.15], at: [540, 1000], ease: ease.inOut },
        { t: 30, w: 1640, rot: [5, 4, 0], poi: [0.38, 0.15], at: [540, 1000], ease: ease.outExpo },
        { t: 72, w: 1560, rot: [5, 8, -1], poi: [0.42, 0.2], at: [540, 1010] },
      ],
    });
    E.draw3d(ctx, {});
  }
  embers(ctx, f + 300, { n: 7, seed: 42, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 640, 0.72);
  stepBadge(ctx, 3, SAFE.cx, 290, f, S.step3);
  slam(ctx, '+1 DZIEŃ HAMMER+', SAFE.cx, 460, f, S.step3 + 2, { size: 110, maxWidth: 830, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
  slam(ctx, 'DLA CIEBIE', SAFE.cx, 600, f, S.step3 + 8, { size: 130, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 17 });
  // the notification drops in on beat 1, moves aside when the launcher comes (beat 2)
  const n0 = S.step3 + 2;
  if (f >= n0) {
    const e = ease.outBack(prog(f, n0, n0 + 10), 1.6);
    const aside = ease.inOut(prog(lf, BEAT - 2, BEAT + 10));
    notice(ctx, lerp(540, 520, aside), lerp(lerp(560, 860, e), 790, aside), { scale: lerp(0.95, 0.74, aside) * lerp(0.7, 1, e), alpha: clamp((f - n0 + 1) / 3), rot: lerp(-0.03, -0.05, aside), f });
  }
  okPill(ctx, 'HAMMER+ AKTYWNY', SAFE.low + 30, 1150, f, S.step3 + 2 * BEAT + 2, { size: 42, color: '#e8a21c' });
  caption(ctx, 'kod przychodzi na Discordzie, launcher sam go wczyta', SAFE.low, 1222, f, S.step3 + 2 * BEAT + 8, { size: 30 });
  ring(ctx, 460, 1000, f, S.step3 + 2 * BEAT, { r0: 60, r1: 700, width: 30, frames: 16, color: '255,220,140' });
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// ───────────────────────────── the multiplier ─────────────────────────────
// five a row inside x 130–810 (the right column of the app starts below y 780): a head of 100 px reaches 60 px left, 68 right
const SEATS = Array.from({ length: 10 }, (_, i) => [190 + (i % 5) * 137.5, i < 5 ? 920 : 1080]);
function popCount(lf) {
  let n = 0;
  for (const t of POPS) if (lf >= t) n++;
  return n;
}
function counter(ctx, f, n, lastPop, y, { size = 250, k = 1, label = true } = {}) {
  if (n <= 0) return;
  const kick = 1 + 0.14 * hit(f, lastPop, 3.2);
  const str = n === 1 ? '+1 DZIEŃ' : `+${n} DNI`;
  type(ctx, str, SAFE.cx, y, { size, maxWidth: 820, fill: YELLOW, lineWidth: size * 0.12, scale: kick * k, rot: -0.03, glow: `rgba(255,150,40,${0.5 * hit(f, lastPop, 8)})` });
  if (label) type(ctx, 'HAMMER+ ZA DARMO', SAFE.cx, y + size * 0.62, { size: size * 0.3, maxWidth: 700, fill: WHITE, lineWidth: size * 0.045, rot: -0.03, scale: k });
}
async function shotMulti(ctx, f, p) {
  const lf = f - S.multi;
  const build = prog(lf, BAR, 2 * BAR);
  darkStage(ctx, f, { at: [540, 620], power: 0.7 + 0.6 * build });
  snow(ctx, f, { n: 60, seed: 21, alpha: 0.6, speed: 1 + 2.5 * build * build });
  embers(ctx, f, { n: 30 + Math.round(30 * build), seed: 22, alpha: 0.7, speed: 1 + build });
  if (build > 0) speedLines(ctx, f, { cx: 540, cy: 600, alpha: 0.4 * build * build, n: 50, inner: 360, color: '255,200,120' });
  const n = popCount(lf);
  const last = S.multi + (POPS[n - 1] ?? -99);
  type(ctx, 'KAŻDY ZNAJOMY', SAFE.cx, 330, { size: 74, maxWidth: 820, fill: WHITE, lineWidth: 11, rot: -0.03, alpha: clamp(lf / 4) });
  counter(ctx, f, n, last, 570, { size: 230 });
  for (let i = 0; i < n; i++) {
    const t0 = S.multi + POPS[i];
    const e = ease.outBack(prog(f, t0, t0 + 8), 2.6);
    const [x, y] = SEATS[i];
    const bounce = Math.abs(Math.sin(((f - S.multi) / BEAT) * Math.PI)) * 6 * build;
    head(ctx, i, x, y - bounce, 100 * e, { rot: (hash(i) - 0.5) * 0.16, glow: 0.8 * hit(f, t0, 6) });
    ring(ctx, x, y, f, t0, { r0: 30, r1: 120, frames: 12 });
    // „+1” jumps from the head to the counter
    const u = prog(f, t0, t0 + 10);
    if (u > 0 && u < 1) {
      const fx = lerp(x, SAFE.cx, ease.inCubic(u));
      const fy = lerp(y - 70, 560, ease.inCubic(u));
      type(ctx, '+1', fx, fy, { size: 70 * lerp(1.2, 0.6, u), fill: YELLOW, lineWidth: 10, alpha: 1 - u * 0.4 });
    }
  }
  caption(ctx, 'zaprosisz więcej – masz więcej dni', SAFE.low, 1210, f, S.multi + 6, { size: 34 });
  const ramp = build;
  p.zoom *= 1 + 0.06 * ramp * ramp;
  p.shift[0] += noise(f * 2.1, 3) * 12 * ramp * ramp;
  p.shift[1] += noise(f * 2.7, 4) * 12 * ramp * ramp;
  p.split += 3 * ramp * ramp;
  p.flash += 0.6 * prog(lf, 2 * BAR - 8, 2 * BAR) ** 2;
  p.sat = 1.1;
}

/** The drop: 10 friends = 10 days. */
async function shotSum(ctx, f, p) {
  const lf = f - S.sum;
  darkStage(ctx, f, { at: [540, 560], power: 0.9 + 0.8 * hit(f, S.sum, 20) });
  snow(ctx, f, { n: 70, seed: 23, alpha: 0.7, burst: { f: S.sum, x: 540, y: 600 } });
  embers(ctx, f, { n: 50, seed: 24, alpha: 0.9 });
  confetti(ctx, f, S.sum, 540, 640, { n: 170, power: 1.3, seed: 8 });
  confetti(ctx, f, S.sum + BEAT * 2, 540, 820, { n: 90, power: 1.0, seed: 12 });
  shockwave(ctx, f, S.sum, 540, 640);
  slam(ctx, '10 ZNAJOMYCH', SAFE.cx, 360, f, S.sum, { size: 118, maxWidth: 820, fill: WHITE, from: 3, lineWidth: 16, skew: -0.06 });
  slam(ctx, '=', SAFE.cx, 480, f, S.sum + 2, { size: 120, fill: ORANGE, from: 3, lineWidth: 16 });
  slam(ctx, '10 DNI', SAFE.cx, 690, f, S.sum + 4, { size: 250, maxWidth: 820, fill: YELLOW, from: 3.4, lineWidth: 28, skew: -0.06, frames: 7, scale: 1 + 0.035 * hit(f, S.sum + BEAT * 2, 6) });
  stickerIn(ctx, 'DNI SIĘ SUMUJĄ', SAFE.low, 866, f, S.sum + 2 * BEAT, { size: 66, rot: -0.07 });
  // the ten friends on two rows, bouncing to the kick
  for (let i = 0; i < 10; i++) {
    const [x] = SEATS[i];
    const y = i < 5 ? 1010 : 1150;
    const b = Math.abs(Math.sin((lf / BEAT) * Math.PI + i * 0.3)) * 14;
    head(ctx, i, x, y - b, 96, { rot: (hash(i) - 0.5) * 0.16 + Math.sin(f * 0.1 + i) * 0.04 });
  }
  p.sat = 1.14;
  p.contrast = 1.05;
}

// ───────────────────────────── what you get (Hammer+) ─────────────────────────────
async function shotSkins(ctx, f, p) {
  const lf = f - S.skins;
  await backdrop(ctx, f, { clip: 'sunset', idx: 100 + lf, glow: '255,190,80', drift: -lf * 0.7 });
  embers(ctx, f, { n: 30, seed: 11, alpha: 0.8 });
  snow(ctx, f, { n: 30, seed: 14, alpha: 0.45 });
  E.hideAll3d();
  // recorded for #4: flame cape 16, wings 37, halo 58, sparks cape 79 (21 frames apart) → stretched onto our beats
  const image = await uiFrame('skorka', 16 + lf * (21 / BEAT));
  const T = (t) => (t * BEAT) / 21;
  const SKIN_CROP = [720, 120, 3120, 3180]; // no title bar (it carries a developer's handle), no sidebar (account, version)
  floatWin(win, image, f, lf, {
    glowColor: '#ffb640',
    sweepAt: 200,
    crop: SKIN_CROP,
    cam: camToCrop([
      { t: 0, w: 2300, rot: [12, -24, 3], poi: [0.29, 0.21], at: [540, 900] },
      { t: T(9), w: 2600, rot: [7, -12, 1], poi: [0.27, 0.215], at: [540, 900], ease: ease.outExpo },
      { t: T(21), w: 2700, rot: [6, -8, 1], poi: [0.26, 0.215], at: [540, 900] },
      { t: T(27), w: 3300, rot: [5, 10, -1], poi: [0.31, 0.2], at: [540, 920], ease: ease.outExpo },
      { t: T(42), w: 3400, rot: [4, 7, -1], poi: [0.31, 0.2], at: [540, 920] },
      { t: T(48), w: 4000, rot: [6, -9, 1], poi: [0.305, 0.165], at: [540, 920], ease: ease.outExpo },
      { t: T(63), w: 4100, rot: [5, -6, 1], poi: [0.305, 0.165], at: [540, 920] },
      { t: T(69), w: 2900, rot: [4, 8, 0], poi: [0.3, 0.21], at: [540, 920], ease: ease.outExpo },
      { t: T(84), w: 3000, rot: [3, 5, 0], poi: [0.3, 0.21], at: [540, 920] },
    ], SKIN_CROP, 3840, 3300),
  });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 53, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 600, 0.6);
  const words = ['PELERYNY', 'SKRZYDŁA', 'AUREOLE', 'I WIĘCEJ'];
  for (let b = 0; b < 4; b++) {
    const f0 = S.skins + b * BEAT + 1;
    slam(ctx, words[b], SAFE.cx, 460, f, f0, { size: 150, maxWidth: 800, fill: b % 2 ? WHITE : YELLOW, from: 3, skew: -0.08, lineWidth: 19, out: b < 3 ? f0 + BEAT : null, outFrames: 2 });
  }
  plusBadge(ctx, SAFE.cx, 292, f, S.skins, 0.9);
  caption(ctx, 'widzą je gracze z Hammer Client', SAFE.low, 1210, f, S.skins + BEAT, { size: 34 });
}

/** Themes (Hammer+), then the rest of Hammer+ as fast word hits on the launcher's own list of perks. */
const PERKS = [
  { word: 'KOPIE ŚWIATÓW', img: 'l6-plus-off', crop: [560, 968, 940, 208] },
  { word: 'CHMURA', img: 'l6-plus-on-karta', crop: [560, 1000, 940, 176] },
  { word: 'ZNACZEK W TAB', img: 'l6-plus-on-karta', crop: [560, 774, 940, 208] },
];
async function shotThemes(ctx, f, p) {
  const lf = f - S.themes;
  const beat = Math.min(3, Math.floor(lf / BEAT));
  const glows = ['255,90,40', '60,230,200', '255,120,190', '190,140,255'];
  await backdrop(ctx, f, { clip: 'cherry', idx: 20 + lf, glow: glows[beat], drift: -lf });
  embers(ctx, f, { n: 30, seed: 13, alpha: 0.8 });
  E.hideAll3d();
  const perk = lf >= 2 * BEAT ? Math.min(2, Math.floor((lf - 2 * BEAT) / 12)) : -1;
  if (perk < 0 || lf >= 2 * BEAT + 36) {
    // recorded for #4: nether 21, ocean 51, cherry 81, end 111, deep dark 141 (30 frames apart) → one theme per beat
    const idx = lf < 2 * BEAT ? 21 + 8 + lf * (30 / BEAT) : 111 + 8 + (lf - 2 * BEAT - 36) * 1.2;
    const image = masked(await uiFrame('motywy', Math.min(idx, 170)), [PICKER]);
    const back = lf >= 2 * BEAT + 36;
    floatWin(win, image, f, back ? lf - 2 * BEAT - 36 + 40 : lf, {
      crop: [470, 84, 2090, 1340], // no title bar, no sidebar (account, version), nothing below the version line of the cards
      glowColor: ['#ff5a28', '#3ce6c8', '#ff78be', '#be8cff'][beat],
      cam: [
        { t: 0, w: 1250, rot: [12, -16, 3], poi: [0.55, 0.45], at: [540, 960] },
        { t: 10, w: 1500, rot: [8, -8, 1], poi: [0.6, 0.4], at: [540, 950], ease: ease.outExpo },
        { t: 24, w: 1560, rot: [7, 6, -1], poi: [0.6, 0.4], at: [540, 950] },
        { t: 34, w: 1700, rot: [6, 10, -1], poi: [0.62, 0.42], at: [540, 950], ease: ease.outExpo },
        { t: 60, w: 1200, rot: [8, -8, 1], poi: [0.5, 0.45], at: [540, 960] },
      ],
    });
  } else {
    const k = PERKS[perk];
    const t = lf - 2 * BEAT - perk * 12;
    const side = perk % 2 ? 1 : -1;
    const e = ease.outExpo(prog(t, 0, 7));
    floatWin(win, await still(k.img), f, t, {
      crop: k.crop,
      z: -500 * (1 - e),
      glowColor: '#ffc23c',
      sweepAt: 0,
      cam: [
        { t: 0, w: 1150, rot: [10, 22 * side, -3 * side], poi: [0.5, 0.5], at: [540 - side * 140, 900] },
        { t: 7, w: 960, rot: [6, 10 * side, -1 * side], poi: [0.5, 0.5], at: [530, 900], ease: ease.outExpo },
        { t: 12, w: 990, rot: [5, 6 * side, 0], poi: [0.5, 0.5], at: [530, 900] },
      ],
    });
  }
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 54, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 600, 0.62);
  if (lf < 2 * BEAT) {
    slam(ctx, 'RUCHOME', SAFE.cx, 410, f, S.themes, { size: 130, maxWidth: 810, fill: WHITE, from: 3, skew: -0.08, lineWidth: 17 });
    slam(ctx, 'MOTYWY', SAFE.cx, 580, f, S.themes + S16, { size: 180, maxWidth: 810, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 22 });
    plusBadge(ctx, SAFE.cx, 272, f, S.themes, 0.78);
  } else if (perk >= 0 && lf < 2 * BEAT + 36) {
    const f0 = S.themes + 2 * BEAT + perk * 12;
    slam(ctx, PERKS[perk].word, SAFE.cx, 560, f, f0, { size: 140, maxWidth: 820, fill: perk % 2 ? WHITE : YELLOW, from: 2.6, frames: 4, skew: -0.08, lineWidth: 18 });
    plusBadge(ctx, SAFE.cx, 400, f, f0, 0.8);
  } else {
    slam(ctx, 'I WIĘCEJ', SAFE.cx, 560, f, S.themes + 2 * BEAT + 36, { size: 150, maxWidth: 820, fill: YELLOW, from: 2.6, frames: 4, skew: -0.08, lineWidth: 19 });
    plusBadge(ctx, SAFE.cx, 400, f, S.themes + 2 * BEAT + 36, 0.8);
  }
  const ramp = prog(lf, 2 * BEAT, BAR);
  p.zoom *= 1 + 0.08 * ramp * ramp;
  p.shift[0] += noise(f * 2.1, 3) * 14 * ramp;
  p.shift[1] += noise(f * 2.7, 4) * 14 * ramp;
  p.split += 4 * ramp * ramp;
  p.flash += 0.7 * prog(lf, BAR - 6, BAR) ** 2;
  p.sat = 1.14;
}

// ───────────────────────────── the big hit and the end card ─────────────────────────────
const TITLE_HIT = [540, 560];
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
  const rest = px(850, 1730 + fl, 0);
  E.setHammer({ pos: start.lerp(rest, down), rot: [lerp(0, 14, down), lerp(-24, 30, down) + Math.sin(ft * 0.022) * 24 * down, rz + Math.sin(ft * 0.018) * 5 * down], voxel: lerp(36, 24, down), pivot: 14, heat: 0.8 * hit(ft, S.end, 4), rim: 0.75 });
}

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}

/** The end card: calm enough to read; everything that matters inside the TikTok-safe area. */
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [540, 560], power: 0.8 + 0.7 * hit(f, S.end, 16) });
  snow(ctx, f, { n: 70, seed: 31, alpha: 0.65, burst: { f: S.end, x: TITLE_HIT[0], y: TITLE_HIT[1] } });
  embers(ctx, f, { n: 46, seed: 41, alpha: 0.8 });
  shockwave(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1] + 20);
  confetti(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 120, power: 1.2, seed: 15 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3 });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  const X = 130;
  const inA = clamp(t / 6);
  const brand = type(ctx, 'HAMMER', X, 292, { size: 48, fill: '#ffffff', align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  type(ctx, 'LAUNCHER', X + brand.width + 14, 292, { size: 48, fill: ORANGE, align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  slam(ctx, 'ZAPROŚ', X - 4, 470, f, S.end + 1, { size: 176, fill: WHITE, from: 2.8, lineWidth: 22, spacing: 0.01, align: 'left' });
  const pulse = 1 + 0.026 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  slam(ctx, 'ZNAJOMYCH', X - 6, 636, f, S.end + 4, { size: 160, maxWidth: 826, fill: YELLOW, from: 2.8, lineWidth: 21, frames: 7, align: 'left', scale: pulse });
  // the equation again, on beat 2
  const q0 = S.end + BEAT;
  if (f >= q0) {
    const e = ease.outExpo(prog(f, q0, q0 + 10));
    const al = clamp((f - q0 + 1) / 3);
    const y = 728 + (1 - e) * 30;
    ctx.save();
    ctx.globalAlpha = al;
    ctx.font = '900 50px Montserrat';
    ctx.lineJoin = 'round';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const parts = [['= ', '#ff9a3c'], ['+1 DZIEŃ HAMMER+', '#ffd23c'], [' za każdego', '#ffffff']];
    let x = X;
    const total = parts.reduce((s, [str]) => s + ctx.measureText(str).width, 0);
    const k = Math.min(1, 820 / total);
    ctx.translate(X, y);
    ctx.scale(k, k);
    x = 0;
    for (const [str, color] of parts) {
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#120b06';
      ctx.strokeText(str, x, 0);
      ctx.fillStyle = color;
      ctx.fillText(str, x, 0);
      x += ctx.measureText(str).width;
    }
    ctx.restore();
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
    ctx.fillRect(0, 330, W * 1.8, 340);
    ctx.restore();
  }
  // the link (beat 3)
  const u0 = S.end + 2 * BEAT;
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 780 + (1 - e) * 50;
    ctx.font = '900 46px Montserrat';
    const tw = ctx.measureText('hammerclient.com/polecaj').width;
    const w = Math.min(680, tw + 76);
    const kk = Math.min(1, (680 - 76) / tw);
    E.roundRect(ctx, X, y, w, 96, 48);
    ctx.fillStyle = 'rgba(20,13,8,.88)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff9a3c';
    ctx.stroke();
    ctx.translate(X + 38, y + 51);
    ctx.scale(kk, kk);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('hammerclient.com/', 0, 0);
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('polecaj', ctx.measureText('hammerclient.com/').width, 0);
    ctx.restore();
  }
  // Discord: the owner's sentence, word for word (beat 4)
  const d0 = S.end + 3 * BEAT;
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = X;
    const y = 904 + (1 - e) * 60;
    const w = 680;
    const h = 200;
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
    const mark = await getDiscord();
    ctx.save();
    ctx.translate(x + 30, y + 24);
    ctx.scale(0.17, 0.17);
    ctx.fillStyle = '#fff';
    ctx.fill(mark);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 42px Montserrat';
    ctx.fillText('Dołącz do naszego', x + 160, y + 62);
    ctx.font = '900 54px Montserrat';
    ctx.fillText('Discorda', x + 160, y + 120);
    const dw = ctx.measureText('Discorda ').width;
    ctx.fillText('👉', x + 160 + dw + 14 * Math.abs(Math.sin(((f - d0) / BEAT) * Math.PI * 0.5)), y + 120);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(x + 30, y + 140, w - 60, 3);
    ctx.fillStyle = '#fff';
    ctx.font = '800 36px Montserrat';
    ctx.fillText('link na naszej stronie w bio', x + 30, y + 184);
    ctx.restore();
  }
  // the small print (bar 2 of the card)
  const s0 = S.end + BAR;
  if (f >= s0) {
    const al = clamp((f - s0) / 8);
    ctx.save();
    ctx.globalAlpha = al;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.font = '900 40px Montserrat';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#120b06';
    ctx.strokeText('Start launchera: ', X, 1160);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Start launchera: ', X, 1160);
    const sw2 = ctx.measureText('Start launchera: ').width;
    ctx.strokeText('6 grudnia', X + sw2, 1160);
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('6 grudnia', X + sw2, 1160);
    ctx.font = '700 27px Montserrat';
    ctx.fillStyle = 'rgba(255,240,225,.88)';
    ctx.lineWidth = 6;
    for (const [i, line] of ['Znajomy pobiera launcher z Twojego linku', 'i loguje się w nim.'].entries()) {
      ctx.strokeText(line, X, 1200 + i * 32);
      ctx.fillText(line, X, 1200 + i * 32);
    }
    ctx.restore();
  }
}

/** The last half second: the gift puts itself together again, the hammer rises – frame 0 follows without a seam. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop;
  const ft = f - TOTAL; // −30 … −1
  await hookStage(ctx, f, ft);
  snow(ctx, f, { n: 70, seed: 5, alpha: 0.75 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: 4, shutter: 0.7, setup: (dt) => {
    const back = clamp((-(ft + dt)) / 30);
    giftAt(ft + dt, { t: back > 0.001 ? ease.inCubic(back) * 0.75 : -1 });
    const k = ease.outCubic(clamp((t + dt) / 30));
    const pivot = px(IMPACT[0] + 420 + RAISED.dx + 700 * (1 - k), IMPACT[1] + 393 - RAISED.dy + 500 * (1 - k), 150);
    E.setHammer({ pos: pivot, rot: [lerp(10, RAISED.rx, k), lerp(-20, RAISED.ry, k), lerp(40, RAISED.rz, k)], voxel: 42, pivot: 14, rim: 0.6 });
  } });
  question(ctx, f, clamp(t / 6));
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: S.sum, k: 0.9 }, { f: S.end, k: 1.25 }];
const CUTS = [
  { f: S.step1, kind: 'zoom', k: 1.1 }, { f: S.step1 + BEAT, kind: 'zoom', k: 0.4 }, { f: S.step2, kind: 'whip', dir: 1 }, { f: S.step2 + BEAT, kind: 'zoom', k: 0.5 }, { f: S.step2 + 2 * BEAT, kind: 'zoom', k: 0.4 },
  { f: S.step3, kind: 'whip', dir: -1 }, { f: S.step3 + BEAT, kind: 'zoom', k: 0.5 }, { f: S.step3 + 2 * BEAT, kind: 'zoom', k: 0.8 },
  { f: S.multi, kind: 'zoom', k: 1 },
  { f: S.skins, kind: 'whip', dir: 1 }, { f: S.skins + BEAT, kind: 'zoom', k: 0.55 }, { f: S.skins + 2 * BEAT, kind: 'zoom', k: 0.55 }, { f: S.skins + 3 * BEAT, kind: 'zoom', k: 0.55 },
  { f: S.themes, kind: 'whip', dir: -1 }, { f: S.themes + BEAT, kind: 'zoom', k: 0.55 }, { f: S.themes + 2 * BEAT, kind: 'zoom', k: 0.5 }, { f: S.themes + 2 * BEAT + 12, kind: 'zoom', k: 0.5 }, { f: S.themes + 2 * BEAT + 24, kind: 'zoom', k: 0.5 }, { f: S.themes + 2 * BEAT + 36, kind: 'zoom', k: 0.5 },
  { f: S.loop, kind: 'whipv', dir: 1 },
];
for (const t of POPS) CUTS.push({ f: S.multi + t, kind: 'tick' });
for (let b = 1; b < 4; b++) CUTS.push({ f: S.sum + b * BEAT, kind: 'tick' });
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
    p.flash += (d === 0 ? 0.92 : d === 1 ? 0.5 : d === 2 ? 0.2 : 0) * Math.min(1, h.k);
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
  [S.hook, shotHook], [S.step1, shotStep1], [S.step2, shotStep2], [S.step3, shotStep3], [S.multi, shotMulti], [S.sum, shotSum],
  [S.skins, shotSkins], [S.themes, shotThemes], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

window.renderFrame = async (f) => {
  if (!LOGO) LOGO = await E.img('/assets/img/logo-mark-big.webp');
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
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover (1080×1920; the profile grid shows about y 240–1680, important things inside x 90–990). */
window.renderCover = async () => {
  if (!LOGO) LOGO = await E.img('/assets/img/logo-mark-big.webp');
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], grain: 0.008, vig: 0.4, bloom: 0.3, sat: 1.15, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  // the moment of the hook: the hammer lands on the gift, which is just cracking open – sparks, confetti, the friends
  await backdrop(ctx, 0, { clip: 'sunset', idx: 160, dim: 0.5, glow: '255,120,40', glowAt: [0.5, 0.52] });
  glowAt(ctx, BOX.x, BOX.y - 60, 560, '255,150,60', 0.32);
  rays(ctx, 30, BOX.x, BOX.y - 80, { power: 0.5, n: 20, seed: 3 });
  snow(ctx, 40, { n: 80, seed: 5, alpha: 0.8 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: 3, shutter: 0.3, setup: (dt) => {
    GIFT.set({ at: [BOX.x, BOX.y], voxel: BOX.voxel, rot: [20, 34, -3], t: -1, squash: 0.1, heat: 0 });
    // the hammer right above the bow, about to come down (its grip lower right, outside the 3:4 crop's text)
    E.setHammer({ pos: px(905 + dt * 4, 1010 + dt * 6, 150), rot: [-8, -40, 58 - dt * 2], voxel: 30, pivot: 14, rim: 0.5, heat: 0 });
  } });
  sparks(ctx, HIT1 + 4, HIT1, IMPACT[0] + 40, IMPACT[1] + 60, { n: 60, power: 1.2, life: 30, seed: 2 });
  confetti(ctx, HIT1 + 12, HIT1, BOX.x, BOX.y - 120, { n: 120, power: 1.0, spread: Math.PI * 1.6 });
  for (const [i, x, y, s, r] of [[7, 180, 1000, 104, 0.08], [1, 250, 1200, 120, -0.12], [4, 880, 1210, 120, 0.12]]) head(ctx, i, x, y, s, { rot: r });
  const bottom = ctx.createLinearGradient(0, 1180, 0, 1680);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(0.45, 'rgba(10,7,5,0.6)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.9)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1180, W, 740);
  const top = ctx.createLinearGradient(0, 240, 0, 700);
  top.addColorStop(0, 'rgba(10,7,5,0.6)');
  top.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 240, W, 460);
  type(ctx, '+1 DZIEŃ', 540, 470, { size: 200, maxWidth: 860, fill: YELLOW, lineWidth: 32, rot: -0.03 });
  type(ctx, 'HAMMER+', 540, 640, { size: 150, maxWidth: 860, fill: WHITE, lineWidth: 26, rot: -0.03 });
  type(ctx, 'ZA ZNAJOMEGO', 540, 1420, { size: 130, maxWidth: 860, fill: YELLOW, lineWidth: 24, rot: -0.025 });
  sticker(ctx, 'OD DZIŚ', 300, 790, { size: 70, rot: -0.09 });
  ctx.font = '900 62px Montserrat';
  const w1 = ctx.measureText('HAMMER').width * 1.02;
  const w2 = ctx.measureText('LAUNCHER').width * 1.02;
  const total = 104 + 14 + w1 + 16 + w2;
  const x0 = 540 - total / 2;
  ctx.drawImage(LOGO, x0, 1510, 104, 104);
  type(ctx, 'HAMMER', x0 + 118, 1586, { size: 62, fill: '#ffffff', align: 'left', lineWidth: 13, spacing: 0.02 });
  type(ctx, 'LAUNCHER', x0 + 118 + w1 + 16, 1586, { size: 62, fill: ORANGE, align: 'left', lineWidth: 13, spacing: 0.02 });
  E.finish(3, p);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
