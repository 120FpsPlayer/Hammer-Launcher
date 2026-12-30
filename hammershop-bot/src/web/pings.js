'use strict';

/**
 * „Pingi” in Hammer Client (the owner, 30 December: „dodaj do clienta też pingi, że możesz pingować”): a player marks the block
 * they look at, and friends on the same server see the mark. It travels with the chat of Znajomi (chat.js):
 *
 *   POST chat { action: 'ping', kind, place, x, y, z }  → { ok, to } – to every friend whose game is listening; `to` = how many
 *   GET  chat?…&pings=<id>                             → … pings: [{ id, by, kind, place, x, y, z, ago }] – newer than <id>. The
 *                          number says „this game knows pings”; a launcher and an older game do not send it and are not woken.
 *
 * **The website never learns where anybody is.** `place` is a hash the game makes from the server, the world and the dimension
 * (Pings.place in the mod), and x and z are moved by an amount only a player in that very place can work out. A game drops
 * what does not carry its own `place`. Kept in memory for LIFE_MS, never written down.
 */

const KINDS = Object.freeze(['here', 'danger', 'go', 'loot', 'defend', 'help']);
const LIFE_MS = 15_000;
const LISTENS_MS = 45_000; // a game asks again within WAIT_MAX (25 s)
const GAP_MS = 400;
const PER_MINUTE = 40;
const KEPT = 20; // per listener
const PLACE = /^[0-9a-f]{32}$/;
const FAR = 100_000_000;

const lists = new Map(); // listener's account → [ping], oldest first
const listening = new Map(); // account → when its game last asked
const paces = new Map(); // account → [times]
let last = 0;

const problem = (status, message) => Object.assign(new Error(message), { status });
const number = (value, max) => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
  if (n === null || Math.abs(n) > max) throw problem(400, 'To miejsce jest poza światem.');
  return n;
};

/** This account's game asks now – it wants to hear of pings. */
function heard(mc, now = Date.now()) {
  listening.set(mc, now);
  if (listening.size > 20_000) for (const [k, at] of listening) if (now - at > LISTENS_MS) listening.delete(k);
}

/** One ping to these accounts (friends who did not block the sender – chat.js says who). → { id, to: [accounts whose games listen] }. */
function send(mc, body, friends, now = Date.now()) {
  if (!KINDS.includes(body?.kind)) throw problem(400, 'Nie ma takiego pinga.');
  if (!PLACE.test(String(body.place ?? ''))) throw problem(400, 'Ping bez miejsca.');
  const spot = { x: number(body.x, FAR), y: number(body.y, 10_000), z: number(body.z, FAR) };
  const times = (paces.get(mc) ?? []).filter((t) => now - t < 60_000);
  if (times.length >= PER_MINUTE || now - (times.at(-1) ?? 0) < GAP_MS) throw problem(429, 'Zwolnij z pingami.');
  paces.set(mc, [...times, now]);
  if (paces.size > 20_000) for (const [k, list] of paces) if (now - list.at(-1) > 60_000) paces.delete(k);
  last = Math.max(last + 1, now); // (after a restart the numbers go on from the clock – a game's old number is never ahead)
  const ping = { id: last, by: mc, kind: body.kind, place: body.place, ...spot, at: now };
  const to = friends.filter((f) => now - (listening.get(f) ?? 0) < LISTENS_MS);
  for (const f of to) lists.set(f, [...(lists.get(f) ?? []).filter((p) => now - p.at < LIFE_MS), ping].slice(-KEPT));
  return { id: ping.id, to };
}

/** What this account's game has not heard yet. */
function since(mc, id, now = Date.now()) {
  const list = lists.get(mc);
  if (!list) return [];
  const fresh = list.filter((p) => now - p.at < LIFE_MS);
  if (fresh.length) lists.set(mc, fresh);
  else lists.delete(mc);
  return fresh.filter((p) => p.id > id).map(({ at, ...p }) => ({ ...p, ago: Math.max(0, now - at) }));
}

const _reset = () => [lists, listening, paces].forEach((m) => m.clear());

module.exports = { KINDS, LIFE_MS, LISTENS_MS, GAP_MS, PER_MINUTE, heard, send, since, _reset };
