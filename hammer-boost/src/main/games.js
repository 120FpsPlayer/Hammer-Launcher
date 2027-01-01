'use strict';

/**
 * Which games are on this computer: Steam, Epic, Riot, Battle.net, Ubisoft, EA, GOG, Xbox, Roblox, Minecraft (Hammer Launcher) and what the
 * player adds by hand. Everything is only read. A game: { id, name, dir, exe, exes: [names to watch for], from, start: {…}, art, known }.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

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
/** In Steam's library, but no games: overlays, recorders, tools (full power and a place before other programs all day long would only hurt). */
const TOOLS = new Set(['431960', '993090', '629520', '1366800', '1905180', '250820', '388080', '365670', '431730', '223850', '908520', '1325860', '1812620', '404790', '382110', '1068820', '1787090', '3301060', '620980', '570770', '1009850', '228980', '1391110', '1493710', '1628350', '1826330']);
const TOOL_NAME = /proton|steam linux runtime|steamworks|steamvr|soundtrack|dedicated server|wallpaper engine|lossless scaling|soundpad|crosshair|obs studio|benchmark|3dmark|borderless gaming|\bsdk\b|\beditor\b|blender|aseprite|krita|voicemod|vtube studio|desktop mate|fpsvr/i;
/** Makers and shops whose programs are games – anything else in the list of installed programs has to be in the catalogue. */
const SHOPS = [[/electronic arts/i, 'ea'], [/ubisoft/i, 'ubisoft'], [/gog\.com/i, 'gog'], [/blizzard|activision/i, 'battlenet'], [/rockstar games|wargaming|gaijin|cognosphere|mihoyo|hoyoverse|kuro games|krafton|bethesda|cd projekt/i, 'inne']];
const NOT_A_PRODUCT = /launcher|^ea app|^origin$|battle\.net$|ubisoft connect|uplay$|galaxy|social club|anti-?cheat|redistributable|game center|updater|support|runtime/i;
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

/** The tail of a Store package's name, made from its publisher (that is how Windows does it). */
function publisherId(publisher) {
  const bits = [...createHash('sha256').update(Buffer.from(publisher, 'utf16le')).digest().subarray(0, 8)].map((b) => b.toString(2).padStart(8, '0')).join('').padEnd(65, '0');
  return Array.from({ length: 13 }, (_, i) => '0123456789abcdefghjkmnpqrstvwxyz'[parseInt(bits.slice(i * 5, i * 5 + 5), 2)]).join('');
}
/** appxmanifest.xml or MicrosoftGame.config → „Name_publisher!App”, what shell:AppsFolder starts. */
function appOf(xml) {
  const text = String(xml).replace(/<!--[\s\S]*?-->/g, '');
  const at = (tag, name) => new RegExp(`<${tag}\\b[^>]*\\b${name}\\s*=\\s*"([^"]+)"`, 'i').exec(text)?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, '&') ?? null;
  const name = at('Identity', 'Name');
  const publisher = at('Identity', 'Publisher');
  const id = at('Application', 'Id') ?? at('Executable', 'Id');
  const app = name && publisher && id ? `${name}_${publisherId(publisher)}!${id}` : null;
  return app && APP.test(app) ? app : null;
}
const APP = /^[\w.-]{3,120}_[0-9a-z]{13}![\w.-]{1,64}$/;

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

  const steamRoot = async () => (await reg.get('HKCU\\Software\\Valve\\Steam', 'SteamPath'))?.data?.replace(/\//g, '\\') ?? (await reg.get('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'))?.data ?? null;
  async function steam() {
    const root = await steamRoot();
    if (!root) return [];
    const list = vdf(read(path.join(root, 'steamapps', 'libraryfolders.vdf'))).libraryfolders ?? {};
    const libs = [...new Set([root, ...Object.values(list).map((l) => (typeof l === 'object' ? l.path : null)).filter(Boolean)].map((p) => path.normalize(p)))];
    const out = [];
    const seen = new Set();
    for (const lib of libs) {
      for (const f of dirs(path.join(lib, 'steamapps'))) {
        const id = /^appmanifest_(\d+)\.acf$/.exec(f.name)?.[1];
        if (!id || seen.has(id) || TOOLS.has(id)) continue;
        const a = vdf(read(path.join(lib, 'steamapps', f.name))).AppState;
        if (!a?.installdir || (TOOL_NAME.test(a.name) && !catalog().some((g) => g.steam === id))) continue;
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
  /** EA, Ubisoft, Battle.net, GOG and everything else that writes itself into Windows' list of installed programs. */
  async function installed() {
    const roots = ['HKLM\\SOFTWARE\\WOW6432Node', 'HKLM\\SOFTWARE', 'HKCU\\Software'].map((r) => `${r}\\Microsoft\\Windows\\CurrentVersion\\Uninstall`);
    const all = (await Promise.all(roots.map((r) => reg.tree(r).catch(() => [])))).flat();
    const val = (x, n) => x.values.get(n)?.data?.trim() ?? '';
    const client = all.filter((x) => /^battle\.net$/i.test(x.key)).map((x) => path.join(val(x, 'installlocation'), 'Battle.net.exe')).find(exists) ?? null;
    const out = [];
    for (const x of all) {
      const name = val(x, 'displayname').replace(/[®™]/g, '').trim();
      const dir = val(x, 'installlocation').replace(/^"|"$/g, '').replace(/[\\/]+$/, '');
      if (!name || !dir || /^[A-Z]:$/i.test(dir) || !exists(dir)) continue;
      const known = catalog().find((g) => g.uninstall && g.uninstall.toLowerCase() === x.key.toLowerCase()) ?? byName(name);
      const shop = /^uplay install \d+$/i.test(x.key) ? 'ubisoft' : SHOPS.find(([re]) => re.test(val(x, 'publisher')))?.[1] ?? null;
      if (!known && (!shop || NOT_A_PRODUCT.test(name))) continue;
      const uplay = /^uplay install (\d+)$/i.exec(x.key)?.[1];
      const start = uplay ? { url: `uplay://launch/${uplay}/0` } : shop === 'battlenet' && known?.battlenet && client ? { exe: client, args: [`--exec=launch ${known.battlenet}`] } : {};
      const g = game({ name, dir: path.normalize(dir), from: shop ?? 'inne', known, start });
      if (g?.exe || known) out.push(g);
    }
    return out;
  }
  /** Game Pass: every drive says itself where its games are (.GamingRoot), every game what Windows calls it – so it can be started the way the Start menu does. */
  async function xbox() {
    const out = [];
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const root = `${letter}:\\`;
      if (!exists(root)) continue;
      const names = new Set(['XboxGames']);
      try {
        const raw = fs.readFileSync(`${root}.GamingRoot`);
        if (raw.subarray(0, 4).toString('latin1') === 'RGBX') raw.subarray(8).toString('utf16le').split('\0').filter((n) => n && !/[<>:"|?*]/.test(n) && n.length < 200).forEach((n) => names.add(n));
      } catch {
        // no games of the Xbox app on this drive
      }
      for (const folder of names) {
        for (const d of dirs(path.join(root, folder))) {
          if (!d.isDirectory() || d.name === 'GameSave') continue;
          const dir = path.join(root, folder, d.name, 'Content');
          if (!exists(dir)) continue;
          const app = appOf(read(path.join(dir, 'appxmanifest.xml')) || read(path.join(dir, 'MicrosoftGame.config')));
          out.push(game({ name: d.name, dir, from: 'xbox', known: byName(d.name), start: app ? { app } : {} }));
        }
      }
    }
    return out;
  }
  async function roblox() {
    const known = catalog().find((g) => g.id === 'roblox');
    const found = ['Roblox', 'Bloxstrap', 'Fishstrap'].flatMap((name) => {
      const base = path.join(env.LOCALAPPDATA ?? '', name, 'Versions');
      return dirs(base).filter((d) => d.isDirectory()).map((d) => path.join(base, d.name, 'RobloxPlayerBeta.exe')).filter(exists);
    });
    const when = (f) => {
      try {
        return fs.statSync(f).mtimeMs;
      } catch {
        return 0;
      }
    };
    const exe = found.sort((a, b) => when(b) - when(a))[0]; // (every update leaves its own folder: the newest is played)
    return exe && known ? [{ ...game({ name: known.name, dir: path.dirname(exe), from: 'roblox', known, exe }), exe, start: { url: 'roblox://' } }] : [];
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
  return { find, steamRoot };
}

module.exports = { createGames, vdf, mainExe, publisherId, appOf, NOT_A_GAME, APP };
