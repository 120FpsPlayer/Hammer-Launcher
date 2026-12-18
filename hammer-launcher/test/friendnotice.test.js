'use strict';

/* „Znajomy wszedł do gry” (src/main/friendnotice.js): who just started playing, from two friends lists in a row – never
   from the first list, at most one note per friend every few minutes, several friends in one note. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { friendsStarted, friendNote, COOLDOWN_MS } = require('../src/main/friendnotice');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');

const friend = (mc, name, status = 'offline', extra = {}) => ({ mc, name, status, server: '', hosting: null, ...extra });

test('settings: the note is on by default and kept as a yes / no', () => {
  assert.equal(DEFAULT_SETTINGS.friendNotify, true);
  assert.equal(sanitize({ friendNotify: false }).friendNotify, false);
  assert.equal(sanitize({ friendNotify: 1 }).friendNotify, true);
});

test('the first list after start announces nobody – friends already playing are not news', () => {
  const list = [friend('a', 'Ala', 'playing', { server: 'mc.example.net' }), friend('b', 'Bartek', 'online')];
  assert.deepEqual(friendsStarted(null, list, new Map(), { now: 1000 }).started, []);
  // and a friend who keeps playing is not announced on the next list either
  assert.deepEqual(friendsStarted(list, list, new Map(), { now: 2000 }).started, []);
});

test('not playing → playing is announced once, with where they play', () => {
  const before = [friend('a', 'Ala', 'online'), friend('b', 'Bartek', 'offline')];
  const after = [friend('a', 'Ala', 'playing', { server: 'mc.example.net' }), friend('b', 'Bartek', 'offline')];
  const { started, noted } = friendsStarted(before, after, new Map(), { now: 5000 });
  assert.deepEqual(started, [{ mc: 'a', name: 'Ala', place: { kind: 'server', address: 'mc.example.net' } }]);
  assert.equal(noted.get('a'), 5000);
});

test('a friend not on the list before is not announced (just added, or the list came back empty for a moment)', () => {
  const after = [friend('a', 'Ala', 'playing', { server: 'mc.example.net' })];
  assert.deepEqual(friendsStarted([], after, new Map(), { now: 1 }).started, []);
  assert.deepEqual(friendsStarted([friend('x', 'X')], after, new Map(), { now: 1 }).started, []);
});

test('cooldown: one note per friend every few minutes, then again', () => {
  const off = [friend('a', 'Ala', 'online')];
  const on = [friend('a', 'Ala', 'playing')];
  let noted = friendsStarted(off, on, new Map(), { now: 0 }).noted;
  // the game restarts a minute later – not told again
  const again = friendsStarted(off, on, noted, { now: 60_000 });
  assert.deepEqual(again.started, []);
  noted = again.noted;
  // after the cooldown it is news again
  assert.equal(friendsStarted(off, on, noted, { now: COOLDOWN_MS + 1 }).started.length, 1);
  // the map does not grow for ever
  const old = new Map([['z', 0]]);
  assert.equal(friendsStarted([], [], old, { now: COOLDOWN_MS * 7 }).noted.has('z'), false);
  assert.equal(old.has('z'), true, 'the map given is not changed');
});

test('friendNote: one friend on a server or in a world – a join; several – one note; no place – Znajomi', () => {
  assert.deepEqual(friendNote([{ mc: 'a', name: 'Ala', place: { kind: 'server', address: 'mc.example.net' } }]), { title: 'Ala gra teraz', body: 'Gra na mc.example.net. Kliknij, żeby dołączyć.', join: 'a' });
  assert.deepEqual(friendNote([{ mc: 'a', name: 'Ala', place: { kind: 'world', name: 'Wyspa', domain: 'x.e4mc.link' } }]), { title: 'Ala gra teraz', body: 'Gra w świecie „Wyspa”. Kliknij, żeby dołączyć.', join: 'a' });
  assert.equal(friendNote([{ mc: 'a', name: 'Ala', place: { kind: 'world', name: '', domain: 'x.e4mc.link' } }]).body, 'Gra w świecie dla znajomych. Kliknij, żeby dołączyć.');
  assert.deepEqual(friendNote([{ mc: 'a', name: 'Ala', place: null }]), { title: 'Ala gra teraz', body: 'Kliknij, żeby zobaczyć znajomych.', join: null });
  const many = friendNote(['Ala', 'Bartek', 'Celina', 'Darek', 'Ela'].map((name, i) => ({ mc: String(i), name, place: null })));
  assert.deepEqual(many, { title: 'Znajomi grają teraz', body: 'Ala, Bartek, Celina i 2 więcej – kliknij, żeby zobaczyć znajomych.', join: null });
  assert.equal(friendNote([]), null);
});

test('a friend whose launcher sends only the game version: the note offers „Dołącz do gry” with the version', () => {
  const before = [friend('k', 'Kuba', 'online')];
  const after = [friend('k', 'Kuba', 'playing', { version: '1.21.8', loader: 'fabric', place: 'hidden' })];
  const { started } = friendsStarted(before, after, new Map(), { now: 7000 });
  assert.deepEqual(started, [{ mc: 'k', name: 'Kuba', place: null, version: '1.21.8' }]);
  assert.deepEqual(friendNote(started), { title: 'Kuba gra teraz', body: 'Gra w Minecrafta 1.21.8. Kliknij, żeby dołączyć.', join: 'k' });
  // a place wins over the version; an older launcher (no version) keeps the old note
  const server = friendsStarted(before, [friend('k', 'Kuba', 'playing', { server: 'mc.example.net', version: '1.21.8' })], new Map(), { now: 7000 }).started;
  assert.equal(friendNote(server).body, 'Gra na mc.example.net. Kliknij, żeby dołączyć.');
  const old = friendsStarted(before, [friend('k', 'Kuba', 'playing')], new Map(), { now: 7000 }).started;
  assert.deepEqual(old, [{ mc: 'k', name: 'Kuba', place: null }]);
  assert.equal(friendNote(old).join, null);
});
