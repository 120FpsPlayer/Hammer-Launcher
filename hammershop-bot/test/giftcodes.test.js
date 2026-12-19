'use strict';

// „Kod-prezent” (src/web/giftcodes.js): one code with młotki, Hammer+ and looks of the Sklep / items on a code, made in
// /admin → „Kody” (CEO / Co-CEO) and typed in Hammer Launcher (Skórka → „Mam kod” – POST /api/launcher/items/redeem).
// Each account once, the use limit, the validity, a part that failed tried again without anything given twice, and
// the shared namespace with promo codes and items on a code. Over real HTTP against a local copy of the website, with
// fake Discord, Stripe and Mojang.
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
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const giftcodes = require('../src/web/giftcodes');
const plus = require('../src/lib/plus');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const NOBODY = person('200000000000000041', 'Gracz');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Dinnerbone: '61699b2ed3274a019f1e0ea8c3f06bc6', Grumm: 'e6b5c088068044df9e1b9bf11792291b' };

let fakes;
let guild;
let site;
const logs = [];
let base;
let ip = 0;
const sids = {};
let savedKey;

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  guild.addMember(NOBODY.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  savedKey = env.plusPrivateKey;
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
    level: website.panelLevel, log: async (t) => logs.push(t), creators: website.panelCreators, plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, NOBODY]) sids[u.id] = await signIn(u);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
  launcher.setProfileFetch(null);
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function call(method, pathname, { who, body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.7.${Math.floor(++ip / 250)}.${ip % 250}`, ...(who && { cookie: sids[who.id] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed };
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
const mcToken = (nick) => ({ 'x-minecraft-token': `token-${nick}` });
const redeem = (nick, code) => call('POST', '/api/launcher/items/redeem', { body: { code }, headers: mcToken(nick) });
const make = (body) => call('POST', '/api/admin/codes/gifts', { who: OWNER, body });

test('a gift code with młotki, Hammer+, a look of the Sklep and an item on a code: one entry gives everything, once', async () => {
  const crown = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona OG', og: true, maxPeople: 5, code: 'KORONAOG' }, OWNER.id);
  const made = ok(await make({ name: 'Paczka świąteczna', parts: [{ type: 'hammers', amount: 500 }, { type: 'plus', days: 30 }, { type: 'thing', key: 'wings/dragon' }, { type: 'thing', key: `item/${crown.id}` }] })).gift;
  assert.match(made.code, /^HG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/, 'a random code nobody can guess');
  assert.deepEqual([made.name, made.maxUses, made.used, made.state, made.expiresAt], ['Paczka świąteczna', 1, 0, 'active', null]);
  assert.deepEqual(made.parts, ['Hammer+ 30 dni', '500 🔨', 'Skrzydła: Smocze', 'Korona OG'], 'Hammer+, młotki, then the looks');
  assert.match(logs.at(-1), /🎁 Kod-prezent \*\*HG-.+\(Paczka świąteczna\): Hammer\+ 30 dni, 500 młotków, Skrzydła: Smocze, Korona OG · dla 1 osoby/);
  const listed = ok(await call('GET', '/api/admin/codes', { who: OWNER }));
  assert.equal(listed.canGift, true);
  assert.ok(listed.gifts.some((g) => g.code === made.code));
  assert.ok(listed.giftPrizes.things.some((t) => t.key === 'wings/dragon'), 'the picker lists the Sklep');

  // a code typed in lower case, with spaces around – the account signed in gets everything
  const got = ok(await redeem('Steve', ` ${made.code.toLowerCase()} `));
  const gift = got.gift;
  assert.equal(gift.code, made.code);
  assert.equal(gift.already, false);
  assert.deepEqual(gift.hammers, { amount: 500, balance: 500 });
  assert.equal(gift.plus.days, 30);
  assert.equal(gift.plus.had, false);
  const payload = plus.verify(gift.plus.code);
  assert.equal(payload.mc, MC.Steve, 'the Hammer+ code is the account’s own');
  assert.equal(gift.plus.until, payload.exp);
  assert.ok(Math.abs(payload.exp - (Math.floor(Date.now() / 1000) + 30 * 86_400)) < 120, '30 days from now');
  assert.deepEqual(gift.things.map((t) => [t.key, t.kind, t.id, t.name, t.had]), [['wings/dragon', 'wings', 'dragon', 'Skrzydła: Smocze', false], [`item/${crown.id}`, 'item', crown.id, 'Korona OG', false]]);
  assert.equal(gift.things[1].item.n, 1, 'OG piece #1');
  assert.deepEqual(gift.failed, []);
  assert.equal(got.item.id, crown.id, 'older launchers show the item on a code it gave');
  assert.ok(got.items.some((i) => i.id === crown.id));
  assert.ok(got.unlocked.wings.includes('dragon'), 'the look is owned for good – the game gets it');
  assert.equal(shop.balanceOf(MC.Steve), 500);
  assert.match(logs.at(-1), /🎁 Kod-prezent `HG-.+` wpisany na koncie Minecraft `Steve`: 500 🔨, Hammer\+ 30 dni, Skrzydła: Smocze, Korona OG #1 · użyty 1\/1/);
  const used = ok(await call('GET', '/api/admin/codes', { who: OWNER })).gifts.find((g) => g.code === made.code);
  assert.deepEqual([used.used, used.state, used.uses[0].nick, used.uses[0].done], [1, 'used', 'Steve', true]);

  // again on the same account: nothing new – the same answer, `already`
  const logged = logs.length;
  const again = ok(await redeem('Steve', made.code));
  assert.equal(again.gift.already, true);
  assert.equal(again.already, true);
  assert.equal(shop.balanceOf(MC.Steve), 500, 'młotki never twice');
  assert.equal(logs.length, logged, 'nothing new – no log line');
  // another account: the one use is gone
  refused(await redeem('Alex', made.code), 410, /Ten kod został już wykorzystany/);
  assert.equal(shop.balanceOf(MC.Alex), 0);
  codes.removeItem(crown.id);
});

test('how many people, until when, switched off, deleted – and the namespace shared with promo codes and items', async () => {
  const two = ok(await make({ code: 'zima-2026', parts: [{ type: 'hammers', amount: 100 }], maxUses: 2, days: 7 })).gift;
  assert.equal(two.code, 'ZIMA-2026', 'an own code, in capitals');
  assert.equal(two.name, 'Prezent: 100 młotków', 'a name from the prizes');
  assert.ok(two.expiresAt > Date.now() + 6 * 86_400_000);
  assert.equal(ok(await redeem('Notch', 'ZIMA-2026')).gift.hammers.amount, 100);
  assert.equal(ok(await redeem('Jeb', 'ZIMA-2026')).gift.hammers.amount, 100);
  refused(await redeem('Dinnerbone', 'ZIMA-2026'), 410, /wykorzystany przez wszystkie osoby/);

  // the same text cannot be a promo code or an item, and back
  refused(await make({ code: 'ZIMA-2026', parts: [{ type: 'hammers', amount: 1 }] }), 409, /już jest/);
  assert.throws(() => codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'X', code: 'ZIMA-2026' }, OWNER.id), /już|zajęty|istnieje/i);
  assert.equal(codes.taken('zima-2026'), true);
  const quoted = codes.quote('ZIMA-2026', 'p30', NOBODY.id, { currency: 'pln' });
  // (it gives młotki – so it goes in the Sklep's own „Mam kod”, where the młotki are)
  assert.match(quoted.error, /To kod-prezent, nie rabat – wpisz go w Hammer Launcherze: Sklep → „Hammer\+ i młotki” → „Mam kod”/);

  // validity
  const old = ok(await make({ parts: [{ type: 'hammers', amount: 5 }], days: 1 })).gift;
  giftcodes.byId(old.id).expiresAt = Date.now() - 1000;
  refused(await redeem('Dinnerbone', old.code), 410, /Ten kod działał do/);
  refused(await make({ parts: [{ type: 'hammers', amount: 5 }], expiresAt: Date.now() - 5 }), 400, /Data ważności musi być w przyszłości/);

  // switched off, on again
  const off = ok(await make({ parts: [{ type: 'thing', key: 'cape/gold' }] })).gift;
  assert.equal(ok(await call('PUT', `/api/admin/codes/gifts/${off.id}`, { who: OWNER, body: { active: false } })).gift.state, 'off');
  refused(await redeem('Dinnerbone', off.code), 410, /Ten kod już nie działa/);
  ok(await call('PUT', `/api/admin/codes/gifts/${off.id}`, { who: OWNER, body: { active: true } }));
  assert.deepEqual(ok(await redeem('Dinnerbone', off.code)).gift.things.map((t) => t.key), ['cape/gold']);
  // a used code stays in the history; an unused one can go
  refused(await call('DELETE', `/api/admin/codes/gifts/${off.id}`, { who: OWNER }), 409, /ktoś już wpisał/);
  const spare = ok(await make({ parts: [{ type: 'hammers', amount: 5 }] })).gift;
  ok(await call('DELETE', `/api/admin/codes/gifts/${spare.id}`, { who: OWNER }));
  refused(await redeem('Dinnerbone', spare.code), 404, /Nie ma takiego kodu/);

  // what a code may give – checked like a giveaway's prizes
  refused(await make({ parts: [] }), 400, /Wybierz, co daje kod/);
  refused(await make({ parts: [{ type: 'hammers', amount: 100_001 }] }), 400, /od 1 do 100[\s\u00a0]000/);
  refused(await make({ parts: [{ type: 'thing', key: 'cape/nie-ma' }] }), 400, /tego nie ma już w Sklepie/);
  refused(await make({ parts: [{ type: 'hammers', amount: 1 }], maxUses: 0 }), 400, /od 1 do/);
  refused(await make({ parts: [{ type: 'hammers', amount: 1 }], code: 'ab' }), 400, /4–24 znaki/);
  const og = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona 2', og: true, maxPeople: 2, code: 'KORONA2X' }, OWNER.id);
  refused(await make({ parts: [{ type: 'thing', key: `item/${og.id}` }], maxUses: 3 }), 400, /zostało 2 szt\., a kod ma działać dla 3 osób/);
  codes.removeItem(og.id);

  // only the panel's CEO / Co-CEO make them; a player without the panel gets nothing
  refused(await call('POST', '/api/admin/codes/gifts', { who: NOBODY, body: { parts: [{ type: 'hammers', amount: 1 }] } }), 403, /nie ma dostępu do panelu/);
  refused(await call('POST', '/api/launcher/items/redeem', { body: { code: two.code } }), 401, /Zaloguj się kontem Minecraft/);
});

test('a part that fails is tried again on the next entry – młotki and looks are never given twice', async () => {
  const made = ok(await make({ parts: [{ type: 'hammers', amount: 250 }, { type: 'plus', days: 10 }, { type: 'thing', key: 'trail/rainbow' }] })).gift;
  env.plusPrivateKey = ''; // Hammer+ cannot be issued right now
  try {
    const first = ok(await redeem('Grumm', made.code)).gift;
    assert.equal(first.hammers.amount, 250);
    assert.equal(first.plus, null);
    assert.deepEqual(first.failed.map((f) => f.name), ['Hammer+ 10 dni']);
    assert.match(logs.at(-1), /⚠️ nie wydano: Hammer\+ 10 dni/);
  } finally {
    env.plusPrivateKey = savedKey;
  }
  const row = giftcodes.byId(made.id);
  assert.equal(row.uses.length, 1, 'the account holds its place');
  assert.equal(row.uses[0].done, false);
  // the same account again: only the Hammer+ is given now
  const second = ok(await redeem('Grumm', made.code)).gift;
  assert.deepEqual(second.failed, []);
  assert.equal(second.plus.days, 10);
  assert.equal(plus.verify(second.plus.code).mc, MC.Grumm);
  assert.equal(shop.balanceOf(MC.Grumm), 250, 'młotki once');
  assert.equal(row.uses[0].done, true);
  // another account cannot take the place of a use that is not finished
  refused(await redeem('Alex', made.code), 410, /wykorzystany/);

  // Hammer+ forever on the account: nothing to add, the rest is given
  const forever = hammerplus.grantKnown(guild.id, { mc: MC.Alex, nick: 'Alex', days: 0 });
  assert.ok(forever.code);
  const more = ok(await make({ parts: [{ type: 'plus', days: 30 }, { type: 'hammers', amount: 1 }] })).gift;
  const r = ok(await redeem('Alex', more.code)).gift;
  assert.deepEqual([r.plus.had, r.plus.until, r.hammers.amount], [true, 0, 1]);
});

test('Hammer+ from a code adds to the time the account has, and a retried grant builds the same code', () => {
  const now = Date.now();
  const first = hammerplus.grantOnce(guild.id, { mc: MC.Jeb, nick: 'Jeb', days: 30, ref: 'gift:test:jeb', now });
  const again = hammerplus.grantOnce(guild.id, { mc: MC.Jeb, nick: 'Jeb', days: 30, ref: 'gift:test:jeb', now: now + 60_000 });
  assert.equal(again.again, true);
  assert.equal(again.code, first.code, 'the same code – nothing added twice');
  const more = hammerplus.grantOnce(guild.id, { mc: MC.Jeb, nick: 'Jeb', days: 10, ref: 'gift:test:jeb-2', now });
  assert.ok(Math.abs(more.record.exp - (first.record.exp + 10 * 86_400)) <= 86_400, 'ten more days after the thirty');
  assert.match(hammerplus.line(more.record), /z kodu-prezentu/);
});

test('one code per winner: asked again for the same win, the same code', () => {
  const a = giftcodes.forWinner({ key: 'giveaway:g:1:u', parts: [{ type: 'hammers', amount: 10 }], name: 'Giveaway: test', label: 'giveaway „test”' });
  const b = giftcodes.forWinner({ key: 'giveaway:g:1:u', parts: [{ type: 'hammers', amount: 99 }], name: 'x' });
  assert.equal(a.code, b.code);
  assert.equal(a.maxUses, 1);
  assert.equal(giftcodes.row(a).source.kind, 'giveaway');
  assert.deepEqual(giftcodes.usedBy(a.id), { used: false, nick: null, at: null, done: false }, 'no code in the lists every admin sees');
  assert.equal(giftcodes.usedBy(a.id, { code: true }).code, a.code);
});

test('Sklep → „Mam kod” (from: shop) takes only codes that give młotki or Hammer+ – any other code is refused before it is used', async () => {
  const shopRedeem = (nick, code) => call('POST', '/api/launcher/items/redeem', { body: { code, from: 'shop' }, headers: mcToken(nick) });
  const coins = ok(await make({ parts: [{ type: 'hammers', amount: 40 }] })).gift;
  const mixed = ok(await make({ parts: [{ type: 'plus', days: 3 }, { type: 'thing', key: 'cape/gold' }] })).gift;
  const looks = ok(await make({ parts: [{ type: 'thing', key: 'wings/dragon' }] })).gift;
  const item = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona ze sklepu', code: 'KORONASKLEP' }, OWNER.id);
  codes.addPromo({ code: 'SKLEP15', percent: 15, hammers: true }, OWNER.id, { currency: 'pln' });
  codes.addPromo({ code: 'TWORCASKLEP', kind: 'creator', percent: 10, creatorName: 'Twórca', creatorNick: 'Jeb', creatorMc: MC.Jeb }, OWNER.id, { currency: 'pln' });
  try {
    // młotki – and Hammer+ (a code with Hammer+ is taken whole, with the look it also gives)
    const before = shop.balanceOf(MC.Notch);
    assert.equal(ok(await shopRedeem('Notch', coins.code.toLowerCase())).gift.hammers.amount, 40);
    assert.equal(shop.balanceOf(MC.Notch), before + 40);
    const both = ok(await shopRedeem('Notch', mixed.code)).gift;
    assert.equal(both.plus.days, 3);
    assert.ok(plus.verify(both.plus.code), 'the Hammer+ code for the launcher');
    assert.deepEqual(both.things.map((t) => t.key), ['cape/gold']);

    // anything else is told where it goes – and stays whole for that place
    refused(await shopRedeem('Notch', looks.code), 409, /daje wygląd, a nie młotki ani Hammer\+ – wpisz go w Skórka → „Mam kod”/);
    assert.equal(giftcodes.byId(looks.id).uses.length, 0, 'not used – Skórka still takes it');
    refused(await shopRedeem('Notch', 'koronasklep'), 409, /To kod na przedmiot – wpisz go w Skórka → „Mam kod”/);
    assert.equal(codes.findItem(item.id).owners.length, 0, 'nobody got the item');
    refused(await shopRedeem('Notch', 'SKLEP15'), 409, /To kod promocyjny – wpisz go w okienku przed płatnością/);
    refused(await shopRedeem('Notch', 'TWORCASKLEP'), 409, /To kod twórcy – .*„Wspieraj twórcę”/);
    refused(await shopRedeem('Notch', 'NIE-MA-TAKIEGO'), 404, /Nie ma takiego kodu/);
    refused(await call('POST', '/api/launcher/items/redeem', { body: { code: looks.code, from: 'shop' } }), 401, /Zaloguj się kontem Minecraft/);

    // the Skórka field (no `from`) takes the looks as before
    assert.deepEqual(ok(await redeem('Notch', looks.code)).gift.things.map((t) => t.key), ['wings/dragon']);
    // the window before paying points each gift to its own field
    const quote = (code) => codes.quote(code, 'p30', 'mc:' + MC.Notch, { currency: 'pln', what: 'hammers', mc: MC.Notch }).error;
    assert.match(quote(coins.code), /To kod-prezent, nie rabat – wpisz go w zakładce Sklep → „Hammer\+ i młotki” → „Mam kod”/);
    assert.match(quote(looks.code), /To kod-prezent, nie rabat – wpisz go w zakładce Skórka → „Mam kod”/);
  } finally {
    codes.removeItem(item.id);
    codes.removePromo('SKLEP15');
    codes.removePromo('TWORCASKLEP');
  }
});
