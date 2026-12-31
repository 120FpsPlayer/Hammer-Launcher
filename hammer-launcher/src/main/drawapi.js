'use strict';

/**
 * Vulkan or OpenGL: since 26.2 Minecraft draws with Vulkan first („Grafika → API” in its video settings: options.txt
 * preferredGraphicsBackend: default | vulkan | opengl). Vulkan hands out exactly the memory the card has: on a card inside the
 * processor with 512 MB of its own a server's big texture pack ends the game with VK_ERROR_OUT_OF_DEVICE_MEMORY. OpenGL's driver
 * moves what does not fit into the computer's own memory instead. So once that has happened on this computer the launcher
 * switches the instance over (afterCrash) and every other one before its next start (before) – unless the player picked
 * Vulkan by hand. A computer whose only card is the one inside the processor starts with OpenGL straight away (`before`,
 * optimizer.onlyCardInside): one click on „Bajeczna” took 640 MB there and closed the game (30 December, seen with a card made
 * that small). It stays the game's own setting: the player changes it back whenever they like.
 */

const { readOptionsFile, optionValues, writeOptionsFile } = require('./gameoptions');

const KEY = 'preferredGraphicsBackend';
const OPENGL = 'opengl';

/** Has this version of the game the choice at all? (26.2 and newer) */
function hasChoice(mcVersion) {
  const m = /^(\d+)\.(\d+)/.exec(String(mcVersion ?? ''));
  return Boolean(m) && (Number(m[1]) > 26 || (Number(m[1]) === 26 && Number(m[2]) >= 2));
}
/** What the instance's options.txt says: 'default' (also when it says nothing) | 'vulkan' | 'opengl'. */
const chosen = (dir) => String(optionValues(readOptionsFile(dir)).get(KEY) ?? '').replace(/"/g, '').toLowerCase() || 'default';
const useOpenGl = (dir) => writeOptionsFile(dir, { [KEY]: `"${OPENGL}"` });

/**
 * The game ended because the card ran out of memory under Vulkan: from now on OpenGL. → the crash with what was done said
 * first (`fixed`: starting again is worth a try), or the crash as it was when there is nothing to switch.
 */
function afterCrash(instance, crash) {
  if (!crash?.vulkan || !hasChoice(instance.mcVersion)) return crash;
  try {
    if (chosen(instance.dir) === OPENGL) return crash;
    useOpenGl(instance.dir);
  } catch {
    return crash; // options.txt cannot be written this moment – the hints say what else helps
  }
  return { ...crash, fixed: true, hints: ['Launcher już to poprawił: ta instancja rysuje teraz przez OpenGL, który lepiej znosi karty z małą pamięcią. Uruchom grę jeszcze raz.', ...crash.hints] };
}

/** Before a start on a computer where it happened: an instance nobody chose anything for goes over too. → true when it was switched. */
function before(instance) {
  if (!hasChoice(instance.mcVersion) || instance.drawApi) return false;
  try {
    if (chosen(instance.dir) !== 'default') return false;
    useOpenGl(instance.dir);
    return true;
  } catch {
    return false;
  }
}

/**
 * „Silnik grafiki” in Więcej FPS → Grafika: 'auto' (the game's own choice, and OpenGL where `before` finds it better), 'vulkan' or
 * 'opengl'. → what the instance keeps ({ drawApi, drawApiBy }).
 */
function choose(instance, value) {
  if (!hasChoice(instance.mcVersion)) throw new Error('Wybór silnika grafiki jest od Minecrafta 26.2.');
  if (!['auto', 'vulkan', OPENGL].includes(value)) throw new Error('Nieznany silnik grafiki.');
  writeOptionsFile(instance.dir, { [KEY]: value === 'auto' ? '"default"' : `"${value}"` });
  return value === 'auto' ? { drawApi: null, drawApiBy: null } : { drawApi: value, drawApiBy: 'player' };
}

/** What the page shows: null (this game has no choice) or { value: 'auto' | 'vulkan' | 'opengl', picked: what the launcher chose itself, or null }. */
function shown(instance) {
  if (!hasChoice(instance.mcVersion)) return null;
  let now = 'default';
  try {
    now = chosen(instance.dir);
  } catch {
    // options.txt cannot be read this moment
  }
  const own = now === OPENGL && instance.drawApi === OPENGL && instance.drawApiBy !== 'player';
  return { value: own || !['vulkan', OPENGL].includes(now) ? 'auto' : now, picked: own ? OPENGL : null };
}

module.exports = { hasChoice, chosen, afterCrash, before, choose, shown, KEY, OPENGL };
