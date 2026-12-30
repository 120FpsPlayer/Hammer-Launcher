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
 * Kept in data/hud/ (sharedcodes.js says how, and for how long).
 */

const { sharedCodes } = require('./sharedcodes');

const MAX_MODULES = 120;
const MAX_SETTINGS = 40; // per module
const LIMIT = 24 * 1024; // of the request
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
const NONE = 'Nie ma takiego kodu HUD – sprawdź pisownię.';

const problem = (status, message) => Object.assign(new Error(message), { status });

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

const codes = sharedCodes({ prefix: 'HUD', dir: 'hud', clean, full: 'Nie udało się zrobić kodu – przesuń coś o włos i spróbuj ponownie.' });
const { codeOf, find, save } = codes;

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

module.exports = { api, clean, ...codes, KEEP_DAYS: codes.keepDays, MAX_CODES: codes.maxCodes, A_DAY: codes.aDay, NONE };
