'use strict';

/**
 * „Głosowanie” – /glosowanie (Hammer Launcher's own site; the owner, 23 December: „Głosowanie: gracze wybierają, co
 * dodasz następne”). The owner puts up a few ideas in /admin → „Głosowanie”, players signed in with Discord pick the
 * ones they want, and the page keeps what won and whether it is there already („Robimy”, „Już jest”).
 *
 * One voting runs at a time. A Discord account has one vote: up to `picks` ideas, and it can change its mind until the
 * end. The results of a running voting are shown only after voting (so nobody just follows the leader) – before that a
 * visitor sees how many people voted. Votes hold only the Discord id and the picks; nobody ever sees who voted for what,
 * the panel neither.
 *
 * poll = { id, title, text, picks (1–MAX_PICKS), end (ms) | null (until the owner closes it), options [{ id, icon (an
 *   emoji), title, text, area ('client' | 'launcher' | 'site' | 'discord' | null), state (null | 'doing' | 'done') }],
 *   votes { <discordId>: { picks [option ids], at } }, createdAt, createdBy, closedAt | null }
 *
 * The site:   GET /api/vote · POST /api/vote { poll, picks [ids] } ([] takes the vote back)
 * The panel:  GET votes · POST votes {…} · PUT votes/<id> {…} · POST votes/<id>/close · POST votes/<id>/state { option,
 *             state } · DELETE votes/<id>  (src/web/admin.js; changes: the owner only)
 */

const crypto = require('node:crypto');
const store = require('./store');

const PREFIX = '/api/vote';
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;
const MAX_PICKS = 5;
const MAX_POLLS = 40;
const SHOWN_PAST = 6;
const MAX_LENGTH_MS = 120 * 86_400_000;
const MIN_LENGTH_MS = 3_600_000;
const LIMITS = { title: 70, text: 240, option: 60, optionText: 160, icon: 16 };
const AREAS = { client: 'W grze', launcher: 'W launcherze', site: 'Na stronie', discord: 'Na Discordzie' };
const STATES = { doing: 'Robimy', done: 'Już jest' };
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';

const problem = (status, message) => Object.assign(new Error(message), { status });
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const newId = (prefix, bytes = 5) => `${prefix}_${crypto.randomBytes(bytes).toString('hex')}`;
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const all = () => store.communityPart('polls', () => []);
const get = (id) => all().find((p) => p.id === String(id)) ?? null;
const isOver = (p, now = Date.now()) => Boolean(p.closedAt) || (p.end != null && now >= p.end);
/** The voting that runs now, or null. */
const running = (now = Date.now()) => all().find((p) => !isOver(p, now)) ?? null;
const endOf = (p) => (p.closedAt && (p.end == null || p.closedAt < p.end) ? p.closedAt : p.end);

/** The ideas with their votes, the most votes first (a tie: the owner's order). */
function standings(p) {
  const counts = new Map(p.options.map((o) => [o.id, 0]));
  for (const v of Object.values(p.votes)) for (const id of v.picks) if (counts.has(id)) counts.set(id, counts.get(id) + 1);
  return p.options.map((o, i) => ({ ...o, i, votes: counts.get(o.id) })).sort((a, b) => b.votes - a.votes || a.i - b.i);
}

const optionJson = (o) => ({ id: o.id, icon: o.icon, title: o.title, text: o.text, area: o.area ? AREAS[o.area] ?? null : null, state: o.state ?? null, stateName: o.state ? STATES[o.state] : null });

/** A voting as the page gets it. mine: the visitor's picks | null. */
function pollJson(p, userId, now = Date.now()) {
  const over = isOver(p, now);
  const mine = userId && Object.hasOwn(p.votes, userId) ? p.votes[userId].picks : null;
  const people = Object.keys(p.votes).length;
  const open = over || Boolean(mine?.length);
  const list = open ? standings(p) : p.options;
  const most = open ? list[0]?.votes ?? 0 : 0;
  return {
    id: p.id, title: p.title, text: p.text, picks: p.picks, end: endOf(p) ?? null, over, people,
    results: open,
    mine: mine ?? [],
    options: list.map((o) => ({
      ...optionJson(o),
      // percent: of the people who voted (with more picks than one the bars do not add up to 100)
      ...(open && { votes: o.votes, percent: people ? Math.round((o.votes / people) * 100) : 0, first: over && most > 0 && o.votes === most }),
    })),
  };
}

/** GET /api/vote → { signedIn, now, poll | null, past [ended votings, the newest first] } */
function publicJson(user, now = Date.now()) {
  const id = user ? String(user.id) : null;
  const current = running(now);
  return {
    signedIn: Boolean(user),
    now,
    poll: current ? pollJson(current, id, now) : null,
    past: all().filter((p) => isOver(p, now) && Object.keys(p.votes).length).sort((a, b) => endOf(b) - endOf(a)).slice(0, SHOWN_PAST).map((p) => pollJson(p, id, now)),
  };
}

function vote(user, pollId, picks, now = Date.now()) {
  const p = get(pollId);
  if (!p) throw problem(404, 'Tego głosowania już nie ma – odśwież stronę.');
  if (isOver(p, now)) throw problem(409, 'To głosowanie już się skończyło.');
  if (!Array.isArray(picks) || picks.length > MAX_OPTIONS) throw problem(400, 'Wybierz pomysły z listy.');
  const chosen = [...new Set(picks.map(String))];
  if (chosen.some((id) => !p.options.some((o) => o.id === id))) throw problem(400, 'Lista pomysłów się zmieniła – odśwież stronę.');
  if (chosen.length > p.picks) throw problem(400, p.picks === 1 ? 'Możesz wybrać jeden pomysł.' : `Możesz wybrać najwyżej ${p.picks}.`);
  if (chosen.length) p.votes[String(user.id)] = { picks: chosen, at: now };
  else delete p.votes[String(user.id)];
  store.communitySave();
}

async function api(req, res, url, ctx) {
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  if (url.pathname.replace(/\/+$/, '') !== PREFIX) return ctx.fail(res, 404, 'Nie znaleziono');
  if (ctx.limited(req, 'vote', 120)) return ctx.fail(res, 429, SLOW_DOWN);
  const user = ctx.userOf(req);
  if (method === 'POST') {
    if (!ctx.originOk(req)) return ctx.fail(res, 403, 'Żądanie odrzucone.');
    if (!user) return ctx.fail(res, 401, 'Najpierw zaloguj się przez Discord.');
    if (ctx.limited(req, 'vote-write', 20)) return ctx.fail(res, 429, SLOW_DOWN);
    const body = await ctx.jsonBody(req);
    if (!isObject(body)) return ctx.fail(res, 400, 'Wyślij dane jako obiekt JSON.');
    vote(user, body.poll, body.picks);
  } else if (method !== 'GET') return ctx.fail(res, 405, 'Niedozwolona metoda');
  return ctx.send(res, 200, publicJson(user), { 'cache-control': 'no-store' });
}

// ───────────── The admin panel ─────────────
/** The ideas from the form → clean options; an idea that keeps its id keeps its votes and its state. */
function cleanOptions(given, previous = []) {
  if (!Array.isArray(given)) throw problem(400, 'Wpisz pomysły do głosowania.');
  const out = [];
  for (const raw of given.slice(0, MAX_OPTIONS + 1)) {
    const o = Object(raw);
    const title = line(o.title, LIMITS.option);
    if (!title) continue;
    const old = previous.find((x) => x.id === String(o.id ?? ''));
    if (out.some((x) => x.title.toLowerCase() === title.toLowerCase())) throw problem(400, `Pomysł „${title}” jest na liście dwa razy.`);
    out.push({
      id: old && !out.some((x) => x.id === old.id) ? old.id : newId('o', 4),
      icon: line(o.icon, LIMITS.icon) || '✨',
      title,
      text: line(o.text, LIMITS.optionText),
      area: Object.hasOwn(AREAS, String(o.area)) ? String(o.area) : null,
      state: old?.state ?? null,
    });
  }
  if (out.length < MIN_OPTIONS) throw problem(400, `Wpisz przynajmniej ${MIN_OPTIONS} pomysły.`);
  if (out.length > MAX_OPTIONS) throw problem(400, `W jednym głosowaniu może być najwyżej ${MAX_OPTIONS} pomysłów.`);
  return out;
}

function fields(body, now, previous = null) {
  const title = line(body.title, LIMITS.title);
  if (!title) throw problem(400, 'Wpisz tytuł głosowania.');
  const end = body.end === null || body.end === undefined || body.end === '' ? null : Number(body.end);
  if (end !== null && !Number.isFinite(end)) throw problem(400, 'Podaj poprawną datę końca.');
  if (end !== null && end !== previous?.end) {
    if (end < now + MIN_LENGTH_MS) throw problem(400, 'Głosowanie musi trwać przynajmniej godzinę.');
    if (end > now + MAX_LENGTH_MS) throw problem(400, 'Głosowanie może trwać najwyżej 120 dni.');
  }
  const options = cleanOptions(body.options, previous?.options);
  const picks = Number(body.picks ?? previous?.picks ?? 1);
  if (!Number.isInteger(picks) || picks < 1 || picks > MAX_PICKS) throw problem(400, `Jeden gracz może wybrać od 1 do ${MAX_PICKS} pomysłów.`);
  if (picks >= options.length) throw problem(400, 'Gracz musi wybierać – pozwól mu zaznaczyć mniej pomysłów, niż jest na liście.');
  return { title, text: line(body.text, LIMITS.text), end, options, picks };
}

function create(body, by, now = Date.now()) {
  if (running(now)) throw problem(409, 'Jedno głosowanie już trwa – zakończ je, zanim zaczniesz następne.');
  const p = { id: newId('v'), ...fields(Object(body), now), votes: {}, createdAt: now, createdBy: by ?? null, closedAt: null };
  const list = all();
  list.unshift(p);
  // the oldest ended ones go first when the list is full
  while (list.length > MAX_POLLS) list.pop();
  store.communitySave();
  return p;
}

function update(id, body, now = Date.now()) {
  const p = get(id);
  if (!p) throw problem(404, 'Nie ma takiego głosowania.');
  if (isOver(p, now)) throw problem(409, 'To głosowanie już się skończyło.');
  Object.assign(p, fields(Object(body), now, p));
  // votes for an idea taken off the list, or more picks than allowed now, go
  const ids = new Set(p.options.map((o) => o.id));
  for (const [who, v] of Object.entries(p.votes)) {
    v.picks = v.picks.filter((x) => ids.has(x)).slice(0, p.picks);
    if (!v.picks.length) delete p.votes[who];
  }
  store.communitySave();
  return p;
}

function close(id, now = Date.now()) {
  const p = get(id);
  if (!p) throw problem(404, 'Nie ma takiego głosowania.');
  if (isOver(p, now)) throw problem(409, 'To głosowanie już się skończyło.');
  p.closedAt = now;
  store.communitySave();
  return p;
}

/** „Robimy” / „Już jest” on an idea (null takes it off) → { poll, option } */
function setState(id, optionId, state) {
  const p = get(id);
  const o = p?.options.find((x) => x.id === String(optionId));
  if (!o) throw problem(404, 'Nie ma takiego pomysłu.');
  if (state !== null && !Object.hasOwn(STATES, String(state))) throw problem(400, 'Nieznany stan pomysłu.');
  o.state = state;
  store.communitySave();
  return { poll: p, option: o };
}

function remove(id) {
  const list = all();
  const i = list.findIndex((p) => p.id === String(id));
  if (i < 0) throw problem(404, 'Nie ma takiego głosowania.');
  const [gone] = list.splice(i, 1);
  store.communitySave();
  return gone;
}

/** The panel's tab: every voting with its numbers – never who voted. */
function adminJson(now = Date.now()) {
  const rows = all().map((p) => ({
    id: p.id, title: p.title, text: p.text, picks: p.picks, end: p.end, endedAt: isOver(p, now) ? endOf(p) : null, over: isOver(p, now), createdAt: p.createdAt,
    people: Object.keys(p.votes).length,
    options: standings(p).map((o) => ({ id: o.id, icon: o.icon, title: o.title, text: o.text, area: o.area, areaName: o.area ? AREAS[o.area] : null, state: o.state ?? null, votes: o.votes, order: o.i })),
  }));
  return { polls: rows, running: running(now)?.id ?? null, areas: AREAS, states: STATES, limits: LIMITS, max: { options: MAX_OPTIONS, picks: MAX_PICKS } };
}

/** The panel's routes (src/web/admin.js): votes, votes/<id>, votes/<id>/close, votes/<id>/state. */
async function admin(req, res, h, { arg, method, body, ownerOnly, log, user }) {
  const done = () => h.send(res, 200, adminJson(), { 'cache-control': 'no-store' });
  if (method === 'GET') return arg ? h.fail(res, 404, 'Nie znaleziono') : done();
  ownerOnly();
  const [id, action] = String(arg ?? '').split('/');
  if (!id && method === 'POST') {
    const p = create(body, user.id);
    await log(`🗳️ Nowe głosowanie: **${p.title}** (${p.options.map((o) => o.title).join(', ')})`);
    return done();
  }
  if (id && !action && method === 'PUT') {
    const p = update(id, body);
    await log(`🗳️ Zmieniono głosowanie: **${p.title}**`);
    return done();
  }
  if (id && !action && method === 'DELETE') {
    const p = remove(id);
    await log(`🗑️ Usunięto głosowanie: **${p.title}**`);
    return done();
  }
  if (action === 'close' && method === 'POST') {
    const p = close(id);
    const top = standings(p)[0];
    await log(`🗳️ Zakończono głosowanie: **${p.title}**${top?.votes ? ` – wygrało „${top.title}” (${top.votes} gł.)` : ''}`);
    return done();
  }
  if (action === 'state' && method === 'POST') {
    const { option } = setState(id, Object(body).option, Object(body).state ?? null);
    await log(`🗳️ Pomysł „${option.title}”: ${option.state ? STATES[option.state] : 'bez oznaczenia'}`);
    return done();
  }
  return h.fail(res, 405, 'Niedozwolona metoda');
}

module.exports = { PREFIX, AREAS, STATES, LIMITS, MAX_OPTIONS, MAX_PICKS, all, get, running, isOver, standings, publicJson, vote, api, create, update, close, setState, remove, adminJson, admin };
