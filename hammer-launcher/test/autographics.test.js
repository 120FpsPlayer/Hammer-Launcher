'use strict';

/* Minecraft's own video settings are VSync on and 120 FPS. A new instance used to play with them until the player
   picked a graphics preset – the performance mods do not change them. Now the launcher puts in the preset advised
   for the computer once, before the first start, and leaves settings the player has set alone. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { untouchedGraphics, autoPreset, presetValues, GAME_VIDEO_DEFAULTS } = require('../src/main/optimizer');
const { optionValues } = require('../src/main/gameoptions');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

const map = (o) => new Map(Object.entries(o));

test('video settings nobody has set: none at all, or every one still the game’s own', () => {
  assert.equal(untouchedGraphics(map({})), true, 'a game never started (or one that never saved its settings)');
  assert.equal(untouchedGraphics(map({ lang: 'pl_pl', onboardAccessibility: 'false' })), true, 'what a new instance has');
  assert.equal(untouchedGraphics(map({ ...GAME_VIDEO_DEFAULTS, version: '3955', fov: '0.5', ao: 'true', mipmapLevels: '4', entityDistanceScaling: '1.0' })), true, 'the game’s own values, saved by the game');
  assert.equal(untouchedGraphics(map({ ...GAME_VIDEO_DEFAULTS, enableVsync: 'false' })), false, 'VSync turned off by the player');
  assert.equal(untouchedGraphics(map({ ...GAME_VIDEO_DEFAULTS, renderDistance: '20' })), false, 'a longer view picked by the player');
  assert.equal(untouchedGraphics(map({ ...GAME_VIDEO_DEFAULTS, maxFps: '60' })), false);
  for (const preset of ['low', 'fps', 'balanced', 'quality']) assert.equal(untouchedGraphics(map(presetValues(preset, { refreshHz: 60 }))), false, `${preset} is a preset already`);
  // Mojang's values are what this check is about – kept equal to the game's code (1.21.1, 26.4).
  assert.deepEqual(GAME_VIDEO_DEFAULTS, { enableVsync: 'true', maxFps: '120', renderDistance: '12', simulationDistance: '12', renderClouds: '"true"', biomeBlendRadius: '2' });
});

test('the preset put in by itself never has VSync', () => {
  assert.equal(autoPreset('quality'), 'balanced');
  for (const p of ['low', 'fps', 'balanced']) assert.equal(autoPreset(p), p);
  assert.equal(autoPreset('nope'), 'balanced');
  for (const p of ['low', 'fps', 'balanced']) assert.equal(presetValues(autoPreset(p)).enableVsync, 'false');
});

/* ── through the services: a fake game ── */

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

function launcher({ gpu = 'NVIDIA GeForce RTX 4060' } = {}) {
  const events = [];
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: mockFetch([]),
    gpuInfo: () => ({ name: gpu, devices: [gpu] }),
    display: () => ({ refreshHz: 60 }),
    prepareFn: async () => ({ versionId: '1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  const play = async (id) => {
    await s.launch(id);
    child.emit('exit', 0, null);
  };
  const toasts = () => events.filter((e) => e.channel === 'toast' && /Ustawiono grafikę/.test(e.payload.text)).map((e) => e.payload.text);
  return { s, play, toasts };
}
const options = (instance) => optionValues(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'));

test('services: a new instance gets the advised preset before its first start – once, without VSync, keys kept', async () => {
  const { s, play, toasts } = launcher();
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'vanilla' });
  await play(instance.id);
  const first = options(instance);
  assert.equal(first.get('enableVsync'), 'false', 'no VSync any more');
  assert.equal(first.get('lang'), 'pl_pl', 'the launcher’s own lines stay');
  assert.equal(first.get('onboardAccessibility'), 'false');
  const preset = s.instances.get(instance.id).graphicsAuto;
  assert.ok(['low', 'fps', 'balanced'].includes(preset), `a preset was written (${preset})`);
  assert.equal(toasts().length, 1);
  assert.match(toasts()[0], /^Ustawiono grafikę „.+” – dobraną do Twojego komputera\. Zmienisz ją w Optymalizacji\.$/);

  // The player goes back to the game's own values on purpose: the launcher does not do it again.
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), Object.entries({ version: '3955', ...GAME_VIDEO_DEFAULTS }).map(([k, v]) => `${k}:${v}`).join('\n'));
  await play(instance.id);
  assert.equal(options(instance).get('enableVsync'), 'true');
  assert.equal(toasts().length, 1, 'said once');
});

test('services: settings the player has set stay as they are – the instance is looked at once', async () => {
  const { s, play, toasts } = launcher();
  const instance = s.instances.create({ name: 'Moja', mcVersion: '1.21.1', loader: 'vanilla' });
  const own = 'version:3955\nenableVsync:true\nmaxFps:120\nrenderDistance:20\nsimulationDistance:12\nfov:0.75\n';
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), own);
  await play(instance.id);
  assert.equal(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), own, 'not a byte changed');
  assert.equal(s.instances.get(instance.id).graphicsAuto, 'own');
  assert.deepEqual(toasts(), []);
});

test('services: settings taken from the official Minecraft are the player’s own – never swapped for a preset', async () => {
  const { s, play, toasts } = launcher();
  const instance = s.instances.create({ name: 'Import', mcVersion: '1.21.1', loader: 'vanilla' });
  s.instances.patchInternal(instance.id, { graphicsAuto: 'own' }); // (what importOptions marks – see services.js)
  await play(instance.id);
  assert.equal(options(instance).has('enableVsync'), false);
  assert.deepEqual(toasts(), []);
});

test('services: a computer without a real graphics card gets „Słaby komputer”, a strong one never „Jakość” (VSync)', async () => {
  const weak = launcher({ gpu: 'llvmpipe (LLVM 15.0.7, 256 bits)' });
  const a = weak.s.instances.create({ name: 'Stary', mcVersion: '1.21.1', loader: 'vanilla' });
  await weak.play(a.id);
  assert.equal(weak.s.instances.get(a.id).graphicsAuto, 'low');
  const strong = launcher({ gpu: 'NVIDIA GeForce RTX 4090' });
  const b = strong.s.instances.create({ name: 'Mocny', mcVersion: '1.21.1', loader: 'vanilla' });
  await strong.play(b.id);
  assert.notEqual(strong.s.instances.get(b.id).graphicsAuto, 'quality');
  assert.equal(options(b).get('enableVsync'), 'false');
});
