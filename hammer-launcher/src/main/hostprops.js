'use strict';

/**
 * server.properties of „Mój serwer” (host.js): read and written line by line, so everything the launcher does not know
 * – comments, keys of plugins, keys of a newer game – stays as it was. Values go in the way Java's Properties writes
 * them (\uXXXX), which every game version reads the same, whatever encoding it expects.
 *
 * FIELDS are the settings the window shows. `since` / `until`: the game versions that have the key (read from real
 * servers of 1.8.9 – 26.4.1); once the server has made its own file, only the keys that are in it are shown.
 */

const { compareVersions } = require('./hammerclient');

const MODES = ['survival', 'creative', 'adventure', 'spectator'];
const LEVELS = ['peaceful', 'easy', 'normal', 'hard'];

const FIELDS = {
  motd: { type: 'text', max: 120, value: '' },
  'max-players': { type: 'number', min: 1, max: 100, value: 10 },
  gamemode: { type: 'choice', of: MODES, value: 'survival' },
  difficulty: { type: 'choice', of: LEVELS, value: 'normal' },
  hardcore: { type: 'switch', value: false },
  pvp: { type: 'switch', value: true, until: '1.21.8' },
  'white-list': { type: 'switch', value: true },
  'online-mode': { type: 'switch', value: true },
  'view-distance': { type: 'number', min: 3, max: 32, value: 8 },
  'simulation-distance': { type: 'number', min: 3, max: 32, value: 6, since: '1.18' },
  'spawn-protection': { type: 'number', min: 0, max: 100, value: 0 },
  'allow-flight': { type: 'switch', value: true },
  'enable-command-block': { type: 'switch', value: false, until: '1.21.8' },
};
const KEYS = Object.keys(FIELDS);

const unescape = (text) =>
  text.replace(/\\(?:u([0-9a-fA-F]{4})|(.))/g, (_m, hex, ch) => (hex ? String.fromCharCode(parseInt(hex, 16)) : ch === 'n' ? '\n' : ch === 't' ? '\t' : ch === 'r' ? '\r' : ch === 'f' ? '\f' : ch));
const escape = (text) =>
  String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '')
    .replace(/^ /, '\\ ')
    .replace(/[^\x20-\x7e]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** The file as lines with the keys found in them: { get(key), has(key), set(key, value), text() }. */
function parseProperties(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  while (lines.length && !lines.at(-1)) lines.pop();
  const at = new Map(); // key → line number (the last one wins, like in Java)
  const values = new Map();
  lines.forEach((line, i) => {
    if (/^\s*[#!]/.test(line)) return;
    const m = /^\s*((?:\\.|[^\\=:\s])+)\s*[=:]?\s*(.*)$/.exec(line);
    if (!m) return;
    const key = unescape(m[1]);
    at.set(key, i);
    values.set(key, unescape(m[2]));
  });
  return {
    get: (key) => values.get(key),
    has: (key) => values.has(key),
    keys: () => [...values.keys()],
    set(key, value) {
      const line = `${key}=${escape(value)}`;
      if (at.has(key)) lines[at.get(key)] = line;
      else at.set(key, lines.push(line) - 1);
      values.set(key, String(value));
    },
    text: () => `${lines.join('\n')}\n`,
  };
}

/** Old games (before 1.14) write the game mode and the difficulty as numbers – shown and kept as words here. */
const numbered = (mc) => compareVersions(mc, '1.14') < 0;
const listOf = (key) => FIELDS[key].of;

/** Does this game version have the setting at all (before the server has written its own file)? */
function known(key, mc) {
  const f = FIELDS[key];
  return (!f.since || compareVersions(mc, f.since) >= 0) && (!f.until || compareVersions(mc, f.until) <= 0);
}

/** The settings of a file for the window: { motd: '…', 'max-players': 10, hardcore: false, … } – only what this server has. */
function readFields(props, mc, { made = true } = {}) {
  const out = {};
  for (const key of KEYS) {
    const f = FIELDS[key];
    const raw = props.get(key);
    if (raw === undefined) {
      if (!made && known(key, mc)) out[key] = f.value;
      continue;
    }
    if (f.type === 'switch') out[key] = raw.trim().toLowerCase() === 'true';
    else if (f.type === 'number') out[key] = Number.isFinite(Number(raw)) && raw.trim() !== '' ? Number(raw) : f.value;
    else if (f.type === 'choice') out[key] = /^\d$/.test(raw.trim()) ? (listOf(key)[Number(raw)] ?? f.value) : listOf(key).includes(raw.trim()) ? raw.trim() : f.value;
    else out[key] = raw;
  }
  return out;
}

/** What the player picked, checked: unknown keys and wrong values are left out. → { key: value } as the window has them. */
function cleanFields(patch = {}) {
  const out = {};
  for (const key of KEYS) {
    if (!Object.hasOwn(patch ?? {}, key)) continue;
    const f = FIELDS[key];
    const v = patch[key];
    if (f.type === 'switch') out[key] = v === true;
    else if (f.type === 'number') {
      const n = Math.round(Number(v));
      if (Number.isFinite(n)) out[key] = Math.min(f.max, Math.max(f.min, n));
    } else if (f.type === 'choice') {
      if (f.of.includes(v)) out[key] = v;
    } else out[key] = String(v ?? '').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ').slice(0, f.max);
  }
  return out;
}

/** Writes checked fields (cleanFields) into the properties, in this game version's own spelling. */
function writeFields(props, fields, mc) {
  for (const [key, value] of Object.entries(fields)) {
    if (!props.has(key) && !known(key, mc)) continue;
    props.set(key, FIELDS[key].type === 'choice' && numbered(mc) ? listOf(key).indexOf(value) : value);
  }
}

module.exports = { FIELDS, KEYS, parseProperties, readFields, cleanFields, writeFields, known };
