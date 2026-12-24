'use strict';

/**
 * The files of a server for „Mój serwer” (host.js), each from its own maker and checked against the checksum they give:
 *   vanilla  Mojang's server.jar (the version manifest → downloads.server, SHA-1)
 *   fabric   the same server.jar + Fabric's server launcher (meta.fabricmc.net), which brings the loader's libraries itself
 *   paper    PaperMC's build for that game version (fill.papermc.io, SHA-256) – plugins, and faster than Mojang's
 * Forge and NeoForge are not here yet.
 */

const fs = require('node:fs');
const path = require('node:path');
const { download, sha1File, userAgent } = require('./net');
const { compareVersions } = require('./hammerclient');
const { MAJOR, componentFor, javaMajorFor } = require('./java');

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC = 'https://meta.fabricmc.net/v2/versions';
const PAPER = 'https://fill.papermc.io/v3/projects/paper';
const HOSTS = {
  vanilla: ['piston-data.mojang.com', 'launcher.mojang.com'],
  fabric: ['meta.fabricmc.net'],
  paper: ['fill-data.papermc.io'],
};
const RELEASE = /^\d+\.\d+(?:\.\d+)?$/;

const KINDS = {
  paper: { name: 'Paper', folder: 'plugins', content: 'plugin', loader: 'paper', min: '1.8.8', jar: 'paper.jar' },
  fabric: { name: 'Fabric', folder: 'mods', content: 'mod', loader: 'fabric', min: '1.14', jar: 'fabric-server-launch.jar' },
  vanilla: { name: 'Vanilla', folder: null, content: null, loader: 'vanilla', min: '1.8', jar: 'server.jar' },
};

/**
 * Log4Shell (December 2021): a server of 1.7 – 1.18 can be taken over by a line of chat, unless it runs with the settings
 * Mojang published – a public server must never start without them. Paper fixed only the last build of some versions, so
 * its servers get them too – but not below 1.12: there Paper offers nothing but the fixed last builds, and its console
 * takes Mojang's settings for its own and says nothing at all (seen on 1.8.8). scripts/check-host.js tries the hole itself.
 */
const LOG4J = {
  old: { file: 'log4j2_17-111.xml', sha1: 'dd2b723346a8dcd48e7f4d245f6bf09e98db9696' }, // 1.7 – 1.11.2
  mid: { file: 'log4j2_112-116.xml', sha1: '02937d122c86ce73319ef9975b58896fc1b491d1' }, // 1.12 – 1.16.5
};
function log4jOf(mc) {
  if (compareVersions(mc, '1.12') < 0) return LOG4J.old;
  if (compareVersions(mc, '1.17') < 0) return LOG4J.mid;
  return null;
}

const NO_NET = (what) => `Nie udało się pobrać ${what} – sprawdź internet i spróbuj ponownie.`;
async function json(url, what, fetchFn) {
  let res;
  try {
    res = await fetchFn(url, { headers: { 'user-agent': userAgent(), accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    throw new Error(NO_NET(what), { cause: err });
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${NO_NET(what)} (HTTP ${res.status})`);
  try {
    return await res.json();
  } catch (err) {
    throw new Error(NO_NET(what), { cause: err });
  }
}

function createHostFiles({ fetchFn = (...a) => fetch(...a), versionsApi, now = () => Date.now() } = {}) {
  const cache = new Map();
  async function cached(key, fn, ttl = 10 * 60_000) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttl) return hit.value;
    const value = await fn();
    cache.set(key, { at: now(), value });
    return value;
  }

  /** The game versions a kind of server exists for, newest first. */
  async function versions(kind) {
    const k = KINDS[kind];
    if (!k) throw new Error('Nieznany rodzaj serwera.');
    const enough = (id) => RELEASE.test(id) && compareVersions(id, k.min) >= 0;
    if (kind === 'vanilla') return (await versionsApi.minecraftVersions()).map((v) => v.id).filter(enough);
    if (kind === 'fabric') return cached('fabric', async () => ((await json(`${FABRIC}/game`, 'listy wersji Fabric', fetchFn)) ?? []).filter((v) => v?.stable).map((v) => String(v.version)).filter(enough));
    return cached('paper', async () => {
      const project = await json(PAPER, 'listy wersji Paper', fetchFn);
      return Object.values(project?.versions ?? {}).flat().map(String).filter(enough).sort((a, b) => compareVersions(b, a));
    });
  }

  /** Mojang's file of one version → { url, sha1, size, component, major }. */
  const mojang = (mc) =>
    cached(`mojang:${mc}`, async () => {
      const list = await json(MANIFEST, 'listy wersji Minecrafta', fetchFn);
      const entry = list?.versions?.find((v) => v.id === mc);
      const detail = entry ? await json(entry.url, `danych Minecrafta ${mc}`, fetchFn) : null;
      const file = detail?.downloads?.server;
      if (!file?.url) throw new Error(`Mojang nie udostępnia serwera dla Minecrafta ${mc}.`);
      const major = detail.javaVersion?.majorVersion ?? javaMajorFor(mc);
      const component = detail.javaVersion?.component ?? componentFor(major);
      return { url: file.url, sha1: file.sha1, size: file.size, component, major: MAJOR[component] ?? major };
    });

  /** Paper's newest build of a version (a stable one when there is one) → { id, url, sha256, size, stable }. */
  const paperBuild = (mc) =>
    cached(`paper:${mc}`, async () => {
      const list = await json(`${PAPER}/versions/${encodeURIComponent(mc)}/builds`, `serwera Paper ${mc}`, fetchFn);
      const builds = (Array.isArray(list) ? list : []).filter((b) => b?.downloads?.['server:default']?.url).sort((a, b) => b.id - a.id);
      const stable = builds.find((b) => ['STABLE', 'RECOMMENDED'].includes(String(b.channel).toUpperCase()));
      const best = stable ?? builds[0];
      if (!best) throw new Error(`Paper nie ma jeszcze serwera dla Minecrafta ${mc}. Wybierz inną wersję albo rodzaj „Czysty Minecraft”.`);
      const file = best.downloads['server:default'];
      return { id: best.id, url: file.url, sha256: file.checksums?.sha256 ?? null, size: file.size ?? 0, stable: Boolean(stable) };
    });

  const sizeOf = (file) => {
    try {
      return fs.statSync(file).size;
    } catch {
      return -1;
    }
  };

  /** Mojang's server.jar into `dir` – kept when it is whole (`full`: looked at byte by byte). */
  async function vanillaJar(dir, mc, { onProgress, full }) {
    const file = await mojang(mc);
    const target = path.join(dir, 'server.jar');
    if (sizeOf(target) !== file.size || (full && sha1File(target) !== file.sha1)) {
      await download(file.url, target, { sha1: file.sha1, fetchFn, hosts: HOSTS.vanilla, onProgress: (d, t) => onProgress?.(d, t || file.size) });
    }
    return file;
  }

  /**
   * Everything a server needs besides Java. `have`: what is there from last time ({ key, build, loader }); `full`: „Napraw
   * pliki serwera” – all of it again. Without a connection the files that are there are enough.
   * → { jar, component, major, args: [JVM arguments], installed: { key, build, loader, component, major } }.
   */
  async function install({ kind, mc, dir, have = null, full = false, fresh = false, onProgress } = {}) {
    const k = KINDS[kind];
    if (!k) throw new Error('Nieznany rodzaj serwera.');
    fs.mkdirSync(dir, { recursive: true });
    const key = `${kind}|${mc}`;
    const same = have?.key === key;
    const jar = path.join(dir, k.jar);
    const complete = same && !full && sizeOf(jar) > 0 && (kind === 'paper' || sizeOf(path.join(dir, 'server.jar')) > 0);
    // (Paper's builds bring security fixes: a newer one of the same game version is taken when the caller asks to look)
    if (complete && !fresh) return result({ ...have });
    try {
      if (kind === 'vanilla') {
        const file = await vanillaJar(dir, mc, { onProgress, full });
        return await result({ key, build: null, loader: null, component: file.component, major: file.major });
      }
      if (kind === 'fabric') {
        const file = await vanillaJar(dir, mc, { onProgress, full });
        const loaders = await json(`${FABRIC}/loader/${encodeURIComponent(mc)}`, `Fabric dla ${mc}`, fetchFn);
        const loader = (loaders ?? []).find((x) => x?.loader?.stable)?.loader?.version ?? loaders?.[0]?.loader?.version;
        const installers = await json(`${FABRIC}/installer`, 'instalatora Fabric', fetchFn);
        const installer = (installers ?? []).find((x) => x?.stable)?.version;
        if (!loader || !installer) throw new Error(`Fabric nie ma serwera dla Minecrafta ${mc}.`);
        if (!complete || have?.loader !== loader) await download(`${FABRIC}/loader/${encodeURIComponent(mc)}/${encodeURIComponent(loader)}/${encodeURIComponent(installer)}/server/jar`, jar, { fetchFn, hosts: HOSTS.fabric, maxBytes: 20 * 1024 * 1024 });
        fs.writeFileSync(path.join(dir, 'fabric-server-launcher.properties'), 'serverJar=server.jar\n');
        return await result({ key, build: null, loader, component: file.component, major: file.major });
      }
      const [file, build] = await Promise.all([mojang(mc), paperBuild(mc)]);
      if (!complete || have?.build !== build.id) await download(build.url, jar, { sha256: build.sha256, fetchFn, hosts: HOSTS.paper, onProgress: (d, t) => onProgress?.(d, t || build.size) });
      return await result({ key, build: build.id, loader: null, component: file.component, major: file.major, beta: !build.stable });
    } catch (err) {
      if (complete) return result({ ...have }); // no connection: the server that is there starts all the same
      throw err;
    }

    async function result(installed) {
      const args = [];
      const fix = kind === 'paper' && compareVersions(mc, '1.12') < 0 ? null : log4jOf(mc);
      if (fix) {
        const target = path.join(dir, fix.file);
        if (sizeOf(target) <= 0 || sha1File(target) !== fix.sha1) await download(`https://launcher.mojang.com/v1/objects/${fix.sha1}/${fix.file}`, target, { sha1: fix.sha1, fetchFn, hosts: HOSTS.vanilla });
        args.push(`-Dlog4j.configurationFile=${fix.file}`);
      } else if (compareVersions(mc, '1.18.1') < 0) args.push('-Dlog4j2.formatMsgNoLookups=true');
      return { jar: k.jar, component: installed.component, major: installed.major, args, installed };
    }
  }

  return { versions, install, mojang, paperBuild };
}

module.exports = { createHostFiles, KINDS, LOG4J, log4jOf };
