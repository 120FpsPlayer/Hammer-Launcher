'use strict';

/**
 * 🎬 Media: films count by themselves (the owner, 30 December: „żeby sprawdzało jakoś, czy to ich film … automatycznie jakoś
 * to się liczyło, żeby nie musieli wklejać linku … ten kod jakoś patrzył na ich stronę”). The bot looks at the accounts
 * the team typed for each 🎬 Media creator (/admin → „Media”) and adds what is new and is about us – the description or the
 * title names #hammerclient, @hammerlauncherclient or Hammer Client / Launcher. The team still approves every one of them
 * (media.js); a link pasted by hand works as before and is recognised as the same film.
 *
 *   TikTok   the page TikTok makes for showing a profile on other websites (www.tiktok.com/embed/@nick): the newest films
 *            with their descriptions, no sign-in. **For a small account that list is empty** (seen on 30 December: 7
 *            followers, 22 films, none shown) – the panel says so, there the creator pastes the link. It takes few
 *            questions – one account at a time, minutes apart; after a refusal TikTok is left alone for REST_MS.
 *   YouTube  the channel's public feed (the newest 15 films, Shorts too). A @handle needs its channel id once: through
 *            YOUTUBE_API_KEY when it is in .env, else from the channel's page.
 *   Streams  on Twitch, Kick (their keys – src/features/streamers.js) and TikTok: a stream that is on and names us in its title.
 *   Instagram, Facebook, X show nothing without signing in – there the creator pastes the link, as before.
 *
 * A pasted TikTok or YouTube link is read too (`verify`): whose film it really is and what its description says – a short
 * link (vm.tiktok.com) is followed first – so the team's card names the account and the missing hashtag by itself.
 *
 * What the accounts showed is kept in db.guild(id).media.watch[creatorId][platform] = { at, state: 'ok' | 'empty' | 'private' |
 * 'missing' | 'refused', for: the nick it was asked with, channelId? } – the panel says from it whose films come by themselves.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const media = require('./media');
const streamers = require('./streamers');

const LOOK_MS = 60_000; // one account a minute
const EVERY_MS = 30 * 60_000; // each account at most twice an hour
const STREAMS_MS = 5 * 60_000;
const REST_MS = 25 * 60_000; // TikTok after a refusal
const FIRST_LOOK_MS = 100_000;
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 3_000_000;
const AGENT = 'Mozilla/5.0 (compatible; StreamStatus/1.0)';
const WATCHED = ['tiktok', 'youtube'];

/** Is it about us? – the hashtag, our TikTok account, or the name. */
const TAG = /#hammer(?:client|launcher)(?![\p{L}\p{N}_])/iu;
const AT = /@hammerlauncherclient(?![\p{L}\p{N}_])/iu;
const NAME = /(?<![#@\p{L}\p{N}_])hammer[\s_-]?(?:client|launcher)/iu; // „Hammer Launchera” too
/** { tag, at, ours } of a film's words. */
const marksOf = (words) => {
  const s = String(words ?? '');
  const out = { tag: TAG.test(s), at: AT.test(s) };
  return { ...out, ours: out.tag || out.at || NAME.test(s) };
};

let fetcher = null;
/** Tests put their own fetch here (nothing leaves the computer). */
const setFetch = (fn) => (fetcher = fn ?? null);
const ask = (url, init = {}) => (fetcher ?? globalThis.fetch)(url, { ...init, headers: { 'user-agent': AGENT, 'accept-language': 'pl,en;q=0.8', ...init.headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
class Refused extends Error {}

// ───────────── The accounts ─────────────

/** The data a page of TikTok carries for its own script. */
const stateIn = (html, id) => new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`).exec(html)?.[1] ?? 'null';

/** TikTok's page for showing a profile elsewhere → { state, films: [{ link, url, at, title }] }. Throws Refused when TikTok does not want to be asked now. */
async function tiktok(nick) {
  const res = await ask(`https://www.tiktok.com/embed/@${encodeURIComponent(nick)}`, { headers: { accept: 'text/html' } });
  if (!res.ok && res.status !== 400 && res.status !== 404) throw new Refused(`HTTP ${res.status}`);
  let page = null;
  try {
    const data = JSON.parse(stateIn((await res.text()).slice(0, MAX_BYTES), '__FRONTITY_CONNECT_STATE__')).source.data;
    page = Object.entries(data).find(([key]) => key.toLowerCase().startsWith(`/embed/@${nick}`.toLowerCase()))?.[1] ?? null;
  } catch {
    /* not the page we know */
  }
  if (!page) throw new Refused('TikTok pokazał inną stronę niż zwykle');
  if (page.isError && page.errorStatus === 400) return { state: 'missing', films: [] }; // no such account
  const user = page.userInfo;
  if (user?.privateAccount) return { state: 'private', films: [] };
  if (!user?.uniqueId) return { state: 'missing', films: [] };
  if (String(user.uniqueId).toLowerCase() !== nick) return { state: 'missing', films: [] };
  const films = (Array.isArray(page.videoList) ? page.videoList : [])
    .filter((v) => /^\d{10,25}$/.test(String(v?.id ?? '')) && !v.privateItem && (!v.authorUniqueId || String(v.authorUniqueId).toLowerCase() === nick))
    // a film's number begins with the second it was made
    .map((v) => ({ link: `tiktok.com/@${nick}/video/${v.id}`, url: `https://www.tiktok.com/@${nick}/video/${v.id}`, at: Number(BigInt(v.id) >> 32n) * 1000, title: String(v.desc ?? '') }));
  return { state: films.length ? 'ok' : 'empty', films };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => String(s ?? '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, d, x, n) => (n ? ENTITIES[n.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, d ? Number(d) : parseInt(x, 16)))));
const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;

/** A YouTube @handle → its channel id, null when YouTube has no such channel. Throws Refused when it did not say. */
async function youtubeChannel(nick) {
  if (streamers.configured('youtube')) return streamers.youtubeChannel(`@${nick}`);
  const res = await ask(`https://www.youtube.com/@${encodeURIComponent(nick)}`, { headers: { accept: 'text/html' } });
  if (res.status === 404) return null;
  const html = res.ok ? (await res.text()).slice(0, MAX_BYTES) : '';
  const id = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/.exec(html)?.[1] ?? /"externalId":"(UC[A-Za-z0-9_-]{22})"/.exec(html)?.[1] ?? null;
  if (!id) throw new Refused(res.ok ? 'YouTube nie pokazał numeru kanału (pomoże YOUTUBE_API_KEY w .env)' : `HTTP ${res.status}`);
  return id;
}

/** A YouTube channel's public feed → { state, films, channelId }. */
async function youtube(nick, known = null) {
  const channelId = CHANNEL.test(nick) ? nick : known ?? (await youtubeChannel(nick));
  if (!channelId) return { state: 'missing', films: [] };
  const res = await ask(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { accept: 'application/atom+xml, application/xml, text/xml' } });
  if (res.status === 404) return { state: 'missing', films: [] };
  if (!res.ok) throw new Refused(`HTTP ${res.status}`);
  const xml = (await res.text()).slice(0, MAX_BYTES);
  const films = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = /<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/.exec(entry)?.[1];
    const at = Date.parse(/<published>([^<]+)<\/published>/.exec(entry)?.[1] ?? '');
    if (!id || !Number.isFinite(at)) continue;
    const short = /href="https:\/\/www\.youtube\.com\/shorts\//.test(entry);
    const title = unescape(/<title>([\s\S]*?)<\/title>/.exec(entry)?.[1]).trim();
    const words = unescape(/<media:description>([\s\S]*?)<\/media:description>/.exec(entry)?.[1]);
    films.push({ link: short ? `youtube.com/shorts/${id}` : `youtube.com/watch?v=${id}`, url: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`, at, title, words: `${title}\n${words}` });
  }
  return { state: 'ok', films, channelId };
}

const LOOKS = { tiktok: (nick) => tiktok(nick), youtube: (nick, seen) => youtube(nick, seen?.for === nick ? seen.channelId : null) };

/** The film a short TikTok link (vm.tiktok.com/…) stands for → its address, or null. Only TikTok's own hosts are asked, one step at a time. */
async function follow(url) {
  let at = String(url ?? '');
  for (let i = 0; i < 4; i += 1) {
    let u;
    try {
      u = new URL(at);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' || u.port || !/^(?:www|m|vm|vt)\.tiktok\.com$|^tiktok\.com$/.test(u.hostname)) return null;
    if (/^\/@[^/]+\/(?:video|photo)\/\d+/.test(u.pathname)) return `https://www.tiktok.com${u.pathname.replace(/\/+$/, '')}`;
    const res = await ask(at, { redirect: 'manual' }).catch(() => null);
    const next = res && res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) return null;
    at = new URL(next, at).href;
  }
  return null;
}

// ───────────── One pasted film ─────────────

/** A TikTok film's own page → { author, title, marks } or null when there is no such film (any more). */
async function tiktokFilm(id) {
  // (the name in the address does not matter to TikTok – the number does, and the page says whose it is)
  const res = await ask(`https://www.tiktok.com/@_/video/${id}`, { headers: { accept: 'text/html' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Refused(`HTTP ${res.status}`);
  let detail = null;
  try {
    detail = JSON.parse(stateIn((await res.text()).slice(0, MAX_BYTES), '__UNIVERSAL_DATA_FOR_REHYDRATION__')).__DEFAULT_SCOPE__['webapp.video-detail'];
  } catch {
    /* not the page we know */
  }
  if (!detail) throw new Refused('TikTok pokazał inną stronę niż zwykle');
  const film = detail.itemInfo?.itemStruct;
  if (!film?.author?.uniqueId || String(film.id) !== id) return null;
  const title = String(film.desc ?? '');
  const named = (film.textExtra ?? []).map((t) => `${t?.hashtagName ? `#${t.hashtagName}` : ''} ${t?.userUniqueId ? `@${t.userUniqueId}` : ''}`).join(' ');
  return { author: String(film.author.uniqueId).toLowerCase(), title, marks: marksOf(`${title} ${named}`) };
}

/** A YouTube film's official card (oEmbed) → { author, title } or null. Its description is only in the channel's feed. */
async function youtubeFilm(id) {
  const res = await ask(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { headers: { accept: 'application/json' } });
  if ([400, 401, 403, 404].includes(res.status)) return null; // taken down, private, or its author does not let it be shown elsewhere
  if (!res.ok) throw new Refused(`HTTP ${res.status}`);
  const body = await res.json().catch(() => null);
  const author = media.cleanNick(body?.author_url);
  if (!author) return null;
  const marks = marksOf(body.title);
  return { author, title: String(body.title ?? ''), marks: marks.tag && marks.at ? marks : null };
}

const TRIES = 5;
/** The oldest pasted film nobody has read yet → the film or null. */
function unread(guild, now) {
  const films = Object.values(db.guild(guild.id).media?.films ?? {});
  return films
    .filter((f) => f.status === 'pending' && !f.checkedAt && (f.tries ?? 0) < TRIES && (f.url || f.link) && ['tiktok', 'youtube'].includes(media.platformOf(f.link)))
    .filter((f) => media.platformOf(f.link) !== 'tiktok' || now >= rest.tiktok)
    .sort((a, b) => (a.tries ?? 0) - (b.tries ?? 0) || (a.at ?? 0) - (b.at ?? 0))[0] ?? null;
}

/** Reads a pasted film: whose it is, what it says. → true when it learned something. */
async function verify(guild, film, now = Date.now()) {
  film.tries = (film.tries ?? 0) + 1;
  const platform = media.platformOf(film.link);
  let known = {};
  let key = media.keyOf(film);
  try {
    if (platform === 'tiktok' && !key.startsWith('tiktok:') && media.kindOf(film.link) === 'film') {
      const url = await follow(film.url);
      if (url) {
        known = { link: media.normalize(url), url };
        key = media.keyOf(known);
      }
    }
    const [, id] = /^(?:tiktok|youtube):(.+)$/.exec(key) ?? [];
    const seen = id ? await (platform === 'tiktok' ? tiktokFilm(id) : youtubeFilm(id)) : null;
    if (seen) known = { ...known, ...seen };
  } catch (err) {
    if (platform === 'tiktok') rest.tiktok = now + REST_MS;
    db.save();
    return false;
  }
  if (!Object.keys(known).length) {
    db.save();
    return false;
  }
  await media.learn(guild, film, known, now);
  return true;
}

// ───────────── A look ─────────────

const rest = { tiktok: 0 };
const watchOf = (guildId, id) => ((((db.guild(guildId).media ??= {}).watch ??= {})[id] ??= {}));

/** The creators whose accounts are looked at: on the panel's list, with the 🎬 Media role. */
function creators(guild) {
  const list = Object.values(db.guild(guild.id).media?.creators ?? {});
  const roleId = db.roleId(guild.id, 'media');
  return list.filter((c) => !roleId || !guild.members?.cache?.get(c.id) || guild.members.cache.get(c.id).roles?.cache?.has(roleId));
}

/** Whose account comes next: the one not looked at for the longest, at least EVERY_MS ago → { creator, platform, nick } or null. */
function next(guild, now) {
  let best = null;
  for (const creator of creators(guild)) {
    for (const platform of WATCHED) {
      const nick = creator.accounts?.[platform];
      if (!nick || (platform === 'tiktok' && now < rest.tiktok)) continue;
      const seen = db.guild(guild.id).media?.watch?.[creator.id]?.[platform];
      const at = seen?.for === nick ? seen.at ?? 0 : 0;
      if (now - at < EVERY_MS) continue;
      if (!best || at < best.at) best = { creator, platform, nick, at };
    }
  }
  return best;
}

/** One account: what is new and ours goes to the team. → the films added. */
async function look(guild, { creator, platform, nick }, now = Date.now()) {
  const watch = watchOf(guild.id, creator.id);
  const seen = watch[platform];
  let out;
  try {
    out = await LOOKS[platform](nick, seen);
  } catch (err) {
    if (platform === 'tiktok') rest.tiktok = now + REST_MS;
    watch[platform] = { ...(seen?.for === nick ? seen : {}), for: nick, at: now, refused: String(err?.message ?? err).slice(0, 160), state: seen?.for === nick && seen.state ? seen.state : 'refused' };
    db.save();
    return [];
  }
  watch[platform] = { for: nick, at: now, state: out.state, ...(out.channelId && { channelId: out.channelId }) };
  db.save();
  const films = out.films.map((f) => ({ ...f, platform, marks: marksOf(f.words ?? f.title) }));
  return media.found(guild, creator.id, films, { now });
}

/** Streams that are on now and name us – Twitch and Kick with their keys, TikTok by the name. → the streams added. */
async function streams(guild, now = Date.now()) {
  const added = [];
  const list = creators(guild);
  for (const platform of ['twitch', 'kick', 'tiktok']) {
    if (!streamers.configured(platform)) continue;
    const names = [...new Set(list.map((c) => c.accounts?.[platform]).filter(Boolean))];
    if (!names.length) continue;
    const live = await streamers.liveOf(platform, names, now).catch(() => null);
    for (const c of live ? list : []) {
      const on = live.get(c.accounts?.[platform]);
      if (!on) continue;
      const marks = marksOf(on.title);
      if (!marks.ours) continue;
      // (dated by its start: a stream that goes on over midnight is one stream)
      const stream = { link: media.normalize(on.url), url: on.url, at: on.since ?? now, title: on.title ?? '', platform, marks, kind: 'stream' };
      added.push(...(await media.found(guild, c.id, [stream], { now })));
    }
  }
  return added;
}

/** For the panel: what each account of a creator shows the bot → { tiktok: { state, at, text }, … }. */
function stateOf(guildId, creator) {
  const out = {};
  for (const platform of WATCHED) {
    const nick = creator?.accounts?.[platform];
    if (!nick) continue;
    const seen = db.guild(guildId).media?.watch?.[creator.id]?.[platform];
    const fresh = seen?.for === nick ? seen : null;
    out[platform] = { state: fresh?.state ?? 'soon', at: fresh?.at ?? null, why: fresh?.refused ?? null };
  }
  return out;
}

const ready = (guild) => Boolean(db.build(guild.id)?.channels?.mediaVideos) && !require('../builder/session').running.has(guild.id) && guild.available !== false;

let busy = false;
let lastStreams = 0;
/** The timer: one account, and every STREAMS_MS who is live. */
async function tick(client, { now = Date.now() } = {}) {
  if (busy) return;
  busy = true;
  try {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (!ready(guild)) continue;
      const film = unread(guild, now);
      const turn = film ? null : next(guild, now);
      if (film) await verify(guild, film, now).catch((err) => console.warn('[media] film:', err?.message ?? err));
      if (turn) await look(guild, turn, now).catch((err) => console.warn('[media] konto twórcy:', err?.message ?? err));
      if (now - lastStreams >= STREAMS_MS) await streams(guild, now).catch((err) => console.warn('[media] streamy:', err?.message ?? err));
    }
    if (now - lastStreams >= STREAMS_MS) lastStreams = now;
  } finally {
    busy = false;
  }
}

hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  setTimeout(() => tick(client), FIRST_LOOK_MS).unref?.();
  setInterval(() => tick(client), LOOK_MS).unref?.();
});

module.exports = { EVERY_MS, REST_MS, STREAMS_MS, TRIES, marksOf, tiktok, youtube, tiktokFilm, youtubeFilm, follow, unread, verify, next, look, streams, stateOf, tick, setFetch, _reset: () => ((rest.tiktok = 0), (lastStreams = 0)) };
