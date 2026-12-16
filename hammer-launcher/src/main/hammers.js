'use strict';

/**
 * Sklep i młotki 🔨 – the shop inside the launcher (the website's side: hammershop-bot/src/web/shop.js).
 *
 * Młotki are the shop's currency, kept by the website per Minecraft account – the launcher never keeps a balance of
 * its own, it shows the website's last answer:
 *
 *   state = { hammers, plus, plusPercent, daily { amount, available, claimed, resetsIn }, payments, packs [{ id,
 *             hammers, price, text, bonus }], currency, deal { key, percent, endsIn } | null, catalogue [entry],
 *             history [{ d, why, text, at, key? }], at, account }
 *   entry = { key: '<kind>/<id>', kind: cape | wings | halo | hat | pet | trail | emote | sky | sword | pickaxe | bow, id, name, price, owned,
 *             plus, was?, deal?, plusOff?, plusPrice?, moving?, duo? } – a look sold singly, for good. plus: an active
 *             Hammer+ gives it for free (its starter set – plusset.js); price: what this account pays (with Hammer+
 *             plusPercent less – plusOff); plusPrice: what it would pay with Hammer+; was: the price before discounts
 *         | { key: 'item/<id>', kind: 'exclusive', id, name, description, type, price, owned, plus: false, og, total?,
 *             left?, endsAt?, locked?, slot?, ref?, emote?, sky?, cape?, variant?, picture?, image? }
 *                                                                          – a thing only the shop has (a priced item)
 *
 * Every call goes with the launcher's community session (social.js → call), so the website knows which Minecraft
 * account asks – nobody types a nick, and a pack bought by card lands on the account that is signed in here. A pack is
 * paid in the system browser (Stripe Checkout): checkout() opens it, and refresh({ check: true }) asks the website to
 * look at Stripe now. What was bought is held like an item on a code (codeitems.js), so wearing it, the game's
 * „unlocked” list and a start without a connection work the same way – buy() asks for those items again.
 *
 * A pack can be bought with a creator / promo code (the website's hammershop-bot/src/web/codes.js): promo(code) asks
 * what the code does – { code, label, creator, packs [{ id, price, discount, total, text, note? }] } (only the packs the
 * code works on) – and checkout(pack, code) pays the lower price. A creator's own reward shows in the history as
 * `why: 'creator'`.
 */

const crypto = require('node:crypto');
const { cleanPlusPercent } = require('./plusset');

const KINDS = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'emote', 'sky', 'sword', 'pickaxe', 'bow', 'exclusive']; // sword, pickaxe, bow: item skins
const TYPES = ['cape', 'skin', 'cosmetic', 'emote', 'sky'];
const SLOTS = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'sword', 'pickaxe', 'bow'];
const WHY = ['pack', 'daily', 'buy', 'gift', 'taken', 'creator'];
const PROMO_CODE = /^[A-Z0-9_-]{4,24}$/;
const PACK = /^p\d{1,7}$/;
const ID = /^[a-z0-9_-]{1,32}$/;
const KEY = /^(?:(?:cape|wings|halo|hat|pet|trail|emote|sky|sword|pickaxe|bow)\/[a-z0-9_-]{1,32}|item\/[0-9a-f]{10})$/;
const PICTURE = /^\/api\/launcher\/items\/([0-9a-f]{16})\.png$/;
const MAX_ENTRIES = 400;
const MAX_PICTURES = 60;
const NO_ACCOUNT = 'Zaloguj się kontem Microsoft, żeby wejść do Sklepu.';

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, max = 1e9) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** One catalogue entry of the website's answer, checked field by field – null when it is not usable. */
function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string' || !KEY.test(raw.key) || !KINDS.includes(raw.kind)) return null;
  const price = int(raw.price, 1e7);
  if (!price) return null;
  const [kind, id] = raw.key.split('/');
  if ((raw.kind === 'exclusive') !== (kind === 'item')) return null;
  const entry = { key: raw.key, kind: raw.kind, id, name: text(raw.name, 60) || 'Przedmiot', price, owned: raw.owned === true, plus: raw.plus === true };
  if (raw.kind !== 'exclusive') {
    if (kind !== raw.kind || raw.id !== id) return null;
    // was: the price before the discounts – the day's deal (the website says its percent; true from older answers)
    // and Hammer+'s own (plusOff: its percent, for an account with Hammer+); plusPrice: what Hammer+ would make it
    const was = int(raw.was, 1e7);
    if (was && was > price) {
      entry.was = was;
      if (raw.deal === true || (int(raw.deal, 99) ?? 0) > 0) entry.deal = true;
      const plusOff = int(raw.plusOff, 90);
      if (plusOff) entry.plusOff = plusOff;
    }
    const plusPrice = int(raw.plusPrice, 1e7);
    if (plusPrice && plusPrice < price) entry.plusPrice = plusPrice;
    if (raw.moving === true) entry.moving = true;
    if (raw.duo === true && raw.kind === 'emote') entry.duo = true;
    return entry;
  }
  if (!TYPES.includes(raw.type)) return null;
  Object.assign(entry, { type: raw.type, description: text(raw.description, 200), og: raw.og === true, plusOnly: raw.plusOnly === true });
  for (const k of ['total', 'left', 'n']) if (int(raw[k]) != null) entry[k] = int(raw[k]);
  if (int(raw.endsAt, 1e14)) entry.endsAt = int(raw.endsAt, 1e14);
  if (text(raw.locked, 200)) entry.locked = text(raw.locked, 200);
  const picture = typeof raw.picture === 'string' && PICTURE.test(raw.picture) ? raw.picture : null;
  if (raw.type === 'cape') {
    if (!picture || typeof raw.cape !== 'string' || !/^item\/[0-9a-f]{16}$/.test(raw.cape)) return null;
    Object.assign(entry, { cape: raw.cape, picture });
  }
  if (raw.type === 'skin') {
    if (!picture) return null;
    Object.assign(entry, { picture, variant: raw.variant === 'slim' ? 'slim' : 'classic' });
  }
  if (raw.type === 'cosmetic') {
    if (!SLOTS.includes(raw.slot) || !ID.test(raw.ref ?? '')) return null;
    Object.assign(entry, { slot: raw.slot, ref: raw.ref });
  }
  if (raw.type === 'emote') {
    if (!ID.test(raw.emote ?? '')) return null;
    entry.emote = raw.emote;
  }
  if (raw.type === 'sky') {
    if (!ID.test(raw.sky ?? '')) return null;
    entry.sky = raw.sky;
  }
  return entry;
}

/** The website's whole answer, cleaned – null when it is not a shop state at all. */
function cleanState(raw) {
  if (!raw || typeof raw !== 'object' || int(raw.hammers) == null || !Array.isArray(raw.catalogue)) return null;
  const daily = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
  const packs = (Array.isArray(raw.packs) ? raw.packs : [])
    .slice(0, 8)
    .map((p) => (p && PACK.test(p.id ?? '') && int(p.hammers, 1e7) && int(p.price, 1e8) ? { id: p.id, hammers: p.hammers, price: p.price, text: text(p.text, 24) || `${(p.price / 100).toFixed(2)}`, bonus: int(p.bonus, 900) ?? 0 } : null))
    .filter(Boolean);
  const catalogue = raw.catalogue.slice(0, MAX_ENTRIES).map(cleanEntry).filter(Boolean);
  const dealEntry = catalogue.find((e) => e.deal && e.key === raw.deal?.key);
  return {
    hammers: raw.hammers,
    plus: raw.plus === true,
    // what Hammer+ takes off the Sklep (percent, 0 = nothing; the default until the website says it)
    plusPercent: cleanPlusPercent(raw.plusPercent),
    daily: { amount: int(daily.amount, 1e5) ?? 0, available: daily.available === true, claimed: daily.claimed === true, resetsIn: int(daily.resetsIn, 2 * 86_400_000) ?? 0 },
    payments: raw.payments === true && packs.length > 0,
    packs,
    currency: /^[a-z]{3}$/.test(raw.currency ?? '') ? raw.currency : 'pln',
    deal: dealEntry ? { key: dealEntry.key, percent: int(raw.deal.percent, 99) ?? 0, endsIn: int(raw.deal.endsIn, 2 * 86_400_000) ?? 0 } : null,
    catalogue,
    history: (Array.isArray(raw.history) ? raw.history : [])
      .slice(0, 30)
      .map((l) => (l && Number.isInteger(l.d) && Math.abs(l.d) <= 1e9 && WHY.includes(l.why) ? { d: l.d, why: l.why, text: text(l.text, 80), at: int(l.at, 1e14) ?? 0, ...(typeof l.key === 'string' && KEY.test(l.key) && { key: l.key }) } : null))
      .filter(Boolean),
  };
}

/** A code as a person types it: spaces off, capitals – '' when it cannot be a code. */
function cleanCode(raw) {
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return PROMO_CODE.test(code) ? code : '';
}

/** The website's answer about a code, checked field by field – null when it is not usable. */
function cleanPromo(raw) {
  const code = cleanCode(raw?.code);
  if (!code || !Array.isArray(raw.packs)) return null;
  const packs = raw.packs
    .slice(0, 8)
    .map((p) => {
      const price = int(p?.price, 1e8);
      const total = int(p?.total, 1e8);
      const discount = int(p?.discount, 1e8);
      if (!p || !PACK.test(p.id ?? '') || !price || !total || !discount || total >= price || price - discount !== total) return null;
      // percent: the pack's own discount (a code may give every pack another one) – 1–90, left out for a fixed amount
      const percent = Number.isInteger(p.percent) && p.percent >= 1 && p.percent <= 90 ? p.percent : null;
      return { id: p.id, price, discount, total, text: text(p.text, 24) || (total / 100).toFixed(2), ...(percent && { percent }), ...(text(p.note, 160) && { note: text(p.note, 160) }) };
    })
    .filter(Boolean);
  if (!packs.length) return null;
  return { code, label: text(raw.label, 16), creator: text(raw.creator, 40) || null, packs };
}

/** Is this the page a pack is paid on? Only Stripe's own checkout, over https. */
function checkoutUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && (u.hostname === 'checkout.stripe.com' || u.hostname.endsWith('.stripe.com')) ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * call(method, pathname, json): one call with the community session (social.js) – throws the website's own Polish
 * refusal. account(): the selected account { id, name } | null. codeItems: codeitems.js (what was bought is held like
 * an item on a code). pictureOf(pathname): the PNG bytes of an item's picture (shopapi.itemPicture). openUrl(url):
 * the system browser. emit(channel, payload): to the window ('hammers:update'). onChange(): a purchase changed what
 * the account holds (the running game's file is written again).
 */
function createHammers({ call, account, codeItems = null, pictureOf = async () => null, openUrl = async () => {}, emit = () => {}, onChange = () => {}, now = () => Date.now() }) {
  const known = new Map(); // account id → the last state
  const pictures = new Map(); // picture path → data URL

  const who = () => {
    const a = account();
    if (!a?.id) throw new Error(NO_ACCOUNT);
    return a;
  };

  /** The pictures of the shop-only things (capes and skins from pictures) as data URLs – fetched once. */
  async function withPictures(state) {
    const need = state.catalogue.filter((e) => e.picture && !pictures.has(e.picture)).slice(0, MAX_PICTURES);
    await Promise.all(
      need.map(async (e) => {
        try {
          const bytes = await pictureOf(e.picture);
          if (bytes?.length) pictures.set(e.picture, `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`);
        } catch {
          // shown without its picture
        }
      }),
    );
    for (const e of state.catalogue) if (e.picture && pictures.has(e.picture)) e.image = pictures.get(e.picture);
    return state;
  }

  /** Remembers the website's answer for the account and tells the window. */
  async function keep(a, raw) {
    const clean = cleanState(raw);
    if (!clean) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    const state = { ...(await withPictures(clean)), at: now(), account: { id: a.id, name: a.name ?? '' } };
    known.set(a.id, state);
    emit('hammers:update', state);
    return state;
  }

  /** The last known state of the selected account – null before the first answer (or without an account). */
  function state() {
    const a = account();
    return (a?.id && known.get(a.id)) || null;
  }

  /** Asks the website. check: also look at Stripe for a pack that was just paid. */
  async function refresh({ check = false } = {}) {
    const a = who();
    const res = await call('GET', check ? '/shop?check=1' : '/shop');
    return keep(a, res?.shop);
  }

  /** What the account holds changed (a purchase): the items again, then the running game hears it. Never throws. */
  async function holdingsChanged() {
    try {
      await codeItems?.refresh();
    } catch {
      // the next look at the Skórka page asks again
    }
    try {
      onChange();
    } catch {
      // the next start writes the game's file anyway
    }
  }

  /** Buys one thing with młotki → { bought { key, name, price, hammers, item? }, shop }. */
  async function buy(key) {
    const a = who();
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
    const res = await call('POST', '/shop/buy', { key });
    const shop = await keep(a, res?.shop);
    await holdingsChanged();
    const b = res?.bought ?? {};
    return { bought: { key, name: text(b.name, 60), price: int(b.price, 1e7) ?? 0, hammers: int(b.hammers) ?? shop.hammers, ...(int(b.item?.n) && { n: b.item.n }) }, shop };
  }

  /** The daily młotki of an active Hammer+ → { claimed, shop }. */
  async function claim() {
    const a = who();
    const res = await call('POST', '/shop/claim', {});
    return { claimed: int(res?.claimed, 1e5) ?? 0, shop: await keep(a, res?.shop) };
  }

  /** What a creator / promo code does to the packs → { code, label, creator, packs } – the website's refusal is thrown. */
  async function promo(codeRaw) {
    who();
    const code = cleanCode(codeRaw);
    if (!code) throw new Error('Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    const res = await call('POST', '/shop/promo', { code });
    const clean = cleanPromo(res?.promo);
    if (!clean) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    return clean;
  }

  /** Opens the payment page of a pack in the system browser → { order, opened }. code: a creator / promo code. */
  async function checkout(pack, codeRaw = '') {
    who();
    if (typeof pack !== 'string' || !PACK.test(pack)) throw new Error('Nie ma już takiej paczki – odśwież Sklep.');
    const code = cleanCode(codeRaw);
    if (codeRaw && !code) throw new Error('Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    const res = await call('POST', '/shop/checkout', { pack, requestId: crypto.randomUUID(), ...(code && { promo: code }) });
    const url = checkoutUrl(res?.url);
    if (!url) throw new Error('Nie udało się otworzyć płatności – spróbuj za chwilę.');
    await openUrl(url);
    return { order: text(res.order, 40), opened: true };
  }

  return { state, refresh, buy, claim, promo, checkout };
}

module.exports = { createHammers, cleanState, cleanEntry, cleanPromo, cleanCode, checkoutUrl, KINDS };
