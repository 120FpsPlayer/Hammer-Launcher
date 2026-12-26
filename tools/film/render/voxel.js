// A block world for the talking films (#18 – #20): own pixel textures drawn here (nothing of the game's), blocks as instances,
// real shadows, players built on the 64×64 skin layout with joints, Hammer Bot with a living visor, voxel props from little
// pixel drawings. One unit = one block, y up, a player looks along +z. Drawn through the engine's renderer: V.render(ctx).
import * as E from '/render/engine.js';

const { THREE, W, H, clamp, lerp, hash, noise, ease } = E;
const T = THREE;

/* ───────────────────────────── textures ───────────────────────────── */
const tex = (c) => { const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; t.minFilter = T.NearestMipmapLinearFilter; t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true; t.anisotropy = 4; return t; };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** A 16×16 tile: fn(x, y, r) → '#rrggbb', a colour and a shade [hex, k], or null (nothing there). */
function tile(seed, fn, n = 16) {
  const c = E.canvas(n, n), x = c.getContext('2d'), d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const px = i % n, py = Math.floor(i / n), r = hash(px * 13.7 + py * 71.3 + seed * 9.1), v = fn(px, py, r);
    if (!v) continue;
    const [col, k] = Array.isArray(v) ? v : [v, 1], [a, b, g] = hex(col);
    d.data.set([clamp(a * k, 0, 255), clamp(b * k, 0, 255), clamp(g * k, 0, 255), 255], i * 4);
  }
  x.putImageData(d, 0, 0);
  return c;
}
const grain = (col, a = 0.16) => (x, y, r) => [col, 1 - a / 2 + a * r];
const GRASS = '#6fbf4a', DIRT = '#8a5f3c', STONE = '#8d8f96';
const TILES = {
  grassTop: tile(1, grain(GRASS, 0.3)),
  grassSide: tile(2, (x, y, r) => (y < 3 + Math.floor(hash(x * 3.3) * 3) ? [GRASS, 0.86 + 0.24 * r] : [DIRT, 0.82 + 0.3 * r])),
  dirt: tile(3, grain(DIRT, 0.3)),
  stone: tile(4, (x, y, r) => [STONE, 0.84 + 0.22 * r - (hash(Math.floor(x / 4) + 9 * Math.floor(y / 3)) > 0.75 ? 0.12 : 0)]),
  brick: tile(5, (x, y, r) => (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? ['#5d5f68', 0.9 + 0.1 * r] : ['#9a9ca6', 0.86 + 0.2 * r])),
  planks: tile(6, (x, y, r) => (y % 4 === 3 ? ['#6d4a28', 1] : ['#b98a52', 0.88 + 0.16 * hash(Math.floor(y / 4) * 7 + Math.floor(x / 5)) + 0.06 * r])),
  dark: tile(7, (x, y, r) => (y % 4 === 3 ? ['#2c1c12', 1] : ['#5a3a24', 0.86 + 0.2 * hash(Math.floor(y / 4) * 7 + Math.floor(x / 5)) + 0.06 * r])),
  log: tile(8, (x, y, r) => ['#6b4a2c', 0.72 + 0.4 * hash(x * 5.1) + 0.12 * r]),
  logTop: tile(9, (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 6.6 ? ['#6b4a2c', 1] : ['#c39a62', d % 2 > 1 ? 0.84 : 1 + 0.04 * r]; }),
  leaves: tile(10, (x, y, r) => ['#4c9a3a', 0.62 + 0.6 * r]),
  sand: tile(11, grain('#e6d6a0', 0.14)),
  gold: tile(12, (x, y, r) => (x === 0 || y === 0 ? '#fff0a8' : x === 15 || y === 15 ? '#c47a12' : ['#ffc23a', 0.92 + 0.12 * r + (x + y < 13 ? 0.1 : 0)])),
  iron: tile(13, (x, y, r) => (x === 0 || y === 0 ? '#ffffff' : x === 15 || y === 15 ? '#8b8f9c' : ['#d3d6de', 0.94 + 0.08 * r])),
  obsidian: tile(14, (x, y, r) => ['#241a35', 0.7 + 0.9 * (r > 0.82 ? 1 : r * 0.5)]),
  lamp: tile(15, (x, y, r) => ((x + y) % 5 === 0 ? '#fff6cf' : ['#ffcf6b', 0.9 + 0.2 * r])),
  glass: tile(16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? '#e8f7ff' : (x + y === 9 || x + y === 10) && x > 2 ? '#ffffff' : null)),
  books: tile(17, (x, y, r) => (y < 1 || y > 14 || y === 7 || y === 8 ? '#a87a46' : [['#b23a3a', '#3a6ab2', '#3aa06a', '#c9a23a', '#8a4ab2'][Math.floor(hash(Math.floor(x / 2) + 9 * (y > 7)) * 5)], x % 2 ? 0.8 : 1])),
  rack: tile(18, (x, y, r) => (x === 0 || x === 15 ? '#11131a' : y % 4 === 0 ? '#0c0e14' : (y % 4 === 2 && x > 10) ? (r > 0.4 ? '#4dff9a' : '#ffb347') : ['#2a2f3d', 0.9 + 0.2 * r])),
  snow: tile(19, grain('#f2f6ff', 0.06)),
};
const MATS = new Map();
function mat(name, o = {}) {
  const key = name + JSON.stringify(o);
  if (!MATS.has(key)) MATS.set(key, new T.MeshLambertMaterial({ map: tex(TILES[name]), ...(name === 'glass' ? { transparent: true, alphaTest: 0.1 } : {}), ...(name === 'lamp' ? { emissive: 0xffb347, emissiveIntensity: 0.9, emissiveMap: tex(TILES.lamp) } : {}), ...o }));
  return MATS.get(key);
}
const BLOCK = {
  grass: ['grassSide', 'grassSide', 'grassTop', 'dirt', 'grassSide', 'grassSide'], log: ['log', 'log', 'logTop', 'logTop', 'log', 'log'], books: ['books', 'books', 'planks', 'planks', 'books', 'books'],
};
const CUBE = new T.BoxGeometry(1, 1, 1);

/* ───────────────────────────── the scene ───────────────────────────── */
export const scene = new T.Scene();
export const camera = new T.PerspectiveCamera(42, W / H, 0.1, 400);
const hemi = new T.HemisphereLight(0xffffff, 0x445533, 1.1);
export const sun = new T.DirectionalLight(0xffffff, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
const rim = new T.DirectionalLight(0xffffff, 1); // from behind, no shadow: an edge of light round everybody
scene.add(hemi, sun, sun.target, rim, rim.target);
export const lamp = new T.PointLight(0xff9a3a, 0, 16, 1.6); // a light somebody carries, a fire, a glowing thing
scene.add(lamp);
const skyMat = new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, s: { value: new T.Vector3(0, 0.3, -1) }, g: { value: new T.Color() }, st: { value: 0 } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 d; uniform vec3 a, b, c, s, g; uniform float st;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    void main(){ vec3 n = normalize(d); float y = n.y; vec3 col = y > 0.0 ? mix(b, a, pow(clamp(y * 1.6, 0.0, 1.0), 0.7)) : mix(b, c, clamp(-y * 4.0, 0.0, 1.0));
      float k = max(dot(n, normalize(s)), 0.0); col += g * (pow(k, 6.0) * 0.55 + pow(k, 60.0) * 0.6 + smoothstep(0.9965, 0.9975, k) * 1.4);
      vec3 q = floor(n * 130.0); float r = h(q); if (st > 0.0 && r > 0.9965 && y > 0.02) col += vec3(1.0, 0.95, 0.85) * st * (r - 0.9965) * 285.0;
      gl_FragColor = vec4(col, 1.0); #include <colorspace_fragment>
    }`.replace('#include <colorspace_fragment>', '\n#include <colorspace_fragment>\n'),
});
const sky = new T.Mesh(new T.SphereGeometry(180, 32, 24), skyMat);
scene.add(sky);
export const MOODS = {
  day: { a: '#3f8fe8', b: '#bfe4ff', c: '#8fbf7a', g: '#fff2c4', s: [0.5, 0.75, 0.5], sun: ['#fff1d6', 2.05], hemi: ['#d6ecff', '#8a9a6a', 1.45], fog: ['#c4e4ff', 40, 130], st: 0, cloud: '#ffffff' },
  sunset: { a: '#5a3f9a', b: '#ff9d5c', c: '#7a4a5a', g: '#ffb45e', s: [-0.55, 0.22, -0.8], sun: ['#ffb070', 2.9], hemi: ['#e6b0e0', '#9a7060', 1.75], fog: ['#f0915e', 34, 125], st: 0.25, cloud: '#ffc7a8' },
  red: { a: '#3a0f1e', b: '#e0452e', c: '#4a1a1a', g: '#ff6a3a', s: [0.4, 0.2, -0.9], sun: ['#ff8a5a', 2.6], hemi: ['#ff9a8a', '#6a3030', 1.5], fog: ['#c2452e', 18, 95], st: 0.1, cloud: '#ff9a80' },
  night: { a: '#070a22', b: '#2a2f6a', c: '#0d1026', g: '#8fa4ff', s: [0.35, 0.5, -0.8], sun: ['#9fb2ff', 1.5], hemi: ['#8a98e8', '#2c305a', 1.5], fog: ['#1c2050', 26, 110], st: 1, cloud: '#4a5296' },
};
/** Light, sky and mist of a place; `dir` = where the light comes from (seen from the actors). */
export function mood(name, { dir = null, power = 1 } = {}) {
  const m = MOODS[name], u = skyMat.uniforms;
  u.a.value.set(m.a); u.b.value.set(m.b); u.c.value.set(m.c); u.g.value.set(m.g); u.s.value.set(...m.s); u.st.value = m.st;
  sun.color.set(m.sun[0]); sun.intensity = m.sun[1] * power; hemi.color.set(m.hemi[0]); hemi.groundColor.set(m.hemi[1]); hemi.intensity = m.hemi[2];
  sun.userData.dir = new T.Vector3(...(dir ?? (m.s[2] < 0 ? [m.s[0] * 1.2, 0.85, 0.75] : m.s))).normalize();
  rim.color.set(m.rim ?? m.sun[0]); rim.intensity = (m.rimK ?? 1.5) * power;
  scene.fog = new T.Fog(new T.Color(m.fog[0]), m.fog[1], m.fog[2]);
  cloudMat.color.set(m.cloud);
}
const cloudMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: true });

/** Blocks of a place: list of [x, y, z, name] → a group (one instanced mesh per kind). */
export function blocks(list, { shadow = true } = {}) {
  const g = new T.Group(), kinds = new Map(), m = new T.Matrix4(), c = new T.Color();
  for (const b of list) { if (!kinds.has(b[3])) kinds.set(b[3], []); kinds.get(b[3]).push(b); }
  for (const [name, all] of kinds) {
    const mesh = new T.InstancedMesh(CUBE, BLOCK[name] ? BLOCK[name].map((n) => mat(n)) : mat(name), all.length);
    all.forEach((b, i) => { mesh.setMatrixAt(i, m.makeTranslation(b[0], b[1], b[2])); mesh.setColorAt(i, c.setScalar(0.92 + 0.12 * hash(b[0] * 3.1 + b[2] * 7.7 + b[1]))); });
    mesh.castShadow = shadow && name !== 'glass'; mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
const tree = (x, y, z, h = 5) => { const out = []; for (let i = 0; i < h; i++) out.push([x, y + i, z, 'log']); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = 0; c < 4; c++) { const w = c > 1 ? 1 : 2; if (Math.abs(a) <= w && Math.abs(b) <= w && !(a === 0 && b === 0 && c < 2) && !(Math.abs(a) === w && Math.abs(b) === w && hash(a * 5 + b * 3 + c + x) > 0.5)) out.push([x + a, y + h - 2 + c, z + b, 'leaves']); } return out; };
const house = (x, y, z, w = 6, d = 5, h = 4, wall = 'planks') => {
  const out = [];
  for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) for (let c = 0; c < h; c++) {
    const e = a === 0 || a === w - 1 || b === 0 || b === d - 1; if (!e) continue;
    const corner = (a === 0 || a === w - 1) && (b === 0 || b === d - 1), front = b === d - 1;
    if (front && a === Math.floor(w / 2) && c < 2) continue;
    out.push([x + a, y + c, z + b, corner ? 'log' : c === 1 && ((front && a !== Math.floor(w / 2) && a % 2 === 1) || (!front && (a + b) % 3 === 1)) ? 'lamp' : wall]);
  }
  for (let r = 0; r <= Math.ceil(d / 2); r++) for (let a = -1; a <= w; a++) for (const b of [r - 1, d - r]) if (b >= -1 && b <= d) out.push([x + a, y + h + r - 0, z + b, 'dark']);
  return out;
};
/** The plain everything happens on: grass, a village behind, hills far away, a lake on one side. */
export function plain({ seed = 1, village = true, size = 28 } = {}) {
  const list = [], hgt = (x, z) => { const d = Math.max(0, -z - 35) + Math.max(0, Math.abs(x) - 17) * 0.7; return Math.floor(d * 0.42 + 3.2 * noise(x * 0.13, seed) * noise(z * 0.17, seed + 3) * Math.min(1, d / 5)); };
  for (let x = -size; x <= size; x++) for (let z = -size - 18; z <= 9; z++) {
    if (x > 9 && x < 20 && z > -13 && z < -4) continue; // the lake
    const h = Math.max(0, hgt(x, z));
    list.push([x, h - 0.5, z, h > 8 ? 'snow' : h > 5 ? 'stone' : 'grass']);
    for (let y = Math.max(0, Math.min(hgt(x + 1, z), hgt(x - 1, z), hgt(x, z + 1))); y < h; y++) list.push([x, y - 0.5, z, h > 5 ? 'stone' : 'dirt']);
  }
  for (let x = 9; x <= 20; x++) for (let z = -13; z <= -4; z++) list.push([x, -1.5, z, 'sand']);
  if (village) list.push(...house(-12, 0.5, -29, 7, 6, 3), ...house(-3, 0.5, -33, 6, 5, 4, 'brick'), ...house(6, 0.5, -30, 6, 5, 3), ...tree(-13, 0.5, -15), ...tree(-7, 0.5, -24, 5), ...tree(3, 0.5, -27, 4), ...tree(13, 0.5, -19, 5), ...tree(10, 0.5, -2, 5), ...tree(-11, 0.5, -5, 6));
  const g = blocks(list);
  const water = new T.Mesh(new T.PlaneGeometry(12, 10), new T.MeshLambertMaterial({ color: 0x3f8fe0, transparent: true, opacity: 0.82 })); water.rotation.x = -Math.PI / 2; water.position.set(14.5, -0.25, -8.5); g.add(water);
  // tufts and flowers
  const tufts = new T.InstancedMesh(new T.BoxGeometry(0.06, 0.2, 0.06), new T.MeshLambertMaterial({ color: 0xffffff }), 420), m = new T.Matrix4(), c = new T.Color();
  for (let i = 0; i < 420; i++) { const x = (hash(i * 1.7) - 0.5) * 30, z = -11 + hash(i * 3.9) * 19, k = hash(i * 9.1), s = 0.5 + 0.9 * hash(i * 5.5); tufts.setMatrixAt(i, m.makeTranslation(x, 0.1 * s, z).scale(new T.Vector3(1, s, 1))); tufts.setColorAt(i, c.set(k > 0.93 ? '#ff5a5a' : k > 0.88 ? '#ffd84a' : '#5cab3c')); }
  tufts.receiveShadow = true; g.add(tufts);
  const clouds = new T.InstancedMesh(CUBE, cloudMat, 60);
  for (let i = 0; i < 60; i++) { const cl = Math.floor(i / 6), x = (hash(cl * 3.3) - 0.5) * 120 + (hash(i) - 0.5) * 16, z = -50 - hash(cl * 7.1) * 45, y = 21 + hash(cl * 5.7) * 16; clouds.setMatrixAt(i, m.makeScale(6 + 7 * hash(i * 2.2), 1.3, 4 + 5 * hash(i * 4.4)).setPosition(x, y, z)); }
  g.add(clouds); g.userData.clouds = clouds;
  return g;
}

/* ───────────────────────────── players ───────────────────────────── */
const U = 0.9375 / 16;
function boxUV(geo, u, v, w, h, d) {
  const f = [[u + d + w, v + d, d, h], [u, v + d, d, h], [u + d, v, w, d], [u + d + w, v, w, d], [u + d, v + d, w, h], [u + 2 * d + w, v + d, w, h]], a = geo.attributes.uv;
  f.forEach(([x, y, a1, b1], i) => { const L = x / 64, R = (x + a1) / 64, Tp = 1 - y / 64, B = 1 - (y + b1) / 64; [[L, Tp], [R, Tp], [L, B], [R, B]].forEach(([p, q], k) => a.setXY(i * 4 + k, p, q)); });
  return geo;
}
const PARTS = [
  ['head', 8, 8, 8, [0, 0], [32, 0], [0, 24, 0], [0, 4, 0]], ['body', 8, 12, 4, [16, 16], [16, 32], [0, 12, 0], [0, 6, 0]],
  ['armR', 4, 12, 4, [40, 16], [40, 32], [-6, 22, 0], [0, -4, 0]], ['armL', 4, 12, 4, [32, 48], [48, 48], [6, 22, 0], [0, -4, 0]],
  ['legR', 4, 12, 4, [0, 16], [0, 32], [-2, 12, 0], [0, -6, 0]], ['legL', 4, 12, 4, [16, 48], [0, 48], [2, 12, 0], [0, -6, 0]],
];
export class Player {
  constructor(skin, { bot = false, scale = 1 } = {}) {
    this.root = new T.Group(); this.root.scale.setScalar(scale); this.j = {}; this.bot = bot;
    const map = tex(skin), base = new T.MeshLambertMaterial({ map }), over = new T.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.4, side: T.DoubleSide });
    this.hips = new T.Group(); this.hips.position.y = 12 * U; this.root.add(this.hips);
    for (const [name, w, h, d, uv, ov, pv, c] of PARTS) {
      const g = new T.Group(); g.position.set(pv[0] * U, (pv[1] - 12) * U, pv[2] * U);
      for (const [m, at, grow] of [[base, uv, 0], [over, ov, 0.55]]) {
        const b = new T.Mesh(boxUV(new T.BoxGeometry((w + grow) * U, (h + grow) * U, (d + grow) * U), at[0], at[1], w, h, d), m);
        b.position.set(c[0] * U, c[1] * U, c[2] * U); b.castShadow = true; b.receiveShadow = !grow; g.add(b);
      }
      this.j[name] = g;
      if (name.startsWith('leg')) this.root.add(g), g.position.y = 12 * U; else (name === 'body' ? this.hips : (this.chest ??= this.hips)).add(g);
    }
    this.mouthC = E.canvas(bot ? 48 : 16, bot ? 28 : 8); this.mouthT = tex(this.mouthC); this.mouthT.generateMipmaps = false; this.mouthT.minFilter = T.LinearFilter;
    const face = new T.Mesh(new T.PlaneGeometry((bot ? 6 : 4) * U, (bot ? 3.5 : 2) * U), bot ? new T.MeshBasicMaterial({ map: this.mouthT, transparent: true, toneMapped: false }) : new T.MeshLambertMaterial({ map: this.mouthT, transparent: true }));
    face.position.set(0, (bot ? 3.9 : 1.7) * U, 4.36 * U); if (!bot) face.position.z = 4.03 * U;
    this.j.head.add(face); this.face = face;
    scene.add(this.root); this.root.visible = false;
  }
  /** Where and how he stands: x, z, y (feet), turn (degrees, 0 = towards +z). */
  at(x, z, { y = 0, turn = 0, lean = 0, roll = 0, squash = 1 } = {}) { this.root.visible = true; this.root.position.set(x, y, z); this.root.rotation.set(lean * D, turn * D, roll * D, 'YXZ'); this.root.scale.y = this.root.scale.x * squash; return this; }
  /** Joint angles in degrees: { head: [x, y, z], armR: …, bend } – what is missing hangs straight. */
  pose(p = {}) { for (const n of ['head', 'armR', 'armL', 'legR', 'legL']) { const a = p[n] ?? [0, 0, 0]; this.j[n].rotation.set(a[0] * D, a[1] * D, (a[2] ?? 0) * D, 'YXZ'); } this.hips.rotation.set((p.bend ?? 0) * D, (p.twist ?? 0) * D, (p.sway ?? 0) * D); this.p = p; return this; }
  walk(t, k = 1, extra = {}) { const s = Math.sin(t) * 42 * k; return this.pose({ legR: [s, 0, 0], legL: [-s, 0, 0], armR: [-s * 0.9, 0, -3], armL: [s * 0.9, 0, 3], head: [2 * Math.sin(t * 2) * k, 3 * Math.sin(t), 0], ...extra }); }
  hide() { this.root.visible = false; }
  /** The face: eyes 'ok' | 'happy' | 'angry' | 'shock' | 'dead' | 'sad' | 'wink' | 'money' | 'heart' | 'closed' | 'no'; talk 0…1 = the mouth. */
  look(eyes = 'ok', talk = 0, { color = '#ffb65c', f = 0 } = {}) {
    const c = this.mouthC, x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
    if (!this.bot) { const h = Math.round(talk * 4); x.fillStyle = '#5a1f1a'; if (h) x.fillRect(4, 4 - Math.ceil(h / 2), 8, h + 1); if (h > 2) { x.fillStyle = '#fff'; x.fillRect(5, 4 - Math.ceil(h / 2), 6, 1); } this.mouthT.needsUpdate = true; return this; }
    x.fillStyle = '#070403'; x.beginPath(); x.roundRect(0, 0, 48, 28, 4); x.fill();
    const blink = eyes === 'ok' && (f % 170) < 5, C = { angry: '#ff5a2e', dead: '#ff5a5a', shock: '#fff0c8', happy: '#ffd36a', heart: '#ff6aa8', money: '#ffe14a', sad: '#8fc4ff', no: '#ff5a2e' }[eyes] ?? color;
    x.fillStyle = C; x.strokeStyle = C; x.lineWidth = 3; x.lineCap = 'square';
    const line = (...p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
    for (const [cx, side] of [[13, -1], [35, 1]]) {
      if (blink || eyes === 'closed') x.fillRect(cx - 5, 10, 10, 2);
      else if (eyes === 'happy') line([cx - 5, 13], [cx, 7], [cx + 5, 13]);
      else if (eyes === 'angry' || eyes === 'no') { x.beginPath(); x.moveTo(cx - 6, side < 0 ? 5 : 11); x.lineTo(cx + 6, side < 0 ? 11 : 5); x.lineTo(cx + 6, 15); x.lineTo(cx - 6, 15); x.fill(); }
      else if (eyes === 'shock') { x.fillRect(cx - 5, 3, 10, 13); x.fillStyle = '#070403'; x.fillRect(cx - 2, 7, 4, 5); x.fillStyle = C; }
      else if (eyes === 'dead') { line([cx - 4, 6], [cx + 4, 14]); line([cx + 4, 6], [cx - 4, 14]); }
      else if (eyes === 'sad') { x.beginPath(); x.moveTo(cx - 5, side < 0 ? 10 : 6); x.lineTo(cx + 5, side < 0 ? 6 : 10); x.lineTo(cx + 5, 15); x.lineTo(cx - 5, 15); x.fill(); }
      else if (eyes === 'wink' && side > 0) line([cx - 5, 12], [cx, 9], [cx + 5, 12]);
      else if (eyes === 'money') { x.font = '900 17px Montserrat'; x.textAlign = 'center'; x.fillText('zł', cx, 16); }
      else if (eyes === 'heart') { x.fillRect(cx - 5, 5, 4, 5); x.fillRect(cx + 1, 5, 4, 5); x.fillRect(cx - 5, 8, 10, 3); x.fillRect(cx - 3, 11, 6, 2); x.fillRect(cx - 1, 13, 2, 2); }
      else { x.fillRect(cx - 5, 5, 10, 10); x.fillStyle = '#fff3d6'; x.fillRect(cx - 5, 5, 4, 4); x.fillStyle = C; }
    }
    // the mouth is a line of sound
    x.fillStyle = C;
    for (let i = 0; i < 11; i++) { const e = 1 - Math.abs(i - 5) / 6.5, h = talk > 0.02 ? Math.max(1, Math.round(9 * talk * e * (0.35 + 0.65 * hash(i * 3.3 + Math.floor(f / 2) * 7.7)))) : 1; if (talk > 0.02 || Math.abs(i - 5) < (eyes === 'happy' || eyes === 'wink' ? 4 : 3)) x.fillRect(9 + i * 3, 21 - Math.floor(h / 2) + (talk <= 0.02 && (eyes === 'happy' || eyes === 'wink') ? -Math.round((Math.abs(i - 5) ** 2) / 8) + 1 : 0), 2, h); }
    this.mouthT.needsUpdate = true;
    return this;
  }
}
const D = Math.PI / 180;

/** A made-up player: own simple skins, no two alike. */
export function person(seed) {
  const c = E.canvas(64, 64), x = c.getContext('2d'), pick = (l, k) => l[Math.floor(hash(seed * 7.7 + k * 3.1) * l.length)];
  const skin = pick(['#f2c9a0', '#e0ac7c', '#c48a5a', '#8f5e3c', '#f7d8b8'], 1), hair = pick(['#2a1a12', '#5a3418', '#c98a3a', '#e8c86a', '#a83a2a', '#3a3a44', '#6a4ab0', '#2f8f8a'], 2), shirt = pick(['#e0483e', '#3f7fe0', '#38a86a', '#f0a52e', '#9a55e0', '#e85a9c', '#2fb7c4', '#f4f4f8', '#40434f'], 3), pants = pick(['#2f3f6a', '#3a3a44', '#6a4a30', '#2a5a4a'], 4), eye = pick(['#3a6ab2', '#3a8a4a', '#5a3a20', '#6a4ab0'], 5);
  const fill = (u, v, w, h, d, col, k = 0.1) => { for (let i = 0; i < 2 * (w + d); i++) for (let j = 0; j < h + d; j++) { if (j < d && (i < d || i >= d + 2 * w)) continue; x.fillStyle = shadeOf(col, 1 - k / 2 + k * hash(i * 3.7 + j * 9.1 + u + v)); x.fillRect(u + i, v + j, 1, 1); } };
  fill(0, 0, 8, 8, 8, skin); fill(16, 16, 8, 12, 4, shirt, 0.16); fill(40, 16, 4, 12, 4, skin); fill(32, 48, 4, 12, 4, skin); fill(0, 16, 4, 12, 4, pants, 0.16); fill(16, 48, 4, 12, 4, pants, 0.16);
  for (const [u, v] of [[40, 16], [32, 48]]) { x.fillStyle = shirt; x.fillRect(u, v + 4, 16, 5); x.fillRect(u + 4, v, 4, 4); }
  for (const [u, v] of [[0, 16], [16, 48]]) { x.fillStyle = '#e8e8ee'; x.fillRect(u, v + 14, 16, 2); }
  const cut = 2 + Math.floor(hash(seed * 5.3) * 2);
  x.fillStyle = hair; x.fillRect(8, 0, 8, 8); x.fillRect(0, 8, 32, cut); x.fillRect(24, 8, 8, 6); x.fillRect(0, 8, 3, 5); x.fillRect(21, 8, 3, 5); if (hash(seed * 2.9) > 0.5) x.fillRect(24, 8, 8, 8);
  x.fillStyle = '#fff'; x.fillRect(9, 12, 2, 1); x.fillRect(13, 12, 2, 1); x.fillStyle = eye; x.fillRect(10, 12, 1, 1); x.fillRect(13, 12, 1, 1); x.fillStyle = shadeOf(skin, 0.7); x.fillRect(11, 14, 2, 1);
  if (hash(seed * 11.1) > 0.6) { x.fillStyle = shadeOf(shirt, 0.6); x.fillRect(20, 26, 8, 2); }
  return c;
}
const shadeOf = (h, k) => { const [a, b, c] = hex(h); return `rgb(${clamp(a * k, 0, 255) | 0},${clamp(b * k, 0, 255) | 0},${clamp(c * k, 0, 255) | 0})`; };
export async function skinOf(url) { const i = await E.img(url), c = E.canvas(64, 64); c.getContext('2d').drawImage(i, 0, 0); return c; }

/* ───────────────────────────── things ───────────────────────────── */
/** A thing from a pixel drawing: rows of letters, a colour per letter; `deep` pixels thick; glow = it shines by itself. */
export function thing(rows, colors, { size = 0.1, deep = 1, glow = 0 } = {}) {
  const list = []; rows.forEach((r, y) => [...r].forEach((ch, x) => { if (colors[ch]) list.push([x - r.length / 2 + 0.5, rows.length / 2 - y - 0.5, ch]); }));
  const m = new T.InstancedMesh(CUBE, new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: glow }), list.length), q = new T.Matrix4(), c = new T.Color();
  if (glow) m.material.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;'); };
  list.forEach(([x, y, ch], i) => { m.setMatrixAt(i, q.makeScale(size, size, size * deep).setPosition(x * size, y * size, 0)); m.setColorAt(i, c.set(colors[ch])); });
  m.castShadow = true; m.receiveShadow = true; m.visible = false; scene.add(m);
  return m;
}
export const put = (o, x, y, z, { rx = 0, ry = 0, rz = 0, s = 1 } = {}) => { o.visible = s > 0.001; o.position.set(x, y, z); o.rotation.set(rx * D, ry * D, rz * D, 'YXZ'); o.scale.setScalar(Math.max(0.001, s)); return o; };
/** A flat picture standing in the world: draw(ctx, w, h) once, or again with .redraw(fn). w × h in blocks. */
export function board(w, h, draw, { res = 128, glow = 0.35, back = '#2b211a' } = {}) {
  const c = E.canvas(Math.round(w * res), Math.round(h * res)), t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  const g = new T.Group(), m = new T.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow });
  const box = new T.Mesh(new T.BoxGeometry(w + 0.16, h + 0.16, 0.18), new T.MeshLambertMaterial({ color: back })), f = new T.Mesh(new T.PlaneGeometry(w, h), m);
  f.position.z = 0.1; box.castShadow = true; g.add(box, f); g.visible = false; scene.add(g);
  g.redraw = (fn) => { const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height); fn(x, c.width, c.height); t.needsUpdate = true; }; g.redraw(draw);
  return g;
}
export const add = (o) => { scene.add(o); o.visible = false; return o; };
/** Flying cubes: a burst at time 0 of n pieces in these colours (t in frames). */
const burstMesh = new T.InstancedMesh(CUBE, new T.MeshLambertMaterial({ color: 0xffffff }), 700); burstMesh.castShadow = true; burstMesh.frustumCulled = false; scene.add(burstMesh);   // (three.js measures an instanced mesh once: empty then, never drawn again)
let burstN = 0;
export function burst(t, x, y, z, colors, { n = 90, power = 1, size = 0.16, seed = 1, life = 60, up = 1, floor = 0 } = {}) {
  if (t < 0 || t > life) return;
  const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), c = new T.Color();
  for (let i = 0; i < n && burstN < 700; i++) {
    const a = hash(i * 1.7 + seed) * 6.283, v = (0.03 + 0.14 * hash(i * 3.3 + seed)) * power, vy = (0.1 + 0.2 * hash(i * 5.9 + seed)) * power * up, s = size * (0.45 + 0.9 * hash(i * 2.1 + seed)) * clamp((life - t) / 14);
    let py = y + vy * t - 0.0062 * t * t; const ground = floor + s / 2; if (py < ground) py = ground;
    e.set(t * 0.2 * hash(i), t * 0.17 * hash(i * 2), 0); q.setFromEuler(e);
    m.compose(new T.Vector3(x + Math.cos(a) * v * t, py, z + Math.sin(a) * v * t), q, new T.Vector3(s, s, s));
    burstMesh.setMatrixAt(burstN, m); burstMesh.setColorAt(burstN, c.set(colors[i % colors.length])); burstN++;
  }
}
/** The logo's hammer as a thing of the world. */
export const bigHammer = () => thing(['.OOOOOOOOO.', '.LLOOOOODD.', '.OOOOOOODD.', '..DDDDDDD..', '....WW.....', '....WW.....', '....WW.....', '....WW.....', '....WW.....', '....KK.....', '....KK.....'], { O: '#ff9f3a', L: '#ffe08a', D: '#d9661a', W: '#9a6436', K: '#2b211a' }, { size: 0.11, deep: 3 });

/* ───────────────────────────── drawing ───────────────────────────── */
/** The camera: from, to, field of view, roll (degrees); shake = [strength, frame]. */
export function cam(from, to, { fov = 42, roll = 0, shake = 0, f = 0 } = {}) {
  const n = (s) => (shake ? noise(f * 0.8, s) * shake : 0);
  camera.position.set(from[0] + n(1), from[1] + n(2), from[2] + n(3)); camera.up.set(0, 1, 0); camera.lookAt(to[0] + n(4) * 0.5, to[1] + n(5) * 0.5, to[2]); camera.rotateZ(roll * D);
  camera.fov = fov; camera.updateProjectionMatrix();
}
export const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/** A point of the world on the picture → [x, y]. */
export function onScreen(x, y, z) { const v = new T.Vector3(x, y, z).project(camera); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; }
export function begin() { for (const o of scene.children) if (o.isGroup || (o.isInstancedMesh && o !== burstMesh)) o.visible = false; burstN = 0; lamp.intensity = 0; }
export function render(ctx, { center = [0, 1, 0] } = {}) {
  burstMesh.count = burstN; burstMesh.instanceMatrix.needsUpdate = true; if (burstMesh.instanceColor) burstMesh.instanceColor.needsUpdate = true;
  sky.position.copy(camera.position);
  sun.target.position.set(...center); sun.position.set(...center).addScaledVector(sun.userData.dir ?? new T.Vector3(0.5, 0.8, 0.5), 40); sun.target.updateMatrixWorld(); rim.target.position.set(...center); rim.position.set(center[0] + 6, center[1] + 9, center[2] - 14); rim.target.updateMatrixWorld();
  const r = E.renderer, keep = [r.shadowMap.enabled, r.toneMapping, r.toneMappingExposure];
  r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  r.render(scene, camera); ctx.drawImage(E.c3d, 0, 0);
  [r.shadowMap.enabled, r.toneMapping, r.toneMappingExposure] = keep;
}
