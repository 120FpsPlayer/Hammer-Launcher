'use strict';

/**
 * „Kody-prezenty” – one code that carries a whole prize: młotki 🔨, Hammer+ for some days or forever, any look of the
 * Sklep (src/web/shop.js – capes, wings, skies, item skins…) and items on a code (src/web/codes.js – capes from a
 * picture, skins, numbered OG pieces), in any mix. The owner makes them in /admin → „Kody” (or Hammer AI's
 * kod_prezent); a Discord giveaway with „Nagroda jako kod” and a screenshot contest make one per winner. The player types
 * the code in Hammer Launcher (Skórka → „Mam kod”, the same field as items on a code – POST /api/launcher/items/redeem)
 * and everything goes onto the Minecraft account signed in there.
 *
 * Rules:
 *   - a code works for `maxUses` different Minecraft accounts (1 by default) and each account uses it once;
 *   - every part is given once per account under its own key – gift:<gift id>:<mc>:<part> – the shop's own record of
 *     prizes (shop.prize / shop.prizeThing) and Hammer+'s `ref` (hammerplus.grantOnce) say „given” even when the bot
 *     stopped between two files, so a retried redemption never mints młotki or Hammer+ twice;
 *   - the use is written down BEFORE anything is given (the account holds its place even when a part fails), and a part
 *     that failed (Hammer+ while the bot is away from Discord, a sold-out item) is tried again when the same account
 *     enters the code again;
 *   - a look the account already owns for good is not doubled (`had`), Hammer+ forever gets nothing added;
 *   - a limited edition (src/web/limited.js) is given only while it runs: after its end the code still gives everything
 *     else and says about that one part why not; a code with nothing left to give is refused before its use is written
 *     down. A winner's code (forWinner – wonAt: when the prize was won) still gives a thing won in time, for LATE_DAYS after
 *     its end;
 *   - nothing here is ever exchanged for money, and nothing a player sends picks what the code gives.
 *
 * Kept in data/web.json → codes.gifts (src/web/store.js codes – the namespace of promo codes and items on a code is
 * shared, so one code is never two things):
 *   [{ id (10 hex), code, name, note, parts [part] (src/features/giveawayrewards.js – { type: 'hammers', amount } |
 *      { type: 'plus', days } | { type: 'thing', key, name }), maxUses, expiresAt | null, active,
 *      source { kind: 'panel' | 'agent' | 'giveaway' | 'contest', key?, label? }, wonAt? (a winner's code), createdAt, createdBy,
 *      uses [{ mc, nick, at, done, parts { <part key>: { status: 'granted' | 'had' | 'failed', name, amount?, days?,
 *              until?, codeId?, n?, reason? } } }] }]
 */

const crypto = require('node:crypto');
const store = require('./store');
const shop = require('./shop');
const codes = require('./codes');
const limited = require('./limited');

const rewardsLib = () => require('../features/giveawayrewards');

const MAX_GIFTS = 5000; // over it the oldest used-up or switched-off codes go
const MAX_PARTS = 12; // a pack of looks can be bigger than a giveaway's prize
const MAX_USES = 10_000;
const MAX_DAYS = 3650; // a code's own validity
const LATE_DAYS = 7; // a winner's code: how long after the end of an edition it still gives a thing won before that end
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0 / O / 1 / I – read aloud and typed by hand
const KINDS = ['panel', 'agent', 'giveaway', 'contest', 'media'];
const SOURCE_NAMES = { panel: 'panel admina', agent: 'Hammer AI', giveaway: 'giveaway na Discordzie', contest: 'konkurs na stronie', media: 'program Media' };

const problem = (status, message) => Object.assign(new Error(message), { status });
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const date = (ms) => require('../lib/intl').dateText(ms, 'pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short' });

function all() {
  const c = store.codes(true);
  if (!Array.isArray(c.gifts)) c.gifts = [];
  return c.gifts;
}
/** Read-only: no key is added to web.json by looking. */
const list = () => (Array.isArray(store.codes().gifts) ? store.codes().gifts : []);
const byId = (id) => list().find((g) => g.id === String(id ?? '')) ?? null;
const byCode = (code) => {
  const c = codes.normalize(code);
  return c ? list().find((g) => g.code === c) ?? null : null;
};
const bySource = (key) => (key ? list().find((g) => g.source?.key === key) ?? null : null);
/** Is this a gift code? (codes.quote tells a buyer who typed one where it goes) */
const isGift = (code) => Boolean(byCode(code));
/**
 * Does the gift give młotki or Hammer+? Such a code goes in the launcher's Sklep → „Hammer+ i młotki” → „Mam kod” too
 * (the owner, 19 December: „w tym można tylko wpisać kod do Hammer+ lub na młotki”); one with looks only goes in
 * Skórka → „Mam kod”.
 */
const givesMoney = (g) => Boolean(g?.parts?.some((p) => p.type === 'hammers' || p.type === 'plus'));
/** Where in the launcher this gift code is typed – the words for a pointer. */
const placeOf = (code) => (givesMoney(byCode(code)) ? 'Sklep → „Hammer+ i młotki” → „Mam kod”' : 'Skórka → „Mam kod”');

/** A fresh code nobody has: HG-XXXX-XXXX-XXXX (60 random bits – not guessable, typed by hand without mix-ups). */
function freshCode() {
  for (;;) {
    const bytes = crypto.randomBytes(12);
    const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
    const code = `HG-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
    if (!codes.taken(code)) return code;
  }
}

/** The parts as cards and logs say them: „500 🔨 · Hammer+ 30 dni · Skrzydła: Smocze”. */
const partsLabel = (parts) => parts.map((p) => rewardsLib().partLabel(p)).join(' · ');
/** The same in words: „500 młotków, Hammer+ 30 dni, Skrzydła: Smocze”. */
const partsWords = (parts) => parts.map((p) => rewardsLib().partWords(p)).join(', ');
/** A name when nobody gave one. */
const nameOf = (parts) => line(`Prezent: ${partsWords(parts)}`, 60);

/**
 * What a code gives, checked: the giveaway's rules for each part (src/features/giveawayrewards.js), up to MAX_PARTS.
 * won: a winner's code – its prize was checked when the giveaway started, so an edition that has ended since is no error.
 */
function cleanParts(raw, { won = false } = {}) {
  const { UserError } = require('../lib/utils');
  try {
    const parts = rewardsLib().cleanSet(raw, 'Kod-prezent', rewardsLib().things({ withOver: won }), MAX_PARTS);
    if (!parts.length) throw problem(400, 'Wybierz, co daje kod: młotki, Hammer+ albo rzeczy ze Sklepu i „Kodów”.');
    return parts;
  } catch (err) {
    if (err instanceof UserError) throw problem(400, err.message);
    throw err;
  }
}

/** An item on a code with numbered pieces must have enough of them for every use. */
function checkPieces(parts, maxUses) {
  for (const p of parts) {
    const id = p.type === 'thing' ? /^item\/([0-9a-f]{10})$/.exec(p.key)?.[1] : null;
    const item = id ? codes.findItem(id) : null;
    if (!item || item.maxPeople == null) continue;
    const left = Math.max(0, item.maxPeople - item.owners.length);
    if (left < maxUses) throw problem(400, `„${item.name}”: zostało ${left} szt., a kod ma działać dla ${maxUses} ${maxUses === 1 ? 'osoby' : 'osób'}. Zmniejsz liczbę osób albo wybierz inną nagrodę.`);
  }
}

/**
 * A new gift code. body: { parts, name?, code? (own; else HG-…), maxUses? (1), days? | expiresAt? (ms), note? }.
 * kind: who makes it (KINDS); key: what it is for, when one thing may have only one code (a giveaway win, a contest
 * place) – then asking again returns the same code.
 */
function create(body, { by = null, kind = 'panel', key = null, label = null, wonAt = null, now = Date.now() } = {}) {
  const b = Object(body);
  if (key) {
    const had = bySource(key);
    if (had) return had;
  }
  const parts = cleanParts(b.parts, { won: wonAt !== null });
  const maxUses = b.maxUses === undefined || b.maxUses === null || b.maxUses === '' ? 1 : Number(b.maxUses);
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_USES) throw problem(400, `Ile osób może użyć kodu: od 1 do ${MAX_USES}.`);
  checkPieces(parts, maxUses);
  let expiresAt = null;
  if (b.expiresAt !== undefined && b.expiresAt !== null && b.expiresAt !== '') {
    expiresAt = Number(b.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now) throw problem(400, 'Data ważności musi być w przyszłości.');
    if (expiresAt > now + MAX_DAYS * 86_400_000) throw problem(400, `Kod może być ważny najwyżej ${MAX_DAYS} dni.`);
    expiresAt = Math.round(expiresAt);
  } else if (b.days !== undefined && b.days !== null && b.days !== '' && Number(b.days) !== 0) {
    const days = Number(b.days);
    if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw problem(400, `Ważność kodu: od 1 do ${MAX_DAYS} dni (puste = bez końca).`);
    expiresAt = now + days * 86_400_000;
  }
  const wanted = codes.normalize(b.code);
  if (wanted && !codes.CODE.test(wanted)) throw problem(400, 'Kod: 4–24 znaki – litery, cyfry, „-” i „_”.');
  if (wanted && codes.taken(wanted)) throw problem(409, `Kod ${wanted} już jest – wybierz inny.`);
  const gift = {
    id: crypto.randomBytes(5).toString('hex'),
    code: wanted || freshCode(),
    name: line(b.name, 60) || nameOf(parts),
    note: line(b.note, 200),
    parts,
    maxUses,
    expiresAt,
    active: true,
    source: { kind: KINDS.includes(kind) ? kind : 'panel', ...(key && { key: line(key, 160) }), ...(label && { label: line(label, 120) }) },
    ...(Number.isFinite(wonAt) && wonAt > 0 && { wonAt }),
    createdAt: now,
    createdBy: by ? String(by) : null,
    uses: [],
  };
  const gifts = all();
  gifts.unshift(gift);
  // over the limit: the oldest that cannot be used any more go first
  while (gifts.length > MAX_GIFTS) {
    const i = gifts.map((g) => !g.active || g.uses.length >= g.maxUses).lastIndexOf(true);
    if (i === -1) break;
    gifts.splice(i, 1);
  }
  store.saveCodes();
  return gift;
}

/**
 * One code per winner (a giveaway win, a contest place): the same code when asked again for the same key. wonAt: when it
 * was won – a limited edition that ran at that moment is given even when the winner types the code after its end.
 */
function forWinner({ key, parts, name, kind = 'giveaway', label = null, by = null, wonAt = null, now = Date.now() }) {
  if (!key) throw problem(400, 'Kod dla zwycięzcy potrzebuje klucza.');
  return create({ parts, name, maxUses: 1 }, { by, kind, key, label, wonAt, now });
}

/** When the right to a thing of this code arose, for shop.prizeThing: a win counts until LATE_DAYS after the thing's end. */
function wonAtOf(g, key, now) {
  const until = shop.editionOf(key)?.until;
  return g.wonAt && (!until || now < until + LATE_DAYS * 86_400_000) ? g.wonAt : null;
}
/**
 * Until when a winner's code gives its limited things (ms) – null when it has none with an end. Said beside the code, so
 * nobody keeps it in a drawer until the prize is gone.
 */
function typeBy(g) {
  const ends = g.parts.filter((p) => p.type === 'thing').map((p) => shop.editionOf(p.key)?.until).filter(Boolean).map((until) => until + (g.wonAt ? LATE_DAYS * 86_400_000 : 0));
  return ends.length ? Math.min(...ends) : null;
}
/** Why this code would give nothing at all now – every part is a limited edition that cannot be got – or null. */
function nothingLeft(g, now) {
  const why = g.parts.map((p) => (p.type === 'thing' ? limited.refusal(shop.editionOf(p.key), p.name, { now, wonAt: wonAtOf(g, p.key, now), after: 'Kod nie został zużyty.' }) : null));
  return why.every(Boolean) ? why[0] : null;
}

/** Can it be used (by an account that has not used it yet)? → null | the reason. */
function closed(g, now = Date.now()) {
  if (!g.active) return 'Ten kod już nie działa.';
  if (g.expiresAt && now > g.expiresAt) return `Ten kod działał do ${date(g.expiresAt)}.`;
  if (g.uses.length >= g.maxUses) return g.maxUses === 1 ? 'Ten kod został już wykorzystany.' : 'Ten kod został już wykorzystany przez wszystkie osoby, dla których był.';
  return null;
}

/** What a use gave, for the launcher (and the log). */
function resultOf(g, use, { already, plusCode = null, balance = null }) {
  const parts = use.parts ?? {};
  const out = { code: g.code, name: g.name, already: Boolean(already), hammers: null, plus: null, things: [], failed: [] };
  for (const p of g.parts) {
    const k = rewardsLib().partKey(p);
    const got = parts[k];
    if (!got) continue;
    if (got.status === 'failed') {
      out.failed.push({ name: got.name, reason: got.reason ?? '' });
      continue;
    }
    if (p.type === 'hammers') out.hammers = { amount: got.amount ?? p.amount, ...(balance !== null && { balance }) };
    else if (p.type === 'plus') out.plus = { days: p.days, until: got.until ?? null, had: got.status === 'had', ...(plusCode && { code: plusCode }) };
    else {
      const itemId = /^item\/([0-9a-f]{10})$/.exec(p.key)?.[1];
      const item = itemId ? codes.findItem(itemId) : null;
      const owner = item?.owners.find((o) => o.mc === use.mc) ?? null;
      const [kind, id] = itemId ? ['item', itemId] : p.key.split('/');
      out.things.push({ key: p.key, kind, id, name: got.name || p.name, had: got.status === 'had', ...(got.n && { n: got.n }), ...(item && { item: codes.publicItem(item, owner) }) });
    }
  }
  return out;
}

const busy = new Set(); // "giftId:mc" while a use is being given – no double clicks in parallel

/**
 * The launcher's „Mam kod” with a gift code → null when `code` is not a gift (the caller tries items on a code), else
 * { gift, use, result, fresh (something was given now), first (this account's first try) } – result as the launcher
 * shows it (resultOf). account: { mc, name } from the Minecraft sign-in.
 * grantPlus({ mc, nick, days, ref, now }) → hammerplus.grantOnce's answer (the bot's server) | throws.
 * Throws problem(…) with the Polish sentence when the code cannot be used.
 */
async function redeem(codeRaw, account, { grantPlus = null, now = Date.now() } = {}) {
  const g = byCode(codeRaw);
  if (!g) return null;
  const mc = String(account?.mc ?? '');
  if (!/^[0-9a-f]{32}$/.test(mc)) throw problem(401, 'Zaloguj się kontem Minecraft w launcherze, żeby wpisać kod.');
  const nick = line(account.name ?? account.nick, 16);
  let use = g.uses.find((u) => u.mc === mc);
  if (use?.done) return { gift: g, use, result: resultOf(g, use, { already: true, balance: shop.balanceOf(mc) }) };
  if (!use) {
    const why = closed(g, now) ?? nothingLeft(g, now);
    if (why) throw problem(410, why);
  }
  const lock = `${g.id}:${mc}`;
  if (busy.has(lock)) throw problem(409, 'Ten kod jest właśnie wpisywany – poczekaj chwilę.');
  busy.add(lock);
  let first = false;
  try {
    if (!use) {
      first = true;
      // The account's place first: a use limit is never passed by a part that fails, nor by two accounts at once.
      use = { mc, nick, at: now, done: false, parts: {} };
      g.uses.push(use);
      store.saveCodes();
    }
    const who = { mc, name: nick || use.nick };
    const note = `Kod-prezent ${g.code}`;
    let plusCode = null;
    let balance = null;
    let fresh = false;
    for (const p of g.parts) {
      const k = rewardsLib().partKey(p);
      const before = use.parts[k];
      if (before && before.status !== 'failed') continue;
      const key = `gift:${g.id}:${mc}:${k}`;
      const name = rewardsLib().partWords(p);
      try {
        if (p.type === 'hammers') {
          const paid = shop.prize(key, who, p.amount, { note, now });
          balance = paid.hammers;
          use.parts[k] = { status: 'granted', name, amount: paid.amount };
          fresh ||= !paid.already;
        } else if (p.type === 'thing') {
          const given = shop.prizeThing(key, who, p.key, { now, wonAt: wonAtOf(g, p.key, now) });
          use.parts[k] = { status: given.had ? 'had' : 'granted', name: given.name || p.name, ...(given.n && { n: given.n }) };
          fresh ||= !given.already;
        } else {
          if (typeof grantPlus !== 'function') throw problem(503, 'Hammer+ z tego kodu wyda bot, gdy wróci – wpisz kod jeszcze raz za kilka minut.');
          const r = await grantPlus({ mc, nick: who.name || mc, days: p.days, ref: `gift:${g.id}:${mc}`, now });
          if (!r) throw problem(503, 'Hammer+ z tego kodu wyda bot, gdy wróci – wpisz kod jeszcze raz za kilka minut.');
          if (r.had) use.parts[k] = { status: 'had', name, days: p.days, until: 0 };
          else {
            use.parts[k] = { status: 'granted', name, days: p.days, until: r.record.exp, codeId: r.record.id };
            plusCode = r.code ?? null;
            fresh ||= !r.again;
          }
        }
      } catch (err) {
        use.parts[k] = { status: 'failed', name, reason: line(err?.message ?? err, 200) };
      }
      store.saveCodes();
    }
    use.done = Object.values(use.parts).every((x) => x.status !== 'failed') && Object.keys(use.parts).length === g.parts.length;
    if (use.done) use.doneAt = now;
    store.saveCodes();
    try {
      store.flush(); // the wallet and the use on the disk at once (a stop right after still pays once)
    } catch (err) {
      console.warn('[kody-prezenty] zapis po wpisaniu kodu:', err.message);
    }
    const result = resultOf(g, use, { already: false, plusCode, balance: balance ?? (g.parts.some((p) => p.type === 'hammers') ? shop.balanceOf(mc) : null) });
    return { gift: g, use, result, fresh, first };
  } finally {
    busy.delete(lock);
  }
}

/** The log line of a use: „🎁 Kod-prezent HG-… wpisany na koncie Minecraft `nick`: 500 🔨, Hammer+ 30 dni”. */
function usedLine(g, use, result) {
  const got = [
    result.hammers && `${Number(result.hammers.amount).toLocaleString('pl-PL')} 🔨`,
    result.plus && (result.plus.had ? 'Hammer+ (miał(a) już na zawsze – nic nie dodano)' : rewardsLib().plusText(result.plus.days)),
    ...result.things.map((t) => `${t.name}${t.n ? ` #${t.n}` : ''}${t.had ? ' (już miał(a))' : ''}`),
  ].filter(Boolean);
  const failed = result.failed.length ? ` · ⚠️ nie wydano: ${result.failed.map((f) => `${f.name}${f.reason ? ` – ${f.reason}` : ''}`).join('; ')}` : '';
  const from = g.source?.label ? ` (${g.source.label})` : '';
  return `🎁 Kod-prezent \`${g.code}\`${from} wpisany na koncie Minecraft \`${use.nick || '?'}\`: ${got.join(', ') || 'nic nowego'} · użyty ${g.uses.length}/${g.maxUses}${failed}`;
}

/** State for the panel's list. */
function stateOf(g, now = Date.now()) {
  if (!g.active) return 'off';
  if (g.expiresAt && now > g.expiresAt) return 'expired';
  if (g.uses.length >= g.maxUses) return 'used';
  return 'active';
}

/** One row of the panel's list. */
/** One time the code was entered, as the panel lists it („Kto wpisał” – GET /api/admin/codes/gifts/<id>/uses). */
const useRow = (u) => ({ nick: u.nick || '?', at: u.at, done: Boolean(u.done), failed: Object.values(u.parts ?? {}).filter((x) => x.status === 'failed').map((x) => x.name) });

function row(g, now = Date.now()) {
  return {
    id: g.id, code: g.code, name: g.name, note: g.note || '', parts: g.parts.map((p) => rewardsLib().partLabel(p)), words: partsWords(g.parts),
    maxUses: g.maxUses, used: g.uses.length, expiresAt: g.expiresAt ?? null, active: g.active, state: stateOf(g, now),
    source: { kind: g.source?.kind ?? 'panel', name: SOURCE_NAMES[g.source?.kind] ?? SOURCE_NAMES.panel, label: g.source?.label ?? null },
    createdAt: g.createdAt, createdBy: g.createdBy ?? null,
    uses: g.uses.slice(-20).reverse().map(useRow),
  };
}
const rows = (now = Date.now(), limit = 300) => list().slice(0, limit).map((g) => row(g, now));

/** Switch a code off (nobody new can use it) or on again. */
function setActive(id, on) {
  const g = byId(id);
  if (!g) throw problem(404, 'Nie ma takiego kodu-prezentu.');
  g.active = Boolean(on);
  store.saveCodes();
  return g;
}

/** Delete a code nobody used yet (a used one stays in the history – switch it off instead). */
function remove(id) {
  const g = byId(id);
  if (!g) throw problem(404, 'Nie ma takiego kodu-prezentu.');
  if (g.uses.length) throw problem(409, 'Ten kod ktoś już wpisał – zostaje w historii. Możesz go wyłączyć.');
  const gifts = all();
  gifts.splice(gifts.indexOf(g), 1);
  store.saveCodes();
  return g;
}

/**
 * Was this code used, and by whom? (a giveaway's or contest's panel row) → { used, nick, at, done, code? } | null –
 * the code itself only with `code: true` (the lists every admin sees leave it out).
 */
function usedBy(id, { code = false } = {}) {
  const g = byId(id);
  if (!g) return null;
  const u = g.uses[0];
  return { used: Boolean(u), nick: u?.nick ?? null, at: u?.at ?? null, done: Boolean(u?.done), ...(code && { code: g.code }) };
}

module.exports = {
  MAX_PARTS, MAX_USES, MAX_GIFTS, MAX_DAYS, LATE_DAYS, KINDS, SOURCE_NAMES,
  list, byId, byCode, bySource, isGift, givesMoney, placeOf, typeBy, freshCode, cleanParts, create, forWinner, redeem, resultOf, usedLine, partsLabel, partsWords, row, rows, useRow, setActive, remove, usedBy, stateOf,
};
