'use strict';

/**
 * Two frame limits nobody asked for, found on 31 December (the owner: „coś się ciągle buguje z FPS-ami”), both taken off right
 * before a start:
 *
 *   1. Minecraft itself (from 1.21.2 on, options.txt inactivityFpsLimit:"afk", the game's own default) draws only 30 frames
 *      a second once nobody has touched the mouse or a key for a minute, and 10 after ten minutes – also while the player
 *      stands on a server and watches. "minimized" slows it down only when its window is minimised.
 *   2. Dynamic FPS (one of the launcher's performance mods) goes down to ONE frame a second and a quarter of the volume the
 *      moment another window is clicked: Discord on the second monitor, a stream's chat, OBS. The picture stands still, for
 *      viewers too. Hammer Client has its own switch for that, „Mniej FPS w tle” (30, the player's to change up to 120): where it
 *      plays, Dynamic FPS stands back to 120 and that one decides; without it 30.
 *
 * Each once per instance (`steady` on it): who sets the old value by hand afterwards keeps it. Only where the launcher takes
 * care of the graphics – an instance that was optimised or has one of its presets; the mod's file always, it is ours.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readOptionsFile, optionValues, writeOptionsFile } = require('./gameoptions');
const { gameEra } = require('./optimizer');
const { replaceFile } = require('./store');

const KEY = 'inactivityFpsLimit';
const AWAKE = '"minimized"';
const MOD_FILE = ['config', 'dynamic_fps.json'];
const BEHIND_FPS = 30;
const BEHIND_WITH_CLIENT = 120; // the end of Hammer Client's own slider

const plain = (v) => String(v ?? '').replace(/"/g, '').trim().toLowerCase();

/** Takes the game's own „nobody is here” limit off. → true when the file changed. */
function awake(instance) {
  if (gameEra(instance.mcVersion) < gameEra('1.21.2')) return false;
  const text = readOptionsFile(instance.dir);
  if (!text) return false; // (never started and no preset: the game would be left with a file of one line)
  const now = optionValues(text).get(KEY);
  if (now !== undefined && plain(now) !== 'afk') return false;
  writeOptionsFile(instance.dir, { [KEY]: AWAKE });
  return true;
}

/** Is Dynamic FPS among the instance's mods, switched on or off? */
function hasDynamicFps(instance) {
  try {
    return fs.readdirSync(path.join(instance.dir, 'mods')).some((f) => /^dynamic-fps-.*\.jar(\.disabled)?$/i.test(f));
  } catch {
    return false;
  }
}

/** Dynamic FPS behind other windows: 30 frames (`client`: Hammer Client decides) and the whole sound. It keeps only what differs from its own values in the file. */
function calm(instance, client = false) {
  const file = path.join(instance.dir, ...MOD_FILE);
  let data = {};
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};
  const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const states = object(data.states);
  const behind = object(states.unfocused);
  if (behind.frame_rate_target !== undefined) return false; // (the player's own number)
  data.states = { ...states, unfocused: { ...behind, frame_rate_target: client ? BEHIND_WITH_CLIENT : BEHIND_FPS, volume_multipliers: { master: 1, ...object(behind.volume_multipliers) } } };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  replaceFile(tmp, file);
  return true;
}

/**
 * Before a start. `ours`: the launcher takes care of this instance's graphics, `client`: Hammer Client plays in it. → the `steady` the instance keeps from now on, or
 * null when nothing is to be remembered. A file that is busy this moment is tried again at the next start.
 */
function before(instance, { ours = false, client = false } = {}) {
  const done = { ...(instance.steady ?? {}) };
  let changed = false;
  const once = (key, wanted, job) => {
    if (done[key] || !wanted) return;
    try {
      job(instance);
      done[key] = true;
      changed = true;
    } catch {
      // options.txt or the mod's file held by something
    }
  };
  once('awake', ours && gameEra(instance.mcVersion) >= gameEra('1.21.2') && Boolean(readOptionsFileSafe(instance.dir)), awake);
  once('behind', hasDynamicFps(instance), (i) => calm(i, client));
  return changed ? done : null;
}
const readOptionsFileSafe = (dir) => {
  try {
    return readOptionsFile(dir);
  } catch {
    return '';
  }
};

module.exports = { before, awake, calm, hasDynamicFps, KEY, AWAKE, BEHIND_FPS, BEHIND_WITH_CLIENT };
