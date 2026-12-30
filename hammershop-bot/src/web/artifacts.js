'use strict';

/**
 * „Pobierz instalator z GitHuba” – Hammer AI fetches the newest Windows installer that GitHub Actions built
 * (artifact „Hammer-Launcher-Windows” of DEPLOY_BRANCH) straight onto the server, next to the files uploaded in
 * Panel admina → Launcher → Wersje launchera. Publishing stays a separate click (the release card).
 *
 * GitHub gives artifacts only with a token, even for a public repository: GITHUB_TOKEN in .env – a fine-grained token
 * with read-only access to this one repository's „Contents” and „Actions” (Contents: the bot's own deploy, src/web/deploy.js). Without it the installer is uploaded in the panel as before.
 *
 * The artifact is a .zip: it is saved to data/deploy/, and only Hammer-Launcher-Setup-x.y.z.exe, its .blockmap and its
 * .sig (the owner's signature, when the repository has the secret UPDATE_SIGNING_KEY) are taken out of it (the central
 * directory is read, each entry inflated on its own – no dependency). Publishing reads the signature from that .sig.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const db = require('../lib/db');
const releases = require('./releases');

let DATA = () => db.dataDir;
let fetcher = null; // tests
const REPO = () => String(process.env.AGENT_REPO ?? '120FpsPlayer/Hammer-Launcher').trim();
const BRANCH = () => String(process.env.DEPLOY_BRANCH ?? 'claude/zen-volta-dkj3ze').trim();
const NAME = 'Hammer-Launcher-Windows';
const WANTED = /(^|\/)(Hammer-Launcher-Setup-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\.exe(?:\.blockmap|\.sig)?)$/;
const MAX_ZIP = 900 * 1024 * 1024;

const problem = (status, message) => Object.assign(new Error(message), { status });
const token = () => String(process.env.GITHUB_TOKEN ?? '').trim();
const ready = () => Boolean(token());
const gh = (url, init = {}) =>
  (fetcher ?? fetch)(url, { ...init, headers: { 'user-agent': 'HammerLauncher-Bot/1.0 (+installer)', accept: 'application/vnd.github+json', authorization: `Bearer ${token()}`, 'x-github-api-version': '2022-11-28', ...(init.headers ?? {}) } });

/** The newest installer GitHub built for the branch → { id, size, at, sha, run } | null. */
async function latest() {
  if (!ready()) throw problem(409, 'Do pobierania z GitHuba potrzebny jest GITHUB_TOKEN w .env bota (token tylko do odczytu „Contents” i „Actions” tego repozytorium). Bez niego wgraj instalator w Panelu admina → Wersje launchera.');
  const res = await gh(`https://api.github.com/repos/${REPO()}/actions/artifacts?name=${NAME}&per_page=30`, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 401 || res.status === 403) throw problem(502, `GitHub odrzucił GITHUB_TOKEN (HTTP ${res.status}) – sprawdź, czy token ma odczyt „Contents” i „Actions” repozytorium ${REPO()} i czy nie wygasł.`);
  if (!res.ok) throw problem(502, `GitHub nie odpowiedział (HTTP ${res.status}).`);
  const body = await res.json();
  const list = (Array.isArray(body?.artifacts) ? body.artifacts : []).filter((a) => !a.expired && a.workflow_run?.head_branch === BRANCH());
  list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const a = list[0];
  return a ? { id: Number(a.id), size: Number(a.size_in_bytes) || null, at: Date.parse(a.created_at) || null, sha: String(a.workflow_run?.head_sha ?? '').slice(0, 7), run: Number(a.workflow_run?.id) || null } : null;
}

/* ── the .zip ── */
function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  const n = fs.readSync(fd, buf, 0, length, position);
  return buf.subarray(0, n);
}

/** The entries of a .zip file → [{ name, method, compressed, size, offset }] (ZIP64 included). */
function entries(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    const tailLen = Math.min(total, 66_000);
    const tail = readAt(fd, total - tailLen, tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw problem(502, 'Plik z GitHuba nie jest archiwum ZIP.');
    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) {
      const loc = eocd - 20; // the ZIP64 end-of-central-directory locator sits right before
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) throw problem(502, 'Nieobsługiwany format ZIP.');
      const z64 = readAt(fd, Number(tail.readBigUInt64LE(loc + 8)), 56);
      if (z64.readUInt32LE(0) !== 0x06064b50) throw problem(502, 'Uszkodzone archiwum ZIP.');
      count = Number(z64.readBigUInt64LE(32));
      cdSize = Number(z64.readBigUInt64LE(40));
      cdOffset = Number(z64.readBigUInt64LE(48));
    }
    const cd = readAt(fd, cdOffset, cdSize);
    const out = [];
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i += 1) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw problem(502, 'Uszkodzone archiwum ZIP.');
      const method = cd.readUInt16LE(p + 10);
      let compressed = cd.readUInt32LE(p + 20);
      let size = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8');
      const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
      for (let e = 0; e + 4 <= extra.length; ) {
        const id = extra.readUInt16LE(e);
        const len = extra.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let q = e + 4;
          if (size === 0xffffffff) (size = Number(extra.readBigUInt64LE(q))), (q += 8);
          if (compressed === 0xffffffff) (compressed = Number(extra.readBigUInt64LE(q))), (q += 8);
          if (offset === 0xffffffff) offset = Number(extra.readBigUInt64LE(q));
        }
        e += 4 + len;
      }
      out.push({ name, method, compressed, size, offset });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  } finally {
    fs.closeSync(fd);
  }
}

/** One entry of the .zip → `target` (stored or deflated), checked against its size. */
async function extract(file, e, target) {
  const fd = fs.openSync(file, 'r');
  let start;
  try {
    const local = readAt(fd, e.offset, 30);
    if (local.readUInt32LE(0) !== 0x04034b50) throw problem(502, 'Uszkodzone archiwum ZIP.');
    start = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  } finally {
    fs.closeSync(fd);
  }
  if (e.method !== 0 && e.method !== 8) throw problem(502, `Nieobsługiwana kompresja w archiwum (${e.method}).`);
  const tmp = `${target}.part`;
  const source = fs.createReadStream(file, { start, end: start + e.compressed - 1 });
  await (e.method === 8 ? pipeline(source, zlib.createInflateRaw(), fs.createWriteStream(tmp)) : pipeline(source, fs.createWriteStream(tmp)));
  if (fs.statSync(tmp).size !== e.size) {
    fs.rmSync(tmp, { force: true });
    throw problem(502, `${e.name}: rozmiar się nie zgadza – archiwum jest uszkodzone.`);
  }
  fs.renameSync(tmp, target);
}

/**
 * Downloads artifact `id` and puts the installer (+ .blockmap, .sig) into data/releases/ → { files: [names], version }.
 * onStep(text) tells the page how far it is.
 */
async function fetchInstaller({ id, onStep = () => {} } = {}) {
  if (!ready()) throw problem(409, 'Brak GITHUB_TOKEN w .env bota.');
  if (!Number.isInteger(id) || id <= 0) throw problem(400, 'Nie wiem, który instalator pobrać.');
  onStep('Pobieram instalator z GitHuba…');
  const res = await gh(`https://api.github.com/repos/${REPO()}/actions/artifacts/${id}/zip`, { redirect: 'follow', signal: AbortSignal.timeout(600_000) });
  if (res.status === 410) throw problem(410, 'Ten instalator już wygasł na GitHubie – zbuduj nowy (push na gałąź) albo wgraj plik w panelu.');
  if (!res.ok || !res.body) throw problem(502, `GitHub nie dał pliku (HTTP ${res.status}).`);
  const dir = path.join(DATA(), 'deploy');
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, `artifact-${id}.zip`);
  let got = 0;
  try {
    await pipeline(
      Readable.fromWeb(res.body),
      async function* (source) {
        for await (const chunk of source) {
          got += chunk.length;
          if (got > MAX_ZIP) throw problem(502, 'Plik z GitHuba jest za duży.');
          yield chunk;
        }
      },
      fs.createWriteStream(zip),
    );
    onStep('Wypakowuję instalator…');
    const wanted = entries(zip).filter((e) => WANTED.test(e.name));
    const exe = wanted.find((e) => /\.exe$/.test(e.name));
    if (!exe) throw problem(502, 'W paczce z GitHuba nie ma pliku Hammer-Launcher-Setup-x.y.z.exe.');
    fs.mkdirSync(releases.DIR(), { recursive: true });
    // the signature of an earlier build of the same name would not fit this one
    fs.rmSync(releases.fileOf(`${WANTED.exec(exe.name)[2]}.sig`), { force: true });
    const files = [];
    for (const e of wanted) {
      const name = WANTED.exec(e.name)[2];
      await extract(zip, e, releases.fileOf(name));
      files.push(name);
    }
    const version = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.exe$/.exec(WANTED.exec(exe.name)[2])?.[1] ?? null;
    return { files, version, bytes: got };
  } finally {
    fs.rmSync(zip, { force: true });
  }
}

function _setup({ data, fetch: f } = {}) {
  if (data) DATA = () => data;
  if (f !== undefined) fetcher = f;
}

module.exports = { ready, latest, fetchInstaller, entries, extract, _setup, NAME };
