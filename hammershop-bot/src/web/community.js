'use strict';

/**
 * Hammer Launcher's community: friends, the FPS ranking, „Zgłoś błąd” and the screenshot gallery. The launcher's part
 * of it lives under /api/launcher/ (src/web/launcher.js hands these paths over); every call but `session` carries the
 * launcher's session in X-Hammer-Session (src/web/launcherSession.js – one Minecraft account, checked with Mojang):
 *
 *   POST   session        X-Minecraft-Token → { session, mc, name, until }
 *   GET    friends        → { me, friends: [{ mc, name, since, status, server, hosting, version, loader, place, seen }],
 *                         incoming, outgoing } – in a game `version` / `loader` are its Minecraft version and loader
 *                         and `place` 'server' | 'world' | 'hidden' ('' = not known)
 *   PUT    friends        { me: { state: 'online'|'playing', server?, hosting?, version?, loader?, place? } | null } → the same list – the
 *                         launcher's heartbeat (every minute while it is open). `me: null` = invisible: friends see it
 *                         offline. What it says is kept in memory for three minutes, never written down.
 *   POST   friends        { name } → { state: 'sent'|'friends'|'already' } – an invitation by Minecraft nickname (only
 *                         players who signed in from a launcher can be found); { action: 'accept'|'decline'|'remove'|
 *                         'cancel', mc } → the list; { action: 'call', mc, server } → { state: 'called', name } – „come
 *                         and play with me on <server>” to a friend (Hammer Client in the game); the list's `calls`
 *                         carries it for ten minutes, in memory only; { action: 'dismiss', mc } → the list without it
 *   GET    ranking?gpu=…  → the comparison for a graphics card, without sending anything
 *   POST   ranking        { avg, low1, seconds, version, loader, gpu, cpu, ramGb, renderDistance, preset } → { saved,
 *                         best, compare } – the player's best result per graphics card stays (public: nick, card, FPS)
 *   DELETE ranking        → { removed } – every result of the account out of the ranking
 *   POST   report         { text, discord?, kind?, version?, game?, system?, logs?: { launcher?, game? } } → { id, state:
 *                         'ticket'|'confirm'|'staff'|'saved', url? } – a bug report; on Discord it becomes a ticket of
 *                         its author (src/features/bugreports.js)
 *   GET    gallery        → { pictures: [the account's own, any state] }
 *   POST   gallery        { image: base64 PNG/JPEG, title, world? } → { id, state: 'pending' } – waits for the team
 *   DELETE gallery?id=…   → { removed } – one of the account's own pictures
 *
 * And for the website's pages, public:  GET /api/community/ranking?gpu=…   GET /api/community/gallery?before=…
 * and the gallery's pictures themselves under /galeria/img/<file> (approved ones only).
 *
 * Friends also write to each other – „Czat ze znajomymi”: src/web/chat.js (`chat`, `chat/room`).
 *
 * The team (the admin panel's „Społeczność” tab, src/web/admin.js) approves or rejects pictures, removes ranking
 * entries and shuts accounts out (`blocked`) – a blocked account can still play and see its friends, it just cannot
 * upload, report or invite. Everything is in data/web.json → community (src/web/store.js), the pictures in data/gallery/.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../lib/db');
const store = require('./store');
const sessions = require('./launcherSession');

const SESSION_HEADER = 'x-hammer-session';
const chat = () => require('./chat'); // „Czat ze znajomymi” – needs this file, so here only when used
const ROUTES = { session: ['POST'], friends: ['GET', 'PUT', 'POST'], ranking: ['GET', 'POST', 'DELETE'], report: ['POST'], gallery: ['GET', 'POST', 'DELETE'] };
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
const MC = /^[0-9a-f]{32}$/;
const NAME = /^\w{1,16}$/;

const problem = (status, message) => Object.assign(new Error(message), { status });
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : null);
/** One line of plain text: control and text-direction characters out, spaces squeezed, cut to `max`. */
const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** A few paragraphs of plain text (new lines kept, at most two in a row). */
const block = (v, max) =>
  typeof v === 'string'
    ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max)
    : '';

const blocked = (mc) => Boolean(own(store.communityPart('blocked', () => ({})), mc));
const BLOCKED = 'Twoje konto ma wyłączone funkcje społeczności. Jeśli to pomyłka, napisz do nas na Discordzie.';

/** The session's account → { mc, name, until }. Throws 401 (no or old session – the launcher asks for a new one). */
function signedIn(req) {
  const who = sessions.verify(req.headers[SESSION_HEADER]);
  if (!who) throw problem(401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  return who;
}

// ───────────── Friends ─────────────
const MAX_FRIENDS = 200;
const MAX_OUTGOING = 50;
const MAX_INCOMING = 100;
const ACTIVITY_MS = 3 * 60_000; // a heartbeat holds this long (the launcher sends one every minute)
const activity = new Map(); // mc → { state, server, hosting, version, loader, place, until }
const CALL_MS = 10 * 60_000; // „come and play with me” holds this long
const MAX_CALLS = 10; // per player: the newest ones
const calls = new Map(); // mc (who is asked) → Map(mc who asks → { server, at })
const SERVER = /^[\w.-]{1,100}(:\d{1,5})?$/;

const friendsOf = (mc) => {
  const all = store.communityPart('friends', () => ({}));
  if (!Object.hasOwn(all, mc)) all[mc] = { friends: {}, incoming: {}, outgoing: {} };
  const me = all[mc];
  for (const key of ['friends', 'incoming', 'outgoing']) if (!isObject(me[key])) me[key] = {};
  return me;
};
const nameOf = (mc) => sessions.player(mc)?.name || '';
const areFriends = (a, b) => Object.hasOwn(friendsOf(a).friends, b);

const VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/; // a Minecraft release: 1.21.8, 26.4.1
const GAME_LOADERS = ['fabric', 'quilt', 'forge', 'neoforge', 'vanilla'];
const PLACES = ['server', 'world', 'hidden']; // where a player in a game is – '' = not known (an older launcher)

/**
 * What a heartbeat may say: the state, a server address (when the player shares it), a world opened with e4mc – and
 * in a game its Minecraft version (`version`) and loader and where it is (`place`: 'server' | 'world' | 'hidden'), so a friend's
 * „Dołącz do gry” picks the right version. A launcher older than that sends none of them: '' (not known).
 */
function cleanActivity(me) {
  if (!isObject(me)) return null;
  const state = me.state === 'playing' ? 'playing' : 'online';
  const playing = state === 'playing';
  const server = line(me.server, 120);
  const h = isObject(me.hosting) ? me.hosting : null;
  const domain = h ? line(h.domain, 120).toLowerCase() : '';
  const hosting =
    domain && /^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/.test(domain)
      ? { domain, mc: VERSION.test(String(h.mc)) ? String(h.mc) : '', loader: GAME_LOADERS.includes(h.loader) ? h.loader : '', name: line(h.name, 60) }
      : null;
  return {
    state,
    server: playing && SERVER.test(server) ? server : '',
    hosting: playing ? hosting : null,
    version: playing && typeof me.version === 'string' && VERSION.test(me.version) ? me.version : '',
    loader: playing && GAME_LOADERS.includes(me.loader) ? me.loader : '',
    place: playing && PLACES.includes(me.place) ? me.place : '',
  };
}

function statusOf(mc, now) {
  const a = activity.get(mc);
  if (!a || a.until <= now) return { status: 'offline', server: '', hosting: null, version: '', loader: '', place: '' };
  return { status: a.state, server: a.server, hosting: a.hosting, version: a.version ?? '', loader: a.loader ?? '', place: a.place ?? '' };
}

/** Is this account's launcher open right now (in a game or not), as far as it says so itself? */
const active = (mc, now = Date.now()) => (activity.get(mc)?.until ?? 0) > now;

function friendsList(mc, now = Date.now()) {
  const me = friendsOf(mc);
  const person = (other, at) => ({ mc: other, name: nameOf(other), ...at });
  const friends = Object.entries(me.friends)
    .map(([other, since]) => ({ ...person(other, { since }), ...statusOf(other, now), seen: sessions.player(other)?.seen ?? null }))
    .sort((a, b) => rankStatus(b) - rankStatus(a) || a.name.localeCompare(b.name, 'pl'));
  const pending = (map) => Object.entries(map).map(([other, at]) => person(other, { at })).sort((a, b) => b.at - a.at);
  const asked = [...(calls.get(mc) ?? new Map())]
    .filter(([other, c]) => c.at + CALL_MS > now && Object.hasOwn(me.friends, other))
    .map(([other, c]) => person(other, { server: c.server, at: c.at }))
    .sort((a, b) => b.at - a.at);
  return { me: { mc, name: nameOf(mc) }, friends, incoming: pending(me.incoming), outgoing: pending(me.outgoing), calls: asked };
}

/** „Come and play with me on <server>” to a friend: { state, name }. */
function call(who, other, server, now = Date.now()) {
  if (blocked(who.mc)) throw problem(403, BLOCKED);
  if (!Object.hasOwn(friendsOf(who.mc).friends, other)) throw problem(404, 'Tego gracza nie ma na Twojej liście znajomych.');
  const address = line(server, 106).toLowerCase();
  if (!SERVER.test(address)) throw problem(400, 'Zaprosić można tylko na serwer (adres jak mc.przyklad.pl).');
  sweepCalls(now);
  const theirs = calls.get(other) ?? new Map();
  theirs.delete(who.mc); // the newest one goes last
  theirs.set(who.mc, { server: address, at: now });
  for (const key of [...theirs.keys()].slice(0, Math.max(0, theirs.size - MAX_CALLS))) theirs.delete(key);
  calls.set(other, theirs);
  return { state: 'called', name: nameOf(other) };
}

function sweepCalls(now) {
  if (calls.size < 10_000) return;
  for (const [mc, theirs] of calls) {
    for (const [other, c] of theirs) if (c.at + CALL_MS <= now) theirs.delete(other);
    if (!theirs.size) calls.delete(mc);
  }
}
const rankStatus = (f) => ({ playing: 2, online: 1 })[f.status] ?? 0;

function sweepActivity(now) {
  if (activity.size < 50_000) return;
  for (const [mc, a] of activity) if (a.until <= now) activity.delete(mc);
}

/** An invitation by nickname: { state, name }. */
function invite(who, name, now = Date.now()) {
  if (blocked(who.mc)) throw problem(403, BLOCKED);
  const other = sessions.playerByName(name);
  if (!other) throw problem(404, `Nie znaleźliśmy gracza „${line(name, 16)}”. Znajomy musi choć raz zalogować się w Hammer Launcherze – wtedy można go dodać po nicku.`);
  if (other.mc === who.mc) throw problem(400, 'To Twoje własne konto 🙂');
  const me = friendsOf(who.mc);
  const them = friendsOf(other.mc);
  if (Object.hasOwn(me.friends, other.mc)) return { state: 'already', name: other.name };
  if (chat().hasBlocked(who.mc, other.mc)) throw problem(409, `${other.name} jest przez Ciebie zablokowany(-a). Najpierw odblokuj tę osobę w Czacie.`);
  if (chat().hasBlocked(other.mc, who.mc)) throw problem(403, 'Tego gracza nie możesz teraz zaprosić.');
  if (Object.hasOwn(me.incoming, other.mc)) return accept(who, other.mc, now) && { state: 'friends', name: other.name }; // they asked first
  if (Object.hasOwn(me.outgoing, other.mc)) return { state: 'sent', name: other.name };
  if (Object.keys(me.friends).length >= MAX_FRIENDS) throw problem(400, `Masz już ${MAX_FRIENDS} znajomych – to limit.`);
  if (Object.keys(me.outgoing).length >= MAX_OUTGOING) throw problem(400, 'Masz za dużo wysłanych zaproszeń – poczekaj, aż ktoś odpowie, albo anuluj część z nich.');
  me.outgoing[other.mc] = now;
  them.incoming[who.mc] = now;
  // a flood of invitations must not push out the friends – only the oldest invitations go
  const waiting = Object.entries(them.incoming).sort((a, b) => a[1] - b[1]);
  for (const [mc] of waiting.slice(0, Math.max(0, waiting.length - MAX_INCOMING))) {
    delete them.incoming[mc];
    delete friendsOf(mc).outgoing[other.mc];
  }
  store.communitySave();
  return { state: 'sent', name: other.name };
}

function accept(who, other, now = Date.now()) {
  const me = friendsOf(who.mc);
  if (!Object.hasOwn(me.incoming, other)) throw problem(404, 'To zaproszenie już nie czeka.');
  if (Object.keys(me.friends).length >= MAX_FRIENDS) throw problem(400, `Masz już ${MAX_FRIENDS} znajomych – to limit.`);
  const them = friendsOf(other);
  delete me.incoming[other];
  delete them.outgoing[who.mc];
  me.friends[other] = now;
  them.friends[who.mc] = now;
  store.communitySave();
  chat().friendship(who.mc, other); // their old conversation takes messages again
  return true;
}

/** decline (an invitation to me), cancel (mine to them), remove (a friend) – all of them both ways. */
function drop(who, other) {
  const me = friendsOf(who.mc);
  const them = friendsOf(other);
  for (const key of ['friends', 'incoming', 'outgoing']) delete me[key][other];
  for (const key of ['friends', 'incoming', 'outgoing']) delete them[key][who.mc];
  calls.get(who.mc)?.delete(other);
  calls.get(other)?.delete(who.mc);
  store.communitySave();
  chat().friendship(who.mc, other);
}
/** No longer friends, no invitation either way – what blocking somebody does (src/web/chat.js). */
const unfriend = (mc, other) => drop({ mc }, other);

async function friendsRoute(req, res, method, ctx) {
  const who = signedIn(req);
  const now = Date.now();
  if (method === 'GET') return ctx.send(res, 200, friendsList(who.mc, now), { 'cache-control': 'no-store' });
  if (ctx.limited(req, 'launcher-friends', 90)) return ctx.fail(res, 429, SLOW_DOWN);
  const body = await ctx.jsonBody(req, 8 * 1024);
  if (method === 'PUT') {
    sweepActivity(now);
    const me = cleanActivity(body.me);
    if (me) activity.set(who.mc, { ...me, until: now + ACTIVITY_MS });
    else activity.delete(who.mc);
    sessions.remember(who.mc, who.name, now, { later: true }); // „ostatnio w launcherze”
    return ctx.send(res, 200, friendsList(who.mc, now), { 'cache-control': 'no-store' });
  }
  // POST: an invitation, or an answer to one
  if (typeof body.name === 'string') {
    if (ctx.limited(req, 'launcher-invite', 20)) return ctx.fail(res, 429, SLOW_DOWN);
    return ctx.send(res, 200, invite(who, body.name, now));
  }
  const other = String(body.mc ?? '').toLowerCase();
  if (!MC.test(other)) return ctx.fail(res, 400, 'Nieprawidłowe konto.');
  if (body.action === 'call') {
    if (ctx.limited(req, 'launcher-call', 20)) return ctx.fail(res, 429, SLOW_DOWN);
    return ctx.send(res, 200, call(who, other, body.server, now));
  }
  if (body.action === 'accept') accept(who, other, now);
  else if (body.action === 'dismiss') calls.get(who.mc)?.delete(other);
  else if (['decline', 'remove', 'cancel'].includes(body.action)) drop(who, other);
  else return ctx.fail(res, 400, 'Nieznana akcja.');
  return ctx.send(res, 200, friendsList(who.mc, now), { 'cache-control': 'no-store' });
}

// ───────────── The FPS ranking ─────────────
const MAX_RANKING = 20_000;
const LOADERS = ['fabric', 'quilt'];
/**
 * The name of a graphics card as one key for comparing: "NVIDIA GeForce RTX 3060 Laptop GPU" → "rtx 3060 laptop",
 * "AMD Radeon RX 6600" → "radeon rx 6600", "Intel(R) UHD Graphics 620" → "intel uhd 620".
 */
function gpuKey(name) {
  const words = String(name ?? '')
    .toLowerCase()
    .replace(/\((r|tm)\)|[®™]/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['nvidia', 'geforce', 'amd', 'ati', 'corporation', 'gpu', 'graphics', 'series', 'with', 'design', 'max', 'q'].includes(w));
  return words.join(' ').slice(0, 60);
}
const number = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** A test result as the ranking keeps it – or a 400 for anything that is not a believable one. */
function cleanResult(body, who, now) {
  const avg = number(body.avg, 1, 3000);
  const low1 = number(body.low1, 0, 3000);
  const seconds = number(body.seconds, 10, 180);
  const gpu = line(body.gpu, 80);
  const key = gpuKey(gpu);
  if (avg == null || low1 == null || low1 > avg * 1.01 || seconds == null) throw problem(400, 'Ten wynik testu FPS jest nieprawidłowy.');
  if (!key) throw problem(400, 'Launcher nie rozpoznał Twojej karty graficznej – bez niej wynik nie trafi do rankingu.');
  const version = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/.test(String(body.version)) ? String(body.version) : '';
  return {
    mc: who.mc,
    name: who.name || nameOf(who.mc),
    gpu,
    gpuKey: key,
    cpu: line(body.cpu, 80),
    ramGb: number(body.ramGb, 1, 1024) ? Math.round(body.ramGb) : null,
    version,
    loader: LOADERS.includes(body.loader) ? body.loader : '',
    renderDistance: number(body.renderDistance, 2, 64) ? Math.round(body.renderDistance) : null,
    preset: line(body.preset, 30),
    avg: Math.round(avg),
    low1: Math.round(low1),
    seconds: Math.round(seconds),
    at: now,
  };
}

const rankingAll = () => store.communityPart('ranking', () => ({}));
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
};
const publicEntry = (e) => ({ name: e.name, gpu: e.gpu, cpu: e.cpu, ramGb: e.ramGb, version: e.version, renderDistance: e.renderDistance, preset: e.preset, avg: e.avg, low1: e.low1, at: e.at });

/** How a result compares with everybody else's on the same card (and overall). */
function compare(gpu, avg = null, mc = null) {
  const key = gpuKey(gpu);
  const all = Object.values(rankingAll()).filter((e) => !blocked(e.mc));
  const same = all.filter((e) => e.gpuKey === key).sort((a, b) => b.avg - a.avg);
  const others = same.filter((e) => e.mc !== mc).map((e) => e.avg);
  const out = {
    gpu: key,
    sameGpu: { players: same.length, median: median(same.map((e) => e.avg)), best: same[0]?.avg ?? null, top: same.slice(0, 5).map(publicEntry) },
    all: { players: all.length, median: median(all.map((e) => e.avg)) },
  };
  if (avg != null) {
    out.sameGpu.rank = same.filter((e) => e.avg > avg).length + 1;
    out.sameGpu.betterThan = others.length ? Math.round((others.filter((v) => v < avg).length / others.length) * 100) : null;
  }
  return out;
}

async function rankingRoute(req, res, method, url, ctx) {
  if (method === 'GET') return ctx.send(res, 200, compare(url.searchParams.get('gpu') ?? ''), { 'cache-control': 'no-store' });
  const who = signedIn(req);
  if (ctx.limited(req, 'launcher-ranking', 10)) return ctx.fail(res, 429, SLOW_DOWN);
  const all = rankingAll();
  if (method === 'DELETE') {
    let removed = 0;
    for (const [id, e] of Object.entries(all)) if (e.mc === who.mc) (delete all[id], (removed += 1));
    store.communitySave();
    return ctx.send(res, 200, { removed });
  }
  if (blocked(who.mc)) throw problem(403, BLOCKED);
  const entry = cleanResult(await ctx.jsonBody(req, 4 * 1024), who, Date.now());
  const id = `${who.mc}:${entry.gpuKey}`;
  const before = own(all, id);
  const best = !before || entry.avg > before.avg;
  if (best) all[id] = entry;
  else before.name = entry.name; // a new nickname shows up anyway
  // over the limit the oldest results go
  const ids = Object.keys(all);
  if (ids.length > MAX_RANKING) for (const old of ids.sort((a, b) => all[a].at - all[b].at).slice(0, ids.length - MAX_RANKING)) delete all[old];
  store.communitySave();
  const kept = all[id] ?? entry;
  return ctx.send(res, 200, { saved: best, best: { avg: kept.avg, low1: kept.low1, at: kept.at }, compare: compare(entry.gpu, kept.avg, who.mc) });
}

/** For the website's ranking page: the cards with the most results, and the best players of one card (or of all). */
function publicRanking(gpu = '') {
  const all = Object.values(rankingAll()).filter((e) => !blocked(e.mc));
  const byCard = new Map();
  for (const e of all) {
    const card = byCard.get(e.gpuKey) ?? { key: e.gpuKey, label: e.gpu, results: [] };
    card.results.push(e.avg);
    byCard.set(e.gpuKey, card);
  }
  const cards = [...byCard.values()]
    .map((c) => ({ key: c.key, label: c.label, players: c.results.length, median: median(c.results), best: Math.max(...c.results) }))
    .sort((a, b) => b.players - a.players || b.median - a.median)
    .slice(0, 60);
  const key = gpuKey(gpu);
  const entries = all
    .filter((e) => !key || e.gpuKey === key)
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 100)
    .map(publicEntry);
  return { players: new Set(all.map((e) => e.mc)).size, results: all.length, cards, gpu: key || null, entries };
}

/** The admin panel: results by nickname or card, and taking one out. */
function adminRanking(q = '', limit = 200) {
  const wanted = line(q, 60).toLowerCase();
  return Object.entries(rankingAll())
    .filter(([, e]) => !wanted || e.name.toLowerCase().includes(wanted) || e.gpuKey.includes(wanted))
    .sort((a, b) => b[1].avg - a[1].avg)
    .slice(0, limit)
    .map(([id, e]) => ({ id, ...publicEntry(e), mc: e.mc, blocked: blocked(e.mc) }));
}
function removeRanking(id) {
  const all = rankingAll();
  if (!Object.hasOwn(all, id)) return false;
  delete all[id];
  store.communitySave();
  return true;
}

// ───────────── „Zgłoś błąd” ─────────────
const MAX_REPORTS = 500;
const REPORT_LIMIT = 1024 * 1024;
const LOG_MAX = 400 * 1024;
const reportsDir = () => path.join(db.dataDir, 'reports');
const reportId = () => `HL-${crypto.randomInt(1000, 10000)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
/** Sign-ins and tokens out of a log, whatever the launcher already took out. */
const scrub = (text) =>
  String(text)
    .replace(/(--accessToken\s+|access[_-]?token["'=:\s]+|authorization["'=:\s]+(bearer\s+)?|x-minecraft-token["'=:\s]+)[^\s"',}]+/gi, '$1[usunięto]')
    .replace(/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/g, '[usunięto]')
    .replace(/\bHP1\.[\w.-]{20,}/g, '[usunięto]')
    .replace(/\bHL1\.[\w.-]{20,}/g, '[usunięto]');

/** The report's text file: what the player wrote, the computer, and both logs (for the ticket and for the team). */
function reportFile(report, logs) {
  const parts = [`Zgłoszenie ${report.id} · ${new Date(report.at).toISOString()}`, `Konto Minecraft: ${report.name || '?'} (${report.mc})`, `Launcher: ${report.version || '?'}`, report.game ? `Gra: ${report.game}` : null, '', report.text, ''];
  if (report.system) parts.push('── Komputer ──', ...Object.entries(report.system).map(([k, v]) => `${k}: ${v}`), '');
  for (const [label, text] of [['Log launchera', logs.launcher], ['Log gry', logs.game]]) if (text) parts.push(`── ${label} ──`, text, '');
  return parts.filter((p) => p !== null).join('\n');
}

async function reportRoute(req, res, ctx) {
  const who = signedIn(req);
  if (ctx.limited(req, 'launcher-report', 4) || ctx.limited(req, 'launcher-report-hour', 12, 3_600_000)) return ctx.fail(res, 429, 'Wysłano już kilka zgłoszeń – odczekaj chwilę.');
  if (blocked(who.mc)) throw problem(403, BLOCKED);
  const body = await ctx.jsonBody(req, REPORT_LIMIT);
  const text = block(body.text, 2000);
  if (text.length < 10) return ctx.fail(res, 400, 'Opisz problem w kilku słowach (co najmniej 10 znaków).');
  const system = {};
  if (isObject(body.system)) for (const [k, v] of Object.entries(body.system).slice(0, 12)) if (/^\w{1,20}$/.test(k) && (typeof v === 'string' || typeof v === 'number')) system[k] = line(String(v), 120);
  const logs = {};
  if (isObject(body.logs)) for (const key of ['launcher', 'game']) if (typeof body.logs[key] === 'string') logs[key] = scrub(body.logs[key].slice(-LOG_MAX));
  const report = {
    id: reportId(),
    mc: who.mc,
    name: who.name || nameOf(who.mc),
    text,
    kind: ['bug', 'crash', 'idea', 'other'].includes(body.kind) ? body.kind : 'bug',
    discord: line(body.discord, 40).replace(/^@/, ''),
    version: line(body.version, 40),
    game: line(body.game, 80),
    system,
    at: Date.now(),
    state: 'saved',
    hasLogs: Boolean(logs.launcher || logs.game),
  };
  fs.mkdirSync(reportsDir(), { recursive: true });
  const file = path.join(reportsDir(), `${report.id}.txt`);
  fs.writeFileSync(file, reportFile(report, logs));
  const list = store.communityPart('reports', () => []);
  list.unshift(report);
  for (const old of list.splice(MAX_REPORTS)) fs.rmSync(path.join(reportsDir(), `${old.id}.txt`), { force: true });
  store.communitySave();
  // On Discord: a ticket of its author, or a question in their DMs, or the team's channel (src/features/bugreports.js).
  let delivered = null;
  try {
    delivered = await Promise.race([Promise.resolve(ctx.bugReport?.(report, file)), new Promise((resolve) => setTimeout(() => resolve(null), 15_000).unref?.())]);
  } catch (err) {
    console.warn('[community] zgłoszenie', report.id, err?.message ?? err);
  }
  if (delivered?.state) updateReport(report.id, { state: delivered.state, url: delivered.url ?? null });
  return ctx.send(res, 200, { id: report.id, state: delivered?.state ?? 'saved', url: delivered?.url ?? null });
}

const reportList = () => store.communityPart('reports', () => []);
const getReport = (id) => reportList().find((r) => r.id === id) ?? null;
const reportPath = (id) => (/^HL-\d{4}[0-9A-F]{2}$/.test(String(id)) ? path.join(reportsDir(), `${id}.txt`) : null);
function updateReport(id, patch) {
  const r = getReport(id);
  if (!r) return null;
  Object.assign(r, patch, { id: r.id });
  store.communitySave();
  return r;
}
/** Who confirmed on Discord that a launcher account is theirs (bug reports) – links[mc] = Discord user ID. */
const linkOf = (mc) => own(store.communityPart('links', () => ({})), mc);
function setLink(mc, userId) {
  store.communityPart('links', () => ({}))[mc] = String(userId);
  store.communitySave();
}

// ───────────── The gallery ─────────────
const GALLERY_LIMIT = 6 * 1024 * 1024; // the JSON with the picture in base64
const PICTURE_MAX = 4 * 1024 * 1024;
const MAX_PENDING = 5; // pictures of one account waiting for the team
const PER_DAY = 10;
const MAX_GALLERY = 3000;
const galleryDir = () => path.join(db.dataDir, 'gallery');
const galleryAll = () => store.communityPart('gallery', () => []);
const getPicture = (id) => galleryAll().find((p) => p.id === id) ?? null;
const pictureUrl = (p) => `/galeria/img/${p.file}`;
const FILE = /^g_[0-9a-f]{12}\.(png|jpg)$/;

/** The size of a PNG or a JPEG from its own header → { type, width, height } | null (anything else is refused). */
function pictureInfo(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString('latin1', 12, 16) === 'IHDR') return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      const size = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'jpg', height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      if (size < 2) return null;
      i += 2 + size;
    }
  }
  return null;
}

async function galleryRoute(req, res, method, url, ctx) {
  const who = signedIn(req);
  const mine = () => galleryAll().filter((p) => p.mc === who.mc);
  const view = (p) => ({ id: p.id, title: p.title, world: p.world, state: p.state, at: p.at, url: p.state === 'approved' ? pictureUrl(p) : null, note: p.note || null });
  if (method === 'GET') return ctx.send(res, 200, { pictures: mine().map(view) }, { 'cache-control': 'no-store' });
  if (method === 'DELETE') {
    const p = getPicture(String(url.searchParams.get('id') ?? ''));
    if (!p || p.mc !== who.mc) return ctx.fail(res, 404, 'Nie ma takiego zrzutu.');
    removePicture(p.id);
    return ctx.send(res, 200, { removed: true });
  }
  if (ctx.limited(req, 'launcher-gallery', 6)) return ctx.fail(res, 429, SLOW_DOWN);
  if (blocked(who.mc)) throw problem(403, BLOCKED);
  const now = Date.now();
  if (mine().filter((p) => p.state === 'pending').length >= MAX_PENDING) return ctx.fail(res, 429, `Masz już ${MAX_PENDING} zrzutów czekających na sprawdzenie – poczekaj, aż zespół je obejrzy.`);
  if (mine().filter((p) => now - p.at < 86_400_000).length >= PER_DAY) return ctx.fail(res, 429, `Dziś wysłano już ${PER_DAY} zrzutów – wróć jutro.`);
  const body = await ctx.jsonBody(req, GALLERY_LIMIT);
  const raw = typeof body.image === 'string' ? body.image.replace(/^data:image\/(png|jpeg);base64,/, '') : '';
  const bytes = /^[A-Za-z0-9+/=\s]+$/.test(raw) ? Buffer.from(raw, 'base64') : Buffer.alloc(0);
  if (!bytes.length || bytes.length > PICTURE_MAX) return ctx.fail(res, bytes.length ? 413 : 400, bytes.length ? 'Ten zrzut jest za duży (limit to 4 MB).' : 'Brakuje zrzutu ekranu.');
  const info = pictureInfo(bytes);
  if (!info) return ctx.fail(res, 400, 'To nie jest zrzut ekranu w formacie PNG ani JPG.');
  if (info.width < 320 || info.height < 180 || info.width > 7680 || info.height > 4320) return ctx.fail(res, 400, 'Zrzut musi mieć od 320×180 do 7680×4320 pikseli.');
  const title = line(body.title, 80);
  if (title.length < 2) return ctx.fail(res, 400, 'Nadaj zrzutowi krótki tytuł.');
  const id = `g_${crypto.randomBytes(6).toString('hex')}`;
  const file = `${id}.${info.type}`;
  fs.mkdirSync(galleryDir(), { recursive: true });
  fs.writeFileSync(path.join(galleryDir(), file), bytes);
  const picture = { id, mc: who.mc, name: who.name || nameOf(who.mc), title, world: line(body.world, 60), file, width: info.width, height: info.height, bytes: bytes.length, state: 'pending', at: now };
  const list = galleryAll();
  list.unshift(picture);
  for (const old of list.splice(MAX_GALLERY)) fs.rmSync(path.join(galleryDir(), old.file), { force: true });
  store.communitySave();
  await Promise.resolve(ctx.galleryAdded?.(picture)).catch(() => null); // the team hears about it on Discord
  return ctx.send(res, 200, { id, state: 'pending' });
}

/** For the website's gallery page: the approved pictures, newest first, 24 at a time (`before` = the last one's time). */
function publicGallery(before = null) {
  const at = Number(before);
  const list = galleryAll().filter((p) => p.state === 'approved' && !blocked(p.mc) && (!(at > 0) || p.at < at));
  return {
    pictures: list.slice(0, 24).map((p) => ({ id: p.id, title: p.title, world: p.world, name: p.name, at: p.at, width: p.width, height: p.height, url: pictureUrl(p) })),
    more: list.length > 24,
  };
}
/** A picture's file on the disk for /galeria/img/<file> – only an approved one (the panel sees the rest its own way). */
function publicPictureFile(file) {
  if (!FILE.test(String(file))) return null;
  const p = galleryAll().find((x) => x.file === file);
  if (!p || p.state !== 'approved' || blocked(p.mc)) return null;
  const full = path.join(galleryDir(), p.file);
  return fs.existsSync(full) ? full : null;
}
const pictureFile = (id) => {
  const p = getPicture(id);
  const full = p && path.join(galleryDir(), p.file);
  return full && fs.existsSync(full) ? full : null;
};
function setPictureState(id, state, { by = null, note = '' } = {}) {
  const p = getPicture(id);
  if (!p || !['approved', 'rejected', 'pending'].includes(state)) return null;
  Object.assign(p, { state, by, decidedAt: Date.now(), note: line(note, 200) });
  store.communitySave();
  return p;
}
function removePicture(id) {
  const list = galleryAll();
  const i = list.findIndex((p) => p.id === id);
  if (i === -1) return false;
  const [p] = list.splice(i, 1);
  fs.rmSync(path.join(galleryDir(), p.file), { force: true });
  store.communitySave();
  return true;
}
/** The panel's list: { pictures (one state, newest first), counts }. */
function adminGallery(state = 'pending', limit = 200) {
  const list = galleryAll();
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const p of list) counts[p.state] = (counts[p.state] ?? 0) + 1;
  return { counts, pictures: list.filter((p) => p.state === state).slice(0, limit).map((p) => ({ ...p, blocked: blocked(p.mc) })) };
}

// ───────────── Blocked accounts ─────────────
function setBlocked(mc, on, { by = null, reason = '' } = {}) {
  if (!MC.test(String(mc))) return false;
  const all = store.communityPart('blocked', () => ({}));
  if (on) all[mc] = { at: Date.now(), by, reason: line(reason, 200), name: nameOf(mc) };
  else delete all[mc];
  store.communitySave();
  return true;
}
const blockedList = () => Object.entries(store.communityPart('blocked', () => ({}))).map(([mc, b]) => ({ mc, ...b, name: b.name || nameOf(mc) }));

// ───────────── What a player profile shows (src/web/profiles.js) ─────────────
/** The account's best FPS test result on any card → { avg, low1, gpu, at } | null (none for a blocked account). */
function bestResult(mc) {
  if (blocked(mc)) return null;
  let best = null;
  for (const e of Object.values(rankingAll())) if (e.mc === mc && (!best || e.avg > best.avg)) best = e;
  return best && { avg: best.avg, low1: best.low1, gpu: best.gpu, at: best.at };
}
/** The account's approved gallery pictures, newest first, as the gallery page shows them (none for a blocked account). */
function picturesOf(mc) {
  if (blocked(mc)) return [];
  return galleryAll()
    .filter((p) => p.mc === mc && p.state === 'approved')
    .map((p) => ({ id: p.id, title: p.title, world: p.world, at: p.at, width: p.width, height: p.height, url: pictureUrl(p) }));
}
/** How many friends the account has in the launcher. */
const friendCount = (mc) => Object.keys(own(store.communityPart('friends', () => ({})), mc)?.friends ?? {}).length;

/** Numbers for the panel's overview. */
function overview() {
  const c = store._state().community ?? {};
  return {
    players: Object.keys(c.players ?? {}).length,
    friendships: Math.round(Object.values(c.friends ?? {}).reduce((sum, f) => sum + Object.keys(f.friends ?? {}).length, 0) / 2),
    online: [...activity.values()].filter((a) => a.until > Date.now()).length,
    ranking: Object.keys(c.ranking ?? {}).length,
    reports: (c.reports ?? []).length,
    pending: (c.gallery ?? []).filter((p) => p.state === 'pending').length,
  };
}

// ───────────── The router ─────────────
/**
 * The launcher's community paths under /api/launcher/ (launcher.js calls it before its own routes). ctx: { send, fail,
 * limited, jsonBody, minecraftProfile, bugReport, galleryAdded }. → true when the path was one of these.
 */
async function api(route, req, res, url, method, ctx) {
  if (!Object.hasOwn(ROUTES, route)) return false;
  if (!ROUTES[route].includes(method)) return ctx.fail(res, 405, 'Niedozwolona metoda'), true;
  if (route === 'session') {
    if (ctx.limited(req, 'launcher-session', 10)) return ctx.fail(res, 429, SLOW_DOWN), true;
    const token = String(req.headers['x-minecraft-token'] ?? '').trim();
    if (!token || token.length > 4096) return ctx.fail(res, 400, 'Brakuje logowania Minecraft (nagłówek X-Minecraft-Token).'), true;
    const account = await ctx.minecraftProfile(token);
    return ctx.send(res, 200, sessions.issue(account), { 'cache-control': 'no-store' }), true;
  }
  if (route === 'friends') await friendsRoute(req, res, method, ctx);
  else if (route === 'ranking') await rankingRoute(req, res, method, url, ctx);
  else if (route === 'report') await reportRoute(req, res, ctx);
  else if (route === 'gallery') await galleryRoute(req, res, method, url, ctx);
  return true;
}

module.exports = {
  ROUTES, SESSION_HEADER, api, gpuKey, compare, publicRanking, adminRanking, removeRanking, publicGallery, publicPictureFile, pictureFile, pictureInfo,
  adminGallery, setPictureState, removePicture, getPicture, setBlocked, blockedList, blocked, unfriend, overview, getReport, updateReport, reportPath, reportList, linkOf, setLink, scrub, friendsList,
  active, bestResult, picturesOf, friendCount, pictureUrl, line, block, nameOf, areFriends,
  _activity: activity, ACTIVITY_MS,
};
