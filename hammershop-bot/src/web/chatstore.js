'use strict';

/**
 * Where „Czat ze znajomymi” is kept (the rules live in src/web/chat.js) – apart from web.json, because a chat changes
 * all the time and nobody else needs it:
 *
 *   data/chat/index.json        { v, rev, rooms { <id>: room }, blocks { mc: { mc: at } }, bans { mc: ban }, off { mc: at }, reports [report] }
 *   data/chat/<room id>.json    { messages: [message] } – one file per conversation, read when somebody opens it
 *
 *   room    = { id, kind 'dm'|'group', name, icon, owner (mc | null), createdAt, rev, count, oldest (ms | null), last (message | null),
 *               members { mc: { at, from (rev: what came before joining is not shown), read (rev), unread, mute, hidden (rev | 0), rev } } }
 *   message = { i (its number – one counter for the whole chat), b (mc), t (ms), x (text), j? (an invitation to a game),
 *               s? (a line of the room itself), d? (1 = deleted), r? (rev of its last change), c? (the sender's own number) }
 *
 * `rev` counts every change, so „what is new since N” is one comparison. A change is written within two seconds,
 * together with the others; only the conversations that changed are written. Nothing older than KEEP_DAYS stays: an hourly
 * round takes it out of the files, whether anybody opens the conversation or not. The chat is in no backup.
 */

const fs = require('node:fs');
const path = require('node:path');
const db = require('../lib/db');

const KEEP_DAYS = 30;
const KEEP_MS = KEEP_DAYS * 86_400_000;
const MAX_MESSAGES = 1000; // per conversation – the oldest go
const MAX_LOADED = 400; // conversations kept in memory
const ROOM = /^[dg]_[0-9a-f]{16}$/;
const SAVE_MS = 1500;

const DIR = () => path.join(db.dataDir, 'chat');
const empty = () => ({ v: 1, rev: 1, rooms: {}, blocks: {}, bans: {}, off: {}, reports: [] });

let index = null;
let byMember = new Map(); // mc → Set(room id)
const loaded = new Map(); // room id → messages – the one used last at the end
const dirty = new Set();
let indexDirty = false;
let timer = null;
let lastMs = 0;

function readJson(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

/** The index, read the first time anybody asks. */
function data() {
  if (index) return index;
  const raw = readJson(path.join(DIR(), 'index.json')) ?? readJson(path.join(DIR(), 'index.bak.json'));
  index = Object.assign(empty(), raw);
  for (const key of ['rooms', 'blocks', 'bans', 'off']) if (!index[key] || typeof index[key] !== 'object') index[key] = {};
  if (!Array.isArray(index.reports)) index.reports = [];
  byMember = new Map();
  for (const room of Object.values(index.rooms)) for (const mc of Object.keys(room.members ?? {})) link(mc, room.id);
  // The number never goes back, also when the last seconds before a crash were not written: a client that saw a higher
  // one would wait for ever.
  if (raw) index.rev += 1000;
  return index;
}

function link(mc, id) {
  const set = byMember.get(mc) ?? new Set();
  set.add(id);
  byMember.set(mc, set);
}
function unlink(mc, id) {
  const set = byMember.get(mc);
  set?.delete(id);
  if (set && !set.size) byMember.delete(mc);
}
const roomsOf = (mc) => (data(), [...(byMember.get(mc) ?? [])].map((id) => index.rooms[id]).filter(Boolean));
const room = (id) => (ROOM.test(String(id)) && Object.hasOwn(data().rooms, id) ? index.rooms[id] : null);
const nextRev = () => (data().rev += 1);

function addRoom(r) {
  data().rooms[r.id] = r;
  loaded.set(r.id, []);
  for (const mc of Object.keys(r.members)) link(mc, r.id);
  touch(r.id);
  return r;
}
function removeRoom(id) {
  const r = room(id);
  if (!r) return;
  for (const mc of Object.keys(r.members)) unlink(mc, id);
  delete index.rooms[id];
  loaded.delete(id);
  dirty.delete(id);
  fs.rmSync(path.join(DIR(), `${id}.json`), { force: true });
  touch();
}
function addMember(r, mc, member) {
  r.members[mc] = member;
  link(mc, r.id);
}
function removeMember(r, mc) {
  delete r.members[mc];
  unlink(mc, r.id);
}

/** The messages of a conversation, oldest first – the very list, changes to it need touch(id). */
function messages(id) {
  let list = loaded.get(id);
  if (list) loaded.delete(id); // (used last: to the end)
  else list = (readJson(path.join(DIR(), `${id}.json`))?.messages ?? []).filter((m) => m && Number.isInteger(m.i));
  loaded.set(id, list);
  if (loaded.size > MAX_LOADED) {
    for (const old of loaded.keys()) {
      if (loaded.size <= MAX_LOADED) break;
      if (!dirty.has(old) && old !== id) loaded.delete(old);
    }
  }
  return list;
}

/** Something changed: the index, and with an id that conversation's messages too – written soon. */
function touch(id = null) {
  indexDirty = true;
  if (id) dirty.add(id);
  if (timer) return;
  timer = setTimeout(flushQuietly, Math.min(10_000, Math.max(SAVE_MS, lastMs * 20)));
  timer.unref?.();
}
let failures = 0;
function flushQuietly() {
  try {
    flush();
    failures = 0;
  } catch (err) {
    failures += 1;
    if (failures === 1 || failures % 20 === 0) console.warn(`💬 Czat: nie udało się zapisać rozmów (${err.code ?? err.message}). Są w pamięci, próbuję ponownie.`);
    timer = setTimeout(flushQuietly, Math.min(60_000, 3000 * failures));
    timer.unref?.();
  }
}
function flush() {
  clearTimeout(timer);
  timer = null;
  if (!index || (!indexDirty && !dirty.size)) return;
  const started = Date.now();
  fs.mkdirSync(DIR(), { recursive: true });
  for (const id of [...dirty]) {
    if (index.rooms[id]) writeJson(path.join(DIR(), `${id}.json`), { messages: loaded.get(id) ?? [] });
    dirty.delete(id);
  }
  if (indexDirty) {
    const file = path.join(DIR(), 'index.json');
    try {
      fs.copyFileSync(file, path.join(DIR(), 'index.bak.json'));
    } catch {
      // the first write
    }
    writeJson(file, index);
    indexDirty = false;
  }
  lastMs = Date.now() - started;
}

/** Puts a message at the end: the room's numbers follow, what is over the limit goes. */
function push(r, message) {
  const list = messages(r.id);
  list.push(message);
  if (list.length > MAX_MESSAGES) list.splice(0, list.length - MAX_MESSAGES);
  r.count = list.length;
  r.oldest = list[0]?.t ?? null;
  r.last = message;
  r.rev = message.i;
  touch(r.id);
  return message;
}

/**
 * The hourly round: messages older than KEEP_DAYS go, in every conversation. A conversation of two with nothing left goes
 * with them; a group stays (its people made it), only empty. → how many messages went
 */
function sweep(now = Date.now()) {
  const cutoff = now - KEEP_MS;
  let gone = 0;
  for (const r of Object.values(data().rooms)) {
    if (r.oldest !== null && r.oldest < cutoff) {
      const list = messages(r.id);
      const keep = list.findIndex((m) => m.t >= cutoff);
      gone += keep < 0 ? list.length : keep;
      list.splice(0, keep < 0 ? list.length : keep);
      Object.assign(r, { count: list.length, oldest: list[0]?.t ?? null, last: list.at(-1) ?? null });
      touch(r.id);
    }
    if (r.kind === 'dm' && !r.count && r.createdAt < cutoff) removeRoom(r.id);
  }
  const reports = index.reports.filter((x) => x.at > now - 90 * 86_400_000); // (what was reported: 90 days)
  if (reports.length !== index.reports.length) (index.reports = reports), touch();
  for (const [mc, ban] of Object.entries(index.bans)) if (ban.until && ban.until < now) delete index.bans[mc], touch();
  return gone;
}

/** For the tests: as after a restart. */
function _reset({ wipe = false } = {}) {
  if (!wipe) flush();
  clearTimeout(timer);
  timer = null;
  index = null;
  byMember = new Map();
  loaded.clear();
  dirty.clear();
  indexDirty = false;
  if (wipe) fs.rmSync(DIR(), { recursive: true, force: true });
}

module.exports = { KEEP_DAYS, KEEP_MS, MAX_MESSAGES, ROOM, data, roomsOf, room, nextRev, addRoom, removeRoom, addMember, removeMember, messages, touch, push, flush, sweep, _reset, _loaded: loaded };
