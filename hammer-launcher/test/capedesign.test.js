'use strict';

// Kreator peleryny (Hammer+): a designed cape is a code every Hammer Client draws the same pixels from.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const design = require('../src/renderer/js/capedesign');
const { sanitize, plusOnly } = require('../src/main/settings');
const { launcherFile } = require('../src/main/hammerclient');

const FIXTURE = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'test', 'resources', 'capedesign-fixture.json');
const MOD_DATA = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'capedesign.json');

test('the launcher draws exactly the pixels Hammer Client draws (the same fixture as CapeDesignTest.java)', () => {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  const codes = Object.keys(fixture.valid);
  assert.ok(codes.length >= 20);
  for (const code of codes) assert.equal(design.hash(design.pixels(code)), fixture.valid[code], code);
  for (const code of fixture.invalid) assert.equal(design.parse(code), null, code);
  // every pattern, emblem and trim is in the fixture at least once
  for (const p of design.DATA.patterns) assert.ok(codes.some((c) => c.startsWith(`${p.id}-`)), p.id);
  for (const e of design.DATA.emblems) assert.ok(codes.some((c) => c.split('-')[3] === e.id), e.id);
  for (const t of design.DATA.trims) assert.ok(codes.some((c) => c.endsWith(`-${t.id}`)), t.id);
});

test('the launcher has the same building blocks as the mod (both written by gen_capedesign.py)', () => {
  assert.deepEqual(design.DATA, JSON.parse(fs.readFileSync(MOD_DATA, 'utf8')));
  assert.ok(design.parse(design.DEFAULT));
});

test('codes: parse, format back, random ones are valid; the texture is the cape layout at 128×64', () => {
  const d = design.parse('stripes-1b2a4a-ffbd78-hammer-ffd166-gold');
  assert.deepEqual(d, { pattern: 'stripes', base: [0x1b, 0x2a, 0x4a], accent: [0xff, 0xbd, 0x78], emblem: 'hammer', emblemColor: [0xff, 0xd1, 0x66], trim: 'gold' });
  assert.equal(design.format(d), 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold');
  assert.equal(design.format({ ...d, base: '#AABBCC' }), 'stripes-aabbcc-ffbd78-hammer-ffd166-gold');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 200; k++) assert.ok(design.parse(design.random(rnd)));
  const px = design.pixels(d);
  assert.equal(px.length, 128 * 64 * 4);
  const alpha = (x, y) => px[(y * 128 + x) * 4 + 3];
  assert.equal(alpha(2, 2), 255, 'the outside');
  assert.equal(alpha(30, 20), 255, 'the inside');
  assert.equal(alpha(60, 10), 255, 'the elytra part');
  assert.equal(alpha(100, 50), 0, 'the rest stays clear');
  assert.equal(design.pixels('nope'), null);
  assert.equal(design.clean('nope'), '');
});

test('settings keep only a valid design; wearing it needs Hammer+; the game gets the code next to cape "design"', () => {
  assert.equal(sanitize({ capeDesign: 'stars-3b1f7a-ffd166-moon-ffd166-silver' }).capeDesign, 'stars-3b1f7a-ffd166-moon-ffd166-silver');
  assert.equal(sanitize({ capeDesign: 'stars-3b1f7a-ffd166-creeper-ffd166-silver' }).capeDesign, '');
  assert.equal(sanitize({ capeDesign: 42 }).capeDesign, '');
  assert.deepEqual(plusOnly(sanitize({}), sanitize({ hammerCape: 'design' })), ['Peleryny Hammer+']);
  const file = launcherFile({ cape: 'design', capeDesign: 'stars-3b1f7a-ffd166-moon-ffd166-silver' });
  assert.equal(file.cape, 'design');
  assert.equal(file.capeDesign, 'stars-3b1f7a-ffd166-moon-ffd166-silver');
  assert.equal(launcherFile({ cape: 'gold', capeDesign: 'stars-3b1f7a-ffd166-moon-ffd166-silver' }).capeDesign, undefined, 'only with cape "design"');
});
