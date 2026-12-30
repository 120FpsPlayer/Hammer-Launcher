'use strict';

/**
 * Przekuwanie (the owner, 27 December: „przekuwasz swoje rzeczy: własny kolor, blask, cząsteczki, nick na mieczu”) – extras for a
 * look one has for good, bought with młotki. Only the looks of it: other players with Hammer Client see them too, nothing
 * in the game changes.
 *
 *   color   an own colour (the thing is dyed – the mod and the launcher's figure do it the same way)
 *   glow    it glows, in any colour
 *   specks  specks round it (SPECKS)
 *   text    1–12 characters engraved on an item skin – a sword, a pickaxe, a bow, a shield, an axe, a trident – or on a pair of
 *           wings (the owner, 30 December); where on it they stand and how big (`at`) belongs to it and costs nothing (28 December)
 *   pulse   what the glow does (PULSES): it breathes, runs through the rainbow, flashes – only with a glow of its own
 *   font    the letters of the words and of a pet's name (FONTS; none = the plain ones)
 *   text2, text3   a second and a third engraving, each with a place of its own – after the first (the owner, 30 December: „żeby można
 *           dodać więcej tekstu, oczywiście extra koszty”). The colour of all words (`ink`) belongs to the first and costs nothing.
 *   name    a pet's own name, 1–16 characters over the pet (the owner, 29 December: „imię zwierzaka … własny napis nad
 *           zwierzakiem, widzą go inni gracze Hammera. Brzydkie słowa są blokowane”); its colour (`tint`) belongs to it. The one
 *           extra a pet that Hammer+ only lends may have too: nothing of the pet itself changes, and it waits for the pet.
 *
 * Each extra is paid once per thing; after that it is changed, switched off and on again as often as one likes. Hammer+
 * takes nothing off. Which things: one the account has for good (bought, won in a season, a gift, an item on a code
 * without an end) – what Hammer+ only lends would go away with it, so only „Hammer+ na zawsze” may reforge that. Never a thing
 * got with a code – an item on a code, a code-gift (the owner, 28 December: „te rzeczy, które odbiera się za kod, żeby ich nie
 * można zmieniać w kuźni”): `locked` lists them; what was reforged before that rule stays as it is and can still be put back.
 *
 *   GET  reforge   X-Hammer-Session → { on, prices { color, glow, pulse, specks, text, font, text2, text3, name }, things { '<kind>/<id>': Forge }, locked ['<kind>/<id>'] }
 *   POST reforge   X-Hammer-Session, { key, buy: ['color', …], set: { color?, glow?, pulse?, specks?, text?, at?, ink?, font?, text2?, at2?, text3?, at3?, name?, tint? } } → { forge, hammers }
 *                  buy: the extras paid for now (one the thing has already costs nothing); set: only what is given changes,
 *                  null switches an extra off. 402 not enough młotki, 403 not the account's for good, 400 a bad value.
 *   Forge = { has: ['color', 'glow', 'specks', 'text'], color: 'ff9f43' | null, glow: 'rrggbb' | null, specks: 'sparks' | null,
 *             text: 'NICK' | null, at: [x, y, size] | null (−100 … 100 along the item and across it, 70 … 130 %; null = the usual place),
 *             name: 'Reksio' | null, tint: 'rrggbb' | null (null = white) – these two only a pet has;
 *             pulse, font, text2, at2, text3, at3, ink – only where the extra they belong to has been paid for }
 * „Przywróć wygląd” in the launcher is a set with every value null: the thing looks as it did, what was paid for stays paid.
 *
 * Other players get it with the look (wornBy → GET capes, looks[uuid].forge): only for what is worn in that slot, in short keys.
 * Kept in the wallet it was paid from: wallet.forge = { '<kind>/<id>': { has, color, glow, specks, text, place, name, tint, pulse, font, ink,
 * text2, place2, text3, place3, at (when) } }. The prices are the owner's (/admin → „Sklep” → „Przekuwanie”): store.shop().reforge = { on, <extra>: price }.
 * A whole design under a code that others take over – and pay for like anybody: src/web/forgecodes.js.
 */

const store = require('./store');
const codes = require('./codes');
const shop = require('./shop');
const plusset = require('./plusset');
const chatfilter = require('../features/chatfilter');

const EXTRAS = Object.freeze(['color', 'glow', 'pulse', 'specks', 'text', 'font', 'text2', 'text3', 'name']);
const EXTRA_NAMES = Object.freeze({ color: 'kolor', glow: 'blask', pulse: 'efekt blasku', specks: 'cząsteczki', text: 'napis', font: 'krój pisma', text2: 'drugi napis', text3: 'trzeci napis', name: 'imię' });
const PRICES = Object.freeze({ color: 100, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 });
/** What an extra needs under it: one of these, bought before or together with it. */
const NEEDS = Object.freeze({ pulse: ['glow'], font: ['text', 'name'], text2: ['text'], text3: ['text2'] });
const NEEDS_SAY = Object.freeze({ pulse: 'Efekt blasku działa tylko razem z blaskiem – dodaj też blask.', font: 'Krój pisma wybiera się do napisu albo imienia – dodaj też napis.', text2: 'Drugi napis dodaje się do pierwszego – dodaj najpierw pierwszy.', text3: 'Trzeci napis dodaje się do drugiego – dodaj najpierw drugi.' });
const MAX_PRICE = 100_000;
const SPECKS = Object.freeze(['sparks', 'snow', 'hearts', 'stars', 'bubbles', 'leaves', 'notes', 'embers', 'petals', 'bolts', 'skulls', 'crowns', 'hammers', 'souls']);
/** What a glow may do, and the letters there are (the plain ones have no name: null). The same lists: launcher js/forgecolor.js, the mod's core/Forge. */
const PULSES = Object.freeze(['breath', 'rainbow', 'flash']);
const FONTS = Object.freeze(['pixel', 'gothic', 'comic', 'script', 'future', 'army', 'rock', 'glitch']);
const TEXT_MAX = 12;
const NAME_MAX = 16;
const TEXT = /^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _!-]+$/;
/** What can be reforged, by its slot, and how. (Not a title, an entrance, a graffiti or an emote: there is nothing to dye.) */
const KINDS = Object.freeze({
  ...Object.fromEntries(['cape', 'halo', 'hat', ...codes.WARDROBE_SLOTS].map((k) => [k, Object.freeze(['color', 'glow', 'pulse', 'specks'])])),
  wings: Object.freeze(['color', 'glow', 'pulse', 'specks', 'text', 'font', 'text2', 'text3']),
  pet: Object.freeze(['color', 'glow', 'pulse', 'specks', 'font', 'name']),
  trail: Object.freeze(['color']),
  ...Object.fromEntries(codes.ITEM_SKIN_SLOTS.map((k) => [k, Object.freeze(['color', 'glow', 'pulse', 'specks', 'text', 'font', 'text2', 'text3'])])),
});

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// ───────────── The owner's settings ─────────────
/** { on, <extra>: price … } – the prices now (0 = free). */
function settings() {
  const own = store.shop().reforge ?? {};
  const price = (k) => (Number.isInteger(own[k]) && own[k] >= 0 && own[k] <= MAX_PRICE ? own[k] : PRICES[k]);
  return { on: own.on !== false, ...Object.fromEntries(EXTRAS.map((k) => [k, price(k)])) };
}
/** „kolor 100, blask 100, …”: the prices in one line (the log, Hammer AI). */
const pricesLine = (set, coin = '') => EXTRAS.map((k) => `${k === 'name' ? 'imię zwierzaka' : EXTRA_NAMES[k]} ${set[k]}${coin}`).join(', ');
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
function wordsOf(value, { what, most, refused }) {
  const text = line(value);
  if (!text || text.length > most) throw problem(400, `${what}: od 1 do ${most} znaków.`);
  if (!TEXT.test(text)) throw problem(400, `${what}: tylko litery (też polskie), cyfry, spacja i znaki - _ !`);
  if ([text, text.replace(/[-_!]/g, ' '), text.replace(/[-_! ]/g, '')].some((x) => chatfilter.findBadWord(x))) throw problem(400, refused);
  return text;
}
/** Where the engraving stands: [along, across, size] – null for the usual place. */
const PLACE = Object.freeze({ far: 100, small: 40, big: 130 });
function placeOf(value) {
  const fits = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
  if (!Array.isArray(value) || value.length !== 3 || !fits(value[0], -PLACE.far, PLACE.far) || !fits(value[1], -PLACE.far, PLACE.far) || !fits(value[2], PLACE.small, PLACE.big)) {
    throw problem(400, `Miejsce napisu: od −${PLACE.far} do ${PLACE.far}, wielkość od ${PLACE.small} do ${PLACE.big} %.`);
  }
  return [...value];
}
const oneOf = (list, what) => (v) => {
  if (!list.includes(v)) throw problem(400, `${what}: ${list.join(', ')}.`);
  return v;
};
const engraved = (v) => wordsOf(v, { what: 'Napis', most: TEXT_MAX, refused: 'Tego napisu nie można użyć – wybierz inny.' });
const CLEAN = {
  color: (v) => colorOf(v, 'Kolor'),
  glow: (v) => colorOf(v, 'Blask'),
  pulse: oneOf(PULSES, 'Efekt blasku'),
  specks: oneOf(SPECKS, 'Cząsteczki'),
  text: engraved,
  font: oneOf(FONTS, 'Krój pisma'),
  text2: engraved,
  text3: engraved,
  name: (v) => wordsOf(v, { what: 'Imię', most: NAME_MAX, refused: 'Tego imienia nie można użyć – wybierz inne.' }),
};
/** What belongs to an extra and costs nothing: [the name on the wire, the name in the wallet, the extra, how it is checked]. */
const BELONGS = Object.freeze([
  ['at', 'place', 'text', placeOf], ['at2', 'place2', 'text2', placeOf], ['at3', 'place3', 'text3', placeOf],
  ['ink', 'ink', 'text', (v) => colorOf(v, 'Kolor napisu')], ['tint', 'tint', 'name', (v) => colorOf(v, 'Kolor imienia')],
]);
/** All words of one thing read together: a bad one cannot be put together out of two engravings. */
function wordsTogether(r) {
  const all = [r.text, r.text2, r.text3].filter(Boolean);
  if (all.length > 1 && [all.join(''), all.join(' '), [...all].reverse().join('')].some((x) => [x, x.replace(/[-_! ]/g, '')].some((y) => chatfilter.findBadWord(y)))) throw problem(400, 'Tych napisów razem nie można użyć – wybierz inne.');
}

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
const mayReforge = (mc, key, { plusUntil = null, now = Date.now() } = {}) => !shop.codeKeys(mc, now).has(key) && (shop.heldKeys(mc, now, { forGood: true }).has(key) || (plusUntil === 0 && plusset.covers(key)));
/** A name alone: also a pet that a running Hammer+ only lends (plusUntil: when it ends, unix s, 0 = never, null = none). */
const mayName = (mc, key, { plusUntil = null, now = Date.now() } = {}) => !shop.codeKeys(mc, now).has(key) && (shop.heldKeys(mc, now, { forGood: true }).has(key) || (plusUntil !== null && (plusUntil === 0 || plusUntil * 1000 > now) && plusset.covers(key)));
/** The account's things that came with a code – none of them can be reforged: ['<kind>/<id>']. */
const lockedOf = (mc, now = Date.now()) => [...shop.codeKeys(mc, now)].filter((key) => Object.hasOwn(KINDS, key.split('/')[0]));

const recordOf = (mc, key) => {
  const forge = shop.walletOf(mc)?.forge;
  return forge && Object.hasOwn(forge, key) ? forge[key] : null;
};
const publicForge = (r) => {
  const has = (k) => Boolean(r?.has?.includes(k));
  return {
    has: EXTRAS.filter(has), color: r?.color ?? null, glow: r?.glow ?? null, specks: r?.specks ?? null, text: r?.text ?? null, at: r?.text ? (r.place ?? null) : null,
    ...(has('pulse') && { pulse: r.pulse ?? null }), ...(has('font') && { font: r.font ?? null }), ...(r?.text && r.ink && { ink: r.ink }),
    ...(has('text2') && { text2: r.text2 ?? null, at2: r.text2 ? (r.place2 ?? null) : null }), ...(has('text3') && { text3: r.text3 ?? null, at3: r.text3 ? (r.place3 ?? null) : null }),
    ...(has('name') && { name: r.name ?? null, tint: r.name ? (r.tint ?? null) : null }),
  };
};
/** Every reforged thing of an account: { '<kind>/<id>': Forge }. */
const thingsOf = (mc) => Object.fromEntries(Object.entries(shop.walletOf(mc)?.forge ?? {}).map(([key, r]) => [key, publicForge(r)]));

/** One thing reforged: extras bought, values set. → { forge, hammers, cost, bought, name } */
function reforge(account, body = {}, { plusUntil = null, now = Date.now() } = {}) {
  const set = settings();
  if (!set.on) throw problem(409, 'Przekuwanie jest teraz wyłączone. To, co masz przekute, zostaje.');
  const thing = thingOf(body.key);
  const given = body.set && typeof body.set === 'object' && !Array.isArray(body.set) ? body.set : {};
  // (back to how it was: always allowed for what is reforged already)
  const undo = Boolean(recordOf(account.mc, thing.key)) && !(Array.isArray(body.buy) && body.buy.length) && Object.values(given).length > 0 && Object.values(given).every((v) => v === null);
  if (!undo && shop.codeKeys(account.mc, now).has(thing.key)) throw problem(403, `„${thing.name}” masz z kodu – takich rzeczy nie da się przekuć.`);
  const onlyName = thing.kind === 'pet' && [...(Array.isArray(body.buy) ? body.buy : []), ...Object.keys(given)].every((k) => k === 'name' || k === 'tint' || k === 'font');
  if (!undo && !(onlyName ? mayName : mayReforge)(account.mc, thing.key, { plusUntil, now })) {
    throw problem(403, plusset.covers(thing.key) ? `Przekuwać można tylko rzeczy, które masz na zawsze. „${thing.name}” kup w Sklepie („Kup na zawsze”) i wróć tutaj.` : `Najpierw zdobądź „${thing.name}” – przekuwać można tylko rzeczy, które masz na zawsze.`);
  }
  const before = recordOf(account.mc, thing.key);
  const has = publicForge(before).has;
  const buy = [...new Set(Array.isArray(body.buy) ? body.buy.map(String) : [])];
  for (const k of buy) if (!EXTRAS.includes(k)) throw problem(400, `Nie ma takiego dodatku: ${line(k).slice(0, 20)}.`);
  for (const k of buy) if (!thing.extras.includes(k)) throw problem(400, k.startsWith('text') ? 'Napis da się wykuć tylko na skrzydłach, mieczu, kilofie, siekierze, łuku, tarczy i trójzębie.' : k === 'name' ? 'Imię może mieć tylko zwierzak.' : `Dla „${thing.name}” nie ma dodatku „${EXTRA_NAMES[k]}”.`);
  const fresh = buy.filter((k) => !has.includes(k));
  const owned = [...has, ...fresh];
  for (const k of fresh) if (NEEDS[k] && !NEEDS[k].some((x) => owned.includes(x))) throw problem(400, NEEDS_SAY[k]);
  // the values are checked before anything is paid
  const values = {};
  for (const k of EXTRAS) {
    if (!Object.hasOwn(given, k) || given[k] === undefined) continue;
    if (given[k] === null || given[k] === '') {
      if (owned.includes(k)) values[k] = null;
      continue;
    }
    if (!owned.includes(k)) throw problem(400, `„${thing.name}” nie ma jeszcze dodatku „${EXTRA_NAMES[k]}” – najpierw go wykuj.`);
    values[k] = CLEAN[k](given[k]);
  }
  for (const [name, kept, extra, check] of BELONGS) if (Object.hasOwn(given, name) && given[name] !== undefined && owned.includes(extra)) values[kept] = given[name] === null ? null : check(given[name]);
  wordsTogether({ ...(before ?? {}), ...values });
  if (!fresh.length && !Object.keys(values).length) throw problem(400, 'Wybierz, co zmienić.');
  const cost = fresh.reduce((sum, k) => sum + set[k], 0);
  const balance = shop.balanceOf(account.mc);
  if (cost > balance) throw problem(402, `Brakuje Ci ${cost - balance} ${shop.HAMMER} – to kosztuje ${cost} ${shop.HAMMER}, a masz ${balance} ${shop.HAMMER}. Młotki kupisz w zakładce „Hammer+ i młotki”.`);
  const wallet = shop.walletOf(account.mc, true);
  wallet.forge ??= {};
  wallet.forge[thing.key] = { ...(before ?? {}), has: EXTRAS.filter((k) => owned.includes(k)), ...values, at: now };
  let paid = null;
  const plus = plusUntil === 0 || (Number.isFinite(plusUntil) && plusUntil * 1000 > now);
  if (cost) paid = shop.spend(account, cost, 'reforge', `Przekuwanie: ${thing.name} (${fresh.length > 3 ? `${fresh.length} ${fresh.length > 4 ? 'dodatków' : 'dodatki'}` : fresh.map((k) => EXTRA_NAMES[k]).join(', ')})`, { key: thing.key, plus, now });
  else store.saveShop();
  return { forge: publicForge(wallet.forge[thing.key]), hammers: shop.balanceOf(account.mc), cost, bought: fresh, name: thing.name, ...(paid?.season && { season: paid.season }) };
}

/** Player-written words off a thing for good – /admin (src/web/thingsadmin.js): what was paid for stays, only the words go. → the words | null */
function wipe(mc, key) {
  const r = recordOf(mc, key);
  const words = r?.name || [r?.text, r?.text2, r?.text3].filter(Boolean).join(' · ') || null;
  if (!words) return null;
  Object.assign(r, r.name ? { name: null } : { text: null, text2: null, text3: null });
  store.saveShop();
  return words;
}
/** Every word an account wrote on its things: [{ key, thing, what 'imię' | 'napis', words }]. */
const wordsBy = (mc) => Object.entries(shop.walletOf(mc)?.forge ?? {}).filter(([, r]) => r?.name || r?.text || r?.text2 || r?.text3).map(([key, r]) => ({ key, thing: shop.BY_KEY.has(key) ? shop.labelOf(shop.BY_KEY.get(key)) : key, what: r.name ? 'imię' : 'napis', words: r.name || [r.text, r.text2, r.text3].filter(Boolean).join(' · ') }));

/**
 * The reforged extras of what an account wears, for the players around: { '<slot>': { c, g, s, t, p (where the words stand), n (a pet's name), k (its colour),
 * e (what the glow does), f (the letters), i (the colour of the words), u / q (the second words and where they stand), v / w (the third) } } – null when there are none. worn: [[slot, id]] (the cape's slot is 'cape').
 */
function wornBy(mc, worn) {
  if (!shop.walletOf(mc)?.forge) return null;
  const out = {};
  for (const [slot, id] of worn) {
    const r = Object.hasOwn(KINDS, slot) ? recordOf(mc, `${slot}/${id}`) : null;
    if (!r) continue;
    const short = { ...(r.color && { c: r.color }), ...(r.glow && { g: r.glow }), ...(r.specks && { s: r.specks }), ...(r.text && { t: r.text }), ...(r.text && r.place && { p: r.place }), ...(r.name && { n: r.name }), ...(r.name && r.tint && { k: r.tint }),
      ...(r.glow && r.pulse && { e: r.pulse }), ...((r.text || r.text2 || r.text3 || r.name) && r.font && { f: r.font }), ...((r.text || r.text2 || r.text3) && r.ink && { i: r.ink }),
      ...(r.text2 && { u: r.text2 }), ...(r.text2 && r.place2 && { q: r.place2 }), ...(r.text3 && { v: r.text3 }), ...(r.text3 && r.place3 && { w: r.place3 }) };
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
    return send(res, 200, { on, prices, things: thingsOf(account.mc), locked: lockedOf(account.mc), hammers: shop.balanceOf(account.mc) }, noStore);
  }
  const { forge, hammers, season } = reforge(account, await jsonBody(req, 2048), { plusUntil: plusUntil(account.mc) });
  return send(res, 200, { forge, hammers, ...(season && { season }) }, noStore);
}

module.exports = { PLACE, NAME_MAX, CLEAN, BELONGS, NEEDS, PULSES, FONTS, wordsTogether, mayName, wipe, wordsBy, lockedOf, EXTRAS, EXTRA_NAMES, PRICES, SPECKS, TEXT_MAX, KINDS, settings, cleanSettings, pricesLine, thingOf, mayReforge, thingsOf, reforge, wornBy, api };
