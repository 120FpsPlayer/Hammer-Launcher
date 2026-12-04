'use strict';

/**
 * „Status usług” – are the outside services Hammer Launcher depends on working? The launcher signs players in with
 * Microsoft (msmc: login.live.com → Xbox Live → api.minecraftservices.com), installs Minecraft and Java from Mojang
 * (@xmcl/installer and src/main/java.js: launchermeta, piston-meta, piston-data, libraries and resources), Fabric from
 * FabricMC (meta.fabricmc.net, maven.fabricmc.net) and mods from Modrinth (api.modrinth.com, cdn.modrinth.com). When one
 * of them is down, the launcher cannot sign in or download – and players blame the launcher. This file checks them all
 * every EVERY_MS and keeps what it saw:
 *
 *   - the state of each group of services (COMPONENTS – named for players, not by host): 'ok', 'degraded' (it answers,
 *     but slowly) or 'down'. One failed check is not an outage yet – a component goes down only after DOWN_AFTER failed
 *     checks in a row (NET_DOWN_AFTER when it never answered at all – see below; no flapping on a single lost packet)
 *     and comes back after one good check. Slow works the same
 *     way (SLOW_AFTER slow checks in a row). Before the first check a component is 'unknown'.
 *   - per component, one bucket per hour for HISTORY_HOURS (7 days): how many checks were good, failed and slow – the
 *     7-day bar and the uptime of the /status page. The first failed check of an outage counts as failed once the
 *     outage is confirmed; a single failed check that was not followed by another one counts as good (it was no outage).
 *   - the incidents: which component, from (its first failed check) and until (its first good one) – the last
 *     MAX_INCIDENTS of them, the ones still going on always kept.
 *
 * Everything is kept in the website's database (web.json – src/web/store.js `status`), so the history and an outage that
 * is still on survive a restart. The counters of failed checks in a row are not: after a start, an outage needs
 * DOWN_AFTER fresh failed checks again, so a bot that has just started (its network still coming up) never raises an
 * alarm on its first look.
 *
 * No false alarms from the bot's own connection:
 *   - the checks do not use fetch but their own small client (`transport`): names are resolved with the DNS protocol
 *     itself (c-ares – not getaddrinfo, whose few worker threads a slow resolver of the host clogs: with 14 addresses at
 *     once the last ones timed out before they were even looked up), IPv4 first, the last good answer kept when the
 *     host's resolver does not answer;
 *   - an address that fails is asked once more RETRY_MS later in the same round – only a second failure counts (a lost
 *     packet or a dropped connection of the bot's host never even makes a failed check);
 *   - a check that got no answer at all (no connection, no name, a timeout) can be the bot's own network just as well
 *     as the service: a component whose failures are only of that kind goes down after NET_DOWN_AFTER rounds (about
 *     8 minutes); one that answers „broken” (502, 503, a missing file…) after DOWN_AFTER;
 *   - a round in which nothing at all answered, or the services of OWN_NET_OWNERS different companies failed at once,
 *     is not counted – that is the bot's own connection (its host, its DNS), not Microsoft, Mojang, Modrinth and
 *     Fabric breaking in the same minute. `lastRound()` tells the Discord board that the last check did not count.
 *
 * The checks are cheap: HEAD of a small file that must exist (a Mojang library of 1 KB, Mojang's version list), or a GET
 * of an endpoint that needs no credentials (Modrinth's API answers HEAD with 404, so it gets a GET of an 85-byte list;
 * the sign-in services are asked without any token – they answer 401/405, which is fine: they answered). No body is
 * read. Every address is asked once per round even when several components use it. EVERY_MS apart, TIMEOUT_MS each.
 * The bot has no proxy settings of its own – a plain connection, like everything else it asks the internet.
 *
 * Who uses it: GET /api/status (src/web/server.js → `api`) and the /status page (web/pages/status.html, drawn by
 * web/public/assets/launcher.js); the Discord alarm (src/features/statusalarm.js) reads the open incidents and #📶 status's
 * card shows `json()` live (src/builder/content.launcher.js); the admin
 * panel's dashboard shows `overview()`. src/features/website.js starts the checks (`start`) once the website's database
 * is loaded – only on Hammer Launcher's own site (BOT_PROFILE=launcher). The public JSON never carries an error or a
 * host – only the components' names, states, times and numbers.
 */

const dns = require('node:dns');
const store = require('./store');

const EVERY_MS = 150_000; // a round every 2.5 minutes
const FIRST_MS = 20_000; // the first round a moment after the start
const TIMEOUT_MS = 8000; // per address
const SLOW_MS = 3000; // an answer slower than this counts as slow
const DOWN_AFTER = 2; // failed checks in a row before a component is down (it answered: broken)
const NET_DOWN_AFTER = 4; // … when it did not answer at all (no connection / timeout – maybe the bot's network)
const SLOW_AFTER = 2; // slow checks in a row before a component is degraded
const RETRY_MS = 3000; // a failed address is asked once more this much later, in the same round
const OWN_NET_OWNERS = 3; // failures at this many different companies at once: the bot's own connection
const HOUR = 3_600_000;
const HISTORY_HOURS = 7 * 24;
const MAX_INCIDENTS = 30;
const JSON_TTL_MS = 10_000; // GET /api/status is put together at most this often (and after every round)
const UA = 'Hammer-Launcher-Status/1.0 (hammershop.pl)';

/**
 * What is asked. want: 'file' – a file that must be there (2xx/3xx; 429 = busy but alive; 405/501 = the server does not
 * do HEAD, but it answered) – a 404 counts as broken, the launcher would get it too; 'answer' – a service asked without
 * credentials: any answer is fine except the ones that mean it is down (502, 503, 504 and Cloudflare's 520–530). A 500 to
 * a request without a body is not taken for an outage – a sign-in service may answer a bare GET that way.
 */
const PROBES = {
  // Microsoft account → Xbox Live → Minecraft services: the chain msmc goes through at every sign-in and token refresh.
  msLogin: { url: 'https://login.live.com/oauth20_authorize.srf', method: 'GET', want: 'answer' },
  xboxUser: { url: 'https://user.auth.xboxlive.com/user/authenticate', method: 'GET', want: 'answer' },
  xboxXsts: { url: 'https://xsts.auth.xboxlive.com/xsts/authorize', method: 'GET', want: 'answer' },
  mcServices: { url: 'https://api.minecraftservices.com/minecraft/profile', method: 'GET', want: 'answer' }, // 401 without a token
  // Mojang: the version list (@xmcl's default), version files and Java's file lists, the game's files, libraries, sounds and textures.
  versionList: { url: 'https://launchermeta.mojang.com/mc/game/version_manifest.json', method: 'HEAD', want: 'file' },
  pistonMeta: { url: 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', method: 'HEAD', want: 'file' },
  pistonData: { url: 'https://piston-data.mojang.com/v1/objects/bd65e7d2e3c237be76cfbef4c2405033d7f91521/client-1.12.xml', method: 'HEAD', want: 'file' }, // the game's log settings, 888 B
  libraries: { url: 'https://libraries.minecraft.net/com/mojang/blocklist/1.0.10/blocklist-1.0.10.jar', method: 'HEAD', want: 'file' }, // 964 B
  assets: { url: 'https://resources.download.minecraft.net/9d/9dd32387135eefa7ab95996d52a5ca4cec8a3b30', method: 'HEAD', want: 'file' }, // 86 B
  javaIndex: { url: 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json', method: 'HEAD', want: 'file' }, // RUNTIME_INDEX of java.js
  // Modrinth: the API (search, versions) and the CDN the files come from.
  modrinthApi: { url: 'https://api.modrinth.com/v2/tag/project_type', method: 'GET', want: 'file' },
  modrinthCdn: { url: 'https://cdn.modrinth.com/', method: 'HEAD', want: 'answer' },
  // Fabric: the loader's versions and profiles, and its Maven with the loader's jars.
  fabricMeta: { url: 'https://meta.fabricmc.net/v2/versions/loader', method: 'HEAD', want: 'file' },
  fabricMaven: { url: 'https://maven.fabricmc.net/', method: 'HEAD', want: 'file' },
};

/**
 * The groups as players see them (the /status page, the Discord alarm). side: whose servers they are, as the alarm says
 * it („awaria po stronie …”); impact and tips: what an outage means and what a player can do meanwhile.
 * (Forge, NeoForge and Quilt are not checked – few instances use them; one line here adds them.)
 */
const COMPONENTS = [
  {
    id: 'login',
    label: 'Logowanie Microsoft / Xbox / Minecraft',
    owner: 'Microsoft',
    side: 'Microsoftu',
    about: 'Logowanie kontem Microsoft w launcherze i sprawdzanie, czy konto ma Minecrafta.',
    probes: ['msLogin', 'xboxUser', 'xboxXsts', 'mcServices'],
    impact: 'Logowanie kontem Microsoft w Hammer Launcherze może nie działać – także odświeżanie zapisanego logowania przed startem gry.',
    tips: ['Masz już konto w launcherze? Spróbuj po prostu grać – zapisane logowanie często działa dalej.', 'Nie usuwaj konta z launchera i nie wylogowuj się, dopóki awaria trwa.'],
  },
  {
    id: 'minecraft',
    label: 'Pobieranie Minecrafta',
    owner: 'Mojang',
    side: 'Mojang',
    about: 'Lista wersji, pliki gry, biblioteki, dźwięki i tekstury z serwerów Mojang.',
    probes: ['versionList', 'pistonMeta', 'pistonData', 'libraries', 'assets'],
    impact: 'Instalowanie nowych wersji Minecrafta i naprawa plików gry mogą nie działać.',
    tips: ['Wersje, w które już grałeś, uruchomisz normalnie.', 'Z instalacją nowej wersji i „Napraw instancję” poczekaj, aż napiszemy, że działa.'],
  },
  {
    id: 'java',
    label: 'Java',
    owner: 'Mojang',
    side: 'Mojang',
    about: 'Java, którą launcher sam pobiera od Mojang dla każdej wersji Minecrafta.',
    probes: ['javaIndex', 'pistonMeta', 'pistonData'],
    impact: 'Pobieranie Javy dla wersji Minecrafta, które jej jeszcze nie mają, może nie działać.',
    tips: ['Instancje, które już grały, mają swoją Javę i uruchomią się normalnie.'],
  },
  {
    id: 'modrinth',
    label: 'Mody (Modrinth)',
    owner: 'Modrinth',
    side: 'Modrinth',
    about: 'Wyszukiwanie i pobieranie modów, paczek modów, tekstur i shaderów.',
    probes: ['modrinthApi', 'modrinthCdn'],
    impact: 'Wyszukiwanie i pobieranie modów, paczek, tekstur i shaderów może nie działać – także mody, które dobiera FPS boost.',
    tips: ['Mody, które już masz, działają normalnie.', 'Z dodawaniem modów i „Zoptymalizuj wszystko” poczekaj, aż napiszemy, że działa.'],
  },
  {
    id: 'fabric',
    label: 'Fabric',
    owner: 'FabricMC',
    side: 'twórców Fabric',
    about: 'Instalacja loadera Fabric – na nim działają mody i Hammer Client.',
    probes: ['fabricMeta', 'fabricMaven'],
    impact: 'Tworzenie nowych instancji z Fabric i instalacja nowej wersji Fabric mogą nie działać.',
    tips: ['Instancje z Fabric, które już grały, uruchomisz normalnie.'],
  },
];
const byId = new Map(COMPONENTS.map((c) => [c.id, c]));

let fetcher = null;
/** Tests put a fake fetch here (null: the real one). */
const setFetch = (fn) => (fetcher = fn ?? null);
let retryDelay = RETRY_MS;
/** Tests ask again at once (null: RETRY_MS). */
const setRetry = (ms) => (retryDelay = ms ?? RETRY_MS);

// ── What this process knows and web.json does not: failed / slow checks in a row, what the last failure was ──
let runtime = new Map(); // id → { fails, slows, firstFailAt, pending: [hour…], problems: [{ host, reason }] }
let rounds = 0; // rounds counted since the start – the alarm waits for the first one
let last = null; // the last round asked: { at, counted }
let ownOutageSaid = false;
const listeners = [];
const live = (id) => {
  if (!runtime.has(id)) runtime.set(id, { fails: 0, slows: 0, firstFailAt: null, answered: false, pending: [], problems: [] });
  return runtime.get(id);
};

/** The saved part (web.json), checked: a hand-edited or old file must not break the page. */
function data() {
  const d = store.statusData();
  if (!d.components || typeof d.components !== 'object' || Array.isArray(d.components)) d.components = {};
  if (!Array.isArray(d.incidents)) d.incidents = [];
  return d;
}
function saved(d, id) {
  const c = d.components[id];
  if (c && typeof c === 'object' && Array.isArray(c.history)) return c;
  d.components[id] = { state: 'unknown', since: null, latencyMs: null, checkedAt: null, history: [] };
  return d.components[id];
}

// ── One address ──
/** Is this answer the service working? (see PROBES) */
function judge(want, status) {
  if (want === 'answer') return !(status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 530));
  return (status >= 200 && status < 400) || status === 429 || status === 405 || status === 501;
}

// ── The client the checks use (fetch-like: transport(url, { method, headers, signal }) → { status, body: { cancel } }) ──
const DNS_KEEP_MS = 6 * 3_600_000; // the last good answer for a name, used while the host's resolver does not answer
const dnsCache = new Map(); // name → { list: [{ address, family }], at }
let resolver = null;
/** A name's addresses, IPv4 first: the DNS protocol (c-ares), else the last good answer, else the system's resolver. */
async function addressesOf(host, { r = (resolver ??= new dns.promises.Resolver({ timeout: 3000, tries: 2 })), system = dns.promises.lookup, now = Date.now() } = {}) {
  const [v4, v6] = await Promise.all([r.resolve4(host).catch(() => []), r.resolve6(host).catch(() => [])]);
  const list = [...v4.map((address) => ({ address, family: 4 })), ...v6.map((address) => ({ address, family: 6 }))];
  if (list.length) {
    dnsCache.set(host, { list, at: now });
    return list;
  }
  const old = dnsCache.get(host);
  if (old && now - old.at < DNS_KEEP_MS) return old.list;
  const sys = await system(host, { all: true }); // a name only the hosts file knows (and the tests' localhost)
  return sys.map((a) => ({ address: a.address, family: a.family })).sort((a, z) => a.family - z.family);
}
function lookup(host, options, callback) {
  addressesOf(host).then(
    (all) => {
      const list = options?.family === 4 || options?.family === 6 ? all.filter((a) => a.family === options.family) : all;
      if (!list.length) return callback(Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND', hostname: host }));
      if (options?.all) return callback(null, list);
      return callback(null, list[0].address, list[0].family);
    },
    (err) => callback(err),
  );
}
/** One request without following redirects and without reading the body – what a check needs, nothing more. */
function transport(url, { method = 'GET', headers = {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'http:' ? require('node:http') : require('node:https');
    const req = mod.request(u, { method, headers, lookup, autoSelectFamily: false, agent: false }, (res) => {
      resolve({ status: res.statusCode, body: { cancel: async () => res.destroy() } });
    });
    req.on('error', reject);
    if (signal) {
      if (signal.aborted) return req.destroy(signal.reason);
      signal.addEventListener('abort', () => req.destroy(signal.reason), { once: true });
    }
    req.end();
  });
}

/** → { ok, ms (to the answer's headers), reason (for the team's log only), net (no answer at all) } */
async function probe(p, fetchFn, timeoutMs) {
  const started = performance.now();
  try {
    const res = await fetchFn(p.url, { method: p.method, redirect: 'manual', headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeoutMs) });
    const ms = Math.round(performance.now() - started);
    try {
      await res.body?.cancel?.(); // the body is never needed – the connection goes back to the pool
    } catch {
      // already closed
    }
    const ok = judge(p.want, res.status);
    return { ok, ms, reason: ok ? null : `HTTP ${res.status}`, net: false };
  } catch (err) {
    const code = err?.cause?.code ?? err?.code ?? null;
    const late = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return { ok: false, ms: null, reason: late ? `brak odpowiedzi w ${Math.round(timeoutMs / 1000)} s` : `błąd połączenia${code ? ` (${code})` : ''}`, net: true };
  }
}

// ── History ──
const hourOf = (ms) => Math.floor(ms / HOUR);
/** The hour's bucket [hour, ok, fail, slow] – made when it is not there yet; buckets older than 7 days go. */
function bucket(comp, hour) {
  let b = comp.history.find((x) => x[0] === hour);
  if (!b) {
    b = [hour, 0, 0, 0];
    comp.history.push(b);
    comp.history.sort((a, z) => a[0] - z[0]);
  }
  comp.history = comp.history.filter((x) => Array.isArray(x) && x[0] > hour - HISTORY_HOURS);
  return b;
}
function count(comp, now, verdict) {
  const b = bucket(comp, hourOf(now));
  if (verdict === 'fail') b[2] += 1;
  else b[1] += 1;
  if (verdict === 'slow') b[3] += 1;
}
/** The good checks that turned out to be the start of an outage are failed ones after all. */
function reclassify(comp, hours) {
  for (const hour of hours) {
    const b = comp.history.find((x) => x[0] === hour);
    if (b && b[1] > 0) {
      b[1] -= 1;
      b[2] += 1;
    }
  }
}

// ── Incidents ──
function trim(d) {
  const open = d.incidents.filter((i) => i.end == null);
  const closed = d.incidents.filter((i) => i.end != null).sort((a, z) => z.start - a.start);
  d.incidents = [...open, ...closed.slice(0, Math.max(0, MAX_INCIDENTS - open.length))].sort((a, z) => z.start - a.start);
}
function openIncident(d, c, start) {
  const incident = { id: `${c.id}-${start.toString(36)}`, component: c.id, start, end: null };
  d.incidents.unshift(incident);
  trim(d);
  return incident;
}
const openOf = (d, id) => d.incidents.find((i) => i.component === id && i.end == null) ?? null;

// ── A round ──
/** The companies whose services these addresses belong to. */
const ownersOf = (ids) => new Set(COMPONENTS.filter((c) => c.probes.some((id) => ids.includes(id))).map((c) => c.owner));

/**
 * Asks every address once (a failed one twice – RETRY_MS apart) and moves each component on.
 * → { counted, changes: [{ component, from, to, at, incident }] }
 * counted: false when nothing at all answered or OWN_NET_OWNERS companies failed at once (the bot's own connection –
 * the round is left out). Options for tests: now, fetchFn, slowMs, timeoutMs, retryMs.
 */
async function check({ now = Date.now(), fetchFn = fetcher ?? transport, slowMs = SLOW_MS, timeoutMs = TIMEOUT_MS, retryMs = retryDelay } = {}) {
  const ids = [...new Set(COMPONENTS.flatMap((c) => c.probes))];
  const results = new Map(await Promise.all(ids.map(async (id) => [id, await probe(PROBES[id], fetchFn, timeoutMs)])));
  const again = ids.filter((id) => !results.get(id).ok);
  if (again.length) {
    if (retryMs > 0) await new Promise((r) => setTimeout(r, retryMs));
    for (const [id, r] of await Promise.all(again.map(async (id) => [id, await probe(PROBES[id], fetchFn, timeoutMs)]))) results.set(id, r);
  }
  const failing = ids.filter((id) => !results.get(id).ok);
  if (failing.length === ids.length || ownersOf(failing).size >= OWN_NET_OWNERS) {
    if (!ownOutageSaid) {
      console.warn(
        `🌐 Status usług: ${failing.length === ids.length ? 'żadna usługa nie odpowiada' : `nie odpowiadają usługi ${[...ownersOf(failing)].join(', ')} naraz`} – ` +
          'to raczej problem z internetem na serwerze bota niż awaria u nich wszystkich. Ta runda się nie liczy.',
      );
    }
    ownOutageSaid = true;
    last = { at: now, counted: false };
    return { counted: false, changes: [] };
  }
  ownOutageSaid = false;
  last = { at: now, counted: true };
  const d = data();
  const changes = [];
  for (const c of COMPONENTS) {
    const comp = saved(d, c.id);
    const rt = live(c.id);
    const own = c.probes.map((id) => [id, results.get(id)]);
    const failed = own.filter(([, r]) => !r.ok);
    const from = comp.state;
    comp.checkedAt = now;
    if (failed.length) {
      rt.fails += 1;
      rt.slows = 0;
      rt.problems = failed.map(([id, r]) => ({ host: new URL(PROBES[id].url).host, reason: r.reason }));
      if (rt.fails === 1) Object.assign(rt, { firstFailAt: now, answered: false });
      rt.answered ||= failed.some(([, r]) => !r.net); // it said „broken” at least once – not just silence
      comp.latencyMs = null;
      if (from === 'down') count(comp, now, 'fail');
      else if (rt.fails >= (rt.answered ? DOWN_AFTER : NET_DOWN_AFTER)) {
        count(comp, now, 'fail');
        reclassify(comp, rt.pending);
        rt.pending = [];
        const start = rt.firstFailAt ?? now;
        const incident = openOf(d, c.id) ?? openIncident(d, c, start);
        Object.assign(comp, { state: 'down', since: start });
        changes.push({ component: c.id, from, to: 'down', at: now, incident: incident.id });
      } else {
        count(comp, now, 'ok'); // not an outage (yet) – reclassified once it is one
        rt.pending.push(hourOf(now));
      }
      continue;
    }
    const latency = Math.max(...own.map(([, r]) => r.ms ?? 0));
    const slow = latency > slowMs;
    rt.fails = 0;
    rt.pending = [];
    rt.problems = [];
    rt.firstFailAt = null;
    rt.slows = slow ? rt.slows + 1 : 0;
    comp.latencyMs = latency;
    count(comp, now, slow ? 'slow' : 'ok');
    const to = rt.slows >= SLOW_AFTER ? 'degraded' : 'ok';
    let incident = null;
    if (from === 'down') {
      incident = openOf(d, c.id);
      if (incident) incident.end = now;
    }
    if (from !== to) {
      Object.assign(comp, { state: to, since: now });
      changes.push({ component: c.id, from, to, at: now, incident: incident?.id ?? null });
    }
  }
  d.updatedAt = now;
  rounds += 1;
  cached = null;
  if (changes.length) store.statusSave(); // an outage that starts or ends is written at once
  else store.statusSaveLater();
  for (const fn of listeners) {
    try {
      fn(changes);
    } catch (err) {
      console.warn('[status]', err?.message ?? err);
    }
  }
  return { counted: true, changes };
}

// ── What others read ──
const component = (id) => byId.get(id) ?? null;
/** One incident by its id (null when it is no longer kept). */
const incident = (id) => data().incidents.find((i) => i.id === id) ?? null;
/** The outages going on now – [{ id, component, start, end: null }], oldest first. */
const openIncidents = () => data().incidents.filter((i) => i.end == null && byId.has(i.component)).sort((a, z) => a.start - z.start);
/** What failed in the last round of a component that is failing: [{ host, reason }] – for the team's log, never public. */
const problems = (id) => [...(runtime.get(id)?.problems ?? [])];
/** Rounds counted since this process started. */
const freshRounds = () => rounds;
/** The last round this process asked – { at, counted } (counted: false – the bot's own connection), null before the first. */
const lastRound = () => (last ? { ...last } : null);
/** Called after every counted round with its changes. */
const onChange = (fn) => listeners.push(fn);

/** % of good checks since `fromHour` (2 decimals, rounded down – a failure never shows as 100%), null without checks. */
function uptime(comp, fromHour) {
  let ok = 0;
  let all = 0;
  for (const [hour, good, bad] of comp?.history ?? []) {
    if (hour < fromHour) continue;
    ok += good;
    all += good + bad;
  }
  return all ? Math.floor((ok / all) * 10_000) / 100 : null;
}
const overallOf = (states) => (states.includes('down') ? 'down' : states.includes('degraded') ? 'degraded' : 'ok');

/** The public picture (GET /api/status) – no errors, no hosts. */
function json(now = Date.now()) {
  const d = data();
  const hour = hourOf(now);
  const components = COMPONENTS.map((c) => {
    const comp = d.components[c.id];
    return {
      id: c.id,
      label: c.label,
      owner: c.owner,
      about: c.about,
      state: comp?.state ?? 'unknown',
      since: comp?.since ?? null,
      latencyMs: comp?.latencyMs ?? null,
      uptime24h: uptime(comp, hour - 23),
      uptime7d: uptime(comp, hour - HISTORY_HOURS + 1),
      history: (comp?.history ?? []).filter((b) => b[0] > hour - HISTORY_HOURS).map(([h, ok, fail, slow]) => ({ t: h * HOUR, ok, fail, slow })),
    };
  });
  const incidents = d.incidents
    .filter((i) => byId.has(i.component))
    .slice(0, MAX_INCIDENTS)
    .map((i) => ({ id: i.id, component: i.component, label: byId.get(i.component).label, start: i.start, end: i.end ?? null, ongoing: i.end == null, durationMs: Math.max(0, (i.end ?? now) - i.start) }));
  return { updatedAt: d.updatedAt ?? null, overall: overallOf(components.map((c) => c.state)), everyMs: EVERY_MS, components, incidents };
}

let cached = null; // { at, body }
/** GET /api/status – short caching here and in browsers / Cloudflare (the data changes every few minutes anyway). */
function api(req, res, { send, fail, limited }) {
  if (limited(req, 'status', 60)) return fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
  const now = Date.now();
  if (!cached || now - cached.at > JSON_TTL_MS) cached = { at: now, body: json(now) };
  return send(res, 200, cached.body, { 'cache-control': 'public, max-age=30' });
}

/** The admin panel's dashboard: the overall state and what is not working. */
function overview(now = Date.now()) {
  const j = json(now);
  return { updatedAt: j.updatedAt, overall: j.overall, down: j.components.filter((c) => c.state === 'down').map((c) => c.label), degraded: j.components.filter((c) => c.state === 'degraded').map((c) => c.label) };
}

// ── The timer ──
let first = null;
let timer = null;
let busy = false;
/** Starts the rounds (once – a second call does nothing). Only after the website's database is loaded (store.load). */
function start({ everyMs = EVERY_MS, firstMs = FIRST_MS } = {}) {
  if (timer) return false;
  const run = () => {
    if (busy) return;
    busy = true;
    check()
      .catch((err) => console.warn('🌐 Status usług:', err?.message ?? err))
      .finally(() => (busy = false));
  };
  first = setTimeout(run, firstMs);
  first.unref?.();
  timer = setInterval(run, everyMs);
  timer.unref?.();
  return true;
}
function stop() {
  clearTimeout(first);
  clearInterval(timer);
  first = null;
  timer = null;
}
const running = () => Boolean(timer);

/** Tests: forget what this process counted (failed checks in a row, rounds) – web.json stays. */
function _reset() {
  runtime = new Map();
  rounds = 0;
  last = null;
  cached = null;
  ownOutageSaid = false;
}

module.exports = {
  COMPONENTS, PROBES, EVERY_MS, DOWN_AFTER, NET_DOWN_AFTER, SLOW_AFTER, SLOW_MS, TIMEOUT_MS, RETRY_MS, OWN_NET_OWNERS, HISTORY_HOURS, MAX_INCIDENTS, HOUR,
  check, transport, addressesOf, json, api, overview, start, stop, running, setFetch, setRetry, onChange, freshRounds, lastRound, openIncidents, incident, component, problems, uptime, judge, _reset,
};
