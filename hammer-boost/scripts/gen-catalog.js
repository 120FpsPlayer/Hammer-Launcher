'use strict';

/**
 * Writes src/catalog/catalog.json: the games the app knows, their servers, tips and the myths. Kept as data on purpose – later the
 * website (/admin) sends the same file and the owner edits it there without a new version of the app (src/main/catalog.js checks what comes).
 *   node scripts/gen-catalog.js
 *
 * Servers: `icmp` = asked with a ping, `tcp` = how long a connection to port 443 takes, `sdr` = Valve's relay of that city (its address comes from
 * Valve's own public list). `near: true` = not the game's own server but the data centre (AWS) of that city, where most games keep theirs – the
 * app says so. Epic's names stand in Epic's own help („Fortnite latency and ping troubleshooting”).
 */

const fs = require('node:fs');
const path = require('node:path');

const aws = (id, name, region) => ({ id, name, how: 'tcp', host: `dynamodb.${region}.amazonaws.com`, near: true });
const FRA = aws('fra', 'Frankfurt', 'eu-central-1');
const PAR = aws('par', 'Paryż', 'eu-west-3');
const LON = aws('lon', 'Londyn', 'eu-west-2');
const STO = aws('sto', 'Sztokholm', 'eu-north-1');
const DUB = aws('dub', 'Dublin', 'eu-west-1');
const MAD = aws('mad', 'Hiszpania', 'eu-south-2');
const VIR = aws('vir', 'USA Wschód', 'us-east-1');
const EU = [FRA, PAR, LON, STO, VIR];
const WAW = { id: 'waw', name: 'Warszawa', how: 'tcp', host: 'storage.europe-central2.rep.googleapis.com', near: true };
const azure = (id, name, region) => ({ id, name, how: 'tcp', host: `${region}.api.cognitive.microsoft.com`, near: true }); // (Siege's own „data center hint” names these regions)
const epic = (id, name, host) => ({ id, name, how: 'icmp', host: `ping-${host}.ds.on.epicgames.com` });
const sdr = (id, name) => ({ id, name, how: 'sdr', pop: id });
const VALVE = [sdr('waw', 'Warszawa'), sdr('fra', 'Frankfurt'), sdr('vie', 'Wiedeń'), sdr('sto', 'Sztokholm'), sdr('ams', 'Amsterdam'), sdr('par', 'Paryż'), sdr('mad', 'Madryt')];

const LOW = 'Cienie, efekty i odbicia na „Niskie”. To one zjadają najwięcej FPS, a w meczu i tak przeszkadzają.';
const REFLEX = 'NVIDIA Reflex na „Włączone + wzmocnienie”, a na AMD Anti-Lag. Skraca drogę od kliknięcia do strzału.';
const CAP = 'Ustaw limit FPS trochę poniżej tego, co karta trzyma cały czas. Równe 160 czuć lepiej niż skaczące 120–240.';
const FULL = 'Graj na pełnym ekranie, nie w oknie.';
const EACOK = 'Anti-cheat nie ma nic do tych ustawień: zmieniamy tylko Windowsa, nigdy samą grę.';

const games = [
  { id: 'fortnite', name: 'Fortnite', color: '#7b5cff', exe: ['FortniteClient-Win64-Shipping.exe'], rel: ['FortniteGame/Binaries/Win64/FortniteClient-Win64-Shipping.exe'], epic: 'Fortnite', kind: 'shooter', net: 'udp',
    servers: [epic('eu', 'Europa', 'eu'), epic('de', 'Frankfurt', 'de'), epic('fr', 'Paryż', 'fr'), epic('gb', 'Londyn', 'gb'), epic('nae', 'USA Wschód', 'nae'), epic('nac', 'USA Środek', 'nac'), epic('naw', 'USA Zachód', 'naw'), epic('me', 'Bliski Wschód', 'me')],
    tips: ['Tryb renderowania „Wydajność” daje najwięcej FPS. Zmienisz go w grze: Ustawienia → Grafika.', 'Region gry ustaw na „Europa”, nie „Automatycznie”.', REFLEX, 'Pierwsze mecze po aktualizacji przycinają, bo gra układa shadery. To mija samo.', EACOK] },
  { id: 'cs2', name: 'Counter-Strike 2', color: '#f2a33a', also: ['Counter-Strike: Global Offensive', 'CSGO'], exe: ['cs2.exe', 'csgo.exe'], rel: ['game/bin/win64/cs2.exe', 'csgo.exe'], steam: '730', kind: 'shooter', net: 'udp', servers: VALVE,
    launch: '-nojoy +fps_max 0', tips: ['W grze: Ustawienia → Gra → „Maks. akceptowalny ping” na 60–80. Wtedy nie wrzuci Cię na daleki serwer.', 'CS2 żyje z procesora i pamięci: włączone XMP / EXPO daje tu więcej niż każdy tweak.', REFLEX, 'Cienie zostaw co najmniej na „Średnie”. Zobaczysz cień przeciwnika, zanim on wyjdzie zza rogu.', FULL] },
  { id: 'valorant', name: 'VALORANT', color: '#ff4655', exe: ['VALORANT-Win64-Shipping.exe'], rel: ['ShooterGame/Binaries/Win64/VALORANT-Win64-Shipping.exe', 'live/ShooterGame/Binaries/Win64/VALORANT-Win64-Shipping.exe'], kind: 'shooter', net: 'udp', servers: [WAW, FRA, PAR, LON, STO, MAD],
    tips: ['Serwer wybierzesz nad przyciskiem „Start”. Zostaw zaznaczone tylko te z najniższym pingiem.', REFLEX, 'Vanguard wymaga TPM i Secure Boot. Nie wyłączaj ich dla FPS, bo gra się nie uruchomi.', 'Jakość materiałów, szczegółów i interfejsu na „Niskie”, rendering wielowątkowy włączony.', FULL] },
  { id: 'lol', name: 'League of Legends', color: '#c8aa6e', exe: ['League of Legends.exe'], rel: ['Game/League of Legends.exe'], kind: 'moba', net: 'udp', servers: [FRA, DUB, PAR],
    tips: ['Ustawienia klienta → „Zamknij klienta podczas gry” na „Zawsze”. Na słabym komputerze to najwięcej wolnego procesora.', CAP, 'Cienie wyłączone, efekty na „Średnie”.'] },
  { id: 'apex', name: 'Apex Legends', color: '#e0402f', exe: ['r5apex_dx12.exe', 'r5apex.exe'], rel: ['r5apex_dx12.exe', 'r5apex.exe'], steam: '1172470', kind: 'shooter', net: 'udp', servers: EU, tips: ['Centrum danych wybierzesz na ekranie startowym gry („Data Center”), zanim klikniesz „Kontynuuj”.', 'Budżet tekstur dopasuj do pamięci karty. Za wysoki to główny powód przycięć.', LOW, REFLEX] },
  { id: 'cod', name: 'Call of Duty: Warzone', color: '#9fb04a', also: ['Call of Duty', 'Call of Duty HQ', 'Call of Duty®'], exe: ['cod.exe', 'cod22-cod.exe', 'cod23-cod.exe', 'cod24-cod.exe', 'cod25-cod.exe'], rel: ['cod.exe'], battlenet: 'AUKS', steam: '1938090', kind: 'shooter', net: 'udp', servers: EU, tips: ['Po każdej aktualizacji poczekaj w menu, aż shadery zrobią się do 100%.', 'Strumieniowanie tekstur na żądanie wyłącz: pobiera pliki w trakcie meczu i psuje ping.', LOW, REFLEX] },
  { id: 'overwatch', name: 'Overwatch 2', color: '#fa9c1e', also: ['Overwatch'], exe: ['Overwatch.exe'], rel: ['_retail_/Overwatch.exe', 'Overwatch.exe'], steam: '2357570', uninstall: 'Overwatch', battlenet: 'Pro', kind: 'shooter', net: 'udp', servers: EU, tips: ['Skala renderowania na 100%, nie „Automatycznie”.', LOW, REFLEX, FULL] },
  { id: 'rocketleague', name: 'Rocket League', color: '#2f8dff', exe: ['RocketLeague.exe'], rel: ['Binaries/Win64/RocketLeague.exe'], steam: '252950', epic: 'Sugar', kind: 'sport', net: 'udp', servers: EU, tips: ['Region tylko „Europe”.', 'Bufor klienta ustaw na „STS”, a ilość danych na „High”.', 'Pogoda, promienie i efekty przezroczystości wyłączone.'] },
  { id: 'r6', name: 'Rainbow Six Siege', color: '#d8d8d8', also: ["Tom Clancy's Rainbow Six Siege", "Tom Clancy's Rainbow Six® Siege", "Tom Clancy's Rainbow Six® Siege X"], exe: ['RainbowSix.exe', 'RainbowSix_DX11.exe', 'RainbowSix_Vulkan.exe'], rel: ['RainbowSix.exe'], steam: '359550', uninstall: 'Uplay Install 635', shop: 'ubisoft', start: { url: 'uplay://launch/635/0' }, kind: 'shooter', net: 'udp', servers: [azure('weu', 'Holandia', 'westeurope'), azure('neu', 'Irlandia', 'northeurope'), azure('uks', 'Anglia', 'uksouth'), azure('eus', 'USA Wschód', 'eastus')], tips: [LOW, REFLEX, 'Centrum danych zostaw na „ping based”, chyba że gra uparcie wybiera daleki.'] },
  { id: 'pubg', name: 'PUBG: Battlegrounds', color: '#f0b429', also: ['PUBG: BATTLEGROUNDS'], exe: ['TslGame.exe'], rel: ['TslGame/Binaries/Win64/TslGame.exe'], steam: '578080', kind: 'shooter', net: 'udp', servers: EU, tips: ['Roślinność i cienie na „Bardzo niskie”, zasięg widzenia na „Średni”.', CAP] },
  { id: 'rust', name: 'Rust', color: '#cd412b', exe: ['RustClient.exe'], rel: ['RustClient.exe'], steam: '252490', kind: 'survival', net: 'udp', servers: EU, tips: ['Rust ładuje cały świat do pamięci. Poniżej 16 GB RAM zamknij przeglądarkę przed grą.', 'Na liście serwerów sortuj po pingu. Swój serwer dodasz tu przyciskiem „Dodaj adres”.', 'Trzymaj grę na SSD.'] },
  { id: 'gta5', name: 'GTA V / GTA Online', color: '#6fbf4a', also: ['Grand Theft Auto V', 'Grand Theft Auto V Legacy', 'Grand Theft Auto V Enhanced'], exe: ['GTA5.exe', 'GTA5_Enhanced.exe'], rel: ['GTA5_Enhanced.exe', 'GTA5.exe'], steam: '271590', epic: '9d2d0eb64d5c44529cece33fe2a46482', kind: 'open', net: 'udp', servers: EU, tips: ['MSAA wyłącz całkiem. To najdroższe ustawienie w tej grze.', 'Trawa na „Normalna”, a nie „Ultra”.', 'Bardzo wysokie FPS (ponad 180) powodują w starej wersji przycięcia: ustaw limit 160.'] },
  { id: 'roblox', name: 'Roblox', color: '#ff5a4d', exe: ['RobloxPlayerBeta.exe'], kind: 'open', net: 'udp', servers: EU, tips: ['W grze: Menu → Ustawienia → „Maximum Frame Rate” ustaw na częstotliwość monitora.', 'Jakość grafiki ręcznie na 3–5 zamiast „Automatic”.'] },
  { id: 'minecraft', name: 'Minecraft', color: '#ff9a2e', exe: ['javaw.exe', 'java.exe'], kind: 'open', net: 'tcp', hammer: true, servers: [{ id: 'hypixel', name: 'Hypixel', how: 'mc', host: 'mc.hypixel.net' }, FRA], tips: ['Najwięcej FPS da Ci Hammer Launcher: „Więcej FPS” → „Zoptymalizuj wszystko”.', 'Swój serwer dodasz przyciskiem „Dodaj adres”.', 'Zasięg renderowania 8–12 wystarcza na każdym serwerze.'] },
  { id: 'rivals', name: 'Marvel Rivals', color: '#f7d038', exe: ['Marvel-Win64-Shipping.exe'], rel: ['MarvelGame/Marvel/Binaries/Win64/Marvel-Win64-Shipping.exe'], steam: '2767030', kind: 'shooter', net: 'udp', servers: EU, tips: ['Globalne oświetlenie na „SSGI – niska jakość”, a nie Lumen. Różnica bywa dwukrotna.', LOW, 'DLSS / FSR na „Jakość”.', REFLEX] },
  { id: 'thefinals', name: 'THE FINALS', color: '#ff2f55', exe: ['Discovery.exe'], rel: ['Discovery/Binaries/Win64/Discovery.exe'], steam: '2073850', kind: 'shooter', net: 'udp', servers: EU, tips: ['Globalne oświetlenie na „Statyczne”.', LOW, REFLEX] },
  { id: 'bf6', name: 'Battlefield 6', color: '#e8622c', also: ['Battlefield™ 6'], exe: ['bf6.exe'], rel: ['bf6.exe'], steam: '2807960', kind: 'shooter', net: 'udp', servers: EU, tips: [LOW, REFLEX, 'Gra wymaga Secure Boot. Nie wyłączaj go.', CAP] },
  { id: 'arc', name: 'ARC Raiders', color: '#4fc3d9', exe: ['PioneerGame.exe'], steam: '1808500', kind: 'shooter', net: 'udp', servers: EU, tips: ['Globalne oświetlenie na „Statyczne” daje największy skok FPS.', LOW, REFLEX] },
  { id: 'eafc', name: 'EA SPORTS FC', color: '#3ddc84', also: ['EA SPORTS FC™ 26', 'EA SPORTS FC™ 25', 'EA SPORTS FC 26', 'EA SPORTS FC 25'], exe: ['FC26.exe', 'FC25.exe'], rel: ['FC26.exe', 'FC25.exe'], steam: '3405690', kind: 'sport', net: 'udp', servers: EU, tips: ['Limit FPS ustaw na 60 lub 120. Pośrednie wartości powodują ociężałe zagrania.', 'Detale kibiców i włosy na „Niskie”.', 'W Ultimate Team ping mierzy gra: jeśli skacze, sprawdź „Gdzie jest lag?”.'] },
  { id: 'dota2', name: 'Dota 2', color: '#c23c2a', exe: ['dota2.exe'], rel: ['game/bin/win64/dota2.exe'], steam: '570', kind: 'moba', net: 'udp', servers: VALVE, tips: ['Region meczu: tylko „Europe West” i „Europe East”.', CAP] },
  { id: 'dbd', name: 'Dead by Daylight', color: '#a3242b', exe: ['DeadByDaylight-Win64-Shipping.exe', 'DeadByDaylight-EGS-Shipping.exe'], rel: ['DeadByDaylight/Binaries/Win64/DeadByDaylight-Win64-Shipping.exe'], steam: '381210', kind: 'horror', net: 'udp', servers: EU, tips: ['Rozdzielczość skalowana 100%, jakość „Niska”: przeciwnika widać tak samo.', 'Pole „Limit FPS” ustaw na 120.'] },
  { id: 'tarkov', name: 'Escape from Tarkov', color: '#b8b08d', exe: ['EscapeFromTarkov.exe'], rel: ['EscapeFromTarkov.exe'], uninstall: 'EscapeFromTarkov', kind: 'shooter', net: 'udp', servers: EU, tips: ['W launcherze gry zaznacz tylko serwery z pingiem poniżej 60.', 'Automatyczny czyściciel RAM włączony tylko przy 16 GB pamięci.', 'Cienie na „Niskie”, zasięg LOD na 2–2,5.'] },
  { id: 'warthunder', name: 'War Thunder', color: '#c9912f', exe: ['aces.exe'], rel: ['win64/aces.exe'], steam: '236390', kind: 'war', net: 'udp', servers: EU, tips: ['Klaster „EU”, bez „Auto”.', LOW] },
  { id: 'wot', name: 'World of Tanks', color: '#c5672b', exe: ['WorldOfTanks.exe'], rel: ['win64/WorldOfTanks.exe'], steam: '1407200', kind: 'war', net: 'udp', servers: EU, tips: ['Serwer z najniższym pingiem wybierzesz na ekranie logowania.', LOW] },
  { id: 'helldivers2', name: 'HELLDIVERS™ 2', color: '#ffe710', exe: ['helldivers2.exe'], rel: ['bin/helldivers2.exe'], steam: '553850', kind: 'shooter', net: 'udp', servers: EU, tips: ['Gra mocno obciąża procesor: zamknij przeglądarkę i nagrywanie.', 'Mgła i cienie na „Niskie”.'] },
  { id: 'cyberpunk', name: 'Cyberpunk 2077', color: '#fcee0a', exe: ['Cyberpunk2077.exe'], rel: ['bin/x64/Cyberpunk2077.exe'], steam: '1091500', epic: 'Ginger', kind: 'heavy', net: 'none', servers: [], tips: ['Path tracing i ray tracing wyłączone to dwa razy więcej FPS.', 'Jakość odbić w przestrzeni ekranu na „Niska”: największy zysk po ray tracingu.', 'DLSS / FSR na „Zrównoważony”, a z RTX 40/50 dodatkowo generowanie klatek (potrzebny HAGS).'] },
  { id: 'rdr2', name: 'Red Dead Redemption 2', color: '#c1121f', exe: ['RDR2.exe'], rel: ['RDR2.exe'], steam: '1174180', epic: 'Heather', kind: 'heavy', net: 'udp', servers: EU, tips: ['Jakość wody i MSAA na minimum.', 'Oświetlenie globalne na „Wysokie”, nie „Ultra”.'] },
  { id: 'eldenring', name: 'ELDEN RING', color: '#d3a84c', exe: ['eldenring.exe'], rel: ['Game/eldenring.exe'], steam: '1245620', kind: 'heavy', net: 'udp', servers: [], tips: ['Gra ma stały limit 60 FPS. Celem jest równe 60, nie więcej.', 'Trawa i cienie na „Średnie”, ray tracing wyłączony.'] },
];

const myths = [
  { id: 'ram', title: 'Czyściciele pamięci RAM', text: 'Wolny RAM niczego nie przyspiesza. „Czyszczenie” wyrzuca dane, które Windows zaraz wczytuje od nowa, i to w trakcie gry. Pomaga tylko zamknięcie programów.' },
  { id: 'defender', title: 'Wyłączanie Defendera', text: 'Tryb gry i tak odkłada skanowanie. Bez ochrony najłatwiej stracić konto z grami, a FPS się nie zmieni.' },
  { id: 'dns', title: '„Gamingowy DNS obniża ping”', text: 'DNS to książka telefoniczna. Pyta się ją raz, przed połączeniem. Szybszy DNS szybciej otwiera strony, ale pingu w meczu nie zmieni.' },
  { id: 'priosep', title: 'Win32PrioritySeparation = 26', text: 'Na zwykłym Windowsie to dokładnie to samo, co ustawienie domyślne.' },
  { id: 'mmcss', title: '„GPU Priority 8” i SystemResponsiveness 0', text: 'Microsoft sam pisze, że „GPU Priority” nie jest używane, a zero działa tak jak domyślne 20. To najczęściej kopiowany tweak, który nic nie robi.' },
  { id: 'msi', title: 'Tryb MSI i przypinanie przerwań', text: 'Windows od lat sam włącza MSI tam, gdzie się da. Nikt nie pokazał pomiaru z zyskiem, za to źle ustawione potrafi zatrzymać start komputera.' },
  { id: 'nvinspector', title: 'NVIDIA Profile Inspector i tajne opcje', text: 'Zmierzone różnice to około 2 FPS, a „maksymalna wydajność” dla wszystkiego grzeje kartę także na pulpicie. THE FINALS zakazuje używania tego programu.' },
  { id: 'sysmain', title: 'Wyłączanie SysMain i indeksowania', text: 'LTT Labs sprawdziło skrypty wyłączające dziesiątki usług: najwyżej 2 FPS w jedną albo drugą stronę. Programy za to otwierają się wolniej.' },
  { id: 'memcomp', title: 'Wyłączanie kompresji pamięci', text: 'W teście na laptopie dane 35 razy częściej lądowały potem na dysku. Gra wtedy przycina, zamiast przyspieszyć.' },
  { id: 'timer', title: 'Timer 0,5 ms i bcdedit', text: 'Gry same proszą Windowsa o szybki zegar, a od 2020 roku robią to tylko dla siebie. Grzebanie w bcdedit potrafi za to pogorszyć działanie.' },
  { id: 'debloat', title: 'Skrypty „debloat” z internetu', text: 'Usuwają na ślepo dziesiątki części Windowsa. Potem nie działa Sklep, Xbox albo aktualizacje, a cofnąć się tego nie da.' },
  { id: 'vpn', title: 'VPN na niższy ping', text: 'VPN wydłuża drogę. Pomaga tylko wtedy, gdy dostawca źle kieruje ruch. Sprawdzisz to w „Gdzie jest lag?”.' },
  { id: 'regclean', title: 'Czyszczenie rejestru', text: 'Tysiąc zbędnych wpisów nie zwalnia komputera nawet o milisekundę. Za to jeden usunięty za dużo potrafi zepsuć program.' },
];

const file = path.join(__dirname, '..', 'src', 'catalog', 'catalog.json');
fs.writeFileSync(file, `${JSON.stringify({ version: 1, games, myths, hiddenTweaks: [], texts: {} }, null, 1)}\n`);
console.log(`${games.length} gier, ${myths.length} mitów → ${path.relative(process.cwd(), file)}`);
