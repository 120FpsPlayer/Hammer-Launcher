'use strict';

/**
 * #🔥 oferty-dnia on the Hammer Launcher server (the owner, 17 December: „dodaj kanał z ofertami dnia … żeby było widać,
 * co dziś jest … ładnie w embedach, z ruchomym tłem”) – what the launcher's Sklep has today:
 *
 *   • ONE live card „Dziś w Sklepie” (boardPayload): the deal of the day, the offers on sale, the packs of młotki and
 *     what Hammer+ gives in the Sklep. It is the channel's /zbuduj post (build.posts.offers) and stays its newest bot
 *     message: every Polish day (just after midnight – a bot that was off catches up a minute after its start) the old
 *     card is deleted and a fresh one posted, so the channel shows something new each day; when the shop changes in
 *     between (/admin → Sklep, Hammer+ → Oferty i subskrypcje, packs, plans) the card is edited IN PLACE within a minute.
 *   • short cards when something NEW comes to the shop – an offer goes on sale, a new pack, a new Hammer+ plan, a thing
 *     back on the shelf – or a price goes down (newsPayload). A change has to hold SETTLE_MS before it is told, so the
 *     owner editing price after price gives one card. The live card is then posted again under it. These cards are
 *     deleted after NEWS_DAYS (at most MAX_NEWS stay).
 *   • limited editions (src/web/limited.js): the live card names each with its end (a Discord timestamp), a news card says
 *     when one starts, and one „Ostatni dzień” card comes in the last 24 hours of an edition (lastDayPayload) – once per
 *     edition, and not for one that lasts less than SHORT_MS from start to end.
 *
 * The banners move (GIF – Discord animates only GIF and WebP pictures; tools/render-offer-banners.js draws them). No
 * @everyone and no role pings on these cards (the one ping of the day, 12:00 for 🛒 Ping sklep, is its own message –
 * src/features/offersping.js), no discount or creator codes, no version numbers. A message a person wrote is never
 * touched: the card is posted anew only on a new day or under the bot's own news card.
 *
 * db.guild(id).offersBoard = { board { id, day } (the live card and the Polish day it was posted for), snap (what the
 *   shop held when the last change was told – see snapshot), pending { hash, since } (a change waiting to settle),
 *   announced [offer ids told about once], limitedTold / lastTold ['<key>@<edition>' – told that it started / ends], news [{ id, at }] (the news cards still on the channel) }
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { AttachmentBuilder, ComponentType, escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { ASSETS, COLORS, ce, e, mlotki } = require('../lib/theme');
const { container, text, divider, gallery, linkBtn, row, v2, channelUrl } = require('../lib/v2');
const { currencyCode } = require('../lib/currency');

const KEY = 'offers';
const TICK_MS = 60_000;
const FIRST_TICK_MS = 45_000; // after the start-up work (src/features/layoutsync.js makes the channel on an older server)
const SETTLE_MS = 2 * 60_000;
const DAY_MS = 86_400_000;
const NEWS_DAYS = 7;
const MAX_NEWS = 10;
const MAX_OFFERS = 4; // offers on the live card – the rest „w launcherze”
const MAX_NEW_OFFERS = 3; // offers described on one news card
const MAX_LINES = 6; // lines of one list on a news card
const MAX_ANNOUNCED = 200;
const MAX_LIMITED = 5; // limited editions on the live card
const SHORT_MS = 36 * 3600_000; // an edition shorter than this gets no „Ostatni dzień” card (its start was just told)

/** The moving banners (assets/banners-launcher/*.gif). */
const BANNERS = Object.freeze({ day: 'offers-day', new: 'offers-new', sale: 'offers-sale', limited: 'offers-limited' });
const BANNER_ALT = Object.freeze({ day: 'Oferty dnia', new: 'Nowość w Sklepie', sale: 'Przecena w Sklepie', limited: 'Edycja limitowana w Sklepie' });
const bannerName = (kind) => `hammerlauncher-${BANNERS[kind]}.gif`;
const bannerPath = (kind) => path.join(ASSETS, 'banners-launcher', `${BANNERS[kind]}.gif`);
const bannerFile = (kind) => new AttachmentBuilder(bannerPath(kind), { name: bannerName(kind), description: `${config.brand.name} – ${BANNER_ALT[kind]}` });

// web modules are read lazily: the builder loads this file while the website's own modules may still be loading
const shopLib = () => require('../web/shop');
const offersLib = () => require('../web/offers');
const webStore = () => require('../web/store');
/** What the battle pass of the season that runs costs now → { n, name, until, price, full?, percent?, ends? } | null (src/web/battlepass.js). */
function passNow(now = Date.now()) {
  const n = require('../web/seasons').numberAt(now);
  if (n < 1 || require('../web/seasons').stateAt(n, now) !== 'running') return null;
  const s = require('../web/seasons').season(n);
  const cost = require('../web/battlepass').announced(s, now);
  return cost && { n, name: s.name, until: s.until, price: cost.price, ...(cost.full && { full: cost.full, percent: cost.percent, ends: cost.until ?? null }) };
}
const currency = () => currencyCode() ?? 'pln';
const money = (units) => require('../web/codes').money(units, currency());
/** 2500 → „2 500” (a no-break space, as Polish writes thousands). */
const num = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
/** Text from the panel, safe inside bold / italics, on one line. */
const clean = (value, max = 90) => escapeMarkdown(String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max));
const badgeOf = (value) => {
  const b = String(value ?? '').replace(/[`\n]/g, '').trim();
  return b ? ` · \`${b}\`` : '';
};
const DATE = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'long', day: 'numeric', month: 'long' });
const today = (now) => {
  const s = DATE.format(new Date(now));
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** The Discord timestamp of the coming Polish midnight (the same all day long, so the card's fingerprint holds). */
const midnight = (now) => Math.floor((now + shopLib().untilMidnight(now)) / 1000);
const entryOf = (key) => shopLib().BUILT_IN.find((x) => x.key === key) ?? null;

/** An offer in two lines: its name, badge and price, then what it gives (and its short line). maxGives: a full card cuts it. */
function offerLines(o, maxGives = Infinity) {
  const head = `> ${o.icon || '🎁'} **${clean(o.name, 40)}**${badgeOf(o.badge)} – **${money(o.price)}** ${o.billing === 'month' ? 'co miesiąc' : 'jednorazowo'}`;
  const all = offersLib().givesText(offersLib().givesOf(o));
  const gives = all.length > maxGives ? `${all.slice(0, maxGives).replace(/[\s,·–]*[^\s,·–]*$/, '')}…` : all;
  const second = [gives && escapeMarkdown(gives), o.line && `*${clean(o.line)}*`].filter(Boolean).join(' – ');
  return second ? `${head}\n> ${second}` : head;
}

/** Two Discord timestamps: „31 grudnia 2026 18:00 (za 2 dni)” in the reader's own time. */
const ends = (ms) => `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)`;
/** One limited edition in a line: what it is, its price, how many are left and when it ends. */
const limitedLine = (x) => `> ⏳ **${escapeMarkdown(x.name)}** – **${num(x.price)} 🔨** · do ${ends(x.until)}${x.left != null ? ` · zostało **${num(x.left)}** szt.` : ''}`;
const editionId = (x) => `${x.key}@${x.at}`;
const KEPT = 'Potem nikt nowy już tego nie dostanie – zostaje tylko u tych, którzy zdążyli.';

// ───────────── The live card ─────────────

/**
 * Discord takes 4000 characters of text in one message, all its parts together – a fuller card is refused, and the old one
 * would stay on the channel for good. Room for the custom emojis' long ids is kept.
 */
const MAX_TEXT = 3900;
/** What a full card says less of, step by step (the rest is „…i jeszcze N w launcherze”). */
const ROOMS = Object.freeze([
  { offers: MAX_OFFERS, editions: MAX_LIMITED },
  { offers: MAX_OFFERS, editions: MAX_LIMITED, gives: 90 },
  { offers: 3, editions: 4, gives: 90 },
  { offers: 2, editions: 3, gives: 70 },
  { offers: 1, editions: 1, gives: 50 },
  { offers: 0, editions: 0 },
]);
/** Every character of text in a payload, all its text parts together. */
function textLength(payload) {
  const count = (c) => (Array.isArray(c) ? c.reduce((n, x) => n + count(x), 0) : !c || typeof c !== 'object' ? 0 : (c.type === ComponentType.TextDisplay ? String(c.content ?? '').length : 0) + count(c.components) + count(c.accessory));
  return count((payload.components ?? []).map((c) => c.toJSON?.() ?? c));
}

/** „Dziś w Sklepie” – the card as it should read now (a Components V2 payload with its moving banner), as much as fits. */
function boardPayload(guild, now = Date.now()) {
  let payload;
  for (const room of ROOMS) {
    payload = drawBoard(guild, now, room);
    if (textLength(payload) <= MAX_TEXT) break;
  }
  return payload;
}

function drawBoard(guild, now, room) {
  const shop = shopLib();
  const offers = offersLib();
  const E = (name) => e(guild, name);
  const T = (value) => text(mlotki(guild, value)); // every 🔨 as the server's own młotek coin
  const ch = (key, fallback) => (db.channelId(guild.id, key) ? `<#${db.channelId(guild.id, key)}>` : fallback);
  const c = container(COLORS.brand);
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName('day')}`));
  c.addTextDisplayComponents(
    text(
      `# 🔥 Dziś w Sklepie\n**${today(now)}** · okazja dnia, oferty, paczki młotków i Hammer+\n` +
        `-# ${E('sparkles')} Wszystko kupujesz w launcherze, w zakładce **Sklep** – co dzień o północy czeka coś nowego`,
    ),
  );
  c.addSeparatorComponents(divider(true));

  // the deal of the day
  const deal = shop.dealOf(now);
  const entry = deal && entryOf(deal.key);
  if (deal && entry) {
    const covered = require('../web/plusset').covers(deal.key);
    const plusPrice = shop.withPlus(deal.price);
    // (Hammer+ lends it while it runs; bought – also cheaper with Hammer+ – it stays for good)
    const cheaper = plusPrice < deal.price ? `kupisz ją na zawsze za **${num(plusPrice)} 🔨**` : '';
    const plusLine = covered ? `\n> ⭐ Z Hammer+ nosisz ją od razu${cheaper ? `, a ${cheaper}` : ''}` : cheaper ? `\n> ⭐ Z Hammer+ ${cheaper}` : '';
    // the price as a big heading: the old one crossed out, the new one beside it
    c.addTextDisplayComponents(
      T(
        `### ${E('flame')} Okazja dnia: −${deal.percent}%\n` +
          `> **${escapeMarkdown(shop.labelOf(entry))}**\n` +
          `## ~~${num(deal.was)}~~ ➜ ${num(deal.price)} 🔨${plusLine}\n` +
          `> ${E('clock')} Kończy się o północy (<t:${midnight(now)}:R>) – potem w Sklepie czeka nowa okazja`,
      ),
    );
  } else {
    c.addTextDisplayComponents(T(`### ${E('clock')} Okazja dnia\n> Dziś bez okazji dnia – zajrzyj tu jutro.`));
  }

  // the limited editions that run now – the one that ends first is first
  const editions = shop.limitedNow(now);
  if (editions.length) {
    c.addSeparatorComponents(divider());
    const more = editions.length - room.editions;
    c.addTextDisplayComponents(T(`### ⏳ Edycje limitowane\n${[...editions.slice(0, room.editions).map(limitedLine), ...(more > 0 ? [`-# …i jeszcze ${more} w launcherze: **Sklep → „Limitowane”**`] : [])].join('\n')}\n-# ${KEPT}`));
  }

  // the offers on sale – the featured ones first
  const sale = offers.onSale();
  const ordered = [...sale.filter((o) => o.featured), ...sale.filter((o) => !o.featured)];
  if (ordered.length) {
    c.addSeparatorComponents(divider());
    const more = ordered.length - room.offers;
    c.addTextDisplayComponents(
      T(
        [
          `### ${E('gift')} Oferty`,
          ...ordered.slice(0, room.offers).map((o) => offerLines(o, room.gives)),
          ...(more > 0 ? [`-# …i jeszcze ${more} w launcherze: **Sklep → „Hammer+ i młotki”**`] : []),
        ].join('\n'),
      ),
    );
  }

  // the battle pass of the season that runs – its promotion as big as the deal's
  const pass = passNow(now);
  if (pass) {
    c.addSeparatorComponents(divider());
    const price = pass.full ? `~~${num(pass.full)}~~ ➜ **${num(pass.price)} 🔨** · **−${pass.percent}%**${pass.ends ? ` do <t:${Math.floor(pass.ends / 1000)}:f>` : ''}` : `**${num(pass.price)} 🔨**`;
    c.addTextDisplayComponents(T(`### ${E('trophy')} Battle pass – Sezon ${pass.n} · ${clean(pass.name, 40)}\n> ${price} – cała złota ścieżka sezonu, także bez Hammer+ (**Sklep → „Sezon”**)`));
  }

  // the packs of młotki
  const packs = shop.packsJson(currency());
  // the pack with the most młotki gratis wears „najlepsza cena” (only when there is a choice and a bonus)
  let best = packs.length > 1 ? packs.reduce((a, b) => ((b.bonus ?? 0) > (a.bonus ?? 0) ? b : a)) : null;
  if (best && !(best.bonus > 0)) best = null;
  if (packs.length) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(
      T(
        `### ${E('mlotek')} Paczki młotków\n` +
          packs
            .map((p) => `> **${num(p.hammers)} 🔨** – ${p.text}${p.bonus > 0 ? ` · **+${p.bonus}%** młotków gratis` : ''}${badgeOf(p.badge)}${p === best ? ` · ${E('trophy')} **najlepsza cena**` : ''}`)
            .join('\n'),
      ),
    );
  }

  // Hammer+
  const plans = webStore().plusPlans();
  const percent = shop.plusPercent();
  const daily = shop.settingsJson(now).daily;
  const perks = [
    'nosisz **wszystko ze Sklepu** – bez tytułów i edycji limitowanych',
    '**złota ścieżka w Sezonie** – nagroda na każdym z 30 poziomów i więcej XP',
    percent ? `na zawsze kupujesz **${percent}% taniej**` : '',
    daily ? `**${num(daily)} 🔨 codziennie** za darmo` : '',
  ].filter(Boolean);
  // one plan a line; „Hammer+ / 7 dni” reads „7 dni” under the Hammer+ heading; the forever plan is marked
  const planName = (p) => clean(String(p.name ?? '').replace(/^\s*Hammer\+\s*[/–-]\s*/i, '') || p.name, 40);
  const forever = plans.length > 1 ? plans.find((p) => Number(p.days) === 0) : null;
  const planLines = plans.map((p) => `> **${planName(p)}** – ${money(p.price)}${p === forever ? ` · ${E('diamond')} **najbardziej się opłaca**` : ''}`);
  if (planLines.length || perks.length) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(
      T(
        `### ${E('star')} Hammer+\n${planLines.length ? `${planLines.join('\n')}\n` : ''}` +
          `${perks.map((x) => `${E('check')} ${x}`).join('\n')}\n` +
          `-# Co dokładnie daje: ${ch('plus', '#hammer-plus-i-młotki')}`,
      ),
    );
  }

  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      '-# Kupujesz w launcherze: **Sklep** (rzeczy za młotki) i **Sklep → „Hammer+ i młotki”** (Hammer+, oferty, paczki) – płatność online przez Stripe, cenę widzisz przed zapłatą. Sam wygląd, żadnej przewagi w grze.\n' +
        '-# Ta karta zmienia się sama: co dzień o północy nowa, a gdy coś w Sklepie się zmieni – od razu.' +
        (db.roleId(guild.id, 'pingShop') ? `\n-# ${E('bell')} Chcesz ping codziennie o **12:00**, żeby nie przegapić promocji? Wybierz rolę **🛒 Ping sklep** na ${ch('roles', '#role')} – ping dostaje tylko ta rola.` : ''),
    ),
  );
  const page = (id) => require('./launcherinfo').page(id);
  const plusUrl = db.channelId(guild.id, 'plus') ? channelUrl(guild.id, db.channelId(guild.id, 'plus')) : null;
  const launcherUrl = db.channelId(guild.id, 'launcher') ? channelUrl(guild.id, db.channelId(guild.id, 'launcher')) : null;
  const buttons = [
    page() ? linkBtn(page(), 'Pobierz launcher', ce(guild, 'download')) : launcherUrl && linkBtn(launcherUrl, 'Pobierz launcher', ce(guild, 'download')),
    page() && linkBtn(page('hammer-plus'), 'Hammer+ na stronie', ce(guild, 'star')),
    plusUrl && linkBtn(plusUrl, 'Co daje Hammer+', ce(guild, 'info')),
  ].filter(Boolean);
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  return v2(c, { files: [bannerFile('day')] });
}

/** The content.launcher.js item of the channel: the live card. */
const boardItem = (guild) => ({ payload: boardPayload(guild) });

// ───────────── What changed in the shop ─────────────

/**
 * What the shop sells now, in prices only – the base the news cards compare: { offers { id: price } (on sale), packs
 * { hammers: price }, plans { id: price }, things { '<kind>/<id>': price } (on the shelf – the deal of the day aside),
 * limited { key: which edition (when it was set) }, plusPercent, daily, pass { season: price } (the battle pass) }.
 */
function snapshot(now = Date.now()) {
  const shop = shopLib();
  return {
    offers: Object.fromEntries(offersLib().onSale().map((o) => [o.id, o.price])),
    packs: Object.fromEntries(shop.packs().map((p) => [String(p.hammers), p.price])),
    plans: Object.fromEntries(webStore().plusPlans().map((p) => [p.id, p.price])),
    // (shelfPrice: what waits for a launcher that is not published yet is not on the shelf – it is news once it is)
    things: Object.fromEntries(shop.BUILT_IN.map((x) => [x.key, shop.shelfPrice(x)]).filter(([, price]) => price > 0)),
    limited: Object.fromEntries(shop.limitedNow(now).map((x) => [x.key, x.at])), // the editions that run: key → which edition
    plusPercent: shop.plusPercent(),
    daily: shop.settingsJson(now).daily,
    ...(passNow(now) && { pass: { [passNow(now).n]: passNow(now).price } }), // (told only when the same season's gets cheaper)
  };
}

/**
 * What is worth a news card between two snapshots: offers on sale for the first time (never told before – one switched
 * off and on again is not new), new packs, plans and things on the shelf, and every price that went down. Prices that
 * went up are not told. A limited edition is told once, when it starts (limitedTold: the ones told before; a snapshot
 * from before editions were kept tells nothing) – and not as a plain new thing too.
 */
function changes(before, after, announced = [], limitedTold = []) {
  const out = { offers: [], packs: [], plans: [], things: [], limited: [], cheaper: [], plusPercent: null, daily: null };
  const told = new Set(announced);
  for (const [id, price] of Object.entries(after.offers ?? {})) {
    if (!Object.hasOwn(before.offers ?? {}, id)) {
      if (!told.has(id)) out.offers.push(id);
    } else if (price < before.offers[id]) out.cheaper.push({ kind: 'offer', id, was: before.offers[id], price });
  }
  for (const [list, kind] of [['packs', 'pack'], ['plans', 'plan'], ['things', 'thing']]) {
    for (const [id, price] of Object.entries(after[list] ?? {})) {
      if (!Object.hasOwn(before[list] ?? {}, id)) out[list].push(id);
      else if (price < before[list][id]) out.cheaper.push({ kind, id, was: before[list][id], price });
    }
  }
  for (const [n, price] of Object.entries(after.pass ?? {})) if (price < (before.pass?.[n] ?? 0)) out.cheaper.push({ kind: 'pass', id: n, was: before.pass[n], price });
  if (before.limited) {
    const known = new Set(limitedTold);
    out.limited = Object.entries(after.limited ?? {}).filter(([key, at]) => before.limited[key] !== at && !known.has(editionId({ key, at }))).map(([key]) => key);
    out.things = out.things.filter((key) => !out.limited.includes(key));
  }
  if ((after.plusPercent ?? 0) > (before.plusPercent ?? 0)) out.plusPercent = { was: before.plusPercent ?? 0, now: after.plusPercent };
  if ((after.daily ?? 0) > (before.daily ?? 0)) out.daily = { was: before.daily ?? 0, now: after.daily };
  return out;
}
const isNew = (ch) => Boolean(ch.offers.length || ch.packs.length || ch.plans.length || ch.things.length || ch.limited?.length || ch.daily);
const isCheaper = (ch) => Boolean(ch.cheaper.length || ch.plusPercent);

/** A list of lines, at most MAX_LINES, the rest counted. */
const capped = (lines, max = MAX_LINES) => (lines.length > max ? [...lines.slice(0, max), `-# …i jeszcze ${lines.length - max} w launcherze`] : lines);

/** The news card about the changes (see changes). */
function newsPayload(guild, found, now = Date.now()) {
  const shop = shopLib();
  const offers = offersLib();
  const E = (name) => e(guild, name);
  const T = (value) => text(mlotki(guild, value));
  const fresh = isNew(found);
  const cheaper = isCheaper(found);
  const starts = (found.limited ?? []).map((key) => shop.limitedNow(now).find((x) => x.key === key)).filter(Boolean);
  const count = found.offers.length + found.packs.length + found.plans.length + found.things.length + starts.length;
  const onlyLimited = starts.length > 0 && starts.length === count && !found.daily && !cheaper;
  const kind = onlyLimited ? 'limited' : fresh ? 'new' : 'sale';
  const title = onlyLimited ? (count > 1 ? '⏳ Nowe edycje limitowane' : '⏳ Nowa edycja limitowana') : fresh && cheaper ? '🆕 Nowości i przeceny w Sklepie' : fresh ? (count > 1 ? '🆕 Nowości w Sklepie' : '🆕 Nowość w Sklepie') : '📉 Przecena w Sklepie';
  const c = container(fresh ? COLORS.deep : COLORS.success);
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName(kind)}`));
  c.addTextDisplayComponents(T(`# ${title}\nWłaśnie w launcherze – zakładka **Sklep**.`));

  const parts = [];
  if (starts.length) parts.push(`### ⏳ Tylko do wyznaczonego dnia\n${capped(starts.map(limitedLine)).join('\n')}\n-# ${KEPT}\n`);
  const newOffers = found.offers.map((id) => offers.find(id)).filter(Boolean);
  for (const o of newOffers.slice(0, MAX_NEW_OFFERS)) {
    const gives = offers.givesText(offers.givesOf(o));
    parts.push(
      `### ${o.icon || '🎁'} Nowa oferta: ${clean(o.name, 40)}${badgeOf(o.badge)}\n` +
        `> **${money(o.price)}** ${o.billing === 'month' ? 'co miesiąc – subskrypcja, anulujesz ją w launcherze w każdej chwili' : 'jednorazowo'}\n` +
        (gives ? `> Dostajesz: ${escapeMarkdown(gives)}\n` : '') +
        (o.line ? `> *${clean(o.line)}*\n` : ''),
    );
  }
  if (newOffers.length > MAX_NEW_OFFERS) parts.push(`-# …i jeszcze ${newOffers.length - MAX_NEW_OFFERS} nowe oferty w launcherze\n`);
  const packs = shop.packs();
  const packLines = found.packs.map((h) => packs.find((p) => String(p.hammers) === h)).filter(Boolean).map((p) => `> **${num(p.hammers)} 🔨** – ${money(p.price)}`);
  if (packLines.length) parts.push(`### ${E('mlotek')} ${packLines.length > 1 ? 'Nowe paczki' : 'Nowa paczka'} młotków\n${capped(packLines).join('\n')}\n`);
  const plans = webStore().plusPlans();
  const planLines = found.plans.map((id) => plans.find((p) => p.id === id)).filter(Boolean).map((p) => `> **${clean(p.name, 40)}** – ${money(p.price)}`);
  const plusLines = [...planLines, ...(found.daily ? [`> Z Hammer+ dostajesz teraz **${num(found.daily.now)} 🔨 codziennie** za darmo (było ${num(found.daily.was)})`] : [])];
  if (plusLines.length) parts.push(`### ${E('star')} ${planLines.length ? 'Nowy Hammer+' : 'Hammer+'}\n${capped(plusLines).join('\n')}\n`);
  const thingLines = found.things.map(entryOf).filter(Boolean).map((x) => `> ${escapeMarkdown(shop.titleOf(x))} – **${num(shop.basePrice(x))} 🔨**`);
  if (thingLines.length) parts.push(`### ${E('sparkles')} Nowe w Sklepie\n${capped(thingLines).join('\n')}\n`);

  const dropLines = found.cheaper
    .map((d) => {
      if (d.kind === 'offer') {
        const o = offers.find(d.id);
        return o && `> ${o.icon || '🎁'} **${clean(o.name, 40)}**: ~~${money(d.was)}~~ → **${money(d.price)}**${o.billing === 'month' ? ' co miesiąc' : ''}`;
      }
      if (d.kind === 'pack') return `> Paczka **${num(d.id)} 🔨**: ~~${money(d.was)}~~ → **${money(d.price)}**`;
      if (d.kind === 'pass') return `> 🎟️ **Battle pass – Sezon ${d.id}**: ~~${num(d.was)} 🔨~~ → **${num(d.price)} 🔨**`;
      if (d.kind === 'plan') {
        const p = plans.find((x) => x.id === d.id);
        return p && `> Hammer+ **${clean(p.name, 40)}**: ~~${money(d.was)}~~ → **${money(d.price)}**`;
      }
      const x = entryOf(d.id);
      return x && `> ${escapeMarkdown(shop.labelOf(x))}: ~~${num(d.was)} 🔨~~ → **${num(d.price)} 🔨**`;
    })
    .filter(Boolean);
  if (found.plusPercent) dropLines.push(`> ⭐ Z Hammer+ rzeczy ze Sklepu są teraz **${found.plusPercent.now}% taniej** (było ${found.plusPercent.was}%)`);
  if (dropLines.length) parts.push(`### 📉 Taniej\n${capped(dropLines).join('\n')}\n`);

  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(T(parts.join('').trim().slice(0, 3600)));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(T(`-# Kupujesz w launcherze: **Sklep** i **Sklep → „Hammer+ i młotki”** · co dziś jest taniej – na karcie „Dziś w Sklepie” niżej · <t:${Math.floor(now / 1000)}:f>`));
  return v2(c, { files: [bannerFile(kind)] });
}

/** „Ostatni dzień”: the limited editions that end within a day (list: as shop.limitedNow gives them). */
function lastDayPayload(guild, list, now = Date.now()) {
  const T = (value) => text(mlotki(guild, value));
  const c = container(COLORS.deep);
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName('limited')}`));
  c.addTextDisplayComponents(T(`# ⏳ Ostatni dzień ${list.length > 1 ? 'edycji limitowanych' : 'edycji limitowanej'}\nPo tym czasie ${list.length > 1 ? 'tych rzeczy' : 'tej rzeczy'} nie da się już zdobyć.`));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(T(`${capped(list.map(limitedLine)).join('\n')}\n-# ${KEPT}`));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(T(`-# Kupujesz w launcherze: **Sklep → „Limitowane”** · <t:${Math.floor(now / 1000)}:f>`));
  return v2(c, { files: [bannerFile('limited')] });
}

// ───────────── Keeping the channel ─────────────

function record(guildId) {
  const g = db.guild(guildId);
  if (!g.offersBoard || typeof g.offersBoard !== 'object') g.offersBoard = {};
  return g.offersBoard;
}
const offersChannel = (guild) => guild.channels.cache.get(db.channelId(guild.id, KEY) ?? '') ?? null;
const shortHash = (value) => crypto.createHash('sha1').update(JSON.stringify(value)).digest('base64url').slice(0, 16);
const warn = (what) => (err) => {
  console.warn(`[oferty-dnia] ${what}:`, err?.message ?? err);
  return null;
};
function setPost(guildId, entry) {
  const build = db.build(guildId);
  if (build) db.setBuild(guildId, { ...build, posts: { ...(build.posts ?? {}), [KEY]: [entry] } });
}

/**
 * Tells the shop's changes once they have held SETTLE_MS: one news card for all of them. The first look only takes
 * note of what the shop sells (nothing is new to a channel that just started). → how many cards were posted (0 / 1)
 */
async function announce(guild, channel, rec, now = Date.now()) {
  const snap = snapshot(now);
  const told = () => Object.entries(snap.limited).map(([key, at]) => editionId({ key, at }));
  if (!rec.snap) {
    Object.assign(rec, { snap, announced: Object.keys(snap.offers), limitedTold: told() });
    delete rec.pending;
    db.save();
    return 0;
  }
  const hash = shortHash(snap);
  if (shortHash(rec.snap) === hash) {
    if (rec.pending) {
      delete rec.pending;
      db.save();
    }
    return 0;
  }
  if (rec.pending?.hash !== hash) {
    rec.pending = { hash, since: now };
    db.save();
    return 0;
  }
  if (now - rec.pending.since < SETTLE_MS) return 0;
  const found = changes(rec.snap, snap, rec.announced ?? [], rec.limitedTold ?? []);
  let posted = 0;
  if (isNew(found) || isCheaper(found)) {
    const msg = await channel.send(newsPayload(guild, found, now)).catch(warn('karta z nowościami'));
    if (!msg) return 0; // Discord did not take it – the next minute tries again
    rec.news = [...(rec.news ?? []), { id: msg.id, at: now }];
    posted = 1;
  }
  rec.snap = snap;
  rec.announced = [...new Set([...(rec.announced ?? []), ...found.offers])].slice(-MAX_ANNOUNCED);
  rec.limitedTold = [...new Set([...(rec.limitedTold ?? []), ...told()])].slice(-MAX_ANNOUNCED);
  delete rec.pending;
  db.save();
  return posted;
}

/**
 * One „Ostatni dzień” card for the editions whose last 24 hours have come – once per edition, all that wait for it on one
 * card. Not while a change of the shop is still settling (the owner may be moving that very date). → 0 | 1 card posted
 */
async function tellLastDay(guild, channel, rec, now = Date.now()) {
  if (!rec.snap || rec.pending) return 0;
  const told = new Set(rec.lastTold ?? []);
  const list = shopLib().limitedNow(now).filter((x) => x.until - now <= DAY_MS && x.until - Math.max(x.from ?? 0, x.at ?? 0) >= SHORT_MS && !told.has(editionId(x)));
  if (!list.length) return 0;
  const msg = await channel.send(lastDayPayload(guild, list, now)).catch(warn('karta „Ostatni dzień”'));
  if (!msg) return 0; // the next minute tries again
  rec.news = [...(rec.news ?? []), { id: msg.id, at: now }];
  rec.lastTold = [...told, ...list.map(editionId)].slice(-MAX_ANNOUNCED);
  db.save();
  return 1;
}

/**
 * The live card: edited in place while it is today's; posted anew (the old one deleted) on a new Polish day, under a
 * news card the bot just posted, or when it is gone. A card /zbuduj posted counts as today's. → 'posted' | 'moved' |
 * 'edited' | null (nothing to do)
 */
async function keepBoard(guild, channel, rec, now = Date.now(), { toBottom = false } = {}) {
  const build = db.build(guild.id);
  if (!build) return null;
  const day = shopLib().dayOf(now);
  const entry = (build.posts?.[KEY] ?? []).find((x) => x.type === 'card');
  // 10008 = the card is gone (deleted by hand); any other error – Discord did not answer: the next minute tries again
  const board = entry ? await channel.messages.fetch(entry.id).catch((err) => (err?.code === 10008 ? null : undefined)) : null;
  if (board === undefined) return null;
  if (board && rec.board?.id !== board.id) {
    rec.board = { id: board.id, day };
    db.save();
  }
  const payload = boardPayload(guild, now);
  const hash = require('../builder/executor').cardHash(payload);
  if (board && rec.board.day === day && !toBottom) {
    if (entry.hash === hash) return null;
    const ok = await board.edit({ ...payload, attachments: [] }).then(() => true, warn('karta dnia'));
    if (!ok) return null;
    setPost(guild.id, { type: 'card', id: board.id, hash });
    return 'edited';
  }
  const sent = await channel.send(payload).catch(warn('karta dnia'));
  if (!sent) return null;
  setPost(guild.id, { type: 'card', id: sent.id, hash });
  rec.board = { id: sent.id, day };
  db.save();
  if (board) await board.delete().catch(() => null);
  return board ? 'moved' : 'posted';
}

/** The news cards older than NEWS_DAYS (and all but the newest MAX_NEWS) go. → how many were removed. */
async function tidy(channel, rec, now = Date.now()) {
  const list = rec.news ?? [];
  const old = list.filter((n, i) => now - n.at >= NEWS_DAYS * DAY_MS || i < list.length - MAX_NEWS);
  let removed = 0;
  for (const n of old) {
    const msg = await channel.messages.fetch(n.id).catch((err) => (err?.code === 10008 ? 'gone' : null));
    if (!msg) continue; // Discord did not answer – the next minute tries again
    if (msg !== 'gone' && !(await msg.delete().then(() => true, (err) => err?.code === 10008))) continue;
    rec.news = (rec.news ?? []).filter((x) => x.id !== n.id);
    removed += 1;
  }
  if (removed) db.save();
  return removed;
}

const busy = new Set();

/**
 * One server's #🔥 oferty-dnia: the news first, then the live card, then the old news away. Nothing before web.json was
 * read (the shop's defaults would read as changes) or while the server is being built. → { posted, board, removed }
 */
async function sync(guild, now = Date.now()) {
  const done = { posted: 0, board: null, removed: 0 };
  if (!profile.launcher || !guild || guild.available === false || !webStore().isLoaded() || busy.has(guild.id)) return done;
  if (!db.build(guild.id) || require('../builder/session').running.has(guild.id)) return done;
  const channel = offersChannel(guild);
  if (!channel?.messages) return done;
  busy.add(guild.id);
  try {
    const rec = record(guild.id);
    done.posted = await announce(guild, channel, rec, now);
    done.posted += await tellLastDay(guild, channel, rec, now);
    done.board = await keepBoard(guild, channel, rec, now, { toBottom: done.posted > 0 });
    done.removed = await tidy(channel, rec, now);
  } finally {
    busy.delete(guild.id);
  }
  return done;
}

async function syncAll(client, now = Date.now()) {
  for (const guild of client?.guilds?.cache?.values?.() ?? []) await sync(guild, now).catch(warn(guild.name));
}

hooks.every('offersBoard', TICK_MS, (client) => (profile.launcher ? syncAll(client) : null), FIRST_TICK_MS);

module.exports = {
  KEY, BANNERS, SETTLE_MS, NEWS_DAYS, MAX_NEWS, MAX_OFFERS, MAX_LIMITED, MAX_TEXT, SHORT_MS, textLength,
  boardPayload, boardItem, newsPayload, lastDayPayload, snapshot, changes, announce, tellLastDay, keepBoard, tidy, sync, syncAll, bannerPath, bannerName,
};
