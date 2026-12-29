'use strict';

/**
 * Mods, resource packs and shader packs of an instance. Files live in mods/, resourcepacks/, shaderpacks/;
 * a disabled file gets ".disabled" at the end (the game ignores it). Where a file came from (Modrinth project,
 * version, icon) is remembered in .hammer/content.json, so the list shows names, icons and update badges.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { download, safeName, sha1File } = require('./net');
const { pickVersion, primaryFile, loadersFor } = require('./modrinth');
const { readJarMeta } = require('./jarmeta');
const { fileReason } = require('./fsutil');
const { PACK_FILE } = require('./potato');

/**
 * Libraries a mod's own fabric.mod.json / quilt.mod.json can ask for, by mod id → their Modrinth project. Modrinth's
 * list of a version's dependencies is written by hand and is sometimes missing one (More Culling 0.24.6 for 1.20.1
 * needs Cloth Config and lists nothing) – the game then refuses to start. After a download the jar is read and a
 * library from this list that is still missing comes along too.
 */
const LIBRARIES = {
  'cloth-config': 'cloth-config',
  'cloth-config2': 'cloth-config',
  'fabric-api': 'fabric-api',
  fabric: 'fabric-api',
  'fabric-language-kotlin': 'fabric-language-kotlin',
  architectury: 'architectury-api',
  yet_another_config_lib_v3: 'yacl',
  fzzy_config: 'fzzy-config',
  midnightlib: 'midnightlib',
  owo: 'owo-lib',
  forgeconfigapiport: 'forge-config-api-port',
  puzzleslib: 'puzzles-lib',
  balm: 'balm',
  geckolib: 'geckolib',
  iceberg: 'iceberg',
  resourcefullib: 'resourceful-lib',
  collective: 'collective',
};

// (plugins/ is a folder of „Mój serwer” on Paper – host.js hands its server over as if it were an instance)
const DIRS = { mod: 'mods', resourcepack: 'resourcepacks', shader: 'shaderpacks', plugin: 'plugins' };
const EXT = { mod: ['.jar'], resourcepack: ['.zip'], shader: ['.zip'], plugin: ['.jar'] };

function createContent({ modrinth, fetchFn }) {
  const indexFile = (instance) => path.join(instance.dir, '.hammer', 'content.json');
  const loadIndex = (instance) => {
    const idx = readJson(indexFile(instance), {});
    for (const t of Object.keys(DIRS)) idx[t] ??= {};
    return idx;
  };
  const saveIndex = (instance, idx) => writeJson(indexFile(instance), idx);
  const folder = (instance, type) => path.join(instance.dir, DIRS[type] ?? DIRS.mod);
  const baseName = (file) => file.replace(/\.disabled$/, '');

  /** Files of one type: [{ file, enabled, size, title, version, projectId, iconUrl, sha1, description }]. */
  function list(instance, type = 'mod') {
    const dir = folder(instance, type);
    if (!fs.existsSync(dir)) return [];
    const idx = loadIndex(instance);
    let changed = false;
    const items = [];
    for (const file of fs.readdirSync(dir)) {
      const base = baseName(file);
      if (!EXT[type].some((e) => base.toLowerCase().endsWith(e))) continue;
      if (type === 'resourcepack' && base === PACK_FILE) continue; // „Potato graphics”: the launcher's own, switched in Optymalizacja
      const full = path.join(dir, file);
      const stat = fs.statSync(full);
      if (!stat.isFile()) continue;
      let meta = idx[type][base];
      if (!meta || meta.size !== stat.size) {
        // New file (copied by hand) or replaced: read its metadata once.
        const jar = type === 'mod' ? readJarMeta(full) : null;
        meta = { ...(meta?.size === stat.size ? meta : {}), size: stat.size, sha1: sha1File(full), title: jar?.name ?? meta?.title ?? base.replace(/\.(jar|zip)$/i, ''), versionNumber: jar?.version ?? meta?.versionNumber ?? null, description: jar?.description ?? meta?.description ?? '', modId: jar?.id ?? null };
        idx[type][base] = meta;
        changed = true;
      }
      items.push({ file: base, enabled: !file.endsWith('.disabled'), size: stat.size, ...meta });
    }
    // Forget files that were deleted by hand.
    for (const name of Object.keys(idx[type])) {
      if (!fs.existsSync(path.join(dir, name)) && !fs.existsSync(path.join(dir, `${name}.disabled`))) {
        delete idx[type][name];
        changed = true;
      }
    }
    if (changed) saveIndex(instance, idx);
    return items.sort((a, b) => String(a.title).localeCompare(String(b.title), 'pl'));
  }

  /** Looks up files that aren't linked to Modrinth yet (by SHA-1) and fills in names and icons. */
  async function identify(instance, type = 'mod') {
    const items = list(instance, type).filter((i) => !i.projectId && i.sha1);
    if (!items.length) return 0;
    const found = await modrinth.versionsByHashes(items.map((i) => i.sha1));
    const projects = await modrinth.projects([...new Set(Object.values(found).map((v) => v.project_id))]);
    const byId = new Map((projects ?? []).map((p) => [p.id, p]));
    const idx = loadIndex(instance);
    let n = 0;
    for (const item of items) {
      const v = found[item.sha1];
      if (!v) continue;
      const p = byId.get(v.project_id);
      idx[type][item.file] = { ...idx[type][item.file], projectId: v.project_id, versionId: v.id, versionNumber: v.version_number, title: p?.title ?? item.title, iconUrl: p?.icon_url ?? null, slug: p?.slug ?? null, description: p?.description ?? item.description };
      n += 1;
    }
    saveIndex(instance, idx);
    return n;
  }

  function installedProjects(instance) {
    const idx = loadIndex(instance);
    const map = new Map();
    for (const type of Object.keys(DIRS)) for (const [file, m] of Object.entries(idx[type])) if (m.projectId) map.set(m.projectId, { type, file, ...m });
    return map;
  }

  async function writeVersion(instance, type, version, project, onProgress) {
    const file = primaryFile(version);
    if (!file) throw new Error(`Brak pliku do pobrania: ${project?.title ?? version.name}`);
    const name = safeName(file.filename);
    const dir = folder(instance, type);
    await download(file.url, path.join(dir, name), { sha1: file.hashes?.sha1, fetchFn, onProgress });
    const idx = loadIndex(instance);
    idx[type][name] = { size: file.size, sha1: file.hashes?.sha1, projectId: version.project_id, versionId: version.id, versionNumber: version.version_number, title: project?.title ?? version.name, iconUrl: project?.icon_url ?? null, slug: project?.slug ?? null, description: project?.description ?? '' };
    saveIndex(instance, idx);
    return name;
  }

  /**
   * Puts one exact Modrinth version into the instance – no dependency lookup, nothing replaced by a newer build.
   * Used when an instance is rebuilt from a recipe (recipe.js): the list there is complete and exact.
   * `version` and `project` are Modrinth's own objects; the file name and address come from them. Returns the file name.
   */
  async function installVersion(instance, type, version, project, { onProgress } = {}) {
    if (!(type in DIRS)) throw new Error('Nieznany rodzaj dodatku.');
    const file = primaryFile(version);
    if (!file) throw new Error(`Brak pliku do pobrania: ${project?.title ?? version?.name ?? '?'}`);
    if (!EXT[type].some((e) => String(file.filename).toLowerCase().endsWith(e))) throw new Error(`Plik ${safeName(file.filename)} nie pasuje do rodzaju dodatku.`);
    const existing = installedProjects(instance).get(version.project_id);
    const name = await writeVersion(instance, type, version, project, onProgress);
    if (existing && existing.versionId !== version.id) dropOld(instance, existing, type, name);
    return name;
  }

  /**
   * Another version of a project went in as `name`: the file of the old version goes. Only now – after the new
   * file is in place – so a download that fails (no connection, a wrong checksum) never costs the player the
   * version that worked. When the new file took the very name of the old one, only a switched-off copy is left to remove.
   * An old file that cannot go (Windows: the running game holds it) stays the only one: two versions of one mod in mods/
   * and the game does not start any more.
   */
  function dropOld(instance, old, type, name) {
    if (old.type === type && old.file === name) return void fs.rmSync(path.join(folder(instance, type), safeName(`${name}.disabled`)), { force: true });
    try {
      removeFile(instance, old.type, old.file);
    } catch (err) {
      try {
        removeFile(instance, type, name);
      } catch {
        // (the new one held too – the error below says what to do)
      }
      throw err;
    }
  }

  /**
   * One change to a content file. On Windows a running game keeps its mods' .jar files open, so switching one off or
   * removing it is refused – said in Polish with what to do, instead of a raw EBUSY / EPERM.
   */
  function onFile(what, name, fn) {
    try {
      return fn();
    } catch (err) {
      if (typeof err?.code !== 'string') throw err;
      throw new Error(`${what} „${name}”: ${fileReason(err)}. Jeśli gra jest włączona, zamknij ją i spróbuj ponownie.`, { cause: err });
    }
  }

  function removeFile(instance, type, name) {
    const dir = folder(instance, type);
    onFile('Nie udało się usunąć pliku', name, () => {
      for (const f of [name, `${name}.disabled`]) fs.rmSync(path.join(dir, safeName(f)), { force: true });
    });
    const idx = loadIndex(instance);
    delete idx[type][name];
    saveIndex(instance, idx);
    return true; // the list takes the row away on an answer – "nothing" reads there as "it failed"
  }

  /**
   * Installs a Modrinth project (newest fitting version, or `versionId`) with its required dependencies.
   * Returns { installed: [titles], skipped: [titles], warnings: [text],
   * enabled: [titles of libraries that were here switched off and are on again] }.
   */
  async function install(instance, { projectId, versionId, type = 'mod' }, { onProgress } = {}) {
    const result = { installed: [], skipped: [], warnings: [], enabled: [] };
    const have = installedProjects(instance);
    const loaders = loadersFor(type, instance.loader, instance.mcVersion);
    if (type === 'mod' && instance.loader === 'vanilla') throw new Error('Mody wymagają loadera (Fabric, Quilt, NeoForge albo Forge) – zmień go w ustawieniach instancji.');
    const seen = new Set();
    const library = type === 'plugin' ? 'plugin' : 'mod'; // what the things it requires are
    const libraryLoaders = loadersFor(library, instance.loader, instance.mcVersion);

    async function one(pid, vid, depType, depth) {
      if (depth > 6 || (!pid && !vid)) return;
      const version = vid ? await modrinth.version(vid) : pickVersion(await modrinth.versions(pid, { loaders: depType === library ? libraryLoaders : loaders, gameVersions: [instance.mcVersion] }), { mcVersion: instance.mcVersion, loaders: depType === library ? libraryLoaders : loaders });
      const project = await modrinth.project(version?.project_id ?? pid);
      if (!version) {
        const msg = `${project?.title ?? pid}: brak wersji dla Minecrafta ${instance.mcVersion}${loaders.length ? ` (${loaders.join('/')})` : ''}.`;
        if (depth === 0) throw new Error(msg);
        result.warnings.push(`Wymagana zależność – ${msg}`);
        return;
      }
      if (seen.has(version.project_id)) return;
      seen.add(version.project_id);
      // What it requires comes first. A mod left in mods/ without a library it needs stops the game from starting,
      // and the next try would take the mod for installed and never ask for the library again: when a required
      // download fails, the mod itself is not written.
      for (const dep of version.dependencies ?? []) {
        if (dep.dependency_type === 'incompatible' && dep.project_id && have.has(dep.project_id)) {
          result.warnings.push(`${project?.title} nie działa razem z ${have.get(dep.project_id).title} – wyłącz jeden z nich.`);
        }
        if (dep.dependency_type !== 'required') continue;
        if (dep.project_id && (have.has(dep.project_id) || seen.has(dep.project_id))) {
          wake(have.get(dep.project_id));
          continue;
        }
        await one(dep.project_id, dep.version_id && !dep.project_id ? dep.version_id : null, library, depth + 1);
      }
      const existing = have.get(version.project_id);
      if (existing && (depth > 0 || existing.versionId === version.id)) {
        result.skipped.push(project?.title ?? existing.title);
      } else {
        const name = await writeVersion(instance, depType, version, project, onProgress);
        try {
          if (depType === 'mod') await librariesOf(name, depth);
        } catch (err) {
          // a library it needs did not come: the mod goes too, as when Modrinth lists the library (see above)
          removeFile(instance, depType, name);
          throw err;
        }
        if (existing) dropOld(instance, existing, depType, name); // another version of the same project
        result.installed.push(project?.title ?? version.name);
      }
    }

    /** A library that is here but switched off (its mods were switched off once) would stop the start: on again. */
    function wake(item) {
      if (!item?.file || fs.existsSync(path.join(folder(instance, library), safeName(item.file)))) return;
      setEnabled(instance, library, item.file, true);
      result.enabled.push(item.title ?? item.file);
    }

    /** The libraries the jar itself names that Modrinth did not list (LIBRARIES) and the instance does not have. */
    async function librariesOf(name, depth) {
      const meta = readJarMeta(path.join(folder(instance, 'mod'), safeName(name)));
      if (!meta?.depends?.some((id) => LIBRARIES[id])) return;
      const have2 = installedProjects(instance);
      const present = list(instance, 'mod'); // also jars copied in by hand (their mod id)
      const slugs = new Set(present.map((m) => m.slug).filter(Boolean));
      const ids = new Set(present.map((m) => m.modId).filter(Boolean));
      for (const id of meta.depends) {
        const slug = LIBRARIES[id];
        if (!slug) continue;
        if (slugs.has(slug) || ids.has(id)) {
          wake(present.find((m) => m.slug === slug || m.modId === id));
          continue;
        }
        const lib = await modrinth.project(slug);
        if (!lib?.id || have2.has(lib.id) || seen.has(lib.id)) continue;
        await one(lib.id, null, 'mod', depth + 1);
      }
    }

    await one(projectId, versionId, type, 0);
    return result;
  }

  function setEnabled(instance, type, name, enabled) {
    const dir = folder(instance, type);
    const on = path.join(dir, safeName(name));
    const off = `${on}.disabled`;
    onFile(enabled ? 'Nie udało się włączyć pliku' : 'Nie udało się wyłączyć pliku', name, () => {
      if (enabled && fs.existsSync(off)) fs.renameSync(off, on);
      if (!enabled && fs.existsSync(on)) fs.renameSync(on, off);
    });
    return true;
  }

  /** [{ file, title, current, latest: { id, versionNumber } }] – newer versions on Modrinth for this game version. */
  async function checkUpdates(instance, type = 'mod') {
    const items = list(instance, type).filter((i) => i.sha1);
    if (!items.length) return [];
    const loaders = loadersFor(type, instance.loader, instance.mcVersion);
    const latest = await modrinth.updates(items.map((i) => i.sha1), { loaders, gameVersions: [instance.mcVersion] });
    return items
      .filter((i) => latest[i.sha1] && latest[i.sha1].id !== i.versionId && !(latest[i.sha1].files ?? []).some((f) => f.hashes?.sha1 === i.sha1))
      .map((i) => ({ file: i.file, title: i.title, current: i.versionNumber, latest: { id: latest[i.sha1].id, versionNumber: latest[i.sha1].version_number } }));
  }

  /**
   * Copies files the player picked or dropped into the folder of `type` (an unknown type counts as mods, like in
   * folder()). Only the kind of file that list shows goes in – .jar for mods, .zip for packs: a resource pack
   * dropped on the Mods tab would be „added” and never seen again. Returns the names that were added.
   */
  function importFiles(instance, type, files) {
    const kind = type in DIRS ? type : 'mod';
    const dir = folder(instance, kind);
    fs.mkdirSync(dir, { recursive: true });
    const added = [];
    for (const file of Array.isArray(files) ? files : []) {
      const name = safeName(path.basename(String(file)));
      if (!EXT[kind].some((e) => name.toLowerCase().endsWith(e))) continue;
      const target = path.join(dir, name);
      if (path.resolve(String(file)) !== path.resolve(target)) fs.copyFileSync(String(file), target); // (picked from this very folder: it is here already)
      added.push(name);
    }
    return added;
  }

  /** What the list remembers about one file (Modrinth project and version, name, icon) – null when nothing. */
  function indexEntry(instance, type, name) {
    return loadIndex(instance)[type]?.[name] ?? null;
  }

  /** Writes (or, with null, forgets) what the list remembers about one file – used when an update is undone. */
  function setIndexEntry(instance, type, name, meta) {
    if (!(type in DIRS)) return;
    const idx = loadIndex(instance);
    if (meta) idx[type][name] = meta;
    else delete idx[type][name];
    saveIndex(instance, idx);
  }

  // (Replacing files with their newer versions lives in updates.js – it keeps a restore point for the way back.)
  return { list, identify, install, installVersion, importFiles, setEnabled, remove: (instance, type, name) => removeFile(instance, type, name), checkUpdates, installedProjects, folder, indexEntry, setIndexEntry };
}

module.exports = { createContent, DIRS };
