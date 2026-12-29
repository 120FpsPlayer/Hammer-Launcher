'use strict';

/* „Efekty” (Szafa → Efekty): the list from the mod, what is picked, and both directions of the link with the game. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpDir } = require('./helpers');
const { LIST, TOLD, loadPictures, cleanEffects, pickEffect, mergeTold, readTold, toldAt } = require('../src/main/gameeffects');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');
const { launcherFile, rewriteLauncherFile } = require('../src/main/hammerclient');

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'src', 'renderer', 'assets', 'effects');
const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

test('every effect of the mod is on the page, with a moving picture for every option', () => {
  assert.deepEqual(LIST.map((e) => e.id), ['killfx', 'hitfx', 'swordtrail', 'aura', 'jumpring', 'dissolve', 'glintcolor']);
  const view = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'views', 'effects.js'), 'utf8');
  for (const e of LIST) assert.ok(view.includes(`['${e.id}', '`), `${e.id} has a place on the page`);
  const pictures = loadPictures();
  const options = LIST.flatMap((e) => e.settings.find((s) => s.type === 'choice')?.options.map((o) => o.id) ?? []);
  assert.equal(options.length, 9 + 8 + 6 + 4 + 4 + 2);
  assert.deepEqual(Object.keys(pictures).sort(), [...options].sort());
  // („Energia” and the jump ring are round the player: two layers without a figure, the player's own skin goes between them)
  const filesOf = (id) => (/^(aura|ring)_/.test(id) ? [`${id}-back`, `${id}-front`] : [id]);
  for (const [name, id] of options.flatMap((o) => filesOf(o).map((f) => [f, o]))) {
    const { frames, ms, best, figure, feet } = pictures[id];
    assert.equal(Boolean(figure), name !== id, `${id}: who stands in it`);
    if (figure) assert.ok(figure.x > 0.3 && figure.x < 0.7 && figure.y > 0.5 && figure.y < 1 && figure.h > 0.2 && figure.h < 0.8 && figure.up > 0.1 && Number.isFinite(figure.pitch + figure.yaw), id);
    else assert.ok(feet > 0.5 && feet < 1, `${id}: where the ground is`);
    const file = fs.readFileSync(path.join(ASSETS, `${name}.webp`));
    assert.equal(file.toString('latin1', 8, 12), 'WEBP', id);
    // (a VP8X header: the canvas size – the frames stand side by side, each a square)
    assert.equal(file.toString('latin1', 12, 16), 'VP8X', id);
    const w = 1 + file.readUIntLE(24, 3);
    const h = 1 + file.readUIntLE(27, 3);
    assert.equal(w, h * frames, `${id}: ${w}×${h}, ${frames} frames`);
    assert.ok(best >= 0 && best < frames && ms >= 40 && ms <= 200, id);
  }
  // nothing left behind: a picture without an option
  assert.deepEqual(fs.readdirSync(ASSETS).filter((f) => f.endsWith('.webp')).sort(), options.flatMap(filesOf).map((f) => `${f}.webp`).sort());
});

test('all names of the effects and their options are in the English dictionary', () => {
  const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));
  for (const e of LIST) {
    const names = [e.name, ...e.settings.flatMap((s) => [s.name, s.section, ...(s.options ?? []).map((o) => o.name)])].filter(Boolean);
    for (const n of names) assert.ok(dict.strings[n] || dict.same.includes(n), `no English for „${n}” (${e.id})`);
    assert.ok(!POLISH.test(e.nameEn));
  }
});

test('a pick keeps the rest, knows its limits and is always newer than the one before', () => {
  let s = pickEffect({}, 'killfx', { on: true, set: { kill_style: 'kill_cards' } }, 1000);
  assert.deepEqual(s, { killfx: { at: 1000, on: true, set: { kill_style: 'kill_cards' } } });
  s = pickEffect(s, 'killfx', { set: { kill_amount: 99, kill_color: 0xff38d8ff, 'kill_color.chroma': true, kill_mobs: 'nie', inne: 1 } }, 900); // (the clock went back)
  assert.deepEqual(s.killfx, { at: 1001, on: true, set: { kill_style: 'kill_cards', kill_amount: 2, kill_color: 0xff38d8ff, 'kill_color.chroma': true } });
  s = pickEffect(s, 'killfx', { on: false, set: { kill_style: 'kill_rakieta' } }, 2000);
  assert.equal(s.killfx.on, false);
  assert.equal(s.killfx.set.kill_style, 'kill_cards', 'an unknown option changes nothing');
  assert.throws(() => pickEffect(s, 'zoom', { on: true }), /Nie ma takiego efektu/);
  // colours without a rainbow do not get one
  assert.deepEqual(pickEffect({}, 'swordtrail', { set: { trail_color2: 0xffffffff, 'trail_color2.chroma': true } }, 5).swordtrail.set, { trail_color2: 0xffffffff });
});

test('the settings keep only real effects', () => {
  assert.deepEqual(DEFAULT_SETTINGS.gameEffects, {});
  const kept = sanitize({ gameEffects: { hitfx: { at: 5, on: true, set: { hit_style: 'hit_notes', hit_volume: 0.3 } }, zoom: { at: 5, on: true }, aura: { on: true }, killfx: 'tak', dissolve: { at: -1, on: true } } }).gameEffects;
  assert.deepEqual(kept, { hitfx: { at: 5, on: true, set: { hit_style: 'hit_notes', hit_volume: 0.3 } } });
  assert.deepEqual(sanitize({ gameEffects: null }, { ...DEFAULT_SETTINGS, gameEffects: kept }).gameEffects, kept);
});

test('the game gets the effects in the launcher’s file – and only when something was ever picked', () => {
  assert.equal('effects' in launcherFile({}), false);
  assert.equal('effects' in launcherFile({ effects: {} }), false);
  const effects = pickEffect({}, 'aura', { on: true, set: { aura_style: 'aura_circle' } }, 77);
  assert.deepEqual(launcherFile({ effects }).effects, effects);
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'config'));
  fs.writeFileSync(path.join(dir, 'config', 'hammerclient-launcher.json'), '{}');
  assert.ok(rewriteLauncherFile(dir, { effects }));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'config', 'hammerclient-launcher.json'), 'utf8')).effects, effects);
});

test('what was changed in the game comes back – the newer one wins, a wrong clock does not lock it for good', () => {
  const dir = tmpDir();
  assert.deepEqual(readTold(dir), {});
  assert.equal(toldAt(dir), 0);
  fs.mkdirSync(path.join(dir, 'config'));
  const file = path.join(dir, 'config', TOLD);
  fs.writeFileSync(file, '{"effects":{"killfx":{"at":5000,"on":true,"set":{"kill_style":"kill_coins","kill_amount":1.5}},"hitfx":{"at":100,"on":true,"set":{}},"cos":1}}');
  assert.ok(toldAt(dir) > 0);
  const told = readTold(dir);
  const mine = { killfx: { at: 4000, on: false, set: {} }, hitfx: { at: 200, on: false, set: {} } };
  const next = mergeTold(mine, told, 6000);
  assert.deepEqual(next, { killfx: { at: 5000, on: true, set: { kill_style: 'kill_coins', kill_amount: 1.5 } }, hitfx: mine.hitfx });
  assert.equal(mergeTold(next, told, 6000), null, 'the same file again tells nothing new');
  // a game whose clock was a year ahead: it counts as now, so the next pick in the launcher is newer
  const ahead = mergeTold(mine, { killfx: { at: 9e12, on: true, set: {} } }, 6000);
  assert.equal(ahead.killfx.at, 6000);
  for (const text of ['', '[]', '{"effects":[]}', '{"effects":{"killfx":{"at":"5"}}}', 'null']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(readTold(dir), {}, text);
  }
  assert.deepEqual(cleanEffects([1]), {});
});
