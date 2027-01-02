'use strict';

/**
 * Starting the game: builds the launch options (account, RAM, JVM flags, resolution, quick join), spawns Java,
 * streams the log to the window, raises the process priority, tracks play time and explains crashes.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { launch, LaunchPrecheck, createMinecraftProcessWatcher } = require('@xmcl/core');
const { recommendMemory, initialMemory, effectivePreset, jvmArgs, memoryFromCustom } = require('./jvm');
const { analyze } = require('./crash');
const { culprit, explain } = require('./crashmod');

const PRIORITY = { normal: os.constants.priority.PRIORITY_NORMAL, above_normal: os.constants.priority.PRIORITY_ABOVE_NORMAL, high: os.constants.priority.PRIORITY_HIGH };

/** The process priority of a launch: the instance's own choice, else the launcher setting. */
function priorityFor(instance, settings) {
  const own = instance?.processPriority;
  return own && own in PRIORITY ? own : settings?.processPriority in PRIORITY ? settings.processPriority : 'above_normal';
}

/**
 * Gives the game more processor time than programs in the background. Node asks the system directly (Windows:
 * the priority class of the process, others: its nice value) – no helper program is started. Systems that do not
 * allow it (a higher priority without admin rights on Linux / macOS) simply keep the normal one: returns false.
 */
function raisePriority(pid, level, { setPriority = os.setPriority } = {}) {
  if (!pid || !(level in PRIORITY) || level === 'normal') return false;
  try {
    setPriority(pid, PRIORITY[level]);
    return true;
  } catch {
    return false;
  }
}

const XML_ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'" };
const unxml = (s) => s.replace(/&(lt|gt|amp|quot|apos);/g, (m) => XML_ENTITIES[m]);

/**
 * Minecraft writes its log to stdout as log4j XML events (the format Mojang's launcher reads). This turns them back
 * into readable lines – "[12:41:02] [Render thread/INFO]: message" – and passes any other line through.
 */
function createLogParser() {
  let event = null;
  const cdata = (text, tag) => {
    const m = new RegExp(`<log4j:${tag}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*</log4j:${tag}>`).exec(text);
    return m ? (m[1] ?? unxml(m[2] ?? '')) : null;
  };
  const attr = (text, name) => {
    const m = new RegExp(`${name}="([^"]*)"`).exec(text);
    return m ? unxml(m[1]) : '';
  };
  return (line) => {
    if (!event) {
      const start = line.indexOf('<log4j:Event');
      if (start === -1) return [line];
      event = line.slice(start);
    } else event += `\n${line}`;
    if (!event.includes('</log4j:Event>')) {
      if (event.length > 200_000) event = null; // never buffer forever on a broken stream
      return [];
    }
    const text = event;
    event = null;
    const ts = Number(attr(text, 'timestamp'));
    const time = Number.isFinite(ts) && ts > 0 ? new Date(ts).toTimeString().slice(0, 8) : '';
    const head = `${time ? `[${time}] ` : ''}[${attr(text, 'thread') || 'main'}/${attr(text, 'level') || 'INFO'}]: `;
    const out = (cdata(text, 'Message') ?? '').split(/\r?\n/).map((l, i) => (i === 0 ? head + l : l));
    const thrown = cdata(text, 'Throwable');
    if (thrown) out.push(...thrown.split(/\r?\n/).filter(Boolean));
    return out;
  };
}

/** Number of enabled mods in an instance (for the RAM recommendation). */
function countMods(dir) {
  try {
    return fs.readdirSync(path.join(dir, 'mods')).filter((f) => f.endsWith('.jar')).length;
  } catch {
    return 0;
  }
}

/** Splits "play.hammershop.pl:25566" into { ip, port }. */
function parseAddress(address) {
  const m = /^\s*([^:\s]+)(?::(\d{1,5}))?\s*$/.exec(String(address ?? ''));
  return m ? { ip: m[1], port: m[2] ? Number(m[2]) : 25565 } : null;
}

/** Quick Play (join a server on start) exists since 1.20 (23w14a); older versions use --server. */
function supportsQuickPlay(mcVersion) {
  const m = /^1\.(\d+)/.exec(String(mcVersion));
  return !m || Number(m[1]) >= 20;
}

/** Memory for a launch in MB: custom -Xmx, then the instance, then the global setting, then the recommendation. */
function memoryFor({ instance, settings, totalMem = os.totalmem(), modCount = 0 }) {
  const preset = instance.jvmPreset || settings.jvmPreset;
  const custom = preset === 'custom' ? instance.customJvmArgs || settings.customJvmArgs : '';
  return memoryFromCustom(custom) ?? instance.memoryMb ?? settings.memoryMb ?? recommendMemory(totalMem, { modCount, loader: instance.loader });
}

/**
 * The @xmcl/core launch options – a pure function, so it is easy to test.
 * Where the game starts: `server` ("host:port" from the Serwery tab) joins that server, `world` (a folder in saves/)
 * opens that singleplayer world, otherwise `join` / the instance's autoJoinServer joins the configured server.
 */
function buildLaunchOptions({ paths, instance, settings, account, versionId, javaPath, javaMajor = 21, totalMem, cpuCores = null, modCount = 0, config = {}, join, server: joinAddress, world } = {}) {
  const preset = instance.jvmPreset || settings.jvmPreset || 'recommended';
  const custom = preset === 'custom' ? instance.customJvmArgs || settings.customJvmArgs : '';
  const maxMemory = memoryFor({ instance, settings, totalMem, modCount });
  const options = {
    gamePath: instance.dir,
    resourcePath: paths.root,
    javaPath,
    version: versionId,
    gameProfile: { name: account.name, id: account.id },
    accessToken: account.accessToken,
    userType: 'msa',
    properties: {},
    launcherName: 'HammerShop',
    launcherBrand: 'Hammer Launcher',
    gameName: config.brand ? `${config.brand} · ${instance.name}` : instance.name,
    maxMemory,
    minMemory: initialMemory({ preset: effectivePreset(preset, javaMajor, maxMemory, { cpuCores, modCount }), maxMemory, totalMem: totalMem ?? os.totalmem() }),
    extraJVMArgs: jvmArgs({ preset, custom, javaMajor, memoryMb: maxMemory, modCount, cpuCores }),
    // Never `fullscreen` here: with --fullscreen the game makes its first window 854 × 480 large on the whole monitor – the
    // monitor changes its resolution for a moment, and Windows squeezes the windows of every other program to that size
    // (the owner, 29 December). „Pełny ekran” goes into the game's options instead (services.js fullScreen): the game
    // then opens a window and goes full screen by itself, in the desktop's own resolution.
    resolution: { width: settings.resolution?.width ?? 1280, height: settings.resolution?.height ?? 720 },
  };
  const quickPlay = supportsQuickPlay(instance.mcVersion);
  const server = joinAddress ? parseAddress(joinAddress) : world ? null : (join ?? instance.autoJoinServer) ? parseAddress(config.server?.address) : null;
  if (server) {
    if (quickPlay) options.quickPlayMultiplayer = `${server.ip}:${server.port}`;
    else options.server = server;
  } else if (world && quickPlay) {
    // @xmcl/core has no option for this one; older versions have no way to open a world from the command line.
    options.quickPlaySingleplayer = String(world);
    options.extraMCArgs = ['--quickPlaySingleplayer', String(world)];
  }
  return options;
}

/** Newest crash report of an instance written after `since`. */
function newestCrashReport(dir, since) {
  try {
    const folder = path.join(dir, 'crash-reports');
    const file = fs
      .readdirSync(folder)
      .map((f) => ({ f, t: fs.statSync(path.join(folder, f)).mtimeMs }))
      .filter((x) => x.t >= since)
      .sort((a, b) => b.t - a.t)[0];
    return file ? fs.readFileSync(path.join(folder, file.f), 'utf8') : '';
  } catch {
    return '';
  }
}

/**
 * The end of a game the player closed („Wyjdź” in the menu, the X of the window): the game says „Stopping!” when its main
 * loop is over, and from then on it only puts things away. Whatever happens next – a mod that breaks while it is being
 * closed, an exit code of 1 – the player has quit, and that is no crash. Some mods keep the process alive after that on
 * Windows: the window is gone and Minecraft still sits in the background, so the launcher ends it – but only once the
 * game has said nothing for a while, and a world that may still be saving gets much longer.
 */
const QUITTING = /\[(?:Render thread|Client thread|main)\/INFO\](?: \[[^\]]*\])?: (?:\[[^\]]*\]: )?Stopping!$/;
const QUIET_MS = 12_000; // nothing left to save: the usual end takes a second or two
const SAVING_MS = 120_000; // a world was open and nothing says that all of it is on the disk
function createEnding({ onHang, quietMs = QUIET_MS, savingMs = SAVING_MS, timer = setTimeout, clear = clearTimeout }) {
  let crashed = false;
  let quitting = false;
  // worlds of this run: opened, put away, on the disk (FastQuit saves in the background – two can be on their way at once)
  const worlds = { opened: 0, closing: 0, saved: 0 };
  const saving = () => worlds.opened > worlds.saved || worlds.closing > worlds.saved;
  let waiting = null;
  const wait = () => {
    clear(waiting);
    waiting = timer(onHang, saving() ? savingMs : quietMs);
    waiting?.unref?.();
  };
  return {
    /** Has the player quit this game? (what the game itself said – not a line of chat, see createLogParser's `more`) */
    get quitting() {
      return quitting;
    },
    line(line) {
      if (/#@!@# Game crashed!/.test(line)) crashed = true;
      else if (/Starting integrated minecraft server/.test(line)) worlds.opened += 1;
      else if (/: Stopping server$/.test(line)) worlds.closing += 1;
      else if (/All dimensions are saved/.test(line) && worlds.closing > worlds.saved) worlds.saved += 1; // („/save-all flush” says it too)
      if (!crashed && QUITTING.test(line)) quitting = true;
      if (quitting) wait();
    },
    over() {
      clear(waiting);
    },
  };
}

/**
 * Mods that trip over each other while they are being loaded: C2ME starts its threads while Mixin is still putting its own things in order
 * on the main one, and once in a few hundred starts a thread reads a list that is just being written. Nothing is wrong with the instance –
 * the next start goes through. (seen on Windows, 26.4.1)
 */
const STUMBLED = /ConcurrentModificationException\n(?:\s+at .*\n){1,6}?\s+at org\.spongepowered\.asm\.mixin\.transformer\.MixinCoprocessors\./;
const STUMBLE_MS = 180_000; // only a game that is still starting: nobody has played yet

/**
 * The game's process. @xmcl would read the jar and all libraries from end to end once more before it – they were looked at a
 * moment ago (installer.js, filecheck.js).
 */
const start = (options) => launch({ prechecks: [LaunchPrecheck.checkNatives, LaunchPrecheck.linkAssets], ...options });

const SLEEP_LOOK_MS = 30_000;
/**
 * How long the computer slept while a game ran: a laptop closed for the night with Minecraft open is no ten hours of play.
 * Looked at every half a minute – a look that comes minutes late means nothing ran in between. (Windows says „suspend” and
 * „resume” too, but the first one often arrives only after the second.) → { look() → ms slept so far, stop() }
 */
function sleepWatch({ now = Date.now, every = SLEEP_LOOK_MS } = {}) {
  let last = now();
  let slept = 0;
  const look = () => {
    const gap = now() - last;
    if (gap > every * 4) slept += gap - every;
    last += gap;
    return slept;
  };
  const timer = setInterval(look, every);
  timer.unref?.();
  return { look, stop: () => clearInterval(timer) };
}

/**
 * Keeps track of running games. Events:
 *   log    { instanceId, line, stream }
 *   again  { instanceId } – the game stumbled at its start (STUMBLED) and was started once more, by itself
 *   state  { instanceId, state: 'starting' | 'running' | 'exited' | 'crashed', crash?, code?, playedMs?, lastedMs?, benchmark?, stopped?, failed? }
 *          (lastedMs: only when the computer slept meanwhile – from the start to the end, the sleep included)
 *          (stopped: true – the player closed the game with ZATRZYMAJ; that is an ordinary end, not a crash. So is a game the
 *          player quit in the game, however its process ended – createEnding; its code is 0.
 *          failed: true – the game never started (Java could not be run…): 'exited' right after 'starting', and the
 *          error goes to the caller of start())
 */
class GameManager extends EventEmitter {
  constructor({ launchFn = start, setPriority = os.setPriority, ending = {}, sleep = {} } = {}) {
    super();
    this.launchFn = launchFn;
    this.setPriority = setPriority;
    this.ending = ending;
    this.sleep = sleep;
    this.running = new Map(); // instanceId → { process, startedAt, logs }
  }

  isRunning(instanceId) {
    return this.running.has(instanceId);
  }

  logs(instanceId) {
    return this.running.get(instanceId)?.logs ?? this.lastLogs?.get(instanceId) ?? [];
  }

  /** `benchmark: true` marks an FPS test – every state event of that run carries it (it is not a game session). */
  async start({ instance, options, priority = 'above_normal', onExit, benchmark = false }) {
    if (this.running.has(instance.id)) throw new Error('Ta instancja już działa.');
    const mark = benchmark ? { benchmark: true } : {};
    const startedAt = Date.now();
    const logs = [];
    const parsers = { stdout: createLogParser(), stderr: createLogParser() };
    // `more`: the second and later lines of one log message (a line break in it, a stack trace) – text that only
    // looks like a log header there may come from anyone (a chat message, a server's kick reason), lan.js ignores it.
    const ending = createEnding({
      ...this.ending,
      onHang: () => {
        if (!this.running.has(instance.id)) return;
        push('[Hammer Launcher] Gra się wyłączyła, ale jej proces został w tle – launcher go zamknął.', 'stdout');
        child.kill('SIGKILL');
      },
    });
    const push = (raw, stream) => {
      for (const [i, line] of (parsers[stream] ?? parsers.stdout)(raw).entries()) {
        if (!i) ending.line(line);
        logs.push({ line, stream, at: Date.now() });
        if (logs.length > 3000) logs.splice(0, logs.length - 3000);
        this.emit('log', { instanceId: instance.id, line, stream, ...(i ? { more: true } : {}) });
      }
    };
    this.emit('state', { instanceId: instance.id, state: 'starting', ...mark });
    let child;
    let shown = false; // „running” is said once, however many processes it took
    let again = false;
    try {
      child = await this.launchFn(options);
    } catch (err) {
      // Everybody who heard „starting” hears it is over – else „Gra teraz” on Discord, the play button and friends'
      // „w grze” would think a game runs here until the launcher is closed.
      this.emit('state', { instanceId: instance.id, state: 'exited', code: null, playedMs: 0, failed: true, ...mark });
      throw err;
    }
    this.running.set(instance.id, { process: child, startedAt, logs });
    const sleep = sleepWatch(this.sleep);
    const watch = () => {
      const own = child; // (a process that is gone has no say in the one after it)
      raisePriority(own.pid, priority, { setPriority: this.setPriority }); // not allowed on this system → the game still runs
      for (const [stream, src] of [['stdout', own.stdout], ['stderr', own.stderr]]) {
        let rest = '';
        src?.setEncoding?.('utf8');
        src?.on('data', (chunk) => {
          const lines = (rest + chunk).split(/\r?\n/);
          rest = lines.pop();
          for (const line of lines) if (line) push(line, stream);
        });
      }
      const watcher = createMinecraftProcessWatcher(own);
      watcher.on('minecraft-window-ready', () => {
        if (!shown) this.emit('state', { instanceId: instance.id, state: 'running', ...mark });
        shown = true;
      });
      watcher.on('minecraft-exit', ({ code, signal, crashReport }) => own === child && finish(code, signal, crashReport));
      watcher.on('error', (err) => {
        if (own !== child) return;
        push(String(err?.message ?? err), 'stderr');
        finish(-1, null, '');
      });
    };
    /** The same start once more, after a stumble; true when a new process is there. */
    const restart = async () => {
      push('[Hammer Launcher] Mody potknęły się o siebie przy wczytywaniu – launcher uruchamia grę jeszcze raz.', 'stdout');
      const next = await this.launchFn(options).catch(() => null);
      if (!next) return false;
      child = next;
      const run = this.running.get(instance.id);
      run.process = child;
      watch();
      this.emit('again', { instanceId: instance.id });
      if (run.stopping) this.stop(instance.id); // ZATRZYMAJ in between
      return true;
    };
    const finish = async (code, signal, crashReport = '') => {
      if (!this.running.has(instance.id)) return;
      if (!again && code !== 0 && !this.running.get(instance.id).stopping && !ending.quitting && Date.now() - startedAt < STUMBLE_MS && STUMBLED.test(logs.map((l) => l.line).join('\n'))) {
        again = true;
        if (await restart()) return;
      }
      const stopped = Boolean(this.running.get(instance.id).stopping);
      this.running.delete(instance.id);
      this.lastLogs ??= new Map();
      this.lastLogs.set(instance.id, logs);
      ending.over();
      if (ending.quitting && !stopped) code = 0;
      const report = (code !== 0 ? newestCrashReport(instance.dir, startedAt) : '') || crashReport; // (the file is whole, what the game printed comes in pieces)
      // A game the player stopped is killed (on Windows its exit code is 1): an ordinary end, not a crash.
      let crash = stopped || ending.quitting ? null : analyze({ code, signal, crashReport: report, log: logs.slice(-400).map((l) => l.line).join('\n') });
      if (crash?.unknown) {
        const mod = report ? culprit(instance.dir, report) : null;
        crash = mod ? explain(crash, mod, instance.mcVersion) : crash;
        delete crash.unknown;
      }
      const slept = sleep.look();
      sleep.stop();
      const lastedMs = Date.now() - startedAt;
      const playedMs = Math.max(0, lastedMs - slept);
      this.emit('state', { instanceId: instance.id, state: crash && code !== 0 ? 'crashed' : 'exited', code, crash, playedMs, ...(slept ? { lastedMs } : {}), ...(stopped ? { stopped: true } : {}), ...mark });
      onExit?.({ code, crash, playedMs });
    };
    watch();
    return child;
  }

  stop(instanceId) {
    const run = this.running.get(instanceId);
    if (!run) return false;
    run.stopping = true;
    run.process.kill();
    return true;
  }
}

module.exports = { GameManager, sleepWatch, createEnding, QUITTING, buildLaunchOptions, createLogParser, memoryFor, parseAddress, supportsQuickPlay, countMods, priorityFor, raisePriority, PRIORITY };
