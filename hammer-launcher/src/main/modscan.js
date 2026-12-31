'use strict';

/**
 * „Skaner modów” (Mody → Zainstalowane → „Skanuj mody”): what is known about every jar in mods/. Four answers:
 *
 *   ours / known   the file is Hammer Client's own, or Modrinth has published exactly this file – found by its fingerprint (SHA-512)
 *   changed        it calls itself a mod Modrinth has, but Modrinth never published such a file: from somewhere else, or tampered with
 *   unknown        nobody knows it – which alone means nothing bad: a mod from CurseForge, from a friend, one's own
 *   danger         it shows a sign that no real mod has (jarlook.js)
 *
 * Only fingerprints go to Modrinth, never a name of a file or the file. Without internet it says so („unchecked”). Nothing is ever deleted: what
 * is switched off gets „.disabled”. This is no antivirus, and no text here or in the window may say it is, or that a file is safe.
 *
 * It runs when the player asks, by itself in the background when a jar appears that the launcher did not download (look(), every half a minute –
 * only the folder's time is read), and before a start – there only for „danger”, from the disk alone, so no start waits for the internet.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { readJson, writeJson } = require('./store');
const { lookIntoJar, RULES } = require('./jarlook');
const { safeName } = require('./net');
const { FILE: HAMMER } = require('./hammerclient');

const KNOWN_MS = 30 * 24 * 3600e3; // what Modrinth said about a file is asked again after so long
const UNKNOWN_MS = 12 * 3600e3; // … and „no such file” sooner: a new version is sometimes added a day later
const LOOK_MS = 30_000;
const STILL_MS = 2500; // a file being copied is left alone until it has been still for so long
const MAX_KEPT = 4000;
const ORDER = { danger: 0, changed: 1, unknown: 2, unchecked: 3, known: 4, ours: 5 };

const plain = (s) => String(s ?? '').toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');

/** Modrinth's name for some mods whose id inside the jar is another word. */
const SLUGS = { cloth_config: 'cloth-config', 'cloth-config2': 'cloth-config', yet_another_config_lib_v3: 'yacl', fabric: 'fabric-api', bbe: 'better-block-entities', enhancedblockentities: 'ebe', voicechat: 'simple-voice-chat', xaerominimap: 'xaeros-minimap', xaeroworldmap: 'xaeros-world-map', dynamic_fps: 'dynamic-fps', ferritecore: 'ferrite-core', notenoughanimations: 'not-enough-animations', skinlayers3d: '3dskinlayers', distanthorizons: 'distanthorizons', owo: 'owo-lib', resourcefullib: 'resourceful-lib', architectury: 'architectury-api' };
const slugsOf = (item) => [...new Set([item.projectId, item.slug, SLUGS[item.modId], item.modId, item.modId?.replace(/_/g, '-')].filter((x) => typeof x === 'string' && /^[\w!@$()`.+,"\-']{2,64}$/.test(x)))];

/**
 * content: content.js · modrinth: modrinth.js · mayHaveHammer(instance): the launcher keeps Hammer Client in it – its file is compared with our own
 * one and written anew at every start, so it is ours whatever lies there now · file: where the answers are kept · instances(): all of them ·
 * say(found): the background found something ({ instance, items })
 */
function createModScan({ content, modrinth, mayHaveHammer = () => false, file, instances = () => [], say = () => {}, now = Date.now, log = () => {}, look: lookInside = lookIntoJar }) {
  let kept = null; // { v, files: { 'path|size|time': hash }, jars: { hash: { rules, signs, readable, known, asked } }, allowed: { hash: at }, seen: { instanceId: time of the folder } }
  const last = new Map(); // instance id → the last whole answer
  const load = () => (kept ??= { v: 1, files: {}, jars: {}, allowed: {}, seen: {}, ...Object(readJson(file, {})) });
  let saving = null;
  function save() {
    if (saving) return;
    saving = setTimeout(() => {
      saving = null;
      for (const key of ['files', 'jars']) {
        const all = Object.entries(kept[key]);
        if (all.length > MAX_KEPT) kept[key] = Object.fromEntries(all.slice(-MAX_KEPT / 2));
      }
      try {
        writeJson(file, kept);
      } catch (err) {
        log(`skaner modów: ${err.message}`);
      }
    }, 400);
    saving.unref?.();
  }

  const mods = (instance) => (instance.loader === 'vanilla' ? [] : content.list(instance, 'mod'));
  const whole = (instance, item) => path.join(content.folder(instance, 'mod'), safeName(item.enabled ? item.file : `${item.file}.disabled`));

  /** The fingerprint and the look inside, both once per file – as long as its size and time stay. */
  async function read(instance, item, { trust = false } = {}) {
    const full = whole(instance, item);
    const stat = await fs.promises.stat(full);
    const key = `${full}|${stat.size}|${Math.round(stat.mtimeMs)}`;
    const k = load();
    let hash = k.files[key];
    if (hash && k.jars[hash]?.rules === RULES) return { hash, ...k.jars[hash] };
    if (hash && trust && k.jars[hash]?.trusted) return { hash, signs: [], readable: true };
    const bytes = await fs.promises.readFile(full);
    const [sha512, sha1] = [crypto.createHash('sha512'), crypto.createHash('sha1')];
    for (let at = 0; at < bytes.length; at += 4 << 20) {
      sha512.update(bytes.subarray(at, at + (4 << 20)));
      sha1.update(bytes.subarray(at, at + (4 << 20)));
      await new Promise((r) => setImmediate(r));
    }
    hash = sha512.digest('hex');
    k.files[key] = hash;
    save();
    if (k.jars[hash]?.rules === RULES) return { hash, ...k.jars[hash] };
    // before a start: what the launcher itself took from Modrinth, and is still that very file, is not taken apart
    const took = Boolean(item.projectId && item.versionId && item.sha1 && item.sha1 === sha1.digest('hex')); // the launcher's own download, untouched since
    if (trust && took) {
      k.jars[hash] = { ...k.jars[hash], trusted: true };
      return { hash, signs: [], readable: true };
    }
    const { signs, readable } = await lookInside(bytes);
    k.jars[hash] = { ...k.jars[hash], rules: RULES, signs, readable, ...(took && { took }) };
    save();
    return { hash, ...k.jars[hash] };
  }

  /** Asks Modrinth about the fingerprints nobody has asked about lately. → true, or false without an answer. */
  async function ask(rows) {
    const k = load();
    const old = (h) => {
      const j = k.jars[h];
      return !j?.asked || now() - j.asked > (j.known ? KNOWN_MS : UNKNOWN_MS);
    };
    const hashes = [...new Set(rows.filter((r) => r.hash && old(r.hash)).map((r) => r.hash))];
    if (!hashes.length) return true;
    try {
      const found = await modrinth.versionsByHashes(hashes, 'sha512');
      const projects = new Map(((await modrinth.projects([...new Set(Object.values(found).map((v) => v.project_id))])) ?? []).map((p) => [p.id, p]));
      for (const h of hashes) {
        const v = found[h];
        const p = v && projects.get(v.project_id);
        k.jars[h] = { ...k.jars[h], asked: now(), known: v ? { id: v.project_id, title: p?.title ?? v.name, slug: p?.slug ?? null, version: v.version_number, icon: p?.icon_url ?? null } : null };
      }
      save();
      return true;
    } catch (err) {
      log(`skaner modów: ${err.message}`);
      return false;
    }
  }

  /** Files nobody knows that call themselves a mod Modrinth has: file → that project. */
  async function namesakes(rows) {
    const out = new Map();
    const strangers = rows.filter((r) => r.hash && !r.known && r.item.file !== HAMMER);
    const wanted = [...new Set(strangers.flatMap((r) => slugsOf(r.item)))];
    if (!wanted.length) return out;
    const projects = (await modrinth.projects(wanted).catch(() => null)) ?? [];
    for (const { item } of strangers) {
      const slugs = slugsOf(item);
      const p = projects.find((x) => x.id === item.projectId) ?? projects.find((x) => slugs.includes(x.slug) && [item.title, item.modId].some((n) => plain(n) && (plain(n) === plain(x.title) || plain(n) === plain(x.slug))) && plain(x.title).includes(plain(item.title).slice(0, 5)));
      if (p) out.set(item.file, { id: p.id, title: p.title, slug: p.slug, icon: p.icon_url ?? null });
    }
    return out;
  }

  /**
   * Everything about the jars of an instance (or only `files`): { at, offline, items: [{ file, enabled, title, version, icon, verdict, signs, like, known,
   * allowed, readable }], counts } – the worst first.
   */
  async function scan(instance, { files = null, onProgress = () => {} } = {}) {
    const list = mods(instance).filter((m) => !files || files.includes(m.file));
    const rows = [];
    for (const [n, item] of list.entries()) {
      onProgress({ done: n, total: list.length, label: item.title });
      try {
        const r = await read(instance, item);
        rows.push({ item, ...r });
      } catch (err) {
        log(`skaner modów: ${item.file}: ${err.message}`); // held by another program, or gone meanwhile
        rows.push({ item, hash: null, signs: [], readable: false });
      }
    }
    if (list.length) onProgress({ done: list.length, total: list.length, label: 'Porównuję z Modrinth…' });
    const online = await ask(rows.filter((r) => r.item.file !== HAMMER));
    const k = load();
    for (const r of rows) r.known = r.hash ? (k.jars[r.hash]?.known ?? null) : null;
    const like = online ? await namesakes(rows) : new Map();
    const items = rows.map(({ item, hash, signs, readable, known }) => {
      const danger = signs.some((s) => s.level === 'danger');
      const answered = hash && k.jars[hash]?.asked;
      const verdict = danger ? 'danger' : (item.file === HAMMER && mayHaveHammer(instance)) ? 'ours' : known || (hash && k.jars[hash]?.took) ? 'known' : !answered ? 'unchecked' : like.has(item.file) || item.modId === 'hammerclient' ? 'changed' : 'unknown';
      return { file: item.file, enabled: item.enabled, title: known?.title ?? item.title, version: known?.version ?? item.versionNumber ?? null, icon: known?.icon ?? item.iconUrl ?? null, verdict, signs, like: like.get(item.file) ?? null, known, allowed: Boolean(hash && k.allowed[hash]), readable };
    }).sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || String(a.title).localeCompare(String(b.title), 'pl'));
    const counts = Object.fromEntries(Object.keys(ORDER).map((v) => [v, items.filter((i) => i.verdict === v).length]));
    const res = { at: now(), offline: !online, items, counts };
    if (!files) {
      last.set(instance.id, res);
      k.seen[instance.id] = folderTime(instance) ?? 1;
      save();
    }
    return res;
  }

  /** Before a start: the switched-on jars with a sign of danger the player has not allowed: [{ file, title, signs }]. From the disk only. */
  async function before(instance) {
    const out = [];
    for (const item of mods(instance)) {
      if (!item.enabled) continue;
      try {
        const { hash, signs } = await read(instance, item, { trust: true });
        if (signs.some((s) => s.level === 'danger') && !load().allowed[hash]) out.push({ file: item.file, title: item.title, signs: signs.filter((s) => s.level === 'danger') });
      } catch {
        // a file that cannot be read is not judged – and never stands in the way of the start
      }
    }
    return out;
  }

  async function hashOf(instance, name) {
    const item = mods(instance).find((m) => m.file === name);
    if (!item) throw new Error('Tego pliku nie ma już w tej instancji.');
    return (await read(instance, item)).hash;
  }

  /* ── by itself ── */
  const folderTime = (instance) => {
    try {
      return Math.round(fs.statSync(content.folder(instance, 'mod')).mtimeMs);
    } catch {
      return null;
    }
  };
  let timer = null;
  let soonTimer = null;
  let looking = false;
  /** One look at the folders: a jar the launcher did not bring is checked, and said about – once. */
  async function look() {
    if (looking) return;
    looking = true;
    try {
      const k = load();
      for (const instance of instances()) {
        if (instance.loader === 'vanilla' || instance.pending) continue;
        const time = folderTime(instance);
        if (time === null || k.seen[instance.id] === time) continue;
        const first = k.seen[instance.id] === undefined;
        const news = [];
        let moving = false;
        for (const item of mods(instance)) {
          const full = whole(instance, item);
          const stat = fs.statSync(full);
          if (k.files[`${full}|${stat.size}|${Math.round(stat.mtimeMs)}`] || item.projectId) continue; // looked at before, or the launcher's own download
          if (now() - Math.max(stat.mtimeMs, stat.ctimeMs) < STILL_MS) moving = true;
          else news.push(item.file);
        }
        const res = news.length ? await scan(instance, { files: news }) : null;
        // (what lay there when the scanner came is no news – unless it is dangerous)
        const items = (res?.items ?? []).filter((i) => i.enabled && (i.verdict === 'danger' || (!first && (i.verdict === 'changed' || i.verdict === 'unknown'))));
        if (!moving) k.seen[instance.id] = time;
        save();
        if (items.length) say({ instance, items });
      }
    } catch (err) {
      log(`skaner modów: ${err.message}`);
    } finally {
      looking = false;
    }
  }

  return {
    scan,
    before,
    look,
    /** The last whole answer of this run – null before the first. */
    last: (instance) => last.get(instance.id) ?? null,
    /** „Graj mimo to”: this very file is not asked about again. */
    async allow(instance, name) {
      load().allowed[await hashOf(instance, name)] = now();
      save();
      return true;
    },
    /** A jar was dropped on the window: not in half a minute, now. */
    soon() {
      clearTimeout(soonTimer);
      soonTimer = setTimeout(look, STILL_MS + 500);
      soonTimer.unref?.();
    },
    start() {
      timer ??= setInterval(look, LOOK_MS);
      timer.unref?.();
      this.soon();
    },
    stop() {
      clearInterval(timer);
      clearTimeout(soonTimer);
      timer = null;
    },
  };
}

/** The window's calls (main.js): scanner() – services.modScan. */
function registerModScan(handle, scanner) {
  for (const name of ['scan', 'last', 'before', 'allow', 'off', 'replace']) handle(`modscan:${name}`, (id, file) => scanner()[name](String(id ?? ''), typeof file === 'string' ? file : undefined));
}

module.exports = { createModScan, registerModScan, plain, slugsOf };
