'use strict';

/* The words of a song (src/main/lyrics.js) against a fake library with LRCLIB's documented answers. Every song and
   every line here is made up. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createLyrics, parseLrc, cleanTitle, cleanArtist, readings, pick, MAX_SONGS } = require('../src/main/lyrics');
const { tmpDir } = require('./helpers');

const LRC = '[ar:Hammer Beats]\n[00:12.00]Miasto w kaskach budzi się\n[00:16.50]Iskry lecą pod mój dach\n[00:21.00]\n[00:30.25]Neonowa noc nad kuźnią gra';
const SONG = { title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', durationMs: 204_000 };
const entry = (over = {}) => ({ id: 1, trackName: 'Neonowa noc', artistName: 'Hammer Beats', albumName: 'Kuźnia', duration: 204, instrumental: false, plainLyrics: 'Miasto w kaskach budzi się', syncedLyrics: LRC, ...over });

/** A library on this computer: `answer(url)` → { status, body } ; every question is kept in `asked`. */
async function library(t, answer) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    asked.push({ route: url.pathname, params: Object.fromEntries(url.searchParams), headers: req.headers });
    const { status = 200, body = null, raw = null } = answer(url) ?? { status: 404, body: { code: 404, name: 'TrackNotFound', message: 'Failed to find specified track' } };
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(raw ?? JSON.stringify(body));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return { asked, host: `http://127.0.0.1:${server.address().port}` };
}

test('titles lose what is not the name of the song', () => {
  for (const [dirty, clean] of [
    ['Neonowa noc (Official Video)', 'Neonowa noc'],
    ['Neonowa noc [Oficjalny teledysk]', 'Neonowa noc'],
    ['Neonowa noc - 2011 Remaster', 'Neonowa noc'],
    ['Neonowa noc - Remastered 2011', 'Neonowa noc'],
    ['Neonowa noc - Radio Edit', 'Neonowa noc'],
    ['Neonowa noc (feat. Ktoś Inny) [4K]', 'Neonowa noc'],
    ['Neonowa noc ft. Młotek', 'Neonowa noc'],
    ['Neonowa noc | Official Audio', 'Neonowa noc'],
    ['Neonowa noc (tekst)', 'Neonowa noc'],
    ['Kowal (Nocna wersja)', 'Kowal (Nocna wersja)'],
    ['Kowal - 12 młotów', 'Kowal - 12 młotów'],
    ['(Official Video)', '(Official Video)'],
  ]) assert.equal(cleanTitle(dirty), clean, dirty);
  assert.equal(cleanArtist('HammerBeatsVEVO'), 'Hammer Beats');
  assert.equal(cleanArtist('Hammer Beats - Topic'), 'Hammer Beats');
});

test('a video title „Artist - Title” is read as an artist and a title', () => {
  const [first] = readings({ title: 'Hammer Beats - Neonowa noc (Official Video)', artist: 'Kanał z muzyką', album: '', durationMs: 204_000 });
  assert.deepEqual([first.artist, first.title, first.duration], ['Hammer Beats', 'Neonowa noc', 204]);
  // a player that says it properly is believed first
  const [own] = readings({ title: 'Noc - Dzień', artist: 'Hammer Beats', album: 'Kuźnia', durationMs: 1000 });
  assert.deepEqual([own.artist, own.title], ['Hammer Beats', 'Noc - Dzień']);
  assert.deepEqual(readings({ title: 'Neonowa noc', artist: '' }), []);
});

test('LRC: stamps with tenths, hundredths and thousandths, several on a line, the offset, breaks', () => {
  assert.deepEqual(parseLrc('[ti:x]\r\n[offset:+100]\r\n[00:10.50][01:10.5]Raz <00:11.00>dwa\r\n[00:05.00]\r\n[00:12.123]♪\r\n[00:14.00]\r\n[00:20]trzy\r\nbez czasu\r\n[99999:00]nic'), [
    { t: 10_400, text: 'Raz dwa' },
    { t: 12_023, text: '' },
    { t: 19_900, text: 'trzy' },
    { t: 70_400, text: 'Raz dwa' },
  ]);
  assert.deepEqual(parseLrc('[00:01.00]\n[00:02.00]♪'), [], 'breaks alone are no words');
  assert.deepEqual(parseLrc(null), []);
  const long = parseLrc(Array.from({ length: 5000 }, (_, i) => `[${i % 90}:10.00]${'a'.repeat(900)}`).join('\n'));
  assert.ok(long.length <= 400);
  assert.ok(long.every((l) => l.text.length <= 160));
});

test('the exact entry: asked with title, artist, album and length – and nothing about the player', async (t) => {
  const lib = await library(t, () => ({ body: entry() }));
  const lyrics = createLyrics({ cacheDir: tmpDir(), host: lib.host, version: '2.0.7' });
  const found = await lyrics.find(SONG);
  assert.equal(found.state, 'synced');
  assert.deepEqual(found.lines.map((l) => l.t), [12_000, 16_500, 21_000, 30_250]);
  assert.equal(lib.asked.length, 1);
  assert.equal(lib.asked[0].route, '/api/get');
  assert.deepEqual(lib.asked[0].params, { artist_name: 'Hammer Beats', track_name: 'Neonowa noc', album_name: 'Kuźnia', duration: '204' });
  assert.equal(lib.asked[0].headers['user-agent'], 'HammerLauncher/2.0.7');
  assert.equal(lib.asked[0].headers.cookie, undefined);
});

test('no exact entry: the search picks the same recording – name, artist and length have to agree', async (t) => {
  const lib = await library(t, (url) => (url.pathname === '/api/search' ? { body: [
    entry({ duration: 320, syncedLyrics: '[00:01.00]Wersja koncertowa' }),
    entry({ artistName: 'Ktoś Inny', syncedLyrics: '[00:01.00]Obca piosenka' }),
    entry({ syncedLyrics: null }),
    entry({ duration: 203.4 }),
  ] } : null));
  const found = await createLyrics({ cacheDir: tmpDir(), host: lib.host }).find(SONG);
  assert.equal(found.state, 'synced');
  assert.equal(found.lines[0].text, 'Miasto w kaskach budzi się');
  assert.deepEqual(lib.asked.map((a) => a.route), ['/api/get', '/api/search']);
  assert.equal(pick([entry({ duration: 320 }), entry({ artistName: 'Ktoś Inny' })], readings(SONG)[0]), null, 'another recording is worse than none');
});

test('words without times, an instrumental, nothing at all', async (t) => {
  let body = entry({ syncedLyrics: null });
  const lib = await library(t, (url) => (url.pathname === '/api/get' ? { body } : { body: [] }));
  assert.deepEqual(await createLyrics({ cacheDir: tmpDir(), host: lib.host }).find(SONG), { state: 'plain', lines: [] });
  body = entry({ instrumental: true });
  assert.deepEqual(await createLyrics({ cacheDir: tmpDir(), host: lib.host }).find(SONG), { state: 'none', lines: [] });
});

test('a song is asked for once: the answer stays, „nothing” for a day', async (t) => {
  let known = false;
  const lib = await library(t, (url) => (known ? { body: url.pathname === '/api/get' ? entry() : [entry()] } : url.pathname === '/api/search' ? { body: [] } : null));
  let clock = Date.now();
  const lyrics = createLyrics({ cacheDir: tmpDir(), host: lib.host, now: () => clock });
  assert.equal((await lyrics.find(SONG)).state, 'none');
  const first = lib.asked.length;
  assert.equal((await lyrics.find({ ...SONG, title: 'Neonowa noc (Official Audio)' })).state, 'none');
  assert.equal(lib.asked.length, first, 'the same song, asked once');
  known = true;
  clock += 25 * 60 * 60_000;
  assert.equal((await lyrics.find(SONG)).state, 'synced');
  const second = lib.asked.length;
  clock += 90 * 24 * 60 * 60_000;
  assert.equal((await lyrics.find(SONG)).lines.length, 4);
  assert.equal(lib.asked.length, second, 'found words stay');
});

test('the kept songs are bounded: the longest unused go', async (t) => {
  const lib = await library(t, () => ({ body: entry() }));
  const cacheDir = tmpDir();
  for (let i = 0; i < MAX_SONGS + 5; i += 1) {
    const f = path.join(cacheDir, `${i.toString(16).padStart(40, '0')}.json`);
    fs.writeFileSync(f, '{}');
    fs.utimesSync(f, 1000 + i, 1000 + i);
  }
  await createLyrics({ cacheDir, host: lib.host }).find(SONG);
  const left = fs.readdirSync(cacheDir);
  assert.equal(left.length, MAX_SONGS);
  assert.ok(!left.includes(`${'0'.repeat(40)}.json`), 'the oldest went');
});

test('a library that fails, answers nonsense or far too much never breaks anything – and is not remembered', async (t) => {
  let answer = () => ({ status: 500, body: {} });
  const lib = await library(t, (url) => answer(url));
  const cacheDir = tmpDir();
  const lyrics = createLyrics({ cacheDir, host: lib.host, timeoutMs: 2000 });
  const failed = { state: 'none', lines: [], failed: true };
  assert.deepEqual(await lyrics.find(SONG), failed);
  answer = () => ({ raw: '<html>' });
  assert.deepEqual(await lyrics.find(SONG), failed);
  answer = () => ({ raw: JSON.stringify(entry({ syncedLyrics: 'x'.repeat(2_000_000) })) });
  assert.deepEqual(await lyrics.find(SONG), failed);
  assert.deepEqual(await createLyrics({ cacheDir, host: 'http://127.0.0.1:9' }).find(SONG), failed);
  assert.deepEqual(fs.readdirSync(cacheDir), []);
  // odd shapes are simply „nothing”
  answer = (url) => ({ body: url.pathname === '/api/get' ? [1, 2] : { a: 1 } });
  assert.deepEqual(await lyrics.find(SONG), { state: 'none', lines: [] });
});

test('a song skipped while the library thinks: the question is dropped', async (t) => {
  const lib = await library(t, () => ({ body: entry() }));
  const abort = new AbortController();
  abort.abort();
  const cacheDir = tmpDir();
  assert.equal((await createLyrics({ cacheDir, host: lib.host }).find(SONG, { signal: abort.signal })).failed, true);
  assert.deepEqual(fs.readdirSync(cacheDir), []);
});
