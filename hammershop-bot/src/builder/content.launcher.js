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
  c.addActionRowComponents(buttons(x.link('launcher', 'Pobierz launcher', 'download'), x.link('tickets', 'Pomoc', 'ticket'), x.link('plus', 'Hammer+ i Sklep', 'star')));
  return card(c);
}

/**
 * „Zaproś znajomego” in one sentence – the same reward wherever Discord names it (#hammer-plus-i-młotki, the FAQ, #pobierz):
 * a day of Hammer+ per friend, or młotki for a player whose Hammer+ is forever (src/features/referrals.js).
 */
const REFERRAL =
  '+1 dzień Hammer+ za każdego znajomego, który z Twojego linku pobierze launcher i się w nim zaloguje – a gdy masz już Hammer+ **na zawsze**, zamiast dnia dostajesz **+20 młotków** 🔨 za każdego takiego znajomego';

function information(x, build) {
  const about = container(COLORS.brand);
  header(about, `# ${x.E('logo')} O ${x.brand}\n${config.brand.about ?? ''}`, x.icon);
  about.addSeparatorComponents(divider());
  about.addTextDisplayComponents(
    text(
      `### ${x.E('sparkles')} Co potrafi launcher?\n` +
        `> ${x.E('folder')} **Wszystko w jednym miejscu** – instancje (każda ma swoją stronę), światy, serwery, skórki i zrzuty ekranu; **Szukaj** pod Ctrl+K znajdzie każdą stronę i ustawienie, a światy i instancje przeniesiesz z Lunar Client, Dawn, Modrinth, CurseForge i innych\n` +
        `> ${x.E('flame')} **FPS boost jednym kliknięciem** – pamięć, Java i mody wydajnościowe dobrane pod Twój komputer z raportem, co się zmieniło; do tego **Ulepszenia gry**, **Skaner modów**, **Test FPS**, **Test internetu** i **Tryb laptopa** na baterii\n` +
        `> ${x.E('box')} **Ponad tysiąc modów** – mody, paczki, tekstury i shadery z Modrinth\n` +
        `> ${x.E('sparkles')} **Hammer Client w grze** – ponad 120 darmowych modułów: **Powtórki 3D**, **hologram budowli**, klimaty, efekty, własne niebo, emotki i edytor HUD\n` +
        `> ${x.E('group')} **Znajomi, czat i wspólna gra** – piszesz ze znajomymi i w grupach, także w trakcie gry, dołączasz jednym kliknięciem, a swój świat otwierasz znajomym bez serwera\n` +
        `> ${x.E('home')} **Mój serwer** – własny serwer Minecraft za darmo, na Twoim komputerze: pluginy, mody i stały adres dla znajomych\n` +
        `> ${x.E('mlotek')} **Sklep z młotkami** – ubrania, peleryny, skrzydła, zwierzaki, aury i emotki kupujesz po jednej rzeczy, na zawsze\n` +
        `> ${x.E('refresh')} **Aktualizuje się sam** – o nowej wersji powie Ci sam launcher, a listę zmian znajdziesz na ${x.ch('updates')}\n` +
        '-# Za darmo · Windows 10 i 11 · potrzebny oryginalny Minecraft: Java Edition',
    ),
  );
  const aboutButtons = [x.link('launcher', 'Pobierz launcher', 'download'), x.link('plus', 'Hammer+ i Sklep', 'star')];
  if (build?.invite) aboutButtons.push(linkBtn(build.invite, 'Zaproś znajomych', ce(x.guild, 'share')));
  about.addActionRowComponents(buttons(...aboutButtons));

  const guide = container(COLORS.brand);
  guide.addTextDisplayComponents(text(`# ${x.E('hash')} Przewodnik po kanałach\nGdzie co znajdziesz na **${x.brand}**.`));
  guide.addSeparatorComponents(divider());
  guide.addTextDisplayComponents(
    text(
      `### ${x.E('home')} Zacznij tutaj\n` +
        `> ${x.ch('rules')} – zasady serwera i launchera\n> ${x.ch('announcements')} – oficjalne ogłoszenia\n> ${x.ch('roles')} – kto jest kim i role z pingami: ogłoszenia, giveawaye, aktualizacje, partnerzy, Sklep i wydarzenia (wybierzesz je też na priv, zaraz po weryfikacji)\n` +
        `### ${x.E('rocket')} Launcher\n` +
        `> ${x.ch('launcher')} – pobierz launcher i poznaj Hammer Client\n> ${x.ch('updates')} – nowe wersje i lista zmian\n> ${x.ch('news')} – aktualności, które widać też w launcherze\n` +
        `> ${x.ch('plus')} – Hammer+, Sklep i młotki 🔨: co dają i jak je zdobyć\n` +
        `> ${x.ch('offers')} – co dziś jest w Sklepie: okazja dnia, nowe oferty, paczki młotków i przeceny\n${x.url('events') ? `> ${x.ch('events')} – misje za młotki, sezon i wydarzenia: co się teraz dzieje\n` : ''}> ${x.ch('faq')} – szybkie odpowiedzi\n` +
        (x.url('status') ? `> ${x.ch('status')} – czy logowanie i pobieranie teraz działają\n` : '') +
        `### ${x.E('cart')} HammerShop\n> ${x.ch('hammershop')} – HammerShop, nasz współtwórca\n` +
        `### ${x.E('ticket')} Pomoc\n` +
        `> ${x.ch('tickets')} – otwórz ticket (zrzuty ekranu i linki wyślesz w nim bez problemu)\n> ${x.ch('bugs')} – jak zgłosić błąd\n> ${x.ch('suggestions')} – Twoje pomysły na nowe funkcje\n` +
        `### ${x.E('chat')} Społeczność\n` +
        `> ${x.ch('chat')} · ${x.ch('giveaways')} · ${x.ch('leaderboard')}` +
        (x.url('lfg') ? `\n> ${x.ch('lfg')} – nie masz z kim grać? Znajdź ekipę` : '') +
        (x.url('voiceCreate') ? `\n> ${x.ch('voiceCreate')} – wejdź tam, a dostaniesz własny pokój głosowy` : '') +
        // under Społeczność, films and streams above partners – the order of the server's categories (layout.launcher.js)
        (x.url('media') ? `\n### 🎬 Media\n> ${x.ch('media')} – nagrywasz albo streamujesz? Zobacz, co za to dostajesz\n${x.url('streamersForum') ? `> ${x.ch('streamersForum')} – nasi streamerzy i kto jest teraz na żywo\n` : ''}> ${x.ch('mediaVideos')} – filmy i streamy naszych twórców` : '') +
        (x.url('partnerships') ? `\n### ${x.E('group')} Partnerstwa\n> ${x.ch('partnerships')} – nasi partnerzy i jak zostać jednym z nich` : ''),
    ),
  );

  const team = container(COLORS.brand);
  team.addTextDisplayComponents(
    text(
      `# ${x.E('shield')} Nasz zespół\nLudzie, dzięki którym **${x.brand}** działa.\n` +
        `> ${x.role('founder')} · ${x.role('coowner')} – prowadzą projekt i giveawaye\n> ${x.role('developer')} – tworzy launcher i Hammer Client\n` +
        `> ${x.role('support')} – odpowiada na tickety i pytania\n> ${x.role('tester')} – testuje nowe wersje przed wydaniem\n` +
        `-# Wszystkie role – ${x.role('hammerPlus', '💎 Hammer+')}, ${x.role('booster', '🚀 Booster')}, ${x.role('partner', '🤝 Partner')}, ${x.role('media', '🎬 Streamer / Media')}, ${x.role('collab', '💼 Współpraca')} i role z pingami – opisaliśmy na ${x.ch('roles')}.`,
    ),
  );
  team.addSeparatorComponents(divider());
  team.addTextDisplayComponents(
    text(
      `-# ${x.E('warning')} Nasz zespół **nigdy** nie prosi o hasło, kod z e-maila ani dane karty, nie wysyła „launchera” w wiadomości prywatnej i nie sprzedaje Hammer+ ani młotków na priv – kupujesz je tylko w launcherze. Nie wiesz, czy ktoś jest z zespołu? Sprawdź jego role.`,
    ),
  );

  const contact = container(COLORS.brand);
  contact.addTextDisplayComponents(
    text(
      `# ${x.E('mail')} Kontakt\nNajszybciej skontaktujesz się z nami przez ticket na ${x.ch('tickets')} – prywatny kanał z naszym zespołem. Zrzuty ekranu, linki i zaproszenia wyślesz w nim bez problemu.\n` +
        `> ${x.E('question')} **Launcher nie działa?** → ticket **Pomoc z launcherem**\n> ${x.E('warning')} **Znalazłeś błąd?** → ticket **Zgłoś błąd** (jak: ${x.ch('bugs')})\n` +
        `> ${x.E('star')} **Pytanie o Hammer+, młotki albo płatność?** → ticket **Hammer+ i płatności**\n` +
        `> ${x.E('gift')} **Wygrałeś giveaway?** → przycisk **Odbierz nagrodę** pod wynikami albo ticket **Odbierz nagrodę**\n` +
        `> ${x.E('group')} **Masz serwer albo streamujesz?** → ticket **Partnerstwo**\n` +
        `> ${x.E('chat')} **Masz pomysł, propozycję albo coś innego?** → ticket **Inne**\n` +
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

/** The opening announcement – dated with the day the server was built, so a later redraw keeps its date. */
function announcements(x, build) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('sparkles')} ${x.brand} już działa!\nWitamy w domu naszego launchera. 🧡\n\n` +
      `> ${x.E('download')} Pobierz launcher na ${x.ch('launcher')}\n> ${x.E('rocket')} Nowe wersje ogłaszamy na ${x.ch('updates')}\n` +
      `> ${x.E('bell')} Odbierz rolę ${x.role('pingAnnouncements', '📢 Ogłoszenia')} na ${x.ch('roles')} – pingniemy Cię przy każdym ważnym ogłoszeniu`,
    x.icon,
  );
  c.addTextDisplayComponents(text(`-# Zespół ${x.brand} · ${ts(build?.at ?? Date.now(), 'D')}`));
  return card(c);
}

function updates(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('rocket')} Aktualizacje\nTutaj ogłaszamy **każdą nową wersję** ${x.brand} i Hammer Client razem z listą zmian.\n` +
        `> ${x.E('refresh')} Zainstalowany launcher aktualizuje się sam – niczego nie musisz pobierać ponownie\n` +
        `> ${x.E('bell')} O nowej wersji powie Ci sam launcher – powiadomieniem w rogu ekranu, a w grze Hammer Client napisze o niej na czacie\n` +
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
      `# ${x.E('bell')} Aktualności\nWiadomości od zespołu – **te same, które widzisz na ekranie głównym launchera**: wydarzenia, konkursy, zmiany, zapowiedzi.\n` +
        `-# Nowe wersje launchera znajdziesz na ${x.ch('updates')}, a ważne ogłoszenia serwera na ${x.ch('announcements')}.`,
    ),
  );
  return card(c);
}

/**
 * #hammer-plus-i-młotki: Hammer+ and the launcher's Sklep with młotki – two cards. What Hammer+ includes and where it is
 * bought follow the launcher's Sklep („Hammer+ i młotki”); nothing here names a price – the Sklep and the live card on
 * #🔥 oferty-dnia (src/features/offersboard.js) show those.
 */
function plus(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('star')} Hammer+\nDodatek dla tych, którzy chcą **więcej wyglądu i wygody**. Nie daje żadnej przewagi w grze – a wszystko, co w launcherze i Hammer Client jest darmowe, zostaje darmowe.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('sparkles')} Co dostajesz od razu\n` +
        `> ${x.E('crown')} **Cała szafa ze Sklepu** – peleryny (też ruchome), ubrania, skrzydła, aureole, aury, czapki, zwierzaki, elytry, łódki, stroje dla konia, smugi, emotki, wejścia z efektem, chód i pozy, graffiti i skórki przedmiotów – nosisz wszystko, dopóki Hammer+ działa (osobno są tylko tytuły, edycje limitowane i rzeczy na kod)\n` +
        `> ${x.E('trophy')} **Złota ścieżka w Sezonie** – co miesiąc 30 poziomów za samo granie, nagroda na każdym i więcej XP; co odbierzesz, zostaje na zawsze\n` +
        `> ${x.E('mlotek')} **10 młotków codziennie** za darmo i **50% taniej w Sklepie** – co kupisz za młotki, zostaje na zawsze, także bez Hammer+\n` +
        `> ${x.E('brush')} Motywy launchera z ruchomym tłem (np. Nether i End), własne kolory i tła, własne tło menu w grze\n` +
        `> ${x.E('brush')} **Własna peleryna** – projektujesz ją w **Kreatorze peleryny** albo wgrywasz swój obrazek\n` +
        `> ${x.E('star')} Znaczek Hammer+ (młotek z plusem) przed nickiem na liście graczy (Tab)\n` +
        `> ${x.E('diamond')} Ranga **💎 Hammer+** na naszym Discordzie – bot daje ją sam, dopóki Twój Hammer+ działa (wystarczy launcher z włączoną aplikacją Discord)\n` +
        `> ${x.E('folder')} Kopie światów: launcher robi je sam, a wczorajszą wersję przywracasz jednym kliknięciem\n` +
        `> ${x.E('cloud')} Chmura: ustawienia launchera na każdym komputerze · ${x.E('person')} biblioteka na 200 skórek i zestawy skórek`,
    ),
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('card')} Jak go zdobyć\n` +
        `> **1.** Pobierz launcher (${x.ch('launcher')}) i zaloguj się w nim swoim kontem Minecraft\n` +
        '> **2.** Otwórz **Sklep → „Hammer+ i młotki”** i wybierz Hammer+ na czas albo **subskrypcję co miesiąc** – także w zestawie z młotkami\n' +
        '> **3.** Zapłać online przez Stripe (np. kartą, Apple Pay albo Google Pay) – Hammer+ działa od razu na koncie Minecraft, na którym jesteś zalogowany w launcherze\n' +
        `> ${x.E('refresh')} **Subskrypcję anulujesz w każdej chwili** – w launcherze, jednym kliknięciem\n` +
        `> ${x.E('key')} **Masz kod?** Z giveawayu, konkursu albo od nas – wpisz go w launcherze w **„Mam kod”**\n` +
        `> ${x.E('gift')} **Zaproś znajomego** – ${REFERRAL}\n` +
        `-# Hammer+ działa na koncie Minecraft, dla którego go kupisz. Coś poszło nie tak? Ticket **Hammer+ i płatności** na ${x.ch('tickets')}.`,
    ),
  );
  c.addActionRowComponents(buttons(site() ? linkBtn(site(), 'Pobierz launcher', ce(x.guild, 'download')) : x.link('launcher', 'Pobierz launcher', 'download'), open(x, 'plus', 'Pomoc z Hammer+', 'ticket')));
  return card(c);
}

function shop(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('mlotek')} Sklep i młotki\nSklep jest w launcherze – zakładka **Sklep**. Płacisz w nim **młotkami** 🔨, naszą walutą, i kupujesz wygląd **po jednej rzeczy, na zawsze**. Sam wygląd, żadnej przewagi w grze.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('cart')} Co kupisz\n` +
        `> ${x.E('crown')} **Ubrania** – koszulki i bluzy, spodnie, buty, rzeczy na dłonie, szyję, twarz i plecy\n` +
        `> ${x.E('crown')} Peleryny (też ruchome), skrzydła, aureole, aury, czapki i zwierzaki\n` +
        `> ${x.E('brush')} **Własną pelerynę** – Kreator peleryny i peleryna z Twojego obrazka: każde kupujesz raz (z Hammer+ masz oba w cenie)\n` +
        `> ${x.E('sparkles')} Smugi za postacią, emotki (też **w duecie**) i skórki miecza, kilofa, łuku, tarczy, siekiery i trójzębu\n` +
        `> ${x.E('star')} **Tytuły** nad nickiem, **wejścia z efektem**, **chód i pozy** oraz **graffiti** na ścianach\n` +
        `> ${x.E('diamond')} **Tylko w Sklepie** – peleryny z obrazka, skórki i limitowane sztuki z numerem\n` +
        `> ${x.E('clock')} **Edycje limitowane** – do zdobycia tylko do podanej daty; potem mają je tylko ci, którzy zdążyli (co teraz trwa: ${x.ch('offers')})\n` +
        `> ${x.E('check')} Kupiona rzecz zostaje na Twoim koncie Minecraft na zawsze i działa bez Hammer+ – widzą ją gracze z Hammer Client\n` +
        `> ${x.E('brush')} **Przekuwanie** – swojej rzeczy dodasz własny kolor, blask i cząsteczki, skrzydłom, mieczowi, tarczy czy łukowi napisy, a zwierzakowi imię – a swój projekt wyślesz innym krótkim kodem\n` +
        `> ${x.E('gift')} **Prezent dla znajomego** – „Podaruj” przy rzeczy w Sklepie albo ikona prezentu na liście znajomych\n` +
        `### ${x.E('trophy')} Sezon\n` +
        `> Co miesiąc 30 nowych poziomów za XP z grania: raz dziennie za 10, 20, 30 i 60 minut, a potem za każde 30 minut. Każdy dostaje za darmo młotki i kilka rzeczy, z Hammer+ albo battle passem (za młotki) nagroda jest na każdym poziomie. Rzeczy z sezonu są tylko w swoim miesiącu, a wbite zostają na zawsze\n` +
        `### ${x.E('mlotek')} Skąd wziąć młotki\n` +
        `> ${x.E('card')} **Paczki młotków** – w **Sklepie → „Hammer+ i młotki”**, płatność online przez Stripe; cenę widzisz przed zapłatą\n` +
        `> ${x.E('star')} **Z Hammer+** – 10 młotków codziennie za darmo, a zakupy w Sklepie 50% tańsze\n` +
        `> ${x.E('clock')} **Okazja dnia** – co dzień jedna rzecz jest tańsza; którą, widać na ${x.ch('offers')}\n` +
        `> ${x.E('target')} **Kod twórcy albo promocyjny** – wpisz go przy zakupie paczki, Hammer+ albo oferty: zapłacisz mniej, a młotków dostaniesz tyle samo\n` +
        `> ${x.E('heart')} **Wspieraj twórcę** – w Sklepie kliknij „Wspieraj twórcę” i wpisz kod ulubionego twórcy: ceny się nie zmieniają, a twórca dostaje od nas część każdego Twojego zakupu w młotkach\n` +
        `> ${x.E('gift')} **Giveawaye** na ${x.ch('giveaways')} – młotki, Hammer+ i rzeczy ze Sklepu\n` +
        '-# Młotki i zakupy są przypisane do konta Minecraft – masz je na każdym komputerze. Młotków nie da się wymienić na pieniądze ani przenieść na inne konto.',
    ),
  );
  return card(c);
}

/**
 * #faq – three cards (Discord takes 4000 characters of text per message): the launcher and the game, then Hammer+, the
 * Sklep and help, then this Discord.
 */
function faq(x) {
  const qa = [
    ['Skąd pobrać launcher?', `Tylko z naszej strony – przycisk jest na ${x.ch('launcher')}. Zaloguj się przez Discorda, a pobieranie ruszy samo. Nie uruchamiaj „launchera”, którego ktoś wysłał Ci prywatnie.`],
    ['Windows ostrzega przy instalacji. Czy to bezpieczne?', 'Tak. Instalator nie ma jeszcze płatnego certyfikatu wydawcy, dlatego SmartScreen pokazuje okno „System Windows ochronił ten komputer”. Kliknij **Więcej informacji → Uruchom mimo to**.'],
    [
      'Przeglądarka albo Defender blokuje pobieranie',
      'To fałszywy alarm – Windows nie zna jeszcze nowego instalatora. Przeglądarka: przy pliku **⋯ → Zachowaj → Pokaż więcej → Zachowaj mimo to**. Defender: **Zabezpieczenia Windows → Ochrona przed wirusami i zagrożeniami → Historia ochrony** → wpis z Hammer Launcherem → **Akcje → Zezwól**. ' +
        'Defender usunął już zainstalowany launcher? Zezwól na niego tak samo, dodaj wykluczenia folderów `%LOCALAPPDATA%\\Programs\\Hammer Launcher` i `%APPDATA%\\.hammer-launcher` i zainstaluj go jeszcze raz.',
    ],
    ['Czy potrzebuję oryginalnego Minecrafta?', 'Tak – Minecraft: Java Edition na koncie Microsoft. Logujesz się oficjalną stroną Microsoftu w oknie launchera. Kont nieoryginalnych nie obsługujemy.'],
    ['Jak działają aktualizacje?', `Launcher sam pobiera nową wersję w tle i instaluje ją, gdy go zamkniesz – o nowej wersji powie Ci powiadomieniem w rogu ekranu. Listę zmian publikujemy na ${x.ch('updates')}.`],
    ['Gra nie startuje albo się wysypuje', `Otwórz w launcherze **Ustawienia → Konsola → Wyślij logi** i wyślij nam link w tickecie **Pomoc z launcherem** na ${x.ch('tickets')}. Podaj wersję Minecrafta i listę modów.`],
    [
      'Jak zwiększyć FPS?',
      '**Więcej FPS** → **Zoptymalizuj wszystko**. Launcher dobierze pamięć, ustawienia Javy i mody wydajnościowe i pokaże raport, co zrobił, a wynik sprawdzisz **Testem FPS**. Dalej się tnie? **Słaby komp / laptop** ustawia wszystko pod najwyższy FPS, a **Potato graphics** daje tekstury z kilku pikseli – oba wyłączysz jednym kliknięciem i wracają Twoje ustawienia. **Kontrola modów** naprawi mody, które się gryzą. W grze pomoże zakładka **Wydajność** w panelu Hammer Client (np. **Tryb turbo**). Na laptopie włącz **Tryb laptopa**: na baterii gra dostaje lżejszą grafikę (**Lekki**, **Oszczędny** albo **Maks. bateria**), a na zasilaczu wracają Twoje ustawienia.',
    ],
    ['Jak zagrać ze znajomym bez serwera?', 'Kliknij **Graj ze znajomymi** obok przycisku GRAJ – launcher otworzy Twój świat i da Ci link zaproszenia dla znajomych. W zakładce **Znajomi** widać, kto teraz gra, a do jego gry dołączasz jednym kliknięciem. Chcesz stały serwer z pluginami? **Serwery → Mój serwer** – za darmo, na Twoim komputerze.'],
    ['Mam światy w innym launcherze albo kliencie', 'Same światy: **instancja → Światy → „Z innego klienta”**. Cała instancja z modami: **Instancje → Z innego launchera**. Lunar Client, Dawn (dawny Feather), Badlion, LabyMod, Modrinth, CurseForge, Prism, zwykły Minecraft i inne – launcher sam je znajdzie i zrobi kopię, oryginał zostaje. Każdą instancję odpalisz też **skrótem na pulpicie** (menu instancji).'],
    [
      'Co to jest Hammer Client?',
      `Nasz mod w grze – launcher sam dodaje go do instancji Fabric i Quilt. **Prawy Shift** otwiera panel z ponad 120 darmowymi modułami. Zakładka **Świat** zmienia niebo, chmury, mgłę i pogodę, a **Klimaty** ustawiają cały nastrój świata jednym kliknięciem – tylko u Ciebie. Bez cheatów: tylko wygląd i to, co gra sama pokazuje. Więcej na ${x.ch('launcher')}.`,
    ],
  ];
  const plusQa = [
    ['Co daje Hammer+?', `Wygląd i wygodę – bez przewagi w grze: nosisz wszystkie peleryny, ubrania, dodatki, emotki i skórki przedmiotów ze Sklepu, dopóki Hammer+ działa (bez tytułów i edycji limitowanych), masz złotą ścieżkę w Sezonie i 10 młotków dziennie. Wszystko opisaliśmy na ${x.ch('plus')}.`],
    ['Jak kupić Hammer+ albo młotki?', 'W launcherze: **Sklep → „Hammer+ i młotki”**. Hammer+ kupisz na czas albo jako **subskrypcję co miesiąc** (także w zestawie z młotkami) – anulujesz ją w każdej chwili w launcherze. Płacisz online przez Stripe, a cenę widzisz przed zapłatą.'],
    ['Czym są młotki 🔨?', 'Walutą Sklepu w launcherze. Kupujesz za nie ubrania, peleryny, skrzydła, aureole, aury, czapki, zwierzaki, elytry, łódki, stroje dla konia, smugi, emotki, tytuły nad nickiem, wejścia z efektem, chód i pozy, graffiti i skórki przedmiotów – po jednej rzeczy, na zawsze, także bez Hammer+. Młotki i zakupy są przypisane do konta Minecraft.'],
    ['Co to jest Sezon?', 'Co miesiąc 30 nowych poziomów w launcherze (**Sklep → „Sezon”**). Wbijasz je za XP z grania: raz dziennie za 10, 20, 30 i 60 minut, a do tego za każde 30 minut gry. Trochę XP dają też zakupy, ale cały sezon wbijesz samym graniem. Na części poziomów każdy ma nagrodę za darmo, a z Hammer+ albo battle passem (kupisz go za młotki w **Sklep → „Sezon”**) nagroda jest na każdym. Rzeczy z sezonu da się zdobyć tylko w jego miesiącu; co wbijesz, zostaje na zawsze.'],
    ['Co to są misje?', `Małe wyzwania, które ruszają bez zapowiedzi kilka razy w tygodniu – np. „zagraj 30 minut, a dostaniesz młotki”. Grasz przez launcher, czas liczy się sam, a nagroda przychodzi sama. Co teraz trwa: ${x.ch('events', '#wydarzenia')}.`],
    ['Mam kod – gdzie go wpisać?', 'W launcherze, w **„Mam kod”** – kod z giveawayu, konkursu albo od nas. Działa na koncie Minecraft, dla którego go wystawiono, więc to konto musi być wybrane w launcherze.'],
    ['Jak dostać Hammer+ albo młotki za darmo?', `Zaproś znajomych: na stronie launchera (strona **Polecaj**) masz swój link – ${REFERRAL}. Klikaj też **Dołącz** pod giveawayami na ${x.ch('giveaways')}.`],
    ['Mam pomysł na nową funkcję', `Super – napisz go na ${x.ch('suggestions')}. Czytamy wszystkie.`],
    require('../tickets/typestate').isOff(x.guild.id, config.getType('apply'))
      ? ['Czy mogę dołączyć do zespołu?', `Teraz nie prowadzimy rekrutacji. Gdy ruszy, ogłosimy to na ${x.ch('announcements')}.`]
      : ['Czy mogę dołączyć do zespołu?', `Jasne – otwórz ticket **Rekrutacja** na ${x.ch('tickets')}.`],
  ];
  const discordQa = [
    ['Nie mam z kim grać', `Na ${x.ch('lfg', '#szukam-ekipy')} kliknij **Szukam ekipy** – inni dołączą jednym kliknięciem. Chcecie pogadać? Wejdź na ${x.ch('voiceCreate', '**➕ Stwórz pokój**')} w kategorii **🔊 POKOJE GŁOSOWE**, a dostaniesz własny pokój.`],
    [
      'Jak dostać pingi?',
      `Wybierz role na ${x.ch('roles')} albo z listy, którą bot wysyła na priv zaraz po weryfikacji. ${x.role('pingAnnouncements', '📢 Ogłoszenia')} – ważne ogłoszenia, ` +
        `${x.role('pingGiveaways', '🎉 Ping giveaway')} – każdy nowy giveaway na ${x.ch('giveaways')}, ${x.role('pingUpdates', '🚀 Aktualizacje')} – każda nowa wersja na ${x.ch('updates')}, ` +
        `${x.role('pingPartners', '🤝 Ping partnerski')} – gdy dołącza nowy partner albo streamer i gdy podbijamy jego post, ${x.role('pingShop', '🛒 Ping sklep')} – codziennie o 12:00 na ${x.ch('offers')}, ${x.role('pingEvents', '📅 Ping wydarzenia')} – gdy rusza misja, sezon albo wydarzenie. Kliknij rolę jeszcze raz, żeby ją zdjąć.`,
    ],
    [
      'Skąd się biorą inne role?',
      `${x.role('hammerPlus', '💎 Hammer+')} bot daje sam, dopóki działa Twój Hammer+ (wystarczy włączony Discord na komputerze z launcherem). ${x.role('booster', '🚀 Booster')} – sam, zaraz po boostcie serwera. ` +
        `${x.role('partner', '🤝 Partner')} – nadaje zespół po tickecie **Partnerstwo** na ${x.ch('tickets')}, ${x.role('media', '🎬 Streamer / Media')} – po tickecie **Streamer / Media** (filmy i streamy, więcej na ${x.ch('media', '#zostań-media')}), a ${x.role('collab', '💼 Współpraca')} – osobom, z którymi robimy coś razem. Kto jest kim, zobaczysz na ${x.ch('roles')}.`,
    ],
  ];
  const list = (pairs) => pairs.map(([q, a]) => `**${x.E('arrow_right')} ${q}**\n> ${a}`).join('\n\n');
  const c = container(COLORS.brand);
  header(c, `# ${x.E('question')} Najczęściej zadawane pytania\nNie ma tu Twojego pytania? Otwórz ticket na ${x.ch('tickets')}.`, x.icon);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`### ${x.E('rocket')} Launcher i gra\n${list(qa)}`));
  const more = container(COLORS.brand);
  more.addTextDisplayComponents(text(`### ${x.E('star')} Hammer+, Sklep i młotki\n${list(plusQa)}`));
  const here = container(COLORS.brand);
  here.addTextDisplayComponents(text(`### ${x.E('bell')} Nasz Discord\n${list(discordQa)}`));
  return [card(c), card(more), card(here)];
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
  header(c, `# ${x.E('warning')} Zgłoś błąd\nLauncher i Hammer Client ciągle dopracowujemy – każde dobre zgłoszenie to szybsza poprawka. Dziękujemy, że pomagasz! 🧡`, x.icon);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      '### Najszybciej: z launchera\n' +
        '> Kliknij swój nick w prawym górnym rogu → **Zgłoś błąd** (albo zrób to w **Konsoli** lub w komunikacie po crashu gry). Launcher sam dołączy wersje, dane komputera i logi bez danych logowania, a my otworzymy Ci ticket – jeśli podasz swoją nazwę na Discordzie, bot najpierw zapyta Cię w DM, czy to Ty.\n' +
        '### Piszesz tutaj? Co nam najbardziej pomaga\n' +
        '> **1.** Wersja launchera (kliknij swój nick w prawym górnym rogu) oraz wersja Minecrafta i loader instancji\n' +
        '> **2.** Co robisz **krok po kroku** i co się wtedy dzieje\n' +
        '> **3.** Log: w launcherze **Ustawienia → Konsola → Wyślij logi** – wklej link, który dostaniesz\n' +
        '> **4.** Zrzut ekranu albo nagranie, jeśli coś źle wygląda – w tickecie wyślesz je bez problemu\n' +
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
      `# ${x.E('gift')} Giveawaye\nRegularnie rozdajemy tutaj nagrody: **młotki** ${x.E('mlotek')}, **Hammer+**, rzeczy ze Sklepu i kody.\n` +
        '> 🎉 Kliknij **Dołącz** pod giveawayem, żeby wziąć udział\n> 🏆 Zwycięzców bot losuje sam, gdy skończy się czas\n' +
        '> 🎁 Wygrałeś? Kliknij **Odbierz nagrodę** pod wynikami (albo otwórz ticket **Odbierz nagrodę**) i podaj swój nick Minecraft – bot sam przekaże nagrodę na to konto. Masz na to **48 godzin**\n' +
        '> 🔑 Kod z nagrody wpisujesz w launcherze w **„Mam kod”**\n' +
        '> 💎 Masz już **Hammer+ na zawsze**? Do giveawayu tylko o Hammer+ nie dołączysz, a w giveawayu z innymi nagrodami (np. młotkami) wygrywasz resztę nagrody, bez Hammer+\n' +
        '> 🎮 Giveaway z dopiskiem **„Tylko dla graczy z Minecraft premium”**: dołączysz, gdy Twoje konto Minecraft jest połączone z Discordem – w Hammer Launcherze: **Ustawienia → Konta Microsoft → „Zobacz swój profil”**. Bot podpowie to, gdy klikniesz **Dołącz**. Giveawaye bez tego dopisku są dla wszystkich\n' +
        `> 🛡️ Giveawaye prowadzą tylko ${x.role('founder', '👑 CEO')} i ${x.role('coowner', '🔱 Co-CEO')} – nikt nie rozdaje naszych nagród na priv\n` +
        `-# Chcesz ping przy każdym giveawayu? Odbierz rolę ${x.role('pingGiveaways', 'Ping giveaway')} na ${x.ch('roles')}.`,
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
        `> ${x.E('mlotek')} **Hammer+ i młotki** kupujesz w **Sklepie w launcherze** – nie w ${name}\n` +
        `-# W launcherze masz skrót do ${name} na ekranie **Graj**.`,
    ),
  );
  const links = [p.url ? linkBtn(p.url, `Odwiedź ${name}`, ce(x.guild, 'cart')) : null, p.discord ? linkBtn(p.discord, `Discord ${name}`, ce(x.guild, 'chat')) : null].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

/**
 * #o-partnerstwach – the start of the 🤝 PARTNERSTWA category: what a partnership is and how to ask for one. The partners'
 * posts are on the forum right under it, a few big ones have a channel of their own (src/features/partners.js makes
 * them from the admin panel's „Partnerstwa” tab).
 */
function partnerships(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# 🤝 Partnerstwa\nWspółpracujemy z serwerami, które lubimy – na Discordzie i w Minecrafcie. ` +
      `Każdy partner z serwerem Discord ma swój post na ${x.ch('partnersForum', 'forum partnerów')} z przyciskiem „Dołącz do serwera” – największe serwery mają w tej kategorii własny kanał. Serwery Minecraft naszych partnerów znajdziesz też w launcherze, w **Polecanych serwerach**.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('pencil')} Jak zostać partnerem?\n` +
        `> **1.** Napisz do nas – ${site() && config.contact?.email ? 'przez formularz kontaktowy na stronie (temat **Współpraca**) albo ' : ''}ticketem **🤝 Partnerstwo** na ${x.ch('tickets')}\n` +
        '> **2.** Opowiedz o swoim serwerze: link do Discorda albo adres serwera Minecraft i ilu macie graczy\n' +
        `> **3.** Odpiszemy – a gdy się dogadamy, Twój serwer pojawi się tutaj i w launcherze, a Ty dostaniesz rangę ${x.role('partner', '🤝 Partner')}\n` +
        `> 🎥 **Streamujesz albo nagrywasz filmy?** To ranga ${x.role('media', '🎬 Streamer / Media')} – co dostajesz i jak dołączyć, przeczytasz na ${x.ch('media', '#zostań-media')}\n` +
        `### ${x.E('bell')} Ping partnerski\n` +
        `> Gdy dodamy nowego partnera albo streamera – i gdy podbijemy jego post – bot pinguje w nim rolę ${x.role('pingPartners', '🤝 Ping partnerski')} – **nigdy @everyone**. Chcesz te pingi? Wybierz rolę na ${x.ch('roles')}.\n` +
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
 * #🎬 zostań-media – 🎬 Streamer / Media, one rank for films and streams (the owner, 20 December: „media dostaje hammer+ i
 * 1000 młotków miesięcznie … musi najmniej 2-3 video wysłać na tiktoka/instagrama lub gdzieś tam z hashtagiem
 * #hammerclient i tagiem @hammerlauncherclient”; 30 December: „media to też streamer, a streamer to też media … streamy też
 * się liczą”): what one gets, what is asked for, how to join and how the monthly code comes (src/features/media.js – the
 * numbers come from there).
 */
function mediaInfo(x) {
  const media = require('../features/media');
  const c = container(COLORS.brand);
  header(
    c,
    `# 🎬 Streamer / Media\nNagrywasz filmy o Minecrafcie **albo streamujesz**? To u nas jedna ranga. Pokazuj **${x.brand}** i **Hammer Client** – a my co miesiąc dajemy Ci za to **Hammer+** i **${media.HAMMERS} młotków**.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('gift')} Co dostajesz – co miesiąc\n` +
        `> ${x.E('diamond')} **Hammer+ na ${media.PLUS_DAYS} dni** – cała szafa ze Sklepu: peleryny, ubrania, dodatki, emotki\n` +
        `> ${x.E('mlotek')} **${media.HAMMERS} młotków** – na rzeczy ze Sklepu w launcherze (z Hammer+ zakupy są tańsze)\n` +
        `> 🎬 Rangę ${x.role('media', '🎬 Streamer / Media')} – widać Cię osobno na liście członków\n` +
        `> 📹 Twoje filmy i streamy są na ${x.ch('mediaVideos')} – zobaczy je cała społeczność\n` +
        `> ${x.E('star')} Możesz też poprosić o **własny kod twórcy** – za zakupy z Twoim kodem dostajesz młotki\n` +
        `### ${x.E('check')} Co musisz zrobić\n` +
        `> **1.** Wrzucaj **${media.WEEKLY} filmy albo streamy tygodniowo** – TikTok, YouTube, Instagram, Twitch, Kick albo inna platforma. **Streamy liczą się tak samo jak filmy**\n` +
        '> **2.** Film: w opisie **#hammerclient** i **@hammerlauncherclient**. Stream: to samo w tytule\n' +
        `> **3.** Na filmie albo streamie widać ${x.brand} albo Hammer Client – prawdziwa gra, bez zmyślonych liczb FPS\n` +
        `> **4.** Nowe filmy z TikToka i YouTube oraz streamy bot zwykle znajduje sam i pokazuje na ${x.ch('mediaVideos')}. Po godzinie czegoś tam nie ma? Wklej tam link – w tym samym miesiącu, w którym to było\n` +
        '> **5.** Liczy się to, co **zatwierdzi zespół** – z Twoich kont, z hashtagiem i oznaczeniem\n' +
        '-# Zespół ma w panelu Twoje konta (TikTok, YouTube, Twitch, Kick…) i sprawdza, czy link jest z nich. Za oszukiwanie (kupione wyświetlenia, cudze filmy) zabieramy rangę.\n' +
        `### ${x.E('pencil')} Jak dołączyć?\n` +
        `> **1.** Otwórz ticket **🎬 Streamer / Media** na ${x.ch('tickets')}\n` +
        '> **2.** Podaj nick w Minecrafcie, linki do swoich kanałów i przykładowy film albo stream\n' +
        `> **3.** Zespół zobaczy Twoje konto – jeśli pasuje, dostaniesz rangę ${x.role('media', '🎬 Streamer / Media')} i możesz zaczynać\n` +
        '-# Masz nowe konto albo zmieniłeś/aś nick? Napisz w tickecie – inaczej filmy z niego nie przejdą.\n' +
        `### ${x.E('clock')} Jak przychodzi nagroda?\n` +
        `> Na początku każdego miesiąca bot liczy Twoje **zatwierdzone** filmy i streamy z poprzedniego miesiąca\n` +
        `> Było ich ${media.WEEKLY} tygodniowo? Dostajesz **na priv kod** – wpisz go w launcherze: **Sklep → „Hammer+ i młotki” → „Mam kod”** (działa ${media.CODE_DAYS} dni)\n` +
        '> Za mało? Nagroda za ten miesiąc przepada – bot przypomni Ci na priv\n' +
        '-# Miej otwarte wiadomości prywatne z tego serwera – inaczej bot nie wyśle Ci kodu (wtedy napisz ticket).',
    ),
  );
  const links = [x.link('tickets', 'Zgłoś się – ticket', 'ticket'), x.link('mediaVideos', 'Filmy i streamy', 'camera')].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

/**
 * The second card of #🎬 zostań-media, for those who stream (until 30 December the channel #o-streamerach): their post on
 * the forum right under it (src/features/partners.js makes it from the admin panel's „Partnerzy i streamerzy”), „🔴 na
 * żywo”, their own server, the ping.
 */
function streamersInfo(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# 🔴 Streamujesz? Masz u nas swój post\n` +
      `Każdy streamer ma post na ${x.ch('streamersForum', 'forum streamerów')}: linki do streamów, a jeśli ma własny serwer Discord albo Minecraft – także zaproszenie i adres. Najwięksi mają w tej kategorii własny kanał.`,
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      '### 🔴 Na żywo\n' +
        '> Gdy zaczniesz stream na Twitchu, YouTubie, Kicku albo TikToku, w Twoim poście pojawi się **„🔴 na żywo”** z linkiem\n' +
        '> Gdy stream się skończy, bot sam to usunie – zawsze widać, kto gra właśnie teraz\n' +
        `> Gdy dołączy nowy streamer – i gdy podbijemy jego post – bot pinguje w nim rolę ${x.role('pingPartners', '🤝 Ping partnerski')} – **nigdy @everyone**. Chcesz te pingi? Wybierz rolę na ${x.ch('roles')}\n` +
        `### ${x.E('pencil')} Co podać w tickecie\n` +
        '> Linki do kanałów: Twitch, YouTube, Kick albo TikTok – wystarczy jeden\n' +
        '> Masz własny serwer Discord albo Minecraft? Dopisz zaproszenie i adres – pokażemy je w Twoim poście, a serwer Minecraft także w launcherze, w **Polecanych serwerach** (z tagiem „streamer”)\n' +
        `-# Nowych streamerów ogłaszamy na ${x.ch('announcements')}.`,
    ),
  );
  const links = [
    site() ? linkBtn(`${site()}/partnerzy#streamerzy`, 'Nasi streamerzy', '🎥') : null,
    x.link('tickets', 'Tickety', 'ticket'),
  ].filter(Boolean);
  if (links.length) c.addActionRowComponents(row(...links));
  return card(c);
}

/** #📹 filmy-media – the creators' films: what to post and how the team checks them (src/features/media.js). */
function mediaVideosInfo(x) {
  const media = require('../features/media');
  const c = container(COLORS.brand);
  header(c, `# 📹 Filmy i streamy naszych twórców\nTu osoby z rangą ${x.role('media', '🎬 Streamer / Media')} wrzucają linki do swoich filmów i streamów z **${x.brand}**. Oglądaj, lajkuj i komentuj!`, x.icon);
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('info')} Dla twórców\n` +
        '> Bot sam zagląda na Twoje konta i wrzuca tu nowe filmy z TikToka i YouTube oraz streamy, które mają **#hammerclient** albo **@hammerlauncherclient** w opisie lub tytule\n' +
        '> Po godzinie Twojego filmu albo streama tu nie ma (np. małe konto na TikToku) albo jest z innej platformy (Instagram, Facebook, X)? Wklej link – może być kilka w jednej wiadomości\n' +
        '> Linki do swojego live, sociali i Discorda też możesz tu wrzucać – sam profil nie liczy się jako film\n' +
        '> Każdy film i stream sprawdza zespół: ⏳ – czeka na sprawdzenie, ✅ – zatwierdzony i się liczy, ❌ – odrzucony, 🔁 – ten link już był\n' +
        '> Liczą się filmy i streamy z Twoich kont, które zespół ma w panelu – z **#hammerclient** i **@hammerlauncherclient** (stream: w tytule) i prawdziwą grą\n' +
        `> **${media.WEEKLY} filmy albo streamy tygodniowo** – zasady i nagroda na ${x.ch('media')}\n` +
        '-# Usunięta wiadomość przestaje się liczyć.',
    ),
  );
  return card(c);
}

/**
 * #pobierz's second card: Hammer Client, the mod the launcher puts into the game – the „Świat” tab, the keys and the
 * looks other players see. Free modules only on the player's own screen (hammer-client: module/feature, module/hud).
 */
function client(x) {
  const c = container(COLORS.brand);
  header(
    c,
    `# ${x.E('sparkles')} Hammer Client – nasz mod w grze\nLauncher sam dodaje go do instancji Fabric i Quilt. **Prawy Shift** otwiera panel modułów – jest ich ponad 120 i wszystkie są **za darmo**. ` +
      'Bez cheatów – tylko wygląd i to, co gra sama pokazuje.',
    x.icon,
  );
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `### ${x.E('brush')} Wygląd po Twojemu – tylko u Ciebie\n` +
        `> ${x.E('diamond')} **Styl szkła** – HUD i wszystkie okna jak ze szkła: jasne, ciemne albo w Twoim kolorze, z rozmyciem i połyskiem krawędzi\n` +
        `> ${x.E('flame')} **Kuźnia stylów** – własny wygląd mieczy, narzędzi, tarczy, totemu, kryształów, bloków i ognia, kolor trafienia i hitboxy; hitbox i zasięg zostają jak w grze\n` +
        `> ${x.E('music')} **Co teraz gra** i duże **słowa piosenki**, które świecą razem z muzyką\n` +
        `### ${x.E('moon')} Zakładka „Świat” – tylko u Ciebie\n` +
        `> ${x.E('sparkles')} **Klimaty** – dziesięć gotowych nastrojów świata (np. Cyber, Sakura, Kosmos): niebo, mgła, drobinki i kolory jednym kliknięciem\n` +
        `> ${x.E('sun')} **Niebo** – 28 nieb, wszystkie za darmo, z pełnymi ustawieniami: kolory, warstwy, obiekt na niebie i jakość\n` +
        `> ${x.E('cloud')} **Mokry świat**, chmury, mgła, własna pogoda i pora dnia – także „jak na zegarku”\n` +
        `> ${x.E('sparkles')} Cząsteczki otoczenia, efekty na niebie, fala przy lądowaniu, animacje bloków, ślady stóp, oddech na mrozie i **Filtr kolorów**\n` +
        `### ${x.E('sparkles')} W trakcie gry\n` +
        `> ${x.E('refresh')} **Powtórki** (F9) – ostatnia walka z każdej strony, w zwolnionym tempie\n` +
        `> ${x.E('home')} **Hologram budowli** i **miarka** (I) – widzisz plan, a bloki stawiasz sam; **pomocnik kowadła** liczy najtańszą kolejność\n` +
        `> ${x.E('group')} **Emotki** (H) – gitara, perkusja, trąbka, ognisko: z ogniem, światłami i melodią, solo, w duecie i do 5 osób\n` +
        `### ${x.E('flame')} Efekty i wydajność\n` +
        `> ${x.E('flame')} **Efekty zabójstwa** i **trafienia**, **Ślad miecza**, **Energia**, Krąg skoku, Rozpad i Siatka – widzisz je tylko Ty, a wybierasz też w launcherze: **Szafa → Efekty**, gdzie od razu widać je przy Twojej postaci\n` +
        `> ${x.E('rocket')} Zakładka **Wydajność**: **Tryb turbo**, limity bytów, skrzyń i tabliczek oraz Statystyki FPS\n` +
        `### ${x.E('target')} Pod ręką\n` +
        `> ${x.E('camera')} **F6** – tryb foto · **J** – podsumowanie sesji · **K** – lista zadań · **M** – mapa świata · **C** – zoom\n` +
        `> ${x.E('music')} **H** – koło emotek, także **w duecie** (drugi gracz przyjmuje zaproszenie pod **U**) · **Z** – reakcje nad głową · **V** – graffiti na ścianie\n` +
        `> ${x.E('gear')} Edytor HUD (uchwyty, przyciąganie, siatka, Ctrl+Z), cały **układ HUD na kod** dla znajomego, minimapa, waypointy, **licznik nad odpalonym TNT**, punkt śmierci, kalkulator w czacie, tryb streamera, tryb AFK i dużo więcej\n` +
        `### ${x.E('crown')} Twój wygląd w grze\n` +
        '> Ubrania (koszulki, spodnie, buty), rzeczy na twarz i na plecy, peleryny (też z **Kreatora peleryny**), skrzydła, aureole, aury, czapki, zwierzaki, elytrę, łódkę i strój dla konia, smugi, tytuł nad nickiem, wejście z efektem, chód i pozę, graffiti i skórki przedmiotów – widzą je wszyscy gracze z Hammer Client, a na liście graczy (Tab) masz znaczek **H** albo **H+**\n' +
        `-# Wygląd wybierasz w launcherze na stronie **Szafa**, a kupujesz w **Sklepie** (${x.ch('plus')}). Każdy klawisz zmienisz w panelu: **Ustawienia → Klawisze**.`,
    ),
  );
  return card(c);
}

function staff(x) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${x.E('shield')} Poradnik zespołu\nWszystko, czego potrzebujesz, żeby prowadzić **${x.brand}**.\n` +
        `## ${x.E('chat')} Cały zespół (${x.role('support', 'Support')} i wyżej)\n` +
        `### ${x.E('ticket')} Tickety\n> Przejmij ticket, zanim odpowiesz · gotowe odpowiedzi wysyłasz przez \`${slash('reply')}\` (prośba o log, o wersję, jak wpisać kod Hammer+…)\n` +
        '> Przy błędzie zawsze poproś o **wersję launchera, wersję Minecrafta i log** (Ustawienia → Konsola → Wyślij logi)\n' +
        '> Asystent AI odpowiada pierwszy – gdy zawoła zespół albo gracz poprosi o człowieka, wchodzisz Ty\n' +
        '> Hammer+, młotki, subskrypcja albo płatność nie działa → zawołaj admina – kody i młotki wydają tylko admini\n' +
        `> Zrzuty ekranu, linki i zaproszenia działają w każdym tickecie, dla wszystkich w nim – na ${x.ch('chat')} dalej nie\n` +
        `> Transkrypcje trafiają na ${x.ch('transcripts')}, każda akcja na ${x.ch('ticketLogs')}\n` +
        `### ${x.E('shield')} Porządek na serwerze\n> **Wyciszenie:** prawy przycisk na osobie → **Przerwa** (Timeout) → wybierz czas, np. 10 minut albo 1 dzień\n` +
        '> **Spam albo obraźliwa wiadomość:** najedź na nią → ⋯ → **Usuń wiadomość**\n' +
        `> Wiadomości zablokowane przez AutoMod widzisz na ${x.ch('automodLogs', '#logi-automod')}\n` +
        '> Raid, wyrzucenie albo ban → zawołaj admina\n' +
        `## ${x.E('crown')} Admini (${x.role('founder', 'CEO')}, ${x.role('coowner', 'Co-CEO')}, ${x.role('developer', 'Developer')})\n` +
        `### ${x.E('star')} Hammer+\n> \`${slash('hammerplus grant')}\` – kod dla nicku (sprawdzany w Mojang) · \`${slash('hammerplus check')}\` – czyj jest kod i do kiedy działa · \`${slash('hammerplus list')}\`\n` +
        '> Hammer+ i młotki z launchera (Sklep → „Hammer+ i młotki”) trafiają na konto same. Złe konto albo kod nie działa → sprawdź kod, w razie potrzeby wystaw nowy\n' +
        `### ${x.E('rocket')} Launcher i strona\n> Panel admina na stronie${site() ? ` (${site()}/admin)` : ''}: **aktualności** i **komunikat** widoczne w launcherze, **wersje launchera**, **Sklep** (ceny, paczki młotków, prezent dzienny, Okazja dnia), **Kody**, **Konkursy**, polecane serwery\n` +
        `> Nowe wersje i aktualności z panelu pojawiają się same na ${x.ch('updates')} i ${x.ch('news')} · \`${slash('launcher')}\` pokazuje aktualną wersję · \`${slash('featured add')}\` – polecane serwery\n` +
        `> **Partnerstwa** – zakładka w panelu: wpisujesz Discord i/lub serwer Minecraft partnera, bot robi mu post na forum partnerów i dodaje serwer do polecanych w launcherze · rodzaj **Streamer / Media** – post na forum streamerów z linkami do streamów, ranga i wpis w **Media** same się robią · duży serwer: zaznacz **Własny kanał**\n` +
        `### ${x.E('gift')} Giveawaye (tylko ${x.role('founder', 'CEO')} i ${x.role('coowner', 'Co-CEO')})\n> \`${slash('giveaway start')}\` · \`${slash('giveaway end')}\` · \`${slash('giveaway reroll')}\` albo panel → Konkursy – nagrody wydaje bot: młotki, Hammer+, rzeczy ze Sklepu i przedmioty na kod\n` +
        `### ${x.E('shield')} Społeczność i bezpieczeństwo\n> \`${slash('announce')}\` – ładne ogłoszenie z opcjonalnym banerem i pingiem · \`${slash('lockdown')}\` / \`${slash('unlock')}\` – blokada serwera przy raidzie\n` +
        `### ${x.E('refresh')} Zmiana tekstów\n> Karty bota poprawiają się same: po „Wdróż” bot przy starcie edytuje na miejscu każdą kartę, której tekst się zmienił · ręcznie: \`${slash('build')} tylko:panels\`\n` +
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
      return [{ banner: 'announcements' }, announcements(x, build)];
    case 'launcher':
      return [{ banner: 'launcher' }, card(require('../features/launcherinfo').card(x.guild)), client(x)];
    case 'updates':
      return [{ banner: 'updates' }, updates(x)];
    case 'news':
      return [{ banner: 'whats-new' }, news(x)];
    case 'plus':
      return [{ banner: 'plus' }, plus(x), shop(x)];
    case 'faq':
      return [{ banner: 'faq' }, ...faq(x)];
    case 'status':
      return [status(x)];
    case 'offers':
      return [require('../features/offersboard').boardItem(x.guild)];
    case 'events':
      return [require('../features/events').boardItem(x.guild)];
    case 'lfg':
      return [require('../features/lfg').menuItem(x.guild)];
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
    case 'media':
      return [mediaInfo(x), streamersInfo(x)];
    case 'mediaVideos':
      return [mediaVideosInfo(x)];
    case 'staff':
      return [{ banner: 'staff' }, staff(x)];
    default:
      return null;
  }
}

module.exports = { postsFor };
