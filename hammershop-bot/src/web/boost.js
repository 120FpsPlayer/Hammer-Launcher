'use strict';

/**
 * Hammer Boost (the app in hammer-boost/) – who may use it (the owner, 31 December: „menu, w którym musisz kupić dostęp … 1 miesiąc,
 * 1 rok i subskrypcja co miesiąc … albo dostajesz kod ode mnie … każdy, kto dołącza, dostaje 3 dni darmowe”). This file holds
 * the rules, src/web/boostpay.js the app's requests and Stripe, src/web/boostadmin.js the panel.
 *
 * There are no accounts: ACCESS BELONGS TO A CODE (HB-XXXX-XXXX-XXXX) and a code works on computers. A computer is named by
 * `device`, 64 hex characters the app makes from Windows' own id with SHA-256 – nobody can guess one, the name of a computer or of
 * its user is never sent. Buying makes a code and puts it on the buyer's computer by itself; after a new Windows or on a laptop
 * the same code is typed in again.
 *
 *   key (store.boost().keys[<code>]):
 *     kind 'bought' – paid: { until (ms), devices { <device>: { at, seen } }, orders [..], sub: { …Stripe's, see src/web/offers.js } | null, carry }
 *     kind 'gift'   – the owner's code. For one person (people 1) it works like a bought one: `days` run from the first time
 *                     it is typed in, on at most MAX_DEVICES computers. For more people every computer has its own `days` from the
 *                     moment it typed the code: uses { <device>: { at, until, seen } }. days 0 = forever.
 *     both: { code, createdAt, by, note, off (nobody new gets in), blocked (nobody at all) }
 *   a new computer: devices[<device>] = { at, seen, trialAt, trialUntil } – TRIAL days once, for good: a reinstalled app gets nothing new.
 *
 * What is paid is added to what the computer still has (the free days, a gift, the month before), so buying early loses nothing.
 */

const crypto = require('node:crypto');
const store = require('./store');
const offers = require('./offers');
const codes = require('./codes');

const DAY_MS = 86_400_000;
const MAX_DEVICES = 2; // a computer and a laptop
const IDLE_MS = 14 * DAY_MS; // a computer not seen for so long gives its place up when a new one needs it
const GRACE_MS = 3 * DAY_MS; // a subscription's month and this much more – Stripe tries a card again for days
const MAX_KEYS = 20_000;
const MAX_PEOPLE = 100_000;
const MAX_DAYS = 3650;
const MAX_PRICE = 100_000; // 1000,00
const CREDITED_KEEP = 20_000;
/** days: never less than a calendar month / year has. every: Stripe takes it again by itself. */
const PLANS = Object.freeze([
  { id: 'month', name: '1 miesiąc', days: 31, price: 1499, every: null },
  { id: 'sub', name: 'Subskrypcja', days: 0, price: 999, every: 'month' },
  { id: 'year', name: '1 rok', days: 366, price: 7999, every: null },
]);
const DEFAULTS = Object.freeze({ on: true, trialDays: 3 });

const problem = (status, message) => Object.assign(new Error(message), { status });
const data = (create = false) => {
  const d = store.boost(create);
  if (create) for (const k of ['keys', 'devices', 'credited']) d[k] ??= {};
  return d;
};
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : null);
const isDevice = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

// ───────────── Settings and prices ─────────────
function settings() {
  const s = data().settings ?? {};
  return { on: s.on ?? DEFAULTS.on, trialDays: s.trialDays ?? DEFAULTS.trialDays, prices: Object.fromEntries(PLANS.map((p) => [p.id, s.prices?.[p.id] ?? p.price])) };
}
const planOf = (id) => {
  const plan = PLANS.find((p) => p.id === id);
  return plan ? { ...plan, price: settings().prices[plan.id] } : null;
};
/** fields: { on?, trialDays?, prices? { month?, sub?, year? } (grosze) } */
function setSettings(fields = {}, currency = 'pln') {
  const now = settings();
  const next = { on: fields.on === undefined ? now.on : fields.on === true, trialDays: now.trialDays, prices: { ...now.prices } };
  if (fields.trialDays !== undefined) {
    const n = Number(fields.trialDays);
    if (!Number.isInteger(n) || n < 0 || n > 30) throw problem(400, 'Darmowe dni: od 0 (bez próby) do 30.');
    next.trialDays = n;
  }
  const least = Math.max(100, codes.minimum(currency));
  for (const p of PLANS) {
    if (fields.prices?.[p.id] === undefined) continue;
    const n = Number(fields.prices[p.id]);
    if (!Number.isInteger(n) || n < least || n > MAX_PRICE) throw problem(400, `Cena „${p.name}”: od ${codes.money(least, currency)} do ${codes.money(MAX_PRICE, currency)}.`);
    next.prices[p.id] = n;
  }
  data(true).settings = next;
  store.saveBoost();
  return settings();
}
/** The three ways as the app shows them. */
function plansJson(currency = 'pln') {
  const month = planOf('month').price;
  return PLANS.map(({ id }) => {
    const p = planOf(id);
    const perMonth = id === 'year' ? Math.round(p.price / 12) : p.price;
    const less = Math.floor((1 - perMonth / month) * 100);
    return { id, name: p.name, price: p.price, text: codes.money(p.price, currency), every: p.every, days: p.days, perMonth: codes.money(perMonth, currency), less: id !== 'month' && less > 0 ? less : 0 };
  });
}

// ───────────── Codes ─────────────
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0 O 1 I L – they are read out loud and typed from a screen
const part = () => Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
function newCode() {
  for (;;) {
    const code = `HB-${part()}-${part()}-${part()}`;
    if (!own(data().keys, code)) return code;
  }
}
/** „ hb 7k2m-9qxr abcd ” → „HB-7K2M-9QXR-ABCD”; the owner's own words stay as they are. */
function normalize(raw) {
  const text = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  const bare = text.replace(/[\s-]+/g, '');
  if (/^HB[0-9A-Z]{12}$/.test(bare)) return `HB-${bare.slice(2, 6)}-${bare.slice(6, 10)}-${bare.slice(10)}`;
  return text.replace(/ /g, '');
}
const OWN_CODE = /^[A-Z0-9][A-Z0-9_-]{3,23}$/;
const keyOf = (code) => own(data().keys, normalize(code));
const allKeys = () => Object.values(data().keys ?? {}).sort((a, b) => b.createdAt - a.createdAt);

/** Does one code work like a bought one: its time is one for all its (at most two) computers? */
const personal = (key) => key.kind === 'bought' || key.people === 1;
const subLive = (key) => Boolean(key?.sub && offers.live(key.sub));

function dayText(days) {
  return days === 0 ? 'na zawsze' : days === 1 ? '1 dzień' : `${days} dni`;
}
/**
 * The owner's code: { code? (4–24 letters, digits, „-”, „_”; none: a random one), days (0 = forever), people, expiresAt? (until when it can be
 * typed in), note? } → key
 */
function addGift(fields = {}, by = null, now = Date.now()) {
  if (Object.keys(data().keys ?? {}).length >= MAX_KEYS) throw problem(409, 'Jest już za dużo kodów – usuń stare.');
  const days = Number(fields.days);
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) throw problem(400, `Ile dni: od 1 do ${MAX_DAYS} albo „na zawsze”.`);
  const people = Number(fields.people ?? 1);
  if (!Number.isInteger(people) || people < 1 || people > MAX_PEOPLE) throw problem(400, `Ile osób: od 1 do ${MAX_PEOPLE}.`);
  const expiresAt = cleanEnd(fields.expiresAt, now);
  let code = newCode();
  if (String(fields.code ?? '').trim()) {
    code = normalize(fields.code);
    if (!OWN_CODE.test(code)) throw problem(400, 'Własny kod: od 4 do 24 znaków – litery bez polskich ogonków, cyfry, „-” i „_”.');
    if (own(data().keys, code)) throw problem(409, `Kod ${code} już jest – wymyśl inny.`);
    if (codes.taken?.(code)) throw problem(409, `Kod ${code} działa już w Hammer Launcherze – wymyśl inny, żeby się nie myliły.`);
  }
  const key = { code, kind: 'gift', createdAt: now, by, note: note(fields.note), days, people, expiresAt, ...(people === 1 ? { until: null, devices: {} } : { uses: {} }) };
  data(true).keys[code] = key;
  store.saveBoost();
  return key;
}
const note = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80);
function cleanEnd(v, now = Date.now()) {
  if (v === undefined || v === null || v === '') return null;
  const at = Number(v);
  if (!Number.isFinite(at) || at <= now) throw problem(400, 'Koniec kodu musi być w przyszłości.');
  return Math.round(at);
}

// ───────────── What a computer has ─────────────
/** When this code's time ends on this computer (ms, 0 = never), null: the code is not on it (or does not work any more). */
function untilOn(key, device) {
  if (key.blocked) return null;
  if (!personal(key)) return own(key.uses, device)?.until ?? null;
  return own(key.devices, device) ? key.until ?? null : null;
}
const longer = (a, b) => b === null ? a : a === null ? b : a === 0 || b === 0 ? 0 : Math.max(a, b);
const runs = (until, now) => until === 0 || (until !== null && until > now);

/**
 * → { state: 'new' (never tried) | 'trial' | 'active' | 'over', until (ms, 0 forever, null), key (the code that gives the most, also
 * one that ended), trialUntil }
 */
function accessOf(device, now = Date.now()) {
  const known = own(data().devices, device);
  let best = null;
  let until = null;
  for (const key of Object.values(data().keys ?? {})) {
    const u = untilOn(key, device);
    if (u === null) continue;
    if (!best || longer(until, u) === u) [best, until] = [key, u];
  }
  const trialUntil = known?.trialUntil ?? null;
  if (runs(until, now)) return { state: 'active', until, key: best, trialUntil };
  if (runs(trialUntil, now)) return { state: 'trial', until: trialUntil, key: best, trialUntil };
  return { state: best || known?.trialAt ? 'over' : 'new', until: longer(until, trialUntil), key: best, trialUntil };
}
/** The end everything new is added to: what this computer has now, or this moment. (0: forever) */
function startFrom(device, now) {
  const a = accessOf(device, now);
  return runs(a.until, now) ? a.until : now;
}
function touch(device, now = Date.now(), version = null) {
  const d = data(true);
  const known = (d.devices[device] ??= { at: now, seen: now });
  if (now - (known.seen ?? 0) > 3_600_000 || (version && known.v !== version)) {
    known.seen = now;
    if (version) known.v = version;
    for (const key of Object.values(d.keys)) {
      const place = own(key.devices, device) ?? own(key.uses, device);
      if (place) place.seen = now;
    }
    store.saveBoostLater();
  }
  return known;
}

/** The free days: once per computer. startedAt: when the app began them by itself because the website could not be reached. */
function startTrial(device, { startedAt = null, now = Date.now() } = {}) {
  const days = settings().trialDays;
  const known = touch(device, now);
  if (known.trialAt) return accessOf(device, now);
  if (!days) throw problem(409, 'Darmowa próba jest teraz wyłączona – wybierz plan albo wpisz kod.');
  if (accessOf(device, now).state === 'active') return accessOf(device, now);
  const from = Number.isFinite(startedAt) && startedAt < now && startedAt > now - 60 * DAY_MS ? Math.round(startedAt) : now;
  known.trialAt = from;
  known.trialUntil = from + days * DAY_MS;
  store.saveBoost();
  return accessOf(device, now);
}

/** A place for one more computer on a personal code – the one not seen for longest gives its place up after two weeks. */
function takePlace(key, device, now) {
  if (own(key.devices, device)) return;
  const list = Object.entries(key.devices);
  if (list.length >= MAX_DEVICES) {
    const [old, place] = list.sort((a, b) => (a[1].seen ?? a[1].at) - (b[1].seen ?? b[1].at))[0];
    if (now - (place.seen ?? place.at) < IDLE_MS) throw problem(409, `Ten kod działa już na ${MAX_DEVICES} komputerach. Na jednym z nich otwórz Hammer Boost → Ustawienia → „Odłącz ten komputer” i spróbuj ponownie.`);
    delete key.devices[old];
  }
  key.devices[device] = { at: now, seen: now };
}

/** A code of another part of Hammer typed in here: where it belongs. */
function elsewhere(code) {
  if (/^HP1\./i.test(code)) return 'To kod do Hammer+. Wpisz go w Hammer Launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.';
  if (/^(HG|KU|HUD)-/.test(code) || codes.taken?.(code)) return 'Ten kod działa w Hammer Launcherze, nie w Hammer Boost.';
  return null;
}
/** A code typed in on a computer → its access afterwards. */
function redeem(device, raw, now = Date.now()) {
  const text = String(raw ?? '').trim();
  if (!text) throw problem(400, 'Wpisz kod.');
  const code = normalize(text);
  const key = keyOf(code);
  if (!key) throw problem(404, elsewhere(/^hp1\./i.test(text) ? text : code) ?? 'Nie ma takiego kodu. Sprawdź, czy przepisałeś go bez błędu.');
  if (key.blocked) throw problem(410, 'Ten kod został wyłączony.');
  const has = untilOn(key, device);
  if (has !== null) {
    if (runs(has, now)) return { ...accessOf(device, now), key, already: true };
    throw problem(410, key.kind === 'bought' ? 'Czas z tego kodu już się skończył – kup kolejny miesiąc albo rok, dopiszemy go do tego samego kodu.' : 'Ten kod był już na tym komputerze i jego czas się skończył.');
  }
  // (a code already in use can go on a second computer also after its last day to be typed in)
  const started = personal(key) && key.until !== null && key.until !== undefined;
  if (!started && key.off) throw problem(410, 'Ten kod jest już wyłączony.');
  if (!started && key.expiresAt && key.expiresAt <= now) throw problem(410, 'Termin na wpisanie tego kodu już minął.');
  touch(device, now);
  if (personal(key)) {
    if (started && !runs(key.until, now)) throw problem(410, key.kind === 'bought' ? 'Czas z tego kodu już się skończył. Kup kolejny miesiąc albo rok na tym komputerze.' : 'Czas z tego kodu już się skończył.');
    const from = started ? null : startFrom(device, now);
    takePlace(key, device, now);
    if (!started) key.until = key.days === 0 || from === 0 ? 0 : from + key.days * DAY_MS;
  } else {
    if (Object.keys(key.uses).length >= key.people) throw problem(410, 'Ten kod wykorzystało już tyle osób, ile mogło.');
    const from = startFrom(device, now);
    key.uses[device] = { at: now, seen: now, until: key.days === 0 || from === 0 ? 0 : from + key.days * DAY_MS };
  }
  store.saveBoost();
  return { ...accessOf(device, now), key };
}
/** „Odłącz ten komputer”: its place on the personal codes is free again. */
function leave(device) {
  let left = 0;
  for (const key of Object.values(data().keys ?? {})) {
    if (personal(key) && own(key.devices, device)) {
      delete key.devices[device];
      left += 1;
    }
  }
  if (left) store.saveBoost();
  return left;
}

// ───────────── Paid ─────────────
const wasCredited = (id) => Boolean(own(data().credited, id));
function markCredited(id, now) {
  const c = data(true).credited;
  c[id] = now;
  const ids = Object.keys(c);
  for (const old of ids.slice(0, Math.max(0, ids.length - CREDITED_KEEP))) delete c[old];
}
/** The computer's own bought code (the newest one), or a new one with this computer on it. */
function boughtKey(device, now) {
  const mine = allKeys().find((k) => k.kind === 'bought' && !k.blocked && own(k.devices, device));
  if (mine) return mine;
  const key = { code: newCode(), kind: 'bought', createdAt: now, by: null, note: '', until: null, devices: { [device]: { at: now, seen: now } }, orders: [], sub: null, carry: 0 };
  data(true).keys[key.code] = key;
  return key;
}
/** A paid month or year → the code it is on (once per order). */
function creditOrder(order, now = Date.now()) {
  const b = order?.boost;
  const id = `order:${order?.id}`;
  if (order?.kind !== 'boost' || order.status !== 'paid' || b?.monthly || !isDevice(b?.device) || wasCredited(id)) return null;
  const days = planOf(b.plan)?.days || 31;
  const from = startFrom(b.device, now);
  const key = boughtKey(b.device, now);
  key.until = from === 0 ? 0 : Math.max(from, key.until ?? 0) + days * DAY_MS;
  if (subLive(key)) key.carry = (key.carry ?? 0) + days * DAY_MS; // (its next month is counted beside this)
  key.orders.push(order.id);
  key.plan = b.plan;
  touch(b.device, now);
  markCredited(id, now);
  store.saveBoost();
  return { key, days };
}
/** A subscription's first payment: the record its months are written on. */
function startSub(subId, order, now = Date.now()) {
  const known = subKey(subId);
  if (known) return known;
  const b = order.boost;
  const from = startFrom(b.device, now);
  const key = boughtKey(b.device, now);
  // what the computer still has stays its own: every month's end is moved by it
  key.carry = from === 0 ? 0 : Math.max(from, key.until ?? 0) - now;
  if (key.carry < 0) key.carry = 0;
  key.sub = { id: subId, order: order.id, amount: order.amount, currency: order.currency, status: 'active', cancelAt: false, periodEnd: 0, payments: 0, paid: 0, startedAt: now, endedAt: null, checkedAt: 0 };
  key.orders.push(order.id);
  key.plan = 'sub';
  touch(b.device, now);
  store.saveBoost();
  return key;
}
const subKey = (subId) => (subId ? allKeys().find((k) => k.sub?.id === subId) ?? null : null);
/** One paid month of a subscription (once per invoice). */
function creditInvoice(key, inv, now = Date.now()) {
  const sub = key?.sub;
  const id = `inv:${inv?.id}`;
  if (!sub || !inv?.id || inv.status !== 'paid' || wasCredited(id)) return null;
  const end = offers.invoicePeriodEnd(inv) || Math.max(sub.periodEnd || 0, now) + 31 * DAY_MS;
  const first = !sub.payments;
  sub.periodEnd = Math.max(sub.periodEnd || 0, end);
  sub.payments = (sub.payments ?? 0) + 1;
  sub.paid = (sub.paid ?? 0) + (Number(inv.amount_paid) || 0);
  sub.lastPaidAt = now;
  if (key.until !== 0) key.until = Math.max(key.until ?? 0, sub.periodEnd + GRACE_MS + (key.carry ?? 0));
  markCredited(id, now);
  store.saveBoost();
  return { first };
}

// ───────────── What the app and the panel are told ─────────────
const kindOf = (key) => (key.kind === 'gift' ? 'gift' : key.sub && (subLive(key) || key.plan === 'sub') ? 'sub' : key.plan ?? 'month');
function accessJson(device, { currency = 'pln', ready = false, now = Date.now() } = {}) {
  const a = accessOf(device, now);
  const s = settings();
  const key = a.key;
  return {
    now, state: a.state, until: a.until,
    kind: a.state === 'trial' ? 'trial' : key ? kindOf(key) : null,
    trial: { days: s.trialDays, used: Boolean(own(data().devices, device)?.trialAt), until: a.trialUntil },
    code: key?.code ?? null,
    ...(key && personal(key) && { devices: Object.keys(key.devices).length, maxDevices: MAX_DEVICES }),
    sub: key?.sub ? { state: offers.subState(key.sub, now), periodEnd: key.sub.periodEnd || null, text: codes.money(key.sub.amount, key.sub.currency) } : null,
    plans: ready && s.on ? plansJson(currency) : [], ready: ready && s.on,
  };
}
const short = (device) => device.slice(0, 6);
function row(key, now = Date.now()) {
  const places = Object.entries(personal(key) ? key.devices : key.uses);
  const running = personal(key) ? runs(key.until ?? null, now) : places.filter(([, u]) => runs(u.until, now)).length > 0;
  return {
    code: key.code, kind: key.kind, plan: key.kind === 'bought' ? kindOf(key) : null, createdAt: key.createdAt, note: key.note ?? '', days: key.days ?? null, people: key.people ?? null, expiresAt: key.expiresAt ?? null,
    until: personal(key) ? key.until ?? null : null, used: places.length, running: !key.blocked && running, off: Boolean(key.off), blocked: Boolean(key.blocked),
    late: Boolean(key.expiresAt && key.expiresAt <= now), seen: Math.max(0, ...places.map(([, u]) => u.seen ?? u.at)) || null,
    computers: places.slice(-6).map(([id, u]) => ({ id: short(id), at: u.at, seen: u.seen ?? null, until: u.until ?? null })),
    sub: key.sub ? { state: offers.subState(key.sub, now), periodEnd: key.sub.periodEnd || null, payments: key.sub.payments ?? 0, text: codes.money(key.sub.amount, key.sub.currency), paid: codes.money(key.sub.paid ?? 0, key.sub.currency) } : null,
    orders: key.orders?.slice(-3) ?? [],
  };
}
/** The numbers on the panel. */
function stats(now = Date.now()) {
  const n = { trial: 0, bought: 0, sub: 0, gift: 0, over: 0 };
  const seen = new Set([...Object.keys(data().devices ?? {})]);
  for (const device of seen) {
    const a = accessOf(device, now);
    if (a.state === 'trial') n.trial += 1;
    else if (a.state === 'over') n.over += 1;
    else if (a.state === 'active') n[a.key.kind === 'gift' ? 'gift' : subLive(a.key) ? 'sub' : 'bought'] += 1;
  }
  return { ...n, computers: seen.size, today: Object.values(data().devices ?? {}).filter((d) => now - (d.seen ?? 0) < DAY_MS).length };
}

/** The owner changes a code: { note?, off?, blocked?, people?, expiresAt?, addDays?, forever?, freePlaces? } */
function edit(code, fields = {}, now = Date.now()) {
  const key = keyOf(code);
  if (!key) throw problem(404, 'Nie ma już takiego kodu – odśwież stronę.');
  if (fields.note !== undefined) key.note = note(fields.note);
  if (fields.off !== undefined) key.off = fields.off === true;
  if (fields.blocked !== undefined) key.blocked = fields.blocked === true;
  if (fields.expiresAt !== undefined && key.kind === 'gift') key.expiresAt = cleanEnd(fields.expiresAt, now);
  if (fields.people !== undefined && key.kind === 'gift' && !personal(key)) {
    const n = Number(fields.people);
    if (!Number.isInteger(n) || n < 2 || n > MAX_PEOPLE) throw problem(400, `Ile osób: od 2 do ${MAX_PEOPLE}.`);
    key.people = n;
  }
  if (fields.addDays !== undefined || fields.forever === true) {
    if (!personal(key)) throw problem(400, 'Dni można dopisać tylko do kodu jednej osoby.');
    const n = Number(fields.addDays);
    if (fields.forever !== true && (!Number.isInteger(n) || n < 1 || n > MAX_DAYS)) throw problem(400, `Ile dni dopisać: od 1 do ${MAX_DAYS}.`);
    if (key.until === null || key.until === undefined) key.days = fields.forever === true ? 0 : key.days === 0 ? 0 : key.days + n; // (nobody typed it in yet)
    else {
      if (key.until !== 0) key.until = fields.forever === true ? 0 : Math.max(key.until, now) + n * DAY_MS;
      if (subLive(key) && n) key.carry = (key.carry ?? 0) + n * DAY_MS;
    }
  }
  if (fields.freePlaces === true && personal(key)) key.devices = {};
  store.saveBoost();
  return key;
}
function remove(code) {
  const key = keyOf(code);
  if (!key) throw problem(404, 'Nie ma już takiego kodu – odśwież stronę.');
  if (key.kind === 'bought') throw problem(409, 'Kupionego kodu nie da się usunąć – możesz go zablokować.');
  delete data(true).keys[key.code];
  store.saveBoost();
  return key;
}

module.exports = {
  PLANS, DEFAULTS, MAX_DEVICES, IDLE_MS, GRACE_MS, DAY_MS, MAX_DAYS, MAX_PEOPLE, MAX_PRICE,
  isDevice, settings, setSettings, planOf, plansJson, normalize, keyOf, allKeys, personal, subLive, dayText, addGift, edit, remove,
  accessOf, accessJson, touch, startTrial, redeem, leave, creditOrder, startSub, subKey, creditInvoice, wasCredited, row, stats,
};
