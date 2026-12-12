'use strict';

/**
 * #🗺️ plany is gone (the owner, 12 December: „nie trzeba mi tego”) – with the admin panel's „Plany” tab. The channel
 * the bot made for it is deleted at the next start, once, and forgotten together with its card (the live panel and the
 * /build post) – nothing else of the server is touched. Same as „Gra teraz” in src/features/stats.js.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');

const KEY = 'roadmap';

async function removeRetiredRoadmap(client) {
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild) continue;
    // the card's live panel record goes in any case: nothing renders it any more
    for (const panel of db.panels(guildId, KEY)) db.removePanel(guildId, panel.messageId);
    const id = build?.channels?.[KEY];
    if (!id && !build?.posts?.[KEY]) continue;
    if (id) {
      const channel = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
      // 10003 = Discord has no such channel any more: only forget it then
      const gone = !channel || (await channel.delete('Kanał „Plany” usunięty').then(() => true, (err) => err?.code === 10003));
      if (!gone) continue; // no permission right now – the next start tries again
    }
    const now = db.build(guildId);
    const { [KEY]: _channel, ...channels } = now.channels ?? {};
    const { [KEY]: _posts, ...posts } = now.posts ?? {};
    db.setBuild(guildId, { ...now, channels, posts });
  }
}
hooks.on('ready', (client) => removeRetiredRoadmap(client).catch((err) => console.warn('[plany]', err.message)));

module.exports = { removeRetiredRoadmap };
