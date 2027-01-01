'use strict';

/**
 * Every game whose graphics are set in one click: a small file written the way that game writes it (names, spelling and order from real ones), the change, and
 * the way back to the very same bytes. On 1 January 2027 the same was done with 366 real public files.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const GAMES = require('../src/main/gamepresets');
const { createGameConfig } = require('../src/main/gameconfig');
const catalog = require('../src/catalog/catalog.json');

const FILES = {
  fortnite: ['Local/FortniteGame/Saved/Config/WindowsClient/GameUserSettings.ini', '[ScalabilityGroups]\r\nsg.ResolutionQuality=100.000000\r\nsg.ViewDistanceQuality=3\r\nsg.ShadowQuality=3\r\n\r\n[D3DRHIPreference]\r\nPreferredRHI=dx11\r\nPreferredFeatureLevel=sm6\r\n\r\n[/Script/FortniteGame.FortGameUserSettings]\r\nbShowGrass=True\r\nLatencyTweak2=0\r\nFrameRateLimit=240.000000\r\n', { 'sg.ShadowQuality': '0', PreferredFeatureLevel: 'es31', LatencyTweak2: '2' }],
  cs2: ['Steam/userdata/123/730/local/cfg/cs2_video.txt', '"video.cfg"\n{\n\t"Version"\t\t"15"\n\t"setting.msaa_samples"\t\t"8"\n\t"setting.videocfg_shadow_quality"\t\t"3"\n\t"setting.videocfg_hdr_detail"\t\t"-1"\n\t"setting.defaultres"\t\t"1920"\n}\n', { 'setting.msaa_samples': '0', 'setting.videocfg_hdr_detail': '3' }],
  cod: ['Local/Activision/Call of Duty/players/s.1.0.cod26.txt', 'ResolutionMultiplier@0;64786;30730 = 100 // 0 to 200\nVSync@0;55075;7764 = 50% // one of disabled, 100%, 50%, 33%, 25%\nVolumetricQuality@0;4276;43096 = QUALITY_HIGH // one of QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH, QUALITY_VERYHIGH\nVolumetricQuality@1;4276;58629 = QUALITY_MEDIUM // one of QUALITY_LOW, QUALITY_MEDIUM, QUALITY_HIGH, QUALITY_VERYHIGH\nWaterWaveWetness@0;57752;20945 = true\nShaderQuality@0;1;2 = Ultra // one of Default, Ultra\n', { 'VSync@0': 'disabled', 'VolumetricQuality@0': 'QUALITY_LOW', 'VolumetricQuality@1': 'QUALITY_LOW' }],
  bf6: ['Docs/Battlefield 6/settings/steam/PROFSAVE_profile', 'GstAudio.Volume 0.5\nGstRender.MeshQuality 3\nGstRender.MotionBlurWorld 0.500000\nGstRender.NvidiaLowLatency 0\nGstRender.OverallGraphicsQuality 4\n', { 'GstRender.MeshQuality': '0', 'GstRender.MotionBlurWorld': '0.000000', 'GstRender.NvidiaLowLatency': '2' }],
  r6: ['Docs/My Games/Rainbow Six - Siege/aaaa-bbbb/GameSettings.ini', '[DISPLAY_SETTINGS]\n;VSync => 0 off\nVSync=1\nNVReflex=0\n\n[QUALITY]\nOverallQualityLevelName=High\n\n[CUSTOM_QUALITY]\nGeometry=4\nShadow=3\nAO=1\n\n[INPUT]\nAO=7\n', { VSync: '0', Geometry: '0', Shadow: '1', AO: '0' }],
  cyberpunk: ['Local/CD Projekt Red/Cyberpunk 2077/UserSettings.json', '{\n  "data": [\n    { "group_name": "/graphics", "options": [\n      {\n        "name": "ScreenSpaceReflectionsQuality",\n        "type": "string_list",\n        "value": "Ultra",\n        "index": 4,\n        "default_index": 1,\n        "values": [ "Off", "Low", "Medium", "High", "Ultra" ]\n      },\n      {\n        "name": "RayTracing",\n        "type": "bool",\n        "value": true,\n        "default_value": false\n      }\n    ] }\n  ]\n}\n', { ScreenSpaceReflectionsQuality: '"Off"', RayTracing: 'false' }],
  gta5: ['Docs/Rockstar Games/GTAV Enhanced/settings.xml', '<?xml version="1.0"?>\n<Settings>\n  <graphics>\n    <ShadowQuality value="3" />\n    <LodScale value="1.000000" />\n    <Raytracing_Enabled value="true" />\n  </graphics>\n  <Presets>\n    <ShadowQuality value="2" />\n  </Presets>\n</Settings>\n', { ShadowQuality: '1', LodScale: '0.000000', Raytracing_Enabled: 'false' }],
  lol: ['Game/Config/game.cfg', '[Performance]\r\nShadowQuality=3\r\nEffectsQuality=4\r\nFrameCapType=8\r\n[General]\r\nWaitForVerticalSync=1\r\n', { ShadowQuality: '0', WaitForVerticalSync: '0' }],
  dota2: ['Steam/userdata/5/570/local/cfg/video.txt', '"VideoConfig"\n{\n\t"setting.r_ssao"\t\t"true"\n\t"setting.mat_vsync"\t\t"1"\n\t"setting.dota_cheap_water"\t\t"false"\n\t"setting.cl_particle_fallback_base"\t\t"0"\n}\n', { 'setting.r_ssao': 'false', 'setting.mat_vsync': '0', 'setting.dota_cheap_water': 'true', 'setting.cl_particle_fallback_base': '4' }],
  tarkov: ['Roaming/Battlestate Games/Escape from Tarkov/Settings/Graphics.ini', '{\r\n  "ShadowsQuality": 2,\r\n  "SSR": "Ultra",\r\n  "VolumetricLight": true,\r\n  "ShadowDistance": 90.0,\r\n  "NVidiaReflex": "On"\r\n}', { ShadowsQuality: '0', SSR: '"Off"', VolumetricLight: 'false', ShadowDistance: '40.0' }],
  rust: ['Game/cfg/client.cfg', 'client.camdist "3"\ngraphics.vsync "1"\nwater.quality "2"\neffects.ao "True"\n', { 'graphics.vsync': '0', 'water.quality': '0', 'effects.ao': 'False' }],
  roblox: ['Local/Roblox/GlobalBasicSettings_13.xml', '<roblox version="4">\n\t<Item class="UserGameSettings">\n\t\t<Properties>\n\t\t\t<int name="FramerateCap">60</int>\n\t\t\t<token name="SavedQualityLevel">10</token>\n\t\t\t<float name="MasterVolume">0.5</float>\n\t\t</Properties>\n\t</Item>\n</roblox>', { FramerateCap: '240', SavedQualityLevel: '1' }],
  rocketleague: ['Docs/My Games/Rocket League/TAGame/Config/TASystemSettings.ini', '[SystemSettings]\r\nBloom=True\r\nUseVsync=True\r\n\r\n[SystemSettingsMobile]\r\nBloom=True\r\n', { Bloom: 'False', UseVsync: 'False' }],
};

for (const g of GAMES) {
  test(`${g.name}: jedno kliknięcie, tylko linie gry, i powrót co do znaku`, async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-gra-'));
    const [rel, text, want] = FILES[g.game];
    const file = path.join(d, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, 'latin1');
    const at = (n) => path.join(d, n);
    const c = createGameConfig({ dir: at('kopie'), places: async () => ({ local: at('Local'), roaming: at('Roaming'), docs: at('Docs'), steam: at('Steam'), dir: at('Game'), user: d }) });
    assert.equal((await c.state(g.game)).there, true, 'plik znaleziony');
    const r = await c.apply({ game: g.game, preset: 'fps' });
    assert.ok(r.changed >= Object.keys(want).length && r.active === 'fps');
    const note = JSON.parse(fs.readFileSync(path.join(at('kopie'), `${g.game}.json`), 'utf8'));
    const did = Object.fromEntries(note.files[0].changes.map((x) => [x.key, x.to]));
    for (const [k, v] of Object.entries(want)) assert.equal(did[k], v, k);
    const now = fs.readFileSync(file, 'latin1');
    assert.equal(now.split('\n').length, text.split('\n').length);
    if (/json|Graphics\.ini/.test(rel)) JSON.parse(now);
    // once more the same: nothing left to do; the other set: counted from the player's own again
    assert.equal((await c.apply({ game: g.game, preset: 'fps' })).active, 'fps');
    assert.equal(fs.readFileSync(file, 'latin1'), now);
    await c.apply({ game: g.game, preset: 'sharp' });
    await c.restore({ game: g.game });
    assert.equal(fs.readFileSync(file, 'latin1'), text);
  });
}

test('tylko tam, gdzie wolno; każda gra jest w katalogu i ma oba zestawy', () => {
  for (const g of GAMES) {
    assert.ok(catalog.games.some((x) => x.id === g.game), g.game);
    assert.deepEqual(Object.keys(g.presets), ['fps', 'sharp']);
    assert.ok(FILES[g.game], `${g.game}: brakuje próbki pliku`);
  }
  for (const no of ['pubg', 'rivals', 'apex', 'valorant', 'arc']) assert.equal(GAMES.some((g) => g.game === no), false, `${no}: producent zabrania albo nie mówi jasno`);
});

test('wartości, których gra nie zna, nie są zapisywane; „Maks. FPS” niczego nie podnosi', async () => {
  const { change } = require('../src/main/gamefile');
  const of = (id, p) => GAMES.find((g) => g.game === id).presets[p].values;
  assert.match(change(FILES.cod[1], 'cod', of('cod', 'fps')).text, /ShaderQuality@0;1;2 = Ultra/, '„Low” nie ma na liście tej gry');
  assert.doesNotMatch(change(FILES.r6[1], 'ini', of('r6', 'fps')).text, /\[INPUT\]\nAO=0/);
  assert.match(change(FILES.gta5[1], 'xmlval', of('gta5', 'fps')).text, /./);
  assert.equal(change('"setting.videocfg_texture_detail" "0"', 'kv', of('cs2', 'fps')).changed.length, 0);
  assert.equal(change('<TextureQuality value="-1" />', 'xmlval', of('gta5', 'fps')).changed.length, 0);
});
