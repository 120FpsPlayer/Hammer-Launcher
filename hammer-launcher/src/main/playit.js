'use strict';

/**
 * A public address for „Mój serwer” (host.js) through playit.gg – so friends can join a server that runs on the player's
 * own computer without touching the router. Every player uses their own free playit.gg account; nothing goes through
 * the launcher's website or its owner.
 *
 *   link()     asks playit.gg for a pairing („claim”): a random code, the page https://playit.gg/claim/<code> opens in the
 *              browser, the player signs in there and accepts. The launcher then gets a key that can only run tunnels of
 *              this one agent – never the player's password. It is kept in <folder>/playit.toml, the file the agent reads.
 *   start(port) runs the agent (playitd --ipc stdio …) – the mode playit describes for „Running playitd from another
 *              program”: it talks only with its parent, over stdin / stdout, one JSON per line, and stops when stdin
 *              closes. Only once the agent is connected the account gets its „Minecraft Java” tunnel to this port:
 *              playit.gg learns the agent's version from that connection and gives no tunnel to a version it does not know.
 *   stop()     ends the agent. The address stays the account's and works again at the next start.
 *
 * The agent is playit's own program (BSD 2-Clause, https://github.com/playit-cloud/playit-agent), downloaded from its
 * GitHub release the first time it is needed and checked against the checksums below. It is not part of the installer.
 * No Electron here.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { download } = require('./net');
const { readJson, writeJson } = require('./store');

const API = 'https://api.playit.gg';
const SITE = 'https://playit.gg';
const IPC_VERSION = 3;
/** The agent's release and its files per system: { file, sha256 }. A new version goes in only with its own checksums. */
const AGENT = {
  version: '2.1.1',
  files: {
    'win32-x64': { file: 'playitd-windows-x86_64-signed.exe', sha256: '7b39d362b045b929e93c52a389172bfc0f323c4e0578255854391a9478d0b636' },
    'win32-ia32': { file: 'playitd-windows-x86-signed.exe', sha256: '958bd822893f122de645c238a2e0fffa9917ab276f2df18e443b6ea4d28b206c' },
  },
};
const RELEASES = 'https://github.com/playit-cloud/playit-agent/releases/download';
const AGENT_HOSTS = ['github.com'];

const TUNNEL_AGAIN_MS = 3000; // the agent is connected, its version may reach the site a moment later …
const TUNNEL_TRIES = 20; // … so „AgentVersionTooOld” is an answer only after a minute
const CLAIM_EVERY_MS = 2500;
const CLAIM_FOR_MS = 15 * 60_000; // nobody accepted for this long: the pairing is given up
const TUNNEL_TYPE = 'minecraft-java';
const TUNNEL_NAME = 'Hammer Launcher';
const SECRET = /^[0-9a-f]{16,256}$/i;

/**
 * What went wrong at playit.gg, for the player: { message, help?, detail? } – help: a page of playit.gg that solves it,
 * detail: playit's own words („tunnels/create: validation – missing field …”), shown small so a screenshot tells it all.
 */
class PlayitError extends Error {
  constructor(message, help = null, detail = null) {
    super(message);
    this.name = 'PlayitError';
    this.help = help;
    this.detail = detail;
  }
}
/** playit's answer in one short line – without anything that could be a key. */
const detailOf = (route, kind, what) => {
  const words = typeof what === 'string' ? what : what ? JSON.stringify(what) : '';
  return `${route.replace(/^\/(?:v1\/)?/, '')}: ${kind ?? 'error'}${words ? ` – ${words}` : ''}`.replace(/[0-9a-f]{16,}/gi, '…').replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, 180);
};
const CREATE_ERRORS = {
  RequiresVerifiedAccount: ['playit.gg prosi, żeby najpierw potwierdzić adres e-mail Twojego konta. Zrób to na ich stronie i kliknij „Spróbuj ponownie”.', `${SITE}/account`],
  AccountTunnelLimitReached: ['Na Twoim koncie playit.gg jest już najwięcej tuneli, ile wolno za darmo. Usuń tam niepotrzebny i kliknij „Spróbuj ponownie”.', `${SITE}/account/tunnels`],
  AccountUnassignedTunnelLimitReached: ['Na Twoim koncie playit.gg jest już najwięcej tuneli, ile wolno za darmo. Usuń tam niepotrzebny i kliknij „Spróbuj ponownie”.', `${SITE}/account/tunnels`],
  RequiresPlayitPremium: ['playit.gg nie daje tego adresu za darmo. Sprawdź swoje konto na ich stronie.', `${SITE}/account`],
  RegionRequiresPlayitPremium: ['playit.gg nie daje tego adresu za darmo. Sprawdź swoje konto na ich stronie.', `${SITE}/account`],
  AgentVersionTooOld: ['playit.gg wymaga nowszej wersji swojego programu – zaktualizuj Hammer Launcher.', null],
};
/** What playit.gg says of an agent whose version it has not learned yet. */
const NOT_YET = ['AgentVersionTooOld', 'AgentVersionUnknown'];
/** Refusals of the account itself – the pairing is fine, the player has something to do on their page. */
const AUTH_ERRORS = {
  EmailMustBeVerified: CREATE_ERRORS.RequiresVerifiedAccount,
  GuestAccountNotAllowed: ['playit.gg nie daje adresu kontu gościa. Załóż na ich stronie darmowe konto i kliknij „Spróbuj ponownie”.', `${SITE}/account`],
};
const BROKEN = 'playit.gg odpowiedziało błędem – spróbuj ponownie za chwilę.';
const OFFLINE = 'Nie udało się połączyć z playit.gg – sprawdź internet i spróbuj ponownie.';

const configOf = (port) => ({ fields: [{ name: 'local_ip', value: '127.0.0.1' }, { name: 'local_port', value: String(port) }] });
const portOf = (config) => Number((config?.fields ?? []).find((f) => f?.name === 'local_port')?.value) || null;
/**
 * The request for a new „Minecraft Java” tunnel. playit's API calls the parts `protocol` and `endpoint`; its Rust client
 * of 22 December still has `ports` and `alloc` there but never sends them – with those a real account got no address
 * (25 December). The second form is kept only for the day a „validation” error says the names have changed back.
 */
const createBodies = (agentId, port) => {
  const what = { type: 'tunnel-type', details: TUNNEL_TYPE };
  const where = { type: 'region', details: { region: 'global', port: null } };
  const rest = { name: TUNNEL_NAME, origin: { type: 'agent', data: { agent_id: agentId, config: configOf(port) } }, enabled: true, firewall_id: null };
  return [{ ...rest, protocol: what, endpoint: where }, { ...rest, ports: what, alloc: where }];
};
/** An address as it may be shown and copied: a host name with an optional port. */
const cleanAddress = (text) => (typeof text === 'string' && /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?(?::\d{1,5})?$/i.test(text.trim()) && text.includes('.') ? text.trim().toLowerCase() : null);

function platformKey(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return arch === 'ia32' ? 'win32-ia32' : 'win32-x64'; // (Windows on ARM runs the x64 program)
  return `${platform}-${arch}`;
}

function createPlayit({ dir, fetchFn = (...a) => fetch(...a), spawnFn = spawn, openUrl = async () => {}, onChange = () => {}, version = '', api = API, agent = AGENT, platform, arch, agentPath = null, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref?.()) }) {
  const secretFile = path.join(dir, 'playit.toml');
  const stateFile = path.join(dir, 'playit.json'); // the tunnel's id and address from last time – never the key
  const build = agent.files[platformKey(platform, arch)] ?? null;
  const program = agentPath ?? (build ? path.join(dir, 'playit', `playitd-${agent.version}${(platform ?? process.platform) === 'win32' ? '.exe' : ''}`) : null);

  const remembered = () => readJson(stateFile, {}) ?? {};
  const remember = (patch) => writeJson(stateFile, { ...remembered(), ...patch });
  function secret() {
    try {
      const m = /^\s*secret_key\s*=\s*"([0-9a-fA-F]+)"/m.exec(fs.readFileSync(secretFile, 'utf8'));
      return m && SECRET.test(m[1]) ? m[1] : null;
    } catch {
      return null;
    }
  }

  let claim = null; // { code, url, state: 'waiting' | 'open', until, cancelled }
  let run = null; // the agent that runs now: { child, port, stopping, asked, ready, issue, tunnels } – see settle()
  let phase = 'off'; // 'off' | 'starting' | 'online' | 'error'
  let problem = null; // { message, help, detail }
  let progress = null; // the agent's download: 0–100
  let stats = { players: 0 };

  const view = () => ({
    supported: Boolean(program),
    linked: Boolean(secret()),
    claim: claim ? { url: claim.url, opened: claim.state === 'open' } : null,
    phase,
    address: remembered().address ?? null,
    message: problem?.message ?? null,
    help: problem?.help ?? null,
    detail: problem?.detail ?? null,
    progress,
  });
  let lastView = '';
  function changed() {
    const v = view();
    const key = JSON.stringify(v);
    if (key === lastView) return;
    lastView = key;
    onChange(v);
  }
  function setPhase(next, issue = null) {
    phase = next;
    problem = issue;
    changed();
  }

  /** One call of playit's API → data; { fail } when it said no; throws PlayitError without a connection. */
  async function call(route, body = {}, { auth = true } = {}) {
    let res;
    let json;
    try {
      res = await fetchFn(`${api}${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': `Hammer-Launcher/${version || '0'}`, ...(auth ? { authorization: `Agent-Key ${secret() ?? ''}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429) throw new PlayitError('playit.gg prosi o chwilę przerwy – spróbuj za minutę.');
      json = await res.json();
    } catch (err) {
      throw err instanceof PlayitError ? err : new PlayitError(OFFLINE);
    }
    if (json?.status === 'success') return { data: json.data };
    if (json?.status === 'fail') return { fail: typeof json.data === 'string' ? json.data : (json.data?.error ?? 'Unknown') };
    const kind = json?.data?.type;
    const what = json?.data?.message;
    const detail = detailOf(route, kind, what);
    if (kind === 'auth' && AUTH_ERRORS[what]) throw new PlayitError(...AUTH_ERRORS[what], detail);
    if (kind === 'auth') throw Object.assign(new PlayitError('playit.gg nie rozpoznaje już tego połączenia (ktoś usunął je na ich stronie). Połącz launcher z playit.gg jeszcze raz.', null, detail), { unlinked: ['InvalidAgentKey', 'NoLongerValid', 'AuthRequired', 'AccountDoesNotExist'].includes(what) });
    throw Object.assign(new PlayitError(BROKEN, null, detail), { kind });
  }

  /* ── pairing with the player's account ── */

  /** Opens playit.gg in the browser and waits (in the background) until the player accepts there. → view(). */
  async function link() {
    if (!program) throw new PlayitError('Publiczny adres działa na razie tylko w Windowsie.');
    if (secret()) return view();
    if (claim) {
      await openUrl(claim.url);
      return view();
    }
    const code = crypto.randomBytes(5).toString('hex');
    const mine = { code, url: `${SITE}/claim/${code}`, state: 'waiting', until: now() + CLAIM_FOR_MS, cancelled: false };
    // The page knows the code only after this first call.
    await claimStep(mine);
    claim = mine;
    problem = null;
    changed();
    await openUrl(mine.url);
    waitForClaim(mine).catch(() => null);
    return view();
  }

  /** One look at the pairing → 'waiting' | 'open' | 'accepted' | 'rejected' | 'expired'. */
  async function claimStep(c) {
    const { data, fail } = await call('/claim/setup', { code: c.code, agent_type: 'self-managed', version: `Hammer Launcher ${version}`.trim().slice(0, 60) }, { auth: false });
    if (fail) return 'expired';
    return { WaitingForUserVisit: 'waiting', WaitingForUser: 'open', UserAccepted: 'accepted', UserRejected: 'rejected' }[data] ?? 'waiting';
  }

  async function waitForClaim(c) {
    const end = (issue) => {
      if (claim !== c) return;
      claim = null;
      problem = issue;
      changed();
    };
    while (!c.cancelled && claim === c) {
      if (now() > c.until) return end({ message: 'Minęło 15 minut bez zgody w przeglądarce. Kliknij „Połącz z playit.gg” jeszcze raz.', help: null });
      await sleep(CLAIM_EVERY_MS);
      if (c.cancelled || claim !== c) return undefined;
      let state;
      try {
        state = await claimStep(c);
        if (state === 'accepted') {
          const { data, fail } = await call('/claim/exchange', { code: c.code }, { auth: false });
          if (fail === 'NotAccepted' || fail === 'NotSetup') continue; // a moment later
          if (!SECRET.test(String(data?.secret_key ?? ''))) return end({ message: 'playit.gg nie dokończyło łączenia. Kliknij „Połącz z playit.gg” jeszcze raz.', help: null });
          if (c.cancelled || claim !== c) return undefined;
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(secretFile, `secret_key = "${data.secret_key}"\n`, { mode: 0o600 });
          end(null);
          if (wanted != null) start(wanted).catch(() => null); // the server runs already: its address comes now
          return undefined;
        }
      } catch {
        continue; // no connection for a moment – the next look
      }
      if (state === 'rejected') return end({ message: 'Połączenie zostało odrzucone na stronie playit.gg.', help: null });
      if (state === 'expired') return end({ message: 'Ten link wygasł. Kliknij „Połącz z playit.gg” jeszcze raz.', help: null });
      if (state !== c.state) {
        c.state = state;
        changed();
      }
    }
    return undefined;
  }

  function cancelLink() {
    if (claim) claim.cancelled = true;
    claim = null;
    changed();
    return view();
  }

  /** Forgets the account on this computer (the agent itself can be removed on playit.gg). */
  async function unlink() {
    cancelLink();
    await stop();
    for (const file of [secretFile, stateFile]) fs.rmSync(file, { force: true });
    problem = null;
    changed();
    return view();
  }

  /* ── the tunnel ── */

  /** The „Minecraft Java” tunnel of this agent that leads to `port` – found, pointed at the port or made. → its id. */
  async function ensureTunnel(port) {
    const { data: me } = await call('/v1/agents/rundata');
    if (!me?.agent_id) throw new PlayitError(BROKEN, null, 'agents/rundata: no agent_id');
    const { data: all } = await call('/v1/tunnels/list'); // (the run data is a little behind – the list is not)
    const mine = (all?.tunnels ?? []).filter((x) => x?.tunnel_type === TUNNEL_TYPE && (x.origin?.type !== 'agent' || x.origin?.details?.agent_id === me.agent_id));
    const known = remembered().tunnel;
    const tunnel = mine.find((x) => x.id === known) ?? mine.find((x) => x.origin?.type === 'agent');
    if (tunnel) {
      remember({ tunnel: tunnel.id });
      if (portOf(tunnel.origin?.details?.config_data) !== port) {
        const { fail } = await call('/v1/tunnels/config', { tunnel_id: tunnel.id, new_agent_id: null, new_config: configOf(port) });
        if (NOT_YET.includes(fail)) throw Object.assign(new PlayitError(...CREATE_ERRORS.AgentVersionTooOld, detailOf('tunnels/config', 'fail', fail)), { soon: true });
        if (fail && fail !== 'NothingToUpdate') throw new PlayitError('Nie udało się ustawić portu na playit.gg. Zmień go tam ręcznie albo wróć do portu 25565.', `${SITE}/account/tunnels`);
      }
      return tunnel.id;
    }
    const [body, older] = createBodies(me.agent_id, port);
    const { data: made, fail } = await call('/v1/tunnels/create', body).catch((err) => {
      if (err.kind !== 'validation') throw err;
      return call('/v1/tunnels/create', older).catch(() => Promise.reject(err)); // (the first answer is the one that tells)
    }).catch((err) => {
      // not taken in any shape: the player can make the tunnel on the site, the launcher finds it at the next try
      if (err.kind !== 'validation' && err.kind !== 'path-not-found') throw err;
      throw new PlayitError(`playit.gg nie zrobiło adresu samo. Zrób go na ich stronie: „Create your first tunnel”, typ „Minecraft Java”, port ${port}. Potem kliknij tu „Spróbuj ponownie”.`, `${SITE}/account/tunnels`, err.detail);
    });
    if (fail) {
      const [message, help] = CREATE_ERRORS[fail] ?? [`playit.gg nie dało adresu (${fail}). Zajrzyj na swoje konto na ich stronie.`, `${SITE}/account`];
      throw Object.assign(new PlayitError(message, help, detailOf('tunnels/create', 'fail', fail)), { soon: NOT_YET.includes(fail) });
    }
    remember({ tunnel: made?.id ?? null });
    return made?.id ?? null;
  }

  /* ── the agent ── */

  async function ensureAgent() {
    if (agentPath) return;
    if (fs.existsSync(program)) return;
    progress = 0;
    changed();
    try {
      fs.mkdirSync(path.dirname(program), { recursive: true });
      await download(`${RELEASES}/v${agent.version}/${build.file}`, program, {
        sha256: build.sha256,
        fetchFn,
        hosts: AGENT_HOSTS,
        maxBytes: 120 * 1024 * 1024,
        onProgress: (done, total) => {
          const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
          if (pct === progress) return;
          progress = pct;
          changed();
        },
      });
      if ((platform ?? process.platform) !== 'win32') fs.chmodSync(program, 0o755);
      for (const old of fs.readdirSync(path.dirname(program))) if (old.startsWith('playitd-') && old !== path.basename(program)) fs.rmSync(path.join(path.dirname(program), old), { force: true });
    } finally {
      progress = null;
    }
  }

  let wanted = null; // the port of the server that runs now – null when none does
  let again = null; // the timer of the next try

  /** The server on `port` wants its public address. Never throws: what went wrong is in view(). */
  async function start(port) {
    wanted = port;
    clearTimeout(again);
    if (!program || !secret() || run) return view();
    const mine = (run = { child: null, port, stopping: false, asked: false, ready: false, issue: null, tunnels: [] });
    setPhase('starting');
    try {
      await ensureAgent();
      if (run !== mine) return view();
      launch(mine);
    } catch (err) {
      if (run !== mine) return view();
      run = null;
      setPhase('error', { message: err?.message ?? String(err), help: err?.help ?? null, detail: err?.detail ?? null });
    }
    return view();
  }

  /**
   * The agent is connected (its first „running”): now the tunnel. When playit.gg says no, the agent stays connected – a
   * tunnel the player makes on the site then shows up here by itself.
   */
  async function settle(mine) {
    mine.asked = true;
    for (let tries = 1; run === mine; tries += 1) {
      try {
        await ensureTunnel(mine.port);
        if (run !== mine) return;
        mine.ready = true;
        mine.issue = null;
        show(mine);
        return;
      } catch (err) {
        if (run !== mine) return;
        if (err.unlinked) {
          await stop({ keep: true });
          fs.rmSync(secretFile, { force: true });
          setPhase('error', { message: err.message, help: null, detail: err.detail ?? null });
          return;
        }
        const later = err.soon && tries < TUNNEL_TRIES;
        if (!later) {
          mine.issue = { message: err?.message ?? String(err), help: err?.help ?? null, detail: err?.detail ?? null };
          show(mine);
          if (err.message !== OFFLINE) return;
        }
        await sleep(later ? TUNNEL_AGAIN_MS : 30_000);
      }
    }
  }

  /** The address of this server among the agent's tunnels – or what stands in its way. */
  function show(mine) {
    const known = remembered().tunnel;
    const here = (x) => String(x.destination).endsWith(`:${mine.port}`);
    const tunnel = mine.tunnels.find((x) => x.id === known && (here(x) || mine.ready)) ?? mine.tunnels.find(here);
    const address = cleanAddress(tunnel?.display_address);
    if (tunnel?.is_disabled) return setPhase('error', { message: 'Ten adres jest wyłączony na Twoim koncie playit.gg. Włącz go na ich stronie.', help: `${SITE}/account/tunnels` });
    if (!address) return mine.issue ? setPhase('error', mine.issue) : setPhase('starting'); // the address is still being given out
    if (remembered().address !== address) remember({ address });
    return setPhase('online');
  }

  function launch(mine) {
    const child = spawnFn(program, ['--ipc', 'stdio', '--secret-path', secretFile, '--log-path', path.join(dir, 'playitd.log')], { cwd: dir, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    mine.child = child;
    child.on('error', () => ended(mine, 'Nie udało się uruchomić programu playit.gg – mógł go zablokować antywirus.'));
    child.on('exit', () => ended(mine, 'Program playit.gg się zamknął.'));
    child.stdin?.on('error', () => {});
    let rest = '';
    child.stdout.setEncoding?.('utf8');
    child.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop().slice(-1_000_000);
      for (const line of lines) {
        try {
          hear(mine, JSON.parse(line));
        } catch {
          // not one of its messages
        }
      }
    });
    child.stdin.write(`${JSON.stringify({ ipc_version: IPC_VERSION, request_id: 1, request: { type: 'subscribe' } })}\n`);
  }

  /** One message of the agent: only its lifecycle matters here (waiting, running with its tunnels, an error). */
  function hear(mine, message) {
    if (run !== mine || mine.stopping) return;
    const event = message?.message_kind === 'event' ? message.data?.event : null;
    const life = event?.type === 'lifecycle' ? event.data : message?.data?.response?.type === 'subscribe' ? message.data.response.data?.snapshot?.lifecycle : null;
    if (event?.type === 'stats') stats = { players: Number(event.data?.active_tcp) || 0 };
    if (!life?.state) return;
    if (life.state === 'running') {
      mine.tunnels = Array.isArray(life.data?.tunnels) ? life.data.tunnels : [];
      show(mine);
      if (!mine.asked) settle(mine).catch(() => null);
      return undefined;
    }
    if (life.state === 'waiting_for_secret' || life.state === 'has_invalid_secret') {
      fs.rmSync(secretFile, { force: true });
      stop({ keep: true });
      return setPhase('error', { message: 'playit.gg nie rozpoznaje już tego połączenia. Połącz launcher z playit.gg jeszcze raz.', help: null });
    }
    if (life.state === 'disabled_over_limit') return setPhase('error', { message: 'Na Twoim koncie playit.gg jest już najwięcej komputerów, ile wolno za darmo. Usuń tam stary i poczekaj chwilę – launcher sam spróbuje ponownie.', help: `${SITE}/account/agents` });
    if (life.state === 'error') return setPhase('error', { message: 'playit.gg chwilowo nie odpowiada – program sam próbuje dalej.', help: null });
    return undefined;
  }

  function ended(mine, message) {
    if (run !== mine) return;
    run = null;
    if (mine.stopping || wanted == null) return setPhase('off');
    setPhase('error', { message: `${message} Spróbuję ponownie za chwilę.`, help: null });
    again = setTimeout(() => wanted != null && start(wanted), 15_000);
    again.unref?.();
    return undefined;
  }

  /** Ends the agent and waits for it (a few seconds at most). */
  async function stop({ keep = false } = {}) {
    if (!keep) wanted = null;
    clearTimeout(again);
    const mine = run;
    run = null;
    stats = { players: 0 };
    if (mine?.child) {
      mine.stopping = true;
      const gone = new Promise((resolve) => mine.child.once('exit', resolve));
      try {
        mine.child.stdin.end(); // „Closing stdin stops the daemon”
      } catch {
        // it is gone already
      }
      const t = setTimeout(() => mine.child.kill(), 4000);
      await Promise.race([gone, sleep(6000)]);
      clearTimeout(t);
    }
    if (!keep) setPhase('off');
    return view();
  }

  /** „Spróbuj ponownie”. */
  async function retry() {
    problem = null;
    if (wanted == null) {
      setPhase('off');
      return view();
    }
    const port = wanted;
    await stop({ keep: true });
    return start(port);
  }

  return { view, link, cancelLink, unlink, start, stop, retry, ensureAgent, connections: () => stats.players };
}

module.exports = { createPlayit, AGENT, PlayitError, cleanAddress, createBodies, platformKey, API, SITE };
