'use strict';

/**
 * „Czat” – messages between friends and in groups (the website: hammershop-bot src/web/chat.js). Works with Znajomi
 * (social.js): the same session, only for a player who switched friends on. The chat can be off for the account (setOn): the website keeps that, so it is
 * off in the game and on another computer too, and nobody can write to it.
 *
 * One question to the website at a time, which waits there up to 25 seconds for something new (GET /chat?since=…&wait=25),
 * so a message is here at once and nothing is asked every second. The launcher keeps the conversations' list; the
 * messages of a conversation are asked for when the window opens it. A game with Hammer Client talks to the website itself –
 * what is read there is read here.
 *
 * To the window: 'chat:update' { …state(), fresh { <room>: [messages] }, stale: true | [rooms] } whenever anything changed (stale:
 * what the window holds of these conversations is not whole any more – ask for it again), 'chat:note' for a message to tell about (main.js: a toast, or the note above other windows).
 */

const WAIT = 25; // seconds the website may hold the question
const RETRY_MS = [4000, 10_000, 30_000, 60_000];
const MISSING_MS = 15 * 60_000; // the website does not know the chat yet
const TYPING_MS = 6000;
const MC = /^[0-9a-f]{32}$/;
const ROOM = /^[dg]_[0-9a-f]{16}$/;
const VERSION = /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/;
const LOADERS = ['vanilla', 'fabric', 'quilt', 'forge', 'neoforge'];
const ICONS = ['users', 'hammer', 'crown', 'star', 'fire', 'gamepad', 'heart', 'bolt', 'rocket', 'skull', 'music', 'cube'];
const SYS = ['create', 'name', 'add', 'kick', 'leave', 'owner'];
const REASONS = ['obraza', 'oszustwo', 'spam', 'inne'];
/** What the window may ask for → the fields that go along. */
const ACTIONS = {
  group: ['name', 'icon', 'members'], edit: ['room', 'name', 'icon'], add: ['room', 'mc'], kick: ['room', 'mc'], leave: ['room'], close: ['room'], mute: ['room', 'on'],
  hide: ['room'], read: ['room', 'upTo'], typing: ['room'], delete: ['room', 'id'], block: ['mc'], unblock: ['mc'], report: ['room', 'id', 'reason', 'note'],
};
const LIMITS = { text: 500, members: 20, days: 30 };

const clean = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : '');
const line = (v, max) => text(v, max).replace(/\s+/g, ' ');
const int = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const nick = (v) => (/^\w{1,16}$/.test(String(v)) ? String(v) : '');

function cleanJoin(j) {
  const server = line(j?.server, 120).toLowerCase();
  if (!/^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+(:\d{1,5})?$/.test(server)) return null;
  return { server, version: VERSION.test(String(j.version)) ? String(j.version) : '', loader: LOADERS.includes(j.loader) ? j.loader : '', name: line(j.name, 60), world: j.world === true };
}
/** A message as the window gets it – every field checked (the website's answer is not trusted blindly) – or null. */
function cleanMessage(m) {
  if (!m || typeof m !== 'object' || !Number.isSafeInteger(m.id) || m.id < 1) return null;
  const out = { id: m.id, by: MC.test(String(m.by)) ? m.by : null, at: int(m.at), text: text(m.text, 600) };
  if (m.sys && SYS.includes(m.sys.kind)) out.sys = { kind: m.sys.kind, who: MC.test(String(m.sys.who)) ? m.sys.who : null, name: line(m.sys.name, 40) };
  if (m.deleted === true) out.deleted = true;
  if (m.blocked === true) out.blocked = true;
  const join = m.join ? cleanJoin(m.join) : null;
  if (join) out.join = join;
  if (typeof m.nonce === 'string' && /^[\w-]{6,40}$/.test(m.nonce)) out.nonce = m.nonce;
  return out;
}
function cleanRoom(r) {
  if (!r || typeof r !== 'object' || !ROOM.test(String(r.id))) return null;
  const members = (Array.isArray(r.members) ? r.members : []).filter((m) => MC.test(String(m))).slice(0, 100);
  return {
    id: r.id, kind: r.kind === 'group' ? 'group' : 'dm', name: line(r.name, 40), icon: ICONS.includes(r.icon) ? r.icon : 'users', owner: MC.test(String(r.owner)) ? r.owner : null, members, unread: Math.min(999, int(r.unread)), muted: r.muted === true,
    last: cleanMessage(r.last), can: r.can !== false, why: r.can === false ? line(r.why, 300) : '',
  };
}

/**
 * call: social.call (the website with the account's session) · account(): the playing account · settings: the launcher's ·
 * emit(channel, payload) · onGift(): the website says this account was given something since the last answer (services.js
 * checkGifts – `gifts` in the answer: when that was) · onRelease(version): the launcher's newest version, in every answer · sleep(ms): for the tests.
 */
function createChat({ call, account, settings, emit = () => {}, onGift = () => {}, onRelease = () => {}, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref?.()), wait = WAIT }) {
  let run = 0; // the loop that counts – a number behind this one is over
  let looping = false;
  let s = blank();
  function blank(mc = '') {
    return { mc, rev: 0, status: 'off', rooms: new Map(), people: new Map(), blocks: [], ban: null, typing: [], off: false, gifts: null, limits: { ...LIMITS } };
  }
  const on = () => settings.get().friendsOn === true && Boolean(account()?.id);

  const sortedRooms = () => [...s.rooms.values()].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
  /** Everything the window draws the list from. status: 'off' | 'connecting' | 'on' | 'offline' | 'missing' | 'signin'. */
  function state() {
    const set = settings.get();
    const rooms = sortedRooms();
    return {
      on: on() && !s.off, friendsOn: set.friendsOn === true, chatOn: !s.off, status: on() && !s.off ? s.status : 'off', me: s.mc || clean(account()?.id), rooms, people: Object.fromEntries(s.people), blocks: s.blocks, ban: s.ban,
      typing: s.typing.filter((t) => t.until > now()), limits: s.limits, unread: rooms.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0),
    };
  }
  const tell = (fresh = {}, stale = []) => emit('chat:update', { ...state(), fresh, stale });

  function takePeople(people) {
    for (const [mc, name] of Object.entries(people && typeof people === 'object' ? people : {})) if (MC.test(mc) && nick(name)) s.people.set(mc, nick(name));
  }
  function takeRoom(raw) {
    const room = cleanRoom(raw);
    if (room) s.rooms.set(room.id, room);
    return room;
  }

  /** The website's answer into the list → true when anything is different. */
  function take(body) {
    if (body.off === true) {
      const { mc } = s;
      s = blank(mc);
      s.off = true;
      tell({}, true);
      return true;
    }
    s.off = false;
    const first = s.rev === 0 || body.reset === true;
    const before = s.rev;
    if (first) s.rooms.clear();
    takePeople(body.people);
    const fresh = {};
    const notes = [];
    const stale = [];
    let changed = first;
    for (const raw of Array.isArray(body.rooms) ? body.rooms.slice(0, 400) : []) {
      const room = takeRoom(raw);
      if (!room) continue;
      changed = true;
      const messages = (Array.isArray(raw.messages) ? raw.messages : []).map(cleanMessage).filter(Boolean);
      if (raw.more === true) stale.push(room.id); // more than one answer holds
      else if (messages.length) fresh[room.id] = messages;
      const news = messages.filter((m) => m.id > before && m.by && m.by !== s.mc && !m.sys && !m.deleted && !m.blocked);
      if (!first && news.length && room.unread && !room.muted) notes.push({ room, message: news.at(-1), count: news.length });
    }
    if (Array.isArray(body.ids)) {
      const ids = new Set(body.ids);
      for (const id of [...s.rooms.keys()]) if (!ids.has(id)) (s.rooms.delete(id), (changed = true));
    }
    if (Array.isArray(body.blocks)) {
      const blocks = body.blocks.filter((m) => MC.test(String(m)));
      if (blocks.join() !== s.blocks.join()) (s.blocks = blocks), (changed = true);
    }
    const ban = body.ban ? line(body.ban, 300) : null;
    if (ban !== s.ban) (s.ban = ban), (changed = true);
    const typing = (Array.isArray(body.typing) ? body.typing : []).filter((t) => ROOM.test(String(t?.room)) && MC.test(String(t?.mc))).map((t) => ({ room: t.room, mc: t.mc, until: now() + TYPING_MS }));
    if (typing.length || s.typing.length) changed = true;
    s.typing = typing;
    if (body.limits && typeof body.limits === 'object') for (const key of Object.keys(LIMITS)) if (int(body.limits[key])) s.limits[key] = int(body.limits[key]);
    if (s.status !== 'on') (s.status = 'on'), (changed = true);
    s.rev = int(body.rev) || s.rev;
    if (changed) tell(fresh, first ? true : stale);
    for (const n of notes) emit('chat:note', noteOf(n));
    return changed;
  }
  /** What a note says – the message itself only when the player wants it there. */
  function noteOf({ room, message, count }) {
    const from = s.people.get(message.by) || 'Znajomy';
    return { room: room.id, mc: message.by, from, group: room.kind === 'group' ? room.name : '', text: message.join ? '' : line(message.text, 160), join: message.join ?? null, count };
  }

  async function loop(mine) {
    let fails = 0;
    looping = true;
    while (mine === run && on()) {
      const mc = clean(account().id);
      if (s.mc !== mc) {
        s = blank(mc);
        s.status = 'connecting';
        tell();
      }
      const asked = now();
      try {
        const body = await call('GET', `/chat?since=${s.rev}&wait=${s.rev ? wait : 0}`, null, { timeoutMs: (wait + 15) * 1000 });
        if (mine !== run || clean(account()?.id) !== mc) continue;
        fails = 0;
        if ('gifts' in body) {
          const given = int(body.gifts);
          if (s.gifts !== null && given > s.gifts) onGift(); // (the first answer only says how it stands – the start asks by itself)
          s.gifts = given;
        }
        if (typeof body.release === 'string') onRelease(body.release);
        const known = s.rev;
        // an answer at once with nothing in it (the website let us go for another game of this account): not in a circle
        if (!take(body) && known && now() - asked < 1000) await sleep(2000);
        if (s.off) break; // nothing to ask until it is switched on again (setOn), or the window comes back (wake)
      } catch (err) {
        if (mine !== run) break;
        const status = err?.code === 'signin' ? 'signin' : err?.status === 404 ? 'missing' : 'offline';
        fails += 1;
        // one lost question is nothing to show – the next one comes in a moment
        if (s.status !== status && (fails > 1 || !s.rev || status !== 'offline')) {
          s.status = status;
          tell();
        }
        await sleep(status === 'missing' ? MISSING_MS : RETRY_MS[Math.min(fails, RETRY_MS.length) - 1]);
      }
    }
    if (mine === run) looping = false;
  }
  /** From now on (or again: another account, friends switched on) – nothing when the chat is off. */
  function start() {
    run += 1;
    if (clean(account()?.id) !== s.mc) s = blank();
    if (!on()) {
      looping = false;
      s = blank();
      tell();
      return;
    }
    loop(run).catch(() => null);
  }
  function stop() {
    run += 1;
    looping = false;
  }
  /** The window came back, the computer woke up: a question that waits for a minute's pause goes now. */
  function wake() {
    if (on() && (!looping || s.status !== 'on')) start();
  }
  /** The whole chat off for this account, or on again. */
  async function setOn(value) {
    await call('POST', '/chat', { action: 'switch', on: value === true });
    if (value === true) {
      start();
      return state();
    }
    stop();
    take({ off: true });
    return state();
  }

  /* ── what the window asks for ── */
  /** The answer of a change → the list follows at once, without waiting for the next answer of the loop. */
  function took(body, fresh = null) {
    takePeople(body.people);
    const room = body.room ? takeRoom(body.room) : null;
    if (room || fresh) tell(fresh && room ? { [room.id]: fresh } : {});
    return room;
  }
  const need = (id) => {
    if (!ROOM.test(String(id))) throw new Error('Tej rozmowy już nie ma na Twojej liście.');
    return id;
  };
  /** The messages of a conversation, 50 at a time → { id, messages, more }. */
  async function room(id, before = 0) {
    const body = await call('GET', `/chat/room?id=${need(id)}${int(before) ? `&before=${int(before)}` : ''}`);
    takePeople(body.people);
    return { id, messages: (Array.isArray(body.messages) ? body.messages : []).map(cleanMessage).filter(Boolean), more: body.more === true, people: Object.fromEntries(s.people) };
  }
  /** { room | to (a friend), text, join, nonce } → { message, room }. */
  async function send(input = {}) {
    const json = { text: String(input.text ?? '').slice(0, 2000), nonce: String(input.nonce ?? '') };
    if (input.to !== undefined && input.to !== null) {
      if (!MC.test(clean(input.to))) throw new Error('Nieprawidłowe konto.');
      json.to = clean(input.to);
    } else json.room = need(input.room);
    const join = input.join ? cleanJoin(input.join) : null;
    if (join) json.join = join;
    const body = await call('POST', '/chat', json, { timeoutMs: 15_000 });
    const message = cleanMessage(body.message);
    return { message, room: took(body, message ? [message] : null) };
  }
  /** A group made or changed, a message read / deleted / reported, somebody blocked → { room | null, already? }. */
  async function act(action, input = {}) {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error('Nieprawidłowa akcja.');
    const json = { action };
    for (const key of ACTIONS[action]) if (input?.[key] !== undefined) json[key] = input[key];
    if (json.room !== undefined) need(json.room);
    if (json.mc !== undefined) json.mc = clean(json.mc);
    if (action === 'report' && !REASONS.includes(json.reason)) throw new Error('Wybierz, co jest nie tak z tą wiadomością.');
    const body = await call('POST', '/chat', json);
    const mine = took(body);
    if (['leave', 'close', 'hide'].includes(action) && s.rooms.delete(json.room)) tell();
    if (Array.isArray(body.blocks)) (s.blocks = body.blocks.filter((m) => MC.test(String(m)))), tell();
    return { room: mine, ...(body.already !== undefined && { already: body.already === true }) };
  }

  return { state, start, stop, wake, setOn, room, send, act, _take: take };
}

module.exports = { createChat, cleanMessage, cleanRoom, cleanJoin, ICONS, REASONS, WAIT };
