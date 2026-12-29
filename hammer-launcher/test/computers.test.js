'use strict';

/* Many real computers and screens at once: whatever a player has – an old laptop with 4 GB, a Ryzen with a weak chip in the
   processor, a tower with two cards, a 4K screen at 300 % – the launcher's advice must make sense and its window must fit. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { recommend, classifyGpu, hybridGpu, weakComputer, presetValues, autoPreset, OPTION_PRESETS } = require('../src/main/optimizer');
const { recommendMemory, weakMemory } = require('../src/main/jvm');
const { uiZoom, startSize, leastSize, MIN, MAX } = require('../src/main/uizoom');

const GB = 1024 ** 3;
/** [what it is, memory as Windows reports it (GB), threads, graphics cards, the screen's Hz, the kind of card, advised graphics]. */
const COMPUTERS = [
  ['a netbook from 2012', 3.9, 2, ['Intel(R) HD Graphics 3000'], 60, 'integrated', 'low'],
  ['an old school PC, driver missing', 3.8, 4, ['Microsoft Basic Render Driver'], 60, 'software', 'low'],
  ['a cheap laptop', 7.8, 4, ['Intel(R) UHD Graphics 600'], 60, 'integrated', 'fps'],
  ['a laptop with a Ryzen 5 and its chip', 15.3, 12, ['AMD Radeon(TM) Graphics'], 60, 'integrated', 'fps'],
  ['a laptop with an i5 and Iris Xe', 15.7, 12, ['Intel(R) Iris(R) Xe Graphics'], 60, 'integrated', 'fps'],
  ['a new Core Ultra laptop', 31.5, 22, ['Intel(R) Arc(TM) Graphics'], 120, 'integrated', 'fps'],
  ['a Core Ultra 200V laptop', 31.6, 8, ['Intel(R) Arc(TM) 140V GPU (16GB)'], 120, 'integrated', 'fps'],
  ['a gaming laptop, two cards', 15.8, 16, ['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 4060 Laptop GPU'], 144, 'highend', 'balanced'],
  ['a gaming laptop, two cards from AMD', 15.4, 16, ['AMD Radeon(TM) Graphics', 'NVIDIA GeForce RTX 3050 Laptop GPU'], 144, 'highend', 'balanced'],
  ['an old gaming PC', 15.9, 8, ['NVIDIA GeForce GTX 970'], 60, 'dedicated', 'balanced'],
  ['a PC with a GTX 1050 Ti', 7.9, 8, ['NVIDIA GeForce GTX 1050 Ti'], 75, 'dedicated', 'fps'],
  ['a PC with an RX 580', 15.9, 12, ['Radeon RX 580 Series'], 75, 'dedicated', 'balanced'],
  ['a PC with an Arc card', 31.9, 16, ['Intel(R) Arc(TM) A750 Graphics'], 144, 'highend', 'quality'],
  ['a strong PC', 31.9, 24, ['AMD Radeon RX 7800 XT'], 240, 'highend', 'quality'],
  ['a strong PC with four threads', 31.9, 4, ['NVIDIA GeForce RTX 3060'], 60, 'highend', 'fps'],
  ['a PC that names no card', 15.9, 8, [], null, 'unknown', 'balanced'],
  ['a virtual machine', 5.9, 2, ['VMware SVGA 3D'], null, 'unknown', 'low'],
  ['a workstation', 127.8, 64, ['NVIDIA RTX A4000'], 60, 'highend', 'quality'],
];

test('every computer gets advice that fits it: graphics, memory, no VSync where it would halve the frames', () => {
  for (const [what, gb, cpuCores, gpu, refreshHz, kind, graphics] of COMPUTERS) {
    const totalMem = Math.round(gb * GB);
    assert.equal(classifyGpu(gpu), kind, what);
    for (const loader of ['vanilla', 'fabric', 'neoforge']) {
      for (const modCount of [0, 35, 180]) {
        for (const javaMajor of [8, 17, 21, 25]) {
          const said = recommend({ totalMem, cpuCores, javaMajor, gpu, refreshHz }, { loader }, modCount);
          const about = `${what}, ${loader}, ${modCount} mods, Java ${javaMajor}`;
          assert.equal(said.optionsPreset, graphics, about);
          // the game gets at least a gigabyte and never more than half of what there is – Windows needs its share
          assert.ok(said.memoryMb >= 1024 && said.memoryMb <= (gb * 1024) / 2 + 1, `${about}: ${said.memoryMb} MB`);
          assert.equal(said.memoryMb % 256, 0, about);
          assert.ok(weakMemory(totalMem, { modCount, loader }) <= recommendMemory(totalMem, { modCount, loader }), about);
          if (javaMajor < 17) assert.notEqual(said.jvmPreset, 'zgc', about);
          assert.ok(said.reasons.length && said.reasons.every((r) => r.title && r.text && !/undefined|NaN|null/.test(`${r.title} ${r.text}`)), about);
        }
      }
    }
    // the first start writes settings by itself: never with VSync, which drops a late frame to half the FPS
    const first = autoPreset(recommend({ totalMem, cpuCores, javaMajor: 21, gpu, refreshHz }, { loader: 'fabric' }, 0).optionsPreset);
    for (const mcVersion of ['1.8.9', '1.16.5', '1.20.1', '1.21.4', '26.4.1']) {
      const values = presetValues(first, { refreshHz, mcVersion });
      assert.equal(values.enableVsync, 'false', `${what} ${mcVersion}`);
      const fps = Number(values.maxFps);
      assert.ok(fps >= 30 && fps <= 260, `${what} ${mcVersion}: ${values.maxFps}`);
      if (refreshHz && first !== 'low') assert.ok(fps >= Math.min(120, refreshHz), `${what}: the limit is not under what the screen shows`);
    }
    // „Słaby komp / laptop” is offered to who needs it, never to a strong PC
    const weak = weakComputer({ totalMem, cpuCores, gpu });
    assert.equal(weak, gb <= 8.5 || cpuCores <= 4 || ['integrated', 'software'].includes(kind), what);
    assert.equal(hybridGpu(gpu), gpu.length > 1, what);
  }
  assert.deepEqual(Object.keys(OPTION_PRESETS).sort(), ['balanced', 'fps', 'low', 'quality']);
});

/** Screens as they are sold, with every scaling Windows offers for them (percent). */
const SCREENS = [
  [1280, 720, [100]], [1366, 768, [100, 125]], [1440, 900, [100, 125]], [1600, 900, [100, 125, 150]], [1920, 1080, [100, 125, 150, 175]], [1920, 1200, [100, 125, 150, 175]],
  [2160, 1440, [125, 150, 175]], [2256, 1504, [150, 175]], [2560, 1080, [100]], [2560, 1440, [100, 125, 150, 175, 200]], [2560, 1600, [100, 125, 150, 175, 200]], [2736, 1824, [150, 175, 200]],
  [2880, 1800, [150, 175, 200]], [3440, 1440, [100, 125, 150]], [3840, 1600, [100, 125]], [3840, 2160, [100, 125, 150, 175, 200, 225, 250, 300]], [5120, 1440, [100, 125]], [5120, 2880, [200, 250]],
  [1080, 1920, [100, 125]], // a screen standing on its side
];
const TASKBAR = 48;

test('the window fits every screen at every scaling: nothing under the taskbar, enough room for the pages, letters one can read', () => {
  const rooms = [];
  for (const [wide, high, scales] of SCREENS) {
    for (const percent of scales) {
      const scale = percent / 100;
      const area = { width: Math.floor(wide / scale), height: Math.floor(high / scale) - TASKBAR };
      const about = `${wide}×${high} at ${percent}%`;
      const [start, least] = [startSize(area), leastSize(area)];
      assert.ok(start.width <= area.width && start.height <= area.height, `${about}: opens at ${start.width}×${start.height} of ${area.width}×${area.height}`);
      assert.ok(least.width <= start.width && least.height <= start.height, about);
      for (const [name, size] of [['as it opens', start], ['maximised', area], ['as small as it goes', least]]) {
        const zoom = uiZoom(size.width, size.height, scale);
        assert.ok(zoom >= MIN && zoom <= MAX, `${about} ${name}: ${zoom}`);
        // letters of 12 px stay at least as big as on a screen without scaling
        assert.ok(zoom * scale >= 1 - 1e-9, `${about} ${name}: letters at ${Math.round(zoom * scale * 100)} %`);
        rooms.push([`${about} ${name}`, Math.round(size.width / zoom), Math.round(size.height / zoom)]);
      }
    }
  }
  // what a page gets to draw in: never less than this (the pages are looked at in these sizes – test/renderer-layout.test.js)
  const narrow = rooms.filter(([, w, h]) => w < 1020 || h < 600);
  assert.deepEqual(narrow.filter(([what]) => !/1080×1920|1366×768 at 125/.test(what)).slice(0, 6), []);
  assert.ok(rooms.length > 150);
});
