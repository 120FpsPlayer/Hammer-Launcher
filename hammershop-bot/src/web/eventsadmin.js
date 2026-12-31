'use strict';

/**
 * /admin → „Discord” → „Wydarzenia” (the owner, 31 December): the random missions – on or off, how many a week, what each gives –,
 * what is drawn for this week and the next one, the owner's own events, and what was before with how many people did it. Everybody
 * who may open the panel sees it (also the plan – the team keeps it to itself); only the owner changes anything, because it gives
 * młotki. The rules are in src/web/events.js, the page is web/public/assets/admin-events.js.
 *
 *   GET    events           { now, canEdit, settings, limits, waits (the launcher version it waits for | null), season (one runs), running [row],
 *                           plan [row] (random, to come), coming [row] (the owner's), history [row], week { sum (młotki planned this week), max } }
 *   PUT    events/settings  { on?, perWeek?, plays? { 20 | 30 | 45 | 60: { on?, hammers?, xp? } }, double? { on?, hours? } }
 *   POST   events/random    „Zrób nową losową teraz”
 *   POST   events           { title, text?, from, until, minutes?, hammers?, xp?, ping? }
 *   PUT    events/<id>      the same fields (the owner's), or { from } – the hour of a planned random mission
 *   DELETE events/<id>      „Usuń” / „Zakończ teraz”
 * Every answer is the whole list again. After a change Discord (the calendar, #📅 wydarzenia) follows at once – `changed`.
 */

const events = require('./events');
const limited = require('./limited');

const HISTORY = 60;

function overview({ owner = false, now = Date.now() } = {}) {
  const list = events.list().map((e) => events.row(e, now));
  const by = (state, source = null) => list.filter((e) => e.state === state && (!source || e.source === source)).sort((a, b) => a.from - b.from);
  const week = events.weekOf(now);
  return {
    now, canEdit: owner, settings: events.settings(),
    limits: { ...events.LIMITS, plays: events.MINUTES, reward: events.MAX_REWARD, week: events.WEEK_MAX },
    waits: events.waits(), running: by('running'), plan: by('coming', 'random'), coming: by('coming', 'owner'), history: events.history(now).slice(0, HISTORY),
    week: { from: week, sum: events.weekBudget(week), max: events.WEEK_MAX },
  };
}

/** Discord hears of it at once (src/features/events.js) – in the background, never failing the answer. */
const follow = () => Promise.resolve().then(() => require('../features/events').soon()).catch((err) => console.warn('[wydarzenia]', err?.message ?? err));
const when = (e) => `${limited.moment(e.from)} – ${limited.moment(e.until)}`;
const gives = (e) => (events.hasTask(e) ? ` · ${e.kind === 'play' && e.title ? `zagraj ${events.minutesText(e.minutes)} → ` : ''}${events.rewardText(e)}` : '');

/** src/web/admin.js hands over GET (before a body is read) and every change. */
async function handle(req, res, h, { arg, method, owner, log, user }) {
  const answer = (extra = {}) => h.send(res, 200, { ...extra, ...overview({ owner }) }, { 'cache-control': 'no-store' });
  if (method === 'GET') return arg ? h.fail(res, 404, 'Nie znaleziono') : answer();
  if (!owner) return h.fail(res, 403, 'To może zrobić tylko właściciel serwera.');
  const body = method === 'DELETE' ? {} : Object((await h.jsonBody(req)) ?? {});
  if (method === 'PUT' && arg === 'settings') {
    const before = events.settings();
    const s = events.setSettings(body);
    if (JSON.stringify(before) !== JSON.stringify(s)) await log(s.on ? `📅 Losowe misje: ${s.perWeek} w tygodniu${before.on ? '' : ' (włączone)'} – plan wylosowany od nowa` : '📅 Losowe misje wyłączone');
    follow();
    return answer({ saved: true });
  }
  if (method === 'POST' && arg === 'random') {
    const e = events.randomNow({ by: user.id });
    await log(`📅 Losowa misja z panelu: **${events.titleOf(e)}** – ${events.rewardText(e)}, do ${limited.moment(e.until)}`, { coin: true });
    follow();
    return answer({ made: events.row(e) });
  }
  if (method === 'POST' && !arg) {
    const e = events.create(body, { by: user.id });
    await log(`📅 Nowe wydarzenie: **${events.titleOf(e)}** (${when(e)})${gives(e)}`, { coin: true });
    follow();
    return answer({ made: events.row(e) });
  }
  if (method === 'PUT' && arg) {
    const e = events.edit(arg, body);
    await log(`📅 Zmienione wydarzenie: **${events.titleOf(e)}** (${when(e)})${gives(e)}`, { coin: true });
    follow();
    return answer({ saved: e.id });
  }
  if (method === 'DELETE' && arg) {
    const { event, stopped } = events.remove(arg);
    const sum = events.sumsOf(event);
    await log(stopped ? `📅 Zakończone przed czasem: **${events.titleOf(event)}**${events.hasTask(event) ? ` – nagrodę ma ${sum.done} graczy (${sum.hammers} 🔨)` : ''}` : `📅 Usunięte z planu: **${events.titleOf(event)}** (${when(event)})`, { coin: true });
    follow();
    return answer({ removed: event.id, stopped });
  }
  return h.fail(res, 404, 'Nie znaleziono');
}

/** For Hammer AI (src/web/agentmore.js): one line in stan_panelu; full: dzial_panelu "wydarzenia". */
function forAgent({ full = false, now = Date.now() } = {}) {
  const o = overview({ now });
  const words = (e) => `${e.title}${e.rewardText ? ` → ${e.rewardText}` : ''}`;
  const teraz = o.running.map((e) => `${words(e)} (do ${limited.moment(e.until)})`).join('; ') || 'nic';
  if (!full) return `${teraz === 'nic' ? 'teraz nic nie trwa' : `trwa: ${teraz}`}; losowe misje ${o.settings.on ? `${o.settings.perWeek}/tydz.` : 'wyłączone'}`;
  return {
    teraz, losowe_misje: o.settings.on ? `${o.settings.perWeek} w tygodniu, start między ${events.FROM_HOUR}:00 a ${events.TO_HOUR}:00` : 'wyłączone',
    ...(o.waits && { czeka: `losowe misje ruszą, gdy opublikowany będzie launcher ${o.waits}` }),
    plan_dla_zespolu: o.plan.map((e) => `${limited.moment(e.from)}: ${words(e)}`), wydarzenia_wlasciciela: o.coming.map((e) => `${when(e)}: ${words(e)}`),
    ostatnie: o.history.slice(0, 8).map((e) => `${e.title}: zrobiło ${e.done}, wypłacone ${events.hammersText(e.given)}`),
    limity: `najwyżej ${events.MAX_REWARD} młotków za misję i ${events.WEEK_MAX} za cały tydzień`,
    gdzie: 'Panel admina → Discord → Wydarzenia (zmienia tylko właściciel)',
  };
}

module.exports = { handle, overview, forAgent };
