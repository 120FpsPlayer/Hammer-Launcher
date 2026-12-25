'use strict';

// „Mój serwer” under its own name on this domain (src/web/serveraddress.js): the names, the DNS records – against a stand-in
// Cloudflare that keeps a zone – the routes of the launcher and the card in /admin → „Polecane serwery”, in a browser.
// ADDRESS_SHOTS=<dir> also saves screenshots.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const store = require('../src/web/store');
const webAuth = require('../src/web/discord');
const community = require('../src/web/community');
const sessions = require('../src/web/launcherSession');
const addresses = require('../src/web/serveraddress');
const connections = require('../src/web/connections');
const { OWNER } = require('../src/web/titles');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const DAY = 86_400_000;
const ZONE = 'a'.repeat(32);
const KEY = 'cf-test-key-never-shown';
const PLAYIT = 'happy-otter.tun.ply.gg';
const S = '_minecraft._tcp.';

/** Cloudflare as far as the site uses it: one zone, its records, the refusals it gives. */
function fakeCloudflare() {
  const cf = { records: [], asked: [], fail: null, zones: ['hammerclient.com'], room: 200 };
  let n = 0;
  cf.server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      cf.asked.push(`${req.method} ${url.pathname}`);
      const say = (status, body) => (res.writeHead(status, { 'content-type': 'application/json' }), res.end(JSON.stringify(body)));
      const no = (status, code, message) => say(status, { success: false, errors: [{ code, message }], result: null });
      if (req.headers.authorization !== `Bearer ${KEY}`) return no(403, 9109, 'Invalid access token');
      if (cf.fail) return no(...cf.fail);
      const ok = (result, info) => say(200, { success: true, errors: [], result, ...(info && { result_info: info }) });
      if (url.pathname === '/zones') return ok(cf.zones.includes(url.searchParams.get('name')) ? [{ id: ZONE, name: url.searchParams.get('name') }] : []);
      const m = /^\/zones\/(\w+)\/dns_records(?:\/(\w+))?$/.exec(url.pathname);
      if (!m || m[1] !== ZONE) return no(404, 7003, 'No route');
      if (req.method === 'GET') {
        const size = Number(url.searchParams.get('per_page'));
        const page = Number(url.searchParams.get('page'));
        return ok(cf.records.slice((page - 1) * size, page * size), { page, total_pages: Math.max(1, Math.ceil(cf.records.length / size)) });
      }
      const at = cf.records.findIndex((r) => r.id === m[2]);
      if (req.method === 'DELETE') return at === -1 ? no(404, 81044, 'Record does not exist.') : ok({ id: cf.records.splice(at, 1)[0].id });
      const body = JSON.parse(raw);
      if (req.method === 'PUT') return at === -1 ? no(404, 81044, 'Record does not exist.') : ok((cf.records[at] = { ...body, id: m[2] }));
      if (cf.records.length >= cf.room) return no(400, 81045, 'Record quota exceeded.');
      // like the real one: a CNAME stands alone under its name
      if (cf.records.some((r) => r.name === body.name && (r.type === 'CNAME' || body.type === 'CNAME'))) return no(400, 81053, 'An A, AAAA, or CNAME record with that host already exists.');
      const made = { ...body, id: `rec${++n}` };
      cf.records.push(made);
      return ok(made);
    });
  });
  cf.of = (name) => cf.records.filter((r) => r.name === `${S}${name}.hammerclient.com`);
  return cf;
}

const cf = fakeCloudflare();
let site;
let base;
let from;
let ip = 0;
const logged = [];
const known = new Map([[`${S}${PLAYIT}`, [{ name: PLAYIT, port: 41234 }]]]); // the SRV records playit.gg has
const resolveSrv = async (host) => {
  if (known.get(host) === 'slow') throw Object.assign(new Error('timeout'), { code: 'ETIMEOUT' });
  if (!known.has(host)) throw Object.assign(new Error('none'), { code: 'ENODATA' });
  return known.get(host);
};

test.before(async () => {
  store.load();
  await new Promise((r) => cf.server.listen(0, '127.0.0.1', r));
  cf.server.unref();
  site = createWebServer({ featured: () => [], log: (text) => logged.push(text) });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => {
  site?.close();
  cf.server.close();
});
test.beforeEach(() => {
  Object.assign(process.env, { CLOUDFLARE_API_BASE: `http://127.0.0.1:${cf.server.address().port}`, CLOUDFLARE_DNS_TOKEN: KEY, SERVER_DOMAIN: 'hammerclient.com' });
  Object.assign(cf, { records: [], asked: [], fail: null, zones: ['hammerclient.com'], room: 200 });
  const data = store.serverAddresses();
  data.names = {};
  data.blocked = {};
  addresses._use({ resolveSrv });
  logged.length = 0;
  from = `10.73.0.${++ip}`;
});

const account = () => {
  const hex = crypto.randomBytes(16).toString('hex');
  return `${hex.slice(0, 12)}4${hex.slice(13)}`;
};
let n = 0;
const player = (mc = account()) => {
  const who = { mc, name: `Gracz${++n}` };
  const { session } = sessions.issue(who);
  const ask = async (method, body) => {
    const res = await fetch(`${base}/api/launcher/server-address`, { method, headers: { 'x-forwarded-for': from, 'x-hammer-session': session, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json() };
  };
  return { ...who, session, put: (name, target = PLAYIT, more = {}) => ask('PUT', { name, target, ...more }), gone: (name) => ask('DELETE', { name }) };
};
const names = () => Object.keys(store.serverAddresses().names).sort();

test('a name for an address: letters, digits and dashes – Polish letters and fancy ones become plain', () => {
  for (const [text, want] of [['Wafelek', 'wafelek'], ['Serwer Kuby', 'serwer-kuby'], ['Żółty Smok!', 'zolty-smok'], ['  --PvP__2026-- ', 'pvp-2026'], ['𝕭𝖆𝖓𝖆𝖓𝖊𝖐', 'bananek'], ["Steve's world", 'steves-world'], ['ŁÓDŹ', 'lodz'], ['a'.repeat(40), 'a'.repeat(24)], ['abcdefghijklmnopqrstuvw x', 'abcdefghijklmnopqrstuvw'], ['☠☠', ''], [null, '']]) assert.equal(addresses.cleanName(text), want, text);
  assert.deepEqual(addresses.cleanTarget('Happy-Otter.tun.ply.gg'), { host: PLAYIT, port: null });
  assert.deepEqual(addresses.cleanTarget('abc.gl.joinmc.link:25570'), { host: 'abc.gl.joinmc.link', port: 25570 });
  for (const bad of ['evil.com', 'ply.gg', 'x.ply.gg.evil.com', '1.2.3.4', 'a.ply.gg:0', 'a.ply.gg:99999', 'a b.ply.gg', '', null, 'https://a.ply.gg']) assert.equal(addresses.cleanTarget(bad), null, String(bad));
});

test('the first start: the server gets its name – an alias of the record playit.gg has', async () => {
  const p = player();
  const res = await p.put('Wafelek', PLAYIT, { auto: true });
  assert.deepEqual([res.status, res.body], [200, { name: 'wafelek', address: 'wafelek.hammerclient.com', fresh: true }]);
  assert.deepEqual(cf.records, [{ id: cf.records[0].id, name: `${S}wafelek.hammerclient.com`, ttl: 120, comment: addresses.NOTE, type: 'CNAME', content: `${S}${PLAYIT}`, proxied: false }]);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /Nowy adres serwera gracza \*\*Gracz\d+\*\*: `wafelek\.hammerclient\.com`/);
  // the next start: nothing changes, nothing is written to Cloudflare
  cf.asked.length = 0;
  assert.equal((await p.put('wafelek')).body.fresh, false);
  assert.deepEqual(cf.asked.filter((a) => !a.startsWith('GET')), []);
  assert.equal(logged.length, 1);
});

test('an address without such a record: ours names the host and the port', async () => {
  const p = player();
  await p.put('Dom', 'quiet-lake.gl.joinmc.link');
  await p.put('Blok', 'quiet-lake.gl.joinmc.link:30123');
  assert.deepEqual(cf.of('dom').map((r) => [r.type, r.data]), [['SRV', { priority: 0, weight: 5, port: 25565, target: 'quiet-lake.gl.joinmc.link' }]]);
  assert.deepEqual(cf.of('blok').map((r) => [r.type, r.data.port]), [['SRV', 30123]]);
  // no answer from DNS is not „there is none”: nothing is written, the launcher asks again
  known.set(`${S}later.tun.ply.gg`, 'slow');
  assert.equal((await p.put('Potem', 'later.tun.ply.gg')).status, 409);
  assert.equal(cf.of('potem').length, 0);
});

test('a new playit.gg address: the same name leads there – also when the kind of the record changes', async () => {
  const p = player();
  await p.put('Wafelek');
  const [first] = cf.of('wafelek');
  known.set(`${S}new-words.tun.ply.gg`, [{ name: 'new-words.tun.ply.gg', port: 1 }]);
  assert.deepEqual((await p.put('Wafelek', 'new-words.tun.ply.gg')).body, { name: 'wafelek', address: 'wafelek.hammerclient.com', fresh: true });
  assert.deepEqual(cf.of('wafelek').map((r) => [r.id, r.content]), [[first.id, `${S}new-words.tun.ply.gg`]]);
  await p.put('Wafelek', 'plain-one.tun.ply.gg');
  assert.deepEqual(cf.of('wafelek').map((r) => [r.type, r.data.target]), [['SRV', 'plain-one.tun.ply.gg']]);
  // deleted by hand in Cloudflare: made again
  cf.records.length = 0;
  addresses._use();
  assert.equal((await p.put('Wafelek', 'plain-one.tun.ply.gg')).body.fresh, true);
  assert.equal(cf.of('wafelek').length, 1);
});

test('a taken name: another one by itself at the first start, a refusal with a free one when typed', async () => {
  const [a, b, c] = [player(), player(), player()];
  await a.put('Wafelek');
  assert.equal((await b.put('Wafelek', 'other-one.tun.ply.gg', { auto: true })).body.name, 'wafelek2');
  const no = await c.put('wafelek', 'third-one.tun.ply.gg');
  assert.deepEqual([no.status, no.body], [409, { error: 'Adres wafelek.hammerclient.com jest już zajęty – wolny jest np. wafelek3.', suggest: 'wafelek3' }]);
  assert.equal((await c.put('Smp 2', 'third-one.tun.ply.gg')).body.name, 'smp-2');
  assert.equal((await b.put('Smp 2', 'other-one.tun.ply.gg', { auto: true })).body.name, 'smp-2-2');
  // the same server started from the player's second account keeps its name
  assert.deepEqual((await b.put('wafelek', PLAYIT)).body, { name: 'wafelek', address: 'wafelek.hammerclient.com', fresh: false });
  assert.equal(store.serverAddresses().names.wafelek.mc, a.mc);
  // both at once: one gets it
  const [x, y] = await Promise.all([player().put('Razem', 'x-one.tun.ply.gg', { auto: true }), player().put('Razem', 'y-one.tun.ply.gg', { auto: true })]);
  assert.deepEqual([x.body.name, y.body.name].sort(), ['razem', 'razem2']);
});

test('names nobody gets: the site\'s own, official-looking ones, bad words, what the zone already has', async () => {
  cf.records.push({ id: 'site1', type: 'A', name: 'sklepik.hammerclient.com', content: '1.2.3.4' }, { id: 'site2', type: 'SRV', name: `${S}event.hammerclient.com`, comment: 'moje' });
  const p = player();
  for (const name of ['www', 'api', 'admin', 'Hammer SMP', 'h-a-m-m-e-r', 'Oficjalny', 'Mój Survival', 'kurwa', 'ab', '☠']) assert.equal((await p.put(name)).status, 400, name);
  from = '10.73.1.1';
  for (const name of ['sklepik', 'event']) assert.equal((await p.put(name)).status, 409, name);
  assert.equal(cf.records.length, 2, 'the records of the site stay as they were');
  // … at the first start such a server gets a plain name instead
  assert.match((await p.put('☠☠☠', PLAYIT, { auto: true })).body.name, /^serwer\d+$/);
  assert.equal((await p.put('Event', PLAYIT, { auto: true })).body.name, 'event2');
  // the owner of the site may take an official one
  assert.equal((await player(OWNER.mc).put('Hammer', 'boss-one.tun.ply.gg')).body.name, 'hammer');
});

test('a changed name: the new one is there first, then the old one is free again', async () => {
  const [a, b] = [player(), player()];
  await a.put('Wafelek');
  assert.equal((await a.put('Ekipa', PLAYIT, { drop: 'wafelek' })).body.name, 'ekipa');
  assert.deepEqual([names(), cf.of('wafelek').length], [['ekipa'], 0]);
  await b.put('Wafelek', 'other-one.tun.ply.gg');
  // nobody can give back a name that is not theirs
  await a.put('Ekipa2', PLAYIT, { drop: 'wafelek' });
  assert.equal((await a.gone('wafelek')).status, 200);
  assert.deepEqual(names(), ['ekipa', 'ekipa2', 'wafelek']);
  // a refused new name: the old one stays
  assert.equal((await a.put('wafelek', PLAYIT, { drop: 'ekipa' })).status, 409);
  assert.deepEqual(names(), ['ekipa', 'ekipa2', 'wafelek']);
  assert.equal((await a.gone('ekipa')).status, 200);
  assert.deepEqual([names(), cf.of('ekipa').length], [['ekipa2', 'wafelek'], 0]);
});

test('three names for an account, a month without a start gives a name back, a full zone makes room only for a week-old one', async () => {
  const p = player();
  const who = { mc: p.mc, name: p.name };
  const at = Date.now();
  for (const [i, name] of ['jeden', 'dwa', 'trzy', 'cztery'].entries()) await addresses.claim(who, { name, target: PLAYIT }, at + i);
  assert.deepEqual(names(), ['cztery', 'dwa', 'trzy'], 'the one not started for the longest went');
  await addresses.claim(who, { name: 'dwa', target: PLAYIT }, at + 20 * DAY);
  assert.equal(await addresses.sweep(at + 31 * DAY), 2);
  assert.deepEqual([names(), cf.records.length], [['dwa'], 1]);
  // full
  const all = store.serverAddresses().names;
  for (let i = 1; i < addresses.MAX_NAMES; i += 1) all[`pelny${i}`] = { mc: account(), nick: 'x', target: PLAYIT, type: 'CNAME', record: `gone${i}`, at, seen: at + 20 * DAY };
  const other = { mc: account(), name: 'Nowy' };
  await assert.rejects(addresses.claim(other, { name: 'nowy', target: PLAYIT }, at + 21 * DAY), (e) => e.status === 409 && e.extra.full && /rozdane/.test(e.message));
  assert.equal((await addresses.claim(other, { name: 'nowy', target: PLAYIT }, at + 28 * DAY)).name, 'nowy');
  assert.equal(Object.keys(all).length, addresses.MAX_NAMES);
});

test('switched off, no session, a blocked account, Cloudflare that refuses – nothing breaks and no key leaks', async () => {
  const p = player();
  const info = await fetch(`${base}/api/launcher/server-address`);
  assert.deepEqual(await info.json(), { domain: 'hammerclient.com', max: 24 });
  assert.equal((await fetch(`${base}/api/launcher/server-address`, { method: 'PUT', body: '{}' })).status, 401);
  assert.equal((await p.put('wafelek', 'evil.example.com')).status, 400);
  const row = () => connections.overview({}, { owner: true }).rows.find((r) => r.id === 'servers');

  cf.fail = [403, 10000, 'Authentication error'];
  const no = await p.put('Wafelek');
  assert.equal(no.status, 409);
  assert.ok(!JSON.stringify(no.body).includes(KEY) && /spróbuje ponownie/.test(no.body.error));
  assert.deepEqual([row().state, /Edit zone DNS/.test(row().text)], ['bad', true]);
  cf.fail = null;
  cf.zones = [];
  addresses._use({ resolveSrv });
  assert.equal((await p.put('Wafelek')).status, 409);
  assert.match(row().text, /nie widzi domeny hammerclient\.com/);
  cf.zones = ['hammerclient.com'];
  assert.equal((await p.put('Wafelek')).status, 200);
  assert.deepEqual([row().state, row().action.tab], ['ok', 'serwery']);
  assert.ok(!JSON.stringify(connections.forAgent({})).includes(KEY));

  // Cloudflare away at the next start: the server keeps the name it has, a new one waits
  addresses._use();
  cf.fail = [500, 0, 'oops'];
  assert.deepEqual((await p.put('Wafelek')).body, { name: 'wafelek', address: 'wafelek.hammerclient.com', fresh: false });
  assert.equal((await p.put('Inny')).status, 409);
  cf.fail = null;

  community.setBlocked(p.mc, true, '1');
  assert.equal((await p.put('Wafelek')).status, 403);
  delete process.env.CLOUDFLARE_DNS_TOKEN;
  assert.equal((await fetch(`${base}/api/launcher/server-address`)).status, 404);
  assert.equal(row().state, 'off');
  assert.ok(!connections.overview({}, { owner: false }).rows.some((r) => r.id === 'servers'), 'the .env is the owner\'s');
});

test('a name on a subdomain of the zone (SERVER_DOMAIN=mc.hammerclient.com)', async () => {
  process.env.SERVER_DOMAIN = 'mc.hammerclient.com';
  assert.equal((await player().put('Wafelek')).body.address, 'wafelek.mc.hammerclient.com');
  assert.equal(cf.records[0].name, `${S}wafelek.mc.hammerclient.com`);
});

test('the launcher\'s own code against this site: asked, taken, seen in DNS, changed and given back', async () => {
  const { createHostDomain } = require('../../hammer-launcher/src/main/hostdomain');
  const { createShopApi } = require('../../hammer-launcher/src/main/shopapi');
  const { clean, MAX, MIN } = require('../../hammer-launcher/src/renderer/js/domainname');
  for (const text of ['Wafelek', 'Żółty Smok!', '  --PvP__2026-- ', '𝕭𝖆𝖓𝖆𝖓𝖊𝖐', "Steve's world", 'Straße 1', 'a'.repeat(40), 'abcdefghijklmnopqrstuvw x', '☠', 'ЛЕС', 'İstanbul', null]) assert.equal(clean(text), addresses.cleanName(text), String(text));
  assert.deepEqual([MAX, MIN], [addresses.MAX_NAME, addresses.MIN_NAME]);

  const shop = createShopApi({ config: { website: base }, version: '9.9.9' });
  const { session } = player();
  // DNS as the world sees it: Cloudflare's records on top of playit.gg's
  const dns = async (host) => {
    const r = cf.records.find((x) => x.name === host);
    if (r?.type === 'SRV') return [{ name: r.data.target, port: r.data.port }];
    return resolveSrv(r ? r.content : host);
  };
  const servers = { a: { id: 'a', name: 'Wafelek' } };
  const launcher = createHostDomain({
    about: () => shop.communityPublic('/server-address'),
    ask: async (method, body) => {
      const res = await shop.community(method, '/server-address', session, body);
      if (res.status !== 200) throw shop.communityError(res.status, res.body);
      return res.body;
    },
    server: (id) => servers[id], save: (id, domain) => (servers[id].domain = domain), resolveSrv: dns, sleep: () => new Promise((r) => setTimeout(r, 2)),
  });
  const until = async (fn) => {
    for (let i = 0; !fn(); i += 1) {
      assert.ok(i < 400, 'it did not happen in time');
      await new Promise((r) => setTimeout(r, 5));
    }
  };
  assert.deepEqual(await launcher.site(), { domain: 'hammerclient.com', max: 24 });
  launcher.follow('a', PLAYIT);
  await until(() => launcher.view(servers.a, PLAYIT).ready);
  launcher.follow(null, null);
  assert.equal(launcher.view(servers.a, PLAYIT).address, 'wafelek.hammerclient.com');
  await player().put('ekipa', 'other-one.tun.ply.gg');
  await assert.rejects(launcher.choose('a', 'Ekipa', PLAYIT), /^ShopError: Adres ekipa\.hammerclient\.com jest już zajęty – wolny jest np\. ekipa2\.$/);
  await assert.rejects(launcher.choose('a', 'Hammer', PLAYIT), /zajęty przez stronę/);
  await launcher.choose('a', 'Ekipa2', PLAYIT);
  await until(() => launcher.view(servers.a, PLAYIT).ready);
  assert.deepEqual(names(), ['ekipa', 'ekipa2']);
  await launcher.release(servers.a.domain, []);
  assert.deepEqual([names(), cf.records.length], [['ekipa'], 1]);
  launcher.stop();
});

// ── the panel ──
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

test('/admin → „Polecane serwery”: the names, taking one away for good and giving it back', { skip: pw ? false : 'Playwright is not installed' }, async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: '1' });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  const panel = createWebServer({ catalog: website.catalog, info: () => ({ invite: null }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: (text) => logged.push(text), featuredAdmin: { list: () => [], add: () => null, remove: () => null }, featured: () => [] });
  await new Promise((r) => panel.listen(0, '127.0.0.1', r));
  panel.unref();
  const root = `http://127.0.0.1:${panel.address().port}`;
  fakes.state.siteBase = root;
  useFakes(env, fakes.base, root);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => {
    browser.close();
    panel.close();
    fakes.server.close();
  });
  for (const [i, name] of ['wafelek', 'ekipa-kuby', 'survival-naszej-ekipy'].entries()) await addresses.claim({ mc: account(), name: ['Kuba', 'Ola', 'Zenek'][i] }, { name, target: PLAYIT.replace('happy', `happy${i}`) }, Date.now() + i);
  for (const [w, height] of [[1366, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width: w, height }, reducedMotion: 'reduce', ...(process.env.ADDRESS_SHOTS && { deviceScaleFactor: 2 }) });
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.83.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(m.text()));
    fakes.state.user = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
    await page.goto(`${root}/api/shop/auth/start?next=admin`);
    await page.goto(`${root}/admin#serwery`);
    const items = page.locator('#addresses-list .item');
    await items.first().waitFor();
    if (w === 1366) {
      assert.deepEqual(await items.locator('.title').allTextContents(), ['survival-naszej-ekipy.hammerclient.com', 'ekipa-kuby.hammerclient.com', 'wafelek.hammerclient.com']);
      await items.filter({ hasText: 'wafelek' }).getByRole('button', { name: 'Zabierz' }).click();
      await page.locator('#confirm-yes', { hasText: 'Zabierz' }).click();
      await page.locator('#addresses-blocked button', { hasText: 'wafelek – odblokuj' }).waitFor();
      assert.equal(cf.of('wafelek').length, 0);
      await assert.rejects(addresses.claim({ mc: account(), name: 'x' }, { name: 'wafelek', target: PLAYIT }), (e) => e.status === 400);
      assert.ok(logged.some((l) => /Zabrany adres serwera: `wafelek\.hammerclient\.com`/.test(l)));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `not wider than the screen at ${w}px`);
    if (process.env.ADDRESS_SHOTS) await page.locator('#addresses-card').screenshot({ path: path.join(process.env.ADDRESS_SHOTS, `panel-${w}.png`) });
    if (w === 390) {
      await page.locator('#addresses-blocked button').click();
      await page.locator('#confirm-yes', { hasText: 'Odblokuj' }).click();
      await page.locator('#addresses-blocked').waitFor({ state: 'hidden' });
      assert.deepEqual(store.serverAddresses().blocked, {});
    }
    assert.deepEqual(problems, []);
    await context.close();
  }
});
