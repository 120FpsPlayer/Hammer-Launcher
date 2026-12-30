'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { generateArguments } = require('@xmcl/core');
const { buildLaunchOptions, GameManager, sleepWatch, createEnding, QUITTING, parseAddress, supportsQuickPlay, memoryFor } = require('../src/main/launch');
const { analyze } = require('../src/main/crash');
const { createPaths } = require('../src/main/paths');
const { DEFAULT_SETTINGS } = require('../src/main/settings');
const { tmpDir } = require('./helpers');

const GB = 1024 ** 3;

/** A minimal version JSON like Mojang's (1.21.1-style arguments). */
function fixtureVersion(root, id = '1.21.1') {
  const dir = path.join(root, 'versions', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${id}.json`),
    JSON.stringify({
      id,
      type: 'release',
      mainClass: 'net.minecraft.client.main.Main',
      assets: '17',
      assetIndex: { id: '17', sha1: 'x', size: 1, totalSize: 1, url: 'https://piston-meta.mojang.com/x.json' },
      javaVersion: { component: 'java-runtime-delta', majorVersion: 21 },
      libraries: [],
      downloads: { client: { sha1: 'x', size: 1, url: 'https://piston-data.mojang.com/client.jar' } },
      arguments: {
        game: ['--username', '${auth_player_name}', '--version', '${version_name}', '--gameDir', '${game_directory}', '--assetsDir', '${assets_root}', '--uuid', '${auth_uuid}', '--accessToken', '${auth_access_token}', '--userType', '${user_type}', '--versionType', '${version_type}', { rules: [{ action: 'allow', features: { has_custom_resolution: true } }], value: ['--width', '${resolution_width}', '--height', '${resolution_height}'] }, { rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }], value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'] }],
        jvm: ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}'],
      },
    }),
  );
}

test('launch options → real game arguments: account, RAM, tuned flags, resolution, Polish launcher name', async () => {
  const root = tmpDir();
  fixtureVersion(root);
  const instanceDir = path.join(root, 'instances', 'hs');
  fs.mkdirSync(instanceDir, { recursive: true });
  const options = buildLaunchOptions({
    paths: createPaths(root),
    instance: { id: 'hs', name: 'HammerShop', dir: instanceDir, mcVersion: '1.21.1', loader: 'fabric', memoryMb: null, jvmPreset: null },
    settings: { ...DEFAULT_SETTINGS },
    account: { id: '0123456789abcdef0123456789abcdef', name: 'Gracz', accessToken: 'TOKEN' },
    versionId: '1.21.1',
    javaPath: '/java/bin/java',
    javaMajor: 21,
    totalMem: 16 * GB,
    modCount: 40,
    config: { brand: 'HammerShop' },
  });
  assert.equal(options.maxMemory, 5120, '4 GB for 16 GB RAM + 1 GB for 40 mods');
  assert.equal(options.minMemory, 5120, '16 GB: the whole heap from the start – Java never stops mid-game to grow it');
  const args = await generateArguments(options);
  const has = (...seq) => args.join('\u0000').includes(seq.join('\u0000'));
  assert.equal(args[0], '/java/bin/java');
  assert.ok(args.includes('-Xmx5120M') && args.includes('-Xms5120M'), args.join(' '));
  assert.ok(args.includes('-XX:+UseG1GC') && args.includes('-XX:+IgnoreUnrecognizedVMOptions'));
  assert.ok(args.includes('-XX:-DontCompileHugeMethods') && args.includes('-XX:MaxNodeLimit=240000'), 'the JIT may compile the biggest methods');
  // 8 GB: half the heap at start, so the game takes only what it needs; Mojang's defaults set no -Xms at all.
  const small = buildLaunchOptions({ paths: createPaths(root), instance: { id: 'hs', name: 'HammerShop', dir: instanceDir, mcVersion: '1.21.1', loader: 'fabric' }, settings: { ...DEFAULT_SETTINGS }, account: { id: 'a', name: 'b', accessToken: 'c' }, versionId: '1.21.1', javaPath: 'j', javaMajor: 21, totalMem: 8 * GB, modCount: 40 });
  assert.deepEqual([small.maxMemory, small.minMemory], [4096, 2048]);
  const vanilla = buildLaunchOptions({ paths: createPaths(root), instance: { id: 'hs', name: 'HammerShop', dir: instanceDir, mcVersion: '1.21.1', loader: 'fabric', jvmPreset: 'vanilla' }, settings: { ...DEFAULT_SETTINGS }, account: { id: 'a', name: 'b', accessToken: 'c' }, versionId: '1.21.1', javaPath: 'j', javaMajor: 21, totalMem: 16 * GB, modCount: 40 });
  assert.equal(vanilla.minMemory, undefined);
  assert.ok(has('--username', 'Gracz') && has('--accessToken', 'TOKEN') && has('--userType', 'msa'));
  assert.ok(has('--gameDir', instanceDir));
  assert.ok(has('--width', '1280') && has('--height', '720'));
  assert.ok(args.includes('net.minecraft.client.main.Main'));
});

test('quick join on the HammerShop server: Quick Play on 1.20+, --server before', () => {
  const base = { paths: createPaths('/r'), settings: { ...DEFAULT_SETTINGS }, account: { id: 'a', name: 'b', accessToken: 'c' }, versionId: 'v', javaPath: 'j', totalMem: 8 * GB, config: { server: { address: 'play.hammershop.pl' } } };
  const modern = buildLaunchOptions({ ...base, instance: { id: 'x', dir: '/d', name: 'x', mcVersion: '1.21.1', loader: 'vanilla', autoJoinServer: true } });
  assert.equal(modern.quickPlayMultiplayer, 'play.hammershop.pl:25565');
  const old = buildLaunchOptions({ ...base, instance: { id: 'x', dir: '/d', name: 'x', mcVersion: '1.16.5', loader: 'vanilla', autoJoinServer: true } });
  assert.deepEqual(old.server, { ip: 'play.hammershop.pl', port: 25565 });
  assert.deepEqual(parseAddress('mc.example.pl:25570'), { ip: 'mc.example.pl', port: 25570 });
  assert.equal(supportsQuickPlay('1.19.4'), false);
  assert.equal(supportsQuickPlay('26.1'), true, 'year-based versions are new');
  const custom = memoryFor({ instance: { jvmPreset: 'custom', customJvmArgs: '-Xmx10G', loader: 'fabric' }, settings: DEFAULT_SETTINGS, totalMem: 8 * GB });
  assert.equal(custom, 10240, 'own -Xmx wins');
});

function fakeChild() {
  const child = new EventEmitter();
  child.pid = undefined;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => child.emit('exit', null, 'SIGTERM');
  return child;
}

test('the game manager streams the log, reports running/exited and explains a crash', async () => {
  const child = fakeChild();
  const games = new GameManager({ launchFn: async () => child });
  const states = [];
  const lines = [];
  games.on('state', (s) => states.push(s.state));
  games.on('log', (l) => lines.push(l.line));
  let exit;
  const instance = { id: 'hs', dir: tmpDir() };
  await games.start({ instance, options: {}, onExit: (e) => (exit = e) });
  assert.equal(games.isRunning('hs'), true);
  await assert.rejects(games.start({ instance, options: {} }), /już działa/);
  child.stdout.write('[Render thread/INFO]: Setting user: Gracz\n[Render thread/INFO]: Backend library: LWJGL version 3.3.3\n');
  child.stderr.write('java.lang.OutOfMemoryError: Java heap space\n');
  await new Promise((r) => setTimeout(r, 20));
  child.emit('exit', 1, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(lines.includes('[Render thread/INFO]: Setting user: Gracz'));
  assert.equal(states.at(-1), 'crashed');
  assert.equal(exit.crash.title, 'Grze zabrakło pamięci RAM');
  assert.equal(games.isRunning('hs'), false);
  assert.ok(games.logs('hs').length >= 3, 'the log stays readable after the game closed');
});

test('a computer that slept with the game open: the sleep is no play time, and how long it all lasted is said too', async () => {
  let clock = 1_000_000;
  const watch = sleepWatch({ now: () => clock, every: 30_000 });
  for (let i = 0; i < 10; i += 1) (clock += 30_000), watch.look();
  clock += 70_000; // (a computer that had no time for a moment)
  assert.equal(watch.look(), 0);
  clock += 10 * 3600_000;
  assert.equal(watch.look(), 10 * 3600_000 - 30_000);
  clock += 30_000;
  assert.equal(watch.look(), 10 * 3600_000 - 30_000);
  watch.stop();

  const child = fakeChild();
  let asleep = 0;
  const games = new GameManager({ launchFn: async () => child, sleep: { now: () => Date.now() + asleep, every: 30_000 } });
  const states = [];
  games.on('state', (s) => states.push(s));
  await games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {} });
  asleep = 5 * 60_000;
  child.emit('exit', 0, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(states.at(-1).playedMs, 0);
  assert.ok(Number.isFinite(states.at(-1).lastedMs), 'the backups and the summary look back to the start');
});

test('a game that never starts (Java cannot be run) is over at once: „exited” with failed, the error to the caller', async () => {
  const games = new GameManager({ launchFn: async () => { throw new Error('spawn java ENOENT'); } });
  const states = [];
  games.on('state', (s) => states.push(s));
  await assert.rejects(games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {} }), /ENOENT/);
  assert.deepEqual(states.map((s) => s.state), ['starting', 'exited']);
  assert.equal(states[1].failed, true);
  assert.equal(states[1].playedMs, 0);
  assert.equal(games.isRunning('hs'), false);
});

test('ZATRZYMAJ: a game the player stopped ends normally – no crash, also with Windows\' exit code 1 for a killed process', async () => {
  for (const kill of [(c) => c.emit('exit', null, 'SIGTERM'), (c) => c.emit('exit', 1, null)]) {
    const child = fakeChild();
    child.kill = () => kill(child);
    const games = new GameManager({ launchFn: async () => child });
    const states = [];
    games.on('state', (s) => states.push(s));
    await games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {} });
    assert.equal(games.stop('hs'), true);
    await new Promise((r) => setTimeout(r, 20));
    const end = states.at(-1);
    assert.deepEqual([end.state, end.crash, end.stopped], ['exited', null, true]);
  }
});

test('„Wyjdź” in the game: however its process ends after that, it is no crash; a crash before it stays one', async () => {
  const play = async (text, end) => {
    const child = fakeChild();
    const games = new GameManager({ launchFn: async () => child });
    const states = [];
    games.on('state', (s) => states.push(s));
    await games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {} });
    child.stdout.write(`${text}\n`);
    await new Promise((r) => setTimeout(r, 20));
    end(child);
    await new Promise((r) => setTimeout(r, 20));
    return states.at(-1);
  };
  for (const [code, signal] of [[1, null], [-1073740791, null], [null, 'SIGKILL'], [0, null]]) {
    const end = await play('[Render thread/INFO]: Stopping!\njava.lang.NullPointerException: a mod while it is being closed', (c) => c.emit('exit', code, signal));
    assert.deepEqual([end.state, end.code, end.crash], ['exited', 0, null], `${code} ${signal}`);
  }
  assert.equal((await play('[Render thread/INFO]: [System] [CHAT] <Psuj> Stopping!', (c) => c.emit('exit', 1, null))).state, 'crashed', 'a word in the chat ends nothing');
  assert.equal((await play('#@!@# Game crashed! Crash report saved to: #@!@# C:/x.txt\n[Render thread/INFO]: Stopping!', (c) => c.emit('exit', -1, null))).state, 'crashed');
  for (const line of ['[00:34:33] [Render thread/INFO]: Stopping!', '[12:00:00] [Client thread/INFO]: Stopping!', '[26Dec2026 00:34:33.123] [Render thread/INFO] [net.minecraft.client.Minecraft/]: Stopping!', '[main/INFO]: [net.minecraft.client.Minecraft]: Stopping!']) assert.match(line, QUITTING);
  for (const line of ['[00:34:33] [Render thread/INFO]: [CHAT] Stopping!', '[00:34:33] [Server thread/INFO]: Stopping!', 'Stopping!', '[00:34:33] [Render thread/INFO]: [CHAT] [Render thread/INFO] Stopping!']) assert.doesNotMatch(line, QUITTING, line);
});

test('a game left in the background after „Wyjdź” is ended by the launcher – never while a world may be saving', async () => {
  const child = fakeChild();
  const killed = [];
  child.kill = (signal) => (killed.push(signal), child.emit('exit', 1, null));
  const games = new GameManager({ launchFn: async () => child, ending: { quietMs: 40, savingMs: 5000 } });
  const states = [];
  const lines = [];
  games.on('state', (s) => states.push(s));
  games.on('log', (l) => lines.push(l.line));
  await games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {} });
  child.stdout.write('[Render thread/INFO]: Setting user: Gracz\n');
  await new Promise((r) => setTimeout(r, 90));
  assert.deepEqual(killed, [], 'a quiet game that nobody quit is left alone');
  child.stdout.write('[Render thread/INFO]: Stopping!\n[Ixeris Event Polling Thread/INFO]: Exiting event polling thread.\n');
  await new Promise((r) => setTimeout(r, 120));
  assert.deepEqual([killed, states.at(-1).state, states.at(-1).crash], [['SIGKILL'], 'exited', null]);
  assert.match(lines.at(-1), /proces został w tle – launcher go zamknął/);

  // the same clock with a world: only once all of it is on the disk
  let hang = 0;
  let clock = null;
  const ending = createEnding({ onHang: () => (hang += 1), quietMs: 10, savingMs: 1000, timer: (fn, ms) => (clock = { fn, ms }), clear: () => (clock = null) });
  for (const [line, ms] of [
    ['[Server thread/INFO]: Starting integrated minecraft server version 1.21.4', null],
    ['[Server thread/INFO]: ThreadedAnvilChunkStorage: All dimensions are saved', null], // (somebody typed /save-all flush)
    ['[Render thread/INFO]: Stopping!', 1000],
    ['[Server thread/INFO]: Starting integrated minecraft server version 1.21.4', 1000], // (a second one, still open)
    ['[Server thread/INFO]: Stopping server', 1000],
    ['[Server thread/INFO]: Stopping server', 1000],
    ['[Server thread/INFO]: ThreadedAnvilChunkStorage: All dimensions are saved', 1000],
    ["[Server thread/INFO]: Saving chunks for level 'ServerLevel[World]'/minecraft:overworld", 1000],
    ['[Server thread/INFO]: ThreadedAnvilChunkStorage (World): All chunks are saved', 1000],
    ['[Server thread/INFO]: ThreadedAnvilChunkStorage: All dimensions are saved', 10],
  ]) {
    ending.line(line);
    assert.equal(clock?.ms ?? null, ms, line);
  }
  assert.equal(hang, 0);
  ending.over();
  assert.equal(clock, null, 'the process has ended: nothing waits any more');
});

test('crash hints in Polish for the usual problems', () => {
  // what every healthy game with an AMD card writes is no driver problem (the owner's log, 26 December)
  assert.equal(analyze({ code: 1, log: '[Render thread/INFO]: OpenGL Version: 3.2.0 Core Profile Context 26.12.1.261116\n[Render thread/INFO]: GPU: AMD Radeon (TM) Graphics (Supports OpenGL 3.2.0 Core Profile Context 26.12.1.261116)\n[Render thread/INFO]: Initializing ImmediatelyFast on AMD Radeon (TM) Graphics (ATI Technologies Inc.) with OpenGL 3.2.0 Core Profile' }).title, 'Gra niespodziewanie się zamknęła');
  assert.equal(analyze({ code: 1, log: 'This game requires OpenGL 3.2 or higher' }).title, 'Problem ze sterownikami karty graficznej');
  // the game cut off from below Java, no report at all (Windows; Node gives the code unsigned, launchers write it signed)
  for (const code of [3221226505, -1073740791, 3221225477]) {
    const cut = analyze({ code, log: '[Render thread/INFO]: Started 2 worker threads' });
    assert.match(cut.title, /sterownik karty graficznej/);
    assert.match(cut.details[0], /^Kod wyjścia: 0xC0000(409|005) /);
  }
  assert.equal(analyze({ code: 3221226505, crashReport: 'Description: Ticking entity\n' }).title, 'Gra niespodziewanie się zamknęła', 'a report says more than the code');
  assert.equal(analyze({ code: 0 }), null);
  assert.equal(analyze({ code: 1, log: 'Exception in thread "main" java.lang.UnsupportedClassVersionError: x has been compiled by a more recent version of the Java Runtime' }).title, 'Zła wersja Javy');
  const mods = analyze({ code: 1, log: "Incompatible mods found!\n - Mod 'Iris' (iris) 1.8.0 requires any version of sodium, which is missing!\n - Install sodium, any version." });
  assert.equal(mods.title, 'Mody się nie zgadzają');
  assert.ok(mods.details.some((d) => d.includes('requires any version of sodium')));
  assert.equal(analyze({ code: -1, log: 'GLFW error 65542: WGL: The driver does not appear to support OpenGL' }).title, 'Problem ze sterownikami karty graficznej');
  // 26.x on Vulkan: an integrated card with 512 MB filled by a server's resource pack (Minehut, 20 December).
  assert.equal(analyze({ code: -1, crashReport: 'Description: Render Frame\njava.lang.IllegalStateException: VK_ERROR_OUT_OF_DEVICE_MEMORY: Failed to allocate VkBuffer' }).title, 'Karcie graficznej zabrakło pamięci (VRAM)');
  assert.equal(analyze({ code: 1, log: 'Mixin apply for mod lithium failed lithium.mixins.json' }).details[0], 'Mod: lithium');
  assert.equal(analyze({ code: 1, crashReport: '---- Minecraft Crash Report ----\nDescription: Ticking entity\n' }).details[0], 'Ticking entity');
});

test('game log: log4j XML events become readable lines, other lines pass through', () => {
  const { createLogParser } = require('../src/main/launch');
  const parse = createLogParser();
  const lines = [
    '<log4j:Event logger="net.minecraft.client.Minecraft" timestamp="1762770031000" level="INFO" thread="Render thread">',
    '  <log4j:Message><![CDATA[Backend library: LWJGL version 3.3.3-snapshot]]></log4j:Message>',
    '</log4j:Event>',
    'Picked up JAVA_TOOL_OPTIONS: -Xss2m',
    '<log4j:Event logger="x" timestamp="1762770032000" level="ERROR" thread="main">',
    '  <log4j:Message><![CDATA[Unreported exception thrown!]]></log4j:Message>',
    '  <log4j:Throwable><![CDATA[java.lang.OutOfMemoryError: Java heap space',
    '\tat net.minecraft.class_2818.method_12011(class_2818.java:212)',
    ']]></log4j:Throwable>',
    '</log4j:Event>',
  ];
  const out = lines.flatMap((l) => parse(l));
  assert.equal(out.length, 5);
  assert.match(out[0], /^\[\d\d:\d\d:\d\d\] \[Render thread\/INFO\]: Backend library: LWJGL version 3\.3\.3-snapshot$/);
  assert.equal(out[1], 'Picked up JAVA_TOOL_OPTIONS: -Xss2m');
  assert.match(out[2], /\[main\/ERROR\]: Unreported exception thrown!$/);
  assert.deepEqual(out.slice(3), ['java.lang.OutOfMemoryError: Java heap space', '\tat net.minecraft.class_2818.method_12011(class_2818.java:212)']);
});

test('play on a chosen server or in a chosen world: Quick Play on 1.20+, --server (or nothing) before', async () => {
  const root = tmpDir();
  fixtureVersion(root);
  const base = { paths: createPaths(root), settings: { ...DEFAULT_SETTINGS }, account: { id: 'a', name: 'b', accessToken: 'c' }, versionId: '1.21.1', javaPath: 'java', totalMem: 8 * GB, config: { server: { address: 'play.hammershop.pl' } } };
  const modern = { id: 'x', dir: path.join(root, 'instances', 'x'), name: 'x', mcVersion: '1.21.1', loader: 'vanilla' };
  const old = { ...modern, mcVersion: '1.16.5' };
  const has = (args, ...seq) => args.join('\u0000').includes(seq.join('\u0000'));

  // A server from the Serwery tab.
  const onServer = buildLaunchOptions({ ...base, instance: modern, server: 'mc.example.pl:25570' });
  assert.equal(onServer.quickPlayMultiplayer, 'mc.example.pl:25570');
  assert.equal(onServer.server, undefined);
  assert.ok(has(await generateArguments(onServer), '--quickPlayMultiplayer', 'mc.example.pl:25570'));
  assert.equal(buildLaunchOptions({ ...base, instance: modern, server: 'mc.example.pl' }).quickPlayMultiplayer, 'mc.example.pl:25565', 'the default port is added');
  const legacy = buildLaunchOptions({ ...base, instance: old, server: 'mc.example.pl:25570' });
  assert.deepEqual([legacy.server, legacy.quickPlayMultiplayer], [{ ip: 'mc.example.pl', port: 25570 }, undefined]);
  // The chosen server wins over the launcher's own server and over a world.
  const both = buildLaunchOptions({ ...base, instance: { ...modern, autoJoinServer: true }, join: true, server: 'inny.pl', world: 'Świat' });
  assert.deepEqual([both.quickPlayMultiplayer, both.quickPlaySingleplayer, both.extraMCArgs], ['inny.pl:25565', undefined, undefined]);

  // A world from the Światy tab.
  const inWorld = buildLaunchOptions({ ...base, instance: { ...modern, autoJoinServer: true }, world: 'Nasz świat (2)' });
  assert.equal(inWorld.quickPlaySingleplayer, 'Nasz świat (2)');
  assert.equal(inWorld.quickPlayMultiplayer, undefined, 'a world is not combined with auto-join');
  const args = await generateArguments(inWorld);
  assert.ok(has(args, '--quickPlaySingleplayer', 'Nasz świat (2)'), args.join(' '));
  assert.ok(!args.includes('--quickPlayMultiplayer') && !args.includes('--server'));
  const oldWorld = buildLaunchOptions({ ...base, instance: old, world: 'Nasz świat' });
  assert.deepEqual([oldWorld.quickPlaySingleplayer, oldWorld.extraMCArgs, oldWorld.server], [undefined, undefined, undefined], 'before 1.20 the world has to be opened in the game');

  // The existing behaviour: join / autoJoinServer use the configured server, nothing by default.
  assert.equal(buildLaunchOptions({ ...base, instance: modern, join: true }).quickPlayMultiplayer, 'play.hammershop.pl:25565');
  assert.equal(buildLaunchOptions({ ...base, instance: { ...modern, autoJoinServer: true } }).quickPlayMultiplayer, 'play.hammershop.pl:25565');
  const plain = buildLaunchOptions({ ...base, instance: modern });
  assert.deepEqual([plain.quickPlayMultiplayer, plain.quickPlaySingleplayer, plain.server, plain.extraMCArgs], [undefined, undefined, undefined, undefined]);
});

test('process priority: the instance wins over the launcher setting; a refusal of the system is silent', () => {
  const { priorityFor, raisePriority, PRIORITY } = require('../src/main/launch');
  assert.equal(priorityFor({}, { processPriority: 'high' }), 'high');
  assert.equal(priorityFor({ processPriority: 'normal' }, { processPriority: 'high' }), 'normal');
  assert.equal(priorityFor({ processPriority: null }, { processPriority: 'normal' }), 'normal');
  assert.equal(priorityFor({ processPriority: 'realtime' }, { processPriority: 'turbo' }), 'above_normal', 'unknown values fall back to the default');
  assert.equal(priorityFor(undefined, undefined), 'above_normal');
  const calls = [];
  const setPriority = (pid, value) => calls.push([pid, value]);
  assert.equal(raisePriority(4242, 'high', { setPriority }), true);
  assert.equal(raisePriority(4242, 'above_normal', { setPriority }), true);
  assert.deepEqual(calls, [[4242, PRIORITY.high], [4242, PRIORITY.above_normal]]);
  assert.equal(raisePriority(4242, 'normal', { setPriority }), false, 'normal = leave the process alone');
  assert.equal(raisePriority(undefined, 'high', { setPriority }), false, 'no process id (the start failed)');
  assert.equal(raisePriority(4242, 'realtime', { setPriority }), false);
  assert.equal(calls.length, 2);
  // Linux / macOS without admin rights: the system says no, the game runs on.
  assert.equal(raisePriority(4242, 'high', { setPriority: () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); } }), false);
});

test('the game manager raises the priority of the started game', async () => {
  const child = fakeChild();
  child.pid = 31337;
  const calls = [];
  const games = new GameManager({ launchFn: async () => child, setPriority: (pid, value) => calls.push([pid, value]) });
  await games.start({ instance: { id: 'p', dir: tmpDir() }, options: {}, priority: 'high' });
  assert.deepEqual(calls, [[31337, require('node:os').constants.priority.PRIORITY_HIGH]]);
  child.emit('exit', 0, null);
});

test('launch options carry flags for the Java, the heap and the number of mods of the instance', () => {
  const base = { paths: createPaths('/r'), settings: { ...DEFAULT_SETTINGS }, account: { id: 'a', name: 'b', accessToken: 'c' }, versionId: 'v', javaPath: 'j', totalMem: 16 * GB };
  const instance = { id: 'x', dir: '/d', name: 'x', mcVersion: '26.3', loader: 'fabric', jvmPreset: 'zgc' };
  const modern = buildLaunchOptions({ ...base, instance, javaMajor: 25, modCount: 200 });
  assert.ok(modern.extraJVMArgs.includes('-XX:+UseZGC') && !modern.extraJVMArgs.includes('-XX:+ZGenerational'));
  assert.ok(modern.extraJVMArgs.includes('-XX:+UseCompactObjectHeaders') && modern.extraJVMArgs.includes('-XX:ReservedCodeCacheSize=512M'));
  const old = buildLaunchOptions({ ...base, instance: { ...instance, mcVersion: '1.16.5' }, javaMajor: 8, modCount: 0, totalMem: 4 * GB });
  assert.ok(old.extraJVMArgs.includes('-XX:+UseG1GC') && old.extraJVMArgs.includes('-XX:G1HeapRegionSize=8M'), 'Java 8, small heap: G1 with smaller regions');
  assert.ok(!old.extraJVMArgs.some((f) => /ZGC|CompactObjectHeaders|ReservedCodeCache|FastUnordered/.test(f)));
});

test('mods that stumble over each other at the start get one more start by themselves; nothing else does', async () => {
  const stumble = [
    '[01:12:53] [c2me-worker-0/ERROR]: Error in threadPrologue',
    'java.lang.ExceptionInInitializerError',
    '\tat knot//com.ishland.c2me.base.common.threadpriority.bindings.WindowsKernel32Extras.setCurrentThreadPriority(WindowsKernel32Extras.java:38)',
    'Caused by: java.lang.RuntimeException: Mixin transformation of com.sun.jna.internal.Cleaner$CleanerThread failed',
    '\tat net.fabricmc.loader.impl.launch.knot.KnotClassDelegate.getPostMixinClassByteArray(KnotClassDelegate.java:441)',
    'Caused by: java.util.ConcurrentModificationException',
    '\tat java.base/java.util.ArrayList$Itr.checkForComodification(ArrayList.java:1096)',
    '\tat java.base/java.util.ArrayList$Itr.next(ArrayList.java:1050)',
    '\tat org.spongepowered.asm.mixin.transformer.MixinCoprocessors.processingCouldTransform(MixinCoprocessors.java:77)',
    '\tat org.spongepowered.asm.mixin.transformer.MixinProcessor.couldTransformClass(MixinProcessor.java:400)',
  ].join('\n');
  const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
  /** Every process says one text and ends with its code; `play` returns what the launcher heard. */
  async function play(...runs) {
    const children = [];
    const games = new GameManager({ launchFn: async () => {
      if (!runs[children.length]) throw new Error('spawn java ENOENT');
      children.push(fakeChild());
      return children.at(-1);
    } });
    const heard = [];
    games.on('state', (e) => heard.push(e.state));
    games.on('again', () => heard.push('again'));
    let ends = 0;
    await games.start({ instance: { id: 'hs', dir: tmpDir() }, options: {}, onExit: () => (ends += 1) });
    for (let i = 0; i < children.length; i += 1) {
      const { say, code, stop } = runs[i];
      children[i].stdout.write(`[Render thread/INFO]: Reloading ResourceManager: vanilla\n${say}\n`);
      await wait();
      if (stop) games.stop('hs');
      else children[i].emit('exit', code, null);
      await wait();
    }
    assert.equal(ends, games.isRunning('hs') ? 0 : 1, 'the end is said once');
    return { heard, started: children.length, games };
  }
  const fine = { say: '[Render thread/INFO]: Stopping!', code: 0 };
  assert.deepEqual((await play({ say: stumble, code: 1 }, fine)).heard, ['starting', 'running', 'again', 'exited']);
  const twice = await play({ say: stumble, code: 1 }, { say: stumble, code: 1 }, fine);
  assert.deepEqual([twice.heard, twice.started], [['starting', 'running', 'again', 'crashed'], 2], 'only once');
  assert.deepEqual((await play({ say: stumble, code: 1 })).heard, ['starting', 'running', 'crashed'], 'it could not be started again: the crash is told');
  assert.equal((await play({ say: stumble, code: 0 }, fine)).started, 1, 'the game lived with it and was closed');
  assert.deepEqual((await play({ say: stumble, stop: true }, fine)).heard, ['starting', 'running', 'exited'], 'ZATRZYMAJ is no crash');
  assert.deepEqual((await play({ say: 'Caused by: java.util.ConcurrentModificationException\n\tat java.base/java.util.ArrayDeque.nonNullElementAt(ArrayDeque.java:269)\n\tat knot//net.minecraft.class_702.method_3048(class_702.java:1301)', code: 1 }, fine)).heard, ['starting', 'running', 'crashed'], 'an error of the same kind elsewhere');
});
