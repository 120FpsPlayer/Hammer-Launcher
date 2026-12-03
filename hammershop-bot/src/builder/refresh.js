'use strict';

const { ChannelType } = require('discord.js');
const db = require('../lib/db');
const panels = require('../lib/panels');
const { banner, bannerArt, COLORS } = require('../lib/theme');
const { CATEGORIES } = require('./layout');
const { sendItem, describeError, contentItems, fingerprint } = require('./executor');
const { slash } = require('../lib/commandsPl');
const { sendLog, logEmbed } = require('../lib/utils');

/**
 * /build only:panels – updates every banner, card and panel /build posted IN PLACE, so nothing
 * moves and other messages in those channels (vouches, giveaways, announcements, welcome cards)
 * are never touched.
 */

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const kindOf = (item) => (item.banner ? 'banner' : item.panel ? 'panel' : 'card');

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
  const items = contentItems(postKey, guild);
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
      out.push({ type, id: msg.id });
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
  const prints = { ...(build.prints ?? {}) };
  const res = { channels: 0, edited: 0, sent: 0, removed: 0, errors: [] };
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.post) {
        // A channel that no longer gets cards (e.g. #serwery – chat only now): the cards /build posted there go away.
        if (posts[ch.key]?.length) res.removed += await removePosts(guild.channels.cache.get(build.channels?.[ch.key] ?? ''), posts[ch.key]);
        delete posts[ch.key];
        delete prints[ch.key];
        continue;
      }
      const channel = guild.channels.cache.get(build.channels?.[ch.key] ?? '');
      if (!channel || !TEXT_TYPES.includes(channel.type)) continue;
      try {
        posts[ch.key] = await syncPosts(channel, ch.post, posts[ch.key], res);
        prints[ch.key] = fingerprint(contentItems(ch.post, guild));
        res.channels += 1;
      } catch (err) {
        res.errors.push(`#${channel.name}: ${describeError(err)}`);
      }
    }
  }
  db.setBuild(guild.id, { ...db.build(guild.id), posts, prints });
  // Panels sent with /panel in other channels get the new look too.
  await panels.refresh(guild).catch(() => null);
  return res;
}

/**
 * At every start: cards whose content changed with a bot update (e.g. new rules of „Zaproś znajomego” on #hammer-plus
 * and #faq) are edited in place by themselves – like /build only:panels, but only in channels whose content really
 * changed since the last /build, /build only:panels or start. A start never sends or deletes a message: a channel where
 * someone deleted a card, or where the new version adds or removes a card, waits for /build only:panels (or only:update).
 * → { updated: ['#faq', …], waiting: ['#plany', …], errors: [] }, or null for a server that isn't built.
 */
async function refreshChanged(guild) {
  if (guild.available === false) return null; // Discord outage: channels look missing, but nothing was deleted
  const build = db.build(guild.id);
  if (!build?.posts) return null;
  const posts = { ...build.posts };
  const prints = { ...(build.prints ?? {}) };
  const out = { updated: [], waiting: [], errors: [] };
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      const tracked = posts[ch.key];
      if (!ch.post || !tracked?.length) continue;
      const channel = guild.channels.cache.get(build.channels?.[ch.key] ?? '');
      if (!channel?.messages || !TEXT_TYPES.includes(channel.type)) continue;
      try {
        const items = contentItems(ch.post, guild);
        const print = fingerprint(items);
        if (prints[ch.key] === print) continue;
        const sameShape = items.length === tracked.length && items.every((item, i) => kindOf(item) === tracked[i]?.type);
        // „Unknown Message” = deleted by someone; any other error (Discord unreachable) skips the channel until the next start.
        const exists = (id) => channel.messages.fetch(id).then(() => true, (err) => (err?.code === 10008 ? false : Promise.reject(err)));
        if (!sameShape || !(await Promise.all(tracked.map((entry) => exists(entry.id)))).every(Boolean)) {
          out.waiting.push(`#${channel.name}`);
          continue;
        }
        posts[ch.key] = await syncPosts(channel, ch.post, tracked, { edited: 0, sent: 0, removed: 0 });
        prints[ch.key] = print;
        out.updated.push(`#${channel.name}`);
      } catch (err) {
        out.errors.push(`#${channel.name}: ${describeError(err)}`);
      }
    }
  }
  if (out.updated.length) db.setBuild(guild.id, { ...db.build(guild.id), posts, prints });
  return out;
}

/** refreshChanged on every server, a moment after the start – the console and the server's logs say what changed. */
async function refreshChangedAll(client) {
  for (const guild of client.guilds.cache.values()) {
    const res = await refreshChanged(guild).catch((err) => ({ updated: [], waiting: [], errors: [describeError(err)] }));
    if (!res) continue;
    const later = `karty zmieniły się w nowej wersji bota, ale ktoś usunął tam kartę albo doszła nowa – użyj \`${slash('build')} tylko:panels\``;
    if (res.updated.length) console.log(`🔄 ${guild.name}: zaktualizowane karty – ${res.updated.join(', ')}`);
    if (res.waiting.length) console.log(`ℹ️  ${guild.name}: ${res.waiting.join(', ')} – ${later.replaceAll('`', '')}.`);
    for (const e of res.errors) console.warn(`[karty] ${guild.name}: ${e}`);
    if (!res.updated.length) continue;
    const lines = [`Nowa wersja bota zmieniła teksty – te kanały mają już aktualne karty (edytowane w miejscu, bez pingów): ${res.updated.join(', ')}`];
    if (res.waiting.length) lines.push(`${res.waiting.join(', ')}: ${later}.`);
    await sendLog(guild, { embeds: [logEmbed(COLORS.brand, '🔄 Karty zaktualizowane').setDescription(lines.join('\n\n'))] }).catch(() => null);
  }
}

module.exports = { refreshContent, refreshChanged, refreshChangedAll, syncPosts };
