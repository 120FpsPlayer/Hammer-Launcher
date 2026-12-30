'use strict';

/**
 * Short codes that stand for something one player made and another takes over: „Układ HUD na kod” (hudcodes.js, HUD-7K2M-9QXR) and
 * „Kod projektu” of the forge (forgecodes.js, KU-7K2M-9QXR). The code is worked out of what it stands for, so the same thing always has
 * the same code; who made it is not kept.
 *
 *   data/<dir>/<code>.json   what it stands for; the file's time is when it was last used
 *
 * Kept beside web.json because nobody else needs it (and in no backup). A code nobody has used for keepDays goes; when there are too
 * many, the ones used longest ago go first.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('../lib/db');

const DAY = 86_400_000;
const ABC = '23456789BCDFGHJKMNPQRSTVWXZ'; // nothing to mix up (0/O, 1/I/L), and no vowels – no word comes out by chance
const problem = (status, message) => Object.assign(new Error(message), { status });

/**
 * prefix: what the code begins with; dir: its folder in data/; clean(raw): what may be kept of what somebody sent, always written in the
 * same order – or a refusal; full: what is said when two things would share every code there is.
 */
function sharedCodes({ prefix, dir, clean, full, keepDays = 365, maxCodes = 5000, aDay = 40 }) {
  const CODE = new RegExp(`^${prefix}-?([${ABC}]{4})-?([${ABC}]{4})$`);
  const FILE = new RegExp(`^${prefix}-[${ABC}]{4}-[${ABC}]{4}\\.json$`);
  const DIR = () => path.join(db.dataDir, dir);

  /** What somebody typed → „HUD-7K2M-9QXR”, or null (any letter case, with or without the dashes and spaces). */
  function codeOf(text) {
    const m = CODE.exec(String(text ?? '').toUpperCase().replace(/[\s–—_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''));
    return m ? `${prefix}-${m[1]}-${m[2]}` : null;
  }
  /** It is meant to be such a code (for a field that takes other codes). */
  const looksLike = (text) => new RegExp(`^\\s*${prefix}[-\\s]`, 'i').test(String(text ?? ''));

  let known = null; // code → when it was last used (ms); read from the folder the first time anybody asks
  function index() {
    if (known) return known;
    known = new Map();
    let names = [];
    try {
      names = fs.readdirSync(DIR());
    } catch {
      return known; // no code yet
    }
    for (const name of names) {
      if (!FILE.test(name)) continue;
      try {
        known.set(name.slice(0, -5), fs.statSync(path.join(DIR(), name)).mtimeMs);
      } catch {
        // gone meanwhile
      }
    }
    return known;
  }
  const fileOf = (code) => path.join(DIR(), `${code}.json`);
  function read(code) {
    try {
      return fs.readFileSync(fileOf(code), 'utf8');
    } catch {
      return null;
    }
  }
  function drop(code) {
    index().delete(code);
    fs.rmSync(fileOf(code), { force: true });
  }
  /** Codes nobody uses any more go; too many of them: the ones used longest ago. */
  function sweep(now) {
    const all = index();
    for (const [code, at] of [...all]) if (now - at > keepDays * DAY) drop(code);
    if (all.size < maxCodes) return;
    const old = [...all].sort((a, b) => a[1] - b[1]).slice(0, all.size - Math.floor(maxCodes * 0.95));
    for (const [code] of old) drop(code);
  }
  let swept = 0;
  /** It was used now: written on the file at most once a day. */
  function used(code, now) {
    if (now - (index().get(code) ?? 0) < DAY) return;
    index().set(code, now);
    try {
      fs.utimesSync(fileOf(code), now / 1000, now / 1000);
    } catch {
      // the code still works
    }
  }

  /** The code of these words: the first eight signs of their SHA-256 – `n` more tries for two things that would share one. */
  function codeFor(text, n = 0) {
    let left = BigInt(`0x${crypto.createHash('sha256').update(n ? `${n}\n${text}` : text).digest('hex')}`);
    let out = '';
    for (let i = 0; i < 8; i += 1) {
      out += ABC[Number(left % BigInt(ABC.length))];
      left /= BigInt(ABC.length);
    }
    return `${prefix}-${out.slice(0, 4)}-${out.slice(4)}`;
  }

  const made = new Map(); // account → { day, count } – only in memory

  /** Keeps it and → its code. The same thing again: the code it has. */
  function save(mc, raw, now = Date.now()) {
    const text = JSON.stringify(clean(raw));
    for (let n = 0; n < 8; n += 1) {
      const code = codeFor(text, n);
      const there = read(code);
      if (there === text) {
        used(code, now);
        return code;
      }
      if (there !== null) continue;
      const day = Math.floor(now / DAY);
      const mine = made.get(mc);
      const count = mine?.day === day ? mine.count : 0;
      if (count >= aDay) throw problem(429, 'To już dużo kodów jak na jeden dzień – spróbuj jutro.');
      if (index().size >= maxCodes || now - swept > DAY) {
        swept = now;
        sweep(now);
      }
      fs.mkdirSync(DIR(), { recursive: true });
      const tmp = `${fileOf(code)}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, text);
      fs.renameSync(tmp, fileOf(code));
      index().set(code, now);
      if (made.size > 20_000) made.clear();
      made.set(mc, { day, count: count + 1 });
      return code;
    }
    throw problem(409, full);
  }

  /** What stands under a code, or null. */
  function find(code, now = Date.now()) {
    const text = code ? read(code) : null;
    if (text === null) return null;
    try {
      const thing = clean(JSON.parse(text));
      used(code, now);
      return thing;
    } catch {
      return null; // a file somebody has broken
    }
  }

  /** For the tests: the folder is read again. */
  const forget = () => ((known = null), (swept = 0), made.clear());

  return { codeFor, codeOf, looksLike, save, find, sweep, forget, keepDays, maxCodes, aDay };
}

module.exports = { sharedCodes };
