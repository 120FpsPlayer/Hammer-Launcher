'use strict';

/**
 * What /build posts on the Hammer Launcher server (BOT_PROFILE=launcher) – the cards of its own channels. content.js
 * asks here first; keys this file does not know (verify, rules, roles, tickets, leaderboard) are posted the way the
 * shop server posts them, with the launcher's texts from config.launcher.json and regulamin-launcher.md.
 */

const { ButtonStyle } = require('discord.js');
const config = require('../lib/config');
const { env } = require('../env');
const { ce, COLORS } = require('../lib/theme');
const { ts } = require('../lib/utils');
const { container, text, divider, btn, linkBtn, row, header, v2 } = require('../lib/v2');
const { slash } = require('../lib/commandsPl');

const card = (c) => ({ payload: v2(c) });
const buttons = (...list) => row(...list.filter(Boolean));
const site = () => (env.web.publicUrl ? env.web.publicUrl : null);
const open = (x, type, label, icon, style = ButtonStyle.Secondary) => (config.getType(type) ? btn(`ticket:open:${type}`, label, ce(x.guild, icon), style) : null);

function welcome(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('logo')} Witamy w ${x.brand}\n${config.brand.tagline ?? ''}\n\n` +
      `Pierwszy raz tutaj? Zweryfikuj się na ${x.ch('verify')}, przeczytaj ${x.ch('rules')} i pobierz launcher na ${x.ch('launcher')}. ` +
      'Każdego nowego członka witamy właśnie tutaj. 🧡',
    x.icon,
  );
  c.addActionRowComponents(buttons(x.link('launcher', 'Pobierz launcher', 'download'), x.link('tickets', 'Pomoc', 'ticket'), x.link('plus', 'Hammer+', 'star')));
  return card(c);
}

function information(x, build) {
  const about = container(COLORS.brand);
  header(about, `# ${x.E('logo')} O ${x.brand}\n${config.brand.about ?? ''}`, x.icon);
  about.addSeparatorComponents(divider());
  about.addTextDisplayComponents(
    text(
      `### ${x.E('sparkles')} Co potrafi launcher?\n` +
        `> ${x.E('folder')} **Wszystko w jednym miejscu** – instancje, światy, serwery, skórki i zrzuty ekranu\n` +
        `> ${x.E('flame')} **FPS boost jednym kliknięciem** – pamięć, Java i mody wydajnościowe dobrane pod Twój komputer\n` +
        `> ${x.E('box')} **Ponad tysiąc modów** – mody, paczki, tekstury i shadery z Modrinth\n` +
        `> ${x.E('sparkles')} **Hammer Client w grze** – własne menu, edytor HUD, waypointy i zoom\n` +
        `> ${x.E('group')} **Znajomi i wspólna gra** – widać, kto gra, a do jego świata dołączasz jednym kliknięciem, bez serwera\n` +
        `> ${x.E('refresh')} **Aktualizuje się sam** – nowe wersje ogłaszamy na ${x.ch('updates')}\n` +
        '-# Wersja beta · za darmo · Windows 10 i 11 · potrzebny oryginalny Minecraft: Java Edition',
    ),
  );
  const aboutButtons = [x.link('launcher', 'Pobierz launcher', 'download'), x.link('plus', 'Hammer+', 'star')];
  if (build?.invite) aboutButtons.push(linkBtn(build.invite, 'Zaproś znajomych', ce(x.guild, 'share')));
  about.addActionRowComponents(buttons(...aboutButtons));

  const guide = container(COLORS.brand);
  guide.addTextDisplayComponents(text(`# ${x.E('hash')} Przewodnik po kanałach\nGdzie co znajdziesz na **${x.brand}**.`));
  guide.addSeparatorComponents(divider());
  guide.addTextDisplayComponents(
    text(
      `### ${x.E('home')} Zacznij tutaj\n` +
        `> ${x.ch('rules')} – zasady serwera i launchera\n> ${x.ch('announcements')} – oficjalne ogłoszenia\n> ${x.ch('roles')} – role i powiadomienia\n` +
        `### ${x.E('rocket')} Launcher\n` +
        `> ${x.ch('launcher')} – pobierz launcher\n> ${x.ch('updates')} – nowe wersje i lista zmian\n> ${x.ch('news')} – aktualności, które widać też w launcherze\n` +
        `> ${x.ch('plus')} – Hammer+: co daje i jak go zdobyć\n> ${x.ch('faq')} – szybkie odpowiedzi\n` +
        (x.url('status') ? `> ${x.ch('status')} – czy logowanie i pobieranie teraz działają\n` : '') +
        `### ${x.E('cart')} HammerShop\n> ${x.ch('hammershop')} – HammerShop, nasz współtwórca\n` +
        (x.url('partnerships') ? `### ${x.E('group')} Partnerstwa\n> ${x.ch('partnerships')} – nasi partnerzy i jak zostać jednym z nich\n` : '') +
        (x.url('streamers') ? `### 🎥 Streamerzy\n> ${x.ch('streamers')} – nasi streamerzy i jak zostać jednym z nich\n` : '') +
        `### ${x.E('ticket')} Pomoc\n` +
        `> ${x.ch('tickets')} – otwórz ticket\n> ${x.ch('bugs')} – jak zgłosić błąd\n> ${x.ch('suggestions')} – Twoje pomysły na nowe funkcje\n` +
        `### ${x.E('chat')} Społeczność\n` +
        `> ${x.ch('chat')} · ${x.ch('servers')} · ${x.ch('giveaways')} · ${x.ch('leaderboard')}`,
    ),
  );

  const team = container(COLORS.brand);
  team.addTextDisplayComponents(
    text(
      `# ${x.E('shield')} Nasz zespół\nLudzie, dzięki którym **${x.brand}** działa.\n` +
        `> ${x.role('founder')} · ${x.role('coowner')}\n> ${x.role('developer')} – tworzy launcher i Hammer Client\n` +
        `> ${x.role('support')} – odpowiada na tickety i pytania\n> ${x.role('tester')} – testuje nowe wersje przed wydaniem`,
    ),
  );
  team.addSeparatorComponents(divider());
  team.addTextDisplayComponents(
    text(`-# ${x.E('warning')} Nasz zespół **nigdy** nie prosi o hasło, kod z e-maila ani dane karty i nie wysyła „launchera” w wiadomości prywatnej. Nie wiesz, czy ktoś jest z zespołu? Sprawdź jego role.`),
  );

  const contact = container(COLORS.brand);
  contact.addTextDisplayComponents(
    text(
      `# ${x.E('mail')} Kontakt\nNajszybciej skontaktujesz się z nami przez ticket na ${x.ch('tickets')} – prywatny kanał z naszym zespołem.\n` +
        `> ${x.E('question')} **Launcher nie działa?** → ticket **Pomoc z launcherem**\n> ${x.E('warning')} **Znalazłeś błąd?** → ticket **Zgłoś błąd** (jak: ${x.ch('bugs')})\n` +
        `> ${x.E('star')} **Pytanie o Hammer+?** → ticket **Hammer+ i płatności**\n` +
        (config.contact?.email ? `> ${x.E('mail')} **Wolisz e-mail?** → **${config.contact.email}**${site() ? ' albo formularz na naszej stronie' : ''}\n` : '') +
        `-# ${config.shop.supportHours ? `Godziny pracy: ${config.shop.supportHours}` : ''}`,
    ),
  );
  contact.addActionRowComponents(
    buttons(open(x, 'support', 'Napisz do pomocy', 'mail', ButtonStyle.Primary), x.link('tickets', 'Wszystkie rodzaje ticketów', 'ticket'), site() && config.contact?.email ? linkBtn(`${site()}/kontakt`, 'Kontakt na stronie', ce(x.guild, 'mail')) : null),
  );

  // Rekrutacja switched off with /tickety: the card says so and its button is grey.
  const hiringOff = require('../tickets/typestate').isOff(x.guild.id, config.getType('apply'));
  const hiring = container(hiringOff ? COLORS.muted : COLORS.brand);
  hiring.addTextDisplayComponents(
    text(
      hiringOff
        ? `# ${x.E('person')} Dołącz do zespołu\n⛔ **Rekrutacja jest teraz zamknięta** – nie przyjmujemy podań.\n-# Gdy ruszy, ogłosimy to na ${x.ch('announcements')}.`
        : `# ${x.E('person')} Dołącz do zespołu\nSzukamy osób, które chcą pomagać graczom i rozwijać launcher: support, moderacja, testy.\n` +
            '> ✅ 16+ i dobry polski\n> ✅ Kilka godzin w tygodniu\n> ✅ Cierpliwość, uczciwość i chęć pomocy\n' +
            '-# Złóż podanie przyciskiem poniżej – czytamy każde zgłoszenie.',
    ),
  );
  const apply = open(x, 'apply', hiringOff ? 'Rekrutacja zamknięta' : 'Złóż podanie', 'pencil', hiringOff ? ButtonStyle.Secondary : ButtonStyle.Success);
  hiring.addActionRowComponents(buttons(hiringOff ? apply?.setDisabled(true) : apply));

  return [{ banner: 'discord' }, card(about), { banner: 'channels' }, card(guide), { banner: 'staff' }, card(team), { banner: 'contact' }, card(contact), { banner: 'join-us' }, card(hiring)];
}

function announcements(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('sparkles')} ${x.brand} już działa!\nWitamy w domu naszego launchera. 🧡\n\n` +
      `> ${x.E('download')} Pobierz launcher na ${x.ch('launcher')}\n> ${x.E('rocket')} Nowe wersje ogłaszamy na ${x.ch('updates')}\n` +
      `> ${x.E('bell')} Odbierz role z powiadomieniami na ${x.ch('roles')}, żeby nie przegapić żadnej nowości`,
    x.icon,
  );
  c.addTextDisplayComponents(text(`-# Zespół ${x.brand} · ${ts(Date.now(), 'D')}`));
  return card(c);
}

function updates(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('rocket')} Aktualizacje\nTutaj ogłaszamy **każdą nową wersję** ${x.brand} razem z listą zmian.\n` +
        `> ${x.E('refresh')} Zainstalowany launcher aktualizuje się sam – niczego nie musisz pobierać ponownie\n` +
        `> ${x.E('download')} Pierwsza instalacja: ${x.ch('launcher')}\n` +
        `-# Chcesz ping przy każdej wersji? Odbierz rolę ${x.role('pingUpdates', 'Aktualizacje')} na ${x.ch('roles')}.`,
    ),
  );
  return card(c);
}

function news(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('bell')} Aktualności\nWiadomości od zespołu – **te same, które widzisz na ekranie głównym launchera**: wydarzenia, zmiany, zapowiedzi.\n` +
        `-# Nowe wersje launchera znajdziesz na ${x.ch('updates')}, a ważne ogłoszenia serwera na ${x.ch('announcements')}.`,
    ),
  );
  return card(c);
}

function plus(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('star')} Hammer+\nDodatek dla tych, którzy chcą **więcej wyglądu i wygody**. Nie daje żadnej przewagi w grze – a wszystko, co w launcherze jest darmowe, zostaje darmowe.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('sparkles')} Co dostajesz\n` +
        // The same perks as the website's Hammer+ page (web/pages/hammer-plus.html).
        `> ${x.E('brush')} Motywy launchera z ruchomym tłem (np. Nether i End), własne kolory i tła\n> ${x.E('camera')} Własne tło menu w grze\n` +
        `> ${x.E('crown')} Zestaw wyglądu w cenie: 4 peleryny i po 4 skrzydła, aureole, czapki i smugi – widzą je gracze z Hammer Client\n` +
        `> ${x.E('sparkles')} Zwierzak u boku – Lisek, Smoczek, Duszek albo Pszczółka\n> ${x.E('star')} 4 emotki w grze (machanie, taniec, oklaski, radość), 4 nieba i po 4 skórki miecza, kilofa i łuku\n` +
        `> ${x.E('cart')} Wszystko inne w Sklepie launchera – ruchome peleryny, emotki w duecie i resztę – za młotki o połowę taniej, plus darmowe młotki codziennie\n` +
        `> ${x.E('star')} Znaczek Hammer+ (młotek z plusem) przed nickiem na liście graczy (Tab)\n> ${x.E('diamond')} Ranga **💎 Hammer+** na naszym Discordzie – bot daje ją sam po zakupie albo po wklejeniu kodu w launcherze (z włączoną aplikacją Discord), na czas działania kodu\n` +
        `> ${x.E('folder')} Kopie światów: launcher robi je sam, a wczorajszą wersję przywracasz jednym kliknięciem\n> ${x.E('cloud')} Chmura: ustawienia launchera na każdym komputerze\n> ${x.E('person')} Biblioteka na 200 skórek i zestawy skórek`,
    ),
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('card')} Jak go zdobyć\n` +
        `> **1.** Wejdź na stronę launchera i wybierz plan Hammer+${site() ? '' : ' (adres podamy w ogłoszeniach)'}\n` +
        '> **2.** Zaloguj się przez Discorda i wpisz swój **nick w Minecraft**\n' +
        '> **3.** Zapłać online przez Stripe (np. kartą, Apple Pay albo Google Pay) – kod pojawi się od razu na stronie i w wiadomości prywatnej od bota\n' +
        '> **4.** W launcherze: **Hammer+ → „Mam kod”** → wklej kod\n' +
        `> ${x.E('gift')} **Zaproś znajomego** – +1 dzień Hammer+ za każdego, kto z Twojego linku pobierze launcher i się w nim zaloguje (link masz na stronie launchera)\n` +
        `-# Kod działa na koncie Minecraft, dla którego go kupisz. Coś poszło nie tak? Ticket **Hammer+ i płatności** na ${x.ch('tickets')}.`,
    ),
  );
  c.addActionRowComponents(buttons(site() ? linkBtn(`${site()}/hammer-plus`, 'Kup Hammer+', ce(x.guild, 'star')) : null, open(x, 'plus', 'Pomoc z Hammer+', 'ticket')));
  return card(c);
}

function faq(x) {
  const qa = [
    ['Skąd pobrać launcher?', `Tylko z naszej strony – przycisk jest na ${x.ch('launcher')}. Zaloguj się przez Discorda, a pobieranie ruszy samo. Nie uruchamiaj „launchera”, którego ktoś wysłał Ci prywatnie.`],
    ['Windows ostrzega przy instalacji. Czy to bezpieczne?', 'Tak. W wersji beta instalator nie ma jeszcze płatnego certyfikatu wydawcy, dlatego SmartScreen pokazuje okno „System Windows ochronił ten komputer”. Kliknij **Więcej informacji → Uruchom mimo to**.'],
    ['Przeglądarka albo Defender blokuje pobieranie', 'To fałszywy alarm – Windows nie zna jeszcze nowego instalatora. Przeglądarka: przy pliku **⋯ → Zachowaj → Pokaż więcej → Zachowaj mimo to**. Defender: **Zabezpieczenia Windows → Ochrona przed wirusami i zagrożeniami → Historia ochrony** → instalator Hammer Launchera → **Akcje → Zezwól**.'],
    ['Czy potrzebuję oryginalnego Minecrafta?', 'Tak – Minecraft: Java Edition na koncie Microsoft. Logujesz się oficjalną stroną Microsoftu w oknie launchera. Kont nieoryginalnych nie obsługujemy.'],
    ['Jak działają aktualizacje?', `Launcher sam pobiera nową wersję w tle i instaluje ją, gdy go zamkniesz. O każdej wersji piszemy na ${x.ch('updates')}.`],
    ['Gra nie startuje albo się wysypuje', `Otwórz w launcherze **Konsola → Wyślij logi** i wyślij nam link w tickecie **Pomoc z launcherem** na ${x.ch('tickets')}. Podaj wersję Minecrafta i listę modów.`],
    ['Jak zwiększyć FPS?', 'Zakładka **Optymalizacja** → **Zoptymalizuj wszystko**. Launcher dobierze pamięć, ustawienia Javy i mody wydajnościowe. Wynik sprawdzisz **Testem FPS**.'],
    ['Co daje Hammer+ i jak go aktywować?', `Wygląd i wygodę – bez przewagi w grze. Wszystko opisaliśmy na ${x.ch('plus')}. Kod wpisujesz w launcherze: **Hammer+ → „Mam kod”**.`],
    ['Jak dostać Hammer+ za darmo?', 'Zaproś znajomych: na stronie launchera (strona **Polecaj**) masz swój link. Za każdego znajomego, który pobierze z niego launcher i zaloguje się w nim swoim kontem Minecraft, dostajesz **+1 dzień Hammer+**. Dni się sumują – 10 znajomych to 10 dni.'],
    ['Mam pomysł na nową funkcję', `Super – napisz go na ${x.ch('suggestions')}. Czytamy wszystkie.`],
    require('../tickets/typestate').isOff(x.guild.id, config.getType('apply'))
      ? ['Czy mogę dołączyć do zespołu?', `Teraz nie prowadzimy rekrutacji. Gdy ruszy, ogłosimy to na ${x.ch('announcements')}.`]
      : ['Czy mogę dołączyć do zespołu?', `Jasne – otwórz ticket **Rekrutacja** na ${x.ch('tickets')}.`],
  ];
  const c = container(COLORS.brand);
  header(c, `# ${x.E('question')} Najczęściej zadawane pytania\nNie ma tu Twojego pytania? Otwórz ticket na ${x.ch('tickets')}.`, x.icon);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(qa.map(([q, a]) => `**${x.E('arrow_right')} ${q}**\n> ${a}`).join('\n\n')));
  return card(c);
}

/**
 * #📶 status: what the channel is for. The messages themselves come from the bot when something stops working
 * (src/features/statusalarm.js) – this card stays on top and explains them.
 */
const plNum = (n) => String(n).replace('.', ',');
const speed = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${plNum((ms / 1000).toFixed(1))} s`);
const STATE_COLOR = { down: COLORS.danger, degraded: COLORS.warning, ok: COLORS.success };

/**
 * What works right now (src/web/status.js) – the live part of #📶 status's card. src/features/statusalarm.js keeps the
 * card the newest message of the channel and edits it after every round of checks. → { overall, text }
 */
function statusNow() {
  const monitor = require('../web/status');
  const j = monitor.json();
  const last = monitor.lastRound();
  const names = (state) => j.components.filter((c) => c.state === state).map((c) => c.label);
  const down = names('down');
  const slow = names('degraded');
  const stale = j.updatedAt && Date.now() - j.updatedAt > 4 * j.everyMs; // the checks have not run for a while
  const head = !j.updatedAt
    ? '### ⏳ Pierwsze sprawdzenie za chwilę'
    : stale
      ? '### ⏳ Dawno nie sprawdzaliśmy – to, co niżej, może być nieaktualne'
      : down.length
        ? `### 🔴 ${down.length === 1 ? 'Nie działa' : 'Nie działają'}: ${down.join(', ')}\n-# Co możesz zrobić – w wiadomości bota nad tą kartą.`
        : slow.length
          ? `### 🟡 Działa, ale wolniej: ${slow.join(', ')}`
          : '### ✅ Wszystko działa';
  const lines = j.components.map((c) => {
    const day = c.uptime24h == null ? '' : ` · 24 h: ${plNum(c.uptime24h)}%`;
    const answers = c.latencyMs == null ? '' : `odpowiada w ${speed(c.latencyMs)}`;
    if (c.state === 'down') return `🔴 **${c.label}** – nie działa${c.since ? ` od ${ts(c.since, 'R')}` : ''}${day}`;
    if (c.state === 'degraded') return `🟡 **${c.label}** – działa, ale wolno${answers ? ` (${answers})` : ''}${day}`;
    if (c.state === 'ok') return `✅ **${c.label}** – działa${answers ? ` · ${answers}` : ''}${day}`;
    return `⚪ **${c.label}** – jeszcze nie sprawdzone`;
  });
  const foot = [
    j.updatedAt ? `-# Ostatnie sprawdzenie: ${ts(j.updatedAt, 'R')} · awarię zgłaszamy dopiero, gdy potwierdzi się kilka razy z rzędu.` : null,
    last && !last.counted ? `-# ⚠️ Sprawdzenie ${ts(last.at, 'R')} się nie liczy – zawiódł internet po naszej stronie, nie usługi. Kolejne za 2–3 minuty.` : null,
    j.updatedAt ? '-# Czas – jak szybko odpowiada serwer usługi · 24 h – ile sprawdzeń z ostatniej doby się udało.' : null,
  ].filter(Boolean);
  return { overall: !j.updatedAt || stale ? 'unknown' : j.overall, text: [head, lines.join('\n'), ...foot].join('\n') };
}

function status(x) {
  let now = null;
  try {
    now = statusNow();
  } catch (err) {
    console.warn('[status] karta:', err?.message ?? err); // the card without the live part rather than no card
  }
  const c = container(STATE_COLOR[now?.overall] ?? COLORS.brand);
  header(
    c,
    `# 📶 Status usług\nHammer Launcher loguje Cię przez **Microsoft**, pobiera Minecrafta i Javę od **Mojang**, a mody z **Modrinth** i **Fabric**. ` +
      'Sprawdzamy te usługi co 2–3 minuty – gdy któraś przestanie działać, bot napisze o tym **tutaj, sam**.',
    x.icon,
  );
  c.addSeparatorComponents(divider());
  if (now) {
    c.addTextDisplayComponents(text(now.text));
    c.addSeparatorComponents(divider());
  }
  c.addTextDisplayComponents(
    text(
      `### ${x.E('info')} Co znaczą wiadomości na tym kanale\n` +
        '> 📶 **Ta karta** – zawsze na samym dole kanału, odświeża się sama po każdym sprawdzeniu.\n' +
        '> 🔴 **Nie działa** – awaria po stronie Microsoftu, Mojang, Modrinth albo Fabric, nie Twojego komputera. Piszemy, od kiedy trwa i co możesz zrobić.\n' +
        '> ✅ **Naprawione** – ta sama wiadomość zmienia się, gdy wszystko znowu działa, a bot dopisuje pod nią krótką odpowiedź.\n' +
        `### ${x.E('question')} Nie możesz się zalogować albo nic się nie pobiera?\n` +
        '> **1.** Spójrz na tę kartę albo na stronę statusu – przy awarii nie reinstaluj launchera, tylko poczekaj\n' +
        '> **2.** Wszystko działa, a u Ciebie nie? Sprawdź internet i antywirus, a potem uruchom launcher ponownie\n' +
        `> **3.** Dalej nic? Otwórz ticket **Pomoc z launcherem** na ${x.ch('tickets')}\n` +
        '-# Tutaj pisze tylko bot – pytania zadawaj na czacie albo w tickecie.',
    ),
  );
  const links = [site() ? linkBtn(`${site()}/status`, 'Status na stronie', '📶') : null, open(x, 'support', 'Pomoc z launcherem', 'question')].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

function bugs(x) {
  const c = container(COLORS.brand);
  header(c, `# ${x.E('warning')} Zgłoś błąd\nLauncher jest w wersji beta – każde dobre zgłoszenie to szybsza poprawka. Dziękujemy, że pomagasz! 🧡`, x.icon);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      '### Najszybciej: z launchera\n' +
        '> Kliknij **Zgłoś błąd** pod menu po lewej (albo w **Konsoli**, albo w komunikacie po crashu gry). Launcher sam dołączy wersje, dane komputera i logi bez danych logowania, a my otworzymy Ci ticket – jeśli podasz swoją nazwę na Discordzie, bot najpierw zapyta Cię w DM, czy to Ty.\n' +
        '### Piszesz tutaj? Co nam najbardziej pomaga\n' +
        '> **1.** Wersja launchera (lewy dolny róg okna) oraz wersja Minecrafta i loader instancji\n' +
        '> **2.** Co robisz **krok po kroku** i co się wtedy dzieje\n' +
        '> **3.** Log: w launcherze **Konsola → Wyślij logi** – wklej link, który dostaniesz\n' +
        '> **4.** Zrzut ekranu, jeśli coś źle wygląda\n' +
        `-# Lukę w bezpieczeństwie zgłoś **tylko** ticketem – nigdy publicznie. Pomysły na nowe funkcje: ${x.ch('suggestions')}.`,
    ),
  );
  c.addActionRowComponents(buttons(open(x, 'bug', 'Zgłoś błąd', 'warning', ButtonStyle.Primary), open(x, 'support', 'Pomoc z launcherem', 'question')));
  return card(c);
}

function suggestions(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('sparkles')} Propozycje\nCzego brakuje Ci w launcherze albo w Hammer Client? Napisz tutaj.\n` +
        '> 💡 Jeden pomysł = jedna wiadomość – łatwiej o nim rozmawiać\n> 👍 Podoba Ci się czyjś pomysł? Zostaw reakcję\n> 🔍 Sprawdź, czy ktoś już tego nie zaproponował\n' +
        `-# Błędy zgłaszaj ticketem (${x.ch('bugs')}). Czytamy wszystko, ale nie każdy pomysł da się zrealizować.`,
    ),
  );
  return card(c);
}

function giveaways(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('gift')} Giveawaye\nRegularnie rozdajemy tutaj Hammer+ i inne nagrody.\n` +
        '> 🎉 Kliknij **Dołącz** pod giveawayem, żeby wziąć udział\n> 🏆 Zwycięzcy są losowani automatycznie, gdy skończy się czas\n' +
        '> 🎁 Zwycięzcy odbierają nagrodę przez ticket **Odbierz nagrodę** w ciągu 48 godzin\n' +
        `-# Chcesz ping przy każdym giveawayu? Odbierz rolę ${x.role('pingGiveaways', 'Giveawaye')} na ${x.ch('roles')}.`,
    ),
  );
  return card(c);
}

function boosters(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('diamond')} Boosterzy serwera\nBoost dla ${x.brand} odblokowuje lepszy serwer dla wszystkich – dziękujemy! 🧡\n` +
        `### ${x.E('gift')} Nagrody dla boosterów\n` +
        '> 🚀 Ranga **Booster** na górze listy członków – bot daje ją sam, zaraz po boostcie\n> 🧡 Nasza dozgonna wdzięczność\n' +
        '-# Ogłoszenia o boostach pojawiają się na tym kanale.',
    ),
  );
  return card(c);
}

/** #hammershop – our co-creator's own channel (config.launcher.json → partner: name, url, discord invite). */
function hammershop(x) {
  const p = config.partner ?? {};
  const name = p.name || 'HammerShop';
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# 🤝 ${name} – nasz współtwórca\n` +
        `**${name}** współtworzy ${x.brand} – razem budujemy launcher, z którego korzystasz. ` +
        'Na co dzień to sklep dla wszystkich, którzy prowadzą własny serwer Minecraft albo Discord.',
    ),
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('cart')} Co znajdziesz w ${name}\n` +
        `> ${x.E('box')} **Pluginy** – gotowe dodatki na serwer Minecraft\n` +
        `> ${x.E('gear')} **Skrypty** – automaty, które robią robotę za Ciebie\n` +
        `> ${x.E('chat')} **Boty Discord** – dla Twojej społeczności\n` +
        `> ${x.E('rocket')} **Serwery** – i wiele więcej, oferta ciągle rośnie`,
    ),
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('info')} Kto za co odpowiada\n` +
        `> ${x.E('logo')} **${x.brand}**, Hammer Client i Hammer+ – pomagamy tutaj, na ${x.ch('tickets')}\n` +
        `> ${x.E('cart')} **Zakupy w ${name}** – obsługuje zespół ${name}, u siebie\n` +
        `-# W launcherze masz skrót do ${name} na ekranie **Graj**.`,
    ),
  );
  const links = [p.url ? linkBtn(p.url, `Odwiedź ${name}`, ce(x.guild, 'cart')) : null, p.discord ? linkBtn(p.discord, `Discord ${name}`, ce(x.guild, 'chat')) : null].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

/**
 * #współpraca – the start of the 🤝 PARTNERSTWA category: what a partnership is and how to ask for one. The partners'
 * own channels follow it (src/features/partners.js makes them from the admin panel's „Partnerstwa” tab).
 */
function partnerships(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# 🤝 Partnerstwa\nWspółpracujemy z serwerami, które lubimy – na Discordzie i w Minecrafcie. ` +
      'Każdy partner z serwerem Discord ma w tej kategorii swój kanał z przyciskiem „Dołącz do serwera”, a serwery Minecraft naszych partnerów znajdziesz też w launcherze, w **Polecanych serwerach**.',
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('pencil')} Jak zostać partnerem?\n` +
        `> **1.** Napisz do nas – ${site() && config.contact?.email ? 'przez formularz kontaktowy na stronie (temat **Współpraca**) albo ' : ''}ticketem **🤝 Partnerstwo** na ${x.ch('tickets')}\n` +
        '> **2.** Opowiedz o swoim serwerze: link do Discorda albo adres serwera Minecraft i ilu macie graczy\n' +
        `> **3.** Odpiszemy – a gdy się dogadamy, Twój serwer pojawi się tutaj i w launcherze, a Ty dostaniesz rangę ${x.role('partner', '🤝 Partner')}\n` +
        `> 🎥 **Streamujesz?** Podaj też swój Twitch, YouTube, Kick albo TikTok – dostaniesz rangę ${x.role('streamer', '🎥 Streamer')}, a gdy wejdziesz na live, bot da znać na Twoim kanale\n` +
        `-# Nowe partnerstwa ogłaszamy na ${x.ch('announcements')}.`,
    ),
  );
  const links = [
    site() && config.contact?.email ? linkBtn(`${site()}/kontakt`, 'Napisz do nas', ce(x.guild, 'mail')) : null,
    site() ? linkBtn(`${site()}/partnerzy`, 'Wszyscy partnerzy', ce(x.guild, 'group')) : null,
    x.link('tickets', 'Tickety', 'ticket'),
  ].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

/**
 * #o-streamerach – the start of the 🎥 STREAMERZY category: who the streamers are, what their channels show and how
 * to become one. The streamers' own channels follow it (src/features/partners.js makes them from the admin panel's
 * „Partnerstwa” tab, the kind „Streamer”).
 */
function streamersInfo(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# 🎥 Streamerzy\nTwórcy, u których zobaczysz **${x.brand}** na żywo. ` +
      'Każdy streamer ma w tej kategorii swój kanał: linki do streamów, a jeśli ma własny serwer Discord albo Minecraft – także zaproszenie i adres.',
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      '### 🔴 Na żywo\n' +
        '> Gdy streamer zacznie stream na Twitchu, YouTubie albo Kicku, na jego kanale pojawi się informacja **„🔴 na żywo”** z linkiem do streama\n' +
        '> Gdy stream się skończy, bot sam ją usunie – na kanale zawsze widać, kto gra właśnie teraz\n' +
        `### ${x.E('pencil')} Jak zostać streamerem?\n` +
        `> **1.** Napisz do nas – ${site() && config.contact?.email ? 'przez formularz kontaktowy na stronie (temat **Współpraca**) albo ' : ''}ticketem **🤝 Partnerstwo** na ${x.ch('tickets')}\n` +
        '> **2.** Podaj linki do swoich kanałów: Twitch, YouTube, Kick albo TikTok – wystarczy jeden\n' +
        '> **3.** Masz własny serwer Discord albo Minecraft? Dopisz zaproszenie i adres – pokażemy je na Twoim kanale\n' +
        `> **4.** Odpiszemy – a gdy się dogadamy, dostaniesz tu swój kanał i rangę ${x.role('streamer', '🎥 Streamer')}\n` +
        `-# Nowych streamerów ogłaszamy na ${x.ch('announcements')}.`,
    ),
  );
  const links = [
    site() && config.contact?.email ? linkBtn(`${site()}/kontakt`, 'Napisz do nas', ce(x.guild, 'mail')) : null,
    site() ? linkBtn(`${site()}/partnerzy#streamerzy`, 'Nasi streamerzy', '🎥') : null,
    x.link('tickets', 'Tickety', 'ticket'),
  ].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

function staff(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('shield')} Poradnik zespołu\nWszystko, czego potrzebujesz, żeby prowadzić **${x.brand}**.\n` +
        `## ${x.E('chat')} Cały zespół (${x.role('support', 'Support')} i wyżej)\n` +
        `### ${x.E('ticket')} Tickety\n> Przejmij ticket, zanim odpowiesz · gotowe odpowiedzi wysyłasz przez \`${slash('reply')}\` (prośba o log, o wersję, jak wpisać kod Hammer+…)\n` +
        '> Przy błędzie zawsze poproś o **wersję launchera, wersję Minecrafta i log** (Konsola → Wyślij logi)\n' +
        '> Asystent AI odpowiada pierwszy – gdy zawoła zespół albo gracz poprosi o człowieka, wchodzisz Ty\n' +
        '> Kod Hammer+ nie działa albo problem z płatnością → zawołaj admina, kody wystawiają tylko admini\n' +
        `> Transkrypcje trafiają na ${x.ch('transcripts')}, każda akcja na ${x.ch('ticketLogs')}\n` +
        `### ${x.E('shield')} Porządek na serwerze\n> **Wyciszenie:** prawy przycisk na osobie → **Przerwa** (Timeout) → wybierz czas, np. 10 minut albo 1 dzień\n` +
        '> **Spam albo obraźliwa wiadomość:** najedź na nią → ⋯ → **Usuń wiadomość**\n' +
        `> Wiadomości zablokowane przez AutoMod widzisz na ${x.ch('automodLogs', '#logi-automod')}\n` +
        '> Raid, wyrzucenie albo ban → zawołaj admina\n' +
        `## ${x.E('crown')} Admini (${x.role('founder', 'CEO')}, ${x.role('coowner', 'Co-CEO')}, ${x.role('developer', 'Developer')})\n` +
        `### ${x.E('star')} Hammer+\n> \`${slash('hammerplus grant')}\` – kod dla nicku (sprawdzany w Mojang) · \`${slash('hammerplus check')}\` – czyj jest kod i do kiedy działa · \`${slash('hammerplus list')}\`\n` +
        '> Kod kupiony na stronie przychodzi graczowi sam (strona + DM). Zły nick albo kod nie działa → sprawdź kod, w razie potrzeby wystaw nowy\n' +
        `### ${x.E('rocket')} Launcher i strona\n> Panel admina na stronie${site() ? ` (${site()}/admin)` : ''}: **aktualności** i **komunikat** widoczne w launcherze, **wersje launchera**, cennik Hammer+, polecane serwery\n` +
        `> Nowe wersje i aktualności z panelu pojawiają się same na ${x.ch('updates')} i ${x.ch('news')} · \`${slash('launcher')}\` pokazuje aktualną wersję · \`${slash('featured add')}\` – polecane serwery\n` +
        `> **Partnerstwa** – zakładka w panelu: wpisujesz Discord i/lub serwer Minecraft partnera, bot robi mu kanał w 🤝 PARTNERSTWA i dodaje serwer do polecanych w launcherze · rodzaj **Streamer** – kanał w 🎥 STREAMERZY z linkami do streamów\n` +
        `### ${x.E('gift')} Społeczność i bezpieczeństwo\n> \`${slash('giveaway start')}\` · \`${slash('giveaway end')}\` · \`${slash('giveaway reroll')}\` · \`${slash('announce')}\` – ładne ogłoszenie z opcjonalnym banerem i pingiem · \`${slash('lockdown')}\` / \`${slash('unlock')}\` – blokada serwera przy raidzie\n` +
        `### ${x.E('refresh')} Zmiana tekstów\n> Edytuj \`config.launcher.json\` albo \`regulamin-launcher.md\`, uruchom bota ponownie i użyj \`${slash('build')} tylko:panels\` – każda karta zaktualizuje się na miejscu\n` +
        `### ${x.E('warning')} Złote zasady (wszyscy)\n> Nigdy nie proś o hasła ani dane karty · nie wysyłaj plików na DM · zachowuj kulturę · w razie wątpliwości zapytaj ${x.role('founder', 'CEO')} albo ${x.role('coowner', 'Co-CEO')}`,
    ),
  );
  return card(c);
}

/**
 * The messages for one "post" key on the Hammer Launcher server – null for a key that is posted like on the shop
 * server. x: content.js's context (channels, roles, emojis); build: the server's build record.
 */
function postsFor(key, x, build) {
  switch (key) {
    case 'welcome':
      return [{ banner: 'welcome' }, welcome(x)];
    case 'information':
      return information(x, build);
    case 'announcements':
      return [{ banner: 'announcements' }, announcements(x)];
    case 'launcher':
      return [{ banner: 'launcher' }, card(require('../features/launcherinfo').card(x.guild))];
    case 'updates':
      return [{ banner: 'updates' }, updates(x)];
    case 'news':
      return [{ banner: 'whats-new' }, news(x)];
    case 'plus':
      return [{ banner: 'plus' }, plus(x)];
    case 'faq':
      return [{ banner: 'faq' }, faq(x)];
    case 'status':
      return [status(x)];
    case 'bugs':
      return [{ banner: 'bugs' }, bugs(x)];
    case 'suggestions':
      return [{ banner: 'suggestions' }, suggestions(x)];
    case 'giveaways':
      return [{ banner: 'giveaways' }, giveaways(x)];
    case 'boosters':
      return [{ banner: 'boosters' }, boosters(x)];
    case 'hammershop':
      return [{ banner: 'hammershop' }, hammershop(x)];
    case 'partnerships':
      return [partnerships(x)];
    case 'streamers':
      return [streamersInfo(x)];
    case 'staff':
      return [{ banner: 'staff' }, staff(x)];
    default:
      return null;
  }
}

module.exports = { postsFor };
