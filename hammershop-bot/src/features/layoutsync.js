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

async function syncLayout(client) {
  await removeRetiredServers(client).catch((err) => console.warn('[serwery]', err?.message ?? err));
  await addOffersChannel(client).catch((err) => console.warn('[oferty-dnia]', err?.message ?? err));
}

hooks.on('ready', (client) => (profile.launcher ? syncLayout(client) : null));

module.exports = { removeRetiredServers, addOffersChannel, syncLayout };
