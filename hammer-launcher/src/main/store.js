'use strict';

/**
 * Small JSON files, written atomically (temp file + rename), so a crash never leaves half a file behind – and
 * flushed to the disk before the rename, so a power cut right after it does not leave an empty one either.
 */

const fs = require('node:fs');
const path = require('node:path');

/** Waits without giving the turn away – only for the few short pauses below. */
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const HELD = ['EPERM', 'EBUSY', 'EACCES']; // another program has the file open (or Windows says so)

/** The text of a small file – tried again a few times while an antivirus, a backup or a cloud folder holds it. */
function readText(file, tries = 5) {
  for (let n = 1; ; n += 1) {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (n >= tries || !HELD.includes(err?.code)) throw err;
      pause(25 * n);
    }
  }
}

/**
 * { data, held }: `held` – the file is there and nobody lets us read it. What a caller then has in its hands (the fallback) is
 * not what the player had, and must never be written over the file.
 */
function lookJson(file, fallback, tries) {
  const other = () => (typeof fallback === 'function' ? fallback() : structuredClone(fallback));
  try {
    return { data: JSON.parse(readText(file, tries)), held: false };
  } catch (err) {
    return { data: other(), held: HELD.includes(err?.code) };
  }
}

const readJson = (file, fallback) => lookJson(file, fallback).data;

/**
 * Puts the finished temp file in place. On Windows an antivirus or the search indexer often holds a file for a
 * moment right after it was read or written, and the rename is refused – so it is tried again a few times.
 */
function replace(tmp, file, tries = 5) {
  for (let n = 1; ; n += 1) {
    try {
      return fs.renameSync(tmp, file);
    } catch (err) {
      if (n >= tries || !HELD.includes(err?.code)) throw err;
      pause(25 * n);
    }
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, JSON.stringify(data, null, 2));
      try {
        fs.fsyncSync(fd);
      } catch {
        // a disk that cannot flush (some network folders) – the file is written all the same
      }
    } finally {
      fs.closeSync(fd);
    }
    replace(tmp, file);
  } catch (err) {
    // The file stays as it was – and no temp file is left next to it for every try that failed.
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // (it could not even be removed – the error below is the one that matters)
    }
    throw err;
  }
  return data;
}

module.exports = { readJson, lookJson, writeJson, replaceFile: replace };
