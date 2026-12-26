'use strict';

/**
 * Do the mods of an instance accept each other? Every Fabric mod says which versions of the game and of other mods it
 * needs („sodium: 0.9.x”) – and one that is not satisfied stops the whole game before it starts („Incompatible mods
 * found!”). Modrinth's list knows only the game version, so the newest Iris „for 26.1.1” can need a Sodium that is out
 * for 26.1.2 only. Found on 26 December by starting the launcher's set on every version: 1.20, 1.20.5 and 26.1.1
 * never opened.
 *
 * conflicts() reads the jars as the loader does, fit() repairs what it may: another version of the mod that does not
 * fit, else the mod goes off (".disabled") together with what needs it. A mod that is not the launcher's is never touched.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readJarMeta, readNested } = require('./jarmeta');
const { loadersFor } = require('./modrinth');
const { readJson, writeJson } = require('./store');

/* ── versions, as Fabric Loader reads them ── */

/** „0.9.0-beta.1+mc26.1” → { parts: [0, 9, 0], pre: 'beta.1' }; `x` at the end → parts end with null. null = not such a version. */
function parseVersion(text) {
  const m = /^(\d+(?:\.(?:\d+|[xX*]))*)(?:-([0-9A-Za-z.-]*))?(?:\+.*)?$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const parts = m[1].split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : null));
  if (parts.slice(0, -1).includes(null)) return null;
  return { parts, pre: m[2] ?? null };
}

function comparePre(a, b) {
  if (a === b) return 0;
  if (a == null) return 1; // a release is newer than its test builds
  if (b == null) return -1;
  const [x, y] = [a, b].map((s) => s.split('.').filter(Boolean));
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    const [n, k] = [x[i], y[i]].map((s) => (/^\d+$/.test(s) ? Number(s) : null));
    if (n !== null && k !== null && n !== k) return n - k;
    if ((n === null) !== (k === null)) return n !== null ? -1 : 1;
    if (n === null && x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  return 0;
}

function compareVersions(a, b) {
  for (let i = 0; i < Math.max(a.parts.length, b.parts.length); i += 1) {
    const d = (a.parts[i] ?? 0) - (b.parts[i] ?? 0);
    if (d) return d;
  }
  return comparePre(a.pre, b.pre);
}

/** One condition („>=0.9.0-”, „0.9.x”, „~1.21”). An unreadable one counts as met: nothing is switched off on a guess. */
function meets(version, condition) {
  if (condition === '*' || condition === '') return true;
  const [, op, text] = /^(>=|<=|>|<|=|~|\^)?(.*)$/.exec(condition);
  let want = parseVersion(text);
  if (!want) return true;
  let how = op ?? '=';
  if (want.parts.at(-1) === null) {
    const parts = want.parts.slice(0, -1);
    how = parts.length === 1 ? '^' : '~';
    want = { parts, pre: '' }; // („0.9.x” takes the test builds of 0.9.0 too)
  }
  const d = compareVersions(version, want);
  const same = (n) => Array.from({ length: n }, (_, i) => (version.parts[i] ?? 0) === (want.parts[i] ?? 0)).every(Boolean);
  if (how === '=') return d === 0;
  if (how === '>=') return d >= 0;
  if (how === '<=') return d <= 0;
  if (how === '>') return d > 0;
  if (how === '<') return d < 0;
  if (how === '~') return d >= 0 && same(2);
  return d >= 0 && same(1);
}

/** Does `version` meet `range` – a text („>=1.21 <1.22”) or a list of texts of which one is enough? Unreadable: yes. */
function matches(version, range) {
  const v = parseVersion(version);
  if (!v || v.parts.at(-1) === null) return true;
  const any = (Array.isArray(range) ? range : [range]).filter((r) => typeof r === 'string');
  return !any.length || any.some((r) => r.trim().split(/\s+/).every((c) => meets(v, c)));
}

/* ── the folder ── */

const low = (x) => String(x ?? '').toLowerCase();

/** The switched-on Fabric jars of an instance: [{ file, id, name, version, needs, breaks, provides, depends }]. */
function readMods(instance, cache = new Map()) {
  const dir = path.join(instance.dir, 'mods');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.jar'));
  } catch {
    return [];
  }
  return files.flatMap((file) => {
    let key;
    try {
      key = `${file}:${fs.statSync(path.join(dir, file)).size}`;
      if (!cache.has(key)) cache.set(key, readJarMeta(path.join(dir, file)));
    } catch {
      return [];
    }
    const meta = cache.get(key);
    return meta?.id && meta.loader === 'fabric' ? [{ file, ...meta }] : [];
  });
}

const inner = new Map(); // file:size → { id: the game versions it wants }, read once
/** The libraries inside `mod` of which no copy accepts this game version: { id: range }. */
function carried(instance, mod) {
  const file = path.join(instance.dir, 'mods', mod.file);
  let key;
  try {
    key = `${file}:${fs.statSync(file).size}`;
  } catch {
    return {};
  }
  if (!inner.has(key)) inner.set(key, readNested(file));
  const out = {};
  const list = inner.get(key);
  for (const lib of list) if (lib.needs.minecraft && !list.some((x) => x.id === lib.id && matches(instance.mcVersion, x.needs.minecraft ?? '*'))) out[lib.id] = lib.needs.minecraft;
  return out;
}

/**
 * Two mods that both load and still do not work together – neither says so, and the loader does not notice. `gives` is
 * the launcher's own mod that goes off, for as long as `keeps` is there.
 *
 *   Krypton + e4mc: both replace the very same call in the login of the game's server (@Redirect on the cipher), Krypton
 *   is skipped, its „required” change is missing and the login ends: „Nie udało się połączyć z serwerem” in EVERY world
 *   of one's own. e4mc does it since 6.0.0 (February 2026), Krypton always has – and the launcher installs both, Krypton
 *   with „Zoptymalizuj wszystko”, e4mc with „Graj ze znajomymi”. Found on 26 December with sixty popular mods in one game.
 */
const QUARRELS = [{ keeps: 'e4mc', since: '>=6.0.0', gives: 'krypton', why: 'z modem e4mc („Graj ze znajomymi”) nie otwierałyby się Twoje światy' }];

function quarrels(mods) {
  return QUARRELS.flatMap((q) => {
    const [mod, other] = [q.keeps, q.gives].map((id) => mods.find((m) => low(m.id) === id));
    return mod && other && matches(mod.version, q.since) ? [{ mod, other, id: q.gives, range: '*', have: other.version, breaks: true, why: q.why }] : [];
  });
}

/**
 * What the loader would refuse: [{ mod, other, id, range, have, breaks }] – `mod` says no; `other` is the mod it says it
 * of (null: the game itself). A mod that is missing altogether is not this file's business (content.js brings libraries).
 */
function conflicts(instance, mods = readMods(instance)) {
  if (instance.loader === 'quilt') return quarrels(mods); // (Quilt has rules of its own – its loader judges the rest)
  const byId = new Map();
  for (const m of mods) for (const id of [m.id, ...(m.provides ?? [])]) if (!byId.has(low(id))) byId.set(low(id), m);
  let inside = null; // the mods packed inside other mods – read only when something seems not to fit
  const nested = (id, range) => {
    inside ??= mods.flatMap((m) => readNested(path.join(instance.dir, 'mods', m.file)));
    return inside.some((n) => low(n.id) === low(id) && matches(n.version, range));
  };
  const out = [];
  for (const mod of mods) {
    // A library a mod carries inside itself can refuse this game although the mod does not (Particle Core for 1.20 brings a
    // Fzzy Config that wants 1.20.1). Read only where a library is needed and not lying in the folder.
    if (Object.keys(mod.needs ?? {}).some((id) => !byId.has(low(id)) && !/^(?:minecraft|java|fabricloader|fabric-.*)$/i.test(id))) {
      for (const [id, range] of Object.entries(carried(instance, mod))) {
        if (byId.has(low(id)) || !(id in mod.needs)) continue;
        out.push({ mod, other: null, id, range, have: instance.mcVersion, breaks: false });
      }
    }
    for (const [id, range] of Object.entries(mod.needs ?? {})) {
      if (low(id) === 'minecraft') {
        if (!matches(instance.mcVersion, range)) out.push({ mod, other: null, id, range, have: instance.mcVersion, breaks: false });
        continue;
      }
      const other = byId.get(low(id));
      if (!other || other === mod || matches(other.version, range) || nested(id, range)) continue;
      out.push({ mod, other, id, range, have: other.version, breaks: false });
    }
    for (const [id, range] of Object.entries(mod.breaks ?? {})) {
      const other = byId.get(low(id));
      if (!other || other === mod || !parseVersion(other.version) || !matches(other.version, range)) continue;
      out.push({ mod, other, id, range, have: other.version, breaks: true });
    }
  }
  return [...out, ...quarrels(mods)];
}

/**
 * Everything else stands on these: the other mod gives way. Sodium only when that mod has no version that fits – the
 * newest Sodium can refuse the newest Iris (26.2: Sodium 0.9.4 „does not work with Iris 1.11.4 or earlier”, and no newer
 * one is out), and then an older Sodium keeps the player's shaders.
 */
const GROUND = ['sodium', 'embeddium', 'fabric-api', 'fabric', 'hammerclient'];
const GROUND_MOVES = ['sodium'];
const TRIES = 6;

/**
 * Repairs the conflicts of an instance. `may(item)`: may the launcher change this mod (an entry of content.list)?
 * → { changed: [names], off: [names], why: { name: the reason, when the game would have started }, left: conflicts it could not or may not repair }
 */
async function fit(instance, { content, modrinth, may }) {
  const cache = new Map();
  const changed = new Set();
  const off = new Set();
  const why = {};
  const given = new Set(); // files looked at in vain
  const moved = new Set(); // what others stand on moves once at most
  const nameOf = (file, fallback) => content.list(instance, 'mod').find((m) => m.file === file)?.title ?? fallback;
  for (let round = 0; round < 24; round += 1) {
    const mods = readMods(instance, cache);
    const items = new Map(content.list(instance, 'mod').map((m) => [m.file, m]));
    const needing = (mod) => mods.filter((m) => m !== mod && [mod.id, ...(mod.provides ?? [])].some((id) => (m.depends ?? []).map(low).includes(low(id))));
    /** A library goes with the mods that need it: it may be changed when all of them may. */
    const mayChange = (mod, depth = 0) => {
      const item = items.get(mod.file);
      if (!item || GROUND.includes(low(mod.id))) return false;
      if (may(item)) return true;
      const users = needing(mod);
      return depth < 4 && users.length > 0 && users.every((u) => mayChange(u, depth + 1));
    };
    /** Which of the two gives way: who is not satisfied; of a „does not work with” the one named. */
    const giving = (c) => [c.breaks ? c.other : c.mod, c.breaks ? c.mod : c.other].find((m) => m && mayChange(m) && !given.has(m.file));
    const c = conflicts(instance, mods).find(giving);
    if (!c) break;
    const mod = giving(c);
    const item = items.get(mod.file);
    const title = item.title ?? mod.name;
    const base = [c.mod, c.other].find((m) => m && m !== mod) ?? null;
    const clean = (list, mine) => !list.some((x) => x.mod.file === mine || x.other?.file === mine);
    const good = c.why ? null : await another(instance, item, { content, modrinth, cache, prefer: items.get(base?.file)?.versionId, fits: clean });
    if (good) {
      changed.add(nameOf(good, title));
      continue;
    }
    const under = !c.why && base && GROUND_MOVES.includes(low(base.id)) && !moved.has(low(base.id)) ? items.get(base.file) : null;
    if (under && may(under)) {
      moved.add(low(base.id));
      // enough that these two are at peace, and that nobody is left unhappy who cannot be changed after it
      const peace = (list, mine) => list.filter((x) => x.mod.file === mine || x.other?.file === mine).every((x) => {
        const them = x.mod.file === mine ? x.other : x.mod;
        return them && them.id !== mod.id && mayChange(them);
      });
      const older = await another(instance, under, { content, modrinth, cache, prefer: null, fits: peace });
      if (older) {
        changed.add(nameOf(older, under.title ?? base.name));
        continue;
      }
    }
    // Nothing fits: it goes off, and so does what cannot live without it – unless one of those is the player's own.
    const now = readMods(instance, cache);
    const here = now.find((m) => m.id === mod.id);
    const down = new Set(here ? [here] : []);
    for (const m of down) for (const u of now) if (u !== m && (u.depends ?? []).map(low).some((id) => [m.id, ...(m.provides ?? [])].map(low).includes(id))) down.add(u);
    if (!down.size || [...down].some((m) => m !== here && !mayChange(m))) {
      given.add(mod.file);
      if (here) given.add(here.file);
      continue;
    }
    for (const m of down) {
      const name = nameOf(m.file, m.name);
      content.setEnabled(instance, 'mod', m.file, false);
      off.add(name);
      if (c.why && m === here) {
        why[name] = c.why;
        const last = readJson(stampFile(instance), {});
        writeJson(stampFile(instance), { ...last, rested: [...new Set([...(Array.isArray(last.rested) ? last.rested : []), low(m.id)])] });
      }
      changed.delete(name);
    }
  }
  return { changed: [...changed], off: [...off], why, left: conflicts(instance, readMods(instance, cache)) };
}

/** Another version of `item` for this game with which `fits(conflicts, file)` → its file name; none → null (the old file is back). */
async function another(instance, item, { content, modrinth, cache, prefer, fits }) {
  if (!item.projectId) return null;
  const loaders = loadersFor('mod', instance.loader, instance.mcVersion);
  let list;
  try {
    list = await modrinth.versions(item.projectId, { loaders, gameVersions: [instance.mcVersion] });
  } catch {
    return null;
  }
  const rank = { release: 0, beta: 1, alpha: 2 };
  // made for the very version that is here (Modrinth's own list says so) – then releases, newest first
  const named = (v) => (prefer && (v.dependencies ?? []).some((d) => d.version_id === prefer) ? 0 : 1);
  const old = (list ?? []).find((v) => v.id === item.versionId) ?? null;
  const tries = (list ?? []).map((v, i) => ({ v, i })).filter(({ v }) => v.id !== item.versionId && v.game_versions?.includes(instance.mcVersion) && v.loaders?.some((l) => loaders.includes(l)))
    .sort((a, b) => named(a.v) - named(b.v) || (rank[a.v.version_type] ?? 3) - (rank[b.v.version_type] ?? 3) || a.i - b.i).slice(0, TRIES);
  const project = { title: item.title, icon_url: item.iconUrl, slug: item.slug, description: item.description };
  let file = item.file;
  for (const { v } of tries) {
    try {
      file = await content.installVersion(instance, 'mod', v, project);
    } catch {
      continue;
    }
    if (fits(conflicts(instance, readMods(instance, cache)), file)) return file;
  }
  if (file !== item.file && old) await content.installVersion(instance, 'mod', old, project).catch(() => null);
  return null;
}

/* ── once per change of the folder ── */

const stampFile = (instance) => path.join(instance.dir, '.hammer', 'modfit.json');
function stampOf(instance) {
  const dir = path.join(instance.dir, 'mods');
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.jar')).sort().map((f) => `${f}:${fs.statSync(path.join(dir, f)).size}`);
  } catch {
    // no folder, or a file that has just gone
  }
  // The rules are part of it: a pair a newer launcher knows of is looked for in the instances that were fine before.
  return crypto.createHash('sha1').update([instance.mcVersion, instance.loader, JSON.stringify(QUARRELS), ...files].join('\n')).digest('hex');
}

/** The mods fit() switched off because of a quarrel (`rested`): back on once the other one is gone. → [names] */
function wakeRested(instance, rested, content) {
  const here = readMods(instance);
  const back = [];
  const still = rested.filter((id) => {
    const q = QUARRELS.find((x) => x.gives === id);
    if (!q || here.some((m) => low(m.id) === id)) return false; // the player switched it on again, or there is no such rule any more
    if (here.some((m) => low(m.id) === q.keeps && matches(m.version, q.since))) return true;
    const item = content.list(instance, 'mod').find((m) => !m.enabled && [m.modId, m.slug].map(low).includes(id));
    if (item) {
      content.setEnabled(instance, 'mod', item.file, true);
      back.push(item.title ?? id);
    }
    return false;
  });
  return { back, still };
}

/** Before a start: nothing changed in mods/ since the last look → nothing is read again (null). Else what fit() did. */
async function beforeStart(instance, tools) {
  if (!['fabric', 'quilt'].includes(instance.loader)) return null;
  const last = readJson(stampFile(instance), {});
  if (last.ok === stampOf(instance)) return null;
  const { back, still } = wakeRested(instance, Array.isArray(last.rested) ? last.rested : [], tools.content);
  writeJson(stampFile(instance), { rested: still }); // (fit adds to it)
  const done = conflicts(instance).length ? await fit(instance, tools) : { changed: [], off: [], why: {}, left: [] };
  const { rested } = readJson(stampFile(instance), {});
  writeJson(stampFile(instance), { ok: stampOf(instance), ...(rested?.length ? { rested } : {}) });
  return { ...done, back };
}

module.exports = { parseVersion, compareVersions, matches, readMods, conflicts, QUARRELS, fit, beforeStart };
