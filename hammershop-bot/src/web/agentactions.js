'use strict';

/**
 * Hammer AI's hands on the admin panel: the AI prepares a change as a card under its answer – the owner corrects the
 * fields if needed and clicks „Zrób to”. Only that click changes anything: the page sends the card to the admin
 * panel's own API (/api/admin/…, src/web/admin.js), with the same checks and the same log line as the panel.
 *
 * What it can prepare: a Hammer+ plan (add / change / remove), publishing an uploaded launcher installer, a news item in
 * the launcher (and on Discord), an announcement on Discord, the launcher's alert bar, a Hammer+ code for a player, a
 * promo / creator code for Hammer+ on the website, an item on a code (a Hammer+ cosmetic or emote – a cape or a skin
 * from a picture is made in Panel admina → Kody, where the picture is uploaded), the „Powiadomienia” list by DM to every
 * member with a role (or stopping that send) and a card with the „Wybierz powiadomienia” button on a channel
 * (src/features/pingsdm.js – ctx.pings), and młotki for a player – the currency of the launcher's „Sklep”
 * (daj_mlotki → POST /api/admin/shop/grant; the prices and the packs are changed in Panel admina → Sklep), and
 * giveaways on Discord (giveaway_discord → POST /api/admin/giveaways…: start one – with any prize the bot hands out
 * itself: młotki, Hammer+, a look of the Sklep or an item on a code, the same for everyone or per place –, end it early,
 * reroll; "lista" and "nagrody" only read – ctx.giveaways, the bot's panelGiveaways; src/features/giveawayrewards.js),
 * and a gift code (kod_prezent → POST /api/admin/codes/gifts: młotki, Hammer+ and looks in one code – src/web/giftcodes.js).
 * edycja_limitowana → PUT /api/admin/shop/limited: until when a thing of the Sklep can be got (src/web/limited.js).
 * What it cannot: upload files (the installer is uploaded in Panel admina → Launcher → Wersje launchera) or change code (that is
 * a task for Claude Code – przygotuj_zadanie).
 *
 * prepare(name, input, ctx) → { text } for the model, and pushes { kind: 'panel', type, op?, fields, … } onto ctx.actions.
 */

const store = require('./store');
const releases = require('./releases');
const codes = require('./codes');
const shop = require('./shop');
const reforge = require('./reforge');
const limited = require('./limited');
const rewardsLib = require('../features/giveawayrewards');

const MAX_ACTIONS = 3;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const NICK = /^[A-Za-z0-9_]{3,16}$/;
const ANN_KINDS = ['ogloszenie', 'aktualizacja', 'wydarzenie', 'wazne'];
const ANN_PINGS = ['none', 'role', 'everyone'];
const LEVELS = ['info', 'warning', 'critical'];
const MAX_DAYS = 36_500;
const GAP_MS = 3000; // src/features/pingsdm.js – one DM every 3 s

const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const bool = (description) => ({ type: 'boolean', description });
const oneOf = (values, description) => ({ type: 'string', enum: values, description });
const list = (description) => ({ type: 'array', items: { type: 'string' }, description });

const CARD = 'Nic nie zmieniasz sam: pod Twoją odpowiedzią pojawi się karta z polami do poprawienia i przyciskiem – zmiana dzieje się dopiero, gdy właściciel kliknie i potwierdzi.';

const TOOLS = [
  {
    name: 'stan_panelu',
    description:
      'Panel admina teraz: plany Hammer+ (id, nazwa, dni, cena w walucie sklepu), waluta, instalatory wgrane i jeszcze nieopublikowane, aktualna wersja launchera, ostatnie aktualności, komunikat w launcherze, wysyłka listy „Powiadomienia” na priv (postęp). ' +
      'Sprawdź przed przygotowaniem zmiany planu albo publikacji wersji.',
    strict: true,
    input_schema: object({}),
  },
  {
    name: 'plan_hammer_plus',
    description: `Przygotuj zmianę cennika Hammer+ na stronie: dodaj nowy plan, zmień istniejący albo go usuń. ${CARD} Cena w walucie sklepu (np. 30 = 30 zł, gdy sklep jest w PLN). dni: 0 = na zawsze.`,
    strict: true,
    input_schema: object({
      operacja: oneOf(['dodaj', 'zmien', 'usun'], 'dodaj, zmien albo usun'),
      plan: str('Przy zmien/usun: id albo nazwa istniejącego planu (ze stan_panelu); przy dodaj: ""'),
      nazwa: str('Nazwa planu, np. „Hammer+ na 30 dni” (przy usun: "")'),
      dni: int('Na ile dni (0 = na zawsze; przy usun: 0)'),
      cena: { type: 'number', description: 'Cena w walucie sklepu, np. 30 albo 14.99 (przy usun: 0)' },
    }),
  },
  {
    name: 'opublikuj_wersje',
    description:
      `Przygotuj publikację wersji launchera z instalatora, który JUŻ jest wgrany na serwer (Panel admina → Launcher → Wersje launchera → Wgraj instalator). ${CARD} ` +
      'Po publikacji strona daje ten instalator do pobrania, a zainstalowane launchery same się aktualizują. Plików nie wgrywasz – gdy nic nie czeka, powiedz właścicielowi, żeby wgrał .exe w panelu.',
    strict: true,
    input_schema: object({
      plik: str('Nazwa wgranego pliku .exe (ze stan_panelu) albo "" = najnowszy wgrany'),
      wersja: str('Numer wersji, np. 1.0.1, albo "" = z nazwy pliku'),
      co_nowego: str('„Co nowego” – pokaże się w launcherze (krótko, punkty „– …”), może być ""'),
      ogloszenie_discord: bool('Czy ogłosić nową wersję na Discordzie (przed premierą i tak poczeka na start)'),
    }),
  },
  {
    name: 'aktualnosc',
    description: `Przygotuj nową aktualność w launcherze (zakładka Aktualności i strona), opcjonalnie też na Discordzie. ${CARD}`,
    strict: true,
    input_schema: object({
      tytul: str('Tytuł (do 120 znaków)'),
      tresc: str('Treść (do 600 znaków)'),
      discord: bool('Czy opublikować też na Discordzie'),
    }),
  },
  {
    name: 'ogloszenie_discord',
    description: `Przygotuj ogłoszenie na kanale ogłoszeń na Discordzie. ${CARD} Ping „everyone” tylko, gdy właściciel wyraźnie o to prosi.`,
    strict: true,
    input_schema: object({
      tytul: str('Tytuł (do 120 znaków)'),
      tresc: str('Treść (do 3500 znaków, można **pogrubiać**)'),
      rodzaj: oneOf(ANN_KINDS, 'ogloszenie, aktualizacja, wydarzenie albo wazne'),
      ping: oneOf(ANN_PINGS, 'none = bez pingu, role = rola Ogłoszenia, everyone = @everyone'),
    }),
  },
  {
    name: 'komunikat_launchera',
    description: `Przygotuj pasek komunikatu na górze launchera (np. przerwa techniczna) albo jego wyłączenie. ${CARD}`,
    strict: true,
    input_schema: object({
      operacja: oneOf(['ustaw', 'wylacz'], 'ustaw albo wylacz'),
      tekst: str('Treść (do 240 znaków; przy wylacz: "")'),
      poziom: oneOf(LEVELS, 'info, warning albo critical'),
      godziny: int('Ile godzin ma wisieć (0 = do odwołania)'),
    }),
  },
  {
    name: 'kod_hammer_plus',
    description: `Przygotuj kod Hammer+ dla gracza (konto Minecraft, nick sprawdzany w Mojang). ${CARD} Kod pojawi się po kliknięciu – do skopiowania i wysłania graczowi.`,
    strict: true,
    input_schema: object({ nick: str('Nick Minecraft gracza'), dni: int('Na ile dni (0 = na zawsze)') }),
  },
  {
    name: 'daj_mlotki',
    description:
      `Przygotuj dopisanie (albo zabranie) młotków 🔨 – waluty Sklepu w Hammer Launcherze – na koncie Minecraft gracza: nagroda w konkursie, przeprosiny za błąd, korekta. ${CARD} ` +
      'Ceny w sklepie, paczki młotków i dzienny prezent z Hammer+ właściciel zmienia w Panel admina → Sklep (paczki: Hammer+ i płatności → Cennik w złotych; aktualne wartości są w stan_panelu → sklep).',
    strict: true,
    input_schema: object({
      nick: str('Nick Minecraft gracza'),
      ile: int('Ile młotków dopisać (liczba ujemna = zabrać)'),
      powod: str('Krótki opis, który gracz zobaczy w historii portfela, np. „Nagroda w konkursie”; "" = „Prezent od Hammer Launchera”'),
    }),
  },
  {
    name: 'kod_rabatowy',
    description:
      `Przygotuj kod promocyjny albo kod twórcy – rabat na Hammer+ (na stronie w okienku „Dla którego konta Minecraft?” i w launcherze), na paczki młotków i / albo na oferty i subskrypcje kupowane w launcherze (Sklep → „Hammer+ i młotki” → przy zakupie pole „Kod twórcy albo promocyjny”). Subskrypcja kupiona z kodem zostaje w tej cenie co miesiąc; twórca dostaje młotki tylko za pierwszą płatność. ${CARD} ` +
      'Kod twórcy / streamera to rabat dla widzów jednej osoby (TikTok, Twitch, Kick, YouTube): podaj jej nazwę, a panel pokaże, ile osób kupiło z jej kodem. ' +
      'Kod twórcy działa zawsze na wszystko – każdy plan Hammer+, każdą paczkę młotków i każdą ofertę (na_hammer_plus, na_mlotki, na_oferty, plany i paczki liczą się tylko przy kodzie promocyjnym). ' +
      'Ten sam kod widzowie wpisują też w Sklepie z kosmetykami w „Wspieraj twórcę”: tam nie mają rabatu, ceny się nie zmieniają, a twórca dostaje procent z ich zakupów za młotki (stan_panelu → sklep → wspieraj_tworce). ' +
      'Gdy podasz jej nick z serwera Discord, bot wyśle jej na priv szczegóły kodu i da znać o każdym zakupie. Rabat zawsze w procentach (1–90%) – stałej kwoty w złotych nie ma. ' +
      'Każdy produkt może mieć własny procent: rabat_procent to rabat główny, a rabaty_planow i rabaty_paczek ustawiają inny procent dla wybranych planów Hammer+ i paczek młotków (np. plan na zawsze −25%, paczka 1000 −5%); produkt bez własnego procentu ma rabat główny. ' +
      'Twórca może dostawać młotki 🔨 za każdy zakup z jego kodem: stałą liczbę (nagroda_mlotki) albo procent zapłaconej kwoty (nagroda_procent; 1 zł = 100 młotków) – wtedy potrzebny jest jego nick z Minecrafta (nick_minecraft), bo młotki trafiają na konto Minecraft.',
    strict: true,
    input_schema: object({
      rodzaj: oneOf(['promo', 'creator'], 'promo = kod promocyjny, creator = kod twórcy'),
      kod: str('Kod, np. ZIMA10 (4–24 znaki: litery, cyfry, - i _), albo "" = wymyśl sam'),
      rabat_procent: int('Rabat główny w procentach: 1–90 – dla każdego produktu, który nie ma własnego procentu'),
      rabaty_planow: list('Własny procent dla wybranych planów Hammer+, każdy jako "plan=procent" (plan: id albo nazwa ze stan_panelu), np. "Hammer+ na zawsze=25"; [] = każdy plan ma rabat główny'),
      rabaty_paczek: list('Własny procent dla wybranych paczek młotków, każdy jako "liczba młotków=procent", np. "1000=5", "5000=15"; [] = każda paczka ma rabat główny'),
      limit_uzyc: int('Ile razy można go użyć łącznie (0 = bez limitu)'),
      dni_waznosci: int('Ile dni ma działać od teraz (0 = bez końca)'),
      plany: list('Kod promocyjny: id albo nazwy planów, na które działa (ze stan_panelu); [] = na każdy plan. Kod twórcy działa zawsze na każdy plan'),
      na_hammer_plus: bool('Kod promocyjny: czy działa na Hammer+ kupowany na stronie (zwykle true). Kod twórcy: zawsze tak'),
      na_mlotki: bool('Kod promocyjny: czy działa na paczki młotków kupowane w launcherze (Sklep → Hammer+ i młotki). Kod twórcy: zawsze tak'),
      na_oferty: bool('Kod promocyjny: czy działa na oferty i subskrypcje z launchera (stan_panelu → oferty_i_subskrypcje) – na każdą z nich. Kod twórcy: zawsze tak'),
      paczki: list('Kod promocyjny: paczki młotków, na które działa – liczby młotków, np. "1000", "5000"; [] = na każdą paczkę. Kod twórcy działa zawsze na każdą paczkę'),
      nagroda_mlotki: int('Kod twórcy: ile młotków twórca dostaje za każdy zakup z kodem (0 = bez stałej nagrody)'),
      nagroda_procent: int('Kod twórcy: jaki procent zapłaconej kwoty wraca do twórcy w młotkach, 1–100 (0 = nie w procentach)'),
      nick_minecraft: str('Kod twórcy z nagrodą: nick twórcy w Minecrafcie – na to konto trafiają młotki; inaczej ""'),
      tworca: str('Przy kodzie twórcy: jego nazwa (np. nick z TikToka); inaczej ""'),
      discord_tworcy: str('Nick twórcy na serwerze Discord (albo ID konta) albo "" – bot wyśle mu szczegóły kodu na priv, a twórca nie użyje własnego kodu'),
      tiktok: str('Przy kodzie twórcy: jego TikTok (link albo @nazwa) albo ""'),
      twitch: str('Przy kodzie twórcy: jego Twitch (link albo nazwa) albo ""'),
      kick: str('Przy kodzie twórcy: jego Kick (link albo nazwa) albo ""'),
      youtube: str('Przy kodzie twórcy: jego YouTube (link albo @nazwa) albo ""'),
      raz_na_osobe: bool('Czy jedna osoba może go użyć tylko raz (zwykle true)'),
      tylko_pierwszy_zakup: bool('Czy działa tylko przy pierwszym zakupie (pierwszy Hammer+ albo pierwsza paczka młotków)'),
    }),
  },
  {
    name: 'przedmiot_na_kod',
    description:
      `Przygotuj przedmiot na kod: gracz wpisuje kod w Hammer Launcherze (Szafa → „Mam kod”) i dostaje jedną rzecz na swoje konto – bez Hammer+: tytuł (rangę) nad nickiem, wejście z efektem, chód, pozę, graffiti, ubranie, dodatek, pelerynę, skórkę przedmiotu albo emotkę. ${CARD} ` +
      'Kilka rzeczy naraz, młotki albo Hammer+ → kod_prezent. Pelerynę albo skina z obrazka robi się w Panel admina → Kody → „Przedmioty na kod” (tam wgrywa się obrazek) – wtedy powiedz to właścicielowi zamiast przygotowywać kartę.',
    strict: true,
    input_schema: object({
      nazwa: str('Nazwa, którą zobaczą gracze, np. „Korona Zimy 2026”'),
      kod: str('Kod, np. KORONA2026 (4–24 znaki), albo "" = wymyśl sam'),
      rodzaj: oneOf(['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'emote', ...codes.ITEM_SKIN_SLOTS, ...codes.STYLE_SLOTS, 'spray', ...codes.WARDROBE_SLOTS, ...codes.TRAVEL_SLOTS], 'cape = jedna z peleryn Hammer+, wings, halo, hat, pet, trail (smuga), emote, skórka przedmiotu: sword (miecz), pickaxe (kilof), bow (łuk), shield (tarcza), axe (siekiera), trident (trójząb), rod (wędka), title (tytuł, „ranga” nad nickiem), entrance (wejście z efektem), walk (chód, np. ninja), pose (poza, np. skrzyżowane ręce), spray (graffiti); garderoba: shirt (koszulka / bluza), pants (spodnie), shoes (buty), hands (na dłonie), neck (na szyję), face (na twarz), back (na plecy), aura; w drodze: elytra (wygląd elytry), boat (na łódkę), horse (na konia)'),
      ktory: str('Nazwa albo id rzeczy, np. „Król PvP”, „Anielskie”, crown, sword_fire – gdy nie wiesz, wpisz, co powiedział właściciel: w odpowiedzi dostaniesz listę'),
      ile_osob: int('Ile osób może go dostać (0 = bez limitu)'),
      na_ile_dni: int('Na ile dni od wpisania kodu gracz dostaje rzecz (0 = na zawsze)'),
      kod_dziala_dni: int('Przez ile dni od teraz kod działa – potem nikt nowy go nie użyje, a kto zdążył, zatrzymuje rzecz (0 = bez końca)'),
      og: bool('Odznaka OG w launcherze (z numerem sztuki)'),
      tylko_hammer_plus: bool('Tylko dla graczy z Hammer+'),
      nicki: str('Tylko dla tych kont Minecraft (nicki po przecinku) albo "" = dla każdego'),
    }),
  },
  {
    name: 'edycja_limitowana',
    description:
      `Przygotuj edycję limitowaną rzeczy ze Sklepu w launcherze („dostępne tylko do 31 grudnia”): do tej daty można ją kupić, dostać na kod albo wygrać, a potem mają ją tylko ci, którzy zdążyli. ${CARD} ` +
      'operacja "ustaw" ustawia edycję albo zmienia jej daty (też przedłuża), "zakoncz" kończy ją od razu. Kto ma rzecz, nigdy jej nie traci. Trwające edycje: dzial_panelu "sklep" → limitowane. Przedmiot na kod ma własną datę (przedmiot_na_kod → kod_dziala_dni).',
    strict: true,
    input_schema: object({
      operacja: oneOf(['ustaw', 'zakoncz'], 'ustaw albo zakoncz'),
      rodzaj: oneOf(['cape', 'wings', 'halo', 'hat', 'pet', 'trail', 'emote', ...codes.ITEM_SKIN_SLOTS, ...codes.STYLE_SLOTS, 'spray', ...codes.WARDROBE_SLOTS, ...codes.TRAVEL_SLOTS], 'Rodzaj rzeczy – jak w przedmiot_na_kod'),
      ktory: str('Nazwa albo id rzeczy, np. „Galaktyczne”, pirate – gdy nie wiesz, wpisz, co powiedział właściciel: w odpowiedzi dostaniesz listę'),
      do_kiedy: str('Koniec w polskim czasie: RRRR-MM-DD GG:MM, np. „2026-12-31 18:00”; przy "zakoncz": ""'),
      od_kiedy: str('Początek w polskim czasie: RRRR-MM-DD GG:MM albo "" = od zaraz'),
    }),
  },
  {
    name: 'powiadomienia_na_priv',
    description:
      'Przygotuj wysłanie na priv do każdej zweryfikowanej osoby z daną rolą na Discordzie – np. „wyślij każdemu z rolą Członek” – albo listy „Powiadomienia” (wybór ról z pingami: Ogłoszenia, Ping giveaway, Aktualizacje, Ping partnerski, Ping sklep, Ping wydarzenia), ' +
      'albo – gdy właściciel mówi o JEDNEJ roli z pingami („wyślij każdemu na pv embed z rolą ping giveaway”, „zapytaj wszystkich, czy chcą pingi o giveawayach”) – pytania o tę jedną rolę: pytanie = jej nazwa („giveaway”, „sklep”, „partner”…); ' +
      'każdy dostaje kartę z nazwą roli, pytaniem (np. „Czy chcesz dostawać powiadomienia o giveawayach?”) i przyciskami „Tak, chcę” / „Nie, dzięki”, a kto ma już tę rolę, nie jest pytany. ' +
      `${CARD} Bot wysyła powoli (jedna wiadomość co ok. 3 s, żeby Discord nie uznał tego za spam) i każdemu tylko raz: kto już dostał listę (też tę po weryfikacji) albo to samo pytanie, jest pomijany, chyba że ponownie = true. ` +
      'Kto wybierze, dostaje role od razu. Postęp widać w stan_panelu, wynik przyjdzie na kanał logów. operacja "zatrzymaj" zatrzymuje trwającą wysyłkę.',
    strict: true,
    input_schema: object({
      operacja: oneOf(['wyslij', 'zatrzymaj'], 'wyslij albo zatrzymaj'),
      rola: str('Nazwa albo ID roli, np. „Członek”, „Partner”; "" = rola zweryfikowanych (Członek)'),
      pytanie: str('Jedna rola z pingami, o którą zapytać („giveaway”, „sklep”, „partner”, „wydarzenia”, „ogłoszenia”, „aktualizacje”) albo "" = cała lista „Powiadomienia”'),
      ponownie: bool('Czy wysłać też tym, którzy już dostali listę (albo to pytanie) – zwykle false'),
      tekst: str('Własne pierwsze zdanie listy albo – przy pytaniu – własne pytanie (do 500 znaków); "" = domyślne („Czy chcesz dostawać powiadomienia o giveawayach?” / „Cześć! Wybierz z listy…”)'),
    }),
  },
  {
    name: 'panel_powiadomien',
    description:
      `Przygotuj kartę z przyciskiem „Wybierz powiadomienia” na wybranym kanale Discorda: każdy klika i zaznacza na swojej prywatnej liście, o czym chce dostawać pingi (to, co już ma, jest zaznaczone). ${CARD} ` +
      'Na kanale z rolami przyciski już są (każdy może tam kliknąć) – ta karta przydaje się na innym kanale, np. #chat albo #ogłoszenia.',
    strict: true,
    input_schema: object({
      kanal: str('Nazwa albo ID kanału, np. „chat”'),
      tekst: str('Własny opis nad przyciskiem (do 500 znaków) albo "" = domyślny'),
    }),
  },
  {
    name: 'giveaway_discord',
    description:
      `Giveawaye na Discordzie. operacja "lista": pokazuje trwające i ostatnie (uczestnicy, zwycięzcy, kto co odebrał) – bez karty; "nagrody": wszystko, co bot może wydać sam (nazwy i klucze) – bez karty. "start", "zakoncz" (przed czasem) i "losuj_ponownie": ${CARD} ` +
      `Nagrodę bot wydaje sam, raz, na konto Minecraft, które poda zwycięzca: młotki 🔨 (waluta Sklepu w launcherze), Hammer+ na dni albo na zawsze i każda rzecz ze Sklepu (${Object.values(shop.KINDS).map((k) => k.name.toLowerCase()).join(', ')}; nowe rodzaje dochodzą same) albo przedmiot na kod z „Kodów” (peleryny z obrazka, skiny, numerowane OG). ` +
      'Kilka nagród łączysz w polu nagrody („Hammer+ 30 dni, 1000 młotków, Peleryna: Złota”) – dostaje je KAŻDY zwycięzca; inne na miejsca daje nagrody_miejsc. Inne nagrody (np. Nitro) wydaje zespół w tickecie.',
    strict: true,
    input_schema: object({
      operacja: oneOf(['lista', 'nagrody', 'start', 'zakoncz', 'losuj_ponownie'], 'lista, nagrody, start, zakoncz albo losuj_ponownie'),
      giveaway: str('Przy zakoncz / losuj_ponownie: ID albo nagroda giveawayu (z operacji lista); inaczej ""'),
      nagroda: str('Przy start: nazwa nagrody na karcie, np. „Świąteczny giveaway”; "" = nazwa z wybranych nagród'),
      nagrody: str('Przy start: co bot wyda sam KAŻDEMU zwycięzcy (przy nagrody_miejsc: pozostałym), po przecinku – „1000 młotków”, „Hammer+ 30 dni” / „Hammer+ na zawsze”, rzecz ze Sklepu po nazwie albo kluczu (z operacji nagrody), przedmiot na kod po nazwie albo kodzie; "" = bez'),
      nagrody_miejsc: str('Przy start: osobne nagrody na miejsca, np. „1: Hammer+ na zawsze + 5000 młotków; 2: Skrzydła: Anielskie”; "" = wszyscy dostają to samo'),
      mlotki: int('Przy start: ile młotków dostaje KAŻDY zwycięzca (0 = bez młotków, najwyżej 100000)'),
      hammer_plus_dni: int('Przy start: Hammer+ na ile dni (0 = na zawsze, -1 = bez Hammer+)'),
      czas: str('Przy start: jak długo, np. „30m”, „2h”, „1d”, „1w”, „1d12h”'),
      zwyciezcy: int('Przy start: ilu zwycięzców (1–20); przy losuj_ponownie: ilu nowych (zwykle 1)'),
      kanal: str('Przy start: nazwa albo ID kanału; "" = kanał z giveawayami'),
      opis: str('Przy start: dodatkowy opis na karcie giveawayu (do 600 znaków) albo ""'),
      wymagana_rola: str('Przy start: nazwa roli, którą trzeba mieć, żeby dołączyć, albo ""'),
      min_zaproszen: int('Przy start: ile ważnych zaproszeń trzeba mieć (0 = bez wymogu)'),
      ping: bool('Przy start: czy pingnąć rolę Ping giveaway'),
      jako_kod: bool('Przy start: nagroda jako kod-prezent – każdy zwycięzca dostaje jednorazowy kod i wpisuje go w launcherze (Szafa → „Mam kod”), bez podawania nicku; zwykle true'),
      tylko_premium: bool('Przy start: true = dołączyć mogą tylko gracze z Minecraft premium (konto Minecraft połączone z Discordem na stronie) – zwykle true; false = każdy, gdy nagroda nie jest z launchera. Przy losuj_ponownie: true = wymień tylko zwycięzców bez Minecraft premium (po jednym nowym za każdego), inaczej false'),
    }),
  },
  {
    name: 'kod_prezent',
    description:
      `Przygotuj kod-prezent: jeden kod, który daje naraz młotki 🔨, Hammer+ na dni albo na zawsze i rzeczy z launchera (tytuły nad nickiem, wejścia, graffiti, ubrania, peleryny, skrzydła, emotki, skórki przedmiotów…) lub przedmioty na kod z „Kodów” – np. paczkę kosmetyków albo jedną kosmetykę. ${CARD} ` +
      'Gracz wpisuje kod w Hammer Launcherze (Szafa → „Mam kod”) i wszystko trafia na konto Minecraft zalogowane w launcherze. Każde konto może użyć kodu raz; ile osób – ile_osob. Kod jest do rozdania (np. w konkursie, w nagrodę), nie zamienia się go na pieniądze. Nazwy rzeczy: giveaway_discord z operacją "nagrody".',
    strict: true,
    input_schema: object({
      nagrody: str('Co daje kod, po przecinku – „1000 młotków”, „Hammer+ 30 dni” / „Hammer+ na zawsze”, rzeczy z launchera jako „Rodzaj: Nazwa” (np. „Tytuł nad nickiem: Legenda”), przedmioty na kod po nazwie albo kodzie'),
      nazwa: str('Nazwa kodu widoczna w panelu i w launcherze, np. „Paczka świąteczna”, albo "" = z nagród'),
      kod: str('Własny kod (4–24 znaki: litery, cyfry, „-”, „_”) albo "" = losowy (HG-XXXX-XXXX-XXXX – najbezpieczniejszy)'),
      ile_osob: int('Ilu osobom (kontom Minecraft) kod może zadziałać – zwykle 1'),
      dni_waznosci: int('Ile dni kod można wpisać (0 = bez końca)'),
      notatka: str('Notatka dla zespołu (np. dla kogo) albo ""'),
    }),
  },
];
const NAMES = new Set(TOOLS.map((t) => t.name));

const clip = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const oneLine = (value, max) => clip(value, max * 2).replace(/\s+/g, ' ').slice(0, max);
const money = (cents, currency) => `${(cents / 100).toFixed(2).replace('.', ',')} ${String(currency || '').toUpperCase()}`.trim();

/** Installers on the server that no release uses yet → [{ name, size, at }], the newest first. */
function waitingInstallers() {
  const used = new Set(store.releases().flatMap((r) => [r.file, r.blockmap].filter(Boolean)));
  return releases
    .filesOnDisk()
    .filter((f) => !used.has(f.name) && /\.exe$/i.test(f.name))
    .sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0) || b.name.localeCompare(a.name, 'en', { numeric: true }));
}
/** The version in an installer's name: Hammer-Launcher-Setup-1.0.1.exe → 1.0.1. */
const versionOf = (file) => /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.exe$/i.exec(String(file))?.[1] ?? '';

/**
 * „Sklep” for stan_panelu: the packs, the gift, the deal, the prices and how many młotki are out there. The price of
 * every one of the ~160 things comes only with `full` (dzial_panelu "sklep", grouped by kind) – stan_panelu has to
 * stay short.
 */
/**
 * Things by kind – a thing's name is „Kind: Name”, so the kind is said once: { '<kind>': [what(thing, its short name)] }.
 * The lists grew with the wardrobe (clothes, things for the face and the back, auras); one line per thing with its
 * kind repeated no longer fits one answer.
 */
function byKind(things, what) {
  const out = {};
  for (const t of things) {
    const at = t.name.indexOf(': ');
    (out[at > 0 ? t.name.slice(0, at) : 'Inne'] ??= []).push(what(t, at > 0 ? t.name.slice(at + 2) : t.name));
  }
  return out;
}

/** Every thing by kind and price, a star on what Hammer+ does not lend (titles, limited editions, what the owner took out): { 'Tytuł nad nickiem': ['200: Legenda*, …'] }.
 * Kinds with the very same names and prices (the item skins) share one line: { 'Skórka miecza / Skórka kilofa': [ … ] }. */
function byPrice(things) {
  const out = {};
  for (const [kind, list] of Object.entries(byKind(things, (t, name) => [t.price, t.plus ? name : `${name}*`]))) {
    const prices = new Map();
    for (const [price, name] of list) prices.set(price, [...(prices.get(price) || []), name]);
    out[kind] = [...prices].map(([price, names]) => `${price}${price === 0 ? ' (nie w sprzedaży)' : ''}: ${names.join(', ')}`);
  }
  const same = new Map();
  for (const [kind, lines] of Object.entries(out)) same.set(JSON.stringify(lines), [...(same.get(JSON.stringify(lines)) || []), kind]);
  return Object.fromEntries([...same].map(([lines, kinds]) => [kinds.join(' / '), JSON.parse(lines)]));
}

/** The limited editions that run or wait, in one short line („Skrzydła: Galaktyczne do 31.12, 18:00 (ma 12) · … i 3 inne”) – null: none. */
function limitedLine(rows, most = 4) {
  const short = (ms) => require('../lib/intl').dateText(ms, 'pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const list = rows.filter((r) => r.state !== 'over');
  if (!list.length) return null;
  const said = list.slice(0, most).map((r) => `${r.name} ${r.state === 'waits' ? `od ${short(r.from)} ` : ''}do ${short(r.until)} (ma ${r.owners})`).join(' · ');
  return `${said}${list.length > most ? ` · i ${list.length - most} ${list.length - most === 1 ? 'inna' : 'innych'}` : ''}`;
}

/** The standard price of every kind, the kinds of one price together: „400: Peleryna, Spodnie, Na plecy · 450: …”. */
function byStandard(kinds) {
  const prices = new Map();
  for (const k of kinds) prices.set(k.price, [...(prices.get(k.price) ?? []), k.name]);
  return [...prices].sort(([a], [b]) => a - b).map(([price, names]) => `${price}: ${names.join(', ')}`).join(' · ');
}

function shopState(currency, { full = false } = {}) {
  const a = shop.adminJson(currency);
  const own = a.things.filter((t) => t.own);
  const editions = full ? limitedLine(a.limited) : null;
  return {
    paczki_mlotkow: a.packs.map((p) => ({ mlotki: p.hammers, cena: p.price / 100, bonus_procent: p.bonus })),
    mlotki_dziennie_z_hammer_plus: a.daily,
    okazja_dnia: a.today ? { co: a.today.name, cena: a.today.price, zamiast: a.today.was, wybrana_recznie: Boolean(a.today.picked) } : null,
    // every thing has its own price; a thing without one costs the standard price of its kind
    ceny_wlasne: own.length ? Object.fromEntries(own.map((t) => [t.name, t.price])) : 'brak – każda rzecz kosztuje cenę standardową swojego rodzaju',
    // (one line – stan_panelu has to stay short; in full every price stands beside its things)
    ceny_standardowe: full ? 'widać w ceny_rzeczy' : byStandard(a.kinds),
    // (in full: per kind one line per price – „500: Bluza Hammer, Garnitur, …” – so a few hundred things fit one answer)
    ceny_rzeczy: full ? byPrice(a.things) : 'cena każdej rzeczy: dzial_panelu "sklep"',
    // what Hammer+ lends while it runs (the switches „W Hammer+”) and what it takes off when one buys
    w_hammer_plus: full
      ? 'wszystko bez gwiazdki * w ceny_rzeczy'
      : `${a.things.filter((t) => t.plus).length} z ${a.things.length} rzeczy (bez tytułów i limitowanych)`,
    ...(editions && { limitowane: editions }),
    znizka_z_hammer_plus_procent: a.plusPercent,
    ...(full && { przekuwanie: a.reforge.on ? reforge.pricesLine(a.reforge) : 'wyłączone' }),
    // „Wspieraj twórcę” in the launcher's Sklep: a typed creator code gives its creator this part of every purchase
    ...(a.giftPlus && { prezenty_dla_znajomych: 'ze zniżką z Hammer+' }), // (said only when the owner switched it on: the answer has a limit)
    wspieraj_tworce: a.supportPercent ? { procent_dla_tworcy: a.supportPercent, dni_dzialania_kodu: a.supportDays } : 'wyłączone',
    portfele: a.stats.wallets, mlotki_w_portfelach: a.stats.hammers, wydane_mlotki: a.stats.spent,
  };
}

/** What stan_panelu answers (`full`: dzial_panelu asks for one area in full). */
function panelState(ctx, { full = false } = {}) {
  const currency = ctx.currency();
  const release = store.currentRelease();
  const alert = store.getAlert?.();
  return {
    waluta: String(currency).toUpperCase(),
    // (the newer areas – connections, partners and streamers, contests, featured servers, the season, orders: src/web/agentmore.js)
    ...require('./agentmore').state(ctx),
    plany_hammer_plus: store.plusPlans().map((p) => ({ id: p.id, nazwa: p.name, dni: p.days, cena: p.price / 100 })),
    instalatory_do_publikacji: waitingInstallers().map((f) => f.name),
    aktualna_wersja: release?.version ?? null,
    wersje: store.releases().map((r) => r.version).slice(-8),
    ostatnie_aktualnosci: store.newsList().slice(0, 5).map((n) => n.title),
    kody_rabatowe: codes.promos().slice(0, 15).map((p) => {
      const row = codes.promoRow(p, { currency });
      return {
        kod: p.code, rodzaj: p.kind === 'creator' ? `kod twórcy (${p.creator?.name})` : 'kod promocyjny', rabat: row.label, stan: row.state, zakupy: p.uses.length,
        // each product's own discount – only when they differ
        ...(row.mixed && { rabat_glowny: codes.promoLabel({ ...p, percents: null }, currency), rabaty_produktow: Object.fromEntries(row.discounts.map((d) => [d.name, d.label])) }),
        dziala_na: p.kind === 'creator' ? 'wszystko: Hammer+, paczki młotków i oferty (a w Sklepie z kosmetykami „Wspieraj twórcę” bez rabatu)' : [row.plus ? 'Hammer+' : null, row.hammers ? 'paczki młotków' : null, row.offers ? 'oferty' : null].filter(Boolean).join(' i '),
        ...(row.reward && { nagroda_tworcy: row.rewardLabel, konto_minecraft_tworcy: row.creator?.nick ?? null, mlotki_dla_tworcy_dotad: row.rewarded }),
      };
    }),
    przedmioty_na_kod: codes.items().slice(0, 15).map((i) => ({ kod: i.code, nazwa: i.name, rodzaj: codes.kindName(i), ma_go: i.owners.length, limit: i.maxPeople })),
    komunikat: alert ? { tekst: alert.text, poziom: alert.level } : null,
    sklep: shopState(currency, { full }),
    powiadomienia_na_priv: pingsJob(ctx),
  };
}

/** The send of the „Powiadomienia” list as stan_panelu tells it. */
function pingsJob(ctx) {
  const job = ctx.pings?.status?.();
  if (!job) return null;
  const state = { running: 'trwa', done: 'skończona', stopped: 'zatrzymana', paused: 'wstrzymana (Discord: za szybko – wyślij jeszcze raz za godzinę)', failed: `przerwana błędem: ${job.error ?? ''}` }[job.running ? 'running' : job.state] ?? job.state;
  return {
    rola: job.roleName, co: job.ask ? `pytanie o rolę „${job.askLabel}”` : 'lista „Powiadomienia”', stan: state, do_wyslania: job.total, wyslano: job.sent, zamkniete_dm: job.closed, bledy: job.failed,
    pominieto_juz_dostali: job.skipped, ...(job.ask ? { maja_juz_te_role: job.has ?? 0 } : {}), zostalo_minut: job.minutesLeft || undefined, start: new Date(job.startedAt).toISOString(),
  };
}

/** powiadomienia_na_priv → the card (async: the member list is fetched from Discord). */
async function preparePingsDm(input, ctx) {
  const pings = ctx.pings;
  if (!pings) return 'Bot nie jest połączony z Discordem – spróbuj za chwilę.';
  const job = pings.status();
  if (input.operacja === 'zatrzymaj') {
    if (!job?.running) return 'Teraz nic się nie wysyła – nie ma czego zatrzymywać. Powiedz to właścicielowi.';
    push(ctx, { type: 'pingsdm', op: 'stop', fields: { roleName: job.roleName, sent: job.sent, total: job.total } });
    return READY('Zatrzymaj wysyłkę „Powiadomienia”');
  }
  if (job?.running) return `Wysyłka już trwa (rola ${job.roleName}: wysłano ${job.sent} z ${job.total}, zostało ok. ${job.minutesLeft} min). Nowej nie przygotowuję – poczekaj albo ją zatrzymaj (operacja "zatrzymaj").`;
  const askWanted = oneLine(input.pytanie ?? '', 40);
  const p = await pings.preview(input.rola, { again: false, ask: askWanted });
  if (!p) {
    const roles = (await pings.roles()).slice(0, 40).map((r) => `${r.name} (${r.members})`);
    return roles.length ? `Nie ma roli „${oneLine(input.rola, 60)}”. Role na serwerze (ile osób): ${roles.join(', ')}. Zapytaj właściciela, o którą chodzi.` : 'Nie widzę ról serwera – bot chyba nie jest połączony z Discordem.';
  }
  if (p.askUnknown) return `Nie ma roli z pingami „${askWanted}”. Są: ${(p.pings ?? []).join(', ') || 'żadne'}. Zapytaj właściciela, o którą chodzi.`;
  if (!p.members) return `Nikt zweryfikowany nie ma roli ${p.role.name} – nie ma do kogo wysłać.`;
  const again = input.ponownie === true;
  const ask = p.ask;
  const what = ask ? `pytanie o rolę „${ask.label}”` : 'listę';
  const open = p.members - (p.has ?? 0);
  if (ask && !open) return `Wszyscy z rolą ${p.role.name} (${p.members}) mają już rolę „${ask.label}” – nie ma kogo pytać.`;
  if (!p.toSend && !again) return `Wszyscy z rolą ${p.role.name}${ask ? `, którzy nie mają jeszcze roli „${ask.label}” (${open}),` : ` (${p.members})`} już dostali ${what}. Jeśli właściciel chce wysłać ${ask ? 'je' : 'ją'} jeszcze raz, przygotuj kartę z ponownie = true.`;
  const text = clip(input.tekst, 500);
  push(ctx, {
    type: 'pingsdm', op: 'send',
    fields: {
      role: p.role.id, roleName: p.role.name, members: p.members, toSend: p.toSend, already: p.already, again, text, gapSeconds: Math.round(GAP_MS / 1000),
      ...(ask ? { ask: ask.key, askLabel: ask.label, question: text || ask.question, has: p.has ?? 0 } : {}),
    },
  });
  const count = again ? open : p.toSend;
  const minutes = Math.max(1, Math.ceil((count * GAP_MS) / 60_000));
  if (ask) {
    return `${READY(`Pytanie o rolę „${ask.label}” na priv – rola ${p.role.name}`)} Pójdzie do ${count} osób (${p.has ?? 0} ma już rolę „${ask.label}” – ich nie pytam; ${p.already} już dostało to pytanie${again ? ', ale dostaną ponownie' : ' – pominięci'}), potrwa ok. ${minutes} min. ` +
      `Każdy zobaczy „${text || ask.question}” i przyciski „Tak, chcę” / „Nie, dzięki”. Powiedz też, że osoby z zamkniętym priv go nie dostaną, a przyciski są zawsze na kanale z rolami.`;
  }
  return `${READY(`Lista „Powiadomienia” na priv – rola ${p.role.name}`)} Pójdzie do ${count} osób (${p.already} już ją dostało${again ? ', ale dostaną ponownie' : ' – pominięci'}), potrwa ok. ${minutes} min. Powiedz też, że osoby z zamkniętym priv jej nie dostaną, a przyciski są zawsze na kanale z rolami.`;
}

/** panel_powiadomien → the card. */
function preparePingsPanel(input, ctx) {
  const pings = ctx.pings;
  if (!pings) return 'Bot nie jest połączony z Discordem – spróbuj za chwilę.';
  const channels = pings.channels();
  if (!channels.length) return 'Nie widzę kanałów, na których bot może pisać – bot chyba nie jest połączony z Discordem.';
  const found = pings.findChannel(input.kanal);
  if (!found) return `Nie ma kanału „${oneLine(input.kanal, 60)}”, na którym bot może pisać. Kanały: ${channels.slice(0, 50).map((c) => c.name).join(', ')}. Zapytaj właściciela, o który chodzi.`;
  push(ctx, { type: 'pingspanel', channels: channels.slice(0, 100), fields: { channel: found.id, channelName: found.name, text: clip(input.tekst, 500) } });
  return READY(`Przycisk „Wybierz powiadomienia” na #${found.name}`);
}

// ───────────── Giveaways on Discord ─────────────
const MAX_GIVEAWAY_HAMMERS = 100_000; // = giveaways.MAX_HAMMERS (a test keeps them equal)
const plWhen = (ms) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
/** "odebrał 500 młotków na konto Notch" – one winner's prize as "lista" tells it. */
function claimLine(w, now = Date.now()) {
  if (w.out) return 'wymieniony w ponownym losowaniu – nagrody nie odbierze';
  const c = w.claim;
  if (!c) return now > w.deadline ? 'nie odebrał w 48 godzin – o wydaniu decyduje zespół' : `jeszcze nie odebrał (czas do ${plWhen(w.deadline)})`;
  if (c.status !== 'granted') return 'zgłoszone zespołowi – wyda ręcznie';
  const got = c.parts
    ? c.parts.map((p) => `${p.name}${p.status === 'had' ? ' (już miał – nic nie dodano)' : p.status === 'team' ? ' (wyda zespół)' : ''}`).join(', ')
    : [c.hammers ? `${c.hammers} młotków` : null, c.code ? `kod Hammer+${c.days === 0 ? ' na zawsze' : c.days ? ` na ${c.days} dni` : ''}` : null].filter(Boolean).join(' i ');
  return `odebrał: ${got || 'nagrodę'} na konto Minecraft ${c.nick ?? '?'} (${plWhen(c.at)}${c.route === 'button' ? ', przyciskiem pod wynikami' : ', w tickecie'})${c.rest ? '; resztę nagrody wydaje zespół' : ''}`;
}
const giveawayRow = (g) => ({
  id: g.id,
  nagroda: g.prize,
  stan: g.ended ? 'zakończony' : 'trwa',
  koniec: plWhen(g.endsAt),
  kanal: g.channel ? `#${g.channel}` : null,
  uczestnicy: g.entries,
  ilu_zwyciezcow: g.winnersCount,
  tylko_minecraft_premium: g.premiumOnly ? 'tak' : 'nie – każdy może dołączyć',
  ...(g.noPremium ? { zwyciezcy_bez_minecraft_premium: `${g.noPremium} – nie odbiorą nagrody; losuj_ponownie z tylko_premium: true wymieni właśnie ich` } : {}),
  ...(g.hammers && { mlotki_dla_kazdego: g.hammers }),
  ...(g.plusDays !== null && { hammer_plus_dni: g.plusDays }),
  ...(g.rewards && { bot_wyda: g.rewards.map((l) => `${l.label}: ${l.parts.join(' + ')}`).join('; ') }),
  ...(g.ended && { zwyciezcy: g.winners.map((w) => ({ kto: w.name ?? `ID ${w.id}`, ...(w.place && g.rewards?.some((l) => l.place) && { miejsce: w.place }), nagroda: claimLine(w) })) }),
});
/**
 * "nagrody": everything a giveaway can give now, short enough for the model: the looks by name, one line per kind (a
 * prize is picked by „Kind: Name”, a key works too). The answer is never cut: half a JSON is of no use to the model.
 */
function prizeChoices(info) {
  const { things, plans, limits } = rewardsLib.options();
  const looks = {};
  for (const t of things) if (!t.item) (looks[t.groupName] ??= []).push(t.name);
  const onCode = things.filter((t) => t.item);
  return JSON.stringify({
    mlotki: info.canHammers ? `tak – „N młotków”, do ${limits.hammers} dla jednego zwycięzcy` : 'nie – strona launchera (portfele) jest wyłączona',
    hammer_plus: `„Hammer+ N dni” (1–${limits.plusDays}) albo „Hammer+ na zawsze”${plans.length ? `; plany: ${plans.map((p) => `${p.name} = ${p.days ? `${p.days} dni` : 'na zawsze'}`).join(', ')}` : ''}`,
    jak_wpisac: 'rzecz wpisz jako „Rodzaj: Nazwa” (np. „Peleryna: Złota”), przedmiot na kod – nazwą albo kluczem item/…',
    rzeczy: {
      ...Object.fromEntries(Object.entries(looks).map(([kind, names]) => [kind, names.join(', ')])),
      ...(onCode.length ? { [onCode[0].groupName]: onCode.map((t) => `${t.key} ${t.name} (kod ${t.item.code}${t.item.og ? ', OG' : ''}${t.item.left !== null ? `, zostało ${t.item.left}` : ''})`) } : {}),
    },
    limity: `najwyżej ${limits.parts} nagród w jednym zestawie, ${limits.places} miejsc (nie więcej niż zwycięzców)`,
  });
}
/** The picked prizes for the card: the same shape the panel sends, each part with its label for the owner to read. */
const cardRewards = (picked) => ({
  all: picked.all.map((p) => ({ ...p, label: rewardsLib.partLabel(p) })),
  ...(picked.places && { places: picked.places.map((set) => set.map((p) => ({ ...p, label: rewardsLib.partLabel(p) }))) }),
});

/** giveaway_discord → the list (for the model) or a card (async: the bot asks Discord for names). */
async function prepareGiveaway(input, ctx) {
  const api = ctx.giveaways;
  const info = api ? await api.info() : null;
  if (!info?.connected) return 'Bot nie jest połączony z Discordem – spróbuj za chwilę.';
  const op = ['lista', 'nagrody', 'start', 'zakoncz', 'losuj_ponownie'].includes(input.operacja) ? input.operacja : 'lista';
  const known = info.giveaways.map((g) => `${g.id} – ${g.prize} (${g.ended ? 'zakończony' : 'trwa'})`).join('; ') || 'brak';
  if (op === 'nagrody') return prizeChoices(info);
  if (op === 'lista') {
    return JSON.stringify({ giveawaye: info.giveaways.map(giveawayRow), mlotki_jako_nagroda: info.canHammers ? `tak – do ${MAX_GIVEAWAY_HAMMERS} dla każdego zwycięzcy` : 'nie – strona launchera (portfele) jest wyłączona' }).slice(0, 6000);
  }
  if (op === 'zakoncz' || op === 'losuj_ponownie') {
    const reroll = op === 'losuj_ponownie';
    const found = api.find(input.giveaway);
    if (!found) return `Nie ma giveawayu „${oneLine(input.giveaway, 60)}”. Giveawaye: ${known}. Zapytaj właściciela, o który chodzi.`;
    if (!reroll && found.ended) return `Giveaway „${found.prize}” już się zakończył – można w nim tylko losować ponownie.`;
    if (reroll && !found.ended) return `Giveaway „${found.prize}” jeszcze trwa – najpierw trzeba go zakończyć.`;
    const count = reroll ? Math.max(1, Math.min(20, Number.isInteger(input.zwyciezcy) ? input.zwyciezcy : 1)) : found.winnersCount;
    // „Losuj za osoby bez premium”: only the winners without a linked Minecraft account are replaced
    if (reroll && input.tylko_premium === true) {
      const row = info.giveaways.find((g) => g.id === found.id);
      if (row && !row.noPremium) return `W giveawayu „${found.prize}” każdy zwycięzca, który nie odebrał jeszcze nagrody, ma połączone konto Minecraft – nie ma kogo wymieniać.`;
      push(ctx, { type: 'giveaway', op: 'reroll', fields: { id: found.id, prize: found.prize, entries: found.entries.length, premium: true, noPremium: row?.noPremium ?? null } });
      return READY(`Ponowne losowanie za osoby bez Minecraft premium: ${found.prize}`);
    }
    const gets = rewardsLib.hasAny(found.rewards) ? { gets: rewardsLib.summary(found.rewards, found.winnersCount), paysHammers: rewardsLib.paysHammers(found.rewards) } : {};
    push(ctx, { type: 'giveaway', op: reroll ? 'reroll' : 'end', fields: { id: found.id, prize: found.prize, entries: found.entries.length, winners: count, hammers: found.hammers ?? null, ...gets } });
    return READY(reroll ? `Ponowne losowanie: ${found.prize}` : `Zakończ giveaway: ${found.prize}`);
  }
  // start
  const duration = oneLine(input.czas, 20).toLowerCase().replace(/\s+/g, '');
  const durationMs = require('../lib/utils').parseDuration(duration);
  if (!durationMs) return 'Nie wiem, jak długo ma trwać giveaway – podaj czas jak „30m”, „2h”, „1d”, „1w” albo „1d12h”. Zapytaj właściciela.';
  if (durationMs < 60_000 || durationMs > 60 * 86_400_000) return 'Giveaway może trwać od 1 minuty do 60 dni.';
  const hammers = Number.isInteger(input.mlotki) && input.mlotki > 0 ? input.mlotki : 0;
  if (hammers > MAX_GIVEAWAY_HAMMERS) return `Młotki dla jednego zwycięzcy: najwyżej ${MAX_GIVEAWAY_HAMMERS}.`;
  if (hammers && !info.canHammers) return 'Strona launchera jest wyłączona, a portfele z młotkami są przy niej – giveawayu z młotkami nie da się teraz zacząć. Powiedz to właścicielowi.';
  const plusDays = Number.isInteger(input.hammer_plus_dni) && input.hammer_plus_dni >= 0 ? input.hammer_plus_dni : null;
  if (plusDays !== null && plusDays > 3650) return 'Hammer+ w giveawayu: od 0 (na zawsze) do 3650 dni.';
  const prize = oneLine(input.nagroda, 120);
  const winners = Math.max(1, Math.min(20, Number.isInteger(input.zwyciezcy) && input.zwyciezcy > 0 ? input.zwyciezcy : 1));
  // Prizes picked by name („nagrody”, „nagrody_miejsc”): checked as the panel checks them – młotki / Hammer+ given in
  // their own fields join everyone's set.
  let picked = null;
  const everyone = oneLine(input.nagrody, 600);
  const perPlace = oneLine(input.nagrody_miejsc, 900);
  if (everyone || perPlace) {
    const all = everyone ? rewardsLib.resolveList(everyone) : { parts: [] };
    if (all.error) return `${all.error}${all.candidates.length ? ` Może chodzi o: ${all.candidates.join(', ')}.` : ''} Użyj operacji nagrody albo zapytaj właściciela.`;
    const places = perPlace ? rewardsLib.resolvePlaces(perPlace) : { places: [] };
    if (places.error) return `${places.error}${places.candidates.length ? ` Może chodzi o: ${places.candidates.join(', ')}.` : ''} Użyj operacji nagrody albo zapytaj właściciela.`;
    const spec = { all: [...all.parts, ...(hammers ? [{ type: 'hammers', amount: hammers }] : []), ...(plusDays !== null ? [{ type: 'plus', days: plusDays }] : [])], ...(places.places.length && { places: places.places }) };
    try {
      picked = rewardsLib.clean(spec, { winners, at: Date.now() + durationMs });
    } catch (err) {
      if (!(err instanceof require('../lib/utils').UserError)) throw err;
      return `${err.message} Zapytaj właściciela.`;
    }
    if (picked && rewardsLib.needsShop(rewardsLib.allParts(picked)) && !info.canHammers) return 'Strona launchera jest wyłączona, a portfele i rzeczy ze Sklepu są przy niej – giveawayu z tymi nagrodami nie da się teraz zacząć. Powiedz to właścicielowi.';
  }
  if (!prize && !hammers && plusDays === null && !picked) return 'Nie wiem, co jest nagrodą – zapytaj właściciela (np. ile młotków, Hammer+ na ile dni albo która rzecz ze Sklepu).';
  const wantedChannel = oneLine(input.kanal, 100);
  const channel = wantedChannel ? api.findChannel(wantedChannel) : info.channels.find((c) => c.id === info.standard) ?? null;
  if (wantedChannel && !channel) return `Nie ma kanału „${wantedChannel}”, na którym bot może pisać. Kanały: ${info.channels.slice(0, 50).map((c) => c.name).join(', ')}. Zapytaj właściciela, o który chodzi.`;
  if (!channel) return 'Na serwerze nie ma kanału z giveawayami – podaj kanał, na którym ma się pojawić.';
  const wantedRole = oneLine(input.wymagana_rola, 100);
  const role = wantedRole ? api.findRole(wantedRole) : null;
  if (wantedRole && !role) return `Nie ma roli „${wantedRole}”. Zapytaj właściciela, o którą chodzi.`;
  const minInvites = Number.isInteger(input.min_zaproszen) && input.min_zaproszen > 0 ? Math.min(100, input.min_zaproszen) : 0;
  if (minInvites && info.invites === false) return 'Śledzenie zaproszeń jest wyłączone – giveaway nie może wymagać zaproszeń.';
  push(ctx, {
    type: 'giveaway', op: 'start', channels: info.channels.slice(0, 100), roles: info.roles.slice(0, 100), maxHammers: MAX_GIVEAWAY_HAMMERS, canHammers: Boolean(info.canHammers), canPremium: info.premium !== false,
    fields: {
      prize, hammers: picked ? 0 : hammers, plusDays: picked ? null : plusDays, duration, winners, channel: channel.id, channelName: channel.name, description: clip(input.opis, 600), requiredRole: role?.id ?? '', requiredRoleName: role?.name ?? '', minInvites, ping: input.ping !== false,
      asCode: input.jako_kod !== false, // „Nagroda jako kod” – on unless the owner says otherwise
      premiumOnly: input.tylko_premium !== false && info.premium !== false, // „Tylko Minecraft premium” – on unless the owner says „dla wszystkich”
      ...(picked && { rewards: cardRewards(picked) }),
    },
  });
  if (picked) {
    const coins = rewardsLib.hammersTotal(picked, winners);
    const said = rewardsLib.lines(picked, winners).map((l) => `${l.label}: ${l.parts.map(rewardsLib.partWords).join(' + ')}`).join('; ');
    return READY(`Giveaway na #${channel.name} – ${said}${coins ? ` (razem do ${coins} młotków)` : ''}`);
  }
  const said = [hammers ? `${hammers} młotków dla każdego z ${winners} zwycięzców (razem do ${hammers * winners})` : null, plusDays !== null ? `Hammer+ ${plusDays ? `${plusDays} dni` : 'na zawsze'}` : null].filter(Boolean).join(' i ');
  return READY(`Giveaway na #${channel.name}${said ? ` – ${said}` : ''}`);
}

/** kod_prezent → a card: what the code gives (by name, as the giveaway's prizes), how many people, how long. */
function prepareGift(input, ctx) {
  const wanted = oneLine(input.nagrody, 600);
  if (!wanted) return 'Nie wiem, co ma dawać kod – zapytaj właściciela (np. ile młotków, Hammer+ na ile dni, które rzeczy ze Sklepu).';
  const found = rewardsLib.resolveList(wanted);
  if (found.error) return `${found.error}${found.candidates.length ? ` Może chodzi o: ${found.candidates.join(', ')}.` : ''} Sprawdź nazwy w giveaway_discord (operacja nagrody) albo zapytaj właściciela.`;
  const giftcodes = require('./giftcodes');
  let parts;
  try {
    parts = giftcodes.cleanParts(found.parts);
  } catch (err) {
    return `${err.message} Zapytaj właściciela.`;
  }
  const code = codes.normalize(input.kod);
  if (code && !codes.CODE.test(code)) return `Kod „${code}” nie pasuje: 4–24 znaki – litery, cyfry, „-” i „_”. Zaproponuj inny albo zostaw pusty (losowy).`;
  if (code && codes.taken(code)) return `Kod ${code} już jest – zaproponuj inny albo zostaw pusty (losowy).`;
  const people = Number.isInteger(input.ile_osob) && input.ile_osob > 0 ? Math.min(input.ile_osob, giftcodes.MAX_USES) : 1;
  const days = Number.isInteger(input.dni_waznosci) && input.dni_waznosci > 0 ? Math.min(input.dni_waznosci, 3650) : '';
  push(ctx, {
    type: 'gift',
    fields: { name: oneLine(input.nazwa, 60), code, maxUses: people, days, note: oneLine(input.notatka, 200), parts: parts.map((p) => ({ ...p, label: rewardsLib.partLabel(p) })) },
  });
  return READY(`Kod-prezent: ${parts.map(rewardsLib.partWords).join(', ')} – dla ${people === 1 ? '1 osoby' : `${people} osób`}`);
}

/**
 * The thing the owner (or the model) named, among those of its kind: an id („title_pvpking”, „pvpking”), its Polish name
 * („Król PvP”, „tytuł Król PvP”) or the only one whose name has these words. Not found → what was typed, lower case.
 */
function thingId(slot, typed, allowed) {
  const raw = String(typed ?? '').trim().toLowerCase();
  const all = [...allowed, ...(slot === 'title' ? [...codes.OWNER_TITLES, ...codes.PLUS_TITLES] : [])];
  if (all.includes(raw)) return raw;
  if (all.includes(`${slot}_${raw}`)) return `${slot}_${raw}`;
  const { fold } = rewardsLib;
  const kind = fold(slot === 'emote' ? 'emotka' : codes.SLOT_NAMES[slot]).split(' ');
  const words = fold(raw).split(/[\s:,.()–-]+/).filter(Boolean);
  const own = words.filter((w) => !kind.includes(w)); // „tytuł Legenda” → „legenda”
  const names = all.map((id) => ({ id, name: fold(codes.NAMES[slot]?.[id] ?? id) }));
  for (const wanted of [words, own]) {
    if (!wanted.length) continue;
    const exact = names.filter((n) => n.name === wanted.join(' '));
    if (exact.length === 1) return exact[0].id;
    const loose = names.filter((n) => wanted.every((w) => n.name.split(' ').includes(w)));
    if (loose.length === 1) return loose[0].id;
  }
  return raw;
}

function findPlan(wanted) {
  const w = String(wanted ?? '').trim().toLowerCase();
  if (!w) return null;
  const plans = store.plusPlans();
  return plans.find((p) => p.id.toLowerCase() === w) ?? plans.find((p) => p.name.toLowerCase() === w) ?? plans.find((p) => p.name.toLowerCase().includes(w)) ?? null;
}

/**
 * kod_rabatowy's rabaty_planow / rabaty_paczek ("plan=25", "1000=5") → { percents { plans { id: n }, packs { id: n } },
 * said ['Hammer+ na zawsze −25%', 'paczka 1000 −5%'] } – or a sentence for the model about what does not fit. plans /
 * packs: the ids the code is limited to ([] = all), onPlus / onHammers: what it works on at all.
 */
function ownPercents(input, { plans, packs, onPlus, onHammers, findPack }) {
  const percents = { plans: {}, packs: {} };
  const said = [];
  const read = (entry, what) => {
    const m = /^(.+?)\s*(?:=|:|→|->)\s*[−-]?\s*(\d{1,3})\s*%?\s*$/.exec(String(entry ?? '').trim());
    if (!m) return `Nie rozumiem „${oneLine(entry, 60)}” – własny rabat zapisz jako "${what}=procent", np. ${what === 'plan' ? '"Hammer+ na zawsze=25"' : '"1000=5"'}.`;
    const n = Number(m[2]);
    return n >= 1 && n <= 90 ? { name: m[1].trim(), percent: n } : `Własny rabat „${oneLine(entry, 60)}”: procent od 1 do 90.`;
  };
  for (const entry of Array.isArray(input.rabaty_planow) ? input.rabaty_planow : []) {
    const r = read(entry, 'plan');
    if (typeof r === 'string') return r;
    const plan = findPlan(r.name);
    if (!plan) return `Nie ma planu Hammer+ „${oneLine(r.name, 40)}” – sprawdź plany w stan_panelu.`;
    if (!onPlus) return `Plan „${plan.name}” ma własny rabat, ale kod nie działa na Hammer+ – ustaw na_hammer_plus na true albo usuń ten rabat.`;
    if (plans.length && !plans.includes(plan.id)) return `Plan „${plan.name}” ma własny rabat, ale kod na niego nie działa – dodaj go do „plany” albo zostaw „plany” puste (wtedy kod działa na każdy plan).`;
    percents.plans[plan.id] = r.percent;
    said.push(`${plan.name} −${r.percent}%`);
  }
  for (const entry of Array.isArray(input.rabaty_paczek) ? input.rabaty_paczek : []) {
    const r = read(entry, 'liczba młotków');
    if (typeof r === 'string') return r;
    const pack = findPack(r.name);
    if (!pack) return `Nie ma paczki młotków „${oneLine(r.name, 40)}” – sprawdź paczki w stan_panelu (sklep → paczki_mlotkow).`;
    if (!onHammers) return `Paczka ${pack.hammers} młotków ma własny rabat, ale kod nie działa na paczki młotków – ustaw na_mlotki na true albo usuń ten rabat.`;
    if (packs.length && !packs.includes(pack.id)) return `Paczka ${pack.hammers} młotków ma własny rabat, ale kod na nią nie działa – dodaj ją do „paczki” albo zostaw „paczki” puste (wtedy kod działa na każdą paczkę).`;
    percents.packs[pack.id] = r.percent;
    said.push(`paczka ${pack.hammers} −${r.percent}%`);
  }
  return { percents, said };
}

/** One card for the page; false when there are too many already. */
function push(ctx, action) {
  if (ctx.actions.length >= MAX_ACTIONS + 2) return false; // (+ the premiere's two)
  ctx.actions.push({ kind: 'panel', ...action });
  return true;
}
const READY = (what) => `Karta „${what}” jest pod Twoją odpowiedzią. Napisz krótko, co się stanie po kliknięciu „Zrób to” (i że pola można poprawić).`;

function prepare(name, input, ctx) {
  switch (name) {
    case 'stan_panelu':
      return require('./agentmore').fit(panelState(ctx)); // whole JSON however long the lists are

    case 'plan_hammer_plus': {
      const currency = ctx.currency();
      const op = ['dodaj', 'zmien', 'usun'].includes(input.operacja) ? input.operacja : 'dodaj';
      const existing = op === 'dodaj' ? null : findPlan(input.plan || input.nazwa);
      if (op !== 'dodaj' && !existing) return `Nie ma takiego planu („${oneLine(input.plan || input.nazwa, 60)}”). Plany: ${store.plusPlans().map((p) => `${p.id} – ${p.name}`).join('; ') || 'brak'}. Zapytaj właściciela, o który chodzi.`;
      if (op === 'usun') {
        push(ctx, { type: 'plan', op: 'remove', currency, fields: { id: existing.id, name: existing.name, days: existing.days, price: existing.price / 100 } });
        return READY(`Usuń plan ${existing.name}`);
      }
      const nameOf = oneLine(input.nazwa, 60) || existing?.name || '';
      const days = Number.isInteger(input.dni) ? input.dni : existing?.days;
      const price = Number(input.cena) > 0 ? Math.round(Number(input.cena) * 100) / 100 : existing ? existing.price / 100 : 0;
      if (!nameOf) return 'Plan potrzebuje nazwy – zaproponuj ją (np. „Hammer+ na 30 dni”).';
      if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) return `Liczba dni od 0 (na zawsze) do ${MAX_DAYS}.`;
      if (!(price > 0)) return 'Podaj cenę większą od zera.';
      if (op === 'dodaj' && store.plusPlans().length >= 8) return 'Jest już 8 planów – więcej się nie da. Zaproponuj zmianę albo usunięcie któregoś.';
      push(ctx, { type: 'plan', op: op === 'dodaj' ? 'add' : 'edit', currency, fields: { id: existing?.id ?? '', name: nameOf, days, price } });
      return READY(op === 'dodaj' ? `Nowy plan: ${nameOf} – ${money(Math.round(price * 100), currency)}` : `Zmień plan ${existing.name}`);
    }

    case 'opublikuj_wersje': {
      const waiting = waitingInstallers();
      if (!waiting.length) return 'Na serwerze nie czeka żaden nowy instalator. Powiedz właścicielowi: Panel admina → Launcher → Wersje launchera → „1. Wgraj instalator” (plik Hammer-Launcher-Setup-x.y.z.exe z GitHub Actions i jego .blockmap), potem napisz do mnie jeszcze raz.';
      const wanted = oneLine(input.plik, 160);
      const file = wanted ? waiting.find((f) => f.name.toLowerCase() === wanted.toLowerCase())?.name : waiting[0].name;
      if (!file) return `Nie ma takiego wgranego pliku. Czekają: ${waiting.map((f) => f.name).join(', ')}.`;
      const version = oneLine(input.wersja, 40) || versionOf(file);
      if (!VERSION.test(version)) return `Podaj numer wersji (np. 1.0.1) – z nazwy pliku ${file} go nie odczytałem.`;
      if (store.getRelease(version)) return `Wersja ${version} jest już opublikowana – podaj inny numer.`;
      const blockmap = releases.filesOnDisk().some((f) => f.name === `${file}.blockmap`) ? `${file}.blockmap` : '';
      const p = store.getPremiere();
      let ahead = false;
      try {
        const state = require('./pages').launchState();
        ahead = Boolean(state && !state.today);
      } catch {
        ahead = false;
      }
      const signed = Boolean(releases.signatureOf(file));
      push(ctx, { type: 'release', fields: { file, version, notes: clip(input.co_nowego, 2000), blockmap, signed, discord: Boolean(input.ogloszenie_discord), premiereLock: !p.locked && !p.openedAt && ahead, locked: p.locked } });
      return (
        READY(`Opublikuj wersję ${version}`) +
        (p.locked ? ' Pobieranie jest zablokowane do premiery – wersja trafi do zespołu i zainstalowanych launcherów, ogłoszenie na Discordzie poczeka na start.' : '') +
        (!signed && releases.updateKey() ? ' Uwaga: ten instalator nie ma podpisu (.sig z GitHuba) – launchery, które sprawdzają podpis (od 1.0.2), nie zaktualizują się do niego. Podpisany instalator daje „Pobierz instalator z GitHuba”, gdy na GitHubie jest sekret UPDATE_SIGNING_KEY.' : '')
      );
    }

    case 'aktualnosc': {
      const title = oneLine(input.tytul, 120);
      if (!title) return 'Aktualność potrzebuje tytułu.';
      push(ctx, { type: 'news', fields: { title, body: clip(input.tresc, 600), discord: Boolean(input.discord) } });
      return READY(`Aktualność: ${title}`);
    }

    case 'ogloszenie_discord': {
      const title = oneLine(input.tytul, 120);
      const text = clip(input.tresc, 3500);
      if (!title || !text) return 'Ogłoszenie potrzebuje tytułu i treści.';
      push(ctx, { type: 'announcement', fields: { title, text, kind: ANN_KINDS.includes(input.rodzaj) ? input.rodzaj : 'ogloszenie', ping: ANN_PINGS.includes(input.ping) ? input.ping : 'none' } });
      return READY(`Ogłoszenie: ${title}`);
    }

    case 'komunikat_launchera': {
      if (input.operacja === 'wylacz') {
        if (!store.getAlert?.()) return 'W launcherze nie ma teraz komunikatu – nie ma czego wyłączać.';
        push(ctx, { type: 'alert', op: 'off', fields: {} });
        return READY('Wyłącz komunikat');
      }
      const text = oneLine(input.tekst, 240);
      if (!text) return 'Komunikat potrzebuje treści.';
      const hours = Number.isInteger(input.godziny) && input.godziny > 0 ? Math.min(input.godziny, 24 * 60) : 0;
      push(ctx, { type: 'alert', op: 'set', fields: { text, level: LEVELS.includes(input.poziom) ? input.poziom : 'info', hours } });
      return READY('Komunikat w launcherze');
    }

    case 'kod_hammer_plus': {
      const nick = String(input.nick ?? '').trim();
      if (!NICK.test(nick)) return 'To nie wygląda na nick Minecraft (3–16 znaków: litery, cyfry, _). Zapytaj właściciela o dokładny nick.';
      const days = Number.isInteger(input.dni) && input.dni >= 0 ? Math.min(input.dni, MAX_DAYS) : 30;
      push(ctx, { type: 'grant', fields: { nick, days } });
      return READY(`Kod Hammer+ dla ${nick}`);
    }

    case 'daj_mlotki': {
      const nick = String(input.nick ?? '').trim();
      if (!NICK.test(nick)) return 'To nie wygląda na nick Minecraft (3–16 znaków: litery, cyfry, _). Zapytaj właściciela o dokładny nick.';
      const amount = Number.isInteger(input.ile) ? input.ile : 0;
      if (!amount || Math.abs(amount) > 1_000_000) return 'Ile młotków: liczba całkowita od 1 do 1 000 000 (z minusem, żeby zabrać).';
      push(ctx, { type: 'hammers', fields: { nick, amount, note: oneLine(input.powod, 80) } });
      return READY(amount > 0 ? `${amount} młotków dla ${nick}` : `Zabranie ${-amount} młotków z konta ${nick}`);
    }

    case 'kod_rabatowy': {
      const currency = ctx.currency();
      const kind = input.rodzaj === 'creator' ? 'creator' : 'promo';
      const creator = oneLine(input.tworca, 40);
      if (kind === 'creator' && !creator) return 'Kod twórcy potrzebuje nazwy twórcy – zapytaj właściciela, dla kogo jest.';
      const percent = Number.isInteger(input.rabat_procent) && input.rabat_procent > 0 ? input.rabat_procent : 0;
      if (percent > 90) return 'Rabat w procentach może mieć najwyżej 90%.';
      if (!percent) return 'Podaj rabat w procentach (1–90, np. 10) – stałej kwoty w złotych nie ma.';
      const wanted = codes.normalize(input.kod);
      const code = wanted || (kind === 'creator' ? codes.normalize(creator).replace(/[^A-Z0-9]/g, '').slice(0, 12) : '') || `HAMMER${Math.floor(1000 + Math.random() * 9000)}`;
      if (!codes.CODE.test(code)) return `Kod „${code}” nie pasuje: 4–24 znaki – litery, cyfry, „-” i „_”. Zaproponuj inny.`;
      if (codes.findPromo(code) || codes.itemByCode(code)) return `Kod ${code} już jest – zaproponuj inny.`;
      // What it works on – a creator code always on everything – and the creator's młotki (a fixed number, or a part of
      // what the buyer paid).
      const all = kind === 'creator';
      const plans = all ? [] : (Array.isArray(input.plany) ? input.plany : []).map((x) => findPlan(x)).filter(Boolean).map((p) => p.id);
      const onPlus = all || input.na_hammer_plus !== false;
      const onHammers = all || input.na_mlotki === true;
      const onOffers = all || input.na_oferty === true;
      if (!onPlus && !onHammers && !onOffers) return 'Kod musi na coś działać: na Hammer+ (na_hammer_plus), na paczki młotków (na_mlotki), na oferty (na_oferty) albo na kilka naraz.';
      const allPacks = shop.packs();
      const findPack = (x) => allPacks.find((p) => p.id === String(x).trim() || String(p.hammers) === String(x).replace(/\D/g, '')) ?? null;
      const packs = all ? [] : (Array.isArray(input.paczki) ? input.paczki : []).map(findPack).filter(Boolean).map((p) => p.id);
      // A product's own percent: "plan=25", "1000=5" → { plans { id: n }, packs { id: n } } – every other product gets `percent`.
      const own = ownPercents(input, { plans, packs, onPlus, onHammers, findPack });
      if (typeof own === 'string') return own;
      const fixed = Number.isInteger(input.nagroda_mlotki) && input.nagroda_mlotki > 0 ? input.nagroda_mlotki : 0;
      const share = Number.isInteger(input.nagroda_procent) && input.nagroda_procent > 0 ? input.nagroda_procent : 0;
      if (fixed && share) return 'Wybierz jedną nagrodę dla twórcy: stałą liczbę młotków (nagroda_mlotki) albo procent kwoty (nagroda_procent) – nie obie naraz.';
      if (fixed > codes.MAX_REWARD) return `Młotki dla twórcy za jeden zakup: najwyżej ${codes.MAX_REWARD}.`;
      if (share > 100) return 'Młotki dla twórcy w procentach zapłaconej kwoty: najwyżej 100.';
      const rewardType = kind !== 'creator' ? 'none' : fixed ? 'fixed' : share ? 'percent' : 'none';
      const creatorNick = kind === 'creator' ? oneLine(input.nick_minecraft, 16) : '';
      if (rewardType !== 'none' && !/^\w{3,16}$/.test(creatorNick)) return 'Żeby twórca dostawał młotki, potrzebny jest jego nick z Minecrafta (nick_minecraft) – młotki trafiają na konto Minecraft. Zapytaj właściciela o nick.';
      const discord = oneLine(input.discord_tworcy, 40).replace(/^@/, '');
      const channels = Object.fromEntries(codes.CREATOR_PLATFORMS.map((x) => [`creator${x[0].toUpperCase()}${x.slice(1)}`, kind === 'creator' ? oneLine(input[x], 120) : '']));
      push(ctx, {
        type: 'promo', currency,
        plans: store.plusPlans().map((p) => ({ id: p.id, name: p.name })),
        packs: allPacks.map((p) => ({ id: p.id, hammers: p.hammers })),
        fields: {
          code, kind, value: percent, percents: own.percents, maxUses: input.limit_uzyc > 0 ? input.limit_uzyc : '', days: input.dni_waznosci > 0 ? Math.min(input.dni_waznosci, 3650) : '', plus: onPlus, plans, hammers: onHammers, packs, offers: onOffers,
          creatorName: kind === 'creator' ? creator : '', creatorDiscord: kind === 'creator' ? discord : '', creatorNick, rewardType, rewardValue: rewardType === 'fixed' ? fixed : rewardType === 'percent' ? share : '',
          ...channels, oncePerPerson: input.raz_na_osobe !== false, firstOnly: input.tylko_pierwszy_zakup === true,
        },
      });
      const what = [onPlus ? 'Hammer+' : '', onHammers ? 'młotki' : '', onOffers ? 'oferty' : ''].filter(Boolean);
      return READY(`${kind === 'creator' ? 'Kod twórcy' : 'Kod promocyjny'} ${code}: −${percent}% na ${what.length > 1 ? `${what.slice(0, -1).join(', ')} i ${what.at(-1)}` : what[0]}${own.said.length ? ` (osobno: ${own.said.join(', ')})` : ''}${rewardType === 'fixed' ? `, twórca dostaje ${fixed} 🔨 za zakup` : rewardType === 'percent' ? `, twórca dostaje ${share}% kwoty w młotkach` : ''}`);
    }

    case 'przedmiot_na_kod': {
      const name = oneLine(input.nazwa, 40);
      if (!name) return 'Przedmiot potrzebuje nazwy, którą zobaczą gracze.';
      const slot = input.rodzaj;
      const every = slot === 'emote' ? codes.UNLOCK_EMOTES : codes.UNLOCKS[slot];
      const allowed = every?.filter((x) => !shop.seasonOf(`${slot}/${x}`)); // (a season's things are only won – src/web/seasons.js)
      if (!allowed) return `Rodzaj: emote, ${Object.keys(codes.UNLOCKS).join(', ')}.`;
      const won = thingId(slot, input.ktory, every);
      if (shop.seasonOf(`${slot}/${won}`)) return `${require('./seasons').refusal(`${slot}/${won}`)} Nie da się jej dać kodem ani kartą – powiedz to właścicielowi (rzeczy ze skończonych sezonów dodaje do Sklepu sam: Panel admina → Sklep → „Sezony”).`;
      const id = thingId(slot, input.ktory, allowed);
      if (slot === 'title' && codes.OWNER_TITLES.includes(id)) return 'Tytuł „CEO” ma tylko właściciel, na swoim koncie Minecraft – nie da się go dać na kod. Zaproponuj inny tytuł.';
      if (slot === 'title' && codes.PLUS_TITLES.includes(id)) return 'Tytuł „Hammer+” nosi każdy, kto ma włączony Hammer+ – osobno nie da się go dać. Daj samo Hammer+ (kod_hammer_plus albo kod_prezent) albo inny tytuł.';
      if (!allowed.includes(id)) return `Nie ma takiego (${slot}: „${oneLine(id, 30)}”). Do wyboru: ${allowed.map((x) => `${x} (${codes.NAMES[slot]?.[x] ?? x})`).join(', ')}.`;
      // a code of its own: the thing's name and three digits („KROLPVP482”)
      const stem = rewardsLib.fold(codes.NAMES[slot]?.[id] ?? id).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 12);
      const code = codes.normalize(input.kod) || `${stem || 'KOD'}${Math.floor(100 + Math.random() * 900)}`;
      if (!codes.CODE.test(code)) return `Kod „${code}” nie pasuje: 4–24 znaki – litery, cyfry, „-” i „_”.`;
      if (codes.findPromo(code) || codes.itemByCode(code)) return `Kod ${code} już jest – zaproponuj inny.`;
      push(ctx, {
        type: 'codeitem',
        fields: { name, code, slot, id, label: `${slot === 'emote' ? 'Emotka' : codes.SLOT_NAMES[slot]}: ${codes.NAMES[slot]?.[id] ?? id}`, maxPeople: input.ile_osob > 0 ? input.ile_osob : '', days: input.na_ile_dni > 0 ? input.na_ile_dni : '', og: input.og === true, plusOnly: input.tylko_hammer_plus === true, nicks: oneLine(input.nicki, 400), validDays: input.kod_dziala_dni > 0 ? Math.min(input.kod_dziala_dni, 1000) : '' },
      });
      const over = limited.refusal(limited.editionOf(`${slot}/${id}`), name);
      if (over) return `${READY(`Przedmiot na kod ${code}: ${name}`)} Powiedz właścicielowi: ${over}`;
      const waits = shop.waitsFor(shop.BUILT_IN.find((e) => e.kind === slot && e.id === id));
      return READY(`Przedmiot na kod ${code}: ${name}`) + (waits ? ` Powiedz właścicielowi: tę rzecz ma dopiero Hammer Launcher ${waits} – trzeba go opublikować, zanim rozda kod.` : '');
    }

    case 'edycja_limitowana': {
      const slot = input.rodzaj;
      const allowed = shop.FOR_SALE.filter((e) => e.kind === slot && !require('./plusset').FEATURES.includes(e.key)).map((e) => e.id);
      if (!allowed.length) return `Rodzaj: emote, ${Object.keys(codes.UNLOCKS).join(', ')}.`;
      const id = thingId(slot, input.ktory, allowed);
      if (!allowed.includes(id)) return `Nie ma takiego w Sklepie (${slot}: „${oneLine(id, 30)}”). Do wyboru: ${allowed.map((x) => `${x} (${codes.NAMES[slot]?.[x] ?? x})`).join(', ')}.`;
      const key = `${slot}/${id}`;
      const label = shop.labelOf(shop.FOR_SALE.find((e) => e.key === key));
      const now = limited.editionOf(key);
      if (input.operacja === 'zakoncz') {
        if (!['runs', 'waits'].includes(limited.stateOf(now))) return `„${label}” nie jest teraz edycją limitowaną – nie ma czego kończyć.`;
        push(ctx, { type: 'limited', op: 'end', fields: { key, label, owners: shop.ownersOf(key), until: now.until } });
        return READY(`Zakończenie edycji limitowanej: ${label}`);
      }
      const until = limited.polishTime(input.do_kiedy);
      if (!until) return 'Do kiedy? Podaj datę jako RRRR-MM-DD GG:MM w polskim czasie (np. 2026-12-31 18:00) – gdy właściciel jej nie podał, zapytaj.';
      const from = String(input.od_kiedy ?? '').trim() ? limited.polishTime(input.od_kiedy) : null;
      if (String(input.od_kiedy ?? '').trim() && !from) return 'Od kiedy: data jako RRRR-MM-DD GG:MM albo "" = od zaraz.';
      try {
        limited.cleanWindow({ from, until }, { before: now });
      } catch (err) {
        return `${err.message} Zapytaj właściciela.`;
      }
      const inPlus = require('./plusset').covers(key);
      push(ctx, { type: 'limited', op: 'set', fields: { key, label, from, until, inPlus, owners: shop.ownersOf(key), price: shop.basePrice(shop.FOR_SALE.find((e) => e.key === key)) } });
      return READY(`Edycja limitowana: ${label} do ${limited.moment(until)}`) + (inPlus ? ' Powiedz właścicielowi: tę rzecz nosi teraz każdy z Hammer+ – limitowanej Hammer+ nie pożycza, więc kto jej nie kupi, przestanie ją mieć.' : '');
    }

    case 'powiadomienia_na_priv':
      return preparePingsDm(input, ctx);

    case 'panel_powiadomien':
      return preparePingsPanel(input, ctx);

    case 'giveaway_discord':
      return prepareGiveaway(input, ctx);

    case 'kod_prezent':
      return prepareGift(input, ctx);

    default:
      return null;
  }
}

module.exports = { TOOLS, NAMES, prepare, panelState, waitingInstallers, versionOf, MAX_ACTIONS };
