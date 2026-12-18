'use strict';

/**
 * „Znajomy wszedł do gry”: when a friend goes from not playing to playing, a note in the corner of the screen
 * („Ala_Buduje gra teraz – Gra na mc.hypixel.net. Kliknij, żeby dołączyć.”). The friends list comes with the Znajomi
 * heartbeat (social.js) once a minute; this decides from two lists in a row who just started:
 *
 *   - nobody is announced from the first list the launcher gets – a friend who was playing already when the launcher
 *     started is not news – nor a friend the list before did not have (a friend just added, or a list that came back
 *     empty for a moment: what they did before is not known);
 *   - at most one note per friend every few minutes (COOLDOWN_MS) – a friend whose game restarts, or who flickers
 *     between two heartbeats, is told once;
 *   - several friends at once make one note.
 *
 * Pure functions – no Electron, no clock of its own (tests give `now`).
 */

const COOLDOWN_MS = 10 * 60_000;
const MAX_NAMES = 3;

const playing = (f) => f?.status === 'playing';
/** Where a friend plays, for the note: the world they opened to friends, the server, or nothing. */
function placeOf(f) {
  if (f.hosting) return { kind: 'world', name: f.hosting.name || '', domain: f.hosting.domain };
  if (f.server) return { kind: 'server', address: f.server };
  return null;
}

/**
 * prev: the friends list before (null for the first list since start), next: the new one, noted: Map mc → when the
 * last note about that friend was shown. Returns { started: [{ mc, name, place }], noted } – noted is a new Map.
 */
function friendsStarted(prev, next, noted = new Map(), { now = Date.now(), cooldownMs = COOLDOWN_MS } = {}) {
  const after = new Map(noted);
  for (const [mc, at] of after) if (now - at > cooldownMs * 6) after.delete(mc); // (the map does not grow for ever)
  if (!Array.isArray(next) || !Array.isArray(prev)) return { started: [], noted: after };
  const before = new Map(prev.map((f) => [f.mc, f]));
  const started = [];
  for (const f of next) {
    if (!f?.mc || !playing(f) || !before.has(f.mc) || playing(before.get(f.mc))) continue;
    if (now - (after.get(f.mc) ?? -Infinity) < cooldownMs) continue;
    after.set(f.mc, now);
    const version = f.version || f.hosting?.mc || '';
    started.push({ mc: f.mc, name: f.name || '', place: placeOf(f), ...(version ? { version } : {}) });
  }
  return { started, noted: after };
}

/**
 * The note for the started friends: { title, body, join } – join is the friend to join when only one started and they
 * play somewhere one can join or their launcher sends the game's version (else null: the click opens Znajomi).
 * Polish; the window's language layer and the main process' tr() translate it.
 */
function friendNote(started) {
  if (!started.length) return null;
  if (started.length === 1) {
    const f = started[0];
    const who = f.name || 'Znajomy';
    // (no place, but the version: „Dołącz do gry” still picks the right instance – the window says what is known)
    if (!f.place && f.version) return { title: `${who} gra teraz`, body: `Gra w Minecrafta ${f.version}. Kliknij, żeby dołączyć.`, join: f.mc };
    if (!f.place) return { title: `${who} gra teraz`, body: 'Kliknij, żeby zobaczyć znajomych.', join: null };
    const where = f.place.kind === 'world' ? (f.place.name ? `w świecie „${f.place.name}”` : 'w świecie dla znajomych') : `na ${f.place.address}`;
    return { title: `${who} gra teraz`, body: `Gra ${where}. Kliknij, żeby dołączyć.`, join: f.mc };
  }
  const names = started.slice(0, MAX_NAMES).map((f) => f.name || '?');
  const more = started.length - names.length;
  return { title: 'Znajomi grają teraz', body: `${names.join(', ')}${more > 0 ? ` i ${more} więcej` : ''} – kliknij, żeby zobaczyć znajomych.`, join: null };
}

module.exports = { friendsStarted, friendNote, placeOf, COOLDOWN_MS };
