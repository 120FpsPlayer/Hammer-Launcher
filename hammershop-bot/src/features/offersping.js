'use strict';

/**
 * „Ping sklep” on #🔥 oferty-dnia (the Hammer Launcher server – the owner, 18 December: „ping sklep, który o 12:00 …
 * pinguje wszystkich z rolą ping sklep codziennie o 12 na kanale oferty dnia”): once a day, at 12:00 Polish time, the
 * bot pings the 🛒 Ping sklep role (key pingShop – members pick it in #role or right after verifying,
 * src/features/selfroles.js) once on the offers channel, under the „Dziś w Sklepie” card (src/features/offersboard.js),
 * with one short line – the role and „Zobacz dzisiejszy sklep! Może znajdziesz coś ciekawego w promocji!” (the owner's
 * own words, 18 December: „że pinguje tylko rolę i pisze …”). Never @everyone: only the members who want it get it;
 * with no role on the server, or no offers channel, there is no ping. The ping before is deleted first, so the channel
 * holds one at most.
 *
 * A look every minute: between 12:00 and 12:59 a day not pinged yet gets its ping – a bot restarted around 12:00 (a
 * deploy) catches up, one that comes up later waits for the next day. When the old ping cannot be deleted because
 * Discord does not answer, no new one is sent (two pings would be spam) – the next minute tries again.
 *
 *   db.guild(id).offersPing = { messageId, slot }   slot: the Polish day it belongs to, e.g. „2026-12-18”
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const HOUR = 12; // the one ping of the day, Polish time
const ZONE = 'Europe/Warsaw';
const LOOK_MS = 60_000;
const FIRST_LOOK_MS = 50_000; // after start – once the offers card had its first look (offersboard: 45 s)
const ROLE_KEY = 'pingShop';
const CHANNEL_KEY = 'offers';

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
/** The day a moment belongs to, in Polish time → { slot: „2026-12-18”, first: whether it is the ping hour (12:xx) }. */
function periodOf(ms) {
  const p = Object.fromEntries(parts.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { slot: `${p.year}-${p.month}-${p.day}`, first: Number(p.hour) === HOUR };
}

/** The ping: the 🛒 Ping sklep role and one line – nothing else (the „Dziś w Sklepie” card is right above it). */
const TEXT = 'Zobacz dzisiejszy sklep! Może znajdziesz coś ciekawego w promocji!';
const pingBody = (roleId) => ({ content: `<@&${roleId}> ${TEXT}`, allowedMentions: { roles: [roleId] } });

const gone = (err) => err?.code === 10003 || err?.code === 10008 || err?.status === 404;

/** Deletes the previous ping → true when it is gone (also when someone deleted it by hand), false when Discord did not answer. */
async function dropPrevious(channel, ping) {
  if (!ping?.messageId) return true;
  const old = await channel.messages.fetch(ping.messageId).catch((err) => (gone(err) ? null : undefined));
  if (old === undefined) return false;
  if (!old) return true;
  return old.delete().then(() => true, (err) => gone(err));
}

/**
 * One look at the server: in the ping hour (12:xx) and not pinged today yet → the old ping away, the new one sent.
 * → 'pinged' | null, or why not: 'hour' (not 12:xx), 'done' (already today), 'noRole', 'noChannel', 'busy' (Discord
 * did not answer about the old ping), 'failed' (the new one could not be sent).
 */
async function round(guild, now = Date.now()) {
  const { slot, first } = periodOf(now);
  if (!first) return 'hour';
  const g = db.guild(guild.id);
  if (g.offersPing?.slot === slot) return 'done';
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !guild.roles?.cache?.has(roleId)) return 'noRole'; // never @everyone instead
  const channel = guild.channels.cache.get(db.channelId(guild.id, CHANNEL_KEY) ?? '');
  if (!channel?.isTextBased?.() || !channel.messages) return 'noChannel';
  if (!(await dropPrevious(channel, g.offersPing))) return 'busy';
  if (g.offersPing) {
    delete g.offersPing; // the old one is gone either way
    db.save();
  }
  const sent = await channel.send(pingBody(roleId)).catch((err) => (console.warn('🛒 Ping sklep: nie udało się wysłać pingu na #oferty-dnia:', err?.message ?? err), null));
  if (!sent) return 'failed';
  g.offersPing = { messageId: sent.id, slot };
  db.save();
  return 'pinged';
}

let timer = null;
let busy = false;
async function tick(client) {
  if (busy) return;
  busy = true;
  try {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (!db.build(guild.id) || require('../builder/session').running.has(guild.id)) continue;
      await round(guild).catch((err) => console.warn('🛒 Ping sklep:', err?.message ?? err));
    }
  } finally {
    busy = false;
  }
}

hooks.on('ready', (client) => {
  if (!profile.launcher || timer) return;
  setTimeout(() => tick(client), FIRST_LOOK_MS).unref?.();
  timer = setInterval(() => tick(client), LOOK_MS);
  timer.unref?.();
});

module.exports = { HOUR, ROLE_KEY, CHANNEL_KEY, TEXT, periodOf, pingBody, round };
