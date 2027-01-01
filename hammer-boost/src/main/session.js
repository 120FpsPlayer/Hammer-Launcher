'use strict';

/**
 * While a game runs: full power, the game a little before other programs, everything in the background a step back (calm.js), chosen programs closed – and everything
 * back when it ends.
 * Light on purpose: the list of programs is asked for every few seconds only while NO game runs; during a game „is this one still there?” costs
 * nothing, and the list is looked at once in a while (is the number still the game's, did the real game start after a tool?).
 */

const os = require('node:os');
const { nameOf } = require('./clean');

/** „tasklist /fo csv /nh” → [{ name (lower case), pid }] */
function tasks(text) {
  return String(text).split(/\r?\n/).map((l) => /^"([^"]+)","(\d+)"/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].toLowerCase(), pid: Number(m[2]) }));
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // guarded by an anti-cheat: it is there
  }
};
/** Programs that keep files safe are started again after the game – what the player closed for good measure (a browser, Discord) stays closed. */
const RESUME = { 'onedrive.exe': ['/background'], 'dropbox.exe': ['/systemstartup'], 'googledrivefs.exe': [] };
const many = (n, one, few, more) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : more);
const IS_JAVA = /^javaw?\.exe$/;
/** Java is Minecraft when its window says so; a server somebody runs at home has no window (or one called „Minecraft server”). */
const isMinecraft = (w) => /minecraft|hammer|lunar client|badlion|labymod|feather/i.test(`${w?.title}`) && !/minecraft server|serwer/i.test(`${w?.title}`);

/**
 * games() → [{ id, name, exes, known }] · settings() → { session, power, priority, calm, closeApps: ['onedrive.exe'] } · whois(pid) → { path, title }
 * wifi: on() → true (the card stopped looking for other networks), false (it does not let us), null (no Wi-Fi here) · off()
 * calm: createCalm() – programs opened in the middle of a game step back too (looked at after a minute, then every ten: each look costs a moment of the processor)
 * startExe(path, args) · onChange(state | null), onEnd({ id, name, seconds })
 */
function createSession({ games, settings, run, power, calm = { on: async () => null, off: async () => {} }, wifi = { on: async () => null, off() {} }, whois, startExe = () => {}, onChange = () => {}, onEnd = () => {}, now = Date.now, isAlive = alive, raisePriority = (pid) => os.setPriority(pid, os.constants.priority.PRIORITY_ABOVE_NORMAL), every = 6000, watch = 2500, settle = 4000, again = 30_000, calmAgain = [60_000, 600_000] }) {
  let state = null;
  let timer = null;
  let busy = false;
  let stopped = true;
  let looked = 0;
  let resume = [];
  let calmed = 0; // when the background was looked at last, and how often
  let calmTimes = 0;
  const javas = new Map(); // pid → { at, yes }: PowerShell is not asked about the same program every few seconds
  const plan = (ms) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, ms);
  };
  const list = async () => tasks((await run('tasklist.exe', ['/fo', 'csv', '/nh'], { codepage: true, timeout: 15_000 })).out);

  /** The game that runs. One the app knows wins over anything else Steam has installed (soundboards and overlays are „games” there too). */
  async function look(all) {
    const mine = games();
    if (!mine.length) return null;
    const found = [];
    for (const t of all) {
      const g = mine.find((x) => x.exes.includes(t.name));
      if (!g) continue;
      if (IS_JAVA.test(t.name)) {
        const seen = javas.get(t.pid);
        if (!seen?.yes && !(seen && now() - seen.at < 20_000)) javas.set(t.pid, { at: now(), yes: isMinecraft(await whois(t.pid).catch(() => null)) });
        if (!javas.get(t.pid).yes) continue;
      }
      found.push({ game: g, pid: t.pid, exe: t.name });
    }
    for (const pid of javas.keys()) if (!all.some((t) => t.pid === pid)) javas.delete(pid);
    return found.find((f) => f.game.known !== false) ?? found[0] ?? null;
  }
  const say = () => onChange(state);
  const step = (at, what, ok, text) => {
    if (state?.at !== at) return; // (that game has ended meanwhile)
    state.done = [...state.done.filter((d) => d.what !== what || d.text !== text), { what, ok, text }];
    say();
  };
  async function begin({ game, pid, exe }) {
    const s = settings();
    state = { id: game.id, name: game.name, pid, exe, known: game.known !== false, at: now(), done: [] };
    looked = now();
    const { at } = state;
    say();
    if (s.power) {
      const p = await power.raise();
      step(at, 'power', p.on, p.on ? 'Pełna moc procesora' : p.why);
    }
    if (s.priority) {
      try {
        raisePriority(pid);
        step(at, 'priority', true, 'Gra ma pierwszeństwo przed programami w tle');
      } catch {
        step(at, 'priority', false, 'Anti-cheat pilnuje tej gry i nie pozwala zmienić jej priorytetu. To normalne.');
      }
    }
    if (s.wifi) {
      const w = await wifi.on().catch(() => false);
      if (w !== null) step(at, 'wifi', w, w ? 'Wi-Fi nie szuka innych sieci, więc ping nie skacze' : 'Ta karta Wi-Fi nie pozwala wyłączyć szukania sieci');
      if (state?.at !== at) wifi.off();
    }
    await closeApps(s.closeApps ?? [], game, at);
    calmTimes = 0;
    await quiet(game.exes, at);
  }
  /** Everything else the player has open makes room for the game. */
  async function quiet(exes, at) {
    calmed = now();
    calmTimes += 1;
    if (!settings().calm || state?.at !== at) return;
    try {
      const r = await calm.on({ pid: state.pid, exes });
      if (r?.programs) state?.at === at && (state.done = state.done.filter((d) => d.what !== 'calm'), step(at, 'calm', true, `Ustępuje grze: ${r.programs} ${many(r.programs, 'program', 'programy', 'programów')} w tle`));
      if (state?.at !== at) await calm.off(); // (the game ended while Windows was being asked)
    } catch {
      step(at, 'calm', false, 'Windows nie pozwolił odsunąć programów w tle.');
    }
  }
  /** Asked to close, never forced: nothing unsaved is lost. Said only once it is really gone. */
  async function closeApps(wanted, game, at) {
    const names = wanted.filter((exe) => /^[\p{L}\p{N} ._()+&'-]{1,80}\.exe$/iu.test(exe) && !game.exes.includes(exe));
    if (!names.length) return;
    const before = await list();
    const asked = [];
    for (const exe of names) {
      const t = before.find((x) => x.name === exe);
      if (!t) continue;
      if (RESUME[exe]) {
        const w = await whois(t.pid).catch(() => null);
        if (w?.path) resume.push({ exe, path: w.path });
      }
      await run('taskkill.exe', ['/im', exe], { codepage: true });
      asked.push(exe);
    }
    if (!asked.length) return;
    await new Promise((r) => setTimeout(r, settle));
    const left = new Set((await list()).map((t) => t.name));
    for (const exe of asked) {
      if (left.has(exe)) step(at, 'close', false, `${nameOf(exe)} działa dalej w tle`);
      else step(at, 'close', true, `Zamknięto: ${nameOf(exe)}`);
    }
    resume = resume.filter((r) => !left.has(r.exe));
  }
  function bringBack() {
    for (const r of resume) startExe(r.path, RESUME[r.exe] ?? []);
    resume = [];
  }
  async function end() {
    const was = state;
    state = null;
    wifi.off();
    await Promise.all([power.lower(), calm.off().catch(() => null)]);
    bringBack();
    say();
    onEnd({ id: was.id, name: was.name, at: was.at, seconds: Math.round((now() - was.at) / 1000) });
  }
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if (state && !isAlive(state.pid)) await end();
      else if (state && now() - calmed >= calmAgain[Math.min(calmTimes, calmAgain.length) - 1]) await quiet(games().find((g) => g.id === state.id)?.exes ?? [state.exe], state.at);
      else if (state && now() - looked >= again) {
        looked = now();
        const all = await list();
        const other = all.length && !state.known ? await look(all) : null;
        if (all.length && !all.some((t) => t.pid === state.pid && t.name === state.exe)) await end(); // (Windows gave the number to another program)
        else if (other?.game.known !== false && other && other.pid !== state.pid) {
          await end(); // the real game came after the tool that was taken for one
          if (!stopped) await begin(other);
        }
      } else if (!state && settings().session) {
        const found = await look(await list());
        if (found && !stopped) await begin(found);
      }
    } catch {
      // Windows did not answer this time – the next look tells
    } finally {
      busy = false;
      plan(state ? watch : every);
    }
  }
  return {
    start() {
      stopped = false;
      Promise.all([power.lower(), calm.off().catch(() => null)]).finally(() => plan(1500)); // (what a closed app left behind goes back first)
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      wifi.off();
      if (state) {
        await Promise.all([power.lower(), calm.off().catch(() => null)]);
        bringBack();
      }
    },
    /** The cable of a laptop went out or in while a game runs. */
    async cable(onBattery) {
      if (!state || !settings().power) return;
      const { at } = state;
      const p = onBattery ? (await power.lower(), { on: false, why: 'Laptop jest na baterii.' }) : await power.raise();
      if (state?.at === at) {
        state.done = state.done.filter((d) => d.what !== 'power');
        step(at, 'power', p.on, p.on ? 'Pełna moc procesora' : p.why);
      }
    },
    soon: () => plan(800),
    tick,
    state: () => state,
  };
}

module.exports = { createSession, tasks, alive, isMinecraft, RESUME };
