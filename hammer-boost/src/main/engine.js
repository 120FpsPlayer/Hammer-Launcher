'use strict';

/**
 * Turns the settings of tweaks.js on and takes them back. Before anything is changed, what was there is written down in the journal
 * (journal.json), and only then is it changed: whatever happens in the middle, „Cofnij” gives back exactly what the player had.
 *
 *   journal: { tweaks: { <id>: { at, ctx, ops: [{ op, before }], more?: [{ ctx, ops }] } }, seen: { <id>: at }, log: [{ at, what: 'on' | 'off', ids, failed }] }
 *   ctx: what the operations were made for (the network card, the games), so taking back never depends on today's computer
 *   more: what was changed for another network card (a dock, Wi-Fi) before – every card gets its own back
 *   seen: an administrator looked and it was good already (a place a player's own account may not read)
 */

const { readJson, writeJson } = require('./store');
const { TWEAKS, byId, fits, advised } = require('./tweaks');

const entriesOf = (e) => (e ? [{ ctx: e.ctx, ops: e.ops ?? [] }, ...(e.more ?? [])] : []);
const idOf = (op) => [op.k, op.key, op.name, op.field, op.what, op.guid].filter((x) => x !== undefined).join('|').toLowerCase();
const ctxOf = (f) => ({ nic: f.nic?.guid ? { guid: f.nic.guid, list: f.nic.list ?? [] } : null, gameExes: f.gameExes ?? [], build: f.build ?? 0, ...(f.hagsOn && { hagsOn: true }), ...(f.dns && { dns: f.dns }), ...(f.cap && { cap: f.cap }) });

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
  let later = false;
  for (const p of plan) if (!p.kept && (await ops.apply(p.op)) === 'later') later = true;
  return { plan: plan.map(({ op, before }) => ({ op, before })), ...(later && { later }) };
}

/** A tweak's place in the journal after it was turned on (again): this card's operations, and beside them what still belongs to another one. */
function merged(old, at, ctx, plan) {
  const fresh = new Set(plan.map((p) => idOf(p.op)));
  const more = entriesOf(old).map((e) => ({ ctx: e.ctx, ops: e.ops.filter((x) => !fresh.has(idOf(x.op))) })).filter((e) => e.ops.some((x) => x.op.k !== 'live'));
  return { at, ctx, ops: plan, ...(more.length && { more }) };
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
 * elevate(jobs, { onPlan }) → [answers] | { cancelled: true }: the elevated helper (elevated.js)
 * leftovers() → [{ id, ctx, plan, at }]: what a helper wrote down that nobody was there to take (the app or the computer was switched off in the middle)
 */
function createEngine({ file, ops, facts, elevate, leftovers = () => [], now = Date.now }) {
  const load = () => {
    const j = readJson(file, {});
    return { tweaks: j.tweaks && typeof j.tweaks === 'object' ? j.tweaks : {}, seen: j.seen && typeof j.seen === 'object' ? j.seen : {}, log: Array.isArray(j.log) ? j.log : [] };
  };
  const save = (j) => writeJson(file, { ...j, log: j.log.slice(-200) });
  /** Into the journal, never losing what stood there before the first time. */
  const write = (j, id, ctx, plan, at = now()) => {
    const known = entriesOf(j.tweaks[id]).flatMap((e) => e.ops);
    j.tweaks[id] = merged(j.tweaks[id], at, ctx, plan.map((p) => ({ op: p.op, before: known.find((k) => idOf(k.op) === idOf(p.op))?.before ?? p.before })));
  };
  const found = leftovers().filter((l) => byId.has(l.id) && l.plan?.length);
  if (found.length) {
    const j = load();
    for (const l of found) write(j, l.id, l.ctx, l.plan, l.at);
    save(j);
  }
  let queue = Promise.resolve();
  const oneAtATime = (fn) => (queue = queue.then(fn, fn));

  /** Every tweak as it is now. */
  async function state() {
    const f = facts();
    const journal = load();
    const cache = new Map();
    return Promise.all(TWEAKS.filter((t) => !t.hidden).map(async (t) => {
      const fit = fits(t, f);
      const ours = journal.tweaks[t.id] ?? null;
      let on = false;
      let unknown = false;
      if (fit === true) {
        const list = t.ops(f).filter((op) => op.k !== 'live');
        try {
          const r = await Promise.all(list.map((op) => ops.read(op, cache)));
          on = r.length > 0 && r.every((x) => x.good);
          // (a place only administrators may read: what we wrote there ourselves, or found there with their rights, is believed)
          if (!on && t.guarded && (ours || journal.seen[t.id]) && r.every((x) => x.before === null)) on = true;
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
  const apply = (ids, onStep = () => {}, extra = {}) => oneAtATime(async () => {
    const f = { ...facts(), ...extra };
    const ctx = ctxOf(f);
    const wanted = ids.map((id) => byId.get(id)).filter((t) => t && fits(t, f) === true);
    const mine = wanted.filter((t) => t.scope === 'user');
    const theirs = wanted.filter((t) => t.scope === 'machine');
    const out = { done: [], failed: [], later: [], cancelled: false };
    let i = 0;
    for (const t of mine) {
      onStep({ id: t.id, i: i++, of: wanted.length });
      try {
        const r = await turnOn(t, ctx, ops, {
          known: load().tweaks[t.id]?.ops ?? [],
          onPlan: (plan) => {
            const j = load();
            write(j, t.id, ctx, plan);
            save(j);
          },
        });
        out.done.push(t.id);
        if (r.later) out.later.push(t.id);
      } catch (err) {
        out.failed.push({ id: t.id, why: err.message });
      }
    }
    if (theirs.length) {
      onStep({ id: theirs[0].id, i, of: wanted.length, admin: true });
      const j0 = load();
      const keep = (n, plan) => {
        const j = load();
        write(j, theirs[n].id, ctx, plan);
        save(j);
      };
      const answers = await elevate(theirs.map((t) => ({ do: 'on', id: t.id, ctx, known: entriesOf(j0.tweaks[t.id]).flatMap((e) => e.ops) })), { onPlan: keep }).catch((err) => theirs.map(() => ({ error: err.message })));
      if (answers?.cancelled) {
        out.cancelled = true;
        out.failed.push(...theirs.map((t) => ({ id: t.id, why: answers.why ?? 'Bez zgody administratora.' })));
      } else {
        const j = load();
        theirs.forEach((t, n) => {
          const a = answers[n] ?? { error: 'Brak odpowiedzi.' };
          if (a.plan?.length) write(j, t.id, ctx, a.plan); // (also when it stopped half-way: that half can be taken back)
          else if (!a.error) j.seen[t.id] = now(); // nothing to do: it was good already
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
      delete j.seen[id];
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
      const parts = machine.flatMap((id) => entriesOf(start.tweaks[id]).map((e) => ({ id, e })));
      const answers = await elevate(parts.map(({ id, e }) => ({ do: 'off', id, ctx: e.ctx, ops: e.ops }))).catch((err) => parts.map(() => ({ error: err.message })));
      if (answers?.cancelled) {
        out.cancelled = true;
        out.failed.push(...machine.map((id) => ({ id, why: answers.why ?? 'Bez zgody administratora.' })));
      } else {
        for (const id of machine) {
          const mine = parts.map((p, n) => ({ ...p, a: answers[n] ?? { error: 'Brak odpowiedzi.' } })).filter((p) => p.id === id);
          const left = mine.filter((p) => p.a.error);
          out.theirs += mine.reduce((n, p) => n + (p.a.theirs ?? 0), 0);
          if (!left.length) {
            gone(id);
            continue;
          }
          const j = load(); // (what came back is forgotten, what did not can be tried again)
          j.tweaks[id] = { at: start.tweaks[id].at, ctx: left[0].e.ctx, ops: left[0].e.ops, ...(left.length > 1 && { more: left.slice(1).map((p) => p.e) }) };
          save(j);
          out.failed.push({ id, why: left[0].a.error });
        }
      }
    }
    const j = load();
    if (out.done.length || out.failed.length) log(j, 'off', out.done, out.failed);
    save(j);
    return out;
  });

  const history = () => {
    const j = load();
    return { log: [...j.log].reverse(), ours: Object.entries(j.tweaks).map(([id, e]) => ({ id, title: byId.get(id)?.title ?? id, at: e.at, admin: byId.get(id)?.scope === 'machine', changes: entriesOf(e).flatMap((x) => describe(x.ops.map((y) => y.op), x.ops)) })).sort((a, b) => b.at - a.at) };
  };
  return { state, apply, revert, history };
}

/** What an operation writes, for „Co dokładnie zmienia?” – and what was there before, when it is known. */
function describe(list, entries = null) {
  const old = (v) => (v === null || v === undefined ? 'brak wpisu' : typeof v === 'object' ? (v.data ?? v.value ?? 'brak wpisu') : String(v));
  return list.filter((op) => op.k !== 'live').map((op) => {
    const before = entries ? old(entries.find((e) => e.op === op)?.before) : null;
    if (op.k === 'bit') return { where: op.key, name: op.name, to: 'bez skrótu z klawiatury', ...(entries ? { before } : {}) };
    if (op.k === 'dns') return { where: 'Karta sieciowa', name: 'DNS', to: op.servers.join(', '), ...(entries ? { before: entries.find((e) => e.op === op)?.before?.v4?.join(', ') || 'od routera' } : {}) };
    if (op.k === 'reg') return { where: op.key, name: op.name, to: op.data, ...(entries ? { before } : {}) };
    if (op.k === 'pair') return { where: op.key, name: `${op.name} → ${op.field}`, to: op.data, ...(entries ? { before } : {}) };
    if (op.k === 'cap') return { where: 'Zasady QoS Windowsa', name: 'wysyłanie z tego komputera', to: `najwyżej ${Math.round(op.bps / 1e5) / 10} Mb/s, gry osobno`, ...(entries ? { before: 'bez limitu' } : {}) };
    if (op.k === 'plan') return { where: 'Plan zasilania', name: 'oszczędzanie Wi-Fi na ładowarce', to: 'wyłączone', ...(entries ? { before: String(entries.find((e) => e.op === op)?.before ?? '') } : {}) };
    if (op.k === 'defender') return { where: 'Microsoft Defender', name: 'zaplanowane skanowanie', to: `do ${op.want.load}% procesora, niski priorytet`, ...(entries ? { before: `do ${entries.find((e) => e.op === op)?.before?.load ?? 50}%` } : {}) };
    if (op.k === 'nic') return { where: 'Karta sieciowa', name: 'Oszczędzanie energii', to: 'wyłączone' };
    return { where: 'Zasady QoS Windowsa', name: (op.exes ?? []).join(', ') || 'gry', to: 'DSCP 46' };
  });
}

module.exports = { createEngine, turnOn, turnOff, idOf, ctxOf, describe, entriesOf, merged };
