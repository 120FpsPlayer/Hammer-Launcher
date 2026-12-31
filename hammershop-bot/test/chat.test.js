'use strict';

// „Czat ze znajomymi” (the owner, 26–27 December: „czat między znajomymi i grupy, w launcherze i w kliencie”) – src/web/chat.js and
// chatstore.js over real HTTP: messages between friends, answers that wait, groups, blocking, reports, 30 days, a restart.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const community = require('../src/web/community');
const chat = require('../src/web/chat');
const chatstore = require('../src/web/chatstore');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const DAY = 86_400_000;
const MC = { Ala: 'a'.repeat(32), Bartek: 'b'.repeat(32), Celina: 'c'.repeat(32), Darek: 'd'.repeat(32), Obcy: 'e'.repeat(32) };
const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
let fakes;
let site;
let base;
let sid = '';
const logs = [];
const reported = [];
const tokens = {};

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: async (t) => logs.push(t), chatReported: (e) => reported.push(e) });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  fakes.state.user = OWNER;
  const first = await realFetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  sid = cookieOf(await realFetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: cookieOf(first, 'hs_oauth') }, redirect: 'manual' }), 'hs_sid');
});
test.after(() => {
  chat._reset({ wipe: true });
  site?.closeAllConnections?.();
  site?.close();
  fakes?.server.close();
});

/** A clean start: Ala is friends with everybody but Obcy; Bartek and Celina do not know each other. */
function reset() {
  chat._reset({ wipe: true });
  webStore.communityPart('friends', () => ({}));
  for (const key of ['friends', 'players', 'blocked']) {
    const part = webStore.communityPart(key, () => ({}));
    for (const k of Object.keys(part)) delete part[k];
  }
  for (const [name, mc] of Object.entries(MC)) tokens[name] = sessions.issue({ mc, name }).session;
  for (const other of ['Bartek', 'Celina', 'Darek']) befriend('Ala', other);
  reported.length = 0;
}
function befriend(a, b) {
  const all = webStore.communityPart('friends', () => ({}));
  for (const [x, y] of [[a, b], [b, a]]) {
    all[MC[x]] ??= { friends: {}, incoming: {}, outgoing: {} };
    all[MC[x]].friends[MC[y]] = 1;
  }
}
async function call(name, method, route, body, opts = {}) {
  const res = await realFetch(`${base}/api/launcher/${route}`, { method, headers: { 'x-hammer-session': tokens[name], ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }), ...opts });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const post = (name, body) => call(name, 'POST', 'chat', body);
const sync = async (name, since = 0, wait = 0) => (await call(name, 'GET', `chat?since=${since}&wait=${wait}`)).body;
async function admin(method, route, body) {
  const res = await realFetch(`${base}/api/admin/${route}`, { method, headers: { cookie: sid, origin: base, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

test('two friends write to each other: the answer waits and is there at once, unread is counted, read on one device is read on the other', async () => {
  reset();
  const start = await sync('Bartek');
  assert.deepEqual([start.rooms, start.ids, start.limits], [[], [], { text: 500, members: 20, days: 30 }]);
  // Bartek's launcher waits; Ala writes
  const waiting = sync('Bartek', start.rev, 20);
  await new Promise((r) => setTimeout(r, 60));
  const at = Date.now();
  const sent = await post('Ala', { to: MC.Bartek, text: '  hej!\u202e  \n\n\n\n gramy?  ', nonce: 'abc123xyz' });
  assert.equal(sent.status, 200);
  assert.deepEqual([sent.body.message.text, sent.body.message.nonce, sent.body.room.kind, sent.body.room.unread], ['hej! \n\n gramy?', 'abc123xyz', 'dm', 0]);
  const got = await waiting;
  assert.ok(Date.now() - at < 1500, 'at once, not after the wait');
  const [room] = got.rooms;
  assert.deepEqual([room.unread, room.can, room.messages.length, room.messages[0].by, room.messages[0].nonce, got.people[MC.Ala]], [1, true, 1, MC.Ala, undefined, 'Ala']);
  assert.ok(got.rev > start.rev);
  // sent again because the answer got lost: one message
  const again = await post('Ala', { to: MC.Bartek, text: 'hej!', nonce: 'abc123xyz' });
  assert.equal(again.body.message.id, sent.body.message.id);
  // read in the launcher → the game of the same account hears it
  const game = sync('Bartek', got.rev, 20);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal((await post('Bartek', { action: 'read', room: room.id, upTo: room.messages[0].id })).body.room.unread, 0);
  assert.equal((await game).rooms[0].unread, 0);
  // an answer, and the history a page at a time
  for (let i = 0; i < 3; i += 1) await post('Bartek', { room: room.id, text: `odp ${i}` });
  const page = await call('Ala', 'GET', `chat/room?id=${room.id}`);
  assert.deepEqual([page.body.messages.map((m) => m.text), page.body.more], [['hej! \n\n gramy?', 'odp 0', 'odp 1', 'odp 2'], false]);
  assert.equal((await sync('Ala')).rooms[0].unread, 3);
  // „pisze…”
  const typing = sync('Ala', (await sync('Ala')).rev, 20);
  await new Promise((r) => setTimeout(r, 40));
  await post('Bartek', { action: 'typing', room: room.id });
  assert.deepEqual((await typing).typing, [{ room: room.id, mc: MC.Bartek }]);
  // nothing new: the answer says so and lists what there is
  const quiet = await sync('Ala', (await sync('Ala')).rev);
  assert.deepEqual([quiet.rooms, quiet.ids], [[], [room.id]]);
});

test('only friends: a stranger is refused, a friend removed can no longer be written to, a conversation is nobody else’s', async () => {
  reset();
  assert.equal((await post('Obcy', { to: MC.Ala, text: 'hej' })).status, 403);
  assert.equal((await post('Bartek', { to: MC.Celina, text: 'hej' })).status, 403);
  const { room } = (await post('Ala', { to: MC.Bartek, text: 'tajne' })).body;
  for (const [method, route, body] of [['GET', `chat/room?id=${room.id}`], ['POST', 'chat', { room: room.id, text: 'x' }], ['POST', 'chat', { action: 'read', room: room.id }], ['POST', 'chat', { action: 'report', room: room.id, id: 1, reason: 'spam' }]]) {
    const r = await call('Celina', method, route, body);
    assert.equal(r.status, 404, `${method} ${route}`);
    assert.doesNotMatch(JSON.stringify(r.body), /tajne/);
  }
  assert.equal((await realFetch(`${base}/api/launcher/chat`)).status, 401);
  // no longer friends: the old messages stay, writing does not work – until they are friends again
  await call('Bartek', 'POST', 'friends', { action: 'remove', mc: MC.Ala });
  const seen = (await sync('Ala')).rooms[0];
  assert.deepEqual([seen.can, /Nie jesteście już znajomymi/.test(seen.why)], [false, true]);
  assert.equal((await post('Ala', { room: room.id, text: 'halo' })).status, 403);
  await call('Bartek', 'POST', 'friends', { name: 'Ala' });
  await call('Ala', 'POST', 'friends', { action: 'accept', mc: MC.Bartek });
  assert.equal((await post('Ala', { room: room.id, text: 'halo' })).status, 200);
  // what makes no message
  for (const [body, why] of [[{ to: MC.Bartek, text: '   ' }, /Napisz coś/], [{ to: MC.Bartek, text: 'x'.repeat(501) }, /500 znaków/], [{ to: MC.Ala, text: 'x' }, /Nieprawidłowe/], [{ to: MC.Bartek, text: 'darmowe https://discord-gifts.ru/abc' }, /oszustwo/]]) {
    const r = await post('Ala', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.error, why);
  }
  assert.equal((await post('Ala', { to: MC.Bartek, text: 'https://discord.gift/abc i https://hammerclient.com' })).status, 200, 'the real ones pass');
  // too fast
  const many = await Promise.all(Array.from({ length: 14 }, (_, i) => post('Ala', { to: MC.Bartek, text: `s${i}` })));
  assert.ok(many.some((r) => r.status === 429));
});

test('„Zagraj ze mną” goes as a button with the server and the version – never an address of a home network', async () => {
  reset();
  const ok = await post('Ala', { to: MC.Bartek, text: '', join: { server: 'MC.Przyklad.PL:25570', version: '1.21.8', loader: 'fabric', name: 'Nasz świat', world: true } });
  assert.deepEqual(ok.body.message.join, { server: 'mc.przyklad.pl:25570', version: '1.21.8', loader: 'fabric', name: 'Nasz świat', world: true });
  for (const server of ['192.168.0.5', '127.0.0.1:25565', 'localhost', 'javascript:alert(1)', '']) assert.equal((await post('Ala', { to: MC.Bartek, text: '', join: { server } })).status, 400, server);
});

test('a group: the owner adds friends, everybody writes, a newcomer sees only what came after, kicked and left are out at once', async () => {
  reset();
  const made = await post('Ala', { action: 'group', name: ' Ekipa  z klasy ', icon: 'crown', members: [MC.Bartek, MC.Celina] });
  assert.equal(made.status, 200);
  const { room } = made.body;
  assert.deepEqual([room.name, room.icon, room.owner, room.members.length], ['Ekipa z klasy', 'crown', MC.Ala, 3]);
  await post('Bartek', { room: room.id, text: 'cześć wszystkim' });
  const c = (await sync('Celina')).rooms[0];
  assert.deepEqual([c.kind, c.unread, c.last.text], ['group', 1, 'cześć wszystkim'], 'Celina and Bartek are not friends – in the group they talk');
  // only the owner changes it, only with their own friends
  assert.equal((await post('Bartek', { action: 'add', room: room.id, mc: MC.Darek })).status, 403);
  assert.equal((await post('Ala', { action: 'add', room: room.id, mc: MC.Obcy })).status, 403);
  assert.equal((await post('Ala', { action: 'add', room: room.id, mc: MC.Darek })).status, 200);
  const darek = await call('Darek', 'GET', `chat/room?id=${room.id}`);
  assert.deepEqual(darek.body.messages.map((m) => [m.text, m.sys?.kind]), [['', 'add']], 'not what was said before');
  assert.equal((await post('Ala', { action: 'edit', room: room.id, name: 'Ekipa', icon: 'fire' })).body.room.icon, 'fire');
  // kicked: their launcher hears it at once
  const rev = (await sync('Celina')).rev;
  const waiting = sync('Celina', rev, 20);
  await new Promise((r) => setTimeout(r, 40));
  await post('Ala', { action: 'kick', room: room.id, mc: MC.Celina });
  assert.deepEqual((await waiting).ids, []);
  assert.equal((await post('Celina', { room: room.id, text: 'halo' })).status, 404);
  // the owner leaves: the one who has been there longest takes it
  await post('Ala', { action: 'leave', room: room.id });
  const left = (await sync('Bartek')).rooms[0];
  assert.deepEqual([left.owner, left.members.length], [MC.Bartek, 2]);
  assert.equal((await post('Bartek', { action: 'close', room: room.id })).status, 200);
  assert.deepEqual((await sync('Darek')).ids, []);
  assert.equal(chatstore.room(room.id), null);
  // what a group needs
  for (const [body, why] of [[{ name: 'x', members: [MC.Bartek] }, /nazwę/], [{ name: 'Pusta', members: [] }, /chociaż jednego/], [{ name: 'Obcy', members: [MC.Obcy] }, /tylko swoich znajomych/]]) {
    const r = await post('Ala', { action: 'group', ...body });
    assert.ok(r.status >= 400);
    assert.match(r.body.error, why);
  }
});

test('muted, taken off the list, a message taken back – each for whom it should be', async () => {
  reset();
  const { room, message } = (await post('Ala', { to: MC.Bartek, text: 'ups, nie to' })).body;
  assert.equal((await post('Bartek', { action: 'mute', room: room.id, on: true })).body.room.muted, true);
  assert.equal((await sync('Ala')).rooms[0].muted, false);
  assert.equal((await post('Bartek', { action: 'delete', room: room.id, id: message.id })).status, 403, 'not somebody else’s');
  const rev = (await sync('Bartek')).rev;
  await post('Ala', { action: 'delete', room: room.id, id: message.id });
  const seen = (await sync('Bartek', rev)).rooms[0];
  assert.deepEqual(seen.messages.map((m) => [m.id, m.text, m.deleted]), [[message.id, '', true]], 'the change comes like a new message');
  chatstore.flush();
  assert.doesNotMatch(fs.readFileSync(path.join(db.dataDir, 'chat', `${room.id}.json`), 'utf8') + fs.readFileSync(path.join(db.dataDir, 'chat', 'index.json'), 'utf8'), /nie to/, 'gone from the disk too');
  await post('Bartek', { action: 'hide', room: room.id });
  assert.deepEqual((await sync('Bartek')).ids, []);
  await post('Ala', { to: MC.Bartek, text: 'jesteś?' });
  assert.equal((await sync('Bartek')).rooms[0].unread, 1, 'back with the next message');
});

test('blocking: no longer friends, no invitation comes through, in a group their messages are not shown', async () => {
  reset();
  await post('Ala', { to: MC.Bartek, text: 'x' });
  const { room } = (await post('Ala', { action: 'group', name: 'Ekipa', members: [MC.Bartek, MC.Celina] })).body;
  assert.deepEqual((await post('Bartek', { action: 'block', mc: MC.Ala })).body.blocks, [MC.Ala]);
  assert.equal(community.friendCount(MC.Bartek), 0);
  const invite = await call('Ala', 'POST', 'friends', { name: 'Bartek' });
  assert.deepEqual([invite.status, invite.body.error], [403, 'Tego gracza nie możesz teraz zaprosić.']);
  assert.equal((await post('Ala', { to: MC.Bartek, text: 'halo?' })).status, 403);
  await post('Ala', { room: room.id, text: 'do wszystkich' });
  const list = (await sync('Bartek')).rooms.find((r) => r.id === room.id);
  assert.deepEqual([list.unread, list.last.text, list.last.blocked], [0, '', true]);
  assert.equal((await sync('Celina')).rooms[0].last.text, 'do wszystkich');
  // a blocked owner cannot put one into a new group
  assert.equal((await post('Ala', { action: 'group', name: 'Znowu', members: [MC.Bartek] })).status, 403);
  await post('Bartek', { action: 'unblock', mc: MC.Ala });
  assert.equal((await call('Ala', 'POST', 'friends', { name: 'Bartek' })).body.state, 'sent');
});

test('the whole chat off: nobody writes to that account, it is told so at once, and on again everything is there', async () => {
  reset();
  const { room } = (await post('Ala', { to: MC.Bartek, text: 'przed' })).body;
  const waiting = sync('Ala', (await sync('Ala')).rev, 20);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal((await post('Bartek', { action: 'switch', on: false })).body.off, true);
  assert.deepEqual([(await waiting).rooms[0].can, (await sync('Ala')).rooms[0].why], [false, 'Ta osoba ma wyłączony czat.']);
  assert.deepEqual([(await sync('Bartek')).off, (await sync('Bartek', 5, 20)).rooms], [true, []], 'no waiting with the chat off');
  for (const body of [{ to: MC.Bartek, text: 'halo' }, { room: room.id, text: 'halo' }, { action: 'group', name: 'Ekipa', members: [MC.Bartek] }]) assert.equal((await post('Ala', body)).status, 403);
  assert.equal((await post('Bartek', { room: room.id, text: 'x' })).status, 403);
  await post('Bartek', { action: 'switch', on: true });
  assert.equal((await sync('Bartek')).rooms[0].last.text, 'przed');
  assert.equal((await post('Ala', { room: room.id, text: 'jesteś?' })).status, 200);
});

test('a report: the team sees that message and the few before it, nothing else – and can keep the author off the chat', async () => {
  reset();
  const { room } = (await post('Ala', { to: MC.Bartek, text: 'pierwsza' })).body;
  for (let i = 0; i < 6; i += 1) await post('Bartek', { room: room.id, text: `zwykła ${i}` });
  chat._reset(); // (the pace of the test itself)
  const bad = (await post('Bartek', { room: room.id, text: 'coś brzydkiego' })).body.message;
  assert.equal((await post('Bartek', { action: 'report', room: room.id, id: bad.id, reason: 'spam' })).status, 400, 'not one’s own');
  assert.equal((await post('Ala', { action: 'report', room: room.id, id: bad.id, reason: 'x' })).status, 400);
  assert.deepEqual((await post('Ala', { action: 'report', room: room.id, id: bad.id, reason: 'obraza', note: 'już drugi raz' })).body, { ok: true, already: false });
  assert.equal((await post('Ala', { action: 'report', room: room.id, id: bad.id, reason: 'obraza' })).body.already, true);
  assert.equal(reported.length, 1);
  const tab = (await admin('GET', 'community/chat')).body;
  assert.deepEqual([tab.overview.reports, tab.items.length, tab.items[0].message.text, tab.items[0].name, tab.items[0].before.length], [1, 1, 'coś brzydkiego', 'Bartek', 5]);
  assert.doesNotMatch(JSON.stringify(tab), /pierwsza/, 'only the five before it');
  assert.equal((await admin('GET', 'community/summary')).body.chat.reports, 1);
  // off the chat for a week, the message gone for both
  const done = await admin('PUT', `community/chat/${tab.items[0].id}`, { remove: true, ban: 7 });
  assert.deepEqual([done.status, done.body.overview.reports, done.body.bans[0].name], [200, 0, 'Bartek']);
  assert.match(logs.at(-1), /^🚩 Czat: zgłoszenie na `Bartek` – wiadomość usunięta, blokada pisania na 7 dni/);
  const refused = await post('Bartek', { room: room.id, text: 'halo' });
  assert.deepEqual([refused.status, /Nie możesz teraz pisać na czacie do \d+/.test(refused.body.error)], [403, true]);
  assert.match((await sync('Bartek')).ban, /Nie możesz teraz pisać/);
  assert.equal((await sync('Ala')).rooms[0].last.deleted, true);
  await admin('PUT', `community/chatban/${MC.Bartek}`, { days: null });
  assert.equal((await post('Bartek', { room: room.id, text: 'już dobrze' })).status, 200);
  // the team cannot read a conversation: there is no such route
  assert.equal((await admin('GET', `community/chat/${room.id}`)).status, 404);
});

test('a restart keeps everything and nobody waits for a number that will not come; after 30 days messages are gone from the disk', async () => {
  reset();
  const { room } = (await post('Ala', { to: MC.Bartek, text: 'stara' })).body;
  const before = await sync('Bartek');
  chat._reset(); // (written, forgotten, read again)
  const after = await sync('Bartek');
  assert.ok(after.rev > before.rev);
  assert.deepEqual([after.rooms[0].last.text, after.rooms[0].unread], ['stara', 1]);
  // a client that knows a higher number than the website (the last seconds were lost) starts over
  assert.equal((await sync('Bartek', after.rev + 5000)).reset, true);
  const file = path.join(db.dataDir, 'chat', `${room.id}.json`);
  const day31 = Date.now() + 31 * DAY;
  chatstore.messages(room.id).push({ i: chatstore.nextRev(), b: MC.Bartek, t: day31 - DAY, x: 'nowa' });
  assert.equal(chatstore.sweep(day31), 1);
  chatstore.flush();
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).messages.map((m) => m.x), ['nowa']);
  chatstore.sweep(day31 + 31 * DAY);
  assert.equal(chatstore.room(room.id), null);
  assert.equal(fs.existsSync(file), false, 'a conversation with nothing left goes with its file');
});

test('a launcher that goes away leaves nobody waiting; a session waits in at most a few places', async () => {
  reset();
  const { rev } = await sync('Ala');
  const quit = new AbortController();
  const p = realFetch(`${base}/api/launcher/chat?since=${rev}&wait=25`, { headers: { 'x-hammer-session': tokens.Ala }, signal: quit.signal }).catch(() => null);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(chat._waiters.get(MC.Ala)?.size, 1);
  quit.abort();
  await p;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(chat._waiters.has(MC.Ala), false);
  const many = Array.from({ length: 9 }, () => sync('Ala', rev, 2));
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(chat._waiters.get(MC.Ala).size <= 6);
  await Promise.all(many);
});

test('a new version of the launcher: everybody who waits hears it at once, everybody else with one word a minute (GET release)', async () => {
  reset();
  const release = (version) => webStore.saveRelease({ version, file: `Hammer-Launcher-Setup-${version}.exe`, size: 1, sha512: 'x', at: Date.now(), notes: '' });
  const word = async () => (await realFetch(`${base}/api/launcher/release`)).json();
  assert.deepEqual(await word(), { version: null });
  const start = await sync('Ala');
  assert.equal(start.release, null);
  const waiting = [sync('Ala', start.rev, 20), sync('Obcy', (await sync('Obcy')).rev, 20)];
  await new Promise((r) => setTimeout(r, 60));
  const at = Date.now();
  release('9.0.1');
  require('../src/web/releases').makeCurrentRelease('9.0.1');
  assert.deepEqual((await Promise.all(waiting)).map((a) => a.release), ['9.0.1', '9.0.1']);
  assert.ok(Date.now() - at < 1500, 'at once');
  assert.deepEqual(await word(), { version: '9.0.1' });
  assert.equal((await realFetch(`${base}/api/launcher/release`, { method: 'POST' })).status, 405);
  webStore.setCurrentRelease(null);
  webStore.removeRelease('9.0.1');
});

test('a present („Daj graczom”): the launcher that waits hears of it at once – and only the one it is for', async () => {
  reset();
  const drops = require('../src/web/drops');
  delete require('../src/web/store').shop(true).drops;
  const start = await sync('Ala');
  assert.equal(start.gifts, null);
  const asked = Date.now();
  const waiting = [sync('Ala', start.rev, 20), sync('Bartek', start.rev, 1)];
  await new Promise((r) => setTimeout(r, 80));
  const { drop } = await drops.create({ parts: [{ type: 'hammers', amount: 10 }], who: { type: 'nicks' }, notify: { title: 'Hej!' } }, { accounts: [{ mc: MC.Ala, name: 'Ala' }] });
  chat.nudge(Object.keys(drop.got));
  const [ala, bartek] = await Promise.all(waiting);
  assert.equal(ala.gifts, drop.got[MC.Ala].at);
  assert.ok(Date.now() - asked < 5000, 'not after 20 seconds');
  assert.deepEqual([ala.rev, ala.rooms, ala.reset], [start.rev, [], false], 'the conversations are as they were');
  assert.equal(bartek.gifts, null);
});

test('pingi (30 December): a mark goes to friends whose games listen – at once, only there, and it is gone after a moment', async () => {
  reset();
  const pings = require('../src/web/pings');
  const place = 'ab'.repeat(16);
  const mark = { action: 'ping', kind: 'danger', place, x: 120.46, y: 64, z: -8.1 };
  const start = await sync('Bartek');
  // nobody plays: it goes to nobody, and a launcher that waits is left alone
  const launcher = sync('Bartek', start.rev, 1);
  await new Promise((r) => setTimeout(r, 40));
  const alone = await post('Ala', mark);
  assert.deepEqual([alone.status, alone.body.to], [200, 0]);
  assert.equal((await launcher).pings, undefined);
  // Bartek's game listens; so does the game of somebody who is no friend, and of one who blocked Ala
  chat.setBlock(MC.Darek, MC.Ala, true);
  const listen = (name, id = 0, wait = 20) => call(name, 'GET', `chat?since=${start.rev}&wait=${wait}&pings=${id}`).then((r) => r.body);
  const asked = Date.now();
  const games = [listen('Bartek'), listen('Obcy', 0, 1), listen('Darek', 0, 1)];
  await new Promise((r) => setTimeout(r, pings.GAP_MS));
  const sent = await post('Ala', mark);
  assert.equal(sent.body.to, 1);
  const [bartek, stranger, blocked] = await Promise.all(games);
  assert.ok(Date.now() - asked < 5000);
  const [got] = bartek.pings;
  assert.deepEqual([got.id, got.by, got.kind, got.place, got.x, got.y, got.z], [sent.body.id, MC.Ala, 'danger', place, 120.5, 64, -8.1]);
  assert.ok(got.ago >= 0 && got.ago < 2000);
  assert.deepEqual([stranger.pings, blocked.pings], [undefined, undefined]);
  // heard once; one that came between two questions is not lost
  assert.equal((await listen('Bartek', got.id, 0)).pings, undefined);
  await new Promise((r) => setTimeout(r, pings.GAP_MS));
  const next = await post('Ala', { ...mark, kind: 'here' });
  assert.deepEqual((await listen('Bartek', got.id, 20)).pings.map((p) => p.id), [next.body.id]);
  assert.deepEqual(pings.since(MC.Bartek, 0, Date.now() + pings.LIFE_MS + 1), [], 'nothing is kept');
  // what makes no sense, and too many
  for (const bad of [{ kind: 'atak' }, { place: 'mc.example.com' }, { x: 'tu' }, { x: 1e12 }]) assert.ok([400, 429].includes((await post('Ala', { ...mark, ...bad })).status), JSON.stringify(bad));
  const many = [];
  for (let i = 0; i < 3; i += 1) many.push((await post('Ala', mark)).status);
  assert.ok(many.includes(429));
});
