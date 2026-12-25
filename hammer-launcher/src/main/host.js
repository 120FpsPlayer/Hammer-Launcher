'use strict';

/**
 * „Mój serwer” – a real Minecraft server on the player's own computer (the owner, 24 December: „chcę, aby launcher miał
 * taką funkcję hosting serwera … za darmo … żeby nie ściągało z mojego komputera ani z serwera”). Everything runs and
 * stays here; friends come in through the player's own free playit.gg address (playit.js) or from the same home network.
 *
 *   <launcher folder>/hosting/<id>/server.json   the server as the launcher knows it
 *   <launcher folder>/hosting/<id>/server/       its folder: the server's files, world/, plugins/ or mods/, server.properties
 *   <launcher folder>/hosting/<id>/backups/      copies of the world (zip)
 *
 * One server runs at a time: the game wants the rest of the computer, and one address is enough for all of them. The
 * server is a child of the launcher – it is stopped the way an administrator would („stop” in its console), so the world
 * is always saved; quitting the launcher waits for it (services.js beforeQuit). No Electron here.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { readJson, writeJson } = require('./store');
const { compareVersions } = require('./hammerclient');
const { jvmArgs, initialMemory } = require('./jvm');
const { slug } = require('./instances');
const { createHostFiles, KINDS } = require('./hostfiles');
const { parseProperties, readFields, cleanFields, writeFields } = require('./hostprops');
const { createHostDomain } = require('./hostdomain');
const { meaning, explain, levelOf, plain, split } = require('./hostlog');
const { walk, dirSize, stamp, freeName, isPlainName, move, explained } = require('./fsutil');
const { createZip, openZip } = require('./zipstream');
const { insideDir, userAgent } = require('./net');
const { readNbt, get, text } = require('./nbt');

const MAX_SERVERS = 20;
const LOG_LINES = 1500;
const STOP_MS = 60_000; // how long a server may take to save and close before the window offers to end it by force
const AUTO_BACKUP_EVERY = 20 * 3600_000; // a copy of the world before a start, once a day
const AUTO_KEPT = 5;
const PAPER_LOOK_EVERY = 24 * 3600_000;
const NICK = /^[A-Za-z0-9_]{1,16}$/;
/** Mojang's own log settings for old games (hostfiles.js LOG4J) name the server's window, which is not there: two red lines that mean nothing. */
const NOISE = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d,\d+ main ERROR .*(?:element Queue|ServerGuiConsole)/;
/** The folders of a world: Paper keeps the Nether and the End next to the main one (until 26.x). */
const WORLDS = ['world', 'world_nether', 'world_the_end'];
/** Game rules the window has a switch for: the name since 1.13, and the one since 1.21.11. */
const RULES = {
  keepInventory: { old: 'keepInventory', now: 'keep_inventory' },
  mobGriefing: { old: 'mobGriefing', now: 'mob_griefing' },
  daylight: { old: 'doDaylightCycle', now: 'advance_time' },
  weather: { old: 'doWeatherCycle', now: 'advance_weather' },
  pvp: { old: null, now: 'pvp' }, // (before that it is a setting in server.properties)
};
const NEW_RULES = '1.21.11';
/** Settings a running server takes at once, as console commands; the others wait for its next start. */
const LIVE = {
  'white-list': (v) => `whitelist ${v ? 'on' : 'off'}`,
  difficulty: (v) => `difficulty ${v}`,
  gamemode: (v) => `defaultgamemode ${v}`,
};

const dashed = (id) => {
  const h = String(id ?? '').replace(/-/g, '').toLowerCase();
  return /^[0-9a-f]{32}$/.test(h) ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : null;
};
/** The id a server without „Tylko konta premium” gives a nick (Java's UUID.nameUUIDFromBytes of „OfflinePlayer:<nick>”). */
function offlineUuid(name) {
  const h = crypto.createHash('md5').update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  return dashed(h.toString('hex'));
}

/** Memory for the server in MB: the game on the same computer needs its own – a third of what there is, 1.5 to 6 GB. */
function recommendServerMemory(totalBytes, kind = 'paper') {
  const total = Math.floor(totalBytes / 1024 ** 2);
  const mb = total <= 6144 ? 1536 : total <= 9216 ? 2048 : total <= 17408 ? 4096 : 6144;
  return kind === 'vanilla' ? Math.min(mb, 4096) : mb;
}

/** This computer's address in the home network („192.168.1.10”) – null when there is none. */
function lanAddress(interfaces = os.networkInterfaces()) {
  const all = Object.entries(interfaces).flatMap(([name, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, address: a.address })));
  const real = all.filter((a) => !/virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|tailscale|zerotier|hamachi|radmin/i.test(a.name));
  const rank = (a) => (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 2 : 9);
  return [...(real.length ? real : all)].sort((a, b) => rank(a) - rank(b)).find((a) => rank(a) < 9)?.address ?? null;
}

/** Is the port free on this computer? */
const portFree = (port) =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen({ port, host: '0.0.0.0', exclusive: true }, () => probe.close(() => resolve(true)));
  });

/**
 * Is `pid` still the Java of a server the launcher started? (A launcher that was killed leaves its server running – with
 * the world open and the port taken.) Windows: the program's name; elsewhere its command line has the server's folder.
 */
const ourProcess = (pid, folder) =>
  new Promise((resolve) => {
    if (!Number.isInteger(pid) || pid <= 1) return resolve(false);
    if (process.platform !== 'win32') {
      try {
        return resolve(fs.readlinkSync(`/proc/${pid}/cwd`) === folder);
      } catch {
        return resolve(false);
      }
    }
    return execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 8000 }, (err, out) => resolve(!err && /^"java\.exe"/i.test(String(out).trim())));
  });

/** The version a world was last opened in („1.21.8”) – null when it cannot be read. */
function worldVersion(dir) {
  for (const name of ['level.dat', 'level.dat_old']) {
    try {
      const version = text(get(get(readNbt(fs.readFileSync(path.join(dir, name))), 'Data'), 'Version', 'Name'));
      if (version) return version;
    } catch {
      // the next one
    }
  }
  return null;
}

const readList = (file) => {
  const list = readJson(file, []);
  return Array.isArray(list) ? list.filter((x) => x && typeof x.name === 'string') : [];
};

/**
 * instances: { list(), get(id) } · prepareJava(component, onProgress) → the java program · owner() → { id, name } of the
 * selected account · tunnel: createPlayit(…) · emit(channel, payload): 'host:state' (a server's view), 'host:log'
 * ({ id, lines }) · domains: { ask, about } – the website that gives a server its own name (hostdomain.js; null: none) · trash(path) · isPlaying(instanceId) · icon: a 64×64 PNG for new servers (a path).
 */
function createHost({ dir, content, modrinth, instances, prepareJava, owner = () => null, tunnel, versionsApi, fetchFn = (...a) => fetch(...a), spawnFn = spawn, emit = () => {}, trash = null, isPlaying = () => false, totalMem = os.totalmem(), icon = null, now = () => Date.now(), files = createHostFiles({ fetchFn, versionsApi, now }), freePort = portFree, isOurs = ourProcess, website = '', buildInvite = null, domains: domainParts = null, t = (text) => text }) {
  const home = (id) => path.join(dir, id);
  const serverDir = (id) => path.join(home(id), 'server');
  const backupsDir = (id) => path.join(home(id), 'backups');
  const file = (id) => path.join(home(id), 'server.json');
  const propsFile = (id) => path.join(serverDir(id), 'server.properties');
  const exists = (id) => typeof id === 'string' && /^[a-z0-9-]{1,48}$/.test(id) && fs.existsSync(file(id));

  function read(id) {
    if (!exists(id)) throw new Error('Nie ma już takiego serwera – odśwież stronę.');
    const data = readJson(file(id), null);
    if (!data || !KINDS[data.kind]) throw new Error('Ustawienia tego serwera są uszkodzone.');
    return { ...data, id };
  }
  function patch(id, change) {
    const { id: _id, ...data } = { ...read(id), ...change };
    writeJson(file(id), data);
    return read(id);
  }
  const all = () => {
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && exists(d.name)).map((d) => d.name);
    } catch {
      return [];
    }
    return names
      .map((id) => {
        try {
          return read(id);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => (b.lastStarted ?? 0) - (a.lastStarted ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  };

  /** The server's own name, moj-survival.hammerclient.com – playit.gg's address stays beside it. */
  const domains = domainParts && createHostDomain({ fetchFn, now, ...domainParts, server: read, others: (id) => all().filter((s) => s.id !== id), save: (id, domain) => patch(id, { domain }), changed: (id) => changed(id) });
  const targetOf = () => tunnel?.view().address ?? null;
  /** The address friends get: the server's own name once it leads here, else the one from playit.gg. */
  const addressOf = (s) => (targetOf() && domains?.view(s, targetOf()).ready ? s.domain.address : targetOf());
  /** Something changed with the server or its tunnel: is there an address that wants a name? */
  function named() {
    const id = active();
    const on = id && runs.get(id)?.state === 'running' && read(id).autoAddress !== false && tunnel?.view().phase === 'online';
    domains?.follow(on ? id : null, on ? targetOf() : null);
  }

  /* ── what runs now ── */
  // id → { state: 'preparing' | 'starting' | 'running' | 'stopping', child, startedAt, progress, players: Map(name → since),
  //        knocking: Map(name → { uuid, at }), uuids: Map(name → uuid), waits: [], restart: bool, cancelled }
  const runs = new Map();
  const logs = new Map(); // id → [{ line, level, at }] – also of a server that has stopped
  const errors = new Map(); // id → why it stopped by itself
  const working = new Map(); // id → what is being done to a stopped server („Robię kopię świata…”)

  /** The settings: what the file says, with what still waits for the next start on top. */
  function fieldsOf(s) {
    let props = parseProperties('');
    let made = false;
    try {
      props = parseProperties(fs.readFileSync(propsFile(s.id), 'utf8'));
      made = Boolean(s.lastStarted);
    } catch {
      // never started yet
    }
    return { ...readFields(props, s.mcVersion, { made }), ...(s.pending ?? {}) };
  }

  function view(s) {
    const run = runs.get(s.id);
    const fields = fieldsOf(s);
    const lan = lanAddress();
    const port = s.port;
    const at = (host) => (port === 25565 ? host : `${host}:${port}`);
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      kindName: KINDS[s.kind].name,
      mcVersion: s.mcVersion,
      beta: Boolean(s.installed?.beta),
      memoryMb: s.memoryMb,
      port,
      autoAddress: s.autoAddress !== false,
      showFriends: s.showFriends !== false, // friends in the launcher see „ma otwarty serwer” with „Dołącz”
      instanceId: s.instanceId && instances.get(s.instanceId) ? s.instanceId : null,
      state: run?.state ?? 'stopped',
      progress: run?.progress ?? null,
      working: working.get(s.id) ?? null,
      startedAt: run?.state === 'running' || run?.state === 'stopping' ? run.startedAt : null,
      stoppingSince: run?.stoppingSince ?? null,
      lastStarted: s.lastStarted ?? null,
      players: [...(run?.players ?? new Map())].map(([name, since]) => ({ name, since })),
      knocking: [...(run?.knocking ?? new Map())].map(([name, k]) => ({ name, at: k.at })),
      maxPlayers: fields['max-players'] ?? 20,
      whitelist: Boolean(fields['white-list']),
      onlineMode: fields['online-mode'] !== false,
      error: errors.get(s.id) ?? null,
      restart: Boolean(run?.restart), // something changed that only the next start brings
      address: { local: at('localhost'), lan: lan ? at(lan) : null },
      domain: domains?.view(s, targetOf()) ?? { name: null, address: null, ready: false, waiting: false },
      world: fs.existsSync(path.join(serverDir(s.id), 'world', 'level.dat')),
    };
  }
  const changed = (id) => {
    named();
    if (!exists(id)) return;
    emit('host:state', view(read(id)));
  };

  /* ── the console ── */
  let batch = null; // lines on their way to the window: many at once, not one message per line
  function say(id, line) {
    const entry = { line, level: levelOf(line), at: now() };
    const log = logs.get(id) ?? [];
    log.push(entry);
    if (log.length > LOG_LINES) log.splice(0, log.length - LOG_LINES);
    logs.set(id, log);
    if (batch && batch.id !== id) flushLog();
    batch ??= { id, lines: [], timer: setTimeout(flushLog, 120) };
    batch.lines.push(entry);
  }
  function flushLog() {
    if (!batch) return;
    clearTimeout(batch.timer);
    const { id, lines } = batch;
    batch = null;
    emit('host:log', { id, lines });
  }

  function hear(id, run, raw) {
    const line = plain(raw);
    if (!line || NOISE.test(line)) return;
    // An answer the launcher itself asked for (game rules) does not go into the player's console.
    for (const wait of [...run.waits]) {
      const hit = wait.test(split(line).text, line);
      if (hit === undefined) continue;
      run.waits.splice(run.waits.indexOf(wait), 1);
      wait.resolve(hit);
      if (wait.quiet) return;
    }
    say(id, line);
    const m = meaning(line);
    if (!m) return;
    if (m.ready && run.state === 'starting') {
      run.state = 'running';
      run.startedAt = now();
      run.progress = null;
    } else if (m.joined) {
      run.players.set(m.joined, now());
      run.knocking.delete(m.joined);
    } else if (m.left) run.players.delete(m.left);
    else if (m.known) {
      run.uuids.set(m.known, m.uuid);
      return;
    } else if (m.denied) {
      if (m.uuid) run.uuids.set(m.denied, m.uuid);
      const first = !run.knocking.has(m.denied);
      run.knocking.set(m.denied, { uuid: m.uuid ?? run.uuids.get(m.denied) ?? null, at: now() });
      while (run.knocking.size > 8) run.knocking.delete(run.knocking.keys().next().value);
      if (first) emit('host:knock', { id, name: m.denied });
    } else return;
    changed(id);
  }

  /** Writes a line into the server's console. */
  function tell(id, command) {
    const run = runs.get(id);
    if (!run?.child || !['starting', 'running', 'stopping'].includes(run.state)) throw new Error('Serwer nie działa.');
    run.child.stdin.write(`${command}\n`);
  }
  /** …and waits for the line that answers it: test(message) → what it says, or undefined for another line. */
  function ask(id, command, test, { quiet = true, ms = 2500 } = {}) {
    const run = runs.get(id);
    return new Promise((resolve) => {
      const wait = { test, quiet, resolve: (v) => (clearTimeout(timer), resolve(v)) };
      const timer = setTimeout(() => {
        run.waits = run.waits.filter((w) => w !== wait);
        resolve(null);
      }, ms);
      run.waits.push(wait);
      tell(id, command);
    });
  }

  /* ── making one ── */

  function cleanName(value) {
    const name = String(value ?? '').replace(/[\x00-\x1f\x7f§]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
    if (!name) throw new Error('Podaj nazwę serwera.');
    return name;
  }
  const cleanMemory = (mb, kind) => {
    const most = Math.max(1024, Math.floor((totalMem / 1024 ** 2) * 0.75));
    const n = Math.round(Number(mb) / 256) * 256;
    return Math.min(most, Math.max(1024, Number.isFinite(n) && n > 0 ? n : recommendServerMemory(totalMem, kind)));
  };
  function cleanPort(value) {
    const port = Number(value);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port to liczba od 1024 do 65535 – zwykle 25565.');
    return port;
  }

  /**
   * A new server – only its folder and settings; the files come with the first start. `eula` must be the player's own
   * tick under Minecraft's EULA. `world` { instanceId, folder }: a copy of a singleplayer world; `instanceId`: the
   * instance whose mods go along (Fabric).
   */
  async function create({ name, kind, mcVersion, memoryMb, eula, seed = '', fields = {}, world = null, instanceId = null } = {}) {
    if (eula !== true) throw new Error('Serwer Minecrafta można postawić dopiero po zgodzie na regulamin Minecrafta (EULA).');
    const k = KINDS[kind];
    if (!k) throw new Error('Wybierz rodzaj serwera.');
    if (all().length >= MAX_SERVERS) throw new Error(`Możesz mieć najwyżej ${MAX_SERVERS} serwerów – usuń któryś, żeby zrobić nowy.`);
    const title = cleanName(name);
    const mc = String(mcVersion ?? '');
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(mc) || compareVersions(mc, k.min) < 0) throw new Error('Wybierz wersję Minecrafta.');
    const from = world ? worldSource(world, mc) : null;
    const source = instanceId ? instances.get(String(instanceId)) : null;
    fs.mkdirSync(dir, { recursive: true });
    let id = slug(title).replace(/^instancja/, 'serwer');
    while (fs.existsSync(home(id))) id = `${slug(title).slice(0, 25)}-${crypto.randomBytes(3).toString('hex')}`;
    const target = serverDir(id);
    try {
      fs.mkdirSync(target, { recursive: true });
      if (k.folder) fs.mkdirSync(path.join(target, k.folder), { recursive: true });
      writeJson(file(id), { name: title, kind, mcVersion: mc, memoryMb: cleanMemory(memoryMb, kind), port: 25565, autoAddress: true, eulaAt: now(), createdAt: now(), instanceId: source?.id ?? null });
      fs.writeFileSync(path.join(target, 'eula.txt'), 'eula=true\n');
      const props = parseProperties('');
      const wanted = { ...cleanFields(Object.fromEntries(['max-players', 'gamemode', 'difficulty', 'hardcore', 'pvp', 'white-list', 'online-mode', 'view-distance', 'simulation-distance', 'spawn-protection', 'allow-flight', 'enable-command-block'].map((key) => [key, require('./hostprops').FIELDS[key].value]))), motd: `§6§l${title}\n§7${t('Postawiony w Hammer Launcherze')}`, ...cleanFields(fields) };
      writeFields(props, wanted, mc);
      props.set('server-port', 25565);
      props.set('level-name', 'world');
      if (String(seed).trim() && !from) props.set('level-seed', String(seed).trim().slice(0, 64));
      fs.writeFileSync(propsFile(id), props.text());
      if (icon) fs.copyFileSync(icon, path.join(target, 'server-icon.png'));
      seedOwner(id, wanted['online-mode'] !== false);
      if (from) await copyFolder(from.dir, path.join(target, 'world'));
      if (source && kind === 'fabric') await takeMods(read(id), source);
    } catch (err) {
      fs.rmSync(home(id), { recursive: true, force: true });
      throw err;
    }
    changed(id);
    return view(read(id));
  }

  /** The player's own account: on the white list and an operator from the first start. */
  function seedOwner(id, online) {
    const me = owner();
    if (!me?.name || !NICK.test(me.name)) return;
    const uuid = online ? dashed(me.id) : offlineUuid(me.name);
    if (!uuid) return;
    const put = (name, entry) => {
      const target = path.join(serverDir(id), name);
      const list = readList(target).filter((x) => x.name.toLowerCase() !== me.name.toLowerCase());
      fs.writeFileSync(target, JSON.stringify([...list, entry], null, 2));
    };
    put('whitelist.json', { uuid, name: me.name });
    put('ops.json', { uuid, name: me.name, level: 4, bypassesPlayerLimit: false });
  }

  /**
   * „Tylko konta premium” was switched: a server without it knows everybody under another id (made from the nick), so the
   * people already let in – and the operators – would be strangers. Back on: the owner gets the real id again, the others
   * are looked up at Mojang (without a connection they knock once more).
   */
  async function samePeople(id, online) {
    seedOwner(id, online);
    for (const name of ['whitelist.json', 'ops.json']) {
      const target = path.join(serverDir(id), name);
      const out = [];
      for (const x of readList(target)) {
        const real = x.uuid?.[14] === '4'; // (version 4: a real account, 3: made from the nick)
        if (real === online) out.push(x);
        else if (!online) out.push({ ...x, uuid: offlineUuid(x.name) });
        else out.push(await lookUp(x.name).then((who) => ({ ...x, ...who }), () => x));
      }
      if (out.length) fs.writeFileSync(target, JSON.stringify(out, null, 2));
    }
  }

  async function copyFolder(from, to, { skip = (rel) => rel === 'session.lock' || rel.endsWith('/session.lock') } = {}) {
    const list = [];
    await walk(from, (f) => (skip(f.rel) ? null : list.push(f)));
    await explained('Nie udało się skopiować świata', async () => {
      for (const f of list) {
        const target = insideDir(to, f.rel);
        await fsp.mkdir(path.dirname(target), { recursive: true });
        await fsp.copyFile(f.path, target);
      }
    });
    return list.length;
  }

  /** A singleplayer world to copy: checked (closed, not from a newer game than the server). */
  function worldSource({ instanceId, folder } = {}, mc) {
    const instance = instances.get(String(instanceId ?? ''));
    if (!instance || !isPlainName(folder)) throw new Error('Wybierz świat z listy.');
    const from = path.join(instance.dir, 'saves', folder);
    if (!fs.existsSync(path.join(from, 'level.dat'))) throw new Error('Nie ma już takiego świata – odśwież listę.');
    if (isPlaying(instance.id)) throw new Error('Ten świat może być teraz otwarty w grze. Zamknij grę i spróbuj ponownie.');
    const version = worldVersion(from);
    if (version && /^\d+\.\d+/.test(version) && compareVersions(version, mc) > 0) throw new Error(`Ten świat był otwarty w Minecrafcie ${version}, a serwer ma ${mc}. Wybierz serwer w wersji ${version} albo nowszej – starszy zepsułby świat.`);
    return { dir: from, version };
  }

  /** The mods of a Fabric instance that belong on a server too – the ones that only work in the game stay behind. */
  async function takeMods(s, instance) {
    const target = path.join(serverDir(s.id), 'mods');
    fs.mkdirSync(target, { recursive: true });
    if (instance.loader !== 'fabric' && instance.loader !== 'quilt') return { taken: 0, left: 0 };
    const list = content.list(instance, 'mod').filter((m) => m.enabled);
    const ids = [...new Set(list.map((m) => m.projectId).filter(Boolean))];
    const projects = new Map(((await modrinth.projects(ids).catch(() => [])) ?? []).map((p) => [p.id, p]));
    let taken = 0;
    for (const m of list) {
      const jar = path.join(instance.dir, 'mods', m.file);
      if (projects.get(m.projectId)?.server_side === 'unsupported' || clientOnly(jar)) continue;
      fs.copyFileSync(jar, path.join(target, m.file));
      const entry = content.indexEntry(instance, 'mod', m.file);
      if (entry) content.setIndexEntry(asInstance(s), 'mod', m.file, entry);
      taken += 1;
    }
    return { taken, left: list.length - taken };
  }
  function clientOnly(jar) {
    try {
      const AdmZip = require('adm-zip');
      const entry = new AdmZip(jar).getEntry('fabric.mod.json');
      return JSON.parse(entry.getData().toString('utf8').replace(/[\u0000-\u0019]+/g, ' ')).environment === 'client';
    } catch {
      return false;
    }
  }

  /* ── start and stop ── */

  const active = () => [...runs.keys()][0] ?? null;

  async function start(id, { repair = false } = {}) {
    let s = read(id);
    if (runs.has(id)) return view(s);
    if (working.has(id)) throw new Error('Chwila – najpierw skończę to, co robię z tym serwerem.');
    const other = active();
    if (other) throw new Error(`Najpierw zatrzymaj serwer „${read(other).name}” – naraz może działać jeden.`);
    const run = { state: 'preparing', child: null, startedAt: null, progress: { label: 'Przygotowuję serwer…', percent: null }, players: new Map(), knocking: new Map(), uuids: new Map(), waits: [], restart: false, cancelled: false };
    runs.set(id, run);
    errors.delete(id);
    logs.set(id, []);
    changed(id);
    let last = 0;
    const progress = (label, done, total) => {
      const percent = total ? Math.min(100, Math.round((done / total) * 100)) : null;
      if (run.progress?.label === label && run.progress.percent === percent) return;
      const same = run.progress?.label === label;
      run.progress = { label, percent };
      if (same && now() - last < 150) return;
      last = now();
      changed(id);
    };
    const alive = () => {
      if (run.cancelled) throw Object.assign(new Error('Zatrzymano.'), { cancelled: true });
    };
    try {
      if (!(await freePort(s.port)) && !(await endOrphan(s.port))) throw new Error(explain(['FAILED TO BIND TO PORT'], { port: s.port }));
      alive();
      progress('Pobieram pliki serwera', 0, 0);
      const fresh = s.kind === 'paper' && now() - (s.paperLook ?? 0) > PAPER_LOOK_EVERY;
      const got = await files.install({ kind: s.kind, mc: s.mcVersion, dir: serverDir(id), have: s.installed ?? null, full: repair, fresh, onProgress: (d, t) => progress('Pobieram pliki serwera', d, t) });
      s = patch(id, { installed: got.installed, ...(fresh ? { paperLook: now() } : {}) });
      alive();
      progress('Przygotowuję Javę', 0, 0);
      const java = await prepareJava(got.component, (label, d, t) => progress(label ?? 'Przygotowuję Javę', d, t));
      alive();
      await autoBackup(s, (d, t) => progress('Robię kopię świata', d, t));
      alive();
      if (s.pending && 'online-mode' in s.pending) await samePeople(id, s.pending['online-mode']);
      settle(s);
      progress('Uruchamiam serwer', 0, 0);
      launch(read(id), run, java, got);
    } catch (err) {
      runs.delete(id);
      if (!err.cancelled) errors.set(id, err?.message ?? String(err));
      changed(id);
      if (!err.cancelled) throw err;
    }
    return view(read(id));
  }

  /** A server of ours that outlived its launcher is ended, so the new one can start. → whether the port is free now. */
  async function endOrphan(port) {
    for (const s of all()) {
      const note = path.join(home(s.id), 'run.json');
      const pid = readJson(note, null)?.pid;
      if (!(await isOurs(pid, serverDir(s.id)))) continue;
      try {
        process.kill(pid); // (elsewhere than on Windows this asks the server to save and close)
      } catch {
        // it has just gone
      }
      for (let n = 0; n < 40; n += 1) {
        await new Promise((r) => setTimeout(r, 250));
        if (await freePort(port)) break;
      }
      fs.rmSync(note, { force: true });
    }
    return freePort(port);
  }

  /** What was changed while the server ran goes into its files now, right before a start (a running server writes its own over them). */
  function settle(s) {
    let raw = '';
    try {
      raw = fs.readFileSync(propsFile(s.id), 'utf8');
    } catch {
      // gone – the server writes a new one
    }
    const props = parseProperties(raw);
    if (s.pending) writeFields(props, s.pending, s.mcVersion);
    props.set('server-port', s.port);
    props.set('level-name', 'world');
    fs.writeFileSync(propsFile(s.id), props.text());
    fs.writeFileSync(path.join(serverDir(s.id), 'eula.txt'), 'eula=true\n'); // (the player's tick when the server was made)
    patch(s.id, { pending: undefined, lastStarted: now() });
  }

  function launch(s, run, java, got) {
    const cwd = serverDir(s.id);
    const folder = KINDS[s.kind].folder;
    const count = folder ? fs.readdirSync(path.join(cwd, folder), { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.jar')).length : 0;
    const env = { ...process.env };
    for (const key of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS']) delete env[key];
    const args = [
      `-Xms${Math.min(s.memoryMb, initialMemory({ preset: 'recommended', maxMemory: s.memoryMb, totalMem }) ?? 1024)}M`,
      `-Xmx${s.memoryMb}M`,
      ...jvmArgs({ preset: 'recommended', custom: '', javaMajor: got.major, memoryMb: s.memoryMb, modCount: count }),
      ...got.args,
      '-Dstdin.encoding=UTF-8', // (Java 25 reads the console in Windows' own code page otherwise: „ż” would come as „Å¼”)
      ...(s.kind === 'paper' ? ['-Dterminal.jline=false', '-Dterminal.ansi=false'] : []),
      '-jar',
      got.jar,
      'nogui',
      ...(s.kind === 'paper' && compareVersions(s.mcVersion, '1.13') < 0 ? ['--nojline'] : []), // (the switch above is newer)
    ];
    const child = spawnFn(java, args, { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    run.child = child;
    if (child.pid) writeJson(path.join(home(s.id), 'run.json'), { pid: child.pid, at: now() });
    run.state = 'starting';
    run.progress = { label: 'Serwer się uruchamia', percent: null };
    child.stdin?.on?.('error', () => {});
    for (const src of [child.stdout, child.stderr]) {
      let rest = '';
      src?.setEncoding?.('utf8');
      src?.on('data', (chunk) => {
        const lines = (rest + chunk).split(/\r?\n/);
        rest = lines.pop();
        for (const line of lines) hear(s.id, run, line);
      });
    }
    let over = false;
    const end = (code, err) => {
      if (over) return;
      over = true;
      const asked = run.state === 'stopping';
      for (const wait of run.waits) wait.resolve(null);
      runs.delete(s.id);
      fs.rmSync(path.join(home(s.id), 'run.json'), { force: true });
      flushLog();
      tunnel?.stop().catch(() => null);
      if (!asked && (code !== 0 || !run.startedAt)) {
        errors.set(s.id, explain(logs.get(s.id) ?? [], { port: s.port }) ?? (err ? `Nie udało się uruchomić serwera (${err.code ?? err.message}).` : `Serwer zamknął się przez błąd${Number.isInteger(code) ? ` (kod ${code})` : ''}. Co się stało, widać w Konsoli.`));
      }
      changed(s.id);
      run.gone?.();
    };
    child.on('error', (err) => end(-1, err));
    child.on('exit', (code) => setTimeout(end, 50, code)); // (its last lines come right after)
    if (s.autoAddress !== false) tunnel?.start(s.port).catch(() => null);
    changed(s.id);
  }

  /** „stop” in the console: the server saves the world and closes. → when it has closed (or after STOP_MS). */
  async function stop(id, { ms = STOP_MS } = {}) {
    const run = runs.get(id);
    if (!run) return true;
    if (!run.child) {
      run.cancelled = true;
      return true;
    }
    const gone = new Promise((resolve) => {
      const before = run.gone;
      run.gone = () => (before?.(), resolve(true));
    });
    if (run.state !== 'stopping') {
      try {
        tell(id, 'stop');
      } catch {
        // it is closing already
      }
      run.state = 'stopping';
      run.stoppingSince = now();
      run.progress = null;
      changed(id);
    }
    let timer;
    const late = new Promise((resolve) => (timer = setTimeout(resolve, ms, false)));
    const done = await Promise.race([gone, late]);
    clearTimeout(timer);
    return done;
  }

  /** „Zamknij na siłę” – only when it does not close by itself: what was not saved is lost. */
  function kill(id) {
    const run = runs.get(id);
    if (!run?.child) return false;
    run.state = 'stopping';
    run.child.kill('SIGKILL');
    return true;
  }

  async function restart(id) {
    if (!(await stop(id))) throw new Error('Serwer jeszcze się nie zamknął – poczekaj chwilę.');
    return start(id);
  }

  function command(id, input) {
    const line = String(input ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().replace(/^\//, '').slice(0, 1000);
    if (!line) return false;
    say(id, `> ${line}`);
    if (/^stop$/i.test(line)) {
      stop(id).catch(() => null);
      return true;
    }
    tell(id, line);
    return true;
  }

  /* ── people ── */

  const listFile = (id, name) => path.join(serverDir(id), name);
  function people(id) {
    const s = read(id);
    const names = (f) => readList(listFile(id, f)).map((x) => x.name).sort((a, b) => a.localeCompare(b, 'pl'));
    const v = view(s);
    return { online: v.players, knocking: v.knocking, ops: names('ops.json'), whitelist: names('whitelist.json'), banned: names('banned-players.json'), owner: owner()?.name ?? null };
  }

  /** The id of a nick on this server: from the server's own console, else from Mojang – or made up without premium accounts. */
  async function uuidOf(id, name) {
    if (!view(read(id)).onlineMode) return { uuid: offlineUuid(name), name };
    const known = runs.get(id)?.uuids.get(name);
    if (known) return { uuid: known, name };
    return lookUp(name);
  }
  /** A nick at Mojang → { uuid, name } as the account spells it. */
  async function lookUp(name) {
    let res;
    try {
      res = await fetchFn(`https://api.minecraftservices.com/minecraft/profile/lookup/name/${encodeURIComponent(name)}`, { headers: { 'user-agent': userAgent(), accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new Error('Nie udało się sprawdzić tego nicku u Mojanga – sprawdź internet i spróbuj ponownie.');
    }
    if (res.status === 404 || res.status === 204) throw new Error(`Nie ma konta Minecraft o nicku „${name}”. Sprawdź pisownię.`);
    if (!res.ok) throw new Error('Mojang chwilowo nie odpowiada – spróbuj ponownie za chwilę.');
    const data = await res.json().catch(() => null);
    const uuid = dashed(data?.id);
    if (!uuid) throw new Error('Mojang chwilowo nie odpowiada – spróbuj ponownie za chwilę.');
    return { uuid, name: NICK.test(data.name) ? data.name : name };
  }

  /**
   * action: 'allow' | 'deny' (the white list), 'op' | 'deop', 'kick', 'ban', 'pardon', 'ignore' (a knock). The white list
   * is changed in its file and read again by a running server: the game's own „whitelist add” looks the nick up in lower
   * case and – without premium accounts – writes an id that never matches.
   */
  async function person(id, action, nick) {
    const name = String(nick ?? '').trim();
    if (!NICK.test(name)) throw new Error('Nick Minecraft ma od 1 do 16 znaków: litery, cyfry i podkreślenie.');
    const run = runs.get(id);
    const running = run?.state === 'running';
    const same = (x) => x.name.toLowerCase() === name.toLowerCase();
    const edit = (f, fn) => {
      const target = listFile(id, f);
      fs.writeFileSync(target, JSON.stringify(fn(readList(target)), null, 2));
    };
    if (action === 'allow') {
      const who = await uuidOf(id, name);
      edit('whitelist.json', (list) => [...list.filter((x) => !same(x)), { uuid: who.uuid, name: who.name }]);
      run?.knocking.delete(name);
      if (running) tell(id, 'whitelist reload');
    } else if (action === 'deny') {
      edit('whitelist.json', (list) => list.filter((x) => !same(x)));
      if (running) tell(id, 'whitelist reload');
    } else if (action === 'ignore') run?.knocking.delete(name);
    else if (action === 'op' || action === 'deop') {
      if (running) tell(id, `${action} ${name}`);
      else if (action === 'deop') edit('ops.json', (list) => list.filter((x) => !same(x)));
      else {
        const who = await uuidOf(id, name);
        edit('ops.json', (list) => [...list.filter((x) => !same(x)), { uuid: who.uuid, name: who.name, level: 4, bypassesPlayerLimit: false }]);
      }
    } else if (action === 'pardon') {
      if (running) tell(id, `pardon ${name}`);
      else edit('banned-players.json', (list) => list.filter((x) => !same(x)));
    } else if (action === 'kick' || action === 'ban') {
      if (!running) throw new Error('Najpierw uruchom serwer.');
      tell(id, `${action} ${name}`);
    } else throw new Error('Nieznana czynność.');
    if (running && action !== 'ignore') await new Promise((r) => setTimeout(r, 250)); // (the server writes its lists)
    changed(id);
    return people(id);
  }

  /* ── settings ── */

  function settings(id) {
    const s = read(id);
    return { ...view(s), fields: fieldsOf(s), maxMemory: cleanMemory(1e9), recommended: recommendServerMemory(totalMem, s.kind) };
  }

  function setSettings(id, input = {}) {
    let s = read(id);
    const run = runs.get(id);
    const next = {};
    if ('name' in input) next.name = cleanName(input.name);
    if ('memoryMb' in input) next.memoryMb = cleanMemory(input.memoryMb, s.kind);
    if ('port' in input) next.port = cleanPort(input.port);
    if ('autoAddress' in input) next.autoAddress = input.autoAddress === true;
    if ('showFriends' in input) next.showFriends = input.showFriends === true;
    if (run && ((next.memoryMb && next.memoryMb !== s.memoryMb) || (next.port && next.port !== s.port))) run.restart = true;
    const fields = cleanFields(input.fields ?? {});
    const before = fieldsOf(s);
    for (const key of Object.keys(fields)) if (fields[key] === before[key]) delete fields[key];
    if (Object.keys(fields).length) {
      if (run) {
        const wait = { ...(s.pending ?? {}) };
        for (const [key, value] of Object.entries(fields)) {
          wait[key] = value; // (also what the server takes at once: its file gets it at the next start)
          if (LIVE[key] && run.state === 'running') tell(id, LIVE[key](value));
          else run.restart = true;
        }
        next.pending = wait;
      } else {
        const props = parseProperties(fs.existsSync(propsFile(id)) ? fs.readFileSync(propsFile(id), 'utf8') : '');
        writeFields(props, fields, s.mcVersion);
        fs.writeFileSync(propsFile(id), props.text());
        if ('online-mode' in fields) samePeople(id, fields['online-mode']).catch(() => null);
      }
    }
    s = patch(id, next);
    if (run?.child && 'autoAddress' in next) (next.autoAddress ? tunnel?.start(s.port) : tunnel?.stop())?.catch(() => null);
    changed(id);
    return settings(id);
  }

  /** The game rules of a running server: { keepInventory: true, … } – a rule this version does not have is left out. */
  async function rules(id) {
    const s = read(id);
    if (runs.get(id)?.state !== 'running') return {};
    const out = {};
    for (const [key, name] of ruleNames(s.mcVersion)) {
      const value = await ask(id, `gamerule ${name}`, (message) => {
        const m = /^Game ?rule (\S+) is currently set to:? (true|false)$/i.exec(message) ?? /^(\S+) = (true|false)$/.exec(message);
        if (m && m[1] === name) return m[2] === 'true';
        return /^(?:Incorrect argument for command|No game rule called)/.test(message) ? null : undefined;
      });
      if (value !== null) out[key] = value;
    }
    return out;
  }
  const ruleNames = (mc) => Object.entries(RULES).map(([key, r]) => [key, compareVersions(mc, NEW_RULES) >= 0 ? r.now : r.old]).filter(([, name]) => name);
  async function setRule(id, key, on) {
    const name = ruleNames(read(id).mcVersion).find(([k]) => k === key)?.[1];
    if (!name) throw new Error('Tej zasady nie ma w tej wersji gry.');
    if (runs.get(id)?.state !== 'running') throw new Error('Zasady gry zmienisz, gdy serwer działa.');
    tell(id, `gamerule ${name} ${on === true}`);
    return rules(id);
  }

  /** Another game version: only a newer one (an older game breaks the world), with a copy of the world first. */
  async function changeVersion(id, mc) {
    const s = read(id);
    needStopped(id);
    const list = await files.versions(s.kind);
    if (!list.includes(mc)) throw new Error('Nie ma takiej wersji dla tego rodzaju serwera.');
    if (view(s).world && compareVersions(mc, s.mcVersion) < 0) throw new Error('Świata nie da się cofnąć do starszej wersji gry – zepsułby się. Zrób nowy serwer w tej wersji.');
    if (view(s).world) await backup(id, { note: '-przed' });
    patch(id, { mcVersion: mc, installed: null, paperLook: 0 });
    changed(id);
    return settings(id);
  }

  async function remove(id) {
    needStopped(id);
    const { domain } = read(id);
    logs.delete(id);
    errors.delete(id);
    if (trash) await trash(home(id));
    else await explained('Nie udało się usunąć serwera', () => fsp.rm(home(id), { recursive: true, force: true }));
    domains?.release(domain, all()).catch(() => null);
    emit('host:removed', { id });
    return true;
  }

  function needStopped(id) {
    read(id);
    if (runs.has(id)) throw new Error('Najpierw zatrzymaj serwer.');
    if (working.has(id)) throw new Error('Chwila – najpierw skończę to, co robię z tym serwerem.');
  }
  async function during(id, label, fn) {
    working.set(id, label);
    changed(id);
    try {
      return await fn();
    } finally {
      working.delete(id);
      changed(id);
    }
  }

  /* ── the world and its copies ── */

  async function pack(id, note, onProgress) {
    const base = serverDir(id);
    const list = [];
    let total = 0;
    for (const folder of WORLDS) {
      await walk(path.join(base, folder), (f) => {
        if (f.rel === 'session.lock') return;
        list.push({ path: f.path, name: `${folder}/${f.rel}`, size: f.size, mtimeMs: f.mtimeMs });
        total += f.size;
      });
    }
    if (!list.length) throw new Error('Ten serwer nie ma jeszcze świata – uruchom go najpierw.');
    const out = backupsDir(id);
    return explained('Nie udało się zrobić kopii świata', async () => {
      await fsp.mkdir(out, { recursive: true });
      for (const f of await fsp.readdir(out)) if (f.endsWith('.zip.part')) await fsp.rm(path.join(out, f), { force: true }); // one that was cut off
      const name = freeName(out, `${stamp(new Date(now()))}${note}`, '.zip');
      await createZip(path.join(out, name), list, { onProgress: (done) => onProgress?.(Math.min(done, total), total) });
      return name;
    });
  }

  let packing = null; // one copy at a time – quitting waits for it
  /** A copy of the world; a running server is asked to write everything down and to keep its hands off meanwhile. */
  async function backup(id, { note = '', onProgress } = {}) {
    if (packing) throw new Error('Jedna kopia już się robi – poczekaj chwilę.');
    const run = runs.get(id);
    const live = run?.state === 'running';
    const work = (async () => {
      if (live) {
        tell(id, 'save-off');
        await ask(id, compareVersions(read(id).mcVersion, '1.13') >= 0 ? 'save-all flush' : 'save-all', (message) => (/^Saved the (?:game|world)$/.test(message) ? true : undefined), { quiet: false, ms: 120_000 });
      }
      try {
        return await pack(id, note, onProgress);
      } finally {
        if (live && runs.get(id) === run && run.state === 'running') tell(id, 'save-on');
      }
    })();
    packing = work;
    try {
      const name = await (run ? work : working.has(id) ? work : during(id, 'Robię kopię świata…', () => work));
      return { file: name, backups: await backups(id) };
    } finally {
      packing = null;
    }
  }

  /** Before a start, once a day, by itself – the last AUTO_KEPT of these stay. */
  async function autoBackup(s, onProgress) {
    if (!view(s).world || !s.lastStarted) return;
    const list = await backups(s.id);
    if (list[0] && now() - list[0].createdAt < AUTO_BACKUP_EVERY) return;
    try {
      await pack(s.id, '-auto', onProgress);
      for (const old of (await backups(s.id)).filter((b) => b.auto).slice(AUTO_KEPT)) await fsp.rm(path.join(backupsDir(s.id), old.file), { force: true });
    } catch (err) {
      say(s.id, `[Hammer Launcher] ${err.message} Serwer uruchomi się bez niej.`); // (a full disk must not keep the server from starting)
    }
  }

  async function backups(id) {
    const out = [];
    for (const f of await fsp.readdir(backupsDir(id)).catch(() => [])) {
      if (!isPlainName(f) || !/\.zip$/i.test(f)) continue;
      const stat = await fsp.lstat(path.join(backupsDir(id), f)).catch(() => null);
      if (stat?.isFile()) out.push({ file: f, size: stat.size, createdAt: stat.mtimeMs, auto: /-auto( \(\d+\))?\.zip$/i.test(f), before: /-przed( \(\d+\))?\.zip$/i.test(f) });
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
  function backupFile(id, name) {
    const full = path.join(backupsDir(id), String(name ?? ''));
    if (!isPlainName(name) || !/\.zip$/i.test(name) || !fs.existsSync(full)) throw new Error('Nie ma już takiej kopii – odśwież listę.');
    return full;
  }
  async function removeBackup(id, name) {
    const full = backupFile(id, name);
    if (trash) await trash(full);
    else await fsp.rm(full, { force: true });
    return backups(id);
  }

  /** The world of a copy in place of the one there is – which goes into a copy of its own first („…-przed.zip”). */
  async function restoreBackup(id, name) {
    needStopped(id);
    const source = backupFile(id, name);
    return during(id, 'Przywracam świat…', () =>
      explained('Nie udało się przywrócić świata', async () => {
        const base = serverDir(id);
        const staged = path.join(home(id), `.przywracanie-${crypto.randomBytes(4).toString('hex')}`);
        const zip = await openZip(source);
        try {
          const entries = zip.entries.filter((e) => !e.symlink && WORLDS.includes(e.name.split('/')[0]) && !e.name.includes('\\'));
          if (!entries.some((e) => e.name === 'world/level.dat')) throw new Error('W tej kopii nie ma świata serwera.');
          for (const e of entries) {
            const target = insideDir(staged, e.name);
            await fsp.mkdir(e.directory ? target : path.dirname(target), { recursive: true });
            if (!e.directory) await zip.extract(e, target);
          }
          if (view(read(id)).world) await pack(id, '-przed');
          for (const folder of WORLDS) await fsp.rm(path.join(base, folder), { recursive: true, force: true });
          for (const folder of await fsp.readdir(staged)) await move(path.join(staged, folder), path.join(base, folder));
        } finally {
          await zip.close().catch(() => null);
          await fsp.rm(staged, { recursive: true, force: true }).catch(() => null);
        }
        return backups(id);
      }),
    );
  }

  /** „Nowy świat” or a singleplayer world instead of the one there is; the old one stays in a copy. */
  async function replaceWorld(id, { seed = '', world = null } = {}) {
    needStopped(id);
    const s = read(id);
    const from = world ? worldSource(world, s.mcVersion) : null;
    return during(id, from ? 'Kopiuję świat…' : 'Przygotowuję nowy świat…', async () => {
      const base = serverDir(id);
      if (view(s).world) await pack(id, '-przed');
      for (const folder of WORLDS) await fsp.rm(path.join(base, folder), { recursive: true, force: true });
      const props = parseProperties(fs.existsSync(propsFile(id)) ? fs.readFileSync(propsFile(id), 'utf8') : '');
      props.set('level-seed', from ? '' : String(seed).trim().slice(0, 64));
      fs.writeFileSync(propsFile(id), props.text());
      if (from) await copyFolder(from.dir, path.join(base, 'world'));
      return view(read(id));
    });
  }

  /** The server's world as a singleplayer world of an instance (Paper's three folders become one again). */
  async function exportWorld(id, instanceId) {
    needStopped(id);
    const s = read(id);
    const instance = instances.get(String(instanceId ?? ''));
    if (!instance) throw new Error('Wybierz instancję.');
    if (!view(s).world) throw new Error('Ten serwer nie ma jeszcze świata – uruchom go najpierw.');
    if (compareVersions(instance.mcVersion, s.mcVersion) < 0) throw new Error(`Świat jest z Minecrafta ${s.mcVersion}, a ta instancja ma starszą wersję (${instance.mcVersion}) – zepsułaby go. Wybierz instancję ${s.mcVersion} albo nowszą.`);
    return during(id, 'Kopiuję świat do gry…', async () => {
      const saves = path.join(instance.dir, 'saves');
      fs.mkdirSync(saves, { recursive: true });
      const folder = freeName(saves, s.name.replace(/[\\/:*?"<>|.]/g, '_').trim() || 'Świat z serwera');
      const target = path.join(saves, folder);
      const base = serverDir(id);
      try {
        await copyFolder(path.join(base, 'world'), target);
        for (const [from, dim] of [['world_nether', 'DIM-1'], ['world_the_end', 'DIM1']]) if (fs.existsSync(path.join(base, from, dim))) await copyFolder(path.join(base, from, dim), path.join(target, dim));
      } catch (err) {
        await fsp.rm(target, { recursive: true, force: true }).catch(() => null);
        throw err;
      }
      return { folder, instance: instance.name };
    });
  }

  async function usage(id) {
    const [world, copies, whole] = await Promise.all([Promise.all(WORLDS.map((f) => dirSize(path.join(serverDir(id), f)))), dirSize(backupsDir(id)), dirSize(home(id))]);
    return { world: world.reduce((sum, x) => sum + x.size, 0), backups: copies.size, total: whole.size };
  }

  /* ── plugins and mods ── */

  /** The server as content.js knows an instance: a folder, a game version and a loader. */
  const asInstance = (s) => ({ id: `host-${s.id}`, name: s.name, dir: serverDir(s.id), mcVersion: s.mcVersion, loader: KINDS[s.kind].loader });
  const typeOf = (s) => {
    const type = KINDS[s.kind].content;
    if (!type) throw new Error('Czysty Minecraft nie ma pluginów ani modów. Zrób serwer Paper (pluginy) albo Fabric (mody).');
    return type;
  };
  const addons = {
    list: (id) => {
      const s = read(id);
      return KINDS[s.kind].content ? content.list(asInstance(s), typeOf(s)) : [];
    },
    async install(id, what) {
      const s = read(id);
      const res = await content.install(asInstance(s), { projectId: what?.projectId, versionId: what?.versionId, type: typeOf(s) });
      touched(id);
      return { ...res, items: addons.list(id) };
    },
    toggle(id, name, on) {
      const s = read(id);
      if (process.platform === 'win32') needStopped(id); // (a running server holds its files)
      content.setEnabled(asInstance(s), typeOf(s), name, on === true);
      touched(id);
      return addons.list(id);
    },
    remove(id, name) {
      const s = read(id);
      if (process.platform === 'win32') needStopped(id);
      content.remove(asInstance(s), typeOf(s), name);
      touched(id);
      return addons.list(id);
    },
    importFiles(id, paths) {
      const s = read(id);
      const added = content.importFiles(asInstance(s), typeOf(s), paths);
      touched(id);
      return { added, items: addons.list(id) };
    },
    async search(id, query) {
      const s = read(id);
      return modrinth.search({ query: query?.query, sort: query?.sort, offset: query?.offset, limit: 20, type: typeOf(s), mcVersion: s.mcVersion, loader: KINDS[s.kind].loader, side: 'server' });
    },
    async update(id) {
      const s = read(id);
      needStopped(id);
      const type = typeOf(s);
      const found = await content.checkUpdates(asInstance(s), type);
      for (const u of found) await content.install(asInstance(s), { versionId: u.latest.id, type });
      changed(id);
      return { updated: found.map((u) => u.title), items: addons.list(id) };
    },
  };
  /** Something was added while the server runs: it comes with the next start. */
  function touched(id) {
    const run = runs.get(id);
    if (run) run.restart = true;
    changed(id);
  }

  /** What a friend needs: the public address and the link that gets their launcher ready. */
  function invite(id) {
    const s = read(id);
    const address = addressOf(s);
    if (!address || !buildInvite) return null;
    const link = buildInvite({ server: address, name: s.name, mc: s.mcVersion, loader: s.kind === 'fabric' ? 'fabric' : null, pack: s.instanceId ? (instances.get(s.instanceId)?.modpack?.projectId ?? null) : null }, { website });
    return { address, link };
  }

  return {
    kinds: () => Object.entries(KINDS).map(([id, k]) => ({ id, name: k.name, content: k.content })),
    versions: (kind) => files.versions(kind),
    list: () => all().map(view),
    get: (id) => view(read(id)),
    create, start, stop, kill, restart, command, remove,
    log: (id) => logs.get(id) ?? [],
    people, person, settings, setSettings, rules, setRule, changeVersion,
    backup, backups, removeBackup, restoreBackup, replaceWorld, exportWorld, usage,
    addons, invite,
    dir: (id, what) => (read(id), what === 'backups' ? (fs.mkdirSync(backupsDir(id), { recursive: true }), backupsDir(id)) : serverDir(id)),
    defaults: () => ({ memoryMb: recommendServerMemory(totalMem), maxMemory: cleanMemory(1e9), totalMb: Math.round(totalMem / 1024 ** 2) }),
    /** The Java runtimes the servers start on – the disk clean-up keeps them. */
    runtimes: () => [...new Set(all().map((s) => s.installed?.component).filter(Boolean))],
    /** The server that runs now (its view) – null when none does. */
    active: () => (active() ? view(read(active())) : null),
    /** The address friends join a server on `port` of this computer by – null when it has none now. */
    publicAddress(port) {
      const id = active();
      const t = tunnel?.view();
      return id && read(id).port === port && t?.phase === 'online' ? addressOf(read(id)) : null;
    },
    /** The own name (hostdomain.js): what the page may offer – { domain, max } | null – and the player's choice of another one. */
    site: () => domains?.site() ?? Promise.resolve(null),
    async setDomain(id, name) {
      read(id);
      if (!domains) throw new Error('Własne adresy serwerów nie są jeszcze włączone.');
      await domains.choose(id, name, targetOf());
      return settings(id);
    },
    tunnelChanged: () => {
      const id = active();
      if (id) changed(id);
      else named();
    },
    /** Quitting: the server is stopped properly and a copy being packed is finished. → whether all of it ended in time. */
    async close({ ms = STOP_MS } = {}) {
      const id = active();
      domains?.stop();
      const done = id ? await stop(id, { ms }) : true;
      if (!done) kill(id);
      await tunnel?.stop().catch(() => null);
      await packing?.catch?.(() => null);
      return done;
    },
    busy: () => Boolean(active() || packing),
  };
}

module.exports = { createHost, KINDS, RULES, offlineUuid, recommendServerMemory, lanAddress, WORLDS };
