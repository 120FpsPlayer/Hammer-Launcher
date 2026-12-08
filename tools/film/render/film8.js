// „GIVEAWAY: 10× HAMMER+ NA ZAWSZE” – the timeline of TikTok #8 (the giveaway and its two goals). 1080×1920, 60 fps,
// 14 bars of 100 frames (144 BPM, jersey club) = 1400 frames = 23.33 s. The same grid as audio8.py: the hammer smashes
// the gift on beat 2 of bar 0 (frame 25), „ALE NAJPIERW…” drops the music on bar 4 (frame 400), the padlocks slam on
// frames 450 and 475, the drop of the referral beat is on bar 8 (frame 800), the big hammer hit that opens the end card
// on bar 11 (frame 1100). Launcher and website pictures are real recordings (rec-launcher8.js, rec-site8.js); the pet
// and emote shots are real Minecraft + Hammer Client footage (takes/pets → takes/pets8); the gift, the padlocks and
// chains, the crowns, the friends and the checklist are motion graphics.
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, cover, soft, embers, sparks, speedLines, px } = E;

const BEAT = 25;
const BAR = 4 * BEAT;
const S16 = BEAT / 4;
export const TOTAL = 14 * BAR; // 1400 frames
const HIT1 = BEAT;
const S = { hook: 0, winners: BAR, pets: 2 * BAR, more: 3 * BAR, but: 4 * BAR, goal1: 5 * BAR, goal2: 6 * BAR, both: 7 * BAR, invite: 8 * BAR, copy: 9 * BAR, days: 10 * BAR, end: 11 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];
const BLURPLE = ['#e3e6ff', '#9aa2ff', '#6a76ff'];
// the moments the music marks too (audio8.py): the ten crowns on 16ths of bar 1, the ∞, the padlocks, the clicks,
// the friends who get the link, the 1 / 5 / 10 friends of the days beat
const POPS = [0, 2, 4, 6, 8, 9, 10, 11, 12, 13].map((s) => Math.round(s * S16));
const INF = 62;
const LOCKS = [450, 475];
const CLICK_LAUNCHER = 850;
const CLICK_SITE = 925;
const FRIENDS = [975, 981, 988, 994];
const DAYS = [[1000], [1025, 1027, 1029, 1031], [1050, 1052, 1054, 1056, 1058]];
const SUM = 1062;

// ───────────────────────────── footage ─────────────────────────────
const pad5 = (n) => String(n).padStart(5, '0');
// launcher / website recordings: takes/launcher/<clip>/f00000.png … (2560×1600; skorka8 3840×3300)
const LAUNCHER = { plus8: 90, polecaj8: 101, skorka8: 195, motywy8: 150 };
const uiFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad5(clamp(Math.round(i), 0, LAUNCHER[clip] - 1))}.png`);
// real Minecraft + Hammer Client footage, 1366×768 JPEG frames (fox26 / dragon26 30 fps, emotki 20 fps)
const PETS = { fox26: 660, dragon26: 540, emotki: 220, fox: 570 };
const petFrame = (clip, i) => E.img(`/takes/pets8/${clip}/${pad5(clamp(Math.round(i), 0, PETS[clip] - 1))}.jpg`);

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

// ───────────────────────────── helpers (as in film6.js) ─────────────────────────────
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
    group,
  };
})();

// ───────────────────────────── floating windows, the link chip, the pill (as in film6.js) ─────────────────────────────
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

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}

// ───────────────────────────── small drawings of this film ─────────────────────────────
/** Several coloured parts on one line (e.g. „10×” yellow + „HAMMER+” white), shrunk together to fit maxWidth. */
function typeRow(ctx, parts, x, y, { size = 120, maxWidth = 820, align = 'left', lineWidth = null, rot = 0, alpha = 1, scale = 1, gap = 0.25 } = {}) {
  ctx.save();
  ctx.font = `900 ${size}px Montserrat`;
  const widths = parts.map(([str]) => ctx.measureText(str).width);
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
    type(ctx, str, cx, 0, { size: sz, fill, align: 'left', lineWidth: (lineWidth ?? size * 0.13) * k, alpha });
    cx += widths[i] * k + g * k;
  });
  ctx.restore();
  return { width: total, size: sz };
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
      const ay = y - size * 0.02;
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
  ctx.font = `800 ${size}px Montserrat`;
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
  ctx.textBaseline = 'middle';
  arrowText(ctx, str, x - tw / 2, yy + size * 0.05, size);
  ctx.restore();
}

/** A caption of two lines on one dark plate. */
function caption2(ctx, lines, x, y, f, f0, { size = 34, out = null, maxWidth = 680, fills = ['#ffffff', '#ffd23c'] } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = `800 ${size}px Montserrat`;
  let tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (tw + size * 1.4 > maxWidth) {
    size *= (maxWidth - size * 1.4) / tw;
    ctx.font = `800 ${size}px Montserrat`;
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

/** ∞ – Montserrat has no glyph for it, so it is drawn: a thick golden lemniscate that draws itself in, a light runs round it. */
function infinity(ctx, x, y, a, f, f0, { alpha = 1, scale = 1 } = {}) {
  if (f < f0) return;
  const draw = ease.outCubic(prog(f, f0, f0 + 12));
  const k = scale * lerp(1.6, 1, ease.outBack(prog(f, f0, f0 + 9), 2));
  const pts = [];
  const N = 90;
  for (let i = 0; i <= N * draw; i++) {
    const t = (i / N) * Math.PI * 2 - Math.PI / 2;
    const d = 1 + Math.sin(t) ** 2;
    pts.push([(a * Math.cos(t)) / d, (a * Math.sin(t) * Math.cos(t)) / d * 1.25]);
  }
  if (pts.length < 2) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.rotate(-0.04);
  ctx.globalAlpha = alpha * clamp((f - f0 + 1) / 2);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = new Path2D();
  pts.forEach(([px0, py0], i) => (i ? path.lineTo(px0, py0) : path.moveTo(px0, py0)));
  ctx.translate(a * 0.03, a * 0.07);
  ctx.strokeStyle = 'rgba(0,0,0,.55)';
  ctx.lineWidth = a * 0.36;
  ctx.stroke(path);
  ctx.translate(-a * 0.03, -a * 0.07);
  ctx.strokeStyle = '#120b06';
  ctx.lineWidth = a * 0.36;
  ctx.stroke(path);
  const g = ctx.createLinearGradient(0, -a * 0.5, 0, a * 0.5);
  g.addColorStop(0, '#fff3b0');
  g.addColorStop(0.5, '#ffd23c');
  g.addColorStop(1, '#ff9a3c');
  ctx.strokeStyle = g;
  ctx.lineWidth = a * 0.2;
  ctx.shadowColor = `rgba(255,170,60,${0.4 + 0.5 * hit(f, f0 + 12, 10)})`;
  ctx.shadowBlur = a * 0.4;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  // a light that keeps running round it
  if (draw >= 1) {
    const u = ((f - f0) * 0.018) % 1;
    const t = u * Math.PI * 2 - Math.PI / 2;
    const d = 1 + Math.sin(t) ** 2;
    const lx = (a * Math.cos(t)) / d;
    const ly = ((a * Math.sin(t) * Math.cos(t)) / d) * 1.25;
    ctx.globalCompositeOperation = 'lighter';
    const rg = ctx.createRadialGradient(lx, ly, 0, lx, ly, a * 0.35);
    rg.addColorStop(0, 'rgba(255,250,220,.95)');
    rg.addColorStop(0.3, 'rgba(255,210,120,.45)');
    rg.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(lx - a * 0.35, ly - a * 0.35, a * 0.7, a * 0.7);
  }
  ctx.restore();
}

/** A crown as pixel art with a dark outline (the ten winners). */
const CROWN = ['L...L...L', 'GG.GGG.GG', 'GGGGGGGGG', 'GRGGBGGRG', 'GGGGGGGGG', 'DDDDDDDDD'];
function crown(ctx, x, y, size, { rot = 0, alpha = 1, glow = 0, n = null } = {}) {
  const p = size / 9;
  const col = { G: '#ffd23c', L: '#fff3b0', R: '#e8283c', B: '#3c8cff', D: '#e89a1c' };
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  const x0 = -size / 2;
  const y0 = -p * 3;
  if (glow > 0.01) glowAt(ctx, 0, 0, size * 1.3, '255,190,70', 0.7 * glow);
  // shadow, then the outline, then the pixels
  for (const [dx, dy, c, grow] of [[p * 0.5, p * 0.8, 'rgba(0,0,0,.45)', p * 0.35], [0, 0, '#1a1006', p * 0.35]]) {
    ctx.fillStyle = c;
    CROWN.forEach((row, r) => [...row].forEach((k, cI) => k !== '.' && ctx.fillRect(x0 + cI * p - grow + dx, y0 + r * p - grow + dy, p + grow * 2, p + grow * 2)));
  }
  CROWN.forEach((row, r) =>
    [...row].forEach((k, cI) => {
      if (k === '.') return;
      ctx.fillStyle = col[k];
      ctx.fillRect(x0 + cI * p, y0 + r * p, p + 0.5, p + 0.5);
      if (k === 'G' && r === 2) {
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fillRect(x0 + cI * p, y0 + r * p, p + 0.5, p * 0.3);
      }
    }),
  );
  if (n != null) type(ctx, String(n), 0, y0 + p * 6 + size * 0.42, { size: size * 0.32, fill: '#ffffff', lineWidth: size * 0.06 });
  ctx.restore();
}

/** The download mark: an arrow into a tray. */
function downloadIcon(ctx, x, y, s, color = '#ffffff') {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [c, w] of [['#120b06', s * 0.26], [color, s * 0.13]]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.45);
    ctx.lineTo(0, s * 0.12);
    ctx.moveTo(-s * 0.26, -s * 0.12);
    ctx.lineTo(0, s * 0.14);
    ctx.lineTo(s * 0.26, -s * 0.12);
    ctx.moveTo(-s * 0.42, s * 0.18);
    ctx.lineTo(-s * 0.42, s * 0.42);
    ctx.lineTo(s * 0.42, s * 0.42);
    ctx.lineTo(s * 0.42, s * 0.18);
    ctx.stroke();
  }
  ctx.restore();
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

/** An empty checkbox (the goals are goals: nothing is ticked). */
function checkbox(ctx, x, y, s, f, { color = '#ffffff', pulse = 0 } = {}) {
  ctx.save();
  E.roundRect(ctx, x - s / 2 + 3, y - s / 2 + 5, s, s, s * 0.22);
  ctx.fillStyle = 'rgba(0,0,0,.4)';
  ctx.fill();
  E.roundRect(ctx, x - s / 2, y - s / 2, s, s, s * 0.22);
  ctx.fillStyle = 'rgba(20,13,8,.9)';
  ctx.fill();
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.75 + 0.25 * Math.sin(f * 0.16 + pulse);
  ctx.stroke();
  ctx.restore();
}

/** A small step badge, scaled. */
function badge(ctx, n, x, y, f, f0, k = 0.6) {
  if (f < f0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  stepBadge(ctx, n, 0, 0, f, f0);
  ctx.restore();
}

// ───────────────────────────── the padlocks and the chains (3D voxels, in the gift's own units) ─────────────────────────────
const LOCK_V = 0.62; // a padlock voxel is a bit more than half a gift voxel
const LOCK_X = [-2.3, 2.3];
const CHAIN_R = 4.85;
const CHAIN_Y = [1.6, -1.7];
const LOCKS3D = (() => {
  const GOLD = [new THREE.Color('#ffd23c'), new THREE.Color('#f2b52a'), new THREE.Color('#ffe27a')];
  const DARK = new THREE.Color('#2a1a0a');
  const STEEL = [new THREE.Color('#f2f6fa'), new THREE.Color('#c9d3de')];
  const CHAIN = [new THREE.Color('#8e99a7'), new THREE.Color('#6c7684')];
  const cells = [];
  // the chains: rings of links on a square path round the gift; every link is four thin bars (axis-aligned boxes)
  const L = 1.1;
  const Wd = 0.62;
  const T = 0.2;
  for (const [ci, cy] of CHAIN_Y.entries()) {
    const side = 2 * CHAIN_R;
    const n = Math.round((4 * side) / 0.8);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * ((4 * side) / n);
      const k = Math.floor(s / side);
      const u = s - k * side - CHAIN_R;
      // centre, chain direction axis (0 = x, 2 = z) and the outward axis
      const c = [[u, cy, CHAIN_R], [CHAIN_R, cy, -u], [-u, cy, -CHAIN_R], [-CHAIN_R, cy, u]][k];
      const dAxis = k % 2 === 0 ? 0 : 2;
      const nAxis = 2 - dAxis;
      const bAxis = i % 2 === 0 ? 1 : nAxis; // even links stand up, odd links lie flat
      const color = CHAIN[(i + ci) % 2];
      const bars = [
        [0, Wd / 2, L, T],
        [0, -Wd / 2, L, T],
        [L / 2 - T / 2, 0, T, Wd],
        [-(L / 2 - T / 2), 0, T, Wd],
      ];
      for (const [od, ob, sd, sb] of bars) {
        const p = [...c];
        const sz = [T, T, T];
        p[dAxis] += od;
        p[bAxis] += ob;
        sz[dAxis] = sd;
        sz[bAxis] = sb;
        cells.push({ kind: 'chain', chain: ci, p, s: sz, c: color });
      }
    }
  }
  // the padlocks: a body of 7×6×3 with a keyhole, a steel shackle of 5 × 4 above it (lock units, origin = top of the shackle)
  for (const lk of [0, 1]) {
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 6; j++)
        for (let z = 0; z < 3; z++) {
          const front = z === 2;
          const key = front && i === 3 && (j === 2 || j === 3);
          const keyFoot = front && i === 3 && j === 1;
          const rim = j === 5 || j === 0;
          const c = key || keyFoot ? DARK : rim ? GOLD[1] : GOLD[(i + j + lk) % 3 === 0 ? 2 : 0];
          cells.push({ kind: 'lock', lock: lk, shackle: false, q: [i - 3, j - 9, z - 1], c });
        }
    for (let j = 6; j <= 9; j++)
      for (const i of [1, 5]) if (j < 9) cells.push({ kind: 'lock', lock: lk, shackle: true, q: [i - 3, j - 9, 0], c: STEEL[j % 2] });
    for (let i = 1; i <= 5; i++) cells.push({ kind: 'lock', lock: lk, shackle: true, q: [i - 3, 0, 0], c: STEEL[i % 2] });
    // the shackle is two voxels thick (it reads better from the front)
    for (let j = 6; j <= 8; j++) for (const i of [1, 5]) cells.push({ kind: 'lock', lock: lk, shackle: true, q: [i - 3, j - 9, -1], c: STEEL[1] });
  }
  cells.forEach((c) => (c.base = c.c.clone()));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Vector3(0.35, 0.85, 0.55).normalize() }, uAlpha: { value: 1 } },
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
      uniform vec3 uLight; uniform float uAlpha;
      varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        float d = max(dot(n, uLight), 0.0);
        float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float seam = mix(0.72, 1.0, smoothstep(0.0, 0.1, edge));
        vec3 col = vColor * (0.6 + 0.6 * d) * seam;
        vec3 h = normalize(uLight + vView);
        col += vec3(1.0, 0.96, 0.88) * pow(max(dot(n, h), 0.0), 40.0) * 0.55;
        float rim = pow(1.0 - max(dot(n, vView), 0.0), 2.4);
        col += vec3(1.0, 0.7, 0.35) * rim * 0.3;
        gl_FragColor = vec4(col * uAlpha, uAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, cells.length);
  cells.forEach((c, i) => mesh.setColorAt(i, c.c));
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh);
  group.visible = false;
  E.scene.add(group);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qz = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const tmp = new THREE.Color();
  const FLASH = new THREE.Color('#fff4d0');
  const glowCols = [new THREE.Color(), new THREE.Color()];
  return {
    group,
    /** at/voxel/rot: the gift's; chain: frames since the chains snap on (< 0 = none); lock[k]: frames since padlock k
     *  slams on; glow[k] 0…1 with a colour; alpha. */
    set({ at, voxel = 34, rot = [18, 32, 0], chain = 99, lock = [99, 99], glow = [0, 0], glowColor = ['#8a93ff', '#ffb04a'], rattle = [0, 0], alpha = 1 }) {
      group.visible = alpha > 0 && chain >= 0;
      group.position.copy(px(at[0], at[1], 0));
      group.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'XYZ');
      group.scale.setScalar(voxel);
      group.updateMatrixWorld();
      mat.uniforms.uAlpha.value = alpha;
      // the chains: thrown on from far out, they snap tight round the gift while turning
      glowCols[0].set(glowColor[0]);
      glowCols[1].set(glowColor[1]);
      cells.forEach((c, i) => {
        if (c.kind === 'chain') {
          const ch = chain - c.chain * 3;
          if (ch < 0) {
            sc.setScalar(0.0001);
            pos.set(0, 0, 0);
            q.identity();
          } else {
            const ek = lerp(2.0, 1, ease.outBack(clamp(ch / 12), 1.4));
            const ang = (1 - ease.outCubic(clamp(ch / 12))) * Math.PI * 0.6 * (c.chain ? -1 : 1);
            const x = c.p[0] * ek;
            const z = c.p[2] * ek;
            pos.set(x * Math.cos(ang) + z * Math.sin(ang), c.p[1], -x * Math.sin(ang) + z * Math.cos(ang));
            q.setFromAxisAngle(Y, ang);
            sc.set(c.s[0], c.s[1], c.s[2]);
          }
        } else {
          const t = lock[c.lock];
          if (t < -10) {
            sc.setScalar(0.0001);
            pos.set(0, 0, 0);
            q.identity();
          } else {
            // falls in, lands with a squash, the shackle snaps shut two frames later, then the padlock swings and settles
            const drop = t < 0 ? ease.inCubic(clamp((t + 10) / 10)) : 1;
            const fall = (1 - drop) * 14;
            const squash = t >= 0 ? 0.16 * Math.exp(-t / 3) : 0;
            const swing = (t >= 0 ? 0.32 * Math.exp(-t / 14) * Math.sin(t * 0.42) : 0.2 * (1 - drop)) + rattle[c.lock];
            const open = c.shackle && t < 2 ? 1.6 : 0;
            const lx = c.q[0] * LOCK_V;
            const ly = (c.q[1] * LOCK_V + open * LOCK_V) * (1 - squash);
            const lz = c.q[2] * LOCK_V;
            qz.setFromAxisAngle(Z, swing * (c.lock ? -1 : 1));
            pos.set(lx, ly, lz).applyQuaternion(qz);
            pos.x += LOCK_X[c.lock];
            pos.y += CHAIN_Y[0] + 0.25 + fall;
            pos.z += CHAIN_R + 0.4;
            q.copy(qz);
            sc.set(LOCK_V * (1 + squash * 0.5), LOCK_V * (1 - squash), LOCK_V);
            const flash = 0.9 * hit(t, 0, 4);
            const g = clamp(glow[c.lock] + flash);
            tmp.copy(c.base).lerp(flash > glow[c.lock] ? FLASH : glowCols[c.lock], (flash > glow[c.lock] ? 0.55 : 0.32) * g);
            mesh.setColorAt(i, tmp);
          }
        }
        m4.compose(pos, q, sc);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
    /** The screen point of padlock k's body centre (for 2D glows and badges). */
    screen(k) {
      const v = new THREE.Vector3(LOCK_X[k], CHAIN_Y[0] + 0.25 - 6.5 * LOCK_V, CHAIN_R + 0.4).applyMatrix4(group.matrixWorld);
      v.project(E.camera);
      return [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H];
    },
    hide() {
      group.visible = false;
    },
  };
})();

// ───────────────────────────── the hook ─────────────────────────────
const BOX = { x: 540, y: 1030, voxel: 34 };
const IMPACT = [540, 880];
function giftAt(ft, { t = null, at = null, voxel = BOX.voxel, rotY = null, heatK = 1 } = {}) {
  const tt = t ?? (ft - HIT1) / 60;
  const before = ft < HIT1;
  const squash = before ? 0.35 * ease.inCubic(clamp((ft - (HIT1 - 2)) / 2)) : 0;
  const bob = Math.sin(ft * 0.07) * 8;
  const [x, y] = at ?? [BOX.x, BOX.y];
  GIFT.set({ at: [x, y + bob], voxel, rot: [20, rotY ?? 34 + Math.sin(ft * 0.035) * 9, -3], t: before && t == null ? -1 : tt, squash, heat: heatK * (before ? 0.15 * Math.max(0, Math.sin(ft * 0.2)) ** 8 : 0.7 * hit(ft, HIT1, 3)) });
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

/** The stage of the hook (and of the loop's last half second): the warm dark, a glow from the gift, snow. */
function hookStage(ctx, f, ft) {
  darkStage(ctx, f, { at: [540, 900], power: 0.85 });
  const after = ft >= HIT1 ? hit(ft, HIT1, 26) : 0;
  glowAt(ctx, BOX.x, BOX.y - 40, 600, '255,150,60', 0.36 + 0.6 * after);
  rays(ctx, f, BOX.x, BOX.y - 60, { power: 0.3 + 1.6 * after, n: 20, seed: 3 });
}
function headline(ctx, f, alpha = 1, dy = 0, rot = 0) {
  type(ctx, 'SPECJALNY', SAFE.cx, 400 + dy, { size: 96, maxWidth: 800, fill: WHITE, alpha, lineWidth: 14, rot: -0.03 + rot, spacing: 0.04 });
  type(ctx, 'GIVEAWAY!', SAFE.cx, 590 + dy * 1.3, { size: 196, maxWidth: 840, fill: YELLOW, alpha, lineWidth: 24, rot: -0.03 - rot, glow: `rgba(255,150,40,${0.35 * alpha})` });
}
/** „10× HAMMER+” bursts out of the gift. */
function prize(ctx, f, f0, { alpha = 1 } = {}) {
  if (f < f0) return;
  const t = f - f0;
  const e = ease.outBack(clamp(t / 10), 1.9);
  const fromY = BOX.y;
  const s = lerp(0.15, 1, e) * (1 + 0.04 * hit(f, f0 + BEAT * 2, 6));
  type(ctx, '10×', SAFE.cx, lerp(fromY, 560, ease.outCubic(clamp(t / 9))), { size: 250, maxWidth: 830, fill: YELLOW, lineWidth: 28, scale: s, alpha, glow: `rgba(255,150,40,${0.6 * hit(f, f0, 14)})`, rot: -0.03 });
  type(ctx, 'HAMMER+', SAFE.cx, lerp(fromY, 750, ease.outCubic(clamp((t - 2) / 9))), { size: 176, maxWidth: 800, fill: WHITE, lineWidth: 22, scale: lerp(0.15, 1, ease.outBack(clamp((t - 2) / 10), 1.9)), alpha: alpha * clamp((t - 1) / 2), rot: -0.03 });
}

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  hookStage(ctx, f, f);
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
    confetti(ctx, f, 3 * BEAT, 470, 1080, { n: 70, power: 0.8, seed: 21 });
    ring(ctx, BOX.x, BOX.y - 40, f, HIT1, { r0: 60, r1: 620, width: 30, frames: 16, color: '255,220,160' });
  }
  if (t < 0) headline(ctx, f);
  else if (t < 9) {
    const u = ease.outCubic(t / 9);
    headline(ctx, f, 1 - u, -360 * u, 0.12 * u);
  }
  stickerIn(ctx, 'GIVEAWAY', SAFE.cx, 300, f, HIT1 + 4, { size: 76, rot: -0.06 });
  prize(ctx, f, HIT1 + 1);
  slam(ctx, 'NA ZAWSZE', SAFE.low, 940, f, 2 * BEAT, { size: 140, maxWidth: 660, fill: ORANGE, from: 3, lineWidth: 18, rot: -0.03 });
  infinity(ctx, SAFE.low, 1085, 120, f, INF);
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── 10 winners ─────────────────────────────
const CROWNS = Array.from({ length: 10 }, (_, i) => [196 + (i % 5) * 135, i < 5 ? 724 : 902]);
async function shotWinners(ctx, f, p) {
  const lf = f - S.winners;
  darkStage(ctx, f, { at: [470, 760], power: 0.8 + 0.5 * hit(lf, POPS[9], 20) });
  snow(ctx, f, { n: 60, seed: 21, alpha: 0.6 });
  embers(ctx, f, { n: 34, seed: 22, alpha: 0.7 });
  E.hideAll3d();
  const last = POPS[POPS.length - 1];
  slam(ctx, '10', SAFE.cx, 440, f, S.winners, { size: 260, fill: YELLOW, from: 3, lineWidth: 30, rot: -0.03, scale: 1 + 0.06 * hit(lf, last, 6), glow: `rgba(255,150,40,${0.6 * hit(lf, last, 12)})` });
  slam(ctx, 'ZWYCIĘZCÓW', SAFE.cx, 570, f, S.winners + 3, { size: 120, maxWidth: 820, fill: WHITE, from: 3, lineWidth: 16, rot: -0.03 });
  for (let i = 0; i < 10; i++) {
    const t0 = S.winners + POPS[i];
    if (f < t0) continue;
    const e = ease.outBack(prog(f, t0, t0 + 8), 2.6);
    const [x, y] = CROWNS[i];
    const bob = Math.sin((lf / BEAT) * Math.PI + i * 0.7) * 4;
    crown(ctx, x, y + bob, 120 * e, { rot: (hash(i * 3) - 0.5) * 0.18 + 0.3 * (1 - e), glow: hit(f, t0, 8), n: i + 1 });
    ring(ctx, x, y, f, t0, { r0: 30, r1: 120, frames: 12 });
    sparks(ctx, f, t0, x, y - 20, { n: 14, power: 0.55, life: 20, seed: 30 + i });
  }
  stickerIn(ctx, 'BEZ LIMITU CZASU', SAFE.low, 1062, f, S.winners + 2 * BEAT, { size: 52, rot: -0.07 });
  caption(ctx, 'każdy z nich wygrywa Hammer+ na zawsze', SAFE.low, 1196, f, S.winners + 8, { size: 32 });
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── what Hammer+ is: real footage ─────────────────────────────
// game windows: a crop of the 1366×768 picture around the player (and the pet); no HUD in the pet takes
const PET_CROP = { fox: [490, 250, 520, 518], dragon: [440, 120, 560, 560], emote: [383, 72, 600, 610] };
async function petShot(ctx, f, p, { lf, clip, idx, crop, side = 1, word, name, cap, glowColor = '#ffb640' }) {
  darkStage(ctx, f, { at: [540, 900], power: 0.8 });
  snow(ctx, f, { n: 40, seed: 31 + side, alpha: 0.45 });
  E.hideAll3d();
  const e = ease.outExpo(prog(lf, 0, 10));
  const image = await petFrame(clip, idx);
  floatWin(win, image, f, lf, {
    crop,
    z: -500 * (1 - e),
    glowColor,
    sweepAt: 2,
    cam: [
      { t: 0, w: 760, rot: [12, 24 * side, -4 * side], poi: [0.5, 0.5], at: [540, 960] },
      { t: 10, w: 900, rot: [6, 9 * side, -1.5 * side], poi: [0.5, 0.5], at: [540, 930], ease: ease.outExpo },
      { t: 50, w: 960, rot: [4, -2 * side, 0], poi: [0.5, 0.5], at: [540, 930] },
    ],
  });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 8, seed: 50 + side, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 560, 0.72);
  return { word, name, cap };
}

async function shotPets(ctx, f, p) {
  const lf = f - S.pets;
  const second = lf >= 2 * BEAT;
  // Lisek trots beside the player (fox26 330 → 355, real speed); Smoczek flies by the head (dragon26 152 → 177)
  if (!second) await petShot(ctx, f, p, { lf, clip: 'fox26', idx: 330 + lf * 0.5, crop: PET_CROP.fox, side: 1 });
  else await petShot(ctx, f, p, { lf: lf - 2 * BEAT, clip: 'dragon26', idx: 152 + (lf - 2 * BEAT) * 0.5, crop: PET_CROP.dragon, side: -1 });
  plusBadge(ctx, SAFE.cx, 292, f, S.pets, 0.8);
  slam(ctx, 'ZWIERZAK U BOKU', SAFE.cx, 450, f, S.pets + 1, { size: 104, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
  stickerIn(ctx, second ? 'SMOCZEK' : 'LISEK', 290, 640, f, S.pets + (second ? 2 * BEAT : 0) + 3, { size: 58, rot: second ? 0.06 : -0.07 });
  if (!second) caption(ctx, 'Lisek chodzi za Tobą po świecie', SAFE.low, 1210, f, S.pets + 8, { size: 32, out: S.pets + 2 * BEAT });
  else caption(ctx, 'Smoczek lata przy głowie', SAFE.low, 1210, f, S.pets + 2 * BEAT + 4, { size: 32 });
  p.bloom = 0.32;
  p.sat = 1.1;
}

// skorka8: clicks at take frames 18 (flame cape), 43 (angel wings), 68 (halo) → onto beat 3 of bar 3 at 2.5×
const SKIN_CROP8 = [846, 354, 996, 1146];
// motywy8: themes switch at take frames 25, 50, 75, 100, 125; picker line blurred, nothing below the cards
const THEME_CROP8 = [470, 84, 2090, 640];
const PICKER8 = [700, 584, 310, 48];
async function shotMore(ctx, f, p) {
  const lf = f - S.more;
  const part = Math.min(3, Math.floor(lf / BEAT));
  if (part < 2) {
    // the emote wheel (H), „Taniec” is picked; then the dance – real game footage (emotki, 20 fps)
    const pl = lf - part * BEAT;
    const idx = part === 0 ? 38 + pl * 1.0 : 92 + pl * 0.5;
    await petShot(ctx, f, p, { lf: pl, clip: 'emotki', idx, crop: PET_CROP.emote, side: part === 0 ? 1 : -1, glowColor: '#ffc23c' });
    plusBadge(ctx, SAFE.cx, 292, f, S.more, 0.8);
    slam(ctx, 'EMOTKI W GRZE', SAFE.cx, 450, f, S.more + 1, { size: 110, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 15 });
    caption(ctx, 'widzą je gracze z Hammer Client', SAFE.low, 1210, f, S.more + 6, { size: 32 });
  } else if (part === 2) {
    const pl = lf - 2 * BEAT;
    darkStage(ctx, f, { at: [540, 900], power: 0.8 });
    embers(ctx, f, { n: 26, seed: 11, alpha: 0.8 });
    E.hideAll3d();
    const image = await uiFrame('skorka8', 10.5 + pl * 2.5);
    floatWin(win, image, f, pl, {
      glowColor: '#ffb640',
      sweepAt: 200,
      crop: SKIN_CROP8,
      cam: [
        { t: 0, w: 1000, rot: [10, -22, 3], poi: [0.5, 0.42], at: [540, 900] },
        { t: 8, w: 860, rot: [6, -8, 1], poi: [0.5, 0.42], at: [540, 900], ease: ease.outExpo },
        { t: 25, w: 900, rot: [5, 6, -1], poi: [0.5, 0.4], at: [540, 900] },
      ],
    });
    E.draw3d(ctx, {});
    scrim(ctx, 160, 560, 0.62);
    plusBadge(ctx, SAFE.cx, 292, f, S.more + 2 * BEAT, 0.8);
    slam(ctx, 'PELERYNY', SAFE.cx, 450, f, S.more + 2 * BEAT + 1, { size: 140, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 18, out: S.more + 2 * BEAT + 13, outFrames: 2 });
    slam(ctx, 'SKRZYDŁA', SAFE.cx, 450, f, S.more + 2 * BEAT + 13, { size: 140, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 18 });
    caption(ctx, 'tylko wygląd – zero przewagi w grze', SAFE.low, 1210, f, S.more + 2 * BEAT + 2, { size: 32 });
  } else {
    // moving themes, four switches in one beat; then the tape stops into „ALE NAJPIERW…”
    const pl = lf - 3 * BEAT;
    const stop = prog(lf, 87, 100);
    const idx = pl < 12 ? 20 + pl * 4 : 20 + 48 + (pl - 12) * 4 * (1 - stop * 0.8);
    darkStage(ctx, f, { at: [540, 900], power: 0.8 * (1 - stop * 0.6) });
    E.hideAll3d();
    const image = masked(await uiFrame('motywy8', Math.min(149, idx)), [PICKER8]);
    const glows = ['#ff5a28', '#3ce6c8', '#ff78be', '#be8cff'];
    floatWin(win, image, f, pl, {
      crop: THEME_CROP8,
      glowColor: glows[clamp(Math.floor((idx - 25) / 25), 0, 3)],
      sweepAt: 200,
      cam: [
        { t: 0, w: 900, rot: [12, 22, -3], poi: [0.5, 0.5], at: [540, 860] },
        { t: 8, w: 1040, rot: [8, 8, -1], poi: [0.5, 0.5], at: [540, 840], ease: ease.outExpo },
        { t: 12, w: 1060, rot: [7, 5, 0], poi: [0.5, 0.5], at: [540, 840] },
        { t: 25, w: 820, rot: [18, -8, 4], poi: [0.5, 0.5], at: [540, 900], ease: ease.inCubic },
      ],
    });
    E.draw3d(ctx, {});
    scrim(ctx, 160, 560, 0.62);
    plusBadge(ctx, SAFE.cx, 292, f, S.more + 3 * BEAT, 0.8);
    slam(ctx, 'RUCHOME MOTYWY', SAFE.cx, 450, f, S.more + 3 * BEAT + 1, { size: 110, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
    if (stop > 0) {
      ctx.fillStyle = `rgba(6,4,3,${0.75 * stop ** 1.4})`;
      ctx.fillRect(0, 0, W, H);
      p.sat *= 1 - 0.6 * stop;
      p.zoom *= 1 - 0.05 * stop;
    }
  }
  p.bloom = 0.32;
  p.sat *= 1.1;
}

// ───────────────────────────── the goals: the gift in chains, two padlocks ─────────────────────────────
// the gift and its padlocks over bars 4–7: where it stands, how big, how it is turned
const LOCK_CAM = [
  { t: 400, at: [540, 990], voxel: 42, ry: 22 },
  { t: 500, at: [540, 990], voxel: 42, ry: 22 },
  { t: 510, at: [630, 1070], voxel: 41, ry: 10, ease: ease.outExpo },
  { t: 600, at: [630, 1070], voxel: 41, ry: 14 },
  { t: 610, at: [440, 1070], voxel: 41, ry: 24, ease: ease.outExpo },
  { t: 700, at: [440, 1070], voxel: 41, ry: 20 },
];
const rattle = (ft, g0) => [g0 + BEAT, g0 + 3 * BEAT].reduce((s, r) => s + (ft >= r ? 0.14 * Math.exp(-(ft - r) / 9) * Math.sin((ft - r) * 0.7) : 0), 0);
function lockedGift(f, dt = 0) {
  const ft = f + dt;
  const c = kf(ft, LOCK_CAM);
  const bob = Math.sin(ft * 0.07) * 6;
  const shake = hit(ft, LOCKS[0], 4) * 10 + hit(ft, LOCKS[1], 4) * 10;
  const at = [c.at[0] + noise(ft * 2, 7) * shake, c.at[1] + bob + noise(ft * 2.3, 8) * shake];
  const rot = [14, c.ry + Math.sin(ft * 0.03) * 4, -3];
  GIFT.set({ at, voxel: c.voxel, rot, t: -1, squash: 0, heat: 0 });
  const g0 = f >= S.goal1 && f < S.goal2 ? 0.55 + 0.25 * Math.sin(ft * 0.25) : 0;
  const g1 = f >= S.goal2 && f < S.both ? 0.55 + 0.25 * Math.sin(ft * 0.25) : 0;
  LOCKS3D.set({ at, voxel: c.voxel, rot, chain: ft - S.but - 2, lock: [ft - LOCKS[0], ft - LOCKS[1]], glow: [g0, g1], rattle: [rattle(ft, S.goal1), rattle(ft, S.goal2)] });
}

async function shotBut(ctx, f, p) {
  const lf = f - S.but;
  darkStage(ctx, f, { at: [540, 900], power: 0.55 + 0.3 * hit(f, LOCKS[0], 10) + 0.3 * hit(f, LOCKS[1], 10), rays: false });
  snow(ctx, f, { n: 50, seed: 41, alpha: 0.5, speed: 0.6 });
  glowAt(ctx, 540, 1000, 520, '255,150,60', 0.25);
  E.hideAll3d();
  E.draw3d(ctx, { samples: lf < 14 || (f >= LOCKS[0] - 6 && f < LOCKS[1] + 6) ? 4 : 1, shutter: 0.6, setup: (dt) => lockedGift(f, dt) });
  for (const [k, t0] of LOCKS.entries()) {
    if (f < t0) continue;
    const [x, y] = LOCKS3D.screen(k);
    sparks(ctx, f, t0, x, y - 40, { n: 60, power: 1.0, life: 26, seed: 60 + k, color: '230,240,255' });
    ring(ctx, x, y, f, t0, { r0: 40, r1: 260, frames: 14, color: '220,230,255', width: 14 });
    badge(ctx, k + 1, x - 92, y - 70, f, t0 + 2, 0.5);
  }
  slam(ctx, 'ALE NAJPIERW…', SAFE.cx, 380, f, S.but, { size: 124, maxWidth: 820, fill: WHITE, from: 2.4, lineWidth: 17, rot: -0.03 });
  slam(ctx, '2 CELE', SAFE.cx, 600, f, LOCKS[0], { size: 210, maxWidth: 820, fill: YELLOW, from: 3, lineWidth: 26, rot: -0.03, scale: 1 + 0.05 * hit(f, LOCKS[1], 5) });
  caption(ctx, 'giveaway rusza, gdy osiągniemy oba', SAFE.low, 1210, f, LOCKS[1] + 4, { size: 32 });
  p.sat = 0.92;
  p.contrast = 1.08;
  p.vig = 0.5;
}

async function shotGoal(ctx, f, p, k) {
  const g0 = k === 0 ? S.goal1 : S.goal2;
  const lf = f - g0;
  darkStage(ctx, f, { at: [540, 800], power: 0.6, rays: false });
  snow(ctx, f, { n: 50, seed: 42 + k, alpha: 0.5, speed: 0.8 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: lf < 10 ? 4 : 1, shutter: 0.6, setup: (dt) => lockedGift(f, dt) });
  const [lx, ly] = LOCKS3D.screen(k);
  glowAt(ctx, lx, ly, 300, k === 0 ? '90,100,255' : '255,140,40', 0.26 + 0.08 * Math.sin(f * 0.25));
  badge(ctx, k + 1, lx - 100, ly - 76, f, g0 - 1, 0.52);
  ring(ctx, lx, ly, f, g0 + BEAT, { r0: 60, r1: 240, frames: 14, color: k === 0 ? '170,180,255' : '255,200,120', width: 10 });
  ring(ctx, lx, ly, f, g0 + 3 * BEAT, { r0: 60, r1: 240, frames: 14, color: k === 0 ? '170,180,255' : '255,200,120', width: 10 });
  embers(ctx, f + 300, { n: 10, seed: 70 + k, alpha: 0.6, color: k === 0 ? [150, 160, 255] : [255, 170, 70] });
  stickerIn(ctx, `CEL ${k + 1}`, SAFE.cx, 300, f, g0, { size: 68, rot: k ? 0.06 : -0.06, colors: k === 0 ? ['#9aa2ff', '#6a76ff'] : ['#ffb24a', '#ff7f1c'] });
  const pulse = 1 + 0.035 * hit(f, g0 + 2 * BEAT, 6);
  if (f >= g0 + 4) {
    const e = ease.outExpo(prog(f, g0 + 4, g0 + 10));
    typeRow(ctx, k === 0 ? [['100', YELLOW], ['OSÓB', WHITE]] : [['80', YELLOW], ['POBRAŃ', WHITE]], SAFE.cx, 520, { size: 196, maxWidth: 820, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp((f - g0 - 3) / 2), rot: -0.03 });
  }
  if (f >= g0 + 8) {
    const e = ease.outExpo(prog(f, g0 + 8, g0 + 16));
    const al = clamp((f - g0 - 7) / 3);
    ctx.save();
    ctx.globalAlpha = al;
    ctx.translate(0, (1 - e) * 30);
    const word = k === 0 ? 'NA DISCORDZIE' : 'HAMMER LAUNCHERA';
    ctx.font = '900 80px Montserrat';
    const tw = Math.min(ctx.measureText(word).width, 640);
    const icon = 92;
    const x0 = SAFE.cx - (icon + 22 + tw) / 2;
    if (k === 0) discordMark(ctx, await getDiscord(), x0 + icon / 2, 640, icon);
    else downloadIcon(ctx, x0 + icon / 2, 636, icon * 0.95);
    type(ctx, word, x0 + icon + 22, 668, { size: 80, maxWidth: 640, fill: k === 0 ? BLURPLE : ORANGE, align: 'left', lineWidth: 12, rot: -0.02 });
    ctx.restore();
  }
  p.zoom *= 1 + 0.04 * ease.inOut(prog(lf, 0, BAR)); // a slow push towards the padlock
  p.sat = 1.05;
  p.contrast = 1.06;
  p.vig = 0.42;
}
const shotGoal1 = (ctx, f, p) => shotGoal(ctx, f, p, 0);
const shotGoal2 = (ctx, f, p) => shotGoal(ctx, f, p, 1);

/** The two goals as a checklist: two empty boxes. */
async function checklist(ctx, f, f0, x, y, { w = 820, alpha = 1, k = 1 } = {}) {
  if (f < f0) return;
  const e = ease.outBack(prog(f, f0, f0 + 10), 1.5);
  const h = 250;
  ctx.save();
  ctx.globalAlpha = alpha * clamp((f - f0 + 1) / 3);
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(lerp(0.7, 1, e) * k, lerp(0.7, 1, e) * k);
  ctx.rotate(-0.02);
  ctx.translate(-w / 2, -h / 2);
  E.roundRect(ctx, 8, 12, w, h, 34);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, 0, 0, w, h, 34);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2a1d12');
  g.addColorStop(1, '#170f09');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffb04a';
  ctx.stroke();
  ctx.fillStyle = '#ffb04a';
  ctx.font = '800 28px Montserrat';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('WARUNKI GIVEAWAYA – CELE', 40, 52);
  const mark = await getDiscord();
  const rows = [
    [f0 + 6, (cx, cy) => discordMark(ctx, mark, cx, cy, 64, { color: '#9aa2ff' }), ['100 osób', ' na Discordzie']],
    [f0 + 13, (cx, cy) => downloadIcon(ctx, cx, cy, 62, '#ffb04a'), ['80 pobrań', ' launchera']],
  ];
  rows.forEach(([r0, icon, [a, b]], i) => {
    if (f < r0) return;
    const ry = 112 + i * 92;
    const re = ease.outExpo(prog(f, r0, r0 + 8));
    ctx.save();
    ctx.globalAlpha *= clamp((f - r0 + 1) / 3);
    ctx.translate((1 - re) * 40, 0);
    checkbox(ctx, 68, ry, 56, f, { pulse: i * 1.7 });
    icon(140, ry);
    ctx.textBaseline = 'middle';
    ctx.font = '900 50px Montserrat';
    const wa = ctx.measureText(a).width;
    ctx.fillStyle = '#ffd23c';
    ctx.fillText(a, 194, ry + 3);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 45px Montserrat';
    ctx.fillText(b, 194 + wa, ry + 3);
    ctx.restore();
  });
  ctx.restore();
}

async function shotBoth(ctx, f, p) {
  const lf = f - S.both;
  const build = prog(lf, 3 * BEAT, BAR);
  darkStage(ctx, f, { at: [540, 700], power: 0.7 + 0.8 * build });
  snow(ctx, f, { n: 60, seed: 43, alpha: 0.6, speed: 1 + 3 * build * build });
  embers(ctx, f, { n: 30 + Math.round(40 * build), seed: 44, alpha: 0.7, speed: 1 + 1.5 * build });
  if (build > 0) speedLines(ctx, f, { cx: 470, cy: 900, alpha: 0.45 * build, n: 50, inner: 300, color: '255,200,120' });
  E.hideAll3d();
  // the locked gift stays small below, still in chains
  E.draw3d(ctx, { setup: () => {
    const at = [470, 1150 + Math.sin(f * 0.07) * 6];
    const rot = [20, 30 + Math.sin(f * 0.03) * 6, -3];
    GIFT.set({ at, voxel: 22, rot, t: -1, alpha: 1 });
    LOCKS3D.set({ at, voxel: 22, rot, chain: 99, lock: [99, 99], glow: [0.3 + 0.3 * Math.sin(f * 0.2), 0.3 + 0.3 * Math.sin(f * 0.2 + 1.5)] });
  } });
  slam(ctx, 'OBA CELE', SAFE.cx, 340, f, S.both + BEAT, { size: 130, maxWidth: 820, fill: WHITE, from: 3, lineWidth: 17, rot: -0.03 });
  slam(ctx, '= START GIVEAWAYA!', SAFE.cx, 470, f, S.both + 2 * BEAT, { size: 110, maxWidth: 820, fill: YELLOW, from: 3, lineWidth: 15, rot: -0.03 });
  await checklist(ctx, f, S.both, 130, 528, { w: 820 });
  stickerIn(ctx, 'JAK POMÓC?', SAFE.low, 930, f, S.both + 3 * BEAT, { size: 76, rot: -0.06 });
  p.zoom *= 1 + 0.07 * build * build;
  p.shift[0] += noise(f * 2.1, 3) * 12 * build * build;
  p.shift[1] += noise(f * 2.7, 4) * 12 * build * build;
  p.split += 3 * build * build;
  p.flash += 0.6 * prog(lf, BAR - 8, BAR) ** 2;
  p.sat = 1.1;
}

// ───────────────────────────── how you help: invite friends (real launcher + website) ─────────────────────────────
// plus8: the Hammer+ page; the „Zaproś znajomego” card, „Mój link polecający” clicked at take frame 36 → frame 850
const PLUS8 = { crop: [480, 90, 2060, 1180] };
async function shotInvite(ctx, f, p) {
  const lf = f - S.invite;
  darkStage(ctx, f, { at: [540, 900], power: 0.9 + 0.8 * hit(f, S.invite, 20) });
  snow(ctx, f, { n: 50, seed: 51, alpha: 0.55, burst: { f: S.invite, x: 540, y: 900 } });
  confetti(ctx, f, S.invite, 540, 800, { n: 120, power: 1.2, seed: 8 });
  shockwave(ctx, f, S.invite, 540, 900);
  E.hideAll3d();
  const enter = ease.outExpo(prog(lf, 0, 12));
  const image = await uiFrame('plus8', Math.max(0, lf - 14));
  floatWin(win, image, f, lf, {
    crop: PLUS8.crop,
    z: -700 * (1 - enter),
    glowColor: '#ffc23c',
    sweepAt: 4,
    cam: [
      { t: 0, w: 900, rot: [14, -20, 3], poi: [0.5, 0.5], at: [540, 980] },
      { t: 12, w: 1180, rot: [8, -9, 1], poi: [0.5, 0.48], at: [540, 960], ease: ease.outExpo },
      { t: 24, w: 1230, rot: [7, -6, 1], poi: [0.55, 0.5], at: [540, 960] },
      { t: 38, w: 2000, rot: [6, 4, 0], poi: [0.74, 0.76], at: [540, 990], ease: ease.inOut },
      { t: 50, w: 2350, rot: [5, 6, -1], poi: [0.64, 0.9], at: [540, 1000], ease: ease.inOut },
      { t: 76, w: 2420, rot: [5, 8, -1], poi: [0.65, 0.89], at: [540, 1000] },
      { t: 100, w: 2150, rot: [6, 10, -1], poi: [0.7, 0.82], at: [540, 1000] },
    ],
  });
  E.draw3d(ctx, {});
  ring(ctx, 540, 1000, f, CLICK_LAUNCHER, { r0: 30, r1: 200, frames: 16, width: 12 });
  embers(ctx, f + 300, { n: 8, seed: 52, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 640, 0.75);
  slam(ctx, 'ZAPRASZAJ', SAFE.cx, 360, f, S.invite, { size: 150, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 19 });
  slam(ctx, 'ZNAJOMYCH', SAFE.cx, 520, f, S.invite + 3, { size: 150, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 19 });
  captionArrow(ctx, 'Hammer+ → Mój link polecający', SAFE.low, 1210, f, S.invite + BEAT, { size: 38 });
  p.bloom = 0.32;
  p.contrast = 1.05;
  p.sat = 1.12;
}

// polecaj8: the website's /polecaj card; „Kopiuj” clicked at take frame 28 → frame 925; the page's own toast follows
const SITE8 = { crop: [120, 180, 2320, 1380] };
const FRIEND_SEATS = [[210, 1090], [350, 1060], [490, 1090], [630, 1060]];
async function shotCopy(ctx, f, p) {
  const lf = f - S.copy;
  darkStage(ctx, f, { at: [540, 900], power: 0.8 });
  snow(ctx, f, { n: 40, seed: 53, alpha: 0.5 });
  E.hideAll3d();
  const image = await uiFrame('polecaj8', lf + 3);
  const away = ease.inOut(prog(lf, 2 * BEAT, 2 * BEAT + 14));
  floatWin(win, image, f, lf, {
    crop: SITE8.crop,
    alpha: 1 - 0.55 * away,
    cam: [
      { t: 0, w: 1250, rot: [12, -22, 3], poi: [0.3, 0.3], at: [560, 1000] },
      { t: 8, w: 1700, rot: [8, -12, 1], poi: [0.2, 0.2], at: [540, 960], ease: ease.outExpo },
      { t: 13, w: 1760, rot: [7, -9, 1], poi: [0.22, 0.2], at: [540, 960] },
      { t: 23, w: 2300, rot: [6, -5, 0], poi: [0.77, 0.3], at: [540, 990], ease: ease.inOut },
      { t: 36, w: 2400, rot: [5, 3, -1], poi: [0.8, 0.33], at: [540, 990], ease: ease.inOut },
      { t: 50, w: 1700, rot: [7, 9, -1], poi: [0.5, 0.75], at: [560, 1000], ease: ease.inOut },
      { t: 100, w: 1500, rot: [9, 14, -2], poi: [0.5, 0.7], at: [560, 1020] },
    ],
  });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 8, seed: 54, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 160, 640, 0.75);
  slam(ctx, 'SKOPIUJ LINK', SAFE.cx, 380, f, S.copy, { size: 140, maxWidth: 820, fill: WHITE, from: 3, skew: -0.08, lineWidth: 18 });
  slam(ctx, 'I WYŚLIJ ZNAJOMYM', SAFE.cx, 530, f, S.copy + 2 * BEAT, { size: 104, maxWidth: 820, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 15 });
  // the copied link jumps out of the page (beat 3) and goes out to the friends (beat 4)
  const c0 = S.copy + 2 * BEAT;
  if (f >= c0) {
    const e = ease.outBack(prog(f, c0, c0 + 10), 1.7);
    linkChip(ctx, lerp(560, 540, e), lerp(980, 720, ease.outCubic(prog(f, c0, c0 + 10))), { scale: lerp(0.6, 0.98, e), rot: -0.04, done: prog(f, c0 + 6, c0 + 14) });
  }
  FRIENDS.forEach((t0, i) => {
    if (f < t0 - 4) return;
    const [x, y] = FRIEND_SEATS[i];
    // a copy of the link flies from the chip to the friend, the friend pops in
    const u = prog(f, t0 - 4, t0);
    if (u < 1) linkChip(ctx, lerp(540, x, ease.inCubic(u)), lerp(720, y, ease.inCubic(u)), { scale: lerp(0.5, 0.15, u), alpha: 0.8 });
    if (f >= t0) {
      const e = ease.outBack(prog(f, t0, t0 + 8), 2.6);
      head(ctx, i + 2, x, y - Math.abs(Math.sin((f - t0) * 0.12)) * 6, 104 * e, { rot: (hash(i * 5) - 0.5) * 0.2, glow: 0.8 * hit(f, t0, 6) });
      ring(ctx, x, y, f, t0, { r0: 30, r1: 130, frames: 12 });
    }
  });
  caption(ctx, 'link bierzesz z hammerclient.com/polecaj', SAFE.low, 1214, f, S.copy + 4, { size: 30, out: S.copy + 2 * BEAT + 10 });
  p.bloom = 0.3;
  p.contrast = 1.05;
  p.sat = 1.1;
}

// ───────────────────────────── +1 day per friend: 1 = 1, 5 = 5, 10 = 10 ─────────────────────────────
// three columns inside x 130–810; the heads pop on the sounds of audio8.py (the bigger groups two at a time)
const COLS = [
  { x: 245, label: '1 OSOBA', num: '1', unit: 'DZIEŃ', times: DAYS[0], heads: [[0, 686, 112]] },
  { x: 470, label: '5 OSÓB', num: '5', unit: 'DNI', times: [DAYS[1][0], ...DAYS[1]], heads: [[-35, 660, 68], [35, 660, 68], [-70, 722, 68], [0, 722, 68], [70, 722, 68]] },
  { x: 695, label: '10 OSÓB', num: '10', unit: 'DNI', times: DAYS[2].flatMap((t) => [t, t]), heads: [[0, 612, 48], [-26, 650, 48], [26, 650, 48], [-52, 688, 48], [0, 688, 48], [52, 688, 48], [-78, 726, 48], [-26, 726, 48], [26, 726, 48], [78, 726, 48]] },
];
async function shotDays(ctx, f, p) {
  const lf = f - S.days;
  const build = prog(lf, 3 * BEAT, BAR);
  darkStage(ctx, f, { at: [470, 760], power: 0.8 + 0.6 * build });
  snow(ctx, f, { n: 60, seed: 61, alpha: 0.6, speed: 1 + 2.5 * build * build });
  embers(ctx, f, { n: 34 + Math.round(30 * build), seed: 62, alpha: 0.7, speed: 1 + build });
  if (build > 0) speedLines(ctx, f, { cx: 470, cy: 760, alpha: 0.4 * build * build, n: 50, inner: 360, color: '255,200,120' });
  E.hideAll3d();
  slam(ctx, '+1 DZIEŃ HAMMER+', SAFE.cx, 336, f, S.days, { size: 124, maxWidth: 820, fill: YELLOW, from: 3, lineWidth: 17, rot: -0.03 });
  slam(ctx, 'ZA KAŻDĄ OSOBĘ', SAFE.cx, 452, f, S.days + 3, { size: 104, maxWidth: 820, fill: WHITE, from: 3, lineWidth: 15, rot: -0.03 });
  let hi = 0;
  COLS.forEach((c) => {
    const times = c.times;
    const t0 = times[0];
    if (f < t0) {
      hi += c.heads.length;
      return;
    }
    type(ctx, c.label, c.x, 562, { size: 40, maxWidth: 210, fill: '#ffffff', lineWidth: 8, alpha: clamp((f - t0 + 1) / 3) });
    c.heads.forEach((h, k) => {
      const at = times[Math.min(times.length - 1, k)];
      if (f < at) return;
      const e = ease.outBack(prog(f, at, at + 7), 2.6);
      const b = Math.abs(Math.sin(((f - S.days) / BEAT) * Math.PI + k * 0.4)) * 6 * build;
      head(ctx, hi + k, c.x + h[0], h[1] - b, h[2] * e, { rot: (hash(hi + k) - 0.5) * 0.16, glow: 0.7 * hit(f, at, 6) });
    });
    hi += c.heads.length;
    const n0 = times[times.length - 1];
    if (f >= n0) {
      const k = 1 + 0.12 * hit(f, n0, 4);
      type(ctx, '=', c.x, 806, { size: 54, fill: ORANGE, lineWidth: 8, alpha: clamp((f - n0 + 1) / 3) });
      type(ctx, c.num, c.x, 910, { size: 130, fill: YELLOW, lineWidth: 18, scale: lerp(2, 1, ease.outExpo(prog(f, n0, n0 + 6))) * k, rot: -0.03, glow: `rgba(255,150,40,${0.5 * hit(f, n0, 10)})` });
      type(ctx, c.unit, c.x, 964, { size: 48, maxWidth: 200, fill: WHITE, lineWidth: 9, alpha: clamp((f - n0) / 3), rot: -0.03 });
    }
  });
  stickerIn(ctx, 'DNI SIĘ SUMUJĄ', SAFE.low, 1050, f, SUM, { size: 58, rot: -0.07 });
  caption2(ctx, ['każdy znajomy to nowe pobranie', '= bliżej giveawaya!'], SAFE.low, 1176, f, S.days + 10, { size: 30 });
  p.zoom *= 1 + 0.06 * build * build;
  p.shift[0] += noise(f * 2.1, 3) * 12 * build * build;
  p.shift[1] += noise(f * 2.7, 4) * 12 * build * build;
  p.split += 3 * build * build;
  p.flash += 0.6 * prog(lf, BAR - 8, BAR) ** 2;
  p.sat = 1.12;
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
  const rest = px(860, 1740 + fl, 0);
  E.setHammer({ pos: start.lerp(rest, down), rot: [lerp(0, 14, down), lerp(-24, 30, down) + Math.sin(ft * 0.022) * 24 * down, rz + Math.sin(ft * 0.018) * 5 * down], voxel: lerp(36, 24, down), pivot: 14, heat: 0.8 * hit(ft, S.end, 4), rim: 0.75 });
}

async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [540, 560], power: 0.8 + 0.7 * hit(f, S.end, 16) });
  snow(ctx, f, { n: 70, seed: 31, alpha: 0.6, burst: { f: S.end, x: TITLE_HIT[0], y: TITLE_HIT[1] } });
  embers(ctx, f, { n: 46, seed: 41, alpha: 0.8 });
  shockwave(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1] + 20);
  confetti(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 130, power: 1.2, seed: 15 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3 });
  sparks(ctx, f, S.end, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  const X = 130;
  stickerIn(ctx, 'GIVEAWAY', 400, 296, f, S.end, { size: 70, rot: -0.07 });
  // the brand, small, right of the sticker
  const inA = clamp((t - 4) / 6);
  type(ctx, 'HAMMER', 760, 284, { size: 36, fill: '#ffffff', lineWidth: 7, alpha: inA, spacing: 0.04 });
  type(ctx, 'LAUNCHER', 760, 326, { size: 36, fill: ORANGE, lineWidth: 7, alpha: inA, spacing: 0.04 });
  const pulse = 1 + 0.026 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  if (f >= S.end + 1) {
    const e = ease.outExpo(prog(f, S.end + 1, S.end + 7));
    typeRow(ctx, [['10×', YELLOW], ['HAMMER+', WHITE]], X - 4, 480, { size: 150, maxWidth: 820, scale: lerp(2.6, 1, e) * pulse, alpha: clamp(t / 2), rot: -0.02 });
  }
  let nzw = 0;
  if (f >= S.end + 4) {
    const e = ease.outExpo(prog(f, S.end + 4, S.end + 11));
    nzw = typeRow(ctx, [['NA ZAWSZE', YELLOW]], X - 4, 622, { size: 140, maxWidth: 600, scale: lerp(2.6, 1, e), alpha: clamp((t - 3) / 2), rot: -0.02 }).width;
  }
  infinity(ctx, X + 600 + 120, 580, 78, f, S.end + 8);
  void nzw;
  // the two goals (beat 2)
  const g0 = S.end + BEAT;
  if (f >= g0) {
    const mark = await getDiscord();
    const rows = [['100 osób', ' na Discordzie', (cx, cy) => discordMark(ctx, mark, cx, cy, 44, { color: '#9aa2ff' })], ['80 pobrań', ' launchera', (cx, cy) => downloadIcon(ctx, cx, cy, 42, '#ffb04a')]];
    rows.forEach(([a, b, icon], i) => {
      const r0 = g0 + i * 4;
      if (f < r0) return;
      const e = ease.outExpo(prog(f, r0, r0 + 10));
      const y = 700 + i * 58;
      ctx.save();
      ctx.globalAlpha = clamp((f - r0 + 1) / 4);
      ctx.translate((1 - e) * -40, 0);
      checkbox(ctx, X + 22, y, 40, f, { pulse: i * 1.7 });
      icon(X + 78, y);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.font = '900 40px Montserrat';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#120b06';
      ctx.strokeText(a, X + 114, y + 2);
      ctx.fillStyle = '#ffd23c';
      ctx.fillText(a, X + 114, y + 2);
      const wa = ctx.measureText(a).width;
      ctx.font = '800 38px Montserrat';
      ctx.strokeText(b, X + 114 + wa, y + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(b, X + 114 + wa, y + 2);
      ctx.restore();
    });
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
    ctx.fillRect(0, 370, W * 1.8, 280);
    ctx.restore();
  }
  // Discord: the owner's sentence (beat 3)
  const d0 = S.end + 2 * BEAT;
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = X;
    const y = 808 + (1 - e) * 60;
    const w = 680;
    const h = 184;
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
    discordMark(ctx, await getDiscord(), x + 82, y + 66, 100, { edge: false });
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 40px Montserrat';
    ctx.fillText('Dołącz do naszego', x + 160, y + 58);
    ctx.font = '900 52px Montserrat';
    ctx.fillText('Discorda', x + 160, y + 114);
    const dw = ctx.measureText('Discorda ').width;
    ctx.fillText('👉', x + 160 + dw + 14 * Math.abs(Math.sin(((f - d0) / BEAT) * Math.PI * 0.5)), y + 114);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(x + 30, y + 132, w - 60, 3);
    ctx.fillStyle = '#fff';
    ctx.font = '800 34px Montserrat';
    ctx.fillText('link w bio', x + 30, y + 170);
    ctx.restore();
  }
  // the website (beat 4)
  const u0 = S.end + 3 * BEAT;
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 1018 + (1 - e) * 50;
    ctx.font = '900 50px Montserrat';
    const tw = ctx.measureText('hammerclient.com').width;
    const w = tw + 84;
    E.roundRect(ctx, X + 6, y + 9, w, 96, 48);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, X, y, w, 96, 48);
    ctx.fillStyle = 'rgba(20,13,8,.92)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff9a3c';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('hammerclient', X + 42, y + 51);
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('.com', X + 42 + ctx.measureText('hammerclient').width, y + 51);
    ctx.restore();
  }
  // the small line (bar 2 of the card)
  const s0 = S.end + BAR;
  if (f >= s0) {
    ctx.save();
    ctx.globalAlpha = clamp((f - s0) / 8);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.font = '800 31px Montserrat';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#120b06';
    ctx.strokeText('Zapraszaj znajomych:', X, 1166);
    ctx.fillStyle = 'rgba(255,240,225,.92)';
    ctx.fillText('Zapraszaj znajomych:', X, 1166);
    ctx.font = '900 34px Montserrat';
    ctx.fillStyle = '#ffd23c';
    arrowText(ctx, 'Hammer+ → Mój link polecający', X, 1206, 34, { lineWidth: 7 });
    ctx.restore();
  }
}

/** The last half second: the gift puts itself together again, the hammer rises – frame 0 follows without a seam. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop;
  const ft = f - TOTAL; // −30 … −1
  hookStage(ctx, f, ft);
  snow(ctx, f, { n: 70, seed: 5, alpha: 0.75 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: 4, shutter: 0.7, setup: (dt) => {
    const back = clamp((-(ft + dt)) / 30);
    giftAt(ft + dt, { t: back > 0.001 ? ease.inCubic(back) * 0.75 : -1 });
    const k = ease.outCubic(clamp((t + dt) / 30));
    const pivot = px(IMPACT[0] + 420 + RAISED.dx + 700 * (1 - k), IMPACT[1] + 393 - RAISED.dy + 500 * (1 - k), 150);
    E.setHammer({ pos: pivot, rot: [lerp(10, RAISED.rx, k), lerp(-20, RAISED.ry, k), lerp(40, RAISED.rz, k)], voxel: 42, pivot: 14, rim: 0.6 });
  } });
  headline(ctx, f, clamp(t / 6));
  p.sat = 1.12;
  p.contrast = 1.05;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: S.but, k: 0.55 }, { f: LOCKS[0], k: 0.4 }, { f: LOCKS[1], k: 0.4 }, { f: S.invite, k: 0.9 }, { f: S.end, k: 1.25 }];
const CUTS = [
  { f: S.winners, kind: 'zoom', k: 1.1 },
  { f: S.pets, kind: 'whip', dir: 1 }, { f: S.pets + BEAT, kind: 'zoom', k: 0.4 }, { f: S.pets + 2 * BEAT, kind: 'whip', dir: -1 }, { f: S.pets + 3 * BEAT, kind: 'zoom', k: 0.4 },
  { f: S.more, kind: 'whip', dir: 1 }, { f: S.more + BEAT, kind: 'zoom', k: 0.6 }, { f: S.more + 2 * BEAT, kind: 'whip', dir: -1 }, { f: S.more + 3 * BEAT, kind: 'whip', dir: 1 },
  { f: S.goal1, kind: 'whipv', dir: 1 }, { f: S.goal1 + 2 * BEAT, kind: 'tick' }, { f: S.goal2, kind: 'whipv', dir: 1 }, { f: S.goal2 + 2 * BEAT, kind: 'tick' },
  { f: S.both, kind: 'zoom', k: 0.8 }, { f: S.both + BEAT, kind: 'zoom', k: 0.5 }, { f: S.both + 2 * BEAT, kind: 'zoom', k: 0.6 }, { f: S.both + 3 * BEAT, kind: 'zoom', k: 0.6 },
  { f: S.invite + BEAT, kind: 'zoom', k: 0.4 }, { f: CLICK_LAUNCHER, kind: 'zoom', k: 0.5 },
  { f: S.copy, kind: 'whip', dir: 1 }, { f: CLICK_SITE, kind: 'zoom', k: 0.45 }, { f: S.copy + 2 * BEAT, kind: 'zoom', k: 0.45 },
  { f: S.days, kind: 'zoom', k: 1 }, { f: SUM, kind: 'zoom', k: 0.5 },
  { f: S.loop, kind: 'whipv', dir: 1 },
];
for (const t of POPS) CUTS.push({ f: S.winners + t, kind: 'tick' });
for (const t of FRIENDS) CUTS.push({ f: t, kind: 'tick' });
for (const g of DAYS) CUTS.push({ f: g[0], kind: 'tick' });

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
  [S.hook, shotHook], [S.winners, shotWinners], [S.pets, shotPets], [S.more, shotMore], [S.but, shotBut], [S.goal1, shotGoal1], [S.goal2, shotGoal2],
  [S.both, shotBoth], [S.invite, shotInvite], [S.copy, shotCopy], [S.days, shotDays], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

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
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover (1080×1920; the profile grid shows about y 240–1680, important things inside x 90–990). */
window.renderCover = async () => {
  const LOGO = await E.img('/assets/img/logo-mark-big.webp');
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], grain: 0.008, vig: 0.4, bloom: 0.3, sat: 1.15, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  // the moment of the hook: the hammer comes down on the gift, which is about to burst – crowns fly round it
  darkStage(ctx, 30, { at: [540, 1060], power: 1.0 });
  glowAt(ctx, 540, 1040, 620, '255,150,60', 0.42);
  rays(ctx, 30, 540, 1040, { power: 0.8, n: 20, seed: 3 });
  snow(ctx, 40, { n: 80, seed: 5, alpha: 0.8 });
  E.hideAll3d();
  E.draw3d(ctx, { samples: 3, shutter: 0.3, setup: (dt) => {
    GIFT.set({ at: [540, 1090], voxel: 36, rot: [20, 34, -3], t: -1, squash: 0.12, heat: 0 });
    // the hook's hammer a few frames before the hit (as at frame 21), moved with the gift
    E.setHammer({ pos: px(985 + dt * 6, 1335 + dt * 4, 150), rot: [2 - dt * 4, -31, 26 + dt * 8], voxel: 40, pivot: 14, rim: 0.6, heat: 0 });
  } });
  sparks(ctx, HIT1 + 4, HIT1, 560, 940, { n: 60, power: 1.2, life: 30, seed: 2 });
  confetti(ctx, HIT1 + 12, HIT1, 540, 960, { n: 120, power: 1.0, spread: Math.PI * 1.6 });
  for (const [x, y, s, r] of [[170, 1010, 110, -0.2], [250, 1250, 96, 0.14], [905, 1270, 104, -0.12]]) crown(ctx, x, y, s, { rot: r, glow: 0.6 });
  const bottom = ctx.createLinearGradient(0, 1200, 0, 1680);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(0.45, 'rgba(10,7,5,0.6)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.9)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1200, W, 720);
  const top = ctx.createLinearGradient(0, 240, 0, 760);
  top.addColorStop(0, 'rgba(10,7,5,0.6)');
  top.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 240, W, 520);
  typeRow(ctx, [['10×', YELLOW], ['HAMMER+', WHITE]], 540, 500, { size: 190, maxWidth: 850, align: 'center', lineWidth: 30, rot: -0.03 });
  const nz = typeRow(ctx, [['NA ZAWSZE', YELLOW]], 445, 680, { size: 170, maxWidth: 650, align: 'center', lineWidth: 28, rot: -0.03 });
  infinity(ctx, 445 + nz.width / 2 + 100, 632, 76, 100, 0);
  sticker(ctx, 'GIVEAWAY', 330, 846, { size: 80, rot: -0.09 });
  type(ctx, '10 ZWYCIĘZCÓW', 540, 1430, { size: 120, maxWidth: 860, fill: WHITE, lineWidth: 22, rot: -0.025 });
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
