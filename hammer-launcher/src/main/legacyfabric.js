'use strict';

/**
 * Fabric before Minecraft 1.14 is Legacy Fabric: the very same Fabric Loader, with its own intermediary names, its
 * own LWJGL 2 build and its own meta server (meta.legacyfabric.net). For the player it stays „Fabric”: an instance
 * of 1.8.9 with loader „fabric” simply gets the Legacy Fabric profile.
 */

const fs = require('node:fs');
const path = require('node:path');
const { inTime } = require('./net');

const META = 'https://meta.legacyfabric.net';
const UA = { 'user-agent': 'Hammer-Launcher/1.0 (hammerclient.com)' };

/** Release numbers only: 1.8.9 → [1, 8, 9]; anything else (snapshots, 26.x) → null. */
function parts(mc) {
  const m = /^1\.(\d+)(?:\.(\d+))?$/.exec(String(mc ?? ''));
  return m ? [1, Number(m[1]), Number(m[2] ?? 0)] : null;
}

/** Minecraft 1.3 – 1.13.2 (where Fabric itself has no intermediary): Fabric means Legacy Fabric there. */
function isLegacy(mc) {
  const p = parts(mc);
  return Boolean(p) && p[1] >= 3 && p[1] <= 13;
}

/** The version id the profile is saved under – apart from Fabric's own ids, so the two never mix. */
const versionIdOf = (mc, loader) => `${mc}-legacyfabric${loader}`;

/** Loader versions for one game version, newest first: [{ version, stable }] (empty: no Legacy Fabric for it). */
async function legacyVersions(mc, { fetchFn = fetch } = {}) {
  const res = await inTime(fetchFn)(`${META}/v2/versions/loader/${encodeURIComponent(mc)}`, { headers: UA });
  if (res.status === 400 || res.status === 404) return [];
  if (!res.ok) throw new Error(`Legacy Fabric: HTTP ${res.status}`);
  const list = await res.json();
  if (!Array.isArray(list)) return [];
  return list.filter((a) => typeof a?.loader?.version === 'string').map((a) => ({ version: a.loader.version, stable: a.loader.stable !== false }));
}

/** group:artifact:version(:classifier) → the path of its jar in a Maven repository. */
function mavenPath(name, classifier) {
  const [group, artifact, version] = String(name).split(':');
  return `${group.replace(/\./g, '/')}/${artifact}/${version}/${artifact}-${version}${classifier ? `-${classifier}` : ''}.jar`;
}

/**
 * The profile gives native libraries (LWJGL 2) only as `natives` + `url`; the library installer ignores `url` for
 * natives and looks for them at libraries.minecraft.net, where Legacy Fabric's build is not. Each native classifier
 * gets its own download address in `downloads.classifiers`, as Mojang writes it.
 */
function withNativeUrls(libraries) {
  return (Array.isArray(libraries) ? libraries : []).map((lib) => {
    if (!lib || !lib.natives || !lib.url || lib.downloads?.classifiers) return lib;
    const base = String(lib.url).endsWith('/') ? lib.url : `${lib.url}/`;
    const classifiers = {};
    for (const raw of Object.values(lib.natives)) {
      for (const classifier of new Set([String(raw).replace('${arch}', '64'), String(raw).replace('${arch}', '32')])) {
        const p = mavenPath(lib.name, classifier);
        classifiers[classifier] = { path: p, url: base + p, sha1: '', size: -1 };
      }
    }
    return { ...lib, downloads: { ...(lib.downloads || {}), classifiers } };
  });
}

/** The LWJGL 2 build of Legacy Fabric their profiles named until 25 December 2026 (the game was tested with it). */
const LWJGL = '2.9.4+legacyfabric.18';

/**
 * Since 25 December 2026 the profiles come without LWJGL, and the game then starts with Mojang's build of 2015, which
 * does not know the Java the mods need (on Linux it stops at once: „libjawt.so: version SUNWprivate_1.1 not found”).
 * Their build is still in their repository, so it is named here. 1.13 has LWJGL 3 and needs none.
 */
function withLwjgl(mc, libraries) {
  const list = Array.isArray(libraries) ? libraries : [];
  const p = parts(mc);
  if (!p || p[1] > 12 || list.some((lib) => /^org\.lwjgl(\.lwjgl)?:lwjgl:/.test(String(lib?.name)))) return list;
  const url = 'https://maven.legacyfabric.net/';
  return [
    ...list,
    { name: `org.lwjgl.lwjgl:lwjgl:${LWJGL}`, url },
    { name: `org.lwjgl.lwjgl:lwjgl_util:${LWJGL}`, url },
    { name: `org.lwjgl.lwjgl:lwjgl-platform:${LWJGL}`, url, extract: { exclude: ['META-INF/'] }, natives: { linux: 'natives-linux', osx: 'natives-osx', windows: 'natives-windows' } },
  ];
}

/** A profile saved without LWJGL gets it (looked at before every start; writes only when something is missing). */
function repairLegacyFabric({ minecraftVersion, id, minecraft }) {
  const file = path.join(minecraft, 'versions', id, `${id}.json`);
  const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
  const libraries = withNativeUrls(withLwjgl(minecraftVersion, profile.libraries));
  if (libraries.length === profile.libraries?.length) return false;
  fs.writeFileSync(file, JSON.stringify({ ...profile, libraries }));
  return true;
}

/**
 * Writes the Legacy Fabric profile of (mc, loader) into versions/<id>/<id>.json and returns the id. The libraries
 * it lists (the loader, ASM, LWJGL 2) are fetched afterwards like any version's.
 */
async function installLegacyFabric({ minecraftVersion, version, minecraft, fetchFn = fetch }) {
  if (!/^[\w.+-]{1,40}$/.test(String(version))) throw new Error(`Zła wersja Legacy Fabric: ${version}`);
  const res = await inTime(fetchFn)(`${META}/v2/versions/loader/${encodeURIComponent(minecraftVersion)}/${encodeURIComponent(version)}/profile/json`, { headers: UA });
  if (!res.ok) throw new Error(`Legacy Fabric: HTTP ${res.status}`);
  const profile = await res.json();
  if (!profile || typeof profile !== 'object' || !profile.mainClass || profile.inheritsFrom !== minecraftVersion) {
    throw new Error('Legacy Fabric zwrócił zły profil wersji');
  }
  const id = versionIdOf(minecraftVersion, version);
  profile.id = id;
  profile.libraries = withNativeUrls(withLwjgl(minecraftVersion, profile.libraries));
  const dir = path.join(minecraft, 'versions', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(profile));
  return id;
}

module.exports = { isLegacy, legacyVersions, installLegacyFabric, repairLegacyFabric, versionIdOf, withLwjgl, withNativeUrls, mavenPath, META, LWJGL };
