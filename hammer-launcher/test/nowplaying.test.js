'use strict';

/* „Co teraz gra” (src/main/nowplaying.js, mediasource.js): the files between the game and the launcher, with a fake
   player instead of Windows. The song is made up. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createNowPlaying, cleanSession, pickSession, playerName, coverSquare, squarePicture, REQUEST, ANSWER, BEAT_MS, SETTLE_MS, RETRY_MS } = require('../src/main/nowplaying');
const { createMediaSource } = require('../src/main/mediasource');
const { shape, volume } = require('../src/main/mediasession');
const { tmpDir } = require('./helpers');

const START = 1_800_000_000_000;
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(100, 7)]);
const JPEG = Buffer.concat([Buffer.from('\xff\xd8\xff\xe0', 'latin1'), Buffer.alloc(100, 1)]);
const LINES = [{ t: 1000, text: 'Miasto w kaskach budzi się' }, { t: 5000, text: 'Iskry lecą pod mój dach' }];

const session = (over = {}) => {
  const { track = {}, playback = {}, id = 'Spotify.exe', name = null } = over;
  return { id, source: { id, name }, track: { title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', albumArtist: null, durationMs: 204_000, ...track }, playback: { status: 'Playing', positionMs: 10_000, playbackRate: 1, ...playback } };
};

/** One game folder, a fake player and a clock of its own. */
function world({ supported = true, find = async () => ({ state: 'synced', lines: LINES }), square = async () => PNG } = {}) {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, 'config'));
  const w = { dir, clock: START, on: true, handlers: null, starts: 0, stops: 0, covers: [], asked: [], pressed: [], mixed: [], timer: null };
  const source = {
    supported,
    start: (h) => { w.handlers = h; w.starts += 1; },
    cover: (key, id) => w.covers.push({ key, id }),
    control: (...a) => (w.pressed.push(a), true),
    volume: (a) => (w.mixed.push(a), true),
    stop: () => { w.handlers = null; w.stops += 1; },
  };
  w.music = createNowPlaying({
    source,
    square,
    lyrics: { find: async (song, opts) => { w.asked.push(song); return find(song, opts); } },
    enabled: () => w.on,
    now: () => w.clock,
    setTimer: (fn) => { w.timer = fn; return {}; },
    clearTimer: () => { w.timer = null; },
  });
  w.wish = (body) => fs.writeFileSync(path.join(dir, 'config', REQUEST), JSON.stringify({ at: w.clock, ...body }));
  w.answer = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'config', ANSWER), 'utf8')); } catch { return null; } };
  w.files = () => fs.readdirSync(path.join(dir, 'config')).sort();
  /** Some time goes by, then the player says what it plays. */
  w.plays = async (ms, ...sessions) => { w.clock += ms; w.handlers.sessions(sessions, w.clock); await new Promise(setImmediate); };
  w.open = (body = { want: true, lyrics: true }) => { w.music.started('a', dir); w.clock += 1000; w.wish(body); w.timer(); };
  return w;
}

test('nothing is read until a game with the module on asks for it – and it stops when that ends', async () => {
  const w = world();
  w.wish({ want: true, lyrics: true }); // left behind by an earlier game
  w.music.started('a', w.dir);
  assert.deepEqual(w.files(), [], 'an old wish does not count');
  w.timer();
  assert.equal(w.starts, 0);
  w.clock += 5000;
  w.wish({ want: false });
  w.timer();
  assert.equal(w.starts, 0, 'the module is off');
  w.wish({ want: true, lyrics: false });
  w.timer();
  assert.equal(w.starts, 1);
  assert.equal(w.answer().title, '', 'nothing plays');
  assert.equal(w.answer().status, 'ok');
  await w.plays(1000, session());
  assert.equal(w.answer().title, 'Neonowa noc');
  assert.equal(w.answer().lyrics.state, 'off');
  assert.equal(w.asked.length, 0, 'words off: nobody is asked');
  w.wish({ want: false });
  w.timer();
  assert.equal(w.stops, 1);
  assert.deepEqual(w.files(), [REQUEST], 'the answer goes with it');
  w.music.stopped('a');
  assert.deepEqual(w.files(), []);
  assert.equal(w.timer, null);
});

test('the song, its cover and its words reach the game', async () => {
  const w = world();
  w.open();
  await w.plays(1000, session());
  let a = w.answer();
  assert.deepEqual({ ...a, lyrics: a.lyrics.state }, { v: 1, status: 'ok', app: 'Spotify', title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', durationMs: 204_000, positionMs: 10_000, at: w.clock, playing: true, cover: '', lyrics: 'loading', controls: true });
  assert.deepEqual(w.covers.map((c) => c.id), ['Spotify.exe']);
  await w.handlers.cover(w.covers[0].key, JPEG, 'Neonowa noc');
  a = w.answer();
  assert.match(a.cover, /^hammerclient-cover-[0-9a-f]{8}\.png$/);
  assert.deepEqual(fs.readFileSync(path.join(w.dir, 'config', a.cover)), PNG);
  await w.plays(SETTLE_MS + 100, session({ playback: { positionMs: 11_600 } }));
  a = w.answer();
  assert.deepEqual(a.lyrics, { state: 'synced', lines: LINES });
  assert.deepEqual(w.asked, [{ title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', durationMs: 204_000 }]);
  // the next song: at once, with no words or cover of the one before
  await w.plays(1000, session({ track: { title: 'Kowal' }, playback: { positionMs: 200 } }));
  a = w.answer();
  assert.deepEqual([a.title, a.cover, a.lyrics.state], ['Kowal', '', 'loading']);
});

test('the file is written on a change and as a sign of life – not every second', async () => {
  const w = world();
  w.open({ want: true, lyrics: false });
  await w.plays(1000, session());
  const first = w.answer().at;
  await w.plays(1000, session({ playback: { positionMs: 11_150 } }));
  assert.equal(w.answer().at, first, 'it runs as expected');
  await w.plays(1000, session({ playback: { positionMs: 60_000 } }));
  assert.equal(w.answer().positionMs, 60_000, 'a seek at once');
  await w.plays(1000, session({ playback: { positionMs: 61_000, status: 'Paused' } }));
  assert.equal(w.answer().playing, false, 'a pause at once');
  const paused = w.answer().at;
  await w.plays(BEAT_MS - 1000, session({ playback: { positionMs: 61_000, status: 'Paused' } }));
  assert.equal(w.answer().at, paused);
  await w.plays(1000, session({ playback: { positionMs: 61_000, status: 'Paused' } }));
  assert.equal(w.answer().at, w.clock, 'a sign of life');
  await w.plays(1000);
  assert.equal(w.answer().title, '', 'the player was closed');
});

test('a player with no clock: the time is counted from the change of the song, or not shown at all', async () => {
  const w = world();
  w.open();
  const blind = (title, status = 'Playing') => session({ track: { title, durationMs: null }, playback: { positionMs: 0, status } });
  await w.plays(1000, blind('Neonowa noc'));
  await w.plays(4000, blind('Neonowa noc'));
  assert.deepEqual([w.answer().positionMs, w.answer().durationMs, w.answer().lyrics.state], [0, 0, 'none'], 'joined in the middle: no guess');
  assert.equal(w.asked.length, 0);
  await w.plays(1000, blind('Kowal'));
  await w.plays(3000, blind('Kowal'));
  await w.plays(1000, blind('Kowal', 'Paused'));
  assert.equal(w.answer().positionMs, 4000);
  assert.equal(w.asked.length, 1);
  await w.plays(9000, blind('Kowal'));
  await w.plays(BEAT_MS, blind('Kowal'));
  assert.equal(w.answer().positionMs, 4000 + BEAT_MS, 'a pause does not count');
  // the length comes later (browsers do that): the words are looked up once more with it
  await w.plays(1000, session({ track: { title: 'Kowal' }, playback: { positionMs: 10_000 } }));
  assert.equal(w.answer().durationMs, 204_000);
});

test('a position that stands still while the song plays is counted on from the last good one', async () => {
  const w = world();
  w.open({ want: true, lyrics: false });
  await w.plays(1000, session());
  for (let i = 0; i < 6; i += 1) await w.plays(1000, session());
  assert.deepEqual([w.answer().positionMs, w.answer().durationMs], [15_000, 204_000]);
  await w.plays(1000, session({ playback: { positionMs: 90_000 } }));
  assert.equal(w.answer().positionMs, 90_000);
  // far past the end (a player that never said when it meant): the same
  await w.plays(1000, session({ playback: { positionMs: 9e15 } }));
  await w.plays(BEAT_MS, session({ playback: { positionMs: 9e15 } }));
  assert.equal(w.answer().positionMs, 91_000 + BEAT_MS);
});

test('what the native module says, in the launcher’s names', () => {
  const raw = { id: 'Spotify.exe', playback: { playback_rate: 1, position_ms: 1016, status: 'Playing' }, source: { id: 'Spotify.exe', name: 'Spotify' }, track: { album: 'Kuźnia', album_artist: null, artist: 'Hammer Beats', duration_ms: 30_000, genres: [], title: 'Neonowa noc', track_number: null } };
  assert.deepEqual(cleanSession(shape(raw)), { id: 'Spotify.exe', app: 'Spotify', title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', durationMs: 30_000, positionMs: 1016, playing: true });
  assert.equal(cleanSession(shape({ id: 'x', track: null })), null);
  assert.equal(cleanSession(shape(null)), null);
});

test('the library did not answer: asked again later, twice at most', async () => {
  const w = world({ find: async () => ({ state: 'none', lines: [], failed: true }) });
  w.open();
  for (let i = 0, pos = 0; i < 12; i += 1, pos += RETRY_MS / 2) await w.plays(RETRY_MS / 2, session({ track: { durationMs: 3_600_000 }, playback: { positionMs: pos } }));
  assert.equal(w.asked.length, 3);
});

test('skipping through a list asks nobody', async () => {
  const w = world();
  w.open();
  for (let i = 0; i < 20; i += 1) await w.plays(1000, session({ track: { title: `Piosenka ${i}` }, playback: { positionMs: 0 } }));
  assert.equal(w.asked.length, 0);
});

test('switched off in the launcher, not Windows, a reader that gave up: the game is told why', async () => {
  const w = world();
  w.open();
  await w.plays(1000, session());
  w.on = false;
  w.music.changed();
  assert.equal(w.answer().status, 'off');
  assert.equal(w.answer().title, undefined);
  assert.equal(w.stops, 1);
  w.on = true;
  w.music.changed();
  assert.equal(w.starts, 2);
  w.handlers.failed('x');
  assert.equal(w.answer().status, 'unsupported');
  const other = world({ supported: false });
  other.open();
  assert.equal(other.answer().status, 'unsupported');
  assert.equal(other.starts, 0);
});

test('a late or false cover is not shown', async () => {
  const w = world({ square: async (b) => { if (b.equals(JPEG)) return PNG; throw new Error('nie obraz'); } });
  w.open();
  await w.plays(1000, session());
  const { key } = w.covers[0];
  await w.handlers.cover(key, Buffer.from('<html>'), 'Neonowa noc');
  await w.handlers.cover(key, Buffer.concat([Buffer.from('BM'), Buffer.alloc(100)]), 'Neonowa noc');
  await w.handlers.cover(key, null, '');
  await w.handlers.cover(key, JPEG, 'Inna piosenka');
  await w.handlers.cover('0'.repeat(8), JPEG, 'Neonowa noc');
  assert.equal(w.answer().cover, '');
  await w.plays(4000, session({ playback: { positionMs: 14_000 } }));
  assert.equal(w.covers.length, 2, 'asked once more after a moment');
  await w.plays(4000, session({ playback: { positionMs: 18_000 } }));
  assert.equal(w.covers.length, 2);
  await w.handlers.cover(key, JPEG, 'Neonowa noc');
  assert.ok(w.answer().cover);
});

test('covers do not pile up in the game folder', async () => {
  let n = 0;
  const w = world({ square: async () => { n += 1; return Buffer.concat([PNG, Buffer.from([n])]); } });
  w.open();
  for (let i = 0; i < 6; i += 1) {
    await w.plays(1000, session({ track: { title: `Piosenka ${i}` } }));
    await w.handlers.cover(w.covers.at(-1).key, JPEG, `Piosenka ${i}`);
  }
  assert.equal(w.files().filter((f) => f.endsWith('.png')).length, 2, 'the shown one and the one before');
  w.music.stop();
  assert.deepEqual(w.files(), []);
});

test('which player is shown', () => {
  const clean = (list) => list.map(cleanSession).filter(Boolean);
  const tab = session({ id: 'Chrome', track: { title: 'Filmik', artist: '', album: '' } });
  const player = session();
  assert.equal(pickSession(clean([tab, player])).id, 'Spotify.exe', 'a player before a browser tab');
  assert.equal(pickSession(clean([tab, player]), 'Chrome').id, 'Chrome', 'the one shown stays while it plays');
  assert.equal(pickSession(clean([session({ id: 'Chrome', playback: { status: 'Paused' } }), player]), 'Chrome').id, 'Spotify.exe');
  assert.equal(pickSession(clean([session({ playback: { status: 'Paused' } })])).playing, false);
  assert.deepEqual(clean([session({ id: 'com.hammershop.launcher' }), session({ playback: { status: 'Stopped' } }), session({ track: { title: ' ' } }), null, { id: 5 }]), []);
  assert.equal(playerName('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'), 'Spotify');
  assert.equal(playerName('308046B0AF4A39CB'), 'Firefox');
  assert.equal(playerName('Coś.Dziwnego_123!App', null), '');
  assert.equal(playerName('x', 'Mój Odtwarzacz.exe'), 'Mój Odtwarzacz');
});

test('a cover becomes a square of at most 256 px; Spotify\'s card loses its logo strip', () => {
  assert.deepEqual(coverSquare(640, 480), { x: 80, y: 0, width: 480, height: 480 });
  assert.deepEqual(coverSquare(300, 300), { x: 0, y: 0, width: 300, height: 300 });
  assert.deepEqual(coverSquare(300, 300, () => true), { x: 33, y: 0, width: 234, height: 234 });
  const did = [];
  const image = (width, height) => ({ isEmpty: () => !width, getSize: () => ({ width, height }), toBitmap: () => Buffer.alloc(width * height * 4, 255), crop: (r) => image(r.width, r.height), resize: (o) => { did.push(o.width); return image(o.width, o.height); }, toPNG: () => PNG });
  squarePicture({ createFromBuffer: () => image(640, 480) }, JPEG);
  squarePicture({ createFromBuffer: () => image(200, 200) }, JPEG);
  assert.deepEqual(did, [256], 'a small one is not blown up');
  assert.throws(() => squarePicture({ createFromBuffer: () => image(0, 0) }, JPEG));
});

test('the reader runs in a process of its own, only on Windows; one that dies is started again, then given up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const children = [];
  const fork = (file, args, opts) => {
    const child = new EventEmitter();
    child.sent = [];
    child.postMessage = (m) => child.sent.push(m);
    child.kill = () => { child.killed = true; };
    children.push({ child, file, opts });
    return child;
  };
  assert.equal(createMediaSource({ fork, platform: 'linux', arch: 'x64' }).supported, false);
  assert.equal(createMediaSource({ fork: null, platform: 'win32', arch: 'x64' }).supported, false);
  const source = createMediaSource({ fork, platform: 'win32', arch: 'x64' });
  assert.equal(source.supported, true);
  const heard = [];
  const handlers = { sessions: (s) => heard.push(s.length), cover: (key, b) => heard.push(b), failed: (r) => heard.push(`failed: ${r}`) };
  source.start(handlers);
  assert.equal(path.basename(children[0].file), 'mediasession.js');
  assert.ok(fs.existsSync(children[0].file));
  children[0].child.emit('message', { type: 'sessions', at: 1, sessions: [session()] });
  source.cover('k', 'Spotify.exe');
  assert.deepEqual(children[0].child.sent, [{ type: 'cover', key: 'k', id: 'Spotify.exe' }]);
  children[0].child.emit('message', { type: 'cover', key: 'k', bytes: new Uint8Array([1, 2]) });
  assert.deepEqual(heard, [1, Buffer.from([1, 2])]);
  for (let i = 0; i < 4; i += 1) {
    children.at(-1).child.emit('exit', 1);
    t.mock.timers.tick(5000);
  }
  assert.equal(children.length, 4, 'three more tries');
  assert.equal(heard.at(-1), 'failed: proces się zamknął');
  // silence is a hang: that process is replaced too
  source.start(handlers);
  t.mock.timers.tick(20_000);
  assert.equal(children.at(-1).child.killed, true);
  t.mock.timers.tick(5000);
  assert.equal(children.length, 6);
  source.stop();
  assert.equal(children.at(-1).child.killed, true);
  t.mock.timers.tick(60_000);
  assert.equal(children.length, 6, 'stopped stays stopped');
});

/* ── the keys and buttons of the game (Hammer Client 3.0.6) ── */

test('a key pressed in the game goes to the player whose song is shown – once, and the game hears what came of it', async () => {
  const w = world();
  w.open({ want: true, lyrics: false });
  await w.plays(1000, session({ id: 'Chrome', track: { title: 'Film' }, playback: { status: 'Paused' } }), session());
  assert.equal(w.answer().controls, true);
  w.wish({ want: true, lyrics: false, order: { id: w.clock, do: 'next' } });
  w.timer();
  w.timer();
  assert.deepEqual(w.pressed, [[w.clock, 'next', 'Spotify.exe']], 'one press, the shown player');
  w.handlers.done(w.clock, true, '');
  assert.deepEqual(w.answer().done, { id: w.clock, ok: true, reason: '' });
  const first = w.clock;
  w.clock += 500;
  w.wish({ want: true, lyrics: false, order: { id: w.clock, do: 'toggle' } });
  w.timer();
  w.handlers.done(w.clock, false, 'UNSUPPORTED_OPERATION');
  assert.deepEqual(w.answer().done, { id: w.clock, ok: false, reason: 'refused' });
  // an order of another kind, one from before this game, one that waited too long: nothing
  const before = w.pressed.length;
  for (const order of [{ id: w.clock + 1, do: 'shutdown' }, { id: first - 60_000, do: 'next' }, { id: 'x', do: 'next' }]) (w.wish({ want: true, order }), w.timer());
  const late = w.clock + 10;
  w.clock += 20_000;
  w.wish({ want: true, order: { id: late, do: 'next' } });
  w.timer();
  assert.equal(w.pressed.length, before);
  // nothing plays: said so
  await w.plays(1000);
  w.wish({ want: true, order: { id: w.clock, do: 'next' } });
  w.timer();
  assert.equal(w.pressed.length, before);
});

test('the volume: set for the shown player only, followed while a slider is on the screen', async () => {
  const w = world();
  w.open({ want: true, lyrics: false });
  await w.plays(1000, session());
  assert.equal('volume' in w.answer(), false, 'nobody asked yet');
  w.wish({ want: true, order: { id: w.clock, do: 'volume', to: 140.4 } });
  w.timer();
  assert.deepEqual(w.mixed, [{ seq: w.clock, id: 'Spotify.exe', name: 'Spotify', to: 100 }]);
  w.wish({ want: true, order: { id: w.clock + 1, do: 'volume', by: -5 } });
  w.timer();
  assert.deepEqual(w.mixed[1], { seq: w.clock + 1, id: 'Spotify.exe', name: 'Spotify', by: -5 });
  w.handlers.volume('Spotify.exe', 100);
  w.handlers.done(w.clock, true, '');
  assert.equal(w.answer().volume, 100);
  w.mixed.length = 0;
  w.timer();
  assert.equal(w.mixed.length, 0);
  w.wish({ want: true, mix: true });
  w.timer();
  w.timer();
  assert.deepEqual(w.mixed, [{ id: 'Spotify.exe', name: 'Spotify' }, { id: 'Spotify.exe', name: 'Spotify' }]);
  w.handlers.volume('Spotify.exe', null);
  assert.equal('volume' in w.answer(), false, 'this player has none');
});

test('peek: a pressed key does not wait for the next round', async () => {
  const w = world();
  w.open({ want: true, lyrics: false });
  await w.plays(1000, session());
  w.music.peek();
  w.wish({ want: true, order: { id: w.clock, do: 'previous' } });
  const file = path.join(w.dir, 'config', REQUEST);
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  w.music.peek();
  assert.equal(w.pressed.length, 1);
  w.music.peek();
  assert.equal(w.pressed.length, 1);
});

test('mixerOf / volume: only the entries of that player in Windows’ mixer', () => {
  const entry = (appName, name = '') => ({ appName, name, volume: 0.5, mute: false });
  const spotify = [entry('C:\\Users\\x\\AppData\\Roaming\\Spotify\\Spotify.exe'), entry('C:\\Users\\x\\AppData\\Roaming\\Spotify\\Spotify.exe', 'Spotify')];
  const others = [entry('C:\\Games\\runtime\\bin\\javaw.exe', 'Minecraft'), entry('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'Google Chrome'), entry('C:\\x\\odtwarzacz.exe')];
  const mixer = { devices: [{ type: 0, sessions: [...spotify, others[0]] }, { type: 0, sessions: others.slice(1) }, { type: 1, sessions: [entry('C:\\Spotify.exe')] }] };
  assert.equal(volume({ id: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify', name: null }, null, mixer), 50);
  assert.equal(volume({ id: 'Spotify.exe', name: 'Spotify' }, 20, mixer), 20);
  assert.deepEqual(spotify.map((e) => e.volume), [0.2, 0.2]);
  assert.deepEqual(others.map((e) => e.volume), [0.5, 0.5, 0.5], 'the game and the browser stay');
  others[1].mute = true;
  assert.equal(volume({ id: 'Chrome', name: null }, null, mixer), 0);
  assert.equal(volume({ id: 'Chrome', name: null }, 30, mixer), 30);
  assert.equal(others[1].mute, false, 'made louder: heard again');
  assert.equal(volume({ id: 'C:\\inne\\odtwarzacz.exe', name: 'coś' }, 80, mixer), 80, 'an unknown player by its file');
  assert.equal(volume({ id: 'firefox.exe', name: null }, 80, mixer), null);
});
