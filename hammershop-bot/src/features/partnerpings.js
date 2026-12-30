'use strict';

/**
 * The partner ping (the Hammer Launcher server): one ping for the 🤝 Ping partnerski role (key pingPartners – members
 * pick it in #role or right after verifying, src/features/selfroles.js) the moment a partner or a streamer is added, in
 * their own place – their post on the forum, or their own channel (src/features/partners.js). Once per partner and never
 * again: not after an edit, a move or a new post. (The owner, 27 December: „usuń tę funkcję ping partnerski każdego dnia
 * o 18 … raz odrazu po dodaniu, bo inaczej duży spam jest” – before, every place was pinged every evening.)
 * … unless somebody of the team clicks „Bump” beside a partner in /admin (30 December): a new post on top, one ping (`bump`).
 * Never @everyone: only the members who want these pings get them; with no role on the server there is no ping.
 *
 *   partner.pinged   when their ping went (ms) · null: it still has to – no place on Discord yet (a Minecraft server
 *                    only), or Discord did not take it; the next save in the panel sends it · undefined: added before
 *                    27 December (they had the evening pings – partners.js `pingedOf`)
 */

const { escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const { spot, awake } = require('../lib/posts');

const ROLE_KEY = 'pingPartners';

const isStreamer = (p) => p.kind === 'streamer';

/**
 * The ping: the 🤝 Ping partnerski role and one line – a partner's card with „Dołącz do serwera” is above it, a
 * streamer's card with the links to the streams (and their own server when they have one).
 */
const pingBody = (p, roleId, rolesChannelId = null, again = false) => ({
  content:
    `<@&${roleId}> ` +
    (again
      ? isStreamer(p)
        ? `🎥 Zajrzyj do streamera **${escapeMarkdown(String(p.name ?? ''))}**! Linki do streamów znajdziesz na karcie wyżej.`
        : `🤝 Zajrzyj do naszego partnera **${escapeMarkdown(String(p.name ?? ''))}**! Zaproszenie na ich serwer znajdziesz na karcie wyżej.`
      : isStreamer(p)
      ? `🎥 Nowy streamer ${config.brand.name} – **${escapeMarkdown(String(p.name ?? ''))}**! Linki do streamów znajdziesz na karcie wyżej.`
      : `🤝 Nowy partner ${config.brand.name} – **${escapeMarkdown(String(p.name ?? ''))}**! Zaproszenie na ich serwer znajdziesz na karcie wyżej.`) +
    (rolesChannelId ? `\n-# Nie chcesz tych pingów? Zdejmij rolę na <#${rolesChannelId}>.` : ''),
  allowedMentions: { roles: [roleId] },
});

/**
 * Sends a partner's one ping when it has not gone yet (p.pinged === null) and they have a place on Discord.
 * → null, or what to tell the panel when Discord did not take it. Never throws: the partner is added either way.
 */
async function welcome(guild, p) {
  if (p.pinged !== null || !p.discord?.channelId) return null;
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !guild.roles?.cache?.has(roleId)) return null; // never @everyone instead
  try {
    const channel = await spot(guild, p.discord.channelId);
    if (!channel?.isTextBased?.()) throw new Error('nie ma miejsca partnera na Discordzie');
    await awake(channel);
    await channel.send(pingBody(p, roleId, db.channelId(guild.id, 'roles')));
  } catch (err) {
    console.warn(`🤝 Partnerzy: nie udało się wysłać pingu partnerskiego (${p.name}):`, err?.message ?? err);
    return 'Ping partnerski nie doszedł – Discord go nie przyjął. Kliknij „Edytuj” i zapisz jeszcze raz, a bot spróbuje ponownie.';
  }
  p.pinged = Date.now();
  db.save();
  return null;
}

/** The ping of one „Bump” in the partner's new place → { sent, warning: what to tell the panel | null }. Never throws. */
async function bump(guild, p) {
  const roleId = db.roleId(guild.id, ROLE_KEY);
  if (!roleId || !guild.roles?.cache?.has(roleId)) return { sent: false, warning: 'Gotowe, ale bez pingu – na serwerze nie ma roli 🤝 Ping partnerski.' };
  try {
    const channel = await spot(guild, p.discord.channelId);
    if (!channel?.isTextBased?.()) throw new Error('nie ma miejsca partnera na Discordzie');
    await channel.send(pingBody(p, roleId, db.channelId(guild.id, 'roles'), true));
  } catch (err) {
    console.warn(`🤝 Partnerzy: bump bez pingu (${p.name}):`, err?.message ?? err);
    return { sent: false, warning: 'Jest na samej górze, ale ping nie doszedł – Discord go nie przyjął.' };
  }
  p.pinged = Date.now();
  db.save();
  return { sent: true, warning: null };
}

module.exports = { ROLE_KEY, pingBody, welcome, bump };
