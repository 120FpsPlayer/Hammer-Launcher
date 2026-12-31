'use strict';

/**
 * „Montaż” of a clip – the part that touches the disk (the work itself is the page's: views/clipeditor.js, js/clipexport.js). The page
 * gets a clip by pieces and hands the finished film over by pieces, so neither side ever holds a whole film twice:
 *
 *   open(file) → { file, name, size, project }      read(file, offset, length) → bytes
 *   save(file, project | null)                      what was done to a clip, kept in the launcher's folder: one goes on another day
 *   music({ loop } | { path }) → { bytes, name }    our own loops, or a sound file the player picked
 *   start(file) → { token, name }, write(token, bytes), done(token) → { file, url, size }, cancel(token)
 *
 * The finished film lies beside the clip as „… (montaż).mp4” – never over the clip or an older montage – and only once it is whole
 * („.part” until then). Nothing leaves the computer.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { clipPath } = require('./clips');

const LOOPS = ['kuznia', 'neon', 'luz'];
const MUSIC = ['.mp3', '.ogg', '.oga', '.opus', '.wav', '.m4a', '.aac', '.flac'];
const MAX_READ = 16 * 1024 * 1024;
const MAX_MUSIC = 80 * 1024 * 1024;
const MAX_PROJECT = 64 * 1024;
const LEFTOVER = / \(montaż( \d+)?\)\.mp4\.part$/;

/** „Hammer 2026-12-30 18.04.12 (montaż 2)”: the first free name beside the clip; a montage of a montage does not collect brackets. */
function montageName(dir, clip) {
  const base = clip.replace(/\.mp4$/i, '').replace(/ \(montaż( \d+)?\)$/, '');
  for (let n = 1; ; n += 1) {
    const name = `${base} (montaż${n > 1 ? ` ${n}` : ''}).mp4`;
    if (!fs.existsSync(path.join(dir, name)) && !fs.existsSync(path.join(dir, `${name}.part`))) return name;
  }
}

/** folder(): the clips; dir: where the projects are kept; loops: the folder of our own music. */
function createClipEdit({ folder, dir, loops = path.join(__dirname, '..', 'renderer', 'assets', 'audio', 'clips'), pickFile = null, now = Date.now }) {
  const works = new Map(); // token → { name, part, handle, size, busy }
  let swept = false;

  const projectFile = (file) => path.join(dir, `${crypto.createHash('sha1').update(file).digest('hex')}.json`);
  const inside = (file) => clipPath(folder(), file);

  function project(file, size) {
    try {
      const kept = JSON.parse(fs.readFileSync(projectFile(file), 'utf8'));
      return kept.file === file && kept.size === size && kept.project && typeof kept.project === 'object' ? kept.project : null; // (another film under the same name: not this one's)
    } catch {
      return null;
    }
  }

  /** What a launcher that was closed in the middle of the work left behind. */
  function sweep() {
    if (swept) return;
    swept = true;
    try {
      for (const f of fs.readdirSync(folder())) {
        const full = path.join(folder(), f);
        if (LEFTOVER.test(f) && now() - fs.statSync(full).mtimeMs > 3_600_000) fs.rmSync(full, { force: true });
      }
    } catch {
      // the next time
    }
  }

  const work = (token) => {
    const w = works.get(String(token));
    if (!w) throw new Error('Ten zapis filmu już się skończył.');
    return w;
  };
  async function cancel(token) {
    const w = works.get(String(token));
    if (!w) return false;
    works.delete(String(token));
    await w.last.catch(() => null);
    await w.handle.close().catch(() => null);
    await fs.promises.rm(w.part, { force: true }).catch(() => null);
    return true;
  }
  const said = (err) => (err.code === 'ENOSPC' ? new Error('Na dysku zabrakło miejsca na film.') : err);

  return {
    open(file) {
      const full = inside(file);
      const { size } = fs.statSync(full);
      return { file: path.basename(full), size, project: project(path.basename(full), size) };
    },
    async read(file, offset, length) {
      const [from, n] = [Number(offset), Number(length)];
      if (!Number.isSafeInteger(from) || from < 0 || !Number.isSafeInteger(n) || n < 0 || n > MAX_READ) throw new Error('Nieprawidłowy fragment pliku.');
      const handle = await fs.promises.open(inside(file), 'r');
      try {
        const out = Buffer.allocUnsafe(n);
        let got = 0;
        while (got < n) {
          const { bytesRead } = await handle.read(out, got, n - got, from + got);
          if (!bytesRead) break;
          got += bytesRead;
        }
        return new Uint8Array(out.buffer, out.byteOffset, got);
      } finally {
        await handle.close();
      }
    },
    save(file, what) {
      const full = inside(file);
      const name = path.basename(full);
      if (!what) {
        fs.rmSync(projectFile(name), { force: true });
        return true;
      }
      const text = JSON.stringify({ file: name, size: fs.statSync(full).size, at: now(), project: what });
      if (text.length > MAX_PROJECT) throw new Error('Ten montaż jest za duży, żeby go zapamiętać.');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(`${projectFile(name)}.tmp`, text);
      fs.renameSync(`${projectFile(name)}.tmp`, projectFile(name));
      return true;
    },
    /** The clip went to the trash: what was done to it is of no use any more. */
    forget: (file) => fs.rmSync(projectFile(String(file)), { force: true }),

    async pickMusic() {
      const file = await pickFile?.({ title: 'Wybierz muzykę do klipu', filters: [{ name: 'Muzyka (MP3, OGG, WAV, M4A)', extensions: MUSIC.map((e) => e.slice(1)) }] });
      return file ? { path: file, name: path.basename(file) } : null;
    },
    async music(what) {
      if (LOOPS.includes(what?.loop)) return { name: what.loop, bytes: new Uint8Array(await fs.promises.readFile(path.join(loops, `${what.loop}.ogg`))) };
      const file = String(what?.path ?? '');
      if (!path.isAbsolute(file) || !MUSIC.includes(path.extname(file).toLowerCase())) throw new Error('To nie jest plik z muzyką. Wybierz MP3, OGG, WAV albo M4A.');
      const stat = await fs.promises.stat(file).catch(() => null);
      if (!stat?.isFile()) throw new Error(`Nie ma już pliku „${path.basename(file)}” – wybierz muzykę jeszcze raz.`);
      if (stat.size > MAX_MUSIC) throw new Error('Ten plik z muzyką jest za duży (najwyżej 80 MB).');
      return { name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)) };
    },

    async start(file) {
      inside(file);
      sweep();
      const name = montageName(folder(), path.basename(file));
      const part = path.join(folder(), `${name}.part`);
      const handle = await fs.promises.open(part, 'w').catch((err) => Promise.reject(said(err)));
      const token = crypto.randomBytes(9).toString('hex');
      works.set(token, { name, part, handle, last: Promise.resolve() });
      return { token, name };
    },
    async write(token, bytes) {
      const w = work(token);
      if (!(bytes instanceof Uint8Array)) throw new Error('Nieprawidłowy fragment filmu.');
      w.last = w.last.then(() => w.handle.writeFile(bytes)); // (one after another, whatever order the answers come in)
      await w.last.catch(async (err) => {
        await cancel(token);
        throw said(err);
      });
      return true;
    },
    async done(token) {
      const w = work(token);
      works.delete(String(token));
      try {
        await w.last;
        await w.handle.sync().catch(() => null);
        await w.handle.close();
        const target = path.join(folder(), w.name);
        await fs.promises.rename(w.part, target);
        return { file: w.name, url: pathToFileURL(target).href, size: fs.statSync(target).size };
      } catch (err) {
        await w.handle.close().catch(() => null);
        await fs.promises.rm(w.part, { force: true }).catch(() => null);
        throw said(err);
      }
    },
    cancel,
    /** The window is gone (the launcher is being closed): nothing half-made stays. */
    cancelAll: () => Promise.all([...works.keys()].map(cancel)),
  };
}

/** The window's calls (main.js): edit() – the running services' createClipEdit. */
function registerClipEdit(handle, edit) {
  for (const [channel, call] of Object.entries({
    open: (file) => edit().open(String(file ?? '')),
    read: (file, offset, length) => edit().read(String(file ?? ''), offset, length),
    save: (file, project) => edit().save(String(file ?? ''), project && typeof project === 'object' ? project : null),
    pick: () => edit().pickMusic(),
    music: (what) => edit().music(Object(what)),
    start: (file) => edit().start(String(file ?? '')),
    write: (token, bytes) => edit().write(token, bytes),
    done: (token) => edit().done(token),
    cancel: (token) => edit().cancel(token),
  })) handle(`clipedit:${channel}`, call);
}

module.exports = { createClipEdit, registerClipEdit, montageName, LOOPS, MUSIC };
