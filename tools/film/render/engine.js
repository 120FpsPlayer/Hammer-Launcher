// The film's drawing engine: a 3D layer (three.js: the voxel hammer, glass shards, floating windows), a 2D layer
// (footage, kinetic type, particles) and a finishing pass in a shader (shake, zoom, colour split, blur, bloom, flash).
// Everything is a pure function of the frame number, so frames can be rendered in any order and in parallel.
import * as THREE from '/node_modules/three/build/three.module.js';

export { THREE };
export const W = 1080;
export const H = 1920;
export const FPS = 60;
export const BEAT = 21; // frames: 171.43 BPM
export const BAR = 84;

// ───────────────────────────── maths ─────────────────────────────
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const prog = (f, a, b) => clamp((f - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const ease = {
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outCubic: (t) => 1 - (1 - t) ** 3,
  outQuint: (t) => 1 - (1 - t) ** 5,
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inCubic: (t) => t * t * t,
  inQuad: (t) => t * t,
  inExpo: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2,
};
export const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth 1D noise in −1…1. */
export function noise(x, seed = 0) {
  const i = Math.floor(x);
  const t = x - i;
  const a = hash(i + seed * 57.3) * 2 - 1;
  const b = hash(i + 1 + seed * 57.3) * 2 - 1;
  return lerp(a, b, t * t * (3 - 2 * t));
}
/** An impulse that starts at frame f0 and dies away (tau in frames). */
export const hit = (f, f0, tau) => (f < f0 ? 0 : Math.exp(-(f - f0) / tau));

// ───────────────────────────── pictures ─────────────────────────────
const pictures = new Map();
export function img(url) {
  let p = pictures.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`Nie ma obrazu: ${url}`));
      i.src = url;
    });
    pictures.set(url, p);
    if (pictures.size > 48) pictures.delete(pictures.keys().next().value);
  } else {
    pictures.delete(url);
    pictures.set(url, p);
  }
  return p;
}
export const canvas = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export async function fonts() {
  const ext = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';
  const latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  for (const weight of [700, 800, 900]) {
    for (const [set, range] of [['latin-ext', ext], ['latin', latin]]) {
      const face = new FontFace('Montserrat', `url(/assets/fonts/montserrat-${set}-${weight}-normal.woff2)`, { weight: String(weight), unicodeRange: range });
      document.fonts.add(await face.load());
    }
  }
  await document.fonts.ready;
}

// ───────────────────────────── the 2D layer ─────────────────────────────
/** Draws a picture so it covers the frame (like object-fit: cover), zoomed around (cx, cy) and moved by dx, dy. */
export function cover(ctx, image, { scale = 1, cx = 0.5, cy = 0.5, dx = 0, dy = 0, alpha = 1, w = W, h = H } = {}) {
  const iw = image.width;
  const ih = image.height;
  const s = Math.max(w / iw, h / ih) * scale;
  const dw = iw * s;
  const dh = ih * s;
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, (w - dw) * cx + dx, (h - dh) * cy + dy, dw, dh);
  ctx.globalAlpha = 1;
}

const small = canvas(W / 8, H / 8);
const small2 = canvas(W / 16, H / 16);
/** A cheap, wide blur of a picture (for backgrounds out of focus): returns a small canvas to draw stretched. */
export function soft(image, { scale = 1, cx = 0.5, cy = 0.5, strong = true } = {}) {
  const a = small.getContext('2d');
  a.imageSmoothingQuality = 'high';
  a.filter = 'blur(3px)';
  cover(a, image, { scale, cx, cy, w: small.width, h: small.height });
  a.filter = 'none';
  if (!strong) return small;
  const b = small2.getContext('2d');
  b.imageSmoothingQuality = 'high';
  b.filter = 'blur(2px)';
  b.drawImage(small, 0, 0, small2.width, small2.height);
  b.filter = 'none';
  return small2;
}

/**
 * Kinetic type: Montserrat 900 with a thick dark outline and a hard drop shadow.
 * opts: size, fill (colour or [top, bottom] gradient), stroke, lineWidth, shadow, align, maxWidth (shrinks to fit),
 * scale / rot / skew (around the anchor), alpha, spacing (letter spacing in em), weight.
 */
export function type(ctx, str, x, y, opts = {}) {
  const { fill = '#fff', stroke = '#120b06', shadow = 'rgba(0,0,0,.55)', align = 'center', maxWidth = 0, scale = 1, scaleX = 1, rot = 0, skew = 0, alpha = 1, spacing = 0, weight = 900, glow = null, baseline = 'alphabetic' } = opts;
  let size = opts.size ?? 120;
  ctx.save();
  ctx.font = `${weight} ${size}px Montserrat`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing * size}px`;
  if (maxWidth) {
    const w = ctx.measureText(str).width;
    if (w > maxWidth) {
      size *= maxWidth / w;
      ctx.font = `${weight} ${size}px Montserrat`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing * size}px`;
    }
  }
  const lw = opts.lineWidth ?? size * 0.14;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.transform(1, 0, Math.tan(skew), 1, 0, 0);
  ctx.scale(scale * scaleX, scale);
  ctx.globalAlpha = alpha;
  const sx = spacing * size * 0.5; // letter spacing adds a gap after the last letter too – keep the word centred
  const ox = align === 'center' ? sx : 0;
  if (shadow && lw > 0) {
    ctx.strokeStyle = shadow;
    ctx.fillStyle = shadow;
    ctx.lineWidth = lw;
    ctx.strokeText(str, ox + size * 0.035, size * 0.075);
  }
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = size * 0.35;
  }
  if (lw > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.strokeText(str, ox, 0);
  }
  ctx.shadowBlur = 0;
  if (Array.isArray(fill)) {
    const g = ctx.createLinearGradient(0, -size * 0.74, 0, size * 0.04);
    fill.forEach((c, i) => g.addColorStop(i / (fill.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = fill;
  ctx.fillText(str, ox, 0);
  const width = ctx.measureText(str).width;
  ctx.restore();
  return { size, width };
}

/** A word that slams in at frame f0: big → its size in a few frames, with ghosts of the way it came. */
export function slam(ctx, str, x, y, f, f0, opts = {}) {
  const { frames = 6, from = 2.6, out = null, outFrames = 4, rotFrom = -0.06 } = opts;
  if (f < f0) return;
  const t = prog(f, f0, f0 + frames);
  const e = ease.outExpo(t);
  let s = lerp(from, 1, e) * (1 + 0.035 * Math.sin(Math.min(1, (f - f0) / 14) * Math.PI) * (f - f0 < 14 ? 1 : 0));
  let alpha = clamp((f - f0 + 1) / 2);
  if (out != null && f >= out - outFrames) {
    const o = prog(f, out - outFrames, out);
    alpha *= 1 - o;
    s *= 1 + 0.25 * o * o;
  }
  if (alpha <= 0) return;
  const rot = (opts.rot ?? 0) + rotFrom * (1 - e);
  if (t < 1) {
    for (let k = 3; k >= 1; k--) {
      const tk = clamp(t - k * 0.09);
      type(ctx, str, x, y, { ...opts, scale: (opts.scale ?? 1) * lerp(from, 1, ease.outExpo(tk)), rot, alpha: alpha * 0.16, shadow: null });
    }
  }
  return type(ctx, str, x, y, { ...opts, scale: (opts.scale ?? 1) * s, rot, alpha });
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Embers: warm sparks that rise with a sway. Stateless – every spark's place follows from the frame number. */
export function embers(ctx, f, { n = 46, seed = 1, speed = 1, alpha = 1, area = [0, 0, W, H], size = [2, 7], color = [255, 170, 70] } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const [ax, ay, aw, ah] = area;
  for (let i = 0; i < n; i++) {
    const r1 = hash(i * 3.1 + seed);
    const r2 = hash(i * 7.7 + seed * 1.3);
    const r3 = hash(i * 11.3 + seed * 2.1);
    const depth = 0.35 + r3 * 0.9;
    const life = 150 + r2 * 220;
    const tt = ((f * speed * depth + r1 * life * 7) % life) / life;
    const x = ax + ((r1 * 1.31 + i * 0.6180339) % 1) * aw + Math.sin(f * 0.02 * depth + i) * 34 * depth;
    const y = ay + ah * (1.06 - tt * 1.15);
    const s = lerp(size[0], size[1], r3 * r3) * depth;
    const a = alpha * Math.sin(Math.PI * tt) * (0.45 + 0.55 * hash(i + Math.floor(f / 5) * 0.37 + seed));
    const g = ctx.createRadialGradient(x, y, 0, x, y, s * 3.2);
    g.addColorStop(0, `rgba(255,240,200,${a})`);
    g.addColorStop(0.25, `rgba(${color[0]},${color[1]},${color[2]},${a * 0.8})`);
    g.addColorStop(1, `rgba(${color[0]},${Math.round(color[1] * 0.6)},${Math.round(color[2] * 0.3)},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - s * 3.2, y - s * 3.2, s * 6.4, s * 6.4);
  }
  ctx.restore();
}

/** Sparks thrown from a hit at (x, y) at frame f0: fast streaks that fall and die. */
export function sparks(ctx, f, f0, x, y, { n = 70, seed = 3, power = 1, life = 34, color = '255,190,90', up = 0.4, spread = Math.PI * 2, dir = -Math.PI / 2 } = {}) {
  const t = f - f0;
  if (t < 0 || t > life * 1.3) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = dir + (hash(i * 1.7 + seed) - 0.5) * spread;
    const v = (14 + 46 * hash(i * 5.3 + seed) ** 1.6) * power;
    const lf = life * (0.45 + 0.75 * hash(i * 9.1 + seed));
    if (t > lf) continue;
    const drag = (tt) => (1 - Math.exp(-tt * 0.085)) / 0.085;
    const g = 0.42;
    const pos = (tt) => [x + Math.cos(a) * v * drag(tt), y + Math.sin(a) * v * drag(tt) - up * tt * 3 + g * tt * tt * 0.5];
    const [x1, y1] = pos(t);
    const [x0, y0] = pos(Math.max(0, t - 1.6));
    const al = (1 - t / lf) ** 0.7;
    ctx.strokeStyle = `rgba(${color},${al})`;
    ctx.lineWidth = (1.5 + 4.5 * hash(i * 2.9 + seed)) * (1 - 0.6 * t / lf);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,250,230,${al * 0.9})`;
    ctx.lineWidth *= 0.4;
    ctx.stroke();
  }
  ctx.restore();
}

/** Speed lines: thin streaks that rush out from a centre, new every frame. */
export function speedLines(ctx, f, { cx = W / 2, cy = H * 0.45, n = 46, alpha = 0.5, inner = 380, seed = 0, color = '255,255,255' } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const k = i + Math.floor(f / 2) * 131 + seed;
    const a = hash(k) * Math.PI * 2;
    const r0 = inner + hash(k * 1.7) * 520 + ((f % 2) * 60);
    const len = 160 + hash(k * 2.3) * 620;
    const wdt = 1.5 + hash(k * 3.1) * 5;
    const g = ctx.createLinearGradient(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
    g.addColorStop(0, `rgba(${color},0)`);
    g.addColorStop(0.5, `rgba(${color},${alpha * (0.3 + 0.7 * hash(k * 4.1))})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = wdt;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
    ctx.stroke();
  }
  ctx.restore();
}

export function vignette(ctx, strength = 0.6, color = '8,5,3') {
  const g = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.28, W / 2, H * 0.5, H * 0.78);
  g.addColorStop(0, `rgba(${color},0)`);
  g.addColorStop(1, `rgba(${color},${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// ───────────────────────────── the 3D layer ─────────────────────────────
export const c3d = canvas();
export const renderer = new THREE.WebGLRenderer({ canvas: c3d, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
export const scene = new THREE.Scene();
const FOV = 34;
export const CAM_D = H / 2 / Math.tan((FOV * Math.PI) / 360); // at z = 0 one unit is one pixel
export const camera = new THREE.PerspectiveCamera(FOV, W / H, 20, 30000);
camera.position.set(0, 0, CAM_D);

/** Screen pixels (x right, y down, from the top-left corner) → the 3D layer's units at z = 0. */
export const px = (x, y, z = 0) => new THREE.Vector3(x - W / 2, H / 2 - y, z);

// The voxel hammer of the logo: an I-shaped head (two 5×5 caps, a 3×3 middle) on a long handle with a dark grip.
const HEAD = { L: '#FFE596', O: '#FFA23A', o: '#F08A2C', D: '#D9561A', d: '#B8451A' };
const WOOD = { L: '#D59A62', O: '#C08049', D: '#86502C' };
const GRIP = { L: '#8A5532', O: '#6E4025', D: '#4A2A16' };
function hammerGeometry() {
  const vox = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const put = (x, y, z, part) => vox.set(key(x, y, z), { x, y, z, part });
  for (let x = -4; x <= 4; x++) {
    const r = Math.abs(x) >= 3 ? 2 : 1;
    for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) put(x, y, z, 0);
  }
  for (let y = -2; y >= -14; y--) put(0, y, 0, y <= -11 ? 2 : 1);
  const pos = [];
  const nor = [];
  const uvs = [];
  const col = [];
  const idx = [];
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const shade = (part, n) => {
    const P = part === 0 ? HEAD : part === 1 ? WOOD : GRIP;
    if (part === 0) return n[1] > 0 ? P.L : n[1] < 0 ? P.d : n[0] > 0 ? P.D : n[0] < 0 ? P.o : n[2] > 0 ? P.O : P.o;
    return n[1] > 0 || n[2] > 0 ? P.O : n[0] < 0 ? P.L : P.D;
  };
  const c = new THREE.Color();
  for (const v of vox.values()) {
    for (const [n, u, w] of faces) {
      if (vox.has(key(v.x + n[0], v.y + n[1], v.z + n[2]))) continue;
      const base = pos.length / 3;
      const thick = v.part === 0 ? 1 : 1.16; // the handle a little stouter than one voxel
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 1, 2].map((i) => (n[i] + a * u[i] + b * w[i]) * 0.5);
        const sx = v.part === 0 ? 1 : thick;
        pos.push(v.x + p[0] * sx, v.y + p[1], v.z + p[2] * sx);
        nor.push(...n);
        uvs.push((a + 1) / 2, (b + 1) / 2);
        c.set(shade(v.part, n));
        col.push(c.r, c.g, c.b);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
const hammerMaterial = new THREE.ShaderMaterial({
  uniforms: { uLight: { value: new THREE.Vector3(0.35, 0.8, 0.6).normalize() }, uHeat: { value: 0 }, uAlpha: { value: 1 }, uRim: { value: 0.5 }, uDeep: { value: 0 } },
  vertexShader: `
    attribute vec3 color;
    varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
    void main() {
      vColor = color; vUv = uv;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vView = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform vec3 uLight; uniform float uHeat; uniform float uAlpha; uniform float uRim; uniform float uDeep;
    varying vec3 vColor; varying vec3 vN; varying vec2 vUv; varying vec3 vView;
    void main() {
      vec3 n = normalize(vN);
      float d = max(dot(n, uLight), 0.0);
      float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      float seam = mix(0.72, 1.0, smoothstep(0.0, 0.07, edge));
      vec3 col = vColor * (0.80 - 0.50 * uDeep + (0.34 + 0.46 * uDeep) * d) * mix(seam, seam * seam, uDeep);
      vec3 h = normalize(uLight + vView);
      col += vec3(1.0, 0.93, 0.78) * pow(max(dot(n, h), 0.0), 26.0) * 0.38;
      float rim = pow(1.0 - max(dot(n, vView), 0.0), 2.6);
      col += vec3(1.0, 0.62, 0.22) * rim * uRim;
      col = mix(col, vec3(1.0, 0.92, 0.72), uHeat);
      gl_FragColor = vec4(col * uAlpha, uAlpha);
      #include <colorspace_fragment>
    }`,
  transparent: true,
});
export const hammer = new THREE.Group();
const hammerMesh = new THREE.Mesh(hammerGeometry(), hammerMaterial);
hammerMesh.position.y = 5; // the group's origin: a little below the head, about the hammer's middle
hammer.add(hammerMesh);
hammer.visible = false;
scene.add(hammer);
export const hammerLook = hammerMaterial.uniforms;
/** Places the hammer: position (3D units), Euler angles in degrees, size of one voxel in pixels. */
export function setHammer({ pos, rot = [0, 0, 0], voxel = 40, heat = 0, alpha = 1, pivot = 5, rim = 0.5, deep = 0 }) {
  hammer.visible = alpha > 0;
  hammer.position.copy(pos);
  hammer.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX');
  hammer.scale.setScalar(voxel);
  hammerMesh.position.y = pivot;
  hammerLook.uHeat.value = heat;
  hammerLook.uAlpha.value = alpha;
  hammerLook.uRim.value = rim;
  hammerLook.uDeep.value = deep; // 1 = stronger light and shadow on its sides (from TikTok #22 on)
}

// A floating window: a picture on a plane with round corners, a thin lit edge, a light sweep and a soft shadow.
export function makeWindow() {
  const group = new THREE.Group();
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.generateMipmaps = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uSize: { value: new THREE.Vector2(1, 1) }, uRadius: { value: 18 }, uSweep: { value: -1 }, uAlpha: { value: 1 }, uEdge: { value: new THREE.Color('#ffb060') }, uBright: { value: 1 }, uCrop: { value: new THREE.Vector4(0, 0, 1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform vec2 uSize; uniform float uRadius; uniform float uSweep; uniform float uAlpha; uniform vec3 uEdge; uniform float uBright; uniform vec4 uCrop;
      varying vec2 vUv;
      float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main() {
        vec2 p = (vUv - 0.5) * uSize;
        float d = box(p, uSize * 0.5, uRadius);
        float aa = fwidth(d) * 0.9;
        float a = 1.0 - smoothstep(-aa, aa, d);
        vec2 uv = uCrop.xy + vUv * uCrop.zw;
        vec3 col = texture2D(map, uv).rgb * uBright;
        float edge = smoothstep(-3.5, -1.0, d);
        col = mix(col, uEdge, edge * 0.75);
        float s = vUv.x * 0.8 + (1.0 - vUv.y) * 0.35;
        float band = exp(-pow((s - uSweep) / 0.04, 2.0));
        col += vec3(1.0, 0.9, 0.78) * band * 0.07;
        gl_FragColor = vec4(col * a * uAlpha, a * uAlpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  const shadowMat = new THREE.ShaderMaterial({
    uniforms: { uSize: { value: new THREE.Vector2(1, 1) }, uAlpha: { value: 0.6 }, uColor: { value: new THREE.Color('#000000') }, uSoft: { value: 0.16 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec2 uSize; uniform float uAlpha; uniform vec3 uColor; uniform float uSoft; varying vec2 vUv;
      void main() {
        vec2 p = abs(vUv - 0.5) * 2.0;
        float a = (1.0 - smoothstep(1.0 - uSoft * 2.2, 1.0, p.x)) * (1.0 - smoothstep(1.0 - uSoft * 2.2 * uSize.x / uSize.y, 1.0, p.y));
        gl_FragColor = vec4(uColor * a * uAlpha, a * uAlpha);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat.clone());
  glow.material.uniforms.uColor.value = new THREE.Color('#ff8a2a');
  glow.material.uniforms.uSoft.value = 0.42;
  glow.material.blending = THREE.AdditiveBlending;
  group.add(glow, shadow, plane);
  group.visible = false;
  scene.add(group);
  return {
    group,
    /** picture: an image; w/h: size in pixels; crop: [u, v, uw, vh] part of the picture to show. */
    set(picture, { w, h, pos, rot = [0, 0, 0], sweep = -1, alpha = 1, radius = 18, bright = 1, crop = [0, 0, 1, 1], glowAlpha = 0.3, glowColor = '#ff8a2a', shadowAlpha = 0.6 }) {
      if (tex.image !== picture) {
        if (tex.image && (tex.image.width !== picture.width || tex.image.height !== picture.height)) tex.dispose();
        tex.image = picture;
        tex.needsUpdate = true;
      }
      group.visible = alpha > 0;
      group.position.copy(pos);
      group.rotation.set(THREE.MathUtils.degToRad(rot[0]), THREE.MathUtils.degToRad(rot[1]), THREE.MathUtils.degToRad(rot[2]), 'ZYX');
      plane.scale.set(w, h, 1);
      mat.uniforms.uSize.value.set(w, h);
      mat.uniforms.uRadius.value = radius;
      mat.uniforms.uSweep.value = sweep;
      mat.uniforms.uAlpha.value = alpha;
      mat.uniforms.uBright.value = bright;
      mat.uniforms.uCrop.value.set(crop[0], 1 - crop[1] - crop[3], crop[2], crop[3]);
      shadow.scale.set(w * 1.22, h * 1.3, 1);
      shadow.position.set(0, -h * 0.07, -30);
      shadowMat.uniforms.uSize.value.set(w * 1.22, h * 1.3);
      shadowMat.uniforms.uAlpha.value = shadowAlpha * alpha;
      glow.scale.set(w * 1.7, h * 1.9, 1);
      glow.position.set(0, 0, -60);
      glow.material.uniforms.uSize.value.set(w * 1.7, h * 1.9);
      glow.material.uniforms.uAlpha.value = glowAlpha * alpha;
      glow.material.uniforms.uColor.value.set(glowColor);
    },
    hide() {
      group.visible = false;
    },
  };
}

// The glass: one mesh of shards that all lie flat as a pane until the hit, then fly apart (animated in the shader).
export function makeGlass({ impact = [W / 2, H * 0.42], seed = 7, rays = 15 } = {}) {
  const R = rng(seed);
  const [ix, iy] = impact;
  const angles = [];
  for (let i = 0; i < rays; i++) angles.push(((i + (R() - 0.5) * 0.7) / rays) * Math.PI * 2);
  const radii = [0, 70, 165, 290, 450, 660, 930, 1300, 1800, 2600];
  // a jittered polar grid of points
  const pt = (ai, ri) => {
    if (ri === 0) return [ix, iy];
    const a = angles[ai % rays] + (hash(ai * 7.1 + ri * 13.7 + seed) - 0.5) * (0.5 / rays) * Math.PI * 2;
    const r = radii[ri] * (0.82 + 0.36 * hash(ai * 3.3 + ri * 5.9 + seed));
    return [ix + Math.cos(a) * r, iy + Math.sin(a) * r];
  };
  const pos = [];
  const cen = [];
  const uv = [];
  const vel = [];
  const axis = [];
  const misc = [];
  const bary = [];
  const mask = [];
  /** One shard: triangles [[a, b, c, edgeMask], …] that move together (edgeMask: which edges are real break lines). */
  const shard = (tris) => {
    const pts = tris.flatMap((t) => t.slice(0, 3));
    const cx = pts.reduce((sum, q) => sum + q[0], 0) / pts.length;
    const cy = pts.reduce((sum, q) => sum + q[1], 0) / pts.length;
    if (cx < -300 || cx > W + 300 || cy < -300 || cy > H + 300) return;
    const dx = cx - ix;
    const dy = cy - iy;
    const dist = Math.hypot(dx, dy) + 1;
    const near = Math.exp(-dist / 520);
    const sp = 420 + 1900 * near + R() * 520;
    const dirx = dx / dist + (R() - 0.5) * 0.5;
    const diry = dy / dist + (R() - 0.5) * 0.5;
    const v = [dirx * sp, -diry * sp + 260 * R(), 420 + 2600 * near * (0.5 + R()) + 900 * R()];
    const ax = new THREE.Vector3(R() - 0.5, R() - 0.5, (R() - 0.5) * 0.5).normalize();
    const spin = (2.2 + 8 * R()) * (R() < 0.5 ? -1 : 1);
    const delay = dist / 11000 + R() * 0.01;
    const rnd = R();
    for (const [a, b, c, m] of tris) {
      const corners = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const q = corners[k];
        pos.push(q[0] - W / 2, H / 2 - q[1], 0);
        cen.push(cx - W / 2, H / 2 - cy, 0);
        uv.push(q[0] / W, 1 - q[1] / H);
        vel.push(...v);
        axis.push(ax.x, ax.y, ax.z);
        misc.push(spin, delay, rnd);
        bary.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
        mask.push(...m);
      }
    }
  };
  const ALL = [1, 1, 1];
  for (let ri = 0; ri < radii.length - 1; ri++) {
    for (let ai = 0; ai < rays; ai++) {
      const a = pt(ai, ri);
      const b = pt(ai + 1, ri);
      const c = pt(ai + 1, ri + 1);
      const d = pt(ai, ri + 1);
      const pick = hash(ai * 1.9 + ri * 4.3 + seed);
      if (ri === 0) shard([[a, d, c, ALL]]);
      else if (pick < 0.45) shard([[a, b, c, [1, 0, 1]], [a, c, d, [1, 1, 0]]]); // a four-cornered shard: the diagonal is no crack
      else if (pick < 0.75) {
        shard([[a, b, c, ALL]]);
        shard([[a, c, d, ALL]]);
      } else {
        shard([[a, b, d, ALL]]);
        shard([[b, c, d, ALL]]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCen', new THREE.Float32BufferAttribute(cen, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aVel', new THREE.Float32BufferAttribute(vel, 3));
  g.setAttribute('aAxis', new THREE.Float32BufferAttribute(axis, 3));
  g.setAttribute('aMisc', new THREE.Float32BufferAttribute(misc, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(bary, 3));
  g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 3));
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, uT: { value: -1 }, uCrack: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: `
      attribute vec3 aCen; attribute vec3 aVel; attribute vec3 aAxis; attribute vec3 aMisc; attribute vec3 aBary; attribute vec3 aMask;
      uniform float uT;
      varying vec2 vUv; varying vec3 vBary; varying vec3 vMask; varying float vLight; varying float vT; varying float vRnd; varying float vSince;
      vec3 rotate(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a)); }
      void main() {
        float t = max(0.0, uT - aMisc.y);
        vec3 local = position - aCen;
        float ang = aMisc.x * t;
        vec3 p = aCen + rotate(local, aAxis, ang) + aVel * (1.0 - exp(-t * 1.6)) / 1.6 + vec3(0.0, -1500.0 * t * t, 0.0);
        vec3 n = rotate(vec3(0.0, 0.0, 1.0), aAxis, ang);
        vLight = pow(abs(dot(n, normalize(vec3(0.3, 0.55, 0.78)))), 14.0);
        vUv = uv; vBary = aBary; vMask = aMask; vT = t; vRnd = aMisc.z; vSince = uT - aMisc.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uT; uniform float uCrack; uniform float uAlpha;
      varying vec2 vUv; varying vec3 vBary; varying vec3 vMask; varying float vLight; varying float vT; varying float vRnd; varying float vSince;
      void main() {
        vec3 col = texture2D(map, vUv).rgb;
        vec3 bb = mix(vec3(1.0), vBary, vMask);
        float e = min(bb.x, min(bb.y, bb.z));
        float w = fwidth(e);
        float rim = 1.0 - smoothstep(w * 0.5, w * 2.2, e);
        float broken = step(0.0, vSince);
        // the crack runs outwards from the hit: bright at the moment it arrives, then just the lit edge of the shard
        float fresh = broken * exp(-vT * 14.0);
        col = mix(col, vec3(0.92, 0.97, 1.0), rim * broken * (0.55 + 0.45 * fresh));
        col += vec3(1.0) * fresh * 0.22;
        col += vec3(1.0) * vLight * broken * (0.5 + 0.5 * vRnd);
        col *= 1.0 + 0.22 * broken * (vRnd - 0.3);
        float a = uAlpha * (1.0 - smoothstep(0.6, 1.1, vT));
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    /** picture: a canvas; t: seconds since the hit (negative = still whole); crack: 0…1 white crack lines. */
    set(picture, t, { crack = 0, alpha = 1 } = {}) {
      if (tex.image !== picture) {
        tex.image = picture;
        tex.needsUpdate = true;
      }
      mesh.visible = alpha > 0;
      mat.uniforms.uT.value = t;
      mat.uniforms.uCrack.value = crack;
      mat.uniforms.uAlpha.value = alpha;
    },
    refresh() {
      tex.needsUpdate = true;
    },
    hide() {
      mesh.visible = false;
    },
  };
}

const acc = canvas();
/**
 * Renders the 3D layer and draws it into the 2D picture. With `samples` > 1 and a `setup(dt)` function the layer is
 * rendered at several moments inside the frame (dt = 0…1 frame) and averaged: real motion blur for fast swings.
 */
export function draw3d(ctx, { samples = 1, setup = null, shutter = 0.6 } = {}) {
  if (samples <= 1 || !setup) {
    if (setup) setup(0);
    renderer.render(scene, camera);
    ctx.drawImage(c3d, 0, 0);
    return;
  }
  const a = acc.getContext('2d');
  a.clearRect(0, 0, W, H);
  a.globalCompositeOperation = 'lighter';
  a.globalAlpha = 1 / samples;
  for (let k = 0; k < samples; k++) {
    setup(((k + 0.5) / samples - 0.5) * shutter);
    renderer.render(scene, camera);
    a.drawImage(c3d, 0, 0);
  }
  a.globalAlpha = 1;
  ctx.drawImage(acc, 0, 0);
}
export function hideAll3d() {
  for (const o of scene.children) o.visible = false;
}

// ───────────────────────────── the finishing pass ─────────────────────────────
const out = document.getElementById('out');
const post = new THREE.WebGLRenderer({ canvas: out, alpha: false, antialias: false, preserveDrawingBuffer: true });
post.setPixelRatio(1);
post.setSize(W, H, false);
post.outputColorSpace = THREE.LinearSRGBColorSpace; // the picture is already display-ready: no conversion either way
export const comp = canvas();
const compTex = new THREE.CanvasTexture(comp);
compTex.colorSpace = THREE.NoColorSpace;
compTex.wrapS = compTex.wrapT = THREE.ClampToEdgeWrapping; // a whip smears the edge instead of showing a mirrored copy
compTex.minFilter = THREE.LinearMipmapLinearFilter;
compTex.generateMipmaps = true;
const postMat = new THREE.ShaderMaterial({
  uniforms: {
    tex: { value: compTex }, uShift: { value: new THREE.Vector2() }, uRot: { value: 0 }, uZoom: { value: 1 }, uSplit: { value: 0 }, uBlur: { value: new THREE.Vector2() },
    uRadial: { value: 0 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color('#ffffff') }, uVig: { value: 0.25 }, uGrain: { value: 0.016 }, uSeed: { value: 0 },
    uBloom: { value: 0.35 }, uSat: { value: 1 }, uContrast: { value: 1 }, uTaps: { value: 1 }, uCenter: { value: new THREE.Vector2(0.5, 0.55) }, uFade: { value: 1 }, uGlitch: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    uniform sampler2D tex; uniform vec2 uShift; uniform float uRot; uniform float uZoom; uniform float uSplit; uniform vec2 uBlur; uniform float uRadial;
    uniform float uFlash; uniform vec3 uFlashColor; uniform float uVig; uniform float uGrain; uniform float uSeed; uniform float uBloom; uniform float uSat; uniform float uContrast;
    uniform int uTaps; uniform vec2 uCenter; uniform float uFade; uniform float uGlitch;
    varying vec2 vUv;
    const vec2 RES = vec2(${W}.0, ${H}.0);
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 pick(vec2 uv, vec2 dir) {
      // colour split: red and blue pulled apart along dir
      float r = texture2D(tex, uv + dir).r;
      float g = texture2D(tex, uv).g;
      float b = texture2D(tex, uv - dir).b;
      return vec3(r, g, b);
    }
    void main() {
      vec2 uv = vUv;
      if (uGlitch > 0.0) {
        float row = floor(uv.y * 38.0);
        float n = h21(vec2(row, floor(uSeed * 0.5)));
        uv.x += (n - 0.5) * step(0.62, n) * uGlitch * 0.16;
      }
      vec2 p = (uv - uCenter) * RES;
      float c = cos(uRot), s = sin(uRot);
      p = mat2(c, -s, s, c) * p / uZoom;
      uv = p / RES + uCenter - uShift / RES;
      vec2 fromC = uv - uCenter;
      vec2 split = fromC * uSplit * 2.0 / RES.x + vec2(uSplit * 0.3 / RES.x, 0.0);
      vec3 col = vec3(0.0);
      float total = 0.0;
      for (int i = 0; i < 16; i++) {
        if (i >= uTaps) break;
        float k = uTaps > 1 ? (float(i) + h21(vUv * RES + uSeed) - 0.5) / float(uTaps - 1) - 0.5 : 0.0;
        vec2 o = uBlur / RES * k + fromC * uRadial * k;
        col += pick(uv + o, split);
        total += 1.0;
      }
      col /= total;
      // bloom from the picture's own blurred copies (mip levels)
      vec3 glow = texture2D(tex, uv, 4.5).rgb * 0.6 + texture2D(tex, uv, 6.0).rgb * 0.4;
      glow = max(glow - 0.42, 0.0) * 1.7;
      col += glow * glow * uBloom * 2.2 + glow * uBloom * 0.35;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      float v = distance(vUv, vec2(0.5, 0.47));
      col *= 1.0 - uVig * smoothstep(0.32, 0.86, v);
      col += (h21(vUv * RES + uSeed * 7.0) - 0.5) * uGrain;
      col = mix(col, uFlashColor, clamp(uFlash, 0.0, 1.0));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0) * uFade, 1.0);
    }`,
  depthTest: false,
});
const postScene = new THREE.Scene();
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export const POST0 = { shift: [0, 0], rot: 0, zoom: 1, split: 0, blur: [0, 0], radial: 0, flash: 0, flashColor: '#ffffff', vig: 0.25, grain: 0.016, bloom: 0.35, sat: 1, contrast: 1, fade: 1, glitch: 0, center: [0.5, 0.55] };
/** Finishes the frame: the 2D picture → the visible canvas through the shader. */
export function finish(f, p) {
  const u = postMat.uniforms;
  compTex.needsUpdate = true;
  u.uShift.value.set(p.shift[0], -p.shift[1]);
  u.uRot.value = p.rot;
  u.uZoom.value = p.zoom;
  u.uSplit.value = p.split;
  u.uBlur.value.set(p.blur[0], -p.blur[1]);
  u.uRadial.value = p.radial;
  u.uFlash.value = p.flash;
  u.uFlashColor.value.set(p.flashColor);
  u.uVig.value = p.vig;
  u.uGrain.value = p.grain;
  u.uSeed.value = f;
  u.uBloom.value = p.bloom;
  u.uSat.value = p.sat;
  u.uContrast.value = p.contrast;
  u.uFade.value = p.fade;
  u.uGlitch.value = p.glitch;
  u.uCenter.value.set(p.center[0], 1 - p.center[1]);
  const moving = Math.hypot(p.blur[0], p.blur[1]) + Math.abs(p.radial) * 900;
  u.uTaps.value = moving < 2 ? 1 : moving < 40 ? 8 : 14;
  post.render(postScene, postCam);
}
