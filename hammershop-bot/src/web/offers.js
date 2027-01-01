'use strict';

/**
 * „Oferty i subskrypcje” (Hammer Launcher's site) – what the owner sells for real money beside the Hammer+ plans and
 * the packs of młotki. Made in /admin → „Hammer+” (src/web/offersadmin.js) or read by Hammer AI; shown at the top of the
 * launcher's Sklep and on its tab „Hammer+ i młotki”; paid by card on Stripe's page (src/web/offerpay.js).
 *
 *   offer = { id ('o' + 10 hex), name, line (the short line under the name), price (the smallest currency unit – grosze),
 *     billing ('once' – one payment | 'month' – a subscription, paid every month until cancelled),
 *     plus: null | { days: 1–3650 } | { forever: true } (one payment) | { monthly: true } (a subscription: Hammer+ for
 *       every paid month),
 *     hammers (0–100 000 młotki – with a subscription: with every paid month), pass (true: the battle pass – the golden path of the
 *       season that runs, or of the next one the account has none for; a subscription: one with every paid month – battlepass.js), things ['<kind>/<id>' | 'item/<id>']
 *       (at most MAX_THINGS things of the Sklep's catalogue – given once, for good),
 *     icon (an emoji, '' for none), iconPic ('<16 hex>.png') | null, iconBg (true: the icon stands on its own tile –
 *       the default; false: drawn bare, for a picture with a see-through background – the owner, 19 December),
 *     bannerPic ('<16 hex>.png' | '<16 hex>.jpg') | null,
 *     colors ['#rrggbb', '#rrggbb'] (the banner's gradient where there is no picture), badge (≤ 18 – „Nowość”, „−20%”),
 *     order (smaller first), active (on sale), featured (in the big banner at the top of the Sklep), sold (paid orders),
 *     createdAt, updatedAt, by (Discord id) }
 *
 *   sub = { id (Stripe's sub_…), order (the first order), offer, name, mc, nick, amount (each month), currency,
 *     gives { plus, hammers, pass, things } (what the buyer saw when subscribing – a later change of the offer does not touch a
 *     running subscription, its price is fixed at Stripe too), status (Stripe's: 'active' | 'past_due' | 'canceled' …),
 *     cancelAt (true: it ends with the paid month), periodEnd (ms – the end of the paid month), lastTarget (ms – the end of
 *     the last paid month + GRACE_MS: how far this subscription's own Hammer+ reaches), lastExp (ms – the account's
 *     Hammer+ end right after the last month was credited) and extra (ms – other Hammer+ kept on top of the months), payments (paid months), paid (their sum), lastInvoice, startedAt, endedAt,
 *     checkedAt (the last look at Stripe) }
 *
 * Every payment is credited exactly once: under the order's id (one payment) or the invoice's id (each month of a
 * subscription) in `credited`, and the młotki / things under the same key in the wallet (shop.prize / prizeThing).
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const store = require('./store');
const codes = require('./codes');
const shop = require('./shop');
const limited = require('./limited');
const battlepass = require('./battlepass');
const db = require('../lib/db');

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const MAX_OFFERS = 24;
const MAX_THINGS = 6;
const MAX_PRICE = 100_000; // 1000 zł
const MAX_HAMMERS = shop.MAX_PRIZE; // what one payment may put in a wallet
const MAX_DAYS = 3650;
const GRACE_MS = 2 * 86_400_000; // Hammer+ of a subscription runs this much past the paid month (Stripe retries a card for days)
const DAY_MS = 86_400_000;
const COLOR = /^#[0-9a-f]{6}$/;
const PICTURE = /^[0-9a-f]{16}\.(png|jpg)$/;
const ID = /^o[0-9a-f]{10}$/;
const DEFAULT_COLORS = Object.freeze(['#ff9a3c', '#7c2d12']);
const PICTURE_LIMITS = { icon: 256 * 1024, banner: 1536 * 1024 };
const CREDITED_KEEP = 5000;
const LIVE = ['active', 'past_due', 'trialing', 'incomplete', 'unpaid'];

const data = (create = false) => store.offers(create);
const dir = () => path.join(db.dataDir, 'offers');
const money = (units, currency) => codes.money(units, currency);

// ───────────── The offers ─────────────
const list = () => [...(data().list ?? [])].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
const find = (id) => (data().list ?? []).find((o) => o.id === String(id ?? '')) ?? null;
/** What can be bought now: switched on, and nothing in it outside its limited edition (src/web/limited.js). */
const onSale = (now = Date.now()) => list().filter((o) => o.active && !blocked(o, now));

/** What a catalogue key is called („Peleryna: Ognista”, an item's own name) – null when the Sklep has no such thing. */
function thingName(key) {
  const id = /^item\/([0-9a-f]{10})$/.exec(key)?.[1];
  if (id) return codes.findItem(id)?.name ?? null;
  const entry = shop.BUILT_IN.find((e) => e.key === key);
  return entry ? shop.labelOf(entry) : null;
}

/** Whether an offer may give this key now: an item on a code, or a catalogue thing still sold (skies are not). */
function forSale(key) {
  if (/^item\/[0-9a-f]{10}$/.test(key)) return Boolean(thingName(key));
  return shop.FOR_SALE.some((e) => e.key === key);
}

/** The first thing of an offer nobody new can get now (its limited edition is over, or still to come) – its Polish sentence – or null. */
const blocked = (o, now = Date.now()) => (o.things ?? []).map((k) => limited.refusal(shop.editionOf(k), thingName(k) ?? k, { now })).find(Boolean) ?? null;
/** When the first limited thing of an offer stops being one can get (ms) – null when it has none. */
function endOf(o) {
  const ends = (o.things ?? []).map((k) => shop.editionOf(k)?.until ?? null).filter(Boolean);
  return ends.length ? Math.min(...ends) : null;
}

/** „Hammer+ na 30 dni” / „Hammer+ na zawsze” / „Hammer+ co miesiąc” – '' without Hammer+. */
function plusText(plus) {
  if (!plus) return '';
  if (plus.forever) return 'Hammer+ na zawsze';
  if (plus.monthly) return 'Hammer+ na każdy opłacony miesiąc';
  return `Hammer+ na ${plus.days} ${plus.days === 1 ? 'dzień' : 'dni'}`;
}
/**
 * What an offer (or a subscription's snapshot) gives, in words: „Hammer+ na 30 dni + 1000 🔨 + Battle pass + Peleryna: Ognista”.
 * monthly: it is a subscription (its own snapshot says so by Hammer+ alone).
 */
function givesText(gives) {
  const parts = [plusText(gives.plus), gives.hammers ? `${gives.hammers.toLocaleString('pl-PL')} 🔨${gives.plus?.monthly || gives.monthly ? ' co miesiąc' : ''}` : '', gives.pass ? `Battle pass${gives.plus?.monthly || gives.monthly ? ' co miesiąc' : ''}` : '', ...(gives.things ?? []).map((k) => thingName(k) ?? k)].filter(Boolean);
  return parts.join(' + ');
}
const givesOf = (o) => ({ plus: o.plus ?? null, hammers: o.hammers ?? 0, ...(o.pass && { pass: true }), things: [...(o.things ?? [])], ...(o.billing === 'month' && { monthly: true }) });

/**
 * The panel's fields (or Hammer AI's) → a clean offer, checked; Polish sentences for what is wrong. price: grosze.
 * plus: 'none' | 'days' (with plusDays) | 'forever' (one payment) | 'month' (a subscription).
 */
function offerFields(body, { existing = null, currency = 'pln' } = {}) {
  const b = Object(body);
  const pick = (key) => (b[key] !== undefined ? b[key] : existing?.[key]);
  const name = line(pick('name'), 40);
  if (!name) throw problem(400, 'Nazwij ofertę – tak zobaczą ją gracze w launcherze (np. „Pakiet startowy”).');
  const billing = pick('billing') === 'month' ? 'month' : pick('billing') === 'once' ? 'once' : null;
  if (!billing) throw problem(400, 'Wybierz rodzaj: jednorazowa płatność albo subskrypcja co miesiąc.');
  if (existing && existing.billing !== billing && existing.sold) throw problem(409, 'Ta oferta była już kupowana – nie zmienisz jej z jednorazowej na subskrypcję (ani odwrotnie). Zrób nową ofertę, a tę wyłącz.');
  const price = Number(pick('price'));
  const least = Math.max(codes.minimum(currency), 100);
  if (!Number.isInteger(price) || price < least || price > MAX_PRICE) throw problem(400, `Cena: od ${money(least, currency)} do ${money(MAX_PRICE, currency)}.`);
  // Hammer+: from the form's select, or the stored shape when only other fields change
  let plus = null;
  const kind = b.plus !== undefined && typeof b.plus !== 'object' ? String(b.plus) : null;
  if (kind === null) plus = b.plus !== undefined ? b.plus : existing?.plus ?? null;
  else if (kind === 'days') {
    const days = Number(b.plusDays);
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw problem(400, `Hammer+ w ofercie: liczba dni od 1 do ${MAX_DAYS}.`);
    plus = { days };
  } else if (kind === 'forever') plus = { forever: true };
  else if (kind === 'month') plus = { monthly: true };
  else if (kind !== 'none' && kind !== '') throw problem(400, 'Hammer+ w ofercie: bez Hammer+, na kilka dni, na zawsze albo (w subskrypcji) na każdy miesiąc.');
  if (plus && !(plus.forever === true || plus.monthly === true || (Number.isInteger(plus.days) && plus.days >= 1 && plus.days <= MAX_DAYS))) plus = null;
  if (plus) plus = plus.forever ? { forever: true } : plus.monthly ? { monthly: true } : { days: plus.days };
  if (billing === 'month' && plus && !plus.monthly) throw problem(400, 'W subskrypcji Hammer+ działa przez każdy opłacony miesiąc – wybierz „Hammer+ co miesiąc” albo bez Hammer+.');
  if (billing === 'once' && plus?.monthly) throw problem(400, 'Hammer+ „co miesiąc” jest tylko w subskrypcji – przy jednej płatności wybierz liczbę dni albo „na zawsze”.');
  const hammers = Number(pick('hammers') ?? 0);
  if (!Number.isInteger(hammers) || hammers < 0 || hammers > MAX_HAMMERS) throw problem(400, `Młotki w ofercie: liczba od 0 do ${MAX_HAMMERS.toLocaleString('pl-PL')}.`);
  const pass = b.pass === undefined ? Boolean(existing?.pass) : b.pass === true || b.pass === 'true' || b.pass === 'on';
  const rawThings = pick('things') ?? [];
  if (!Array.isArray(rawThings)) throw problem(400, 'Rzeczy ze Sklepu: wyślij listę.');
  const things = [...new Set(rawThings.map((k) => String(k)))];
  if (things.length > MAX_THINGS) throw problem(400, `Rzeczy ze Sklepu w jednej ofercie: najwyżej ${MAX_THINGS}.`);
  for (const k of things) if (!forSale(k)) throw problem(400, `W Sklepie nie ma już rzeczy „${line(k, 40)}” – odśwież panel i wybierz ponownie.`);
  // a limited edition that is over cannot be given any more (one still to come may: the offer waits for its start)
  for (const k of things) if (limited.stateOf(shop.editionOf(k)) === 'over') throw problem(400, limited.refusal(shop.editionOf(k), thingName(k), { after: 'Wyjmij ją z oferty.' }));
  if (!plus && !hammers && !pass && !things.length) throw problem(400, 'Oferta musi coś dawać: Hammer+, młotki, battle pass albo rzeczy ze Sklepu.');
  const icon = line(pick('icon'), 8).replace(/[<>&"'`]/g, '');
  const picture = (key, what) => {
    const v = pick(key);
    if (v === null || v === undefined || v === '') return null;
    if (!PICTURE.test(String(v)) || !fs.existsSync(path.join(dir(), String(v)))) throw problem(400, `${what}: wgraj obrazek jeszcze raz – tego pliku już nie ma.`);
    return String(v);
  };
  const iconPic = picture('iconPic', 'Ikona');
  const bannerPic = picture('bannerPic', 'Baner');
  const rawColors = pick('colors');
  const colors = Array.isArray(rawColors) && rawColors.length === 2 && rawColors.every((c) => COLOR.test(String(c).toLowerCase())) ? rawColors.map((c) => String(c).toLowerCase()) : [...DEFAULT_COLORS];
  const badge = line(pick('badge'), 18);
  const order = pick('order') === undefined || pick('order') === '' ? (existing?.order ?? (data().list ?? []).length) : Number(pick('order'));
  if (!Number.isInteger(order) || order < 0 || order > 999) throw problem(400, 'Kolejność: liczba od 0 do 999 (mniejsza – wyżej).');
  const flag = (key, fallback) => (b[key] === undefined ? (existing ? Boolean(existing[key]) : fallback) : b[key] === true || b[key] === 'true' || b[key] === 'on');
  // the icon's tile: on unless switched off (an offer saved before the switch has none – it keeps its tile)
  const iconBg = b.iconBg === undefined ? existing?.iconBg !== false : !(b.iconBg === false || b.iconBg === 'false' || b.iconBg === 'none');
  return {
    name, line: line(pick('line'), 90), price, billing, plus, hammers, pass, things, icon, iconPic, iconBg, bannerPic, colors, badge, order,
    active: flag('active', true), featured: flag('featured', false),
  };
}

function add(body, by, ctx = {}) {
  const d = data(true);
  d.list ??= [];
  if (d.list.length >= MAX_OFFERS) throw problem(409, `Jest już ${MAX_OFFERS} ofert – usuń stare, zanim dodasz nowe.`);
  const now = Date.now();
  let id;
  do id = `o${crypto.randomBytes(5).toString('hex')}`;
  while (find(id));
  const offer = { id, ...offerFields(body, ctx), sold: 0, createdAt: now, updatedAt: now, by: by ?? null };
  d.list.push(offer);
  store.saveOffers();
  prunePictures();
  return offer;
}

/** Changes an offer: { active } or { featured } alone switch it; anything else goes through offerFields. */
function update(id, body, ctx = {}) {
  const offer = find(id);
  if (!offer) throw problem(404, 'Nie ma takiej oferty – odśwież panel.');
  const keys = Object.keys(Object(body));
  if (keys.length && keys.every((k) => k === 'active' || k === 'featured')) {
    for (const k of keys) offer[k] = body[k] === true;
  } else Object.assign(offer, offerFields(body, { ...ctx, existing: offer }));
  offer.updatedAt = Date.now();
  store.saveOffers();
  prunePictures();
  return offer;
}

/** An offer off the list – its running subscriptions keep going (they hold what they were sold with). → the offer | null */
function remove(id) {
  const d = data();
  const offer = find(id);
  if (!offer) return null;
  d.list = d.list.filter((o) => o !== offer);
  store.saveOffers();
  prunePictures();
  return offer;
}

// ───────────── Pictures: an icon and a banner per offer, files in data/offers/ ─────────────
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** { type: 'png' | 'jpg', width, height } of a PNG or a JPEG – null for anything else. */
function pictureSize(buffer) {
  if (buffer.length > 24 && buffer.subarray(0, 8).equals(PNG) && buffer.toString('latin1', 12, 16) === 'IHDR') return { type: 'png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let at = 2;
    while (at + 9 < buffer.length) {
      if (buffer[at] !== 0xff) return null;
      const marker = buffer[at + 1];
      const size = buffer.readUInt16BE(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'jpg', height: buffer.readUInt16BE(at + 5), width: buffer.readUInt16BE(at + 7) };
      at += 2 + size;
    }
  }
  return null;
}

/**
 * A picture from the panel (the body is the file – the panel scales it first): an icon (PNG, square, 32–512 px) or a
 * banner (PNG or JPEG, at least 480×120, wider than tall). Saved at once under its own hash – an offer names it when
 * saved; files no offer names go after a day. → { file, url, width, height }
 */
function savePicture(buffer, kind) {
  if (!Object.hasOwn(PICTURE_LIMITS, kind)) throw problem(400, 'Obrazek jest na ikonę albo na baner.');
  if (!buffer?.length) throw problem(400, 'Plik jest pusty.');
  if (buffer.length > PICTURE_LIMITS[kind]) throw problem(413, kind === 'icon' ? 'Ikona może mieć najwyżej 256 KB.' : 'Baner może mieć najwyżej 1,5 MB.');
  const size = pictureSize(buffer);
  if (!size) throw problem(400, 'To nie jest obrazek PNG ani JPEG.');
  if (kind === 'icon') {
    if (size.type !== 'png') throw problem(400, 'Ikona: plik PNG (z przezroczystym tłem albo bez).');
    if (size.width !== size.height || size.width < 32 || size.width > 512) throw problem(400, 'Ikona: kwadrat od 32×32 do 512×512 pikseli.');
  } else if (size.width < 480 || size.height < 120 || size.width > 2400 || size.height > 1200 || size.width < size.height * 1.5) {
    throw problem(400, 'Baner: szeroki obrazek – od 480×120 do 2400×1200 pikseli, co najmniej półtora raza szerszy niż wysoki (np. 1200×400).');
  }
  fs.mkdirSync(dir(), { recursive: true });
  const file = `${crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16)}.${size.type}`;
  fs.writeFileSync(path.join(dir(), file), buffer);
  return { file, url: pictureUrl(file), width: size.width, height: size.height };
}
const pictureUrl = (file) => (file ? `/api/launcher/offers/${file}` : null);
/** The file of an offer's picture (GET /api/launcher/offers/<file>) – null when there is no such file. */
function pictureFile(name) {
  if (!PICTURE.test(String(name ?? ''))) return null;
  const file = path.join(dir(), name);
  return fs.existsSync(file) ? file : null;
}
/** Pictures no offer names any more, uploaded more than a day ago, go. */
function prunePictures(now = Date.now()) {
  try {
    const used = new Set((data().list ?? []).flatMap((o) => [o.iconPic, o.bannerPic]).filter(Boolean));
    for (const name of fs.existsSync(dir()) ? fs.readdirSync(dir()) : []) {
      if (!PICTURE.test(name) || used.has(name)) continue;
      const file = path.join(dir(), name);
      if (now - fs.statSync(file).mtimeMs > DAY_MS) fs.rmSync(file, { force: true });
    }
  } catch {
    /* tried again with the next save */
  }
}

// ───────────── What the launcher and the panel see ─────────────
/**
 * One offer for the launcher's Sklep. subscribed: this account has a running subscription of it. passFor: the season its battle pass
 * would be for on this account ({ n, name, first: it is the one that runs (or starts next) } – battlepass.nextFor).
 */
function publicOffer(o, currency, { subscribed = false, passFor = null } = {}) {
  return {
    id: o.id, name: o.name, line: o.line, price: o.price, text: money(o.price, currency), billing: o.billing,
    plus: o.plus ?? null, hammers: o.hammers ?? 0, ...(o.pass && { pass: true, ...(passFor && { passFor: { n: passFor.n, name: passFor.name, first: passFor.first } }) }),
    things: (o.things ?? []).map((key) => ({ key, name: thingName(key) ?? key })),
    gives: givesText(givesOf(o)),
    icon: o.icon || '', iconPicture: pictureUrl(o.iconPic), iconBg: o.iconBg !== false, banner: pictureUrl(o.bannerPic), colors: o.colors ?? [...DEFAULT_COLORS],
    badge: o.badge || '', featured: Boolean(o.featured), ...(subscribed && { subscribed: true }),
    ...(endOf(o) && { endsAt: endOf(o) }), // a limited thing in it: the offer goes with its edition
  };
}
/** The offers on sale for one account (mc may be null). */
function publicList(currency, mc = null) {
  const mine = new Set(mc ? subsOf(mc).filter(live).map((s) => s.offer) : []);
  const passFor = mc ? battlepass.nextFor(mc) : null;
  return onSale().map((o) => publicOffer(o, currency, { subscribed: mine.has(o.id), passFor }));
}

/** The panel's row of an offer. */
function adminRow(o, currency) {
  const subs = Object.values(data().subs ?? {}).filter((s) => s.offer === o.id);
  return { ...o, text: money(o.price, currency), gives: givesText(givesOf(o)), iconUrl: pictureUrl(o.iconPic), bannerUrl: pictureUrl(o.bannerPic), subs: subs.filter(live).length, blocked: blocked(o), endsAt: endOf(o) };
}

// ───────────── Subscriptions ─────────────
const live = (s) => LIVE.includes(s.status) && !(s.endedAt && s.endedAt <= Date.now());
const subOf = (id) => {
  const subs = data().subs;
  return subs && Object.hasOwn(subs, String(id ?? '')) ? subs[id] : null;
};
const subsOf = (mc) => Object.values(data().subs ?? {}).filter((s) => s.mc === mc).sort((a, b) => b.startedAt - a.startedAt);
const allSubs = () => Object.values(data().subs ?? {}).sort((a, b) => b.startedAt - a.startedAt);

/**
 * A subscription's state in one word for people: 'active' (renews), 'ending' (cancelled – runs to the end of the paid
 * month), 'past_due' (the last payment did not go through – Stripe tries again), 'ended'.
 */
function subState(s, now = Date.now()) {
  if (!live(s)) return 'ended';
  if (s.status === 'past_due' || s.status === 'unpaid') return 'past_due';
  if (s.cancelAt) return now < s.periodEnd ? 'ending' : 'ended';
  return 'active';
}

/** A subscription as the launcher shows it (only the account's own). */
function publicSub(s, now = Date.now()) {
  return {
    id: s.id, offer: s.offer, name: s.name, price: s.amount, text: money(s.amount, s.currency), state: subState(s, now), periodEnd: s.periodEnd || null,
    since: s.startedAt, payments: s.payments ?? 0, gives: givesText(s.gives ?? {}), plus: Boolean(s.gives?.plus?.monthly), hammers: s.gives?.hammers ?? 0, ...(s.gives?.pass && { pass: true }),
  };
}
/** The account's subscriptions the launcher lists: running ones and those that ended in the last week. */
function launcherSubs(mc, now = Date.now()) {
  return subsOf(mc)
    .filter((s) => live(s) || now - (s.endedAt ?? s.periodEnd ?? 0) < 7 * DAY_MS)
    .slice(0, 6)
    .map((s) => publicSub(s, now));
}
/** A subscription as the panel lists it. */
const subRow = (s, now = Date.now()) => ({ ...publicSub(s, now), mc: s.mc, nick: s.nick, order: s.order, status: s.status, cancelAt: Boolean(s.cancelAt), paid: s.paid ?? 0, paidText: money(s.paid ?? 0, s.currency), lastPayment: s.lastPaidAt ?? null, endedAt: s.endedAt ?? null });

/** A new subscription's record (the first order paid). Keeps a record that is there already. → the record */
function startSub(id, order, now = Date.now()) {
  const d = data(true);
  d.subs ??= {};
  if (subOf(id)) return d.subs[id];
  const o = order.offer ?? {};
  d.subs[id] = {
    id, order: order.id, offer: o.id, name: o.name, mc: o.mc, nick: o.nick, amount: order.amount, currency: order.currency,
    gives: o.gives ?? { plus: null, hammers: 0, things: [] }, status: 'active', cancelAt: false, periodEnd: 0, lastTarget: 0,
    payments: 0, paid: 0, lastInvoice: null, startedAt: now, endedAt: null, checkedAt: 0, ...(order.promo?.code && { promo: order.promo.code }),
  };
  store.saveOffers();
  return d.subs[id];
}

/** Stripe's subscription object → the record's status, end of the paid month and „ends with the month”. → changed? */
function applyStripeSub(sub, stripeSub, now = Date.now()) {
  if (!sub || !stripeSub) return false;
  const before = JSON.stringify([sub.status, sub.cancelAt, sub.periodEnd, sub.endedAt]);
  if (typeof stripeSub.status === 'string') sub.status = stripeSub.status;
  sub.cancelAt = stripeSub.cancel_at_period_end === true || (Number(stripeSub.cancel_at) > 0 && stripeSub.status !== 'canceled');
  const end = Number(stripeSub.current_period_end ?? stripeSub.items?.data?.[0]?.current_period_end) * 1000;
  if (end > 0) sub.periodEnd = Math.max(sub.periodEnd || 0, end);
  if (stripeSub.status === 'canceled') sub.endedAt = sub.endedAt ?? (Number(stripeSub.ended_at ?? stripeSub.canceled_at) * 1000 || now);
  sub.checkedAt = now;
  store.saveOffers();
  return JSON.stringify([sub.status, sub.cancelAt, sub.periodEnd, sub.endedAt]) !== before;
}

// ── Invoices (each paid month of a subscription) ──
/** The subscription an invoice is for (older and newer API shapes). */
const invoiceSub = (inv) => {
  const s = inv?.subscription ?? inv?.parent?.subscription_details?.subscription ?? null;
  return typeof s === 'string' ? s : s?.id ?? null;
};
/** The metadata the subscription was made with (order_id, mc, offer) as an invoice carries it. */
const invoiceMeta = (inv) => inv?.subscription_details?.metadata ?? inv?.parent?.subscription_details?.metadata ?? {};
/** The end of the month an invoice pays for (ms): the latest end of its lines. */
function invoicePeriodEnd(inv) {
  const ends = (inv?.lines?.data ?? []).map((l) => Number(l?.period?.end) || 0);
  const end = Math.max(0, ...ends);
  return end * 1000 || 0;
}

const creditedKeys = () => {
  const d = data(true);
  d.credited ??= {};
  return d.credited;
};
const wasCredited = (key) => Object.hasOwn(data().credited ?? {}, key);
function markCredited(key, record) {
  const c = creditedKeys();
  c[key] = record;
  const keys = Object.keys(c);
  if (keys.length > CREDITED_KEEP) for (const k of keys.slice(0, keys.length - CREDITED_KEEP)) delete c[k];
  store.saveOffers();
}

/**
 * Hands out one payment's worth: młotki into the wallet, things for good (only on the first payment), Hammer+ through
 * `give` (src/features/website.js panelPlus.give – a code for the account, picked up by the launcher by itself). Each
 * part is written under the payment's key, so nothing is ever given twice. wonAt: when the payment page was opened – a
 * limited thing whose edition ended while the buyer was paying is still theirs. pass: { via, of } – how the battle pass is written
 * down. → { hammers?, pass? { n, name }, things, plus?, problems [] }
 */
function handOut(key, gives, account, { first, note, give, plusUntil = null, plusDays = null, thingsKey, wonAt = null, pass = null }) {
  const out = { things: [], problems: [] };
  if (gives.hammers > 0) {
    try {
      out.hammers = shop.prize(`offer:${key}`, account, gives.hammers, { note }).amount;
    } catch (err) {
      out.problems.push(`młotki: ${err.message}`);
    }
  }
  if (gives.pass) {
    try {
      out.pass = battlepass.grant(account, pass ?? {});
    } catch (err) {
      out.problems.push(`battle pass: ${err.message}`);
    }
  }
  if (first) {
    for (const thing of gives.things ?? []) {
      try {
        const got = shop.prizeThing(`offer:${thingsKey}:${thing}`, account, thing, { wonAt });
        out.things.push({ thing, name: got.name, had: got.had });
      } catch (err) {
        out.problems.push(`${thingName(thing) ?? thing}: ${err.message}`);
      }
    }
  }
  if (plusUntil != null || plusDays != null) {
    try {
      const got = give({ mc: account.mc, nick: account.name, ...(plusUntil != null ? { until: plusUntil } : { days: plusDays }), source: 'offer' });
      out.plus = got;
    } catch (err) {
      out.problems.push(`Hammer+: ${err.message}`);
    }
  }
  return out;
}

/**
 * A paid order of a one-payment offer → what it gives, once. give: panelPlus.give. → the hand-out | null (credited
 * already, or not such an order)
 */
function creditOrder(order, { give, now = Date.now() } = {}) {
  if (order?.kind !== 'offer' || order.status !== 'paid' || order.offer?.monthly) return null;
  const key = `order:${order.id}`;
  if (wasCredited(key)) return null;
  const o = order.offer;
  const gives = o.gives ?? {};
  const account = { mc: o.mc, name: o.nick };
  const plus = gives.plus;
  const out = handOut(key, gives, account, { first: true, note: `Oferta: ${o.name}`, give, plusDays: plus ? (plus.forever ? 0 : plus.days) : null, thingsKey: key, wonAt: order.created * 1000 || null, pass: { via: 'offer', of: o.name, now } });
  markCredited(key, { at: now, order: order.id, mc: o.mc });
  const offer = find(o.id);
  if (offer) {
    offer.sold = (offer.sold ?? 0) + 1;
    store.saveOffers();
  }
  return out;
}

/**
 * One paid invoice of a subscription → that month's młotki and Hammer+ (and on the first one the things), once per
 * invoice id. Hammer+ reaches the end of the paid month plus GRACE_MS, on top of any other Hammer+ the account got
 * meanwhile (a plan bought beside it is never eaten by the subscription). until(mc): the account's running Hammer+
 * (unix seconds, 0 forever, null none). → { first, hand-out } | null (not paid, credited already)
 */
function creditInvoice(sub, inv, { give, until, now = Date.now() } = {}) {
  if (!sub || !inv?.id || inv.status !== 'paid') return null;
  const key = `inv:${inv.id}`;
  if (wasCredited(key)) return null;
  const first = !sub.payments;
  const periodEnd = invoicePeriodEnd(inv) || Math.max(sub.periodEnd || 0, now) + 30 * DAY_MS;
  const gives = sub.gives ?? {};
  let plusUntil = null;
  let extra = 0;
  if (gives.plus?.monthly) {
    const running = until(sub.mc);
    if (running !== 0) {
      // Other Hammer+ the account has beside this subscription (a plan bought before or meanwhile, a referral day) is
      // kept on top: on the first month all it has left, later what came since the last month's code (its end moved
      // past lastExp) added to what was carried. Carried, not measured again – a code's end rounded up to whole days
      // never adds up month by month. Hammer+ that ran out meanwhile carries nothing.
      const runningMs = running ? running * 1000 : 0;
      if (!running) extra = 0;
      else if (!sub.lastExp) extra = Math.max(0, runningMs - now);
      else extra = (sub.extra || 0) + Math.max(0, runningMs - sub.lastExp);
      plusUntil = periodEnd + GRACE_MS + extra;
    }
  }
  const account = { mc: sub.mc, name: sub.nick };
  const month = new Date(periodEnd - DAY_MS).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric', timeZone: 'Europe/Warsaw' });
  const out = handOut(key, gives, account, { first, note: `Subskrypcja ${sub.name} – ${month}`, give, plusUntil: plusUntil != null && plusUntil > now ? plusUntil : null, thingsKey: `sub:${sub.id}`, wonAt: store.getOrder(sub.order)?.created * 1000 || sub.startedAt || null, pass: { via: 'sub', of: sub.name, now } });
  if (gives.plus?.monthly) {
    sub.lastTarget = Math.max(sub.lastTarget || 0, periodEnd + GRACE_MS); // the subscription's own end
    if (out.plus?.until != null) {
      sub.lastExp = out.plus.until; // the account's Hammer+ end right after this month (ms)
      sub.extra = extra;
    }
  }
  sub.payments = (sub.payments ?? 0) + 1;
  sub.paid = (sub.paid ?? 0) + (Number(inv.amount_paid) || 0);
  sub.lastInvoice = inv.id;
  sub.lastPaidAt = now;
  sub.periodEnd = Math.max(sub.periodEnd || 0, periodEnd);
  markCredited(key, { at: now, sub: sub.id, mc: sub.mc });
  if (first) {
    const offer = find(sub.offer);
    if (offer) offer.sold = (offer.sold ?? 0) + 1;
  }
  store.saveOffers();
  return { first, ...out };
}

// ───────────── Hammer AI and the panel ─────────────
const STATE_PL = { active: 'odnawia się co miesiąc', ending: 'anulowana – działa do końca opłaconego miesiąca', past_due: 'płatność nie przeszła – Stripe próbuje ponownie', ended: 'zakończona' };
const when = (ms) => (ms ? new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null);

/** What Hammer AI reads in stan_panelu („oferty_i_subskrypcje”). */
function forAgent(currency = 'pln', { full = false, now = Date.now() } = {}) {
  const subs = allSubs();
  const running = subs.filter(live);
  const monthly = running.filter((s) => subState(s, now) === 'active').reduce((sum, s) => sum + (s.amount ?? 0), 0);
  const offersList = list();
  return {
    oferty: offersList.slice(0, full ? MAX_OFFERS : 8).map((o) => ({
      id: o.id, nazwa: o.name, cena: `${money(o.price, currency)}${o.billing === 'month' ? ' / miesiąc' : ''}`, rodzaj: o.billing === 'month' ? 'subskrypcja co miesiąc' : 'jednorazowa',
      daje: givesText(givesOf(o)), w_sprzedazy: blocked(o, now) ? 'nie – ma w sobie rzecz z edycji limitowanej, której teraz nie można dostać' : o.active, na_banerze: o.featured, kupione: o.sold ?? 0, ...(full && { opis: o.line, znaczek: o.badge || null }),
    })),
    ile_ofert: offersList.length,
    subskrypcje: {
      dzialajace: running.length,
      odnawiaja_sie: running.filter((s) => subState(s, now) === 'active').length,
      anulowane_do_konca_miesiaca: running.filter((s) => subState(s, now) === 'ending').length,
      z_nieudana_platnoscia: running.filter((s) => subState(s, now) === 'past_due').length,
      przychod_co_miesiac: money(monthly, currency),
      ...(full && { lista: subs.slice(0, 30).map((s) => ({ konto: s.nick, oferta: s.name, cena: money(s.amount, s.currency), stan: STATE_PL[subState(s, now)], do: when(s.periodEnd), oplacone_miesiace: s.payments ?? 0 })) }),
    },
    gdzie: 'Panel admina → Hammer+ i płatności → „Oferty i subskrypcje”',
  };
}

/** „Oferty i subskrypcje” as the panel shows it. */
function adminJson(currency = 'pln', now = Date.now()) {
  const subs = allSubs();
  const things = [
    ...codes.items().filter((i) => i.price != null).map((i) => ({ key: `item/${i.id}`, name: `${i.name} (Tylko w Sklepie)`, win: codes.editionOf(i) })),
    ...shop.FOR_SALE.map((e) => ({ key: e.key, name: shop.labelOf(e), win: limited.editionOf(e.key) })),
  ].map(({ win, ...t }) => ({ ...t, ...(win && { limited: limited.publicOf(win) }), ...(limited.stateOf(win, now) === 'over' && { over: true }) })); // (over: nobody new can get it – not picked any more, only named)
  return {
    offers: list().map((o) => adminRow(o, currency)),
    subs: subs.slice(0, 100).map((s) => subRow(s, now)),
    stats: {
      running: subs.filter(live).length,
      renewing: subs.filter((s) => subState(s, now) === 'active').length,
      monthly: money(subs.filter((s) => subState(s, now) === 'active').reduce((sum, s) => sum + (s.amount ?? 0), 0), currency),
      sold: list().reduce((sum, o) => sum + (o.sold ?? 0), 0),
    },
    things, currency, minimum: Math.max(codes.minimum(currency), 100), max: MAX_PRICE, maxThings: MAX_THINGS, maxOffers: MAX_OFFERS, maxHammers: MAX_HAMMERS, defaultColors: [...DEFAULT_COLORS],
  };
}

module.exports = {
  MAX_OFFERS, MAX_THINGS, MAX_PRICE, GRACE_MS, ID, PICTURE, PICTURE_LIMITS, DEFAULT_COLORS, LIVE,
  list, find, onSale, blocked, endOf, offerFields, add, update, remove, thingName, givesText, givesOf, plusText,
  savePicture, pictureFile, pictureUrl, pictureSize, prunePictures,
  publicOffer, publicList, adminRow, adminJson, forAgent,
  subOf, subsOf, allSubs, live, subState, publicSub, launcherSubs, subRow, startSub, applyStripeSub,
  invoiceSub, invoiceMeta, invoicePeriodEnd, wasCredited, creditOrder, creditInvoice,
};
