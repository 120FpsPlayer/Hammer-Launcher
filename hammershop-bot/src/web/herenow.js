'use strict';

/**
 * „Kto jest teraz online” (the owner, 30 December: „chcę widzieć, kto gra, nicki … i 2 osobne: osoby w launcherze i osoby w Hammer
 * Client, w grze już”; the same day: „wszystkich ma być widać … niewidoczny może być dla znajomych, a nie dla mnie w panelu”): who has the
 * launcher open and who is in a game, by nickname, for the panel's Pulpit. Only in memory, for a few minutes; nothing of it is written
 * down and nobody but the team sees it. The privacy page says so, and that „niewidoczny” hides a player from friends only.
 *
 *   PUT here   { state: 'launcher' | 'game' | 'gone', client?, version? } → { ok } – with the launcher's session (X-Hammer-Session), every
 *              two minutes (launcher 2.1.1+). client: Hammer Client is in that game; version: Minecraft's.
 *
 * An older launcher says none of this. It is known then from what it does say: any call with the account's own session – a launcher's, or
 * Hammer Client's out of a game (`hear`) –, its Znajomi (a heartbeat every minute) and Hammer Client's „I am playing” on a server. What the
 * launcher says itself counts more than anything older than that.
 */

const HERE_MS = 5 * 60_000; // one word holds this long – the launcher says it every two minutes
const HEARD_MS = 3 * 60_000; // a call holds this long: Hammer Client asks something every minute or more often
const MAX = 100_000;
const SAYS_IT = [2, 1, 1]; // the first launcher that says it itself: its other calls (also from the tray) mean nothing here
const VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/;
const here = new Map(); // mc → { state, client, version, launcher, since, at }
const heard = new Map(); // mc → { game: when, launcher: when, version (the launcher's) }

function room(map, mc, old) {
  if (map.size < MAX || map.has(mc)) return true;
  for (const [other, v] of map) if (old(v)) map.delete(other);
  return map.size < MAX; // (flooded: the ones who are known stay)
}

function say(mc, { state, client = false, version = '' } = {}, launcher = null, now = Date.now()) {
  if (state === 'gone') return here.delete(mc), true;
  if (state !== 'launcher' && state !== 'game') return false;
  if (!room(here, mc, (h) => h.at + HERE_MS <= now)) return true;
  const before = here.get(mc);
  const game = state === 'game';
  here.set(mc, {
    state,
    client: game && client === true,
    version: game && VERSION.test(String(version)) ? String(version) : '',
    launcher,
    since: before && before.state === state && before.at + HERE_MS > now ? before.since : now,
    at: now,
  });
  return true;
}

/** Any call with the account's own session. client: from Hammer Client – so out of a game; launcher: the version of the launcher that called. */
function hear(mc, { client = false, launcher = null } = {}, now = Date.now()) {
  if (!client) {
    if (!launcher) return;
    const v = launcher.split('.').map(Number);
    const i = SAYS_IT.findIndex((n, k) => (v[k] ?? 0) !== n);
    if (i < 0 || v[i] > SAYS_IT[i]) return;
  }
  if (!room(heard, mc, (h) => Math.max(h.game, h.launcher) + HEARD_MS <= now)) return;
  const h = heard.get(mc) ?? { game: 0, launcher: 0, version: null };
  if (client) h.game = now;
  else Object.assign(h, { launcher: now, version: launcher });
  heard.set(mc, h);
}

// ── Nicknames the website has never heard: Hammer Client played with an account that did not sign in here yet ──
const PROFILE = 'https://sessionserver.mojang.com/session/minecraft/profile/';
const NAMES_AT_ONCE = 10;
const names = new Map(); // mc → { name, until }
let nameFetch = (...a) => fetch(...a);
const setNameFetch = (fn) => (nameFetch = fn ?? ((...a) => fetch(...a)));
function lookUp(list, now = Date.now()) {
  const wanted = list.filter((mc) => !((names.get(mc)?.until ?? 0) > now)).slice(0, NAMES_AT_ONCE);
  return Promise.all(
    wanted.map(async (mc) => {
      names.set(mc, { name: names.get(mc)?.name ?? '', until: now + 15 * 60_000 }); // (asked once, also when nobody answers)
      try {
        const res = await nameFetch(`${PROFILE}${mc}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
        const name = res.ok ? (await res.json())?.name : '';
        if (/^\w{1,16}$/.test(String(name ?? '')) && name) names.set(mc, { name, until: now + 24 * 3_600_000 });
      } catch {
        // Mojang is away: the list shows the beginning of the account's id meanwhile
      }
      if (names.size > 5000) names.delete(names.keys().next().value);
    }),
  );
}

/**
 * → { game: { count, client, unnamed, people: [{ mc, name, unknown?, client, version, since }] }, launcher: { count, unnamed, people: [{ mc, name, unknown?, launcher, since }] } }
 * present: [[mc, when]] – announced by Hammer Client on a server; activity: Znajomi's heartbeats [[mc, { state, version, at }]]; games: how
 * many games run in all, also of launchers that never said whose they are (`unnamed` = those); nameOf(mc) → the nickname or ''.
 */
function snapshot({ present = [], activity = [], games = 0, nameOf = () => '' } = {}, now = Date.now()) {
  const all = new Map();
  const of = (mc) => all.get(mc) ?? all.set(mc, { game: false, client: false, version: '', since: null, launcher: null, at: 0 }).get(mc);
  for (const [mc, h] of here) {
    if (h.at + HERE_MS > now) all.set(mc, { game: h.state === 'game', client: h.client, version: h.version, since: h.since, launcher: h.launcher, at: h.at });
    else here.delete(mc);
  }
  const plays = (mc, when, { client = false, version = '' } = {}) => {
    const p = of(mc);
    if (!p.game && when <= p.at) return; // the launcher itself said since then that no game runs
    p.game = true;
    p.client ||= client;
    p.version ||= version;
  };
  for (const [mc, h] of heard) {
    if (h.game + HEARD_MS > now) plays(mc, h.game, { client: true });
    if (h.launcher + HEARD_MS > now) of(mc).launcher ??= h.version;
    if (Math.max(h.game, h.launcher) + HEARD_MS <= now) heard.delete(mc);
  }
  for (const [mc, a] of activity) {
    if (a.state === 'playing') plays(mc, a.at, { version: a.version });
    else of(mc);
  }
  for (const [mc, when] of present) plays(mc, when, { client: true });
  const people = [...all].map(([mc, p]) => {
    const name = nameOf(mc) || names.get(mc)?.name || '';
    return { mc, name: name || mc.slice(0, 8), ...(!name && { unknown: true }), ...p };
  });
  const part = (game) => people.filter((p) => p.game === game).sort((a, b) => Number(a.unknown ?? 0) - Number(b.unknown ?? 0) || a.name.localeCompare(b.name, 'pl', { sensitivity: 'base' }));
  const [g, l] = [part(true), part(false)];
  const who = (p, more) => ({ mc: p.mc, name: p.name, ...(p.unknown && { unknown: true }), ...more, since: p.since });
  const count = Math.max(g.length, games);
  return {
    game: { count, client: g.filter((p) => p.client).length, unnamed: count - g.length, people: g.map((p) => who(p, { client: p.client, version: p.version })) },
    launcher: { count: l.length, unnamed: 0, people: l.map((p) => who(p, { launcher: p.launcher })) },
  };
}

module.exports = { HERE_MS, HEARD_MS, say, hear, lookUp, setNameFetch, snapshot, _here: here, _heard: heard, _names: names };
