'use strict';

/**
 * „Plan zasilania na czas gry” (Optymalizacja → System; Windows only, off by default). While a game runs on mains
 * power the launcher switches Windows to its own „Wysoka wydajność” power plan – the processor is not slowed down
 * between frames, which steadies the frame time, mostly on desktop computers – and puts the player's plan back when
 * the last game closes.
 *
 * Careful on purpose:
 *   - only Windows' own tool is used (powercfg), nothing is created, deleted or changed inside a plan;
 *   - only from the stock „Zrównoważony” or „Oszczędzanie energii” plan: a plan of the computer's maker or the
 *     player's own one is left alone (it may be tuned better than ours);
 *   - a computer without the „Wysoka wydajność” plan (many new laptops have only one plan) is left alone;
 *   - the plan the player had is written down (<root>/powerplan.json: { previous, at }) before anything is switched,
 *     so it also goes back at the launcher's next start when the launcher was closed or stopped during a game;
 *   - it is put back only while the active plan is still the one the launcher set – a plan the player picked in the
 *     meantime is the player's choice;
 *   - never on battery: the laptop mode is about the opposite.
 * No Electron here; `run(file, args)` → Promise<stdout> is injected (tests, and non-Windows systems never call it).
 */

const fs = require('node:fs');
const { readJson, writeJson } = require('./store');

const HIGH = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'; // „Wysoka wydajność”
const STOCK = ['381b4222-f694-41f0-9685-ff5bb260df2e', 'a1841308-3541-4fab-bc81-f71556f20b4a']; // „Zrównoważony”, „Oszczędzanie energii”
const GUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi;

/** Every plan id in powercfg's answer (the words around them are in the language of the system). */
const guidsIn = (text) => (String(text ?? '').match(GUID) ?? []).map((g) => g.toLowerCase());

/**
 * file: where the player's plan is written down. run(file, args) → Promise<stdout>. Every call is one at a time.
 *   raise()   a game started on mains power → { changed, reason? } ('platform' | 'already' | 'own' | 'missing' | 'error')
 *   lower()   the last game closed, the cable was pulled out, the switch was turned off, or the launcher started
 *             → { changed, reason? } ('none': nothing was written down; 'other': the player picked another plan)
 *   pending() whether a plan is written down (waiting to go back)
 */
function createPowerPlan({ file, run, platform = process.platform, now = () => Date.now() }) {
  const supported = platform === 'win32' && typeof run === 'function';
  let queue = Promise.resolve();
  const oneAtATime = (fn) => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => null);
    return next;
  };
  const record = () => {
    const raw = readJson(file, null);
    const previous = guidsIn(raw?.previous)[0];
    return previous ? { previous, at: Number(raw.at) || 0 } : null;
  };
  const active = async () => guidsIn(await run('powercfg', ['/getactivescheme']))[0] ?? null;

  async function raise() {
    if (!supported) return { changed: false, reason: 'platform' };
    try {
      const current = await active();
      if (current === HIGH) return { changed: false, reason: 'already' };
      if (!current || !STOCK.includes(current)) return { changed: false, reason: 'own' };
      if (!guidsIn(await run('powercfg', ['/list'])).includes(HIGH)) return { changed: false, reason: 'missing' };
      writeJson(file, { previous: current, at: now() }); // written down before anything is switched
      await run('powercfg', ['/setactive', HIGH]);
      return { changed: true, previous: current };
    } catch {
      return { changed: false, reason: 'error' };
    }
  }

  async function lower() {
    if (!supported) return { changed: false, reason: 'platform' };
    const kept = record();
    if (!kept) return { changed: false, reason: 'none' };
    try {
      const current = await active();
      if (current !== HIGH) {
        fs.rmSync(file, { force: true }); // the player picked another plan in the meantime: theirs stays
        return { changed: false, reason: 'other' };
      }
      await run('powercfg', ['/setactive', kept.previous]);
      fs.rmSync(file, { force: true });
      return { changed: true, previous: kept.previous };
    } catch {
      return { changed: false, reason: 'error' }; // still written down: the next start of the launcher tries again
    }
  }

  return { supported, raise: () => oneAtATime(raise), lower: () => oneAtATime(lower), pending: () => Boolean(record()) };
}

module.exports = { createPowerPlan, guidsIn, HIGH, STOCK };
