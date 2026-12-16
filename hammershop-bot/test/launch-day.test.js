'use strict';

// Launch day, when things around the site go wrong: Discord answers slowly or not at all, a visitor's request for the
// news fails, people come on phones. The site must still sign people in, confirm payments and hand out the installer.
// Over real HTTP against a local copy of the website with fake Discord and Stripe, and a real browser for the page.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const releases = require('../src/web/releases');
const stamp = require('../src/web/stamp');
const { createWebServer } = require('../src/web/server');

const BUYER = { id: '200000000000000041', username: 'gracz', global_name: 'Gracz', avatar: null };
const FILE = 'Hammer-Launcher-Setup-2.11.6.exe';
const WAIT = 150; // what the site waits for Discord here (2.5 s / 6 s on the real server)

let fakes;
let site;
let base;
const slow = { login: false, paid: false }; // Discord work that never ends while set
const never = new Promise(() => {});
const logged = []; // what the site told the team on the bot's log channel

test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  guild.addMember(BUYER.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  hammerplus.setFetch(async () => ({ ok: true, status: 200, json: async () => ({ id: '8667ba71b85a4004af54457a9734eed7', name: 'Steve' }) }));
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: async (line) => void logged.push(line), plus: website.panelPlus, referrals: website.panelReferrals,
    onLogin: async (...a) => (slow.login ? never : website.onLogin(...a)),
    // The bot's own work first (the code is issued before its first Discord call), then Discord hangs.
    onPaid: async (...a) => {
      const handing = website.onPaid(...a);
      return slow.paid ? never : handing;
    },
    waits: { login: WAIT, paid: WAIT },
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  webStore.setPlusPlans([{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1499 }]);
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf(FILE), crypto.randomBytes(4096));
  await releases.publish({ version: '2.11.6', file: FILE, notes: 'Premiera!' });
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

const setCookies = (res) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]);
/** The whole Discord sign-in for `next`, with `code` as Discord's answer → the callback's response. */
async function signIn(user, { next = 'admin', code = 'good' } = {}) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=${next}`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  return fetch(`${base}/api/shop/auth/callback?code=${code}&state=${state}`, { headers: { cookie: setCookies(start).join('; ') }, redirect: 'manual' });
}

test('sign-in: Discord is slow to add the member and give roles – the visitor is signed in anyway, without the wait', async () => {
  slow.login = true;
  try {
    const started = Date.now();
    const back = await signIn(BUYER);
    assert.equal(back.status, 302);
    assert.ok(Date.now() - started < 1500, `answered after ${Date.now() - started} ms`);
    assert.match(back.headers.get('location'), /connected=1/);
    const sid = setCookies(back).find((c) => c.startsWith('hs_sid='));
    assert.ok(sid, 'the session cookie is there');
    const session = await (await fetch(`${base}/api/shop/session`, { headers: { cookie: sid } })).json();
    assert.equal(session.user.id, BUYER.id);
  } finally {
    slow.login = false;
  }
});

test('payment: the buyer comes back from Stripe while Discord hangs – the page hears „paid” at once and the code is there', async () => {
  const sid = setCookies(await signIn(BUYER)).find((c) => c.startsWith('hs_sid='));
  const res = await fetch(`${base}/api/shop/checkout`, { method: 'POST', headers: { cookie: sid, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'plus', consent: true, plan: 'p30', nick: 'Steve', requestId: crypto.randomUUID() }) });
  const body = await res.json();
  assert.ok(body.url, JSON.stringify(body));
  const session = body.url.split('/').pop();
  fakes.pay(session, { customer_details: { email: 'gracz@example.com' } });
  slow.paid = true;
  try {
    const started = Date.now();
    const verified = await fetch(`${base}/api/shop/verify`, { method: 'POST', headers: { cookie: sid, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session }) });
    assert.deepEqual([verified.status, (await verified.json()).paid], [200, true]);
    assert.ok(Date.now() - started < 1500, `answered after ${Date.now() - started} ms`);
    const mine = await (await fetch(`${base}/api/shop/orders`, { headers: { cookie: sid } })).json();
    assert.ok(mine.orders.find((o) => o.id === body.order).plus.code.startsWith('HP1.'), 'the code is in „Twoje kody” already');
  } finally {
    slow.paid = false;
  }
});

test('payment: Stripe charged another amount than the order (the buyer paid in their own currency) – the team hears about it, once', async () => {
  const sid = setCookies(await signIn(BUYER)).find((c) => c.startsWith('hs_sid='));
  const buy = async () => {
    const res = await fetch(`${base}/api/shop/checkout`, { method: 'POST', headers: { cookie: sid, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'plus', consent: true, plan: 'p30', nick: 'Steve', requestId: crypto.randomUUID() }) });
    const body = await res.json();
    assert.ok(body.url, JSON.stringify(body));
    return { order: body.order, session: body.url.split('/').pop() };
  };
  const verify = async (session) => (await fetch(`${base}/api/shop/verify`, { method: 'POST', headers: { cookie: sid, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: session }) })).json();
  const warn = console.warn;
  console.warn = () => {};
  try {
    // Nothing on the session says what it was in złoty: not marked as paid, nothing handed out – and a line for the team.
    const odd = await buy();
    fakes.pay(odd.session, { amount_total: 349, currency: 'eur' });
    logged.length = 0;
    assert.equal((await verify(odd.session)).paid, false);
    assert.equal(webStore.getOrder(odd.order).status, 'failed');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(logged.length, 1);
    assert.match(logged[0], new RegExp(`Płatność do sprawdzenia.*${odd.order}.*3\\.49 EUR.*14\\.99 PLN.*Adaptive Pricing`, 's'));
    await verify(odd.session);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(logged.length, 1, 'said once');

    // Stripe says what the payment was in our currency, and it is the order's amount: paid like any other.
    const fine = await buy();
    fakes.pay(fine.session, { amount_total: 349, currency: 'eur', currency_conversion: { amount_total: 1499, amount_subtotal: 1499, source_currency: 'pln', fx_rate: '0.2328' } });
    assert.equal((await verify(fine.session)).paid, true);
    assert.ok(webStore.getOrder(fine.order).plus.grantedAt, 'the code was issued');
    assert.equal(logged.length, 1);
  } finally {
    console.warn = warn;
  }
});

test('„Pobierz” while Discord\'s sign-in is down: the installer is handed out without it – only then, only for the download', async () => {
  const anonymous = await fetch(`${base}/download`, { redirect: 'manual' });
  assert.match(anonymous.headers.get('location'), /\/discord\/authorize\?/, 'normally: Discord first');

  // Discord answers 503 to the code exchange → back to the start page, which starts the download by itself.
  const down = await signIn(BUYER, { next: 'download', code: 'down' });
  assert.match(down.headers.get('location'), /download=1&auth=skipped$/);
  const pass = setCookies(down).find((c) => c.startsWith('hs_dl='));
  assert.ok(pass && pass.length > 20, 'a pass for this browser');
  assert.match((down.headers.getSetCookie() ?? []).find((c) => c.startsWith('hs_dl=')), /Max-Age=600; ?|Max-Age=600$/);
  const file = await fetch(`${base}/download`, { headers: { cookie: pass }, redirect: 'manual' });
  assert.match(file.headers.get('location'), new RegExp(`^/updates/_v/[0-9a-f]{16}/${FILE}$`));

  // A made-up pass, a code Discord refuses (the visitor's own doing), or another page's sign-in: no way around the sign-in.
  const forged = await fetch(`${base}/download`, { headers: { cookie: 'hs_dl=AAAAAAAAAAAAAAAAAAAAAAAA' }, redirect: 'manual' });
  assert.match(forged.headers.get('location'), /\/discord\/authorize\?/);
  const refused = await signIn(BUYER, { next: 'download', code: 'bad' });
  assert.match(refused.headers.get('location'), /auth=failed$/);
  assert.equal(setCookies(refused).some((c) => c.startsWith('hs_dl=') && c.length > 6), false);
  const panel = await signIn(BUYER, { next: 'admin', code: 'down' });
  assert.match(panel.headers.get('location'), /^\/admin\?auth=failed$/);
  assert.equal(setCookies(panel).some((c) => c.startsWith('hs_dl=') && c.length > 6), false);
});

test('the site\'s own files: a script under its stamped address is kept for good, under its plain name it is asked for every time', async () => {
  const cache = async (p) => (await fetch(`${base}${p}`)).headers.get('cache-control');
  const html = await (await fetch(`${base}/`)).text();
  const stamped = html.match(/"(\/assets\/_v\/[0-9a-f]{8}\/launcher\.js)"/)?.[1];
  assert.ok(stamped, 'the page names its script by stamp');
  assert.equal(await cache(stamped), 'public, max-age=31536000, immutable');
  // A browser (or Cloudflare) that kept the plain address from an older build must not go on running the old script.
  assert.equal(await cache('/assets/launcher.js'), 'no-cache');
  assert.equal(await cache('/assets/launcher.css'), 'no-cache');
  assert.equal(stamp.unstamp(stamped), '/assets/launcher.js');
});

test('the panel: a Hammer+ plan cheaper than Stripe\'s smallest payment in złoty is refused with the amount named', async () => {
  const owner = setCookies(await signIn({ id: '1', username: 'szef', global_name: 'Szef', avatar: null })).find((c) => c.startsWith('hs_sid='));
  const put = async (price) => {
    const res = await fetch(`${base}/api/admin/plus/plans`, { method: 'PUT', headers: { cookie: owner, origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ plans: [{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price }] }) });
    return { status: res.status, body: await res.json() };
  };
  const cheap = await put(150); // 1,50 zł – Stripe takes PLN from 2,00
  assert.equal(cheap.status, 400);
  assert.match(cheap.body.error, /co najmniej 2,00 PLN/);
  assert.equal((await put(1499)).status, 200);
});

test('Hammer+ codes: past the list\'s limit the ended ones go first – a running code is never forgotten', () => {
  const now = Date.UTC(2026, 11, 6);
  const at = Math.floor(now / 1000);
  const running = Array.from({ length: hammerplus.KEEP }, (_, i) => ({ id: `r${i}`, exp: i % 2 ? 0 : at + 86_400 }));
  const ended = Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, exp: at - 86_400 * (40 - i) }));
  const list = hammerplus.kept([...ended, ...running, { id: 'new', exp: at + 30 * 86_400 }], now);
  assert.equal(list.filter((r) => r.id.startsWith('r')).length, hammerplus.KEEP, 'every running code is still there');
  assert.equal(list.filter((r) => r.id.startsWith('e')).length, 0, 'the ended ones made room');
  assert.equal(list.at(-1).id, 'new');
  // Under the limit nothing is dropped, ended or not.
  assert.equal(hammerplus.kept(ended, now).length, 40);
});

test('memory: the news, the pages and the launcher\'s other calls make no new date formatter per request (each one is ~27 KB that never comes back)', async () => {
  for (let i = 0; i < 6; i += 1) webStore.addNews({ title: `Wiadomość ${i}`, body: 'Treść', tag: 'news' });
  const paths = ['/api/launcher/news', '/', '/hammer-plus', '/partnerzy', '/api/launcher/featured', '/api/shop/store', '/api/shop/plus', '/updates/latest.yml'];
  for (const p of paths) await (await fetch(`${base}${p}`)).arrayBuffer(); // the first call of each may make its formatters
  const Real = Intl.DateTimeFormat;
  let made = 0;
  Intl.DateTimeFormat = new Proxy(Real, { construct: (target, args) => ((made += 1), new target(...args)), apply: (target, self, args) => ((made += 1), target(...args)) });
  const toLocale = ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].map((name) => [name, Date.prototype[name]]);
  for (const [name, real] of toLocale) Date.prototype[name] = function counted(...args) { if (args[1]) made += 1; return real.apply(this, args); };
  try {
    for (let i = 0; i < 40; i += 1) for (const p of paths) await (await fetch(`${base}${p}`, { headers: { 'cf-connecting-ip': `10.9.${i}.1` } })).arrayBuffer();
  } finally {
    Intl.DateTimeFormat = Real;
    for (const [name, real] of toLocale) Date.prototype[name] = real;
  }
  assert.equal(made, 0, `${made} formatters made by ${40 * paths.length} requests`);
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
const launch = () => pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});

test('the start page in a browser: the news request fails → the button still downloads; a phone gets „send the link to a computer”', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await launch();
  try {
    // A computer whose request for the news fails (a weak connection, a busy server).
    const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await desk.route(/^https:\/\//, (route) => route.abort());
    await desk.route('**/api/launcher/news', (route) => route.abort());
    const page = await desk.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/`, { waitUntil: 'networkidle' });
    const button = page.locator('#download');
    assert.equal(await button.innerText(), 'Pobierz na Windows');
    assert.equal(await button.getAttribute('aria-disabled'), null, 'the button works');
    assert.match(await page.locator('#download-meta').innerText(), /Nie udało się sprawdzić najnowszej wersji/);
    assert.deepEqual(errors, []);
    await desk.close();

    // A phone: a Windows installer is of no use there.
    const phone = await browser.newContext({ ...pw.devices['iPhone 13'] });
    await phone.route(/^https:\/\//, (route) => route.abort());
    const mobile = await phone.newPage();
    mobile.on('pageerror', (e) => errors.push(e.message));
    await mobile.goto(`${base}/`, { waitUntil: 'networkidle' });
    assert.match(await mobile.locator('#download').innerText(), /^(Wyślij|Skopiuj) link na komputer$/);
    assert.match(await mobile.locator('#download-meta').innerText(), /działa na komputerach z Windows 10 i 11/);
    const extra = await mobile.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth) - screen.width);
    assert.ok(extra <= 0, `the start page is ${extra} px wider than the phone`);
    assert.deepEqual(errors, []);
    await phone.close();
  } finally {
    await browser.close();
  }
});

test('the start page in a browser: back from a Discord sign-in that was down → the download starts by itself', { skip: !pw && 'Playwright is not installed' }, async () => {
  const down = await signIn(BUYER, { next: 'download', code: 'down' });
  const pass = setCookies(down).find((c) => c.startsWith('hs_dl=')).split('=')[1];
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    await context.addCookies([{ name: 'hs_dl', value: pass, url: base }]);
    await context.route(/^https:\/\//, (route) => route.abort());
    const page = await context.newPage();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), page.goto(`${base}${down.headers.get('location')}`).catch(() => null)]);
    assert.equal(download.suggestedFilename(), FILE);
    await download.cancel().catch(() => null);
  } finally {
    await browser.close();
  }
});
