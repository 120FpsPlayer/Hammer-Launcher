'use strict';

/**
 * „Mój serwer” under its own name (the owner, 25 December: „(nazwa serwera).hammerclient.com”). A server made in the
 * launcher runs on the player's computer and has a public address of the player's own free playit.gg account –
 * „happy-otter.tun.ply.gg”. Here it gets a name on this site's domain that leads there:
 *
 *   moj-survival.hammerclient.com  →  happy-otter.tun.ply.gg
 *
 * Only a signpost: one DNS record in Cloudflare, the game's traffic goes to playit.gg and never through this server.
 * The record is `_minecraft._tcp.<name>.<domain>` – the one Minecraft asks for when somebody types an address without a
 * port, and nothing but Minecraft does: the name cannot open a web page or take mail. When playit.gg has such a record
 * of its own, ours is an alias of it (CNAME) and follows it by itself; otherwise ours names the host and the port (SRV).
 *
 *   GET    /api/launcher/server-address   → { domain, max } – 404 when the owner has not set this up
 *   PUT    /api/launcher/server-address   X-Hammer-Session, { name, target, auto?, drop? } → { name, address, fresh }
 *            auto: a name that is taken or not allowed becomes a free one like it (the first start of a server);
 *            without it the answer is a refusal, 409 with `suggest`. drop: the server's name from before, given back.
 *            fresh: the record was made or changed just now – DNS needs a few seconds.
 *   DELETE /api/launcher/server-address   X-Hammer-Session, { name } → { ok } – the server is gone
 *
 * The launcher says it again at every start; a name nobody started for FREE_DAYS goes back (Cloudflare's free plan holds
 * 200 records). What the owner takes away in the panel (/admin → Polecane serwery) cannot be taken again.
 *
 * .env: CLOUDFLARE_DNS_TOKEN (a token that may edit the DNS of this one domain and read its zone – never written anywhere else), SERVER_DOMAIN
 * (without it: the domain of PUBLIC_URL), CLOUDFLARE_ZONE_ID (without it: found by the domain's name, which needs the token's Zone – Zone – Read).
 *
 * store.serverAddresses() = { names { <name>: { mc, nick, target, type, record (Cloudflare's id), at, seen } },
 *                             blocked { <name>: at } }
 */

const dns = require('node:dns').promises;
const store = require('./store');
const chatfilter = require('../features/chatfilter');

const MAX_NAME = 24;
const MIN_NAME = 3;
const PER_ACCOUNT = 3;
const MAX_NAMES = 150; // of the zone's 200 records: the site, the mail and whatever comes later need theirs
const FREE_DAYS = 30;
const TIGHT_DAYS = 7; // no room left: a name nobody started for a week gives way
const TTL = 120; // seconds – a changed address is known everywhere after two minutes
const NOTE = 'Hammer Launcher – Moj serwer'; // the comment of our records in Cloudflare: only these are ever changed
const LIMIT = 2048;
const DAY = 86_400_000;

// (a launcher reads any 5xx as „the website is not there”, so what is said to the player comes as a 409)
const problem = (status, message, extra = {}) => Object.assign(new Error(message), { status, extra });
const OFF = 'Własne adresy serwerów nie są jeszcze włączone.';
const LATER = 'Nie udało się teraz ustawić tego adresu – launcher spróbuje ponownie.';
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';

/* ── settings ── */
const token = () => (process.env.CLOUDFLARE_DNS_TOKEN || '').trim();
const apiRoot = () => (process.env.CLOUDFLARE_API_BASE || 'https://api.cloudflare.com/client/v4').trim().replace(/\/+$/, '');
function domain() {
  const own = (process.env.SERVER_DOMAIN || '').trim().toLowerCase();
  if (own) return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(own) ? own : null;
  try {
    const host = new URL(require('../env').env.web.publicUrl).hostname.replace(/^www\./, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}
const ready = () => Boolean(token() && domain());

/* ── names ── */
const LETTERS = { ł: 'l', ß: 'ss', đ: 'd', ø: 'o', æ: 'ae', œ: 'oe', ı: 'i' };
/** „Żółty Smok!” → „zolty-smok”. The launcher does the same (src/renderer/js/domainname.js – kept equal by a test). */
const cleanName = (text) =>
  String(text ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[łßđøæœı]/g, (c) => LETTERS[c])
    .replace(/['’`´]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_NAME)
    .replace(/-+$/, '');

/** Our own examples (the site, the help, the pictures): given to nobody, or strangers would come to that player's server. */
const EXAMPLES = ['moj-survival', 'survival-z-ekipa'];
/** Names that would look like a part of the site or like somebody official. */
const RESERVED = new Set('www api admin administrator mail smtp imap pop pop3 ftp sftp ssh vpn dns ns ns1 ns2 ns3 cdn static assets img status update updates download pobierz pomoc support help sklep shop store pay platnosci login konto account panel agent jarvis bot discord blog forum dev test staging beta alpha autodiscover autoconfig webmail cpanel mc play graj lobby hub node launcher client klient mod moderator ceo staff root localhost host hosting playit'.split(' '));
const OFFICIAL = /hammer|oficjaln|official|mojang|microsoft|minecraftnet/;
const OWNER = () => require('./titles').OWNER.mc;
/** Why this name cannot be given to this account (one sentence) – null when it can. */
function refused(name, mc) {
  if (name.length < MIN_NAME) return `Adres musi mieć co najmniej ${MIN_NAME} znaki: litery, cyfry i myślniki.`;
  if (Object.hasOwn(data().blocked, name)) return 'Tego adresu nie można użyć – wybierz inny.';
  if (mc !== OWNER() && (RESERVED.has(name) || EXAMPLES.includes(name) || OFFICIAL.test(name.replace(/-/g, '')))) return 'Ten adres jest zajęty przez stronę Hammer Launchera – wybierz inny.';
  if ([name, name.replace(/-/g, ' '), name.replace(/-/g, '')].some((t) => chatfilter.findBadWord(t))) return 'Tego adresu nie można użyć – wybierz inny.';
  return null;
}

/** The address a player's server has at playit.gg: { host, port } | null for anything else. */
function cleanTarget(text) {
  const m = /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){1,4}(?:ply\.gg|joinmc\.link|playit\.gg))(?::(\d{1,5}))?$/.exec(String(text ?? '').trim().toLowerCase());
  if (!m || m[1].length > 200 || (m[2] && !(Number(m[2]) >= 1 && Number(m[2]) <= 65535))) return null;
  return { host: m[1], port: m[2] ? Number(m[2]) : null };
}
const textOf = (t) => (t.port ? `${t.host}:${t.port}` : t.host);

const data = () => store.serverAddresses();
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : null);

/* ── Cloudflare ── */
let health = { ok: null, at: null, text: null }; // what the last answer was – the panel's „Połączenia”
let zone = null; // { token, domain, id }
let known = null; // { at, records } – the zone's records, for a minute

/** One request to Cloudflare → its `result`. Its own words go to the console only – never the token, never to a player. */
async function cloudflare(method, route, body) {
  let answer = null;
  let status = 0;
  try {
    const res = await fetch(`${apiRoot()}${route}`, {
      method,
      headers: { authorization: `Bearer ${token()}`, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    });
    status = res.status;
    answer = await res.json().catch(() => null);
  } catch {
    // no connection, no answer in time
  }
  if (answer?.success) {
    health = { ok: true, at: Date.now(), text: null };
    return answer;
  }
  const first = answer?.errors?.[0] ?? {};
  const code = Number(first.code) || 0;
  if (method === 'DELETE' && status === 404) return { result: null };
  const text =
    status === 401 || status === 403 || code === 9109 || code === 10000
      ? 'Cloudflare nie przyjął klucza (CLOUDFLARE_DNS_TOKEN) – zrób nowy z szablonu „Edit zone DNS” dla tej domeny i dodaj w nim drugie uprawnienie: Zone – Zone – Read.'
      : code === 81045 || code === 81044
        ? 'W Cloudflare skończyło się miejsce na wpisy DNS tej domeny.'
        : `Cloudflare nie odpowiedział poprawnie (${status || 'brak połączenia'}).`;
  health = { ok: false, at: Date.now(), text };
  console.warn(`[adresy] Cloudflare ${method} ${route.replace(/\/zones\/\w+/, '/zones/…')}: ${status} ${code} ${String(first.message ?? '').slice(0, 160)}`);
  throw problem(409, LATER, { code });
}

async function zoneId() {
  const set = (process.env.CLOUDFLARE_ZONE_ID || '').trim();
  if (/^[0-9a-f]{32}$/i.test(set)) return set.toLowerCase();
  if (zone && zone.token === token() && zone.domain === domain()) return zone.id;
  // the zone may be the domain itself or the one above it (SERVER_DOMAIN=mc.hammerclient.com)
  const parts = domain().split('.');
  for (let i = 0; i <= parts.length - 2; i += 1) {
    const { result } = await cloudflare('GET', `/zones?name=${parts.slice(i).join('.')}`);
    if (result?.[0]?.id) {
      zone = { token: token(), domain: domain(), id: result[0].id };
      return zone.id;
    }
  }
  health = { ok: false, at: Date.now(), text: `Ten klucz Cloudflare nie widzi domeny ${domain()} – gdy robisz klucz, wybierz ją w „Zone Resources” i dodaj uprawnienie Zone – Zone – Read.` };
  throw problem(409, LATER);
}

/** Every record of the zone: [{ id, type, name, content, comment }]. */
async function records({ fresh = false } = {}) {
  if (!fresh && known && Date.now() - known.at < 60_000) return known.records;
  const id = await zoneId();
  const list = [];
  for (let page = 1; page <= 10; page += 1) {
    const { result, result_info: info } = await cloudflare('GET', `/zones/${id}/dns_records?per_page=500&page=${page}`);
    list.push(...(result ?? []).map((r) => ({ id: r.id, type: r.type, name: String(r.name).toLowerCase(), comment: r.comment ?? '' })));
    if (!(info?.total_pages > page)) break;
  }
  known = { at: Date.now(), records: list };
  return list;
}

const SERVICE = '_minecraft._tcp.';
const recordName = (name) => `${SERVICE}${name}.${domain()}`;

let resolveSrv = (host) => new dns.Resolver({ timeout: 3000, tries: 2 }).resolveSrv(host);
/** Our record for a server: an alias of playit.gg's own one, or – when it has none – its host and port. */
async function recordFor(name, target) {
  const rest = { name: recordName(name), ttl: TTL, comment: NOTE };
  if (!target.port) {
    let theirs;
    try {
      theirs = (await resolveSrv(`${SERVICE}${target.host}`)).length > 0;
    } catch (err) {
      if (err.code !== 'ENOTFOUND' && err.code !== 'ENODATA') throw problem(409, LATER); // no answer is not „there is none”
      theirs = false;
    }
    if (theirs) return { ...rest, type: 'CNAME', content: `${SERVICE}${target.host}`, proxied: false };
  }
  return { ...rest, type: 'SRV', data: { priority: 0, weight: 5, port: target.port ?? 25565, target: target.host } };
}

async function drop(name) {
  const entry = own(data().names, name);
  if (!entry) return;
  if (entry.record) await cloudflare('DELETE', `/zones/${await zoneId()}/dns_records/${entry.record}`);
  delete data().names[name];
  known = null;
  store.saveServerAddresses();
}

/* ── one change at a time: two launchers asking for the same name must not both get it ── */
let line = Promise.resolve();
const inTurn = (fn) => {
  const mine = line.then(fn, fn);
  line = mine.catch(() => null);
  return mine;
};

/** Names in use, the longest not started first. */
const idle = (list = Object.entries(data().names)) => list.sort((a, b) => a[1].seen - b[1].seen);

/** Is there somebody else behind this name – another account's server, or a record that is not ours at all? */
function takenBy(name, mc, target, zoneRecords) {
  const entry = own(data().names, name);
  if (entry) return entry.mc === mc || entry.target === textOf(target) ? null : 'player'; // (the same playit.gg address: the same server, played from another account)
  const site = `${name}.${domain()}`;
  const ours = (r) => r.name === recordName(name) && r.comment === NOTE; // (left by a copy of the data that was restored)
  return zoneRecords.some((r) => r.name === site || (r.name.endsWith(`.${site}`) && !ours(r))) ? 'site' : null;
}

/** Free names like this one: ekipa2, ekipa3 … */
function* like(name) {
  const base = name.slice(0, MAX_NAME - 4).replace(/-+$/, '');
  const glue = /\d$/.test(base) ? '-' : '';
  for (let i = 2; i <= 9; i += 1) yield `${base}${glue}${i}`;
  for (let i = 0; i < 20; i += 1) yield `${base}${glue}${100 + Math.floor(Math.random() * 900)}`;
}

/** The account's server gets its name → { name, address, fresh }. */
async function claim(who, { name: wish, target: where, auto = false, drop: before = null } = {}, now = Date.now()) {
  const target = cleanTarget(where);
  if (!target) throw problem(400, 'To nie jest adres z playit.gg.');
  let list;
  try {
    list = await records();
  } catch (err) {
    // Cloudflare is away for a moment: a server that has its name keeps it – its record is there
    const mine = own(data().names, cleanName(wish));
    if (mine?.target !== textOf(target) || refused(cleanName(wish), mine.mc)) throw err;
    mine.seen = now;
    store.saveServerAddresses();
    return { name: cleanName(wish), address: `${cleanName(wish)}.${domain()}`, fresh: false };
  }
  const fits = (n) => !refused(n, who.mc) && !takenBy(n, who.mc, target, list);
  const free = (n) => [...like(n)].find(fits) ?? null;
  let name = cleanName(wish);
  const why = refused(name, who.mc);
  if (why && !auto) throw problem(400, why);
  if (why) name = free('serwer'); // „☠☠☠” or a word that cannot stand in an address
  else if (takenBy(name, who.mc, target, list)) {
    const other = free(name);
    if (!auto) throw problem(409, `Adres ${name}.${domain()} jest już zajęty${other ? ` – wolny jest np. ${other}` : ''}.`, { suggest: other });
    name = other;
  }
  if (!name) throw problem(409, LATER);

  const { names } = data();
  const old = before && before !== name && own(names, before)?.mc === who.mc ? before : null;
  let entry = own(names, name);
  const mine = Object.entries(names).filter(([n, e]) => e.mc === who.mc && n !== name && n !== old);
  // more servers than names: the one not started for the longest gives its own back
  const back = new Set([...(entry ? [] : idle(mine).slice(0, Math.max(0, mine.length - (PER_ACCOUNT - 1))).map(([n]) => n)), ...(old ? [old] : [])]);
  if (!entry && Object.keys(names).length - back.size >= MAX_NAMES) {
    const [oldest] = idle();
    if (now - oldest[1].seen < TIGHT_DAYS * DAY) throw problem(409, 'Wszystkie własne adresy są teraz rozdane – działa dalej adres z playit.gg.', { full: true });
    await drop(oldest[0]);
  }

  const record = await recordFor(name, target);
  const same = entry && entry.record && entry.target === textOf(target) && entry.type === record.type && (await records()).some((r) => r.id === entry.record);
  if (!same) {
    const id = await zoneId();
    // a record of ours nobody remembers (a restored copy of the data), or one of the other kind: made anew
    const stale = (await records()).filter((r) => r.name === record.name && r.comment === NOTE);
    const keep = entry && entry.type === record.type ? stale.find((r) => r.id === entry.record) : null;
    for (const r of stale) if (r !== keep) await cloudflare('DELETE', `/zones/${id}/dns_records/${r.id}`);
    const { result } = keep ? await cloudflare('PUT', `/zones/${id}/dns_records/${keep.id}`, record) : await cloudflare('POST', `/zones/${id}/dns_records`, record);
    known = null;
    entry = { mc: entry?.mc ?? who.mc, nick: entry?.nick ?? who.name, target: textOf(target), type: record.type, record: result.id, at: entry?.at ?? now, seen: now };
    names[name] = entry;
  }
  if (entry.mc === who.mc) entry.nick = who.name || entry.nick;
  entry.seen = now;
  store.saveServerAddresses();
  for (const n of back) await drop(n).catch(() => null); // (only now that the new one is there; what fails here goes with the sweep)
  return { name, address: `${name}.${domain()}`, fresh: !same };
}

/** The names nobody started for a month go back; at the same time the panel learns whether the key still works. */
async function sweep(now = Date.now()) {
  if (!ready()) return 0;
  return inTurn(async () => {
    const gone = idle().filter(([, e]) => now - e.seen > FREE_DAYS * DAY).map(([n]) => n);
    for (const name of gone) await drop(name);
    await records({ fresh: true });
    return gone.length;
  });
}

/* ── the launcher ── */
async function api(req, res, method, { send, fail, limited, jsonBody, who, blocked, log = () => null }) {
  if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return fail(res, 405, 'Niedozwolona metoda');
  if (!ready()) return fail(res, 404, OFF);
  if (method === 'GET') return send(res, 200, { domain: domain(), max: MAX_NAME }, { 'cache-control': 'public, max-age=300' });
  const session = who(req);
  if (!session) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  if (limited(req, 'launcher-server-address', 12)) return fail(res, 429, SLOW_DOWN);
  const body = await jsonBody(req, LIMIT);
  if (method === 'DELETE') {
    const name = cleanName(body.name);
    if (own(data().names, name)?.mc === session.mc) await inTurn(() => drop(name));
    return send(res, 200, { ok: true }, { 'cache-control': 'no-store' });
  }
  if (blocked(session.mc)) return fail(res, 403, 'Twoje konto nie może mieć własnego adresu serwera.');
  try {
    const isNew = !own(data().names, cleanName(body.name));
    const given = await inTurn(() => claim({ mc: session.mc, name: session.name }, { name: body.name, target: body.target, auto: body.auto === true, drop: typeof body.drop === 'string' ? cleanName(body.drop) : null }));
    if (isNew && given.fresh) log(`🏰 Nowy adres serwera gracza **${session.name || 'bez nicku'}**: \`${given.address}\``);
    return send(res, 200, given, { 'cache-control': 'no-store' });
  } catch (err) {
    if (!err.status) throw err;
    const { suggest, full } = err.extra ?? {};
    return send(res, err.status, { error: err.message, ...(suggest && { suggest }), ...(full && { full }) }, { 'cache-control': 'no-store' });
  }
}

/* ── the panel ── */
const row = ([name, e]) => ({ name, address: `${name}.${domain()}`, target: e.target, nick: e.nick, mc: e.mc, at: e.at, seen: e.seen });
/** The players' names, the last started first. */
const list = () => Object.entries(data().names).sort((a, b) => b[1].seen - a[1].seen).map(row);
const state = () => ({ ready: ready(), domain: domain(), hasToken: Boolean(token()), ok: health.ok, text: health.text, used: Object.keys(data().names).length, max: MAX_NAMES, freeDays: FREE_DAYS, blocked: Object.keys(data().blocked).sort() });
/** The owner or an admin takes a name away: its record goes and nobody gets the name again. */
async function remove(name) {
  const entry = own(data().names, name);
  if (!entry) return null;
  await inTurn(() => drop(name));
  data().blocked[name] = Date.now();
  store.saveServerAddresses();
  return row([name, entry]);
}
function unblock(name) {
  if (!own(data().blocked, name)) return false;
  delete data().blocked[name];
  store.saveServerAddresses();
  return true;
}

/** For the tests. */
const _use = (parts = {}) => {
  if (parts.resolveSrv) resolveSrv = parts.resolveSrv;
  zone = null;
  known = null;
  health = { ok: null, at: null, text: null };
};

module.exports = { EXAMPLES, api, claim, sweep, list, state, remove, unblock, ready, domain, cleanName, cleanTarget, refused, MAX_NAME, MIN_NAME, PER_ACCOUNT, MAX_NAMES, FREE_DAYS, TIGHT_DAYS, NOTE, _use };
