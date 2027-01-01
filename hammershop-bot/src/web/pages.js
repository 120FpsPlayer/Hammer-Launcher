'use strict';

/**
 * The launcher's part of the website – one short page per subject (it used to be one long page):
 *
 *   start          /               the download button, the numbers, where to go next
 *   funkcje        /funkcje        three parts, one shown at a time: the launcher (the clips, 3 steps to play),
 *                                  #hammer-client (the client in the game) and #wyglad (themes, capes, cosmetics)
 *   hammer-plus    /hammer-plus    what Hammer+ gives, the plans, „Twoje kody”
 *   sezon          /sezon          the season that runs (or the next one, with a countdown): all 30 levels – drawn on every visit by
 *                                  src/web/seasonpage.js, its title and description too (Hammer Launcher's own site only)
 *   polecaj        /polecaj        „Zaproś znajomego”
 *   aktualnosci    /aktualnosci    the current version and the news
 *   ranking        /ranking        the FPS ranking: results of the launcher's FPS test that players sent (src/web/community.js)
 *   galeria        /galeria        players' screenshots sent from the launcher and approved by the team (src/web/community.js)
 *   konkurs        /konkurs        „Konkurs na zrzut ekranu”: the contest that runs, its entries and votes, past winners
 *                                  (Hammer Launcher's own site only – src/web/contests.js)
 *   glosowanie     /glosowanie     „Głosowanie”: what the players want next – the ideas, the results after voting, what won
 *                                  before (Hammer Launcher's own site only – src/web/polls.js)
 *   poradniki      /poradniki      „Poradniki”: short how-to pages for people coming from a search engine; every guide has an
 *                                  address of its own, /poradniki/<slug> (GUIDE_PAGES below, src/web/guides.js, the texts
 *                                  in web/pages/poradniki/ – Hammer Launcher's own site only)
 *   pomoc          /pomoc          frequent questions, where to get help
 *   kontakt        /kontakt        the contact form
 *   hammershop     /hammershop     HammerShop, the co-creator (Hammer Launcher's own site only)
 *   partnerzy      /partnerzy      the servers we have a partnership with, and under them our streamers – from the
 *                                  admin panel's „Partnerstwa” tab (Hammer Launcher's own site only; the cards are
 *                                  drawn here, see `partnerCards`)
 *   status         /status         „Status usług”: do Microsoft's sign-in, Mojang's downloads and Java, Modrinth and
 *                                  Fabric work now, 7 days of history, recent outages (Hammer Launcher's own site only –
 *                                  the checks run there, src/web/status.js; launcher.js draws it from GET /api/status)
 *   regulamin      /regulamin      the terms of service – the launcher, the site, the Discord, Hammer+ (Hammer Launcher's
 *                                  own site only; the TikTok app and the stores link to it, so the address stays)
 *   prywatnosc     /prywatnosc     the privacy policy – what each part collects, why, with whom, for how long (the same)
 *
 * Hammer Launcher's own site also has pages for one signed-in player, never in the sitemap and never indexed
 * (PERSONAL – src/web/profiles.js):
 *
 *   profil         /profil         „Mój profil”: the linked Minecraft accounts, their numbers, „O mnie”, the switches
 *   polacz         /profil/polacz  confirming a link the launcher started (?kod=<one-time code>)
 *   gracz          /u/<nick>       a player's public profile – drawn by src/web/profiles.js (playerPage), 404 when private
 *
 * On Hammer Launcher's own site (BOT_PROFILE=launcher) they are the site itself; on HammerShop's site the same pages
 * live under /launcher (/launcher/hammer-plus …) – BASE below is the only difference.
 *
 * The sources are in web/pages/ – outside web/public, so a browser can never fetch a raw file with both sites' parts
 * in it: layout.html (head, icons, header, footer) and one file per page with what goes into <main>. In them:
 *
 *   {{base}} {{home}}      '' and '/' on the launcher's own site, '/launcher' and '/launcher' on HammerShop's
 *   {{title}} …            the page's own title, description and address (see `render`)
 *   {{launch}}             the start page's „Oficjalny start” strip (config.launch – `launchStrip`), '' when there is none
 *   <!--shop-->…<!--/shop-->, <!--launcher-->…<!--/launcher-->   only on that site
 *   <!--contact-->…<!--/contact-->                               only when a contact address is set (config.contact.email)
 *   <!--tiktok-->…<!--/tiktok-->, {{tiktok}} {{tiktok_handle}}  only when config.brand.tiktok is a TikTok profile address
 *   data-nav="<page>"      on links: the current page's link gets aria-current="page"
 *
 * Addresses the one long page had (/launcher, /#plus, ?payment=return …) still work, and so do /hammer-client and
 * /wyglad, which were pages of their own for a while (MOVED): what the server can see is answered here (`resolve`),
 * a # is handled by the start page itself (web/public/assets/launcher-head.js).
 */

const fs = require('node:fs');
const path = require('node:path');
const profile = require('../lib/profile');
const config = require('../lib/config');
const { stampAssets, ASSET_REF } = require('./stamp');
const guides = require('./guides');

const DIR = path.join(__dirname, '..', '..', 'web', 'pages');
const BASE = profile.launcher ? '' : '/launcher';
const HOME = BASE || '/';
const BRAND = 'Hammer Launcher';
/** Loaded in the <head> of the pages that need something done before anything is drawn (web/public/assets/launcher-head.js). */
const HEAD_SCRIPT = '<script src="/assets/launcher-head.js"></script>';

/** title: what the tab and a shared link say; description: the line under it in a search result or on Discord. */
const PAGES = [
  {
    id: 'start', slug: '', file: 'start.html', head: HEAD_SCRIPT,
    title: profile.launcher ? 'Hammer Launcher – nasz własny launcher Minecrafta' : 'Hammer Launcher – launcher Minecrafta od HammerShop',
    ogTitle: 'Hammer Launcher – nasz własny launcher Minecrafta',
    description: 'Hammer Launcher – nasz własny launcher Minecrafta: instancje, ponad tysiąc modów z Modrinth, FPS boost jednym kliknięciem i własny klient w grze. Pobierz za darmo na Windows.',
  },
  {
    id: 'funkcje', slug: 'funkcje', file: 'funkcje.html', head: HEAD_SCRIPT,
    title: `Funkcje – ${BRAND}`,
    description: 'Co potrafi Hammer Launcher: instancje, ponad tysiąc modów z Modrinth i FPS boost jednym kliknięciem, Hammer Client w grze z Klimatami i efektami oraz garderoba, motywy i peleryny. Zobacz krótkie nagrania z launchera.',
  },
  {
    id: 'hammer-plus', slug: 'hammer-plus', file: 'hammer-plus.html',
    title: `Hammer+ – ${BRAND}`,
    description: 'Hammer+ to dodatek do Hammer Launchera: wszystkie peleryny, ubrania i dodatki ze Sklepu, złota ścieżka w Sezonie, motywy z ruchomym tłem, kopie światów i chmura ustawień. Kod dostajesz od razu po zakupie – tutaj i na Discordzie.',
  },
  {
    id: 'mlotki', slug: 'mlotki', file: 'mlotki.html', only: 'launcher',
    title: `Młotki – Sklep w launcherze – ${BRAND}`,
    description: 'Młotki to waluta Sklepu w Hammer Launcherze: kupujesz za nie ubrania, peleryny, skrzydła, czapki, zwierzaki, emotki i skórki przedmiotów – po jednej rzeczy, na zawsze. Gracze z Hammer+ dostają młotki codziennie.',
  },
  {
    id: 'sezon', slug: 'sezon', file: 'sezon.html', only: 'launcher',
    // (what a visitor reads comes from src/web/seasonpage.js: „Sezon 1 · Kuźnia Feniksa” – this is for a moment without its data)
    title: `Sezon – ${BRAND}`,
    description: 'Sezon w Hammer Launcherze: 30 poziomów za samo granie w Minecrafta, nagrody i odliczanie.',
  },
  {
    id: 'polecaj', slug: 'polecaj', file: 'polecaj.html',
    title: `Zaproś znajomego – ${BRAND}`,
    description: 'Wyślij znajomemu swój link do Hammer Launchera. Za każdego, kto pobierze z niego launcher i się w nim zaloguje, dostajesz 1 dzień Hammer+ za darmo.',
  },
  {
    id: 'aktualnosci', slug: 'aktualnosci', file: 'aktualnosci.html',
    title: `Aktualności – ${BRAND}`,
    description: 'Co nowego w Hammer Launcherze: aktualna wersja, lista zmian i ogłoszenia.',
  },
  {
    id: 'ranking', slug: 'ranking', file: 'ranking.html', only: 'launcher',
    title: `Ranking FPS – ${BRAND}`,
    description: 'Wyniki testu FPS z Hammer Launchera, wysłane przez graczy. Sprawdź, ile klatek Minecraft ma na Twojej karcie graficznej i porównaj się z innymi.',
  },
  {
    id: 'galeria', slug: 'galeria', file: 'galeria.html', only: 'launcher',
    title: `Galeria graczy – ${BRAND}`,
    description: 'Zrzuty ekranu z Minecrafta wysłane przez graczy Hammer Launchera – prosto z launchera, po sprawdzeniu przez nasz zespół.',
  },
  {
    id: 'konkurs', slug: 'konkurs', file: 'konkurs.html', only: 'launcher',
    title: `Konkurs na zrzut ekranu – ${BRAND}`,
    description: 'Konkurs na najlepszy zrzut ekranu z Minecrafta: zgłoś swój zrzut z galerii graczy, głosuj na innych i wygraj dni Hammer+.',
  },
  {
    id: 'glosowanie', slug: 'glosowanie', file: 'glosowanie.html', only: 'launcher',
    title: `Głosowanie – co dodać następne – ${BRAND}`,
    description: 'Gracze wybierają, co dodamy następne do Hammer Launchera i Hammer Clienta. Zaloguj się przez Discord, zaznacz swoje pomysły i zobacz wyniki.',
  },
  {
    id: 'poradniki', slug: 'poradniki', file: 'poradniki.html', only: 'launcher',
    title: `Poradniki do Minecrafta – FPS, mody, shadery – ${BRAND}`,
    description: 'Poradniki do Minecrafta po polsku: jak zwiększyć FPS, ile RAM-u przydzielić, jak zainstalować mody i shadery, jak grać ze znajomymi bez serwera i co zrobić, gdy gra się nie włącza.',
  },
  {
    id: 'pomoc', slug: 'pomoc', file: 'pomoc.html',
    title: `Pomoc i częste pytania – ${BRAND}`,
    description: 'Odpowiedzi na częste pytania o Hammer Launcher: pobieranie, instalacja, konto Microsoft, aktualizacje i Hammer+. Nie ma Twojego pytania? Napisz do nas.',
  },
  {
    id: 'kontakt', slug: 'kontakt', file: 'kontakt.html',
    title: `Kontakt – ${BRAND}`,
    description: 'Napisz do zespołu Hammer Launchera: pomoc z launcherem, Hammer+ i płatności, zgłoszenia błędów i współpraca. Odpiszemy na Twój e-mail.',
  },
  {
    id: 'hammershop', slug: 'hammershop', file: 'hammershop.html', only: 'launcher',
    title: 'HammerShop – współtwórca Hammer Launchera',
    description: 'HammerShop współtworzy Hammer Launcher. Na co dzień to sklep dla wszystkich, którzy prowadzą własny serwer Minecraft albo Discord: pluginy, skrypty, boty i serwery.',
  },
  {
    id: 'partnerzy', slug: 'partnerzy', file: 'partnerzy.html', only: 'launcher',
    title: `Partnerzy – ${BRAND}`,
    description: 'Serwery Discord i Minecraft, z którymi współpracuje Hammer Launcher. Dołącz do ich Discorda albo skopiuj adres serwera i graj – także prosto z launchera.',
  },
  {
    id: 'status', slug: 'status', file: 'status.html', only: 'launcher',
    title: `Status usług – ${BRAND}`,
    description: 'Czy działa logowanie Microsoft, pobieranie Minecrafta i Javy, mody z Modrinth i Fabric? Sprawdzamy to co 2–3 minuty – z historią z ostatnich 7 dni i listą awarii.',
  },
  {
    id: 'regulamin', slug: 'regulamin', file: 'regulamin.html', only: 'launcher',
    title: `Regulamin – ${BRAND}`,
    description: 'Regulamin Hammer Launchera, strony hammerclient.com, naszego Discorda i Hammer+: zasady korzystania, zakupy, odstąpienie od umowy, reklamacje i treści od graczy.',
  },
  {
    id: 'prywatnosc', slug: 'prywatnosc', file: 'prywatnosc.html', only: 'launcher',
    title: `Polityka prywatności – ${BRAND}`,
    description: 'Jakie dane zbiera Hammer Launcher, strona hammerclient.com i nasz bot na Discordzie, po co, komu je powierzamy, jak długo je trzymamy i jakie masz prawa.',
  },
].filter((p) => !p.only || p.only === profile.name);

/** What an address that is no page gets (status 404). */
const NOT_FOUND = { id: 'nie-ma', slug: null, file: '404.html', title: `Nie ma takiej strony – ${BRAND}`, description: 'Pod tym adresem nic nie ma. Wróć na stronę główną Hammer Launchera.', missing: true };

/** The signed-in player's own pages (Hammer Launcher's own site only): not in the sitemap, never indexed. */
const PERSONAL = profile.launcher
  ? [
      { id: 'profil', slug: 'profil', file: 'profil.html', personal: true, title: `Mój profil – ${BRAND}`, description: 'Twój profil gracza w Hammer Launcherze: połączone konta Minecraft, czas gry, wyniki FPS, zrzuty ekranu i Hammer+.' },
      // where Stripe sends whoever paid in the app Hammer Boost (src/web/boostpay.js) – not a page to find, the app is not on the site yet
      { id: 'boost', slug: 'boost', file: 'boost.html', personal: true, title: 'Hammer Boost – dostęp', description: 'Płatność za dostęp do Hammer Boost.' },
      { id: 'polacz', slug: 'profil/polacz', file: 'polacz.html', personal: true, title: `Połącz konto Minecraft – ${BRAND}`, description: 'Połącz swoje konto Minecraft z Discordem – link z Hammer Launchera działa 10 minut.' },
    ]
  : [];
/** A player's public profile (/u/<nick>): a Minecraft nick, as Mojang allows them. */
const PLAYER = /^\/u\/([A-Za-z0-9_]{1,16})$/;

/** „Poradniki” (Hammer Launcher's own site only): one page per guide, /poradniki/<slug>; `nav`: the menu marks „Poradniki”. */
const GUIDE_PAGES = profile.launcher
  ? guides.GUIDES.map((g) => ({ id: `poradnik-${g.slug}`, slug: `poradniki/${g.slug}`, guide: g, nav: 'poradniki', title: `${g.title} – ${BRAND}`, ogTitle: g.title, description: g.description, updated: g.updated }))
  : [];

const EVERY = [...PAGES, ...GUIDE_PAGES, ...PERSONAL];
const byId = new Map(EVERY.map((p) => [p.id, p]));
const bySlug = new Map(EVERY.map((p) => [p.slug, p]));
/** Addresses that were pages of their own and are parts of a page now: the old address → [the page, its part]. */
const MOVED = new Map([['hammer-client', ['funkcje', 'hammer-client']], ['wyglad', ['funkcje', 'wyglad']]]);

/** The address of a page: pathOf('hammer-plus') → '/hammer-plus' (or '/launcher/hammer-plus'); the start page for an unknown one. */
const pathOf = (id) => {
  const page = byId.get(id);
  return page?.slug ? `${BASE}/${page.slug}` : HOME;
};

/**
 * Which page an address is: { page } – one of PAGES, or NOT_FOUND for an address in the launcher's part of the site
 * that is nothing; { redirect, hash } – an old address and where it lives now (hash: the part of that page, when it
 * is one); { player: nick } – a public profile (/u/<nick>, the server asks src/web/profiles.js); null – not the
 * launcher's (the shop's own page, a file …). On the launcher's own site every address that is no file belongs to it.
 */
function resolve(pathname) {
  const clean = String(pathname).replace(/\/+$/, '') || '/';
  /** A page's address by its slug: the page, a part of a page it has become, or nothing. */
  const bySlugOrMoved = (slug) => {
    if (bySlug.has(slug)) return { page: bySlug.get(slug) };
    if (MOVED.has(slug)) return { redirect: pathOf(MOVED.get(slug)[0]), hash: MOVED.get(slug)[1] };
    return { page: NOT_FOUND };
  };
  if (profile.launcher) {
    if (clean === '/') return { page: byId.get('start') };
    // The page's old addresses: installed launchers, Discord cards and bookmarks open /launcher (#plus, #polecaj).
    if (['/launcher', '/launcher.html', '/index.html'].includes(clean)) return { redirect: HOME };
    const old = /^\/launcher\/([a-z0-9-]+)$/.exec(clean);
    if (old) {
      const hit = bySlugOrMoved(old[1]);
      return hit.page && !hit.page.missing ? { redirect: pathOf(hit.page.id) } : hit;
    }
    if (clean.startsWith('/assets/')) return null;
    if (clean === '/profil/polacz') return { page: byId.get('polacz') };
    if (clean.startsWith('/poradniki/')) return { page: bySlug.get(clean.slice(1)) ?? NOT_FOUND };
    const player = PLAYER.exec(clean);
    if (player) return { player: player[1] };
    return /^\/[a-z0-9-]+$/.test(clean) ? bySlugOrMoved(clean.slice(1)) : { page: NOT_FOUND };
  }
  if (clean === BASE) return { page: byId.get('start') };
  if (clean === '/launcher.html') return { redirect: HOME };
  if (!clean.startsWith(`${BASE}/`)) return null;
  return bySlugOrMoved(clean.slice(BASE.length + 1));
}

/**
 * Where a Discord sign-in may come back to (?next=<name>): every page by its id, plus launcher (the start page) and
 * download (the start page, which then starts the download itself). A fixed list – never an address from outside.
 */
function signInTargets() {
  return { ...Object.fromEntries(EVERY.map((p) => [p.id, pathOf(p.id)])), launcher: HOME, download: `${HOME}?download=1` };
}

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const https = (url) => (/^https:\/\/[^\s"<>]+$/.test(String(url ?? '')) ? String(url) : '');

/** The TikTok profile from config.brand.tiktok – only a https://www.tiktok.com/@name address counts ('' otherwise). */
const tiktokUrl = () => {
  const url = https(config.brand?.tiktok).replace(/\/+$/, '');
  return /^https:\/\/(www\.)?tiktok\.com\/@[\w.]{2,24}$/.test(url) ? url : '';
};
/** „@hammerlauncherclient” – the name on the profile's links. */
const tiktokHandle = () => (tiktokUrl().match(/@[\w.]+$/) ?? [''])[0];

/** <!--name-->…<!--/name-->: kept (without the markers) when on, cut out when off. */
function blocks(html, on) {
  for (const [name, keep] of Object.entries(on)) {
    html = keep ? html.replace(new RegExp(`<!--/?${name}-->`, 'g'), '') : html.replace(new RegExp(`<!--${name}-->[\\s\\S]*?<!--/${name}-->`, 'g'), '');
  }
  return html;
}

/**
 * <!--since 3.0.1-->…<!--/since-->: what came with that launcher is on the page once it is PUBLISHED (shop.js waiting) – so the bot can
 * be deployed before it. Without any published launcher (a fresh copy of the site) everything is shown.
 * <!--count hat-->40<!--/count-->: how many things of that kind the Sklep has for everybody right now (what waits for its launcher is not counted).
 */
function published(html) {
  const shop = require('./shop');
  return html
    .replace(/<!--since (\d+\.\d+\.\d+)-->([\s\S]*?)<!--\/since-->/g, (all, version, text) => (shop.waiting(version) ? '' : text))
    .replace(/<!--count (\w+)-->(\d*)<!--\/count-->/g, (all, kind, written) => String(shop.FOR_SALE.filter((e) => e.kind === kind && shop.onShelf(e)).length || written));
}

/** What is only for one of the two sites (see the top of this file) – also used for the admin panel's page. */
const forProfile = (html) => blocks(html, { shop: profile.shop, launcher: profile.launcher });

// ── „Oficjalny start”: the premiere date on the start page (config.launch – Polish time) ──
const ZONE = 'Europe/Warsaw';
const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** config.launch, checked → { date: 'YYYY-MM-DD', time: 'HH:MM' | '', label: '6 grudnia 2026' } | null (nothing set). */
function launchDay(launch = config.launch) {
  const date = String(launch?.date ?? '').trim();
  const time = String(launch?.time ?? '').trim();
  if (!date) return null;
  const [, y, m, d] = DATE.exec(date) ?? [];
  const real = y && new Date(Date.UTC(+y, m - 1, +d)).toISOString().slice(0, 10) === date; // no 31 February
  if (!real || (time && !TIME.test(time))) throw new Error(`"launch": data ${JSON.stringify(date)}${time ? ` i godzina ${JSON.stringify(time)}` : ''} – wpisz datę jako RRRR-MM-DD (np. 2026-12-06) i godzinę jako GG:MM (np. 18:00) albo "".`);
  return { date, time, label: `${+d} ${MONTHS[m - 1]} ${y}` };
}

/** What day and time it is in Poland: { day: 'YYYY-MM-DD', time: 'HH:MM' }. */
function polishNow(now) {
  const parts = require('../lib/intl').dateParts(now, 'en-GB', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Calendar days from one 'YYYY-MM-DD' to another (a clock change on the way does not matter). */
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00Z`) - Date.parse(`${from}T00:00Z`)) / 86_400_000);

/**
 * What the strip says at `now` → { today: true } on the day (from its hour, when one is set), { today: false, when }
 * before it (when: „za 17 dni”, „jutro”, „jutro o 18:00”, „dziś o 18:00”), null without a date or once the day is over.
 */
function launchState(launch = config.launch, now = Date.now()) {
  const day = launchDay(launch);
  if (!day) return null;
  const at = polishNow(now);
  const days = daysBetween(at.day, day.date);
  if (days < 0) return null;
  if (days === 0 && (!day.time || at.time >= day.time)) return { ...day, today: true };
  const hour = day.time ? ` o ${day.time}` : '';
  // 1 day is „jutro”; from 2 on Polish says „dni” (2 dni, 5 dni, 22 dni).
  return { ...day, today: false, when: days === 0 ? `dziś${hour}` : days === 1 ? `jutro${hour}` : `za ${days} dni` };
}

/**
 * The strip in the start page's hero, drawn on the server (the page is never cached): '' when there is nothing to
 * show. data-* lets launcher.js move it on while the page stays open (the next day, the hour of the premiere).
 */
function launchStrip(launch = config.launch, now = Date.now()) {
  let state;
  try {
    state = launchState(launch, now);
  } catch (err) {
    if (!launchStrip.warned) console.warn(`🌐 Strona: ${err.message} Pasek „Oficjalny start” jest ukryty.`);
    launchStrip.warned = true;
    return '';
  }
  if (!state) return '';
  const data = `data-date="${state.date}" data-time="${state.time}" data-now="${now}"`; // data-now: the server's clock – a visitor's may be wrong
  const iso = `${state.date}${state.time ? `T${state.time}` : ''}`;
  if (state.today) return `<p class="launch today" id="launch" ${data}><span class="launch-ico" aria-hidden="true">🚀</span><span class="launch-text"><b>Startujemy dziś!</b></span></p>`;
  return `<p class="launch" id="launch" ${data}><span class="launch-ico" aria-hidden="true">🚀</span><span class="launch-text">Oficjalny start: <b><time datetime="${iso}">${state.label}</time></b></span><span class="launch-when">${state.when}</span></p>`;
}

// ── „Partnerzy”: one card per partner, then the section „Streamerzy” with one card per streamer (src/features/partners.js
// publicList, the kind „streamer”) – plain HTML, no inline style (the CSP) ──
const PLACE = '\u0000partners\u0000'; // where the cards go – put in last, after the page's own replacements
const SEASON_PLACE = '\u0000season\u0000'; // … and for the season (src/web/seasonpage.js – names from the panel are in it)
const PLAYER_PLACE = '\u0000player\u0000'; // the same for a public profile's card (src/web/profiles.js playerPage)

/** A picture address a card may show: the site's own logo files (/partnerzy/logo/…) or https. */
const picture = (url) => (/^\/partnerzy\/logo\/[a-z0-9-]+\.(png|jpg|gif|webp)$/.test(String(url ?? '')) ? String(url) : https(url));

/** "1 osoba", "3 osoby", "1250 osób" on the Discord button's line. */
const people = (n) => `${require('../lib/intl').numberFormat('pl-PL').format(n)} ${n === 1 ? 'osoba' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'osoby' : 'osób'}`;

/**
 * A partner description long enough to fold on the page (the site script folds it to six lines with „Pokaż cały opis”).
 * The description is written with Discord's markdown – the page shows it as the same formatting (src/lib/discordMarkdown.js).
 */
const long = (text) => String(text).length > 280 || String(text).split('\n').length > 5;

const STREAM_ICONS = { twitch: 'i-twitch', youtube: 'i-youtube', kick: 'i-kick', tiktok: 'i-tiktok' };
const STREAM_ON = { twitch: 'na Twitchu', youtube: 'na YouTubie', kick: 'na Kicku', tiktok: 'na TikToku' };
/** A streamer of their own (the kind) – shown in the section „Streamerzy”, not among the partner servers. */
const ownStreamer = (p) => p.kind === 'streamer';

/**
 * The cards, or – before the first partnership – a friendly word about how to become one. The partners first; the
 * streamers under them in a section of their own, with the same card (their streams come first on it, and the names
 * are one heading level down – the section has the <h2>).
 */
function partnerCards(list = []) {
  if (!list.length) {
    return [
      '<div class="empty-card reveal">',
      '<span class="ti"><svg class="ico" aria-hidden="true"><use href="#i-users"/></svg></span>',
      '<h2>Pierwsi partnerzy już niedługo</h2>',
      `<p>Na razie nie mamy jeszcze partnerów. Prowadzisz serwer Discord albo Minecraft, a&nbsp;może streamujesz, i&nbsp;chcesz z&nbsp;nami współpracować? Napisz do nas – w&nbsp;formularzu wybierz temat „Współpraca”.</p>`,
      `<div class="cta center"><a class="btn primary" href="${BASE}/kontakt"><svg class="ico" aria-hidden="true"><use href="#i-send"/></svg>Napisz do nas</a><a class="btn ghost" href="#" data-discord target="_blank" rel="noopener" hidden><svg class="ico" aria-hidden="true"><use href="#i-discord"/></svg>Nasz Discord</a></div>`,
      '</div>',
    ].join('');
  }
  const card = (p) => {
    const own = ownStreamer(p);
    const h = own ? 'h3' : 'h2';
    const image = picture(p.image);
    const logo = image
      ? `<img class="partner-logo" src="${esc(image)}" alt="" width="64" height="64" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
      : `<span class="partner-logo none" aria-hidden="true">${esc(Array.from(p.name)[0]?.toUpperCase() ?? '?')}</span>`;
    const streams = (p.streams ?? []).filter((s) => STREAM_ICONS[s.platform] && https(s.url));
    const pills = { discord: p.invite ? '<span class="pill">Discord</span>' : '', minecraft: p.address ? '<span class="pill gold">Minecraft</span>' : '', stream: own || streams.length ? '<span class="pill stream">Streamer</span>' : '' };
    const kinds = (own ? [pills.stream, pills.discord, pills.minecraft] : [pills.discord, pills.minecraft, pills.stream]).join('');
    const join = https(p.invite)
      ? `<a class="btn primary small" href="${esc(https(p.invite))}" target="_blank" rel="noopener nofollow"><svg class="ico" aria-hidden="true"><use href="#i-discord"/></svg>Dołącz na Discorda</a>${p.members ? `<span class="partner-members">${esc(people(p.members))} na serwerze</span>` : ''}`
      : '';
    const version = [p.mc && p.mcTo ? `${p.mc} – ${p.mcTo}` : p.mc, p.loader ? p.loader[0].toUpperCase() + p.loader.slice(1) : null].filter(Boolean).join(' · ');
    const ip = p.address
      ? `<div class="partner-ip"><span class="partner-ip-label">Adres serwera${version ? ` · ${esc(version)}` : ''}</span><div class="partner-ip-row"><code>${esc(p.address)}</code><button class="btn small" type="button" data-copy="${esc(p.address)}" aria-label="Kopiuj adres serwera ${esc(p.address)}">Kopiuj IP</button></div></div>`
      : '';
    // 🎥 Streamer: a button per channel; one that is live now (the bot's last check, at most a few minutes old) glows.
    const live = streams.filter((s) => s.live);
    const watch = streams.length
      ? `<div class="partner-streams"><span class="partner-ip-label">${live.length ? `<span class="live-dot" aria-hidden="true"></span>Na żywo ${esc(live.map((s) => STREAM_ON[s.platform]).join(' i '))}` : 'Streamy'}</span><div class="partner-stream-row">${streams
          .map((s) => `<a class="btn small partner-stream st-${s.platform}${s.live ? ' on-air' : ''}" href="${esc(https(s.url))}" target="_blank" rel="noopener nofollow"${s.live ? ` aria-label="${esc(s.label)} – teraz na żywo"` : ''}><svg class="ico" aria-hidden="true"><use href="#${STREAM_ICONS[s.platform]}"/></svg>${esc(s.label)}${s.live ? '<span class="partner-live">na żywo</span>' : ''}</a>`)
          .join('')}</div></div>`
      : '';
    const server = join ? `<div class="partner-join">${join}</div>` : '';
    return `<article class="partner-card reveal${own ? ' is-streamer' : ''}${live.length ? ' is-live' : ''}"><div class="partner-head">${logo}<div class="partner-title"><${h}>${esc(p.name)}</${h}><p class="partner-kinds">${kinds}</p></div></div><p class="partner-desc${long(p.description) ? ' long' : ''}">${require('../lib/discordMarkdown').toHtml(p.description)}</p>${long(p.description) ? '<button type="button" class="partner-more" aria-expanded="false" hidden>Pokaż cały opis</button>' : ''}${own ? `${watch}${server}` : `${server}${watch}`}${ip}</article>`;
  };
  const partners = list.filter((p) => !ownStreamer(p));
  const streamers = list.filter(ownStreamer);
  const onAir = streamers.filter((p) => (p.streams ?? []).some((s) => s.live)).length;
  const parts = [];
  if (partners.length) parts.push(`<div class="partners">${partners.map(card).join('')}</div>`);
  if (streamers.length) {
    const eyebrow = onAir
      ? `<p class="eyebrow stream on-air"><span class="live-dot" aria-hidden="true"></span>Teraz na żywo: ${onAir}</p>`
      : '<p class="eyebrow stream"><svg class="ico" aria-hidden="true"><use href="#i-play"/></svg>Streamy</p>';
    parts.push(
      `<div class="sec-head partners-sec reveal" id="streamerzy">${eyebrow}<h2>Streamerzy</h2><p class="sub">Streamerzy, którzy grają z&nbsp;Hammer Launcherem. Wpadnij na ich kanały – a&nbsp;gdy ktoś jest właśnie na żywo, jego karta świeci na czerwono.</p></div>`,
      `<div class="partners">${streamers.map(card).join('')}</div>`,
    );
  }
  return `${parts.join('')}<p class="partners-apply reveal">Prowadzisz serwer, streamujesz albo nagrywasz filmy i&nbsp;chcesz z&nbsp;nami działać? <a href="${BASE}/kontakt">Napisz do nas</a> – w&nbsp;formularzu wybierz temat „Współpraca”.</p>`;
}

/**
 * A page as the browser gets it: the layout around the page's own part, for this site, with its title, description
 * and address (origin: the site's public address – canonical and the link preview want whole addresses), the current
 * page's link marked and every /assets/… address stamped. page: one of PAGES, PERSONAL or NOT_FOUND – or a public
 * profile's page (path: its address; card: its HTML, already escaped). partners: the „Partnerzy” page's list.
 */
/** „Motyw sezonowy” (panel → Komunikat): 'christmas' or null – the public pages follow it, the panel and Hammer AI don't. */
function seasonNow(now = Date.now()) {
  try {
    return require('../lib/season').current(require('./store').getSeason().mode, now);
  } catch {
    return null;
  }
}

/** The „Sezon” page as it is now – null when its data cannot be read (the page then says so itself). */
function seasonView(now) {
  try {
    return require('./seasonpage').view(now);
  } catch (err) {
    console.warn('🌐 Strona: sezon:', err?.message ?? err);
    return null;
  }
}

function render(page, origin = '', { now = Date.now(), partners = [], season = seasonNow(now), card = '' } = {}) {
  const read = (file) => fs.readFileSync(path.join(DIR, file), 'utf8');
  const festive = season === 'christmas';
  const partner = config.partner ?? {};
  const contact = String(config.contact?.email ?? '').trim();
  // „Sezon”: its name is the page's title, for search engines and shared links too
  const run = page.id === 'sezon' ? seasonView(now) : null;
  const values = {
    title: esc(run ? `${run.title} – ${BRAND}` : page.title),
    og_title: esc(run?.title ?? page.ogTitle ?? page.title),
    description: esc(run?.description ?? page.description),
    og_image: run?.image ?? '/assets/launcher/og.jpg',
    og_alt: esc(run?.image ? `${run.title} – ${BRAND}` : 'Hammer Launcher – graj więcej, kombinuj mniej'),
    season_page: run ? SEASON_PLACE : '',
    canonical: esc(`${origin}${page.missing ? HOME : page.path ?? pathOf(page.id)}`),
    origin: esc(origin),
    robots: page.missing || page.personal ? '<meta name="robots" content="noindex">' : '',
    head: page.guide ? guides.headHtml(page.guide, origin, BASE) : page.head ?? '',
    page: page.id,
    next: page.missing ? 'start' : page.next ?? page.id, // where "Zaloguj przez Discord" in the header comes back to
    base: BASE,
    home: HOME,
    contact: esc(contact),
    partner_url: esc(https(partner.url) || 'https://hammershop.pl'),
    partner_discord: esc(https(partner.discord)),
    // config.brand.tiktok – the official TikTok profile: header menu, footer, contact and news pages
    tiktok: esc(tiktokUrl()),
    tiktok_handle: esc(tiktokHandle()),
    launch: page.id === 'start' ? launchStrip(config.launch, now) : '', // „Oficjalny start” (only the start page has the place for it)
    partners: page.id === 'partnerzy' ? PLACE : '',
    player: page.id === 'gracz' ? PLAYER_PLACE : '',
    // Christmas: the hammer in the Santa hat (logo, tab icon), snow and the lights under the header (launcher.css)
    season: festive ? ' data-season="christmas"' : '',
    xmas: festive ? '-xmas' : '',
  };
  if (page.id === 'start' && profile.launcher) values.guides_top = guides.topHtml().replaceAll('{{base}}', BASE);
  if (page.id === 'poradniki') Object.assign(values, { guides: guides.listHtml().replaceAll('{{base}}', BASE), guide_groups: guides.GROUPS.map((g) => `<a href="#${g.id}">${esc(g.name)}</a>`).join('') });
  let html = read('layout.html').replace('{{main}}', () => (page.guide ? guides.pageHtml(page.guide) : read(page.file)));
  html = blocks(forProfile(published(html)), { contact: Boolean(contact), 'partner-discord': Boolean(values.partner_discord), tiktok: Boolean(values.tiktok) });
  html = html.replace(/\{\{([a-z_]+)\}\}/g, (token, name) => (name in values ? values[name] : token));
  html = html.replace(/ data-nav="([a-z0-9-]+)"/g, (attr, id) => (id === page.id ? ' aria-current="page"' : id === page.nav ? ' aria-current="true"' : ''));
  html = html.replace(ASSET_REF, (url) => stampAssets(url));
  // „Do zdobycia”: a title whose rule the owner changed in /admin → „Przedmioty” says what it asks for now
  if (page.id === 'funkcje' && profile.launcher) html = html.replace(/(<span data-earn="(title_[a-z]+)">)[^<]*/g, (all, tag, id) => { const how = require('./titles').publicHow(id, now); return how ? `${tag}${esc(how)}` : all; });
  // What people typed in the panel goes in last: nothing in it is taken for a page marker or an /assets/ address.
  if (page.id === 'gracz') return html.replace(PLAYER_PLACE, () => card);
  if (run) return html.replace(SEASON_PLACE, () => run.html);
  return page.id === 'partnerzy' ? html.replace(PLACE, () => partnerCards(partners)) : html;
}

/** robots.txt of the launcher's own site: everything but the admin panel, Hammer AI, the API and the players' own pages. */
const robots = (origin) => `User-agent: *\nDisallow: /admin\nDisallow: /agent\nDisallow: /api/\nDisallow: /join\nDisallow: /r/\nDisallow: /profil\nDisallow: /u/\n\nSitemap: ${origin}/sitemap.xml\n`;

/** sitemap.xml: the pages, with whole addresses. */
function sitemap(origin) {
  const urls = [...PAGES, ...GUIDE_PAGES].map((p) => `  <url><loc>${esc(`${origin}${pathOf(p.id)}`)}</loc>${p.updated ? `<lastmod>${p.updated}</lastmod>` : ''}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

module.exports = { PAGES, GUIDE_PAGES, PERSONAL, NOT_FOUND, BASE, HOME, DIR, pathOf, resolve, signInTargets, render, forProfile, robots, sitemap, launchDay, launchState, launchStrip, partnerCards };
