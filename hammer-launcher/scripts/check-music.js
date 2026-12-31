'use strict';

/**
 * Windows only (CI): are the three native modules behind „Co teraz gra” there, and do they answer? A machine where
 * nothing plays has to say „nothing plays” – not crash. Fails when a module is missing or cannot be loaded.
 *
 *   node scripts/check-music.js                                                 the modules npm installed
 *   node scripts/check-music.js dist/win-unpacked/resources/app.asar.unpacked   the ones the built launcher carries
 */

const fs = require('node:fs');
const path = require('node:path');

if (process.argv[2]) process.env.HAMMER_MEDIA_MODULES = path.resolve(process.argv[2], 'node_modules');
const { readSessions, readCover, volume, sessionsFile, coverFile, mixerFile } = require('../src/main/mediasession');

/** Runs a question; a refusal by Windows itself (a server without the media service) is an answer too – the launcher then says „niedostępne”. */
async function ask(what, question) {
  try {
    console.log(`${what}: ${await question()}`);
  } catch (err) {
    console.log(`::warning::${what}: Windows odmówił (${err.message}) – moduł działa, ale na tym komputerze nie ma czego czytać`);
  }
}

async function main() {
  for (const file of [sessionsFile(), ...(process.platform === 'win32' ? [coverFile(), mixerFile()] : [])]) {
    if (!fs.existsSync(file)) throw new Error(`brak modułu: ${file}`);
    require(file); // throws when it cannot be loaded
    console.log(`jest: ${path.relative(process.cwd(), file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
  }
  let sessions = [];
  await ask('piosenka', async () => {
    sessions = await readSessions();
    return sessions.length ? JSON.stringify(sessions) : 'nic nie gra';
  });
  if (process.platform === 'win32') await ask('głośność', () => `${volume({ id: sessions[0]?.id ?? 'nie-ma-takiego-odtwarzacza', name: null }) ?? 'brak w mikserze'}`);
  if (process.platform === 'win32') await ask('okładka', () => `${readCover(sessions[0]?.id ?? 'nie-ma-takiego-odtwarzacza')?.bytes.length ?? 0} B`);
}

main().then(() => process.exit(0), (err) => {
  console.error(`Muzyka w grze: ${err.message}`);
  process.exit(1);
});
