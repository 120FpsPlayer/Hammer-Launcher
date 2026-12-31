'use strict';

/**
 * „Co teraz gra” (Hammer Client 3.0.3): the song playing on this computer, for the game's HUD.
 *
 * The game asks, the launcher answers – with two small files in the instance's config folder:
 *
 *   hammerclient-music.json        (the game writes)  { want, lyrics, at, mix?, order? { id, do, to? } }: its modules „Co teraz gra” /
 *                                  „Tekst piosenki”; mix: a volume slider is on its screen; order: a button or a key was pressed
 *                                  (Hammer Client 3.0.6) – do: 'toggle' | 'next' | 'previous' | 'volume' (to: 0–100, or by: ±), each id once
 *   hammerclient-nowplaying.json   (the launcher)     { v: 1, status, app, title, artist, album, durationMs, positionMs,
 *                                  at, playing, cover, lyrics: { state, lines: [{ t, text }] }, controls: true, volume?,
 *                                  done? { id, ok, reason } – what came of the last order }
 *   hammerclient-cover-<8 hex>.png                    the cover, square, at most 256 px – `cover` names it
 *
 *   status  'ok' (an empty title: nothing plays) | 'off' (switched off in the launcher) | 'unsupported' (not Windows, or
 *           Windows does not say)
 *   at      when the position was read (ms); while playing the game reckons on from there by itself. The file is
 *           written on a change and every few seconds, so a file that got old means the launcher is gone.
 *   lyrics  state 'synced' | 'plain' (words without times – not sent) | 'none' | 'loading' | 'off'
 *
 * Nothing is read while no game wants it: the module off, the switch „Muzyka w grze” off or no game – no process, no
 * question to anybody. Only title, artist, album and length leave the computer, for the words (lyrics.js).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REQUEST = 'hammerclient-music.json';
const ANSWER = 'hammerclient-nowplaying.json';
const COVER = /^hammerclient-cover-[0-9a-f]{8}\.png$/;

const LOOK_MS = 1000;
const QUICK_MS = 150; // a pressed key is obeyed this soon: only the date of the game's file is looked at
const ORDERS = ['toggle', 'next', 'previous', 'volume'];
const ORDER_MS = 8000; // an older one is not obeyed any more (the launcher slept)
const COVER_PX = 256;
/** The file is written again this often while a song plays / stands – so the game sees the launcher is there. */
const BEAT_MS = 5000;
/** A position this far from where it should be is a seek; less is only the players' own rounding. */
const SEEK_MS = 700;
/** A song has to stay this long before its words are looked up – skipping through a list asks for nothing. */
const SETTLE_MS = 1500;
/** The library did not answer: the same song is tried again after this long (twice at most). */
const RETRY_MS = 45_000;

const text = (v, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// ───────────── the sessions ─────────────

/** A player's name for the card, out of what Windows calls it ("Spotify.exe", "SpotifyAB.SpotifyMusic_…!Spotify"). */
const PLAYERS = [
  [/spotify/i, 'Spotify'],
  [/applemusic|apple music|itunes/i, 'Apple Music'],
  [/tidal/i, 'TIDAL'],
  [/deezer/i, 'Deezer'],
  [/youtube.?music|ytmusic|ytmdesktop/i, 'YouTube Music'],
  [/soundcloud/i, 'SoundCloud'],
  [/amazon.?music/i, 'Amazon Music'],
  [/vlc/i, 'VLC'],
  [/foobar/i, 'foobar2000'],
  [/aimp/i, 'AIMP'],
  [/musicbee/i, 'MusicBee'],
  [/msedge|microsoft.?edge/i, 'Edge'],
  [/chrome|chromium/i, 'Chrome'],
  [/firefox|308046b0af4a39cb|mozilla/i, 'Firefox'],
  [/operagx|opera/i, 'Opera'],
  [/brave/i, 'Brave'],
  [/vivaldi/i, 'Vivaldi'],
  [/zunemusic|media.?player|mswindowsmusic/i, 'Media Player'],
];
function playerName(id, name = null) {
  const all = `${id ?? ''} ${name ?? ''}`;
  for (const [re, label] of PLAYERS) if (re.test(all)) return label;
  const own = text(name, 40).replace(/\.exe$/i, '');
  return /^[\p{L}\p{N} .+-]{2,28}$/u.test(own) ? own : '';
}
/** The launcher's own music and videos are not „what plays on the computer”. */
const OWN = /hammershop\.launcher|hammer.?launcher/i;

/** One session as the native module gives it → { id, app, title, artist, album, durationMs, positionMs, playing } or null. */
function cleanSession(raw) {
  const id = typeof raw?.id === 'string' ? raw.id.slice(0, 300) : '';
  const title = text(raw?.track?.title);
  if (!id || !title || OWN.test(id)) return null;
  const status = raw.playback?.status;
  if (status !== 'Playing' && status !== 'Paused') return null;
  const ms = (v) => (Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), 24 * 60 * 60_000) : 0);
  return {
    id,
    app: playerName(id, raw.source?.name),
    title,
    artist: text(raw.track.artist) || text(raw.track.albumArtist),
    album: text(raw.track.album),
    durationMs: ms(raw.track.durationMs),
    positionMs: ms(raw.playback.positionMs),
    playing: status === 'Playing',
  };
}

/** Which player the card shows: one that plays – the one it shows already, if it still does –, else the one shown, else any. */
function pickSession(list, shownId = null) {
  const shown = list.find((s) => s.id === shownId);
  if (shown?.playing) return shown;
  // a real music player before a browser tab that happens to play as well
  const playing = list.filter((s) => s.playing);
  return playing.find((s) => s.artist && s.album) ?? playing.find((s) => s.artist) ?? playing[0] ?? shown ?? list[0] ?? null;
}

const songKey = (s) => (s ? crypto.createHash('sha1').update(`${s.id}\n${s.title}\n${s.artist}\n${s.album}`).digest('hex').slice(0, 8) : '');

// ───────────── the files ─────────────

/** What a game asks for: { want, lyrics } – only a request written after that game started counts. */
function readWish(dir, startedAt) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'config', REQUEST), 'utf8'));
    const at = Number(raw?.at);
    if (raw?.want !== true || !Number.isFinite(at) || at < startedAt) return { want: false, lyrics: false };
    const o = raw.order;
    const order = o && Number.isSafeInteger(o.id) && o.id >= startedAt && ORDERS.includes(o.do) && (o.do !== 'volume' || Number.isFinite(o.to) || Number.isFinite(o.by)) ? { id: o.id, do: o.do, ...(o.do === 'volume' && (Number.isFinite(o.to) ? { to: Math.max(0, Math.min(100, Math.round(o.to))) } : { by: Math.max(-100, Math.min(100, Math.round(o.by))) })) } : null;
    return { want: true, lyrics: raw.lyrics === true, ...(raw.mix === true && { mix: true }), ...(order && { order }) };
  } catch {
    return { want: false, lyrics: false };
  }
}

function writeWhole(file, data) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    // the game reads it this very moment: the next round writes it again
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/** Takes the covers (but those in `keep`) out of an instance – and with `all` the two files as well. */
function tidy(dir, { keep = [], all = false } = {}) {
  try {
    const config = path.join(dir, 'config');
    if (all) for (const f of [ANSWER, REQUEST]) fs.rmSync(path.join(config, f), { force: true });
    for (const f of fs.readdirSync(config)) if (COVER.test(f) && !keep.includes(f)) fs.rmSync(path.join(config, f), { force: true });
  } catch {
    // no config folder yet, or a file held for a moment – they are tiny
  }
}

/**
 * The square of a cover to show: its middle – and of Spotify's 300 × 300 card, which has clear edges and the player's
 * logo under the picture, the picture itself. `clear(x, y)`: is that pixel see-through.
 */
function coverSquare(width, height, clear = () => false) {
  if (width === 300 && height === 300 && clear(6, 120) && clear(293, 120)) return { x: 33, y: 0, width: 234, height: 234 };
  const side = Math.min(width, height);
  return { x: Math.floor((width - side) / 2), y: Math.floor((height - side) / 2), width: side, height: side };
}

/** Is this a picture at all: PNG, JPEG, BMP, GIF or WebP by its first bytes. */
function isPicture(b) {
  if (!b || b.length < 64) return false;
  const head = b.subarray(0, 12).toString('latin1');
  return head.startsWith('\x89PNG') || head.startsWith('\xff\xd8\xff') || head.startsWith('BM') || head.startsWith('GIF8') || (head.startsWith('RIFF') && head.endsWith('WEBP'));
}

/** A cover as the game takes it: square, at most 256 px, PNG. `nativeImage` is Electron's. Throws when it is no picture. */
function squarePicture(nativeImage, bytes) {
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) throw new Error('to nie jest obraz');
  const { width, height } = image.getSize();
  const pixels = width === 300 && height === 300 ? image.toBitmap() : null; // four bytes a pixel, the last one alpha
  const part = image.crop(coverSquare(width, height, (x, y) => Boolean(pixels) && pixels[(y * width + x) * 4 + 3] < 8));
  const side = Math.min(COVER_PX, part.getSize().width);
  return (side < part.getSize().width ? part.resize({ width: side, height: side, quality: 'best' }) : part).toPNG();
}

// ───────────── the watcher ─────────────

/**
 * @param {object} o.source        mediasource.js – or a fake in the tests
 * @param {{ find(song, { signal }): Promise<object> }} o.lyrics   lyrics.js
 * @param {(bytes: Buffer) => Buffer|Promise<Buffer>} o.square     a picture → a square PNG of at most 256 px (nativeImage)
 * @param {() => boolean} o.enabled  the switch „Muzyka w grze”
 */
function createNowPlaying({ source, lyrics, square, enabled = () => true, now = Date.now, setTimer = setInterval, clearTimer = clearInterval, quick = setTimer === setInterval }) {
  const games = new Map(); // instance id → { dir, since, want, lyrics, mix, wrote, again, cover, order (the last one obeyed), done, stamp }
  let timer = null;
  let quickTimer = null;
  let level = { id: '', value: null }; // how loud a player is, 0–100
  let reading = false;
  let broken = false; // the source gave up; tried again with the next game
  let song = null; // the session shown, with `key`, `at`, and what is known about its clock
  let cover = { key: '', file: '', png: null };
  /** What is known about the words: `key` the song they belong to ('' – not looked up yet), `ms` the length it was asked with. */
  const NO_WORDS = Object.freeze({ key: '', state: 'off', lines: [], abort: null, tries: 0, retryAt: 0, ms: 0 });
  let words = NO_WORDS;

  const wanting = () => [...games.values()].filter((g) => g.want);

  // ── what plays ──

  /**
   * The position a player gives, made usable. Some give none, one that stands still while the song plays, or one far
   * past the end. Then the time is counted here, from the last good one – or from the moment the song began, when that
   * was seen (`began`). Joined in the middle with neither: the card shows no time, and no words that would run wrong.
   */
  function timed(s, at, before) {
    const same = before?.key === songKey(s);
    const began = same ? before.began : before?.id === s.id;
    const stands = same && s.playing && before.playing && s.positionMs === before.said && at - before.at >= 500;
    const fits = s.durationMs > 0 && s.positionMs <= s.durationMs + 3000;
    const good = (same && before.good) || (fits && s.positionMs > 0);
    const clock = { said: s.positionMs, began, good, sure: good || began };
    if (fits && !stands && (good || !s.playing)) return { ...clock, positionMs: Math.min(s.positionMs, s.durationMs) };
    const ms = same ? before.positionMs + (before.playing ? at - before.at : 0) : 0;
    return { ...clock, positionMs: s.durationMs > 0 ? Math.min(ms, s.durationMs) : ms };
  }

  function sessions(list, at) {
    const all = list.map(cleanSession).filter(Boolean);
    const next = pickSession(all, song?.id);
    if (!next) {
      if (song) {
        song = null;
        forget();
        write(true);
      } else write();
      return;
    }
    const before = song;
    const key = songKey(next);
    const fresh = before?.key !== key;
    const expected = before && !fresh ? before.positionMs + (before.playing ? at - before.at : 0) : 0;
    song = { ...next, key, ...timed(next, at, before), at, since: fresh ? at : before.since };
    if (fresh) {
      forget();
      source.cover(key, next.id);
      song.coverAsked = at;
    } else {
      song.coverAsked = before.coverAsked;
      song.coverAgain = before.coverAgain;
      // a player that hands the cover over a moment after the title: asked once more
      if (cover.key !== key && !song.coverAgain && at - song.coverAsked > 3000) {
        song.coverAgain = true;
        source.cover(key, next.id);
      }
    }
    lookForWords(at);
    write(fresh || before.playing !== song.playing || Math.abs(before.durationMs - song.durationMs) > 1500 || Math.abs(song.positionMs - expected) > SEEK_MS);
  }

  function forget() {
    words.abort?.abort();
    words = NO_WORDS;
    cover = { key: '', file: '', png: null };
  }

  async function gotCover(key, bytes, title) {
    if (!song || song.key !== key || !isPicture(bytes)) return;
    if (title && text(title) !== song.title) return; // the player went on to the next song meanwhile
    let png = null;
    try {
      png = Buffer.from(await square(bytes));
    } catch {
      return; // not a picture after all
    }
    if (!song || song.key !== key || !png?.length || png.length > 1024 * 1024 || !png.subarray(0, 4).equals(Buffer.from('\x89PNG', 'latin1'))) return;
    const file = `hammerclient-cover-${crypto.createHash('sha1').update(png).digest('hex').slice(0, 8)}.png`;
    if (cover.file === file) return;
    cover = { key, file, png };
    write(true);
  }

  /** The words of the song shown – once it has stayed for a moment, only when a game wants them and its time is known. */
  function lookForWords(at) {
    if (!song || !lyrics) return;
    if (!wanting().some((g) => g.lyrics)) {
      if (words.state !== 'off') {
        words.abort?.abort();
        words = NO_WORDS;
      }
      return;
    }
    if (!song.sure || !song.artist) {
      words = { ...NO_WORDS, state: 'none' }; // (asked for as soon as the player says more)
      return;
    }
    // once more: the library did not answer – or the length came later than the title (browsers do that)
    const again = words.key === song.key && ((words.retryAt && at >= words.retryAt) || (!words.ms && !words.abort && song.durationMs > 0 && words.state !== 'synced'));
    if (words.key === song.key && !again) return;
    if (at - song.since < SETTLE_MS) {
      words = { ...NO_WORDS, state: 'loading' };
      return;
    }
    const abort = new AbortController();
    const key = song.key;
    const tries = again ? words.tries + 1 : 0;
    const ms = song.durationMs;
    words = { key, state: 'loading', lines: [], abort, tries, retryAt: 0, ms };
    lyrics.find({ title: song.title, artist: song.artist, album: song.album, durationMs: song.durationMs }, { signal: abort.signal }).then((found) => {
      if (words.key !== key || words.abort !== abort) return;
      words = { key, ms, state: found.state, lines: found.lines, abort: null, tries, retryAt: found.failed && tries < 2 ? now() + RETRY_MS : 0 };
      write(true);
    }, () => {
      if (words.key === key && words.abort === abort) words = { ...words, state: 'none', abort: null };
    });
  }

  // ── what the game gets ──

  function answerFor(game) {
    if (!enabled()) return { v: 1, status: 'off', at: now() };
    if (!source.supported || broken) return { v: 1, status: 'unsupported', at: now() };
    if (!song) return { v: 1, status: 'ok', app: '', title: '', artist: '', album: '', durationMs: 0, positionMs: 0, at: now(), playing: false, cover: '', lyrics: { state: 'none', lines: [] } };
    return {
      v: 1,
      status: 'ok',
      app: song.app,
      title: song.title,
      artist: song.artist,
      album: song.album,
      durationMs: song.sure ? song.durationMs : 0,
      positionMs: song.sure ? song.positionMs : 0,
      at: song.at,
      playing: song.playing,
      cover: cover.key === song.key ? cover.file : '',
      controls: true,
      ...(level.id === song.id && level.value !== null && { volume: level.value }),
      ...(game.done && { done: game.done }),
      lyrics: game.lyrics ? { state: words.state === 'off' ? 'loading' : words.state, lines: words.state === 'synced' ? words.lines : [] } : { state: 'off', lines: [] },
    };
  }

  /** Writes the file of every game that wants it: at once after a change, else – while a song is shown – as a sign of life. */
  function write(changed = false) {
    for (const game of games.values()) {
      if (!game.want) continue;
      if (!changed && !game.again && (game.wrote && !song || now() - game.wrote < BEAT_MS)) continue;
      try {
        const answer = answerFor(game);
        if (answer.cover && game.cover !== answer.cover) writeWhole(path.join(game.dir, 'config', answer.cover), cover.png);
        writeWhole(path.join(game.dir, 'config', ANSWER), JSON.stringify(answer));
        // the cover before stays for the turn of the picture – only older ones go
        if (answer.cover && game.cover !== answer.cover) {
          tidy(game.dir, { keep: [answer.cover, game.cover] });
          game.cover = answer.cover;
        }
        game.wrote = now();
        game.again = false;
      } catch {
        game.again = true; // held for a moment (an antivirus, the game itself): the next round
      }
    }
  }

  // ── what the player pressed in the game ──

  /** One order, once: straight to the player whose song the game shows. What came of it goes back into the game's file. */
  function obey(game, order) {
    if (order.id <= game.order) return;
    game.order = order.id;
    const answer = (ok, reason = '') => {
      game.done = { id: order.id, ok, reason };
      game.again = true;
    };
    if (now() - order.id > ORDER_MS) return;
    if (!song || !reading) return void answer(false, 'none');
    const sent = order.do === 'volume' ? source.volume?.({ seq: order.id, id: song.id, name: song.app, ...('to' in order ? { to: order.to } : { by: order.by }) }) : source.control?.(order.id, order.do, song.id);
    if (sent === false || sent === undefined) answer(false, 'busy');
  }
  function done(seq, ok, reason) {
    for (const game of games.values()) if (game.order === seq) Object.assign(game, { done: { id: seq, ok, reason: ok ? '' : reason === 'UNSUPPORTED_OPERATION' || reason === 'NO_VOLUME' ? 'refused' : 'failed' }, again: true });
    write();
  }
  function heardVolume(id, value) {
    if (level.id === id && level.value === value) return;
    level = { id, value };
    if (song?.id === id) write(true);
  }
  /** Between two looks: has a game written something? Only the file's date is asked for. */
  function peek() {
    for (const game of games.values()) {
      let stamp = 0;
      try {
        stamp = fs.statSync(path.join(game.dir, 'config', REQUEST)).mtimeMs;
      } catch {
        continue; // nothing asked yet
      }
      if (stamp !== game.stamp) {
        game.stamp = stamp;
        look();
        return;
      }
    }
  }

  // ── on and off ──

  function look() {
    let changed = false;
    for (const game of games.values()) {
      const { order, ...wish } = { mix: false, ...readWish(game.dir, game.since) };
      if (order) obey(game, order);
      game.mix = wish.mix;
      if (wish.want === game.want && wish.lyrics === game.lyrics) continue;
      const stopped = game.want && !wish.want;
      Object.assign(game, wish);
      if (stopped) {
        fs.rmSync(path.join(game.dir, 'config', ANSWER), { force: true });
        tidy(game.dir);
        game.cover = '';
      }
      changed = true;
    }
    const should = wanting().length > 0 && enabled() && source.supported && !broken;
    if (should && !reading) {
      reading = true;
      source.start({
        sessions,
        cover: gotCover,
        done,
        volume: heardVolume,
        failed: () => {
          reading = false;
          broken = true;
          song = null;
          forget();
          write(true);
        },
      });
    } else if (!should && reading) {
      reading = false;
      source.stop();
      song = null;
      forget();
      changed = true;
    }
    if (changed && song) lookForWords(now());
    // a slider is on a game's screen: it follows the mixer of Windows
    if (song && reading && wanting().some((g) => g.mix)) source.volume?.({ id: song.id, name: song.app });
    write(changed);
  }

  return {
    supported: source.supported,
    /** A game with Hammer Client started: from now on its wish is looked for once a second. */
    started(id, dir) {
      this.stopped(id);
      broken = false;
      tidy(dir, { all: true }); // what an earlier game left behind; this one writes its wish once it is up
      games.set(id, { dir, since: now() - 5000, want: false, lyrics: false, mix: false, wrote: 0, again: false, cover: '', order: 0, done: null, stamp: 0 });
      if (!timer) {
        timer = setTimer(look, LOOK_MS);
        timer.unref?.();
        if (quick) quickTimer = setInterval(peek, QUICK_MS);
        quickTimer?.unref?.();
      }
    },
    stopped(id) {
      const game = games.get(id);
      if (!game) return;
      games.delete(id);
      tidy(game.dir, { all: true });
      if (!games.size && timer) {
        clearTimer(timer);
        timer = null;
        clearInterval(quickTimer);
        quickTimer = null;
      }
      if (!wanting().length && reading) {
        reading = false;
        source.stop();
        song = null;
        forget();
      }
    },
    /** The switch „Muzyka w grze” was moved: running games hear it at once. */
    changed: () => games.size && look(),
    peek,
    stop() {
      for (const id of [...games.keys()]) this.stopped(id);
    },
    look,
  };
}

module.exports = { createNowPlaying, cleanSession, pickSession, playerName, coverSquare, squarePicture, readWish, REQUEST, ANSWER, BEAT_MS, SETTLE_MS, RETRY_MS };
