'use strict';

/**
 * The game's own settings file, options.txt („key:value” per line), read and changed without the game:
 *
 *   - „Szybkie ustawienia gry” (the instance menu): FOV, mouse sensitivity, brightness, GUI scale, render distance,
 *     language and the main key bindings – shown in the numbers the game shows (70°, 100 %, 50 %) and written in the
 *     game's own format („fov:0.0”, „key_key.forward:key.keyboard.w”);
 *   - „Tryb laptopa” (laptop.js) changes a few graphics values for one session and puts them back later.
 *
 * Only the keys asked for change. Every other line – keys the launcher does not know, sounds, resource packs, the
 * order, the line endings – stays exactly as it was, and a file that is missing is made. The file is written to a
 * temporary file first and then put in place, so a crash never leaves half of it. No Electron here.
 */

const fs = require('node:fs');
const path = require('node:path');
const { replaceFile } = require('./store');

const FILE = 'options.txt';
const MAX_FILE = 1024 * 1024; // the game's own file has a few kB

/** options.txt as lines: { lines: [{ key, value, raw }], eol, endsWithEol } – a line without „:” keeps key null. */
function parseOptions(text) {
  const source = String(text ?? '');
  const eol = /\r\n/.test(source) ? '\r\n' : '\n';
  const endsWithEol = source.length === 0 || /\n$/.test(source);
  const body = endsWithEol ? source.replace(/\r?\n$/, '') : source;
  const lines = body.length ? body.split(/\r?\n/).map((raw) => {
    const i = raw.indexOf(':');
    return i > 0 ? { key: raw.slice(0, i), value: raw.slice(i + 1), raw } : { key: null, value: null, raw };
  }) : [];
  return { lines, eol, endsWithEol };
}

/** key → value of every line (the last one wins, as in the game). */
function optionValues(text) {
  const out = new Map();
  for (const line of parseOptions(text).lines) if (line.key != null) out.set(line.key, line.value);
  return out;
}

/**
 * options.txt with `values` put in: { key: 'text' } changes or adds a line, { key: null } takes it out. Keys a line
 * has twice are all changed. New keys go at the end, in the order given; everything else stays as it was.
 */
function setOptions(text, values) {
  const doc = parseOptions(text);
  const done = new Set();
  const out = [];
  for (const line of doc.lines) {
    if (line.key == null || !Object.prototype.hasOwnProperty.call(values, line.key)) {
      out.push(line.raw);
      continue;
    }
    done.add(line.key);
    const value = values[line.key];
    if (value != null) out.push(`${line.key}:${value}`);
  }
  for (const [key, value] of Object.entries(values)) if (!done.has(key) && value != null) out.push(`${key}:${value}`);
  if (!out.length) return '';
  return out.join(doc.eol) + (doc.endsWithEol || !doc.lines.length ? doc.eol : '');
}

/** The options.txt of a game folder – '' when there is none yet (the game was never started). */
function readOptionsFile(dir) {
  const file = path.join(dir, FILE);
  let stat;
  try {
    stat = fs.statSync(file);
  } catch (err) {
    if (err?.code === 'ENOENT') return '';
    throw err;
  }
  if (!stat.isFile() || stat.size > MAX_FILE) throw new Error('Plik ustawień gry (options.txt) jest uszkodzony albo za duży.');
  return fs.readFileSync(file, 'utf8');
}

/**
 * The data version (Minecraft 1.13.2) a file with key names („key.keyboard.x”) has at least. A file without a
 * `version` line – the game has not written it yet – is taken for one from before 1.13, where keys were numbers: the
 * game stumbles over the first name („Failed to load options”, seen on 1.21.11) and starts with none of the settings.
 */
const NAMED_KEYS = '1631';
const namesKeys = (values) => Object.entries(values).some(([key, value]) => key.startsWith('key_') && /^key\./.test(String(value ?? '')));

/** Puts `values` into the options.txt of `dir` (made when missing) – see setOptions. Returns the new text. */
function writeOptionsFile(dir, values) {
  const file = path.join(dir, FILE);
  const now = readOptionsFile(dir);
  const text = setOptions(now, namesKeys(values) && !('version' in values) && !optionValues(now).has('version') ? { version: NAMED_KEYS, ...values } : values);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmp, text);
    replaceFile(tmp, file); // (tried again a few times when Windows says the file is busy for a moment)
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return text;
}

/* ── „Szybkie ustawienia gry” ── */

/**
 * The key bindings the dialog offers, in the order shown: the action (its options.txt key is `key_<action>`) and the
 * game's default. Every other binding of the file stays as it is.
 */
const KEY_ACTIONS = [
  ['key.forward', 'key.keyboard.w'],
  ['key.left', 'key.keyboard.a'],
  ['key.back', 'key.keyboard.s'],
  ['key.right', 'key.keyboard.d'],
  ['key.jump', 'key.keyboard.space'],
  ['key.sneak', 'key.keyboard.left.shift'],
  ['key.sprint', 'key.keyboard.left.control'],
  ['key.inventory', 'key.keyboard.e'],
  ['key.drop', 'key.keyboard.q'],
  ['key.swapOffhand', 'key.keyboard.f'],
  ['key.chat', 'key.keyboard.t'],
  ['key.command', 'key.keyboard.slash'],
  ['key.playerlist', 'key.keyboard.tab'],
  ['key.togglePerspective', 'key.keyboard.f5'],
  ['key.screenshot', 'key.keyboard.f2'],
  ['key.attack', 'key.mouse.left'],
  ['key.use', 'key.mouse.right'],
  ['key.pickItem', 'key.mouse.middle'],
];
const KEY_DEFAULTS = Object.fromEntries(KEY_ACTIONS);
/** A key name in the game's format: key.keyboard.<name> / key.mouse.<button>. */
const KEY_NAME = /^key\.(keyboard\.[a-z0-9]+(\.[a-z0-9]+){0,2}|mouse\.(left|right|middle|[4-8]))$/;
const LANG = /^[a-z]{2,3}_[a-z]{2,3}$/;
const LIMITS = { fov: [30, 110], sensitivity: [0, 200], brightness: [0, 100], guiScale: [0, 6], renderDistance: [2, 32] };

const num = (v) => {
  const text = String(v ?? '').trim();
  const n = text ? Number(text) : NaN; // (Number('') would be 0)
  return Number.isFinite(n) ? n : null;
};
const clamp = (v, [min, max]) => Math.min(max, Math.max(min, v));
/** A number the way the game writes its doubles: "0.0", "0.25", "1.0". */
const double = (v) => {
  const r = Math.round(v * 1e6) / 1e6;
  return Number.isInteger(r) ? r.toFixed(1) : String(r);
};

/**
 * Versions before 1.13 keep key bindings as LWJGL numbers („key_key.forward:17”): their keys are changed in the game
 * only. Decided by the file when it has bindings, else by the version.
 */
function legacyKeys(values, mcVersion) {
  for (const [key, value] of values) if (key.startsWith('key_key.')) return /^-?\d+$/.test(value.trim());
  const m = /^1\.(\d+)/.exec(String(mcVersion ?? ''));
  return Boolean(m && Number(m[1]) < 13);
}

/**
 * What the dialog shows, from the text of options.txt: the game's numbers (FOV in degrees, sensitivity and brightness
 * in per cent, as in the game's own menus) and the bindings – defaults for what the file does not have.
 */
function readQuick(text, { mcVersion = null } = {}) {
  const values = optionValues(text);
  const fov = num(values.get('fov'));
  const sens = num(values.get('mouseSensitivity'));
  const gamma = num(values.get('gamma'));
  const gui = num(values.get('guiScale'));
  const rd = num(values.get('renderDistance'));
  const lang = String(values.get('lang') ?? '').trim().toLowerCase();
  const legacy = legacyKeys(values, mcVersion);
  const keys = {};
  for (const [action, def] of KEY_ACTIONS) {
    const v = String(values.get(`key_${action}`) ?? '').trim();
    keys[action] = !legacy && KEY_NAME.test(v) ? v : def;
  }
  return {
    exists: String(text ?? '').trim().length > 0,
    fov: fov == null ? 70 : Math.round(clamp(70 + 40 * fov, LIMITS.fov)),
    sensitivity: sens == null ? 100 : Math.round(clamp(sens * 200, LIMITS.sensitivity)),
    brightness: gamma == null ? 50 : Math.round(clamp(gamma * 100, LIMITS.brightness)),
    guiScale: gui == null ? 0 : Math.round(clamp(gui, LIMITS.guiScale)),
    renderDistance: rd == null ? 12 : Math.round(clamp(rd, LIMITS.renderDistance)),
    lang: LANG.test(lang) ? lang : '',
    keys,
    legacyKeys: legacy,
  };
}

/**
 * Versions before 1.11 name their languages with a capital region („en_US”) and do not know „en_us” (the game falls
 * back to English), newer ones use small letters only.
 */
function langFor(lang, mcVersion) {
  const m = /^1\.(\d+)(?:\.|$)/.exec(String(mcVersion ?? ''));
  const [a, b] = String(lang).split('_');
  if (!m || Number(m[1]) >= 11 || b == null) return String(lang).toLowerCase();
  return `${a.toLowerCase()}_${b.toUpperCase()}`;
}

/**
 * The lines a change from the dialog writes: only the fields it has, each checked and kept in the game's range;
 * bindings only for the actions above, only in the game's key format, never for versions before 1.13.
 */
function quickValues(input = {}, { legacy = false, mcVersion = null } = {}) {
  const out = {};
  const n = (key) => (input[key] == null || input[key] === '' ? null : num(input[key]));
  if (n('fov') != null) out.fov = double((clamp(n('fov'), LIMITS.fov) - 70) / 40);
  if (n('sensitivity') != null) out.mouseSensitivity = double(clamp(n('sensitivity'), LIMITS.sensitivity) / 200);
  if (n('brightness') != null) out.gamma = double(clamp(n('brightness'), LIMITS.brightness) / 100);
  if (n('guiScale') != null) out.guiScale = String(Math.round(clamp(n('guiScale'), LIMITS.guiScale)));
  if (n('renderDistance') != null) out.renderDistance = String(Math.round(clamp(n('renderDistance'), LIMITS.renderDistance)));
  if (typeof input.lang === 'string' && LANG.test(input.lang.trim().toLowerCase())) out.lang = langFor(input.lang.trim().toLowerCase(), mcVersion);
  if (!legacy && input.keys && typeof input.keys === 'object') {
    for (const [action, key] of Object.entries(input.keys)) {
      if (!(action in KEY_DEFAULTS)) continue;
      const name = String(key ?? '').trim();
      if (KEY_NAME.test(name) || name === 'key.keyboard.unknown') out[`key_${action}`] = name;
    }
  }
  return out;
}

/**
 * Only what the player really changed in the dialog: a field equal to what the file shows now is left out – so a value
 * the dialog shows rounded (FOV 80.9° as 81°) is never rewritten just by opening and saving.
 */
function changedQuick(current, input = {}) {
  const out = {};
  for (const key of ['fov', 'sensitivity', 'brightness', 'guiScale', 'renderDistance']) {
    if (input[key] == null || input[key] === '') continue;
    const n = num(input[key]);
    if (n != null && Math.round(n) !== current[key]) out[key] = n;
  }
  if (typeof input.lang === 'string' && input.lang.trim().toLowerCase() !== current.lang) out.lang = input.lang;
  if (input.keys && typeof input.keys === 'object') {
    const keys = {};
    for (const [action, key] of Object.entries(input.keys)) if (action in KEY_DEFAULTS && key !== current.keys[action]) keys[action] = key;
    if (Object.keys(keys).length) out.keys = keys;
  }
  return out;
}

module.exports = { changedQuick, parseOptions, optionValues, setOptions, readOptionsFile, writeOptionsFile, readQuick, quickValues, legacyKeys, langFor, KEY_ACTIONS, KEY_DEFAULTS, KEY_NAME, LIMITS, FILE, NAMED_KEYS };
