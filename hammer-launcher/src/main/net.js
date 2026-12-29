'use strict';

/** Downloads with a size limit, SHA-1 check and an allow-list of hosts (mods may only come from trusted places). */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { move } = require('./fsutil');

const USER_AGENT = 'Hammer-Launcher/1.0 (hammershop.pl)';

/** The launcher's own version (package.json – the same number app.getVersion() answers in the built app). */
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const APP_VERSION = (() => {
  try {
    const { version } = require('../../package.json');
    return VERSION.test(String(version)) ? String(version) : '0.0.0';
  } catch {
    return '0.0.0';
  }
})();
/**
 * What the launcher calls itself towards the HammerShop website: "Hammer-Launcher/2.6.0 (hammershop.pl)".
 * The shop counts launcher starts per version from this header, so its requests carry the real version.
 */
const userAgent = (version = APP_VERSION) => `Hammer-Launcher/${VERSION.test(String(version ?? '')) ? version : APP_VERSION} (hammershop.pl)`;
/** No connection at all (offline, DNS, a dropped line, no answer in time) – as opposed to a server that answers "no". */
function isNetworkError(err) {
  if (err instanceof TypeError || err?.name === 'TimeoutError') return true; // fetch: "fetch failed", or no answer within the limit (inTime)
  const text = `${err?.message ?? ''} ${err?.code ?? ''} ${err?.cause?.code ?? ''} ${err?.cause?.message ?? ''}`;
  return /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR|socket hang up|network/i.test(text);
}

const LIST_MS = 20_000;
/**
 * `fetchFn` for a list or an answer of a few kilobytes, which has to be here within `ms`. By itself fetch waits five minutes
 * for a server that takes the connection and says nothing – and the window (or GRAJ) with it.
 */
const inTime = (fetchFn = (...a) => fetch(...a), ms = LIST_MS) => (url, init = {}) => fetchFn(url, { ...init, signal: AbortSignal.timeout(ms) });

/** Hosts Modrinth allows in modpacks (the .mrpack specification) plus Modrinth's CDN. */
const ALLOWED_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com', 'objects.githubusercontent.com'];

function checkUrl(url, hosts = ALLOWED_HOSTS) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`Nieprawidłowy adres pliku: ${url}`);
  }
  if (u.protocol !== 'https:' || !hosts.includes(u.hostname)) throw new Error(`Plik z niedozwolonego źródła: ${u.hostname}`);
  return u;
}

/** A file name that can't escape its folder. */
function safeName(name) {
  const base = path.basename(String(name ?? ''));
  if (!base || base === '.' || base === '..' || /[\\/:*?"<>|\x00-\x1f]/.test(base)) throw new Error(`Nieprawidłowa nazwa pliku: ${name}`);
  return base;
}

/** A relative path inside `root` (for modpack files) – throws when it would leave the folder. */
function insideDir(root, relative) {
  const target = path.resolve(root, String(relative ?? ''));
  const rel = path.relative(path.resolve(root), target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Ścieżka poza folderem instancji: ${relative}`);
  return target;
}

/**
 * The SHA-1 of a file, read piece by piece: a resource pack of a few gigabytes neither sits in memory as a whole
 * nor trips over the 2 GiB limit of reading a file in one go (which made the whole list of an instance fail).
 */
function sha1File(file) {
  const hash = crypto.createHash('sha1');
  const piece = Buffer.allocUnsafe(1024 * 1024);
  const fd = fs.openSync(file, 'r');
  try {
    for (let n = fs.readSync(fd, piece, 0, piece.length, null); n > 0; n = fs.readSync(fd, piece, 0, piece.length, null)) hash.update(n === piece.length ? piece : piece.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

/** So long nothing at all may come from a server before a download counts as cut off. (Never a limit for the whole file: a slow line takes its time.) */
const STALL_MS = 30_000;
/** A line that breaks off in the middle of a file (weak Wi-Fi, a phone's internet, a train) goes on where it stopped: so many times without a new megabyte. */
const AGAIN = 3;
const PAUSE_MS = 700;
const running = new Map(); // where a file goes → its download: two at once would write into one temp file and trip over each other

/**
 * Downloads `url` to `dest` (temp file + rename). Verifies sha1 / sha256 when given.
 * onProgress(bytes, total) is optional.
 * The same file asked for twice at once – two mods that need the same library – comes once, for both; another file for
 * the same place waits for its turn.
 */
async function download(url, dest, options = {}) {
  checkUrl(url, options.hosts);
  const place = path.resolve(dest);
  for (let now = running.get(place); now; now = running.get(place)) {
    if (now.url === String(url) && now.sha1 === options.sha1 && now.sha256 === options.sha256) {
      if (options.onProgress) now.hear.add(options.onProgress);
      return now.done;
    }
    await now.done.catch(() => null);
  }
  const hear = new Set(options.onProgress ? [options.onProgress] : []);
  const mine = { url: String(url), sha1: options.sha1, sha256: options.sha256, hear };
  mine.done = fetchFile(url, dest, { ...options, onProgress: (bytes, total) => hear.forEach((fn) => fn(bytes, total)) }).finally(() => running.delete(place));
  running.set(place, mine);
  return mine.done;
}

async function fetchFile(url, dest, { sha1, sha256, fetchFn = fetch, maxBytes = 1024 * 1024 * 1024, onProgress, stallMs = STALL_MS, again = AGAIN, pauseMs = PAUSE_MS }) {
  // No connection, or one that drops in the middle of the file: fetch only says "fetch failed" / "terminated".
  const lost = (err) => new Error(`Nie udało się pobrać pliku ${path.basename(dest)} – połączenie z internetem nie działa albo zostało przerwane. Sprawdź internet i spróbuj ponownie.`, { cause: err });
  // A server that takes the connection and says nothing, or a line that died while the computer slept, says so only
  // after five minutes by itself.
  let halt = null;
  const heard = (promise) => {
    const mine = halt;
    let timer;
    const silent = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = Object.assign(new Error('nothing came in time'), { code: 'ETIMEDOUT' });
        mine.abort(err);
        reject(err);
      }, stallMs);
    });
    return Promise.race([promise, silent]).finally(() => clearTimeout(timer));
  };
  /** Asks for the file – from byte `from` on, when a part of it is here already. */
  const ask = async (from) => {
    halt = new AbortController();
    let res;
    try {
      res = await heard(fetchFn(url, { headers: { 'user-agent': USER_AGENT, ...(from ? { range: `bytes=${from}-` } : {}) }, signal: halt.signal }));
    } catch (err) {
      throw lost(err);
    }
    if (!res.ok) throw Object.assign(new Error(`Pobieranie nie powiodło się (HTTP ${res.status}): ${path.basename(dest)}`), { busy: res.status === 429 || res.status >= 500 });
    return res;
  };
  /** The next try: a pause that grows, and the last answer's error when there is none left. */
  const pause = (n) => new Promise((resolve) => setTimeout(resolve, pauseMs * (2 ** (n + 1) - 1))); // 0.7 s, 2 s, 5 s
  let res;
  for (let n = 0; !res; n += 1) {
    try {
      res = await ask(0);
    } catch (err) {
      if (!err.busy || n >= again) throw err; // (no internet at all, or no such file: said at once)
      await pause(n);
    }
  }
  const packed = Boolean(res.headers?.get?.('content-encoding'));
  const total = Number(res.headers?.get?.('content-length')) || 0;
  if (total > maxBytes) throw new Error(`Plik jest za duży: ${path.basename(dest)}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  const hash = crypto.createHash('sha1');
  const strong = sha256 ? crypto.createHash('sha256') : null; // (Paper and playit.gg name their files by SHA-256)
  const out = fs.createWriteStream(tmp);
  // A file that cannot be written (a full disk, an antivirus holding it, a folder in its place) is an error of this
  // download – never an uncaught exception of the launcher, and never a wait for 'drain' that does not come.
  let writeError = null;
  const failed = new Promise((_, reject) => {
    out.once('error', (err) => {
      writeError = err;
      reject(err);
    });
  });
  failed.catch(() => {});
  const diskError = (err) => {
    const code = err?.code;
    const name = path.basename(dest);
    if (code === 'ENOSPC') return new Error(`Na dysku zabrakło miejsca – nie da się zapisać pliku ${name}. Zwolnij trochę miejsca i spróbuj ponownie.`, { cause: err });
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return new Error(`Nie da się zapisać pliku ${name} – używa go inny program (np. antywirus). Spróbuj ponownie za chwilę.`, { cause: err });
    return new Error(`Nie udało się zapisać pliku ${name}: ${err?.message ?? err}`, { cause: err });
  };
  const write = async (chunk) => {
    if (writeError) throw writeError;
    if (!out.write(chunk)) await Promise.race([new Promise((r) => out.once('drain', r)), failed]);
  };
  let bytes = 0;
  try {
    if (res.body?.getReader) {
      let reader = res.body.getReader();
      let tries = 0;
      let skip = 0;
      let best = 0; // the furthest it ever got: a line that brings something new each time may break off as often as it likes
      for (;;) {
        let piece;
        try {
          piece = await heard(reader.read());
          if (piece.done && !packed && (skip || (total && bytes < total))) throw Object.assign(new Error('the end is missing'), { code: 'ECONNRESET' });
        } catch (err) {
          if (packed) throw lost(err); // (its bytes are counted unpacked: nobody could say from where to go on)
          if (total && bytes === total) break; // everything is here, only the goodbye is missing
          if (bytes > best + 1024 * 1024) tries = 0;
          best = Math.max(best, bytes);
          halt.abort();
          for (res = null; !res; tries += 1) {
            if (tries >= again) throw lost(err);
            await pause(tries);
            res = await ask(bytes).catch(() => null);
            // The rest from the very next byte – or, from a server that knows no parts, the whole file once more: what is
            // here already is passed over. Anything else is not this file any more.
            const part = res?.status === 206 ? /^bytes (\d+)-\d+\/(\d+|\*)$/.exec(res.headers?.get?.('content-range') ?? '') : null;
            const same = !res || (res.status === 206 ? Number(part?.[1]) === bytes && (!total || part[2] === '*' || Number(part[2]) === total) : !total || Number(res.headers?.get?.('content-length')) === total);
            if (!same) {
              halt.abort();
              throw lost(err);
            }
            skip = res && res.status !== 206 ? bytes : 0;
          }
          reader = res.body.getReader();
          continue;
        }
        if (piece.done) break;
        let { value } = piece;
        if (skip) {
          const over = Math.min(skip, value.length);
          skip -= over;
          value = value.subarray(over);
          if (!value.length) continue;
        }
        bytes += value.length;
        if (bytes > maxBytes) throw new Error(`Plik jest za duży: ${path.basename(dest)}`);
        hash.update(value);
        strong?.update(value);
        await write(value);
        onProgress?.(bytes, total);
      }
    } else {
      const buf = Buffer.from(
        await heard(res.arrayBuffer()).catch((err) => {
          throw lost(err);
        }),
      );
      bytes = buf.length;
      hash.update(buf);
      strong?.update(buf);
      await write(buf);
      onProgress?.(bytes, total);
    }
    await Promise.race([new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve()))), failed]);
    const got = hash.digest('hex');
    if ((sha1 && got !== sha1.toLowerCase()) || (strong && strong.digest('hex') !== String(sha256).toLowerCase())) throw new Error(`Uszkodzony plik (zła suma kontrolna): ${path.basename(dest)}`);
    // (tried again a few times: an antivirus looks at every new .jar the moment it is written, and Windows refuses
    // the rename meanwhile – one such moment used to fail the whole download, and with it a whole modpack)
    await move(tmp, dest);
    return { path: dest, bytes, sha1: got };
  } catch (err) {
    halt?.abort(); // (a disk that is full: the rest of the file need not come any more)
    out.destroy();
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // (a folder in its place – it stays; the error below says what happened)
    }
    throw err === writeError || (err?.code && writeError === null && ['ENOSPC', 'EPERM', 'EBUSY', 'EACCES', 'EISDIR'].includes(err.code)) ? diskError(err) : err;
  }
}

module.exports = { download, inTime, LIST_MS, STALL_MS, checkUrl, safeName, insideDir, sha1File, isNetworkError, USER_AGENT, APP_VERSION, userAgent, ALLOWED_HOSTS };
