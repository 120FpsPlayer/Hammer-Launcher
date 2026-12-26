'use strict';

/**
 * Tytuły do zdobycia: the titles over the nickname nobody can buy – an account gets them by itself, from what the website
 * already knows about it (Hammer Client 3.0.3 / launcher 2.0.6). The rest of the titles is sold in the Sklep
 * (codes.UNLOCKS.title, shop.js). An earned title counts wherever an item on a code counts: this module is one of the
 * sources of codes.ownedBy, so the look, the launcher's `unlocked` list and the players around need nothing of their own.
 * Looks only: a title gives nothing in the game, so the play time a launcher reports is proof enough.
 *
 *   progress(mc) → [{ id, name, how, have, need, done }] – GET /api/launcher/items → `titles`
 *
 * What a title asks for is the owner's to change (the owner, 26 December: „żebym mógł zmieniać daty i wszystko …” –
 * /admin → „Przedmioty” → „Tytuły do zdobycia”, setRule). Kept in the shop's data only where it differs from the code:
 *
 *   store.shop().titleRules = { <title id>: { before? (ms – „OG”: signed in before), need? (how much of it), until? (ms: the
 *     last moment it can be earned), off? (nobody new earns it), settled? (ms: who had earned it by the end was written
 *     down), kept? { mc: ms } (has it although the rule says no – earned before a change or before the end),
 *     denied? { mc: ms } (taken away by hand) } }
 *
 * Nobody loses a title because of a change unless the owner says so (keep: false). A title given to somebody (a code, a
 * prize, a „rozdanie”) is in the wallet like any other thing and has nothing to do with these rules.
 */

const crypto = require('node:crypto');
const store = require('./store');
const codes = require('./codes');
const sessions = require('./launcherSession');
const { dateText } = require('../lib/intl');

/** „OG”: the account signed in to Hammer Launcher before 2027 (Polish time) – until the owner sets another day. */
const OG_BEFORE = Date.parse('2027-01-01T00:00:00+01:00');
const HOUR = 60; // the play time is counted in minutes
const KEEP_MS = 60_000; // an account's numbers are worked out once a minute (GET capes asks for every player on a server)
const MAX_KEPT = 5000;
const MAX_AHEAD_MS = 20 * 366 * 86_400_000;

const problem = (status, message) => Object.assign(new Error(message), { status });
const profiles = () => require('./profiles');
const hours = (mc) => Math.floor(profiles().playtimeOf(mc) / HOUR);
/** The friends „Zaproś znajomego” counted for the Discord account behind this Minecraft account. */
const friends = (mc) => {
  const discord = profiles().linkOf(mc);
  return discord ? store.referralStats(discord).joined : 0;
};
const firstSeen = (mc) => {
  const p = sessions.player(mc);
  return p ? p.first ?? p.seen : Infinity;
};
/** 1 godzinę, 2 godziny, 5 godzin. */
const many = (n, one, few, lots) => `${n.toLocaleString('pl-PL')} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : lots}`;
/** „1 stycznia 2027” – with the hour unless it is midnight (Polish time). */
function day(ms) {
  const part = (options) => dateText(ms, 'pl-PL', { timeZone: 'Europe/Warsaw', ...options });
  const clock = part({ hour: '2-digit', minute: '2-digit' });
  return `${part({ day: 'numeric', month: 'long', year: 'numeric' })}${clock === '00:00' ? '' : `, ${clock}`}`;
}
const played = (n) => `Zagraj ${many(n, 'godzinę', 'godziny', 'godzin')} z Hammer Launcherem`;

/**
 * Every title to earn. need: how much of it the code asks for · unit: what is counted (null: a yes or no – nothing to
 * set) · max: the most the panel takes · how(need, rule): what the player reads · have(mc, rule): how far the account is.
 */
const TITLES = Object.freeze([
  { id: 'title_og', need: 1, dated: true, how: (n, r) => (r.before === OG_BEFORE ? 'Zaloguj się w Hammer Launcherze przed 2027 rokiem' : `Zaloguj się w Hammer Launcherze przed: ${day(r.before)}`), have: (mc, r) => (firstSeen(mc) < r.before ? 1 : 0) },
  { id: 'title_regular', need: 10, unit: 'godzin gry', max: 100_000, how: played, have: hours },
  { id: 'title_veteran', need: 100, unit: 'godzin gry', max: 100_000, how: played, have: hours },
  { id: 'title_nolife', need: 500, unit: 'godzin gry', max: 100_000, how: played, have: hours },
  { id: 'title_recruiter', need: 5, unit: 'zaproszonych znajomych', max: 1000, how: (n) => `Zaproś ${many(n, 'znajomego', 'znajomych', 'znajomych')} – liczy się znajomy, który zagra`, have: friends },
  { id: 'title_photographer', need: 3, unit: 'zrzutów w galerii', max: 100, how: (n) => `Miej ${many(n, 'zrzut', 'zrzuty', 'zrzutów')} ekranu w galerii na stronie`, have: (mc) => require('./community').picturesOf(mc).length },
  { id: 'title_champion', need: 1, unit: 'wygranych konkursów', max: 50, how: (n) => (n === 1 ? 'Wygraj konkurs na zrzut ekranu' : `Wygraj ${many(n, 'konkurs', 'konkursy', 'konkursów')} na zrzut ekranu`), have: (mc) => require('./contests').winsOf(mc).length },
  { id: 'title_creator', need: 1, how: () => 'Miej własny kod twórcy', have: (mc) => (codes.promos().some((p) => p.kind === 'creator' && p.active && p.creator?.mc === mc) ? 1 : 0) },
]);
const TITLE = new Map(TITLES.map((t) => [t.id, t]));

/** What a title asks for now: the code's own rule with the owner's changes over it. */
function ruleOf(id) {
  const t = TITLE.get(id);
  const own = store.shop().titleRules?.[id] ?? {};
  return {
    need: t.unit && Number.isInteger(own.need) ? own.need : t.need,
    ...(t.dated && { before: Number.isFinite(own.before) ? own.before : OG_BEFORE }),
    until: Number.isFinite(own.until) ? own.until : null,
    off: own.off === true,
    settled: own.settled ?? null,
    kept: own.kept ?? {},
    denied: own.denied ?? {},
  };
}
/** Nobody new earns it: switched off, or its last day is over. */
const shut = (rule, now) => rule.off || (rule.until !== null && now >= rule.until);
const howOf = (t, rule) => `${t.how(rule.need, rule)}${rule.until !== null ? ` (do: ${day(rule.until)})` : ''}`;
/**
 * What Funkcje on the website says under a title whose rule the owner changed (null: as the page has it): „zagraj 50
 * godzin z Hammer Launcherem”, „już nie do zdobycia”.
 */
function publicHow(id, now = Date.now()) {
  const t = TITLES.find((x) => x.id === id);
  if (!t || !store.shop().titleRules?.[id]) return null;
  const rule = ruleOf(id);
  if (shut(rule, now)) return 'już nie do zdobycia – mają go ci, którzy zdążyli';
  const how = howOf(t, rule);
  return how === t.how(t.need, { before: OG_BEFORE }) ? null : how[0].toLowerCase() + how.slice(1);
}
/** Every title to earn as the code has it: how (what the player reads) and how much it takes. */
const EARNED = Object.freeze(TITLES.map((t) => Object.freeze({ id: t.id, need: t.need, how: t.how(t.need, { before: OG_BEFORE }) })));

/**
 * „CEO”: the title of the launcher's owner, 120FpsPlayer (the owner, 23 December: „tylko ja mogę go mieć”). It goes with the
 * Minecraft account, not with the nickname – a nickname can be changed and taken by somebody else.
 */
const OWNER = Object.freeze({ mc: '79f21091fb7646c6ba2e6e0ff22c223b', title: 'title_ceo' });

function haveOf(t, mc, rule) {
  try {
    return Math.max(0, Math.min(rule.need, Math.floor(Number(t.have(mc, rule)) || 0)));
  } catch (err) {
    console.warn(`[tytuły] ${t.id}:`, err.message); // one number missing must not take the others
    return 0;
  }
}
/** Has the account earned it – by the rule, or by an earlier one? */
const earned = (t, mc, rule, now) => !Object.hasOwn(rule.denied, mc) && (Object.hasOwn(rule.kept, mc) || (!shut(rule, now) && haveOf(t, mc, rule) >= rule.need));

/** Every account the website knows from the launcher. */
const accounts = () => Object.keys(store.communityPeek('players') ?? {});
/** The owner's part of a rule, to be written – with an empty place made for it. */
function ownRule(id) {
  const d = store.shop(true);
  d.titleRules ??= {};
  return (d.titleRules[id] ??= {});
}
/** The last day of a title has passed: who had earned it is written down once, so they keep it whatever comes later. */
function settle(now) {
  for (const t of TITLES) {
    const rule = ruleOf(t.id);
    if (rule.off || rule.until === null || now < rule.until || rule.settled) continue;
    const own = ownRule(t.id);
    own.kept = { ...rule.kept };
    for (const mc of accounts()) if (!Object.hasOwn(rule.denied, mc) && haveOf(t, mc, rule) >= rule.need) own.kept[mc] ??= now;
    own.settled = now;
    store.saveShop();
    kept.clear();
  }
}

const kept = new Map(); // mc → { at, list, earned Set }

function look(mc, now) {
  settle(now);
  const known = kept.get(mc);
  if (known && now - known.at < KEEP_MS && now >= known.at) return known;
  const wallet = store.shop().wallets?.[mc]?.owned ?? {};
  const mine = new Set();
  const list = TITLES.map((t) => {
    const rule = ruleOf(t.id);
    const got = earned(t, mc, rule, now);
    if (got) mine.add(t.id);
    const done = got || Object.hasOwn(wallet, `title/${t.id}`); // (one that was given is no goal any more)
    const over = !done && shut(rule, now);
    return {
      id: t.id, name: codes.NAMES.title[t.id], how: over ? 'Nie można go już zdobyć – mają go ci, którzy zdążyli' : howOf(t, rule),
      have: done ? rule.need : over || Object.hasOwn(rule.denied, mc) ? 0 : haveOf(t, mc, rule), need: rule.need, done,
    };
  });
  if (kept.size >= MAX_KEPT) kept.clear();
  const entry = { at: now, list, earned: mine };
  kept.set(mc, entry);
  return entry;
}
/** How far an account is with every title to earn. */
const progress = (mc, now = Date.now()) => look(mc, now).list;

/** The earned titles as items codes.ownedBy hands out – ids made from the key, so every part of the site can name them. */
const ITEMS = new Map([...TITLES.map((t) => t.id), OWNER.title].map((id) => [id, Object.freeze({
  id: crypto.createHash('sha1').update(`title:${id}`).digest('hex').slice(0, 10), name: `${codes.SLOT_NAMES.title}: ${codes.NAMES.title[id]}`, description: '', og: false, plusOnly: false,
  owners: [], type: 'cosmetic', ref: Object.freeze({ slot: 'title', id }), earned: true,
})]));
const earnedBy = (mc, now) => [...(mc === OWNER.mc ? [OWNER.title] : []), ...look(mc, now).earned]
  .map((id) => ({ item: ITEMS.get(id), owner: { mc, nick: '', at: null, n: null, until: null, earned: true } }));
codes.addSource(earnedBy);

/** Something about the account changed (a new code, a contest settled) – work its titles out again at the next call. */
const forget = (mc = null) => (mc ? kept.delete(mc) : kept.clear());

// ───────────── The owner's side (/admin → „Przedmioty”) ─────────────
/** Who has earned a title now: [{ mc, nick, at (when it was written down) | null }] – the last seen first. */
function holders(id, now = Date.now()) {
  const t = TITLE.get(id);
  if (!t) return [];
  settle(now);
  const rule = ruleOf(id);
  const players = store.communityPeek('players') ?? {};
  return [...new Set([...Object.keys(players), ...Object.keys(rule.kept)])]
    .filter((mc) => earned(t, mc, rule, now))
    .map((mc) => ({ mc, nick: players[mc]?.name ?? '', at: rule.kept[mc] ?? null, seen: players[mc]?.seen ?? 0 }))
    .sort((a, b) => b.seen - a.seen);
}
/** The titles as the panel lists them: what each asks for, what the code asks for, how many have earned it. */
function rows(now = Date.now()) {
  return TITLES.map((t) => {
    const has = holders(t.id, now).length;
    const rule = ruleOf(t.id);
    return {
      id: t.id, key: `title/${t.id}`, name: codes.NAMES.title[t.id], how: howOf(t, rule), unit: t.unit ?? null, max: t.max ?? null, need: rule.need, standard: t.need,
      ...(t.dated && { before: rule.before, standardBefore: OG_BEFORE }),
      until: rule.until, off: rule.off, state: rule.off ? 'off' : shut(rule, now) ? 'over' : 'on', earned: has, denied: Object.keys(rule.denied).length,
      changed: rule.off || rule.until !== null || rule.need !== t.need || Boolean(t.dated && rule.before !== OG_BEFORE),
    };
  });
}
function time(value, what) {
  if (value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw problem(400, `${what}: wybierz datę i godzinę w kalendarzu.`);
  return Math.round(n);
}
/**
 * What a title asks for, from the panel: { before? (OG), need?, until? (ms | null – no end), off?, keep? } or { reset: true }
 * (as the code has it). keep (true unless it is false): who has earned it so far keeps it, whatever the new rule says.
 * dry: only what would happen. → { row, before (how many had it), after, lost }
 */
function setRule(id, body = {}, { now = Date.now(), dry = false } = {}) {
  const t = TITLE.get(id);
  if (!t) throw problem(404, 'Nie ma takiego tytułu do zdobycia.');
  settle(now);
  const was = ruleOf(id);
  const next = body.reset === true ? { need: t.need, ...(t.dated && { before: OG_BEFORE }), until: null, off: false } : { need: was.need, ...(t.dated && { before: was.before }), until: was.until, off: was.off };
  if (body.reset !== true) {
    if (body.need !== undefined && t.unit) {
      const n = Number(body.need);
      if (!Number.isInteger(n) || n < 1 || n > t.max) throw problem(400, `${codes.NAMES.title[id]}: liczba od 1 do ${t.max.toLocaleString('pl-PL')}.`);
      next.need = n;
    }
    if (body.before !== undefined && t.dated) {
      const before = time(body.before, 'Zalogowani przed');
      if (!before) throw problem(400, 'Wybierz dzień, przed którym trzeba się zalogować.');
      if (before > now + MAX_AHEAD_MS) throw problem(400, 'Ta data jest za daleko.');
      next.before = before;
    }
    if (body.until !== undefined) {
      const until = time(body.until, 'Do kiedy można go zdobyć');
      if (until !== null && until <= now && until !== was.until) throw problem(400, 'Do kiedy: wybierz datę w przyszłości. Żeby zakończyć od razu, wyłącz zdobywanie.');
      if (until !== null && until > now + MAX_AHEAD_MS) throw problem(400, 'Ta data jest za daleko.');
      next.until = until;
    }
    if (body.off !== undefined) next.off = body.off === true;
  }
  const had = holders(id, now).map((h) => h.mc);
  const rule = { ...next, kept: {}, denied: was.denied, settled: next.until !== null && next.until === was.until ? was.settled : null };
  const lost = had.filter((mc) => !earned(t, mc, rule, now));
  const keep = body.keep !== false;
  // (an account the old rule does not know – e.g. of a title that was over – may have earned it by the new one)
  const after = new Set([...(keep ? had : []), ...accounts().filter((mc) => earned(t, mc, rule, now))]).size;
  if (!dry) {
    const own = ownRule(id);
    const written = { ...(next.need !== t.need && { need: next.need }), ...(t.dated && next.before !== OG_BEFORE && { before: next.before }), ...(next.until !== null && { until: next.until }), ...(next.off && { off: true }), ...(rule.settled && { settled: rule.settled }) };
    const keepers = keep ? Object.fromEntries(lost.map((mc) => [mc, was.kept[mc] ?? now])) : {};
    for (const k of Object.keys(own)) delete own[k];
    Object.assign(own, written, Object.keys(keepers).length && { kept: keepers }, Object.keys(was.denied).length && { denied: was.denied });
    if (!Object.keys(own).length) delete store.shop(true).titleRules[id];
    store.saveShop();
    kept.clear();
  }
  return { row: rows(now).find((r) => r.id === id), had: had.length, after, lost: keep ? 0 : lost.length, kept: keep ? lost.length : 0 };
}
/** „Zabierz”: the account loses a title it earned and does not earn it again (allow: it may again). → was anything changed? */
function deny(id, mc, { allow = false, now = Date.now() } = {}) {
  if (!TITLE.has(id)) return false;
  const rule = ruleOf(id);
  if (allow ? !Object.hasOwn(rule.denied, mc) : !earned(TITLE.get(id), mc, rule, now)) return false;
  const own = ownRule(id);
  own.denied = { ...rule.denied };
  if (allow) delete own.denied[mc];
  else own.denied[mc] = now;
  if (!Object.keys(own.denied).length) delete own.denied;
  store.saveShop();
  forget(mc);
  return true;
}

module.exports = {
  publicHow, EARNED, OWNER, OG_BEFORE, progress, forget, ruleOf, rows, holders, setRule, deny, day };
