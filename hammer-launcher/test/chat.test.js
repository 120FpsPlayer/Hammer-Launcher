'use strict';

// Czat (src/main/chat.js): one question to the website at a time that waits there for something new, the list that follows it, what
// is told about, and what the window may ask for.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createChat, cleanMessage, cleanRoom, cleanJoin } = require('../src/main/chat');

const ME = '0'.repeat(32);
const ALA = 'a'.repeat(32);
const BARTEK = 'b'.repeat(32);
const DM = `d_${'1'.repeat(16)}`;
const GROUP = `g_${'2'.repeat(16)}`;
const NOW = 1_800_000_000_000;

const msg = (id, by, text, more = {}) => ({ id, by, at: NOW + id, text, ...more });
const dm = (more = {}) => ({ id: DM, kind: 'dm', name: '', icon: '', owner: null, members: [ME, ALA], unread: 0, muted: false, last: null, rev: 1, can: true, ...more });
const answer = (rev, more = {}) => ({ rev, reset: false, ids: [DM], rooms: [], people: { [ME]: 'Ja', [ALA]: 'Ala_Buduje' }, typing: [], blocks: [], ban: null, ...more });

/** A website whose GET answers are given one by one – with none left the question waits, as the real one does. */
function rig({ settings = { friendsOn: true }, account = { id: ME, name: 'Ja' } } = {}) {
  const r = { calls: [], emitted: [], answers: [], waiting: null, slept: [], gifts: 0, settings, account, post: async () => ({}) };
  r.give = async (a) => {
    if (r.waiting) {
      const go = r.waiting;
      r.waiting = null;
      go(a);
    } else r.answers.push(a);
    await new Promise((res) => setImmediate(res));
    await new Promise((res) => setImmediate(res));
  };
  const call = (method, pathname, json, opts) => {
    r.calls.push({ method, pathname, json, opts });
    if (method === 'POST') return r.post(json);
    if (pathname.startsWith('/chat/room')) return r.room(pathname);
    const take = (a) => (a instanceof Error ? Promise.reject(a) : a);
    return r.answers.length ? Promise.resolve(take(r.answers.shift())) : new Promise((res) => (r.waiting = (a) => res(take(a))));
  };
  r.chat = createChat({ call, account: () => r.account, settings: { get: () => r.settings }, emit: (channel, payload) => r.emitted.push([channel, payload]), now: () => NOW, sleep: async (ms) => void r.slept.push(ms), onGift: () => void (r.gifts += 1) });
  r.last = () => r.emitted.filter(([c]) => c === 'chat:update').at(-1)?.[1];
  r.notes = () => r.emitted.filter(([c]) => c === 'chat:note').map(([, p]) => p);
  r.gets = () => r.calls.filter((c) => c.method === 'GET');
  return r;
}

test('a present: the website answers the waiting question with when it was given – told once; an older website says nothing', async () => {
  const r = rig();
  const none = answer(10);
  r.chat.start();
  await r.give({ ...none, gifts: 500 }); // what was given before is known from the start
  assert.equal(r.gifts, 0);
  await r.give({ ...none, gifts: 900 });
  assert.equal(r.gifts, 1);
  await r.give({ ...none, gifts: 900 });
  await r.give({ ...none, gifts: null });
  assert.equal(r.gifts, 1);
  await r.give({ ...none, gifts: 1200 });
  assert.equal(r.gifts, 2);
  // the very first present of an account that never had one
  const fresh = rig();
  fresh.chat.start();
  await fresh.give({ ...none, gifts: null });
  await fresh.give({ ...none, gifts: 7 });
  assert.equal(fresh.gifts, 1);
  const old = rig();
  old.chat.start();
  await old.give(none);
  await old.give(answer(11));
  assert.equal(old.gifts, 0);
});

test('the first answer is the list and tells about nothing; from then on the question waits at the website and a message is there with a note', async () => {
  const r = rig();
  r.chat.start();
  await r.give(answer(10, { rooms: [dm({ unread: 1, last: msg(9, ALA, 'z wczoraj') })], limits: { text: 400, members: 20, days: 30 } }));
  assert.deepEqual(r.gets().map((c) => c.pathname), ['/chat?since=0&wait=0', '/chat?since=10&wait=25']);
  assert.equal(r.gets()[1].opts.timeoutMs, 40_000, 'longer than the website holds it');
  let s = r.last();
  assert.deepEqual([s.on, s.status, s.unread, s.rooms[0].last.text, s.people[ALA], s.limits.text, s.stale], [true, 'on', 1, 'z wczoraj', 'Ala_Buduje', 400, true]);
  assert.deepEqual(r.notes(), []);
  await r.give(answer(11, { rooms: [{ ...dm({ unread: 2, last: msg(11, ALA, 'hej, gramy?') }), messages: [msg(11, ALA, 'hej, gramy?')] }] }));
  s = r.last();
  assert.deepEqual([s.unread, s.fresh[DM].map((m) => m.text), s.stale], [2, ['hej, gramy?'], []]);
  assert.deepEqual(r.notes(), [{ room: DM, mc: ALA, from: 'Ala_Buduje', group: '', text: 'hej, gramy?', join: null, count: 1 }]);
  assert.equal(r.gets().at(-1).pathname, '/chat?since=11&wait=25');
  // one's own message from the game, a muted conversation, a message that only changed: nothing to tell
  await r.give(answer(12, { rooms: [{ ...dm({ last: msg(12, ME, 'z gry') }), messages: [msg(12, ME, 'z gry')] }] }));
  await r.give(answer(13, { rooms: [{ ...dm({ unread: 1, muted: true, last: msg(13, ALA, 'x') }), messages: [msg(13, ALA, 'x')] }] }));
  await r.give(answer(14, { rooms: [{ ...dm({ unread: 1 }), messages: [msg(11, ALA, '', { deleted: true })] }] }));
  assert.equal(r.notes().length, 1);
  assert.equal(r.last().fresh[DM][0].deleted, true);
  r.chat.stop();
});

test('typing, a conversation that is gone, more than one answer holds, a website that starts over', async () => {
  const r = rig();
  r.chat.start();
  await r.give(answer(5, { ids: [DM, GROUP], rooms: [dm(), { ...dm(), id: GROUP, kind: 'group', name: 'Ekipa', icon: 'fire', owner: ALA, members: [ME, ALA, BARTEK] }] }));
  assert.equal(r.last().rooms.length, 2);
  await r.give(answer(5, { ids: [DM, GROUP], typing: [{ room: GROUP, mc: ALA }] }));
  assert.deepEqual(r.last().typing, [{ room: GROUP, mc: ALA, until: NOW + 6000 }]);
  await r.give(answer(6, { ids: [DM] }));
  assert.deepEqual(r.last().rooms.map((x) => x.id), [DM]);
  assert.deepEqual(r.last().typing, []);
  await r.give(answer(90, { rooms: [{ ...dm(), more: true, messages: [msg(80, ALA, 'x')] }] }));
  assert.deepEqual([r.last().stale, r.last().fresh], [[DM], {}]);
  await r.give({ ...answer(3, { rooms: [dm()] }), reset: true });
  assert.equal(r.last().stale, true);
  assert.equal(r.gets().at(-1).pathname, '/chat?since=3&wait=25');
  r.chat.stop();
});

test('off without friends; no internet: again and again more slowly, nothing shown for one lost question', async () => {
  const off = rig({ settings: { friendsOn: false } });
  off.chat.start();
  assert.deepEqual([off.calls.length, off.last().on, off.last().status], [0, false, 'off']);
  const r = rig();
  r.chat.start();
  await r.give(answer(5, { rooms: [dm()] }));
  const lost = Object.assign(new Error('x'), { code: 'offline' });
  await r.give(lost);
  assert.equal(r.last().status, 'on', 'one lost question is nothing to show');
  await r.give(lost);
  assert.equal(r.last().status, 'offline');
  await r.give(lost);
  await r.give(lost);
  await r.give(lost);
  assert.deepEqual(r.slept, [4000, 10_000, 30_000, 60_000, 60_000]);
  await r.give(answer(6, {}));
  assert.equal(r.last().status, 'on');
  await r.give(Object.assign(new Error('Nie ma takiej strony'), { status: 404 })); // a website from before the chat
  assert.deepEqual([r.last().status, r.slept.at(-1)], ['missing', 15 * 60_000]);
  // friends switched off: the list goes, the answer that still comes changes nothing
  r.settings = { friendsOn: false };
  r.chat.start();
  assert.deepEqual([r.last().on, r.last().rooms.length], [false, 0]);
  const n = r.emitted.length;
  await r.give(answer(9, { rooms: [dm()] }));
  assert.equal(r.emitted.length, n);
});

test('the chat off for the account: the website is told and the asking stops; off on another computer is off here too', async () => {
  const r = rig();
  r.chat.start();
  await r.give(answer(5, { rooms: [dm({ unread: 2 })] }));
  await r.chat.setOn(false);
  assert.deepEqual(r.calls.at(-1).json, { action: 'switch', on: false });
  assert.deepEqual([r.last().on, r.last().chatOn, r.last().friendsOn, r.last().rooms, r.last().unread], [false, false, true, [], 0]);
  r.waiting = null;
  const n = r.gets().length;
  await r.chat.setOn(true);
  assert.equal(r.gets().length, n + 1);
  await r.give({ rev: 9, off: true, ids: [], rooms: [] });
  assert.deepEqual([r.last().chatOn, r.gets().length], [false, n + 1], 'no more questions');
  r.chat.wake();
  assert.equal(r.gets().length, n + 2, 'the window came back: a look whether it is on again');
  r.chat.stop();
});

test('another account: its own conversations from the start, the old answer is not mixed in', async () => {
  const r = rig();
  r.chat.start();
  await r.give(answer(50, { rooms: [dm({ unread: 3 })] }));
  const old = r.waiting;
  r.waiting = null;
  r.account = { id: BARTEK, name: 'Bartek' };
  r.chat.start();
  assert.equal(r.gets().at(-1).pathname, '/chat?since=0&wait=0');
  old(answer(51, { rooms: [dm({ unread: 9 })] }));
  await r.give(answer(7, { ids: [], rooms: [] }));
  assert.deepEqual([r.last().me, r.last().rooms, r.last().unread], [BARTEK, [], 0]);
  r.chat.stop();
});

test('sending, the history and the other actions: only what the website knows goes out, the list follows the answer at once', async () => {
  const r = rig();
  r.chat.start();
  await r.give(answer(5, { rooms: [dm()] }));
  r.post = async (json) => ({ message: msg(6, ME, json.text, { nonce: json.nonce, ...(json.join && { join: json.join }) }), room: dm({ last: msg(6, ME, json.text) }), people: {} });
  const sent = await r.chat.send({ to: ALA, text: 'cześć', nonce: 'abcdef123', extra: 1, join: { server: 'MC.Example.com', version: '1.21.8', loader: 'fabric', evil: 1 } });
  assert.deepEqual(r.calls.at(-1).json, { text: 'cześć', nonce: 'abcdef123', to: ALA, join: { server: 'mc.example.com', version: '1.21.8', loader: 'fabric', name: '', world: false } });
  assert.deepEqual([sent.message.text, r.last().rooms[0].last.text, r.last().fresh[DM].length], ['cześć', 'cześć', 1]);
  await assert.rejects(r.chat.send({ to: 'x', text: 'a' }), /Nieprawidłowe konto/);
  await assert.rejects(r.chat.send({ room: '../x', text: 'a' }), /nie ma na Twojej liście/);
  r.room = async (p) => ({ id: DM, messages: [msg(1, ALA, 'a'), { id: 'zły' }, msg(2, ALA, 'b')], more: true, people: {} , p });
  const page = await r.chat.room(DM, 50);
  assert.equal(r.calls.at(-1).pathname, `/chat/room?id=${DM}&before=50`);
  assert.deepEqual([page.messages.length, page.more], [2, true]);
  // actions: a list of known ones, each with its own fields
  r.post = async () => ({ room: dm({ muted: true }), people: {} });
  assert.equal((await r.chat.act('mute', { room: DM, on: true, action: 'close' })).room.muted, true);
  assert.deepEqual(r.calls.at(-1).json, { action: 'mute', room: DM, on: true });
  await assert.rejects(r.chat.act('constructor', {}), /Nieprawidłowa akcja/);
  await assert.rejects(r.chat.act('report', { room: DM, id: 1, reason: 'x' }), /co jest nie tak/);
  r.post = async () => ({ ok: true, blocks: [ALA, 'x'] });
  await r.chat.act('block', { mc: ALA.replace(/^(.{8})/, '$1-') });
  assert.deepEqual([r.calls.at(-1).json, r.last().blocks], [{ action: 'block', mc: ALA }, [ALA]]);
  r.post = async () => ({ ok: true });
  await r.chat.act('leave', { room: DM });
  assert.deepEqual(r.last().rooms, []);
  r.chat.stop();
});

test('what the website says is checked field by field', () => {
  assert.equal(cleanMessage({ id: -1 }), null);
  assert.equal(cleanRoom({ id: 'x' }), null);
  assert.deepEqual(cleanMessage({ id: 3, by: 'x', at: 'y', text: `a\u202eb${'z'.repeat(900)}`, join: { server: 'localhost' }, sys: { kind: 'hack' } }), { id: 3, by: null, at: 0, text: `a b${'z'.repeat(597)}` });
  assert.equal(cleanJoin({ server: 'javascript:alert(1)' }), null);
  assert.deepEqual(cleanRoom({ id: GROUP, kind: 'group', name: ' Ekipa ', icon: '<img>', members: [ME, 'x'], unread: 1e9, can: false, why: 'bo tak' }), { id: GROUP, kind: 'group', name: 'Ekipa', icon: 'users', owner: null, members: [ME], unread: 999, muted: false, last: null, can: false, why: 'bo tak' });
});
