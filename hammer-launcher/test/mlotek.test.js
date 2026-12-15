'use strict';

/* The młotek – our own currency sign instead of the system's hammer emoji (scripts/gen-mlotek.js): the written
   pictures are what the script draws (the launcher's and the website's copies alike), the colour font was built from
   this very drawing, and the interface uses them – the coin of the shop is a picture, and the font stands first in
   the font list, so a hammer emoji in any text is our coin. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const gen = require('../scripts/gen-mlotek');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('the coin\'s pictures are what scripts/gen-mlotek.js draws – in the launcher and on the website', () => {
  const files = gen.FILES();
  assert.equal(Object.keys(files).length, 5);
  for (const [file, text] of Object.entries(files)) {
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} exists (node scripts/gen-mlotek.js)`);
    // (a Windows checkout may hold the file with CRLF line ends)
    assert.ok(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === text, `${path.relative(ROOT, file)} is what the script draws (node scripts/gen-mlotek.js)`);
  }
});

test('the coin is the logo\'s own hammer on gold – nothing foreign in the picture', () => {
  const faces = gen.hammerFaces();
  assert.equal(faces.length, 133, 'every voxel face of the logo\'s hammer');
  const colours = new Set(faces.map((f) => f.fill));
  assert.deepEqual([...colours].sort(), ['#4a2a16', '#6e4025', '#86502c', '#c08049', '#d9561a', '#ffa23a', '#ffe596']);
  for (const small of [false, true]) {
    const svg = gen.coinSvg({ small });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100">/);
    assert.doesNotMatch(svg, /🔨|<text|<image|<script|href="(?!#)/, 'no emoji, no text, nothing loaded from outside');
    for (const c of colours) assert.ok(svg.includes(`fill="${c}"`), `${c} is in the ${small ? 'small' : 'detailed'} coin`);
    assert.ok(svg.length < 20 * 1024, 'a small file');
  }
  // the small coin has no thin lines: no milled edge, no sparks, faces without their darker edges
  assert.doesNotMatch(gen.coinSvg({ small: true }), /stroke-dasharray|<rect/);
  assert.match(gen.coinSvg(), /stroke-dasharray/);
});

test('the colour font was built from this drawing; both copies are the same file', () => {
  const lock = JSON.parse(fs.readFileSync(gen.FONT.lock, 'utf8'));
  assert.equal(gen.sha(gen.layersJson()), lock.drawing, 'the drawing changed – build the font again: python3 scripts/gen-mlotek-font.py');
  for (const copy of [gen.FONT.launcher, gen.FONT.web]) assert.equal(gen.sha(fs.readFileSync(copy)), lock.font, `${path.relative(ROOT, copy)} is the built font`);
  assert.equal(fs.readFileSync(gen.FONT.launcher).subarray(0, 4).toString('latin1'), 'wOF2');
  const layers = gen.flatLayers();
  assert.ok(layers.length >= 12 && layers.length <= 24, 'a handful of flat layers');
  for (const l of layers) {
    assert.match(l.color, /^#[0-9a-f]{6}$/);
    for (const c of l.contours) for (const [x, y] of c) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, 'inside the coin\'s box');
  }
});

test('the interface uses them: the shop\'s coin is the picture, a hammer emoji in any text is drawn by our font', () => {
  const css = read('src', 'renderer', 'styles.css');
  assert.match(css, /@font-face\{font-family:HammerMlotek;src:url\(assets\/fonts\/mlotek\.woff2\) format\("woff2"\);unicode-range:U\+1F528\}/);
  assert.match(css, /--font:HammerMlotek, Montserrat,/, 'first in the font list');
  assert.match(css, /\.hm\{[^}]*background:url\(assets\/mlotek-s\.svg\)/);
  assert.match(css, /\.hm\.lg\{[^}]*background-image:url\(assets\/mlotek\.svg\)/);
  assert.match(css, /\.hm\.xl\{[^}]*background-image:url\(assets\/mlotek\.svg\)/);
  const shop = read('src', 'renderer', 'views', 'shop.js');
  assert.match(shop, /const coin = \(cls = ''\) => h\(`span\.hm\$\{cls\}`, \{ 'aria-hidden': 'true' \}\);/, 'the coin is a picture, no emoji inside');
  assert.match(read('src', 'renderer', 'index.html'), /font-src 'self'/);
});
