'use strict';

/** Small JSON files of the app: read with a fallback, written whole (a new file, then renamed – a power cut never leaves half of one). */

const fs = require('node:fs');
const path = require('node:path');

function readJson(file, fallback) {
  for (const f of [file, `${file}.bak`]) {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (v !== null && typeof v === 'object') return v;
    } catch {
      // the next one
    }
  }
  return fallback;
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(value, null, 1));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
  } catch {
    // (only the copy is missing then)
  }
  for (let i = 0; ; i += 1) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      if (i >= 5) throw err; // an antivirus holds the file for a moment
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}

module.exports = { readJson, writeJson };
