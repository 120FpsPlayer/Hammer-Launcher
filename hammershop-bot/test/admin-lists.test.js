'use strict';

// The admin panel's lists that grow with time come a page at a time and can be searched by nick (the owner, 17 December:
// „Ostatnio wystawione”, giveaways and the rest „bo inaczej strona będzie się ciągnąć latami”). The paging rules
// (src/web/paging.js), every paged route of /api/admin/* over real HTTP – old answers unchanged for Hammer AI –, and the
// pager in a real browser at 1366 and 390 px.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const website = require('../src/features/website');
const paging = require('../src/web/paging');
const shop = require('../src/web/shop');
const codes = require('../src/web/codes');
const giftcodes = require('../src/web/giftcodes');
const offers = require('../src/web/offers');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '200000000000000301', username: 'adminka', global_name: 'Adminka', avatar: null }; // 🔱 Co-CEO
const DEV = { id: '200000000000000302', username: 'dev', global_name: 'Dev', avatar: null }; // an admin, not CEO
const N = 60;
const nick = (i) => `Gracz${i}`;
const mcOf = (i) => crypto.createHash('md5').update(`gracz-${i}`).digest('hex');
const role = (guild, key) => db.roleId(guild.id, key);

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

test('paging: the page, the limit and the search are cleaned; „lukasz” finds „Łukasz”, every word must be there', () => {
  const url = (q) => new URL(`http://x/?${q}`);
  assert.deepEqual(paging.params(url('')), { q: '', page: 1, limit: 25 });
  assert.deepEqual(paging.params(url('q=%20Gracz%0A17%20&page=3&limit=10')), { q: 'Gracz 17', page: 3, limit: 10 });
  assert.deepEqual(paging.params(url('page=-4&limit=9999')), { q: '', page: 1, limit: paging.MAX_LIMIT });
  assert.deepEqual(paging.params(url('page=abc&limit=0'), { limit: 12 }), { q: '', page: 1, limit: 12 });
  assert.equal(paging.params(url(`q=${'x'.repeat(500)}`)).q.length, paging.MAX_Q);
  assert.equal(paging.asked(url('since=4')), false);
  assert.equal(paging.asked(url('limit=5')), true);
  assert.equal(paging.fold('Łukasz ŻÓŁW'), 'lukasz zolw');

  const list = Array.from({ length: 53 }, (_, i) => ({ n: i + 1, name: i === 7 ? 'Łukasz Kowal' : nick(i + 1) }));
  const text = (x) => [x.name, String(x.n)];
  const first = paging.pageOf(list, { page: 1, limit: 25 }, { text });
  assert.deepEqual([first.items.length, first.total, first.page, first.pages, first.items[0].n], [25, 53, 1, 3, 1]);
  const last = paging.pageOf(list, { page: 3, limit: 25 }, { text });
  assert.deepEqual([last.items.length, last.items[0].n], [3, 51]);
  // a page past the end shows the last one (a list that got shorter while it was open)
  assert.deepEqual([paging.pageOf(list, { page: 99, limit: 25 }, { text }).page, paging.pageOf(list, { page: 99, limit: 25 }, { text }).items.length], [3, 3]);
  assert.deepEqual(paging.pageOf(list, { q: 'lukasz', limit: 25 }, { text }).items.map((x) => x.n), [8]);
  assert.deepEqual(paging.pageOf(list, { q: 'gracz1', limit: 25 }, { text }).items.map((x) => x.n), [1, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  assert.deepEqual(paging.pageOf(list, { q: 'GRACZ 17', limit: 25 }, { text }).items.map((x) => x.n), [17], 'two words: both must be there');
  const none = paging.pageOf(list, { q: 'xyz', limit: 25 }, { text });
  assert.deepEqual([none.items.length, none.total, none.page, none.pages, none.q], [0, 0, 1, 1, 'xyz']);
  // row(): only the page is turned into rows; the item alone is passed (never its index)
  const seen = [];
  paging.pageOf(list, { page: 2, limit: 5 }, { row: (...args) => seen.push(args.length) });
  assert.deepEqual(seen, [1, 1, 1, 1, 1]);
  assert.equal(paging.pageOf([], {}).pages, 1);
});

/** The built launcher server with N of everything, the site on a local port, three people signed in to the panel. */
async function panel(t) {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [role(guild, 'coowner')]);
  guild.addMember(DEV.id, [role(guild, 'developer')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({
    catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: website.panelLog, giveaways: website.panelGiveaways, plus: website.panelPlus, featuredAdmin: website.panelFeatured,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  t.after(() => {
    site.close();
    fakes.server.close();
  });
  const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
  const signIn = async (user) => {
    fakes.state.user = user;
    const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
    const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
    return cookieOf(back, 'hs_sid');
  };
  const sids = { owner: await signIn(OWNER), admin: await signIn(ADMIN), dev: await signIn(DEV) };
  let ip = 0;
  const get = async (route, who = 'owner') => {
    const res = await fetch(`${base}/api/admin/${route}`, { headers: { 'x-forwarded-for': `10.78.0.${++ip % 250}`, cookie: sids[who] } });
    return { status: res.status, body: await res.json() };
  };
  seed(guild);
  return { guild, get, base, fakes };
}

/** N of everything a list of the panel shows – the newest is always Gracz60. */
function seed(guild) {
  for (let i = 1; i <= 45; i += 1) require('../src/features/featured').add(guild.id, { name: `Kraina ${i}`, address: `k${i}.example.pl`, description: 'Serwer z listy.', tags: i % 15 === 0 ? 'skyblock' : 'survival' });
  const now = Date.now();
  const at = (i) => now - (N - i + 1) * 3_600_000; // Gracz1 the oldest
  const SOURCES = ['website', 'launcher', 'giveaway', 'contest', 'referral', null];
  const plusCodes = db.guild(guild.id).plusCodes;
  const state = webStore._state();
  state.referrals ??= { codes: {}, people: {} };
  for (let i = 1; i <= N; i += 1) {
    // Hammer+ codes (only what the panel lists of them – nothing here is a real signed code)
    plusCodes.push({ id: `pc${i}`, mc: mcOf(i), nick: nick(i), exp: i % 10 === 0 ? 0 : Math.floor(now / 1000) + 86_400 * i, by: OWNER.id, at: at(i), source: SOURCES[i % SOURCES.length] });
    // website orders
    const user = `90000000000000${String(i).padStart(4, '0')}`;
    state.users[user] = { id: user, name: `Kupiec ${i}`, username: `kupiec${i}`, createdAt: at(i) };
    state.orders[`HS-T${i}`] = { id: `HS-T${i}`, kind: 'plus', status: 'paid', amount: 1500, currency: 'pln', created: Math.floor(at(i) / 1000), paidAt: at(i), userId: user, stripe_id: `cs_test_${i}`, items: [{ name: 'Hammer+ na 30 dni', quantity: 1 }], plus: { nick: nick(i) }, ...(i === 33 && { promo: { code: 'ZIMA10' } }) };
    // wallets: Gracz i has i·10 młotki
    shop.grant({ mc: mcOf(i), name: nick(i) }, i * 10, { note: `Nagroda dla ${nick(i)}`, now: at(i) });
    // „Dziennik zmian”
    webStore.addActivity({ text: `🔨 Dano **${i * 10} młotków** graczowi ${nick(i)}`, source: 'panel', area: 'shop', by: OWNER.id });
    // giveaways: ended, one winner each, who claimed on a Minecraft nick
    const winner = `80000000000000${String(i).padStart(4, '0')}`;
    guild.addMember(winner, []).displayName = `Wygrany${i}`;
    db.guild(guild.id).giveaways[`gwt${i}`] = {
      id: `gwt${i}`, guildId: guild.id, channelId: db.channelId(guild.id, 'giveaways'), messageId: `7${i}`, prize: i === 9 ? 'Discord Nitro' : `Nagroda nr ${i}`, description: null, winnersCount: 1, endsAt: at(i), hostId: OWNER.id,
      requiredRoleId: null, minInvites: null, plusDays: null, hammers: 100, entries: [winner], winners: [winner], ended: true, createdAt: at(i) - 86_400_000,
      claims: { [winner]: { status: 'granted', at: at(i), nick: `Mc${nick(i)}`, hammers: 100, route: 'button' } },
    };
    // the FPS ranking and the gallery
    webStore.communityPart('ranking', () => ({}))[`${mcOf(i)}:rtx`] = { mc: mcOf(i), name: nick(i), gpu: i % 2 ? 'NVIDIA GeForce RTX 3060' : 'AMD Radeon RX 6600', gpuKey: i % 2 ? 'rtx 3060' : 'rx 6600', avg: 100 + i, low1: 50 + i, version: '1.21.11', at: at(i) };
    webStore.communityPart('gallery', () => []).unshift({ id: `g_${crypto.createHash('md5').update(String(i)).digest('hex').slice(0, 12)}`, mc: mcOf(i), name: nick(i), title: `Mój dom ${i}`, world: 'Survival', file: `t${i}.png`, width: 1920, height: 1080, bytes: 1, state: i % 3 ? 'approved' : 'pending', at: at(i) });
    // subscriptions
    offers.startSub(`sub_t${i}`, { id: `HS-S${i}`, amount: 1999, currency: 'pln', offer: { id: 'of_t', name: 'Hammer+ co miesiąc', mc: mcOf(i), nick: nick(i), gives: { plus: null, hammers: 500, things: [] } } }, at(i));
  }
  // referrals: 30 who brought friends
  for (let i = 1; i <= 30; i += 1) {
    const id = `70000000000000${String(i).padStart(4, '0')}`;
    state.users[id] = { id, name: nick(i), createdAt: at(i) };
    state.referrals.people[id] = { code: `ref${i}`, earned: i };
    for (let f = 0; f <= i % 3; f += 1) state.referrals.people[`71${String(i).padStart(4, '0')}${f}`] = { by: id, downloads: 1, launcherAt: at(i) };
  }
  // gift codes (the newest first), and who entered one of them
  for (let i = 1; i <= 30; i += 1) giftcodes.create({ name: `Prezent ${i}`, parts: [{ type: 'hammers', amount: 10 }], maxUses: 100, note: `dla ${nick(i)}` }, { by: OWNER.id, now: at(i) });
  const busy = giftcodes.list().find((g) => g.name === 'Prezent 5');
  for (let i = 1; i <= 45; i += 1) busy.uses.push({ mc: mcOf(i), nick: nick(i), at: at(i), done: true, parts: {} });
  // an item on a code that 45 accounts have
  // (the second test of this file seeds again in the same data folder: the item is made once)
  const item = codes.itemByCode('KORONA45') ?? codes.addItem({ code: 'KORONA45', name: 'Korona testowa', type: 'cosmetic', slot: 'hat', ref: 'crown' }, OWNER.id);
  if (!item.owners.length) for (let i = 1; i <= 45; i += 1) item.owners.push({ mc: mcOf(i), nick: nick(i), n: i, at: at(i) });
  webStore.saveCodes?.();
  db.save();
}

const page = (body) => [body.items.length, body.total, body.page, body.pages];

test('every list that grows with time: pages and a search by nick over HTTP – and the old answers stay as they were', async (t) => {
  const { get } = await panel(t);

  // „Ostatnio wystawione”: every code the bot keeps, the newest first; the plus tab's own answer unchanged
  const grants = await get('plus/grants?page=1&limit=25');
  assert.equal(grants.status, 200, JSON.stringify(grants.body));
  assert.deepEqual(page(grants.body), [25, N, 1, 3]);
  assert.deepEqual([grants.body.items[0].nick, grants.body.items[0].label, grants.body.items[1].label], [nick(60), 'kupiony na stronie', 'wystawiony ręcznie']);
  assert.deepEqual(page((await get('plus/grants?page=3&limit=25')).body), [10, N, 3, 3]);
  assert.equal((await get('plus/grants?page=3&limit=25')).body.items.at(-1).nick, nick(1), 'the oldest is there too');
  assert.deepEqual((await get('plus/grants?q=gracz17')).body.items.map((g) => g.nick), [nick(17)]);
  assert.deepEqual((await get('plus/grants?q=giveawayu&limit=100')).body.items.map((g) => g.nick).slice(0, 2), [nick(56), nick(50)], 'by where it came from');
  assert.equal((await get('plus/grants?q=xyz')).body.total, 0);
  const plusTab = (await get('plus')).body;
  assert.equal(plusTab.grants.length, 50, 'GET plus keeps its newest 50 (Hammer AI, older pages)');
  assert.equal(plusTab.items, undefined);
  assert.equal((await get('plus/grants', 'dev')).status, 200, 'every admin of the panel');

  // „Zamówienia ze strony”: without parameters the newest 100 as before; with them every order, searchable
  const plain = (await get('orders')).body;
  assert.deepEqual([plain.orders.length, plain.total, plain.orders[0].plusNick], [N, undefined, nick(60)]);
  const orders = (await get('orders?page=2&limit=25')).body;
  assert.deepEqual(page(orders), [25, N, 2, 3]);
  assert.deepEqual(orders.orders, orders.items, 'orders = the page');
  assert.deepEqual((await get('orders?q=Gracz42')).body.items.map((o) => o.id), ['HS-T42']);
  assert.deepEqual((await get('orders?q=kupiec41')).body.items.map((o) => o.id), ['HS-T41'], 'by the buyer');
  assert.deepEqual((await get('orders?q=zima10')).body.items.map((o) => o.id), ['HS-T33'], 'by the code');
  assert.deepEqual((await get('orders?q=cs_test_5')).body.items.map((o) => o.id), ['HS-T59', 'HS-T58', 'HS-T57', 'HS-T56', 'HS-T55', 'HS-T54', 'HS-T53', 'HS-T52', 'HS-T51', 'HS-T50', 'HS-T5'], 'by the payment number – a part of it is enough');

  // „Zaproś znajomego”: the 10 best without parameters; with them everyone, by name or Discord ID
  const refs = (await get('referrals')).body;
  assert.deepEqual([refs.top.length, refs.total, refs.links], [10, undefined, 30]);
  const refPage = (await get('referrals?page=2&limit=25')).body;
  assert.deepEqual(page(refPage), [5, 30, 2, 2]);
  assert.deepEqual([refPage.top.length, refPage.links], [5, 30], 'the totals come along');
  assert.deepEqual((await get('referrals?q=gracz29')).body.top.map((r) => r.name), [nick(29)]);

  // „Najbogatsze portfele” and „Ostatnie ruchy”: every wallet / every line; the shop tab's own answer unchanged
  const wallets = (await get('shop/wallets?limit=25')).body;
  assert.deepEqual(page(wallets), [25, N, 1, 3]);
  assert.deepEqual([wallets.items[0].nick, wallets.items[0].hammers], [nick(60), 600]);
  assert.deepEqual((await get('shop/wallets?q=gracz3&limit=100')).body.items.map((w) => w.nick).sort(), [nick(3), nick(30), nick(31), nick(32), nick(33), nick(34), nick(35), nick(36), nick(37), nick(38), nick(39)].sort());
  const moves = (await get('shop/moves?page=3&limit=25')).body;
  assert.deepEqual(page(moves), [10, N, 3, 3]);
  assert.equal(moves.items.at(-1).nick, nick(1));
  assert.deepEqual((await get('shop/moves?q=gracz44')).body.items.map((l) => [l.nick, l.d, l.why]), [[nick(44), 440, 'gift']]);
  assert.equal((await get('shop/moves?q=od właściciela')).body.total, N, 'by the kind of line');
  const shopTab = (await get('shop')).body;
  assert.deepEqual([shopTab.top.length, shopTab.recent.length], [10, 40]);

  // „Giveawaye na Discordzie”: without parameters the running ones + the newest 12 ended (Hammer AI); with them every one
  const gwPlain = (await get('giveaways')).body;
  assert.deepEqual([gwPlain.giveaways.length, gwPlain.total], [12, undefined]);
  const gw = (await get('giveaways?page=6&limit=10')).body;
  assert.deepEqual(page(gw), [10, N, 6, 6]);
  assert.equal(gw.giveaways.at(-1).prize, 'Nagroda nr 1', 'the very first giveaway can be found');
  assert.ok(Array.isArray(gw.channels) && gw.leader === true, 'the form still gets its channels and roles');
  assert.deepEqual((await get('giveaways?q=McGracz17')).body.items.map((g) => g.prize), ['Nagroda nr 17'], 'by the nick a winner claimed on');
  assert.deepEqual((await get('giveaways?q=wygrany42')).body.items.map((g) => g.prize), ['Nagroda nr 42'], 'by the winner on Discord');
  assert.deepEqual((await get('giveaways?q=nitro')).body.items.map((g) => g.prize), ['Discord Nitro'], 'by the prize');
  assert.equal((await get('giveaways?q=McGracz17', 'dev')).body.items.length, 1, 'other admins see the list too');

  // „Dziennik zmian”: ?since keeps polling as before; ?q / ?page give pages of everything kept
  const since = (await get('activity?limit=1')).body;
  assert.deepEqual([since.items.length, since.reset, since.total], [1, false, undefined]);
  const journal = (await get('activity?q=&page=2&limit=20')).body;
  assert.deepEqual([journal.items.length, journal.page, journal.rev], [20, 2, since.rev]);
  assert.ok(journal.total >= N);
  assert.deepEqual((await get('activity?q=gracz51')).body.items.map((i) => i.text), ['🔨 Dano **510 młotków** graczowi Gracz51']);

  // „Kody-prezenty”: CEO / Co-CEO only, the newest first; „Kto wpisał” a page at a time
  assert.equal((await get('codes/gifts', 'dev')).status, 403);
  const gifts = (await get('codes/gifts?limit=20', 'admin')).body;
  assert.deepEqual(page(gifts), [20, 30, 1, 2]);
  assert.equal(gifts.items[0].name, 'Prezent 30');
  assert.deepEqual((await get('codes/gifts?q=dla gracz7')).body.items.map((g) => g.name), ['Prezent 7', 'Prezent 5'], 'by the note – and by who entered it (Gracz7 used „Prezent 5”)');
  const busy = giftcodes.list().find((g) => g.name === 'Prezent 5');
  const uses = (await get(`codes/gifts/${busy.id}/uses?page=3&limit=20`)).body;
  assert.deepEqual(page(uses), [5, 45, 3, 3]);
  assert.equal(uses.items.at(-1).nick, nick(1));
  assert.deepEqual((await get(`codes/gifts/${busy.id}/uses?q=gracz40`)).body.items.map((u) => u.nick), [nick(40)]);
  assert.equal((await get(`codes/gifts/${busy.id}/uses`, 'dev')).status, 403);
  assert.equal((await get('codes/gifts/nope/uses')).status, 404);
  assert.equal((await get('codes', 'admin')).body.gifts.length, 30, 'GET codes still lists them (300 at most)');

  // „Kto ma” an item on a code
  const item = codes.itemByCode('KORONA45');
  const owners = (await get(`codes/items/${item.id}/owners?limit=20`, 'dev')).body;
  assert.deepEqual(page(owners), [20, 45, 1, 3]);
  assert.deepEqual([owners.items[0].nick, owners.items[0].n, owners.items[0].holds], [nick(45), 45, true]);
  assert.deepEqual((await get(`codes/items/${item.id}/owners?q=%2312`)).body.items.map((o) => o.nick), [nick(12)], 'by its number');
  assert.equal((await get('codes/items/nope/owners')).status, 404);

  // „Społeczność”: the gallery per state, the ranking (the best first), the summary
  const summary = (await get('community/summary')).body;
  assert.deepEqual(summary.counts, { pending: 20, approved: 40, rejected: 0 });
  const gallery = (await get('community/gallery?state=approved&page=4&limit=12')).body;
  assert.deepEqual([...page(gallery), gallery.state, gallery.counts.approved], [4, 40, 4, 4, 'approved', 40]);
  assert.deepEqual((await get('community/gallery?state=pending&q=gracz3')).body.items.map((p) => p.name), [nick(39), nick(36), nick(33), nick(30), nick(3)]);
  const ranking = (await get('community/ranking?limit=20')).body;
  assert.deepEqual([...page(ranking), ranking.items[0].name, ranking.items[0].avg], [20, N, 1, 3, nick(60), 160]);
  assert.equal((await get('community/ranking?q=rtx 3060&limit=100')).body.total, 30, 'by the card');
  assert.equal((await get('community')).body.ranking.length, N, 'GET community as before');

  // subscriptions (Hammer+ → „Oferty i subskrypcje”)
  const subs = (await get('subscriptions?page=1&limit=25')).body;
  assert.deepEqual(page(subs), [25, N, 1, 3]);
  assert.equal(subs.items[0].nick, nick(60));
  assert.deepEqual((await get('subscriptions?q=gracz8')).body.items.map((s) => s.nick), [nick(8)]);
  const offersTab = (await get('offers')).body;
  assert.equal(offersTab.subs.length, N, 'GET offers still lists them (100 at most)');

  // „Polecane serwery” (up to a hundred): found by name, address or tag; whole as before without parameters
  const first = (await get('featured?page=1&limit=20', 'dev')).body;
  assert.deepEqual([...page(first), first.count, first.max, first.special], [20, 45, 1, 3, 45, 100, false]);
  assert.match(first.bump.name, /^Kraina \d+$/);
  assert.deepEqual((await get('featured?q=skyblock&limit=100')).body.items.map((s) => s.name), ['Kraina 15', 'Kraina 30', 'Kraina 45']);
  assert.deepEqual((await get('featured?q=k17.example')).body.items.map((s) => s.name), ['Kraina 17']);
  assert.equal((await get('featured')).body.servers.length, 45);
});

test('the pager in a real browser at 1366 and 390 px: a page, „Starsze →”, a search by nick, nothing wider than the screen', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const { base, fakes } = await panel(t);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => browser.close());
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.79.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#plus`);
    const card = page.locator('.card', { has: page.locator('#grants-list') });
    const info = card.locator('.pager-info');
    await page.waitForFunction(() => document.querySelectorAll('#grants-list tr').length === 25);
    assert.equal(await info.textContent(), 'Strona 1 z 3 · 60 wpisów');
    assert.equal(await card.getByRole('button', { name: '← Nowsze' }).isDisabled(), true);
    await card.getByRole('button', { name: 'Starsze →' }).click();
    await page.waitForFunction(() => document.querySelector('#grants-list tr td')?.textContent === 'Gracz35');
    assert.equal(await info.textContent(), 'Strona 2 z 3 · 60 wpisów');
    // a search goes back to page 1 and finds the old ones too
    await card.locator('.pager-q').fill('gracz1');
    await page.waitForFunction(() => document.querySelectorAll('#grants-list tr').length === 11);
    await page.waitForFunction(() => document.querySelector('#grants-list')?.closest('.card').querySelector('.pager-info').textContent === '11 wpisów pasuje');
    assert.equal(await card.getByRole('button', { name: 'Starsze →' }).isVisible(), false, 'one page: no buttons');
    await card.locator('.pager-q').fill('xyz');
    await page.locator('#grants-list td.empty', { hasText: 'Nic nie pasuje do „xyz”.' }).waitFor();
    // a list given whole (the messages, the releases…) and one the server pages sit side by side: the giveaways
    await page.goto(`${base}/admin#giveaway`);
    const gw = page.locator('.card', { has: page.locator('#gw-list') });
    await gw.locator('.pager-info', { hasText: 'Strona 1 z 6 · 60 wpisów' }).waitFor();
    await gw.locator('.pager-q').fill('McGracz17');
    await page.locator('#gw-list .item .title', { hasText: 'Nagroda nr 17' }).waitFor();
    assert.equal(await page.locator('#gw-list > .item').count(), 1);
    // „Polecane serwery”: twenty at a time, a search by tag, how many of how many
    await page.goto(`${base}/admin#serwery`);
    const srv = page.locator('.card', { has: page.locator('#servers-list') });
    await srv.locator('.pager-info', { hasText: 'Strona 1 z 3 · 45 wpisów' }).waitFor();
    assert.equal(await page.locator('#servers-count').textContent(), '45 z 100');
    assert.match(await page.locator('#servers-bump').textContent(), /Kolejność zmienia się co 2 godziny – teraz na górze: Kraina \d+/);
    await srv.locator('.pager-q').fill('skyblock');
    await page.waitForFunction(() => document.querySelectorAll('#servers-list > .item').length === 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: no sideways scrolling`);
    assert.deepEqual(problems, [], `${w}: the panel`);
    await context.close();
  }
});
