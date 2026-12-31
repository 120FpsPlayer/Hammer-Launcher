'use strict';

/* Sklep i młotki 🔨 (src/main/hammers.js): the website's answer is checked field by field before the window sees it,
   kept per account, a purchase asks for the held items again and tells the running game, a pack is paid only on
   Stripe's own page – and what was bought is written for Hammer Client like an item on a code (hammerclient.js →
   "unlocked", with trails and skies). */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHammers, cleanState, cleanEntry, cleanPromo, cleanCode, checkoutUrl, cleanOffer, cleanPlan, cleanSub, payTarget, cleanSupport, cleanEdition } = require('../src/main/hammers');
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
const PLANS = [{ id: 'p7', name: 'Hammer+ na 7 dni', days: 7, price: 800, text: '8,00 zł' }, { id: 'pinf', name: 'Hammer+ na zawsze', days: 0, price: 5000, text: '50,00 zł' }];
const KING = { id: 'o0123456789', name: 'Pakiet Króla', line: 'Wszystko naraz', price: 6999, text: '69,99 zł', billing: 'once', plus: { forever: true }, hammers: 5000, things: [{ key: 'cape/flame', name: 'Peleryna Płomień' }], gives: 'Hammer+ na zawsze + 5000 🔨', icon: '👑', iconPicture: '/api/launcher/offers/00000000000000a1.png', banner: '/api/launcher/offers/00000000000000a2.jpg', colors: ['#ffb02e', '#5b1d07'], badge: 'Hit zimy', featured: true };
const CLUB = { id: 'o00000000ab', name: 'Klub Hammer+', price: 1299, text: '12,99 zł', billing: 'month', plus: { monthly: true }, hammers: 600, things: [], icon: '', colors: ['#5aa9ff', '#1b1650'], featured: false };
const SUB1 = { id: 'sub_1AbC', offer: 'o00000000ab', name: 'Klub Hammer+', price: 1299, text: '12,99 zł', state: 'active', periodEnd: 1_800_000_000_000, since: 1_700_000_000_000, payments: 2, gives: 'Hammer+ + 600 🔨', plus: true, hammers: 600 };
const ALL_PROMO = {
  code: 'STREAM10', label: '−10%', creator: 'StreamerPL',
  packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł', percent: 10 }],
  plans: [{ id: 'p7', price: 800, discount: 80, total: 720, text: '7,20 zł', percent: 10 }],
  offers: [{ id: 'o00000000ab', price: 1299, discount: 130, total: 1169, text: '11,69 zł', percent: 10 }],
};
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
      return { bought: { key: json.key, name: entry.name, price: entry.price, hammers: site.shop.hammers, item: { id: 'c0ffee1234', n: 64 }, ...(site.shop.support && { support: { amount: Math.floor(entry.price / 10), creator: site.shop.support.creator, code: site.shop.support.code } }) }, shop: site.shop };
    }
    if (pathname === '/shop/claim') {
      site.shop = { ...site.shop, hammers: site.shop.hammers + 10, daily: { ...site.shop.daily, available: false, claimed: true } };
      return { claimed: 10, shop: site.shop };
    }
    if (pathname === '/shop/checkout') return { url: site.url, order: 'o1' };
    if (pathname === '/shop/promo') {
      if (site.refuse) throw Object.assign(new Error(site.refuse), { status: 409 });
      if (json.code !== 'STREAM10') throw Object.assign(new Error('Nie ma takiego kodu – sprawdź pisownię.'), { status: 404 });
      if (json.all) return { promo: { ...ALL_PROMO } };
      return { promo: site.promo ?? { code: 'STREAM10', label: '−10%', creator: 'StreamerPL', packs: [{ id: 'p1000', price: 1000, discount: 100, total: 900, text: '9,00 zł' }, { id: 'p2500', price: 2200, discount: 220, total: 1980, text: '19,80 zł', note: 'Najmniejsza płatność kartą to 2,00 zł – tyle zostaje do zapłaty.' }] } };
    }
    if (pathname === '/shop/support') {
      if (json.stop) {
        site.shop = { ...site.shop, support: null, supportEnded: null };
        return { support: null, shop: site.shop };
      }
      if (json.code === 'HAMMERGRACZ') throw Object.assign(new Error('To Twój kod twórcy – jest dla Twoich widzów, sam nie możesz się wspierać.'), { status: 409 });
      if (json.code !== 'STREAM10') throw Object.assign(new Error('Nie ma takiego kodu twórcy – sprawdź pisownię.'), { status: 404 });
      const support = { code: 'STREAM10', creator: 'StreamerPL', since: 1_000, until: 1_000 + 14 * 86_400_000 };
      site.shop = { ...site.shop, support, supportEnded: null };
      return { support, shop: site.shop };
    }
    if (pathname === '/shop/subscription') {
      const sub = site.shop.subscriptions?.find((x) => x.id === json.id);
      if (!sub) throw Object.assign(new Error('Nie ma takiej subskrypcji na tym koncie.'), { status: 404 });
      const changed = { ...sub, state: json.action === 'cancel' ? 'ending' : 'active' };
      site.shop = { ...site.shop, subscriptions: site.shop.subscriptions.map((x) => (x.id === json.id ? changed : x)) };
      return { subscription: changed, shop: site.shop };
    }
    throw new Error(`nieznana ścieżka ${pathname}`);
  };
  return site;
}

function setup({ shop, account = ACCOUNT } = {}) {
  const site = fakeSite(shop);
  const seen = { emitted: [], opened: [], refreshed: 0, changed: 0, pictures: [], plus: 0, redeemed: [] };
  let who = account;
  const hammers = createHammers({
    call: site.call,
    account: () => who,
    codeItems: {
      refresh: async () => void (seen.refreshed += 1),
      redeem: async (code) => {
        seen.redeemed.push(code);
        if (code !== 'TEST2026' && code !== 'GIFT.ABC.123') throw new Error('Nie ma takiego kodu – sprawdź pisownię.');
        return { item: { id: 'a1b2c3d4e5', name: 'Smocza peleryna' }, already: false };
      },
    },
    pictureOf: async (p) => (seen.pictures.push(p), PNG),
    openUrl: async (url) => void seen.opened.push(url),
    emit: (channel, payload) => seen.emitted.push([channel, payload]),
    onChange: () => void (seen.changed += 1),
    onPlus: () => void (seen.plus += 1),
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
  await assert.rejects(() => hammers.checkout('p1000', '', true), /Zaloguj się kontem Microsoft/);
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
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/buy', json: { key: 'item/c0ffee1234', price: 1200 } });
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

test('hammers: the price the player saw goes along – when the website asks another one, nothing is bought and the Sklep is loaded anew', async () => {
  const { hammers, site, seen } = setup();
  await hammers.refresh();
  const { call } = site;
  const refusing = createHammers({
    call: async (method, pathname, json) => {
      if (pathname !== '/shop/buy') return call(method, pathname, json);
      site.calls.push({ method, pathname, json });
      throw Object.assign(new Error('Cena się zmieniła: 800 🔨 zamiast 560. Nic nie zostało pobrane.'), { status: 409 });
    },
    account: () => ACCOUNT,
    emit: (channel, payload) => seen.emitted.push([channel, payload]),
  });
  await refusing.refresh();
  const { was, deal, ...plain } = FOX; // midnight: the deal is over
  site.shop = { ...site.shop, deal: null, catalogue: [WINGS, { ...plain, price: was }, FLAME] };
  await assert.rejects(refusing.buy('pet/fox'), /Cena się zmieniła/);
  assert.deepEqual(site.calls.slice(-2).map((c) => [c.pathname, c.json]), [['/shop/buy', { key: 'pet/fox', price: 560 }], ['/shop', undefined]]);
  assert.equal(refusing.state().catalogue.find((e) => e.key === 'pet/fox').price, 800);
  assert.equal(seen.emitted.at(-1)[0], 'hammers:update', 'the window shows the new price');
  await assert.rejects(refusing.buy('pet/fox', 640), /Cena się zmieniła/);
  assert.equal(site.calls.at(-2).json.price, 640, 'the price in the window, when it says one');
});

test('hammers: every thing of a big Sklep is on the shelves', () => {
  const many = Array.from({ length: 620 }, (_, i) => ({ ...WINGS, key: `wings/w${i}`, id: `w${i}` }));
  assert.equal(cleanState(shopOf({ catalogue: many })).catalogue.length, 620);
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

  const pay = await hammers.checkout('p2500', '', true);
  assert.deepEqual(pay, { order: 'o1', opened: true });
  const sent = site.calls.at(-1);
  assert.equal(sent.pathname, '/shop/checkout');
  assert.equal(sent.json.pack, 'p2500');
  assert.match(sent.json.requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(seen.opened, ['https://checkout.stripe.com/c/pay/cs_test_1']);

  // the website (or someone in between) answers with another address: nothing is opened
  site.url = 'https://stripe.example.com/pay';
  await assert.rejects(() => hammers.checkout('p1000', '', true), /Nie udało się otworzyć płatności/);
  assert.equal(seen.opened.length, 1);
  const asked = site.calls.length;
  for (const bad of ['', '1000', 'p', 'p12345678', 'p10; rm', null]) await assert.rejects(() => hammers.checkout(bad, '', true), /Nie ma już takiej paczki/);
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
  // the window before paying asks with all: true – the plans and the offers come along; a code the website does not
  // know (404) points to „Mam kod” for item and gift codes
  const all = await hammers.promo('stream10', { all: true });
  assert.deepEqual(site.calls.at(-1).json, { code: 'STREAM10', all: true });
  assert.ok(all.plans?.length && all.offers?.length && all.packs.length, 'plans, offers and packs');
  await assert.rejects(() => hammers.promo('ZIMA2026', { all: true }), /Nie ma takiego kodu twórcy ani promocyjnego.*Szafie → „Mam kod”/);
  await assert.rejects(() => hammers.promo('ZIMA2026', { all: 'yes' }), /^Error: Nie ma takiego kodu – sprawdź pisownię\.$/);
  assert.deepEqual(site.calls.at(-1).json, { code: 'ZIMA2026' }, 'only all: true asks for everything');

  // the pack with the code: it goes to the payment as `promo`; without one the field is not sent at all
  await hammers.checkout('p1000', 'stream10', true);
  assert.deepEqual([site.calls.at(-1).json.pack, site.calls.at(-1).json.promo], ['p1000', 'STREAM10']);
  await hammers.checkout('p1000', '', true);
  assert.equal('promo' in site.calls.at(-1).json, false);
  await hammers.checkout('p1000', '', true);
  assert.equal('promo' in site.calls.at(-1).json, false);
  const before = site.calls.length;
  await assert.rejects(() => hammers.checkout('p1000', 'zły kod!', true), /Wpisz kod – od 4 do 24 znaków/);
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
  assert.deepEqual(unlocked, { capes: ['flame'], wings: ['angel'], halo: [], hat: [], pet: [], trail: ['rainbow'], emotes: ['guitar'], skies: ['sky_dawn'], sword: [], pickaxe: [], bow: [], shirt: [], pants: [], shoes: [], hands: [], neck: [], face: [], back: [], aura: [], shield: [], axe: [], trident: [], rod: [], title: [], entrance: [], walk: [], pose: [], spray: [], elytra: [], boat: [], horse: [] });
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

test('hammers: Hammer+ plans, the owner\'s offers and the account\'s subscriptions are checked field by field', () => {
  const st = cleanState(shopOf({ plans: PLANS, offers: [KING, CLUB], subscriptions: [SUB1], plusUntil: 1_800_000_000_000, packs: [{ ...PACKS[0], badge: 'Na start' }, PACKS[1]] }));
  assert.deepEqual(st.plans, PLANS);
  assert.deepEqual(st.offers.map((o) => [o.id, o.billing, o.featured, o.plus]), [['o0123456789', 'once', true, { forever: true }], ['o00000000ab', 'month', false, { monthly: true }]]);
  assert.deepEqual(st.offers[0].things, [{ key: 'cape/flame', name: 'Peleryna Płomień' }]);
  assert.equal(st.offers[0].iconPicture, '/api/launcher/offers/00000000000000a1.png');
  // the icon keeps its tile unless the owner picked a transparent background („Tło ikonki” in /admin)
  assert.equal(st.offers[0].iconBg, true);
  assert.equal(cleanOffer({ ...KING, iconBg: false }).iconBg, false);
  assert.equal(cleanOffer({ ...KING, iconBg: 'none' }).iconBg, true);
  assert.deepEqual(st.subscriptions, [SUB1]);
  assert.equal(st.plusUntil, 1_800_000_000_000);
  assert.deepEqual(st.packs.map((p) => p.badge ?? null), ['Na start', null]);
  // Hammer+ forever is 0, not „none”; a website before 2.0.1 sends none of it
  assert.equal(cleanState(shopOf({ plusUntil: 0 })).plusUntil, 0);
  const old = cleanState(shopOf());
  assert.deepEqual([old.plans, old.offers, old.subscriptions, old.plusUntil], [[], [], [], null]);
  assert.equal(cleanState(shopOf({ plusUntil: 'jutro' })).plusUntil, null);

  // what cannot be trusted is left out, or the offer's look falls back to its colours
  for (const bad of [{ ...PLANS[0], id: '../x' }, { ...PLANS[0], price: 0 }, { ...PLANS[0], days: -1 }, null]) assert.equal(cleanPlan(bad), null, JSON.stringify(bad));
  for (const bad of [{ ...KING, id: 'o123' }, { ...KING, billing: 'year' }, { ...KING, price: -5 }, { ...KING, name: '' }, null]) assert.equal(cleanOffer(bad), null, JSON.stringify(bad));
  const odd = cleanOffer({ ...KING, colors: ['red', '#000000'], iconPicture: 'https://evil.example/x.png', banner: '/api/launcher/offers/../../x.jpg', things: [{ key: '../../etc' }, { key: 'pet/fox' }], plus: { days: 'dużo' }, name: `Pakiet\u0000${'K'.repeat(80)}` });
  assert.deepEqual(odd.colors, ['#ff9a3c', '#7c2d12']);
  assert.deepEqual([odd.iconPicture, odd.banner, odd.plus], [null, null, null]);
  assert.deepEqual(odd.things, [{ key: 'pet/fox', name: 'pet/fox' }]);
  assert.ok(odd.name.length <= 40 && !odd.name.includes('\u0000'));
  for (const bad of [{ ...SUB1, id: 'sub_' }, { ...SUB1, id: 'cus_123' }, { ...SUB1, state: 'paused' }, null]) assert.equal(cleanSub(bad), null, JSON.stringify(bad));
  assert.equal(cleanSub({ ...SUB1, offer: '../x' }).offer, null);
});

test('hammers: a Hammer+ plan, an offer or a pack is paid on Stripe\'s page – with the code when there is one', async () => {
  const { hammers, site, seen } = setup({ shop: shopOf({ plans: PLANS, offers: [KING, CLUB] }) });
  assert.deepEqual(await hammers.checkout({ plan: 'p7' }, 'stream10', true), { order: 'o1', opened: true });
  const sent = site.calls.at(-1);
  assert.deepEqual([sent.method, sent.pathname, sent.json.plan, sent.json.promo, 'pack' in sent.json], ['POST', '/shop/checkout', 'p7', 'STREAM10', false]);
  assert.match(sent.json.requestId, /^[0-9a-f-]{36}$/);
  assert.equal(sent.json.consent, true, 'the ticked box goes along – the website refuses a payment without it');
  await hammers.checkout({ offer: 'o00000000ab' }, '', true);
  assert.deepEqual([site.calls.at(-1).json.offer, 'promo' in site.calls.at(-1).json], ['o00000000ab', false]);
  await hammers.checkout({ pack: 'p1000' }, 'STREAM10', true);
  assert.deepEqual([site.calls.at(-1).json.pack, site.calls.at(-1).json.promo], ['p1000', 'STREAM10']);
  await hammers.checkout('p2500', '', true); // the 1.x way: a pack id alone
  assert.equal(site.calls.at(-1).json.pack, 'p2500');
  assert.equal(seen.opened.length, 4);
  // what cannot be a product never leaves the computer
  const asked = site.calls.length;
  await assert.rejects(() => hammers.checkout({ plan: '../admin' }, '', true), /Nie ma już takiego planu Hammer\+/);
  await assert.rejects(() => hammers.checkout({ offer: 'o1' }, '', true), /Tej oferty nie ma już w Sklepie/);
  await assert.rejects(() => hammers.checkout({}, '', true), /Nie ma już takiej paczki/);
  await assert.rejects(() => hammers.checkout({ plan: 'p7' }, 'zły kod!', true), /Wpisz kod/);
  // the box „Chcę dostać zakup od razu…” not ticked: nothing is asked, for any product
  for (const what of [{ plan: 'p7' }, { offer: 'o00000000ab' }, { pack: 'p1000' }, 'p1000']) for (const consent of [undefined, false, 'true', 1]) await assert.rejects(() => hammers.checkout(what, '', consent), /Zaznacz zgodę na natychmiastowe dostarczenie/);
  assert.equal(site.calls.length, asked);
  assert.deepEqual([payTarget('p1000'), payTarget({ plan: 'pinf' }), payTarget({ offer: 'o0123456789' }), payTarget({ pack: 'x' }), payTarget(7)], [['pack', 'p1000'], ['plan', 'pinf'], ['offer', 'o0123456789'], null, null]);
  // a page that is not Stripe's is never opened
  site.url = 'https://evil.example/pay';
  await assert.rejects(() => hammers.checkout({ plan: 'p7' }, '', true), /Nie udało się otworzyć płatności/);
  assert.equal(seen.opened.length, 4);
});

test('hammers: a subscription is cancelled and resumed on the website, the window hears the new state', async () => {
  const { hammers, site, seen } = setup({ shop: shopOf({ offers: [CLUB], subscriptions: [SUB1] }) });
  const off = await hammers.subscription('sub_1AbC', 'cancel');
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/subscription', json: { id: 'sub_1AbC', action: 'cancel' } });
  assert.equal(off.subscription.state, 'ending');
  assert.equal(off.shop.subscriptions[0].state, 'ending');
  assert.equal(seen.emitted.at(-1)[0], 'hammers:update');
  assert.equal((await hammers.subscription('sub_1AbC', 'resume')).subscription.state, 'active');
  const asked = site.calls.length;
  await assert.rejects(() => hammers.subscription('cus_1', 'cancel'), /Nie ma takiej subskrypcji/);
  await assert.rejects(() => hammers.subscription('sub_1AbC', 'delete'), /anulować albo wznowić/);
  assert.equal(site.calls.length, asked);
  await assert.rejects(() => hammers.subscription('sub_other', 'cancel'), /Nie ma takiej subskrypcji na tym koncie/); // the website's own answer
});

test('hammers: „Masz kod?” – a promo code names the plans, offers and packs it lowers; any other code is tried as a code for an item', async () => {
  const { hammers, site, seen } = setup({ shop: shopOf({ plans: PLANS, offers: [CLUB] }) });
  const { promo } = await hammers.code(' stream10 ');
  assert.deepEqual(site.calls.at(-1).json, { code: 'STREAM10', all: true });
  assert.deepEqual([promo.packs.length, promo.plans.length, promo.offers.length, promo.plans[0].text, promo.offers[0].percent], [1, 1, 1, '7,20 zł', 10]);
  assert.equal(seen.redeemed.length, 0);
  // the website does not know it as a promo code (404) → codeitems, as „Mam kod” on the Skórka page
  const got = await hammers.code('test2026');
  assert.deepEqual(seen.redeemed, ['TEST2026']);
  assert.equal(got.redeemed.item.name, 'Smocza peleryna');
  assert.equal(got.shop.hammers, 1650);
  assert.equal(seen.changed, 1, 'the running game hears the new item');
  // a code that is not of a promo code's shape goes straight there
  const before = site.calls.length;
  await hammers.code('GIFT.ABC.123');
  assert.deepEqual(seen.redeemed.at(-1), 'GIFT.ABC.123');
  assert.ok(site.calls.slice(before).every((c) => c.pathname !== '/shop/promo'));
  // codeitems' own refusal reaches the player; a promo refusal that is not „unknown” is never tried as an item
  await assert.rejects(() => hammers.code('NIEMA123'), /Nie ma takiego kodu/);
  site.refuse = 'Ten kod nie działa na nic, co jest teraz w Sklepie.';
  const tried = seen.redeemed.length;
  await assert.rejects(() => hammers.code('STREAM10'), /nie działa na nic/);
  assert.equal(seen.redeemed.length, tried);
  await assert.rejects(() => hammers.code(''), /Wpisz kod/);
  await assert.rejects(() => hammers.code('x'.repeat(65)), /Wpisz kod/);
  // an answer that names only plans or only offers is a promo all the same; one that lowers nothing is refused
  assert.deepEqual(cleanPromo({ code: 'STREAM10', packs: [], plans: ALL_PROMO.plans }).plans.length, 1);
  assert.equal(cleanPromo({ code: 'STREAM10', packs: [], plans: [], offers: [] }), null);
  assert.equal('plans' in cleanPromo({ code: 'STREAM10', packs: ALL_PROMO.packs }), false, 'an older website: packs only');
});

test('hammers: a paid plan or offer that moved Hammer+ asks for the Hammer+ code at once; the offers\' pictures come as data URLs', async () => {
  const { hammers, site, seen } = setup({ shop: shopOf({ offers: [KING], plusUntil: null }) });
  const st = await hammers.refresh();
  assert.match(st.offers[0].iconImage, /^data:image\/png;base64,/);
  assert.match(st.offers[0].bannerImage, /^data:image\/jpeg;base64,/);
  assert.ok(seen.pictures.includes('/api/launcher/offers/00000000000000a1.png') && seen.pictures.includes('/api/launcher/offers/00000000000000a2.jpg'));
  // Stripe confirmed a plan: Hammer+ moved → onPlus (the launcher picks the code up now, not in six hours)
  site.shop = { ...site.shop, plusUntil: 1_800_000_000_000 };
  await hammers.refresh({ check: true });
  assert.equal(seen.plus, 1);
  await hammers.refresh({ check: true });
  assert.equal(seen.plus, 1, 'nothing moved – nothing asked');
  site.shop = { ...site.shop, plusUntil: 0 };
  await hammers.refresh();
  assert.equal(seen.plus, 1, 'only a check after a payment asks');
  // an offer that gave a thing: what the account holds is asked again
  const held = seen.refreshed;
  site.shop = { ...site.shop, catalogue: site.shop.catalogue.map((e) => (e.key === 'wings/angel' ? { ...e, owned: true } : e)) };
  await hammers.refresh({ check: true });
  assert.equal(seen.refreshed, held + 1);
  assert.equal(seen.pictures.filter((p) => p.includes('/offers/')).length, 2, 'each picture is fetched once');
});

test('hammers: „Prezent dla znajomego” – the price and the friends are checked field by field, one click is one present, the wallet is heard at once', async () => {
  const told = [];
  const site = fakeSite();
  const friend = { mc: 'a'.repeat(32), name: 'Steve', status: 'playing', has: false };
  let offer = { key: 'wings/angel', name: 'Skrzydła: Anielskie', price: 700, was: 900, balance: 1650, left: 20, text: 60, friends: [friend, { mc: 'zle', name: 'X' }, { mc: 'b'.repeat(32), name: '<b>' }, { mc: 'c'.repeat(32), name: 'Alex', status: 'dziwny', has: true }, null] };
  const call = async (method, pathname, json) => {
    if (!pathname.startsWith('/shop/gift')) return site.call(method, pathname, json);
    site.calls.push({ method, pathname, json });
    if (method === 'GET') return { gift: offer };
    return { given: { id: 'aabbccddee', key: json.key, name: 'Skrzydła: Anielskie', to: { mc: json.to, name: 'Steve' }, price: 700, support: { amount: 70, creator: 'StreamerPL', code: 'STREAM10' } }, shop: shopOf({ hammers: 950 }) };
  };
  const hammers = createHammers({ call, account: () => ACCOUNT, emit: (channel, st) => told.push([channel, st.hammers]) });
  const got = await hammers.giftOffer('wings/angel');
  assert.equal(site.calls[0].pathname, '/shop/gift?key=wings%2Fangel');
  assert.match(got.requestId, /^[0-9a-f-]{36}$/);
  assert.deepEqual({ ...got, requestId: 0 }, { key: 'wings/angel', name: 'Skrzydła: Anielskie', price: 700, was: 900, balance: 1650, left: 20, text: 60, friends: [friend, { mc: 'c'.repeat(32), name: 'Alex', status: 'offline', has: true }], requestId: 0 });
  const res = await hammers.gift({ key: 'wings/angel', to: friend.mc, text: '  Sto   lat! ', price: got.price, requestId: got.requestId });
  assert.deepEqual(site.calls[1], { method: 'POST', pathname: '/shop/gift', json: { key: 'wings/angel', to: friend.mc, requestId: got.requestId, price: 700, text: 'Sto lat!' } });
  assert.deepEqual(res.given, { id: 'aabbccddee', key: 'wings/angel', name: 'Skrzydła: Anielskie', to: { mc: friend.mc, name: 'Steve' }, price: 700, support: { amount: 70, creator: 'StreamerPL', code: 'STREAM10' } });
  assert.deepEqual(told, [['hammers:update', 950]]);
  await assert.rejects(hammers.gift({ key: 'wings/angel', to: 'Steve', requestId: got.requestId }), /Wybierz znajomego/);
  await assert.rejects(hammers.gift({ key: 'wings/angel', to: friend.mc, requestId: 'x' }), /jeszcze raz/);
  await assert.rejects(hammers.giftOffer('sky/../x'), /nie ma już w sklepie/);
  offer = { key: 'wings/angel', price: 0, friends: [] };
  await assert.rejects(hammers.giftOffer('wings/angel'), /odpowiedział inaczej/);
  // Hammer+ makes one's own things cheaper, not a friend's: the Sklep says both prices
  assert.equal(cleanEntry({ ...WINGS, price: 350, was: 700, plusOff: 50, giftPrice: 700 }).giftPrice, 700);
  assert.equal('giftPrice' in cleanEntry({ ...WINGS, giftPrice: 100 }), false);
  assert.deepEqual(cleanState(shopOf({ history: [{ d: -700, why: 'present', text: 'Prezent dla Steve: Skrzydła', key: 'wings/angel', at: 5 }] })).history.map((l) => l.why), ['present']);
});

test('hammers: „Wspieraj twórcę” – the support is checked field by field; an older website hides the button', () => {
  const DAY = 86_400_000;
  const on = { code: 'stream10', creator: 'Streamer<b>PL</b>', since: 1_000, until: 1_000 + 14 * DAY, extra: 'x' };
  assert.deepEqual(cleanSupport(on), { code: 'STREAM10', creator: 'Streamer<b>PL</b>', since: 1_000, until: 1_000 + 14 * DAY });
  assert.deepEqual(cleanSupport({ ...on, why: 'off' }, true), { code: 'STREAM10', creator: 'Streamer<b>PL</b>', since: 1_000, until: 1_000 + 14 * DAY, why: 'off' });
  assert.equal(cleanSupport({ ...on, why: 'whatever' }, true).why, 'time');
  assert.equal(cleanSupport({ ...on, creator: '' }).creator, 'STREAM10', 'no name → the code');
  for (const bad of [null, 'STREAM10', {}, { ...on, code: '!' }, { ...on, since: 'x' }, { ...on, until: on.since }, { ...on, until: 5 }]) assert.equal(cleanSupport(bad), null);
  // the state: the website's percent and days; a website before 2.0.1 sends none → 0, the button stays hidden
  const st = cleanState(shopOf({ supportPercent: 10, supportDays: 14, support: on, supportEnded: { ...on, why: 'time' } }));
  assert.equal(st.supportPercent, 10);
  assert.equal(st.supportDays, 14);
  assert.equal(st.support.code, 'STREAM10');
  assert.equal(st.supportEnded, null, 'a running support has nothing that ended');
  const ended = cleanState(shopOf({ supportPercent: 10, supportDays: 14, support: null, supportEnded: { ...on, why: 'off' } }));
  assert.equal(ended.support, null);
  assert.equal(ended.supportEnded.why, 'off');
  const old = cleanState(shopOf());
  assert.equal(old.supportPercent, 0);
  assert.equal(old.support, null);
  assert.equal(old.supportEnded, null);
  assert.equal(cleanState(shopOf({ supportPercent: 'dużo' })).supportPercent, 0);
  assert.equal(cleanState(shopOf({ supportPercent: 500 })).supportPercent, 0, 'more than 100% is no percent');
});

test('hammers: „Wspieraj twórcę” – typed once, a purchase says what the creator got, stopped on the website', async () => {
  const { hammers, site, seen } = setup({ shop: shopOf({ supportPercent: 10, supportDays: 14, support: null, supportEnded: null }) });
  await hammers.refresh();
  // a code that is not a code never leaves the launcher
  const asked = site.calls.length;
  for (const bad of ['', '!!', null, 5]) await assert.rejects(() => hammers.support(bad), /Wpisz kod twórcy/);
  assert.equal(site.calls.length, asked);
  // the website's own refusals reach the window as they are
  await assert.rejects(() => hammers.support('NIEMA'), /Nie ma takiego kodu twórcy/);
  await assert.rejects(() => hammers.support('hammergracz'), /sam nie możesz się wspierać/);
  const res = await hammers.support(' stream10 ');
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/support', json: { code: 'STREAM10' } });
  assert.deepEqual(res.support, { code: 'STREAM10', creator: 'StreamerPL', since: 1_000, until: 1_000 + 14 * 86_400_000 });
  assert.equal(hammers.state().support.creator, 'StreamerPL');
  assert.equal(seen.emitted.at(-1)[0], 'hammers:update');
  // the price stays; the purchase tells what the creator got
  const before = hammers.state().hammers;
  const bought = await hammers.buy('wings/angel');
  assert.equal(bought.bought.price, 700);
  assert.equal(bought.shop.hammers, before - 700);
  assert.deepEqual(bought.bought.support, { amount: 70, creator: 'StreamerPL', code: 'STREAM10' });
  // „Przestań wspierać”
  const stopped = await hammers.stopSupport();
  assert.deepEqual(site.calls.at(-1), { method: 'POST', pathname: '/shop/support', json: { stop: true } });
  assert.equal(stopped.shop.support, null);
  assert.equal(hammers.state().support, null);
  // with no support a purchase says nothing about a creator
  site.shop = { ...site.shop, hammers: 5000 };
  await hammers.refresh();
  assert.equal((await hammers.buy('pet/fox')).bought.support, undefined);
});

/* ── „Edycja limitowana” (hammershop-bot/src/web/limited.js, renderer/js/limited.js) ── */
test('limited editions: the dates of an entry, when it was got, the list of every edition – checked field by field', () => {
  const until = 1_800_000_000_000;
  const from = until - 86_400_000;
  assert.deepEqual(cleanEntry({ ...WINGS, limited: { until, from } }).limited, { until, from });
  assert.equal(cleanEntry({ ...WINGS, limited: { until, from }, got: 5 }).got, undefined, 'only the owner has a day it was got');
  assert.equal(cleanEntry({ ...FLAME, limited: { until }, got: from }).got, from);
  for (const bad of [null, 'jutro', {}, { until: 'x' }, { until: -5 }, { from }]) assert.equal(cleanEntry({ ...WINGS, limited: bad }).limited, undefined, JSON.stringify(bad));
  assert.deepEqual(cleanEdition({ until, from: until + 1 }), { until }, 'a start after the end is no start');
  // a thing only the Sklep has: an older website says the same with endsAt
  assert.deepEqual(cleanEntry({ ...SMITH, endsAt: until }).limited, { until });
  assert.deepEqual(cleanEntry({ ...SMITH, endsAt: until, limited: { until: from } }).limited, { until: from });
  assert.equal(cleanEntry(SMITH).limited, undefined);

  const st = cleanState(shopOf({ now: from, limited: { 'pet/unicorn': { until }, 'hat/pirate': { until, from }, 'hack/../x': { until }, 'wings/angel': 'zawsze' } }));
  assert.deepEqual(st.limited, { 'pet/unicorn': { until }, 'hat/pirate': { until, from } });
  assert.deepEqual(cleanState(shopOf()).limited, {}, 'a website before 2.0.6');
  assert.equal(cleanState(shopOf({ limited: ['x'] })).limited['0'], undefined);
  assert.equal(cleanOffer({ ...KING, endsAt: until }).endsAt, until);
  assert.equal(cleanOffer(KING).endsAt, undefined);
});

test('limited editions: the countdowns go by the website\'s clock – how far this computer\'s is off is kept with the state', async () => {
  let clock = 1_000_000;
  const site = fakeSite(shopOf({ now: 1_360_000 }));
  const hammers = createHammers({ call: site.call, account: () => ACCOUNT, now: () => clock });
  const st = await hammers.refresh();
  assert.equal(st.skew, 360_000);
  assert.equal(st.time, undefined);
  site.shop = shopOf(); // an older website says no time
  clock += 5;
  assert.equal((await hammers.refresh()).skew, 0);
});
