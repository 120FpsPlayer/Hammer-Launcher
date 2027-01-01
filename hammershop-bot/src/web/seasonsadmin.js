'use strict';

/**
 * /admin → „Sezony” (the owner, 27 December: „zrób stronę w admin panelu i zapamiętaj wszystkie te battle passy … kiedyś może
 * je dodam do sklepu, żeby ludzie myśleli, że są OG”). The season that runs, the coming ones, and the archive of every one
 * that is over – all 30 levels with their pictures and how many people took each reward. Everybody who may open the panel sees
 * it; only the owner changes anything. The rules are in src/web/seasons.js, the page is web/public/assets/admin-seasons.js.
 *
 *   GET    seasons            { now, running | null, coming [season], archive [summary], months [{ n, month, name }] (without a
 *                             season of their own yet), things (ordinary rewards to pick), pool (season things nobody can
 *                             win yet), items (on a code), themes, limits, standard, template, canEdit }
 *   GET    seasons/<n>        one season whole – also a past one: { season, … }
 *   POST   seasons            { n | month: '2027-04', name, line, theme, colors, xp (seasonxp.js), levels } → the list + saved
 *   PUT    seasons/<n>        the same fields and from, until (ms, null = by itself); only what is given changes (in the running one:
 *                             its end, levels nobody has reached, more młotki or one more reward anywhere) → the list + saved, topped?, handed?
 *   DELETE seasons/<n>        a coming one goes back to how it was (the ready one, or „zrobi się sam”)
 *   POST   seasons/shelf      { key, price, until? (ms | null) } „Dodaj do Sklepu” – only a thing of a season that is over;
 *                             { key, remove: true } „Zdejmij ze Sklepu” → { season, … the list }
 *   PUT    seasons/pass       { on, price (null: the standard one), percent (0: no promotion), from, until } – „Battle pass za młotki”: what the
 *                             golden path costs without Hammer+ (src/web/battlepass.js) → the list; it is `pass` in every list
 *
 *   season = { n, month, monthName („styczeń 2027”, or its days when they are not one month), state 'running' | 'coming' | 'past',
 *              name, line, theme, colors, from, until, days, setFrom · setUntil (the owner's own dates), xp { level, daily [4], each, hours,
 *              hammers, zloty, shopMax, plus }, takes (days with 90 minutes a day), auto (nobody made it), made (changed in the panel), prepared (one of the ready ones), people, finished (how many reached level 30), passes { all, hammers, offer } (battle passes),
 *              levels [{ level, free [reward], plus [reward], got { free, plus }, players (how many reached it), editable }] – up to
 *              perPlace rewards in a place; on a level that is not editable one more can still be put beside them
 *   A reward carries what the page draws: label, picture, icon – and in the archive: owners, price (what its kind usually
 *   costs), shelf { price, until, state } | null.
 */

const seasons = require('./seasons');
const shop = require('./shop');
const codes = require('./codes');
const limited = require('./limited');
const seasonThings = require('./seasonthings');
const xp = require('./seasonxp');
const battlepass = require('./battlepass');
const { dateText } = require('../lib/intl');

const rewards = () => require('../features/giveawayrewards');
const date = (ms, options) => dateText(ms, 'pl-PL', { timeZone: 'Europe/Warsaw', ...options });
/** When a season runs, in words: „styczeń 2027” for a whole month, else „20 stycznia – 14 lutego 2027”. */
function monthName(n) {
  const [from, until] = [seasons.fromOf(n), seasons.untilOf(n)];
  if (from === seasons.startOf(n) && until === seasons.startOf(n + 1)) return date(from + 15 * 86_400_000, { month: 'long', year: 'numeric' });
  const years = date(from, { year: 'numeric' }) !== date(until - 1, { year: 'numeric' });
  return `${date(from, { day: 'numeric', month: 'long', ...(years && { year: 'numeric' }) })} – ${date(until - 1, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
const THEME_NAMES = Object.freeze({ phoenix: 'Ogień (kuźnia)', ice: 'Lód (zorza)', abyss: 'Głębina (morze)', plain: 'Zwykły (złoto)' });

/** What the page needs once per answer: the pictures and, for a past season, who has what. */
function context(now, { owners = false } = {}) {
  return { now, looks: new Map([...rewards().looks().map((t) => [t.key, t]), ...rewards().seasonLooks()]), owners: owners ? shop.ownerCounts(now) : null };
}

function rewardRow(r, ctx, past) {
  if (!r) return null;
  const out = seasons.publicReward(r);
  if (r.type === 'hammers') return { ...out, label: `${r.amount} 🔨`, icon: '🔨' };
  if (r.type === 'item') return { ...out, label: out.name, icon: '🎁', ...(ctx.owners && { owners: ctx.owners.get(r.key) ?? 0 }) };
  const look = ctx.looks.get(r.key);
  const shelf = past && out.season ? shop.shelfOf(r.key) : null;
  return {
    ...out, label: look?.label ?? out.name, kindName: look?.groupName ?? '', picture: look?.picture ?? null, icon: look?.icon ?? '🎁',
    ...(ctx.owners && { owners: ctx.owners.get(r.key) ?? 0 }),
    ...(past && out.season && { price: shop.KINDS[shop.BY_KEY.get(r.key)?.priceKind]?.price ?? null, shelf: shelf && { price: shelf.price, until: shelf.until, state: limited.stateOf(shelf, ctx.now) ?? 'runs' } }),
  };
}

function row(n, ctx, { levels = true } = {}) {
  const s = seasons.season(n);
  const state = seasons.stateAt(n, ctx.now);
  const kept = seasons.stored(n);
  // (a season that is over keeps its numbers – its players' records go after a while)
  const at = s.reached ?? Object.values(seasons.playersOf(n)).reduce((list, p) => ((list[seasons.levelOf(s, p)] += 1), list), Array.from({ length: seasons.LEVELS + 1 }, () => 0));
  const reached = (level) => at.slice(level).reduce((a, b) => a + b, 0);
  const highest = at.findLastIndex((x) => x > 0);
  return {
    n, month: s.month, monthName: monthName(n), state, name: s.name, line: s.line, theme: s.theme, colors: s.colors, from: s.from, until: s.until, days: seasons.daysOf(n), setFrom: Number.isFinite(kept?.from) && !kept.begun, setUntil: Number.isFinite(kept?.until) && !kept.ended,
    xp: s.xp, takes: xp.daysAt(s.xp, 90), auto: Boolean(s.auto), made: Boolean(s.by), ready: seasons.isReady(n), prepared: Object.hasOwn(seasons.READY, n), ended: s.ended ?? null,
    people: reached(0), finished: reached(seasons.LEVELS), taken: Object.values(s.got ?? {}).reduce((a, b) => a + b, 0), passes: battlepass.countOf(n),
    ...(levels
      ? {
        levels: s.levels.map(([free, plus], i) => ({
          level: i + 1, free: free.map((r) => rewardRow(r, ctx, state === 'past')), plus: plus.map((r) => rewardRow(r, ctx, state === 'past')), got: { free: s.got?.[`f${i + 1}`] ?? 0, plus: s.got?.[`p${i + 1}`] ?? 0 },
          players: reached(i + 1), editable: state === 'coming' || (state === 'running' && i + 1 > highest),
        })),
      }
      : { last: rewardRow(s.levels.at(-1)[1][0], ctx, false), shelf: s.levels.flat(2).filter((r) => r.type === 'thing' && shop.shelfOf(r.key)).length }),
  };
}

/** Everything the tab shows. */
function overview({ owner = false, now = Date.now() } = {}) {
  const ctx = context(now);
  const n = seasons.numberAt(now);
  const running = n >= 1 && seasons.stateAt(n, now) === 'running';
  const past = running ? n - 1 : n; // (between two seasons the last one is over already)
  const coming = [...new Set([n + 1, ...seasons.known().filter((x) => x > n)])].sort((a, b) => a - b);
  const months = Array.from({ length: seasons.AHEAD }, (_, i) => n + 1 + i).filter((x) => !seasons.isReady(x)).map((x) => ({ n: x, month: seasons.monthOf(x), name: monthName(x) }));
  return {
    now, running: running ? row(n, ctx) : null, coming: coming.map((x) => row(x, ctx)), archive: Array.from({ length: past }, (_, i) => past - i).map((x) => row(x, ctx, { levels: false })),
    months, canEdit: owner, pass: battlepass.adminJson(now),
    // what a new season can give: an ordinary thing of the Sklep, a season thing not used yet, an item on a code made for it
    things: rewards().looks().filter((t) => !t.earned && t.limited?.state !== 'over'),
    pool: seasons.unused().map((t) => ctx.looks.get(t.key)).filter(Boolean),
    items: codes.items().filter((i) => i.maxPeople == null && !i.days).map((i) => ({ key: `item/${i.id}`, group: 'item', groupName: 'Przedmioty na kod', name: i.name, label: i.name, icon: '🎁', picture: codes.publicItem(i).picture ?? null, typeName: codes.kindName(i) })),
    themes: seasons.THEMES.map((id) => ({ id, name: THEME_NAMES[id] })), limits: seasons.LIMITS, standard: { xp: xp.rulesOf(null), levels: seasons.LEVELS, perPlace: seasons.PER_PLACE },
    today: limited.polishTime(`${shop.dayOf(now)} 00:00`),
    // the levels a new season starts from: what the month would get by itself
    template: seasons.automatic(0).levels.map(([free, plus]) => ({ free, plus })),
  };
}

const whole = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

/** src/web/admin.js hands over GET (before a body is read) and every change. */
async function handle(req, res, h, { arg, method, owner, log, user }) {
  const now = Date.now();
  const answer = (extra = {}) => h.send(res, 200, { ...extra, ...overview({ owner, now }) }, { 'cache-control': 'no-store' });
  const n = /^\d{1,3}$/.test(String(arg ?? '')) ? Number(arg) : null;
  if (method === 'GET') {
    if (!arg) return answer();
    if (n === null || n > seasons.numberAt(now) + seasons.AHEAD || n < 1) return h.fail(res, 404, 'Nie ma takiego sezonu.');
    return h.send(res, 200, { season: row(n, context(now, { owners: true })), canEdit: owner, now }, { 'cache-control': 'no-store' });
  }
  if (!owner) return h.fail(res, 403, 'To może zrobić tylko właściciel serwera.');
  const body = method === 'DELETE' ? {} : Object((await h.jsonBody(req)) ?? {});
  const words = (s) => `**Sezon ${s.n} „${s.name}”** (${monthName(s.n)})`;
  const NAMES = { name: 'nazwa', line: 'opis', theme: 'wygląd', colors: 'kolory', xp: 'XP', levels: 'nagrody' };

  if (method === 'POST' && !arg) {
    const wanted = Number.isInteger(body.n) ? body.n : body.month === undefined || body.month === '' ? overview({ now }).months[0]?.n : seasons.numberOf(body.month);
    if (seasons.isReady(wanted)) return h.fail(res, 409, 'Ten miesiąc ma już swój sezon – otwórz go i zmień.');
    const { season } = seasons.save(wanted, body, { by: user.id, now });
    await log(`🏅 Nowy ${words(season)}`);
    return answer({ saved: season.n });
  }
  if (method === 'PUT' && arg === 'pass') {
    battlepass.setSettings(body, { by: user.id, now });
    await log(`🏅 Battle pass: ${battlepass.words(now)}`, { coin: true });
    return answer();
  }
  if (method === 'PUT' && n !== null) {
    const before = seasons.season(n);
    const { season, topped, handed } = seasons.save(n, body, { by: user.id, now });
    const dates = before.from !== season.from || before.until !== season.until ? `trwa od ${limited.moment(season.from)} do ${limited.moment(season.until)}` : null;
    const other = Object.keys(NAMES).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(season[k])).map((k) => NAMES[k]);
    await log(`🏅 Zmieniony ${words(season)}${dates || other.length ? ` – ${[dates, other.join(', ')].filter(Boolean).join('; ')}` : ''}${topped ? ` · dopłata dla graczy: ${topped} 🔨` : ''}${handed ? ` · dołożone nagrody dla tych, którzy poziom już odebrali: ${handed}` : ''}`, { coin: Boolean(topped) });
    return answer({ saved: season.n, ...(topped && { topped }), ...(handed && { handed }) });
  }
  if (method === 'DELETE' && n !== null) {
    const before = words(seasons.season(n));
    if (!seasons.drop(n, now)) return h.fail(res, 404, 'Tego sezonu nikt nie zmieniał – nie ma czego cofać.');
    await log(`🏅 Cofnięte zmiany: ${before} – ${Object.hasOwn(seasons.READY, n) ? 'jest znów taki, jak był przygotowany' : 'zrobi się sam, z młotkami'}`);
    return answer();
  }
  if (method === 'POST' && arg === 'shelf') {
    const key = String(body.key ?? '');
    const done = seasons.shelve(key, body.remove === true ? {} : { price: whole(body.price) ?? NaN, until: whole(body.until) }, { by: user.id, now });
    const { name } = seasonThings.BY_KEY.get(key);
    const of = seasons.usedIn(key);
    await log(done ? `🏅 Rzecz z sezonu w Sklepie: **${name}** (OG – Sezon ${of}) za ${done.price} 🔨${done.until ? ` · do ${limited.moment(done.until)}` : ''}` : `🏅 Zdjęta ze Sklepu: **${name}** (OG – Sezon ${of})`, { coin: true });
    return h.send(res, 200, { season: row(of, context(now, { owners: true })), ...overview({ owner, now }) }, { 'cache-control': 'no-store' });
  }
  return h.fail(res, 404, 'Nie znaleziono');
}

/** The rules of the XP in one line. */
const rulesText = (r) => `poziom = ${r.level} XP; raz dziennie za granie: ${xp.DAILY_MINUTES.map((m, i) => `${m} min +${r.daily[i]}`).join(', ')}; co każde ${xp.EVERY} min +${r.each} (najwyżej ${r.hours} h dziennie); zakupy: 100 młotków +${r.hammers}, 1 zł +${r.zloty}, razem najwyżej ${r.shopMax} XP w sezonie; Hammer+ daje ${r.plus}% więcej; przy 90 min dziennie 30 poziomów w ${xp.daysAt(r, 90)} dni; nieodebrane nagrody rozdają się same na koniec sezonu`;

/** The season for Hammer AI (src/web/agentmore.js): one line in stan_panelu, which has to stay short; full: dzial_panelu "sezon". */
function forAgent({ full = false, now = Date.now() } = {}) {
  const n = seasons.numberAt(now);
  const s = n && seasons.stateAt(n, now) === 'running' ? row(n, context(now), { levels: full }) : null;
  const over = s ? n - 1 : n;
  const next = seasons.season(n + 1);
  const teraz = s ? `Sezon ${s.n} „${s.name}” do ${limited.moment(s.until)}` : `${n ? 'teraz żaden' : 'jeszcze żaden'} – Sezon ${next.n} „${next.name}” rusza ${limited.moment(next.from)}`;
  if (!full) return `${teraz}${s ? `, gra ${s.people}` : ''}${seasons.isReady(n + 1) ? '' : `; Sezon ${n + 1} nieprzygotowany`}`;
  return {
    teraz, ...(s && { gra: s.people, wbili_30: s.finished }),
    nastepny: `Sezon ${next.n} „${next.name}”${seasons.isReady(n + 1) ? '' : ' (nieprzygotowany – zrobi się sam, same młotki)'}`,
    zasady: rulesText((s ?? next).xp),
    battle_pass: `${battlepass.words(now)}. Otwiera złotą ścieżkę jednego sezonu bez Hammer+; może też być w ofercie albo subskrypcji${s ? `. W tym sezonie: ${s.passes.all} (za młotki ${s.passes.hammers}, z ofert ${s.passes.offer})` : ''}`,
    ...(s && { poziomy: s.levels.map((l) => `${l.level}: ${l.free.map((r) => r.label).join(' + ') || '–'} | złota: ${l.plus.map((r) => r.label).join(' + ')}`) }),
    archiwum: Array.from({ length: over }, (_, i) => over - i).slice(0, 12).map((x) => `Sezon ${x} „${seasons.nameOf(x)}”`),
    gdzie: 'Panel admina → Sklep → „Sezony” (daty od–do, młotki na poziomach, reszta nagród, cena i promocja battle passa – zmiany tylko tam)',
  };
}

module.exports = { handle, overview, row, context, monthName, forAgent };
