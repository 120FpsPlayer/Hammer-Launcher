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
 *
 * And of 24 December (the owner: „wszystkie partnerstwa … kanał forum, bo inaczej tych kanałów się tyle narobi”): the
 * forums 🤝 partnerzy and 🎥 streamerzy, and then every partner and streamer without „Własny kanał” moves from a channel
 * of their own to a post there (src/features/partners.js moveToForums).
 *
 * And of 31 December (the owner: „szukam ekipy … kanały głosowe na żądanie … kalendarz wydarzeń”): #📅 wydarzenia, #🎮 szukam-ekipy
 * and the category 🔊 POKOJE GŁOSOWE with „➕ Stwórz pokój” – once each, like #🔥 oferty-dnia.
 *
 * And of 30 December (the owner: „kanały te z media mają własną kategorię Media”, then „media i streamer jedna ranga … daj
 * po prostu kategorię Media”): one role 🎬 Streamer / Media and one category 🎬 MEDIA for both – #🎬 zostań-media, the forum
 * 🎥 streamerzy, #📹 filmy-media and the streamers' own channels – once (marker `mediaMerged`), and every streamer from the
 * panel in the Media programme (src/features/streamermedia.js).
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const RETIRED = 'servers';
/** Channels made once on a server built before them – in this order, each with the reason in the audit log. */
const ADDED = [
  { key: 'offers', reason: 'Nowy kanał: Oferty dnia', log: '[oferty-dnia]' },
  // The Media programme of 20 December: its role first, so #📹 filmy-media lets 🎬 Media post (posters).
  { key: 'media', reason: 'Nowy kanał: Program Media', log: '[media]', role: 'media' },
  { key: 'mediaVideos', reason: 'Nowy kanał: Filmy twórców Media', log: '[media]', role: 'media' },
  { key: 'streamersForum', reason: 'Nowe forum: streamerzy', log: '[partnerstwa]' },
  { key: 'partnersForum', reason: 'Nowe forum: partnerzy', log: '[partnerstwa]' },
  // 31 December („szukam ekipy, kanały głosowe na żądanie, kalendarz wydarzeń”): src/features/lfg.js, events.js, voicerooms.js
  { key: 'events', reason: 'Nowy kanał: Wydarzenia', log: '[wydarzenia]' },
  { key: 'lfg', reason: 'Nowy kanał: Szukam ekipy', log: '[szukam-ekipy]' },
];
/** … and whole categories, each with its channels. */
const ADDED_CATEGORIES = [{ key: 'catVoice', reason: 'Pokoje głosowe na żądanie', log: '[pokoje]' }];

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

/**
 * Makes #🔥 oferty-dnia (17 December) and #🎬 zostań-media + #📹 filmy-media (20 December) on every server built before
 * them, once each (update.addChannel) – a channel the owner deletes by hand comes back only with /zbuduj tylko:update.
 * → the channels made.
 */
async function addNewChannels(client) {
  const { addChannel } = require('../builder/update');
  const busy = require('../builder/session').running;
  const layout = require('../builder/layout');
  const inLayout = new Set(layout.CATEGORIES.flatMap((c) => (c.channels ?? []).map((ch) => ch.key)));
  const made = [];
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild || busy.has(guildId) || guild.available === false) continue;
    for (const add of ADDED) {
      const build = db.build(guildId);
      if (!build || !inLayout.has(add.key) || Object.hasOwn(build.channels ?? {}, add.key)) continue;
      if (add.role) await require('./partnerrole').role(guild, add.role).catch((err) => console.warn(add.log, 'ranga:', err?.message ?? err));
      const channel = await addChannel(guild, add.key, { reason: add.reason }).catch((err) => console.warn(add.log, 'nowy kanał:', err?.message ?? err));
      if (channel) made.push(channel);
    }
    for (const add of ADDED_CATEGORIES) {
      if (!layout.CATEGORIES.some((c) => c.key === add.key)) continue;
      const channels = await require('../builder/update').addCategory(guild, add.key, { reason: add.reason }).catch((err) => console.warn(add.log, 'nowa kategoria:', err?.message ?? err));
      if (channels) made.push(...channels);
    }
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

/** 🎬 MEDIA (with the streamers since 30 December), then 🤝 PARTNERSTWA – the order they go in, each under the one before it in the layout. */
const CREATOR_CATEGORIES = ['catMedia', 'catPartnerships'];

/**
 * Moves 🎬 MEDIA and 🤝 PARTNERSTWA under 💬 SPOŁECZNOŚĆ on every server built before, once (update.placeCategory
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
  // 🎬 Streamer / Media: one role and one category for 🎥 Streamer and 🎬 Media (before the new channels: they go into it)
  await require('./streamermedia').mergeAll(client).catch((err) => console.warn('[media]', err?.message ?? err));
  await addNewChannels(client).catch((err) => console.warn('[nowe kanały]', err?.message ?? err));
  await openVerification(client).catch((err) => console.warn('[weryfikacja]', err?.message ?? err));
  await placeCreatorCategories(client).catch((err) => console.warn('[kategorie]', err?.message ?? err));
  await require('./partners').moveAllToForums(client).catch((err) => console.warn('[partnerstwa]', err?.message ?? err));
  await require('./streamermedia').linkAll(client).catch((err) => console.warn('[media]', err?.message ?? err)); // every streamer into „Media”
}

hooks.on('ready', (client) => (profile.launcher ? syncLayout(client) : null));

module.exports = { removeRetiredServers, addNewChannels, addOffersChannel: addNewChannels, openVerification, placeCreatorCategories, syncLayout };
