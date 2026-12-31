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

test('a computer with only the card inside its processor starts with OpenGL straight away, one with a real card does not', () => {
  const { onlyCardInside } = require('../src/main/optimizer');
  // the owner's own laptop, Intel ones, and the made-up card Windows lists beside the real one
  for (const cards of [['AMD Radeon(TM) Graphics'], ['Intel(R) UHD Graphics 620'], ['Intel(R) Iris(R) Xe Graphics', 'Microsoft Basic Render Driver'], 'AMD Radeon Vega 8 Graphics']) assert.equal(onlyCardInside(cards), true, String(cards));
  for (const cards of [['NVIDIA GeForce RTX 4060'], ['AMD Radeon(TM) Graphics', 'NVIDIA GeForce GTX 1650'], ['AMD Radeon RX 6600'], ['Some New Card'], [], null, ['Microsoft Basic Render Driver']]) assert.equal(onlyCardInside(cards), false, String(cards));
});

for (const [cards, api] of [[['AMD Radeon(TM) Graphics'], 'opengl'], [['AMD Radeon(TM) Graphics', 'NVIDIA GeForce GTX 1650'], 'default']]) {
  test(`through the launcher's own start: ${cards.join(' + ')} → ${api}; what the player picks in the game afterwards stays`, async () => {
    const { EventEmitter } = require('node:events');
    const { createServices } = require('../src/main/services');
    const { tmpDir, mockFetch } = require('./helpers');
    const player = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
    let child = null;
    const s = createServices({
      root: tmpDir(),
      config: { brand: 'HammerShop', server: { address: '' } },
      accounts: { list: () => [player], launchAuth: async () => ({ ...player, accessToken: 'token' }) },
      emit: () => {},
      fetchFn: mockFetch([]),
      gpuInfo: () => ({ name: cards[0], devices: cards }),
      display: () => ({ refreshHz: 60 }),
      prepareFn: async () => ({ versionId: '26.4.1', javaPath: '/java/bin/java', javaMajor: 25 }),
      launchFn: async () => {
        child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.kill = () => child.emit('exit', null, 'SIGTERM');
        return child;
      },
    });
    const i = s.instances.create({ name: 'Hammer', mcVersion: '26.4.1', loader: 'vanilla' });
    const play = async () => {
      await s.launch(i.id);
      child.emit('exit', 0, null);
    };
    await play();
    assert.equal(drawApi.chosen(i.dir), api);
    fs.writeFileSync(path.join(i.dir, 'options.txt'), `${text(i).replace(/^preferredGraphicsBackend:.*\n/m, '')}preferredGraphicsBackend:"vulkan"\n`);
    await play();
    assert.equal(drawApi.chosen(i.dir), 'vulkan');
    // Hammer Client hears of it too: „Bajeczna” leaves its heavy parts off there (PresetGuard)
    const { launcherFile } = require('../src/main/hammerclient');
    assert.equal(launcherFile({ cardInside: api === 'opengl' }).cardInside, api === 'opengl' ? true : undefined);
  });
}

test('„Silnik grafiki”: what the player picks is written and kept, „Automatycznie” gives the choice back to the game and the launcher', () => {
  const i = instance('version:4903\npreferredGraphicsBackend:"default"\nlang:pl_pl\n');
  assert.deepEqual(drawApi.shown(i), { value: 'auto', picked: null });
  Object.assign(i, drawApi.choose(i, 'vulkan'));
  assert.match(text(i), /^preferredGraphicsBackend:"vulkan"$/m);
  assert.match(text(i), /^lang:pl_pl$/m);
  assert.deepEqual(drawApi.shown(i), { value: 'vulkan', picked: null });
  assert.equal(drawApi.before(i), false, 'a small card does not take the choice away');
  Object.assign(i, drawApi.choose(i, 'opengl'));
  assert.deepEqual(drawApi.shown(i), { value: 'opengl', picked: null });
  Object.assign(i, drawApi.choose(i, 'auto'));
  assert.match(text(i), /^preferredGraphicsBackend:"default"$/m);
  assert.equal(drawApi.before(i), true, 'and then the launcher may choose again');
  i.drawApi = 'opengl';
  assert.deepEqual(drawApi.shown(i), { value: 'auto', picked: 'opengl' }, 'its own choice is shown as „Automatycznie”, with a word about it');
});

test('„Silnik grafiki” is there from 26.2 on only', () => {
  const old = instance('maxFps:120\n', '1.21.11');
  assert.equal(drawApi.shown(old), null);
  assert.throws(() => drawApi.choose(old, 'vulkan'), /od Minecrafta 26\.2/);
  assert.throws(() => drawApi.choose(instance('maxFps:120\n'), 'directx'), /Nieznany/);
});
