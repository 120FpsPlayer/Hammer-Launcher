'use strict';

/**
 * „Porządki”: files Windows and games leave behind. Only the folders listed here, only what lies inside them, never through a link to
 * somewhere else, and temporary files only when nobody has touched them for a week (as Windows' own cleaning does). What is in use stays, and so does
 * every folder in there that a program runs from (portable programs unpack themselves into it – this app's portable build too).
 */

const fs = require('node:fs');
const path = require('node:path');

const DAY = 86_400_000;
const WEEK = 7 * DAY;

function places(env = process.env) {
  const local = env.LOCALAPPDATA;
  if (!local) return [];
  const low = path.join(path.dirname(local), 'LocalLow');
  return [
    { id: 'temp', name: 'Pliki tymczasowe', what: 'Resztki po instalatorach i programach, starsze niż tydzień.', dirs: [env.TEMP && /\\temp$/i.test(env.TEMP.replace(/\\+$/, '')) ? env.TEMP : path.join(local, 'Temp')], age: WEEK, base: true, programs: true },
    { id: 'dumps', name: 'Zapisy awarii', what: 'Kopie pamięci programów, które się zamknęły. Dla Ciebie bezużyteczne.', dirs: [path.join(local, 'CrashDumps')], age: 0, base: true },
    { id: 'logs', name: 'Dzienniki gier', what: 'Stare zapisy Fortnite, Valoranta i launchera Epic.', dirs: [path.join(local, 'FortniteGame', 'Saved', 'Logs'), path.join(local, 'VALORANT', 'Saved', 'Logs'), path.join(local, 'EpicGamesLauncher', 'Saved', 'Logs')], age: DAY, base: true },
    { id: 'web', name: 'Pamięć przeglądarki w Epic Games', what: 'Launcher Epic zapisuje tu obrazki sklepu. Zrobi je sobie od nowa.', dirs: [path.join(local, 'EpicGamesLauncher', 'Saved', 'webcache'), path.join(local, 'EpicGamesLauncher', 'Saved', 'webcache_4430')], age: 0, base: true },
    { id: 'shaders', name: 'Shadery karty graficznej', what: 'Usuń tylko wtedy, gdy gry zaczęły przycinać po zmianie sterownika. Pierwsze minuty w każdej grze będą potem cięły, zanim karta zrobi je od nowa.', dirs: [path.join(local, 'NVIDIA', 'DXCache'), path.join(local, 'NVIDIA', 'GLCache'), path.join(low, 'NVIDIA', 'PerDriverVersion', 'DXCache'), path.join(local, 'AMD', 'DxCache'), path.join(local, 'AMD', 'DxcCache'), path.join(local, 'AMD', 'VkCache'), path.join(low, 'Intel', 'ShaderCache'), path.join(local, 'D3DSCache')], age: 0, base: false },
  ];
}

/** Every plain file under a folder; links (also Windows' junctions) are never followed. */
async function* files(dir, left = 12, skip = null) {
  let list;
  try {
    list = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of list) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) {
      if (left > 0 && !skip?.(full)) yield* files(full, left - 1);
    } else if (e.isFile()) yield full;
  }
}

/** running() → the full paths of programs that run now. */
function createClean({ env = process.env, now = Date.now, running = async () => [], own = [process.execPath, process.env.PORTABLE_EXECUTABLE_DIR].filter(Boolean) } = {}) {
  /** A folder a running program lives in is not rubbish, whatever its age. */
  const inUse = async (p) => {
    if (!p.programs) return null;
    const list = [...(await running().catch(() => [])), ...own].map((x) => x.toLowerCase());
    return (dir) => list.some((x) => x.startsWith(`${dir.toLowerCase()}${path.sep}`));
  };
  const old = async (file, age) => {
    try {
      const s = await fs.promises.lstat(file);
      return s.isFile() && now() - Math.max(s.mtimeMs, s.birthtimeMs || 0) >= age ? s.size : null;
    } catch {
      return null;
    }
  };
  async function scan() {
    return Promise.all(places(env).map(async (p) => {
      let bytes = 0;
      let count = 0;
      const skip = await inUse(p);
      for (const d of p.dirs) for await (const f of files(d, 12, skip)) {
        const size = await old(f, p.age);
        if (size !== null) {
          bytes += size;
          count += 1;
        }
      }
      return { id: p.id, name: p.name, what: p.what, base: p.base, bytes, count };
    }));
  }
  async function empty(dir, left = 12) {
    let list = [];
    try {
      list = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of list) if (e.isDirectory() && !e.isSymbolicLink() && left > 0) {
      const full = path.join(dir, e.name);
      await empty(full, left - 1);
      await fs.promises.rmdir(full).catch(() => null); // (only when nothing is left in it)
    }
  }
  /** → { bytes, count, held } – held: files a program still uses. */
  async function run(ids, onStep = () => {}) {
    const out = { bytes: 0, count: 0, held: 0 };
    for (const p of places(env).filter((x) => ids.includes(x.id))) {
      onStep(p.id);
      const skip = await inUse(p);
      for (const d of p.dirs) {
        for await (const f of files(d, 12, skip)) {
          const size = await old(f, p.age);
          if (size === null) continue;
          try {
            await fs.promises.unlink(f);
            out.bytes += size;
            out.count += 1;
          } catch {
            out.held += 1;
          }
        }
        if (p.age === 0) await empty(d);
      }
    }
    return out;
  }
  return { scan, run };
}

/* ── programs running in the background ── */
const NEVER = /^(explorer|dwm|csrss|winlogon|sihost|taskhostw|ctfmon|fontdrvhost|svchost|runtimebroker|searchhost|startmenuexperiencehost|shellexperiencehost|textinputhost|securityhealthsystray|applicationframehost|systemsettings|lockapp|conhost|powershell|cmd|ping|smartscreen|audiodg|nvcontainer|nvdisplay\.container|radeonsoftware|amdrsserv|igfxem|vgtray|vgc|easyanticheat.*|beservice.*|widgets|widgetservice|useroobebroker|dllhost|backgroundtaskhost|hammer boost|electron)\.exe$/i;
const WORDS = {
  'chrome.exe': ['Google Chrome', 'Każda karta to osobny kawałek pamięci.', true], 'msedge.exe': ['Microsoft Edge', 'Przeglądarka.', true], 'opera.exe': ['Opera', 'Przeglądarka.', true], 'firefox.exe': ['Firefox', 'Przeglądarka.', true], 'brave.exe': ['Brave', 'Przeglądarka.', true],
  'discord.exe': ['Discord', 'Zostaw, jeśli gadasz z ekipą. Nakładkę w grze możesz wyłączyć w ustawieniach Discorda.', false], 'spotify.exe': ['Spotify', 'Muzyka. Zabiera niewiele.', false],
  'onedrive.exe': ['OneDrive', 'Wysyła pliki do chmury, także w środku meczu.', true], 'ms-teams.exe': ['Microsoft Teams', 'W grach niepotrzebny.', true], 'teams.exe': ['Microsoft Teams', 'W grach niepotrzebny.', true],
  'wallpaper32.exe': ['Wallpaper Engine', 'Ruchoma tapeta korzysta z karty graficznej.', true], 'wallpaper64.exe': ['Wallpaper Engine', 'Ruchoma tapeta korzysta z karty graficznej.', true],
  'steam.exe': ['Steam', 'Potrzebny do gier ze Steama.', false], 'steamwebhelper.exe': ['Steam – okna', 'Część Steama.', false], 'epicgameslauncher.exe': ['Epic Games Launcher', 'Po uruchomieniu gry nie jest już potrzebny.', true],
  'qbittorrent.exe': ['qBittorrent', 'Zapycha łącze i psuje ping.', true], 'utorrent.exe': ['uTorrent', 'Zapycha łącze i psuje ping.', true], 'medal.exe': ['Medal', 'Nagrywa klipy.', false], 'obs64.exe': ['OBS', 'Nagrywanie i stream.', false],
  'icue.exe': ['Corsair iCUE', 'Podświetlenie. Potrafi zajmować procesor.', true], 'razer synapse.exe': ['Razer Synapse', 'Ustawienia myszy i klawiatury.', false], 'whatsapp.exe': ['WhatsApp', 'Komunikator.', true], 'creative cloud.exe': ['Adobe Creative Cloud', 'W grach niepotrzebny.', true],
};
/** raw: procs.ps1 → programs (all processes of one file together), the heaviest first. games: names of games, never offered for closing. */
function programs(raw, games = [], root = 'c:\\windows') {
  const by = new Map();
  for (const p of [raw?.list ?? []].flat()) {
    const id = String(p.name).toLowerCase();
    if (NEVER.test(id) || !p.path || p.path.toLowerCase().startsWith(root) || games.includes(id)) continue;
    const e = by.get(id) ?? { id, name: WORDS[id]?.[0] || p.text || p.name.replace(/\.exe$/i, ''), note: WORDS[id]?.[1] ?? '', advice: WORDS[id]?.[2] ?? false, path: p.path, mb: 0, ms: 0, count: 0 };
    e.mb += p.mb;
    e.ms += p.ms;
    e.count += 1;
    by.set(id, e);
  }
  return [...by.values()].map(({ ms, ...e }) => ({ ...e, cpu: Math.round((ms / 10 / (raw.cores || 1)) * 10) / 10 })).filter((e) => e.mb >= 40 || e.cpu >= 1 || e.advice).sort((a, b) => b.mb - a.mb);
}

/** „onedrive.exe” → „OneDrive” */
const nameOf = (exe) => WORDS[String(exe).toLowerCase()]?.[0] ?? String(exe).replace(/\.exe$/i, '');

const NAMES = Object.fromEntries(Object.entries(WORDS).map(([exe, w]) => [exe, w[0]]));

module.exports = { NAMES, nameOf, createClean, places, files, programs, NEVER };
