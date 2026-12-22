'use strict';

/**
 * Optymalizacja → „Kontrola modów”: mods in an instance that fight each other, do the same job twice or cannot work
 * in it at all – found from the files themselves (the mod id inside the jar, the Modrinth slug when the launcher
 * knows it, the file name as the last resort). Every finding has a one-click fix: the files to switch off. Nothing is
 * deleted – a switched-off file gets „.disabled” and Mody → Zainstalowane switches it back on.
 *
 * Only pairs that are known to break a start or to do the same work twice are listed – two mods that merely overlap
 * (a minimap beside Hammer Client's own) are the player's choice and are left alone.
 */

const fs = require('node:fs');
const path = require('node:path');
const { gameEra } = require('./optimizer');
const { zipNames } = require('./preflight');

/** The file the launcher itself keeps Hammer Client in – every other copy in mods/ is a leftover. */
const { FILE: OWN_CLIENT_JAR } = require('./hammerclient');

/**
 * How a known mod is recognised: its ids inside the jar, its Modrinth slugs, and the start of its file name for a
 * jar that carries neither (OptiFine has no mod file at all).
 */
const KNOWN = {
  optifine: { ids: ['optifine', 'optifabric'], slugs: ['optifabric'], file: /^(preview[_ -])?optifine|^optifabric/i },
  sodium: { ids: ['sodium'], slugs: ['sodium'], file: /^sodium-(fabric|neoforge|forge|mc|\d)/i },
  embeddium: { ids: ['embeddium'], slugs: ['embeddium'], file: /^embeddium-/i },
  rubidium: { ids: ['rubidium'], slugs: ['rubidium'], file: /^rubidium-/i },
  magnesium: { ids: ['magnesium'], slugs: ['magnesium'], file: /^magnesium-/i },
  xenon: { ids: ['xenon'], slugs: ['xenon-forge'], file: /^xenon-/i },
  iris: { ids: ['iris'], slugs: ['iris'], file: /^iris-/i },
  oculus: { ids: ['oculus'], slugs: ['oculus'], file: /^oculus-/i },
  indium: { ids: ['indium'], slugs: ['indium'], file: /^indium-/i },
  moreculling: { ids: ['moreculling'], slugs: ['moreculling'], file: /^moreculling-/i },
  cullleaves: { ids: ['cull-leaves', 'cullleaves'], slugs: ['cull-leaves'], file: /^cull-?leaves-/i },
  sodiumleafculling: { ids: ['sodiumleafculling'], slugs: ['sodiumleafculling'], file: /^sodiumleafculling-/i },
  culllessleaves: { ids: ['cull-less-leaves', 'culllessleaves'], slugs: ['cull-less-leaves'], file: /^cull-?less-?leaves-/i },
  starlight: { ids: ['starlight'], slugs: ['starlight', 'starlight-forge'], file: /^starlight-/i },
  phosphor: { ids: ['phosphor'], slugs: ['phosphor'], file: /^phosphor-/i },
  scalablelux: { ids: ['scalablelux'], slugs: ['scalablelux'], file: /^scalablelux-/i },
  ebe: { ids: ['enhancedblockentities'], slugs: ['ebe'], file: /^enhancedblockentities-/i },
  bbe: { ids: ['betterblockentities', 'bbe'], slugs: ['better-block-entities'], file: /^betterblockentities-|^bbe-/i },
  lithium: { ids: ['lithium'], slugs: ['lithium'], file: /^lithium-/i },
  canary: { ids: ['canary'], slugs: ['canary'], file: /^canary-/i },
  radium: { ids: ['radium'], slugs: ['radium'], file: /^radium-/i },
  connector: { ids: ['connector', 'connectormod'], slugs: ['connector'], file: /^connector-/i },
  hammer: { ids: ['hammerclient'], slugs: [], file: /^hammer[-_ ]?client/i },
};

const low = (x) => String(x ?? '').toLowerCase();
const is = (mod, name) => {
  const k = KNOWN[name];
  return k.ids.includes(low(mod.modId)) || k.slugs.includes(low(mod.slug)) || (!mod.modId && !mod.slug && k.file.test(mod.file));
};
const pick = (mods, ...names) => mods.filter((m) => names.some((n) => is(m, n)));
const titles = (mods) => mods.map((m) => m.title || m.file);

/** Numbers of a version text, for „which of two files is newer” (1.21.1-0.6.13 → [1, 21, 1, 0, 6, 13]). */
const numbers = (text) => (String(text ?? '').match(/\d+/g) ?? []).map(Number);
function newerFirst(a, b) {
  const [x, y] = [numbers(a.versionNumber), numbers(b.versionNumber)];
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  }
  return (b.mtime ?? 0) - (a.mtime ?? 0);
}

/** Sodium's own version from its version text („mc1.21.1-0.6.13-fabric” → [0, 6]) – null when it cannot be told. */
function sodiumVersion(mod) {
  const m = /(?:^|[^\d.])0\.(\d+)\.\d+/.exec(String(mod?.versionNumber ?? ''));
  return m ? [0, Number(m[1])] : null;
}

/**
 * The loaders a jar is made for, from the files inside it: [] when it says nothing (a plain library – no claim).
 * Read once per file and size.
 */
const loaderCache = new Map();
function loadersOfJar(full) {
  let key = full;
  try {
    const stat = fs.statSync(full);
    key = `${full}|${stat.size}|${stat.mtimeMs}`;
  } catch {
    return [];
  }
  if (loaderCache.has(key)) return loaderCache.get(key);
  // Only the jar's list of files is read (its last few kilobytes) – a folder of 300 mods must not hold the start up.
  const found = [];
  const names = zipNames(full);
  if (names) {
    if (names.has('fabric.mod.json')) found.push('fabric');
    if (names.has('quilt.mod.json')) found.push('quilt');
    if (names.has('META-INF/neoforge.mods.toml')) found.push('neoforge');
    if (names.has('META-INF/mods.toml')) found.push('forge');
    if (names.has('mcmod.info')) found.push('forge');
  }
  if (loaderCache.size > 2000) loaderCache.clear();
  loaderCache.set(key, found);
  return found;
}

/** Can an instance with this loader and game version load a jar made for `made`? */
function loaderFits(made, loader, mcVersion) {
  if (!made.length) return true;
  if (loader === 'fabric') return made.includes('fabric');
  if (loader === 'quilt') return made.includes('quilt') || made.includes('fabric');
  if (loader === 'forge') return made.includes('forge');
  // NeoForge read Forge's mods.toml until it got its own file with Minecraft 1.20.5
  if (loader === 'neoforge') return made.includes('neoforge') || (made.includes('forge') && gameEra(mcVersion) < gameEra('1.20.5'));
  return true;
}

const LOADER_NAMES = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' };

/**
 * What is wrong with the mods of an instance: [{ key, level: 'error' | 'warning', title, text, off: [file names],
 * names: [what those files are called], action }] – `off` is what the fix switches off.
 *   mods      content.list(instance, 'mod') – only switched-on files count
 *   loaders   (file name) => the loaders its jar is made for; default reads the jar in the instance's mods folder
 */
function check(instance, mods, { loaders = null } = {}) {
  if (!instance || instance.loader === 'vanilla') return [];
  const on = (mods ?? []).filter((m) => m.enabled !== false);
  const found = [];
  const taken = new Set(); // files a finding already switches off – not named twice
  const add = (key, level, title, text, off, action) => {
    const files = off.filter((m) => !taken.has(m.file));
    if (!files.length) return;
    for (const m of files) taken.add(m.file);
    found.push({ key, level, title, text, off: files.map((m) => m.file), names: titles(files), action });
  };

  // An old copy of Hammer Client put into mods/ by hand: the game sees the mod twice and refuses to start.
  const strays = pick(on, 'hammer').filter((m) => m.file !== OWN_CLIENT_JAR);
  add('old-hammer', 'error', 'Stara kopia Hammer Client w folderze mods', 'Launcher sam wkłada właściwą wersję Hammer Client przy każdym starcie gry. Z drugą kopią gra widzi ten sam mod dwa razy i się nie uruchomi.', strays, 'Wyłącz starą kopię');

  // OptiFine beside Sodium (or its Forge ports, or Iris / Oculus): both replace the way the world is drawn.
  const optifine = pick(on, 'optifine');
  const renderers = pick(on, 'sodium', 'embeddium', 'rubidium', 'magnesium', 'xenon', 'iris', 'oculus');
  if (optifine.length && renderers.length) {
    add('optifine-sodium', 'error', `OptiFine i ${titles(renderers)[0]} naraz`, `Oba zmieniają rysowanie świata i razem zwykle wywalają grę przy starcie. ${titles(renderers)[0]} jest szybszy i działa z resztą modów, więc lepiej zostawić jego.`, optifine, 'Wyłącz OptiFine');
  }

  // Two engines that draw the world: only one of Sodium and its ports can run.
  const engines = pick(on, 'sodium', 'embeddium', 'rubidium', 'magnesium', 'xenon');
  if (new Set(engines.map((m) => ['sodium', 'embeddium', 'rubidium', 'magnesium', 'xenon'].find((n) => is(m, n)))).size > 1) {
    const order = instance.loader === 'forge' || instance.loader === 'neoforge' ? ['embeddium', 'sodium', 'rubidium', 'xenon', 'magnesium'] : ['sodium', 'embeddium', 'rubidium', 'xenon', 'magnesium'];
    const keep = order.map((n) => engines.find((m) => is(m, n))).find(Boolean);
    add('two-renderers', 'error', 'Dwa mody, które rysują świat', `Te mody rysują świat i nie działają razem: ${titles(engines).join(', ')}. Zostaje ${keep.title || keep.file}.`, engines.filter((m) => m !== keep), 'Zostaw jeden');
  }

  // Indium beside Sodium 0.6+ (Minecraft 1.21 and newer): Sodium does Indium's job itself and stops the start.
  const indium = pick(on, 'indium');
  const sodium = pick(on, 'sodium')[0];
  if (indium.length && sodium) {
    const v = sodiumVersion(sodium);
    if (v ? v[1] >= 6 : gameEra(instance.mcVersion) >= gameEra('1.21')) {
      add('indium-sodium', 'error', 'Indium razem z nowym Sodium', 'Sodium od wersji 0.6 ma Indium w sobie – z osobnym Indium gra zatrzyma się przy starcie.', indium, 'Wyłącz Indium');
    }
  }

  // The same mod in two files (an old build left beside the new one): the loader refuses duplicates.
  const byId = new Map();
  for (const m of on) {
    const id = low(m.modId);
    if (!id || is(m, 'hammer')) continue;
    byId.set(id, [...(byId.get(id) ?? []), m]);
  }
  for (const [id, files] of byId) {
    if (files.length < 2) continue;
    const sorted = [...files].sort(newerFirst);
    add(`duplicate:${id}`, 'error', `Ten sam mod w dwóch plikach: ${sorted[0].title || id}`, `Ten mod jest w folderze ${files.length} razy – gra nie uruchomi się z duplikatem. Zostaje najnowszy plik: ${sorted[0].file}.`, sorted.slice(1), 'Zostaw najnowszy');
  }

  // Mods made for another loader: the game does not load them, and some stop the start.
  if (!pick(on, 'connector').length) {
    const made = (m) => {
      try {
        return loaders ? loaders(m.file) : loadersOfJar(path.join(instance.dir, 'mods', m.file));
      } catch {
        return [];
      }
    };
    const wrong = on.map((m) => ({ m, made: made(m) })).filter((x) => !loaderFits(x.made, instance.loader, instance.mcVersion));
    if (wrong.length) {
      const forWhat = [...new Set(wrong.flatMap((x) => x.made))].map((l) => LOADER_NAMES[l] ?? l).join(' / ');
      const here = LOADER_NAMES[instance.loader] ?? instance.loader;
      add('wrong-loader', 'error', wrong.length === 1 ? `Mod dla innego loadera: ${titles([wrong[0].m])[0]}` : `Mody dla innego loadera (${wrong.length})`, `${wrong.length === 1 ? `Ten plik jest dla ${forWhat}, a ta instancja ma ${here} – gra go nie wczyta albo zatrzyma się przy starcie.` : `Te pliki są dla ${forWhat}, a ta instancja ma ${here} – gra ich nie wczyta albo zatrzyma się przy starcie.`} Poszukaj wersji dla ${here} w zakładce Mody.`, wrong.map((x) => x.m), wrong.length === 1 ? 'Wyłącz ten mod' : 'Wyłącz te mody');
    }
  }

  // Two mods that hide leaves inside trees: the work is done twice and the leaves can flicker.
  const leaves = pick(on, 'moreculling', 'sodiumleafculling', 'cullleaves', 'culllessleaves');
  if (leaves.length > 1) {
    const keep = ['moreculling', 'sodiumleafculling', 'cullleaves', 'culllessleaves'].map((n) => leaves.find((m) => is(m, n))).find(Boolean);
    add('two-leaf-culling', 'warning', 'Dwa mody od liści', `Te mody ukrywają te same liście w środku drzew: ${titles(leaves).join(', ')}. Drugi nic nie daje, a liście mogą migać. Zostaje ${keep.title || keep.file}.`, leaves.filter((m) => m !== keep), 'Zostaw jeden');
  }

  // Two light engines: each rewrites the same code of the game.
  const lights = pick(on, 'scalablelux', 'starlight', 'phosphor');
  if (new Set(lights.map((m) => ['scalablelux', 'starlight', 'phosphor'].find((n) => is(m, n)))).size > 1) {
    const keep = ['scalablelux', 'starlight', 'phosphor'].map((n) => lights.find((m) => is(m, n))).find(Boolean);
    add('two-light-engines', 'error', 'Dwa silniki światła', `Te mody przepisują ten sam kawałek gry i razem się wywalają: ${titles(lights).join(', ')}. Zostaje ${keep.title || keep.file}.`, lights.filter((m) => m !== keep), 'Zostaw jeden');
  }

  // Two mods that speed up chests, signs and beds the same way.
  const chests = pick(on, 'ebe', 'bbe');
  if (pick(on, 'ebe').length && pick(on, 'bbe').length) {
    const keep = pick(on, 'ebe')[0];
    add('two-block-entities', 'warning', 'Dwa mody od skrzyń i tabliczek', `Te mody przyspieszają te same bloki: ${titles(chests).join(', ')}. Razem skrzynie mogą znikać albo migać. Zostaje ${keep.title || keep.file}.`, chests.filter((m) => m !== keep), 'Zostaw jeden');
  }

  // Lithium and its ports change the same game code – one of them is enough.
  const physics = pick(on, 'lithium', 'canary', 'radium');
  if (new Set(physics.map((m) => ['lithium', 'canary', 'radium'].find((n) => is(m, n)))).size > 1) {
    const keep = ['lithium', 'radium', 'canary'].map((n) => physics.find((m) => is(m, n))).find(Boolean);
    add('two-lithium', 'error', 'Lithium w dwóch wersjach', `To ten sam mod przepisany na inne loadery: ${titles(physics).join(', ')}. Razem się wywalają. Zostaje ${keep.title || keep.file}.`, physics.filter((m) => m !== keep), 'Zostaw jeden');
  }
  return found;
}

/**
 * The one-click fix: switches off the files of the findings with these keys (all of them with `keys` = ['*']).
 * Returns [{ key, title, names }] – what was really switched off. `content` is content.js (list, setEnabled).
 */
function fix(instance, keys, { content, loaders = null } = {}) {
  const wanted = new Set([keys].flat());
  const done = [];
  for (const finding of check(instance, content.list(instance, 'mod'), { loaders })) {
    if (!wanted.has('*') && !wanted.has(finding.key)) continue;
    for (const file of finding.off) content.setEnabled(instance, 'mod', file, false);
    done.push({ key: finding.key, title: finding.title, names: finding.names });
  }
  return done;
}

module.exports = { check, fix, loadersOfJar, loaderFits, sodiumVersion, KNOWN, OWN_CLIENT_JAR };
