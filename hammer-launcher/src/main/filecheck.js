'use strict';

/**
 * Are the files of an installed game version still there? – looked at in a moment instead of read from end to end.
 *
 * Before every start @xmcl reads all of them (some 4000 sounds and textures, a hundred libraries, the game's jar) to work
 * out their checksums. That takes seconds, and on a laptop whose antivirus looks into every file that is opened, tens of
 * seconds – of every single „GRAJ”. So a check that went well is written down once (.hammer-files.json beside the version's
 * jar): how long each library is and when it was written. While that still holds and every sound and texture is in its
 * place, nothing needs to be read again.
 *
 * The long check comes back by itself: when anything differs or is missing, when the game crashed or did not start
 * (forget), after „Napraw instancję”, and once in 30 days.
 */

const fs = require('node:fs');
const path = require('node:path');
const { Version } = require('@xmcl/core');

const SEAL = '.hammer-files.json';
const FORMAT = 1;
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

const sealFile = (paths, id) => path.join(paths.versions, id, SEAL);

/** { size, mtime } of a file, null when it is not one. */
async function look(file) {
  try {
    const s = await fs.promises.stat(file);
    return s.isFile() ? { size: s.size, mtime: Math.round(s.mtimeMs) } : null;
  } catch {
    return null;
  }
}

/** The files that are looked at one by one: the libraries and the jar – by their place in the launcher's folder. */
function singles(paths, resolved) {
  const list = resolved.libraries.map((lib) => path.join(paths.root, 'libraries', lib.download.path));
  list.push(path.join(paths.versions, resolved.minecraftVersion, `${resolved.minecraftVersion}.jar`));
  const log = resolved.logging?.client?.file?.id;
  if (log) list.push(path.join(paths.root, 'assets', 'log_configs', log));
  return [...new Set(list)].filter((f) => f.startsWith(paths.root));
}

/** The names (checksums) of the sounds and textures of a version; null when its list is not there. */
async function objectsOf(paths, resolved) {
  const names = [resolved.assetIndex?.sha1, resolved.assets].filter(Boolean);
  let hashes = null;
  for (const name of names) {
    try {
      const list = JSON.parse(await fs.promises.readFile(path.join(paths.root, 'assets', 'indexes', `${name}.json`), 'utf8'));
      hashes ??= Object.values(list.objects ?? {}).map((o) => o.hash);
    } catch {
      return null; // (the game wants the list under its name, the launcher under its checksum)
    }
  }
  return hashes?.length ? hashes : null;
}

/** Every sound and texture is in its place: the 256 folders they lie in are listed, no file is opened. */
async function objectsThere(paths, hashes) {
  const wanted = new Map();
  for (const hash of hashes) {
    const dir = hash.slice(0, 2);
    if (!wanted.has(dir)) wanted.set(dir, new Set());
    wanted.get(dir).add(hash);
  }
  const whole = await Promise.all(
    [...wanted].map(async ([dir, set]) => {
      const there = new Set(await fs.promises.readdir(path.join(paths.root, 'assets', 'objects', dir)).catch(() => []));
      return [...set].every((hash) => there.has(hash));
    }),
  );
  return whole.every(Boolean);
}

/** true: everything of this version is as it was after its last long check. `assets: false` – its sounds and textures were looked at already. */
async function stillThere(paths, id, { assets = true, now = Date.now() } = {}) {
  try {
    const seal = JSON.parse(await fs.promises.readFile(sealFile(paths, id), 'utf8'));
    if (seal.format !== FORMAT || !(now - seal.at < MAX_AGE_MS) || now < seal.at - 24 * 3600 * 1000) return false;
    const resolved = await Version.parse(paths.root, id);
    const files = singles(paths, resolved);
    if (files.length !== Object.keys(seal.files).length) return false;
    const same = await Promise.all(
      files.map(async (file) => {
        const was = seal.files[path.relative(paths.root, file)];
        const is = was && (await look(file));
        return Boolean(is) && is.size === was[0] && is.mtime === was[1];
      }),
    );
    if (!same.every(Boolean)) return false;
    if (!assets) return true;
    const hashes = await objectsOf(paths, resolved);
    return Boolean(hashes) && (await objectsThere(paths, hashes));
  } catch {
    return false; // no seal yet, or one that cannot be read: the long check
  }
}

/** The long check has just gone well: written down for the next starts. */
async function remember(paths, id, { now = Date.now() } = {}) {
  try {
    const files = {};
    for (const file of singles(paths, await Version.parse(paths.root, id))) {
      const is = await look(file);
      if (!is) return forget(paths, id);
      files[path.relative(paths.root, file)] = [is.size, is.mtime];
    }
    await fs.promises.writeFile(sealFile(paths, id), JSON.stringify({ format: FORMAT, at: now, files }));
  } catch {
    forget(paths, id); // (a folder that cannot be written to: every start checks everything, as before)
  }
  return undefined;
}

/** The next start reads every file again. */
function forget(paths, ...ids) {
  for (const id of ids) {
    if (!id) continue;
    try {
      fs.rmSync(sealFile(paths, id), { force: true });
    } catch {
      // not there, or in use – it runs out by itself
    }
  }
}

module.exports = { stillThere, remember, forget, SEAL, MAX_AGE_MS };
