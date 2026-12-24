'use strict';

/**
 * „Graj ze znajomymi” – a singleplayer world opened to friends without a server, through the e4mc mod
 * (https://modrinth.com/mod/e4mc – MIT, by skyevg; Modrinth id qANg5Jrr). The player opens the world to LAN as usual
 * (Esc → „Otwórz w sieci LAN” → „Uruchom świat w sieci LAN”) and e4mc relays it under a public address like
 * tender-jazz.us.e4mc.link – no port forwarding, no server. The launcher puts the mod in, watches the game's output
 * for that address and offers it as an invitation (invite.js): a friend's launcher prepares the same game version
 * and loader and joins the address.
 *
 * What e4mc writes when the address is there (checked in the jars of 6.2.3 for Fabric and NeoForge and of 3.2.0 for
 * Fabric 1.18.2 – the files were read, never run):
 *
 *   - its logger „e4mc”, level INFO:  Domain assigned: <domain>        (QuiclimeSession in 6.x, E4mcRelayHandler in
 *     3.x) – also when „hide domain in chat” is on. Through the launcher's log reader (launch.js) that becomes
 *       [14:05:12] [Netty Epoll Client IO #0/INFO]: Domain assigned: tender-jazz.us.e4mc.link
 *     and in Forge's text log  [03Dec2026 14:05:12.345] [Netty Client IO #0/INFO] [e4mc/]: Domain assigned: …;
 *   - a chat message „Local game hosted on domain [<domain>] (Click here to stop)” (text.e4mc_minecraft.domainAssigned;
 *     there is no Polish translation, so it is English in every game), which the game logs as
 *       [14:05:12] [Render thread/INFO]: [System] [CHAT] Local game hosted on domain [tender-jazz.us.e4mc.link] (Click here to stop)
 *     (with „hide domain in chat” the address there reads „[hidden, click to copy]” – the logger line still has it);
 *   - „/e4mc stop” → chat „Local game no longer publicly hosted”.
 *
 * And the game itself (1.21.1): „Started serving on <port>” when the world opens to LAN, „Stopping server” (and
 * „Stopping singleplayer server as player logged out”) when the player leaves it.
 *
 * Reading is strict on purpose, because other people can put text into the log: chat of the friends who joined,
 * a server's kick message, a book. The logger line counts only right after a log header, never with [CHAT] in it and
 * never on a continuation line (the second line of a message with a line break – launch.js marks those `more`).
 * The chat line counts only after the game said it serves the world, and both only while the game runs. The domain
 * must be a plain host name (servers.js cleanAddress) – it is only ever shown and copied, never visited.
 *
 * Nothing about the player leaves the computer here: the invitation link is only made, the player sends it.
 * No Electron here.
 */

const invites = require('./invite');
const { cleanAddress } = require('./servers');
const { pickVersion, loadersFor } = require('./modrinth');
const { compareVersions } = require('./hammerclient');
const { LOADER_NAMES } = require('./recipe');

/** e4mc on Modrinth; modIds: its id in fabric.mod.json / mods.toml – 6.x „e4mc”, the old 3.x „e4mc_minecraft”. */
const E4MC = { id: 'qANg5Jrr', slug: 'e4mc', name: 'e4mc', modIds: ['e4mc', 'e4mc_minecraft'] };
/** What e4mc builds have required so far – named without asking Modrinth (anything else: its project title). */
const KNOWN = { P7dR8mSH: 'Fabric API', Ha28R6CL: 'Fabric Language Kotlin', ordsPcFz: 'Kotlin for Forge' };
const MOD_LOADERS = ['fabric', 'quilt', 'forge', 'neoforge'];

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
// A host name with an optional port: xyz.e4mc.link, tender-jazz.us.e4mc.link, play.example.com:25566.
const HOST = String.raw`((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::(\d{1,5}))?`;
// The header a line starts with: "[14:05:12] [Render thread/INFO]: " (the launcher's form of the XML log),
// "[03Dec2026 14:05:12.345] [Netty Client IO #0/INFO] [e4mc/]: " (Forge's text log), "[14:05:12 INFO]: ".
// Up to four [..] groups (and Forge's "(logger)"), then the colon – the message itself never comes before it.
const HEAD = String.raw`^\s*(?:\[[^\]\n]{1,80}\]\s*){1,4}(?:\([^)\n]{0,80}\)\s*)?:?\s*`;
const CHAT = String.raw`(?:\[[A-Za-z ]{1,20}\]\s*)?\[CHAT\]\s*`; // "[CHAT] " – "[System] [CHAT] " since 1.19
const DOMAIN_LOG = new RegExp(`${HEAD}Domain assigned:\\s*${HOST}\\s*$`, 'i');
const DOMAIN_CHAT = new RegExp(`${HEAD}${CHAT}Local game hosted on domain \\[${HOST}\\]`, 'i');
const SERVING = new RegExp(`${HEAD}Started serving on \\d{1,5}\\s*$`, 'i');
const CHAT_STOP = new RegExp(`${HEAD}${CHAT}Local game no longer publicly hosted`, 'i');
const SERVER_STOP = new RegExp(`${HEAD}Stopping (?:singleplayer )?server\\b`, 'i');

/** A domain from the log as it is used: lower case, "host" or "host:port" – null when it is no plain address. */
function cleanDomain(host, port) {
  const text = port ? `${host}:${port}` : host;
  try {
    return cleanAddress(String(text).toLowerCase());
  } catch {
    return null;
  }
}

/**
 * One line of the game's output: { domain, from: 'log' | 'chat' } (e4mc gave the address), { serving: true } (the
 * world opened to LAN), { stopped: 'world' | 'e4mc' } (the player left the world / e4mc was stopped) – else null.
 * The chat form of the address is only taken by the caller after { serving } (see the top of the file).
 */
function parseLine(line) {
  const text = String(line ?? '').replace(ANSI, '');
  if (text.length > 600) return null; // no log header line of these is that long
  let m = DOMAIN_LOG.exec(text);
  if (m && !/\[CHAT\]/i.test(text)) {
    const domain = cleanDomain(m[1], m[2]);
    return domain ? { domain, from: 'log' } : null;
  }
  m = DOMAIN_CHAT.exec(text);
  if (m) {
    const domain = cleanDomain(m[1], m[2]);
    return domain ? { domain, from: 'chat' } : null;
  }
  if (SERVING.test(text)) return { serving: true };
  if (SERVER_STOP.test(text)) return { stopped: 'world' };
  if (CHAT_STOP.test(text)) return { stopped: 'e4mc' }; // („/e4mc stop” – the world itself stays open to LAN)
  return null;
}

/** The world's name in the invitation: „Świat gracza Steve” – null without a nick. */
function worldName(player) {
  const nick = String(player ?? '').replace(/[^\w]/g, '').slice(0, 16);
  return nick ? `Świat gracza ${nick}`.slice(0, invites.MAX_NAME) : null;
}

/**
 * The invitation to a hosted world: <website>/join?server=<domain>&name=Świat gracza <nick>&mc=<version>&loader=<loader>
 * (hammer://join?… when the launcher has no https website) – the same link „Zaproś” makes for a server.
 */
function inviteFor({ domain, mc, loader, player }, { website = '' } = {}) {
  return invites.buildInvite({ server: domain, name: worldName(player), mc, loader }, { website });
}

const loaderName = (loader) => LOADER_NAMES[loader] ?? loader;
const plainRelease = (v) => /^\d+\.\d+(?:\.\d+)?$/.test(v);

/**
 * games: the GameManager ('log' and 'state' events) · modrinth / content: as everywhere · emit(channel, payload):
 * to the window ('lan:state') · instanceOf(id): the instance (game version and loader of the invitation) ·
 * player(): the nick the game was started with · website: the launcher's website (https) for the link.
 */
function createLan({ games, modrinth, content, emit = () => {}, instanceOf = () => null, player = () => null, website = '', now = Date.now }) {
  let current = null; // { domain, instanceId, mc, loader, since, name, link, web }
  const runs = new Map(); // instance id → { player, serving } – the games running now (FPS tests left out)

  function set(next) {
    if (!current && !next) return;
    if (current && next && current.domain === next.domain && current.instanceId === next.instanceId) return;
    current = next;
    emit('lan:state', current);
  }

  function host(instanceId, domain) {
    const run = runs.get(instanceId);
    const instance = instanceOf(instanceId);
    const mc = instance?.mcVersion ?? null;
    const loader = instance?.loader ?? null;
    let link = null;
    try {
      link = inviteFor({ domain, mc, loader, player: run?.player }, { website });
    } catch {
      link = null; // a game version the invitation does not take: the address alone still works
    }
    set({ domain, instanceId, mc, loader, since: now(), name: worldName(run?.player), link, web: Boolean(link?.startsWith('https://')) });
  }

  games.on('state', (e) => {
    if (!e?.instanceId || e.benchmark) return;
    if (e.state === 'starting') {
      runs.set(e.instanceId, { player: player() ?? null, serving: false });
      if (current?.instanceId === e.instanceId) set(null);
    } else if (e.state === 'exited' || e.state === 'crashed') {
      runs.delete(e.instanceId);
      if (current?.instanceId === e.instanceId) set(null);
    }
  });

  games.on('log', (e) => {
    const run = runs.get(e?.instanceId);
    if (!run || e.more) return;
    const hit = parseLine(e.line);
    if (!hit) return;
    if (hit.serving) run.serving = true;
    else if (hit.stopped) {
      if (hit.stopped === 'world') run.serving = false;
      if (current?.instanceId === e.instanceId) set(null);
    } else if (hit.domain && (hit.from === 'log' || run.serving)) host(e.instanceId, hit.domain);
  });

  /** e4mc among the instance's mods: the content.list() entry (by Modrinth project or mod id) – null when it is not there. */
  const installed = (instance) => content.list(instance, 'mod').find((m) => m.projectId === E4MC.id || E4MC.modIds.includes(m.modId)) ?? null;

  /** Why there is no e4mc for this instance, in Polish – from the list of all its versions (one more request). */
  async function why(instance) {
    const mc = instance.mcVersion;
    const name = loaderName(instance.loader);
    const fallback = `e4mc nie ma wersji dla Minecrafta ${mc} (${name}).`;
    let all;
    try {
      all = (await modrinth.versions(E4MC.id)) ?? [];
    } catch {
      return fallback;
    }
    const mine = loadersFor('mod', instance.loader, instance.mcVersion);
    const others = MOD_LOADERS.filter((l) => !mine.includes(l) && all.some((v) => v.game_versions?.includes(mc) && v.loaders?.includes(l)));
    if (others.length) return `e4mc nie ma wersji dla Minecrafta ${mc} z loaderem ${name}. Dla tej wersji gry jest na: ${others.map(loaderName).join(', ')} – utwórz instancję z jednym z tych loaderów.`;
    const known = [...new Set(all.filter((v) => v.loaders?.some((l) => mine.includes(l))).flatMap((v) => v.game_versions ?? []))].filter(plainRelease).sort(compareVersions);
    if (known.length && compareVersions(mc, known[0]) < 0) return `e4mc działa od Minecrafta ${known[0]} (${name}), a ta instancja ma ${mc}. Utwórz instancję z nowszą wersją gry.`;
    if (known.length && compareVersions(mc, known.at(-1)) > 0) return `e4mc nie ma jeszcze wersji dla Minecrafta ${mc} (${name}). Najnowsza, na której działa, to ${known.at(-1)} – spróbuj za kilka dni.`;
    return fallback;
  }

  /** { supported: true, version } – the e4mc build for this instance; { supported: false, reason } when there is none. */
  async function support(instance) {
    if (!instance.loader || instance.loader === 'vanilla') {
      return { supported: false, reason: 'e4mc to mod, a ta instancja to czysty Minecraft (Vanilla). Zmień jej loader na Fabric w ustawieniach instancji albo utwórz nową instancję z Fabric.' };
    }
    const loaders = loadersFor('mod', instance.loader, instance.mcVersion);
    const version = pickVersion(await modrinth.versions(E4MC.id, { loaders, gameVersions: [instance.mcVersion] }), { mcVersion: instance.mcVersion, loaders });
    return version ? { supported: true, version } : { supported: false, reason: await why(instance) };
  }

  const required = (version) => (version?.dependencies ?? []).filter((d) => d.dependency_type === 'required' && d.project_id).map((d) => d.project_id);

  /**
   * What „Graj ze znajomymi” would do in this instance, without changing anything:
   * { supported, reason?, installed, ready, adds: [names] } – ready: e4mc and everything it needs are there and on.
   * Without a connection an e4mc that is already there is enough (offline: true).
   */
  async function status(instance) {
    const own = installed(instance);
    let found;
    try {
      found = await support(instance);
    } catch (err) {
      if (own?.enabled) return { supported: true, installed: true, ready: true, adds: [], offline: true };
      throw err;
    }
    if (!found.supported) return { supported: false, reason: found.reason, installed: Boolean(own), ready: false, adds: [] };
    const needed = required(found.version);
    const have = content.installedProjects(instance);
    const adds = [];
    if (!own) adds.push(E4MC.name);
    for (const id of needed) if (!have.has(id)) adds.push(KNOWN[id] ?? (await modrinth.project(id).catch(() => null))?.title ?? id);
    const off = content.list(instance, 'mod').some((m) => !m.enabled && (m.file === own?.file || needed.includes(m.projectId)));
    return { supported: true, installed: Boolean(own), ready: !adds.length && !off, adds };
  }

  /**
   * Puts e4mc and what it requires into the instance (content.install – the same dependency handling as any mod) and
   * switches them back on if the player had switched them off. An e4mc the player added by hand stays as it is (a
   * second copy would stop the game). onProgress({ done, total }): the bytes of the file being downloaded. Returns
   * { installed, skipped, warnings, enabled }; throws the reason in Polish when there is no e4mc for this instance.
   */
  async function ensure(instance, { onProgress } = {}) {
    const own = installed(instance);
    let found;
    try {
      found = await support(instance);
    } catch (err) {
      if (own?.enabled) return { installed: [], skipped: [E4MC.name], warnings: [], enabled: [], offline: true };
      throw err;
    }
    if (!found.supported) throw new Error(found.reason);
    const result = own && own.projectId !== E4MC.id ? { installed: [], skipped: [own.title ?? E4MC.name], warnings: [] } : await content.install(instance, { projectId: E4MC.id, versionId: found.version.id, type: 'mod' }, { onProgress: (done, total) => onProgress?.({ done, total }) }); // (a download counts bytes)
    const wanted = new Set([E4MC.id, ...required(found.version)]);
    const enabled = [...(result.enabled ?? [])]; // (a library that was here switched off – the install put it on again)
    for (const m of content.list(instance, 'mod')) {
      if (m.enabled || !(wanted.has(m.projectId) || E4MC.modIds.includes(m.modId))) continue;
      content.setEnabled(instance, 'mod', m.file, true);
      enabled.push(m.title ?? m.file);
    }
    return { ...result, enabled };
  }

  return { current: () => current, status, ensure, support, installed };
}

module.exports = { createLan, parseLine, inviteFor, worldName, E4MC, HEAD, ANSI, SERVER_STOP };
