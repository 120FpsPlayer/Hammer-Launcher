'use strict';

/* The new tools inside the services: „Tryb laptopa” at a real start, the servers the Jump List offers, „Szybkie
   ustawienia gry” refused under a running game, an import from another launcher with its progress like „Duplikuj”,
   and the screenshot editor's save. No network – a vanilla instance and fake starts. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { optionValues } = require('../src/main/gameoptions');
const { tmpDir } = require('./helpers');

const GRACZ = { id: 'acc', name: 'Gracz', uuid: '0123456789abcdef0123456789abcdef' };

function launcher({ battery = false, importDirs = [], onEmit = null } = {}) {
  const power = { battery };
  const events = [];
  const games = [];
  const services = createServices({
    root: tmpDir(),
    config: { server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    emit: (channel, payload) => {
      events.push({ channel, payload });
      onEmit?.(channel, payload);
    },
    fetchFn: async () => Promise.reject(new Error('offline')),
    prepareFn: async () => ({ versionId: '1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => {
      const child = new EventEmitter();
      child.kill = () => child.emit('exit', 0, null);
      games.push(child);
      return child;
    },
    onBattery: () => power.battery,
    importDirs,
    versionsApi: { minecraftVersions: async () => [{ id: '1.21.1' }], loaderVersions: async () => [{ version: '0.16.9' }] },
  });
  const instance = services.instances.create({ name: 'Laptop', mcVersion: '1.21.1', loader: 'vanilla' });
  fs.writeFileSync(path.join(instance.dir, 'options.txt'), 'maxFps:260\nrenderDistance:16\nfov:0.25\n');
  const toasts = () => events.filter((e) => e.channel === 'toast').map((e) => e.payload.text);
  const play = async (opts) => {
    await services.launch(instance.id, opts);
    const options = optionValues(fs.readFileSync(path.join(instance.dir, 'options.txt'), 'utf8'));
    games.at(-1).emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 20));
    return options;
  };
  return { services, instance, power, events, toasts, play, games };
}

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
  assert.equal(text, 'maxFps:260\nrenderDistance:16\nfov:0.5\nkey_key.jump:key.keyboard.j\n');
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
    importDirs: [{ kind: 'prism', dir: path.join(dir, 'instances') }],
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
