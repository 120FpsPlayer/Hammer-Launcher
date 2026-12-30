'use strict';

/* „Klipy z gry”: when the launcher records, what it says to the game, the file it makes – and the MP4 writer. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { STATE, ORDER, QUALITY, cleanClips, gameWindow, clipName, createClips, listClips, clipPath } = require('../src/main/clips');
const { createRecorder } = require('../src/main/recorder');
const { mp4, crop } = require('../src/renderer/js/mp4');

const tick = () => new Promise((r) => setImmediate(r));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-klipy-test-'));

test('the settings: off by default, only what is offered', () => {
  assert.deepEqual(cleanClips(null), { on: false, seconds: 30, quality: 'normal', sound: true });
  assert.deepEqual(cleanClips({ on: 'yes', seconds: 7, quality: '__proto__', sound: 0 }), { on: false, seconds: 30, quality: 'normal', sound: true });
  assert.deepEqual(cleanClips({ on: true, seconds: 90, quality: 'high', sound: false }), { on: true, seconds: 90, quality: 'high', sound: false });
});

test('only the window of the game is ever picked', () => {
  const w = (...names) => names.map((name, i) => ({ id: `window:${i}`, name }));
  assert.equal(gameWindow(w('Minecraft Launcher', 'Minecraft – Google Chrome', 'Minecraft', 'Discord'), '1.21.4'), null);
  assert.equal(gameWindow(w('Discord', 'Minecraft 1.21.4 - Multiplayer (3rd-party Server)'), '1.21.4').id, 'window:1');
  assert.equal(gameWindow(w('Minecraft* 1.21.11', 'Minecraft* 1.21.1'), '1.21.1').id, 'window:1', 'two games: the one that is meant');
  assert.equal(gameWindow(w('Minecraft 1.21.4', 'Minecraft 1.20.1'), '1.8.9'), null, 'two others: neither');
  assert.equal(gameWindow(w('Minecraft 26.4'), '26.4.1').id, 'window:0', 'one game only: it is that');
});

function world(options = {}) {
  const dir = temp();
  const out = path.join(dir, 'Filmy', 'Hammer Klipy');
  const calls = [];
  let hear = null;
  let t = 1_798_650_000_000;
  let windows = [{ id: 'window:5', name: 'Minecraft 1.21.4' }];
  const recorder = { windows: async () => windows, start: (o) => calls.push(['start', o]), save: (o) => calls.push(['save', o]), stop: () => calls.push(['stop']), size: (s) => calls.push(['size', s]), on: (fn) => (hear = fn) };
  const settings = { on: true, seconds: 30, quality: 'normal', sound: true, ...options };
  const made = [];
  const clips = createClips({ recorder, folder: () => out, settings: () => settings, onClip: (c) => made.push(c), now: () => t, setTimer: () => ({ unref() {} }), clearTimer: () => {} });
  const file = (name) => path.join(dir, 'gra', 'config', name);
  return {
    clips, calls, settings, made, out, dir: path.join(dir, 'gra'),
    say: (what, payload) => hear(what, payload),
    state: () => JSON.parse(fs.readFileSync(file(STATE), 'utf8')),
    order: (id, why = 'key') => fs.writeFileSync(file(ORDER), JSON.stringify({ id, why })),
    file,
    async look(ms = 3000) {
      t += ms;
      clips.look();
      await tick();
      await tick();
    },
    windows: (list) => (windows = list),
  };
}

test('a game starts: its window is recorded, the key makes a file, the game is told', async () => {
  const w = world();
  w.clips.started('a', w.dir, '1.21.4');
  assert.deepEqual(w.state(), { v: 1, on: true, seconds: 30, ready: false });
  w.windows([]); // the game has no window yet
  await w.look();
  assert.equal(w.calls.length, 0);
  assert.equal(w.clips.status().error, null);
  await w.look(95_000);
  assert.match(w.clips.status().error, /nie widzę okna gry/);
  w.windows([{ id: 'window:5', name: 'Minecraft 1.21.4' }]);
  await w.look();
  assert.deepEqual(w.calls, [['start', { source: 'window:5', seconds: 30, sound: true, ...QUALITY.normal }]]);
  w.order(1);
  await w.look();
  assert.deepEqual(w.state().done, { id: 1, ok: false, error: 'starting' });
  w.say('state', { on: true, width: 1920, height: 1080, hardware: true, sound: true });
  assert.equal(w.state().ready, true);
  w.order(2, 'kill');
  await w.look();
  assert.deepEqual(w.calls.at(-1), ['save', { id: 2, seconds: 30 }]);
  await w.look();
  assert.equal(w.calls.filter((c) => c[0] === 'save').length, 1, 'one order, one clip');
  w.say('file', { id: 1, bytes: new Uint8Array([1]) }); // not the one that is waited for
  assert.equal(w.made.length, 0);
  w.say('file', { id: 2, bytes: new Uint8Array([1, 2, 3]), seconds: 30.2, sound: true });
  assert.deepEqual(w.state().done, { id: 2, ok: true, seconds: 30 });
  assert.equal(w.made[0].why, 'kill');
  assert.deepEqual([...fs.readFileSync(w.made[0].file)], [1, 2, 3]);
  const [listed] = listClips(w.out);
  assert.equal(listed.file, w.made[0].name);
  assert.match(listed.url, /^file:\/\/.*\.mp4$/);
  // the game ends: nothing goes on, its files are gone
  w.clips.stopped('a');
  assert.deepEqual(w.calls.at(-1), ['stop']);
  assert.ok(!fs.existsSync(w.file(STATE)) && !fs.existsSync(w.file(ORDER)));
  assert.equal(w.clips.status().games, 0);
});

test('off is off: no window is looked for, the game hears why; switched on while playing it starts', async () => {
  const w = world({ on: false });
  w.clips.started('a', w.dir, '1.21.4');
  w.order(9);
  await w.look();
  assert.deepEqual(w.calls, []);
  assert.deepEqual(w.state(), { v: 1, on: false, seconds: 30, ready: false, done: { id: 9, ok: false, error: 'off' } });
  w.settings.on = true;
  w.clips.changed();
  await w.look();
  assert.equal(w.calls[0][0], 'start');
  w.say('state', { on: true, width: 1, height: 1 });
  // another length: the recording starts over with it
  w.settings.seconds = 60;
  w.clips.changed();
  await w.look();
  assert.deepEqual(w.calls.map((c) => c[0]), ['start', 'stop', 'start']);
  assert.equal(w.calls[2][1].seconds, 60);
  w.settings.on = false;
  w.clips.changed();
  assert.equal(w.calls.at(-1)[0], 'stop');
});

test('a recording that breaks is tried again a few times, not for ever; a clip that never comes is given up', async () => {
  const w = world();
  w.clips.started('a', w.dir, '1.21.4');
  for (let i = 0; i < 12; i++) {
    await w.look(20_000);
    w.say('state', { on: false, error: 'nie umiem' });
  }
  assert.equal(w.calls.filter((c) => c[0] === 'start').length, 4);
  assert.equal(w.clips.status().error, 'nie umiem');
  w.clips.changed(); // the player tries another quality
  await w.look();
  w.say('state', { on: true, width: 1, height: 1 });
  assert.equal(w.clips.status().error, null);
  w.order(3);
  await w.look();
  await w.look(31_000);
  assert.deepEqual(w.state().done, { id: 3, ok: false, error: 'failed' });
  w.order(4);
  await w.look();
  assert.deepEqual(w.calls.at(-1), ['save', { id: 4, seconds: 30 }], 'and the next one is asked for');
});

test('an order of the game before is not one of this game; rubbish is nothing', async () => {
  const w = world();
  fs.mkdirSync(path.join(w.dir, 'config'), { recursive: true });
  w.order(77);
  w.clips.started('a', w.dir, '1.21.4');
  await w.look();
  w.say('state', { on: true, width: 1, height: 1 });
  await w.look();
  for (const text of ['{', 'null', '{"id":"x","why":"key"}', '{"id":5,"why":"format c:"}', '[]']) {
    fs.writeFileSync(w.file(ORDER), text);
    await w.look();
  }
  assert.ok(!w.calls.some((c) => c[0] === 'save'));
});

test('a clip is found by a plain name in its folder only', () => {
  const dir = temp();
  const name = `${clipName(new Date(2026, 11, 30, 18, 4, 9).getTime())}.mp4`;
  assert.equal(name, 'Hammer 2026-12-30 18.04.09.mp4');
  fs.writeFileSync(path.join(dir, name), 'x');
  fs.writeFileSync(path.join(dir, 'notatki.txt'), 'x');
  assert.deepEqual(listClips(dir).map((c) => c.file), [name]);
  assert.equal(clipPath(dir, name), path.join(dir, name));
  for (const bad of ['../x.mp4', 'notatki.txt', '', null, '.mp4', 'a\\b.mp4', 'nie ma.mp4']) assert.throws(() => clipPath(dir, bad));
  assert.deepEqual(listClips(path.join(dir, 'nie-ma')), []);
});

test('the hidden window: made once, only its own page is heard, gone a moment after the end', async () => {
  const ipcMain = new EventEmitter();
  const made = [];
  class Win extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.sent = [];
      this.gone = false;
      this.webContents = Object.assign(new EventEmitter(), { send: (c, p) => this.sent.push([c, p]), setWindowOpenHandler: (f) => (this.opens = f()) });
      made.push(this);
    }
    loadFile() {
      setImmediate(() => ipcMain.emit('clips:ready', { sender: this.webContents }, {}));
    }
    isDestroyed() {
      return this.gone;
    }
    destroy() {
      this.gone = true;
      this.emit('closed');
    }
  }
  const heard = [];
  const r = createRecorder({ BrowserWindow: Win, ipcMain, desktopCapturer: { getSources: async (o) => (assert.deepEqual(o.types, ['window'], 'never a screen'), [{ id: 'window:1', name: 'x', thumbnail: {} }]) }, page: 'p', preload: 'q', idleMs: 20 });
  r.on((what, payload) => heard.push([what, payload]));
  assert.deepEqual(await r.windows(), [{ id: 'window:1', name: 'x' }]);
  assert.equal(made.length, 0, 'nothing is made before something is recorded');
  await r.start({ source: 'window:1' });
  await r.start({ source: 'window:1' });
  assert.equal(made.length, 1);
  const [w] = made;
  assert.equal(w.options.show, false);
  assert.deepEqual([w.options.webPreferences.sandbox, w.options.webPreferences.nodeIntegration, w.opens.action], [true, false, 'deny']);
  ipcMain.emit('clips:file', { sender: {} }, { id: 1 });
  ipcMain.emit('clips:file', { sender: w.webContents }, { id: 2 });
  assert.deepEqual(heard, [['file', { id: 2 }]]);
  r.stop();
  await new Promise((ok) => setTimeout(ok, 60));
  assert.ok(w.gone);
  // the page dies: said once, and the next start makes a new one
  await r.start({});
  made[1].webContents.emit('render-process-gone');
  assert.equal(heard.at(-1)[1].on, false);
  await r.start({});
  assert.equal(made.length, 3);
});

test('the frame of the window is cut off, whatever stands around it', () => {
  assert.deepEqual(crop(1282, 752, { w: 1280, h: 720 }), { x: 2, y: 32, width: 1278, height: 718, whole: false }, 'as on Windows: a title bar of 31, edges of 1');
  assert.equal(crop(1920, 1080, { w: 1920, h: 1080 }).whole, true, 'full screen');
  for (const inner of [undefined, {}, { w: 1280, h: 1080 }, { w: 1922, h: 1080 }, { w: 960, h: 540 }]) assert.equal(crop(1920, 1080, inner).whole, true, JSON.stringify(inner));
  for (let side = 0; side < 20; side += 1) {
    for (let top = side; top < 60; top += 1) {
      const c = crop(1280 + side, 720 + top, { w: 1280, h: 720 });
      if (c.whole) continue;
      assert.ok(![c.x, c.y, c.width, c.height].some((n) => n % 2) && c.x + c.width <= 1280 + side && c.y + c.height <= 720 + top, `${side} × ${top}`);
      assert.ok(c.x >= side >> 1 && c.y >= top - (side >> 1) && c.width >= 1277 && c.height >= 717);
    }
  }
});

test('the game tells how big its picture is: at the start and when the window changes, without asking for a clip', async () => {
  const w = world();
  w.clips.started('a', w.dir, '1.21.4');
  fs.writeFileSync(w.file(ORDER), JSON.stringify({ id: 0, why: 'key', w: 1280, h: 720 }));
  await w.look(); // reads the size after looking for the window
  await w.look();
  assert.equal(w.state().done, undefined, 'and no answer to a question nobody asked');
  w.say('state', { on: true, width: 1, height: 1 });
  fs.writeFileSync(w.file(ORDER), JSON.stringify({ id: 0, why: 'key', w: 1600, h: 900 }));
  await w.look();
  assert.deepEqual(w.calls.filter((c) => c[0] !== 'start').at(-1), ['size', { w: 1600, h: 900 }]);
  assert.ok(!w.calls.some((c) => c[0] === 'save'), 'nobody asked for a clip');
  w.clips.changed();
  await w.look();
  assert.deepEqual(w.calls.at(-1)[1].inner, { w: 1600, h: 900 }, 'the next recording knows it from the start');
});

/* ── the MP4 ── */
function boxes(bytes, from = 0, to = bytes.length) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const out = [];
  for (let at = from; at < to; ) {
    const size = view.getUint32(at);
    assert.ok(size >= 8 && at + size <= to, 'every box ends inside the one around it');
    out.push({ type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), from: at + 8, to: at + size });
    at += size;
  }
  return out;
}
const find = (bytes, ...way) => way.reduce((b, type) => boxes(bytes, b.from, b.to).find((x) => x.type === type), { from: 0, to: bytes.length });

test('the MP4: the index first, picture and sound each found where the index says', () => {
  const pic = Array.from({ length: 90 }, (_, i) => ({ data: new Uint8Array(20 + (i % 7)).fill(i), at: 5_000_000 + Math.round((i * 1e6) / 30) + (i % 3) * 900, key: i % 30 === 0 }));
  const snd = Array.from({ length: 140 }, (_, i) => ({ data: new Uint8Array(9 + (i % 4)).fill(200 - (i % 50)), at: 5_010_000 + Math.round((i * 1024 * 1e6) / 48000) }));
  for (const sound of [snd, null]) {
    const file = mp4({ video: { width: 1280, height: 720, description: new Uint8Array([1, 0x64, 0, 0x1f, 0xff]), chunks: pic }, audio: sound && { rate: 48000, channels: 2, description: new Uint8Array([0x11, 0x90]), chunks: sound } });
    const top = boxes(file);
    assert.deepEqual(top.map((b) => b.type), ['ftyp', 'moov', 'mdat']);
    const tracks = boxes(file, top[1].from, top[1].to).filter((b) => b.type === 'trak');
    assert.equal(tracks.length, sound ? 2 : 1);
    const view = new DataView(file.buffer, file.byteOffset);
    for (const [k, chunks] of [pic, sound].filter(Boolean).entries()) {
      const stbl = ['mdia', 'minf', 'stbl'].reduce((b, type) => boxes(file, b.from, b.to).find((x) => x.type === type), tracks[k]);
      const part = (type) => boxes(file, stbl.from, stbl.to).find((x) => x.type === type);
      const stsz = part('stsz');
      const sizes = Array.from({ length: view.getUint32(stsz.from + 8) }, (_, i) => view.getUint32(stsz.from + 12 + i * 4));
      assert.deepEqual(sizes, chunks.map((c) => c.data.length));
      // walk the samples as a player does: chunk offsets + samples a chunk
      const stco = part('stco');
      const places = Array.from({ length: view.getUint32(stco.from + 4) }, (_, i) => view.getUint32(stco.from + 8 + i * 4));
      const stsc = part('stsc');
      const rules = Array.from({ length: view.getUint32(stsc.from + 4) }, (_, i) => [view.getUint32(stsc.from + 8 + i * 12), view.getUint32(stsc.from + 12 + i * 12)]);
      let n = 0;
      for (const [c, place] of places.entries()) {
        const many = rules.filter(([first]) => first <= c + 1).at(-1)[1];
        let at = place;
        for (let i = 0; i < many; i++, n++) {
          assert.deepEqual([...file.subarray(at, at + sizes[n])], [...chunks[n].data]);
          at += sizes[n];
        }
      }
      assert.equal(n, chunks.length);
      const stts = part('stts');
      const all = Array.from({ length: view.getUint32(stts.from + 4) }, (_, i) => view.getUint32(stts.from + 8 + i * 8)).reduce((a, b) => a + b, 0);
      assert.equal(all, chunks.length);
    }
    const stss = find(file, 'moov', 'trak', 'mdia', 'minf', 'stbl', 'stss');
    assert.deepEqual(Array.from({ length: 3 }, (_, i) => view.getUint32(stss.from + 8 + i * 4)), [1, 31, 61]);
  }
});
