'use strict';

/* „Pełny ekran” used to go to the game as --fullscreen. Minecraft then makes its first window 854 × 480 large on the whole
   monitor: the monitor changes its resolution for a moment and Windows squeezes the windows of every other program (the
   owner, 29 December: „jak włącza się Minecraft, to wszystkie inne aplikacje robią się małe”). Now it is a line in the
   game's own options: the game opens a window and goes full screen by itself, in the desktop's own resolution. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { optionValues } = require('../src/main/gameoptions');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

test('„Pełny ekran”: a line in the game\'s options, never --fullscreen; off again it gives the window back once, and F11 in the game is the player\'s own', async () => {
  let child = null;
  let asked = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: () => {},
    fetchFn: mockFetch([]),
    gpuInfo: () => ({ name: 'NVIDIA GeForce RTX 4060', devices: [] }),
    display: () => ({ refreshHz: 60 }),
    prepareFn: async () => ({ versionId: '1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async (options) => {
      asked = options;
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'vanilla' });
  const file = path.join(instance.dir, 'options.txt');
  const full = () => optionValues(fs.readFileSync(file, 'utf8')).get('fullscreen');
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
  };
  const setFull = (fullscreen) => s.settings.set({ resolution: { ...s.settings.get().resolution, fullscreen } });

  setFull(true);
  await play();
  assert.equal(full(), 'true');
  assert.deepEqual(asked.resolution, { width: 1280, height: 720 }, 'the first window is a window');
  // left with F11 in the game: the launcher's switch still says full screen
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('fullscreen:true', 'fullscreen:false'));
  await play();
  assert.equal(full(), 'true');
  // switched off: a window again – once; what the player does with F11 afterwards stays
  setFull(false);
  await play();
  assert.equal(full(), 'false');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('fullscreen:false', 'fullscreen:true'));
  await play();
  assert.equal(full(), 'true');
});
