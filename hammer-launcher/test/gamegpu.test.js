'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { rendererOf, judge, shortName } = require('../src/main/gamegpu');
const { setGpuPreference, hybridGpu } = require('../src/main/optimizer');
const bench = require('../src/main/benchmark');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch, fabricJar } = require('./helpers');

test('the card the game draws on: Sodium’s „OpenGL Renderer” line – never a chat message that only looks like it', () => {
  assert.equal(rendererOf('[12:41:02] [Render thread/INFO]: OpenGL Renderer: Intel(R) UHD Graphics 620'), 'Intel(R) UHD Graphics 620');
  assert.equal(rendererOf('[12:41:02] [Render thread/INFO] (Sodium) OpenGL Renderer: NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2'), 'NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2', 'the plain console form');
  assert.equal(rendererOf('[Render thread/INFO]: OpenGL Renderer: llvmpipe (LLVM 15.0.7, 256 bits)'), 'llvmpipe (LLVM 15.0.7, 256 bits)', 'a line without the time');
  assert.equal(rendererOf('[12:41:02] [Render thread/INFO]: [CHAT] <Gracz> OpenGL Renderer: Intel'), null, 'anyone can write this in the chat');
  assert.equal(rendererOf('[12:41:02] [Render thread/WARN]: OpenGL Renderer: Intel'), null);
  assert.equal(rendererOf('[12:41:02] [Render thread/INFO]: OpenGL Vendor: Intel'), null);
  assert.equal(rendererOf('[12:41:02] [Render thread/INFO]: OpenGL Renderer: '), null);
  assert.equal(rendererOf(undefined), null);
  assert.equal(shortName('NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2'), 'NVIDIA GeForce RTX 3060 Laptop GPU');
  assert.equal(shortName('Intel(R) UHD Graphics 620'), 'Intel UHD Graphics 620');
});

test('a weak card while the computer has a fast one is „wrong” – the fast one or a single card is fine', () => {
  // The launcher's own list from Electron: "<vendor> <device>", sometimes with the vendor twice.
  const laptop = ['Intel(R) UHD Graphics 620', 'Intel Intel(R) UHD Graphics 620', 'NVIDIA NVIDIA GeForce RTX 3060 Laptop GPU'];
  assert.deepEqual(judge('Intel(R) UHD Graphics 620', laptop), { name: 'Intel UHD Graphics 620', kind: 'integrated', strong: 'NVIDIA GeForce RTX 3060 Laptop GPU', wrong: true });
  assert.equal(judge('NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2', laptop).wrong, false, 'the game got the fast card');
  assert.equal(judge('AMD Radeon(TM) Graphics', ['AMD Radeon(TM) Graphics', 'NVIDIA']).wrong, true, 'a Ryzen laptop with NVIDIA');
  const ultra = ['Intel(R) Arc(TM) Graphics', 'NVIDIA GeForce RTX 4060 Laptop GPU'];
  assert.deepEqual([judge('Intel(R) Arc(TM) Graphics', ultra).wrong, judge('Intel(R) Arc(TM) Graphics', ultra).strong, hybridGpu(ultra)], [true, 'NVIDIA GeForce RTX 4060 Laptop GPU', true], 'a Core Ultra laptop');
  assert.equal(judge('Intel(R) UHD Graphics', ['Intel(R) UHD Graphics']).wrong, false, 'only one card: nothing better to ask for');
  assert.equal(judge('Intel(R) UHD Graphics', []).wrong, false, 'the computer’s cards are not known');
  assert.equal(judge('GDI Generic', laptop).wrong, false, 'an unknown name is never called weak');
  assert.equal(hybridGpu(laptop), true);
  assert.equal(hybridGpu(['NVIDIA GeForce RTX 4070']), false);
  assert.equal(hybridGpu('Intel(R) UHD Graphics'), false);
});

test('Windows GPU switch: the path is written the way Windows looks it up (backslashes, no „..”)', async () => {
  const calls = [];
  const run = (cmd, args, opts, cb) => (calls.push(args), cb(null));
  await setGpuPreference('C:/Users/Gracz/AppData/Roaming/.hammer-launcher/runtime/java-21/bin/../bin/javaw.exe', { platform: 'win32', run });
  assert.equal(calls[0][calls[0].indexOf('/v') + 1], 'C:\\Users\\Gracz\\AppData\\Roaming\\.hammer-launcher\\runtime\\java-21\\bin\\javaw.exe');
});

test('FPS test advice: a weak card first, and VSync that drops a 60 Hz screen to 30 / 20', () => {
  const G = (renderDistance, maxFps, vsync = false) => ({ renderDistance, maxFps, vsync });
  const run = (more) => ({ at: 1, avg: 100, low1: 70, min: 40, max: 200, optimization: ['Sodium'], memoryMb: 4096, graphics: G(12, 260), ...more });
  const laptop = ['Intel(R) UHD Graphics 620', 'NVIDIA GeForce RTX 3060 Laptop GPU'];
  const weak = bench.advice(run({ avg: 28, low1: 18, gpu: 'Intel UHD Graphics 620' }), { graphics: G(12, 260), gpus: laptop });
  assert.equal(weak[0].kind, 'tip');
  assert.match(weak[0].text, /zintegrowanej karcie \(Intel UHD Graphics 620\), a komputer ma też NVIDIA GeForce RTX 3060 Laptop GPU/);
  assert.equal(bench.advice(run({ gpu: 'NVIDIA GeForce RTX 3060 Laptop GPU' }), { graphics: G(12, 260), gpus: laptop }).some((a) => /zintegrowanej/.test(a.text)), false);
  assert.equal(bench.advice(run({ gpu: 'Intel UHD Graphics 620' }), { graphics: G(12, 260) }).some((a) => /zintegrowanej/.test(a.text)), false, 'the computer’s cards not known: no guess');

  const synced = run({ avg: 27, low1: 19, graphics: G(16, 260, true) });
  const vs = bench.advice(synced, { graphics: G(16, 260, true), refreshHz: 60 });
  assert.equal(vs.length, 1, 'only what helps first – no second preset next to it');
  assert.deepEqual([vs[0].kind, vs[0].action], ['tip', { type: 'preset', preset: 'balanced' }]);
  assert.match(vs[0].text, /VSync jest włączony, a gra nie nadąża za ekranem \(60 Hz\) – wtedy FPS spada skokami, do 30 i 20/);
  assert.match(bench.advice(run({ avg: 59.5, graphics: G(16, 260, true) }), { graphics: G(16, 260, true), refreshHz: 60 })[0].text, /tak ma być/, 'at the screen’s rate VSync is fine');

  // The card goes into the test's history; older records without it stay as they were.
  const instance = { id: 'hammer', dir: tmpDir() };
  const saved = bench.record(instance, { ...run({ gpu: 'Intel UHD Graphics 620' }), at: 1_790_000_000_000 });
  assert.equal(saved.run.gpu, 'Intel UHD Graphics 620');
  assert.equal('gpu' in bench.cleanRun({ ...run(), at: 1_790_000_000_000 }), false);
});

/* ── through the services: a fake game on a laptop with two cards ── */

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.kill = () => child.emit('exit', null, 'SIGTERM');
  return child;
}

test('services: the game says which card it draws on – a weak one is told once per start, kept for Optymalizacja', async () => {
  const events = [];
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '3.0.1', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: mockFetch([]),
    clientDir,
    gpuInfo: () => ({ name: 'Intel(R) UHD Graphics 620', devices: ['Intel Intel(R) UHD Graphics 620', 'NVIDIA NVIDIA GeForce RTX 3060 Laptop GPU'] }),
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: 'C:\\hl\\runtime\\java-21\\bin\\javaw.exe', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  fs.writeFileSync(path.join(instance.dir, 'mods', 'sodium-0.6.0.jar'), fabricJar({ id: 'sodium', name: 'Sodium', version: '0.6.0' }));
  const gpuEvents = () => events.filter((e) => e.channel === 'game:gpu').map((e) => e.payload);

  assert.equal((await s.optimizerInfo(instance.id)).gameGpu, null, 'not known before the first start');
  await s.launch(instance.id);
  child.stdout.emit('data', '[12:41:01] [Render thread/INFO]: [CHAT] <x> OpenGL Renderer: NVIDIA\n');
  child.stdout.emit('data', '[12:41:02] [Render thread/INFO]: OpenGL Vendor: Intel\n[12:41:02] [Render thread/INFO]: OpenGL Renderer: Intel(R) UHD Graphics 620\n');
  child.stdout.emit('data', '[12:41:03] [Render thread/INFO]: OpenGL Renderer: Intel(R) UHD Graphics 620\n');
  assert.deepEqual(gpuEvents(), [{ instanceId: instance.id, name: 'Intel UHD Graphics 620', kind: 'integrated', strong: 'NVIDIA GeForce RTX 3060 Laptop GPU', wrong: true }], 'once per start, never from the chat');
  const info = await s.optimizerInfo(instance.id);
  assert.deepEqual([info.gameGpu.name, info.gameGpu.strong, info.gameGpu.wrong, info.gameGpu.java], ['Intel UHD Graphics 620', 'NVIDIA GeForce RTX 3060 Laptop GPU', true, 'C:\\hl\\runtime\\java-21\\bin\\javaw.exe']);
  child.emit('exit', 0, null);

  // Fixed in Windows: the next start draws on the fast card – the warning is gone.
  await s.launch(instance.id);
  child.stdout.emit('data', '[12:50:00] [Render thread/INFO]: OpenGL Renderer: NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2\n');
  assert.equal(gpuEvents().length, 2, 'a new start is checked again');
  assert.equal(gpuEvents()[1].wrong, false);
  const fixed = await s.optimizerInfo(instance.id);
  assert.deepEqual([fixed.gameGpu.name, fixed.gameGpu.wrong], ['NVIDIA GeForce RTX 3060 Laptop GPU', false]);
  child.emit('exit', 0, null);
});
