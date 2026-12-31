'use strict';

/**
 * Every setting of Windows the app can change – what exactly it writes, for whom it makes sense and how much it honestly gives.
 *
 * The rules of this list:
 *   - only settings that Microsoft or the maker of the hardware knows; nothing in a game's memory, no drivers, nothing an anti-cheat minds;
 *   - each one can be taken back exactly (engine.js writes down what was there, also „nothing was there”);
 *   - Defender, updates, the firewall and the protection of memory are never switched off;
 *   - `gain` is said as it is: 'big' | 'mid' | 'small' | 'depends' – and what gives nothing stands in catalog/catalog.json → „myths”.
 *
 * An operation (`ops`):
 *   { k:'reg', key, name, type, data, good:[…] }  one value; `good` = other values that are just as well (null = there is none)
 *   { k:'pair', key, name, field, data }          one „field=value;” inside a text (DirectX' settings)
 *   { k:'nic' | 'qos' | 'live', … }               done by src/ps/*.ps1 (handlers in ops.js)
 * scope 'machine' needs administrator rights (one question of Windows for a whole batch), 'user' does not.
 * level 'base' belongs to BOOST, 'more' is offered beside it, 'adv' only for who knows why.
 * fits(f) → true or the reason why it is not for this computer · advised(f) → a part of BOOST here?   (f = facts, see facts.js)
 */

const dword = (key, name, data, good = []) => ({ k: 'reg', key, name, type: 'REG_DWORD', data: String(data), good });
const text = (key, name, data, good = []) => ({ k: 'reg', key, name, type: 'REG_SZ', data: String(data), good });

const GAMEBAR = 'HKCU\\Software\\Microsoft\\GameBar';
const DVR = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR';
const CONFIG = 'HKCU\\System\\GameConfigStore';
const GPUPREF = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const CDM = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager';
const MM = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile';
const ACCESS = 'HKCU\\Control Panel\\Accessibility';
const GUID = /^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/i;

const WIN11 = 22000;
const weak = (f) => Boolean(f && ((f.ramGb && f.ramGb <= 8.5) || f.onlyIntegrated));

const TWEAKS = [
  /* ── FPS ── */
  {
    id: 'gamemode', cat: 'fps', level: 'base', scope: 'user', gain: 'mid', restart: 'none',
    title: 'Tryb gry Windowsa',
    what: 'Gra dostaje procesor i kartę przed resztą programów, a Windows nie instaluje w tym czasie aktualizacji.',
    ops: () => [dword(GAMEBAR, 'AutoGameModeEnabled', 1, [null]), dword(GAMEBAR, 'AllowAutoGameMode', 1, [null])],
  },
  {
    id: 'gamedvr', cat: 'fps', level: 'base', scope: 'user', gain: 'mid', restart: 'none',
    title: 'Bez nagrywania w tle',
    what: 'Wyłącza ciągłe nagrywanie rozgrywki przez Xbox Game Bar. Na słabszym komputerze to kilka klatek więcej i mniej przycięć.',
    note: 'Klipy z Win + Alt + G przestaną działać. Medal, ShadowPlay i klipy Hammera działają dalej.',
    ops: () => [dword(CONFIG, 'GameDVR_Enabled', 0), dword(DVR, 'AppCaptureEnabled', 0)],
  },
  {
    id: 'gpupref', cat: 'fps', level: 'base', scope: 'user', gain: (f) => (f.laptop ? 'big' : 'small'), restart: 'none',
    title: 'Gry na mocnej karcie',
    what: 'Każda znaleziona gra dostaje w Windowsie „Wysoka wydajność”, więc laptop nie odpali jej na słabej karcie w procesorze.',
    fits: (f) => (f.gpus?.length > 1 ? (f.gameExes?.length ? true : 'Najpierw dodaj jakąś grę.') : 'Masz jedną kartę graficzną, więc nie ma czego wybierać.'),
    ops: (f) => (f.gameExes ?? []).map((exe) => ({ k: 'pair', key: GPUPREF, name: exe, field: 'GpuPreference', data: '2' })),
  },
  {
    id: 'windowed', cat: 'fps', level: 'base', scope: 'user', gain: 'mid', restart: 'none',
    title: 'Szybsze gry w oknie bez ramki',
    what: 'Gry DirectX 10 i 11 w oknie lub bez ramki rysują się tak szybko jak na pełnym ekranie, z mniejszym opóźnieniem.',
    fits: (f) => (f.build >= WIN11 ? true : 'To ustawienie ma tylko Windows 11.'),
    ops: () => [{ k: 'pair', key: GPUPREF, name: 'DirectXUserGlobalSettings', field: 'SwapEffectUpgradeEnable', data: '1' }],
  },
  {
    id: 'hags', cat: 'fps', level: 'more', scope: 'machine', gain: 'depends', restart: 'pc',
    title: 'Planowanie GPU na karcie (HAGS)',
    what: 'Karta sama układa kolejkę klatek. Bez tego nie działa DLSS Frame Generation; w innych grach różnica bywa żadna.',
    note: 'Gdyby po włączeniu jakaś gra zaczęła przycinać, cofnij to jednym kliknięciem.',
    fits: (f) => (f.build < 19041 ? 'Potrzebny jest nowszy Windows.' : f.hagsCard ? true : 'Twoja karta tego nie obsługuje albo nic na tym nie zyska.'),
    advised: (f) => Boolean(f.frameGenCard),
    ops: () => [dword('HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', 'HwSchMode', 2)],
  },
  {
    id: 'visuals', cat: 'fps', level: 'more', scope: 'user', gain: 'small', restart: 'none',
    title: 'Lżejszy wygląd Windowsa',
    what: 'Bez przezroczystości i animacji okien. Na słabym komputerze pulpit działa żwawiej i zostaje więcej dla gry.',
    advised: weak,
    ops: () => [
      dword('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', 0),
      text('HKCU\\Control Panel\\Desktop\\WindowMetrics', 'MinAnimate', 0),
      { k: 'live', what: 'anim', on: false },
    ],
  },
  {
    id: 'edge', cat: 'fps', level: 'more', scope: 'machine', gain: 'small', restart: 'none',
    title: 'Edge nie siedzi w tle',
    what: 'Przeglądarka Edge nie uruchamia się razem z Windowsem i nie zostaje w pamięci po zamknięciu.',
    note: 'Edge pokaże w ustawieniach „Zarządzane przez organizację” – to przez ten wpis i nic złego.',
    advised: weak,
    ops: () => [dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge', 'StartupBoostEnabled', 0), dword('HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge', 'BackgroundModeEnabled', 0)],
  },
  {
    id: 'ads', cat: 'fps', level: 'base', scope: 'user', gain: 'small', restart: 'none',
    title: 'Bez reklam i dogrywanych aplikacji',
    what: 'Windows nie dociąga po cichu gier i aplikacji ze Sklepu i nie wyskakuje z podpowiedziami w środku meczu.',
    ops: () => ['SilentInstalledAppsEnabled', 'SystemPaneSuggestionsEnabled', 'SoftLandingEnabled', 'SubscribedContent-338388Enabled', 'SubscribedContent-338389Enabled', 'SubscribedContent-310093Enabled'].map((n) => dword(CDM, n, 0)),
  },
  {
    id: 'mmcss', cat: 'fps', level: 'adv', scope: 'machine', gain: 'depends', restart: 'pc',
    title: 'Więcej procesora dla gier (MMCSS)',
    what: 'Windows zostawia programom w tle 10% procesora zamiast 20%, kiedy gra odtwarza dźwięk i obraz.',
    note: 'Znany tweak z internetu. Na mocnym procesorze najczęściej nie widać różnicy.',
    ops: () => [
      dword(MM, 'SystemResponsiveness', 10),
      dword(`${MM}\\Tasks\\Games`, 'GPU Priority', 8),
      dword(`${MM}\\Tasks\\Games`, 'Priority', 6),
      text(`${MM}\\Tasks\\Games`, 'Scheduling Category', 'High'),
    ],
  },
  /* ── mouse and keyboard ── */
  {
    id: 'mouse', cat: 'input', level: 'base', scope: 'user', gain: 'mid', restart: 'none',
    title: 'Mysz bez przyspieszenia',
    what: 'Ten sam ruch ręki to zawsze ten sam ruch celownika. Aim robi się powtarzalny.',
    note: 'Kursor na pulpicie może się przez chwilę wydawać inny – to normalne.',
    ops: () => [
      text('HKCU\\Control Panel\\Mouse', 'MouseSpeed', 0), text('HKCU\\Control Panel\\Mouse', 'MouseThreshold1', 0), text('HKCU\\Control Panel\\Mouse', 'MouseThreshold2', 0),
      { k: 'live', what: 'mouse' },
    ],
  },
  {
    id: 'sticky', cat: 'input', level: 'base', scope: 'user', gain: 'small', restart: 'none',
    title: 'Bez okna „Klawisze trwałe”',
    what: 'Pięć szybkich Shiftów nie wyrzuci Cię z gry na pulpit.',
    ops: () => [
      text(`${ACCESS}\\StickyKeys`, 'Flags', 506, ['58', '26']), text(`${ACCESS}\\ToggleKeys`, 'Flags', 58), text(`${ACCESS}\\Keyboard Response`, 'Flags', 122),
      { k: 'live', what: 'keys' },
    ],
  },
  /* ── internet ── */
  {
    id: 'p2p', cat: 'net', level: 'base', scope: 'machine', gain: 'mid', restart: 'none',
    title: 'Windows nie wysyła aktualizacji innym',
    what: 'Twój komputer nie rozsyła aktualizacji obcym przez Twoje łącze. Mniej skoków pingu, gdy upload jest mały.',
    ops: () => [dword('HKU\\S-1-5-20\\Software\\Microsoft\\Windows\\CurrentVersion\\DeliveryOptimization\\Settings', 'DownloadMode', 0)],
  },
  {
    id: 'nicpower', cat: 'net', level: 'base', scope: 'machine', gain: 'mid', restart: 'none',
    title: 'Karta sieciowa nie zasypia',
    what: 'Wyłącza oszczędzanie energii karty sieciowej (Energy Efficient Ethernet i podobne), które budzi ją z opóźnieniem.',
    flag: 'internet mrugnie',
    note: 'Internet zniknie na kilka sekund, bo karta musi się uruchomić od nowa. Nie rób tego w trakcie meczu.',
    fits: (f) => (f.nic?.saving?.length ? true : f.nic?.savingOff ? true : 'Sterownik Twojej karty nie ma takich ustawień.'),
    ops: (f) => [{ k: 'nic', guid: f.nic?.guid ?? '' }],
  },
  {
    id: 'qos', cat: 'net', level: 'more', scope: 'machine', gain: 'depends', restart: 'none',
    title: 'Pakiety gier przed resztą (QoS)',
    what: 'Oznacza pakiety Twoich gier jako pilne. Wi-Fi i routery, które to rozumieją, puszczają je przed filmami i pobieraniem.',
    note: 'Dużo zależy od routera: część z nich ignoruje te oznaczenia.',
    fits: (f) => (f.gameExes?.length ? true : 'Najpierw dodaj jakąś grę.'),
    advised: (f) => f.nic?.kind === 'wifi',
    ops: (f) => [text('HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\QoS', 'Do not use NLA', 1), { k: 'qos', exes: [...new Set((f.gameExes ?? []).map((e) => e.split('\\').pop().toLowerCase()))].filter((e) => EXE.test(e)).slice(0, 60) }],
  },
  {
    id: 'nagle', cat: 'net', level: 'adv', scope: 'machine', gain: 'depends', restart: 'pc',
    title: 'Bez zbierania małych pakietów (Nagle)',
    what: 'Windows od razu potwierdza i wysyła małe pakiety TCP. Pomaga tylko w grach na TCP, np. w części MMO.',
    note: 'Fortnite, CS2 i Valorant używają UDP, więc tam ping się od tego nie zmieni.',
    fits: (f) => (GUID.test(f.nic?.guid ?? '') ? true : 'Nie widzę aktywnego połączenia z internetem.'),
    ops: (f) => {
      const key = `HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\${f.nic?.guid}`;
      return GUID.test(f.nic?.guid ?? '') ? [dword(key, 'TcpAckFrequency', 1), dword(key, 'TCPNoDelay', 1)] : [];
    },
  },
  {
    id: 'throttle', cat: 'net', level: 'adv', scope: 'machine', gain: 'depends', restart: 'pc',
    title: 'Bez limitu pakietów przy muzyce',
    what: 'Windows zwalnia sieć, kiedy gra dźwięk lub film. To zdejmuje ten limit.',
    note: 'Limit czuć dopiero przy bardzo szybkim pobieraniu. Na sam ping w grze zwykle nie ma wpływu.',
    ops: () => [dword(MM, 'NetworkThrottlingIndex', 4294967295)],
  },
];

const EXE = /^[\p{L}\p{N} ._()+&'!-]{1,80}\.exe$/iu;
const byId = new Map(TWEAKS.map((t) => [t.id, t]));

/** true, or why this tweak is not for this computer. */
const fits = (t, facts) => (t.fits ? t.fits(facts) : true);
/** Part of BOOST on this computer? */
const advised = (t, facts) => fits(t, facts) === true && (t.advised ? Boolean(t.advised(facts)) : t.level === 'base');

module.exports = { TWEAKS, byId, fits, advised, weak, GUID, EXE, GPUPREF, WIN11 };
