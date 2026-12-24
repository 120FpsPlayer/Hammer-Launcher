'use strict';

/**
 * „Ulepszenia gry” – optional mods that make the game nicer or more comfortable (Optymalizacja → „Ulepszenia gry”).
 * Each one is a switch the player turns on; „Zoptymalizuj wszystko” never installs any of them. Every entry is a
 * Modrinth slug; which ones exist for an instance is looked up per game version and loader, like the performance mods
 * (optimizer.js resolveMods – the same fields: insteadOf, legacy, since, until, skip). All of them are offered only
 * where the whole set was really started (optimizer.js LIVE_STARTS: Fabric, the listed game versions) – Forge and
 * NeoForge ports are not in the list for that reason.
 *
 * What may be here – looks, sounds and comfort only:
 *   - nothing that plays for the player (no inventory sorters, no auto-clickers, no printers of schematics),
 *   - nothing that shows what the game hides (no entity radars, no health of other players – that is why Jade and
 *     WTHIT, „what am I looking at”, are NOT here: both draw the health of the mob or player under the crosshair),
 *   - nothing Hammer Client already does itself (zoom, minimap, world map, waypoints, HUDs, shulker and map preview,
 *     skies, clouds, weather, capes) – two mods for one thing fight over the same key or the same picture.
 *
 *   group  wyglad | dzwiek | wygoda
 *   note   a short honest warning shown beside the switch (a strong computer needed…)
 *   heavy  costs frames: „Słaby komp / laptop” switches it off (and on again when the mode goes)
 *   with   companions that go in together with the mod when they exist for the instance (COMPANIONS below)
 */
const EXTRA_GROUPS = [
  { key: 'wyglad', title: 'Wygląd', icon: 'sparkles', text: 'Ładniejszy świat bez shaderów – same ozdoby.' },
  { key: 'dzwiek', title: 'Dźwięk', icon: 'volume', text: 'Kroki, echo i odgłosy otoczenia.' },
  { key: 'wygoda', title: 'Wygoda', icon: 'mouse', text: 'Drobiazgi, które ułatwiają życie – bez grania za Ciebie.' },
];

const GAME_EXTRAS = [
  // ── Wygląd ──
  { slug: 'lambdynamiclights', heavy: true, name: 'LambDynamicLights', group: 'wyglad', why: 'Pochodnia w ręce naprawdę świeci – oświetla jaskinię, zanim ją postawisz.' },
  { slug: 'continuity', heavy: true, name: 'Continuity', group: 'wyglad', why: 'Łączone tekstury: szkło bez ramek i ładniejsze półki z książkami (z paczek tekstur).', with: ['indium'] },
  { slug: 'bettergrassify', heavy: true, name: 'BetterGrassify', group: 'wyglad', why: 'Trawa i śnieg schodzą po bokach bloków – wzgórza bez pasków ziemi.', with: ['indium'] },
  { slug: 'fallingleaves', heavy: true, name: 'Falling Leaves', group: 'wyglad', why: 'Z drzew spadają liście w kolorze korony.' },
  { slug: 'not-enough-animations', name: 'Not Enough Animations', group: 'wyglad', why: 'Postać naprawdę je, pije, trzyma mapę i wiosłuje – widać to w F5 i u innych graczy.' },
  { slug: 'modelfix', name: 'Model Gap Fix', group: 'wyglad', why: 'Usuwa cienkie szpary w przedmiotach trzymanych w ręce i w modelach bloków.', legacy: true },
  // Before 1.20 its builds refuse to start beside Iris („incompatible with any version of mod Iris”, seen on 1.16.5).
  { slug: 'distanthorizons', heavy: true, name: 'Distant Horizons', group: 'wyglad', why: 'Daleki teren w uproszczonej wersji – widzisz góry kilka razy dalej niż sięga zwykły zasięg widzenia.', note: 'Tylko mocny komputer: potrzebuje dobrej karty graficznej, kilku GB pamięci i miejsca na dysku.', since: '1.20' },

  // ── Dźwięk ──
  { slug: 'presence-footsteps', name: 'Presence Footsteps', group: 'dzwiek', why: 'Inny odgłos kroków na trawie, drewnie, kamieniu i w wodzie.' },
  { slug: 'sound-physics-remastered', heavy: true, name: 'Sound Physics Remastered', group: 'dzwiek', why: 'Echo w jaskiniach i dźwięk stłumiony przez ściany – słychać, skąd coś dobiega.' },
  { slug: 'ambientsounds', heavy: true, name: 'AmbientSounds', group: 'dzwiek', why: 'Odgłosy otoczenia: ptaki w lesie, wiatr w górach, szum morza, krople w jaskiniach.' },

  // ── Wygoda ──
  { slug: 'modmenu', name: 'Mod Menu', group: 'wygoda', why: 'Lista modów w menu gry – ustawienia każdego moda pod jednym przyciskiem.' },
  { slug: 'appleskin', name: 'AppleSkin', group: 'wygoda', why: 'Pokazuje na pasku głodu, ile da jedzenie, które trzymasz.' },
  { slug: 'mouse-tweaks', name: 'Mouse Tweaks', group: 'wygoda', why: 'Przenoszenie przedmiotów przeciąganiem i kółkiem myszy – Ty klikasz, mod nic nie robi sam.' },
  // Its 1.20.1 build stops the game at start (a mixin on the trading screen aims at the 1.20.2 scroll method – seen live).
  { slug: 'controlify', name: 'Controlify', group: 'wygoda', why: 'Gra na padzie (Xbox, PlayStation, Switch) z wygodnymi menu.', since: '1.20.2' },
  { slug: 'jei', name: 'Just Enough Items', group: 'wygoda', why: 'Receptury i zastosowania każdego przedmiotu pod ręką w ekwipunku.' },
  { slug: 'enchantment-descriptions', name: 'Enchantment Descriptions', group: 'wygoda', why: 'Opis każdego zaklęcia na przedmiocie i książce.' },
  { slug: 'cubes-without-borders', name: 'Cubes Without Borders', group: 'wygoda', why: 'Pełny ekran bez ramki – Alt+Tab do Discorda działa od razu, bez czarnego ekranu.' },
  { slug: 'rrls', name: 'Remove Reloading Screen', group: 'wygoda', why: 'Paczki tekstur wczytują się w tle – bez czerwonego ekranu ładowania.' },
  { slug: 'sodium-extra', name: 'Sodium Extra', group: 'wygoda', why: 'Więcej przełączników w ustawieniach grafiki: animacje, cząsteczki, mgła, niebo – wyłączasz to, czego nie chcesz.' },
  { slug: 'debugify', name: 'Debugify', group: 'wygoda', why: 'Naprawia kilkadziesiąt drobnych błędów samej gry, zgłoszonych Mojangowi.' },
];

/**
 * Mods that only help another one. Indium lets Continuity and BetterGrassify work on Sodium 0.5 (Minecraft up to
 * 1.20.6); from 1.21 Sodium 0.6 does that itself and refuses to start next to Indium – hence `until`.
 */
const COMPANIONS = [{ slug: 'indium', name: 'Indium', why: 'Potrzebny, żeby łączone tekstury działały razem z Sodium.', until: '1.21', companion: true }];

module.exports = { GAME_EXTRAS, EXTRA_GROUPS, COMPANIONS };
