'use strict';

/* Edytor zrzutów (src/main/gallery.js): the window reads a screenshot's bytes and saves the edited picture as a new PNG
   next to the original – never over it, never over another file, only real PNG data. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { readScreenshot, saveEdited, editedBase, listScreenshots } = require('../src/main/gallery');
const { tmpDir } = require('./helpers');

/** A real 2×2 PNG. */
function png() {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(body) : 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.from([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 255, 255, 255, 255]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function instanceWithShot(name = '2026-12-10_18.05.33.png') {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'screenshots'));
  fs.writeFileSync(path.join(dir, 'screenshots', name), png());
  return { id: 'inst', name: 'Instancja', dir };
}

test('editedBase: the original name with „-edytowany”, also for an edit of an edit', () => {
  assert.equal(editedBase('2026-12-10_18.05.33.png'), '2026-12-10_18.05.33-edytowany');
  assert.equal(editedBase('2026-12-10_18.05.33-edytowany.png'), '2026-12-10_18.05.33-edytowany');
  assert.equal(editedBase('shot-edytowany (3).jpg'), 'shot-edytowany');
});

test('readScreenshot: the bytes of a screenshot of that instance only', () => {
  const instance = instanceWithShot();
  assert.deepEqual(readScreenshot(instance, '2026-12-10_18.05.33.png'), png());
  assert.throws(() => readScreenshot(instance, '../../secret.png'), /Nieprawidłowy plik/);
  assert.throws(() => readScreenshot(instance, 'missing.png'), /Nie ma już tego zrzutu/);
});

test('saveEdited: a new file next to the original, never over anything, and it shows in Galeria', () => {
  const instance = instanceWithShot();
  const original = fs.readFileSync(path.join(instance.dir, 'screenshots', '2026-12-10_18.05.33.png'));
  const first = saveEdited(instance, '2026-12-10_18.05.33.png', new Uint8Array(png()));
  assert.equal(first.file, '2026-12-10_18.05.33-edytowany.png');
  assert.equal(first.instanceId, 'inst');
  assert.match(first.url, /^file:/);
  const second = saveEdited(instance, '2026-12-10_18.05.33.png', png());
  assert.equal(second.file, '2026-12-10_18.05.33-edytowany (2).png');
  const third = saveEdited(instance, first.file, png());
  assert.equal(third.file, '2026-12-10_18.05.33-edytowany (3).png', 'an edit of an edit stays one family of names');
  assert.deepEqual(fs.readFileSync(path.join(instance.dir, 'screenshots', '2026-12-10_18.05.33.png')), original, 'the original is untouched');
  const shots = listScreenshots(null, [instance]).map((s) => s.file).sort();
  assert.deepEqual(shots, ['2026-12-10_18.05.33-edytowany (2).png', '2026-12-10_18.05.33-edytowany (3).png', '2026-12-10_18.05.33-edytowany.png', '2026-12-10_18.05.33.png']);
});

test('saveEdited: only PNG data, only for a screenshot that is there', () => {
  const instance = instanceWithShot();
  assert.throws(() => saveEdited(instance, '2026-12-10_18.05.33.png', Buffer.from('GIF89a not a png at all, not at all, not at all, not at all, really')), /Nie udało się zapisać obrazka/);
  assert.throws(() => saveEdited(instance, '2026-12-10_18.05.33.png', 'a string'), /Nie udało się zapisać obrazka/);
  assert.throws(() => saveEdited(instance, '2026-12-10_18.05.33.png', Buffer.alloc(10)), /Nie udało się zapisać obrazka/);
  assert.throws(() => saveEdited(instance, 'gone.png', png()), /Nie ma już tego zrzutu/);
  assert.throws(() => saveEdited(instance, '../x.png', png()), /Nieprawidłowy plik/);
  assert.deepEqual(fs.readdirSync(path.join(instance.dir, 'screenshots')), ['2026-12-10_18.05.33.png']);
});

/* The window's crop steps (src/renderer/views/screenedit.js – plain functions, loaded here without a window). */
const crop = require('../src/renderer/views/screenedit.js');

test('crop: a shape fits the biggest crop of that shape in the middle; „Dowolny” is the whole picture', () => {
  assert.deepEqual(crop.fitAspect(1920, 1080, null), { x: 0, y: 0, w: 1920, h: 1080 });
  assert.deepEqual(crop.fitAspect(1920, 1080, crop.RATIOS['16:9']), { x: 0, y: 0, w: 1920, h: 1080 });
  assert.deepEqual(crop.fitAspect(1920, 1080, crop.RATIOS['1:1']), { x: 420, y: 0, w: 1080, h: 1080 });
  assert.deepEqual(crop.fitAspect(1920, 1080, crop.RATIOS['9:16']), { x: 656, y: 0, w: 608, h: 1080 });
  assert.deepEqual(crop.fitAspect(1080, 1920, crop.RATIOS['16:9']), { x: 0, y: 656, w: 1080, h: 608 });
});

test('crop: moving never leaves the picture', () => {
  const c = { x: 100, y: 100, w: 400, h: 300 };
  assert.deepEqual(crop.moveCrop(c, 50, -20, 1920, 1080), { x: 150, y: 80, w: 400, h: 300 });
  assert.deepEqual(crop.moveCrop(c, -500, -500, 1920, 1080), { x: 0, y: 0, w: 400, h: 300 });
  assert.deepEqual(crop.moveCrop(c, 5000, 5000, 1920, 1080), { x: 1520, y: 780, w: 400, h: 300 });
});

test('crop: a dragged corner – the opposite corner stays, the shape is kept, the picture and 32 px are the limits', () => {
  const W = 1920;
  const H = 1080;
  const c = { x: 200, y: 200, w: 800, h: 450 };
  // free: the bottom-right corner follows the pointer
  assert.deepEqual(crop.resizeCrop(c, 'se', { x: 1100, y: 700 }, W, H, null), { x: 200, y: 200, w: 900, h: 500 });
  // free: the top-left corner – the bottom-right one stays at (1000, 650)
  assert.deepEqual(crop.resizeCrop(c, 'nw', { x: 100, y: 50 }, W, H, null), { x: 100, y: 50, w: 900, h: 600 });
  // past the picture's edge: stops at the edge
  assert.deepEqual(crop.resizeCrop(c, 'se', { x: 5000, y: 5000 }, W, H, null), { x: 200, y: 200, w: 1720, h: 880 });
  // dragged across the opposite corner: never smaller than 32 px, never flipped
  assert.deepEqual(crop.resizeCrop(c, 'se', { x: 0, y: 0 }, W, H, null), { x: 200, y: 200, w: 32, h: 32 });
  // 16:9 stays 16:9, also when only one direction moves, and stops where the picture ends
  const wide = crop.resizeCrop(c, 'se', { x: 1400, y: 650 }, W, H, 16 / 9);
  assert.equal(wide.x, 200);
  assert.equal(wide.y, 200);
  assert.ok(Math.abs(wide.w / wide.h - 16 / 9) < 0.01, JSON.stringify(wide));
  assert.equal(wide.w, 1200);
  const capped = crop.resizeCrop(c, 'se', { x: 5000, y: 5000 }, W, H, 16 / 9);
  assert.ok(capped.x + capped.w <= W && capped.y + capped.h <= H, JSON.stringify(capped));
  assert.ok(Math.abs(capped.w / capped.h - 16 / 9) < 0.01, JSON.stringify(capped));
  const square = crop.resizeCrop({ x: 500, y: 300, w: 400, h: 400 }, 'ne', { x: 1000, y: 100 }, W, H, 1);
  assert.equal(square.w, square.h);
  assert.equal(square.x, 500);
  assert.equal(square.y + square.h, 700, 'the bottom-left corner stays');
});

test('caption: words wrapped to the width, a long word keeps a line of its own', () => {
  const measure = (s) => s.length * 10;
  assert.deepEqual(crop.wrapText('Moja baza na wyspie', 100, measure), ['Moja baza', 'na wyspie']);
  assert.deepEqual(crop.wrapText('Superdługiesłowo tu', 100, measure), ['Superdługiesłowo', 'tu']);
  assert.deepEqual(crop.wrapText('  dwie\nlinie  ', 500, measure), ['dwie', 'linie']);
  assert.deepEqual(crop.wrapText('', 100, measure), []);
});
