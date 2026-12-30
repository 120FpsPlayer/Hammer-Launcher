'use strict';

// „Edycja limitowana” (src/web/limited.js – the owner, 24 December): a thing of the Sklep's catalogue or an item on a code
// can be got only until a date; after it nobody new gets it by any way – the Sklep, „Okazja dnia”, an item code, a gift
// code, an offer, a giveaway, Hammer+'s set – and whoever has it keeps it for good. Decided by the website's own clock at
// the very moment. Over real HTTP against a local copy of the website where a player or the panel is involved.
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
const giveawayRewards = require('../src/features/giveawayrewards');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const giftcodes = require('../src/web/giftcodes');
const limited = require('../src/web/limited');
const offers = require('../src/web/offers');
const plusset = require('../src/web/plusset');
const shop = require('../src/web/shop');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ADMIN = person('200000000000000041', 'Pomocnik');
const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6' };
const who = (name) => ({ mc: MC[name], name });
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const plusRunning = new Set();
const logs = [];
let fakes;
let site;
let base;
let ip = 0;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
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
    featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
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
  launcher.setProfileFetch(null);
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function call(method, pathname, { user, body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.9.${Math.floor(++ip / 250)}.${ip % 250}`, ...(user && { cookie: sids[user.id] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a page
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
const sessionOf = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });
const mcToken = (nick) => ({ 'x-minecraft-token': `token-${nick}` });
const redeem = (nick, code, headers = {}) => call('POST', '/api/launcher/items/redeem', { body: { code }, headers: { ...mcToken(nick), ...headers } });
const panel = (body, user = OWNER) => call('PUT', '/api/admin/shop/limited', { user, body });
/** … with the tick „Wyjmij z Hammer+” (Hammer+ lends every ordinary thing, so nearly every new edition needs it). */
const panelOut = (body, user = OWNER) => panel({ ...body, outOfPlus: true }, user);
const entry = (state, key) => state.catalogue.find((e) => e.key === key);
const throws = (fn, status, pattern) => assert.throws(fn, (err) => err.status === status && pattern.test(err.message) || assert.fail(`${err.status}: ${err.message}`));
/** Every edition taken off, whatever a test left behind. */
const reset = () => {
  for (const x of limited.editions()) limited.clear(x.key);
  shop.setSettings({ dealPick: null });
};

// not in Hammer+'s default set, sold in the Sklep
const WINGS = 'wings/galaxy';
const HAT = 'hat/pirate';
const PET = 'pet/unicorn';

test('the states and the sentences: before the start, while it runs, from the very moment of the end', () => {
  const win = { from: 1000 * DAY, until: 1002 * DAY };
  assert.deepEqual([999 * DAY, 1000 * DAY - 1, 1000 * DAY, 1002 * DAY - 1, 1002 * DAY, 1003 * DAY].map((t) => limited.stateOf(win, t)), ['waits', 'waits', 'runs', 'runs', 'over', 'over']);
  assert.equal(limited.stateOf(null), null);
  assert.equal(limited.stateOf({ from: null, until: null }), null);
  const end = Date.UTC(2026, 11, 31, 17, 0);
  assert.equal(limited.moment(end), '31 grudnia 2026, 18:00', 'Polish time');
  assert.equal(limited.refusal({ until: end }, 'Skrzydła: Galaktyczne', { now: end - 1 }), null);
  assert.equal(limited.refusal({ until: end }, 'Skrzydła: Galaktyczne', { now: end, after: 'Nic nie zostało pobrane.' }), '„Skrzydła: Galaktyczne” to edycja limitowana – można ją było zdobyć do 31 grudnia 2026, 18:00. Mają ją już tylko ci, którzy zdążyli. Nic nie zostało pobrane.');
  assert.match(limited.refusal({ from: end - DAY, until: end }, 'X', { now: end - 2 * DAY }), /będzie do zdobycia od 30 grudnia 2026, 18:00/);
  // a right that arose in time counts, one that arose late does not
  assert.equal(limited.refusal({ until: end }, 'X', { now: end + DAY, wonAt: end - 1 }), null);
  assert.ok(limited.refusal({ until: end }, 'X', { now: end + DAY, wonAt: end }));
  // two windows together: the later start, the earlier end
  assert.deepEqual(limited.both({ from: 5, until: 50 }, { from: 9, until: 40 }), { from: 9, until: 40 });
  assert.equal(limited.both(null, {}), null);
});

test('the Sklep: bought until the last moment, refused from the end on – not one młotek is taken, and who has it keeps it', () => {
  reset();
  const now = Date.now();
  const until = now + 3 * DAY;
  shop.setLimited({ outOfPlus: true, key: WINGS, until }, { now });
  shop.grant(who('Steve'), 5000);
  shop.grant(who('Alex'), 5000);
  const price = shop.basePrice(shop.FOR_SALE.find((e) => e.key === WINGS));
  // for sale while it runs, with the end in the entry
  const before = shop.stateFor(who('Steve'), { now: until - 1 });
  assert.deepEqual(entry(before, WINGS).limited, { until });
  assert.deepEqual([entry(before, WINGS).owned, entry(before, WINGS).price], [false, price]);
  assert.equal(before.now, until - 1, 'the website says its own clock');
  assert.equal(shop.buy(who('Steve'), WINGS, { now: until - 1 }).hammers, 5000 - price);

  // the very moment of the end: refused, nothing taken – also for one with too few młotki (more would not help)
  for (const name of ['Alex', 'Jeb']) throws(() => shop.buy(who(name), WINGS, { now: until }), 410, /edycja limitowana – można ją było zdobyć do .+ Nic nie zostało pobrane\.$/);
  assert.equal(shop.balanceOf(MC.Alex), 5000);
  assert.ok(!codes.ownedBy(MC.Alex).length);
  // the owner: „Masz już ten przedmiot” – and still everything that comes with owning it
  throws(() => shop.buy(who('Steve'), WINGS, { now: until + DAY }), 409, /Masz już/);
  assert.ok(codes.unlocked(MC.Steve, until + 400 * DAY).wings.includes('galaxy'), 'Hammer Client\'s unlocked list, a year later');
  const after = shop.stateFor(who('Steve'), { now: until + DAY });
  assert.deepEqual([entry(after, WINGS).owned, entry(after, WINGS).limited, entry(after, WINGS).got], [true, { until }, until - 1]);
  // nobody else gets the entry (an older launcher simply has no such thing) – the list of editions says what happened to it
  const others = shop.stateFor(who('Alex'), { now: until, launcher: '2.0.5' });
  assert.equal(entry(others, WINGS), undefined);
  assert.deepEqual(others.limited, { [WINGS]: { until } });
  assert.equal(others.catalogue.length, shop.FOR_SALE.length - 1);
  assert.deepEqual(shop.limitedRows(until).map((r) => [r.key, r.state, r.owners]), [[WINGS, 'over', 1]]);
});

test('a start: nothing to buy, to type or to put in the deal before it', () => {
  reset();
  const now = Date.now();
  const [from, until] = [now + DAY, now + 3 * DAY];
  shop.setLimited({ outOfPlus: true, key: HAT, from, until }, { now });
  assert.equal(entry(shop.stateFor(who('Alex'), { now }), HAT), undefined);
  assert.deepEqual(shop.stateFor(who('Alex'), { now }).limited[HAT], { until, from });
  throws(() => shop.buy(who('Alex'), HAT, { now: from - 1 }), 410, /będzie do zdobycia od/);
  throws(() => shop.setSettings({ dealPick: { key: HAT } }, now), 400, /edycja limitowana, której teraz nie można kupić/);
  assert.ok(entry(shop.stateFor(who('Alex'), { now: from }), HAT), 'from the very start it is there');
  assert.equal(shop.buy(who('Alex'), HAT, { now: from }).key, HAT);
});

test('„Okazja dnia”: never by chance; picked by the owner only until its end – and the day\'s other deals do not move when one ends', () => {
  reset();
  const noon = Date.UTC(2026, 11, 26, 11);
  const until = noon + 6 * HOUR;
  shop.setLimited({ outOfPlus: true, key: PET, until }, { now: noon - DAY });
  for (let d = 0; d < 500; d += 1) assert.notEqual(shop.dealOf(noon + d * DAY)?.key, PET);
  assert.equal(shop.dealOf(noon).key, shop.dealOf(until + HOUR).key, 'the same random thing before and after the end');
  shop.setSettings({ dealPick: { key: PET } }, noon);
  assert.deepEqual([shop.dealOf(until - 1).key, shop.dealOf(until - 1).picked], [PET, true]);
  assert.notEqual(shop.dealOf(until).key, PET);
  shop.setSettings({ dealPick: { key: PET }, daily: 10 }, until + HOUR); // the panel sends the pick along with every save
  throws(() => shop.setSettings({ dealPick: { key: HAT, today: true } }, noon) && shop.setSettings({ dealPick: { key: PET } }, until), 400, /edycja limitowana/);
});

test('Hammer+: it never lends a limited thing – the panel asks first, Hammer+ alone is not „having it”, and without the limit it is lent again', async () => {
  reset();
  plusRunning.add(MC.Jeb);
  const key = 'wings/dragon';
  assert.ok(plusset.covers(key));
  // worn thanks to Hammer+'s set
  const code = require('../src/lib/plus').issue({ mc: MC.Jeb, days: 30 });
  ok(await call('PUT', '/api/launcher/cape', { headers: { authorization: `Bearer ${code}` }, body: { cape: null, cosmetics: { wings: 'dragon' } } }));
  const worn = async (nick) => ok(await call('GET', `/api/launcher/capes?uuids=${MC[nick]}`, { headers: { 'user-agent': 'HammerClient/3.0.3' } })).looks?.[MC[nick]] ?? {};
  assert.equal((await worn('Jeb')).wings, 'dragon');

  const until = Date.now() + 2 * DAY;
  const first = await panel({ key, until });
  refused(first, 409, /jest teraz w Hammer\+.+Wyjmij z Hammer\+/);
  assert.equal(first.body.inPlus, true);
  assert.equal(limited.isLimited(key), false, 'nothing was written');
  const done = ok(await panel({ key, until, outOfPlus: true }));
  assert.deepEqual([done.change, done.outOfPlus, done.row.state, done.things.find((t) => t.key === key).plus], ['set', true, 'runs', false]);
  assert.match(logs.at(-1), /⏳ Edycja limitowana \*\*Skrzydła: Smocze\*\*: ustawiona – do .+ · do końca limitu nie ma jej w Hammer\+/);
  assert.equal(plusset.covers(key), false);
  assert.ok(!shop.plusUnlocked().wings.includes('dragon'));
  refused(await call('PUT', '/api/admin/shop/settings', { user: OWNER, body: { plus: { [key]: true } } }), 409, /edycją limitowaną nie może być w Hammer\+/);
  ok(await call('PUT', '/api/admin/shop/settings', { user: OWNER, body: { plus: { [key]: false } } })); // (the price list sends every switch)
  assert.equal(webStore.shop().plusSet?.[key], undefined, 'nothing is switched for it');

  // the player who wore it with Hammer+ has to buy it – and once bought it stays, also after the end and without Hammer+
  assert.equal((await worn('Jeb')).wings, undefined);
  const again = await call('PUT', '/api/launcher/cape', { headers: mcToken('Jeb'), body: { cape: null, cosmetics: { wings: 'dragon' } } });
  refused(again, 403, /kupisz w Sklepie Hammer Launchera za młotki/);
  shop.grant(who('Jeb'), 5000);
  const price = entry(shop.stateFor(who('Jeb'), { plus: true }), key).price;
  assert.equal(ok(await call('POST', '/api/launcher/shop/buy', { headers: sessionOf('Jeb'), body: { key } })).bought.price, price);
  plusRunning.delete(MC.Jeb);
  ok(await panel({ key, end: true }));
  assert.match(logs.at(-1), /zakończona z panelu – kto ją ma, ten ją zachowuje/);
  ok(await call('PUT', '/api/launcher/cape', { headers: mcToken('Jeb'), body: { cape: null, cosmetics: { wings: 'dragon' } } }));
  assert.equal((await worn('Jeb')).wings, 'dragon', 'others see it');
  refused(await call('PUT', '/api/launcher/cape', { headers: mcToken('Notch'), body: { cape: null, cosmetics: { wings: 'dragon' } } }), 403, /edycja limitowana – można ją było zdobyć do/);
  // Kreator peleryny is always in Hammer+: it cannot be limited
  refused(await panel({ key: 'cape/design', until, outOfPlus: true }), 400, /zawsze w Hammer\+/);
  ok(await panel({ key, clear: true }));
  assert.ok(plusset.covers(key), 'without the limit it is an ordinary thing again: Hammer+ lends it');
});

test('the panel: only the owner, sensible dates, one edition through its changes, „Zakończ teraz” and „Usuń limit”', async () => {
  reset();
  const until = Date.now() + 5 * DAY;
  refused(await panel({ key: WINGS, until }, ADMIN), 403, /właściciel/);
  refused(await panel({ key: 'wings/nothing', until }), 400, /Wybierz rzecz ze Sklepu/);
  refused(await panel({ key: 'title/title_og', until }), 400, /Wybierz rzecz ze Sklepu/); // a title to earn is not sold
  refused(await panel({ key: WINGS }), 400, /Do kiedy/);
  refused(await panel({ key: WINGS, until: Date.now() - 1 }), 400, /w przyszłości/);
  refused(await panel({ key: WINGS, until: Date.now() + 2 * MIN }), 400, /co najmniej 10 minut/);
  refused(await panel({ key: WINGS, from: until + HOUR, until }), 400, /po jej początku/);
  refused(await panel({ key: WINGS, until: Date.now() + 5 * 366 * DAY }), 400, /trzy lata/);
  const set = ok(await panelOut({ key: WINGS, from: Date.now() - HOUR, until }));
  assert.deepEqual([set.change, set.row.from, set.row.until, set.row.state, set.row.owners], ['set', null, until, 'runs', 1], 'a start in the past is „od zaraz”; Steve has the wings');
  const longer = ok(await panel({ key: WINGS, until: until + 7 * DAY }));
  assert.deepEqual([longer.change, longer.row.at, longer.row.until], ['changed', set.row.at, until + 7 * DAY], 'the same edition, longer');
  assert.ok(ok(await call('GET', '/api/admin/shop', { user: ADMIN })).limited.length === 1);
  const ended = ok(await panel({ key: WINGS, end: true }));
  assert.equal(ended.row.state, 'over');
  assert.ok(ended.row.until <= Date.now());
  assert.ok(codes.unlocked(MC.Steve).wings.includes('galaxy'), 'the owner of the wings keeps them');
  refused(await panel({ key: WINGS, end: true }), 409, /już się skończyła/);
  refused(await call('POST', '/api/launcher/shop/buy', { headers: sessionOf('Notch'), body: { key: WINGS } }), 410, /edycja limitowana/);
  // opened again: a new edition (told on Discord again)
  const again = ok(await panel({ key: WINGS, until }));
  assert.ok(again.row.at > set.row.at);
  const cleared = ok(await panel({ key: WINGS, clear: true }));
  assert.deepEqual([cleared.row, cleared.limited.length], [null, 0]);
  refused(await panel({ key: WINGS, clear: true }), 404, /nie jest limitowana/);
  assert.ok(entry(shop.stateFor(who('Notch')), WINGS), 'an ordinary thing again');
  // the list for the pickers has the pictures
  assert.ok(cleared.looks.find((t) => t.key === WINGS).picture);
});

test('an item on a code: the code gives it until its date, after it says so and nothing is used up; the Sklep and the owner follow the same date', async (t) => {
  reset();
  const until = Date.now() + 2 * DAY;
  const item = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'pirate', name: 'Kapelusz premierowy', code: 'PREMIERA', og: true, maxPeople: 5, price: 200, expiresAt: until }, OWNER.id);
  const got = ok(await redeem('Steve', 'PREMIERA'));
  assert.deepEqual([got.item.n, got.item.limited], [1, { until }]);
  t.mock.timers.enable({ apis: ['Date'], now: until });
  refused(await redeem('Notch', 'PREMIERA'), 410, /„Kapelusz premierowy” to edycja limitowana .+ Kod nie został zużyty\./);
  assert.equal(item.owners.length, 1);
  assert.equal(ok(await redeem('Steve', 'PREMIERA')).already, true, 'who has it still has it');
  assert.ok(codes.unlocked(MC.Steve).hat.includes('pirate'));
  assert.equal(entry(shop.stateFor(who('Notch')), `item/${item.id}`), undefined);
  const mine = entry(shop.stateFor(who('Steve')), `item/${item.id}`);
  assert.deepEqual([mine.owned, mine.limited, mine.endsAt], [true, { until }, until]);
  shop.grant(who('Notch'), 500);
  throws(() => shop.buy(who('Notch'), `item/${item.id}`), 410, /edycja limitowana .+ Nic nie zostało pobrane\./);
  assert.equal(shop.balanceOf(MC.Notch), 500);
  assert.equal(codes.itemRow(item).state, 'expired');
  // the owner lengthens the date: it can be got again
  codes.updateItem(item.id, { expiresAt: until + DAY });
  assert.equal(ok(await redeem('Notch', 'PREMIERA')).item.n, 2);
  // … and ends it by hand
  codes.updateItem(item.id, { end: true });
  throws(() => codes.redeem('PREMIERA', who('Alex'), { now: Date.now() }), 410, /edycja limitowana/);
  assert.equal(item.owners.length, 2);
  codes.removeItem(item.id);
});

test('a start on an item, a plain code, and a code for a thing whose own edition is over', () => {
  reset();
  const now = Date.now();
  // a code that starts later
  const soon = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'pirate', name: 'Od jutra', code: 'ODJUTRA', startsAt: now + DAY }, OWNER.id);
  throws(() => codes.redeem('ODJUTRA', who('Alex'), { now }), 410, /Ten kod zacznie działać .+ wpisz go wtedy jeszcze raz/);
  assert.equal(codes.itemRow(soon, now).state, 'waits');
  codes.redeem('ODJUTRA', who('Notch'), { now: now + DAY });
  throws(() => codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'pirate', name: 'Odwrotnie', code: 'ODWROTNIE', startsAt: now + 2 * DAY, expiresAt: now + DAY }, OWNER.id), 400, /Koniec musi być po początku/);
  // a plain code for a thing the Sklep sells anyway: the code stops, the thing is no limited edition
  const plain = codes.addItem({ type: 'cosmetic', slot: 'wings', ref: 'galaxy', name: 'Skrzydła na kod', code: 'SKRZYDLA', expiresAt: now + DAY }, OWNER.id);
  assert.equal(codes.publicItem(plain).limited, undefined);
  assert.equal(codes.itemRow(plain).edition, false);
  throws(() => codes.redeem('SKRZYDLA', who('Alex'), { now: now + DAY }), 410, /^Ten kod działał do /);
  assert.equal(shop.prizeThing('t:plain', who('Alex'), `item/${plain.id}`, { now: now + 2 * DAY }).had, false, 'a prize the owner picked himself does not look at a plain code\'s date');
  // the thing itself is limited: its end closes the code too, whatever the code's own date
  const late = codes.addItem({ type: 'cosmetic', slot: 'pet', ref: 'unicorn', name: 'Jednorożec', code: 'UNICORN' }, OWNER.id);
  shop.setLimited({ outOfPlus: true, key: PET, until: now + DAY }, { now });
  assert.deepEqual(codes.publicItem(late).limited, { until: now + DAY });
  throws(() => codes.redeem('UNICORN', who('Alex'), { now: now + DAY }), 410, /edycja limitowana .+ Kod nie został zużyty/);
  limited.end(PET, now);
  throws(() => codes.addItem({ type: 'cosmetic', slot: 'pet', ref: 'unicorn', name: 'Drugi', code: 'UNICORN2' }, OWNER.id), 400, /edycja limitowana .+ Kod już nic by nie dał/);
  codes.updateItem(late.id, { name: 'Jednorożec 2' }); // the one that has it already can still be edited
  for (const i of [soon, plain, late]) codes.removeItem(i.id);
});

test('a launcher before 2.0.6: a code for a limited thing that is over says that, not „zaktualizuj launcher”', async (t) => {
  reset();
  const until = Date.now() + HOUR;
  const item = codes.addItem({ type: 'cosmetic', slot: 'title', ref: 'title_ninja', name: 'Tytuł: Ninja', code: 'NINJA24', og: true, expiresAt: until }, OWNER.id);
  const old = { 'user-agent': 'HammerLauncher/2.0.5' };
  refused(await redeem('Alex', 'NINJA24', old), 409, /działa od Hammer Launchera 2\.0\.6/);
  t.mock.timers.enable({ apis: ['Date'], now: until });
  refused(await redeem('Alex', 'NINJA24', old), 410, /edycja limitowana/);
  codes.removeItem(item.id);
});

test('a gift code: the limited part is refused after the end, everything else still comes; one with nothing else is not used up', async (t) => {
  reset();
  const now = Date.now();
  const until = now + DAY;
  shop.setLimited({ outOfPlus: true, key: 'halo/haloroyal', until }, { now });
  const mixed = giftcodes.create({ parts: [{ type: 'hammers', amount: 50 }, { type: 'thing', key: 'halo/haloroyal' }], maxUses: 2 }, { now });
  const only = giftcodes.create({ parts: [{ type: 'thing', key: 'halo/haloroyal' }] }, { now });
  assert.equal(giftcodes.typeBy(mixed), until);
  assert.ok(ok(await redeem('Notch', mixed.code)).gift.things.some((x) => x.key === 'halo/haloroyal'), 'in time: everything');

  t.mock.timers.enable({ apis: ['Date'], now: until });
  const before = shop.balanceOf(MC.Alex);
  const late = ok(await redeem('Alex', mixed.code)).gift;
  assert.deepEqual([late.hammers.amount, late.things.length, late.failed.length], [50, 0, 1]);
  assert.match(late.failed[0].reason, /edycja limitowana – można ją było zdobyć do/);
  assert.equal(shop.balanceOf(MC.Alex), before + 50);
  assert.ok(!codes.unlocked(MC.Alex).halo.includes('haloroyal'));
  refused(await redeem('Alex', only.code), 410, /edycja limitowana .+ Kod nie został zużyty/);
  assert.equal(only.uses.length, 0);
  // no new code can hold it
  throws(() => giftcodes.create({ parts: [{ type: 'thing', key: 'halo/haloroyal' }] }), 400, /edycja limitowana/);
});

test('a gift code typed before the start waits for it: nothing used, everything given once the edition runs', async (t) => {
  reset();
  const now = Date.now();
  const from = now + DAY;
  shop.setLimited({ outOfPlus: true, key: 'halo/halocyber', from, until: from + DAY }, { now });
  const gift = giftcodes.create({ parts: [{ type: 'thing', key: 'halo/halocyber' }] }, { now });
  refused(await redeem('Alex', gift.code), 410, /będzie do zdobycia od .+ Kod nie został zużyty/);
  t.mock.timers.enable({ apis: ['Date'], now: from });
  assert.deepEqual(ok(await redeem('Alex', gift.code)).gift.things.map((x) => x.key), ['halo/halocyber']);
});

test('a prize won in time is still the winner\'s: claimed or typed after the end – but a winner\'s code not for ever, and a late win not at all', async (t) => {
  reset();
  const now = Date.now();
  const until = now + DAY;
  const key = 'halo/haloheart';
  shop.setLimited({ outOfPlus: true, key, until }, { now });
  assert.equal(shop.prizeThing('g:1', who('Steve'), key, { now: until + HOUR, wonAt: until - HOUR }).had, false);
  throws(() => shop.prizeThing('g:2', who('Notch'), key, { now: until + HOUR, wonAt: until + 1 }), 410, /edycja limitowana/);
  throws(() => shop.prizeThing('g:3', who('Notch'), key, { now: until + HOUR }), 410, /edycja limitowana/);
  assert.equal(shop.prizePaid('g:3'), null, 'nothing is written down for a refused prize');
  const parts = [{ type: 'thing', key }];
  const won = (n, wonAt, at) => giftcodes.forWinner({ key: `giveaway:x:${n}`, parts, name: 'Giveaway', wonAt, now: at });
  t.mock.timers.enable({ apis: ['Date'], now: until + HOUR });
  const good = won(1, until - 1, Date.now()); // made after the end, for a win before it
  assert.equal(giftcodes.typeBy(good), until + giftcodes.LATE_DAYS * DAY);
  const forgotten = won(2, until - 1, Date.now());
  const late = won(3, until + 1, Date.now());
  assert.deepEqual(ok(await redeem('Alex', good.code)).gift.things.map((x) => x.key), [key]);
  refused(await redeem('Notch', late.code), 410, /edycja limitowana/);
  t.mock.timers.setTime(until + giftcodes.LATE_DAYS * DAY);
  refused(await redeem('Notch', forgotten.code), 410, /edycja limitowana/);
});

test('the pickers of giveaways, gift codes and contests: gone after the end; a giveaway must draw before it', () => {
  reset();
  const now = Date.now();
  const until = now + 2 * DAY;
  shop.setLimited({ outOfPlus: true, key: WINGS, until }, { now });
  const has = (at) => giveawayRewards.things({ now: at }).some((x) => x.key === WINGS);
  assert.deepEqual([has(until - 1), has(until)], [true, false]);
  assert.deepEqual(giveawayRewards.things({ now }).find((x) => x.key === WINGS).limited, { until, state: 'runs' });
  const spec = { all: [{ type: 'thing', key: WINGS }] };
  assert.ok(giveawayRewards.clean(spec, { winners: 1, at: until }));
  assert.throws(() => giveawayRewards.clean(spec, { winners: 1, at: until + 1 }), /edycja limitowana do .+, a giveaway losuje zwycięzców później/);
  limited.end(WINGS, now + MIN);
  const real = Date.now;
  Date.now = () => now + 2 * MIN;
  try {
    assert.throws(() => giveawayRewards.clean(spec, { winners: 1 }), /edycja limitowana – można ją było zdobyć do/);
    assert.match(giveawayRewards.resolve(WINGS).error, /Nie znam nagrody/);
  } finally {
    Date.now = real;
  }
});

test('an offer for real money: off sale with its edition, never opened after it – but a page opened in time is delivered', async (t) => {
  reset();
  const now = Date.now();
  const until = now + 20 * MIN;
  shop.setLimited({ outOfPlus: true, key: 'cape/portal', until }, { now });
  const offer = offers.add({ name: 'Pakiet świąteczny', billing: 'once', price: 1999, plus: 'none', hammers: 100, things: ['cape/portal'] }, OWNER.id, { currency: 'pln' });
  const pay = (nick) => call('POST', '/api/launcher/shop/checkout', { headers: sessionOf(nick), body: { offer: offer.id, consent: true, requestId: crypto.randomUUID() } });
  const listed = async () => ok(await call('GET', '/api/launcher/shop', { headers: sessionOf('Notch') })).shop.offers.find((o) => o.id === offer.id);
  assert.equal((await listed()).endsAt, until);
  const page = ok(await pay('Notch'));
  const order = webStore.getOrder(page.order);
  t.mock.timers.enable({ apis: ['Date'], now: until + MIN });
  assert.equal(await listed(), undefined, 'not in the Sklep any more');
  assert.ok(offers.adminRow(offer, 'pln').blocked.includes('edycja limitowana'));
  refused(await pay('Alex'), 410, /edycja limitowana .+ Tej oferty nie można już kupić – nic nie zostało pobrane/);
  throws(() => offers.update(offer.id, { name: 'Inna nazwa' }), 400, /edycja limitowana .+ Wyjmij ją z oferty/);
  assert.equal(offers.adminJson('pln').things.find((x) => x.key === 'cape/portal').over, true, 'named, but not to pick any more');
  // paid a moment after the end, on a page opened before it
  webStore.updateOrder(order.id, { status: 'paid' });
  const out = offers.creditOrder(order, { give: () => null });
  assert.deepEqual([out.hammers, out.things.map((x) => x.thing), out.problems], [100, ['cape/portal'], []]);
  offers.remove(offer.id);
});

test('Hammer AI: the running editions in „sklep”, and the whole answer stays under its limit', () => {
  reset();
  const now = Date.now();
  for (const key of [WINGS, HAT, PET, 'halo/haloheart', 'halo/haloroyal', 'cape/portal', 'cape/reef']) shop.setLimited({ outOfPlus: true, key, until: now + 3 * DAY }, { now });
  const { panelState } = require('../src/web/agentactions');
  const state = panelState({ currency: () => 'pln' }, { full: true }).sklep;
  assert.match(state.limitowane, /^Skrzydła: Galaktyczne do /);
  assert.match(state.limitowane, /i \d+ innych?$/);
  assert.ok(JSON.stringify({ sklep: state }).length < require('../src/web/agentmore').SHOP_LIMIT, String(JSON.stringify(state).length));
  reset();
  assert.equal(panelState({ currency: () => 'pln' }, { full: true }).sklep.limitowane, undefined);
});

test('Hammer AI: „edycja_limitowana” prepares the card – plain names, Polish time, the Hammer+ set said; „przedmiot_na_kod” takes how long the code works', () => {
  reset();
  const actions = require('../src/web/agentactions');
  const panelTools = require('../src/web/agentpanel');
  const ctx = { currency: () => 'pln', actions: [] };
  const ask = (input) => actions.prepare('edycja_limitowana', { operacja: 'ustaw', rodzaj: 'wings', ktory: 'Galaktyczne', do_kiedy: '', od_kiedy: '', ...input }, ctx);
  const year = new Date().getUTCFullYear() + 1;

  // Polish wall clocks → ms, winter and summer, and what is no date
  assert.equal(limited.polishTime('2026-12-31 18:00'), Date.UTC(2026, 11, 31, 17, 0));
  assert.equal(limited.polishTime('2027-07-01T18:00'), Date.UTC(2027, 6, 1, 16, 0));
  assert.equal(limited.polishTime('31.12.2026 18:00'), Date.UTC(2026, 11, 31, 17, 0));
  assert.equal(limited.polishTime('2026-12-31'), Date.UTC(2026, 11, 31, 22, 59), 'a day alone: its last minute');
  for (const bad of ['', 'jutro', '2026-02-30 10:00', '2026-13-01 10:00', '2026-12-31 25:00']) assert.equal(limited.polishTime(bad), null, bad);

  assert.match(ask({}), /Do kiedy\? Podaj datę/);
  assert.match(ask({ do_kiedy: '2020-01-01 10:00' }), /datę w przyszłości/);
  assert.match(ask({ ktory: 'nie ma takich', do_kiedy: `${year}-03-01 18:00` }), /Nie ma takiego w Sklepie/);
  assert.match(ask({ rodzaj: 'cape', ktory: 'design', do_kiedy: `${year}-03-01 18:00` }), /Nie ma takiego w Sklepie/, 'Kreator peleryny cannot be limited');
  assert.match(ask({ operacja: 'zakoncz' }), /nie jest teraz edycją limitowaną/);
  assert.equal(ctx.actions.length, 0, 'no card for any of these');
  assert.match(ask({ do_kiedy: `${year}-03-01 18:00` }), /Skrzydła: Galaktyczne do 1 marca/);
  assert.deepEqual([ctx.actions[0].type, ctx.actions[0].op, ctx.actions[0].fields.key, ctx.actions[0].fields.until, ctx.actions[0].fields.inPlus], ['limited', 'set', WINGS, limited.polishTime(`${year}-03-01 18:00`), true]);
  assert.match(ask({ ktory: 'Smocze', do_kiedy: `${year}-03-01 18:00` }), /tę rzecz nosi teraz każdy z Hammer\+/);
  shop.setLimited({ outOfPlus: true, key: WINGS, until: Date.now() + DAY });
  ctx.actions.length = 0;
  assert.match(ask({ operacja: 'zakoncz' }), /Zakończenie edycji limitowanej/);
  assert.equal(ctx.actions[0].op, 'end');

  ctx.actions.length = 0;
  actions.prepare('przedmiot_na_kod', { nazwa: 'Kapelusz', kod: '', rodzaj: 'hat', ktory: 'pirate', ile_osob: 0, na_ile_dni: 0, kod_dziala_dni: 14, og: false, tylko_hammer_plus: false, nicki: '' }, ctx);
  assert.equal(ctx.actions[0].fields.validDays, 14);
  // on the free models the words bring the tool
  assert.ok(panelTools.toolNamesFor('zrób te skrzydła limitowane do końca roku').has('edycja_limitowana'));
  reset();
});
