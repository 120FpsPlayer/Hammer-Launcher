'use strict';

/**
 * Which games are on this computer: Steam, Epic, Riot, Battle.net, Ubisoft, EA, GOG, Xbox, Roblox, Minecraft (Hammer Launcher) and what the
 * player adds by hand. Everything is only read. A game: { id, name, dir, exe, exes: [names to watch for], from, start: {…}, art, known }.
 */

const fs = require('node:fs');
const path = require('node:path');

const read = (file, max = 4 * 1024 * 1024) => {
  try {
    return fs.statSync(file).size > max ? '' : fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const dirs = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};
const there = (file) => Boolean(file) && fs.existsSync(file);

/** Valve's own text format („"key" "value"” and { }) → an object. */
function vdf(text) {
  const root = {};
  const stack = [root];
  let key = null;
  for (const m of String(text).matchAll(/"((?:[^"\\]|\\.)*)"|([{}])/g)) {
    const top = stack[stack.length - 1];
    if (m[2] === '{') {
      const next = {};
      if (key !== null) top[key] = next;
      stack.push(next);
      key = null;
    } else if (m[2] === '}') {
      if (stack.length > 1) stack.pop();
      key = null;
    } else {
      const v = m[1].replace(/\\(.)/g, '$1');
      if (key === null) key = v;
      else {
        top[key] = v;
        key = null;
      }
    }
  }
  return root;
}

const NOT_A_GAME = /redist|directx|dotnet|vc_?redist|crash(handler|report|pad|sender|dump|client)|reporter|setup|unins|install|helper|launcher|updater|(^|_)cef|webhelper|easyanticheat|battleye|beservice|(^|_)eac|anticheat|touchup|cleanup|activation|benchmark|editor|server|console|prereq|epicwebhelper|7z|ffmpeg|steamerrorreporter|config|settings/i;
const NOT_A_FOLDER = /^(_?commonredist|redist|directx|easyanticheat|battleye|support|installers?|__installer|dotnet|mono|engine|logs?|screenshots|soundtrack|docs?)$/i;

/** The biggest program of a game's folder that is not a helper – good for games nobody told us about. */
function mainExe(dir, depth = 4, budget = { files: 4000 }) {
  let best = null;
  const walk = (d, left) => {
    for (const e of dirs(d)) {
      if (budget.files-- <= 0) return;
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (left > 0 && !NOT_A_FOLDER.test(e.name)) walk(full, left - 1);
      } else if (/\.exe$/i.test(e.name) && !NOT_A_GAME.test(e.name)) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {
          continue;
        }
        const score = size * (/shipping/i.test(e.name) ? 20 : 1) * (/win64|x64|bin/i.test(d) ? 1.5 : 1);
        if (!best || score > best.score) best = { full, score };
      }
    }
  };
  walk(dir, depth);
  return best?.full ?? null;
}

/** catalog: [{ id, name, exe: ['cs2.exe'], rel: ['game/bin/win64/cs2.exe'], steam: '730', epic: 'Fortnite', … }] */
function createGames({ reg, catalog, env = process.env, own = () => [], exists = there }) {
  const byName = (name) => {
    const n = String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
    return catalog().find((g) => [g.name, ...(g.also ?? [])].some((x) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === n));
  };
  /** A found folder → a game: the catalogue knows where the program is, else the biggest one is taken. */
  function game({ name, dir, from, start, known, exe, art = null }) {
    const rel = (known?.rel ?? []).map((r) => path.join(dir, ...r.split('/'))).find(exists);
    const file = rel ?? (exe && exists(exe) && !NOT_A_GAME.test(path.basename(exe)) ? exe : null) ?? mainExe(dir) ?? exe ?? null;
    if (!file && !known) return null;
    return { id: known?.id ?? `${from}-${String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}`, name: known?.name ?? name, dir, exe: file, exes: [...new Set([...(known?.exe ?? []), ...(file ? [path.basename(file)] : [])].map((e) => e.toLowerCase()))], from, start, art, known: Boolean(known) };
  }

  async function steam() {
    const root = (await reg.get('HKCU\\Software\\Valve\\Steam', 'SteamPath'))?.data?.replace(/\//g, '\\') ?? (await reg.get('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'))?.data;
    if (!root) return [];
    const list = vdf(read(path.join(root, 'steamapps', 'libraryfolders.vdf'))).libraryfolders ?? {};
    const libs = [...new Set([root, ...Object.values(list).map((l) => (typeof l === 'object' ? l.path : null)).filter(Boolean)].map((p) => path.normalize(p)))];
    const out = [];
    const seen = new Set();
    for (const lib of libs) {
      for (const f of dirs(path.join(lib, 'steamapps'))) {
        const id = /^appmanifest_(\d+)\.acf$/.exec(f.name)?.[1];
        if (!id || seen.has(id) || id === '228980') continue;
        const a = vdf(read(path.join(lib, 'steamapps', f.name))).AppState;
        if (!a?.installdir || /proton|steam linux runtime|steamworks|steamvr|soundtrack|dedicated server|wallpaper engine/i.test(a.name)) continue;
        const dir = path.join(lib, 'steamapps', 'common', a.installdir);
        if (!exists(dir)) continue;
        seen.add(id);
        const cache = path.join(root, 'appcache', 'librarycache');
        const art = [path.join(cache, `${id}_library_600x900.jpg`), path.join(cache, id, 'library_600x900.jpg'), ...dirs(path.join(cache, id)).filter((d) => d.isDirectory()).map((d) => path.join(cache, id, d.name, 'library_600x900.jpg'))].find(exists) ?? null;
        out.push(game({ name: a.name, dir, from: 'steam', start: { url: `steam://rungameid/${id}` }, known: catalog().find((g) => g.steam === id), art }));
      }
    }
    return out;
  }
  async function epic() {
    const dir = path.join(env.ProgramData ?? 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
    return dirs(dir).filter((f) => /\.item$/i.test(f.name)).map((f) => {
      try {
        const m = JSON.parse(read(path.join(dir, f.name)));
        if (!m.InstallLocation || !exists(m.InstallLocation) || (Array.isArray(m.AppCategories) && !m.AppCategories.includes('games'))) return null;
        const known = catalog().find((g) => g.epic === m.AppName) ?? byName(m.DisplayName);
        return game({ name: m.DisplayName, dir: m.InstallLocation, from: 'epic', start: { url: `com.epicgames.launcher://apps/${encodeURIComponent(m.AppName)}?action=launch&silent=true` }, known, exe: m.LaunchExecutable ? path.join(m.InstallLocation, m.LaunchExecutable) : null });
      } catch {
        return null;
      }
    });
  }
  async function riot() {
    const base = path.join(env.ProgramData ?? 'C:\\ProgramData', 'Riot Games');
    let client = null;
    try {
      const c = JSON.parse(read(path.join(base, 'RiotClientInstalls.json')));
      client = c.rc_live ?? c.rc_default ?? null;
    } catch {
      // no Riot here
    }
    return [['valorant.live', 'valorant', 'valorant'], ['league_of_legends.live', 'league_of_legends', 'lol']].map(([folder, product, id]) => {
      const text = read(path.join(base, 'Metadata', folder, `${folder}.product_settings.yaml`));
      const dir = /product_install_full_path:\s*"?([^"\r\n]+)"?/.exec(text)?.[1]?.trim();
      const known = catalog().find((g) => g.id === id);
      return dir && known && exists(dir) ? game({ name: known.name, dir: path.normalize(dir), from: 'riot', known, start: client ? { exe: client, args: [`--launch-product=${product}`, '--launch-patchline=live'] } : {} }) : null;
    });
  }
  /** Programs that write their folder into the list of installed programs. */
  async function installed() {
    const out = [];
    for (const g of catalog().filter((x) => x.uninstall)) {
      for (const root of ['HKLM\\SOFTWARE\\WOW6432Node', 'HKLM\\SOFTWARE', 'HKCU\\Software']) {
        const v = await reg.key(`${root}\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${g.uninstall}`);
        const dir = v.get('installlocation')?.data;
        if (dir && exists(dir)) {
          out.push(game({ name: g.name, dir: path.normalize(dir), from: g.shop ?? 'inne', known: g, start: g.start ?? {} }));
          break;
        }
      }
    }
    return out;
  }
  async function xbox() {
    const out = [];
    for (const letter of 'CDEFGH') {
      for (const d of dirs(`${letter}:\\XboxGames`)) {
        if (!d.isDirectory() || d.name === 'GameSave') continue;
        const dir = path.join(`${letter}:\\XboxGames`, d.name, 'Content');
        if (exists(dir)) out.push(game({ name: d.name, dir, from: 'xbox', known: byName(d.name), start: {} }));
      }
    }
    return out;
  }
  async function roblox() {
    const known = catalog().find((g) => g.id === 'roblox');
    const base = path.join(env.LOCALAPPDATA ?? '', 'Roblox', 'Versions');
    const dir = dirs(base).filter((d) => d.isDirectory()).map((d) => path.join(base, d.name)).find((d) => exists(path.join(d, 'RobloxPlayerBeta.exe')));
    return dir && known ? [{ ...game({ name: known.name, dir, from: 'roblox', known, exe: path.join(dir, 'RobloxPlayerBeta.exe') }), start: { url: 'roblox://' } }] : [];
  }
  async function hammer() {
    const known = catalog().find((g) => g.id === 'minecraft');
    const exe = path.join(env.LOCALAPPDATA ?? '', 'Programs', 'Hammer Launcher', 'Hammer Launcher.exe');
    if (!known) return [];
    if (exists(exe)) return [{ id: known.id, name: known.name, dir: path.dirname(exe), exe, exes: known.exe, from: 'hammer', start: { exe, args: [] }, art: null, known: true, hammer: true }];
    const mc = path.join(env.APPDATA ?? '', '.minecraft');
    return exists(path.join(mc, 'versions')) ? [{ id: known.id, name: known.name, dir: mc, exe: null, exes: known.exe, from: 'inne', start: { link: 'https://hammerclient.com' }, art: null, known: true }] : [];
  }

  /** Every shop on its own: one that breaks does not hide the others. The first shop that has a game wins. */
  async function find() {
    const parts = await Promise.all([hammer, steam, epic, riot, installed, xbox, roblox].map((fn) => fn().catch(() => [])));
    const out = new Map();
    for (const g of [...parts.flat(), ...own().map((o) => ({ id: o.id, name: o.name, dir: path.dirname(o.exe), exe: o.exe, exes: [path.basename(o.exe).toLowerCase()], from: 'own', start: { exe: o.exe, args: [] }, art: null, known: false }))].filter(Boolean)) if (!out.has(g.id)) out.set(g.id, g);
    return [...out.values()];
  }
  return { find };
}

module.exports = { createGames, vdf, mainExe, NOT_A_GAME };
