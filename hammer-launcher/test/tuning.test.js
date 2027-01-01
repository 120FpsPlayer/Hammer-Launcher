'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const tuning = require('../src/main/tuning');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

const OPTIONS = 'version:4440\nlang:pl_pl\nrenderDistance:12\nmaxFps:120\nenableVsync:true\nrenderClouds:"fancy"\nentityShadows:true\nentityDistanceScaling:1.0\nkey_key.jump:key.keyboard.space\n';
const RESULT = {
  v: 1, mc: '1.21.4', version: '4.0.1', goal: 144, before: [82.4, 51.2], after: [151.3, 96.1],
  taken: [{ id: 'clouds_off', gain: 0.21 }, { id: 'shadows', gain: 0.04 }, { id: 'glass', gain: 0.06 }], useless: [{ id: 'particles_fewer', gain: 0.001 }],
  old: { clouds: 'fancy', entityShadows: 'true', renderDistance: '12', glass: '70' }, now: { clouds: 'off', entityShadows: 'false', renderDistance: '8', glass: '0' },
};

function instanceDir() {
  const instance = { id: 'hammer', name: 'Hammer', dir: tmpDir(), mcVersion: '1.21.4', loader: 'fabric' };
  fs.mkdirSync(path.join(instance.dir, 'config', 'hammerclient'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), OPTIONS);
  fs.writeFileSync(path.join(instance.dir, 'config', 'hammerclient.json'), JSON.stringify({ glassBlur: 55, profile: 'default', profiles: { default: { modules: { sky: { enabled: true } } } } }));
  return instance;
}
const write = (instance, result) => fs.writeFileSync(tuning.resultFile(instance), JSON.stringify(result));

test('„Dostrój”: one argument, and nothing but a number in it', () => {
  assert.deepEqual([0, -4, 'x', null, 60, 144, 12, 999, '75'].map(tuning.clampGoal), [0, 0, 0, 0, 60, 144, 30, 360, 75]);
  assert.deepEqual(tuning.withTuning({ extraJVMArgs: ['-Xa'] }, '60 -Dx=y').extraJVMArgs, ['-Xa', '-Dhammerclient.tune=0']);
  assert.deepEqual(tuning.withTuning({}, 144).extraJVMArgs, ['-Dhammerclient.tune=144']);
  assert.equal(tuning.clientTunes({ available: true, version: '3.0.6' }), false);
  assert.equal(tuning.clientTunes({ available: true, version: '4.0.1' }), true);
});

test('„Dostrój”: only a real, fresh result counts', () => {
  const i = instanceDir();
  assert.deepEqual(tuning.take(i), { ok: false, reason: 'missing' });
  for (const bad of ['nie json', '[]', JSON.stringify({ ...RESULT, v: 2, finishedAt: 5 }), JSON.stringify({ ...RESULT, before: [0, 1], finishedAt: 5 }), JSON.stringify({ ...RESULT, after: [1], finishedAt: 5 })]) {
    fs.writeFileSync(tuning.resultFile(i), bad);
    assert.equal(tuning.take(i).reason, 'malformed', bad.slice(0, 30));
    assert.equal(fs.existsSync(tuning.resultFile(i)), false, 'the file is gone either way');
  }
  write(i, { ...RESULT, finishedAt: 1000 });
  assert.equal(tuning.take(i, { since: 2000 }).reason, 'stale');
  // what is not ours never comes through
  write(i, { ...RESULT, finishedAt: 3000, now: { clouds: 'off', __proto__x: 'y', 'key_key.jump': 'z', renderDistance: '8; rm' }, taken: [{ id: '<b>', gain: 0.5 }, { id: 'shadows', gain: 4 }, { id: 'glass', gain: 0.06 }] });
  const r = tuning.take(i, { since: 2000, world: 'Nasz świat', worldName: 'Nasz świat' }).result;
  assert.deepEqual(r.now, { clouds: 'off' });
  assert.deepEqual(r.taken, [{ id: 'glass', gain: 0.06 }]);
  assert.deepEqual([tuning.last(i).after, tuning.last(i).worldName, tuning.last(i).undone], [[151.3, 96.1], 'Nasz świat', false]);
});

test('„Cofnij”: every changed setting is spelled as the game had it, the rest stays the player\'s', () => {
  const i = instanceDir();
  tuning.before(i);
  // the game wrote its new settings; the player has changed a key and the shadows since
  fs.writeFileSync(path.join(i.dir, 'options.txt'), OPTIONS.replace('renderDistance:12', 'renderDistance:8').replace('"fancy"', '"false"').replace('entityShadows:true', 'entityShadows:false').replace('key.keyboard.space', 'key.keyboard.b'));
  fs.writeFileSync(path.join(i.dir, 'config', 'hammerclient.json'), JSON.stringify({ glassBlur: 0, hudScale: 2, profile: 'default', profiles: { default: { modules: { sky: { enabled: false } } } } }));
  write(i, { ...RESULT, old: { ...RESULT.old, 'm.sky': '1' }, now: { ...RESULT.now, 'm.sky': '0' }, finishedAt: 3000 });
  assert.equal(tuning.take(i, { since: 1 }).ok, true);
  assert.deepEqual(tuning.undo(i).sort(), ['clouds', 'entityShadows', 'glass', 'm.sky', 'renderDistance']);
  assert.equal(fs.readFileSync(path.join(i.dir, 'options.txt'), 'utf8'), OPTIONS.replace('key.keyboard.space', 'key.keyboard.b'));
  const mod = JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient.json'), 'utf8'));
  assert.deepEqual([mod.glassBlur, mod.hudScale, mod.profiles.default.modules.sky.enabled], [55, 2, true]);
  assert.equal(tuning.last(i).undone, true);
  assert.deepEqual(tuning.undo(i), [], 'once');
});

test('„Cofnij”: the world\u2019s own resolution – the module as it was before; never touched before = off', () => {
  const tuned = (was) => {
    const i = instanceDir();
    const file = path.join(i.dir, 'config', 'hammerclient.json');
    const save = (modules) => fs.writeFileSync(file, JSON.stringify({ profile: 'default', profiles: { default: { modules } } }));
    save(was ? { worldsize: was } : {});
    tuning.before(i);
    write(i, { ...RESULT, finishedAt: 3000, old: { world: '100' }, now: { world: '75' }, taken: [{ id: 'world_75', gain: 0.3 }] });
    save({ worldsize: { enabled: true, settings: { world_size: 75 } }, sky: { enabled: true } });
    assert.deepEqual(tuning.take(i, { since: 1 }).result.now, { world: '75' });
    assert.deepEqual(tuning.undo(i), ['world']);
    const modules = JSON.parse(fs.readFileSync(file, 'utf8')).profiles.default.modules;
    assert.equal(modules.sky.enabled, true);
    return modules.worldsize;
  };
  assert.deepEqual(tuned({ enabled: false, settings: { world_size: 90 } }), { enabled: false, settings: { world_size: 90 } });
  assert.deepEqual(tuned(null), { enabled: false, settings: { world_size: 75 } });
});

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', null, 'SIGTERM');
  return child;
}

test('services: „Dostrój” starts the game into the world, takes the result, and can be undone', async () => {
  const events = [];
  const launched = [];
  let child = null;
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '4.0.1', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  const me = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [me], launchAuth: async () => ({ ...me, accessToken: 'token' }) },
    emit: (channel, payload) => events.push({ channel, payload }),
    fetchFn: mockFetch([]),
    clientDir,
    display: () => ({ refreshHz: 144 }),
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async (options) => (launched.push(options), (child = fakeChild())),
  });
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.mkdirSync(path.join(instance.dir, 'saves', 'Nasz świat'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), OPTIONS);
  const info = await s.benchmark.info(instance.id);
  assert.deepEqual([info.tunes, info.screenHz, info.tuned], [true, 144, null]);
  await s.benchmark.start(instance.id, { world: 'Nasz świat', worldName: 'Nasz świat', tune: 144 });
  assert.equal(launched[0].extraJVMArgs.at(-1), '-Dhammerclient.tune=144');
  assert.equal(launched[0].extraJVMArgs.some((a) => a.includes('benchmark')), false);
  assert.deepEqual(launched[0].extraMCArgs, ['--quickPlaySingleplayer', 'Nasz świat']);
  assert.throws(() => s.benchmark.undoTuning(instance.id), /Najpierw zamknij grę/);
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), OPTIONS.replace('renderDistance:12', 'renderDistance:8'));
  fs.mkdirSync(path.join(instance.dir, 'config', 'hammerclient'), { recursive: true });
  write(instance, { ...RESULT, finishedAt: Date.now() + 90_000 });
  child.emit('exit', 0, null);
  const [done] = events.filter((e) => e.channel === 'benchmark:done').map((e) => e.payload);
  assert.deepEqual([done.ok, done.tuning.before[0], done.tuning.after[0], done.tuning.worldName], [true, 82.4, 151.3, 'Nasz świat']);
  assert.equal(s.instances.get(instance.id).graphicsAuto, 'own', 'no preset goes over it by itself');
  assert.deepEqual((await s.benchmark.info(instance.id)).history, [], 'no FPS test of its own');
  assert.ok(s.benchmark.undoTuning(instance.id).back >= 1);
  assert.match(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), /^renderDistance:12$/m);
  // closed before it was through
  await s.benchmark.start(instance.id, { world: 'Nasz świat', tune: 0 });
  child.emit('exit', 0, null);
  const second = events.filter((e) => e.channel === 'benchmark:done')[1].payload;
  assert.deepEqual([second.ok, second.tuned, second.reason], [false, true, 'missing']);
});
