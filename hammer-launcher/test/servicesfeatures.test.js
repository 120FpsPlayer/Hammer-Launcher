'use strict';

/* The new tools inside the services: „Tryb laptopa” at a real start, the servers the Jump List offers, „Szybkie
   ustawienia gry” refused under a running game, an import from another launcher with its progress like „Duplikuj”,
   and the screenshot editor's save. No network – a vanilla instance and fake starts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { optionValues } = require('../src/main/gameoptions');
const { writeNbt, tag } = require('../src/main/nbt');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: 'acc', name: 'Gracz', uuid: '0123456789abcdef0123456789abcdef' };

/** client: a Fabric instance with Hammer Client in it (a running game then takes orders from the launcher). */
function launcher({ battery = false, importPlaces = { minecraft: null, dirs: [] }, onEmit = null, client = false, onPrepare = null, powerRun = null, mediaSource = null } = {}) {
  const power = { battery };
  const events = [];
  const games = [];
  const clientDir = client ? tmpDir('hc') : null;
  if (client) {
    fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.8.1', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
    fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  }
  const services = createServices({
    clientDir,
    root: tmpDir(),
    config: { server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => {
      events.push({ channel, payload });
      onEmit?.(channel, payload);
    },
    fetchFn: async () => Promise.reject(new Error('offline')),
    prepareFn: async () => {
      onPrepare?.(services);
      return { versionId: client ? 'fabric-loader-0.16.10-1.21.1' : '1.21.1', javaPath: '/java/bin/java', javaMajor: 21 };
    },
    launchFn: async () => {
      const child = new EventEmitter();
      child.kill = () => child.emit('exit', 0, null);
      games.push(child);
      return child;
    },
    onBattery: () => power.battery,
    mediaSource,
    squarePicture: mediaSource ? (bytes) => bytes : null,
    powerRun,
    powerPlatform: powerRun ? 'win32' : 'linux',
    importPlaces,
    versionsApi: { minecraftVersions: async () => [{ id: '1.21.1' }], loaderVersions: async () => [{ version: '0.16.9' }] },
  });
  const instance = services.instances.create({ name: 'Laptop', mcVersion: '1.21.1', loader: client ? 'fabric' : 'vanilla' });
  if (client) fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), 'maxFps:260\nrenderDistance:16\nfov:0.25\n');
  const toasts = () => events.filter((e) => e.channel === 'toast').map((e) => e.payload.text);
  const play = async (opts) => {
    await services.launch(instance.id, opts);
    const options = optionValues(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'));
    games.at(-1).emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 20));
    return options;
  };
  /** What the launcher told the running game to set (the "options" of its hammerclient-launcher.json) – null: nothing. */
  const order = () => JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8')).options ?? null;
  const close = async () => {
    games.at(-1).emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 20));
  };
  return { services, instance, power, events, toasts, play, games, order, close };
}

const PLAYERS = { maxFps: '260', renderDistance: '16', simulationDistance: '12', particles: '0', entityShadows: 'true' };
const BATTERY = { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1', entityShadows: 'false' };

test('Tryb laptopa at a start: lighter on battery with a note, the player’s values back on mains power', async () => {
  const { instance, power, toasts, play } = launcher({ battery: true });
  const onBattery = await play();
  assert.equal(onBattery.get('maxFps'), '60');
  assert.equal(onBattery.get('renderDistance'), '8');
  assert.equal(onBattery.get('fov'), '0.25');
  assert.match(toasts().at(-1), /^Laptop na baterii/);
  power.battery = false;
  const onMains = await play();
  assert.equal(onMains.get('maxFps'), '260');
  assert.equal(onMains.get('renderDistance'), '16');
  assert.match(toasts().at(-1), /^Laptop na zasilaczu/);
  assert.equal(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), 'maxFps:260\nrenderDistance:16\nfov:0.25\n');
});

test('„Muzyka w grze”: a game with Hammer Client gets the song it asks for, the switch takes it away, nothing stays behind', async () => {
  let handlers = null;
  const mediaSource = { supported: true, start: (h) => { handlers = h; }, stop: () => { handlers = null; }, cover: () => {} };
  const { services, instance, close } = launcher({ client: true, mediaSource });
  const file = (name) => path.join(instance.dir, 'config', name);
  const answer = () => JSON.parse(fs.readFileSync(file('hammerclient-nowplaying.json'), 'utf8'));
  await services.launch(instance.id);
  fs.writeFileSync(file('hammerclient-music.json'), JSON.stringify({ want: true, lyrics: false, at: Date.now() }));
  for (let i = 0; i < 40 && !handlers; i += 1) await new Promise((done) => setTimeout(done, 100));
  assert.ok(handlers, 'the launcher heard the wish');
  handlers.sessions([{ id: 'Spotify.exe', source: { name: null }, track: { title: 'Neonowa noc', artist: 'Hammer Beats', durationMs: 204000 }, playback: { status: 'Playing', positionMs: 1000 } }], Date.now());
  assert.deepEqual([answer().status, answer().title, answer().playing], ['ok', 'Neonowa noc', true]);
  services.settings.set({ musicInGame: false });
  assert.equal(answer().status, 'off');
  assert.equal(handlers, null, 'nobody asks Windows any more');
  await close();
  assert.equal(fs.existsSync(file('hammerclient-nowplaying.json')), false);
  assert.equal(fs.existsSync(file('hammerclient-music.json')), false);
});

test('Tryb laptopa: switched off → nothing lighter at a start, and values put aside come back at once', async () => {
  const { services, instance, toasts, play } = launcher({ battery: true });
  await play();
  assert.equal(services.laptop.has(instance.id), true);
  services.settings.set({ laptopMode: false });
  assert.equal(services.laptop.has(instance.id), false);
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – wróciły Twoje ustawienia grafiki.');
  assert.equal(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'), 'maxFps:260\nrenderDistance:16\nfov:0.25\n');
  const count = toasts().length;
  const options = await play();
  assert.equal(options.get('maxFps'), '260', 'the switch is off – the battery changes nothing');
  assert.equal(toasts().filter((t) => /Laptop/.test(t)).length, toasts().slice(0, count).filter((t) => /Laptop/.test(t)).length);
});

test('Tryb laptopa switched off during a game: the player’s values come back when that game closes', async () => {
  const { services, instance, toasts, games } = launcher({ battery: true });
  const file = path.join(instance.dir, 'options.txt');
  await services.launch(instance.id);
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '60');
  services.settings.set({ laptopMode: false });
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – Twoje ustawienia grafiki wrócą, gdy zamkniesz grę.');
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '60', 'a running game is not touched');
  // Minecraft writes its options once more as it closes – the battery values it still holds
  fs.writeFileSync(file, 'maxFps:60\nrenderDistance:8\nfov:0.25\nsimulationDistance:6\nparticles:1\nentityShadows:false\n');
  games.at(-1).emit('exit', 0, null);
  await new Promise((r) => setTimeout(r, 20));
  const after = optionValues(fs.readFileSync(file, 'utf8'));
  assert.equal(after.get('maxFps'), '260');
  assert.equal(after.get('renderDistance'), '16');
  assert.equal(after.get('fov'), '0.25');
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – wróciły Twoje ustawienia grafiki.');
  assert.equal(services.laptop.has(instance.id), false);
});

test('Tryb laptopa switched off while a game the launcher does not know of runs: the next start puts the values back again', async () => {
  const { services, instance, play } = launcher({ battery: true });
  const file = path.join(instance.dir, 'options.txt');
  await play();
  services.settings.set({ laptopMode: false });
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '260');
  // that game closes and writes the battery values over the restored ones
  fs.writeFileSync(file, 'maxFps:60\nrenderDistance:8\nfov:0.25\n');
  const options = await play();
  assert.equal(options.get('maxFps'), '260', 'the start checked the restore and put the values back again');
  assert.equal(options.get('renderDistance'), '16');
  // and with the switch on again, a battery start lowers them again – not taken for the player's own choice
  services.settings.set({ laptopMode: true });
  const again = await play();
  assert.equal(again.get('maxFps'), '60');
});

test('Tryb laptopa switched off during a game with Hammer Client: the game is told at once – off means off', async () => {
  const { services, instance, toasts, order, close } = launcher({ battery: true, client: true });
  const file = path.join(instance.dir, 'options.txt');
  await services.launch(instance.id);
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '60');
  assert.equal(order(), null, 'a start gives no order');
  services.settings.set({ laptopMode: false });
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – Twoje ustawienia grafiki wróciły, także w otwartej grze.');
  // (the lines that were not in the file before come back as the game's own defaults – a running game needs a value)
  assert.deepEqual(order().set, PLAYERS);
  assert.ok(order().id > 0);
  assert.equal(services.laptop.has(instance.id), false);
  // Hammer Client set them and the game wrote its options: nothing is left to do when it closes
  fs.writeFileSync(file, 'maxFps:260\nrenderDistance:16\nfov:0.25\nsimulationDistance:12\nparticles:0\nentityShadows:true\n');
  const count = toasts().length;
  await close();
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '260');
  assert.equal(toasts().length, count, 'nothing more to say');
  assert.ok(!fs.existsSync(path.join(instance.dir, '.hammer', 'laptop.json')), 'no record stays behind');
  // the next start: the order of the game before is not in the file any more, and the battery changes nothing
  await services.launch(instance.id);
  assert.equal(order(), null);
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '260');
  await close();
});

test('Tryb laptopa switched off during a game whose Hammer Client did not carry the order out: the values still come back when it closes', async () => {
  const { services, instance, toasts, close } = launcher({ battery: true, client: true });
  const file = path.join(instance.dir, 'options.txt');
  await services.launch(instance.id);
  services.settings.set({ laptopMode: false });
  // an older Hammer Client: the game closes with the battery values it still holds
  fs.writeFileSync(file, 'maxFps:60\nrenderDistance:8\nfov:0.25\nsimulationDistance:6\nparticles:1\nentityShadows:false\n');
  await close();
  const after = optionValues(fs.readFileSync(file, 'utf8'));
  assert.equal(after.get('maxFps'), '260');
  assert.equal(after.get('renderDistance'), '16');
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – wróciły Twoje ustawienia grafiki.');
});

test('Tryb laptopa switched on during a battery game with Hammer Client: lighter at once – and off again before the game saved anything', async () => {
  const { services, instance, toasts, order, close } = launcher({ battery: true, client: true });
  const file = path.join(instance.dir, 'options.txt');
  services.settings.set({ laptopMode: false });
  await services.launch(instance.id);
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '260', 'off: the start changed nothing');
  services.settings.set({ laptopMode: true });
  assert.match(toasts().at(-1), /^Tryb laptopa włączony – laptop jest na baterii, więc otwarta gra przechodzi na lżejszą grafikę\./);
  assert.deepEqual(order().set, BATTERY);
  assert.equal(services.laptop.has(instance.id), true, 'the player’s values are put aside');
  const first = order().id;
  // off again at once: the game has not written its options yet (the file still holds the player's values) –
  // the launcher knows what it told the game and takes it back
  services.settings.set({ laptopMode: false });
  assert.deepEqual(order().set, PLAYERS);
  assert.ok(order().id > first, 'a new order');
  assert.equal(toasts().at(-1), 'Tryb laptopa wyłączony – Twoje ustawienia grafiki wróciły, także w otwartej grze.');
  await close();
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '260');
  assert.ok(!fs.existsSync(path.join(instance.dir, '.hammer', 'laptop.json')));
});

test('Tryb laptopa follows the power cable while a game with Hammer Client runs – after the cable has settled', async (t) => {
  const { services, instance, power, toasts, order, close } = launcher({ battery: false, client: true });
  await services.launch(instance.id);
  assert.equal(order(), null);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // pulled out, in again, out again within a moment: one decision, by where the cable is in the end
  power.battery = true;
  services.laptop.power();
  power.battery = false;
  services.laptop.power();
  power.battery = true;
  services.laptop.power();
  t.mock.timers.tick(2900);
  assert.equal(order(), null, 'still settling');
  t.mock.timers.tick(200);
  assert.deepEqual(order().set, BATTERY);
  assert.match(toasts().at(-1), /^Laptop na baterii – otwarta gra przechodzi na lżejszą grafikę\./);
  // plugged in again
  power.battery = false;
  services.laptop.power();
  t.mock.timers.tick(3100);
  assert.deepEqual(order().set, PLAYERS);
  assert.equal(toasts().at(-1), 'Laptop na zasilaczu – w otwartej grze wróciły Twoje ustawienia grafiki.');
  // with the switch off the cable changes nothing
  services.settings.set({ laptopMode: false });
  const before = order().id;
  power.battery = true;
  services.laptop.power();
  t.mock.timers.tick(3100);
  assert.equal(order().id, before);
  t.mock.timers.reset();
  await close();
  assert.equal(optionValues(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8')).get('maxFps'), '260');
});

test('Tryb laptopa: the switch turned off while a start is being prepared – that start is not made lighter', async () => {
  const { instance, toasts, play } = launcher({ battery: true, onPrepare: (services) => services.settings.set({ laptopMode: false }) });
  const options = await play();
  assert.equal(options.get('maxFps'), '260');
  assert.equal(toasts().filter((t) => /^Laptop na baterii/.test(t)).length, 0);
  assert.ok(!fs.existsSync(path.join(instance.dir, '.hammer', 'laptop.json')));
});

test('Tryb laptopa off at the launcher’s start: a record left behind gives the player’s values back', () => {
  const { services, instance, toasts } = launcher({ battery: true });
  const file = path.join(instance.dir, 'options.txt');
  services.settings.set({ laptopMode: false });
  // the launcher was closed while a battery game ran: the record and the battery values are still there
  fs.mkdirSync(path.join(instance.dir, '.hammer'), { recursive: true });
  fs.writeFileSync(path.join(instance.dir, '.hammer', 'laptop.json'), JSON.stringify({ at: 1, values: { maxFps: '260', renderDistance: '16' }, applied: { maxFps: '60', renderDistance: '8' } }));
  fs.writeFileSync(file, 'maxFps:60\nrenderDistance:8\nfov:0.25\n');
  services.laptop.start();
  assert.equal(fs.readFileSync(file, 'utf8'), 'maxFps:260\nrenderDistance:16\nfov:0.25\n');
  assert.equal(toasts().at(-1), 'Tryb laptopa jest wyłączony – wróciły Twoje ustawienia grafiki.');
  assert.equal(services.laptop.has(instance.id), false);
  // with the switch on the start touches nothing
  const other = launcher({ battery: true });
  fs.mkdirSync(path.join(other.instance.dir, '.hammer'), { recursive: true });
  fs.writeFileSync(path.join(other.instance.dir, '.hammer', 'laptop.json'), JSON.stringify({ at: 1, values: { maxFps: '260' }, applied: { maxFps: '60' } }));
  fs.writeFileSync(path.join(other.instance.dir, 'options.txt'), 'maxFps:60\n');
  other.services.laptop.start();
  assert.equal(fs.readFileSync(path.join(other.instance.dir, 'options.txt'), 'utf8'), 'maxFps:60\n');
  assert.equal(other.services.laptop.has(other.instance.id), true);
});

test('Tryb laptopa off: battery values an old version left behind with no record are taken off – once', () => {
  const { services, instance, toasts } = launcher({ battery: true });
  const file = path.join(instance.dir, 'options.txt');
  // Hammer Launcher 1.0.5: the switch was turned off during a game, the closing game wrote its battery values for good
  const stuck = 'maxFps:60\nrenderDistance:8\nsimulationDistance:6\nparticles:1\nentityShadows:false\nfov:0.25\nbiomeBlendRadius:2\nao:true\nmipmapLevels:4\nentityDistanceScaling:1.0\nrenderClouds:"fast"\n';
  fs.writeFileSync(file, stuck);
  // while the switch is on nothing is touched (on battery a start finds nothing to lower, either)
  services.laptop.start();
  assert.equal(fs.readFileSync(file, 'utf8'), stuck);
  services.settings.set({ laptopMode: false });
  const after = optionValues(fs.readFileSync(file, 'utf8'));
  // the instance is on the „Zrównoważony” preset (the keys the laptop mode never touches say so): its numbers are back
  assert.equal(after.get('maxFps'), '144');
  assert.equal(after.get('renderDistance'), '12');
  assert.equal(after.get('simulationDistance'), '8');
  assert.equal(after.get('entityShadows'), 'true');
  assert.equal(after.get('particles'), '1');
  assert.equal(after.get('fov'), '0.25');
  assert.equal(toasts().at(-1), 'Tryb laptopa jest wyłączony – z instancji „Laptop” zdjęta lżejsza grafika, która po nim została (limit 60 FPS, krótszy zasięg widzenia).');
  assert.equal(services.settings.get().laptopCleaned, true);
  // once: the same numbers set by hand later are the player's own
  fs.writeFileSync(file, stuck);
  services.settings.set({ laptopMode: true });
  services.settings.set({ laptopMode: false });
  services.laptop.start();
  assert.equal(fs.readFileSync(file, 'utf8'), stuck);
});

test('Tryb laptopa off at the launcher’s start: leftovers in an instance on no preset get the graphics advised for this computer', () => {
  const { services, instance } = launcher({ battery: false });
  const file = path.join(instance.dir, 'options.txt');
  services.settings.set({ laptopMode: false });
  services.settings.set({ laptopCleaned: false });
  fs.writeFileSync(file, 'maxFps:60\nrenderDistance:8\nsimulationDistance:6\nparticles:1\nentityShadows:false\nfov:0.25\n');
  services.laptop.start();
  const after = optionValues(fs.readFileSync(file, 'utf8'));
  assert.ok(Number(after.get('maxFps')) >= 120, 'the 60 FPS limit is gone');
  assert.ok(Number(after.get('renderDistance')) >= 8, 'never lighter than it was');
  assert.equal(after.get('fov'), '0.25');
  assert.equal(services.settings.get().laptopCleaned, true);
});

test('a start into a server is remembered for the Jump List – newest first, one per address', async () => {
  const { services, instance, play } = launcher();
  await play({ server: 'MC.Example.net' });
  await play({ server: 'play.example.org:25566' });
  await play({ server: 'mc.example.net' });
  assert.deepEqual(services.settings.get().recentServers.map((s) => [s.instance, s.address]), [
    [instance.id, 'mc.example.net'],
    [instance.id, 'play.example.org:25566'],
  ]);
});

test('Szybkie ustawienia gry: read and saved; refused while the game runs; only what changed is written', async () => {
  const { services, instance, games } = launcher();
  const read = services.gameOptions.read(instance.id);
  assert.equal(read.fov, 80);
  assert.equal(read.running, false);
  const saved = services.gameOptions.write(instance.id, { ...read, fov: 90, keys: { ...read.keys, 'key.jump': 'key.keyboard.j' } });
  assert.equal(saved.fov, 90);
  assert.equal(saved.changed, 2);
  const text = fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8');
  // (a file the game has not written yet names a key only with a version line – else the game drops all of it, gameoptions.js)
  assert.equal(text, 'maxFps:260\nrenderDistance:16\nfov:0.5\nversion:1631\nkey_key.jump:key.keyboard.j\n');
  assert.equal(services.gameOptions.write(instance.id, saved).changed, 0, 'saving again changes nothing');
  await services.launch(instance.id);
  assert.equal(services.gameOptions.read(instance.id).running, true);
  assert.throws(() => services.gameOptions.write(instance.id, { fov: 70 }), /Najpierw zamknij grę/);
  games.at(-1).emit('exit', 0, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(services.gameOptions.write(instance.id, { fov: 70 }).fov, 70);
});

test('Import z innych launcherów: the new instance is on the list at once, marked, with a bar that ends', async () => {
  const dir = tmpDir();
  const prism = path.join(dir, 'instances', 'Fabric');
  fs.mkdirSync(path.join(prism, '.minecraft', 'mods'), { recursive: true });
  fs.writeFileSync(path.join(prism, 'instance.cfg'), '[General]\nname=Fabric z Prisma\n');
  fs.writeFileSync(path.join(prism, 'mmc-pack.json'), JSON.stringify({ components: [{ uid: 'net.minecraft', version: '1.21.1' }, { uid: 'net.fabricmc.fabric-loader', version: '0.16.9' }] }));
  fs.writeFileSync(path.join(prism, '.minecraft', 'mods', 'sodium.jar'), 'jar');
  // the instance exists (marked) while its files are copied – looked at the moment the window hears about it
  let seenPending = null;
  let look = () => null;
  const { services, events } = launcher({
    importPlaces: { minecraft: null, dirs: [{ kind: 'prism', dir }] },
    onEmit: (channel) => {
      if (channel === 'instances:changed' && seenPending === null) seenPending = look();
    },
  });
  look = () => services.instances.list().find((i) => i.name === 'Fabric z Prisma')?.pending ?? null;
  const [found] = await services.importer.scan();
  assert.equal(found.name, 'Fabric z Prisma');
  const res = await services.importer.install(found.token);
  assert.equal(seenPending, 'copy');
  assert.equal(res.instance.loader, 'fabric');
  assert.equal(services.instances.list().find((i) => i.id === res.instance.id).pending, undefined);
  assert.ok(fs.existsSync(path.join(res.instance.dir, 'mods', 'sodium.jar')));
  const bars = events.filter((e) => e.channel === 'task:progress');
  assert.deepEqual(bars.at(-1).payload, { scope: 'copy', instanceId: res.instance.id, label: 'Import instancji „Fabric z Prisma”', done: 1, total: 1 });
  assert.ok(events.some((e) => e.channel === 'instances:changed' && e.payload.instanceId === res.instance.id));
});

test('Import: a plain Minecraft gets Fabric with Hammer Client where the mod runs – without the tick it stays plain', async () => {
  const mc = path.join(tmpDir(), '.minecraft');
  fs.mkdirSync(path.join(mc, 'saves'), { recursive: true });
  fs.writeFileSync(path.join(mc, 'options.txt'), 'version:3955\nkey_key.jump:key.keyboard.space\n');
  const { services } = launcher({ client: true, importPlaces: { minecraft: mc, dirs: [{ kind: 'official', dir: mc }] } });
  const [found] = await services.importer.scan();
  assert.equal(found.loader, 'vanilla');
  assert.equal((await services.importer.install(found.token, { mc: '1.21.1' })).instance.loader, 'fabric');
  assert.equal((await services.importer.install(found.token, { mc: '1.21.1', hammerClient: false })).instance.loader, 'vanilla');
});

test('GRAJ while mods are still being installed waits its turn, and so does the installing while a game is being prepared', async () => {
  let go;
  const gate = new Promise((r) => (go = r));
  let refused = null;
  const { services, instance, games, close } = launcher({ client: true, onPrepare: (s) => (refused = s.applyOptimization(instance.id, { mods: true }).then(() => null, (err) => err.message)) });
  services.content.identify = async () => 0;
  const list = services.modrinth.versions;
  services.modrinth.versions = async () => (await gate, []);
  const work = services.applyOptimization(instance.id, { mods: true });
  await assert.rejects(services.launch(instance.id), /Poczekaj, aż launcher skończy instalację modów – potem uruchom grę/);
  assert.equal(games.length, 0);
  go();
  await work.catch(() => null);
  services.modrinth.versions = list;
  await services.launch(instance.id);
  assert.equal(games.length, 1, 'afterwards it starts');
  assert.match(await refused, /Gra właśnie się przygotowuje/);
  await close();
});

test('„Z innego klienta”: worlds, settings and packs into an instance – one bar, notes on what failed, never under a running game', async () => {
  const dir = tmpDir();
  const mc = path.join(dir, '.minecraft');
  const level = zlib.gzipSync(writeNbt({ name: '', type: 'compound', value: new Map([['Data', tag.compound({ LevelName: tag.string('Survival'), Version: tag.compound({ Name: tag.string('99.1') }) })]]) }, { gzip: false }));
  for (const [file, data] of [['saves/Survival/level.dat', level], ['options.txt', 'version:3955\nkey_key.jump:key.keyboard.space\n'], ['resourcepacks/a.zip', 'zip']]) {
    fs.mkdirSync(path.dirname(path.join(mc, file)), { recursive: true });
    fs.writeFileSync(path.join(mc, file), data);
  }
  const { services, instance, events, games } = launcher({ importPlaces: { minecraft: mc, dirs: [{ kind: 'official', dir: mc }] } });
  const [place] = await services.bring.list(instance.id);
  assert.deepEqual([place.main, place.worlds, place.options, place.resourcepacks], [true, 1, true, 1]);
  assert.deepEqual((await services.bring.worlds(instance.id, place.token)).map((w) => [w.name, w.newer]), [['Survival', true]]);
  const res = await services.bring.take(instance.id, place.token, { worlds: ['Survival', 'nie ma'], options: true, resourcepacks: true, servers: true });
  assert.deepEqual([res.copied.map((c) => c.folder), res.failed.map((f) => f.folder), res.packs, res.servers, res.errors], [['Survival'], ['nie ma'], { copied: 1, skipped: 0 }, { found: false, added: 0, skipped: 0 }, []]);
  assert.ok(fs.existsSync(path.join(instance.dir, 'saves', 'Survival', 'level.dat')) && fs.existsSync(path.join(instance.dir, 'resourcepacks', 'a.zip')));
  assert.equal(services.instances.get(instance.id).graphicsAuto, 'own', 'their settings are theirs: no preset over them');
  assert.ok(events.filter((e) => e.channel === 'task:progress').every((e) => e.payload.scope === 'bring'));
  await services.launch(instance.id);
  await assert.rejects(services.bring.take(instance.id, place.token, { worlds: ['Survival'] }), /Zamknij|gra/i);
  games.at(-1).emit('exit', 0, null);
});

/* ── whose game it is, and the last word about it ── */

test('another account picked while a game is being prepared: the game, its look, Sezon and the play time stay the first one’s', async () => {
  const ALA = { id: `${'a'.repeat(12)}4${'a'.repeat(19)}`, name: 'Ala' };
  const BARTEK = { id: `${'b'.repeat(12)}4${'b'.repeat(19)}`, name: 'Bartek' };
  const keys = plusKeys();
  const code = keys.code({ mc: ALA.id });
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '3.0.5', jars: [{ file: 'x.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'x.jar'), 'jar');
  const clock = { now: Date.now() };
  const calls = [];
  let gate = Promise.resolve();
  const fetchFn = async (url, init = {}) => {
    const route = String(url).replace('https://hammerclient.com/api/launcher', '');
    const body = init.body ? JSON.parse(init.body) : null;
    const who = init.headers?.['x-hammer-session']?.split('.')[1] ?? (init.headers?.authorization === `Bearer ${code}` ? 'Ala+' : null);
    calls.push([route, who, body]);
    const json = (data) => new Response(JSON.stringify(data), { status: 200 });
    if (route === '/session') {
      const me = [ALA, BARTEK].find((a) => init.headers['x-minecraft-token'] === `token-${a.name}`);
      return json({ session: `HL1.${me.name}.podpis`, mc: me.id, name: me.name, until: Date.now() + 9e8 });
    }
    if (route === '/link') return json({ linked: true, discord: { name: 'x' } });
    if (route === '/season/play' || route === '/playtime') return await gate, json({ me: null, added: body.minutes, total: body.minutes });
    return new Response('{"error":"x"}', { status: 404 });
  };
  let started = null;
  let during = () => {};
  const s = createServices({
    root: tmpDir(), config: { website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } }, clientDir, fetchFn, now: () => clock.now,
    accounts: { list: () => [ALA, BARTEK], launchAuth: async (id) => { const a = [ALA, BARTEK].find((x) => x.id === id) ?? ALA; return { ...a, accessToken: `token-${a.name}` }; } },
    prepareFn: async () => (during(), { versionId: 'v', javaPath: '/j', javaMajor: 21 }),
    launchFn: async (o) => { started = o; const c = new EventEmitter(); c.kill = () => c.emit('exit', 0, null); return c; },
    versionsApi: { minecraftVersions: async () => [{ id: '1.21.1' }], loaderVersions: async () => [{ version: '0.16.9' }] },
  });
  s.plus.activate(code);
  s.settings.set({ selectedAccount: ALA.id });
  await s.plus.setCosmetic('wings', 'angel');
  const instance = s.instances.create({ name: 'H', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-1.jar'), 'api');
  const file = () => JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  during = () => s.settings.set({ selectedAccount: BARTEK.id }); // the player picks the other account while files are still being checked
  await s.launch(instance.id);
  assert.match(JSON.stringify(started), /"Ala"/);
  assert.deepEqual([file().plus.active, file().cosmetics?.wings], [true, 'angel'], 'Ala plays, so the game hears of Ala’s Hammer+ and wings');
  s.settings.set({ selectedAccount: ALA.id });
  await s.plus.setCosmetic('wings', 'dragon');
  assert.equal(file().cosmetics.wings, 'dragon', 'and follows her again once she is picked');
  s.settings.set({ selectedAccount: BARTEK.id });

  // „Zamknij launcher po wyjściu z gry”: the last minutes of Sezon and the play time are said first
  let open;
  gate = new Promise((r) => (open = r));
  clock.now += 7 * 60_000;
  s.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0, playedMs: 7 * 60_000 });
  let done = false;
  const work = s.afterSessions().then(() => (done = true));
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual([done, s.quitWork()], [false, 'cloud']);
  open();
  await work;
  assert.equal(s.quitWork(), null);
  assert.deepEqual(calls.filter(([route]) => ['/season/play', '/playtime'].includes(route)).map(([route, who, body]) => [route, who, body.minutes]).sort(), [['/playtime', 'Ala', 7], ['/season/play', 'Ala', 7]]);

  // …but a website that does not answer holds the launcher for three seconds, not for ever
  gate = new Promise(() => {});
  s.games.emit('state', { instanceId: instance.id, state: 'starting' });
  clock.now += 5 * 60_000;
  s.games.emit('state', { instanceId: instance.id, state: 'exited', code: 0, playedMs: 5 * 60_000 });
  const at = Date.now();
  await s.afterSessions();
  assert.ok(Date.now() - at > 1000 && Date.now() - at < 6000, `${Date.now() - at} ms`);
});

/* ── „Moc trybu laptopa” and „Plan zasilania na czas gry” ── */

const MAX_BATTERY = { maxFps: '30', renderDistance: '6', simulationDistance: '5', particles: '2', entityShadows: 'false' };

test('Tryb laptopa: the strength picked in the settings is what a battery start writes', async () => {
  const { services, toasts, play } = launcher({ battery: true });
  services.settings.set({ laptopLevel: 'max' });
  const during = await play();
  assert.equal(during.get('maxFps'), '30');
  assert.equal(during.get('renderDistance'), '6');
  assert.match(toasts().find((t) => t.startsWith('Laptop na baterii')), /limit 30 FPS, zasięg widzenia 6/);
});

test('Tryb laptopa: another strength during a battery game with Hammer Client is followed at once – and off still means off', async () => {
  const { services, instance, toasts, order, close } = launcher({ battery: true, client: true });
  const file = path.join(instance.dir, 'options.txt');
  await services.launch(instance.id);
  assert.equal(optionValues(fs.readFileSync(file, 'utf8')).get('maxFps'), '60');
  services.settings.set({ laptopLevel: 'max' });
  assert.equal(toasts().at(-1), 'Tryb laptopa: nowa moc oszczędzania działa już w otwartej grze.');
  assert.deepEqual(order().set, { maxFps: '30', renderDistance: '6', simulationDistance: '5', particles: '2' });
  // back to „Lekki”: the game is told the gentler values (and keeps everything it was told before)
  services.settings.set({ laptopLevel: 'light' });
  assert.deepEqual(order().set, { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1' });
  // the switch off: the player's own values, whatever strength was on
  services.settings.set({ laptopMode: false });
  assert.deepEqual(order().set, PLAYERS);
  // the game closes having read none of it: its file holds „Maks. bateria” – the player's values still come back
  fs.writeFileSync(file, `fov:0.25\n${Object.entries(MAX_BATTERY).map(([k, v]) => `${k}:${v}`).join('\n')}\n`);
  await close();
  const after = optionValues(fs.readFileSync(file, 'utf8'));
  assert.equal(after.get('maxFps'), '260');
  assert.equal(after.get('renderDistance'), '16');
  assert.ok(!fs.existsSync(path.join(instance.dir, '.hammer', 'laptop.json')), 'no record stays behind');
});

test('Tryb laptopa: the strength changed on mains power or with the mode off tells a running game nothing', async () => {
  const { services, instance, order, close, toasts } = launcher({ battery: false, client: true });
  await services.launch(instance.id);
  const count = toasts().length;
  services.settings.set({ laptopLevel: 'max' });
  assert.equal(order(), null);
  assert.equal(toasts().length, count);
  await close();
});

/** A Windows with the stock power plans – see test/powerplan.test.js. */
function fakePowercfg() {
  const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
  const BALANCED = '381b4222-f694-41f0-9685-ff5bb260df2e';
  const pc = { active: BALANCED, HIGH, BALANCED, calls: [] };
  pc.run = async (file, args) => {
    pc.calls.push(args.join(' '));
    if (args[0] === '/getactivescheme') return `Power Scheme GUID: ${pc.active}  (Plan)`;
    if (args[0] === '/list') return `Power Scheme GUID: ${BALANCED}  (Balanced)\nPower Scheme GUID: ${HIGH}  (High performance)`;
    if (args[0] === '/setactive') pc.active = args[1];
    return '';
  };
  return pc;
}
const settle = () => new Promise((r) => setTimeout(r, 30));

test('Plan zasilania na czas gry: off by default – a game start never touches Windows', async () => {
  const pc = fakePowercfg();
  const { services, play } = launcher({ powerRun: pc.run });
  assert.deepEqual(services.power.info(), { supported: true, on: false, pending: false });
  await play();
  await settle();
  assert.deepEqual(pc.calls, []);
});

test('Plan zasilania na czas gry: on → „Wysoka wydajność” while the game runs, the player’s plan back when it closes', async () => {
  const pc = fakePowercfg();
  const { services, instance, close } = launcher({ powerRun: pc.run });
  services.settings.set({ powerPlan: true });
  await settle();
  assert.equal(pc.active, pc.BALANCED, 'no game: nothing yet');
  await services.launch(instance.id);
  await settle();
  assert.equal(pc.active, pc.HIGH);
  assert.equal(services.power.info().pending, true);
  await close();
  await settle();
  assert.equal(pc.active, pc.BALANCED);
  assert.equal(services.power.info().pending, false);
});

test('Plan zasilania na czas gry: never on battery; switched off during a game → the player’s plan back at once', async () => {
  const pc = fakePowercfg();
  const onBattery = launcher({ battery: true, powerRun: pc.run });
  onBattery.services.settings.set({ powerPlan: true, laptopMode: false });
  await onBattery.services.launch(onBattery.instance.id);
  await settle();
  assert.equal(pc.active, pc.BALANCED);
  await onBattery.close();

  const pc2 = fakePowercfg();
  const { services, instance, close } = launcher({ powerRun: pc2.run });
  services.settings.set({ powerPlan: true });
  await services.launch(instance.id);
  await settle();
  assert.equal(pc2.active, pc2.HIGH);
  services.settings.set({ powerPlan: false });
  await settle();
  assert.equal(pc2.active, pc2.BALANCED);
  // and on again while the game still runs
  services.settings.set({ powerPlan: true });
  await settle();
  assert.equal(pc2.active, pc2.HIGH);
  await close();
  await settle();
  assert.equal(pc2.active, pc2.BALANCED);
});

test('Plan zasilania na czas gry: a launcher closed during a game puts the plan back at its next start; not Windows → not offered', async () => {
  const pc = fakePowercfg();
  const first = launcher({ powerRun: pc.run });
  first.services.settings.set({ powerPlan: true });
  await first.services.launch(first.instance.id);
  await settle();
  assert.equal(pc.active, pc.HIGH);
  // the next launcher (the same folder is not needed for the check: the record is what matters)
  first.services.power.start(); // (a game is running here: nothing happens)
  await settle();
  assert.equal(pc.active, pc.HIGH);
  await first.close();
  await settle();
  assert.equal(pc.active, pc.BALANCED);
  const linux = launcher();
  assert.equal(linux.services.power.info().supported, false);
  linux.services.settings.set({ powerPlan: true });
  await linux.play();
});
