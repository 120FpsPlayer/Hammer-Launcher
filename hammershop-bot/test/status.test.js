'use strict';

// „Status usług”: Hammer Launcher's site checks the services the launcher depends on (Microsoft's sign-in, Mojang's
// downloads and Java, Modrinth, Fabric – src/web/status.js), shows them on /status (GET /api/status) and the bot posts
// an outage on #📶 status (src/features/statusalarm.js) – once, edited to „Naprawione” when it works again. The checks
// run against a fake fetch at fixed times: 2 failed rounds make an outage (each failed address asked twice in its round),
// 1 good round ends it, the hours of the last 7 days and the uptime follow. #📶 status's card is a live board that stays
// the newest message of the channel. The page and the API over real HTTP against a local copy of the website; the
// alarm against a fake Discord server built by /build.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const webStore = require('../src/web/store');
const status = require('../src/web/status');
const alarm = require('../src/features/statusalarm');
const { createWebServer } = require('../src/web/server');

const HOUR = status.HOUR;
const STEP = status.EVERY_MS;
const HOSTS = [...new Set(Object.values(status.PROBES).map((p) => new URL(p.url).host))];
const LOGIN_HOSTS = ['login.live.com', 'user.auth.xboxlive.com', 'xsts.auth.xboxlive.com', 'api.minecraftservices.com'];

/**
 * The internet as the checks see it: every host answers 200 (the Microsoft ones 401 – asked without a token, as for
 * real), except what a test breaks: `broken` host → its answer (a status code, 'refused' or 'hang').
 */
const broken = new Map();
const calls = [];
async function fakeFetch(url, options = {}) {
  const host = new URL(url).host;
  calls.push({ host, method: options.method, redirect: options.redirect });
  const what = broken.get(host) ?? broken.get('*');
  if (what === 'refused') throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  if (what === 'once') broken.delete(host); // fails this time only (the retry in the same round gets an answer)
  if (what === 'hang') return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)));
  const code = typeof what === 'number' ? what : what === 'once' ? 503 : LOGIN_HOSTS.includes(host) ? 401 : 200;
  return { status: code, body: { cancel: async () => {} } };
}
const breakHosts = (hosts, what) => hosts.forEach((h) => broken.set(h, what));
const heal = () => broken.clear();
const comp = (j, id) => j.components.find((c) => c.id === id);
/** A fresh start: nothing counted in this process, nothing in web.json's status. */
function fresh() {
  status._reset();
  heal();
  const d = webStore.statusData();
  Object.assign(d, { updatedAt: null, components: {}, incidents: [] });
}

let site;
let base;
let guild;
// Whole hours a few hours back: everything stays inside „the last 24 hours” of the real clock (the API uses it).
const T0 = Math.floor(Date.now() / HOUR) * HOUR - 6 * HOUR;

test.before(async () => {
  webStore.load();
  status.setFetch(fakeFetch);
  status.setRetry(0); // (3 s in production)
  site = createWebServer({ catalog: () => [], info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), currency: () => 'eur', level: async () => null, log: () => null });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});
test.after(() => {
  status.stop();
  status.setFetch(null);
  status.setRetry(null);
  site?.close();
});

test('the probes: cheap requests to the hosts the launcher really uses, never following a redirect; what counts as working', async () => {
  fresh();
  calls.length = 0;
  await status.check({ now: T0 });
  // Every address once per round (Java shares Mojang's piston hosts with the downloads), in parallel, HEAD where it can.
  assert.equal(calls.length, Object.keys(status.PROBES).length);
  assert.deepEqual([...new Set(calls.map((c) => c.host))].sort(), HOSTS.sort());
  assert.ok(calls.every((c) => c.redirect === 'manual'));
  assert.ok(calls.filter((c) => c.method === 'HEAD').length >= 9, 'HEAD for the files');
  for (const host of ['login.live.com', 'user.auth.xboxlive.com', 'xsts.auth.xboxlive.com', 'api.minecraftservices.com', 'piston-meta.mojang.com', 'piston-data.mojang.com', 'libraries.minecraft.net', 'resources.download.minecraft.net', 'launchermeta.mojang.com', 'api.modrinth.com', 'meta.fabricmc.net', 'maven.fabricmc.net']) {
    assert.ok(HOSTS.includes(host), host);
  }
  // A sign-in API asked without a token says 401 / 400 / 404 – it answered, so it works; only a gateway error or
  // Cloudflare's 52x is an outage. A file must be there (2xx / 3xx; 429 is busy, not gone).
  for (const code of [200, 400, 401, 403, 404, 405, 429]) assert.equal(status.judge('answer', code), true, `answer ${code}`);
  for (const code of [502, 503, 504, 521, 522, 530]) assert.equal(status.judge('answer', code), false, `answer ${code}`);
  for (const code of [200, 204, 301, 302, 304, 429]) assert.equal(status.judge('file', code), true, `file ${code}`);
  for (const code of [403, 404, 410, 500, 503]) assert.equal(status.judge('file', code), false, `file ${code}`);
});

test('the state machine: one failed round is nothing yet, the second makes an outage that started at the first; one good round ends it', async () => {
  fresh();
  let r = await status.check({ now: T0 });
  assert.equal(r.counted, true);
  assert.deepEqual(r.changes.map((c) => [c.component, c.from, c.to]), status.COMPONENTS.map((c) => [c.id, 'unknown', 'ok']));
  assert.equal(status.freshRounds(), 1);

  breakHosts(['login.live.com'], 503);
  r = await status.check({ now: T0 + STEP });
  assert.deepEqual(r.changes, [], 'one failed round: not an outage yet');
  let j = status.json(T0 + STEP);
  assert.equal(comp(j, 'login').state, 'ok');
  assert.equal(j.overall, 'ok');
  assert.deepEqual(status.openIncidents(), []);
  // The team's log may know what failed – the public page never does.
  assert.deepEqual(status.problems('login'), [{ host: 'login.live.com', reason: 'HTTP 503' }]);

  r = await status.check({ now: T0 + 2 * STEP });
  assert.deepEqual(r.changes.map((c) => [c.component, c.from, c.to]), [['login', 'ok', 'down']]);
  j = status.json(T0 + 2 * STEP);
  assert.equal(comp(j, 'login').state, 'down');
  assert.equal(comp(j, 'login').since, T0 + STEP, 'the outage started with the first failed round');
  assert.equal(comp(j, 'minecraft').state, 'ok', 'the others are not touched');
  assert.equal(j.overall, 'down');
  assert.equal(status.openIncidents().length, 1);
  assert.deepEqual(j.incidents[0], { id: status.openIncidents()[0].id, component: 'login', label: 'Logowanie Microsoft / Xbox / Minecraft', start: T0 + STEP, end: null, ongoing: true, durationMs: STEP });
  // The first failed round was counted as good until it turned out to be the start: now it is a failed one.
  assert.deepEqual(comp(j, 'login').history, [{ t: T0, ok: 1, fail: 2, slow: 0 }]);
  assert.equal(comp(j, 'login').uptime24h, 33.33);

  r = await status.check({ now: T0 + 3 * STEP }); // still down: no change, one more failed check
  assert.deepEqual(r.changes, []);
  heal();
  r = await status.check({ now: T0 + 4 * STEP });
  assert.deepEqual(r.changes.map((c) => [c.component, c.from, c.to, c.incident]), [['login', 'down', 'ok', status.incident(r.changes[0].incident).id]]);
  j = status.json(T0 + 5 * STEP);
  assert.equal(comp(j, 'login').state, 'ok');
  assert.equal(comp(j, 'login').since, T0 + 4 * STEP);
  assert.equal(j.overall, 'ok');
  assert.deepEqual(status.openIncidents(), []);
  assert.deepEqual([j.incidents[0].end, j.incidents[0].ongoing, j.incidents[0].durationMs], [T0 + 4 * STEP, false, 3 * STEP]);
  assert.deepEqual(comp(j, 'login').history, [{ t: T0, ok: 2, fail: 3, slow: 0 }]);
  assert.equal(comp(j, 'login').uptime24h, 40);
  assert.equal(comp(j, 'login').uptime7d, 40);
  assert.equal(comp(j, 'minecraft').uptime24h, 100);
  assert.deepEqual(status.problems('login'), []);
});

test('a short break (1 failed round) is never an outage; the hours go into their own buckets and 7 days are kept', async () => {
  fresh();
  await status.check({ now: T0 });
  breakHosts(['meta.fabricmc.net'], 'refused');
  await status.check({ now: T0 + STEP });
  heal();
  await status.check({ now: T0 + 2 * STEP });
  let j = status.json(T0 + 2 * STEP);
  assert.equal(comp(j, 'fabric').state, 'ok');
  assert.deepEqual(j.incidents, []);
  assert.deepEqual(comp(j, 'fabric').history, [{ t: T0, ok: 3, fail: 0, slow: 0 }], 'a single failure stays a good check');

  // The next hour has its own bucket; a bucket older than 7 days goes.
  await status.check({ now: T0 + HOUR + 60_000 });
  j = status.json(T0 + HOUR + 60_000);
  assert.deepEqual(comp(j, 'fabric').history.map((b) => [b.t, b.ok]), [[T0, 3], [T0 + HOUR, 1]]);
  const later = T0 + status.HISTORY_HOURS * HOUR + 60_000;
  await status.check({ now: later });
  j = status.json(later);
  assert.deepEqual(comp(j, 'fabric').history.map((b) => b.t), [T0 + HOUR, T0 + status.HISTORY_HOURS * HOUR], 'the first hour is older than 7 days now');
});

test('a round where nothing at all answers is the bot\'s own connection – it is not counted; a slow service is „degraded”', async (t) => {
  fresh();
  await status.check({ now: T0 });
  const warn = t.mock.method(console, 'warn', () => {});
  breakHosts(['*'], 'refused');
  for (let i = 1; i <= 3; i++) assert.deepEqual(await status.check({ now: T0 + i * STEP }), { counted: false, changes: [] });
  assert.equal(warn.mock.callCount(), 1, 'said once');
  assert.equal(status.freshRounds(), 1);
  assert.equal(status.json(T0 + 3 * STEP).overall, 'ok', 'no outage of everything');
  assert.deepEqual(status.openIncidents(), []);
  heal();

  // No answer within the time limit is a failed check too (8 s in production).
  breakHosts(LOGIN_HOSTS, 'hang');
  await status.check({ now: T0 + 4 * STEP, timeoutMs: 30 });
  assert.match(status.problems('login')[0].reason, /brak odpowiedzi/);
  heal();
  await status.check({ now: T0 + 5 * STEP });

  // Slow answers twice in a row: degraded (still counted as working in the uptime).
  await status.check({ now: T0 + 6 * STEP, slowMs: -1 });
  assert.equal(comp(status.json(T0 + 6 * STEP), 'minecraft').state, 'ok', 'one slow round is nothing');
  const r = await status.check({ now: T0 + 7 * STEP, slowMs: -1 });
  assert.ok(r.changes.some((c) => c.component === 'minecraft' && c.to === 'degraded'));
  let j = status.json(T0 + 7 * STEP);
  assert.equal(j.overall, 'degraded');
  assert.equal(comp(j, 'minecraft').history[0].slow, 2);
  assert.equal(comp(j, 'minecraft').uptime24h, 100);
  assert.deepEqual(status.overview(T0 + 7 * STEP).degraded.length, status.COMPONENTS.length);
  await status.check({ now: T0 + 8 * STEP });
  j = status.json(T0 + 8 * STEP);
  assert.equal(j.overall, 'ok');
});

test('no false alarms: a failed address is asked again in the same round; failures at 3 companies at once are the bot\'s own connection', async (t) => {
  fresh();
  await status.check({ now: T0 });
  // A lost answer that the retry gets: not even a failed check – twice in a row is still no outage.
  for (let i = 1; i <= 3; i++) {
    breakHosts(['login.live.com', 'api.modrinth.com'], 'once');
    calls.length = 0;
    assert.deepEqual(await status.check({ now: T0 + i * STEP }), { counted: true, changes: [] });
    assert.equal(calls.filter((c) => c.host === 'login.live.com').length, 2, 'asked twice');
    assert.equal(calls.length, Object.keys(status.PROBES).length + 2, 'only the failed ones again');
    assert.deepEqual(status.problems('login'), []);
  }
  assert.deepEqual(comp(status.json(T0 + 3 * STEP), 'login').history, [{ t: T0, ok: 4, fail: 0, slow: 0 }]);
  assert.deepEqual(status.openIncidents(), []);
  // The retry waits RETRY_MS (3 s in production) before it asks again.
  breakHosts(['meta.fabricmc.net'], 'once');
  const started = Date.now();
  await status.check({ now: T0 + 4 * STEP, retryMs: 40 });
  assert.ok(Date.now() - started >= 35, 'waited before asking again');
  assert.equal(status.RETRY_MS, 3000);

  // Microsoft, Mojang and Modrinth all failing in the same minute: the bot's host, not them – not counted, said once.
  const warn = t.mock.method(console, 'warn', () => {});
  breakHosts(['login.live.com', 'piston-meta.mojang.com', 'cdn.modrinth.com'], 503);
  for (let i = 5; i <= 7; i++) assert.deepEqual(await status.check({ now: T0 + i * STEP }), { counted: false, changes: [] });
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /Microsoft, Mojang, Modrinth naraz[\s\S]*internetem na serwerze bota/);
  assert.deepEqual(status.lastRound(), { at: T0 + 7 * STEP, counted: false });
  assert.deepEqual(status.openIncidents(), []);
  assert.equal(status.json(T0 + 7 * STEP).overall, 'ok');
  // Two companies at once can be a real outage (Mojang's file server takes Minecraft and Java with it): counted.
  broken.delete('cdn.modrinth.com');
  await status.check({ now: T0 + 8 * STEP });
  const r = await status.check({ now: T0 + 9 * STEP });
  assert.deepEqual(r.changes.map((c) => c.component).sort(), ['java', 'login', 'minecraft']);
  assert.deepEqual(status.lastRound(), { at: T0 + 9 * STEP, counted: true });
});

test('no answer at all (no connection, no name, a timeout) needs NET_DOWN_AFTER rounds – it can be the bot\'s own network; one „broken” answer makes it DOWN_AFTER', async () => {
  fresh();
  await status.check({ now: T0 });
  // The real case: meta.fabricmc.net did not connect from the bot's host while maven.fabricmc.net (the same Cloudflare
  // addresses) answered – nothing was wrong with Fabric.
  breakHosts(['meta.fabricmc.net'], 'refused');
  for (let i = 1; i < status.NET_DOWN_AFTER; i++) assert.deepEqual((await status.check({ now: T0 + i * STEP })).changes, [], `round ${i}`);
  assert.deepEqual(status.problems('fabric'), [{ host: 'meta.fabricmc.net', reason: 'błąd połączenia (ECONNREFUSED)' }]);
  heal();
  await status.check({ now: T0 + status.NET_DOWN_AFTER * STEP });
  assert.deepEqual(status.openIncidents(), [], 'it came back before it was ever an outage');
  assert.equal(comp(status.json(T0 + 5 * STEP), 'fabric').uptime24h, 100);

  // Silence for long enough is an outage, from its first failed round.
  breakHosts(['meta.fabricmc.net'], 'refused');
  const from = T0 + 10 * STEP;
  const r = await rounds(from, status.NET_DOWN_AFTER);
  assert.equal(status.openIncidents().length, 1);
  assert.equal(comp(status.json(r), 'fabric').since, from);

  // A failure that answered (HTTP 503) in the streak: down after DOWN_AFTER, like before.
  fresh();
  await status.check({ now: T0 });
  breakHosts(['meta.fabricmc.net'], 'refused');
  await status.check({ now: T0 + STEP });
  breakHosts(['meta.fabricmc.net'], 503);
  const changes = (await status.check({ now: T0 + 2 * STEP })).changes;
  assert.deepEqual(changes.map((c) => [c.component, c.to]), [['fabric', 'down']]);
  assert.equal(comp(status.json(T0 + 2 * STEP), 'fabric').since, T0 + STEP);
});

test('the checks\' own client: one request, the status, no redirect followed, no body read; a timeout and a refused connection are errors', async () => {
  const http = require('node:http');
  const seen = [];
  const srv = http.createServer((req, res) => {
    seen.push([req.method, req.url, req.headers['user-agent']]);
    if (req.url === '/hang') return; // never answers
    if (req.url === '/moved') return res.writeHead(302, { location: '/elsewhere' }).end();
    res.writeHead(req.url === '/missing' ? 404 : 200, { 'content-type': 'text/plain' }).end('x'.repeat(100_000));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${srv.address().port}`;
  try {
    let res = await status.transport(`${at}/ok`, { method: 'HEAD', headers: { 'user-agent': 'test-ua' }, signal: AbortSignal.timeout(2000) });
    assert.equal(res.status, 200);
    await res.body.cancel();
    assert.equal((await status.transport(`${at}/missing`, { signal: AbortSignal.timeout(2000) })).status, 404);
    assert.equal((await status.transport(`${at}/moved`, { signal: AbortSignal.timeout(2000) })).status, 302, 'not followed');
    assert.deepEqual(seen.map((s) => s.slice(0, 2)), [['HEAD', '/ok'], ['GET', '/missing'], ['GET', '/moved']]);
    assert.equal(seen[0][2], 'test-ua');
    await assert.rejects(status.transport(`${at}/hang`, { signal: AbortSignal.timeout(50) }), (err) => err.name === 'TimeoutError');
    const closed = http.createServer();
    await new Promise((r) => closed.listen(0, '127.0.0.1', r));
    const port = closed.address().port;
    await new Promise((r) => closed.close(r));
    await assert.rejects(status.transport(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) }), (err) => err.code === 'ECONNREFUSED');
  } finally {
    srv.closeAllConnections?.();
    srv.close();
  }
  // Names: the DNS protocol first, the last good answer when the resolver is silent, the system's resolver last; IPv4 first.
  const answers = { resolve4: async () => ['104.21.33.240'], resolve6: async () => ['2606:4700::1'] };
  assert.deepEqual(await status.addressesOf('cache.example', { r: answers, now: 0 }), [{ address: '104.21.33.240', family: 4 }, { address: '2606:4700::1', family: 6 }]);
  const silent = { resolve4: async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }); }, resolve6: async () => { throw new Error('x'); } };
  let asked = 0;
  const system = async () => (asked++, [{ address: '::1', family: 6 }, { address: '127.0.0.1', family: 4 }]);
  assert.deepEqual(await status.addressesOf('cache.example', { r: silent, system, now: 60_000 }), [{ address: '104.21.33.240', family: 4 }, { address: '2606:4700::1', family: 6 }], 'the last good answer');
  assert.equal(asked, 0);
  assert.deepEqual(await status.addressesOf('only-hosts.example', { r: silent, system, now: 60_000 }), [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }]);
  assert.equal(asked, 1);
  // The checks use it by default (a fake fetch only in tests).
  assert.match(require('node:fs').readFileSync(require.resolve('../src/web/status'), 'utf8'), /fetchFn = fetcher \?\? transport/);
});

test('GET /api/status: the public picture – its shape, short caching, and not a word about hosts or errors', async () => {
  fresh();
  await status.check({ now: T0 });
  breakHosts(['cdn.modrinth.com'], 503);
  await status.check({ now: T0 + STEP });
  await status.check({ now: T0 + 2 * STEP });
  heal();
  const res = await fetch(`${base}/api/status`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/json/);
  assert.match(res.headers.get('cache-control'), /public, max-age=30/);
  const text = await res.text();
  const j = JSON.parse(text);
  assert.deepEqual(Object.keys(j).sort(), ['components', 'everyMs', 'incidents', 'overall', 'updatedAt']);
  assert.equal(j.updatedAt, T0 + 2 * STEP);
  assert.equal(j.overall, 'down');
  assert.deepEqual(j.components.map((c) => c.id), ['login', 'minecraft', 'java', 'modrinth', 'fabric']);
  for (const c of j.components) {
    assert.deepEqual(Object.keys(c).sort(), ['about', 'history', 'id', 'label', 'latencyMs', 'owner', 'since', 'state', 'uptime24h', 'uptime7d']);
    assert.ok(['ok', 'degraded', 'down', 'unknown'].includes(c.state));
    for (const b of c.history) assert.deepEqual(Object.keys(b), ['t', 'ok', 'fail', 'slow']);
  }
  assert.equal(comp(j, 'modrinth').state, 'down');
  assert.equal(comp(j, 'modrinth').label, 'Mody (Modrinth)');
  assert.equal(j.incidents[0].component, 'modrinth');
  for (const host of HOSTS) assert.ok(!text.includes(host), `no ${host} on the public page`);
  assert.doesNotMatch(text, /ECONNREFUSED|błąd połączenia|HTTP \d{3}/);
  // A trailing slash is the same; the page itself is a launcher page like the others.
  assert.equal((await fetch(`${base}/api/status/`)).status, 200);
});

test('/status: the page is served with the site\'s look and CSP, in the sitemap, linked from the footer and Pomoc', async () => {
  const res = await fetch(`${base}/status`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'; style-src 'self'/);
  const html = await res.text();
  assert.match(html, /<title>Status usług – Hammer Launcher<\/title>/);
  assert.match(html, /<h1 id="page-h">Status usług<\/h1>/);
  for (const id of ['status-now', 'status-title', 'status-note', 'status-list', 'status-incidents', 'status-no-incidents']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('<symbol id="i-pulse"'), 'its icon is in the sprite');
  assert.doesNotMatch(html, /<style|style="|<script(?! src="\/assets\/_v\/[0-9a-f]{8}\/launcher(?:-head)?\.js"><\/script>)/);
  assert.match(await (await fetch(`${base}/sitemap.xml`)).text(), /<loc>[^<]*\/status<\/loc>/);
  const help = await (await fetch(`${base}/pomoc`)).text();
  assert.match(help, /<a class="go-card" href="\/status">/);
  assert.match(help, /<footer[\s\S]*<a href="\/status"[^>]*>Status usług<\/a>/);
  // The script that draws it is the launcher's one script; its styles are in launcher.css.
  const js = await (await fetch(`${base}/assets/launcher.js`)).text();
  assert.match(js, /api\('\/api\/status'\)/);
  assert.match(await (await fetch(`${base}/assets/launcher.css`)).text(), /\.uptime \{[^}]*repeat\(168/);
});

// ── The alarm on Discord ──
const statusMessages = () => guild.channels.cache.get(db.channelId(guild.id, 'status')).messageList;
const logMessages = () => guild.channels.cache.get(db.channelId(guild.id, 'serverLogs')).messageList;
const lastEmbed = (list) => list.at(-1).embeds[0];
/** The board: #📶 status's card, as tracked by /build. */
const boardId = (g = guild) => db.build(g.id).posts.status[0].id;
const alarmPosts = () => statusMessages().filter((m) => m.embeds?.length);
/** Rounds of checks from `from`, one STEP apart; → the time of the last one. */
async function rounds(from, n) {
  let now = from;
  for (let i = 0; i < n; i++) {
    now = from + i * STEP;
    await status.check({ now });
  }
  return now;
}

test('the alarm: one message on #📶 status per outage – whose side, what to do; the team\'s log knows the hosts; nothing twice', async (t) => {
  t.after(() => (env.web.publicUrl = ''));
  env.web.publicUrl = 'https://hammerclient.example';
  fresh();
  assert.ok(alarm.statusChannel(guild), '/build made #📶 status');
  const card = statusMessages().length; // the card that explains the channel
  assert.ok(card >= 1);

  // Right after a start nothing is posted before the first fresh round of checks.
  db.guild(guild.id).statusAlarm = { posts: [] };
  assert.deepEqual(await alarm.sync(guild, T0), { posted: 0, edited: 0, closed: 0 });

  await status.check({ now: T0 });
  breakHosts(['piston-meta.mojang.com'], 503); // Mojang's file server: the downloads and Java at once
  breakHosts(['login.live.com'], 'refused');
  let now = await rounds(T0 + STEP, 2);
  // Mojang answered „broken” (503): down after 2 rounds. Login never answered – that could be the bot's own network
  // as well, so it needs NET_DOWN_AFTER rounds.
  assert.deepEqual(status.openIncidents().map((i) => i.component).sort(), ['java', 'minecraft']);
  now = await rounds(T0 + STEP, status.NET_DOWN_AFTER);
  assert.deepEqual(status.openIncidents().map((i) => i.component).sort(), ['java', 'login', 'minecraft']);
  const logsBefore = logMessages().length;
  assert.deepEqual(await alarm.sync(guild, now), { posted: 1, edited: 0, closed: 0 });
  assert.equal(statusMessages().length, card + 1, 'one message for everything that went down together (the board moved under it)');
  assert.equal(alarmPosts().length, 1);
  const post = alarmPosts()[0];
  assert.equal(statusMessages().at(-1).id, boardId(), 'the board is the newest message again');
  assert.equal(statusMessages().at(-2), post);
  const e = post.embeds[0];
  assert.match(e.title, /^🔴 Nie działają: /);
  for (const label of ['Logowanie Microsoft / Xbox / Minecraft', 'Pobieranie Minecrafta', 'Java']) assert.ok(e.title.includes(label), label);
  assert.match(e.description, /To awaria po stronie Microsoftu/);
  assert.match(e.description, /To awaria po stronie Mojang/);
  assert.match(e.description, /Co możesz zrobić\?[\s\S]*Nie reinstaluj launchera/);
  assert.match(e.description, /To potwierdzona awaria/);
  assert.match(e.description, new RegExp(`<t:${Math.floor((T0 + STEP) / 1000)}:t>`), 'since when');
  assert.equal(e.url, 'https://hammerclient.example/status');
  assert.equal(post.components[0].components[0].url, 'https://hammerclient.example/status', 'the page as a button');
  assert.deepEqual(post.body.allowedMentions, { parse: [] });
  // The team's log: the same, with the hosts and errors (never on the players' message).
  assert.equal(logMessages().length, logsBefore + 1);
  const log = lastEmbed(logMessages());
  assert.match(log.title, /Status usług: awaria/);
  assert.match(log.description, /login\.live\.com – błąd połączenia \(ECONNREFUSED\)/);
  assert.match(log.description, /piston-meta\.mojang\.com – HTTP 503/);
  assert.ok(log.description.includes(post.url));
  assert.doesNotMatch(e.description, /mojang\.com|live\.com|HTTP 503/);

  // The next minute, the next round: nothing new – nothing posted, nothing edited (only the board shows the new round, in place).
  const board = boardId();
  now = await rounds(now + STEP, 1);
  assert.deepEqual(await alarm.sync(guild, now), { posted: 0, edited: 0, closed: 0 });
  assert.equal(statusMessages().length, card + 1);
  assert.equal(post.edits ?? 0, 0);
  assert.equal(boardId(), board, 'the newest already – not moved');
  // Saved in db.json: a restart never posts it again.
  assert.deepEqual(db.guild(guild.id).statusAlarm.posts.map((p) => [p.messageId, Object.keys(p.parts).sort()]), [[post.id, ['java', 'login', 'minecraft']]]);
  status._reset(); // „a restart”: no round counted yet – quiet
  assert.deepEqual(await alarm.sync(guild, now), { posted: 0, edited: 0, closed: 0 });

  // Mojang works again first: its parts are marked ✅ in the same message, login is still down.
  broken.delete('piston-meta.mojang.com');
  now = await rounds(now + STEP, 2); // (login fails twice again in this process – the same open incident)
  assert.deepEqual(await alarm.sync(guild, now), { posted: 0, edited: 1, closed: 0 });
  assert.equal(post.edits, 1);
  assert.match(post.embeds[0].title, /^🔴 Nie działa: Logowanie Microsoft/);
  assert.match(post.embeds[0].description, /✅ Pobieranie Minecrafta\*\*\nDziała znowu od/);
  assert.equal(statusMessages().length, card + 1);

  // Login works again → the message says so at once, but the reply and the log wait QUIET_MS (a service that is back
  // for one round may fail again).
  heal();
  const back = await rounds(now + STEP, 1);
  assert.deepEqual(await alarm.sync(guild, back + 60_000), { posted: 0, edited: 1, closed: 0 });
  assert.match(post.embeds[0].title, /^✅ Naprawione: /);
  assert.equal(statusMessages().length, card + 1, 'no reply yet');
  // It fails again within that time: the same message carries on („z przerwami”), no new alarm.
  breakHosts(['login.live.com'], 503);
  now = await rounds(back + STEP, 2);
  assert.deepEqual(await alarm.sync(guild, now), { posted: 0, edited: 1, closed: 0 });
  assert.equal(statusMessages().length, card + 1, 'no second alarm');
  assert.match(post.embeds[0].description, /Nie działa \(z przerwami\)/);

  // Back for good: after QUIET_MS the message turns green, a reply tells everybody, the log hears it too.
  heal();
  const fixedAt = await rounds(now + STEP, 1);
  assert.deepEqual(await alarm.sync(guild, fixedAt + 60_000), { posted: 0, edited: 1, closed: 0 });
  const logs = logMessages().length;
  assert.deepEqual(await alarm.sync(guild, fixedAt + alarm.QUIET_MS), { posted: 0, edited: 0, closed: 1 });
  assert.match(post.embeds[0].title, /^✅ Naprawione: /);
  assert.equal(post.embeds[0].color, require('../src/lib/theme').COLORS.success);
  assert.match(post.embeds[0].description, /✅ Logowanie Microsoft \/ Xbox \/ Minecraft\*\* – nie działało od/);
  const reply = statusMessages().at(-2);
  assert.equal(statusMessages().length, card + 2);
  assert.equal(statusMessages().at(-1).id, boardId(), 'the board under the reply');
  assert.match(reply.content, /✅ \*\*.*Logowanie Microsoft.*\*\* działają znowu – awaria trwała \*\*/);
  assert.deepEqual(reply.body.reply, { messageReference: post.id, failIfNotExists: false });
  assert.deepEqual(reply.body.allowedMentions, { parse: [], repliedUser: false });
  assert.equal(logMessages().length, logs + 1);
  assert.match(lastEmbed(logMessages()).title, /Status usług: naprawione/);
  assert.deepEqual(db.guild(guild.id).statusAlarm.posts, [], 'done – nothing left to watch');
  assert.deepEqual(await alarm.sync(guild, fixedAt + 2 * alarm.QUIET_MS), { posted: 0, edited: 0, closed: 0 });
  assert.equal(statusMessages().length, card + 2);
});

test('the alarm without #📶 status (a server built before it existed): only the team\'s log, with how to add the channel', async (t) => {
  fresh();
  const id = db.channelId(guild.id, 'status');
  const channel = guild.channels.cache.get(id);
  guild.channels.cache.delete(id);
  t.after(() => guild.channels.cache.set(id, channel));
  const sent = channel.messageList.length;
  await status.check({ now: T0 });
  breakHosts(['api.modrinth.com'], 500);
  const now = await rounds(T0 + STEP, 2);
  const logs = logMessages().length;
  assert.deepEqual(await alarm.sync(guild, now), { posted: 1, edited: 0, closed: 0 });
  assert.equal(channel.messageList.length, sent);
  assert.equal(logMessages().length, logs + 1);
  assert.match(lastEmbed(logMessages()).description, /Mody \(Modrinth\)[\s\S]*nie ma kanału #📶 status[\s\S]*tylko:update/);
  heal();
  const fixedAt = await rounds(now + STEP, 1);
  assert.deepEqual(await alarm.sync(guild, fixedAt + alarm.QUIET_MS), { posted: 0, edited: 0, closed: 1 });
  assert.match(lastEmbed(logMessages()).title, /naprawione/);
});

test('the board: #📶 status\'s card shows what works right now – each service, how fast, its last 24 hours, the last check – and stays the newest message', async (t) => {
  const { textOf } = require('./helpers/fakeInteraction');
  const { COLORS } = require('../src/lib/theme');
  const accent = (m) => (m.body.components[0].toJSON?.() ?? m.body.components[0]).accent_color;
  const board = () => statusMessages().find((m) => m.id === boardId());
  const at = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;
  t.after(() => (db.guild(guild.id).statusAlarm = { posts: [] }));
  fresh();
  db.guild(guild.id).statusAlarm = { posts: [] };
  const N = Date.now() - 3 * STEP; // (the board says „dawno nie sprawdzaliśmy” about checks older than 10 minutes)

  // Everything works: green, each service with its answer time and 24 hours, when it was checked.
  await status.check({ now: N });
  assert.equal(await alarm.keepBoard(guild), 'edited', 'the newest message already – edited in place');
  let text = textOf(board().body);
  assert.match(text, /### ✅ Wszystko działa/);
  for (const c of status.COMPONENTS) assert.match(text, new RegExp(`✅ \\*\\*${c.label.replace(/[()/]/g, '\\$&')}\\*\\* – działa · odpowiada w \\d+ ms · 24 h: 100%`), c.id);
  assert.ok(text.includes(`Ostatnie sprawdzenie: ${at(N)}`), 'the proof the checks run');
  assert.match(text, /bot napisze o tym \*\*tutaj, sam\*\*[\s\S]*Ta karta\*\* – zawsze na samym dole kanału/);
  assert.equal(accent(board()), COLORS.success);
  const edits = board().edits;
  assert.equal(await alarm.keepBoard(guild), null, 'nothing new – not edited again');
  assert.equal(board().edits, edits);

  // An outage: the alarm is posted, the board goes under it and turns red – since when, how much of the day worked.
  const before = boardId();
  breakHosts(['cdn.modrinth.com'], 503);
  const now = await rounds(N + STEP, 2);
  assert.deepEqual(await alarm.sync(guild, now), { posted: 1, edited: 0, closed: 0 });
  assert.notEqual(boardId(), before, 'sent again at the bottom');
  assert.ok(!statusMessages().some((m) => m.id === before), 'the old one is gone');
  assert.equal(statusMessages().at(-1).id, boardId());
  assert.match(statusMessages().at(-2).embeds[0].title, /Nie działa: Mody \(Modrinth\)/);
  text = textOf(board().body);
  assert.match(text, /### 🔴 Nie działa: Mody \(Modrinth\)\n-# Co możesz zrobić – w wiadomości bota nad tą kartą/);
  assert.ok(text.includes(`🔴 **Mody (Modrinth)** – nie działa od ${at(N + STEP)} · 24 h: 33,33%`));
  assert.match(text, /✅ \*\*Fabric\*\* – działa/);
  assert.equal(accent(board()), COLORS.danger);

  // Somebody deleted it: back at once, and /zbuduj tylko:update keeps editing the right one.
  await board().delete();
  assert.equal(await alarm.keepBoard(guild), 'moved');
  assert.equal(statusMessages().at(-1).id, boardId());

  // Discord does not answer for a moment (an error that is not „Unknown Message”): no second board, the same one stays known.
  const known = boardId();
  const count = statusMessages().length;
  const place = guild.channels.cache.get(db.channelId(guild.id, 'status'));
  const real = place.messages.fetch;
  place.messages.fetch = async () => {
    throw Object.assign(new Error('Service Unavailable'), { status: 503 });
  };
  try {
    assert.equal(await alarm.keepBoard(guild), null);
  } finally {
    place.messages.fetch = real;
  }
  assert.deepEqual([statusMessages().length, boardId()], [count, known]);

  // Slow answers: yellow.
  heal();
  await status.check({ now: now + STEP, slowMs: -1 });
  await status.check({ now: now + 2 * STEP, slowMs: -1 });
  assert.equal(await alarm.keepBoard(guild), 'edited');
  text = textOf(board().body);
  assert.match(text, /### 🟡 Działa, ale wolniej: /);
  assert.match(text, /🟡 \*\*Java\*\* – działa, ale wolno \(odpowiada w \d+ ms\)/);
  assert.equal(accent(board()), COLORS.warning);

  // A round that did not count (the bot's own connection) is said – the services may well work.
  t.mock.method(console, 'warn', () => {});
  breakHosts(['*'], 'refused');
  await status.check({ now: now + 3 * STEP });
  await alarm.keepBoard(guild);
  assert.ok(textOf(board().body).includes(`⚠️ Sprawdzenie ${at(now + 3 * STEP)} się nie liczy – zawiódł internet po naszej stronie`));

  // Checks that stopped long ago: never „Wszystko działa” from old data.
  fresh();
  await status.check({ now: T0 });
  await alarm.keepBoard(guild);
  assert.match(textOf(board().body), /### ⏳ Dawno nie sprawdzaliśmy/);
  assert.equal(accent(board()), COLORS.brand);
});

test('/zbuduj tylko:update on a server built before #📶 status: the channel and its card appear after #faq, read-only', async () => {
  const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
  const handle = require('../src/handlers/interactions');
  const commands = require('../src/commands')();
  const old = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild: old, mode: 'add', invokerId: old.ownerId });
  // The server as it was: no #status, nothing about it in the build record.
  const b = db.build(old.id);
  await old.channels.cache.get(b.channels.status).delete();
  const { status: _c, ...channels } = b.channels;
  const { status: _p, ...posts } = b.posts;
  db.setBuild(old.id, { ...b, channels, posts });
  assert.equal(alarm.statusChannel(old), null);

  const i = createInteraction({ guild: old, member: old.members.cache.get(old.ownerId) ?? old.addMember(old.ownerId), kind: 'command', commandName: 'build', options: { only: 'update' } });
  await handle(i, commands);
  assert.match(textOf(lastResponse(i)), /Serwer zaktualizowany/);
  const channel = alarm.statusChannel(old);
  assert.ok(channel, '#📶 status is there');
  assert.match(channel.name, /📶/);
  const parent = db.build(old.id).categories.catLauncher;
  const keyOf = Object.fromEntries(Object.entries(db.build(old.id).channels).map(([k, id]) => [id, k]));
  const order = [...old.channels.cache.values()].filter((c) => c.parentId === parent).sort((a, z) => a.position - z.position).map((c) => keyOf[c.id] ?? c.name);
  assert.deepEqual(order.slice(-2), ['faq', 'status']);
  assert.equal(channel.messageList.length, 1, 'its card');
  assert.match(textOf(channel.messageList[0].body), /Status usług[\s\S]*bot napisze o tym \*\*tutaj, sam\*\*[\s\S]*Naprawione/);
  // Members read it, only the bot writes there.
  const { PermissionFlagsBits: P } = require('discord.js');
  const member = old.addMember('300000000000000777', [db.roleId(old.id, 'member')]);
  assert.ok(channel.permissionsFor(member).has(P.ViewChannel) && !channel.permissionsFor(member).has(P.SendMessages), 'read-only for members');
});

test('the monitor starts with the website (after web.json is loaded) and stops with it', async (t) => {
  // (the site's „Strona na porcie …” would go to the test runner's own channel – kept out of it)
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  status.stop();
  assert.equal(status.start({ everyMs: 3_600_000, firstMs: 3_600_000 }), true);
  assert.equal(status.start(), false, 'once');
  assert.equal(status.running(), true);
  status.stop();
  assert.equal(status.running(), false);

  const website = require('../src/features/website');
  const saved = { ...env.web };
  Object.assign(env.web, { enabled: true, port: 0 });
  try {
    website.start({});
    const server = website._server();
    assert.ok(server);
    await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
    assert.equal(status.running(), true, 'Hammer Launcher\'s site checks the services');
    await new Promise((r) => {
      server.once('close', r);
      website.stop();
    });
    assert.equal(status.running(), false);
  } finally {
    Object.assign(env.web, saved);
  }
});
