'use strict';

/**
 * Voice rooms on demand (the Hammer Launcher server – the owner, 31 December: „kanały głosowe na żądanie”). In the category
 * 🔊 POKOJE GŁOSOWE stands one channel, „➕ Stwórz pokój”: whoever joins it is moved into a room of their own, „🔊 <nick>”, right under it.
 * The room goes when the last person leaves (also after a restart of the bot – sweep). In the room's own chat the bot puts a small card
 * for its owner: the name, how many people fit, closed / open, somebody out. The owner leaves – whoever has been there the longest is
 * the owner. The author of a „Szukam ekipy” card can have one made for the group (src/features/lfg.js – open): it waits EMPTY_MS for the
 * first person.
 *
 * One room per person, at most MAX_ROOMS at once, COOLDOWN_MS between two rooms of one person. A right Discord does not give the bot is
 * said once on the log channel, and nothing breaks. Discord tells the bot who is in which voice channel with the GuildVoiceStates intent
 * (src/index.js – this server only; it needs no switch in the Developer Portal).
 *
 * db.guild(id).voiceRooms = { <channel id>: { owner, at, since { <user id>: ms (when they came) }, card (message id | null), locked, limit,
 *   until? (ms: still nobody came – gone after it) } }
 */

const { ButtonStyle, ChannelType, LabelBuilder, MessageFlags, ModalBuilder, OverwriteType, PermissionFlagsBits, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, escapeMarkdown } = require('discord.js');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { isStaff } = require('../lib/permissions');
const { COLORS } = require('../lib/theme');
const { embed, safeRename, sendLog } = require('../lib/utils');
const { container, text, btn, row, v2 } = require('../lib/v2');
const { findBadWord, findLink } = require('./chatfilter');

const CREATE_KEY = 'voiceCreate';
const CATEGORY_KEY = 'catVoice';
const MAX_ROOMS = 25;
const COOLDOWN_MS = 30_000;
const EMPTY_MS = 10 * 60_000; // a room made from a „Szukam ekipy” card waits so long for the first person
const LIMITS = Object.freeze([0, 2, 3, 4, 5, 8, 10]);
const NAME_MAX = 30;
const PREFIX = '🔊 ';
const NOTE_MS = 15_000;
const NEEDED = Object.freeze([['ManageChannels', 'Zarządzanie kanałami'], ['MoveMembers', 'Przenoszenie członków'], ['Connect', 'Łączenie'], ['ViewChannel', 'Wyświetlanie kanałów']]);

const rooms = (guildId) => (db.guild(guildId).voiceRooms ??= {});
const roomOf = (channel) => (channel?.guild && Object.hasOwn(rooms(channel.guild.id), channel.id) ? rooms(channel.guild.id)[channel.id] : null);
const lastMade = new Map(); // user id → when their last room was made
const said = new Set(); // what the log channel was told in this run
const making = new Set(); // user ids whose room is being made

/** Who is in a voice channel now (never the bots). → [member] */
const people = (channel) => [...(channel.members?.values?.() ?? [])].filter((m) => !m.user?.bot);
const roomOwnedBy = (guild, userId) => Object.entries(rooms(guild.id)).find(([, r]) => r.owner === userId)?.[0] ?? null;

/** One line on the log channel, once per run: a right is missing, Discord refused something. */
async function tellTeam(guild, key, content) {
  if (said.has(`${guild.id}:${key}`)) return;
  said.add(`${guild.id}:${key}`);
  console.warn(`🔊 Pokoje głosowe: ${content}`);
  await sendLog(guild, { content: `🔊 **Pokoje głosowe:** ${content}`, allowedMentions: { parse: [] } });
}
/** → true when the bot has every right the rooms need (else the team hears which one is missing) */
async function able(guild) {
  const mine = guild.members.me?.permissions;
  const missing = NEEDED.filter(([flag]) => !mine?.has?.(PermissionFlagsBits[flag])).map(([, name]) => name);
  if (!missing.length) return true;
  await tellTeam(guild, `rights:${missing.join()}`, `brakuje mi uprawnień: **${missing.join('**, **')}** – bez nich nie zrobię nikomu pokoju. Daj je mojej roli (albo **Administrator**).`);
  return false;
}
const refused = (guild, err, what) => (err?.code === 50013 || err?.code === 50001 ? tellTeam(guild, `refused:${what}`, `Discord nie pozwolił mi: ${what}. Sprawdź uprawnienia mojej roli na kategorii **🔊 POKOJE GŁOSOWE**.`) : console.warn(`🔊 Pokoje głosowe – ${what}:`, err?.message ?? err));

/** A name for a room: letters as typed, never a bad word or a link. → the name | null (it cannot be used) */
function roomName(value) {
  const name = String(value ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return name && !findBadWord(name) && !findLink(name) && !/discord\s*\.?\s*gg/i.test(name) ? name : null;
}
/** A short note in a voice channel's chat that goes away by itself. */
async function note(channel, userId, words) {
  const msg = await channel.send?.({ content: `<@${userId}>, ${words}`, allowedMentions: { users: [userId] } })?.catch(() => null);
  if (msg) setTimeout(() => msg.delete().catch(() => null), NOTE_MS).unref?.();
}

// ───────────── The owner's card ─────────────
function cardPayload(channel, room, { ping = false } = {}) {
  const c = container(room.locked ? COLORS.warning : COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `### 🔊 ${ping ? `<@${room.owner}>, to Twój pokój!` : `Pokój: <@${room.owner}>`}\n` +
        `${room.locked ? '🔒 **Zamknięty** – nikt nowy nie wejdzie' : '🔓 **Otwarty** – może wejść każdy'} · 👥 ${room.limit ? `najwyżej **${room.limit}** osób` : 'bez limitu osób'}\n` +
        '-# Pokój zniknie sam, gdy wszyscy wyjdą. Wyjdziesz pierwszy? Pokój przejmie osoba, która siedzi w nim najdłużej.',
    ),
  );
  c.addActionRowComponents(row(btn('vroom:name', 'Nazwa', '✏️'), btn('vroom:lock', room.locked ? 'Otwórz' : 'Zamknij', room.locked ? '🔓' : '🔒', room.locked ? ButtonStyle.Success : ButtonStyle.Secondary)));
  c.addActionRowComponents(row(new StringSelectMenuBuilder().setCustomId('vroom:limit').setPlaceholder('👥 Limit osób').addOptions(LIMITS.map((n) => ({ label: n ? `Najwyżej ${n} ${n < 5 ? 'osoby' : 'osób'}` : 'Bez limitu', value: String(n), default: n === (room.limit ?? 0) })))));
  c.addActionRowComponents(row(new UserSelectMenuBuilder().setCustomId('vroom:kick').setPlaceholder('🚪 Wyrzuć osobę z pokoju').setMinValues(1).setMaxValues(1)));
  return v2(c, { mentions: ping ? { users: [room.owner] } : { parse: [] } });
}
async function redraw(channel, room) {
  const msg = room.card ? await channel.messages?.fetch(room.card).catch(() => null) : null;
  if (msg) return msg.edit(cardPayload(channel, room)).catch(() => null);
  const sent = await channel.send?.(cardPayload(channel, room))?.catch(() => null);
  if (sent) room.card = sent.id;
  db.save();
  return sent;
}

// ───────────── Making and closing ─────────────
/**
 * A room for this member. → { channel } | { reason: Polish words } – never throws. waiting: nobody is in it yet (from a „Szukam ekipy” card).
 */
async function open(member, { waiting = false, limit = 0, now = Date.now() } = {}) {
  const guild = member.guild;
  const build = db.build(guild.id);
  const parent = guild.channels.cache.get(build?.categories?.[CATEGORY_KEY] ?? '');
  if (!parent) return { reason: 'Na serwerze nie ma kategorii z pokojami głosowymi.' };
  if (!(await able(guild))) return { reason: 'Nie mogę teraz zrobić pokoju – zespół już o tym wie.' };
  const mine = roomOwnedBy(guild, member.id);
  if (mine && guild.channels.cache.has(mine)) return { channel: guild.channels.cache.get(mine), had: true };
  if (making.has(member.id)) return { reason: 'Twój pokój już się robi – chwila.' };
  if (Object.keys(rooms(guild.id)).length >= MAX_ROOMS) return { reason: 'Wszystkie pokoje są teraz zajęte – spróbuj za kilka minut.' };
  if (now - (lastMade.get(member.id) ?? 0) < COOLDOWN_MS) return { reason: 'Chwila – nowy pokój możesz zrobić co 30 sekund.' };
  making.add(member.id);
  try {
    const channel = await guild.channels.create({
      name: `${PREFIX}${roomName(member.displayName) ?? 'Pokój gracza'}`,
      type: ChannelType.GuildVoice,
      parent: parent.id,
      ...(limit && { userLimit: limit }),
      reason: `Pokój głosowy na żądanie (${member.user?.tag ?? member.id})`,
    });
    lastMade.set(member.id, now);
    if (lastMade.size > 2000) lastMade.delete(lastMade.keys().next().value);
    const room = { owner: member.id, at: now, since: {}, card: null, locked: false, limit, ...(waiting && { until: now + EMPTY_MS }) };
    rooms(guild.id)[channel.id] = room;
    db.save();
    return { channel };
  } catch (err) {
    await refused(guild, err, 'zrobić kanału głosowego');
    return { reason: 'Nie udało się zrobić pokoju – spróbuj za chwilę.' };
  } finally {
    making.delete(member.id);
  }
}
async function close(guild, channelId) {
  const channel = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
  // 10003 = Discord has no such channel any more: only forget it then
  const gone = !channel || (await channel.delete('Pokój głosowy jest pusty').then(() => true, (err) => err?.code === 10003 || (refused(guild, err, 'usunąć pustego pokoju'), false)));
  if (!gone) return false; // the next look tries again
  delete rooms(guild.id)[channelId];
  db.save();
  return true;
}
/** Somebody left a room: empty – it goes; its owner – the one who has been there the longest takes it. */
async function left(channel, userId) {
  const room = roomOf(channel);
  if (!room) return null;
  delete room.since[userId];
  const here = people(channel);
  if (!here.length) return room.until && Date.now() < room.until ? null : (await close(channel.guild, channel.id)) ? 'closed' : null;
  if (room.owner !== userId) return void db.save();
  const next = here.map((m) => [room.since[m.id] ?? Infinity, m.id]).sort((a, b) => a[0] - b[0])[0][1];
  room.owner = next;
  db.save();
  await redraw(channel, room);
  await channel.send?.({ content: `👑 <@${next}>, pokój jest teraz Twój – karta z ustawieniami jest wyżej.`, allowedMentions: { users: [next] } })?.catch(() => null);
  return next;
}
/** Somebody came into a room. */
async function came(channel, userId, now = Date.now()) {
  const room = roomOf(channel);
  if (!room) return;
  room.since[userId] ??= now;
  delete room.until;
  db.save();
  if (!room.card) {
    const sent = await channel.send?.(cardPayload(channel, room, { ping: true }))?.catch(() => null);
    if (sent) room.card = sent.id;
    db.save();
  }
}
/** Somebody joined „➕ Stwórz pokój”: a room, and they are in it. */
async function create(member, lobby) {
  const { channel, reason } = await open(member);
  if (!channel) {
    if (reason) await note(lobby, member.id, reason.charAt(0).toLowerCase() + reason.slice(1));
    return null;
  }
  try {
    await member.voice.setChannel(channel, 'Własny pokój głosowy');
  } catch (err) {
    if (err?.code !== 40032) await refused(member.guild, err, 'przenieść osoby do jej pokoju'); // (40032: they left in the meantime)
    if (!people(channel).length) await close(member.guild, channel.id);
    return null;
  }
  return channel;
}

/** Discord's voiceStateUpdate (src/index.js → hooks 'voiceState'): before and after of one person. */
async function onVoice(before, after) {
  if (!profile.launcher) return;
  const guild = after?.guild ?? before?.guild;
  const member = after?.member ?? before?.member;
  if (!guild || !member || member.user?.bot || before?.channelId === after?.channelId || !db.build(guild.id)) return;
  const channel = (id) => (id ? guild.channels.cache.get(id) ?? null : null);
  if (after.channelId && after.channelId === db.channelId(guild.id, CREATE_KEY)) await create(member, channel(after.channelId));
  else if (after.channelId && roomOf(channel(after.channelId))) await came(channel(after.channelId), member.id);
  if (before?.channelId && channel(before.channelId) && roomOf(channel(before.channelId))) await left(channel(before.channelId), member.id);
}

/** Every room that is empty (the bot was away when the last one left, nobody came) goes; one deleted by hand is forgotten. → how many went */
async function sweep(guild, now = Date.now()) {
  let gone = 0;
  for (const [id, room] of Object.entries(rooms(guild.id))) {
    const channel = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
    if (channel && (people(channel).length || (room.until && now < room.until))) {
      const here = people(channel);
      for (const m of here) room.since[m.id] ??= now;
      for (const who of Object.keys(room.since)) if (!here.some((m) => m.id === who)) delete room.since[who];
      if (here.length && !here.some((m) => m.id === room.owner)) await left(channel, room.owner);
      continue;
    }
    if (await close(guild, id)) gone += 1;
  }
  return gone;
}

// ───────────── The owner's buttons ─────────────
const say = (interaction, color, words) => {
  const answer = { embeds: [embed(color).setDescription(words)] };
  return interaction.deferred || interaction.replied ? interaction.editReply(answer) : interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
};
/** The room this click is about, when the person may change it – else they are told why not. */
function mayChange(interaction) {
  const room = roomOf(interaction.channel);
  if (!room) return void say(interaction, COLORS.danger, '❌ Tego pokoju już nie ma.');
  if (room.owner !== interaction.member.id && !isStaff(interaction.member)) return void say(interaction, COLORS.warning, `🔒 To może zmienić tylko właściciel pokoju – teraz <@${room.owner}>. Swój pokój zrobisz, wchodząc na **➕ Stwórz pokój**.`);
  return room;
}

async function onButton(interaction, action) {
  const room = mayChange(interaction);
  if (!room) return null;
  const channel = interaction.channel;
  if (action === 'name') {
    return interaction.showModal(
      new ModalBuilder().setCustomId('vroom:name').setTitle('Nazwa pokoju').addLabelComponents(new LabelBuilder().setLabel('Jak ma się nazywać?').setTextInputComponent(new TextInputBuilder().setCustomId('name').setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(NAME_MAX).setPlaceholder('np. Bedwars z ekipą').setRequired(true))),
    );
  }
  if (action !== 'lock') return null;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const guild = interaction.guild;
  const everybody = db.roleId(guild.id, 'member') && guild.roles.cache.has(db.roleId(guild.id, 'member')) ? db.roleId(guild.id, 'member') : guild.id;
  const shut = !room.locked;
  try {
    await channel.permissionOverwrites.edit(everybody, { Connect: shut ? false : null }, { type: OverwriteType.Role, reason: 'Pokój głosowy' });
    if (shut) await channel.permissionOverwrites.edit(room.owner, { Connect: true }, { type: OverwriteType.Member, reason: 'Pokój głosowy' });
  } catch (err) {
    await refused(guild, err, 'zamknąć pokoju');
    return say(interaction, COLORS.danger, '❌ Discord nie pozwolił mi tego zmienić.');
  }
  room.locked = shut;
  db.save();
  await redraw(channel, room);
  return say(interaction, COLORS.success, shut ? '🔒 Pokój zamknięty – nikt nowy nie wejdzie. Kto jest w środku, zostaje.' : '🔓 Pokój otwarty – może wejść każdy.');
}
async function onLimit(interaction, action) {
  if (action !== 'limit') return null;
  const room = mayChange(interaction);
  if (!room) return null;
  const n = Number(interaction.values?.[0]);
  if (!LIMITS.includes(n)) return null;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const ok = await interaction.channel.edit({ userLimit: n, reason: 'Pokój głosowy' }).then(() => true, (err) => (refused(interaction.guild, err, 'zmienić limitu osób'), false));
  if (!ok) return say(interaction, COLORS.danger, '❌ Discord nie pozwolił mi tego zmienić.');
  room.limit = n;
  db.save();
  await redraw(interaction.channel, room);
  return say(interaction, COLORS.success, n ? `👥 W pokoju zmieści się teraz najwyżej **${n}** osób.` : '👥 Pokój nie ma już limitu osób.');
}
async function onKick(interaction, action) {
  if (action !== 'kick') return null;
  const room = mayChange(interaction);
  if (!room) return null;
  const channel = interaction.channel;
  const id = interaction.values?.[0];
  const member = people(channel).find((m) => m.id === id);
  if (id === interaction.member.id) return say(interaction, COLORS.warning, '🙃 Siebie nie wyrzucisz – po prostu wyjdź z pokoju.');
  if (!member) return say(interaction, COLORS.warning, '🔍 Tej osoby nie ma teraz w pokoju.');
  if (isStaff(member)) return say(interaction, COLORS.warning, '🛡️ Osób z zespołu nie da się wyrzucić.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  try {
    await channel.permissionOverwrites.edit(member.id, { Connect: false }, { type: OverwriteType.Member, reason: 'Wyrzucenie z pokoju głosowego' });
    await member.voice.disconnect('Wyrzucenie z pokoju głosowego');
  } catch (err) {
    await refused(interaction.guild, err, 'wyrzucić osoby z pokoju');
    return say(interaction, COLORS.danger, '❌ Discord nie pozwolił mi tego zrobić.');
  }
  return say(interaction, COLORS.success, `🚪 **${escapeMarkdown(member.displayName ?? 'Ta osoba')}** wyleciała z pokoju i już do niego nie wróci.`);
}
async function onModal(interaction, action) {
  if (action !== 'name') return null;
  const room = mayChange(interaction);
  if (!room) return null;
  const name = roomName(interaction.fields.getTextInputValue('name'));
  if (!name) return say(interaction, COLORS.warning, '✋ Tej nazwy nie można użyć – bez przekleństw i linków.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const done = await safeRename(interaction.channel, `${PREFIX}${name}`).catch((err) => (refused(interaction.guild, err, 'zmienić nazwy pokoju'), { ok: false }));
  return done.ok ? say(interaction, COLORS.success, `✏️ Pokój nazywa się teraz **${escapeMarkdown(name)}**.`) : say(interaction, COLORS.warning, done.wait ? `⏳ Discord pozwala zmienić nazwę dwa razy na 10 minut – spróbuj za ${done.wait} min.` : '❌ Nie udało się zmienić nazwy.');
}

hooks.route('vroom', { button: onButton, select: onLimit, userSelect: onKick, modal: onModal });
hooks.on('voiceState', (before, after) => onVoice(before, after));
const sweepAll = async (client) => {
  if (!profile.launcher) return;
  for (const guild of client?.guilds?.cache?.values?.() ?? []) if (guild.available !== false && db.build(guild.id)) await sweep(guild).catch((err) => console.warn('🔊 Pokoje głosowe:', err?.message ?? err));
};
hooks.every('voiceRooms', 60_000, sweepAll, 15_000);

module.exports = { CREATE_KEY, MAX_ROOMS, COOLDOWN_MS, EMPTY_MS, LIMITS, rooms, roomName, open, close, onVoice, sweep, cardPayload, onButton, onLimit, onKick, onModal, _forget: () => (lastMade.clear(), said.clear()) };
