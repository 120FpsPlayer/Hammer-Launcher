'use strict';

/**
 * „@everyone” on the partners' channels (the Hammer Launcher server): every 8 hours – at 00:00, 08:00 and 16:00 Polish
 * time – the bot pings everyone once on every partner's channel under 🤝 PARTNERSTWA (src/features/partners.js), so the
 * members look at the partners. Before the new ping the one before is deleted: a channel never holds more than one ping
 * and nothing piles up.
 *
 * A look every minute: in the first hour of a period (00:xx, 08:xx, 16:xx) every channel not pinged in that period yet
 * gets its ping – so a bot that was restarted around the full hour (a deploy) catches up, and one that comes up later
 * waits for the next full hour instead of pinging at odd times. When the old ping cannot be deleted because Discord does
 * not answer, no new one is sent (two pings would be spam) – the next minute tries again.
 *
 *   partner.discord.ping = { messageId, slot }   slot: the period it belongs to in Polish time, e.g. „2026-12-11 08”
 */

const { escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');

const HOURS = [0, 8, 16];
const ZONE = 'Europe/Warsaw';
const LOOK_MS = 60_000;
const FIRST_LOOK_MS = 20_000; // after start, once Discord's cache is filled

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** The period a moment belongs to, in Polish time → { slot: „2026-12-11 08”, first: whether it is the period's first hour }. */
function periodOf(ms) {
  const p = Object.fromEntries(parts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  const start = HOURS.filter((h) => h <= hour).at(-1);
  return { slot: `${p.year}-${p.month}-${p.day} ${String(start).padStart(2, '0')}`, first: hour === start };
}

/** The ping: @everyone and one line about the partner – the card with „Dołącz do serwera” is above it. */
const pingBody = (p) => ({
  content: `@everyone 🤝 Poznaj partnera ${config.brand.name} – **${escapeMarkdown(String(p.name ?? ''))}**! Zaproszenie na ich serwer znajdziesz na karcie wyżej.`,
  allowedMentions: { parse: ['everyone'] },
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

/**
 * One look at the server: in the first hour of a period, pings every partner channel that has no ping of this period
 * yet (the old ping deleted first). → { pinged, skipped }
 */
async function round(guild, now = Date.now()) {
  const result = { pinged: 0, skipped: 0 };
  const { slot, first } = periodOf(now);
  if (!first) return result;
  let changed = false;
  for (const p of db.guild(guild.id).partners ?? []) {
    if (!p.discord?.channelId || p.discord.ping?.slot === slot) continue;
    const channel = guild.channels.cache.get(p.discord.channelId);
    if (!channel?.isTextBased?.()) continue; // the channel was deleted by hand – the next save in the panel makes it again
    if (!(await dropPrevious(channel, p.discord.ping))) {
      result.skipped += 1;
      continue;
    }
    const sent = await channel.send(pingBody(p)).catch((err) => (console.warn(`🤝 Partnerzy: nie udało się wysłać pingu @everyone na kanał ${p.name}:`, err?.message ?? err), null));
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
      await round(guild).catch((err) => console.warn('🤝 Partnerzy – ping @everyone:', err?.message ?? err));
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

module.exports = { HOURS, periodOf, pingBody, round };
