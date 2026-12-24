'use strict';

/**
 * „Edycja limitowana” (the owner, 24 December: „jest przedmiot i daje mu czas, do którego można go dostać, a później już
 * tylko ci, którzy go kupili przed upływem czasu, mogą go mieć i nie można go kupić”) – the one place that knows until
 * when a thing can be got.
 *
 * Two kinds of things carry a date:
 *   · a thing of the Sklep's catalogue ('<kind>/<id>') – set in /admin → „Sklep” → „Edycje limitowane” and kept in the
 *     shop's data: store.shop().limited = { '<kind>/<id>': { from (ms) | null, until (ms), at (when it was set – names
 *     the edition: a later change keeps it), by (Discord id) | null } };
 *   · an item on a code (src/web/codes.js) – its own `startsAt` / `expiresAt` (the panel's „Od kiedy” / „Do kiedy”),
 *     together with the edition of the catalogue thing it gives (codes.windowOf).
 *
 * The rules, wherever a thing can be got (the Sklep, „Okazja dnia”, an item code, a gift code, an offer, a giveaway):
 *   - only while the edition runs: from ≤ now < until, by the website's own clock at that very moment;
 *   - who has it keeps it for good – nothing here is ever asked about an owner, and no change of a date takes anything;
 *   - a right that arose before the end still counts (wonAt): a giveaway or a contest won in time, an offer whose
 *     payment page was opened in time – the winner and the payer were not late;
 *   - a limited thing is never in Hammer+'s free set (src/web/plusset.js covers): what Hammer+ lends is not „got”, so it
 *     would go away with Hammer+ and nobody could buy it any more. The owner takes it out of the set first (one tick).
 *
 * States: 'waits' (it has a start and it is still to come) → 'runs' → 'over'; null: no limited edition.
 * Only the store is needed here – shop.js, codes.js and plusset.js all ask this file.
 */

const store = require('./store');
const { dateText, dateParts } = require('../lib/intl');

const MAX_AHEAD_MS = 3 * 366 * 86_400_000; // an end at most three years away
const MIN_LENGTH_MS = 10 * 60_000; // an edition runs at least ten minutes

const problem = (status, message) => Object.assign(new Error(message), { status });
const data = (create = false) => store.shop(create);
const ms = (value) => (Number.isFinite(value) && value > 0 ? value : null);

/** „31 grudnia 2026, 18:00” in Polish time – how every text says the end. */
const moment = (when) =>
  `${dateText(when, 'pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' })}, ${dateText(when, 'pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' })}`;

/** „2026-12-31 18:00” (or „31.12.2026 18:00”; no hour – the end of that day) in Polish time → ms, null when it is no date. */
function polishTime(text) {
  const s = String(text ?? '').trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2})[:.](\d{2}))?$/.exec(s);
  const pl = iso ? null : /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,? +(\d{1,2})[:.](\d{2}))?$/.exec(s);
  if (!iso && !pl) return null;
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : [pl[3], pl[2], pl[1]];
  const [h, min] = [(iso ?? pl)[4] ?? 23, (iso ?? pl)[5] ?? 59];
  const wall = Date.UTC(+y, +m - 1, +d, +h, +min);
  if (+m < 1 || +m > 12 || +h > 23 || +min > 59 || new Date(wall).getUTCDate() !== +d) return null;
  // what the clocks in Poland show at a moment, as if it were UTC – the difference is the offset of that day
  const shown = (at) => {
    const p = dateParts(at, 'en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  };
  const first = wall - (shown(wall) - wall);
  return first - (shown(first) - wall);
}

/** Where a window { from, until } stands now: 'waits' | 'runs' | 'over' – null when it has neither date. */
function stateOf(win, now = Date.now()) {
  const from = ms(win?.from);
  const until = ms(win?.until);
  if (!from && !until) return null;
  if (until && now >= until) return 'over';
  return from && now < from ? 'waits' : 'runs';
}

/** The edition of a catalogue thing: { key, from, until, at, by } – null when it is not limited. */
function editionOf(key) {
  const all = data().limited;
  const rec = all && typeof all === 'object' && Object.hasOwn(all, key) ? all[key] : null;
  const until = ms(rec?.until);
  return until ? { key, from: ms(rec.from), until, at: ms(rec.at) ?? 0, by: rec.by ?? null } : null;
}
const isLimited = (key) => editionOf(key) !== null;
/** Every edition, whatever its state: the one that ends first is first. */
const editions = () => Object.keys(data().limited ?? {}).map(editionOf).filter(Boolean).sort((a, b) => a.until - b.until);
/** Can a catalogue thing be got now, as far as its edition goes? (true for a thing without one) */
const open = (key, now = Date.now()) => [null, 'runs'].includes(stateOf(editionOf(key), now));

/** Two windows that both hold: the later start, the earlier end – null when neither has a date. */
function both(a, b) {
  const froms = [ms(a?.from), ms(b?.from)].filter(Boolean);
  const untils = [ms(a?.until), ms(b?.until)].filter(Boolean);
  if (!froms.length && !untils.length) return null;
  return { from: froms.length ? Math.max(...froms) : null, until: untils.length ? Math.min(...untils) : null };
}

/**
 * Why nobody new can get it now – a Polish sentence, or null when it can be got. wonAt: when the right to it arose (a
 * win, a payment) – then only an edition that was over by that moment refuses. after: said at the end („Nic nie zostało
 * pobrane.”, „Kod nie został zużyty.”).
 */
function refusal(win, name, { now = Date.now(), wonAt = null, after = '' } = {}) {
  const at = ms(wonAt) ? Math.min(wonAt, now) : now;
  const state = stateOf(win, at);
  const tail = after ? ` ${after}` : '';
  if (state === 'over') return `„${name}” to edycja limitowana – można ją było zdobyć do ${moment(win.until)}. Mają ją już tylko ci, którzy zdążyli.${tail}`;
  if (state === 'waits' && !ms(wonAt)) return `„${name}” to edycja limitowana – będzie do zdobycia od ${moment(win.from)}.${tail}`;
  return null;
}

/** What the launcher (and the panel) gets of a window: { until, from? } – the launcher works the state out itself. */
const publicOf = (win) => (ms(win?.until) ? { until: win.until, ...(ms(win.from) && { from: win.from }) } : null);

/** A date from the panel's form (ms or what Number() reads) → ms | null (empty). */
function time(value, what) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw problem(400, `${what}: wybierz datę i godzinę w kalendarzu.`);
  return Math.round(n);
}

/**
 * The dates as the panel sent them, checked → { from, until }. before: the window as it is now – an end that has not
 * been changed may lie in the past, a start that has passed already means „od zaraz” (null).
 */
function cleanWindow(body, { before = null, now = Date.now() } = {}) {
  const until = time(body?.until, 'Do kiedy');
  if (!until) throw problem(400, 'Do kiedy: wybierz dzień i godzinę końca edycji.');
  let from = time(body?.from, 'Od kiedy');
  if (from && from <= now && from !== before?.from) from = null;
  if (until !== before?.until) {
    if (until <= now) throw problem(400, 'Do kiedy: wybierz datę w przyszłości. Żeby zakończyć edycję od razu, kliknij „Zakończ teraz”.');
    if (until > now + MAX_AHEAD_MS) throw problem(400, 'Do kiedy: najdalej za trzy lata.');
  }
  if (from && from >= until) throw problem(400, 'Koniec edycji musi być po jej początku.');
  const changed = until !== before?.until || (from ?? null) !== (before?.from ?? null);
  if (changed && until > now && until - Math.max(from ?? now, now) < MIN_LENGTH_MS) throw problem(400, 'Edycja musi trwać co najmniej 10 minut.');
  return { from, until };
}

/** Writes (or changes) the edition of a catalogue thing. The dates are clean already; an edition keeps its `at`. */
function set(key, { from, until }, { by = null, now = Date.now() } = {}) {
  const d = data(true);
  d.limited = d.limited && typeof d.limited === 'object' && !Array.isArray(d.limited) ? d.limited : {};
  const before = editionOf(key);
  // an edition that was over and gets a new end is a new one (it is announced again)
  const fresh = !before || stateOf(before, now) === 'over';
  d.limited[key] = { from: from ?? null, until, at: fresh ? now : before.at, by: by ?? before?.by ?? null };
  store.saveShop();
  return editionOf(key);
}
/** „Zakończ teraz”: over from this moment – owners keep it, nobody new gets it. */
function end(key, now = Date.now()) {
  const before = editionOf(key);
  if (!before) throw problem(404, 'Ta rzecz nie jest limitowana – odśwież stronę.');
  if (stateOf(before, now) === 'over') throw problem(409, 'Ta edycja już się skończyła.');
  data(true).limited[key] = { ...data().limited[key], from: before.from && before.from < now ? before.from : null, until: now };
  store.saveShop();
  return editionOf(key);
}
/** „Usuń limit”: an ordinary thing again. → true when there was an edition */
function clear(key) {
  if (!isLimited(key)) return false;
  delete data(true).limited[key];
  store.saveShop();
  return true;
}

module.exports = { MIN_LENGTH_MS, MAX_AHEAD_MS, moment, polishTime, stateOf, editionOf, isLimited, editions, open, both, refusal, publicOf, cleanWindow, set, end, clear };
