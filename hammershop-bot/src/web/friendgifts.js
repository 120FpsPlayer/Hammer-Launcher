'use strict';

/**
 * „Prezent dla znajomego” (the owner, 29 December: „kupujesz rzecz komuś z listy znajomych, a jemu wyskakuje „Prezent od…””) –
 * a player buys a thing of the Sklep with their own młotki and it is on a friend's Minecraft account at once, for good.
 *
 *   · only friends (src/web/community.js, both sides), only what the Sklep sells right now, one thing at a time;
 *   · never młotki themselves: a wallet that could be emptied into another one would be sold and stolen;
 *   · the full price of the day: Hammer+ makes one's own things cheaper, not a friend's – unless the owner switches that on
 *     (/admin → „Sklep”, `giftPlus`); „Okazja dnia” counts, „Wspieraj twórcę” too;
 *   · a friend who has the thing for good already is not sold a second one; what only their Hammer+ lends can be given;
 *   · a few words may go with it (TEXT letters, through the bad-word filter, no links);
 *   · nothing is taken back: the launcher says so before the button. The owner can still take a thing away in /admin.
 *
 *   GET  shop/gift?key=   → { gift { key, name, price, was?, balance, left (today), text (letters), friends [{ mc, name, status, has, wants? (on their „Lista życzeń”) }] } }
 *   POST shop/gift        { key, to, text?, price (what the player saw), requestId } → { given { id, key, name, to { mc, name },
 *                         price, hammers, support? }, shop }   402 too few młotki, 403 not a friend, 409 has it / dearer now,
 *                         410 an edition that is over, 429 more than A_DAY; the same requestId again is the same gift.
 *
 * The friend's launcher shows it like a present from the team (`gifts` of GET items – drops.js has the shape), with
 * from { mc, name }: „Prezent od X” in the window and in the note on the screen, within seconds when it is running (chat.nudge).
 *
 * Kept in the shop's data beside the wallets – one file, one save: store.shop().friendGifts = [{ id, r (requestId), from { mc,
 * name }, to { mc, name }, key, name, text, price, at }], the newest first, for KEEP_MS.
 */

const crypto = require('node:crypto');
const store = require('./store');
const shop = require('./shop');
const codes = require('./codes');
const limited = require('./limited');
const giftcodes = require('./giftcodes');
const chatfilter = require('../features/chatfilter');

const TEXT = 60;
const A_DAY = 20; // gifts one account can give in a Polish day
const KEEP_MS = 60 * 86_400_000;
const SHOWN_MS = 30 * 86_400_000; // how long a launcher that comes back still shows it
const SHOWN = 5;
const MAX = 20_000;
const NOTIFY_FROM = '2.1.1'; // the first launcher with notes for presents (drops.js NOTIFY_FROM)
const REQUEST = /^[A-Za-z0-9_-]{8,64}$/;
const MC = /^[0-9a-f]{32}$/;
const LINK = /https?:|www\.|discord\s*\.?\s*gg|\b[a-z0-9-]{2,}\.(?:com|net|org|pl|gg|eu|io|me|xyz|shop|store|online|site|ru)\b/i;

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
const community = () => require('./community'); // (it brings the launcher's sessions along – only when somebody gives)

const list = () => (Array.isArray(store.shop().friendGifts) ? store.shop().friendGifts : []);
/** Does the discount of the giver's Hammer+ count for a gift as well? The owner's switch, off until he says so. */
const plusCounts = () => store.shop().giftPlus === true;

function textOf(value) {
  const text = line(value);
  if (!text) return '';
  if (text.length > TEXT) throw problem(400, `Dopisek: najwyżej ${TEXT} znaków.`);
  if (LINK.test(text)) throw problem(400, 'W dopisku nie może być linków ani adresów.');
  if ([text, text.replace(/[^\p{L}\p{N}]+/gu, ' '), text.replace(/[^\p{L}\p{N}]+/gu, '')].some((x) => chatfilter.findBadWord(x))) throw problem(400, 'Tego dopisku nie można użyć – napisz inaczej.');
  return text;
}

/** What is being given: { key, name, price, was, edition } – as the Sklep sells it at this very moment, else the reason in Polish. */
function thingOf(keyRaw, { plus = false, now = Date.now() } = {}) {
  const key = String(keyRaw ?? '');
  const id = /^item\/([0-9a-f]{10})$/.exec(key)?.[1];
  if (id) {
    const item = codes.findItem(id);
    if (!item || item.price == null) throw problem(404, shop.GONE);
    const late = codes.lateFor(item, { now, after: 'Nic nie zostało pobrane.' });
    if (late) throw problem(410, late);
    return { key, item, name: item.name, price: item.price, was: null };
  }
  const entry = shop.BY_KEY.get(key);
  const late = entry ? limited.refusal(shop.windowOf(key), shop.labelOf(entry), { now, after: 'Nic nie zostało pobrane.' }) : null;
  if (late) throw problem(410, late);
  const full = entry ? shop.priceFor(entry, now, false) : 0;
  if (!full) throw problem(404, shop.GONE);
  const price = plus && plusCounts() ? shop.priceFor(entry, now, true) : full;
  const base = shop.basePrice(entry);
  return { key, entry, name: shop.labelOf(entry), price, was: price < base ? base : null };
}
const hasIt = (mc, thing, now) => (thing.item ? codes.ownedBy(mc, now).some((h) => h.item === thing.item) : shop.heldKeys(mc, now, { forGood: true }).has(thing.key));

const givenToday = (mc, now) => list().filter((g) => g.from.mc === mc && shop.dayOf(g.at) === shop.dayOf(now)).length;

/** What the launcher's window needs: the price and the friends, each with „ma to już”. */
function offer(account, key, { plus = false, now = Date.now() } = {}) {
  const thing = thingOf(key, { plus, now });
  const friends = community().friendsList(account.mc, now).friends.map((f) => ({ mc: f.mc, name: f.name, status: f.status, has: hasIt(f.mc, thing, now), ...(require('./wishes').wants(f.mc, thing.key, now) && { wants: true }) }));
  return { key: thing.key, name: thing.name, price: thing.price, ...(thing.was && { was: thing.was }), balance: shop.balanceOf(account.mc), left: Math.max(0, A_DAY - givenToday(account.mc, now)), text: TEXT, friends };
}

const publicGift = (g) => ({ id: g.id, key: g.key, name: g.name, to: { ...g.to }, price: g.price });

/** One gift: paid by the giver, on the friend's account at once. The same request asked twice is one gift. */
function give(account, body = {}, { plus = false, friendPlus = false, now = Date.now() } = {}) {
  const r = String(body.requestId ?? '');
  if (!REQUEST.test(r)) throw problem(400, 'Spróbuj jeszcze raz – odśwież Sklep.');
  const before = list().find((g) => g.r === r && g.from.mc === account.mc);
  if (before) return { ...publicGift(before), hammers: shop.balanceOf(account.mc), already: true };

  const to = String(body.to ?? '');
  if (!MC.test(to) || to === account.mc || !community().areFriends(account.mc, to)) throw problem(403, 'Prezent możesz dać tylko komuś z listy znajomych.');
  const name = line(community().nameOf(to)) || 'znajomy';
  const text = textOf(body.text);
  const thing = thingOf(body.key, { plus, now });
  if (hasIt(to, thing, now)) throw problem(409, `${name} ma to już na zawsze. Nic nie zostało pobrane – wybierz coś innego.`);
  if (givenToday(account.mc, now) >= A_DAY) throw problem(429, `To już ${A_DAY} prezentów dzisiaj – kolejne możesz dać jutro.`);
  if (Number.isInteger(body.price) && body.price >= 0 && thing.price > body.price) throw problem(409, `Cena się zmieniła – teraz to ${thing.price} ${shop.HAMMER}. Sprawdź i daj prezent jeszcze raz.`);
  const balance = shop.balanceOf(account.mc);
  if (balance < thing.price) throw problem(402, `Brakuje Ci ${thing.price - balance} ${shop.HAMMER} – prezent kosztuje ${thing.price} ${shop.HAMMER}, a masz ${balance} ${shop.HAMMER}.`);

  const friend = { mc: to, name };
  if (thing.item) {
    const why = codes.unavailable(thing.item, friend, { plus: friendPlus, now });
    if (why) throw problem(409, `Tego nie można podarować tej osobie. ${why} Nic nie zostało pobrane.`);
    codes.take(thing.item, friend, { plus: friendPlus, now, shop: true });
  } else {
    shop.giveThing(friend, thing.key, { now, season: thing.entry.season ?? null });
  }
  const w = shop.move(account.mc, -thing.price, 'present', `Prezent dla ${name}: ${thing.name}`, { nick: account.name, now, key: thing.key });
  const extra = shop.brings(account, thing.price, { plus, now }); // (the creator one supports, XP in the season)
  const gift = { id: crypto.randomBytes(5).toString('hex'), r, from: { mc: account.mc, name: line(account.name).slice(0, 16) || 'Znajomy' }, to: { mc: to, name }, key: thing.key, name: thing.name, text, price: thing.price, at: now };
  store.shop(true).friendGifts = [gift, ...list().filter((g) => now - g.at < KEEP_MS)].slice(0, MAX);
  store.saveShop();
  return { ...publicGift(gift), hammers: w.balance, ...extra };
}

/** What the friend's launcher shows, in the shape of a present from the team (drops.js forAccount) with `from`. */
function forAccount(mc, now = Date.now(), { launcher = null } = {}) {
  const notes = Boolean(launcher) && !shop.olderThan(launcher, NOTIFY_FROM);
  return list()
    .filter((g) => g.to.mc === mc && now - g.at <= SHOWN_MS)
    .slice(0, SHOWN)
    .map((g) => {
      const part = { type: 'thing', key: g.key, name: g.name };
      const parts = { [g.key]: { status: 'granted', name: g.name } };
      const title = `Prezent od ${g.from.name}`;
      return {
        id: g.id, text: g.text, at: g.at, from: { ...g.from },
        ...(notes && { notify: { title: title.slice(0, 30), text: g.text ? `${g.name} – „${g.text}”` : g.name } }),
        ...giftcodes.resultOf({ code: '', name: title, parts: [part] }, { mc, parts }, { already: false }),
      };
    });
}
/** When this account last got one (ms | null) – with drops.lastFor in the answer its launcher waits for (chat.js). */
const lastFor = (mc) => list().find((g) => g.to.mc === mc)?.at ?? null;

module.exports = { TEXT, A_DAY, NOTIFY_FROM, offer, give, forAccount, lastFor, plusCounts, list };
