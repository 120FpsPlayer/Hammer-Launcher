'use strict';

/* js/figurefx.js: „Energia” and the jump ring live round the player's figure, and the entrances with the player's own skin in
   them – without a browser: the live layer draws into a list of corners here. How it looks on the page: renderer-wardrobe.test.js. */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const ENTRANCES = path.join(ROOT, 'src', 'renderer', 'assets', 'entrances');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const MOD = path.join(ROOT, '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client');

/** The page's window, as far as the file needs one. */
function load() {
  const window = { HS: { h: () => ({}), bus: { on() {} }, state: {} } };
  const context = vm.createContext({ window, document: {}, ImageData: class { constructor(data) { this.data = data; } }, console });
  vm.runInContext(read('src', 'renderer', 'js', 'figurefx.js'), context);
  vm.runInContext(read('src', 'renderer', 'assets', 'entrances', 'figures.js'), context);
  return window;
}
const { HS, HS_ENTRANCES } = load();
/** Seen by the figure's own camera: a little from above, the figure turned a little (figure3d.js render). */
const seen = (yaw = 0.2, pitch = 0.115) => ({ right: [Math.cos(yaw), 0, Math.sin(yaw)], up: [-Math.sin(pitch) * Math.sin(yaw), -Math.cos(pitch), Math.sin(pitch) * Math.cos(yaw)] });
const bones = () => Object.fromEntries(['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg', 'root'].map((k) => [k, Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])]));
/** One frame: the corners [x, y, z, r, g, b, alpha] and the bones as they were moved. */
function frame(layer, ms, st = seen()) {
  const corners = [];
  const b = bones();
  let room = 0;
  const out = { room: (n) => (room = n), batch: (pic, way) => assert.equal(way, 'soft'), put: (x, y, z, u, v, nx, ny, nz, c) => corners.push([x, y, z, ...c]) };
  layer.leap(b, ms, st);
  layer.draw(out, ms, st);
  assert.ok(corners.length <= room * 6, `room for ${room} sides, ${corners.length / 6} drawn`);
  assert.ok(corners.every((c) => c.every(Number.isFinite)));
  assert.ok(corners.every((c) => c.slice(3).every((v) => v >= 0 && v <= 1)));
  return { corners, bones: b };
}
const energy = (style, more = {}) => ({ style, color: 0xffc83a, color2: 0xff5ca8, chroma: false, amount: 1, ...more });
const ring = (style, more = {}) => ({ style, color: 0x4fe3ff, color2: 0xffffff, chroma: false, size: 1, sparks: true, land: true, ...more });

test('„Energia”: every look is there from the first picture, more with a bigger amount, and never grows without end', () => {
  for (const [style, kinds, rings] of [['aura_orbs', [0, 2], 0], ['aura_rings', [0], 0], ['aura_circle', [1], 1], ['aura_flame', [0], 0]]) {
    const layer = HS.figureFx.layer();
    assert.equal(layer.set({ energy: energy(style), ring: null }), true);
    assert.equal(layer.set({ energy: energy(style), ring: null }), false, 'the same again changes nothing');
    const first = frame(layer, 640);
    const now = layer.debug();
    assert.ok(now.specks > 0 && first.corners.length > 0, style);
    assert.ok(now.rings >= rings && (rings || now.rings === 0), style);
    assert.ok(now.kinds.every((k) => kinds.includes(k)), `${style}: ${now.kinds}`);
    let most = 0;
    for (let ms = 640; ms < 40_640; ms += 33) {
      frame(layer, ms);
      most = Math.max(most, layer.debug().specks);
    }
    assert.ok(most < 60, `${style}: ${most} specks at once`);
    const double = HS.figureFx.layer();
    double.set({ energy: energy(style, { amount: 2 }), ring: null });
    let more = 0;
    for (let ms = 640; ms < 10_640; ms += 33) {
      frame(double, ms);
      more = Math.max(more, double.debug().specks);
    }
    assert.ok(more > most && more <= 192, `${style}: ${more} with twice as much, ${most} without`);
    assert.ok(layer.reach >= 17 && layer.reach <= 26, 'the canvas makes room for it');
  }
});

test('… in the picked colours; the rainbow changes them; a window that was away makes nothing jump', () => {
  const layer = HS.figureFx.layer();
  layer.set({ energy: energy('aura_circle', { color: 0x00ff00, color2: 0x0000ff }), ring: null });
  // (the ring of the first colour is mixed with white, the second one is itself)
  const { corners } = frame(layer, 640);
  assert.ok(corners.some(([, , , r, g, b, a]) => a > 0.2 && g === 1 && r < 0.5 && b < 0.5), 'the first colour');
  assert.ok(corners.some(([, , , r, g, b, a]) => a > 0.2 && b === 1 && r === 0 && g === 0), 'the second one');
  layer.set({ energy: energy('aura_flame', { chroma: true }), ring: null });
  const hues = new Set();
  for (let ms = 1000; ms < 6000; ms += 50) for (const c of frame(layer, ms).corners) if (c[6] > 0.2) hues.add(c.slice(3, 6).map((v) => Math.round(v * 4)).join());
  assert.ok(hues.size > 12, `${hues.size} shades`);
  const before = layer.debug().specks;
  frame(layer, 600_000);
  assert.ok(Math.abs(layer.debug().specks - before) < 14, 'a minute later only a tenth of a second has passed for it');
});

test('what lies on the ground keeps its place in the picture and is not drawn from its edge', () => {
  // (the figure's renderer leaves out sides whose depth changes much within one pixel: figure3d.js FRAG)
  const layer = HS.figureFx.layer();
  layer.set({ energy: energy('aura_circle'), ring: null });
  const st = seen(0, 0.115);
  const { corners } = frame(layer, 640, st);
  const F = [0, Math.sin(0.115), Math.cos(0.115)];
  const onScreen = ([x, y, z]) => {
    const [Y, Z] = [(y - 24) * Math.cos(0.115) - z * Math.sin(0.115), (y - 24) * F[1] + z * F[2]];
    return [x / (1 + Z / 215), Y / (1 + Z / 215), Z];
  };
  const laid = corners.slice(0, 28 * 6 * 2).map(onScreen); // (the two bands of the outer ring)
  const [wide, tall, deep] = [0, 1, 2].map((i) => Math.max(...laid.map((p) => Math.abs(p[i]))));
  assert.ok(wide > 9 && wide < 20, `${wide}`);
  assert.ok(Math.abs(tall / wide - Math.sin(0.115)) < 0.03, `an ellipse seen from ${tall / wide}`);
  assert.ok(deep < wide * 0.25, `${deep} deep`);
});

test('the jump ring: the figure hops at once and every three seconds, the ring spreads under it, a smaller one where it lands', () => {
  const layer = HS.figureFx.layer();
  layer.set({ energy: null, ring: ring('ring_double') });
  const jumps = [];
  let up = false;
  let rings = 0;
  let highest = 0;
  for (let ms = 1000; ms < 11_000; ms += 16) {
    const { bones: b } = frame(layer, ms);
    const height = -b.body[13];
    highest = Math.max(highest, height);
    if (height > 0 && !up) jumps.push(ms);
    if (height > 0) assert.ok(layer.leaping || height < 1, 'drawn often while it is in the air');
    up = height > 0;
    rings = Math.max(rings, layer.debug().rings);
  }
  assert.ok(jumps[0] < 1250, `at once: ${jumps[0]}`);
  assert.equal(jumps.length, 4);
  assert.ok(jumps.slice(1).every((t, i) => Math.abs(t - jumps[i] - 3000) < 40), `${jumps}`);
  assert.ok(highest > 5 && highest < 9, `a little jump: ${highest} pixels of the skin`);
  assert.ok(rings >= 1);
  // the size reaches further, and the canvas with it; without sparks there are none
  const big = HS.figureFx.layer();
  big.set({ energy: null, ring: ring('ring_shock', { size: 2, sparks: false }) });
  assert.ok(big.reach > layer.reach * 1.8 && big.rise > 5);
  for (let ms = 0; ms < 1500; ms += 16) (frame(big, ms), assert.equal(big.debug().specks, 0));
});

test('a very slow computer: the pictures come less often than a jump takes, and every jump is still seen', () => {
  const layer = HS.figureFx.layer();
  layer.set({ energy: null, ring: ring('ring_shock') });
  const seenAt = [];
  for (let ms = 1000; ms < 31_000; ms += 1300) {
    frame(layer, ms);
    if (layer.leaping) seenAt.push(ms);
  }
  assert.ok(seenAt.length >= 6, `a jump every four pictures or so: ${seenAt}`);
});

test('one still picture (less motion asked for): the effect is there, the figure in the air over its ring', () => {
  const layer = HS.figureFx.layer();
  layer.set({ energy: energy('aura_orbs'), ring: ring('ring_runes') });
  const st = { ...seen(), still: true };
  const a = frame(layer, 640, st);
  const b = frame(layer, 640, st);
  assert.ok(layer.debug().specks > 0 && layer.debug().rings === 1 && a.bones.body[13] < -4);
  assert.equal(a.corners.length, b.corners.length, 'drawn again it is the same');
});

test('the live effects are the game\'s: when their code there changes, js/figurefx.js has to follow', { skip: !fs.existsSync(MOD) }, () => {
  const part = (file, from, to) => {
    const text = fs.readFileSync(path.join(MOD, 'core', file), 'utf8');
    const at = text.indexOf(from);
    assert.ok(at > 0, `${file}: ${from}`);
    return text.slice(at, text.indexOf(to, at)).replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ');
  };
  const print = crypto.createHash('sha256').update([
    part('FxHub.java', 'private static void aura(', '/** The mood\'s own specks'),
    part('FxScenes.java', 'public static void jump(', '// ───────────── the dissolve'),
    part('Fx.java', 'private static void ringBurst(', '/** A thin line lying'),
  ].join('|')).digest('hex').slice(0, 16);
  assert.equal(print, 'e7a8e1532bea73e4', 'look what changed in FxHub.aura / FxScenes.jump / Fx.ringBurst, write it into js/figurefx.js (breathe, spread, drawRing), then put the new number here');
});

test('every entrance has its layers – small ones for the pictures, big ones for the live figure – and a place for the player', () => {
  const ids = JSON.parse(read('src', 'renderer', 'assets', 'styles', 'styles.json')).items.filter((i) => i.slot === 'entrance').map((i) => i.id);
  assert.deepEqual(Object.keys(HS_ENTRANCES.figures).sort(), [...ids].sort());
  const files = fs.readdirSync(ENTRANCES);
  assert.deepEqual(files.filter((f) => f.endsWith('.webp')).sort(), ids.flatMap((id) => ['-back', '-front', '-back-stage', '-front-stage'].map((n) => `${id}${n}.webp`)).sort());
  for (const [id, at] of Object.entries(HS_ENTRANCES.figures)) {
    assert.ok(at.x > 0.2 && at.x < 0.8 && at.y > 0.6 && at.y < 1 && at.h > 0.25 && at.h < 0.6, id);
    assert.ok(at.pitch > 0.05 && at.pitch < 0.5 && Math.abs(at.yaw) < 1 && /^#[0-9a-f]{6}$/.test(at.light), id);
  }
  assert.ok(HS_ENTRANCES.stage.wide > 4 && HS_ENTRANCES.stage.low > 0.5);
  // the robot's pictures are the website's (hammershop-bot/tools/render-things.js) – they are not installed with the launcher
  assert.deepEqual(files.filter((f) => f.endsWith('.png')).sort(), ids.map((id) => `${id}.png`).sort());
  assert.ok(JSON.parse(read('package.json')).build.files.includes('!src/renderer/assets/entrances/*.png'));
  for (const f of ['views/shop.js', 'views/skin.js', 'views/season.js', 'views/codegift.js', 'js/figurefx.js']) assert.doesNotMatch(read('src', 'renderer', ...f.split('/')), /entrances\/[^`'"]*\.png/, f);
});
