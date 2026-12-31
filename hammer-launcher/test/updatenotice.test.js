'use strict';

/* „Jest nowa aktualizacja” (src/main/updatenotice.js): when the launcher tells the player about its own update, the
   words of the Windows notification and the note for the game's chat (Hammer Client core/UpdateNotice.java). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { updateNotice, noticeText, told, writeGameNotice, GAME_FILE } = require('../src/main/updatenotice');
const { tmpDir } = require('./helpers');

test('updateNotice: found, being downloaded or ready → told, the rest → nothing', () => {
  assert.deepEqual(updateNotice({ status: 'ready', latest: '1.0.4', supported: true, auto: true }), { key: 'ready:1.0.4', version: '1.0.4', ready: true });
  assert.deepEqual(updateNotice({ status: 'available', latest: '1.0.4', supported: true, auto: false }), { key: 'new:1.0.4', version: '1.0.4', ready: false });
  // (the owner, 31 December: told at once, not only when the whole installer is here)
  assert.deepEqual(updateNotice({ status: 'available', latest: '1.0.4', supported: true, auto: true }), { key: 'new:1.0.4', version: '1.0.4', ready: false, loading: true });
  assert.deepEqual(updateNotice({ status: 'downloading', latest: '1.0.4', supported: true, auto: true, percent: 40 }), { key: 'new:1.0.4', version: '1.0.4', ready: false, loading: true });
  for (const status of ['idle', 'checking', 'error']) assert.equal(updateNotice({ status, supported: true }), null, status);
  assert.equal(updateNotice(null), null);
  assert.equal(updateNotice({ status: 'ready', supported: true }), null, 'no version – nothing to name');
  // a build that cannot update itself (a portable copy): the shop's release says there is a newer one
  assert.deepEqual(updateNotice({ status: 'idle', supported: false, release: { version: '1.0.4', url: 'https://hammerclient.com/pobierz' } }), { key: 'new:1.0.4', version: '1.0.4', ready: false, page: 'https://hammerclient.com/pobierz' });
  assert.equal(updateNotice({ status: 'idle', supported: false, release: null }), null);
});

test('told: a version is told once, whatever its state was then', () => {
  const ready = { version: '1.0.4', ready: true };
  for (const key of ['new:1.0.4', 'ready:1.0.4']) assert.equal(told(key, ready), true, key);
  for (const key of ['', undefined, 'new:1.0.3', 'ready:1.0.40']) assert.equal(told(key, ready), false, String(key));
  assert.equal(told('new:1.0.4', null), false);
});

test('noticeText: Polish by default, English for English players – the version always named', () => {
  const ready = { version: '1.0.4', ready: true };
  const fresh = { version: '1.0.4', ready: false };
  assert.deepEqual(noticeText(ready), { title: 'Hammer Launcher – nowa aktualizacja', body: 'Wersja 1.0.4 jest gotowa i zainstaluje się sama. Kliknij, żeby zobaczyć, co nowego.' });
  assert.deepEqual(noticeText(fresh, 'pl'), { title: 'Hammer Launcher – nowa aktualizacja', body: 'Wyszła wersja 1.0.4. Kliknij, żeby ją pobrać.' });
  assert.equal(noticeText({ ...fresh, loading: true }).body, 'Wyszła wersja 1.0.4! Launcher już ją pobiera. Kliknij, żeby zobaczyć, co nowego.');
  assert.match(noticeText({ ...fresh, loading: true }, 'en').body, /^Version 1\.0\.4 is out! The launcher is already downloading it\./);
  assert.match(noticeText(ready, 'en').body, /^Version 1\.0\.4 is ready and installs by itself\./);
  assert.match(noticeText(fresh, 'en').body, /^Version 1\.0\.4 is out\./);
  assert.equal(noticeText(fresh, 'en').title, 'Hammer Launcher – new update');
});

test('writeGameNotice: the game gets {version, ready} in its config, and the note goes when there is no update', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'config', GAME_FILE);
  assert.equal(GAME_FILE, 'hammerclient-update.json', 'the name Hammer Client reads (UpdateNotice.FILE)');
  assert.equal(writeGameNotice(dir, { key: 'ready:1.0.4', version: '1.0.4', ready: true, page: null }), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: '1.0.4', ready: true }, 'only what the game needs');
  writeGameNotice(dir, { key: 'new:1.0.5', version: '1.0.5', ready: false, loading: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: '1.0.5', ready: false, loading: true });
  assert.equal(writeGameNotice(dir, null), true);
  assert.equal(fs.existsSync(file), false, 'after the update a new game hears nothing');
  assert.equal(writeGameNotice(dir, null), true, 'nothing to remove is fine too');
  assert.equal(writeGameNotice(null, { version: '1.0.4', ready: true }), false, 'no instance – nothing written, nothing thrown');
  const blocked = path.join(tmpDir(), 'plik');
  fs.writeFileSync(blocked, 'x'); // a file where the instance folder should be: the write fails quietly
  assert.equal(writeGameNotice(blocked, { version: '1.0.4', ready: true }), false);
});

test('Hammer Client reads the same file name and the same fields', () => {
  const java = fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'UpdateNotice.java'), 'utf8');
  assert.match(java, new RegExp(`FILE = "${GAME_FILE.replace('.', '\\.')}"`));
  assert.match(java, /o\.get\("version"\)/);
  assert.match(java, /o\.get\("ready"\)/);
  assert.match(java, /o\.get\("loading"\)/);
});

test('main.js shows the note in the corner and a click opens the launcher', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /channel === 'update:notify'\) updateNotify\(payload\)/);
  assert.match(main, /overlayNotes\.show\(\{ title, body, kind: 'update'/, 'above a full-screen game too');
  assert.match(main, /tray\.displayBalloon\(\{ title, content: body/);
  assert.match(main, /tray\.on\('balloon-click', showWindow\)/);
  assert.match(main, /note\.on\('click', showWindow\)/);
});
