'use strict';

/**
 * What a Discord giveaway can give by itself (Hammer Launcher's server) – the panel's „Giveawaye na Discordzie”,
 * /giveaway start and Hammer AI pick from it; src/features/giveaways.js keeps the choice on the giveaway and
 * src/features/ai/prizes.js hands it out when a winner names a Minecraft account.
 *
 *   gw.rewards = { all: [part], places: [[part], …] }
 *     all     – what every winner gets; with places: what the winners after the last listed place get („Pozostali”)
 *     places  – optional: places[0] for the 1st place, places[1] for the 2nd… (at most MAX_PLACES, never more places
 *               than winners)
 *   part = { type: 'hammers', amount }   młotki 🔨 into the wallet of the account (shop.prize)
 *        | { type: 'plus', days }        Hammer+ for that many days, 0 = forever (a code for the account – hammerplus)
 *        | { type: 'thing', key, name }  a look, owned for good as if bought (shop.prizeThing): a thing of the
 *                                        launcher's „Sklep” ('<kind>/<id>' – every kind shop.FOR_SALE has) or an item
 *                                        on a code ('item/<id>' – capes from a picture, skins, OG pieces…); name: as it
 *                                        was called when the giveaway started
 *   gw.place = { <winner id>: place (1, 2, …) } – written when the winner is drawn; a reroll fills the places of those
 *              it replaced first (src/features/giveaways.js → seat)
 *
 * The list to pick from is built from the shop's catalogue and the items on a code each time it is asked for, so a new
 * kind in the shop – or a new item made in „Kody” – is there by itself. Looks only, never an advantage in the game.
 */

const fs = require('node:fs');
const path = require('node:path');
const { UserError, plural, truncate } = require('../lib/utils');

const MAX_PLACES = 10;
const MAX_PARTS = 5; // prizes in one set (one place, or everyone)
const MAX_HAMMERS = 100_000; // = giveaways.MAX_HAMMERS = shop.MAX_PRIZE (a test keeps them equal)
const MAX_PLUS_DAYS = 3650; // = hammerplus.MAX_DAYS
const MEDALS = ['🥇', '🥈', '🥉'];
/** The picker's icon per kind – a kind the shop adds later gets the gift. */
const ICONS = { cape: '🧣', wings: '🦋', halo: '😇', hat: '🎩', pet: '🐾', trail: '✨', emote: '💃', sky: '🌌', sword: '🗡️', pickaxe: '⛏️', bow: '🏹', shield: '🛡️', axe: '🪓', trident: '🔱', rod: '🎣', elytra: '🪂', boat: '⛵', horse: '🐎', title: '🏷️', entrance: '⚡', walk: '🚶', pose: '🧍', spray: '🎨', shirt: '👕', pants: '👖', shoes: '👟', hands: '🧤', neck: '📿', face: '🕶️', back: '🎒', aura: '🔮', item: '🎁' };
// the item skins are sold under the shop's one kind „itemSkin” – their groups here are named by the slot they dress
const ITEM_SKIN_NAMES = { sword: 'Skórka miecza', pickaxe: 'Skórka kilofa', bow: 'Skórka łuku', shield: 'Skórka tarczy', axe: 'Skórka siekiery', trident: 'Skórka trójzębu', rod: 'Skórka wędki' };
const ITEM_ICONS = { cape: '🖼️', skin: '👕', cosmetic: '🎁', emote: '💃' };
const ITEM_GROUP = 'Przedmioty na kod';

const limited = require('../web/limited');
const shopLib = () => require('../web/shop');
const codesLib = () => require('../web/codes');
const numberPl = (n) => Number(n).toLocaleString('pl-PL');
/** "na miesiąc" → "na miesiac": lowercase, no Polish letters – for matching what was typed. */
const fold = (text) =>
  String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[„”"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// ───────────── Pictures the website already has ─────────────
const PUBLIC = path.join(__dirname, '..', '..', 'web', 'public');
/**
 * The small picture of a thing: a cape as the launcher page shows it, a title's plate (tools/render-styles.py), anything
 * else from launcher/rzeczy (tools/render-things.js – the launcher's own pictures). null: none (Kreator peleryny).
 */
const pictures = new Map();
function sitePicture(key) {
  if (pictures.has(key)) return pictures.get(key);
  const [kind, id] = key.split('/');
  const files = [kind === 'cape' ? `cape-${id}.png` : kind === 'title' ? `styl/${id}.webp` : `rzeczy/${kind}-${id}.webp`, `rzeczy/${kind}-${id}.webp`]; // (a season's cape or title may stand with the rest)
  const file = files.find((f) => fs.existsSync(path.join(PUBLIC, 'assets', 'launcher', f)));
  const url = file ? `/assets/launcher/${file}` : null;
  pictures.set(key, url);
  return url;
}

// ───────────── The list to pick from ─────────────
const kindName = (kind) => shopLib().KINDS[kind]?.name ?? ITEM_SKIN_NAMES[kind] ?? kind;

/** A limited edition in a picker's row: { limited: { until, from?, state } } – nothing for a thing without one. */
function editionPart(key, now = Date.now()) {
  const win = shopLib().editionOf(key);
  return win ? { limited: { ...limited.publicOf(win), state: limited.stateOf(win, now) } } : {};
}
/** One thing of the catalogue as the pickers show it. */
function look(e) {
  const shop = shopLib();
  const waits = shop.waitsFor(e);
  return {
    key: e.key, group: e.kind, groupName: kindName(e.kind), icon: ICONS[e.kind] ?? '🎁', name: e.name, label: shop.labelOf(e),
    price: shop.basePrice(e) || null, picture: sitePicture(e.key), ...(e.priceKind === 'capeMoving' && { moving: true }),
    ...(!e.sale && !e.season && { earned: true }), // a title nobody sells: earned by playing – or given
    ...(e.season && { season: e.season }), // won in that season only (seasonLooks – never on these lists)
    ...(waits && { waits }), // the launcher that brings it is not published yet
    ...editionPart(e.key),
  };
}
/**
 * Everything the launcher has that can be given – what the Sklep sells, in its order, and after the titles it sells the
 * ones to earn (OG, Weteran…). Never the skies (Hammer+ gives them), the owner's own title, nor a season's things (they
 * are only won – src/web/seasons.js). The panel's „Przedmiot na kod” picks one of these.
 */
function looks() {
  const { FOR_SALE, BUILT_IN } = shopLib();
  const earned = BUILT_IN.filter((e) => e.kind === 'title' && !e.sale && !e.season);
  const at = FOR_SALE.findLastIndex((e) => e.kind === 'title') + 1 || FOR_SALE.length;
  return [...FOR_SALE.slice(0, at), ...earned, ...FOR_SALE.slice(at)].map(look);
}
/** Every season's things with their pictures, by key – only for /admin → „Sezony” and the list of what a player has. */
const seasonLooks = () => new Map(shopLib().BUILT_IN.filter((e) => e.season).map((e) => [e.key, look(e)]));
/**
 * Every look a giveaway can give, now: [{ key, group, groupName, icon, name, label, price (młotki | null), picture |
 * null, moving?, earned?, waits? (a launcher version), item?: { type, typeName, code, og, left (pieces left | null),
 * active }, limited?: { until, from?, state } }] – the catalogue first (looks), then the items on a code (newest first, as
 * „Kody” lists them). Sold-out items are left out, and so is every limited edition that is over (src/web/limited.js) –
 * unless withOver: a prize that was won already is still called by its name.
 */
function things({ now = Date.now(), withOver = false } = {}) {
  const codes = codesLib();
  const over = (key) => !withOver && limited.stateOf(shopLib().editionOf(key), now) === 'over';
  const out = looks().filter((t) => !t.limited || !over(t.key));
  for (const item of codes.items()) {
    const left = item.maxPeople != null ? Math.max(0, item.maxPeople - item.owners.length) : null;
    if (left === 0 || over(`item/${item.id}`)) continue;
    const key = codes.keyOf(item);
    out.push({
      key: `item/${item.id}`, group: 'item', groupName: ITEM_GROUP, icon: ITEM_ICONS[item.type] ?? '🎁', name: item.name, label: item.name, price: item.price ?? null,
      picture: key ? `/api/launcher/items/${key}.png` : thingOf(item) ? sitePicture(thingOf(item)) : null,
      ...(thingOf(item)?.startsWith('cape/') && shopLib().MOVING_CAPES.includes(item.ref.id) && { moving: true }),
      item: { type: item.type, typeName: codes.kindName(item), code: item.code, og: Boolean(item.og), left, active: item.active !== false },
      ...editionPart(`item/${item.id}`),
    });
  }
  return out;
}
const thingOf = (item) => codesLib().thingOf(item);
/** The groups of things() in their order: [{ id, name, icon, count }]. */
function groups(list = things()) {
  const out = new Map();
  for (const t of list) {
    if (!out.has(t.group)) out.set(t.group, { id: t.group, name: t.groupName, icon: ICONS[t.group] ?? '🎁', count: 0 });
    out.get(t.group).count += 1;
  }
  return [...out.values()];
}
/** One thing by its key, as it is now – null when it is gone (or sold out). */
const findThing = (key, list = things()) => list.find((t) => t.key === String(key ?? '')) ?? null;

/** The Hammer+ plans sold on the website – quick choices for a Hammer+ prize: [{ id, name, days }]. */
function plans() {
  try {
    return require('../web/store').plusPlans().filter((p) => Number.isInteger(p.days) && p.days >= 0 && p.days <= MAX_PLUS_DAYS).map((p) => ({ id: p.id, name: p.name, days: p.days }));
  } catch {
    return [];
  }
}

/**
 * Everything the panel's prize picker needs (src/web/admin.js GET giveaways → prizes): the things grouped by kind, the
 * Hammer+ plans, and the limits. Built now, so a thing added to the Sklep or „Kody” is on the list at once.
 */
function options() {
  const list = things();
  return {
    things: list,
    groups: groups(list),
    plans: plans(),
    limits: { places: MAX_PLACES, parts: MAX_PARTS, hammers: MAX_HAMMERS, plusDays: MAX_PLUS_DAYS },
  };
}

// ───────────── Labels ─────────────
const plusText = (days) => (days === 0 ? 'Hammer+ na zawsze' : `Hammer+ ${days} ${plural(days, 'dzień', 'dni', 'dni')}`);
const hammersWords = (n) => `${numberPl(n)} ${plural(n, 'młotek', 'młotki', 'młotków')}`;
/** "1 000 🔨" / "Hammer+ 30 dni" / "Peleryna: Złota" – one prize as the cards show it. */
function partLabel(part) {
  if (part.type === 'hammers') return `${numberPl(part.amount)} 🔨`;
  if (part.type === 'plus') return plusText(part.days);
  return part.name;
}
/** The same in words ("1 000 młotków") – for the giveaway's name and the logs' sentences. */
const partWords = (part) => (part.type === 'hammers' ? hammersWords(part.amount) : partLabel(part));
/** The key one prize of a win is handed out under: 'hammers', 'plus' or the thing's own key. */
const partKey = (part) => (part.type === 'thing' ? part.key : part.type);
const ORDER = { plus: 0, hammers: 1, thing: 2 };
const sorted = (set) => [...set].sort((a, b) => ORDER[a.type] - ORDER[b.type]);

/** What the winner in `place` (1, 2, …) gets: that place's own set, else everyone's. */
function forPlace(rewards, place) {
  if (!rewards) return [];
  const own = Number.isInteger(place) && place >= 1 ? rewards.places?.[place - 1] : null;
  return own?.length ? own : rewards.all ?? [];
}
const allParts = (rewards) => (rewards ? [...(rewards.all ?? []), ...(rewards.places ?? []).flat()] : []);
const hasAny = (rewards) => allParts(rewards).length > 0;
/** Młotki anywhere (the shop's money – the panel asks once more before they are promised). */
const paysHammers = (rewards) => allParts(rewards).some((p) => p.type === 'hammers');
/** Does any part need the wallets (młotki, a look)? Hammer+ does not. */
const needsShop = (parts) => parts.some((p) => p.type !== 'plus');
/** Is this set nothing but Hammer+? It gives a member who has Hammer+ forever nothing (src/features/giveaways.js). */
const onlyPlus = (parts) => parts.length > 0 && parts.every((p) => p.type === 'plus');
/** Is every prize, whichever place, młotki? Then the button keeps its old name „Odbierz młotki”. */
const onlyHammers = (rewards) => hasAny(rewards) && allParts(rewards).every((p) => p.type === 'hammers');

/**
 * The lines of who gets what: [{ place (null = everyone / the rest), label, parts }]. „Pozostali” only when some
 * winners are left after the listed places.
 */
function lines(rewards, winners = 1) {
  if (!rewards) return [];
  const places = rewards.places ?? [];
  const out = places.map((set, i) => ({ place: i + 1, label: `${i + 1}. miejsce`, parts: set }));
  if (rewards.all?.length && (!places.length || places.length < winners)) {
    out.push({ place: null, label: places.length ? 'Pozostali' : winners > 1 ? 'Każdy zwycięzca' : 'Zwycięzca', parts: rewards.all });
  }
  return out;
}
const medal = (place) => (place ? MEDALS[place - 1] ?? '🏅' : '🎁');
/** The lines for a Discord card (Polish, 🔨 – the caller makes it the server's coin): „🥇 **1. miejsce:** …”. */
function discordLines(rewards, winners = 1) {
  const text = lines(rewards, winners).map((l) => truncate(`${medal(l.place)} **${l.label}${l.place ? '' : l.label === 'Pozostali' ? '' : ' dostaje'}:** ${l.parts.map(partLabel).join(' · ')}`, 300));
  // (10 places of 5 prizes would not fit beside the description on one card – what does not fit is cut)
  let used = 0;
  const out = [];
  for (const l of text) {
    if (used + l.length > 1800) {
      out.push('…');
      break;
    }
    used += l.length + 1;
    out.push(l);
  }
  return out;
}
/** One plain line for the logs and Hammer AI: "1. miejsce: Hammer+ na zawsze + 5000 🔨; Pozostali: Peleryna: Złota". */
const summary = (rewards, winners = 1) => lines(rewards, winners).map((l) => `${l.label}: ${l.parts.map(partLabel).join(' + ')}`).join('; ');
/** The giveaway's name when nobody typed one: "Hammer+ 30 dni + 1000 młotków + Peleryna: Złota". */
function nameOf(rewards) {
  if (!hasAny(rewards)) return '';
  const first = rewards.places?.[0]?.length ? rewards.places[0] : rewards.all;
  const words = first.map(partWords).join(' + ');
  return truncate(rewards.places?.length ? `${words} i więcej` : words, 120);
}
/** The most młotki all winners together can get (each place its own, the rest everyone's). */
function hammersTotal(rewards, winners = 1) {
  const of = (set) => set.find((p) => p.type === 'hammers')?.amount ?? 0;
  const places = rewards?.places ?? [];
  let sum = 0;
  for (let i = 0; i < winners; i += 1) sum += of(i < places.length ? places[i] : rewards?.all ?? []);
  return sum;
}

// ───────────── Checking what the panel, the command or Hammer AI sent ─────────────
const whole = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN);

function cleanPart(raw, where, list) {
  const type = raw?.type;
  if (type === 'hammers') {
    const amount = whole(raw.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_HAMMERS) throw new UserError(`${where}: młotki – liczba całkowita od 1 do ${numberPl(MAX_HAMMERS)}.`);
    return { type, amount };
  }
  if (type === 'plus') {
    const days = whole(raw.days);
    if (!Number.isInteger(days) || days < 0 || days > MAX_PLUS_DAYS) throw new UserError(`${where}: Hammer+ – od 0 (na zawsze) do ${MAX_PLUS_DAYS} dni.`);
    return { type, days };
  }
  if (type === 'thing') {
    const found = findThing(raw.key, list);
    const gone = found ? null : limited.refusal(shopLib().editionOf(String(raw.key ?? '')), truncate(raw.name || raw.key || '?', 60));
    if (gone) throw new UserError(`${where}: ${gone}`);
    if (!found) throw new UserError(`${where}: „${truncate(raw.name || raw.key || '?', 60)}” – tego nie ma już w Sklepie ani w „Kodach” (albo wszystkie sztuki są rozdane). Odśwież listę nagród.`);
    return { type, key: found.key, name: truncate(found.label, 60) };
  }
  throw new UserError(`${where}: nieznany rodzaj nagrody – wybierz młotki, Hammer+ albo rzecz z listy.`);
}
function cleanSet(raw, where, list = things(), max = MAX_PARTS) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new UserError(`${where}: lista nagród jest nieczytelna – wybierz je jeszcze raz.`);
  if (raw.length > max) throw new UserError(`${where}: najwyżej ${max} nagród naraz.`);
  const seen = new Set();
  const out = [];
  for (const one of raw) {
    const part = cleanPart(one, where, list);
    const key = partKey(part);
    if (seen.has(key)) {
      throw new UserError(part.type === 'hammers' ? `${where}: młotki są dwa razy – wpisz jedną liczbę.` : part.type === 'plus' ? `${where}: Hammer+ jest dwa razy – zostaw jeden.` : `${where}: „${part.name}” jest dwa razy.`);
    }
    seen.add(key);
    out.push(part);
  }
  return sorted(out);
}

/**
 * Is this part a limited thing nobody could get at that moment any more? at: when the winner won – a prize won in time is
 * still theirs (shop.prizeThing).
 */
const overAt = (part, at) => part.type === 'thing' && limited.stateOf(shopLib().editionOf(part.key), at) === 'over';
/** Every limited thing among the parts must still run at `at` (ms), when `what` („giveaway losuje zwycięzców”) – else a UserError. */
function checkEnds(parts, at, what) {
  if (!Number.isFinite(at)) return;
  for (const p of parts) {
    if (p.type !== 'thing') continue;
    const win = shopLib().editionOf(p.key);
    if (win?.until && win.until < at) throw new UserError(`„${p.name}” to edycja limitowana do ${limited.moment(win.until)}, a ${what} później (${limited.moment(at)}) – ustaw wcześniejszy koniec albo wybierz inną nagrodę.`);
  }
}

/**
 * What the panel, /giveaway or Hammer AI sent ({ all, places }) → the rewards a giveaway keeps, or null (no prize the
 * bot hands out – a giveaway as before: the name says what it is and the team gives it). Throws a UserError with the
 * Polish sentence when something does not add up. winners: how many can win. at: when they are drawn (ms) – a limited
 * edition that ends before that cannot be a prize (nobody could win it in time).
 */
function clean(spec, { winners = 1, at = null } = {}) {
  if (spec == null || spec === '') return null;
  if (typeof spec !== 'object' || Array.isArray(spec)) throw new UserError('Nagrody są nieczytelne – wybierz je jeszcze raz.');
  const list = things();
  const placesIn = spec.places == null ? [] : spec.places;
  if (!Array.isArray(placesIn)) throw new UserError('Nagrody dla miejsc są nieczytelne – wybierz je jeszcze raz.');
  if (placesIn.length > MAX_PLACES) throw new UserError(`Własne nagrody może mieć najwyżej ${MAX_PLACES} miejsc – kolejne dostają nagrodę „Pozostali”.`);
  if (placesIn.length > winners) throw new UserError(`Nagrody są dla ${placesIn.length} miejsc, a zwycięzców ${winners === 1 ? 'jest 1' : `ma być ${winners}`} – zwiększ liczbę zwycięzców albo usuń miejsca.`);
  const places = placesIn.map((set, i) => cleanSet(set, `${i + 1}. miejsce`, list));
  places.forEach((set, i) => {
    if (!set.length) throw new UserError(`${i + 1}. miejsce nie ma nagrody – wybierz coś albo usuń to miejsce.`);
  });
  const all = cleanSet(spec.all, places.length ? 'Pozostali' : 'Nagroda', list);
  if (!places.length && !all.length) return null;
  if (places.length && places.length < winners && !all.length) {
    throw new UserError(`Zwycięzcy od ${places.length + 1}. miejsca nie dostaliby niczego – dodaj nagrodę „Pozostali” albo zmniejsz liczbę zwycięzców do ${places.length}.`);
  }
  const rewards = { all, places };
  checkEnds(allParts(rewards), at, 'giveaway losuje zwycięzców');
  // A numbered item has only so many pieces: enough for every winner who would get it?
  const need = new Map();
  for (let i = 0; i < winners; i += 1) for (const p of forPlace(rewards, i + 1)) if (p.type === 'thing' && p.key.startsWith('item/')) need.set(p.key, (need.get(p.key) ?? 0) + 1);
  for (const [key, n] of need) {
    const left = findThing(key, list)?.item?.left;
    if (left != null && left < n) throw new UserError(`„${findThing(key, list).label}”: zostało ${left} ${plural(left, 'sztuka', 'sztuki', 'sztuk')}, a dostać ${n === 1 ? 'ma go 1 zwycięzca' : `mają go ${n} ${plural(n, 'zwycięzca', 'zwycięzców', 'zwycięzców')}`}. Zmniejsz liczbę zwycięzców albo wybierz inną nagrodę.`);
  }
  return rewards;
}

// ───────────── Prizes by name (Hammer AI, /giveaway) ─────────────
/**
 * One prize as typed: "1000 młotków", "mlotki:1000", "Hammer+ 30 dni", "plus:0", "Hammer+ na zawsze", a Hammer+ plan's
 * name, a thing's key ("cape/gold", "item/…"), an item's code, or a thing's name ("Peleryna: Złota", "złota peleryna",
 * "Anielskie skrzydła"). → { part } | { error (Polish), candidates: [label] }
 */
function resolve(text, list = things()) {
  const raw = String(text ?? '').trim();
  const q = fold(raw);
  if (!q) return { error: 'Pusta nagroda.', candidates: [] };
  const coins = /^(?:mlotki|mlotkow|mlotek|hammers?)\s*[:=]?\s*(\d[\d  .]*)$/.exec(q) ?? /^(\d[\d  .]*)\s*(?:mlotk\w*|mlotek|🔨|hammers?)$/u.exec(q);
  if (coins) return { part: { type: 'hammers', amount: Number(coins[1].replace(/[  .]/g, '')) } };
  const plusWord = /^(?:hammer ?\+|hammer ?plus|hammerplus|plus|h\+)\s*[:=]?\s*/;
  if (plusWord.test(q)) {
    const rest = q.replace(plusWord, '').trim();
    if (!rest || /^(?:na )?(?:zawsze|stale|forever|lifetime)$/.test(rest) || rest === '0') return { part: { type: 'plus', days: 0 } };
    const days = /^(?:na )?(\d{1,4})\s*(d|dni|dzien|dnia|days?|tydz\w*|tyg\w*|weeks?|mies\w*|months?|rok|lat\w*|lata|years?)?$/.exec(rest);
    if (days) {
      const unit = days[2] ?? 'd';
      const times = /^(tydz|tyg|week)/.test(unit) ? 7 : /^(mies|month)/.test(unit) ? 30 : /^(rok|lat|year)/.test(unit) ? 365 : 1;
      return { part: { type: 'plus', days: Number(days[1]) * times } };
    }
    const plan = plans().find((p) => fold(p.name) === rest || fold(p.id) === rest || fold(p.name).replace(plusWord, '') === rest);
    if (plan) return { part: { type: 'plus', days: plan.days } };
    return { error: `Nie wiem, na ile dni ma być Hammer+ („${truncate(raw, 40)}”) – podaj liczbę dni albo „na zawsze”.`, candidates: plans().map((p) => `${p.name} (${p.days ? `${p.days} dni` : 'na zawsze'})`) };
  }
  const plan = plans().find((p) => fold(p.name) === q);
  if (plan) return { part: { type: 'plus', days: plan.days } };
  const byKey = list.find((t) => t.key.toLowerCase() === q) ?? list.find((t) => t.item && fold(t.item.code) === q);
  if (byKey) return { part: { type: 'thing', key: byKey.key, name: byKey.label } };
  const words = (s) => fold(s).replace(/[:,.()–-]/g, ' ').split(' ').filter(Boolean).sort().join(' ');
  const wanted = words(raw);
  const exact = list.filter((t) => words(t.label) === wanted || words(`${t.name} ${t.groupName}`) === wanted || fold(t.name) === q);
  if (exact.length === 1) return { part: { type: 'thing', key: exact[0].key, name: exact[0].label } };
  const loose = exact.length ? exact : list.filter((t) => wanted.split(' ').every((w) => words(`${t.label} ${t.groupName}`).includes(w)));
  if (loose.length === 1) return { part: { type: 'thing', key: loose[0].key, name: loose[0].label } };
  if (loose.length > 1) return { error: `„${truncate(raw, 40)}” pasuje do kilku rzeczy – podaj dokładniej (albo klucz).`, candidates: loose.slice(0, 12).map((t) => `${t.label} (${t.key})`) };
  return { error: `Nie znam nagrody „${truncate(raw, 40)}” – nie ma jej w Sklepie ani w „Kodach”.`, candidates: [] };
}
/**
 * The suggestions of /giveaway start nagroda-bota (Discord shows at most 25, each name and value ≤ 100 characters):
 * młotki (only for whoever may give them) and Hammer+ for a number typed, a few ready ones for an empty field, then the
 * things whose name, kind, key or code has every word typed. The value is what resolve() reads back.
 */
function suggest(query, { hammers = false, limit = 25 } = {}) {
  const q = fold(String(query ?? '').trim());
  const out = [];
  const coins = (n) => ({ name: `🔨 ${hammersWords(n)} (dla każdego zwycięzcy)`, value: `mlotki:${n}` });
  const plus = (d) => ({ name: `💎 ${plusText(d)}`, value: `plus:${d}` });
  const number = /^\d{1,6}$/.test(q) ? Number(q) : null;
  if (number !== null) {
    if (hammers && number >= 1 && number <= MAX_HAMMERS) out.push(coins(number));
    if (number <= MAX_PLUS_DAYS) out.push(plus(number));
  } else {
    if (!q || /^(h|ha|ham|hamm|hamme|hammer|hammer ?\+?|plus|h\+)/.test(q)) {
      const days = [...new Set([...plans().map((p) => p.days), 7, 30, 90, 365, 0])].sort((a, b) => (a || 1e9) - (b || 1e9));
      out.push(...days.map(plus));
    }
    if (hammers && (!q || /^(m|ml|mlo|mlot)/.test(q))) out.push(...[1000, 2500, 5000].map(coins));
  }
  const words = q.split(/\s+/).filter(Boolean);
  for (const t of things()) {
    if (out.length >= limit) break;
    const hay = fold([t.label, t.groupName, t.key, t.item?.code, t.item?.og ? 'og' : ''].join(' '));
    if (number !== null || !words.every((w) => hay.includes(w))) continue;
    const extra = t.item ? [t.item.typeName, t.item.og ? 'OG' : null, t.item.left !== null ? `zostało ${t.item.left}` : null, t.limited ? 'limitowane' : null].filter(Boolean).join(' · ') : t.price ? `${numberPl(t.price)} 🔨 w Sklepie` : '';
    out.push({ name: truncate(`${t.icon} ${t.label}${extra ? ` · ${extra}` : ''}`, 100), value: t.key });
  }
  return out.slice(0, limit);
}

/** "Hammer+ 30 dni + 1000 młotków, Peleryna: Złota" → { parts } | { error, candidates }. Separators: „,” „;” „ + ”. */
function resolveList(text, list = things()) {
  const pieces = String(text ?? '').split(/\s*(?:[,;\n]|\s\+\s)\s*/).map((s) => s.trim()).filter(Boolean);
  const parts = [];
  for (const piece of pieces) {
    const r = resolve(piece, list);
    if (r.error) return r;
    parts.push(r.part);
  }
  return { parts };
}
/**
 * Prizes per place as typed: "1: Hammer+ na zawsze + 5000 młotków; 2: Skrzydła: Anielskie; 3. miejsce: 1000 młotków"
 * → { places: [[part]…] } | { error, candidates }. The places must go 1, 2, 3… without a gap.
 */
function resolvePlaces(text, list = things()) {
  const chunks = String(text ?? '').split(/\s*[;\n]\s*/).map((s) => s.trim()).filter(Boolean);
  const found = new Map();
  for (const chunk of chunks) {
    const m = /^(\d{1,2})\s*(?:\.|\))?\s*(?:miejsce)?\s*[:=–-]\s*(.+)$/i.exec(chunk);
    if (!m) return { error: `Nie rozumiem „${truncate(chunk, 50)}” – pisz „1: nagroda + nagroda; 2: nagroda”.`, candidates: [] };
    const r = resolveList(m[2], list);
    if (r.error) return r;
    found.set(Number(m[1]), r.parts);
  }
  const places = [];
  for (let i = 1; i <= found.size; i += 1) {
    if (!found.has(i)) return { error: `Brakuje ${i}. miejsca – miejsca idą po kolei: 1, 2, 3…`, candidates: [] };
    places.push(found.get(i));
  }
  return { places };
}

module.exports = {
  MAX_PLACES, MAX_PARTS, MAX_HAMMERS, MAX_PLUS_DAYS, ICONS, ITEM_GROUP,
  looks, seasonLooks, sitePicture, things, groups, findThing, plans, kindName, options,
  partLabel, partWords, partKey, plusText, forPlace, allParts, hasAny, paysHammers, needsShop, onlyHammers, onlyPlus,
  lines, discordLines, summary, nameOf, hammersTotal, medal,
  clean, cleanSet, checkEnds, overAt, resolve, resolveList, resolvePlaces, suggest, fold,
};
