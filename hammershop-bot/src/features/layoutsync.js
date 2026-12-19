'use strict';

/**
 * The Hammer Launcher server's channels of 17 December (the owner: „usuń kanał serwery … hammer-plus zmień na inną
 * nazwę … dodaj kanał z ofertami dnia”), brought to a server built before them at the next start – once, no /zbuduj:
 *
 *   • #🎮 serwery is gone: the channel the bot made is deleted and forgotten with its records – nothing else is touched
 *     (a channel the bot does not remember stays; no permission right now → the next start tries again). Like
 *     #🗺️ plany in src/features/roadmap.js.
 *   • #🔥 oferty-dnia is made right after #⭐ hammer-plus-i-młotki, with its live card (src/features/offersboard.js) –
 *     only where the server has never had one: deleted by hand, it comes back only with /zbuduj tylko:update.
 *   • #⭐ hammer-plus gets its new name a minute later with the other texts (src/features/cardsync.js →
 *     refresh.syncNames – only while it still has the bot's old name).
 *
 * And of 18 December (the owner: „nie trzeba mieć konta więcej niż 3 dni … trzeba tylko się zweryfikować, każdy może
 * dołączyć”): the bot's own account-age rule is off for this server (config.launcher.json → verification
 * .minAccountAgeDays 0), and Discord's own verification level comes down once to what config.launcher.json asks
 * (server.verificationLevel 1 = a verified e-mail – the least a Community server may have; 2 also wanted an account
 * older than five minutes). Only lowered, and only once – a level the owner sets by hand later stays.
 *
 * And of 19 December (the owner: „daj kategorie partnerstw i streamerów pod kategorię społeczność, i żeby streamer był
 * nad partnerstwami”): 🎥 STREAMERZY and then 🤝 PARTNERSTWA go right under 💬 SPOŁECZNOŚĆ, where layout.launcher.js
 * has them now – once (marker `creatorsPlaced`): categories the owner moves by hand later stay where he puts them.
 * A category the server does not have yet is made in that place by itself (update.placeCategory).
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const RETIRED = 'servers';
const ADDED = 'offers';

/** Deletes the bot's #🎮 serwery on every server built before, once. → how many channels were deleted. */
async function removeRetiredServers(client) {
  let removed = 0;
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild || !build) continue;
    const id = build.channels?.[RETIRED];
    if (!id && !build.posts?.[RETIRED]) continue;
    if (id) {
      const channel = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
      // 10003 = Discord has no such channel any more: only forget it then
      const gone = !channel || (await channel.delete('Kanał „Serwery” usunięty').then(() => true, (err) => err?.code === 10003));
      if (!gone) continue; // no permission right now – the next start tries again
      if (channel) removed += 1;
    }
    const now = db.build(guildId);
    const { [RETIRED]: _channel, ...channels } = now.channels ?? {};
    const { [RETIRED]: _posts, ...posts } = now.posts ?? {};
    db.setBuild(guildId, { ...now, channels, posts });
  }
  return removed;
}

/** Makes #🔥 oferty-dnia on every server built before it, once (update.addChannel). → the channels made. */
async function addOffersChannel(client) {
  const { addChannel } = require('../builder/update');
  const busy = require('../builder/session').running;
  const made = [];
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild || !build || busy.has(guildId) || guild.available === false || Object.hasOwn(build.channels ?? {}, ADDED)) continue;
    const channel = await addChannel(guild, ADDED, { reason: 'Nowy kanał: Oferty dnia' }).catch((err) => console.warn('[oferty-dnia] nowy kanał:', err?.message ?? err));
    if (channel) made.push(channel);
  }
  return made;
}

/** Discord's verification level of every server built before, brought down to config's once. → servers changed. */
async function openVerification(client) {
  const config = require('../lib/config');
  let changed = 0;
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild || !build || build.verificationOpened || guild.available === false) continue;
    const community = guild.features?.includes?.('COMMUNITY');
    const wanted = Math.max(community ? 1 : 0, Math.min(4, Number(config.server?.verificationLevel ?? 2)));
    if (guild.verificationLevel > wanted) {
      const ok = await guild.edit({ verificationLevel: wanted, reason: 'Wystarczy weryfikacja na serwerze – bez wymogu wieku konta' }).then(
        () => true,
        (err) => (console.warn('[weryfikacja] poziom weryfikacji:', err?.message ?? err), false),
      );
      if (!ok) continue; // no permission right now – the next start tries again
      changed += 1;
    }
    db.setBuild(guildId, { ...db.build(guildId), verificationOpened: true });
  }
  return changed;
}

/** 🎥 STREAMERZY, then 🤝 PARTNERSTWA – the order they go in, each under the one before it in the layout. */
const CREATOR_CATEGORIES = ['catStreamers', 'catPartnerships'];

/**
 * Moves 🎥 STREAMERZY and 🤝 PARTNERSTWA under 💬 SPOŁECZNOŚĆ on every server built before, once (update.placeCategory
 * puts a category right under the nearest one layout.js has before it). → how many servers had a category moved.
 */
async function placeCreatorCategories(client) {
  const { placeCategory } = require('../builder/update');
  const busy = require('../builder/session').running;
  let moved = 0;
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild || !build || build.creatorsPlaced || busy.has(guildId) || guild.available === false) continue;
    const categories = build.categories ?? {};
    const present = CREATOR_CATEGORIES.filter((key) => categories[key] && guild.channels.cache.has(categories[key]));
    let ok = true;
    for (const key of present) {
      ok = await placeCategory(guild, key, categories).then(
        () => true,
        (err) => (console.warn('[kategorie] streamerzy i partnerstwa:', err?.message ?? err), false),
      );
      if (!ok) break; // no permission right now – the next start tries again
    }
    if (!ok) continue;
    if (present.length) moved += 1;
    db.setBuild(guildId, { ...db.build(guildId), creatorsPlaced: true });
  }
  return moved;
}

async function syncLayout(client) {
  await removeRetiredServers(client).catch((err) => console.warn('[serwery]', err?.message ?? err));
  await addOffersChannel(client).catch((err) => console.warn('[oferty-dnia]', err?.message ?? err));
  await openVerification(client).catch((err) => console.warn('[weryfikacja]', err?.message ?? err));
  await placeCreatorCategories(client).catch((err) => console.warn('[kategorie]', err?.message ?? err));
}

hooks.on('ready', (client) => (profile.launcher ? syncLayout(client) : null));

module.exports = { removeRetiredServers, addOffersChannel, openVerification, placeCreatorCategories, syncLayout };
