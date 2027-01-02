'use strict';

/* „Powiadomienie nad grą” (src/main/overlaynote.js): the place in the corner, the texts in the page's address, a window
   that never takes the focus, one note at a time, the click, and the system notification as the fallback. */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');
const { createOverlayNotes, notePlace, noteUrl, WIDTH, HEIGHT, MARGIN, MAX_TEXT } = require('../src/main/overlaynote');

const PAGE = path.join(__dirname, '..', 'src', 'renderer', 'note.html');

function fakeElectron() {
  const made = [];
  class FakeWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.destroyed = false;
      this.shown = null;
      this.top = null;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = (fn) => (this.openHandler = fn);
      made.push(this);
    }
    setAlwaysOnTop(on, level) {
      this.top = { on, level };
    }
    loadURL(url) {
      this.url = url;
      return Promise.resolve();
    }
    showInactive() {
      this.shown = 'inactive';
    }
    show() {
      this.shown = 'active';
    }
    isDestroyed() {
      return this.destroyed;
    }
    destroy() {
      this.destroyed = true;
      this.emit('closed');
    }
  }
  const screen = {
    getCursorScreenPoint: () => ({ x: 2500, y: 300 }),
    getDisplayNearestPoint: () => ({ workArea: { x: 1920, y: 0, width: 2560, height: 1400 } }),
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
  };
  const timers = [];
  const setTimer = (fn, ms) => {
    const t = { fn, ms, cleared: false };
    timers.push(t);
    return t;
  };
  const clearTimer = (t) => {
    if (t) t.cleared = true;
  };
  return { BrowserWindow: FakeWindow, screen, made, timers, setTimer, clearTimer };
}

test('a present has a look of its own and stays longer; an unknown kind is a plain note', () => {
  const e = fakeElectron();
  const notes = createOverlayNotes({ BrowserWindow: e.BrowserWindow, screen: e.screen, page: PAGE, setTimer: e.setTimer, clearTimer: e.clearTimer });
  assert.equal(notes.show({ title: 'Masz prezent!', body: 'Czeka na Ciebie: Czapka: Korona.', kind: 'gift' }), true);
  let q = new URL(e.made[0].url).searchParams;
  assert.deepEqual([q.get('kind'), q.get('ms'), e.timers.at(-1).ms], ['gift', '10000', 10_600]);
  assert.deepEqual([e.made[0].opts.height, e.made[0].opts.y], [126, 1400 - 126 - MARGIN], 'a line taller, still above the taskbar');
  notes.show({ title: 'Ala gra teraz', body: '', kind: '<script>' });
  q = new URL(e.made[1].url).searchParams;
  assert.deepEqual([q.get('kind'), q.get('ms'), e.timers.at(-1).ms], [null, '7000', 7600]);
  // the page draws it: a gift in place of the hammer, golden
  const read = (f) => fs.readFileSync(path.join(path.dirname(PAGE), f), 'utf8');
  assert.match(read('note.html'), /class="note-gift"/);
  assert.match(read('js/note.js'), /q\.get\('kind'\) === 'gift'/);
  assert.match(read('note.css'), /\.note\.gift \.note-gift\{display:block/);
});

test('going live: a red dot, three lines, long enough to be read between two other things', () => {
  const e = fakeElectron();
  const notes = createOverlayNotes({ BrowserWindow: e.BrowserWindow, screen: e.screen, page: PAGE, setTimer: e.setTimer, clearTimer: e.clearTimer });
  assert.equal(notes.show({ title: 'Czat z live’a zostanie nad grą', body: 'Pełny ekran gry będzie bez ramki.', kind: 'live', sound: false }), true);
  const q = new URL(e.made[0].url).searchParams;
  assert.deepEqual([q.get('kind'), q.get('ms'), q.get('sound'), e.made[0].opts.height], ['live', '12000', '0', 126]);
  const read = (f) => fs.readFileSync(path.join(path.dirname(PAGE), f), 'utf8');
  assert.match(read('js/note.js'), /q\.get\('kind'\) === 'live'/);
  assert.match(read('note.css'), /\.note\.live \.note-dot\{background:#ff4b42/);
});

test('the note sits in the bottom right corner of the work area, above the taskbar', () => {
  assert.deepEqual(notePlace({ x: 0, y: 0, width: 1920, height: 1040 }), { x: 1920 - WIDTH - MARGIN, y: 1040 - HEIGHT - MARGIN, width: WIDTH, height: HEIGHT });
  assert.deepEqual(notePlace({ x: 1920, y: 0, width: 2560, height: 1400 }).x, 1920 + 2560 - WIDTH - MARGIN, 'a second monitor to the right');
  assert.equal(notePlace(null).width, WIDTH, 'no screen information: still a sensible place');
});

test('the texts travel in the page address only – clipped, on one line, from a local file', () => {
  const url = new URL(noteUrl(PAGE, { title: 'Ala_Buduje gra teraz', body: 'Gra na mc.example.net.\nKliknij, żeby dołączyć. ' + 'x'.repeat(400), sound: false, ms: 5000 }));
  assert.equal(url.protocol, 'file:');
  assert.equal(url.searchParams.get('title'), 'Ala_Buduje gra teraz');
  assert.equal(url.searchParams.get('body').length, MAX_TEXT);
  assert.doesNotMatch(url.searchParams.get('body'), /\n/);
  assert.equal(url.searchParams.get('sound'), '0');
  assert.equal(url.searchParams.get('ms'), '5000');
});

test('a note never takes the focus, stays above full screen games, and shows where the mouse is', async () => {
  const fx = fakeElectron();
  const notes = createOverlayNotes({ ...fx, page: PAGE, platform: 'win32' });
  assert.equal(notes.show({ title: 'Ala gra teraz', body: 'Kliknij, żeby zobaczyć znajomych.' }), true);
  const [w] = fx.made;
  assert.equal(w.opts.focusable, false);
  assert.equal(w.opts.skipTaskbar, true);
  assert.equal(w.opts.transparent, true);
  assert.equal(w.opts.webPreferences.nodeIntegration, false);
  assert.equal(w.opts.webPreferences.sandbox, true);
  assert.deepEqual(w.top, { on: true, level: 'screen-saver' });
  assert.equal(w.opts.x, 1920 + 2560 - WIDTH - MARGIN, 'on the monitor with the mouse');
  w.emit('ready-to-show');
  assert.equal(w.shown, 'inactive', 'shown without being activated – the game keeps the keyboard');
  assert.match(w.url, /note\.html\?title=Ala\+gra\+teraz/);
  assert.match(w.url, /sound=1/);
  // nothing may navigate or open windows from the note
  let prevented = false;
  w.webContents.emit('will-navigate', { preventDefault: () => (prevented = true) }, 'https://example.com');
  assert.equal(prevented, true);
  assert.deepEqual(w.openHandler(), { action: 'deny' });
});

test('one note at a time, it goes by itself, and a click runs the action once', () => {
  const fx = fakeElectron();
  const notes = createOverlayNotes({ ...fx, page: PAGE, platform: 'win32', showMs: 7000 });
  let clicks = 0;
  notes.show({ title: 'Pierwszy', body: '' });
  notes.show({ title: 'Drugi', body: '', onClick: () => (clicks += 1) });
  assert.equal(fx.made[0].destroyed, true, 'the new note replaces the old one');
  assert.equal(fx.made[1].destroyed, false);
  fx.made[1].webContents.emit('did-navigate-in-page', {}, 'file:///x/note.html?title=Drugi#other');
  assert.equal(clicks, 0);
  fx.made[1].webContents.emit('did-navigate-in-page', {}, 'file:///x/note.html?title=Drugi#open');
  assert.equal(clicks, 1);
  assert.equal(fx.made[1].destroyed, true, 'a clicked note goes');
  assert.equal(notes.isShowing(), false);

  notes.show({ title: 'Trzeci', body: '' });
  const timer = fx.timers.at(-1);
  assert.ok(timer.ms >= 7000);
  timer.fn();
  assert.equal(fx.made[2].destroyed, true, 'gone after its time');
});

test('no window, no page or no title: false – the caller shows the system notification instead', () => {
  const fx = fakeElectron();
  assert.equal(createOverlayNotes({ ...fx, page: PAGE }).show({ title: '  ', body: 'x' }), false);
  assert.equal(createOverlayNotes({ ...fx, page: null }).show({ title: 'A', body: 'x' }), false);
  const broken = createOverlayNotes({ ...fx, BrowserWindow: class { constructor() { throw new Error('no display'); } }, page: PAGE });
  assert.equal(broken.show({ title: 'A', body: 'x' }), false);
});

test('the page: strict rules, texts as plain text, the chime and the click mark', () => {
  const html = fs.readFileSync(PAGE, 'utf8');
  assert.match(html, /Content-Security-Policy" content="default-src 'self';[^"]*script-src 'self'/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)|style="/, 'no inline script or style');
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'note.js'), 'utf8');
  assert.match(js, /textContent = q\.get\('title'\)/);
  assert.doesNotMatch(js, /innerHTML/);
  assert.match(js, /location\.hash = 'open'/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'audio', 'notify.ogg')));
});
