'use strict';

/**
 * Gets an instance ready to play: the Minecraft version (game jar, libraries, assets), the Java runtime it needs,
 * and the mod loader (Fabric, Quilt, NeoForge or Forge). Already installed parts are checked and skipped – with a look
 * at each file once they were read from end to end (filecheck.js). Progress goes to the window through `progress` (see progress.js).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { Version } = require('@xmcl/core');
const installer = require('@xmcl/installer');
const { interceptors } = require('undici');
const { createAgent } = require('./proxy');
const { inTime } = require('./net');
const { ensureJava, componentOf, componentFor, majorOf, runtimeDir, detectJavaMajor } = require('./java');
const { loaderVersions, pickLoaderVersion } = require('./versions');
const legacyFabric = require('./legacyfabric');
const fileCheck = require('./filecheck');

// Node tries IPv6 and IPv4 in turn and gives each address only 250 ms by default – on a busy or slow connection
// (many parallel downloads) that drops working IPv4 connections. Give every attempt more time.
net.setDefaultAutoSelectFamilyAttemptTimeout?.(2000);

const RETRY_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETDOWN', 'ENETUNREACH', 'EHOSTDOWN', 'EHOSTUNREACH', 'EPIPE', 'ETIMEDOUT', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT'];

/**
 * Parallel downloads with retries and redirects (@xmcl reads the redirect history from the request context). A connection
 * that has gone quiet – a server that says nothing, a line that died while the computer slept – is given up after `headersMs`
 * / `bodyMs` and tried again: undici's own limit is five minutes, five times over for one file.
 */
function createDispatcher(connections = 16, { headersMs = 30_000, bodyMs = 60_000 } = {}) {
  return createAgent({ connections, pipelining: 1, headersTimeout: headersMs, bodyTimeout: bodyMs, connect: { timeout: 30_000, autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 2000 } }).compose(
    interceptors.retry({ maxRetries: 4, minTimeout: 500, maxTimeout: 8000, errorCodes: RETRY_CODES }),
    interceptors.redirect({ maxRedirections: 5 }),
  );
}

/** A version JSON that exists and parses – an interrupted download leaves an empty or cut-off file behind. */
function validVersionJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))?.id ? true : false;
  } catch {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
    return false;
  }
}

const NET_CODES = {
  ENOTFOUND: 'Brak internetu albo serwer jest nieosiągalny',
  EAI_AGAIN: 'Brak internetu albo serwer jest nieosiągalny',
  ECONNREFUSED: 'Serwer odrzucił połączenie',
  ECONNRESET: 'Połączenie zostało przerwane',
  ETIMEDOUT: 'Serwer nie odpowiada',
  ENETUNREACH: 'Sieć jest niedostępna',
  EHOSTUNREACH: 'Serwer jest nieosiągalny',
  UND_ERR_CONNECT_TIMEOUT: 'Serwer nie odpowiada',
  UND_ERR_HEADERS_TIMEOUT: 'Serwer nie odpowiada',
  UND_ERR_SOCKET: 'Połączenie zostało przerwane',
  ENOSPC: 'Brak miejsca na dysku',
  EACCES: 'Brak uprawnień do zapisu w folderze launchera',
  EPERM: 'Brak uprawnień do zapisu (plik może być otwarty w innym programie lub blokowany przez antywirusa)',
  EBUSY: 'Plik jest używany przez inny program',
};

/** The single errors of one download round (hundreds of files fail together as one AggregateError). */
const flatErrors = (e) => (e instanceof AggregateError || Array.isArray(e?.errors) ? e.errors.flatMap(flatErrors) : [e]);

/**
 * Runs a download round again when all that went wrong is a file that arrived damaged: one of the few thousand of a new game version
 * is enough to stop the start, and the next round fetches just that one. Anything else (no internet, no room on the disk) is an error
 * at once – broken connections were tried again already, by the dispatcher.
 */
async function healing(round, tries = 2) {
  for (let left = tries; ; left -= 1) {
    try {
      return await round();
    } catch (err) {
      const all = flatErrors(err);
      if (left <= 0 || !all.length || !all.every((e) => /Checksum/i.test(e?.name ?? ''))) throw err;
    }
  }
}

/** An archive that cannot be read: it arrived damaged (what yauzl, zlib and the installer library say about one). */
const brokenArchive = (e) => /^(InvalidZip|BadForgeInstallerJar)/.test(e?.name ?? '') || /^Z_(DATA|BUF)_ERROR$/.test(e?.code ?? '')
  || /central directory|local file header|unexpected end of file|too many length|incorrect (header|data) check|invalid (stored block|distance|block type|code length|literal)/i.test(e?.message ?? '');

/**
 * Forge's and NeoForge's installer comes without a checksum and is taken for whole when its last bytes are: one damaged in the middle would
 * be kept and never fetched again – that instance could not be installed any more. Such a jar is deleted and fetched anew.
 * `project` is its folder under libraries: ['net', 'minecraftforge', 'forge'].
 */
async function wholeInstaller(paths, project, version, round, tries = 2) {
  for (let left = tries; ; left -= 1) {
    try {
      return await round();
    } catch (err) {
      const all = flatErrors(err);
      if (left <= 0 || !all.length || !all.every((e) => brokenArchive(e?.cause ?? e) || brokenArchive(e))) throw err;
      const home = path.join(paths.root, 'libraries', ...project);
      for (const dir of fs.existsSync(home) ? fs.readdirSync(home).filter((name) => name.includes(version)) : []) {
        for (const file of fs.readdirSync(path.join(home, dir))) if (/-(installer\.jar|universal\.zip)$/.test(file)) fs.rmSync(path.join(home, dir, file), { force: true });
      }
    }
  }
}

/** One readable Polish sentence for download / install errors (AggregateError has no message of its own). */
function describeError(err) {
  const parts = new Set();
  for (const e of flatErrors(err)) {
    const inner = e?.cause ?? e?.error ?? e;
    const code = inner?.code ?? e?.code;
    const url = e?.url ?? e?.urls?.[0] ?? inner?.url;
    let host = '';
    try {
      host = url ? new URL(String(url)).host : '';
    } catch {
      host = '';
    }
    let text;
    if (NET_CODES[code]) text = NET_CODES[code];
    else if (inner?.name === 'TimeoutError') text = NET_CODES.ETIMEDOUT;
    else if (/Checksum/i.test(e?.name ?? '') || brokenArchive(inner) || brokenArchive(e)) text = 'Pobrany plik jest uszkodzony';
    else if (inner?.statusCode ?? e?.statusCode) text = `Serwer zwrócił błąd ${inner?.statusCode ?? e?.statusCode}`;
    else text = (e?.message || inner?.message || e?.name || '').trim();
    if (text) parts.add(host ? `${text} (${host})` : text);
  }
  const all = [...parts];
  const network = all.filter((t) => !t.startsWith('Pobrany plik jest uszkodzony'));
  const list = (network.length ? network : all).slice(0, 3);
  return list.length ? list.join('; ') : 'Nieznany błąd pobierania';
}

const versionJsonPath = (paths, id) => path.join(paths.versions, id, `${id}.json`);

/**
 * The game's own jar is there and as long as Mojang says. The version file is written first and the jar (30–40 MB)
 * after it, so a download cut off in between – Wi-Fi gone, the PC put to sleep, an antivirus taking the file away –
 * leaves a version that looks installed and can never start.
 */
function gameJarOk(paths, id) {
  try {
    const size = JSON.parse(fs.readFileSync(versionJsonPath(paths, id), 'utf8'))?.downloads?.client?.size;
    const real = fs.statSync(path.join(paths.versions, id, `${id}.jar`)).size;
    return Number.isFinite(size) ? real === size : real > 0;
  } catch {
    return false;
  }
}

/** … and it is the very one of Mojang (read from end to end – part of the long check only). */
async function gameJarWhole(paths, id) {
  const sha1 = JSON.parse(fs.readFileSync(versionJsonPath(paths, id), 'utf8'))?.downloads?.client?.sha1;
  if (!sha1) return true;
  const hash = crypto.createHash('sha1');
  for await (const part of fs.createReadStream(path.join(paths.versions, id, `${id}.jar`), { highWaterMark: 1 << 20 })) hash.update(part);
  return hash.digest('hex') === sha1;
}

/**
 * Vanilla Minecraft: version JSON + jar + libraries + assets.
 * `full` (after "Napraw instancję") checks everything against Mojang's checksums again, the game jar included.
 */
async function ensureMinecraft(paths, mcVersion, { progress, dispatcher, full = false } = {}) {
  const resolvedPath = versionJsonPath(paths, mcVersion);
  progress?.stage('minecraft', full ? 'Sprawdzanie wszystkich plików gry' : undefined);
  const installed = !full && validVersionJson(resolvedPath) && gameJarOk(paths, mcVersion);
  if (installed && (await fileCheck.stillThere(paths, mcVersion))) return JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  if (!installed || !(await gameJarWhole(paths, mcVersion))) {
    const list = await installer.getVersionList({ dispatcher, fetch: inTime() });
    const meta = list.versions.find((v) => v.id === mcVersion);
    if (!meta) throw new Error(`Nie ma takiej wersji Minecrafta: ${mcVersion}`);
    const task = installer.installTask(meta, paths.root, { side: 'client', dispatcher });
    await task.startAndWait(progress?.context('minecraft', task, full ? 'Sprawdzanie wszystkich plików gry' : undefined));
    await fileCheck.remember(paths, mcVersion);
  } else {
    // Installed before, and something is not as it was (or it is time again): every library and asset is checked and what is
    // missing or damaged fetched again.
    const resolved = await Version.parse(paths.root, mcVersion);
    const task = installer.installDependenciesTask(resolved, { side: 'client', dispatcher });
    await task.startAndWait(progress?.context('minecraft', task, 'Sprawdzanie plików gry'));
    await fileCheck.remember(paths, mcVersion);
  }
  return JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
}

/** The mod loader on top of vanilla; returns the version id to launch (e.g. fabric-loader-0.16.9-1.21.1). */
async function ensureLoader(paths, instance, { java, progress, dispatcher } = {}) {
  const { loader, mcVersion } = instance;
  if (loader === 'vanilla') return mcVersion;
  progress?.stage('loader', `Instalacja ${LOADER_NAMES[loader] ?? loader}`);
  const version = instance.loaderVersion || pickLoaderVersion(await loaderVersions(loader, mcVersion));
  if (!version) throw new Error(`${LOADER_NAMES[loader] ?? loader} nie wspiera Minecrafta ${mcVersion}.`);
  let id;
  if (loader === 'fabric' && legacyFabric.isLegacy(mcVersion)) id = await legacyFabric.installLegacyFabric({ minecraftVersion: mcVersion, version, minecraft: paths.root });
  else if (loader === 'fabric') id = await installer.installFabric({ minecraftVersion: mcVersion, version, minecraft: paths.root, dispatcher, fetch: inTime() });
  else if (loader === 'quilt') id = await installer.installQuiltVersion({ minecraftVersion: mcVersion, version, minecraft: paths.root, dispatcher, fetch: inTime() });
  else if (loader === 'neoforge') {
    id = await wholeInstaller(paths, ['net', 'neoforged', 'neoforge'], version, () => {
      const task = installer.installNeoForgedTask('neoforge', version, paths.root, { java, side: 'client', dispatcher });
      return task.startAndWait(progress?.context('loader', task, 'Instalacja NeoForge'));
    });
  } else if (loader === 'forge') {
    id = await wholeInstaller(paths, ['net', 'minecraftforge', 'forge'], version, () => {
      const task = installer.installForgeTask({ version, mcversion: mcVersion }, paths.root, { java, side: 'client', dispatcher });
      return task.startAndWait(progress?.context('loader', task, 'Instalacja Forge'));
    });
  } else throw new Error(`Nieznany loader: ${loader}`);
  // Libraries of the loader itself.
  const resolved = await Version.parse(paths.root, id);
  const libs = installer.installLibrariesTask(resolved, { dispatcher });
  await libs.startAndWait(progress?.context('loader', libs, 'Pobieranie bibliotek loadera'));
  return { id, version };
}

const LOADER_NAMES = { fabric: 'Fabric', quilt: 'Quilt', neoforge: 'NeoForge', forge: 'Forge', vanilla: 'Vanilla' };

/**
 * Everything an instance needs before launch. Returns { versionId, javaPath, javaMajor, component }.
 * `instance.javaPath` / `settings.javaPath` override the downloaded Java. `minJava`: the lowest Java a mod of the
 * instance needs (Hammer Client: 17) – a game that asks for an older one starts on that Java instead.
 */
async function prepareInstance({ paths, instance, settings, progress, instances, minJava = null }) {
  const dispatcher = createDispatcher(settings.concurrentDownloads);
  try {
    // "Napraw instancję" sets verifyFiles: one start that checks every file again and installs the loader anew.
    const full = Boolean(instance.verifyFiles);
    const vanilla = await healing(() => ensureMinecraft(paths, instance.mcVersion, { progress, dispatcher, full }));
    const gameMajor = majorOf(vanilla);
    const raised = Number.isInteger(minJava) && minJava > gameMajor;
    const component = raised ? componentFor(minJava) : componentOf(vanilla);
    const custom = instance.javaPath || settings.javaPath;
    const ownJava = Boolean(custom && fs.existsSync(custom));
    if (full && !ownJava) fs.rmSync(path.join(runtimeDir(paths, component), '.hammer-ok'), { force: true }); // Java is checked again too
    const javaPath = ownJava ? custom : await healing(() => ensureJava(paths, component, { progress, dispatcher }));
    let versionId = instance.mcVersion;
    let loaderVersion = instance.loaderVersion;
    const key = `${instance.mcVersion}|${instance.loader}|${instance.loaderVersion ?? ''}`;
    if (instance.loader !== 'vanilla') {
      if (instance.versionId && instance.installedFor === key && validVersionJson(versionJsonPath(paths, instance.versionId))) {
        versionId = instance.versionId;
        if (instance.loader === 'fabric' && legacyFabric.isLegacy(instance.mcVersion)) legacyFabric.repairLegacyFabric({ minecraftVersion: instance.mcVersion, id: versionId, minecraft: paths.root });
        if (!(await fileCheck.stillThere(paths, versionId, { assets: false }))) {
          const resolved = await Version.parse(paths.root, versionId);
          await healing(() => {
            const libs = installer.installLibrariesTask(resolved, { dispatcher });
            return libs.startAndWait(progress?.context('loader', libs, 'Sprawdzanie bibliotek loadera'));
          });
          await fileCheck.remember(paths, versionId);
        }
      } else {
        const res = await healing(() => ensureLoader(paths, instance, { java: javaPath, progress, dispatcher }));
        versionId = res.id;
        loaderVersion = res.version;
        await fileCheck.remember(paths, versionId);
      }
    }
    // runtime: the Java this instance starts on when it is not the game's own (the disk cleanup keeps it).
    instances?.patchInternal(instance.id, { versionId, installedFor: key, loaderVersion: instance.loaderVersion ?? null, installedLoaderVersion: loaderVersion ?? null, verifyFiles: undefined, runtime: raised && !ownJava ? component : undefined });
    // The JVM flags follow the Java that really starts: an own Java may be newer than the one the game asks for.
    return { versionId, javaPath, javaMajor: (ownJava && detectJavaMajor(javaPath)) || (raised ? minJava : gameMajor), component };
  } finally {
    progress?.flush();
    dispatcher.close().catch(() => null);
  }
}

module.exports = { healing, wholeInstaller, prepareInstance, ensureMinecraft, ensureLoader, createDispatcher, describeError, validVersionJson, gameJarOk, LOADER_NAMES, versionJsonPath };
