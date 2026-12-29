'use strict';

/**
 * XP of „Sezon” – what a level costs and what gives XP (the owner, 29 December: „bardziej preferuję system XP … za granie 10 min
 * masz ileś XP, za 20, za 30 i ostatnie 60 min … te 4 możesz zdobyć tylko raz na dzień … jest też XP kontynualny, że co 30 min
 * grania … zakupy przez młotki w sklepie dają trochę XP, i jak kupisz Hammer+ lub jakąś ofertę … umiarkowanie … da się go skończyć
 * w 12 dni … z Hammer+ dostajesz 10% więcej XP”). Only numbers and arithmetic; who has how much is in seasons.js.
 *
 *   rules = { level     XP of one level (30 of them)
 *             daily     [XP for 10, 20, 30 and 60 minutes of play in one Polish day] – each once a day (DAILY_MINUTES)
 *             each      XP for every EVERY minutes of play, all day long; what is left of them goes on the next day
 *             hours     how much play of one day counts (nobody has to leave the game on for the night)
 *             hammers   XP for 100 młotków paid in the Sklep (a thing, a present, przekuwanie)
 *             zloty     XP for 1 zł paid (Hammer+, an offer, a month of a subscription, a pack of młotki)
 *             shopMax   the most XP purchases give one account in one season – a season is played, not bought
 *             plus      per cent more of all of it while Hammer+ runs }
 *
 * As they stand: 90 minutes a day are 200 + 250 + 300 + 550 + 3 × 400 = 2500 XP, so 30 levels of 1000 XP take 12 days (11 with
 * Hammer+). test/seasons.test.js holds that sentence.
 */

const LEVELS = 30;
const DAILY_MINUTES = Object.freeze([10, 20, 30, 60]);
const EVERY = 30; // minutes
const RULES = Object.freeze({ level: 1000, daily: Object.freeze([200, 250, 300, 550]), each: 400, hours: 8, hammers: 50, zloty: 50, shopMax: 5000, plus: 10 });
/** What the panel may set: [least, most]. */
const LIMITS = Object.freeze({ level: [100, 20_000], daily: [0, 10_000], each: [0, 10_000], hours: [1, 24], hammers: [0, 1000], zloty: [0, 1000], shopMax: [0, 100_000], plus: [0, 100] });
const NAMES = Object.freeze({ level: 'XP na poziom', each: `XP za każde ${EVERY} minut`, hours: 'Godziny gry, które liczą się w jeden dzień', hammers: 'XP za 100 młotków', zloty: 'XP za 1 zł', shopMax: 'Najwięcej XP z zakupów w sezonie', plus: 'Hammer+ – ile % więcej' });

const problem = (message) => Object.assign(new Error(message), { status: 400 });

/** Rules as they are kept: what a season has of its own over the standard ones. */
const rulesOf = (kept) => ({ ...RULES, ...(kept ?? {}), daily: [...(kept?.daily ?? RULES.daily)] });

/** The panel's fields, checked – what is left out stays as `before` has it. */
function clean(raw, before = RULES) {
  const whole = (value, [min, max], what) => {
    const v = Number(value);
    if (value === '' || value === null || !Number.isInteger(v) || v < min || v > max) throw problem(`${what}: liczba od ${min} do ${max}.`);
    return v;
  };
  const out = rulesOf(before);
  if (raw === undefined || raw === null) return out;
  if (typeof raw !== 'object') throw problem('XP sezonu: nieprawidłowe liczby.');
  for (const key of Object.keys(NAMES)) if (raw[key] !== undefined) out[key] = whole(raw[key], LIMITS[key], NAMES[key]);
  if (raw.daily !== undefined) {
    if (!Array.isArray(raw.daily) || raw.daily.length !== DAILY_MINUTES.length) throw problem('XP za granie raz dziennie: cztery liczby.');
    out.daily = raw.daily.map((v, i) => whole(v, LIMITS.daily, `XP za ${DAILY_MINUTES[i]} minut dziennie`));
  }
  if (!out.each && !out.daily.some(Boolean)) throw problem('Samo granie musi dawać XP – inaczej nikt nie wbije sezonu.');
  return out;
}

/** So many XP with what Hammer+ adds. */
const withPlus = (rules, xp, plus) => (plus ? Math.round((xp * (100 + rules.plus)) / 100) : xp);
const total = (rules) => rules.level * LEVELS;

/**
 * Play of one day goes from `before` to `before + seconds`; `rest`: seconds gone of the EVERY minutes. taken: the minutes of
 * DAILY_MINUTES that gave their XP today. → { gains [{ why: 'daily' | 'every', minutes, xp }], rest, taken }
 */
function played(rules, { before, seconds, rest = 0, taken = [] }) {
  const gains = [];
  const now = [...taken];
  DAILY_MINUTES.forEach((minutes, i) => {
    if (now.includes(minutes) || before + seconds < minutes * 60) return;
    now.push(minutes);
    if (rules.daily[i]) gains.push({ why: 'daily', minutes, xp: rules.daily[i] });
  });
  let left = rest + seconds;
  while (left >= EVERY * 60) {
    left -= EVERY * 60;
    if (rules.each) gains.push({ why: 'every', minutes: EVERY, xp: rules.each });
  }
  return { gains, rest: left, taken: now };
}

/** XP for a purchase: paid with młotki, or with money (grosze). */
const bought = (rules, { hammers = 0, grosze = 0 }) => Math.floor((Math.max(0, hammers) * rules.hammers) / 100) + Math.floor((Math.max(0, grosze) * rules.zloty) / 100);

/** How many days the 30 levels take with so many minutes a day (Infinity: never) – played through day by day. */
function daysAt(rules, minutes, { plus = false, most = 400 } = {}) {
  const seconds = Math.min(minutes, rules.hours * 60) * 60;
  let [xp, rest] = [0, 0];
  for (let day = 1; day <= most; day += 1) {
    const got = played(rules, { before: 0, seconds, rest });
    rest = got.rest;
    xp += got.gains.reduce((sum, g) => sum + withPlus(rules, g.xp, plus), 0);
    if (xp >= total(rules)) return day;
  }
  return Infinity;
}

/** What the launcher is told: the numbers without Hammer+. */
const publicRules = (rules) => ({
  level: rules.level, daily: DAILY_MINUTES.map((minutes, i) => ({ minutes, xp: rules.daily[i] })), every: { minutes: EVERY, xp: rules.each }, dayMinutes: rules.hours * 60,
  hammers: rules.hammers, zloty: rules.zloty, shopMax: rules.shopMax, plus: rules.plus,
});

module.exports = { LEVELS, DAILY_MINUTES, EVERY, RULES, LIMITS, rulesOf, clean, withPlus, total, played, bought, daysAt, publicRules };
