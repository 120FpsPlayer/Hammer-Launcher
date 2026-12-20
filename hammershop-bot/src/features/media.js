'use strict';

/**
 * 🎬 Media – the creators' programme of the Hammer Launcher server (the owner, 20 December: „media dostaje hammer+ i
 * 1000 młotków miesięcznie, role media i kanał, gdzie może wysyłać swoje video, ale za to musi najmniej 2-3 video
 * wysłać na tiktoka/instagrama lub gdzieś tam z hashtagiem #hammerclient i tagiem @hammerlauncherclient”).
 *
 *   • Counting: a member with the 🎬 Media role posts film links on #📹 filmy-media; each link to a video platform
 *     counts once for that member in the Polish month it was posted (the same film posted again, also in a later
 *     month, counts once). The bot puts ✅ under a counted post; a deleted post stops counting. Whether a film has
 *     #hammerclient and @hammerlauncherclient is the team's check – they delete a post that breaks the rules.
 *   • Reward: from the 1st of a month at 12:00 Polish time the bot pays the month before, once: every member who has
 *     the role then and has at least MIN_VIDEOS films gets their own one-use gift code by DM (HAMMERS młotki + Hammer+
 *     for PLUS_DAYS days, valid CODE_DAYS days – entered in the launcher's Sklep → „Hammer+ i młotki” → „Mam kod”,
 *     src/web/giftcodes.js, kind 'media'); those with fewer get a reminder. One code per member and month (the code's
 *     key), DMs resume after a restart, closed DMs are counted. The log channel gets one summary – never a code; the
 *     codes are in /admin → „Kody” → „Kody-prezenty” (source „program Media”).
 *
 * State per guild in db.guild(id).media: { posts: { 'YYYY-MM': { userId: { messageId: [links] } } },
 * paid: { 'YYYY-MM': { done, at, sent: { userId: giftId }, reminded: { userId: true }, closed: [userId] } } }.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const HAMMERS = 1000;
const PLUS_DAYS = 31;
// 2–3 films a week (the owner, 20 December: „chodzi mi o 2-3 tygodniowo filmików, więc na miesiąc najmniej 7 filmów”).
const MIN_VIDEOS = 7;
const WEEKLY = '2–3';
// What people read is only „2–3 filmy tygodniowo” (the owner, 20 December: „nie pisz, że min. 7 w miesiącu”); MIN_VIDEOS
// stays the bot's own count.
const CODE_DAYS = 30;
const PAY_HOUR = 12; // Polish time, on the 1st
const ROLE_KEY = 'media';
const CHANNEL_KEY = 'mediaVideos';
const ZONE = 'Europe/Warsaw';
const LOOK_MS = 5 * 60_000;
const FIRST_LOOK_MS = 70_000;
const KEEP_MONTHS = 6;
const DM_GAP_MS = 1500;

const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MONTHS_IN = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];

/** Video platforms whose links count as a film. */
const VIDEO_HOSTS = ['tiktok.com', 'instagram.com', 'youtube.com', 'youtu.be', 'facebook.com', 'fb.watch', 'x.com', 'twitter.com', 'twitch.tv', 'kick.com'];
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
    u = new URL(raw.replace(/[.,!?;:]+$/, ''));
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(?:www|m|vm|vt|mobile)\./, '');
  if (!VIDEO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  const path = u.pathname.replace(/\/+$/, '');
  if (!path) return null; // a bare platform address is not a film
  const v = host.endsWith('youtube.com') && path === '/watch' ? u.searchParams.get('v') : null;
  if (host.endsWith('youtube.com') && path === '/watch' && !v) return null;
  return `${host}${path}${v ? `?v=${v}` : ''}`;
}

/** The distinct film links in a message's text. */
function linksOf(content) {
  return [...new Set((String(content ?? '').match(URL_RE) ?? []).map(normalize).filter(Boolean))].slice(0, 10);
}

function state(guildId) {
  const g = db.guild(guildId);
  g.media ??= {};
  g.media.posts ??= {};
  g.media.paid ??= {};
  return g.media;
}

/** Old months go – posts after KEEP_MONTHS, payouts after a year. */
function prune(s, month) {
  const keep = new Set([month]);
  let m = month;
  for (let i = 1; i < KEEP_MONTHS; i += 1) keep.add((m = previousMonth(m)));
  for (const k of Object.keys(s.posts)) if (!keep.has(k) && k < month) delete s.posts[k];
  for (let i = KEEP_MONTHS; i < 12; i += 1) keep.add((m = previousMonth(m)));
  for (const k of Object.keys(s.paid)) if (!keep.has(k) && k < month) delete s.paid[k];
}

/** The links a member has counted in a month. */
function filmsOf(guildId, month, userId) {
  const mine = state(guildId).posts[month]?.[userId] ?? {};
  return [...new Set(Object.values(mine).flat())];
}

/** How many films a member has counted in a month. */
const countOf = (guildId, month, userId) => filmsOf(guildId, month, userId).length;

/** A post on #📹 filmy-media by a 🎬 Media member → its new film links counted. → the links counted (may be []). */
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
  const userId = message.author.id;
  const earlier = new Set(Object.values(s.posts).flatMap((users) => Object.values(users[userId] ?? {}).flat()));
  const fresh = links.filter((l) => !earlier.has(l));
  if (!fresh.length) return [];
  const month = clock(message.createdTimestamp ?? Date.now()).month;
  s.posts[month] ??= {};
  s.posts[month][userId] ??= {};
  s.posts[month][userId][message.id] = fresh;
  prune(s, month);
  db.save();
  await message.react?.('✅')?.catch?.(() => {});
  return fresh;
}

/** A deleted post stops counting. → true when it was counted. */
function onDelete(message) {
  const guildId = message?.guild?.id ?? message?.guildId;
  if (!guildId || !message.id) return false;
  const posts = db.guild(guildId).media?.posts;
  if (!posts) return false;
  for (const users of Object.values(posts)) {
    for (const mine of Object.values(users)) {
      if (Object.hasOwn(mine, message.id)) {
        delete mine[message.id];
        db.save();
        return true;
      }
    }
  }
  return false;
}

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms).unref?.()) : Promise.resolve());

function rewardText(guild, month, code, films) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Nagroda Media za ${monthName(month)}\n` +
    `Dzięki za Twoje filmy o Hammer Launcher – ${monthIn(month)} policzyliśmy ich **${films}**!\n\n` +
    `Twój kod: **\`${code}\`**\n` +
    `> 💎 Hammer+ na ${PLUS_DAYS} dni\n` +
    `> 🔨 ${HAMMERS} młotków\n\n` +
    'Wpisz go w launcherze: **Sklep → „Hammer+ i młotki” → „Mam kod” → wklej → „Użyj kodu”**. ' +
    `Kod działa ${CODE_DAYS} dni i tylko raz – nie podawaj go nikomu.\n` +
    `-# Nagrywaj dalej – ${WEEKLY} filmy tygodniowo z #hammerclient i @hammerlauncherclient, linki na ${ch ? `<#${ch}>` : '#filmy-media'}.`
  );
}

function reminderText(guild, month, films) {
  const ch = db.channelId(guild.id, CHANNEL_KEY);
  return (
    `## 🎬 Program Media – ${monthName(month)}\n` +
    `${monthIn(month).replace(/^w/, 'W')} policzyliśmy **${films}** ${films === 1 ? 'Twój film' : 'Twoich filmów'} – do nagrody trzeba wrzucać **${WEEKLY} filmy tygodniowo**, więc za ten miesiąc kodu nie ma.\n` +
    `Wrzucaj filmy z **#hammerclient** i **@hammerlauncherclient**, a link do każdego od razu na ${ch ? `<#${ch}>` : '#filmy-media'} – w następnym miesiącu znów możesz dostać **Hammer+** i **${HAMMERS} młotków**.`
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
        const films = countOf(guild.id, month, id);
        if (films >= MIN_VIDEOS) {
          if (paid.sent[id] || paid.closed.includes(id)) continue;
          let gift;
          try {
            gift = gifts.create(
              { parts: [{ type: 'hammers', amount: HAMMERS }, { type: 'plus', days: PLUS_DAYS }], name: `Media – ${monthName(month)}`, maxUses: 1, days: CODE_DAYS },
              { kind: 'media', key: `media:${guild.id}:${id}:${month}`, label: `Media ${month} · ${member.user.username ?? id}`, now },
            );
          } catch (err) {
            console.warn('[media] kod:', err?.message ?? err);
            continue;
          }
          const ok = await member.user.send({ content: rewardText(guild, month, gift.code, films) }).then(() => true, () => false);
          if (ok) {
            paid.sent[id] = gift.id;
            out.sent += 1;
          } else {
            paid.closed.push(id);
            out.closed += 1;
          }
          db.save();
          await sleep(gap);
        } else if (!paid.reminded[id]) {
          paid.reminded[id] = true;
          db.save();
          const ok = await member.user.send({ content: reminderText(guild, month, films) }).then(() => true, () => false);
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
        `za mało filmów: **${out.total - out.sent - out.closed}**`,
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

async function tick(client, { now = Date.now(), gap = DM_GAP_MS } = {}) {
  const month = dueMonth(now);
  if (!month) return [];
  const busy = require('../builder/session').running;
  const done = [];
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    if (!db.build(guild.id)?.channels?.[CHANNEL_KEY] || busy.has(guild.id) || guild.available === false) continue;
    if (state(guild.id).paid[month]?.done) continue;
    const out = await payMonth(guild, month, { now, gap }).catch((err) => console.warn('[media] wypłata:', err?.message ?? err));
    if (out) done.push({ guild: guild.id, month, ...out });
  }
  return done;
}

hooks.on('messageCreate', (message) => onMessage(message).catch((err) => console.warn('[media]', err?.message ?? err)));
hooks.on('messageDelete', (message) => {
  try {
    onDelete(message);
  } catch (err) {
    console.warn('[media]', err?.message ?? err);
  }
});
hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  const look = () => tick(client).catch((err) => console.warn('[media]', err?.message ?? err));
  setTimeout(look, FIRST_LOOK_MS).unref?.();
  setInterval(look, LOOK_MS).unref?.();
});

module.exports = { HAMMERS, PLUS_DAYS, MIN_VIDEOS, WEEKLY, CODE_DAYS, PAY_HOUR, clock, previousMonth, monthName, normalize, linksOf, countOf, filmsOf, onMessage, onDelete, payMonth, dueMonth, tick };
