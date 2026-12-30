'use strict';

// „Wygląd menu w grze”: Hammer's own screens or the arrangement of Minecraft in our style – one choice for the launcher and the
// game's panel, what was picked last counts (src/main/gamemenus.js, Hammer Client's core/MenuStyle.java).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const menus = require('../src/main/gamemenus');
const { launcherFile } = require('../src/main/hammerclient');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');

test('what is kept and what the game is told', () => {
  assert.equal(DEFAULT_SETTINGS.gameMenus, null, 'nothing picked: the game stays as it is');
  assert.equal(launcherFile({}).menus, undefined);
  const before = Date.now();
  const picked = sanitize({ gameMenus: { style: 'classic' } }).gameMenus;
  assert.equal(picked.style, 'classic');
  assert.ok(picked.at >= before, 'the moment of the click');
  assert.deepEqual(launcherFile({ menus: picked }).menus, picked);
  for (const bad of [{ style: 'pink' }, 'classic', null, 7, { at: 5 }]) assert.equal(sanitize({ gameMenus: bad }).gameMenus, null);
  assert.equal(launcherFile({ menus: { at: 5, style: 'own' } }).menus, undefined, 'a mix made in the game is never sent back as an order');
});

test('what the game picked: later wins, a clock that is wrong counts as now, broken files are nothing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-menus-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(menus.readTold(dir), null);
  assert.equal(menus.toldAt(dir), 0);
  fs.mkdirSync(path.join(dir, 'config'));
  const file = path.join(dir, 'config', menus.TOLD);
  const now = 1_800_000_000_000;
  fs.writeFileSync(file, JSON.stringify({ at: now - 10, style: 'classic' }));
  assert.deepEqual(menus.readTold(dir), { at: now - 10, style: 'classic' });
  assert.ok(menus.toldAt(dir) > 0);
  assert.deepEqual(menus.newer(null, menus.readTold(dir), now), { at: now - 10, style: 'classic' });
  assert.equal(menus.newer({ at: now, style: 'hammer' }, menus.readTold(dir), now), null, 'the launcher was later');
  fs.writeFileSync(file, JSON.stringify({ at: now + 9e9, style: 'own' }));
  assert.deepEqual(menus.newer({ at: now, style: 'hammer' }, menus.readTold(dir), now), { at: now + 60_000, style: 'own' });
  for (const text of ['{', '{}', '[]', JSON.stringify({ at: 5 }), JSON.stringify({ at: 'x', style: 'classic' }), ' '.repeat(5000)]) {
    fs.writeFileSync(file, text);
    assert.equal(menus.readTold(dir), null, text.slice(0, 20));
  }
});
