// „KONIEC NUDY” – TikTok #7: the launcher promo of TikTok #4/#5 (one click, Hammer Client, FPS, mods, Hammer+,
// themes, free) made again as a hard trailer. 1080×1920, 60 fps, 14 bars of 84 frames (171.43 BPM) = 19.6 s.
// No game footage: the real launcher recorded frame by frame (rec-launcher.js), Hammer Client's real menu (the
// website's screenshot klient.jpg), the 3D hammer, glass, kinetic type. The grid matches audio7.py: the glass breaks
// on beat 2 of bar 0 (frame 21), the montage starts at bar 1, the recap is bar 7, the build-up bar 8, the title hit
// bar 9 (frame 756), the end card bars 10–13, the loop from frame 1146.
import * as E from '/render/engine.js';

const { W, H, BEAT, BAR, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, soft, embers, sparks, speedLines, px } = E;

export const TOTAL = 14 * BAR; // 1176 frames
const HIT1 = BEAT; // 21
const S = { hook: 0, graj: BAR, grasz: BAR + 2 * BEAT, klient: 2 * BAR, opt: 3 * BAR, mody: 4 * BAR, kosm: 5 * BAR, motywy: 6 * BAR, recap: 7 * BAR, build: 8 * BAR, title: 9 * BAR, end: 10 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540 };
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];

// ───────────────────────────── footage ─────────────────────────────
const LAUNCHER = { graj: 116, opt: 129, mody: 105, skorka: 128, motywy: 171 };
const pad = (n) => String(n).padStart(5, '0');
const rawFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad(clamp(Math.round(i), 0, LAUNCHER[clip] - 1))}.png`);
const KLIENT_URL = '/takes/launcher/stills7/klient.jpg'; // Hammer Client's own main menu in the game (the website's picture)

// Nothing versioned or personal in the picture (2560×1600 pixels of the recording):
const UICROP = [468, 80, 2092, 1520]; // below the title bar (a developer's handle) and right of the sidebar (account, version)
const PICKER = [700, 584, 310, 48]; // „Minecraft 1.x · Fabric” in the instance picker of the home view
const BANNER = [524, 786, 1976, 206]; // the „Nowy Minecraft … – Twoja instancja ma 1.x” banner of the home view (both of its places)
const MASKS = { graj: [PICKER, BANNER], motywy: [PICKER, BANNER], opt: [], mody: [], skorka: [] };

function masked(image, rects) {
  if (!rects.length) return image;
  const c = E.canvas(image.width, image.height);
  const g = c.getContext('2d');
  g.drawImage(image, 0, 0);
  for (const [x, y, w, h] of rects) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.filter = 'blur(18px)';
    g.drawImage(image, x - 60, y - 60, w + 120, h + 120, x - 60, y - 60, w + 120, h + 120);
    g.drawImage(image, x - 60, y - 60, w + 120, h + 120, x - 60, y - 60, w + 120, h + 120);
    g.restore();
  }
  return c;
}
const cache = new Map();
/** A launcher frame with its masks applied (the last few are kept). */
async function uiFrame(clip, i) {
  const n = clamp(Math.round(i), 0, LAUNCHER[clip] - 1);
  const key = `${clip}/${n}`;
  if (cache.has(key)) return cache.get(key);
  const out = masked(await rawFrame(clip, n), MASKS[clip]);
  cache.set(key, out);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  return out;
}

/** Part of a picture (crop in its pixels) drawn so it covers the frame, zoomed around (cx, cy). */
function coverCrop(ctx, image, crop, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, alpha = 1 } = {}) {
  const [sx, sy, sw, sh] = crop;
  const s = Math.max(W / sw, H / sh) * scale;
  const dw = sw * s;
  const dh = sh * s;
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, sy, sw, sh, (W - dw) * cx + dx, (H - dh) * cy + dy, dw, dh);
  ctx.globalAlpha = 1;
}

/** A dark, out-of-focus backdrop from the launcher's own moving theme backgrounds: depth behind the windows. */
async function backdrop(ctx, f, { idx = 10, tint = '18,10,5', dim = 0.58, glow = '255,140,50', glowAt = [0.5, 0.42], drift = 0 } = {}) {
  const image = await rawFrame('motywy', idx);
  const s = soft(image, { scale: 1.3, cx: 0.78, cy: 0.3 });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s, -60 + Math.max(-120, Math.min(120, drift)), -40, W + 120, H + 80);
  ctx.fillStyle = `rgba(${tint},${dim})`;
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * glowAt[0], H * glowAt[1], 40, W * glowAt[0], H * glowAt[1], 900);
  g.addColorStop(0, `rgba(${glow},0.36)`);
  g.addColorStop(0.5, `rgba(${glow},0.1)`);
  g.addColorStop(1, `rgba(${glow},0)`);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

// ───────────────────────────── 3D pieces ─────────────────────────────
const IMPACT = [540, 980];
const glass = E.makeGlass({ impact: IMPACT, seed: 23, rays: 17 });
const win = E.makeWindow();
const win2 = E.makeWindow();
const win3 = E.makeWindow();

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

/** A small caption on a dark plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 46, fill = '#ffffff', align = 'center', weight = 800, out = null } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = `${weight} ${size}px Montserrat`;
  const tw = ctx.measureText(str).width;
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const x0 = align === 'center' ? x - w / 2 : x;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x0, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(16,10,6,.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.8)';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x0 + size * 0.55, yy + size * 0.05);
  ctx.restore();
}

/** Darkens the band behind a headline so it reads over a busy window. */
function scrim(ctx, y0 = 180, y1 = 680, a = 0.64) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(12,8,5,${a})`);
  g.addColorStop(0.55, `rgba(12,8,5,${a * 0.8})`);
  g.addColorStop(1, 'rgba(12,8,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}

/** Where a floating window must stand so that the point (u, v) of its picture is at `at` (3D units). */
function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}

/**
 * A picture in a tilted floating window with a moving camera. `cam` = keyframes of { w (on-screen width of the
 * cropped picture), rot [x, y, z] degrees, poi [u, v] (in the whole picture) that sits at `at` [x, y] }.
 * `crop` is in the picture's pixels.
 */
function placeWindow(wn, image, f, lf, cam, { crop, iw, ih, glowColor = '#ff8a2a', sweep = null, alpha = 1, z = 0, bright = 1 }) {
  const c = kf(lf, cam);
  const w = c.w;
  const h = (w * crop[3]) / crop[2];
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const u = (c.poi[0] * iw - crop[0]) / crop[2];
  const v = (c.poi[1] * ih - crop[1]) / crop[3];
  const pos = windowPos(px(c.at[0], c.at[1], z), { w, h, u, v, rot });
  wn.set(image, { w, h, pos, rot, crop: [crop[0] / iw, crop[1] / ih, crop[2] / iw, crop[3] / ih], sweep: sweep ?? lerp(-0.3, 1.5, prog(lf, 6, 40)), glowAlpha: 0.36, glowColor, radius: 22 * Math.min(1.6, w / 1000), alpha, bright });
}

async function windowShot(ctx, f, p, { clip, frame, lf, cam, bgIdx = 10, glow = '255,140,50', seedE = 1, glowColor = '#ff8a2a', sweep = null, headline = true, image = null, crop = UICROP, iw = 2560, ih = 1600 }) {
  await backdrop(ctx, f, { idx: bgIdx + lf * 0.5, glow, drift: -lf * 0.9 });
  embers(ctx, f, { n: 30, seed: seedE, alpha: 0.8 });
  const pic = image ?? (await uiFrame(clip, frame));
  E.hideAll3d();
  placeWindow(win, pic, f, lf, cam, { crop, iw, ih, glowColor, sweep });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: seedE + 40, alpha: 0.5, size: [16, 30], speed: 2.4 }); // out of focus, in front: depth
  if (headline) scrim(ctx);
}

// ───────────────────────────── the hook ─────────────────────────────
/** The glass pane: the launcher frozen, grey and dull, with the question on it. Made once. */
let glassPicture = null;
async function getGlass(withLine = true) {
  if (glassPicture && withLine) return glassPicture;
  const c = E.canvas();
  const ctx = c.getContext('2d');
  const image = await uiFrame('motywy', 12);
  ctx.filter = 'grayscale(1) brightness(0.62) contrast(0.8) blur(2px)';
  coverCrop(ctx, image, UICROP, { scale: 1.04, cx: 0.74, cy: 0.4 });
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
  if (!withLine) return c;
  hookLine(ctx, 1, true);
  glassPicture = c;
  return c;
}
function hookLine(ctx, alpha = 1, dull = false) {
  type(ctx, 'NUDNY', SAFE.cx, 430, { size: 150, maxWidth: 800, fill: dull ? '#d9dde6' : WHITE, alpha, lineWidth: 18 });
  type(ctx, 'LAUNCHER?', SAFE.cx, 590, { size: 150, maxWidth: 800, fill: dull ? '#d9dde6' : WHITE, alpha, lineWidth: 18 });
}

/** The swing: the hammer comes down from the upper right, away from the camera, into the glass at frame 21. */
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

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  if (t >= 0) {
    // behind the glass: the real launcher, colour back, its themes flicking by fast (nether, ocean, cherry, end …)
    const idx = 21 + Math.floor(t * 2.4) % 150;
    const image = await uiFrame('motywy', idx);
    coverCrop(ctx, image, UICROP, { scale: 1.95 - 0.12 * prog(f, HIT1, 84), cx: 0.86, cy: 0 });
    ctx.fillStyle = 'rgba(12,8,5,0.25)';
    ctx.fillRect(0, 0, W, H);
    speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.5 * clamp(t / 8), n: 46, inner: 420 });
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
    scrim(ctx, 160, 760, 0.55 * clamp(t / 4));
    slam(ctx, 'KONIEC', SAFE.cx, 450, f, HIT1 + 3, { size: 190, maxWidth: 800, fill: WHITE, from: 2.6, frames: 6, lineWidth: 22 });
    slam(ctx, 'NUDY.', SAFE.cx, 690, f, HIT1 + 8, { size: 250, maxWidth: 800, fill: YELLOW, from: 3.4, frames: 7, rot: -0.03, lineWidth: 26 });
  }
  p.sat = 1.18;
  p.contrast = 1.06;
}

// ───────────────────────────── the montage ─────────────────────────────
async function shotGraj(ctx, f, p) {
  const lf = f - S.graj;
  const frame = 12 + lf * 2; // recorded: click on GRAJ at 26 (lf 7), the bar fills until 76, „w grze” from 90
  await windowShot(ctx, f, p, {
    clip: 'graj', frame, lf, bgIdx: 30, seedE: 5,
    cam: [
      { t: 0, w: 900, rot: [14, 26, -3], poi: [0.5, 0.2], at: [540, 900] },
      { t: 7, w: 1800, rot: [7, 12, -1], poi: [0.4, 0.19], at: [540, 900], ease: ease.outExpo },
      { t: 30, w: 1950, rot: [4, 6, 0], poi: [0.4, 0.2], at: [540, 900] },
      { t: 42, w: 2050, rot: [3, 3, 0], poi: [0.42, 0.2], at: [540, 900] },
    ],
  });
  slam(ctx, 'JEDEN KLIK', SAFE.cx, 420, f, S.graj, { size: 150, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 20 });
  slam(ctx, 'ODPALASZ', SAFE.cx, 580, f, S.graj + 7, { size: 130, maxWidth: 800, fill: WHITE, from: 3, skew: -0.08, lineWidth: 17 });
}

/** I GRASZ → Hammer Client: the game's own menu (with Hammer Client) flies in through the launcher. */
async function shotKlient(ctx, f, p) {
  const lf = f - S.grasz;
  const klient = await E.img(KLIENT_URL);
  const KC = [0, 46, 1100, 526]; // without the name at the top right and the version line at the bottom
  const e = ease.outExpo(prog(lf, 0, 12));
  await backdrop(ctx, f, { idx: 60 + lf * 0.4, glow: '255,150,60', drift: -lf * 0.8 });
  embers(ctx, f, { n: 34, seed: 8, alpha: 0.85 });
  speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.45 * (1 - prog(lf, 8, 30)), n: 50, inner: 380 });
  E.hideAll3d();
  placeWindow(win, klient, f, lf, [
    { t: 0, w: 300, rot: [30, -40, 8], poi: [0.5, 0.5], at: [540, 900] },
    { t: 10, w: 1250, rot: [10, -18, 2], poi: [0.3, 0.45], at: [520, 930], ease: ease.outExpo },
    { t: 40, w: 1400, rot: [7, -12, 1], poi: [0.3, 0.5], at: [540, 930] },
    { t: 52, w: 1750, rot: [6, 10, -1], poi: [0.21, 0.56], at: [540, 960], ease: ease.outExpo },
    { t: 84, w: 1850, rot: [4, 7, -1], poi: [0.21, 0.56], at: [540, 960] },
    { t: 96, w: 1650, rot: [6, -9, 1], poi: [0.8, 0.45], at: [540, 960], ease: ease.outExpo },
    { t: 126, w: 1720, rot: [4, -6, 1], poi: [0.8, 0.47], at: [540, 960] },
  ], { crop: KC, iw: 1100, ih: 619, glowColor: '#ff9a3c', sweep: lerp(-0.3, 1.5, prog(lf, 4, 34)), alpha: clamp(lf / 2) });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 8, seed: 48, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 180, 700, 0.66);
  // I GRASZ (half a bar) → HAMMER CLIENT W GRZE (half a bar) → 50+ MODUŁÓW (half a bar)
  slam(ctx, 'I GRASZ.', SAFE.cx, 520, f, S.grasz, { size: 220, maxWidth: 820, fill: YELLOW, from: 3.2, skew: -0.08, lineWidth: 26, out: S.klient, outFrames: 3 });
  slam(ctx, 'HAMMER CLIENT', SAFE.cx, 420, f, S.klient, { size: 120, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 16, out: S.klient + 2 * BEAT, outFrames: 3 });
  slam(ctx, 'W GRZE', SAFE.cx, 590, f, S.klient + 5, { size: 170, maxWidth: 800, fill: WHITE, from: 3, skew: -0.08, lineWidth: 21, out: S.klient + 2 * BEAT, outFrames: 3 });
  slam(ctx, '50+', SAFE.cx, 450, f, S.klient + 2 * BEAT, { size: 250, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 26 });
  slam(ctx, 'MODUŁÓW', SAFE.cx, 610, f, S.klient + 2 * BEAT + 4, { size: 150, maxWidth: 800, fill: WHITE, from: 3, skew: -0.08, lineWidth: 18 });
  caption(ctx, 'HUD · zoom · waypointy · profile', 470, 1185, f, S.klient + 2 * BEAT + 8, { size: 38 });
  p.sat = 1.12;
}

async function shotOpt(ctx, f, p) {
  const lf = f - S.opt;
  const frame = 14 + lf; // recorded: the cursor reaches „Zoptymalizuj wszystko”, clicks at 26 (lf 12), the result opens
  await windowShot(ctx, f, p, {
    clip: 'opt', frame, lf, bgIdx: 120, seedE: 3, glow: '255,120,40',
    cam: [
      { t: 0, w: 900, rot: [14, -26, 3], poi: [0.55, 0.3], at: [540, 900] },
      { t: 9, w: 1700, rot: [8, -14, 1], poi: [0.8, 0.08], at: [600, 860], ease: ease.outExpo },
      { t: 15, w: 1700, rot: [7, -11, 1], poi: [0.8, 0.08], at: [600, 860] },
      { t: 26, w: 1600, rot: [5, -8, 0], poi: [0.55, 0.4], at: [540, 940], ease: ease.outExpo },
      { t: 84, w: 1700, rot: [3, -2, 0], poi: [0.55, 0.42], at: [540, 940] },
    ],
  });
  speedLines(ctx, f, { cx: 540, cy: 560, alpha: 0.3 * hit(lf, 12, 14), n: 40, inner: 300, color: '255,200,120' });
  slam(ctx, 'WIĘCEJ', SAFE.cx, 400, f, S.opt, { size: 140, maxWidth: 800, fill: WHITE, from: 2.8, skew: -0.1, lineWidth: 18 });
  slam(ctx, 'FPS', SAFE.cx, 650, f, S.opt + 5, { size: 300, maxWidth: 800, fill: YELLOW, from: 3.4, skew: -0.1, lineWidth: 30, frames: 7 });
  caption(ctx, 'Zoptymalizuj wszystko – 1 klik', 470, 1185, f, S.opt + 12, { size: 38 });
}

async function shotMody(ctx, f, p) {
  const lf = f - S.mody;
  const frame = lf * 1.22; // recorded: the list scrolls (6–32), the cursor goes to „Zainstaluj” and clicks at 52
  await windowShot(ctx, f, p, {
    clip: 'mody', frame, lf, bgIdx: 70, glow: '120,255,170', glowColor: '#58e39a', seedE: 7,
    cam: [
      { t: 0, w: 900, rot: [14, -26, 3], poi: [0.6, 0.45], at: [540, 920] },
      { t: 12, w: 1200, rot: [8, -14, 1], poi: [0.585, 0.42], at: [540, 950], ease: ease.outExpo },
      { t: 38, w: 1230, rot: [6, -5, 0], poi: [0.585, 0.46], at: [540, 950] },
      { t: 50, w: 1420, rot: [5, 5, 0], poi: [0.66, 0.5], at: [540, 930], ease: ease.inOut },
      { t: 84, w: 1500, rot: [3, 8, -1], poi: [0.66, 0.5], at: [540, 930] },
    ],
  });
  slam(ctx, '1000+', SAFE.cx, 440, f, S.mody, { size: 250, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 26 });
  slam(ctx, 'MODÓW', SAFE.cx, 600, f, S.mody + 5, { size: 150, maxWidth: 800, fill: WHITE, from: 3, skew: -0.08, lineWidth: 18 });
  caption(ctx, 'z Modrinth · instalujesz 1 klikiem', 470, 1185, f, S.mody + 2 * BEAT, { size: 37 });
}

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

const SKORKA = { iw: 3840, ih: 3300, crop: [702, 120, 3138, 3180] }; // right of the sidebar, below the title bar
async function shotKosm(ctx, f, p) {
  const lf = f - S.kosm;
  // recorded clicks: flame cape 16, wings 37, halo 58, sparks cape 79 – one per beat
  const frame = 16 + lf;
  await backdrop(ctx, f, { idx: 100 + lf * 0.5, glow: '255,190,80', drift: -lf * 0.9 });
  embers(ctx, f, { n: 30, seed: 11, alpha: 0.8 });
  E.hideAll3d();
  placeWindow(win, await uiFrame('skorka', frame), f, lf, [
    { t: 0, w: 1500, rot: [12, -24, 3], poi: [0.3, 0.2], at: [540, 880] },
    { t: 9, w: 2500, rot: [7, -12, 1], poi: [0.27, 0.215], at: [540, 900], ease: ease.outExpo },
    { t: 21, w: 2600, rot: [6, -8, 1], poi: [0.26, 0.215], at: [540, 900] },
    { t: 27, w: 3300, rot: [5, 10, -1], poi: [0.31, 0.2], at: [540, 920], ease: ease.outExpo },
    { t: 42, w: 3400, rot: [4, 7, -1], poi: [0.31, 0.2], at: [540, 920] },
    { t: 48, w: 4000, rot: [6, -9, 1], poi: [0.305, 0.165], at: [540, 920], ease: ease.outExpo },
    { t: 63, w: 4100, rot: [5, -6, 1], poi: [0.305, 0.165], at: [540, 920] },
    { t: 69, w: 2900, rot: [4, 8, 0], poi: [0.3, 0.21], at: [540, 920], ease: ease.outExpo },
    { t: 84, w: 3000, rot: [3, 5, 0], poi: [0.3, 0.21], at: [540, 920] },
  ], { ...SKORKA, glowColor: '#ffb640', sweep: -1 });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 51, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx);
  const words = ['PELERYNY', 'SKRZYDŁA', 'AUREOLE', 'I WIĘCEJ'];
  for (let b = 0; b < 4; b++) {
    const f0 = S.kosm + b * BEAT + 2;
    slam(ctx, words[b], SAFE.cx, 430, f, f0, { size: 150, maxWidth: 800, fill: b % 2 ? WHITE : YELLOW, from: 3, skew: -0.08, lineWidth: 19, out: b < 3 ? f0 + BEAT : null, outFrames: 2 });
  }
  plusBadge(ctx, 760, 560, f, S.kosm + 6, 0.9);
}

/** Themes (Hammer+): three live windows fanned down the frame, a new theme lands on every beat. */
async function shotMotywy(ctx, f, p) {
  const lf = f - S.motywy;
  const beat = Math.min(3, Math.floor(lf / BEAT));
  const glows = ['255,90,40', '60,230,200', '255,120,190', '190,140,255'];
  await backdrop(ctx, f, { idx: 30 + beat * 30 + lf * 0.3, glow: glows[beat], drift: -lf });
  embers(ctx, f, { n: 30, seed: 13, alpha: 0.8 });
  E.hideAll3d();
  // recorded: nether from frame 21, ocean 51, cherry 81, end 111, deep dark 141 (30 frames each)
  const cards = [
    { win, start: 21, rot: [12, -16, 3], z: -160, color: '#ff5a28', in: 0, at: [[540, 860], [480, 690], [470, 610]], w: [920, 800, 750] },
    { win: win2, start: 51, rot: [12, 14, -3], z: 0, color: '#3ce6c8', in: BEAT, at: [[600, 980], [600, 980], [610, 860]], w: [800, 800, 750] },
    { win: win3, start: 81, rot: [12, -12, 2], z: 160, color: '#ff78be', in: 2 * BEAT, at: [[470, 1110], [470, 1110], [470, 1110]], w: [750, 750, 750] },
  ];
  const stage = Math.min(2, beat);
  const move = ease.outExpo(prog(lf, stage * BEAT, stage * BEAT + 9));
  const crop = [UICROP[0] / 2560, UICROP[1] / 1600, UICROP[2] / 2560, UICROP[3] / 1600];
  for (const c of cards) {
    if (lf < c.in) {
      c.win.hide();
      continue;
    }
    const t = lf - c.in;
    const e = ease.outExpo(prog(t, 0, 9));
    const swap = lf >= 3 * BEAT; // on the last beat every window jumps to another theme
    const start = swap ? (c.start === 21 ? 111 : c.start === 51 ? 141 : 21) : c.start;
    const image = await uiFrame('motywy', Math.min(start + 8 + ((t * 0.7) % 21), 170));
    const prev = Math.max(0, stage - 1);
    const at = [lerp(c.at[prev][0], c.at[stage][0], move), lerp(c.at[prev][1], c.at[stage][1], move)];
    const w = lerp(c.w[prev], c.w[stage], move) * lerp(1.7, 1, e) * (1 + 0.04 * hit(lf, 3 * BEAT, 5));
    const drift = prog(lf, 0, 84);
    const rot = [c.rot[0] * (1 - 0.3 * drift), c.rot[1] * (1 - 0.5 * drift) + Math.sin(f * 0.05 + c.z) * 0.8, c.rot[2]];
    const colors = swap ? { 21: '#be8cff', 51: '#35d6ff', 81: '#ff5a28' } : null;
    c.win.set(image, { w, h: (w * UICROP[3]) / UICROP[2], pos: px(at[0], at[1], c.z + 500 * (1 - e)), rot, crop, glowAlpha: 0.32, glowColor: colors ? colors[c.start] : c.color, alpha: clamp(t / 2), radius: 20, sweep: lerp(-0.3, 1.5, prog(t, 3, 30)) });
  }
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 53, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 180, 560, 0.6);
  slam(ctx, 'MOTYWY', SAFE.cx, 420, f, S.motywy, { size: 180, maxWidth: 810, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 22 });
  plusBadge(ctx, 790, 512, f, S.motywy + 6, 0.8);
}

/** The recap: eight cuts in one bar, a word on every half beat – everything once more, faster. */
const RECAP_CUTS = [0, 11, 21, 32, 42, 53, 63, 74];
const RECAP = [
  { clip: 'graj', fr: 96, word: 'GRAJ', poi: [0.3, 0.2], w: 1700 },
  { clip: 'mody', fr: 60, word: 'MODY', poi: [0.6, 0.45], w: 1250, glow: '#58e39a' },
  { clip: 'opt', fr: 80, word: 'FPS', poi: [0.55, 0.42], w: 1500 },
  { clip: 'klient', fr: 0, word: 'MODUŁY', poi: [0.3, 0.5], w: 1400 },
  { clip: 'skorka', fr: 100, word: 'PELERYNY', poi: [0.3, 0.2], w: 2900, plus: true, glow: '#ffb640' },
  { clip: 'motywy', fr: 60, word: 'MOTYWY', poi: [0.74, 0.25], w: 1500, plus: true, glow: '#3ce6c8' },
  { clip: 'motywy', fr: 125, word: 'WSZYSTKO', poi: [0.74, 0.25], w: 1500, glow: '#be8cff' },
  { clip: 'graj', fr: 110, word: 'W JEDNYM.', poi: [0.3, 0.2], w: 1800 },
];
async function shotRecap(ctx, f, p) {
  const lf = f - S.recap;
  let ci = 0;
  while (ci < RECAP_CUTS.length - 1 && lf >= RECAP_CUTS[ci + 1]) ci++;
  const local = lf - RECAP_CUTS[ci];
  const r = RECAP[ci];
  const side = ci % 2 ? 1 : -1;
  const cam = [
    { t: 0, w: r.w * 0.8, rot: [10, 18 * side, 2 * side], poi: r.poi, at: [540, 920] },
    { t: 6, w: r.w, rot: [5, 8 * side, 0], poi: r.poi, at: [540, 920], ease: ease.outExpo },
    { t: 11, w: r.w * 1.05, rot: [4, 5 * side, 0], poi: r.poi, at: [540, 920] },
  ];
  if (r.clip === 'klient') {
    await windowShot(ctx, f, p, { image: await E.img(KLIENT_URL), crop: [0, 46, 1100, 526], iw: 1100, ih: 619, lf: local, bgIdx: 40 + ci * 15, seedE: ci, cam, headline: true, sweep: -1 });
  } else if (r.clip === 'skorka') {
    await backdrop(ctx, f, { idx: 40 + ci * 15, drift: -local });
    E.hideAll3d();
    placeWindow(win, await uiFrame('skorka', r.fr + local), f, local, cam, { ...SKORKA, glowColor: r.glow, sweep: -1 });
    E.draw3d(ctx, {});
    scrim(ctx);
  } else {
    await windowShot(ctx, f, p, { clip: r.clip, frame: r.fr + local, lf: local, bgIdx: 40 + ci * 15, seedE: ci, cam, glowColor: r.glow ?? '#ff8a2a', sweep: -1 });
  }
  const ramp = prog(lf, 0, 84);
  speedLines(ctx, f, { cx: 540, cy: 560, alpha: 0.2 + 0.35 * ramp, n: 50, inner: 360, color: '255,200,120' });
  slam(ctx, r.word, SAFE.cx, 500, f, S.recap + RECAP_CUTS[ci], { size: 200, maxWidth: 800, fill: ci % 2 ? WHITE : YELLOW, from: 2.4, frames: 5, skew: -0.08, lineWidth: 24 });
  if (r.plus) plusBadge(ctx, 770, 640, f, S.recap + RECAP_CUTS[ci] + 2, 0.75);
  p.sat = 1.15;
}

async function shotBuild(ctx, f, p) {
  const lf = f - S.build;
  // cuts get faster: 2 per beat, then 4, then every 3 frames
  const cuts = [0, 11, 21, 32, 42, 47, 52, 58, 63, 66, 69, 72, 75, 78, 81, 84];
  let ci = 0;
  while (ci < cuts.length - 1 && lf >= cuts[ci + 1]) ci++;
  const local = lf - cuts[ci];
  const kinds = ['opt', 'graj', 'skorka', 'motywy', 'mody', 'klient', 'motywy', 'graj', 'skorka', 'mody', 'motywy', 'opt', 'klient', 'motywy', 'graj'];
  const kind = kinds[ci % kinds.length];
  const side = ci % 2 ? 1 : -1;
  const sk = kind === 'skorka';
  if (kind === 'klient') {
    await windowShot(ctx, f, p, { image: await E.img(KLIENT_URL), crop: [0, 46, 1100, 526], iw: 1100, ih: 619, lf: local, bgIdx: ci * 9, seedE: ci, headline: false, sweep: -1,
      cam: [{ t: 0, w: 1300, rot: [8, 14 * side, 0], poi: [0.5, 0.5], at: [540, 860] }, { t: 12, w: 1450, rot: [4, 6 * side, 0], poi: [0.5, 0.5], at: [540, 860] }] });
  } else if (sk) {
    await backdrop(ctx, f, { idx: ci * 9, drift: -local });
    E.hideAll3d();
    placeWindow(win, await uiFrame('skorka', 90 + local), f, local, [{ t: 0, w: 3300, rot: [8, 14 * side, 0], poi: [0.3, 0.21], at: [540, 860] }, { t: 12, w: 3500, rot: [4, 6 * side, 0], poi: [0.3, 0.21], at: [540, 860] }], { ...SKORKA, sweep: -1 });
    E.draw3d(ctx, {});
  } else {
    const fr = { opt: 60, graj: 70, motywy: 30 + ci * 9, mody: 80 }[kind];
    await windowShot(ctx, f, p, {
      clip: kind, frame: fr + local, lf: local, bgIdx: ci * 9, seedE: ci, headline: false, sweep: -1,
      cam: [{ t: 0, w: 1150, rot: [8, 14 * side, 0], poi: [0.55, 0.35], at: [540, 860] }, { t: 12, w: 1300, rot: [4, 6 * side, 0], poi: [0.55, 0.35], at: [540, 860] }],
    });
  }
  const dark = 0.3 + 0.25 * prog(lf, 42, 84);
  ctx.fillStyle = `rgba(10,6,3,${dark})`;
  ctx.fillRect(0, 0, W, H);
  speedLines(ctx, f, { cx: 540, cy: 620, alpha: 0.25 + 0.5 * prog(lf, 0, 84), n: 60, inner: 380, color: '255,200,120' });
  slam(ctx, 'LAUNCHER', SAFE.cx, 372, f, S.build, { size: 112, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 16, spacing: 0.04 });
  slam(ctx, 'ZA', SAFE.cx, 556, f, S.build + BEAT, { size: 214, maxWidth: 800, fill: YELLOW, from: 3, lineWidth: 26, skew: -0.08 });
  slam(ctx, 'DARMO', SAFE.cx, 768, f, S.build + 2 * BEAT, { size: 230, maxWidth: 800, fill: YELLOW, from: 3.4, lineWidth: 28, skew: -0.08, scale: 1 + 0.03 * Math.sin(Math.max(0, lf - 2 * BEAT) * 0.6) * prog(lf, 2 * BEAT + 8, 84) });
  const ramp = prog(lf, 42, 84);
  p.zoom *= 1 + 0.1 * ramp * ramp;
  p.shift[0] += noise(f * 2.1, 3) * 16 * ramp;
  p.shift[1] += noise(f * 2.7, 4) * 16 * ramp;
  p.split += 4 * ramp * ramp;
  p.flash += 0.75 * prog(lf, 79, 84) ** 2;
  p.sat = 1.15;
}

// ───────────────────────────── title and end card ─────────────────────────────
/** The title hit: seen from the side, the hammer comes down on the middle of the frame at S.title. */
const TITLE_HIT = [540, 560];
function titleHammer(ft) {
  const t = ft - S.title;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  const b = ease.outCubic(clamp(t / 10));
  const up = ease.inOut(clamp((t - 5) / 28));
  const rz = lerp(90, -44, up) - 10 * Math.sin(Math.PI * b) * (1 - up);
  const rest = px(372, 548 + Math.sin(ft * 0.045) * 8, 0);
  E.setHammer({ pos: start.lerp(rest, up), rot: [lerp(0, 24, up), lerp(-24, 34, up) + Math.sin(ft * 0.03) * 7 * up, rz], voxel: lerp(36, 21.5, up), pivot: 14, heat: 0.8 * hit(ft, S.title, 4), rim: 0.7 });
}

function logotype(ctx, f, f0, y, k = 1, alpha = 1) {
  slam(ctx, 'HAMMER', SAFE.cx, y, f, f0, { size: 196 * k, maxWidth: 820 * k, fill: WHITE, from: 3.6, frames: 7, lineWidth: 22 * k, alpha, spacing: 0.02 });
  slam(ctx, 'LAUNCHER', SAFE.cx, y + 150 * k, f, f0 + 3, { size: 150 * k, maxWidth: 820 * k, fill: ORANGE, from: 3.6, frames: 7, lineWidth: 19 * k, alpha, spacing: 0.02 });
}

/** The dark stage of the title and the end card: the brand's near-black, a warm light with slow rays. */
function darkStage(ctx, f, { at = [540, 620], power = 1, rays = true } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#191009');
  base.addColorStop(0.5, '#120c08');
  base.addColorStop(1, '#0a0705');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(at[0], at[1], 20, at[0], at[1], 1050);
  g.addColorStop(0, `rgba(255,140,48,${0.5 * power})`);
  g.addColorStop(0.3, `rgba(255,120,40,${0.2 * power})`);
  g.addColorStop(1, 'rgba(255,110,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (rays) {
    ctx.translate(at[0], at[1]);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + f * 0.0022 + hash(i * 3.3) * 0.25;
      const w = 0.035 + 0.06 * hash(i * 5.1);
      const al = (0.03 + 0.05 * hash(i * 7.7)) * (0.6 + 0.4 * Math.sin(f * 0.035 + i * 1.7)) * power;
      const rg = ctx.createRadialGradient(0, 0, 60, 0, 0, 1500);
      rg.addColorStop(0, `rgba(255,180,90,${al})`);
      rg.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 1600, a - w, a + w);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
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

async function shotTitle(ctx, f, p) {
  const t = f - S.title;
  darkStage(ctx, f, { at: [540, 520], power: 0.75 + 0.6 * hit(f, S.title, 14) });
  embers(ctx, f, { n: 64, seed: 21, alpha: 1 });
  shockwave(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1] + 20);
  E.hideAll3d();
  E.draw3d(ctx, { samples: t < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3 });
  sparks(ctx, f, S.title, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  logotype(ctx, f, S.title + 1, 650, 0.94);
  const sw = prog(t, 34, 66);
  if (sw > 0 && sw < 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-200, W + 500, sw);
    const g = ctx.createLinearGradient(x - 150, 0, x + 150, 0);
    g.addColorStop(0, 'rgba(255,230,180,0)');
    g.addColorStop(0.5, 'rgba(255,230,180,0.2)');
    g.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 490, W * 1.8, 340);
    ctx.restore();
  }
  caption(ctx, 'Minecraft · Windows 10 i 11', SAFE.cx, 1000, f, S.title + 2 * BEAT, { size: 40 });
  E.vignette(ctx, 0.5);
}

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}

/** The end card: calm enough to read. Everything inside the TikTok-safe area (x 130–950, y 230–1230; below y 780
 *  nothing wider than x 130–810: the icon column is on the right). */
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [640, 1380], power: 0.85 });
  embers(ctx, f, { n: 56, seed: 41, alpha: 0.9 });
  E.hideAll3d();
  const fl = Math.sin(f * 0.04) * 10;
  const arrive = ease.outExpo(prog(t, 0, 16));
  E.setHammer({ pos: px(lerp(372, 420, arrive), lerp(548, 1740, arrive) + fl, 0), rot: [22, 34 + Math.sin(f * 0.022) * 24, -40 + Math.sin(f * 0.018) * 5], voxel: lerp(21.5, 33, arrive), pivot: 14, rim: 0.75 });
  E.draw3d(ctx, {});
  const X = 130;
  const inA = clamp(t / 6);
  const brand = type(ctx, 'HAMMER', X, 300, { size: 50, fill: '#ffffff', align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  type(ctx, 'LAUNCHER', X + brand.width + 16, 300, { size: 50, fill: ORANGE, align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  slam(ctx, 'POBIERZ', X - 4, 500, f, S.end, { size: 176, maxWidth: 820, fill: WHITE, from: 2.6, lineWidth: 22, spacing: 0.02, align: 'left' });
  const pulse = 1 + 0.028 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  slam(ctx, 'ZA DARMO', X - 6, 690, f, S.end + 5, { size: 170, maxWidth: 826, fill: YELLOW, from: 2.8, lineWidth: 22, frames: 7, align: 'left', scale: pulse });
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
    ctx.fillRect(0, 350, W * 1.8, 370);
    ctx.restore();
  }
  const u0 = S.end + 2 * BEAT;
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 790 + (1 - e) * 60;
    ctx.font = '900 62px Montserrat';
    const tw = ctx.measureText('hammerclient.com').width;
    E.roundRect(ctx, 130, y, tw + 76, 104, 52);
    ctx.fillStyle = 'rgba(20,13,8,.85)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ff9a3c';
    ctx.stroke();
    ctx.fillStyle = '#ffd23c';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('hammerclient.com', 168, y + 55);
    ctx.restore();
  }
  const d0 = S.end + 4 * BEAT;
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = 130;
    const y = 940 + (1 - e) * 70;
    const w = 680;
    const h = 236;
    ctx.save();
    ctx.globalAlpha = clamp((f - d0) / 5);
    E.roundRect(ctx, x + 6, y + 9, w, h, 34);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, x, y, w, h, 34);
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
    ctx.translate(x + 32, y + 30);
    ctx.scale(0.195, 0.195);
    ctx.fillStyle = '#fff';
    ctx.fill(mark);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '800 46px Montserrat';
    ctx.fillText('Dołącz do naszego', x + 170, y + 72);
    ctx.font = '900 60px Montserrat';
    ctx.fillText('Discorda', x + 170, y + 136);
    const dw = ctx.measureText('Discorda ').width;
    ctx.fillText('👉', x + 170 + dw + 14 * Math.abs(Math.sin(((f - d0) / BEAT) * Math.PI * 0.5)), y + 136);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(x + 32, y + 160, w - 64, 3);
    ctx.fillStyle = '#fff';
    ctx.font = '800 40px Montserrat';
    ctx.fillText('link na naszej stronie w bio', x + 32, y + 212);
    ctx.restore();
  }
}

/** The last half second: back to the dull pane with the hammer rising – frame 0 follows without a seam. */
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
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: S.title, k: 1.25 }];
const CUTS = [
  { f: S.graj, kind: 'zoom', k: 1 }, { f: S.graj + 7, kind: 'zoom', k: 0.6 }, { f: S.grasz, kind: 'whip', dir: 1 }, { f: S.klient, kind: 'zoom', k: 0.8 }, { f: S.klient + 2 * BEAT, kind: 'zoom', k: 0.8 },
  { f: S.opt, kind: 'whip', dir: -1 }, { f: S.opt + 12, kind: 'zoom', k: 0.7 }, { f: S.mody, kind: 'whip', dir: 1 },
  { f: S.kosm, kind: 'whip', dir: -1 }, { f: S.kosm + BEAT, kind: 'zoom', k: 0.6 }, { f: S.kosm + 2 * BEAT, kind: 'zoom', k: 0.6 }, { f: S.kosm + 3 * BEAT, kind: 'zoom', k: 0.6 },
  { f: S.motywy, kind: 'whip', dir: 1 }, { f: S.motywy + BEAT, kind: 'zoom', k: 0.55 }, { f: S.motywy + 2 * BEAT, kind: 'zoom', k: 0.55 }, { f: S.motywy + 3 * BEAT, kind: 'zoom', k: 0.8 },
  ...RECAP_CUTS.map((c, i) => (i % 2 ? { f: S.recap + c, kind: 'zoom', k: 0.75 } : { f: S.recap + c, kind: i === 0 ? 'whipv' : 'whip', dir: i % 4 ? -1 : 1 })),
  { f: S.build, kind: 'zoom', k: 1 }, { f: S.build + BEAT, kind: 'zoom', k: 0.7 }, { f: S.build + 2 * BEAT, kind: 'zoom', k: 0.9 }, { f: S.build + 3 * BEAT, kind: 'zoom', k: 0.6 },
  { f: S.end, kind: 'zoom', k: 0.8 }, { f: S.loop, kind: 'whipv', dir: 1 },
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
    p.flash += d === 0 ? 0.92 : d === 1 ? 0.5 : d === 2 ? 0.2 : 0;
  }
  for (const c of CUTS) {
    if (c.kind === 'zoom') {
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
  [S.hook, shotHook], [S.graj, shotGraj], [S.grasz, shotKlient], [S.opt, shotOpt], [S.mody, shotMody],
  [S.kosm, shotKosm], [S.motywy, shotMotywy], [S.recap, shotRecap], [S.build, shotBuild], [S.title, shotTitle], [S.end, shotEnd], [S.loop, shotLoop],
];
const ctx = E.comp.getContext('2d');

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.45] };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  await shot(ctx, f, p);
  // the hammer of the title hit swings in over the last frames of the build-up
  if (f >= S.title - 14 && f < S.title) {
    E.hideAll3d();
    E.draw3d(ctx, { samples: 6, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  }
  finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover (1080×1920; the profile grid shows about y 240–1680): the hammer through the glass, the launcher behind. */
window.renderCover = async () => {
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.51], grain: 0.008, vig: 0.42, bloom: 0.5, sat: 1.22, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  const DOWN = 110;
  const HITC = [IMPACT[0], IMPACT[1] + DOWN];
  coverCrop(ctx, await uiFrame('motywy', 30), UICROP, { scale: 1.9, cx: 0.86, cy: 0 });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(HITC[0], HITC[1], 10, HITC[0], HITC[1], 700);
  g.addColorStop(0, 'rgba(255,236,190,0.45)');
  g.addColorStop(0.35, 'rgba(255,170,70,0.2)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  speedLines(ctx, 7, { cx: HITC[0], cy: HITC[1], alpha: 0.5, n: 60, inner: 330 });
  const pane = await getGlass(false);
  E.hideAll3d();
  E.scene.position.y = -DOWN;
  glass.set(pane, 0.2, {});
  E.setHammer({ pos: px(548, 990, 0), rot: [24, -34, 42], voxel: 50, pivot: 0, heat: 0, rim: 0.95 });
  E.draw3d(ctx, {});
  E.scene.position.y = 0;
  glass.hide();
  sparks(ctx, 9, 0, HITC[0] - 60, HITC[1] + 40, { n: 90, power: 2.3, life: 30, seed: 5 });
  sparks(ctx, 8, 0, HITC[0] - 60, HITC[1] + 40, { n: 40, power: 1.7, life: 40, seed: 12, color: '255,255,255' });
  const top = ctx.createLinearGradient(0, 180, 0, 780);
  top.addColorStop(0, 'rgba(10,7,5,0.66)');
  top.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 780);
  const bottom = ctx.createLinearGradient(0, 1340, 0, 1700);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.84)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1340, W, 580);
  type(ctx, 'KONIEC', 540, 450, { size: 170, maxWidth: 800, fill: WHITE, lineWidth: 28, rot: -0.025 });
  type(ctx, 'NUDY', 540, 660, { size: 230, maxWidth: 836, fill: YELLOW, lineWidth: 32, rot: -0.025 });
  ctx.save();
  ctx.translate(352, 836);
  ctx.rotate(-0.12);
  ctx.font = '900 78px Montserrat';
  const tw = ctx.measureText('ZA DARMO').width;
  E.roundRect(ctx, -tw / 2 - 40 + 8, -68 + 12, tw + 80, 136, 30);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -tw / 2 - 40, -68, tw + 80, 136, 30);
  const sg = ctx.createLinearGradient(0, -68, 0, 68);
  sg.addColorStop(0, '#ffb24a');
  sg.addColorStop(1, '#ff7f1c');
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#1a1006';
  ctx.stroke();
  ctx.fillStyle = '#1a1006';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ZA DARMO', 0, 6);
  ctx.restore();
  const mark = await E.img('/assets/img/logo-mark-big.webp');
  ctx.drawImage(mark, 128, 1446, 200, 200);
  type(ctx, 'HAMMER', 340, 1535, { size: 100, fill: '#ffffff', align: 'left', lineWidth: 20, spacing: 0.02 });
  type(ctx, 'LAUNCHER', 340, 1634, { size: 100, fill: ORANGE, align: 'left', lineWidth: 20, spacing: 0.02 });
  E.finish(3, p);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
