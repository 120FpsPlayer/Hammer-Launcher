'use strict';

/* Przedmioty na kod („Mam kod” on the Skórka page): what the shop answers is checked and kept per account
   (src/main/codeitems.js), worn without Hammer+ through the services (capes, cosmetics, the Hammer+ gate) and written
   for Hammer Client (hammerclient.js → "unlocked"). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpDir, plusKeys } = require('./helpers');
const { DEFAULT_PLUS_SET } = require('../src/main/plusset');
const { createCodeItems, cleanItem, cleanGift, cleanPresents, unlockedOf, isItemCape, itemOfCape } = require('../src/main/codeitems');
const { launcherFile } = require('../src/main/hammerclient');
const { createServices } = require('../src/main/services');
const { sanitize, plusOnly, DEFAULT_SETTINGS } = require('../src/main/settings');
const { EventEmitter } = require('node:events');

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', 0, null);
  return child;
}

const MC = '0123456789abcdef0123456789abcdef';
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.from([0, 0, 0, 64, 0, 0, 0, 32]), Buffer.alloc(40)]);
const CAPE = { id: 'a1b2c3d4e5', name: 'Smocza peleryna', description: 'Tylko 50 sztuk', type: 'cape', og: true, plusOnly: false, total: 50, n: 7, until: null, at: 1, cape: 'item/a1b2c3d4e5f6a7b8', picture: '/api/launcher/items/a1b2c3d4e5f6a7b8.png' };
const CROWN = { id: 'b2c3d4e5f6', name: 'Korona z konkursu', type: 'cosmetic', og: false, plusOnly: false, n: 3, until: null, at: 1, slot: 'hat', ref: 'crown' };
const GOLD = { id: 'c3d4e5f6a7', name: 'Złota z kodu', type: 'cosmetic', og: false, plusOnly: false, n: 1, until: null, at: 1, slot: 'cape', ref: 'gold' };
const WAVE = { id: 'd4e5f6a7b8', name: 'Machanie', type: 'emote', og: false, plusOnly: false, n: 1, until: null, at: 1, emote: 'wave' };

/** The shop's part for items on a code: GET /items, POST /items/redeem, the pictures, PUT /cape with a Minecraft sign-in. */
function fakeShop(start = []) {
  const shop = { held: [...start], calls: [], mode: 'ok', codes: { TEST2026: CAPE, KORONA: CROWN, ZLOTA: GOLD, MACHAJ: WAVE }, gifts: {}, used: new Set() };
  const answer = (status, body) => ({ status, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(0) });
  shop.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    shop.calls.push({ method: opts.method ?? 'GET', path: u.pathname, token: opts.headers?.['x-minecraft-token'] ?? null, auth: opts.headers?.authorization ?? null, body });
    if (shop.mode === 'down') throw new Error('ECONNREFUSED');
    if (/^\/api\/launcher\/items\/[0-9a-f]{16}\.png$/.test(u.pathname)) return { status: 200, arrayBuffer: async () => PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.length) };
    // plusSet / plusPercent: what an active Hammer+ gives now (the owner's switches „W Hammer+”) – an older website says nothing
    if (u.pathname === '/api/launcher/items') return answer(200, { items: shop.held, unlocked: {}, ...(shop.plusSet && { plusSet: shop.plusSet, plusPercent: shop.plusPercent }), ...(shop.titles && { titles: shop.titles }), ...(shop.presents && { gifts: shop.presents }) });
    if (u.pathname === '/api/launcher/items/redeem' && shop.gifts[String(body.code).toUpperCase()]) {
      // a gift code (hammershop-bot/src/web/giftcodes.js): what it gave, and the first item on a code for older launchers
      const code = String(body.code).toUpperCase();
      const { gift, items = [] } = shop.gifts[code];
      const already = shop.used.has(code);
      if (!already) shop.used.add(code), shop.held.unshift(...items);
      return answer(200, { gift: { ...gift, already }, already, ...(items[0] && { item: items[0] }), items: shop.held, unlocked: {} });
    }
    if (u.pathname === '/api/launcher/items/redeem') {
      const item = shop.codes[String(body.code).toUpperCase()];
      if (!item) return answer(404, { error: 'Nie ma takiego kodu – sprawdź, czy dobrze go przepisałeś.' });
      const already = shop.held.some((i) => i.id === item.id);
      if (!already) shop.held.unshift(item);
      return answer(200, { item, already, items: shop.held, unlocked: {} });
    }
    if (u.pathname === '/api/launcher/cape') return answer(200, { cape: body.cape, ...(body.cosmetics && { cosmetics: body.cosmetics }) });
    // the community session the wallet is asked with (social.js → hammers.js), and the wallet itself
    if (u.pathname === '/api/launcher/session') return answer(200, { session: 'HL1.s1.sig', mc: MC, name: 'Gracz', until: Date.now() + 3_600_000 });
    if (u.pathname === '/api/launcher/shop') return answer(200, { shop: null });
    return answer(404, { error: 'Nie ma takiej strony.' });
  };
  return shop;
}

test('codeitems: an answer is checked field by field; capes are matched by their item, not their picture', () => {
  assert.deepEqual(cleanItem(CAPE), { id: 'a1b2c3d4e5', name: 'Smocza peleryna', description: 'Tylko 50 sztuk', type: 'cape', og: true, plusOnly: false, n: 7, until: null, at: 1, total: 50, cape: 'item/a1b2c3d4e5f6a7b8', picture: '/api/launcher/items/a1b2c3d4e5f6a7b8.png' });
  assert.equal(cleanItem({ ...CAPE, cape: 'item/ffffffffffffffff' }), null, 'a cape of another item');
  assert.equal(cleanItem({ ...CAPE, picture: 'https://evil.example/x.png' }), null);
  assert.equal(cleanItem({ ...CROWN, slot: 'boots' }), null);
  assert.equal(cleanItem({ ...WAVE, emote: '../x' }), null);
  assert.equal(cleanItem({ ...CROWN, id: 'nope' }), null);
  assert.equal(cleanItem({ ...CROWN, name: '\u0000' }).name, 'Przedmiot z kodu');
  assert.deepEqual(unlockedOf([CAPE, CROWN, GOLD, WAVE].map(cleanItem)), { capes: ['item/a1b2c3d4e5f6a7b8', 'gold'], wings: [], halo: [], hat: ['crown'], pet: [], trail: [], emotes: ['wave'], skies: [], sword: [], pickaxe: [], bow: [], shirt: [], pants: [], shoes: [], hands: [], neck: [], face: [], back: [], aura: [], shield: [], axe: [], trident: [], rod: [], title: [], entrance: [], walk: [], pose: [], spray: [], elytra: [], boat: [], horse: [] });
  assert.ok(isItemCape('item/a1b2c3d4e5f6a7b8') && !isItemCape('item/abc') && !isItemCape('gold'));
  assert.equal(itemOfCape('item/a1b2c3d4e5f6a7b8'), 'a1b2c3d4e5');
});

test('codeitems: redeem and refresh keep the answer per account, the pictures come along, a copy works offline', async () => {
  const dir = tmpDir();
  const shop = fakeShop();
  let t = 1_000_000;
  const { createShopApi } = require('../src/main/shopapi');
  const api = createShopApi({ config: { website: 'https://hammershop.pl' }, fetchFn: shop.fetch, version: '1.0.3' });
  const items = createCodeItems({ dir, shop: api, auth: async () => ({ id: MC, accessToken: 'mc-token' }), account: () => ({ id: MC }), now: () => t });

  await assert.rejects(items.redeem('x'), /4 do 24 znaków/);
  await assert.rejects(items.redeem('NIEMA'), /Nie ma takiego kodu/);
  const got = await items.redeem(' test2026 ');
  assert.equal(shop.calls.find((c) => c.path === '/api/launcher/items/redeem' && c.body.code === 'TEST2026').token, 'mc-token', 'the account proves itself with its Minecraft sign-in');
  assert.equal(got.already, false);
  assert.equal(got.item.name, 'Smocza peleryna');
  assert.match(got.item.image, /^data:image\/png;base64,/, 'the picture is fetched and stored');
  assert.ok(fs.existsSync(path.join(dir, 'a1b2c3d4e5f6a7b8.png')));
  assert.deepEqual(got.unlocked.capes, ['item/a1b2c3d4e5f6a7b8']);
  assert.equal((await items.redeem('TEST2026')).already, true);
  assert.equal(items.capeItem('item/a1b2c3d4e5ffffff').cape, 'item/a1b2c3d4e5f6a7b8', 'an older picture of the same item still counts');

  // The crown for 30 days: after them it is left out without asking the shop.
  shop.codes.KORONA = { ...CROWN, until: t + 30 * 86400e3 };
  await items.redeem('KORONA');
  assert.deepEqual(items.unlocked().hat, ['crown']);
  t += 31 * 86400e3;
  assert.deepEqual(items.unlocked().hat, []);
  assert.equal(items.held().length, 1);

  // Offline: refresh answers with the stored copy; the redeem says the server is away.
  shop.mode = 'down';
  assert.equal((await items.refresh()).items.length, 1);
  await assert.rejects(items.redeem('ZLOTA'), /niedostępny/);
  // A fresh start reads the copy from the disk.
  const again = createCodeItems({ dir, shop: api, auth: async () => null, account: () => ({ id: MC }), now: () => t });
  assert.deepEqual(again.unlocked().capes, ['item/a1b2c3d4e5f6a7b8']);
  assert.deepEqual(again.state({ id: 'someone-else' }.id).items, [], 'another account holds nothing');
  await assert.rejects(again.redeem('ZLOTA'), /Zaloguj się/);
  // The owner took the item back: the next answer of the shop removes it here too.
  shop.mode = 'ok';
  shop.held = [];
  assert.deepEqual((await items.refresh()).items, []);
});

test('codeitems: a new answer that changes what can be worn is told – the same one again is not (the title over the head that stayed away, 30 December)', async () => {
  const shop = fakeShop([CROWN]);
  const { createShopApi } = require('../src/main/shopapi');
  const told = [];
  const items = createCodeItems({ dir: tmpDir(), shop: createShopApi({ config: { website: 'https://hammershop.pl' }, fetchFn: shop.fetch, version: '2.1.1' }), auth: async () => ({ id: MC, accessToken: 'mc-token' }), account: () => ({ id: MC }), onChange: (mc) => told.push([mc, items.unlocked().title]) });
  const TITLE = { id: 'e5f6a7b8c9', name: 'Tytuł: OG', type: 'cosmetic', og: false, plusOnly: false, n: 1, until: null, at: 1, slot: 'title', ref: 'title_og', earned: true };
  await items.refresh();
  assert.deepEqual(told, [[MC, []]], 'the first answer: a crown');
  await items.refresh();
  assert.equal(told.length, 1, 'the same again says nothing');
  shop.held = [CROWN, TITLE];
  await items.refresh();
  assert.deepEqual(told[1], [MC, ['title_og']], 'kept before it is told');
  shop.plusSet = { capes: ['gold'], hat: ['crown'] };
  await items.refresh();
  assert.equal(told.length, 3, 'Hammer+ gives something else now');
  shop.mode = 'down';
  await items.refresh();
  assert.equal(told.length, 3);
});

test('codeitems: the titles to earn come with the items, checked, and are kept for a start without the internet', async () => {
  const { cleanTitles } = require('../src/main/codeitems');
  const OG = { id: 'title_og', name: 'OG', how: 'Zaloguj się w Hammer Launcherze przed 2027 rokiem', have: 1, need: 1, done: true };
  assert.deepEqual(cleanTitles([OG, { id: 'title_veteran', how: 'Zagraj', have: 41.7, need: 100, done: 'yes' }, { id: '../x', need: 1 }, null, { id: 'title_boss' }]).map((t) => t.id).slice(0, 2), ['title_og', 'title_veteran']);
  assert.equal(cleanTitles([{ ...OG, id: '../x' }]).length, 0);
  assert.equal(cleanTitles('nope'), null, 'an older website says nothing – the last ones stay unknown');
  const dir = tmpDir();
  const shop = fakeShop();
  const { createShopApi } = require('../src/main/shopapi');
  shop.titles = [OG];
  const make = (auth) => createCodeItems({ dir, shop: createShopApi({ config: { website: 'https://hammershop.pl' }, fetchFn: shop.fetch, version: '2.0.6' }), auth, account: () => ({ id: MC }), now: () => 1_000_000 });
  const items = make(async () => ({ id: MC, accessToken: 'mc-token' }));
  assert.deepEqual(items.state().titles, []);
  assert.deepEqual((await items.refresh()).titles, [{ id: 'title_og', how: OG.how, have: 1, need: 1, done: true }]);
  assert.equal(make(async () => null).state().titles[0].id, 'title_og', 'read from the disk');
});

test('codeitems: a gift code\'s answer is checked field by field – a broken part is left out, the rest stays', () => {
  const raw = {
    code: 'hg-abcd-efgh-jklm', name: 'Nagroda\u0000 z giveawayu', already: false,
    hammers: { amount: 500, balance: 1500 }, plus: { days: 30, until: 1800000000, had: false, code: 'HP1.eyJ9.c2ln' },
    things: [{ key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Skrzydła: Anielskie', had: false }, { key: `item/${CAPE.id}`, name: 'Smocza peleryna', n: 7 }, { key: '../../etc', name: 'x' }, null],
    failed: [{ name: 'Hammer+ 30 dni', reason: 'Bot wyda go, gdy wróci.' }, { reason: 'bez nazwy' }],
  };
  assert.deepEqual(cleanGift(raw), {
    code: 'HG-ABCD-EFGH-JKLM', name: 'Nagroda z giveawayu', already: false,
    hammers: { amount: 500, balance: 1500 }, plus: { days: 30, until: 1800000000, had: false, code: 'HP1.eyJ9.c2ln' },
    things: [{ key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Skrzydła: Anielskie', had: false }, { key: `item/${CAPE.id}`, kind: 'item', id: CAPE.id, name: 'Smocza peleryna', had: false, n: 7 }],
    failed: [{ name: 'Hammer+ 30 dni', reason: 'Bot wyda go, gdy wróci.' }],
  });
  // what is not a gift, or not its parts: nothing, or no such part
  assert.equal(cleanGift(null), null);
  assert.equal(cleanGift({ code: 'x' }), null);
  const odd = cleanGift({ code: 'HG-ABCD-EFGH-JKLM', hammers: { amount: -5 }, plus: { days: 'ever', code: 'HP1.x.y' }, things: 'all' });
  assert.deepEqual([odd.hammers, odd.plus, odd.things, odd.failed, odd.name], [null, null, [], [], 'Kod-prezent']);
  assert.equal(cleanGift({ code: 'HG-ABCD-EFGH-JKLM', plus: { days: 0, code: 'javascript:alert(1)' } }).plus.code, undefined, 'only a Hammer+ code goes on');
});

test('services: a gift code stores its Hammer+ code for the account, asks for the wallet again – and the window gets no Hammer+ code', async () => {
  const keys = plusKeys();
  const shop = fakeShop();
  const until = Math.floor(Date.now() / 1000) + 30 * 86400;
  const plusCode = keys.code({ mc: MC, exp: until, id: 'f1f2f3f4f5f6f7f8' });
  shop.gifts['HG-ABCD-EFGH-JKLM'] = {
    gift: { code: 'HG-ABCD-EFGH-JKLM', name: 'Nagroda z giveawayu', hammers: { amount: 500, balance: 500 }, plus: { days: 30, until, had: false, code: plusCode }, things: [{ key: 'hat/crown', kind: 'hat', id: 'crown', name: 'Czapka: Korona', had: false }], failed: [] },
    items: [{ ...CROWN, shop: true }],
  };
  const events = [];
  const account = { id: MC, name: 'Gracz', addedAt: 1 };
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [account], launchAuth: async () => ({ id: MC, name: 'Gracz', accessToken: 'mc-token' }) },
    fetchFn: shop.fetch,
    emit: (channel, payload) => events.push([channel, payload]),
  });
  s.settings.set({ selectedAccount: MC });
  assert.equal(s.plus.status().active, false);

  const got = await s.codes.redeem('hg-abcd-efgh-jklm');
  assert.deepEqual(got.gift.plus, { days: 30, until, had: false, active: true }, 'Hammer+ runs – its code stays in the main process');
  assert.equal(JSON.stringify(got).includes(plusCode), false);
  assert.deepEqual([got.gift.hammers, got.gift.things.map((t) => t.key)], [{ amount: 500, balance: 500 }, ['hat/crown']]);
  assert.equal(got.item.id, CROWN.id, 'what older windows show');
  const st = s.plus.status();
  assert.deepEqual([st.active, st.until], [true, until], 'stored like a pasted code');
  assert.ok(events.some(([channel, payload]) => channel === 'plus:status' && payload.active), 'the window hears Hammer+ is on');
  assert.ok(shop.calls.some((c) => c.method === 'GET' && c.path === '/api/launcher/shop'), 'the wallet is asked again');
  assert.deepEqual(s.plus.cosmetics().owned.hat, ['crown'], 'the look is held');

  // entered again: the same answer, „already” – nothing new to store
  const again = await s.codes.redeem('HG-ABCD-EFGH-JKLM');
  assert.deepEqual([again.gift.already, again.already, again.gift.plus.active], [true, true, true]);

  // Sklep → „Mam kod” says where it asks from (the bot then takes only młotki / Hammer+); Skórka sends nothing more
  await s.codes.redeem('HG-ABCD-EFGH-JKLM', { from: 'shop' });
  await s.codes.redeem('HG-ABCD-EFGH-JKLM', { from: 'elsewhere' });
  const sent = shop.calls.filter((c) => c.path === '/api/launcher/items/redeem').map((c) => c.body.from ?? null);
  assert.deepEqual(sent, [null, null, 'shop', null]);
});

test('presents: what the team gave without a code is told once per account – the feed makes the launcher ask within minutes', async () => {
  const keys = plusKeys();
  const shop = fakeShop();
  const events = [];
  const account = { id: MC, name: 'Gracz', addedAt: 1 };
  const until = Math.floor(Date.now() / 1000) + 7 * 86400;
  let feedAt = 1000; // the last present the website knows of
  let plusReady = false;
  const root = tmpDir();
  const make = () => createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [account], launchAuth: async () => ({ id: MC, name: 'Gracz', accessToken: 'mc-token' }) },
    fetchFn: async (url, opts = {}) => {
      const { pathname } = new URL(url);
      const json = (body) => ({ status: 200, ok: true, text: async () => JSON.stringify(body), json: async () => body });
      if (pathname === '/api/launcher/news') return json({ news: [], alert: null, release: null, season: null, gifts: feedAt });
      if (pathname === '/api/launcher/plus' && opts.headers?.['x-minecraft-token'] && plusReady) return json({ code: keys.code({ mc: MC, exp: until, id: 'a1a2a3a4a5a6a7a8' }), until });
      return shop.fetch(url, opts);
    },
    emit: (channel, payload) => events.push([channel, payload]),
    giftsSpread: 0,
  });
  const told = () => events.filter(([c]) => c === 'gifts:new').map(([, p]) => p);
  let s = make();
  s.settings.set({ selectedAccount: MC });
  assert.deepEqual(await s.codes.presents(), []);
  await s.news.get?.();
  await s.news.refresh({ force: true });

  // the owner clicks „Daj teraz”: the crown, 100 młotków and a week of Hammer+
  const gift = { id: 'aa11bb22cc', text: 'Dzięki!', at: 5, code: '', name: 'Prezent na święta', hammers: { amount: 100 }, plus: { days: 7, until: null, had: false }, things: [{ key: 'hat/crown', kind: 'hat', id: 'crown', name: 'Czapka: Korona', had: false }], failed: [] };
  shop.presents = [gift];
  shop.held.unshift({ ...CROWN, shop: true });
  plusReady = true;
  feedAt = 2000;
  await s.news.refresh({ force: true });
  for (let i = 0; i < 100 && !told().length; i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(told().length, 1, 'asked by itself after the feed');
  assert.deepEqual(told()[0].map((g) => [g.id, g.name, g.text, g.hammers.amount, g.things[0].key]), [['aa11bb22cc', 'Prezent na święta', 'Dzięki!', 100, 'hat/crown']]);
  assert.deepEqual(told()[0][0].plus, { days: 7, had: false, until, active: true }, 'Hammer+ came with it by itself');
  assert.deepEqual(s.plus.cosmetics().owned.hat, ['crown']);

  // until the window has shown it, it is told again – after that never, also after a restart
  assert.equal((await s.codes.presents()).length, 1);
  s.codes.presentSeen('aa11bb22cc');
  assert.deepEqual(await s.codes.presents(), []);
  s = make();
  assert.deepEqual(await s.codes.presents(), []);
  // the same feed again: nothing is asked
  const calls = shop.calls.length;
  await s.news.refresh({ force: true });
  await s.news.refresh({ force: true });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(shop.calls.slice(calls).filter((c) => c.path === '/api/launcher/items').length, 0);

  // „Wyślij też powiadomienie na ekran”: the note's words come along, told once – also after a restart
  shop.presents = [{ ...gift, id: 'dd11bb22cc', notify: { title: 'Wesołych\nświąt!', text: 'Kliknij!' } }, { ...gift, id: 'ee11bb22cc', notify: { title: '', text: 5 }, window: false }, { ...gift, id: 'ff11bb22cc', window: false }];
  let list = await s.codes.presents();
  assert.deepEqual(list.map((g) => [g.id, g.notify ?? null, g.window ?? null, g.noted ?? null]), [['ff11bb22cc', null, null, null], ['ee11bb22cc', { title: '', text: '' }, false, null], ['dd11bb22cc', { title: 'Wesołych świąt!', text: 'Kliknij!' }, null, null]], 'without a note there is always the window');
  s.codes.presentNoted('dd11bb22cc');
  s.codes.presentNoted('../x');
  s = make();
  list = await s.codes.presents();
  assert.deepEqual(list.map((g) => [g.id, g.noted ?? null]), [['ff11bb22cc', null], ['ee11bb22cc', null], ['dd11bb22cc', true]]);

  // what cannot be read, and what gave nothing new, is no present
  const bought = { id: 'aabbccddee', name: 'Prezent od Steve', text: 'Sto lat!', at: 5, from: { mc: 'a'.repeat(32), name: 'Steve' }, things: [{ key: 'hat/crown', name: 'Korona' }] };
  assert.deepEqual(cleanPresents([bought])[0].from, { mc: 'a'.repeat(32), name: 'Steve' }, 'a friend\'s present says whose it is');
  assert.equal(cleanPresents([{ ...bought, from: { mc: 'a'.repeat(32), name: '<b>x</b>' } }])[0].from, undefined);
  assert.deepEqual(cleanPresents([{ id: '../x', name: 'a', hammers: { amount: 5 } }, { id: 'aabbccddee', name: 'b' }, { id: 'aabbccddff', name: 'c', things: [{ key: 'hat/crown', name: 'x', had: true }] }, null]), []);
  assert.equal(cleanGift({ name: 'x', hammers: { amount: 5 } }), null, 'a gift code still needs its code');
});

test('Hammer Client gets "unlocked" only when something is held – and may wear an item cape', () => {
  const plain = launcherFile({ plus: { active: false } });
  assert.ok(!('unlocked' in plain));
  const file = launcherFile({ plus: { active: false }, cape: 'item/a1b2c3d4e5f6a7b8', unlocked: { capes: ['item/a1b2c3d4e5f6a7b8', 'gold', 'item/bad', 'gold'], wings: [], halo: ['halofrost'], hat: ['crown', '../x'], pet: [], emotes: ['wave'] } });
  assert.equal(file.cape, 'item/a1b2c3d4e5f6a7b8');
  assert.deepEqual(file.unlocked, { capes: ['item/a1b2c3d4e5f6a7b8', 'gold'], halo: ['halofrost'], hat: ['crown'], emotes: ['wave'] });
  assert.equal(launcherFile({ cape: 'item/../../x' }).cape, '');
});

test('settings: item capes are stored; the Hammer+ gate lets through what a code gives', () => {
  assert.equal(sanitize({ hammerCape: 'item/a1b2c3d4e5f6a7b8' }).hammerCape, 'item/a1b2c3d4e5f6a7b8');
  assert.equal(sanitize({ hammerCape: 'item/../x' }).hammerCape, '');
  const next = sanitize({ hammerCape: 'gold', cosmeticHat: 'crown' }, DEFAULT_SETTINGS);
  assert.deepEqual(plusOnly(DEFAULT_SETTINGS, next), ['Peleryny Hammer+', 'Dodatki na postać']);
  assert.deepEqual(plusOnly(DEFAULT_SETTINGS, next, (key, value) => key === 'cosmeticHat' && value === 'crown'), ['Peleryny Hammer+']);
});

test('services without Hammer+: a code gives the cape and the crown – worn, told to the shop with the sign-in, written for the game', async () => {
  const shop = fakeShop();
  const root = tmpDir();
  const account = { id: MC, name: 'Gracz', addedAt: 1 };
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.6.0', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammershop.pl', server: { address: '' } },
    accounts: { list: () => [account], launchAuth: async () => ({ id: MC, name: 'Gracz', accessToken: 'mc-token' }) },
    fetchFn: shop.fetch,
    emit: () => {},
    clientDir,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  s.settings.set({ selectedAccount: MC });

  // Nothing held: the item cape and the crown are refused like any Hammer+ thing.
  await assert.rejects(s.plus.setCape('item/a1b2c3d4e5f6a7b8'), /z kodu już nie masz/);
  await assert.rejects(s.plus.setCosmetic('hat', 'crown'), /Hammer\+/);

  const got = await s.codes.redeem('TEST2026');
  assert.equal(got.item.og, true);
  const worn = await s.codes.wear(got.item.id);
  assert.equal(worn.kind, 'cape');
  assert.equal(worn.res.selected, 'item/a1b2c3d4e5f6a7b8');
  assert.equal(s.settings.get().hammerCape, 'item/a1b2c3d4e5f6a7b8');
  const put = shop.calls.filter((c) => c.path === '/api/launcher/cape').at(-1);
  assert.deepEqual([put.token, put.auth, put.body], ['mc-token', null, { cape: 'item/a1b2c3d4e5f6a7b8' }], 'without Hammer+ the sign-in proves the account');
  assert.equal(s.plus.capes().items.length, 1);

  await s.codes.redeem('KORONA');
  const crown = await s.codes.wear(CROWN.id);
  assert.equal(crown.res.hat, 'crown');
  assert.deepEqual(s.plus.cosmetics().owned.hat, ['crown']);
  assert.deepEqual(shop.calls.filter((c) => c.path === '/api/launcher/cape').at(-1).body, { cape: 'item/a1b2c3d4e5f6a7b8', cosmetics: { wings: null, halo: false, haloStyle: null, hat: 'crown', pet: null, trail: null, sword: null, pickaxe: null, bow: null } });
  // A hat the code did not give stays locked.
  await assert.rejects(s.plus.setCosmetic('hat', 'tophat'), /Hammer\+/);

  // A Hammer+ cape handed out with a code is worn without Hammer+ too.
  await s.codes.redeem('ZLOTA');
  assert.equal((await s.codes.wear(GOLD.id)).res.selected, 'gold');
  assert.deepEqual(s.plus.capes().owned, ['gold']);

  // The game: the cape, the crown and everything unlocked go into hammerclient-launcher.json (Hammer Client 2.6+).
  await s.codes.redeem('MACHAJ');
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  await s.launch(instance.id);
  child.emit('exit', 0, null);
  await s.afterSessions();
  const file = JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  assert.deepEqual([file.plus.active, file.cape, file.cosmetics.hat], [false, 'gold', 'crown']);
  assert.deepEqual(file.unlocked, { capes: ['gold', 'item/a1b2c3d4e5f6a7b8'], hat: ['crown'], emotes: ['wave'] });

  // The owner takes the gold cape and the crown back: after the next answer they are off (the item cape stays).
  shop.held = shop.held.filter((i) => i.id === CAPE.id);
  await s.codes.refresh();
  assert.equal(s.plus.capes().selected, '', 'the gold cape is no longer held');
  assert.equal(s.plus.cosmetics().hat, '');
  await s.plus.setCape('item/a1b2c3d4e5f6a7b8');
  assert.equal(s.plus.capes().selected, 'item/a1b2c3d4e5f6a7b8');
  // The item got a new picture: the same item, so the cape stays on with the new key.
  shop.held = [{ ...CAPE, cape: 'item/a1b2c3d4e5000111', picture: '/api/launcher/items/a1b2c3d4e5000111.png' }];
  await s.codes.refresh();
  assert.equal(s.plus.capes().selected, 'item/a1b2c3d4e5000111');
});

test('a game started six hours or more after the look was last told to the shop tells it again (the website may have lost it)', async () => {
  const shop = fakeShop();
  const root = tmpDir();
  const account = { id: MC, name: 'Gracz', addedAt: 1 };
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.7.2', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  let clock = Date.UTC(2026, 11, 12, 12);
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammershop.pl', server: { address: '' } },
    accounts: { list: () => [account], launchAuth: async () => ({ id: MC, name: 'Gracz', accessToken: 'mc-token' }) },
    fetchFn: shop.fetch,
    emit: () => {},
    clientDir,
    now: () => clock,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  s.settings.set({ selectedAccount: MC });
  await s.codes.redeem('KORONA');
  await s.codes.wear(CROWN.id);
  const puts = () => shop.calls.filter((c) => c.path === '/api/launcher/cape').length;
  const told = puts();
  assert.ok(told >= 1);
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  const play = async () => {
    await s.launch(instance.id);
    await new Promise((r) => setTimeout(r, 30)); // the look goes out beside the start, not awaited
    child.emit('exit', 0, null);
    await s.afterSessions();
  };
  // Told a moment ago: a game now says nothing new.
  await play();
  assert.equal(puts(), told);
  // Six hours later the same look is told once more – the website may have lost it – and then not again for a while.
  clock += 6 * 60 * 60_000;
  await play();
  assert.equal(puts(), told + 1);
  assert.deepEqual(shop.calls.filter((c) => c.path === '/api/launcher/cape').at(-1).body.cosmetics.hat, 'crown');
  clock += 60_000;
  await play();
  assert.equal(puts(), told + 1);
});

test('Hammer+ gives the website\'s set – every look but titles (the owner, 27 December): the set comes with the items, the game hears it while Hammer+ runs, a bought look stays', async () => {
  const keys = plusKeys();
  const shop = fakeShop();
  const root = tmpDir();
  const account = { id: MC, name: 'Gracz', addedAt: 1 };
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '3.0.1', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammershop.pl', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [account], launchAuth: async () => ({ id: MC, name: 'Gracz', accessToken: 'mc-token' }) },
    fetchFn: shop.fetch,
    emit: () => {},
    clientDir,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  s.settings.set({ selectedAccount: MC });
  s.plus.activate(keys.code({ mc: MC }));
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
    await s.afterSessions();
    return JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  };

  // Before the website ever answered: the default set (the same as the website's), 50 % off the rest.
  assert.deepEqual([s.codes.state().plusSet, s.codes.state().plusPercent], [structuredClone(DEFAULT_PLUS_SET), 50]);
  assert.equal((await s.plus.setCape('flame')).selected, 'flame', 'a moving cape too');
  assert.equal((await s.plus.setCosmetic('hat', 'viking')).hat, 'viking');
  await s.plus.setCosmetic('hat', '');
  await assert.rejects(s.plus.setCosmetic('title', 'title_boss'), /„Szef” nie wchodzi w Hammer\+/, 'titles cost młotki, also with Hammer+');

  // The owner moved the switches: four capes are left, Hełm wikinga is out, and Hammer+ takes 40 % off.
  shop.plusSet = { ...DEFAULT_PLUS_SET, capes: ['royal', 'frost', 'crimson', 'flame'], hat: ['crown', 'tophat', 'santa', 'wizard'] };
  shop.plusPercent = 40;
  // and the account bought Hełm wikinga in the Sklep
  shop.held = [{ id: 'e5f6a7b8c9', name: 'Hełm wikinga', type: 'cosmetic', og: false, plusOnly: false, n: 1, until: null, at: 1, slot: 'hat', ref: 'viking', shop: true }];
  await s.codes.refresh();
  assert.deepEqual([s.codes.state().plusSet.capes, s.codes.state().plusPercent], [['royal', 'frost', 'crimson', 'flame'], 40]);
  assert.deepEqual(s.plus.capes().inPlus, ['royal', 'frost', 'crimson', 'flame']);
  assert.deepEqual(s.plus.cosmetics().inPlus.hat, ['crown', 'tophat', 'santa', 'wizard']);
  await assert.rejects(s.plus.setCape('gold'), /„Złota” nie wchodzi w Hammer\+/);
  assert.equal((await s.plus.setCape('flame')).selected, 'flame');
  assert.equal((await s.plus.setCosmetic('hat', 'viking')).hat, 'viking', 'bought – worn whatever the set says');
  assert.equal((await s.plus.setCosmetic('wings', 'angel')).wings, 'angel');

  // The game: the set goes along while Hammer+ runs (Hammer Client 3.0.1 lets Hammer+ use just these).
  let file = await play();
  assert.deepEqual([file.plus.active, file.cape, file.cosmetics.hat, file.cosmetics.wings], [true, 'flame', 'viking', 'angel']);
  assert.deepEqual(file.plusSet, { ...structuredClone(DEFAULT_PLUS_SET), capes: ['royal', 'frost', 'crimson', 'flame'], hat: ['crown', 'tophat', 'santa', 'wizard'] });
  assert.deepEqual(file.unlocked, { hat: ['viking'] });

  // A website that says nothing of a set keeps the last one (an older bot, or one that lost it).
  shop.plusSet = null;
  await s.codes.refresh();
  assert.deepEqual(s.codes.state().plusSet.capes, ['royal', 'frost', 'crimson', 'flame']);

  // Hammer+ ends: the set's cape and wings go, the bought hat stays – the set is still written, so the game marks
  // what Hammer+ would give „Hammer+” and the rest „Sklep”.
  s.plus.remove();
  file = await play();
  assert.deepEqual([file.plus.active, file.cape, file.cosmetics.hat, file.cosmetics.wings, file.plusSet.capes], [false, '', 'viking', '', ['royal', 'frost', 'crimson', 'flame']]);
});

test('a limited edition on an item: its dates are kept with the item, also for a start without a connection', () => {
  const until = 1_800_000_000_000;
  assert.deepEqual(cleanItem({ ...CROWN, limited: { until, from: 5 } }).limited, { until, from: 5 });
  assert.equal(cleanItem(CROWN).limited, undefined);
  assert.equal(cleanItem({ ...CROWN, limited: { from: 5 } }).limited, undefined);
  // it is the edition that ends, not the player's thing: an edition that is over changes nothing in what may be worn
  assert.deepEqual(unlockedOf([cleanItem({ ...CROWN, limited: { until: 1 } })]).hat, unlockedOf([cleanItem(CROWN)]).hat);
});
