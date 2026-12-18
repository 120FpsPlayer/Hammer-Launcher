'use strict';

/**
 * Hammer AI's „TikTok” tab is gone (18 December 2026 – TikTok for Developers refused the app, the owner posts by hand
 * in the TikTok app). What the tab left in the data folder:
 *   data/tiktok.json  the account's access token and the queue – the token goes at the next start (nothing uses it,
 *                     and the privacy policy says we keep no TikTok data);
 *   data/tiktok/      the queued films – they STAY, with a short list beside them (data/tiktok/filmy.json: file,
 *                     caption, note, state, when added), so the owner can download them from the hosting's file
 *                     manager and post them himself. Half-sent pieces (*.part) are not films and go.
 * Runs once: without data/tiktok.json there is nothing to do. Never touches anything else in the data folder.
 */

const fs = require('node:fs');
const path = require('node:path');

/** → null (nothing left from the tab) or { films } – how many films are listed in data/tiktok/filmy.json. */
function retireTikTok(dataDir) {
  const file = path.join(dataDir, 'tiktok.json');
  if (!fs.existsSync(file)) return null;
  let posts = [];
  try {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(old?.posts)) posts = old.posts;
  } catch {
    posts = [];
  }
  const dir = path.join(dataDir, 'tiktok');
  const films = posts
    .filter((p) => p && /^[\w-]{1,40}$/.test(String(p.id ?? '')))
    .map((p) => ({ p, name: `${p.id}${p.ext === '.mov' ? '.mov' : '.mp4'}` }))
    .filter(({ name }) => fs.existsSync(path.join(dir, name)))
    .map(({ p, name }) => ({
      plik: name,
      opis: String(p.caption ?? ''),
      notatka: p.note ? String(p.note) : '',
      stan: String(p.state ?? ''),
      dodany: Number.isFinite(p.createdAt) ? new Date(p.createdAt).toISOString() : null,
    }));
  if (films.length) fs.writeFileSync(path.join(dir, 'filmy.json'), JSON.stringify(films, null, 2));
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) if (name.endsWith('.part')) fs.rmSync(path.join(dir, name), { force: true });
  }
  fs.rmSync(file, { force: true });
  for (const name of fs.readdirSync(dataDir)) {
    if (/^tiktok\.json\.\d+\.tmp$/.test(name)) fs.rmSync(path.join(dataDir, name), { force: true });
  }
  return { films: films.length };
}

module.exports = { retireTikTok };
