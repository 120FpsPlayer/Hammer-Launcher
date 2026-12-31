'use strict';

/**
 * While a game runs: our power plan, the game before other programs, chosen programs closed – and everything back when it ends.
 * Light on purpose: the list of programs is asked for every few seconds only while NO game runs; during a game only „is this one still
 * there?”, which costs nothing.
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

/**
 * games() → [{ id, name, exes }] · settings() → { session, power, priority, closeApps: ['onedrive.exe'] } · whois(pid) → { path, title }
 * onChange(state | null), onEnd({ id, name, seconds })
 */
function createSession({ games, settings, run, power, whois, onChange = () => {}, onEnd = () => {}, now = Date.now, isAlive = alive, raisePriority = (pid) => os.setPriority(pid, os.constants.priority.PRIORITY_HIGH), every = 6000, watch = 2500 }) {
  let state = null;
  let timer = null;
  let busy = false;
  let stopped = true;
  const plan = (ms) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(tick, ms);
  };

  async function look() {
    const list = games();
    if (!list.length) return null;
    const r = await run('tasklist.exe', ['/fo', 'csv', '/nh'], { encoding: 'latin1', timeout: 15_000 });
    for (const t of tasks(r.out)) {
      const g = list.find((x) => x.exes.includes(t.name));
      if (!g) continue;
      if (/^javaw?\.exe$/.test(t.name)) {
        const w = await whois(t.pid).catch(() => null);
        if (!/minecraft|hammer/i.test(`${w?.path} ${w?.title}`)) continue;
      }
      return { game: g, pid: t.pid };
    }
    return null;
  }
  async function begin({ game, pid }) {
    const s = settings();
    state = { id: game.id, name: game.name, pid, at: now(), done: [] };
    onChange(state);
    const step = (what, ok, text) => {
      state?.done.push({ what, ok, text });
      onChange(state);
    };
    if (s.power) {
      const p = await power.raise();
      step('power', p.on, p.on ? 'Pełna moc procesora' : p.why);
    }
    if (s.priority) {
      try {
        raisePriority(pid);
        step('priority', true, 'Gra ma pierwszeństwo przed innymi programami');
      } catch {
        step('priority', false, 'Anti-cheat pilnuje tej gry i nie pozwala zmienić jej priorytetu. To normalne.');
      }
    }
    for (const exe of s.closeApps ?? []) {
      if (!/^[\p{L}\p{N} ._()+&'-]{1,80}\.exe$/iu.test(exe) || game.exes.includes(exe)) continue;
      const r = await run('taskkill.exe', ['/im', exe], { encoding: 'latin1' }); // (asked to close, never forced: nothing unsaved is lost)
      if (r.code === 0) step('close', true, `Zamknięto: ${nameOf(exe)}`);
    }
  }
  async function end() {
    const was = state;
    state = null;
    await power.lower();
    onChange(null);
    onEnd({ id: was.id, name: was.name, at: was.at, seconds: Math.round((now() - was.at) / 1000) });
  }
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if (state) {
        if (!isAlive(state.pid)) await end();
      } else if (settings().session) {
        const found = await look();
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
      power.lower().finally(() => plan(1500)); // (a plan left behind by a closed app goes back first)
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      if (state) await power.lower();
    },
    soon: () => plan(800),
    tick,
    state: () => state,
  };
}

module.exports = { createSession, tasks, alive };
