'use strict';

/**
 * „Słaby komp / laptop” and „Potato graphics” (Optymalizacja → „Szybko”) – two switches that go for the most frames
 * this computer can give, and give everything back with one click.
 *
 *   weak     „Słaby komp / laptop”: the whole Turbo set of mods and the ones only this mode has (services.js installs
 *            them), the lowest video settings the game can still be played with, the mods' own settings files, little
 *            memory for the game, high priority, shaders and heavy extras off, Hammer Client's „Tryb turbo”;
 *   potato   „Potato graphics”: the pack of potato.js on top of the player's packs and the flat options that go with it.
 *
 * Both write into files the player also changes (options.txt, Sodium's settings…), and either can be on alone. So
 * there is ONE record per instance, <instance>/.hammer/maxfps.json, and per file one layer over the player's own
 * settings:
 *
 *   files: { "options.txt": { values: { key: the player's value | null when the line was not there },
 *                             applied: { key: what the launcher wrote }, own: [keys that are the player's own choice] } }
 *
 * Switching something on or off only changes what is wanted of the layer (planLayer): a key nobody wants any more
 * gets the player's value back; a key that no longer holds what the launcher wrote was changed by the player in the
 * meantime – it is theirs, and it stays. The record is on the disk before a file is touched, so a launcher closed (or
 * killed) in the middle never loses what was there. No Electron here.
 *
 * With „Tryb laptopa” (laptop.js): its battery values lie on top of these. The services take them off (laptop.restore)
 * before anything here changes, and the next start on battery works them out anew – so neither record ever takes the
 * other's values for the player's.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { optionValues, readOptionsFile, writeOptionsFile, NAMED_KEYS } = require('./gameoptions');
const { forVersion, gameEra } = require('./optimizer');
const { withPack, listed } = require('./potato');
const { fileReason } = require('./fsutil');

const RECORD = path.join('.hammer', 'maxfps.json');
const OPTIONS = 'options.txt';

/** The options that go with the potato look: flat light, no clouds, no far copies of textures, no colour blending. */
const POTATO_OPTIONS = {
  graphicsMode: '0',
  graphicsPreset: '"custom"',
  cutoutLeaves: 'false',
  improvedTransparency: 'false',
  vignette: 'false',
  ao: 'false',
  mipmapLevels: '0',
  biomeBlendRadius: '0',
  renderClouds: '"false"',
  entityShadows: 'false',
  chunkSectionFadeInTime: '0.0',
  textureFiltering: '0',
};
/**
 * The lowest settings that can still be played with. The view of 4 chunks (64 blocks) is half the terrain of
 * „Słaby komputer” (6): a server shows other players from about 48 blocks, so nobody appears out of nowhere.
 * No frame limit, no VSync. The rest as in the preset.
 */
const WEAK_OPTIONS = {
  ...POTATO_OPTIONS,
  renderDistance: '4',
  simulationDistance: '5',
  maxFps: '260',
  enableVsync: 'false',
  particles: '2',
  entityDistanceScaling: '0.5',
  menuBackgroundBlurriness: '0',
  prioritizeChunkUpdates: '0',
  cloudRange: '32',
  weatherRadius: '5',
};
/** RenderScale opens its settings with U – the key duo emotes are accepted with in Hammer Client. Its key is left empty. */
const SCALE_KEY = { 'key_key.renderscale.options': 'key.keyboard.unknown' };

/** How much of the screen's resolution the world is drawn in with „Słaby komp / laptop” (RenderScale; the HUD stays sharp). */
const RENDER_SCALE = 0.75;
const SCALE_JAR = /^renderscale/i;

/**
 * The mods' own settings files the mode writes into: [{ file, mod (which jar in mods/ it belongs to), weak }] – JSON
 * only, keys as paths with dots. A file the mod has not made yet is started with just these keys: every one of these
 * mods fills in the rest with its own defaults (seen in the game).
 */
const MOD_FILES = [
  {
    file: 'config/sodium-options.json',
    mod: /^sodium-fabric-/i,
    // (from 1.21.11 weather, leaves and the dark edges are the game's own options – WEAK_OPTIONS has them)
    weak: (era) => {
      if (era >= gameEra('1.21.11')) return {};
      const fast = { 'quality.weather_quality': 'FAST', 'quality.leaves_quality': 'FAST', 'quality.enable_vignette': false };
      return era < gameEra('1.17') ? { 'quality.enable_clouds': false, 'quality.smooth_lighting': 'OFF', ...fast } : fast;
    },
  },
  { file: 'config/renderscale.json', mod: SCALE_JAR, weak: () => ({ scale: RENDER_SCALE }) },
];

/* ── one layer over the player's own settings ── */

/** The same setting, whatever way it is written: true / "true", 0.0 / 0, "false" with or without quotes, ao 0 / false. */
function same(a, b, key = '') {
  if (a === b) return true;
  if (a == null || b == null) return false;
  const plain = (v) => String(v).trim().replace(/^"(.*)"$/, '$1');
  let x = plain(a);
  let y = plain(b);
  if (key === 'ao') [x, y] = [x, y].map((v) => (v === '0' ? 'false' : v === '1' || v === '2' ? 'true' : v)); // (older games write a number)
  if (x === y) return true;
  return x !== '' && y !== '' && Number.isFinite(Number(x)) && Number(x) === Number(y);
}

/** A layer as kept on disk – anything else is no layer. */
function cleanLayer(raw) {
  const out = { values: {}, applied: {}, own: [] };
  if (!raw || typeof raw !== 'object') return out;
  const fits = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);
  for (const [key, set] of Object.entries(raw.applied && typeof raw.applied === 'object' ? raw.applied : {})) {
    const was = raw.values?.[key];
    if (set === null || !fits(set) || was === undefined || !fits(was)) continue;
    out.applied[key] = set;
    out.values[key] = was;
  }
  if (Array.isArray(raw.own)) out.own = raw.own.filter((k) => typeof k === 'string');
  return out;
}

/**
 * What to write so that a file has the layer `want` ({ key: value }, {} = none) over the player's own settings.
 * get(key) → what the file holds now (null: not there). Returns { write: { key: value | null }, layer, back: [keys
 * that got the player's value again] }.
 *   fresh   something was switched on just now: keys the player had changed in the meantime are wanted again
 *   under   { key: value } new settings of the player's own (a graphics preset picked while a switch is on): they go
 *           under the layer – into the file at once where the layer does not want the key
 */
function planLayer(get, layer, want, { fresh = false, under = {} } = {}) {
  const kept = cleanLayer(layer);
  const next = { values: {}, applied: {}, own: fresh ? [] : [...kept.own] };
  const write = {};
  const back = [];
  const put = (key, value) => {
    if (!same(get(key), value, key)) write[key] = value;
  };
  const hold = (key, was) => {
    const value = key in under ? under[key] : was;
    if (same(value, want[key], key)) {
      next.own.push(key); // the player's own value already is what is wanted: nothing to give back, and theirs if they change it
      return put(key, want[key]);
    }
    next.values[key] = value;
    next.applied[key] = want[key];
    return put(key, want[key]);
  };
  for (const key of Object.keys(kept.applied)) {
    const now = get(key);
    if (same(now, kept.applied[key], key)) {
      if (key in want) hold(key, kept.values[key]);
      else {
        put(key, key in under ? under[key] : kept.values[key]);
        back.push(key);
      }
    } else if (key in want && fresh) hold(key, now);
    else if (key in want && !next.own.includes(key)) next.own.push(key); // the player's choice since – it stays
  }
  for (const key of Object.keys(want)) {
    if (key in kept.applied || next.own.includes(key)) continue;
    hold(key, get(key));
  }
  for (const key of Object.keys(under)) {
    if (key in kept.applied && same(get(key), kept.applied[key], key)) continue; // (done above)
    if (key in want && !next.own.includes(key)) continue;
    put(key, under[key]);
  }
  next.own = [...new Set(next.own)].filter((key) => key in want); // (nobody asks for the key any more – nothing to remember)
  return { write, layer: next, back };
}

const emptyLayer = (l) => !l || (!Object.keys(l.applied).length && !l.own.length);

/* ── JSON settings files ── */

const at = (data, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), data);
function setAt(data, key, value) {
  const parts = key.split('.');
  const last = parts.pop();
  let o = data;
  for (const k of parts) {
    if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) {
      if (value === null) return;
      o[k] = {};
    }
    o = o[k];
  }
  if (value === null) delete o[last];
  else o[last] = value;
}

/* ── the record ── */

const ids = (list) => (Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)))].slice(0, 200) : []);

function cleanRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const weak = raw.weak && typeof raw.weak === 'object' ? { at: Number(raw.weak.at) || 0, instance: raw.weak.instance && typeof raw.weak.instance === 'object' ? raw.weak.instance : {}, added: ids(raw.weak.added), extrasOff: ids(raw.weak.extrasOff), shaders: raw.weak.shaders === true, graphics: raw.weak.graphics === 'own' ? 'own' : 'mode' } : null;
  const potato = raw.potato && typeof raw.potato === 'object' ? { at: Number(raw.potato.at) || 0, placed: typeof raw.potato.placed === 'string' ? raw.potato.placed : null, bare: raw.potato.bare === true } : null;
  const files = {};
  for (const [file, layer] of Object.entries(raw.files && typeof raw.files === 'object' ? raw.files : {})) {
    if (file !== OPTIONS && !MOD_FILES.some((m) => m.file === file)) continue;
    files[file] = cleanLayer(layer);
  }
  return { mc: typeof raw.mc === 'string' ? raw.mc : null, weak, potato, files, undone: ids(raw.undone) };
}
const nothing = () => ({ mc: null, weak: null, potato: null, files: {}, undone: [] });

/**
 * The two switches for the instances. Every change goes through change(instance, fn, …): fn gets the record and says
 * what is on; the layers follow. The pack itself (potato.js) and the mods are the services' part.
 */
function createMaxFps({ potato, now = () => Date.now() } = {}) {
  const recordFile = (instance) => path.join(instance.dir, RECORD);
  const load = (instance) => cleanRecord(readJson(recordFile(instance), null));
  function save(instance, record) {
    if (!record.weak && !record.potato && !record.undone.length && Object.values(record.files).every(emptyLayer)) fs.rmSync(recordFile(instance), { force: true });
    else writeJson(recordFile(instance), record);
  }
  const jars = (instance) => {
    try {
      return fs.readdirSync(path.join(instance.dir, 'mods')).filter((f) => f.endsWith('.jar'));
    } catch {
      return [];
    }
  };

  /** What the switches want of options.txt in this game version. (A graphics preset picked with the mode on is the player's: the mode then leaves the picture alone.) */
  const wantedOptions = (record, mcVersion, mods, version) => {
    const values = { ...(record.potato ? POTATO_OPTIONS : {}), ...(record.weak && record.weak.graphics === 'mode' ? WEAK_OPTIONS : {}) };
    // (a file the game has not written yet needs a version line before it may name a key – gameoptions.js)
    const key = record.weak && mods.some((f) => SCALE_JAR.test(f)) ? { ...(version == null || version === NAMED_KEYS ? { version: NAMED_KEYS } : {}), ...SCALE_KEY } : {};
    return { ...key, ...(Object.keys(values).length ? forVersion(values, mcVersion) : {}) };
  };

  /**
   * Brings the files in line with the record: options.txt and the mods' settings. The record – with everything that is
   * about to be replaced – is saved first. Returns the keys of options.txt that got the player's value back.
   */
  function apply(instance, record, { fresh = false, under = {} } = {}) {
    const era = gameEra(instance.mcVersion);
    const current = optionValues(readOptionsFile(instance.dir));
    const mods = jars(instance);
    const options = planLayer((key) => current.get(key) ?? null, record.files[OPTIONS], wantedOptions(record, instance.mcVersion, mods, current.get('version')), { fresh, under });
    record.files[OPTIONS] = options.layer;
    record.mc = instance.mcVersion;
    const work = [];
    for (const m of MOD_FILES) {
      const full = path.join(instance.dir, m.file);
      const want = record.weak && mods.some((f) => m.mod.test(f)) ? m.weak(era) : {};
      const layer = record.files[m.file];
      if (!Object.keys(want).length && emptyLayer(layer)) {
        delete record.files[m.file];
        continue;
      }
      let data = {};
      try {
        data = JSON.parse(fs.readFileSync(full, 'utf8'));
      } catch (err) {
        if (err?.code !== 'ENOENT') continue; // a file the mod cannot read either: left alone, the layer stays as it is
        if (!Object.keys(want).length) {
          delete record.files[m.file]; // the file is gone, and with it what was written
          continue;
        }
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
      const plan = planLayer((key) => at(data, key) ?? null, layer, want, { fresh });
      record.files[m.file] = plan.layer;
      if (emptyLayer(plan.layer)) delete record.files[m.file];
      if (Object.keys(plan.write).length) work.push({ full, data, write: plan.write });
    }
    save(instance, record);
    if (Object.keys(options.write).length) writeOptionsFile(instance.dir, options.write);
    for (const { full, data, write } of work) {
      for (const [key, value] of Object.entries(write)) setAt(data, key, value);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      writeJson(full, data);
    }
    return options.back;
  }

  /** The pack's entry in the game's list of packs, put on top or taken out (nothing else of the list changes). */
  const packsOf = (instance) => optionValues(readOptionsFile(instance.dir)).get('resourcePacks') ?? null;
  function list(instance, on, { bare = false } = {}) {
    const next = withPack(packsOf(instance), instance, on);
    // (a list that was not in the file before and holds nothing of the player's now: the line goes again)
    if (next != null) writeOptionsFile(instance.dir, { resourcePacks: !on && bare && JSON.parse(next).every((x) => !x.startsWith('file/') && ['vanilla', 'fabric', 'mod_resources'].includes(x)) ? null : next });
  }

  /** { weak: { on, at, graphics }, potato: { on } } – what is on in this instance. */
  function status(instance) {
    const r = load(instance);
    return { weak: { on: Boolean(r?.weak), at: r?.weak?.at ?? null, graphics: r?.weak?.graphics ?? null }, potato: { on: Boolean(r?.potato) } };
  }

  /**
   * Potato on or off. On: the pack is made when the game is there already (else right before the first start –
   * before()), goes on top of the list, and the flat options are written. Off: exactly that is taken back.
   */
  async function setPotato(instance, on) {
    const record = load(instance) ?? nothing();
    if (on) {
      record.potato ??= { at: now(), placed: null, bare: packsOf(instance) === null };
      apply(instance, record, { fresh: true });
      let there;
      try {
        there = await potato.put(instance);
      } catch (err) {
        await setPotato(instance, false); // (a full disk, a file held by something: not half of it)
        throw new Error(`Nie udało się zrobić paczki Potato: ${fileReason(err)}.`, { cause: err });
      }
      if (there) {
        list(instance, true);
        record.potato.placed = instance.mcVersion;
        save(instance, record);
      }
      return { on: true, placed: Boolean(record.potato.placed) };
    }
    const bare = Boolean(record.potato?.bare);
    record.potato = null;
    list(instance, false, { bare });
    const back = apply(instance, record);
    potato.take(instance);
    return { on: false, back };
  }

  /**
   * „Słaby komp / laptop” on: weak = { instance: { field: { was, set } }, added, extrasOff, shaders } – what the services
   * are about to change, written down here first; then the layers. Called again with what really happened (mods that
   * could not be downloaded are no part of it).
   */
  function weakOn(instance, weak) {
    const record = load(instance) ?? nothing();
    const before = record.weak;
    record.weak = cleanRecord({ weak: { graphics: 'mode', ...before, at: before?.at || now(), ...weak } }).weak;
    if (weak.undone) record.undone = ids(weak.undone);
    apply(instance, record, { fresh: !before });
    return record.weak;
  }
  /** Off: the layers go; → the record of what the services have to take back (null: it was not on). undone: mods that will be switched off. */
  function weakOff(instance, { undone = [] } = {}) {
    const record = load(instance);
    if (!record?.weak) return null;
    const weak = record.weak;
    record.weak = null;
    record.undone = ids([...record.undone, ...undone]);
    const back = apply(instance, record);
    return { ...weak, back };
  }

  /**
   * Right before a start. The pack is made for this game version when it was not there yet; a pack the player took off
   * in the game's own menu means „Potato” is off; an instance moved to another game version gets the options in that
   * version's spelling. → { potatoOff } when the player's choice switched Potato off.
   */
  async function before(instance) {
    const record = load(instance);
    if (!record || (!record.weak && !record.potato)) return {};
    const packs = packsOf(instance);
    if (record.potato && record.potato.placed === instance.mcVersion && packs !== null && !listed(packs)) {
      await setPotato(instance, false);
      return { potatoOff: true };
    }
    apply(instance, record); // (another game version, a mod's settings file, a key of a mod that came – the player's own stays)
    let there = false;
    try {
      there = Boolean(record.potato) && (await potato.put(instance));
    } catch (err) {
      record.potato.placed = null; // (so the pack missing from the game's list is not taken for the player's doing next time)
      save(instance, record);
      throw err;
    }
    if (there) {
      list(instance, true);
      if (record.potato.placed !== instance.mcVersion) {
        record.potato.placed = instance.mcVersion;
        save(instance, record);
      }
    }
    return {};
  }

  /**
   * A graphics preset picked while a switch is on. With Potato alone it goes under the potato look; with „Słaby komp”
   * it is the player's new picture and the mode lets go of it (mods, memory and the rest stay as the mode set them).
   * False when nothing is on – the caller writes the preset as always.
   */
  function preset(instance, values) {
    const record = load(instance);
    if (!record || (!record.weak && !record.potato)) return false;
    if (record.weak) record.weak.graphics = 'own';
    apply(instance, record, { under: values });
    return true;
  }

  /** options.txt as it would be without the switches (Map) – what „nobody has set the graphics yet” is judged by. */
  function ownOptions(instance, current) {
    const layer = load(instance)?.files[OPTIONS];
    if (!layer) return current;
    const out = new Map(current);
    for (const [key, set] of Object.entries(layer.applied)) {
      if (!same(current.get(key) ?? null, set, key)) continue;
      if (layer.values[key] === null) out.delete(key);
      else out.set(key, layer.values[key]);
    }
    return out;
  }

  /** These mods, switched off when the mode went, were switched on again (by „Zoptymalizuj wszystko”): no longer the mode's. */
  function taken(instance, projectIds) {
    const record = load(instance);
    if (!record?.undone.some((id) => projectIds.includes(id))) return;
    record.undone = record.undone.filter((id) => !projectIds.includes(id));
    save(instance, record);
  }

  return { status, setPotato, weakOn, weakOff, before, preset, ownOptions, taken, record: load };
}

module.exports = { createMaxFps, planLayer, same, cleanRecord, POTATO_OPTIONS, WEAK_OPTIONS, MOD_FILES, RENDER_SCALE, RECORD };
