'use strict';
/**
 * Writes the fixture that keeps the launcher's and the game's Kreator peleryny equal (common/src/test/resources/capedesign2-fixture.json):
 *     node hammer-client/tools/capedesign2-fixture.js
 * Only after a change that is meant to be seen: every design saved so far then looks different.
 */
const fs = require('node:fs');
const path = require('node:path');
const D = require('../../hammer-launcher/src/renderer/js/capedesign2.js');

const { patterns, frames, shapes, ready } = D.DATA;
let seed = 20261230;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const int = (from, to) => from + Math.floor(rnd() * (to - from + 1));
const colour = () => int(0, 0xffffff).toString(16).padStart(6, '0');
const layer = (shape) => ({ shape, x: int(-30, 110), y: int(-30, 158), w: int(3, 120), h: int(3, 120), r: int(0, 359), color: colour(), fx: rnd() < 0.3, fy: rnd() < 0.3, mirror: rnd() < 0.3, edge: D.EDGES[int(0, 3)], fade: int(0, 3), relief: rnd() < 0.5 });
const codes = ready.map((r) => r.code);
// every pattern in every size, every frame, every shape
patterns.forEach((p, k) => {
  for (let size = 1; size <= 5; size++) codes.push(D.format({ pattern: p.id, base: colour(), accent: colour(), size, frame: frames[(k + size) % frames.length].id, frameUnder: k % 2 === 0, frameColor: colour(), layers: [] }));
});
for (let k = 0; k < shapes.length; k += 3) codes.push(D.format({ pattern: patterns[k % patterns.length].id, base: colour(), accent: colour(), size: 3, frame: frames[(k / 3) % frames.length].id, frameUnder: k % 2 === 0, frameColor: colour(), layers: shapes.slice(k, k + 3).map((s) => layer(s.id)) }));
codes.push(D.format({ pattern: 'solid', base: '101010', accent: 'ffffff', size: 1, frame: 'studs', frameColor: 'ffffff', layers: Array.from({ length: D.MAX_LAYERS }, () => layer(shapes[int(0, shapes.length - 1)].id)) }));
codes.push(D.format({ pattern: 'solid', base: '000000', accent: 'ffffff', size: 1, frame: 'none', frameColor: '000000', layers: [{ ...layer('square'), x: -40, y: -40, w: 240, h: 240, r: 45 }, { ...layer('circle'), x: 120, y: 168, w: 3, h: 3 }] }));

const good = ready[0].code;
const long = good.slice(0, 24) + '-0028280a0a00ffffff00'.repeat(17);
const invalid = [
  '', 'k2', good.toUpperCase(), `${good}-`, `${good} `, good.slice(0, -1), good.replace('k2', 'k3'),
  `k2zz${good.slice(4)}`, // no such pattern
  `${good.slice(0, 16)}0${good.slice(17)}`, `${good.slice(0, 16)}6${good.slice(17)}`, // the size
  `${good.slice(0, 17)}z${good.slice(18)}`, `${good.slice(0, 17)}c${good.slice(18)}`, `${good.slice(0, 17)}u${good.slice(18)}`, // no such frame
  `${good.slice(0, 24)}-zz28280a0a00ffffff00`, // no such shape
  `${good.slice(0, 24)}-0050280a0a00ffffff00`, `${good.slice(0, 24)}-0028zz0a0a00ffffff00`, // too far away
  `${good.slice(0, 24)}-002828020a00ffffff00`, `${good.slice(0, 24)}-00282806pa00ffffff00`.replace('06pa', '6p0a'), // too small, too big
  `${good.slice(0, 24)}-0028280a0aa0ffffff00`, // 360°
  `${good.slice(0, 24)}-0028280a0a00ffffff74`, // a look that is not there
  long,
];
for (const c of invalid) if (D.parse(c)) throw new Error(`valid after all: ${c}`);
const valid = {};
for (const c of codes) {
  if (D.format(D.parse(c)) !== c) throw new Error(c);
  valid[c] = D.hash(D.pixels(c));
}
fs.writeFileSync(path.join(__dirname, '../common/src/test/resources/capedesign2-fixture.json'), `${JSON.stringify({ about: 'Pixel hashes (FNV-1a over the RGBA bytes) of capes of layers – js/capedesign2.js (launcher) and CapeDesign2.java (mod) must both give these. Written by tools/capedesign2-fixture.js.', valid, invalid }, null, 1)}\n`);
console.log(Object.keys(valid).length, 'codes');
