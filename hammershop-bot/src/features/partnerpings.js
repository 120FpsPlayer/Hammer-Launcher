'use strict';

/**
 * The partner ping on the partners' channels (the Hammer Launcher server): once a day, at 18:00 Polish time, the bot
 * pings the 🤝 Ping partnerski role (key pingPartners – members pick it in #role or right after verifying,
 * src/features/selfroles.js) once on every partner's channel under 🤝 PARTNERSTWA (src/features/partners.js). Never
 * @everyone: only the members who want these pings get them; with no role on the server there is no ping. Before the
 * new ping the one before is deleted: a channel never holds more than one ping and nothing piles up.
 *
 * Streamers' channels (the kind „streamer”, under 🎥 STREAMERZY) get no ping: their moment is the „🔴 na żywo” post
 * (src/features/streamers.js). A ping left on a channel that was a partner's and became a streamer's is deleted at the
 * next look, whatever the hour.
 *
 * A look every minute: between 18:00 and 18:59 every channel not pinged that day yet gets its ping – so a bot that was
 * restarted around 18:00 (a deploy) catches up, and one that comes up later waits for the next day's 18:00 instead of
 * pinging at odd times. When the old ping cannot be deleted because Discord does not answer, no new one is sent (two
 * pings would be spam) – the next minute tries again.
 *
 *   partner.discord.ping = { messageId, slot }   slot: the day it belongs to in Polish time, e.g. „2026-12-11”
 */

const { escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');

const HOUR = 18; // the one ping of the day, Polish time
const ZONE = 'Europe/Warsaw';
const LOOK_MS = 60_000;
const FIRST_LOOK_MS = 20_000; // after start, once Discord's cache is filled

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** The day a moment belongs to, in Polish time → { slot: „2026-12-11”, first: whether it is the ping hour (18:xx) }. */
function periodOf(ms) {
  const p = Object.fromEntries(parts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { slot: `${p.year}-${p.month}-${p.day}`, first: Number(p.hour) === HOUR };
}

const ROLE_KEY = 'pingPartners';

/** The ping: the 🤝 Ping partnerski role and one line about the partner – the card with „Dołącz do serwera” is above it. */
const pingBody = (p, roleId, rolesChannelId = null) => ({
  content:
    `<@&${roleId}> 🤝 Poznaj partnera ${config.brand.name} – **${escapeMarkdown(String(p.name ?? ''))}**! Zaproszenie na ich serwer znajdziesz na karcie wyżej.` +
    (rolesChannelId ? `\n-# Nie chcesz tych pingów? Zdejmij rolę na <#${rolesChannelId}>.` : ''),
  allowedMentions: { roles: [roleId] },
});

const gone = (err) => err?.code === 10003 || err?.code === 10008 || err?.status === 404;

/** Deletes the partner's previous ping → true when it is gone (also when someone deleted it by hand), false when Discord did not answer. */
async function dropPrevious(channel, ping) {
  if (!ping?.messageId) return true;
  const old = await channel.messages.fetch(ping.messageId).catch((err) => (gone(err) ? null : undefined));
  if (old === undefined) return false;
  if (!old) return true;
  return old.delete().then(() => true, (err) => gone(err));
}

const isStreamer = (p) => p.kind === 'streamer';

/**
 * A partner whose kind was changed to „streamer” keeps its channel (moved to 🎥 STREAMERZY) – the partner ping left on
 * it goes, and no new one comes. Discord not answering: the ping stays for the next look.
 */
async function dropStreamerPings(guild) {
  let changed = false;
  for (const p of db.guild(guild.id).partners ?? []) {
    if (!isStreamer(p) || !p.discord?.ping) continue;
    const channel = guild.channels.cache.get(p.discord.channelId ?? '');
    if (channel?.isTextBased?.() && !(await dropPrevious(channel, p.discord.ping))) continue;
    delete p.discord.ping;
    changed = true;
  }
  if (changed) db.save();
}

/**
 * One look at the server: in the ping hour (18:xx), pings every partner channel that has no ping of this day yet (the
 * old ping deleted first) – never a streamer's channel. → { pinged, skipped }
 */
async function round(guild, now = Date.now()) {
  const result = { pinged: 0, skipped: 0 };
  await dropStreamerPings(guild);
  const { slot, first } = periodOf(now);
  if (!first) return result;
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !guild.roles?.cache?.has(roleId)) return { ...result, noRole: true }; // never @everyone instead
  let changed = false;
  for (const p of db.guild(guild.id).partners ?? []) {
    if (isStreamer(p) || !p.discord?.channelId || p.discord.ping?.slot === slot) continue;
    const channel = guild.channels.cache.get(p.discord.channelId);
    if (!channel?.isTextBased?.()) continue; // the channel was deleted by hand – the next save in the panel makes it again
    if (!(await dropPrevious(channel, p.discord.ping))) {
      result.skipped += 1;
      continue;
    }
    const sent = await channel.send(pingBody(p, roleId, db.channelId(guild.id, 'roles'))).catch((err) => (console.warn(`🤝 Partnerzy: nie udało się wysłać pingu partnerskiego na kanał ${p.name}:`, err?.message ?? err), null));
    if (p.discord.ping) {
      delete p.discord.ping; // the old one is gone either way
      changed = true;
    }
    if (!sent) {
      result.skipped += 1;
      continue;
    }
    p.discord.ping = { messageId: sent.id, slot };
    result.pinged += 1;
    changed = true;
  }
  if (changed) db.save();
  return result;
}

let timer = null;
let busy = false;
async function tick(client) {
  if (busy) return;
  busy = true;
  try {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (!db.guild(guild.id).partners?.length) continue;
      await round(guild).catch((err) => console.warn('🤝 Partnerzy – ping partnerski:', err?.message ?? err));
    }
  } finally {
    busy = false;
  }
}

hooks.on('ready', (client) => {
  if (!require('../lib/profile').launcher || timer) return;
  setTimeout(() => tick(client), FIRST_LOOK_MS).unref?.();
  timer = setInterval(() => tick(client), LOOK_MS);
  timer.unref?.();
});

module.exports = { HOUR, ROLE_KEY, periodOf, pingBody, round };
