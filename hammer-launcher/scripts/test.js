#!/usr/bin/env node
'use strict';

/**
 * npm test: every test file, in two rounds. The first is quick and runs side by side; the second are the files that open
 * the launcher's window in Chromium (test/renderer*.test.js) – those draw the player's figure in 3D, which a machine
 * without a graphics card does with its processor, so they run one after another and do not starve each other.
 * Both rounds always run; the exit code says whether every test passed.
 *
 *   npm test                    everything
 *   npm test -- window|rest     only one of the rounds
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const DIR = path.join(__dirname, '..', 'test');
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.test.js')).sort();
const inWindow = (f) => /^renderer.*\.test\.js$/.test(f);
const ROUNDS = {
  rest: { files: files.filter((f) => !inWindow(f)), args: [] },
  window: { files: files.filter(inWindow), args: ['--test-concurrency=1'] },
};
const only = process.argv[2];
if (only && !ROUNDS[only]) {
  console.error(`Nie ma takiej rundy: ${only} (są: ${Object.keys(ROUNDS).join(', ')})`);
  process.exit(1);
}
let failed = false;
for (const [name, round] of Object.entries(ROUNDS)) {
  if ((only && only !== name) || !round.files.length) continue;
  console.log(`\n── ${name}: ${round.files.length} plików ──`);
  const res = spawnSync(process.execPath, ['--test', ...round.args, ...round.files.map((f) => path.join('test', f))], { cwd: path.join(DIR, '..'), stdio: 'inherit' });
  if (res.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
