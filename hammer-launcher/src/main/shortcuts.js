'use strict';

/**
 * Skróty (Windows): „Skrót na pulpicie” in the instance menu – a .lnk that starts the launcher and that instance –
 * and the Jump List of the taskbar icon (right click): „Graj: <the last instances>” and „Dołącz: <the servers joined
 * last>”.
 *
 * Both start the launcher with switches of its own, never with a hammer:// link: a link can come from any web page,
 * and it only ever leads to a question in the window (invite.js) – a shortcut the player made, or the launcher's own
 * Jump List, starts the game at once. The switches stand before the "--" the hammer:// registration puts in front of a
 * link, so nothing in a link can pass for one:
 *
 *   --hammer-play=<instance id>              start that instance
 *   --hammer-server=<host[:port]>            … and join that server
 *
 * A second start goes to the launcher already open (second-instance); the first start reads them from its own
 * arguments. Pure functions – main.js does the Electron part.
 */

const PLAY = '--hammer-play=';
const SERVER = '--hammer-server=';
const INSTANCE = /^[a-z0-9-]{1,48}$/;
const ADDRESS = /^[\p{L}\p{N}_]([\p{L}\p{N}._-]*[\p{L}\p{N}_])?(:\d{1,5})?$/u;
const JUMP_INSTANCES = 5;

/** The switches of a start: { instanceId, server } – null without (or with a broken) --hammer-play. */
function shortcutFromArgs(argv) {
  const list = Array.isArray(argv) ? argv : [];
  const end = list.indexOf('--');
  const args = end === -1 ? list : list.slice(0, end); // (everything after "--" is a link, never a switch)
  const value = (prefix) => {
    const hit = args.find((a) => typeof a === 'string' && a.startsWith(prefix));
    return hit == null ? null : hit.slice(prefix.length).trim().replace(/^"|"$/g, '');
  };
  const instanceId = value(PLAY);
  if (!instanceId || !INSTANCE.test(instanceId)) return null;
  const server = value(SERVER)?.toLowerCase() ?? null;
  return { instanceId, server: server && server.length <= 260 && ADDRESS.test(server) ? server : null };
}

/** The switches for a start of `instanceId` (and a server): a list, as Electron's shortcut and Jump List want them. */
function shortcutArgs(instanceId, server = null) {
  if (!INSTANCE.test(String(instanceId ?? ''))) throw new Error('Nie ma takiej instancji.');
  const out = [`${PLAY}${instanceId}`];
  if (server) {
    const address = String(server).trim().toLowerCase();
    if (!ADDRESS.test(address)) throw new Error('Nieprawidłowy adres serwera.');
    out.push(`${SERVER}${address}`);
  }
  return out;
}

/** A list of arguments as one Windows command line (Jump List items and .lnk files take a string). */
function joinArgs(args) {
  return args.map((a) => (/[\s"]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : a)).join(' ');
}

/**
 * What a shortcut starts: { target, args } for this build – the installed exe; the portable exe the player keeps
 * (the running one is unpacked to a temporary folder); in development Electron with the app's folder first.
 */
function launchTarget({ execPath, defaultApp = false, appPath = null, portable = null }) {
  if (portable) return { target: portable, args: [] };
  if (defaultApp && appPath) return { target: execPath, args: [appPath] };
  return { target: execPath, args: [] };
}

/** A file name Windows accepts for the shortcut of an instance: „<name> – Hammer Launcher.lnk”. */
function shortcutName(instanceName, appName = 'Hammer Launcher') {
  const clean = (text) =>
    String(text ?? '')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.]+|[\s.]+$/g, '');
  const name = clean(instanceName).slice(0, 60).replace(/[\s.]+$/, '') || 'Minecraft';
  const base = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name} gra` : name;
  return `${base} – ${clean(appName) || 'Hammer Launcher'}.lnk`;
}

/**
 * The Jump List: [{ type: 'custom', name, items }] for app.setJumpList – „Graj” with the instances played last (those
 * never played follow, up to five) and „Dołącz” with the servers joined last (recentServers in the settings) whose
 * instance still exists. `T` puts the launcher's words into its language; `serverName(instance, address)` gives the
 * name the player gave a server (or null). An empty category is left out; an empty list is [].
 */
function jumpList({ instances = [], recentServers = [], target, baseArgs = [], icon = null, T = (t) => t, serverName = () => null }) {
  const usable = instances.filter((i) => INSTANCE.test(String(i?.id ?? '')) && !i.pending);
  const byId = new Map(usable.map((i) => [i.id, i]));
  const ordered = [...usable].sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0)).slice(0, JUMP_INSTANCES);
  const item = (title, description, args) => ({ type: 'task', title: title.slice(0, 80), description: description.slice(0, 200), program: target, args: joinArgs([...baseArgs, ...args]), ...(icon ? { iconPath: icon, iconIndex: 0 } : {}) });
  const play = ordered.map((i) => item(i.name, `${T('Uruchom grę')}: ${i.name} (Minecraft ${i.mcVersion})`, shortcutArgs(i.id)));
  const join = [];
  for (const s of recentServers) {
    const instance = byId.get(s.instance);
    if (!instance || !ADDRESS.test(String(s.address ?? ''))) continue;
    const name = serverName(instance, s.address) || s.address;
    join.push(item(name, `${T('Dołącz do serwera')} ${s.address} – ${instance.name}`, shortcutArgs(instance.id, s.address)));
  }
  return [play.length ? { type: 'custom', name: T('Graj'), items: play } : null, join.length ? { type: 'custom', name: T('Dołącz'), items: join } : null].filter(Boolean);
}

/** The servers joined last with one more: newest first, one entry per address, at most `max`. */
function rememberServer(list, { instance, address, at = Date.now() }, max = 5) {
  const clean = String(address ?? '').trim().toLowerCase();
  if (!INSTANCE.test(String(instance ?? '')) || !ADDRESS.test(clean)) return Array.isArray(list) ? list : [];
  return [{ instance, address: clean, at }, ...(Array.isArray(list) ? list : []).filter((s) => s?.address !== clean)].slice(0, max);
}

module.exports = { shortcutFromArgs, shortcutArgs, joinArgs, launchTarget, shortcutName, jumpList, rememberServer, PLAY, SERVER };
