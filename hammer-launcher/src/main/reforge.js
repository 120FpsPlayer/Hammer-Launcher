'use strict';

/**
 * „Przekuwanie” – the launcher's part (the website's: hammershop-bot/src/web/reforge.js): an own colour, a glow, specks and an
 * engraved word on a look one has for good. A thing may have several styles, each paid for and kept for good (each extra once per
 * style, then changed as often as one likes); which one is worn – or the original – is picked for nothing. The
 * website keeps what is reforged; the launcher keeps its last answer per account in <launcher folder>/items/forge.json, so
 * a game started without a connection looks the same.
 *
 * A pet takes a name of its own instead of an engraving – that one also a pet Hammer+ only lends (the website decides).
 *
 *   state = { on, prices { <extra>: młotki }, things { '<kind>/<id>': Forge – as it looks now }, styles { '<kind>/<id>': { on: number | 0 (the original), list: [{ id, …Forge }] } }, locked ['<kind>/<id>'] (got with a code: not for the forge), at }
 *   Forge = { has [extras paid for], color 'rrggbb' | null, glow 'rrggbb' | null, specks | null, text | null, at [along, across, size] | null,
 *           pulse?, font?, ink?, text2?, at2?, text3?, at3?, name?, tint? } (js/forgecolor.js clean)
 *
 * The game gets only what is worn (hammerclient.js `forge`: { '<slot>': { color?, glow?, pulse?, specks?, text?, font? … } }) – Hammer
 * Client 3.0.5 draws it, an older one ignores it; other players' games get it from the website with the look.
 */

const fs = require('node:fs');
const path = require('node:path');
const FORGE = require('../renderer/js/forgecolor');
const { cleanGain } = require('./season');

const PRICES = Object.freeze({ color: 100, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 });
const KEY = /^([a-z]{2,16})\/([a-z0-9_-]{1,40})$/;
const MAX_THINGS = 1000;
const CODE = /^KU-[0-9A-Z]{4}-[0-9A-Z]{4}$/;
const NO_ACCOUNT = 'Zaloguj się kontem Microsoft, żeby przekuwać swoje rzeczy.';
/** The capes with a picture of their own: there is nothing to dye. */
const OWN_CAPES = ['design', 'custom'];

const oneOf = (list) => (v) => (list.includes(v) ? v : null);
/** How a value of an extra is checked before it is sent (a colour: FORGE.hex). */
const CHECK = { pulse: oneOf(FORGE.PULSES), specks: oneOf(FORGE.SPECKS), font: oneOf(Object.keys(FORGE.FONTS)), text: FORGE.text, text2: FORGE.text, text3: FORGE.text, name: FORGE.name };

const uuid = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();
/** The kind of a thing that can be reforged – null for any other key. */
function kindOf(key) {
  const m = KEY.exec(typeof key === 'string' ? key : '');
  return m && FORGE.KINDS.includes(m[1]) && !(m[1] === 'cape' && OWN_CAPES.includes(m[2])) ? m[1] : null;
}
const cleanThings = (raw) =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
      .slice(0, MAX_THINGS)
      .map(([key, forge]) => [key, kindOf(key) ? FORGE.clean(forge, kindOf(key)) : null])
      .filter(([, forge]) => forge),
  );
/** The styles of the things: every one checked like a thing; what is worn must be among them. */
const MAX_STYLES = 40;
function cleanStylesOf(raw, kind) {
  const list = (Array.isArray(raw?.list) ? raw.list : [])
    .slice(0, MAX_STYLES)
    .map((s) => [s?.id, FORGE.clean(s, kind)])
    .filter(([id, forge]) => Number.isInteger(id) && id > 0 && forge)
    .map(([id, forge]) => ({ id, ...forge }));
  return list.length ? { on: list.some((s) => s.id === raw.on) ? raw.on : 0, list } : null;
}
const cleanStyles = (raw) =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
      .slice(0, MAX_THINGS)
      .map(([key, st]) => [key, kindOf(key) ? cleanStylesOf(st, kindOf(key)) : null])
      .filter(([, st]) => st),
  );
function cleanState(raw) {
  if (!raw || typeof raw !== 'object' || !raw.prices || typeof raw.prices !== 'object') return null;
  const price = (k) => (Number.isInteger(raw.prices[k]) && raw.prices[k] >= 0 && raw.prices[k] <= 1e6 ? raw.prices[k] : PRICES[k]);
  return { on: raw.on !== false, prices: Object.fromEntries(FORGE.EXTRAS.map((k) => [k, price(k)])), things: cleanThings(raw.things), styles: cleanStyles(raw.styles), maxStyles: Number.isInteger(raw.maxStyles) && raw.maxStyles > 0 ? Math.min(raw.maxStyles, MAX_STYLES) : 3, locked: (Array.isArray(raw.locked) ? raw.locked : []).filter(kindOf).slice(0, MAX_THINGS) };
}

/**
 * What of it the running game is told: for every slot that wears a reforged thing its extras. worn: { slot: id } (the
 * cape's slot is 'cape'); null when nothing worn is reforged.
 */
function wornForge(things, worn) {
  const out = {};
  for (const [slot, id] of Object.entries(worn ?? {})) {
    const f = id && typeof id === 'string' ? things?.[`${slot}/${id}`] : null;
    if (!f || !FORGE.shows(f)) continue;
    out[slot] = Object.fromEntries([...FORGE.EXTRAS, ...FORGE.BELONGS].filter((k) => f[k]).map((k) => [k, f[k]]));
  }
  return Object.keys(out).length ? out : null;
}

/** call: social.js (the community session). onChange(): something looks another way now – the running game hears it. onPaid(balance). */
function createReforge({ dir, call, account, emit = () => {}, onChange = () => {}, onPaid = async () => {}, now = () => Date.now() }) {
  const file = path.join(dir, 'forge.json');
  let cache = null;
  function read() {
    if (cache) return cache;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      cache = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      cache = {};
    }
    return cache;
  }
  function write() {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(cache));
      fs.renameSync(tmp, file);
    } catch {
      // the website's next answer writes it again
    }
  }
  const who = () => {
    const a = account();
    if (!a?.id) throw new Error(NO_ACCOUNT);
    return a;
  };
  /** The last answer for the selected account – null before the first one. */
  function state() {
    const id = uuid(account()?.id);
    const kept = id ? read()[id] : null;
    const clean = cleanState(kept);
    return clean ? { ...clean, at: Number.isInteger(kept.at) ? kept.at : 0 } : null;
  }
  const things = () => state()?.things ?? {};
  function keep(id, clean) {
    const before = JSON.stringify(read()[uuid(id)]?.things ?? {});
    read()[uuid(id)] = { ...clean, at: now() };
    write();
    if (JSON.stringify(clean.things) !== before) onChange();
    const st = state();
    emit('reforge:update', st);
    return st;
  }
  async function refresh() {
    const a = who();
    const clean = cleanState(await call('GET', '/reforge'));
    if (!clean) throw new Error('Przekuwanie jest teraz niedostępne – spróbuj za chwilę.');
    return keep(a.id, clean);
  }
  /**
   * Pays for the extras in `buy` and sets the values in `set` (null switches one off) → { forge, styles, hammers, state, season? { xp, level, up } }.
   * style: the number of the style it is about, 'new' for another one (left out: the one that is worn, else a new one) – worn from then on. The
   * website's refusals (not enough młotki, not one's own for good, a word that may not be used) are thrown as they are.
   */
  async function apply(key, { buy = [], set = {}, style = null } = {}) {
    const a = who();
    const kind = kindOf(key);
    if (!kind) throw new Error('Tego nie da się przekuć.');
    const may = FORGE.extrasOf(kind);
    const wants = [...new Set(Array.isArray(buy) ? buy : [])].filter((k) => may.includes(k));
    const values = {};
    for (const k of may) {
      if (!set || typeof set !== 'object' || !Object.hasOwn(set, k)) continue;
      const check = CHECK[k] ?? FORGE.hex;
      const v = set[k] === null || set[k] === '' ? null : (check(set[k]) ?? undefined);
      if (v === undefined) throw new Error(/^text/.test(k) ? 'Napis: od 1 do 12 znaków – litery (też polskie), cyfry, spacja i znaki - _ !' : k === 'name' ? 'Imię: od 1 do 16 znaków – litery (też polskie), cyfry, spacja i znaki - _ !' : 'Wybierz kolor albo wzór z listy.');
      values[k] = v;
    }
    // where the words stand and their colour: go with them, cost nothing
    for (const [k, place] of FORGE.WORDS) if (may.includes(k) && set && typeof set === 'object' && Object.hasOwn(set, place)) values[place] = FORGE.at(set[place]);
    if (may.includes('text') && set && typeof set === 'object' && Object.hasOwn(set, 'ink')) values.ink = FORGE.hex(set.ink);
    // the colour of a pet's name, too
    if (may.includes('name') && set && typeof set === 'object' && Object.hasOwn(set, 'tint')) values.tint = FORGE.hex(set.tint);
    const res = await call('POST', '/reforge', { key, ...((style === 'new' || Number.isInteger(style)) && { style }), buy: wants, set: values });
    const { forge, styles, st } = took(a.id, key, kind, res);
    if (wants.length) await Promise.resolve(onPaid(res?.hammers)).catch(() => null);
    const season = cleanGain(res?.season); // (XP in the season for the młotki)
    return { forge, styles, hammers: Number.isInteger(res?.hammers) ? res.hammers : null, state: st, ...(season && { season }) };
  }
  /** The website's answer about one thing goes into what is kept → { forge, styles, st (everything) }. */
  function took(id, key, kind, res) {
    const forge = FORGE.clean(res?.forge, kind); // (null: the original – nothing is on the thing now)
    if (!forge && !Array.isArray(res?.forge?.has)) throw new Error('Kuźnia odpowiedziała inaczej, niż powinna – spróbuj za chwilę.');
    const styles = cleanStylesOf(res?.styles, kind);
    const was = state() ?? { on: true, prices: { ...PRICES }, things: {}, styles: {}, locked: [] };
    const { [key]: _, ...others } = was.styles;
    const { [key]: __, ...things } = was.things;
    return { forge, styles, st: keep(id, { on: was.on, prices: was.prices, maxStyles: was.maxStyles, locked: was.locked, things: { ...things, ...(forge && { [key]: forge }) }, styles: { ...others, ...(styles && { [key]: styles }) } }) };
  }
  /** Another style of a thing is worn, or the original (0) – costs nothing. → { forge, styles, state } */
  async function wearStyle(key, id) {
    const a = who();
    const kind = kindOf(key);
    if (!kind || !Number.isInteger(id) || id < 0) throw new Error('Nie ma takiego stylu – odśwież stronę.');
    const { forge, styles, st } = took(a.id, key, kind, await call('POST', '/reforge', { key, wear: id }));
    return { forge, styles, state: st };
  }

  /** „Kod projektu” (the website's forgecodes.js): this design under a short code → { code }. */
  async function share(design) {
    who();
    const res = await call('POST', '/forge', { design });
    const code = String(res?.code ?? '');
    if (!CODE.test(code)) throw new Error('Kuźnia odpowiedziała inaczej, niż powinna – spróbuj za chwilę.');
    return { code };
  }
  /** What stands under a code → { code, design { kind, … } } – every part checked again here. */
  async function find(typed) {
    who();
    const text = String(typed ?? '').trim().slice(0, 40);
    if (!text) throw new Error('Wpisz kod projektu.');
    const res = await call('GET', `/forge?code=${encodeURIComponent(text)}`);
    const d = res?.design && typeof res.design === 'object' ? res.design : {};
    const design = FORGE.clean({ ...d, has: FORGE.EXTRAS.filter((k) => d[k]) });
    if (!design || !FORGE.KINDS.includes(d.kind) || !CODE.test(String(res.code))) throw new Error('Nie ma takiego kodu projektu – sprawdź pisownię.');
    const { has, ...rest } = design;
    return { code: res.code, design: { kind: d.kind, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v)) } };
  }

  return { state, things, refresh, apply, wearStyle, share, find, worn: (worn) => wornForge(things(), worn) };
}

module.exports = { createReforge, cleanState, cleanThings, cleanStyles, wornForge, kindOf, PRICES };
