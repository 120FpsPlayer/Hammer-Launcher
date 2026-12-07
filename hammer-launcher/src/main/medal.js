'use strict';

/**
 * Medal (a program that records game clips) sends Discord its own status for the game it sees – „Minecraft with
 * Medal” – and Discord may show that one instead of Hammer Launcher's. Medal can be told not to: Settings → Privacy &
 * Security → Privacy & Visibility → „Promote my Medal profile using Rich Presence”. The launcher says so once, when a
 * game starts while Medal runs (services.js).
 */

const { execFile } = require('node:child_process');

const TIP = 'Discord pokazuje „Minecraft with Medal” zamiast Hammer Launchera? W programie Medal wejdź w Settings → Privacy & Security → Privacy & Visibility i wyłącz „Promote my Medal profile using Rich Presence”.';

/** Whether Medal runs on this computer (Windows; anywhere else, or when it cannot be told: false). Never throws. */
function medalRunning({ run = execFile, platform = process.platform } = {}) {
  if (platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      run('tasklist', ['/FI', 'IMAGENAME eq Medal.exe', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(!err && /"Medal\.exe"/i.test(String(out ?? ''))));
    } catch {
      resolve(false);
    }
  });
}

module.exports = { TIP, medalRunning };
