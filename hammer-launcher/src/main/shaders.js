'use strict';

/**
 * „Shadery dopasowane do komputera” (Optymalizacja): one click puts a shader pack that suits the computer into an
 * instance and switches it on.
 *   1. Iris – the shader loader – goes in the way the optimiser installs its own mods (resolveMods + installPlanned
 *      in optimizer.js), so its required dependencies come along: every Iris build on Modrinth requires Sodium, and
 *      Sodium is installed with it where it is missing.
 *   2. The newest build of the chosen pack for this game version goes into shaderpacks/ (content.installVersion –
 *      the SHA-1 Modrinth gives is checked like for every other download, and an older build of the same pack is
 *      replaced only after the new one is in place).
 *   3. config/iris.properties gets shaderPack=<file name> and enableShaders=true – the two keys Iris itself reads
 *      (IrisConfig#load in Iris's source: shaderPack is a name inside shaderpacks/, and shaders are on unless
 *      enableShaders says "false"). Every other line of the file – the player's own Iris settings – stays as it was.
 * Which pack: one of three weights, picked from the graphics card the launcher can see (see suggest). It is only a
 * suggestion – shaders always cost frames, the card says so plainly, and the player can take any other pack,
 * switch shaders off again or remove the pack. Iris runs on Fabric, Quilt and NeoForge (its loaders on Modrinth);
 * an instance with another loader gets a plain explanation instead.
 */

const fs = require('node:fs');
const path = require('node:path');
const { resolveMods, installPlanned, classifyGpu, PERFORMANCE_MODS } = require('./optimizer');
const { LOADER_NAMES } = require('./installer');
const { replaceFile } = require('./store');
const { safeName } = require('./net');
const { fileReason } = require('./fsutil');

const GB = 1024 ** 3;
const IRIS = PERFORMANCE_MODS.find((m) => m.slug === 'iris');
// Every Iris build on Modrinth requires Sodium. A fresh Iris brings it as its dependency anyway; asking for it as well
// puts it back where Iris is there but Sodium was removed (the game would not start without it).
const SODIUM = PERFORMANCE_MODS.find((m) => m.slug === 'sodium');
/** The loaders Iris is built for on Modrinth (a Quilt instance runs its Fabric builds). */
const IRIS_LOADERS = ['fabric', 'quilt', 'neoforge'];
/** Builds of a pack made for Iris – every pack below tags its builds "iris" and "optifine"; only Iris is asked for. */
const PACK_LOADERS = ['iris'];

/**
 * The three weights, lightest first. A pack's weight is what the launcher thinks it costs – a guide, not a
 * measurement: light for integrated and weak cards, medium for dedicated ones, heavy for strong ones (see suggest).
 */
const SHADER_TIERS = {
  light: { label: 'Lekkie' },
  medium: { label: 'Średnie' },
  heavy: { label: 'Ciężkie' },
};

/**
 * The packs – slugs on Modrinth, each one checked against the real API (project_type "shader", builds for Iris,
 * new builds for current game versions). The first pack of a weight is the one the launcher proposes; the others
 * are a different look of about the same weight. What `why` says comes from the authors' own descriptions.
 *   notOnApple  the author says it does not work on Apple graphics (Photon: "NOT compatible with Apple GPUs")
 */
const SHADER_PACKS = [
  { slug: 'makeup-ultra-fast-shaders', name: 'MakeUp – Ultra Fast', tier: 'light', why: 'Najlżejsza z tych paczek – każdy efekt (cienie, chmury, odbicia) można wyłączyć.' },
  { slug: 'complementary-reimagined', name: 'Complementary Reimagined', tier: 'medium', why: 'Najpopularniejsza paczka: wygląda jak Minecraft, tylko ładniej. Ma profile od „Potato” do „Ultra”.' },
  { slug: 'bsl-shaders', name: 'BSL Shaders', tier: 'medium', why: 'Klasyka: jasne, kolorowe światło i miękkie cienie.' },
  { slug: 'photon-shader', name: 'Photon', tier: 'heavy', why: 'Półrealistyczne niebo, chmury, mgła i światło.', notOnApple: true },
  { slug: 'solas-shader', name: 'Solas', tier: 'heavy', why: 'Baśniowy styl z kolorowym światłem.' },
];
const TIER_PACK = Object.fromEntries(Object.keys(SHADER_TIERS).map((t) => [t, SHADER_PACKS.find((p) => p.tier === t).slug]));

/* ── which weight suits the computer ── */

// Cards strong enough for the heavy packs: GeForce RTX x070 / x080 / x090 (20 to 50 series), Radeon RX 6700 and up,
// RX 7700 and up, RX 9070. Everything else that is dedicated gets the medium weight – the launcher would rather
// propose too little than too much.
const STRONG = /rtx\s*[2-9]0[789]0|rx\s*(6[789]\d0|7[789]\d0|9070)/;
// Dedicated cards that are weaker than many integrated ones: GeForce MX and GT, GTX 400 to 700 (2010–2014), old
// Radeon R5 / R7 / HD, RX 540 / 550.
const WEAK = /geforce\s*(mx|gt)\s*\d|\bmx\s?\d{3}|\bgt\s?\d{3,4}|gtx\s*[4-7]\d0\b|radeon\s*(r[57]\b|hd\b)|rx\s*5[45]0\b/;
// Graphics inside the processor that classifyGpu takes for a card of its own: a plain Apple M chip, Radeon (RX) Vega
// 3 to 11 of the Ryzen APUs (the dedicated Vega cards are 56 and 64), Intel "Arc Graphics" of the Core Ultra chips.
const BUILT_IN = /apple m\d(?!.*(pro|max|ultra))|vega\s*([3-9]|1[01])\b|\barc\s*graphics/;
// The laptop version of a card is a good deal slower than the desktop one of the same name.
const LAPTOP = /laptop|mobile|max-q|\b(rtx|rx)\s*\d{4}m\b/;
const RANK = ['unknown', 'software', 'integrated', 'dedicated', 'highend'];
const plain = (name) => String(name ?? '').toLowerCase().replace(/\((r|tm)\)/g, '');

/** The card the game runs on: with several (a laptop) the best one – the same rule as classifyGpu. */
function bestCard(names) {
  let best = null;
  let rank = -1;
  for (const name of names) {
    const r = RANK.indexOf(classifyGpu(name));
    if (r > rank) [best, rank] = [name, r];
  }
  return best;
}

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060" – null without a name. */
function cardName(raw) {
  if (!raw) return null;
  let s = String(raw);
  const angle = /^ANGLE \((.*)\)$/.exec(s);
  if (angle) s = angle[1].split(', ')[1] ?? angle[1];
  return s.replace(/\(R\)|\(TM\)|\(0x[0-9a-f]+\)/gi, '').replace(/\s*(Direct3D|vs_|OpenGL|Vulkan).*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
}

/**
 * The weight to propose, from what the launcher can read about the computer (systemInfo: gpu, gpus, totalMem,
 * cpuCores, platform – the video memory is not known, so it is never guessed):
 *   light   no card seen (software rendering), a card it does not know, an integrated card (Intel, AMD Radeon
 *           Graphics / Vega, the GPU inside a plain Apple M chip), a weak dedicated one (GeForce MX / GT, old
 *           Radeon), or at most 6 GB of memory
 *   heavy   a strong desktop card (see STRONG) with 16 GB of memory and 6+ threads – and never Apple graphics, on
 *           which the heaviest pack does not work
 *   medium  every other dedicated card (a strong one in a laptop too)
 * → { tier, pack (slug), card (a readable name, or null), kind (classifyGpu), apple, why (one Polish sentence) }.
 */
function suggest({ gpu = null, gpus = [], totalMem = 0, cpuCores = 4, platform = process.platform } = {}) {
  const names = [...new Set([gpus ?? [], gpu].flat().filter(Boolean).map(String))];
  const best = bestCard(names);
  const s = plain(best);
  let kind = classifyGpu(best ?? '');
  if (BUILT_IN.test(s)) kind = 'integrated';
  const apple = /\bapple\b/.test(s) || platform === 'darwin';
  const ram = totalMem / GB;
  const pick = (tier, why) => ({ tier, pack: TIER_PACK[tier], card: cardName(best), kind, apple, why });
  if (kind === 'software') return pick('light', 'Nie widzę karty graficznej – gra rysuje na samym procesorze, więc shadery będą bardzo wolne. Jeśli chcesz spróbować, to tylko z najlżejszą paczką.');
  if (kind === 'unknown') return pick('light', 'Nie rozpoznałem karty graficznej, więc na wszelki wypadek proponuję najlżejszą paczkę.');
  if (kind === 'integrated') return pick('light', 'Zintegrowana karta graficzna dzieli pamięć z procesorem – lekka paczka to najbezpieczniejszy wybór.');
  if (WEAK.test(s)) return pick('light', 'To jedna ze słabszych kart dedykowanych – lekka paczka to najbezpieczniejszy wybór.');
  // A "8 GB" computer reports a little less than 8 GB – hence 6.5 for the ones with 6 GB and less.
  if (ram > 0 && ram <= 6.5) return pick('light', `Masz ${Math.round(ram)} GB pamięci RAM – przy shaderach to mało, więc proponuję najlżejszą paczkę.`);
  if (STRONG.test(s) && !apple) {
    if (LAPTOP.test(s)) return pick('medium', 'Karta w laptopie ma mniej mocy niż ta sama w komputerze stacjonarnym – bezpieczniej zacząć od średnich shaderów.');
    if (ram >= 15 && cpuCores >= 6) return pick('heavy', 'Mocna karta graficzna, dużo pamięci i rdzeni – możesz spróbować najbardziej efektownych shaderów.');
    return pick('medium', 'Mocna karta graficzna, ale reszta komputera (pamięć albo procesor) jest słabsza – bezpieczniej zacząć od średnich shaderów.');
  }
  if (apple) return pick('medium', 'Na kartach Apple nie działa część ciężkich paczek (np. Photon) – proponuję średnią wagę.');
  return pick('medium', 'Karta dedykowana – to dobry poziom na popularne, dobrze zoptymalizowane paczki.');
}

/* ── config/iris.properties (java.util.Properties: ISO-8859-1, \uXXXX for everything else) ── */

const CONTINUES = /(?:^|[^\\])(?:\\\\)*\\$/; // a line that ends in an odd number of backslashes goes on in the next one
const UNESCAPE = { t: '\t', n: '\n', r: '\r', f: '\f' };
const ESCAPE = { '\t': '\\t', '\n': '\\n', '\r': '\\r', '\f': '\\f', '\\': '\\\\' };

function unescapeProperty(text) {
  return String(text).replace(/\\(u[0-9a-fA-F]{4}|.?)/g, (_, c) => (c.length === 5 ? String.fromCharCode(parseInt(c.slice(1), 16)) : (UNESCAPE[c] ?? c)));
}

/** A key or value the way Properties#store writes it: separators, comment signs and backslashes escaped, \uXXXX outside ASCII. */
function escapeProperty(text, { key = false } = {}) {
  let out = '';
  const s = String(text ?? '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    const code = s.charCodeAt(i);
    if (ch === ' ') out += key || i === 0 ? '\\ ' : ' ';
    else if (ESCAPE[ch]) out += ESCAPE[ch];
    else if ('=:#!'.includes(ch)) out += `\\${ch}`;
    else if (code < 0x20 || code > 0x7e) out += `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
    else out += ch;
  }
  return out;
}

/**
 * The logical lines of a .properties file, as Properties#load reads them: [{ lines: [the natural lines], key, value }]
 * – key and value null for a comment (# or !) or an empty line. A key ends at the first unescaped =, : or space.
 */
function propertyLines(text) {
  const natural = String(text ?? '').split(/\r\n|\r|\n/);
  if (natural.at(-1) === '') natural.pop();
  const out = [];
  for (let i = 0; i < natural.length; i += 1) {
    const lines = [natural[i]];
    let logical = natural[i].replace(/^[ \t\f]+/, '');
    if (!logical || logical[0] === '#' || logical[0] === '!') {
      out.push({ lines, key: null, value: null });
      continue;
    }
    while (CONTINUES.test(logical) && i + 1 < natural.length) {
      i += 1;
      lines.push(natural[i]);
      logical = logical.slice(0, -1) + natural[i].replace(/^[ \t\f]+/, '');
    }
    let k = 0;
    while (k < logical.length && !'=: \t\f'.includes(logical[k])) k += logical[k] === '\\' ? 2 : 1;
    let v = k;
    while (v < logical.length && ' \t\f'.includes(logical[v])) v += 1;
    if (logical[v] === '=' || logical[v] === ':') v += 1;
    while (v < logical.length && ' \t\f'.includes(logical[v])) v += 1;
    out.push({ lines, key: unescapeProperty(logical.slice(0, k)), value: unescapeProperty(logical.slice(v).replace(CONTINUES, (m) => m.slice(0, -1))) });
  }
  return out;
}

/** key → value of a .properties text (a key written twice: the last one counts, as in Java). */
function parseProperties(text) {
  const out = {};
  for (const l of propertyLines(text)) if (l.key != null) out[l.key] = l.value;
  return out;
}

/**
 * The text with some keys set – each to one line in the place of its first appearance (later copies go; Java would
 * have read the last one), the missing ones at the end. Comments, other keys and the line endings stay as they were.
 */
function mergeProperties(text, values) {
  const src = String(text ?? '');
  const eol = /\r\n/.test(src) ? '\r\n' : '\n';
  const done = new Set();
  const out = [];
  const line = (k) => `${escapeProperty(k, { key: true })}=${escapeProperty(values[k])}`;
  for (const l of propertyLines(src)) {
    if (l.key == null || !Object.hasOwn(values, l.key)) out.push(...l.lines);
    else if (!done.has(l.key)) {
      done.add(l.key);
      out.push(line(l.key));
    }
  }
  for (const k of Object.keys(values)) if (!done.has(k)) out.push(line(k));
  return `${out.join(eol)}${eol}`;
}

const irisFile = (instanceDir) => path.join(instanceDir, 'config', 'iris.properties');

/** What config/iris.properties says (key → value), or null when Iris has never written it and neither has the launcher. */
function readIrisConfig(instanceDir) {
  try {
    return parseProperties(fs.readFileSync(irisFile(instanceDir), 'latin1'));
  } catch {
    return null;
  }
}

/** Sets keys of config/iris.properties – a temp file put in place, so a crash never leaves half a file behind. */
function writeIrisConfig(instanceDir, values) {
  const file = irisFile(instanceDir);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'latin1') : '';
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, mergeProperties(current, values), 'latin1');
    replaceFile(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    if (typeof err?.code !== 'string') throw err;
    throw new Error(`Nie udało się zapisać ustawień Irisa: ${fileReason(err)}. Jeśli gra jest włączona, zamknij ją i spróbuj ponownie.`, { cause: err });
  }
  return file;
}

/* ── the service ── */

const NOTES = {
  vanilla: 'Shadery potrzebują moda Iris, a on działa z loaderem Fabric, Quilt albo NeoForge. Zmień loader instancji, żeby je włączyć.',
  forge: 'Iris nie działa z Forge – shadery jednym kliknięciem działają w instancjach Fabric, Quilt i NeoForge. Na Forge shadery daje mod Oculus (Mody → Zestawy → Shadery), a paczkę wybiera się wtedy w grze.',
  version: (i) => `Iris nie ma jeszcze wersji dla Minecrafta ${i.mcVersion} z loaderem ${LOADER_NAMES[i.loader] ?? i.loader}, a bez niego shadery nie działają. Wybierz inną wersję gry albo zajrzyj tu po aktualizacji Irisa.`,
};

/** Whether Iris can run in the instance at all (the loader only – the game version is asked of Modrinth). */
function supportOf(instance) {
  if (IRIS_LOADERS.includes(instance?.loader)) return { ok: true, reason: null, note: null };
  return { ok: false, reason: 'loader', note: instance?.loader === 'forge' ? NOTES.forge : NOTES.vanilla };
}

const tierList = () => Object.entries(SHADER_TIERS).map(([key, t]) => ({ key, ...t }));

function createShaders({ modrinth, content }) {
  const packEntry = (p) => ({ ...p, type: 'shader', loaders: PACK_LOADERS });
  // Mods and packs copied in by hand are matched with Modrinth first, so they count as installed (best effort).
  const identify = (instance) => Promise.all(['mod', 'shader'].map((t) => Promise.resolve().then(() => content.identify?.(instance, t)).catch(() => null)));

  /**
   * The pack Iris is set to use: { file, title, slug (one of SHADER_PACKS, or null), enabled, present, removable }
   * – null when none is set. `present`: the pack is in shaderpacks/; `removable`: it is a .zip the launcher lists.
   */
  function current(instance) {
    const conf = readIrisConfig(instance.dir);
    const file = conf?.shaderPack?.trim();
    if (!file || file === '(internal)') return null;
    const listed = content.list(instance, 'shader').find((x) => x.file === file) ?? null;
    const entry = SHADER_PACKS.find((p) => p.slug === listed?.slug) ?? null;
    let present = Boolean(listed?.enabled);
    if (!listed) {
      try {
        present = fs.existsSync(path.join(content.folder(instance, 'shader'), safeName(file)));
      } catch {
        present = false; // a name Iris would not find either
      }
    }
    return { file, title: entry?.name ?? listed?.title ?? file, slug: entry?.slug ?? null, enabled: conf.enableShaders !== 'false', present, removable: Boolean(listed) };
  }

  /**
   * Everything the card shows: { supported, reason, note, suggestion, tiers, packs, iris, current }.
   * `system` is systemInfo(). Not supported (another loader, or no Iris for this game version): `note` says why in
   * one sentence. Throws only when Modrinth cannot be reached.
   */
  async function info(instance, system = {}) {
    const suggestion = suggest(system);
    const base = { suggestion, tiers: tierList(), packs: [], iris: null, current: null };
    const support = supportOf(instance);
    if (!support.ok) return { ...base, supported: false, reason: support.reason, note: support.note };
    await identify(instance);
    const [iris, ...packs] = await resolveMods({ modrinth, content, instance, items: [IRIS, ...SHADER_PACKS.map(packEntry)] });
    if (iris.error) throw new Error('Nie udało się sprawdzić Irisa na Modrinth. Sprawdź internet i spróbuj ponownie.');
    if (!iris.available) return { ...base, supported: false, reason: 'version', note: NOTES.version(instance) };
    const now = current(instance);
    return {
      ...base,
      supported: true,
      reason: null,
      note: null,
      iris: { installed: iris.installed, version: iris.version.number },
      packs: packs.map((p) => ({ slug: p.slug, name: p.name, tier: p.tier, why: p.why, available: p.available, error: Boolean(p.error), installed: p.installed, version: p.version?.number ?? null, blocked: p.notOnApple && suggestion.apple ? 'Nie działa na kartach Apple' : null })),
      current: now,
    };
  }

  /** A switched-off file of a project ("….disabled") is switched on again – Iris and the pack must be seen by the game. */
  function switchOn(instance, type, projectId) {
    const item = content.list(instance, type).find((x) => x.projectId === projectId);
    if (item && !item.enabled) content.setEnabled(instance, type, item.file, true);
    return item?.file ?? null;
  }

  /**
   * „Zainstaluj i włącz”: Iris (with Sodium where it is missing), the newest build of the pack for this game version
   * in shaderpacks/, and iris.properties pointing at it with shaders on. Nothing is half done on the player's side:
   * the pack is looked up before anything is installed, and the config is written only after the pack is in place.
   * → { pack: { slug, name, file, version }, installed, skipped, warnings }.
   */
  async function apply(instance, { slug, system = {}, onProgress } = {}) {
    const support = supportOf(instance);
    if (!support.ok) throw new Error(support.note);
    const pack = SHADER_PACKS.find((p) => p.slug === slug);
    if (!pack) throw new Error('Nieznana paczka shaderów.');
    if (pack.notOnApple && suggest(system).apple) throw new Error(`${pack.name} nie działa na kartach graficznych Apple – wybierz inną paczkę.`);
    await identify(instance);
    const [iris, sodium, found] = await resolveMods({ modrinth, content, instance, items: [IRIS, SODIUM, packEntry(pack)] });
    if (iris.error) throw new Error('Nie udało się sprawdzić Irisa na Modrinth. Sprawdź internet i spróbuj ponownie.');
    if (!iris.available) throw new Error(NOTES.version(instance));
    if (found.error) throw new Error(`Nie udało się sprawdzić paczki ${pack.name} na Modrinth. Spróbuj ponownie za chwilę.`);
    if (!found.available) throw new Error(`${pack.name} nie ma jeszcze wersji dla Minecrafta ${instance.mcVersion} – wybierz inną paczkę.`);

    // 1. Iris and Sodium – exactly as „Zainstaluj” in the performance mods would put them in. Without either of them
    //    the pack is of no use (and Iris without Sodium stops the game from starting), so a failure ends here.
    const loaders = [iris, sodium].filter((m) => m.available);
    const mods = await installPlanned({ content, modrinth, instance, mods: loaders, onProgress });
    if (mods.failed.length) throw new Error(mods.warnings.at(-1) ?? 'Nie udało się zainstalować Irisa.');
    for (const m of loaders) switchOn(instance, 'mod', m.version.projectId);

    // 2. The pack. The same build already there is not downloaded again – only switched on, if it was off.
    const label = `Pobieranie: ${pack.name}`;
    onProgress?.({ label, done: 0, total: 1 });
    const have = content.installedProjects(instance).get(found.version.projectId);
    let file = have?.type === 'shader' && have.versionId === found.version.id ? switchOn(instance, 'shader', found.version.projectId) : null;
    if (!file) {
      const version = await modrinth.version(found.version.id);
      if (!version) throw new Error(`Nie udało się sprawdzić paczki ${pack.name} na Modrinth. Spróbuj ponownie za chwilę.`);
      const project = await modrinth.project(version.project_id).catch(() => null);
      file = await content.installVersion(instance, 'shader', version, project, { onProgress: (done, total) => onProgress?.({ label, done, total: total || 1 }) });
    }

    // 3. Iris is told to use it.
    writeIrisConfig(instance.dir, { shaderPack: file, enableShaders: 'true' });
    onProgress?.({ label, done: 1, total: 1 });
    return { pack: { slug: pack.slug, name: pack.name, file, version: found.version.number }, installed: mods.installed, skipped: mods.skipped, warnings: mods.warnings };
  }

  /** „Wyłącz shadery” / „Włącz ponownie”: only enableShaders changes – the pack and its settings stay. → current(). */
  function setEnabled(instance, enabled) {
    const now = current(instance);
    if (enabled && !now) throw new Error('Najpierw wybierz paczkę shaderów i kliknij „Zainstaluj i włącz”.');
    if (now || readIrisConfig(instance.dir)) writeIrisConfig(instance.dir, { enableShaders: enabled ? 'true' : 'false' });
    return current(instance);
  }

  /**
   * „Usuń paczkę”: the active pack leaves shaderpacks/ (with the settings Iris keeps next to it, <file>.txt) and Iris
   * is told to use none, with shaders off (an empty shaderPack is how Iris itself writes "no pack"). Iris itself
   * stays – without a pack the game looks as usual. → { title, file }.
   */
  function remove(instance) {
    const now = current(instance);
    if (!now) throw new Error('W tej instancji nie ma ustawionej paczki shaderów.');
    if (!now.removable) throw new Error(`Paczki „${now.file}” launcher nie usunie – nie ma jej na liście shaderów tej instancji. Wyłącz shadery albo usuń ją z folderu shaderpacks.`);
    content.remove(instance, 'shader', now.file);
    fs.rmSync(path.join(content.folder(instance, 'shader'), safeName(`${now.file}.txt`)), { force: true });
    writeIrisConfig(instance.dir, { shaderPack: '', enableShaders: 'false' });
    return { title: now.title, file: now.file };
  }

  return { info, apply, setEnabled, remove, current };
}

module.exports = { createShaders, suggest, supportOf, cardName, mergeProperties, parseProperties, escapeProperty, readIrisConfig, writeIrisConfig, SHADER_PACKS, SHADER_TIERS, IRIS_LOADERS };
