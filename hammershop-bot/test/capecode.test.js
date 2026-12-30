'use strict';

// Kreator peleryny: which design codes the website takes, and what Hammer Clients from before the capes of layers are told instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const capecode = require('../src/web/capecode');

const MOD = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(MOD, ...p), 'utf8'));
const first = read('main', 'resources', 'assets', 'hammerclient', 'capedesign.json');
const layered = read('main', 'resources', 'assets', 'hammerclient', 'capedesign2.json');

test('the lists and the numbers are Hammer Client\'s own (the generators write them)', () => {
  assert.deepEqual(capecode.FIRST, { patterns: first.patterns.map((p) => p.id), emblems: first.emblems.map((e) => e.id), trims: first.trims.map((t) => t.id) });
  assert.deepEqual(capecode.LAYERED, { patterns: layered.patterns.length, frames: layered.frames.length, shapes: layered.shapes.length, layers: layered.maxLayers });
  for (const [k, id] of Object.entries(capecode.PATTERN_LIKE)) assert.ok(layered.patterns[k] && capecode.FIRST.patterns.includes(id), `${k} ${id}`);
  // the signs are really the same thing: the place in the list is what the code says
  const like = Object.fromEntries(Object.entries(capecode.EMBLEM_LIKE).map(([k, id]) => [layered.shapes[k].id, id]));
  assert.deepEqual(like, { star: 'star', sparkle: 'star', star8: 'star', moon: 'moon', heart: 'heart', hammer: 'hammer', crown: 'crown', gem: 'diamond', bolt: 'bolt', skull: 'skull', flame: 'flame', sword: 'sword', swords: 'sword' });
});

test('every code the game draws is taken, every one it refuses is refused – both kinds', () => {
  for (const name of ['capedesign-fixture.json', 'capedesign2-fixture.json']) {
    const fixture = read('test', 'resources', name);
    assert.ok(Object.keys(fixture.valid).length >= 20);
    for (const code of Object.keys(fixture.valid)) assert.ok(capecode.valid(code), code);
    for (const code of fixture.invalid) assert.ok(!capecode.valid(code), `${name}: ${code}`);
  }
  for (const bad of [undefined, null, 42, {}, 'k2', 'x'.repeat(5000)]) assert.ok(!capecode.valid(bad));
  assert.equal(capecode.MAX_CODE, 360);
});

test('an older Hammer Client is told a design of the first kind that comes near', () => {
  const old = 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold';
  assert.equal(capecode.forOlder(old), old);
  const ready = Object.fromEntries(layered.ready.map((r) => [r.name, capecode.forOlder(r.code)]));
  assert.equal(ready['Kuźnia'], 'gradient-2a1810-e0402f-hammer-ffd166-gold', 'the hammer, not the little sparkles');
  assert.equal(ready['Pirat'], 'gradient-9c1b26-16110c-skull-f2ece4-none');
  for (const [name, code] of Object.entries(ready)) assert.ok(capecode.valid(code) && !code.startsWith('k2'), name);
  // whatever somebody makes, the older one can draw it
  for (const code of Object.keys(read('test', 'resources', 'capedesign2-fixture.json').valid)) assert.ok(capecode.valid(capecode.forOlder(code)) && !capecode.forOlder(code).startsWith('k2'), code);
});
