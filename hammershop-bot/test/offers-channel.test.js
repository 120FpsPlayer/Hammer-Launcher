'use strict';

// The Hammer Launcher server's channels of 17 December (BOT_PROFILE=launcher): #🔥 oferty-dnia – one live „Dziś
// w Sklepie” card with a moving banner (posted anew every Polish day, edited in place when the shop changes) and short
// news cards about new offers, packs and price cuts (src/features/offersboard.js); #🎮 serwery deleted once at the next
// start, #🔥 oferty-dnia made once on a server built before it, and #⭐ hammer-plus renamed to #⭐ hammer-plus-i-młotki –
// only while it still has the bot's old name (src/features/layoutsync.js, refresh.syncNames).
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ChannelType } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const { CATEGORIES } = require('../src/builder/layout');
const refresh = require('../src/builder/refresh');
const style = require('../src/builder/style');
const store = require('../src/web/store');
const shop = require('../src/web/shop');
const offers = require('../src/web/offers');
const board = require('../src/features/offersboard');
const layoutsync = require('../src/features/layoutsync');
const { e: emoji } = require('../src/lib/theme');

const MIN = 60_000;
const DAY = 86_400_000;
/** 17 December 2026, 12:00 in Poland. */
const NOON = Date.UTC(2026, 11, 17, 11, 0, 0);
let guild;

test.before(async () => {
  store.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

const channel = (key, g = guild) => g.channels.cache.get(db.channelId(g.id, key));
const bodyText = (m) => textOf(m.body);
/** The text with every młotek coin written back as 🔨 (the server has the custom emoji after /zbuduj). */
const plain = (value) => String(value).replace(/<:[a-z_]*mlotek:\d+>/g, '🔨');
const boardMsg = (g = guild) => channel('offers', g).messageList.find((m) => m.id === db.build(g.id).posts.offers[0].id);
const layoutChannel = (key) => CATEGORIES.flatMap((c) => c.channels).find((c) => c.key === key);
/** Channels of a category from the top down, by layout key. */
function order(g, catKey) {
  const keyOf = Object.fromEntries(Object.entries(db.build(g.id).channels).map(([k, id]) => [id, k]));
  const parent = db.build(g.id).categories[catKey];
  return [...g.channels.cache.values()].filter((c) => c.parentId === parent).sort((a, b) => a.position - b.position).map((c) => keyOf[c.id] ?? c.name);
}
/** Launcher / Hammer Client version numbers (the check of test/discord-texts.test.js, short). */
const versions = (value) => [...String(value).matchAll(/(?<![\d.])(\d+)\.(\d+)\.(\d+)(?![\d.])/g)].filter((m) => m[3].length !== 4 && !(Number(m[1]) === 1 && Number(m[2]) >= 7)).map((m) => m[0]);
function resetShop() {
  const d = store.shop(true);
  for (const key of ['packs', 'daily', 'deal', 'dealKey', 'dealDay', 'kinds', 'items', 'plusPercent', 'plusSet', 'limited']) delete d[key];
  store.offers(true).list = [];
  store.setPlusPlans([]);
}
const addOffer = (body) => offers.add({ billing: 'once', price: 1999, plus: 'days', plusDays: 30, ...body }, '1', { currency: 'pln' });

test('layout: #⭐ hammer-plus-i-młotki, right under it the read-only #🔥 oferty-dnia, no #🎮 serwery – and the channel guide and /pomoc name it', () => {
  const plus = layoutChannel('plus');
  assert.equal(plus.name, '⭐ hammer-plus-i-młotki');
  assert.deepEqual(plus.nameWas, ['⭐ hammer-plus']);
  const offersCh = layoutChannel('offers');
  assert.equal(offersCh.name, '🔥 oferty-dnia');
  assert.equal(offersCh.profile, 'readonly');
  assert.match(offersCh.topic, /okazja dnia/);
  assert.equal(layoutChannel('servers'), undefined);
  assert.deepEqual(order(guild, 'catLauncher'), ['launcher', 'updates', 'news', 'plus', 'offers', 'events', 'faq', 'status']);
  assert.equal(channel('plus').name, style.textChannelName(style.channelName('⭐ hammer-plus-i-młotki')));
  assert.equal(channel('offers').name, style.textChannelName(style.channelName('🔥 oferty-dnia')));
  assert.equal(channel('offers').topic, offersCh.topic);
  assert.equal(db.channelId(guild.id, 'servers'), null);
  const guide = channel('information').messageList.map(bodyText).join('\n');
  assert.ok(guide.includes(`<#${db.channelId(guild.id, 'offers')}> – co dziś jest w Sklepie`), 'the channel guide');
  assert.doesNotMatch(guide, /serwery<|#serwery/);
  const plusCards = channel('plus').messageList.map(bodyText).join('\n');
  assert.ok(plusCards.includes(`którą, widać na <#${db.channelId(guild.id, 'offers')}>`), 'the Sklep card points to it');
  const hints = require('../src/lib/config').chatHints;
  assert.deepEqual(hints.channels, ['chat']);
  assert.match(hints.topics.find((t) => t.id === 'plus').text, /\{#offers\}/);
});

test('/zbuduj posts the live card: the moving banner, the deal of the day, the packs and Hammer+ – no codes, no version numbers, no pings', async () => {
  resetShop();
  const msg = boardMsg();
  assert.ok(msg, 'the card is the channel\'s /zbuduj post');
  assert.equal(db.build(guild.id).posts.offers.length, 1);
  assert.deepEqual(msg.files.map((f) => f.name), [board.bannerName('day')]);
  assert.equal(msg.files[0].attachment, board.bannerPath('day'));
  assert.ok(JSON.stringify(msg.body.components).includes(`attachment://${board.bannerName('day')}`), 'the banner is in the card');
  assert.deepEqual(msg.body.allowedMentions, { parse: [] });

  const payload = board.boardPayload(guild, NOON);
  const text = plain(textOf(payload));
  const deal = shop.dealOf(NOON);
  const entry = shop.BUILT_IN.find((e) => e.key === deal.key);
  assert.match(text, /# 🔥 Dziś w Sklepie\n\*\*Czwartek, 17 grudnia\*\*/);
  assert.ok(text.includes(`Okazja dnia: −${deal.percent}%`), text);
  const nb = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  assert.ok(text.includes(`> **${shop.labelOf(entry)}**\n## ~~${nb(deal.was)}~~ ➜ ${nb(deal.price)} 🔨`), text); // the price as a big heading
  const midnight = Math.floor((NOON + shop.untilMidnight(NOON)) / 1000);
  assert.ok(text.includes(`<t:${midnight}:R>`), 'until midnight');
  assert.equal(midnight, Date.UTC(2026, 11, 17, 23, 0, 0) / 1000, 'Polish midnight');
  for (const bit of ['**1\u00a0000 🔨** – 10,00 zł', '**2\u00a0500 🔨** – 22,00 zł · **+14%** młotków gratis', `**5\u00a0000 🔨** – 40,00 zł · **+25%** młotków gratis · ${emoji(guild, 'trophy')} **najlepsza cena**`, `${emoji(guild, 'check')} nosisz **wszystko ze Sklepu**`, '**złota ścieżka w Sezonie**', 'na zawsze kupujesz **50% taniej**', '**10 🔨 codziennie**', 'Sklep → „Hammer+ i młotki”', 'żadnej przewagi w grze']) {
    assert.ok(text.includes(bit), `the card says ${bit}`);
  }
  assert.doesNotMatch(text, /\bkod|twórc|@everyone|@here|<@&/i, 'no codes, no pings');
  assert.deepEqual(versions(text), []);
  assert.doesNotMatch(textOf(payload), /🔨/, 'every 🔨 is the server\'s own coin');
  // the same all day long – the fingerprint does not change by the minute
  const { cardHash } = require('../src/builder/executor');
  assert.equal(cardHash(board.boardPayload(guild, NOON)), cardHash(board.boardPayload(guild, NOON + 3 * 60 * MIN)));
});

test('the offers on sale are on the card – the featured ones first, with their price, „co miesiąc” and what they give', async () => {
  resetShop();
  addOffer({ name: 'Pakiet zwykły', icon: '🧰', hammers: 200 });
  addOffer({ name: 'Klub *Hammer*', billing: 'month', price: 1299, plus: 'month', hammers: 500, icon: '💎', badge: 'Hit', featured: true, line: 'Co miesiąc coś nowego' });
  addOffer({ name: 'Ukryta', active: false });
  const text = plain(textOf(board.boardPayload(guild, NOON)));
  const club = text.indexOf('💎 **Klub \\*Hammer\\***');
  const plainOne = text.indexOf('🧰 **Pakiet zwykły**');
  assert.ok(club > 0 && plainOne > club, `featured first: ${text}`);
  assert.ok(text.includes('💎 **Klub \\*Hammer\\*** · `Hit` – **12,99 zł** co miesiąc\n> Hammer+ na każdy opłacony miesiąc + 500 🔨 co miesiąc – *Co miesiąc coś nowego*'), text);
  assert.ok(text.includes('🧰 **Pakiet zwykły** – **19,99 zł** jednorazowo\n> Hammer+ na 30 dni + 200 🔨'), text);
  assert.doesNotMatch(text, /Ukryta/, 'an offer off sale is not on the card');
  for (let i = 0; i < 4; i += 1) addOffer({ name: `Oferta ${i}` });
  assert.match(plain(textOf(board.boardPayload(guild, NOON))), /…i jeszcze 2 w launcherze/);
  store.setPlusPlans([{ id: 'm1', name: 'Miesiąc', days: 30, price: 800 }, { id: 'f', name: 'Na zawsze', days: 0, price: 5000 }]);
  assert.ok(plain(textOf(board.boardPayload(guild, NOON))).includes(`> **Miesiąc** – 8,00 zł\n> **Na zawsze** – 50,00 zł · ${emoji(guild, 'diamond')} **najbardziej się opłaca**`));
  // „Hammer+ / 7 dni” reads „7 dni” under the Hammer+ heading
  store.setPlusPlans([{ id: 'p7', name: 'Hammer+ / 7 dni', days: 7, price: 800 }]);
  assert.ok(plain(textOf(board.boardPayload(guild, NOON))).includes(`> **7 dni** – 8,00 zł\n${emoji(guild, 'check')} nosisz **wszystko ze Sklepu**`));
  resetShop();
});

test('a very full Sklep: the card stays under Discord\'s 4000 characters – it says less of the offers, never nothing', () => {
  const now = Date.now();
  store.setPlusPlans([7, 30, 90, 180, 365, 0].map((days, i) => ({ id: `p${i}`, name: `Hammer+ / ${days || 'na zawsze'} dni`, days, price: 800 + i * 600 })));
  shop.setPacks([[500, 600], [1000, 1000], [2500, 2200], [5000, 4000], [10000, 7500], [20000, 14000]].map(([hammers, price]) => ({ hammers, price, badge: 'Najlepszy wybór' })));
  // the longest names first – and five limited editions beside the offers
  const things = shop.FOR_SALE.filter((x) => !x.key.startsWith('cape/')).sort((a, b) => shop.labelOf(b).length - shop.labelOf(a).length).map((x) => x.key);
  for (const key of things.slice(40, 45)) shop.setLimited({ key, until: Date.now() + 5 * DAY, outOfPlus: true });
  const names = [];
  for (let i = 0; i < 6; i += 1) names.push(addOffer({ hammers: 1000, name: `Pakiet startowy numer ${i + 1}`, line: 'Wszystko na start w jednym pakiecie, taniej niż każda rzecz osobno', things: things.slice(i * 6, i * 6 + 6), badge: 'Najlepszy wybór' }).name);
  try {
    // (the fake server's emoji ids are short: counted as long as Discord's own)
    const long = (value) => String(value).replace(/<a?:\w+:\d+>/g, (m) => m.replace(/\d+>$/, `${'1'.repeat(19)}>`));
    const card = board.boardPayload(guild, now);
    const whole = textOf(card);
    assert.ok(long(whole).length < 4000, `${long(whole).length} characters`);
    assert.ok(board.textLength(card) <= board.MAX_TEXT);
    assert.ok(whole.includes(names[0]), 'the first offer is still there');
    assert.match(whole, /…i jeszcze \d+ w launcherze: \*\*Sklep → „Hammer\+ i młotki”\*\*/);
    assert.match(whole, /Paczki młotków/);
    assert.match(whole, /najbardziej się opłaca/);
  } finally {
    resetShop();
  }
  // An ordinary day is told in full.
  addOffer({ name: 'Mały pakiet', things: things.slice(0, 2) });
  const usual = textOf(board.boardPayload(guild, now));
  assert.ok(usual.includes('Mały pakiet') && !usual.includes('…i jeszcze'));
  resetShop();
});

test('the live card: edited in place when the shop changes, posted anew (the old one deleted) every Polish day – nothing twice', async () => {
  resetShop();
  const rec = () => db.guild(guild.id).offersBoard;
  const first = await board.sync(guild, NOON);
  const card = boardMsg();
  assert.equal(rec().board.id, card.id, 'the /zbuduj card is adopted as today\'s');
  assert.equal(rec().board.day, '2026-12-17');
  assert.ok(['edited', null].includes(first.board));
  assert.equal((await board.sync(guild, NOON + MIN)).board, null, 'nothing changed – nothing done');

  // the owner sets the deal to 40 % in the panel: the same message, edited in place
  const edits = card.edits ?? 0;
  shop.setSettings({ deal: 40 }, NOON);
  const res = await board.sync(guild, NOON + 2 * MIN);
  assert.equal(res.board, 'edited');
  assert.equal(boardMsg().id, card.id);
  assert.equal(card.edits, edits + 1);
  assert.match(plain(bodyText(card)), /Okazja dnia: −40%/);
  assert.deepEqual(card.files.map((f) => f.name), [board.bannerName('day')], 'the banner stays');
  assert.equal((await board.sync(guild, NOON + 3 * MIN)).board, null, 'once');

  // a new pack: in place as well
  shop.setPacks([{ hammers: 1000, price: 1000 }, { hammers: 10000, price: 7000, badge: 'Najlepsza cena' }]);
  assert.equal((await board.sync(guild, NOON + 4 * MIN)).board, 'edited');
  assert.ok(plain(bodyText(card)).includes('**10\u00a0000 🔨** – 70,00 zł · **+43%** młotków gratis · `Najlepsza cena`'), plain(bodyText(card)));

  // midnight: a fresh card at the bottom, the old one gone; the bot was off over midnight – the same at its next start
  // (the new pack has held long enough by now: its news card comes first, the live card under it)
  const tomorrow = NOON + DAY;
  const next = await board.sync(guild, tomorrow);
  assert.equal(next.posted, 1);
  assert.equal(next.board, 'moved');
  assert.equal(card.deleted, true, 'yesterday\'s card is deleted');
  const fresh = boardMsg();
  assert.notEqual(fresh.id, card.id);
  assert.equal(channel('offers').messageList.at(-1).id, fresh.id, 'the newest message');
  assert.equal(rec().board.day, '2026-12-18');
  assert.match(plain(bodyText(fresh)), /\*\*Piątek, 18 grudnia\*\*/);
  assert.deepEqual(fresh.files.map((f) => f.name), [board.bannerName('day')]);
  assert.equal((await board.sync(guild, tomorrow + 5 * MIN)).board, null, 'once a day');
  const later = await board.sync(guild, NOON + 3 * DAY);
  assert.equal(later.board, 'moved', 'two days off: one fresh card');
  assert.equal(channel('offers').messageList.filter((m) => /^# 🔥 Dziś w Sklepie/.test(bodyText(m))).length, 1, 'one live card on the channel');

  // deleted by hand: posted again at the next minute
  await boardMsg().delete();
  assert.equal((await board.sync(guild, NOON + 3 * DAY + MIN)).board, 'posted');
  assert.equal(channel('offers').messageList.filter((m) => /^# 🔥 Dziś w Sklepie/.test(bodyText(m))).length, 1);

  // a person's message under it: the card stays where it is (only edited) – nothing a person wrote is touched
  const mine = channel('offers').userMessage('300000000000000801', 'Ale okazja!');
  shop.setSettings({ deal: 25 }, NOON + 3 * DAY);
  assert.equal((await board.sync(guild, NOON + 3 * DAY + 2 * MIN)).board, 'edited');
  assert.equal(channel('offers').messageList.at(-1).id, mine.id);
  await mine.delete();

  // Discord does not answer about the card on a new day: nothing is sent twice – the next minute tries again
  const fetchWas = channel('offers').messages.fetch;
  channel('offers').messages.fetch = async () => { throw Object.assign(new Error('Service Unavailable'), { status: 503 }); };
  const count = channel('offers').messageList.length;
  assert.equal((await board.sync(guild, NOON + 4 * DAY)).board, null);
  assert.equal(channel('offers').messageList.length, count);
  channel('offers').messages.fetch = fetchWas;
  assert.equal((await board.sync(guild, NOON + 4 * DAY + MIN)).board, 'moved');
  assert.equal(channel('offers').messageList.filter((m) => /^# 🔥 Dziś w Sklepie/.test(bodyText(m))).length, 1);
  shop.setSettings({ deal: 30 }, NOON);
  shop.setPacks([]);
});

test('news cards: a new offer, pack, plan or thing and every price cut – once, after the change holds 2 minutes; the live card follows under it', async () => {
  resetShop();
  const t0 = NOON + 5 * DAY;
  const rec = () => db.guild(guild.id).offersBoard;
  delete rec().snap;
  const news = () => channel('offers').messageList.filter((m) => /^# (🆕|📉)/.test(bodyText(m)));
  await board.sync(guild, t0);
  assert.ok(rec().snap, 'the first look only takes note');
  const before = news().length;

  // the owner adds an offer and fixes its price twice within a minute: one card, with the last price
  const offer = addOffer({ name: 'Zimowy zestaw', icon: '❄️', hammers: 1500, things: ['cape/frost'], badge: 'Nowość', line: 'Tylko zimą' });
  assert.equal((await board.sync(guild, t0 + MIN)).posted, 0, 'waits');
  offers.update(offer.id, { name: 'Zimowy zestaw', billing: 'once', price: 2499, plus: 'days', plusDays: 30, hammers: 1500, things: ['cape/frost'] }, { currency: 'pln' });
  assert.equal((await board.sync(guild, t0 + 2 * MIN)).posted, 0, 'changed again – waits again');
  assert.equal((await board.sync(guild, t0 + 3 * MIN)).posted, 0, 'not two minutes yet');
  const res = await board.sync(guild, t0 + 5 * MIN);
  assert.equal(res.posted, 1);
  assert.equal(res.board, 'moved', 'the live card goes under the news');
  const card = news().at(-1);
  const text = plain(bodyText(card));
  assert.match(text, /^# 🆕 Nowość w Sklepie/);
  assert.ok(text.includes('### ❄️ Nowa oferta: Zimowy zestaw · `Nowość`\n> **24,99 zł** jednorazowo\n> Dostajesz: Hammer+ na 30 dni + 1500 🔨 + Peleryna: Mróz'), text);
  assert.deepEqual(card.files.map((f) => f.name), [board.bannerName('new')]);
  assert.deepEqual(card.body.allowedMentions, { parse: [] });
  assert.doesNotMatch(text, /@everyone|<@&|\bkod/i);
  assert.equal(channel('offers').messageList.at(-1).id, boardMsg().id, 'the live card is the newest message');
  assert.match(plain(bodyText(boardMsg())), /Zimowy zestaw/);
  assert.equal((await board.sync(guild, t0 + 10 * MIN)).posted, 0, 'told once');
  assert.equal(news().length, before + 1);

  // switched off and on again: not new any more; a price that goes up: not told
  offers.update(offer.id, { active: false });
  await board.sync(guild, t0 + 11 * MIN);
  await board.sync(guild, t0 + 14 * MIN);
  offers.update(offer.id, { active: true });
  shop.setSettings({ items: { 'wings/angel': 900 } }, t0);
  await board.sync(guild, t0 + 15 * MIN);
  assert.equal((await board.sync(guild, t0 + 18 * MIN)).posted, 0);
  assert.equal(news().length, before + 1);

  // price cuts: an offer, a pack, a thing, Hammer+'s discount – one „Przecena” card with the old and new prices
  offers.update(offer.id, { name: 'Zimowy zestaw', billing: 'once', price: 1999, plus: 'days', plusDays: 30, hammers: 1500, things: ['cape/frost'] }, { currency: 'pln' });
  shop.setPacks([{ hammers: 1000, price: 1000 }, { hammers: 2500, price: 1900 }, { hammers: 5000, price: 4000 }]);
  shop.setSettings({ items: { 'wings/angel': 500 }, plusPercent: 60 }, t0);
  await board.sync(guild, t0 + 20 * MIN);
  assert.equal((await board.sync(guild, t0 + 23 * MIN)).posted, 1);
  const sale = plain(bodyText(news().at(-1)));
  assert.match(sale, /^# 📉 Przecena w Sklepie/);
  for (const bit of ['❄️ **Zimowy zestaw**: ~~24,99 zł~~ → **19,99 zł**', 'Paczka **2\u00a0500 🔨**: ~~22,00 zł~~ → **19,00 zł**', 'Skrzydła: Anielskie: ~~900 🔨~~ → **500 🔨**', 'Z Hammer+ rzeczy ze Sklepu są teraz **60% taniej** (było 50%)']) {
    assert.ok(sale.includes(bit), `${bit}\n${sale}`);
  }
  assert.deepEqual(news().at(-1).files.map((f) => f.name), [board.bannerName('sale')]);

  // new: a pack, a Hammer+ plan, a thing back on the shelf, more młotki a day – „Nowości”
  shop.setSettings({ items: { 'cape/flame': 0 } }, t0);
  await board.sync(guild, t0 + 25 * MIN);
  await board.sync(guild, t0 + 28 * MIN);
  shop.setPacks([{ hammers: 1000, price: 1000 }, { hammers: 2500, price: 1900 }, { hammers: 5000, price: 4000 }, { hammers: 20000, price: 14000 }]);
  store.setPlusPlans([{ id: 'y', name: 'Rok', days: 365, price: 2500 }]);
  shop.setSettings({ items: { 'cape/flame': null }, daily: 15 }, t0);
  await board.sync(guild, t0 + 30 * MIN);
  assert.equal((await board.sync(guild, t0 + 33 * MIN)).posted, 1);
  const more = plain(bodyText(news().at(-1)));
  assert.match(more, /^# 🆕 Nowości w Sklepie/);
  for (const bit of ['Nowa paczka młotków\n> **20\u00a0000 🔨** – 140,00 zł', 'Nowy Hammer+\n> **Rok** – 25,00 zł', '**15 🔨 codziennie** za darmo (było 10)', 'Nowe w Sklepie\n> Peleryna: Płomień – **600 🔨**']) {
    assert.ok(more.includes(bit), `${bit}\n${more}`);
  }
  assert.deepEqual(versions(more), []);
  resetShop();
  shop.setSettings({ daily: 10, plusPercent: 50 }, t0);
  await board.sync(guild, t0 + 40 * MIN);
  await board.sync(guild, t0 + 43 * MIN);
});

test('news cards go after a week, and never more than 10 stay', async () => {
  const t0 = NOON + 20 * DAY;
  const rec = db.guild(guild.id).offersBoard;
  const ch = channel('offers');
  const old = await ch.send({ content: 'stara nowość' });
  const kept = [];
  for (let i = 0; i < 11; i += 1) kept.push(await ch.send({ content: `nowość ${i}` }));
  const gone = { id: '999999999999999990', at: t0 - 8 * DAY };
  rec.news = [{ id: old.id, at: t0 - 8 * DAY }, gone, ...kept.map((m, i) => ({ id: m.id, at: t0 - DAY + i }))];
  const res = await board.sync(guild, t0);
  assert.equal(res.removed, 3, 'a week old, one deleted by hand, the 11th newest');
  assert.equal(old.deleted, true);
  assert.equal(kept[0].deleted, true);
  assert.ok(kept.slice(1).every((m) => !m.deleted));
  assert.deepEqual(rec.news.map((n) => n.id), kept.slice(1).map((m) => m.id));
  assert.equal((await board.sync(guild, t0 + MIN)).removed, 0);
  for (const m of kept.slice(1)) await m.delete();
  rec.news = [];
});

test('the pure diff: new offers once, new packs / plans / things, cuts only downwards', () => {
  const before = { offers: { a: 1000 }, packs: { 1000: 1000 }, plans: { m: 800 }, things: { 'cape/gold': 400, 'wings/angel': 700 }, plusPercent: 50, daily: 10 };
  const after = { offers: { a: 900, b: 500, c: 700 }, packs: { 1000: 1100, 5000: 4000 }, plans: { m: 700, y: 2500 }, things: { 'cape/gold': 300, 'wings/angel': 800, 'sky_space/x': 200 }, plusPercent: 40, daily: 12 };
  const found = board.changes(before, after, ['c']);
  assert.deepEqual(found.offers, ['b'], 'c was told before');
  assert.deepEqual(found.packs, ['5000']);
  assert.deepEqual(found.plans, ['y']);
  assert.deepEqual(found.things, ['sky_space/x']);
  assert.deepEqual(found.cheaper, [{ kind: 'offer', id: 'a', was: 1000, price: 900 }, { kind: 'plan', id: 'm', was: 800, price: 700 }, { kind: 'thing', id: 'cape/gold', was: 400, price: 300 }]);
  assert.equal(found.plusPercent, null, 'a smaller Hammer+ discount is not news');
  assert.deepEqual(found.daily, { was: 10, now: 12 });
  const none = board.changes(after, after);
  assert.deepEqual([none.offers, none.packs, none.plans, none.things, none.cheaper, none.plusPercent, none.daily], [[], [], [], [], [], null, null]);
});

test('/zbuduj tylko:panels and the start-up card sync leave the live card to its own timer – and no other card is touched', async () => {
  const msg = boardMsg();
  const edits = msg.edits ?? 0;
  const posts = db.build(guild.id).posts;
  db.setBuild(guild.id, { ...db.build(guild.id), posts: { ...posts, offers: posts.offers.map(({ hash, ...rest }) => rest) } });
  const res = await refresh.refreshChanged(guild);
  assert.deepEqual([res.channels, res.edited, res.sent, res.removed, res.names], [0, 0, 0, 0, 0]);
  assert.equal(msg.edits ?? 0, edits);
  // tylko:panels redraws it in place like every other card (its banner included)
  const all = await refresh.refreshContent(guild);
  assert.deepEqual(all.errors, []);
  assert.equal(boardMsg().id, msg.id);
  assert.equal(msg.edits, edits + 1);
  assert.ok(db.build(guild.id).posts.offers[0].hash);
});

test('the moving banners: three looping GIFs under 4 MB, 960×300, many frames', () => {
  for (const kind of Object.keys(board.BANNERS)) {
    const file = board.bannerPath(kind);
    const buf = fs.readFileSync(file);
    assert.equal(buf.subarray(0, 6).toString('latin1'), 'GIF89a', kind);
    assert.deepEqual([buf.readUInt16LE(6), buf.readUInt16LE(8)], [960, 300], `${kind}: size`);
    assert.ok(buf.length < 4 * 1024 * 1024, `${kind}: ${buf.length} bytes`);
    assert.ok(buf.includes(Buffer.from('NETSCAPE2.0')), `${kind}: loops`);
    const frames = buf.toString('latin1').split('\x21\xf9\x04').length - 1; // one graphic control block per frame
    assert.ok(frames >= 50, `${kind}: ${frames} frames`);
  }
});

// ───────────── A server built before 17 December ─────────────

/** A launcher server as it was: #🎮 serwery in SPOŁECZNOŚĆ, #⭐ hammer-plus with the old name, no #🔥 oferty-dnia. */
async function oldServer() {
  const g = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild: g, mode: 'add', invokerId: g.ownerId });
  const b = db.build(g.id);
  await channel('offers', g).delete();
  const servers = await g.channels.create({ name: style.channelName('🎮 serwery'), type: ChannelType.GuildText, parent: b.categories.catCommunity });
  await channel('plus', g).setName(style.channelName('⭐ hammer-plus'));
  channel('plus', g).renameTimes = []; // (the rename above was the old /zbuduj's, long ago)
  const { offers: _o, ...channels } = b.channels;
  const { offers: _p, ...posts } = b.posts;
  db.setBuild(g.id, { ...b, channels: { ...channels, servers: servers.id }, posts });
  return { g, servers };
}

test('at the next start: #🎮 serwery is deleted once, #🔥 oferty-dnia made once right under #hammer-plus-i-młotki – nothing else touched', async () => {
  const { g, servers } = await oldServer();
  const mine = await g.channels.create({ name: '🎮・serwery', type: ChannelType.GuildText }); // the owner's own copy
  const before = g.channels.cache.size;
  const keep = { ...db.build(g.id).channels };
  delete keep.servers;
  await layoutsync.syncLayout(g.client);
  assert.equal(g.channels.cache.has(servers.id), false, '#serwery deleted');
  assert.equal(g.channels.cache.has(mine.id), true, 'a channel the bot does not remember stays');
  assert.equal(db.channelId(g.id, 'servers'), null);
  const made = channel('offers', g);
  assert.ok(made, '#oferty-dnia made');
  assert.equal(made.name, style.textChannelName(style.channelName('🔥 oferty-dnia')));
  assert.equal(made.topic, layoutChannel('offers').topic);
  assert.equal(made.parentId, db.build(g.id).categories.catLauncher);
  assert.deepEqual(order(g, 'catLauncher'), ['launcher', 'updates', 'news', 'plus', 'offers', 'events', 'faq', 'status']);
  assert.equal(g.channels.cache.size, before, 'one gone, one made');
  assert.deepEqual(Object.fromEntries(Object.entries(db.build(g.id).channels).filter(([k]) => k !== 'offers')), keep, 'every other channel stays remembered');
  // read-only like #hammer-plus-i-młotki
  const perms = (ch) => ch.overwriteList.map((o) => [o.id, o.allow, o.deny]).sort();
  assert.deepEqual(perms(made), perms(channel('plus', g)));
  // the live card is there, with its banner
  assert.equal(made.messageList.length, 1);
  assert.match(bodyText(made.messageList[0]), /Dziś w Sklepie/);
  assert.deepEqual(made.messageList[0].files.map((f) => f.name), [board.bannerName('day')]);
  assert.equal(db.build(g.id).posts.offers[0].id, made.messageList[0].id);

  // the next start: nothing new
  await layoutsync.syncLayout(g.client);
  assert.equal(g.channels.cache.size, before);
  // deleted by hand: it stays deleted (only /zbuduj tylko:update brings it back)
  await made.delete();
  await layoutsync.syncLayout(g.client);
  assert.equal(channel('offers', g), undefined);
  assert.equal(db.build(g.id).channels.offers, made.id);
  await mine.delete();
});

test('#serwery: one already deleted by hand is only forgotten; with no permission it stays remembered for the next start', async () => {
  const { g, servers } = await oldServer();
  const del = servers.delete;
  servers.delete = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
  assert.equal(await layoutsync.removeRetiredServers(g.client), 0);
  assert.equal(db.channelId(g.id, 'servers'), servers.id, 'kept for the next try');
  servers.delete = del;
  assert.equal(await layoutsync.removeRetiredServers(g.client), 1);
  assert.equal(g.channels.cache.has(servers.id), false);
  db.setBuild(g.id, { ...db.build(g.id), channels: { ...db.build(g.id).channels, servers: '999999999999999999' }, posts: { ...db.build(g.id).posts, servers: [] } });
  assert.equal(await layoutsync.removeRetiredServers(g.client), 0);
  assert.equal(db.channelId(g.id, 'servers'), null);
  assert.equal(db.build(g.id).posts.servers, undefined);
});

test('📋 współpraca becomes 📋 o-partnerstwach by itself after a deploy – a name given by hand stays', async () => {
  const { g } = await oldServer();
  const ch = channel('partnerships', g);
  await ch.setName(style.textChannelName(style.channelName('📋 współpraca'))); // (a server built before)
  ch.renameTimes = [];
  await refresh.refreshChanged(g);
  assert.equal(ch.name, style.textChannelName(style.channelName('📋 o-partnerstwach')));
  ch.renameTimes = [];
  await ch.setName('📋┃jak-dołączyć');
  ch.renameTimes = [];
  assert.equal(await refresh.syncNames(g), 0);
  assert.equal(ch.name, '📋┃jak-dołączyć');
});

test('#⭐ hammer-plus gets the new name a minute after the start – only while it has the bot\'s old name', async () => {
  const { g } = await oldServer();
  const plus = channel('plus', g);
  assert.equal(plus.name, style.textChannelName(style.channelName('⭐ hammer-plus')));
  const res = await refresh.refreshChanged(g);
  assert.equal(res.names, 1);
  assert.equal(plus.name, style.textChannelName(style.channelName('⭐ hammer-plus-i-młotki')));
  assert.equal(await refresh.syncNames(g), 0, 'once');
  // a name someone gave it by hand stays
  plus.renameTimes = [];
  await plus.setName('⭐┃sklep-i-plus');
  plus.renameTimes = [];
  assert.equal(await refresh.syncNames(g), 0);
  assert.equal(plus.name, '⭐┃sklep-i-plus');
  // Discord's rename limit: told, tried again at the next start
  await plus.setName(style.channelName('⭐ hammer-plus'));
  await plus.setName(style.channelName('⭐ hammer-plus'));
  const limited = { errors: [] };
  assert.equal(await refresh.syncNames(g, limited), 0);
  assert.match(limited.errors.join('\n'), /dwa razy na 10 minut/);
  plus.renameTimes = [];
  assert.equal(await refresh.syncNames(g), 1);
});

test('limited editions: named on the live card with their end, a news card when one starts, one „Ostatni dzień” card – no pings, no codes', async () => {
  const codes = require('../src/web/codes');
  resetShop();
  const g = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild: g, mode: 'add', invokerId: g.ownerId });
  const sent = () => channel('offers', g).messageList.map((m) => plain(bodyText(m)));
  await board.sync(g, NOON); // the first look only takes note
  const start = sent().length;

  // an edition that runs, one that still waits, one that is for chosen accounts only
  const until = NOON + 5 * DAY;
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until }, { now: NOON });
  shop.setLimited({ outOfPlus: true, key: 'hat/pirate', from: NOON + 2 * DAY, until }, { now: NOON });
  const item = codes.addItem({ type: 'cosmetic', slot: 'cape', ref: 'galaxy', name: 'Peleryna OG', code: 'TAJNYKOD1', og: true, maxPeople: 50, price: 400 }, '1');
  const hidden = codes.addItem({ type: 'cosmetic', slot: 'cape', ref: 'galaxy', name: 'Tylko dla ekipy', code: 'TAJNYKOD2', price: 400, nicks: 'Steve' }, '1');
  Object.assign(item, { createdAt: NOON, expiresAt: until + DAY });
  Object.assign(hidden, { createdAt: NOON, expiresAt: until });
  const stamp = `do <t:${until / 1000}:f> (<t:${until / 1000}:R>)`;
  const card = plain(textOf(board.boardPayload(g, NOON)));
  assert.ok(card.includes(`### ⏳ Edycje limitowane\n> ⏳ **Skrzydła: Galaktyczne** – **700 🔨** · ${stamp}`), card);
  assert.match(card, /\*\*Peleryna OG\*\* – \*\*400 🔨\*\* · do .+ · zostało \*\*50\*\* szt\./);
  assert.doesNotMatch(card, /pirata|Tylko dla ekipy|TAJNYKOD/, 'not before its start, not one for chosen accounts, never a code');
  assert.deepEqual(versions(card), []);

  // told once, after the change has held for two minutes – as an edition, not as a plain new thing
  assert.equal((await board.sync(g, NOON + MIN)).posted, 0);
  assert.equal((await board.sync(g, NOON + 4 * MIN)).posted, 1);
  const news = channel('offers', g).messageList.find((m) => /Nowe edycje limitowane/.test(bodyText(m)));
  assert.deepEqual(news.files.map((f) => f.name), [board.bannerName('limited')]);
  assert.ok(fs.existsSync(board.bannerPath('limited')));
  assert.deepEqual(news.body.allowedMentions, { parse: [] });
  assert.match(plain(bodyText(news)), /Skrzydła: Galaktyczne.+\n.+Peleryna OG/);
  assert.doesNotMatch(plain(bodyText(news)), /Nowe w Sklepie|TAJNYKOD|@/);
  // a longer date is no news
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until: until + DAY }, { now: NOON + 5 * MIN });
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until }, { now: NOON + 6 * MIN });
  for (const m of [7, 8, 11, 12]) assert.equal((await board.sync(g, NOON + m * MIN)).posted, 0);

  // the pirate hat starts: only it is told
  const starts = NOON + 2 * DAY;
  await board.sync(g, starts);
  assert.equal((await board.sync(g, starts + 3 * MIN)).posted, 1);
  assert.match(sent().find((x) => /Nowa edycja limitowana/.test(x)), /pirata/);

  // the last 24 hours: one card for both that end then, once
  assert.equal((await board.sync(g, until - DAY - MIN)).posted, 0);
  assert.equal((await board.sync(g, until - DAY)).posted, 1);
  const last = sent().filter((x) => /Ostatni dzień/.test(x));
  assert.equal(last.length, 1);
  assert.match(last[0], /# ⏳ Ostatni dzień edycji limitowanych/);
  assert.ok(last[0].includes('Skrzydła: Galaktyczne') && /pirata/.test(last[0]) && !last[0].includes('Peleryna OG'), last[0]);
  for (const h of [1, 5, 23]) assert.equal((await board.sync(g, until - DAY + h * 3600_000)).posted, 0);

  // over: gone from the card, nothing posted about it
  const after = plain(textOf(board.boardPayload(g, until)));
  assert.doesNotMatch(after, /Skrzydła: Galaktyczne|pirata/);
  await board.sync(g, until);
  assert.equal((await board.sync(g, until + 3 * MIN)).posted, 1, 'only „Ostatni dzień” of the OG cape');
  assert.equal(sent().filter((x) => /Ostatni dzień edycji limitowanej/.test(x)).length, 1);
  assert.ok(sent().length > start);
  for (const i of [item, hidden]) codes.removeItem(i.id);
  resetShop();
});

test('a limited edition of a thing the published launcher does not have yet is told only once that launcher is out; a short one gets no „Ostatni dzień”', () => {
  resetShop();
  store.saveRelease({ version: '2.0.5', file: 'Hammer-Launcher-Setup-2.0.5.exe', at: NOON, size: 1 });
  store.setCurrentRelease('2.0.5');
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until: NOON + 3 * DAY }, { now: NOON }); // from launcher 2.0.6
  shop.setLimited({ outOfPlus: true, key: 'cape/galaxy', until: NOON + 3 * DAY }, { now: NOON }); // every launcher has it
  assert.deepEqual(shop.limitedNow(NOON).map((x) => x.key), ['cape/galaxy']);
  assert.deepEqual(Object.keys(board.snapshot(NOON).limited), ['cape/galaxy']);
  store.saveRelease({ version: '2.0.6', file: 'Hammer-Launcher-Setup-2.0.6.exe', at: NOON, size: 1 });
  store.setCurrentRelease('2.0.6');
  assert.equal(shop.limitedNow(NOON).length, 2);
  // a snapshot kept before there were editions tells nothing about them
  const old = board.snapshot(NOON);
  delete old.limited;
  assert.deepEqual(board.changes(old, board.snapshot(NOON)).limited, []);
  assert.deepEqual(board.changes({ ...board.snapshot(NOON), limited: {} }, board.snapshot(NOON)).limited.sort(), ['cape/galaxy', 'wings/galaxy']);
  resetShop();
});
