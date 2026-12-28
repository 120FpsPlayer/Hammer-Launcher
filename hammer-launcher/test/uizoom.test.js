'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { uiZoom, keepZoom, startSize, LEAST } = require('../src/main/uizoom');

test('the usual windows stay as they are, a big one grows – by the smaller side, never more than twice', () => {
  for (const [w, h] of [[1040, 660], [1240, 780], [1366, 768], [1600, 900], [1680, 940], [2560, 900], [1000, 2000]]) assert.equal(uiZoom(w, h), 1, `${w}×${h}`);
  assert.equal(uiZoom(1920, 1040), 1.1);
  assert.equal(uiZoom(2560, 1400), 1.45);
  assert.equal(uiZoom(3440, 1400), 1.45, 'a wide screen: by its height');
  assert.equal(uiZoom(3840, 2100), 2);
  assert.equal(uiZoom(7680, 4300), 2);
  for (const bad of [NaN, undefined, 0, -5]) assert.equal(uiZoom(bad, 900), 1);
  // what is left for the page is never smaller than the size the interface was drawn for
  for (let w = 1040; w < 4000; w += 37) for (let h = 660; h < 2200; h += 41) { const k = uiZoom(w, h); if (k > 1 && k < 2) assert.ok(w / k >= 1680 - 1 && h / k >= 940 - 1, `${w}×${h} at ${k}`); }
});

test('the window opens whole on a small laptop and roomy on a bigger screen', () => {
  assert.deepEqual(startSize({ width: 1920, height: 1032 }), { width: 1360, height: 820 });
  assert.deepEqual(startSize({ width: 1366, height: 728 }), { width: 1342, height: 704 }, 'a 1366×768 screen with the taskbar');
  assert.deepEqual(startSize({ width: 1280, height: 672 }), { width: 1256, height: 660 }, 'never under the window\'s minimum');
  assert.deepEqual(startSize({ width: 800, height: 560 }), LEAST);
  assert.deepEqual(startSize(null), { width: 1360, height: 820 });
  const main = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, new RegExp(`minWidth: ${LEAST.width},\\s+minHeight: ${LEAST.height},`), 'the same minimum as the window has');
});

test('the zoom follows the window: maximised, back again, a new page; not touched when it is right or the window is gone', () => {
  const win = new EventEmitter();
  let size = [1240, 780];
  let zoom = 1;
  const set = [];
  Object.assign(win, { getContentSize: () => size, isDestroyed: () => gone, isMinimized: () => false, webContents: Object.assign(new EventEmitter(), { getZoomFactor: () => zoom, setZoomFactor: (k) => (set.push(k), (zoom = k)) }) });
  let gone = false;
  keepZoom(win)();
  assert.deepEqual(set, [], 'nothing to do in the usual window');
  size = [2560, 1400];
  win.emit('maximize');
  win.emit('resize');
  assert.deepEqual(set, [1.45], 'once');
  zoom = 1; // (the page was loaded again)
  win.webContents.emit('did-finish-load');
  assert.deepEqual(set, [1.45, 1.45]);
  size = [1240, 780];
  win.emit('unmaximize');
  assert.equal(zoom, 1);
  gone = true;
  size = [2560, 1400];
  win.emit('resize');
  assert.equal(zoom, 1);
});
