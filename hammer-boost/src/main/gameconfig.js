'use strict';

/**
 * Graphics of Fortnite in one click – in the very file the game keeps its own settings in (GameUserSettings.ini), with a copy of the player's
 * file kept first. Only lines the game has written there itself are changed; nothing is added, so a new version of the game cannot be confused.
 */

const fs = require('node:fs');
const path = require('node:path');

const OFF = 'False';
const LOW = { 'sg.ShadowQuality': 0, 'sg.GlobalIlluminationQuality': 0, 'sg.ReflectionQuality': 0, 'sg.PostProcessQuality': 0, 'sg.EffectsQuality': 0, 'sg.FoliageQuality': 0, 'sg.ShadingQuality': 0, 'sg.AntiAliasingQuality': 0 };
const COMMON = { bMotionBlur: OFF, bUseVSync: OFF, bUseDynamicResolution: OFF, bRayTracing: OFF, bShowGrass: OFF };
const PRESETS = {
  fps: { name: 'Maks. FPS', what: 'Wszystko na minimum, bliski zasięg. Do turniejów i na słaby komputer.', values: { ...LOW, ...COMMON, bUseNanite: OFF, 'sg.TextureQuality': 0, 'sg.ViewDistanceQuality': 0 } },
  sharp: { name: 'Ostro i płynnie', what: 'Cienie i efekty wyłączone, ale tekstury i zasięg takie, żeby dobrze widzieć.', values: { ...LOW, ...COMMON, bUseNanite: OFF, 'sg.TextureQuality': 2, 'sg.ViewDistanceQuality': 2 } },
};

/** Changes only what is there; keeps the order, the empty lines and the ends of lines. → { text, changed: [{ key, from, to }] } */
function change(text, values) {
  const want = new Map(Object.entries(values).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const changed = [];
  const out = String(text).replace(/^([^\r\n=;[]+)=([^\r\n]*)/gm, (line, k, v) => {
    const to = want.get(k.trim().toLowerCase());
    if (to === undefined || v.trim().toLowerCase() === to.toLowerCase()) return line;
    changed.push({ key: k.trim(), from: v.trim(), to });
    return `${k}=${to}`;
  });
  return { text: out, changed };
}

function createGameConfig({ dir, env = process.env, running = async () => false }) {
  const file = () => path.join(env.LOCALAPPDATA ?? '', 'FortniteGame', 'Saved', 'Config', 'WindowsClient', 'GameUserSettings.ini');
  const copy = path.join(dir, 'fortnite-przed.ini');
  const state = () => ({ there: fs.existsSync(file()), copy: fs.existsSync(copy), presets: Object.entries(PRESETS).map(([id, p]) => ({ id, name: p.name, what: p.what })) });
  async function free() {
    if (!fs.existsSync(file())) throw new Error('Uruchom Fortnite choć raz, żeby gra zapisała swoje ustawienia.');
    if (await running('fortniteclient-win64-shipping.exe')) throw new Error('Najpierw zamknij Fortnite. Gra przy wyjściu zapisuje swoje ustawienia od nowa.');
  }
  async function apply(id) {
    const p = PRESETS[id];
    if (!p) throw new Error('Nie ma takiego zestawu.');
    await free();
    const before = fs.readFileSync(file(), 'utf8');
    const r = change(before, p.values);
    if (r.changed.length) {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(copy)) fs.writeFileSync(copy, before); // (the player's own, from before the first time)
      try {
        fs.writeFileSync(file(), r.text);
      } catch (err) {
        throw new Error(/EPERM|EACCES/.test(err.code) ? 'Plik ustawień Fortnite jest „Tylko do odczytu”. Odznacz to we właściwościach pliku.' : err.message);
      }
    }
    return { changed: r.changed.length, ...state() };
  }
  async function restore() {
    await free();
    if (!fs.existsSync(copy)) throw new Error('Nie ma czego przywracać.');
    fs.copyFileSync(copy, file());
    fs.rmSync(copy, { force: true });
    return state();
  }
  return { state, apply, restore };
}

module.exports = { createGameConfig, change, PRESETS };
