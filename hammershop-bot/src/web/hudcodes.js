'use strict';

/**
 * „Układ HUD na kod” (the owner, 29 December: „wysyłasz znajomemu krótki kod i ma taki sam ekran jak Ty”): how a player's HUD
 * looks – which plates are on, where they stand, how big and in what colours – under a short code, HUD-7K2M-9QXR. Free for everyone.
 * Copied and typed in the game only (Hammer Client → Edytor HUD → „Kod”).
 *
 *   POST /api/launcher/hud              X-Hammer-Session, { layout } → { code } – the same layout always has the same code
 *   GET  /api/launcher/hud?code=HUD-…   → { code, layout } – no sign-in; 404 when there is no such code (any more)
 *
 *   layout = { v: 1, h (the height of the screen it was made on, in GUI pixels), scale (the whole HUD),
 *              look { accent, font, style, glass, blur, clear, round, shine, shadow, color },
 *              m { <module id>: { on?, x, y (shares of the free space, −1 = its own place), s { <setting id>: boolean | number | word } } } }
 *
 * Nothing of a person is in it: Hammer Client leaves every typed text out, and here only ids, numbers and switches pass
 * (`clean`) – no nickname, no server, no key. Who made a code is not kept.
 *
 *   data/hud/<code>.json   the layout; the file's time is when it was last used
 *
 * Kept beside web.json because nobody else needs it (and in no backup). A code nobody has used for KEEP_DAYS goes; when there
 * are too many, the ones used longest ago go first.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const db = require('../lib/db');

const KEEP_DAYS = 365;
const MAX_CODES = 5000;
const A_DAY = 40; // new codes an account makes in a day
const MAX_MODULES = 120;
const MAX_SETTINGS = 40; // per module
const LIMIT = 24 * 1024; // of the request
const DAY = 86_400_000;
const ABC = '23456789BCDFGHJKMNPQRSTVWXZ'; // nothing to mix up (0/O, 1/I/L), and no vowels – no word comes out by chance
const CODE = new RegExp(`^HUD-?([${ABC}]{4})-?([${ABC}]{4})$`);
const FILE = new RegExp(`^HUD-[${ABC}]{4}-[${ABC}]{4}\\.json$`);
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
const NONE = 'Nie ma takiego kodu HUD – sprawdź pisownię.';

const DIR = () => path.join(db.dataDir, 'hud');
const problem = (status, message) => Object.assign(new Error(message), { status });

/** What somebody typed → „HUD-7K2M-9QXR”, or null (any letter case, with or without the dashes and spaces). */
function codeOf(text) {
  const m = CODE.exec(String(text ?? '').toUpperCase().replace(/[\s–—_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''));
  return m ? `HUD-${m[1]}-${m[2]}` : null;
}
/** It is meant to be such a code (for a field that takes other codes). */
const looksLike = (text) => /^\s*HUD[-\s]/i.test(String(text ?? ''));

// ───────────── What may be in a layout ─────────────
const WORD = /^[a-z0-9_]{1,32}$/;
const KEY = /^[a-z0-9_]{1,32}(\.chroma)?$/;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const number = (v, min, max, digits) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw problem(400, 'Nieprawidłowy układ HUD.');
  return Number(v.toFixed(digits));
};
const word = (v) => {
  if (typeof v !== 'string' || !WORD.test(v)) throw problem(400, 'Nieprawidłowy układ HUD.');
  return v;
};
const place = (v) => (v === -1 ? -1 : number(v, 0, 1, 4));
const sorted = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));

/** The layout with only what belongs in one, always written in the same order – or a refusal. */
function clean(raw) {
  if (!isObject(raw) || raw.v !== 1 || !isObject(raw.look) || !isObject(raw.m)) throw problem(400, 'Nieprawidłowy układ HUD.');
  const l = raw.look;
  const look = {
    accent: word(l.accent), font: word(l.font), style: word(l.style), glass: word(l.glass),
    blur: number(l.blur, 0, 100, 0), clear: number(l.clear, 0, 100, 0), round: number(l.round, 0, 100, 0), shine: number(l.shine, 0, 100, 0), shadow: number(l.shadow, 0, 100, 0),
    color: number(l.color, 0, 0xffffff, 0),
  };
  const modules = sorted(raw.m);
  if (!modules.length || modules.length > MAX_MODULES) throw problem(400, 'Nieprawidłowy układ HUD.');
  const m = Object.create(null);
  for (const [id, e] of modules) {
    word(id);
    if (!isObject(e) || (e.on !== undefined && typeof e.on !== 'boolean') || (e.s !== undefined && !isObject(e.s))) throw problem(400, 'Nieprawidłowy układ HUD.');
    const settings = sorted(e.s ?? {});
    if (settings.length > MAX_SETTINGS) throw problem(400, 'Nieprawidłowy układ HUD.');
    const s = Object.create(null);
    for (const [key, v] of settings) {
      if (!KEY.test(key)) throw problem(400, 'Nieprawidłowy układ HUD.');
      s[key] = typeof v === 'boolean' ? v : typeof v === 'number' ? number(v, -0xffffffff, 0xffffffff, 4) : word(v);
    }
    m[id] = { ...(e.on === undefined ? {} : { on: e.on }), x: place(e.x), y: place(e.y), ...(settings.length ? { s } : {}) };
  }
  return { v: 1, h: number(raw.h, 60, 10_000, 0), scale: number(raw.scale, 0.5, 1.5, 2), look, m };
}

// ───────────── The files ─────────────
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
  for (const [code, at] of [...all]) if (now - at > KEEP_DAYS * DAY) drop(code);
  if (all.size < MAX_CODES) return;
  const old = [...all].sort((a, b) => a[1] - b[1]).slice(0, all.size - Math.floor(MAX_CODES * 0.95));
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

/** The code of these words: the first eight signs of their SHA-256 – `n` more tries for two layouts that would share one. */
function codeFor(text, n = 0) {
  let left = BigInt(`0x${crypto.createHash('sha256').update(n ? `${n}\n${text}` : text).digest('hex')}`);
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    out += ABC[Number(left % BigInt(ABC.length))];
    left /= BigInt(ABC.length);
  }
  return `HUD-${out.slice(0, 4)}-${out.slice(4)}`;
}

const made = new Map(); // account → { day, count } – only in memory

/** Keeps the layout and → its code. The same layout: the code it has. */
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
    if (count >= A_DAY) throw problem(429, 'To już dużo kodów jak na jeden dzień – spróbuj jutro.');
    if (index().size >= MAX_CODES || now - swept > DAY) {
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
  throw problem(409, 'Nie udało się zrobić kodu – przesuń coś o włos i spróbuj ponownie.');
}

/** The layout under a code, or null. */
function find(code, now = Date.now()) {
  const text = code ? read(code) : null;
  if (text === null) return null;
  try {
    const layout = clean(JSON.parse(text));
    used(code, now);
    return layout;
  } catch {
    return null; // a file somebody has broken
  }
}

/** /api/launcher/hud – h: { send, fail, limited, jsonBody, who(req) → { mc } | null }. */
async function api(req, res, url, method, { send, fail, limited, jsonBody, who }) {
  try {
    if (method === 'GET') {
      if (limited(req, 'launcher-hud', 60)) return fail(res, 429, SLOW_DOWN);
      const code = codeOf(url.searchParams.get('code'));
      const layout = code && find(code);
      return layout ? send(res, 200, { code, layout }, { 'cache-control': 'no-store' }) : fail(res, 404, NONE);
    }
    if (method !== 'POST') return fail(res, 405, 'Niedozwolona metoda');
    if (limited(req, 'launcher-hud-new', 20)) return fail(res, 429, SLOW_DOWN);
    const player = who(req);
    if (!player) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
    const body = await jsonBody(req, LIMIT);
    return send(res, 200, { code: save(player.mc, body?.layout) }, { 'cache-control': 'no-store' });
  } catch (err) {
    if (err?.status) return fail(res, err.status, err.message);
    console.error('[web] układ HUD na kod:', err.code ?? '', err.message);
    return fail(res, 409, 'Nie udało się teraz zrobić kodu – spróbuj za chwilę.');
  }
}

/** For the tests: the folder is read again. */
const forget = () => ((known = null), (swept = 0), made.clear());

module.exports = { api, clean, codeFor, codeOf, looksLike, save, find, sweep, forget, KEEP_DAYS, MAX_CODES, A_DAY, NONE };
