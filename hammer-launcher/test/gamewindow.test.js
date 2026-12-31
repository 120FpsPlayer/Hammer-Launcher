'use strict';

// „Pełny ekran bez ramki”: one switch for the launcher and the game's panel, what was picked last counts (src/main/gamewindow.js,
// Hammer Client's core/WindowFrame.java).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const win = require('../src/main/gamewindow');
const { launcherFile } = require('../src/main/hammerclient');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');

test('what is kept and what the game is told', () => {
  assert.equal(DEFAULT_SETTINGS.borderless, null, 'nothing picked: full screen stays as the game does it');
  assert.equal('borderless' in launcherFile({}), false);
  const before = Date.now();
  const picked = sanitize({ borderless: { on: true } }).borderless;
  assert.ok(picked.on === true && picked.at >= before, 'the moment of the click');
  assert.deepEqual(launcherFile({ borderless: picked }).borderless, picked);
  assert.deepEqual(launcherFile({ borderless: { at: 5, on: false } }).borderless, { at: 5, on: false }, 'switched off is an order too');
  for (const bad of [{ on: 'yes' }, true, null, 7, { at: 5 }]) assert.equal(sanitize({ borderless: bad }).borderless, null);
});

test('what the game picked: later wins, a clock that is wrong counts as now, broken files are nothing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-window-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(win.readTold(dir), null);
  assert.equal(win.toldAt(dir), 0);
  fs.mkdirSync(path.join(dir, 'config'));
  const file = path.join(dir, 'config', win.TOLD);
  const now = 1_800_000_000_000;
  fs.writeFileSync(file, JSON.stringify({ at: now - 10, on: true }));
  assert.ok(win.toldAt(dir) > 0);
  assert.deepEqual(win.newer(null, win.readTold(dir), now), { at: now - 10, on: true });
  assert.equal(win.newer({ at: now, on: false }, win.readTold(dir), now), null, 'the launcher was later');
  fs.writeFileSync(file, JSON.stringify({ at: now + 9e9, on: false }));
  assert.deepEqual(win.newer({ at: now, on: true }, win.readTold(dir), now), { at: now + 60_000, on: false });
  for (const text of ['{', '{}', '[]', JSON.stringify({ at: 5 }), JSON.stringify({ at: 'x', on: true }), ' '.repeat(5000)]) {
    fs.writeFileSync(file, text);
    assert.equal(win.readTold(dir), null, text.slice(0, 20));
  }
});
