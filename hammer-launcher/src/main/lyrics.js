'use strict';

/**
 * The words of the song that plays („Tekst piosenki” in Hammer Client): time-stamped lines from LRCLIB
 * (https://lrclib.net), a free and open library that needs no key. Players such as Spotify give their words to nobody,
 * so this is the only honest source.
 *
 * What leaves the computer: the title, the artist, the album and the length of the song – nothing about the player.
 * Asked once per song: the answer stays in cache/lyrics (about 200 songs, the longest unused go first; „there are no
 * words” is believed for a day). Everything that comes back is checked and cut to size before anybody reads it.
 *
 * Fits a song to an entry carefully: YouTube titles are full of „(Official Video)”, Spotify's of „- 2011 Remaster”,
 * and words that run against another recording are worse than none – so the length has to agree.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const HOST = 'https://lrclib.net';
const TIMEOUT_MS = 9000;
const MAX_ANSWER = 768 * 1024;
const MAX_LINES = 400;
const MAX_TEXT = 160;
const MAX_SONGS = 200;
const NOTHING_FOR_MS = 24 * 60 * 60_000;
/** How far the length of an entry may be from the song's (seconds) – a different cut would run out of time. */
const LENGTH_SLACK = 4;

// ───────────── titles ─────────────

/** What people write into a title that is not the song's name. */
const NOISE = /\b(official|oficjaln\w*|lyrics?|lyric video|tekst|s[łl]owa|teledysk|video|wideo|videoclip|clip|klip|audio|visuali[sz]er|music video|mv|m\/v|hd|hq|4k|uhd|remaster(?:ed|owan[ya])?|explicit|prod\.?|out now|premiera|napisy|karaoke|color coded|sped up nightcore)\b/i;
const FEATURED = /\s*[([]?\s*\b(?:feat|ft|featuring)\b\.?\s.*?(?:[)\]]|$)/i;
/** „ - 2011 Remaster”, „ - Radio Edit”, „ - Single Version”: the ending Spotify adds. */
const ENDING = /\s+[-–—]\s+(?:(?:\d{4}\s+)?(?:digital\s+)?remaster(?:ed)?(?:\s+\d{4})?(?:\s+version)?|radio (?:edit|mix|version)|single (?:edit|version)|album version|original mix|bonus track|mono|stereo|explicit)\s*$/i;

const squash = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();

/** The song's own name out of a title. */
function cleanTitle(title) {
  let t = squash(title);
  t = t.replace(/\s*[([{【「]([^)\]}】」]*)[)\]}】」]/g, (whole, inside) => (NOISE.test(inside) || /^\s*(?:feat|ft)\b/i.test(inside) ? '' : whole));
  t = t.replace(FEATURED, '');
  t = t.replace(ENDING, '');
  // „Title | Official Video”, „Title // tekst”
  const parts = t.split(/\s+(?:\||\/\/|•)\s+/);
  while (parts.length > 1 && NOISE.test(parts[parts.length - 1])) parts.pop();
  t = squash(parts.join(' | ')).replace(/^["„”'«»]+|["„”'«»]+$/g, '');
  return t || squash(title);
}

/** An artist as a library would write it: no „ - Topic” / VEVO of YouTube, the first name of a list. */
function cleanArtist(artist) {
  let a = squash(artist).replace(/\s+-\s+(?:topic|temat)$/i, '').replace(/\s+official$/i, '');
  if (/vevo$/i.test(a)) a = a.replace(/\s*vevo$/i, '').replace(/([a-ząćęłńóśźż])([A-ZĄĆĘŁŃÓŚŹŻ])/g, '$1 $2');
  return squash(a);
}
const firstArtist = (artist) => squash(cleanArtist(artist).split(/\s*(?:,|;|&|\/|\bx\b|\bfeat\.?|\bft\.?|\bi\b|\band\b)\s*/i)[0]);

/** Letters and digits only, without accents – for comparing names. */
const plain = (text) => squash(text).toLowerCase().replace(/ł/g, 'l').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * What a player says about a song, ready to be looked up: { title, artist, album, duration (s) } – and the other ways
 * to read it, the most likely first. A browser gives „Artist - Title” as the title and the channel as the artist.
 */
function readings({ title, artist, album, durationMs }) {
  const duration = Math.round((Number(durationMs) || 0) / 1000);
  const t = cleanTitle(title);
  const a = cleanArtist(artist);
  const out = [];
  const add = (name, by, withAlbum = false) => {
    if (!name || !by) return;
    if (!out.some((o) => plain(o.title) === plain(name) && plain(o.artist) === plain(by))) out.push({ title: name.slice(0, 160), artist: by.slice(0, 120), album: withAlbum ? squash(album).slice(0, 160) : '', duration });
  };
  const split = /^(.{1,80}?)\s+[-–—]\s+(.{1,120})$/.exec(t);
  if (split) {
    const [, left, right] = split;
    const by = cleanArtist(left);
    // the channel is the artist, or says nothing: „Artist - Title” is the likely reading
    if (!a || plain(left).includes(plain(firstArtist(a))) || plain(a).includes(plain(left)) || !squash(album)) add(cleanTitle(right), by);
  }
  if (a) add(t, a, true);
  if (a && firstArtist(a) !== a) add(t, firstArtist(a), true);
  if (split) add(cleanTitle(split[2]), cleanArtist(split[1]));
  return out;
}

// ───────────── LRC ─────────────

/**
 * Time-stamped words → [{ t (ms), text }], sorted. Several stamps on a line repeat it, [offset:±ms] moves everything,
 * a stamp with no words is a break („♪”, kept as an empty text). Word stamps (<00:12.34>) are left out.
 */
function parseLrc(text) {
  const out = [];
  let offset = 0;
  const lines = String(text ?? '').split(/\r\n|\r|\n/, 2000);
  for (const raw of lines) {
    const line = raw.slice(0, 1000);
    const tag = /^\s*\[offset:\s*([+-]?\d{1,6})\s*\]/i.exec(line);
    if (tag) {
      offset = Math.max(-60_000, Math.min(60_000, Number(tag[1])));
      continue;
    }
    const stamps = [];
    let rest = line;
    for (;;) {
      const m = /^\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/.exec(rest);
      if (!m) break;
      stamps.push((Number(m[1]) * 60 + Number(m[2])) * 1000 + (m[3] ? Math.round(Number(m[3]) * 10 ** (3 - m[3].length)) : 0));
      rest = rest.slice(m[0].length);
      if (stamps.length >= 16) break;
    }
    if (!stamps.length) continue;
    const words = squash(rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, ' ')).replace(/^[♪♫\s]+$/, '');
    for (const t of stamps) out.push({ t, text: words.slice(0, MAX_TEXT) });
    if (out.length >= MAX_LINES) break;
  }
  // a positive offset shows the words earlier (the LRC format's own rule)
  const moved = out.slice(0, MAX_LINES).map((l) => ({ t: Math.max(0, l.t - offset), text: l.text }));
  moved.sort((a, b) => a.t - b.t);
  // two breaks in a row are one; a file of breaks only has no words
  const lined = moved.filter((l, i) => l.text || (i > 0 && moved[i - 1].text));
  return lined.some((l) => l.text) ? lined : [];
}

// ───────────── picking an entry ─────────────

const words = (text) => new Set(plain(text).split(' ').filter(Boolean));
/** How alike two names are, 0–1 (shared words). */
function alike(a, b) {
  if (!plain(a) || !plain(b)) return 0;
  if (plain(a) === plain(b)) return 1;
  const x = words(a);
  const y = words(b);
  let same = 0;
  for (const w of x) if (y.has(w)) same += 1;
  return same / Math.max(x.size, y.size);
}

/** One entry of the library, checked – or null. */
function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const synced = typeof raw.syncedLyrics === 'string' ? raw.syncedLyrics : '';
  const plainWords = typeof raw.plainLyrics === 'string' ? raw.plainLyrics : '';
  return {
    title: squash(raw.trackName ?? raw.name).slice(0, 200),
    artist: squash(raw.artistName).slice(0, 200),
    duration: Number.isFinite(raw.duration) ? raw.duration : 0,
    instrumental: raw.instrumental === true,
    synced,
    plain: Boolean(squash(plainWords)),
  };
}

/** What an entry means for the game: { state: 'synced' | 'plain' | 'none', lines }. */
function resultOf(entry) {
  const lines = entry.instrumental ? [] : parseLrc(entry.synced);
  if (lines.length) return { state: 'synced', lines };
  return { state: entry.plain && !entry.instrumental ? 'plain' : 'none', lines: [] };
}

/** The entry of a search that is this very recording: name, artist and length agree, time-stamped ones first. */
function pick(entries, wanted) {
  let best = null;
  let score = 0;
  for (const raw of Array.isArray(entries) ? entries.slice(0, 40) : []) {
    const e = cleanEntry(raw);
    if (!e) continue;
    const name = alike(cleanTitle(e.title), wanted.title);
    const by = Math.max(alike(e.artist, wanted.artist), alike(firstArtist(e.artist), firstArtist(wanted.artist)));
    if (name < 0.6 || by < 0.5) continue;
    const off = wanted.duration && e.duration ? Math.abs(e.duration - wanted.duration) : null;
    if (off === null ? name < 1 || by < 1 : off > LENGTH_SLACK) continue;
    const timed = resultOf(e).state;
    const s = name + by + (timed === 'synced' ? 3 : timed === 'plain' ? 1 : 0) + (off === null ? 0 : (LENGTH_SLACK - off) / LENGTH_SLACK);
    if (s > score) {
      best = e;
      score = s;
    }
  }
  return best;
}

// ───────────── asking ─────────────

/**
 * @param {string} o.cacheDir      where answers stay
 * @param {typeof fetch} o.fetchFn
 * @param {string} o.version       the launcher's version, for the User-Agent the library asks for
 * @param {string} o.host          tests ask a fake library
 */
function createLyrics({ cacheDir, fetchFn = fetch, version = '0.0.0', host = HOST, now = Date.now, timeoutMs = TIMEOUT_MS }) {
  const headers = { accept: 'application/json', 'user-agent': `HammerLauncher/${/^\d+\.\d+\.\d+$/.test(version) ? version : '0.0.0'}` };
  const keyOf = (song) => crypto.createHash('sha1').update([plain(cleanTitle(song.title)), plain(cleanArtist(song.artist)), Math.round((Number(song.durationMs) || 0) / 2000)].join('\n')).digest('hex');
  const fileOf = (key) => path.join(cacheDir, `${key}.json`);

  /** The answer kept from before, or null. */
  function cached(key) {
    try {
      const file = fileOf(key);
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!['synced', 'plain', 'none'].includes(raw?.state) || !Array.isArray(raw.lines)) return null;
      if (raw.state !== 'synced' && now() - Number(raw.at) > NOTHING_FOR_MS) return null;
      const lines = raw.lines.filter((l) => Number.isFinite(l?.t) && typeof l.text === 'string').slice(0, MAX_LINES).map((l) => ({ t: l.t, text: l.text.slice(0, MAX_TEXT) }));
      if (raw.state === 'synced' && !lines.length) return null;
      const used = new Date(now());
      fs.utimesSync(file, used, used);
      return { state: raw.state, lines: raw.state === 'synced' ? lines : [] };
    } catch {
      return null;
    }
  }

  function keep(key, result) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const tmp = `${fileOf(key)}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ at: now(), ...result }));
      fs.renameSync(tmp, fileOf(key));
      const files = fs.readdirSync(cacheDir).filter((f) => /^[0-9a-f]{40}\.json$/.test(f));
      if (files.length <= MAX_SONGS) return;
      const aged = files.map((f) => ({ f, at: fs.statSync(path.join(cacheDir, f)).mtimeMs })).sort((a, b) => a.at - b.at);
      for (const { f } of aged.slice(0, files.length - MAX_SONGS)) fs.rmSync(path.join(cacheDir, f), { force: true });
    } catch {
      // only a cache: the next time the library is asked again
    }
  }

  /** JSON from the library; null for „not found”. Throws when it cannot be reached or answers nonsense. */
  async function ask(route, params, signal) {
    const url = new URL(route, host);
    for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, String(v));
    const limit = AbortSignal.timeout(timeoutMs);
    const res = await fetchFn(url, { headers, redirect: 'error', signal: signal ? AbortSignal.any([signal, limit]) : limit });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
    if (Number(res.headers?.get?.('content-length')) > MAX_ANSWER) throw new Error('LRCLIB: odpowiedź za duża');
    const pieces = [];
    let size = 0;
    for await (const piece of res.body) {
      size += piece.length;
      if (size > MAX_ANSWER) throw new Error('LRCLIB: odpowiedź za duża');
      pieces.push(piece);
    }
    return JSON.parse(Buffer.concat(pieces).toString('utf8'));
  }

  /**
   * The words of a song { title, artist, album, durationMs }: { state, lines }. Never throws; `failed: true` – the
   * library did not answer, so the same song may be asked for again later.
   */
  async function find(song, { signal } = {}) {
    const ways = readings(song);
    if (!ways.length) return { state: 'none', lines: [] };
    const key = keyOf(song);
    const known = cached(key);
    if (known) return known;
    try {
      let result = null;
      for (const way of ways.slice(0, 2)) {
        // an exact question needs the length; the library itself allows two seconds
        if (!way.duration) break;
        const entry = cleanEntry(await ask('/api/get', { artist_name: way.artist, track_name: way.title, album_name: way.album, duration: way.duration }, signal));
        if (entry && (!entry.duration || Math.abs(entry.duration - way.duration) <= LENGTH_SLACK)) result = resultOf(entry);
        if (result?.state === 'synced') break;
      }
      for (const way of ways.slice(0, 3)) {
        if (result?.state === 'synced') break;
        const entry = pick(await ask('/api/search', { track_name: way.title, artist_name: firstArtist(way.artist) }, signal), way);
        const found = entry ? resultOf(entry) : null;
        if (found && (!result || found.state !== 'none')) result = found;
      }
      result = result ?? { state: 'none', lines: [] };
      keep(key, result);
      return result;
    } catch {
      return { state: 'none', lines: [], failed: true };
    }
  }

  return { find };
}

module.exports = { createLyrics, parseLrc, cleanTitle, cleanArtist, firstArtist, readings, pick, MAX_SONGS };
