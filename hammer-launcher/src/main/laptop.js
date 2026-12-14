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
 * How strong (Hammer Launcher 1.0.10, the setting `laptopLevel`): „Lekki” – up to 60 frames, as before; „Oszczędny” –
 * up to 40; „Maks. bateria” – up to 30, the shortest view and minimal particles. A battery start always works the
 * strength out from the player's own values (the ones in the record), so a strength changed between two battery
 * sessions – or during one, for a game with Hammer Client – is followed in both directions: stronger lowers the
 * values further, gentler gives back what it no longer asks for. The game's frame limit moves in tens, so the
 * limits are tens too. „Oszczędny” and „Maks. bateria” also start the game without its shader pack – nothing
 * drains a battery faster – and switch it back on at the first start on mains power (or when the mode is turned
 * off); „Lekki” leaves shaders alone. Iris reads that setting when the game starts, so an open game keeps what it
 * started with.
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
const { readIrisConfig, writeIrisConfig } = require('./shaders');

const RECORD = path.join('.hammer', 'laptop.json');
// „Shadery na baterii”: written when a battery start switched the instance's shader pack off (so it comes back on)
const SHADERS = path.join('.hammer', 'laptop-shaders.json');

/**
 * The battery profiles: key → { at most / at least / exactly, value }. "max": the value is lowered to it when higher
 * (or missing – the game's default would be higher); "min": raised to it (particles: 0 all, 1 decreased, 2 minimal);
 * "set": put exactly. Every profile has the same five keys – the ones Hammer Client can set in a running game.
 */
const PROFILES = {
  light: {
    maxFps: { max: 60 }, // (260 in the file means „no limit”)
    renderDistance: { max: 8 },
    simulationDistance: { max: 6 },
    particles: { min: 1 },
    entityShadows: { set: 'false' },
  },
  saver: { maxFps: { max: 40 }, renderDistance: { max: 7 }, simulationDistance: { max: 5 }, particles: { min: 1 }, entityShadows: { set: 'false' } },
  max: { maxFps: { max: 30 }, renderDistance: { max: 6 }, simulationDistance: { max: 5 }, particles: { min: 2 }, entityShadows: { set: 'false' } },
};
/** The strengths in the order the settings show them – label and the one-line summary for the player. */
const LEVELS = [
  { value: 'light', label: 'Lekki', text: 'Do 60 FPS, zasięg widzenia 8, mniej cząsteczek.' },
  { value: 'saver', label: 'Oszczędny', text: 'Do 40 FPS, zasięg widzenia 7, bez shaderów – bateria trzyma wyraźnie dłużej.' },
  { value: 'max', label: 'Maks. bateria', text: 'Do 30 FPS, zasięg widzenia 6, minimum cząsteczek, bez shaderów – najdłuższa gra bez ładowarki.' },
];
const cleanLevel = (level) => (Object.hasOwn(PROFILES, level) ? level : 'light');
const NO_SHADERS = new Set(['saver', 'max']); // the strengths that start a battery game without its shader pack
const BATTERY = PROFILES.light; // (also what Hammer Launcher 1.0.5 – 1.0.9 wrote: planRepair looks for exactly these)
// What the game uses when a key is missing – a missing line counts as this value.
const GAME_DEFAULTS = { maxFps: '120', renderDistance: '12', simulationDistance: '12', particles: '0', entityShadows: 'true' };

const int = (v) => (/^-?\d+$/.test(String(v ?? '').trim()) ? Number(String(v).trim()) : null);

/** The battery value for one key, or null when the current one is already as light (nothing to change). */
function lighter(key, current, profile = BATTERY) {
  const rule = profile[key];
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
  // was: battery values this record wrote before the strength was changed – { key: [value] }
  const was = {};
  if (raw.was && typeof raw.was === 'object') {
    for (const key of Object.keys(applied)) {
      const list = Array.isArray(raw.was[key]) ? raw.was[key].filter((v) => typeof v === 'string' && v !== applied[key]).slice(0, 4) : [];
      if (list.length) was[key] = [...new Set(list)];
    }
  }
  return { at: Number(raw.at) || 0, values, applied, ...(Object.keys(was).length ? { was } : {}), ...(raw.restored === true ? { restored: true } : {}) };
}

/** Whether a key still holds a value this record put there (the one applied now, or one from before a strength change). */
const ours = (kept, key, now) => now === kept.applied[key] || Boolean(kept.was?.[key]?.includes(now));

/**
 * A start on battery. current: the values of options.txt now (Map), record: what an earlier battery start kept
 * (or null), level: the strength ('light' | 'saver' | 'max'). Returns { write: { key: value | null }, record,
 * changed: [key] } – null in `write` takes the line out again (it was not there before):
 *   - a key the player changed in the game since the last battery start (it is no longer the battery value) is their
 *     choice – it leaves the record and stays as it is;
 *   - a key still at its battery value is worked out anew from the player's own value: another strength than last
 *     time writes its own value, and a gentler one that no longer asks anything of that key gives the player's back;
 *   - every other key of the profile that is heavier than the battery value is lowered, and the player's value is kept.
 * live: the game is running and is only told (it writes options.txt itself when it closes, with whatever it holds
 * then) – so the record keeps every value it wrote before (`was`) and the keys it gave back: should the game close
 * before it has read the order, the next start still knows these values are the launcher's and not the player's.
 */
function planBattery(current, record, level = 'light', { live = false } = {}) {
  const profile = PROFILES[cleanLevel(level)];
  const kept = cleanRecord(record);
  const values = {};
  const applied = {};
  const was = {};
  const write = {};
  const own = new Set(); // keys the player set during a battery session, and keys this strength gave back
  if (kept) {
    for (const [key, value] of Object.entries(kept.applied)) {
      const now = current.get(key) ?? null;
      if (ours(kept, key, now)) {
        const mine = kept.values[key];
        // this strength leaves the key alone → the player's own value (for a running game: the game's default when
        // the line was never in the file)
        const want = lighter(key, mine, profile) ?? (live ? (mine ?? GAME_DEFAULTS[key]) : null);
        if (want == null) {
          write[key] = mine;
          own.add(key);
          continue;
        }
        values[key] = mine;
        applied[key] = want;
        if (want !== now) write[key] = want;
        const earlier = [...new Set([...(kept.was?.[key] ?? []), value, now])].filter((v) => v != null && v !== want);
        if (live && earlier.length) was[key] = earlier;
      } else if (!kept.restored) own.add(key); // (after a restore a value off the battery one is the player's own again)
    }
  }
  for (const key of Object.keys(profile)) {
    if (key in applied || own.has(key)) continue;
    const now = current.has(key) ? current.get(key) : null;
    const next = lighter(key, now, profile);
    if (next == null) continue;
    values[key] = now;
    applied[key] = next;
    write[key] = next;
  }
  const changed = Object.keys(applied);
  return { write, record: changed.length ? { at: kept?.at || 0, values, applied, ...(Object.keys(was).length ? { was } : {}) } : null, changed };
}

/**
 * A start on mains power (or the switch turned off): every key still at its battery value gets the player's value
 * back (a line that was not there before goes again). Returns { write: { key: value | null }, restored: [key] }.
 */
function planMains(current, record) {
  const kept = cleanRecord(record);
  const write = {};
  if (!kept) return { write, restored: [] };
  for (const key of Object.keys(kept.applied)) {
    const now = current.get(key) ?? null;
    // (a key a gentler strength gave back to a running game already holds the player's value)
    if (ours(kept, key, now) && now !== (kept.values[key] ?? GAME_DEFAULTS[key])) write[key] = kept.values[key];
  }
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

/** The short note for the player: what the battery start changed, in the game's numbers. shaders: the pack was switched off. */
function batteryNote(applied, { shaders = false } = {}) {
  const parts = [];
  if (applied.maxFps) parts.push(`limit ${applied.maxFps} FPS`);
  if (applied.renderDistance) parts.push(`zasięg widzenia ${applied.renderDistance}`);
  if (applied.simulationDistance && !applied.renderDistance) parts.push(`symulacja ${applied.simulationDistance}`);
  if (applied.particles || applied.entityShadows) parts.push('mniej efektów');
  if (shaders) parts.push('bez shaderów');
  if (!parts.length) return null;
  return `Laptop na baterii – na tę grę lżejsza grafika: ${parts.join(', ')}. Twoje ustawienia wrócą, gdy zagrasz na zasilaczu.`;
}
const MAINS_NOTE = 'Laptop na zasilaczu – wróciły Twoje ustawienia grafiki.';

/**
 * Tryb laptopa for the instances: before(instance, { on, battery }) right before the game starts – lighter values on
 * battery, the player's back on mains power or with the switch off; restore(instance) puts them back (the switch was
 * turned off). Both return { applied | restored, note } – note is null when nothing is lighter. Never throws: a file
 * that cannot be read or written this moment leaves everything as it is.
 */
function createLaptop({ now = () => Date.now() } = {}) {
  const recordFile = (instance) => path.join(instance.dir, RECORD);
  const load = (instance) => cleanRecord(readJson(recordFile(instance), null));
  const shaderFile = (instance) => path.join(instance.dir, SHADERS);
  const shadersKept = (instance) => fs.existsSync(shaderFile(instance));

  /**
   * A battery start with a strength that plays without shaders: an instance whose shader pack is on gets it switched
   * off (config/iris.properties, enableShaders – the pack and its settings stay) and that is written down first.
   * → whether this session runs without the shaders the player has on. Shaders the player switched off are theirs.
   */
  function shadersOff(instance) {
    try {
      const conf = readIrisConfig(instance.dir);
      if (!conf?.shaderPack) {
        fs.rmSync(shaderFile(instance), { force: true }); // the pack is gone: nothing to bring back
        return false;
      }
      if (conf.enableShaders === 'false') return shadersKept(instance); // already off – by us, when it is written down
      writeJson(shaderFile(instance), { at: now() });
      writeIrisConfig(instance.dir, { enableShaders: 'false' });
      return true;
    } catch {
      return false;
    }
  }
  /** Shaders a battery start switched off are on again – unless the pack is gone or the player switched them on already. */
  function shadersBack(instance) {
    try {
      if (!shadersKept(instance)) return false;
      const conf = readIrisConfig(instance.dir);
      const back = Boolean(conf?.shaderPack) && conf.enableShaders === 'false';
      if (back) writeIrisConfig(instance.dir, { enableShaders: 'true' });
      fs.rmSync(shaderFile(instance), { force: true });
      return back;
    } catch {
      return false; // still written down: the next start tries again
    }
  }

  /**
   * The player's values back. keep: the game may still be open (the switch was turned off) – the record stays,
   * marked restored, until the next start has checked that the closing game did not write the battery values back.
   */
  function restore(instance, { keep = false } = {}) {
    const shaders = shadersBack(instance) ? ['shaders'] : []; // (listed with what came back: 'shaders' is no key of options.txt)
    try {
      const record = load(instance);
      if (!record) return { restored: shaders, note: shaders.length ? MAINS_NOTE : null };
      const { write, restored } = planMains(optionValues(readOptionsFile(instance.dir)), record);
      if (restored.length) writeOptionsFile(instance.dir, write);
      if (keep) writeJson(recordFile(instance), { ...record, restored: true });
      else fs.rmSync(recordFile(instance), { force: true });
      return { restored: [...restored, ...shaders], note: restored.length || shaders.length ? MAINS_NOTE : null };
    } catch {
      return { restored: shaders, note: null };
    }
  }

  function before(instance, { on = true, battery = false, level = 'light' } = {}) {
    if (!on || !battery) return restore(instance);
    // „Oszczędny” / „Maks. bateria”: this session without the shader pack; „Lekki”: shaders as the player has them
    const shaders = NO_SHADERS.has(cleanLevel(level)) ? shadersOff(instance) : (shadersBack(instance), false);
    try {
      const plan = planBattery(optionValues(readOptionsFile(instance.dir)), load(instance), level);
      if (!plan.record) {
        // (a gentler strength may have given the last values back – they are written before the record goes)
        if (Object.keys(plan.write).length) writeOptionsFile(instance.dir, plan.write);
        fs.rmSync(recordFile(instance), { force: true });
        return { applied: {}, shaders, note: batteryNote({}, { shaders }) };
      }
      // The player's values are safe on the disk before options.txt is touched.
      writeJson(recordFile(instance), { ...plan.record, at: plan.record.at || now() });
      if (Object.keys(plan.write).length) writeOptionsFile(instance.dir, plan.write);
      // (also when the values are still the battery ones from last time: the player hears why the game looks lighter)
      return { applied: plan.record.applied, shaders, note: batteryNote(plan.record.applied, { shaders }) };
    } catch {
      return { applied: {}, shaders, note: batteryNote({}, { shaders }) };
    }
  }

  /**
   * The switch was turned off (or the cable plugged in) while this instance's game runs with Hammer Client: what
   * to tell the game – { set: { key: value } }, the player's value for every key the game still holds at its battery
   * value (sent: what the launcher told this game before). The record stays, marked restored: when the game closes
   * the services check that what it wrote last really are the player's values.
   */
  function liveOff(instance, sent = null) {
    shadersBack(instance); // (for this game's next start – Iris reads the setting only when the game starts)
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
   * The same when the strength was changed during a battery game: what the new strength asks, worked out from the
   * player's own values (a key it no longer touches goes back to the player's value).
   */
  function liveOn(instance, sent = null, level = 'light') {
    try {
      const plan = planBattery(withSent(optionValues(readOptionsFile(instance.dir)), sent), load(instance), level, { live: true });
      // (a line that was not in the file before: the game's own default – a running game needs a value)
      const set = Object.fromEntries(Object.entries(plan.write).map(([key, value]) => [key, value ?? GAME_DEFAULTS[key]]));
      if (!plan.record) {
        fs.rmSync(recordFile(instance), { force: true });
        return { set, applied: {} };
      }
      writeJson(recordFile(instance), { ...plan.record, at: plan.record.at || now() });
      return { set, applied: plan.record.applied };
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
    return Boolean(record && !record.restored) || shadersKept(instance);
  };
  return { before, restore, has, kept: (instance) => Boolean(load(instance)) || shadersKept(instance), liveOff, liveOn, repair };
}

module.exports = { createLaptop, planBattery, planMains, planRepair, batteryNote, cleanRecord, cleanLevel, lighter, heavier, withSent, BATTERY, PROFILES, LEVELS, NO_SHADERS, GAME_DEFAULTS, RECORD, SHADERS };
