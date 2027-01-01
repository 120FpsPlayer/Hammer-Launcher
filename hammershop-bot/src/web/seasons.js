'use strict';

/**
 * „Sezon” – a season every month (the owner, 27 December: „sezon co miesiąc: 30 poziomów, wbijasz je samym graniem …
 * każdy dostaje za darmo trochę młotków i kilka rzeczy … z Hammer+ jest złota ścieżka: nagroda na każdym poziomie, a na końcu
 * coś, czego nie da się kupić … co wbijesz, zostaje na zawsze”, and: „jak się skończy ten miesiąc, to idą nowe 30
 * poziomów … te rzeczy … nie można już dostać”).
 *
 * One season = one calendar month in Polish time unless the owner says otherwise; Sezon 1 is January 2027. When a season runs is
 * the owner's (28 December: „to ja decyduję, od i do którego battle pass jest czynny”): `from` and `until` of any season that is
 * not over, in /admin → „Sezony” → „Daty”. What nobody set follows by itself (fromOf / untilOf): a season starts with its month
 * or when the one before it ends, and ends with a month – at least MIN_DAYS after its start – or when the next one is set to
 * start. So moving one moves the ones after it; between two set dates there may be days with no season at all. 30 levels, two paths filled by the same play:
 * the free one (some levels have a reward) and the golden one (a reward on every level – to be taken while Hammer+ runs or with
 * this season's battle pass, bought for młotki or in an offer: src/web/battlepass.js; who gets either later takes every golden level
 * reached so far). Both are a click in the launcher („Odbierz”); what
 * was reached and not taken is handed out by itself when the month is over (finish).
 *
 * Levels are made of XP (src/web/seasonxp.js – the numbers, one set for every season unless the owner changes one's in the panel):
 * four times once a day for 10, 20, 30 and 60 minutes of play, again for every 30 minutes, a little for what is bought in the
 * Sklep (bought() – never more than shopMax a season), and more of it all while Hammer+ runs.
 *
 * Play is counted by the WEBSITE's clock: the launcher says „N minutes” every five minutes while a game runs, and what counts is
 * min(what it said, what really passed since this account's last call, CREDIT_MAX_S) – at most `hours` of play a Polish day. So
 * the client's word alone never makes a level, let alone młotki.
 *
 * A level has two places, the free one and the golden one, with up to PER_PLACE rewards on each (the owner, 29 December: „ty dodajesz
 * tylko 1 rzecz do darmowego i 1 do Hammer+ …, a w admin panelu zrób, że mogę dodać drugą rzecz i nawet trzecią”). Everything here in
 * the code – READY, automatic – puts one at most; the second and the third only the owner adds. A click takes all of a place.
 *
 * What a season gives:
 *   { type: 'hammers', amount }          młotki 🔨 into the wallet
 *   { type: 'thing', key }               a look: one of the season's own things (src/web/seasonthings.js – each in one season
 *                                        only) or an ordinary thing of the Sklep
 *   { type: 'item', key 'item/<id>', name }  an item on a code made for it (a cape from a picture, a skin – src/web/codes.js)
 * A thing taken is the account's for good – `owned` in its wallet, so it counts wherever a bought thing counts
 * (codes.ownedBy). The season's own things come from nowhere else: every other way asks seasonthings.seasonOf and refuses.
 * After its month the owner may put one into the Sklep by hand (setShelf in shop.js – „OG”).
 *
 * Sezon 1–3 are ready below (READY). A coming month can be made or changed in /admin → „Sezony” (seasonsadmin.js); a month
 * nobody made gets one by itself – „Sezon <n>”, młotki on both paths – and the team hears about it seven days before
 * (tick, from src/features/seasonpass.js). Every past season stays: its 30 levels and how many people took each reward.
 *
 * Kept in the shop's data, next to the wallets it writes to – one file, one save:
 *   store.shop().seasons = {
 *     list { <n>: { name, line, theme, colors [a, b], xp (the rules), levels [[free [reward], golden [reward]] × 30], at, by,
 *            from? · until? (ms: set by the owner; written down for good when the season begins / ends), begun? (ms), told? (its start is on the log channel), ended? (ms – everything handed out), got { 'f5' | 'p5': how many took it },
 *            auto? (nobody made it), people? · reached? [31] (written at the end) } },
 *     players { <n>: { <mc>: { nick, x (XP), s (seconds of play that counted), d (the Polish day), t (seconds on that day), b [the
 *            day's minutes that gave their XP], y (XP on that day), r (seconds gone of the next 30 minutes), m (XP from purchases),
 *            z [[at, xp, why, minutes?]] (the last gains), at (the last credit), p (Hammer+ ran then), f [free levels taken],
 *            g [golden levels taken], h? { 'f5' | 'p5': [which rewards of the place it has] } (one of them could not be given yet), end? [rewards given at the end] } } },
 *     warned { <n>: ms } }
 *   A season that begins is copied into `list` whole: a later change of the code never changes a month that runs or is over.
 *
 * The launcher's API (header X-Hammer-Session – the community session):
 *   GET  season        → { now, season | null (before Sezon 1), next { n, name, from } | null, me | null (no session), last? }
 *          season { n, name, line, theme, colors, from, until, xp (seasonxp.publicRules), pass (battlepass.quote:
 *            { price, full?, percent?, until? } | null – not sold), levels [{ level, free [reward], plus [reward] }] }
 *          me { level, xp (into the level), need (what is missing to the next one), total, today (XP made today), minutes (of play
 *               that counted today), daily [{ minutes, xp, done }], every { minutes, xp, left (minutes to the next; null: the day is
 *               full) }, shop { got, max }, gains [{ at, xp, why: 'daily' | 'every' | 'hammers' | 'money' | 'event' (a mission), minutes? }], bonus (per
 *               cent more now), times? (2 while „Podwójne XP” runs – already in the numbers), plus (the golden path is open – by Hammer+ or
 *               by the pass: a launcher from before the pass knows only this), hammerPlus, pass (this season's battle pass is theirs), claimed { free [level], plus [level] }, waiting (rewards to take now), locked (golden ones
 *               reached that wait for Hammer+ or the pass) } – every XP in it is what this account really gets, Hammer+ included
 *          last { n, name, level, got [reward] } – what the season before handed out by itself (shown for LAST_DAYS days)
 *   POST season/play   { minutes } → { me, event? (the mission these minutes count for – src/web/events.js) }
 *   POST season/claim  { level, path: 'free' | 'plus' } | { all: true } → { got [reward], me, hammers, failed? [{ name, reason }] }
 *   POST season/pass   { price (the one the player saw) } → { bought { n, name, price, support?, season? }, me, hammers }   402: not enough
 *                      młotki, 409: has it, has Hammer+, not sold, dearer now
 */

const store = require('./store');
const codes = require('./codes');
const shop = require('./shop');
const limited = require('./limited');
const seasonThings = require('./seasonthings');
const xp = require('./seasonxp');
const battlepass = require('./battlepass');

const { LEVELS } = xp;
// One call counts for half an hour at most. The launcher calls every five minutes and, when the site did not answer (its
// restart, the player's internet), says the whole time once it does – six minutes a call threw the rest away. It is still
// never more than what really passed by the site's own clock since the account's last call, and the day's own limit.
const CREDIT_MAX_S = 30 * 60;
const FIRST_MAX_S = 6 * 60; // an account's first call of a season: nothing says since when it has played
const LIMITS = Object.freeze({ name: 40, line: 120, hammers: 5000, xp: xp.LIMITS });
const PER_PLACE = 3; // rewards on one path of one level
const GAINS = 6; // how many of the last gains an account is shown
const FAIR_MINUTES = 180; // a season has to be long enough for who plays three hours a day
const THEMES = Object.freeze(['phoenix', 'ice', 'abyss', 'plain']);
const DAY = 86_400_000;
const LAST_DAYS = 21; // how long the launcher is told what the season before gave by itself
const KEEP_DAYS = 60; // … and how long the players' numbers of a past season stay (what they won is in their wallets)
const WARN_DAYS = 7;
const AHEAD = 12; // months one may prepare in advance
const MIN_DAYS = 14; // a season whose end nobody set runs at least this long, to the end of a month
const MAX_DAYS = 370;

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : null);

// ───────────── The three ready seasons ─────────────
const h = (amount) => ({ type: 'hammers', amount });
const t = (key) => ({ type: 'thing', key });
/** { level: reward } for each path → the 30 pairs of places. */
const path = (free, plus) => Array.from({ length: LEVELS }, (_, i) => [free[i + 1] ? [free[i + 1]] : [], [plus[i + 1]]]);
/** The młotki of the free path of a ready season: 300 in all, between its five things. */
const FREE_HAMMERS = { 3: h(20), 5: h(20), 10: h(40), 12: h(20), 18: h(40), 20: h(40), 25: h(50), 28: h(70) };

const READY = Object.freeze({
  1: {
    name: 'Kuźnia Feniksa', line: 'Piec znowu płonie, a z żaru wstaje feniks.', theme: 'phoenix', colors: ['#ffb347', '#ff4d1f'],
    levels: path(
      { ...FREE_HAMMERS, 1: t('spray/spray_s1forge'), 8: t('axe/axe_phoenix'), 15: t('neck/s1amulet'), 22: t('shoes/s1magma'), 30: t('title/title_s1smith') },
      {
        1: t('title/title_s1phoenix'), 2: h(30), 3: t('pickaxe/pickaxe_phoenix'), 4: t('hands/s1lava'), 5: t('trail/s1ash'), 6: h(30), 7: t('bow/bow_phoenix'), 8: t('pants/s1smith'), 9: h(40), 10: t('halo/s1embers'),
        11: t('spray/spray_s1phoenix'), 12: t('hat/s1smith'), 13: h(40), 14: t('shield/shield_phoenix'), 15: t('pet/s1phoenix'), 16: h(40), 17: t('face/s1ashmask'), 18: t('trident/trident_phoenix'), 19: h(50), 20: t('aura/s1forge'),
        21: t('emote/s1forging'), 22: h(50), 23: t('shirt/s1apron'), 24: t('back/s1hammer'), 25: t('cape/s1phoenix'), 26: h(60), 27: t('sword/sword_phoenix'), 28: t('entrance/entrance_s1rebirth'), 29: h(60), 30: t('wings/s1phoenix'),
      },
    ),
  },
  2: {
    name: 'Lodowe Serce', line: 'Mróz skuł cały świat, ale pod lodem bije serce.', theme: 'ice', colors: ['#8fe3ff', '#ff7ac6'],
    levels: path(
      { ...FREE_HAMMERS, 1: t('spray/spray_s2wolf'), 8: t('pickaxe/pickaxe_frostheart'), 15: t('face/s2mask'), 22: t('pants/s2frost'), 30: t('title/title_s2heart') },
      {
        1: t('title/title_s2winter'), 2: h(30), 3: t('axe/axe_frostheart'), 4: t('neck/s2locket'), 5: t('trail/s2hearts'), 6: h(30), 7: t('bow/bow_frostheart'), 8: t('shoes/s2skates'), 9: h(40), 10: t('halo/s2icecrown'),
        11: t('spray/spray_s2heart'), 12: t('hat/s2hood'), 13: h(40), 14: t('trident/trident_frostheart'), 15: t('pet/s2wolf'), 16: h(40), 17: t('hands/s2frost'), 18: t('shield/shield_frostheart'), 19: h(50), 20: t('aura/s2aurora'),
        21: t('emote/s2skate'), 22: h(50), 23: t('shirt/s2coat'), 24: t('back/s2shards'), 25: t('cape/s2aurora'), 26: h(60), 27: t('sword/sword_frostheart'), 28: t('entrance/entrance_s2blizzard'), 29: h(60), 30: t('wings/s2queen'),
      },
    ),
  },
  3: {
    name: 'Królestwo Głębin', line: 'Zejdź na samo dno – tam perły świecą w ciemności.', theme: 'abyss', colors: ['#2fd6c3', '#1f5eff'],
    levels: path(
      { ...FREE_HAMMERS, 1: t('spray/spray_s3shell'), 8: t('bow/bow_abyss'), 15: t('shoes/s3fins'), 22: t('neck/s3pearls'), 30: t('title/title_s3diver') },
      {
        1: t('title/title_s3abyss'), 2: h(30), 3: t('pickaxe/pickaxe_abyss'), 4: t('face/s3diver'), 5: t('trail/s3bubbles'), 6: h(30), 7: t('axe/axe_abyss'), 8: t('hands/s3coral'), 9: h(40), 10: t('halo/s3pearls'),
        11: t('spray/spray_s3kraken'), 12: t('pants/s3scale'), 13: h(40), 14: t('shield/shield_abyss'), 15: t('pet/s3jelly'), 16: h(40), 17: t('hat/s3poseidon'), 18: t('sword/sword_abyss'), 19: h(50), 20: t('aura/s3whirl'),
        21: t('emote/s3swim'), 22: h(50), 23: t('shirt/s3scale'), 24: t('back/s3shell'), 25: t('cape/s3tide'), 26: h(60), 27: t('trident/trident_abyss'), 28: t('entrance/entrance_s3wave'), 29: h(60), 30: t('wings/s3manta'),
      },
    ),
  },
});

/** The season of a month nobody made: młotki only – 300 on the free path, 20 to 60 on every golden level. */
function automatic(n) {
  const free = { 3: h(10), 6: h(15), 9: h(20), 12: h(25), 15: h(30), 18: h(30), 21: h(35), 24: h(40), 27: h(45), 30: h(50) };
  const plus = Object.fromEntries(Array.from({ length: LEVELS }, (_, i) => [i + 1, h(20 + Math.round((i / (LEVELS - 1)) * 8) * 5)]));
  return { name: `Sezon ${n}`, line: 'Graj i wbijaj poziomy – na każdym czekają młotki.', theme: 'plain', colors: ['#ffb45e', '#ff6a2b'], levels: path(free, plus), auto: true };
}

// ───────────── Months ─────────────
const pad = (n) => String(n).padStart(2, '0');
/** Sezon n → '2027-01' (n = 1). */
const monthOf = (n) => `${2027 + Math.floor((n - 1) / 12)}-${pad(((((n - 1) % 12) + 12) % 12) + 1)}`;
/** '2027-02' → 2 (NaN for no month). */
function numberOf(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month ?? ''));
  return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[1] - 2027) * 12 + +m[2] : NaN;
}
const starts = new Map();
/** The first moment of season n's month in Poland. */
function startOf(n) {
  if (!starts.has(n)) starts.set(n, limited.polishTime(`${monthOf(n)}-01 00:00`));
  return starts.get(n);
}
/** When season n starts: the date set (or the one it began at), else its month – never before the season in front of it ends. */
function fromOf(n) {
  const set = stored(n)?.from;
  if (Number.isFinite(set)) return set;
  return n > 1 ? Math.max(startOf(n), untilOf(n - 1)) : startOf(n);
}
/** When season n ends: the date set, else the end of a month at least MIN_DAYS after its start – or the start set for the next one. */
function untilOf(n) {
  const set = stored(n)?.until;
  if (Number.isFinite(set)) return set;
  const from = fromOf(n);
  let month = n + 1;
  while (startOf(month) - from < MIN_DAYS * DAY) month += 1;
  const next = stored(n + 1)?.from;
  return Number.isFinite(next) && next > from ? Math.min(next, startOf(month)) : startOf(month);
}
/** The last season that has started – 0 before Sezon 1. It may be over already (days between two seasons): see stateAt. */
function numberAt(now = Date.now()) {
  let n = 0;
  while (fromOf(n + 1) <= now) n += 1;
  return n;
}
/** 'coming' | 'running' | 'past' */
const stateAt = (n, now = Date.now()) => (now < fromOf(n) ? 'coming' : now < untilOf(n) ? 'running' : 'past');
const daysOf = (n) => Math.round((untilOf(n) - fromOf(n)) / DAY);

// ───────────── The seasons ─────────────
const root = () => store.shop().seasons ?? {};
function all() {
  const d = store.shop(true);
  d.seasons ??= {};
  d.seasons.list ??= {};
  d.seasons.players ??= {};
  return d.seasons;
}
const stored = (n) => own(root().list, String(n));
/** Somebody made this season – the owner in the panel, or it is one of the ready ones. */
const isReady = (n) => Boolean((stored(n) && !stored(n).auto) || Object.hasOwn(READY, n));
/** Season n as it stands: what is kept, else the ready one, else młotki only. Always whole. */
function season(n) {
  const s = stored(n) ?? own(READY, String(n)) ?? automatic(n);
  return { n, month: monthOf(n), got: {}, ...s, xp: xp.rulesOf(s.xp), from: fromOf(n), until: untilOf(n) };
}
const nameOf = (n) => season(n).name;
/** A season starts: it is written down whole – with the moment it started – so nothing in the code changes it any more. */
function begin(n, now) {
  const kept = stored(n);
  if (kept?.begun) return kept;
  const { name, line: words, theme, colors, xp: rules, levels, auto, at, by, from } = season(n);
  all().list[n] = structuredClone({ name, line: words, theme, colors, xp: rules, levels, ...(auto && { auto }), at: at ?? now, by: by ?? null, from, ...(Number.isFinite(kept?.until) && { until: kept.until }), begun: now, got: {} });
  store.saveShop();
  return stored(n);
}
/** The season that runs now – null before Sezon 1 and on the days between two seasons. */
function current(now = Date.now()) {
  const n = numberAt(now);
  if (n < 1) return null;
  begin(n, now);
  return stateAt(n, now) === 'running' ? season(n) : null;
}
/** The known seasons' numbers: ready ones, made ones, past ones – in order. */
const known = () => [...new Set([...Object.keys(READY), ...Object.keys(root().list ?? {})].map(Number))].sort((a, b) => a - b);
/** Which season gives a thing of its own – its number, null: none does (yet). */
const usedIn = (key, except = null) => known().find((n) => n !== except && season(n).levels.flat(2).some((r) => r.key === key)) ?? null;
/** The season's things nobody can win anywhere yet: [{ key, season, kind, id, name }] – for a new season. */
const unused = (except = null) => [...seasonThings.BY_KEY.values()].filter((x) => usedIn(x.key, except) === null);

/** Why one cannot have a season's thing now – the Polish sentence every refusal says. */
function refusal(key, now = Date.now()) {
  const what = `„${seasonThings.BY_KEY.get(key)?.name ?? 'Ta rzecz'}”`;
  const n = usedIn(key);
  if (n === null) return `${what} to nagroda sezonu – można ją tylko wbić.`;
  const s = season(n);
  if (now < s.from) return `${what} to nagroda sezonu „${s.name}” – będzie do zdobycia od ${limited.moment(s.from)}.`;
  if (now < s.until) return `${what} to nagroda sezonu „${s.name}” – wbijesz ją, grając (Sklep → „Sezon”). Nie da się jej kupić.`;
  if (shop.shelfOf(key) && shop.shelfPrice(shop.BY_KEY.get(key), null, now)) return `${what} kupisz w Sklepie Hammer Launchera za młotki.`;
  return `${what} to nagroda sezonu „${s.name}”, który już się skończył – mają ją tylko ci, którzy ją wbili.`;
}

// ───────────── Rewards ─────────────
/** A reward as the launcher and the panel get it. */
function publicReward(r) {
  if (!r) return null;
  if (r.type === 'hammers') return { type: 'hammers', amount: r.amount };
  if (r.type === 'item') {
    const item = codes.findItem(r.key.slice(5));
    const picture = item ? codes.publicItem(item).picture ?? null : null;
    const gives = item ? codes.thingOf(item) : null; // (an item that gives a look the launcher has: it can draw that one)
    return { type: 'item', key: r.key, name: item?.name ?? r.name ?? 'Przedmiot', picture, ...(gives && { kind: gives.split('/')[0], id: gives.split('/')[1] }), ...(item?.og && { og: true }), ...(!item && { gone: true }) };
  }
  const e = shop.BY_KEY.get(r.key);
  const [kind, id] = r.key.split('/');
  return { type: 'thing', key: r.key, kind, id, name: e?.name ?? r.key, ...(e?.season && { season: e.season }), ...(e?.priceKind === 'capeMoving' && { moving: true }), ...(kind === 'emote' && codes.DUO_EMOTES.includes(id) && { duo: true }) };
}
/** „40 🔨” / „Skrzydła Feniksa” / „Peleryna: Złota” – for the logs and the panel's sentences. */
const rewardWords = (r) => (!r ? '–' : r.type === 'hammers' ? `${r.amount} 🔨` : r.type === 'item' ? publicReward(r).name : shop.labelOf(shop.BY_KEY.get(r.key) ?? { name: r.key }));

/** One reward onto the account. → the public reward (+ had: it was theirs already). Throws the Polish sentence why not. */
function give(account, r, s, level, now) {
  if (r.type === 'hammers') {
    shop.giveHammers(account, r.amount, `Sezon ${s.n} „${s.name}” – poziom ${level}`, { now, why: 'season' });
    return publicReward(r);
  }
  // (an ordinary thing with a limited edition: the right to it arose with the season)
  const got = shop.giveThing(account, r.key, { now, wonAt: s.from, season: seasonThings.seasonOf(r.key) });
  return { ...publicReward(r), ...(got.had && { had: true }) };
}

// ───────────── Players ─────────────
/** How many times XP for playing counts now: 2 while „Podwójne XP sezonu” runs (events.js needs this file – asked late). */
const boost = (now) => require('./events').boost(now);
const playersOf = (n) => own(root().players, String(n)) ?? {};
const playerOf = (n, mc) => own(playersOf(n), mc);
const levelOf = (s, p) => (p ? Math.min(LEVELS, Math.floor((p.x ?? 0) / s.xp.level)) : 0);

/** The rewards of one path an account has reached and not taken: [level]. */
const open = (s, p, plusPath) => {
  const level = levelOf(s, p);
  const taken = (plusPath ? p?.g : p?.f) ?? [];
  return s.levels.slice(0, level).map((_, i) => i + 1).filter((l) => s.levels[l - 1][plusPath ? 1 : 0].length && !taken.includes(l));
};

/** The account's side of the season (see the API at the top). */
function meJson(s, mc, { plus = false, now = Date.now() } = {}) {
  const p = playerOf(s.n, mc);
  const pass = battlepass.holds(s.n, mc);
  const golden = Boolean(plus) || pass;
  const today = p && p.d === shop.dayOf(now) ? p : null;
  const level = levelOf(s, p);
  const total = p?.x ?? 0;
  const free = open(s, p, false).length;
  const gold = open(s, p, true).length;
  const times = boost(now); // („Podwójne XP” runs: what is still to come counts twice)
  const gives = (n, of = times) => xp.withPlus(s.xp, n, plus) * of;
  const seconds = today?.t ?? 0;
  const left = xp.EVERY * 60 - (p?.r ?? 0);
  return {
    level, xp: level >= LEVELS ? 0 : total % s.xp.level, need: level >= LEVELS ? 0 : s.xp.level - (total % s.xp.level), total, today: today?.y ?? 0, minutes: Math.floor(seconds / 60),
    daily: xp.DAILY_MINUTES.map((minutes, i) => ({ minutes, xp: gives(s.xp.daily[i], today?.b?.includes(minutes) ? 1 : times), done: Boolean(today?.b?.includes(minutes)) })),
    every: { minutes: xp.EVERY, xp: gives(s.xp.each), left: seconds + left > s.xp.hours * 3600 ? null : Math.ceil(left / 60) },
    shop: { got: p?.m ?? 0, max: s.xp.shopMax }, gains: (p?.z ?? []).map(([at, n, why, minutes]) => ({ at, xp: n, why, ...(minutes && { minutes }) })),
    bonus: plus ? s.xp.plus : 0, ...(times > 1 && { times }), plus: golden, hammerPlus: Boolean(plus), pass, claimed: { free: [...(p?.f ?? [])], plus: [...(p?.g ?? [])] }, waiting: free + (golden ? gold : 0), locked: golden ? 0 : gold,
  };
}
/** How many rewards wait for the account now – GET items → `season`. null: no season, or nothing of it for this account. */
function waitingFor(mc, { plus = false, now = Date.now() } = {}) {
  const s = current(now);
  return s ? { waiting: meJson(s, mc, { plus, now }).waiting } : null;
}

/** An account's record in season s, made when it is its first – with today's counters. */
function recordOf(s, account, now) {
  const people = (all().players[s.n] ??= {});
  const p = own(people, account.mc) ?? { nick: '', x: 0, s: 0, d: null, t: 0, b: [], y: 0, r: 0, m: 0, z: [], at: 0, p: false, f: [], g: [] };
  const day = shop.dayOf(now);
  if (p.d !== day) Object.assign(p, { d: day, t: 0, b: [], y: 0 });
  if (account.name) p.nick = line(account.name, 16);
  people[account.mc] = p;
  return p;
}
/** So many XP onto the record – never past the last level. → what it got */
function gain(s, p, amount, why, now, minutes = null) {
  const got = Math.max(0, Math.min(amount, xp.total(s.xp) - p.x));
  if (!got) return 0;
  p.x += got;
  p.y += got;
  p.z = [[now, got, why, ...(minutes ? [minutes] : [])], ...p.z].slice(0, GAINS);
  return got;
}

/** Minutes a launcher says were played now → what really counts of them, as XP on the account's record. → me | null (no season runs) */
function play(account, minutes, { plus = false, now = Date.now() } = {}) {
  const said = Number(minutes);
  if (typeof minutes !== 'number' || !Number.isFinite(said) || said < 0 || said > 1440) throw problem(400, 'Czas gry to liczba minut.');
  const s = current(now);
  if (!s) return null;
  const p = recordOf(s, account, now);
  // the website's own clock: never more than what passed since the last credit (or since the season began)
  const passed = Math.max(0, Math.floor((now - Math.max(p.at, s.from)) / 1000));
  const seconds = Math.max(0, Math.min(Math.round(said * 60), passed, p.at ? CREDIT_MAX_S : FIRST_MAX_S, s.xp.hours * 3600 - p.t));
  const got = xp.played(s.xp, { before: p.t, seconds, rest: p.r, taken: p.b });
  p.at = now;
  p.p = Boolean(plus);
  p.s += seconds;
  p.t += seconds;
  p.r = got.rest;
  p.b = got.taken;
  const times = boost(now);
  for (const g of got.gains) gain(s, p, xp.withPlus(s.xp, g.xp, plus) * times, g.why, now, g.minutes);
  store.saveShopLater();
  return meJson(s, account.mc, { plus, now });
}

/** XP a mission gives (src/web/events.js) – not a part of what purchases may give. → what the account got (0: no season runs, or level 30) */
function award(account, amount, { plus = false, now = Date.now() } = {}) {
  const s = current(now);
  if (!s || !(amount > 0)) return 0;
  const got = gain(s, recordOf(s, account, now), xp.withPlus(s.xp, amount, plus), 'event', now);
  if (got) store.saveShop();
  return got;
}

/**
 * Something was bought: XP for the młotki paid in the Sklep, or for the money paid (grosze) – up to shopMax a season.
 * → { xp, level, up (a new level) } | null (no season, nothing for it, the season's part of purchases is full)
 */
function bought(account, { hammers = 0, grosze = 0 } = {}, { plus = false, now = Date.now() } = {}) {
  if (!/^[0-9a-f]{32}$/.test(String(account?.mc ?? ''))) return null;
  const s = current(now);
  const amount = s ? xp.withPlus(s.xp, xp.bought(s.xp, { hammers, grosze }), plus) : 0;
  if (!amount) return null;
  const p = recordOf(s, account, now);
  const before = levelOf(s, p);
  const got = gain(s, p, Math.min(amount, s.xp.shopMax - p.m), grosze ? 'money' : 'hammers', now);
  if (!got) return null;
  p.m += got;
  store.saveShop();
  const level = levelOf(s, p);
  return { xp: got, level, up: level > before };
}

/**
 * One reached place – a level of one path – becomes the account's, everything on it: the record and the wallet in one save. One
 * reward that cannot be given now (an item on a code that is gone) does not keep the others; the place then stays open for it.
 * → { got [public reward], failed [{ name, reason }] }
 */
function take(s, p, account, level, plusPath, now) {
  const key = `${plusPath ? 'p' : 'f'}${level}`;
  const has = [...(p.h?.[key] ?? [])];
  const got = [];
  const failed = [];
  s.levels[level - 1][plusPath ? 1 : 0].forEach((r, i) => {
    if (has.includes(i)) return;
    try {
      got.push(give(account, r, s, level, now));
      has.push(i);
    } catch (err) {
      failed.push({ name: publicReward(r).name ?? 'młotki', reason: line(err.message, 200) });
    }
  });
  if (failed.length) {
    if (has.length) (p.h ??= {})[key] = has;
    return { got, failed };
  }
  if (p.h) delete p.h[key];
  (plusPath ? p.g : p.f).push(level);
  const list = stored(s.n);
  list.got ??= {};
  list.got[key] = (list.got[key] ?? 0) + 1;
  return { got, failed };
}

/** „Odbierz” / „Odbierz wszystko” → { got [reward], me, hammers, failed? } */
function claim(account, body = {}, { plus = false, now = Date.now() } = {}) {
  const s = current(now);
  if (!s) {
    const next = numberAt(now) + 1;
    throw problem(409, `Sezon ${next} rusza ${limited.moment(fromOf(next))} – ${next === 1 ? 'jeszcze nie ma' : 'teraz nie ma'} czego odbierać.`);
  }
  const p = playerOf(s.n, account.mc);
  const golden = plus || battlepass.holds(s.n, account.mc);
  const got = [];
  const failed = [];
  if (body.all === true) {
    for (const plusPath of [false, true]) {
      if (plusPath && !golden) continue;
      for (const level of open(s, p, plusPath)) {
        const taken = take(s, p, account, level, plusPath, now);
        got.push(...taken.got);
        failed.push(...taken.failed);
      }
    }
  } else {
    const level = Number(body.level);
    const plusPath = body.path === 'plus';
    if (!Number.isInteger(level) || level < 1 || level > LEVELS || !['free', 'plus'].includes(body.path)) throw problem(400, 'Wybierz poziom i ścieżkę.');
    if (!s.levels[level - 1][plusPath ? 1 : 0].length) throw problem(409, 'Na tym poziomie nie ma nagrody za darmo – jest na złotej ścieżce, z Hammer+ albo battle passem.');
    if (level > levelOf(s, p)) throw problem(409, `Poziom ${level} jeszcze przed Tobą – wbijesz go, grając.`);
    if ((plusPath ? p.g : p.f).includes(level)) throw problem(409, 'Ta nagroda jest już odebrana.');
    if (plusPath && !golden) throw problem(403, 'Złota ścieżka jest z Hammer+ albo z battle passem – z jednym z nich odbierzesz wszystkie poziomy, które już masz.');
    const taken = take(s, p, account, level, plusPath, now);
    if (!taken.got.length && taken.failed.length) throw problem(409, taken.failed[0].reason);
    got.push(...taken.got);
    failed.push(...taken.failed);
  }
  if (got.length) store.saveShop();
  return { got, me: meJson(s, account.mc, { plus, now }), hammers: shop.balanceOf(account.mc), ...(failed.length && { failed }) };
}

// ───────────── The end of a season ─────────────
/**
 * A season that is over: everybody gets what they reached and did not take – the free path always, the golden one when Hammer+
 * ran at the last credit or runs at the end, or with the season's battle pass. plusUntil(mc): unix s, 0 = forever, null = none. Once (season.ended).
 * → { people, given, hammers, failed } | null (already done)
 */
function finish(n, { plusUntil = () => null, now = Date.now() } = {}) {
  const kept = stored(n);
  if (!kept?.begun || kept.ended || stateAt(n, now) !== 'past') return null;
  const s = season(n);
  const sum = { people: 0, given: 0, hammers: 0, failed: 0 };
  const reached = Array.from({ length: LEVELS + 1 }, () => 0);
  for (const [mc, p] of Object.entries(playersOf(n))) {
    reached[levelOf(s, p)] += 1;
    let golden = p.p || battlepass.holds(n, mc);
    if (!golden) {
      const until = plusUntil(mc);
      golden = until === 0 || (Number.isFinite(until) && until * 1000 >= s.until);
    }
    const end = [];
    for (const plusPath of golden ? [false, true] : [false]) {
      for (const level of open(s, p, plusPath)) {
        const { got, failed } = take(s, p, { mc, name: p.nick }, level, plusPath, now);
        end.push(...got);
        sum.given += got.length;
        sum.hammers += got.reduce((all, r) => all + (r.type === 'hammers' ? r.amount : 0), 0);
        sum.failed += failed.length;
        for (const f of failed) console.warn(`[sezon ${n}] poziom ${level}, ${mc}: ${f.name} –`, f.reason);
      }
    }
    if (end.length) {
      p.end = end;
      sum.people += 1;
    }
  }
  Object.assign(kept, { until: s.until, ended: now, people: reached.reduce((a, b) => a + b, 0), reached, passes: battlepass.countOf(n) });
  store.saveShop();
  return sum;
}

/**
 * Once a minute (src/features/seasonpass.js): the season that starts is written down, one that is over is closed, players' numbers
 * of long gone seasons go, and the team hears seven days ahead that nobody made the next one. ready: the bot can say who has
 * Hammer+ (else closing waits). → [the lines for the log channel]
 */
function tick({ plusUntil = () => null, ready = true, now = Date.now() } = {}) {
  const lines = [];
  const n = numberAt(now);
  for (let i = 1; i <= n; i += 1) {
    begin(i, now);
    if (stored(i).told || i !== n || stateAt(i, now) !== 'running') continue; // (a launcher's question may have begun it a moment before)
    stored(i).told = now;
    store.saveShop();
    const s = season(i);
    lines.push(`🏅 Wystartował **Sezon ${i} „${s.name}”** – 30 poziomów do ${limited.moment(s.until)}${s.auto ? ' (zrobił się sam: same młotki)' : ''}`);
  }
  if (ready) {
    for (let i = 1; i <= n; i += 1) {
      const done = stored(i).ended ? null : finish(i, { plusUntil, now });
      if (!done) continue;
      const s = season(i);
      lines.push(`🏅 Skończył się **Sezon ${i} „${s.name}”** – grało: ${s.people}, najwyższy poziom wbiło: ${s.reached[LEVELS]}. Nieodebrane nagrody rozdane same: ${done.given} (${done.hammers} 🔨) dla ${done.people} graczy${done.failed ? ` · ⚠️ nie udało się: ${done.failed}` : ''}. Jest w archiwum: Panel admina → Sklep → „Sezony”.`);
    }
  }
  for (const i of Object.keys(root().players ?? {})) {
    if (stored(i)?.ended && now > untilOf(Number(i)) + KEEP_DAYS * DAY) {
      delete all().players[i];
      battlepass.forget(i);
      store.saveShop();
    }
  }
  const next = n + 1;
  if (!isReady(next) && now >= fromOf(next) - WARN_DAYS * DAY && !own(root().warned, String(next))) {
    (all().warned ??= {})[next] = now;
    store.saveShop();
    lines.push(`🏅 **Sezon ${next}** rusza ${limited.moment(fromOf(next))}, a nikt go jeszcze nie przygotował. Zrób go w Panel admina → Sklep → „Sezony” – inaczej zrobi się sam: „Sezon ${next}”, same młotki na obu ścieżkach.`);
  }
  return lines;
}

// ───────────── What the launcher shows ─────────────
function publicSeason(s, now = Date.now()) {
  return {
    n: s.n, name: s.name, line: s.line, theme: s.theme, colors: [...s.colors], from: s.from, until: s.until, xp: xp.publicRules(s.xp), pass: battlepass.quote(s, now),
    levels: s.levels.map(([free, plus], i) => ({ level: i + 1, free: free.map(publicReward), plus: plus.map(publicReward) })),
  };
}
/** What the season before gave this account by itself – for LAST_DAYS days, null when nothing. */
function lastFor(mc, now) {
  let n = numberAt(now);
  if (n >= 1 && stateAt(n, now) === 'running') n -= 1;
  const p = n >= 1 ? playerOf(n, mc) : null;
  if (!p?.end?.length || now > untilOf(n) + LAST_DAYS * DAY) return null;
  return { n, name: nameOf(n), level: levelOf(season(n), p), got: p.end };
}
/** GET season. account: { mc, name } | null */
function stateFor(account, { plus = false, now = Date.now() } = {}) {
  const s = current(now);
  const next = season(numberAt(now) + 1);
  const last = account ? lastFor(account.mc, now) : null;
  return {
    now, season: s ? publicSeason(s, now) : null, next: { n: next.n, name: next.name, from: next.from },
    me: account && s ? meJson(s, account.mc, { plus, now }) : null, ...(last && { last }),
  };
}

const ROUTES = { season: 'GET', 'season/play': 'POST', 'season/claim': 'POST', 'season/pass': 'POST' };
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
/** The launcher's calls. bought(who, bought): a purchase for the team's log (server.js). who(req): the account of its session | null; session(req): it sent one at all. */
async function api(route, req, res, url, method, { send, fail, limited: tooMany, jsonBody, plusOf, who, session, bought: tell = () => {} }) {
  if (ROUTES[route] !== method) return fail(res, 405, 'Niedozwolona metoda');
  if (tooMany(req, `launcher-${route}`, 240)) return fail(res, 429, SLOW_DOWN); // (many players share one address)
  const account = who(req);
  if (!account && (method === 'POST' || session(req))) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const plus = account ? Boolean(plusOf(account.mc)) : false;
  const answer = (body) => send(res, 200, body, { 'cache-control': 'no-store' });
  if (route === 'season') return answer(stateFor(account, { plus }));
  const body = await jsonBody(req, 1024);
  if (route === 'season/play') {
    const me = play(account, body.minutes, { plus });
    // the same minutes count for the mission that runs (src/web/events.js) – also between seasons
    const event = require('./events').play(account, body.minutes, { plus });
    const s = event?.done && me ? current() : null;
    return answer({ me: s ? meJson(s, account.mc, { plus }) : me, ...(event && { event }) });
  }
  if (route === 'season/pass') {
    const got = battlepass.buy(account, { plus, seen: body.price });
    Promise.resolve().then(() => tell(account, got)).catch(() => null);
    const { hammers, ...what } = got;
    return answer({ bought: what, me: meJson(current(), account.mc, { plus }), hammers });
  }
  return answer(claim(account, body, { plus }));
}

// ───────────── The owner's side (/admin → „Sezony” – src/web/seasonsadmin.js) ─────────────
/** One reward from the panel's form, checked → what is kept. used: keys taken so far by this season. */
function cleanReward(raw, { where, n, used }) {
  if (raw.type === 'hammers') {
    const amount = Number(raw.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > LIMITS.hammers) throw problem(400, `${where}: młotki – liczba od 1 do ${LIMITS.hammers}.`);
    return h(amount);
  }
  const key = String(raw.key ?? '');
  const twice = () => problem(400, `${where}: „${rewardWords({ type: raw.type, key, name: raw.name })}” jest już na innym poziomie tego sezonu.`);
  if (raw.type === 'item') {
    const item = codes.findItem(/^item\/([0-9a-f]{10})$/.exec(key)?.[1] ?? '');
    if (!item) throw problem(400, `${where}: nie ma już takiego przedmiotu na kod – wybierz inny.`);
    if (item.maxPeople != null) throw problem(400, `${where}: „${item.name}” ma ograniczoną liczbę sztuk – nie starczyłoby dla wszystkich. Usuń limit w „Kodach” albo wybierz coś innego.`);
    if (item.days) throw problem(400, `${where}: „${item.name}” działa tylko ${item.days} dni, a nagroda sezonu zostaje na zawsze.`);
    if (used.has(key)) throw twice();
    used.add(key);
    return { type: 'item', key, name: item.name };
  }
  const e = raw.type === 'thing' ? shop.BY_KEY.get(key) : null;
  if (!e || (!e.sale && !e.season)) throw problem(400, `${where}: wybierz nagrodę z listy.`);
  if (used.has(key)) throw twice();
  const other = e.season ? usedIn(key, n) : null;
  if (other !== null) throw problem(409, `${where}: „${e.name}” jest już nagrodą w sezonie ${other} „${nameOf(other)}” – rzecz z sezonu może być tylko w jednym.`);
  if (!e.season && limited.stateOf(limited.editionOf(key), fromOf(n)) === 'over') throw problem(400, `${where}: „${shop.labelOf(e)}” to edycja limitowana, która skończy się przed tym sezonem.`);
  used.add(key);
  return t(key);
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** One place from the form: [reward] – also one reward alone, null or „none” for an empty one. before: what stands there now. */
function cleanPlace(raw, before, { where, n, used, required }) {
  const list = (Array.isArray(raw) ? raw : [raw]).filter((r) => r && typeof r === 'object' && r.type !== 'none');
  if (!list.length && required) throw problem(400, `${where}: na złotej ścieżce nagroda jest na każdym poziomie – wybierz ją.`);
  if (list.length > PER_PLACE) throw problem(400, `${where}: najwyżej ${PER_PLACE} nagrody w jednym miejscu.`);
  return list.map((r) => {
    const kept = before.find((b) => b && (same(r, b) || same(r, publicReward(b))));
    return kept ? keep(kept, used) : cleanReward(r, { where, n, used });
  });
}
/** The highest level anybody has in season n (0: nobody started). */
const highest = (s) => Object.values(playersOf(s.n)).reduce((max, p) => Math.max(max, levelOf(s, p)), 0);

/** Every season from n on that is not over yet has time for its 30 levels – throws the sentence which one has not. */
function enoughDays(n, now = Date.now()) {
  for (let i = Math.max(1, n); i <= Math.max(n + 1, ...known()); i += 1) {
    const s = season(i);
    if (stateAt(i, now) === 'past' && s.until > s.from) continue;
    const days = daysOf(i);
    if (s.until <= s.from) throw problem(400, `Sezon ${i} „${s.name}” kończyłby się, zanim się zacznie (${limited.moment(s.until)}) – zmień najpierw jego daty.`);
    const takes = xp.daysAt(s.xp, FAIR_MINUTES);
    if (takes > days) throw problem(400, `Sezon ${i} „${s.name}” trwałby ${days} ${days === 1 ? 'dzień' : 'dni'}, a nawet przy ${FAIR_MINUTES / 60} godzinach gry dziennie 30 poziomów wbija się ${Number.isFinite(takes) ? `w ${takes} dni` : 'dłużej niż rok'} – daj więcej dni albo więcej XP za granie.`);
    if (days > MAX_DAYS) throw problem(400, `Sezon ${i} „${s.name}” trwałby ponad rok – wybierz wcześniejszy koniec.`);
  }
}
/**
 * The dates from the panel, put into the kept season: a moment (ms), null = by itself (the calendar), undefined = as it is.
 * A season that runs has started – only its end moves; nothing moves into the past, and no two seasons run at once.
 */
function setDates(n, kept, { from, until }, now) {
  const running = stateAt(n, now) === 'running';
  const moment = (value, what) => {
    const ms = Number(value);
    if (!Number.isFinite(ms) || ms <= 0) throw problem(400, `${what}: wybierz dzień i godzinę.`);
    return Math.floor(ms / 60_000) * 60_000;
  };
  if (from !== undefined && !(running && (from === null || moment(from, 'Start') === fromOf(n)))) {
    if (running) throw problem(409, `Sezon ${n} już trwa od ${limited.moment(fromOf(n))} – można zmienić tylko jego koniec.`);
    if (from === null) delete kept.from;
    else {
      const ms = moment(from, 'Start');
      const before = n > 1 ? season(n - 1) : null;
      const busy = before && stateAt(n - 1, now) !== 'past';
      // (with no season running one may also start „today” – the hour picked has passed, so it starts at once)
      if (ms < (busy ? now : limited.polishTime(`${shop.dayOf(now)} 00:00`))) throw problem(400, 'Start sezonu nie może być w przeszłości.');
      if (before && ms < before.until && (Number.isFinite(stored(n - 1)?.until) || ms <= before.from)) throw problem(409, `Sezon ${n - 1} „${before.name}” trwa do ${limited.moment(before.until)} – ten może ruszyć najwcześniej wtedy. Skróć najpierw tamten.`);
      kept.from = ms;
    }
  }
  if (until !== undefined) {
    if (until === null) delete kept.until;
    else {
      const ms = moment(until, 'Koniec');
      if (ms <= now) throw problem(400, 'Koniec sezonu musi być w przyszłości.');
      const next = stored(n + 1)?.from;
      if (Number.isFinite(next) && ms > next) throw problem(409, `Sezon ${n + 1} „${nameOf(n + 1)}” ma ustawiony start ${limited.moment(next)} – ten musi się skończyć najpóźniej wtedy. Przesuń najpierw tamten.`);
      kept.until = ms;
    }
  }
}

/**
 * A season from the panel's form: { name, line, theme, colors, xp (seasonxp.clean), levels [{ free, plus }], from, until } –
 * what is left out stays. A coming one freely; in the one that runs its end, the levels nobody has reached, and on any level more
 * młotki or one more reward (who took it already gets the difference); a past one not at all.
 * → { season, created, topped? (młotki given to who had taken a raised reward), handed? (rewards given to who had taken a level that
 *   got one more) }
 */
function save(n, body = {}, { by = null, now = Date.now() } = {}) {
  const last = numberAt(now);
  if (!Number.isInteger(n) || n < 1) throw problem(400, 'Wybierz miesiąc sezonu.');
  if (stateAt(n, now) === 'past') throw problem(409, `Sezon ${n} już się skończył – jest w archiwum i nie da się go zmienić.`);
  if (n > last + AHEAD) throw problem(400, `Sezony robi się najwyżej na ${AHEAD} miesięcy do przodu.`);
  const running = n === last;
  if (running) begin(n, now);
  const created = !isReady(n);
  const before = season(n);
  const text = (value, max, what) => {
    const v = line(value, max + 1);
    if (v.length > max) throw problem(400, `${what}: najwyżej ${max} znaków.`);
    return v;
  };
  const next = {
    name: body.name === undefined ? before.name : text(body.name, LIMITS.name, 'Nazwa sezonu'),
    line: body.line === undefined ? before.line : text(body.line, LIMITS.line, 'Zdanie pod nazwą'),
    theme: body.theme === undefined ? before.theme : body.theme,
    colors: body.colors === undefined ? before.colors : body.colors,
    xp: xp.clean(body.xp, before.xp),
    levels: before.levels,
  };
  const raised = []; // [{ level, plus, at, by }] – more młotki on levels somebody may have taken
  const added = []; // [{ level, plus, from }] – rewards beside the ones such a place had (from: the first new one)
  if (!next.name) throw problem(400, 'Nazwij sezon – tę nazwę zobaczą gracze.');
  if (!THEMES.includes(next.theme)) throw problem(400, 'Wybierz wygląd sezonu z listy.');
  if (!Array.isArray(next.colors) || next.colors.length !== 2 || !next.colors.every((c) => /^#[0-9a-f]{6}$/i.test(String(c)))) throw problem(400, 'Kolory sezonu: dwa kolory, np. #ffb347 i #ff4d1f.');
  next.colors = next.colors.map((c) => c.toLowerCase());
  if (body.levels !== undefined) {
    if (!Array.isArray(body.levels) || body.levels.length !== LEVELS) throw problem(400, `Sezon ma ${LEVELS} poziomów.`);
    const reached = running ? highest(before) : 0;
    const used = new Set();
    next.levels = body.levels.map((l, i) => {
      const [free, plus] = before.levels[i];
      const pair = [
        cleanPlace(l?.free, free, { where: `Poziom ${i + 1}, za darmo`, n, used, required: false }),
        cleanPlace(l?.plus, plus, { where: `Poziom ${i + 1}, złota ścieżka`, n, used, required: true }),
      ];
      if (i + 1 <= reached) {
        // somebody has this level: what is there stays – only more młotki than before, and one more reward beside it
        pair.forEach((list, k) => {
          before.levels[i][k].forEach((was, at) => {
            const r = list[at];
            if (same(r, was)) return;
            if (r?.type !== 'hammers' || was.type !== 'hammers') throw problem(409, `Poziom ${i + 1} ktoś już wbił – jego nagród nie można zmienić, można tylko dodać młotków albo dołożyć następną nagrodę.`);
            if (r.amount < was.amount) throw problem(409, `Poziom ${i + 1} ktoś już wbił – młotków można tam tylko dodać (jest ${was.amount}).`);
            raised.push({ level: i + 1, plus: k === 1, at, by: r.amount - was.amount });
          });
          if (list.length > before.levels[i][k].length) added.push({ level: i + 1, plus: k === 1, from: before.levels[i][k].length });
        });
      }
      return pair;
    });
    const keys = next.levels.flat(2).filter((r) => r.key).map((r) => r.key);
    const doubled = keys.find((k, i) => keys.indexOf(k) !== i);
    if (doubled) throw problem(400, `„${rewardWords(next.levels.flat(2).find((r) => r.key === doubled))}” jest w dwóch miejscach – zostaw jedno.`);
  }
  const d = all();
  const kept = stored(n);
  const made = { ...(kept ?? {}), ...structuredClone(next), at: now, by };
  // only dates of a season nobody made: it is still the one that makes itself, and the team is still reminded
  if (Object.keys(body).some((k) => k !== 'from' && k !== 'until')) delete made.auto;
  else if (before.auto) Object.assign(made, { auto: true });
  setDates(n, made, body, now);
  d.list[n] = made;
  try {
    enoughDays(n - 1, now);
  } catch (err) {
    if (kept) d.list[n] = kept;
    else delete d.list[n];
    throw err;
  }
  // another length of a level while the season runs: everybody keeps their level and how far into it they are
  if (running && next.xp.level !== before.xp.level) for (const p of Object.values(playersOf(n))) p.x = Math.floor((p.x * next.xp.level) / before.xp.level); // (down: nobody is given a level by the rounding)
  let topped = 0;
  for (const r of raised) {
    for (const [mc, p] of Object.entries(playersOf(n))) {
      // (also who took only this one of the place, because another could not be given then)
      if (!(r.plus ? p.g : p.f).includes(r.level) && !p.h?.[`${r.plus ? 'p' : 'f'}${r.level}`]?.includes(r.at)) continue;
      shop.giveHammers({ mc, name: p.nick }, r.by, `Sezon ${n} „${next.name}” – poziom ${r.level}, dopłata`, { now, why: 'season' });
      topped += r.by;
    }
  }
  // … and who took the level already gets what was put beside it (when it cannot be given now, the level is open again for it)
  let handed = 0;
  for (const a of added) {
    const key = `${a.plus ? 'p' : 'f'}${a.level}`;
    for (const [mc, p] of Object.entries(playersOf(n))) {
      const list = a.plus ? p.g : p.f;
      if (!list.includes(a.level)) continue;
      list.splice(list.indexOf(a.level), 1);
      (p.h ??= {})[key] = Array.from({ length: a.from }, (_, x) => x);
      made.got[key] -= 1; // (counted again when the place is whole)
      handed += take(season(n), p, { mc, name: p.nick }, a.level, a.plus, now).got.length;
    }
  }
  store.saveShop();
  return { season: season(n), created, ...(topped && { topped }), ...(handed && { handed }) };
}
/** A reward left as it was: only its key is noted, so nothing else of the season can take it again. */
function keep(r, used) {
  if (r?.key) used.add(r.key);
  return r;
}

/** A coming season as it was before anybody touched it: the ready one, or „zrobi się sam”. → true when something was dropped */
function drop(n, now = Date.now()) {
  if (n <= numberAt(now)) throw problem(409, 'Ten sezon już trwa albo się skończył – nie da się go usunąć.');
  const kept = stored(n);
  if (!kept) return false;
  delete all().list[n];
  try {
    enoughDays(n - 1); // (its own dates go too – the season before and the ones after must still have time for 30 levels)
  } catch (err) {
    all().list[n] = kept;
    throw err;
  }
  store.saveShop();
  return true;
}

/** „Dodaj do Sklepu” / „Zdejmij ze Sklepu” – only a thing of a season that is over. → the shelf's entry | null */
function shelve(key, { price = null, until = null } = {}, { by = null, now = Date.now() } = {}) {
  const thing = seasonThings.BY_KEY.get(String(key ?? ''));
  const n = thing ? usedIn(thing.key) : null;
  if (!thing || n === null || !stored(n)) throw problem(404, 'Nie ma takiej rzeczy w archiwum sezonów.');
  if (stateAt(n, now) !== 'past') throw problem(409, `Sezon „${nameOf(n)}” jeszcze trwa – „${thing.name}” można teraz tylko wbić.`);
  return shop.setShelf(thing.key, { price, until }, { by, now });
}

module.exports = {
  LEVELS, PER_PLACE, MIN_DAYS, CREDIT_MAX_S, FAIR_MINUTES, LIMITS, THEMES, READY, AHEAD, WARN_DAYS, KEEP_DAYS, LAST_DAYS, ROUTES,
  monthOf, numberOf, startOf, fromOf, untilOf, numberAt, stateAt, daysOf, season, stored, isReady, nameOf, current, known, usedIn, unused, refusal, publicReward, rewardWords,
  playersOf, playerOf, levelOf, meJson, waitingFor, play, award, bought, claim, finish, tick, stateFor, publicSeason, api, save, drop, shelve, highest, automatic,
};
