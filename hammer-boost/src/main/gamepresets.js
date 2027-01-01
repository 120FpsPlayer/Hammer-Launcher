'use strict';

const OFF = 'False';
const LOW = { 'sg.ShadowQuality': 0, 'sg.GlobalIlluminationQuality': 0, 'sg.ReflectionQuality': 0, 'sg.PostProcessQuality': 0, 'sg.EffectsQuality': 0, 'sg.FoliageQuality': 0, 'sg.ShadingQuality': 0, 'sg.AntiAliasingQuality': 0 };
const COMMON = { bMotionBlur: OFF, bUseVSync: OFF, bUseDynamicResolution: OFF, bRayTracing: OFF, bShowGrass: OFF, bUseNanite: OFF };
module.exports = [
  {
    game: 'fortnite', name: 'Fortnite',
    files: [{ format: 'ini', at: (p) => p.local && `${p.local}\\FortniteGame\\Saved\\Config\\WindowsClient\\GameUserSettings.ini` }],
    presets: {
      fps: { name: 'Maks. FPS', what: 'Wszystko na minimum, bliski zasięg. Do turniejów i na słaby komputer.', values: { ...LOW, ...COMMON, 'sg.TextureQuality': 0, 'sg.ViewDistanceQuality': 0 } },
      sharp: { name: 'Ostro i płynnie', what: 'Cienie i efekty wyłączone, ale tekstury i zasięg takie, żeby dobrze widzieć.', values: { ...LOW, ...COMMON, 'sg.TextureQuality': 2, 'sg.ViewDistanceQuality': 2 } },
    },
    scale: { key: 'sg.ResolutionQuality', from: Number, to: (n) => n },
  },
];
