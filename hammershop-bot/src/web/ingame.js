'use strict';

/**
 * What players with Hammer Client 3.0.4 do for one another in the game – nothing of it goes to the Minecraft server and
 * nothing is written down (only in memory, gone with a restart):
 *
 *   POST spray     header X-Hammer-Session, { spray, cell, x, y, z, face, turn } → { ok, id } – Graffiti: one of our own
 *                  designs (codes.UNLOCKS.spray + FREE_SPRAYS) on a wall. A free one needs only the session, one of
 *                  Hammer+'s set Hammer+ running, any other one the account holding it (403 otherwise). It stays for
 *                  SPRAY_MS; an account has at most MAX_OWN at a time (the oldest goes) and puts one every SPRAY_GAP_MS.
 *                  { spray: null } washes all of the account's own off.
 *                  cell: 32 hex digits the game makes itself from the server, the world and a 64×64 square of it (a
 *                  hash – Sprays.cell in the mod); x, z: 0 … 64 inside that square. So the website never learns the server
 *                  or the place, and nobody can ask where a player's graffiti is: only who stands near it already knows
 *                  the cell to ask for.
 *   GET sprays?cells=a,b,…  { now, life, sprays: [{ id, by, spray, cell, x, y, z, face, turn, ago }] } – at most MAX_CELLS
 *                  cells; the newest MAX_IN_CELL of each.
 *   POST entrance  header X-Hammer-Session, { entrance } → { ok } – „Wejście z efektem”: the player has just joined; the
 *                  effect shows where they stand for everybody around. Only an entrance the account may use, one every
 *                  ENTRANCE_GAP_MS.
 *   POST trick     header X-Hammer-Session, { trick | null } → { ok } – a trick of the player's pet (TRICKS; every pet
 *                  can, all free). „sit” lasts until null, the others are over by themselves.
 *
 * The players around learn entrances and tricks from the poll they make for the emotes anyway (GET emotes in launcher.js
 * → `entrances` { "<uuid>": { entrance, ago } } and `tricks` { "<uuid>": { trick, ago } }, left out when there are none).
 */

const crypto = require('node:crypto');
const codes = require('./codes');
const plusset = require('./plusset');

/** Every graffiti, the free ones first (Sprays.IDS in the mod). */
const SPRAYS = Object.freeze([...codes.FREE_SPRAYS, ...codes.UNLOCKS.spray]);
const FACES = Object.freeze(['north', 'south', 'east', 'west', 'up', 'down']);
const SPRAY_MS = 10 * 60_000;
const SPRAY_GAP_MS = 2500;
const MAX_OWN = 3;
const MAX_CELLS = 16;
const MAX_IN_CELL = 48;
const MAX_SPRAYS = 100_000;
const CELL = /^[0-9a-f]{32}$/;
const CELL_SIZE = 64;

const ENTRANCE_MS = 9000; // told to others for this long after the player joined
const ENTRANCE_GAP_MS = 20_000; // one per account this often (changing lobbies in a row does not become a show)

/** Sztuczki zwierzaka, in the order of the wheel (PetTricks.IDS in the mod). */
const TRICKS = Object.freeze(['sit', 'spin', 'flip', 'dance', 'love']);
const TRICK_MS = 6000; // … and `sit` for as long as it holds, at most:
const SIT_MS = 10 * 60_000;
const TRICK_GAP_MS = 900;
const MAX_KEPT = 100_000;

const LIMIT = 1024; // bytes of a body
const sprays = new Map(); // id → { id, by, spray, cell, x, y, z, face, turn, at }
const cells = new Map(); // cell → Set(id), oldest first
const own = new Map(); // mc → { ids: [id, …] oldest first, at }
const entrances = new Map(); // mc → { entrance, at }
const tricks = new Map(); // mc → { trick | null, at }
let swept = 0;

function wash(id) {
  const s = sprays.get(id);
  if (!s) return;
  sprays.delete(id);
  const there = cells.get(s.cell);
  there?.delete(id);
  if (there && !there.size) cells.delete(s.cell);
  const mine = own.get(s.by);
  if (mine) mine.ids = mine.ids.filter((x) => x !== id);
}

/** Forgets what is over – every half a minute, and at once when something grew too big. */
function sweep(now) {
  const full = sprays.size >= MAX_SPRAYS || entrances.size >= MAX_KEPT || tricks.size >= MAX_KEPT;
  if (now - swept < 30_000 && !full) return;
  swept = now;
  for (const [id, s] of sprays) if (now - s.at > SPRAY_MS) wash(id);
  for (const [mc, o] of own) if (!o.ids.length && now - o.at > SPRAY_GAP_MS) own.delete(mc);
  for (const [mc, e] of entrances) if (now - e.at > ENTRANCE_GAP_MS) entrances.delete(mc);
  for (const [mc, t] of tricks) if (now - t.at > (t.trick === 'sit' ? SIT_MS : TRICK_MS)) tricks.delete(mc);
  // flooded: forget the oldest graffiti (a Map keeps the order they came in) and whatever else lasts seconds anyway
  for (const id of sprays.keys()) {
    if (sprays.size < MAX_SPRAYS) break;
    wash(id);
  }
  if (entrances.size >= MAX_KEPT) entrances.clear();
  if (tricks.size >= MAX_KEPT) tricks.clear();
}

const within = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const round = (v) => Math.round(v * 1000) / 1000;

/** The account puts graffiti on a wall → its id, or a number: 429 (too fast), 400 (not a place). */
function addSpray(mc, body, now = Date.now()) {
  sweep(now);
  const { spray, cell, x, y, z, face, turn } = body;
  if (!CELL.test(String(cell ?? '')) || !within(x, 0, CELL_SIZE) || !within(z, 0, CELL_SIZE) || !within(y, -4096, 4096) || !FACES.includes(face) || !(Number.isInteger(turn) && turn >= 0 && turn <= 3)) return 400;
  const mine = own.get(mc) ?? { ids: [], at: 0 };
  if (now - mine.at < SPRAY_GAP_MS) return 429;
  const id = crypto.randomBytes(6).toString('hex');
  sprays.set(id, { id, by: mc, spray, cell, x: round(x), y: round(y), z: round(z), face, turn, at: now });
  const there = cells.get(cell) ?? new Set();
  there.add(id);
  cells.set(cell, there);
  mine.ids.push(id);
  mine.at = now;
  own.set(mc, mine);
  while (mine.ids.length > MAX_OWN) wash(mine.ids[0]);
  for (const old of there) {
    if (there.size <= MAX_IN_CELL) break;
    wash(old);
  }
  return id;
}

/** The graffiti of these cells now, the newest first in each. */
function spraysIn(list, now = Date.now()) {
  sweep(now);
  const out = [];
  for (const cell of new Set(list)) {
    for (const id of [...(cells.get(cell) ?? [])].reverse()) {
      const { at, ...s } = sprays.get(id);
      if (now - at <= SPRAY_MS) out.push({ ...s, ago: now - at });
    }
  }
  return out;
}

/** The entrance of an account that has just joined: { entrance, ago } | null. */
function entranceOf(mc, now = Date.now()) {
  const e = entrances.get(mc);
  return e && now - e.at >= 0 && now - e.at <= ENTRANCE_MS ? { entrance: e.entrance, ago: now - e.at } : null;
}
/** The trick an account's pet does now: { trick, ago } | null. */
function trickOf(mc, now = Date.now()) {
  const t = tricks.get(mc);
  return t?.trick && now - t.at >= 0 && now - t.at <= (t.trick === 'sit' ? SIT_MS : TRICK_MS) ? { trick: t.trick, ago: now - t.at } : null;
}

/** May the account use this thing: Hammer+'s set with Hammer+ running, or its own. */
const may = (mc, slot, id, plusOf) => codes.cosmeticUntil(mc, slot, id) !== null || (plusset.coversSlot(slot, id) && Boolean(plusOf(mc)));

const ROUTES = { spray: 'POST', sprays: 'GET', entrance: 'POST', trick: 'POST' };
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';

/** One call. who(req): the account of the launcher's session | null; playing(mc): it counts as playing on Hammer Client. */
async function api(route, req, res, url, method, { send, fail, limited, jsonBody, plusOf, who, playing }) {
  if (ROUTES[route] !== method) return fail(res, 405, 'Niedozwolona metoda');
  const now = Date.now();
  if (route === 'sprays') {
    if (limited(req, 'launcher-sprays', 600)) return fail(res, 429, SLOW_DOWN);
    const asked = String(url.searchParams.get('cells') ?? '').split(',').filter(Boolean);
    if (asked.length > MAX_CELLS) return fail(res, 400, `Najwyżej ${MAX_CELLS} miejsc w jednym zapytaniu.`);
    if (asked.some((c) => !CELL.test(c))) return fail(res, 400, 'Nieprawidłowe miejsce.');
    return send(res, 200, { now, life: SPRAY_MS, sprays: spraysIn(asked, now) }, { 'cache-control': 'no-store' });
  }
  if (limited(req, `launcher-${route}`, 120)) return fail(res, 429, SLOW_DOWN);
  const session = who(req);
  if (!session) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const { mc } = session;
  const body = await jsonBody(req, LIMIT);
  const ok = (extra = {}) => {
    playing(mc);
    return send(res, 200, { ok: true, ...extra }, { 'cache-control': 'no-store' });
  };
  if (route === 'spray') {
    if (body.spray === null) {
      for (const id of [...(own.get(mc)?.ids ?? [])]) wash(id);
      return ok();
    }
    if (!SPRAYS.includes(body.spray)) return fail(res, 400, `Nieznane graffiti. Do wyboru: ${SPRAYS.join(', ')} – albo null, żeby zmyć swoje.`);
    if (!codes.FREE_SPRAYS.includes(body.spray) && !may(mc, 'spray', body.spray, plusOf)) return fail(res, 403, plusset.refusal(`spray/${body.spray}`, codes.NAMES.spray[body.spray], Boolean(plusOf(mc))));
    const put = addSpray(mc, body, now);
    if (put === 429) return fail(res, 429, SLOW_DOWN);
    if (put === 400) return fail(res, 400, 'Tu nie da się zrobić graffiti.');
    return ok({ id: put });
  }
  if (route === 'entrance') {
    const id = body.entrance;
    if (!codes.UNLOCKS.entrance.includes(id)) return fail(res, 400, `Nieznane wejście. Do wyboru: ${codes.UNLOCKS.entrance.join(', ')}.`);
    if (!may(mc, 'entrance', id, plusOf)) return fail(res, 403, plusset.refusal(`entrance/${id}`, codes.NAMES.entrance[id], Boolean(plusOf(mc))));
    sweep(now);
    if (now - (entrances.get(mc)?.at ?? 0) < ENTRANCE_GAP_MS) return fail(res, 429, SLOW_DOWN);
    entrances.set(mc, { entrance: id, at: now });
    return ok();
  }
  const { trick } = body;
  if (trick !== null && !TRICKS.includes(trick)) return fail(res, 400, `Nieznana sztuczka. Do wyboru: ${TRICKS.join(', ')} – albo null, żeby zwierzak wstał.`);
  sweep(now);
  const before = tricks.get(mc);
  if (trick !== null && before && now - before.at < TRICK_GAP_MS) return fail(res, 429, SLOW_DOWN); // (getting up is always taken)
  if (trick === null) tricks.delete(mc);
  else tricks.set(mc, { trick, at: now });
  return ok();
}

/** For the tests. */
const _reset = () => {
  for (const m of [sprays, cells, own, entrances, tricks]) m.clear();
};

module.exports = {
  api, ROUTES, SPRAYS, FACES, TRICKS, SPRAY_MS, SPRAY_GAP_MS, MAX_OWN, MAX_CELLS, MAX_IN_CELL, CELL_SIZE, ENTRANCE_MS, ENTRANCE_GAP_MS, TRICK_MS, SIT_MS, TRICK_GAP_MS,
  addSpray, spraysIn, entranceOf, trickOf, _reset,
};
