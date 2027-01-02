'use strict';
/* Samouczek – the guided tour of the launcher. It starts by itself once (settings → tutorialDone: false – also for
   everybody who installed the launcher before it existed, and once more for everybody after the settings migration
   to version 4, the launcher rebuilt over its scenes: main settings.js `migrate`, tutorialAgain → the first card says
   that everything looks different now), after the window shows its first page and no dialog is open; finishing or skipping it saves
   tutorialDone: true. Ustawienia → O launcherze → „Pokaż samouczek” plays it again. The steps come in chapters
   (`part`); a chapter with two or more steps still ahead can be skipped („Pomiń ten rozdział”) – „Więcej FPS” walks
   through the Optymalizacja tab card by card (rows marked [data-tour] in views/optimize.js). `tip`: a line of advice
   under the text. Each step opens its tab, dims the window and cuts out what it explains (an SVG mask with a glowing ring),
   with a card beside it. The dim layer below the title bar takes the clicks – the page behind cannot be used while
   the tour is open – but the title bar keeps working (drag, minimise, close). Keyboard: Enter / → next, ← back,
   Esc skip. A step whose element is not on the page is passed over. */

(() => {
  const { h, clear, icon, bus, state } = HS;

  // (the pages of an instance light „Instancje” in the rail, Mój serwer „Serwery”, Konsola „Ustawienia”)
  const NAV_PAGES = new Set(['home', 'instances', 'instance', 'mods', 'servers', 'host', 'friends', 'chat', 'worlds', 'optimize', 'skin', 'shop', 'season', 'money', 'reforge', 'gallery', 'console', 'settings']);
  const TITLEBAR = 62; // the card never covers the title bar
  const MARGIN = 14; // the card's distance from the window's edges
  const GAP = 16; // …and from what it explains
  const WAIT_MS = 1600; // how long a step waits for its element (a tab that loads its content)
  const reduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  /* ── where the steps point ── */
  /** The card of a tab whose heading starts with `title` (also as the English page shows it). */
  const cardTitled = (title) => () => {
    const names = [title, ...window.HS_I18N.readings(title)];
    return [...document.querySelectorAll('#view .card-head h2')].find((el) => names.some((n) => el.textContent.trim().startsWith(n)))?.closest('.card') ?? null;
  };
  /** For `open`: shows a section of Optymalizacja (views/optimize.js) before the step looks for its element. */
  const section = (key) => () => HS.optimizeUi?.open(key);
  /** The row of an element in a settings card. */
  const rowOf = (selector) => () => document.querySelector(selector)?.closest('.set-row') ?? null;
  /** For `upto`: the last item of the first `n` rows of a grid – null when the grid has no more rows than that. */
  const rows = (n) => (grid) => {
    const top = (el) => Math.round(el.getBoundingClientRect().top);
    const items = [...grid.children];
    const next = [...new Set(items.map(top))].sort((a, b) => a - b)[n];
    return next == null ? null : items.filter((el) => top(el) < next).pop();
  };

  /*
   * The steps. view: the tab it opens (null = stays where it is). spot: what is cut out – the first one is the main
   * spot the card stands next to; each is a selector, a function that finds the element, a list of them (one spot
   * around all), or { find, all, clip, upto } (all: every element the selector finds; clip: at most this many pixels
   * from the top; upto: a function that gets the element and returns the one inside it where the spot ends). fallback:
   * the spot when the main one is not on the page. Without spot the card stands in the middle. open: runs once the
   * step's tab is there and before its element is looked for – it opens the part of the page the step needs (a
   * section of Optymalizacja, a category of Ustawienia, a tab of the instance's own page); it may be async.
   */
  const STEPS = [
    // ── Start ──
    { part: 'Start', icon: 'hammer', title: 'Witaj w Hammer Launcherze!', text: 'W kilka minut pokażę Ci, gdzie co jest i jak to działa: granie, mody, więcej FPS krok po kroku (też tryb laptopa), skórka, Sklep i młotki. Możesz pominąć w każdej chwili – samouczek wróci w Ustawieniach.', textAgain: 'Launcher wygląda zupełnie inaczej, ale nic nie zniknęło – pokażę Ci, gdzie teraz co jest i co doszło: latające wyspy, Szafa z Twoją postacią, Sezon i Przekuwanie. Pominiesz to w każdej chwili, a samouczek wróci w Ustawieniach.', view: 'home', hero: true, keys: true },
    { part: 'Start', icon: 'microsoft', title: 'Twoje konto', text: 'Do gry potrzebujesz konta Microsoft z kupionym Minecraftem: Java Edition. Kliknij tutaj, żeby się zalogować, dodać drugie konto albo przełączyć konta.', view: 'home', spot: ['.account-chip'] },
    { part: 'Start', icon: 'compass', title: 'Osiem miejsc', text: 'Po lewej masz osiem ikon: Graj, Instancje, Serwery, Znajomi, Szafa i Sklep, a na dole Więcej FPS i Ustawienia. Gdy działa gra albo coś się pobiera, pod stroną pojawi się mały pasek – grę zatrzymasz tam jednym kliknięciem.', tip: 'Mody, światy i zrzuty ekranu są w środku instancji – zaraz Ci pokażę.', view: 'home', spot: ['#nav'] },
    { part: 'Start', icon: 'search', title: 'Szukaj – wszystko pod ręką', text: 'Nie wiesz, gdzie coś jest? Kliknij „Szukaj…” albo naciśnij Ctrl+K i zacznij pisać. Znajdziesz strony, instancje, serwery, znajomych, pojedyncze ustawienia i akcje – na przykład „Zoptymalizuj wszystko”.', tip: 'Klawisz „?” pokaże ściągę ze wszystkimi skrótami klawiszowymi.', view: 'home', spot: ['#tb-search'] },
    // ── Granie ──
    { part: 'Granie', icon: 'play', title: 'Graj jednym kliknięciem', text: 'Wybierz instancję i kliknij GRAJ – launcher sam pobierze Minecrafta, Javę i mody. „Graj ze znajomymi” otworzy Twój świat dla kumpli, bez serwera.', view: 'home', spot: ['#view .home .dock'], fallback: '#view .home' },
    { part: 'Granie', icon: 'cubes', title: 'Instancje', text: 'Każda instancja to pływająca wyspa: osobny Minecraft z własną wersją, modami i światami – nic się nie miesza. Wyspę wybierasz strzałkami albo kółkiem myszy, a „Nowa” zrobi kolejną.', tip: 'Obok „Nowa” jest strzałka: tam dodasz instancję z kodu, z innego launchera albo z pliku .mrpack.', view: 'instances', spot: ['#view .isle[data-at="0"] .plate', '#view .split'], fallback: '#view .page-head' },
    { part: 'Granie', icon: 'layers', title: 'Strona instancji', text: 'Kliknij wybraną wyspę, a otworzysz jej własną stronę: mody, światy, serwery, zrzuty, konsola i ustawienia tej jednej instancji – wszystko w jednym miejscu, w zakładkach.', tip: 'Klikając nazwę instancji na górze, przełączysz się na inną.', view: 'instance', open: () => HS.instanceUi.open(state.instance?.id, 'overview'), spot: ['#view .hub-tabs', '#view .hub-top'], fallback: '#view .hub-head' },
    { part: 'Granie', icon: 'puzzle', title: 'Mody i dodatki', text: 'Szukaj modów, paczek tekstur i shaderów z Modrinth i klikaj Zainstaluj – potrzebne dodatki doinstalują się same. W „Zainstalowane” zaktualizujesz albo wyłączysz mody.', view: 'mods', spot: [['#view .page > .toolbar', '#view .toolbar .search']], fallback: '#view .page-head' },
    { part: 'Granie', icon: 'server', title: 'Serwery', text: 'Twoja lista serwerów – ta sama co w grze – z pingiem i liczbą graczy na żywo. Dodaj serwer albo wklej zaproszenie od znajomego i dołączaj jednym kliknięciem.', tip: 'Obok są polecane serwery – co 2 godziny inny trafia na samą górę.', view: 'servers', spot: [{ find: '#view .server-row', clip: 72 }, '#view .page-head .actions'], fallback: '#view .page-head' },
    { part: 'Granie', icon: 'tower', title: 'Mój serwer', text: 'Postaw własny serwer Minecraft za darmo: wybierz wersję, pluginy albo mody i kliknij „Utwórz i uruchom”. Launcher poda adres, który wysyłasz znajomym, a Ty decydujesz, kto wejdzie.', tip: 'Serwer działa na Twoim komputerze – jest dostępny, gdy komputer i launcher są włączone.', view: 'host', spot: ['#view .host-hero', '#view .hub-top'], fallback: '#view .page-head' },
    { part: 'Granie', icon: 'users', title: 'Znajomi', text: 'Dodaj znajomych po nicku z Minecrafta i zobacz, kto gra i na jakim serwerze. Do ich świata dołączysz jednym kliknięciem, a Ty decydujesz, co widzą o Tobie.', view: 'friends', spot: [cardTitled('Dodaj znajomego'), cardTitled('Prywatność')], fallback: '#view .page-head' },
    { part: 'Granie', icon: 'globe', title: 'Światy', text: 'Światy z wybranej instancji: wejdź prosto do świata, zmień nazwę albo zrób kopię zapasową. Z Hammer+ launcher sam robi kopie po każdej grze.', view: 'worlds', spot: ['#view .world-row'], fallback: '#view .page-head' },
    // ── Więcej FPS: the Optymalizacja tab – „Szybko” on top, then section by section (`open` switches the section) ──
    { part: 'Więcej FPS', icon: 'gauge', title: 'Więcej FPS – najprościej', text: 'Nie musisz się na tym znać: kliknij „Zoptymalizuj wszystko”, a launcher sam ustawi RAM, Javę, grafikę i mody pod Twój komputer. „Dlaczego?” powie, co i po co ustawi – a po wszystkim dostaniesz listę tego, co zrobił.', tip: 'Dalej pokażę Ci każdą część tej strony po kolei. Nie chcesz? Kliknij „Pomiń ten rozdział”.', view: 'optimize', spot: ['#view .auto'], fallback: '#view .page-head' },
    { part: 'Więcej FPS', icon: 'laptop', title: 'Słaby komp i Potato graphics', text: 'Gra dalej się tnie? „Słaby komp / laptop” ustawia wszystko pod najwyższy FPS, a „Potato graphics” robi z gry ziemniaka – tekstury mają kilka pikseli. Oba wyłączysz jednym kliknięciem i wrócą Twoje ustawienia.', view: 'optimize', spot: ['#view .opt-boosts'], fallback: '#view .auto' },
    { part: 'Więcej FPS', icon: 'gauge', title: 'Dostrój do mojego komputera', text: 'Gra przez około dwie minuty sama sprawdza w Twoim świecie, co na tym komputerze naprawdę daje klatki, i zmienia tylko to. Na koniec widzisz, ile FPS było i ile jest.', tip: 'Jednym kliknięciem wszystko cofniesz.', view: 'optimize', spot: ['#view [data-tour="tune"]'] },
    { part: 'Więcej FPS', icon: 'check-circle', title: 'Stan tej instancji', text: 'Sześć kafelków mówi, jak jest teraz: mody FPS, grafika, pamięć, flagi Javy, kontrola modów i to, co może zepsuć start gry. Zielony – w porządku. Żółty albo czerwony – kliknij, a launcher pokaże, co poprawić.', tip: 'Gdy mody się gryzą albo brakuje pamięci, pod spodem pojawi się „Do sprawdzenia” z przyciskiem „Napraw”.', view: 'optimize', open: () => HS.optimizeUi?.state(), spot: ['#view .opt-state'], fallback: '#view .auto' },
    { part: 'Więcej FPS', icon: 'monitor', title: 'Twój komputer', text: 'Tu widać, co launcher wie o Twoim komputerze: pamięć RAM, procesor, kartę graficzną z odświeżaniem monitora i liczbę modów w tej instancji. Na tej podstawie dobiera wszystko niżej.', view: 'optimize', open: () => HS.optimizeUi?.state(), spot: ['#view .sys'] },
    { part: 'Więcej FPS', icon: 'layers', title: 'Sekcje', text: 'Reszta strony jest w sześciu sekcjach: Mody FPS, Ulepszenia gry, Grafika, Java i pamięć, System i laptop oraz Test FPS. Kliknij nazwę, żeby ją otworzyć – przejdziemy je po kolei.', view: 'optimize', spot: ['#view .opt-tabs'] },
    { part: 'Więcej FPS', icon: 'bolt', title: 'Mody wydajnościowe', text: 'Mody, które dają więcej FPS, a nie zmieniają rozgrywki (Sodium, Lithium i inne). Zielony znaczek – już są, „Zainstaluj” doda brakujące. „Turbo” to dodatki dla mocnych procesorów, a „z shaderami” dodaje Iris.', view: 'optimize', open: section('mods'), spot: [{ find: cardTitled('Mody wydajnościowe'), clip: 330 }] },
    { part: 'Więcej FPS', icon: 'sparkles', title: 'Ulepszenia gry', text: 'Dodatki, z którymi gra jest ładniejsza i wygodniejsza: światło z pochodni w ręce, spadające liście, lepsze dźwięki, opisy zaklęć i inne. Każdy ma swój przełącznik – włączasz tylko to, co chcesz.', tip: 'To nie są cheaty i nie dają FPS – dlatego „Zoptymalizuj wszystko” nigdy ich nie włącza samo.', view: 'optimize', open: section('extras'), spot: [{ find: cardTitled('Ulepszenia gry'), clip: 330 }] },
    { part: 'Więcej FPS', icon: 'palette', title: 'Ustawienia grafiki', text: 'Cztery gotowe zestawy ustawień gry: Słaby komputer, Maks. FPS, Zrównoważony i Jakość. Kliknij kafelek, a potem „Zastosuj” – zmienią się zasięg widzenia, cienie, cząsteczki i limit FPS. Klawisze zostają.', tip: 'Gra się tnie? Wybierz o jeden zestaw lżejszy. „Zalecane” to ten dobrany do Twojego komputera.', view: 'optimize', open: section('gfx'), spot: [cardTitled('Ustawienia grafiki')] },
    { part: 'Więcej FPS', icon: 'sun', title: 'Shadery', text: 'Shadery to ładne światło, cienie i woda – kosztem FPS. Launcher proponuje paczki, które Twój komputer uciągnie, i instaluje je jednym kliknięciem.', tip: 'Gra się tnie z shaderami? Wybierz lżejszą paczkę albo je wyłącz.', view: 'optimize', open: section('gfx'), spot: [{ find: cardTitled('Shadery dopasowane do komputera'), upto: (card) => card.querySelector('.shader-packs') ?? card.querySelector('.cloud-note') }] },
    { part: 'Więcej FPS', icon: 'memory', title: 'Pamięć RAM', text: 'Ile pamięci dostaje gra. Zostaw „automatycznie” – launcher dobierze ją do komputera i liczby modów przy każdym starcie.', tip: 'Więcej RAM-u to nie zawsze więcej FPS – za dużo też potrafi przycinać grę.', view: 'optimize', open: section('java'), spot: [cardTitled('Pamięć RAM')] },
    { part: 'Więcej FPS', icon: 'java', title: 'Flagi Javy', text: 'Minecraft działa na Javie, a flagi mówią jej, jak sprzątać pamięć, żeby gra się nie zacinała. Przy „Zalecane” launcher sam wybiera najlepszy sposób dla Twojego komputera i wersji gry.', tip: 'Nie wiesz, co wybrać? Zostaw kafelek ze znaczkiem „Zalecane”.', view: 'optimize', open: section('java'), spot: [cardTitled('Flagi Javy')] },
    { part: 'Więcej FPS', icon: 'cpu', title: 'Priorytet i karta graficzna', text: '„Wysoki priorytet gry” każe systemowi dawać grze więcej procesora niż programom w tle. „Wydajna karta graficzna” na laptopach z dwiema kartami włącza grę na mocniejszej (NVIDIA / AMD), a nie na zintegrowanej.', view: 'optimize', open: section('system'), spot: [['#view [data-tour="priority"]', '#view [data-tour="gpu"]']] },
    { part: 'Więcej FPS', icon: 'laptop', title: 'Tryb laptopa', text: 'Grasz na laptopie? Gdy odłączysz ładowarkę, launcher sam przełączy grę na lżejszą grafikę, a po podłączeniu wróci Twoja – także w trakcie gry, po 2–3 sekundach. Wyłączony = launcher niczego nie zmienia.', tip: 'Masz komputer stacjonarny? Ten przełącznik niczego u Ciebie nie zmienia – możesz go zostawić.', view: 'optimize', open: section('system'), spot: ['#view [data-tour="laptop"]'] },
    { part: 'Więcej FPS', icon: 'battery', title: 'Moc trybu laptopa', text: 'Jak mocno oszczędzać baterię. Lekki: do 60 FPS. Oszczędny: do 40 FPS i bez shaderów. Maks. bateria: do 30 FPS – najdłużej bez ładowarki. Shadery wracają same, gdy podłączysz zasilacz.', tip: 'Im mocniej oszczędzasz, tym dłużej pograsz, ale gra jest mniej płynna.', view: 'optimize', open: section('system'), spot: ['#view [data-tour="laptop-level"]'] },
    { part: 'Więcej FPS', icon: 'power', title: 'Plan zasilania na czas gry', text: 'Na czas gry na zasilaczu Windows przejdzie na plan „Wysoka wydajność” – procesor nie zwalnia między klatkami. Po wyjściu z gry wraca Twój plan.', tip: 'Najwięcej daje na komputerach stacjonarnych. Na baterii nic nie zmienia.', view: 'optimize', open: section('system'), spot: ['#view [data-tour="power"]'] },
    { part: 'Więcej FPS', icon: 'eye-off', title: 'Po uruchomieniu gry', text: 'Co robi okno launchera, gdy grasz. „Ukryj do zasobnika” jest najlepsze: launcher nie zabiera wtedy pamięci ani procesora, a wrócisz do niego ikonką obok zegara.', view: 'optimize', open: section('system'), spot: ['#view [data-tour="after"]'] },
    { part: 'Więcej FPS', icon: 'heartbeat', title: 'Test FPS', text: 'Sprawdza, ile FPS masz naprawdę: gra włącza się na chwilę i mierzy średnie FPS i przycięcia („1% low”). Na koniec „Co dalej?” podpowie, co jeszcze zmienić.', tip: 'Zrób test przed i po optymalizacji – zobaczysz, ile zyskałeś.', view: 'optimize', open: section('fps'), spot: ['#view .bench'] },
    // ── Wygląd i Sklep ──
    { part: 'Wygląd i Sklep', icon: 'shirt', title: 'Szafa', text: 'Po lewej stoi Twoja postać ze wszystkim, co nosi – obrócisz ją myszką. Po prawej skórki, peleryny, ubrania, dodatki, przedmioty, efekty i emotki. Najedź na rzecz, żeby ją przymierzyć, kliknij, żeby założyć. Na dole zdejmiesz to, co masz na sobie.', tip: 'Rzecz z ceną kupisz w Sklepie, a kod z giveawayu wpiszesz w „Mam kod”.', view: 'skin', spot: ['#view .wd-panel'], fallback: '#view .page' },
    { part: 'Wygląd i Sklep', icon: 'fire', title: 'Sezon', text: 'Co miesiąc 30 poziomów za XP. Dostajesz je za granie: raz dziennie za 10, 20, 30 i 60 minut, a do tego za każde pół godziny. Każdy zbiera za darmo młotki i kilka rzeczy, a z Hammer+ nagroda jest na każdym poziomie i XP wpada szybciej. Co odbierzesz, zostaje na zawsze.', tip: 'Rzeczy z sezonu nie da się kupić – po miesiącu mają je tylko ci, którzy je wbili.', view: 'season', spot: ['#view .sn-dock'], fallback: '#view .page', gold: true },
    { part: 'Wygląd i Sklep', icon: 'coins', title: 'Sklep i młotki 🔨', text: 'Młotki to waluta launchera – kupujesz za nie wygląd: po jednej rzeczy i na zawsze. Ile ich masz, widzisz zawsze na górnym pasku. W Witrynie codziennie stoi coś innego, a „Okazja dnia” jest taniej. Reszta czeka w „Cały katalog”.', tip: 'Sklep sprzedaje tylko wygląd – nigdy przewagę w grze.', view: 'shop', spot: ['#view .shop-dock', '#tb-hammers'], fallback: '#view .page', gold: true },
    { part: 'Wygląd i Sklep', icon: 'hammer', title: 'Przekuwanie', text: 'Rzecz, którą masz na zawsze albo z Hammer+, możesz przekuć: własny kolor, blask, cząsteczki, a na skrzydłach i mieczu napisy w wybranym kroju pisma. W „Projekty” są gotowe pomysły i kod, którym podzielisz się swoim. Po lewej widzisz ją przed, po prawej po. Płacisz raz za każdy dodatek, a potem zmieniasz go, ile chcesz.', tip: 'Przymierzanie nic nie kosztuje – także na rzeczach, których jeszcze nie masz.', view: 'reforge', spot: ['#view .rf-dock'], fallback: '#view .page', gold: true },
    { part: 'Wygląd i Sklep', icon: 'crown', title: 'Hammer+', text: 'Z Hammer+ nosisz całą Szafę, dopóki działa, masz złotą ścieżkę sezonu i 10 młotków codziennie – a do tego motywy, kopie światów i chmurę. Rzecz, którą chcesz zostawić na zawsze, kupujesz taniej. Zero przewagi w grze – co darmowe, zostaje darmowe.', view: 'plus', spot: ['#view .plus-hero'], fallback: '#view .page-head', gold: true },
    { part: 'Wygląd i Sklep', icon: 'store', title: 'Jak kupić Hammer+ albo młotki', text: 'W Sklepie, w zakładce „Hammer+ i młotki”: Hammer+, paczki młotków i oferty. Płacisz kartą, a wszystko samo trafia na Twoje konto Minecraft. Subskrypcję anulujesz tam w każdej chwili.', tip: 'Masz kod twórcy albo promocyjny? Wpiszesz go w okienku zakupu, nad polem zgody – a kod twórcy, którego wspierasz, wpisze się tam sam.', view: 'money', spot: ['#view .sm-plus-card', '#view .shop-packs-card'], fallback: '#view .page-head', gold: true },
    // ── Na koniec ──
    { part: 'Na koniec', icon: 'image', title: 'Galeria', text: 'Tu lądują zrzuty ekranu z gry (klawisz F2) ze wszystkich instancji. Kliknij zrzut, żeby go powiększyć, skopiować albo udostępnić.', view: 'gallery', spot: [{ find: '#view .shots', upto: rows(1) }], fallback: '#view .page-head' },
    { part: 'Na koniec', icon: 'terminal', title: 'Konsola', text: 'Logi gry na żywo – w Ustawieniach, w drugiej zakładce. Gdy gra się wysypie, launcher sam ją otworzy i wyjaśni prostymi słowami, co się stało.', view: 'console', spot: [{ find: '#view .console', clip: 220 }], fallback: '#view .page-head' },
    { part: 'Na koniec', icon: 'gear', title: 'Ustawienia w kategoriach', text: 'Ustawienia są podzielone na kategorie – lista jest po lewej. Szukasz czegoś konkretnego? Wpisz słowo w pole „Szukaj ustawienia…”, a launcher pokaże, gdzie to jest.', view: 'settings', open: () => HS.settingsUi.show('accounts'), spot: ['#view .set-cats', '#view .set-search'], fallback: '#view .page-head' },
    { part: 'Na koniec', icon: 'memory', title: 'Ustawienia gry', text: 'W Ustawieniach zmienisz pamięć RAM dla wszystkich instancji, rozdzielczość okna gry i konta. Zostaw „auto”, a launcher sam dobierze RAM do komputera i modów.', view: 'settings', open: () => HS.settingsUi.show('java'), spot: [{ find: cardTitled('Java i pamięć'), upto: (card) => card.querySelector('.set-row') }], fallback: '#view .page-head' },
    { part: 'Na koniec', icon: 'palette', title: 'Wygląd i język', text: 'Wybierz kolor launchera i język: polski albo angielski. Motywy z ruchomym tłem i własne tła są w Hammer+.', view: 'settings', open: () => HS.settingsUi.show('look'), spot: [rowOf('#view .swatches'), rowOf('#view select:has(option[value="auto"])')], fallback: cardTitled('Wygląd') },
    { part: 'Na koniec', icon: 'arrow-up', title: 'Aktualizacje', text: 'Launcher aktualizuje się sam: pobiera nową wersję w tle i instaluje ją, gdy nie grasz – nigdy w trakcie gry. Gotową wersję wgrasz od razu przyciskiem „Zaktualizuj teraz” na ekranie Graj.', view: 'settings', open: () => HS.settingsUi.show('updates'), spot: [{ find: cardTitled('Aktualizacje launchera'), upto: (card) => card.querySelectorAll('.set-row')[1] ?? null }] },
    { part: 'Na koniec', icon: 'discord', title: 'Pomoc', text: 'Utknąłeś? Na naszym Discordzie chętnie pomożemy – wejdziesz tam ikonką u góry. Coś nie działa? Kliknij swoje konto u góry, a potem „Zgłoś błąd” i opisz problem.', view: 'home', spot: ['.account-chip', '#tb-discord'] },
    { part: 'Na koniec', icon: 'rocket', title: 'Gotowe – czas grać!', text: 'Teraz już wiesz, gdzie co jest. Kliknij GRAJ i baw się dobrze! Samouczek obejrzysz ponownie w Ustawieniach → O launcherze.', view: 'home', hero: true, last: true },
  ];

  let view = null; // the tab that is open (the router says it on the bus)
  bus.on('view', (id) => (view = id));

  /* ── geometry ── */
  const blank = (r) => !r || r.width < 1 || r.height < 1;
  const rectOf = (el) => (el && el.isConnected ? el.getBoundingClientRect() : null);
  function findAll(spec) {
    if (typeof spec === 'function') return [spec()].filter(Boolean);
    if (typeof spec === 'string') return [document.querySelector(spec)].filter(Boolean);
    if (Array.isArray(spec)) return spec.flatMap(findAll);
    if (spec?.all) return [...document.querySelectorAll(spec.find)];
    return spec?.find ? findAll(spec.find) : [];
  }
  /** The box around a spec's elements (clip and upto applied, the page's scrolling not): { el, x1, y1, x2, y2 } or null. */
  function boundsOf(spec) {
    const els = findAll(spec).filter((el) => !blank(rectOf(el)));
    if (!els.length) return null;
    const rects = els.map(rectOf);
    const y1 = Math.min(...rects.map((r) => r.top));
    let y2 = Math.max(...rects.map((r) => r.bottom));
    if (spec?.clip) y2 = Math.min(y2, y1 + spec.clip);
    const end = spec?.upto?.(els[0]); // (the card's head and its first rows, the first rows of a grid…)
    if (end) y2 = Math.min(y2, end.getBoundingClientRect().bottom);
    return { el: els[0], x1: Math.min(...rects.map((r) => r.left)), y1, x2: Math.max(...rects.map((r) => r.right)), y2 };
  }
  /** One spot on the screen: { x, y, w, h, r, el } (with room around it) – or null when its element is not there. */
  function spotOf(spec) {
    const b = boundsOf(spec);
    if (!b) return null;
    // inside the scrolling page: only the part that can be seen
    const host = b.el.closest('#view');
    const box = host ? host.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const x1 = Math.max(b.x1, box.left);
    const y1 = Math.max(b.y1, box.top);
    const right = Math.min(b.x2, box.right);
    const bottom = Math.min(b.y2, box.bottom);
    if (right - x1 < 4 || bottom - y1 < 4) return null;
    const pad = b.el.closest('.sidebar, .titlebar') ? 4 : 7;
    const radius = parseFloat(getComputedStyle(b.el).borderTopLeftRadius) || 10;
    return { x: x1 - pad, y: y1 - pad, w: right - x1 + pad * 2, h: bottom - y1 + pad * 2, r: Math.min(22, Math.max(8, radius + pad)), el: b.el };
  }
  /** What the step points at: its main spot, or the fallback when that is not on the page – null when neither is. */
  function mainOf(step) {
    const there = (spec) => spec && findAll(spec).some((el) => !blank(rectOf(el)));
    return there(step.spot?.[0]) ? step.spot[0] : there(step.fallback) ? step.fallback : null;
  }
  /** The spots of a step: the main one first (or the fallback) – [] for a card in the middle, null when it is missing. */
  function spotsOf(step) {
    if (!step.spot) return [];
    const spec = mainOf(step);
    const main = spec ? spotOf(spec) : null; // (null also while it is scrolled out of sight)
    if (!main) return null;
    const more = step.spot.slice(1).map(spotOf).filter(Boolean);
    // the tab the step opened, in the menu on the left
    if (NAV_PAGES.has(step.view) && !main.el.closest('.sidebar, .titlebar')) {
      const tab = spotOf('.nav-item.active');
      if (tab) more.push(tab);
    }
    return [main, ...more];
  }

  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  /**
   * Where the card goes next to a spot: right, below, left or above – the first that fits and leaves the step's other
   * spots (`avoid`) uncovered, else the first that fits; else a corner that covers none of them (or the bottom right).
   * `covers`: the card stands over one of the spots.
   */
  function placeCard(spot, cw, ch, avoid = []) {
    const W = innerWidth;
    const H = innerHeight;
    const top = TITLEBAR + 8;
    const clampX = (x) => Math.min(Math.max(x, MARGIN), W - MARGIN - cw);
    const clampY = (y) => Math.min(Math.max(y, top), H - MARGIN - ch);
    if (!spot) return { x: (W - cw) / 2, y: Math.max(top, (H - ch) / 2 + TITLEBAR / 2), side: null };
    const cx = spot.x + spot.w / 2;
    const cy = spot.y + spot.h / 2;
    const tries = [
      { side: 'right', x: spot.x + spot.w + GAP, y: clampY(cy - ch / 2), ok: () => spot.x + spot.w + GAP + cw <= W - MARGIN },
      { side: 'bottom', x: clampX(cx - cw / 2), y: spot.y + spot.h + GAP, ok: () => spot.y + spot.h + GAP + ch <= H - MARGIN },
      { side: 'left', x: spot.x - GAP - cw, y: clampY(cy - ch / 2), ok: () => spot.x - GAP - cw >= MARGIN },
      { side: 'top', x: clampX(cx - cw / 2), y: spot.y - GAP - ch, ok: () => spot.y - GAP - ch >= top },
    ];
    const free = (at) => ![spot, ...avoid].some((s) => overlaps({ x: at.x, y: at.y, w: cw, h: ch }, s));
    const fits = tries.filter((t) => t.ok());
    const fit = fits.find(free) ?? fits[0];
    if (fit) return { ...fit, covers: !free(fit) };
    const corners = [
      { x: W - MARGIN - cw, y: H - MARGIN - ch },
      { x: W - MARGIN - cw, y: top },
      { x: (document.getElementById('view')?.getBoundingClientRect().left ?? 0) + MARGIN, y: H - MARGIN - ch },
    ].map((at) => ({ ...at, side: null }));
    const corner = corners.find(free);
    return corner ? { ...corner, covers: false } : { ...corners[0], covers: true };
  }

  /* ── the tour on the screen ── */
  let tour = null;
  let made = 0; // (each tour has its own ids in the SVG – a closing one may still be on the page for a moment)

  function build() {
    made += 1;
    const ids = { mask: `tour-mask-${made}`, halo: `tour-halo-${made}` };
    const SVG = 'http://www.w3.org/2000/svg';
    const svg = (tag, attrs = {}) => {
      const el = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };
    const holes = svg('g');
    const mask = svg('mask', { id: ids.mask, maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: '100%', height: '100%' });
    mask.append(svg('rect', { x: '0', y: '0', width: '100%', height: '100%', fill: '#fff' }), holes);
    const halo = svg('radialGradient', { id: ids.halo });
    halo.append(svg('stop', { offset: '0', class: 'tour-halo-in' }), svg('stop', { offset: '1', class: 'tour-halo-out' }));
    const defs = svg('defs');
    defs.append(mask, halo);
    const glow = svg('ellipse', { class: 'tour-glow', fill: `url(#${ids.halo})`, mask: `url(#${ids.mask})`, rx: '0', ry: '0' });
    const dim = svg('svg', { class: 'tour-dim', 'aria-hidden': 'true' });
    dim.append(defs, svg('rect', { class: 'tour-shade', x: '0', y: '0', width: '100%', height: '100%', mask: `url(#${ids.mask})` }), glow);

    const card = h('div.tour-card', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Samouczek' });
    const block = h('div.tour-block', { onmousedown: (e) => (e.preventDefault(), nudge()) });
    const rings = h('div.tour-rings', { 'aria-hidden': 'true' });
    const root = h('div.tour', block, rings, card);
    root.prepend(dim);
    return { root, dim, holes, glow, rings, card, svg };
  }

  /** A click beside the card: the card glows for a moment, so it is clear where to click. */
  function nudge() {
    if (!tour) return;
    tour.card.classList.remove('nudge');
    void tour.card.offsetWidth; // (the animation starts again)
    tour.card.classList.add('nudge');
  }

  /* drawing the spots: the holes in the dim layer, the glowing rings and the warm halo around the main spot */
  function paint(spots) {
    const t = tour;
    t.shown = spots; // (a glide that is cut short by a new one goes on from where the spots are now)
    while (t.holes.children.length > spots.length) t.holes.lastChild.remove();
    while (t.holes.children.length < spots.length) t.holes.append(t.svg('rect', { fill: '#000' }));
    while (t.rings.children.length > spots.length) t.rings.lastChild.remove();
    while (t.rings.children.length < spots.length) t.rings.append(h(`div.tour-ring${t.rings.children.length ? '.sub' : ''}`, t.rings.children.length ? null : h('i.tour-ring-edge')));
    spots.forEach((s, i) => {
      const hole = t.holes.children[i];
      for (const [k, v] of Object.entries({ x: s.x, y: s.y, width: Math.max(0, s.w), height: Math.max(0, s.h), rx: s.r, ry: s.r })) hole.setAttribute(k, String(Math.round(v * 10) / 10));
      const ring = t.rings.children[i];
      ring.style.transform = `translate(${s.x}px, ${s.y}px)`;
      ring.style.width = `${Math.max(0, s.w)}px`;
      ring.style.height = `${Math.max(0, s.h)}px`;
      ring.style.borderRadius = `${s.r}px`;
      ring.style.opacity = s.w < 2 ? '0' : '';
    });
    const main = spots[0];
    if (main) {
      t.glow.setAttribute('cx', String(main.x + main.w / 2));
      t.glow.setAttribute('cy', String(main.y + main.h / 2));
      t.glow.setAttribute('rx', String(main.w / 2 + 120));
      t.glow.setAttribute('ry', String(main.h / 2 + 90));
    } else {
      t.glow.setAttribute('cx', String(innerWidth / 2));
      t.glow.setAttribute('cy', String(innerHeight / 2 + TITLEBAR / 2));
      t.glow.setAttribute('rx', String(Math.min(520, innerWidth * 0.42)));
      t.glow.setAttribute('ry', String(Math.min(380, innerHeight * 0.5)));
    }
  }

  const ease = (k) => 1 - (1 - k) ** 3;
  const lerp = (a, b, k) => a + (b - a) * k;
  const shrink = (s) => ({ ...s, x: s.x + s.w / 2, y: s.y + s.h / 2, w: 0, h: 0 });
  /** Moves the spots to where they belong now – a short glide, or at once (less motion, a resize). */
  function moveSpots(next, animate) {
    const t = tour;
    cancelAnimationFrame(t.frame);
    const from = t.shown;
    if (!animate || reduced()) return paint(next);
    const n = Math.max(from.length, next.length);
    const pairs = Array.from({ length: n }, (_, i) => [from[i] ?? shrink(next[i]), next[i] ?? shrink(from[i])]);
    const began = performance.now();
    const step = (now) => {
      if (tour !== t) return;
      const k = ease(Math.min(1, Math.max(0, (now - began) / 340))); // (a frame's time can be a bit before `began`)
      const mid = pairs.map(([a, b]) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k), r: lerp(a.r, b.r, k) }));
      if (k < 1) {
        paint(mid);
        t.frame = requestAnimationFrame(step);
      } else paint(next);
    };
    t.frame = requestAnimationFrame(step);
  }
  const same = (a, b) => a.length === b.length && a.every((s, i) => Math.abs(s.x - b[i].x) < 1.5 && Math.abs(s.y - b[i].y) < 1.5 && Math.abs(s.w - b[i].w) < 1.5 && Math.abs(s.h - b[i].h) < 1.5);

  /** Puts the card next to the main spot, with its little arrow pointing at it. */
  function layoutCard(spots) {
    const t = tour;
    const card = t.card;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const spot = spots[0] ?? null;
    const at = placeCard(spot, cw, ch, spots.slice(1));
    const first = !t.placed; // (the first card stands where it belongs at once – it does not glide in from the corner)
    t.placed = true;
    if (first) card.style.transition = 'none';
    card.style.left = `${Math.round(at.x)}px`;
    card.style.top = `${Math.round(at.y)}px`;
    if (first) {
      void card.offsetWidth;
      card.style.transition = '';
    }
    card.dataset.side = at.side ?? 'none';
    const arrow = card.querySelector('.tour-arrow');
    if (arrow && spot && at.side) {
      const along = at.side === 'left' || at.side === 'right' ? spot.y + spot.h / 2 - at.y : spot.x + spot.w / 2 - at.x;
      const max = at.side === 'left' || at.side === 'right' ? ch : cw;
      arrow.style.setProperty('--at', `${Math.round(Math.min(max - 22, Math.max(22, along)))}px`);
    }
  }

  /** The spots of the open step as they stand now (a list redraws itself, the window changes size…). */
  function follow(animate = false) {
    const t = tour;
    if (!t || t.waiting) return;
    const step = STEPS[t.index];
    scrollTo(step); // (the page grew or shrank above it – a card that finished loading)
    const spots = spotsOf(step) ?? []; // (an element that went away: the card stands in the middle until it is back)
    if (same(spots, t.target)) return;
    t.target = spots;
    moveSpots(spots, animate);
    layoutCard(spots);
  }

  /**
   * Spots inside the page that cannot be seen whole, or leave no room for the card: the page scrolls – so that all the
   * step's spots and the card fit when they can, else to the main spot.
   */
  function scrollTo(step) {
    const spec = step.spot ? mainOf(step) : null;
    const main = spec ? boundsOf(spec) : null;
    const page = document.getElementById('view');
    if (!main || !page || !main.el.closest('#view')) return;
    const box = page.getBoundingClientRect();
    const all = [main, ...step.spot.slice(1).map(boundsOf).filter((b) => b?.el.closest('#view'))];
    const cw = tour.card.offsetWidth;
    const ch = tour.card.offsetHeight;
    // (the page scrolled down by dy: everything on it stands dy higher)
    const moved = (b, dy) => ({ x: b.x1 - 7, y: b.y1 - dy - 7, w: b.x2 - b.x1 + 14, h: b.y2 - b.y1 + 14 });
    /** After scrolling by `dy`: are these spots seen whole, with the card beside the first one, over none of them? */
    const good = (list, dy) => {
      if (!list.every((b) => b.y1 - dy >= box.top + 10 && b.y2 - dy <= box.bottom - 4)) return false; // (10: the ring stays below the title bar)
      const at = placeCard(moved(list[0], dy), cw, ch, list.slice(1).map((b) => moved(b, dy)));
      return at.side != null && !at.covers;
    };
    /** How far the page moves to bring `y` 12 px below its top (as far as it can scroll). */
    const shift = (y) => Math.min(Math.max(page.scrollTop + y - box.top - 12, 0), page.scrollHeight - page.clientHeight) - page.scrollTop;
    // at once, not smoothly: the spots then glide to where they belong in one go
    const move = (dy) => dy && page.scrollTo({ top: page.scrollTop + dy, behavior: 'instant' });
    if (good(all, 0)) return;
    const up = shift(Math.min(...all.map((b) => b.y1)));
    if (good(all, up)) return move(up);
    if (good([main], 0)) return;
    move(shift(main.y1));
  }

  /* ── the card ── */
  function drawCard(step, index) {
    const t = tour;
    const total = STEPS.length;
    const pct = ((index + 1) / total) * 100;
    const from = t.pct ?? 0; // (the bar grows from where the last step left it)
    t.pct = pct;
    const back = h('button.btn.ghost.tour-back', { type: 'button', hidden: index === 0, onclick: () => go(-1) }, icon('chevron-right', 'flip'), h('span', 'Wstecz'));
    const next = h(`button.btn${step.gold ? '.gold' : '.primary'}.tour-next`, { type: 'button', onclick: () => go(1) }, h('span', step.last ? 'Zaczynamy!' : 'Dalej'), icon(step.last ? 'rocket' : 'chevron-right'));
    const kbd = (k) => h('kbd.kbd', k);
    // the steps still ahead in this chapter (a long chapter can be skipped)
    let ahead = 0;
    while (step.part && !step.hero && STEPS[index + 1 + ahead]?.part === step.part) ahead += 1;
    clear(
      t.card,
      h('i.tour-card-edge', { 'aria-hidden': 'true' }),
      h('i.tour-card-aura', { 'aria-hidden': 'true' }),
      h('i.tour-arrow', { 'aria-hidden': 'true' }),
      step.hero ? h('div.tour-hero', { 'aria-hidden': 'true' }, h('i.tour-hero-aura'), h('i.tour-hero-rays'), h('img', { src: 'assets/hammer-mark.png', alt: '' })) : null,
      h(
        'div.tour-top',
        h(`div.tour-badge${step.gold ? '.gold' : ''}`, icon(step.icon)),
        h('div.tour-eyebrow', step.part && !step.hero ? h('span.tour-part', step.part) : h('span', 'Samouczek'), h('b.tour-count', `${index + 1} / ${total}`)), // (in a chapter: its name)
      ),
      h('h3.tour-title', step.title),
      h('p.tour-text', t.again && step.textAgain ? step.textAgain : step.text),
      step.tip ? h('p.tour-tip', icon('bulb'), h('span', step.tip)) : null,
      ahead >= 2 ? h('button.tour-skip-part', { type: 'button', onclick: () => skipPart() }, h('span', 'Pomiń ten rozdział'), icon('chevron-right')) : null,
      step.keys ? h('div.tour-keys', kbd('Enter'), kbd('→'), h('span', 'dalej'), kbd('←'), h('span', 'wstecz'), kbd('Esc'), h('span', 'pomiń')) : null,
      h('div.tour-progress', { role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(total), 'aria-valuenow': String(index + 1) }, h('i', { style: { '--w': `${pct}%`, '--from': `${from}%` } })),
      h('div.tour-foot', step.last ? null : h('button.btn.ghost.sm.tour-skip', { type: 'button', onclick: () => close(false) }, 'Pomiń samouczek'), h('span.grow'), back, next),
    );
    t.card.setAttribute('aria-label', step.title);
    t.card.classList.toggle('hero', Boolean(step.hero));
    t.root.classList.toggle('gold', Boolean(step.gold)); // Hammer+: the ring, the badge and the button in gold
    window.HS_I18N?.flush?.(); // the English text is in place before the card is measured
    // the card comes in anew with each step
    t.card.classList.remove('enter');
    void t.card.offsetWidth;
    t.card.classList.add('enter');
    next.focus({ preventScroll: true });
  }

  /** „Pomiń ten rozdział”: the first step of the next chapter. */
  function skipPart() {
    if (!tour) return;
    const part = STEPS[tour.index].part;
    let next = tour.index + 1;
    while (next < STEPS.length && STEPS[next].part === part) next += 1;
    if (next >= STEPS.length) return close(true);
    return show(next, 1);
  }

  /** Opens step `index`; `dir` (+1 / -1) is the way to go on when its element is not on the page. */
  async function show(index, dir = 1) {
    const t = tour;
    if (!t) return;
    const step = STEPS[index];
    if (!step) return dir > 0 ? close(true) : undefined;
    const token = (t.token += 1);
    t.index = index;
    if (step.view && view !== step.view) {
      HS.go(step.view);
      document.getElementById('view')?.scrollTo({ top: 0, behavior: 'instant' }); // (the router's own scroll to the top glides)
    }
    if (step.open) {
      await step.open();
      if (tour !== t || token !== t.token) return;
    }
    // the tab may draw its content a moment later (lists, the optimiser's advice): wait for the step's element
    let found = !step.spot || mainOf(step);
    if (!found) {
      t.waiting = true;
      const until = Date.now() + WAIT_MS;
      while (!found && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 80));
        if (tour !== t || token !== t.token) return;
        found = mainOf(step);
      }
      t.waiting = false;
      if (!found) return show(index + dir, dir); // not on this page (for this player) – the next step
    }
    drawCard(step, index);
    scrollTo(step);
    t.target = spotsOf(step) ?? [];
    moveSpots(t.target, true);
    layoutCard(t.target);
  }

  function go(dir) {
    if (!tour) return;
    const next = tour.index + dir;
    if (next < 0) return;
    if (next >= STEPS.length) return close(true);
    show(next, dir);
  }

  function onKey(e) {
    if (!tour || document.querySelector('#modal-root > *')) return; // a dialog over the tour has the keyboard
    const inCard = tour.card.contains(e.target);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return close(false);
    }
    if (e.key === 'ArrowRight' || (e.key === 'Enter' && !(inCard && e.target.closest('button')))) {
      e.preventDefault();
      e.stopPropagation();
      return go(1);
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      return go(-1);
    }
    if (e.key === 'Tab') {
      // the keyboard stays in the card
      const items = [...tour.card.querySelectorAll('button:not(:disabled):not([hidden])')];
      if (!items.length) return;
      const at = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && /^[0-9]$/.test(e.key)) {
      e.preventDefault(); // (Ctrl+1…9 would change the tab behind the tour)
      e.stopPropagation();
    }
  }
  const onResize = () => follow(false);

  /** Starts the tour (once at a time). */
  function start() {
    if (tour) return;
    const parts = build();
    // again: the tour came back after the update that brought this longer one (settings.js migrate → tutorialAgain)
    tour = { ...parts, index: 0, token: 0, shown: [], target: [], frame: 0, waiting: false, from: view ?? 'home', again: Boolean(state.settings?.tutorialAgain) };
    document.getElementById('app').append(parts.root);
    document.activeElement?.blur?.();
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    tour.timer = setInterval(() => follow(true), 160);
    show(0);
  }

  /** Ends the tour – finished (`done`) or skipped – and remembers that it was seen. */
  function close(done) {
    const t = tour;
    if (!t) return;
    tour = null;
    clearInterval(t.timer);
    cancelAnimationFrame(t.frame);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    t.root.classList.add('out');
    setTimeout(() => t.root.remove(), reduced() ? 0 : 220);
    state.setSettings({ tutorialDone: true, tutorialAgain: false }).catch(() => {});
    const back = done ? 'home' : t.from;
    if (view !== back) HS.go(back);
  }

  /**
   * At the start of the window: the tour, if this player has not seen it – once the first page is up, the window can
   * be seen and nothing else asks for attention (a dialog, the sign-in window, a game being started) for a moment.
   */
  function auto() {
    if (state.settings?.tutorialDone !== false) return;
    let calm = 0;
    const timer = setInterval(() => {
      if (tour || state.settings?.tutorialDone !== false) return clearInterval(timer);
      const quiet = !document.getElementById('app')?.classList.contains('booting') && document.visibilityState === 'visible' && !document.querySelector('#modal-root > *, .menu, .lightbox') && !state.running.size && !HS.loggingIn?.();
      calm = quiet ? calm + 1 : 0;
      if (calm >= 3) {
        clearInterval(timer);
        start();
      }
    }, 400);
  }

  /** Ustawienia → „Pokaż samouczek”: forgets that it was seen and plays it again. */
  async function replay() {
    if (tour) return;
    await state.setSettings({ tutorialDone: false }).catch(() => {});
    start();
  }

  HS.tourUi = { auto, start, replay, close: () => close(false), active: () => Boolean(tour), steps: () => STEPS.length, parts: () => [...new Set(STEPS.map((x) => x.part))] };
})();
