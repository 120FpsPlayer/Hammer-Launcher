'use strict';

/**
 * Hammer Client – the launcher's in-game mod (custom main menu, module panel, HUD, zoom). It ships inside the
 * launcher as a folder with one jar per Minecraft version and an index:
 *
 *   hammer-client/versions.json
 *     { "version": "2.0.0", "jars": [{ "file": "hammer-client-1.21.1-2.0.0.jar", "minecraft": ["1.21", "1.21.1"] }, …] }
 *
 * In the installer the files all jars have in common are kept once, in the zip named by `shared` in the index
 * (clientpack.js); bytesFor() gives the whole jar either way.
 *
 * Before each start the jar made for the instance's game version is put into Fabric / Quilt instances as
 * mods/hammer-client.jar, together with Fabric API, which it needs. Turned off in the instance, or a game version
 * without a jar → the file is removed. Changing the game version of an instance swaps the jar by itself.
 * (Older launchers shipped a single jar for 1.21 / 1.21.1 – that layout is still accepted.)
 */

const fs = require('node:fs');
const path = require('node:path');
const { join } = require('./clientpack');
const { cleanPlusSet, LISTS, WARDROBE_SLOTS, TRAVEL_SLOTS, ITEM_SKIN_SLOTS, STYLE_SLOTS } = require('./plusset');
const FORGE = require('../renderer/js/forgecolor');
const { isLegacy } = require('./legacyfabric');
const { cleanEffects } = require('./gameeffects');
const { cleanAt } = require('./gamelook');
const { menusOf } = require('./gamemenus');
const { windowOf } = require('./gamewindow');

const INDEX = 'versions.json';
const FILE = 'hammer-client.jar';
const LEGACY_VERSIONS = ['1.21', '1.21.1'];
const NONE = Object.freeze({ version: null, versions: Object.freeze([]), available: false, jarFor: () => null, bytesFor: () => null, javaFor: () => null });
/** Every Hammer Client jar is built for Java 17 or newer (an index without `java` per jar means that). */
const MIN_JAVA = 17;

/** Test builds of one release, oldest first: snapshots, then pre-releases, then release candidates. */
const stage = (rest) => (/snapshot/i.test(rest) ? 0 : /pre/i.test(rest) ? 1 : /rc/i.test(rest) ? 2 : 1);

/**
 * Orders Minecraft versions the way players read them: 1.21.9 < 1.21.10 < 26.1 (numbers, not text).
 * Anything after the numbers ("-pre1", "-rc1", "-snapshot-7") makes a version older than its release, and among
 * those 26.4-snapshot-10 < 26.4-pre-3 < 26.4-rc-1.
 */
function compareVersions(a, b) {
  const parse = (v) => {
    const m = /^(\d+(?:\.\d+)*)(.*)$/.exec(String(v ?? '').trim());
    return m ? { nums: m[1].split('.').map(Number), rest: m[2] } : { nums: [], rest: String(v ?? '') };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i += 1) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (Boolean(x.rest) !== Boolean(y.rest)) return x.rest ? -1 : 1;
  return stage(x.rest) - stage(y.rest) || x.rest.localeCompare(y.rest, 'en', { numeric: true });
}

/** A jar name from the index must be a plain file name – never a path out of the folder. */
const plainJar = (name) => typeof name === 'string' && /^[\w.+-]{1,120}\.jar$/i.test(name) && !name.includes('..');
/** … and so is the name of the zip with what the jars share. */
const plainZip = (name) => typeof name === 'string' && /^[\w.+-]{1,120}\.zip$/i.test(name) && !name.includes('..');
const gameVersion = (v) => typeof v === 'string' && /^[\w.+-]{1,40}$/.test(v);

/** The index of a hammer-client folder, or null when there is no (readable) versions.json. */
function readIndex(dir) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, INDEX), 'utf8'));
  } catch {
    return null;
  }
  if (!raw || !Array.isArray(raw.jars)) return null;
  const jars = new Map(); // Minecraft version → jar path
  const javas = new Map(); // Minecraft version → the lowest Java the jar runs on
  for (const entry of raw.jars) {
    if (!entry || !plainJar(entry.file) || !Array.isArray(entry.minecraft)) continue;
    const java = Number.isInteger(entry.java) && entry.java >= 8 && entry.java <= 99 ? entry.java : MIN_JAVA;
    for (const mc of entry.minecraft) {
      if (!gameVersion(mc) || jars.has(mc)) continue;
      jars.set(mc, path.join(dir, entry.file));
      javas.set(mc, java);
    }
  }
  // Jars without their shared part would be a broken mod in the game – with the zip missing nothing is there to install.
  const shared = raw.shared == null ? null : plainZip(raw.shared) ? path.join(dir, raw.shared) : '';
  const whole = (file) => Boolean(file) && fs.existsSync(file) && (shared === null || (shared !== '' && fs.existsSync(shared)));
  return {
    version: typeof raw.version === 'string' && /^[\w.+-]{1,32}$/.test(raw.version) ? raw.version : null,
    versions: [...jars.keys()].sort(compareVersions),
    available: [...new Set(jars.values())].some(whole),
    jarFor: (mc) => jars.get(mc) ?? null,
    bytesFor: (mc) => {
      const jar = jars.get(mc);
      if (!whole(jar)) return null;
      try {
        return shared ? join(fs.readFileSync(jar), fs.readFileSync(shared)) : fs.readFileSync(jar);
      } catch {
        return null; // a damaged file: the game starts without the mod rather than with half of it
      }
    },
    javaFor: (mc) => javas.get(mc) ?? null,
  };
}

/**
 * What the launcher has of Hammer Client: { version, versions (oldest → newest), available, jarFor(mcVersion),
 * bytesFor(mcVersion) – the whole jar to put into an instance, null when it is not there }.
 * `dir` is the folder with versions.json; `jar` is the old single file for 1.21 / 1.21.1 (used when there is no
 * index). A missing or broken index never throws – then nothing is supported.
 */
function loadHammerClient({ dir = null, jar = null } = {}) {
  const index = dir ? readIndex(dir) : null;
  if (index) return index;
  if (jar) return { version: null, versions: [...LEGACY_VERSIONS], available: fs.existsSync(jar), jarFor: (mc) => (LEGACY_VERSIONS.includes(mc) ? jar : null), bytesFor: (mc) => (LEGACY_VERSIONS.includes(mc) && fs.existsSync(jar) ? fs.readFileSync(jar) : null), javaFor: (mc) => (LEGACY_VERSIONS.includes(mc) ? 21 : null) };
  return NONE;
}

/**
 * The lowest Java the instance's Hammer Client runs on, or null when the instance starts without it. Old games ask
 * for Java 8 (up to 1.16.5) or 16 (1.17.x) themselves; the launcher then starts them on this Java instead – the
 * games run on it the same, the mod would not load on theirs.
 */
function javaNeed(instance, client = NONE) {
  if (!supports(instance, client) || instance.hammerClient === false || !client.jarFor(instance.mcVersion)) return null;
  return client.javaFor?.(instance.mcVersion) ?? MIN_JAVA;
}

/** Fabric or Quilt, on a Minecraft version the bundled mod has a jar for. */
function supports(instance, client = NONE) {
  return ['fabric', 'quilt'].includes(instance?.loader) && client.versions.includes(instance?.mcVersion);
}

/**
 * What the launcher tells the mod in config/hammerclient-launcher.json: the links for its Discord / shop buttons,
 * plusUrl – where Hammer+ is bought (the website; its „Zobacz w sklepie” button, the shop sells other things) –
 * and where Hammer+ stands for the account that is about to play –
 *   plus: { active, until (unix seconds, 0 = never or not active) },
 *   cape: the Hammer cape the player wears ("" = none) – the services decide what is allowed: the free capes for
 *         everybody, the others and "custom" (config/hammerclient/cape.png) with Hammer+ or bought (the mod checks again),
 *   capeDesign: with cape "design" (Kreator peleryny, Hammer+ or bought): the design's code – the mod draws the cape from it,
 *   api:  the shop API the mod asks about other players' capes ("" = none),
 *   cosmetics: { wings, halo, hat, pet } – Dodatki na postać (Hammer+, the services decide; the mod checks Hammer+
 *         again); pet: the little friend that follows the player ("" = none); trail: the particles behind a walking
 *         player (Hammer Client 2.7, only there when one is worn). Only there when something is worn, so
 *         the file stays as it was for everybody else.
 *   unlocked: { capes, wings, halo, hat, pet, trail, emotes, skies } – what the player owns through codes (Przedmioty
 *         na kod) or bought with młotki in „Sklep”, and may use without Hammer+; cape may then be an item cape
 *         "item/<key>" (its picture comes from the shop, api). skies: sky ids of the „Niebo” module (Hammer Client 2.9).
 *   season: "christmas" – the festive main menu (Hammer Client 2.5+: snow, the hat on the logo). Only there while the
 *         shop's „Motyw sezonowy” is on and the player has not turned „Motyw świąteczny” off in the launcher.
 *   share: true – this launcher copies screenshots and sends them to the gallery when the game asks (Hammer Client 2.7:
 *         „[Kopiuj obrazek]” / „[Wyślij do galerii]” under „Zrzut zapisany” in chat – gameshare.js).
 *   plusSet: { capes, wings, halo, hat, pet, trail, emotes, skies, sword, pickaxe, bow } – the looks Hammer+ gives
 *         (plusset.js – a starter set since 16 December, the rest is bought in the Sklep). Hammer Client 3.0.1 lets a
 *         running Hammer+ use just these (plus what `unlocked` lists) and marks the rest „Sklep” instead of „Hammer+”,
 *         with or without Hammer+; a file without it (an older launcher) keeps Hammer+ = every look, as before.
 *   effects: { killfx: { at, on, set } … } – „Efekty” picked on the Skórka page (Hammer Client 3.0.3, gameeffects.js): the
 *         mod takes each one that is newer than its own, at its start and in a running game.
 *   turbo: true – „Słaby komp / laptop” is on in this instance (maxfps.js): Hammer Client 3.0.3 switches its „Tryb turbo” on
 *         by itself, and off again at the first start without it. Only there while the mode is on.
 *   guard: true – „Strażnik FPS” (Perf.Guard of Hammer Client 4.0.1) is on until the player switches it off in the game
 *   cardInside: true – this game draws on the card inside the processor (Radeon Graphics, Intel UHD …): Hammer Client 3.0.5 leaves the
 *         heavy parts of the game's own „Bajeczna” off there (PresetGuard).
 *   forge: { '<slot>': { color?, glow?, specks?, text?, at? (where the words stand) } } – „Przekuwanie” (reforge.js): the extras of what is worn, by its
 *         slot (the cape's is 'cape'); colours as rrggbb. Hammer Client 3.0.5 draws them, an older one ignores them.
 *   options: { id, set: { maxFps, renderDistance, … } } – only in a file written again for a running game: the
 *         game's own video options to set now (Hammer Client 2.8.1, „Tryb laptopa” – see orderOf below).
 */
function launcherFile({ links = {}, plus = null, cape = '', capeDesign = '', api = '', cosmetics = null, season = null, unlocked = null, plusSet = null, options = null, graphics = null, turbo = false, guard = false, cardInside = false, effects = null, friends = false, forge = null, itemsAt = null, menus = null, borderless = null, live = false } = {}) {
  const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : '');
  const active = Boolean(plus?.active);
  const until = active && Number.isInteger(plus.until) && plus.until > 0 ? plus.until : 0;
  return {
    discordUrl: https(links.discordUrl),
    shopUrl: https(links.shopUrl),
    brand: links.brand || 'HammerShop',
    plus: { active, until },
    cape: typeof cape === 'string' && (/^[a-z0-9_-]{1,32}$/.test(cape) || /^item\/[0-9a-f]{16}$/.test(cape)) ? cape : '',
    ...(cape === 'design' && typeof capeDesign === 'string' && /^[a-z0-9-]{1,400}$/.test(capeDesign) && { capeDesign }),
    api: typeof api === 'string' && /^https?:\/\//.test(api) ? api : '',
    ...(https(links.plusUrl) && { plusUrl: https(links.plusUrl) }), // only with a website – the file stays as it was otherwise
    ...lookOf(cosmetics),
    ...forgeOf(forge),
    ...(Object.keys(cleanAt(itemsAt)).length && { itemsAt: cleanAt(itemsAt) }), // up to which pick of an item skin made in the game the launcher knows (gamelook.js)
    ...windowOf(borderless), // „Pełny ekran bez ramki” (gamewindow.js)
    ...(live === true && { live: true }), // the player goes live: without a frame until they say something else (onair.js)
    ...menusOf(menus), // „Menu w grze”: the look of the game's menus (gamemenus.js)
    ...(season === 'christmas' && { season: 'christmas' }),
    ...unlockedOf(unlocked),
    ...plusSetOf(plusSet),
    // the game's graphics preset („Słaby komputer” …): Hammer Client 3.0.1 sets its own sky quality low for the light two
    ...(GRAPHICS.includes(graphics) && { graphics }),
    ...(turbo === true && { turbo: true }),
    ...(guard === true && { guard: true }),
    ...(cardInside === true && { cardInside: true }),
    share: true,
    ...(effects && Object.keys(cleanEffects(effects)).length && { effects: cleanEffects(effects) }),
    ...(friends === true && { friends: true }), // Znajomi are switched on in the launcher: the game (Hammer Client 3.0.4) does not ask again
    ...orderOf(options),
  };
}

/** The graphics presets of optimizer.js (OPTION_PRESETS) the game may hear about. */
const GRAPHICS = ['low', 'fps', 'balanced', 'quality'];

const ORDER_KEYS = ['maxFps', 'renderDistance', 'simulationDistance', 'particles', 'entityShadows'];

/**
 * { options: { id, set } } – „Tryb laptopa” switched (or the power cable moved) while this game runs: the game's own
 * video options Hammer Client 2.8.1 sets at once. id: when the order was written (ms) – the mod carries each one out
 * once, and never one written before its game started. Only there when there is an order.
 */
function orderOf(options) {
  if (!options || !Number.isSafeInteger(options.id) || options.id <= 0 || !options.set || typeof options.set !== 'object') return {};
  const set = {};
  for (const key of ORDER_KEYS) if (typeof options.set[key] === 'string' && /^(true|false|\d{1,3})$/.test(options.set[key])) set[key] = options.set[key];
  return Object.keys(set).length ? { options: { id: options.id, set } } : {};
}

/**
 * { unlocked: { capes, wings, halo, hat, pet, trail, emotes, skies } } – what the player owns through codes (Przedmioty
 * na kod, codeitems.js) or bought in „Sklep”, usable in the game without Hammer+ – only when there is anything, so the
 * file stays as it was for everybody else. Plain ids and item capes ("item/<key>") only.
 */
function unlockedOf(unlocked) {
  const out = {};
  for (const slot of LISTS) {
    const ids = Array.isArray(unlocked?.[slot]) ? [...new Set(unlocked[slot].filter((id) => typeof id === 'string' && (/^[a-z0-9_-]{1,32}$/.test(id) || (slot === 'capes' && /^item\/[0-9a-f]{16}$/.test(id)))))].slice(0, 100) : [];
    if (ids.length) out[slot] = ids;
  }
  return Object.keys(out).length ? { unlocked: out } : {};
}

/** { forge: { slot: { color?, glow?, pulse?, specks?, text?, at?, font?, ink?, text2? … (js/forgecolor.js clean), name?, tint? (a pet's name, its colour) } } } – only the slots that wear something reforged, every value checked; nothing otherwise. */
function forgeOf(forge) {
  const out = {};
  for (const slot of FORGE.KINDS) {
    const raw = forge && typeof forge === 'object' && Object.hasOwn(forge, slot) ? forge[slot] : null;
    const f = raw ? FORGE.clean({ ...raw, has: FORGE.EXTRAS }, slot) : null;
    if (f && FORGE.shows(f)) out[slot] = Object.fromEntries([...FORGE.EXTRAS, ...FORGE.BELONGS].filter((k) => f[k]).map((k) => [k, f[k]]));
  }
  return Object.keys(out).length ? { forge: out } : {};
}

/** { plusSet: {…} } – every list there, even an empty one (an empty list = nothing of that kind comes with Hammer+). */
function plusSetOf(set) {
  const clean = cleanPlusSet(set);
  return clean ? { plusSet: clean } : {};
}

/** Where Hammer+ is bought: its part of the website (the same address as „Kup Hammer+” in the launcher) – '' without an https site. */
function plusPage(config = {}) {
  const site = String(config.website ?? '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+$/.test(site) ? `${site}/launcher#plus` : '';
}

/**
 * { cosmetics: { wings, halo, haloStyle?, hat, pet, trail? } } when anything is worn – plain ids only – otherwise nothing. The
 * halo is `halo: true` (what Hammer Clients before this launcher read – they show the golden one) and which one.
 */
function lookOf(look) {
  const id = (v) => (typeof v === 'string' && /^[a-z0-9_-]{1,32}$/.test(v) ? v : '');
  const halo = id(look?.halo === true ? 'halo' : look?.halo);
  const trail = id(look?.trail);
  // the item skins (Hammer Client 2.9: sword, pickaxe, bow – an older one ignores them), only the ones worn
  // … and the wardrobe (Hammer Client 3.0.3: shirt, pants, shoes, hands, neck, face, back, aura), the title and the entrance (3.0.3), the same way
  const skins = Object.fromEntries([...ITEM_SKIN_SLOTS, ...WARDROBE_SLOTS, ...TRAVEL_SLOTS, ...STYLE_SLOTS].map((s) => [s, id(look?.[s])]).filter(([, v]) => v));
  const clean = { wings: id(look?.wings), halo: Boolean(halo), ...(halo && { haloStyle: halo }), hat: id(look?.hat), pet: id(look?.pet), ...(trail && { trail }), ...skins };
  return clean.wings || clean.halo || clean.hat || clean.pet || trail || Object.keys(skins).length ? { cosmetics: clean } : {};
}

/**
 * Puts the mod in place (or removes it). Returns { active, reason? }.
 * client: the result of loadHammerClient(). links, plus, cape and api go into config/hammerclient-launcher.json
 * (see launcherFile above).
 */
async function syncHammerClient({ instance, client = NONE, content, links = {}, plus = null, cape = '', capeDesign = '', api = '', cosmetics = null, season = null, unlocked = null, plusSet = null, graphics = null, turbo = false, guard = false, cardInside = false, effects = null, friends = false, forge = null, itemsAt = null, menus = null, borderless = null, live = false }) {
  const mods = path.join(instance.dir, 'mods');
  const target = path.join(mods, FILE);
  const supported = supports(instance, client);
  if (!supported || instance.hammerClient === false) {
    fs.rmSync(target, { force: true });
    return { active: false, reason: supported ? 'off' : 'unsupported' };
  }
  // Switched off by hand in the mods list (.disabled) – respect it.
  if (fs.existsSync(`${target}.disabled`)) return { active: false, reason: 'disabled' };
  const jar = client.bytesFor(instance.mcVersion);
  if (!jar) {
    // A jar left from another game version would stop the game from starting – better no menu than no game.
    fs.rmSync(target, { force: true });
    return { active: false, reason: 'missing' };
  }
  fs.mkdirSync(mods, { recursive: true });
  // Fabric API first: the mod needs it, and Fabric refuses to start a game with a mod whose dependency is missing.
  // When it cannot be fetched (Modrinth offline or busy), the game starts without Hammer Client instead.
  // (On the old games – Legacy Fabric, 1.8.9 – the mod brings what it needs itself: no Fabric API there.)
  const API_JAR = /^(fabric-api|qfapi).*\.jar$/i;
  const hasApi = () => fs.readdirSync(mods).some((f) => API_JAR.test(f));
  if (!isLegacy(instance.mcVersion) && !hasApi()) {
    try {
      await content.install(instance, { projectId: 'fabric-api', type: 'mod' });
      // It was here all the time, only switched off in Mody („install” then has nothing to do): on again, like any library
      // a mod needs – or the game would stop with „Mody się nie zgadzają”.
      const off = hasApi() ? null : fs.readdirSync(mods).find((f) => f.endsWith('.disabled') && API_JAR.test(f.slice(0, -'.disabled'.length)));
      if (off) fs.renameSync(path.join(mods, off), path.join(mods, off.slice(0, -'.disabled'.length)));
    } catch (err) {
      fs.rmSync(target, { force: true });
      throw new Error(`nie udało się pobrać Fabric API (${err?.message ?? err}) – gra uruchomi się bez Hammer Client`, { cause: err });
    }
  }
  // The launcher's file before the jar: the mod must never start with a file left from an earlier session (a Hammer+
  // that has ended since, a cape taken off). When it cannot be written the old one goes; when even that fails, the
  // game starts without Hammer Client rather than with yesterday's Hammer+.
  const configDir = path.join(instance.dir, 'config');
  const file = path.join(configDir, 'hammerclient-launcher.json');
  try {
    fs.mkdirSync(configDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(launcherFile({ links, plus, cape, capeDesign, api, cosmetics, season, unlocked, plusSet, graphics, turbo, guard, cardInside, effects, friends, forge, itemsAt, menus, borderless, live }), null, 2));
  } catch (err) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      fs.rmSync(target, { force: true });
      throw new Error(`nie udało się zapisać ustawień Hammer Client (${err?.code ?? err?.message ?? err}) – gra uruchomi się bez Hammer Client`, { cause: err });
    }
  }
  if (!fs.existsSync(target) || !fs.readFileSync(target).equals(jar)) fs.writeFileSync(target, jar);
  return { active: true };
}

/**
 * Writes config/hammerclient-launcher.json again for a game that already runs: a look picked in the launcher while
 * playing (a trail, wings, a cape …) – Hammer Client 2.7.2 reads what the player wears from it again within two
 * seconds. Only where the file is (Hammer Client is in that game); written beside and moved over, so the game never
 * reads half a file. Never throws – false when it could not be written.
 */
function rewriteLauncherFile(instanceDir, args) {
  if (!instanceDir) return false;
  const file = path.join(instanceDir, 'config', 'hammerclient-launcher.json');
  if (!fs.existsSync(file)) return false;
  const text = JSON.stringify(launcherFile(args), null, 2);
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
    return true;
  } catch {
    fs.rmSync(tmp, { force: true });
    try {
      // the game held the file at that very moment (Windows will not replace an open file): straight in instead
      fs.writeFileSync(file, text);
      return true;
    } catch {
      return false;
    }
  }
}

module.exports = { loadHammerClient, syncHammerClient, launcherFile, rewriteLauncherFile, plusPage, supports, javaNeed, compareVersions, FILE, INDEX, LEGACY_VERSIONS };
