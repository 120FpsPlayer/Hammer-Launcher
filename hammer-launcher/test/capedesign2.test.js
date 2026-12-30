'use strict';

// Kreator peleryny 2: capes made of layers – the code, the drawing (the same pixels as Hammer Client's), and where the code goes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../src/renderer/js/capedesign2');
const first = require('../src/renderer/js/capedesign');
const { sanitize } = require('../src/main/settings');
const { launcherFile } = require('../src/main/hammerclient');

const MOD = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(MOD, ...p), 'utf8'));
const OLD = 'stars-3b1f7a-ffd166-moon-ffd166-silver';

test('the launcher draws exactly the pixels Hammer Client draws (the same fixture as CapeDesign2Test.java)', () => {
  assert.deepEqual(D.DATA, read('main', 'resources', 'assets', 'hammerclient', 'capedesign2.json'), 'one list for both (gen_capedesign2.py)');
  const fixture = read('test', 'resources', 'capedesign2-fixture.json');
  const codes = Object.keys(fixture.valid);
  assert.ok(codes.length >= 200);
  const seen = { patterns: new Set(), frames: new Set(), shapes: new Set() };
  for (const code of codes) {
    const d = D.parse(code);
    assert.equal(D.hash(D.pixels(d)), fixture.valid[code], code);
    assert.equal(D.format(d), code, 'and written back it is the same code');
    seen.patterns.add(`${d.pattern} ${d.size}`);
    seen.frames.add(`${d.frame} ${d.frameUnder}`);
    for (const l of d.layers) seen.shapes.add(l.shape);
  }
  assert.equal(seen.patterns.size, D.DATA.patterns.length * 5, 'every pattern in every size');
  assert.ok(seen.frames.size >= D.DATA.frames.length * 2 - 2);
  assert.equal(seen.shapes.size, D.DATA.shapes.length, 'every shape');
  for (const code of fixture.invalid) assert.equal(D.parse(code), null, code);
});

test('there is plenty to choose from, and every name is one of its own', () => {
  assert.ok(D.DATA.shapes.length >= 80 && D.DATA.patterns.length >= 30 && D.DATA.frames.length >= 12 && D.DATA.ready.length >= 12);
  for (const list of [D.DATA.shapes, D.DATA.patterns, D.DATA.frames, D.DATA.ready]) for (const key of ['name', 'nameEn']) assert.equal(new Set(list.map((x) => x[key])).size, list.length, key);
  for (const s of D.DATA.shapes) {
    assert.ok(D.DATA.groups.some((g) => g.id === s.group), s.id);
    const filled = D.maskOf(s.id).reduce((a, b) => a + b, 0);
    assert.ok(filled > 200 && filled <= 48 * 48, `${s.id}: ${filled}`);
  }
  for (const r of D.DATA.ready) assert.ok(D.parse(r.code)?.layers.length >= 1, r.name);
});

test('what the player may do with a layer stays inside what a code can say', () => {
  const d = { ...D.parse(D.DATA.ready[0].code), layers: [D.layer('star', { x: -900, y: 900, w: 1, h: 9999, r: -45, color: '#AABBCC' })] };
  const back = D.parse(D.format(d)).layers[0];
  assert.deepEqual([back.x, back.y, back.w, back.h, back.r, back.color], [-D.OFF, D.FH + D.OFF, D.MIN_SIZE, D.MAX_SIZE, 315, 'aabbcc']);
  d.layers = Array.from({ length: 40 }, () => D.layer('heart'));
  assert.equal(D.parse(D.format(d)).layers.length, D.MAX_LAYERS);
  assert.ok(D.format(d).length <= D.MAX_CODE);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 300; k++) assert.ok(D.parse(D.random(rnd)), 'a random one is a real one');
});

test('where a shape stands: the place, the mirror, the order and the trim over or under it', () => {
  const at = (d, x, y) => [...D.face(d).slice((y * D.FW + x) * 3, (y * D.FW + x) * 3 + 3)];
  const base = { pattern: 'solid', base: '000000', accent: '000000', size: 3, frame: 'none', frameUnder: false, frameColor: '00ff00', layers: [] };
  const red = D.layer('square', { x: 20, y: 40, w: 10, h: 10, color: 'ff0000', edge: 'none', relief: false });
  const isRed = (c) => c[0] > 200 && c[1] < 60;
  const one = { ...base, layers: [red] };
  assert.ok(isRed(at(one, 20, 40)) && !isRed(at(one, 59, 40)) && !isRed(at(one, 30, 40)));
  const both = { ...base, layers: [{ ...red, mirror: true }] };
  assert.ok(isRed(at(both, 20, 40)) && isRed(at(both, 59, 40)), 'the twin on the other side');
  const blue = { ...red, color: '0000ff' };
  assert.ok(isRed(at({ ...base, layers: [blue, red] }, 20, 40)), 'the last one lies on top');
  assert.ok(!isRed(at({ ...base, layers: [red, blue] }, 20, 40)));
  const edge = { ...red, x: 3, y: 60, w: 20 };
  assert.ok(!isRed(at({ ...base, frame: 'thick', layers: [edge] }, 2, 60)), 'the trim over the shapes');
  assert.ok(isRed(at({ ...base, frame: 'thick', frameUnder: true, layers: [edge] }, 2, 60)), 'the shapes over the trim');
  // what is under the mouse
  assert.deepEqual(D.hit(both, 20, 40), { at: 0, twin: false });
  assert.deepEqual(D.hit(both, 59, 40), { at: 0, twin: true });
  assert.deepEqual(D.hit(both, 40, 100), { at: -1, twin: false });
  // the designer keeps what lies under the layer being dragged: the picture is the same
  const many = D.parse(D.DATA.ready[2].code);
  for (const frameUnder of [false, true]) for (let k = 0; k <= many.layers.length; k++) assert.deepEqual(D.face({ ...many, frameUnder }, D.under({ ...many, frameUnder }, k), k), D.face({ ...many, frameUnder }));
});

test('a design of the first Kreator goes on working and opens as layers', () => {
  assert.ok(D.any.valid(OLD) && D.any.valid(D.DATA.ready[0].code) && !D.any.valid('stars') && !D.any.valid(null));
  assert.equal(D.any.clean(OLD), OLD, 'worn as it is until it is saved again');
  const d = D.any.parse(OLD);
  assert.deepEqual([d.pattern, d.base, d.frame, d.frameColor, d.layers.map((l) => [l.shape, l.color])], ['stars', '3b1f7a', 'classic', 'c3ccd6', [['moon', 'ffd166']]]);
  // every pattern, sign and trim it had has one here
  for (const p of first.DATA.patterns) assert.equal(D.any.parse(`${p.id}-000000-ffffff-none-ffffff-none`).pattern, p.id);
  for (const e of first.DATA.emblems) {
    const l = D.any.parse(`solid-000000-ffffff-${e.id}-ffffff-none`).layers;
    if (e.id === 'none') assert.equal(l.length, 0);
    else assert.ok(D.DATA.shapes.some((s) => s.id === l[0].shape), e.id);
  }
  for (const t of first.DATA.trims) assert.ok(D.parse(D.format(D.any.parse(`solid-000000-ffffff-none-ffffff-${t.id}`))));
});

test('the settings keep it and the game gets the whole code', () => {
  const long = D.format({ ...D.parse(D.DATA.ready[0].code), layers: Array.from({ length: D.MAX_LAYERS }, () => D.layer('dragon')) });
  assert.equal(long.length, 360);
  assert.equal(sanitize({ capeDesign: long }).capeDesign, long);
  assert.equal(sanitize({ capeDesign: `${long}x` }).capeDesign, '');
  assert.equal(launcherFile({ cape: 'design', capeDesign: long }).capeDesign, long);
  assert.equal(launcherFile({ cape: 'design', capeDesign: `${long}/../x` }).capeDesign, undefined);
});
