'use strict';

/**
 * Runs in a small process of its own (Electron's utilityProcess, see mediasource.js) and reads Windows' media
 * session: what Spotify, a browser, Apple Music … tells Windows about the song that plays – the same card Windows
 * shows over the volume slider. No sign-in, no key, nothing is controlled and nothing is sent anywhere.
 *
 * Two prebuilt native modules do it (both MIT, loaded straight as .node files):
 *   now-playing-media            the sessions with their position – it reckons with the moment the player last said it,
 *                                so the words run in time also when the song started long before the game
 *   windows-smtc-monitor         the cover; it waits for Windows while it reads, hence the worker thread
 * A crash or a hang of either ends this process, never the launcher.
 *
 * → parent: { type: 'ready' } | { type: 'failed', reason } | { type: 'sessions', at, sessions } | { type: 'cover', key, bytes }
 * ← parent: { type: 'cover', key, id }
 */

const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const EVERY_MS = 1000;
/** Covers bigger than this are not worth moving about (Windows' own are a few hundred KB). */
const MAX_COVER = 4 * 1024 * 1024;

const target = `${process.platform}-${process.arch}${process.platform === 'linux' ? '-gnu' : process.platform === 'win32' ? '-msvc' : ''}`;
/** The folder of an installed module – in the built app the .node files lie beside the archive, not in it. */
function moduleFile(name, ...rest) {
  const file = path.join(process.env.HAMMER_MEDIA_MODULES || path.join(__dirname, '..', '..', 'node_modules'), name, ...rest);
  return file.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');
}
const sessionsFile = () => moduleFile('now-playing-media', 'prebuilds', target, 'now-playing-media.node');
const coverFile = () => moduleFile('@coooookies/windows-smtc-monitor-win32-x64-msvc', 'windows-smtc-monitor.win32-x64-msvc.node');

/** One session in the names the launcher uses (the bare module writes them with underscores). */
const shape = (s) => ({
  id: s?.id,
  source: { id: s?.source?.id, name: s?.source?.name ?? null },
  track: s?.track ? { title: s.track.title, artist: s.track.artist, album: s.track.album, albumArtist: s.track.album_artist, durationMs: s.track.duration_ms } : null,
  playback: { status: s?.playback?.status, positionMs: s?.playback?.position_ms, playbackRate: s?.playback?.playback_rate },
});

/** The sessions as Windows has them now (an array). Throws when the module cannot be loaded or Windows refuses. */
async function readSessions() {
  const list = JSON.parse(await require(sessionsFile()).sessions());
  return Array.isArray(list) ? list.slice(0, 20).map(shape) : [];
}

/** The cover of one player's song as bytes (a PNG, JPEG or BMP), or null. Waits for Windows – only in the worker. */
function readCover(id) {
  const info = require(coverFile()).getSessionById(id);
  const bytes = info?.media?.thumbnail;
  return bytes?.length && bytes.length <= MAX_COVER ? { title: String(info.media.title ?? ''), bytes } : null;
}

function run(port) {
  let worker = null;
  const noCover = (key) => port.postMessage({ type: 'cover', key, bytes: null });
  const askCover = ({ key, id }) => {
    if (process.platform !== 'win32') return noCover(key);
    if (!worker) {
      try {
        worker = new Worker(__filename, { workerData: { covers: true } });
        worker.unref();
        worker.on('message', (m) => port.postMessage({ type: 'cover', key: m.key, title: m.title, bytes: m.bytes }));
        worker.on('error', () => {
          worker = null;
        });
        worker.on('exit', () => {
          worker = null;
        });
      } catch {
        worker = null;
        return noCover(key);
      }
    }
    return worker.postMessage({ key, id });
  };
  port.on('message', (event) => {
    const m = event?.data ?? event;
    if (m?.type === 'cover' && typeof m.id === 'string') askCover(m);
  });
  let said = false;
  const round = async () => {
    try {
      const sessions = await readSessions();
      if (!said) port.postMessage({ type: 'ready' });
      said = true;
      port.postMessage({ type: 'sessions', at: Date.now(), sessions });
    } catch (err) {
      // Windows may refuse once (a player closing this very moment); only a module that never worked is a failure
      if (!said) {
        port.postMessage({ type: 'failed', reason: String(err?.message ?? err).slice(0, 200) });
        return;
      }
    }
    setTimeout(round, EVERY_MS);
  };
  round();
}

if (!isMainThread && workerData?.covers) {
  parentPort.on('message', ({ key, id }) => {
    let cover = null;
    try {
      cover = readCover(id);
    } catch {
      cover = null; // no picture for this song
    }
    parentPort.postMessage({ key, title: cover?.title ?? '', bytes: cover?.bytes ?? null });
  });
} else if (process.parentPort) run(process.parentPort);

module.exports = { shape, readSessions, readCover, sessionsFile, coverFile };
