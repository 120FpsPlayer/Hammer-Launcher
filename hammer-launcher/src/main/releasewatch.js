'use strict';

/**
 * A new launcher is told within a minute or two (the owner, 31 December: „żeby od razu wysłało, jak ktoś jest … opóźnienie max do 1–2 min”).
 * Two ways to hear of it: the chat's waiting question is answered the moment a version is published (chat.js onRelease – with
 * Znajomi switched on), and everybody asks the website for one word once a minute (GET /api/launcher/release). A number newer
 * than this launcher → selfupdate.js looks at latest.yml at once; its hourly look stays as it was. Nobody answers → asked ever more rarely.
 *
 * createReleaseWatch({ ask() → version | null, current, found(version), … }) → { heard(version), start(), stop() }
 */
const { isNewer } = require('./selfupdate');

const EVERY = 60_000;
const SPREAD = 15_000; // not every launcher in the same second
const REST_MAX = 15 * 60_000;
const AGAIN = 5 * 60_000; // the same version once more – the first look may have failed

function createReleaseWatch({ ask, current, found, every = EVERY, spread = SPREAD, now = () => Date.now(), random = Math.random, timers = { setTimeout, clearTimeout } }) {
  let timer = null;
  let running = false;
  let failed = 0;
  let last = { version: null, at: 0 };
  let heardAt = -Infinity; // the chat said it a moment ago: no need to ask

  /** The website names this version as the newest. True when it is news to this launcher. */
  function heard(version) {
    heardAt = now();
    if (typeof version !== 'string' || !isNewer(version, current)) return false;
    if (last.version === version && now() - last.at < AGAIN) return false;
    last = { version, at: now() };
    Promise.resolve()
      .then(() => found(version))
      .catch(() => null);
    return true;
  }

  async function look() {
    if (now() - heardAt < every * 0.75) return;
    try {
      heard(await ask());
      failed = 0;
    } catch {
      failed += 1; // offline, or a website from before this
    }
  }

  const pause = () => Math.min(REST_MAX, every * 2 ** Math.min(failed, 5)) + random() * spread;
  function next() {
    if (!running) return;
    timer = timers.setTimeout(async () => {
      await look();
      next();
    }, pause());
    timer?.unref?.();
  }

  return {
    heard,
    start() {
      if (running) return;
      running = true;
      next();
    },
    stop() {
      running = false;
      timers.clearTimeout(timer);
      timer = null;
    },
  };
}

module.exports = { createReleaseWatch, EVERY, SPREAD, REST_MAX, AGAIN };
