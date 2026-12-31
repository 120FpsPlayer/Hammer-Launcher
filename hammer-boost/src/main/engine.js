'use strict';

/**
 * Turns the settings of tweaks.js on and takes them back. Before anything is changed, what was there is written down in the journal
 * (journal.json), and only then is it changed: whatever happens in the middle, „Cofnij” gives back exactly what the player had.
 *
 *   journal: { tweaks: { <id>: { at, ctx, ops: [{ op, before }] } }, log: [{ at, what: 'on' | 'off', ids, failed }] }
 *   ctx: what the operations were made for (the network card, the games), so taking back never depends on today's computer
 */

const { readJson, writeJson } = require('./store');
const { TWEAKS, byId, fits, advised } = require('./tweaks');

const idOf = (op) => [op.k, op.key, op.name, op.field, op.what, op.guid].filter((x) => x !== undefined).join('|').toLowerCase();
const ctxOf = (f) => ({ nic: f.nic?.guid ? { guid: f.nic.guid, list: f.nic.list ?? [] } : null, gameExes: f.gameExes ?? [], build: f.build ?? 0 });

/** Runs one tweak on: first everything is read (→ onPlan), then written. Used here and by the elevated helper. */
async function turnOn(tweak, ctx, ops, { onPlan = () => {}, known = [] } = {}) {
  const list = tweak.ops(ctx);
  const plan = [];
  for (const op of list) {
    const r = await ops.read(op);
    if (r.good && op.k !== 'live') continue;
    // (turned on a second time: what the player had before the first time counts)
    plan.push({ op, before: known.find((x) => idOf(x.op) === idOf(op))?.before ?? r.before });
  }
  for (const k of known) if (!plan.some((p) => idOf(p.op) === idOf(k.op))) plan.push({ ...k, kept: true });
  const real = plan.filter((p) => p.op.k !== 'live');
  if (!real.length) return { plan: [] };
  await onPlan(plan.map(({ op, before }) => ({ op, before })));
  for (const p of plan) if (!p.kept) await ops.apply(p.op);
  return { plan: plan.map(({ op, before }) => ({ op, before })) };
}

/** Takes one tweak back: the last change first, then the running Windows is told. → { theirs: how many somebody had changed since } */
async function turnOff(entry, ops) {
  let theirs = 0;
  const list = [...entry.ops].reverse();
  for (const { op, before } of [...list.filter((x) => x.op.k !== 'live'), ...list.filter((x) => x.op.k === 'live')]) if ((await ops.revert(op, before)) === 'theirs') theirs += 1;
  return { theirs };
}

/**
 * file: journal.json · ops: createOps() of this process · facts() → the facts of the computer
 * elevate(jobs) → [answers] | { cancelled: true }: the elevated helper (elevated.js)
 */
function createEngine({ file, ops, facts, elevate, now = Date.now }) {
  const load = () => {
    const j = readJson(file, {});
    return { tweaks: j.tweaks && typeof j.tweaks === 'object' ? j.tweaks : {}, log: Array.isArray(j.log) ? j.log : [] };
  };
  const save = (j) => writeJson(file, { ...j, log: j.log.slice(-200) });
  let queue = Promise.resolve();
  const oneAtATime = (fn) => (queue = queue.then(fn, fn));

  /** Every tweak as it is now. */
  async function state() {
    const f = facts();
    const journal = load();
    const cache = new Map();
    return Promise.all(TWEAKS.map(async (t) => {
      const fit = fits(t, f);
      const ours = journal.tweaks[t.id] ?? null;
      let on = false;
      let unknown = false;
      if (fit === true) {
        const list = t.ops(f).filter((op) => op.k !== 'live');
        try {
          const r = await Promise.all(list.map((op) => ops.read(op, cache)));
          on = r.length > 0 && r.every((x) => x.good);
          // (a place only administrators may read: what we wrote there ourselves is believed)
          if (!on && ours && t.id === 'p2p' && r.every((x) => x.before === null)) on = true;
        } catch {
          unknown = true;
        }
      }
      const { ops: _, fits: __, advised: ___, ...words } = t;
      return { ...words, gain: typeof t.gain === 'function' ? t.gain(f) : t.gain, fit: fit === true ? null : fit, advised: advised(t, f), on, unknown, ours: ours ? ours.at : null, changes: fit === true ? describe(t.ops(f)) : [] };
    }));
  }

  const log = (j, what, ids, failed) => j.log.push({ at: now(), what, ids, ...(failed.length ? { failed } : {}) });

  /** onStep({ id, i, of }) while it goes. → { done: [ids], failed: [{ id, why }], cancelled } */
  const apply = (ids, onStep = () => {}) => oneAtATime(async () => {
    const f = facts();
    const ctx = ctxOf(f);
    const wanted = ids.map((id) => byId.get(id)).filter((t) => t && fits(t, f) === true);
    const mine = wanted.filter((t) => t.scope === 'user');
    const theirs = wanted.filter((t) => t.scope === 'machine');
    const out = { done: [], failed: [], cancelled: false };
    let i = 0;
    for (const t of mine) {
      onStep({ id: t.id, i: i++, of: wanted.length });
      try {
        await turnOn(t, ctx, ops, {
          known: load().tweaks[t.id]?.ops ?? [],
          onPlan: (plan) => {
            const j = load();
            j.tweaks[t.id] = { at: now(), ctx, ops: plan };
            save(j);
          },
        });
        out.done.push(t.id);
      } catch (err) {
        out.failed.push({ id: t.id, why: err.message });
      }
    }
    if (theirs.length) {
      onStep({ id: theirs[0].id, i, of: wanted.length, admin: true });
      const j0 = load();
      const answers = await elevate(theirs.map((t) => ({ do: 'on', id: t.id, ctx, known: j0.tweaks[t.id]?.ops ?? [] })));
      if (answers?.cancelled) {
        out.cancelled = true;
        out.failed.push(...theirs.map((t) => ({ id: t.id, why: answers.why ?? 'Bez zgody administratora.' })));
      } else {
        const j = load();
        theirs.forEach((t, n) => {
          const a = answers[n] ?? { error: 'Brak odpowiedzi.' };
          if (a.plan?.length) j.tweaks[t.id] = { at: now(), ctx, ops: a.plan }; // (also when it stopped half-way: that half can be taken back)
          if (a.error) out.failed.push({ id: t.id, why: a.error });
          else out.done.push(t.id);
        });
        save(j);
      }
    }
    const j = load();
    if (out.done.length || out.failed.length) log(j, 'on', out.done, out.failed);
    save(j);
    return out;
  });

  /** ids: null = everything we ever changed. */
  const revert = (ids, onStep = () => {}) => oneAtATime(async () => {
    const start = load();
    const list = (ids ?? Object.keys(start.tweaks)).filter((id) => start.tweaks[id]);
    const out = { done: [], failed: [], theirs: 0, cancelled: false };
    const user = list.filter((id) => byId.get(id)?.scope !== 'machine');
    const machine = list.filter((id) => byId.get(id)?.scope === 'machine');
    let i = 0;
    const gone = (id) => {
      const j = load();
      delete j.tweaks[id];
      save(j);
      out.done.push(id);
    };
    for (const id of user) {
      onStep({ id, i: i++, of: list.length });
      try {
        out.theirs += (await turnOff(start.tweaks[id], ops)).theirs;
        gone(id);
      } catch (err) {
        out.failed.push({ id, why: err.message });
      }
    }
    if (machine.length) {
      onStep({ id: machine[0], i, of: list.length, admin: true });
      const answers = await elevate(machine.map((id) => ({ do: 'off', id, ctx: start.tweaks[id].ctx, ops: start.tweaks[id].ops })));
      if (answers?.cancelled) {
        out.cancelled = true;
        out.failed.push(...machine.map((id) => ({ id, why: answers.why ?? 'Bez zgody administratora.' })));
      } else {
        machine.forEach((id, n) => {
          const a = answers[n] ?? { error: 'Brak odpowiedzi.' };
          if (a.error) out.failed.push({ id, why: a.error });
          else {
            out.theirs += a.theirs ?? 0;
            gone(id);
          }
        });
      }
    }
    const j = load();
    if (out.done.length || out.failed.length) log(j, 'off', out.done, out.failed);
    save(j);
    return out;
  });

  const history = () => {
    const j = load();
    return { log: [...j.log].reverse(), ours: Object.entries(j.tweaks).map(([id, e]) => ({ id, title: byId.get(id)?.title ?? id, at: e.at, admin: byId.get(id)?.scope === 'machine', changes: describe(e.ops.map((x) => x.op), e.ops) })).sort((a, b) => b.at - a.at) };
  };
  return { state, apply, revert, history };
}

/** What an operation writes, for „Co dokładnie zmienia?” – and what was there before, when it is known. */
function describe(list, entries = null) {
  const old = (v) => (v === null || v === undefined ? 'brak wpisu' : typeof v === 'object' ? (v.data ?? v.value ?? 'brak wpisu') : String(v));
  return list.filter((op) => op.k !== 'live').map((op) => {
    const before = entries ? old(entries.find((e) => e.op === op)?.before) : null;
    if (op.k === 'reg') return { where: op.key, name: op.name, to: op.data, ...(entries ? { before } : {}) };
    if (op.k === 'pair') return { where: op.key, name: `${op.name} → ${op.field}`, to: op.data, ...(entries ? { before } : {}) };
    if (op.k === 'nic') return { where: 'Karta sieciowa', name: 'Oszczędzanie energii', to: 'wyłączone' };
    return { where: 'Zasady QoS Windowsa', name: (op.exes ?? []).join(', ') || 'gry', to: 'DSCP 46' };
  });
}

module.exports = { createEngine, turnOn, turnOff, idOf, ctxOf, describe };
