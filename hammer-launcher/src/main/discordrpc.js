'use strict';

/**
 * Discord Rich Presence ("Gra w Minecraft 1.21.1 · HammerShop") over Discord's local IPC socket.
 * Needs a Discord application ID in launcher.config.json → discordClientId; silently does nothing without Discord.
 *
 * Staying on top of other programs' statuses (Medal's „Minecraft with Medal”, Discord's own „Gra w Minecraft”):
 *   - the activity names the game's own process (pid of the Java that runs Minecraft) – Discord treats it as the game's
 *     status, the one that belongs to the running game, and takes it away by itself when the game closes;
 *   - while a game runs it is sent again every minute (well inside Discord's limit of 5 changes per 20 s): it comes
 *     back after Discord was restarted or started after the game, and is the newest status again.
 * Discord does not document how it orders statuses of different programs, so this is the best a launcher can do;
 * Medal itself can stop sending its own (services.js tells the player where, once).
 *
 * Who is signed in to that Discord app: Discord's READY answer names the user – `whoami()` gives { id, name }, which
 * the launcher sends to the shop with a Hammer+ code it holds, for the 💎 Hammer+ role on our Discord (services.js
 * reportPlus). Nothing else is read from Discord.
 */

const net = require('node:net');
const path = require('node:path');

function socketPaths(id = 0) {
  if (process.platform === 'win32') return [`\\\\?\\pipe\\discord-ipc-${id}`];
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return [base, path.join(base, 'app', 'com.discordapp.Discord'), path.join(base, 'snap.discord'), path.join(base, '.flatpak', 'com.discordapp.Discord', 'xdg-run')].map((d) => path.join(d, `discord-ipc-${id}`));
}

function frame(op, data) {
  const json = Buffer.from(JSON.stringify(data));
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

const MAX_FRAME = 1024 * 1024;

/** Reads Discord's answers: 8-byte header (op, length) + JSON. Calls onMessage(op, data) for each whole frame. */
function reader(onMessage) {
  let buf = Buffer.alloc(0);
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 8) {
      const op = buf.readInt32LE(0);
      const len = buf.readInt32LE(4);
      if (len < 0 || len > MAX_FRAME) {
        buf = Buffer.alloc(0); // not Discord's framing (another program on the pipe) – dropped, never looped over
        return;
      }
      if (buf.length < 8 + len) return;
      let data = null;
      try {
        data = JSON.parse(buf.subarray(8, 8 + len).toString('utf8'));
      } catch {
        data = null;
      }
      buf = buf.subarray(8 + len);
      onMessage(op, data);
    }
  };
}

function createPresence(clientId, { waitMs = 5000, refreshMs = 60_000 } = {}) {
  let socket = null;
  let connecting = null;
  let last = null; // the newest activity asked for – so one cleared while connecting is not shown after all
  let lastPid = process.pid; // the process the newest activity belongs to
  let shownPid = null; // the process Discord has a status of ours for – clearing must name the same one
  let timer = null;
  let me = null; // { id, name } of the Discord user READY named

  function open(p) {
    return new Promise((resolve) => {
      const c = net.createConnection(p, () => resolve(c));
      c.once('error', () => resolve(null));
    });
  }

  /** Connects and says hello; true once Discord answered READY. Commands sent before that can be dropped. */
  async function connect() {
    if (!clientId) return false;
    if (socket) return true;
    connecting ??= (async () => {
      let s = null;
      for (let i = 0; i < 10 && !s; i += 1) {
        for (const p of socketPaths(i)) {
          s = await open(p);
          if (s) break;
        }
      }
      if (!s) return false;
      const ok = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), waitMs);
        s.on('data', reader((op, data) => {
          if (op === 1 && data?.evt === 'READY') {
            clearTimeout(timer);
            me = userOf(data?.data?.user);
            resolve(true);
          } else if (op === 2) {
            clearTimeout(timer);
            resolve(false); // Discord refused (e.g. an unknown application ID)
          } else if (op === 3) {
            s.write(frame(4, data ?? {})); // ping → pong
          }
        }));
        s.on('error', () => null);
        s.once('close', () => {
          clearTimeout(timer);
          resolve(false);
        });
        s.write(frame(0, { v: 1, client_id: clientId }));
      });
      if (!ok) {
        s.destroy();
        return false;
      }
      socket = s;
      s.once('close', () => {
        if (socket === s) socket = null;
      });
      return true;
    })().finally(() => {
      connecting = null;
    });
    return connecting;
  }

  function send(activity, pid) {
    shownPid = activity ? pid : null;
    socket.write(frame(1, { cmd: 'SET_ACTIVITY', args: { pid, ...(activity ? { activity } : {}) }, nonce: String(Date.now()) + Math.random().toString(16).slice(2, 6) }));
  }

  function stopRefresh() {
    clearInterval(timer);
    timer = null;
  }

  /** While an activity is shown: sent again every refreshMs (reconnecting when Discord was restarted). Never throws. */
  function startRefresh() {
    stopRefresh();
    if (!(refreshMs > 0)) return;
    timer = setInterval(() => {
      const activity = last;
      if (!activity) return stopRefresh();
      connect()
        .then((ok) => ok && last === activity && socket && send(activity, lastPid))
        .catch(() => null);
    }, refreshMs);
    timer.unref?.();
  }

  return {
    /** opts.pid: the game's process (Java) – the status belongs to the running game; the launcher's own without it. */
    async set(activity, { pid = null } = {}) {
      last = activity;
      lastPid = Number.isInteger(pid) && pid > 0 ? pid : process.pid;
      startRefresh();
      if (!(await connect())) return false;
      if (last !== activity) return false; // cleared or replaced while connecting
      if (shownPid && shownPid !== lastPid) send(null, shownPid); // one status only: the old process's goes
      send(activity, lastPid);
      return true;
    },
    async clear() {
      last = null;
      stopRefresh();
      if (socket && shownPid) send(null, shownPid);
    },
    close() {
      stopRefresh();
      socket?.destroy();
      socket = null;
    },
    /** The Discord account of the Discord app on this computer → { id, name } | null (no Discord, or it did not say). */
    async whoami() {
      if (!(await connect().catch(() => false))) return null;
      return me;
    },
  };
}

/** READY's user → { id (a Discord user ID), name (the display name, else the username) } | null. */
function userOf(user) {
  const id = String(user?.id ?? '');
  if (!/^\d{17,20}$/.test(id)) return null;
  const name = [user.global_name, user.username].find((n) => typeof n === 'string' && n.trim())?.trim().slice(0, 64) ?? null;
  return { id, name };
}

module.exports = { createPresence, frame, socketPaths, reader, userOf };
