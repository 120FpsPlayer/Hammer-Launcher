'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const drawApi = require('../src/main/drawapi');
const { analyze } = require('../src/main/crash');

const instance = (options, mcVersion = '26.4.1', more = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-draw-'));
  if (options !== null) fs.writeFileSync(path.join(dir, 'options.txt'), options);
  return { id: 'x', dir, mcVersion, ...more };
};
const text = (i) => fs.readFileSync(path.join(i.dir, 'options.txt'), 'utf8');
const VRAM = 'Description: Unexpected error\n\njava.lang.IllegalStateException: Failed to allocate buffer: VK_ERROR_OUT_OF_DEVICE_MEMORY\n\tat x.Y.z(Y.java:1)';

test('the card ran out of memory under Vulkan: that instance draws with OpenGL from now on, and says so first', () => {
  const i = instance('version:4903\nmaxFps:120\npreferredGraphicsBackend:"default"\nlang:pl_pl\n');
  const crash = analyze({ code: 1, crashReport: VRAM });
  assert.equal(crash.vulkan, true);
  const told = drawApi.afterCrash(i, crash);
  assert.equal(told.fixed, true);
  assert.match(told.hints[0], /OpenGL/);
  assert.equal(told.hints.length, crash.hints.length + 1, 'what else helps stays');
  assert.match(text(i), /^preferredGraphicsBackend:"opengl"$/m);
  assert.match(text(i), /^maxFps:120$/m);
  assert.equal(drawApi.chosen(i.dir), 'opengl');
  // once it draws with OpenGL there is nothing to switch any more
  assert.equal(drawApi.afterCrash(i, crash), crash);
});

test('OpenGL running out of memory, another crash, a game from before 26.2: nothing is switched', () => {
  assert.equal(analyze({ code: 1, crashReport: 'GL_OUT_OF_MEMORY' }).vulkan, undefined);
  assert.equal(analyze({ code: 1, log: 'java.lang.OutOfMemoryError: Java heap space' }).vulkan, undefined);
  const old = instance('maxFps:120\n', '26.1.2');
  const crash = { title: 'x', hints: [], vulkan: true };
  assert.equal(drawApi.afterCrash(old, crash), crash);
  assert.equal(text(old), 'maxFps:120\n');
  assert.deepEqual(['1.21.11', '26.1', '26.2', '26.4.1', '27.1', '', null].map(drawApi.hasChoice), [false, false, true, true, true, false, false]);
});

test('the other instances of that computer go over before their start – not the ones where the player chose', () => {
  const fresh = instance(null);
  assert.equal(drawApi.before(fresh), true);
  assert.match(text(fresh), /preferredGraphicsBackend:"opengl"/);
  const byHand = instance('preferredGraphicsBackend:"vulkan"\n');
  assert.equal(drawApi.before(byHand), false);
  assert.equal(drawApi.chosen(byHand.dir), 'vulkan');
  // switched once already and changed back in the game's own settings: left alone
  assert.equal(drawApi.before(instance('preferredGraphicsBackend:"default"\n', '26.4.1', { drawApi: 'opengl' })), false);
  assert.equal(drawApi.before(instance('maxFps:60\n', '1.21.8')), false);
});
