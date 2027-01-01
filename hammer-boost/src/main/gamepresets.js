'use strict';

/**
 * Graphics of games in one click: which file, which lines, what stands there for „Maks. FPS” and for „Ostro i płynnie”.
 *
 * The rules of this list:
 *   - only options the game's own menu has, with values the menu can set – never hidden ones that take away walls, grass or shadows others see;
 *   - key names and values come from real files (checked on 1 January 2027 against some 900 public ones, test/gamefiles.test.js keeps a piece of each);
 *   - a game whose maker forbids touching its files is not here: PUBG and Marvel Rivals say so in their rules, Apex and ARC Raiders are not clear about it,
 *     Valorant keeps its settings on its own server.
 *
 * files: [{ name, format, at(places) → path(s) with * for folders that differ, all: every match (games that keep a file twice), only: [from, to] the part that counts }]
 * presets.<id>.values: { key: value } (or { <file name>: { … } }). scale: the 3D resolution in percent, where a game has one of its own. gives: measured, with where.
 */

const two = (fps, sharp, words = {}) => ({
  fps: { name: 'Maks. FPS', what: words.fps ?? 'Wszystko, co kosztuje klatki, na minimum. Do turniejów i na słabszy komputer.', values: fps },
  sharp: { name: 'Ostro i płynnie', what: words.sharp ?? 'Drogie efekty wyłączone, ale tekstury i zasięg takie, żeby dobrze widzieć.', values: sharp },
});
/**
 * Both sets share most values: { key: both } or { key: [fps, sharp] } (undefined = leave as it is). „Maks. FPS” never raises what a player has lower already –
 * except options where a higher number is the faster one (`up`).
 */
const atMost = (n) => (now) => (/^-?\d+(\.\d+)?$/.test(now) && Number(now) <= n ? undefined : n);
const pair = (all, words, up = []) => {
  const of = (i) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, Array.isArray(v) ? v[i] : v]).filter(([, v]) => v !== undefined));
  const fps = Object.fromEntries(Object.entries(of(0)).map(([k, v]) => [k, typeof v === 'number' && !up.includes(k.replace(/^.*[./]/, '')) ? atMost(v) : v]));
  return two(fps, of(1), words);
};
const video = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [`setting.${k}`, v]));
const NO = 'False';

module.exports = [
  {
    game: 'fortnite', name: 'Fortnite', gives: 'Cienie, oświetlenie i zasięg to największe koszty w tej grze.',
    files: [{ format: 'ini', at: (p) => p.local && `${p.local}\\FortniteGame\\Saved\\Config\\WindowsClient\\GameUserSettings.ini` }],
    presets: pair({
      'sg.ShadowQuality': 0, 'sg.GlobalIlluminationQuality': 0, 'sg.ReflectionQuality': 0, 'sg.PostProcessQuality': 0, 'sg.EffectsQuality': 0, 'sg.FoliageQuality': 0, 'sg.ShadingQuality': 0, 'sg.LandscapeQuality': 0,
      'sg.AntiAliasingQuality': 0, DesiredGlobalIlluminationQuality: 0, DesiredReflectionQuality: 0, bMotionBlur: NO, bUseVSync: NO, bUseDynamicResolution: NO, bRayTracing: NO, bShowGrass: NO, bUseNanite: NO, bEnableDLSSFrameGeneration: NO,
      LatencyTweak2: 2, 'sg.TextureQuality': [0, 2], 'sg.ViewDistanceQuality': [0, 2], PreferredFeatureLevel: ['es31', undefined], PreferredRHI: ['dx12', undefined], MeshQuality: [0, undefined],
    }, { fps: 'Tryb „Wydajność” i wszystko na minimum. Do turniejów i na słaby komputer.' }, ['LatencyTweak2']),
    scale: { key: 'sg.ResolutionQuality', from: Number, to: (n) => n },
  },
  {
    game: 'cs2', name: 'Counter-Strike 2', gives: 'Zmierzone w CS2: bardzo wysokie cienie −10% FPS, cząsteczki −10%, MSAA 8x −12%.',
    files: [{ format: 'kv', at: (p) => p.steam && `${p.steam}\\userdata\\*\\730\\local\\cfg\\cs2_video.txt` }],
    presets: pair(video({
      mat_vsync: 0, msaa_samples: [0, 4], r_csgo_cmaa_enable: 0, videocfg_shadow_quality: [0, 1], videocfg_dynamic_shadows: [undefined, 1], videocfg_texture_detail: [0, 1], r_texturefilteringquality: [2, 5], shaderquality: 0,
      videocfg_particle_detail: 0, videocfg_ao_detail: 0, videocfg_hdr_detail: [3, -1], videocfg_fsr_detail: 0,
    }), { sharp: 'MSAA 4x i średnie cienie, żeby wrogów było dobrze widać. Reszta na minimum.' }, ['videocfg_hdr_detail']),
  },
  {
    game: 'cod', name: 'Call of Duty',
    files: [
      { format: 'cod', all: true, at: (p) => [p.local && `${p.local}\\Activision\\Call of Duty\\players`, p.docs && `${p.docs}\\Call of Duty\\players`].filter(Boolean).flatMap((d) => ['txt', 'txt0', 'txt1'].map((x) => `${d}\\s.1.0.cod*.${x}`)) },
    ],
    presets: pair({
      VSync: 'disabled', VSyncInMenu: 'disabled', NvidiaReflex: 'Enabled + boost', ShadowQuality: ['Very_Low', 'Low'], ScreenSpaceShadowQuality: 'Off', SSRQuality: 'Off', AmbientLightingQuality: 'Off', WeatherGridVolumesQuality: 'Off', WaterCausticsMode: 'Off',
      VolumetricQuality: 'QUALITY_LOW', ParticleQuality: ['very low', 'low'], ModelQuality: ['Low Quality', 'Medium Quality'], DeferredPhysics: 'Low Quality', TerrainQuality: ['Very Low', 'Low'], ShaderQuality: ['Low', 'Medium'], Tessellation: '0_Off',
      TextureFilter: ['aniso 2x', 'aniso 8x'], PersistentDamageLayer: 'false', WaterWaveWetness: 'false', DepthOfField: 'false', MotionBlur: 'Off',
    }),
    scale: { key: 'ResolutionMultiplier', from: Number, to: (n) => n },
    note: 'Gra może przy następnym starcie jeszcze raz ułożyć shadery. To mija samo.',
  },
  {
    game: 'bf6', name: 'Battlefield 6', gives: 'Najwięcej kosztują cienie słońca, oświetlenie i odbicia.',
    files: [{ format: 'space', all: true, at: (p) => p.docs && ['', '\\steam', '\\ea', '\\epic'].map((x) => `${p.docs}\\Battlefield 6\\settings${x}\\PROFSAVE*_profile`) }],
    presets: pair(Object.fromEntries(Object.entries({
      OverallGraphicsQuality: 6, TextureQuality: [0, 1], TextureFiltering: [0, 2], MeshQuality: [0, 2], SunShadowQuality: [0, 1], UndergrowthQuality: 0, EffectsQuality: 0, VolumetricQuality: 0, LightingQuality: 0, LocalLightShadowQuality: 0, ReflectionQuality: 0,
      ScreenSpaceReflections: 0, PostProcessQuality: 0, AmbientOcclusion: 0, ShadowFiltering: 0, TerrainQuality: [0, 1], SignificanceQuality: [0, 1], MotionBlurWorld: 0, MotionBlurWeapon: 0, WeaponDOF: 0, FilmGrain: 0, ChromaticAberration: 0, Vignette: 0, VSyncMode: 0,
      NvidiaLowLatency: 2,
    }).map(([k, v]) => [`GstRender.${k}`, v])), {}, ['OverallGraphicsQuality', 'NvidiaLowLatency']),
  },
  {
    game: 'r6', name: 'Rainbow Six Siege',
    files: [{ format: 'ini', at: (p) => p.docs && `${p.docs}\\My Games\\Rainbow Six - Siege\\*\\GameSettings.ini` }],
    presets: pair({
      VSync: 0, NVReflex: 2, OverallQualityLevelName: 'Custom', 'CUSTOM_QUALITY/Texture': [0, 2], 'CUSTOM_QUALITY/Shadow': 1, 'CUSTOM_QUALITY/Geometry': [0, 3], 'CUSTOM_QUALITY/Lighting': 0, 'CUSTOM_QUALITY/Reflection': 0, 'CUSTOM_QUALITY/VFX': 0,
      'CUSTOM_QUALITY/AO': 0, 'CUSTOM_QUALITY/LensEffects': 0, 'CUSTOM_QUALITY/DOF': 0, 'CUSTOM_QUALITY/TextureFiltering': [0, 4],
    }, { fps: 'Wszystko na minimum poza cieniami. Zostają na średnich, bo cień zdradza wroga za rogiem.' }, ['NVReflex', 'Shadow']),
  },
  {
    game: 'cyberpunk', name: 'Cyberpunk 2077', gives: 'Zmierzone: same odbicia, mgła, chmury i lustra na średnie dały +36% FPS.',
    files: [{ format: 'named', at: (p) => p.local && `${p.local}\\CD Projekt Red\\Cyberpunk 2077\\UserSettings.json` }],
    presets: pair({
      RayTracing: 'false', RayTracedPathTracing: 'false', MotionBlur: 'Off', ScreenSpaceReflectionsQuality: ['Off', 'Low'], VolumetricFogResolution: ['Low', 'Medium'], VolumetricCloudsQuality: ['Off', 'Medium'], AmbientOcclusion: ['Off', 'Low'],
      LocalShadowsQuality: ['Low', 'Medium'], ShadowMeshQuality: ['Low', 'Medium'], CascadedShadowsRange: ['Low', 'Medium'], CascadedShadowsResolution: ['Low', 'Medium'], MirrorQuality: ['Low', 'Medium'], SubsurfaceScatteringQuality: ['Low', 'Medium'], DistantShadowsResolution: 'Low',
      MaxDynamicDecals: 'Low', ContactShadows: 'false', CrowdDensity: ['Low', 'Medium'], TextureQuality: [(now) => (/low/i.test(now) ? undefined : 'Medium'), 'High'], ReflexMode: 'Enabled',
    }, { sharp: 'Bez ray tracingu, reszta na średnich. Dużo więcej FPS, a miasto dalej wygląda świetnie.' }),
  },
  {
    game: 'gta5', name: 'GTA V',
    files: [
      { name: 'legacy', format: 'xmlval', at: (p) => p.docs && `${p.docs}\\Rockstar Games\\GTA V\\settings.xml` },
      { name: 'enhanced', format: 'xmlval', only: ['<graphics>', '</graphics>'], at: (p) => p.docs && `${p.docs}\\Rockstar Games\\GTAV Enhanced\\settings.xml` },
      { name: 'fivem', format: 'xmlval', at: (p) => p.roaming && `${p.roaming}\\CitizenFX\\gta5_settings.xml` },
    ],
    presets: pair({
      ShadowQuality: 1, ReflectionQuality: [0, 1], GrassQuality: 0, PostFX: 0, ParticleQuality: 0, WaterQuality: 0, ShaderQuality: [0, 1], TextureQuality: [0, 1], Tessellation: 0, Shadow_SoftShadows: 0, MSAA: 0, ReflectionMSAA: 0, SSAO: 0, AnisotropicFiltering: [0, 16],
      UltraShadows_Enabled: 'false', Shadow_LongShadows: 'false', LodScale: [0, 0.5], CityDensity: [0, 0.5], MaxLodScale: 0, MotionBlurStrength: 0, VSync: 0, Raytracing_Enabled: 'false',
    }, { fps: 'Trawa, cienie, woda i odbicia na minimum. Działa też w FiveM.' }),
  },
  {
    game: 'lol', name: 'League of Legends',
    files: [{ format: 'ini', at: (p) => p.dir && [`${p.dir}\\Config\\game.cfg`, `${p.dir}\\..\\Config\\game.cfg`] }],
    presets: pair({ ShadowQuality: 0, CharacterQuality: [0, 2], EnvironmentQuality: [0, 1], EffectsQuality: [0, 2], EnableFXAA: 0, WaitForVerticalSync: 0, EnableHUDAnimations: 0, EnableGrassSwaying: 0 }),
    note: 'Gdy w meczu zobaczysz stare ustawienia, zmień w menu gry cokolwiek i zapisz: League trzyma kopię na swoim serwerze.',
  },
  {
    game: 'dota2', name: 'Dota 2',
    files: [{ format: 'kv', at: (p) => p.steam && `${p.steam}\\userdata\\*\\570\\local\\cfg\\video.txt` }],
    presets: (() => {
      const off = (now) => (/^(true|false)$/i.test(now) ? 'false' : 0);
      const on = (now) => (/^(true|false)$/i.test(now) ? 'true' : 1);
      return pair(video({
        cl_globallight_shadow_mode: [0, 1], cl_particle_fallback_base: [4, 2], r_texture_stream_mip_bias: [2, 0], dota_cheap_water: on, r_ssao: off, r_deferred_height_fog: off, r_deferred_additive_pass: off, r_deferred_specular_bloom: off, dota_ambient_creatures: off,
        dota_ambient_cloth: off, r_dota_allow_wind_on_trees: off, r_dota_allow_parallax_mapping: off, mat_vsync: off, r_low_latency: 1,
      }), {}, ['cl_particle_fallback_base', 'r_texture_stream_mip_bias', 'r_low_latency']);
    })(),
  },
  {
    game: 'tarkov', name: 'Escape from Tarkov',
    files: [{ format: 'json', at: (p) => p.roaming && `${p.roaming}\\Battlestate Games\\Escape from Tarkov\\Settings\\Graphics.ini` }],
    presets: pair({
      ShadowsQuality: [0, 1], TextureQuality: [1, 2], Ssao: 'Off', SSR: 'Off', VolumetricLight: 'Off', CloudsQuality: 'Low', GrassShadow: 'false', ChromaticAberrations: 'false', Noise: 'false', ZBlur: 'false', VSync: 'false', HighQualityColor: 'false', ShadowDistance: [40, 60],
      NVidiaReflex: 'OnAndBoost',
    }),
  },
  {
    game: 'rust', name: 'Rust', gives: 'Zmierzone na średnim komputerze: cienie −20 FPS, woda −15, odbicia −12.',
    files: [{ format: 'space', at: (p) => p.dir && `${p.dir}\\cfg\\client.cfg` }],
    presets: pair({
      'graphics.vsync': 0, 'graphicssettings.shadowqualitypreset': [0, 1], 'graphics.shadowlights': 1, 'water.quality': 0, 'water.reflections': 0, 'grass.quality': 0, 'decor.quality': 0, 'particle.quality': 0, 'effects.ao': NO, 'effects.bloom': NO, 'effects.shafts': NO,
      'effects.motionblur': NO, 'effects.lensdirt': NO, 'effects.vignet': NO, 'graphics.reflexmode': 2,
    }, {}, ['reflexmode']),
  },
  {
    game: 'roblox', name: 'Roblox',
    files: [{ format: 'xmlname', at: (p) => p.local && `${p.local}\\Roblox\\GlobalBasicSettings_13.xml` }],
    presets: pair({ FramerateCap: 240, SavedQualityLevel: [1, 4] }, { fps: 'Limit 240 zamiast 60 FPS i najniższa grafika.', sharp: 'Limit 240 zamiast 60 FPS i niska grafika, ale z cieniami.' }, ['FramerateCap']),
  },
  {
    game: 'rocketleague', name: 'Rocket League',
    files: [{ format: 'ini', at: (p) => p.docs && `${p.docs}\\My Games\\Rocket League\\TAGame\\Config\\TASystemSettings.ini` }],
    presets: pair(Object.fromEntries(Object.entries({
      DynamicShadows: NO, LightEnvironmentShadows: NO, AmbientOcclusion: NO, Bloom: NO, bAllowLightShafts: NO, LensFlares: NO, DepthOfField: NO, MotionBlur: NO, UseVsync: NO, bAllowHighQualityMaterials: [NO, 'True'],
    }).map(([k, v]) => [`SystemSettings/${k}`, v]))),
    note: 'Część ustawień Rocket League trzyma w zapisie konta, więc zajrzyj potem do Ustawienia → Wideo.',
  },
];
