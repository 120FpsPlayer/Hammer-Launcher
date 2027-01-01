'use strict';

// „Battle pass” (src/web/battlepass.js – the owner, 31 December): the golden path of one season without Hammer+ – bought with młotki in the
// launcher, with a price and a promotion the owner sets in /admin → „Sezony”, or a part of an offer / subscription. Over real HTTP against a
// local copy of the website with a fake Stripe, the clock moved by hand; the panel in a real browser at 1366 and 390 px (PASS_SHOTS=<dir> saves pictures).
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { openTab } = require('./helpers/panelNav');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const shop = require('../src/web/shop');
const seasons = require('../src/web/seasons');
const battlepass = require('../src/web/battlepass');
const offers = require('../src/web/offers');
const seasonsAdmin = require('../src/web/seasonsadmin');
const seasonPage = require('../src/web/seasonpage');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const HELPER = { id: '200000000000000041', username: 'pomocnik', global_name: 'Pomocnik', avatar: null };
const MC = { Ola: '8667ba71b85a4004af54457a9734eed7', Kuba: '6ab4317889fd490597f60f67d9d76fd9', Iga: '069a79f444e94726a5befca90e38aaf5', Tymek: '853c80ef3c3749fdaa49938b674adae6', Ela: 'b6f3c1d2e4a54b6c8d9e0f1a2b3c4d5e' };
const DAY = 86_400_000;
const at = (text) => Date.parse(text);
const NOW = at('2027-01-12T15:00:00+01:00');
const plusUntil = new Map(); // mc → unix s, 0 = forever
const running = (mc) => plusUntil.has(mc) && (plusUntil.get(mc) === 0 || plusUntil.get(mc) * 1000 > Date.now());

let fakes;
let site;
let base;
let ip = 0;
const logs = [];
const sids = {};
const clock = (ms) => test.mock.timers.setTime(ms);
const who = (nick) => ({ mc: MC[nick], name: nick });
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`)) ?? '';

async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}

test.before(async () => {
  test.mock.timers.enable({ apis: ['Date'], now: NOW });
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  guild.addMember(HELPER.id);
  db.guild(guild.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({}), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', shopBought: website.shopBought,
    level: async (id) => (id === OWNER.id ? 'owner' : id === HELPER.id ? 'admin' : null), log: async (t) => logs.push(t),
    plus: { ...website.panelPlus, running, until: (mc) => (plusUntil.has(mc) ? plusUntil.get(mc) : null) },
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, HELPER]) sids[u.id] = await signIn(u);
});
test.after(() => {
  test.mock.timers.reset();
  site?.close();
  fakes?.server.close();
});

async function call(method, route, { nick, user, body } = {}) {
  const res = await fetch(`${base}/api/${route}`, {
    method,
    headers: {
      'x-forwarded-for': `10.71.${Math.floor(++ip / 250)}.${ip % 250}`, ...(nick && { 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session }),
      ...(user && { cookie: sids[user.id], origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}
const ok = (res) => (assert.equal(res.status, 200, JSON.stringify(res.body)), res.body);
const refused = (res, status, pattern) => (assert.equal(res.status, status, JSON.stringify(res.body)), assert.match(res.body.error, pattern));
const season = async (nick) => ok(await call('GET', 'launcher/season', { nick }));
const buy = (nick, price) => call('POST', 'launcher/season/pass', { nick, body: { price } });
const claimAll = (nick) => call('POST', 'launcher/season/claim', { nick, body: { all: true } });
const settings = (body, user = OWNER) => call('PUT', 'admin/seasons/pass', { user, body });
const fresh = (nicks = []) => {
  const d = webStore.shop(true);
  for (const k of ['seasons', 'seasonShelf', 'battlePass']) delete d[k];
  d.wallets = {};
  plusUntil.clear();
  logs.length = 0;
  clock(NOW);
  seasons.current(NOW);
  for (const [nick, hammers] of nicks) if (hammers) shop.giveHammers(who(nick), hammers, 'na start');
};
/** Puts an account on a level without the days it takes. */
const onLevel = (n, nick, level) => ((webStore.shop(true).seasons.players[n] ??= {})[MC[nick]] = { nick, x: level * 1000, s: 0, d: null, t: 0, b: [], y: 0, r: 0, m: 0, z: [], at: Date.now(), p: false, f: [], g: [] });

test('the price: 600 młotków for a ready season, always more than its golden path gives back – the owner\'s own price stands', () => {
  fresh();
  assert.deepEqual([1, 2, 3].map((n) => [battlepass.backOf(seasons.season(n)), battlepass.standardPrice(seasons.season(n))]), [[400, 600], [400, 600], [400, 600]]);
  const auto = seasons.season(9);
  assert.equal(battlepass.backOf(auto), 1200);
  assert.ok(battlepass.standardPrice(auto) > battlepass.backOf(auto), 'a season nobody prepared gives młotki only: its pass must not make them out of nothing');
  battlepass.setSettings({ price: 500 });
  assert.deepEqual([battlepass.priceOf(seasons.season(1)), battlepass.priceOf(auto)], [500, 500]);
  assert.deepEqual(battlepass.adminJson().cheap.map((x) => x.n), [], 'the seasons that are known give less');
});

test('bought with młotki: the golden path opens at once – the levels reached before too – and nothing else of Hammer+', async () => {
  fresh([['Ola', 1000]]);
  onLevel(1, 'Ola', 6);
  const before = await season('Ola');
  assert.deepEqual(before.season.pass, { price: 600 });
  assert.deepEqual([before.me.plus, before.me.pass, before.me.hammerPlus, before.me.locked, before.me.bonus], [false, false, false, 6, 0]);
  refused(await call('POST', 'launcher/season/claim', { nick: 'Ola', body: { level: 1, path: 'plus' } }), 403, /z Hammer\+ albo z battle passem/);
  const r = ok(await buy('Ola', 600));
  assert.deepEqual([r.bought.n, r.bought.name, r.bought.price, r.hammers], [1, 'Battle pass – Sezon 1 „Kuźnia Feniksa”', 600, 400]);
  assert.equal(r.bought.season.xp, 300, 'like every purchase in the Sklep: XP for the młotki spent');
  assert.deepEqual([r.me.plus, r.me.pass, r.me.hammerPlus, r.me.locked, r.me.bonus], [true, true, false, 0, 0], 'the golden path is open, no extra XP');
  const { d, why, text } = shop.walletOf(MC.Ola).ledger[0];
  assert.deepEqual([d, why, text], [-600, 'buy', 'Battle pass – Sezon 1 „Kuźnia Feniksa”']);
  const got = ok(await claimAll('Ola'));
  assert.deepEqual(got.me.claimed.plus, [1, 2, 3, 4, 5, 6]);
  assert.ok(shop.heldKeys(MC.Ola).has('pickaxe/pickaxe_phoenix'));
  refused(await buy('Ola', 600), 409, /Masz już battle pass tego sezonu/);
  assert.equal(ok(await call('GET', 'launcher/shop', { nick: 'Ola' })).shop.plus, false, 'the wardrobe of Hammer+ stays closed');
  // the page /sezon knows it too
  assert.deepEqual(battlepass.countOf(1), { all: 1, hammers: 1, offer: 0 });
});

test('no młotki taken when it makes no sense: too few, Hammer+ on, dearer than what was seen, switched off, no season', async () => {
  fresh([['Ola', 100], ['Kuba', 1000]]);
  refused(await buy('Ola', 600), 402, /Brakuje Ci 500 🔨 – battle pass kosztuje 600 🔨, a masz 100 🔨/);
  plusUntil.set(MC.Kuba, 0);
  refused(await buy('Kuba', 600), 409, /Masz Hammer\+, więc złota ścieżka jest już otwarta.*Nic nie zostało pobrane/);
  plusUntil.clear();
  battlepass.setSettings({ price: 700 });
  refused(await buy('Kuba', 600), 409, /Cena się zmieniła – teraz to 700 młotków/);
  battlepass.setSettings({ on: false });
  assert.equal((await season('Kuba')).season.pass, null);
  refused(await buy('Kuba', 700), 409, /nie można teraz kupić za młotki/);
  battlepass.setSettings({ on: true });
  webStore.shop(true).seasons.list[1].until = NOW - DAY;
  (webStore.shop(true).seasons.list[2] ??= { ...structuredClone(seasons.season(2)) }).from = NOW + 5 * DAY;
  refused(await buy('Kuba', 700), 409, /nie trwa żaden sezon/);
  assert.equal(shop.balanceOf(MC.Kuba), 1000);
  assert.equal((await call('POST', 'launcher/season/pass', { body: { price: 1 } })).status, 401);
});

test('the promotion: −30% by the website\'s clock, the old price beside it, over by itself', async () => {
  fresh([['Ola', 1000]]);
  const from = at('2027-01-15T12:00:00+01:00');
  const until = at('2027-01-17T12:00:00+01:00');
  refused(await settings({ percent: 30, from, until }, HELPER), 403, /tylko właściciel/);
  for (const [body, pattern] of [[{ percent: 95 }, /od 1 do 90%/], [{ percent: 30, until: NOW - 1000 }, /musi być w przyszłości/], [{ percent: 30, from: until, until: from }, /po jej starcie/], [{ price: 0 }, /liczba młotków od 1/]]) refused(await settings(body), 400, pattern);
  const saved = ok(await settings({ on: true, price: null, percent: 30, from, until }));
  assert.deepEqual([saved.pass.promo.state, saved.pass.now, saved.pass.standard], ['waits', { price: 600 }, 600]);
  assert.match(logs.at(-1), /🏅 Battle pass: cena 600 🔨 \(standardowa\) · promocja −30% od 15 stycznia 2027, 12:00 do 17 stycznia 2027, 12:00/);
  assert.deepEqual((await season('Ola')).season.pass, { price: 600 });
  clock(from);
  assert.deepEqual((await season('Ola')).season.pass, { price: 420, full: 600, percent: 30, until });
  assert.match(seasonPage.view().html, /<s>600<\/s>[\s\S]*420[\s\S]*−30%/, 'the page of the season says it too');
  assert.equal(ok(await buy('Ola', 600)).bought.price, 420, 'cheaper than what was seen: the lower price');
  assert.equal(shop.balanceOf(MC.Ola), 580);
  clock(until);
  assert.deepEqual((await season('Kuba')).season.pass, { price: 600 });
  assert.equal(battlepass.adminJson().promo.state, 'over');
  assert.match(seasonPage.view().html, /600/);
  assert.doesNotMatch(seasonPage.view().html, /<s>600/);
  ok(await settings({ percent: 0 }));
  assert.equal(battlepass.adminJson().promo, null);
  // a price under what the golden path gives back is the owner's to set – the panel says so
  ok(await settings({ price: 400, percent: 30 }));
  assert.deepEqual(battlepass.adminJson().cheap.map((x) => [x.n, x.back, x.price]), [[1, 400, 280], [2, 400, 280], [3, 400, 280]]);
  assert.match(seasonsAdmin.forAgent({ full: true }).battle_pass, /cena 400 🔨 · promocja −30% bez końca – teraz 280 🔨/);
});

test('what was reached and not taken comes at the end of the season – with a pass from the golden path too; then only the numbers stay', () => {
  fresh([['Ola', 600]]);
  onLevel(1, 'Ola', 3);
  onLevel(1, 'Kuba', 3);
  battlepass.buy(who('Ola'), { now: NOW });
  const end = seasons.untilOf(1) + 1000;
  seasons.tick({ now: end });
  assert.equal(webStore.shop().seasons.players[1][MC.Ola].end.length, 5, 'free 1 and 3, golden 1 – 3');
  assert.equal(webStore.shop().seasons.players[1][MC.Kuba].end.length, 2);
  assert.deepEqual(seasons.stored(1).passes, { all: 1, hammers: 1, offer: 0 });
  seasons.tick({ now: end + (seasons.KEEP_DAYS + 1) * DAY });
  assert.equal(webStore.shop().seasons.passes[1], undefined);
  assert.deepEqual(battlepass.countOf(1), { all: 1, hammers: 1, offer: 0 });
});

test('an offer with młotki and a battle pass: this season\'s – or the next one\'s when the account has it already', async () => {
  fresh([['Kuba', 600]]);
  webStore.offers(true).list = [];
  refused(await call('POST', 'admin/offers', { user: OWNER, body: { name: 'Nic', price: 1000, billing: 'once', plus: 'none', hammers: 0, things: [] } }), 400, /Hammer\+, młotki, battle pass albo rzeczy/);
  const { offer } = ok(await call('POST', 'admin/offers', { user: OWNER, body: { name: 'Pakiet sezonu', price: 1500, billing: 'once', plus: 'none', hammers: 1000, pass: true, things: [] } }));
  assert.deepEqual([offer.pass, offer.gives], [true, `${(1000).toLocaleString('pl-PL')} 🔨 + Battle pass`]);
  const shopOf = async (nick, query = '') => ok(await call('GET', `launcher/shop${query}`, { nick })).shop;
  const pay = async (nick, id) => {
    const r = ok(await call('POST', 'launcher/shop/checkout', { nick, body: { offer: id, requestId: crypto.randomUUID(), consent: true } }));
    fakes.pay(r.url.split('/').pop());
    return shopOf(nick, '?check=1');
  };
  assert.deepEqual((await shopOf('Ola')).offers[0].passFor, { n: 1, name: 'Kuźnia Feniksa', first: true });
  assert.equal((await pay('Ola', offer.id)).hammers, 1000);
  assert.deepEqual([(await season('Ola')).me.pass, battlepass.passOf(1, MC.Ola).via, battlepass.passOf(1, MC.Ola).of], [true, 'offer', 'Pakiet sezonu']);
  assert.ok(logs.some((l) => /🎁 Oferta \*\*Pakiet sezonu\*\* kupiona .* dostał: 1\s?000 🔨, Battle pass – Sezon 1 „Kuźnia Feniksa”/.test(l)), logs.join('\n'));
  // who has this season's: the offer is for the next one – and says so before paying
  battlepass.buy(who('Kuba'), { now: Date.now() });
  assert.deepEqual((await shopOf('Kuba')).offers[0].passFor, { n: 2, name: 'Lodowe Serce', first: false });
  await pay('Kuba', offer.id);
  assert.deepEqual([1, 2].map((n) => battlepass.holds(n, MC.Kuba)), [true, true]);
  await pay('Kuba', offer.id);
  refused(await call('POST', 'launcher/shop/checkout', { nick: 'Kuba', body: { offer: offer.id, requestId: crypto.randomUUID(), consent: true } }), 409, /Masz już battle passy na 3 sezony.*Nic nie zostało pobrane/);
  // only a pass, for an account with Hammer+ forever: it would give nothing
  const { offer: bare } = ok(await call('POST', 'admin/offers', { user: OWNER, body: { name: 'Sam battle pass', price: 600, billing: 'once', plus: 'none', pass: true } }));
  plusUntil.set(MC.Iga, 0);
  refused(await call('POST', 'launcher/shop/checkout', { nick: 'Iga', body: { offer: bare.id, requestId: crypto.randomUUID(), consent: true } }), 409, /na zawsze – ta oferta nic by mu nie dała/);
  // an offer saved without the field keeps it; switched off it goes
  ok(await call('PUT', `admin/offers/${offer.id}`, { user: OWNER, body: { name: 'Pakiet sezonu 2' } }));
  assert.equal(offers.find(offer.id).pass, true);
  ok(await call('PUT', `admin/offers/${offer.id}`, { user: OWNER, body: { pass: false } }));
  assert.equal(offers.find(offer.id).pass, false);
});

test('a subscription with a battle pass: every paid month one season', async () => {
  fresh();
  webStore.offers(true).list = [];
  const { offer } = ok(await call('POST', 'admin/offers', { user: OWNER, body: { name: 'Klub sezonu', price: 900, billing: 'month', plus: 'none', hammers: 300, pass: true } }));
  assert.equal(offer.gives, '300 🔨 co miesiąc + Battle pass co miesiąc');
  const r = ok(await call('POST', 'launcher/shop/checkout', { nick: 'Tymek', body: { offer: offer.id, requestId: crypto.randomUUID(), consent: true } }));
  const sid = r.url.split('/').pop();
  fakes.pay(sid);
  ok(await call('GET', 'launcher/shop?check=1', { nick: 'Tymek' }));
  const sub = offers.subsOf(MC.Tymek)[0];
  assert.deepEqual([sub.payments, battlepass.passOf(1, MC.Tymek).via, battlepass.holds(2, MC.Tymek)], [1, 'sub', false]);
  clock(at('2027-02-12T15:00:00+01:00'));
  const second = fakes.renew(sub.id);
  offers.creditInvoice(sub, second, { give: () => null, until: () => null });
  offers.creditInvoice(sub, second, { give: () => null, until: () => null });
  assert.deepEqual([2, 3].map((n) => battlepass.holds(n, MC.Tymek)), [true, false], 'February\'s, once');
  assert.equal(shop.balanceOf(MC.Tymek), 600);
  assert.deepEqual(battlepass.listFor(MC.Tymek).map((p) => [p.n, p.via, p.of]), [[2, 'sub', 'Klub sezonu'], [1, 'sub', 'Klub sezonu']]);
  assert.deepEqual(battlepass.take(MC.Tymek, 2), { n: 2, name: 'Battle pass – Sezon 2 „Lodowe Serce”' });
  assert.equal(battlepass.holds(2, MC.Tymek), false);
});

test('#oferty-dnia: the pass on the live card with its promotion, a cut as news – and nothing before the launcher that sells it is out', () => {
  fresh();
  const board = require('../src/features/offersboard');
  const guild = website.guildOf();
  const textOf = (payload) => JSON.stringify((payload.components ?? []).map((c) => c.toJSON?.() ?? c));
  assert.match(textOf(board.boardPayload(guild, NOW)), /Battle pass – Sezon 1 · Kuźnia Feniksa.*\*\*600 /);
  const before = board.snapshot(NOW);
  assert.deepEqual(before.pass, { 1: 600 });
  battlepass.setSettings({ percent: 30 }, { now: NOW });
  const card = textOf(board.boardPayload(guild, NOW));
  assert.match(card, /~~600~~ ➜ \*\*420 .*−30%/);
  const found = board.changes(before, board.snapshot(NOW));
  assert.deepEqual(found.cheaper, [{ kind: 'pass', id: '1', was: 600, price: 420 }]);
  assert.match(textOf(board.newsPayload(guild, found, NOW)), /Battle pass – Sezon 1\*\*: ~~600 .*→ \*\*420 /);
  assert.deepEqual(board.changes(board.snapshot(NOW), before).cheaper, [], 'a price that goes up is no news');
  const { releases } = webStore._state();
  const kept = [releases.list, releases.current];
  releases.list = [{ version: '2.1.1', file: 'x.exe', size: 1, at: NOW, downloads: 0 }];
  releases.current = '2.1.1';
  try {
    assert.doesNotMatch(textOf(board.boardPayload(guild, NOW)), /Battle pass –/);
    assert.doesNotMatch(seasonPage.view(NOW).html, /class="ss-pass/);
    assert.equal(seasons.stateFor(null, { now: NOW }).season.pass.price, 420, 'a launcher that asks knows it anyway');
  } finally {
    [releases.list, releases.current] = kept;
  }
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

test('/admin: „Battle pass za młotki” and the box in the offer form, at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => browser.close());
  const shots = process.env.PASS_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    fresh([['Ola', 600]]);
    webStore.offers(true).list = [];
    battlepass.buy(who('Ola'), { now: NOW });
    const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 2 }) });
    await context.clock.setFixedTime(NOW);
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.94.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    const narrow = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: ${what} – no sideways scrolling`);
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#sezony`);
    const form = page.locator('#pass-form');
    await page.locator('#pass-state', { hasText: 'W sprzedaży' }).waitFor();
    assert.match(await form.textContent(), /W tym sezonie: za młotki 1 · z ofert 0/);
    assert.equal(await page.locator('#pass-price-now').textContent(), '600 🔨');
    assert.match(await page.locator('#pass-price-hint').textContent(), /cena standardowa \(600 🔨\).*oddaje graczowi 400 🔨/);
    assert.equal(await page.locator('#pass-when').isVisible(), false, 'no dates without a promotion');
    await form.getByRole('button', { name: '−30%' }).click();
    assert.match(await page.locator('#pass-said').textContent(), /Gracz zobaczy w launcherze: 600420 🔨−30% – aż wyłączysz promocję, potem znów 600 🔨\./);
    await page.locator('#pass-price').fill('400');
    assert.match(await page.locator('#pass-warn').textContent(), /oddaje 400 🔨, a battle pass kosztowałby 280 🔨/);
    await page.locator('#pass-price').fill('800');
    assert.equal(await page.locator('#pass-warn').isVisible(), false);
    await page.locator('#pass-until').fill('2027-01-20T20:00');
    if (shots) await form.screenshot({ path: path.join(shots, `battlepass-${w}.png`) });
    await page.locator('#pass-save').click();
    await page.locator('#toast', { hasText: 'launcher pokaże nową cenę' }).waitFor();
    assert.equal(await page.locator('#pass-price-now').textContent(), '800560 🔨−30%');
    assert.deepEqual(battlepass.quote(seasons.season(1), NOW), { price: 560, full: 800, percent: 30, until: at('2027-01-20T20:00:00+01:00') });
    await narrow('the battle pass card');
    await page.locator('#pass-stop').click();
    await page.locator('#toast', { hasText: 'Promocja zakończona' }).waitFor();
    assert.deepEqual([await page.locator('#pass-price-now').textContent(), await page.locator('#pass-percent').inputValue(), battlepass.quote(seasons.season(1), NOW)], ['800 🔨', '', { price: 800 }]);

    // the offer form: a box, the words under the preview, the row of the offer
    await openTab(page, 'oferty');
    await page.locator('#offer-new').click();
    await page.locator('#offer-name').fill('Pakiet sezonu');
    await page.locator('#offer-price').fill('15');
    await page.locator('#offer-hammers').fill('1000');
    await page.locator('#offer-pass').check();
    assert.match(await page.locator('#offer-gives').textContent(), /Daje: 1\s?000 🔨 \+ Battle pass\./);
    assert.match(await page.locator('#offer-pass-when').textContent(), /złota ścieżka trwającego sezonu/);
    if (shots) await page.locator('#offer-form').screenshot({ path: path.join(shots, `oferta-${w}.png`) });
    await page.locator('#offer-save').click();
    await page.locator('#toast', { hasText: 'Oferta dodana' }).waitFor();
    assert.equal(offers.list()[0].pass, true);
    await page.locator('.offer-row').getByRole('button', { name: 'Edytuj' }).click();
    assert.equal(await page.locator('#offer-pass').isChecked(), true);
    await narrow('the offers');
    assert.deepEqual(problems, []);
    await context.close();
  }
});
