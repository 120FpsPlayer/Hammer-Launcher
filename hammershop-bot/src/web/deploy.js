'use strict';

/**
 * „Wdróż nową wersję bota” – the bot updates itself from GitHub and restarts (Hammer AI, /agent; owner only, always a
 * click and a confirmation).
 *
 *   1. The branch's code (DEPLOY_BRANCH, default claude/zen-volta-dkj3ze, of AGENT_REPO) is downloaded as one .tar.gz at
 *      the exact commit the owner saw: with GITHUB_TOKEN through the API (a private repository needs it – „Contents:
 *      Read-only”), without it straight from codeload.github.com (works only while the repository is public).
 *   2. Only hammershop-bot/ is unpacked – into data/deploy/stage/, never data/, .env or node_modules.
 *   3. Checked before anything changes: the files the bot cannot start without, every .js parses, the JSON files read,
 *      and the new code's own `npm run check` (config + every panel and card + the profile's test) passes – with the
 *      bot's node_modules and a throwaway data folder. A failed check leaves the running bot exactly as it was.
 *   4. Applied: every file that changes is first copied to data/deploy/backup/ (one step back – „Cofnij wdrożenie”),
 *      then the new files are written. When package.json's dependencies changed, `npm install --omit=dev` runs.
 *   5. Restart – only when something the process loaded at its start changed (needsRestart): a deploy of the site's
 *      pages, styles and scripts alone works at once. With PANEL_URL + PANEL_API_KEY (a Pterodactyl / WispByte client
 *      API key) the panel restarts the server; without them the bot ends its process and the panel's crash detection starts it again (if it is off there:
 *      the „Start” button on WispByte).
 *
 * data/deploy.json remembers the commit that runs ({ commit, message, at, by }); a bot uploaded from a ZIP has none.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const vm = require('node:vm');
const { Readable } = require('node:stream');
const { spawn } = require('node:child_process');
const db = require('../lib/db');

let ROOT = path.join(__dirname, '..', '..'); // hammershop-bot/
let DATA = () => db.dataDir;
let fetcher = null; // tests
let exitFn = (code) => process.exit(code);
const get = (url, init = {}) => (fetcher ?? fetch)(url, { ...init, headers: { 'user-agent': 'HammerLauncher-Bot/1.0 (+deploy)', ...(init.headers ?? {}) } });

const REPO = () => String(process.env.AGENT_REPO ?? '120FpsPlayer/Hammer-Launcher').trim();
const BRANCH = () => String(process.env.DEPLOY_BRANCH ?? 'claude/zen-volta-dkj3ze').trim();
const ghToken = () => String(process.env.GITHUB_TOKEN ?? '').trim();
const CHECK_ENV = /^(PATH|Path|HOME|USERPROFILE|TMPDIR|TEMP|TMP|SystemRoot|SYSTEMROOT|windir|ComSpec|PATHEXT|LANG|LC_ALL|TZ|BOT_PROFILE)$/;
const SUBDIR = 'hammershop-bot/';
const MAX_BYTES = 400 * 1024 * 1024; // what may be unpacked in all (the bot is ~40 MB)
const REQUIRED = ['index.js', 'package.json', 'src/env.js', 'src/web/server.js', 'src/web/deploy.js'];
const SKIP = (rel) => rel === '.env' || rel.startsWith('data/') || rel.startsWith('node_modules/') || rel.startsWith('.git/') || rel === 'data';
const SHA = /^[0-9a-f]{40}$/;
/**
 * Files the running process never keeps in memory: the site's pages, styles, scripts and pictures (web/public, and the
 * page sources in web/pages – read from disk on every request) and tests and docs. A deploy that changes only those
 * works at once – no restart. Anything else (src/, index.js, package.json, config…) is loaded at the start: restart.
 */
const LIVE = (rel) => /^(web\/public|web\/pages|test|docs)\//.test(rel) || /\.md$/i.test(rel);
const needsRestart = (files) => files.some((rel) => !LIVE(rel));

const problem = (status, message) => Object.assign(new Error(message), { status });
const file = (...p) => path.join(DATA(), 'deploy', ...p);
const stateFile = () => path.join(DATA(), 'deploy.json');

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** The commit that runs now: { commit, message, at, by } – null for a bot uploaded from a ZIP. */
const current = () => {
  const s = readJson(stateFile());
  return s && SHA.test(String(s.commit)) ? s : null;
};

/** How the bot restarts: 'panel' (WispByte's API) or 'exit' (the panel starts it again). */
function panel() {
  const url = String(process.env.PANEL_URL ?? '').trim().replace(/\/+$/, '');
  const key = String(process.env.PANEL_API_KEY ?? '').trim();
  const server = String(process.env.PANEL_SERVER_ID || process.env.P_SERVER_UUID || '').trim();
  return /^https:\/\/[\w.-]+(:\d+)?$/.test(url) && key && /^[0-9a-f-]{8,36}$/i.test(server) ? { url, key, server } : null;
}
const restartMethod = () => (panel() ? 'panel' : 'exit');

/* ── what GitHub has ── */
let cache = null; // { at, value }
async function commits() {
  const repo = REPO();
  const branch = BRANCH();
  if (!/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(repo) || !/^[\w./-]{1,120}$/.test(branch)) throw problem(500, 'Ustawienia AGENT_REPO / DEPLOY_BRANCH w .env są niepoprawne.');
  const auth = ghToken();
  const res = await get(`https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&path=hammershop-bot&per_page=30`, { headers: { accept: 'application/vnd.github+json', ...(auth && { authorization: `Bearer ${auth}` }) }, signal: AbortSignal.timeout(10_000) });
  if (res.status === 404 || res.status === 401 || res.status === 403) throw problem(502, auth
    ? `GitHub odrzucił GITHUB_TOKEN (HTTP ${res.status}) – token musi mieć odczyt „Contents” repozytorium ${repo} i nie może być wygasły.`
    : `GitHub nie pokazał repozytorium ${repo} (HTTP ${res.status}). Prywatne repozytorium wymaga GITHUB_TOKEN w .env bota (odczyt „Contents” i „Actions”).`);
  if (!res.ok) throw problem(502, `GitHub nie odpowiedział (HTTP ${res.status}) – spróbuj za chwilę.`);
  const list = await res.json();
  return (Array.isArray(list) ? list : [])
    .filter((c) => SHA.test(String(c?.sha)))
    .map((c) => ({ sha: c.sha, short: c.sha.slice(0, 7), message: String(c.commit?.message ?? '').split('\n')[0].slice(0, 160), at: Date.parse(c.commit?.committer?.date ?? c.commit?.author?.date ?? '') || null }));
}

/**
 * → { repo, branch, current, latest, pending: [commits newer than the running one], more, unknown, upToDate, restart }.
 * pending is what a deploy would bring (unknown: the running commit is not known – a ZIP upload – so the newest ones).
 */
async function status({ force = false, now = Date.now() } = {}) {
  if (!force && cache && now - cache.at < 90_000) return cache.value;
  const list = await commits();
  const cur = current();
  const at = cur ? list.findIndex((c) => c.sha === cur.commit) : -1;
  const pending = cur ? (at >= 0 ? list.slice(0, at) : list) : list.slice(0, 5);
  const value = {
    repo: REPO(),
    branch: BRANCH(),
    current: cur ? { commit: cur.commit, short: cur.commit.slice(0, 7), message: cur.message ?? '', at: cur.at ?? null } : null,
    latest: list[0] ?? null,
    pending: pending.slice(0, 10),
    more: cur && at < 0 && list.length >= 30, // more than GitHub listed
    unknown: !cur,
    upToDate: Boolean(cur && list[0] && list[0].sha === cur.commit),
    restart: restartMethod(),
  };
  cache = { at: now, value };
  return value;
}

/* ── the .tar.gz ── */
const cstr = (buf, start, len) => {
  const part = buf.subarray(start, start + len);
  const end = part.indexOf(0);
  return part.subarray(0, end < 0 ? part.length : end).toString('utf8');
};
const octal = (buf, start, len) => parseInt(cstr(buf, start, len).trim() || '0', 8) || 0;
function paxPath(data) {
  // records: "<length> <key>=<value>\n"
  let at = 0;
  let found = null;
  while (at < data.length) {
    const space = data.indexOf(0x20, at);
    if (space < 0) break;
    const len = parseInt(data.subarray(at, space).toString('utf8'), 10);
    if (!(len > 0)) break;
    const rec = data.subarray(space + 1, at + len - 1).toString('utf8');
    const eq = rec.indexOf('=');
    if (eq > 0 && rec.slice(0, eq) === 'path') found = rec.slice(eq + 1);
    at += len;
  }
  return found;
}

/**
 * Reads a tar stream; onFile(name, size) → { write(buf), end() } to keep a regular file, or null to skip it.
 * (ustar names with their prefix, pax „path” records and GNU long names – what GitHub's archives use.)
 */
async function untar(readable, onFile) {
  let buf = Buffer.alloc(0);
  let st = { mode: 'header' };
  let pax = null;
  let longName = null;
  const finish = () => {
    if (st.mode === 'meta') {
      const data = Buffer.concat(st.chunks).subarray(0, st.size);
      if (st.type === 'x') pax = paxPath(data);
      else if (st.type === 'L') longName = cstr(data, 0, data.length);
    } else st.sink?.end();
    st = { mode: 'header' };
  };
  for await (const chunk of readable) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (st.mode === 'header') {
        if (buf.length < 512) break;
        const h = buf.subarray(0, 512);
        buf = buf.subarray(512);
        if (h.every((b) => b === 0)) continue; // the two empty blocks at the end
        const size = octal(h, 124, 12);
        const type = h[156] ? String.fromCharCode(h[156]) : '0';
        let name = cstr(h, 0, 100);
        if (cstr(h, 257, 6).startsWith('ustar')) {
          const prefix = cstr(h, 345, 155);
          if (prefix) name = `${prefix}/${name}`;
        }
        const left = Math.ceil(size / 512) * 512;
        if (type === 'x' || type === 'g' || type === 'L') st = { mode: 'meta', type, size, left, chunks: [] };
        else {
          if (pax) name = pax;
          if (longName) name = longName;
          pax = null;
          longName = null;
          st = { mode: 'data', type, size, left, written: 0, sink: type === '0' || type === '7' ? onFile(name, size) : null };
        }
        if (left === 0) finish();
        continue;
      }
      if (!buf.length) break;
      const n = Math.min(buf.length, st.left);
      const piece = buf.subarray(0, n);
      buf = buf.subarray(n);
      st.left -= n;
      if (st.mode === 'meta') st.chunks.push(piece);
      else {
        const useful = Math.max(0, Math.min(piece.length, st.size - st.written));
        if (useful && st.sink) st.sink.write(piece.subarray(0, useful));
        st.written += piece.length;
      }
      if (st.left === 0) finish();
    }
  }
}

/** Unpacks hammershop-bot/ of the archive into `dir` → { files: [rel], bytes }. */
async function unpack(body, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  let bytes = 0;
  const stream = Readable.fromWeb(body).pipe(zlib.createGunzip());
  await untar(stream, (name, size) => {
    const slash = name.indexOf('/');
    const inner = slash < 0 ? '' : name.slice(slash + 1); // „Hammer-Launcher-<sha>/hammershop-bot/…”
    if (!inner.startsWith(SUBDIR)) return null;
    const rel = inner.slice(SUBDIR.length);
    if (!rel || SKIP(rel)) return null;
    const norm = path.posix.normalize(rel);
    if (norm.startsWith('../') || path.posix.isAbsolute(norm) || norm.includes('\0')) return null;
    bytes += size;
    if (bytes > MAX_BYTES) throw problem(500, 'Archiwum z GitHuba jest podejrzanie duże – wdrożenie przerwane.');
    const target = path.join(dir, norm);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const fd = fs.openSync(target, 'w');
    files.push(norm);
    return { write: (b) => fs.writeSync(fd, b), end: () => fs.closeSync(fd) };
  });
  return { files, bytes };
}

/* ── the checks ── */
function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'data') continue;
      walk(p, base, out);
    } else if (entry.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

/** The new code before it touches the running bot → [problems] (empty: fine). */
function verify(dir) {
  const issues = [];
  for (const need of REQUIRED) if (!fs.existsSync(path.join(dir, need))) issues.push(`brak pliku ${need}`);
  for (const rel of walk(dir)) {
    const p = path.join(dir, rel);
    if (/\.json$/.test(rel) && !rel.startsWith('test/fixtures/')) {
      try {
        JSON.parse(fs.readFileSync(p, 'utf8'));
      } catch (err) {
        issues.push(`${rel}: zły JSON (${err.message.slice(0, 80)})`);
      }
    }
    if (/\.js$/.test(rel)) {
      try {
        const src = fs.readFileSync(p, 'utf8').replace(/^#!.*/, '');
        // CommonJS for the bot, a plain script for the website's browser files – both have to parse
        new vm.Script(rel.startsWith('web/') ? src : `(function (exports, require, module, __filename, __dirname) {${src}\n})`, { filename: rel });
      } catch (err) {
        issues.push(`${rel}: ${String(err.message).slice(0, 120)}`);
      }
    }
    if (issues.length >= 8) break;
  }
  return issues;
}

/** Runs a command → { code, out } (the last lines of its output). */
function run(cmd, args, { cwd, env, timeout }) {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = (d) => {
      out = (out + d).slice(-6000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      keep(`\n(przerwane po ${Math.round(timeout / 1000)} s)`);
    }, timeout);
    const end = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out: out.trim() });
    };
    child.on('error', (err) => {
      keep(`\n${err.message}`);
      end(-1);
    });
    child.on('close', (code) => end(code));
  });
}

/** The new code's own `npm run check`, with the bot's node_modules and a throwaway data folder. */
async function smoke(dir) {
  if (!fs.existsSync(path.join(dir, 'scripts', 'check.js'))) return { ok: true, out: '' };
  const modules = path.join(ROOT, 'node_modules');
  if (fs.existsSync(modules) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(modules, path.join(dir, 'node_modules'), 'junction');
  const scratch = file('check-data');
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.mkdirSync(scratch, { recursive: true });
  // Only what node needs and the profile to check – never the bot's .env (tokens, GUILD_ID…): the check renders
  // config.json against its own test server.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => CHECK_ENV.test(k)));
  const r = await run(process.execPath, ['scripts/check.js'], { cwd: dir, env: { ...env, HS_DATA_DIR: scratch, HS_NO_DOTENV: '1' }, timeout: 180_000 });
  fs.rmSync(scratch, { recursive: true, force: true });
  return { ok: r.code === 0, out: r.out };
}

const deps = (pkg) => JSON.stringify({ d: pkg?.dependencies ?? {}, o: pkg?.optionalDependencies ?? {} });
const same = (a, b) => {
  try {
    const sa = fs.statSync(a);
    const sb = fs.statSync(b);
    return sa.size === sb.size && fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
};

/**
 * One file takes another's place in a single step: moved, not written over – a full disk (or a stop in the middle) never
 * leaves a live file cut off. Another file system (data/ mounted apart) → copied beside it first, then moved.
 */
function swap(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    const beside = `${to}.new`;
    try {
      fs.copyFileSync(from, beside);
      fs.renameSync(beside, to);
    } catch (failed) {
      fs.rmSync(beside, { force: true });
      throw failed;
    }
  }
}

const SPARE_BYTES = 20 * 1024 * 1024; // left free beside the backup: the data files are written while the new code goes in
/** Bytes free where the backup goes – Infinity when the system does not say. */
function freeBytes(dir) {
  try {
    const s = fs.statfsSync(dir);
    return s.blocks > 0 ? s.bavail * s.bsize : Infinity; // (some container file systems answer with zeros)
  } catch {
    return Infinity;
  }
}
const mb = (bytes) => `${Math.ceil(bytes / 1024 / 1024)} MB`;

let busy = false;

/**
 * Downloads, checks and applies the commit `sha` (the one status() showed) → { commit, message, changed, added,
 * installed, warn }. The running bot is untouched unless every check passed; when a file cannot be put in place, those
 * put before it are taken back – never half a version. Restart is separate: restart().
 */
async function deploy({ sha, by = null, now = Date.now(), onStep = () => {} } = {}) {
  if (busy) throw problem(409, 'Wdrożenie już trwa – poczekaj na jego koniec.');
  if (!SHA.test(String(sha))) throw problem(400, 'Nie wiem, którą wersję wdrożyć – odśwież stan i spróbuj jeszcze raz.');
  busy = true;
  try {
    const list = await commits();
    const commit = list.find((c) => c.sha === sha);
    if (!commit) throw problem(409, 'Tej wersji nie ma już na gałęzi – odśwież stan.');

    onStep('Pobieram kod z GitHuba…');
    // A private repository: the API answers with a redirect to a short-lived codeload link (the token stays here).
    const auth = ghToken();
    const res = auth
      ? await get(`https://api.github.com/repos/${REPO()}/tarball/${sha}`, { headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${auth}` }, redirect: 'follow', signal: AbortSignal.timeout(180_000) })
      : await get(`https://codeload.github.com/${REPO()}/tar.gz/${sha}`, { signal: AbortSignal.timeout(180_000) });
    if (!res.ok || !res.body) throw problem(502, `Nie udało się pobrać kodu z GitHuba (HTTP ${res.status}).`);
    const stage = file('stage');
    const { files } = await unpack(res.body, stage);
    if (!files.length) throw problem(502, 'W archiwum z GitHuba nie ma folderu hammershop-bot – nic nie zmieniono.');

    onStep('Sprawdzam nową wersję…');
    const issues = verify(stage);
    if (issues.length) throw problem(422, `Nowa wersja nie przeszła sprawdzenia – bot działa dalej jak był. ${issues.slice(0, 5).join('; ')}`);
    const check = await smoke(stage);
    if (!check.ok) throw problem(422, `„npm run check” nowej wersji się nie udał – bot działa dalej jak był.\n${check.out.split('\n').slice(-12).join('\n')}`);

    onStep('Podmieniam pliki…');
    const backup = file('backup');
    fs.rmSync(backup, { recursive: true, force: true });
    fs.mkdirSync(backup, { recursive: true });
    const oldPkg = readJson(path.join(ROOT, 'package.json'));
    const changed = [];
    const added = [];
    let need = SPARE_BYTES;
    for (const rel of files) {
      const live = path.join(ROOT, rel);
      if (!fs.existsSync(live)) added.push(rel);
      else if (!same(live, path.join(stage, rel))) {
        changed.push(rel);
        need += fs.statSync(live).size;
      }
    }
    const free = freeBytes(backup);
    if (free < need) {
      fs.rmSync(stage, { recursive: true, force: true });
      throw problem(409, `Na dysku serwera jest za mało miejsca (wolne ${mb(free)}, potrzeba ${mb(need)}) – nic nie zmieniono, bot działa dalej jak był. Usuń stare instalatory w /admin → Wersje i spróbuj ponownie.`);
    }
    for (const rel of changed) {
      fs.mkdirSync(path.dirname(path.join(backup, rel)), { recursive: true });
      fs.copyFileSync(path.join(ROOT, rel), path.join(backup, rel));
    }
    const before = current();
    fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify({ from: before?.commit ?? null, fromMessage: before?.message ?? null, to: sha, at: now, changed, added }, null, 2));
    const placed = [];
    try {
      for (const rel of [...changed, ...added]) {
        swap(path.join(stage, rel), path.join(ROOT, rel));
        placed.push(rel);
      }
    } catch (err) {
      // Half a version would not start after the next restart: what was put in goes out again.
      const isNew = new Set(added);
      const stuck = [];
      for (const rel of placed.reverse()) {
        try {
          if (isNew.has(rel)) fs.rmSync(path.join(ROOT, rel), { force: true });
          else swap(path.join(backup, rel), path.join(ROOT, rel));
        } catch {
          stuck.push(rel);
        }
      }
      fs.rmSync(stage, { recursive: true, force: true });
      if (!stuck.length) fs.rmSync(backup, { recursive: true, force: true }); // nothing was deployed, so there is nothing to „Cofnij”
      const why = err.code === 'ENOSPC' ? 'na dysku serwera zabrakło miejsca' : err.message;
      throw problem(500, stuck.length
        ? `Nie udało się podmienić plików (${why}), a ${stuck.length} z nich nie dało się przywrócić – NIE restartuj bota, kliknij „Cofnij wdrożenie” albo wdróż jeszcze raz. Pliki: ${stuck.slice(0, 5).join(', ')}`
        : `Nie udało się podmienić plików (${why}) – przywróciłem poprzednie, bot działa dalej jak był.`);
    }

    let installed = false;
    let warn = null;
    if (deps(oldPkg) !== deps(readJson(path.join(ROOT, 'package.json')))) {
      onStep('Instaluję nowe zależności (npm)…');
      const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const r = await run(npm, ['install', '--omit=dev', '--no-audit', '--no-fund'], { cwd: ROOT, env: process.env, timeout: 300_000 });
      installed = r.code === 0;
      if (!installed) warn = `npm install się nie udał – panel WispByte zwykle instaluje zależności przy starcie. ${r.out.split('\n').slice(-3).join(' ')}`;
    }
    fs.rmSync(stage, { recursive: true, force: true });
    fs.writeFileSync(stateFile(), JSON.stringify({ commit: sha, message: commit.message, at: now, by }, null, 2));
    cache = null;
    return { commit: sha, short: sha.slice(0, 7), message: commit.message, changed: changed.length, added: added.length, installed, warn, needsRestart: installed || needsRestart([...changed, ...added]) };
  } finally {
    busy = false;
  }
}

/** „Cofnij wdrożenie”: the files from before the last deploy come back → { commit (the one restored, or null) }. */
function rollback({ by = null, now = Date.now() } = {}) {
  if (busy) throw problem(409, 'Wdrożenie trwa – poczekaj na jego koniec.');
  const backup = file('backup');
  const manifest = readJson(path.join(backup, 'manifest.json'));
  if (!manifest) throw problem(404, 'Nie ma czego cofać – nie było jeszcze wdrożenia z tej strony.');
  for (const rel of manifest.changed ?? []) {
    const saved = path.join(backup, rel);
    if (fs.existsSync(saved)) fs.copyFileSync(saved, path.join(ROOT, rel));
  }
  for (const rel of manifest.added ?? []) fs.rmSync(path.join(ROOT, rel), { force: true });
  if (manifest.from) fs.writeFileSync(stateFile(), JSON.stringify({ commit: manifest.from, message: manifest.fromMessage ?? '', at: now, by, rolledBack: manifest.to }, null, 2));
  else fs.rmSync(stateFile(), { force: true });
  fs.rmSync(backup, { recursive: true, force: true });
  cache = null;
  return { commit: manifest.from ?? null, undone: manifest.to, needsRestart: needsRestart([...(manifest.changed ?? []), ...(manifest.added ?? [])]) };
}
const canRollback = () => fs.existsSync(path.join(file('backup'), 'manifest.json'));

/**
 * Restart → { method: 'panel' | 'exit' }. 'panel': WispByte's API restarts the server (answered right away); 'exit':
 * the process ends in a moment (after the answer has gone) and the panel starts it again.
 */
async function restart() {
  const p = panel();
  if (p) {
    const res = await get(`${p.url}/api/client/servers/${encodeURIComponent(p.server)}/power`, {
      method: 'POST',
      headers: { authorization: `Bearer ${p.key}`, accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ signal: 'restart' }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { method: 'panel' };
    throw problem(502, `Panel WispByte odrzucił restart (HTTP ${res.status}) – sprawdź PANEL_API_KEY i PANEL_URL w .env albo kliknij „Restart” w panelu.`);
  }
  exitSoon();
  return { method: 'exit' };
}

/** The fallback when the panel's restart fails: the process ends (the panel's crash detection starts it again). */
function exitSoon(ms = 1500) {
  setTimeout(() => exitFn(0), ms).unref?.();
}

function _setup({ root, data, fetch: f, exit } = {}) {
  if (root) ROOT = root;
  if (data) DATA = () => data;
  if (f !== undefined) fetcher = f;
  if (exit) exitFn = exit;
  cache = null;
  busy = false;
}

module.exports = { status, deploy, rollback, canRollback, restart, restartMethod, exitSoon, current, untar, verify, needsRestart, _setup };
