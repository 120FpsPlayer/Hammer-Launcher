// „ZMIEŃ NIEBO” – the timeline of TikTok #14 (the module „Niebo” of Hammer Client: 24 own skies, and „Efekty na
// niebie”). 1080×1920, 60 fps, 12 bars of 116 frames (124.14 BPM, melodic techno – audio14.py has the same grid) =
// 1392 frames = 23.2 s. Bar 0: the cover (frame 0: the black hole over the stone peak, ZMIEŃ NIEBO), the game's own
// sky („ZWYKŁE NIEBO?”), the hit on beat 3: the black hole – the same camera move, recorded once per sky; bar 1: the
// sky switches on every beat, still the same move; bars 2–3: the six free skies; bars 4–5: eight Hammer+ skies, one
// per beat; bar 6: the black hole from behind the player (the slow bar); bar 7: „Efekty na niebie” over the game's
// own sky; bar 8: the real panel in the game (its real clicks on the beats); bar 9: eight more skies on the 8ths
// („WIDZISZ JE TYLKO TY” – the module's own words); bars 10–11: the end card; the last half second winds back into
// frame 0. Every game picture is a real recording of Minecraft + Hammer Client on a slowed clock (takes14.py,
// mc-convert14.sh). Drawn here: type, tags, orbit lines, star glints, dust, the voxel hammer of the end card.
import * as E from '/render/engine.js';

const { W, H, clamp, lerp, prog, ease, hash, noise, hit, type, embers, sparks, px } = E;

const BEAT = 29;
const BAR = 4 * BEAT;
export const TOTAL = 12 * BAR; // 1392
const COVER_OUT = 12; // the headline whips away: the game's own sky
const HIT = 58; // the black hole (beat 3 of bar 0)
const RUN = [116, 145, 174, 203];
const FREE = [232, 290, 319, 348, 406, 435];
const PLUS = [464, 493, 522, 551, 580, 609, 638, 667];
const HERO = 696;
const FX = [812, 870, 899];
const PANEL = 928;
const CLICKS = [957, 986, 1015];
const ONLY = Array.from({ length: 8 }, (_, k) => 1044 + Math.round(k * 14.5));
const END = 1160;
const END_LINES = [1189, 1218, 1247];
const LOOP = TOTAL - 30; // 1362
const SAFE = { x0: 130, x1: 950, y0: 230, y1: 1230, cx: 540, low: 470 }; // below y 780 text stays inside x 130–810

// ───────────────────────────── colours ─────────────────────────────
const INK = '#07061a';
const WHITE = ['#ffffff', '#ffffff', '#dfe6ff'];
const GOLD = ['#fff6d8', '#ffc65a', '#ff8a1c'];
const GOLD_RGB = '255,180,80';
const STAR_RGB = '220,230,255';
const RAINBOW = ['#ff4d6d', '#ff9f3c', '#ffe14d', '#5dff8a', '#4dc8ff', '#9b6bff', '#ff5fd2'];

// the 24 skies in the order of the panel (Skies.IDS); the first six are free, the rest come with Hammer+
const SKIES = [
  ['sky_blue', 'BŁĘKIT', ['#f2faff', '#9fd6ff', '#4aa3ff'], '110,180,255'],
  ['sky_sunset', 'ZACHÓD SŁOŃCA', ['#fff0c8', '#ffa65a', '#ff5a3c'], '255,140,80'],
  ['sky_starry', 'GWIAŹDZISTA NOC', ['#ffffff', '#d6e2ff', '#9db4ff'], '170,190,255'],
  ['sky_galaxy', 'GALAKTYKA', ['#ffe9ff', '#ea93ff', '#a25cff'], '220,130,255'],
  ['sky_aurora', 'ZORZA POLARNA', ['#eafff4', '#6dffc0', '#22c98a'], '90,255,190'],
  ['sky_hellfire', 'PIEKIELNY OGIEŃ', ['#ffe9b0', '#ff8a2a', '#e8361c'], '255,110,40'],
  ['sky_space', 'KOSMOS', ['#fff4dc', '#ffd08a', '#d9903a'], '255,200,130'],
  ['sky_blackhole', 'CZARNA DZIURA', GOLD, GOLD_RGB],
  ['sky_eclipse', 'ZAĆMIENIE', ['#ffffff', '#dfe9ff', '#9fb6e8'], '200,215,255'],
  ['sky_retro', 'RETRO', ['#fff0b0', '#ff7ad8', '#c04dff'], '255,110,210'],
  ['sky_nebula', 'MGŁAWICA', ['#e6fffb', '#5fe0d0', '#e94ba5'], '95,224,208'],
  ['sky_bloodmoon', 'KRWAWY KSIĘŻYC', ['#ffd9d2', '#ff5a4a', '#c21a22'], '255,80,70'],
  ['sky_golden', 'ZŁOTA GODZINA', ['#fff6d6', '#ffd05a', '#ff9f1c'], '255,200,90'],
  ['sky_dawn', 'ŚWIT', ['#fff2e4', '#ffc48a', '#ff8f6a'], '255,180,130'],
  ['sky_pastel', 'PASTELE', ['#fff2fb', '#ffc0e8', '#b9a6ff'], '255,180,230'],
  ['sky_icy', 'LODOWE', ['#ffffff', '#c8f4ff', '#7fd6ff'], '150,225,255'],
  ['sky_storm', 'BURZA', ['#f2f5ff', '#b9c6de', '#7f90b4'], '170,185,215'],
  ['sky_toxic', 'TOKSYCZNE', ['#f6ffd0', '#b8f03a', '#5fbf1d'], '170,240,60'],
  ['sky_ocean', 'GŁĘBIA OCEANU', ['#e0fbff', '#4fc3f7', '#1f7fd6'], '80,190,250'],
  ['sky_alien', 'OBCA PLANETA', ['#eefff2', '#9ff0b8', '#4fb890'], '150,240,185'],
  ['sky_rainbow', 'TĘCZA', 'rainbow', '190,150,255'],
  ['sky_cherry', 'WIŚNIOWE', ['#fff2f7', '#ffb0cc', '#ff6f9f'], '255,160,200'],
  ['sky_amethyst', 'AMETYST', ['#f6e6ff', '#c7a2ff', '#8f4dff'], '190,150,255'],
  ['sky_neon', 'NEON', ['#e6fbff', '#3fe9ff', '#ff3fd0'], '60,230,255'],
].map(([id, name, fill, tint], i) => ({ id, name, fill, tint, n: i + 1, free: i < 6 }));
const SKY = Object.fromEntries(SKIES.map((s) => [s.id.slice(4), s]));

// ───────────────────────────── footage ─────────────────────────────
// takes/clips/<take>/0001.jpg …: 60 fps, 1080×1920, every frame the average of five grabs (mc-convert14.sh).
// A take's frame for its game time t: 3.6 + 60 t (the recording starts 1.2 real seconds = 3.6 frames early).
const pad4 = (n) => String(n).padStart(4, '0');
const count = (clip) => (window.CLIP_COUNTS ?? {})[clip] ?? 1;
const frame = (clip, i) => E.img(`/takes/clips/${clip}/${pad4(clamp(Math.round(i), 0, count(clip) - 1) + 1)}.jpg`);
// the hook group: one camera move (takes14.py hook()), every take starts at its own second of it
const HOOK_T0 = { off: 0, blackhole: 0.55, hellfire: 1.55, nebula: 2.05, toxic: 2.5, neon: 3.0 };
const hookFrame = (key, f) => frame(key === 'off' ? 'hook-off' : `hook-sky_${key}`, 3.6 + (f - COVER_OUT) - 60 * HOOK_T0[key]);
const RUN_SKIES = ['hellfire', 'nebula', 'toxic', 'neon'];
// the first frame used of every sky take (after the lead and the first steps of the flight)
const FROM = { default: 8 };
const FREE_SKIES = ['blue', 'sunset', 'starry', 'galaxy', 'aurora', 'hellfire'];
const PLUS_SKIES = ['space', 'eclipse', 'nebula', 'bloodmoon', 'alien', 'amethyst', 'neon', 'retro'];
const ONLY_SKIES = ['golden', 'dawn', 'pastel', 'icy', 'storm', 'ocean', 'rainbow', 'cherry'];
// the hero take (the player on the stone peak, the camera behind): the cover is its frame COVER0
const COVER0 = 118;
const HERO0 = 2; // bar 6 starts here
const HOLE = (i) => [383 + 1.335 * i, 304 + 0.433 * i]; // the black hole on the screen in the hero take
const FX_SHOTS = [
  { clip: 'fx-rainbow', from: 20, name: 'TĘCZA PO DESZCZU', fill: 'rainbow', tint: '190,150,255', free: true, scale: 1.12, dy: -70, look: 'brightness(1.0) saturate(1.45) contrast(1.08)' },
  { clip: 'fx-meteors2', from: 174, name: 'DESZCZ METEORÓW', fill: WHITE, tint: STAR_RGB, free: false, scale: 1.03, dy: 0, look: 'brightness(1.7) saturate(1.2) contrast(1.05)' },
  { clip: 'fx-aurora2', from: 10, name: 'ZORZA NOCĄ', fill: SKY.aurora.fill, tint: SKY.aurora.tint, free: false, scale: 1.03, dy: 0, look: 'brightness(1.7) saturate(1.3) contrast(1.05)' },
];
// the panel take (panel3): the sky changes in its frames 35, 64 and 93 (the clicks, a beat apart); the film's clicks are CLICKS
const PANEL_OFF = CLICKS[0] - 35;
const PANEL_CROP = [318, 732, 618, 462]; // the page „Niebo” without the sidebar (the brand row with the version)
const PANEL_TILES = [[565, 873, 'sunset'], [713, 975, 'space'], [416, 975, 'aurora']];
const LOOK = {
  default: 'brightness(1.1) saturate(1.14) contrast(1.03)',
  day: 'brightness(1.02) saturate(1.1) contrast(1.03)',
};
const DAY = new Set(['blue', 'sunset', 'golden', 'dawn', 'pastel', 'icy', 'storm', 'rainbow', 'cherry']);
// the brightest skies a little darker: no near-white frame on a phone
const LOOKS = { dawn: 'brightness(0.84) saturate(1.3) contrast(1.06)', golden: 'brightness(0.92) saturate(1.15) contrast(1.04)', cherry: 'brightness(0.9) saturate(1.2) contrast(1.04)', pastel: 'brightness(0.95) saturate(1.2) contrast(1.04)' };
const lookOf = (key) => LOOKS[key] ?? (DAY.has(key) ? LOOK.day : LOOK.default);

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

function ring(ctx, x, y, f, f0, { r0 = 40, r1 = 220, color = '255,255,255', frames = 16, width = 9, squash = 1, rot = 0 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = `rgba(${color},${(1 - u) ** 1.5})`;
  ctx.lineWidth = width * (1 - u) + 1;
  ctx.beginPath();
  const r = lerp(r0, r1, ease.outCubic(u));
  ctx.ellipse(x, y, r, r * squash, rot, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Thin orbit lines round a point: tilted ellipses turning slowly, a small body travelling along each. */
function orbits(ctx, f, x, y, { r = 300, n = 3, color = STAR_RGB, alpha = 0.5, seed = 1, speed = 1, squash = 0.32, width = 2 } = {}) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const rr = r * (0.62 + 0.24 * i + 0.06 * hash(i * 3.1 + seed));
    const tilt = -0.42 + 0.3 * i + 0.25 * hash(i * 7.3 + seed) + 0.03 * Math.sin(f * 0.01 + i);
    const sq = squash * (0.8 + 0.5 * hash(i * 5.7 + seed));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.strokeStyle = `rgba(${color},${alpha * (0.5 + 0.2 * i)})`;
    ctx.lineWidth = width;
    ctx.setLineDash(i % 2 ? [3, 14] : []);
    ctx.beginPath();
    ctx.ellipse(0, 0, rr, rr * sq, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const a = f * 0.02 * speed * (i % 2 ? -1 : 1) * (0.7 + 0.5 * hash(i + seed)) + i * 2.1;
    const bx = Math.cos(a) * rr;
    const by = Math.sin(a) * rr * sq;
    ctx.fillStyle = `rgba(255,255,255,${alpha * 1.6})`;
    ctx.beginPath();
    ctx.arc(bx, by, 5 + i, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const ca = Math.cos(tilt);
    const sa = Math.sin(tilt);
    glowAt(ctx, x + bx * ca - by * sa, y + bx * sa + by * ca, 34, color, alpha * 0.9);
  }
  ctx.restore();
}

/** Dust in three depths drifting through the frame (parallax): the nearer, the bigger, softer and faster. */
function dust(ctx, f, { n = 60, seed = 1, alpha = 0.5, color = STAR_RGB, dir = [-0.5, -0.25] } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const depth = 0.3 + 0.7 * hash(i * 2.7 + seed);
    const sp = 0.6 + 3.2 * depth * depth;
    const x = (((hash(i * 3.1 + seed) * (W + 200) + f * sp * dir[0]) % (W + 200)) + W + 200) % (W + 200) - 100;
    const y = (((hash(i * 7.9 + seed * 1.7) * (H + 200) + f * sp * dir[1]) % (H + 200)) + H + 200) % (H + 200) - 100;
    const r = 1.2 + 5 * depth * depth;
    const a = alpha * (0.25 + 0.5 * hash(i * 9.1 + seed)) * (0.6 + 0.4 * Math.sin(f * 0.05 + i));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, `rgba(${color},${a})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  }
  ctx.restore();
}

/** Twinkling four-point stars – each one blinks on its own; stateless. */
function twinkles(ctx, f, { n = 24, seed = 1, color = '255,255,255', area = [0, 0, W, H], size = 16, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const x = area[0] + hash(i * 3.1 + seed) * area[2];
    const y = area[1] + hash(i * 7.7 + seed * 1.3) * area[3];
    const ph = hash(i * 5.9 + seed * 2.1) * Math.PI * 2;
    const tw = Math.max(0, Math.sin(f * 0.11 * (0.7 + hash(i + seed)) + ph)) ** 3;
    if (tw < 0.02) continue;
    const s = size * (0.5 + hash(i * 9.3 + seed)) * (0.6 + 0.4 * tw);
    ctx.globalAlpha = alpha * tw;
    ctx.fillStyle = `rgba(${color},1)`;
    for (const [dx, dy] of [[1, 0.1], [0.1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x - s * dx, y);
      ctx.quadraticCurveTo(x, y, x, y - s * dy);
      ctx.quadraticCurveTo(x, y, x + s * dx, y);
      ctx.quadraticCurveTo(x, y, x, y + s * dy);
      ctx.quadraticCurveTo(x, y, x - s * dx, y);
      ctx.fill();
    }
    glowAt(ctx, x, y, s * 1.5, color, 0.22 * tw * alpha);
  }
  ctx.restore();
}

/** A glint on one point: a four-point star that opens and closes once from f0. */
function glint(ctx, x, y, f, f0, { size = 120, color = '255,255,255', frames = 14 } = {}) {
  const t = f - f0;
  if (t < 0 || t > frames) return;
  const u = t / frames;
  const s = size * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.rotate(0.3 * u);
  ctx.fillStyle = `rgba(${color},${1 - u * 0.6})`;
  for (const [dx, dy] of [[1, 0.07], [0.07, 1]]) {
    ctx.beginPath();
    ctx.moveTo(-s * dx, 0);
    ctx.quadraticCurveTo(0, 0, 0, -s * dy);
    ctx.quadraticCurveTo(0, 0, s * dx, 0);
    ctx.quadraticCurveTo(0, 0, 0, s * dy);
    ctx.quadraticCurveTo(0, 0, -s * dx, 0);
    ctx.fill();
  }
  ctx.restore();
  glowAt(ctx, x, y, s * 0.9, color, 0.5 * (1 - u));
}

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

function lighten(hex, k = 0.6) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k));
  return `rgb(${c.join(',')})`;
}
function rainbowParts(str, shift = 0) {
  return [...str].map((ch, i) => [ch, ch === ' ' ? '#fff' : [lighten(RAINBOW[(i + shift) % RAINBOW.length]), RAINBOW[(i + shift) % RAINBOW.length], RAINBOW[(i + shift + 1) % RAINBOW.length]]]);
}

/** Several coloured parts on one line, shrunk together to fit maxWidth. fill 'emoji' = an emoji. */
function typeRow(ctx, parts, x, y, { size = 120, maxWidth = 820, align = 'left', lineWidth = null, rot = 0, alpha = 1, scale = 1, gap = 0.25, stroke = INK, glow = null, spacing = 0 } = {}) {
  ctx.save();
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing * size}px`;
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
    else type(ctx, str, cx, 0, { size: sz, fill, align: 'left', lineWidth: (lineWidth ?? size * 0.13) * k, alpha, stroke, glow, spacing });
    cx += widths[i] * k + g * k;
  });
  ctx.restore();
  return { width: total, size: sz };
}
const parts = (str, fill) => (fill === 'rainbow' ? rainbowParts(str) : [[str, fill]]);

/** A word that slams in at f0 (big → its size), optionally out at `out`. */
function slamWord(ctx, str, x, y, f, f0, { size = 150, fill = WHITE, maxWidth = 760, out = null, align = 'center', rot = -0.025, from = 2.4, glow = null, frames = 7, lineWidth = null, spacing = 0 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const e = ease.outExpo(prog(f, f0, f0 + frames));
  let alpha = clamp((f - f0 + 1) / 2);
  let s = lerp(from, 1, e) * (1 + 0.03 * Math.sin(Math.min(1, (f - f0) / 14) * Math.PI) * (f - f0 < 14 ? 1 : 0));
  if (out != null && f >= out - 4) {
    const o = prog(f, out - 4, out);
    alpha *= 1 - o;
    s *= 1 + 0.3 * o * o;
  }
  const p = parts(str, fill);
  const gap = fill === 'rainbow' ? 0 : 0.25;
  if (e < 1) {
    for (let k = 3; k >= 1; k--) {
      const ek = ease.outExpo(clamp(prog(f, f0, f0 + frames) - k * 0.09));
      typeRow(ctx, p, x, y, { size, maxWidth, align, scale: lerp(from, 1, ek), alpha: alpha * 0.16, rot: rot - 0.05 * (1 - ek), gap, lineWidth: 0, spacing });
    }
  }
  typeRow(ctx, p, x, y, { size, maxWidth, align, scale: s, alpha, rot: rot - 0.05 * (1 - e), gap, glow, lineWidth, spacing });
}

/** A small caption on a dark indigo plate (readable over anything). */
function caption(ctx, str, x, y, f, f0, { size = 38, fill = '#ffffff', out = null, maxWidth = 680, edge = `rgba(${GOLD_RGB},.85)`, align = 'center' } = {}) {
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
  const x0 = align === 'left' ? x : x - w / 2;
  E.roundRect(ctx, x0, yy - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(8,7,28,.86)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  arrowText(ctx, str, x0 + size * 0.55, yy + size * 0.36, size);
  ctx.restore();
  return w;
}
function arrowWidth(ctx, str, size) {
  return str.split('→').reduce((w, part, i) => w + ctx.measureText(part).width + (i ? size * 1.05 : 0), 0);
}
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
      ctx.strokeStyle = `rgb(${GOLD_RGB})`;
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

/** A plate with dark words: „ZA DARMO”, „24 NIEBA W MINECRAFCIE”. align: where (x) is on the plate. */
function plate(ctx, str, x, y, { size = 44, rot = -0.03, scale = 1, alpha = 1, colors = ['#fff0c0', '#ffb347'], ink = INK, align = 'center', maxWidth = 0, edge = INK } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  if (maxWidth && ctx.measureText(str).width + size > maxWidth) size *= maxWidth / (ctx.measureText(str).width + size);
  ctx.font = HEAD(900, size);
  const tw = ctx.measureText(str).width;
  const w = tw + size;
  const h = size * 1.62;
  ctx.translate(align === 'left' ? x + (w * scale) / 2 : align === 'right' ? x - (w * scale) / 2 : x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  const r = size * 0.36;
  E.roundRect(ctx, -w / 2 + size * 0.09, -h / 2 + size * 0.14, w, h, r);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, r);
  const sg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  sg.addColorStop(0, colors[0]);
  sg.addColorStop(1, colors[1]);
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.lineWidth = size * 0.11;
  ctx.strokeStyle = edge;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, 0, size * 0.07);
  ctx.restore();
  return w * scale;
}

/** The Hammer+ chip (every Hammer+ sky and effect carries it): a crown and „HAMMER+” on a violet plate. */
function plusChip(ctx, x, y, { size = 34, alpha = 1, scale = 1, align = 'left', glow = 0, rot = -0.03 } = {}) {
  ctx.save();
  ctx.font = HEAD(900, size);
  const label = 'HAMMER+';
  const tw = ctx.measureText(label).width;
  const ew = size * 1.15;
  const w = size * 0.7 + ew + tw + size * 0.75;
  const h = size * 1.75;
  ctx.translate(align === 'left' ? x + (w * scale) / 2 : align === 'right' ? x - (w * scale) / 2 : x, y);
  ctx.scale(scale, scale);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  if (glow > 0.01) glowAt(ctx, 0, 0, w * 0.9, '170,120,255', 0.5 * glow);
  E.roundRect(ctx, -w / 2 + 4, -h / 2 + 7, w, h, h / 2);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#5b3df0');
  g.addColorStop(1, '#b03cf0');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = size * 0.11;
  ctx.strokeStyle = 'rgba(255,225,160,.85)';
  ctx.stroke();
  emoji(ctx, '👑', -w / 2 + size * 0.55, size * 0.36, size * 0.95, { shadow: false, alpha });
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -w / 2 + size * 0.55 + ew + size * 0.05, size * 0.06);
  ctx.restore();
  return w * scale;
}

/** A key of the keyboard (wide: „PRAWY SHIFT”), pressed at f0. */
function keyCap(ctx, label, x, y, f, f0, { w = 330, h = 104, press = 0 } = {}) {
  if (f < f0 - 4) return;
  const inK = ease.outBack(prog(f, f0 - 4, f0 + 5), 2);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.04);
  ctx.scale(inK, inK);
  const depth = 16 * (1 - 0.7 * press);
  E.roundRect(ctx, -w / 2 + 6, -h / 2 + 12, w, h, 20);
  ctx.fillStyle = 'rgba(0,0,0,.5)';
  ctx.fill();
  E.roundRect(ctx, -w / 2, -h / 2 + 6, w, h, 20);
  ctx.fillStyle = '#1a1746';
  ctx.fill();
  const top = -h / 2 - depth + 16;
  E.roundRect(ctx, -w / 2, top, w, h * 0.9, 18);
  const g = ctx.createLinearGradient(0, top, 0, top + h * 0.9);
  g.addColorStop(0, '#f6f3ff');
  g.addColorStop(1, '#c6c2ee');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#12103a';
  ctx.font = '900 40px Montserrat';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, top + h * 0.46);
  ctx.restore();
  if (press > 0.05) glowAt(ctx, x, y, w * 0.8, GOLD_RGB, 0.35 * press);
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
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

// ───────────────────────────── the look ─────────────────────────────
/** The game picture filling the frame, zoomed around (cx, cy). */
async function foot(ctx, clip, i, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, alpha = 1, look = LOOK.default } = {}) {
  const im = await frame(clip, i);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = look;
  E.cover(ctx, im, { scale, cx, cy, dx, dy, alpha });
  ctx.restore();
  return im;
}

/** Darkens the top (behind the type) and the bottom a little, in the indigo of the film. */
function scrim(ctx, { top = 0.4, y1 = 700, bottom = 0.3, mid = 0 } = {}) {
  const g = ctx.createLinearGradient(0, 0, 0, y1);
  g.addColorStop(0, `rgba(7,6,26,${top})`);
  g.addColorStop(0.6, `rgba(7,6,26,${top * 0.5})`);
  g.addColorStop(1, 'rgba(7,6,26,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, y1);
  if (bottom > 0) {
    const b = ctx.createLinearGradient(0, H - 700, 0, H);
    b.addColorStop(0, 'rgba(7,6,26,0)');
    b.addColorStop(1, `rgba(7,6,26,${bottom})`);
    ctx.fillStyle = b;
    ctx.fillRect(0, H - 700, W, 700);
  }
  if (mid > 0) {
    // a soft dark band behind the tag (y 950–1200), stronger on the left where the words are
    const m = ctx.createRadialGradient(330, 1080, 40, 330, 1080, 620);
    m.addColorStop(0, `rgba(7,6,26,${mid})`);
    m.addColorStop(1, 'rgba(7,6,26,0)');
    ctx.fillStyle = m;
    ctx.fillRect(0, 700, W, 760);
  }
}

/** A name on one line, or on two when one line would have to shrink: the lines end at the baseline y. Returns the top. */
function nameBlock(ctx, str, fill, tint, x, y, { size = 112, maxWidth = 676, alpha = 1, scale = 1, lineWidth = 18, rot = -0.02 } = {}) {
  ctx.save();
  ctx.font = `900 ${size}px Montserrat`;
  const one = ctx.measureText(str).width;
  ctx.restore();
  const words = str.split(' ');
  const gap = fill === 'rainbow' ? 0 : 0.25;
  const o = { maxWidth, align: 'left', alpha, scale, rot, gap, lineWidth, glow: `rgba(${tint},.55)` };
  if (one <= maxWidth * 1.12 || words.length < 2) {
    const r = typeRow(ctx, parts(str, fill), x, y, { ...o, size });
    return y - r.size * 0.8;
  }
  // two lines: the split that keeps them closest in length
  let cut = 1;
  let best = 1e9;
  for (let k = 1; k < words.length; k++) {
    const d = Math.abs(words.slice(0, k).join(' ').length - words.slice(k).join(' ').length);
    if (d < best) { best = d; cut = k; }
  }
  const a = words.slice(0, cut).join(' ');
  const b = words.slice(cut).join(' ');
  const sz = size * 0.9;
  const lead = sz * 0.96;
  if (fill === 'rainbow') {
    typeRow(ctx, rainbowParts(a), x, y - lead, { ...o, size: sz });
    typeRow(ctx, rainbowParts(b, a.length), x, y, { ...o, size: sz });
  } else {
    typeRow(ctx, [[a, fill]], x, y - lead, { ...o, size: sz });
    typeRow(ctx, [[b, fill]], x, y, { ...o, size: sz });
  }
  return y - lead - sz * 0.8;
}

/** The tag of a sky: its number of 24, its name in its own colour, „ZA DARMO” or the Hammer+ chip. Left, y 830–1200. */
function skyTag(ctx, f, f0, s, { out = null, quick = false, y = 1080, chip = true, size = 112 } = {}) {
  if (f < f0 || (out != null && f >= out)) return;
  const t = f - f0;
  const e = ease.outExpo(prog(t, 0, quick ? 4 : 7));
  const a = clamp((t + 1) / 2) * (out != null ? clamp((out - f) / 2) : 1);
  const x = SAFE.x0 + 4 - 60 * (1 - e);
  const top = nameBlock(ctx, s.name, s.fill, s.tint, x, y, { size, alpha: a, scale: lerp(1.3, 1, e) });
  // the number: a small orbit mark and NN/24
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(x + 30, top - 44);
  ctx.strokeStyle = `rgba(${s.tint},.95)`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 28, 10, -0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  type(ctx, `${String(s.n).padStart(2, '0')}/24`, x + 72, top - 26, { size: 52, fill: '#ffffff', align: 'left', lineWidth: 11, stroke: INK, alpha: a, spacing: 0.04 });
  if (chip) {
    const k = ease.outBack(prog(t, quick ? 1 : 3, quick ? 6 : 11), 1.8);
    if (k > 0.01) {
      if (s.free) plate(ctx, 'ZA DARMO', x + 2, y + 74, { size: 44, align: 'left', scale: k, alpha: a, rot: -0.02 });
      else plusChip(ctx, x + 2, y + 74, { size: 40, align: 'left', scale: k, alpha: a, rot: -0.02 });
    }
  }
}

/** The land takes a little of the sky's colour (a soft-light grade over the lower part of the picture). */
function grade(ctx, tint, k = 1) {
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  const g = ctx.createLinearGradient(0, 640, 0, H);
  g.addColorStop(0, `rgba(${tint},0)`);
  g.addColorStop(0.3, `rgba(${tint},${0.3 * k})`);
  g.addColorStop(1, `rgba(${tint},${0.4 * k})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 640, W, H - 640);
  ctx.restore();
}

/** What every sky shot gets on top: a scrim, glints and dust in the sky's colour, a ring of light on the switch. */
function skyDress(ctx, f, f0, s, { glints = 14, at = [540, 520], mid = 0.42 } = {}) {
  grade(ctx, s.id === 'sky_blackhole' ? '150,120,255' : s.tint);
  scrim(ctx, { top: 0.34, y1: 620, bottom: 0.32, mid });
  dust(ctx, f, { n: 46, seed: s.n * 3 + 1, alpha: 0.42, color: s.tint });
  twinkles(ctx, f, { n: glints, seed: s.n + 5, color: s.tint, area: [40, 240, 1000, 700], size: 15, alpha: 0.75 });
  ring(ctx, at[0], at[1], f, f0, { r0: 60, r1: 760, color: s.tint, frames: 13, width: 10 });
  glowAt(ctx, at[0], at[1], 900, s.tint, 0.3 * hit(f, f0, 4));
}

// ───────────────────────────── bar 0: the cover and the hook ─────────────────────────────
/** The headline of the cover: ZMIEŃ / NIEBO, and the plate 24 NIEBA W MINECRAFCIE (frame 0 shows it whole). */
function headline(ctx, f, { alpha = 1, scale = 1, burst = 0, y = 0 } = {}) {
  if (alpha <= 0.01) return;
  const br = 1 + 0.012 * Math.sin(f * 0.16);
  const k = scale * br;
  const lift = burst * 150;
  orbits(ctx, f, 540, 760 + y, { r: 470, n: 3, alpha: 0.34 * alpha * (1 - burst), seed: 4, color: GOLD_RGB, squash: 0.2 });
  typeRow(ctx, [['ZMIEŃ', WHITE]], 540, 716 + y - lift * 1.3, { size: 216, maxWidth: 800, align: 'center', scale: k * (1 + 0.5 * burst), alpha, rot: -0.03, lineWidth: 30, glow: 'rgba(120,110,255,.8)' });
  typeRow(ctx, [['NIEBO', GOLD]], 540, 906 + y - lift * 0.7, { size: 236, maxWidth: 820, align: 'center', scale: k * (1 + 0.6 * burst), alpha, rot: -0.03, lineWidth: 32, glow: `rgba(${GOLD_RGB},.85)` });
  plate(ctx, '24 NIEBA W MINECRAFCIE', SAFE.low, 1318 + y + lift * 0.6, { size: 43, rot: -0.025, scale: k * (1 + 0.3 * burst), alpha, maxWidth: 680 });
}

async function heroPicture(ctx, i, { scale = 1.02, dim = 0 } = {}) {
  await foot(ctx, 'hero', i, { scale, cx: 0.5, cy: 0.3 });
  if (dim > 0) {
    ctx.fillStyle = `rgba(7,6,26,${dim})`;
    ctx.fillRect(0, 0, W, H);
  }
}

async function shotHook(ctx, f, p) {
  if (f < COVER_OUT) {
    // the cover: the hero take from its frame COVER0, the headline whole
    await heroPicture(ctx, COVER0 + f, { scale: 1.02 + 0.004 * f });
    scrim(ctx, { top: 0.3, y1: 560, bottom: 0.42 });
    const [hx, hy] = HOLE(COVER0 + f);
    glowAt(ctx, hx, hy, 620, GOLD_RGB, 0.16 + 0.03 * Math.sin(f * 0.2));
    dust(ctx, f, { n: 50, seed: 3, alpha: 0.45, color: GOLD_RGB });
    twinkles(ctx, f, { n: 18, seed: 7, color: STAR_RGB, area: [40, 240, 1000, 900], size: 16, alpha: 0.8 });
    const b = f >= COVER_OUT - 5 ? ease.inCubic(prog(f, COVER_OUT - 5, COVER_OUT)) : 0;
    headline(ctx, f, { alpha: 1 - b, burst: b });
    p.sat = 1.08;
    return;
  }
  if (f < HIT) {
    // the game's own sky, the same camera move
    await foot(ctx, 'hook-off', 3.6 + (f - COVER_OUT), { scale: 1.02, look: 'brightness(1.0) saturate(0.86) contrast(0.98)' });
    scrim(ctx, { top: 0.22, y1: 520, bottom: 0.3 });
    const suck = ease.inCubic(prog(f, HIT - 9, HIT - 1)); // the words are pulled into the point where the hole opens
    const sx = lerp(540, 600, suck);
    const k = 1 - 0.85 * suck;
    ctx.save();
    ctx.translate(sx, lerp(0, 360, suck));
    ctx.scale(k, k);
    ctx.translate(-sx, -lerp(0, 360, suck) * 0);
    slamWord(ctx, 'ZWYKŁE', 540, 520, f, COVER_OUT + 2, { size: 176, fill: WHITE, maxWidth: 780, rot: -0.03 });
    slamWord(ctx, 'NIEBO?', 540, 700, f, COVER_OUT + 9, { size: 190, fill: ['#f4fbff', '#a9dcff', '#5aa8ff'], maxWidth: 780, rot: -0.03 });
    ctx.restore();
    if (f >= COVER_OUT + 16 && suck < 0.5) emoji(ctx, '🥱', 644, 884, 120 * ease.outBack(prog(f, COVER_OUT + 16, COVER_OUT + 24), 2), { alpha: 1 - suck * 2 });
    // the silence before the hit: the picture dims and tightens
    const q = prog(f, HIT - 8, HIT);
    p.fade = 1 - 0.55 * q;
    p.zoom *= 1 + 0.05 * q * q;
    p.sat = 0.95;
    return;
  }
  // the black hole: the same move goes on
  const s = SKY.blackhole;
  await foot(ctx, 'hook-sky_blackhole', 3.6 + (f - COVER_OUT) - 60 * HOOK_T0.blackhole, { scale: 1.02 + 0.05 * hit(f, HIT, 7) });
  const hole = [lerp(458, 542, prog(f, HIT, RUN[0])), lerp(338, 362, prog(f, HIT, RUN[0]))];
  skyDress(ctx, f, HIT, s, { at: hole, glints: 20 });
  ring(ctx, hole[0], hole[1], f, HIT + 3, { r0: 120, r1: 1100, color: GOLD_RGB, frames: 18, width: 14 });
  glint(ctx, hole[0] - 150, hole[1] - 20, f, HIT + 1, { size: 420, color: '255,230,190', frames: 16 });
  orbits(ctx, f, hole[0], hole[1], { r: 330, n: 2, alpha: 0.3 * clamp((f - HIT) / 8), seed: 2, color: GOLD_RGB, squash: 0.26 });
  slamWord(ctx, 'ZMIEŃ JE!', 540, 716, f, HIT + 2, { size: 176, fill: GOLD, maxWidth: 800, out: RUN[0] - 2, glow: `rgba(${GOLD_RGB},.9)`, from: 3 });
  skyTag(ctx, f, HIT + 10, s, { out: RUN[0] });
  p.sat = 1.1;
  p.contrast = 1.04;
}

// ───────────────────────────── bar 1: the same move, a sky on every beat ─────────────────────────────
async function shotRun(ctx, f, p) {
  const b = clamp(Math.floor((f - RUN[0]) / BEAT), 0, 3);
  const key = RUN_SKIES[b];
  const s = SKY[key];
  const f0 = RUN[b];
  await hookPicture(ctx, key, f, { scale: 1.02 + 0.05 * hit(f, f0, 5) });
  skyDress(ctx, f, f0, s, { at: [620, 520] });
  // 24 NIEBA: the count stays over the whole bar
  const e = ease.outExpo(prog(f, RUN[0], RUN[0] + 8));
  const pulse = 1 + 0.045 * hit(f, f0, 5);
  typeRow(ctx, [['24', GOLD], ['NIEBA', WHITE]], 540, 372, { size: 190, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp((f - RUN[0] + 1) / 2), rot: -0.025, lineWidth: 28, glow: `rgba(${s.tint},.7)` });
  caption(ctx, 'klikasz i masz inne', 540, 474, f, RUN[0] + 10, { size: 42, maxWidth: 700, edge: `rgba(${s.tint},.9)` });
  skyTag(ctx, f, f0, s, { out: RUN[b + 1] ?? FREE[0], quick: true });
  p.sat = 1.1;
  p.contrast = 1.04;
}
async function hookPicture(ctx, key, f, o = {}) {
  const im = await hookFrame(key, f);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = LOOK.default;
  E.cover(ctx, im, o);
  ctx.restore();
}

// ───────────────────────────── bars 2–5: the skies, each in its own place ─────────────────────────────
async function skyShot(ctx, f, f0, next, key, { quick = false, zoom = 0.05, tag = true } = {}) {
  const s = SKY[key];
  const lf = f - f0;
  const len = next - f0;
  await foot(ctx, `sky-${s.id}`, (FROM[key] ?? FROM.default) + lf, { scale: 1.03 + zoom * (lf / len) + 0.04 * hit(f, f0, 5), look: lookOf(key) });
  skyDress(ctx, f, f0, s, { glints: quick ? 8 : 14, mid: tag ? 0.42 : 0 });
  if (tag) skyTag(ctx, f, f0, s, { out: next, quick });
  return s;
}

async function shotFree(ctx, f, p) {
  let i = 0;
  for (let k = 0; k < FREE.length; k++) if (f >= FREE[k]) i = k;
  const f0 = FREE[i];
  const next = FREE[i + 1] ?? PLUS[0];
  const s = await skyShot(ctx, f, f0, next, FREE_SKIES[i]);
  // the head of the part: 6 ZA DARMO
  const e = ease.outExpo(prog(f, FREE[0], FREE[0] + 8));
  const pulse = 1 + 0.05 * hit(f, f0, 5);
  typeRow(ctx, [['6', GOLD], ['ZA DARMO', WHITE]], 540, 352, { size: 150, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: clamp((f - FREE[0] + 1) / 2), rot: -0.025, lineWidth: 24, glow: `rgba(${s.tint},.7)` });
  caption(ctx, 'dla każdego, bez Hammer+', 540, 448, f, FREE[0] + 10, { size: 42, maxWidth: 700, edge: `rgba(${s.tint},.9)` });
  p.sat = 1.08;
  p.contrast = 1.03;
}

async function shotPlus(ctx, f, p) {
  let i = 0;
  for (let k = 0; k < PLUS.length; k++) if (f >= PLUS[k]) i = k;
  const f0 = PLUS[i];
  const next = PLUS[i + 1] ?? HERO;
  const s = await skyShot(ctx, f, f0, next, PLUS_SKIES[i], { quick: true, zoom: 0.04 });
  const e = ease.outExpo(prog(f, PLUS[0], PLUS[0] + 8));
  const pulse = 1 + 0.05 * hit(f, f0, 5);
  const a = clamp((f - PLUS[0] + 1) / 2);
  typeRow(ctx, [['JESZCZE', WHITE], ['18', GOLD]], 540, 340, { size: 150, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: a, rot: -0.025, lineWidth: 24, glow: `rgba(${s.tint},.7)` });
  if (f >= PLUS[0] + 6) plusChip(ctx, 540, 432, { size: 40, align: 'center', scale: ease.outBack(prog(f, PLUS[0] + 6, PLUS[0] + 15), 2) * (1 + 0.04 * hit(f, f0, 5)), glow: 0.5 });
  // the riser and the silence before the black hole: the picture is pulled in and dims
  const q = prog(f, HERO - 8, HERO);
  p.fade = 1 - 0.6 * q;
  p.zoom *= 1 + 0.07 * prog(f, PLUS[7], HERO) ** 2;
  p.sat = 1.1;
  p.contrast = 1.04;
}

// ───────────────────────────── bar 6: the black hole, the slow bar ─────────────────────────────
async function shotHero(ctx, f, p) {
  const lf = f - HERO;
  const i = HERO0 + lf;
  await heroPicture(ctx, i, { scale: 1.02 + 0.06 * (lf / BAR) + 0.06 * hit(f, HERO, 8) });
  const [hx, hy] = HOLE(i);
  scrim(ctx, { top: 0.3, y1: 560, bottom: 0.4 });
  glowAt(ctx, hx, hy, 700, GOLD_RGB, 0.2 + 0.5 * hit(f, HERO, 10));
  ring(ctx, hx, hy, f, HERO, { r0: 140, r1: 1300, color: GOLD_RGB, frames: 22, width: 16 });
  ring(ctx, hx, hy, f, HERO + 5, { r0: 140, r1: 900, color: '255,240,220', frames: 18, width: 8 });
  glint(ctx, hx - 170, hy - 10, f, HERO + 1, { size: 480, color: '255,230,190', frames: 18 });
  orbits(ctx, f, hx, hy, { r: 360, n: 3, alpha: 0.34 * clamp(lf / 10), seed: 2, color: GOLD_RGB, squash: 0.25 });
  dust(ctx, f, { n: 60, seed: 9, alpha: 0.5, color: GOLD_RGB });
  twinkles(ctx, f, { n: 20, seed: 17, color: STAR_RGB, area: [40, 240, 1000, 800], size: 17, alpha: 0.85 });
  slamWord(ctx, 'CZARNA', 540, 622, f, HERO + 2, { size: 190, fill: WHITE, maxWidth: 760, from: 3.2, lineWidth: 28 });
  slamWord(ctx, 'DZIURA', 540, 786, f, HERO + 8, { size: 206, fill: GOLD, maxWidth: 760, from: 3.2, glow: `rgba(${GOLD_RGB},.9)`, lineWidth: 30 });
  if (lf >= 16) {
    const k = ease.outBack(prog(lf, 16, 26), 2);
    type(ctx, '08/24', SAFE.x0 + 6, 1212, { size: 54, fill: '#ffffff', align: 'left', lineWidth: 12, stroke: INK, alpha: clamp((lf - 16) / 4), spacing: 0.04 });
    plusChip(ctx, SAFE.x0 + 200, 1194, { size: 42, align: 'left', scale: k, glow: 0.5 });
  }
  p.sat = 1.1;
  p.contrast = 1.05;
}

// ───────────────────────────── bar 7: „Efekty na niebie” ─────────────────────────────
async function shotFx(ctx, f, p) {
  let i = 0;
  for (let k = 0; k < FX.length; k++) if (f >= FX[k]) i = k;
  const f0 = FX[i];
  const next = FX[i + 1] ?? PANEL;
  const x = FX_SHOTS[i];
  const lf = f - f0;
  await foot(ctx, x.clip, x.from + lf, { scale: x.scale + 0.04 * (lf / (next - f0)) + 0.04 * hit(f, f0, 5), dy: x.dy, look: x.look });
  scrim(ctx, { top: 0.4, y1: 640, bottom: 0.32, mid: 0.42 });
  dust(ctx, f, { n: 40, seed: 31 + i, alpha: 0.4, color: x.tint });
  twinkles(ctx, f, { n: 10, seed: 41 + i, color: x.tint, area: [40, 240, 1000, 700], size: 15, alpha: 0.7 });
  ring(ctx, 540, 560, f, f0, { r0: 60, r1: 760, color: x.tint, frames: 13, width: 10 });
  const e = ease.outExpo(prog(f, FX[0], FX[0] + 8));
  const pulse = 1 + 0.04 * hit(f, f0, 5);
  const a = clamp((f - FX[0] + 1) / 2);
  typeRow(ctx, [['EFEKTY', GOLD]], 540, 330, { size: 150, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: a, rot: -0.025, lineWidth: 24 });
  typeRow(ctx, [['NA NIEBIE', WHITE]], 540, 452, { size: 118, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, ease.outExpo(prog(f, FX[0] + 4, FX[0] + 12))) * pulse, alpha: clamp((f - FX[0] - 3) / 2), rot: -0.025, lineWidth: 20 });
  caption(ctx, 'nad zwykłym niebem gry', 540, 544, f, FX[0] + 12, { size: 40, maxWidth: 700, edge: `rgba(${x.tint},.9)` });
  // the effect's own tag
  const t = f - f0;
  const te = ease.outExpo(prog(t, 0, 6));
  const ta = clamp((t + 1) / 2) * clamp((next - f) / 2);
  nameBlock(ctx, x.name, x.fill, x.tint, SAFE.x0 + 4 - 60 * (1 - te), 1080, { size: 108, alpha: ta, scale: lerp(1.3, 1, te) });
  const k = ease.outBack(prog(t, 2, 9), 1.8);
  if (k > 0.01) {
    if (x.free) plate(ctx, 'ZA DARMO', SAFE.x0 + 6, 1154, { size: 44, align: 'left', scale: k, alpha: ta, rot: -0.02 });
    else plusChip(ctx, SAFE.x0 + 6, 1154, { size: 40, align: 'left', scale: k, alpha: ta, rot: -0.02 });
  }
  p.sat = 1.1;
  p.contrast = 1.04;
}

// ───────────────────────────── bar 8: the panel in the game ─────────────────────────────
const win = E.makeWindow();
function windowPos(at, { w, h, u = 0.5, v = 0.5, rot = [0, 0, 0] }) {
  const off = new E.THREE.Vector3((u - 0.5) * w, (0.5 - v) * h, 0);
  off.applyEuler(new E.THREE.Euler(E.THREE.MathUtils.degToRad(rot[0]), E.THREE.MathUtils.degToRad(rot[1]), E.THREE.MathUtils.degToRad(rot[2]), 'ZYX'));
  return at.clone().sub(off);
}
/** The pointer of the panel take in the take's own pixels (takes14.py panel_take: glides, then a click per beat). */
function panelPointer(c) {
  const t = (c - 5) / 60; // game seconds (the first click, planned at 0.5 s, shows in frame 35)
  const pts = [[620, 1120], ...PANEL_TILES.map(([x, y]) => [x, y])];
  const beat = BEAT / 60;
  let pos = pts[0];
  let press = 0;
  for (let k = 0; k < 3; k++) {
    const tc = 0.5 + k * beat;
    const u = ease.inOut(clamp((t - (tc - 0.3)) / 0.24));
    if (t >= tc - 0.3) pos = [lerp(pts[k][0], pts[k + 1][0], u), lerp(pts[k][1], pts[k + 1][1], u)];
    if (t >= tc) press = Math.max(press, Math.exp(-(t - tc) / 0.07));
  }
  return { pos, press };
}

async function shotPanel(ctx, f, p) {
  const lf = f - PANEL;
  const c = f - PANEL_OFF;
  const im = await frame('panel3', c);
  // behind: the same picture, big and soft (the sky really changes behind the panel on every click)
  ctx.save();
  ctx.filter = 'brightness(2.1) saturate(1.5)';
  ctx.drawImage(E.soft(im, { scale: 1.5, cx: 0.5, cy: 0.2 }), 0, 0, W, H);
  ctx.restore();
  ctx.fillStyle = 'rgba(7,6,26,.26)';
  ctx.fillRect(0, 0, W, H);
  let k = -1;
  for (let j = 0; j < 3; j++) if (f >= CLICKS[j]) k = j;
  const s = k >= 0 ? SKY[PANEL_TILES[k][2]] : SKY.eclipse;
  glowAt(ctx, 540, 1000, 1100, s.tint, 0.2 + 0.3 * (k >= 0 ? hit(f, CLICKS[k], 8) : 0));
  glowAt(ctx, 540, 330, 1000, s.tint, 0.26);
  dust(ctx, f, { n: 50, seed: 51, alpha: 0.4, color: s.tint });
  orbits(ctx, f, 540, 1060, { r: 640, n: 3, alpha: 0.22, seed: 8, color: STAR_RGB, squash: 0.5 });
  // the page „Niebo” of the real panel as a floating window
  const cam = kf(lf, [
    { t: 0, w: 1150, rot: [10, -14, -3], at: [540, 1100] },
    { t: 12, w: 850, rot: [5, -7, -1.5], at: [530, 1000] },
    { t: 116, w: 872, rot: [3, -3, -1], at: [532, 992], ease: ease.inOut },
  ]);
  const [cx0, cy0, cw, ch] = PANEL_CROP;
  const w = cam.w;
  const h = (w * ch) / cw;
  const rot = [cam.rot[0], cam.rot[1] + Math.sin(f * 0.05) * 0.6, cam.rot[2]];
  const pos = windowPos(px(cam.at[0], cam.at[1], 0), { w, h, rot });
  E.hideAll3d();
  win.set(im, { w, h, pos, rot, crop: [cx0 / im.width, cy0 / im.height, cw / im.width, ch / im.height], sweep: lerp(-0.3, 1.5, prog(lf, 6, 40)), glowAlpha: 0.42, glowColor: '#7a6bff', radius: 20 });
  E.draw3d(ctx, { samples: lf < 12 ? 4 : 1, shutter: 0.5 });
  // the pointer and the clicks, in the window's plane (close enough flat: the window is almost facing us after frame 12)
  const { pos: pp, press } = panelPointer(c);
  const sx = w / cw;
  const wx = cam.at[0] - w / 2 + (pp[0] - cx0) * sx;
  const wy = cam.at[1] - h / 2 + (pp[1] - cy0) * sx;
  for (let j = 0; j <= k; j++) {
    const tx = cam.at[0] - w / 2 + (PANEL_TILES[j][0] - cx0) * sx;
    const ty = cam.at[1] - h / 2 + (PANEL_TILES[j][1] - cy0) * sx;
    ring(ctx, tx - 14, ty - 10, f, CLICKS[j], { r0: 16, r1: 150, color: SKY[PANEL_TILES[j][2]].tint, frames: 16, width: 8 });
  }
  if (lf >= 8) pointer(ctx, wx, wy, 1.5, { alpha: clamp((lf - 8) / 5), press });
  // the words
  scrim(ctx, { top: 0.5, y1: 700, bottom: 0.2 });
  slamWord(ctx, 'WYBIERASZ', 540, 336, f, PANEL + 1, { size: 132, fill: WHITE, maxWidth: 790, lineWidth: 22 });
  slamWord(ctx, 'W GRZE', 540, 468, f, PANEL + 7, { size: 150, fill: GOLD, maxWidth: 790, glow: `rgba(${GOLD_RGB},.85)`, lineWidth: 24 });
  keyCap(ctx, 'PRAWY SHIFT', 310, 596, f, PANEL + 14, { press: hit(f, PANEL + 16, 6) });
  caption(ctx, '→ Świat → Niebo', 700, 600, f, PANEL + 20, { size: 40, maxWidth: 440 });
  // the sky just picked
  if (k >= 0) {
    const next = CLICKS[k + 1] ?? ONLY[0];
    const e = ease.outBack(prog(f, CLICKS[k] + 1, CLICKS[k] + 9), 1.8);
    typeRow(ctx, parts(s.name, s.fill), SAFE.low, 1224, { size: 92, maxWidth: 660, align: 'center', scale: e, alpha: clamp((next - f) / 2), rot: -0.02, lineWidth: 17, glow: `rgba(${s.tint},.6)` });
  }
  p.sat = 1.06;
}

// ───────────────────────────── bar 9: eight more on the 8ths – only you see them ─────────────────────────────
async function shotOnly(ctx, f, p) {
  let i = 0;
  for (let k = 0; k < ONLY.length; k++) if (f >= ONLY[k]) i = k;
  const f0 = ONLY[i];
  const next = ONLY[i + 1] ?? END;
  const key = ONLY_SKIES[i];
  const s = SKY[key];
  const lf = f - f0;
  await foot(ctx, `sky-${s.id}`, (FROM[key] ?? FROM.default) + lf, { scale: 1.05 + 0.05 * hit(f, f0, 4), look: lookOf(key) });
  scrim(ctx, { top: 0.4, y1: 760, bottom: 0.32, mid: 0.36 });
  dust(ctx, f, { n: 40, seed: 61, alpha: 0.4, color: s.tint });
  ring(ctx, 540, 600, f, f0, { r0: 60, r1: 700, color: s.tint, frames: 10, width: 9 });
  slamWord(ctx, 'WIDZISZ JE', 540, 390, f, ONLY[0] + 1, { size: 136, fill: WHITE, maxWidth: 790, lineWidth: 22 });
  slamWord(ctx, 'TYLKO TY', 540, 560, f, ONLY[2], { size: 176, fill: GOLD, maxWidth: 790, glow: `rgba(${GOLD_RGB},.85)`, lineWidth: 28, from: 3 });
  // the name and the number of each: small, quick
  const a = clamp((lf + 1) / 2);
  const top = nameBlock(ctx, s.name, s.fill, s.tint, SAFE.x0 + 4, 1080, { size: 108, alpha: a, scale: 1 + 0.12 * hit(f, f0, 3) });
  type(ctx, `${String(s.n).padStart(2, '0')}/24`, SAFE.x0 + 6, top - 26, { size: 50, fill: '#ffffff', align: 'left', lineWidth: 11, stroke: INK, alpha: a, spacing: 0.04 });
  plusChip(ctx, SAFE.x0 + 6, 1154, { size: 40, align: 'left', alpha: a, rot: -0.02 });
  p.sat = 1.1;
  p.contrast = 1.04;
}

// ───────────────────────────── bars 10–11: the end card ─────────────────────────────
let LOGO = null;
const logo = async () => LOGO ?? (LOGO = await E.img('/assets/img/logo-mark-big.webp'));
const TITLE_HIT = [540, 520];
function titleHammer(ft) {
  const t = ft - END;
  const start = px(TITLE_HIT[0] + 500, TITLE_HIT[1] - 150, 0);
  if (t <= 0) {
    const u = clamp((t + 14) / 14) ** 2.4;
    E.setHammer({ pos: start, rot: [0, lerp(-50, -24, u), lerp(-58, 90, u)], voxel: 36, pivot: 14, rim: 0.7, alpha: clamp((t + 14) / 3) });
    return;
  }
  const b = ease.outCubic(clamp(t / 10));
  const down = ease.inOut(clamp((t - 6) / 30));
  const out = ease.inCubic(clamp((ft - LOOP) / 14)); // it leaves before the loop: frame 0 has no hammer
  const rz = lerp(90, 28, down) - 10 * Math.sin(Math.PI * b) * (1 - down);
  const fl = Math.sin(ft * 0.04) * 10;
  const rest = px(880, 1640 + fl + 700 * out, 0);
  E.setHammer({ pos: start.lerp(rest, down), rot: [lerp(0, 14, down), lerp(-24, 30, down) + Math.sin(ft * 0.022) * 24 * down, rz + Math.sin(ft * 0.018) * 5 * down], voxel: lerp(36, 21, down), pivot: 14, heat: 0.8 * hit(ft, END, 4), rim: 0.75, alpha: 1 - out });
}

async function endCard(ctx, f, { alpha = 1 } = {}) {
  const t = f - END;
  const pulse = 1 + 0.02 * hit(f, END + BAR, 7);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (f >= END + 1) {
    const e = ease.outExpo(prog(f, END + 1, END + 7));
    typeRow(ctx, [['ZMIEŃ', WHITE]], SAFE.cx, 430, { size: 176, maxWidth: 780, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: alpha * clamp(t / 2), rot: -0.03, lineWidth: 26, glow: 'rgba(120,110,255,.8)' });
  }
  if (f >= END + 4) {
    const e = ease.outExpo(prog(f, END + 4, END + 11));
    typeRow(ctx, [['NIEBO', GOLD]], SAFE.cx, 600, { size: 200, maxWidth: 790, align: 'center', scale: lerp(2.6, 1, e) * pulse, alpha: alpha * clamp((t - 3) / 2), rot: -0.03, lineWidth: 28, glow: `rgba(${GOLD_RGB},.85)` });
  }
  ctx.restore();
  // beat 1: where it is
  if (f >= END_LINES[0]) {
    const e = ease.outBack(prog(f, END_LINES[0], END_LINES[0] + 10), 1.8);
    ctx.save();
    ctx.globalAlpha = alpha * clamp((f - END_LINES[0]) / 4);
    ctx.translate(SAFE.low, 800);
    ctx.scale(e, e);
    type(ctx, 'HAMMER CLIENT', 0, -6, { size: 74, fill: '#ffffff', align: 'center', lineWidth: 15, spacing: 0.02, stroke: INK, maxWidth: 660 });
    ctx.font = '900 42px Montserrat';
    const w1 = ctx.measureText('W HAMMER').width * 1.04;
    const w2 = ctx.measureText('LAUNCHERZE').width * 1.04;
    const total = 72 + 12 + w1 + 13 + w2;
    const x0 = -total / 2;
    ctx.drawImage(await logo(), x0, 22, 72, 72);
    type(ctx, 'W HAMMER', x0 + 84, 74, { size: 42, fill: '#ffffff', align: 'left', lineWidth: 9, spacing: 0.02, stroke: INK });
    type(ctx, 'LAUNCHERZE', x0 + 84 + w1 + 13, 74, { size: 42, fill: GOLD, align: 'left', lineWidth: 9, spacing: 0.02, stroke: INK });
    ctx.restore();
  }
  // beat 2: the address
  if (f >= END_LINES[1]) {
    const e = ease.outExpo(prog(f, END_LINES[1], END_LINES[1] + 12));
    ctx.save();
    ctx.globalAlpha = alpha * clamp((f - END_LINES[1]) / 5);
    const w = 664;
    const h = 128;
    const x = SAFE.low - w / 2;
    const y = 956 + (1 - e) * 50;
    E.roundRect(ctx, x + 6, y + 9, w, h, h / 2);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fill();
    E.roundRect(ctx, x, y, w, h, h / 2);
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#ffcf6a');
    g.addColorStop(1, '#ff8a1c');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = HEAD(900, 60);
    ctx.fillStyle = INK;
    ctx.fillText('hammerclient.com', SAFE.low, y + h / 2 + 3);
    ctx.restore();
  }
  // beat 3: the call
  if (f >= END_LINES[2]) {
    const e = ease.outBack(prog(f, END_LINES[2], END_LINES[2] + 10), 2);
    type(ctx, 'POBIERZ ZA DARMO', SAFE.low, 1184, { size: 64, fill: '#ffffff', align: 'center', lineWidth: 12, stroke: INK, scale: e * (1 + 0.03 * Math.sin((f - END_LINES[2]) * 0.2)), alpha: alpha * clamp((f - END_LINES[2]) / 3), maxWidth: 660, rot: -0.02 });
  }
}

async function endStage(ctx, f, { dim = 0.56 } = {}) {
  const t = f - END;
  // behind: the black hole of the hero take, slow, dark and a little soft
  const i = HERO0 + 40 + t * 0.35;
  const im = await frame('hero', i);
  ctx.save();
  ctx.filter = 'blur(5px) brightness(1.05) saturate(1.2)';
  E.cover(ctx, im, { scale: 1.12, cx: 0.5, cy: 0.3 });
  ctx.restore();
  ctx.fillStyle = `rgba(7,6,26,${dim})`;
  ctx.fillRect(0, 0, W, H);
  glowAt(ctx, 540, 520, 1100, '110,90,255', 0.34 + 0.4 * hit(f, END, 16));
  glowAt(ctx, 540, 600, 700, GOLD_RGB, 0.14 + 0.3 * hit(f, END, 12));
  orbits(ctx, f, 540, 520, { r: 520, n: 3, alpha: 0.4, seed: 4, color: GOLD_RGB, squash: 0.22 });
  dust(ctx, f, { n: 70, seed: 71, alpha: 0.55, color: STAR_RGB });
  twinkles(ctx, f, { n: 40, seed: 81, color: STAR_RGB, area: [0, 150, W, 1700], size: 19, alpha: 0.85 });
  embers(ctx, f, { n: 30, seed: 41, alpha: 0.5, color: [255, 190, 110] });
  glowAt(ctx, 780, 1460, 520, GOLD_RGB, 0.3 * ease.inOut(clamp((t - 6) / 30)) * (1 + 0.15 * Math.sin(f * 0.09)));
}

async function shotEnd(ctx, f, p) {
  await endStage(ctx, f);
  E.hideAll3d();
  E.draw3d(ctx, { samples: f - END < 10 ? 6 : 1, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
  sparks(ctx, f, END, TITLE_HIT[0], TITLE_HIT[1], { n: 150, power: 1.8, life: 40, seed: 31, spread: Math.PI * 1.3, color: '255,200,120' });
  sparks(ctx, f, END, TITLE_HIT[0], TITLE_HIT[1], { n: 60, power: 1.1, life: 50, seed: 37, color: '255,255,255', spread: Math.PI * 1.6 });
  await endCard(ctx, f);
  p.sat = 1.1;
}

/** The last half second: the end card lets go, the black hole of the cover comes back, the headline lands – frame 0 follows. */
async function shotLoop(ctx, f, p) {
  const t = f - LOOP; // 0 … 29
  const u = ease.inOut(prog(t, 0, 24));
  await heroPicture(ctx, COVER0 - 30 + t, { scale: lerp(1.16, 1.02, u) });
  scrim(ctx, { top: 0.3, y1: 560, bottom: 0.42 });
  const [hx, hy] = HOLE(COVER0 - 30 + t);
  glowAt(ctx, hx, hy, 620, GOLD_RGB, 0.16);
  dust(ctx, f - TOTAL, { n: 50, seed: 3, alpha: 0.45, color: GOLD_RGB });
  twinkles(ctx, f - TOTAL, { n: 18, seed: 7, color: STAR_RGB, area: [40, 240, 1000, 900], size: 16, alpha: 0.8 });
  // the end card's dark and its words fade away over the first frames (never a black frame)
  const k = 1 - ease.outCubic(prog(t, 0, 10));
  if (k > 0.01) {
    ctx.fillStyle = `rgba(7,6,26,${0.5 * k})`;
    ctx.fillRect(0, 0, W, H);
    await endCard(ctx, f, { alpha: k });
  }
  E.hideAll3d();
  if (t < 14) E.draw3d(ctx, { samples: 2, shutter: 0.6, setup: (dt) => titleHammer(f + dt) });
  if (t >= 8) {
    const e = ease.outExpo(prog(t, 8, 22));
    headline(ctx, f - TOTAL, { alpha: clamp((t - 8) / 4), scale: lerp(1.9, 1, e) });
  }
  p.sat = 1.08;
}

// ───────────────────────────── cuts, hits, finishing ─────────────────────────────
const HITS = [{ f: HIT, k: 1.15 }, { f: HERO, k: 1.25 }, { f: END, k: 1.0 }];
const CUTS = [
  { f: COVER_OUT, kind: 'whipv', dir: -1 },
  ...RUN.map((f) => ({ f, kind: 'zoom', k: 0.55 })),
  { f: FREE[0], kind: 'whip', dir: 1 }, ...FREE.slice(1).map((f) => ({ f, kind: 'zoom', k: 0.5 })),
  { f: PLUS[0], kind: 'whipv', dir: 1 }, ...PLUS.slice(1).map((f) => ({ f, kind: 'zoom', k: 0.5 })),
  { f: FX[0], kind: 'whip', dir: -1 }, ...FX.slice(1).map((f) => ({ f, kind: 'zoom', k: 0.5 })),
  { f: PANEL, kind: 'whipv', dir: -1 }, ...CLICKS.map((f) => ({ f, kind: 'zoom', k: 0.28 })),
  { f: ONLY[0], kind: 'whip', dir: 1 }, ...ONLY.slice(1).map((f) => ({ f, kind: 'zoom', k: 0.4 })),
  ...END_LINES.map((f) => ({ f, kind: 'tick' })),
  { f: LOOP, kind: 'whipv', dir: 1 },
];

function finishing(f, p) {
  for (const h of HITS) {
    const e = hit(f, h.f, 8) * h.k;
    p.shift[0] += noise(f * 1.9, h.f) * 50 * e;
    p.shift[1] += noise(f * 2.3, h.f + 9) * 64 * e;
    p.rot += noise(f * 1.3, h.f + 5) * 0.035 * e;
    p.split += 14 * hit(f, h.f, 4) * h.k;
    p.radial += 0.2 * hit(f, h.f, 3.2) * h.k;
    p.zoom *= 1 + 0.1 * hit(f, h.f, 5) * h.k;
    const d = f - h.f;
    // a warm gold flash, never a white frame
    if (d >= 0 && d <= 2) p.flashColor = '#ffd9a0';
    p.flash += (d === 0 ? 0.3 : d === 1 ? 0.16 : d === 2 ? 0.06 : 0) * h.k;
  }
  for (const c of CUTS) {
    if (c.kind === 'tick') {
      const e = hit(f, c.f, 2.4);
      p.zoom *= 1 + 0.03 * e;
      p.split += 3 * e;
    } else if (c.kind === 'zoom') {
      p.zoom *= 1 + 0.14 * hit(f, c.f, 3.4) * c.k;
      p.radial += 0.1 * hit(f, c.f, 2.6) * c.k;
      p.split += 6 * hit(f, c.f, 2.5) * c.k;
      p.shift[0] += noise(f * 2.2, c.f) * 14 * hit(f, c.f, 5) * c.k;
      p.shift[1] += noise(f * 2.6, c.f + 2) * 18 * hit(f, c.f, 5) * c.k;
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
  [0, shotHook], [RUN[0], shotRun], [FREE[0], shotFree], [PLUS[0], shotPlus], [HERO, shotHero], [FX[0], shotFx], [PANEL, shotPanel],
  [ONLY[0], shotOnly], [END, shotEnd], [LOOP, shotLoop],
];
const ctx = E.comp.getContext('2d');

window.renderFrame = async (f) => {
  let shot = ORDER[0][1];
  for (const [start, fn] of ORDER) if (f >= start) shot = fn;
  const p = { ...E.POST0, shift: [0, 0], blur: [0, 0], center: [0.5, 0.5], bloom: 0.32, vig: 0.34 };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = '#07061a';
  ctx.fillRect(0, 0, W, H);
  await shot(ctx, f, p);
  // the hammer of the end card swings in over the last frames before it
  if (f >= END - 14 && f < END) {
    E.hideAll3d();
    E.draw3d(ctx, { samples: 6, shutter: 0.7, setup: (dt) => titleHammer(f + dt) });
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
window.ready = E.fonts().then(() => true);
