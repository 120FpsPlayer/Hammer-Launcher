'use strict';

/**
 * Where a running game is – on a server (and which) or in a singleplayer world – read from the game's own log, so
 * friends see the server also when the player joined it from the game's multiplayer screen, not only when the
 * launcher started the game into it (Znajomi → „Dołącz do gry”, social.js).
 *
 * What the game writes (the same words from 1.8.9 to 26.x – ConnectScreen / GuiConnecting and IntegratedServer):
 *
 *   [14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565
 *   [14:07:40] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1
 *   [14:20:03] [Server thread/INFO]: Stopping server                       (the player left the singleplayer world)
 *
 * The address is the one the player typed (before the game looks up its SRV record). Leaving a server writes nothing
 * the game always writes, so the last server stays until the player joins another one, opens a world or closes the
 * game – like the server the launcher started the game into.
 *
 * Other people can put text into the log (chat, a kick message, a book), so a line counts only right after a log
 * header (lan.js HEAD), never with [CHAT] in it and never on a continuation line (launch.js marks those `more`).
 * A local address (this computer, a home network) is no use to friends: the place is „a server” without an address.
 * No Electron here.
 */

const { HEAD, ANSI, SERVER_STOP } = require('./lan');

const CONNECTING = new RegExp(`${HEAD}Connecting to ([^\\s,]{1,253}), (\\d{1,5})\\s*$`, 'i');
const SINGLEPLAYER = new RegExp(`${HEAD}Starting integrated minecraft server version\\b`, 'i');
const HOST = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;

/** An address friends cannot reach: this computer, a home network, a link-local one, a name without a dot. */
function isLocal(host) {
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.home')) return true;
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * One line of the game's output → { server: 'host' | 'host:port' | null } (connecting to a server; null = a local
 * one, its `port` beside it – „Mój serwer” of this very computer has a public address for friends), { world: true } (a singleplayer world starts), { left: true } (the singleplayer world stopped) – else null.
 */
function parsePlace(line) {
  const text = String(line ?? '').replace(ANSI, '');
  if (text.length > 400 || /\[CHAT\]/i.test(text)) return null;
  const m = CONNECTING.exec(text);
  if (m) {
    const host = m[1].toLowerCase().replace(/\.$/, '');
    const port = Number(m[2]);
    if (!HOST.test(host) || host.includes('..') || !(port >= 1 && port <= 65535)) return null;
    if (isLocal(host)) return { server: null, port };
    return { server: port === 25565 ? host : `${host}:${port}` };
  }
  if (SINGLEPLAYER.test(text)) return { world: true };
  if (SERVER_STOP.test(text)) return { left: true };
  return null;
}

/**
 * games: the GameManager ('log' and 'state' events) · onChange(instanceId, place): called when a game's place changes
 * (friends hear it at once). get(instanceId) → { kind: 'server', address } (address null for a local server) |
 * (with its port) | { kind: 'world' } | null (not known yet, or back in the menu after a world). FPS tests are left out.
 */
function createGamePlaces({ games, onChange = () => {} }) {
  const places = new Map(); // instance id → the place
  const watched = new Set(); // instance ids of the games running now (FPS tests left out)

  function set(instanceId, place) {
    const old = places.get(instanceId) ?? null;
    if (old?.kind === place?.kind && old?.address === place?.address && old?.port === place?.port) return;
    if (place) places.set(instanceId, place);
    else places.delete(instanceId);
    onChange(instanceId, place);
  }

  games.on('state', (e) => {
    if (!e?.instanceId) return;
    if (e.state === 'starting') {
      places.delete(e.instanceId);
      if (e.benchmark) watched.delete(e.instanceId);
      else watched.add(e.instanceId);
    } else if (e.state === 'exited' || e.state === 'crashed') {
      watched.delete(e.instanceId);
      places.delete(e.instanceId);
    }
  });

  games.on('log', (e) => {
    if (!e?.instanceId || e.more || !watched.has(e.instanceId)) return;
    const hit = parsePlace(e.line);
    if (!hit) return;
    if ('server' in hit) set(e.instanceId, { kind: 'server', address: hit.server, ...(hit.port ? { port: hit.port } : {}) });
    else if (hit.world) set(e.instanceId, { kind: 'world', address: null });
    else if (hit.left && places.get(e.instanceId)?.kind === 'world') set(e.instanceId, null);
  });

  return { get: (instanceId) => places.get(instanceId) ?? null };
}

module.exports = { parsePlace, createGamePlaces, isLocal };
