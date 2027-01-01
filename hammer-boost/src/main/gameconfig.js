'use strict';

/**
 * Graphics of a game in one click – in the very file the game keeps its own settings in (gamepresets.js says which file and which lines). Only lines the
 * game has written there itself are changed, nothing is added, so a new version of a game cannot be confused and an anti-cheat has nothing to mind.
 *
 * Taken back line by line: what was written is remembered per line (<dir>/<game>.json), so what the player changed since – keys, sensitivity – stays
 * theirs. The whole file from before the first time is kept beside it as well.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { change, undo, values, read, write } = require('./gamefile');
const GAMES = require('./gamepresets');

const SCALES = [100, 90, 80, 70, 60, 50];
/** Some files hold the same keys twice, in a part that is only a list of ready sets: `only` = [from, to] names the part that counts. */
function part(text, only) {
  const from = only ? text.indexOf(only[0]) : 0;
  const to = only ? text.indexOf(only[1], from) : text.length;
  return from < 0 || to < 0 ? [text, '', ''] : [text.slice(0, from), text.slice(from, to), text.slice(to)];
}
const exists = (f) => {
  try {
    return fs.statSync(f).isFile();
  } catch {
    return false;
  }
};
/** A path with „*” in a folder's or a file's name → what is really there, the newest first (the account played last). */
function find(pattern) {
  let found = [''];
  for (const part of pattern.split(/[\\/]+/)) {
    if (!part.includes('*')) {
      found = found.map((d) => (d === '' ? (/^[a-z]:$/i.test(part) ? `${part}\\` : part || path.sep) : path.join(d, part)));
      continue;
    }
    const re = new RegExp(`^${part.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
    found = found.flatMap((d) => {
      try {
        return fs.readdirSync(d).filter((n) => re.test(n)).map((n) => path.join(d, n));
      } catch {
        return [];
      }
    });
  }
  return found.filter(exists).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
}

/**
 * dir: where the notes and copies lie · places(game) → { local, roaming, docs, user, steam, dir } (folders; what is not known is missing)
 * running(exe) → does it run now? · exesOf(id) → the game's programs · gamesList: for tests
 */
function createGameConfig({ dir, places = async () => ({}), running = async () => false, exesOf = () => [], gamesList = GAMES }) {
  const note = (id) => path.join(dir, `${id}.json`);
  const kept = (id) => readJson(note(id), null);
  const specOf = (id) => gamesList.find((g) => g.game === id) ?? null;

  /** The files of this game on this computer: one per entry (the newest account), or all that match. */
  async function filesOf(spec) {
    const p = await places(spec.game);
    const out = [];
    for (const f of spec.files) {
      const at = [f.at(p) ?? []].flat().filter((x) => x && !/undefined|null/.test(x)).flatMap(find);
      for (const file of f.all ? at : at.slice(0, 1)) out.push({ ...f, file });
    }
    return out;
  }
  const scaleOf = (spec, files) => {
    if (!spec.scale) return null;
    const f = files.find((x) => (x.name ?? 'main') === (spec.scale.file ?? 'main'));
    if (!f) return null;
    const now = values(part(read(f.file).text, f.only)[1], f.format, [spec.scale.key])[spec.scale.key];
    return now === undefined ? null : Math.round(spec.scale.from(now));
  };
  async function state(id) {
    const spec = specOf(id);
    if (!spec) return null;
    const files = await filesOf(spec);
    const k = kept(id);
    const old = id === 'fortnite' && !k && fs.existsSync(path.join(dir, 'fortnite-przed.ini'));
    let active = null;
    if (k && files.length) {
      // still as we set it? (a game writes its file anew at every exit, the player may have picked something else in its menu)
      const all = k.files.reduce((n, x) => n + x.changes.length, 0);
      const left = k.files.reduce((n, x) => n + (exists(x.file) ? undo(part(read(x.file).text, x.only)[1], x.format, x.changes).left : 0), 0);
      if (left >= all * 0.8) active = k.preset;
    }
    return { game: id, there: files.length > 0, copy: Boolean(k || old), active, presets: Object.entries(spec.presets).map(([pid, p]) => ({ id: pid, name: p.name, what: p.what })), scale: spec.scale && files.length ? { now: scaleOf(spec, files), list: SCALES.filter((s) => s >= (spec.scale.least ?? 50)), set: k?.scale ?? null, name: spec.scale.name ?? 'Rozdzielczość 3D' } : null, note: spec.note ?? null, gives: spec.gives ?? null };
  }
  async function free(spec, name) {
    for (const exe of exesOf(spec.game)) if (await running(exe)) throw new Error(`Najpierw zamknij ${name}. Gra przy wyjściu zapisuje swoje ustawienia od nowa.`);
  }
  const save = (file, text, enc, name) => {
    try {
      write(file, text, enc);
    } catch (err) {
      throw new Error(/EPERM|EACCES/.test(err.code) ? `Plik ustawień ${name} jest „Tylko do odczytu”. Odznacz to we właściwościach pliku.` : err.message);
    }
  };
  /** The text as it was before us – only lines that still hold what we wrote. */
  const without = (text, f, changes) => {
    const [a, mid, b] = part(text, f.only);
    return a + undo(mid, f.format, changes).text + b;
  };

  /** preset: 'fps' | 'sharp' | null (only the resolution) · scale: percent or null (as it is) */
  async function apply({ game, preset = null, scale = null }) {
    const spec = specOf(game);
    const p = preset === null ? { values: {} } : spec?.presets[preset];
    if (!spec || !p || (scale !== null && !(spec.scale && SCALES.includes(scale)))) throw new Error('Nie ma takiego zestawu.');
    const files = await filesOf(spec);
    if (!files.length) throw new Error(`Uruchom ${spec.name} choć raz, żeby gra zapisała swoje ustawienia.`);
    await free(spec, spec.name);
    const before = kept(game);
    const next = [];
    let count = 0;
    for (const f of files) {
      const name = f.name ?? 'main';
      const r = read(f.file);
      const had = before?.files.find((x) => x.file === f.file)?.changes ?? [];
      const plain = without(r.text, f, had);
      const [a, mid, b] = part(plain, f.only);
      const wanted = { ...(typeof p.values[name] === 'object' ? p.values[name] : p.values) };
      if (spec.scale && scale !== null && (spec.scale.file ?? 'main') === name) wanted[spec.scale.key] = (now) => spec.scale.to(scale, now);
      const c = change(mid, f.format, wanted);
      c.text = a + c.text + b;
      if (!c.changed.length && !had.length) continue;
      const copy = path.join(dir, `${game}-${name}-${path.basename(f.file)}.przed`);
      fs.mkdirSync(dir, { recursive: true });
      if (!had.length && !fs.existsSync(copy)) fs.writeFileSync(copy, r.raw);
      next.push({ f, r, c });
      count += c.changed.length;
    }
    // written down first, then done: a power cut in the middle leaves a note that knows everything
    if (next.length) writeJson(note(game), { preset, scale, at: Date.now(), files: next.map(({ f, c }) => ({ file: f.file, format: f.format, only: f.only, changes: c.changed })) });
    for (const { f, r, c } of next) if (c.text !== r.text) save(f.file, c.text, r.enc, spec.name);
    return { changed: count, ...(await state(game)) };
  }
  async function restore({ game }) {
    const spec = specOf(game);
    const k = spec && kept(game);
    const old = path.join(dir, 'fortnite-przed.ini');
    if (!spec || (!k && !(game === 'fortnite' && fs.existsSync(old)))) throw new Error('Nie ma czego przywracać.');
    await free(spec, spec.name);
    if (!k) { // (kept by the first test build: the whole file)
      const [f] = await filesOf(spec);
      if (f) fs.copyFileSync(old, f.file);
      fs.rmSync(old, { force: true });
      return state(game);
    }
    for (const x of k.files) {
      if (!exists(x.file)) continue;
      const r = read(x.file);
      const text = without(r.text, x, x.changes);
      if (text !== r.text) save(x.file, text, r.enc, spec.name);
    }
    for (const f of [`${game}.json`, `${game}.json.bak`, ...fs.readdirSync(dir).filter((n) => n.startsWith(`${game}-`) && n.endsWith('.przed'))]) fs.rmSync(path.join(dir, f), { force: true });
    return state(game);
  }
  return { state, apply, restore, ids: () => gamesList.map((g) => g.game), changed: () => gamesList.map((g) => g.game).filter((id) => kept(id)) };
}

module.exports = { createGameConfig, find, SCALES };
