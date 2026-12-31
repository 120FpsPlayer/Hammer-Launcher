'use strict';

// The launcher's API is called over real HTTP (a local server) – keep the real fetch the test setup replaces.
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { env } = require('../src/env');
const plus = require('../src/lib/plus');
const featured = require('../src/features/featured');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const shop = require('../src/web/shop');
const plusset = require('../src/web/plusset');
const { plain: without, theirs } = require('./helpers/seasonIds');
const codes = require('../src/web/codes');
const { createWebServer } = require('../src/web/server');

const DAY = 86_400_000;
const newKey = () => crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const KEY = newKey();
const account = () => crypto.randomBytes(16).toString('hex'); // a Minecraft UUID nobody has used yet
const dashed = (mc) => `${mc.slice(0, 8)}-${mc.slice(8, 12)}-${mc.slice(12, 16)}-${mc.slice(16, 20)}-${mc.slice(20)}`;

let guild;
let site;
let base;
let ip = 0;
let from; // every test calls from its own address, so the per-IP limits of one never reach another

test.before(async () => {
  guild = new FakeGuild();
  website._setClient(guild.client);
  webStore.load();
  site = createWebServer({ featured: website.featuredForLauncher, plus: website.panelPlus });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref(); // the run ends when the tests are done, also where this hook's "after" only runs at exit (Node 18)
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => site?.close());
/** Every test starts from the same state – called first in each one (no hooks, so it reads top to bottom). */
function reset() {
  env.plusPrivateKey = KEY;
  from = `10.20.30.${++ip}`;
}

/** → { status, body (parsed JSON or text), headers } */
async function call(method, path, { code, body, headers = {}, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': from, ...(code && { authorization: `Bearer ${code}` }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON (the /join page, an empty answer)
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
const isError = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body), ['error'], 'errors are { error }');
  assert.match(res.body.error, pattern);
};

test('health says whether Hammer+ is configured; answers carry the website\'s security headers and work from the launcher\'s window', async () => {
  reset();
  const on = await call('GET', '/api/launcher/health');
  assert.equal(on.status, 200);
  assert.deepEqual(on.body, { ok: true, plus: true });
  assert.equal(on.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(on.headers.get('x-frame-options'), 'DENY');
  assert.equal(on.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(on.headers.get('cache-control'), 'no-store');
  assert.match(on.headers.get('content-type'), /^application\/json/);
  assert.equal(on.headers.get('access-control-allow-origin'), '*');

  env.plusPrivateKey = '';
  assert.deepEqual((await call('GET', '/api/launcher/health')).body, { ok: true, plus: false });
  env.plusPrivateKey = 'not a key';
  assert.deepEqual((await call('GET', '/api/launcher/health')).body, { ok: true, plus: false });

  // A browser-like window asks first whether it may send the Authorization header.
  const preflight = await call('OPTIONS', '/api/launcher/cloud', { headers: { origin: 'app://hammer-launcher', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization, content-type' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.match(preflight.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/);

  // Unknown paths and wrong methods are errors in the same shape – never the store page.
  isError(await call('GET', '/api/launcher/nope'), 404, /Nie znaleziono/);
  isError(await call('GET', '/api/launcher/constructor'), 404, /Nie znaleziono/);
  isError(await call('POST', '/api/launcher/cloud', { body: {} }), 405, /Niedozwolona metoda/);
  isError(await call('GET', '/api/launcher/cape'), 405, /Niedozwolona metoda/);
  isError(await call('PUT', '/api/launcher/featured', { body: {} }), 405, /Niedozwolona metoda/);
  assert.equal((await call('GET', '/api/launcher/health')).headers.get('access-control-allow-origin'), '*');
});

test('featured: the servers from /polecane, public and cacheable for 5 minutes', async () => {
  reset();
  const empty = await call('GET', '/api/launcher/featured');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, { servers: [], bumpedAt: null, nextBumpAt: null });
  assert.equal(empty.headers.get('cache-control'), 'public, max-age=300');

  featured.add(guild.id, { name: 'Hammer SMP', address: 'mc.hammershop.pl', description: 'Survival z ekonomią.', tags: 'survival, pvp', icon: 'https://cdn.hammershop.pl/smp.png', mc: '1.21.4', loader: 'fabric', pack: 'hammer-smp', addedBy: '1' });
  const one = await call('GET', '/api/launcher/featured');
  assert.deepEqual(one.body, { servers: [{ id: 'hammer-smp', name: 'Hammer SMP', address: 'mc.hammershop.pl', description: 'Survival z ekonomią.', tags: ['survival', 'pvp'], icon: 'https://cdn.hammershop.pl/smp.png', mc: '1.21.4', loader: 'fabric', pack: 'hammer-smp', bumped: false }], bumpedAt: null, nextBumpAt: null }, 'one server: no turns');
  assert.equal(one.headers.get('cache-control'), 'public, max-age=300');
  featured.add(guild.id, { name: 'Lobby', address: '123.45.67.89:25570', description: 'Minigry.' });
  // The servers take turns at the top (src/features/featured.js – bump): Lobby's turn now.
  const slot = Math.floor(Date.now() / featured.BUMP_MS);
  db.guild(guild.id).featuredBump = { id: 'lobby', addedAt: featured.find(guild.id, 'lobby').addedAt, slot };
  const res = await call('GET', '/api/launcher/featured');
  assert.deepEqual(res.body, {
    servers: [
      { id: 'lobby', name: 'Lobby', address: '123.45.67.89:25570', description: 'Minigry.', tags: [], icon: null, mc: null, loader: null, pack: null, bumped: true },
      { id: 'hammer-smp', name: 'Hammer SMP', address: 'mc.hammershop.pl', description: 'Survival z ekonomią.', tags: ['survival', 'pvp'], icon: 'https://cdn.hammershop.pl/smp.png', mc: '1.21.4', loader: 'fabric', pack: 'hammer-smp', bumped: false },
    ],
    bumpedAt: new Date(slot * featured.BUMP_MS).toISOString(),
    nextBumpAt: new Date((slot + 1) * featured.BUMP_MS).toISOString(),
  });
  // A cache keeps it 5 minutes at most – and never past the next turn.
  const age = Number(/^public, max-age=(\d+)$/.exec(res.headers.get('cache-control'))?.[1]);
  const untilNext = Math.ceil(((slot + 1) * featured.BUMP_MS - Date.now()) / 1000);
  assert.ok(age >= 1 && age <= 300 && Math.abs(age - Math.min(300, untilNext)) <= 2, res.headers.get('cache-control'));
  featured.remove(guild.id, 'lobby');
  assert.deepEqual((await call('GET', '/api/launcher/featured')).body.servers.map((s) => s.id), ['hammer-smp']);

  // No Hammer+ needed, and it works before the key is set.
  env.plusPrivateKey = '';
  assert.equal((await call('GET', '/api/launcher/featured')).status, 200);
});

test('Bearer: no code, a broken, changed, foreign or expired code → 401; no key on the server → 503', async () => {
  reset();
  const mc = account();
  const good = plus.issue({ mc, days: 30 });
  const [head, payload, signature] = good.split('.');
  const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), mc: account() })).toString('base64url');
  env.plusPrivateKey = newKey();
  const foreign = plus.issue({ mc, days: 30 });
  env.plusPrivateKey = KEY;
  const expired = plus.issue({ mc, days: 1, now: Date.now() - 2 * DAY });

  const endpoints = [['GET', '/api/launcher/cloud', undefined], ['PUT', '/api/launcher/cloud', { data: { a: 1 } }], ['PUT', '/api/launcher/cape', { cape: 'gold' }]];
  for (const [method, path, body] of endpoints) {
    const where = `${method} ${path}`;
    const none = await call(method, path, { body });
    isError(none, 401, /Brak kodu Hammer\+/);
    assert.equal(none.headers.get('www-authenticate'), 'Bearer', where);
    isError(await call(method, path, { body, headers: { authorization: `Basic ${Buffer.from('a:b').toString('base64')}` } }), 401, /Brak kodu Hammer\+/);
    isError(await call(method, path, { body, headers: { authorization: 'Bearer' } }), 401, /Brak kodu Hammer\+/);
    isError(await call(method, path, { body, code: 'niby-kod' }), 401, /To nie jest kod Hammer\+/);
    isError(await call(method, path, { body, code: `${head}.${edited}.${signature}` }), 401, /podpis się nie zgadza/);
    isError(await call(method, path, { body, code: foreign }), 401, /podpis się nie zgadza/);
    isError(await call(method, path, { body, code: expired }), 401, /już wygasł/);
  }
  assert.equal(webStore.cloudOf(mc), null, 'nothing was stored');
  assert.equal(webStore.capeOf(mc), null);

  env.plusPrivateKey = '';
  for (const [method, path, body] of endpoints) isError(await call(method, path, { body, code: good }), 503, /Hammer\+ nie jest jeszcze uruchomiony/);
  env.plusPrivateKey = KEY;
  assert.equal((await call('GET', '/api/launcher/cloud', { code: good })).status, 404, 'the good code works again with the key');
});

test('cloud: one copy per Minecraft account – stored, read back, and a stale write gets the stored copy with 409', async () => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  isError(await call('GET', '/api/launcher/cloud', { code }), 404, /Nie masz jeszcze nic zapisanego w chmurze/);

  const before = Date.now();
  const first = await call('PUT', '/api/launcher/cloud', { code, body: { data: { instances: [{ name: 'SMP', mc: '1.21.4' }], settings: { ram: 4096, 'ąę': '✓' } } } });
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body), ['updatedAt']);
  assert.ok(first.body.updatedAt >= before && first.body.updatedAt <= Date.now(), 'updatedAt is the server\'s time in ms');
  const read = await call('GET', '/api/launcher/cloud', { code });
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, { updatedAt: first.body.updatedAt, data: { instances: [{ name: 'SMP', mc: '1.21.4' }], settings: { ram: 4096, 'ąę': '✓' } } });
  assert.equal(read.headers.get('cache-control'), 'no-store');

  // Based on the stored version → accepted, and the version moves forward (also within the same millisecond).
  const second = await call('PUT', '/api/launcher/cloud', { code, body: { data: { v: 2 }, baseUpdatedAt: first.body.updatedAt } });
  assert.equal(second.status, 200);
  assert.ok(second.body.updatedAt > first.body.updatedAt);

  // Another computer still has the first version → 409 with the stored copy, nothing overwritten.
  const stale = await call('PUT', '/api/launcher/cloud', { code, body: { data: { v: 'old computer' }, baseUpdatedAt: first.body.updatedAt } });
  assert.equal(stale.status, 409);
  assert.deepEqual(Object.keys(stale.body).sort(), ['data', 'error', 'updatedAt']);
  assert.match(stale.body.error, /nowsza wersja/);
  assert.equal(stale.body.updatedAt, second.body.updatedAt);
  assert.deepEqual(stale.body.data, { v: 2 });
  assert.deepEqual((await call('GET', '/api/launcher/cloud', { code })).body, { updatedAt: second.body.updatedAt, data: { v: 2 } });

  // Without baseUpdatedAt the launcher overwrites on purpose; a base from the future is fine too.
  const forced = await call('PUT', '/api/launcher/cloud', { code, body: { data: { v: 3 } } });
  assert.equal(forced.status, 200);
  assert.equal((await call('PUT', '/api/launcher/cloud', { code, body: { data: { v: 4 }, baseUpdatedAt: forced.body.updatedAt + 60_000 } })).status, 200);

  // The account is the Minecraft UUID in the code: another code for it sees the same data, another account sees nothing.
  const renewed = plus.issue({ mc, days: 0 });
  assert.deepEqual((await call('GET', '/api/launcher/cloud', { code: renewed })).body.data, { v: 4 });
  const stranger = plus.issue({ mc: account(), days: 30 });
  assert.equal((await call('GET', '/api/launcher/cloud', { code: stranger })).status, 404);
  // A first save with a base (a fresh account that thinks it has a version) is simply stored.
  assert.equal((await call('PUT', '/api/launcher/cloud', { code: stranger, body: { data: {}, baseUpdatedAt: 5 } })).status, 200);

  // Bodies that aren't { data: {…} }.
  isError(await call('PUT', '/api/launcher/cloud', { code, body: '{"data":', raw: true }), 400, /Nieprawidłowy JSON/);
  isError(await call('PUT', '/api/launcher/cloud', { code, body: '', raw: true }), 400, /Nieprawidłowy JSON/);
  isError(await call('PUT', '/api/launcher/cloud', { code, body: [1, 2] }), 400, /obiekt JSON/);
  for (const data of [undefined, null, 'tekst', 5, [1]]) isError(await call('PUT', '/api/launcher/cloud', { code, body: { data } }), 400, /Brakuje pola „data”/);
  for (const baseUpdatedAt of ['wczoraj', -1, {}, true]) isError(await call('PUT', '/api/launcher/cloud', { code, body: { data: {}, baseUpdatedAt } }), 400, /baseUpdatedAt/);
  const nested = `{"data":${'{"a":'.repeat(200)}1${'}'.repeat(200)}}`;
  isError(await call('PUT', '/api/launcher/cloud', { code, body: nested, raw: true }), 400, /zbyt głęboko zagnieżdżone/);
  assert.deepEqual((await call('GET', '/api/launcher/cloud', { code })).body.data, { v: 4 }, 'refused writes change nothing');
  // The launcher isn't a browser form: JSON without the JSON content type is still JSON.
  assert.equal((await call('PUT', '/api/launcher/cloud', { code, body: '{"data":{"v":5}}', raw: true, headers: { 'content-type': 'text/plain' } })).status, 200);
});

test('cloud: at most 256 KB per save – more is refused with 413 and the stored copy stays', async () => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const body = (bytes) => {
    const shell = JSON.stringify({ data: { blob: '' } });
    return JSON.stringify({ data: { blob: 'x'.repeat(bytes - shell.length) } });
  };
  const fits = body(launcher.CLOUD_LIMIT);
  assert.equal(Buffer.byteLength(fits), 256 * 1024);
  assert.equal((await call('PUT', '/api/launcher/cloud', { code, body: fits, raw: true })).status, 200, 'exactly 256 KB fits');
  const stored = (await call('GET', '/api/launcher/cloud', { code })).body;
  assert.equal(stored.data.blob.length, fits.length - JSON.stringify({ data: { blob: '' } }).length);

  isError(await call('PUT', '/api/launcher/cloud', { code, body: body(launcher.CLOUD_LIMIT + 1), raw: true }), 413, /najwyżej 256 KB/);
  isError(await call('PUT', '/api/launcher/cloud', { code, body: body(1024 * 1024), raw: true }), 413, /najwyżej 256 KB/);
  assert.equal((await call('GET', '/api/launcher/cloud', { code })).body.updatedAt, stored.updatedAt, 'the stored copy is untouched');

  // Sent in pieces without saying how much is coming: counted as it arrives.
  const chunked = await new Promise((resolve, reject) => {
    const req = http.request(`${base}/api/launcher/cloud`, { method: 'PUT', headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json', 'x-forwarded-for': from } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
    });
    req.on('error', reject);
    req.write('{"data":{"blob":"');
    for (let k = 0; k < 10; k += 1) req.write('y'.repeat(40 * 1024));
    req.end('"}}');
  });
  assert.equal(chunked.status, 413);
  assert.match(chunked.body.error, /najwyżej 256 KB/);

  // A cape choice is a few bytes – its body is capped far lower.
  isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold', padding: 'x'.repeat(8 * 1024) } }), 413, /najwyżej 4 KB/);
  // Without a working code nothing is read at all.
  isError(await call('PUT', '/api/launcher/cloud', { body: body(1024 * 1024), raw: true }), 401, /Brak kodu Hammer\+/);
});

test('capes: an account picks one of the first six, everyone can look it up, null takes it off', async () => {
  reset();
  const mc = account();
  const other = account();
  const code = plus.issue({ mc, days: 30 });
  const first = ['hammer', 'gold', 'ember', 'royal', 'frost', 'crimson'];
  assert.deepEqual(launcher.CAPES.slice(0, 6), first, 'the ones every Hammer Client knows (the later ones: a test of their own)');

  for (const cape of first) {
    const set = await call('PUT', '/api/launcher/cape', { code, body: { cape } });
    assert.equal(set.status, 200);
    assert.deepEqual(set.body, { cape });
    assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body, { capes: { [mc]: cape } });
  }

  // Not a cape → 400, and the choice stays.
  for (const cape of ['diamond', 'GOLD', '', 5, ['gold'], { id: 'gold' }, true]) isError(await call('PUT', '/api/launcher/cape', { code, body: { cape } }), 400, /Nieznana peleryna\. Do wyboru: hammer, gold, ember, royal, frost, crimson/);
  isError(await call('PUT', '/api/launcher/cape', { code, body: {} }), 400, /Nieznana peleryna/);
  isError(await call('PUT', '/api/launcher/cape', { code, body: 'gold', raw: true }), 400, /Nieprawidłowy JSON/);
  assert.equal(webStore.capeOf(mc), 'crimson');

  // The lookup is public (no code), takes many accounts, and answers under the spelling that was asked for.
  await call('PUT', '/api/launcher/cape', { code: plus.issue({ mc: other, days: 0 }), body: { cape: 'frost' } });
  const nobody = account();
  const many = await call('GET', `/api/launcher/capes?uuids=${mc},${nobody},${other}`);
  assert.equal(many.status, 200);
  assert.deepEqual(many.body, { capes: { [mc]: 'crimson', [other]: 'frost' } });
  assert.equal(many.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${dashed(mc).toUpperCase()}, ${other} ,,nie-uuid,__proto__`)).body, { capes: { [dashed(mc).toUpperCase()]: 'crimson', [other]: 'frost' } });
  assert.deepEqual((await call('GET', '/api/launcher/capes')).body, { capes: {} });
  assert.deepEqual((await call('GET', '/api/launcher/capes?uuids=')).body, { capes: {} });

  // At most 100 accounts per question.
  const hundred = [mc, ...Array.from({ length: 99 }, account)];
  assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${hundred.join(',')}`)).body, { capes: { [mc]: 'crimson' } });
  isError(await call('GET', `/api/launcher/capes?uuids=${[...hundred, account()].join(',')}`), 400, /Najwyżej 100 kont/);

  const off = await call('PUT', '/api/launcher/cape', { code, body: { cape: null } });
  assert.deepEqual(off.body, { cape: null });
  assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc},${other}`)).body, { capes: { [other]: 'frost' } });
});

test('capes are shown only while the account\'s Hammer+ runs – and come back when it is renewed', async () => {
  reset();
  const mc = account();
  const forever = account();
  const month = plus.issue({ mc, days: 30 });
  await call('PUT', '/api/launcher/cape', { code: month, body: { cape: 'royal' } });
  await call('PUT', '/api/launcher/cape', { code: plus.issue({ mc: forever, days: 0 }), body: { cape: 'ember' } });
  const lookup = async () => (await call('GET', `/api/launcher/capes?uuids=${mc},${forever}`)).body.capes;
  assert.deepEqual(await lookup(), { [mc]: 'royal', [forever]: 'ember' });

  const clock = Date.now;
  try {
    // 29 days later: still running. 31 days later: Hammer+ has run out – the cape is no longer shown, the code no longer works.
    Date.now = () => clock() + 29 * DAY;
    assert.deepEqual(await lookup(), { [mc]: 'royal', [forever]: 'ember' });
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(), { [forever]: 'ember' }, 'a code that never expires keeps its cape');
    isError(await call('PUT', '/api/launcher/cape', { code: month, body: { cape: 'gold' } }), 401, /już wygasł/);
    assert.deepEqual(await lookup(), { [forever]: 'ember' });

    // The customer renews: the launcher signs in with the new code (any call) and the old choice is back.
    const renewed = plus.issue({ mc, days: 30 });
    assert.equal((await call('GET', '/api/launcher/cloud', { code: renewed })).status, 404);
    assert.deepEqual(await lookup(), { [mc]: 'royal', [forever]: 'ember' });

    // A shorter code used later never cuts the longer one short.
    const week = plus.issue({ mc, days: 7 });
    assert.deepEqual((await call('PUT', '/api/launcher/cape', { code: week, body: { cape: 'gold' } })).body, { cape: 'gold' });
    Date.now = () => clock() + 31 * DAY + 20 * DAY;
    assert.deepEqual(await lookup(), { [mc]: 'gold', [forever]: 'ember' }, 'still covered by the 30-day code');
    Date.now = () => clock() + 31 * DAY + 31 * DAY;
    assert.deepEqual(await lookup(), { [forever]: 'ember' });
  } finally {
    Date.now = clock;
  }
});

test('the two free capes need no Hammer+: the account proves itself with its Minecraft sign-in, checked at Mojang', async () => {
  reset();
  const mc = account();
  const asked = [];
  launcher.setProfileFetch(async (url, init) => {
    asked.push({ url, auth: init.headers.authorization });
    if (init.headers.authorization === 'Bearer zly-token') return new Response('{}', { status: 401 });
    return new Response(JSON.stringify({ id: mc, name: 'Darmowy' }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  try {
    const put = (cape, token = 'dobry-token') => call('PUT', '/api/launcher/cape', { body: { cape }, headers: { 'x-minecraft-token': token } });
    assert.deepEqual((await put('ember')).body, { cape: 'ember' });
    assert.deepEqual([asked[0].url, asked[0].auth], ['https://api.minecraftservices.com/minecraft/profile', 'Bearer dobry-token']);
    assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body.capes, { [mc]: 'ember' });
    // A free cape stays visible – there is no Hammer+ to run out.
    const clock = Date.now;
    try {
      Date.now = () => clock() + 400 * DAY;
      assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body.capes, { [mc]: 'ember' });
    } finally {
      Date.now = clock;
    }
    // The other capes are Hammer+; a token Mojang does not take is refused; the same token is not asked about twice.
    isError(await put('royal'), 403, /„Królewska” jest w Hammer\+/);
    isError(await put('smok'), 400, /Nieznana peleryna/);
    isError(await put('hammer', 'zly-token'), 401, /Mojang nie przyjął/);
    const before = asked.length;
    assert.deepEqual((await put('hammer')).body, { cape: 'hammer' });
    assert.equal(asked.length, before, 'remembered for a while');
    assert.deepEqual((await put(null)).body, { cape: null });
    assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body.capes, {});
    // With Hammer+ a free cape picked earlier does not stretch a Hammer+ cape past the code.
    const month = plus.issue({ mc, days: 30 });
    await put('ember');
    await call('PUT', '/api/launcher/cape', { code: month, body: { cape: 'gold' } });
    Date.now = () => clock() + 31 * DAY;
    try {
      assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body.capes, {}, 'the Hammer+ cape ends with the code');
    } finally {
      Date.now = clock;
    }
  } finally {
    launcher.setProfileFetch(null);
  }
});

test('moving capes and cosmetics (Hammer+): others see them next to the cape – older Hammer Clients still get a still cape', async (t) => {
  reset();
  const mc = account();
  const plain = account();
  const code = plus.issue({ mc, days: 30 });
  assert.deepEqual(Object.entries(launcher.MOVING_CAPES).slice(0, 5), [['flame', 'ember'], ['sparks', 'royal'], ['waves', 'frost'], ['aurora', 'frost'], ['galaxy', 'royal']]);
  // the same ids, slot by slot, as Hammer Client's own list (hammer-client/tools/gen_cosmetics.py writes it)
  const mod = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../hammer-client/common/src/main/resources/assets/hammerclient/cosmetics.json'), 'utf8'));
  // (the seasons' things stand at the end of the website's lists; the mod has all of them or none yet – helpers/seasonIds.js)
  const ids = (slot) => theirs(slot, mod.items.filter((i) => i.slot === slot).map((i) => i.id));
  // … and the item skins as Hammer Client's itemskins.json lists them (hammer-client/tools/gen_itemskins.py writes it)
  const skins = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../hammer-client/common/src/main/resources/assets/hammerclient/itemskins.json'), 'utf8'));
  // … and the titles, entrances, walks and poses as its styles.json lists them
  const styles = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../hammer-client/common/src/main/resources/assets/hammerclient/styles.json'), 'utf8'));
  const elytra = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../hammer-client/common/src/main/resources/assets/hammerclient/elytra.json'), 'utf8')).elytra.map((e) => e.id);
  const wardrobe = { ...Object.fromEntries(codes.WARDROBE_SLOTS.map((slot) => [slot, ids(slot)])), elytra, boat: ids('boat'), horse: ids('horse') };
  assert.deepEqual(codes.TRAVEL_SLOTS, ['elytra', 'boat', 'horse']);
  assert.deepEqual(codes.WARDROBE_SLOTS, ['shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura']);
  for (const slot of codes.WARDROBE_SLOTS) assert.ok(wardrobe[slot].length >= 6, `${slot}: something to choose from`);
  const slotOf = (slot) => (slot === 'haloStyle' ? 'halo' : slot);
  assert.deepEqual(Object.fromEntries(Object.entries(launcher.COSMETICS).map(([slot, list]) => [slot, without(slotOf(slot), list)])), {
    wings: ids('wings'), hat: ids('hat'), pet: ids('pet'), haloStyle: ids('halo'), trail: theirs('trail', mod.trails.map((x) => x.id)), ...Object.fromEntries(codes.ITEM_SKIN_SLOTS.map((slot) => [slot, theirs(slot, skins[slot])])),
    title: [...theirs('title', styles.title.sold), ...styles.title.earned, ...styles.title.owner, ...styles.title.plus], entrance: theirs('entrance', styles.entrance), walk: styles.walk, pose: styles.pose, ...wardrobe,
  });
  // every one of them has a Polish name, and no id stands in two slots (the mod and the launcher's pictures go by id – a
  // season's by slot and id: „s1phoenix” is a cape, wings and a pet)
  const named = Object.entries(launcher.COSMETICS).flatMap(([slot, list]) => list.map((id) => [slotOf(slot), id]));
  const everyId = named.filter(([slot, id]) => without(slot, [id]).length);
  for (const [slot, id] of named) assert.ok(codes.NAMES[slot]?.[id], `${slot}/${id} has a name`);
  assert.equal(new Set(everyId.filter(([slot]) => slot !== 'trail').map(([, id]) => id)).size, everyId.filter(([slot]) => slot !== 'trail').length);
  const still = Object.fromEntries(theirs('cape', mod.capes.map((c) => c.id)).map((id) => [id, mod.capes.find((c) => c.id === id).fallback]));
  assert.deepEqual(Object.fromEntries(without('cape', Object.keys(launcher.MOVING_CAPES)).map((id) => [id, launcher.MOVING_CAPES[id]])), still, 'the moving capes and their still look-alikes, as the mod has them');
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;

  // A moving cape and all three cosmetics at once.
  const set = await call('PUT', '/api/launcher/cape', { code, body: { cape: 'flame', cosmetics: { wings: 'angel', halo: true, hat: 'crown' } } });
  assert.equal(set.status, 200);
  assert.deepEqual(set.body, { cape: 'flame', cosmetics: { wings: 'angel', halo: true, haloStyle: 'halo', hat: 'crown', pet: null } }, 'a launcher older than the pets sends no pet: none – and no halo style: the golden one');
  await call('PUT', '/api/launcher/cape', { code: plus.issue({ mc: plain, days: 0 }), body: { cape: 'gold' } });
  assert.deepEqual(await lookup(mc, plain), { capes: { [mc]: 'ember', [plain]: 'gold' }, looks: { [mc]: { cape: 'flame', wings: 'angel', halo: true, hat: 'crown' } } }, 'older clients read capes: the still look-alike');
  assert.deepEqual(await lookup(plain), { capes: { [plain]: 'gold' } }, 'no looks when nobody in the answer needs them');
  for (const cape of ['flame', 'sparks', 'waves', 'aurora', 'lava', 'fireworks', 'galaxy']) {
    assert.deepEqual((await call('PUT', '/api/launcher/cape', { code, body: { cape } })).body, { cape }, 'a launcher that sends no cosmetics changes none');
    assert.deepEqual(await lookup(mc), { capes: { [mc]: launcher.MOVING_CAPES[cape] }, looks: { [mc]: { cape, wings: 'angel', halo: true, hat: 'crown' } } });
  }

  // Only what the slots may hold – anything else is a 400 and nothing changes (not even the cape).
  for (const cosmetics of [{ wings: 'bat' }, { hat: 'angel' }, { wings: ['angel'] }, { halo: 'yes' }, { halo: 1 }, { pet: 'crown' }, { pet: 'wolf' }, { pet: true }, { halo: true, haloStyle: 'crown' }, { halo: true, haloStyle: 7 }, 'angel', [1], 5, true]) {
    isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold', cosmetics } }), 400, /dodat|Pole „halo”|cosmetics/i);
  }
  isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: 'smok', cosmetics: { wings: 'angel' } } }), 400, /Nieznana peleryna\. Do wyboru: hammer, gold, .*, flame, sparks, waves, aurora, galaxy, /);
  assert.equal(webStore.capeOf(mc), 'galaxy', 'the last moving cape is still on');
  // Part of them, then none: an empty slot is null (or left out), halo false.
  assert.deepEqual((await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { wings: null, hat: 'santa' } } })).body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: 'santa', pet: null } });
  assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { hat: 'santa' } } }, 'cosmetics without a cape');
  assert.deepEqual((await call('PUT', '/api/launcher/cape', { code, body: { cape: 'hammer', cosmetics: null } })).body, { cape: 'hammer', cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null } });
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'hammer' } });

  // Like a Hammer+ cape they end with the code – and come back with a renewed one.
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'sparks', cosmetics: { wings: 'dragon', halo: false, hat: 'tophat' } } });
  const clock = Date.now;
  try {
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(mc, plain), { capes: { [plain]: 'gold' } });
    const renewed = plus.issue({ mc, days: 30 });
    assert.equal((await call('GET', '/api/launcher/cloud', { code: renewed })).status, 404);
    assert.deepEqual(await lookup(mc), { capes: { [mc]: 'royal' }, looks: { [mc]: { cape: 'sparks', wings: 'dragon', hat: 'tophat' } } });
  } finally {
    Date.now = clock;
  }
});

test('the pet (Hammer+): one of five follows the player – stored, shown to others, taken off, gone with the code', async (t) => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;
  // (every fifth pet and the last one: a call for each of them all would run into the limit of calls per address)
  assert.ok(launcher.COSMETICS.pet.length >= 25);
  for (const pet of without('pet', launcher.COSMETICS.pet).filter((id, i, all) => i < 5 || i % 5 === 0 || i === all.length - 1)) {
    const set = await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { wings: null, halo: false, hat: null, pet } } });
    assert.deepEqual(set.body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet } });
    assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { pet } } }, `${pet}: a pet alone is a look too`);
  }
  // With everything else, under the spelling asked for.
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'flame', cosmetics: { wings: 'dragon', halo: true, hat: 'crown', pet: 'babydragon' } } });
  assert.deepEqual(await lookup(dashed(mc)), { capes: { [dashed(mc)]: 'ember' }, looks: { [dashed(mc)]: { cape: 'flame', wings: 'dragon', halo: true, hat: 'crown', pet: 'babydragon' } } });
  assert.deepEqual(webStore.cosmeticsOf(mc), { wings: 'dragon', halo: true, hat: 'crown', pet: 'babydragon' });
  // The newer cosmetics, and which halo: every client is told „halo: true” (older ones show the golden one), newer ones
  // read the style.
  const fancy = await call('PUT', '/api/launcher/cape', { code, body: { cape: 'aurora', cosmetics: { wings: 'phoenix', halo: true, haloStyle: 'halofire', hat: 'wizard', pet: 'fox' } } });
  assert.deepEqual(fancy.body, { cape: 'aurora', cosmetics: { wings: 'phoenix', halo: true, haloStyle: 'halofire', hat: 'wizard', pet: 'fox' } });
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'frost' }, looks: { [mc]: { cape: 'aurora', wings: 'phoenix', halo: true, haloStyle: 'halofire', hat: 'wizard', pet: 'fox' } } });
  // the style goes with the halo: off, and no style is told
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'galaxy', cosmetics: { halo: false, haloStyle: 'halovoid', hat: 'catears' } } });
  assert.deepEqual(webStore.cosmeticsOf(mc), { hat: 'catears' });
  for (const id of [...without('wings', launcher.COSMETICS.wings), ...without('hat', launcher.COSMETICS.hat), ...without('halo', launcher.COSMETICS.haloStyle)]) {
    assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname, '../../hammer-launcher/src/renderer/assets/cosmetics', `${id}-front.png`)), `${id}: the launcher has its picture`);
  }
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'flame', cosmetics: { wings: 'dragon', halo: true, hat: 'crown', pet: 'babydragon' } } });
  // A cape change without cosmetics keeps the pet; an older launcher's cosmetics (no pet) take it off.
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold' } });
  assert.equal(webStore.cosmeticsOf(mc).pet, 'babydragon');
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold', cosmetics: { wings: 'dragon', halo: true, hat: 'crown' } } });
  assert.deepEqual(webStore.cosmeticsOf(mc), { wings: 'dragon', halo: true, hat: 'crown' });
  // Only the pet, then nothing at all: the account has no entry left.
  await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { pet: 'ghost' } } });
  assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { pet: 'ghost' } } });
  await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { pet: null } } });
  assert.equal(webStore.cosmeticsOf(mc), null);
  assert.deepEqual(await lookup(mc), { capes: {} });
  // Like the other cosmetics it ends with the code.
  await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { pet: 'bee' } } });
  const clock = Date.now;
  try {
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(mc), { capes: {} });
  } finally {
    Date.now = clock;
  }
  assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { pet: 'bee' } } });
});

test('designed capes (Kreator peleryny, Hammer+): the code is stored and told to newer clients – older ones get the Hammer cape', async (t) => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;
  const design = 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold';
  const set = await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design, cosmetics: { wings: 'angel', halo: true, haloStyle: 'halofrost' } } });
  assert.equal(set.status, 200);
  assert.deepEqual(set.body, { cape: 'design', design, cosmetics: { wings: 'angel', halo: true, haloStyle: 'halofrost', hat: null, pet: null } });
  assert.equal(webStore.capeDesignOf(mc), design);
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'hammer' }, looks: { [mc]: { cape: 'design', capeDesign: design, wings: 'angel', halo: true, haloStyle: 'halofrost' } } });
  // Hammer Client 2.4–2.5 takes the cape from `looks` and draws none it does not know: it is told the still one there
  // too – a design, and a moving cape newer than it; the moving ones it knows stay moving. 2.6+ gets everything.
  const asClient = async (version, who) => (await call('GET', `/api/launcher/capes?uuids=${who}`, { headers: { 'user-agent': `HammerClient/${version}` } })).body;
  assert.deepEqual(await asClient('2.5.2', mc), { capes: { [mc]: 'hammer' }, looks: { [mc]: { cape: 'hammer', wings: 'angel', halo: true, haloStyle: 'halofrost' } } });
  assert.deepEqual((await asClient('2.6.0', mc)).looks[mc].cape, 'design');
  assert.deepEqual((await asClient('2.10.1', mc)).looks[mc].capeDesign, design);
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'galaxy' } });
  assert.deepEqual((await asClient('2.5.2', mc)).looks[mc].cape, 'royal');
  assert.deepEqual((await asClient('2.7.2', mc)).looks[mc].cape, 'galaxy');
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'flame' } });
  assert.deepEqual((await asClient('2.5.2', mc)).looks[mc].cape, 'flame');
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design } });
  // a new design replaces the old one; another cape forgets it
  const other = 'stars-3b1f7a-ffd166-moon-ffd166-silver';
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design: other } });
  assert.equal((await lookup(mc)).looks[mc].capeDesign, other);
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold' } });
  assert.equal(webStore.capeDesignOf(mc), null);
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'gold' }, looks: { [mc]: { cape: 'gold', wings: 'angel', halo: true, haloStyle: 'halofrost' } } });

  // a cape of layers (30 December): the newest Hammer Client gets the code as it is, one before 3.0.5 a design of the first kind like it
  const layered = 'k2012a1810e0402f31ffd166-132828222200ffd1663k';
  assert.equal((await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design: layered } })).status, 200);
  assert.equal(webStore.capeDesignOf(mc), layered);
  assert.equal((await lookup(mc)).looks[mc].capeDesign, layered);
  assert.equal((await asClient('3.0.5', mc)).looks[mc].capeDesign, layered);
  assert.equal((await asClient('3.0.4', mc)).looks[mc].capeDesign, 'gradient-2a1810-e0402f-none-e0402f-gold');
  assert.equal((await asClient('2.5.2', mc)).looks[mc].cape, 'hammer');
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold' } });

  // only a valid code – anything else is a 400 and nothing changes
  for (const bad of [undefined, null, '', 'plaid-1b2a4a-ffbd78-hammer-ffd166-gold', 'stripes-1b2a4a-ffbd78-creeper-ffd166-gold', 'stripes-1b2a4a-ffbd78-hammer-ffd166-glitter', 'stripes-1B2A4A-ffbd78-hammer-ffd166-gold', 'stripes-1b2a4a-ffbd78-hammer-ffd166', `${design}-x`, 42, { design }]) {
    isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design: bad } }), 400, /projektu/);
  }
  assert.equal(webStore.capeOf(mc), 'gold');
  // like every Hammer+ cape it ends with the code
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design } });
  const clock = Date.now;
  try {
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(mc), { capes: {} });
  } finally {
    Date.now = clock;
  }
});

test('„Peleryny 2”: the later capes are the mod’s own list, and a Hammer Client before 3.0.3 is told a still look-alike', async (t) => {
  reset();
  const fs = require('node:fs');
  const path = require('node:path');
  const list = (dir) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', dir, 'capes.json'), 'utf8'));
  const all = list('hammer-client/common/src/main/resources/assets/hammerclient');
  assert.deepEqual(list('hammer-launcher/src/renderer/assets/capes'), all, 'the launcher and the mod show the same capes');
  assert.deepEqual([...launcher.CAPES].sort(), all.filter((c) => !c.frames).map((c) => c.id).sort());
  assert.deepEqual(without('cape', Object.keys(launcher.MOVING_CAPES)), theirs('cape', all.filter((c) => c.frames).map((c) => c.id)));
  assert.deepEqual(all.filter((c) => c.free).map((c) => c.id), launcher.FREE_CAPES);
  for (const c of all.filter((x) => !x.free)) assert.equal(codes.NAMES.cape[c.id], c.name, c.id);
  assert.deepEqual(without('cape', codes.UNLOCKS.cape), [...['gold', 'royal', 'frost', 'crimson', 'flame', 'sparks', 'waves', 'aurora', 'galaxy'], ...launcher.CAPES.slice(6), ...without('cape', Object.keys(launcher.MOVING_CAPES)).slice(5), 'design', 'custom']);

  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const asClient = async (version) => (await call('GET', `/api/launcher/capes?uuids=${mc}`, { headers: { 'user-agent': `HammerClient/${version}` } })).body;
  for (const [cape, alike] of [['sakura', 'crimson'], ['pirate', 'hammer'], ['lava', 'ember'], ['neoncity', 'royal']]) {
    assert.deepEqual((await call('PUT', '/api/launcher/cape', { code, body: { cape } })).body, { cape });
    assert.deepEqual(await asClient('3.0.3'), { capes: { [mc]: alike }, looks: { [mc]: { cape } } }, `${cape}: 3.0.3 draws it`);
    assert.deepEqual((await asClient('3.1.0')).looks[mc], { cape });
    for (const old of ['3.0.2', '2.9.9', '2.5.2']) assert.deepEqual(await asClient(old), { capes: { [mc]: alike }, looks: { [mc]: { cape: alike } } }, `${cape}: ${old} gets the still one`);
  }
});

test('Kreator peleryny bought for młotki: worn and seen without Hammer+, for good', async () => {
  reset();
  const mc = account();
  const design = 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold';
  launcher.setProfileFetch(async () => new Response(JSON.stringify({ id: mc, name: 'Kreatywny' }), { status: 200, headers: { 'content-type': 'application/json' } }));
  try {
    const headers = { 'x-minecraft-token': `token-${mc}` };
    const put = (body) => call('PUT', '/api/launcher/cape', { body, headers });
    isError(await put({ cape: 'design', design }), 403, /Kreator peleryny/);
    const who = { mc, name: 'Kreatywny' };
    shop.grant(who, 1000);
    assert.deepEqual([shop.buy(who, 'cape/design').price, shop.balanceOf(mc)], [500, 500]);
    // „Własna peleryna z obrazka” is a thing of its own: buying the designer does not give it
    assert.deepEqual((await call('GET', '/api/launcher/items', { headers })).body.unlocked.capes, ['design']);
    assert.deepEqual((await put({ cape: 'design', design, cosmetics: { hat: null } })).body, { cape: 'design', design, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null } });
    isError(await put({ cape: 'design', design: 'x' }), 400, /projektu/);
    const seen = { capes: { [mc]: 'hammer' }, looks: { [mc]: { cape: 'design', capeDesign: design } } };
    assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body, seen);
    // set again with Hammer+ on: it stays the account's own once that Hammer+ ends
    const code = plus.issue({ mc, days: 30 });
    assert.equal((await call('PUT', '/api/launcher/cape', { code, body: { cape: 'design', design } })).status, 200);
    const clock = Date.now;
    try {
      Date.now = () => clock() + 400 * DAY;
      assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body, seen);
    } finally {
      Date.now = clock;
    }
    // the cape from one's own picture is the player's own business: nothing of it reaches the website
    shop.buy(who, 'cape/custom');
    assert.deepEqual((await call('GET', '/api/launcher/items', { headers })).body.unlocked.capes.sort(), ['custom', 'design']);
    isError(await put({ cape: 'custom' }), 400, /Nieznana peleryna/);
  } finally {
    launcher.setProfileFetch(null);
  }
});

test('without Hammer+ (the Minecraft sign-in) moving capes and cosmetics are refused – taking cosmetics off works', async () => {
  reset();
  const mc = account();
  launcher.setProfileFetch(async () => new Response(JSON.stringify({ id: mc, name: 'Darmowy' }), { status: 200, headers: { 'content-type': 'application/json' } }));
  try {
    const put = (body) => call('PUT', '/api/launcher/cape', { body, headers: { 'x-minecraft-token': `token-${mc}` } }); // a token of its own: known tokens are remembered
    isError(await put({ cape: 'flame' }), 403, /„Płomień” jest w Hammer\+ – wpisz swój kod .* albo kup to w Sklepie za młotki/);
    isError(await put({ cape: 'design', design: 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold' }), 403, /„Kreator peleryny” jest w Hammer\+ – wpisz swój kod .* albo kup to w Sklepie za młotki/);
    isError(await put({ cape: 'ember', cosmetics: { halo: true } }), 403, /„Złota” jest w Hammer\+/);
    isError(await put({ cape: 'ember', cosmetics: { pet: 'fox' } }), 403, /„Lisek” jest w Hammer\+ – wpisz swój kod/);
    isError(await put({ cape: 'ember', cosmetics: { title: 'title_legend' } }), 403, /„Legenda” to tytuł – tytuły kupuje się w Sklepie Hammer Launchera za młotki/);
    isError(await put({ cape: 'ember', cosmetics: { wings: 'smok' } }), 400, /Nieznany dodatek/);
    assert.deepEqual((await put({ cape: 'ember', cosmetics: null })).body, { cape: 'ember', cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null } });
    assert.deepEqual((await put({ cape: 'ember', cosmetics: { pet: null } })).body, { cape: 'ember', cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null } });
    assert.deepEqual((await put({ cape: 'hammer' })).body, { cape: 'hammer' });
    assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body, { capes: { [mc]: 'hammer' } });
  } finally {
    launcher.setProfileFetch(null);
  }
});

test('Hammer+ lends everything but the titles (the owner, 27 December) – those, and what the owner took out, only who owns it; others see the same', async (t) => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const put = (body) => call('PUT', '/api/launcher/cape', { code, body });
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;
  // Hammer+ alone is enough – a moving cape, the last of a kind – and others see it.
  const all = { wings: 'galaxy', halo: true, haloStyle: 'haloheart', hat: 'sombrero', pet: 'jellyfish', trail: 'toxic', sword: 'sword_cosmic', trident: 'trident_cosmic', entrance: 'entrance_glitch', aura: 'musicaura' };
  assert.equal((await put({ cape: 'fireworks', cosmetics: all })).status, 200);
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'crimson' }, looks: { [mc]: { cape: 'fireworks', ...all } } });
  assert.equal((await put({ cape: 'crimson', cosmetics: { pet: 'bee' } })).status, 200);
  // A title never, nor what the owner took out („W Hammer+” off): refused, and nothing changes.
  const out = ['cape/galaxy', 'pet/minihammer', 'halo/halovoid', 'sword/sword_cosmic', 'hat/catears', 'trail/rainbow'];
  shop.setSettings({ plus: Object.fromEntries(out.map((key) => [key, false])) });
  t.after(() => shop.setSettings({ plus: Object.fromEntries(out.map((key) => [key, true])) }));
  const title = { cape: 'gold', cosmetics: { title: 'title_legend' } };
  const newest = { code, body: title, headers: { 'user-agent': 'Hammer-Launcher/2.1.1 (Windows)' } };
  isError(await call('PUT', '/api/launcher/cape', newest), 403, /„Legenda” to tytuł – tytuły kupuje się w Sklepie Hammer Launchera za młotki, także z Hammer\+/);
  // … but a launcher from before that rule keeps its look: only the title goes
  const older = await call('PUT', '/api/launcher/cape', { ...newest, headers: { 'user-agent': 'Hammer-Launcher/2.0.7 (Windows)' }, body: { cape: 'crimson', cosmetics: { pet: 'bee', title: 'title_legend' } } });
  assert.deepEqual([older.status, older.body.cosmetics.pet, older.body.cosmetics.title ?? null], [200, 'bee', null]);
  for (const [body, name] of [[{ cape: 'galaxy' }, 'Galaktyka'], [{ cape: 'gold', cosmetics: { pet: 'minihammer' } }, 'Młotek'], [{ cape: 'gold', cosmetics: { halo: true, haloStyle: 'halovoid' } }, 'Mroczna'], [{ cape: 'gold', cosmetics: { sword: 'sword_cosmic' } }, 'Kosmiczny'], [{ cape: null, cosmetics: { hat: 'catears' } }, 'Kocie uszy']]) {
    isError(await put(body), 403, new RegExp(`„${name}” nie wchodzi w Hammer\\+ – kupisz to w Sklepie Hammer Launchera za młotki`));
  }
  assert.deepEqual([webStore.capeOf(mc), webStore.cosmeticsOf(mc).pet], ['crimson', 'bee']);
  // „Hammer+” is the one title that comes with it: others see it for as long as it runs, not a day longer.
  assert.equal((await put({ cape: 'crimson', cosmetics: { pet: 'bee', title: 'title_plus' } })).status, 200);
  assert.deepEqual((await lookup(mc)).looks[mc], { cape: 'crimson', pet: 'bee', title: 'title_plus' });
  const real = Date.now;
  try {
    Date.now = () => real() + 31 * DAY;
    assert.equal((await lookup(mc)).looks?.[mc]?.title, undefined);
  } finally {
    Date.now = real;
  }
  // The free capes and the Kreator peleryny stay Hammer+ features.
  assert.equal((await put({ cape: 'ember' })).status, 200);
  assert.equal((await put({ cape: 'design', design: 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold' })).status, 200);

  // Bought in the Sklep – with Hammer+ for half the price: worn next to what it lends. („Okazja dnia” is another thing every
  // day – off here, so the prices below do not depend on the day the test runs.)
  t.after(() => shop.setSettings({ deal: shop.DEAL }));
  shop.setSettings({ deal: 0 });
  shop.grant({ mc, name: 'Zestaw' }, 1000);
  assert.equal(shop.buy({ mc, name: 'Zestaw' }, 'pet/minihammer', { plus: true }).price, 400);
  assert.equal((await put({ cape: 'gold', cosmetics: { wings: 'angel', pet: 'minihammer' } })).status, 200);
  assert.deepEqual((await lookup(mc)).looks[mc], { cape: 'gold', wings: 'angel', pet: 'minihammer' });
  // A look of bought things only stays with them – also once Hammer+ has ended.
  assert.equal(shop.buy({ mc, name: 'Zestaw' }, 'cape/galaxy', { plus: true }).price, 300);
  assert.equal((await put({ cape: 'galaxy', cosmetics: { pet: 'minihammer' } })).status, 200);
  const clock = Date.now;
  try {
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(mc), { capes: { [mc]: 'royal' }, looks: { [mc]: { cape: 'galaxy', pet: 'minihammer' } } });
  } finally {
    Date.now = clock;
  }

  // The owner takes a thing out of the set („W Hammer+” off): who wears it with Hammer+ alone stops showing it at once.
  assert.equal((await put({ cape: 'frost', cosmetics: { wings: 'angel', hat: 'crown' } })).status, 200);
  t.after(() => shop.setSettings({ plus: { 'hat/crown': true, 'cape/frost': true } }));
  shop.setSettings({ plus: { 'hat/crown': false } });
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'frost' }, looks: { [mc]: { cape: 'frost', wings: 'angel' } } });
  shop.setSettings({ plus: { 'cape/frost': false } });
  assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { wings: 'angel' } } });
  isError(await put({ cape: 'frost' }), 403, /„Mróz” nie wchodzi w Hammer\+/);

  // The launcher learns the set with the account's items (GET items) – it writes it into the game's file.
  launcher.setProfileFetch(async () => new Response(JSON.stringify({ id: mc, name: 'Zestaw' }), { status: 200, headers: { 'content-type': 'application/json' } }));
  try {
    const items = (await call('GET', '/api/launcher/items', { headers: { 'x-minecraft-token': `token-${mc}` } })).body;
    assert.deepEqual([items.plusSet.capes.includes('frost'), items.plusSet.capes.includes('gold'), items.plusSet.hat.includes('crown'), items.plusSet.title, items.plusPercent], [false, true, false, ['title_plus'], 50]);
    assert.deepEqual([items.unlocked.capes, items.unlocked.pet], [['galaxy'], ['minihammer']], 'what it owns');
  } finally {
    launcher.setProfileFetch(null);
  }
});

test('the wardrobe (22 December): clothes, shoes, things on the face and the back and an aura are worn by slot like wings – with Hammer+, or bought for good, others see them', async (t) => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const put = (body) => call('PUT', '/api/launcher/cape', { code, body });
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;
  // a whole outfit with Hammer+, next to the older slots
  const outfit = { shirt: 'hoodie', pants: 'jeans', shoes: 'sneakers', face: 'sunglasses', back: 'backpack', aura: 'stars' };
  const saved = await put({ cape: 'gold', cosmetics: { wings: 'angel', pet: 'fox', ...outfit } });
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.body.cosmetics.shirt, saved.body.cosmetics.pants, saved.body.cosmetics.aura], ['hoodie', 'jeans', 'stars']);
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'gold' }, looks: { [mc]: { cape: 'gold', wings: 'angel', pet: 'fox', ...outfit } } });
  // a launcher that knows nothing of the wardrobe sends no such slot: the clothes come off, nothing breaks
  assert.equal((await put({ cape: 'gold', cosmetics: { wings: 'angel' } })).status, 200);
  assert.deepEqual((await lookup(mc)).looks[mc], { cape: 'gold', wings: 'angel' });
  // a thing in the wrong slot or an unknown one is no look
  for (const cosmetics of [{ shirt: 'jeans' }, { pants: 'hoodie' }, { shoes: 'crown' }, { face: 'fox' }, { back: 'angel' }, { aura: 'halo' }, { shirt: 'nope' }, { shirt: ['hoodie'] }, { aura: true }]) {
    isError(await put({ cape: 'gold', cosmetics }), 400, /Nieznany dodatek/);
  }
  // taken out of Hammer+ by the owner: refused with its name, until it is bought – with Hammer+ for half the price of its kind
  const out = ['shirt/puffer', 'pants/hakama', 'shoes/wingedshoes', 'face/cybervisor', 'back/quiver', 'aura/firering'];
  shop.setSettings({ plus: Object.fromEntries(out.map((key) => [key, false])) });
  t.after(() => shop.setSettings({ plus: Object.fromEntries(out.map((key) => [key, true])) }));
  for (const [cosmetics, name] of [[{ shirt: 'puffer' }, 'Puchówka'], [{ pants: 'hakama' }, 'Hakama'], [{ shoes: 'wingedshoes' }, 'Skrzydlate sandały'], [{ face: 'cybervisor' }, 'Cyber wizjer'], [{ back: 'quiver' }, 'Kołczan'], [{ aura: 'firering' }, 'Krąg ognia']]) {
    isError(await put({ cape: 'gold', cosmetics }), 403, new RegExp(`„${name}” nie wchodzi w Hammer\\+ – kupisz to w Sklepie Hammer Launchera za młotki`));
  }
  t.after(() => shop.setSettings({ deal: shop.DEAL }));
  shop.setSettings({ deal: 0 }); // „Okazja dnia” is another thing every day
  shop.grant({ mc, name: 'Szafa' }, 2000);
  assert.deepEqual(out.map((key) => shop.buy({ mc, name: 'Szafa' }, key, { plus: true }).price), [250, 200, 125, 125, 200, 300]);
  const bought = { shirt: 'puffer', pants: 'hakama', shoes: 'wingedshoes', face: 'cybervisor', back: 'quiver', aura: 'firering' };
  assert.equal((await put({ cape: null, cosmetics: bought })).status, 200);
  // what was bought stays worn and seen once Hammer+ has ended; the launcher gets it as `unlocked` for the game's file
  const clock = Date.now;
  try {
    Date.now = () => clock() + 31 * DAY;
    assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: bought } });
  } finally {
    Date.now = clock;
  }
  launcher.setProfileFetch(async () => new Response(JSON.stringify({ id: mc, name: 'Szafa' }), { status: 200, headers: { 'content-type': 'application/json' } }));
  try {
    const items = (await call('GET', '/api/launcher/items', { headers: { 'x-minecraft-token': `token-${mc}` } })).body;
    assert.deepEqual([items.unlocked.shirt, items.unlocked.pants, items.unlocked.shoes, items.unlocked.face, items.unlocked.back, items.unlocked.aura], [['puffer'], ['hakama'], ['wingedshoes'], ['cybervisor'], ['quiver'], ['firering']]);
    assert.deepEqual([items.plusSet.shirt, items.plusSet.aura], [without('shirt', codes.UNLOCKS.shirt).filter((id) => id !== 'puffer'), without('aura', codes.UNLOCKS.aura).filter((id) => id !== 'firering')]);
  } finally {
    launcher.setProfileFetch(null);
  }
  // the kinds of the wardrobe stand in the Sklep with a price of their own, every thing of them on sale
  const kinds = Object.fromEntries(Object.entries(shop.KINDS).map(([id, k]) => [id, k.price]));
  assert.deepEqual([kinds.shirt, kinds.pants, kinds.shoes, kinds.face, kinds.back, kinds.aura], [500, 400, 250, 250, 400, 600]);
  for (const slot of codes.WARDROBE_SLOTS) assert.equal(shop.FOR_SALE.filter((e) => e.kind === slot).length, without(slot, codes.UNLOCKS[slot]).length, slot);
  assert.ok(!shop.FOR_SALE.some((e) => e.kind === 'sky'), 'skies stay unsold');
});

test('„W drodze” and the fishing rod (31 December): an elytra, a boat, a horse and a rod are worn by slot and seen by others', async () => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const put = (body) => call('PUT', '/api/launcher/cape', { code, body });
  const outfit = { elytra: 'elytra_dragon', boat: 'boat_duck', horse: 'horse_knight', rod: 'rod_fire' };
  assert.equal((await put({ cape: 'gold', cosmetics: { hat: 'crown', ...outfit } })).status, 200);
  const looks = async () => (await call('GET', `/api/launcher/capes?uuids=${mc}`)).body.looks[mc];
  assert.deepEqual(await looks(), { cape: 'gold', hat: 'crown', ...outfit });
  // a launcher from before them sends no such slot: they come off, the rest stays
  assert.equal((await put({ cape: 'gold', cosmetics: { hat: 'crown' } })).status, 200);
  assert.deepEqual(await looks(), { cape: 'gold', hat: 'crown' });
  for (const cosmetics of [{ boat: 'horse_knight' }, { horse: 'boat_duck' }, { elytra: 'dragon' }, { rod: 'bow_fire' }, { boat: true }]) isError(await put({ cape: 'gold', cosmetics }), 400, /Nieznany dodatek/);
  const kinds = Object.fromEntries(Object.entries(shop.KINDS).map(([id, k]) => [id, k.price]));
  assert.deepEqual([kinds.itemSkin, kinds.elytra, kinds.boat, kinds.horse], [450, 500, 500, 500]);
});

test('cloud data and capes survive a restart (data/web.json)', async () => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const saved = await call('PUT', '/api/launcher/cloud', { code, body: { data: { keep: ['me'] } } });
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'hammer', cosmetics: { halo: true } } });
  webStore.flush();
  webStore.load();
  assert.deepEqual((await call('GET', '/api/launcher/cloud', { code })).body, { updatedAt: saved.body.updatedAt, data: { keep: ['me'] } });
  assert.deepEqual((await call('GET', `/api/launcher/capes?uuids=${mc}`)).body, { capes: { [mc]: 'hammer' }, looks: { [mc]: { cape: 'hammer', halo: true } } });
  const file = JSON.parse(require('node:fs').readFileSync(require('node:path').join(db.dataDir, 'web.json'), 'utf8'));
  // (`shop`: the Sklep's switches – the tests of the looks above switch its whole catalogue into Hammer+ for a while;
  // `community`: empty shelves the titles to earn looked at)
  assert.deepEqual(Object.keys(file).filter((k) => k !== 'shop' && k !== 'community').sort(), ['alert', 'capes', 'cloud', 'cosmetics', 'news', 'orders', 'plusPlans', 'releases', 'sessions', 'stats', 'users'], 'next to the website\'s accounts, orders and what the admin panel published');
  assert.ok(!JSON.stringify(file).includes(code), 'the code itself is never stored');
});

test('the per-IP limits of the website apply: too many calls in a minute → 429', async () => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  // Saving is limited harder than reading (30 a minute).
  for (let k = 0; k < 30; k += 1) assert.equal((await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold' } })).status, 200, `save ${k + 1}`);
  isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: 'frost' } }), 429, /Zwolnij trochę/);
  assert.equal(webStore.capeOf(mc), 'gold');
  // 120 calls a minute in total: 31 are used up, 89 more pass, then everything waits.
  const rest = await Promise.all(Array.from({ length: 89 }, () => call('GET', '/api/launcher/health')));
  assert.ok(rest.every((r) => r.status === 200));
  isError(await call('GET', '/api/launcher/health'), 429, /Zwolnij trochę/);
  // What Hammer Client asks while playing has its own limit (IN_GAME_LIMITS): the looks still come.
  assert.equal((await call('GET', `/api/launcher/capes?uuids=${mc}`)).status, 200);
  // Somebody else is not affected.
  from = '10.99.99.99';
  assert.equal((await call('GET', '/api/launcher/health')).status, 200);
});

// ───────────── /join ─────────────
const hrefs = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1]);
const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('/join: a small page in the website\'s look that opens hammer://join?… in the launcher', async () => {
  reset();
  const query = '?server=mc.hammershop.pl:25566&name=Hammer%20SMP&mc=1.21.4&loader=fabric&pack=hammer-smp&icon=https://cdn.hammershop.pl/smp.png';
  const res = await call('GET', `/join${query}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const html = res.body;
  assert.match(html, /^<!doctype html>\n<html lang="pl">/);

  // The button and the automatic attempt use the page's own query string, unchanged.
  assert.match(html, /<a class="button primary" id="open" href="hammer:\/\/join\?[^"]*">Otwórz w Hammer Launcherze<\/a>/);
  assert.equal(unescape(hrefs(html).find((h) => h.startsWith('hammer:'))), `hammer://join${query}`);
  assert.match(html, /window\.location\.href=a\.getAttribute\("href"\)/, 'it tries to open the launcher by itself');
  assert.match(html, /<p class="hint">Nie masz launchera\? <a href="\/">[^<]+<\/a><\/p>/, 'a link to the home page');

  // The server is named on the page.
  assert.match(html, /<h1>Dołącz do serwera <span>Hammer SMP<\/span><\/h1>/);
  assert.match(html, /<code>mc\.hammershop\.pl:25566<\/code>/);
  assert.match(html, /<span>Minecraft 1\.21\.4<\/span><span>Fabric<\/span>/);
  assert.match(html, /<title>Dołącz do serwera Hammer SMP – Hammer Launcher<\/title>/);

  // The website's look, with nothing loaded from elsewhere: one inline style, one inline script, the site's own logo.
  assert.match(html, /--bg:#0e0b09/);
  assert.match(html, /\/assets\/_v\/[0-9a-f]{8}\/hammershop-mark\.svg/); // the logo, with the stamp of its content in the path
  assert.match(html, /Hammer<b>Shop<\/b>/);
  assert.equal((html.match(/<script/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<script[^>]*\bsrc=|<link[^>]*rel="stylesheet"|@import|<iframe|<img|<form/i);
  assert.deepEqual([...html.matchAll(/(?:src|href)="(https?:)?\/\/[^"]*"/g)].map((m) => m[0]), [], 'no address of another site');
  assert.doesNotMatch(html, /cdn\.hammershop\.pl\/smp\.png(?!")/, 'the icon from the link is passed on to the launcher, not loaded by the page');

  // Only this page's own style and script may run – whatever the address says.
  const csp = res.headers.get('content-security-policy');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
  const hash = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
  assert.match(csp, /default-src 'none'/);
  assert.ok(csp.includes(`script-src ${hash(script)}`), 'the script is allowed by its hash');
  assert.ok(csp.includes(`style-src ${hash(style)}`), 'the style is allowed by its hash');
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);

  // Without a query it still opens the launcher; other methods are refused; /join/ works too.
  const bare = (await call('GET', '/join')).body;
  assert.match(bare, /<h1>Otwórz Hammer Launcher<\/h1>/);
  assert.match(bare, /id="open" href="hammer:\/\/join"/);
  assert.doesNotMatch(bare, /<code>|class="chips"/);
  assert.match((await call('GET', '/join?server=play.example.pl')).body, /<h1>Dołącz do serwera<\/h1><p class="address"><code>play\.example\.pl<\/code><\/p>/);
  // A world a friend opened with „Graj ze znajomymi” (e4mc): „świata”, and what it needs.
  const world = (await call('GET', '/join?server=tender-jazz.us.e4mc.link&name=%C5%9Awiat%20gracza%20Steve&mc=1.21.1&loader=fabric')).body;
  assert.match(world, /<h1>Dołącz do świata <span>Świat gracza Steve<\/span><\/h1>/);
  assert.match(world, /<title>Dołącz do świata Świat gracza Steve – Hammer Launcher<\/title>/);
  assert.match(world, /<p class="note">Świat działa, dopóki znajomy ma otwartą grę\./);
  assert.doesNotMatch((await call('GET', '/join?server=play.example.pl')).body, /class="note"/);
  assert.equal((await call('GET', '/join/?server=play.example.pl')).status, 200);
  assert.equal((await call('POST', '/join', { body: {} })).status, 405);
  assert.equal((await call('HEAD', '/join?server=play.example.pl')).status, 200);
  assert.match((await call('GET', '/')).body, /<title>HammerShop/, 'the store page is still the store page');
});

test('/join never puts raw HTML from the address on the page', async () => {
  reset();
  const attacks = [
    '<script>alert(1)</script>',
    '"><script>alert(1)</script>',
    "'><img src=x onerror=alert(1)>",
    '</title><script>alert(1)</script>',
    '</h1><a href="https://evil.example">kliknij</a>',
    '</script><script>alert(1)</script>',
    'javascript:alert(1)',
    '"onmouseover="alert(1)',
    '&lt;b&gt;&amp;',
    '{{7*7}}${7*7}',
  ];
  for (const attack of attacks) {
    for (const param of ['name', 'server', 'mc', 'loader', 'pack', 'icon', 'cokolwiek']) {
      const query = `?${param}=${encodeURIComponent(attack)}&server2=x`;
      const res = await call('GET', `/join${query}`);
      assert.equal(res.status, 200);
      const html = res.body;
      const where = `${param}=${attack}`;
      // Exactly the page's own tags – nothing new can appear, whatever the value.
      assert.equal((html.match(/<script/gi) ?? []).length, 1, where);
      assert.equal((html.match(/<\/script/gi) ?? []).length, 1, where);
      assert.equal((html.match(/<a\b/gi) ?? []).length, 3, where);
      assert.equal((html.match(/<img|<iframe|<svg|<form|<meta http-equiv/gi) ?? []).length, 0, where);
      assert.doesNotMatch(html, /<[^>]*\bon[a-z]+\s*=/i, `no event handler attribute: ${where}`);
      assert.deepEqual(hrefs(html).filter((h) => !h.startsWith('hammer://join')), ['/', '/'], `only the home page and the launcher are linked: ${where}`);
      // The launcher link still carries the query exactly as it came.
      assert.equal(new URL(unescape(hrefs(html).find((h) => h.startsWith('hammer:')))).searchParams.get(param), attack, where);
      // What is shown is the text itself, escaped.
      if (param === 'name') assert.ok(html.includes(`<span>${attack.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')}</span>`), where);
    }
  }

  // Long and odd values: cut, on one line, never breaking the page.
  const long = await call('GET', `/join?name=${'A'.repeat(500)}&server=${'b'.repeat(500)}&mc=${'9'.repeat(50)}&loader=${encodeURIComponent('<b>')}`);
  assert.match(long.body, new RegExp(`<span>A{60}</span>`));
  assert.match(long.body, new RegExp(`<code>b{100}</code>`));
  assert.doesNotMatch(long.body, /class="chips"/, 'an unknown loader or version is not shown');
  const lines = await call('GET', `/join?name=${encodeURIComponent('Linia 1\r\nLinia 2\t‮odwrócone')}`);
  assert.match(lines.body, /<span>Linia 1 Linia 2 odwrócone<\/span>/);
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();

test('/join in a real browser: styled, its script runs under the page\'s own security policy, injected HTML stays text', { skip: !pw && 'Playwright is not installed' }, async () => {
  reset();
  const fs = require('node:fs');
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const page = await (await browser.newContext({ viewport })).newPage();
      const blocked = [];
      const dialogs = [];
      page.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && blocked.push(m.text()));
      page.on('pageerror', (e) => blocked.push(`pageerror: ${e.message}`));
      page.on('dialog', (d) => {
        dialogs.push(d.message());
        d.dismiss().catch(() => null);
      });
      await page.goto(`${base}/join?server=mc.hammershop.pl&name=${encodeURIComponent('Hammer <img src=x onerror=alert(1)> SMP')}&mc=1.21.4&loader=neoforge`);
      const button = page.getByRole('link', { name: 'Otwórz w Hammer Launcherze' });
      await button.waitFor();
      assert.match(await button.getAttribute('href'), /^hammer:\/\/join\?server=mc\.hammershop\.pl&name=/);
      assert.equal(await page.locator('h1 span').textContent(), 'Hammer <img src=x onerror=alert(1)> SMP', 'shown as text');
      assert.equal(await page.locator('img').count(), 0);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(14, 11, 9)', 'the page\'s style applies');
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.card')).borderRadius), '15px');
      assert.equal(await page.locator('.chips span').allTextContents().then((t) => t.join('|')), 'Minecraft 1.21.4|NeoForge');
      assert.equal(await page.getByRole('link', { name: 'Przejdź na stronę HammerShop' }).getAttribute('href'), '/');
      // The page's script ran (it tried the launcher, then says what to do when nothing opened).
      await page.waitForFunction(() => document.getElementById('status').textContent.includes('Launcher się nie otworzył'), null, { timeout: 10_000 });
      const box = await button.boundingBox();
      assert.ok(box.width > 200 && box.x >= 0 && box.x + box.width <= viewport.width, 'the button fits the screen');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'no sideways scrolling');
      if (process.env.HS_SHOTS) await page.screenshot({ path: `${process.env.HS_SHOTS}/join-${viewport.width}.png` });
      assert.deepEqual(blocked, [], 'nothing of the page itself is blocked');
      assert.deepEqual(dialogs, [], 'nothing from the address ran');
      await page.context().close();
    }
  } finally {
    await browser.close();
  }
});

test('PUT plus/holder and DELETE plus: the launcher says which code it holds – the 💎 Hammer+ role follows it', async () => {
  reset();
  const hammerplus = require('../src/features/hammerplus');
  const plusrole = require('../src/features/plusrole');
  const user = '300000000000000099';
  guild.addMember(user);
  const roleOf = () => guild.roles.cache.find((r) => r.name === '💎 Hammer+');
  const has = () => Boolean(roleOf() && guild.members.cache.get(user)?.roles.cache.has(roleOf().id));
  const { code, record } = hammerplus.grantKnown(guild.id, { mc: account(), nick: 'Trzymajacy', days: 30, by: '1' });
  const hold = (c, discord) => call('PUT', '/api/launcher/plus/holder', { code: c, body: { discord } });
  assert.deepEqual((await hold(code, user)).body, { role: 'added', until: record.exp });
  assert.ok(has());
  assert.deepEqual((await hold(code, null)).body, { role: 'kept', until: record.exp }, 'Discord closed for a while: the role stays');
  assert.ok(has());
  assert.equal((await hold(code, 'ktos#1234')).status, 400);
  assert.equal((await hold(`${code.slice(0, -4)}AAAA`, user)).status, 401);
  assert.equal((await call('PUT', '/api/launcher/plus/holder', { body: { discord: user } })).status, 401);
  assert.equal((await call('POST', '/api/launcher/plus', { code })).status, 405);
  // Removed from the launcher: the role goes.
  await hold(code, user);
  assert.deepEqual((await call('DELETE', '/api/launcher/plus', { code })).body, { removed: true });
  assert.equal(has(), false);
  assert.equal(plusrole.hasPlus(guild.id, user), false);
  // An expired code can still be removed (it proves the account), but gives no role.
  const old = plus.issue({ mc: account(), days: 1, now: Date.now() - 3 * DAY });
  assert.equal((await hold(old, user)).status, 403);
  assert.equal((await call('DELETE', '/api/launcher/plus', { code: old })).status, 200);
});

test('GET plus with the Minecraft sign-in: Hammer+ belongs to the account – a launcher on another computer gets its code by itself', async () => {
  reset();
  const hammerplus = require('../src/features/hammerplus');
  const mc = account();
  const other = account();
  const tokens = { [`token-a-${mc}`]: mc, [`token-b-${other}`]: other };
  launcher.setProfileFetch(async (url, init) => {
    const who = tokens[init.headers.authorization.replace(/^Bearer /, '')];
    if (!who) return new Response('{}', { status: 401 });
    return new Response(JSON.stringify({ id: who, name: 'Drugi' }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const ask = (token) => call('GET', '/api/launcher/plus', { headers: { 'x-minecraft-token': token } });
  try {
    // No Hammer+ on the account: nothing to hand out.
    assert.deepEqual((await ask(`token-a-${mc}`)).body, { code: null, until: null });
    // Bought (written down) → the very code from the DM, for this account only.
    const month = hammerplus.grantKnown(guild.id, { mc, nick: 'Drugi', days: 30 });
    assert.deepEqual((await ask(`token-a-${mc}`)).body, { code: month.code, until: month.record.exp });
    assert.equal((await ask(`token-b-${other}`)).body.code, null, 'another account never gets it');
    isError(await ask('zly-token'), 401, /Mojang nie przyjął/);
    // The longest one wins: forever beats a month.
    const forever = hammerplus.grantKnown(guild.id, { mc, nick: 'Drugi', days: 0 });
    assert.deepEqual((await ask(`token-a-${mc}`)).body, { code: forever.code, until: 0 });
    // A code issued elsewhere with the same key (not written down here) that a launcher reported holding comes back too.
    const elsewhere = plus.issue({ mc: other, days: 60 });
    assert.equal((await call('PUT', '/api/launcher/plus/holder', { code: elsewhere, body: { discord: null } })).status, 200);
    assert.equal((await ask(`token-b-${other}`)).body.code, elsewhere, 'signed again from what the launcher reported – the same code');
    // A code that has run out is never handed out.
    const clock = Date.now;
    try {
      Date.now = () => clock() + 61 * DAY;
      assert.equal((await ask(`token-b-${other}`)).body.code, null);
    } finally {
      Date.now = clock;
    }
  } finally {
    launcher.setProfileFetch(null);
  }
});

test('GET plus: the launcher picks up a longer code of its account by itself – the very code from the DM, also with an expired one', async () => {
  reset();
  const hammerplus = require('../src/features/hammerplus');
  const mc = account();
  const month = hammerplus.grantKnown(guild.id, { mc, nick: 'Polecajacy', days: 30 });
  const ask = (code) => call('GET', '/api/launcher/plus', { code });
  // Nothing newer yet.
  assert.deepEqual((await ask(month.code)).body, { code: null, until: month.record.exp });
  // A referral reward (or a renewal) is issued: 30 days + 7.
  const reward = hammerplus.grantKnown(guild.id, { mc, nick: 'Polecajacy', days: 37, source: 'referral' });
  assert.deepEqual((await ask(month.code)).body, { code: reward.code, until: reward.record.exp }, 'exactly the code the bot sent');
  assert.equal((await ask(reward.code)).body.code, null, 'the launcher already holds the longest one');
  // A code of another account never gets this account's code; no code / a broken one → 401.
  assert.equal((await ask(plus.issue({ mc: account(), days: 30 }))).body.code, null);
  assert.equal((await call('GET', '/api/launcher/plus')).status, 401);
  assert.equal((await ask(`${reward.code.slice(0, -4)}AAAA`)).status, 401);
  const clock = Date.now;
  try {
    // 31 days later the first code has run out – it still proves the account, and the reward code comes back.
    Date.now = () => clock() + 31 * DAY;
    assert.equal((await ask(month.code)).body.code, reward.code);
    // Forever beats everything; holding it, there is nothing longer.
    const forever = hammerplus.grantKnown(guild.id, { mc, nick: 'Polecajacy', days: 0 });
    assert.deepEqual((await ask(month.code)).body, { code: forever.code, until: 0 });
    assert.equal((await ask(forever.code)).body.code, null);
  } finally {
    Date.now = clock;
  }
});

test('item skins (Hammer+): a sword, a pickaxe and a bow with their own look – stored, shown to others, only known ids', async (t) => {
  reset();
  const mc = account();
  const code = plus.issue({ mc, days: 30 });
  const lookup = async (...who) => (await call('GET', `/api/launcher/capes?uuids=${who.join(',')}`)).body;
  const set = await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: { wings: null, halo: false, hat: null, sword: 'sword_fire', pickaxe: 'pickaxe_ice', bow: 'bow_cosmic' } } });
  assert.equal(set.status, 200);
  assert.deepEqual(set.body.cosmetics, { wings: null, halo: false, haloStyle: null, hat: null, pet: null, sword: 'sword_fire', pickaxe: 'pickaxe_ice', bow: 'bow_cosmic' });
  assert.deepEqual(await lookup(mc), { capes: {}, looks: { [mc]: { sword: 'sword_fire', pickaxe: 'pickaxe_ice', bow: 'bow_cosmic' } } }, 'item skins alone are a look too');
  // a skin of another slot, an unknown one, not a string: 400 and nothing changes
  for (const cosmetics of [{ sword: 'bow_fire' }, { pickaxe: 'sword_ice' }, { bow: 'bow_gold' }, { sword: ['sword_fire'] }, { sword: 5 }]) {
    isError(await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics } }), 400, /Nieznany dodatek/);
  }
  assert.deepEqual((await lookup(mc)).looks[mc], { sword: 'sword_fire', pickaxe: 'pickaxe_ice', bow: 'bow_cosmic' });
  // one taken off, then all; a launcher that sends no cosmetics changes none
  await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold', cosmetics: { sword: 'sword_neon' } } });
  assert.deepEqual(await lookup(mc), { capes: { [mc]: 'gold' }, looks: { [mc]: { cape: 'gold', sword: 'sword_neon' } } }, 'a still cape and one skin: older clients read capes, newer ones the look');
  assert.deepEqual(webStore.cosmeticsOf(mc), { sword: 'sword_neon' });
  assert.deepEqual((await call('PUT', '/api/launcher/cape', { code, body: { cape: 'gold' } })).body, { cape: 'gold' });
  assert.deepEqual(webStore.cosmeticsOf(mc), { sword: 'sword_neon' });
  await call('PUT', '/api/launcher/cape', { code, body: { cape: null, cosmetics: null } });
  assert.equal(webStore.cosmeticsOf(mc), null);
});
