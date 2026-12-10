'use strict';

/* „Tryb laptopa” (src/main/laptop.js): lighter graphics for a game started on battery, and the player's own values
   back on mains power or with the switch off – never lost, and a value the player changed in the meantime stays. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createLaptop, planBattery, planMains, batteryNote, cleanRecord, RECORD } = require('../src/main/laptop');
const { optionValues } = require('../src/main/gameoptions');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');
const { tmpDir } = require('./helpers');

const HEAVY = 'version:3955\nmaxFps:260\nrenderDistance:16\nsimulationDistance:12\nparticles:0\nentityShadows:true\nfov:0.25\nkey_key.jump:key.keyboard.space\n';
const instanceIn = (text) => {
  const dir = tmpDir();
  if (text != null) fs.writeFileSync(path.join(dir, 'options.txt'), text);
  return { id: 'laptop', name: 'Laptop', dir };
};
const read = (instance) => fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8');

test('settings: „Tryb laptopa” is on by default and kept as a yes / no', () => {
  assert.equal(DEFAULT_SETTINGS.laptopMode, true);
  assert.equal(sanitize({ laptopMode: 0 }).laptopMode, false);
  assert.equal(sanitize({ laptopMode: 'tak' }).laptopMode, true);
  assert.equal(sanitize({ memoryMb: 2048 }, { ...DEFAULT_SETTINGS, laptopMode: false }).laptopMode, false, 'a patch without it does not touch it');
});

test('planBattery: heavier values are lowered and kept; light ones and missing defaults are judged right', () => {
  const plan = planBattery(optionValues(HEAVY), null);
  assert.deepEqual(plan.write, { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1', entityShadows: 'false' });
  assert.deepEqual(plan.record.values, { maxFps: '260', renderDistance: '16', simulationDistance: '12', particles: '0', entityShadows: 'true' });
  // already light: nothing to do
  const light = planBattery(optionValues('maxFps:30\nrenderDistance:6\nsimulationDistance:5\nparticles:2\nentityShadows:false\n'), null);
  assert.deepEqual(light.write, {});
  assert.equal(light.record, null);
  // missing lines count as the game's defaults (120 FPS, 12 chunks …) – and come back as missing
  const fresh = planBattery(optionValues('lang:pl_pl\n'), null);
  assert.equal(fresh.write.maxFps, '60');
  assert.equal(fresh.record.values.maxFps, null);
});

test('planMains: only keys still at the battery value go back – the player’s own change stays', () => {
  const record = { at: 1, values: { maxFps: '260', renderDistance: '16', particles: null }, applied: { maxFps: '60', renderDistance: '8', particles: '1' } };
  const { write, restored } = planMains(optionValues('maxFps:60\nrenderDistance:10\nparticles:1\n'), record);
  assert.deepEqual(write, { maxFps: '260', particles: null });
  assert.deepEqual(restored, ['maxFps', 'particles']);
  assert.deepEqual(planMains(new Map(), null), { write: {}, restored: [] });
  assert.equal(cleanRecord({ values: { maxFps: 5 }, applied: { maxFps: '60' } }), null, 'a broken record is no record');
  assert.equal(cleanRecord('nonsense'), null);
});

test('a battery start, a second battery start and a mains start: the player’s values come back exactly', () => {
  let now = 1000;
  const laptop = createLaptop({ now: () => now });
  const instance = instanceIn(HEAVY);
  const first = laptop.before(instance, { on: true, battery: true });
  assert.match(first.note, /^Laptop na baterii – na tę grę lżejsza grafika: limit 60 FPS, zasięg widzenia 8, mniej efektów\./);
  const options = optionValues(read(instance));
  assert.equal(options.get('maxFps'), '60');
  assert.equal(options.get('renderDistance'), '8');
  assert.equal(options.get('fov'), '0.25', 'other keys untouched');
  assert.equal(options.get('key_key.jump'), 'key.keyboard.space');
  assert.ok(laptop.has(instance));
  const record = JSON.parse(fs.readFileSync(path.join(instance.dir, RECORD), 'utf8'));
  assert.equal(record.at, 1000);
  assert.equal(record.values.maxFps, '260');

  // a second start on battery: the record keeps the player's values (not the battery ones), the note is said again
  now = 2000;
  const second = laptop.before(instance, { on: true, battery: true });
  assert.ok(second.note);
  assert.equal(JSON.parse(fs.readFileSync(path.join(instance.dir, RECORD), 'utf8')).values.maxFps, '260');

  // mains power: everything as it was
  const back = laptop.before(instance, { on: true, battery: false });
  assert.equal(back.note, 'Laptop na zasilaczu – wróciły Twoje ustawienia grafiki.');
  assert.equal(read(instance), HEAVY, 'byte for byte the file from before');
  assert.equal(laptop.has(instance), false);
  // and nothing more to say next time
  assert.equal(laptop.before(instance, { on: true, battery: false }).note, null);
});

test('a value the player changed in the game during a battery session is their choice', () => {
  const laptop = createLaptop();
  const instance = instanceIn(HEAVY);
  laptop.before(instance, { on: true, battery: true });
  // the player set the render distance to 12 in the game (the game rewrote options.txt)
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), read(instance).replace('renderDistance:8', 'renderDistance:12'));
  // next battery start: render distance is left alone, the rest stays light
  laptop.before(instance, { on: true, battery: true });
  assert.equal(optionValues(read(instance)).get('renderDistance'), '12');
  assert.equal(optionValues(read(instance)).get('maxFps'), '60');
  laptop.restore(instance);
  const after = optionValues(read(instance));
  assert.equal(after.get('renderDistance'), '12', 'the player’s own choice');
  assert.equal(after.get('maxFps'), '260', 'the rest is theirs again');
});

test('the switch off puts the values back; a game started without a record changes nothing', () => {
  const laptop = createLaptop();
  const instance = instanceIn(HEAVY);
  laptop.before(instance, { on: true, battery: true });
  const off = laptop.before(instance, { on: false, battery: true });
  assert.ok(off.note);
  assert.equal(read(instance), HEAVY);
  const untouched = instanceIn(HEAVY);
  assert.deepEqual(laptop.before(untouched, { on: true, battery: false }), { restored: [], note: null });
  assert.equal(read(untouched), HEAVY);
  assert.equal(fs.existsSync(path.join(untouched.dir, '.hammer')), false);
});

test('a new instance on battery: lines that were not there are taken out again on mains power', () => {
  const laptop = createLaptop();
  const instance = instanceIn('lang:pl_pl\nonboardAccessibility:false\n');
  laptop.before(instance, { on: true, battery: true });
  assert.match(read(instance), /maxFps:60/);
  laptop.before(instance, { on: true, battery: false });
  assert.equal(read(instance), 'lang:pl_pl\nonboardAccessibility:false\n');
});

test('never throws: a file that cannot be written leaves everything as it was', () => {
  const laptop = createLaptop();
  const instance = instanceIn(HEAVY);
  // .hammer is a file – the record cannot be written, so options.txt is not touched either
  fs.writeFileSync(path.join(instance.dir, '.hammer'), 'x');
  assert.deepEqual(laptop.before(instance, { on: true, battery: true }), { applied: {}, note: null });
  assert.equal(read(instance), HEAVY);
});

test('batteryNote: names what was lightened', () => {
  assert.match(batteryNote({ maxFps: '60' }), /limit 60 FPS\. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu\.$/);
  assert.match(batteryNote({ simulationDistance: '6', entityShadows: 'false' }), /symulacja 6, mniej efektów/);
});
