# Hammer Client

Mod do Minecrafta (Fabric) od HammerShop: własne menu, panel modułów i HUD w grze – w stylu Lunar Client i Feather Client. **Hammer Launcher** instaluje go sam w instancjach Fabric i Quilt.

Działa na Minecrafcie **od 1.8.9 do 26.4**: 1.8.9, 1.16.5, 1.17.1, 1.18.2, 1.19.1–1.19.4 i każde wydanie od 1.20. Na 1.8.9 (Legacy Fabric) to lżejsza wersja: menu główne, panel modułów, HUD z edytorem, minimapa i mapa świata, zoom, celownik, przełączany sprint i skradanie, peleryny – bez zakładki „Świat”, emotek, reakcji i kosmetyków 3D. Na 1.9–1.15 launcher uruchamia grę bez niego.

## Co jest w środku

- **Menu główne Hammer** zamiast zwykłego ekranu tytułowego: Jeden gracz, Wiele graczy, Hammer Mody, Ustawienia gry, Discord, Sklep, nowości i wskazówki.
- **Menu gry** pod **Esc** i **ekrany ładowania** w tym samym stylu: przyciski gry (także serwera i innych modów), sesja, szybkie przełączniki, a przy ładowaniu prawdziwy postęp, mapka chunków i podpowiedzi. Oba wyłączysz w ustawieniach panelu.
- **Szkło** (od 3.0.5): HUD, panel i wszystkie ekrany Hammer są ze szkła – gra pod płytą jest naprawdę rozmyta (jedna mała kopia klatki na wszystkie płyty, `fabric/GlassBlur`), krawędź świeci, a słowa czyta się na każdym tle. „Styl szkła” w panelu: Jasne, Ciemne, Kolor albo Klasyczny (jak dawniej), rozmycie, przezroczystość, zaokrąglenie, połysk krawędzi, cień i kolor, wszystko widać od razu. Na 1.8.9, w „Trybie turbo” i z grafiką „Słaby komputer” szkło jest tylko przyciemnione, bez rozmycia.
- **Panel modułów** pod **prawym Shiftem** (i przyciskiem w menu gry): kategorie HUD, Walka, Rozgrywka, Wygląd, Świat, Muzyka i Wydajność, ulubione, wyszukiwarka po wszystkich modułach, duże kafelki z przełącznikiem, a obok szklany pasek z ustawieniami modułu (kolory z tęczą RGB, suwaki, listy); do tego profile (np. osobny układ na PvP i na survival), kolor akcentu i czcionka HUD.
- **Edytor HUD**: przeciągasz moduły myszką, przyciągają się do krawędzi i do siebie, każdy moduł ma **własny rozmiar**: klikasz go, a obok pojawiają się przyciski − / + i uchwyt w rogu (działa też kółko myszy i suwak w okienku edytora). Gdy nic nie jest zaznaczone, suwak **Rozmiar całego HUD** (50–150%) zmienia wszystko naraz. Prawy przycisk otwiera ustawienia. Pozycje są zapisane względem ekranu, więc pasują do każdej rozdzielczości. Tak samo przesuwasz i zmniejszasz (albo powiększasz) **scoreboard** z gry, **pasek bossa**, **tytuł na ekranie** (duży napis z serwera i podtytuł) i **napis nad paskiem** (action bar) – moduły „Scoreboard”, „Pasek bossa”, „Tytuł na ekranie” i „Napis nad paskiem”; nieruszone albo wyłączone zostają tam, gdzie stawia je gra. W edytorze widać ich przykład także wtedy, gdy serwer akurat ich nie pokazuje.
- **Waypointy** pod **B**: zaznaczasz miejsce, w którym stoisz (nazwa, kolor), a znacznik z odległością widać potem na ekranie. Miejsce śmierci zapisuje się samo. Lista jest osobna dla każdego serwera i świata i zostaje na Twoim komputerze.
- **Znaczek Hammer na liście graczy (Tab)**: przed nickiem każdego, kto gra na Hammer Client, widać **młotek z logo** – a u graczy z Hammer+ **młotek z plusem**. Tak samo inni gracze Hammer Client widzą Ciebie.
- **Około 130 modułów** (kilka wymaga nowszej wersji gry i na starszych jest ukrytych):
  - **HUD**: FPS i **wykres FPS** (spadki widać od razu), CPS, klawisze (W A S D, mysz, spacja), koordynaty z kierunkiem i biomem, **chunk**, **kalkulator portalu Nether**, **obrót** (kąt patrzenia), **pasek kompasu** (ze znacznikami waypointów i miejsca śmierci oraz nazwą i dystansem punktu na wprost), pancerz z wytrzymałością, **przedmiot w ręce** (ile sztuk masz w ekwipunku albo ile zostało narzędzia), efekty mikstur, ping, zegar, **godzina w świecie gry i faza księżyca**, **pogoda**, podgląd ekwipunku, licznik przedmiotów (totemy, jabłka, perły…), combo, zasięg ciosu, **siła ataku**, **cel** (głowa gracza, nazwa, pasek życia, odległość i to, co ma na sobie i w ręce), licznik życia, **doświadczenie** (poziom i postęp), **powietrze pod wodą**, nazwa bloku, prędkość, nasycenie, adres serwera, **gracze online** (i ilu z nich gra na Hammer Client), TPS serwera, pamięć RAM, **dzień świata** (który dzień, ile do nocy albo do rana, faza księżyca), poziom światła, czas sesji (na życzenie także dystans, bloki i zgony), stoper, **minutnik** (odlicza ustawiony czas i dzwoni), **lista zadań** przypięta na HUD, zabójstwa i śmierci, znak Hammer Client, **scoreboard z gry** (miejsce, rozmiar, bez czerwonych liczb, przezroczyste tło), **pasek bossa, tytuł i napis nad paskiem z gry** (miejsce i rozmiar).
  - **Rozgrywka**: przybliżenie pod **C** (płynne, kółko myszy zmienia zoom), swobodna kamera (freelook) pod **lewym Altem**, waypointy (**współrzędne z czatu do kliknięcia** – klik dodaje waypoint – i przycisk **„Wyślij na czat”** na liście), czat (godzina przy wiadomości – kliknięcie w nią kopiuje treść – dużo dłuższa historia, **ta sama wiadomość jeszcze raz jako jedna z „(x3)”**, **Twój nick podświetlony** z krótkim dźwiękiem, gdy ktoś go napisze, **zakładki** nad polem czatu: Wszystko, Gracze, Serwer, Do mnie), przełączany sprint i skradanie, ostrzeżenia: niska wytrzymałość (z cichym dźwiękiem), mało życia (z miękką czerwoną winietą), **głód** i **pełny ekwipunek**.
  - **Nowe w 3.0.6**:
    - **Powtórki** (**F9**, od 1.16.5): ostatnie 10–40 sekund jeszcze raz, z kamerą dookoła Twojej postaci, tempem 0.25× / 0.5× / 1× i paskiem z ciosami. Ostatnie zabójstwo i śmierć czekają 5 minut; na ekranie śmierci jest przycisk „Obejrzyj powtórkę”. Tylko w pamięci gry; kamera jak pod F5 – do 8 bloków, nigdy przez ściany.
    - **Hologram budowli** (przytrzymaj **I**, od 1.16.5): plan z pliku `.litematic`, `.schem` albo `.nbt` stoi w świecie jako półprzezroczyste bloki – przesuwanie, obrót, odbicie, warstwy (Page Up / Page Down), lista potrzebnych bloków. Bloki stawia gracz sam. Kawałek własnego świata zapiszesz jako plan.
    - **Miarka** (**I**): dwa rogi i widać długość, szerokość, wysokość i liczbę bloków.
    - **Pomocnik kowadła**: obok otwartego kowadła najtańsza kolejność łączenia książek z tym, co masz w ekwipunku; w opisach przedmiotów – co robi każde zaklęcie.
    - **Emotki od nowa** (koło pod **H**): każda z 46 to pokaz świateł z własną melodią – ogień, lasery, fajerwerki; nowe instrumenty: gitara ze wzmacniaczami, trąbka, perkusja. Światła i muzykę wyłączysz w module „Emotki”.
    - **Emotki dla ekipy** (koło pod **H** → „W ekipie”): „Ręce na środek” za darmo, „Fala ekipy”, „Taniec ekipy”, „Kapela” i „Ognisko” z Hammer+ albo ze Sklepu; do 5 osób, dołącza się pod **U**.
    - **Znajomi na kolorowo**: znajomi z launchera mają swój kolor i serce na liście graczy i nad głową.
    - **Sterowanie muzyką**: play / pauza pod kropką, następna i poprzednia strzałkami w bok, głośność strzałkami w górę i w dół; przyciski są też w menu gry.
    - **Nowa wersja launchera**: gra mówi o niej w ciągu minuty, kartą na ekranie i na czacie.
  - **Nowe w 2.9 – tego nie ma w innych klientach**:
    - **Tryb foto** (**F6**): kamera krąży wokół Twojej postaci – kąt myszą, odległość kółkiem (1,5–8 bloków), przechył, pole widzenia, winieta, kinowe pasy, siatka kadru, znak „Hammer Client” i – od 1.21.8 – filtry kolorów (Żywe, Ciepłe, Zimne, Sepia, Czarno-białe). HUD znika, **Enter** robi zwykły zrzut ekranu gry. To zwykła kamera z trzeciej osoby: nie odchodzi od gracza i nie przechodzi przez bloki, więc nie pokazuje niczego, czego nie widać pod F5.
    - **Podsumowanie sesji** (**J**): karta „Twoja sesja” – czas gry, dystans pieszo i w powietrzu, postawione i zniszczone bloki, zebrane przedmioty, pokonane moby, zgony – z przyciskiem **„Zapisz jako obrazek”**. Pokazuje się też sama w menu po wyjściu ze świata (po minucie gry lub dłużej; do wyłączenia). Liczone tylko u gracza, nic nie idzie na serwer. W trybie streamera karta (i zapisany obrazek) nie pokazuje adresu serwera ani nicku – zamiast nicku jest nazwa wybrana w trybie streamera, a bez niej nic.
    - **Lista zadań** (**K**): własna lista rzeczy do zrobienia, osobna dla każdego świata i serwera (`config/hammerclient/todo.json`), przypięta na HUD. Tryb streamera chowa adres serwera w jej nagłówku.
    - **Kalkulator w czacie**: `=64*9+3` wpisane w czat daje wynik tylko Tobie – także w stackach i skrzyniach („579 (9 stacków + 3)”); `3s` to 3 stacki, `2k` to 2000. Wiadomość nie idzie na serwer.
    - **Punkt śmierci**: po odrodzeniu czat mówi, gdzie zginąłeś i jak to daleko, a znacznik (jeden na wymiar) prowadzi na pasku kompasu, minimapie i mapie, aż dojdziesz na miejsce. Gdy tryb streamera ukrywa koordynaty, czat podaje tylko odległość.
    - **Menu pauzy Hammer**: panel obok menu pauzy – ta sesja, szybkie przełączniki ulubionych modułów (gwiazdka na kafelku modułu), skróty do modułów, edytora HUD i karty sesji.
    - **Tryb AFK** (domyślnie wyłączony): po kilku minutach bez klawiatury i myszy gra rysuje mniej klatek, a ekran przygasa z napisem „AFK”. Tylko na komputerze gracza: postać nic nie robi sama i nic nie jest wysyłane na serwer.
    - **Minutnik**, **Ostrzeżenie o głodzie** i **Pełny ekwipunek** – jak wyżej, w HUD.
    - **Skórki przedmiotów**: 18 własnych wyglądów miecza, kilofa i łuku (Hammer, Ognisty, Lodowy, Neonowy, Szmaragdowy, Kosmiczny – ognisty i kosmiczny się ruszają). Tylko w ręce, z pierwszej osoby i pod F5; pasek i ekwipunek zostają zwykłe, łuk napina się razem ze skórką, przedmiot z własnym modelem serwera (custom model data) zostaje nietknięty. Wybierane w launcherze (Skórka → Przedmioty); z Hammer+ albo kupione za młotki w Sklepie. Skórki innych graczy widać (przełącznik w ustawieniach).
    - **Emotki w duecie** (koło pod **H** → strona „W duecie”): „Piątka” za darmo, „Przytulas” i „Taniec we dwoje” z Hammer+ albo ze Sklepu – emotkę musi mieć tylko zapraszający. Spójrz na gracza do 5 bloków i wybierz emotkę; on dostaje kartę „… zaprasza – naciśnij **U**” (15 s, do 3,5 bloku). Obie postacie grają w tej samej chwili, twarzą w twarz, z efektami. Rysowane tylko u graczy Hammer Client – prawdziwe postacie stoją w miejscu i nic nie idzie na serwer Minecrafta.
    - **Reakcje** (**Z**): koło 8 reakcji (gg, serce, śmiech, kciuk, wow, smutek, ogień, młotek – własne ikony) – reakcja na ~3 s nad głową, rysowana jak plakietka z nickiem (nie przez ściany). Moduł „Reakcje” można wyłączyć, osobno reakcje innych graczy.
    - **Niebo – pełne ustawienia** (zakładka „Świat” → Niebo): 28 nieb, wszystkie za darmo dla każdego, a do tego paleta kolorów (gotowe albo własne dwa kolory), siła palety, jasność, nasycenie, osobno gwiazdy, migotanie, chmury i mgławice, zorza, spadające gwiazdy i komety, poświata horyzontu, blask i prędkość ruchu, wielki obiekt na niebie (planeta z pierścieniami, księżyc, czarna dziura, gazowy olbrzym, błękitna planeta, galaktyka, kometa – z Hammer+) z rozmiarem, miejscem i własną paletą, barwa świata (mgła i dalekie tereny w kolorach nieba), drobinki w powietrzu i Jakość (Niska – Ultra). Każda zmiana działa od razu, „Przywróć domyślne” wraca do początku. Przy presecie launchera „Słaby komputer” i „Maks. FPS” Jakość sama spada na Niską.
    - **Mokry świat** (domyślnie wyłączony): w deszczu ziemia wokół Ciebie ciemnieje i błyszczy niebem, na płaskich blokach stoją kałuże w kolorach nieba, a krople robią na nich kręgi; wysycha po ok. 2,5 min, nie tam, gdzie pada śnieg. Tylko na Twoim ekranie.
  - **Wygląd**: własny celownik (z Hammer+ także **rysowany piksel po pikselu**, z kodem do udostępnienia), **obramowanie bloku** (kolor, od 1.21.11 grubość, tęcza z Hammer+), **kolor uderzenia** (na jaki kolor miga trafiony mob czy gracz), **hitboxy** (ładniejsze niż F3+B: osobny kolor dla graczy, potworów, zwierząt, przedmiotów i reszty, tylko te rodzaje, które chcesz, podświetlone to, w co celujesz, cała ramka albo same rogi, linia wzroku i wysokość oczu; jak w grze – nie przez ściany, nie u niewidzialnych, a serwer z ograniczonym debugowaniem je wyłącza), **rozmiar rąk** (mniejsze/większe, wyżej/niżej, druga ręka niżej), **mniej cząsteczek** (ilość oraz osobno wybuchy, iskry przy ciosach, okruchy bloków, deszcz), **podgląd przedmiotów** (najedź na shulkera – widać jego miejsca z przedmiotami w kolorze skrzynki; najedź na mapę – widać jej obrazek), znaczek Hammer i ping w liczbach na liście graczy (Tab), mniej zasłaniania (niższy ogień, bez nakładki dyni, bez winiety), fullbright, własna pora dnia, bezchmurne niebo, bez trzęsienia kamery, stały FOV, **mniej FPS w tle** (gdy okno gry nie jest aktywne, gra rysuje najwyżej tyle klatek, ile ustawisz – komputer się nie grzeje, a muzyka czy Discord obok chodzą płynniej).
- Teksty po polsku i angielsku (jak język gry).

Tylko wygląd i ułatwienia – nic, co daje nieuczciwą przewagę (żadnego X-raya, reacha, aimbota). Freelook jest domyślnie wyłączony, bo część serwerów PvP go zabrania.

## Hammer+

Dodatki dla osób z aktywnym Hammer+ (kod wpisuje się w Hammer Launcherze, który przekazuje to modowi). Wyłącznie wygląd:

- **odznaka HAMMER+** w menu głównym, panelu modułów i przy logo na HUD,
- **style HUD**: Świecące szkło, Neon, Kontur (wygląd ze „Stylu szkła” jest dla wszystkich),
- **tła menu**: Noc, Zorza, Lawa, Złoto oraz **własny obraz** (wybierany w launcherze),
- **celownik**: trzy dodatkowe kształty (strzałka, litera T, romb) i animacje (pulsowanie, oddech, dynamiczny),
- **peleryny Hammer** – widzi je każdy, kto gra na Hammer Client (Hammer i Żar są za darmo, pozostałe z Hammer+),
- **ruchome peleryny**: Płomień, Iskry i Fale (16 klatek, 10 na sekundę; na elytrze też się ruszają),
- **dodatki na postać**: skrzydła (Anielskie, Smocze), aureola i czapka (Korona, Cylinder, Czapka Mikołaja) – wybierane w launcherze obok peleryn, widzą je inni gracze Hammer Client. Skrzydła machają (w powietrzu szybciej i szerzej), aureola unosi się nad głową (nad czapką też), wszystko idzie za modelem (skradanie, patrzenie w górę i w dół, podgląd w ekwipunku). Nie są rysowane u niewidzialnych graczy ani w pierwszej osobie; czapka znika pod hełmem, skrzydła pod elytrą,
- **własna peleryna** (Hammer+) – obrazek z launchera (`config/hammerclient/cape.png`), widzi ją tylko gracz,
- **młotek z plusem** przed nickiem na liście graczy (zamiast zwykłego młotka).

Opcje Hammer+ są w panelu oznaczone plusem. Bez Hammer+ są widoczne, ale zablokowane (kłódka) i działają jak ustawienie domyślne; wybór zostaje zapamiętany na później.

Peleryny innych graczy: mod pyta serwer sklepu o graczy, których właśnie widzisz (wysyła tylko ich identyfikatory kont, paczkami, w tle). Można to wyłączyć w panelu: Ustawienia → „Pokazuj peleryny Hammer innych graczy” (i osobno „Pokazuj dodatki innych graczy”). Odpowiedź `GET …/capes?uuids=` ma pole `capes` (to, co czytają starsze wersje moda – zamiast ruchomej peleryny jej nieruchomy odpowiednik) i – gdy ktoś ma ruchomą pelerynę albo dodatki – `looks: { "<uuid>": { cape, wings, halo, hat } }`.

Jak zbudowane są dodatki: `tools/gen_cosmetics.py` (Python + Pillow) rysuje tekstury i zapisuje `assets/hammerclient/cosmetics.json` – kilka pudełek na głowie albo tułowiu na każdy dodatek, w układzie modeli Minecrafta (ściany pudełka z rozłożonego obszaru tekstury), z animacją części (`flapL`, `flapR`, `bob`). `core/Cosmetics.java` zamienia je raz na gotowe czworokąty, a warstwa gracza (`fabric/CosmeticsLayer.java`, dodawana przez `PlayerLayersMixin`) co klatkę tylko je przesuwa za kośćmi i wypisuje wierzchołki – w każdej wersji gry przez jej własne API (≤1.21.1 encja, 1.21.2+ stan renderowania, 1.21.9+ `SubmitNodeCollector`). Ruchoma peleryna to pionowy pasek klatek (`textures/capes/<id>.png`, pierwsza na górze) – mod tnie go raz na osobne tekstury i podaje grze klatkę według czasu. Ten sam skrypt daje launcherowi pasek peleryny i płaskie obrazki dodatków do podglądu.

Znaczek na liście graczy działa podobnie: na serwerze (nie w grze jednoosobowej) mod co półtorej minuty zgłasza serwerowi sklepu „to konto gra teraz na Hammer Client” i pyta o konta z listy graczy – wysyła same identyfikatory kont, paczkami, w tle. Serwer trzyma tę informację tylko w pamięci, przez 5 minut, i niczego nie zapisuje. Młotek z plusem dostaje konto, które ma aktywny Hammer+ według serwera sklepu. Moduł **Znaczek Hammer w Tab** (Wygląd) ma dwa przełączniki: „Pokazuj innym, że gram na Hammer Client” i „Znaczek przy moim nicku”; wyłączenie całego modułu wyłącza też te zapytania. Znaczki to dwa znaki własnej czcionki gry (`assets/hammerclient/font/badge.json`): pixel art 8 pikseli wysokości, piksel tekstury na piksel GUI jak litery gry obok, więc są ostre w każdej skali.

Peleryny, dodatki i znaczek **innych graczy** widać tylko na serwerach premium (online-mode). Na serwerach non-premium konta mają lokalne identyfikatory, których serwer Hammer nie zna – tam każdy widzi tylko własną pelerynę i własne dodatki.

Uwaga dla właściciela: kod moda jest publiczny, więc blokady po stronie gracza da się obejść przeróbką moda. Naprawdę chronione jest tylko to, co sprawdza serwer sklepu – czyli peleryna widoczna u innych graczy (i funkcje launchera korzystające z serwera).

## Przedmioty na kod

Właściciel może zrobić przedmiot, który gracz odblokowuje kodem w launcherze (strona Skórka): pelerynę, dodatek albo emotkę. Launcher zapisuje w `config/hammerclient-launcher.json`, co gracz ma z kodów – `"unlocked": { "capes": […], "wings": […], "halo": […], "hat": […], "pet": […], "trail": […], "emotes": […], "skies": […] }` – i te rzeczy działają w grze **bez Hammer+** (darmowe zostają darmowe, Hammer+ dalej odblokowuje wszystko, co odblokowywał). Brak pola albo zepsute pole = nic odblokowanego.

**Smuga bez Hammer+** (od Hammer Client 3.0.1): lista `unlocked.trail` ma id smug, które gracz ma na własność (kupione za młotki w „Sklepie” launchera albo z kodu) – takie jak w `cosmetics.json` (`sparkle`, `flame`, `hearts`, `snow`, `rainbow`). Smuga wybrana w launcherze (`cosmetics.trail`) jest wtedy rysowana także bez aktywnego Hammer+; bez wpisu na liście – tylko z Hammer+. Zmiana w trakcie gry działa w ciągu dwóch sekund, jak reszta wyglądu.

**Niebo na kod** (Hammer Client 3.0.1 – 3.0.4): lista `unlocked.skies` w pliku launchera odblokowywała nieba bez Hammer+. Od 3.0.5 wszystkie nieba są za darmo dla każdego, więc lista jest tylko czytana i nic nie zmienia.

**Peleryna na kod** ma id `item/<klucz>` (klucz: 6–40 małych liter i cyfr; nowy obrazek = nowy klucz). Mod pobiera jej obrazek w tle z `<api>/items/<klucz>.png` – PNG w układzie peleryny 2:1 (od 64×32 do 1024×512), najwyżej 256 KB; wszystko inne (inny rozmiar, za duży plik, nie PNG, błąd, brak odpowiedzi) to „brak peleryny”, a nieudane pobranie jest ponawiane najwcześniej po 5 minutach. Zanim obrazek przyjdzie, gracz po prostu nie ma peleryny Hammer. Mod pamięta najwyżej 128 różnych takich peleryn. Własną bierze z `cape`, innych graczy – z `looks` odpowiedzi `…/capes` (`"cape": "item/<klucz>"`); starsze wersje moda dostają w `capes` zwykłą pelerynę.

## Święta

Na święta menu mogą wyglądać świątecznie. Włącza to launcher: zapisuje w `config/hammerclient-launcher.json` klucz `"season": "christmas"` – tylko wtedy, gdy trwa okres świąteczny i gracz nie wyłączył świątecznego wyglądu w launcherze. Bez tego klucza (albo z inną wartością) wszystko wygląda jak zwykle, więc po świętach wystarczy, że launcher przestanie go zapisywać. Mod nie ma własnego przełącznika.

Co się wtedy zmienia:

- **padający śnieg** w menu głównym i w panelu modułów (w grze też – za panelem) zamiast unoszących się iskier,
- **czapka Mikołaja** na logo – z tych samych wokseli co młotek, naciągnięta na jego górny koniec,
- **„Wesołych Świąt!”** pod nazwą w menu głównym (w angielskiej wersji gry „Merry Christmas!”),
- **zimowa noc** zamiast zwykłego tła (Zachód słońca): ośnieżone wzgórza, świerki, choinka z lampkami, księżyc, gwiazdy i ciepłe światło w oknach chatek. Tło z Hammer+ (Noc, Zorza, Lawa, Złoto, własny obraz) zostaje takie, jakie gracz wybrał – dochodzą tylko śnieg i czapka.

Śnieg to 110 płatków: na starcie zawsze te same (stałe ziarno losowania), przesuwane o czas, który minął, a nie o klatki – pada tak samo przy 30 i przy 300 FPS i nie tworzy niczego nowego w trakcie rysowania. Przy wyłączonych animacjach stoi w miejscu. Grafiki (czapkę w każdym rozmiarze logo i zimowe tło) rysuje `tools/gen_christmas.py`.

## Test FPS

Launcher może uruchomić grę z pomiarem płynności: `-Dhammerclient.benchmark=<sekundy>` (od 5 do 180) i opcjonalnie `-Dhammerclient.benchmark.quit=true`. Mod czeka kilka sekund na wczytanie świata, mierzy każdą klatkę (w grze jednoosobowej powoli obraca kamerę), zapisuje wynik w `config/hammerclient/benchmark.json` i – jeśli tak ustawiono – zamyka grę:

```json
{"version":"2.2.0","mc":"1.21.4","seconds":20.0,"frames":4812,"avg":240.6,"low1":121.3,"min":88.0,"max":412.5,"finishedAt":1790000000000}
```

## Jak to jest zbudowane

```
common/              kod wspólny dla wszystkich wersji gry – bez żadnej klasy Minecrafta:
                     własny interfejs (Draw, Ui), ekrany, moduły, ustawienia, teksty, grafiki
versions/src/main/   warstwa gry: Platform i Game dla Minecrafta, rysowanie, ekran-most, mixiny
versions/targets.json  lista wersji: z czym się kompiluje i dla jakich wydań jest dany jar
versions/renames.txt   nazwy, które Mojang zmienił między wersjami
tools/               generatory grafik (logo, czcionka, ikony, peleryny, dodatki, wygląd świąteczny) i plików językowych
```

Warstwa gry jest napisana **raz**. Różnice między wersjami Minecrafta są oznaczone w kodzie:

```java
//#if MC >= 1.21.6
g.pose().pushMatrix();
//#else
g.pose().pushPose();
//#endif
```

Przed kompilacją mały preprocesor (w `build.gradle`) zostawia właściwe linie dla każdej wersji. Dzięki temu poprawka trafia od razu do wszystkich wersji.

Dodanie nowej wersji gry: wpis w `versions/targets.json`, kompilacja, poprawienie miejsc, które kompilator wskaże (nowy warunek `//#if`).

**Wersja testowa** (snapshot, pre-release, release candidate) to zwykły wpis w `targets.json` z jej nazwą od Mojanga, np. `"minecraft": "26.4-rc-1"`, `"supports": ["26.4-rc-1"]`, zakres `">=26.4- <26.5-"` (myślnik na końcu obejmuje też wersje testowe). W warunkach `//#if` liczy się jak wydanie, do którego prowadzi: `26.4-rc-1` = `26.4`, więc piszemy `//#if MC >= 26.4`. Jar jest tylko dla tej jednej wersji testowej – launcher daje go wyłącznie instancjom z dokładnie tą wersją gry. Gdy Mojang wyda wersję, wpis zmienia się na wydanie z Fabric API dla wydania (warunki `//#if` zostają) – tak było z 26.4: `26.4-rc-1` → `26.4` z Fabric API `0.169.2+26.4`, bez zmian w kodzie.

26.4 zmieniło więcej niż nazwy: tekstury z obrazów robi się przez `TextureResources` + `ExternalTextureProvider` (nie ma już `DynamicTexture`), ekrany i HUD dostają przy rysowaniu tylko `GuiGraphicsExtractor` (bez myszy i `DeltaTracker`), a `MouseHandler` nie mówi już, czy przycisk myszy jest wciśnięty (śledzi to `MouseMixin`). Na komputerze bez karty graficznej (np. test w GitHub Actions z lavapipe) 26.4 rysuje przez procesorowy Vulkan dopiero z `-Drenderpearl.vulkan.allowcpudevice=true`.

Logo (wokselowy młotek z iskrami) rysuje `tools/gen_logo.py` z `tools/brand/mark.svg`: ikonę moda, logo w kilku rozmiarach (`textures/logo.png` + `logo.json` – klient bierze rozmiar najbliższy prawdziwym pikselom, więc logo nigdy nie jest mocno pomniejszane i rozmyte), młotek w pixel arcie do małych rozmiarów i HUD (`textures/logo_pixel.png`, każdy piksel to całe piksele ekranu) i znaczki listy graczy. Peleryny (`gen_capes.py`, `gen_cosmetics.py`) biorą logo stamtąd.

## Budowanie

Potrzebna Java 25 (Gradle pobierze się sam).

```bash
./gradlew build dist
```

Wynik: `build/dist/` – jeden plik `.jar` na wersję gry i `versions.json` (który jar jest dla których wydań). Ten katalog launcher dołącza do instalatora jako `resources/hammer-client/`.

Tylko wybrane wersje (szybciej podczas pracy):

```bash
HAMMER_TARGETS=1.21.1,26.3 ./gradlew build dist
```

Testy (`./gradlew :common:test`) rysują wszystkie ekrany bez gry do `common/build/preview/*.png`.

W GitHub Actions mod buduje się sam, a każda wspierana wersja gry jest uruchamiana z modem (zadania *Hammer Client w grze*).

## Pliki ustawień w instancji

- `config/hammerclient.json` – wybory gracza (moduły, układ HUD, profile, wygląd).
- `config/hammerclient-launcher.json` – zapisuje go launcher: link do Discorda, sklep, nazwa marki, Hammer+ (`plus.active`, `plus.until`), wybrana peleryna (`cape`: id peleryny Hammer, `custom`, `design` albo peleryna na kod `item/<klucz>`), dodatki (`cosmetics: { wings, halo, hat }`, tylko gdy coś jest założone), przedmioty z kodów (`unlocked`, zob. [Przedmioty na kod](#przedmioty-na-kod)), adres API sklepu (`api`), stronę, na której kupuje się Hammer+ (`plusUrl` – przycisk „Zobacz w sklepie” w ustawieniach Hammer+; bez niego, ze starszego launchera, otwiera się `shopUrl`) i – w święta – `season: "christmas"` (zob. [Święta](#święta)). W pliku zapisanym ponownie dla działającej gry może być też polecenie `options: { id, set: { maxFps, renderDistance, simulationDistance, particles, entityShadows } }` – „Tryb laptopa” przełączony w launcherze w trakcie gry: mod ustawia te opcje gry od razu i zapisuje `options.txt` (każde polecenie raz, i tylko zapisane po starcie tej gry).
- `config/hammerclient/waypoints.json` – waypointy gracza.
- `config/hammerclient/menu.png` – własne tło menu (kopiuje je launcher, Hammer+).
- `config/hammerclient/benchmark.json` – wynik ostatniego testu FPS.
