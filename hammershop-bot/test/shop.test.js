'use strict';

// „Sklep” and młotki 🔨 on Hammer Launcher's site (src/web/shop.js): the wallet of a Minecraft account, packs bought by
// card from the launcher (no Discord sign-in – the launcher's session says whose), the daily młotki of an active
// Hammer+, single Hammer+ things bought for good, priced items on a code (limited pieces), „Okazja dnia”, and the
// owner's side in the admin panel. Over real HTTP against a local copy of the website, with fake Stripe and Mojang.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { plain, theirs } = require('./helpers/seasonIds');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const plusset = require('../src/web/plusset');
const agentActions = require('../src/web/agentactions');
const agentMore = require('../src/web/agentmore');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000041', 'Pomocnik');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6', Grumm: 'b6f3c1d2e4a54b7c9d8e0f1a2b3c4d5e', Kaz: '4b1d0e7a9c2f4e3b8a6d5c4b3a291807', Cennik: '5c2e1f8b0d3a4f4c9b7e6d5c4b3a2918' };
const plusRunning = new Set();

let fakes;
let guild;
let site;
const logs = [];
let base;
let ip = 0;
const sids = {};

test.before(async () => {
  // (a fixed day before the first season: what a season or a year changes must not depend on when the tests run)
  test.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') });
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
    level: async (id) => (id === OWNER.id ? 'owner' : id === ADMIN.id ? 'admin' : null), log: async (t) => logs.push(t), plus: { ...website.panelPlus, running: (mc) => plusRunning.has(mc) },
    featuredAdmin: website.panelFeatured, referrals: website.panelReferrals, shopBought: async (who, bought) => logs.push(`bought ${who.name} ${bought.key}`),
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, ADMIN]) sids[u.id] = await signIn(u);
});
test.after(() => {
  test.mock.timers.reset();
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
    // a page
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
  if (res.body?.bought) delete res.body.bought.season; // (the XP of a purchase: there only while a season runs)
  return res.body;
};
const refused = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.match(res.body.error, pattern);
};
/** The launcher of one player: its community session in X-Hammer-Session. */
const sessionOf = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
const shopOf = (nick, query = '') => call('GET', `/api/launcher/shop${query}`, { headers: sessionOf(nick) });
const buy = (nick, key) => call('POST', '/api/launcher/shop/buy', { body: { key }, headers: sessionOf(nick) });
const claim = (nick) => call('POST', '/api/launcher/shop/claim', { body: {}, headers: sessionOf(nick) });
const checkout = (nick, pack) => call('POST', '/api/launcher/shop/checkout', { body: { consent: true, pack, requestId: crypto.randomUUID() }, headers: sessionOf(nick) });
const mcToken = (nick) => ({ 'x-minecraft-token': `token-${nick}` });
const wear = (nick, body) => call('PUT', '/api/launcher/cape', { body, headers: mcToken(nick) });
const entry = (state, key) => state.catalogue.find((e) => e.key === key);
const give = (nick, amount) => shop.grant({ mc: MC[nick], name: nick }, amount);

test('the shop of a new account: no młotki, the three packs, the whole catalogue priced by kind', async () => {
  refused(await call('GET', '/api/launcher/shop'), 401, /Sesja launchera/);
  const { shop: s } = ok(await shopOf('Steve'));
  assert.equal(s.hammers, 0);
  assert.equal(s.plus, false);
  assert.deepEqual(s.daily, { amount: 10, available: false, claimed: false, resetsIn: s.daily.resetsIn });
  assert.ok(s.daily.resetsIn > 0 && s.daily.resetsIn <= 86_400_000);
  assert.deepEqual(s.packs.map((p) => [p.id, p.hammers, p.price, p.text, p.bonus]), [['p1000', 1000, 1000, '10,00 zł', 0], ['p2500', 2500, 2200, '22,00 zł', 14], ['p5000', 5000, 4000, '40,00 zł', 25]]);
  assert.equal(s.payments, true);
  assert.equal(s.catalogue.length, shop.FOR_SALE.length);
  assert.ok(s.catalogue.every((e) => e.owned === false && e.price > 0 && !e.plusOff));
  // skies are part of Hammer Client, not cosmetics (the owner, 18 December): never sold, Hammer+ gives every one
  assert.ok(!s.catalogue.some((e) => e.kind === 'sky') && !shop.KINDS.sky);
  assert.ok(shop.BUILT_IN.filter((e) => e.kind === 'sky').every((e) => !e.sale && shop.basePrice(e) === 0));
  assert.ok(Object.keys(shop.SKIES).every((id) => plusset.covers(`sky/${id}`)) && !plusset.DEFAULT_KEYS.some((k) => k.startsWith('sky/')));
  assert.deepEqual(shop.plusUnlocked().skies, Object.keys(shop.SKIES), 'Hammer+ gives every sky');
  assert.throws(() => plusset.nextOverrides({ 'sky/sky_neon': false }, () => true), /Nie ma takiej rzeczy/, 'a sky cannot be taken out of Hammer+');
  // plus: lent by Hammer+ – everything but the titles (test/plusset.test.js); plusPrice: what it costs with Hammer+
  // (and the two features of Hammer+ that are sold one by one too: the cape designer and an own cape picture)
  assert.deepEqual(s.catalogue.filter((e) => e.plus && !plusset.FEATURES.includes(e.key)).map((e) => e.key), plusset.DEFAULT_KEYS);
  assert.ok(plusset.FEATURES.every((k) => entry(s, k).plus && entry(s, k).price === 500));
  assert.equal(s.plusPercent, 50);
  assert.ok(s.catalogue.filter((e) => !plusset.FEATURES.includes(e.key)).every((e) => e.plusPrice === Math.max(5, Math.round(e.price / 2 / 5) * 5)), 'half the price, in fives');
  // one thing is the day's deal; every other thing costs what its kind costs
  const deals = s.catalogue.filter((e) => e.deal);
  assert.equal(deals.length, 1);
  assert.equal(deals[0].key, s.deal.key);
  assert.ok(deals[0].price < deals[0].was && deals[0].price % 5 === 0);
  const price = (key) => entry(s, key).was ?? entry(s, key).price;
  assert.deepEqual(['emote/dance', 'trail/rainbow', 'halo/halofire', 'hat/crown', 'cape/gold', 'sword/sword_fire', 'pickaxe/pickaxe_ice', 'bow/bow_cosmic', 'cape/galaxy', 'wings/angel', 'pet/fox'].map(price), [150, 300, 300, 350, 400, 450, 450, 450, 600, 700, 800]);
  assert.equal(entry(s, 'cape/galaxy').moving, true);
  assert.equal(entry(s, 'cape/gold').moving, undefined);
  // Hammer+ stays the best deal: everything bought one by one costs several times a Hammer+ forever (50 zł ≈ 5000 młotków)
  assert.ok(shop.BUILT_IN.reduce((sum, e) => sum + shop.basePrice(e), 0) > 4 * 5000);
});

test('Kreator peleryny and an own cape picture: 500 młotków each or Hammer+ – always in Hammer+, never the random deal', () => {
  assert.deepEqual(shop.CAPE_MAKERS.map((id) => `cape/${id}`), plusset.FEATURES);
  assert.deepEqual(plusset.FEATURES.map((k) => shop.labelOf(shop.BUILT_IN.find((e) => e.key === k))), ['Kreator peleryny', 'Własna peleryna z obrazka']);
  const who = { mc: 'c'.repeat(32), name: 'Projektant' };
  const item = (key, o) => shop.catalogue(who, o).find((e) => e.key === key);
  assert.deepEqual(item('cape/design', {}), { key: 'cape/design', kind: 'cape', id: 'design', name: 'Kreator peleryny', price: 500, owned: false, plus: true });
  // Hammer+ has them while it runs – and sells them for good for less („Kup na zawsze”); without it one pays once and keeps it
  assert.deepEqual([item('cape/custom', { plus: true }).inPlus, item('cape/custom', { plus: true }).price, item('cape/custom', { plus: true }).was, item('cape/custom', { plus: true }).plusOff], [true, 250, 500, 50]);
  shop.grant(who, 700);
  assert.equal(shop.buy(who, 'cape/custom').hammers, 200);
  assert.throws(() => shop.buy(who, 'cape/custom'), /Masz już/);
  assert.throws(() => shop.buy(who, 'cape/design'), /Brakuje Ci 300/);
  assert.deepEqual([item('cape/custom', {}).owned, item('cape/design', {}).owned], [true, false]);
  // the switch „W Hammer+” cannot take them out, and they are not in the set's lists (every launcher knows them)
  assert.throws(() => shop.setSettings({ plus: { 'cape/design': false } }), /zawsze w Hammer\+/);
  shop.setSettings({ plus: { 'cape/design': true, 'cape/custom': true } });
  assert.ok(!shop.plusUnlocked().capes.some((id) => shop.CAPE_MAKERS.includes(id)));
  const rows = shop.settingsJson().things.filter((x) => x.kind === 'capeMaker');
  assert.deepEqual(rows.map((x) => [x.name, x.price, x.plus, x.plusDefault, x.plusFixed]), [['Kreator peleryny', 500, true, true, true], ['Własna peleryna z obrazka', 500, true, true, true]]);
  for (let day = 0; day < 500; day += 1) assert.ok(!plusset.FEATURES.includes(shop.dealOf(Date.parse('2026-12-23T12:00:00Z') + day * 86_400_000).key));
  // the owner's own price counts, 0 takes one off the shelf
  shop.setSettings({ items: { 'cape/design': 350, 'cape/custom': 0 } });
  assert.equal(item('cape/design', {}).price, 350);
  assert.equal(shop.catalogue({ mc: 'd'.repeat(32), name: 'Nowy' }).some((e) => e.key === 'cape/custom'), false);
  shop.setSettings({ items: { 'cape/design': null, 'cape/custom': null } });
});

test('the catalogue matches what the launcher API and Hammer Client know', () => {
  // every thing the shop sells is something the look check accepts – and nothing Hammer+ has is missing
  for (const slot of ['wings', 'hat', 'pet', 'trail']) assert.deepEqual(shop.BUILT_IN.filter((e) => e.kind === slot).map((e) => e.id), launcher.COSMETICS[slot], slot);
  assert.deepEqual(shop.BUILT_IN.filter((e) => e.kind === 'halo').map((e) => e.id), launcher.COSMETICS.haloStyle);
  assert.deepEqual(shop.BUILT_IN.filter((e) => e.kind === 'emote').map((e) => e.id).sort(), [...launcher.EMOTES.filter((e) => !launcher.FREE_EMOTES.includes(e)), ...launcher.DUO_EMOTES.filter((e) => !launcher.FREE_DUO_EMOTES.includes(e)), ...codes.CREW_EMOTES].sort());
  assert.deepEqual(shop.BUILT_IN.filter((e) => e.kind === 'cape' && e.priceKind !== 'capeMaker').map((e) => e.id).sort(), [...launcher.CAPES, ...Object.keys(launcher.MOVING_CAPES)].filter((c) => !launcher.FREE_CAPES.includes(c)).sort());
  assert.deepEqual(shop.MOVING_CAPES, Object.keys(launcher.MOVING_CAPES));
  // the item skins: all of Hammer Client's (itemskins.json), one price kind for every slot
  const skins = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'itemskins.json'), 'utf8'));
  assert.deepEqual(codes.ITEM_SKIN_SLOTS, Object.keys(skins).filter((k) => k !== 'season')); // („season”: which season an id is of)
  for (const slot of codes.ITEM_SKIN_SLOTS) {
    assert.deepEqual(shop.FOR_SALE.filter((e) => e.kind === slot).map((e) => e.id), theirs(slot, skins[slot]), slot);
    assert.deepEqual(plain(slot, launcher.COSMETICS[slot]), theirs(slot, skins[slot]), slot);
    assert.ok(shop.BUILT_IN.filter((e) => e.kind === slot).every((e) => e.priceKind === 'itemSkin' && codes.NAMES[slot][e.id]), slot);
  }
  assert.deepEqual(shop.KINDS.itemSkin, { name: 'Skórka przedmiotu', price: 450 });
  // titles, entrances and graffiti: the mod's own lists (styles.json); the titles to earn are never sold
  const styles = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'styles.json'), 'utf8'));
  assert.deepEqual(shop.BUILT_IN.filter((e) => e.kind === 'title' && !e.season).map((e) => e.id), [...theirs('title', styles.title.sold), ...styles.title.earned]);
  assert.deepEqual([codes.EARNED_TITLES, codes.FREE_SPRAYS], [styles.title.earned, styles.spray.free]);
  assert.ok(shop.BUILT_IN.filter((e) => e.kind === 'title' && !e.season).every((e) => e.sale === styles.title.sold.includes(e.id)));
  assert.deepEqual([codes.OWNER_TITLES, codes.PLUS_TITLES], [styles.title.owner, styles.title.plus]); // „CEO” and „Hammer+”: not in the catalogue at all
  assert.deepEqual(shop.FOR_SALE.filter((e) => e.kind === 'entrance').map((e) => e.id), theirs('entrance', styles.entrance));
  assert.deepEqual(shop.FOR_SALE.filter((e) => e.kind === 'spray').map((e) => e.id), theirs('spray', styles.spray.sold));
  for (const kind of ['walk', 'pose']) assert.deepEqual(shop.FOR_SALE.filter((e) => e.kind === kind).map((e) => e.id), styles[kind], kind);
  assert.deepEqual([shop.KINDS.walk, shop.KINDS.pose], [{ name: 'Chód', price: 400 }, { name: 'Poza', price: 300 }]);
  assert.deepEqual(require('../src/web/ingame').TRICKS, styles.trick);
  // the skies: the mod's own list after the six that were free from the start (every one is free from Hammer Client 3.0.5
  // on; the rest stay in the bot's list for older clients and for what somebody bought)
  const java = fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Skies.java'), 'utf8');
  const ids = [...java.slice(java.indexOf('String[] IDS'), java.indexOf('};', java.indexOf('String[] IDS'))).matchAll(/"(sky_[a-z]+)"/g)].map((m) => m[1]);
  assert.equal(/\bFREE\b/.test(java), false, 'no sky of the mod is locked');
  assert.deepEqual(Object.keys(shop.SKIES), ids.slice(6));
  const pl = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'lang', 'pl_pl.json'), 'utf8'));
  for (const [id, name] of Object.entries(shop.SKIES)) assert.equal(name, pl[`hammerclient.option.${id}`], id);
  // ids of the bought things never repeat and never look like a real item's
  const made = shop.BUILT_IN.map((e) => shop.virtualId(e.key));
  assert.equal(new Set(made).size, made.length);
  assert.ok(made.every((id) => /^[0-9a-f]{10}$/.test(id)));
});

test('buying a single thing: młotki go, the thing stays for good and counts everywhere a code item counts', async () => {
  refused(await buy('Steve', 'wings/angel'), 402, /Brakuje Ci 700 🔨.*masz 0 🔨/);
  give('Steve', 1000);
  // before: the look check refuses the wings without Hammer+
  refused(await wear('Steve', { cape: null, cosmetics: { wings: 'angel' } }), 403, /Hammer\+/);
  const done = ok(await buy('Steve', 'wings/angel'));
  assert.deepEqual(done.bought, { key: 'wings/angel', name: 'Skrzydła: Anielskie', price: 700, hammers: 300 });
  assert.equal(done.shop.hammers, 300);
  assert.equal(entry(done.shop, 'wings/angel').owned, true);
  assert.deepEqual(done.shop.history.map((l) => [l.d, l.why, l.text]), [[-700, 'buy', 'Skrzydła: Anielskie'], [1000, 'gift', 'Prezent od Hammer Launchera']]);
  refused(await buy('Steve', 'wings/angel'), 409, /Masz już/);
  refused(await buy('Steve', 'wings/nope'), 404, /nie ma już w sklepie/);
  // (800, unless the fox is today's „Okazja dnia”)
  const fox = shop.dealOf()?.key === 'pet/fox' ? shop.dealOf().price : 800;
  refused(await buy('Steve', 'pet/fox'), 402, new RegExp(`Brakuje Ci ${fox - 300} 🔨`));
  // worn without Hammer+, seen by other players, in Hammer Client's unlocked list
  ok(await wear('Steve', { cape: null, cosmetics: { wings: 'angel' } }));
  refused(await wear('Steve', { cape: null, cosmetics: { wings: 'dragon' } }), 403, /Hammer\+/);
  const looks = ok(await call('GET', `/api/launcher/capes?uuids=${MC.Steve}`));
  assert.equal(looks.looks[MC.Steve].wings, 'angel');
  const items = ok(await call('GET', '/api/launcher/items', { headers: mcToken('Steve') }));
  assert.deepEqual(items.unlocked.wings, ['angel']);
  // a launcher from before the shop lists it like an item on a code: a 10-hex id, type cosmetic, a slot it knows
  const listed = items.items.find((i) => i.shop);
  assert.deepEqual({ id: listed.id, name: listed.name, type: listed.type, slot: listed.slot, ref: listed.ref, until: listed.until }, { id: shop.virtualId('wings/angel'), name: 'Skrzydła: Anielskie', type: 'cosmetic', slot: 'wings', ref: 'angel', until: null });
  assert.ok(logs.includes('bought Steve wings/angel'));
  // somebody else's wallet is somebody else's
  assert.equal(ok(await shopOf('Alex')).shop.hammers, 0);
});

test('emotes and trails: bought ones work without Hammer+ – a sky is no longer sold, one bought before still counts', async () => {
  give('Alex', 1000);
  const emote = (nick, id) => call('POST', '/api/launcher/emote', { body: { emote: id }, headers: sessionOf(nick) });
  refused(await emote('Alex', 'guitar'), 403, /„Gitara” jest w Hammer\+ .+ albo kup to w Sklepie/);
  ok(await buy('Alex', 'emote/guitar'));
  ok(await emote('Alex', 'guitar'));
  refused(await wear('Alex', { cape: null, cosmetics: { trail: 'rainbow' } }), 403, /„Tęcza” jest w Hammer\+/);
  ok(await buy('Alex', 'trail/rainbow'));
  ok(await wear('Alex', { cape: null, cosmetics: { trail: 'rainbow' } }));
  // skies are part of Hammer Client, not cosmetics (the owner, 18 December): not for sale – one owned from before stays
  const before = shop.balanceOf(MC.Alex);
  refused(await buy('Alex', 'sky/sky_neon'), 404, /Tego nie ma już w sklepie/);
  assert.equal(shop.balanceOf(MC.Alex), before, 'nothing taken for the sky');
  shop.prizeThing('test:sky-from-before', { mc: MC.Alex, name: 'Alex' }, 'sky/sky_neon');
  const items = ok(await call('GET', '/api/launcher/items', { headers: mcToken('Alex') }));
  assert.deepEqual({ emotes: items.unlocked.emotes, trail: items.unlocked.trail, skies: items.unlocked.skies }, { emotes: ['guitar'], trail: ['rainbow'], skies: ['sky_neon'] });
  assert.deepEqual(items.items.filter((i) => i.shop).map((i) => i.type).sort(), ['cosmetic', 'emote', 'sky']);
  // a moving cape: the cape check takes it like one unlocked with a code
  give('Alex', 600);
  refused(await wear('Alex', { cape: 'galaxy' }), 403, /„Galaktyka” jest w Hammer\+/);
  ok(await buy('Alex', 'cape/galaxy'));
  assert.equal(ok(await wear('Alex', { cape: 'galaxy' })).cape, 'galaxy');
});

test('item skins: a bought one works without Hammer+ – worn, seen by others, in Hammer Client\'s unlocked list', async () => {
  give('Grumm', 1000);
  refused(await wear('Grumm', { cape: null, cosmetics: { sword: 'sword_fire' } }), 403, /„Ognisty” jest w Hammer\+.*albo kup to w Sklepie/);
  // 450 młotków – or 30 % less on the day „Okazja dnia” falls on this very skin
  const price = shop.priceOf(shop.BUILT_IN.find((e) => e.key === 'sword/sword_fire'));
  assert.ok(price === 450 || price === shop.dealOf()?.price, `${price}`);
  const done = ok(await buy('Grumm', 'sword/sword_fire'));
  assert.deepEqual(done.bought, { key: 'sword/sword_fire', name: 'Skórka miecza: Ognisty', price, hammers: 1000 - price });
  assert.equal(entry(done.shop, 'sword/sword_fire').owned, true);
  ok(await wear('Grumm', { cape: null, cosmetics: { sword: 'sword_fire' } }));
  // only that one: another sword skin, or a bow skin beside it, still needs Hammer+ (or buying it too)
  refused(await wear('Grumm', { cape: null, cosmetics: { sword: 'sword_ice' } }), 403, /Hammer\+/);
  refused(await wear('Grumm', { cape: null, cosmetics: { sword: 'sword_fire', bow: 'bow_fire' } }), 403, /Hammer\+/);
  ok(await wear('Grumm', { cape: null, cosmetics: { sword: 'sword_fire' } }));
  const looks = ok(await call('GET', `/api/launcher/capes?uuids=${MC.Grumm}`));
  assert.deepEqual(looks.looks[MC.Grumm], { sword: 'sword_fire' });
  const items = ok(await call('GET', '/api/launcher/items', { headers: mcToken('Grumm') }));
  assert.deepEqual([items.unlocked.sword, items.unlocked.pickaxe, items.unlocked.bow], [['sword_fire'], [], []]);
  const listed = items.items.find((i) => i.shop);
  assert.deepEqual({ type: listed.type, slot: listed.slot, ref: listed.ref, name: listed.name }, { type: 'cosmetic', slot: 'sword', ref: 'sword_fire', name: 'Skórka miecza: Ognisty' });
  // the owner sets the kind's price in the panel like any other
  assert.deepEqual(shop.settingsJson().kinds.find((k) => k.id === 'itemSkin'), { id: 'itemSkin', name: 'Skórka przedmiotu', price: 450, standard: 450, things: shop.FOR_SALE.filter((e) => codes.ITEM_SKIN_SLOTS.includes(e.kind)).length });
});

test('Hammer+ in the Sklep: worn without buying, bought for good at half the price – stacked with „Okazja dnia”, both shown; the owner\'s switches', async (t) => {
  give('Kaz', 2000);
  plusRunning.add(MC.Kaz);
  t.after(() => {
    plusRunning.delete(MC.Kaz);
    shop.setSettings({ plusPercent: 50, plus: { 'pet/fox': true }, deal: 30, items: { 'pet/minihammer': null } });
  });
  shop.setSettings({ deal: 0 }); // no deal first: the numbers are plain
  const st = ok(await shopOf('Kaz')).shop;
  assert.deepEqual([st.plus, st.plusPercent], [true, 50]);
  // what Hammer+ lends (inPlus: the account wears it) can be bought to stay – half the price, the old one crossed out; a
  // title is lent by nobody (the owner, 27 December: „tytuły kosztują wszystkie”)
  assert.deepEqual([entry(st, 'pet/fox').plus, entry(st, 'pet/fox').inPlus, entry(st, 'pet/fox').price, entry(st, 'pet/fox').was, entry(st, 'pet/fox').plusOff], [true, true, 400, 800, 50]);
  const title = entry(st, 'title/title_legend');
  assert.deepEqual([title.plus, title.inPlus, title.price, title.was, title.plusOff], [false, undefined, 100, 200, 50]);
  assert.equal(entry(ok(await shopOf('Steve')).shop, 'pet/fox').inPlus, undefined, 'without Hammer+ it is only on sale');
  assert.deepEqual([entry(st, 'emote/hug').price, entry(st, 'cape/galaxy').price], [75, 300]);
  // without Hammer+: the normal price, and what it would cost with it
  const plain = ok(await shopOf('Steve')).shop;
  assert.deepEqual([entry(plain, 'pet/minihammer').price, entry(plain, 'pet/minihammer').was, entry(plain, 'pet/minihammer').plusPrice], [800, undefined, 400]);
  // bought with Hammer+: what the launcher showed is what is taken
  const done = ok(await buy('Kaz', 'pet/minihammer'));
  assert.deepEqual([done.bought.price, done.shop.hammers, entry(done.shop, 'pet/minihammer').owned, entry(done.shop, 'pet/minihammer').inPlus], [400, 1600, true, undefined]);
  refused(await buy('Kaz', 'pet/minihammer'), 409, /Masz już ten przedmiot/);

  // „Okazja dnia” and Hammer+ together: one after the other (800 → −30% 560 → −50% 280), both shown
  shop.setSettings({ deal: 30 });
  const today = shop.dealOf();
  const both = entry(ok(await shopOf('Kaz')).shop, today.key);
  assert.deepEqual([both.price, both.was, both.deal, both.plusOff], [Math.max(5, Math.round(today.price / 2 / 5) * 5), today.was, 30, 50]);
  const alone = entry(ok(await shopOf('Steve')).shop, today.key);
  assert.deepEqual([alone.price, alone.was, alone.deal, alone.plusPrice], [today.price, today.was, 30, both.price]);

  // The owner's switches: another percent (0 = none), what is free with Hammer+ – in the panel over HTTP
  refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plusPercent: 95 } }), 400, /Zniżka z Hammer\+ \(procent\): liczba od 0 do 90/);
  refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plus: { 'pet/nobody': true } } }), 400, /Nie ma takiej rzeczy/);
  refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plus: { 'pet/bee': 'tak' } } }), 400, /true albo false/);
  refused(await call('PUT', '/api/admin/shop/settings', { who: ADMIN, body: { plusPercent: 10 } }), 403, /.+/);
  const saved = ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plusPercent: 25, plus: { 'pet/bee': true, 'pet/fox': false }, deal: 0 } }));
  assert.deepEqual([saved.plusPercent, saved.plusStandard], [25, 50]);
  const row = (key) => saved.things.find((x) => x.key === key);
  assert.deepEqual([row('pet/bee').plus, row('pet/bee').plusDefault, row('pet/fox').plus, row('pet/fox').plusDefault, row('title/title_legend').plus, row('title/title_legend').plusNever], [true, true, false, true, false, true]);
  assert.ok(logs.some((l) => l.includes(`z Hammer+ −25% · w Hammer+: ${saved.things.filter((t) => t.plus).length} z ${saved.things.length} rzeczy`)), logs.at(-1));
  const after = ok(await shopOf('Kaz')).shop;
  assert.deepEqual([entry(after, 'pet/fox').plus, entry(after, 'pet/fox').inPlus, entry(after, 'pet/fox').price], [false, undefined, 600]);
  assert.deepEqual([shop.plusUnlocked().pet.includes('fox'), shop.plusUnlocked().pet.length], [false, saved.things.filter((x) => x.kind === 'pet').length - 1]);
  // only the switches that differ from the code's default are stored
  assert.deepEqual(webStore.shop().plusSet, { 'pet/fox': false });
  ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plusPercent: 0 } }));
  const none = ok(await shopOf('Kaz')).shop;
  assert.deepEqual([entry(none, 'pet/fox').price, entry(none, 'pet/fox').was, entry(none, 'pet/fox').plusOff], [800, undefined, undefined]);
  assert.equal(entry(ok(await shopOf('Steve')).shop, 'pet/fox').plusPrice, undefined, 'no Hammer+ price when it saves nothing');
  // a thing with a price of its own: Hammer+ takes its percent off that price
  ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { plusPercent: 50, items: { 'pet/minihammer': 123 } } }));
  assert.equal(shop.priceFor(shop.BUILT_IN.find((e) => e.key === 'pet/minihammer'), Date.now(), true), 60);
});

test('the daily młotki: only with an active Hammer+, once a Polish day', async () => {
  refused(await claim('Notch'), 403, /aktywnym Hammer\+/);
  plusRunning.add(MC.Notch);
  const before = ok(await shopOf('Notch')).shop;
  assert.deepEqual([before.plus, before.daily.available, before.daily.claimed], [true, true, false]);
  const got = ok(await claim('Notch'));
  assert.equal(got.claimed, 10);
  assert.deepEqual([got.shop.hammers, got.shop.daily.available, got.shop.daily.claimed], [10, false, true]);
  refused(await claim('Notch'), 409, /już odebrane/);
  // the next Polish day it is there again – and a day is the Polish one, not UTC's
  const now = Date.now();
  assert.deepEqual(shop.claim({ mc: MC.Notch, name: 'Notch' }, { plus: true, now: now + 86_400_000 }), { amount: 10, hammers: 20 });
  assert.equal(shop.dayOf(Date.UTC(2026, 11, 14, 22, 59)), '2026-12-14');
  assert.equal(shop.dayOf(Date.UTC(2026, 11, 14, 23, 0)), '2026-12-15'); // midnight in Poland (winter: UTC+1)
  assert.equal(shop.untilMidnight(Date.UTC(2026, 11, 14, 22, 0)), 3600_000);
  plusRunning.delete(MC.Notch);
});

test('a pack bought by card from the launcher: no Discord sign-in, the młotki land once', async () => {
  refused(await checkout('Jeb', 'p999'), 400, /Nie ma już takiej paczki/);
  const opened = ok(await checkout('Jeb', 'p2500'));
  assert.match(opened.url, /^https:\/\/checkout\.stripe\.com\//);
  const order = webStore.getOrder(opened.order);
  assert.deepEqual({ kind: order.kind, userId: order.userId, amount: order.amount, hammers: order.hammers, item: order.items[0].name }, { kind: 'hammers', userId: `mc:${MC.Jeb}`, amount: 2200, hammers: { pack: 'p2500', amount: 2500, mc: MC.Jeb, nick: 'Jeb' }, item: '2500 młotków – Jeb' });
  const id = opened.url.split('/').pop();
  // not paid yet: nothing in the wallet, the page says „pending”
  assert.equal(ok(await shopOf('Jeb', '?check=1')).shop.hammers, 0);
  assert.deepEqual(ok(await call('POST', '/api/shop/hammers/verify', { body: { sessionId: id } })), { paid: false, status: 'pending', hammers: 2500, nick: 'Jeb' });
  fakes.pay(id);
  // the launcher asks (check=1): Stripe says paid → the młotki are there
  const after = ok(await shopOf('Jeb', '?check=1')).shop;
  assert.equal(after.hammers, 2500);
  assert.deepEqual(after.history.map((l) => [l.d, l.why, l.text]), [[2500, 'pack', 'Paczka 2500 młotków']]);
  // the page the buyer comes back to, the webhook again, another check: still one pack
  assert.deepEqual(ok(await call('POST', '/api/shop/hammers/verify', { body: { sessionId: id } })), { paid: true, status: 'paid', hammers: 2500, nick: 'Jeb' });
  assert.equal(shop.creditOrder(webStore.getOrder(opened.order)), null);
  assert.equal(ok(await shopOf('Jeb', '?check=1')).shop.hammers, 2500);
  const paid = webStore.getOrder(opened.order);
  assert.equal(paid.status, 'paid');
  assert.ok(paid.hammers.creditedAt);
  // a payment that is somebody's Hammer+ is not answered here
  refused(await call('POST', '/api/shop/hammers/verify', { body: { sessionId: 'cs_nope' } }), 404, /Nie znaleziono/);
  // the price list for the /mlotki page
  const list = ok(await call('GET', '/api/shop/hammers'));
  assert.deepEqual([list.ready, list.packs.length, list.currency, list.daily, list.plusPercent], [true, 3, 'pln', 10, 50]);
  // the panel's order list names the Minecraft account
  const row = ok(await call('GET', '/api/admin/orders', { who: OWNER })).orders.find((o) => o.id === opened.order);
  assert.deepEqual([row.kind, row.plusNick, row.status], ['hammers', 'Jeb', 'paid']);
});

test('a priced item on a code is sold in the shop: limited pieces, numbered, not part of Hammer+', async () => {
  const item = codes.addItem({ code: 'OGKORONA', name: 'Korona założycieli', type: 'cosmetic', slot: 'hat', ref: 'crown', maxPeople: 2, og: true, price: 500 }, OWNER.id);
  const key = `item/${item.id}`;
  plusRunning.add(MC.Jeb);
  const listed = entry(ok(await shopOf('Jeb')).shop, key);
  assert.deepEqual({ kind: listed.kind, name: listed.name, price: listed.price, og: listed.og, total: listed.total, left: listed.left, owned: listed.owned, plus: listed.plus }, { kind: 'exclusive', name: 'Korona założycieli', price: 500, og: true, total: 2, left: 2, owned: false, plus: false });
  const done = ok(await buy('Jeb', key));
  assert.equal(done.bought.hammers, 2000);
  assert.equal(done.bought.item.n, 1);
  assert.equal(entry(done.shop, key).owned, true);
  assert.equal(entry(done.shop, key).left, 1);
  // the same crown through the catalogue is „owned” now too – nobody pays twice for one thing
  assert.equal(entry(done.shop, 'hat/crown').owned, true);
  refused(await buy('Jeb', 'hat/crown'), 409, /Masz już/);
  // a second buyer takes the last piece; the third hears it is gone – and keeps the młotki
  give('Steve', 500);
  assert.equal(ok(await buy('Steve', key)).bought.item.n, 2);
  give('Alex', 1000);
  const alexBefore = ok(await shopOf('Alex')).shop;
  assert.equal(entry(alexBefore, key).locked, 'Wyprzedane.');
  refused(await buy('Alex', key), 410, /Wszystkie sztuki/);
  assert.equal(ok(await shopOf('Alex')).shop.hammers, alexBefore.hammers);
  // the code still works for nobody new (the limit is one), and the panel counts what was bought
  const row = codes.itemRow(codes.findItem(item.id));
  assert.deepEqual([row.price, row.bought, row.owners], [500, 2, 2]);
  // switched off: gone from the shelves for who does not have it, still there for who does
  codes.updateItem(item.id, { active: false });
  assert.equal(entry(ok(await shopOf('Alex')).shop, key), undefined);
  assert.equal(entry(ok(await shopOf('Jeb')).shop, key).owned, true);
  // an item without a price never shows
  const plain = codes.addItem({ code: 'TYLKOKOD', name: 'Tylko na kod', type: 'emote', emote: 'dab' }, OWNER.id);
  assert.equal(entry(ok(await shopOf('Jeb')).shop, `item/${plain.id}`), undefined);
  refused(await buy('Jeb', `item/${plain.id}`), 404, /nie ma już w sklepie/);
  assert.throws(() => codes.addItem({ code: 'ZLACENA', name: 'Zła cena', type: 'emote', emote: 'dab', price: 0 }, OWNER.id), /Cena w sklepie/);
  plusRunning.delete(MC.Jeb);
});

test('the panel: packs, prices, the gift and „Daj młotki” – the owner only', async () => {
  refused(await call('PUT', '/api/admin/shop/packs', { who: ADMIN, body: { packs: [] } }), 403, /właściciel/i);
  refused(await call('POST', '/api/admin/shop/grant', { who: ADMIN, body: { nick: 'Steve', amount: 5 } }), 403, /właściciel/i);
  const seen = ok(await call('GET', '/api/admin/shop', { who: ADMIN }));
  assert.equal(seen.canEdit, false);
  const first = ok(await call('GET', '/api/admin/shop', { who: OWNER }));
  assert.deepEqual([first.canEdit, first.standardPacks, first.daily, first.deal, first.kinds.length, first.things.length], [true, true, 10, 30, 26, shop.FOR_SALE.length]);
  assert.ok(!first.things.some((x) => x.key.startsWith('sky/')), 'skies are not in the price list');
  assert.ok(first.stats.wallets >= 4 && first.stats.spent >= 700 && first.top.length && first.recent.length);

  // packs
  refused(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [{ hammers: 500, price: 10 }] } }), 400, /co najmniej/);
  refused(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [{ hammers: 500, price: 500 }, { hammers: 500, price: 900 }] } }), 400, /Dwie paczki/);
  const packs = ok(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [{ hammers: 3000, price: 2500 }, { hammers: 500, price: 500 }] } })).packs;
  assert.deepEqual(packs.map((p) => [p.id, p.hammers, p.text, p.bonus]), [['p500', 500, '5,00 zł', 0], ['p3000', 3000, '25,00 zł', 20]]);
  assert.deepEqual(ok(await shopOf('Steve')).shop.packs.map((p) => p.id), ['p500', 'p3000']);
  refused(await checkout('Steve', 'p1000'), 400, /Nie ma już takiej paczki/);
  assert.equal(ok(await call('PUT', '/api/admin/shop/packs', { who: OWNER, body: { packs: [] } })).packs.length, 3);

  // prices by kind, one thing's own price, a thing off the shelf, the gift, the deal off
  refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { kinds: { car: 5 } } }), 400, /Nieznany rodzaj/);
  refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { daily: 5000 } }), 400, /od 0 do 1000/);
  const saved = ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { daily: 25, deal: 0, kinds: { pet: 900 }, items: { 'pet/bee': 450, 'hat/santa': 0 } } }));
  assert.deepEqual([saved.daily, saved.deal, saved.today, saved.kinds.find((k) => k.id === 'pet').price], [25, 0, null, 900]);
  const s = ok(await shopOf('Notch')).shop;
  assert.deepEqual([s.daily.amount, s.deal, entry(s, 'pet/fox').price, entry(s, 'pet/bee').price, entry(s, 'hat/santa')], [25, null, 900, 450, undefined]);
  refused(await buy('Notch', 'hat/santa'), 404, /nie ma już w sklepie/);
  // back to the kind's price
  ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { deal: 30, daily: 10, kinds: { pet: 800 }, items: { 'pet/bee': null, 'hat/santa': null } } }));
  const back = ok(await shopOf('Notch')).shop;
  assert.equal(entry(back, 'hat/santa').was ?? entry(back, 'hat/santa').price, 350);
  assert.ok(logs.some((l) => /Paczki młotków: 500 🔨 – 5,00 zł/.test(l)) && logs.some((l) => /25 🔨 dziennie z Hammer\+/.test(l)));

  // „Okazja dnia”: the owner picks the thing – until changed or only for today; a thing not on sale is refused
  const settings = (body) => call('PUT', '/api/admin/shop/settings', { who: OWNER, body });
  refused(await settings({ dealPick: { key: 'pet/wolf' } }), 400, /Nie ma takiej rzeczy/);
  refused(await settings({ items: { 'hat/santa': 0 }, dealPick: { key: 'hat/santa' } }), 400, /nie jest w sprzedaży/);
  refused(await call('PUT', '/api/admin/shop/settings', { who: ADMIN, body: { dealPick: { key: 'pet/bee' } } }), 403, /.+/);
  const picked = ok(await settings({ deal: 30, dealPick: { key: 'wings/phoenix', today: false } }));
  assert.deepEqual([picked.dealPick.key, picked.dealPick.today, picked.dealPick.holds, picked.today.key, picked.today.picked], ['wings/phoenix', false, true, 'wings/phoenix', true]);
  assert.equal(ok(await shopOf('Steve')).shop.deal.key, 'wings/phoenix', 'the launcher gets the picked deal');
  assert.equal(shop.dealOf(Date.now() + 864e5).key, 'wings/phoenix', 'until changed: tomorrow too');
  assert.ok(logs.some((l) => /okazja dnia: .+ \(aż do zmiany\)/.test(l)));
  const onlyToday = ok(await settings({ dealPick: { key: 'pet/bee', today: true } }));
  assert.deepEqual([onlyToday.today.key, onlyToday.dealPick.today], ['pet/bee', true]);
  assert.equal(shop.dealOf(Date.now() + 2 * 864e5).picked, false, 'only today: another day has its random thing');
  // a picked thing taken off the shelf later: the day falls back to a random thing
  ok(await settings({ dealPick: { key: 'pet/bee', today: false } }));
  ok(await settings({ items: { 'pet/bee': 0 } }));
  assert.equal(shop.dealOf().picked, false);
  const random = ok(await settings({ items: { 'pet/bee': null }, dealPick: { key: null } }));
  assert.deepEqual([random.dealPick, random.today.picked], [null, false]);
  assert.ok(logs.some((l) => /okazja dnia: losowa rzecz/.test(l)));

  // „Daj młotki”: by nick (Mojang says which account), a minus takes – never below zero
  refused(await call('POST', '/api/admin/shop/grant', { who: OWNER, body: { nick: 'Steve', amount: 0 } }), 400, /Ile młotków/);
  refused(await call('POST', '/api/admin/shop/grant', { who: OWNER, body: { nick: 'NieMaTakiego', amount: 5 } }), 400, /./);
  const balance = shop.balanceOf(MC.Steve);
  const given = ok(await call('POST', '/api/admin/shop/grant', { who: OWNER, body: { nick: 'steve', amount: 250, note: 'Nagroda w konkursie' } }));
  assert.deepEqual([given.amount, given.hammers, given.nick, given.wallet.ledger[0].text], [250, balance + 250, 'Steve', 'Nagroda w konkursie']);
  const taken = ok(await call('POST', '/api/admin/shop/grant', { who: OWNER, body: { nick: 'Steve', amount: -100000 } }));
  assert.deepEqual([taken.amount, taken.hammers], [-(balance + 250), 0]);
  refused(await call('POST', '/api/admin/shop/grant', { who: OWNER, body: { nick: 'Steve', amount: -5 } }), 409, /nie ma żadnych młotków/);
  const wallet = ok(await call('GET', '/api/admin/shop/wallet?nick=Steve', { who: OWNER }));
  assert.deepEqual([wallet.account.nick, wallet.wallet.hammers, wallet.wallet.owned.some((o) => o.name === 'Skrzydła: Anielskie')], ['Steve', 0, true]);
  assert.ok(logs.some((l) => /250 młotków\*\* dla `Steve`/.test(l)));
});

test('Hammer AI: młotki for a player as a card, the shop in the panel state', () => {
  const ctx = { currency: () => 'pln', actions: [], pings: null };
  assert.match(agentActions.prepare('daj_mlotki', { nick: 'x', ile: 5, powod: '' }, ctx), /nick Minecraft/);
  assert.match(agentActions.prepare('daj_mlotki', { nick: 'Steve', ile: 0, powod: '' }, ctx), /Ile młotków/);
  agentActions.prepare('daj_mlotki', { nick: 'Steve', ile: 500, powod: 'Nagroda w konkursie' }, ctx);
  assert.deepEqual(ctx.actions.at(-1).fields, { nick: 'Steve', amount: 500, note: 'Nagroda w konkursie' });
  assert.equal(ctx.actions.at(-1).type, 'hammers');
  const state = agentActions.panelState(ctx).sklep;
  assert.deepEqual(state.paczki_mlotkow.map((p) => [p.mlotki, p.cena]), [[1000, 10], [2500, 22], [5000, 40]]);
  assert.equal(state.mlotki_dziennie_z_hammer_plus, 10);
  assert.match(state.ceny_standardowe, /200: Tytuł nad nickiem, Graffiti .*300: .*Poza.*400: .*Chód.*450: .*Wejście z efektem.*500: .*Elytra, Na łódkę, Na konia.*700: Skrzydła/);
  assert.match(state.ceny_rzeczy, /dzial_panelu "sklep"/, 'stan_panelu stays short – the whole price list is one area away');
  assert.equal(typeof state.okazja_dnia.wybrana_recznie, 'boolean');
  // own prices are listed in the short state, a thing without one is not
  shop.setSettings({ items: { 'pet/bee': 950, 'hat/santa': 0 } });
  const name = (key) => shop.adminJson('pln').things.find((t) => t.key === key).name;
  const own = agentActions.panelState(ctx).sklep.ceny_wlasne;
  assert.deepEqual([own[name('pet/bee')], own[name('hat/santa')], name('wings/angel') in own], [950, 0, false]);
  // dzial_panelu "sklep": every thing with its price, whole JSON within the answer's limit
  const area = agentMore.prepare('dzial_panelu', { dzial: 'sklep' }, ctx);
  assert.ok(area.length <= agentMore.SHOP_LIMIT, `${area.length}`);
  // (grouped by kind and price, each said once, a star on what Hammer+ does not lend: { 'Zwierzak': ['800: Lisek, Smoczek, …', '950: Pszczółka'], 'Tytuł nad nickiem': ['200: Legenda*, …'] })
  const lines = Object.entries(JSON.parse(area).sklep.ceny_rzeczy).flatMap(([kind, list]) => list.flatMap((l) => {
    const [, price, names] = l.match(/^(\d+(?: \(nie w sprzedaży\))?): (.+)$/);
    // (kinds with the very same list share a line: „Skórka miecza / Skórka kilofa …”; „Koszulka / bluza” is one kind)
    return kind.split(/ \/ (?=[A-ZŁŚŻ])/).flatMap((k) => names.split(', ').map((thing) => `${k}: ${thing.replace('*', '')} = ${price}`));
  }));
  assert.equal(JSON.parse(area).skrocone, undefined, 'nothing is cut off');
  assert.equal(lines.length, shop.adminJson('pln').things.length, 'every thing, none cut off');
  assert.ok(lines.includes(`${name('pet/bee')} = 950`));
  assert.match(area, /950: Pszczółka"/);
  assert.match(area, /Kreator peleryny, Własna peleryna z obrazka"/);
  assert.match(area, /Legenda\*/, 'a title is never lent');
  assert.deepEqual([agentActions.panelState(ctx).sklep.w_hammer_plus, JSON.parse(area).sklep.przekuwanie], [`${shop.settingsJson().things.filter((t) => t.plus).length} z ${shop.FOR_SALE.length} rzeczy (bez tytułów i limitowanych)`, 'kolor 100, blask 100, efekt blasku 75, cząsteczki 150, napis 50, krój pisma 50, drugi napis 75, trzeci napis 100, imię zwierzaka 100']);
  assert.ok(lines.includes(`${name('hat/santa')} = 0 (nie w sprzedaży)`));
  assert.ok(lines.every((l) => / = \d+/.test(l)));
  shop.setSettings({ items: { 'pet/bee': null, 'hat/santa': null } });
  assert.equal(agentActions.panelState(ctx).sklep.ceny_wlasne, 'brak – każda rzecz kosztuje cenę standardową swojego rodzaju');
});

test('Hammer AI: a creator code with młotki for the creator and packs as a card', () => {
  const ctx = { currency: () => 'pln', actions: [], pings: null };
  const input = {
    rodzaj: 'creator', kod: 'jarvis15', rabat_procent: 15, limit_uzyc: 100, dni_waznosci: 0, plany: [], na_hammer_plus: true, na_mlotki: true, paczki: ['1000', '5 000 młotków', 'p777'],
    nagroda_mlotki: 150, nagroda_procent: 0, nick_minecraft: 'Notch', tworca: 'StreamerPL', discord_tworcy: '@streamerpl', tiktok: '@streamerpl', twitch: '', kick: '', youtube: '', raz_na_osobe: true, tylko_pierwszy_zakup: false,
  };
  assert.match(agentActions.prepare('kod_rabatowy', input, ctx), /Kod twórcy JARVIS15: −15% na Hammer\+, młotki i oferty, twórca dostaje 150 🔨 za zakup/);
  const card = ctx.actions.at(-1);
  assert.equal(card.type, 'promo');
  assert.deepEqual(card.packs, [{ id: 'p1000', hammers: 1000 }, { id: 'p2500', hammers: 2500 }, { id: 'p5000', hammers: 5000 }]);
  assert.deepEqual(
    { plus: card.fields.plus, hammers: card.fields.hammers, packs: card.fields.packs, creatorNick: card.fields.creatorNick, rewardType: card.fields.rewardType, rewardValue: card.fields.rewardValue, creatorDiscord: card.fields.creatorDiscord },
    { plus: true, hammers: true, packs: [], creatorNick: 'Notch', rewardType: 'fixed', rewardValue: 150, creatorDiscord: 'streamerpl' },
  );
  assert.equal(card.fields.offers, true, 'a creator code works on everything – the packs asked for are not a limit');
  // a part of what was paid instead; a creator code still works on everything, whatever is asked
  assert.match(agentActions.prepare('kod_rabatowy', { ...input, kod: 'JARVIS20', na_hammer_plus: false, paczki: [], nagroda_mlotki: 0, nagroda_procent: 20 }, ctx), /na Hammer\+, młotki i oferty, twórca dostaje 20% kwoty w młotkach/);
  assert.deepEqual([ctx.actions.at(-1).fields.plus, ctx.actions.at(-1).fields.packs, ctx.actions.at(-1).fields.rewardType, ctx.actions.at(-1).fields.rewardValue], [true, [], 'percent', 20]);
  // what it refuses – with what to do next, and no card
  const cards = ctx.actions.length;
  assert.match(agentActions.prepare('kod_rabatowy', { ...input, kod: 'JARVIS30', nick_minecraft: '' }, ctx), /potrzebny jest jego nick z Minecrafta/);
  assert.match(agentActions.prepare('kod_rabatowy', { ...input, kod: 'JARVIS30', nagroda_procent: 10 }, ctx), /Wybierz jedną nagrodę/);
  assert.match(agentActions.prepare('kod_rabatowy', { ...input, kod: 'JARVIS30', nagroda_mlotki: 0, nagroda_procent: 150 }, ctx), /najwyżej 100/);
  assert.match(agentActions.prepare('kod_rabatowy', { ...input, rodzaj: 'promo', tworca: '', kod: 'JARVIS30', na_hammer_plus: false, na_mlotki: false }, ctx), /Kod musi na coś działać/);
  assert.equal(ctx.actions.length, cards);
  // a promo code never carries a reward; old-style calls (Hammer+ only) still make the same card
  agentActions.prepare('kod_rabatowy', { ...input, rodzaj: 'promo', kod: 'ZWYKLY10', tworca: '', na_mlotki: false, paczki: [] }, ctx);
  assert.deepEqual([ctx.actions.at(-1).fields.kind, ctx.actions.at(-1).fields.rewardType, ctx.actions.at(-1).fields.creatorNick, ctx.actions.at(-1).fields.plus, ctx.actions.at(-1).fields.hammers], ['promo', 'none', '', true, false]);
});

test('Hammer AI: a code with its own percent for a plan and a pack – the card, what the tool refuses, the panel state', () => {
  const before = webStore.plusPlans();
  webStore.setPlusPlans([{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1500 }, { id: 'pinf', name: 'Hammer+ na zawsze', days: 0, price: 7900 }]);
  try {
    const ctx = { currency: () => 'pln', actions: [], pings: null };
    const input = {
      rodzaj: 'promo', kod: 'swieta10', rabat_procent: 10, rabaty_planow: ['Hammer+ na zawsze=25'], rabaty_paczek: ['1000=5', '5 000 młotków: 15%'], limit_uzyc: 0, dni_waznosci: 0, plany: [], na_hammer_plus: true, na_mlotki: true, paczki: [],
      nagroda_mlotki: 0, nagroda_procent: 0, nick_minecraft: '', tworca: '', discord_tworcy: '', tiktok: '', twitch: '', kick: '', youtube: '', raz_na_osobe: true, tylko_pierwszy_zakup: false,
    };
    // The main percent stays in `value`; the own ones go to the card as the panel's API takes them.
    assert.match(agentActions.prepare('kod_rabatowy', input, ctx), /Kod promocyjny SWIETA10: −10% na Hammer\+ i młotki \(osobno: Hammer\+ na zawsze −25%, paczka 1000 −5%, paczka 5000 −15%\)/);
    const card = ctx.actions.at(-1);
    assert.deepEqual([card.type, card.fields.value, card.fields.percents, card.fields.plans, card.fields.packs], ['promo', 10, { plans: { pinf: 25 }, packs: { p1000: 5, p5000: 15 } }, [], []]);
    // a plan by its id, a minus and a percent sign in the number, a pack by its id; limited to those products
    agentActions.prepare('kod_rabatowy', { ...input, kod: 'SWIETA11', plany: ['pinf'], paczki: ['2500'], rabaty_planow: ['pinf: −30%'], rabaty_paczek: ['p2500 -> 7'] }, ctx);
    assert.deepEqual([ctx.actions.at(-1).fields.percents, ctx.actions.at(-1).fields.plans, ctx.actions.at(-1).fields.packs], [{ plans: { pinf: 30 }, packs: { p2500: 7 } }, ['pinf'], ['p2500']]);
    // no own percents: empty lists, or a call made the old way – without the two lists at all
    const { rabaty_planow: _plans, rabaty_paczek: _packs, ...old } = input;
    for (const plain of [{ ...input, rabaty_planow: [], rabaty_paczek: [] }, old]) {
      const said = agentActions.prepare('kod_rabatowy', { ...plain, kod: 'SWIETA12' }, ctx);
      assert.match(said, /Kod promocyjny SWIETA12: −10% na Hammer\+ i młotki/);
      assert.doesNotMatch(said, /osobno/);
      assert.deepEqual(ctx.actions.at(-1).fields.percents, { plans: {}, packs: {} });
    }
    // What it refuses – each with what to do next, and no card.
    const cards = ctx.actions.length;
    const refuses = (change, why) => assert.match(agentActions.prepare('kod_rabatowy', { ...input, kod: 'SWIETA13', ...change }, ctx), why);
    refuses({ rabaty_planow: ['na zawsze 25'] }, /Nie rozumiem „na zawsze 25” – własny rabat zapisz jako "plan=procent"/);
    refuses({ rabaty_paczek: ['tysiąc'] }, /Nie rozumiem „tysiąc” – własny rabat zapisz jako "liczba młotków=procent"/);
    refuses({ rabaty_planow: ['Hammer+ na zawsze=95'] }, /procent od 1 do 90/);
    refuses({ rabaty_paczek: ['1000=0'] }, /procent od 1 do 90/);
    refuses({ rabaty_planow: ['Hammer+ na rok=20'] }, /Nie ma planu Hammer\+ „Hammer\+ na rok”/);
    refuses({ rabaty_paczek: ['777=20'] }, /Nie ma paczki młotków „777”/);
    refuses({ plany: ['p30'], rabaty_planow: ['pinf=25'] }, /Plan „Hammer\+ na zawsze” ma własny rabat, ale kod na niego nie działa – dodaj go do „plany”/);
    refuses({ paczki: ['2500'], rabaty_paczek: ['1000=5'] }, /Paczka 1000 młotków ma własny rabat, ale kod na nią nie działa – dodaj ją do „paczki”/);
    refuses({ na_hammer_plus: false, rabaty_paczek: [] }, /Plan „Hammer\+ na zawsze” ma własny rabat, ale kod nie działa na Hammer\+/);
    refuses({ na_mlotki: false, rabaty_planow: [] }, /Paczka 1000 młotków ma własny rabat, ale kod nie działa na paczki młotków/);
    assert.equal(ctx.actions.length, cards);

    // The panel state the AI reads: the range, the main percent and each product's own – only for a code where they differ.
    codes.addPromo({ code: 'SWIETA10', ...card.fields, percent: card.fields.value }, OWNER.id, { currency: 'pln' });
    codes.addPromo({ code: 'ROWNO20', percent: 20, plus: true, hammers: true }, OWNER.id, { currency: 'pln' });
    const listed = agentActions.panelState(ctx).kody_rabatowe;
    const mixed = listed.find((c) => c.kod === 'SWIETA10');
    assert.deepEqual([mixed.rabat, mixed.rabat_glowny, mixed.dziala_na], ['−5% do −25%', '−10%', 'Hammer+ i paczki młotków']);
    assert.deepEqual(mixed.rabaty_produktow, { 'Hammer+ na 30 dni': '−10%', 'Hammer+ na zawsze': '−25%', 'paczka 1000': '−5%', 'paczka 2500': '−10%', 'paczka 5000': '−15%' });
    const even = listed.find((c) => c.kod === 'ROWNO20');
    assert.deepEqual([even.rabat, 'rabat_glowny' in even, 'rabaty_produktow' in even], ['−20%', false, false]);
    // …and the tool tells the model about the two lists (every provider gets them as plain lists of text)
    const tool = agentActions.TOOLS.find((t) => t.name === 'kod_rabatowy');
    assert.deepEqual([tool.input_schema.properties.rabaty_planow.type, tool.input_schema.properties.rabaty_paczek.items.type, tool.input_schema.required.includes('rabaty_planow'), tool.input_schema.required.includes('rabaty_paczek')], ['array', 'string', true, true]);
  } finally {
    codes.removePromo('SWIETA10');
    codes.removePromo('ROWNO20');
    webStore.setPlusPlans(before);
  }
});

test('„Wspieraj twórcę”: a creator code typed in the Sklep – prices stay, the creator gets 10% of every purchase for 14 days', async () => {
  const support = (nick, body) => call('POST', '/api/launcher/shop/support', { body, headers: sessionOf(nick) });
  codes.addPromo({ code: 'KAZGRA', kind: 'creator', percent: 10, hammers: true, creatorName: 'KazGra', creatorNick: 'Kaz', creatorMc: MC.Kaz }, OWNER.id, { currency: 'pln' });
  codes.addPromo({ code: 'BEZKONTA', kind: 'creator', percent: 10, creatorName: 'Ktoś' }, OWNER.id, { currency: 'pln' });
  codes.addPromo({ code: 'ZWYKLY5', percent: 5, plus: true }, OWNER.id, { currency: 'pln' });
  try {
    // A new account supports nobody; the launcher learns the terms.
    let s = ok(await shopOf('Grumm')).shop;
    assert.deepEqual([s.support, s.supportEnded, s.supportPercent, s.supportDays], [null, null, 10, 14]);
    // What is refused – and pointed elsewhere.
    refused(await call('POST', '/api/launcher/shop/support', { body: { code: 'KAZGRA' } }), 401, /Sesja launchera/);
    refused(await support('Grumm', { code: '  ' }), 400, /Wpisz kod twórcy/);
    refused(await support('Grumm', { code: 'NIEMATAKIEGO' }), 404, /Nie ma takiego kodu twórcy/);
    refused(await support('Grumm', { code: 'zwykly5' }), 409, /kod promocyjny, nie kod twórcy/);
    refused(await support('Grumm', { code: 'BEZKONTA' }), 409, /konta Minecraft/);
    refused(await support('Kaz', { code: 'KAZGRA' }), 409, /To Twój kod twórcy/);
    // Typed in any case, with spaces: the account supports KazGra for 14 days.
    const now = Date.now();
    const got = ok(await support('Grumm', { code: ' kazgra ' }));
    assert.deepEqual([got.support.code, got.support.creator, got.support.until - got.support.since], ['KAZGRA', 'KazGra', 14 * 86_400_000]);
    assert.ok(got.support.since >= now - 1000 && got.support.since <= Date.now());
    assert.deepEqual(got.shop.support, got.support);

    // A purchase: the buyer pays the usual price, the creator gets 10% of it (rounded down) as new młotki.
    give('Grumm', 3000);
    s = ok(await shopOf('Grumm')).shop;
    const first = s.catalogue.find((e) => !e.plus && !e.owned && e.price > 0);
    const kazBefore = shop.balanceOf(MC.Kaz);
    const start = shop.balanceOf(MC.Grumm);
    const { bought } = ok(await buy('Grumm', first.key));
    assert.equal(bought.price, first.price, 'the price did not change');
    assert.equal(shop.balanceOf(MC.Grumm), start - first.price);
    assert.equal(shop.balanceOf(MC.Kaz) - kazBefore, Math.floor(first.price / 10));
    assert.deepEqual(bought.support, { amount: Math.floor(first.price / 10), creator: 'KazGra', code: 'KAZGRA' });
    // the creator's wallet history says where the młotki came from
    assert.deepEqual([shop.walletOf(MC.Kaz).ledger[0].why, shop.walletOf(MC.Kaz).ledger[0].text], ['support', 'Wsparcie od widza – kod KAZGRA']);

    // With Hammer+ the thing costs less – the creator's part is counted from what was really paid.
    plusRunning.add(MC.Grumm);
    s = ok(await shopOf('Grumm')).shop;
    const second = s.catalogue.find((e) => !e.plus && !e.owned && e.plusOff && e.key !== first.key);
    const kazMid = shop.balanceOf(MC.Kaz);
    const before = shop.balanceOf(MC.Grumm);
    ok(await buy('Grumm', second.key));
    const paid = before - shop.balanceOf(MC.Grumm);
    assert.ok(paid === second.price && paid < second.was, `${paid} ${second.price} ${second.was}`);
    assert.equal(shop.balanceOf(MC.Kaz) - kazMid, Math.floor(paid / 10));
    plusRunning.delete(MC.Grumm);

    // The code's card in the panel counts it: two purchases, the młotki, one supporter now.
    const row = codes.promoRow(codes.findPromo('KAZGRA'));
    assert.deepEqual([row.support.buys, row.support.hammers, row.support.now], [2, Math.floor(first.price / 10) + Math.floor(paid / 10), 1]);
    assert.equal(codes.promoRow(codes.findPromo('ZWYKLY5')).support, null, 'a promo code has no supporters');

    // After 14 days the support ends by itself – the launcher asks for the code again; nothing more goes to the creator.
    const later = Date.now() + 14 * 86_400_000 + 1000;
    const ended = shop.supportJson(MC.Grumm, later);
    assert.deepEqual([ended.support, ended.supportEnded.code, ended.supportEnded.why], [null, 'KAZGRA', 'time']);
    assert.equal(shop.supportReward({ mc: MC.Grumm, name: 'Grumm' }, 500, later), null);
    assert.equal(shop.supportersOf('KAZGRA', later), 0);
    // A code switched off ends it too.
    codes.findPromo('KAZGRA').active = false;
    assert.equal(shop.supportJson(MC.Grumm).supportEnded.why, 'off');
    codes.findPromo('KAZGRA').active = true;

    // „Przestań wspierać”: the next purchase gives the creator nothing.
    const stopped = ok(await support('Grumm', { stop: true }));
    assert.deepEqual([stopped.support, stopped.shop.support, stopped.shop.supportEnded], [null, null, null]);
    const third = ok(await shopOf('Grumm')).shop.catalogue.find((e) => !e.plus && !e.owned && e.price > 0 && e.price <= shop.balanceOf(MC.Grumm));
    const kazEnd = shop.balanceOf(MC.Kaz);
    const plain = ok(await buy('Grumm', third.key));
    assert.equal(plain.bought.support, undefined);
    assert.equal(shop.balanceOf(MC.Kaz), kazEnd);

    // The owner's settings: the percent (0 = off) and the days; Hammer AI sees them.
    refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { supportPercent: 60 } }), 400, /Wspieraj twórcę – procent dla twórcy/);
    refused(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { supportDays: 0 } }), 400, /ile dni działa kod/);
    const saved = ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { supportPercent: 20, supportDays: 7 } }));
    assert.deepEqual([saved.supportPercent, saved.supportDays], [20, 7]);
    s = ok(await shopOf('Grumm')).shop;
    assert.deepEqual([s.supportPercent, s.supportDays], [20, 7]);
    const ctx = { currency: () => 'pln', actions: [], pings: null };
    assert.deepEqual(agentActions.panelState(ctx).sklep.wspieraj_tworce, { procent_dla_tworcy: 20, dni_dzialania_kodu: 7 });
    ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { supportPercent: 0 } }));
    refused(await support('Grumm', { code: 'KAZGRA' }), 409, /wyłączone/);
    assert.equal(agentActions.panelState(ctx).sklep.wspieraj_tworce, 'wyłączone');
    ok(await call('PUT', '/api/admin/shop/settings', { who: OWNER, body: { supportPercent: 10, supportDays: 14 } }));
    assert.deepEqual(shop.supportTerms(), { percent: 10, days: 14 });

    // The creator's DM tells them about it (only with a Minecraft account for the młotki).
    const { textOf } = require('./helpers/fakeInteraction');
    const creators = require('../src/features/creatorCodes');
    const dm = textOf(creators.detailsCard(guild, codes.findPromo('KAZGRA'), { currency: 'pln', site: base, plans: [], packs: [] }));
    assert.ok(dm.includes('„Wspieraj twórcę”') && dm.includes('**10%**') && dm.includes('14 dni'), dm);
    const none = textOf(creators.detailsCard(guild, codes.findPromo('BEZKONTA'), { currency: 'pln', site: base, plans: [], packs: [] }));
    assert.ok(!none.includes('Wspieraj twórcę'), none);
  } finally {
    plusRunning.delete(MC.Grumm);
    shop.stopSupport({ mc: MC.Grumm });
    for (const c of ['KAZGRA', 'BEZKONTA', 'ZWYKLY5']) codes.removePromo(c);
  }
});

test('the /mlotki page is served, and what the shop keeps survives a restart of the site', async () => {
  const page = await call('GET', '/mlotki');
  assert.equal(page.status, 200);
  assert.match(page.body, /Młotki 🔨/);
  assert.match(page.body, /id="hammer-packs"/);
  const before = { steve: shop.walletRow(MC.Steve), jeb: shop.balanceOf(MC.Jeb) };
  await new Promise((r) => setTimeout(r, 50));
  webStore.flush?.();
  webStore.load();
  assert.equal(shop.balanceOf(MC.Jeb), before.jeb);
  assert.deepEqual(shop.walletRow(MC.Steve).owned.map((o) => o.key), before.steve.owned.map((o) => o.key));
  assert.equal(codes.cosmeticUntil(MC.Steve, 'wings', 'angel'), 0);
});

test('buying says the price the player saw: dearer meanwhile – nothing is taken, cheaper – the lower price', async () => {
  // The launcher says the price the player saw: dearer meanwhile (midnight ended „Okazja dnia”) → nothing is taken before
  // they saw the new one; cheaper → the lower price; no price (an older launcher) → as always.
  const buyAt = (nick, key, price) => call('POST', '/api/launcher/shop/buy', { body: { key, price }, headers: sessionOf(nick) });
  give('Cennik', 2000);
  const wizard = entry(ok(await shopOf('Cennik')).shop, 'hat/wizard').price;
  refused(await buyAt('Cennik', 'hat/wizard', wizard - 1), 409, new RegExp(`^Cena się zmieniła – teraz to ${wizard} młot(ki|ków)\\. Sprawdź i kup jeszcze raz\\.$`));
  assert.equal(shop.balanceOf(MC.Cennik), 2000, 'nothing taken');
  assert.equal(ok(await buyAt('Cennik', 'hat/wizard', wizard + 50)).bought.price, wizard);
  assert.equal(shop.balanceOf(MC.Cennik), 2000 - wizard);
  const santa = entry(ok(await shopOf('Cennik')).shop, 'hat/santa').price;
  assert.equal(ok(await buyAt('Cennik', 'hat/santa', santa)).bought.price, santa);
  assert.equal(ok(await buyAt('Cennik', 'hat/tophat', 'x')).bought.key, 'hat/tophat', 'nonsense is like no price');
});
