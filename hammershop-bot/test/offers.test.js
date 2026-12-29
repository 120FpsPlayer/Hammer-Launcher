'use strict';

// „Oferty i subskrypcje” (src/web/offers.js, offerpay.js, offersadmin.js): the owner's offers for real money made in
// /admin → Hammer+, bought from the launcher's Sklep straight on Stripe (one payment or a monthly subscription), every
// paid month credited once per invoice (webhook or the recheck without one), cancel / resume from the launcher and the
// panel, Hammer+ plans bought in the launcher for the Minecraft account, one code field for packs, plans and offers,
// and the packs of młotki edited in the Hammer+ tab. Over real HTTP against a local copy of the website, fake Stripe.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const shop = require('../src/web/shop');
const offers = require('../src/web/offers');
const activity = require('../src/web/activity');
const { createWebServer, recheckOffers } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000041', 'Pomocnik');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Grumm: 'b6f3c1d2e4a54b7c9d8e0f1a2b3c4d5e', Dinnerbone: '61699b2ed3274a019f1e0ea8c3f06bc6', Kiwi: '0f1e2d3c4b5a49788796a5b4c3d2e1f0' };
const DAY = 86_400_000;

let fakes;
let guild;
let site;
const logs = [];
let base;
let ip = 0;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  guild.addMember(ADMIN.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  launcher.setProfileFetch(async (url, { headers }) => {
    const nick = String(headers.authorization).replace('Bearer token-', '');
    return MC[nick] ? { ok: true, status: 200, json: async () => ({ id: MC[nick], name: nick }) } : { ok: false, status: 401, json: async () => ({}) };
  });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: async (id) => (id === OWNER.id ? 'owner' : id === ADMIN.id ? 'admin' : null), log: async (t) => logs.push(t), plus: website.panelPlus,
    featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, ADMIN]) sids[u.id] = await signIn(u);
  webStore.setPlusPlans([{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1400 }, { id: 'px', name: 'Hammer+ na zawsze', days: 0, price: 5000 }]);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
  launcher.setProfileFetch(null);
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function call(method, pathname, { who, body, raw, headers = {}, origin = true } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.9.${Math.floor(++ip / 250)}.${ip % 250}`, ...(who && { cookie: sids[who.id] }), ...(method !== 'GET' && origin && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    ...(raw !== undefined && { body: raw }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a picture or a page
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
const ok = (res) => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const refused = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.match(res.body.error, pattern);
};
const sessionOf = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
const shopOf = (nick, query = '') => call('GET', `/api/launcher/shop${query}`, { headers: sessionOf(nick) });
const checkout = (nick, body) => call('POST', '/api/launcher/shop/checkout', { body: { requestId: crypto.randomUUID(), consent: true, ...body }, headers: sessionOf(nick) });
const promo = (nick, code) => call('POST', '/api/launcher/shop/promo', { body: { code, all: true }, headers: sessionOf(nick) });
const subscription = (nick, id, action) => call('POST', '/api/launcher/shop/subscription', { body: { id, action }, headers: sessionOf(nick) });
const sessionIdOf = (url) => url.split('/').pop();
const until = (nick) => hammerplus.runningUntil(guild.id, MC[nick]);
/** A Stripe webhook, signed like Stripe signs it (STRIPE_WEBHOOK_SECRET = whsec_test in the fakes). */
function webhook(type, object) {
  const raw = JSON.stringify({ id: `evt_${crypto.randomBytes(6).toString('hex')}`, type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', 'whsec_test').update(`${t}.${raw}`).digest('hex');
  return call('POST', '/api/shop/stripe/webhook', { raw, origin: false, headers: { 'stripe-signature': `t=${t},v1=${sig}`, 'content-type': 'application/json' } });
}
const addOffer = async (body) => ok(await call('POST', '/api/admin/offers', { who: OWNER, body })).offer;
/** A small real PNG of w×h (one colour) – enough for the picture checks. */
function png(w, h) {
  const zlib = require('node:zlib');
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x80)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('the owner makes offers in the Hammer+ tab: checked fields, pictures, admins only look', async () => {
  // validation – Polish sentences, nothing saved
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: '', billing: 'once', price: 1000, hammers: 100 } }), 400, /Nazwij ofertę/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'once', price: 10, hammers: 100 } }), 400, /Cena: od 2,00 zł/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'once', price: 1000 } }), 400, /musi coś dawać/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'month', price: 1000, plus: 'days', plusDays: 30 } }), 400, /W subskrypcji Hammer\+ działa przez każdy opłacony miesiąc/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'once', price: 1000, plus: 'month' } }), 400, /tylko w subskrypcji/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'once', price: 1000, things: ['cape/nope'] } }), 400, /nie ma już rzeczy/);
  refused(await call('POST', '/api/admin/offers', { who: OWNER, body: { name: 'X', billing: 'once', price: 1000, hammers: 100, iconPic: '0123456789abcdef.png' } }), 400, /Ikona: wgraj obrazek jeszcze raz/);
  // an admin may look, not change
  refused(await call('POST', '/api/admin/offers', { who: ADMIN, body: { name: 'X', billing: 'once', price: 1000, hammers: 100 } }), 403, /tylko właściciel/);
  assert.equal(ok(await call('GET', '/api/admin/offers', { who: ADMIN })).canEdit, false);
  // pictures: an icon is a square PNG, a banner a wide one
  refused(await call('PUT', '/api/admin/offers/picture?kind=icon', { who: OWNER, raw: png(64, 32), headers: { 'content-type': 'image/png' } }), 400, /kwadrat/);
  refused(await call('PUT', '/api/admin/offers/picture?kind=banner', { who: OWNER, raw: png(600, 500), headers: { 'content-type': 'image/png' } }), 400, /półtora raza szerszy/);
  const icon = ok(await call('PUT', '/api/admin/offers/picture?kind=icon', { who: OWNER, raw: png(64, 64), headers: { 'content-type': 'image/png' } }));
  const banner = ok(await call('PUT', '/api/admin/offers/picture?kind=banner', { who: OWNER, raw: png(900, 300), headers: { 'content-type': 'image/png' } }));
  assert.match(icon.file, offers.PICTURE);
  assert.equal(banner.url, `/api/launcher/offers/${banner.file}`);
  const thing = shop.BUILT_IN.find((e) => e.key.startsWith('cape/')).key;
  const starter = await addOffer({ name: 'Pakiet startowy', line: 'Hammer+ na 30 dni i 1000 młotków', billing: 'once', price: 1999, plus: 'days', plusDays: 30, hammers: 1000, things: [thing], icon: '🎁', iconPic: icon.file, bannerPic: banner.file, colors: ['#123456', '#abcdef'], badge: 'Nowość', featured: true });
  assert.deepEqual([starter.name, starter.price, starter.billing, starter.plus, starter.hammers, starter.things, starter.featured, starter.active], ['Pakiet startowy', 1999, 'once', { days: 30 }, 1000, [thing], true, true]);
  assert.match(starter.gives, /^Hammer\+ na 30 dni \+ 1000 🔨 \+ /);
  const monthly = await addOffer({ name: 'Hammer+ co miesiąc', billing: 'month', price: 999, plus: 'month', hammers: 200, order: 1 });
  // a switch alone changes only the switch
  const off = ok(await call('PUT', `/api/admin/offers/${monthly.id}`, { who: OWNER, body: { featured: true } })).offer;
  assert.equal(off.featured, true);
  assert.equal(off.price, 999);
  // „Tło ikonki” (the owner, 19 December): on by default and kept by other edits; „none” draws the icon bare
  assert.deepEqual([starter.iconBg, monthly.iconBg], [true, true]);
  const bare = ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { ...starter, plus: 'days', plusDays: 30, iconBg: 'none' } })).offer;
  assert.equal(bare.iconBg, false);
  assert.equal(ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { name: 'Pakiet startowy', billing: 'once', price: 1999 } })).offer.iconBg, false, 'an edit without the field keeps it');
  ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { featured: true } }));
  assert.equal(offers.find(starter.id).iconBg, false, 'a switch alone keeps it too');
  // taken off sale and put back: the team's log says so (from the panel's switch alone)
  const said = logs.length;
  ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { active: false } }));
  ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { active: true } }));
  ok(await call('PUT', `/api/admin/offers/${starter.id}`, { who: OWNER, body: { active: true } }));
  assert.deepEqual(logs.slice(said), [`🎁 Oferta **Pakiet startowy** – wycofana ze sprzedaży · <@${OWNER.id}>`, `🎁 Oferta **Pakiet startowy** – w sprzedaży · <@${OWNER.id}>`]);
  // the picture is served to the launcher, publicly
  const pic = await fetch(`${base}/api/launcher/offers/${banner.file}`);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/api/launcher/offers/0123456789abcdef.png`)).status, 404);
  // the launcher sees them, the newest featured ones on the banner
  const { shop: s } = ok(await shopOf('Steve'));
  assert.deepEqual(s.offers.map((o) => [o.name, o.billing, o.text, o.featured]), [['Pakiet startowy', 'once', '19,99 zł', true], ['Hammer+ co miesiąc', 'month', '9,99 zł', true]]);
  assert.equal(s.offers[0].banner, banner.url);
  assert.deepEqual(s.offers.map((o) => o.iconBg), [false, true]);
  // an offer saved before the switch existed keeps its tile
  delete offers.find(monthly.id).iconBg;
  assert.equal(ok(await shopOf('Steve')).shop.offers[1].iconBg, true);
  assert.deepEqual(s.offers[0].things.map((t) => t.key), [thing]);
  assert.deepEqual(s.plans.map((p) => [p.id, p.text]), [['p30', '14,00 zł'], ['px', '50,00 zł']]);
  assert.deepEqual(s.subscriptions, []);
  assert.equal(s.plusUntil, null);
  // Hammer AI reads them too
  const agent = offers.forAgent('pln', { full: true });
  assert.equal(agent.ile_ofert, 2);
  assert.equal(agent.oferty[1].rodzaj, 'subskrypcja co miesiąc');
  assert.ok(logs.some((l) => /🎁 Nowa oferta \*\*Pakiet startowy\*\*/.test(l)));
  assert.equal(activity.areaOf('🎁 Nowa oferta **Pakiet startowy**'), 'offers');
});

test('a one-time offer bought in the launcher: Stripe straight away, everything handed out once, no Discord', async () => {
  const starter = offers.list().find((o) => o.name === 'Pakiet startowy');
  const thing = starter.things[0];
  const r = ok(await checkout('Steve', { offer: starter.id }));
  assert.match(r.url, /checkout\.stripe\.com/);
  const p = fakes.state.lastCheckout;
  assert.equal(p.get('mode'), 'payment');
  assert.equal(p.get('line_items[0][price_data][unit_amount]'), '1999');
  assert.equal(p.get('metadata[kind]'), 'offer');
  assert.equal(p.get('metadata[mc]'), MC.Steve);
  const order = webStore.getOrder(r.order);
  assert.deepEqual([order.kind, order.userId, order.offer.monthly, order.offer.nick], ['offer', `mc:${MC.Steve}`, false, 'Steve']);
  // paid: the launcher asks with ?check=1 (no webhook needed)
  fakes.pay(sessionIdOf(r.url), { customer_details: { email: 'kupujacy@example.com' } });
  const { shop: s } = ok(await shopOf('Steve', '?check=1'));
  assert.equal(s.hammers, 1000);
  assert.ok(s.catalogue.find((e) => e.key === thing).owned);
  const exp = until('Steve');
  assert.ok(exp * 1000 > Date.now() + 29 * DAY && exp * 1000 <= Date.now() + 31 * DAY, String(exp));
  assert.equal(s.plusUntil, exp * 1000);
  // the same payment told again (the webhook after the check) gives nothing more
  await webhook('checkout.session.completed', fakes.state.sessions.get(sessionIdOf(r.url)));
  assert.equal(ok(await shopOf('Steve')).shop.hammers, 1000);
  assert.equal(until('Steve'), exp);
  assert.equal(offers.find(starter.id).sold, 1);
  assert.equal(webStore.getOrder(r.order).delivered, true);
  assert.match(webStore.getOrder(r.order).delivery, /Pakiet startowy – wszystko jest już na koncie Steve/);
  assert.ok(logs.some((l) => /🎁 Oferta \*\*Pakiet startowy\*\* kupiona w launcherze za 19,99 zł \(konto `Steve`\) · dostał: 1000 🔨, Hammer\+ do /.test(l)), logs.join('\n'));
  // the return page on the website says what came
  const back = ok(await call('POST', '/api/shop/hammers/verify', { body: { sessionId: sessionIdOf(r.url) }, origin: false }));
  assert.deepEqual([back.paid, back.kind, back.what, back.nick], [true, 'offer', 'Pakiet startowy', 'Steve']);
});

test('Hammer+ bought in the launcher: a code for the Minecraft account, no Discord account needed', async () => {
  const r = ok(await checkout('Alex', { plan: 'p30' }));
  const order = webStore.getOrder(r.order);
  assert.deepEqual([order.kind, order.userId, order.plus.mc, order.plus.days], ['plus', `mc:${MC.Alex}`, MC.Alex, 30]);
  fakes.pay(sessionIdOf(r.url));
  const { shop: s } = ok(await shopOf('Alex', '?check=1'));
  assert.ok(s.plusUntil > Date.now() + 29 * DAY);
  const paid = webStore.getOrder(r.order);
  assert.equal(paid.status, 'paid');
  assert.ok(paid.plus.grantedAt);
  assert.equal(paid.dm, null); // nobody to DM
  assert.match(paid.delivery, /Hammer Launcher włączy go sam/);
  const record = hammerplus.recent(guild.id, 10).find((c) => c.mc === MC.Alex);
  assert.deepEqual([record.source, record.discordId ?? null], ['launcher', null]);
  // the launcher picks the code up with the account's own Minecraft sign-in
  const got = ok(await call('GET', '/api/launcher/plus', { headers: { 'x-minecraft-token': 'token-Alex' } }));
  assert.ok(got.code?.startsWith('HP1.'), JSON.stringify(got));
  // forever is not sold twice
  ok(await checkout('Alex', { plan: 'px' }));
  hammerplus.grantKnown(guild.id, { mc: MC.Grumm, nick: 'Grumm', days: 0 });
  refused(await checkout('Grumm', { plan: 'p30' }), 409, /ma już Hammer\+ na zawsze/);
  refused(await checkout('Alex', { plan: 'nope' }), 400, /Nie ma już takiego planu/);
});

test('a monthly subscription: each paid invoice is credited once – webhook or recheck – and Hammer+ follows the months', async () => {
  const monthly = offers.list().find((o) => o.billing === 'month');
  const r = ok(await checkout('Notch', { offer: monthly.id }));
  const p = fakes.state.lastCheckout;
  assert.equal(p.get('mode'), 'subscription');
  assert.equal(p.get('line_items[0][price_data][recurring][interval]'), 'month');
  assert.equal(p.get('subscription_data[metadata][order_id]'), r.order);
  assert.equal(p.has('submit_type'), false);
  const sid = sessionIdOf(r.url);
  fakes.pay(sid);
  // Stripe's notices: the checkout's own, then the first invoice (twice – Stripe retries) – credited once
  ok(await webhook('checkout.session.completed', fakes.state.sessions.get(sid)));
  const subId = fakes.state.sessions.get(sid).subscription;
  const first = fakes.state.invoices.find((i) => i.parent.subscription_details.subscription === subId);
  ok(await webhook('invoice.paid', first));
  ok(await webhook('invoice.payment_succeeded', first));
  let sub = offers.subOf(subId);
  assert.deepEqual([sub.payments, sub.paid, sub.lastInvoice, sub.nick], [1, 999, first.id, 'Notch']);
  assert.equal(shop.balanceOf(MC.Notch), 200);
  const periodEnd = first.lines.data[0].period.end * 1000;
  const exp1 = until('Notch');
  assert.ok(exp1 * 1000 >= periodEnd + offers.GRACE_MS && exp1 * 1000 < periodEnd + offers.GRACE_MS + DAY, `${exp1 * 1000} vs ${periodEnd}`);
  const { shop: s } = ok(await shopOf('Notch'));
  assert.deepEqual(s.subscriptions.map((x) => [x.id, x.state, x.payments, x.text]), [[subId, 'active', 1, '9,99 zł']]);
  assert.equal(s.offers.find((o) => o.id === monthly.id).subscribed, true);
  refused(await checkout('Notch', { offer: monthly.id }), 409, /Masz już tę subskrypcję/);
  assert.ok(logs.some((l) => /🔁 Nowa subskrypcja \*\*Hammer\+ co miesiąc\*\* – 9,99 zł \/ miesiąc \(konto `Notch`\)/.test(l)), logs.join('\n'));

  // the second month comes by webhook
  const second = fakes.renew(subId);
  ok(await webhook('invoice.paid', second));
  ok(await webhook('invoice.paid', second));
  sub = offers.subOf(subId);
  assert.equal(sub.payments, 2);
  assert.equal(shop.balanceOf(MC.Notch), 400);
  const exp2 = until('Notch');
  assert.ok(exp2 * 1000 >= second.lines.data[0].period.end * 1000 + offers.GRACE_MS, 'Hammer+ reaches the new month');
  assert.ok(exp2 - exp1 >= 29 * 86_400 && exp2 - exp1 <= 31 * 86_400, `${exp2 - exp1}`);

  // the third month without any webhook: the recheck finds it once the paid month is over
  const third = fakes.renew(subId);
  sub.periodEnd = Date.now() - 60_000; // (the month is over – the bot asks Stripe)
  sub.checkedAt = 0;
  assert.equal(await recheckOffers(), 1);
  assert.equal(await recheckOffers(), 0);
  sub = offers.subOf(subId);
  assert.deepEqual([sub.payments, sub.lastInvoice, sub.paid], [3, third.id, 2997]);
  assert.equal(shop.balanceOf(MC.Notch), 600);
  // …and its webhook coming late changes nothing
  ok(await webhook('invoice.paid', third));
  assert.equal(offers.subOf(subId).payments, 3);
  assert.equal(shop.balanceOf(MC.Notch), 600);
  const ledger = shop.walletRow(MC.Notch).ledger.filter((l) => /Subskrypcja Hammer\+ co miesiąc/.test(l.text));
  assert.equal(ledger.length, 3);

  // a failed card: past_due, nothing credited
  const failed = fakes.renew(subId, { paid: false });
  ok(await webhook('invoice.payment_failed', failed));
  ok(await webhook('customer.subscription.updated', fakes.state.subs.get(subId)));
  assert.equal(offers.subState(offers.subOf(subId)), 'past_due');
  assert.equal(offers.subOf(subId).payments, 3);
  assert.ok(logs.some((l) => /⚠️ Płatność za subskrypcję \*\*Hammer\+ co miesiąc\*\* nie przeszła/.test(l)));
});

test('a subscription keeps other Hammer+ the account bought beside it', async () => {
  const monthly = offers.list().find((o) => o.billing === 'month');
  hammerplus.grantKnown(guild.id, { mc: MC.Jeb, nick: 'Jeb', days: 60 });
  const r = ok(await checkout('Jeb', { offer: monthly.id }));
  fakes.pay(sessionIdOf(r.url));
  ok(await shopOf('Jeb', '?check=1'));
  const subId = fakes.state.sessions.get(sessionIdOf(r.url)).subscription;
  const exp1 = until('Jeb') * 1000;
  // 60 days of the plan + the first month (+ grace)
  assert.ok(exp1 >= Date.now() + 91 * DAY && exp1 <= Date.now() + 94 * DAY, String((exp1 - Date.now()) / DAY));
  const second = fakes.renew(subId);
  ok(await webhook('invoice.paid', second));
  const exp2 = until('Jeb') * 1000;
  // the second month adds a month on top – the plan's 60 days are not eaten
  assert.ok(exp2 - exp1 >= 29 * DAY && exp2 - exp1 <= 31 * DAY, String((exp2 - exp1) / DAY));
});

test('the player cancels and resumes in the launcher; the owner cancels in the panel', async () => {
  const subId = offers.subsOf(MC.Jeb)[0].id;
  refused(await subscription('Steve', subId, 'cancel'), 404, /Nie ma takiej subskrypcji/);
  const cancelled = ok(await subscription('Jeb', subId, 'cancel'));
  assert.equal(cancelled.subscription.state, 'ending');
  assert.equal(fakes.state.subs.get(subId).cancel_at_period_end, true);
  assert.equal(cancelled.shop.subscriptions[0].state, 'ending');
  // Stripe's notice of the same change says nothing more to the team
  const before = logs.length;
  ok(await webhook('customer.subscription.updated', fakes.state.subs.get(subId)));
  assert.equal(logs.slice(before).filter((l) => /anulowana/.test(l)).length, 0);
  const resumed = ok(await subscription('Jeb', subId, 'resume'));
  assert.equal(resumed.subscription.state, 'active');
  assert.equal(fakes.state.subs.get(subId).cancel_at_period_end, false);
  refused(await subscription('Jeb', subId, 'resume'), 409, /nie jest anulowana/);
  assert.ok(logs.some((l) => /🔕 Subskrypcja \*\*Hammer\+ co miesiąc\*\* anulowana w launcherze \(konto `Jeb`\)/.test(l)));
  // the panel lists it and the owner ends it at once
  const panel = ok(await call('GET', '/api/admin/offers', { who: OWNER }));
  assert.ok(panel.subs.some((s) => s.id === subId && s.nick === 'Jeb' && s.state === 'active'));
  assert.equal(panel.stats.running >= 2, true);
  refused(await call('POST', `/api/admin/subscriptions/${subId}/cancel`, { who: ADMIN, body: {} }), 403, /tylko właściciel/);
  const ended = ok(await call('POST', `/api/admin/subscriptions/${subId}/cancel`, { who: OWNER, body: { now: true } }));
  assert.equal(ended.subscription.state, 'ended');
  assert.equal(fakes.state.subs.get(subId).status, 'canceled');
  refused(await subscription('Jeb', subId, 'resume'), 409, /już się skończyła/);
  // a deleted offer keeps its running subscriptions
  const monthly = offers.list().find((o) => o.billing === 'month');
  const notchSub = offers.subsOf(MC.Notch)[0];
  ok(await call('DELETE', `/api/admin/offers/${monthly.id}`, { who: OWNER }));
  assert.ok(offers.subOf(notchSub.id));
  assert.equal(ok(await shopOf('Notch')).shop.subscriptions.length, 1);
});

test('one code field: a promo code prices packs, plans and offers; anything else goes to the item codes', async () => {
  const starter = offers.list().find((o) => o.name === 'Pakiet startowy');
  // a code for everything, with its own percent on the offer
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'WSZYSTKO10', kind: 'promo', percent: 10, plus: true, hammers: true, offers: true, percents: { offers: { [starter.id]: 20 } }, oncePerPerson: false } }));
  const all = ok(await promo('Dinnerbone', 'wszystko10')).promo;
  assert.equal(all.code, 'WSZYSTKO10');
  assert.deepEqual(all.packs.map((p) => [p.id, p.total]), [['p1000', 900], ['p2500', 1980], ['p5000', 3600]]);
  assert.deepEqual(all.plans.map((p) => [p.id, p.total]), [['p30', 1260], ['px', 4500]]);
  assert.deepEqual(all.offers.map((o) => [o.id, o.total, o.percent]), [[starter.id, 1599, 20]]);
  assert.equal(all.label, '−10% do −20%');
  // a packs-only code from before: works on the packs, not on the rest
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'PACZKI5', kind: 'promo', percent: 5, plus: false, hammers: true } }));
  const packs = ok(await promo('Dinnerbone', 'PACZKI5')).promo;
  assert.equal(packs.packs.length, 3);
  assert.deepEqual([packs.plans, packs.offers], [[], []]);
  refused(await checkout('Dinnerbone', { offer: starter.id, promo: 'PACZKI5' }), 409, /nie działa na oferty/);
  // not a promo code at all → 404, the launcher then tries it as an item code
  refused(await promo('Dinnerbone', 'KORONA2026'), 404, /To nie jest kod rabatowy/);
  // the old launchers' call (no `all`) still prices the packs only
  const old = ok(await call('POST', '/api/launcher/shop/promo', { body: { code: 'WSZYSTKO10' }, headers: sessionOf('Dinnerbone') })).promo;
  assert.deepEqual(Object.keys(old).sort(), ['code', 'creator', 'label', 'packs']);
  // checkout with the code: the offer for its own percent, a plan and a pack for the main one
  ok(await checkout('Dinnerbone', { offer: starter.id, promo: 'WSZYSTKO10' }));
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '1599');
  ok(await checkout('Dinnerbone', { plan: 'p30', promo: 'WSZYSTKO10' }));
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '1260');
  ok(await checkout('Dinnerbone', { pack: 'p1000', promo: 'WSZYSTKO10' }));
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '900');
  ok(await checkout('Dinnerbone', { pack: 'p1000' }));
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '1000');
});

test('a one-time code in the launcher: a pack, a plan and an offer cannot each be opened with it and all be paid', async () => {
  const starter = offers.list().find((o) => o.name === 'Pakiet startowy');
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'RAZ50', kind: 'promo', percent: 50, plus: true, hammers: true, offers: true } }));
  const opened = [];
  for (const what of [{ pack: 'p5000' }, { plan: 'p30' }, { offer: starter.id }, { pack: 'p1000' }]) opened.push(ok(await checkout('Dinnerbone', { ...what, promo: 'RAZ50' })));
  assert.deepEqual(opened.map((o) => fakes.state.sessions.get(sessionIdOf(o.url)).status), ['expired', 'expired', 'expired', 'open']);
  assert.deepEqual(opened.map((o) => webStore.getOrder(o.order).status), ['expired', 'expired', 'expired', 'pending']);
  // a code without any limit may stand on two pages at once
  const free = [ok(await checkout('Dinnerbone', { pack: 'p1000', promo: 'WSZYSTKO10' })), ok(await checkout('Dinnerbone', { plan: 'p30', promo: 'WSZYSTKO10' }))];
  assert.deepEqual(free.map((o) => webStore.getOrder(o.order).status), ['pending', 'pending']);
});

test('a payment the site cannot open: its own words as a 409 – never a 5xx, which a launcher shows as „check your internet”', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const key = env.stripeKey;
  const what = [{ pack: 'p1000' }, { plan: 'p30' }, { offer: offers.list().find((o) => o.name === 'Pakiet startowy').id }];
  try {
    env.stripeKey = 'sk_test_zly'; // Stripe says no
    for (const w of what) refused(await checkout('Dinnerbone', w), 409, /Płatności nie są jeszcze poprawnie skonfigurowane/);
    env.stripeKey = '';
    for (const w of what) refused(await checkout('Dinnerbone', w), 409, /Płatności nie są jeszcze uruchomione\. Nic nie zostało pobrane\./);
  } finally {
    env.stripeKey = key;
  }
});

test('a creator code on a subscription: the lower price every month, the creator rewarded for the first payment only', async () => {
  const sub = await addOffer({ name: 'Klub młotków', billing: 'month', price: 2000, hammers: 500 });
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'TWORCA', kind: 'creator', creatorName: 'Twórca', creatorNick: 'Grumm', rewardType: 'fixed', rewardValue: 300, percent: 25, plus: false, offers: true, offerIds: [sub.id] } }));
  const before = shop.balanceOf(MC.Grumm);
  const r = ok(await checkout('Dinnerbone', { offer: sub.id, promo: 'TWORCA' }));
  assert.equal(fakes.state.lastCheckout.get('line_items[0][price_data][unit_amount]'), '1500');
  fakes.pay(sessionIdOf(r.url));
  ok(await shopOf('Dinnerbone', '?check=1'));
  const subId = fakes.state.sessions.get(sessionIdOf(r.url)).subscription;
  assert.equal(shop.balanceOf(MC.Grumm), before + 300);
  ok(await webhook('invoice.paid', fakes.renew(subId)));
  assert.equal(offers.subOf(subId).payments, 2);
  assert.equal(offers.subOf(subId).paid, 3000);
  assert.equal(shop.balanceOf(MC.Grumm), before + 300, 'no reward for a renewal');
  assert.equal(shop.balanceOf(MC.Dinnerbone), 1000);
});

test('the packs of młotki saved from the Hammer+ tab are what the launcher sells', async () => {
  refused(await call('PUT', '/api/admin/shop/packs', { who: ADMIN, body: { packs: [{ hammers: 700, price: 700 }] } }), 403, /tylko właściciel/);
  ok(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [{ hammers: 700, price: 700 }, { hammers: 3000, price: 2500, badge: 'Najlepsza cena' }] } }));
  const { shop: s } = ok(await shopOf('Steve'));
  assert.deepEqual(s.packs.map((p) => [p.id, p.hammers, p.price, p.badge ?? null]), [['p700', 700, 700, null], ['p3000', 3000, 2500, 'Najlepsza cena']]);
  // and the panel's Sklep tab reads the same setting
  assert.deepEqual(ok(await call('GET', '/api/admin/shop', { who: OWNER })).packs.map((p) => p.id), ['p700', 'p3000']);
  ok(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [] } }));
  assert.deepEqual(ok(await shopOf('Steve')).shop.packs.map((p) => p.id), ['p1000', 'p2500', 'p5000']);
});

test('no payment without the box „Chcę dostać zakup od razu…”: the server refuses it, keeps when it was ticked, Stripe says there are no refunds', async () => {
  const consent = require('../src/web/consent');
  const club = await addOffer({ name: 'Klub zgody', billing: 'month', price: 1500, hammers: 300 });
  const NEW = 'Hammer-Launcher/2.0.1 (hammershop.pl)';
  const OLD = 'Hammer-Launcher/1.0.9 (hammershop.pl)';
  const pay = (body, ua) => call('POST', '/api/launcher/shop/checkout', { body: { requestId: crypto.randomUUID(), ...body }, headers: { ...sessionOf('Kiwi'), ...(ua && { 'user-agent': ua }) } });
  // the launcher: a pack, a Hammer+ plan, an offer or a subscription without it → 400, nothing opened at Stripe
  const opened = fakes.state.created;
  for (const body of [{ pack: 'p1000' }, { plan: 'p30' }, { offer: club.id }, { pack: 'p1000', consent: 'true' }, { plan: 'p30', consent: false }, { offer: club.id, consent: 1 }]) refused(await pay(body, NEW), 400, /^Zaznacz zgodę na natychmiastowe dostarczenie, żeby przejść do płatności\.$/);
  refused(await pay({ pack: 'p1000' }), 400, /Zaznacz zgodę/); // no launcher version at all
  refused(await pay({ plan: 'p30' }, OLD), 400, /Zaznacz zgodę/); // plans and offers are new in 2.0.1 – never without it
  refused(await pay({ offer: club.id }, OLD), 400, /Zaznacz zgodę/);
  assert.equal(fakes.state.created, opened, 'nothing was opened at Stripe');
  // a launcher older than 2.0.1 has no box: its pack of młotki still opens – without consentAt
  const old = webStore.getOrder(ok(await pay({ pack: 'p1000' }, OLD)).order);
  assert.deepEqual([old.kind, 'consentAt' in old], ['hammers', false]);
  // ticked: every product opens, the order keeps the moment (never the one the request names), Stripe's page says it
  for (const body of [{ pack: 'p1000' }, { plan: 'p30' }, { offer: club.id }]) {
    const t = Date.now();
    const order = webStore.getOrder(ok(await pay({ ...body, consent: true, consentAt: 1 }, NEW)).order);
    assert.ok(order.consentAt >= t && order.consentAt <= Date.now(), JSON.stringify(order));
    assert.ok(fakes.state.lastCheckout.get('custom_text[submit][message]').startsWith(consent.NOTE), fakes.state.lastCheckout.get('custom_text[submit][message]'));
  }
  assert.equal(fakes.state.lastCheckout.get('mode'), 'subscription');
  // the website's Hammer+ window: the same
  const site = (body) => call('POST', '/api/shop/checkout', { who: OWNER, body: { kind: 'plus', plan: 'p30', nick: 'Kiwi', requestId: crypto.randomUUID(), ...body } });
  const before = fakes.state.created;
  refused(await site({}), 400, /^Zaznacz zgodę na natychmiastowe dostarczenie/);
  refused(await site({ consent: 'on' }), 400, /Zaznacz zgodę/);
  assert.equal(fakes.state.created, before);
  const t = Date.now();
  const order = webStore.getOrder(ok(await site({ consent: true })).order);
  assert.ok(order.consentAt >= t && order.kind === 'plus');
  assert.equal(fakes.state.lastCheckout.get('custom_text[submit][message]'), consent.withNote(require('../src/lib/config').checkout.plusMessage));
  assert.equal(consent.NOTE, 'Produkt cyfrowy dostarczany od razu po płatności – zwrotów nie ma (regulamin §8).');
  // which launcher has the box
  assert.deepEqual(['1.0.9', '1.0.10', '2.0.0', '2.0.1', '2.0.2', '2.1.0', '10.0.0', null, 'x', '2.0'].map(consent.olderThanBox), [true, true, true, false, false, false, false, false, false, false]);
});
