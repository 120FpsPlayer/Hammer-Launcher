'use strict';

const { ChannelType } = require('discord.js');
const db = require('../lib/db');
const panels = require('../lib/panels');
const { banner, hasBanner, bannerArt } = require('../lib/theme');
const { CATEGORIES } = require('./layout');
const { postsFor } = require('./content');
const { sendItem, cardHash, describeError } = require('./executor');
const { slash } = require('../lib/commandsPl');
const { safeRename } = require('../lib/utils');
const style = require('./style');

/**
 * /build only:panels – updates every banner, card and panel /build posted IN PLACE, so nothing
 * moves and other messages in those channels (vouches, giveaways, announcements, welcome cards)
 * are never touched.
 *
 * refreshChanged – the same, but only for the channels whose cards say something else now than when they were posted
 * (each card is stored with a fingerprint of its payload – executor.cardHash); the Hammer Launcher server runs it by
 * itself a minute after every start (src/features/cardsync.js), so new texts reach Discord with „Wdróż” alone.
 */

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
/**
 * Cards something else keeps up to date – never here: #📶 status (src/features/statusalarm.js moves and edits it) and
 * #🔥 oferty-dnia (src/features/offersboard.js posts it anew every day and edits it when the shop changes), #📅 wydarzenia
 * (src/features/events.js) and #🎮 szukam-ekipy (src/features/lfg.js) – both stay the newest message of their channel.
 */
const LIVE_POSTS = new Set(['status', 'offers', 'events', 'lfg']);

/** Deletes the tracked /build messages of a channel (only those – nothing a person wrote). → how many were deleted. */
async function removePosts(channel, tracked) {
  if (!channel?.messages) return 0;
  let removed = 0;
  for (const entry of tracked) {
    const msg = await channel.messages.fetch(entry.id).catch(() => null);
    if (msg && msg.author?.id === channel.client?.user?.id && (await msg.delete().then(() => true, () => false))) removed += 1;
  }
  return removed;
}

/** For servers built before message tracking existed: the oldest bot messages are the /build posts. */
async function guessLegacyPosts(channel, count) {
  const me = channel.guild.members.me?.id;
  const batch = await channel.messages.fetch({ after: '0', limit: 100 }).catch(() => null);
  if (!batch || !me) return [];
  const panelIds = new Set(db.panels(channel.guild.id).map((p) => p.messageId));
  return [...batch.values()]
    .filter((m) => m.author?.id === me)
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    .slice(0, count)
    .map((m) => ({ id: m.id, type: panelIds.has(m.id) ? 'panel' : m.attachments?.size && !m.components?.length ? 'banner' : 'card' }));
}

/** Edits one channel's /build messages to the current content (in place where possible). */
async function syncPosts(channel, postKey, tracked, res) {
  const guild = channel.guild;
  const items = postsFor(postKey, guild).filter((item) => !item.banner || hasBanner(item.banner));
  const entries = tracked?.length ? tracked : await guessLegacyPosts(channel, items.length);
  const used = new Set();
  const out = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const type = item.banner ? 'banner' : item.panel ? 'panel' : 'card';
    const entry = entries[i];
    const msg = entry && entry.type === type && !used.has(entry.id) ? await channel.messages.fetch(entry.id).catch(() => null) : null;

    if (!msg) {
      // The message is gone (deleted by someone) – send it again.
      const posted = await sendItem(channel, item);
      if (posted) {
        out.push(posted);
        used.add(posted.id);
        res.sent += 1;
      }
      continue;
    }
    used.add(msg.id);
    if (type === 'banner') {
      // Legacy entries don't know their banner – assume the one at this position is right. A banner posted before
      // its picture changed (e.g. the old purple ones) is replaced in place.
      if ((entry.banner ?? item.banner) !== item.banner || entry.art !== bannerArt(item.banner)) {
        await msg.edit({ files: [banner(item.banner)], attachments: [] });
        res.edited += 1;
      }
      out.push({ type, id: msg.id, banner: item.banner, art: bannerArt(item.banner) });
    } else if (type === 'card') {
      await msg.edit(item.payload);
      res.edited += 1;
      out.push({ type, id: msg.id, hash: cardHash(item.payload) });
    } else {
      const existing = db.panels(guild.id).find((p) => p.messageId === msg.id);
      const panel = { ...(existing ?? {}), ...(item.extra ?? {}), kind: item.panel, channelId: channel.id, messageId: msg.id };
      await msg.edit(panels.forEdit(await panels.render(item.panel, guild, panel)));
      db.addPanel(guild.id, panel);
      res.edited += 1;
      out.push({ type, id: msg.id, kind: item.panel });
    }
  }

  // Old /build messages that are no longer part of the content.
  for (const entry of entries) {
    if (used.has(entry.id)) continue;
    const old = await channel.messages.fetch(entry.id).catch(() => null);
    if (old) {
      await old.delete().catch(() => null);
      res.removed += 1;
    }
    db.removePanel(guild.id, entry.id);
  }
  return out;
}

/** Updates every banner, card and panel /build posted. */
async function refreshContent(guild) {
  const build = db.build(guild.id);
  if (!build) throw new Error(`Ten serwer nie został jeszcze zbudowany – najpierw użyj ${slash('build')}.`);
  const posts = { ...(build.posts ?? {}) };
  const res = { channels: 0, edited: 0, sent: 0, removed: 0, errors: [] };
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.post) {
        // A channel that no longer gets cards (e.g. #czat): the cards /build posted there go away.
        if (posts[ch.key]?.length) res.removed += await removePosts(guild.channels.cache.get(build.channels?.[ch.key] ?? ''), posts[ch.key]);
        delete posts[ch.key];
        continue;
      }
      const channel = guild.channels.cache.get(build.channels?.[ch.key] ?? '');
      if (!channel || !TEXT_TYPES.includes(channel.type)) continue;
      try {
        posts[ch.key] = await syncPosts(channel, ch.post, posts[ch.key], res);
        res.channels += 1;
      } catch (err) {
        res.errors.push(`#${channel.name}: ${describeError(err)}`);
      }
    }
  }
  db.setBuild(guild.id, { ...db.build(guild.id), posts });
  // Panels sent with /panel in other channels get the new look too.
  await panels.refresh(guild).catch(() => null);
  res.topics = await syncTopics(guild, res);
  res.names = await syncNames(guild, res);
  return res;
}

/** What /build posts on a channel now, without a banner whose picture is missing (the same list syncPosts uses). */
const itemsFor = (postKey, guild) => postsFor(postKey, guild).filter((item) => !item.banner || hasBanner(item.banner));

/**
 * Whether the messages tracked for a channel already show what it gets now: the same messages in the same order, every
 * banner with its current picture, every card with the fingerprint of its current payload. Live panels (tickets,
 * leaderboard) count as up to date – their own timers redraw them.
 */
function upToDate(items, entries) {
  if (!entries?.length || entries.length !== items.length) return false;
  return items.every((item, i) => {
    const entry = entries[i];
    if (item.banner) return entry.type === 'banner' && entry.banner === item.banner && entry.art === bannerArt(item.banner);
    if (item.panel) return entry.type === 'panel';
    return entry.type === 'card' && entry.hash === cardHash(item.payload);
  });
}

/**
 * Redraws, in place, the /build cards of every channel whose content changed since they were posted – the texts of a
 * bot update, a new emoji or server icon. Channels whose cards are unchanged are not touched; a channel whose cards the
 * bot never tracked (a server built before that) is left to /build only:panels. Channel topics and names follow
 * (syncTopics, syncNames). → { channels, edited, sent, removed, topics, names, errors }
 */
async function refreshChanged(guild) {
  const res = { channels: 0, edited: 0, sent: 0, removed: 0, topics: 0, names: 0, errors: [] };
  const build = db.build(guild.id);
  if (!build) return res;
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.post || LIVE_POSTS.has(ch.post)) continue;
      const tracked = db.build(guild.id)?.posts?.[ch.key];
      if (!tracked?.length) continue;
      const channel = guild.channels.cache.get(build.channels?.[ch.key] ?? '');
      if (!channel || !TEXT_TYPES.includes(channel.type)) continue;
      try {
        if (upToDate(itemsFor(ch.post, guild), tracked)) continue;
        const posts = await syncPosts(channel, ch.post, tracked, res);
        const now = db.build(guild.id);
        db.setBuild(guild.id, { ...now, posts: { ...(now.posts ?? {}), [ch.key]: posts } });
        res.channels += 1;
      } catch (err) {
        res.errors.push(`#${channel.name}: ${describeError(err)}`);
      }
    }
  }
  res.topics = await syncTopics(guild, res);
  res.names = await syncNames(guild, res);
  return res;
}

/**
 * A channel topic the layout changed since the server was built: the channel gets the new one – but only while it still
 * has one of the bot's earlier topics for it (layout `topicWas`), so a topic someone wrote by hand stays. → how many.
 */
async function syncTopics(guild, res = { errors: [] }) {
  const build = db.build(guild.id);
  let changed = 0;
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.topic || !ch.topicWas?.length) continue;
      const channel = guild.channels.cache.get(build?.channels?.[ch.key] ?? '');
      if (!channel || ![...TEXT_TYPES, ChannelType.GuildForum].includes(channel.type) || channel.topic === ch.topic || !ch.topicWas.includes(channel.topic ?? '')) continue;
      try {
        await channel.edit({ topic: ch.topic, reason: 'Nowy opis kanału' });
        changed += 1;
      } catch (err) {
        res.errors.push(`Opis #${channel.name}: ${describeError(err)}`);
      }
    }
  }
  return changed;
}

/**
 * A channel the layout renamed since the server was built (⭐ hammer-plus → ⭐ hammer-plus-i-młotki): it gets the new
 * name – but only while it still has one of the names the bot gave it before (layout `nameWas`, in the server's name
 * style, as /zbuduj would have written it), so a name someone gave it by hand stays. Discord allows two renames per
 * channel in ten minutes: a channel that hit the limit is renamed at the next start. → how many were renamed.
 */
async function syncNames(guild, res = { errors: [] }) {
  const build = db.build(guild.id);
  let changed = 0;
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.nameWas?.length) continue;
      const channel = guild.channels.cache.get(build?.channels?.[ch.key] ?? '');
      if (!channel || !TEXT_TYPES.includes(channel.type)) continue;
      const wanted = style.channelName(ch.name);
      if (style.sameChannelName(channel.name, style.textChannelName(wanted))) continue;
      if (!ch.nameWas.some((old) => style.sameChannelName(channel.name, style.textChannelName(style.channelName(old))))) continue;
      try {
        const done = await safeRename(channel, wanted);
        if (done.ok) changed += 1;
        else res.errors.push(`Nazwa #${channel.name}: Discord pozwala zmienić nazwę kanału dwa razy na 10 minut – spróbuję przy następnym starcie.`);
      } catch (err) {
        res.errors.push(`Nazwa #${channel.name}: ${describeError(err)}`);
      }
    }
  }
  return changed;
}

module.exports = { refreshContent, refreshChanged, syncPosts, syncTopics, syncNames, upToDate };
