'use strict';

/**
 * More of the admin panel for Hammer AI – in a file of its own, so it stays apart from the other work on
 * src/web/agentactions.js (the two meet in three lines there and three in src/web/agentpanel.js):
 *
 *  - state(ctx): what stan_panelu says about the panel's newer areas – „Połączenia” (the very rows of the Pulpit's
 *    card: Discord, the launcher, Hammer AI, Stripe – src/web/connections.js), partners and streamers, contests,
 *    featured servers, the season theme, the last announcements, orders, messages, the gallery – and „gdzie_kliknac”:
 *    the panel's actions Hammer AI has no card for, each with the tab the owner is sent to;
 *  - fit(value): the answer as JSON that is whole however long the lists got – the longest lists are shortened and
 *    named under „skrocone”, never cut in the middle of a text (the old answer was sliced at 6000 characters);
 *  - three tools: dzial_panelu (one area in full), polecany_serwer (a featured server added or removed →
 *    /api/admin/featured) and motyw_sezonowy (→ PUT /api/admin/season). The last two are cards like every other card:
 *    the owner corrects the fields, clicks „Zrób to” and confirms – only that click changes anything, through the
 *    panel's own API with its checks and its log line.
 *
 * Nothing here reads a secret: the connections are words like „działa” / „nie działa”, never a value.
 */

const store = require('./store');
const profile = require('../lib/profile');
const season = require('../lib/season');
const featured = require('../features/featured');

const LIMIT = 6000; // characters of one tool answer – what stan_panelu always had
const SHOP_LIMIT = 9000; // … but the whole price list: over four hundred things by name, asked for one area at a time
const NICE = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' };

const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description) => ({ type: 'string', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });
const oneLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** 16.12.2026 07:54 (Polish time) – the prompt tells the model the hour in Polish time too. */
function when(ms) {
  if (!ms) return null;
  const p = require('../lib/intl').dateParts(ms, 'en-GB', NICE);
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}

/* ───────────── The hooks of the request ───────────── */
/**
 * The cards of one answer → the bot's side of that request (h: partners, featured, discord, playing …).
 * agentpanel.js ties them together before a tool runs, so stan_panelu – which is called with the cards and the
 * currency only – can still read what needs the bot. A caller that has h puts it in ctx.h itself.
 */
const HOOKS = new WeakMap();
const attach = (actions, h) => void (actions && h && HOOKS.set(actions, h));
const hooksOf = (ctx) => ctx?.h ?? (ctx?.actions ? HOOKS.get(ctx.actions) : null) ?? null;

/* ───────────── What the panel has that Hammer AI has no card for ───────────── */
const WHERE = Object.freeze({
  'dział → zakładka': 'wszystko poniżej jest w Panelu admina (/admin)',
  'partner albo streamer (dodanie, zmiana, bump, usunięcie, logo)': 'Discord → Partnerzy i streamerzy',
  'konkurs na zrzut (nowy, zamknięcie, zwycięzcy)': 'Społeczność → Konkurs na zrzut',
  'sezon: daty, nagrody, archiwum; battle pass: cena, promocja': 'Sklep → Sezony',
  'misje i własne wydarzenie': 'Discord → Wydarzenia',
  'cena rzeczy, co jest w Hammer+': 'Sklep → Ceny rzeczy',
  'dzienny prezent, okazja dnia, zniżka z Hammer+': 'Sklep → Zniżki, prezent i okazja dnia',
  'ceny przekuwania': 'Sklep → Przekuwanie',
  'cennik Hammer+ i paczki młotków': 'Hammer+ i płatności → Cennik w złotych',
  'oferty za złotówki i subskrypcje': 'Hammer+ i płatności → Oferty i subskrypcje (obok: Hammer Boost)',
  'danie czegoś wszystkim naraz i cofnięcie': 'Gracze → Daj graczom',
  'prezent dla nowych graczy': 'Gracze → Prezent na start',
  'zabranie graczowi Hammer+, młotków albo rzeczy': 'Gracze → Sprawdź gracza',
  'kto ma daną rzecz': 'Sklep → Rzeczy i kto je ma',
  'warunek albo data tytułu do zdobycia (OG, Weteran…)': 'Sklep → Tytuły do zdobycia',
  'peleryna z obrazka albo skórka na kod, zmiana kodu': 'Kody → Przedmioty na kod',
  'instalator z komputera, powrót do starszej wersji, usunięcie wersji': 'Launcher → Wersje launchera',
  'poprawienie albo usunięcie aktualności': 'Launcher → Aktualności',
  'usunięcie ogłoszenia z Discorda': 'Discord → Ogłoszenia',
  'czy kod Hammer+ jest prawdziwy': 'Hammer+ i płatności → Kody Hammer+ → Sprawdź kod',
  'galeria, ranking, zablokowani, zgłoszenia z czatu, blokady pisania': 'Społeczność',
  'zamówienia i e-maile do kupujących': 'Hammer+ i płatności → Zamówienia',
  'wiadomości z formularza kontaktowego': 'Wiadomości',
  'brakujące emotki serwera Discord': 'Pulpit → Połączenia → przycisk przy Discordzie',
  'brakujące kanały i role serwera Discord': 'komenda /zbuduj tylko:update na Discordzie',
  'wyzerowanie statystyk i „Zacznij od nowa”': 'Pulpit → Statystyki (tylko właściciel)',
});

/* ───────────── stan_panelu: the newer areas ───────────── */
const CONTEST_STATE = { upcoming: 'jeszcze się nie zaczął', running: 'trwa', ended: 'zakończony – czeka na ogłoszenie zwycięzców', settled: 'rozstrzygnięty' };

function partnersState(h, full) {
  const rows = h.partners.list();
  const info = h.partners.info?.() ?? null;
  const shown = rows.slice(0, full ? 90 : 6);
  return {
    partnerzy: info?.count ?? rows.filter((p) => p.kind !== 'streamer').length,
    streamerzy: info?.streamers?.count ?? rows.filter((p) => p.kind === 'streamer').length,
    ...(info && { miejsce_na_discordzie: `posty na forum (partnerzy i streamerzy osobno); własny kanał ma ${info.ownChannels ?? 0} – ustawia się go w Panel admina → Discord → „Partnerzy i streamerzy” → Edytuj → „Własny kanał”` }),
    lista: shown.map((p) => ({
      nazwa: p.name,
      rodzaj: p.kindLabel ?? p.kind,
      ...(p.discord?.guildName && { discord: p.discord.guildName, ...(p.discord.memberCount && { osob: p.discord.memberCount }) }),
      // (a partner with a Minecraft server only has no place of its own on our server)
      ...(p.discord && { na_discordzie: p.discord.channel ? (p.discord.channel.post ? 'post na forum' : `własny kanał #${p.discord.channel.name}`) : 'brak – usunięty ręcznie, zapis partnera w panelu zrobi go od nowa' }),
      ...(p.minecraft && { serwer_minecraft: p.minecraft.address, w_polecanych: Boolean(p.minecraft.featured), ...(p.minecraft.special && { serwer_specjalny: true }) }),
      ...(p.streamer?.links?.length && { streamy: p.streamer.links.map((l) => l.label ?? l.platform) }),
      ...(p.streamer?.live?.length && { na_zywo_teraz: p.streamer.live }),
      od: when(p.addedAt),
    })),
    ...(shown.length < rows.length && { pokazano: `${shown.length} z ${rows.length} (najnowsze)` }),
  };
}

function contestsState(now, full) {
  const days = (n) => `${n} ${n === 1 ? 'dzień' : 'dni'}`;
  const list = require('./contests').adminList(now);
  return {
    ile: list.length,
    lista: list.slice(0, full ? 12 : 3).map((c) => ({
      tytul: c.title,
      stan: CONTEST_STATE[c.state] ?? c.state,
      od: when(c.start),
      do: when(c.end),
      zgloszenia: c.entries.length,
      glosujacy: c.voters,
      nagrody: c.prizes.map((d, i) => (d ? `${i + 1}. miejsce – ${days(d)} Hammer+` : null)).filter(Boolean),
      ...(c.winners.length && { zwyciezcy: c.winners.map((w) => `${w.place}. ${w.name}${w.granted ? '' : ' (nagroda jeszcze nie wydana)'}`) }),
    })),
  };
}

function ordersState(now) {
  const paid = store.allOrders().filter((o) => o.status === 'paid' && o.paidAt);
  const since = (days) => paid.filter((o) => o.paidAt >= now - days * 86_400_000);
  const sum = (list) => {
    const by = {};
    for (const o of list) by[String(o.currency || '').toUpperCase()] = (by[String(o.currency || '').toUpperCase()] ?? 0) + o.amount;
    return Object.entries(by).map(([currency, cents]) => `${(cents / 100).toFixed(2).replace('.', ',')} ${currency}`).join(' + ') || '0';
  };
  const kinds = (list) => {
    const by = { 'Hammer+': 0, 'paczki młotków': 0, 'Hammer Boost': 0, inne: 0 };
    for (const o of list) by[o.kind === 'hammers' ? 'paczki młotków' : o.kind === 'boost' ? 'Hammer Boost' : o.plus ? 'Hammer+' : 'inne'] += 1;
    return Object.fromEntries(Object.entries(by).filter(([, n]) => n));
  };
  const last = [...paid].sort((a, b) => b.paidAt - a.paidAt)[0];
  return {
    oplacone_7_dni: { ile: since(7).length, razem: sum(since(7)), ...kinds(since(7)) },
    oplacone_30_dni: { ile: since(30).length, razem: sum(since(30)), ...kinds(since(30)) },
    ostatnie: last ? { kiedy: when(last.paidAt), co: last.items.map((i) => i.name).join(', ').slice(0, 120) } : null,
  };
}

/**
 * The newer areas for stan_panelu. full: every entry of a list (dzial_panelu) instead of the newest few.
 * An area that cannot be read (the bot not connected yet) is simply left out – the rest is still told.
 */
function state(ctx, { full = false, now = Date.now() } = {}) {
  const h = hooksOf(ctx);
  const out = {};
  const part = (key, make) => {
    try {
      const value = make();
      if (value !== undefined && value !== null) out[key] = value;
    } catch {
      /* left out */
    }
  };
  if (h?.discord) part('polaczenia', () => require('./connections').forAgent(h, now));
  if (profile.launcher && h?.partners?.list) part('partnerstwa', () => partnersState(h, full));
  if (profile.launcher) part('konkursy', () => contestsState(now, full));
  if (profile.launcher) part('sezon', () => require('./seasonsadmin').forAgent({ full, now }));
  if (profile.launcher) part('wydarzenia', () => require('./eventsadmin').forAgent({ full, now }));
  if (profile.launcher && full) part('hammer_boost', () => require('./boostadmin').forAgent({ currency: ctx?.currency?.() ?? h?.currency?.() ?? 'pln' })); // (only when asked for one area: the short state is full to the brim)
  if (h?.featured?.list) {
    part('polecane_serwery', () => {
      const servers = h.featured.list();
      // They take turns at the top of the launcher's list by themselves (src/features/featured.js – bump).
      const top = h.featured.bump?.() ?? null;
      const until = top ? require('../lib/intl').dateText(top.next, 'pl-PL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' }) : null;
      return {
        ile: servers.length,
        limit: featured.MAX_SERVERS,
        ...(top && { na_gorze: `${top.name} – do ${until}`, kolejnosc: `zmienia się sama ${featured.BUMP_EVERY}: na górę trafia kolejny serwer, po kolei według dodania${servers.some((s) => s.special) ? '; serwery specjalne (Partnerstwa → „Serwer specjalny”) stoją zawsze nad nimi' : ''}` }),
        // (a long list in full: name and address only – with every description it would not fit into one answer)
        lista: full && servers.length > 20 ? servers.map((s) => `${s.name} – ${s.address}`) : servers.slice(0, full ? featured.MAX_SERVERS : 10).map((s) => ({ nazwa: s.name, adres: s.address, ...(s.tags?.length && { tagi: s.tags }), ...(full && { opis: s.description, wersja: s.mc, loader: s.loader }) })),
      };
    });
  }
  part('motyw_sezonowy', () => {
    const saved = store.getSeason();
    return { ustawienie: season.LABELS[saved.mode] ?? saved.mode, teraz: season.current(saved.mode, now) ? 'świąteczny wygląd' : 'zwykły wygląd' };
  });
  part('ostatnie_ogloszenia', () =>
    store
      .announcementList()
      .filter((a) => !a.deletedAt)
      .slice(0, full ? 12 : 3)
      .map((a) => ({ tytul: a.title, kiedy: when(a.at), ping: a.ping === 'everyone' ? '@everyone' : a.ping === 'role' ? 'rola powiadomień' : 'bez pingu' })),
  );
  part('zamowienia', () => ordersState(now));
  // the owner's offers for real money and the monthly subscriptions (src/web/offers.js)
  if (profile.launcher) part('oferty_i_subskrypcje', () => require('./offers').forAgent(ctx?.currency?.() ?? h?.currency?.() ?? 'pln', { full, now }));
  part('wiadomosci', () => ({ nieprzeczytane: store.unreadMessages(), wszystkie: store.messageList().length }));
  part('galeria', () => ({ czeka_na_decyzje: require('./community').overview().pending }));
  out.gdzie_kliknac = WHERE;
  return out;
}

/* ───────────── An answer that is always whole JSON ───────────── */
/** Every list of more than one entry in the answer (the top level and two levels down), the longest text first. */
function listsOf(root) {
  const found = [];
  const walk = (node, path, depth) => {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'skrocone') continue;
      if (Array.isArray(value)) {
        if (value.length > 1) found.push({ holder: node, key, path: [...path, key].join('.'), size: JSON.stringify(value).length });
      } else if (value && typeof value === 'object' && depth < 2) walk(value, [...path, key], depth + 1);
    }
  };
  walk(root, [], 0);
  return found.sort((a, b) => b.size - a.size);
}

/**
 * JSON of at most `max` characters that still parses: while it is too long, the longest list loses its last quarter,
 * and „skrocone” says which lists were shortened and how to get all of one.
 */
function fit(value, max = LIMIT) {
  let text = JSON.stringify(value);
  if (text.length <= max) return text;
  const copy = JSON.parse(text);
  const totals = new Map(); // path → [the list, how long it was]
  for (let round = 0; round < 400 && text.length > max; round++) {
    const [longest] = listsOf(copy);
    if (!longest) break;
    const list = longest.holder[longest.key];
    if (!totals.has(longest.path)) totals.set(longest.path, [list, list.length]);
    list.length = Math.max(1, list.length - Math.max(1, Math.ceil(list.length / 4)));
    copy.skrocone = { jak_zobaczyc_calosc: 'dzial_panelu z nazwą działu', listy: Object.fromEntries([...totals].map(([path, [kept, total]]) => [path, `${kept.length} z ${total}`])) };
    text = JSON.stringify(copy);
  }
  if (text.length <= max) return text;
  return JSON.stringify({ skrocone: 'Za dużo na jedną odpowiedź – pytaj o działy osobno narzędziem dzial_panelu.', dzialy: Object.keys(value) });
}

/* ───────────── The tools ───────────── */
const CARD = 'Nic nie zmieniasz sam: pod Twoją odpowiedzią pojawi się karta z polami do poprawienia i przyciskiem – zmiana dzieje się dopiero, gdy właściciel kliknie i potwierdzi.';
const READY = (what) => `Karta „${what}” jest pod Twoją odpowiedzią. Napisz krótko, co się stanie po kliknięciu „Zrób to” (i że pola można poprawić).`;

const TOOLS = [
  {
    name: 'dzial_panelu',
    description:
      'Jeden dział panelu admina w całości – gdy stan_panelu pokazał listę skróconą (pole „skrocone”) albo potrzebujesz szczegółów. ' +
      'Działy to nazwy pól ze stan_panelu, m.in.: polaczenia (Discord, launcher, Hammer AI, płatności – czy działa i co kliknąć), partnerstwa (partnerzy i streamerzy), konkursy, sezon (30 poziomów: od kiedy do kiedy trwa, nagrody, ilu graczy, archiwum), hammer_boost (dostęp do aplikacji: kto ma, ceny), wydarzenia (losowe misje, ich plan, własne wydarzenia), polecane_serwery, ' +
      'motyw_sezonowy, ostatnie_ogloszenia, zamowienia, wiadomosci, galeria, kody_rabatowe, przedmioty_na_kod, sklep, plany_hammer_plus, oferty_i_subskrypcje (oferty za prawdziwe pieniądze i subskrypcje co miesiąc), gdzie_kliknac (czego nie robisz kartą i gdzie właściciel to kliknie).',
    strict: true,
    input_schema: object({ dzial: str('Nazwa działu, np. "partnerstwa" albo "polaczenia"') }),
  },
  {
    name: 'polecany_serwer',
    description:
      `Przygotuj dodanie serwera Minecraft do listy „Polecane serwery” w launcherze albo zdjęcie go z tej listy. ${CARD} ` +
      'Serwer partnera albo streamera trafia na listę sam z panelu (Discord → „Partnerzy i streamerzy”) – tu dodajesz tylko zwykłe polecane serwery. Aktualna lista: stan_panelu → polecane_serwery. ' +
      `Kolejności nie ustawiasz: serwery same ${featured.BUMP_EVERY} po kolei trafiają na górę listy w launcherze (stan_panelu → polecane_serwery → na_gorze).`,
    strict: true,
    input_schema: object({
      operacja: oneOf(['dodaj', 'usun'], 'dodaj albo usun'),
      nazwa: str(`Nazwa serwera (do ${featured.LIMITS.name} znaków); przy usun: nazwa albo adres tego, który ma zniknąć`),
      adres: str('Adres: host albo host:port, np. mc.example.pl (przy usun można "")'),
      opis: str(`Krótki opis dla graczy (do ${featured.LIMITS.description} znaków; przy usun: "")`),
      tagi: str(`Tagi po przecinku, np. "survival, pvp" (najwyżej ${featured.MAX_TAGS}; "" = bez tagów)`),
      wersja_minecrafta: str('Wersja Minecrafta serwera, np. "1.21.4" ("" = dowolna)'),
      loader: oneOf(['', ...featured.LOADERS], `Loader: ${featured.LOADERS.join(', ')} albo "" = dowolny`),
    }),
  },
  {
    name: 'motyw_sezonowy',
    description: `Przygotuj zmianę motywu sezonowego – świąteczny wygląd launchera, strony i serwera Discord. ${CARD} Aktualne ustawienie: stan_panelu → motyw_sezonowy.`,
    strict: true,
    input_schema: object({ tryb: oneOf([...season.MODES], 'auto = sam od 1 grudnia do 6 stycznia, christmas = świąteczny już teraz, normal = zwykły wygląd') }),
  },
];
const NAMES = new Set(TOOLS.map((t) => t.name));

/** One more sentence for Hammer AI's instructions (src/web/agentpanel.js – prompt). */
const PROMPT =
  'Panel admina znasz cały: stan_panelu mówi też o połączeniach (Discord, launcher, Hammer AI, płatności – „polaczenia”), partnerach i streamerach, konkursach, polecanych serwerach, motywie sezonowym, zamówieniach i wiadomościach; ' +
  'gdy lista jest skrócona (pole „skrocone”), weź cały dział narzędziem dzial_panelu. Kartą przygotujesz też polecany_serwer (dodanie albo usunięcie polecanego serwera) i motyw_sezonowy. ' +
  'Czego kartą nie zrobisz, jest w stan_panelu → gdzie_kliknac: powiedz właścicielowi dokładnie, którą zakładkę panelu otworzyć. Karty mają link „w panelu” do właściwej zakładki.';

function push(ctx, action) {
  if (ctx.actions.length >= require('./agentactions').MAX_ACTIONS + 2) return false;
  ctx.actions.push({ kind: 'panel', ...action });
  return true;
}
const FULL = 'Pod tą odpowiedzią jest już komplet kart – poproś właściciela, żeby najpierw kliknął albo pominął tamte.';

function prepareFeatured(input, ctx) {
  const h = hooksOf(ctx);
  if (!h?.featured?.list) return 'Lista polecanych serwerów jest teraz niedostępna – bot nie jest połączony z serwerem Discord.';
  const servers = h.featured.list();
  const names = () => servers.map((s) => `${s.name} (${s.address})`).join('; ') || 'lista jest pusta';
  const refresh = require('./connections').LAUNCHER_REFRESH.featured;
  if (input.operacja === 'usun') {
    const wanted = [oneLine(input.nazwa, 100), oneLine(input.adres, 100)].filter(Boolean).map((x) => x.toLowerCase());
    if (!wanted.length) return `Który serwer zdjąć z listy? Są: ${names()}.`;
    const exact = servers.filter((s) => wanted.includes(s.name.toLowerCase()) || wanted.includes(s.address.toLowerCase()) || wanted.includes(s.id));
    const close = exact.length ? exact : servers.filter((s) => wanted.some((w) => s.name.toLowerCase().includes(w) || s.address.toLowerCase().includes(w)));
    if (close.length !== 1) return `${close.length ? 'Pasuje kilka serwerów' : 'Nie ma takiego serwera na liście polecanych'}. Są: ${names()}. Zapytaj właściciela, o który chodzi.`;
    const [hit] = close;
    const partner = (hit.tags ?? []).some((t) => t === 'partner' || t === 'streamer');
    if (!push(ctx, { type: 'featured', op: 'remove', refresh, fields: { id: hit.id, name: hit.name, address: hit.address, partner } })) return FULL;
    return READY(`Zdejmij polecany serwer ${hit.name}`) + (partner ? ' To serwer partnera albo streamera: z listy w launcherze zniknie, jego karta na Discordzie zostaje (Panel admina → Discord → „Partnerzy i streamerzy”).' : '');
  }
  const name = oneLine(input.nazwa, 80);
  const description = oneLine(input.opis, 400);
  if (!name || name.length > featured.LIMITS.name) return `Serwer potrzebuje nazwy – od 1 do ${featured.LIMITS.name} znaków.`;
  if (!description || description.length > featured.LIMITS.description) return `Serwer potrzebuje krótkiego opisu dla graczy – od 1 do ${featured.LIMITS.description} znaków. Zaproponuj go albo zapytaj właściciela.`;
  let address;
  let tags;
  try {
    address = featured.parseAddress(input.adres);
    tags = featured.parseTags(input.tagi);
  } catch (err) {
    return String(err?.message ?? err).replace(/[*`]/g, '');
  }
  const loader = featured.LOADERS.includes(input.loader) ? input.loader : '';
  const mc = oneLine(input.wersja_minecrafta, 12);
  if (mc && !/^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/.test(mc)) return 'Wersję Minecrafta podaj jako same liczby, np. 1.21.4 – albo zostaw pustą.';
  const same = servers.find((s) => s.address === address);
  if (same) return `Serwer ${address} jest już na liście polecanych jako „${same.name}”.`;
  if (servers.length >= featured.MAX_SERVERS) return `Na liście polecanych jest już ${featured.MAX_SERVERS} serwerów – więcej się nie zmieści. Zaproponuj zdjęcie któregoś.`;
  if (!push(ctx, { type: 'featured', op: 'add', refresh, loaders: featured.LOADERS, fields: { name, address, description, tags: tags.join(', '), mc, loader } })) return FULL;
  return READY(`Polecany serwer ${name} (${address})`);
}

function prepareSeason(input, ctx) {
  if (!season.MODES.includes(input.tryb)) return 'Tryb: auto, christmas albo normal.';
  const saved = store.getSeason();
  if (saved.mode === input.tryb) return `Motyw sezonowy jest już ustawiony na „${season.LABELS[saved.mode]}” – nie ma czego zmieniać. Powiedz to właścicielowi.`;
  if (!push(ctx, { type: 'season', labels: { ...season.LABELS }, refresh: require('./connections').LAUNCHER_REFRESH.news, fields: { mode: input.tryb, before: saved.mode } })) return FULL;
  return READY(`Motyw sezonowy: ${season.LABELS[input.tryb]}`);
}

/** → the text for the model (a card may land on ctx.actions), or null when the tool is not one of these. */
function prepare(name, input, ctx) {
  switch (name) {
    case 'dzial_panelu': {
      const all = { ...require('./agentactions').panelState(ctx, { full: true }), ...state(ctx, { full: true }) };
      const key = oneLine(input.dzial, 40).toLowerCase().replace(/[^a-z_]/g, '');
      if (!Object.prototype.hasOwnProperty.call(all, key)) return `Nie ma działu „${oneLine(input.dzial, 40)}”. Działy: ${Object.keys(all).join(', ')}.`;
      return fit({ [key]: all[key] }, key === 'sklep' ? SHOP_LIMIT : LIMIT);
    }
    case 'polecany_serwer':
      return prepareFeatured(input, ctx);
    case 'motyw_sezonowy':
      return prepareSeason(input, ctx);
    default:
      return null;
  }
}

module.exports = { TOOLS, NAMES, PROMPT, WHERE, LIMIT, SHOP_LIMIT, prepare, state, fit, attach };
