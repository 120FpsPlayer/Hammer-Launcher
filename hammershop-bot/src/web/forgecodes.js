'use strict';

/**
 * „Kod projektu” (the owner, 30 December: „żeby można się podzielić swoim, żeby inni mogli skopiować – też muszą płacić”): how one has
 * reforged a thing – its colour, glow, specks and words – under a short code, KU-7K2M-9QXR. Whoever types it in the forge sees the
 * design on their own thing first and pays for the extras like anybody (src/web/reforge.js): a code gives nothing away for free.
 *
 *   POST /api/launcher/forge             X-Hammer-Session, { design } → { code } – the same design always has the same code
 *   GET  /api/launcher/forge?code=KU-…   → { code, design } – 404 when there is no such code (any more)
 *
 *   design = { v: 1, kind (what it was made on), color?, glow?, pulse?, specks?, text?, at?, ink?, font?, text2?, at2?, text3?, at3? }
 *
 * Every value is checked as when it is reforged, words too (no bad ones). A pet's name stays with the pet. Who made a code is not kept.
 * Kept in data/forge/ (sharedcodes.js says how, and for how long).
 */

const { sharedCodes } = require('./sharedcodes');
const reforge = require('./reforge');

const LIMIT = 4 * 1024; // of the request
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
const NONE = 'Nie ma takiego kodu projektu – sprawdź pisownię.';
const problem = (status, message) => Object.assign(new Error(message), { status });

/** The parts a design is made of, in the order they are written: what they are called, how each is checked, what it needs beside it. */
const PARTS = [
  ...['color', 'glow', 'pulse', 'specks', 'text', 'font', 'text2', 'text3'].map((k) => [k, reforge.CLEAN[k]]),
  ...reforge.BELONGS.filter(([name]) => name !== 'tint').map(([name, , extra, check]) => [name, check, extra]),
];

/** The design with only what belongs in one – or a refusal. */
function clean(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== 1 || !Object.hasOwn(reforge.KINDS, raw.kind)) throw problem(400, 'Nieprawidłowy projekt.');
  // (the engravings one after another: a second one without a first moves up)
  const words = [['text', 'at'], ['text2', 'at2'], ['text3', 'at3']];
  const said = words.filter(([k]) => raw[k]).map(([k, at]) => [raw[k], raw[at]]);
  raw = { ...raw, ...Object.fromEntries(words.flatMap(([k, at], i) => [[k, said[i]?.[0] ?? null], [at, said[i]?.[1] ?? null]])) };
  const out = { v: 1, kind: raw.kind };
  for (const [k, check, needs] of PARTS) {
    if (!Object.hasOwn(raw, k) || raw[k] === null || raw[k] === undefined || raw[k] === '' || (needs && !out[needs])) continue;
    out[k] = check(raw[k]);
  }
  if (out.pulse && !out.glow) delete out.pulse;
  if (out.font && !(out.text || out.text2 || out.text3)) delete out.font;
  if (Object.keys(out).length < 3) throw problem(400, 'Ten projekt jest pusty – wybierz najpierw kolor, blask, cząsteczki albo napis.');
  reforge.wordsTogether(out);
  return out;
}

const codes = sharedCodes({ prefix: 'KU', dir: 'forge', clean, full: 'Nie udało się zrobić kodu – zmień coś w projekcie i spróbuj ponownie.' });

/** /api/launcher/forge – h: { send, fail, limited, jsonBody, who(req) → { mc } | null }. */
async function api(req, res, url, method, { send, fail, limited, jsonBody, who }) {
  try {
    if (method === 'GET') {
      if (limited(req, 'launcher-forge', 60)) return fail(res, 429, SLOW_DOWN);
      const code = codes.codeOf(url.searchParams.get('code'));
      const design = code && codes.find(code);
      return design ? send(res, 200, { code, design }, { 'cache-control': 'no-store' }) : fail(res, 404, NONE);
    }
    if (method !== 'POST') return fail(res, 405, 'Niedozwolona metoda');
    if (limited(req, 'launcher-forge-new', 20)) return fail(res, 429, SLOW_DOWN);
    const player = who(req);
    if (!player) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
    const body = await jsonBody(req, LIMIT);
    return send(res, 200, { code: codes.save(player.mc, body?.design) }, { 'cache-control': 'no-store' });
  } catch (err) {
    if (err?.status) return fail(res, err.status, err.message);
    console.error('[web] kod projektu:', err.code ?? '', err.message);
    return fail(res, 409, 'Nie udało się teraz zrobić kodu – spróbuj za chwilę.');
  }
}

module.exports = { api, clean, ...codes, NONE };
