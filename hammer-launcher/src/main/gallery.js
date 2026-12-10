'use strict';

/** Galeria – the screenshots players take in game (F2), from every instance's screenshots/ folder. */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { freeName } = require('./fsutil');

const IMAGE = /\.(png|jpe?g)$/i;
const LIMIT = 600;

/** Newest first: [{ instanceId, instanceName, file, url, size, takenAt }]. */
function listScreenshots(_instances, list) {
  const shots = [];
  for (const instance of list) {
    const dir = path.join(instance.dir, 'screenshots');
    let files = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const file of files) {
      if (!IMAGE.test(file)) continue;
      const full = path.join(dir, file);
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;
      shots.push({ instanceId: instance.id, instanceName: instance.name, file, url: pathToFileURL(full).href, size: stat.size, takenAt: stat.mtimeMs });
    }
  }
  return shots.sort((a, b) => b.takenAt - a.takenAt).slice(0, LIMIT);
}

/** The full path of one screenshot – only a plain file name inside the instance's screenshots folder. */
function screenshotPath(instance, file) {
  const name = String(file ?? '');
  if (!IMAGE.test(name) || name !== path.basename(name) || name.startsWith('.')) throw new Error('Nieprawidłowy plik.');
  const full = path.join(instance.dir, 'screenshots', name);
  if (!fs.existsSync(full)) throw new Error('Nie ma już tego zrzutu ekranu.');
  return full;
}

function removeScreenshot(instance, file) {
  fs.rmSync(screenshotPath(instance, file), { force: true });
  return true;
}

const MAX_IMAGE = 80 * 1024 * 1024; // an 8K PNG is about 60 MB
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The bytes of one screenshot, for „Edytuj” (the window draws them on a canvas – a file: picture would taint it). */
function readScreenshot(instance, file) {
  const full = screenshotPath(instance, file);
  if (fs.statSync(full).size > MAX_IMAGE) throw new Error('Ten zrzut ekranu jest za duży do edycji.');
  return fs.readFileSync(full);
}

/** "2026-12-10_18.05.33.png" → "2026-12-10_18.05.33-edytowany" – the start of the name of an edited copy. */
function editedBase(file) {
  const base = path.basename(String(file), path.extname(String(file))).replace(/-edytowany( \(\d+\))?$/, '');
  return `${base.slice(0, 180)}-edytowany`;
}

/**
 * „Edytor zrzutów”: saves the edited picture (PNG bytes from the window) as a new file next to the original – never
 * over it, never over another file. Returns the new file's entry for Galeria.
 */
function saveEdited(instance, file, bytes) {
  screenshotPath(instance, file); // the original must still be there – its name gives the new one
  const data = Buffer.isBuffer(bytes) ? bytes : bytes instanceof Uint8Array ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
  if (!data || data.length < 64 || data.length > MAX_IMAGE || !data.subarray(0, 8).equals(PNG)) throw new Error('Nie udało się zapisać obrazka – spróbuj jeszcze raz.');
  const dir = path.join(instance.dir, 'screenshots');
  const name = freeName(dir, editedBase(file), '.png');
  const full = path.join(dir, name);
  fs.writeFileSync(full, data, { flag: 'wx' }); // wx: an existing file is never replaced
  const stat = fs.statSync(full);
  return { instanceId: instance.id, instanceName: instance.name, file: name, url: pathToFileURL(full).href, size: stat.size, takenAt: stat.mtimeMs };
}

module.exports = { listScreenshots, screenshotPath, removeScreenshot, readScreenshot, saveEdited, editedBase };
