'use strict';

/**
 * All parts of the app put together, without Electron – so the tests and the check on a real Windows (scripts/check-windows.js) use exactly
 * what the window uses. Every method of `api` can be called by the window (main.js passes nothing else).
 */

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sys = require('./sys');
const { readJson, writeJson } = require('./store');
const { createRegistry } = require('./registry');
const { createOps } = require('./ops');
const { createEngine } = require('./engine');
const { createElevate, doJobs } = require('./elevated');
const { factsOf, judge } = require('./facts');
const { createGames } = require('./games');
const catalogs = require('./catalog');
const { createNet, RESOLVERS } = require('./net');
const { createClean, programs, NAMES } = require('./clean');
const { createStartup } = require('./startup');
const { createPowerPlan } = require('./powerplan');
const { createSession } = require('./session');
const { createCalm } = require('./calm');
const { createGameConfig } = require('./gameconfig');
const { createMeasure } = require('./fpstest');
const { brakes } = require('./brakes');
const { weak, firstOnLine } = require('./tweaks');
const { createAccess } = require('./access');
const PROOF = require('../catalog/proof');

const DEFAULTS = { session: true, power: true, priority: true, calm: true, wifi: true, closeApps: [], tray: true, trayTold: false, login: false, sounds: true, motion: true, welcome: false, own: [], hidden: [], servers: {}, checked: [], last: null };
const SWITCHES = ['session', 'power', 'priority', 'calm', 'wifi', 'tray', 'trayTold', 'login', 'sounds', 'motion', 'welcome'];
/** What works also without access (access.js): getting in, looking, and above all taking back what was changed. */
const OPEN_ALWAYS = new Set(['start', 'look', 'tweaks', 'history', 'revert', 'set', 'openDir', 'icon', 'games', 'unwatch', 'graphics', 'configState', 'configRestore', 'access', 'accessTrial', 'accessCode', 'accessBuy', 'accessAgain', 'accessGiveUp', 'accessLeave', 'accessSubscription']);
const EXE_NAME = /^[\p{L}\p{N} ._()+&'!-]{1,80}\.exe$/iu;

/** The tools the elevated helper works with (the very same code, only with more rights). */
function helperTools({ tool }) {
  const reg = createRegistry();
  return { reg, ps: sys.ps, run: sys.run, ops: createOps({ reg, ps: sys.ps }), measure: createMeasure({ tool, run: sys.run, ps: sys.ps }) };
}

/**
 * dir: where the app keeps its files · emit(name, data): to the window · exe / args: how to start the app again for the helper
 * tool: PresentMon.exe · open(url), openFile(path), openApp(exe, args), pickExe(): from Electron
 */
function createApp({ dir, emit = () => {}, battery, exe = process.execPath, args = [], tool, open = () => {}, startExe = () => {}, pickExe = async () => null, iconOf = async () => null, onSettings = () => {}, onNote = () => {}, seal, parts = {} }) {
  const file = (n) => path.join(dir, n);
  const run = parts.run ?? sys.run;
  const ps = parts.ps ?? sys.ps;
  const reg = parts.reg ?? createRegistry();
  const ops = createOps({ reg, ps });
  const catalog = catalogs.merge(require('../catalog/catalog.json'), readJson(file('catalog.json'), null));

  /* settings */
  let settings = { ...DEFAULTS, ...readJson(file('settings.json'), {}) };
  const saveSettings = (change) => {
    settings = { ...settings, ...change };
    writeJson(file('settings.json'), settings);
    onSettings(settings);
    return settings;
  };

  /* who may use it */
  const access = parts.access ?? createAccess({
    dir, seal, version: require('../../package.json').version, openUrl: (url) => open(url), onChange: (v) => emit('access', v),
    readId: async () => (await reg.get('HKLM\\SOFTWARE\\Microsoft\\Cryptography', 'MachineGuid'))?.data ?? null,
  });

  /* the computer and the games */
  let probe = readJson(file('probe.json'), null);
  let nicList = [];
  // The games of the last time: they can be started the moment the window opens, while the computer is still being looked at.
  let list = [readJson(file('games.json'), [])].flat().filter((g) => g?.id && g.dir && !settings.hidden.includes(g.id) && fs.existsSync(g.dir));
  const bend = parts.bend ?? ((f) => f); // (the check on Windows says „as if there were two graphics cards”)
  let facts = bend(factsOf(probe));
  const isJava = (e) => /javaw?\.exe$/i.test(e);
  const refresh = () => (facts = bend(factsOf(probe, { gameExes: list.map((g) => g.exe).filter((e) => e && !isJava(e)), games: list, nicList })));
  const finder = parts.finder ?? createGames({ reg, catalog: () => catalog.games, own: () => settings.own });
  const findings = () => judge(facts, { checked: settings.checked });
  let looking = null;
  const findGames = () => (looking ??= finder.find().then((l) => {
    const before = list.map((g) => g.id).join();
    list = l.filter((g) => !settings.hidden.includes(g.id));
    writeJson(file('games.json'), list);
    refresh();
    if (list.map((g) => g.id).join() !== before) emit('games', list.map(publicGame)); // (the look at the computer takes longer than finding them)
    return list;
  }).finally(() => (looking = null)));
  let probing = null;
  const lookAtComputer = () => (probing ??= (async () => {
    const [p] = await Promise.all([ps('probe', null, { timeout: 60_000 }), findGames().catch(() => null)]);
    probe = p;
    nicList = p?.nic?.guid ? ([(await ps('nic', { do: 'read', guid: p.nic.guid }).catch(() => null))?.list].flat().filter(Boolean)) : [];
    writeJson(file('probe.json'), p);
    refresh();
    return facts;
  })().finally(() => (probing = null)));

  /* changes of Windows */
  const elevate = parts.elevate ?? createElevate({ dir: file('admin'), exe, args, ps, admin: sys.isAdmin, direct: (jobs, onPlan) => doJobs(jobs, { ...helperTools({ tool }), onPlan }) });
  const engine = createEngine({ file: file('journal.json'), ops, facts: () => facts, elevate, leftovers: () => elevate.leftovers?.() ?? [] });
  const power = createPowerPlan({ file: file('powerplan.json'), run, ps, reg, facts: () => facts, battery });
  const startup = createStartup({ reg, elevate });
  const clean = createClean({ running: async () => [(await ps('procs', null, { timeout: 30_000 }))?.list ?? []].flat().map((p) => p.path).filter(Boolean) });
  const net = parts.net ?? createNet();
  const isRunning = async (name) => (await run('tasklist.exe', ['/fi', `imagename eq ${name}`, '/fo', 'csv', '/nh'], { codepage: true })).out.toLowerCase().includes(`"${name}"`);
  /** Folders games keep their settings in. „Dokumenty” may have been moved (OneDrive does that), so Windows is asked. */
  const folders = async (id) => {
    const env = process.env;
    const docs = (await reg.get('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', 'Personal').catch(() => null))?.data?.replace(/%([^%]+)%/g, (_, n) => env[n] ?? env[n.toUpperCase()] ?? '');
    return { local: env.LOCALAPPDATA, roaming: env.APPDATA, user: env.USERPROFILE, docs: docs || path.join(env.USERPROFILE ?? '', 'Documents'), steam: await finder.steamRoot().catch(() => null), dir: list.find((g) => g.id === id)?.dir };
  };
  const config = parts.config ?? createGameConfig({ dir: file('gry'), running: isRunning, places: folders, exesOf: (id) => catalog.games.find((g) => g.id === id)?.exe ?? [] });

  /* games being played */
  const calm = createCalm({ file: file('calm.json'), ps });
  let held = null; // (the script that keeps the Wi-Fi card from looking around – it lives exactly as long as the game)
  const wifi = {
    async on() {
      wifi.off();
      if (facts.nic?.kind !== 'wifi' || !facts.nic.guid) return null;
      const mine = (held = (parts.keep ?? sys.keep)('wifi', { guid: facts.nic.guid }));
      const r = await mine.first;
      return Boolean(r && r.open === 0 && (r.scan === 0 || r.stream === 0));
    },
    off() {
      held?.stop();
      held = null;
    },
  };
  const played = () => readJson(file('played.json'), {});
  const session = createSession({
    games: () => list.filter((g) => g.exes.length).map((g) => ({ ...g, known: g.known || g.from === 'own' })), settings: () => (access.allowed() ? settings : { ...settings, session: false }), run, power, calm, wifi, startExe, whois: (pid) => ps('whois', { pid }),
    onChange: (s) => emit('session', s),
    onEnd: (e) => {
      const p = played();
      p[e.id] = { seconds: (p[e.id]?.seconds ?? 0) + e.seconds, last: e.at, times: (p[e.id]?.times ?? 0) + 1 };
      writeJson(file('played.json'), p);
      saveSettings({ last: e.id });
      emit('played', { ...e, played: p });
    },
  });

  const publicGame = (g) => {
    const k = catalog.games.find((x) => x.id === g.id);
    return { id: g.id, name: g.name, from: g.from, exe: g.exe, exes: g.exes, dir: g.dir, art: g.art ? `hb://art/${encodeURIComponent(g.id)}` : null, hammer: Boolean(g.hammer), canStart: Boolean(g.start?.url || g.start?.app || g.start?.exe || g.exe || g.start?.link), color: k?.color ?? '#ff9a2e', tips: k?.tips ?? [], net: k?.net ?? 'udp', launch: k?.launch ?? null, config: config.ids().includes(g.id), servers: [...(k?.servers ?? []), ...(settings.servers[g.id] ?? []).map((s) => ({ ...s, own: true }))] };
  };
  const gameOf = (id) => list.find((g) => g.id === id) ?? fail('Nie widzę już tej gry. Odśwież listę.');
  const fail = (why) => {
    throw new Error(why);
  };
  /** Which addresses the card asks now, and whether „Przywróć” has something to give back. */
  async function dnsNow() {
    const r = facts.nic?.guid ? await ps('dns', { do: 'read', guid: facts.nic.guid }).catch(() => null) : null;
    if (r?.now) {
      facts.nic.dns = [r.now].flat().filter(Boolean);
      facts.nic.dnsFixed = [r.v4 ?? []].flat().length > 0;
      if (probe?.nic) Object.assign(probe.nic, { dns: facts.nic.dns, dnsFixed: facts.nic.dnsFixed });
    }
    dnsOurs();
    return facts;
  }
  /** The limit for sending that we set: { mbps (null = none), missing: games found since, which have no rule of their own yet }. */
  async function capNow() {
    if (!engine.history().ours.some((t) => t.id === 'upcap')) return { mbps: null, missing: 0 };
    const have = [(await ps('cap', { do: 'read' }).catch(() => null))?.games ?? []].flat();
    return { mbps: settings.cap ?? null, missing: have.length ? firstOnLine(facts).filter((e) => !have.includes(e)).length : 0 };
  }
  const dnsOurs = () => facts.nic && (facts.nic.dnsOurs = engine.history().ours.some((t) => t.id === 'dns'));

  /** Games whose graphics we have set. */
  const pictures = () => config.changed().map((id) => ({ id, name: catalog.games.find((g) => g.id === id)?.name ?? id }));

  let watching = null;
  const stopWatch = () => {
    watching?.stop();
    watching = null;
  };
  const targetOf = (t) => {
    if (typeof t?.address === 'string') return { id: 'own', how: 'icmp', host: t.address.trim() };
    const g = catalog.games.find((x) => x.id === t?.game);
    return [...(g?.servers ?? []), ...(settings.servers[t?.game] ?? [])].find((s) => s.id === t?.server) ?? null;
  };
  let tests = null;
  const fpsTests = () => (tests ??= readJson(file('fps.json'), { list: [] }).list ?? []);

  const api = {
    /** All that is known at once (from the last time, so the window is there immediately). */
    async start() {
      return { version: require('../../package.json').version, facts, findings: probe ? findings() : [], known: Boolean(probe), games: list.map(publicGame), proofs: PROOF, catalog: { myths: catalog.myths, hidden: catalog.hiddenTweaks, games: catalog.games.map((g) => ({ id: g.id, name: g.name, color: g.color, servers: g.servers })), dns: RESOLVERS }, settings, session: session.state(), played: played(), fps: fpsTests(), hasTool: Boolean(tool && fs.existsSync(tool)), weak: weak(facts), names: NAMES, admin: await sys.isAdmin(), platform: process.platform, access: await access.view() };
    },
    async look() {
      await lookAtComputer();
      dnsOurs();
      return { facts, findings: findings(), games: list.map(publicGame), weak: weak(facts) };
    },
    tweaks: () => engine.state(),
    async apply({ ids }) {
      const r = await engine.apply(ids.map(String), (s) => emit('step', s));
      if (r.done.includes('nicpower')) nicList = [(await ps('nic', { do: 'read', guid: facts.nic?.guid }).catch(() => null))?.list].flat().filter(Boolean);
      refresh();
      return { ...r, tweaks: await engine.state() };
    },
    async revert({ ids = null }) {
      const r = await engine.revert(ids?.map(String) ?? null, (s) => emit('step', s));
      if (ids === null) {
        await power.remove();
        for (const g of pictures()) {
          try {
            await config.restore({ game: g.id });
          } catch (err) {
            r.failed.push({ id: `gfx:${g.id}`, why: err.message }); // (the game runs: it would write its file over ours)
          }
        }
      }
      return { ...r, tweaks: await engine.state(), history: await api.history() };
    },
    history: async () => ({ ...engine.history(), plan: power.exists(), graphics: pictures() }),
    set({ key, value }) {
      if (!SWITCHES.includes(key) || typeof value !== 'boolean') fail('Nieznane ustawienie.');
      const s = saveSettings({ [key]: value });
      if (key === 'session') session.soon();
      return s;
    },
    closeApps: ({ list: l }) => saveSettings({ closeApps: [...new Set((l ?? []).map((x) => String(x).toLowerCase()).filter((x) => EXE_NAME.test(x)))].slice(0, 40) }),

    /* games */
    async games() {
      await findGames();
      return list.map(publicGame);
    },
    async addGame() {
      const picked = await pickExe();
      if (!picked) return null;
      const name = path.basename(picked).replace(/\.exe$/i, '').replace(/-?Win64-Shipping$/i, '').replace(/[_-]+/g, ' ').trim();
      if (!settings.own.some((o) => o.exe.toLowerCase() === picked.toLowerCase())) saveSettings({ own: [...settings.own, { id: `own-${randomUUID().slice(0, 8)}`, name, exe: picked }] });
      return api.games();
    },
    async renameGame({ id, name }) {
      const n = String(name ?? '').trim().slice(0, 60);
      if (n) saveSettings({ own: settings.own.map((o) => (o.id === id ? { ...o, name: n } : o)) });
      return api.games();
    },
    async removeGame({ id }) {
      if (settings.own.some((o) => o.id === id)) saveSettings({ own: settings.own.filter((o) => o.id !== id) });
      else saveSettings({ hidden: [...new Set([...settings.hidden, String(id)])] });
      return api.games();
    },
    async unhide() {
      saveSettings({ hidden: [] });
      return api.games();
    },
    async play({ id }) {
      const g = gameOf(id);
      saveSettings({ last: g.id });
      if (g.start?.exe && fs.existsSync(g.start.exe)) startExe(g.start.exe, g.start.args ?? []);
      else if (g.start?.app) startExe(path.join(sys.ROOT, 'explorer.exe'), [`shell:AppsFolder\\${g.start.app}`]);
      else if (g.start?.url || g.start?.link) await open(g.start.url ?? g.start.link);
      else if (g.exe) startExe(g.exe, []);
      else fail('Nie wiem, jak uruchomić tę grę.');
      session.soon();
      return { ok: true };
    },
    icon: async ({ id }) => {
      const g = list.find((x) => x.id === id);
      return g?.exe && fs.existsSync(g.exe) ? iconOf(g.exe) : null;
    },
    addServer({ game, address, name }) {
      const a = String(address ?? '').trim();
      if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(a) || a.length > 120) fail('Wpisz adres, np. 185.12.44.10 albo gra.pl:27015.');
      const own = settings.servers[game] ?? [];
      const s = { id: `own-${randomUUID().slice(0, 8)}`, name: String(name ?? '').trim().slice(0, 40) || a, how: game === 'minecraft' ? 'mc' : 'icmp', host: a };
      saveSettings({ servers: { ...settings.servers, [game]: [...own.filter((x) => x.host !== a), s].slice(-12) } });
      return list.map(publicGame);
    },
    removeServer({ game, id }) {
      saveSettings({ servers: { ...settings.servers, [game]: (settings.servers[game] ?? []).filter((s) => s.id !== id) } });
      return list.map(publicGame);
    },
    /** Every game here whose graphics can be set in one click → how it is set now. */
    async graphics() {
      const out = {};
      for (const g of list) if (config.ids().includes(g.id)) out[g.id] = await config.state(g.id).catch(() => null);
      return out;
    },
    configState: ({ game }) => config.state(String(game)),
    configApply: ({ game, preset = null, scale = null }) => config.apply({ game: String(game), preset: preset === null ? null : String(preset), scale: scale === null ? null : Number(scale) }),
    configRestore: ({ game }) => config.restore({ game: String(game) }),

    /* internet */
    pings({ game }) {
      const g = catalog.games.find((x) => x.id === game);
      return net.servers([...(g?.servers ?? []), ...(settings.servers[game] ?? [])], (r) => emit('ping-one', { game, ...r }));
    },
    async watch({ target }) {
      stopWatch();
      const t = targetOf(target) ?? fail('Nie znam tego serwera.');
      const w = await net.watch(t, (ms) => emit('ping', ms));
      if (!w) fail('Ten serwer teraz nie odpowiada.');
      watching = w;
      return { ok: true };
    },
    unwatch: () => (stopWatch(), { ok: true }),
    where: ({ target }) => net.where(targetOf(target), (id, r) => emit('where', { id, r })),
    load: ({ only = null } = {}) => net.load((s) => emit('load', s), { only: only === 'up' ? 'up' : null }),
    /** A place on the line for the game: 90 % of what was measured while sending. mbps: that number, null = take the limit off. */
    async capSet({ mbps }) {
      if (mbps === null) {
        const r = await engine.revert(['upcap'], (s) => emit('step', s));
        if (r.failed.length) fail(r.failed[0].why);
        return capNow();
      }
      const bps = Math.round(Number(mbps) * 0.9e6);
      if (!(bps >= 5e5 && bps <= 1e10)) fail('Najpierw zmierz wysyłanie.');
      const a = await engine.apply(['upcap'], (s) => emit('step', s), { cap: bps });
      if (a.failed.length) fail(a.failed[0].why);
      saveSettings({ cap: Math.round(bps / 1e5) / 10 });
      return capNow();
    },
    cap: () => capNow(),
    dnsTest: () => net.dns(facts.nic?.dns ?? [], (r) => emit('dns', r)),
    /** id: one of RESOLVERS, null = back to exactly what stood there before. */
    async dnsSet({ id }) {
      if (id === null) {
        const r = await engine.revert(['dns'], (s) => emit('step', s));
        if (r.failed.length) fail(r.failed[0].why);
        return { facts: await dnsNow(), theirs: r.theirs };
      }
      const r = RESOLVERS.find((x) => x.id === id) ?? fail('Nie znam tego DNS.');
      if (!facts.nic?.guid) fail('Nie widzę połączenia z internetem.');
      const a = await engine.apply(['dns'], (s) => emit('step', s), { dns: r.servers });
      if (a.failed.length) fail(a.failed[0].why);
      return { facts: await dnsNow() };
    },
    /** „Zrobione”: something only the player can see. */
    checked({ id }) {
      saveSettings({ checked: [...new Set([...settings.checked, String(id)])].slice(-40) });
      return findings();
    },
    async fix({ what, id, hz }) {
      if (what === 'autotuning') {
        const a = await elevate([{ do: 'autotuning' }]);
        if (a.cancelled) fail(a.why);
        if (a[0]?.error) fail(a[0].error);
        return api.look();
      }
      if (what === 'hz') {
        const s = facts.screens.find((x) => x.id === id) ?? fail('Nie widzę tego monitora.');
        const want = Number(hz);
        if (!s.all.includes(want)) fail('Monitor nie zna takiej częstotliwości.');
        const r = await ps('display', { id, hz: want });
        if (r.code !== 0) fail('Monitor nie przyjął tej częstotliwości.');
        const before = s.hz;
        s.hz = r.hz;
        return { facts, findings: findings(), before, now: r.hz };
      }
      return fail('Nieznana naprawa.');
    },

    /* tidying */
    cleanScan: () => clean.scan(),
    async cleanRun({ ids }) {
      const r = await clean.run(ids.map(String), (id) => emit('clean', id));
      return { ...r, places: await clean.scan() };
    },
    startupList: () => startup.list(),
    startupSet: ({ id, on }) => startup.set(String(id), on === true),
    async programs() {
      return programs(await ps('procs', null, { timeout: 30_000 }), list.flatMap((g) => g.exes).filter((e) => !isJava(e)));
    },
    async closeProgram({ id }) {
      const name = String(id);
      if (!EXE_NAME.test(name) || !(await api.programs()).some((p) => p.id === name)) fail('Tego programu nie zamkniemy.');
      await run('taskkill.exe', ['/im', name], { codepage: true });
      await new Promise((r) => setTimeout(r, 1500));
      return api.programs();
    },

    /* frames */
    async measure({ id, label }) {
      const g = gameOf(id);
      const now = await run('tasklist.exe', ['/fo', 'csv', '/nh'], { codepage: true });
      const exeName = [...now.out.matchAll(/^"([^"]+)"/gm)].map((m) => m[1]).find((n) => g.exes.includes(n.toLowerCase())) ?? fail(`Najpierw uruchom grę: ${g.name}.`);
      const a = await elevate([{ do: 'measure', exe: exeName, delay: 10, seconds: 30 }], { timeout: 180_000 });
      if (a.cancelled) fail(a.why);
      if (a[0]?.error) fail(a[0].error);
      const on = (await engine.state()).filter((t) => t.on && t.ours).length;
      const t = { id: randomUUID(), game: g.id, name: g.name, at: Date.now(), label: ['before', 'after'].includes(label) ? label : null, tweaks: on, preset: (await config.state(g.id).catch(() => null))?.active ?? null, ...a[0].result, ...brakes(a[0].seen, a[0].result, facts) };
      tests = [t, ...fpsTests()].slice(0, 60);
      writeJson(file('fps.json'), { list: tests });
      return tests;
    },
    fpsRemove({ id }) {
      tests = fpsTests().filter((t) => t.id !== id);
      writeJson(file('fps.json'), { list: tests });
      return tests;
    },
    openDir: () => open(dir, true),

    /* getting in */
    access: ({ check = false } = {}) => access.refresh({ check: check === true }),
    async accessTrial() {
      const v = await access.trial();
      session.soon();
      return v;
    },
    async accessCode({ code }) {
      const v = await access.enter(code);
      session.soon();
      return v;
    },
    accessBuy: ({ plan, consent }) => access.buy({ plan, consent }),
    accessAgain: () => access.again(),
    accessGiveUp: () => access.giveUp(),
    accessLeave: () => access.leave(),
    accessSubscription: ({ action }) => access.subscription(action),
  };
  for (const [name, fn] of Object.entries(api)) {
    if (OPEN_ALWAYS.has(name)) continue;
    api[name] = (input) => (access.allowed() ? fn(input ?? {}) : fail('Twój dostęp się skończył. Otwórz Start i wybierz, jak chcesz grać dalej.'));
  }

  /* Without the window nobody else asks: what this computer is, and which games came since. */
  let rounds = null;
  const round = () => session.state() || findGames().catch(() => null);

  return {
    /** The laptop's cable (Electron tells): at once, also in the middle of a game. */
    cable: (onBattery) => session.cable(onBattery),
    api, session, facts: () => facts, settings: () => settings, saveSettings, stopWatch, artOf: (id) => list.find((g) => g.id === id)?.art ?? null,
    begin() {
      session.start();
      access.start().catch(() => null);
      rounds = setInterval(round, 3 * 3600_000);
      rounds.unref?.();
    },
    async end() {
      stopWatch();
      clearInterval(rounds);
      access.stop();
      await session.stop();
    },
    note: onNote,
  };
}

module.exports = { createApp, helperTools, DEFAULTS, OPEN_ALWAYS };
