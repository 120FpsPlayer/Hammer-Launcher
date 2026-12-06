// „HAMMER DROP” – the timeline of the trailer. 1080×1920, 60 fps, 13 bars of 84 frames (171.43 BPM) = 18.2 s.
// The same grid as audio.py: the glass breaks on beat 2 of bar 0 (frame 21), the title hit is on bar 8 (frame 672).
import * as E from '/render/engine.js';

const { W, H, BEAT, BAR, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, cover, soft, embers, sparks, speedLines, px } = E;

export const TOTAL = 13 * BAR; // 1092 frames
const HIT1 = BEAT; // 21
const S = { hook: 0, fps: 1 * BAR, klik: 1 * BAR + 2 * BEAT, graj: 2 * BAR, grasz: 2 * BAR + 2 * BEAT, mody: 3 * BAR, hud: 4 * BAR, panel: 4 * BAR + 2 * BEAT, kosm: 5 * BAR, motywy: 6 * BAR, build: 7 * BAR, title: 8 * BAR, end: 9 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540 };
const YELLOW = ['#fff3b0', '#ffd23c', '#ff9a3c'];
const WHITE = ['#ffffff', '#ffffff', '#ffe9cf'];
const ORANGE = ['#ffc56e', '#ff9a3c', '#f07a1c'];

// ───────────────────────────── footage ─────────────────────────────
const GAME = { canyon: 246, cherry: 210, village: 210, sunset: 486, panel: 0, menu: 0 };
const LAUNCHER = { graj: 116, opt: 129, mody: 105, skorka: 128, motywy: 171 };
const pad = (n) => String(n).padStart(5, '0');
const gameFrame = (clip, i) => E.img(`/takes/clips/${clip}/${pad(clamp(Math.round(i), 0, GAME[clip] - 1))}.jpg`);
const uiFrame = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad(clamp(Math.round(i), 0, LAUNCHER[clip] - 1))}.png`);
for (const [name, n] of Object.entries(window.CLIP_COUNTS ?? {})) if (name in GAME) GAME[name] = n;

/** Gameplay over the whole frame; `blend` frames are averaged (more motion blur when the clip is played faster). */
async function game(ctx, clip, idx, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, blend = 1, step = 1, alpha = 1 } = {}) {
  for (let k = 0; k < blend; k++) {
    const image = await gameFrame(clip, idx + k * step);
    cover(ctx, image, { scale, cx, cy, dx, dy, alpha: alpha / (k + 1) });
  }
}

/** A dark, out-of-focus backdrop made from gameplay: depth behind the floating windows. */
async function backdrop(ctx, f, { clip = 'canyon', idx = 0, tint = '18,10,5', dim = 0.62, glow = '255,140,50', glowAt = [0.5, 0.42], drift = 0 } = {}) {
  const image = await gameFrame(clip, idx);
  const s = soft(image, { scale: 1.25 });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s, -40 + drift, -40, W + 80, H + 80);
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

// ───────────────────────────── 3D pieces ─────────────────────────────
const IMPACT = [540, 980];
const glass = E.makeGlass({ impact: IMPACT, seed: 11, rays: 16 });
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
function caption(ctx, str, x, y, f, f0, { size = 46, fill = '#ffffff', align = 'center', weight = 800 } = {}) {
  if (f < f0) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3);
  ctx.font = `${weight} ${size}px Montserrat`;
  const tw = ctx.measureText(str).width;
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const x0 = align === 'center' ? x - w / 2 : x;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x0, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(16,10,6,.86)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,170,80,.75)';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x0 + size * 0.55, yy + size * 0.05);
  ctx.restore();
}

/** Darkens the band behind a headline so it reads over a busy window. */
function scrim(ctx, y0 = 180, y1 = 660, a = 0.62) {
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

/** The glass pane of the hook: the same gameplay, frozen and dull, with the first line on it. Made once. */
let glassPicture = null;
async function getGlass() {
  if (glassPicture) return glassPicture;
  const c = E.canvas();
  const ctx = c.getContext('2d');
  const image = await gameFrame('canyon', 24);
  ctx.filter = 'grayscale(0.86) brightness(0.74) contrast(0.86)';
  cover(ctx, image, { scale: 1.06 });
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(30,38,58,0.3)';
  ctx.fillRect(0, 0, W, H);
  // a soft darkening towards the edges, with fine noise in it: a smooth gradient alone shows rings on a flat grey sky
  const edge = ctx.createRadialGradient(W / 2, H * 0.5, H * 0.3, W / 2, H * 0.5, H * 0.75);
  edge.addColorStop(0, 'rgba(6,8,14,0)');
  edge.addColorStop(1, 'rgba(6,8,14,0.38)');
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
  hookLine1(ctx, 1, true);
  glassPicture = c;
  return c;
}
function hookLine1(ctx, alpha = 1, dull = false) {
  type(ctx, 'TWÓJ MINECRAFT.', SAFE.cx, 440, { size: 112, maxWidth: 800, fill: dull ? '#d9dde6' : WHITE, alpha, lineWidth: 16 });
}

/** The hook's swing: the hammer comes down from the upper right, away from the camera, into the glass at frame 21. */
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

// ───────────────────────────── the shots ─────────────────────────────
async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  if (t >= 0) {
    // behind the glass: the canyon run, fast at first, with frames blended into blur
    const speed = 1.5 + 1.9 * Math.exp(-t / 16);
    const idx = 24 + t * 1.5 + 1.9 * 16 * (1 - Math.exp(-t / 16));
    await game(ctx, 'canyon', idx, { scale: 1.1 - 0.06 * prog(f, HIT1, 84), blend: speed > 2.2 ? 3 : 2, cy: 0.5 });
    speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.42 * clamp(t / 8), n: 40, inner: 420 });
  }
  const pane = await getGlass();
  E.hideAll3d();
  glass.set(pane, t / 60, {});
  E.draw3d(ctx, { samples: f < HIT1 + 26 ? 7 : 1, shutter: 0.75, setup: (dt) => {
    hookHammer(f + dt);
    glass.set(pane, (t + dt) / 60, {});
  } });
  if (t >= 0) {
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 110, power: 1.5, life: 30, seed: 2 });
    sparks(ctx, f, HIT1, IMPACT[0], IMPACT[1], { n: 60, power: 0.9, life: 44, seed: 9, color: '255,255,255' });
    slam(ctx, 'TWÓJ MINECRAFT.', SAFE.cx, 440, f, HIT1 + 3, { size: 112, maxWidth: 800, fill: WHITE, from: 2.4, frames: 6, lineWidth: 16 });
    slam(ctx, 'NA MAKSA.', SAFE.cx, 640, f, HIT1 + 7, { size: 196, maxWidth: 800, fill: YELLOW, from: 3.4, frames: 7, rot: -0.03, lineWidth: 19 });
  }
  p.sat = 1.18;
  p.contrast = 1.06;
}

async function shotFps(ctx, f, p) {
  const lf = f - S.fps;
  await game(ctx, 'cherry', lf * 1.25, { scale: 1.08, blend: 2, cy: 0.56 });
  speedLines(ctx, f, { cx: 540, cy: 860, alpha: 0.5, n: 54, inner: 440 });
  slam(ctx, 'WIĘCEJ', SAFE.cx, 452, f, S.fps, { size: 160, maxWidth: 800, fill: WHITE, from: 2.8, skew: -0.1, lineWidth: 20 });
  slam(ctx, 'FPS', SAFE.cx, 760, f, S.fps + 5, { size: 370, maxWidth: 820, fill: YELLOW, from: 3.4, skew: -0.1, lineWidth: 30, frames: 7 });
  p.sat = 1.2;
  p.contrast = 1.06;
}

/**
 * A launcher recording in a tilted floating window with a moving camera. `cam` = keyframes of
 * { w (window width in px), rot [x, y, z] degrees, poi [u, v] the point of the picture that sits at `at` [x, y] }.
 */
async function windowShot(ctx, f, p, { clip, frame, lf, cam, bgClip = 'canyon', bgIdx = 60, glow = '255,140,50', aspect = 1.6, crop = [0, 0, 1, 1], seedE = 1, glowColor = '#ff8a2a', sweep = null, headline = true }) {
  await backdrop(ctx, f, { clip: bgClip, idx: bgIdx + lf * 0.5, glow, drift: -lf * 0.9 });
  embers(ctx, f, { n: 30, seed: seedE, alpha: 0.8 });
  const image = await uiFrame(clip, frame);
  E.hideAll3d();
  const c = kf(lf, cam);
  const w = c.w;
  const h = (w / aspect) * (crop[3] / crop[2]);
  const rot = [c.rot[0], c.rot[1] + Math.sin(f * 0.05) * 0.8, c.rot[2]];
  const pos = windowPos(px(c.at[0], c.at[1], 0), { w, h, u: (c.poi[0] - crop[0]) / crop[2], v: (c.poi[1] - crop[1]) / crop[3], rot });
  win.set(image, { w, h, pos, rot, crop, sweep: sweep ?? lerp(-0.3, 1.5, prog(lf, 6, 40)), glowAlpha: 0.34, glowColor, radius: 22 * Math.min(1.6, w / 1000) });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: seedE + 40, alpha: 0.5, size: [16, 30], speed: 2.4 }); // out of focus, in front: depth
  if (headline) scrim(ctx);
}

async function shotKlik(ctx, f, p) {
  const lf = f - S.klik;
  const frame = 14 + lf; // recorded: the cursor reaches „Zoptymalizuj wszystko”, clicks at 26, the result opens
  await windowShot(ctx, f, p, {
    clip: 'opt', frame, lf, bgClip: 'cherry', bgIdx: 40, seedE: 3,
    cam: [
      { t: 0, w: 1060, rot: [14, -26, 3], poi: [0.55, 0.3], at: [540, 840] },
      { t: 9, w: 1950, rot: [8, -14, 1], poi: [0.8, 0.075], at: [600, 800], ease: ease.outExpo },
      { t: 15, w: 1950, rot: [7, -11, 1], poi: [0.8, 0.075], at: [600, 800] },
      { t: 24, w: 1840, rot: [5, -8, 0], poi: [0.5, 0.4], at: [540, 900], ease: ease.outExpo },
      { t: 42, w: 1940, rot: [3, -4, 0], poi: [0.5, 0.4], at: [540, 900] },
    ],
  });
  slam(ctx, '1 KLIK', SAFE.cx, 420, f, S.klik, { size: 200, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 24 });
}

async function shotGraj(ctx, f, p) {
  const lf = f - S.graj;
  const frame = 12 + lf * 2; // recorded: click on GRAJ at 26, the bar fills until 76, „w grze” from 90
  await windowShot(ctx, f, p, {
    clip: 'graj', frame, lf, bgClip: 'canyon', bgIdx: 150, seedE: 5,
    cam: [
      { t: 0, w: 1060, rot: [14, 26, -3], poi: [0.5, 0.36], at: [540, 840] },
      { t: 10, w: 2250, rot: [7, 12, -1], poi: [0.4, 0.4], at: [540, 830], ease: ease.outExpo },
      { t: 42, w: 2450, rot: [3, 5, 0], poi: [0.4, 0.4], at: [540, 830] },
    ],
  });
  slam(ctx, 'ODPALASZ', SAFE.cx, 430, f, S.graj, { size: 170, maxWidth: 810, fill: WHITE, from: 3, skew: -0.08, lineWidth: 20 });
}

async function shotGrasz(ctx, f, p) {
  const lf = f - S.grasz;
  await game(ctx, 'canyon', 150 + lf * 1.5, { scale: 1.07, blend: 2 });
  speedLines(ctx, f, { cx: 540, cy: 880, alpha: 0.4, n: 44, inner: 460 });
  slam(ctx, 'I GRASZ.', SAFE.cx, 700, f, S.grasz, { size: 210, maxWidth: 820, fill: YELLOW, from: 3.2, skew: -0.08, lineWidth: 24 });
  p.sat = 1.2;
  p.contrast = 1.06;
}

async function shotMody(ctx, f, p) {
  const lf = f - S.mody;
  const frame = lf * 1.22; // recorded: the list scrolls (6–32), the cursor goes to „Zainstaluj” and clicks at 52
  await windowShot(ctx, f, p, {
    clip: 'mody', frame, lf, bgClip: 'cherry', bgIdx: 10, glow: '120,255,170', glowColor: '#58e39a', seedE: 7,
    cam: [
      { t: 0, w: 1060, rot: [14, -26, 3], poi: [0.6, 0.45], at: [540, 900] },
      { t: 12, w: 1400, rot: [8, -14, 1], poi: [0.585, 0.42], at: [540, 930], ease: ease.outExpo },
      { t: 38, w: 1440, rot: [6, -5, 0], poi: [0.585, 0.46], at: [540, 930] },
      { t: 50, w: 1640, rot: [5, 5, 0], poi: [0.66, 0.5], at: [540, 900], ease: ease.inOut },
      { t: 84, w: 1720, rot: [3, 8, -1], poi: [0.66, 0.5], at: [540, 900] },
    ],
  });
  slam(ctx, '1000+', SAFE.cx, 440, f, S.mody, { size: 250, maxWidth: 800, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 26 });
  slam(ctx, 'MODÓW', SAFE.cx, 600, f, S.mody + 5, { size: 150, maxWidth: 800, fill: WHITE, from: 3, skew: -0.08, lineWidth: 18 });
  caption(ctx, 'z Modrinth · instalujesz 1 klikiem', 470, 1185, f, S.mody + 2 * BEAT, { size: 37 });
}

async function shotHud(ctx, f, p) {
  const lf = f - S.hud;
  await game(ctx, 'village', 24 + lf * 1.35, { scale: 1.16, cx: 0.5, cy: 0.2, blend: 2 });
  slam(ctx, 'HAMMER CLIENT', 470, 1010, f, S.hud, { size: 120, maxWidth: 670, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 16 });
  slam(ctx, 'W GRZE', 470, 1170, f, S.hud + 5, { size: 170, maxWidth: 670, fill: WHITE, from: 3, skew: -0.08, lineWidth: 21 });
  p.sat = 1.15;
}

let mouseLog = null;
const CURSOR = new Path2D('M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z');
/** The cursor of the game take (the screen recording has none): where the mouse was at clip time tc (seconds). */
function gameCursor(ctx, tc, { scale = 1, ox = 0, oy = 0 } = {}) {
  const log = mouseLog.log;
  let i = 0;
  while (i < log.length - 1 && log[i + 1].t <= tc) i++;
  const a = log[i];
  const b = log[Math.min(i + 1, log.length - 1)];
  const u = b.t > a.t ? clamp((tc - a.t) / (b.t - a.t)) : 0;
  const x = (lerp(a.x, b.x, u) * mouseLog.scale) * scale + ox;
  const y = (lerp(a.y, b.y, u) * mouseLog.scale) * scale + oy;
  for (const e of log) {
    if (!e.click || tc < e.t || tc > e.t + 0.3) continue;
    const k = (tc - e.t) / 0.3;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,190,90,.98)';
    ctx.fillStyle = 'rgba(255,160,60,.25)';
    ctx.beginPath();
    ctx.arc(e.x * mouseLog.scale * scale + ox, e.y * mouseLog.scale * scale + oy, (14 + 40 * ease.outCubic(k)) * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x - 6 * scale, y - 5 * scale);
  ctx.scale(2.3 * scale, 2.3 * scale);
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff';
  ctx.fill(CURSOR);
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#14100c';
  ctx.stroke(CURSOR);
  ctx.restore();
}

/** Hammer Client's own module panel, recorded in the game: the click on „Hammer Mody”, the panel, modules switched on. */
async function shotPanel(ctx, f, p) {
  const lf = f - S.panel;
  if (!mouseLog) mouseLog = await (await fetch('/takes/clips/panel-mouse.json')).json();
  const src = 124 + lf * 1.32; // recorded at 60 fps: click at 128, the modules are switched on at 149, 159, 170, 180
  // the first frames show the game's own menu with the click, then the camera goes in on the grid of modules
  const zoomIn = ease.outExpo(prog(lf, 3, 14));
  const scale = lerp(1.0, 1.36, zoomIn) + 0.05 * prog(lf, 14, 42);
  const cx = lerp(0.5, 0.86, zoomIn);
  const cy = lerp(0.5, 0.42, zoomIn);
  await game(ctx, 'panel', src, { scale, cx, cy });
  gameCursor(ctx, src / 60, { scale, ox: (W - W * scale) * cx, oy: (H - H * scale) * cy });
  scrim(ctx, 180, 600, 0.5);
  slam(ctx, '50+ MODUŁÓW', SAFE.cx, 440, f, S.panel, { size: 128, maxWidth: 810, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 17 });
  p.bloom = 0.3;
  p.contrast = 1.08;
  p.sat = 1.1;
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

async function shotKosm(ctx, f, p) {
  const lf = f - S.kosm;
  // recorded clicks: flame cape 16, wings 37, halo 58, sparks cape 79 – one per beat
  const frame = 16 + lf; // the clicks land exactly on the beats
  const A = 3840 / 3300;
  await windowShot(ctx, f, p, {
    clip: 'skorka', frame, lf, aspect: A, bgClip: 'sunset', bgIdx: 100, glow: '255,190,80', glowColor: '#ffb640', seedE: 11, sweep: -1,
    cam: [
      { t: 0, w: 1500, rot: [12, -24, 3], poi: [0.3, 0.2], at: [540, 860] },
      { t: 9, w: 2500, rot: [7, -12, 1], poi: [0.27, 0.215], at: [540, 880], ease: ease.outExpo },
      { t: 21, w: 2600, rot: [6, -8, 1], poi: [0.26, 0.215], at: [540, 880] },
      { t: 27, w: 3300, rot: [5, 10, -1], poi: [0.31, 0.2], at: [540, 900], ease: ease.outExpo },
      { t: 42, w: 3400, rot: [4, 7, -1], poi: [0.31, 0.2], at: [540, 900] },
      { t: 48, w: 4000, rot: [6, -9, 1], poi: [0.305, 0.165], at: [540, 900], ease: ease.outExpo },
      { t: 63, w: 4100, rot: [5, -6, 1], poi: [0.305, 0.165], at: [540, 900] },
      { t: 69, w: 2900, rot: [4, 8, 0], poi: [0.3, 0.21], at: [540, 900], ease: ease.outExpo },
      { t: 84, w: 3000, rot: [3, 5, 0], poi: [0.3, 0.21], at: [540, 900] },
    ],
  });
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
  await backdrop(ctx, f, { clip: 'cherry', idx: 20 + lf, glow: glows[beat], drift: -lf });
  embers(ctx, f, { n: 30, seed: 13, alpha: 0.8 });
  E.hideAll3d();
  // recorded: nether from frame 21, ocean 51, cherry 81, end 111, deep dark 141 (30 frames each)
  const cards = [
    { win, start: 21, rot: [12, -16, 3], z: -160, color: '#ff5a28', in: 0, at: [[540, 860], [480, 690], [470, 610]], w: [1080, 940, 880] },
    { win: win2, start: 51, rot: [12, 14, -3], z: 0, color: '#3ce6c8', in: BEAT, at: [[600, 980], [600, 980], [610, 860]], w: [940, 940, 880] },
    { win: win3, start: 81, rot: [12, -12, 2], z: 160, color: '#ff78be', in: 2 * BEAT, at: [[470, 1110], [470, 1110], [470, 1110]], w: [880, 880, 880] },
  ];
  const stage = Math.min(2, beat);
  const move = ease.outExpo(prog(lf, stage * BEAT, stage * BEAT + 9));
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
    c.win.set(image, { w, h: w / 1.6, pos: px(at[0], at[1], c.z + 500 * (1 - e)), rot, glowAlpha: 0.3, glowColor: colors ? colors[c.start] : c.color, alpha: clamp(t / 2), radius: 20, sweep: lerp(-0.3, 1.5, prog(t, 3, 30)) });
  }
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 7, seed: 53, alpha: 0.5, size: [16, 30], speed: 2.4 });
  scrim(ctx, 180, 560, 0.6);
  slam(ctx, 'MOTYWY', SAFE.cx, 420, f, S.motywy, { size: 180, maxWidth: 810, fill: YELLOW, from: 3, skew: -0.08, lineWidth: 22 });
  plusBadge(ctx, 790, 512, f, S.motywy + 6, 0.8);
}

async function shotBuild(ctx, f, p) {
  const lf = f - S.build;
  // cuts get faster: 2 per beat, then 4, then every 3 frames
  const cuts = [0, 11, 21, 32, 42, 47, 52, 58, 63, 66, 69, 72, 75, 78, 81, 84];
  let ci = 0;
  while (ci < cuts.length - 1 && lf >= cuts[ci + 1]) ci++;
  const local = lf - cuts[ci];
  const kinds = ['canyon', 'opt', 'cherry', 'graj', 'village', 'skorka', 'canyon', 'motywy', 'cherry', 'mody', 'village', 'canyon', 'cherry', 'village', 'canyon'];
  const kind = kinds[ci % kinds.length];
  if (kind in GAME) {
    await game(ctx, kind, 30 + ci * 13 + local * 2.2, { scale: 1.1 + 0.02 * local, blend: 2 });
  } else {
    const fr = { opt: 60, graj: 70, skorka: 90, motywy: 60 + ci * 9, mody: 80 }[kind];
    const sk = kind === 'skorka';
    const side = ci % 2 ? 1 : -1;
    await windowShot(ctx, f, p, {
      clip: kind, frame: fr + local, lf: local, aspect: sk ? 3840 / 3300 : 1.6, seedE: ci, headline: false,
      cam: [{ t: 0, w: sk ? 3300 : 1300, rot: [8, 14 * side, 0], poi: sk ? [0.3, 0.21] : [0.5, 0.4], at: [540, 860] }, { t: 12, w: sk ? 3500 : 1500, rot: [4, 6 * side, 0], poi: sk ? [0.3, 0.21] : [0.5, 0.4], at: [540, 860] }],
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

/** The title hit: seen from the side, the hammer comes down on the middle of the frame at frame 672. */
const TITLE_HIT = [540, 560];
function titleHammer(ft) {
  const t = ft - S.title;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    // the swing (it starts in the last frames of the build-up): the head falls from the upper right
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  // after the hit: a short bounce, then it floats up into the pose of the logo and slowly turns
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
  // a light sweep over the name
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
  E.vignette(ctx, 0.5);
}

let discordPath = null;
async function getDiscord() {
  if (!discordPath) discordPath = new Path2D((await (await fetch('/assets/img/discord-path.json')).json()).d);
  return discordPath;
}

/** The end card: calm enough to read. Everything that matters sits inside the TikTok-safe area
 *  (x 130–950, y 230–1230; below y 780 nothing wider than x 130–810: the icon column is on the right). */
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  darkStage(ctx, f, { at: [640, 1380], power: 0.85 });
  embers(ctx, f, { n: 56, seed: 41, alpha: 0.9 });
  // the hammer floats at the top right and slowly turns
  E.hideAll3d();
  const fl = Math.sin(f * 0.04) * 10;
  const arrive = ease.outExpo(prog(t, 0, 16));
  E.setHammer({ pos: px(lerp(372, 420, arrive), lerp(548, 1740, arrive) + fl, 0), rot: [22, 34 + Math.sin(f * 0.022) * 24, -40 + Math.sin(f * 0.018) * 5], voxel: lerp(21.5, 33, arrive), pivot: 14, rim: 0.75 });
  E.draw3d(ctx, {});
  const X = 130;
  const inA = clamp(t / 6);
  const brand = type(ctx, 'HAMMER', X, 300, { size: 50, fill: '#ffffff', align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  type(ctx, 'LAUNCHER', X + brand.width + 16, 300, { size: 50, fill: ORANGE, align: 'left', lineWidth: 8, alpha: inA, spacing: 0.03 });
  slam(ctx, 'START', X - 4, 500, f, S.end, { size: 176, fill: WHITE, from: 2.6, lineWidth: 22, spacing: 0.02, align: 'left' });
  const pulse = 1 + 0.028 * hit(f, S.end + BAR * Math.max(1, Math.floor(t / BAR)), 7);
  slam(ctx, '6 GRUDNIA', X - 6, 690, f, S.end + 5, { size: 170, maxWidth: 826, fill: YELLOW, from: 2.8, lineWidth: 22, frames: 7, align: 'left', scale: pulse });
  // a light sweep over the date now and then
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
  // Discord: the owner's sentence, word for word
  const d0 = S.end + 2 * BEAT;
  if (f >= d0) {
    const e = ease.outExpo(prog(f, d0, d0 + 12));
    const x = 130;
    const y = 776 + (1 - e) * 70;
    const w = 690;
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
  const u0 = S.end + 4 * BEAT;
  if (f >= u0) {
    const e = ease.outExpo(prog(f, u0, u0 + 12));
    ctx.save();
    ctx.globalAlpha = clamp((f - u0) / 5);
    const y = 1050 + (1 - e) * 60;
    ctx.font = '900 62px Montserrat';
    const tw = ctx.measureText('hammerclient.com').width;
    E.roundRect(ctx, 130, y, tw + 76, 104, 52);
    ctx.fillStyle = 'rgba(20,13,8,.82)';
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
}

/** The last half second: back to the dull pane with the hammer rising – frame 0 follows without a seam. */
async function shotLoop(ctx, f, p) {
  const t = f - S.loop;
  const pane = await getGlass();
  E.hideAll3d();
  glass.set(pane, -1, {});
  const u = ease.outCubic(clamp(t / 30));
  E.draw3d(ctx, { samples: 4, shutter: 0.7, setup: (dt) => {
    const k = ease.outCubic(clamp((t + dt) / 30));
    const pivot = px(IMPACT[0] + 470 + 700 * (1 - k), IMPACT[1] + 440 + 500 * (1 - k), 120);
    E.setHammer({ pos: pivot, rot: [lerp(10, 44, k), lerp(-20, -40, k), lerp(40, -22, k)], voxel: 47, pivot: 14, rim: 0.6 });
  } });
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: S.title, k: 1.25 }];
const CUTS = [
  { f: S.fps, kind: 'zoom', k: 1 }, { f: S.klik, kind: 'whip', dir: 1 }, { f: S.graj, kind: 'whip', dir: -1 }, { f: S.grasz, kind: 'zoom', k: 1.2 }, { f: S.mody, kind: 'whip', dir: 1 },
  { f: S.hud, kind: 'zoom', k: 1 }, { f: S.panel, kind: 'zoom', k: 0.7 }, { f: S.kosm, kind: 'whip', dir: -1 },
  { f: S.kosm + BEAT, kind: 'zoom', k: 0.6 }, { f: S.kosm + 2 * BEAT, kind: 'zoom', k: 0.6 }, { f: S.kosm + 3 * BEAT, kind: 'zoom', k: 0.6 },
  { f: S.motywy, kind: 'whip', dir: 1 }, { f: S.motywy + BEAT, kind: 'zoom', k: 0.55 }, { f: S.motywy + 2 * BEAT, kind: 'zoom', k: 0.55 }, { f: S.motywy + 3 * BEAT, kind: 'zoom', k: 0.8 },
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
  [S.hook, shotHook], [S.fps, shotFps], [S.klik, shotKlik], [S.graj, shotGraj], [S.grasz, shotGrasz], [S.mody, shotMody], [S.hud, shotHud], [S.panel, shotPanel],
  [S.kosm, shotKosm], [S.motywy, shotMotywy], [S.build, shotBuild], [S.title, shotTitle], [S.end, shotEnd], [S.loop, shotLoop],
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
/** The cover (1080×1920; the profile grid shows about y 240–1680): the hammer through the glass, the date, the sticker. */
window.renderCover = async () => {
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.51], grain: 0.008, vig: 0.42, bloom: 0.5, sat: 1.22, contrast: 1.08 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0f0b08';
  ctx.fillRect(0, 0, W, H);
  const DOWN = 110; // the hit sits a little lower than in the film: the headline has the top
  const HITC = [IMPACT[0], IMPACT[1] + DOWN];
  await game(ctx, 'canyon', 66, { scale: 1.14, cy: 0.3 });
  // light from the hole in the glass
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(HITC[0], HITC[1], 10, HITC[0], HITC[1], 700);
  g.addColorStop(0, 'rgba(255,236,190,0.5)');
  g.addColorStop(0.35, 'rgba(255,170,70,0.2)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  speedLines(ctx, 7, { cx: HITC[0], cy: HITC[1], alpha: 0.5, n: 60, inner: 330 });
  // the dull pane without the film's first line, broken a moment ago
  const pane = E.canvas();
  const pc = pane.getContext('2d');
  pc.filter = 'grayscale(0.8) brightness(0.8) contrast(0.9)';
  cover(pc, await gameFrame('canyon', 24), { scale: 1.06 });
  pc.filter = 'none';
  pc.fillStyle = 'rgba(40,60,100,0.3)';
  pc.fillRect(0, 0, W, H);
  E.hideAll3d();
  E.scene.position.y = -DOWN;
  glass.set(pane, 0.2, {});
  E.setHammer({ pos: px(548, 990, 0), rot: [24, -34, 42], voxel: 50, pivot: 0, heat: 0, rim: 0.95 });
  E.draw3d(ctx, {});
  E.scene.position.y = 0;
  glass.hide();
  sparks(ctx, 9, 0, HITC[0] - 60, HITC[1] + 40, { n: 90, power: 2.3, life: 30, seed: 5 });
  sparks(ctx, 8, 0, HITC[0] - 60, HITC[1] + 40, { n: 40, power: 1.7, life: 40, seed: 12, color: '255,255,255' });
  // top and bottom a little darker: the words stand on it
  const top = ctx.createLinearGradient(0, 180, 0, 760);
  top.addColorStop(0, 'rgba(10,7,5,0.62)');
  top.addColorStop(1, 'rgba(10,7,5,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 760);
  const bottom = ctx.createLinearGradient(0, 1340, 0, 1700);
  bottom.addColorStop(0, 'rgba(10,7,5,0)');
  bottom.addColorStop(1, 'rgba(10,7,5,0.82)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1340, W, 580);
  type(ctx, 'NADCHODZI', 540, 450, { size: 150, maxWidth: 800, fill: WHITE, lineWidth: 26, rot: -0.025 });
  type(ctx, '6 GRUDNIA', 540, 644, { size: 196, maxWidth: 836, fill: YELLOW, lineWidth: 30, rot: -0.025 });
  // the sticker
  ctx.save();
  ctx.translate(352, 826);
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
  // the name with the logo, near the bottom of the grid crop
  const mark = await E.img('/assets/img/logo-mark-big.webp');
  ctx.drawImage(mark, 128, 1446, 200, 200);
  type(ctx, 'HAMMER', 340, 1535, { size: 100, fill: '#ffffff', align: 'left', lineWidth: 20, spacing: 0.02 });
  type(ctx, 'LAUNCHER', 340, 1634, { size: 100, fill: ORANGE, align: 'left', lineWidth: 20, spacing: 0.02 });
  E.finish(3, p);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => true);
