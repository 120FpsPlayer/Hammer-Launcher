'use strict';

/**
 * „Czat ze znajomymi” – messages between friends and in groups, in the launcher and in the game (Hammer Client). Under
 * /api/launcher/ with the launcher's session (X-Hammer-Session, src/web/launcherSession.js), like Znajomi:
 *
 *   GET  chat?since=<rev>&wait=<s>  → { rev, reset, ids, rooms, people, typing, blocks, ban } – what is new for this account. since=0:
 *                          every conversation with its last message; later: only the changed ones, with their new `messages`.
 *                          With nothing new the answer waits up to `wait` (25) seconds for something – so a message is there at
 *                          once and nobody has to ask every second. ids: every conversation there is (one that is missing is
 *                          gone); reset: the numbers started over, forget what you have
 *                          gifts: when something was last given to this account; release: the launcher's newest version (both
 *                          answer a waiting question at once – services.js there asks for the rest)
 *   GET  chat/room?id=&before=<id>  → { id, messages (50, oldest first), more, people }
 *   POST chat              { to: <mc> | room, text, join?, nonce } → { message, room } – to a friend, or into a conversation
 *                          { action: 'group', name, icon, members } → { room }    { action: 'edit', room, name, icon }
 *                          { action: 'add' | 'kick', room, mc }  { action: 'leave' | 'close', room }  { action: 'mute', room, on }
 *                          { action: 'hide', room } (a conversation of two off my list until something new comes)
 *                          { action: 'read', room, upTo }  { action: 'typing', room }  { action: 'delete', room, id }
 *                          { action: 'switch', on } (the whole chat off for this account: nobody writes to it, `chat` answers { off: true })
 *                          { action: 'block' | 'unblock', mc }  { action: 'report', room, id, reason, note }
 *                          { action: 'ping', … } – a mark in the world for friends on the same server; `GET chat` with
 *                          `pings=<id>` brings them (pings.js)
 *
 *   room (as sent) = { id, kind, name, icon, owner, members [mc], unread, muted, last, rev, can (may I write), why? }
 *   message        = { id, by, at, text, join?, sys?: { kind, who?, name? }, deleted?, blocked?, nonce? (one's own) }
 *   join           = { server, version, loader, name, world } – „come and play”: a button instead of an address
 *
 * Rules: only friends write to each other; a group's owner adds their own friends (GROUP_MEMBERS people), everybody can leave
 * or block; messages go after 30 days (chatstore.js). The team sees nothing but what somebody reports – that message
 * with the few before it. Numbers of the panel are only numbers.
 */

const crypto = require('node:crypto');
const store = require('./chatstore');
const sessions = require('./launcherSession');
const pings = require('./pings');

const TEXT_MAX = 500;
const LINES_MAX = 10;
const NAME_MAX = 30;
const GROUP_MEMBERS = 20;
const GROUPS_MAX = 50; // per account, its own and others'
const ROOMS_SENT = 300;
const PAGE = 50;
const WAIT_MAX = 25; // seconds
const WAITERS_MAX = 6; // per account: a launcher and a few games
const TYPING_MS = 6000;
const TYPING_GAP_MS = 2500;
const REPORT_REASONS = { obraza: 'Obraża albo grozi', oszustwo: 'Oszustwo albo podejrzany link', spam: 'Spam', inne: 'Coś innego' };
const REPORT_CONTEXT = 5;
const REPORTS_MAX = 500;
/** A group's little picture: a name of the launcher's and the client's own icons. */
const ICONS = ['users', 'hammer', 'crown', 'star', 'fire', 'gamepad', 'heart', 'bolt', 'rocket', 'skull', 'music', 'cube'];

const MC = /^[0-9a-f]{32}$/;
const problem = (status, message) => Object.assign(new Error(message), { status });
const SLOW_DOWN = 'Zwolnij trochę – wysyłasz za dużo wiadomości naraz.';
/** Addresses that only pretend to be Discord or Steam – a friend whose account was stolen sends them. (discord.gift is the real one.) */
const SCAM = /[\w.-]*(?:discords?-?(?:gifts?|nitro|promo)|dlscord|discorcl|dicsord|disc0rd|nitro-?(?:gift|free)|free-?nitro|steamcornmunity|stearncomm|steamcomunn?ity|steamcommunlty)[\w.-]*\.[a-z]{2,}/i;

const community = () => require('./community');
const nameOf = (mc) => sessions.player(mc)?.name || '';
const friendsOf = (mc) => require('./store').communityPeek('friends')?.[mc]?.friends ?? {};
const areFriends = (a, b) => Object.hasOwn(friendsOf(a), b);
const blocksOf = (mc) => store.data().blocks[mc] ?? {};
const hasBlocked = (mc, other) => Object.hasOwn(blocksOf(mc), other);
const isOff = (mc) => Object.hasOwn(store.data().off, mc);
const dmId = (a, b) => `d_${crypto.createHash('sha256').update([a, b].sort().join(':')).digest('hex').slice(0, 16)}`;
const otherOf = (room, mc) => Object.keys(room.members).find((m) => m !== mc) ?? mc;

// ───────────── What one may write ─────────────
/** The text of a message: no control or text-direction characters, at most LINES_MAX lines. */
function cleanText(value) {
  const text = community().block(value, TEXT_MAX + 1);
  if (text.length > TEXT_MAX) throw problem(400, `Wiadomość może mieć najwyżej ${TEXT_MAX} znaków.`);
  const lines = text.split('\n');
  return (lines.length > LINES_MAX ? [...lines.slice(0, LINES_MAX - 1), lines.slice(LINES_MAX - 1).join(' ')] : lines).join('\n');
}
const cleanName = (value) => community().line(value, NAME_MAX);
const cleanIcon = (value) => (ICONS.includes(value) ? value : ICONS[0]);

/** „Zagraj ze mną”: where to – checked like a heartbeat of Znajomi, or null. */
function cleanJoin(value) {
  if (!value || typeof value !== 'object') return null;
  const { line } = community();
  const server = line(value.server, 120).toLowerCase();
  if (!/^[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+(:\d{1,5})?$/.test(server)) return null;
  if (/^(?:127\.|10\.|192\.168\.|0\.)/.test(server)) return null; // (at home only)
  return {
    server,
    version: /^\d{1,2}\.\d{1,3}(?:\.\d{1,3})?$/.test(String(value.version)) ? String(value.version) : '',
    loader: ['fabric', 'quilt', 'forge', 'neoforge', 'vanilla'].includes(value.loader) ? value.loader : '',
    name: line(value.name, 60),
    world: value.world === true,
  };
}

/** Why this account may not write at all now – null when it may. */
function banText(mc, now = Date.now()) {
  if (community().blocked(mc)) return 'Twoje konto ma wyłączone funkcje społeczności. Jeśli to pomyłka, napisz do nas na Discordzie.';
  const ban = store.data().bans[mc];
  if (!ban || (ban.until && ban.until <= now)) return null;
  const until = ban.until ? ` do ${new Date(ban.until).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  return `Nie możesz teraz pisać na czacie${until}. Jeśli to pomyłka, napisz do nas na Discordzie.`;
}
/** Why this account may not write in this conversation – null when it may. */
function whyNot(room, mc, now = Date.now()) {
  const ban = banText(mc, now);
  if (ban) return ban;
  if (room.kind !== 'dm') return null;
  const other = otherOf(room, mc);
  if (hasBlocked(mc, other)) return 'Ta osoba jest przez Ciebie zablokowana. Odblokuj ją, żeby pisać.';
  if (isOff(other)) return 'Ta osoba ma wyłączony czat.';
  if (!areFriends(mc, other) || hasBlocked(other, mc)) return 'Nie jesteście już znajomymi – zaproś tę osobę ponownie, żeby pisać.';
  return null;
}

// Per account, in memory: how fast it writes. (Many players can share one address, so not per address.)
const paces = new Map(); // "<what>:<mc>" → [times]
function tooFast(what, mc, max, windowMs, now) {
  const key = `${what}:${mc}`;
  const times = (paces.get(key) ?? []).filter((t) => now - t < windowMs);
  if (times.length >= max) return true;
  times.push(now);
  paces.set(key, times);
  if (paces.size > 20_000) for (const [k, list] of paces) if (now - list.at(-1) > 86_400_000 || paces.size > 40_000) paces.delete(k);
  return false;
}

// ───────────── Who waits for something new ─────────────
const waiters = new Map(); // mc → Set(wake)
function wake(mcs) {
  for (const mc of mcs) for (const go of [...(waiters.get(mc) ?? [])]) go();
}
/** When something was last given to this account – by the team (src/web/drops.js) or by a friend (src/web/friendgifts.js) or for a mission (src/web/events.js); null: never. */
const lastGift = (mc) => Math.max(require('./drops').lastFor(mc) ?? 0, require('./friendgifts').lastFor(mc) ?? 0, require('./events').lastFor(mc) ?? 0, require('./shop').toldAt(mc) ?? 0) || null; // (toldAt: something was taken from it)
/** Something else came for these accounts (a present): their launchers' waiting questions are answered now. */
const nudge = (mcs) => wake(mcs);
/** A new version of the launcher is out: everybody who waits hears of it now (`release` in the answer – the launcher then looks at latest.yml). */
const releaseOut = () => wake([...waiters.keys()]);
const release = () => require('./store').currentRelease()?.version ?? null;
/** A ping: only the games that ask for them are woken. */
const wakeGames = (mcs) => {
  for (const mc of mcs) for (const go of [...(waiters.get(mc) ?? [])]) if (go.pings) go();
};
function waitFor(mc, ms, res, { pings: wantsPings = false } = {}) {
  return new Promise((resolve) => {
    const set = waiters.get(mc) ?? new Set();
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      set.delete(done);
      if (!set.size && waiters.get(mc) === set) waiters.delete(mc);
      res?.off?.('close', done);
      resolve();
    };
    done.pings = wantsPings;
    timer = setTimeout(done, ms);
    timer.unref?.();
    set.add(done);
    waiters.set(mc, set);
    res?.on?.('close', done); // (the launcher was closed, the game quit: nobody waits any more)
    if (set.size > WAITERS_MAX) [...set][0]();
  });
}

const typing = new Map(); // room id → Map(mc → until)
function typingFor(mc, now) {
  const out = [];
  for (const [id, who] of typing) {
    for (const [other, until] of who) if (until <= now) who.delete(other);
    if (!who.size) typing.delete(id);
    const room = store.room(id);
    if (!room || !Object.hasOwn(room.members, mc)) continue;
    for (const other of who.keys()) if (other !== mc && !hasBlocked(mc, other)) out.push({ room: id, mc: other });
  }
  return out;
}

// ───────────── As an account sees it ─────────────
function messageFor(m, mc, people) {
  if (m.b) people.add(m.b);
  if (m.s?.w) people.add(m.s.w);
  const out = { id: m.i, by: m.b ?? null, at: m.t, text: m.x ?? '' };
  if (m.s) out.sys = { kind: m.s.k, ...(m.s.w && { who: m.s.w }), ...(m.s.n && { name: m.s.n }) };
  if (m.d) return { ...out, text: '', deleted: true };
  if (m.b && m.b !== mc && !m.s && hasBlocked(mc, m.b)) return { ...out, text: '', blocked: true };
  if (m.j) out.join = m.j;
  if (m.c && m.b === mc) out.nonce = m.c;
  return out;
}
function roomFor(room, mc, people, now) {
  const me = room.members[mc];
  for (const other of Object.keys(room.members)) people.add(other);
  const why = whyNot(room, mc, now);
  const last = room.last && room.last.i > me.from ? room.last : null;
  return {
    id: room.id, kind: room.kind, name: room.name ?? '', icon: room.icon ?? '', owner: room.owner ?? null, members: Object.keys(room.members),
    unread: me.unread, muted: me.mute === true, last: last && messageFor(last, mc, people), rev: Math.max(room.rev, me.rev), can: !why, ...(why && { why }),
  };
}
/** A conversation somebody took off their list comes back with the next message. */
const visible = (room, mc) => !(room.members[mc].hidden && (room.last?.i ?? 0) <= room.members[mc].hidden);
const names = (people) => Object.fromEntries([...people].map((mc) => [mc, nameOf(mc)]));

/** What is new for an account since `since` → the answer; null when there is nothing (`always`: the answer that says so). */
function news(mc, since, now = Date.now(), { always = false } = {}) {
  const { rev } = store.data();
  const reset = since > rev;
  const from = reset ? 0 : since;
  const mine = store.roomsOf(mc).filter((r) => visible(r, mc)).sort((a, b) => (b.last?.t ?? b.createdAt) - (a.last?.t ?? a.createdAt)).slice(0, ROOMS_SENT);
  const people = new Set();
  const rooms = [];
  for (const room of mine) {
    if (from && Math.max(room.rev, room.members[mc].rev) <= from) continue;
    const out = roomFor(room, mc, people, now);
    if (from && room.rev > from) {
      const fresh = store.messages(room.id).filter((m) => (m.r ?? m.i) > from && m.i > room.members[mc].from);
      out.messages = fresh.slice(-PAGE).map((m) => messageFor(m, mc, people));
      if (fresh.length > PAGE) out.more = true;
    }
    rooms.push(out);
  }
  const gone = (left.get(mc) ?? 0) > from; // (a conversation less, somebody blocked: nothing of a room that is still there)
  if (from && !rooms.length && !gone && !always) return null;
  const blocks = Object.keys(blocksOf(mc));
  for (const other of blocks) people.add(other);
  return { rev, reset, ids: mine.map((r) => r.id), rooms, people: names(people), typing: typingFor(mc, now), blocks, ban: banText(mc, now), ...(!from && { limits: { text: TEXT_MAX, members: GROUP_MEMBERS, days: store.KEEP_DAYS } }) };
}
const left = new Map(); // mc → rev of the last change that is about the list, not about a conversation in it
const listChanged = (mcs, rev) => mcs.forEach((mc) => left.set(mc, rev));

// ───────────── Writing ─────────────
/** One message into a conversation: everybody's unread count follows, everybody waiting hears it. */
function put(room, mc, { text = '', join = null, sys = null, nonce = '' }, now) {
  const i = store.nextRev();
  const message = { i, ...(mc && { b: mc }), t: now, x: text, ...(join && { j: join }), ...(sys && { s: sys }), ...(nonce && { c: nonce }) };
  store.push(room, message);
  for (const [other, me] of Object.entries(room.members)) {
    if (other === mc) Object.assign(me, { read: i, unread: 0 });
    else if (!sys && !hasBlocked(other, mc)) me.unread = Math.min(999, me.unread + 1);
  }
  typing.get(room.id)?.delete(mc);
  wake(Object.keys(room.members));
  return message;
}
const member = (now, from = 0) => ({ at: now, from, read: from, unread: 0, mute: false, hidden: 0, rev: 0 });

/** The conversation of two friends – made with the first message. */
function dmOf(mc, other, now) {
  const known = store.room(dmId(mc, other));
  if (known) return known;
  return store.addRoom({ id: dmId(mc, other), kind: 'dm', createdAt: now, rev: 0, count: 0, oldest: null, last: null, members: { [mc]: member(now), [other]: member(now) } });
}
/** A conversation this account is in – 404 else (also for one that is somebody else's). */
function mine(mc, id) {
  const room = store.room(id);
  if (!room || !Object.hasOwn(room.members, mc)) throw problem(404, 'Tej rozmowy już nie ma na Twojej liście.');
  return room;
}

function send(mc, body, now = Date.now()) {
  if (isOff(mc)) throw problem(403, 'Masz wyłączony czat – najpierw go włącz.');
  let room;
  if (body.to !== undefined) {
    const other = String(body.to).toLowerCase();
    if (!MC.test(other) || other === mc) throw problem(400, 'Nieprawidłowe konto.');
    if (!areFriends(mc, other) && !store.room(dmId(mc, other))) throw problem(403, 'Pisać można tylko do znajomych.');
    room = null;
    const known = store.room(dmId(mc, other));
    const why = known ? whyNot(known, mc, now) : (banText(mc, now) ?? (hasBlocked(other, mc) || hasBlocked(mc, other) ? 'Do tej osoby nie możesz teraz pisać.' : isOff(other) ? 'Ta osoba ma wyłączony czat.' : null));
    if (why) throw problem(403, why);
    room = () => dmOf(mc, other, now);
  } else {
    const r = mine(mc, body.room);
    const why = whyNot(r, mc, now);
    if (why) throw problem(403, why);
    room = () => r;
  }
  const join = cleanJoin(body.join);
  const text = cleanText(body.text);
  if (!text && !join) throw problem(400, 'Napisz coś najpierw.');
  if (SCAM.test(text.replace(/\s+/g, ' '))) throw problem(400, 'Ten link wygląda na oszustwo, więc go nie wysłaliśmy. Nie klikaj go i nie rozsyłaj dalej.');
  const nonce = /^[\w-]{6,40}$/.test(String(body.nonce ?? '')) ? String(body.nonce) : '';
  const r = room();
  // the same message sent again because the answer got lost on the way
  const twice = nonce && store.messages(r.id).slice(-30).find((m) => m.c === nonce && m.b === mc);
  if (twice) return { room: r, message: twice };
  if (tooFast('fast', mc, 8, 8000, now) || tooFast('minute', mc, 40, 60_000, now)) throw problem(429, SLOW_DOWN);
  return { room: r, message: put(r, mc, { text, join, nonce }, now) };
}

// ───────────── Groups ─────────────
const groupsOf = (mc) => store.roomsOf(mc).filter((r) => r.kind === 'group');
/** Adds one of the owner's friends – throws the reason when it cannot be. */
function mayAdd(owner, mc) {
  if (!MC.test(mc)) throw problem(400, 'Nieprawidłowe konto.');
  if (!areFriends(owner, mc) || hasBlocked(mc, owner)) throw problem(403, `Do grupy dodasz tylko swoich znajomych${nameOf(mc) ? ` – ${nameOf(mc)} nim nie jest` : ''}.`);
  if (isOff(mc)) throw problem(403, `${nameOf(mc) || 'Ta osoba'} ma wyłączony czat.`);
  if (groupsOf(mc).length >= GROUPS_MAX) throw problem(400, `${nameOf(mc) || 'Ta osoba'} jest już w ${GROUPS_MAX} grupach – to limit.`);
}
function createGroup(mc, body, now = Date.now()) {
  const ban = banText(mc, now);
  if (ban) throw problem(403, ban);
  const name = cleanName(body.name);
  if (name.length < 2) throw problem(400, 'Nadaj grupie nazwę (co najmniej 2 znaki).');
  const others = [...new Set((Array.isArray(body.members) ? body.members : []).map((m) => String(m).toLowerCase()))].filter((m) => m !== mc);
  if (!others.length) throw problem(400, 'Wybierz chociaż jednego znajomego.');
  if (others.length + 1 > GROUP_MEMBERS) throw problem(400, `Grupa może mieć najwyżej ${GROUP_MEMBERS} osób.`);
  if (groupsOf(mc).length >= GROUPS_MAX) throw problem(400, `Jesteś już w ${GROUPS_MAX} grupach – to limit. Wyjdź z którejś.`);
  others.forEach((other) => mayAdd(mc, other));
  if (tooFast('group', mc, 10, 86_400_000, now)) throw problem(429, 'Dziś to już wszystkie nowe grupy – wróć jutro.');
  const room = store.addRoom({
    id: `g_${crypto.randomBytes(8).toString('hex')}`, kind: 'group', name, icon: cleanIcon(body.icon), owner: mc, createdAt: now, rev: 0, count: 0, oldest: null, last: null,
    members: Object.fromEntries([mc, ...others].map((m) => [m, member(now)])),
  });
  put(room, mc, { sys: { k: 'create', n: name } }, now);
  return room;
}
function groupOf(mc, id, { owner = false } = {}) {
  const room = mine(mc, id);
  if (room.kind !== 'group') throw problem(400, 'To nie jest grupa.');
  if (owner && room.owner !== mc) throw problem(403, 'To może zrobić tylko założyciel grupy.');
  return room;
}
function editGroup(mc, body, now) {
  const room = groupOf(mc, body.room, { owner: true });
  const name = cleanName(body.name ?? room.name);
  if (name.length < 2) throw problem(400, 'Nadaj grupie nazwę (co najmniej 2 znaki).');
  if (tooFast('edit', mc, 20, 3_600_000, now)) throw problem(429, 'Zwolnij trochę i spróbuj ponownie.');
  const renamed = name !== room.name;
  room.icon = cleanIcon(body.icon ?? room.icon);
  room.name = name;
  if (renamed) put(room, mc, { sys: { k: 'name', n: name } }, now);
  else changed(room);
  return room;
}
function changed(room) {
  room.rev = store.nextRev();
  store.touch(room.id);
  wake(Object.keys(room.members));
}
function addToGroup(mc, body, now) {
  const room = groupOf(mc, body.room, { owner: true });
  const other = String(body.mc ?? '').toLowerCase();
  if (Object.hasOwn(room.members, other)) return room;
  if (Object.keys(room.members).length >= GROUP_MEMBERS) throw problem(400, `Grupa może mieć najwyżej ${GROUP_MEMBERS} osób.`);
  mayAdd(mc, other);
  if (tooFast('add', mc, 60, 3_600_000, now)) throw problem(429, 'Zwolnij trochę i spróbuj ponownie.');
  store.addMember(room, other, member(now, store.data().rev));
  put(room, mc, { sys: { k: 'add', w: other } }, now);
  return room;
}
/** Out of a group: kicked by the owner, or on one's own. The oldest member takes a group its owner left; the last one closes it. */
function outOfGroup(room, who, now, { by = null } = {}) {
  store.removeMember(room, who);
  typing.get(room.id)?.delete(who);
  listChanged([who], store.nextRev());
  wake([who]);
  const rest = Object.entries(room.members).sort((a, b) => a[1].at - b[1].at);
  if (!rest.length) return store.removeRoom(room.id);
  put(room, by ?? who, { sys: by ? { k: 'kick', w: who } : { k: 'leave' } }, now);
  if (room.owner === who) {
    room.owner = rest[0][0];
    put(room, room.owner, { sys: { k: 'owner', w: room.owner } }, now);
  }
  return undefined;
}
function closeGroup(mc, id) {
  const room = groupOf(mc, id, { owner: true });
  const all = Object.keys(room.members);
  store.removeRoom(room.id);
  listChanged(all, store.nextRev());
  wake(all);
}

// ───────────── One's own things in a conversation ─────────────
function own(room, mc, patch) {
  Object.assign(room.members[mc], patch, { rev: store.nextRev() });
  store.touch();
  wake([mc]); // (the launcher and the game of the same account follow each other)
}
function markRead(mc, body) {
  const room = mine(mc, body.room);
  const me = room.members[mc];
  const upTo = Math.min(Number.isInteger(body.upTo) ? body.upTo : Infinity, room.last?.i ?? 0);
  if (upTo <= me.read && !me.unread) return room;
  const unread = store.messages(room.id).filter((m) => m.i > Math.max(upTo, me.read) && m.b !== mc && !m.s && !m.d && !hasBlocked(mc, m.b)).length;
  own(room, mc, { read: Math.max(me.read, upTo), unread });
  return room;
}
function removeMessage(mc, body) {
  const room = mine(mc, body.room);
  const m = store.messages(room.id).find((x) => x.i === body.id);
  if (!m || m.s) throw problem(404, 'Tej wiadomości już nie ma.');
  if (m.b !== mc) throw problem(403, 'Usunąć możesz tylko swoją wiadomość.');
  wipe(room, m);
  return room;
}
/** The text of a message goes for good – its place stays („wiadomość usunięta”). */
function wipe(room, m) {
  delete m.j;
  Object.assign(m, { x: '', d: 1, r: store.nextRev() });
  room.rev = m.r;
  if (room.last?.i === m.i) room.last = m;
  store.touch(room.id);
  wake(Object.keys(room.members));
}
function setBlock(mc, other, on, now) {
  if (!MC.test(other) || other === mc) throw problem(400, 'Nieprawidłowe konto.');
  const all = store.data().blocks;
  if (on) {
    all[mc] = { ...all[mc], [other]: now };
    if (Object.keys(all[mc]).length > 500) delete all[mc][Object.keys(all[mc])[0]];
    community().unfriend(mc, other); // (no longer friends – and no invitation of theirs waits)
    const dm = store.room(dmId(mc, other));
    if (dm) dm.members[mc].unread = 0;
  } else if (all[mc]) {
    delete all[mc][other];
    if (!Object.keys(all[mc]).length) delete all[mc];
  }
  const rev = store.nextRev();
  for (const room of store.roomsOf(mc)) if (Object.hasOwn(room.members, other)) room.members[mc].rev = rev;
  listChanged([mc], rev);
  store.touch();
  wake([mc]);
}
/** The whole chat off for one account, or on again – their friends' windows say at once whether they can write. */
function setOff(mc, off, now = Date.now()) {
  if (isOff(mc) === off) return;
  if (off) store.data().off[mc] = now;
  else delete store.data().off[mc];
  for (const room of store.roomsOf(mc)) if (room.kind === 'dm') changed(room);
  listChanged([mc], store.nextRev());
  store.touch();
  wake([mc]);
}
/** Two accounts became friends, or stopped being: their conversation says at once whether one can write. */
function friendship(a, b) {
  const dm = store.room(dmId(a, b));
  if (dm) changed(dm);
}

// ───────────── „Zgłoś” ─────────────
function report(mc, body, now = Date.now()) {
  const room = mine(mc, body.room);
  const list = store.messages(room.id).filter((m) => m.i > room.members[mc].from);
  const at = list.findIndex((m) => m.i === body.id);
  const m = list[at];
  if (!m || m.s || m.d) throw problem(404, 'Tej wiadomości już nie ma.');
  if (m.b === mc) throw problem(400, 'To Twoja własna wiadomość – możesz ją usunąć.');
  if (!Object.hasOwn(REPORT_REASONS, body.reason)) throw problem(400, 'Wybierz, co jest nie tak z tą wiadomością.');
  const { reports } = store.data();
  if (reports.some((r) => r.message.id === m.i && r.by === mc)) return { already: true };
  if (tooFast('report', mc, 10, 86_400_000, now)) throw problem(429, 'Dziś to już wszystkie zgłoszenia – resztę opisz nam w tickecie na Discordzie.');
  const copy = (x) => ({ id: x.i, by: x.b, name: nameOf(x.b), at: x.t, text: x.d ? '' : x.x ?? '', ...(x.d && { deleted: true }), ...(x.j && { join: x.j.server }) });
  const entry = {
    id: crypto.randomBytes(5).toString('hex'), at: now, by: mc, byName: nameOf(mc), room: room.id, kind: room.kind, group: room.kind === 'group' ? room.name : '', reason: body.reason,
    note: community().line(body.note, 200), message: copy(m), before: list.slice(Math.max(0, at - REPORT_CONTEXT), at).filter((x) => !x.s).map(copy), state: 'new',
  };
  reports.unshift(entry);
  reports.splice(REPORTS_MAX);
  store.touch();
  return { already: false, entry };
}

// ───────────── The routes ─────────────
const ROUTES = { chat: ['GET', 'POST'], 'chat/room': ['GET'] };
const noStore = { 'cache-control': 'no-store' };

/** ctx: { send, fail, limited, jsonBody, who(req) → { mc } | null, reported(entry) }. */
async function api(route, req, res, url, method, ctx) {
  if (!ROUTES[route].includes(method)) return ctx.fail(res, 405, 'Niedozwolona metoda');
  if (ctx.limited(req, 'launcher-chat', 1200)) return ctx.fail(res, 429, SLOW_DOWN); // (many players can share one address)
  const session = ctx.who(req);
  if (!session) return ctx.fail(res, 401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  const { mc } = session;
  const ok = (body) => ctx.send(res, 200, body, noStore);
  if (route === 'chat/room') {
    const room = mine(mc, url.searchParams.get('id'));
    const before = Number(url.searchParams.get('before')) || Infinity;
    const list = store.messages(room.id).filter((m) => m.i < before && m.i > room.members[mc].from);
    const people = new Set();
    const messages = list.slice(-PAGE).map((m) => messageFor(m, mc, people));
    return ok({ id: room.id, messages, more: list.length > PAGE, people: names(people) });
  }
  if (method === 'GET') {
    const gifts = lastGift(mc); // („Daj graczom”: a present for this account – the launcher then asks for it at once)
    if (isOff(mc)) return ok({ rev: store.data().rev, reset: false, off: true, ids: [], rooms: [], people: {}, typing: [], blocks: [], ban: null, gifts, release: release() });
    const since = Math.max(0, Math.floor(Number(url.searchParams.get('since')) || 0));
    const wait = Math.min(WAIT_MAX, Math.max(0, Number(url.searchParams.get('wait')) || 0));
    const heard = url.searchParams.has('pings') ? Math.max(0, Math.floor(Number(url.searchParams.get('pings')) || 0)) : null; // (a game that knows pings)
    if (heard !== null) pings.heard(mc);
    let answer = news(mc, since);
    if (!answer && wait && !(heard !== null && pings.since(mc, heard).length)) {
      await waitFor(mc, wait * 1000, res, { pings: heard !== null });
      if (res.destroyed) return undefined;
      if (isOff(mc)) return api(route, req, res, url, method, ctx); // switched off meanwhile, on another device
    }
    const marks = heard === null ? [] : pings.since(mc, heard);
    return ok({ ...(answer ?? news(mc, since, Date.now(), { always: true })), gifts: lastGift(mc), release: release(), ...(marks.length && { pings: marks }) });
  }
  const now = Date.now();
  const body = await ctx.jsonBody(req, 8 * 1024);
  const people = new Set();
  const roomOut = (room) => ({ room: roomFor(room, mc, people, now), people: names(people) });
  if (body.action === undefined) {
    const { room, message } = send(mc, body, now);
    if (room.members[mc].hidden) room.members[mc].hidden = 0;
    return ok({ message: messageFor(message, mc, people), ...roomOut(room) });
  }
  switch (body.action) {
    case 'ping': {
      if (community().blocked(mc)) throw problem(403, banText(mc, now));
      const { id, to } = pings.send(mc, body, Object.keys(friendsOf(mc)).filter((f) => areFriends(f, mc) && !hasBlocked(mc, f) && !hasBlocked(f, mc) && !isOff(f)), now);
      wakeGames(to);
      return ok({ ok: true, id, to: to.length });
    }
    case 'group':
      return ok(roomOut(createGroup(mc, body, now)));
    case 'edit':
      return ok(roomOut(editGroup(mc, body, now)));
    case 'add':
      return ok(roomOut(addToGroup(mc, body, now)));
    case 'kick': {
      const room = groupOf(mc, body.room, { owner: true });
      const other = String(body.mc ?? '').toLowerCase();
      if (other === mc || !Object.hasOwn(room.members, other)) throw problem(400, 'Tej osoby nie ma w grupie.');
      outOfGroup(room, other, now, { by: mc });
      return ok(roomOut(room));
    }
    case 'leave':
      outOfGroup(groupOf(mc, body.room), mc, now);
      return ok({ ok: true });
    case 'close':
      closeGroup(mc, body.room);
      return ok({ ok: true });
    case 'mute': {
      const room = mine(mc, body.room);
      own(room, mc, { mute: body.on === true });
      return ok(roomOut(room));
    }
    case 'hide': {
      const room = mine(mc, body.room);
      if (room.kind !== 'dm') throw problem(400, 'Z grupy możesz wyjść.');
      own(room, mc, { hidden: room.last?.i ?? store.data().rev, unread: 0 });
      listChanged([mc], store.data().rev);
      return ok({ ok: true });
    }
    case 'read':
      return ok(roomOut(markRead(mc, body)));
    case 'typing': {
      const room = mine(mc, body.room);
      if (whyNot(room, mc, now) || tooFast('typing', mc, 1, TYPING_GAP_MS, now)) return ok({ ok: true });
      typing.set(room.id, (typing.get(room.id) ?? new Map()).set(mc, now + TYPING_MS));
      wake(Object.keys(room.members).filter((m) => m !== mc));
      return ok({ ok: true });
    }
    case 'delete':
      return ok(roomOut(removeMessage(mc, body)));
    case 'switch':
      setOff(mc, body.on !== true, now);
      return ok({ ok: true, off: isOff(mc) });
    case 'block':
    case 'unblock':
      setBlock(mc, String(body.mc ?? '').toLowerCase(), body.action === 'block', now);
      return ok({ ok: true, blocks: Object.keys(blocksOf(mc)) });
    case 'report': {
      const { already, entry } = report(mc, body, now);
      if (entry) await Promise.resolve(ctx.reported?.(entry)).catch(() => null); // the team hears about it on Discord
      return ok({ ok: true, already });
    }
    default:
      return ctx.fail(res, 400, 'Nieznana akcja.');
  }
}

// ───────────── The admin panel ─────────────
/** Only numbers – never what anybody wrote. */
function overview(now = Date.now()) {
  const { rooms, bans, reports } = store.data();
  const all = Object.values(rooms);
  const day = now - 86_400_000;
  return {
    talks: all.filter((r) => r.kind === 'dm').length, groups: all.filter((r) => r.kind === 'group').length, active: all.filter((r) => (r.last?.t ?? 0) > day).length,
    messages: all.reduce((n, r) => n + (r.count ?? 0), 0), reports: reports.filter((r) => r.state === 'new').length, bans: Object.keys(bans).length, keepDays: store.KEEP_DAYS,
  };
}
const reportList = () => store.data().reports.map((r) => ({ ...r, reasonText: REPORT_REASONS[r.reason] ?? r.reason, ban: store.data().bans[r.message.by] ?? null, name: nameOf(r.message.by) || r.message.name }));
const banList = () => Object.entries(store.data().bans).map(([mc, b]) => ({ mc, name: nameOf(mc), ...b }));
/** days: 0 = for good, null = the ban goes. */
function setBan(mc, days, { by = null, reason = '', now = Date.now() } = {}) {
  if (!MC.test(mc)) throw problem(400, 'Nieprawidłowe konto.');
  const { bans } = store.data();
  if (days === null) delete bans[mc];
  else bans[mc] = { at: now, until: days > 0 ? now + days * 86_400_000 : null, by, reason: community().line(reason, 120) };
  const rev = store.nextRev();
  for (const room of store.roomsOf(mc)) room.members[mc].rev = rev;
  listChanged([mc], rev);
  store.touch();
  wake([mc]);
}
/** A report is settled: { remove (the message goes for everybody), ban (days | 0 | null) } → the report. */
function settle(id, { remove = false, ban = null, by = null, now = Date.now() } = {}) {
  const r = store.data().reports.find((x) => x.id === id);
  if (!r) throw problem(404, 'Tego zgłoszenia już nie ma.');
  if (remove) {
    const room = store.room(r.room);
    const m = room && store.messages(room.id).find((x) => x.i === r.message.id);
    if (m && !m.d) wipe(room, m);
  }
  if (ban !== null) setBan(r.message.by, ban, { by, reason: REPORT_REASONS[r.reason], now });
  Object.assign(r, { state: 'done', doneAt: now, doneBy: by, removed: Boolean(remove), banned: ban });
  store.touch();
  return r;
}

/** Started with the website: the hourly round, and the last write when the bot stops. */
let round = null;
function start() {
  if (round) return;
  store.sweep();
  round = setInterval(() => store.sweep(), 3_600_000);
  round.unref?.();
  process.once('exit', () => {
    try {
      store.flush();
    } catch {
      // (said by the store already)
    }
  });
}

/** For the tests. */
function _reset(opts) {
  store._reset(opts);
  for (const m of [paces, waiters, typing, left]) m.clear();
  pings._reset();
}

module.exports = {
  ROUTES, api, start, news, send, createGroup, setBlock, hasBlocked, friendship, report, overview, reportList, banList, setBan, settle, dmId, cleanJoin, REPORT_REASONS, ICONS, TEXT_MAX, GROUP_MEMBERS, GROUPS_MAX, PAGE,
  WAIT_MAX, nudge, releaseOut, _reset, _waiters: waiters,
};
