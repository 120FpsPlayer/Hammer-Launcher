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
 *             plus, was?, deal?, plusOff?, plusPrice?, moving?, duo?, og?, season?, seasonName? } – a look sold singly, for
 *             good. plus: an active Hammer+ wears it too, while it runs (plusset.js – nearly everything; bought during
 *             Hammer+ it stays for good); price: what this account pays (with Hammer+ plusPercent less – plusOff);
 *             plusPrice: what it would pay with Hammer+; was: the price before discounts; season: won in that season
 *             („Sezon 1”), put into the Sklep by the owner once its month was over – og, Hammer+ has no part in it
 *         | { key: 'item/<id>', kind: 'exclusive', id, name, description, type, price, owned, plus: false, og, total?,
 *             left?, endsAt?, locked?, slot?, ref?, emote?, sky?, cape?, variant?, picture?, image? }
 *                                                                          – a thing only the shop has (a priced item)
 *
 * Limited editions (from 2.0.6 – hammershop-bot/src/web/limited.js): an entry of either kind may carry limited { until,
 * from? } (it can be got only then) and got (when the account got it); state.limited { '<kind>/<id>': { until, from? } }
 * names every edition of the catalogue, also those that are over – the entry of such a thing comes only to its owners,
 * so an older launcher simply has nothing to sell. state.skew: the website's clock minus this computer's (ms) – the
 * countdowns go by the website's (renderer/js/limited.js); an older website says no time: 0.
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
 *
 * „Hammer+ i młotki” (from 2.0.1 – the website's hammershop-bot/src/web/offerpay.js): the state also carries
 *
 *   plans [{ id, name, days (0 = forever), price, text }]                 – Hammer+ for this very account, paid by card
 *   offers [{ id, name, line, price, text, billing: once | month, plus: { days } | { forever } | { monthly } | null,
 *             hammers, things [{ key, name }], gives, icon, iconPicture?, iconBg, banner?, colors [a, b], badge, featured,
 *             subscribed?, iconImage?, bannerImage? }]                    – the owner's offers (pictures as data URLs)
 *   subscriptions [{ id, offer, name, price, text, state: active | ending | past_due | ended, periodEnd, since,
 *                    payments, gives, plus, hammers }]
 *   plusUntil                                                             – Hammer+ of the account: ms | 0 (forever) | null
 *
 * checkout({ pack | plan | offer }, code) opens Stripe for any of them (a monthly offer starts a subscription);
 * subscription(id, 'cancel' | 'resume') ends it with the paid month or renews it again; promo(text, { all: true }) is
 * the field „Kod twórcy albo promocyjny” of the window before paying (→ what the code takes off the packs, plans and
 * offers); code(text) – „Masz kod?” of 2.0.1, kept for that API – also tries any other code as one for an item
 * („Mam kod”, codeitems.js → { redeemed }). Hammer+ bought here reaches the launcher by
 * itself: a refresh that sees plusUntil change asks for the account's code at once (onPlus).
 *
 * „Wspieraj twórcę” (from 2.0.1 – the website's shop.js support): the state also carries supportPercent (the creator's
 * part of each purchase, 0 = switched off or an older website), supportDays, support { code, creator, since, until } |
 * null and supportEnded { code, creator, since, until, why: 'time' | 'off' } | null. support(code) starts it (the same
 * code again starts the days anew), stopSupport() ends it. Prices never change; while it runs every purchase with
 * młotki gives the creator new młotki – buy() then says so (bought.support { amount, creator, code }); the creator's
 * own history shows them as `why: 'support'`.
 */

const crypto = require('node:crypto');
const { cleanPlusPercent, WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS } = require('./plusset');
const { cleanGain } = require('./season');

const KINDS = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'emote', 'sky', ...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS, ...TRAVEL_SLOTS, 'exclusive'];
const TYPES = ['cape', 'skin', 'cosmetic', 'emote', 'sky'];
const SLOTS = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS, ...TRAVEL_SLOTS];
const WHY = ['pack', 'daily', 'buy', 'gift', 'taken', 'creator', 'support', 'season', 'reforge', 'present', 'event'];
const PROMO_CODE = /^[A-Z0-9_-]{4,24}$/;
const PACK = /^p\d{1,7}$/;
const ID = /^[a-z0-9_-]{1,32}$/;
const KEY = new RegExp(`^(?:(?:${KINDS.filter((k) => k !== 'exclusive').join('|')})/[a-z0-9_-]{1,32}|item/[0-9a-f]{10})$`);
const PICTURE = /^\/api\/launcher\/items\/([0-9a-f]{16})\.png$/;
const OFFER_PICTURE = /^\/api\/launcher\/offers\/[0-9a-f]{16}\.(png|jpg)$/;
const PLAN = /^[a-z0-9-]{1,24}$/;
const OFFER = /^o[0-9a-f]{10}$/;
const SUB = /^sub_[A-Za-z0-9_]{1,80}$/;
const COLOR = /^#[0-9a-f]{6}$/;
const MC = /^[0-9a-f]{32}$/;
const NICK = /^\w{1,16}$/;
const SUB_STATES = ['active', 'ending', 'past_due', 'ended'];
const MAX_ENTRIES = 1000; // (the Sklep sells some 380 things and gets more with every season – what is cut off here is gone from the shelves without a word)
const MAX_PICTURES = 60;
const MAX_OFFERS = 24;
const NO_ACCOUNT = 'Zaloguj się kontem Microsoft, żeby wejść do Sklepu.';

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, max = 1e9) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

/** A limited edition of the website's answer: { until, from? } – null when it says none. */
function cleanEdition(raw) {
  const until = int(raw?.until, 1e14);
  const from = int(raw?.from, 1e14);
  return until ? { until, ...(from && from < until && { from }) } : null;
}

/** One catalogue entry of the website's answer, checked field by field – null when it is not usable. */
function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string' || !KEY.test(raw.key) || !KINDS.includes(raw.kind)) return null;
  const price = int(raw.price, 1e7);
  if (!price) return null;
  const [kind, id] = raw.key.split('/');
  if ((raw.kind === 'exclusive') !== (kind === 'item')) return null;
  const entry = { key: raw.key, kind: raw.kind, id, name: text(raw.name, 60) || 'Przedmiot', price, owned: raw.owned === true, plus: raw.plus === true };
  const edition = cleanEdition(raw.limited);
  if (edition) entry.limited = edition;
  if (edition && entry.owned && int(raw.got, 1e14)) entry.got = int(raw.got, 1e14);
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
    if (int(raw.giftPrice, 1e7) > price) entry.giftPrice = raw.giftPrice; // what it costs as a present: without the discount of one's own Hammer+
    if (raw.moving === true) entry.moving = true;
    if (raw.duo === true && raw.kind === 'emote') entry.duo = true;
    if (raw.crew === true && raw.kind === 'emote') entry.crew = true;
    if (int(raw.season, 9999)) Object.assign(entry, { og: true, season: raw.season, seasonName: text(raw.seasonName, 40) });
    return entry;
  }
  if (!TYPES.includes(raw.type)) return null;
  Object.assign(entry, { type: raw.type, description: text(raw.description, 200), og: raw.og === true, plusOnly: raw.plusOnly === true });
  for (const k of ['total', 'left', 'n']) if (int(raw[k]) != null) entry[k] = int(raw[k]);
  if (int(raw.endsAt, 1e14)) entry.endsAt = int(raw.endsAt, 1e14);
  // (a website before 2.0.6 says only when the sale of such a thing ends – the same thing in other words)
  if (entry.endsAt && !entry.limited) entry.limited = { until: entry.endsAt };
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

/** A Hammer+ plan of the website's price list – null when it is not usable. */
function cleanPlan(p) {
  const price = int(p?.price, 1e8);
  const days = int(p?.days, 36_500);
  if (!p || !PLAN.test(p.id ?? '') || !price || days == null) return null;
  return { id: p.id, name: text(p.name, 40) || (days ? `Hammer+ na ${days} dni` : 'Hammer+ na zawsze'), days, price, text: text(p.text, 24) || (price / 100).toFixed(2) };
}

/** What an offer gives of Hammer+: { days } | { forever: true } | { monthly: true } | null. */
function cleanOfferPlus(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.monthly === true) return { monthly: true };
  if (raw.forever === true) return { forever: true };
  const days = int(raw.days, 36_500);
  return days ? { days } : null;
}

/** One offer of the owner's (/admin → Hammer+ → „Oferty i subskrypcje”) – null when it is not usable. */
function cleanOffer(o) {
  const price = int(o?.price, 1e8);
  if (!o || !OFFER.test(o.id ?? '') || !price || !['once', 'month'].includes(o.billing)) return null;
  const name = text(o.name, 40);
  if (!name) return null;
  const colors = Array.isArray(o.colors) && o.colors.length === 2 && o.colors.every((c) => typeof c === 'string' && COLOR.test(c)) ? [...o.colors] : ['#ff9a3c', '#7c2d12'];
  const things = (Array.isArray(o.things) ? o.things : [])
    .slice(0, 6)
    .map((t) => (t && typeof t.key === 'string' && KEY.test(t.key) ? { key: t.key, name: text(t.name, 60) || t.key } : null))
    .filter(Boolean);
  return {
    id: o.id, name, line: text(o.line, 120), price, text: text(o.text, 24) || (price / 100).toFixed(2), billing: o.billing,
    plus: cleanOfferPlus(o.plus), hammers: int(o.hammers, 1e7) ?? 0, ...(o.pass === true && { pass: true, passFor: int(o.passFor?.n, 1000) ? { n: o.passFor.n, name: text(o.passFor.name, 40) || `Sezon ${o.passFor.n}`, first: o.passFor.first === true } : null }), things, gives: text(o.gives, 240),
    icon: text(o.icon, 16), iconPicture: typeof o.iconPicture === 'string' && OFFER_PICTURE.test(o.iconPicture) ? o.iconPicture : null,
    iconBg: o.iconBg !== false, // false: the owner drew the icon bare (a see-through picture); an older bot sends nothing – a tile
    banner: typeof o.banner === 'string' && OFFER_PICTURE.test(o.banner) ? o.banner : null,
    colors, badge: text(o.badge, 18), featured: o.featured === true, ...(o.subscribed === true && { subscribed: true }),
    ...(int(o.endsAt, 1e14) && { endsAt: int(o.endsAt, 1e14) }), // a limited thing in it: the offer goes with its edition
  };
}

/** One subscription of the account – null when it is not usable. */
function cleanSub(s) {
  if (!s || !SUB.test(s.id ?? '') || !SUB_STATES.includes(s.state)) return null;
  return {
    id: s.id, offer: typeof s.offer === 'string' && OFFER.test(s.offer) ? s.offer : null, name: text(s.name, 40) || 'Subskrypcja', price: int(s.price, 1e8) ?? 0,
    text: text(s.text, 24), state: s.state, periodEnd: int(s.periodEnd, 1e14) || null, since: int(s.since, 1e14) ?? 0, payments: int(s.payments, 1e4) ?? 0,
    gives: text(s.gives, 240), plus: s.plus === true, hammers: int(s.hammers, 1e7) ?? 0,
  };
}

/** „Wspieraj twórcę”: the support the website names → { code, creator, since, until, why? } | null. */
function cleanSupport(raw, ended = false) {
  const code = cleanCode(raw?.code);
  const since = int(raw?.since, 1e14);
  const until = int(raw?.until, 1e14);
  if (!code || !since || !until || until <= since) return null;
  const why = ended ? (raw.why === 'off' ? 'off' : 'time') : null;
  return { code, creator: text(raw.creator, 40) || code, since, until, ...(why && { why }) };
}

/** „Lista życzeń”: { keys, hidden (from friends), cheaper [{ key, name, price, was }] } – null from a website that has none yet. */
function cleanWishes(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.keys)) return null;
  return { keys: raw.keys.filter((k) => typeof k === 'string' && KEY.test(k)).slice(0, 60), hidden: raw.hidden === true, cheaper: (Array.isArray(raw.cheaper) ? raw.cheaper : []).map(cleanWish).filter((w) => w?.was).slice(0, 60) };
}
function cleanWish(raw) {
  const price = int(raw?.price, 1e7);
  if (!price || typeof raw.key !== 'string' || !KEY.test(raw.key)) return null;
  const was = int(raw.was, 1e7);
  return { key: raw.key, name: text(raw.name, 60) || 'Przedmiot', price, ...(was > price && { was }) };
}

/** The website's whole answer, cleaned – null when it is not a shop state at all. */
function cleanState(raw) {
  if (!raw || typeof raw !== 'object' || int(raw.hammers) == null || !Array.isArray(raw.catalogue)) return null;
  const daily = raw.daily && typeof raw.daily === 'object' ? raw.daily : {};
  const packs = (Array.isArray(raw.packs) ? raw.packs : [])
    .slice(0, 8)
    .map((p) => (p && PACK.test(p.id ?? '') && int(p.hammers, 1e7) && int(p.price, 1e8) ? { id: p.id, hammers: p.hammers, price: p.price, text: text(p.text, 24) || `${(p.price / 100).toFixed(2)}`, bonus: int(p.bonus, 900) ?? 0, ...(text(p.badge, 24) && { badge: text(p.badge, 24) }) } : null))
    .filter(Boolean);
  const catalogue = raw.catalogue.slice(0, MAX_ENTRIES).map(cleanEntry).filter(Boolean);
  const dealEntry = catalogue.find((e) => e.deal && e.key === raw.deal?.key);
  // „Hammer+ i młotki” (a website before 2.0.1 sends none of these – the page then shows the packs alone)
  const plans = (Array.isArray(raw.plans) ? raw.plans : []).slice(0, 8).map(cleanPlan).filter(Boolean);
  const offers = (Array.isArray(raw.offers) ? raw.offers : []).slice(0, MAX_OFFERS).map(cleanOffer).filter(Boolean);
  const subscriptions = (Array.isArray(raw.subscriptions) ? raw.subscriptions : []).slice(0, 6).map(cleanSub).filter(Boolean);
  const plusUntil = raw.plusUntil === 0 ? 0 : int(raw.plusUntil, 1e14) || null;
  return {
    hammers: raw.hammers,
    plus: raw.plus === true,
    // what Hammer+ takes off the Sklep (percent, 0 = nothing; the default until the website says it)
    plusPercent: cleanPlusPercent(raw.plusPercent),
    daily: { amount: int(daily.amount, 1e5) ?? 0, available: daily.available === true, claimed: daily.claimed === true, resetsIn: int(daily.resetsIn, 2 * 86_400_000) ?? 0 },
    payments: raw.payments === true && packs.length > 0,
    packs,
    plans,
    offers,
    subscriptions,
    plusUntil,
    // „Wspieraj twórcę” – a website before 2.0.1 sends none of it: supportPercent 0 hides the button
    supportPercent: int(raw.supportPercent, 100) ?? 0,
    supportDays: int(raw.supportDays, 365) ?? 0,
    support: cleanSupport(raw.support),
    wishes: cleanWishes(raw.wishes),
    supportEnded: raw.support ? null : cleanSupport(raw.supportEnded, true),
    currency: /^[a-z]{3}$/.test(raw.currency ?? '') ? raw.currency : 'pln',
    time: int(raw.now, 1e14) || null, // the website's clock when it answered – keep() makes `skew` of it
    limited: Object.fromEntries(
      Object.entries(raw.limited && typeof raw.limited === 'object' && !Array.isArray(raw.limited) ? raw.limited : {})
        .slice(0, MAX_ENTRIES)
        .map(([key, value]) => [key, KEY.test(key) ? cleanEdition(value) : null])
        .filter(([, value]) => value),
    ),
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
  const rows = (list, ID_OF, max) =>
    list
      .slice(0, max)
      .map((p) => {
        const price = int(p?.price, 1e8);
        const total = int(p?.total, 1e8);
        const discount = int(p?.discount, 1e8);
        if (!p || !ID_OF.test(p.id ?? '') || !price || !total || !discount || total >= price || price - discount !== total) return null;
        // percent: the product's own discount (a code may give every product another one) – 1–90, left out for a fixed amount
        const percent = Number.isInteger(p.percent) && p.percent >= 1 && p.percent <= 90 ? p.percent : null;
        return { id: p.id, price, discount, total, text: text(p.text, 24) || (total / 100).toFixed(2), ...(percent && { percent }), ...(text(p.note, 160) && { note: text(p.note, 160) }) };
      })
      .filter(Boolean);
  const packs = rows(raw.packs, PACK, 8);
  // the window before paying asks with all: true – the answer then also names the plans and the offers
  const plans = Array.isArray(raw.plans) ? rows(raw.plans, PLAN, 8) : null;
  const offers = Array.isArray(raw.offers) ? rows(raw.offers, OFFER, MAX_OFFERS) : null;
  if (!packs.length && !plans?.length && !offers?.length) return null;
  return { code, label: text(raw.label, 16), creator: text(raw.creator, 40) || null, packs, ...(plans && { plans }), ...(offers && { offers }) };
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

/** What checkout() was asked to pay: a pack id (as before 2.0.1) or { pack } | { plan } | { offer } → [field, id] | null. */
function payTarget(what) {
  if (typeof what === 'string') return PACK.test(what) ? ['pack', what] : null;
  if (!what || typeof what !== 'object') return null;
  if (typeof what.plan === 'string') return PLAN.test(what.plan) ? ['plan', what.plan] : null;
  if (typeof what.offer === 'string') return OFFER.test(what.offer) ? ['offer', what.offer] : null;
  if (typeof what.pack === 'string') return PACK.test(what.pack) ? ['pack', what.pack] : null;
  return null;
}
const NO_CONSENT = 'Zaznacz zgodę na natychmiastowe dostarczenie, żeby przejść do płatności.';
const NOT_PROMO = 'Nie ma takiego kodu twórcy ani promocyjnego – sprawdź pisownię. Kod na przedmiot albo kod-prezent wpiszesz w Szafie → „Mam kod”.';
const NO_SUCH = { pack: 'Nie ma już takiej paczki – odśwież Sklep.', plan: 'Nie ma już takiego planu Hammer+ – odśwież Sklep.', offer: 'Tej oferty nie ma już w Sklepie – odśwież Sklep.' };

/**
 * call(method, pathname, json): one call with the community session (social.js) – throws the website's own Polish
 * refusal. account(): the selected account { id, name } | null. codeItems: codeitems.js (what was bought is held like
 * an item on a code). pictureOf(pathname): the bytes of an item's or an offer's picture (shopapi.itemPicture).
 * openUrl(url): the system browser. emit(channel, payload): to the window ('hammers:update'). onChange(): a purchase
 * changed what the account holds (the running game's file is written again). onPlus(): the account's Hammer+ changed
 * on the website (a plan or an offer was paid) – the launcher asks for its code now.
 */
function createHammers({ call, account, codeItems = null, pictureOf = async () => null, openUrl = async () => {}, emit = () => {}, onChange = () => {}, onPlus = () => {}, onXp = () => {}, onState = () => {}, now = () => Date.now() }) {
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
    // the offers' icons and banners (PNG or JPEG – an offer has two at most)
    const offerPics = [...new Set(state.offers.flatMap((o) => [o.iconPicture, o.banner]).filter((p) => p && !pictures.has(p)))].slice(0, MAX_OFFERS * 2);
    await Promise.all(
      offerPics.map(async (path) => {
        try {
          const bytes = await pictureOf(path);
          if (bytes?.length) pictures.set(path, `data:image/${path.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${Buffer.from(bytes).toString('base64')}`);
        } catch {
          // the offer is shown with its colours and its emoji
        }
      }),
    );
    for (const o of state.offers) {
      if (o.iconPicture && pictures.has(o.iconPicture)) o.iconImage = pictures.get(o.iconPicture);
      if (o.banner && pictures.has(o.banner)) o.bannerImage = pictures.get(o.banner);
    }
    return state;
  }

  /** Remembers the website's answer for the account and tells the window. */
  async function keep(a, raw) {
    const got = now();
    const clean = cleanState(raw);
    if (!clean) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    const { time, ...rest } = clean;
    const state = { ...(await withPictures(rest)), skew: time ? time - got : 0, at: now(), account: { id: a.id, name: a.name ?? '' } };
    known.set(a.id, state);
    emit('hammers:update', state);
    onState(state);
    return state;
  }

  /** The last known state of the selected account – null before the first answer (or without an account). */
  function state() {
    const a = account();
    return (a?.id && known.get(a.id)) || null;
  }

  /**
   * Asks the website. check: also look at Stripe for a pack, a plan or an offer that was just paid – when the
   * account's Hammer+ moved, the launcher picks up its code at once (onPlus), and what the account holds is asked again.
   */
  async function refresh({ check = false } = {}) {
    const a = who();
    const before = known.get(a.id) ?? null;
    const res = await call('GET', check ? '/shop?check=1' : '/shop');
    const st = await keep(a, res?.shop);
    if (before && check) {
      if (st.plusUntil !== null && st.plusUntil !== before.plusUntil) {
        try {
          await onPlus();
        } catch {
          // the next refresh of Hammer+ (every six hours, the Hammer+ page) picks it up
        }
      }
      // (money that arrived gives XP in the season too)
      if ((st.plusUntil !== null && st.plusUntil !== before.plusUntil) || st.hammers > before.hammers) heardXp();
      const owned = (x) => x.catalogue.filter((e) => e.owned).length;
      if (owned(st) > owned(before)) await holdingsChanged();
    }
    return st;
  }

  /** A purchase gave XP: „Sezon” is asked again, beside everything else. Never throws, nobody waits for it. */
  const heardXp = () => void Promise.resolve().then(onXp).catch(() => null);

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

  /**
   * Buys one thing with młotki → { bought { key, name, price, hammers, n?, support?, season? { xp, level, up } }, shop }. The price the player saw goes
   * along (`seen`, else the one of the last state): a deal that ended at midnight must not take more than was shown – the
   * website refuses then („Cena się zmieniła…”), and the Sklep is loaded anew, so the next click shows the new price.
   */
  async function buy(key, seen = null) {
    const a = who();
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
    const price = int(seen, 1e7) || known.get(a.id)?.catalogue.find((e) => e.key === key)?.price;
    let res;
    try {
      res = await call('POST', '/shop/buy', { key, ...(price && { price }) });
    } catch (err) {
      if (err?.status === 409 && /cena/i.test(err.message)) await refresh().catch(() => null);
      throw err;
    }
    const shop = await keep(a, res?.shop);
    await holdingsChanged();
    const b = res?.bought ?? {};
    // „Wspieraj twórcę”: what this purchase gave the supported creator (the price was the same)
    const given = int(b.support?.amount, 1e7);
    const support = given ? { amount: given, creator: text(b.support.creator, 40) || cleanCode(b.support.code), code: cleanCode(b.support.code) } : null;
    const season = cleanGain(b.season);
    if (season) heardXp();
    return { bought: { key, name: text(b.name, 60), price: int(b.price, 1e7) ?? 0, hammers: int(b.hammers) ?? shop.hammers, ...(int(b.item?.n) && { n: b.item.n }), ...(support && { support }), ...(season && { season }) }, shop };
  }

  /**
   * „Prezent dla znajomego”: what it costs and which friends have it already → { key, name, price, was, balance, left (presents
   * that can still be given today), text (letters of the words that may go with it), friends [{ mc, name, status, has }],
   * requestId } – the window sends requestId back with the present, so one click is one present whatever the internet does.
   */
  async function giftOffer(key) {
    who();
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
    const g = (await call('GET', `/shop/gift?key=${encodeURIComponent(key)}`))?.gift;
    const price = int(g?.price, 1e7);
    if (!price || g.key !== key || !Array.isArray(g.friends)) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    const was = int(g.was, 1e7);
    return {
      key, name: text(g.name, 60), price, was: was > price ? was : null, balance: int(g.balance) ?? 0, left: int(g.left, 1000) ?? 0, text: int(g.text, 200) ?? 0,
      friends: g.friends.slice(0, 500).map((f) => (f && MC.test(f.mc ?? '') && NICK.test(f.name ?? '') ? { mc: f.mc, name: f.name, status: ['playing', 'online'].includes(f.status) ? f.status : 'offline', has: f.has === true, ...(f.wants === true && { wants: true }) } : null)).filter(Boolean),
      requestId: crypto.randomUUID(),
    };
  }

  /** „Lista życzeń”: a thing onto it or off it → the shop. */
  async function wish(key, on) {
    const a = who();
    if (typeof key !== 'string' || !KEY.test(key)) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
    return keep(a, (await call('POST', '/shop/wish', { key, on: on === true }))?.shop);
  }
  /** Friends may see the list, or not. */
  async function wishesHidden(hidden) {
    const a = who();
    return keep(a, (await call('POST', '/shop/wish', { hidden: hidden === true }))?.shop);
  }
  /** What a friend wishes for → { name, hidden, things [{ key, name, price, was? }] }. */
  async function wishesOf(mc) {
    who();
    if (!MC.test(mc ?? '')) throw new Error('Wybierz znajomego.');
    const w = (await call('GET', `/shop/wish?of=${mc}`))?.wishes;
    return { name: text(w?.name, 16), hidden: w?.hidden === true, things: (Array.isArray(w?.things) ? w.things : []).map(cleanWish).filter(Boolean).slice(0, 60) };
  }

  /** Gives it: { key, to, text, price (seen), requestId } → { given { id, key, name, to { mc, name }, price, support?, season? }, shop }. */
  async function gift(body = {}) {
    const a = who();
    if (typeof body?.key !== 'string' || !KEY.test(body.key)) throw new Error('Tej rzeczy nie ma już w sklepie – odśwież Sklep.');
    if (!MC.test(body.to ?? '')) throw new Error('Wybierz znajomego.');
    if (!/^[0-9a-f-]{36}$/.test(body.requestId ?? '')) throw new Error('Spróbuj jeszcze raz.');
    const price = int(body.price, 1e7);
    const words = text(body.text, 200);
    const res = await call('POST', '/shop/gift', { key: body.key, to: body.to, requestId: body.requestId, ...(price && { price }), ...(words && { text: words }) });
    const shop = await keep(a, res?.shop);
    const g = res?.given ?? {};
    const given = int(g.support?.amount, 1e7);
    const support = given ? { amount: given, creator: text(g.support.creator, 40) || cleanCode(g.support.code), code: cleanCode(g.support.code) } : null;
    const season = cleanGain(g.season);
    if (season) heardXp();
    return { given: { id: text(g.id, 20), key: body.key, name: text(g.name, 60), to: { mc: body.to, name: text(g.to?.name, 16) }, price: int(g.price, 1e7) ?? 0, ...(support && { support }), ...(season && { season }) }, shop };
  }

  /**
   * „Wspieraj twórcę”: from now on the creator of this code gets a part of every purchase with młotki (prices stay)
   * for supportDays days → { support, shop }. The website's refusals are thrown (a promo code, an item code, one's own).
   */
  async function support(codeRaw) {
    const a = who();
    const code = cleanCode(codeRaw);
    if (!code) throw new Error('Wpisz kod twórcy – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    const res = await call('POST', '/shop/support', { code });
    const shop = await keep(a, res?.shop);
    const now = cleanSupport(res?.support) ?? shop.support;
    if (!now) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    return { support: now, shop };
  }

  /** „Przestań wspierać” – also forgets a support that ended. → { shop } */
  async function stopSupport() {
    const a = who();
    const res = await call('POST', '/shop/support', { stop: true });
    return { shop: await keep(a, res?.shop) };
  }

  /** The daily młotki of an active Hammer+ → { claimed, shop }. */
  async function claim() {
    const a = who();
    const res = await call('POST', '/shop/claim', {});
    return { claimed: int(res?.claimed, 1e5) ?? 0, shop: await keep(a, res?.shop) };
  }

  /**
   * What a creator / promo code does to the packs → { code, label, creator, packs } – the website's refusal is thrown.
   * all: the code field of the pay window („Hammer+ i młotki”) – the answer also names the plans and the offers, and a
   * code that is no promo / creator code at all is said so (items and gift codes go to Szafa → „Mam kod”).
   */
  async function promo(codeRaw, { all = false } = {}) {
    who();
    const code = cleanCode(codeRaw);
    if (!code) throw new Error('Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    let res;
    try {
      res = await call('POST', '/shop/promo', { code, ...(all === true && { all: true }) });
    } catch (err) {
      if (all === true && err?.status === 404) throw new Error(NOT_PROMO);
      throw err;
    }
    const clean = cleanPromo(res?.promo);
    if (!clean) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    return clean;
  }

  /**
   * Opens the payment page in the system browser → { order, opened }. what: a pack id, or { pack } | { plan } |
   * { offer } (a monthly offer starts a subscription). code: a creator / promo code. consent: the player ticked
   * „Chcę dostać zakup od razu…” (a digital product – no withdrawal once delivered, regulamin §8); without it nothing
   * is asked – the website refuses such a payment too (hammershop-bot/src/web/consent.js).
   */
  async function checkout(what, codeRaw = '', consent = false) {
    who();
    if (consent !== true) throw new Error(NO_CONSENT);
    const target = payTarget(what);
    if (!target) throw new Error(NO_SUCH[what && typeof what === 'object' ? (typeof what.plan === 'string' ? 'plan' : typeof what.offer === 'string' ? 'offer' : 'pack') : 'pack']);
    const code = cleanCode(codeRaw);
    if (codeRaw && !code) throw new Error('Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    const res = await call('POST', '/shop/checkout', { [target[0]]: target[1], requestId: crypto.randomUUID(), ...(code && { promo: code }), consent: true });
    const url = checkoutUrl(res?.url);
    if (!url) throw new Error('Nie udało się otworzyć płatności – spróbuj za chwilę.');
    await openUrl(url);
    return { order: text(res.order, 40), opened: true };
  }

  /** A subscription of the account: 'cancel' (it runs to the end of the paid month) or 'resume' → { subscription, shop }. */
  async function subscription(id, action) {
    const a = who();
    if (typeof id !== 'string' || !SUB.test(id)) throw new Error('Nie ma takiej subskrypcji – odśwież Sklep.');
    if (action !== 'cancel' && action !== 'resume') throw new Error('Co zrobić z subskrypcją: anulować albo wznowić.');
    const res = await call('POST', '/shop/subscription', { id, action });
    const shop = await keep(a, res?.shop);
    return { subscription: cleanSub(res?.subscription) ?? shop.subscriptions.find((x) => x.id === id) ?? null, shop };
  }

  /**
   * „Masz kod?” of 2.0.1 (the field left the Sklep on 18 December – the window before paying uses promo(…, { all })):
   * a promo / creator code → { promo } (what it takes off the packs,
   * the plans and the offers); a code the website does not know as one (404) is tried as a code for an item, as „Mam
   * kod” on the Skórka page does it → { redeemed } (codeitems.redeem's own answer). The website's refusals are thrown.
   */
  async function code(codeRaw) {
    const a = who();
    const raw = typeof codeRaw === 'string' ? codeRaw.trim() : '';
    // a promo / creator code has the shape of one; anything else can only be a code for an item (codeitems says if not)
    const typed = cleanCode(raw);
    if (!raw || raw.length > 64 || (!typed && !codeItems?.redeem)) throw new Error('Wpisz kod – od 4 do 24 znaków: litery, cyfry, „-” i „_”.');
    let res;
    try {
      if (!typed) throw Object.assign(new Error('not a promo code'), { status: 404 });
      res = await call('POST', '/shop/promo', { code: typed, all: true });
    } catch (err) {
      if (err?.status !== 404 || !codeItems?.redeem) throw err;
      const redeemed = await codeItems.redeem(typed || raw);
      try {
        onChange(); // a cape, a cosmetic, an emote: the running game hears it
      } catch {
        // the next start writes the game's file anyway
      }
      const shop = await refresh().catch(() => known.get(a.id) ?? null); // (a code may also have given młotki)
      return { redeemed, shop };
    }
    const promo = cleanPromo(res?.promo);
    if (!promo) throw new Error('Sklep odpowiedział inaczej, niż powinien – spróbuj za chwilę.');
    return { promo };
  }

  return { state, refresh, buy, giftOffer, gift, wish, wishesHidden, wishesOf, claim, promo, checkout, subscription, code, support, stopSupport };
}

module.exports = { createHammers, cleanState, cleanEntry, cleanPromo, cleanCode, cleanSupport, checkoutUrl, cleanOffer, cleanPlan, cleanSub, cleanEdition, payTarget, KINDS };
