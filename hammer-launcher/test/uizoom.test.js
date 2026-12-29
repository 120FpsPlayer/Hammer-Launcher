'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { uiZoom, keepZoom, startSize, leastSize, LEAST } = require('../src/main/uizoom');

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
  // a scaled small screen (1366×768 at 125 %, 1920×1080 at 175 %): the whole of it, never more
  assert.deepEqual(startSize({ width: 1093, height: 566 }), { width: 1069, height: 566 });
  assert.deepEqual([startSize({ width: 1097, height: 569 }).height, leastSize({ width: 1097, height: 569 })], [569, { width: 1040, height: 569 }]);
  assert.deepEqual([startSize({ width: 800, height: 560 }), leastSize({ width: 800, height: 560 })], [{ width: 800, height: 560 }, { width: 800, height: 560 }]);
  assert.deepEqual([leastSize({ width: 1920, height: 1032 }), leastSize(null)], [LEAST, LEAST]);
  assert.deepEqual(startSize(null), { width: 1360, height: 820 });
  const main = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /const least = leastSize\(room\);[\s\S]{0,200}minWidth: least\.width,\s+minHeight: least\.height,/, 'the window has that minimum');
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

test('a laptop whose screen Windows scales: the interface steps back until the window holds enough – the letters never get smaller than on a screen without scaling', () => {
  assert.equal(uiZoom(1280, 688, 1.5), 0.85, 'a 1920×1080 laptop at 150 %, maximised');
  assert.equal(uiZoom(1536, 816, 1.25), 1, 'the same one at 125 %: there is room');
  assert.equal(uiZoom(1360, 820, 1.25), 0.9);
  assert.equal(uiZoom(1040, 660, 1.5), 0.8);
  assert.equal(uiZoom(1280, 688, 1), 1, 'no scaling: nothing gets smaller');
  assert.equal(uiZoom(1280, 688, NaN), 1);
  assert.equal(uiZoom(2560, 1400, 1.5), 1.45, 'a big window grows whatever the scaling is');
  for (const scale of [1.25, 1.5, 1.75, 2, 2.5]) for (let w = 1040; w < 1680; w += 53) for (let h = 660; h < 940; h += 31) assert.ok(uiZoom(w, h, scale) * scale >= 1.05, `${w}×${h} at ${scale}`);
});

test('the screen the window stands on decides: moved to another one, the zoom follows', () => {
  const win = new EventEmitter();
  let zoom = 1;
  let scale = 1;
  Object.assign(win, { getContentSize: () => [1280, 688], webContents: Object.assign(new EventEmitter(), { getZoomFactor: () => zoom, setZoomFactor: (k) => (zoom = k) }) });
  keepZoom(win, () => scale)();
  assert.equal(zoom, 1);
  scale = 1.5;
  win.emit('moved');
  assert.equal(zoom, 0.85);
});

test('the X while „Mój serwer” runs: the window is only hidden, because Windows tells only windows that it shuts down', () => {
  const { staysHidden } = require('../src/main/windowlife');
  const now = { tray: true, server: true, quitting: false, sessionEnding: false };
  assert.equal(staysHidden(now), true);
  for (const other of [{ server: false }, { tray: false }, { quitting: true }, { sessionEnding: true }]) assert.equal(staysHidden({ ...now, ...other }), false, JSON.stringify(other));
  const main = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /win\.on\('close', \(event\) => \{\s+if \(!staysHidden\(/, 'the window asks it');
  assert.match(main, /win\.on\('session-end'/, 'and hears the end of the session');
});
