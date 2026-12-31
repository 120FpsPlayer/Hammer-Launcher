'use strict';

/**
 * Przedmioty na kod („Mam kod” on the Skórka page) – things the owner makes in the website's admin panel or in Hammer AI
 * and hands out with a code: a cape from a picture, a skin, a Hammer+ cosmetic or emote – and, from 2.0.1, what the
 * player bought with młotki in „Sklep” (hammers.js; `shop: true`, also a trail or a sky). The shop knows who holds what
 * (the account proves who it is with its own Minecraft sign-in – shopapi.codeItems); the launcher keeps the last answer
 * per account in <launcher folder>/items/owned.json, so a game started without a connection still gets what the player
 * owns, and the pictures of capes and skins as <key>.png next to it:
 *
 *   owned.json = { "<mc uuid without dashes>": { at, items: [item], titles?: [title] }, "_plus": { at, set, percent } }
 *   item       = { id, name, description, type: cape | skin | cosmetic | emote | sky, og, plusOnly, total?, n, until, at,
 *                  cape?: "item/<key>", picture?: "/api/launcher/items/<key>.png", variant?, slot?, ref?, emote?, sky?,
 *                  shop?: true, earned?: true, season?: n, limited?: { until, from? } }
 *   title      = { id, how, have, need, done } – how far the account is with the titles over the nickname nobody sells
 *                (hammershop-bot/src/web/titles.js); an earned one also comes as an item (`earned: true`)
 *
 * limited: a limited edition (hammershop-bot/src/web/limited.js) – it can be got only until then; the account has it for
 * good all the same (at: since when). until: when the account stops holding it (ms; null / 0 = for good). An item past its until is left out at once, also
 * without asking the shop again. What Hammer Client gets („unlocked” in hammerclient-launcher.json) is worked out from
 * the items here, like the shop does it (hammershop-bot/src/web/codes.js → unlocked).
 *
 * A gift code („Kod-prezent”, hammershop-bot/src/web/giftcodes.js – a giveaway or contest prize, or one the owner made)
 * is entered in the same field and gives młotki, Hammer+ and looks at once; the answer then also carries `gift` (see
 * cleanGift), which redeem passes on checked. Older launchers simply ignore it.
 *
 * Presents („Daj teraz” in the website's panel – hammershop-bot/src/web/drops.js): what the team gave this account without
 * any code. The answer lists them as `gifts` [{ id, text (the owner's words), at, …like a gift }]; each is shown once
 * (presents / presentSeen – the ids seen are kept under "_seen" for each account). `notify` { title, text }: a note in the
 * corner of the screen goes with it, once (giftnotice.js; presentNoted, "_noted"); `window: false`: the note alone.
 * The same answer says what an active Hammer+ gives for free now (`plusSet` – the owner's switches „W Hammer+”) and what
 * it takes off the rest of the Sklep (`plusPercent`); both are kept under "_plus" for every account (plusset.js has
 * the default for a launcher that never had an answer).
 */

const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_PLUS_SET, LISTS, WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS, cleanPlusSet, cleanPlusPercent } = require('./plusset');

const TYPES = ['cape', 'skin', 'cosmetic', 'emote', 'sky'];
const SLOTS = ['cape', 'wings', 'halo', 'hat', 'pet', 'trail', ...ITEM_SKIN_SLOTS, ...STYLE_SLOTS, 'spray', ...WARDROBE_SLOTS, ...TRAVEL_SLOTS];
const ITEM_CAPE = /^item\/([0-9a-f]{10})([0-9a-f]{6})$/;
const ID = /^[a-z0-9_-]{1,32}$/;
const MAX_ITEMS = 1000; // far above what the Sklep sells (369 things) and an account can get with codes – nothing bought may ever fall off

/** Is this an item cape id – "item/" and the 16 hex digits of its key (the item's id, then its picture's)? */
const isItemCape = (id) => typeof id === 'string' && ITEM_CAPE.test(id);
/** The item an item cape belongs to (its first 10 hex digits) – a new picture keeps the item, so a worn cape stays worn. */
const itemOfCape = (id) => (isItemCape(id) ? id.match(ITEM_CAPE)[1] : null);
const uuid = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();

/** One item from the shop's answer, checked field by field – null when it is not usable. */
function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || !/^[0-9a-f]{10}$/.test(raw.id ?? '') || !TYPES.includes(raw.type)) return null;
  const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  const item = {
    id: raw.id, name: text(raw.name, 40) || 'Przedmiot z kodu', description: text(raw.description, 200), type: raw.type,
    og: raw.og === true, plusOnly: raw.plusOnly === true, n: int(raw.n), until: int(raw.until) || null, at: int(raw.at),
    ...(int(raw.total) && { total: int(raw.total) }),
    ...(raw.shop === true && { shop: true }), // bought with młotki in „Sklep”
    ...(raw.earned === true && { earned: true }), // a title the account earned by itself
    ...(int(raw.season) && raw.season < 10_000 && { season: raw.season }), // won in that season („Sezon” – season.js), or its „OG” bought later
  };
  const end = int(raw.limited?.until);
  if (end) item.limited = { until: end, ...(int(raw.limited.from) && { from: int(raw.limited.from) }) }; // a limited edition
  const key = (raw.picture ?? '').match(/^\/api\/launcher\/items\/([0-9a-f]{16})\.png$/)?.[1];
  if (item.type === 'cape') {
    if (!isItemCape(raw.cape) || !key || raw.cape !== `item/${key}` || !raw.cape.startsWith(`item/${raw.id}`)) return null;
    Object.assign(item, { cape: raw.cape, picture: raw.picture });
  }
  if (item.type === 'skin') {
    if (!key) return null;
    Object.assign(item, { picture: raw.picture, variant: raw.variant === 'slim' ? 'slim' : 'classic' });
  }
  if (item.type === 'cosmetic') {
    if (!SLOTS.includes(raw.slot) || !ID.test(raw.ref ?? '')) return null;
    Object.assign(item, { slot: raw.slot, ref: raw.ref });
  }
  if (item.type === 'emote') {
    if (!ID.test(raw.emote ?? '')) return null;
    item.emote = raw.emote;
  }
  if (item.type === 'sky') {
    if (!ID.test(raw.sky ?? '')) return null;
    item.sky = raw.sky;
  }
  return item;
}

/** The titles to earn, from the shop's answer: [{ id, how, have, need, done }] – null when an older website says nothing about them. */
function cleanTitles(raw) {
  if (!Array.isArray(raw)) return null;
  const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), 1e6) : 0);
  return raw.slice(0, 40).flatMap((t) => {
    if (!t || typeof t !== 'object' || !ID.test(t.id ?? '')) return [];
    const need = Math.max(1, n(t.need));
    const have = Math.min(need, n(t.have));
    return [{ id: t.id, how: typeof t.how === 'string' ? t.how.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) : '', have, need, done: t.done === true }];
  });
}

/**
 * What a gift code gave, from the shop's answer, checked field by field – null when there is no such part:
 *   { code, name, already, hammers: { amount, balance } | null, plus: { days (0 = forever), until (unix s; 0 = forever),
 *     had (the account had Hammer+ forever already), code? (the Hammer+ code to store – services.js takes it and does
 *     not pass it to the window) } | null, things: [{ key, kind, id, name, had, n? }], failed: [{ name, reason }] }
 */
function cleanGift(raw, { codeless = false } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const int = (v, max = Number.MAX_SAFE_INTEGER) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
  const code = text(raw.code, 24).toUpperCase();
  if (!codeless && !/^[A-Z0-9_-]{4,24}$/.test(code)) return null;
  const coins = raw.hammers && typeof raw.hammers === 'object' && int(raw.hammers.amount, 1e7) ? { amount: raw.hammers.amount, balance: int(raw.hammers.balance) } : null;
  const p = raw.plus && typeof raw.plus === 'object' ? raw.plus : null;
  const plus = p && int(p.days, 3650) !== null
    ? { days: p.days, until: int(p.until) ?? 0, had: p.had === true, ...(typeof p.code === 'string' && p.code.length <= 2000 && /^HP1\.[A-Za-z0-9._-]+$/.test(p.code) && { code: p.code }) }
    : null;
  const things = (Array.isArray(raw.things) ? raw.things : []).slice(0, 24).map((t) => {
    if (!t || typeof t !== 'object' || typeof t.key !== 'string' || !/^[a-z]{2,16}\/[a-z0-9_-]{1,40}$/.test(t.key)) return null;
    const [kind, id] = t.key.split('/');
    return { key: t.key, kind, id, name: text(t.name, 60) || id, had: t.had === true, ...(int(t.n) && { n: t.n }) };
  }).filter(Boolean);
  const failed = (Array.isArray(raw.failed) ? raw.failed : []).slice(0, 24).map((f) => (f && typeof f === 'object' && text(f.name, 60) ? { name: text(f.name, 60), reason: text(f.reason, 200) } : null)).filter(Boolean);
  return { code, name: text(raw.name, 60) || 'Kod-prezent', already: raw.already === true, hammers: coins, plus, things, failed };
}

/** The presents of an account, from the shop's answer: cleanGift's shape and { id, text, at, from? { mc, name } (a friend), notify? { title, text }, window? (false) } – what cannot be read is left out. */
function cleanPresents(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 12).flatMap((p) => {
    const gift = /^[a-z0-9]{6,20}$/.test(p?.id ?? '') ? cleanGift({ ...p, code: '' }, { codeless: true }) : null;
    if (!gift || !(gift.hammers || gift.plus || gift.things.some((t) => !t.had))) return [];
    const words = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
    const notify = p.notify && typeof p.notify === 'object' ? { title: words(p.notify.title, 60), text: words(p.notify.text, 160) } : null;
    // („Prezent dla znajomego”: who bought it – without it the present is from the team)
    const from = /^[0-9a-f]{32}$/.test(p.from?.mc ?? '') && /^\w{1,16}$/.test(p.from.name ?? '') ? { mc: p.from.mc, name: p.from.name } : null;
    return [{ ...gift, id: p.id, text: words(p.text, 200), at: Number.isInteger(p.at) && p.at > 0 ? p.at : null, ...(from && { from }), ...(notify && { notify }), ...(notify && p.window === false && { window: false }) }];
  });
}

/**
 * What Hammer Client may use without Hammer+: { capes, wings, … } (plusset.js LISTS) –
 * ids, every list without repeats (trail, skies and the item skins: bought in „Sklep” or on a code; Hammer Client 2.9
 * reads skies and the item skins).
 */
function unlockedOf(items) {
  const out = Object.fromEntries(LISTS.map((list) => [list, []]));
  for (const item of items) {
    if (item.type === 'cape') out.capes.push(item.cape);
    if (item.type === 'cosmetic') (item.slot === 'cape' ? out.capes : out[item.slot]).push(item.ref);
    if (item.type === 'emote') out.emotes.push(item.emote);
    if (item.type === 'sky') out.skies.push(item.sky);
  }
  for (const k of Object.keys(out)) out[k] = [...new Set(out[k])];
  return out;
}

/**
 * dir: <launcher folder>/items. shop: shopapi (codeItems, itemPicture). auth(): the selected account's Minecraft sign-in
 * { accessToken, id } (accounts.launchAuth). account(): the selected account { id } – without a sign-in. onChange(mc): the
 * website's answer holds something else than the one kept (a title, a thing, Hammer+'s set) – what is worn may look another way now.
 */
function createCodeItems({ dir, shop, auth, account, now = () => Date.now(), onChange = () => {}, onPlusTaken = () => {} }) {
  const file = path.join(dir, 'owned.json');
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
      // the next answer of the shop writes it again – nothing depends on this copy but a start without a connection
    }
  }
  const pictureFile = (picture) => {
    const key = String(picture ?? '').match(/\/([0-9a-f]{16})\.png$/)?.[1];
    return key ? path.join(dir, `${key}.png`) : null;
  };

  /** The items an account holds now – the stored answer without what has run out since. */
  function held(mc = account()?.id) {
    const entry = read()[uuid(mc)];
    if (!entry || !Array.isArray(entry.items)) return [];
    const t = now();
    return entry.items.map(cleanItem).filter((i) => i && (!i.until || i.until > t));
  }

  /** Remembers the shop's answer for an account and fetches the pictures it does not have yet. */
  async function keep(mc, answer) {
    const items = (Array.isArray(answer?.items) ? answer.items : []).slice(0, MAX_ITEMS).map(cleanItem).filter(Boolean);
    const titles = cleanTitles(answer?.titles);
    const gifts = cleanPresents(answer?.gifts);
    const wearable = () => JSON.stringify([held(mc).map((i) => [i.type, i.slot ?? null, i.ref ?? i.cape ?? i.emote ?? i.sky ?? null, i.picture ?? null, i.until ?? null]), plusSet()]);
    const before = wearable();
    read()[uuid(mc)] = { at: now(), items, ...(titles && { titles }), ...(gifts.length && { gifts }) };
    const set = cleanPlusSet(answer?.plusSet); // (an older website says nothing: the last set stays)
    if (set) read()._plus = { at: now(), set, percent: cleanPlusPercent(answer.plusPercent) };
    write();
    await Promise.all(
      items
        .filter((i) => i.picture)
        .map(async (i) => {
          const target = pictureFile(i.picture);
          if (!target || fs.existsSync(target)) return;
          const bytes = await shop.itemPicture(i.picture);
          if (!bytes) return;
          try {
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(target, bytes);
          } catch {
            // shown without its picture – the game fetches it on its own
          }
        }),
    );
    if (wearable() !== before) onChange(uuid(mc));
    if (Number.isSafeInteger(answer?.plusTaken) && answer.plusTaken > 0) onPlusTaken(uuid(mc), answer.plusTaken);
    return items;
  }

  async function signIn() {
    const who = await Promise.resolve().then(() => auth());
    if (!who?.accessToken || !who?.id) throw new Error('Zaloguj się kontem Microsoft, żeby wpisać kod.');
    return who;
  }

  /** Asks the shop what the selected account holds: { items, unlocked } – the stored copy when the shop does not answer. */
  async function refresh() {
    const who = await signIn();
    try {
      await keep(who.id, await shop.codeItems(who.accessToken));
    } catch (err) {
      if (!err?.offline) throw err;
    }
    return state(who.id);
  }

  /**
   * „Mam kod”: redeems a code for the selected account → { item, already, items, unlocked, gift? (a gift code – see
   * cleanGift) }. The shop's refusals come with its own Polish text (no such code, used up, only for Hammer+ …).
   * from 'shop': the Sklep's own „Mam kod” – only codes for młotki or Hammer+ (shopapi.codeItems).
   */
  async function redeem(code, { from = null } = {}) {
    const clean = String(code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{4,24}$/.test(clean)) throw new Error('Wpisz kod – 4 do 24 znaków: litery, cyfry, „-” albo „_”.');
    const who = await signIn();
    let answer;
    try {
      answer = await shop.codeItems(who.accessToken, clean, { from: from === 'shop' ? 'shop' : null });
    } catch (err) {
      if (err?.offline) throw new Error('Serwer Hammer Launcher jest teraz niedostępny – spróbuj za chwilę.', { cause: err });
      throw err;
    }
    await keep(who.id, answer);
    const item = cleanItem(answer.item);
    const gift = cleanGift(answer.gift);
    return { item: item ? decorate(item) : null, already: answer.already === true, ...state(who.id), ...(gift && { gift }) };
  }

  /** The picture of a cape or a skin on a code as a data URL – null when it is not here (yet). */
  function pictureUrl(item) {
    const target = pictureFile(item?.picture);
    try {
      return target && fs.existsSync(target) ? `data:image/png;base64,${fs.readFileSync(target).toString('base64')}` : null;
    } catch {
      return null;
    }
  }
  /** The PNG bytes of a skin on a code – fetched now when it is not stored. */
  async function pictureBytes(item) {
    const target = pictureFile(item?.picture);
    if (target && fs.existsSync(target)) return fs.readFileSync(target);
    const bytes = await shop.itemPicture(item?.picture);
    if (!bytes) throw new Error('Nie udało się pobrać obrazka – sprawdź internet i spróbuj ponownie.');
    return bytes;
  }
  const decorate = (item) => ({ ...item, ...(item.picture && { image: pictureUrl(item) }) });

  /** What an active Hammer+ gives for free now – the website's last word, else the default (plusset.js). */
  function plusSet() {
    return cleanPlusSet(read()._plus?.set) ?? structuredClone(DEFAULT_PLUS_SET);
  }
  /** What Hammer+ takes off the rest of the Sklep (percent). */
  const plusPercent = () => cleanPlusPercent(read()._plus?.percent);

  /** Everything the Skórka page shows: { items (with `image` – a data URL), unlocked, plusSet, plusPercent, titles (to earn) }. */
  function state(mc = account()?.id) {
    const items = held(mc);
    return { items: items.map(decorate), unlocked: unlockedOf(items), plusSet: plusSet(), plusPercent: plusPercent(), titles: cleanTitles(read()[uuid(mc)]?.titles) ?? [] };
  }

  const marked = (list, mc) => (Array.isArray(read()[list]?.[uuid(mc)]) ? read()[list][uuid(mc)] : []);
  const seenOf = (mc) => marked('_seen', mc);
  /** The presents this account has not been shown yet, the oldest first; noted: the note on the screen has told of it already. */
  function presents(mc = account()?.id) {
    const seen = seenOf(mc);
    return cleanPresents(read()[uuid(mc)]?.gifts).filter((p) => !seen.includes(p.id)).map((p) => (p.notify && marked('_noted', mc).includes(p.id) ? { ...p, noted: true } : p)).reverse();
  }
  /** Shown: never again on this computer. */
  const presentSeen = (id, mc = account()?.id) => mark('_seen', id, mc);
  /** Told with a note on the screen: no second note. */
  const presentNoted = (id, mc = account()?.id) => mark('_noted', id, mc);
  function mark(list, id, mc) {
    const key = uuid(mc);
    if (!key || !/^[a-z0-9]{6,20}$/.test(id ?? '') || marked(list, mc).includes(id)) return;
    read()[list] = { ...(read()[list] ?? {}), [key]: [...marked(list, mc), id].slice(-40) };
    write();
  }

  /** The item cape the account holds for this cape id now – matched by the item, so an older picture still counts. */
  function capeItem(id, mc = account()?.id) {
    const item = itemOfCape(id);
    return item ? (held(mc).find((i) => i.type === 'cape' && itemOfCape(i.cape) === item) ?? null) : null;
  }

  return { held, state, refresh, redeem, capeItem, presents, presentSeen, presentNoted, unlocked: (mc) => unlockedOf(held(mc)), plusSet, plusPercent, pictureBytes, pictureUrl };
}

module.exports = { createCodeItems, cleanItem, cleanTitles, cleanGift, cleanPresents, unlockedOf, isItemCape, itemOfCape };
