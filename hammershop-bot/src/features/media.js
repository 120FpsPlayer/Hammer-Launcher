'use strict';

/**
 * 🎬 Media – the creators' programme of the Hammer Launcher server (the owner, 20 December: „media dostaje hammer+ i
 * 1000 młotków miesięcznie, role media i kanał, gdzie może wysyłać swoje video, ale za to musi najmniej 2-3 video
 * wysłać na tiktoka/instagrama lub gdzieś tam z hashtagiem #hammerclient i tagiem @hammerlauncherclient”).
 *
 *   • Creators (the owner, 20 December: „na admin panelu … muszę wpisać tam jego dane, nicki z youtube i tiktoka itd,
 *     żeby linki były weryfikowane, czy to jego konto”): /admin → „Media” keeps each creator's Discord account, Minecraft
 *     nick and their accounts on TikTok, YouTube, Instagram, X, Twitch, Kick and Facebook (src/web/mediaadmin.js); adding
 *     one there gives the 🎬 Streamer / Media role, removing takes it. Streamers from „Partnerzy i streamerzy” are on that
 *     list by themselves (src/features/streamermedia.js) – since 30 December streamer and Media are one rank.
 *   • Films („liczą się tylko filmy, które ktoś z zespołu zatwierdzi przyciskiem „Zatwierdź” … w panelu admin lub na
 *     kanale w logach serwera”): a member with the role posts film links on #📹 filmy-media. Each new link becomes a film
 *     waiting for the team (⏳ under the post) and a card on #📋 logi-serwera with „Zatwierdź” / „Odrzuć”: who posted it,
 *     the link and whether the account named in the link is the creator's own (accountOf / matchOf – only where the link
 *     carries the nick: TikTok, YouTube @, X, Kick, Twitch, some Instagram / Facebook links; Shorts, reels and short links
 *     are checked by eye). The team decides there or in /admin → „Media”; the card, the reaction under the post (✅ / ❌)
 *     and the panel follow. A film counts in the Polish month it was posted, only once approved; a deleted post stops
 *     counting; a link already posted (by anyone) is not taken again (🔁). Whether a film has #hammerclient and
 *     @hammerlauncherclient and shows the real game is the team's check before approving.
 *   • Reward: from the 1st of a month at 12:00 Polish time the month before is paid once – as soon as no film of that
 *     month waits for the team, at the latest on the (1 + WAIT_DAYS)th at 12:00. Every member who has the role then and
 *     has at least MIN_VIDEOS approved films (or what their own terms ask) gets their own one-use gift code by DM (HAMMERS młotki + Hammer+ for
 *     PLUS_DAYS days, valid CODE_DAYS days – entered in the launcher's Sklep → „Hammer+ i młotki” → „Mam kod”,
 *     src/web/giftcodes.js, kind 'media'); those with fewer get a reminder. One code per member and month (the code's
 *     key), DMs resume after a restart, closed DMs are counted. The log channel gets one summary – never a code; the codes
 *     are in /admin → „Kody” → „Kody-prezenty” (source „program Media”).
 *   • Own terms (the owner, 30 December: „mam gościa, który ma Hammer+ … chcę mu młotki dawać za filmiki, streamy … żebym mógł
 *     wybrać, co dostaje, ile filmików”): each creator can have their own reward in /admin → „Media” – młotki and Hammer+ (or
 *     none) for a number of films a month, and / or młotki for every approved film and stream; streams count or not. Without
 *     them the programme's own numbers below hold. What stands there on the day of the payout counts. Only 👑 CEO and
 *     🔱 Co-CEO set them (src/web/mediaadmin.js) – they are worth currency.
 *
 * State per guild in db.guild(id).media:
 *   creators: { discordId: { id, mc, accounts: { tiktok, youtube, … }, note, terms: null | { hammers, plusDays, min, streams,
 *               perFilm, perStream }, addedAt, addedBy, updatedAt } }
 *   films: { filmId: { id, user, link, url, messageId, channelId, month, at, status: 'pending'|'ok'|'no'|'gone', was, kind: 'film'|'stream' (only when the team said so – else kindOf),
 *            by, decidedAt, logChannelId, logMessageId } }
 *   paid: { 'YYYY-MM': { done, at, sent: { userId: giftId }, reminded: { userId: true }, closed: [userId], waitNoted } }
 */

const crypto = require('node:crypto');
const { ButtonStyle } = require('discord.js');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { COLORS } = require('../lib/theme');
const { container, text, divider, btn, linkBtn, row, v2 } = require('../lib/v2');

const HAMMERS = 1000;
const PLUS_DAYS = 31;
// 2–3 films a week (the owner, 20 December: „chodzi mi o 2-3 tygodniowo filmików, więc na miesiąc najmniej 7 filmów”).
const MIN_VIDEOS = 7;
const WEEKLY = '2–3';
// What people read is only „2–3 filmy tygodniowo” (the owner, 20 December: „nie pisz, że min. 7 w miesiącu”); MIN_VIDEOS
// stays the bot's own count (the team sees it in /admin → „Media”).
/** What every creator without terms of their own gets. */
const DEFAULT_TERMS = Object.freeze({ hammers: HAMMERS, plusDays: PLUS_DAYS, min: MIN_VIDEOS, streams: true, perFilm: 0, perStream: 0 });
const LIMITS = { hammers: 50_000, plusDays: 366, min: 60, each: 5_000 };
const CODE_DAYS = 30;
const PAY_HOUR = 12; // Polish time, on the 1st
const WAIT_DAYS = 2; // films still waiting for the team hold the payout until the 3rd at PAY_HOUR
const ROLE_KEY = 'media';
const CHANNEL_KEY = 'mediaVideos';
const ZONE = 'Europe/Warsaw';
const LOOK_MS = 5 * 60_000;
const FIRST_LOOK_MS = 70_000;
const KEEP_MONTHS = 6;
const DM_GAP_MS = 1500;
const MARKS = { pending: '⏳', ok: '✅', no: '❌' };
const AGAIN = '🔁';

const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MONTHS_IN = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];

/** The platforms a creator can have an account on – and whose links count as a film. */
const PLATFORMS = {
  tiktok: { name: 'TikTok', hosts: ['tiktok.com'], example: '@nick' },
  youtube: { name: 'YouTube', hosts: ['youtube.com', 'youtu.be'], example: '@nick' },
  instagram: { name: 'Instagram', hosts: ['instagram.com'], example: 'nick' },
  x: { name: 'X (Twitter)', hosts: ['x.com', 'twitter.com'], example: 'nick' },
  twitch: { name: 'Twitch', hosts: ['twitch.tv'], example: 'nick' },
  kick: { name: 'Kick', hosts: ['kick.com'], example: 'nick' },
  facebook: { name: 'Facebook', hosts: ['facebook.com', 'fb.watch'], example: 'nick' },
};
const VIDEO_HOSTS = Object.values(PLATFORMS).flatMap((p) => p.hosts);
const URL_RE = /https?:\/\/[^\s<>()[\]"']+/gi;

const clockParts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });

/** { month: 'YYYY-MM', day, hour } in Polish time. */
function clock(ms) {
  const p = Object.fromEntries(clockParts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { month: `${p.year}-${p.month}`, day: Number(p.day), hour: Number(p.hour) };
}

function previousMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 'grudzień 2026' / 'w grudniu 2026'. */
const monthName = (month) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const monthIn = (month) => `w ${MONTHS_IN[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** One film link written one way (host without www. / m., no tracking query, YouTube keeps its video id) – or null. */
function normalize(raw) {
  let u;
  try {
    u = new URL(String(raw).replace(/[.,!?;:]+$/, ''));
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(?:www|m|vm|vt|mobile)\./, '');
  if (!VIDEO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  const path = u.pathname.replace(/\/+$/, '');
  if (!path) return null; // a bare platform address is not a film
  const watch = path === '/watch' && (host.endsWith('youtube.com') || host.endsWith('facebook.com')); // the film's number is in the query
  const v = watch ? u.searchParams.get('v') : null;
  if (watch && !v) return null;
  return `${host}${path}${v ? `?v=${v}` : ''}`;
}

/** The distinct film links in a message's text – a link to somebody's profile is welcome there too, only it is no film. */
function linksOf(content) {
  return [...new Set((String(content ?? '').match(URL_RE) ?? []).map(normalize).filter((link) => link && !isProfile(link)))].slice(0, 10);
}

const YOUTUBE_TABS = ['videos', 'shorts', 'streams', 'featured', 'playlists', 'community', 'about', 'posts'];
/**
 * The address of a profile („moje sociale”): tiktok.com/@nick, youtube.com/@nick, instagram.com/nick, x.com/nick,
 * facebook.com/nick. Twitch and Kick have one address for the profile and the stream – that one is the stream.
 */
function isProfile(link) {
  const platform = platformOf(link);
  const [host, ...rest] = String(link ?? '').split('?')[0].split('/');
  const path = rest.filter(Boolean);
  const first = path[0] ?? '';
  if (platform === 'tiktok') return host === 'tiktok.com' && path.length === 1 && first.startsWith('@');
  if (platform === 'youtube') {
    const at = first.startsWith('@') ? 1 : ['c', 'channel', 'user'].includes(first) ? 2 : 0;
    return Boolean(at) && host === 'youtube.com' && (path.length <= at || (path.length === at + 1 && YOUTUBE_TABS.includes(path[at])));
  }
  if (platform === 'instagram') return path.length === 1 && !['reel', 'reels', 'p', 'tv', 'stories'].includes(first);
  if (platform === 'x') return path.length === 1 && host !== 'pic.twitter.com';
  if (platform === 'facebook') return host === 'facebook.com' && path.length === 1 && !['watch', 'reel', 'share', 'story.php', 'permalink.php', 'photo.php'].includes(first);
  return false;
}

/** The platform key of a normalized link ('tiktok', 'youtube', …) or null. */
function platformOf(link) {
  const host = String(link ?? '').split('/')[0];
  for (const [key, p] of Object.entries(PLATFORMS)) if (p.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return key;
  return null;
}

/** A nick as typed (with @, as a profile link, any case) → the bare lower-case nick, or null. */
function cleanNick(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^(?:https?:\/\/|www\.)/i.test(s) || /^[a-z0-9.-]+\.[a-z]{2,}\//i.test(s)) {
    try {
      const u = new URL(/^https?:/i.test(s) ? s : `https://${s}`);
      const parts = u.pathname.split('/').filter(Boolean);
      s = ['c', 'user', 'channel'].includes(parts[0]?.toLowerCase()) ? parts[1] ?? '' : parts[0] ?? '';
    } catch {
      return null;
    }
  }
  if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) return s; // a YouTube channel's number – its letters' case matters
  s = s.replace(/^@+/, '').toLowerCase();
  return /^[\p{L}\p{N}._-]{1,40}$/u.test(s) ? s : null;
}

const SEG = (s) => cleanNick(s);

/**
 * Which account a normalized film link names → { platform, nick } (nick null when the link does not carry it – YouTube
 * Shorts and watch links, Instagram reels, short links, Facebook reels and shares, Twitch videos…).
 */
function accountOf(link) {
  const platform = platformOf(link);
  if (!platform) return { platform: null, nick: null };
  const [host, ...rest] = String(link).split('?')[0].split('/');
  const parts = rest.filter(Boolean);
  const first = parts[0] ?? '';
  let nick = null;
  if (platform === 'tiktok') {
    if (!host.includes('.tiktok.com') && first.startsWith('@')) nick = SEG(first);
  } else if (platform === 'youtube') {
    if (host === 'youtube.com' && first.startsWith('@')) nick = SEG(first);
  } else if (platform === 'instagram') {
    if (parts.length >= 3 && ['reel', 'reels', 'p', 'tv'].includes(parts[1]) && !['reel', 'reels', 'p', 'tv', 'stories'].includes(first)) nick = SEG(first);
    else if (first === 'stories' && parts[1]) nick = SEG(parts[1]);
  } else if (platform === 'x') {
    if (parts[1] === 'status' && !['i', 'intent', 'home'].includes(first)) nick = SEG(first);
  } else if (platform === 'twitch') {
    if (host === 'twitch.tv' && first && !['videos', 'directory', 'p'].includes(first)) nick = SEG(first);
  } else if (platform === 'kick') {
    if (first && !['video', 'videos', 'clips', 'categories'].includes(first)) nick = SEG(first);
  } else if (platform === 'facebook') {
    if (host === 'facebook.com' && parts[1] === 'videos' && !['watch', 'reel', 'share', 'story.php', 'groups', 'profile.php'].includes(first)) nick = SEG(first);
  }
  return { platform, nick };
}

/** A film or a stream? Twitch and Kick channels and recordings, YouTube /live/ and a TikTok, Facebook or Instagram live – their clips are films. */
function kindOf(link) {
  const [host, ...rest] = String(link ?? '').split('?')[0].split('/');
  const platform = platformOf(link);
  const path = rest.filter(Boolean);
  if (platform === 'twitch') return host.startsWith('clips.') || path.includes('clip') ? 'film' : 'stream';
  if (platform === 'kick') return path.includes('clips') || path.includes('clip') ? 'film' : 'stream';
  if (platform === 'youtube') return path[0] === 'live' || path.at(-1) === 'live' ? 'stream' : 'film'; // youtube.com/live/…, youtube.com/@nick/live
  if (platform === 'tiktok' || platform === 'facebook' || platform === 'instagram') return path.at(-1) === 'live' ? 'stream' : 'film';
  return 'film';
}
const filmKind = (f) => f.kind ?? kindOf(f.link);

/** The address of a channel, not of one recording (twitch.tv/nick): the same link again on another day is another stream. */
function isChannel(link) {
  const path = String(link ?? '').split('?')[0].split('/').slice(1).filter(Boolean);
  const platform = platformOf(link);
  return ((platform === 'twitch' || platform === 'kick') && path.length === 1 && kindOf(link) === 'stream') || (path.at(-1) === 'live' && kindOf(link) === 'stream');
}
const dayParts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
/** The number of a TikTok or YouTube film in its link, whichever way the link is written – or null. */
function filmNumber(link) {
  const tiktok = /^tiktok\.com\/@[^/]+\/(?:video|photo)\/(\d+)/.exec(link)?.[1];
  if (tiktok) return `tiktok:${tiktok}`;
  const youtube = /^(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/))([A-Za-z0-9_-]{11})(?:$|[/?])/.exec(link)?.[1];
  return youtube ? `youtube:${youtube}` : null;
}
/** What makes a film one film: its number, else its link – a channel's together with the Polish day. */
const keyOf = (f) => (isChannel(f.link) ? `${f.link}|${f.at ? dayParts.format(new Date(f.at)) : ''}` : filmNumber(f.link) ?? f.link);

function state(guildId) {
  const g = db.guild(guildId);
  g.media ??= {};
  g.media.creators ??= {};
  g.media.films ??= {};
  g.media.paid ??= {};
  // Before the team approved films (20 December) every link counted at once – they wait for the team now.
  if (g.media.posts) {
    for (const [month, users] of Object.entries(g.media.posts)) {
      for (const [user, posts] of Object.entries(users ?? {})) {
        for (const [messageId, links] of Object.entries(posts ?? {})) {
          for (const link of links ?? []) {
            const id = crypto.randomBytes(5).toString('hex');
            g.media.films[id] = { id, user, link, url: `https://${link}`, messageId, channelId: null, month, at: null, status: 'pending', by: null, decidedAt: null, logChannelId: null, logMessageId: null };
          }
        }
      }
    }
    delete g.media.posts;
  }
  return g.media;
}

/** Old months go – films after KEEP_MONTHS, payouts after a year. */
function prune(s, month) {
  const keep = new Set([month]);
  let m = month;
  for (let i = 1; i < KEEP_MONTHS; i += 1) keep.add((m = previousMonth(m)));
  for (const [id, f] of Object.entries(s.films)) if (!keep.has(f.month) && f.month < month) delete s.films[id];
  for (let i = KEEP_MONTHS; i < 12; i += 1) keep.add((m = previousMonth(m)));
  for (const k of Object.keys(s.paid)) if (!keep.has(k) && k < month) delete s.paid[k];
}

const filmList = (guildId) => Object.values(state(guildId).films);

/** The links of a member's films in a month with a status (approved by default). */
function filmsOf(guildId, month, userId, status = 'ok') {
  return [...new Map(filmList(guildId).filter((f) => f.month === month && f.user === userId && f.status === status).map((f) => [keyOf(f), f.link])).values()];
}

/** How many approved films a member has in a month. */
const countOf = (guildId, month, userId) => filmsOf(guildId, month, userId).length;

/** What a member's approved posts of a month are worth under their terms: { films, streams, counted } – streams only where they count. */
function score(guildId, month, userId, terms = termsOf(guildId, userId)) {
  const one = new Map(filmList(guildId).filter((f) => f.month === month && f.user === userId && f.status === 'ok').map((f) => [keyOf(f), f]));
  const out = { films: 0, streams: 0, counted: 0 };
  for (const f of one.values()) out[filmKind(f) === 'stream' ? 'streams' : 'films'] += 1;
  out.counted = out.films + (terms.streams ? out.streams : 0);
  return out;
}

/** { ok, pending, no } of a member in a month. */
function tally(guildId, month, userId) {
  const out = { ok: 0, pending: 0, no: 0 };
  const seen = new Set();
  for (const f of filmList(guildId)) {
    if (f.month !== month || f.user !== userId || !(f.status in out) || seen.has(`${f.status}|${keyOf(f)}`)) continue;
    seen.add(`${f.status}|${keyOf(f)}`);
    out[f.status] += 1;
  }
  return out;
}

const pendingIn = (guildId, month) => filmList(guildId).filter((f) => f.month === month && f.status === 'pending').length;

// ───────────── Creators (the panel) ─────────────

const creatorOf = (guildId, userId) => state(guildId).creators[userId] ?? null;

const problem = (status, message) => Object.assign(new Error(message), { status });

// ───────────── What a creator gets ─────────────

const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const coins = (n) => `${Number(n).toLocaleString('pl-PL')} ${plural(n, 'młotek', 'młotki', 'młotków')}`;
const days = (n) => `${n} ${plural(n, 'dzień', 'dni', 'dni')}`;
const filmsWord = (n) => `${n} ${plural(n, 'film', 'filmy', 'filmów')}`;
const streamsWord = (n) => `${n} ${plural(n, 'stream', 'streamy', 'streamów')}`;

/** The creator's own terms, or the programme's. */
const termsOf = (guildId, userId) => creatorOf(guildId, userId)?.terms ?? DEFAULT_TERMS;

/** The form's terms → clean ones, null for „jak wszyscy”. Throws a 400 with a Polish message. */
function cleanTerms(raw) {
  if (raw === null || raw === undefined) return null;
  const whole = (value, max, what) => {
    const n = value === '' || value === null || value === undefined ? 0 : Number(value);
    if (!Number.isInteger(n) || n < 0 || n > max) throw problem(400, `${what}: wpisz całą liczbę od 0 do ${max.toLocaleString('pl-PL')}.`);
    return n;
  };
  const streams = raw.streams !== false;
  const t = {
    hammers: whole(raw.hammers, LIMITS.hammers, 'Młotki co miesiąc'),
    plusDays: whole(raw.plusDays, LIMITS.plusDays, 'Hammer+ (dni)'),
    min: whole(raw.min, LIMITS.min, 'Ile filmów w miesiącu'),
    streams,
    perFilm: whole(raw.perFilm, LIMITS.each, 'Młotki za każdy film'),
    perStream: streams ? whole(raw.perStream, LIMITS.each, 'Młotki za każdy stream') : 0,
  };
  if (!t.hammers && !t.plusDays && !t.perFilm && !t.perStream) throw problem(400, 'Ustaw, co ta osoba dostaje: młotki, Hammer+ albo młotki za każdy film lub stream.');
  if ((t.hammers || t.plusDays) && !t.min) throw problem(400, 'Wpisz, ile filmów w miesiącu trzeba zrobić, żeby dostać nagrodę (co najmniej 1).');
  if (!t.hammers && !t.plusDays) t.min = 0; // nothing is given for a number of films
  return t;
}
const sameTerms = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The terms in words, one line each. */
function termsLines(t) {
  const lines = [];
  const month = [t.hammers ? coins(t.hammers) : null, t.plusDays ? `Hammer+ na ${days(t.plusDays)}` : null].filter(Boolean).join(' i ');
  if (month) lines.push(`${month} – za co najmniej ${filmsWord(t.min)}${t.streams ? ' (streamy też się liczą)' : ''} w miesiącu`);
  if (t.perFilm) lines.push(`${coins(t.perFilm)} za każdy zatwierdzony film`);
  if (t.perStream) lines.push(`${coins(t.perStream)} za każdy zatwierdzony stream`);
  return lines;
}

/** What a month's score brings: { hammers, plusDays, month: the monthly part was reached }. */
function rewardOf(t, s) {
  const month = Boolean(t.min) && s.counted >= t.min;
  const hammers = (month ? t.hammers : 0) + s.films * t.perFilm + (t.streams ? s.streams * t.perStream : 0);
  return { hammers: Math.min(hammers, LIMITS.hammers * 2), plusDays: month ? t.plusDays : 0, month };
}

/** Saves a creator from the panel's form → the creator. body: { discord, mc, accounts: { tiktok, … }, note, terms? (left out: as they were; null: like everybody) }. */
function saveCreator(guildId, body, { by = null, now = Date.now() } = {}) {
  const id = String(body?.discord ?? body?.id ?? '').trim();
  if (!/^\d{17,20}$/.test(id)) throw problem(400, 'Wybierz konto Discord twórcy z listy.');
  const mc = String(body?.mc ?? '').trim();
  if (mc && !/^[A-Za-z0-9_]{3,16}$/.test(mc)) throw problem(400, 'Nick Minecraft ma 3–16 znaków: litery, cyfry i _.');
  const accounts = {};
  for (const key of Object.keys(PLATFORMS)) {
    const raw = String(body?.accounts?.[key] ?? '').trim();
    if (!raw) continue;
    const nick = cleanNick(raw);
    if (!nick) throw problem(400, `Konto ${PLATFORMS[key].name}: wpisz sam nick (np. ${PLATFORMS[key].example}) albo link do profilu.`);
    accounts[key] = nick;
  }
  if (!Object.keys(accounts).length) throw problem(400, 'Wpisz przynajmniej jedno konto twórcy (TikTok, YouTube, Instagram…) – po nim bot sprawdza linki.');
  const note = String(body?.note ?? '').trim().slice(0, 200);
  const s = state(guildId);
  const was = s.creators[id];
  const terms = body?.terms === undefined ? was?.terms ?? null : cleanTerms(body.terms);
  s.creators[id] = { id, mc: mc || null, accounts, note: note || null, ...(terms && { terms }), addedAt: was?.addedAt ?? now, addedBy: was?.addedBy ?? by, updatedAt: now }; // (typed by the team now: no `auto` – streamermedia.js)
  db.save();
  return { creator: s.creators[id], added: !was, termsChanged: !sameTerms(was?.terms, terms) };
}

function removeCreator(guildId, id) {
  const s = state(guildId);
  const was = s.creators[id];
  if (!was) throw problem(404, 'Tego twórcy nie ma na liście.');
  delete s.creators[id];
  // a streamer from „Partnerzy i streamerzy” taken out by hand is not put back by the next round (streamermedia.js)
  const streamer = require('./streamermedia').streamerOf(guildId, id);
  if (streamer) {
    delete streamer.member;
    delete streamer.memberFrom;
    streamer.memberOff = true;
  }
  db.save();
  return was;
}

/**
 * Since when somebody is in the programme: added in the panel, or came over from the old 🎥 Streamer role. Whoever came in
 * during a month is not told at its end that they made too few films – a reward they did earn comes all the same.
 */
const wholeMonth = (guildId, userId, month) => {
  const s = state(guildId);
  const from = Math.max(s.creators[userId]?.addedAt ?? 0, s.since?.[userId] ?? 0);
  return !from || clock(from).month < month;
};

/** Does the film's link name the creator's own account? → { result, platform, nick, expected }. */
function matchOf(guildId, film) {
  const { platform, nick: inLink } = accountOf(film.link);
  const nick = film.author ?? inLink; // (author: what the film's own page says – mediawatch.js)
  const creator = creatorOf(guildId, film.user);
  const expected = creator?.accounts?.[platform] ?? null;
  let result;
  if (!creator) result = 'unregistered';
  else if (!expected) result = 'noaccount';
  else if (!nick || (platform === 'youtube' && nick.startsWith('UC') !== expected.startsWith('UC'))) result = 'unknown'; // (a channel's number says nothing about a @name)
  else result = nick === expected ? 'yes' : 'no';
  return { result, platform, nick, expected, page: Boolean(film.author) };
}

/** One line about the match for the card and the panel. */
function matchText(m) {
  const p = PLATFORMS[m.platform]?.name ?? 'tej platformie';
  if (m.result === 'yes') return m.page ? `✅ To jego film – jest na koncie ${p} **@${m.nick}**` : `✅ Konto z linku zgadza się z panelem – ${p} **@${m.nick}**`;
  if (m.result === 'no') return `⚠️ ${m.page ? 'Ten film jest z konta' : 'W linku jest'} **@${m.nick}**, a w panelu ${p} **@${m.expected}** – to może nie być jego film`;
  if (m.result === 'unknown') return `❔ Z tego linku nie widać konta – otwórz film i sprawdź, czy to ${p} **@${m.expected}**`;
  if (m.result === 'noaccount') return `⚠️ W panelu nie ma jego konta ${p}${m.nick ? ` (w linku: **@${m.nick}**)` : ''} – dopisz je w /admin → Media albo sprawdź sam`;
  return `⚠️ Tego twórcy nie ma w panelu (/admin → Media) – dopisz jego konta${m.nick ? `; w linku: **@${m.nick}**` : ''}`;
}

// ───────────── The card on #📋 logi-serwera ─────────────

const LOOK = {
  pending: { title: '🎬 Film do sprawdzenia', stream: '🔴 Stream do sprawdzenia', color: COLORS.warning },
  ok: { title: '✅ Film zatwierdzony', stream: '✅ Stream zatwierdzony', color: COLORS.success },
  no: { title: '❌ Film odrzucony', stream: '❌ Stream odrzucony', color: COLORS.danger },
  gone: { title: '🗑️ Film usunięty z kanału', stream: '🗑️ Stream usunięty z kanału', color: COLORS.muted },
};

const unix = (ms) => Math.floor(ms / 1000);
const plainText = (value) => require('discord.js').escapeMarkdown(String(value ?? ''), { maskedLink: true, heading: true, bulletedList: true, numberedList: true });

/** Whether the film's own words carry the hashtag and our account – one line, or null while nobody has read them. */
function marksText(film) {
  if (!film.marks) return null;
  const { tag, at } = film.marks;
  if (tag && at) return '✅ W opisie jest #hammerclient i @hammerlauncherclient';
  const missing = [tag ? null : '#hammerclient', at ? null : '@hammerlauncherclient'].filter(Boolean).join(' ani ');
  return `⚠️ W ${platformOf(film.link) === 'youtube' || filmKind(film) === 'stream' ? 'tytule i opisie' : 'opisie'} nie ma ${missing}${film.marks.ours && !tag && !at ? ' (jest tylko nazwa)' : ''}`;
}

function openUrl(film) {
  const raw = /^https:\/\/[^\s]{1,500}$/.test(film.url ?? '') ? film.url : `https://${film.link}`;
  return raw.slice(0, 512);
}

function filmCard(guild, film) {
  const look = LOOK[film.status] ?? LOOK.pending;
  const creator = creatorOf(guild.id, film.user);
  const m = matchOf(guild.id, film);
  const t = tally(guild.id, film.month, film.user);
  const paid = Boolean(state(guild.id).paid[film.month]?.done);
  const c = container(look.color);
  c.addTextDisplayComponents(
    text(
      `## ${filmKind(film) === 'stream' ? look.stream : look.title}\n` +
        `<@${film.user}>${creator?.mc ? ` · Minecraft: **${creator.mc}**` : ''}\n` +
        `**${filmKind(film) === 'stream' ? 'Stream' : 'Link'}:** ${openUrl(film)}\n` +
        `**Konto:** ${matchText(m)}` +
        (film.marks ? `\n**Oznaczenie:** ${marksText(film)}` : '') +
        (film.title ? `\n> ${plainText(film.title.replace(/\s+/g, ' ').slice(0, 200))}` : ''),
    ),
  );
  c.addSeparatorComponents(divider());
  const lines = [`**${monthIn(film.month).replace(/^w/, 'W')}:** ${t.ok} zatwierdzonych · ${t.pending} czeka · ${t.no} odrzuconych`];
  if (creator?.terms) lines.push(`🎁 Własna nagroda: ${termsLines(creator.terms).join(' · ')}${filmKind(film) === 'stream' && !creator.terms.streams ? '\n⚠️ To stream – u tej osoby streamy się nie liczą' : ''}`);
  if (film.status === 'ok' || film.status === 'no') lines.push(`${film.status === 'ok' ? '✅ Zatwierdzone' : '❌ Odrzucone'} przez ${film.by ? `<@${film.by}>` : 'zespół'}${film.decidedAt ? ` · <t:${unix(film.decidedAt)}:R>` : ''}`);
  if (film.auto) lines.push('🤖 Film znalazł bot na koncie twórcy');
  if (film.status === 'gone') lines.push(film.twin ? 'To ten sam film, który jest już na liście – liczy się raz.' : 'Post z filmem usunięto z #filmy-media – ten film się nie liczy.');
  if (paid) lines.push('Ten miesiąc jest już rozliczony – zmiana nie zmieni nagrody.');
  c.addTextDisplayComponents(text(lines.join('\n')));
  const buttons = [];
  if (!paid && film.status === 'pending') buttons.push(btn(`media:ok:${film.id}`, 'Zatwierdź', '✅', ButtonStyle.Success), btn(`media:no:${film.id}`, 'Odrzuć', '❌', ButtonStyle.Danger));
  if (!paid && film.status === 'ok') buttons.push(btn(`media:no:${film.id}`, 'Jednak odrzuć', '❌', ButtonStyle.Secondary));
  if (!paid && film.status === 'no') buttons.push(btn(`media:ok:${film.id}`, 'Jednak zatwierdź', '✅', ButtonStyle.Secondary));
  if (film.status !== 'gone') buttons.push(linkBtn(openUrl(film), 'Otwórz film', '🎬'));
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  c.addTextDisplayComponents(text(`-# Zatwierdź, gdy ${filmKind(film) === 'stream' ? 'stream jest jego, ma #hammerclient i @hammerlauncherclient w tytule' : 'film jest jego, ma #hammerclient i @hammerlauncherclient'} i pokazuje prawdziwą grę. Przyciski: zespół · to samo w /admin → Media`));
  return v2(c);
}

async function postCard(guild, film) {
  const { sendLog } = require('../lib/utils');
  const sent = await sendLog(guild, filmCard(guild, film)).catch(() => null);
  if (sent?.id) {
    film.logChannelId = sent.channelId ?? sent.channel?.id ?? null;
    film.logMessageId = sent.id;
    db.save();
  }
  return sent;
}

/** Draws a film's log card again (after a decision in the panel, a deleted post, a creator's accounts changed). */
async function redrawCard(guild, film) {
  if (!film.logChannelId || !film.logMessageId) return false;
  const channel = guild.channels.cache.get(film.logChannelId) ?? (await guild.channels.fetch(film.logChannelId).catch(() => null));
  const msg = await channel?.messages?.fetch(film.logMessageId).catch(() => null);
  if (!msg) return false;
  return msg.edit(filmCard(guild, film)).then(() => true, () => false);
}

/** The reaction under the post on #📹 filmy-media follows its films: any waiting ⏳, else any approved ✅, else ❌. */
async function markPost(guild, film) {
  if (!film.channelId || !film.messageId) return;
  const films = filmList(guild.id).filter((f) => f.messageId === film.messageId && f.status !== 'gone');
  if (!films.length) return;
  const mark = films.some((f) => f.status === 'pending') ? MARKS.pending : films.some((f) => f.status === 'ok') ? MARKS.ok : MARKS.no;
  const channel = guild.channels.cache.get(film.channelId) ?? (await guild.channels.fetch(film.channelId).catch(() => null));
  const msg = await channel?.messages?.fetch(film.messageId).catch(() => null);
  if (!msg) return;
  for (const other of Object.values(MARKS)) {
    if (other !== mark) await msg.reactions?.cache?.get(other)?.users?.remove?.()?.catch?.(() => {});
  }
  await msg.react?.(mark)?.catch?.(() => {});
}

// ───────────── Posts on #📹 filmy-media ─────────────

/** A post on #📹 filmy-media by a 🎬 Streamer / Media member → its new film links wait for the team. → the new links (may be []). */
async function onMessage(message) {
  if (!profile.launcher) return [];
  const guild = message.guild;
  if (!guild || message.author?.bot || message.webhookId) return [];
  if (!message.channelId || message.channelId !== db.channelId(guild.id, CHANNEL_KEY)) return [];
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !message.member?.roles?.cache?.has(roleId)) return [];
  const links = linksOf(message.content);
  if (!links.length) return [];
  const s = state(guild.id);
  const at = message.createdTimestamp ?? Date.now();
  const taken = new Set(Object.values(s.films).filter((f) => f.status !== 'gone').map(keyOf));
  const fresh = links.filter((link) => !taken.has(keyOf({ link, at })));
  if (!fresh.length) {
    // the bot found it first (mediawatch.js): the creator sees where their film stands, not „już był”
    const own = Object.values(s.films).find((f) => f.auto && f.user === message.author.id && f.status !== 'gone' && links.some((link) => keyOf({ link, at }) === keyOf(f)));
    await message.react?.(own ? MARKS[own.status] : AGAIN)?.catch?.(() => {});
    return [];
  }
  const month = clock(at).month;
  const raw = (String(message.content).match(URL_RE) ?? []).map((u) => u.replace(/[.,!?;:]+$/, ''));
  const films = fresh.map((link) => {
    const id = crypto.randomBytes(5).toString('hex');
    const url = raw.find((u) => normalize(u) === link) ?? `https://${link}`;
    return (s.films[id] = { id, user: message.author.id, link, url, messageId: message.id, channelId: message.channelId, month, at, status: 'pending', by: null, decidedAt: null, logChannelId: null, logMessageId: null });
  });
  prune(s, month);
  db.save();
  await message.react?.(MARKS.pending)?.catch?.(() => {});
  for (const film of films) await postCard(guild, film);
  return fresh;
}

/** What was learned about a film from its own page or the creator's account: whose it is, its words. The waiting card says it. */
async function learn(guild, film, { author = null, title = null, marks = null, link = null, url = null }, now = Date.now()) {
  film.checkedAt = now;
  if (author) film.author = author;
  if (title !== null) film.title = String(title).slice(0, 300);
  if (marks) film.marks = marks;
  if (link && link !== film.link) {
    film.link = link;
    if (url) film.url = url;
  }
  // a short link that turned out to be a film already on the list
  const twin = film.status === 'pending' && filmList(guild.id).find((f) => f !== film && f.user === film.user && f.status !== 'gone' && keyOf(f) === keyOf(film));
  if (twin) Object.assign(film, { was: film.status, status: 'gone', twin: twin.id });
  db.save();
  if (film.status === 'pending' || twin) await redrawCard(guild, film).catch(() => false);
  return film;
}

const PLACE = { tiktok: 'na TikToku', youtube: 'na YouTubie', twitch: 'na Twitchu', kick: 'na Kicku', instagram: 'na Instagramie', facebook: 'na Facebooku', x: 'na X' };

/**
 * What the bot saw on a creator's account (mediawatch.js): [{ link, url, at, title, platform, marks: { tag, at, ours }, kind? }].
 * Films about us that are new – since the creator is on the list, in a month not paid yet – go to the team like a pasted
 * link, with a post on #📹 filmy-media; one already on the list only learns whose it is and what its words say.
 * → the films added.
 */
async function found(guild, userId, list, { now = Date.now() } = {}) {
  const s = state(guild.id);
  const creator = s.creators[userId];
  if (!creator) return [];
  const added = [];
  const thisMonth = clock(now).month;
  for (const x of list) {
    const key = keyOf(x);
    const same = filmList(guild.id).filter((f) => keyOf(f) === key);
    const author = creator.accounts?.[x.platform] ?? null;
    for (const f of same) if (!f.checkedAt) await learn(guild, f, { author, title: x.title, marks: x.marks }, now);
    if (same.some((f) => f.user === userId)) continue; // (a deleted one too: whoever deleted it meant it)
    if (!x.marks?.ours || x.at < (creator.addedAt ?? 0) || x.at > now + 3_600_000) continue;
    const month = clock(x.at).month;
    if (s.paid[month]?.done || (month !== thisMonth && month !== previousMonth(thisMonth))) continue;
    const id = crypto.randomBytes(5).toString('hex');
    added.push((s.films[id] = { id, user: userId, link: x.link, url: x.url, messageId: null, channelId: null, month, at: x.at, status: 'pending', by: null, decidedAt: null, logChannelId: null, logMessageId: null, auto: true, author, title: String(x.title ?? '').slice(0, 300), marks: x.marks, checkedAt: now, ...(x.kind && x.kind !== kindOf(x.link) && { kind: x.kind }) }));
  }
  if (!added.length) return added;
  prune(s, thisMonth);
  db.save();
  const channel = guild.channels.cache.get(db.channelId(guild.id, CHANNEL_KEY));
  for (let i = 0; i < added.length; i += 5) {
    const part = added.slice(i, i + 5);
    const stream = part.every((f) => filmKind(f) === 'stream');
    const what = part.length === 1 ? (stream ? 'stream' : 'nowy film') : stream ? streamsWord(part.length) : filmsWord(part.length);
    const content = `📹 <@${userId}> – ${what} ${PLACE[platformOf(part[0].link)] ?? ''}:\n${part.map((f) => openUrl(f)).join('\n')}\n-# Znalazł go bot, linku nie trzeba wklejać. ⏳ Teraz sprawdzi go zespół.`.replace('Znalazł go bot', part.length > 1 ? 'Znalazł je bot' : 'Znalazł go bot').replace('sprawdzi go zespół', part.length > 1 ? 'sprawdzi je zespół' : 'sprawdzi go zespół');
    const sent = await channel?.send?.({ content, allowedMentions: { parse: [] } }).catch(() => null);
    if (sent?.id) {
      for (const f of part) Object.assign(f, { messageId: sent.id, channelId: channel.id });
      db.save();
      await sent.react?.(MARKS.pending)?.catch?.(() => {});
    }
    for (const f of part) await postCard(guild, f);
  }
  return added;
}

/** A deleted post stops counting; its log cards say so. → how many films it held. */
async function onDelete(message) {
  const guildId = message?.guild?.id ?? message?.guildId;
  if (!guildId || !message.id || !db.guild(guildId).media) return 0;
  const films = filmList(guildId).filter((f) => f.messageId === message.id && f.status !== 'gone');
  for (const f of films) {
    f.was = f.status;
    f.status = 'gone';
  }
  if (!films.length) return 0;
  db.save();
  if (message.guild) for (const f of films) await redrawCard(message.guild, f).catch(() => false);
  return films.length;
}

// ───────────── The team's decision ─────────────

/**
 * Approves ('ok') or rejects ('no') a film – from the card's buttons (interaction) or the panel. Throws a 4xx Error with
 * a Polish message. → the film.
 */
async function decide(guild, filmId, status, { by = null, now = Date.now(), interaction = null } = {}) {
  if (status !== 'ok' && status !== 'no') throw problem(400, 'Nieznana decyzja.');
  const film = state(guild.id).films[String(filmId ?? '')];
  if (!film) throw problem(404, 'Tego filmu już nie ma na liście (stare miesiące znikają).');
  if (film.status === 'gone') throw problem(409, 'Ten post usunięto z #filmy-media – film się nie liczy.');
  if (state(guild.id).paid[film.month]?.done) throw problem(409, `Nagrody za ${monthName(film.month)} są już rozdane – tej decyzji nie da się zmienić.`);
  if (film.status !== status) {
    film.status = status;
    film.by = by;
    film.decidedAt = now;
    db.save();
  }
  if (interaction) await interaction.update(filmCard(guild, film));
  else await redrawCard(guild, film).catch(() => false);
  await markPost(guild, film).catch(() => {});
  return film;
}

/** The team says what a post was – a film or a stream – where the link alone does not (a stream uploaded as a video…). → the film. */
async function setKind(guild, filmId, kind) {
  if (kind !== 'film' && kind !== 'stream') throw problem(400, 'Wybierz: film albo stream.');
  const film = state(guild.id).films[String(filmId ?? '')];
  if (!film || film.status === 'gone') throw problem(404, 'Tego filmu już nie ma na liście.');
  if (state(guild.id).paid[film.month]?.done) throw problem(409, `Nagrody za ${monthName(film.month)} są już rozdane.`);
  if (kind === kindOf(film.link)) delete film.kind;
  else film.kind = kind;
  db.save();
  await redrawCard(guild, film).catch(() => false);
  return film;
}

hooks.route('media', {
  async button(interaction, action, [filmId] = []) {
    if (action !== 'ok' && action !== 'no') return null;
    const { UserError } = require('../lib/utils');
    const { isStaff } = require('../lib/permissions');
    if (!isStaff(interaction.member)) throw new UserError('Filmy Media zatwierdza tylko zespół.');
    try {
      return await decide(interaction.guild, filmId, action, { by: interaction.user.id, interaction });
    } catch (err) {
      if (err?.status) throw new UserError(err.message);
      throw err;
    }
  },
});

// ───────────── /admin → „Media” ─────────────

const fetchedAt = new Map();

/** Members cached at most every 5 minutes – the role's holders and names for the panel. */
async function freshMembers(guild, now = Date.now()) {
  if (now - (fetchedAt.get(guild.id) ?? 0) < 5 * 60_000) return;
  fetchedAt.set(guild.id, now);
  await guild.members.fetch().catch(() => null);
}

function who(guild, id) {
  const m = guild.members.cache.get(id);
  const u = m?.user;
  return {
    name: m?.displayName ?? u?.globalName ?? u?.username ?? null,
    avatar: u?.displayAvatarURL?.({ size: 64 }) ?? null,
    onServer: Boolean(m),
  };
}

function filmJson(guild, f) {
  const m = matchOf(guild.id, f);
  const author = who(guild, f.user);
  return {
    id: f.id,
    user: f.user,
    name: author.name,
    avatar: author.avatar,
    mc: creatorOf(guild.id, f.user)?.mc ?? null,
    link: f.link,
    url: openUrl(f),
    platform: m.platform,
    platformName: PLATFORMS[m.platform]?.name ?? null,
    month: f.month,
    monthName: monthName(f.month),
    at: f.at,
    kind: filmKind(f),
    auto: Boolean(f.auto),
    title: f.title || null,
    marks: f.marks ? { ok: Boolean(f.marks.tag && f.marks.at), text: marksText(f) } : null,
    ownTerms: Boolean(creatorOf(guild.id, f.user)?.terms),
    status: f.status,
    was: f.was ?? null,
    by: f.by,
    byName: f.by ? who(guild, f.by).name : null,
    decidedAt: f.decidedAt,
    match: { result: m.result, nick: m.nick, expected: m.expected, text: matchText(m).replace(/\*\*/g, '') },
    locked: Boolean(state(guild.id).paid[f.month]?.done),
  };
}

/** Everything the panel's „Media” tab shows. */
async function overview(guild, { now = Date.now() } = {}) {
  const s = state(guild.id);
  await freshMembers(guild, now);
  const month = clock(now).month;
  const prev = previousMonth(month);
  const roleId = db.roleId(guild.id, ROLE_KEY);
  const holders = roleId ? [...guild.members.cache.values()].filter((m) => !m.user?.bot && m.roles?.cache?.has(roleId)).map((m) => m.id) : [];
  const paidPrev = s.paid[prev];
  const ids = [...new Set([...Object.keys(s.creators), ...holders])];
  const creators = ids
    .map((id) => {
      const c = s.creators[id];
      const person = who(guild, id);
      const prevCount = countOf(guild.id, prev, id);
      return {
        id,
        ...person,
        registered: Boolean(c),
        hasRole: holders.includes(id),
        mc: c?.mc ?? null,
        accounts: c?.accounts ?? {},
        note: c?.note ?? null,
        terms: c?.terms ?? null,
        termsText: c?.terms ? termsLines(c.terms) : null,
        addedAt: c?.addedAt ?? null,
        streamer: streamerJson(guild.id, id),
        watch: c ? require('./mediawatch').stateOf(guild.id, c) : {},
        month: tally(guild.id, month, id),
        score: score(guild.id, month, id),
        reward: rewardOf(termsOf(guild.id, id), score(guild.id, month, id)),
        previous: { ok: prevCount, paid: paidPrev?.sent?.[id] ? 'sent' : paidPrev?.closed?.includes(id) ? 'closed' : paidPrev?.reminded?.[id] ? 'reminded' : null },
      };
    })
    .sort((a, b) => b.month.ok - a.month.ok || b.month.pending - a.month.pending || String(a.name ?? a.id).localeCompare(String(b.name ?? b.id), 'pl'));
  const films = Object.values(s.films);
  const pending = films.filter((f) => f.status === 'pending').sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const recent = films
    .filter((f) => f.status !== 'pending')
    .sort((a, b) => (b.decidedAt ?? b.at ?? 0) - (a.decidedAt ?? a.at ?? 0))
    .slice(0, 40);
  const due = dueMonth(now);
  const waiting = due && !s.paid[due]?.done && pendingIn(guild.id, due) ? { month: due, monthName: monthName(due), pending: pendingIn(guild.id, due), day: 1 + WAIT_DAYS, hour: PAY_HOUR } : null;
  return {
    connected: true,
    month,
    monthName: monthName(month),
    previous: { month: prev, monthName: monthName(prev), paid: Boolean(paidPrev?.done) },
    min: MIN_VIDEOS,
    limits: LIMITS,
    weekly: WEEKLY,
    hammers: HAMMERS,
    plusDays: PLUS_DAYS,
    roleReady: Boolean(roleId && guild.roles.cache.get(roleId)),
    channel: db.channelId(guild.id, CHANNEL_KEY) ?? null,
    logs: db.channelId(guild.id, 'serverLogs') ?? null,
    platforms: Object.entries(PLATFORMS).map(([key, p]) => ({ key, name: p.name, example: p.example })),
    creators,
    pending: pending.map((f) => filmJson(guild, f)),
    recent: recent.map((f) => filmJson(guild, f)),
    waiting,
    unknown: require('./streamermedia').unknown(guild), // streamers whose Discord account nobody has said yet
  };
}

/** Their post among the streamers („Partnerzy i streamerzy”): { id, name } or null. */
function streamerJson(guildId, userId) {
  const p = require('./streamermedia').streamerOf(guildId, userId);
  return p ? { id: p.id, name: p.name } : null;
}

/** The creator's terms by DM (the panel's „Napisz na priv, co dostaje”). → 'sent' | 'closed'. */
async function tellTerms(guild, id) {
  const terms = termsOf(guild.id, id);
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  const own = Boolean(creatorOf(guild.id, id)?.terms);
  const what = own ? termsLines(terms) : [`Hammer+ na ${days(PLUS_DAYS)} i ${coins(HAMMERS)} co miesiąc – za ${WEEKLY} filmy albo streamy tygodniowo`];
  const user = await guild.client?.users?.fetch?.(id).catch(() => null) ?? guild.members.cache.get(id)?.user;
  const content =
    '## 🎬 Twoja nagroda – Streamer / Media\n' +
    `${what.map((l) => `> 🎁 ${l}`).join('\n')}\n\n` +
    `Wrzucaj linki na ${ch ? `<#${ch}>` : '#filmy-media'} – liczy się to, co zatwierdzi zespół (z Twoich kont, z **#hammerclient** i **@hammerlauncherclient**).${own && !terms.streams ? ' Streamy się nie liczą.' : ''}\n` +
    '-# Na początku następnego miesiąca dostaniesz tu kod. Wpiszesz go w launcherze: Sklep → „Hammer+ i młotki” → „Mam kod”.';
  return (await user?.send?.({ content }).then(() => true, () => false)) ? 'sent' : 'closed';
}

/** The panel's save: the creator's data + (role: true) the 🎬 Streamer / Media role + (tell: true) their terms by DM. → { creator, added, termsChanged, role, told }. */
async function panelSave(guild, body, { by = null, now = Date.now() } = {}) {
  const out = saveCreator(guild.id, body, { by, now });
  let role = null;
  if (body?.role !== false) role = await giveRole(guild, out.creator.id, true);
  // Cards of this creator's waiting films show the new match.
  for (const f of filmList(guild.id).filter((x) => x.user === out.creator.id && x.status === 'pending')) await redrawCard(guild, f).catch(() => false);
  const told = body?.tell === true ? await tellTerms(guild, out.creator.id) : null;
  return { ...out, role, told, termsText: out.creator.terms ? termsLines(out.creator.terms) : null, platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, p]) => [k, p.name])) };
}

/** The panel's remove: the data, and (role: true) the 🎬 Streamer / Media role. → { creator, role }. */
async function panelRemove(guild, id, { role = true } = {}) {
  const creator = removeCreator(guild.id, String(id ?? ''));
  const r = role ? await giveRole(guild, creator.id, false) : null;
  return { creator, role: r };
}

/** Gives (on) or takes (!on) the 🎬 Streamer / Media role → 'given' | 'taken' | 'had' | 'none' | 'missing' | 'failed'. */
async function giveRole(guild, userId, on) {
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !guild.roles.cache.get(roleId)) return 'missing';
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return 'none';
  const has = member.roles.cache.has(roleId);
  if (on === has) return on ? 'had' : 'none';
  return (on ? member.roles.add(roleId, 'Program Media – /admin') : member.roles.remove(roleId, 'Program Media – /admin')).then(
    () => (on ? 'given' : 'taken'),
    () => 'failed',
  );
}

// ───────────── The monthly reward ─────────────

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms).unref?.()) : Promise.resolve());

/** „5 filmów i 2 streamy” – streams only for creators with terms of their own (the programme counts all posts as films). */
const scoreText = (s) => [s.films || !s.streams ? filmsWord(s.films) : null, s.streams ? streamsWord(s.streams) : null].filter(Boolean).join(' i ');

/** The same two messages for a creator with terms of their own. */
function ownRewardText(guild, month, code, s, terms, reward) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Nagroda Media za ${monthName(month)}\n` +
    `Dzięki za pokazywanie Hammer Launchera – ${monthIn(month)} zespół zatwierdził: **${scoreText(s)}**!\n\n` +
    `Twój kod: **\`${code}\`**\n` +
    [reward.plusDays ? `> 💎 Hammer+ na ${days(reward.plusDays)}` : null, reward.hammers ? `> 🔨 ${coins(reward.hammers)}` : null].filter(Boolean).join('\n') +
    '\n\nWpisz go w launcherze: **Sklep → „Hammer+ i młotki” → „Mam kod” → wklej → „Użyj kodu”**. ' +
    `Kod działa ${CODE_DAYS} dni i tylko raz – nie podawaj go nikomu.\n` +
    `-# Twoje zasady: ${termsLines(terms).join(' · ')}. Linki wrzucaj na ${ch ? `<#${ch}>` : '#filmy-media'}.`
  );
}

function ownReminderText(guild, month, s, terms) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Streamer / Media – ${monthName(month)}\n` +
    `${monthIn(month).replace(/^w/, 'W')} zespół zatwierdził: **${scoreText(s)}** – to za mało na nagrodę, więc za ten miesiąc kodu nie ma.\n` +
    `Ustaliliśmy z Tobą: ${termsLines(terms).join(' · ')}.\n` +
    `Link do każdego filmu${terms.streams ? ' i streama' : ''} wrzucaj od razu na ${ch ? `<#${ch}>` : '#filmy-media'}.`
  );
}

function rewardText(guild, month, code, films) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Nagroda Media za ${monthName(month)}\n` +
    `Dzięki za pokazywanie Hammer Launchera – ${monthIn(month)} zespół zatwierdził Twoich filmów i streamów: **${films}**!\n\n` +
    `Twój kod: **\`${code}\`**\n` +
    `> 💎 Hammer+ na ${PLUS_DAYS} dni\n` +
    `> 🔨 ${HAMMERS} młotków\n\n` +
    'Wpisz go w launcherze: **Sklep → „Hammer+ i młotki” → „Mam kod” → wklej → „Użyj kodu”**. ' +
    `Kod działa ${CODE_DAYS} dni i tylko raz – nie podawaj go nikomu.\n` +
    `-# Rób to dalej – ${WEEKLY} filmy albo streamy tygodniowo z #hammerclient i @hammerlauncherclient, linki na ${ch ? `<#${ch}>` : '#filmy-media'}.`
  );
}

function reminderText(guild, month, films) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Streamer / Media – ${monthName(month)}\n` +
    `${monthIn(month).replace(/^w/, 'W')} zespół zatwierdził Twoich filmów i streamów: **${films}** – do nagrody trzeba ich **${WEEKLY} tygodniowo**, więc za ten miesiąc kodu nie ma.\n` +
    `Rób filmy albo streamy z **#hammerclient** i **@hammerlauncherclient** ze swoich kont, a link do każdego od razu wrzucaj na ${ch ? `<#${ch}>` : '#filmy-media'} – w następnym miesiącu znów możesz dostać **Hammer+** i **${HAMMERS} młotków**.`
  );
}

const running = new Set();

/**
 * Pays one month on one server (see the top of the file). → { sent, closed, reminded, total } or null (nothing to do).
 * gap: ms between DMs (Discord's „too fast” – tests pass 0).
 */
async function payMonth(guild, month, { now = Date.now(), gap = DM_GAP_MS } = {}) {
  if (!guild || running.has(guild.id)) return null;
  const s = state(guild.id);
  const paid = (s.paid[month] ??= { done: false, at: null, sent: {}, reminded: {}, closed: [] });
  if (paid.done) return null;
  running.add(guild.id);
  try {
    const roleId = db.roleId(guild.id, ROLE_KEY);
    const role = roleId ? guild.roles?.cache?.get(roleId) : null;
    const out = { sent: 0, closed: 0, reminded: 0, total: 0 };
    if (role) {
      await guild.members.fetch().catch((err) => console.warn('[media] lista członków:', err?.message ?? err));
      const holders = [...guild.members.cache.values()].filter((m) => m?.user && !m.user.bot && m.roles?.cache?.has(roleId));
      out.total = holders.length;
      const gifts = require('../web/giftcodes');
      for (const member of holders) {
        const id = member.id ?? member.user.id;
        const own = creatorOf(guild.id, id)?.terms ?? null;
        const terms = own ?? DEFAULT_TERMS;
        const got = score(guild.id, month, id, terms);
        const films = countOf(guild.id, month, id);
        const reward = rewardOf(terms, got);
        if (reward.hammers || reward.plusDays) {
          if (paid.sent[id] || paid.closed.includes(id)) continue;
          let gift;
          try {
            gift = gifts.create(
              { parts: [reward.hammers ? { type: 'hammers', amount: reward.hammers } : null, reward.plusDays ? { type: 'plus', days: reward.plusDays } : null].filter(Boolean), name: `Media – ${monthName(month)}`, maxUses: 1, days: CODE_DAYS },
              { kind: 'media', key: `media:${guild.id}:${id}:${month}`, label: `Media ${month} · ${member.user.username ?? id}`, now },
            );
          } catch (err) {
            console.warn('[media] kod:', err?.message ?? err);
            continue;
          }
          const ok = await member.user.send({ content: own ? ownRewardText(guild, month, gift.code, got, terms, reward) : rewardText(guild, month, gift.code, films) }).then(() => true, () => false);
          if (ok) {
            paid.sent[id] = gift.id;
            out.sent += 1;
          } else {
            paid.closed.push(id);
            out.closed += 1;
          }
          db.save();
          await sleep(gap);
        } else if (!paid.reminded[id] && wholeMonth(guild.id, id, month)) {
          paid.reminded[id] = true;
          db.save();
          const ok = await member.user.send({ content: own ? ownReminderText(guild, month, got, terms) : reminderText(guild, month, films) }).then(() => true, () => false);
          if (ok) out.reminded += 1;
          await sleep(gap);
        }
      }
    }
    paid.done = true;
    paid.at = now;
    db.save();
    if (out.total) {
      const { sendLog } = require('../lib/utils');
      const parts = [
        `kody na priv: **${out.sent}**`,
        out.closed ? `⚠️ zamknięte priv: **${out.closed}** (ich kody są w /admin → Kody → Kody-prezenty, źródło „program Media”)` : null,
        `za mało zatwierdzonych filmów i streamów: **${out.total - out.sent - out.closed}**`,
      ].filter(Boolean);
      await sendLog(guild, { content: `🎬 Program Media za ${monthName(month)} – ${parts.join(' · ')}`, allowedMentions: { parse: [] } });
    }
    return out;
  } finally {
    running.delete(guild.id);
  }
}

/** The month due now: from the 1st at PAY_HOUR the month before (until it is paid). */
function dueMonth(now = Date.now()) {
  const c = clock(now);
  if (c.day === 1 && c.hour < PAY_HOUR) return null;
  return previousMonth(c.month);
}

/** Films of the due month still waiting hold the payout until the (1 + WAIT_DAYS)th at PAY_HOUR. */
function stillWaiting(now) {
  const c = clock(now);
  return c.day < 1 + WAIT_DAYS || (c.day === 1 + WAIT_DAYS && c.hour < PAY_HOUR);
}

async function tick(client, { now = Date.now(), gap = DM_GAP_MS } = {}) {
  const month = dueMonth(now);
  if (!month) return [];
  const busy = require('../builder/session').running;
  const done = [];
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    if (!db.build(guild.id)?.channels?.[CHANNEL_KEY] || busy.has(guild.id) || guild.available === false) continue;
    const s = state(guild.id);
    if (s.paid[month]?.done) continue;
    const waiting = pendingIn(guild.id, month);
    if (waiting && stillWaiting(now)) {
      if (!s.paid[month]?.waitNoted) {
        s.paid[month] ??= { done: false, at: null, sent: {}, reminded: {}, closed: [] };
        s.paid[month].waitNoted = now;
        db.save();
        const { sendLog } = require('../lib/utils');
        await sendLog(guild, {
          content: `🎬 Nagrody Media za ${monthName(month)} czekają – zespół musi jeszcze sprawdzić **${waiting}** ${waiting === 1 ? 'film' : 'filmów'} (karty wyżej albo /admin → Media). Najpóźniej ${1 + WAIT_DAYS}. dnia o ${PAY_HOUR}:00 bot rozda nagrody bez nich.`,
          allowedMentions: { parse: [] },
        }).catch(() => null);
      }
      continue;
    }
    const out = await payMonth(guild, month, { now, gap }).catch((err) => console.warn('[media] wypłata:', err?.message ?? err));
    if (out) done.push({ guild: guild.id, month, ...out });
  }
  return done;
}

hooks.on('messageCreate', (message) => onMessage(message).catch((err) => console.warn('[media]', err?.message ?? err)));
hooks.on('messageDelete', (message) => onDelete(message).catch((err) => console.warn('[media]', err?.message ?? err)));
hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  const look = () => tick(client).catch((err) => console.warn('[media]', err?.message ?? err));
  setTimeout(look, FIRST_LOOK_MS).unref?.();
  setInterval(look, LOOK_MS).unref?.();
});

module.exports = {
  isProfile,
  stateOf: state,
  giveRole,
  wholeMonth,
  HAMMERS,
  PLUS_DAYS,
  MIN_VIDEOS,
  DEFAULT_TERMS,
  LIMITS,
  WEEKLY,
  CODE_DAYS,
  PAY_HOUR,
  WAIT_DAYS,
  PLATFORMS,
  clock,
  previousMonth,
  monthName,
  normalize,
  linksOf,
  platformOf,
  cleanNick,
  accountOf,
  matchOf,
  countOf,
  kindOf,
  isChannel,
  termsOf,
  cleanTerms,
  termsLines,
  rewardOf,
  score,
  setKind,
  learn,
  found,
  keyOf,
  filmsOf,
  tally,
  creatorOf,
  saveCreator,
  removeCreator,
  filmCard,
  onMessage,
  onDelete,
  decide,
  overview,
  panelSave,
  panelRemove,
  payMonth,
  dueMonth,
  tick,
};
