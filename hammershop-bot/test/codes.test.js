'use strict';

// „Kody” on Hammer Launcher's site (src/web/codes.js): promo and creator codes for Hammer+ bought on the website (the
// window's new price, the payment page charges the same, the use counts once it is paid, the limits), and items on a
// code a player types in the launcher (Szafa → „Mam kod”): a cape from a picture, Hammer+ cosmetics and emotes
// without Hammer+ – with how many people, which nicks, Hammer+ only and until when. A creator code can pay its creator
// młotki for every purchase and work on packs of młotki bought in the launcher. Over real HTTP against a local copy of
// the website, with fake Discord, Stripe and Mojang.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const { plain } = require('./helpers/seasonIds');
const shop = require('../src/web/shop');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const BUYER = person('200000000000000031', 'Kupujacy');
const OTHER = person('200000000000000032', 'Drugi');
const CREATOR = person('200000000000000033', 'Tworca');
const FRESH = person('200000000000000034', 'Nowy');
const FAN = person('200000000000000035', 'Widz');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Dinnerbone: '61699b2ed3274a019f1e0ea8c3f06bc6' };
const plusRunning = new Set();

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
  for (const u of [BUYER, OTHER, CREATOR, FRESH, FAN]) guild.addMember(u.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  // X-Minecraft-Token "token-<Nick>" is that account's sign-in at Mojang.
  launcher.setProfileFetch(async (url, { headers }) => {
    const nick = String(headers.authorization).replace('Bearer token-', '');
    return MC[nick] ? { ok: true, status: 200, json: async () => ({ id: MC[nick], name: nick }) } : { ok: false, status: 401, json: async () => ({}) };
  });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: async (t) => logs.push(t), creators: website.panelCreators, plus: { ...website.panelPlus, running: (mc) => plusRunning.has(mc) }, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  webStore.setPlusPlans([{ id: 'p7', name: 'Hammer+ na 7 dni', days: 7, price: 800 }, { id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1500 }, { id: 'pinf', name: 'Hammer+ na zawsze', days: 0, price: 7900 }]);
  for (const u of [OWNER, BUYER, OTHER, CREATOR, FRESH, FAN]) sids[u.id] = await signIn(u);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
  launcher.setProfileFetch(null);
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function call(method, pathname, { who, body, raw, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.9.${Math.floor(++ip / 250)}.${ip % 250}`, ...(who && { cookie: sids[who.id] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && !raw && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
  });
  const buffer = Buffer.from(await res.arrayBuffer());
  let parsed = buffer;
  try {
    parsed = JSON.parse(buffer.toString('utf8'));
  } catch {
    // a picture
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
const quote = (who, code, plan = 'p30') => call('POST', '/api/shop/plus/promo', { who, body: { code, plan } });
const checkout = (who, nick, plan, promo) => call('POST', '/api/shop/checkout', { who, body: { kind: 'plus', consent: true, plan, nick, promo, requestId: crypto.randomUUID() } });
async function pay(who, opened) {
  const id = opened.url.split('/').pop();
  fakes.pay(id);
  return ok(await call('POST', '/api/shop/verify', { who, body: { sessionId: id } }));
}
const promoOf = (code) => call('GET', '/api/admin/codes', { who: OWNER }).then((r) => r.body.promos.find((p) => p.code === code));
const itemOf = (code) => call('GET', '/api/admin/codes', { who: OWNER }).then((r) => r.body.items.find((i) => i.code === code));
const mcToken = (nick) => ({ 'x-minecraft-token': `token-${nick}` });
/** The items without the titles an account earned by itself (src/web/titles.js – its own test). */
const notEarned = (items) => items.filter((i) => !i.earned);
const redeem = (nick, code, headers = {}) => call('POST', '/api/launcher/items/redeem', { body: { code }, headers: { ...mcToken(nick), ...headers } });
const wear = (nick, body) => call('PUT', '/api/launcher/cape', { body, headers: mcToken(nick) });
const capesOf = (...nicks) => call('GET', `/api/launcher/capes?uuids=${nicks.map((n) => MC[n]).join(',')}`).then(ok);

/** A real PNG, w×h, filled with one colour. */
function png(w, h, rgba = [200, 60, 30, 255]) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from(rgba)))]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const upload = (picture, type) => call('PUT', `/api/admin/codes/picture?type=${type}`, { who: OWNER, body: picture, raw: true, headers: { 'content-type': 'image/png' } });

test('a promo code: the window shows the new price, the payment page charges it, the use counts once it is paid', async () => {
  // Made in the panel (the owner): the code is written in capitals, a code is one thing only.
  const made = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'zima10', discountType: 'percent', percent: 10, note: 'Zima' } })).promo;
  assert.deepEqual([made.code, made.kind, made.percent, made.amount, made.oncePerPerson, made.state, made.uses], ['ZIMA10', 'promo', 10, null, true, 'on', 0]);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZIMA10', percent: 10 } }), 409, /już jest/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ab', percent: 10 } }), 400, /od 4 do 24 znaków/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZERO', percent: 0 } }), 400, /od 1 do 90/);
  // Only percentages: a fixed amount in zł is refused, with what to do instead.
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZLOTOWKI', amount: 2 } }), 400, /w procentach.*stałej kwoty w złotych już nie ma/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZLOTOWKI', discountType: 'amount', value: 2 } }), 400, /w procentach/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'DUZO', discountType: 'percent', percent: 95 } }), 400, /od 1 do 90/);
  refused(await call('POST', '/api/admin/codes/promos', { who: BUYER, body: { code: 'MOJKOD', percent: 10 } }), 403, /nie ma dostępu/);

  // The window: lower case is fine, the answer says what is left to pay.
  refused(await call('POST', '/api/shop/plus/promo', { body: { code: 'ZIMA10', plan: 'p30' } }), 401, /zaloguj/i);
  assert.deepEqual(ok(await quote(BUYER, ' zima10 ')), { code: 'ZIMA10', label: '−10%', price: 1500, discount: 150, total: 1350, creator: null });
  refused(await quote(BUYER, 'NIEMA'), 409, /Nie ma takiego kodu/);
  refused(await quote(BUYER, ''), 409, /Wpisz kod/);

  // The payment page charges the price with the code (the fake Stripe answers paid only for that amount).
  const opened = ok(await checkout(BUYER, 'Steve', 'p30', 'zima10'));
  const order = webStore.getOrder(opened.order);
  assert.equal(order.amount, 1350);
  assert.deepEqual(order.promo, { code: 'ZIMA10', discount: 150, kind: 'promo', label: '−10%' });
  assert.equal((await promoOf('ZIMA10')).held, 1, 'an open payment page holds a use');
  assert.equal((await pay(BUYER, opened)).paid, true);
  const after = await promoOf('ZIMA10');
  assert.deepEqual([after.uses, after.held, after.revenue, after.given], [1, 0, 1350, 150]);
  // Paid twice (the webhook and the page): still one use.
  await call('POST', '/api/shop/verify', { who: BUYER, body: { sessionId: opened.url.split('/').pop() } });
  assert.equal((await promoOf('ZIMA10')).uses, 1);

  // Once per person (the default); somebody else may.
  refused(await quote(BUYER, 'ZIMA10'), 409, /już przez Ciebie wykorzystany/);
  refused(await checkout(BUYER, 'Alex', 'p30', 'ZIMA10'), 409, /wykorzystany.*Nic nie zostało pobrane/);
  assert.equal(ok(await quote(OTHER, 'ZIMA10', 'pinf')).total, 7110);
  // A code that is not there stops the payment before Stripe – nothing is charged, no order waits.
  const before = webStore.allOrders().length;
  refused(await checkout(OTHER, 'Alex', 'p30', 'NIEMA'), 409, /Nie ma takiego kodu.*Nic nie zostało pobrane/);
  assert.equal(webStore.allOrders().length, before);
  // Without a code: the plan's own price, as always.
  assert.equal(webStore.getOrder(ok(await checkout(OTHER, 'Alex', 'p30')).order).amount, 1500);
});

test('a code for one use is good for one payment page: the buyer\'s earlier unpaid page is closed, one being paid keeps the code', async () => {
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'POLOWA', percent: 50, maxUses: 1 } }));
  const first = ok(await checkout(OTHER, 'Notch', 'p30', 'POLOWA'));
  // Came back and started again: the price is still shown, the first page can no longer be paid.
  assert.equal(ok(await quote(OTHER, 'POLOWA')).total, 750);
  const second = ok(await checkout(OTHER, 'Notch', 'pinf', 'POLOWA'));
  assert.equal(fakes.state.sessions.get(first.url.split('/').pop()).status, 'expired', 'closed at Stripe');
  assert.deepEqual([webStore.getOrder(first.order).status, webStore.getOrder(second.order).status], ['expired', 'pending']);
  // Two clicks at the same moment: one page, not two.
  const both = await Promise.all([checkout(OTHER, 'Notch', 'p30', 'POLOWA'), checkout(OTHER, 'Notch', 'p7', 'POLOWA')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  refused(both.find((r) => r.status === 409), 409, /Masz już otwartą stronę płatności z tym kodem.*Nic nie zostało pobrane/);
  // Paid on that page, but nobody told the site yet: the next page finds out – the code is used up.
  const last = both.find((r) => r.status === 200).body;
  fakes.pay(last.url.split('/').pop());
  refused(await checkout(OTHER, 'Notch', 'p30', 'POLOWA'), 409, /już przez Ciebie wykorzystany.*Nic nie zostało pobrane/);
  assert.equal(webStore.getOrder(last.order).status, 'paid');
  assert.deepEqual([(await promoOf('POLOWA')).uses, (await promoOf('POLOWA')).held], [1, 0]);
  // A page whose payment is on its way (a bank transfer) can neither be closed nor paid twice.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'PRZELEW', percent: 10 } }));
  const slow = ok(await checkout(OTHER, 'Notch', 'p30', 'PRZELEW'));
  Object.assign(fakes.state.sessions.get(slow.url.split('/').pop()), { status: 'complete', payment_status: 'unpaid' });
  refused(await checkout(OTHER, 'Notch', 'p7', 'PRZELEW'), 409, /Masz już otwartą stronę płatności/);
  assert.equal(webStore.getOrder(slow.order).status, 'pending');
});

test('the limits: uses held by open payment pages, plans, the smallest card payment, first purchase only, a creator and their own code, switched off, deleted', async () => {
  // A creator code: 50% off, one use. It works on everything – a choice of plans sent for it does not count.
  const made = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'NICK', kind: 'creator', percent: '50', maxUses: 1, plans: ['p7'], creatorName: 'NickGra', creatorDiscord: CREATOR.id } })).promo;
  assert.deepEqual([made.kind, made.percent, made.amount, made.maxUses, made.plans, made.creator.name, made.creator.discordId], ['creator', 50, null, 1, [], 'NickGra', CREATOR.id]);
  assert.deepEqual([made.plus, made.hammers, made.offers, made.packs, made.offerIds], [true, true, true, [], []]);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'BEZNAZWY', kind: 'creator', percent: 20 } }), 400, /nazwy twórcy/);
  assert.equal(ok(await quote(OTHER, 'NICK', 'p30')).total, 750, 'a creator code works on every plan');
  // A promo code may still be kept to some plans.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'TYLKO7', percent: 10, plans: ['p7'] } }));
  refused(await quote(OTHER, 'TYLKO7', 'p30'), 409, /tylko na: Hammer\+ na 7 dni/);
  ok(await call('DELETE', '/api/admin/codes/promos/TYLKO7', { who: OWNER }));
  refused(await quote(CREATOR, 'NICK', 'p7'), 409, /Twój kod twórcy/);
  // 8,00 zł − 50% = 4,00 zł; the creator's name is in the answer.
  assert.deepEqual(ok(await quote(OTHER, 'NICK', 'p7')), { code: 'NICK', label: '−50%', price: 800, discount: 400, total: 400, creator: 'NickGra' });
  // The last use waits for OTHER's payment page – nobody else can take it meanwhile.
  const opened = ok(await checkout(OTHER, 'Notch', 'p7', 'NICK'));
  refused(await quote(FRESH, 'NICK', 'p7'), 409, /czekają na płatność innych/);
  assert.equal(ok(await quote(OTHER, 'NICK', 'p7')).total, 400, 'the one who holds it may go on');
  await pay(OTHER, opened);
  refused(await quote(FRESH, 'NICK', 'p7'), 409, /skończył się limit/);
  const row = await promoOf('NICK');
  assert.deepEqual([row.uses, row.state, row.revenue], [1, 'used', 400]);

  // Never below the smallest card payment (2,00 zł in PLN): the window says why.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'PREZENT', percent: 90, oncePerPerson: false } }));
  const small = ok(await quote(FRESH, 'PREZENT', 'p7'));
  assert.deepEqual([small.discount, small.total], [600, 200]);
  assert.match(small.note, /Najmniejsza płatność kartą to 2,00 zł/);

  // First purchase only: BUYER bought Hammer+ before, FRESH never did.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'NOWY5', percent: 20, firstOnly: true } }));
  refused(await quote(BUYER, 'NOWY5', 'p30'), 409, /tylko przy pierwszym zakupie/);
  assert.equal(ok(await quote(FRESH, 'NOWY5', 'p30')).total, 1200);

  // Until a date; switched off; deleted.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'KROTKO', percent: 10, expiresAt: Date.now() + 60_000 } }));
  codes.findPromo('KROTKO').expiresAt = Date.now() - 1;
  refused(await quote(FRESH, 'KROTKO'), 409, /wygasł/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'WCZORAJ', percent: 10, expiresAt: Date.now() - 1000 } }), 400, /w przyszłości/);
  assert.equal(ok(await call('PUT', '/api/admin/codes/promos/PREZENT', { who: OWNER, body: { active: false } })).promo.state, 'off');
  refused(await quote(FRESH, 'PREZENT', 'p7'), 409, /już nie działa/);
  ok(await call('PUT', '/api/admin/codes/promos/prezent', { who: OWNER, body: { active: true } }));
  // Changed: 30% instead of 90% – the code stays the same.
  const changed = ok(await call('PUT', '/api/admin/codes/promos/PREZENT', { who: OWNER, body: { percent: 30, oncePerPerson: false } })).promo;
  assert.deepEqual([changed.code, changed.percent, changed.active], ['PREZENT', 30, true]);
  // A code made back when fixed amounts existed keeps its zł while an edit leaves the discount alone; it still counts.
  ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'STARY2ZL', percent: 10 } }));
  Object.assign(codes.findPromo('STARY2ZL'), { percent: null, amount: 200 });
  const old = ok(await call('PUT', '/api/admin/codes/promos/STARY2ZL', { who: OWNER, body: { maxUses: 5, oncePerPerson: true } })).promo;
  assert.deepEqual([old.percent, old.amount, old.maxUses], [null, 200, 5]);
  assert.deepEqual([ok(await quote(FRESH, 'STARY2ZL', 'p30')).label, ok(await quote(FRESH, 'STARY2ZL', 'p30')).total], ['−2,00 zł', 1300]);
  const now = ok(await call('PUT', '/api/admin/codes/promos/STARY2ZL', { who: OWNER, body: { percent: 15, maxUses: 5 } })).promo;
  assert.deepEqual([now.percent, now.amount], [15, null]);
  ok(await call('DELETE', '/api/admin/codes/promos/STARY2ZL', { who: OWNER }));
  ok(await call('DELETE', '/api/admin/codes/promos/PREZENT', { who: OWNER }));
  refused(await quote(FRESH, 'PREZENT', 'p7'), 409, /Nie ma takiego kodu/);
  refused(await call('DELETE', '/api/admin/codes/promos/PREZENT', { who: OWNER }), 404, /Nie ma takiego kodu/);
});

test('creator / streamer codes: the Discord account picked by nick, the details by DM, the channels, the purchase note without the buyer, the log lines', async () => {
  const named = (id, name, username) => {
    const m = guild.addMember(id);
    m.displayName = name;
    m.user.username = username;
    m.user.globalName = name;
    return m;
  };
  const STAR = named('200000000000000041', 'StreamerPL', 'streamerpl');
  named('200000000000000042', 'Bliźniak', 'blizniak1');
  named('200000000000000043', 'Bliźniak', 'blizniak2');
  named('200000000000000044', 'Zamknięty', 'zamkniety');
  guild.addMember('200000000000000045', [], { bot: true }).user.username = 'streambot';
  const dmsTo = (id) => guild.dms.filter((d) => d.to === id);
  const said = (dm) => JSON.stringify(dm.payload);
  const until = async (check) => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.ok(check());
  };

  // The panel's picker: members of the server by nick – the closest first, never bots – and only for the owner.
  const found = ok(await call('GET', '/api/admin/codes/members?q=stream', { who: OWNER })).members;
  assert.deepEqual(found.map((m) => [m.id, m.name, m.username]), [[STAR.id, 'StreamerPL', 'streamerpl']]);
  assert.deepEqual(ok(await call('GET', '/api/admin/codes/members?q=bli', { who: OWNER })).members.map((m) => m.username).sort(), ['blizniak1', 'blizniak2']);
  assert.deepEqual(ok(await call('GET', '/api/admin/codes/members?q=s', { who: OWNER })).members, [], 'two letters at least');
  refused(await call('GET', '/api/admin/codes/members?q=stream', { who: BUYER }), 403, /nie ma dostępu/);

  // Made with a nick typed by hand: it becomes that member; the bot DMs the code's details; the log line says it all.
  logs.length = 0;
  const made = ok(await call('POST', '/api/admin/codes/promos', {
    who: OWNER,
    body: { code: 'STREAM10', kind: 'creator', discountType: 'percent', percent: 10, maxUses: 50, creatorName: 'StreamerPL', creatorDiscord: '@streamerpl', creatorTiktok: 'https://www.tiktok.com/@StreamerPL', creatorTwitch: 'twitch.tv/streamerpl', creatorKick: '', creatorYoutube: '@StreamerPL' },
  }));
  assert.equal(made.dm, true);
  assert.deepEqual([made.promo.creator.discordId, made.promo.creator.discordName, made.promo.creator.told.ok], [STAR.id, 'StreamerPL', true]);
  assert.deepEqual(made.promo.creator.streams, { tiktok: 'streamerpl', twitch: 'streamerpl', kick: null, youtube: '@StreamerPL' });
  assert.deepEqual(made.promo.creator.links.map((l) => l.platform).sort(), ['tiktok', 'twitch', 'youtube']);
  assert.equal(dmsTo(STAR.id).length, 1);
  const card = said(dmsTo(STAR.id)[0]);
  for (const bit of ['Twój kod twórcy', 'STREAM10', '−10%', '50 zakupów', 'zostało 50', 'hammer-plus?kod=STREAM10', 'każdy plan']) assert.ok(card.includes(bit), `the DM says ${bit}`);
  assert.match(logs.at(-1), /🎬 Kod twórcy \*\*STREAM10\*\* – StreamerPL \(<@200000000000000041>\) · −10% na Hammer\+, młotki i oferty · limit 50 · .*TikTok.*📩 szczegóły wysłane twórcy na priv/, 'a creator code works on everything');

  // A nick that fits nobody, or two people: a 400 that says what to do; a bad channel name: a 400 too.
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'NIKT1', kind: 'creator', percent: 20, creatorName: 'X', creatorDiscord: 'nieistnieje' } }), 400, /Nie ma na serwerze nikogo o nicku „nieistnieje”/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'DWOJE1', kind: 'creator', percent: 20, creatorName: 'X', creatorDiscord: 'Bliźniak' } }), 400, /kilka osób o nicku „Bliźniak”/);
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZLYKANAL', kind: 'creator', percent: 20, creatorName: 'X', creatorTwitch: 'a b c' } }), 400, /Kanał na Twitchu/);
  assert.equal(codes.findPromo('NIKT1') ?? codes.findPromo('DWOJE1') ?? codes.findPromo('ZLYKANAL'), null);

  // Changed terms: the creator hears what changed; switching it off and on again: no DM; „Wyślij detale”: once more.
  logs.length = 0;
  const changed = ok(await call('PUT', '/api/admin/codes/promos/STREAM10', { who: OWNER, body: { kind: 'creator', discountType: 'percent', percent: 15, maxUses: 50, creatorName: 'StreamerPL', creatorDiscord: STAR.id, creatorDiscordName: 'StreamerPL' } }));
  assert.equal(changed.dm, true);
  assert.match(said(dmsTo(STAR.id).at(-1)), /Zmiany w Twoim kodzie twórcy[\s\S]*−15%/);
  assert.deepEqual(changed.promo.creator.streams, { tiktok: 'streamerpl', twitch: 'streamerpl', kick: null, youtube: '@StreamerPL' }, 'the channels stay when the form leaves them out');
  assert.match(logs.at(-1), /🎬 Kod twórcy \*\*STREAM10\*\* zmieniony – .*−15%.*📩/);
  ok(await call('PUT', '/api/admin/codes/promos/STREAM10', { who: OWNER, body: { creatorName: 'StreamerPL Live', creatorDiscord: STAR.id, kind: 'creator', discountType: 'percent', percent: 15, maxUses: 50 } }));
  assert.equal(dmsTo(STAR.id).length, 2, 'a new display name is not news for the creator');
  assert.equal(ok(await call('PUT', '/api/admin/codes/promos/STREAM10', { who: OWNER, body: { active: false } })).dm, null);
  ok(await call('PUT', '/api/admin/codes/promos/STREAM10', { who: OWNER, body: { active: true } }));
  assert.equal(dmsTo(STAR.id).length, 2);
  assert.equal(ok(await call('POST', '/api/admin/codes/promos/stream10/notify', { who: OWNER, body: {} })).dm, true);
  assert.match(said(dmsTo(STAR.id).at(-1)), /Twój kod twórcy – szczegóły/);
  refused(await call('POST', '/api/admin/codes/promos/ZIMA10/notify', { who: OWNER, body: {} }), 400, /nie ma przypisanego konta Discord/);

  // A purchase with the code: the creator gets a short note – which purchase, never who bought; the log knows the buyer.
  logs.length = 0;
  await pay(FAN, ok(await checkout(FAN, 'Jeb', 'p30', 'STREAM10')));
  await until(() => dmsTo(STAR.id).length === 4 && logs.some((l) => l.includes('zakup Hammer+')));
  const note = said(dmsTo(STAR.id).at(-1));
  assert.match(note, /Ktoś kupił Hammer\+ z Twoim kodem[\s\S]*1\.\*\* zakup \(z 50\)[\s\S]*Hammer\+ na 30 dni/);
  assert.ok(!note.includes(FAN.id) && !note.includes('Jeb') && !note.includes('Widz'), 'nothing about the buyer');
  assert.match(logs.find((l) => l.includes('zakup Hammer+')), new RegExp(`🎬 Kod twórcy \\*\\*STREAM10\\*\\* \\(StreamerPL Live <@${STAR.id}>\\) – zakup Hammer\\+ \\(Hammer\\+ na 30 dni\\) za 12,75 zł przez <@${FAN.id}> · to już 1\\. zakup z 50 · 📩 twórca dostał wiadomość`));

  // Closed DMs: the code is made all the same – the answer, the list and the log say the message did not arrive.
  guild.closedDms.add('200000000000000044');
  logs.length = 0;
  const closed = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'ZAMKNIETY', kind: 'creator', percent: 30, creatorName: 'Zamknięty', creatorDiscord: 'zamkniety' } }));
  assert.deepEqual([closed.dm, closed.promo.creator.told.ok], [false, false]);
  assert.match(logs.at(-1), /⚠️ wiadomość do twórcy nie doszła/);
  // Without a Discord account: no DM, nothing said about one.
  const plain = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'BEZDC', kind: 'creator', percent: 30, creatorName: 'Bez Discorda' } }));
  assert.deepEqual([plain.dm, plain.promo.creator.discordId, plain.promo.creator.told], [null, null, null]);
});

test('a creator code pays its creator młotki: how much and on what is set with the code; packs of młotki in the launcher take a code', async () => {
  const m = guild.addMember('200000000000000051');
  m.displayName = 'Nagroda';
  m.user.username = 'nagrodzony';
  m.user.globalName = 'Nagroda';
  const STAR = person('200000000000000051', 'Nagroda');
  sids[STAR.id] = await signIn(STAR);
  const dmsTo = (id) => guild.dms.filter((d) => d.to === id);
  const said = (dm) => JSON.stringify(dm.payload);
  const until = async (check) => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.ok(check());
  };
  const session = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
  const packPromo = (nick, code) => call('POST', '/api/launcher/shop/promo', { body: { code }, headers: session(nick) });
  const packCheckout = (nick, pack, promo) => call('POST', '/api/launcher/shop/checkout', { body: { consent: true, pack, promo, requestId: crypto.randomUUID() }, headers: session(nick) });
  const walletOf = (nick) => call('GET', '/api/launcher/shop?check=1', { headers: session(nick) }).then((r) => ok(r).shop);
  const make = (body) => call('POST', '/api/admin/codes/promos', { who: OWNER, body: { kind: 'creator', percent: 10, creatorName: 'Nagroda', ...body } });
  const change = (code, body) => call('PUT', `/api/admin/codes/promos/${code}`, { who: OWNER, body: { kind: 'creator', percent: 10, creatorName: 'Nagroda', creatorDiscord: STAR.id, ...body } });

  // What the form refuses: młotki need the creator's Minecraft account, a real nick, a sensible number. A creator code
  // has no „what it works on” – it always works on everything, whatever is sent.
  refused(await make({ code: 'BEZKONTA', rewardType: 'fixed', rewardValue: 200 }), 400, /wpisz jego nick z Minecrafta – młotki trafiają na konto Minecraft/);
  refused(await make({ code: 'ZLYNICK', creatorNick: 'NieMaTakiego', rewardType: 'fixed', rewardValue: 200 }), 400, /NieMaTakiego/);
  refused(await make({ code: 'ZERO1', creatorNick: 'Notch', rewardType: 'fixed', rewardValue: 0 }), 400, /od 1 do 100000/);
  refused(await make({ code: 'ZADUZO', creatorNick: 'Notch', rewardType: 'percent', rewardValue: 150 }), 400, /od 1 do 100/);
  refused(await make({ code: 'INACZEJ', creatorNick: 'Notch', rewardType: 'dolary', rewardValue: 5 }), 400, /stałą liczbę za zakup albo procent/);
  // a promo code that works on nothing is refused; a creator code sent the same way works on everything
  refused(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { kind: 'promo', code: 'NANIC', percent: 10, plus: false, hammers: false } }), 400, /Zaznacz, na co działa kod/);
  // an account sent by hand is never believed – only Mojang's answer about the nick counts
  refused(await make({ code: 'PODROBKA', creatorMc: MC.Steve, rewardType: 'fixed', rewardValue: 200 }), 400, /wpisz jego nick z Minecrafta/);
  for (const code of ['BEZKONTA', 'ZLYNICK', 'ZERO1', 'ZADUZO', 'INACZEJ', 'NANIC', 'PODROBKA']) assert.equal(codes.findPromo(code), null);

  // Made: 200 młotków for each purchase. A creator code works on everything – every plan, every pack, every offer –
  // even when the form sends a narrower choice. The nick is spelled as Mojang spells it; the DM and the log line tell
  // the reward.
  logs.length = 0;
  const made = ok(await make({ code: 'mlotki10', maxUses: 20, creatorDiscord: STAR.id, creatorNick: 'notch', rewardType: 'fixed', rewardValue: 200, plus: false, plans: ['p30'], hammers: false, packs: ['p1000', 'p2500', 'p-nie-ma'], offers: false }));
  const p = made.promo;
  assert.deepEqual([p.code, p.plus, p.plans, p.hammers, p.packs, p.offers, p.offerIds, p.reward, p.rewardLabel, p.rewarded], ['MLOTKI10', true, [], true, [], true, [], { type: 'fixed', value: 200 }, '200 🔨 za każdy zakup', 0]);
  assert.deepEqual([p.creator.mc, p.creator.nick, made.dm], [MC.Notch, 'Notch', true]);
  const card = said(dmsTo(STAR.id)[0]);
  for (const bit of ['Twój kod twórcy', 'MLOTKI10', 'Hammer+, młotki i oferty', 'Twoja nagroda', '200 🔨 za każdy zakup', 'Notch', 'Sklep → „Hammer+ i młotki”', 'każdy plan', 'każda paczka', 'każda oferta', 'młotkach i ofertach', 'hammer-plus?kod=MLOTKI10']) assert.ok(card.includes(bit), `the DM says ${bit}: ${card}`);
  assert.match(logs.at(-1), /🎬 Kod twórcy \*\*MLOTKI10\*\* – Nagroda \(<@200000000000000051>\) · −10% na Hammer\+, młotki i oferty · twórca dostaje 200 🔨 za każdy zakup \(konto `Notch`\) · limit 20 · 📩 szczegóły wysłane twórcy na priv/);

  // Hammer+ on the website: the viewer pays less, the creator's wallet grows once – whoever checks the payment again.
  logs.length = 0;
  const opened = ok(await checkout(FAN, 'Jeb', 'p30', 'MLOTKI10'));
  assert.equal(shop.balanceOf(MC.Notch), 0, 'nothing before the payment');
  await pay(FAN, opened);
  await pay(FAN, opened);
  assert.equal(shop.balanceOf(MC.Notch), 200);
  await until(() => dmsTo(STAR.id).length === 2 && logs.some((l) => l.includes('zakup Hammer+')));
  const note = said(dmsTo(STAR.id).at(-1));
  assert.match(note, /Ktoś kupił Hammer\+ z Twoim kodem[\s\S]*\+200 młotków\*\* dla Ciebie – masz ich teraz \*\*200\*\*/);
  assert.ok(!note.includes(FAN.id) && !note.includes('Jeb'), 'nothing about the buyer');
  assert.match(logs.find((l) => l.includes('zakup Hammer+')), /🎬 Kod twórcy \*\*MLOTKI10\*\* .*za 13,50 zł przez <@200000000000000035> · to już 1\. zakup z 20 · 🔨 twórca dostał \*\*200\*\* młotków \(konto `Notch`\) · 📩 twórca dostał wiadomość/);
  // every plan takes it; the creator buys nothing with it – not from their Discord account, not for their Minecraft
  // account
  assert.equal(ok(await quote(OTHER, 'MLOTKI10', 'p7')).total, 720);
  refused(await quote(STAR, 'MLOTKI10'), 409, /To Twój kod twórcy/);
  refused(await checkout(OTHER, 'Notch', 'p30', 'MLOTKI10'), 409, /nie kupisz Hammer\+ dla konta jego twórcy.*Nic nie zostało pobrane/);

  // Packs of młotki in the launcher: the field shows every pack's new price; the payment page charges it; the buyer
  // gets the whole pack and the creator their młotki.
  refused(await call('POST', '/api/launcher/shop/promo', { body: { code: 'MLOTKI10' } }), 401, /Sesja launchera/);
  assert.deepEqual(ok(await packPromo('Alex', ' mlotki10 ')).promo, {
    code: 'MLOTKI10', label: '−10%', creator: 'Nagroda',
    packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent: 10 }, { id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19,80 zł', percent: 10 }, { id: 'p5000', price: 4000, discount: 400, total: 3600, text: '36,00 zł', percent: 10 }],
  });
  refused(await packPromo('Alex', 'NIEMA'), 409, /Nie ma takiego kodu/);
  refused(await packPromo('Alex', ''), 409, /Wpisz kod twórcy albo kod promocyjny/);
  refused(await packPromo('Notch', 'MLOTKI10'), 409, /To Twój kod twórcy/);
  refused(await packPromo('Alex', 'ZIMA10'), 409, /działa na Hammer\+ kupowany na stronie/);
  logs.length = 0;
  const pack = ok(await packCheckout('Alex', 'p1000', 'MLOTKI10'));
  const order = webStore.getOrder(pack.order);
  assert.deepEqual([order.kind, order.amount, order.promo.code, order.promo.discount, order.hammers.amount], ['hammers', 900, 'MLOTKI10', 100, 1000]);
  assert.match(fakes.state.lastCheckout.get('line_items[0][price_data][product_data][description]'), /^Kod MLOTKI10: −10% \(cena bez kodu 10,00 zł\) · Młotki do Sklepu/);
  assert.equal(fakes.state.sessions.get(pack.url.split('/').pop()).amount_total, 900);
  fakes.pay(pack.url.split('/').pop());
  assert.equal((await walletOf('Alex')).hammers, 1000, 'the whole pack, whatever the discount');
  assert.equal((await walletOf('Alex')).hammers, 1000);
  const creator = await walletOf('Notch');
  assert.equal(creator.hammers, 400);
  assert.deepEqual(creator.history.map((l) => [l.d, l.why, l.text]), [[200, 'creator', 'Kod twórcy MLOTKI10'], [200, 'creator', 'Kod twórcy MLOTKI10']]);
  await until(() => dmsTo(STAR.id).length === 3 && logs.some((l) => l.includes('zakup paczki')));
  assert.match(said(dmsTo(STAR.id).at(-1)), /Ktoś kupił młotki z Twoim kodem[\s\S]*2\.\*\* zakup \(z 20\) · paczka \*\*1000 🔨\*\*[\s\S]*\+200 młotków\*\* dla Ciebie – masz ich teraz \*\*400\*\*/);
  assert.match(logs.find((l) => l.includes('zakup paczki')), /zakup paczki 1000 młotków za 9,00 zł przez konto `Alex` · to już 2\. zakup z 20 · 🔨 twórca dostał \*\*200\*\* młotków/);
  // once per account: the same launcher account cannot use it again
  refused(await packPromo('Alex', 'MLOTKI10'), 409, /został już przez Ciebie wykorzystany/);
  let row = await promoOf('MLOTKI10');
  assert.deepEqual([row.uses, row.usesPlus, row.usesHammers, row.rewarded, row.revenue], [2, 1, 1, 400, 2250]);

  // A percentage of what was paid (1 zł = 100 młotków): the creator hears about the new terms.
  const turned = ok(await change('MLOTKI10', { maxUses: 20, creatorNick: 'Notch', rewardType: 'percent', rewardValue: 50, plus: true, plans: ['p30'], hammers: true, packs: ['p1000', 'p2500'] }));
  assert.deepEqual([turned.promo.reward, turned.promo.rewardLabel, turned.dm], [{ type: 'percent', value: 50 }, '50% zapłaconej kwoty w młotkach (10 zł = 500 🔨)', true]);
  assert.match(said(dmsTo(STAR.id).at(-1)), /50% zapłaconej kwoty w młotkach/);
  const second = ok(await packCheckout('Steve', 'p2500', 'MLOTKI10'));
  fakes.pay(second.url.split('/').pop());
  assert.equal((await walletOf('Steve')).hammers, 2500);
  assert.equal(shop.balanceOf(MC.Notch), 400 + 990, 'half of 19,80 zł');
  // Never more than one młotek for a grosz paid – a creator who „buys from themselves” through a friend gains nothing.
  ok(await change('MLOTKI10', { maxUses: 20, creatorNick: 'Notch', rewardType: 'fixed', rewardValue: 5000, plus: true, plans: ['p30'], hammers: true, packs: ['p1000', 'p2500'] }));
  const third = ok(await packCheckout('Jeb', 'p1000', 'MLOTKI10'));
  fakes.pay(third.url.split('/').pop());
  await walletOf('Jeb');
  assert.equal(shop.balanceOf(MC.Notch), 400 + 990 + 900, '9,00 zł paid → 900 at most');
  row = await promoOf('MLOTKI10');
  assert.deepEqual([row.uses, row.usesHammers, row.rewarded], [4, 3, 2290]);
  assert.deepEqual(codes.findPromo('MLOTKI10').uses.map((u) => [u.what, u.reward]), [['plus', 200], ['hammers', 200], ['hammers', 990], ['hammers', 900]]);
  assert.deepEqual([codes.rewardOf({ reward: { type: 'percent', value: 100 } }, 1234), codes.rewardOf({ reward: { type: 'fixed', value: 50 } }, 0), codes.rewardOf({}, 500)], [1234, 0, 0]);

  // The account taken off while a reward is set: refused; with „bez nagrody” it goes, and purchases pay nothing.
  refused(await change('MLOTKI10', { creatorNick: '' }), 400, /wpisz jego nick z Minecrafta/);
  const off = ok(await change('MLOTKI10', { creatorNick: '', rewardType: 'none' })).promo;
  assert.deepEqual([off.reward, off.rewardLabel, off.creator.mc, off.creator.nick, off.hammers, off.packs], [null, null, null, null, true, []]);
  const fourth = ok(await packCheckout('Dinnerbone', 'p1000', 'MLOTKI10'));
  fakes.pay(fourth.url.split('/').pop());
  assert.equal((await walletOf('Dinnerbone')).hammers, 1000);
  assert.equal(shop.balanceOf(MC.Notch), 2290);

  // A plain promo code can work on packs too – and only there: the website's Hammer+ window says where to type it.
  // A reward is a creator code's thing: on a promo code it is left out.
  const packs = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'PACZKA20', percent: 20, plus: false, hammers: true, rewardType: 'fixed', rewardValue: 100 } })).promo;
  assert.deepEqual([packs.kind, packs.plus, packs.hammers, packs.packs, packs.reward], ['promo', false, true, [], null]);
  refused(await quote(OTHER, 'PACZKA20'), 409, /działa na paczki młotków – wpisz go w Hammer Launcherze: Sklep → „Hammer\+ i młotki”/);
  assert.deepEqual(ok(await packPromo('Alex', 'PACZKA20')).promo.packs.map((x) => [x.id, x.total]), [['p1000', 800], ['p2500', 1760], ['p5000', 3200]]);
  // an older code – made before packs took codes – stays a Hammer+ code
  assert.deepEqual([(await promoOf('ZIMA10')).plus, (await promoOf('ZIMA10')).hammers, (await promoOf('ZIMA10')).reward], [true, false, null]);
});

test('a code gives each plan and each pack its own percent: the window, the launcher, both payment pages and the list count every product with its own', async () => {
  const session = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
  const packPromo = (nick, code) => call('POST', '/api/launcher/shop/promo', { body: { code }, headers: session(nick) });
  const packCheckout = (nick, pack, promo) => call('POST', '/api/launcher/shop/checkout', { body: { consent: true, pack, promo, requestId: crypto.randomUUID() }, headers: session(nick) });
  const make = (body) => call('POST', '/api/admin/codes/promos', { who: OWNER, body: { percent: 10, plus: true, hammers: true, oncePerPerson: false, ...body } });
  const change = (code, body) => call('PUT', `/api/admin/codes/promos/${code}`, { who: OWNER, body });
  const stripeLine = () => fakes.state.lastCheckout.get('line_items[0][price_data][product_data][description]');

  // What the form refuses: a product that is not in the price list, a percent that is not 1–90, a list that is none.
  refused(await make({ code: 'ZLYPLAN', percents: { plans: { p999: 20 } } }), 400, /Własny rabat: w cenniku nie ma już planu Hammer\+ „p999” – odśwież stronę/);
  refused(await make({ code: 'ZLAPACZKA', percents: { packs: { p777: 20 } } }), 400, /Własny rabat: nie ma już paczki młotków „p777” – odśwież stronę/);
  refused(await make({ code: 'ZADUZO1', percents: { plans: { pinf: 95 } } }), 400, /Własny rabat \(Hammer\+ na zawsze\): liczba całkowita od 1 do 90 – albo puste pole/);
  refused(await make({ code: 'ULAMEK', percents: { packs: { p1000: 2.5 } } }), 400, /Własny rabat \(paczka 1000 młotków\): liczba całkowita od 1 do 90/);
  refused(await make({ code: 'ZERO2', percents: { plans: { p7: 0 } } }), 400, /Własny rabat \(Hammer\+ na 7 dni\)/);
  refused(await make({ code: 'NIELISTA', percents: 'pinf=25' }), 400, /Własne rabaty produktów/);
  refused(await make({ code: 'NIELISTA', percents: { plans: ['pinf'] } }), 400, /Własne rabaty produktów/);
  for (const code of ['ZLYPLAN', 'ZLAPACZKA', 'ZADUZO1', 'ULAMEK', 'ZERO2', 'NIELISTA']) assert.equal(codes.findPromo(code), null);

  // Made: 10% as the main percent, the forever plan 25%, the smallest pack 5%, the biggest 15% (typed as text – the
  // form's fields); an empty field is no own percent. The list and the log line name every product with what it gets.
  logs.length = 0;
  const made = ok(await make({ code: 'kazdy10', percents: { plans: { pinf: 25, p7: '' }, packs: { p1000: 5, p5000: '15', p2500: null } } })).promo;
  assert.deepEqual([made.code, made.percent, made.percents, made.label, made.mixed], ['KAZDY10', 10, { plans: { pinf: 25 }, packs: { p1000: 5, p5000: 15 } }, '−5% do −25%', true]);
  assert.deepEqual(made.discounts.map((d) => [d.what, d.id, d.name, d.label, d.own]), [
    ['plus', 'p7', 'Hammer+ na 7 dni', '−10%', false], ['plus', 'p30', 'Hammer+ na 30 dni', '−10%', false], ['plus', 'pinf', 'Hammer+ na zawsze', '−25%', true],
    ['hammers', 'p1000', 'paczka 1000', '−5%', true], ['hammers', 'p2500', 'paczka 2500', '−10%', false], ['hammers', 'p5000', 'paczka 5000', '−15%', true],
  ]);
  assert.deepEqual(codes.findPromo('KAZDY10').percents, { plans: { pinf: 25 }, packs: { p1000: 5, p5000: 15 } });
  assert.equal(logs.at(-1), `🏷️ Kod promocyjny **KAZDY10**: −5% do −25% na Hammer+ i młotki (Hammer+ na 7 dni −10%, Hammer+ na 30 dni −10%, Hammer+ na zawsze −25%, paczka 1000 −5%, paczka 2500 −10%, paczka 5000 −15%) · <@${OWNER.id}>`);

  // The website's window: each plan with its own percent – the label says the plan's, not the code's.
  assert.deepEqual(ok(await quote(OTHER, 'kazdy10', 'p30')), { code: 'KAZDY10', label: '−10%', price: 1500, discount: 150, total: 1350, creator: null });
  assert.deepEqual(ok(await quote(OTHER, 'KAZDY10', 'pinf')), { code: 'KAZDY10', label: '−25%', price: 7900, discount: 1975, total: 5925, creator: null });
  assert.deepEqual([ok(await quote(OTHER, 'KAZDY10', 'p7')).label, ok(await quote(OTHER, 'KAZDY10', 'p7')).total], ['−10%', 720]);
  // The payment page of Hammer+ charges the plan's own percent (the fake Stripe holds the amount), and says it.
  const forever = ok(await checkout(OTHER, 'Alex', 'pinf', 'KAZDY10'));
  const plusOrder = webStore.getOrder(forever.order);
  assert.deepEqual([plusOrder.amount, plusOrder.promo], [5925, { code: 'KAZDY10', discount: 1975, kind: 'promo', label: '−25%' }]);
  assert.equal(fakes.state.sessions.get(forever.url.split('/').pop()).amount_total, 5925);
  assert.match(stripeLine(), /^Kod KAZDY10: −25% \(cena bez kodu 79,00 zł\)/);
  assert.equal(webStore.getOrder(ok(await checkout(OTHER, 'Alex', 'p30', 'KAZDY10')).order).amount, 1350, 'a plan without its own percent: the main one');

  // The launcher: every pack with its own percent; the code's label is the range. The launcher's own check of the
  // answer (hammer-launcher/src/main/hammers.js) keeps every pack and the label as they are.
  const answer = ok(await packPromo('Dinnerbone', 'kazdy10')).promo;
  assert.deepEqual(answer, {
    code: 'KAZDY10', label: '−5% do −15%', creator: null,
    packs: [
      { id: 'p1000', price: 1000, discount: 50, total: 950, text: '9,50 zł', percent: 5 },
      { id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19,80 zł', percent: 10 },
      { id: 'p5000', price: 4000, discount: 600, total: 3400, text: '34,00 zł', percent: 15 },
    ],
  });
  const launcherHammers = require('node:path').join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'hammers.js');
  if (require('node:fs').existsSync(launcherHammers)) {
    const kept = require(launcherHammers).cleanPromo(answer);
    assert.deepEqual([kept.code, kept.label, kept.packs.map((x) => [x.id, x.price, x.discount, x.total, x.text])], ['KAZDY10', '−5% do −15%', [['p1000', 1000, 50, 950, '9,50 zł'], ['p2500', 2200, 220, 1980, '19,80 zł'], ['p5000', 4000, 600, 3400, '34,00 zł']]]);
  }
  // The payment page of a pack charges the pack's own percent; the buyer still gets the whole pack.
  const big = ok(await packCheckout('Dinnerbone', 'p5000', 'KAZDY10'));
  const packOrder = webStore.getOrder(big.order);
  assert.deepEqual([packOrder.amount, packOrder.promo, packOrder.hammers.amount], [3400, { code: 'KAZDY10', discount: 600, kind: 'promo', label: '−15%' }, 5000]);
  assert.equal(fakes.state.sessions.get(big.url.split('/').pop()).amount_total, 3400);
  assert.match(stripeLine(), /^Kod KAZDY10: −15% \(cena bez kodu 40,00 zł\) · Młotki do Sklepu/);
  const before = shop.balanceOf(MC.Dinnerbone);
  fakes.pay(big.url.split('/').pop());
  ok(await call('GET', '/api/launcher/shop?check=1', { headers: session('Dinnerbone') }));
  assert.equal(shop.balanceOf(MC.Dinnerbone), before + 5000);
  const used = (await promoOf('KAZDY10'));
  assert.deepEqual([used.uses, used.usesHammers, used.revenue, used.given], [1, 1, 3400, 600]);
  assert.equal(webStore.getOrder(ok(await packCheckout('Dinnerbone', 'p2500', 'KAZDY10')).order).amount, 1980, 'a pack without its own percent: the main one');

  // The smallest card payment still holds: 90% off the 7-day plan would leave 0,80 zł – 2,00 zł stays to pay.
  const floor = ok(await change('KAZDY10', { percents: { plans: { pinf: 25, p7: 90 } } })).promo;
  assert.deepEqual([floor.percents, floor.label], [{ plans: { p7: 90, pinf: 25 }, packs: { p1000: 5, p5000: 15 } }, '−5% do −90%']);
  const least = ok(await quote(OTHER, 'KAZDY10', 'p7'));
  assert.deepEqual([least.label, least.discount, least.total], ['−90%', 600, 200]);
  assert.match(least.note, /Najmniejsza płatność kartą to 2,00 zł/);

  // An own percent lives only on a product the code works on. Limited to two plans and one pack: the others lose
  // theirs (nothing was sent about percents – what the code had is kept where it still counts).
  const narrowed = ok(await change('KAZDY10', { plans: ['p30', 'pinf'], packs: ['p1000'] })).promo;
  assert.deepEqual([narrowed.plans, narrowed.packs, narrowed.percents, narrowed.label], [['p30', 'pinf'], ['p1000'], { plans: { pinf: 25 }, packs: { p1000: 5 } }, '−5% do −25%']);
  assert.deepEqual(narrowed.discounts.map((d) => `${d.name} ${d.label}`), ['Hammer+ na 30 dni −10%', 'Hammer+ na zawsze −25%', 'paczka 1000 −5%']);
  refused(await quote(OTHER, 'KAZDY10', 'p7'), 409, /działa tylko na: Hammer\+ na 30 dni, Hammer\+ na zawsze/);
  assert.deepEqual([ok(await packPromo('Steve', 'KAZDY10')).promo.label, ok(await packPromo('Steve', 'KAZDY10')).promo.packs.map((x) => [x.id, x.total])], ['−5%', [['p1000', 950]]]);
  // a percent sent for a plan the code does not work on is not kept; the packs' percents – not sent – stay
  const outside = ok(await change('KAZDY10', { plans: ['p30', 'pinf'], packs: ['p1000'], percents: { plans: { p7: 50, p30: 30 } } })).promo;
  assert.deepEqual(outside.percents, { plans: { p30: 30 }, packs: { p1000: 5 } });
  assert.equal(ok(await quote(OTHER, 'KAZDY10', 'pinf')).label, '−10%', 'the forever plan was left out of the list – it has the main percent again');
  // packs switched off: their percents go with them; null clears every own percent – the code is plain 10% again
  assert.deepEqual(ok(await change('KAZDY10', { plans: [], hammers: false })).promo.percents, { plans: { p30: 30 }, packs: {} });
  const plain = ok(await change('KAZDY10', { plans: [], hammers: true, packs: [], percents: null })).promo;
  assert.deepEqual([plain.percents, plain.label, plain.mixed], [{ plans: {}, packs: {} }, '−10%', false]);
  assert.deepEqual(ok(await packPromo('Steve', 'KAZDY10')).promo.packs.map((x) => [x.id, x.total, x.percent]), [['p1000', 900, 10], ['p2500', 1980, 10], ['p5000', 3600, 10]]);
  assert.equal(ok(await packPromo('Steve', 'KAZDY10')).promo.label, '−10%');
  // every product with the same own percent is no range either
  assert.equal(ok(await change('KAZDY10', { plans: [], packs: [], percents: { plans: { p7: 30, p30: 30, pinf: 30 }, packs: { p1000: 30, p2500: 30, p5000: 30 } } })).promo.label, '−30%');
  ok(await change('KAZDY10', { plans: [], packs: [], percents: null }));

  // Codes made before this have no own percents: they count as they always did, in the list too.
  delete codes.findPromo('ZIMA10').percents;
  const row = await promoOf('ZIMA10');
  assert.deepEqual([row.percent, row.percents, row.label, row.mixed], [10, { plans: {}, packs: {} }, '−10%', false]);
  assert.deepEqual(ok(await quote(OTHER, 'ZIMA10', 'pinf')), { code: 'ZIMA10', label: '−10%', price: 7900, discount: 790, total: 7110, creator: null });
  // …and an old fixed amount stays a fixed amount, except on a product that got its own percent.
  ok(await make({ code: 'STARE3ZL', hammers: false }));
  Object.assign(codes.findPromo('STARE3ZL'), { percent: null, amount: 300 });
  delete codes.findPromo('STARE3ZL').percents;
  assert.deepEqual([(await promoOf('STARE3ZL')).label, ok(await quote(OTHER, 'STARE3ZL', 'pinf')).label, ok(await quote(OTHER, 'STARE3ZL', 'pinf')).total], ['−3,00 zł', '−3,00 zł', 7600]);
  const both = ok(await change('STARE3ZL', { percents: { plans: { pinf: 25 } } })).promo;
  assert.deepEqual([both.percent, both.amount, both.percents.plans, both.label], [null, 300, { pinf: 25 }, '−3,00 zł albo −25%']);
  assert.deepEqual([ok(await quote(OTHER, 'STARE3ZL', 'p30')).label, ok(await quote(OTHER, 'STARE3ZL', 'p30')).total, ok(await quote(OTHER, 'STARE3ZL', 'pinf')).label, ok(await quote(OTHER, 'STARE3ZL', 'pinf')).total], ['−3,00 zł', 1200, '−25%', 5925]);
  ok(await call('DELETE', '/api/admin/codes/promos/STARE3ZL', { who: OWNER }));

  // The rules themselves, without the website: the label of one product and of the whole code.
  const sample = { percent: 10, amount: null, plus: true, plans: [], hammers: true, packs: ['p1000'], percents: { plans: { pinf: 25 }, packs: { p1000: 5, p5000: 50 } } };
  assert.deepEqual([codes.percentOf(sample, 'plus', 'p30'), codes.percentOf(sample, 'plus', 'pinf'), codes.percentOf(sample, 'hammers', 'p1000'), codes.ownPercent(sample, 'hammers', 'p2500')], [10, 25, 5, null]);
  assert.deepEqual([codes.promoLabel(sample, 'pln', { what: 'plus', id: 'pinf' }), codes.promoLabel(sample, 'pln', { what: 'hammers', id: 'p2500' }), codes.promoLabel(sample, 'pln')], ['−25%', '−10%', '−5% do −25%']);
  assert.equal(codes.discountList(sample, 'pln'), 'Hammer+ na 7 dni −10%, Hammer+ na 30 dni −10%, Hammer+ na zawsze −25%, paczka 1000 −5%');
  assert.equal(codes.discountList({ ...sample, percents: undefined }, 'pln'), '');
  assert.deepEqual([codes.spanLabel([]), codes.spanLabel([{ percent: 10, label: '−10%' }, { percent: 10, label: '−10%' }])], ['', '−10%']);
});

test('a creator code with own percents: the details by DM list each product, a changed percent is news for the creator, the reward counts what was paid', async () => {
  const m = guild.addMember('200000000000000061');
  m.displayName = 'Procenty';
  m.user.username = 'procenty';
  m.user.globalName = 'Procenty';
  const STAR = { id: '200000000000000061' };
  const dmsTo = (id) => guild.dms.filter((d) => d.to === id);
  const said = (dm) => JSON.stringify(dm.payload);
  const until = async (check) => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.ok(check());
  };
  const session = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
  const fields = { kind: 'creator', percent: 20, creatorName: 'Procenty', creatorDiscord: STAR.id, creatorNick: 'Notch', rewardType: 'percent', rewardValue: 50, plus: true, plans: [], hammers: true, packs: [], oncePerPerson: false };
  const own = { plans: { p7: 50 }, packs: { p1000: 5 } };

  logs.length = 0;
  const made = ok(await call('POST', '/api/admin/codes/promos', { who: OWNER, body: { code: 'WIDZ20', ...fields, percents: own } }));
  assert.deepEqual([made.dm, made.promo.percents, made.promo.label], [true, own, '−5% do −50%']);
  const card = said(dmsTo(STAR.id)[0]);
  for (const bit of [
    'Twój kod twórcy', 'WIDZ20', '**Rabat:** −5% do −50% na Hammer+, młotki i oferty – każdy produkt ma swój, lista niżej',
    '**Hammer+ (na stronie):** Hammer+ na 7 dni −50%, Hammer+ na 30 dni −20%, Hammer+ na zawsze −20%',
    '**Paczki młotków (w launcherze):** 1000 🔨 −5%, 2500 🔨 −20%, 5000 🔨 −20%',
  ]) assert.ok(card.includes(bit), `the DM says ${bit}: ${card}`);
  assert.match(logs.at(-1), /🎬 Kod twórcy \*\*WIDZ20\*\* – Procenty \(<@200000000000000061>\) · −5% do −50% na Hammer\+, młotki i oferty \(Hammer\+ na 7 dni −50%, Hammer\+ na 30 dni −20%, Hammer\+ na zawsze −20%, paczka 1000 −5%, paczka 2500 −20%, paczka 5000 −20%\) · twórca dostaje 50% zapłaconej kwoty/);

  // Saved again with nothing changed: no DM. One product's percent changed: the creator hears it, with the new list.
  assert.equal(ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields, percents: own } })).dm, null);
  assert.equal(dmsTo(STAR.id).length, 1);
  logs.length = 0;
  const changed = ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields, percents: { plans: { p7: 50 }, packs: { p1000: 5, p2500: 15 } } } }));
  assert.equal(changed.dm, true);
  assert.match(said(dmsTo(STAR.id).at(-1)), /Zmiany w Twoim kodzie twórcy[\s\S]*1000 🔨 −5%, 2500 🔨 −15%, 5000 🔨 −20%/);
  assert.match(logs.at(-1), /🎬 Kod twórcy \*\*WIDZ20\*\* zmieniony – .*paczka 2500 −15%.*📩/);
  // Only the packs differ: the plans' line says what every plan gets.
  ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields, percents: { plans: {}, packs: { p1000: 5 } } } }));
  assert.ok(said(dmsTo(STAR.id).at(-1)).includes('**Hammer+ (na stronie):** każdy plan −20%'), said(dmsTo(STAR.id).at(-1)));
  ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields, percents: own } }));
  const sent = dmsTo(STAR.id).length;

  // A code from before the own percents, saved again as it is: nothing changed for its creator – no DM.
  delete codes.findPromo('WIDZ20').percents;
  codes.findPromo('WIDZ20').percent = 20;
  assert.equal(ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields } })).dm, null);
  assert.deepEqual(codes.findPromo('WIDZ20').percents, { plans: {}, packs: {} });
  ok(await call('POST', '/api/admin/codes/promos/WIDZ20/notify', { who: OWNER, body: {} }));
  const same = said(dmsTo(STAR.id).at(-1));
  for (const bit of ['**Rabat:** −20% na Hammer+, młotki i oferty\\n', '**Hammer+ (na stronie):** każdy plan\\n', '**Paczki młotków (w launcherze):** każda paczka\\n']) assert.ok(same.includes(bit), `as before: ${bit}: ${same}`);
  ok(await call('PUT', '/api/admin/codes/promos/WIDZ20', { who: OWNER, body: { ...fields, percents: own } }));
  assert.equal(dmsTo(STAR.id).length, sent + 2, 'the details asked for again, then the own percents back');

  // The creator's młotki are a part of what was really paid: the smallest pack with its own 5% → 9,50 zł → 475 młotków;
  // the 7-day Hammer+ with its own 50% → 4,00 zł → 200 młotków.
  const wallet = shop.balanceOf(MC.Notch);
  logs.length = 0;
  const pack = ok(await call('POST', '/api/launcher/shop/checkout', { body: { consent: true, pack: 'p1000', promo: 'WIDZ20', requestId: crypto.randomUUID() }, headers: session('Steve') }));
  assert.deepEqual([webStore.getOrder(pack.order).amount, webStore.getOrder(pack.order).promo.label], [950, '−5%']);
  fakes.pay(pack.url.split('/').pop());
  ok(await call('GET', '/api/launcher/shop?check=1', { headers: session('Steve') }));
  assert.equal(shop.balanceOf(MC.Notch), wallet + 475);
  await until(() => logs.some((l) => l.includes('zakup paczki')));
  const plus = ok(await checkout(OTHER, 'Jeb', 'p7', 'WIDZ20'));
  assert.deepEqual([webStore.getOrder(plus.order).amount, webStore.getOrder(plus.order).promo.label], [400, '−50%']);
  await pay(OTHER, plus);
  assert.equal(shop.balanceOf(MC.Notch), wallet + 475 + 200);
  assert.deepEqual(codes.findPromo('WIDZ20').uses.map((u) => [u.what, u.amount, u.discount, u.reward]), [['hammers', 950, 50, 475], ['plus', 400, 400, 200]]);
  await until(() => logs.some((l) => l.includes('zakup Hammer+')));
  assert.match(logs.find((l) => l.includes('zakup paczki')), /zakup paczki 1000 młotków za 9,50 zł przez konto `Steve` · to już 1\. zakup · 🔨 twórca dostał \*\*475\*\* młotków/);
});

test('a cape from a picture on a code: the picture is checked, the code has its limits, the launcher lists it, others see it, it can be taken back', async () => {
  // Pictures: a cape is 2:1, a skin 64×64 – anything else is said plainly.
  refused(await upload(png(64, 64), 'cape'), 400, /układ 2:1.*64×64/);
  refused(await upload(png(128, 64), 'skin'), 400, /64×64/);
  refused(await upload(Buffer.from('nie obrazek'), 'cape'), 400, /nie jest obrazek PNG/);
  refused(await upload(png(64, 32), 'hat'), 400, /peleryny albo skina/);
  const picture = png(128, 64);
  const staged = ok(await upload(picture, 'cape'));
  assert.deepEqual([staged.width, staged.height, typeof staged.upload], [128, 64, 'string']);
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'TEST2026', name: 'Peleryna', type: 'cape', picture: 'zly-token' } }), 400, /Wybierz obrazek jeszcze raz/);
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'ZIMA10', name: 'Peleryna', type: 'cape', picture: staged.upload } }), 409, /już jest/);
  const item = ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'test2026', name: 'Peleryna Zima 2026', description: 'Z obrazka', type: 'cape', picture: staged.upload, og: true, maxPeople: 2 } })).item;
  assert.deepEqual([item.code, item.type, item.og, item.maxPeople, item.owners, item.size], ['TEST2026', 'cape', true, 2, 0, '128×64']);
  assert.match(item.picture, /^\/api\/launcher\/items\/[0-9a-f]{16}\.png$/);

  // The picture: public, cached for good (a new picture gets a new address).
  const file = await call('GET', item.picture);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.match(file.headers.get('cache-control'), /immutable/);
  assert.ok(file.body.equals(picture));
  assert.equal((await call('GET', '/api/launcher/items/0000000000000000.png')).status, 404);

  // The launcher: the Minecraft sign-in says whose; a promo code there is pointed back to the website.
  refused(await call('POST', '/api/launcher/items/redeem', { body: { code: 'TEST2026' } }), 401, /Zaloguj się kontem Minecraft/);
  refused(await redeem('Steve', 'ZIMA10'), 404, /To kod promocyjny – wpisz go na stronie/);
  refused(await redeem('Steve', 'NIEMA'), 404, /Nie ma takiego kodu/);
  const got = ok(await redeem('Steve', 'test2026'));
  assert.equal(got.already, false);
  assert.deepEqual([got.item.name, got.item.og, got.item.n, got.item.total, got.item.until], ['Peleryna Zima 2026', true, 1, 2, null]);
  assert.match(got.item.cape, /^item\/[0-9a-f]{16}$/);
  assert.equal(got.item.picture, item.picture);
  assert.deepEqual(got.unlocked.capes, [got.item.cape]);
  assert.equal(ok(await redeem('Steve', 'TEST2026')).already, true, 'typed again – nothing changes, no piece is used');
  assert.equal(ok(await redeem('Alex', 'TEST2026')).item.n, 2);
  refused(await redeem('Notch', 'TEST2026'), 410, /Wszystkie sztuki są już rozdane \(2 z 2\)/);
  assert.equal(notEarned(ok(await call('GET', '/api/launcher/items', { headers: mcToken('Steve') })).items).length, 1);
  assert.deepEqual(notEarned(ok(await call('GET', '/api/launcher/items', { headers: mcToken('Notch') })).items), []);

  // Worn without Hammer+: older Hammer Clients see the Hammer cape, newer ones the picture.
  const cape = got.item.cape;
  assert.equal(ok(await wear('Steve', { cape })).cape, cape);
  refused(await wear('Notch', { cape }), 403, /dostaje się kodem/);
  refused(await wear('Steve', { cape: 'item/0123456789abcdef' }), 410, /już nie ma/);
  let seen = await capesOf('Steve', 'Notch');
  assert.deepEqual(seen.capes, { [MC.Steve]: 'hammer' });
  assert.deepEqual(seen.looks, { [MC.Steve]: { cape } });

  // A new picture: a new address; the cape Steve wears follows it.
  const next = ok(await upload(png(64, 32, [20, 90, 220, 255]), 'cape'));
  const changed = ok(await call('PUT', `/api/admin/codes/items/${item.id}`, { who: OWNER, body: { picture: next.upload } })).item;
  assert.notEqual(changed.picture, item.picture);
  assert.equal((await call('GET', item.picture)).status, 404, 'the old file is gone');
  seen = await capesOf('Steve');
  assert.deepEqual(seen.looks[MC.Steve], { cape: `item/${changed.picture.slice(-20, -4)}` });
  refused(await call('PUT', `/api/admin/codes/items/${item.id}`, { who: OWNER, body: { maxPeople: 1 } }), 400, /Ma go już 2 osób/);

  // Taken back from Steve: nobody sees it on him any more; Notch can get the free piece.
  const back = ok(await call('DELETE', `/api/admin/codes/items/${item.id}/owners/${MC.Steve}`, { who: OWNER })).item;
  assert.equal(back.owners, 1);
  assert.deepEqual((await capesOf('Steve')).capes, {});
  assert.equal(ok(await redeem('Notch', 'TEST2026')).item.n, 3, 'a number is never given twice – Alex keeps #2, Steve\'s #1 stays used');
  refused(await wear('Steve', { cape }), 403, /dostaje się kodem/);
});

test('who may get an item: only some nicks, Hammer+ only, until a date, for some days – and a switched-off code', async () => {
  const staged = ok(await upload(png(64, 32), 'cape'));
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'DLAJEBA', name: 'Tylko dla Jeba', type: 'cape', picture: staged.upload, nicks: 'jeb, Dinnerbone' } }));
  refused(await redeem('Alex', 'DLAJEBA'), 403, /innego konta Minecraft/);
  assert.equal(ok(await redeem('Jeb', 'DLAJEBA')).item.name, 'Tylko dla Jeba');

  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'PLUSOWY', name: 'Korona', type: 'cosmetic', slot: 'hat', ref: 'crown', plusOnly: true } }));
  refused(await redeem('Alex', 'PLUSOWY'), 403, /tylko dla graczy z Hammer\+/);
  plusRunning.add(MC.Alex);
  assert.equal(ok(await redeem('Alex', 'PLUSOWY')).item.ref, 'crown');
  plusRunning.delete(MC.Alex);

  // For 3 days from redeeming; the code itself works until a date.
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'NA3DNI', name: 'Emotka na próbę', type: 'emote', emote: 'dance', days: 3, expiresAt: Date.now() + 3600_000 } }));
  const trial = ok(await redeem('Alex', 'NA3DNI')).item;
  assert.ok(Math.abs(trial.until - (Date.now() + 3 * 86_400_000)) < 60_000);
  codes.itemByCode('NA3DNI').expiresAt = Date.now() - 1;
  refused(await redeem('Dinnerbone', 'NA3DNI'), 410, /Ten kod działał do/);
  assert.equal(ok(await redeem('Alex', 'NA3DNI')).already, true, 'whoever has it keeps it');
  // Its days are over: it is gone from the account (and may be redeemed again only while the code works).
  codes.itemByCode('NA3DNI').owners[0].until = Date.now() - 1;
  assert.deepEqual(ok(await call('GET', '/api/launcher/items', { headers: mcToken('Alex') })).unlocked.emotes, []);

  const off = ok(await call('PUT', `/api/admin/codes/items/${codes.itemByCode('DLAJEBA').id}`, { who: OWNER, body: { active: false } })).item;
  assert.equal(off.state, 'off');
  refused(await redeem('Dinnerbone', 'DLAJEBA'), 410, /już nie działa/);
  // The panel's checks.
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'ZLYDODATEK', name: 'X', type: 'cosmetic', slot: 'hat', ref: 'nieznany' } }), 400, /Wybierz rzecz, którą kod ma dawać/);
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'BEZNAZWY2', type: 'emote', emote: 'dance' } }), 400, /Nazwij przedmiot/);
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'ZLENICKI', name: 'X', type: 'emote', emote: 'dance', nicks: 'a b' } }), 400, /nicki Minecraft/);
  // A typo in the shop's window: the item code is pointed to the launcher.
  refused(await quote(FRESH, 'DLAJEBA'), 409, /To kod na przedmiot.*Mam kod/);
});

test('cosmetics and emotes on a code are worn without Hammer+ – only those, and only while they are held', async () => {
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'SKRZYDLA', name: 'Skrzydła anioła', type: 'cosmetic', slot: 'wings', ref: 'angel' } }));
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'TANIEC', name: 'Taniec', type: 'emote', emote: 'dance' } }));
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'ZLOTA', name: 'Złota peleryna', type: 'cosmetic', slot: 'cape', ref: 'gold' } }));
  // an item skin on a code is a cosmetic of its slot, like the wings
  ok(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'LUKOGNIA', name: 'Ognisty łuk', type: 'cosmetic', slot: 'bow', ref: 'bow_fire' } }));
  refused(await call('POST', '/api/admin/codes/items', { who: OWNER, body: { code: 'ZLYLUK', name: 'X', type: 'cosmetic', slot: 'bow', ref: 'sword_fire' } }), 400, /Wybierz rzecz, którą kod ma dawać/);
  for (const code of ['SKRZYDLA', 'TANIEC', 'ZLOTA', 'LUKOGNIA']) ok(await redeem('Dinnerbone', code));
  const mine = ok(await call('GET', '/api/launcher/items', { headers: mcToken('Dinnerbone') }));
  delete mine.unlocked.title; // (the earned ones – test/titles.test.js)
  assert.deepEqual(mine.unlocked, { capes: ['gold'], wings: ['angel'], halo: [], hat: [], pet: [], trail: [], emotes: ['dance'], skies: [], sword: [], pickaxe: [], bow: ['bow_fire'], shield: [], axe: [], trident: [], entrance: [], walk: [], pose: [], spray: [], shirt: [], pants: [], shoes: [], hands: [], neck: [], face: [], back: [], aura: [] });
  assert.equal(mine.items.find((i) => i.code === 'LUKOGNIA')?.slot ?? mine.items.find((i) => i.ref === 'bow_fire').slot, 'bow');

  // Worn: the wings and the gold cape it holds; a hat it does not hold is refused.
  const worn = ok(await wear('Dinnerbone', { cape: 'gold', cosmetics: { wings: 'angel', halo: false, hat: null, pet: null, bow: 'bow_fire' } }));
  assert.deepEqual([worn.cape, worn.cosmetics.wings, worn.cosmetics.bow], ['gold', 'angel', 'bow_fire']);
  refused(await wear('Dinnerbone', { cape: 'gold', cosmetics: { wings: 'angel', bow: 'bow_ice' } }), 403, /„Lodowy” jest w Hammer\+.*albo kup to w Sklepie/);
  refused(await wear('Dinnerbone', { cape: 'gold', cosmetics: { wings: 'angel', hat: 'crown' } }), 403, /„Korona” jest w Hammer\+/);
  refused(await wear('Dinnerbone', { cape: 'royal' }), 403, /„Królewska” jest w Hammer\+/);
  // a thing Hammer+ never lends – a title: the Sklep only
  refused(await wear('Dinnerbone', { cape: 'gold', cosmetics: { title: 'title_legend' } }), 403, /„Legenda” to tytuł – tytuły kupuje się w Sklepie/);
  let seen = await capesOf('Dinnerbone');
  assert.deepEqual([seen.capes[MC.Dinnerbone], seen.looks[MC.Dinnerbone].wings, seen.looks[MC.Dinnerbone].bow], ['gold', 'angel', 'bow_fire']);

  // Emotes: the one it holds; another one needs Hammer+ or the Sklep.
  const { session } = sessions.issue({ mc: MC.Dinnerbone, name: 'Dinnerbone' });
  const emote = (id) => call('POST', '/api/launcher/emote', { body: { emote: id }, headers: { 'x-hammer-session': session } });
  ok(await emote('dance'));
  await new Promise((r) => setTimeout(r, launcher.EMOTE_GAP_MS + 50));
  refused(await emote('wave'), 403, /„Machanie” jest w Hammer\+/);

  // The items go (deleted in the panel): nobody sees the wings or the cape on that account any more.
  for (const code of ['SKRZYDLA', 'ZLOTA', 'LUKOGNIA']) ok(await call('DELETE', `/api/admin/codes/items/${codes.itemByCode(code).id}`, { who: OWNER }));
  seen = await capesOf('Dinnerbone');
  assert.deepEqual(seen, { capes: {} });
  // A Hammer+ account renewing its code does not stretch what was worn through codes.
  assert.equal(webStore.wornThroughCodes(MC.Dinnerbone).look, true);
});

test('everything the launcher has can be on a code: titles (also the ones to earn), entrances, graffiti, clothes, item skins, capes, emotes – never the owner’s own title', async () => {
  const make = (code, slot, ref, more = {}) => call('POST', '/api/admin/codes/items', { who: OWNER, body: { code, name: `Z kodu ${code}`, type: 'cosmetic', slot, ref, ...more } });
  // one of every kind there is: the panel takes it, the launcher gets it with its place, Hammer Client may use it
  const kinds = Object.keys(codes.UNLOCKS);
  assert.ok(['title', 'entrance', 'spray', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'shield', 'axe', 'trident', 'pet', 'trail'].every((kind) => kinds.includes(kind)));
  for (const kind of kinds) {
    const ref = plain(kind, codes.UNLOCKS[kind]).at(-1); // (the seasons' things stand after it – no code gives one)
    const { item } = ok(await make(`RZECZ-${kind.toUpperCase()}`, kind, ref));
    assert.deepEqual([item.typeName, item.refName.startsWith(`${codes.SLOT_NAMES[kind]}: `)], [codes.SLOT_NAMES[kind], true], kind);
    const got = codes.redeem(item.code, { mc: MC.Dinnerbone, name: 'Dinnerbone' });
    const sent = codes.publicItem(got.item, got.owner);
    assert.deepEqual([sent.type, sent.slot, sent.ref], ['cosmetic', kind, ref]);
    assert.ok(codes.unlocked(MC.Dinnerbone)[kind === 'cape' ? 'capes' : kind].includes(ref), `${kind} is usable without Hammer+`);
    ok(await call('DELETE', `/api/admin/codes/items/${item.id}`, { who: OWNER }));
  }
  // a title that is only earned may be given; the owner's own one never
  const og = ok(await make('RANGAOG', 'title', 'title_og', { og: true, maxPeople: 5 })).item;
  assert.equal(og.refName, 'Tytuł nad nickiem: OG');
  refused(await make('RANGACEO', 'title', 'title_ceo'), 400, /Wybierz rzecz, którą kod ma dawać/);
  // the thing behind a code can be changed for another one, also for an emote; a picture stays a picture
  const emote = ok(await call('PUT', `/api/admin/codes/items/${og.id}`, { who: OWNER, body: { type: 'emote', emote: 'dance' } })).item;
  assert.deepEqual([emote.type, emote.ref, emote.emote, emote.typeName, emote.code, emote.og], ['emote', null, 'dance', 'Emotka', 'RANGAOG', true]);
  const back = ok(await call('PUT', `/api/admin/codes/items/${og.id}`, { who: OWNER, body: { type: 'cosmetic', slot: 'entrance', ref: 'entrance_portal' } })).item;
  assert.deepEqual([back.ref, back.emote], [{ slot: 'entrance', id: 'entrance_portal' }, null]);
  assert.equal(codes.updateItem(og.id, { type: 'cape', slot: 'title', ref: 'title_legend' }).type, 'cosmetic', 'never into a cape from a picture');

  // A launcher that does not know titles yet: told to update, nothing is taken – the newer one gets it.
  const older = await redeem('Steve', 'RANGAOG', { 'user-agent': 'Hammer-Launcher/2.0.5 (hammerclient.com)' });
  refused(older, 409, /„Z kodu RANGAOG” działa od Hammer Launchera 2\.0\.6 – zaktualizuj launcher.*Kod nie został zużyty/);
  assert.equal(codes.findItem(og.id).owners.length, 0);
  const got = ok(await redeem('Steve', 'RANGAOG', { 'user-agent': 'Hammer-Launcher/2.0.6 (hammerclient.com)' }));
  assert.deepEqual([got.item.slot, got.item.ref, got.item.n, got.unlocked.title.includes('title_legend')], ['title', 'title_legend', 1, true]);
  // an old thing still works in an old launcher
  const crown = ok(await make('STARAKORONA', 'hat', 'crown')).item;
  ok(await redeem('Steve', 'STARAKORONA', { 'user-agent': 'Hammer-Launcher/2.0.5 (hammerclient.com)' }));
  for (const id of [og.id, crown.id]) ok(await call('DELETE', `/api/admin/codes/items/${id}`, { who: OWNER }));
});

test('the panel lists the codes with what they did; only the owner touches the money', async () => {
  const list = ok(await call('GET', '/api/admin/codes', { who: OWNER }));
  assert.deepEqual(Object.keys(list).sort(), ['canGift', 'canPromo', 'currency', 'giftPrizes', 'gifts', 'items', 'looks', 'maxReward', 'minimum', 'offers', 'packs', 'plans', 'promos', 'site', 'support']);
  assert.equal(list.canPromo, true);
  assert.deepEqual(list.offers, [], 'the offers a code can work on (none made here)');
  assert.equal(list.minimum, 200);
  const zima = list.promos.find((p) => p.code === 'ZIMA10');
  assert.equal(zima.createdBy.id, OWNER.id);
  const cape = list.items.find((i) => i.code === 'TEST2026');
  assert.deepEqual(cape.recent.map((o) => o.nick), ['Notch', 'Alex']);
  assert.equal(cape.state, 'gone');
  refused(await call('GET', '/api/admin/codes', { who: BUYER }), 403, /nie ma dostępu/);
  // Saved with the rest of the site's data and read back after a restart.
  webStore.flush();
  webStore.load();
  assert.equal(codes.findPromo('ZIMA10').uses.length, 1);
  assert.equal(codes.itemByCode('TEST2026').owners.length, 2);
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
const fs = require('node:fs');
const path = require('node:path');
const PHOTO = path.join(__dirname, '..', 'web', 'public', 'assets', 'hammershop-games.jpg'); // a real 1024×1024 JPEG

/** A PNG written here (zlib, no filters): { w, h, depth, color, palette?, row(y) → the row's bytes }. */
function makePng({ w, h, depth, color, palette, row }) {
  const zlib = require('node:zlib');
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = depth; ihdr[9] = color;
  const rows = Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), row(y)]));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// A ready 1024×512 cape texture that is tiny as a file (4 colours, 2 bits a pixel) but several hundred KB once a
// browser writes it again as RGBA – the panel must send the file itself.
let seed = 7;
const READY_SMALL = makePng({ w: 1024, h: 512, depth: 2, color: 3, palette: [20, 12, 6, 255, 196, 0, 120, 40, 10, 250, 240, 200], row: () => Buffer.from(Array.from({ length: 256 }, () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24)) });
// …and one that is over 256 KB either way (noise) – it goes at a smaller size with the same layout.
const READY_NOISE = makePng({ w: 1024, h: 512, depth: 8, color: 6, row: () => { const b = require('node:crypto').randomBytes(4096); for (let i = 3; i < b.length; i += 4) b[i] = 255; return b; } });

test('in a real browser at 1366 and 390 px: the „Kody” tab makes a code and a cape from a photo; the Hammer+ window takes a creator link', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.97.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#kody`);
      await page.locator('#promo-list .code-item').first().waitFor();
      if (w > 1000) assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.tabs button')].map((b) => b.offsetTop)).size), 1, `all the tabs on one line (${await page.evaluate(() => { const t = document.querySelector('.tabs'); return [...t.children].reduce((s, b) => s + b.getBoundingClientRect().width, 0) + ' / ' + t.clientWidth; })})`);

      // A creator code through the form: „Losuj” makes it from the creator's name.
      await page.locator('.ann-kind', { hasText: 'Kod twórcy' }).click();
      assert.equal(await page.locator('#promo-creator').isVisible(), true);
      await page.locator('#promo-save').click();
      assert.match(await page.locator('#promo-error').textContent(), /od 4 do 24 znaków/);
      await page.locator('#promo-creator-name').fill(`Tworca ${w}`);
      await page.locator('#promo-random').click();
      assert.equal(await page.locator('#promo-code').inputValue(), `TWORCA${w}`);
      await page.locator('#promo-value').fill('25');
      assert.equal(await page.locator('#promo-unit').count(), 0, 'no zł / % choice – always a percentage');
      // A creator code works on everything: the three kinds ticked and fixed, no product to pick – only the „%” fields.
      assert.match(await page.locator('#promo-all-note').textContent(), /Kod twórcy działa na wszystko.*Każdy plan Hammer\+, każdą paczkę młotków i każdą ofertę/);
      assert.match(await page.locator('#promo-scope-title').textContent(), /na wszystko/);
      for (const id of ['promo-on-plus', 'promo-on-hammers', 'promo-on-offers']) assert.deepEqual([id, await page.locator(`#${id}`).isChecked(), await page.locator(`#${id}`).isDisabled()], [id, true, true]);
      assert.deepEqual([await page.locator('#promo-packs-box').isVisible(), await page.locator('#promo-offers-box').isVisible(), await page.locator('#promo-plans input[type="checkbox"]').first().isVisible(), await page.locator('#promo-scope .scope-pick').first().isVisible()], [true, true, false, false]);
      // The creator's Discord account: typed by nick, picked from the server's members; their channels.
      await page.locator('#promo-creator-search').fill('nie ma');
      await page.locator('#promo-creator-results .creator-empty').waitFor();
      await page.locator('#promo-creator-search').fill('Streamer');
      await page.locator('#promo-creator-results .creator-hit', { hasText: 'StreamerPL' }).click();
      assert.deepEqual([await page.locator('#promo-creator-chosen').isVisible(), await page.locator('#promo-creator-chosen-user').textContent()], [true, '@streamerpl']);
      await page.locator('#promo-creator-tiktok').fill('@tworca.pl');
      await page.locator('#promo-creator-kick').fill('https://kick.com/Tworca_PL');
      // Młotki for the creator: without a Minecraft nick the form says where they would go; then the live example of one
      // purchase – on every plan and every pack.
      await page.locator('#promo-reward-type').selectOption('fixed');
      await page.locator('#promo-reward-value').fill('150');
      await page.locator('#promo-save').click();
      assert.match(await page.locator('#promo-error').textContent(), /wpisz jego nick z Minecrafta/);
      await page.locator('#promo-creator-nick').fill('steve');
      assert.equal(await page.locator('#promo-error').isVisible(), false, 'the complaint goes once the form is corrected');
      const example = await page.locator('#promo-example').textContent();
      assert.match(example, /Hammer\+ na 30 dni.*11,25\s?zł zamiast 15,00\s?zł.*twórca dostaje 150/);
      assert.match(example, /Paczka 1000 młotków.*7,50\s?zł zamiast 10,00\s?zł.*twórca dostaje 150/);
      // Every plan and every pack has a small „%” field of its own percent: empty = the main percent (it shows as the
      // placeholder); a creator code works on all of them, so every field takes a number.
      const own = (box, id) => page.locator(`#promo-${box} .code-own-input[data-own="${id}"]`);
      assert.deepEqual([await page.locator('#promo-plans .code-own-input').count(), await page.locator('#promo-packs .code-own-input').count()], [3, 3]);
      assert.match(await page.locator('#promo-own-hint').textContent(), /Puste pole = rabat z góry\. Wpisz inny procent tylko dla tego produktu\./);
      assert.deepEqual(await page.locator('#promo-scope .code-own-input').evaluateAll((all) => all.map((i) => `${i.dataset.own} ${i.placeholder} ${i.disabled ? 'off' : 'on'}`)), ['p7 25 on', 'p30 25 on', 'pinf 25 on', 'p1000 25 on', 'p2500 25 on', 'p5000 25 on']);
      await own('plans', 'p30').fill('40');
      await own('packs', 'p1000').fill('95');
      await page.locator('#promo-save').click();
      assert.match(await page.locator('#promo-error').textContent(), /Własny rabat \(1000 młotków\): liczba całkowita od 1 do 90 – albo puste pole, wtedy działa rabat z góry\./);
      assert.equal(codes.findPromo(`TWORCA${w}`), null, 'nothing was sent');
      await own('packs', 'p1000').fill('10');
      assert.equal(await page.locator('#promo-error').isVisible(), false);
      const withOwn = await page.locator('#promo-example').textContent();
      assert.match(withOwn, /Hammer\+ na 30 dni −40%: kupujący płaci 9,00\s?zł zamiast 15,00\s?zł, twórca dostaje 150/);
      assert.match(withOwn, /Paczka 1000 młotków −10%: kupujący płaci 9,00\s?zł zamiast 10,00\s?zł, twórca dostaje 150/);
      assert.equal(await page.locator('#promo-scope .code-product.own').count(), 2, 'a product with its own percent is lit');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await page.locator('#promo-creator').screenshot({ path: `${shots}/kody-tworca-${w}.png` });
      if (shots) {
        // (the sticky top bar would be stitched over a tall element's picture)
        await page.evaluate(() => document.querySelector('.top')?.style.setProperty('position', 'static'));
        await page.locator('#promo-form').screenshot({ path: `${shots}/kody-rabat-${w}.png` });
        await page.evaluate(() => document.querySelector('.top')?.style.removeProperty('position'));
      }
      const sent = guild.dms.length;
      await page.locator('#promo-save').click();
      await page.locator('#promo-list .code-big', { hasText: `TWORCA${w}` }).waitFor();
      const creatorCode = codes.findPromo(`TWORCA${w}`);
      assert.deepEqual([creatorCode.percent, creatorCode.creator.discordId, creatorCode.creator.streams.tiktok, creatorCode.creator.streams.kick], [25, '200000000000000041', 'tworca.pl', 'tworca_pl']);
      assert.deepEqual([creatorCode.reward, creatorCode.creator.mc, creatorCode.creator.nick, creatorCode.plus, creatorCode.plans, creatorCode.hammers, creatorCode.packs, creatorCode.offers, creatorCode.offerIds], [{ type: 'fixed', value: 150 }, MC.Steve, 'Steve', true, [], true, [], true, []]);
      assert.deepEqual(creatorCode.percents, { plans: { p30: 40 }, packs: { p1000: 10 } });
      assert.equal(guild.dms.length, sent + 1, 'the creator got the details by DM');
      const listed = page.locator('#promo-list .code-item', { hasText: `TWORCA${w}` });
      await listed.locator('.code-told.ok').waitFor();
      assert.deepEqual(await listed.locator('.code-creator-links a').allTextContents(), ['Kick', 'TikTok']);
      assert.match(await listed.locator('.code-reward').textContent(), /Twórca dostaje: 150 🔨 za każdy zakup.*Steve/);
      // The list: the range on the pill, each product with its percent under it.
      assert.equal(await listed.locator('.pill.gold').first().textContent(), '−10% do −40%');
      assert.deepEqual(await listed.locator('.code-percent').allTextContents(), ['Hammer+ na 7 dni −25%', 'Hammer+ na 30 dni −40%', 'Hammer+ na zawsze −25%', 'paczka 1000 −10%', 'paczka 2500 −25%', 'paczka 5000 −25%']);
      // „Edytuj” brings the reward, the scope and the own percents back into the form.
      await listed.getByRole('button', { name: /Edytuj/ }).click();
      assert.deepEqual([await page.locator('#promo-reward-type').inputValue(), await page.locator('#promo-reward-value').inputValue(), await page.locator('#promo-creator-nick').inputValue(), await page.locator('#promo-on-hammers').isChecked(), await page.locator('#promo-on-hammers').isDisabled(), await page.locator('#promo-all-note').isVisible()], ['fixed', '150', 'Steve', true, true, true]);
      assert.deepEqual([await page.locator('#promo-value').inputValue(), await own('plans', 'p30').inputValue(), await own('packs', 'p1000').inputValue(), await own('plans', 'pinf').inputValue(), await own('plans', 'pinf').isDisabled(), await own('plans', 'p30').getAttribute('placeholder')], ['25', '40', '10', '', false, '25']);
      await page.locator('#promo-cancel').click();
      // a promo code again: its usual start (Hammer+ only), the kinds can be picked again
      assert.deepEqual([await page.locator('#promo-on-hammers').isChecked(), await page.locator('#promo-on-hammers').isDisabled(), await page.locator('#promo-all-note').isVisible(), await page.locator('#promo-packs-box').isVisible()], [false, false, false, false]);
      assert.deepEqual(await page.locator('#promo-scope .code-own-input').evaluateAll((all) => all.map((i) => i.value + (i.disabled ? ' off' : ''))), ['', '', '', '', '', ''], 'the form starts empty again');
      if (shots) await listed.screenshot({ path: `${shots}/kody-tworca-lista-${w}.png` });

      // The owner's wish: one code on everything – 10%, the forever plan 25%, the middle pack 5%. Nothing is ticked
      // (every plan, every pack), so every „%” field takes a number.
      await page.locator('#promo-code').fill(`proc${w}`);
      await page.locator('#promo-value').fill('10');
      await page.locator('#promo-on-hammers').check();
      assert.deepEqual(await page.locator('#promo-scope .code-own-input').evaluateAll((all) => all.map((i) => `${i.placeholder} ${i.disabled ? 'off' : 'on'}`)), Array(6).fill('10 on'));
      await own('plans', 'pinf').fill('25');
      await own('packs', 'p2500').fill('5');
      assert.deepEqual((await page.locator('#promo-example div').allTextContents()).map((t) => t.replace(/\u00a0/g, ' ')), [
        'Hammer+ na 7 dni −10%: kupujący płaci 7,20 zł zamiast 8,00 zł', 'Hammer+ na 30 dni −10%: kupujący płaci 13,50 zł zamiast 15,00 zł', 'Hammer+ na zawsze −25%: kupujący płaci 59,25 zł zamiast 79,00 zł',
        'Paczka 1000 młotków −10%: kupujący płaci 9,00 zł zamiast 10,00 zł', 'Paczka 2500 młotków −5%: kupujący płaci 20,90 zł zamiast 22,00 zł', 'Paczka 5000 młotków −10%: kupujący płaci 36,00 zł zamiast 40,00 zł',
      ]);
      // the main percent changed → the placeholders and the example follow, the own ones stay
      await page.locator('#promo-value').fill('20');
      assert.deepEqual([await own('plans', 'p7').getAttribute('placeholder'), await own('plans', 'pinf').inputValue()], ['20', '25']);
      assert.match(await page.locator('#promo-example').textContent(), /Hammer\+ na 7 dni −20%: kupujący płaci 6,40\s?zł.*Hammer\+ na zawsze −25%: kupujący płaci 59,25\s?zł/);
      await page.locator('#promo-value').fill('10');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      assert.deepEqual(await page.locator('#promo-scope .code-product').evaluateAll((rows) => rows.filter((r) => r.scrollWidth > r.clientWidth + 1 || r.getBoundingClientRect().right > window.innerWidth).length), 0, 'no row of a product is cut off');
      if (shots) {
        // (the note about the code made a moment ago would cover the fields in the picture)
        await page.evaluate(() => { document.getElementById('toast').hidden = true; document.querySelector('.top')?.style.setProperty('position', 'static'); });
        await page.locator('#promo-scope').screenshot({ path: `${shots}/kody-procenty-pola-${w}.png` });
        await page.locator('#promo-form').screenshot({ path: `${shots}/kody-procenty-${w}.png` });
        await page.evaluate(() => document.querySelector('.top')?.style.removeProperty('position'));
      }
      await page.locator('#promo-save').click();
      const mixedCode = page.locator('#promo-list .code-item', { hasText: `PROC${w}` });
      await mixedCode.waitFor();
      assert.deepEqual([codes.findPromo(`PROC${w}`).percent, codes.findPromo(`PROC${w}`).percents, codes.findPromo(`PROC${w}`).plans, codes.findPromo(`PROC${w}`).packs], [10, { plans: { pinf: 25 }, packs: { p2500: 5 } }, [], []]);
      assert.equal(await mixedCode.locator('.pill.gold').first().textContent(), '−5% do −25%');
      assert.deepEqual(await mixedCode.locator('.code-percent').allTextContents(), ['Hammer+ na 7 dni −10%', 'Hammer+ na 30 dni −10%', 'Hammer+ na zawsze −25%', 'paczka 1000 −10%', 'paczka 2500 −5%', 'paczka 5000 −10%']);
      assert.deepEqual(await mixedCode.locator('.code-percent.own').allTextContents(), ['Hammer+ na zawsze −25%', 'paczka 2500 −5%']);
      assert.equal(await mixedCode.evaluate((item) => [...item.querySelectorAll('.code-percent')].every((c) => c.getBoundingClientRect().right <= item.getBoundingClientRect().right + 1 && c.scrollWidth <= c.clientWidth + 1)), true, 'the percents fit in the card');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await mixedCode.screenshot({ path: `${shots}/kody-procenty-lista-${w}.png` });
      // „Edytuj”: the own percents are back; an emptied field takes the product back to the main percent.
      await mixedCode.getByRole('button', { name: /Edytuj/ }).click();
      assert.deepEqual(await page.locator('#promo-scope .code-own-input').evaluateAll((all) => all.map((i) => `${i.dataset.own}=${i.value}`)), ['p7=', 'p30=', 'pinf=25', 'p1000=', 'p2500=5', 'p5000=']);
      await own('packs', 'p2500').fill('');
      await own('plans', 'p7').fill('50');
      await page.locator('#promo-save').click();
      await page.waitForFunction((code) => !document.getElementById('promo-cancel') || document.getElementById('promo-form-title').textContent.indexOf(code) === -1, `PROC${w}`);
      await page.locator('#promo-list .code-item', { hasText: `PROC${w}` }).locator('.code-percent', { hasText: 'Hammer+ na 7 dni −50%' }).waitFor();
      assert.deepEqual(codes.findPromo(`PROC${w}`).percents, { plans: { p7: 50, pinf: 25 }, packs: {} });

      // A cape from a photo: the panel makes the texture, shows it, sends it; the item is on the list with its picture.
      await page.locator('.ann-kind', { hasText: 'Peleryna z obrazka' }).click();
      await page.locator('#item-name').fill(`Peleryna ${w}`);
      await page.locator('#item-code').fill(`foto${w}`);
      assert.equal(await page.locator('#item-code').inputValue(), `FOTO${w}`, 'written in capitals while typing');
      await page.locator('#item-file').setInputFiles(PHOTO);
      await page.waitForFunction(() => (!document.getElementById('item-texture').hidden && document.getElementById('item-texture').naturalWidth > 0) || !document.getElementById('item-error').hidden);
      assert.equal(await page.locator('#item-error').isVisible(), false, await page.locator('#item-error').textContent());
      await page.waitForFunction(() => !document.getElementById('item-save').disabled);
      assert.equal(await page.evaluate(() => document.getElementById('item-texture').naturalWidth / document.getElementById('item-texture').naturalHeight), 2, 'a 2:1 cape texture');
      await page.locator('#item-og').check();
      await page.locator('#item-max').fill('50');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await page.screenshot({ path: `${shots}/kody-formularz-${w}.png`, fullPage: true });
      await page.locator('#item-save').click();
      await page.locator('#item-list .title', { hasText: `Peleryna ${w}` }).waitFor();
      const made = codes.itemByCode(`FOTO${w}`);
      assert.deepEqual([made.type, made.og, made.maxPeople, made.picture.width], ['cape', true, 50, 256]);
      // A ready cape texture („To już gotowa tekstura”): sent as the very file when the browser would write it bigger
      // than 256 KB; one too detailed either way goes at a smaller size – it is never refused.
      for (const [name, buffer, check] of [
        ['Gotowa', READY_SMALL, (item) => assert.deepEqual([item.picture.width, item.picture.hash], [1024, require('node:crypto').createHash('sha256').update(READY_SMALL).digest('hex').slice(0, 16)], 'the file as it is')],
        ['Szum', READY_NOISE, (item) => assert.ok(item.picture.width < 1024 && item.picture.width % 64 === 0 && item.picture.width === item.picture.height * 2, `a smaller texture with the layout kept (${item.picture.width}×${item.picture.height})`)],
      ]) {
        await page.locator('#item-name').fill(`${name} ${w}`);
        await page.locator('#item-code').fill(`${name.toUpperCase()}${w}`);
        await page.locator('#item-ready').check();
        await page.locator('#item-file').setInputFiles({ name: `${name}.png`, mimeType: 'image/png', buffer });
        await page.waitForFunction(() => (!document.getElementById('item-texture').hidden && !document.getElementById('item-save').disabled) || !document.getElementById('item-error').hidden);
        assert.equal(await page.locator('#item-error').isVisible(), false, await page.locator('#item-error').textContent());
        await page.locator('#item-save').click();
        await page.locator('#item-list .title', { hasText: `${name} ${w}` }).waitFor();
        check(codes.itemByCode(`${name.toUpperCase()}${w}`));
      }
      // „Rzecz z launchera”: everything there is, on shelves and by name, with pictures – a title, picked and saved.
      assert.deepEqual([await page.locator('#item-picture-block').isVisible(), await page.locator('#item-ref-block').isVisible()], [true, false], 'the next one starts with the same kind');
      await page.locator('.ann-kind', { hasText: 'Rzecz z launchera' }).click();
      assert.deepEqual([await page.locator('#item-picture-block').isVisible(), await page.locator('#item-ref-block').isVisible()], [false, true]);
      const shelves = await page.locator('#item-shelves button').allTextContents();
      assert.match(shelves.join(' '), /Wszystko \(\d+\) 🏷️ Tytuły \(28\) ⚡ Wejścia \(12\) 🚶 Chód i pozy \(18\) 🎨 Graffiti \(\d+\) 🧣 Peleryny \(\d+\) 👕 Ubrania \(\d+\)/);
      await page.locator('#item-code').fill(`tytul${w}`);
      await page.locator('#item-save').click();
      assert.match(await page.locator('#item-error').textContent(), /Wybierz z listy rzecz/);
      await page.locator('#item-shelves button', { hasText: 'Tytuły' }).click();
      await page.locator('#item-search').fill('krol pvp');
      assert.equal(await page.locator('#item-things .gw-thing').count(), 1, 'found without Polish letters');
      await page.locator('#item-things .gw-thing').click();
      assert.equal(await page.locator('#item-name').inputValue(), 'Tytuł: Król PvP', 'named by itself');
      await page.locator('#item-search').fill('');
      await page.locator('#item-things .gw-thing', { hasText: 'Weteran' }).click();
      assert.equal(await page.locator('#item-name').inputValue(), 'Tytuł: Weteran', 'the name follows the choice until it is written by hand');
      assert.match(await page.locator('#item-picked').textContent(), /Kod daje: Tytuł nad nickiem\s*Weteran/);
      await page.waitForFunction(() => [...document.querySelectorAll('#item-things img, #item-picked img')].slice(0, 12).every((img) => img.complete && img.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) {
        await page.evaluate(() => (document.getElementById('toast').hidden = true));
        await page.locator('#item-form').screenshot({ path: `${shots}/kody-rzecz-${w}.png` });
      }
      await page.locator('#item-save').click();
      const title = page.locator('#item-list .code-item', { hasText: `TYTUL${w}` });
      await title.waitFor();
      assert.deepEqual(codes.itemByCode(`TYTUL${w}`).ref, { slot: 'title', id: 'title_veteran' });
      assert.equal(await title.locator('.pill').first().textContent(), 'Tytuł nad nickiem: Weteran');
      assert.equal(await title.locator('.item-thumb img').count(), 1);
      // „Edytuj” brings the choice back; another thing – an emote – takes its place under the same code
      await title.getByRole('button', { name: /Edytuj/ }).click();
      assert.match(await page.locator('#item-picked').textContent(), /Weteran/);
      await page.locator('#item-shelves button', { hasText: 'Emotki' }).click();
      await page.locator('#item-things .gw-thing', { hasText: 'Dab' }).click();
      if (shots) await page.locator('#item-ref-block').screenshot({ path: `${shots}/kody-rzecz-emotka-${w}.png` });
      await page.locator('#item-save').click();
      await page.locator('#item-list .pill', { hasText: 'Emotka: Dab' }).first().waitFor();
      assert.deepEqual([codes.itemByCode(`TYTUL${w}`).emote, codes.itemByCode(`TYTUL${w}`).ref], ['dab', undefined]);
      // „Kto ma”: the list of owners opens.
      await page.locator('#item-list .code-item', { hasText: 'Peleryna Zima 2026' }).getByRole('button', { name: /Kto ma/ }).click();
      await page.locator('.code-owners').first().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) {
        await page.locator('#promo-list').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${shots}/kody-lista-${w}.png`, fullPage: true });
      }
      assert.deepEqual(problems, [], `${w}: the panel`);

      // The website: a creator's link puts the code in; choosing a plan shows the price with the code.
      fakes.state.user = FRESH;
      await page.goto(`${base}/api/shop/auth/start?next=hammer-plus`);
      await page.goto(`${base}/hammer-plus?kod=nowy5`);
      await page.locator('#plans .plan').first().waitFor();
      await page.locator('#plans .plan', { hasText: 'Hammer+ na 30 dni' }).getByRole('button', { name: 'Kup' }).click();
      await page.locator('#promo-sum').waitFor();
      assert.equal(await page.locator('#promo').inputValue(), 'NOWY5');
      assert.match(await page.locator('#promo-total').textContent(), /12,00\s?zł/);
      assert.match(await page.locator('#promo-was').textContent(), /15,00\s?zł/);
      assert.match(await page.locator('#promo-msg').textContent(), /Kod działa/);
      await page.locator('#nick').fill('Steve');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await page.locator('#nick-dialog').screenshot({ path: `${shots}/kod-w-okienku-${w}.png` });
      // „Usuń” takes it off; a wrong code says why, the price stays.
      await page.locator('#promo-apply').click();
      assert.equal(await page.locator('#promo-sum').isVisible(), false);
      await page.locator('#promo').fill('zlykod');
      await page.locator('#promo-apply').click();
      await page.waitForFunction(() => /Nie ma takiego kodu/.test(document.getElementById('promo-msg').textContent));
      if (shots) await page.locator('#nick-dialog').screenshot({ path: `${shots}/kod-zly-${w}.png` });
      // A code with own percents: the window says and counts the percent of the plan that is being bought.
      await page.locator('#promo').fill(`proc${w}`);
      await page.locator('#promo-apply').click();
      await page.locator('#promo-sum').waitFor();
      assert.deepEqual([(await page.locator('#promo-what').textContent()), (await page.locator('#promo-total').textContent()).replace(/\u00a0/g, ' ')], [`Kod PROC${w} (−10%)`, '13,50 zł']);
      await page.locator('#nick-cancel').click();
      await page.locator('#plans .plan', { hasText: 'Hammer+ na zawsze' }).getByRole('button', { name: 'Kup' }).click();
      await page.waitForFunction(() => !document.getElementById('promo-sum').hidden && /−25%/.test(document.getElementById('promo-what').textContent));
      assert.deepEqual([(await page.locator('#promo-what').textContent()), (await page.locator('#promo-was').textContent()).replace(/\u00a0/g, ' '), (await page.locator('#promo-total').textContent()).replace(/\u00a0/g, ' ')], [`Kod PROC${w} (−25%)`, '79,00 zł', '59,25 zł']);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await page.locator('#nick-dialog').screenshot({ path: `${shots}/kod-procent-planu-${w}.png` });
      assert.deepEqual(problems, [], `${w}: the Hammer+ page`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('Hammer AI in a real browser: the card of a creator code with młotki for the creator – one click makes it', { skip: !pw && 'Playwright is not installed' }, async () => {
  const ai = require('../src/features/ai/client');
  const tool = {
    rodzaj: 'creator', kod: 'jarvis15', rabat_procent: 15, rabaty_planow: ['Hammer+ na zawsze=25'], rabaty_paczek: ['2500=5'], limit_uzyc: 100, dni_waznosci: 0, plany: [], na_hammer_plus: true, na_mlotki: true, paczki: ['2500'], nagroda_mlotki: 0, nagroda_procent: 20, nick_minecraft: 'alex',
    tworca: 'Jarvis Live', discord_tworcy: '', tiktok: '@jarvis.live', twitch: '', kick: '', youtube: '', raz_na_osobe: true, tylko_pierwszy_zakup: false,
  };
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const code = `JARVIS${w}`;
      const replies = [
        { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'kod_rabatowy', input: { ...tool, kod: code } }] },
        { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Przygotowałem kod twórcy – sprawdź kartę i kliknij „Zrób to”.' }] },
      ];
      ai.setClient({ beta: { messages: { create: async () => ({ model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.96.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=agent`);
      await page.goto(`${base}/agent`);
      await page.locator('#ask').fill('Zrób kod twórcy dla Jarvis Live: 15%, 20% kwoty w młotkach dla niego');
      await page.locator('#composer button[type="submit"]').click();
      const card = page.locator('.pcard').last();
      await card.waitFor();
      // The card shows what the AI prepared – the reward and the percents can still be changed by hand. A creator code
      // works on everything: no „Na co działa kod” choice, no product to tick (the pack the AI named is no limit).
      assert.match(await card.textContent(), /Nick twórcy w Minecrafcie[\s\S]*Młotki dla twórcy[\s\S]*Kod twórcy działa na wszystko[\s\S]*Paczki młotków – własny „%”/);
      assert.deepEqual([await card.locator('.pf-all').isVisible(), await card.getByText('Na co działa kod', { exact: true }).isVisible(), await card.locator('.pf-product input[type="checkbox"]').first().isVisible()], [true, false, false]);
      // Each plan and pack with its „%” field: what the AI set is filled in, the main percent is the placeholder.
      assert.deepEqual(await card.locator('.pf-own input').evaluateAll((all) => all.map((i) => `${i.value}|${i.placeholder}|${i.disabled ? 'off' : 'on'}`)), ['|15|on', '|15|on', '25|15|on', '|15|on', '5|15|on', '|15|on']);
      assert.equal(await card.evaluate((c) => [...c.querySelectorAll('.pf-product')].every((r) => r.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1 && r.scrollWidth <= r.clientWidth + 1)), true, 'the rows fit in the card');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) {
        // (the chat scrolls inside itself and the bars above are sticky – opened up for the picture of the whole card)
        await page.evaluate(() => {
          document.getElementById('chat').style.setProperty('max-height', 'none');
          for (const e of document.querySelectorAll('.top, .mind, .deck-tabs, header')) e.style.setProperty('position', 'static');
        });
        await card.screenshot({ path: `${shots}/hammer-ai-kod-tworcy-${w}.png` });
      }
      // („Zrób to” asks once more with the summary – what the owner agrees to)
      let asked = '';
      page.once('dialog', (d) => ((asked = d.message()), d.accept()));
      await card.getByRole('button', { name: /Zrób to/ }).click();
      await page.locator('.draft.action.done, .draft.action', { hasText: `Kod twórcy ${code} działa` }).first().waitFor();
      assert.match(asked, new RegExp(`Dodać kod twórcy ${code} \\(−15% na Hammer\\+, młotki i oferty, osobno: Hammer\\+ na zawsze −25%, 2500 \\S+ −5%\\)\\? Twórca dostaje 20% zapłaconej kwoty w młotkach\\.`));
      assert.match(await page.locator('.draft.action', { hasText: `Kod twórcy ${code} działa` }).first().textContent(), /działa \(−5% do −25%\)/);
      const made = codes.findPromo(code);
      assert.deepEqual(made.percents, { plans: { pinf: 25 }, packs: { p2500: 5 } });
      assert.deepEqual([made.kind, made.percent, made.maxUses, made.plus, made.hammers, made.packs, made.offers, made.reward, made.creator.mc, made.creator.nick, made.creator.streams.tiktok], ['creator', 15, 100, true, true, [], true, { type: 'percent', value: 20 }, MC.Alex, 'Alex', 'jarvis.live']);
      assert.deepEqual(problems, [], `${w}: Hammer AI`);
      await context.close();
    }
  } finally {
    ai.setClient(null);
    await browser.close();
  }
});
