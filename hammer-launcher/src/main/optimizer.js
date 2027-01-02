'use strict';

/**
 * Optimisation: one click makes an instance run noticeably better.
 *   1. Performance mods from Modrinth that exist for the instance's game version and loader, in two tiers:
 *      "Podstawowe" (safe, installed by default: Sodium, Lithium, FerriteCore, …) and "Turbo" (optional extras for
 *      strong processors: C2ME, ScalableLux, …) – with their required dependencies. Nothing here changes the rules
 *      of the game or gives an advantage over other players.
 *   2. RAM and JVM flags picked for the computer and the Java version (see jvm.js).
 *   3. Graphics presets written to options.txt (Słaby komputer / Maks. FPS / Zrównoważony / Jakość), with a frame
 *      limit that follows the monitor's refresh rate.
 *   4. Windows laptops: Java is told to use the faster graphics card (Windows "Graphics settings").
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { pickVersion, loadersFor } = require('./modrinth');
const { recommendMemory, zgcSupported, smoothFits } = require('./jvm');
const { refreshRate } = require('./system');
const { GAME_EXTRAS, EXTRA_GROUPS, COMPANIONS } = require('./extras');
const { fit } = require('./modfit');

const GB = 1024 ** 3;

/**
 * The catalogue – slugs on Modrinth (each one checked against the real API). Availability is looked up per game
 * version + loader, so one list serves Fabric, Quilt, Forge and NeoForge from 1.8.9 (Forge) and 1.14 (Fabric) to 26.x.
 *   tier       core = "Podstawowe", turbo = "Turbo", weak = only with „Słaby komp / laptop” (it costs looks),
 *              shaders = only with "z shaderami"
 *   insteadOf  a port or successor: offered only when none of the listed mods exists for the instance
 *   legacy     made for older game versions only – not listed at all where it does not exist
 *   since      the oldest game version it really works on, where Modrinth lists builds for older ones that do not
 *   until      the first game version it must NOT go into any more (Indium: built into Sodium from 1.21)
 *   skip       game versions [from, to) where the build Modrinth offers crashes the game – the mod is left out there
 *
 * What may be here: mods that make the game faster or lighter and change nothing a player or a server can tell –
 * no other rules, no other order of things in the world. (Alternate Current, a faster redstone dust, is left out for
 * that reason: it changes the order in which dust updates its neighbours, and some machines are built on that order.
 * Nvidium is left out too: each build asks for one exact Sodium version, so the first Sodium update after it stops
 * the game at start – seen live on 1.21.11, „requires version 0.8.11 or 0.8.12 of mod Sodium”.)
 * Fast Noise was here from 22 to 24 December (never published) and must not come back while it works like this: it writes
 * a chunk's biomes into the very container it is still reading them from. In a world from before Minecraft 1.18 every
 * chunk the game upgrades gets wrong biomes, and some fail to load – holes in the player's world (seen on 1.21.11 with
 * 1.1.2, and in its code). Material Rule Compiler, a test build that leans on it, stays out with it.
 * Looked at on 24 December and left out: Let Me Despawn, Immersive Optimization, Does It Tick (other rules for mobs),
 * Methane (switches the light off – everybody else plays in the dark), Sound Culling, Too Many Players (hide what is
 * there), Moonrise (fights C2ME), VulkanMod (in place of Sodium), DashLoader (test builds from 2025, and a cache made
 * anew after every change of mods or packs), Exordium (no longer looked after – Gnetum does the same), Async Logger
 * (the launcher reads the game's log), Fast Server Pings (Hammer Client has its own server screen), Force Close
 * Loading Screen and Smooth Join (move the player or the view behind the game's back), Ixeris (RETIRED_MODS below), FPS Plus for 1.8.9 (other
 * sines and cosines – a server may see other movement), Hydrogen (FerriteCore does it), Better Render Distance
 * (Sodium already cuts the corners off), Windows Priority Boost (works on Windows only – not started there yet).
 *   live       added later: offered only where the whole set was really started (LIVE_STARTS below; a list of versions
 *              where the mod is not out, or not good, on every one of them)
 *   threads    the mod moves work to other processor threads: „Słaby komp / laptop” leaves it out below this many
 */
/**
 * Where the mods added since 22 December (`live` here, and every one of „Ulepszenia gry”) were really started: through
 * the launcher's own services, the whole set together with Hammer Client. They are offered only there – on these
 * loaders and these game versions. A version or a loader that is missing was not started (Forge, NeoForge and Quilt
 * cannot be installed on the build machine), not found broken: start the whole set on it first, then add it here.
 *
 * „Started” means INTO A WORLD, one from an older game version too – not just to the menu. On 24 December the sets that
 * had reached the menu went into a world from 1.16.5 for the first time, and two mods that had looked fine did not
 * survive it: Fast Noise broke the world, AsyncParticles closed the game on 1.21.10.
 */
const LIVE_STARTS = { loaders: ['fabric'], versions: ['1.16.5', '1.20.1', '1.21.1', '1.21.4', '1.21.8', '1.21.10', '1.21.11', '26.4.1'] };
const startedLive = (instance, versions = LIVE_STARTS.versions) => LIVE_STARTS.loaders.includes(instance?.loader) && versions.includes(instance?.mcVersion);
/** `live` of an entry: true = the versions above, a list = just these (mods of 24 December, not out or not good on every one of them). */
const gated = (m, instance) => Boolean(m.live) && !startedLive(instance, Array.isArray(m.live) ? m.live : LIVE_STARTS.versions);

/** The mods of 24 December that are out for every version above but 1.16.5: started on all of these. */
const FROM_1_20 = LIVE_STARTS.versions.filter((v) => v !== '1.16.5');

const PERFORMANCE_MODS = [
  { slug: 'sodium', name: 'Sodium', why: 'Nowy silnik renderowania – zwykle wyraźnie więcej FPS.', tier: 'core' },
  { slug: 'embeddium', name: 'Embeddium', why: 'Sodium dla Forge – szybsze renderowanie.', tier: 'core', insteadOf: ['sodium'] },
  { slug: 'lithium', name: 'Lithium', why: 'Szybsza logika gry: moby, fizyka, redstone.', tier: 'core' },
  { slug: 'radium', name: 'Radium', why: 'Lithium dla Forge – szybsza logika gry.', tier: 'core', insteadOf: ['lithium'] },
  { slug: 'canary', name: 'Canary', why: 'Odpowiednik Lithium dla starszych wersji Forge.', tier: 'core', insteadOf: ['lithium', 'radium'] },
  { slug: 'ferrite-core', name: 'FerriteCore', why: 'Gra zużywa mniej pamięci RAM.', tier: 'core' },
  { slug: 'modernfix', name: 'ModernFix', why: 'Szybsze uruchamianie i mniej zużytej pamięci.', tier: 'core' },
  { slug: 'modernfix-mvus', name: 'ModernFix (mVUS)', why: 'ModernFix dla najnowszych wersji gry – szybszy start, mniej pamięci.', tier: 'core', insteadOf: ['modernfix'] },
  { slug: 'entityculling', name: 'Entity Culling', why: 'Nie rysuje mobów i skrzyń, których nie widać.', tier: 'core' },
  { slug: 'immediatelyfast', name: 'ImmediatelyFast', why: 'Szybsze rysowanie tekstu, map i interfejsu.', tier: 'core' },
  // (1.20: its newest build aims at the Sodium of 1.20.1 and closes the game with the 0.4.10 of 1.20 – and does not say so)
  { slug: 'moreculling', name: 'More Culling', why: 'Pomija niewidoczne ściany bloków i liście.', tier: 'core', skip: [['1.20', '1.20.1']] },
  // Where More Culling is not out (1.16 – 1.17, the newest game versions): only its biggest part, the leaves.
  { slug: 'cull-leaves', name: 'Cull Leaves', why: 'Nie rysuje liści schowanych w środku koron drzew – zwykle wyraźnie więcej FPS w lasach.', tier: 'core', insteadOf: ['moreculling'], live: true },
  { slug: 'sodiumleafculling', name: 'Sodium Leaf Culling', why: 'Środek koron drzew rysowany jak pełne bloki – zwykle wyraźnie więcej FPS w lasach.', tier: 'core', insteadOf: ['moreculling', 'cull-leaves'], live: true },
  { slug: 'ebe', name: 'Enhanced Block Entities', why: 'Skrzynie, znaki, łóżka i dzwony rysowane jak zwykłe bloki – dużo więcej FPS w bazach pełnych skrzyń.', tier: 'core', legacy: true },
  { slug: 'better-block-entities', name: 'Better Block Entities', why: 'Skrzynie, shulkery, łóżka i znaki rysowane jak zwykłe bloki – dużo więcej FPS w bazach pełnych skrzyń.', tier: 'core', insteadOf: ['ebe'] },
  { slug: 'particle-core', name: 'Particle Core', why: 'Nie liczy i nie rysuje cząsteczek, których nie widać – mniej przycięć przy farmach, wybuchach i w walce.', tier: 'core' },
  { slug: 'clumps', name: 'Clumps', why: 'Łączy pobliskie kulki doświadczenia w jedną – mniej lagów przy farmach i walce z mobami.', tier: 'core' },
  { slug: 'dynamic-fps', name: 'Dynamic FPS', why: 'Mniej FPS w tle – laptop się nie grzeje, gdy grasz w innym oknie.', tier: 'core' },
  { slug: 'krypton', name: 'Krypton', why: 'Lżejsza obsługa sieci na serwerach.', tier: 'core' },
  { slug: 'badoptimizations', name: 'BadOptimizations', why: 'Drobne optymalizacje oświetlenia i nieba.', tier: 'core' },
  // The mods of 24 December.
  { slug: 'rsls', name: 'Raise Sound Limit Simplified', why: 'Dźwięki liczone poza wątkiem rysowania – FPS nie spada, gdy dookoła jest głośno (farmy, bitwy, deszcz).', tier: 'core', live: FROM_1_20 },
  { slug: 'quick-pack', name: 'quick pack', why: 'Paczki tekstur i danych w plikach .zip wczytują się dużo szybciej.', tier: 'core', live: FROM_1_20 },
  { slug: 'kerria-opt', name: 'Kerria', why: 'Ruchome tekstury (woda, lawa, ogień) trafiają na kartę graficzną szybszą drogą – mniej przycięć.', tier: 'core', live: ['1.16.5', '1.20.1', '1.21.1'] },
  { slug: 'server-resource-pack-checker', name: 'Server Resourcepack Checker', why: 'Paczka tekstur serwera, którą gra już ma, nie wczytuje się drugi raz – szybsze wejście na serwer i zmiana trybu.', tier: 'core', live: FROM_1_20 },
  { slug: 'noisium', name: 'Noisium', why: 'Szybsze generowanie nowych chunków w singleplayerze.', tier: 'core', legacy: true },
  { slug: 'starlight', name: 'Starlight', why: 'Nowy silnik światła dla Minecrafta 1.17–1.20 – szybsze ładowanie chunków.', tier: 'core', legacy: true },
  { slug: 'starlight-forge', name: 'Starlight', why: 'Nowy silnik światła dla Forge – szybsze ładowanie chunków.', tier: 'core', insteadOf: ['starlight'] },
  // Modrinth lists builds for 1.14 and 1.15 too, but they stop the game there (seen live on 1.14.4) – from 1.16 on.
  // Memory Leak Fix: its 1.14/1.15 builds crash 1.14.4; the „1.17+” build Modrinth lists for 1.17 – 1.18.2 aims at
  // the 1.19 Biome constructor and crashes those games at start (seen on 1.18.2).
  { slug: 'memoryleakfix', name: 'Memory Leak Fix', why: 'Naprawia wycieki pamięci w starszych wersjach gry.', tier: 'core', legacy: true, since: '1.16', skip: [['1.17', '1.19']] },
  { slug: 'lazydfu', name: 'LazyDFU', why: 'Starsze wersje gry uruchamiają się dużo szybciej.', tier: 'core', legacy: true },
  { slug: 'phosphor', name: 'Phosphor', why: 'Szybszy silnik światła dla Minecrafta 1.16 – płynniejsze ładowanie chunków.', tier: 'core', insteadOf: ['starlight'] },
  // Legacy Fabric (1.8.9): Phosphor's own code, moved over – the only performance mod of weight there besides Ksyxis.
  { slug: 'phosphor-legacy', name: 'Phosphor', why: 'Szybszy silnik światła dla Minecrafta 1.8.9 – płynniejsze ładowanie chunków.', tier: 'core', live: ['1.8.9'] },
  { slug: 'patcher', name: 'PolyPatcher', why: 'Poprawki i optymalizacje starych wersji (1.8.9, 1.12.2) – więcej FPS i mniej błędów gry.', tier: 'core', legacy: true },
  { slug: 'vintagefix', name: 'VintageFix', why: 'Minecraft 1.12.2 ładuje się szybciej i zużywa mniej pamięci RAM – szczególnie z wieloma modami.', tier: 'core', legacy: true },

  { slug: 'c2me-fabric', name: 'C2ME', why: 'Generuje i wczytuje chunki na wielu rdzeniach procesora naraz.', tier: 'turbo', threads: 4 },
  { slug: 'c2me-neoforge', name: 'C2ME', why: 'Generuje i wczytuje chunki na wielu rdzeniach procesora naraz.', tier: 'turbo', insteadOf: ['c2me-fabric'], threads: 4 },
  { slug: 'scalablelux', name: 'ScalableLux', why: 'Szybszy silnik światła – płynniejsze ładowanie nowych terenów.', tier: 'turbo' },
  { slug: 'threadtweak', name: 'ThreadTweak', why: 'Lepiej dzieli pracę gry między rdzenie procesora.', tier: 'turbo' },
  { slug: 'smoothboot-fabric', name: 'Smooth Boot', why: 'Lepiej dzieli pracę gry między rdzenie procesora – dla Minecrafta 1.16–1.19.', tier: 'turbo', insteadOf: ['threadtweak'], live: true },
  { slug: 'ksyxis', name: 'Ksyxis', why: 'Świat otwiera się szybciej – gra nie czeka na chunki wokół spawnu.', tier: 'turbo' },
  { slug: 'fast-ip-ping', name: 'Fast IP Ping', why: 'Szybsze łączenie z serwerami podanymi jako adres IP.', tier: 'turbo' },
  // On 1.21.9 and 1.21.10 there is only a test build (0.7.1-alpha): with Particle Core it closes the game as soon as
  // the first particles are drawn in a world (seen on 1.21.10 – the menu alone does not show it).
  { slug: 'asyncparticles', name: 'AsyncParticles', why: 'Cząsteczki liczone na innych rdzeniach procesora – FPS nie spada przy wielkich wybuchach i farmach.', tier: 'turbo', threads: 4, skip: [['1.21.9', '1.21.11']] },
  { slug: 'fastquit', name: 'FastQuit', why: 'Wychodzisz ze świata od razu – zapis kończy się w tle.', tier: 'turbo' },
  { slug: 'vmp-fabric', name: 'Very Many Players', why: 'Lżejszy serwer wbudowany w grę – płynniej w singleplayerze i gdy grasz ze znajomymi w swoim świecie.', tier: 'turbo', live: true },
  { slug: 'structure-layout-optimizer', name: 'Structure Layout Optimizer', why: 'Wioski, bastiony i inne budowle generują się szybciej – mniej przycięć przy zwiedzaniu nowych terenów.', tier: 'turbo', live: true },
  { slug: 'servercore', name: 'ServerCore', why: 'Świat jednoosobowy liczony lżej: mniej nagłych przycięć przy wczytywaniu chunków i spawnie mobów – zasady gry bez zmian.', tier: 'turbo', live: FROM_1_20 },
  { slug: 'cerulean-advancements', name: 'Cerulean', why: 'Podnoszenie przedmiotów nie każe grze sprawdzać setek osiągnięć naraz – płynniej w singleplayerze.', tier: 'turbo', live: ['1.20.1', '1.21.1', '26.4.1'] },
  { slug: 'jasione', name: 'Jasione', why: 'Gra zostawia w pamięci mniej śmieci do sprzątania – rzadsze krótkie przycięcia.', tier: 'turbo', live: FROM_1_20 },
  { slug: 'gnetum', name: 'Gnetum', why: 'HUD rysowany na raty, w kilku klatkach – więcej FPS, gdy masz na ekranie dużo paneli.', tier: 'turbo', live: ['1.21.1', '1.21.4', '1.21.11', '26.4.1'] },
  { slug: 'smart-particles', name: 'Smart Particles', why: 'Pilnuje, żeby wielki wybuch cząsteczek nie zatrzymał gry – najpierw rysuje te blisko Ciebie.', tier: 'core', live: ['1.16.5'] },
  // Only with „Słaby komp / laptop” (maxfps.js): the picture gets less sharp, so nobody gets it without asking.
  { slug: 'renderscale', name: 'RenderScale', why: 'Świat rysowany w mniejszej rozdzielczości, a HUD i napisy w pełnej – największa ulga dla słabej karty graficznej.', tier: 'weak', live: FROM_1_20 },
  { slug: 'iris', name: 'Iris Shaders', why: 'Shadery na Sodium – ładniejsza grafika, gdy masz mocny komputer.', tier: 'shaders' },
  { slug: 'oculus', name: 'Oculus', why: 'Iris dla Forge – shadery razem z Embeddium.', tier: 'shaders', insteadOf: ['iris'] },
];

const TIERS = { core: 'Podstawowe', turbo: 'Turbo', weak: 'Słaby komp', shaders: 'Shadery' };

/**
 * Graphics presets. The game has two generations of video settings: up to 1.21.10 one "graphicsMode" (0 fast,
 * 1 fancy), from 1.21.11 a "graphicsPreset" with separate switches (leaves, weather, vignette…). A preset writes
 * both – every game version reads its own keys and ignores the rest. The new keys follow Mojang's own Fast and
 * Fancy presets, so an options.txt upgraded by the game ends up with the same values.
 */
const FAST = { graphicsMode: '0', graphicsPreset: '"custom"', cutoutLeaves: 'false', improvedTransparency: 'false', weatherRadius: '5', vignette: 'false' };
const FANCY = { graphicsMode: '1', graphicsPreset: '"custom"', cutoutLeaves: 'true', improvedTransparency: 'false', weatherRadius: '10', vignette: 'true' };

// prioritizeChunkUpdates 0 = chunks are rebuilt on other threads (the game's default – a changed value makes every
// placed block wait for its chunk on the main thread, a stutter each time).
// Keys of the newest versions (read on 26.4, ignored by older games): chunkSectionFadeInTime 0 = a new chunk is drawn
// at once instead of fading in for 0.75 s (no see-through pass over fresh terrain); textureFiltering 0 = none (the
// cheapest); cloudRange = how far clouds are drawn, in chunks (the game's own value is 128); inactivityFpsLimit
// "minimized" = the game slows down only when its window is minimised. Its own value, "afk", also draws 30 frames a second once
// nobody has touched the mouse for a minute (steadyfps.js takes it off where a preset was written before).
const OPTION_PRESETS = {
  low: {
    label: 'Słaby komputer',
    values: { ...FAST, renderDistance: '6', simulationDistance: '5', maxFps: '120', enableVsync: 'false', entityShadows: 'false', particles: '2', biomeBlendRadius: '0', ao: 'false', renderClouds: '"false"', mipmapLevels: '0', entityDistanceScaling: '0.5', menuBackgroundBlurriness: '0', prioritizeChunkUpdates: '0', chunkSectionFadeInTime: '0.0', textureFiltering: '0', cloudRange: '32', inactivityFpsLimit: '"minimized"' },
  },
  fps: {
    label: 'Maks. FPS',
    values: { ...FAST, renderDistance: '8', simulationDistance: '6', maxFps: '260', enableVsync: 'false', entityShadows: 'false', particles: '2', biomeBlendRadius: '0', ao: 'false', renderClouds: '"false"', mipmapLevels: '2', entityDistanceScaling: '0.75', prioritizeChunkUpdates: '0', chunkSectionFadeInTime: '0.0', textureFiltering: '0', cloudRange: '32', inactivityFpsLimit: '"minimized"' },
  },
  balanced: {
    label: 'Zrównoważony',
    values: { ...FANCY, renderDistance: '12', simulationDistance: '8', maxFps: '144', enableVsync: 'false', entityShadows: 'true', particles: '1', biomeBlendRadius: '2', ao: 'true', renderClouds: '"fast"', mipmapLevels: '4', entityDistanceScaling: '1.0', prioritizeChunkUpdates: '0', cloudRange: '64', inactivityFpsLimit: '"minimized"' },
  },
  quality: {
    label: 'Jakość',
    values: { ...FANCY, renderDistance: '16', simulationDistance: '10', maxFps: '260', enableVsync: 'true', entityShadows: 'true', particles: '0', biomeBlendRadius: '5', ao: 'true', renderClouds: '"true"', mipmapLevels: '4', entityDistanceScaling: '1.0', prioritizeChunkUpdates: '0', inactivityFpsLimit: '"minimized"' },
  },
};

/** The monitor's refresh rate (Hz) as a frame limit the game accepts – null when it is not known. 260 = no limit. */
function refreshLimit(hz) {
  const n = Math.round(Number(hz));
  return Number.isFinite(n) && n >= 30 && n <= 1000 ? Math.min(260, n) : null;
}

/**
 * The frame limit of a preset on this monitor. Frames above the refresh rate are never shown – they only heat the
 * computer up (and drain a laptop's battery), so the calm presets stop there:
 *   low       the refresh rate, at most 120 (a weak computer gets its breath back for steady frames)
 *   balanced  the refresh rate, at least 120 (144 Hz → 144, 165 Hz → 165; on 60 Hz a margin of frames still
 *             lowers the input lag – only an unlimited count would be wasted)
 *   fps       no limit – the lowest input lag, for PvP
 *   quality   VSync – exactly the refresh rate, without tearing
 * Without a known refresh rate: the preset's own value.
 */
function maxFpsFor(preset, refreshHz) {
  const p = OPTION_PRESETS[preset];
  const hz = refreshLimit(refreshHz);
  if (!p || hz == null) return p ? Number(p.values.maxFps) : null;
  if (preset === 'low') return Math.max(30, Math.min(120, hz));
  if (preset === 'balanced') return Math.max(120, hz);
  return Number(p.values.maxFps);
}

/**
 * A Minecraft version as one comparable number: 1.8.9 → 809, 1.18.2 → 1802, 1.21.11 → 2111, 26.4 → 260400 (the
 * year versions come after every 1.x). Unknown (no version given, a snapshot name) → Infinity: the newest keys.
 */
function gameEra(mcVersion) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(mcVersion ?? ''));
  if (!m) return Infinity;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  return a === 1 ? b * 100 + c : a * 10000 + b * 100 + c;
}

/**
 * Mods the launcher gave until 2.0.5 and gives no more; `folder` is how their files begin.
 *   ixeris  keeps the window on one thread and draws on another. On Windows with a real graphics card the game then may
 *           not come to its end: „Stopping!”, the window is gone and the process stays in the background or falls over
 *           (the owner, 26 December: 1.21.4, an AMD Radeon, Ixeris 4.7.1 – the last word in the log is Ixeris'; their issue
 *           #159 says the same of an NVIDIA card). Without a graphics card it does not happen, so no test of ours sees it.
 */
const RETIRED_MODS = [{ slug: 'ixeris', name: 'Ixeris', folder: 'ixeris' }];

/**
 * Switches such mods off in an instance (the jar gets ".disabled") → { off: [names], retired: [slugs] }. Once: a player who
 * switches one on again keeps it – `retired` is remembered on the instance.
 */
function retireMods(instance) {
  const before = Array.isArray(instance.retired) ? instance.retired : [];
  const todo = RETIRED_MODS.filter((m) => !before.includes(m.slug));
  const off = [];
  const retired = [...before];
  for (const m of todo) {
    let files = [];
    try {
      files = fs.readdirSync(path.join(instance.dir, 'mods')).filter((f) => f.toLowerCase().startsWith(`${m.folder}-`) && f.toLowerCase().endsWith('.jar'));
      for (const f of files) fs.renameSync(path.join(instance.dir, 'mods', f), path.join(instance.dir, 'mods', `${f}.disabled`));
    } catch {
      if (files.length) continue; // in use or read-only this moment – tried again at the next start
    }
    if (files.length) off.push(m.name);
    retired.push(m.slug);
  }
  return { off, retired };
}

/** Is `mcVersion` in one of the entry's `skip` ranges [from, to)? */
function skippedOn(entry, mcVersion) {
  const era = gameEra(mcVersion);
  return (entry.skip ?? []).some(([from, to]) => era >= gameEra(from) && era < gameEra(to));
}

/**
 * Catalogue mods that crash this game version (their `skip` ranges) but were put in by an earlier launcher: the jar
 * gets ".disabled", so the game starts again. Returns the names of the mods switched off (each once).
 */
function disableCrashing(instance) {
  const dir = path.join(instance.dir, 'mods');
  let files;
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const off = new Set();
  for (const m of PERFORMANCE_MODS) {
    if (!skippedOn(m, instance.mcVersion)) continue;
    for (const f of files) {
      if (!f.toLowerCase().startsWith(`${m.slug}-`) || !f.toLowerCase().endsWith('.jar')) continue;
      try {
        fs.renameSync(path.join(dir, f), path.join(dir, `${f}.disabled`));
        off.add(m.name);
      } catch {
        // in use or read-only this moment – tried again at the next start
      }
    }
  }
  return [...off];
}

const unquote = (v) => String(v ?? '').trim().replace(/^"(.*)"$/, '$1');

/**
 * The presets are written in the newest format; older games read some keys their own way (read from each game's
 * code, 1.8.9 – 1.20.1):
 *   before 1.19  renderClouds without quotes (true / fast / false) – a quoted value is not understood and the clouds
 *                stay on;
 *   before 1.16  „Grafika: Szybka / Ładna” is fancyGraphics (true / false), graphicsMode does not exist yet;
 *   before 1.14  useVbo (vertex buffers, off by default in 1.8) and fboEnable – both on: more frames, nothing looks
 *                different.
 * ao:true / ao:false is understood by every version (older ones keep a number there and read true as the highest).
 */
function forVersion(values, mcVersion) {
  const era = gameEra(mcVersion);
  const out = { ...values };
  if (era < 1900 && 'renderClouds' in out) out.renderClouds = unquote(out.renderClouds);
  if (era < 1600 && 'graphicsMode' in out) {
    out.fancyGraphics = out.graphicsMode === '0' ? 'false' : 'true';
    delete out.graphicsMode;
  }
  if (era < 1400) Object.assign(out, { useVbo: 'true', fboEnable: 'true' });
  return out;
}

/** What a preset writes on this monitor, in the keys of the instance's game version. */
function presetValues(preset, { refreshHz = null, mcVersion = null } = {}) {
  const p = OPTION_PRESETS[preset];
  if (!p) throw new Error('Nieznany preset grafiki.');
  return forVersion({ ...p.values, maxFps: String(maxFpsFor(preset, refreshHz)) }, mcVersion);
}

/** options.txt with some keys changed – every other line (key bindings, sounds…) stays as it was. */
function mergeOptions(text, values) {
  const lines = String(text ?? '').split(/\r?\n/).filter((l) => l.length);
  const seen = new Set();
  const out = lines.map((line) => {
    const i = line.indexOf(':');
    const key = i > 0 ? line.slice(0, i) : null;
    if (key && key in values) {
      seen.add(key);
      return `${key}:${values[key]}`;
    }
    return line;
  });
  for (const [k, v] of Object.entries(values)) if (!seen.has(k)) out.push(`${k}:${v}`);
  return `${out.join('\n')}\n`;
}

/**
 * Sodium for Minecraft 1.16 (0.2) keeps clouds and smooth lighting in its own file and ignores the game's switches –
 * a preset is written there too (later Sodium versions use the game's own settings). Only the two quality keys change;
 * a file Sodium has not made yet gets just them, the rest is filled in by Sodium with its defaults.
 */
function writeSodiumLegacy(instanceDir, values) {
  const file = path.join(instanceDir, 'config', 'sodium-options.json');
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err?.code !== 'ENOENT') return false; // a file Sodium cannot read either – left for Sodium to replace
    let mods = [];
    try {
      mods = fs.readdirSync(path.join(instanceDir, 'mods'));
    } catch {
      mods = [];
    }
    if (!mods.some((f) => /^sodium-fabric-/i.test(f) && f.endsWith('.jar'))) return false; // no Sodium here
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const clouds = unquote(values.renderClouds);
  data.quality = { ...(data.quality && typeof data.quality === 'object' ? data.quality : {}), enable_clouds: clouds !== 'false', smooth_lighting: markOf('ao', values.ao) === 'false' ? 'OFF' : 'HIGH' };
  if (clouds === 'fast') data.quality.cloud_quality = 'FAST';
  else if (clouds === 'true') data.quality.cloud_quality = 'DEFAULT';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return true;
}

/**
 * Writes a preset into an instance's options.txt; refreshHz: the monitor's refresh rate (for the frame limit),
 * mcVersion: the instance's game version (the keys it reads, see forVersion).
 */
function writeOptionsPreset(instanceDir, preset, { refreshHz = null, mcVersion = null } = {}) {
  const values = presetValues(preset, { refreshHz, mcVersion });
  const file = path.join(instanceDir, 'options.txt');
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : `lang:${gameEra(mcVersion) < 1100 ? 'pl_PL' : 'pl_pl'}\n`;
  fs.writeFileSync(file, mergeOptions(current, values));
  const era = gameEra(mcVersion);
  if (era >= 1600 && era < 1700) {
    try {
      writeSodiumLegacy(instanceDir, values);
    } catch {
      // Sodium keeps its own clouds this time – options.txt is written all the same
    }
  }
  return file;
}

/**
 * The graphics settings of an instance that decide its frame rate, read from options.txt:
 * { renderDistance, maxFps, vsync } – null without the file (the game was never started).
 */
function readGraphics(instanceDir) {
  let text;
  try {
    text = fs.readFileSync(path.join(instanceDir, 'options.txt'), 'utf8');
  } catch {
    return null;
  }
  const value = (key) => new RegExp(`^${key}:(.*)$`, 'm').exec(text)?.[1]?.trim() ?? null;
  const int = (key) => (/^\d+$/.test(value(key) ?? '') ? Number(value(key)) : null);
  const vsync = value('enableVsync');
  return { renderDistance: int('renderDistance'), maxFps: int('maxFps'), vsync: vsync === 'true' ? true : vsync === 'false' ? false : null };
}

// The keys that tell the presets apart and that nothing else of the launcher changes (the laptop mode has its own five).
const PRESET_MARKS = ['biomeBlendRadius', 'ao', 'mipmapLevels', 'entityDistanceScaling', 'renderClouds'];

/**
 * A value of options.txt as every game version means it: clouds with or without quotes (before 1.19 without), smooth
 * lighting as true / false or as the number older games write back (0 off, 1 minimum, 2 maximum).
 */
function markOf(key, value) {
  const v = unquote(value);
  if (key === 'ao') return v === '0' || v === 'false' ? 'false' : v === '1' || v === '2' || v === 'true' ? 'true' : v;
  return v;
}

/**
 * The graphics preset an options.txt was written from (values: Map key → value), or null when it is none of them –
 * told by the keys above, whatever the frame limit and the view distance say now. A game version writes only the keys
 * it knows: at least three of them have to be there, and every one that is has to match.
 */
function presetOfOptions(values) {
  for (const [name, preset] of Object.entries(OPTION_PRESETS)) {
    let seen = 0;
    let same = true;
    for (const key of PRESET_MARKS) {
      if (!values.has(key)) continue;
      seen += 1;
      if (markOf(key, values.get(key)) !== markOf(key, preset.values[key])) same = false;
    }
    if (same && seen >= 3) return name;
  }
  return null;
}

/**
 * The game's own video values – what Minecraft runs with when nobody has set anything (read from the game's code,
 * 1.21.1 and 26.4): VSync on, a 120 FPS limit, a view of 12 chunks, Fancy clouds. The launcher's mods do not change
 * them, so a new instance would play with VSync until the player picks a graphics preset.
 */
const GAME_VIDEO_DEFAULTS = { enableVsync: 'true', maxFps: '120', renderDistance: '12', simulationDistance: '12', renderClouds: '"true"', biomeBlendRadius: '2' };

/**
 * True when nobody has set the game's video settings yet: no graphics preset, and every key above missing (the game
 * was never started, or never saved its settings – it writes options.txt only when something is changed in its menu)
 * or still at the game's own value. One changed value is the player's choice, and then the settings stay as they are.
 */
function untouchedGraphics(values) {
  if (!Object.entries(GAME_VIDEO_DEFAULTS).every(([key, value]) => !values.has(key) || markOf(key, values.get(key)) === markOf(key, value))) return false;
  // Before 1.13 the game's own smooth lighting, mipmaps and clouds are the very marks of „Jakość” – there VSync and
  // the frame limit above tell them apart (every preset writes both). A file with a preset's marks and without them
  // is no game's own.
  return !(presetOfOptions(values) && !(values.has('enableVsync') && values.has('maxFps')));
}

/**
 * The preset the launcher puts in by itself (see untouchedGraphics): the one advised for the computer, but never one
 * with VSync – „Jakość” becomes „Zrównoważony”, and a player who wants VSync picks „Jakość” himself.
 */
const autoPreset = (advised) => (OPTION_PRESETS[advised]?.values.enableVsync === 'true' ? 'balanced' : OPTION_PRESETS[advised] ? advised : 'balanced');

/**
 * Windows: run Java on the high-performance GPU (the same switch as Settings → System → Display → Graphics). Windows
 * finds the entry by the program's full path written its own way – backslashes, no "." or ".." – so an own Java typed
 * as C:/Java/bin/javaw.exe is written as C:\Java\bin\javaw.exe.
 */
function setGpuPreference(javaPath, { platform = process.platform, run = execFile } = {}) {
  if (platform !== 'win32' || !javaPath) return Promise.resolve(false);
  const exe = path.win32.normalize(String(javaPath));
  return new Promise((resolve) => {
    run('reg', ['add', 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', '/v', exe, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f'], { windowsHide: true }, (err) => resolve(!err));
  });
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const n = i++;
        out[n] = await fn(items[n], n);
      }
    }),
  );
  return out;
}

/**
 * Looks a list of catalogue entries up on Modrinth for one instance:
 * [{ ...entry, available, installed, version: { id, projectId, number } | null, error? }].
 * `type` of an entry (mod by default; shader, resourcepack) decides which loaders are asked for – or its own
 * `loaders`, when it needs fewer (the shader packs of shaders.js: builds for Iris only).
 * Throws only when not a single lookup worked (no connection) – one mod failing never hides the rest.
 */
async function resolveMods({ modrinth, content, instance, items }) {
  const have = content.installedProjects(instance);
  let lastError = null;
  let answered = 0;
  /** Is the file of an installed project switched on? (a jar with „.disabled” is in the folder, but the game skips it) */
  const switchedOn = (projectId) => {
    const file = have.get(projectId);
    if (!file?.file || !content.folder) return true;
    try {
      return fs.existsSync(path.join(content.folder(instance, file.type ?? 'mod'), file.file));
    } catch {
      return true;
    }
  };
  const found = await mapLimit(items, 4, async (m) => {
    if (gated(m, instance)) return { ...m, available: false, version: null, installed: false, gated: true };
    if (m.since && gameEra(instance.mcVersion) < gameEra(m.since)) return { ...m, available: false, version: null, installed: false };
    if (m.until && gameEra(instance.mcVersion) >= gameEra(m.until)) return { ...m, available: false, version: null, installed: false };
    if (skippedOn(m, instance.mcVersion)) return { ...m, available: false, version: null, installed: false };
    const loaders = m.loaders ?? loadersFor(m.type ?? 'mod', instance.loader, instance.mcVersion);
    try {
      const version = pickVersion(await modrinth.versions(m.slug, { loaders, gameVersions: [instance.mcVersion] }), { mcVersion: instance.mcVersion, loaders });
      answered += 1;
      const installed = Boolean(version && have.has(version.project_id));
      return { ...m, available: Boolean(version), version: version ? { id: version.id, projectId: version.project_id, number: version.version_number } : null, installed, ...(installed && !switchedOn(version.project_id) && { off: true }) };
    } catch (err) {
      lastError = err;
      return { ...m, available: false, version: null, installed: false, error: true };
    }
  });
  // Entries that were never asked about (gated, outside their versions) say nothing about the connection.
  if (lastError && answered === 0) throw lastError;
  return found;
}

/**
 * Drops what should not be shown: a port (`insteadOf`) while one of the mods it stands in for exists, a mod whose
 * port is used instead, and ports / legacy mods that do not exist for this instance at all.
 */
function visibleMods(found) {
  // A mod whose lookup failed may well exist: its stand-in is not offered this time (both together crash the game).
  const unknown = new Set(found.filter((m) => m.error).map((m) => m.slug));
  // `gated`: a new mod on a version or loader its set was never started on – not offered and not listed as missing.
  found = found.filter((m) => !m.gated && !(m.insteadOf && m.insteadOf.some((s) => unknown.has(s))));
  const available = new Set(found.filter((m) => m.available).map((m) => m.slug));
  const replaced = new Set(found.filter((m) => m.available && m.insteadOf && !m.insteadOf.some((s) => available.has(s))).flatMap((m) => m.insteadOf));
  return found.filter((m) => {
    if (m.insteadOf?.some((s) => available.has(s))) return false;
    if (!m.available) return !(m.insteadOf || m.legacy || replaced.has(m.slug));
    return true;
  });
}

/**
 * Installs the available entries of a plan; returns { installed, skipped, warnings, missing, failed } – failed: the
 * names of mods that exist but could not be downloaded or looked up this time (worth another try).
 */
async function installPlanned({ content, modrinth, instance, mods, onProgress }) {
  const result = { installed: [], skipped: [], warnings: [], missing: [], failed: mods.filter((m) => m.error).map((m) => m.name), added: [] };
  // A mod's companions (Indium for Continuity on an older Sodium) go in right before it.
  const todo = mods.flatMap((m) => [...(m.companions ?? []), m]).filter((m) => m.available && !m.installed);
  let n = 0;
  for (const m of todo) {
    onProgress?.({ label: `Instalacja: ${m.name}`, done: n, total: todo.length });
    try {
      const r = await content.install(instance, { projectId: m.version.projectId, versionId: m.version.id, type: m.type ?? 'mod' });
      result.installed.push(...r.installed);
      result.skipped.push(...r.skipped);
      result.warnings.push(...r.warnings);
      // what went in, with the reason – the report after „Zoptymalizuj wszystko” is built from it
      if (r.installed.length) result.added.push({ slug: m.slug, name: m.name, why: m.why ?? '', tier: m.tier ?? null });
    } catch (err) {
      result.warnings.push(`${m.name}: ${err.message}`);
      result.failed.push(m.name);
    }
    n += 1;
    onProgress?.({ label: `Instalacja: ${m.name}`, done: n, total: todo.length });
  }
  // Modrinth knows for which game a mod is, not which Sodium it wants: what the loader would refuse is matched now.
  if (modrinth && ['fabric', 'quilt'].includes(instance.loader)) {
    const ours = new Set(mods.map((m) => m.slug));
    const fitted = await fit(instance, { content, modrinth, may: (item) => ours.has(item.slug) || isOurs(item) }).catch(() => null);
    for (const name of fitted?.off ?? []) {
      result.warnings.push(fitted.why[name] ? `Wyłączono ${name}, bo ${fitted.why[name]}. Wróci sam, gdy usuniesz tamten mod.` : `${name}: wyłączony, bo żadne wydanie nie pasuje do reszty modów w Minecrafcie ${instance.mcVersion}.`);
      result.installed = result.installed.filter((t) => t !== name);
      result.added = result.added.filter((m) => m.name !== name);
    }
  }
  result.missing = mods.filter((m) => !m.available && !m.error).map((m) => m.name);
  return result;
}

// „Arc” is two things: a card of its own (A380, B580, Pro A60) and the graphics inside the Core Ultra processors
// („Arc(TM) Graphics”, „Arc(TM) 140V GPU”) – those are the weak card of a laptop that has a GeForce beside them.
const ARC_INSIDE = /\barc\b(?!.*\b[ab]\d{2,3}m?\b)/;
const plainId = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
let oursById = null;
/** Is this installed mod one the launcher gives (the performance mods, Iris, „Ulepszenia gry”)? */
function isOurs(item) {
  oursById ??= new Set([...PERFORMANCE_MODS, ...GAME_EXTRAS, ...COMPANIONS].map((m) => plainId(m.slug)));
  return [item.slug, item.modId].some((k) => k && oursById.has(plainId(k)));
}

/**
 * Which mods of the catalogue are among `items` (the installed mods of an instance, as content.list() gives
 * them): their names, in the order of the list. Recognised by the Modrinth slug, the mod's own id or its name –
 * so mods added by hand count too. Used to remember what an FPS test ran with.
 */
function performanceModsIn(items) {
  const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const known = new Map();
  for (const m of PERFORMANCE_MODS) for (const k of [m.slug, m.name]) if (!known.has(plain(k))) known.set(plain(k), m.name);
  const out = [];
  for (const item of items ?? []) {
    const name = [item.slug, item.modId, item.title].map((k) => known.get(plain(k))).find(Boolean);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

function createOptimizer({ modrinth, content }) {
  /** Mods a pack brought or the player copied in get their Modrinth project first, so nothing is put in twice. */
  const identify = (instance) => Promise.resolve().then(() => content.identify?.(instance, 'mod')).catch(() => null);

  /**
   * What optimisation would do for an instance: { supported, mods: [{ slug, name, why, tier, available, installed,
   * version }] }. "Podstawowe" always; `turbo` adds the extras, `weak` what only „Słaby komp / laptop” has, `shaders`
   * adds Iris (Oculus on Forge). threads: how many the processor has – mods that need more are left out (the mode
   * asks for it: on two cores there is nowhere to move the work to); without: slugs something else does the work of.
   */
  async function plan(instance, { turbo = false, weak = false, shaders = false, threads = null, extras: wantExtras = false, only = null, without = [] } = {}) {
    // The page's „Ulepszenia gry” asks through the same call: { extras: true } → { supported, mods: [], groups } –
    // never mixed with the performance mods, so „Zoptymalizuj wszystko” cannot install one of them.
    if (wantExtras) return { mods: [], ...(await extras(instance)) };
    if (instance.loader === 'vanilla') return { supported: false, mods: [] };
    const wanted = PERFORMANCE_MODS.filter((m) => m.tier === 'core' || (turbo && m.tier === 'turbo') || (weak && m.tier === 'weak') || (shaders && m.tier === 'shaders')).filter((m) => (threads == null || !m.threads || threads >= m.threads) && !without.includes(m.slug));
    if (only) wanted.splice(0, wanted.length, ...PERFORMANCE_MODS.filter((m) => only.includes(m.slug))); // (what had no build for this game last time)
    // Mods that came with a modpack or were copied in by hand are not in the launcher's list yet: they are matched with
    // Modrinth first, so a second copy of a mod the pack already has is not put next to it. Best effort.
    await identify(instance);
    return { supported: true, mods: visibleMods(await resolveMods({ modrinth, content, instance, items: wanted })) };
  }

  /** Installs the available mods of a plan; returns { installed, skipped, warnings, missing }. */
  const installMods = (instance, planned, { onProgress } = {}) => installPlanned({ content, modrinth, instance, mods: planned.mods, onProgress });

  /**
   * „Ulepszenia gry” for an instance (extras.js): { supported, groups: [{ key, title, text, mods: [{ slug, name, why,
   * note?, available, installed, on, version, companions }] }] } – `on`: installed and switched on. On a game version
   * or loader the set was never started on: { supported: false, untested: true, started: { loaders, versions } }.
   */
  async function extras(instance) {
    if (instance.loader === 'vanilla') return { supported: false, groups: [] };
    // Offered only where the whole set was started for real: elsewhere the page says which versions those are.
    if (!startedLive(instance)) return { supported: false, untested: true, started: { loaders: [...LIVE_STARTS.loaders], versions: [...LIVE_STARTS.versions] }, groups: [] };
    await identify(instance);
    const found = await resolveMods({ modrinth, content, instance, items: [...GAME_EXTRAS, ...COMPANIONS].map((m) => ({ ...m, live: true })) });
    const helper = new Map(found.filter((m) => m.companion).map((m) => [m.slug, m]));
    const mods = visibleMods(found.filter((m) => !m.companion)).map((m) => ({ ...m, on: Boolean(m.installed && !m.off), companions: (m.with ?? []).map((slug) => helper.get(slug)).filter((c) => c?.available) }));
    return { supported: true, groups: EXTRA_GROUPS.map((g) => ({ ...g, mods: mods.filter((m) => m.group === g.key) })).filter((g) => g.mods.length) };
  }

  /**
   * Switches „Ulepszenia gry” on or off by slug: on → installed (with what it needs) or its switched-off file switched
   * on again; off → the file gets „.disabled” (it stays in Mody → Zainstalowane, nothing of its settings is lost).
   * Returns { installed, skipped, warnings, missing, failed, added, enabled: [names], disabled: [names] }.
   */
  async function setExtras(instance, { on = [], off = [] } = {}, { onProgress } = {}) {
    const planned = await extras(instance);
    if (planned.untested) throw new Error('Ulepszenia gry nie były jeszcze sprawdzone na tej wersji gry i tym loaderze.');
    if (!planned.supported) throw new Error('Mody wymagają loadera (Fabric, Quilt, NeoForge albo Forge) – zmień go w ustawieniach instancji.');
    const all = planned.groups.flatMap((g) => g.mods);
    const pick = (slugs) => all.filter((m) => [slugs].flat().includes(m.slug));
    const have = content.installedProjects(instance);
    const fileOf = (m) => (m.version ? have.get(m.version.projectId) : null);
    const enabled = [];
    const disabled = [];
    for (const m of pick(on).filter((x) => x.installed && x.off)) {
      const file = fileOf(m);
      if (file && content.setEnabled(instance, file.type ?? 'mod', file.file, true)) enabled.push(m.name);
    }
    const result = await installPlanned({ content, modrinth, instance, mods: pick(on).filter((m) => !m.installed), onProgress });
    for (const m of pick(off).filter((x) => x.on)) {
      const file = fileOf(m);
      if (file && content.setEnabled(instance, file.type ?? 'mod', file.file, false)) disabled.push(m.name);
    }
    return { ...result, enabled, disabled };
  }

  return { plan, installMods, extras, setExtras };
}

/**
 * What kind of graphics card this is, from its name(s): 'software' (no real GPU), 'integrated', 'dedicated',
 * 'highend' or 'unknown'. With several cards (laptops) the best one counts – the game runs on it.
 */
function classifyGpu(names) {
  const rank = ['unknown', 'software', 'integrated', 'dedicated', 'highend'];
  const one = (name) => {
    const s = String(name ?? '').toLowerCase().replace(/\((r|tm)\)/g, '');
    if (!s.trim()) return 'unknown';
    if (/swiftshader|llvmpipe|softpipe|basic render|software rasterizer/.test(s)) return 'software';
    if (ARC_INSIDE.test(s)) return 'integrated';
    if (/rtx\s*a?[2-9]\d{3}|gtx\s*1[06][78]0|rx\s*(5[67]\d\d|[679]\d{3})|\barc\b.*\b[ab][57]\d{2}\b|apple m\d.*(pro|max|ultra)/.test(s)) return 'highend';
    if (/geforce|nvidia|quadro|radeon\s*(rx|pro|r[579]|hd)|\barc\b|apple m\d/.test(s)) return 'dedicated';
    if (/intel|radeon|\bamd\b|mali|adreno|powervr|vega|iris|uhd|hd graphics/.test(s)) return 'integrated';
    return 'unknown';
  };
  return [names].flat().map(one).sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0] ?? 'unknown';
}

/**
 * Two graphics cards, a weak one built into the processor and a fast one (most gaming laptops): Windows decides
 * which one a program gets, and Java may still end up on the weak one.
 */
function hybridGpu(names) {
  const kinds = new Set([names].flat().filter(Boolean).map((n) => classifyGpu(n)));
  return kinds.has('integrated') && (kinds.has('dedicated') || kinds.has('highend'));
}

/**
 * The only graphics card is the one inside the processor (Radeon Graphics, Vega, Intel UHD / Iris): it has a few hundred megabytes of
 * its own and borrows the rest from the computer. A name we do not know counts as a real card – then nothing is decided for it.
 */
function onlyCardInside(names) {
  const kinds = [names].flat().filter(Boolean).map((n) => classifyGpu(n)).filter((k) => k !== 'software');
  return kinds.length > 0 && kinds.every((k) => k === 'integrated');
}

/** One sentence on the frame limit a preset sets on this monitor. */
function frameLimitText(preset, refreshHz) {
  const shown = refreshRate(refreshHz);
  const limit = maxFpsFor(preset, refreshHz);
  if (preset === 'quality') return `VSync trzyma FPS równo z odświeżaniem monitora${shown ? ` (${shown} Hz)` : ''} – obraz bez rozrywania.`;
  if (preset === 'fps') return 'Bez limitu klatek – najmniejsze opóźnienie, ważne w PvP.';
  if (!shown) return `Limit klatek: ${limit} FPS.`;
  if (limit >= 260) return `Bez limitu klatek – Twój monitor (${shown} Hz) pokaże wszystkie.`;
  if (limit === shown) return `Limit klatek: ${limit} FPS – tyle pokazuje Twój monitor (${shown} Hz), więcej tylko grzałoby komputer.`;
  if (limit > shown) return `Limit klatek: ${limit} FPS – monitor pokazuje ${shown} Hz, a zapas klatek zmniejsza opóźnienie; bez limitu karta pracowałaby na darmo.`;
  return `Limit klatek: ${limit} FPS – słabszy komputer ma zapas na równe klatki.`;
}

/** A computer „Słaby komp / laptop” is made for: little memory, few threads, or no graphics card of its own. */
function weakComputer({ totalMem, cpuCores = 4, gpu = null }) {
  return totalMem / GB <= 8.5 || cpuCores <= 4 || ['integrated', 'software'].includes(classifyGpu(gpu));
}

const gbText = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0).replace('.', ',')} GB` : `${mb} MB`);

/**
 * Advice for the Optimisation tab, from the computer and the instance:
 * { memoryMb, jvmPreset, optionsPreset, turbo, gpuClass, reasons: [{ key, title, text }] } – `reasons` is what the
 * "Dlaczego?" window shows, in plain words. `turbo` = the computer is strong enough for the Turbo mods.
 */
function recommend({ totalMem, cpuCores = 4, javaMajor = 21, gpu = null, refreshHz = null }, instance, modCount = 0) {
  const memoryMb = recommendMemory(totalMem, { modCount, loader: instance.loader });
  const ram = totalMem / GB;
  const ramText = `${Math.round(ram)} GB`;
  const gpuClass = classifyGpu(gpu);
  const modded = instance.loader !== 'vanilla';
  const zgc = smoothFits({ javaMajor, memoryMb, cpuCores, modCount });

  let optionsPreset = 'balanced';
  let optionsWhy = 'Twój komputer spokojnie uciągnie ładną grafikę przy wysokim FPS.';
  if (ram <= 4.5 || cpuCores <= 2 || gpuClass === 'software') {
    optionsPreset = 'low';
    optionsWhy = gpuClass === 'software' ? 'Nie widzę karty graficznej (gra rysuje na samym procesorze) – wybrałem najlżejsze ustawienia.' : ram <= 4.5 ? `Masz ${ramText} pamięci – najlżejsze ustawienia zostawią grze zapas.` : 'Procesor ma mało rdzeni – najlżejsze ustawienia dadzą płynną grę.';
  } else if (ram <= 8.5 || cpuCores <= 4 || gpuClass === 'integrated') {
    optionsPreset = 'fps';
    optionsWhy = gpuClass === 'integrated' ? 'Masz zintegrowaną kartę graficzną – szybka grafika i krótszy zasięg widzenia dadzą dużo więcej FPS.' : ram <= 8.5 ? `Przy ${ramText} pamięci lepiej postawić na płynność niż na efekty.` : 'Przy 4 wątkach procesora lepiej postawić na płynność niż na efekty.';
  } else if (gpuClass === 'highend' && ram >= 15 && cpuCores >= 8) {
    // „Jakość” has VSync: on a laptop's 60 Hz screen one late frame drops the game straight to 30 FPS, then to 20 –
    // and a laptop with two cards may run the game on the weak one. „Zrównoważony” has no VSync.
    if (hybridGpu(gpu)) {
      optionsPreset = 'balanced';
      optionsWhy = 'Mocna karta graficzna w laptopie z dwiema kartami – „Zrównoważony” jest ładny i bez VSync, więc FPS nie spadnie skokami do 30, gdy gra na chwilę nie nadąży za ekranem.';
    } else {
      optionsPreset = 'quality';
      optionsWhy = 'Mocna karta graficzna, dużo pamięci i rdzeni – możesz grać z pełnymi efektami i dalekim widokiem.';
    }
  }

  // The Turbo mods spread chunk work over many cores – on a weak processor they would only get in the way.
  // They stay the player's choice (some are test builds): `turbo` only says whether the computer is up to them.
  const turbo = modded && cpuCores >= 6 && ram >= 7.5;

  const reasons = [
    {
      key: 'memory',
      title: `Pamięć: ${gbText(memoryMb)}`,
      text: `Masz ${ramText} pamięci${modded ? ` i ${modCount} ${modCount === 1 ? 'mod' : 'modów'} w instancji` : ''}. Gra dostanie ${gbText(memoryMb)} – nigdy więcej niż połowę, bo system, Discord i przeglądarka też jej potrzebują, a zbyt duża pamięć spowalnia Javę.`,
    },
    {
      key: 'jvm',
      title: zgc ? 'Flagi Javy: zalecane (ZGC)' : 'Flagi Javy: zalecane (G1GC)',
      text: zgc
        ? `Twój procesor ma ${cpuCores} wątków, a gra dostaje ${gbText(memoryMb)} pamięci – ZGC sprząta ją w tle, więc gra się przy tym nie zatrzymuje. Ta instancja działa na Javie ${javaMajor}.`
        : zgcSupported(javaMajor)
          ? 'Dostrojony G1GC: krótkie przerwy na sprzątanie pamięci. Na tym komputerze to lepsze niż ZGC, które potrzebuje co najmniej 6 wątków procesora i 4 GB pamięci dla gry, a z wieloma modami jeszcze więcej.'
          : `Dostrojony G1GC: krótkie przerwy na sprzątanie pamięci. Flagi są dobrane do Javy ${javaMajor}, na której działa ta instancja.`,
    },
    { key: 'options', title: `Grafika: ${OPTION_PRESETS[optionsPreset].label}`, text: `${optionsWhy} ${frameLimitText(optionsPreset, refreshHz)}` },
  ];
  if (modded) {
    reasons.push({
      key: 'mods',
      title: 'Mody: zestaw podstawowy',
      text: turbo
        ? `Sprawdzone mody, bezpieczne dla każdego komputera. Twój procesor ma ${cpuCores} wątków, więc możesz też włączyć dodatki Turbo (przełącznik przy liście modów) – szybciej wczytują świat.`
        : 'Sprawdzone mody, bezpieczne dla każdego komputera. Dodatki Turbo polecam dopiero od 6 wątków procesora i 8 GB pamięci.',
    });
  }
  return { memoryMb, jvmPreset: 'recommended', optionsPreset, turbo, gpuClass, reasons };
}

module.exports = { createOptimizer, resolveMods, disableCrashing, retireMods, RETIRED_MODS, isOurs, visibleMods, installPlanned, performanceModsIn, mergeOptions, writeOptionsPreset, readGraphics, presetOfOptions, untouchedGraphics, autoPreset, GAME_VIDEO_DEFAULTS, presetValues, forVersion, gameEra, maxFpsFor, refreshLimit, setGpuPreference, recommend, classifyGpu, hybridGpu, onlyCardInside, weakComputer, PERFORMANCE_MODS, OPTION_PRESETS, TIERS, LIVE_STARTS, startedLive };
