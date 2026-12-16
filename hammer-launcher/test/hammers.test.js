'use strict';

/* Sklep i młotki 🔨 (src/main/hammers.js): the website's answer is checked field by field before the window sees it,
   kept per account, a purchase asks for the held items again and tells the running game, a pack is paid only on
   Stripe's own page – and what was bought is written for Hammer Client like an item on a code (hammerclient.js →
   "unlocked", with trails and skies). */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHammers, cleanState, cleanEntry, cleanPromo, cleanCode, checkoutUrl } = require('../src/main/hammers');
const { cleanItem, unlockedOf } = require('../src/main/codeitems');
const { launcherFile } = require('../src/main/hammerclient');

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const ACCOUNT = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const WINGS = { key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Anielskie skrzydła', price: 700, owned: false, plus: true };
const FOX = { key: 'pet/fox', kind: 'pet', id: 'fox', name: 'Lisek', price: 560, was: 800, deal: true, owned: false, plus: true };
const FLAME = { key: 'cape/flame', kind: 'cape', id: 'flame', name: 'Płomień', price: 600, owned: true, plus: true, moving: true };
const SMITH = { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'Peleryna Kowala', description: 'Sto sztuk', type: 'cape', price: 1200, owned: false, plus: false, og: true, total: 100, left: 37, cape: 'item/c0ffee1234c0ffee', picture: '/api/launcher/items/c0ffee1234c0ffee.png' };
const KNIGHT = { key: 'item/5eed5eed01', kind: 'exclusive', id: '5eed5eed01', name: 'Rycerz', type: 'skin', price: 500, owned: false, plus: false, variant: 'slim', picture: '/api/launcher/items/5eed5eed015eed5e.png' };
const PACKS = [{ id: 'p1000', hammers: 1000, price: 1000, text: '10,00 zł', bonus: 0 }, { id: 'p2500', hammers: 2500, price: 2200, text: '22,00 zł', bonus: 14 }, { id: 'p5000', hammers: 5000, price: 4000, text: '40,00 zł', bonus: 25 }];
const shopOf = (patch = {}) => ({
  hammers: 1650, plus: true, daily: { amount: 10, available: true, claimed: false, resetsIn: 3_600_000 }, payments: true, packs: PACKS, currency: 'pln',
  deal: { key: 'pet/fox', percent: 30, endsIn: 3_600_000 }, catalogue: [WINGS, FOX, FLAME, SMITH, KNIGHT],
  history: [{ d: -700, why: 'buy', text: 'Anielskie skrzydła', key: 'wings/angel', at: 5 }, { d: 1000, why: 'pack', text: 'Paczka 1000 młotków', at: 4 }],
  ...patch,
});

/** The website behind social.call: answers per path, remembers every call. */
function fakeSite(shop = shopOf()) {
  const site = { shop, calls: [], fail: null, url: 'https://checkout.stripe.com/c/pay/cs_test_1' };
  site.call = async (method, pathname, json) => {
    site.calls.push({ method, pathname, json });
    if (site.fail) throw new Error(site.fail);
    if (pathname === '/shop' || pathname === '/shop?check=1') return { shop: site.shop };
    if (pathname === '/shop/buy') {
      const entry = site.shop.catalogue.find((e) => e.key === json.key);
      site.shop = { ...site.shop, hammers: site.shop.hammers - entry.price, catalogue: site.shop.catalogue.map((e) => (e.key === json.key ? { ...e, owned: true } : e)) };
      return { bought: { key: json.key, name: entry.name, price: entry.price, hammers: site.shop.hammers, item: { id: 'c0ffee1234', n: 64 } }, shop: site.shop };
    }
    if (pathname === '/shop/claim') {
      site.shop = { ...site.shop, hammers: site.shop.hammers + 10, daily: { ...site.shop.daily, available: false, claimed: true } };
      return { claimed: 10, shop: site.shop };
    }
    if (pathname === '/shop/checkout') return { url: site.url, order: 'o1' };
    if (pathname === '/shop/promo') {
      if (json.code !== 'STREAM10') throw new Error('Nie ma takiego kodu – sprawdź pisownię.');
      return { promo: site.promo ?? { code: 'STREAM10', label: '−10%', creator: 'StreamerPL', packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł' }, { id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19,80 zł', note: 'Najmniejsza płatność kartą to 2,00 zł – tyle zostaje do zapłaty.' }] } };
    }
    throw new Error(`nieznana ścieżka ${pathname}`);
  };
  return site;
}

function setup({ shop, account = ACCOUNT } = {}) {
  const site = fakeSite(shop);
  const seen = { emitted: [], opened: [], refreshed: 0, changed: 0, pictures: [] };
  let who = account;
  const hammers = createHammers({
    call: site.call,
    account: () => who,
    codeItems: { refresh: async () => void (seen.refreshed += 1) },
    pictureOf: async (p) => (seen.pictures.push(p), PNG),
    openUrl: async (url) => void seen.opened.push(url),
    emit: (channel, payload) => seen.emitted.push([channel, payload]),
    onChange: () => void (seen.changed += 1),
    now: () => 1_000,
  });
  return { hammers, site, seen, as: (a) => (who = a) };
}

test('hammers: the website\'s answer is checked field by field', () => {
  const st = cleanState(shopOf());
  assert.equal(st.hammers, 1650);
  assert.equal(st.plus, true);
  assert.deepEqual(st.daily, { amount: 10, available: true, claimed: false, resetsIn: 3_600_000 });
  assert.deepEqual(st.packs.map((p) => [p.id, p.hammers, p.text, p.bonus]), [['p1000', 1000, '10,00 zł', 0], ['p2500', 2500, '22,00 zł', 14], ['p5000', 5000, '40,00 zł', 25]]);
  assert.deepEqual(st.deal, { key: 'pet/fox', percent: 30, endsIn: 3_600_000 });
  assert.deepEqual(st.catalogue.map((e) => e.key), ['wings/angel', 'pet/fox', 'cape/flame', 'item/c0ffee1234', 'item/5eed5eed01']);
  assert.deepEqual(st.catalogue[1], { key: 'pet/fox', kind: 'pet', id: 'fox', name: 'Lisek', price: 560, owned: false, plus: true, deal: true, was: 800 });
  assert.equal(st.catalogue[2].moving, true);
  assert.equal(st.catalogue[2].owned, true);
  assert.deepEqual(st.catalogue[3], { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'Peleryna Kowala', price: 1200, owned: false, plus: false, type: 'cape', description: 'Sto sztuk', og: true, plusOnly: false, total: 100, left: 37, cape: 'item/c0ffee1234c0ffee', picture: '/api/launcher/items/c0ffee1234c0ffee.png' });
  assert.equal(st.catalogue[4].variant, 'slim');
  assert.deepEqual(st.history, [{ d: -700, why: 'buy', text: 'Anielskie skrzydła', at: 5, key: 'wings/angel' }, { d: 1000, why: 'pack', text: 'Paczka 1000 młotków', at: 4 }]);

  // not a shop state at all
  for (const bad of [null, 'x', {}, { hammers: -1, catalogue: [] }, { hammers: 5 }, { hammers: 1.5, catalogue: [] }]) assert.equal(cleanState(bad), null);
  // a deal that names a thing which is not on sale is no deal; payments without packs are no payments
  assert.equal(cleanState(shopOf({ deal: { key: 'wings/angel', percent: 30, endsIn: 1 } })).deal, null);
  assert.equal(cleanState(shopOf({ packs: [] })).payments, false);
  assert.equal(cleanState(shopOf({ packs: [{ id: 'paczka', hammers: 5, price: 5 }, { id: 'p5', hammers: 0, price: 5 }] })).packs.length, 0);
  // control characters and overlong texts never reach the window
  const odd = cleanState(shopOf({ history: [{ d: 10, why: 'gift', text: `Nagroda\u0000\n${'x'.repeat(200)}`, at: 1 }, { d: 10, why: 'hack', text: 'x', at: 1 }, { d: 'dużo', why: 'gift' }] }));
  assert.equal(odd.history.length, 1);
  assert.equal(odd.history[0].text.length, 80);
  assert.ok(!/[\u0000-\u001f]/.test(odd.history[0].text));
});

test('hammers: catalogue entries that cannot be trusted are dropped', () => {
  assert.equal(cleanEntry(WINGS).key, 'wings/angel');
  for (const bad of [
    null,
    { ...WINGS, key: 'wings/../../x' },
    { ...WINGS, key: 'wings/Angel' },
    { ...WINGS, kind: 'pet' }, // the key says wings
    { ...WINGS, id: 'dragon' }, // the key says angel
    { ...WINGS, price: 0 },
    { ...WINGS, price: -5 },
    { ...WINGS, price: '700' },
    { ...WINGS, kind: 'exclusive' }, // a built-in key cannot be a shop-only thing
    { ...SMITH, kind: 'cape' },
    { ...SMITH, type: 'program' },
    { ...SMITH, picture: 'https://example.com/a.png' }, // only the website's own item pictures
    { ...SMITH, cape: 'gold' },
    { ...KNIGHT, picture: '/api/launcher/items/../../admin.png' },
    { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'x', type: 'cosmetic', price: 5, slot: 'head', ref: 'crown' },
    { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'x', type: 'emote', price: 5, emote: '../wave' },
    { key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'x', type: 'sky', price: 5 },
  ])
    assert.equal(cleanEntry(bad), null, JSON.stringify(bad));
  // a „deal” that is not cheaper is just a price; an unknown flag is not copied
  const plain = cleanEntry({ ...WINGS, deal: true, was: 700, admin: true });
  assert.equal(plain.deal, undefined);
  assert.equal(plain.admin, undefined);
  assert.equal(cleanEntry({ key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: '', type: 'sky', price: 200, sky: 'sky_dawn' }).name, 'Przedmiot');
  // Hammer+ gives a set (the owner, 16 December): plus says whether this thing is in it; the price is what this account
  // pays – with Hammer+ its discount on top of the day's deal (plusOff), without it what it would cost (plusPrice).
  // The website names the deal by its percent (true in older answers); the item skins are sold too.
  assert.deepEqual(cleanEntry({ key: 'pet/minihammer', kind: 'pet', id: 'minihammer', name: 'Młotek', price: 280, owned: false, plus: false, was: 800, deal: 30, plusOff: 50 }), { key: 'pet/minihammer', kind: 'pet', id: 'minihammer', name: 'Młotek', price: 280, owned: false, plus: false, was: 800, deal: true, plusOff: 50 });
  assert.deepEqual(cleanEntry({ key: 'cape/flame', kind: 'cape', id: 'flame', name: 'Płomień', price: 600, owned: false, plus: false, plusPrice: 300, moving: true }), { key: 'cape/flame', kind: 'cape', id: 'flame', name: 'Płomień', price: 600, owned: false, plus: false, plusPrice: 300, moving: true });
  assert.deepEqual(cleanEntry({ key: 'sword/sword_cosmic', kind: 'sword', id: 'sword_cosmic', name: 'Kosmiczny', price: 225, owned: false, plus: false, was: 450, plusOff: 50 })?.plusOff, 50);
  assert.equal(cleanEntry({ key: 'emote/hug', kind: 'emote', id: 'hug', name: 'Przytulas', price: 150, plus: false, duo: true }).duo, true);
  // a Hammer+ price that is not lower, or a discount without a price before it, is dropped
  assert.equal(cleanEntry({ ...WINGS, plusPrice: 700 }).plusPrice, undefined);
  assert.equal(cleanEntry({ ...WINGS, plusOff: 50 }).plusOff, undefined);
  assert.equal(cleanEntry({ ...WINGS, plusOff: 95, was: 1400 }).plusOff, undefined);
  assert.equal(cleanEntry({ ...WINGS, deal: 0, was: 1400 }).deal, undefined);
  assert.equal(cleanEntry({ ...WINGS, duo: true }).duo, undefined, 'only an emote is played by two');
  assert.deepEqual([cleanState(shopOf()).plusPercent, cleanState(shopOf({ plusPercent: 25 })).plusPercent, cleanState(shopOf({ plusPercent: 0 })).plusPercent, cleanState(shopOf({ plusPercent: 99 })).plusPercent], [50, 25, 0, 50]);
  assert.equal(cleanEntry({ key: 'item/c0ffee1234', kind: 'exclusive', id: 'c0ffee1234', name: 'x', type: 'cosmetic', price: 5, slot: 'trail', ref: 'rainbow', locked: 'Tylko dla Hammer+' }).locked, 'Tylko dla Hammer+');
  // an item skin only the Sklep has (an OG one on a code with a price): its slot is the item's
  assert.deepEqual(cleanEntry({ key: 'item/c0ffee1235', kind: 'exclusive', id: 'c0ffee1235', name: 'x', type: 'cosmetic', price: 5, slot: 'sword', ref: 'sword_fire' })?.slot, 'sword');
});

test('hammers: a pack is paid only on Stripe\'s own page', () => {
  assert.equal(checkoutUrl('https://checkout.stripe.com/c/pay/cs_test_1'), 'https://checkout.stripe.com/c/pay/cs_test_1');
  assert.ok(checkoutUrl('https://pay.stripe.com/x'));
  for (const bad of ['http://checkout.stripe.com/x', 'https://checkout.stripe.com.evil.example/x', 'https://evilstripe.com/x', 'https://stripe.com.example.org', 'javascript:alert(1)', 'file:///C:/x', '', null, 'stripe']) assert.equal(checkoutUrl(bad), null, String(bad));
});

test('hammers: the state is kept per account and told to the window, with the pictures of the shop-only things', async () => {
  const { hammers, site, seen, as } = setup();
  assert.equal(hammers.state(), null);
  const st = await hammers.refresh();
  assert.equal(st.hammers, 1650);
  assert.equal(st.at, 1_000);
  assert.deepEqual(st.account, { id: ACCOUNT.id, name: 'HammerGracz' });
  assert.deepEqual(site.calls.at(-1), { method: 'GET', pathname: '/shop', json: undefined });
  assert.deepEqual(seen.emitted.map(([ch]) => ch), ['hammers:update']);
  assert.equal(hammers.state(), st);
  // the two pictures are fetched once and handed over as data URLs
  assert.deepEqual(seen.pictures.sort(), ['/api/launcher/items/5eed5eed015eed5e.png', '/api/launcher/items/c0ffee1234c0ffee.png']);
  assert.match(st.catalogue.find((e) => e.key === 'item/c0ffee1234').image, /^data:image\/png;base64,/);
  await hammers.refresh({ check: true });
  assert.equal(site.calls.at(-1).pathname, '/shop?check=1');
  assert.equal(seen.pictures.length, 2);

  // another account: nothing of the first one is shown
  as({ id: 'f'.repeat(32), name: 'Kowal' });
  assert.equal(hammers.state(), null);
  // no account: a Polish refusal, the website is not asked
  as(null);
  const asked = site.calls.length;
  await assert.rejects(() => hammers.refresh(), /Zaloguj się kontem Microsoft/);
  await assert.rejects(() => hammers.buy('wings/angel'), /Zaloguj się kontem Microsoft/);
  await assert.rejects(() => hammers.claim(), /Zaloguj się kontem Microsoft/);
  await assert.rejects(() => hammers.checkout('p1000'), /Zaloguj się kontem Microsoft/);
  assert.equal(site.calls.length, asked);
});

test('hammers: an answer that is not a shop state, or the website\'s refusal, reaches the player in Polish', async () => {
  const { hammers, site, seen } = setup();
  site.shop = { hello: 'world' };
  await assert.rejects(() => hammers.refresh(), /Sklep odpowiedział inaczej, niż powinien/);
  assert.equal(seen.emitted.length, 0);
  site.fail = 'Brakuje Ci 250 młotków.';
  await assert.rejects(() => hammers.buy('item/c0ffee1234'), /Brakuje Ci 250 młotków\./);
  assert.equal(seen.refreshed, 0);
  assert.equal(seen.changed, 0);
});

test('hammers: buying asks for the held items again and tells the running game', async () => {
  const { hammers, site, seen } = setup();
  await hammers.refresh();
  const res = await hammers.buy('item/c0ffee1234');
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/buy', json: { key: 'item/c0ffee1234' } });
  assert.deepEqual(res.bought, { key: 'item/c0ffee1234', name: 'Peleryna Kowala', price: 1200, hammers: 450, n: 64 });
  assert.equal(res.shop.hammers, 450);
  assert.equal(res.shop.catalogue.find((e) => e.key === 'item/c0ffee1234').owned, true);
  assert.equal(hammers.state().hammers, 450);
  assert.equal(seen.refreshed, 1);
  assert.equal(seen.changed, 1);
  // a key that is not a shop key never leaves the launcher
  const asked = site.calls.length;
  for (const bad of ['', 'wings/../x', 'item/xyz', 'admin', null, 5, 'sky/' + 'a'.repeat(40)]) await assert.rejects(() => hammers.buy(bad), /Tej rzeczy nie ma już w sklepie/);
  assert.equal(site.calls.length, asked);
});

test('hammers: a purchase still counts when the items or the game cannot be told', async () => {
  const site = fakeSite();
  const hammers = createHammers({
    call: site.call,
    account: () => ACCOUNT,
    codeItems: { refresh: async () => { throw new Error('offline'); } },
    onChange: () => { throw new Error('no game'); },
  });
  const res = await hammers.buy('wings/angel');
  assert.equal(res.shop.hammers, 950);
});

test('hammers: the daily młotki and a pack', async () => {
  const { hammers, site, seen } = setup();
  const got = await hammers.claim();
  assert.equal(got.claimed, 10);
  assert.equal(got.shop.hammers, 1660);
  assert.deepEqual(got.shop.daily, { amount: 10, available: false, claimed: true, resetsIn: 3_600_000 });
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/claim', json: {} });

  const pay = await hammers.checkout('p2500');
  assert.deepEqual(pay, { order: 'o1', opened: true });
  const sent = site.calls.at(-1);
  assert.equal(sent.pathname, '/shop/checkout');
  assert.equal(sent.json.pack, 'p2500');
  assert.match(sent.json.requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(seen.opened, ['https://checkout.stripe.com/c/pay/cs_test_1']);

  // the website (or someone in between) answers with another address: nothing is opened
  site.url = 'https://stripe.example.com/pay';
  await assert.rejects(() => hammers.checkout('p1000'), /Nie udało się otworzyć płatności/);
  assert.equal(seen.opened.length, 1);
  const asked = site.calls.length;
  for (const bad of ['', '1000', 'p', 'p12345678', 'p10; rm', null]) await assert.rejects(() => hammers.checkout(bad), /Nie ma już takiej paczki/);
  assert.equal(site.calls.length, asked);
});

test('hammers: a creator / promo code on the packs – what it does, and the pack paid with it', async () => {
  const { hammers, site, seen } = setup();
  // typed any way: spaces off, capitals; the website's answer comes back cleaned
  const promo = await hammers.promo('  stream10 ');
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/promo', json: { code: 'STREAM10' } });
  assert.deepEqual(promo, {
    code: 'STREAM10', label: '−10%', creator: 'StreamerPL',
    packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł' }, { id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19,80 zł', note: 'Najmniejsza płatność kartą to 2,00 zł – tyle zostaje do zapłaty.' }],
  });
  // the website's own refusal is passed on; what cannot be a code never leaves the computer
  await assert.rejects(() => hammers.promo('ZIMA2026'), /Nie ma takiego kodu/);
  const asked = site.calls.length;
  for (const bad of ['', 'abc', 'kod z odstępem', 'x'.repeat(25), 'KOD<script>', null, 12345]) await assert.rejects(() => hammers.promo(bad), /Wpisz kod – od 4 do 24 znaków/);
  assert.equal(site.calls.length, asked);

  // the pack with the code: it goes to the payment as `promo`; without one the field is not sent at all
  await hammers.checkout('p1000', 'stream10');
  assert.deepEqual([site.calls.at(-1).json.pack, site.calls.at(-1).json.promo], ['p1000', 'STREAM10']);
  await hammers.checkout('p1000');
  assert.equal('promo' in site.calls.at(-1).json, false);
  await hammers.checkout('p1000', '');
  assert.equal('promo' in site.calls.at(-1).json, false);
  const before = site.calls.length;
  await assert.rejects(() => hammers.checkout('p1000', 'zły kod!'), /Wpisz kod – od 4 do 24 znaków/);
  assert.equal(site.calls.length, before, 'a broken code never opens a payment at the full price');
  assert.equal(seen.opened.length, 3);

  // an answer that is not what it should be: refused whole, or the broken packs left out
  site.promo = { code: 'STREAM10', label: '−10%', packs: 'wszystkie' };
  await assert.rejects(() => hammers.promo('STREAM10'), /Sklep odpowiedział inaczej/);
  site.promo = { code: 'STREAM10', label: '−10%', creator: null, packs: [{ id: 'p1000', price: 1000, discount: 100, total: 1000, text: '10,00 zł' }, { id: 'p2500', price: 2200, discount: 220, total: 1980 }, { id: '../x', price: 10, discount: 1, total: 9 }, { id: 'p5000', price: 4000, discount: 500, total: 3000 }] };
  assert.deepEqual(await hammers.promo('STREAM10'), { code: 'STREAM10', label: '−10%', creator: null, packs: [{ id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19.80' }] });
  assert.equal(cleanPromo({ code: 'STREAM10', packs: [] }), null, 'a code that lowers nothing');
  // every pack may have a percent of its own: kept when it is a whole number from 1 to 90, dropped otherwise
  const own = (percent) => cleanPromo({ code: 'STREAM10', label: '−10% do −15%', packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent }] });
  assert.deepEqual(own(10), { code: 'STREAM10', label: '−10% do −15%', creator: null, packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent: 10 }] });
  for (const bad of [0, 91, 12.5, '10', null, undefined, -5]) assert.equal('percent' in own(bad).packs[0], false, `percent ${bad}`);
  assert.equal(cleanPromo({ code: 'x', packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900 }] }), null);
  assert.equal(cleanPromo(null), null);
  assert.deepEqual([cleanCode(' abc-1_x '), cleanCode('ab'), cleanCode('ąęść'), cleanCode(undefined)], ['ABC-1_X', '', '', '']);
  assert.equal(cleanPromo({ code: 'STREAM10', label: 'x'.repeat(50), creator: `Zły\u0000\n${'y'.repeat(80)}`, packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł' }] }).creator.length, 40);

  // without an account nothing is asked
  const out = setup({ account: null });
  await assert.rejects(() => out.hammers.promo('STREAM10'), /Zaloguj się kontem Microsoft/);
  assert.equal(out.site.calls.length, 0);

  // the creator's own reward is a line of the wallet's history
  const st = cleanState(shopOf({ history: [{ d: 200, why: 'creator', text: 'Kod twórcy STREAM10', at: 9 }] }));
  assert.deepEqual(st.history, [{ d: 200, why: 'creator', text: 'Kod twórcy STREAM10', at: 9 }]);
});

test('hammers: what was bought is held like an item on a code and written for the game', () => {
  const held = [
    { id: 'aaaaaaaaa1', name: 'Anielskie skrzydła', type: 'cosmetic', slot: 'wings', ref: 'angel', og: false, until: null, at: 1, shop: true },
    { id: 'aaaaaaaaa2', name: 'Smuga: Tęcza', type: 'cosmetic', slot: 'trail', ref: 'rainbow', og: false, until: null, at: 1, shop: true },
    { id: 'aaaaaaaaa3', name: 'Świt', type: 'sky', sky: 'sky_dawn', og: false, until: null, at: 1, shop: true },
    { id: 'aaaaaaaaa4', name: 'Gitara', type: 'emote', emote: 'guitar', og: false, until: null, at: 1, shop: true },
    { id: 'aaaaaaaaa5', name: 'Płomień', type: 'cosmetic', slot: 'cape', ref: 'flame', og: false, until: null, at: 1, shop: true },
  ].map(cleanItem);
  assert.ok(held.every(Boolean));
  assert.ok(held.every((i) => i.shop === true));
  assert.equal(held[2].sky, 'sky_dawn');
  const unlocked = unlockedOf(held);
  assert.deepEqual(unlocked, { capes: ['flame'], wings: ['angel'], halo: [], hat: [], pet: [], trail: ['rainbow'], emotes: ['guitar'], skies: ['sky_dawn'], sword: [], pickaxe: [], bow: [] });
  // an item that is not from the Sklep carries no such mark; a sky without its id is no item
  assert.equal(cleanItem({ id: 'aaaaaaaaa6', name: 'Korona', type: 'cosmetic', slot: 'hat', ref: 'crown', until: null, at: 1 }).shop, undefined);
  assert.equal(cleanItem({ id: 'aaaaaaaaa7', name: 'Niebo', type: 'sky', until: null, at: 1 }), null);
  assert.equal(cleanItem({ id: 'aaaaaaaaa8', name: 'Niebo', type: 'sky', sky: '../x', until: null, at: 1 }), null);

  // Hammer Client reads the same lists from its launcher file – also without Hammer+
  const file = launcherFile({ launcherVersion: '1.0.10', plus: null, unlocked });
  assert.deepEqual(file.unlocked, { capes: ['flame'], wings: ['angel'], trail: ['rainbow'], emotes: ['guitar'], skies: ['sky_dawn'] }); // (empty lists are left out)
  const dirty = launcherFile({ launcherVersion: '1.0.10', plus: null, unlocked: { skies: ['sky_dawn', '../x', 5, 'sky_dawn'], trail: ['rainbow'], admin: ['x'] } });
  assert.deepEqual(dirty.unlocked.skies, ['sky_dawn']);
  assert.deepEqual(dirty.unlocked.trail, ['rainbow']);
  assert.equal(dirty.unlocked.admin, undefined);
});
