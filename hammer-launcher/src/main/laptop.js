'use strict';

/**
 * „Tryb laptopa” (Ustawienia → Gra, on by default): a game started while the computer runs on battery gets lighter
 * graphics for that session – the idea of the „Słaby komputer” preset, a little gentler: at most 60 frames, a shorter
 * view, fewer particles, no entity shadows. The battery lasts longer and the laptop stays cooler.
 *
 * The player's own values are never lost: the values a battery start replaced are kept in
 * <instance>/.hammer/laptop.json ({ at, values: { key: the player's value | null when the line was not there },
 * applied: { key: the battery value } }) and go back at the first start on mains power – or when the switch is
 * turned off. A value the player changed in the game in the meantime is the player's choice: it stays, and it is not
 * touched again. Only these few keys are ever written; the rest of options.txt stays as it was. No Electron here.
 *
 * The switch turned off with a game open: Minecraft writes its options.txt once more when it closes – with the battery
 * values it still holds. So the values put back at that moment keep their record, marked `restored`: the next start
 * puts back again what the closing game wrote over them, and only then the record goes.
 *
 * Off means off (Hammer Launcher 1.0.9):
 *   - a running game with Hammer Client 2.8.1 takes the change at once – liveOff / liveOn work out what to tell it
 *     (the services write it into the game's hammerclient-launcher.json), so the switch and the power cable are
 *     followed while playing, not only at the next start;
 *   - battery values left behind with no record are taken off once (planRepair). Hammer Launcher 1.0.5 lost the
 *     record when the switch was turned off during a game, and the closing game then wrote its battery values for
 *     good: 60 frames and a short view stayed whatever the switch said.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { optionValues, readOptionsFile, writeOptionsFile } = require('./gameoptions');

const RECORD = path.join('.hammer', 'laptop.json');

/**
 * The battery profile: key → { at most / at least / exactly, value }. "max": the value is lowered to it when higher
 * (or missing – the game's default would be higher); "min": raised to it (particles: 0 all, 1 decreased, 2 minimal);
 * "set": put exactly.
 */
const BATTERY = {
  maxFps: { max: 60 }, // (260 in the file means „no limit”)
  renderDistance: { max: 8 },
  simulationDistance: { max: 6 },
  particles: { min: 1 },
  entityShadows: { set: 'false' },
};
// What the game uses when a key is missing – a missing line counts as this value.
const GAME_DEFAULTS = { maxFps: '120', renderDistance: '12', simulationDistance: '12', particles: '0', entityShadows: 'true' };

const int = (v) => (/^-?\d+$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** The battery value for one key, or null when the current one is already as light (nothing to change). */
function lighter(key, current) {
  const rule = BATTERY[key];
  const value = current ?? GAME_DEFAULTS[key];
  if (rule.set != null) return String(value).trim() === rule.set ? null : rule.set;
  const n = int(value);
  if (rule.max != null) return n != null && n <= rule.max ? null : String(rule.max);
  if (rule.min != null) return n != null && n >= rule.min ? null : String(rule.min);
  return null;
}

/** A record as kept on disk – anything else is no record. */
function cleanRecord(raw) {
  if (!raw || typeof raw !== 'object' || !raw.values || !raw.applied || typeof raw.values !== 'object' || typeof raw.applied !== 'object') return null;
  const values = {};
  const applied = {};
  for (const key of Object.keys(BATTERY)) {
    if (!(key in raw.applied) || typeof raw.applied[key] !== 'string') continue;
    const v = raw.values[key];
    if (v !== null && typeof v !== 'string') continue;
    applied[key] = raw.applied[key];
    values[key] = v;
  }
  if (!Object.keys(applied).length) return null;
  return { at: Number(raw.at) || 0, values, applied, ...(raw.restored === true ? { restored: true } : {}) };
}

/**
 * A start on battery. current: the values of options.txt now (Map), record: what an earlier battery start kept
 * (or null). Returns { write: { key: value }, record, changed: [key] }:
 *   - a key the player changed in the game since the last battery start (it is no longer the battery value) is their
 *     choice – it leaves the record and stays as it is;
 *   - every other key of the profile that is heavier than the battery value is lowered, and the player's value is kept.
 */
function planBattery(current, record) {
  const kept = cleanRecord(record);
  const values = {};
  const applied = {};
  const write = {};
  const own = new Set(); // keys the player set during a battery session
  if (kept) {
    for (const [key, value] of Object.entries(kept.applied)) {
      if ((current.get(key) ?? null) === value) {
        values[key] = kept.values[key];
        applied[key] = value;
      } else if (!kept.restored) own.add(key); // (after a restore a value off the battery one is the player's own again)
    }
  }
  for (const key of Object.keys(BATTERY)) {
    if (key in applied || own.has(key)) continue;
    const now = current.has(key) ? current.get(key) : null;
    const next = lighter(key, now);
    if (next == null) continue;
    values[key] = now;
    applied[key] = next;
    write[key] = next;
  }
  const changed = Object.keys(applied);
  return { write, record: changed.length ? { at: kept?.at || 0, values, applied } : null, changed };
}

/**
 * A start on mains power (or the switch turned off): every key still at its battery value gets the player's value
 * back (a line that was not there before goes again). Returns { write: { key: value | null }, restored: [key] }.
 */
function planMains(current, record) {
  const kept = cleanRecord(record);
  const write = {};
  if (!kept) return { write, restored: [] };
  for (const [key, value] of Object.entries(kept.applied)) if ((current.get(key) ?? null) === value) write[key] = kept.values[key];
  return { write, restored: Object.keys(write) };
}

/** What the running game holds: options.txt, with what the launcher has told that game since on top. */
function withSent(current, sent) {
  const out = new Map(current);
  for (const [key, value] of Object.entries(sent ?? {})) out.set(key, value);
  return out;
}

/** Whether value a asks more of the computer than b (more frames, a longer view, more particles, shadows). */
function heavier(key, a, b) {
  if (key === 'entityShadows') return String(a).trim() === 'true' && String(b).trim() !== 'true';
  const x = int(a);
  const y = int(b);
  if (x == null || y == null) return false;
  return key === 'particles' ? x < y : x > y;
}

/** What a battery start writes for a key that was heavier (particles: the player had all of them). */
const WRITTEN = { maxFps: '60', renderDistance: '8', simulationDistance: '6', particles: '1', entityShadows: 'false' };

/**
 * Battery values with no record (see the top of the file). current: options.txt now (Map), baseline: { key: value }
 * – what this instance would have without the laptop mode (its graphics preset, else the one the launcher advises
 * for this computer). They are there when the frame limit is the battery one and nothing is heavier than the battery
 * profile. Only a key that holds exactly what a battery start writes is changed, and only upwards – a value the
 * player set lighter than that stays. Returns { write: { key: value }, changed: [key] }.
 */
function planRepair(current, baseline) {
  const none = { write: {}, changed: [] };
  if (!baseline || (current.get('maxFps') ?? '').trim() !== WRITTEN.maxFps) return none;
  for (const key of Object.keys(BATTERY)) if (lighter(key, current.has(key) ? current.get(key) : null) != null) return none;
  const write = {};
  for (const key of Object.keys(BATTERY)) {
    const now = (current.get(key) ?? '').trim();
    const want = baseline[key];
    if (want == null || now !== WRITTEN[key] || !heavier(key, want, now)) continue;
    write[key] = String(want);
  }
  return { write, changed: Object.keys(write) };
}

/** The short note for the player: what the battery start changed, in the game's numbers. */
function batteryNote(applied) {
  const parts = [];
  if (applied.maxFps) parts.push(`limit ${applied.maxFps} FPS`);
  if (applied.renderDistance) parts.push(`zasięg widzenia ${applied.renderDistance}`);
  if (applied.simulationDistance && !applied.renderDistance) parts.push(`symulacja ${applied.simulationDistance}`);
  if (applied.particles || applied.entityShadows) parts.push('mniej efektów');
  return `Laptop na baterii – na tę grę lżejsza grafika: ${parts.join(', ')}. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu.`;
}

/**
 * Tryb laptopa for the instances: before(instance, { on, battery }) right before the game starts – lighter values on
 * battery, the player's back on mains power or with the switch off; restore(instance) puts them back (the switch was
 * turned off). Both return { applied | restored, note } – note is null when nothing is lighter. Never throws: a file
 * that cannot be read or written this moment leaves everything as it is.
 */
function createLaptop({ now = () => Date.now() } = {}) {
  const recordFile = (instance) => path.join(instance.dir, RECORD);
  const load = (instance) => cleanRecord(readJson(recordFile(instance), null));

  /**
   * The player's values back. keep: the game may still be open (the switch was turned off) – the record stays,
   * marked restored, until the next start has checked that the closing game did not write the battery values back.
   */
  function restore(instance, { keep = false } = {}) {
    try {
      const record = load(instance);
      if (!record) return { restored: [], note: null };
      const { write, restored } = planMains(optionValues(readOptionsFile(instance.dir)), record);
      if (restored.length) writeOptionsFile(instance.dir, write);
      if (keep) writeJson(recordFile(instance), { ...record, restored: true });
      else fs.rmSync(recordFile(instance), { force: true });
      return { restored, note: restored.length ? 'Laptop na zasilaczu – wróciły Twoje ustawienia grafiki.' : null };
    } catch {
      return { restored: [], note: null };
    }
  }

  function before(instance, { on = true, battery = false } = {}) {
    if (!on || !battery) return restore(instance);
    try {
      const plan = planBattery(optionValues(readOptionsFile(instance.dir)), load(instance));
      if (!plan.record) {
        fs.rmSync(recordFile(instance), { force: true });
        return { applied: {}, note: null };
      }
      // The player's values are safe on the disk before options.txt is touched.
      writeJson(recordFile(instance), { ...plan.record, at: plan.record.at || now() });
      if (Object.keys(plan.write).length) writeOptionsFile(instance.dir, plan.write);
      // (also when the values are still the battery ones from last time: the player hears why the game looks lighter)
      return { applied: plan.record.applied, note: batteryNote(plan.record.applied) };
    } catch {
      return { applied: {}, note: null };
    }
  }

  /**
   * The switch was turned off (or the cable plugged in) while this instance's game runs with Hammer Client: what
   * to tell the game – { set: { key: value } }, the player's value for every key the game still holds at its battery
   * value (sent: what the launcher told this game before). The record stays, marked restored: when the game closes
   * the services check that what it wrote last really are the player's values.
   */
  function liveOff(instance, sent = null) {
    try {
      const record = load(instance);
      if (!record) return { set: {} };
      const { write } = planMains(withSent(optionValues(readOptionsFile(instance.dir)), sent), record);
      writeJson(recordFile(instance), { ...record, restored: true });
      // (a line that was not in the file before: the game's own default – a running game needs a value)
      return { set: Object.fromEntries(Object.entries(write).map(([key, value]) => [key, value ?? GAME_DEFAULTS[key]])) };
    } catch {
      return { set: {} };
    }
  }

  /**
   * The switch was turned on (or the cable pulled out) while this instance's game runs with Hammer Client on battery:
   * { set: { key: value }, applied } – the battery values to tell the game; the player's own are in the record first.
   */
  function liveOn(instance, sent = null) {
    try {
      const plan = planBattery(withSent(optionValues(readOptionsFile(instance.dir)), sent), load(instance));
      if (!plan.record) {
        fs.rmSync(recordFile(instance), { force: true });
        return { set: {}, applied: {} };
      }
      writeJson(recordFile(instance), { ...plan.record, at: plan.record.at || now() });
      return { set: plan.write, applied: plan.record.applied };
    } catch {
      return { set: {}, applied: {} };
    }
  }

  /**
   * Battery values left behind with no record (planRepair) are taken off. baseline(current) → { key: value } | null.
   * Only for a game that is not running. Returns { changed: [key], write } – throws when options.txt cannot be read
   * or written this moment (the caller tries again another time).
   */
  function repair(instance, baseline) {
    if (load(instance)) return { changed: [], write: {} }; // a record: restore() is the way
    const current = optionValues(readOptionsFile(instance.dir));
    const plan = planRepair(current, (current.get('maxFps') ?? '').trim() === WRITTEN.maxFps ? baseline(current) : null);
    if (plan.changed.length) writeOptionsFile(instance.dir, plan.write);
    return plan;
  }

  // has: battery values of this instance are waiting to go back (not a record kept only to check a restore)
  const has = (instance) => {
    const record = load(instance);
    return Boolean(record && !record.restored);
  };
  return { before, restore, has, kept: (instance) => Boolean(load(instance)), liveOff, liveOn, repair };
}

module.exports = { createLaptop, planBattery, planMains, planRepair, batteryNote, cleanRecord, lighter, heavier, withSent, BATTERY, GAME_DEFAULTS, RECORD };
