'use strict';

/**
 * „Rozdania” (the owner, 26 December: „przycisk, który daje ją każdemu teraz po naciśnięciu”) – the owner gives a thing (or
 * a few: any look, a title to earn, an item on a code, młotki 🔨, Hammer+) to everybody at once, to the players of the last
 * days, to who came before a date, to who has Hammer+, or to chosen nicknames. /admin → „Przedmioty”.
 *
 * It needs no code and nothing to click for the player: it is on the Minecraft account the moment the button is pressed,
 * like a prize. Launcher 2.0.6 shows a window „Prezent dla Ciebie!” (forAccount → GET /api/launcher/items → `gifts`); an older
 * one simply has the thing in the wardrobe.
 *
 * Notify (optional; the owner, 27 December: „żeby powiadomienie przyszło, że dostałeś prezent … nawet w tle lub nawet gra …
 * i że możesz dodać wiadomość … box, którego klikasz, czy chcesz”) – a note in the corner of the player's screen while the
 * launcher runs, also in the background and above a game (launcher 2.1.1, overlaynote.js), with the owner's title and words.
 * Who has Znajomi switched on hears of it within seconds (chat.js answers their waiting question – lastFor), the rest with
 * the news feed's ten minutes; whoever's computer is off sees it at the next start.
 *
 * Until (optional) – „nowi też”: whoever comes to the launcher up to that moment gets it as well, by itself (onPlayer – the
 * launcher's own question for its items). That is „do którego dnia można go odebrać”.
 *
 * „Prezent na start” (the owner, 30 December: „każdy, kto zainstaluje pierwszy raz i dołączy, dostaje Hammer+ na parę dni … można
 * edytować i wybrać … i czy ta funkcja jest on czy off”) – the same thing with a switch in place of a date: while it is on, every
 * Minecraft account that signs in to the launcher for the first time gets it, once and for all (setWelcome, below). What it gives
 * may change at any time: the running one ends and a new one goes on, and nobody gets two.
 *
 * Kept in the shop's data, next to the wallets it writes to – one file, one save, so a stop in between cannot give twice:
 *
 *   store.shop().drops = [{ id (10 hex), name (what the player reads), text, parts [part] (as a gift code's –
 *     src/web/giftcodes.js), who { type: 'all' | 'active' | 'before' | 'plus' | 'nicks', days?, before? (ms) }, until (ms) |
 *     null, quiet (no window in the launcher), notify { title, text } | null, at, by, got { mc: { at, r, nick?, why? } }, undone? (ms) }]
 *     (a „Prezent na start” has welcome: true and who { type: 'new', since } – accounts first seen from then on)
 *   store.shop().welcome = { on, name, text, parts, notify, since (ms, when it was switched on) | null, drop (the running one's id) | null, at, by }
 *   r: one letter per part, in their order – g given, h had it already, f failed (tried again when the player comes),
 *   x taken back („Cofnij”).
 */

const crypto = require('node:crypto');
const store = require('./store');
const shop = require('./shop');
const codes = require('./codes');
const giftcodes = require('./giftcodes');
const { moment } = require('./limited');

const rewardsLib = () => require('../features/giveawayrewards');

const TYPES = ['all', 'active', 'before', 'plus', 'nicks'];
const MAX_DROPS = 300; // over it the oldest finished ones go (what was given stays)
const MAX_NICKS = 100;
const MAX_ACTIVE_DAYS = 365;
const MAX_AHEAD_MS = 3 * 366 * 86_400_000;
const SHOWN_MS = 30 * 86_400_000; // how long a launcher that comes back still shows the window
const SHOWN = 5;
const RETRY_MS = 30 * 86_400_000; // how long a part that failed is tried again
const NOTIFY = Object.freeze({ title: 30, text: 120 }); // what the note has room for: one line and three (measured in the launcher's note.html)
const NOTIFY_FROM = '2.1.1'; // the launcher that shows it

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const MC = /^[0-9a-f]{32}$/;

const list = () => (Array.isArray(store.shop().drops) ? store.shop().drops : []);
function all() {
  const d = store.shop(true);
  if (!Array.isArray(d.drops)) d.drops = [];
  return d.drops;
}
const byId = (id) => list().find((d) => d.id === String(id ?? '')) ?? null;
/** New players still get it. */
const open = (drop, now = Date.now()) => !drop.undone && (drop.until === null ? drop.welcome === true : now < drop.until);

/** Every account the website knows: whoever signed in to the launcher, and every wallet. [{ mc, name, seen, first }] – the longest here first. */
function players() {
  const known = store.communityPeek('players') ?? {};
  const out = Object.entries(known).map(([mc, p]) => ({ mc, name: p.name || '', seen: p.seen ?? 0, first: p.first ?? p.seen ?? 0 }));
  for (const [mc, w] of Object.entries(store.shop().wallets ?? {})) if (!Object.hasOwn(known, mc)) out.push({ mc, name: w.nick || '', seen: 0, first: 0 });
  return out.filter((p) => MC.test(p.mc)).sort((a, b) => a.first - b.first);
}

/** Whom it is for, from the panel → checked. */
function cleanWho(raw, now) {
  const w = Object(raw);
  if (!TYPES.includes(w.type)) throw problem(400, 'Wybierz, komu to dać.');
  if (w.type === 'active') {
    const days = Number(w.days);
    if (!Number.isInteger(days) || days < 1 || days > MAX_ACTIVE_DAYS) throw problem(400, `Aktywni w ostatnich dniach: liczba od 1 do ${MAX_ACTIVE_DAYS}.`);
    return { type: 'active', days };
  }
  if (w.type === 'before') {
    const before = Number(w.before);
    if (!Number.isFinite(before) || before <= 0) throw problem(400, 'Wybierz dzień, przed którym gracz musiał zalogować się pierwszy raz.');
    return { type: 'before', before: Math.min(Math.round(before), now + MAX_AHEAD_MS) };
  }
  return { type: w.type };
}
/** Is this player one of those it is for? (nicks: only the accounts named when it was made) */
function fits(who, p, { at, plusOf }) {
  if (who.type === 'all') return true;
  if (who.type === 'active') return p.seen >= at - who.days * 86_400_000;
  if (who.type === 'before') return p.first > 0 && p.first < who.before;
  if (who.type === 'plus') return Boolean(plusOf?.(p.mc));
  if (who.type === 'new') return p.first >= who.since; // „Prezent na start”
  return false;
}
/** In words, after „Dla:”. */
function whoText(who, count = null) {
  if (who.type === 'all') return 'wszyscy gracze launchera';
  if (who.type === 'active') return `gracze z ostatnich ${who.days} dni`;
  if (who.type === 'before') return `gracze, którzy zalogowali się przed: ${moment(who.before)}`;
  if (who.type === 'plus') return 'gracze z aktywnym Hammer+';
  if (who.type === 'new') return 'każdy, kto pierwszy raz zaloguje się w launcherze';
  return count === 1 ? 'jeden gracz' : 'wybrani gracze';
}

/** Who gets it when the button is pressed: the known players that fit, or the accounts named. accounts: [{ mc, name }] (nicks). */
function audience(who, { accounts = [], plusOf = null, now = Date.now() } = {}) {
  if (who.type === 'nicks') return [...new Map(accounts.filter((a) => MC.test(String(a?.mc))).map((a) => [a.mc, { mc: a.mc, name: line(a.name, 16) }])).values()];
  return players().filter((p) => fits(who, p, { at: now, plusOf }));
}

/** The note above the player's windows: { title, text } – empty ones: the launcher says it in its own words · null: no note. */
const cleanNotify = (raw) => (raw && typeof raw === 'object' ? { title: line(raw.title, NOTIFY.title), text: line(raw.text, NOTIFY.text) } : null);
/** The player hears of it: a window, a note, or both. */
const told = (drop) => !drop.quiet || Boolean(drop.notify);

/** The form, checked → { name, text, parts, who, until, quiet, notify } */
function clean(body, now) {
  const b = Object(body);
  const parts = giftcodes.cleanParts(b.parts);
  const who = cleanWho(b.who, now);
  let until = null;
  if (who.type !== 'nicks' && b.until !== undefined && b.until !== null && b.until !== '') {
    until = Number(b.until);
    if (!Number.isFinite(until) || until <= now) throw problem(400, 'Nowi gracze do kiedy: wybierz datę w przyszłości.');
    if (until > now + MAX_AHEAD_MS) throw problem(400, 'Nowi gracze do kiedy: najdalej za trzy lata.');
    until = Math.round(until);
  }
  return { name: line(b.name, 60) || 'Prezent od Hammer Launchera', text: line(b.text, 200), parts, who, until, quiet: b.quiet === true, notify: cleanNotify(b.notify) };
}
const itemOf = (part) => (part.type === 'thing' ? codes.findItem(/^item\/([0-9a-f]{10})$/.exec(part.key)?.[1] ?? '') : null);

/**
 * What would happen, before anything does → { people, had (they have every look of it already), short: [{ name, left }] (an
 * item with fewer pieces than people), hammers (altogether), whoText }.
 */
function preview(body, { accounts = [], plusOf = null, now = Date.now() } = {}) {
  const d = clean(body, now);
  const who = audience(d.who, { accounts, plusOf, now });
  const looks = d.parts.filter((p) => p.type === 'thing').map((p) => p.key);
  const only = looks.length === d.parts.length;
  let had = 0;
  if (only) for (const p of who) if (looks.every((key) => shop.heldKeys(p.mc, now, { forGood: true }).has(key))) had += 1;
  const short = [];
  for (const part of d.parts) {
    const item = itemOf(part);
    const left = item?.maxPeople != null ? Math.max(0, item.maxPeople - item.owners.length) : null;
    if (left !== null && left < who.length - had) short.push({ name: item.name, left });
  }
  return {
    people: who.length, had, short, hammers: d.parts.reduce((n, p) => n + (p.type === 'hammers' ? p.amount : 0), 0) * who.length,
    plus: d.parts.some((p) => p.type === 'plus'), words: giftcodes.partsWords(d.parts), whoText: whoText(d.who, who.length), until: d.until,
  };
}

const busy = new Set(); // "dropId:mc" while it is being given
/** Everything of a drop this account has not got yet. → true when something was given now */
async function give(drop, account, { grantPlus = null, now = Date.now() } = {}) {
  const lock = `${drop.id}:${account.mc}`;
  if (busy.has(lock)) return false;
  busy.add(lock);
  try {
    const before = Object.hasOwn(drop.got, account.mc) ? drop.got[account.mc] : null;
    const rec = before ?? { at: now, r: '-'.repeat(drop.parts.length), ...(account.name && { nick: account.name }) };
    drop.got[account.mc] = rec; // (before anything is given: a second question at the same moment finds it)
    const put = (i, letter) => (rec.r = rec.r.slice(0, i) + letter + rec.r.slice(i + 1));
    let fresh = false;
    delete rec.why;
    for (const [i, part] of drop.parts.entries()) {
      if (!'-f'.includes(rec.r[i])) continue;
      try {
        if (part.type === 'hammers') {
          shop.giveHammers(account, part.amount, drop.name, { now: rec.at });
          put(i, 'g');
        } else if (part.type === 'thing') {
          // (an edition that ended between the drop and this player's coming is over for them too)
          const given = shop.giveThing(account, part.key, { now: rec.at, wonAt: rec.at });
          put(i, given.had ? 'h' : 'g');
        } else {
          const r = typeof grantPlus === 'function' ? await grantPlus({ mc: account.mc, nick: account.name || account.mc, days: part.days, ref: `drop:${drop.id}:${account.mc}`, now }) : null;
          if (!r) throw problem(503, 'Hammer+ wyda bot, gdy połączy się z Discordem.');
          put(i, r.had ? 'h' : 'g');
        }
        fresh ||= rec.r[i] === 'g';
      } catch (err) {
        put(i, 'f');
        rec.why = line(err?.message ?? err, 160);
      }
    }
    store.saveShop();
    return fresh;
  } finally {
    busy.delete(lock);
  }
}

/**
 * „Daj teraz”: everybody it is for gets it. accounts: the ones named (who.type 'nicks' – looked up by the caller);
 * grantPlus: as giftcodes.redeem's. → { drop, people (it was given to), had, failed }
 */
async function create(body, { by = null, accounts = [], plusOf = null, grantPlus = null, now = Date.now() } = {}) {
  const d = clean(body, now);
  const who = audience(d.who, { accounts, plusOf, now });
  if (!who.length && !d.until) throw problem(409, d.who.type === 'nicks' ? 'Wpisz choć jeden nick.' : 'Nikt nie pasuje do tego wyboru – nie ma komu tego dać.');
  const drop = { id: crypto.randomBytes(5).toString('hex'), ...d, at: now, by: by ? String(by) : null, got: {} };
  const drops = all();
  drops.unshift(drop);
  while (drops.length > MAX_DROPS) {
    const i = drops.map((x) => !open(x, now)).lastIndexOf(true);
    if (i <= 0) break;
    drops.splice(i, 1);
  }
  store.saveShop();
  for (const p of who) await give(drop, p, { grantPlus, now });
  try {
    store.flush(); // on the disk before the panel says „gotowe”
  } catch (err) {
    console.warn('[rozdania] zapis:', err.message);
  }
  return { drop, ...counts(drop) };
}

/**
 * A player came (the launcher asks for its items): the open drops that are for them, and parts that failed before.
 * → the names of what came now
 */
async function onPlayer(account, { grantPlus = null, plusOf = null, now = Date.now() } = {}) {
  if (!MC.test(String(account?.mc ?? ''))) return [];
  const came = [];
  for (const drop of [...list()].reverse()) {
    if (drop.undone) continue;
    const rec = Object.hasOwn(drop.got, account.mc) ? drop.got[account.mc] : null;
    if (rec ? !/[-f]/.test(rec.r) || now - rec.at > RETRY_MS : !open(drop, now)) continue;
    if (!rec) {
      if (drop.welcome && list().some((d) => d.welcome && Object.hasOwn(d.got, account.mc))) continue; // one start, one present
      const known = store.communityPeek('players')?.[account.mc];
      // (somebody who comes now is active; who has never been here came just now)
      if (!fits(drop.who, { mc: account.mc, seen: now, first: known?.first ?? known?.seen ?? now }, { at: now, plusOf })) continue;
    }
    if (await give(drop, { mc: account.mc, name: line(account.name, 16) }, { grantPlus, now })) came.push(drop.name);
  }
  return came;
}

// ───────────── „Prezent na start” ─────────────

const WELCOME_RUNS = 'To jest włączony „Prezent na start” – zmienisz go albo wyłączysz w zakładce Gracze → Prezent na start.';
const WELCOME_NAME = 'Prezent na start';
const NO_WELCOME = Object.freeze({ on: false, name: WELCOME_NAME, text: '', parts: [], notify: null, since: null, drop: null, at: null, by: null });
const welcome = () => ({ ...NO_WELCOME, ...store.shop().welcome });
const sameParts = (a, b) => JSON.stringify(a.map((p) => [p.type, p.key ?? p.amount ?? p.days])) === JSON.stringify(b.map((p) => [p.type, p.key ?? p.amount ?? p.days]));

/** As the panel shows it: the switch, what it gives, how many got it so far. */
function welcomeJson(now = Date.now()) {
  const w = welcome();
  const mine = list().filter((d) => d.welcome);
  return {
    on: w.on, name: w.name, text: w.text, parts: w.parts.map((p) => ({ ...p, label: rewardsLib().partLabel(p) })), notify: w.notify ? { ...w.notify } : null, since: w.on ? w.since : null, at: w.at, by: w.by,
    drop: w.on ? w.drop : null, people: mine.reduce((n, d) => n + (d.undone ? 0 : counts(d).people), 0),
    // since the start of this very set – and what could not be given, with the reason
    now: w.on && byId(w.drop) ? counts(byId(w.drop)) : null, last: mine.reduce((max, d) => Math.max(max, ...Object.values(d.got).map((r) => r.at)), 0) || null,
  };
}

/**
 * The owner saves it: { on?, name?, text?, parts?, notify? } – what is not named stays. Switched on (or given other things while it is
 * on), a new drop runs from here; switched off, it stops and the set waits for the next time. → welcomeJson
 */
function setWelcome(body, { by = null, now = Date.now() } = {}) {
  const b = Object(body);
  const was = welcome();
  const w = {
    ...was,
    ...(b.on !== undefined && { on: b.on === true }),
    ...(b.name !== undefined && { name: line(b.name, 60) || WELCOME_NAME }),
    ...(b.text !== undefined && { text: line(b.text, 200) }),
    ...(b.notify !== undefined && { notify: cleanNotify(b.notify) }),
    ...(b.parts !== undefined && { parts: Array.isArray(b.parts) && b.parts.length ? giftcodes.cleanParts(b.parts) : [] }),
    at: now, by: by ? String(by) : null,
  };
  if (w.on && !w.parts.length) throw problem(400, 'Wybierz, co dostaje nowy gracz: Hammer+, młotki albo rzecz.');
  const drops = all();
  const running = drops.find((d) => d.id === was.drop && d.welcome && open(d, now)) ?? null;
  if (running && w.on && sameParts(running.parts, w.parts)) Object.assign(running, { name: w.name, text: w.text, notify: w.notify });
  else {
    if (running) running.until = now;
    w.drop = null;
    w.since = w.on ? (running && was.since) || now : null; // (another set, the same start: who came a second ago is still new)
    if (w.on) {
      const drop = { id: crypto.randomBytes(5).toString('hex'), name: w.name, text: w.text, parts: w.parts, who: { type: 'new', since: w.since }, until: null, quiet: false, notify: w.notify, welcome: true, at: now, by: w.by, got: {} };
      drops.unshift(drop);
      w.drop = drop.id;
    }
  }
  store.shop(true).welcome = w;
  store.saveShop();
  return welcomeJson(now);
}

const RESULT = { g: 'granted', h: 'had' };
/**
 * What the launcher shows as „Prezent dla Ciebie!”: the account's newest drops that gave it something – in a gift code's shape,
 * with notify { title, text } for the note, and window: false when there is only the note (a launcher that knows no notes
 * would open its window instead, so it is not told).
 */
function forAccount(mc, now = Date.now(), { launcher = null } = {}) {
  const notes = Boolean(launcher) && !shop.olderThan(launcher, NOTIFY_FROM);
  const out = [];
  for (const drop of list()) {
    if (out.length >= SHOWN) break;
    const rec = Object.hasOwn(drop.got, mc) ? drop.got[mc] : null;
    if (!rec || (drop.quiet && !(drop.notify && notes)) || drop.undone || !rec.r.includes('g') || now - rec.at > SHOWN_MS) continue;
    const parts = {};
    for (const [i, p] of drop.parts.entries()) {
      if (!RESULT[rec.r[i]]) continue;
      const n = itemOf(p)?.owners.find((o) => o.mc === mc)?.n; // the piece's number
      parts[rewardsLib().partKey(p)] = { status: RESULT[rec.r[i]], name: rewardsLib().partWords(p), ...(p.type === 'hammers' && { amount: p.amount }), ...(n && { n }) };
    }
    const r = giftcodes.resultOf({ code: '', name: drop.name, parts: drop.parts }, { mc, parts }, { already: false });
    out.push({ id: drop.id, text: drop.text, at: rec.at, ...(drop.notify && { notify: { ...drop.notify } }), ...(drop.quiet && { window: false }), ...r });
  }
  return out;
}

/** When something was last given (ms; null = never) – public: it names nobody and nothing, the launcher only asks again. */
const newestAt = () => list().reduce((max, d) => (!d.undone && told(d) && d.at > (max ?? 0) ? d.at : max), null);
/** When this very account was last given something it is told about (ms | null) – chat.js puts it into the answer the launcher waits for. */
const lastFor = (mc) => list().reduce((max, d) => {
  const rec = !d.undone && told(d) && Object.hasOwn(d.got, mc) ? d.got[mc] : null;
  return rec?.r.includes('g') && rec.at > (max ?? 0) ? rec.at : max;
}, null);

function counts(drop) {
  const c = { people: 0, had: 0, failed: 0, why: null };
  for (const rec of Object.values(drop.got)) {
    if (rec.r.includes('g')) c.people += 1;
    else if (rec.r.includes('h') && !/[-f]/.test(rec.r)) c.had += 1;
    if (/[-f]/.test(rec.r)) {
      c.failed += 1;
      c.why ??= rec.why ?? null;
    }
  }
  return c;
}
/** One drop as the panel lists it. */
function row(drop, now = Date.now()) {
  const c = counts(drop);
  return {
    id: drop.id, name: drop.name, text: drop.text, parts: drop.parts.map((p) => rewardsLib().partLabel(p)), keys: drop.parts.filter((p) => p.type === 'thing').map((p) => p.key),
    who: drop.who, whoText: whoText(drop.who, Object.keys(drop.got).length), until: drop.until, quiet: Boolean(drop.quiet), notify: drop.notify ? { ...drop.notify } : null, at: drop.at, by: drop.by ?? null, undone: drop.undone ?? null,
    ...(drop.welcome && { welcome: true }),
    state: drop.undone ? 'undone' : open(drop, now) ? 'open' : drop.until ? 'over' : 'done', ...c, plus: drop.parts.some((p) => p.type === 'plus'), hammers: drop.parts.some((p) => p.type === 'hammers'),
  };
}
const rows = (now = Date.now()) => list().map((d) => row(d, now));
/** Who got it, the newest first – the panel's „Kto dostał”. */
const peopleOf = (id) => Object.entries(byId(id)?.got ?? {})
  .map(([mc, rec]) => ({ mc, nick: rec.nick || store.communityPeek('players')?.[mc]?.name || '', at: rec.at, status: /[-f]/.test(rec.r) ? 'failed' : rec.r.includes('g') ? 'given' : rec.r.includes('h') ? 'had' : 'taken', why: rec.why ?? null }))
  .sort((a, b) => b.at - a.at);

/** The panel's change of a drop: { name?, text?, quiet?, notify? ({ title, text } | null), until? (ms | null) } or { end: true } (new players no more). */
function edit(id, body = {}, { now = Date.now() } = {}) {
  const drop = all().find((d) => d.id === String(id));
  if (!drop) throw problem(404, 'Nie ma takiego rozdania – odśwież stronę.');
  if (drop.undone) throw problem(409, 'To rozdanie jest cofnięte.');
  if (drop.welcome && open(drop, now)) throw problem(409, WELCOME_RUNS);
  if (body.end === true) {
    if (!open(drop, now)) throw problem(409, 'Nowi gracze już go nie dostają.');
    drop.until = now;
  } else {
    if (body.until !== undefined) {
      if (drop.welcome) throw problem(400, 'Nowym graczom daje „Prezent na start” – włącz go w jego zakładce.');
      if (drop.who.type === 'nicks') throw problem(400, 'To było dla wybranych nicków – daj to innym osobnym przyciskiem.');
      const until = body.until === null || body.until === '' ? null : Number(body.until);
      if (until !== null && (!Number.isFinite(until) || until <= now || until > now + MAX_AHEAD_MS)) throw problem(400, 'Nowi gracze do kiedy: wybierz datę w przyszłości (najdalej za trzy lata).');
      drop.until = until === null ? (drop.until === null ? null : now) : Math.round(until);
    }
    if (body.name !== undefined) drop.name = line(body.name, 60) || drop.name;
    if (body.text !== undefined) drop.text = line(body.text, 200);
    if (body.quiet !== undefined) drop.quiet = body.quiet === true;
    if (body.notify !== undefined) drop.notify = cleanNotify(body.notify);
  }
  store.saveShop();
  return drop;
}

/**
 * „Cofnij”: what this drop gave goes away again – only what came from it (a thing had before, or got since, stays), of the
 * młotki what is still in the wallet; Hammer+ stays (a code already works in the launcher). → { drop, things, people, hammers }
 */
function undo(id, { now = Date.now() } = {}) {
  const drop = all().find((d) => d.id === String(id));
  if (!drop) throw problem(404, 'Nie ma takiego rozdania – odśwież stronę.');
  if (drop.undone) throw problem(409, 'To rozdanie jest już cofnięte.');
  if (drop.welcome && open(drop, now)) throw problem(409, WELCOME_RUNS);
  const taken = { things: 0, people: 0, hammers: 0 };
  drop.undone = now; // (first: nobody gets it any more while it is being taken)
  for (const [mc, rec] of Object.entries(drop.got)) {
    let any = false;
    for (const [i, part] of drop.parts.entries()) {
      if (rec.r[i] !== 'g' || part.type === 'plus') continue;
      if (part.type === 'hammers') {
        const amount = Math.min(part.amount, shop.balanceOf(mc));
        if (amount > 0) taken.hammers -= shop.grant({ mc, name: rec.nick || '' }, -amount, { note: `Cofnięte: ${drop.name}`, now }).amount;
      } else {
        const item = itemOf(part);
        const mine = item?.owners.find((o) => o.mc === mc);
        if (item ? !(mine && mine.at === rec.at && codes.takeBack(item.id, mc)) : !shop.takeThing(mc, part.key, { at: rec.at })) continue;
        taken.things += 1;
      }
      rec.r = rec.r.slice(0, i) + 'x' + rec.r.slice(i + 1);
      any = true;
    }
    if (any) taken.people += 1;
  }
  store.saveShop();
  return { drop, ...taken };
}

module.exports = { welcomeJson, setWelcome, NOTIFY, NOTIFY_FROM, lastFor, TYPES, MAX_NICKS, MAX_ACTIVE_DAYS, SHOWN_MS, list, byId, open, players, audience, preview, create, onPlayer, forAccount, newestAt, counts, row, rows, peopleOf, edit, undo, whoText };
