'use strict';

const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const panels = require('../lib/panels');
const { e, COLORS } = require('../lib/theme');
const { ts, plural } = require('../lib/utils');
const { container, text, divider, header, v2 } = require('../lib/v2');
const { channelName, sameChannelName } = require('../builder/style');

/**
 * Server stats: locked voice channels showing the member and vouch count, plus an
 * activity leaderboard (messages this week / all time) in #ranking.
 */

const WEEK = 7 * 86_400_000;
/** Week number, weeks start on Monday 00:00 UTC. */
const weekKey = (t = Date.now()) => Math.floor((t + 3 * 86_400_000) / WEEK);
const weekEnds = (key) => (key + 1) * WEEK - 3 * 86_400_000;

const STAT_NAMES = {
  statMembers: (n) => channelName(`👥 Członkowie: ${n.toLocaleString('en-US')}`),
  statVouches: (n) => channelName(`⭐ Opinie: ${n.toLocaleString('en-US')}`),
  // The Hammer Launcher server: the newest published launcher and how often its installer was downloaded.
  statVersion: (v) => channelName(`🚀 Wersja: ${v ?? 'beta'}`),
  statDownloads: (n) => channelName(`📥 Pobrania: ${n.toLocaleString('en-US')}`),
};

/**
 * „Gra teraz” (statPlaying) is no longer a stat: the number of players it showed was not reliable. The channel the bot
 * made for it is deleted at the next start, once, and forgotten – nothing else of the server is touched.
 */
const RETIRED_STATS = ['statPlaying'];
async function removeRetiredStats(client) {
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    const build = db.build(guildId);
    if (!guild || !build?.channels) continue;
    const channels = { ...build.channels };
    let changed = false;
    for (const key of RETIRED_STATS) {
      const id = channels[key];
      if (!id) continue;
      const channel = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
      // 10003 = Discord has no such channel any more: only forget it then
      const gone = !channel || (await channel.delete('Statystyka „Gra teraz” usunięta').then(() => true, (err) => err?.code === 10003));
      if (!gone) continue; // no permission right now – the next start tries again
      delete channels[key];
      changed = true;
    }
    if (changed) db.setBuild(guildId, { ...db.build(guildId), channels });
  }
}
hooks.on('ready', (client) => removeRetiredStats(client).catch((err) => console.warn('[statystyki]', err.message)));

function trackMessage(message) {
  if (!message.guild || message.author.bot) return;
  if (db.getTicket(message.channel.id)) return; // ticket chats don't count
  const a = db.guild(message.guild.id).activity;
  const key = weekKey();
  if (a.weekKey !== key) {
    a.weekKey = key;
    a.week = {};
  }
  a.total[message.author.id] = (a.total[message.author.id] ?? 0) + 1;
  a.week[message.author.id] = (a.week[message.author.id] ?? 0) + 1;
  db.save();
}

function top(map, n = 10) {
  return Object.entries(map ?? {})
    .sort((x, y) => y[1] - x[1])
    .slice(0, n);
}

function leaderboardPanel(guild) {
  const a = db.guild(guild.id).activity;
  const key = weekKey();
  const week = a.weekKey === key ? a.week : {};
  const medal = (i) => ['🥇', '🥈', '🥉'][i] ?? `\`${String(i + 1).padStart(2, ' ')}.\``;
  const list = (entries) => (entries.length ? entries.map(([id, n], i) => `${medal(i)} <@${id}> – **${n.toLocaleString('en-US')}** ${plural(n, 'wiadomość', 'wiadomości', 'wiadomości')}`).join('\n') : '*Jeszcze nikogo – zacznij pisać!*');

  const c = container(COLORS.brand);
  header(c, `# ${e(guild, 'trophy')} Ranking\nNajaktywniejsi członkowie **${config.brand.name}**. Pisz, pomagaj innym i wspinaj się w rankingu!`, guild.iconURL?.({ size: 256 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`### ${e(guild, 'flame')} Ten tydzień\n${list(top(week))}\n-# Wyniki zerują się ${ts(weekEnds(key), 'R')}`));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`### ${e(guild, 'crown')} Od początku\n${list(top(a.total))}`));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`-# Zaktualizowano ${ts(Date.now(), 'R')} · Wiadomości w ticketach i boty się nie liczą.`));
  return v2(c);
}

panels.register('leaderboard', (guild) => leaderboardPanel(guild));

/** The names the stat channels should have right now. */
function statNames(guild) {
  const names = {
    statMembers: STAT_NAMES.statMembers(guild.memberCount ?? 0),
    statVouches: STAT_NAMES.statVouches(db.guild(guild.id).vouches.length),
  };
  const shop = require('./shopstatus').statusChannelName(guild.id);
  if (shop) names.statShop = shop;
  if (db.channelId(guild.id, 'statVersion') || db.channelId(guild.id, 'statDownloads')) {
    const launcher = launcherNumbers();
    // web.json is not read yet (the first moments after a start): the channels keep the names they have – on 24 December
    // they said „Wersja: beta” and „Pobrania: 0” until the next round.
    const now = (key) => guild.channels.cache.get(db.channelId(guild.id, key) ?? '')?.name;
    const keep = launcher ? {} : { version: now('statVersion'), downloads: now('statDownloads') };
    if (launcher || keep.version) names.statVersion = keep.version ?? STAT_NAMES.statVersion(launcher.version);
    if (launcher || keep.downloads) names.statDownloads = keep.downloads ?? STAT_NAMES.statDownloads(launcher.downloads);
  }
  return names;
}

/**
 * { version, downloads } of the launcher's installers on the website (src/web/store.js) – nothing published: null; the
 * downloads count deleted releases too (store.downloadsTotal). null while the website's data is not read yet.
 */
function launcherNumbers() {
  try {
    const store = require('../web/store');
    if (!store.isLoaded()) return null;
    return { version: store.currentRelease()?.version ?? null, downloads: store.downloadsTotal() };
  } catch {
    return null;
  }
}

/** Renames the stat channels whose number changed. keys: only these channels (e.g. ['statDownloads']). */
async function updateStatChannels(client, { keys = null } = {}) {
  for (const guildId of db.allGuildIds()) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    for (const [key, name] of Object.entries(statNames(guild))) {
      if (keys && !keys.includes(key)) continue;
      const channel = guild.channels.cache.get(db.channelId(guildId, key) ?? '');
      if (!channel || sameChannelName(channel.name, name)) continue;
      // Discord allows 2 renames per 10 minutes per channel; this runs every 10 minutes (and after /build).
      await channel.setName(name, 'Aktualizacja statystyk').catch(() => null);
    }
  }
}

module.exports = { weekKey, STAT_NAMES, statNames, trackMessage, leaderboardPanel, updateStatChannels, removeRetiredStats, top };
