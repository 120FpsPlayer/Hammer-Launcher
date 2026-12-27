'use strict';

/**
 * Przekuwanie (the owner, 27 December: „przekuwasz swoje rzeczy: własny kolor, blask, cząsteczki, nick na mieczu”) – extras for a
 * look one has for good, bought with młotki. Only the looks of it: other players with Hammer Client see them too, nothing
 * in the game changes.
 *
 *   color   an own colour (the thing is dyed – the mod and the launcher's figure do it the same way)
 *   glow    it glows, in any colour
 *   specks  specks round it (SPECKS)
 *   text    1–12 characters engraved on an item skin – a sword, a pickaxe, a bow, a shield, an axe, a trident
 *
 * Each extra is paid once per thing; after that it is changed, switched off and on again as often as one likes. Hammer+
 * takes nothing off. Which things: one the account has for good (bought, won in a season, a gift, an item on a code
 * without an end) – what Hammer+ only lends would go away with it, so only „Hammer+ na zawsze” may reforge that.
 *
 *   GET  reforge   X-Hammer-Session → { on, prices { color, glow, specks, text }, things { '<kind>/<id>': Forge } }
 *   POST reforge   X-Hammer-Session, { key, buy: ['color', …], set: { color?, glow?, specks?, text? } } → { forge, hammers }
 *                  buy: the extras paid for now (one the thing has already costs nothing); set: only what is given changes,
 *                  null switches an extra off. 402 not enough młotki, 403 not the account's for good, 400 a bad value.
 *   Forge = { has: ['color', 'glow', 'specks', 'text'], color: 'ff9f43' | null, glow: 'rrggbb' | null, specks: 'sparks' | null,
 *             text: 'NICK' | null }
 *
 * Other players get it with the look (wornBy → GET capes, looks[uuid].forge): only for what is worn in that slot, in short keys.
 * Kept in the wallet it was paid from: wallet.forge = { '<kind>/<id>': { has, color, glow, specks, text, at } }. The prices are
 * the owner's (/admin → „Sklep” → „Przekuwanie”): store.shop().reforge = { on, color, glow, specks, text }.
 */

const store = require('./store');
const codes = require('./codes');
const shop = require('./shop');
const plusset = require('./plusset');
const chatfilter = require('../features/chatfilter');

const EXTRAS = Object.freeze(['color', 'glow', 'specks', 'text']);
const EXTRA_NAMES = Object.freeze({ color: 'kolor', glow: 'blask', specks: 'cząsteczki', text: 'napis' });
const PRICES = Object.freeze({ color: 100, glow: 100, specks: 150, text: 50 });
const MAX_PRICE = 100_000;
const SPECKS = Object.freeze(['sparks', 'snow', 'hearts', 'stars', 'bubbles', 'leaves', 'notes', 'embers']);
const TEXT_MAX = 12;
const TEXT = /^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _!-]+$/;
/** What can be reforged, by its slot, and how. (Not a title, an entrance, a graffiti or an emote: there is nothing to dye.) */
const KINDS = Object.freeze({
  ...Object.fromEntries(['cape', 'wings', 'halo', 'hat', 'pet', ...codes.WARDROBE_SLOTS].map((k) => [k, Object.freeze(['color', 'glow', 'specks'])])),
  trail: Object.freeze(['color']),
  ...Object.fromEntries(codes.ITEM_SKIN_SLOTS.map((k) => [k, EXTRAS])),
});

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// ───────────── The owner's settings ─────────────
/** { on, color, glow, specks, text } – the prices now (0 = free). */
function settings() {
  const own = store.shop().reforge ?? {};
  const price = (k) => (Number.isInteger(own[k]) && own[k] >= 0 && own[k] <= MAX_PRICE ? own[k] : PRICES[k]);
  return { on: own.on !== false, ...Object.fromEntries(EXTRAS.map((k) => [k, price(k)])) };
}
/** The panel's form → what the shop keeps (only what differs from the code); what is left out stays. */
function cleanSettings(body) {
  const given = Object(body);
  const now = settings();
  const out = { on: given.on === undefined ? now.on : given.on === true };
  for (const k of EXTRAS) {
    const n = given[k] === undefined ? now[k] : given[k] === null || given[k] === '' ? PRICES[k] : Number(given[k]);
    if (!Number.isInteger(n) || n < 0 || n > MAX_PRICE) throw problem(400, `Przekuwanie – ${EXTRA_NAMES[k]}: liczba młotków od 0 do ${MAX_PRICE.toLocaleString('pl-PL')}.`);
    out[k] = n;
  }
  return { ...(!out.on && { on: false }), ...Object.fromEntries(EXTRAS.filter((k) => out[k] !== PRICES[k]).map((k) => [k, out[k]])) };
}

// ───────────── Values ─────────────
const COLOR = /^#?([0-9a-f]{6})$/i;
function colorOf(value, what) {
  const m = COLOR.exec(String(value));
  if (!m) throw problem(400, `${what}: kolor w zapisie #rrggbb, np. #ff9f43.`);
  return m[1].toLowerCase();
}
function textOf(value) {
  const text = line(value);
  if (!text || text.length > TEXT_MAX) throw problem(400, `Napis: od 1 do ${TEXT_MAX} znaków.`);
  if (!TEXT.test(text)) throw problem(400, 'Napis: tylko litery (też polskie), cyfry, spacja i znaki - _ !');
  if ([text, text.replace(/[-_!]/g, ' '), text.replace(/[-_! ]/g, '')].some((x) => chatfilter.findBadWord(x))) throw problem(400, 'Tego napisu nie można użyć – wybierz inny.');
  return text;
}
const CLEAN = {
  color: (v) => colorOf(v, 'Kolor'),
  glow: (v) => colorOf(v, 'Blask'),
  specks: (v) => {
    if (!SPECKS.includes(v)) throw problem(400, `Cząsteczki: ${SPECKS.join(', ')}.`);
    return v;
  },
  text: textOf,
};

// ───────────── What an account has ─────────────
const KEY = /^([a-z]+)\/([a-z0-9_-]{1,40})$/;
/** The thing behind a key, when it is one that can be reforged at all: { key, kind, id, name, extras } – else a 400. */
function thingOf(keyRaw) {
  const m = KEY.exec(String(keyRaw ?? ''));
  if (m?.[1] === 'item') throw problem(400, 'Peleryny z obrazka nie da się przekuć – jej wygląd jest w samym obrazku.');
  if (m && plusset.FEATURES.includes(m[0])) throw problem(400, 'Własnej peleryny się nie przekuwa – jej kolory ustawiasz w Kreatorze albo na swoim obrazku.');
  const entry = m ? shop.BY_KEY.get(m[0]) : null;
  if (!entry) throw problem(400, 'Nie ma takiej rzeczy – odśwież launcher.');
  const extras = Object.hasOwn(KINDS, entry.kind) ? KINDS[entry.kind] : null;
  if (!extras) throw problem(400, `Tego nie da się przekuć: „${entry.name}”.`);
  return { key: entry.key, kind: entry.kind, id: entry.id, name: shop.labelOf(entry), extras };
}
/** May the account reforge it: it has it for good – or Hammer+ forever lends it (then it stays with them all the same). */
const mayReforge = (mc, key, { plusUntil = null, now = Date.now() } = {}) => shop.heldKeys(mc, now, { forGood: true }).has(key) || (plusUntil === 0 && plusset.covers(key));

const recordOf = (mc, key) => {
  const forge = shop.walletOf(mc)?.forge;
  return forge && Object.hasOwn(forge, key) ? forge[key] : null;
};
const publicForge = (r) => ({ has: EXTRAS.filter((k) => r?.has?.includes(k)), color: r?.color ?? null, glow: r?.glow ?? null, specks: r?.specks ?? null, text: r?.text ?? null });
/** Every reforged thing of an account: { '<kind>/<id>': Forge }. */
const thingsOf = (mc) => Object.fromEntries(Object.entries(shop.walletOf(mc)?.forge ?? {}).map(([key, r]) => [key, publicForge(r)]));

/** One thing reforged: extras bought, values set. → { forge, hammers, cost, bought, name } */
function reforge(account, body = {}, { plusUntil = null, now = Date.now() } = {}) {
  const set = settings();
  if (!set.on) throw problem(409, 'Przekuwanie jest teraz wyłączone. To, co masz przekute, zostaje.');
  const thing = thingOf(body.key);
  if (!mayReforge(account.mc, thing.key, { plusUntil, now })) {
    throw problem(403, plusset.covers(thing.key) ? `Przekuwać można tylko rzeczy, które masz na zawsze. „${thing.name}” kup w Sklepie („Zostaw na zawsze”) i wróć tutaj.` : `Najpierw zdobądź „${thing.name}” – przekuwać można tylko rzeczy, które masz na zawsze.`);
  }
  const before = recordOf(account.mc, thing.key);
  const has = publicForge(before).has;
  const buy = [...new Set(Array.isArray(body.buy) ? body.buy.map(String) : [])];
  for (const k of buy) if (!EXTRAS.includes(k)) throw problem(400, `Nie ma takiego dodatku: ${line(k).slice(0, 20)}.`);
  for (const k of buy) if (!thing.extras.includes(k)) throw problem(400, k === 'text' ? 'Napis da się wykuć tylko na mieczu, kilofie, siekierze, łuku, tarczy i trójzębie.' : `Dla „${thing.name}” nie ma dodatku „${EXTRA_NAMES[k]}”.`);
  const fresh = buy.filter((k) => !has.includes(k));
  const owned = [...has, ...fresh];
  // the values are checked before anything is paid
  const values = {};
  const given = body.set && typeof body.set === 'object' && !Array.isArray(body.set) ? body.set : {};
  for (const k of EXTRAS) {
    if (!Object.hasOwn(given, k) || given[k] === undefined) continue;
    if (given[k] === null || given[k] === '') {
      if (owned.includes(k)) values[k] = null;
      continue;
    }
    if (!owned.includes(k)) throw problem(400, `„${thing.name}” nie ma jeszcze dodatku „${EXTRA_NAMES[k]}” – najpierw go wykuj.`);
    values[k] = CLEAN[k](given[k]);
  }
  if (!fresh.length && !Object.keys(values).length) throw problem(400, 'Wybierz, co zmienić.');
  const cost = fresh.reduce((sum, k) => sum + set[k], 0);
  const balance = shop.balanceOf(account.mc);
  if (cost > balance) throw problem(402, `Brakuje Ci ${cost - balance} ${shop.HAMMER} – to kosztuje ${cost} ${shop.HAMMER}, a masz ${balance} ${shop.HAMMER}. Młotki kupisz w zakładce „Hammer+ i młotki”.`);
  const wallet = shop.walletOf(account.mc, true);
  wallet.forge ??= {};
  wallet.forge[thing.key] = { ...(before ?? {}), has: EXTRAS.filter((k) => owned.includes(k)), ...values, at: now };
  if (cost) shop.spend(account, cost, 'reforge', `Przekuwanie: ${thing.name} (${fresh.map((k) => EXTRA_NAMES[k]).join(', ')})`, { key: thing.key, now });
  else store.saveShop();
  return { forge: publicForge(wallet.forge[thing.key]), hammers: shop.balanceOf(account.mc), cost, bought: fresh, name: thing.name };
}

/**
 * The reforged extras of what an account wears, for the players around: { '<slot>': { c, g, s, t } } – null when there are
 * none. worn: [[slot, id]] (the cape's slot is 'cape').
 */
function wornBy(mc, worn) {
  if (!shop.walletOf(mc)?.forge) return null;
  const out = {};
  for (const [slot, id] of worn) {
    const r = Object.hasOwn(KINDS, slot) ? recordOf(mc, `${slot}/${id}`) : null;
    if (!r) continue;
    const short = { ...(r.color && { c: r.color }), ...(r.glow && { g: r.glow }), ...(r.specks && { s: r.specks }), ...(r.text && { t: r.text }) };
    if (Object.keys(short).length) out[slot] = short;
  }
  return Object.keys(out).length ? out : null;
}

const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
/** GET / POST /api/launcher/reforge. who(req): the account of the launcher's session; plusUntil(mc): 0 = Hammer+ forever; done: a word for the log. */
async function api(req, res, method, { send, fail, limited, jsonBody, who, plusUntil = () => null }) {
  if (!['GET', 'POST'].includes(method)) return fail(res, 405, 'Niedozwolona metoda');
  if (limited(req, 'launcher-reforge', 120)) return fail(res, 429, SLOW_DOWN);
  const account = who(req);
  if (!account) return fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const noStore = { 'cache-control': 'no-store' };
  if (method === 'GET') {
    const { on, ...prices } = settings();
    return send(res, 200, { on, prices, things: thingsOf(account.mc), hammers: shop.balanceOf(account.mc) }, noStore);
  }
  const { forge, hammers } = reforge(account, await jsonBody(req, 2048), { plusUntil: plusUntil(account.mc) });
  return send(res, 200, { forge, hammers }, noStore);
}

module.exports = { EXTRAS, EXTRA_NAMES, PRICES, SPECKS, TEXT_MAX, KINDS, settings, cleanSettings, thingOf, mayReforge, thingsOf, reforge, wornBy, api };
