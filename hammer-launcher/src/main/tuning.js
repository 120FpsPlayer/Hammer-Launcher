'use strict';

/**
 * „Dostrój do mojego komputera”. The work is done by Hammer Client (core/Tuner.java, 4.0.1 and newer): started with
 *
 *   -Dhammerclient.tune=<goal>   (frames per second to reach; 0 = as many as there are)
 *
 * straight into a singleplayer world, the mod lets the game's settings take turns on this very computer, keeps only what really
 * brings frames, measures „before” and „after” once more, writes <instance>/config/hammerclient/tuned.json and closes the game.
 * Here: the arguments of that one start, the result checked, what the settings were (for „Cofnij”) and the last result of each
 * instance in <instance>/.hammer/tuning/.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { compareVersions } = require('./hammerclient');
const { optionValues, readOptionsFile, writeOptionsFile } = require('./gameoptions');

const MIN_CLIENT = '4.0.1';
const MAX_BYTES = 32 * 1024;
const MOST = 0;

/** A goal the mod takes: 0 (as many as there are) or 30 – 360 FPS. */
function clampGoal(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return MOST;
  return Math.min(360, Math.max(30, n));
}

const jvmArgs = (goal) => [`-Dhammerclient.tune=${clampGoal(goal)}`];
const withTuning = (options, goal) => ({ ...options, extraJVMArgs: [...(options.extraJVMArgs ?? []), ...jvmArgs(goal)] });

const resultFile = (instance) => path.join(instance.dir, 'config', 'hammerclient', 'tuned.json');
const folder = (instance) => path.join(instance.dir, '.hammer', 'tuning');
const lastFile = (instance) => path.join(folder(instance), 'last.json');
const modFile = (instance) => path.join(instance.dir, 'config', 'hammerclient.json');

const clientTunes = (client) => Boolean(client?.available && client.version && compareVersions(client.version, MIN_CLIENT) >= 0);

/** The settings a tuning may touch: the mod's word → the line of options.txt. */
const LINES = { maxFps: 'maxFps', vsync: 'enableVsync', renderDistance: 'renderDistance', simulationDistance: 'simulationDistance', entityShadows: 'entityShadows', particles: 'particles', clouds: 'renderClouds', entityDistance: 'entityDistanceScaling' };

const fps = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100_000 ? Math.round(v * 10) / 10 : null);
const pair = (v) => (Array.isArray(v) && v.length === 2 && fps(v[0]) != null && fps(v[1]) != null ? [fps(v[0]), fps(v[1])] : null);
const ID = /^(?:m\.)?[a-z][a-z0-9_]{0,31}$/;
const gains = (v) => (Array.isArray(v) ? v.filter((g) => g && ID.test(g.id) && typeof g.gain === 'number' && Math.abs(g.gain) < 1).slice(0, 24).map((g) => ({ id: g.id, gain: g.gain })) : []);
function values(v) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v)) if ((k in LINES || k === 'glass' || k === 'world' || /^m\.[a-z][a-z0-9_]{0,31}$/.test(k)) && typeof x === 'string' && /^[a-z0-9.]{1,12}$/.test(x)) out[k] = x;
  return out;
}

/** What the mod wrote, checked: { goal, before, after, taken, useless, old, now, mc, version, finishedAt } – or null. */
function parseResult(text) {
  let raw;
  try {
    raw = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  const before = pair(raw.before);
  const after = pair(raw.after);
  if (!before || !after || !(before[0] > 0) || !(after[0] > 0) || !(raw.finishedAt > 0)) return null;
  const word = (s) => (typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 32) : '') || null;
  return { goal: clampGoal(raw.goal), before, after, taken: gains(raw.taken), useless: gains(raw.useless), old: values(raw.old), now: values(raw.now), mc: word(raw.mc), version: word(raw.version), finishedAt: Math.round(raw.finishedAt) };
}

/** Before the start: a result left from an earlier time goes, and the two files it may change are kept as they are. */
function before(instance) {
  fs.rmSync(resultFile(instance), { force: true });
  fs.mkdirSync(folder(instance), { recursive: true });
  for (const [from, name] of [[path.join(instance.dir, 'options.txt'), 'options.txt'], [modFile(instance), 'hammerclient.json']]) {
    const to = path.join(folder(instance), name);
    fs.rmSync(to, { force: true });
    if (fs.existsSync(from)) fs.copyFileSync(from, to);
  }
}

/** The result of the tuning started at `since`, kept as the last one: { ok: true, result } or { ok: false, reason }. */
function take(instance, { since = 0, world = null, worldName = null } = {}) {
  const file = resultFile(instance);
  let text = null;
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && stat.size <= MAX_BYTES) text = fs.readFileSync(file, 'utf8');
  } catch {
    return { ok: false, reason: 'missing' };
  }
  fs.rmSync(file, { force: true });
  const result = text == null ? null : parseResult(text);
  if (!result) return { ok: false, reason: 'malformed' };
  if (!(result.finishedAt > since)) return { ok: false, reason: 'stale' };
  const kept = { ...result, world, worldName, undone: false };
  try {
    writeJson(lastFile(instance), kept);
  } catch {
    // the result is shown all the same; „Cofnij” then works until the launcher is closed
  }
  return { ok: true, result: kept };
}

/** The last tuning of an instance – null when there was none. */
function last(instance) {
  const raw = readJson(lastFile(instance), null);
  const r = raw ? parseResult(JSON.stringify({ ...raw, v: 1 })) : null;
  return r ? { ...r, world: typeof raw.world === 'string' ? raw.world : null, worldName: typeof raw.worldName === 'string' ? raw.worldName.slice(0, 80) : null, undone: raw.undone === true } : null;
}

/**
 * „Cofnij”: every setting this tuning changed is what it was – spelled as this version of the game had it in its own file. What
 * the player has changed since stays. → the settings given back (the mod's words)
 */
function undo(instance, result = last(instance)) {
  if (!result || result.undone) return [];
  const back = [];
  const was = optionValues(readOptionsFile(folder(instance)));
  const now = optionValues(readOptionsFile(instance.dir));
  const write = {};
  for (const key of Object.keys(result.old)) {
    const line = LINES[key];
    if (!line || !was.has(line) || now.get(line) === was.get(line)) continue;
    write[line] = was.get(line);
    back.push(key);
  }
  if (Object.keys(write).length) writeOptionsFile(instance.dir, write);
  const ours = Object.keys(result.old).filter((k) => k === 'glass' || k === 'world' || k.startsWith('m.'));
  if (ours.length) {
    const before = readJson(path.join(folder(instance), 'hammerclient.json'), null);
    const mod = readJson(modFile(instance), null);
    if (mod && typeof mod === 'object') {
      for (const key of ours) {
        if (key === 'glass') {
          if (Number.isInteger(before?.glassBlur)) mod.glassBlur = before.glassBlur;
          else delete mod.glassBlur; // (as the mod comes)
        } else if (key === 'world') {
          // „Rozdzielczość świata”: the module as it was, its size too – it had never been touched: off
          const modules = mod.profiles?.[mod.profile]?.modules;
          const was = before?.profiles?.[mod.profile]?.modules?.worldsize;
          if (modules?.worldsize) modules.worldsize = was ?? { ...modules.worldsize, enabled: false };
        } else {
          const module = mod.profiles?.[mod.profile]?.modules?.[key.slice(2)];
          if (module) module.enabled = true; // (a tuning only ever switches ours off)
        }
        back.push(key);
      }
      writeJson(modFile(instance), mod);
    }
  }
  try {
    writeJson(lastFile(instance), { ...result, undone: true });
  } catch {
    // (pressed again it would find nothing to give back)
  }
  return back;
}

/** Why there is no result, as the lines the interface shows. */
function failureReasons(reason, { crashed = false, stopped = false } = {}) {
  if (crashed) return ['Gra wyłączyła się w trakcie – co się stało, wyjaśnia zakładka Konsola. Twoje ustawienia są takie, jak były.'];
  if (stopped) return ['Gra została zatrzymana, zanim skończyła. Twoje ustawienia są takie, jak były.'];
  if (reason === 'malformed') return ['Wyniku nie da się odczytać. Spróbuj jeszcze raz.'];
  return ['Gra została zamknięta, zanim skończyła – nie zamykaj jej, zamknie się sama. Twoje ustawienia są takie, jak były.', 'Świat się nie wczytał (albo bardzo długo) – otwórz go raz zwykłym „Graj” i spróbuj ponownie.'];
}

module.exports = { MIN_CLIENT, MOST, LINES, clampGoal, jvmArgs, withTuning, clientTunes, parseResult, before, take, last, undo, failureReasons, resultFile };
