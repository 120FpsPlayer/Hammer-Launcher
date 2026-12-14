'use strict';

/* „Tryb laptopa” (src/main/laptop.js): lighter graphics for a game started on battery, and the player's own values
   back on mains power or with the switch off – never lost, and a value the player changed in the meantime stays. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createLaptop, planBattery, planMains, planRepair, batteryNote, cleanRecord, cleanLevel, PROFILES, LEVELS, NO_SHADERS, RECORD, SHADERS } = require('../src/main/laptop');
const { readIrisConfig } = require('../src/main/shaders');
const { presetOfOptions, presetValues } = require('../src/main/optimizer');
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
  assert.deepEqual(laptop.before(instance, { on: true, battery: true }), { applied: {}, shaders: false, note: null });
  assert.equal(read(instance), HEAVY);
});

test('batteryNote: names what was lightened', () => {
  assert.match(batteryNote({ maxFps: '60' }), /limit 60 FPS\. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu\.$/);
  assert.match(batteryNote({ simulationDistance: '6', entityShadows: 'false' }), /symulacja 6, mniej efektów/);
});

/* ── Off means off: a running game is told at once, and leftovers with no record are taken off ── */

test('liveOff / liveOn: what a running game is told – by what it holds now, not only by the file', () => {
  const laptop = createLaptop({ now: () => 5000 });
  const instance = instanceIn(HEAVY);
  // the switch is turned on while the game runs on battery
  const on = laptop.liveOn(instance);
  assert.deepEqual(on.set, { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1', entityShadows: 'false' });
  assert.equal(laptop.has(instance), true);
  assert.equal(read(instance), HEAVY, 'the file is the game’s to write');
  // told a second time (the cable wobbled): nothing new – the game holds the battery values already
  assert.deepEqual(laptop.liveOn(instance, on.set).set, {});
  assert.equal(laptop.has(instance), true);
  // off again before the game wrote its options: the file still says the player's values, the game holds the battery ones
  const off = laptop.liveOff(instance, on.set);
  assert.deepEqual(off.set, { maxFps: '260', renderDistance: '16', simulationDistance: '12', particles: '0', entityShadows: 'true' });
  assert.equal(laptop.has(instance), false);
  assert.equal(laptop.kept(instance), true, 'kept until the game has closed and its last write was checked');
  // and on once more: the player's values of the record are still the ones kept
  const again = laptop.liveOn(instance, off.set);
  assert.deepEqual(again.set, on.set);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(instance.dir, RECORD), 'utf8')).values, { maxFps: '260', renderDistance: '16', simulationDistance: '12', particles: '0', entityShadows: 'true' });
  // a key the player changed in the game during the battery session is theirs: it is not told back
  const played = instanceIn('maxFps:60\nrenderDistance:10\n');
  fs.mkdirSync(path.join(played.dir, '.hammer'), { recursive: true });
  fs.writeFileSync(path.join(played.dir, RECORD), JSON.stringify({ at: 1, values: { maxFps: null, renderDistance: '16' }, applied: { maxFps: '60', renderDistance: '8' } }));
  assert.deepEqual(laptop.liveOff(played).set, { maxFps: '120' }, 'a line that was not there: the game’s default');
  // no record, nothing to tell
  assert.deepEqual(createLaptop().liveOff(instanceIn(HEAVY)).set, {});
});

test('planRepair: battery values left with no record go back to the preset’s – only what a battery start writes, only upwards', () => {
  const balanced = presetValues('balanced', { refreshHz: 165 });
  const stuck = optionValues('maxFps:60\nrenderDistance:8\nsimulationDistance:6\nparticles:1\nentityShadows:false\n');
  assert.deepEqual(planRepair(stuck, balanced).write, { maxFps: '165', renderDistance: '12', simulationDistance: '8', entityShadows: 'true' });
  // a weak computer's preset: only the frame limit was the battery's doing
  assert.deepEqual(planRepair(stuck, presetValues('fps', {})).write, { maxFps: '260' });
  assert.deepEqual(planRepair(stuck, presetValues('low', { refreshHz: 60 })).write, {}, 'nothing heavier to give back');
  // values the player set lighter than the battery profile were never the battery's: they stay
  const lighter = optionValues('maxFps:60\nrenderDistance:4\nsimulationDistance:5\nparticles:2\nentityShadows:false\n');
  assert.deepEqual(planRepair(lighter, balanced).write, { maxFps: '165', entityShadows: 'true' });
  // not the battery's frame limit, or something heavier than the battery profile: these are the player's settings
  assert.deepEqual(planRepair(optionValues('maxFps:120\nrenderDistance:8\nsimulationDistance:6\nparticles:1\nentityShadows:false\n'), balanced).write, {});
  assert.deepEqual(planRepair(optionValues('maxFps:60\nrenderDistance:16\nsimulationDistance:6\nparticles:1\nentityShadows:false\n'), balanced).write, {});
  assert.deepEqual(planRepair(optionValues('maxFps:60\nrenderDistance:8\nsimulationDistance:6\nparticles:0\nentityShadows:false\n'), balanced).write, {});
  assert.deepEqual(planRepair(optionValues('lang:pl_pl\n'), balanced).write, {}, 'a fresh file');
  assert.deepEqual(planRepair(stuck, null).write, {});
});

test('repair: only without a record, and the preset is told by the keys the laptop mode never touches', () => {
  const laptop = createLaptop();
  const text = 'maxFps:60\nrenderDistance:8\nsimulationDistance:6\nparticles:2\nentityShadows:false\nbiomeBlendRadius:0\nao:false\nmipmapLevels:2\nentityDistanceScaling:0.75\nrenderClouds:"false"\nfov:0.25\n';
  assert.equal(presetOfOptions(optionValues(text)), 'fps');
  assert.equal(presetOfOptions(optionValues('biomeBlendRadius:5\nao:true\nmipmapLevels:4\n')), 'quality', 'a game version that writes fewer of the keys');
  assert.equal(presetOfOptions(optionValues('biomeBlendRadius:2\nao:true\nmipmapLevels:4\nentityDistanceScaling:1.0\nrenderClouds:"true"\n')), null, 'the game’s own defaults are no preset');
  assert.equal(presetOfOptions(optionValues('biomeBlendRadius:0\nao:false\n')), null, 'too little to tell');
  const instance = instanceIn(text);
  const baseline = (current) => presetValues(presetOfOptions(current), {});
  assert.deepEqual(laptop.repair(instance, baseline).changed, ['maxFps']);
  assert.equal(optionValues(read(instance)).get('maxFps'), '260');
  assert.equal(optionValues(read(instance)).get('renderDistance'), '8');
  assert.deepEqual(laptop.repair(instance, baseline).changed, [], 'nothing left to repair');
  // with a record the ordinary way back is taken – repair keeps out
  const recorded = instanceIn(HEAVY);
  laptop.before(recorded, { on: true, battery: true });
  let asked = 0;
  assert.deepEqual(laptop.repair(recorded, () => (asked += 1, presetValues('quality', {}))).changed, []);
  assert.equal(asked, 0);
  assert.equal(optionValues(read(recorded)).get('maxFps'), '60');
});

/* ── How strong: „Lekki” / „Oszczędny” / „Maks. bateria” (laptopLevel) ── */

const ALL_OPTIONS = (values) => `fov:0.25\n${Object.entries(values).map(([k, v]) => `${k}:${v}`).join('\n')}\n`;
const PLAYER = { maxFps: '260', renderDistance: '16', simulationDistance: '12', particles: '0', entityShadows: 'true' };
const LIGHT = { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1', entityShadows: 'false' };
const SAVER = { maxFps: '40', renderDistance: '7', simulationDistance: '5', particles: '1', entityShadows: 'false' };
const MAX = { maxFps: '30', renderDistance: '6', simulationDistance: '5', particles: '2', entityShadows: 'false' };
const five = (instance) => {
  const now = optionValues(read(instance));
  return Object.fromEntries(Object.keys(PLAYER).map((k) => [k, now.get(k)]));
};

test('settings: the strength is „Lekki” by default and only one of the three', () => {
  assert.equal(DEFAULT_SETTINGS.laptopLevel, 'light');
  assert.equal(sanitize({ laptopLevel: 'max' }).laptopLevel, 'max');
  assert.equal(sanitize({ laptopLevel: 'turbo' }).laptopLevel, 'light', 'an unknown one changes nothing');
  assert.equal(sanitize({ memoryMb: 2048 }, { ...DEFAULT_SETTINGS, laptopLevel: 'saver' }).laptopLevel, 'saver');
  assert.equal(cleanLevel('nic'), 'light');
  assert.deepEqual(LEVELS.map((l) => l.value), Object.keys(PROFILES));
});

test('the profiles: every one has the same five keys, each stronger one is at least as light, and the frame limits are tens', () => {
  const keys = Object.keys(PROFILES.light);
  for (const profile of Object.values(PROFILES)) assert.deepEqual(Object.keys(profile), keys);
  // (the game's frame limit moves in tens – 45 would be read as 40)
  for (const profile of Object.values(PROFILES)) assert.equal(profile.maxFps.max % 10, 0);
  assert.ok(PROFILES.light.maxFps.max > PROFILES.saver.maxFps.max && PROFILES.saver.maxFps.max > PROFILES.max.maxFps.max);
  assert.ok(PROFILES.light.renderDistance.max > PROFILES.saver.renderDistance.max && PROFILES.saver.renderDistance.max > PROFILES.max.renderDistance.max);
  assert.ok(PROFILES.max.particles.min >= PROFILES.saver.particles.min);
});

test('planBattery: each strength writes its own values – an unknown one is „Lekki”', () => {
  assert.deepEqual(planBattery(optionValues(HEAVY), null, 'light').write, LIGHT);
  assert.deepEqual(planBattery(optionValues(HEAVY), null, 'saver').write, SAVER);
  assert.deepEqual(planBattery(optionValues(HEAVY), null, 'max').write, MAX);
  assert.deepEqual(planBattery(optionValues(HEAVY), null, 'ultra').write, LIGHT);
  assert.deepEqual(planBattery(optionValues(HEAVY), null).write, LIGHT, 'as before the strengths were there');
});

test('the strength changed between two battery starts: worked out from the player’s own values, both ways – and mains power gives them back exactly', () => {
  const laptop = createLaptop();
  const instance = instanceIn(ALL_OPTIONS(PLAYER));
  laptop.before(instance, { on: true, battery: true, level: 'light' });
  assert.deepEqual(five(instance), LIGHT);
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  assert.deepEqual(five(instance), MAX, 'stronger: lower still');
  assert.deepEqual(cleanRecord(JSON.parse(fs.readFileSync(path.join(instance.dir, RECORD), 'utf8'))).values, PLAYER, 'the record still holds the player’s own');
  laptop.before(instance, { on: true, battery: true, level: 'saver' });
  assert.deepEqual(five(instance), SAVER, 'gentler: back up to what it asks');
  const res = laptop.before(instance, { on: true, battery: false, level: 'saver' });
  assert.deepEqual(five(instance), PLAYER);
  assert.equal(res.restored.length, 5);
  assert.ok(!fs.existsSync(path.join(instance.dir, RECORD)));
  assert.match(read(instance), /^fov:0\.25$/m, 'the rest of the file is untouched');
});

test('a gentler strength gives back a key it no longer asks anything of', () => {
  const laptop = createLaptop();
  // the player plays with a view of 7 and 50 frames: „Maks. bateria” lowers both, „Lekki” neither
  const mine = { maxFps: '50', renderDistance: '7', simulationDistance: '5', particles: '2', entityShadows: 'false' };
  const instance = instanceIn(ALL_OPTIONS(mine));
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  assert.deepEqual(five(instance), { ...mine, maxFps: '30', renderDistance: '6' });
  assert.equal(laptop.has(instance), true);
  const res = laptop.before(instance, { on: true, battery: true, level: 'light' });
  assert.deepEqual(five(instance), mine, '„Lekki” asks nothing of these values');
  assert.equal(res.note, null);
  assert.equal(laptop.has(instance), false, 'nothing is put aside any more');
});

test('a value the player changed during a battery session stays theirs whatever the strength', () => {
  const laptop = createLaptop();
  const instance = instanceIn(ALL_OPTIONS(PLAYER));
  laptop.before(instance, { on: true, battery: true, level: 'light' });
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), ALL_OPTIONS({ ...LIGHT, renderDistance: '12' })); // set in the game
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  assert.deepEqual(five(instance), { ...MAX, renderDistance: '12' });
  laptop.before(instance, { on: true, battery: false });
  assert.deepEqual(five(instance), { ...PLAYER, renderDistance: '12' });
});

test('the strength changed during a battery game (Hammer Client): the game is told – and a game that closed before it read the order is still put right', () => {
  const laptop = createLaptop();
  const instance = instanceIn(ALL_OPTIONS(PLAYER));
  laptop.before(instance, { on: true, battery: true, level: 'light' }); // the start on battery: the file holds „Lekki”
  // „Maks. bateria” picked while the game runs
  const stronger = laptop.liveOn(instance, null, 'max');
  assert.deepEqual(stronger.set, { maxFps: '30', renderDistance: '6', simulationDistance: '5', particles: '2' }, 'only what differs');
  assert.deepEqual(stronger.applied, MAX);
  // …then „Oszczędny”: by what the game holds now (what it was told), not by the file
  const gentler = laptop.liveOn(instance, stronger.set, 'saver');
  assert.deepEqual(gentler.set, { maxFps: '40', renderDistance: '7', particles: '1' });
  // the game closes without having read any of it: its file still holds „Lekki”
  assert.deepEqual(five(instance), LIGHT);
  // the next battery start knows these are the launcher's values, not the player's
  laptop.before(instance, { on: true, battery: true, level: 'saver' });
  assert.deepEqual(five(instance), SAVER);
  // and mains power gives the player's own back
  laptop.before(instance, { on: true, battery: false });
  assert.deepEqual(five(instance), PLAYER);
  assert.ok(!fs.existsSync(path.join(instance.dir, RECORD)));
});

test('a strength change the closed game never read does not strand the old battery values on mains power either', () => {
  const laptop = createLaptop();
  const instance = instanceIn(ALL_OPTIONS(PLAYER));
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  laptop.liveOn(instance, null, 'light'); // told to go up to „Lekki” – never read; the file keeps „Maks. bateria”
  assert.deepEqual(five(instance), MAX);
  laptop.before(instance, { on: true, battery: false });
  assert.deepEqual(five(instance), PLAYER);
});

test('a gentler strength during a game: a key it leaves alone goes back to the player’s value, and off still means off', () => {
  const laptop = createLaptop();
  const mine = { maxFps: '50', renderDistance: '7', simulationDistance: '12', particles: '0', entityShadows: 'true' };
  const instance = instanceIn(ALL_OPTIONS(mine));
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  const sent = laptop.liveOn(instance, null, 'light').set;
  assert.deepEqual(sent, { maxFps: '50', renderDistance: '7', simulationDistance: '6', particles: '1' });
  // stronger again: the keys given back are lowered again (they are not taken for the player's choice)
  const again = laptop.liveOn(instance, sent, 'max').set;
  assert.deepEqual(again, { maxFps: '30', renderDistance: '6', simulationDistance: '5', particles: '2' });
  // the switch off: everything the game holds goes back to the player's
  const off = laptop.liveOff(instance, { ...sent, ...again }).set;
  assert.deepEqual(off, mine);
});

/* ── Shaders on battery: „Oszczędny” and „Maks. bateria” start the game without the shader pack ── */

const withShaders = (instance, enabled = 'true', pack = 'ComplementaryReimagined.zip') => {
  fs.mkdirSync(path.join(instance.dir, 'config'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'config', 'iris.properties'), `#Iris\nshaderPack=${pack}\nenableShaders=${enabled}\ncolorSpace=SRGB\n`);
  return instance;
};
const iris = (instance) => readIrisConfig(instance.dir);

test('shaders on battery: off for the session with „Oszczędny” / „Maks. bateria”, on again at the first start on mains power', () => {
  assert.deepEqual([...NO_SHADERS], ['saver', 'max']);
  for (const level of ['saver', 'max']) {
    const laptop = createLaptop();
    const instance = withShaders(instanceIn(HEAVY));
    const res = laptop.before(instance, { on: true, battery: true, level });
    assert.equal(iris(instance).enableShaders, 'false', level);
    assert.equal(iris(instance).shaderPack, 'ComplementaryReimagined.zip', 'the pack itself stays');
    assert.equal(iris(instance).colorSpace, 'SRGB', 'and every other Iris setting');
    assert.equal(res.shaders, true);
    assert.match(res.note, /bez shaderów\. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu\.$/);
    assert.ok(fs.existsSync(path.join(instance.dir, SHADERS)));
    // a second battery start: still off, still written down
    assert.equal(laptop.before(instance, { on: true, battery: true, level }).shaders, true);
    const back = laptop.before(instance, { on: true, battery: false, level });
    assert.equal(iris(instance).enableShaders, 'true');
    assert.ok(back.restored.includes('shaders'));
    assert.equal(back.note, 'Laptop na zasilaczu – wróciły Twoje ustawienia grafiki.');
    assert.ok(!fs.existsSync(path.join(instance.dir, SHADERS)));
    assert.equal(laptop.has(instance), false);
  }
});

test('shaders on battery: „Lekki” leaves them alone – and going back to „Lekki” switches them on again', () => {
  const laptop = createLaptop();
  const instance = withShaders(instanceIn(HEAVY));
  const res = laptop.before(instance, { on: true, battery: true, level: 'light' });
  assert.equal(iris(instance).enableShaders, 'true');
  assert.equal(res.shaders, false);
  assert.doesNotMatch(res.note, /shader/);
  laptop.before(instance, { on: true, battery: true, level: 'max' });
  assert.equal(iris(instance).enableShaders, 'false');
  laptop.before(instance, { on: true, battery: true, level: 'light' });
  assert.equal(iris(instance).enableShaders, 'true');
  assert.ok(!fs.existsSync(path.join(instance.dir, SHADERS)));
});

test('shaders on battery: only the launcher’s own „off” is undone – the player’s choices stay', () => {
  const laptop = createLaptop();
  // the player keeps shaders off: nothing is written down, nothing is switched on later
  const off = withShaders(instanceIn(HEAVY), 'false');
  assert.equal(laptop.before(off, { on: true, battery: true, level: 'max' }).shaders, false);
  assert.ok(!fs.existsSync(path.join(off.dir, SHADERS)));
  laptop.before(off, { on: true, battery: false });
  assert.equal(iris(off).enableShaders, 'false');
  // the player switched them on in the game during the battery session: that stays, and nothing waits any more
  const on = withShaders(instanceIn(HEAVY));
  laptop.before(on, { on: true, battery: true, level: 'max' });
  withShaders(on, 'true');
  assert.deepEqual(laptop.before(on, { on: true, battery: false }).restored.filter((k) => k === 'shaders'), []);
  assert.equal(iris(on).enableShaders, 'true');
  assert.ok(!fs.existsSync(path.join(on.dir, SHADERS)));
  // the pack was removed in the meantime: shaders are not switched on with no pack
  const gone = withShaders(instanceIn(HEAVY));
  laptop.before(gone, { on: true, battery: true, level: 'max' });
  withShaders(gone, 'false', '');
  laptop.before(gone, { on: true, battery: false });
  assert.equal(iris(gone).enableShaders, 'false');
  assert.ok(!fs.existsSync(path.join(gone.dir, SHADERS)));
  // no Iris at all: nothing is created
  const plain = instanceIn(HEAVY);
  assert.equal(laptop.before(plain, { on: true, battery: true, level: 'max' }).shaders, false);
  assert.ok(!fs.existsSync(path.join(plain.dir, 'config', 'iris.properties')));
  assert.ok(!fs.existsSync(path.join(plain.dir, SHADERS)));
});

test('shaders on battery: the mode switched off gives them back at once – also when only shaders were changed', () => {
  const laptop = createLaptop();
  // graphics already light: the shader pack is the only thing the battery start changes
  const instance = withShaders(instanceIn('maxFps:30\nrenderDistance:6\nsimulationDistance:5\nparticles:2\nentityShadows:false\n'));
  const res = laptop.before(instance, { on: true, battery: true, level: 'max' });
  assert.deepEqual(res.applied, {});
  assert.equal(res.note, 'Laptop na baterii – na tę grę lżejsza grafika: bez shaderów. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu.');
  assert.equal(laptop.has(instance), true, 'something waits to go back');
  assert.equal(laptop.kept(instance), true);
  assert.deepEqual(laptop.restore(instance, { keep: true }).restored, ['shaders']);
  assert.equal(iris(instance).enableShaders, 'true');
  assert.equal(laptop.has(instance), false);
  // a running game with Hammer Client (liveOff): the file is put right for its next start
  const live = withShaders(instanceIn(HEAVY));
  laptop.before(live, { on: true, battery: true, level: 'saver' });
  laptop.liveOff(live, null);
  assert.equal(iris(live).enableShaders, 'true');
  assert.equal(laptop.has(live), false);
});
