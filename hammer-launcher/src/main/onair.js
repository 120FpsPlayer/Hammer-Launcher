'use strict';

/**
 * Is the player going live? (The owner, 1 January – a streamer's chat from TikTok LIVE Studio vanished behind the game's full screen, and he
 * went live with another client because it worked there by itself.) A window that stays on top, such as the viewers' chat, is seen over
 * a game without a frame only – so while one of these programs runs and the player has never touched „Pełny ekran bez ramki”, the
 * game gets such a full screen (`live: true` in hammerclient-launcher.json; the mod's core/WindowFrame).
 *
 * Only the names of the programs that run are looked at, on this computer; nothing is kept and nothing is sent anywhere.
 */

const { execFile } = require('node:child_process');

/** [what its program file is called, what people call it] */
const PROGRAMS = [
  [/^tiktok.*live.*studio.*\.exe$/i, 'TikTok LIVE Studio'],
  [/^obs(32|64)?\.exe$/i, 'OBS Studio'],
  [/^streamlabs (obs|desktop)\.exe$/i, 'Streamlabs'],
  [/^tikfinity.*\.exe$/i, 'TikFinity'],
  [/^prism ?live ?studio.*\.exe$/i, 'PRISM Live Studio'],
  [/^meld ?studio\.exe$/i, 'Meld Studio'],
  [/^xsplit\.(core|broadcaster).*\.exe$/i, 'XSplit'],
];

/** The first of them in the output of `tasklist /FO CSV /NH`, else null. */
function programIn(text) {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const name = /^"([^"]+)"/.exec(line)?.[1];
    const found = name && PROGRAMS.find(([re]) => re.test(name));
    if (found) return found[1];
  }
  return null;
}

/** The program the player goes live with, or null (Windows; anywhere else, or when it cannot be told: null). Never throws. */
function onAir({ run = execFile, platform = process.platform } = {}) {
  if (platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      run('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? null : programIn(out)));
    } catch {
      resolve(null);
    }
  });
}

module.exports = { onAir, programIn, PROGRAMS };
