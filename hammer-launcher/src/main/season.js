'use strict';

/**
 * „Sezon” – the launcher's part (the website's: hammershop-bot/src/web/seasons.js, where the whole API is described). A
 * season is a calendar month in Polish time: 30 levels won by playing, a free path and a golden one (Hammer+), what is
 * taken stays for good.
 *
 *   state = { now, season { n, name, line, theme, colors [a, b], from, until, minutesPerLevel, maxPerDay,
 *             levels [{ level, free: Reward | null, plus: Reward }] } | null, next { n, name, from } | null,
 *             me { level, minutes, today, todayMinutes, todayMax, plus, claimed { free [], plus [] }, waiting, locked } | null,
 *             last { n, name, level, got [Reward] } | null, skew, at, account }
 *   Reward = { type: 'hammers', amount } | { type: 'thing', key, kind, id, name } | { type: 'item', key, kind: 'item', id, name, picture?,
 *            look? { kind, id } } – look: what an item on a code shows when it is a thing the launcher knows (it has no picture then)
 *
 * skew: the website's clock minus this computer's (ms) – the countdowns go by the website's.
 *
 * Play is counted by the website. While a game runs the launcher says every five minutes how many minutes went by since
 * it last said so, and once more when the game closes; the website believes at most what its own clock saw. Nothing is
 * said for an FPS test or without a sign-in. A website that is offline costs nothing: it is asked again every minute, with
 * all the time gone by; one from before the seasons (404) is left alone for a while.
 */

const REPORT_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const QUIET_MS = 20 * 60_000; // …after the website said that it knows no seasons
const MOST_MINUTES = 60; // said at once at most (the website has a limit of its own)
const LEVELS = 30;
const THEMES = ['phoenix', 'ice', 'abyss', 'plain'];
const NO_ACCOUNT = 'Zaloguj się kontem Microsoft, żeby zbierać poziomy sezonu.';

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, max = 1e14) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
const THING = /^([a-z]{2,16})\/([a-z0-9_-]{1,40})$/;
const PICTURE = /^\/api\/launcher\/items\/[0-9a-f]{16}\.png$/;

/** One reward, checked – null when it is none. */
function cleanReward(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.type === 'hammers') return int(raw.amount, 1e6) ? { type: 'hammers', amount: raw.amount } : null;
  const m = THING.exec(typeof raw.key === 'string' ? raw.key : '');
  if (!m) return null;
  if (raw.type === 'thing') return { type: 'thing', key: raw.key, kind: m[1], id: m[2], name: text(raw.name, 60) || m[2] };
  if (raw.type === 'item') {
    const look = typeof raw.kind === 'string' && typeof raw.id === 'string' ? THING.exec(`${raw.kind}/${raw.id}`) : null;
    return { type: 'item', key: raw.key, kind: 'item', id: m[2], name: text(raw.name, 60) || 'Nagroda', ...(PICTURE.test(raw.picture ?? '') && { picture: raw.picture }), ...(look && look[1] !== 'item' && { look: { kind: look[1], id: look[2] } }) };
  }
  return null;
}
const cleanRewards = (list, max = 60) => (Array.isArray(list) ? list : []).slice(0, max).map(cleanReward).filter(Boolean);

function cleanSeason(raw) {
  const n = int(raw?.n, 1000);
  const [from, until] = [int(raw?.from), int(raw?.until)];
  if (!n || !from || !until || until <= from || !Array.isArray(raw.levels)) return null;
  const by = new Map(raw.levels.slice(0, LEVELS).map((l) => [l?.level, l]));
  const colors = Array.isArray(raw.colors) && raw.colors.length === 2 && raw.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? [...raw.colors] : ['#ffb45e', '#ff6a2b'];
  return {
    n, name: text(raw.name, 40) || `Sezon ${n}`, line: text(raw.line, 120), theme: THEMES.includes(raw.theme) ? raw.theme : 'plain', colors, from, until,
    minutesPerLevel: int(raw.minutesPerLevel, 1440) || 30, maxPerDay: int(raw.maxPerDay, LEVELS) || 3,
    levels: Array.from({ length: LEVELS }, (_, i) => ({ level: i + 1, free: cleanReward(by.get(i + 1)?.free), plus: cleanReward(by.get(i + 1)?.plus) })),
  };
}

function cleanMe(raw) {
  if (!raw || typeof raw !== 'object' || int(raw.level, LEVELS) === null) return null;
  const list = (v) => [...new Set((Array.isArray(v) ? v : []).filter((n) => Number.isInteger(n) && n >= 1 && n <= LEVELS))];
  return {
    level: raw.level, minutes: int(raw.minutes, 1440) ?? 0, today: int(raw.today, LEVELS) ?? 0, todayMinutes: int(raw.todayMinutes, 1e5) ?? 0, todayMax: int(raw.todayMax, 1e5) ?? 0,
    plus: raw.plus === true, claimed: { free: list(raw.claimed?.free), plus: list(raw.claimed?.plus) }, waiting: int(raw.waiting, 2 * LEVELS) ?? 0, locked: int(raw.locked, LEVELS) ?? 0,
  };
}

/** The website's answer to GET season, checked – null when it is none. */
function cleanState(raw) {
  if (!raw || typeof raw !== 'object' || !('season' in raw)) return null;
  const next = int(raw.next?.n, 1000) && int(raw.next.from) ? { n: raw.next.n, name: text(raw.next.name, 40) || `Sezon ${raw.next.n}`, from: raw.next.from } : null;
  const last = int(raw.last?.n, 1000) ? { n: raw.last.n, name: text(raw.last.name, 40) || `Sezon ${raw.last.n}`, level: int(raw.last.level, LEVELS) ?? 0, got: cleanRewards(raw.last.got) } : null;
  return { now: int(raw.now) || null, season: cleanSeason(raw.season), next, me: cleanMe(raw.me), last: last?.got.length ? last : null };
}

/**
 * call(method, pathname, json, { as }): one call with the community session (social.js) – `as`: of that account, else the
 * selected one's. account(): the selected account. accountOf(instanceId): the one a game was started with. games: the
 * running games ('state' events, isRunning). onGot(rewards): something was taken – the wardrobe, the wallet and the
 * running game follow. pictureOf(path): the bytes of an item's picture. emit('season:update', state).
 */
function createSeason({ call, account, accountOf = () => account()?.id ?? '', games = null, emit = () => {}, onGot = async () => {}, pictureOf = async () => null, now = () => Date.now(), timers = { setTimeout, clearTimeout } }) {
  const known = new Map(); // account id ('' = none) → state
  const pictures = new Map(); // path → data URL
  const idOf = () => account()?.id ?? '';

  /** The pictures of the rewards that are items on a code (capes from pictures, skins) – as data URLs. */
  async function withPictures(season) {
    const rewards = (season?.levels ?? []).flatMap((l) => [l.free, l.plus]).filter((r) => r?.picture);
    await Promise.all(
      [...new Set(rewards.map((r) => r.picture))].filter((p) => !pictures.has(p)).slice(0, 40).map(async (p) => {
        const bytes = await Promise.resolve(pictureOf(p)).catch(() => null);
        if (bytes?.length) pictures.set(p, `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`);
      }),
    );
    for (const r of rewards) if (pictures.has(r.picture)) r.image = pictures.get(r.picture);
  }
  async function keep(id, raw, got) {
    const clean = cleanState(raw);
    if (!clean) throw new Error('Sezon jest teraz niedostępny – spróbuj za chwilę.');
    await withPictures(clean.season);
    const { now: time, ...rest } = clean;
    const st = { ...rest, skew: time ? time - got : 0, at: now(), account: id };
    known.set(id, st);
    if (idOf() === id) emit('season:update', st);
    return st;
  }
  /** Only the player's own part is new (after playing or taking a reward). */
  function keepMe(id, raw) {
    const me = cleanMe(raw);
    const before = known.get(id);
    if (!me || !before) return before ?? null;
    const st = { ...before, me, at: now() };
    known.set(id, st);
    if (idOf() === id) emit('season:update', st);
    return st;
  }

  /** The last answer for the selected account – null before the first one. */
  const state = () => known.get(idOf()) ?? null;
  async function refresh() {
    const id = idOf();
    if (!id) throw new Error(NO_ACCOUNT);
    const asked = now();
    return keep(id, await call('GET', '/season'), asked);
  }

  /** Takes one reward ({ level, path }) or every one that waits ({ all: true }) → { got, failed, state, hammers }. */
  async function claim(what) {
    const id = idOf();
    if (!id) throw new Error(NO_ACCOUNT);
    const one = what && Number.isInteger(what.level) && what.level >= 1 && what.level <= LEVELS && ['free', 'plus'].includes(what.path);
    if (!one && what?.all !== true) throw new Error('Nie ma takiej nagrody – odśwież Sezon.');
    const res = await call('POST', '/season/claim', one ? { level: what.level, path: what.path } : { all: true });
    const got = cleanRewards(res?.got);
    const st = keepMe(id, res?.me) ?? state();
    if (got.length) await Promise.resolve(onGot(got)).catch(() => null);
    const failed = (Array.isArray(res?.failed) ? res.failed : []).slice(0, 60).map((f) => ({ name: text(f?.name, 60), reason: text(f?.reason, 200) })).filter((f) => f.name);
    return { got, failed, state: st, hammers: int(res?.hammers, 1e9) };
  }

  /* ── playing ── */
  // Each account by itself: two games at once can belong to two accounts, and what one of them plays stays its own – also
  // while the other one is picked in the launcher.
  const playing = new Map(); // instance id of a real game that runs now → the account it was started with
  const clocks = new Map(); // account → { since (when it was last said, or its first game started), timer, due, none }
  const onTheWay = new Set(); // reports not answered yet
  const plays = (id) => [...playing.values()].includes(id);

  function later(id, clock, ms) {
    if (clock.timer) timers.clearTimeout(clock.timer);
    clock.due = now() + ms;
    clock.timer = timers.setTimeout(() => beat(id, clock), ms);
    clock.timer?.unref?.();
  }
  function halt(id, clock = clocks.get(id)) {
    if (clock?.timer) timers.clearTimeout(clock.timer);
    if (clock) clock.timer = null;
    if (clocks.get(id) === clock) clocks.delete(id);
  }
  /** Says how long the account played since the last time. The website's own clock decides what of it counts. */
  async function tell(id, clock) {
    const at = now();
    const minutes = Math.min(MOST_MINUTES, Math.round(((at - clock.since) / 60_000) * 10) / 10);
    if (!(minutes > 0)) return false;
    try {
      const before = known.get(id)?.me?.level ?? null;
      const res = await call('POST', '/season/play', { minutes }, { as: id });
      clock.since = at;
      clock.none = false;
      if (!res?.me) return true; // no season runs
      const picked = idOf() === id;
      if (!known.has(id) && picked) await refresh().catch(() => null); // (the page was never opened: the names for the note)
      const st = keepMe(id, res.me);
      if (picked && before !== null && st?.me && st.me.level > before) emit('season:level', { level: st.me.level, waiting: st.me.waiting, locked: st.me.locked, name: st.season?.name ?? '', n: st.season?.n ?? null });
      return true;
    } catch (err) {
      clock.none = err?.status === 404;
      return false;
    }
  }
  function report(id, clock) {
    const said = tell(id, clock).finally(() => onTheWay.delete(said));
    onTheWay.add(said);
    return said;
  }
  async function beat(id, clock) {
    clock.timer = null;
    // A clock that rings long after its time: the computer slept, nobody played.
    const late = now() - clock.due;
    if (late > RETRY_MS) clock.since += late;
    if (typeof games?.isRunning === 'function') for (const game of [...playing.keys()]) if (!games.isRunning(game)) playing.delete(game);
    if (!plays(id)) return halt(id, clock);
    const ok = await report(id, clock);
    if (clocks.get(id) === clock && plays(id)) later(id, clock, ok ? REPORT_MS : clock.none ? QUIET_MS : RETRY_MS);
    return undefined;
  }
  games?.on?.('state', (e) => {
    if (!e?.instanceId || e.benchmark) return;
    if (e.state === 'running' || e.state === 'starting') {
      const id = accountOf(e.instanceId);
      if (playing.has(e.instanceId) || !id) return;
      playing.set(e.instanceId, id);
      if (clocks.has(id)) return; // (another game of the same account: one hour is one hour)
      const clock = { since: now(), timer: null, due: 0, none: false };
      clocks.set(id, clock);
      later(id, clock, REPORT_MS);
      return;
    }
    if (e.state !== 'exited' && e.state !== 'crashed') return;
    const id = playing.get(e.instanceId);
    playing.delete(e.instanceId);
    if (id === undefined || plays(id)) return;
    const clock = clocks.get(id);
    halt(id, clock);
    if (clock) report(id, clock);
  });
  /** The last word about the games that closed has been said (or could not be) – quitting waits for it. */
  const settled = () => Promise.allSettled([...onTheWay]);
  const stop = () => [...clocks.keys()].forEach((id) => halt(id));

  return { state, refresh, claim, settled, playing: () => playing.size > 0, stop };
}

module.exports = { createSeason, cleanState, cleanSeason, cleanMe, cleanReward, REPORT_MS };
