'use strict';

// Hammer Boost – who may use the app (src/web/boost.js, boostpay.js, boostadmin.js): three free days once per computer, a month, a year or a
// subscription paid on the same Stripe account, the owner's codes, a code on two computers, the panel's tab and the page after Stripe.
// Over real HTTP against a local copy of the website, fake Stripe.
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
const { openTab } = require('./helpers/panelNav');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const boost = require('../src/web/boost');
const { createWebServer, recheckBoost } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000041', 'Pomocnik');
const DAY = 86_400_000;
let fakes;
let site;
let base;
let ip = 0;
const logs = [];
const sids = {};
const pc = (name) => crypto.createHash('sha256').update(name).digest('hex');

test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  guild.addMember(ADMIN.id);
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: null }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: async (id) => (id === OWNER.id ? 'owner' : id === ADMIN.id ? 'admin' : null), log: async (t) => logs.push(t), plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, ADMIN]) sids[u.id] = await signIn(u);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
async function call(method, pathname, { device, who, body, raw, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method, redirect: 'manual',
    headers: { 'x-forwarded-for': `10.7.${Math.floor(++ip / 250)}.${ip % 250}`, ...(device && { 'x-boost-device': device, 'user-agent': 'Hammer-Boost/0.1.0' }), ...(who && { cookie: sids[who.id], origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }), ...(raw !== undefined && { body: raw }),
  });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}
const ok = (r) => {
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const refused = (r, status, re) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  assert.match(r.body.error, re);
};
const app = (device, route, body) => call(body === undefined ? 'GET' : 'POST', `/api/boost/${route}`, { device, body });
const admin = (method, route, body, who = OWNER) => call(method, `/api/admin/${route}`, { who, body });
const buy = async (device, plan, extra = {}) => {
  const r = ok(await app(device, 'checkout', { plan, consent: true, requestId: crypto.randomUUID(), ...extra }));
  return r.url.split('/').pop();
};
function webhook(type, object) {
  const raw = JSON.stringify({ id: `evt_${crypto.randomBytes(6).toString('hex')}`, type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex');
  return call('POST', '/api/shop/stripe/webhook', { raw, headers: { 'stripe-signature': `t=${t},v1=${sig}`, 'content-type': 'application/json' } });
}
const about = (ms, days, slack = 5000) => assert.ok(Math.abs(ms - (Date.now() + days * DAY)) < slack, `${(ms - Date.now()) / DAY} dni zamiast ${days}`);

test('a new computer: the three ways to buy are shown, three free days once', async () => {
  const me = pc('nowy');
  const first = ok(await app(me, 'access'));
  assert.equal(first.state, 'new');
  assert.deepEqual(first.plans.map((p) => [p.id, p.text, p.every]), [['month', '14,99 zł', null], ['sub', '9,99 zł', 'month'], ['year', '79,99 zł', null]]);
  assert.equal(first.trial.days, 3);
  assert.equal(webStore.boost().devices[me], undefined, 'only looking leaves nothing behind');
  const got = ok(await app(me, 'trial', {}));
  assert.equal(got.state, 'trial');
  about(got.until, 3);
  assert.equal(ok(await app(me, 'trial', {})).until, got.until, 'asking again gives no more');
  // the days are over: nothing starts them again
  boost.touch(me).trialUntil = Date.now() - 1000;
  assert.equal(ok(await app(me, 'access')).state, 'over');
  assert.equal(ok(await app(me, 'trial', {})).state, 'over');
  // started by the app itself while the website could not be reached
  const away = pc('bez-sieci');
  about(ok(await app(away, 'trial', { startedAt: Date.now() - 2 * DAY })).until, 1);
  assert.equal(ok(await app(pc('dawno'), 'trial', { startedAt: Date.now() - 20 * DAY })).state, 'over');
});

test('requests that are nothing: no computer, a wrong one, another method, an unknown way', async () => {
  refused(await call('GET', '/api/boost/access'), 400, /Zaktualizuj/);
  refused(await app('abc', 'access'), 400, /Zaktualizuj/);
  assert.equal((await call('GET', '/api/boost/trial', { device: pc('x') })).status, 405);
  assert.equal((await call('GET', '/api/boost/nic', { device: pc('x') })).status, 404);
});

test('a month: consent, Stripe, the code by itself, added to the free days; bought again on the same code', async () => {
  const me = pc('kupuje');
  ok(await app(me, 'trial', {}));
  refused(await app(me, 'checkout', { plan: 'month' }), 400, /Zaznacz zgodę/);
  refused(await app(me, 'checkout', { plan: 'na-zawsze', consent: true }), 400, /1 miesiąc, 1 rok/);
  const id = await buy(me, 'month');
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '1499');
  assert.equal(fakes.state.lastCheckout.get('mode'), 'payment');
  assert.match(fakes.state.lastCheckout.get('success_url'), /\/boost\?payment=return/);
  assert.match(fakes.state.lastCheckout.get('custom_text[submit][message]'), /zwrotów nie ma/);
  assert.equal(ok(await app(me, 'access?check=1')).state, 'trial', 'not paid yet');
  fakes.pay(id, { customer_details: { email: 'ktos@example.com' } });
  const got = ok(await app(me, 'access?check=1'));
  assert.equal(got.state, 'active');
  assert.equal(got.kind, 'month');
  assert.match(got.code, /^HB-[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  about(got.until, 34);
  assert.ok(logs.some((l) => l.includes('Hammer Boost: **1 miesiąc** za 14,99 zł') && l.includes(got.code)));
  assert.match(webStore.allOrders().find((o) => o.stripe_id === id).delivery, new RegExp(got.code), 'the e-mail names the code');
  assert.equal(ok(await app(me, 'access?check=1')).until, got.until, 'once per payment');
  const second = await buy(me, 'year');
  fakes.pay(second);
  assert.equal((await webhook('checkout.session.completed', fakes.state.sessions.get(second))).status, 200);
  const more = ok(await app(me, 'access'));
  assert.equal(more.code, got.code);
  assert.equal(more.kind, 'year');
  about(more.until, 34 + 366);
  // the page after Stripe: the session id is the proof, no computer
  const page = ok(await call('POST', '/api/boost/verify', { body: { sessionId: second } }));
  assert.deepEqual([page.paid, page.code, page.plan, page.monthly], [true, got.code, '1 rok', false]);
  refused(await call('POST', '/api/boost/verify', { body: { sessionId: 'cs_test_nic' } }), 404, /Nie znaleziono/);
});

test('one code, two computers; a third one only when a place is free', async () => {
  const [a, b, c] = ['dom', 'laptop', 'trzeci'].map(pc);
  fakes.pay(await buy(a, 'month'));
  const { code, until } = ok(await app(a, 'access?check=1'));
  const typed = ok(await app(b, 'code', { code: ` ${code.toLowerCase().replaceAll('-', ' ')} ` }));
  assert.deepEqual([typed.state, typed.until, typed.devices], ['active', until, 2]);
  assert.equal(ok(await app(b, 'code', { code })).entered.already, true);
  refused(await app(c, 'code', { code }), 409, /na 2 komputerach/);
  assert.equal(ok(await app(b, 'leave', {})).state, 'new');
  assert.equal(ok(await app(c, 'code', { code })).state, 'active');
  // a computer nobody has seen for two weeks makes room by itself
  boost.keyOf(code).devices[a].seen = Date.now() - 15 * DAY;
  assert.equal(ok(await app(b, 'code', { code })).state, 'active');
  assert.equal(ok(await app(a, 'access')).state, 'new');
});

test('the subscription: every paid month moves the end, cancelled it runs to its end, resumed it goes on', async () => {
  const me = pc('abonent');
  ok(await app(me, 'trial', {}));
  const id = await buy(me, 'sub');
  assert.equal(fakes.state.lastCheckout.get('mode'), 'subscription');
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][recurring][interval]'), 'month');
  assert.equal(fakes.state.lastCheckout.get('subscription_data[metadata][kind]'), 'boost');
  const paid = fakes.pay(id);
  const first = ok(await app(me, 'access?check=1'));
  assert.deepEqual([first.state, first.kind, first.sub.state, first.sub.text], ['active', 'sub', 'active', '9,99 zł']);
  about(first.until, 30 + 3 + 3); // the month, three days for a late card, the free days it still had
  refused(await app(me, 'checkout', { plan: 'sub', consent: true }), 409, /Masz już subskrypcję/);
  refused(await app(me, 'checkout', { plan: 'year', consent: true }), 409, /Najpierw ją anuluj/);
  // the next month by the webhook – once, whichever way it comes
  const inv = fakes.renew(paid.subscription);
  ok(await webhook('invoice.paid', inv));
  ok(await webhook('invoice.payment_succeeded', inv));
  boost.keyOf(first.code).sub.checkedAt = 0;
  assert.equal(await recheckBoost(), 0);
  const next = ok(await app(me, 'access'));
  about(next.until, 60 + 6, 60_000);
  // without any webhook: read back every few minutes
  fakes.renew(paid.subscription);
  boost.keyOf(first.code).sub.checkedAt = 0;
  assert.equal(await recheckBoost(), 1);
  assert.equal(boost.keyOf(first.code).sub.payments, 3);
  // cancelled and resumed in the app
  assert.equal(ok(await app(me, 'subscription', { action: 'cancel' })).sub.state, 'ending');
  assert.equal(fakes.state.subs.get(paid.subscription).cancel_at_period_end, true);
  refused(await app(me, 'checkout', { plan: 'sub', consent: true }), 409, /Wznów/);
  assert.equal(ok(await app(me, 'subscription', { action: 'resume' })).sub.state, 'active');
  // it ended at Stripe: what was paid stays to its end, then it is over
  Object.assign(fakes.state.subs.get(paid.subscription), { status: 'canceled', ended_at: Math.floor(Date.now() / 1000) - 5 });
  ok(await webhook('customer.subscription.deleted', fakes.state.subs.get(paid.subscription)));
  const ended = ok(await app(me, 'access'));
  assert.deepEqual([ended.state, ended.sub.state], ['active', 'ended']);
  boost.keyOf(first.code).until = boost.touch(me).trialUntil = Date.now() - 1;
  assert.equal(ok(await app(me, 'access')).state, 'over');
  refused(await app(me, 'subscription', { action: 'cancel' }), 409, /żadnej subskrypcji/);
  // the notice of the first invoice can come before the payment page's own
  const early = pc('szybki');
  const s = fakes.pay(await buy(early, 'sub'));
  ok(await webhook('invoice.paid', fakes.state.invoices.at(-1)));
  assert.equal(ok(await app(early, 'access')).kind, 'sub');
  assert.ok(s.subscription);
});

test('the owner\'s codes: for one person, for many, until a day, forever; other codes are pointed to their place', async () => {
  const made = ok(await admin('POST', 'boost/keys', { days: 31, people: 1, note: 'dla Kuby' })).made[0];
  assert.match(made.code, /^HB-/);
  assert.equal(made.until, null, 'its days start when somebody types it in');
  const me = pc('kuba');
  about(ok(await app(me, 'code', { code: made.code })).until, 31);
  assert.equal(ok(await app(pc('kuba-laptop'), 'code', { code: made.code })).state, 'active');
  refused(await app(pc('obcy'), 'code', { code: made.code }), 409, /2 komputerach/);
  // many people, each with their own days
  ok(await admin('POST', 'boost/keys', { code: 'twitch2027', days: 7, people: 2 }));
  about(ok(await app(pc('widz1'), 'code', { code: 'Twitch2027' })).until, 7);
  boost.keyOf('TWITCH2027').uses[pc('widz1')].until -= 2 * DAY;
  about(ok(await app(pc('widz2'), 'code', { code: 'TWITCH2027' })).until, 7);
  refused(await app(pc('widz3'), 'code', { code: 'TWITCH2027' }), 410, /tyle osób/);
  ok(await admin('PUT', 'boost/keys/TWITCH2027', { people: 3 }));
  ok(await admin('PUT', 'boost/keys/TWITCH2027', { off: true }));
  refused(await app(pc('widz3'), 'code', { code: 'TWITCH2027' }), 410, /wyłączony/);
  assert.equal(ok(await app(pc('widz1'), 'access')).state, 'active', 'who has it keeps it');
  // forever: nothing to buy any more
  const ever = ok(await admin('POST', 'boost/keys', { days: 0, people: 1 })).made[0].code;
  assert.equal(ok(await app(pc('ziomek'), 'code', { code: ever })).until, 0);
  refused(await app(pc('ziomek'), 'checkout', { plan: 'month', consent: true }), 409, /na zawsze/);
  // a last day to type it in
  const late = ok(await admin('POST', 'boost/keys', { days: 7, people: 1, expiresAt: Date.now() + DAY })).made[0].code;
  boost.keyOf(late).expiresAt = Date.now() - 1;
  refused(await app(pc('spozniony'), 'code', { code: late }), 410, /Termin/);
  // several at once, all different; days added; blocked; removed
  const many = ok(await admin('POST', 'boost/keys', { days: 31, people: 5, count: 4 })).made;
  assert.equal(new Set(many.map((k) => k.code)).size, 4);
  assert.ok(many.every((k) => k.people === 1));
  const before = ok(await app(me, 'access')).until;
  ok(await admin('PUT', `boost/keys/${made.code}`, { addDays: 10 }));
  assert.equal(ok(await app(me, 'access')).until, before + 10 * DAY);
  ok(await admin('PUT', `boost/keys/${made.code}`, { blocked: true }));
  assert.equal(ok(await app(me, 'access')).state, 'new');
  refused(await app(me, 'code', { code: made.code }), 410, /wyłączony/);
  ok(await admin('DELETE', `boost/keys/${made.code}`));
  refused(await app(me, 'code', { code: made.code }), 404, /Nie ma takiego kodu/);
  refused(await app(me, 'code', { code: 'HP1.abc.def' }), 404, /Hammer\+/);
  refused(await app(me, 'code', { code: 'HG-1234-5678-9ABC' }), 404, /Hammer Launcherze/);
});

test('the panel: only the owner changes, prices and free days work at once, wrong ones are refused', async () => {
  assert.equal(ok(await admin('GET', 'boost', undefined, ADMIN)).canEdit, false);
  refused(await admin('PUT', 'boost/settings', { trialDays: 9 }, ADMIN), 403, /właściciel/);
  refused(await admin('POST', 'boost/keys', { days: 7, people: 1 }, ADMIN), 403, /właściciel/);
  refused(await admin('PUT', 'boost/settings', { prices: { month: 10 } }), 400, /1 miesiąc/);
  refused(await admin('PUT', 'boost/settings', { trialDays: 99 }), 400, /od 0/);
  refused(await admin('POST', 'boost/keys', { days: 7, people: 1, code: 'żółw' }), 400, /Własny kod/);
  ok(await admin('PUT', 'boost/settings', { prices: { month: 1999 }, trialDays: 5 }));
  const seen = ok(await app(pc('cennik'), 'access'));
  assert.deepEqual([seen.plans[0].text, seen.trial.days], ['19,99 zł', 5]);
  ok(await admin('PUT', 'boost/settings', { on: false, trialDays: 0 }));
  const closed = ok(await app(pc('cennik'), 'access'));
  assert.deepEqual([closed.plans, closed.ready], [[], false]);
  refused(await app(pc('cennik'), 'checkout', { plan: 'month', consent: true }), 409, /wstrzymana/);
  refused(await app(pc('cennik'), 'trial', {}), 409, /wyłączona/);
  ok(await admin('PUT', 'boost/settings', { on: true, trialDays: 3, prices: { month: 1499 } }));
  assert.ok(logs.some((l) => /1 miesiąc: 14,99 zł → \*\*19,99 zł\*\*/.test(l)));
  const list = ok(await admin('GET', 'boost/gifts?q=twitch', undefined, ADMIN));
  assert.deepEqual(list.items.map((k) => [k.code, k.used, k.people]), [['TWITCH2027', 2, 3]]);
  const order = webStore.allOrders().find((o) => o.kind === 'boost' && o.status === 'paid');
  assert.equal(ok(await admin('GET', `boost/bought?q=${order.id}`)).items[0].code, order.boost.code, 'a lost code is found by the order');
  // „Start od zera” keeps what people paid for
  assert.ok(Object.keys(webStore.boost().keys).length > 5);
});

test('the prices the app shows before it has asked are the website\'s own', () => {
  const { PLANS, TRIAL_DAYS } = require('../../hammer-boost/src/main/access');
  boost.setSettings({ prices: Object.fromEntries(boost.PLANS.map((p) => [p.id, p.price])) });
  assert.deepEqual(PLANS.map((p) => ({ ...p })), boost.plansJson('pln').map((p) => ({ id: p.id, name: p.name, price: p.price, text: p.text, every: p.every, days: p.days, perMonth: p.perMonth, less: p.less })));
  assert.equal(TRIAL_DAYS, boost.DEFAULTS.trialDays);
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();
test('in a browser: the tab „Hammer Boost” and the page after Stripe, 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.BOOST_SHOTS;
  try {
    const [name, value] = sids[OWNER.id].split('=');
    for (const width of [1366, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: width < 500, locale: 'pl-PL' });
      await context.addCookies([{ name, value, url: base }]);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto(`${base}/admin`);
      await openTab(page, 'boost');
      await page.waitForSelector('#hb-gifts .item');
      assert.equal(await page.inputValue('#hb-month'), '14,99');
      await page.fill('#hb-sub', '12,50');
      await page.click('#hb-settings-save');
      await page.waitForFunction(() => /Zapisane/.test(document.getElementById('toast').textContent));
      assert.equal(boost.settings().prices.sub, 1250);
      await page.fill('#hb-note', `z przeglądarki ${width}`);
      await page.selectOption('#hb-days', '0');
      await page.click('#hb-make');
      const code = await page.textContent('#hb-made .code-big');
      assert.equal(boost.keyOf(code).days, 0);
      await page.waitForSelector(`#hb-gifts .item:has-text("${code}")`);
      const wide = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(wide <= 0, `panel wider than the screen by ${wide} px at ${width}`);
      if (shots) await page.evaluate(() => window.scrollTo(0, 0));
      if (shots) await page.screenshot({ path: `${shots}/panel-${width}.png`, fullPage: true });
      const session = webStore.allOrders().find((o) => o.kind === 'boost' && o.status === 'paid').stripe_id;
      await page.goto(`${base}/boost?payment=return&session_id=${session}`);
      await page.waitForSelector('#boost-pay-code-box:not([hidden])');
      assert.match(await page.textContent('#boost-pay-state'), /Zapłacone/);
      assert.equal(new URL(page.url()).search, '');
      if (shots) await page.screenshot({ path: `${shots}/strona-${width}.png` });
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
    boost.setSettings({ prices: { sub: 999 } });
  }
});
