'use strict';

/**
 * Where „Co teraz gra” gets the song from: Windows' media session, read by a small process (mediasession.js) that only
 * lives while a game wants to show the song. A crash there – these are native modules – never reaches the launcher:
 * the process is started again a few times, then the source gives up until the next game.
 *
 * A source: { supported, start({ sessions(list, at), cover(key, bytes), done(seq, ok, reason), volume(id, value), failed(reason) }),
 * cover(key, id), control(seq, command, id), volume({ seq, id, name, to | by }), stop() } – the last two only do what the player pressed.
 * main.js gives `fork` (Electron's utilityProcess.fork); without it, or outside Windows, nothing is supported.
 */

const path = require('node:path');

const RETRIES = 3;
const RETRY_MS = 5000;
/** The process says something every second; silent this long it hangs and is replaced. */
const SILENT_MS = 20_000;

function createMediaSource({ fork = null, platform = process.platform, arch = process.arch, script = path.join(__dirname, 'mediasession.js'), env = null }) {
  // Windows 10 1809 is where this part of Windows starts; older ones answer „failed” by themselves.
  const supported = Boolean(fork) && ((platform === 'win32' && arch === 'x64') || Boolean(env?.HAMMER_MEDIA_MODULES));
  let child = null;
  let to = null;
  let tries = 0;
  let timer = null;
  let watch = null;

  function drop() {
    clearTimeout(watch);
    watch = null;
    const old = child;
    child = null;
    try {
      old?.kill();
    } catch {
      // gone already
    }
  }

  function again(reason) {
    drop();
    if (!to || timer) return;
    if (tries >= RETRIES) {
      const { failed } = to;
      to = null;
      failed(reason);
      return;
    }
    tries += 1;
    timer = setTimeout(() => {
      timer = null;
      if (to) spawn();
    }, RETRY_MS);
    timer.unref?.();
  }

  function heard() {
    clearTimeout(watch);
    watch = setTimeout(() => again('brak odpowiedzi'), SILENT_MS);
    watch.unref?.();
  }

  function spawn() {
    let mine;
    try {
      mine = fork(script, [], { serviceName: 'Hammer Launcher Music', stdio: 'ignore', ...(env ? { env: { ...process.env, ...env } } : {}) });
    } catch (err) {
      again(String(err?.message ?? err));
      return;
    }
    child = mine;
    heard();
    mine.on('message', (m) => {
      if (child !== mine || !to) return;
      heard();
      if (m?.type === 'sessions') {
        tries = 0;
        to.sessions(Array.isArray(m.sessions) ? m.sessions : [], Number(m.at) || Date.now());
      } else if (m?.type === 'cover') to.cover(String(m.key ?? ''), m.bytes?.length ? Buffer.from(m.bytes) : null, String(m.title ?? ''));
      else if (m?.type === 'done') to.done?.(Number(m.seq) || 0, m.ok === true, String(m.reason ?? ''));
      else if (m?.type === 'volume') to.volume?.(String(m.id ?? ''), Number.isFinite(m.value) ? m.value : null);
      else if (m?.type === 'failed') again(String(m.reason ?? ''));
    });
    mine.on('exit', () => {
      if (child === mine) again('proces się zamknął');
    });
  }

  /** false: the process is just being replaced. */
  function post(message) {
    try {
      child?.postMessage(message);
      return Boolean(child);
    } catch {
      return false;
    }
  }

  return {
    supported,
    start(handlers) {
      if (!supported || to) return;
      to = handlers;
      tries = 0;
      spawn();
    },
    cover(key, id) {
      try {
        child?.postMessage({ type: 'cover', key, id });
      } catch {
        // the process is just being replaced: the song stays without a cover
      }
    },
    control: (seq, command, id) => post({ type: 'control', seq, command, id }),
    volume: ({ seq = 0, id, name = null, to: level = null, by = null }) => post({ type: 'volume', seq, id, name, to: level, by }),
    stop() {
      to = null;
      clearTimeout(timer);
      timer = null;
      drop();
    },
  };
}

module.exports = { createMediaSource, SILENT_MS };
