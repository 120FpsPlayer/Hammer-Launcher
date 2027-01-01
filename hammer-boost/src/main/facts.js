'use strict';

/**
 * The computer in the app's own words (from src/ps/probe.ps1), and the judge: what on THIS computer really holds the games back. Pure – the
 * tests give it computers. A finding: { id, level: 'big' | 'mid' | 'info' | 'good', icon, title, text, fix?: { label, do, … }, steps?: [] }.
 */

const PROOF = require('../catalog/proof');
const INTEGRATED = /Intel.*(U?HD|Iris|Graphics(?!.*Arc\s*[AB]\d)|Arc\(TM\) Graphics)|Radeon(\(TM\))?\s*(Graphics|Vega\s*\d+|\d{3}M)|Vega \d+ (Mobile )?Graphics/i;
const DEDICATED = /NVIDIA|GeForce|Quadro|RTX|GTX|Radeon(\(TM\))?\s*(RX|R[79]|HD|Pro)|Arc(\(TM\))?\s*[AB]\d/i;
const isIntegrated = (n) => INTEGRATED.test(n) && !/Radeon(\(TM\))?\s*RX (?!Vega \d+ ?(M|Graphics))|Arc(\(TM\))?\s*[AB]\d/i.test(n);
const isDedicated = (n) => DEDICATED.test(n) && !isIntegrated(n);
/** Has the card a scheduler of its own worth switching on – and is it needed for DLSS Frame Generation? */
const HAGS = /RTX\s*\d|GTX\s*1[06]\d\d|Radeon(\(TM\))?\s*RX\s*(7[789]|9\d)\d{2}|Arc(\(TM\))?\s*[AB]\d/i; // (only when Windows itself did not say – probe.ps1 „hags”)
const FRAMEGEN = /RTX\s*[4-9]0[5-9]0/i;

/** Memory kits write their real speed into the name of the part; the board runs them slower until XMP / EXPO is switched on in the BIOS. */
function ratedSpeed(part) {
  const p = String(part ?? '').toUpperCase().trim();
  const tests = [
    [/^F[345]-(\d{4})/, (m) => +m[1]], // G.Skill
    [/^CM[A-Z0-9]+M\d[A-Z](\d{4})/, (m) => +m[1]], // Corsair
    [/^KF[345](\d{2})[CRS]/, (m) => +m[1] * 100], // Kingston Fury: KF432C16 → 3200, KF556 → 5600
    [/^HX[34](\d{2})C/, (m) => +m[1] * 100],
    [/^KHX(\d{4})C/, (m) => +m[1]],
    [/^BL[A-Z0-9]*G(\d{2})C/, (m) => +m[1] * 100], // Crucial Ballistix
    [/^CP\d+G(\d{2})C/, (m) => +m[1] * 100],
    [/^P[SV][A-Z0-9]*?\d+G(\d{4})C/, (m) => +m[1] * (+m[1] < 1000 ? 10 : 1)], // Patriot
    [/(?:^|[- ])(2400|2666|2933|3000|3200|3466|3600|3733|3800|4000|4133|4266|4400|4600|4800|5200|5600|6000|6200|6400|6600|6800|7000|7200|7600|7800|8000)(?:$|[- ])/, (m) => +m[1]],
  ];
  for (const [re, of] of tests) {
    const m = re.exec(p);
    if (m) {
      const v = of(m);
      if (v >= 1600 && v <= 10000) return v;
    }
  }
  return null;
}

/** PowerShell gives a list of one thing sometimes as the thing itself. */
const many = (v) => [v ?? []].flat().filter(Boolean);
const gb = (mb) => Math.round((mb / 1024) * 10) / 10;

/** probe: what probe.ps1 said (parts may be missing). gameExes, games: from games.js. nicList: the card's energy settings. */
function factsOf(probe, { gameExes = [], games = [], nicList = [] } = {}) {
  const p = probe ?? {};
  const cards = many(p.gpus).filter((g) => g.pnp === 'PCI' && !/Basic|Remote|Virtual|Parsec|IddCx|Meta /i.test(g.name));
  const dedicated = cards.filter((g) => isDedicated(g.name));
  const main = dedicated[0] ?? cards[0] ?? null;
  const sticks = many(p.ram).filter((r) => r.gb > 0);
  const ramGb = sticks.reduce((n, r) => n + r.gb, 0) || (p.os?.totalMb ? Math.round(gb(p.os.totalMb)) : 0);
  const rated = Math.min(...sticks.map((s) => Math.max(ratedSpeed(s.part) ?? 0, s.speed ?? 0) || Infinity));
  const now = Math.min(...sticks.map((s) => s.now || Infinity));
  const hags = many(p.hags).filter((g) => cards.some((c) => c.name === g.name));
  return {
    os: p.os ? { name: String(p.os.name ?? '').replace(/^Microsoft\s+/, ''), build: p.os.build, patch: p.os.patch ?? null, upHours: p.os.upHours } : null,
    build: p.os?.build ?? 0,
    cpu: p.cpu ? { ...p.cpu, name: cpuName(p.cpu.name) } : null,
    twoHalves: /\b((7900|7950|9900|9950)X3D|(7945|9955)HX3D|(9900|9950)X)\b/i.test(p.cpu?.name ?? ''), // Windows lets one half sleep during a game: needs its own balanced plan and the Game Bar
    pc: p.board ?? null,
    laptop: Boolean(p.laptop) || (Boolean(p.battery) && !p.desktop), // (a desktop with a battery is one on a UPS)
    battery: p.battery ?? null,
    ramGb: Math.round(ramGb),
    ram: sticks.length ? { sticks: sticks.length, now: Number.isFinite(now) ? now : null, rated: Number.isFinite(rated) ? rated : null, ddr: { 24: 3, 26: 4, 34: 5, 30: 4, 35: 5 }[sticks[0].type] ?? null, soldered: sticks.some((s) => /onboard|on board|soldered|LPDDR/i.test(`${s.slot} ${s.bank}`) || [27, 28, 29, 30, 35].includes(s.type)) } : null,
    gpus: cards.map((g) => g.name),
    gpu: main ? { name: gpuName(main.name), driver: main.driver, date: main.date, vramGb: main.vramMb ? Math.round(main.vramMb / 1024) : null, maker: /NVIDIA|GeForce/i.test(main.name) ? 'nvidia' : /AMD|Radeon/i.test(main.name) ? 'amd' : /Intel/i.test(main.name) ? 'intel' : null } : null,
    onlyIntegrated: cards.length > 0 && dedicated.length === 0,
    dedicated: dedicated.map((g) => g.name),
    hagsCard: hags.length ? hags.some((g) => g.can) : cards.some((g) => HAGS.test(g.name)),
    hagsOn: hags.some((g) => g.can && g.on),
    recording: p.recording === true,
    running: many(p.running).map((n) => String(n).toLowerCase()),
    defender: p.defender ?? null,
    wifiPower: Number.isInteger(p.wifiPower) ? p.wifiPower : null,
    bar1: p.bar1 ?? null,
    frameGenCard: cards.some((g) => FRAMEGEN.test(g.name)),
    screens: many(p.screens).map((s) => ({ ...s, all: many(s.all) })),
    disks: many(p.disks),
    nic: p.nic ? { ...p.nic, dns: many(p.nic.dns), list: nicList, saving: nicList.filter((x) => x.value !== '0'), savingOff: nicList.length > 0 && nicList.every((x) => x.value === '0') } : null,
    autotuning: p.autotuning ?? null,
    hvci: p.vbs?.hvci ?? null,
    secureBoot: p.secureBoot ?? null,
    pagefile: p.pagefile ?? null,
    gameExes,
    gameDrives: [...new Set(games.map((g) => /^([A-Z]):/i.exec(g.dir ?? '')?.[1]?.toUpperCase()).filter(Boolean))],
  };
}
const cpuName = (n) => String(n ?? '').replace(/\((R|TM)\)/gi, '').replace(/\b(CPU|Processor)\b/gi, '').replace(/\d+-Core/i, '').replace(/^\d+th Gen\s+/i, '').replace(/\s+@.*$/, '').replace(/\s+with .*$/i, '').replace(/\s+/g, ' ').trim();
const gpuName = (n) => String(n ?? '').replace(/\((R|TM)\)/gi, '').replace(/^NVIDIA\s+/i, '').replace(/^AMD\s+/i, '').replace(/\s+/g, ' ').trim();

const DRIVERS = { nvidia: 'https://www.nvidia.com/pl-pl/drivers/', amd: 'https://www.amd.com/en/support/download/drivers.html', intel: 'https://www.intel.com/content/www/us/en/support/detect.html' };

/** Who made the laptop → how its own „performance” mode is switched on. */
const MODES = [
  [/lenovo/i, ['Naciśnij Fn + Q, aż dioda przycisku zasilania zrobi się czerwona (to tryb „Wydajność”).', 'Albo otwórz Lenovo Vantage / Legion Space → Tryb termiczny → „Wydajność”.']],
  [/asus/i, ['Naciśnij Fn + F5 (albo klawisz z wiatrakiem), aż pokaże się „Turbo” lub „Performance”.', 'Albo otwórz Armoury Crate → Tryb pracy → „Turbo”.']],
  [/micro-?star|msi/i, ['Otwórz MSI Center → User Scenario.', 'Wybierz „Extreme Performance”.']],
  [/acer/i, ['Otwórz NitroSense albo PredatorSense (klawisz N lub logo Predatora).', 'Wybierz „Performance” albo „Turbo”.']],
  [/hp|hewlett/i, ['Otwórz OMEN Gaming Hub → Sterowanie wydajnością.', 'Wybierz „Wydajność”.']],
  [/dell|alienware/i, ['Otwórz Alienware Command Center → Termika.', 'Wybierz „Wydajność” albo „Overdrive”. W laptopach G Series to klawisz F9 (G-Mode).']],
  [/gigabyte|aorus/i, ['Otwórz Gigabyte Control Center.', 'Wybierz tryb „Gaming” albo „Turbo”.']],
  [/./, ['Otwórz program producenta laptopa.', 'Znajdź tryb pracy (zasilanie, termika albo wentylatory) i wybierz „Wydajność”.']],
];

/** now: ms. checked: what the player has looked after himself (a computer cannot see everything). Every entry may carry a proof: who measured it. */
function judge(f, { now = Date.now(), checked = [] } = {}) {
  const out = [];
  const add = (id, level, icon, title, text, more = {}) => (more.manual && checked.includes(id)) || out.push({ id, level, icon, title, text, proof: PROOF[more.proof ?? id] ?? null, ...more });
  const main = f.screens?.find((s) => s.main) ?? f.screens?.[0];

  if (main && main.maxHz - main.hz > 5) {
    add('hz', 'big', 'monitor', `Monitor działa na ${main.hz} Hz, a potrafi ${main.maxHz} Hz`, 'Bez tego nie zobaczysz więcej klatek, choćby gra miała ich 300. To najczęstszy błąd w komputerach do gier.', { fix: { label: `Ustaw ${main.maxHz} Hz`, do: 'hz', id: main.id, hz: main.maxHz } });
  }
  if (!f.laptop && f.dedicated?.length && main && isIntegrated(main.card)) {
    add('cable', 'big', 'monitor', 'Monitor jest wpięty w płytę główną', `Obraz idzie przez słabą kartę w procesorze, a ${gpuName(f.dedicated[0])} prawie się nudzi.`, { steps: ['Wyłącz komputer.', 'Wyjmij kabel monitora z gniazda przy portach USB.', `Wepnij go niżej, w poziome gniazda karty ${gpuName(f.dedicated[0])}.`] });
  }
  if (f.battery?.discharging) add('battery', 'big', 'battery', 'Laptop gra na baterii', 'Na baterii procesor i karta mają ucięte zegary. Podłącz ładowarkę, a FPS wzrośnie od razu.');
  // (some boards tell the clock, which is half of what the kit is sold as: 1600 for 3200; laptops have no XMP to switch on)
  if (!f.laptop && f.ram && f.ram.rated && f.ram.now && !f.ram.soldered && f.ram.rated - f.ram.now >= 200 && Math.abs(f.ram.now * 2 - f.ram.rated) > 120) {
    const name = f.ram.ddr === 5 ? 'XMP / EXPO' : 'XMP / DOCP';
    add('xmp', 'big', 'ram', `Pamięć RAM ${f.ram.rated} MHz działa na ${f.ram.now} MHz`, 'Płyta nie włączyła jej pełnej szybkości. W grach zależnych od procesora (CS2, Fortnite, Valorant) to często kilka–kilkanaście procent FPS.', { steps: ['Uruchom komputer ponownie i wejdź do BIOS-u (klawisz Del albo F2).', `Znajdź ${name} i wybierz profil 1.`, 'Zapisz (F10). Gdyby komputer nie wstał, BIOS sam wróci do starych ustawień.', 'Profil jest już włączony? Wtedy więcej nie pozwala procesor albo płyta i tak ma być.'] });
  }
  if (f.ram && f.ram.sticks === 1 && !f.ram.soldered && f.ramGb >= 4) add('single', 'mid', 'ram', 'Tylko jedna kość RAM', 'Pamięć pracuje jednym kanałem zamiast dwoma. Druga taka sama kość wyraźnie podnosi najniższe FPS.');
  if (f.bar1 && f.bar1 <= 256 && /RTX\s*[3-9]0[5-9]0/i.test(f.gpu?.name ?? '') && !f.laptop) add('rebar', 'mid', 'gpu', 'Resizable BAR jest wyłączony', 'Procesor sięga do pamięci karty po małym kawałku zamiast do całej naraz. W części gier to kilka procent FPS.', { steps: ['Uruchom komputer ponownie i wejdź do BIOS-u (klawisz Del albo F2).', 'Włącz „Above 4G Decoding” i „Re-Size BAR Support”, a „CSM” wyłącz.', 'Zapisz (F10). Nie ma tych opcji? Zaktualizuj BIOS ze strony producenta płyty.'] });
  const zen = /Ryzen.*\b[579]\d{3}(X3D|XT|X|G|F|HX3D|HX|H|HS|U)?\b/i.test(f.cpu?.name ?? '');
  if (zen && f.build >= 22000 && (f.build < 22631 || (f.build === 22631 && f.os?.patch > 0 && f.os.patch < 4112))) add('ryzenwin', 'mid', 'cpu', 'Twój Windows 11 jest starszy, niż lubi Ryzen', 'Poprawka z sierpnia 2024 przyspieszyła Ryzeny w grach o kilka procent. Wystarczy zaktualizować Windowsa.', { fix: { label: 'Otwórz aktualizacje', do: 'open', what: 'update' } });
  if (f.laptop && f.dedicated?.length && main && isIntegrated(main.card)) add('mux', 'info', 'monitor', 'Obraz idzie przez słabszą kartę', `Gry liczy ${gpuName(f.dedicated[0])}, ale obraz przechodzi jeszcze przez kartę w procesorze i trochę na tym traci.`, { steps: ['W aplikacji producenta laptopa (np. Armoury Crate, Lenovo Vantage, MSI Center) poszukaj „Tryb GPU”, „MUX” albo „dGPU”.', 'Wybierz samą mocną kartę i uruchom laptopa ponownie.', 'Masz zewnętrzny monitor? Spróbuj innego gniazda: jedno z nich zwykle idzie prosto z mocnej karty.', 'Na baterii wróć do trybu automatycznego, bo inaczej szybko się rozładuje.'] });
  if (f.ramGb && f.ramGb <= 8.5) add('ram', 'mid', 'ram', `${f.ramGb} GB pamięci to mało na nowe gry`, 'Zamykaj przeglądarkę przed graniem. W „Porządkach” zobaczysz, co zajmuje najwięcej.', { fix: { label: 'Pokaż programy', do: 'go', page: 'clean' } });
  if (f.autotuning && !/normal/i.test(f.autotuning)) add('autotuning', 'big', 'net', 'Jakiś „tweaker” przydusił Ci internet', `Skalowanie okna TCP jest ustawione na „${f.autotuning}”. Pobieranie bywa przez to kilka razy wolniejsze.`, { fix: { label: 'Napraw', do: 'autotuning' } });
  if (f.laptop && f.dedicated?.length) add('laptopmode', 'big', 'rocket', 'Sprawdź tryb „Wydajność” w laptopie', 'Każdy laptop do gier ma własny przełącznik mocy i Windows go nie widzi. To zwykle największy zysk, jaki można tu dostać. Graj na ładowarce.', { manual: true, steps: MODES.find(([re]) => re.test(f.pc?.maker ?? '') || re.source === '.')[1] });
  if (f.running?.includes('nvidia overlay.exe')) add('nvfilters', 'mid', 'gpu', 'Nakładka NVIDIA App działa', 'Jej filtry gier potrafią zabierać FPS, nawet gdy ich nie używasz. Nagrywanie zostanie.', { manual: true, steps: ['Otwórz NVIDIA App → Ustawienia → Funkcje.', 'Przy „Nakładka NVIDIA” wyłącz „Filtry gier i tryb fotograficzny”.', 'Uruchom ponownie grę.'] });
  if (/\barc\b/i.test(f.gpu?.name ?? '') && f.dedicated?.length) add('arcbar', 'big', 'gpu', 'Karta Arc potrzebuje Resizable BAR', 'Sprawdź, czy jest włączony. Bez niego ta karta traci bardzo dużo FPS.', { manual: true, steps: ['Otwórz Intel Graphics Software → System i znajdź „Resizable BAR”.', 'Jeśli jest wyłączony: wejdź do BIOS-u (Del albo F2).', 'Włącz „Above 4G Decoding” i „Re-Size BAR Support”, a CSM wyłącz. Zapisz i wyjdź.'] });
  if (f.pagefile === false) add('pagefile', 'mid', 'ram', 'Plik stronicowania jest wyłączony', 'Gry potrafią się przez to zamykać bez słowa, nawet przy dużej ilości RAM-u. Ustaw „Automatycznie”.', { fix: { label: 'Otwórz ustawienia', do: 'open', what: 'perf' } });
  for (const d of f.disks ?? []) {
    const games = f.gameDrives?.includes(d.letter);
    if (d.letter === 'C' && (d.freeGb < 15 || d.freeGb / d.gb < 0.07)) add('disk-C', 'mid', 'disk', `Na dysku C zostało ${Math.round(d.freeGb)} GB`, 'Prawie pełny dysk zwalnia Windowsa i powoduje przycięcia.', { fix: { label: 'Posprzątaj', do: 'go', page: 'clean' } });
    if (games && /HDD/i.test(d.media ?? '')) add(`hdd-${d.letter}`, 'mid', 'disk', `Gry na dysku ${d.letter} leżą na wolnym HDD`, 'Długie wczytywanie i doczytujące się tekstury. Przenieś najważniejszą grę na SSD.');
  }
  if (f.nic?.kind === 'cable' && f.nic.mbps > 0 && f.nic.mbps <= 100) add('slowcable', 'mid', 'net', 'Kabel sieciowy działa na 100 Mb/s', 'Prawie zawsze winny jest stary lub uszkodzony kabel. Wymień go na Cat 5e lub nowszy.');
  if (f.nic?.kind === 'wifi') add('wifi', 'mid', 'wifi', 'Grasz przez Wi-Fi', 'Kabel daje równiejszy ping niż jakikolwiek tweak. Gdy się nie da: wybierz sieć 5 GHz zamiast 2,4 i stań bliżej routera.', { fix: { label: 'Sprawdź ping', do: 'go', page: 'ping' } });
  if (f.nic?.kind === 'wifi') add('location', 'mid', 'wifi', 'Lokalizacja Windowsa budzi Twoje Wi-Fi', 'Windows szuka po sieciach, gdzie jesteś. Każde takie szukanie to skok pingu. Mapy i pogoda poradzą sobie bez tego.', { manual: true, steps: ['Otwórz Ustawienia Windowsa → Prywatność i zabezpieczenia → Lokalizacja.', 'Wyłącz „Usługi lokalizacji”.', 'Sprawdź ping jeszcze raz w „Gdzie jest lag?”.'] });
  const days = f.gpu?.date ? Math.floor((now - Date.parse(f.gpu.date)) / 86_400_000) : 0;
  if (days > 240 && f.gpu.maker) add('driver', 'mid', 'gpu', `Sterownik karty ma ${Math.floor(days / 30)} mies.`, `${f.gpu.name}: nowe gry dostają poprawki w nowych sterownikach.`, { fix: { label: 'Strona ze sterownikiem', do: 'link', url: DRIVERS[f.gpu.maker] } });
  if (f.os?.upHours > 24 * 7) add('uptime', 'info', 'power', `Windows działa bez przerwy od ${Math.floor(f.os.upHours / 24)} dni`, 'Uruchom go ponownie. „Zamknij” tego nie robi, bo Windows tylko usypia.');
  if (f.hvci) add('hvci', 'info', 'shield', 'Integralność pamięci jest włączona', 'Zabiera zwykle kilka procent FPS, ale chroni komputer. FACEIT, Valorant i Battlefield 6 coraz częściej jej wymagają, więc decyzja jest Twoja.', { fix: { label: 'Pokaż w Windowsie', do: 'open', what: 'coreisolation' } });
  const rank = { big: 0, mid: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

module.exports = { many, factsOf, judge, ratedSpeed, isIntegrated, isDedicated, cpuName, gpuName, DRIVERS };
