'use strict';

/**
 * „Wydarzenia” (the owner, 31 December: „te wydarzenia … że na tych wydarzeniach np. randomowo, że zagraj 30 min, a dostaniesz 100
 * młotków, albo że jest nowy sezon, że wystartował … i żeby nagrody nie były takie duże wtedy”) – what is going on now and what it gives:
 *
 *   random missions   the website draws them by itself: `perWeek` a week, each on another day, starting at a random moment between
 *                     14:00 and 19:00 Polish time and lasting to 23:59 of that day. „Zagraj N minut” → a few młotki and / or XP of the
 *                     season, or „Podwójne XP sezonu” for a few hours of an evening. The plan of this week and of the next one is
 *                     drawn ahead (plan) and shown in the panel only: players hear of a mission the moment it starts.
 *   the owner's own   /admin → „Discord” → „Wydarzenia”: a title, a text, from – until, and when they like „zagraj N minut → młotki”.
 *
 * Small on purpose, in code: MAX_REWARD młotków for one mission, WEEK_MAX for all missions of one week together (so also for one
 * account). One thing with a reward at a time, never two; a random one gives way to the owner's.
 *
 * Minutes are counted like the season's (seasons.js play): the launcher says „N minutes” every five minutes while a game runs
 * (POST season/play, the community session – the account's own Microsoft sign-in is behind it), and what counts is at most what really
 * passed by the WEBSITE's clock since the account's last word, and only after the mission began. The reward comes by itself, once per
 * Minecraft account per mission: written in the same save as the wallet, under the key `event:<id>:<mc>` (shop.prize), with the wallet
 * line `why: 'event'`. The launcher shows it as „Prezent dla Ciebie!” (forAccount – the shape of drops.js), within seconds when it
 * waits with the chat's question (lastFor, chat.nudge). A launcher before NEEDS says no minutes: nothing is drawn until that one is published.
 *
 * Kept in the shop's data, next to the wallets it writes to – one file, one save:
 *   store.shop().events = {
 *     settings { on, perWeek, plays { 20 | 30 | 45 | 60: { on, hammers, xp } }, double { on, hours } },
 *     weeks { '<its Monday>': ms (when its missions were drawn) },
 *     list [{ id (10 hex), source: 'random' | 'owner', kind: 'play' | 'double' | 'info', from, until, minutes?, hammers?, xp?, ping,
 *             title?, text? (the owner's), at, by, begun? (ms), said? · ended? (ms – told to the team), stopped? (ms – the owner ended it
 *             early), paidAt? (when it last gave somebody młotki),
 *             got { <mc>: { s (seconds), at (the last credit), done? (ms), h? (młotki), x? (XP) } },
 *             sum? { people, done, hammers, xp } (after KEEP_DAYS instead of got) }] }
 *
 * The launcher (2.1.2, src/main/eventnow.js; the session, X-Hammer-Session, is optional):
 *   GET event  → { now, event: { id, kind: 'play' | 'double' | 'info', title, text, from, until, minutes: n | null,
 *                  reward: { hammers?, xp?, double? } | null, me: { minutes (played so far, whole ones), done, hammers?, xp? (what it gave) } | null } | null,
 *                  next: { kind: 'season' | 'play' | 'double' | 'info', title, from } | null }
 *              me: only with a session and only when there are minutes to play. next: the owner's next event or the next season's start,
 *              never a random mission. `double: 2` – so many times the season's XP for playing. Without a session it may be kept for
 *              30 seconds. The answer of POST season/play carries `event: { id, minutes, done, need, hammers?, xp? }` while one counts.
 */

const crypto = require('node:crypto');
const store = require('./store');
const shop = require('./shop');
const seasons = require('./seasons');
const limited = require('./limited');
const giftcodes = require('./giftcodes');
const { dateText } = require('../lib/intl');

const MINUTES = Object.freeze([20, 30, 45, 60]);
const MAX_REWARD = 100; // młotki for one mission, whoever made it
const WEEK_MAX = 200; // … and for all missions of one week together
const MAX_XP = 1000; // one level of the season
const DEFAULTS = Object.freeze({
  on: true,
  perWeek: 3,
  plays: Object.freeze({ 20: Object.freeze({ on: true, hammers: 50, xp: 0 }), 30: Object.freeze({ on: true, hammers: 100, xp: 0 }), 45: Object.freeze({ on: true, hammers: 75, xp: 250 }), 60: Object.freeze({ on: true, hammers: 100, xp: 500 }) }),
  double: Object.freeze({ on: true, hours: 3 }),
});
const LIMITS = Object.freeze({ perWeek: [0, 7], hammers: [0, MAX_REWARD], xp: [0, MAX_XP], hours: [1, 5], minutes: [10, 240], title: 60, text: 300 });
const FROM_HOUR = 14;
const TO_HOUR = 19; // a random mission starts between these hours, Polish time
const DOUBLE_FROM = 17; // … and „Podwójne XP” in the evening
const STEP = 5; // minutes: it starts at 16:35, not at 16:37:12
const LEAST_MS = 4 * 3_600_000; // … and lasts at least this long
const FACTOR = 2;
const CREDIT_MAX_S = seasons.CREDIT_MAX_S;
const FIRST_MAX_S = 6 * 60; // the first word of an account: nothing says since when it plays (seasons.js)
const GRACE_MS = 6 * 60_000; // the last minutes are told up to five minutes after the end
const SLACK_S = 20; // the launcher rounds to a tenth of a minute
const KEEP_DAYS = 30; // how long each player's part of a mission is kept – then only the sums
const MAX_LIST = 400;
const MAX_COMING = 30; // the owner's events that have not started
const MAX_LENGTH_MS = 60 * 86_400_000;
const MIN_LENGTH_MS = 10 * 60_000;
const AHEAD_MS = 366 * 86_400_000;
const SHOWN_MS = 7 * 86_400_000; // how long a launcher that comes back still shows „Misja wykonana”
const NOTIFY_FROM = '2.1.1'; // the launcher with notes above the game (drops.js NOTIFY_FROM)
const NEEDS = '2.1.1'; // the first launcher that says how long one plays
const DAY = 86_400_000;
const MC = /^[0-9a-f]{32}$/;

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : null);
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const minutesText = (n) => `${n} ${plural(n, 'minutę', 'minuty', 'minut')}`;
const hammersText = (n) => `${n} ${plural(n, 'młotek', 'młotki', 'młotków')}`;
const hour = (ms) => dateText(ms, 'pl-PL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' });

// ───────────── What is kept ─────────────
const root = () => store.shop().events ?? {};
const list = () => (Array.isArray(root().list) ? root().list : []);
function all() {
  const d = store.shop(true);
  d.events ??= {};
  d.events.weeks ??= {};
  if (!Array.isArray(d.events.list)) d.events.list = [];
  return d.events;
}
const byId = (id) => list().find((e) => e.id === String(id ?? '')) ?? null;
/** The settings as they stand: what the owner set over the standard ones. */
function settings() {
  const s = root().settings ?? {};
  return {
    on: s.on ?? DEFAULTS.on, perWeek: s.perWeek ?? DEFAULTS.perWeek,
    plays: Object.fromEntries(MINUTES.map((m) => [m, { ...DEFAULTS.plays[m], ...own(s.plays, String(m)) }])),
    double: { ...DEFAULTS.double, ...s.double },
  };
}
/** The published launcher can count minutes (none published at all: a fresh server, a test – everything is on, as in shop.js). */
function waits() {
  const published = store.currentRelease()?.version;
  return Boolean(published) && shop.olderThan(published, NEEDS) ? NEEDS : null;
}

// ───────────── Days and weeks in Poland ─────────────
const utc = (day) => Date.parse(`${day}T00:00:00Z`);
const plusDays = (day, n) => new Date(utc(day) + n * DAY).toISOString().slice(0, 10);
/** The Monday of the Polish week a moment belongs to: '2026-12-28'. */
const weekOf = (ms) => {
  const day = shop.dayOf(ms);
  return plusDays(day, -((new Date(utc(day)).getUTCDay() + 6) % 7));
};
const clock = (day, h, m = 0) => limited.polishTime(`${day} ${h}:${String(m).padStart(2, '0')}`);
/** Does a season run at that moment? (also a moment that is still to come) */
const seasonAt = (ms) => {
  const n = seasons.numberAt(ms);
  return n >= 1 && seasons.stateAt(n, ms) === 'running';
};

// ───────────── Words ─────────────
/** „100 młotków i 500 XP sezonu” – what a mission gives, '' for nothing. */
const rewardText = (e) => (e.kind === 'double' ? `${FACTOR}× XP sezonu za granie` : [e.hammers ? hammersText(e.hammers) : '', e.xp ? `${e.xp} XP sezonu` : ''].filter(Boolean).join(' i '));
const titleOf = (e) => e.title || (e.kind === 'double' ? 'Podwójne XP sezonu' : `Zagraj ${minutesText(e.minutes)}`);
function textOf(e) {
  if (e.text) return e.text;
  if (e.kind === 'double') return `Do ${hour(e.until)} za granie przez Hammer Launcher dostajesz dwa razy więcej XP sezonu.`;
  if (e.kind === 'play') return `Zagraj ${minutesText(e.minutes)} przez Hammer Launcher do ${hour(e.until)} – nagroda (${rewardText(e)}) przyjdzie sama.`;
  return '';
}

// ───────────── What runs ─────────────
const hasTask = (e) => e.kind !== 'info'; // it gives something
const over = (e, now) => now >= e.until;
const runs = (e, now) => Boolean(e.begun) && !over(e, now);
const overlaps = (e, from, until) => e.from < until && from < e.until;

/** Why a random mission cannot start any more – null: it can. The season's part of it goes when no season runs. */
function cannotStart(e, now) {
  if (list().some((o) => o !== e && hasTask(o) && runs(o, now))) return 'trwało już inne wydarzenie z nagrodą';
  if (e.until - now < (e.kind === 'play' ? e.minutes * 60_000 + 30 * 60_000 : 60 * 60_000)) return 'bot był wtedy wyłączony';
  if (e.kind === 'double' && !seasonAt(now)) return 'nie trwa żaden sezon';
  if (e.kind === 'play' && !e.hammers && !seasonAt(now)) return 'nie trwa żaden sezon, a nagrodą było samo XP';
  return null;
}
/** Everything whose time has come begins; a random mission that cannot any more is dropped. → { dropped [{ event, why }] } */
function settle(now = Date.now()) {
  const dropped = [];
  for (const e of [...list()].sort((a, b) => (a.source === b.source ? a.from - b.from : a.source === 'owner' ? -1 : 1))) {
    if (e.begun || e.from > now) continue;
    const why = e.source === 'random' ? cannotStart(e, now) : over(e, now) ? 'minął, zanim bot go zaczął' : null;
    if (why) {
      const d = all();
      d.list = d.list.filter((x) => x !== e);
      dropped.push({ event: e, why });
    } else {
      e.begun = now;
      if (e.xp && !seasonAt(now)) e.xp = 0; // (said nowhere: there is nothing to add it to)
      e.got = {};
    }
    store.saveShop();
  }
  return { dropped };
}
/** What runs now: { task (it gives something) | null, info (the owner's, without a reward) [event] } */
function current(now = Date.now()) {
  settle(now);
  const on = list().filter((e) => runs(e, now));
  return { task: on.find(hasTask) ?? null, info: on.filter((e) => !hasTask(e)).sort((a, b) => a.until - b.until) };
}
/** How many times the season's XP for playing counts now: 1, or 2 while „Podwójne XP” runs (seasons.js). */
const boost = (now = Date.now()) => (list().some((e) => e.kind === 'double' && runs(e, now)) ? FACTOR : 1);

// ───────────── Playing ─────────────
/** The młotki missions of that week gave this account. */
const weekPaid = (mc, week) => list().reduce((sum, e) => sum + (weekOf(e.from) === week ? own(e.got, mc)?.h ?? 0 : 0), 0);
/** The mission whose minutes count at this moment – also right after its end, for the last ones. */
const counting = (now) => list().filter((e) => e.begun && e.minutes && now < e.until + (e.stopped ? 0 : GRACE_MS)).sort((a, b) => b.until - a.until)[0] ?? null;
const meOf = (e, rec) => ({ minutes: Math.min(e.minutes, Math.floor((rec?.s ?? 0) / 60)), done: Boolean(rec?.done), ...(rec?.h && { hammers: rec.h }), ...(rec?.x && { xp: rec.x }) });

/**
 * Minutes a launcher says were played now → what counts of them for the mission that runs; the reward when that makes it whole.
 * → { id, minutes, need, done, hammers?, xp? } | null (nothing counts now)
 */
function play(account, minutes, { plus = false, now = Date.now() } = {}) {
  const said = Number(minutes);
  if (!MC.test(String(account?.mc ?? '')) || !Number.isFinite(said) || said < 0) return null;
  settle(now);
  const e = counting(now);
  if (!e) return null;
  e.got ??= {};
  const rec = own(e.got, account.mc) ?? { s: 0, at: 0 };
  const till = Math.min(now, e.until);
  if (!rec.done) {
    const passed = Math.max(0, Math.floor((till - Math.max(rec.at, e.begun, e.from)) / 1000));
    rec.s += Math.max(0, Math.min(Math.round(said * 60), passed, rec.at ? CREDIT_MAX_S : FIRST_MAX_S));
    rec.at = now;
    e.got[account.mc] = rec;
    if (rec.s >= e.minutes * 60 - SLACK_S) reward(e, rec, account, { plus, now });
    else store.saveShopLater();
  }
  return { id: e.id, need: e.minutes, ...meOf(e, rec) };
}
/** The reward of a mission, once: the wallet and the account's part of the mission are one save. */
function reward(e, rec, account, { plus, now }) {
  const left = Math.max(0, WEEK_MAX - weekPaid(account.mc, weekOf(e.from)));
  const hammers = Math.min(e.hammers ?? 0, left, MAX_REWARD);
  if (hammers) shop.prize(`event:${e.id}:${account.mc}`, account, hammers, { note: `Misja: ${titleOf(e)}`, now, why: 'event' });
  rec.done = now;
  if (hammers) {
    rec.h = hammers;
    e.paidAt = now;
  }
  const xp = e.xp ? seasons.award(account, e.xp, { plus, now }) : 0;
  if (xp) rec.x = xp;
  store.saveShop();
  if (hammers) Promise.resolve().then(() => require('./chat').nudge([account.mc])).catch(() => null); // its launcher asks at once
}

/** What the launcher shows as „Prezent dla Ciebie!”: the missions this account has done lately – in the shape of drops.js. */
function forAccount(mc, now = Date.now(), { launcher = null } = {}) {
  const notes = Boolean(launcher) && !shop.olderThan(launcher, NOTIFY_FROM);
  const out = [];
  for (const e of list()) {
    const rec = own(e.got, mc);
    if (!rec?.done || !rec.h || now - rec.done > SHOWN_MS) continue;
    const name = `Misja: ${titleOf(e)}`.slice(0, 60);
    const part = { type: 'hammers', amount: rec.h };
    out.push({
      id: e.id, text: 'Misja wykonana – dzięki, że grasz z Hammer Launcherem!', at: rec.done, event: true,
      ...(notes && { notify: { title: 'Misja wykonana!', text: `${titleOf(e)} – masz +${[hammersText(rec.h), rec.x ? `${rec.x} XP sezonu` : ''].filter(Boolean).join(' i ')}` } }),
      ...giftcodes.resultOf({ code: '', name, parts: [part] }, { mc, parts: { hammers: { status: 'granted', amount: rec.h } } }, { already: false }),
    });
  }
  return out;
}
/** When a mission last gave this account młotki (ms | null) – chat.js puts it into the answer the launcher waits for. */
const lastFor = (mc) => list().reduce((max, e) => { const rec = own(e.got, mc); return rec?.h && rec.done > (max ?? 0) ? rec.done : max; }, null);
/**
 * When a mission last gave anybody something, by the half hour (ms | null) – for launchers that do not wait with the chat's question:
 * the public news feed carries it, and a launcher that sees another number asks for its own presents (never more than twice an hour).
 */
function newestAt() {
  const last = list().reduce((max, e) => Math.max(max, e.paidAt ?? 0), 0);
  return last ? Math.floor(last / 1_800_000) * 1_800_000 : null;
}

// ───────────── The plan of a week ─────────────
/** Młotki all missions of a week give together (one account can get so many at most). */
const weekBudget = (week, except = null) => list().reduce((sum, e) => sum + (e !== except && weekOf(e.from) === week ? e.hammers ?? 0 : 0), 0);

/** What one random mission could be, within so many młotki: [{ kind, minutes?, hammers?, xp? }] – the ones with less come first. */
function choices(s, { left, season }) {
  const plays = MINUTES.filter((m) => s.plays[m].on)
    .map((m) => ({ kind: 'play', minutes: m, hammers: s.plays[m].hammers, xp: season ? s.plays[m].xp : 0 }))
    .filter((c) => c.hammers <= left && (c.hammers || c.xp));
  return { plays, double: s.double.on && season };
}
const pick = (items, rnd) => items[Math.min(items.length - 1, Math.floor(rnd() * items.length))];

/** One mission for a day (its start between the hours) – null when the settings allow none. */
function drawOne(day, { left, later = 0, hadDouble = false, earliest = 0, rnd }) {
  const s = settings();
  const season = seasonAt(clock(day, 18));
  const least = Math.min(...MINUTES.filter((m) => s.plays[m].on && s.plays[m].hammers).map((m) => s.plays[m].hammers));
  let { plays, double } = choices(s, { left, season });
  // something is left for the other missions of the week, when that is possible
  const thrifty = Number.isFinite(least) ? plays.filter((c) => c.hammers <= left - later * least) : plays;
  if (thrifty.length) plays = thrifty;
  const kind = double && (!plays.length || (!hadDouble && rnd() < 0.34)) ? 'double' : plays.length ? 'play' : null;
  if (!kind) return null;
  const what = kind === 'double' ? { kind } : pick(plays, rnd);
  const first = Math.max(clock(day, kind === 'double' ? DOUBLE_FROM : FROM_HOUR), Math.ceil(earliest / (STEP * 60_000)) * STEP * 60_000);
  const last = clock(day, TO_HOUR);
  if (first > last) return null;
  const from = first + Math.floor(rnd() * (Math.floor((last - first) / (STEP * 60_000)) + 1)) * STEP * 60_000;
  return { ...what, from, until: kind === 'double' ? from + s.double.hours * 3_600_000 : clock(day, 23, 59) };
}
function add(e, { by = null, now }) {
  const event = { id: crypto.randomBytes(5).toString('hex'), ...e, at: now, by: by ? String(by) : null };
  all().list.push(event);
  store.saveShop();
  return event;
}
/** The random missions of a week that have not started go, new ones come. → how many it has now (still to come) */
function drawWeek(week, { now = Date.now(), rnd = Math.random } = {}) {
  const d = all();
  d.list = d.list.filter((e) => e.source !== 'random' || e.begun || weekOf(e.from) !== week);
  d.weeks[week] = now;
  const s = settings();
  const had = d.list.filter((e) => e.source === 'random' && weekOf(e.from) === week);
  const days = Array.from({ length: 7 }, (_, i) => plusDays(week, i)).filter(
    (day) => clock(day, TO_HOUR) > now + 10 * 60_000 && !had.some((e) => shop.dayOf(e.from) === day) && !d.list.some((e) => e.source === 'owner' && hasTask(e) && overlaps(e, clock(day, FROM_HOUR), clock(day, 23, 59))),
  );
  const wanted = s.on ? Math.min(days.length, Math.max(0, s.perWeek - had.length), Math.ceil((s.perWeek * days.length) / 7)) : 0;
  const chosen = [...days].map((day) => [rnd(), day]).sort((a, b) => a[0] - b[0]).slice(0, wanted).map(([, day]) => day).sort();
  let hadDouble = had.some((e) => e.kind === 'double');
  let made = 0;
  chosen.forEach((day, i) => {
    const one = drawOne(day, { left: WEEK_MAX - weekBudget(week), later: chosen.length - 1 - i, hadDouble, earliest: now + 10 * 60_000, rnd });
    if (!one) return;
    hadDouble ||= one.kind === 'double';
    add({ source: 'random', ping: true, ...one }, { now });
    made += 1;
  });
  store.saveShop();
  return made;
}
/** This week and the next one have their missions (once each); weeks long gone are forgotten. → the weeks drawn now */
function plan({ now = Date.now(), rnd = Math.random } = {}) {
  if (waits()) return [];
  const drawn = [];
  const week = weekOf(now);
  for (const w of [week, plusDays(week, 7)]) {
    if (own(root().weeks, w)) continue;
    drawWeek(w, { now, rnd });
    drawn.push(w);
  }
  for (const w of Object.keys(root().weeks ?? {})) if (w < plusDays(week, -28)) delete all().weeks[w];
  return drawn;
}

/** Long finished missions keep their sums only – not who played – and the wallet's keys of their prizes go with them. */
const sumsOf = (e) => e.sum ?? Object.values(e.got ?? {}).reduce((s, r) => ({ people: s.people + 1, done: s.done + (r.done ? 1 : 0), hammers: s.hammers + (r.h ?? 0), xp: s.xp + (r.x ?? 0) }), { people: 0, done: 0, hammers: 0, xp: 0 });
function tidy(now) {
  let changed = false;
  for (const e of list()) {
    if (e.sum || !e.begun || now - e.until < KEEP_DAYS * DAY) continue;
    e.sum = sumsOf(e);
    const prizes = store.shop(true).prizes ?? {};
    for (const mc of Object.keys(e.got ?? {})) delete prizes[`event:${e.id}:${mc}`];
    delete e.got;
    changed = true;
  }
  if (list().length > MAX_LIST) {
    const old = list().filter((e) => e.sum).sort((a, b) => a.until - b.until).slice(0, list().length - MAX_LIST);
    all().list = list().filter((e) => !old.includes(e));
    changed ||= old.length > 0;
  }
  if (changed) store.saveShop();
}

/**
 * Once a minute (src/features/events.js): plans are drawn, what is due begins, what is over is closed.
 * → { started [event], ended [event], dropped [{ event, why }] } – each event once
 */
function tick({ now = Date.now(), rnd = Math.random } = {}) {
  plan({ now, rnd });
  const { dropped } = settle(now);
  const started = list().filter((e) => e.begun && !e.said && !over(e, now));
  const ended = list().filter((e) => e.begun && !e.ended && now >= e.until + (e.stopped ? 0 : GRACE_MS));
  for (const e of started) e.said = now;
  for (const e of ended) Object.assign(e, { said: e.said ?? now, ended: now });
  if (started.length || ended.length) store.saveShop();
  tidy(now);
  return { started, ended, dropped };
}

// ───────────── What players see ─────────────
/** An event as everybody may see it. */
const publicEvent = (e) => ({
  id: e.id, kind: e.kind, title: titleOf(e), text: textOf(e), from: e.from, until: e.until, minutes: e.minutes ?? null,
  reward: e.kind === 'double' ? { double: FACTOR } : e.hammers || e.xp ? { ...(e.hammers && { hammers: e.hammers }), ...(e.xp && { xp: e.xp }) } : null,
});
/** What comes and may be known: the owner's events and the next season – never a random mission. The soonest first. */
function coming(now = Date.now(), { days = 60 } = {}) {
  const until = now + days * DAY;
  const next = seasons.season(seasons.numberAt(now) + 1);
  return [
    ...list().filter((e) => e.source === 'owner' && !e.begun && e.from > now && e.from <= until).map((e) => ({ ...publicEvent(e), ping: Boolean(e.ping) })),
    ...(next.from > now && next.from <= until ? [{ id: `season-${next.n}`, kind: 'season', title: `Sezon ${next.n} · ${next.name}`, n: next.n, from: next.from, until: next.until }] : []),
  ].sort((a, b) => a.from - b.from);
}
/** GET event – account: { mc, name } | null */
function stateFor(account, now = Date.now()) {
  const { task, info } = current(now);
  const e = task ?? info[0] ?? null;
  const [next] = coming(now);
  return {
    now,
    event: e ? { ...publicEvent(e), me: account && e.minutes ? meOf(e, own(e.got, account.mc)) : null } : null,
    next: next ? { kind: next.kind, title: next.title, from: next.from } : null,
  };
}
/** The launcher's call. who(req): the account of its session | null; session(req): it sent one at all. */
function api(req, res, method, { send, fail, limited: tooMany, who, session }) {
  if (method !== 'GET') return fail(res, 405, 'Niedozwolona metoda');
  if (tooMany(req, 'launcher-event', 240)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.'); // (many players share one address)
  const account = who(req);
  if (!account && session(req)) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  return send(res, 200, stateFor(account), { 'cache-control': account ? 'no-store' : 'public, max-age=30' });
}

// ───────────── The owner's side (/admin → „Discord” → „Wydarzenia” – src/web/eventsadmin.js) ─────────────
const whole = (value, [min, max], what) => {
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < min || n > max) throw problem(400, `${what}: liczba od ${min} do ${max}.`);
  return n;
};
/** The switch and the numbers of the random missions; what is left out stays. The plan is drawn anew when it changes. → settings */
function setSettings(body = {}, { now = Date.now(), rnd = Math.random } = {}) {
  const b = Object(body);
  const before = settings();
  const s = structuredClone(before);
  if (b.on !== undefined) s.on = b.on === true;
  if (b.perWeek !== undefined) s.perWeek = whole(b.perWeek, LIMITS.perWeek, 'Ile misji w tygodniu');
  for (const m of MINUTES) {
    const row = own(Object(b.plays), String(m));
    if (!row) continue;
    if (row.on !== undefined) s.plays[m].on = row.on === true;
    if (row.hammers !== undefined) s.plays[m].hammers = whole(row.hammers, LIMITS.hammers, `Młotki za ${m} minut`);
    if (row.xp !== undefined) s.plays[m].xp = whole(row.xp, LIMITS.xp, `XP za ${m} minut`);
    if (s.plays[m].on && !s.plays[m].hammers && !s.plays[m].xp) throw problem(400, `„Zagraj ${m} minut”: wpisz młotki albo XP – albo wyłącz tę misję.`);
  }
  if (b.double !== undefined) {
    if (Object(b.double).on !== undefined) s.double.on = b.double.on === true;
    if (Object(b.double).hours !== undefined) s.double.hours = whole(b.double.hours, LIMITS.hours, 'Ile godzin trwa podwójne XP');
  }
  if (s.on && s.perWeek && !s.double.on && !MINUTES.some((m) => s.plays[m].on)) throw problem(400, 'Zostaw włączony choć jeden rodzaj misji – albo wyłącz losowe misje.');
  if (JSON.stringify(s) === JSON.stringify(before)) return s;
  all().settings = s;
  store.saveShop();
  // what was drawn with the old numbers and has not started is drawn again
  if (!waits()) for (const w of Object.keys(root().weeks ?? {})) if (w >= weekOf(now)) drawWeek(w, { now, rnd });
  plan({ now, rnd });
  return s;
}

/** „Zrób nową losową teraz”: it starts this very moment; the one planned for later today gives way. → the event */
function randomNow({ by = null, now = Date.now(), rnd = Math.random } = {}) {
  const { task } = current(now);
  if (task) throw problem(409, `Trwa już „${titleOf(task)}” (do ${hour(task.until)}) – misja może być tylko jedna naraz. Zakończ tamtą albo poczekaj.`);
  const day = shop.dayOf(now);
  const d = all();
  d.list = d.list.filter((e) => e.source !== 'random' || e.begun || shop.dayOf(e.from) !== day);
  const owners = d.list.find((e) => e.source === 'owner' && !e.begun && hasTask(e) && overlaps(e, now, Math.max(clock(day, 23, 59), now + LEAST_MS)));
  if (owners) throw problem(409, `Dziś o ${hour(owners.from)} zaczyna się Twoje „${titleOf(owners)}” z nagrodą – dwie misje naraz nie mogą trwać.`);
  const left = WEEK_MAX - weekBudget(weekOf(now));
  const s = settings();
  const { plays, double } = choices(s, { left, season: seasonAt(now) });
  const kind = double && (!plays.length || rnd() < 0.34) ? 'double' : plays.length ? 'play' : null;
  if (!kind) throw problem(409, left < MAX_REWARD ? `Misje tego tygodnia dają już razem ${WEEK_MAX - left} młotków, a najwięcej może być ${WEEK_MAX}. Usuń którąś zaplanowaną albo poczekaj do poniedziałku.` : 'Żaden rodzaj misji nie jest teraz włączony – zaznacz choć jeden w ustawieniach.');
  const what = kind === 'double' ? { kind, until: now + s.double.hours * 3_600_000 } : { ...pick(plays, rnd), until: Math.max(clock(day, 23, 59), now + LEAST_MS) };
  const event = add({ source: 'random', ping: true, ...what, from: now }, { by, now });
  settle(now);
  return event;
}

/** The owner's form, checked. before: the event as it stands (when it is being changed). */
function clean(body, { before = null, now }) {
  const b = Object(body);
  const pickOf = (key, fallback) => (b[key] === undefined ? fallback : b[key]);
  const moment = (value, what) => {
    const n = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n <= 0) throw problem(400, `${what}: wybierz dzień i godzinę.`);
    return Math.floor(n / 60_000) * 60_000;
  };
  const title = line(pickOf('title', before?.title), LIMITS.title + 1);
  if (!title) throw problem(400, 'Nazwij wydarzenie – tę nazwę zobaczą gracze.');
  if (title.length > LIMITS.title) throw problem(400, `Nazwa: najwyżej ${LIMITS.title} znaków.`);
  const text = line(pickOf('text', before?.text), LIMITS.text + 1);
  if (text.length > LIMITS.text) throw problem(400, `Opis: najwyżej ${LIMITS.text} znaków.`);
  let from = before?.begun ? before.from : moment(pickOf('from', before?.from ?? now), 'Start');
  const until = moment(pickOf('until', before?.until), 'Koniec');
  if (!before?.begun && from < now) from = now; // („od zaraz”)
  if (until <= now) throw problem(400, 'Koniec wydarzenia musi być w przyszłości.');
  if (until - from < MIN_LENGTH_MS) throw problem(400, 'Wydarzenie musi trwać co najmniej 10 minut.');
  if (until - from > MAX_LENGTH_MS) throw problem(400, 'Wydarzenie może trwać najwyżej 60 dni.');
  if (from > now + AHEAD_MS) throw problem(400, 'Wydarzenie można zaplanować najdalej na rok do przodu.');
  const minutes = pickOf('minutes', before?.minutes ?? null);
  if (minutes === null || minutes === '' || minutes === 0) return { kind: 'info', title, text, from, until };
  const m = whole(minutes, LIMITS.minutes, 'Ile minut trzeba zagrać');
  const hammers = whole(pickOf('hammers', before?.hammers ?? 0) || 0, LIMITS.hammers, 'Nagroda w młotkach');
  const xp = whole(pickOf('xp', before?.xp ?? 0) || 0, LIMITS.xp, 'Nagroda w XP sezonu');
  if (!hammers && !xp) throw problem(400, 'Wpisz, co gracz dostaje za granie: młotki albo XP sezonu.');
  if (!hammers && !seasonAt(from)) throw problem(400, 'Wtedy nie trwa żaden sezon, więc samo XP nic by nie dało – dodaj młotki.');
  if (until - from < m * 60_000 + 10 * 60_000) throw problem(400, `Wydarzenie jest za krótkie, żeby zagrać ${minutesText(m)} – daj mu więcej czasu.`);
  return { kind: 'play', title, text, from, until, minutes: m, hammers, xp };
}
/** A new thing with a reward fits: no other one runs then (a random one that has not started gives way), and the week's limit holds. */
function makeRoom(e, { before = null }) {
  if (!hasTask(e)) return;
  const others = list().filter((o) => o !== before && hasTask(o) && !o.ended && overlaps(o, e.from, e.until));
  const kept = others.find((o) => o.source === 'owner' || o.begun);
  if (kept) throw problem(409, `W tym czasie trwa już „${titleOf(kept)}” (do ${limited.moment(kept.until)}) – z nagrodą może być tylko jedno wydarzenie naraz.`);
  const week = weekOf(e.from);
  const taken = weekBudget(week, before) - others.reduce((sum, o) => sum + (weekOf(o.from) === week ? o.hammers ?? 0 : 0), 0);
  if (taken + e.hammers > WEEK_MAX) throw problem(409, `W tym tygodniu misje dają już razem ${hammersText(taken)}, a najwięcej może być ${WEEK_MAX} – daj tu najwyżej ${Math.max(0, WEEK_MAX - taken)} albo usuń którąś z zaplanowanych.`);
  const d = all();
  d.list = d.list.filter((o) => !others.includes(o));
}
function create(body, { by = null, now = Date.now() } = {}) {
  if (list().filter((e) => e.source === 'owner' && !e.begun).length >= MAX_COMING) throw problem(409, `Zaplanowanych wydarzeń może być najwyżej ${MAX_COMING}.`);
  const e = clean(body, { now });
  makeRoom(e, {});
  const event = add({ source: 'owner', ping: Object(body).ping !== false, ...e }, { by, now });
  settle(now);
  return event;
}
/** Changes: the owner's own (what runs keeps its start, its minutes and its reward), or the hour of a planned random one ({ from }). */
function edit(id, body, { now = Date.now() } = {}) {
  const e = byId(id);
  if (!e) throw problem(404, 'Nie ma takiego wydarzenia – odśwież stronę.');
  if (over(e, now)) throw problem(409, 'To wydarzenie już się skończyło.');
  if (e.source === 'random') {
    if (e.begun) throw problem(409, 'Ta misja już trwa – możesz ją tylko zakończyć.');
    const from = Math.floor(Number(Object(body).from) / 60_000) * 60_000;
    if (!Number.isFinite(from) || from <= now) throw problem(400, 'Wybierz godzinę w przyszłości.');
    const day = shop.dayOf(from);
    const until = e.kind === 'double' ? from + (e.until - e.from) : clock(day, 23, 59);
    if (e.kind !== 'double' && until - from < LEAST_MS - 60_000) throw problem(400, 'Misja trwa do 23:59 i musi mieć co najmniej 4 godziny – wybierz godzinę do 20:00.');
    if (list().some((o) => o !== e && o.source === 'random' && shop.dayOf(o.from) === day)) throw problem(409, 'Tego dnia jest już inna misja – wybierz inny dzień.');
    const other = list().find((o) => o !== e && hasTask(o) && !o.ended && overlaps(o, from, until));
    if (other) throw problem(409, `W tym czasie trwa „${titleOf(other)}” z nagrodą – misja może być tylko jedna naraz.`);
    if (weekBudget(weekOf(from), e) + (e.hammers ?? 0) > WEEK_MAX) throw problem(409, `W tamtym tygodniu misje dawałyby razem więcej niż ${WEEK_MAX} młotków.`);
    Object.assign(e, { from, until });
  } else {
    const next = clean(e.begun ? { ...Object(body), from: undefined, minutes: undefined, hammers: undefined, xp: undefined } : body, { before: e, now });
    if (next.minutes !== e.minutes || next.hammers !== e.hammers || next.from !== e.from || next.until !== e.until) makeRoom(next, { before: e });
    for (const k of ['minutes', 'hammers', 'xp']) delete e[k];
    Object.assign(e, next, Object(body).ping !== undefined && { ping: body.ping === true });
  }
  store.saveShop();
  return e;
}
/** „Usuń” – what has not started is gone; „Zakończ teraz” – what runs ends this moment (who has done it keeps the reward). → { event, stopped } */
function remove(id, { now = Date.now() } = {}) {
  const e = byId(id);
  if (!e) throw problem(404, 'Nie ma takiego wydarzenia – odśwież stronę.');
  if (e.begun) {
    if (over(e, now)) throw problem(409, 'To wydarzenie już się skończyło.');
    Object.assign(e, { until: now, stopped: now });
  } else {
    const d = all();
    d.list = d.list.filter((x) => x !== e);
  }
  store.saveShop();
  return { event: e, stopped: Boolean(e.begun) };
}
/** One event as the panel lists it. */
const row = (e, now = Date.now()) => ({
  ...publicEvent(e), source: e.source, ping: Boolean(e.ping), hammers: e.hammers ?? 0, xp: e.xp ?? 0, rewardText: hasTask(e) ? rewardText(e) : '', by: e.by ?? null,
  state: over(e, now) ? 'over' : e.begun ? 'running' : 'coming', stopped: Boolean(e.stopped), people: sumsOf(e).people, done: sumsOf(e).done, given: sumsOf(e).hammers, week: weekOf(e.from),
});
const history = (now = Date.now()) => list().filter((e) => e.begun && over(e, now)).sort((a, b) => b.until - a.until).map((e) => row(e, now));

module.exports = {
  MINUTES, MAX_REWARD, WEEK_MAX, MAX_XP, DEFAULTS, LIMITS, FACTOR, NEEDS, KEEP_DAYS, FROM_HOUR, TO_HOUR,
  settings, waits, weekOf, weekBudget, list, byId, hasTask, titleOf, textOf, rewardText, hammersText, minutesText, sumsOf,
  current, boost, play, forAccount, lastFor, newestAt, plan, drawWeek, tick, settle, coming, publicEvent, stateFor, api,
  setSettings, randomNow, create, edit, remove, row, history,
};
