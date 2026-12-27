'use strict';

/**
 * A place of ours on Discord that may be a channel or a post on a forum (a thread): the partners' and streamers' places
 * (src/features/partners.js), the ping about a new one and the „🔴 na żywo” posts on them. Two things are different with posts:
 *
 *   • a post nobody writes in is archived by Discord after a week and later drops out of discord.js's cache – so a
 *     place is asked from Discord when the cache does not have it (spot);
 *   • in an archived post no message can be edited or deleted (50083) – it is opened again first (awake).
 */

/** Discord says it does not exist (any more): a channel, a message. */
const gone = (err) => err?.code === 10003 || err?.code === 10008 || err?.status === 404;

/** The channel or post with this id → it | null (deleted) | undefined (Discord did not answer – nobody knows). */
async function spot(guild, id) {
  if (!id) return null;
  const cached = guild.channels.cache.get(id);
  if (cached) return cached;
  return guild.channels.fetch(id).then((channel) => channel ?? null, (err) => (gone(err) ? null : undefined));
}

/** Is it a post on a forum (and not a channel)? */
const isPost = (channel) => Boolean(channel?.isThread?.());

/** Opens an archived post again, so its messages can be edited and deleted → the same place. */
async function awake(channel) {
  if (isPost(channel) && channel.archived) await channel.setArchived(false).catch(() => null);
  return channel;
}

module.exports = { gone, spot, isPost, awake };
