'use strict';

// Frame limits nobody asked for (src/main/steadyfps.js): the game's own 30 FPS after a minute without a touch, and Dynamic FPS'
// one frame a second behind another window. Both once per instance – what the player sets afterwards stays.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { before, calm, awake } = require('../src/main/steadyfps');
const { tmpDir } = require('./helpers');

function instance({ options = 'version:4903\nmaxFps:140\nlang:pl_pl\n', mcVersion = '26.4.1', mod = 'dynamic-fps-3.11.11+minecraft-26.4.0-fabric.jar', config = null } = {}) {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
  if (options != null) fs.writeFileSync(path.join(dir, 'options.txt'), options);
  if (mod) fs.writeFileSync(path.join(dir, 'mods', mod), 'jar');
  if (config != null) fs.writeFileSync(path.join(dir, 'config', 'dynamic_fps.json'), config);
  return { dir, mcVersion };
}
const text = (i) => fs.readFileSync(path.join(i.dir, 'options.txt'), 'utf8');
const mod = (i) => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'dynamic_fps.json'), 'utf8'));

test('30 FPS after a minute: switched off once where the launcher takes care of the graphics', () => {
  for (const options of ['version:4903\nmaxFps:140\n', 'version:4903\ninactivityFpsLimit:"afk"\nmaxFps:140\n']) {
    const i = instance({ options });
    assert.deepEqual(before(i, { ours: true }), { awake: true, behind: true });
    assert.match(text(i), /^inactivityFpsLimit:"minimized"$/m);
    assert.match(text(i), /^maxFps:140$/m);
  }
});

test('30 FPS after a minute: a player who wants it back keeps it, and nobody else\'s settings are touched', () => {
  const i = instance({ mod: null });
  i.steady = before(i, { ours: true });
  fs.writeFileSync(path.join(i.dir, 'options.txt'), 'inactivityFpsLimit:"afk"\n'); // set again in the game
  assert.equal(before(i, { ours: true }), null);
  assert.match(text(i), /"afk"/);
  const own = instance({ mod: null });
  assert.equal(before(own, { ours: false }), null, 'settings the player made without the launcher');
  assert.doesNotMatch(text(own), /inactivity/);
});

test('30 FPS after a minute: only games that have the setting, never a file made of that one line', () => {
  const old = instance({ mcVersion: '1.21.1', mod: null });
  assert.equal(before(old, { ours: true }), null);
  assert.equal(awake(old), false);
  const fresh = instance({ options: null, mod: null });
  assert.equal(before(fresh, { ours: true }), null, 'looked at again when the game has its settings');
  assert.equal(fs.existsSync(path.join(fresh.dir, 'options.txt')), false);
});

test('1 FPS behind another window: Dynamic FPS gets 30 frames and the whole sound, its other settings stay', () => {
  const none = instance();
  before(none);
  assert.deepEqual(mod(none).states.unfocused, { frame_rate_target: 30, volume_multipliers: { master: 1 } });
  const some = instance({ config: '{"idle":{"timeout":60},"states":{"hovered":{"frame_rate_target":90}}}' });
  before(some);
  assert.deepEqual(mod(some), { idle: { timeout: 60 }, states: { hovered: { frame_rate_target: 90 }, unfocused: { frame_rate_target: 30, volume_multipliers: { master: 1 } } } });
  const broken = instance({ config: '{ nie json' });
  before(broken);
  assert.equal(mod(broken).states.unfocused.frame_rate_target, 30, 'the mod would throw such a file away itself');
});

test('1 FPS behind another window: with Hammer Client its own „Mniej FPS w tle” decides, up to the end of its slider', () => {
  const i = instance();
  before(i, { client: true });
  assert.equal(mod(i).states.unfocused.frame_rate_target, 120);
  const visuals = fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'module', 'feature', 'Visuals.java'), 'utf8');
  assert.match(visuals, /slider\("background_fps", 30f, 5f, 120f/, 'the slider goes no further');
});

test('1 FPS behind another window: the player\'s own number stays, without the mod there is no file', () => {
  const own = instance({ config: '{"states":{"unfocused":{"frame_rate_target":5}}}' });
  assert.equal(calm(own), false);
  before(own);
  assert.equal(mod(own).states.unfocused.frame_rate_target, 5);
  // 1 is the mod's own value: it leaves it out of the file – so the launcher asks only once
  const back = instance();
  back.steady = before(back);
  fs.writeFileSync(path.join(back.dir, 'config', 'dynamic_fps.json'), '{}');
  assert.equal(before(back), null);
  assert.deepEqual(mod(back), {});
  const without = instance({ mod: 'sodium-0.9.4.jar' });
  assert.equal(before(without), null);
  assert.equal(fs.existsSync(path.join(without.dir, 'config', 'dynamic_fps.json')), false);
});
