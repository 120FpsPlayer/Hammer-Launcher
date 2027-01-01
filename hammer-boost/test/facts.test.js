'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { factsOf, judge, ratedSpeed, isIntegrated, isDedicated, cpuName, gpuName } = require('../src/main/facts');

const NOW = Date.parse('2026-12-31');
const gpu = (name, more = {}) => ({ name, driver: '1', date: '2026-12-01', pnp: 'PCI', vramMb: 8192, ...more });
const stick = (part, now, speed = now, more = {}) => ({ gb: 16, speed, now, type: 26, part, slot: 'DIMM', bank: 'BANK 0', ...more });
const base = { os: { name: 'Microsoft Windows 11 Pro', build: 26200, upHours: 5, totalMb: 32000 }, cpu: { name: 'Intel(R) Core(TM) i5-13400F', threads: 16 }, laptop: false, ram: [stick('F4-3200C16-8GVKB', 3200), stick('F4-3200C16-8GVKB', 3200)], gpus: [gpu('NVIDIA GeForce RTX 3060')], disks: [{ letter: 'C', gb: 500, freeGb: 200, media: 'SSD' }], nic: { guid: '{x}', index: 3, kind: 'cable', mbps: 1000, dns: '1.1.1.1' }, autotuning: 'Normal', vbs: { hvci: false }, pagefile: true, screens: [{ id: 'a', card: 'NVIDIA GeForce RTX 3060', w: 1920, h: 1080, hz: 144, maxHz: 144, main: true, all: [60, 144] }] };
const found = (change, more) => judge(factsOf({ ...base, ...change }, more), { now: NOW }).map((x) => x.id);

test('dobrze ustawiony komputer: nic do poprawy', () => assert.deepEqual(found({}), []));

test('prawdziwa szybkość pamięci z nazwy kości', () => {
  for (const [part, mhz] of [['F4-3600C16-8GVKC', 3600], ['F5-6000J3038F16GX2', 6000], ['CMK16GX4M2B3200C16', 3200], ['CMH32GX5M2B6000C36', 6000], ['KF432C16BB/8', 3200], ['KF560C36-16', 6000], ['KHX3200C16D4/8GX', 3200], ['BL8G32C16U4B.8FE', 3200], ['TEAMGROUP-UD4-3200', 3200], ['M471A1K43DB1-CTD', null], ['', null], [undefined, null]]) assert.equal(ratedSpeed(part), mhz, String(part));
});

test('co trzyma komputer, od najważniejszego', () => {
  assert.deepEqual(found({ ram: [stick('F4-3600C16-8GVKC', 2133), stick('F4-3600C16-8GVKC', 2133)] }), ['xmp']);
  assert.deepEqual(found({ ram: [stick('CT16G4DFRA32A', 3200)] }), ['single']);
  assert.deepEqual(found({ screens: [{ ...base.screens[0], hz: 60, maxHz: 165 }] }), ['hz']);
  assert.deepEqual(found({ screens: [{ ...base.screens[0], hz: 60, maxHz: 61 }] }), []);
  assert.deepEqual(found({ gpus: [gpu('NVIDIA GeForce RTX 3060'), gpu('Intel(R) UHD Graphics 730')], screens: [{ ...base.screens[0], card: 'Intel(R) UHD Graphics 730' }] }), ['cable']);
  assert.deepEqual(found({ laptop: true, gpus: [gpu('NVIDIA GeForce RTX 3060 Laptop GPU'), gpu('Intel(R) UHD Graphics')], screens: [{ ...base.screens[0], card: 'Intel(R) UHD Graphics' }], battery: { percent: 60, discharging: true } }), ['battery', 'laptopmode', 'mux']);
  assert.deepEqual(found({ autotuning: 'Disabled', nic: { ...base.nic, mbps: 100 } }), ['autotuning', 'slowcable']);
  assert.deepEqual(found({ nic: { ...base.nic, kind: 'wifi', mbps: 433 } }), ['wifi', 'location']);
  assert.deepEqual(found({ gpus: [gpu('NVIDIA GeForce RTX 3060', { date: '2025-12-01' })] }), ['driver']);
  assert.deepEqual(found({ disks: [{ letter: 'C', gb: 500, freeGb: 9 }, { letter: 'D', gb: 900, freeGb: 400, media: 'HDD' }] }, { games: [{ dir: 'D:\\Gry\\X' }] }), ['disk-C', 'hdd-D']);
  assert.deepEqual(found({ pagefile: false, vbs: { hvci: true }, os: { ...base.os, upHours: 400 } }), ['pagefile', 'uptime', 'hvci']);
  assert.deepEqual(found({ ram: [stick('', 2666, 2666, { gb: 8, type: 30, slot: 'Onboard' })] }), ['ram'], 'wlutowana pamięć: ani XMP, ani druga kość');
  // no false alarms
  assert.deepEqual(found({ ram: [stick('F4-3200C16-8GVKB', 1600), stick('F4-3200C16-8GVKB', 1600)] }), [], 'płyta podaje zegar, czyli połowę');
  assert.deepEqual(found({ laptop: true, ram: [stick('KF556S40IB-16', 5200), stick('KF556S40IB-16', 5200)] }), ['laptopmode'], 'laptop nie ma XMP');
  assert.equal(factsOf({ ...base, laptop: false, desktop: true, battery: { discharging: false } }).laptop, false, 'komputer z UPS-em to nie laptop');
  // what only the player can see: shown until „Zrobione”, with the steps of the maker of this very laptop
  const lap = (maker, checked = []) => judge(factsOf({ ...base, laptop: true, board: { maker } }), { now: NOW, checked });
  assert.deepEqual([lap('LENOVO')[0].id, lap('LENOVO', ['laptopmode']).length], ['laptopmode', 0]);
  assert.match(lap('LENOVO')[0].steps[0], /Fn \+ Q/);
  assert.match(lap('Nieznana firma')[0].steps[0], /producenta/);
  assert.ok(lap('ASUSTeK COMPUTER INC.')[0].proof.url.startsWith('https://'));
  assert.deepEqual(found({ running: ['explorer.exe', 'NVIDIA Overlay.exe'] }), ['nvfilters']);
  assert.deepEqual(found({ gpus: [gpu('Intel(R) Arc(TM) B580 Graphics')], screens: [{ ...base.screens[0], card: 'Intel(R) Arc(TM) B580 Graphics' }] }), ['arcbar']);
  // and what is new
  assert.deepEqual(found({ bar1: 256 }), ['rebar']);
  assert.deepEqual(found({ bar1: 16384 }), []);
  assert.deepEqual(found({ cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor' }, os: { ...base.os, build: 22631, patch: 3880 } }), ['ryzenwin']);
  assert.deepEqual(found({ cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor' }, os: { ...base.os, build: 22631, patch: 4460 } }), []);
  assert.deepEqual(found({ os: { ...base.os, build: 22631, patch: 3880 } }), [], 'Intela to nie dotyczy');
});

test('karty: w procesorze czy osobna', () => {
  for (const n of ['Intel(R) UHD Graphics 630', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics', 'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon 780M Graphics', 'Intel(R) Arc(TM) Graphics']) assert.deepEqual([isIntegrated(n), isDedicated(n)], [true, false], n);
  for (const n of ['NVIDIA GeForce GTX 1650', 'AMD Radeon RX 6600', 'AMD Radeon RX 580 Series', 'Intel(R) Arc(TM) A750 Graphics', 'Intel(R) Arc(TM) B580 Graphics', 'NVIDIA GeForce RTX 5070 Laptop GPU']) assert.deepEqual([isIntegrated(n), isDedicated(n)], [false, true], n);
  const f = factsOf({ ...base, gpus: [gpu('Parsec Virtual Display Adapter', { pnp: 'ROOT' }), gpu('AMD Radeon(TM) Graphics'), gpu('NVIDIA GeForce RTX 4070')] });
  assert.deepEqual([f.gpus.length, f.gpu.name, f.frameGenCard, f.hagsCard, f.onlyIntegrated], [2, 'GeForce RTX 4070', true, true, false]);
  assert.equal(factsOf({ ...base, cpu: { name: 'AMD Ryzen 9 7950X3D 16-Core Processor' } }).twoHalves, true);
  for (const n of ['AMD Ryzen 9 9955HX3D 16-Core Processor', 'AMD Ryzen 9 7945HX3D', 'AMD Ryzen 9 9950X 16-Core Processor']) assert.equal(factsOf({ ...base, cpu: { name: n } }).twoHalves, true, n);
  for (const n of ['AMD Ryzen 9 7950X 16-Core Processor', 'AMD Ryzen 7 9700X', 'AMD Ryzen 9 9955HX']) assert.equal(factsOf({ ...base, cpu: { name: n } }).twoHalves, false, n);
  assert.equal(factsOf({ ...base, cpu: { name: 'AMD Ryzen 7 7800X3D 8-Core Processor' } }).twoHalves, false);
});

test('HAGS: mówi sam Windows; domysł z nazwy tylko, gdy milczy', () => {
  const on = (hags, name = 'NVIDIA GeForce RTX 3060') => factsOf({ ...base, gpus: [gpu(name)], hags });
  assert.deepEqual([on([{ name: 'NVIDIA GeForce RTX 3060', can: true, on: true }]).hagsOn, on([{ name: 'NVIDIA GeForce RTX 3060', can: false, on: false }]).hagsCard], [true, false]);
  assert.deepEqual([on([], 'AMD Radeon RX 6700 XT').hagsCard, on([], 'AMD Radeon RX 7800 XT').hagsCard, on([], 'AMD Radeon RX 9070 XT').hagsCard], [false, true, true]);
});
test('nazwy po ludzku', () => {
  assert.equal(cpuName('13th Gen Intel(R) Core(TM) i7-13700K'), 'Intel Core i7-13700K');
  assert.equal(cpuName('AMD Ryzen 5 5600X 6-Core Processor             '), 'AMD Ryzen 5 5600X');
  assert.equal(cpuName('AMD Ryzen 7 5700U with Radeon Graphics'), 'AMD Ryzen 7 5700U');
  assert.equal(gpuName('AMD Radeon(TM) RX 6700 XT'), 'Radeon RX 6700 XT');
});

test('jedna rzecz zamiast listy: to samo', () => {
  const f = factsOf({ ...base, ram: base.ram[0], gpus: base.gpus[0], disks: base.disks[0], screens: { ...base.screens[0], all: 144 } });
  assert.deepEqual([f.ramGb, f.gpus.length, f.disks.length, f.screens[0].all], [16, 1, 1, [144]]);
});

test('Windows, który prawie nic nie powiedział, niczego nie psuje', () => {
  for (const p of [null, {}, { gpus: [] }, { screens: null, ram: null }]) assert.deepEqual(judge(factsOf(p), { now: NOW }), []);
});
