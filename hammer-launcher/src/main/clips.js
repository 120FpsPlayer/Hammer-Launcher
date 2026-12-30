'use strict';

/**
 * „Klipy z gry” (the owner, 30 December: „pingi … i potem te z klipowaniem”): while the player plays, the last seconds of the game are kept in
 * memory; one key in the game (F8) – or, when the player wants it, an own kill or a death – writes them to a video.
 *
 * Off until the player switches it on (Ustawienia → Gra → „Klipy z gry”): it takes some of the graphics card's time. Nothing is recorded
 * then, no window, no process. Only the window of the game is ever recorded, never the screen; the sound is what the computer plays.
 * Nothing leaves the computer.
 *
 * The recording is a hidden window's (renderer/recorder.html), handed in as `recorder`; this file decides when, talks to the game and
 * keeps the folder. The game and the launcher speak with small files in the instance's config folder:
 *
 *   hammerclient-clips.json      (the launcher)  { v: 1, on, seconds, ready, at, done?: { id, ok, seconds, error } } – while a game runs
 *   hammerclient-clip.json       (the game)      { id, why: 'key' | 'kill' | 'death', w, h } – „save it now”; w × h: the picture without the window's frame
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { freeName } = require('./fsutil');

const STATE = 'hammerclient-clips.json';
const ORDER = 'hammerclient-clip.json';
const WHY = ['key', 'kill', 'death'];
const SECONDS = [15, 30, 45, 60, 90];
/** What a quality asks of the encoder: the height of the picture, pictures a second, bits a second. */
const QUALITY = Object.freeze({
  light: { height: 720, fps: 30, bitrate: 5_000_000 },
  normal: { height: 1080, fps: 30, bitrate: 9_000_000 },
  high: { height: 1080, fps: 60, bitrate: 16_000_000 },
});
const DEFAULTS = Object.freeze({ on: false, seconds: 30, quality: 'normal', sound: true });
const LOOK_MS = 400;
const FIND_MS = 2000; // how often the game's window is looked for
const AGAIN_MS = 15_000; // after a recording that broke
const TRIES = 4;
const LOST_MS = 90_000; // a game that has no window of that name for so long: Ustawienia say it
const WAIT_MS = 30_000; // the longest a clip may take to be put together
const NAME = /^[^\\/:*?"<>|]+\.mp4$/i;

const cleanClips = (raw) => {
  const c = Object(raw);
  return {
    on: c.on === true,
    seconds: SECONDS.includes(c.seconds) ? c.seconds : DEFAULTS.seconds,
    quality: Object.hasOwn(QUALITY, c.quality ?? '') ? c.quality : DEFAULTS.quality,
    sound: c.sound !== false,
  };
};

/**
 * The game's own window among the open ones: „Minecraft 1.21.4”, „Minecraft* 26.4 – …” – never the official launcher („Minecraft
 * Launcher”), a browser tab or a folder of that name. version: the one that runs, so two games are told apart.
 */
function gameWindow(windows, version) {
  const games = windows.filter((w) => /^Minecraft\*? \d/.test(w.name ?? ''));
  const own = new RegExp(`^Minecraft\\*? ${String(version ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![.\\d])`);
  return games.find((w) => own.test(w.name)) ?? (games.length === 1 ? games[0] : null);
}

const two = (n) => String(n).padStart(2, '0');
/** „Hammer 2026-12-30 18.04.12.mp4” – sorted by name is sorted by time. */
const clipName = (ms) => {
  const d = new Date(ms);
  return `Hammer ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
};

/**
 * recorder: { windows() → [{ id, name }], start(options), size({ w, h }), save({ id, seconds }), stop(), on(fn: ('state' | 'file', payload)) }
 * folder(): where the videos go; onClip({ file, … } | { error }): a clip was made (or not) – the launcher's note.
 */
function createClips({ recorder, folder, settings, onClip = () => {}, now = Date.now, log = () => {}, setTimer = setInterval, clearTimer = clearInterval }) {
  const games = new Map(); // instance id → { dir, version, seen (the last order's id), since }
  let timer = null;
  let live = null; // { id (instance), ready, since }
  let lookAt = 0;
  let finding = false;
  let tries = 0;
  let waiting = null; // { id, instanceId, why, until }
  let broke = null; // why the last recording broke (Ustawienia say it)

  const options = () => cleanClips(settings());

  function write(id, extra = {}) {
    const game = games.get(id);
    if (!game) return;
    const o = options();
    const body = { v: 1, on: o.on, seconds: o.seconds, ready: Boolean(live?.id === id && live.ready), ...(game.done && { done: game.done }), ...extra };
    const text = JSON.stringify(body);
    if (text === game.text) return;
    game.text = text;
    try {
      const file = path.join(game.dir, 'config', STATE);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, text);
      fs.renameSync(`${file}.tmp`, file);
    } catch (err) {
      log(`klipy: ${err.message}`);
    }
  }

  function end() {
    if (live) recorder.stop();
    live = null;
  }

  async function find(id) {
    const game = games.get(id);
    if (!game || finding || now() < lookAt || tries >= TRIES) return;
    finding = true;
    lookAt = now() + FIND_MS;
    try {
      const found = gameWindow(await recorder.windows(), game.version);
      if (!found && now() - game.since > LOST_MS) broke = 'nie widzę okna gry – jakiś mod mógł zmienić jego nazwę.';
      if (!found || live || !games.has(id) || !options().on) return;
      broke = null;
      const o = options();
      live = { id, ready: false, since: now() };
      recorder.start({ source: found.id, seconds: o.seconds, sound: o.sound, ...QUALITY[o.quality], ...(game.inner && { inner: game.inner }) });
    } catch (err) {
      log(`klipy: ${err.message}`);
    } finally {
      finding = false;
    }
  }

  function order(id) {
    const game = games.get(id);
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(game.dir, 'config', ORDER), 'utf8'));
    } catch {
      return; // none, or half-written
    }
    const [w, h] = [raw?.w, raw?.h];
    if (Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && (w !== game.inner?.w || h !== game.inner?.h)) {
      game.inner = { w, h };
      if (live?.id === id) recorder.size(game.inner);
    }
    if (!(Number.isSafeInteger(raw?.id) && raw.id > 0) || raw.id === game.seen || !WHY.includes(raw.why)) return;
    game.seen = raw.id;
    const no = (error) => {
      game.done = { id: raw.id, ok: false, error };
      write(id);
    };
    if (!options().on) return no('off');
    if (waiting) return no('busy');
    if (live?.id !== id || !live.ready) return no('starting');
    waiting = { id: raw.id, instanceId: id, why: raw.why, until: now() + WAIT_MS };
    recorder.save({ id: raw.id, seconds: options().seconds });
  }

  function finished(payload) {
    const w = waiting;
    if (!w || payload.id !== w.id) return;
    waiting = null;
    const game = games.get(w.instanceId);
    const result = { id: w.id, ok: false, error: 'failed' };
    let clip = null;
    try {
      if (payload.error || !payload.bytes?.length) throw new Error(payload.error || 'pusty plik');
      const dir = folder();
      fs.mkdirSync(dir, { recursive: true });
      const name = freeName(dir, clipName(now()), '.mp4');
      const file = path.join(dir, name);
      fs.writeFileSync(`${file}.part`, Buffer.from(payload.bytes.buffer ?? payload.bytes, payload.bytes.byteOffset ?? 0, payload.bytes.byteLength));
      fs.renameSync(`${file}.part`, file);
      Object.assign(result, { ok: true, seconds: Math.round(payload.seconds), error: undefined });
      clip = { file, name, seconds: payload.seconds, why: w.why, sound: payload.sound === true };
    } catch (err) {
      log(`klip: ${err.message}`);
      result.error = err.code === 'ENOSPC' ? 'disk' : 'failed';
    }
    if (game) {
      game.done = result;
      write(w.instanceId);
    }
    onClip(clip ?? { error: result.error });
  }

  recorder.on((what, payload) => {
    if (what === 'file') return finished(Object(payload));
    if (what !== 'state' || !live) return;
    if (payload.on) {
      live.ready = true;
      tries = 0;
      broke = null;
      log(`klipy: nagrywam ${payload.width}×${payload.height}${payload.hardware ? ', karta graficzna' : ', procesor'}${payload.sound ? ', z dźwiękiem' : ', bez dźwięku'}`);
      write(live.id);
    } else {
      const { id } = live;
      log(`klipy: ${payload.error}`);
      live = null;
      broke = payload.error;
      tries += 1;
      lookAt = now() + AGAIN_MS;
      write(id);
    }
  });

  function look() {
    if (waiting && now() > waiting.until) finished({ id: waiting.id, error: 'za długo' });
    const [id] = [...games.keys()].slice(-1); // the game started last
    if (!id) return;
    if (!options().on) end();
    else if (live && live.id !== id) end();
    else if (!live) find(id);
    for (const each of games.keys()) order(each);
    write(id);
  }

  return {
    started(id, dir, version) {
      const file = path.join(dir, 'config', ORDER);
      let seen = null;
      try {
        seen = JSON.parse(fs.readFileSync(file, 'utf8')).id ?? null; // an order of the last game is not one of this
      } catch {
        // none
      }
      games.set(id, { dir, version, seen, done: null, text: null, since: now() });
      tries = 0;
      lookAt = 0;
      write(id);
      timer ??= setTimer(look, LOOK_MS);
      timer.unref?.();
    },
    stopped(id) {
      const game = games.get(id);
      if (!game) return;
      games.delete(id);
      if (live?.id === id) end();
      try {
        fs.rmSync(path.join(game.dir, 'config', STATE), { force: true });
        fs.rmSync(path.join(game.dir, 'config', ORDER), { force: true });
      } catch {
        // the next start writes them anew
      }
      if (!games.size && timer) {
        clearTimer(timer);
        timer = null;
      }
    },
    /** A switch or the length was changed while playing: the recording starts over with it. */
    changed() {
      tries = 0;
      lookAt = 0;
      end();
      for (const id of games.keys()) write(id);
    },
    look,
    status: () => ({ on: options().on, recording: Boolean(live?.ready), games: games.size, error: broke }),
  };
}

/** The clips in the folder, the newest first: [{ file, url, size, takenAt }]. */
function listClips(dir, limit = 300) {
  let files = [];
  try {
    files = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return files
    .filter((f) => f.isFile() && NAME.test(f.name))
    .map((f) => {
      try {
        const s = fs.statSync(path.join(dir, f.name));
        return { file: f.name, url: pathToFileURL(path.join(dir, f.name)).href, size: s.size, takenAt: s.mtimeMs };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.takenAt - a.takenAt)
    .slice(0, limit);
}
/** One clip's path – only a plain name of a video that is in the folder. */
function clipPath(dir, file) {
  const name = String(file ?? '');
  if (!NAME.test(name) || name !== path.basename(name) || name.startsWith('.')) throw new Error('Nieprawidłowy plik.');
  const full = path.join(dir, name);
  if (!fs.existsSync(full)) throw new Error('Nie ma już tego klipu.');
  return full;
}

module.exports = { STATE, ORDER, SECONDS, QUALITY, DEFAULTS, cleanClips, gameWindow, clipName, createClips, listClips, clipPath };
