'use strict';

/**
 * 🎥 Streamer – an add-on to a partnership with Discord, or a streamer of their own (the kind „streamer” –
 * src/features/partners.js): their channels on Twitch, YouTube, Kick and TikTok. Every POLL_MS the bot asks the
 * platforms' official APIs whether they are live. When a stream starts it posts „🔴 … jest teraz na żywo” with a link in
 * their place on our server (their post on the forum 🤝 partnerzy / 🎥 streamerzy, or their own channel); when it ends the
 * message is deleted, so the place never fills up (two rounds in a row without the stream – one hiccup deletes nothing).
 *
 *   Twitch   Helix /streams – TWITCH_CLIENT_ID + TWITCH_CLIENT_SECRET (a free app at dev.twitch.tv/console)
 *   YouTube  the channel's public feed (the newest videos) + Data API v3 videos.list (1 unit a round for up to 50
 *            videos) – YOUTUBE_API_KEY (Google Cloud, free; a @handle is turned into the channel id once, 1 unit)
 *   Kick     the public API /channels – KICK_CLIENT_ID + KICK_CLIENT_SECRET (a free app: kick.com → Settings → Developer)
 *   TikTok   has no API for this. Since 30 December 2026 (the owner: „żeby było powiadomienie o kogoś live z TikToka”) the bot
 *            asks the address TikTok's own live page asks – by the name alone, no key, no sign-in, nobody's account. It is
 *            not a promised one: TikTok may refuse a server or change it any day. So: one name at a time with a pause,
 *            a refusal ends the round and the bot stays away for a while (TIKTOK_REST_MS), nothing is posted on a guess,
 *            and a post nobody could confirm for STALE_MS goes. (The library TikTok-Live-Connector the owner found reads
 *            a whole live – chat, gifts – over a third company's signing service; „is it on?” needs none of that.)
 *
 * A platform without its keys is simply not asked (the panel says which keys are missing); the keys are read from .env
 * on every round, so a saved .env works without a restart.
 *
 *   p.streamer = { twitch, youtube ('@handle' | 'UC…'), kick, tiktok – each a name or null,
 *     youtubeId: the channel id found for the handle | null, youtubeFor: the handle it was found for,
 *     live: { [platform]: { channelId, messageId, url, title, since, missed } } }
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const { UserError, truncate, ts } = require('../lib/utils');
const { container, text, header, linkBtn, row, v2, gallery } = require('../lib/v2');
const { gone, spot, awake } = require('../lib/posts');

const PLATFORMS = ['twitch', 'youtube', 'kick', 'tiktok'];
/** The platforms the bot can follow by itself. */
const FOLLOWED = ['twitch', 'youtube', 'kick', 'tiktok'];
const LABELS = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' };
const ON = { twitch: 'na Twitchu', youtube: 'na YouTubie', kick: 'na Kicku', tiktok: 'na TikToku' };
const WATCH = { twitch: 'Oglądaj na Twitchu', youtube: 'Oglądaj na YouTubie', kick: 'Oglądaj na Kicku', tiktok: 'Oglądaj na TikToku' };
const COLORS = { twitch: 0x9146ff, youtube: 0xff0033, kick: 0x53fc18, tiktok: 0x25f4ee };
/** What each platform needs in .env (TikTok: nothing). */
const KEYS = { twitch: ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'], youtube: ['YOUTUBE_API_KEY'], kick: ['KICK_CLIENT_ID', 'KICK_CLIENT_SECRET'], tiktok: [] };
const POLL_MS = 2 * 60_000;
const FIRST_ROUND_MS = 45_000;
const MISSED_TO_END = 2; // rounds in a row without the stream before its post goes
const TIMEOUT_MS = 15_000;
const WARN_EVERY_MS = 6 * 3_600_000; // a platform that keeps failing is said in the console at most every 6 hours
const YOUTUBE_VIDEOS = 3; // the newest videos of a channel's feed that are checked (a live is one of them)

const TIKTOK_GAP_MS = 700; // between two names
const TIKTOK_ROUND = 40; // names asked in one round – more take turns
const TIKTOK_REST_MS = 20 * 60_000; // after a refusal
const STALE_MS = 60 * 60_000; // a TikTok post nobody could confirm for that long goes

const env = (name) => String(process.env[name] ?? '').trim();
const configured = (platform) => KEYS[platform].every((k) => env(k));
const clean = (value) => String(value ?? '').trim();

// ───────────── The names the panel sends ─────────────
/** Strips „https://”, „www.”, a trailing slash and what follows „?” / „#”. */
const bare = (value) => clean(value).replace(/^https?:\/\//i, '').replace(/^(www\.|m\.)/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');

const PARSE = {
  twitch(raw) {
    const v = bare(raw);
    const m = /^(?:twitch\.tv\/)?@?([A-Za-z0-9_]{3,25})$/i.exec(v);
    if (!m) throw new UserError('Kanał na Twitchu wpisz jako link (https://twitch.tv/nazwa) albo samą nazwę kanału – litery, cyfry i „_”, od 3 do 25 znaków.');
    return m[1].toLowerCase();
  },
  youtube(raw) {
    const v = bare(raw).replace(/^youtube\.com\//i, '').replace(/\/(?:live|featured|videos|streams)$/i, '');
    const id = /^(?:channel\/)?(UC[A-Za-z0-9_-]{22})$/.exec(v);
    if (id) return id[1];
    const handle = /^@?([A-Za-z0-9._-]{3,30})$/.exec(v);
    if (!handle || /^(?:c|user|channel|watch)$/i.test(handle[1])) throw new UserError('Kanał na YouTubie wpisz jako link (https://youtube.com/@nazwa albo https://youtube.com/channel/UC…) albo samą nazwę z „@”, np. @nazwa.');
    return `@${handle[1]}`;
  },
  kick(raw) {
    const v = bare(raw);
    const m = /^(?:kick\.com\/)?@?([A-Za-z0-9_-]{3,25})$/i.exec(v);
    if (!m) throw new UserError('Kanał na Kicku wpisz jako link (https://kick.com/nazwa) albo samą nazwę kanału.');
    return m[1].toLowerCase();
  },
  tiktok(raw) {
    const v = bare(raw).replace(/\/live$/i, '');
    const m = /^(?:tiktok\.com\/)?@?([A-Za-z0-9._]{2,24})$/i.exec(v);
    if (!m) throw new UserError('Konto na TikToku wpisz jako link (https://tiktok.com/@nazwa) albo samą nazwę z „@”, np. @nazwa.');
    return m[1].toLowerCase();
  },
};

/** The panel's fields → { twitch, youtube, kick, tiktok } (each a name or null) – at least one. */
function fieldsOf(body = {}) {
  const out = {};
  for (const platform of PLATFORMS) out[platform] = clean(body[platform]) ? PARSE[platform](body[platform]) : null;
  if (!PLATFORMS.some((platform) => out[platform])) throw new UserError('Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok.');
  return out;
}

/** The address of the channel (the card's buttons, the website). */
function channelUrl(platform, name) {
  if (!name) return null;
  if (platform === 'twitch') return `https://www.twitch.tv/${name}`;
  if (platform === 'youtube') return name.startsWith('@') ? `https://www.youtube.com/${name}` : `https://www.youtube.com/channel/${name}`;
  if (platform === 'kick') return `https://kick.com/${name}`;
  return `https://www.tiktok.com/@${name}`;
}

/** [{ platform, label, url }] – the channels a partner has, in the platforms' order. */
const links = (streamer) => (streamer ? PLATFORMS.filter((p) => streamer[p]).map((p) => ({ platform: p, label: LABELS[p], url: channelUrl(p, streamer[p]) })) : []);

/**
 * The partner's streamer data after a change in the panel: the new names, the YouTube channel id kept while the handle
 * stays, the live posts kept for the channels that did not change → { streamer, dropped: [{ channelId, messageId }] }.
 */
function carry(previous, names) {
  const live = {};
  const dropped = [];
  for (const [platform, state] of Object.entries(previous?.live ?? {})) {
    if (names && names[platform] && names[platform] === previous[platform]) live[platform] = state;
    else dropped.push(state);
  }
  if (!names) return { streamer: null, dropped };
  const sameYoutube = previous?.youtube && previous.youtube === names.youtube;
  return { streamer: { ...names, youtubeId: sameYoutube ? previous.youtubeId ?? null : null, youtubeFor: sameYoutube ? previous.youtubeFor ?? null : null, live }, dropped };
}

// ───────────── The platforms ─────────────
let fetcher = null;
/** Tests put their own fetch here (nothing leaves the computer). */
const setFetch = (fn) => (fetcher = fn ?? null);

class PlatformError extends Error {
  constructor(platform, message, status = null) {
    super(message);
    this.platform = platform;
    this.status = status;
  }
}

async function call(platform, url, init = {}) {
  let res;
  try {
    res = await (fetcher ?? globalThis.fetch)(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw new PlatformError(platform, `brak połączenia (${err?.message ?? err})`);
  }
  const body = /json/.test(res.headers?.get?.('content-type') ?? '') || init.json ? await res.json().catch(() => null) : await res.text().catch(() => '');
  if (!res.ok) {
    const detail = typeof body === 'string' ? body : body?.message ?? body?.error?.message ?? body?.error ?? '';
    throw new PlatformError(platform, `HTTP ${res.status}${detail ? ` – ${truncate(String(detail), 160)}` : ''}`, res.status);
  }
  return body;
}

/** An app token (client credentials) per platform, kept until shortly before it runs out. */
const tokens = new Map(); // platform → { token, until, for }
async function appToken(platform, url, idVar, secretVar) {
  const id = env(idVar);
  const kept = tokens.get(platform);
  if (kept && kept.for === id && kept.until > Date.now()) return kept.token;
  const form = new URLSearchParams({ client_id: id, client_secret: env(secretVar), grant_type: 'client_credentials' });
  const body = await call(platform, url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form.toString(), json: true });
  if (!body?.access_token) throw new PlatformError(platform, 'nie dostałem tokenu aplikacji – sprawdź klucze w .env');
  tokens.set(platform, { token: body.access_token, until: Date.now() + Math.max(60, Number(body.expires_in) || 3600) * 1000 - 60_000, for: id });
  return body.access_token;
}

/** A call with the app token – a token the platform refuses (401) is fetched again once. */
async function withToken(platform, tokenOf, request) {
  try {
    return await request(await tokenOf());
  } catch (err) {
    if (err?.status !== 401) throw err;
    tokens.delete(platform);
    return request(await tokenOf());
  }
}

const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
const time = (value) => {
  const ms = Date.parse(value ?? '');
  return Number.isFinite(ms) ? ms : null;
};
const https = (url) => (/^https:\/\/\S+$/.test(String(url ?? '')) ? String(url) : null);

/** Twitch: who of these logins is live → Map login → { url, title, game, since, thumb }. */
async function twitch(logins) {
  const out = new Map();
  const token = () => appToken('twitch', 'https://id.twitch.tv/oauth2/token', 'TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET');
  for (const part of chunks(logins, 100)) {
    const q = new URLSearchParams(part.map((l) => ['user_login', l]));
    q.set('first', '100');
    const body = await withToken('twitch', token, (t) => call('twitch', `https://api.twitch.tv/helix/streams?${q}`, { headers: { 'client-id': env('TWITCH_CLIENT_ID'), authorization: `Bearer ${t}`, accept: 'application/json' }, json: true }));
    for (const s of body?.data ?? []) {
      if (s?.type !== 'live' || !s.user_login) continue;
      const login = String(s.user_login).toLowerCase();
      out.set(login, { url: channelUrl('twitch', login), title: clean(s.title) || null, game: clean(s.game_name) || null, since: time(s.started_at), thumb: https(String(s.thumbnail_url ?? '').replace('{width}', '640').replace('{height}', '360')) });
    }
  }
  return out;
}

/** Kick: who of these channels is live → Map slug → { url, title, game, since, thumb }. */
async function kick(slugs) {
  const out = new Map();
  const token = () => appToken('kick', 'https://id.kick.com/oauth/token', 'KICK_CLIENT_ID', 'KICK_CLIENT_SECRET');
  for (const part of chunks(slugs, 50)) {
    const q = new URLSearchParams(part.map((s) => ['slug', s]));
    const body = await withToken('kick', token, (t) => call('kick', `https://api.kick.com/public/v1/channels?${q}`, { headers: { authorization: `Bearer ${t}`, accept: 'application/json' }, json: true }));
    for (const c of body?.data ?? []) {
      if (!c?.slug || !c.stream?.is_live) continue;
      const slug = String(c.slug).toLowerCase();
      out.set(slug, { url: channelUrl('kick', slug), title: clean(c.stream_title) || null, game: clean(c.category?.name) || null, since: time(c.stream.start_time), thumb: https(c.stream.thumbnail) });
    }
  }
  return out;
}

/** YouTube: '@handle' → the channel id (1 unit), null when YouTube has no such channel. */
async function youtubeChannel(handle) {
  const q = new URLSearchParams({ part: 'id', forHandle: handle, key: env('YOUTUBE_API_KEY') });
  const body = await call('youtube', `https://www.googleapis.com/youtube/v3/channels?${q}`, { headers: { accept: 'application/json' }, json: true });
  const id = body?.items?.[0]?.id;
  return /^UC[A-Za-z0-9_-]{22}$/.test(String(id ?? '')) ? id : null;
}

/**
 * YouTube: who of these channel ids is live → Map channel id → { url, title, game, since, thumb }, with `unsure`: the ids
 * whose feed did not open this time – nothing is known about them, the others go on (one channel that was deleted, or
 * that YouTube cannot show just now, must not switch everybody's „na żywo” off). A channel YouTube does not have (404)
 * is not live. Not one feed opened → the error, as for any platform that could not be asked.
 */
async function youtube(channelIds) {
  const out = new Map();
  out.unsure = new Set();
  const videos = [];
  let failed = 0;
  for (const id of channelIds) {
    // The channel's public feed lists its newest videos – a stream that is on is one of them.
    let feed;
    try {
      feed = await call('youtube', `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`, { headers: { accept: 'application/atom+xml, application/xml, text/xml' } });
    } catch (err) {
      if (err.status !== 404) {
        failed += 1;
        if (failed === channelIds.length) throw err;
        out.unsure.add(id);
      }
      warnChannel(id, err);
      continue;
    }
    const found = [...String(feed).matchAll(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/g)].slice(0, YOUTUBE_VIDEOS).map((m) => m[1]);
    videos.push(...found);
  }
  for (const part of chunks([...new Set(videos)], 50)) {
    const q = new URLSearchParams({ part: 'snippet,liveStreamingDetails', id: part.join(','), key: env('YOUTUBE_API_KEY') });
    const body = await call('youtube', `https://www.googleapis.com/youtube/v3/videos?${q}`, { headers: { accept: 'application/json' }, json: true });
    for (const v of body?.items ?? []) {
      const s = v?.snippet;
      if (!s || s.liveBroadcastContent !== 'live' || !s.channelId || v.liveStreamingDetails?.actualEndTime) continue;
      if (out.has(s.channelId)) continue;
      const thumbs = s.thumbnails ?? {};
      out.set(s.channelId, { url: `https://www.youtube.com/watch?v=${v.id}`, title: clean(s.title) || null, game: null, since: time(v.liveStreamingDetails?.actualStartTime), thumb: https((thumbs.maxres ?? thumbs.standard ?? thumbs.high ?? thumbs.medium)?.url) });
    }
  }
  return out;
}

const tiktokAt = { rest: 0, next: {} }; // until when TikTok is left alone; where the next round starts when there are many names (per list)
let pause = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * TikTok: who of these names is live → Map name → { url, title, game, since, thumb }, with `unsure`: the names not asked
 * this time. An answer names the account's last room: status 2 = on now, 4 = over; „user_not_found” is also what an account
 * that never went live gets. Anything else is a refusal → the error (what was learned before it is not used: next time).
 */
async function tiktok(names, now = Date.now(), list = 'partners') {
  if (now < tiktokAt.rest) return null;
  const out = new Map();
  out.unsure = new Set();
  const start = names.length > TIKTOK_ROUND ? (tiktokAt.next[list] ?? 0) % names.length : 0;
  const turn = [...names.slice(start), ...names.slice(0, start)];
  for (const name of turn.slice(TIKTOK_ROUND)) out.unsure.add(name);
  tiktokAt.next[list] = start + TIKTOK_ROUND;
  for (const [i, name] of turn.slice(0, TIKTOK_ROUND).entries()) {
    if (i) await pause(TIKTOK_GAP_MS);
    let body;
    try {
      body = await call('tiktok', `https://www.tiktok.com/api-live/user/room/?${new URLSearchParams({ aid: '1988', sourceType: '54', uniqueId: name })}`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; StreamStatus/1.0)', accept: 'application/json' }, json: true });
      const room = body?.data?.liveRoom;
      if (body?.message !== 'user_not_found' && (body?.statusCode !== 0 || !body.data?.user)) throw new PlatformError('tiktok', 'TikTok nie odpowiedział na pytanie o live');
      if (room?.status !== 2) continue;
      const since = Number(room.startTime) > 0 ? Number(room.startTime) * 1000 : null;
      out.set(name, { url: `${channelUrl('tiktok', name)}/live`, title: clean(room.title) || null, game: null, since, thumb: https(room.squareCoverImg || room.coverUrl) });
    } catch (err) {
      tiktokAt.rest = now + TIKTOK_REST_MS;
      throw err;
    }
  }
  return out;
}

/** Who of these names is live – for others than the partners (🎬 Media: src/features/mediawatch.js). → the Map, or null while TikTok is left alone. */
const liveOf = (platform, names, now = Date.now()) => ({ twitch, kick, tiktok: (list) => tiktok(list, now, 'media') })[platform](names);

// ───────────── The posts on the partner's channel ─────────────
const plain = (value) => require('discord.js').escapeMarkdown(String(value ?? ''), { maskedLink: true, heading: true, bulletedList: true, numberedList: true });

/** „🔴 Kraina Craftu jest teraz na żywo na Twitchu!” – the title, the game, the picture and „Oglądaj na Twitchu”. */
function liveCard(partner, platform, live) {
  const c = container(COLORS[platform]);
  const lines = [`## 🔴 ${plain(partner.name)} jest teraz na żywo ${ON[platform]}!`];
  if (live.title) lines.push(`> **${plain(truncate(live.title, 200))}**`);
  if (live.game) lines.push(`-# 🎮 ${plain(truncate(live.game, 80))}`);
  header(c, lines.join('\n'));
  if (live.thumb) c.addMediaGalleryComponents(gallery(live.thumb));
  c.addTextDisplayComponents(text(`-# ${LABELS[platform]}${live.since ? ` · na żywo od ${ts(live.since, 'R')}` : ''} · ta wiadomość zniknie, gdy stream się skończy`));
  c.addActionRowComponents(row(linkBtn(live.url, WATCH[platform], '🔴')));
  return v2(c);
}

/** Deletes one live post – a post or channel that is gone already is what we wanted. → true when it is gone. */
async function deletePost(guild, state) {
  if (!state?.messageId) return true;
  const channel = await spot(guild, state.channelId);
  if (channel === undefined) return false;
  if (!channel) return true;
  await awake(channel);
  const message = await channel.messages.fetch(state.messageId).catch((err) => (gone(err) ? null : undefined));
  if (message === undefined) return false;
  if (!message) return true;
  return message.delete().then(() => true, (err) => gone(err));
}

/** The live posts of a partner that changed (a channel name changed, the add-on taken off) – deleted, never throws. */
async function dropPosts(guild, states = []) {
  for (const state of states) await deletePost(guild, state).catch(() => false);
}

// ───────────── A round ─────────────
const warned = new Map(); // platform → when it was last said
const trouble = new Map(); // platform → { at, message } – the last round could not ask it (the panel says so)
function warn(platform, err, now = Date.now()) {
  trouble.set(platform, { at: now, message: truncate(String(err?.message ?? err), 200) });
  if (now - (warned.get(platform) ?? 0) < WARN_EVERY_MS) return;
  warned.set(platform, now);
  const keys = KEYS[platform].join(' i ');
  const hint = keys && (err?.status === 401 || err?.status === 403 || err?.status === 400) ? ` – sprawdź ${keys} w .env` : '';
  console.warn(`🎥 Streamerzy: nie udało się sprawdzić, kto ma live ${ON[platform]} (${err?.message ?? err})${hint}. Spróbuję ponownie za ${(platform === 'tiktok' ? TIKTOK_REST_MS : POLL_MS) / 60_000} min.`);
}

/** One YouTube channel that does not open – said once in a while, with the channel, so the owner can correct it in the panel. */
function warnChannel(id, err, now = Date.now()) {
  if (now - (warned.get(`youtube:${id}`) ?? 0) < WARN_EVERY_MS) return;
  warned.set(`youtube:${id}`, now);
  console.warn(`🎥 Streamerzy: kanał YouTube ${id} się nie otwiera (${err?.message ?? err}) – sprawdź go w /admin → Partnerstwa. Pozostałe kanały sprawdzam dalej.`);
}

/** Whose streams are followed: the add-on or a streamer of their own, with a place of ours to post in (p.discord.channelId – a streamer has one also without a Discord server of their own). */
const followed = (guildId) => db.guild(guildId).partners.filter((p) => p.streamer && p.discord?.channelId);

/**
 * Asks every platform with keys once about everyone on it, then posts what started and deletes what ended.
 * → { started, ended } (how many posts) – a platform that could not be asked changes nothing this round.
 */
async function round(guild, now = Date.now()) {
  const partners = followed(guild.id);
  const result = { started: 0, ended: 0 };
  if (!partners.length) return result;
  let changed = false;
  const answers = {}; // platform → Map key → live (undefined: the platform was not asked)

  // YouTube needs channel ids: a handle is looked up once and remembered.
  if (configured('youtube')) {
    for (const p of partners) {
      const s = p.streamer;
      if (!s.youtube || s.youtube.startsWith('UC') || s.youtubeFor === s.youtube) continue; // (null: YouTube has no such channel)
      try {
        s.youtubeId = await youtubeChannel(s.youtube);
        s.youtubeFor = s.youtube;
        changed = true;
      } catch (err) {
        warn('youtube', err, now);
      }
    }
  }
  const keyOf = (platform, s) => (platform === 'youtube' ? (s.youtube?.startsWith('UC') ? s.youtube : s.youtubeFor === s.youtube ? s.youtubeId : null) : s[platform]);
  const ask = { twitch, kick, youtube, tiktok: (names) => tiktok(names, now) };
  for (const platform of FOLLOWED) {
    if (!configured(platform)) continue;
    const keys = [...new Set(partners.map((p) => keyOf(platform, p.streamer)).filter(Boolean))];
    if (!keys.length) continue;
    try {
      answers[platform] = await ask[platform](keys);
      if (answers[platform]) trouble.delete(platform);
    } catch (err) {
      warn(platform, err, now);
    }
  }

  for (const p of partners) {
    const s = p.streamer;
    s.live ??= {};
    for (const platform of FOLLOWED) {
      const state = s.live[platform];
      // The keys were taken out of .env, or the name is gone: the stream can't be followed any more – its post goes.
      if (state && (!configured(platform) || !s[platform])) {
        if (await deletePost(guild, state)) {
          delete s.live[platform];
          result.ended += 1;
          changed = true;
        }
        continue;
      }
      const answer = answers[platform];
      const key = keyOf(platform, s);
      if (!answer || !key || answer.unsure?.has(key)) {
        // TikTok can stay silent for days: a „na żywo” nobody can confirm any more is not left standing.
        if (platform === 'tiktok' && state && now - (state.seen ?? state.since ?? now) > STALE_MS && (await deletePost(guild, state))) {
          delete s.live[platform];
          result.ended += 1;
          changed = true;
        }
        continue;
      }
      const live = answer.get(key);
      if (live && !state) {
        const channel = await spot(guild, p.discord.channelId);
        if (!channel?.isTextBased?.()) continue;
        const sent = await channel.send(liveCard(p, platform, live)).catch((err) => (console.warn(`🎥 Streamerzy: nie udało się wysłać informacji o live ${p.name} na Discordzie:`, err?.message ?? err), null));
        if (!sent) continue;
        s.live[platform] = { channelId: channel.id, messageId: sent.id, url: live.url, title: live.title, since: live.since ?? now, ...(platform === 'tiktok' && { seen: now }), missed: 0 };
        result.started += 1;
        changed = true;
      } else if (live && state) {
        if (platform === 'tiktok') state.seen = now;
        if (state.missed) {
          state.missed = 0;
          changed = true;
        }
      } else if (!live && state) {
        state.missed = (state.missed ?? 0) + 1;
        changed = true;
        if (state.missed >= MISSED_TO_END && (await deletePost(guild, state))) {
          delete s.live[platform];
          result.ended += 1;
        }
      }
    }
  }
  if (changed) db.save();
  return result;
}

// ───────────── For the panel ─────────────
/** Which platforms the bot follows now, and what is missing in .env for the others. */
const status = () =>
  Object.fromEntries(PLATFORMS.map((p) => [p, { label: LABELS[p], followed: FOLLOWED.includes(p) && configured(p), keys: KEYS[p], missing: KEYS[p].filter((k) => !env(k)), possible: FOLLOWED.includes(p), ...(trouble.has(p) && { trouble: trouble.get(p) }) }]));

/** The platforms a partner is live on now (from the last round). */
const liveNow = (streamer) => Object.keys(streamer?.live ?? {}).filter((p) => streamer.live[p]?.messageId && !streamer.live[p].missed);

// ───────────── The timer ─────────────
let timer = null;
let busy = false;
async function tick(client) {
  if (busy) return;
  busy = true;
  try {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (!db.guild(guild.id).partners?.length) continue;
      await round(guild).catch((err) => console.warn('🎥 Streamerzy:', err?.message ?? err));
    }
  } finally {
    busy = false;
  }
}

hooks.on('ready', (client) => {
  if (!require('../lib/profile').launcher || timer) return;
  setTimeout(() => tick(client), FIRST_ROUND_MS).unref?.();
  timer = setInterval(() => tick(client), POLL_MS);
  timer.unref?.();
});

module.exports = {
  PLATFORMS, FOLLOWED, LABELS, ON, KEYS, POLL_MS, MISSED_TO_END,
  fieldsOf, channelUrl, links, carry, parse: (platform, raw) => PARSE[platform](raw), liveCard, round, status, liveNow, dropPosts, configured, setFetch, liveOf, youtubeChannel,
  TIKTOK_REST_MS, TIKTOK_ROUND, STALE_MS,
  _reset: () => (tokens.clear(), warned.clear(), trouble.clear(), (tiktokAt.rest = 0), (tiktokAt.next = {}), (pause = async () => {})),
};
