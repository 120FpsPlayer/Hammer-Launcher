'use strict';

/**
 * „Battle pass” – the golden path of one season without Hammer+ (the owner, 31 December: „jeżeli ktoś nie ma Hammer+, a chce battle pass,
 * to może go kupić za młotki … w admin panelu … edytować cenę … i dodawać jakieś rabaty, np. promocja 30%, i żeby się to pokazywało … a w
 * ofertach i subskrypcjach mogę dodać battle pass jako opcję, np. młotki + battle pass”).
 *
 * A pass belongs to a Minecraft account and to ONE season: until that season is over its golden path is open – every level reached so far,
 * also before the pass, and what was reached and not taken at the end comes by itself (seasons.js finish). It is nothing else of Hammer+: no
 * extra XP, no wardrobe. It comes from
 *   • młotki – in the launcher, on the season's page: buy(), always for the season that runs, only while the golden path is closed;
 *   • an offer or a paid month of a subscription (offers.js, `pass: true`): grant(), for the season that runs – or, when the account holds that
 *     one already (or no season runs), for the next one it does not hold yet. So nobody ever pays for nothing;
 *   • the owner, for one player: /admin → „Przedmioty” → „Sprawdź gracza” (thingsadmin.js; taken back there too).
 *
 * The price: the owner's in /admin → „Sezony” → „Battle pass za młotki” – one for every season – else standardPrice(): PRICE, but always BACK
 * more than the młotki the golden path itself gives back, so a pass never makes młotki out of nothing (a season nobody prepared gives 1200).
 * A price he sets is never touched; the panel only warns. A promotion is a percent, from – until (both may be open), always by the website's
 * clock; the launcher, /sezon and #oferty-dnia show the old price crossed out beside the new one.
 *
 * Kept in the shop's data, beside the seasons:
 *   store.shop().battlePass = { off? (not for sale for młotki), price? (his own), promo? { percent, from (ms | null), until (ms | null) }, at, by }
 *   store.shop().seasons.passes = { <n>: { <mc>: { at, via: 'hammers' | 'offer' | 'sub' | 'gift' (the owner, in the player's card), nick, price? (młotki paid), of? (the offer's name) } } }
 *     – as long as the players' numbers of that season stay; a season that is over keeps only how many there were (list[n].passes).
 */

const store = require('./store');
const shop = require('./shop');
const limited = require('./limited');

const PRICE = 600; // ≈ 6 zł – below the cheapest month of Hammer+, which gives the golden path and everything else
const BACK = 200; // what a pass costs at least beyond the młotki its golden path gives back
const MAX_PRICE = 100_000;
const MAX_PERCENT = 90;
const LAUNCHER = '2.1.2'; // the first launcher that sells one
const AHEAD = 3; // seasons one may hold a pass for at once (an offer bought again and again)

const problem = (status, message) => Object.assign(new Error(message), { status });
const seasons = () => require('./seasons'); // (asked late: it needs this file)
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : null);
const whole = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : null);
const settings = () => store.shop().battlePass ?? {};
/** „Battle pass – Sezon 1 „Kuźnia Feniksa”” */
const nameFor = (n) => `Battle pass – Sezon ${n} „${seasons().nameOf(n)}”`;

// ───────────── The price ─────────────
/** The młotki a whole golden path gives back. */
const backOf = (s) => s.levels.reduce((sum, [, golden]) => sum + golden.reduce((all, r) => all + (r.type === 'hammers' ? r.amount : 0), 0), 0);
const standardPrice = (s) => Math.max(PRICE, Math.ceil((backOf(s) + BACK) / 50) * 50);
const priceOf = (s) => whole(settings().price, 1, MAX_PRICE) ?? standardPrice(s);
/** The promotion that runs now → { percent, from, until } | null */
function promoNow(now = Date.now()) {
  const p = settings().promo;
  if (!whole(p?.percent, 1, MAX_PERCENT)) return null;
  return (p.from ?? 0) <= now && (p.until == null || now < p.until) ? { percent: p.percent, from: p.from ?? null, until: p.until ?? null } : null;
}
/**
 * What a pass of season s costs now → { price, full? (the price without the promotion), percent?, until? (ms: the promotion's end) } – null
 * when the owner does not sell it for młotki.
 */
function quote(s, now = Date.now()) {
  if (!s || settings().off) return null;
  const full = priceOf(s);
  const promo = promoNow(now);
  const price = promo ? Math.min(full, shop.discounted(full, promo.percent)) : full;
  return price < full ? { price, full, percent: promo.percent, ...(promo.until && { until: promo.until }) } : { price: full };
}

/** The same for the website and Discord: nothing until the launcher that can sell it is published. */
const announced = (s, now = Date.now()) => (shop.waiting(LAUNCHER) ? null : quote(s, now));

// ───────────── Who has one ─────────────
const passesOf = (n) => own(store.shop().seasons?.passes, String(n)) ?? {};
const passOf = (n, mc) => own(passesOf(n), String(mc));
const holds = (n, mc) => Boolean(passOf(n, mc));
/** How many passes of a season there are, by where they came from → { all, hammers, offer } */
function countOf(n) {
  const kept = seasons().stored(n)?.passes;
  const list = Object.values(passesOf(n));
  if (!list.length && kept) return kept;
  const hammers = list.filter((p) => p.via === 'hammers').length;
  return { all: list.length, hammers, offer: list.length - hammers };
}
/** The season a pass that comes from an offer would be for: the one that runs (else the next), or the first one after it without a pass. */
function nextFor(mc, now = Date.now()) {
  const last = seasons().numberAt(now);
  let n = last >= 1 && seasons().stateAt(last, now) === 'running' ? last : last + 1;
  const first = n;
  while (holds(n, mc)) n += 1;
  return { n, name: seasons().nameOf(n), first: n === first, full: n - first >= AHEAD };
}
function put(n, account, record) {
  const d = store.shop(true);
  d.seasons ??= {};
  d.seasons.passes ??= {};
  (d.seasons.passes[n] ??= {})[account.mc] = { nick: line(account.name, 16), ...record };
  store.saveShop();
}

/** „Kup battle pass” in the launcher. seen: the price the player had in front of them. → { n, name, price, hammers (left), support?, season? } */
function buy(account, { plus = false, seen = null, now = Date.now() } = {}) {
  const s = seasons().current(now);
  const nothing = 'Nic nie zostało pobrane.';
  if (!s) throw problem(409, `Teraz nie trwa żaden sezon – battle pass kupisz, gdy ruszy następny. ${nothing}`);
  if (holds(s.n, account.mc)) throw problem(409, `Masz już battle pass tego sezonu. ${nothing}`);
  if (plus) throw problem(409, `Masz Hammer+, więc złota ścieżka jest już otwarta – battle pass nic by Ci nie dał. ${nothing}`);
  const cost = quote(s, now);
  if (!cost) throw problem(409, `Battle passa nie można teraz kupić za młotki – złotą ścieżkę otwiera Hammer+. ${nothing}`);
  const { count } = require('../lib/utils');
  if (Number.isInteger(seen) && seen >= 0 && cost.price > seen) throw problem(409, `Cena się zmieniła – teraz to ${count(cost.price, 'młotek', 'młotki', 'młotków')}. Sprawdź i kup jeszcze raz.`);
  const balance = shop.balanceOf(account.mc);
  if (balance < cost.price) throw problem(402, `Brakuje Ci ${cost.price - balance} 🔨 – battle pass kosztuje ${cost.price} 🔨, a masz ${balance} 🔨. Młotki kupisz w zakładce „Hammer+ i młotki”.`);
  put(s.n, account, { at: now, via: 'hammers', price: cost.price });
  const paid = shop.spend(account, cost.price, 'buy', nameFor(s.n), { plus, now });
  return { n: s.n, name: nameFor(s.n), price: cost.price, ...paid };
}

/** A pass out of a paid offer (via 'offer') or a paid month of a subscription ('sub') – once per payment: offers.js counts those. → { n, name } */
function grant(account, { via = 'offer', of = '', now = Date.now() } = {}) {
  const { n } = nextFor(account.mc, now);
  put(n, account, { at: now, via, ...(of && { of: line(of, 40) }) });
  return { n, name: nameFor(n) };
}

/** Every pass an account holds, the newest season first → [{ n, name, at, via, price?, of? }] (for the panel) */
function listFor(mc) {
  return Object.keys(store.shop().seasons?.passes ?? {}).map(Number).filter((n) => holds(n, mc)).sort((a, b) => b - a).map((n) => { const { nick: _, ...rest } = passOf(n, mc); return { n, name: seasons().nameOf(n), ...rest }; });
}
/** The owner takes a pass back (what was taken from the golden path stays). → { n, name } | null */
function take(mc, n) {
  if (!holds(n, mc)) return null;
  delete store.shop(true).seasons.passes[n][mc];
  store.saveShop();
  return { n, name: nameFor(n) };
}
/** Season n is over: only its numbers stay (seasons.js tick, with its players' records). */
function forget(n) {
  const all = store.shop().seasons?.passes;
  if (!own(all, String(n))) return;
  delete all[n];
  store.saveShop();
}

// ───────────── The owner's settings ─────────────
/** From the panel or Hammer AI: { on?, price? (null = the standard one), percent? (0 / null = no promotion), from?, until? (ms | null) } – what is left out stays. */
function setSettings(body = {}, { by = null, now = Date.now() } = {}) {
  const before = settings();
  const next = { ...before };
  const empty = (v) => v === null || v === '';
  if (body.on !== undefined) {
    if (body.on) delete next.off;
    else next.off = true;
  }
  if (body.price !== undefined) {
    if (empty(body.price)) delete next.price;
    else {
      const price = whole(Number(body.price), 1, MAX_PRICE);
      if (!price) throw problem(400, `Cena battle passa: liczba młotków od 1 do ${MAX_PRICE.toLocaleString('pl-PL')} (puste – cena standardowa).`);
      next.price = price;
    }
  }
  if (body.percent !== undefined || body.from !== undefined || body.until !== undefined) {
    const percent = body.percent === undefined ? before.promo?.percent ?? 0 : empty(body.percent) ? 0 : Number(body.percent);
    if (!percent) delete next.promo;
    else {
      if (!whole(percent, 1, MAX_PERCENT)) throw problem(400, `Promocja: od 1 do ${MAX_PERCENT}%.`);
      const moment = (key, what) => {
        const value = body[key] === undefined ? before.promo?.[key] ?? null : body[key];
        if (value === null || value === '') return null;
        const ms = Number(value);
        if (!Number.isFinite(ms) || ms <= 0) throw problem(400, `${what}: wybierz dzień i godzinę.`);
        return Math.floor(ms / 60_000) * 60_000;
      };
      const from = moment('from', 'Start promocji');
      const until = moment('until', 'Koniec promocji');
      if (until !== null && until <= now && (body.percent !== undefined || body.until !== undefined)) throw problem(400, 'Koniec promocji musi być w przyszłości.');
      if (from !== null && until !== null && until <= from) throw problem(400, 'Koniec promocji musi być po jej starcie.');
      next.promo = { percent, from, until };
    }
  }
  store.shop(true).battlePass = { ...next, at: now, by };
  store.saveShop();
  return settings();
}

/** The card of the panel (seasonsadmin.js): the settings and what they mean for the season that runs – or the next one. */
function adminJson(now = Date.now()) {
  const n = seasons().numberAt(now);
  const running = n >= 1 && seasons().stateAt(n, now) === 'running';
  const s = seasons().season(running ? n : n + 1);
  const { off, price, promo, at } = settings();
  const past = promo?.until != null && promo.until <= now;
  // seasons that would give back more młotki than the pass costs with the promotion on
  const cheap = [n, ...seasons().known(), n + 1]
    .filter((x, i, all) => x >= 1 && all.indexOf(x) === i && seasons().stateAt(x, now) !== 'past')
    .map((x) => seasons().season(x))
    .map((x) => ({ n: x.n, name: x.name, back: backOf(x), price: promo && !past ? Math.min(priceOf(x), shop.discounted(priceOf(x), promo.percent)) : priceOf(x) }))
    .filter((x) => x.back > x.price);
  return {
    on: !off, price: whole(price, 1, MAX_PRICE), standard: standardPrice(s), max: MAX_PRICE, maxPercent: MAX_PERCENT,
    promo: promo ? { percent: promo.percent, from: promo.from, until: promo.until, state: past ? 'over' : promoNow(now) ? 'runs' : 'waits' } : null,
    season: { n: s.n, name: s.name, running, back: backOf(s), until: s.until }, now: quote(s, now), sold: countOf(s.n), cheap, changedAt: at ?? null,
  };
}
/** The settings in one line, for the logs and Hammer AI. */
function words(now = Date.now()) {
  const p = adminJson(now);
  if (!p.on) return 'nie jest w sprzedaży za młotki';
  const promo = !p.promo || p.promo.state === 'over' ? '' : ` · promocja −${p.promo.percent}%${p.promo.from && p.promo.state === 'waits' ? ` od ${limited.moment(p.promo.from)}` : ''}${p.promo.until ? ` do ${limited.moment(p.promo.until)}` : ' bez końca'}`;
  return `cena ${p.price ?? p.standard} 🔨${p.price ? '' : ' (standardowa)'}${promo}${p.now?.full ? ` – teraz ${p.now.price} 🔨` : ''}`;
}

module.exports = { PRICE, BACK, MAX_PRICE, MAX_PERCENT, AHEAD, nameFor, backOf, standardPrice, priceOf, promoNow, quote, announced, holds, passOf, countOf, nextFor, buy, grant, listFor, take, forget, setSettings, adminJson, words };
