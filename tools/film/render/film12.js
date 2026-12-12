// „PRZENIEŚ SWOJE PACZKI” – the timeline of TikTok #12 (import of instances from the CurseForge App, Prism Launcher and
// MultiMC, the desktop shortcut and the .mrpack import). 1080×1920, 60 fps, 11 bars of 136 frames (105.88 BPM,
// midtempo bass / breakbeat) = 1496 frames = 24.93 s. The same grid as audio12.py: the crate bursts on beat 1 of bar 0
// (frame 34), the launcher finds the instances in bar 1, the pick and the checklist in bar 2, the copy in bar 3, the
// original stays untouched in bar 4, MultiMC in bar 5, the shortcut in bars 6–7, .mrpack in the second half of bar 7,
// the recap and the build in bar 8, the big hit and the end card from bar 9 (frame 1224). Frame 0 is the cover.
// Launcher pictures are real recordings (rec-launcher12.js: the launcher's own renderer, a mock backend with invented
// instances); the crates, doors, the desktop and every word on top are drawn here.
import * as E from '/render/engine.js';

const { W, H, THREE, clamp, lerp, prog, ease, hash, noise, hit, type, slam, embers, sparks, speedLines, px } = E;

const BEAT = 34;
const BAR = 4 * BEAT;
const E8 = BEAT / 2;
export const TOTAL = 11 * BAR; // 1496 frames
const HIT1 = BEAT; // 34: the crate bursts
const S = { hook: 0, find: BAR, pick: 2 * BAR, copy: 3 * BAR, orig: 4 * BAR, mmc: 5 * BAR, skrot: 6 * BAR, desk: 6 * BAR + 3 * BEAT, dbl: 7 * BAR, mrpack: 7 * BAR + 2 * BEAT, recap: 8 * BAR, build: 8 * BAR + 2 * BEAT, end: 9 * BAR, loop: TOTAL - 30 };
const SAFE = { x0: 130, x1: 950, cx: 540, low: 470 }; // below y 780 the text stays inside x 130–810 (centre 470)
const NAMES = [HIT1 + E8, HIT1 + 2 * E8, HIT1 + 3 * E8]; // 51, 68, 85: CurseForge, Prism Launcher, MultiMC
const HOOK_LINE = 3 * BEAT; // 102
const CLICK_OPEN = S.find + BEAT; // 170: „Z innego launchera”
const FOUND = S.find + 2 * BEAT; // 204: SAM JE ZNAJDZIE
const CLICK_PICK = S.pick; // 272: „Survival z ekipą”
const CHIPS = [0, 1, 2, 3, 4, 5, 6].map((i) => S.pick + Math.round((i + 1) * E8)); // 289 … 391
const CLICK_GO = S.copy; // 408: „Importuj”
const COPY_TXT = S.copy + BEAT; // 442
const TOAST_IN = S.copy + BEAT + E8; // 459
const DONE = S.copy + 3 * BEAT; // 510: the copy is done
const SPLIT = S.orig + BEAT; // 578: the copy leaves the original
const LAND = S.orig + 2 * BEAT; // 612
const STAMP = S.orig + 2 * BEAT + E8; // 629
const CLICK_FOLDER = S.mmc + BEAT; // 714
const MMC_RING = S.mmc + 2 * BEAT; // 748
const CLICK_MORE = S.skrot + E8; // 833
const CLICK_SKROT = S.skrot + 2 * BEAT; // 884
const ICON_LAND = S.desk + E8; // 935
const DBL = [S.dbl, S.dbl + 7]; // 952, 959
const RECAP_TXT = [S.recap + E8, S.recap + 2 * BEAT]; // 1105, 1156
const END_LINES = [S.end + BEAT, S.end + 2 * BEAT, S.end + 3 * BEAT]; // 1258, 1292, 1326

const WHITE = ['#ffffff', '#ffffff', '#dceaff'];
const ORANGE = ['#ffd59a', '#ffa040', '#f2741c'];
const BLUE = ['#d8f1ff', '#6ccaff', '#2f8bff'];
const INK = '#0a0c10';
const BLUESHADOW = 'rgba(38,128,255,.95)';

// ───────────────────────────── footage ─────────────────────────────
const pad5 = (n) => String(n).padStart(5, '0');
const TAKES = { import12: 346, folder12: 131, skrot12: 177 };
const take = (clip, i) => E.img(`/takes/launcher/${clip}/f${pad5(clamp(Math.round(i), 0, TAKES[clip] - 1))}.jpg`);
// every launcher crop: right of the sidebar (account, version) and below the title bar (a developer's handle)
const UICROP = [470, 80, 2410, 1720];
// the boxes the recorder measured (take pixels, 2880×1800)
const BOX = {
  btnImport: [1531, 209, 375, 76], btnMrpack: [1922, 209, 350, 76], modal: [580, 335, 1720, 1130], modal2: [580, 176, 1720, 1448],
  item3: [626, 964, 1628, 121], item3on: [626, 805, 1628, 121], what: [622, 1094, 1636, 354], go: [2030, 1518, 228, 76],
  chips: [[652, 1179, 141, 48], [805, 1179, 325, 48], [1142, 1179, 155, 48], [1309, 1179, 265, 48], [1586, 1179, 173, 48], [1771, 1179, 254, 48], [652, 1239, 256, 48]],
  newcard: [1686, 325, 553, 418], toast: [2084, 1634, 760, 130], pickBtn: [622, 1359, 333, 76], itemMmc: [626, 501, 1628, 121],
  more: [1686, 325, 553, 418], menuItem: [1996, 1381, 578, 72], skrotToast: [2099, 1634, 760, 130],
};
/** A point of a take (take pixels) → [u, v] inside UICROP – the floating window's point of interest. */
const poi = (x, y) => [(x - UICROP[0]) / UICROP[2], (y - UICROP[1]) / UICROP[3]];
const mid = (b) => poi(b[0] + b[2] / 2, b[1] + b[3] / 2);
/** Film frame → take frame: piecewise linear through [film, take] keys. */
function remap(f, keys) {
  if (f <= keys[0][0]) return keys[0][1] + (f - keys[0][0]);
  for (let i = 1; i < keys.length; i++) {
    if (f <= keys[i][0]) {
      const [f0, t0] = keys[i - 1];
      const [f1, t1] = keys[i];
      return t0 + ((f - f0) * (t1 - t0)) / (f1 - f0);
    }
  }
  const [fl, tl] = keys[keys.length - 1];
  return tl + (f - fl);
}
// clicks on the beat: the take's own click frames land on the film's beats
const FIND_MAP = [[S.find, 2], [CLICK_OPEN, 32], [S.pick, 109]];
const PICK_MAP = [[S.pick, 109], [S.pick + 3 * BEAT, 150], [CLICK_GO, 178]];
const COPY_MAP = [[CLICK_GO, 178], [DONE, 302], [S.orig, 336]];
const MMC_MAP = [[S.mmc, 0], [CLICK_FOLDER, 32], [S.skrot, 130]];
const SKROT_MAP = [[S.skrot, 12], [CLICK_MORE, 29], [CLICK_SKROT, 84], [S.desk, 118]];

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

/** The film's type: Montserrat 900, a graphite outline and a hard electric-blue shadow. */
const T = (ctx, str, x, y, o = {}) => type(ctx, str, x, y, { stroke: INK, shadow: BLUESHADOW, ...o });
const SL = (ctx, str, x, y, f, f0, o = {}) => slam(ctx, str, x, y, f, f0, { stroke: INK, shadow: BLUESHADOW, ...o });

/** A small caption on a dark graphite plate with a blue edge (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', weight = 800, out = null, maxWidth = 680, edge = 'rgba(90,170,255,.85)' } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + 8));
  ctx.save();
  ctx.globalAlpha = clamp((f - f0 + 1) / 3) * (out != null ? clamp((out - f) / 3) : 1);
  ctx.font = HEAD(weight, size);
  let tw = arrowWidth(ctx, str, size);
  if (tw + size * 1.1 > maxWidth) {
    size *= (maxWidth - size * 1.1) / tw;
    ctx.font = HEAD(weight, size);
    tw = arrowWidth(ctx, str, size);
  }
  const w = tw + size * 1.1;
  const h = size * 1.75;
  const yy = y + (1 - e) * 40;
  E.roundRect(ctx, x - w / 2, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(12,15,20,.9)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  arrowText(ctx, str, x - tw / 2, yy + size * 0.38, size);
  ctx.restore();
}

function arrowWidth(ctx, str, size) {
  return str.split('→').reduce((w, part, i) => w + ctx.measureText(part).width + (i ? size * 1.05 : 0), 0);
}
/** A line with „→” drawn as an arrow (current ctx.font, left-aligned). */
function arrowText(ctx, str, x, y, size) {
  let cx = x;
  str.split('→').forEach((part, i) => {
    if (i) {
      const a0 = cx + size * 0.2;
      const a1 = cx + size * 0.85;
      const ay = y - size * 0.32;
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = size * 0.12;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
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

function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new THREE.Euler(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}

function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 170, color = '110,190,255', frames = 16, width = 9 } = {}) {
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

function scrim(ctx, y0 = 180, y1 = 700, a = 0.62) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(10,12,16,${a})`);
  g.addColorStop(0.55, `rgba(10,12,16,${a * 0.8})`);
  g.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
}

// ───────────────────────────── the stage: graphite, blueprint lines, a floor in perspective ─────────────────────────────
const VP = [540, 960];
const mod = (a, n) => ((a % n) + n) % n;
const DRIFT = 540 / TOTAL; // px per frame: the sheet is where it started after the whole film
const FLOOR_SPEED = 9000 / TOTAL; // the floor lines too (9000 = 75 steps of 120) // the 3D camera looks straight ahead: the floor's horizon is the screen's middle
const CAM = E.CAM_D;
/** A world point on the floor (y = -floor) → screen. */
const floorPt = (xw, zw, floor) => {
  const k = CAM / (CAM - zw);
  return [VP[0] + xw * k, VP[1] + floor * k];
};
let gridCanvas = null;
/** The blueprint sheet behind everything: fine lines, bold lines every fifth, small crosses, dimension marks. Made once. */
function blueprintSheet() {
  if (gridCanvas) return gridCanvas;
  const c = E.canvas(W + 270, H + 270);
  const g = c.getContext('2d');
  const s = 54;
  for (let x = 0; x <= c.width; x += s) {
    g.fillStyle = x % (s * 5) === 0 ? 'rgba(90,160,255,.16)' : 'rgba(90,160,255,.065)';
    g.fillRect(x, 0, x % (s * 5) === 0 ? 2 : 1, c.height);
  }
  for (let y = 0; y <= c.height; y += s) {
    g.fillStyle = y % (s * 5) === 0 ? 'rgba(90,160,255,.16)' : 'rgba(90,160,255,.065)';
    g.fillRect(0, y, c.width, y % (s * 5) === 0 ? 2 : 1);
  }
  g.strokeStyle = 'rgba(120,190,255,.28)';
  g.lineWidth = 2;
  for (let x = 0; x <= c.width; x += s * 5) {
    for (let y = 0; y <= c.height; y += s * 5) {
      g.beginPath();
      g.moveTo(x - 9, y);
      g.lineTo(x + 9, y);
      g.moveTo(x, y - 9);
      g.lineTo(x, y + 9);
      g.stroke();
    }
  }
  // a few dimension lines, like on a drawing
  g.font = '700 15px Montserrat';
  g.fillStyle = 'rgba(120,190,255,.32)';
  const MARKS = [[1, 1, 4], [11, 3, 6], [3, 7, 5], [14, 9, 4], [6, 13, 6], [1, 17, 3], [12, 19, 5], [4, 24, 4], [15, 27, 3], [8, 30, 5]];
  for (const [mx, my, ml] of MARKS) {
    const x = mx * s;
    const y = my * s;
    const len = s * ml;
    g.fillRect(x, y, len, 2);
    g.fillRect(x, y - 8, 2, 18);
    g.fillRect(x + len - 2, y - 8, 2, 18);
    g.fillText(`${len * 4} mm`, x + len / 2 - 24, y - 10);
  }
  gridCanvas = c;
  return c;
}

/** The whole stage: graphite gradient, the blueprint sheet drifting slowly, the floor grid, warm and blue light. */
function stage(ctx, f, { floor = 300, drift = 1, power = 1, warm = [540, 1120], cool = [540, 820], floorAlpha = 1, scroll = 1 } = {}) {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#1a1e25');
  base.addColorStop(0.5, '#13161b');
  base.addColorStop(1, '#0b0d10');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const sheet = blueprintSheet();
  const off = mod(f * DRIFT * drift, 270);
  ctx.drawImage(sheet, -off, -off * 0.6);
  glowAt(ctx, cool[0], cool[1], 900, '40,120,255', 0.28 * power);
  glowAt(ctx, warm[0], warm[1], 820, '255,120,40', 0.3 * power);
  if (floorAlpha > 0) floorGrid(ctx, f, { floor, alpha: floorAlpha, scroll });
}

/** The floor of the 3D layer (y = -floor in world units), drawn as lines in the same perspective, scrolling to us. */
function floorGrid(ctx, f, { floor = 300, alpha = 1, scroll = 1, step = 120 } = {}) {
  ctx.save();
  // a dark floor plane fading into the distance
  const [, yH] = floorPt(0, -12000, floor);
  const fg = ctx.createLinearGradient(0, yH, 0, H);
  fg.addColorStop(0, 'rgba(8,10,14,0)');
  fg.addColorStop(0.25, `rgba(8,10,14,${0.55 * alpha})`);
  fg.addColorStop(1, `rgba(6,8,11,${0.85 * alpha})`);
  ctx.fillStyle = fg;
  ctx.fillRect(0, yH, W, H - yH);
  ctx.lineWidth = 1.6;
  for (let i = -14; i <= 14; i++) {
    const [x0, y0] = floorPt(i * step, -9000, floor);
    const [x1, y1] = floorPt(i * step, 2400, floor);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(70,150,255,0)');
    g.addColorStop(0.55, `rgba(70,150,255,${0.32 * alpha})`);
    g.addColorStop(1, `rgba(110,180,255,${0.5 * alpha})`);
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  const sh = mod(f * FLOOR_SPEED * scroll, step);
  for (let k = 0; k < 70; k++) {
    const z = 2400 - k * step + sh;
    if (z < -9000) break;
    const [, y] = floorPt(0, z, floor);
    if (y > H + 4) continue;
    const a = alpha * 0.42 * clamp((z + 9000) / 7000);
    ctx.fillStyle = `rgba(80,160,255,${a})`;
    ctx.fillRect(0, y, W, z > 0 ? 2 : 1.3);
  }
  ctx.restore();
}

// ───────────────────────────── shipping labels (2D) ─────────────────────────────
/** A shipping label: cream paper, an orange band, black words, a barcode – tilted, with a soft shadow. */
function shipLabel(ctx, str, x, y, { size = 64, rot = -0.05, scale = 1, alpha = 1, sub = null, maxWidth = 0, band = true } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  let tw = ctx.measureText(str).width;
  const bar = size * 1.1; // the barcode on the left
  let w = tw + bar + size * 1.3;
  if (maxWidth && w > maxWidth) {
    size *= maxWidth / w;
    ctx.font = HEAD(900, size);
    tw = ctx.measureText(str).width;
    w = tw + size * 1.1 + size * 1.3;
  }
  const bh = band ? size * 0.34 : 0;
  const h = size * 1.45 + bh + (sub ? size * 0.5 : 0);
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const cut = size * 0.22;
  const shape = (dx, dy) => {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + cut + dx, -h / 2 + dy);
    ctx.lineTo(w / 2 + dx, -h / 2 + dy);
    ctx.lineTo(w / 2 + dx, h / 2 - cut + dy);
    ctx.lineTo(w / 2 - cut + dx, h / 2 + dy);
    ctx.lineTo(-w / 2 + dx, h / 2 + dy);
    ctx.lineTo(-w / 2 + dx, -h / 2 + cut + dy);
    ctx.closePath();
  };
  shape(size * 0.08, size * 0.14);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  shape(0, 0);
  const pg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  pg.addColorStop(0, '#fbf4e3');
  pg.addColorStop(1, '#e9dcc0');
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (band) {
    ctx.fillStyle = '#ff8a2a';
    ctx.fillRect(-w / 2, -h / 2, w, bh);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 40; i++) ctx.fillRect(-w / 2 + i * size * 0.5 + size * 0.1, -h / 2 + bh * 0.4, size * 0.2, bh * 0.2);
  }
  // barcode
  const bx = -w / 2 + size * 0.35;
  const by = -h / 2 + bh + size * 0.28;
  const bhh = h - bh - size * 0.56;
  ctx.fillStyle = '#16120c';
  let xx = 0;
  for (let i = 0; xx < bar * 0.8; i++) {
    const bw = size * (0.03 + 0.06 * hash(i * 7.1 + str.length));
    ctx.fillRect(bx + xx, by, bw, bhh);
    xx += bw + size * (0.03 + 0.04 * hash(i * 3.3));
  }
  ctx.restore();
  ctx.lineWidth = Math.max(2, size * 0.05);
  ctx.strokeStyle = 'rgba(60,40,20,.55)';
  shape(0, 0);
  ctx.stroke();
  ctx.fillStyle = '#15110b';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const tx = -w / 2 + bar + size * 0.55;
  ctx.font = HEAD(900, size);
  ctx.fillText(str, tx, -h / 2 + bh + size * 0.78);
  if (sub) {
    ctx.font = HEAD(700, size * 0.36);
    ctx.fillStyle = 'rgba(30,24,16,.75)';
    ctx.fillText(sub, tx, -h / 2 + bh + size * 1.48);
  }
  ctx.restore();
  return w * scale;
}
/** A label slapped on at f0 (big → its size with a little overshoot), then it sits. */
function labelIn(ctx, str, x, y, f, f0, o = {}) {
  if (f < f0) return;
  if (o.out != null && f >= o.out) return;
  const t = prog(f, f0, f0 + 9);
  const k = t < 1 ? lerp(1.9, 1, ease.outBack(t, 2.2)) : 1;
  let a = clamp((f - f0 + 1) / 2);
  if (o.out != null) a *= clamp((o.out - f) / 4);
  shipLabel(ctx, str, x, y, { ...o, scale: (o.scale ?? 1) * k, alpha: a * (o.alpha ?? 1), rot: (o.rot ?? -0.05) + 0.12 * (1 - ease.outCubic(t)) });
}

/** A rubber stamp (blue ink): a frame and words, slammed at f0 with a little shake. */
function stampMark(ctx, str, x, y, f, f0, { size = 70, rot = -0.14 } = {}) {
  if (f < f0) return;
  const t = prog(f, f0, f0 + 6);
  const k = lerp(2.2, 1, ease.outExpo(t));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(k, k);
  ctx.globalAlpha = clamp((f - f0 + 1) / 2);
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const w = tw + size * 0.9;
  const h = size * 1.5;
  E.roundRect(ctx, -w / 2, -h / 2, w, h, size * 0.2);
  ctx.fillStyle = 'rgba(8,16,30,.72)';
  ctx.fill();
  ctx.shadowColor = 'rgba(40,130,255,.6)';
  ctx.shadowBlur = 18;
  ctx.lineWidth = size * 0.11;
  ctx.strokeStyle = '#5cc2ff';
  E.roundRect(ctx, -w / 2, -h / 2, w, h, size * 0.2);
  ctx.stroke();
  ctx.lineWidth = size * 0.04;
  E.roundRect(ctx, -w / 2 + size * 0.16, -h / 2 + size * 0.16, w - size * 0.32, h - size * 0.32, size * 0.12);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#5cc2ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.06);
  // worn ink: little specks of the plate's colour over the letters and the frame
  ctx.fillStyle = 'rgba(8,16,30,.55)';
  for (let i = 0; i < 60; i++) ctx.fillRect(-w / 2 + hash(i * 1.3) * w, -h / 2 + hash(i * 4.1) * h, 2 + 4 * hash(i * 3.9), 2 + 3 * hash(i * 6.1));
  ctx.restore();
}

/** A pill with a check („GOTOWE”). */
function okPill(ctx, str, x, y, f, f0, { size = 40, color = '#2fbf68', out = null, rot = -0.04 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const k = ease.outBack(prog(f, f0, f0 + 8), 2) * (out != null ? 1 - ease.inCubic(prog(f, out - 4, out)) : 1);
  ctx.save();
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const w = tw + size * 2.2;
  const h = size * 1.7;
  ctx.translate(x, y);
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

let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));
let APPICON = null;
const appIcon = async () => APPICON ?? (APPICON = await E.img('/assets/img/logo-app.png'));

/** „HAMMER LAUNCHER” with the logo, centred on x (the brand line of the cover and the end card). */
async function brandLine(ctx, x, y, { size = 62, alpha = 1, scale = 1, maxWidth = 820 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = `900 ${size}px Montserrat`;
  const full = (ctx.measureText('HAMMER').width + ctx.measureText('LAUNCHER').width) * 1.02 + size * 2.16;
  if (full > maxWidth) {
    size *= maxWidth / full;
    ctx.font = `900 ${size}px Montserrat`;
  }
  const w1 = ctx.measureText('HAMMER').width * 1.02;
  const w2 = ctx.measureText('LAUNCHER').width * 1.02;
  const ls = size * 1.68;
  const total = ls + size * 0.22 + w1 + size * 0.26 + w2;
  const x0 = -total / 2;
  glowAt(ctx, x0 + ls / 2, -size * 0.35, ls * 1.2, '255,150,60', 0.45 * alpha);
  ctx.drawImage(await logo(), x0, -size * 1.2, ls, ls);
  T(ctx, 'HAMMER', x0 + ls + size * 0.22, 0, { size, fill: '#ffffff', align: 'left', lineWidth: size * 0.2, spacing: 0.02, alpha });
  T(ctx, 'LAUNCHER', x0 + ls + size * 0.22 + w1 + size * 0.26, 0, { size, fill: ORANGE, align: 'left', lineWidth: size * 0.2, spacing: 0.02, alpha });
  ctx.restore();
}

// ───────────────────────────── the 3D crates (voxels) ─────────────────────────────
const LIGHT = new THREE.Vector3(0.35, 0.8, 0.55).normalize();
const voxelShader = {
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
    uniform vec3 uLight; uniform float uHeat; uniform float uAlpha; uniform float uHolo; uniform float uTime;
    varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
    void main() {
      vec3 n = normalize(vN);
      float d = max(dot(n, uLight), 0.0);
      float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      float seam = mix(0.66, 1.0, smoothstep(0.0, 0.09, edge));
      float emit = step(1.01, max(vColor.r, max(vColor.g, vColor.b)));
      vec3 col = vColor * (0.55 + 0.62 * d) * seam;
      vec3 h = normalize(uLight + vView);
      col += vec3(1.0, 0.94, 0.85) * pow(max(dot(n, h), 0.0), 28.0) * 0.3;
      float rim = pow(1.0 - max(dot(n, vView), 0.0), 2.4);
      col += vec3(0.25, 0.55, 1.0) * rim * 0.6;
      col = mix(col, vColor * (0.85 + 0.15 * seam), emit);
      float scan = 0.72 + 0.28 * sin(gl_FragCoord.y * 0.7 - uTime * 9.0);
      vec3 holo = vec3(0.22, 0.62, 1.0) * (0.45 + 1.1 * rim + 0.35 * (1.0 - seam)) * scan + vec3(0.6, 0.85, 1.0) * (1.0 - seam) * 0.5;
      col = mix(col, holo, uHolo);
      col = mix(col, vec3(1.0, 0.94, 0.8), uHeat);
      float a = uAlpha * mix(1.0, 0.5 + 0.35 * rim + 0.3 * (1.0 - seam), uHolo);
      gl_FragColor = vec4(col * a, a);
      #include <colorspace_fragment>
    }`,
};
function voxelMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uLight: { value: LIGHT }, uHeat: { value: 0 }, uAlpha: { value: 1 }, uHolo: { value: 0 }, uTime: { value: 0 } },
    ...voxelShader,
    transparent: true,
    premultipliedAlpha: true,
  });
}

const CN = 8; // a crate is 8×8×8 voxels (only the shell)
const C = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const WOOD = ['#d6913f', '#c98536', '#bb772d', '#e09c48'].map((h) => C(h));
const FRAME = [C('#7a4721'), C('#6a3c1b')];
const STEEL = [C('#4fa6ff'), C('#3b8cf0')];
const STRAP = [C('#2f7ee6'), C('#2a6fd0')];
const CRATE_CELLS = (() => {
  const cells = [];
  const m = (CN - 1) / 2;
  for (let x = 0; x < CN; x++)
    for (let y = 0; y < CN; y++)
      for (let z = 0; z < CN; z++) {
        const bx = x === 0 || x === CN - 1;
        const by = y === 0 || y === CN - 1;
        const bz = z === 0 || z === CN - 1;
        const n = bx + by + bz;
        if (n === 0) continue;
        let c;
        if (n === 3) c = STEEL[0];
        else if (n === 2) c = (x === 1 || x === CN - 2 || y === 1 || y === CN - 2 || z === 1 || z === CN - 2) && hash(x * 3 + y * 5 + z * 7) < 0.25 ? STEEL[1] : FRAME[(x + y + z) % 2];
        else if ((y === 3 || y === 4) && !by) c = STRAP[(x + z) % 2]; // a blue strap round the middle
        else c = WOOD[(by ? x : y) % 2 === 0 ? (hash(x * 1.7 + y * 2.3 + z * 3.1) < 0.5 ? 0 : 3) : hash(x + y * 9 + z * 31) < 0.5 ? 1 : 2]; // planks
        cells.push({ p: [x - m, y - m, z - m], c });
      }
  const R = E.rng(1212);
  for (const c of cells) {
    const [x, y, z] = c.p;
    const d = Math.hypot(x, y, z) + 0.4;
    const sp = 18 + 30 * R();
    c.v = [(x / d + (R() - 0.5) * 0.8) * sp, (y / d + (R() - 0.3) * 0.8) * sp, (z / d + (R() - 0.2) * 0.8) * sp + 14];
    c.axis = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    c.spin = (3 + 9 * R()) * (R() < 0.5 ? -1 : 1);
    c.life = 0.45 + 0.45 * R();
  }
  return cells;
})();
const BOXGEO = new THREE.BoxGeometry(1, 1, 1);

/** The shipping label of a crate as a texture: cream paper, an orange band, the word, the folder or file it stands for. */
function labelTexture(word, sub) {
  const c = E.canvas(512, 300);
  const g = c.getContext('2d');
  g.fillStyle = '#f4ead3';
  g.fillRect(0, 0, 512, 300);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(120,90,50,${0.03 + 0.05 * hash(i * 1.9)})`;
    g.fillRect(hash(i * 3.1) * 512, hash(i * 7.3) * 300, 2, 2);
  }
  g.fillStyle = '#ff8a2a';
  g.fillRect(0, 0, 512, 54);
  g.font = '900 30px Montserrat';
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  g.fillText('HAMMER', 22, 29);
  g.fillStyle = '#1a1006';
  g.fillText('▲▲', 440, 29);
  g.fillStyle = '#15110b';
  let size = 112;
  g.font = `900 ${size}px Montserrat`;
  while (g.measureText(word).width > 460 && size > 40) g.font = `900 ${(size -= 4)}px Montserrat`;
  g.textAlign = 'center';
  g.fillText(word, 256, 150);
  g.font = '700 34px Montserrat';
  g.fillStyle = 'rgba(30,24,16,.75)';
  g.fillText(sub, 256, 222);
  let xx = 26;
  for (let i = 0; xx < 486; i++) {
    const bw = 3 + 7 * hash(i * 7.7 + word.length);
    g.fillRect(xx, 252, bw, 34);
    xx += bw + 3 + 5 * hash(i * 2.3);
  }
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(70,50,30,.6)';
  g.strokeRect(4, 4, 504, 292);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
const labelShader = {
  vertexShader: `
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    void main() {
      vUv = uv;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vView = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform sampler2D map; uniform vec3 uLight; uniform float uHeat; uniform float uAlpha; uniform float uHolo; uniform float uTime;
    varying vec2 vUv; varying vec3 vN; varying vec3 vView;
    void main() {
      vec3 n = normalize(vN);
      float d = max(dot(n, uLight), 0.0);
      vec3 col = texture2D(map, vUv).rgb * (0.66 + 0.45 * d);
      float scan = 0.72 + 0.28 * sin(gl_FragCoord.y * 0.7 - uTime * 9.0);
      float l = dot(col, vec3(0.33));
      col = mix(col, vec3(0.3, 0.7, 1.0) * (0.25 + 1.1 * (1.0 - l)) * scan, uHolo);
      col = mix(col, vec3(1.0, 0.94, 0.8), uHeat);
      float a = uAlpha * mix(1.0, 0.75, uHolo);
      gl_FragColor = vec4(col * a, a);
      #include <colorspace_fragment>
    }`,
};

/** One crate: the voxel shell (it can burst), a label on the front and one on the top. */
const allCrates = [];
function makeCrate(word, sub) {
  const mat = voxelMaterial();
  const mesh = new THREE.InstancedMesh(BOXGEO, mat, CRATE_CELLS.length);
  CRATE_CELLS.forEach((c, i) => mesh.setColorAt(i, c.c));
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  const lmat = new THREE.ShaderMaterial({ uniforms: { map: { value: labelTexture(word, sub) }, uLight: { value: LIGHT }, uHeat: { value: 0 }, uAlpha: { value: 1 }, uHolo: { value: 0 }, uTime: { value: 0 } }, ...labelShader, transparent: true, premultipliedAlpha: true });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(5.9, 3.46), lmat);
  front.position.set(0, -0.2, CN / 2 + 0.03);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.58), lmat);
  top.rotation.x = -Math.PI / 2;
  top.rotation.z = 0.12;
  top.position.set(0.3, CN / 2 + 0.03, 0.4);
  const group = new THREE.Group();
  group.add(mesh, front, top);
  group.visible = false;
  E.scene.add(group);
  allCrates.push(() => {
    lmat.uniforms.map.value.dispose();
    lmat.uniforms.map.value = labelTexture(word, sub);
  });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const gLocal = new THREE.Vector3();
  let lastT = null;
  return {
    group,
    /** at: screen point (z = 0 units) of the centre, z: depth; voxel: px per voxel; rot: degrees; t: seconds since the burst. */
    set({ at, z = 0, voxel = 24, rot = [0, 0, 0], t = -1, heat = 0, holo = 0, alpha = 1, squash = 0, time = 0, world = null }) {
      group.visible = alpha > 0.002;
      if (!group.visible) return;
      group.position.copy(world ?? px(at[0], at[1], z));
      group.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'XYZ');
      group.scale.set(voxel * (1 + squash * 0.18), voxel * (1 - squash * 0.22), voxel * (1 + squash * 0.18));
      group.updateMatrixWorld();
      for (const m of [mat, lmat]) {
        m.uniforms.uHeat.value = heat;
        m.uniforms.uAlpha.value = alpha;
        m.uniforms.uHolo.value = holo;
        m.uniforms.uTime.value = time;
        m.depthWrite = holo < 0.5;
      }
      front.visible = top.visible = t < 0;
      const key = t < 0 ? -1 : t;
      if (key === lastT) return;
      lastT = key;
      gLocal.set(0, -46, 0).applyQuaternion(group.quaternion.clone().invert());
      CRATE_CELLS.forEach((c, i) => {
        if (t < 0) {
          pos.set(c.p[0], c.p[1], c.p[2]);
          q.identity();
          sc.setScalar(1);
        } else {
          const k = (1 - Math.exp(-t * 2.2)) / 2.2;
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
}

// what the launcher copies (importer.js COPIED) – one crate for each, plus the two of the „original” scene
const KINDS = [['MODY', 'mods/'], ['ŚWIATY', 'saves/'], ['USTAWIENIA', 'options.txt'], ['SHADERY', 'shaderpacks/'], ['SERWERY', 'servers.dat'], ['KONFIGI', 'config/'], ['ZASOBY', 'resourcepacks/']];
const crates = KINDS.map(([w, s]) => makeCrate(w, s));
const hero = makeCrate('MODY', 'mods/');
const original = makeCrate('ORYGINAŁ', 'Survival z ekipą');
const copyCrate = makeCrate('KOPIA', 'Hammer Launcher');

// ───────────────────────────── the doors (portals of the three launchers) ─────────────────────────────
const portalMat = () =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uAlpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform float uPower; uniform float uAlpha; varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * vec2(5.0, 8.0) / 4.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float s = sin(a * 3.0 + r * 7.0 - uTime * 5.0) * 0.5 + 0.5;
        float s2 = sin(a * 5.0 - r * 11.0 + uTime * 3.1) * 0.5 + 0.5;
        float core = exp(-r * r * 4.0);
        vec3 col = vec3(0.1, 0.38, 1.0) * (0.3 + 0.8 * s * s2) + vec3(0.55, 0.85, 1.0) * core * 0.75;
        float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        col += vec3(0.5, 0.8, 1.0) * (1.0 - smoothstep(0.0, 0.07, e)) * 0.8;
        float al = uAlpha * smoothstep(0.0, 0.02, e);
        col *= uPower;
        gl_FragColor = vec4(col * al, al);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
const DOOR_CELLS = (() => {
  const cells = [];
  for (let x = -3; x <= 3; x++)
    for (let y = 0; y <= 9; y++)
      for (const z of [-0.5, 0.5]) {
        const edge = Math.abs(x) === 3 || y === 9 || y === 0;
        if (!edge) continue;
        const inner = (Math.abs(x) === 3 && y > 0 && y < 9) || (y === 9 && Math.abs(x) < 3) || (y === 0 && Math.abs(x) < 3);
        const glow = z > 0 && inner && (x + y) % 2 === 0;
        cells.push({ p: [x, y + 0.5, z], c: glow ? new THREE.Color(0.55, 1.35, 3.2) : C(hash(x * 5 + y * 3 + z) < 0.5 ? '#2c323c' : '#363d49') });
      }
  return cells;
})();
function makeDoor() {
  const mat = voxelMaterial();
  const mesh = new THREE.InstancedMesh(BOXGEO, mat, DOOR_CELLS.length);
  const m4 = new THREE.Matrix4();
  DOOR_CELLS.forEach((c, i) => {
    m4.makeTranslation(c.p[0], c.p[1], c.p[2]);
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, c.c);
  });
  mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  const pm = portalMat();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(5, 8), pm);
  plane.position.set(0, 5, 0);
  const group = new THREE.Group();
  group.add(mesh, plane);
  group.visible = false;
  E.scene.add(group);
  return {
    group,
    set({ world, voxel = 22, rotY = 0, power = 1, alpha = 1, time = 0, heat = 0 }) {
      group.visible = alpha > 0.002;
      group.position.copy(world);
      group.rotation.set(0, THREE.MathUtils.degToRad(rotY), 0);
      group.scale.setScalar(voxel);
      mat.uniforms.uAlpha.value = alpha;
      mat.uniforms.uHeat.value = heat;
      pm.uniforms.uTime.value = time;
      pm.uniforms.uPower.value = power;
      pm.uniforms.uAlpha.value = alpha;
    },
  };
}
const doors = [makeDoor(), makeDoor(), makeDoor()];
// the hub: CurseForge left, Prism Launcher in the middle, MultiMC right (the short name keeps its tag inside x ≤ 810)
const HUB_FLOOR = 245;
const DOORS = [
  { name: 'CurseForge', x: -345, z: -210, rotY: 30 },
  { name: 'Prism Launcher', x: 0, z: -470, rotY: 0 },
  { name: 'MultiMC', x: 345, z: -210, rotY: -30 },
];
const DOOR_VOX = 31;
const doorWorld = (d, push = 0) => new THREE.Vector3(d.x, -HUB_FLOOR, d.z + push);
/** Where a door's opening is on the screen (its middle) and the top of its frame. */
function doorScreen(d, push = 0) {
  const k = CAM / (CAM - d.z - push);
  const cx = VP[0] + d.x * k;
  const base = VP[1] + HUB_FLOOR * k;
  return { cx, mid: base - 5 * DOOR_VOX * k, top: base - 10.2 * DOOR_VOX * k, k };
}
const project = (v) => {
  const p = v.clone().project(E.camera);
  return [(p.x + 1) * 0.5 * W, (1 - p.y) * 0.5 * H];
};

/** The stream: crates leave the doors and fly at us (a period of one bar, so the loop to frame 0 has no seam). */
const STREAM = [0, 1, 2, 3, 4, 5].map((s) => ({ door: s % 3, phase: (s * 47 + (s >= 3 ? 23 : 0)) % BAR, kind: (s * 3 + 1) % KINDS.length, side: s % 3 === 1 ? (s >= 3 ? 1 : -1) : s % 3 === 0 ? -1 : 1 }));
const STREAM_LIFE = 118;
function streamCrate(s, f, { speed = 1, from = null, push = 0 } = {}) {
  const d = DOORS[s.door];
  let g = (((f * speed + s.phase) % BAR) + BAR) % BAR;
  if (from != null && f - from < g) return null; // a stream that starts at frame `from`
  const u = g / STREAM_LIFE;
  if (u > 1) return null;
  const start = new THREE.Vector3(d.x, -HUB_FLOOR + 5 * DOOR_VOX, d.z + push + 20);
  const end = new THREE.Vector3(d.x * 1.6 + s.side * 560, -HUB_FLOOR - 1000, 1500);
  const e = u ** 1.6;
  const p = start.clone().lerp(end, e);
  p.y += Math.sin(Math.PI * Math.min(1, u * 1.2)) * 240;
  const rot = [lerp(-10, 40, u) + s.phase * 0.3, s.side * lerp(10, 70, u) + s.phase, lerp(0, 25 * s.side, u)];
  return { world: p, rot, alpha: clamp(u * 10) };
}

/** Doors and the stream (and their light in 2D, drawn before the 3D). */
function hubGlow(ctx, f, { power = [1, 1, 1], alpha = 1, push = 0 } = {}) {
  DOORS.forEach((d, i) => {
    const s = doorScreen(d, push);
    glowAt(ctx, s.cx, s.mid, 330 * s.k, '50,140,255', 0.55 * alpha * power[i]);
  });
}
function hub3d(f, { power = [1, 1, 1], alpha = 1, stream = 1, speed = 1, heat = [0, 0, 0], push = 0 } = {}) {
  DOORS.forEach((d, i) => doors[i].set({ world: doorWorld(d, push), voxel: DOOR_VOX, rotY: d.rotY, power: power[i], alpha, time: f / 60 + i * 2.1, heat: heat[i] }));
  STREAM.forEach((s, i) => {
    const c = crates[i];
    const p = stream > 0 ? streamCrate(s, f, { speed, push }) : null;
    if (!p) return c.hide();
    c.set({ world: p.world, voxel: 17, rot: p.rot, alpha: p.alpha * alpha * stream, time: f / 60 });
  });
}
/** The label of the cover and the end card: the three launchers' names as plain text. */
const COVER_LABEL = ['CURSEFORGE · PRISM · MULTIMC', SAFE.low, 868, { size: 44, rot: -0.03, maxWidth: 660 }];
const coverLabel = (ctx, alpha = 1) => shipLabel(ctx, COVER_LABEL[0], COVER_LABEL[1], COVER_LABEL[2], { ...COVER_LABEL[3], alpha });

/** The hero crate's path: out of the middle door (g = -30), the cover's pose (g = 0), at us – it bursts at g = 34. */
const BRAND_Y = 338; // the brand line of the cover and the end card
function heroPose(g) {
  const cover = { at: [556, 1236], z: 150, rot: [-15, 29, 6], voxel: 30 };
  if (g <= 0) {
    const u = ease.outCubic(clamp((g + 30) / 30));
    const d = doorScreen(DOORS[1]);
    return { at: [lerp(d.cx, cover.at[0], u), lerp(d.mid, cover.at[1], u)], z: lerp(DOORS[1].z + 30, cover.z, u), rot: [lerp(10, cover.rot[0], u), lerp(-40, cover.rot[1], u), lerp(-10, cover.rot[2], u)], voxel: cover.voxel, alpha: clamp((g + 30) / 4) };
  }
  const u = ease.inCubic(clamp(g / HIT1));
  return { at: [lerp(cover.at[0], 540, u), lerp(cover.at[1], 900, u)], z: lerp(cover.z, 1350, u), rot: [lerp(cover.rot[0], -4, u), lerp(cover.rot[1], 8, u), lerp(cover.rot[2], 0, u)], voxel: cover.voxel, alpha: 1 };
}

// ───────────────────────────── floating windows ─────────────────────────────
const win = E.makeWindow();
const win2 = E.makeWindow();
for (const w of [win, win2]) w.group.children[2].material.uniforms.uEdge.value.set('#9fd6ff');

/** A recording (or part of it) in a tilted floating window. crop: [x, y, w, h] in the picture's pixels. */
function floatWin(w0, image, f, lf, { crop, cam, z = 0, alpha = 1, glowColor = '#2f8bff', sweepAt = 6, glowAlpha = 0.4 }) {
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

// a take frame with marks drawn into it (orange frames round real elements; they move with the footage)
const markPics = [E.canvas(2880, 1800), E.canvas(2880, 1800)];
let markTurn = 0;
function marked(image, draw) {
  const c = markPics[(markTurn = 1 - markTurn)];
  const g = c.getContext('2d');
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.drawImage(image, 0, 0);
  draw(g);
  return c;
}
/** An orange frame drawing itself round a box (take pixels), with a glow. */
function frameBox(g, b, u, { color = '255,150,50', pad = 10, width = 7, alpha = 1, fill = 0 } = {}) {
  if (u <= 0) return;
  const [x, y, w, h] = [b[0] - pad, b[1] - pad, b[2] + 2 * pad, b[3] + 2 * pad];
  g.save();
  g.globalAlpha = alpha;
  if (fill > 0) {
    g.fillStyle = `rgba(${color},${0.16 * fill})`;
    E.roundRect(g, x, y, w, h, 18);
    g.fill();
  }
  g.shadowColor = `rgba(${color},.9)`;
  g.shadowBlur = 22;
  g.strokeStyle = `rgb(${color})`;
  g.lineWidth = width;
  g.lineCap = 'round';
  const per = 2 * (w + h);
  g.setLineDash([per * clamp(u), per]);
  E.roundRect(g, x, y, w, h, 18);
  g.stroke();
  g.restore();
}

// ───────────────────────────── 0 · the hook (frame 0 = the cover) ─────────────────────────────
// the cover's headline lives in y 480–780 (the profile grid's crop and, full width, only above y 780 for the phone)
function coverHeadline(ctx, { alpha = 1, scale = 1, spread = 0 } = {}) {
  ctx.save();
  ctx.translate(540, 660);
  ctx.scale(scale, scale);
  ctx.translate(-540, -660);
  T(ctx, 'PRZENIEŚ', 540, 642 - spread * 130, { size: 172, maxWidth: 820, fill: WHITE, lineWidth: 26, rot: -0.035, alpha });
  T(ctx, 'SWOJE PACZKI', 540, 772 + spread * 130, { size: 124, maxWidth: 790, fill: ORANGE, lineWidth: 21, rot: -0.035, alpha });
  ctx.restore();
}
/** The hub's slow push-in in the hook (0 on the cover). */
const hookPush = (f) => 40 * ease.inCubic(prog(f, 0, HIT1)) + 130 * ease.outCubic(prog(f, HIT1, BAR));

async function shotHook(ctx, f, p) {
  const t = f - HIT1;
  const flare = (i) => (f >= NAMES[i] ? 0.6 + 2.2 * hit(f, NAMES[i], 10) : 1);
  const push = hookPush(f);
  stage(ctx, f, { floor: HUB_FLOOR, power: 1 + 0.8 * hit(f, HIT1, 16) });
  hubGlow(ctx, f, { power: [flare(0), flare(1), flare(2)], push });
  embers(ctx, f + 5000, { n: 26, seed: 4, alpha: 0.55, color: [120, 190, 255] });
  E.hideAll3d();
  const before = t < 0;
  E.draw3d(ctx, {
    samples: f > 14 && before ? 4 : t >= 0 && t < 24 ? 3 : 1,
    shutter: 0.8,
    setup: (dt) => {
      const g = f + dt;
      hub3d(g, { power: [flare(0), flare(1), flare(2)], heat: [0, 1, 2].map((i) => (f >= NAMES[i] ? 0.45 * hit(f, NAMES[i], 6) : 0)), push: hookPush(g) });
      const hp = heroPose(Math.min(g, HIT1));
      hero.set({ ...hp, t: t >= 0 ? (t + dt) / 60 : -1, heat: t >= 0 ? 0.6 * hit(f, HIT1, 4) : 0.25 * prog(g, 20, HIT1) ** 2, time: g / 60 });
    },
  });
  if (before) {
    // the cover's headline: from frame 1 on it pushes towards us and blows apart just before the hit
    const k = ease.inCubic(prog(f, 18, HIT1));
    ctx.save();
    ctx.translate(0, k * 260);
    coverLabel(ctx, 1 - ease.inCubic(prog(f, 10, 26)));
    ctx.restore();
    coverHeadline(ctx, { alpha: 1 - k, scale: 1 + 0.04 * prog(f, 0, 18) + 0.9 * k, spread: k });
    await brandLine(ctx, 540, BRAND_Y - 90 * ease.inCubic(prog(f, 4, 18)), { size: 54, alpha: 1 - prog(f, 8, 18) });
  } else {
    sparks(ctx, f, HIT1, 540, 900, { n: 110, power: 1.7, life: 30, seed: 2, color: '120,190,255' });
    sparks(ctx, f, HIT1, 540, 900, { n: 60, power: 1.2, life: 40, seed: 9, color: '255,190,110' });
    speedLines(ctx, f, { cx: 540, cy: 900, alpha: 0.4 * clamp(t / 6) * (1 - prog(f, HIT1 + 30, BAR)), n: 40, inner: 420, color: '160,210,255' });
    scrim(ctx, 200, 1000, 0.5 * clamp(t / 4));
    const out = HOOK_LINE;
    SL(ctx, 'MASZ MODY W:', SAFE.cx, 430, f, HIT1 + 2, { size: 120, maxWidth: 820, fill: WHITE, from: 2.8, lineWidth: 18, rot: -0.03, out });
    const NAME_LABELS = ['CURSEFORGE', 'PRISM LAUNCHER', 'MULTIMC'];
    NAME_LABELS.forEach((n, i) => labelIn(ctx, n, [520, 550, SAFE.low][i], 590 + i * 148, f, NAMES[i], { size: 76, rot: [-0.06, 0.035, -0.04][i], maxWidth: i === 2 ? 660 : 780, out }));
    if (f >= HOOK_LINE) {
      SL(ctx, 'PRZENIEŚ JE DO', SAFE.cx, 520, f, HOOK_LINE, { size: 100, maxWidth: 820, fill: WHITE, from: 2.6, lineWidth: 16, rot: -0.03 });
      const e = ease.outExpo(prog(f, HOOK_LINE + 4, HOOK_LINE + 11));
      if (f >= HOOK_LINE + 4) await brandLine(ctx, SAFE.cx, 700, { size: 84, maxWidth: 800, scale: lerp(2.4, 1, e), alpha: clamp((f - HOOK_LINE - 3) / 2) });
    }
  }
  p.zoom *= before ? 1 + 0.05 * ease.inCubic(prog(f, 0, HIT1)) : 1;
  p.sat = 1.12;
  p.contrast = 1.06;
}

// ───────────────────────────── 1 · the launcher finds them ─────────────────────────────
async function shotFind(ctx, f, p) {
  const lf = f - S.find;
  stage(ctx, f, { floorAlpha: 0, power: 0.8, warm: [540, 1300] });
  E.hideAll3d();
  const tf = remap(f, FIND_MAP);
  let image = await take('import12', tf);
  if (f < CLICK_OPEN + 4) image = marked(image, (g) => frameBox(g, BOX.btnImport, prog(f, S.find + 4, S.find + 20), { pad: 12 }));
  const enter = ease.outExpo(prog(lf, 0, 12));
  floatWin(win, image, f, lf, {
    crop: UICROP,
    z: -500 * (1 - enter),
    sweepAt: 2,
    cam: [
      { t: 0, w: 2500, rot: [10, -14, 2], poi: mid(BOX.btnImport), at: [560, 1060] },
      { t: 30, w: 2700, rot: [6, -6, 0], poi: mid(BOX.btnImport), at: [540, 1060], ease: ease.inOut },
      { t: 50, w: 1520, rot: [8, 8, -1], poi: mid(BOX.modal), at: [540, 1090], ease: ease.inOut },
      { t: 104, w: 1600, rot: [6, 4, -1], poi: [0.42, 0.5], at: [540, 1090] },
      { t: 136, w: 1900, rot: [5, -2, 0], poi: mid(BOX.item3), at: [560, 1090], ease: ease.inOut },
    ],
  });
  E.draw3d(ctx, {});
  embers(ctx, f + 300, { n: 8, seed: 12, alpha: 0.45, size: [12, 24], speed: 2.2, color: [120, 190, 255] });
  scrim(ctx, 160, 760, 0.8);
  caption(ctx, 'Instancje → Z innego launchera', SAFE.cx, 300, f, S.find + 2, { size: 40, out: FOUND - 2 });
  SL(ctx, 'Z INNEGO', SAFE.cx, 450, f, S.find + 6, { size: 130, maxWidth: 820, fill: WHITE, from: 2.8, lineWidth: 20, rot: -0.03, out: FOUND - 2 });
  SL(ctx, 'LAUNCHERA', SAFE.cx, 590, f, S.find + 10, { size: 130, maxWidth: 820, fill: ORANGE, from: 2.8, lineWidth: 20, rot: -0.03, out: FOUND - 2 });
  SL(ctx, 'SAM JE ZNAJDZIE', SAFE.cx, 470, f, FOUND, { size: 116, maxWidth: 800, fill: WHITE, from: 2.8, lineWidth: 18, rot: -0.03 });
  caption(ctx, 'CurseForge i Prism Launcher – z ich folderów', SAFE.cx, 610, f, FOUND + E8, { size: 36, fill: '#bfe6ff' });
  p.bloom = 0.3;
  p.sat = 1.08;
}

// ───────────────────────────── 2 · the pick and what comes along ─────────────────────────────
const CHIP_WORDS = ['MODY', 'KONFIGI MODÓW', 'ŚWIATY', 'PACZKI ZASOBÓW', 'SHADERY', 'USTAWIENIA GRY', 'LISTA SERWERÓW'];
async function shotPick(ctx, f, p) {
  const lf = f - S.pick;
  stage(ctx, f, { floorAlpha: 0, power: 0.8, warm: [540, 1300] });
  E.hideAll3d();
  const image = await take('import12', remap(f, PICK_MAP));
  const lit = CHIPS.map((c) => (f >= c ? 1 : 0));
  const pic = marked(image, (g) => {
    BOX.chips.forEach((b, i) => {
      if (f < CHIPS[i]) return;
      frameBox(g, b, 1, { pad: 7, width: 5, fill: 1 + 2 * hit(f, CHIPS[i], 6), alpha: 0.55 + 0.45 * hit(f, CHIPS[i], 10) });
    });
    if (f >= S.pick + 3 * BEAT + 10) frameBox(g, BOX.go, prog(f, S.pick + 3 * BEAT + 10, S.pick + 3 * BEAT + 24), { pad: 10 });
  });
  floatWin(win, pic, f, lf, {
    crop: UICROP,
    sweepAt: 40,
    cam: [
      { t: 0, w: 1900, rot: [5, -2, 0], poi: mid(BOX.item3on), at: [560, 1090] },
      { t: 12, w: 1950, rot: [6, 3, 0], poi: mid(BOX.item3on), at: [540, 1080], ease: ease.outExpo },
      { t: 17, w: 1700, rot: [8, 6, -1], poi: poi(1338, 1225), at: [530, 1250], ease: ease.inOut },
      { t: 100, w: 1780, rot: [6, -4, 0], poi: poi(1338, 1225), at: [530, 1250] },
      { t: 128, w: 2000, rot: [5, -8, 1], poi: poi(1700, 1420), at: [520, 1200], ease: ease.inOut },
      { t: 136, w: 2050, rot: [5, -8, 1], poi: mid(BOX.go), at: [540, 1150] },
    ],
  });
  E.draw3d(ctx, {});
  scrim(ctx, 160, 800, 0.82);
  SL(ctx, 'ZAZNACZ', SAFE.cx, 470, f, S.pick + 1, { size: 140, maxWidth: 820, fill: ORANGE, from: 2.8, lineWidth: 20, rot: -0.03, out: CHIPS[0] });
  if (f >= CHIPS[0]) {
    T(ctx, 'LAUNCHER SKOPIUJE:', SAFE.cx, 320, { size: 64, maxWidth: 820, fill: WHITE, lineWidth: 12, rot: -0.02, alpha: clamp((f - CHIPS[0] + 1) / 3) });
    let i = 0;
    while (i < 6 && f >= CHIPS[i + 1]) i++;
    SL(ctx, CHIP_WORDS[i], SAFE.cx, 470, f, CHIPS[i], { size: 112, maxWidth: 800, fill: i % 2 ? BLUE : ORANGE, from: 1.9, frames: 5, lineWidth: 17, rot: -0.03 });
    // the ticked list grows under the word
    ctx.save();
    ctx.font = HEAD(800, 30);
    let x = 160;
    let y = 572;
    for (let k = 0; k <= i; k++) {
      const w = ctx.measureText(CHIP_WORDS[k]).width + 70;
      if (x + w > 940) {
        x = 160;
        y += 52;
      }
      const a = clamp((f - CHIPS[k] + 1) / 3);
      ctx.globalAlpha = a;
      E.roundRect(ctx, x, y - 21, w - 14, 42, 21);
      ctx.fillStyle = 'rgba(20,60,120,.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,200,255,.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#7fe3a0';
      ctx.fillText('✓', x + 14, y + 11);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(CHIP_WORDS[k], x + 46, y + 11);
      x += w;
    }
    ctx.restore();
  }
  p.bloom = 0.3;
  p.sat = 1.08;
}

// ───────────────────────────── 3 · the copy in the background ─────────────────────────────
async function shotCopy(ctx, f, p) {
  const lf = f - S.copy;
  stage(ctx, f, { floorAlpha: 0, power: 0.8, warm: [540, 1200] });
  E.hideAll3d();
  const tf = remap(f, COPY_MAP);
  const image = await take('import12', tf);
  const pic = f >= S.copy + 14 ? marked(image, (g) => frameBox(g, BOX.newcard, prog(f, S.copy + 16, S.copy + 30), { color: '90,170,255', pad: 12, alpha: 0.9 })) : image;
  floatWin(win, pic, f, lf, {
    crop: UICROP,
    sweepAt: 60,
    cam: [
      { t: 0, w: 2050, rot: [5, -8, 1], poi: mid(BOX.go), at: [540, 1100] },
      { t: 6, w: 2000, rot: [5, -6, 1], poi: mid(BOX.go), at: [540, 1100] },
      { t: 16, w: 3500, rot: [7, 9, -1], poi: mid(BOX.newcard), at: [560, 1010], ease: ease.inOut },
      { t: 100, w: 3700, rot: [5, -4, 0], poi: mid(BOX.newcard), at: [540, 1010] },
      { t: 136, w: 3600, rot: [5, -6, 0], poi: mid(BOX.newcard), at: [540, 1010] },
    ],
  });
  // the launcher's own note (the toast of the same take) as a second small window
  if (f >= TOAST_IN) {
    const e = ease.outBack(prog(f, TOAST_IN, TOAST_IN + 12), 1.6);
    const b = BOX.toast;
    floatWin(win2, image, f, f - TOAST_IN, { crop: [b[0] - 10, b[1] - 10, b[2] + 20, b[3] + 20], sweepAt: 4, glowAlpha: 0.5, alpha: clamp((f - TOAST_IN) / 4), cam: [{ t: 0, w: 860 * e, rot: [8, -10, 2], poi: [0.5, 0.5], at: [500, 1330] }, { t: 80, w: 860, rot: [6, -4, 1], poi: [0.5, 0.5], at: [500, 1320] }] });
  }
  E.draw3d(ctx, {});
  scrim(ctx, 160, 700, 0.8);
  SL(ctx, 'IMPORTUJ', SAFE.cx, 460, f, S.copy + 1, { size: 150, maxWidth: 820, fill: ORANGE, from: 2.8, lineWidth: 22, rot: -0.03, out: COPY_TXT });
  SL(ctx, 'KOPIUJE W TLE', SAFE.cx, 380, f, COPY_TXT, { size: 112, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 17, rot: -0.03 });
  caption(ctx, 'ta sama wersja gry, loader i mody', SAFE.cx, 485, f, COPY_TXT + E8, { size: 36, fill: '#bfe6ff', out: DONE });
  okPill(ctx, 'GOTOWE', SAFE.cx, 490, f, DONE, { size: 52 });
  p.bloom = 0.3;
  p.sat = 1.08;
}

// ───────────────────────────── 4 · the original stays untouched ─────────────────────────────
const ORIG_FLOOR = 330;
async function shotOrig(ctx, f, p) {
  const lf = f - S.orig;
  stage(ctx, f, { floor: ORIG_FLOOR, power: 0.9, warm: [800, 1150], cool: [300, 1000], scroll: 0.3 });
  const oz = -120;
  const [ox, oy] = [300, 1130];
  const [cx, cy] = [785, 1130];
  // the scan beam over the original (the launcher only reads it)
  const scan = prog(f, S.orig + 4, SPLIT);
  glowAt(ctx, ox, oy, 330, '60,150,255', 0.5);
  glowAt(ctx, cx, oy - 140, 420, '255,140,50', 0.5 * prog(f, SPLIT, LAND));
  E.hideAll3d();
  E.draw3d(ctx, {
    samples: f >= SPLIT && f < LAND + 6 ? 3 : 1,
    shutter: 0.8,
    setup: (dt) => {
      const g = f + dt;
      const bob = Math.sin(g * 0.06) * 6;
      original.set({ at: [ox, oy + bob], z: oz, voxel: 37, rot: [-12, 28 + Math.sin(g * 0.02) * 6, 0], heat: 0.35 * hit(f, STAMP, 6), time: g / 60 });
      if (g >= SPLIT - 4) {
        const u = ease.inOut(clamp((g - SPLIT) / (LAND - SPLIT)));
        const arc = Math.sin(Math.PI * u) * 170;
        const solid = clamp((g - LAND) / 6);
        copyCrate.set({ at: [lerp(ox, cx, u), lerp(oy, cy, u) - arc + bob * (1 - u)], z: lerp(oz, oz + 40, u), voxel: 37 * lerp(1, 1.04, u), rot: [-12 + 8 * Math.sin(Math.PI * u), lerp(28, -24, u) + 360 * u, 0], holo: 1 - solid, alpha: clamp((g - SPLIT + 4) / 5), heat: 0.7 * hit(g, LAND, 5), squash: 0.6 * hit(g, LAND, 4) * (g >= LAND ? 1 : 0), time: g / 60 });
      } else copyCrate.hide();
    },
  });
  if (scan > 0 && scan < 1) {
    const y = lerp(oy - 220, oy + 190, scan);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, y - 40, 0, y + 40);
    g.addColorStop(0, 'rgba(80,170,255,0)');
    g.addColorStop(0.5, 'rgba(120,200,255,.75)');
    g.addColorStop(1, 'rgba(80,170,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(ox - 230, y - 40, 460, 80);
    ctx.fillStyle = 'rgba(200,235,255,.9)';
    ctx.fillRect(ox - 230, y - 1, 460, 3);
    ctx.restore();
  }
  sparks(ctx, f, LAND, cx, cy + 130, { n: 70, power: 1, life: 26, seed: 5, color: '255,180,90' });
  ring(ctx, cx, cy + 150, f, LAND, { r0: 60, r1: 300, color: '255,170,80', frames: 18 });
  // the Hammer Launcher mark above the copy's place
  if (f >= SPLIT) {
    const e = ease.outBack(prog(f, SPLIT, SPLIT + 12), 1.8);
    ctx.save();
    ctx.globalAlpha = clamp((f - SPLIT) / 4);
    ctx.translate(cx, 815);
    ctx.scale(e, e);
    glowAt(ctx, 0, 0, 150, '255,150,60', 0.6);
    ctx.drawImage(await logo(), -70, -70, 140, 140);
    ctx.restore();
  }
  scrim(ctx, 160, 640, 0.6);
  SL(ctx, 'LAUNCHER ROBI KOPIĘ', SAFE.cx, 400, f, S.orig + 1, { size: 96, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 15, rot: -0.03 });
  SL(ctx, 'ORYGINAŁ ZOSTAJE', SAFE.cx, 540, f, LAND, { size: 92, maxWidth: 800, fill: BLUE, from: 2.6, lineWidth: 15, rot: -0.03 });
  stampMark(ctx, 'NIETKNIĘTY', 335, 850, f, STAMP, { size: 52, rot: -0.1 });
  p.bloom = 0.36;
  p.sat = 1.1;
}

// ───────────────────────────── 5 · MultiMC: pick its folder ─────────────────────────────
async function shotMmc(ctx, f, p) {
  const lf = f - S.mmc;
  stage(ctx, f, { floorAlpha: 0, power: 0.8, warm: [540, 1300] });
  E.hideAll3d();
  const image = await take('folder12', remap(f, MMC_MAP));
  const pic = marked(image, (g) => {
    if (f < CLICK_FOLDER + 2) frameBox(g, BOX.pickBtn, prog(f, S.mmc + 8, S.mmc + 22), { pad: 12 });
    if (f >= MMC_RING) frameBox(g, BOX.itemMmc, prog(f, MMC_RING, MMC_RING + 14), { color: '90,170,255', pad: 10 });
  });
  floatWin(win, pic, f, lf, {
    crop: UICROP,
    sweepAt: 4,
    cam: [
      { t: 0, w: 2400, rot: [9, 10, -1], poi: mid(BOX.pickBtn), at: [560, 1000] },
      { t: 34, w: 2600, rot: [6, 4, 0], poi: mid(BOX.pickBtn), at: [560, 1000] },
      { t: 52, w: 1560, rot: [6, -6, 0], poi: mid(BOX.itemMmc), at: [540, 1010], ease: ease.inOut },
      { t: 136, w: 1640, rot: [5, -2, 0], poi: mid(BOX.itemMmc), at: [540, 1010] },
    ],
  });
  E.draw3d(ctx, {});
  scrim(ctx, 160, 720, 0.8);
  SL(ctx, 'MULTIMC?', SAFE.cx, 440, f, S.mmc + 1, { size: 150, maxWidth: 820, fill: BLUE, from: 2.8, lineWidth: 22, rot: -0.03 });
  SL(ctx, 'WSKAŻ FOLDER', SAFE.cx, 590, f, CLICK_FOLDER, { size: 112, maxWidth: 820, fill: WHITE, from: 2.6, lineWidth: 17, rot: -0.03 });
  labelIn(ctx, 'ZNALAZŁ!', 620, 900, f, MMC_RING + 4, { size: 54, rot: 0.06 });
  p.bloom = 0.3;
  p.sat = 1.08;
}

// ───────────────────────────── 6 · the desktop shortcut ─────────────────────────────
async function shotSkrot(ctx, f, p) {
  const lf = f - S.skrot;
  stage(ctx, f, { floorAlpha: 0, power: 0.8, warm: [700, 1200] });
  E.hideAll3d();
  const image = await take('skrot12', remap(f, SKROT_MAP));
  const pic = f >= CLICK_MORE + 10 && f < CLICK_SKROT + 2 ? marked(image, (g) => frameBox(g, BOX.menuItem, prog(f, CLICK_MORE + 12, CLICK_MORE + 26), { pad: 4 })) : image;
  floatWin(win, pic, f, lf, {
    crop: UICROP,
    sweepAt: 4,
    cam: [
      { t: 0, w: 3200, rot: [8, -10, 1], poi: poi(1880, 570), at: [560, 1000] },
      { t: 17, w: 3300, rot: [6, -6, 0], poi: poi(1880, 580), at: [560, 990] },
      { t: 30, w: 2900, rot: [6, 6, 0], poi: poi(2200, 1250), at: [540, 1010], ease: ease.inOut },
      { t: 68, w: 3100, rot: [5, 8, -1], poi: mid(BOX.menuItem), at: [520, 1020] },
      { t: 80, w: 2500, rot: [5, -4, 0], poi: poi(2400, 1560), at: [480, 1020], ease: ease.inOut },
      { t: 92, w: 2900, rot: [6, -8, 1], poi: mid(BOX.skrotToast), at: [470, 900], ease: ease.inOut },
      { t: 102, w: 3000, rot: [5, -6, 0], poi: mid(BOX.skrotToast), at: [470, 890] },
    ],
  });
  E.draw3d(ctx, {});
  scrim(ctx, 160, 700, 0.8);
  SL(ctx, 'SKRÓT', SAFE.cx, 420, f, S.skrot + 1, { size: 150, maxWidth: 820, fill: ORANGE, from: 2.8, lineWidth: 22, rot: -0.03 });
  SL(ctx, 'NA PULPICIE', SAFE.cx, 570, f, S.skrot + 6, { size: 120, maxWidth: 820, fill: WHITE, from: 2.6, lineWidth: 18, rot: -0.03 });
  p.bloom = 0.3;
  p.sat = 1.08;
}

/** The desktop, drawn in the film's own style (not a copy of any system): a screen, a few plain icons, ours lands. */
async function shotDesk(ctx, f, p) {
  const lf = f - S.desk;
  stage(ctx, f, { floor: 380, power: 0.9, warm: [540, 1000], floorAlpha: 0.7, scroll: 0.4 });
  // the screen
  const sx = 110;
  const sy = 690;
  const sw = 860;
  const sh = 560;
  ctx.save();
  E.roundRect(ctx, sx - 18, sy - 18, sw + 36, sh + 36, 34);
  ctx.fillStyle = '#20252e';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(120,190,255,.5)';
  ctx.stroke();
  E.roundRect(ctx, sx, sy, sw, sh, 18);
  ctx.save();
  ctx.clip();
  const wg = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  wg.addColorStop(0, '#16345e');
  wg.addColorStop(0.55, '#1d2b4a');
  wg.addColorStop(1, '#5a2c12');
  ctx.fillStyle = wg;
  ctx.fillRect(sx, sy, sw, sh);
  glowAt(ctx, sx + sw * 0.75, sy + sh * 0.8, 520, '255,130,40', 0.45);
  glowAt(ctx, sx + sw * 0.2, sy + sh * 0.2, 500, '60,150,255', 0.35);
  ctx.globalAlpha = 0.18;
  ctx.drawImage(blueprintSheet(), sx, sy, sw * 1.6, sh * 1.6 * (H / W) * 0.6);
  ctx.globalAlpha = 1;
  // plain icons with blank name bars (abstract, nobody's files)
  for (let i = 0; i < 3; i++) {
    const ix = sx + 44;
    const iy = sy + 40 + i * 168;
    E.roundRect(ctx, ix, iy, 92, 92, 18);
    ctx.fillStyle = ['rgba(255,200,90,.85)', 'rgba(140,200,255,.8)', 'rgba(200,210,225,.75)'][i];
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    E.roundRect(ctx, ix + 6, iy + 106, 80, 12, 6);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
  // our shortcut lands in the middle of the screen
  const ix = 470;
  const iy = 900;
  const drop = ease.inCubic(prog(f, S.desk, ICON_LAND));
  const yy = lerp(iy - 420, iy, drop);
  const sq = f >= ICON_LAND ? hit(f, ICON_LAND, 5) : 0;
  const pulse = f >= DBL[0] ? 1 + 0.12 * hit(f, DBL[0], 5) + 0.12 * hit(f, DBL[1], 5) : 1;
  if (f >= ICON_LAND) {
    sparks(ctx, f, ICON_LAND, ix, iy + 70, { n: 40, power: 0.7, life: 22, seed: 8, color: '255,180,90' });
    ring(ctx, ix, iy + 10, f, ICON_LAND, { r0: 40, r1: 200, color: '255,170,80', frames: 16 });
  }
  ctx.save();
  ctx.translate(ix, yy);
  ctx.scale((1 + 0.22 * sq) * pulse, (1 - 0.2 * sq) * pulse);
  ctx.rotate(-0.25 * (1 - drop));
  glowAt(ctx, 0, 0, 170, '255,150,60', 0.55);
  E.roundRect(ctx, -78, -78, 156, 156, 34);
  const tg = ctx.createLinearGradient(0, -78, 0, 78);
  tg.addColorStop(0, '#3a2a1a');
  tg.addColorStop(1, '#1a120b');
  ctx.fillStyle = tg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,170,80,.8)';
  ctx.stroke();
  ctx.drawImage(await logo(), -70, -70, 140, 140);
  ctx.restore();
  if (f >= ICON_LAND) {
    ctx.save();
    ctx.globalAlpha = clamp((f - ICON_LAND) / 4);
    ctx.font = HEAD(800, 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    for (const [str, y] of [['Survival z ekipą –', iy + 128], ['Hammer Launcher', iy + 162]]) {
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(8,10,14,.9)';
      ctx.strokeText(str, ix, y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(str, ix, y);
    }
    ctx.restore();
  }
  // the double click: a drawn pointer and two rings
  if (f >= S.dbl - 14) {
    const u = ease.inOut(prog(f, S.dbl - 14, S.dbl - 1));
    const mx = lerp(760, ix + 22, u);
    const my = lerp(1180, iy + 30, u);
    for (const d of DBL) ring(ctx, ix + 18, iy + 26, f, d, { r0: 20, r1: 120, color: '255,200,110', frames: 14, width: 8 });
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(2.2, 2.2);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#14100c';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 3;
    const pth = new Path2D('M3 2.5v17.2l4.3-4 2.9 6.6 3-1.3-2.9-6.5h6z');
    ctx.translate(-4, -3);
    ctx.fill(pth);
    ctx.shadowColor = 'transparent';
    ctx.stroke(pth);
    ctx.restore();
  }
  if (f >= DBL[1]) {
    speedLines(ctx, f, { cx: ix, cy: iy, alpha: 0.35 * hit(f, DBL[1], 18), n: 30, inner: 160, color: '255,200,120' });
  }
  scrim(ctx, 160, 640, 0.55);
  // words: the launcher's own note says „Dwuklik uruchomi launcher i od razu tę grę.”
  if (f < S.dbl) {
    SL(ctx, 'SKRÓT', SAFE.cx, 420, f, S.skrot + 1, { size: 150, maxWidth: 820, fill: ORANGE, from: 1, lineWidth: 22, rot: -0.03 });
    SL(ctx, 'NA PULPICIE', SAFE.cx, 570, f, S.skrot + 6, { size: 120, maxWidth: 820, fill: WHITE, from: 1, lineWidth: 18, rot: -0.03 });
  } else {
    SL(ctx, 'DWUKLIK', SAFE.cx, 420, f, DBL[0], { size: 150, maxWidth: 820, fill: ORANGE, from: 2.8, lineWidth: 22, rot: -0.03 });
    SL(ctx, 'I GRA STARTUJE', SAFE.cx, 570, f, S.dbl + E8, { size: 104, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 16, rot: -0.03 });
  }
  p.bloom = 0.34;
  p.sat = 1.1;
}

// ───────────────────────────── 7 · .mrpack ─────────────────────────────
async function shotMrpack(ctx, f, p) {
  const lf = f - S.mrpack;
  stage(ctx, f, { floorAlpha: 0, power: 0.85, warm: [540, 1150] });
  E.hideAll3d();
  const image = await take('import12', 6);
  const pic = marked(image, (g) => frameBox(g, BOX.btnMrpack, prog(f, S.mrpack + 6, S.mrpack + 22), { pad: 10, width: 6 }));
  floatWin(win, pic, f, lf, {
    crop: UICROP,
    sweepAt: 6,
    cam: [
      { t: 0, w: 4200, rot: [9, -14, 2], poi: mid(BOX.btnMrpack), at: [560, 1000] },
      { t: 14, w: 4700, rot: [6, -6, 1], poi: mid(BOX.btnMrpack), at: [540, 990], ease: ease.outExpo },
      { t: 68, w: 5000, rot: [5, 6, -1], poi: mid(BOX.btnMrpack), at: [530, 990] },
    ],
  });
  E.draw3d(ctx, {});
  scrim(ctx, 160, 700, 0.8);
  SL(ctx, 'MASZ .MRPACK?', SAFE.cx, 440, f, S.mrpack + 1, { size: 124, maxWidth: 800, fill: BLUE, from: 2.8, lineWidth: 19, rot: -0.03 });
  SL(ctx, 'TEŻ ZAIMPORTUJESZ', SAFE.cx, 580, f, S.mrpack + BEAT, { size: 96, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 15, rot: -0.03 });
  caption(ctx, 'Instancje → Importuj .mrpack', SAFE.low, 1210, f, S.mrpack + BEAT + E8, { size: 34, fill: '#bfe6ff', maxWidth: 680 });
  p.bloom = 0.3;
  p.sat = 1.08;
}

// ───────────────────────────── 8 · recap and the build ─────────────────────────────
async function shotRecap(ctx, f, p) {
  const b = prog(f, S.build, S.end);
  const fl = [0, 1, 2].map((i) => 1 + 1.6 * hit(f, S.recap + i * E8, 10) + 1.5 * b);
  const push = (g) => 260 - 60 * ease.outCubic(prog(g, S.recap, S.build)) + 260 * ease.inCubic(prog(g, S.build, S.end));
  stage(ctx, f, { floor: HUB_FLOOR, power: 1 + 0.6 * b, scroll: 1 + 2 * b });
  hubGlow(ctx, f, { power: fl, push: push(f) });
  embers(ctx, f, { n: 30, seed: 6, alpha: 0.6, color: [120, 190, 255], speed: 1 + 2 * b });
  E.hideAll3d();
  E.draw3d(ctx, { samples: b > 0 ? 3 : 1, shutter: 0.8, setup: (dt) => hub3d(f + dt, { power: fl, speed: 1 + 1.2 * b, heat: [0, 1, 2].map((i) => 0.3 * b + 0.4 * hit(f, S.recap + i * E8, 6)), push: push(f + dt) }) });
  if (b > 0) speedLines(ctx, f, { cx: 540, cy: 960, alpha: 0.5 * b, n: 46, inner: 360, color: '160,210,255' });
  scrim(ctx, 180, 900, 0.55);
  const grow = 1 + 0.05 * ease.inCubic(prog(f, S.build, S.end));
  SL(ctx, 'W KILKA', SAFE.cx, 420, f, RECAP_TXT[0], { size: 150, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 22, rot: -0.03, out: RECAP_TXT[1] });
  SL(ctx, 'KLIKNIĘĆ', SAFE.cx, 580, f, RECAP_TXT[0] + 5, { size: 150, maxWidth: 800, fill: ORANGE, from: 2.6, lineWidth: 22, rot: -0.03, out: RECAP_TXT[1] });
  SL(ctx, 'BEZ PRZEPISYWANIA', SAFE.cx, 430, f, RECAP_TXT[1], { size: 96, maxWidth: 800, fill: WHITE, from: 2.6, lineWidth: 15, rot: -0.03, out: S.end - 1, outFrames: 6, scale: grow });
  SL(ctx, 'MODÓW', SAFE.cx, 600, f, RECAP_TXT[1] + 5, { size: 170, maxWidth: 760, fill: ORANGE, from: 2.6, lineWidth: 24, rot: -0.03, out: S.end - 1, outFrames: 6, scale: grow });
  p.bloom = 0.34 + 0.25 * b;
  p.sat = 1.12;
}

// ───────────────────────────── the end card (and the way back to frame 0) ─────────────────────────────
async function shotEnd(ctx, f, p) {
  const t = f - S.end;
  const loopU = prog(f, S.loop, TOTAL); // the last half second: the information goes, the cover comes back
  const big = hit(f, S.end, 14);
  const fl = [0, 1, 2].map(() => 1 + 2.4 * big);
  // the hub runs on the clock of frame 0 (f - TOTAL), so the last frame flows into the first
  stage(ctx, f, { floor: HUB_FLOOR, power: 1 + 0.9 * big });
  hubGlow(ctx, f, { power: fl });
  embers(ctx, f - TOTAL + 5000, { n: 26, seed: 4, alpha: 0.55, color: [120, 190, 255] });
  E.hideAll3d();
  E.draw3d(ctx, {
    samples: t < 10 || f >= S.loop ? 3 : 1,
    shutter: 0.8,
    setup: (dt) => {
      const g = f + dt - TOTAL;
      hub3d(g, { power: fl, heat: [0, 0, 0].map(() => 0.5 * hit(f, S.end, 5)) });
      if (f >= S.loop) hero.set({ ...heroPose(g), time: g / 60 });
      else hero.hide();
    },
  });
  sparks(ctx, f, S.end, 540, 700, { n: 140, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.4, color: '255,190,110' });
  sparks(ctx, f, S.end, 540, 700, { n: 70, power: 1.2, life: 46, seed: 37, color: '140,200,255', spread: Math.PI * 1.7 });
  labelIn(ctx, COVER_LABEL[0], COVER_LABEL[1], COVER_LABEL[2], f, END_LINES[0], COVER_LABEL[3]);
  // the headline sits exactly where the cover has it
  if (t >= 0) {
    const e = ease.outExpo(prog(f, S.end, S.end + 7));
    const pulse = 1 + 0.02 * hit(f, S.end + BAR, 7);
    coverHeadline(ctx, { scale: lerp(2.2, 1, e) * pulse * (1 - 0.0 * loopU), alpha: clamp((t + 1) / 2) });
  }
  // a light sweep over the headline now and then
  const sw = ((t - 50) % 160) / 46;
  if (t > 50 && sw > 0 && sw < 1 && loopU === 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const x = lerp(-100, W + 500, sw);
    const g = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
    g.addColorStop(0, 'rgba(200,230,255,0)');
    g.addColorStop(0.5, 'rgba(200,230,255,0.16)');
    g.addColorStop(1, 'rgba(200,230,255,0)');
    ctx.fillStyle = g;
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 480, W * 1.8, 320);
    ctx.restore();
  }
  const info = 1 - ease.inCubic(clamp(loopU * 1.6));
  if (info > 0) {
    ctx.save();
    ctx.globalAlpha = info;
    // the dark plate behind the lines
    if (f >= END_LINES[1]) {
      const a = clamp((f - END_LINES[1]) / 8);
      const g = ctx.createLinearGradient(0, 930, 0, 1230);
      g.addColorStop(0, 'rgba(10,12,16,0)');
      g.addColorStop(0.25, `rgba(10,12,16,${0.7 * a})`);
      g.addColorStop(0.8, `rgba(10,12,16,${0.7 * a})`);
      g.addColorStop(1, 'rgba(10,12,16,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 930, W, 300);
    }
    caption(ctx, 'Instancje → Z innego launchera', SAFE.low, 1000, f, END_LINES[1], { size: 38, maxWidth: 680 });
    if (f >= END_LINES[2]) {
      const e = ease.outBack(prog(f, END_LINES[2], END_LINES[2] + 10), 1.8);
      ctx.save();
      ctx.translate(SAFE.low, 1118);
      ctx.scale(e, e);
      ctx.font = HEAD(900, 60);
      const w1 = ctx.measureText('hammerclient').width;
      const w2 = ctx.measureText('.com').width;
      const w = w1 + w2 + 80;
      E.roundRect(ctx, -w / 2 + 6, -48, w, 104, 52);
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fill();
      E.roundRect(ctx, -w / 2, -54, w, 104, 52);
      const pg = ctx.createLinearGradient(0, -54, 0, 50);
      pg.addColorStop(0, '#2a86ff');
      pg.addColorStop(1, '#1c5fd0');
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#0a1a33';
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('hammerclient', -w / 2 + 40, 0);
      ctx.fillStyle = '#ffd08a';
      ctx.fillText('.com', -w / 2 + 40 + w1, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  await brandLine(ctx, 540, BRAND_Y, { size: 54, alpha: f >= S.end + 6 ? clamp((f - S.end - 6) / 6) : 0 });
  if (f >= S.end) ring(ctx, 540, 700, f, S.end, { r0: 60, r1: 700, color: '140,200,255', frames: 22, width: 16 });
  p.sat = 1.12;
  p.contrast = 1.06;
  p.bloom = 0.34;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT1, k: 1 }, { f: LAND, k: 0.5 }, { f: ICON_LAND, k: 0.4 }, { f: S.end, k: 1.25 }];
const CUTS = [
  ...NAMES.map((f) => ({ f, kind: 'tick' })), { f: HOOK_LINE, kind: 'zoom', k: 0.6 },
  { f: S.find, kind: 'scratch' }, { f: CLICK_OPEN, kind: 'zoom', k: 0.5 }, { f: FOUND, kind: 'zoom', k: 0.5 },
  { f: S.pick, kind: 'whip', dir: -1 }, ...CHIPS.map((f) => ({ f, kind: 'tick' })), 
  { f: S.copy, kind: 'zoom', k: 0.6 }, { f: COPY_TXT, kind: 'zoom', k: 0.4 }, { f: TOAST_IN, kind: 'tick' }, { f: DONE, kind: 'zoom', k: 0.5 },
  { f: S.orig, kind: 'scratch' }, { f: SPLIT, kind: 'tick' }, { f: STAMP, kind: 'zoom', k: 0.6 },
  { f: S.mmc, kind: 'whipv', dir: 1 }, { f: CLICK_FOLDER, kind: 'zoom', k: 0.5 }, { f: MMC_RING, kind: 'tick' },
  { f: S.skrot, kind: 'whip', dir: 1 }, { f: CLICK_MORE, kind: 'tick' }, { f: CLICK_SKROT, kind: 'zoom', k: 0.5 },
  { f: S.desk, kind: 'whipv', dir: 1 }, { f: DBL[0], kind: 'zoom', k: 0.6 }, { f: DBL[1], kind: 'zoom', k: 0.4 },
  { f: S.mrpack, kind: 'scratch' }, { f: S.mrpack + BEAT, kind: 'zoom', k: 0.5 },
  { f: S.recap, kind: 'whipv', dir: -1 }, { f: RECAP_TXT[0], kind: 'zoom', k: 0.45 }, { f: RECAP_TXT[1], kind: 'zoom', k: 0.55 },
  ...END_LINES.map((f, i) => ({ f, kind: i ? 'zoom' : 'tick', k: 0.35 })),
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
    if (h.k >= 1) {
      // the two big hits flash a cool blue-white, never a pure white frame
      if (d >= 0 && d <= 2) p.flashColor = '#cfe6ff';
      p.flash += d === 0 ? 0.34 : d === 1 ? 0.18 : d === 2 ? 0.07 : 0;
    } else {
      p.flash += (d === 0 ? 0.3 : d === 1 ? 0.12 : 0) * h.k;
      if (d >= 0 && d <= 1) p.flashColor = '#ffd9b0';
    }
  }
  if (f >= S.build && f < S.end) {
    const r = prog(f, S.build, S.end) ** 2;
    p.shift[0] += noise(f * 2.7, 77) * 16 * r;
    p.shift[1] += noise(f * 3.1, 78) * 16 * r;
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
      p.split += 5 * hit(f, c.f, 2.5) * c.k;
      p.shift[0] += noise(f * 2.2, c.f) * 18 * hit(f, c.f, 5) * c.k;
      p.shift[1] += noise(f * 2.6, c.f + 2) * 22 * hit(f, c.f, 5) * c.k;
    } else if (c.kind === 'scratch') {
      // the vinyl scratch: the picture is pulled back and forth a few times, with colour split and a stutter
      const d = f - c.f;
      if (d >= -6 && d < 10) {
        const u = (d + 6) / 16;
        p.shift[0] += Math.sin(u * Math.PI * 5) * 120 * (1 - u);
        p.blur[0] += Math.abs(Math.cos(u * Math.PI * 5)) * 220 * (1 - u);
        p.split += 14 * (1 - u);
        p.glitch += 0.5 * (1 - u);
      }
    } else {
      const axis = c.kind === 'whip' ? 0 : 1;
      const size = axis === 0 ? W : H * 0.7;
      const before = c.f - f;
      const k = c.soft ? 0.5 : 1;
      if (before > 0 && before <= 3) {
        const u = 1 - (before - 1) / 3;
        p.shift[axis] += -c.dir * size * 0.5 * u ** 2.2 * k;
        p.blur[axis] += size * 1.15 * u ** 1.3 * k;
      } else if (before <= 0 && before > -5) {
        const u = 1 + before / 5;
        p.shift[axis] += c.dir * size * 0.5 * u ** 2.6 * k;
        p.blur[axis] += size * 1.15 * u ** 1.6 * k;
      }
      p.split += 4 * hit(f, c.f, 2.5);
    }
  }
}

/** The big hits' light: a burst from the point of impact, pale blue in the middle (no white frame). */
function hitGlow(ctx, f) {
  for (const [f0, at] of [[HIT1, [540, 900]], [S.end, [540, 700]]]) {
    const d = f - f0;
    if (d < 0 || d > 2) continue;
    const a = [0.8, 0.45, 0.18][d];
    const g = ctx.createRadialGradient(at[0], at[1], 0, at[0], at[1], 1500);
    g.addColorStop(0, `rgba(225,242,255,${a})`);
    g.addColorStop(0.18, `rgba(120,190,255,${0.8 * a})`);
    g.addColorStop(0.5, `rgba(40,110,240,${0.5 * a})`);
    g.addColorStop(1, `rgba(20,40,110,${0.35 * a})`);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

const ORDER = [
  [S.hook, shotHook], [S.find, shotFind], [S.pick, shotPick], [S.copy, shotCopy], [S.orig, shotOrig], [S.mmc, shotMmc],
  [S.skrot, shotSkrot], [S.desk, shotDesk], [S.mrpack, shotMrpack], [S.recap, shotRecap], [S.end, shotEnd],
];
const ctx = E.comp.getContext('2d');

function reset() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#0d0f12';
  ctx.fillRect(0, 0, W, H);
}

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5] };
  reset();
  await shot(ctx, f, p);
  hitGlow(ctx, f);
  if (f > 0) finishing(f, p);
  E.finish(f, p);
  return true;
};

/** The cover is frame 0 itself (TikTok takes the cover from the video): exactly the same picture, as a PNG. */
window.renderCover = async () => {
  await window.renderFrame(0);
  return document.getElementById('out').toDataURL('image/png');
};
window.grab = (quality = 0.96) => document.getElementById('out').toDataURL('image/jpeg', quality);
window.ready = E.fonts().then(() => {
  for (const relabel of allCrates) relabel();
  return true;
});
