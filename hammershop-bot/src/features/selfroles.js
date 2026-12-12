'use strict';

const { ActionRowBuilder, ButtonStyle, MessageFlags, StringSelectMenuBuilder } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const { e, ce, COLORS } = require('../lib/theme');
const { isSafeSelfRole } = require('../lib/guards');
const { embed, count } = require('../lib/utils');
const { container, text, divider, btn, linkBtn, row, v2, channelUrl } = require('../lib/v2');
const profile = require('../lib/profile');

/** Notification roles members can toggle in #roles (button id: sr:<key>). */
const SELF_ROLES = [
  { key: 'pingAnnouncements', label: 'Ogłoszenia', icon: 'bell', description: 'ważne nowości, aktualizacje i otwarcia' },
  { key: 'pingGiveaways', label: 'Giveawaye', icon: 'gift', description: 'każdy nowy giveaway' },
  // The third one is the server's own: the shop pings for restocks, the launcher's server for new versions.
  profile.launcher ? { key: 'pingUpdates', label: 'Aktualizacje', icon: 'rocket', description: 'każda nowa wersja launchera' } : { key: 'pingRestocks', label: 'Dostawy', icon: 'box', description: 'nowe produkty i dostawy' },
  // The launcher's server has partners: their channels get one ping a day at 18:00 – for this role, not @everyone.
  ...(profile.launcher ? [{ key: 'pingPartners', label: 'Ping partnerski', icon: 'group', description: 'codziennie o 18:00 – nasi partnerzy i ich serwery' }] : []),
];

/** The notification roles this server really has. */
const available = (guild) => SELF_ROLES.filter((s) => db.roleId(guild.id, s.key));

/** Who-is-who card + the notification role buttons (posted in #roles). */
function rolesPanels(guild) {
  const r = (key) => (db.roleId(guild.id, key) ? `<@&${db.roleId(guild.id, key)}>` : null);
  const line = (key, desc) => (r(key) ? `> ${r(key)} – ${desc}` : null);
  const lines = (list) => list.map(([k, d]) => line(k, d)).filter(Boolean).join('\n');

  const guide = container(COLORS.brand);
  guide.addTextDisplayComponents(text(`# ${e(guild, 'crown')} Role na serwerze\nKto jest kim na **${config.brand.name}** i jak zdobyć każdą rolę.`));
  guide.addSeparatorComponents(divider());
  guide.addTextDisplayComponents(
    text(
      `### ${e(guild, 'shield')} Zespół\n` +
        lines([
          ['brand', profile.launcher ? `sam bot ${config.brand.name} – przez niego działają tickety, weryfikacja i ogłoszenia nowych wersji` : `sam bot ${config.brand.name} – przez niego działają sklep, tickety i zamówienia`],
          ['founder', `właściciel ${config.brand.name}`],
          ['coowner', profile.launcher ? 'prowadzi projekt razem z CEO' : 'prowadzi sklep razem z CEO'],
          ['developer', 'tworzy launcher i Hammer Client'],
          ['manager', profile.launcher ? 'zarządza zespołem i serwerem' : 'zarządza zespołem i sklepem'],
          ['admin', 'administracja serwera'],
          ['moderator', 'dba o bezpieczeństwo czatu i obsługuje zgłoszenia'],
          ['support', 'odpowiada na tickety i pytania'],
          ['seller', 'obsługuje zamówienia i dostawy'],
        ]),
    ),
  );
  guide.addTextDisplayComponents(
    text(
      `### ${e(guild, 'diamond')} Specjalne\n` +
        lines([
          ['loyal', `nadawana automatycznie po ${count(config.shop.loyalAfterOrders || 5, 'zrealizowanym zamówieniu', 'zrealizowanych zamówieniach', 'zrealizowanych zamówieniach')}`],
          ['customer', 'nadawana automatycznie po pierwszym zrealizowanym zamówieniu'],
          ['partner', 'osoby z serwerów, z którymi współpracujemy – nadaje ją zespół'],
          ['streamer', 'nasi partnerzy, którzy streamują – gdy wejdą na live, damy znać na ich kanale; nadaje ją zespół'],
          ['hammerPlus', 'nadawana automatycznie, dopóki masz Hammer+ – kupisz go na stronie launchera'],
          ['tester', 'testuje nowe wersje przed wydaniem – nadaje ją zespół'],
          ['member', 'każdy po weryfikacji'],
        ]),
    ),
  );

  const pings = container(COLORS.brand);
  pings.addTextDisplayComponents(
    text(
      `# ${e(guild, 'bell')} Powiadomienia\nWybierz, o czym chcesz dostawać pingi. Kliknij jeszcze raz, żeby zdjąć rolę.\n` +
        available(guild).map((s) => `> ${e(guild, s.icon)} **${s.label}** – ${s.description}`).join('\n'),
    ),
  );
  const buttons = available(guild).map((s) => btn(`sr:${s.key}`, s.label, ce(guild, s.icon), ButtonStyle.Secondary));
  if (buttons.length) pings.addActionRowComponents(row(...buttons));
  return [v2(guide), v2(pings)];
}

async function handleButton(interaction) {
  const key = interaction.customId.split(':')[1];
  const def = SELF_ROLES.find((s) => s.key === key);
  const roleId = def ? db.roleId(interaction.guild.id, key) : null;
  const role = roleId ? interaction.guild.roles.cache.get(roleId) : null;
  const say = (color, msg) => {
    const answer = { embeds: [embed(color).setDescription(msg)] };
    return interaction.deferred ? interaction.editReply(answer) : interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
  };
  if (!role) return say(COLORS.danger, '❌ Ta rola już nie istnieje. Daj znać zespołowi.');
  if (!isSafeSelfRole(role)) return say(COLORS.danger, '❌ Nie mogę nadać tej roli. Daj znać zespołowi.');
  // Discord gets its answer first: when many people join at once the role changes wait in one queue, and an answer
  // after 3 seconds fails („Ta interakcja nie powiodła się”) – the role is changed anyway, so a second click undoes it.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  if (interaction.member.roles.cache.has(role.id)) {
    await interaction.member.roles.remove(role, 'Usunięto rolę z powiadomieniami');
    return say(COLORS.muted, `🔕 Zdjęto rolę ${role} – pingi **${def.label}** wyłączone.`);
  }
  await interaction.member.roles.add(role, 'Dodano rolę z powiadomieniami');
  return say(COLORS.success, `🔔 Dodano rolę ${role} – będziesz dostawać pingi: **${def.description}**.`);
}

/**
 * „Powiadomienia” right after verifying (src/features/verification.js): one list with every notification role – the
 * member picks any of them (or none) at once. The roles they already have are ticked (or exactly `ticked`, a Set of
 * keys – a member's role cache can lag a moment behind a change). null: the server has none.
 */
function pickerRow(guild, member = null, { customId = 'sr:pick', ticked = null } = {}) {
  const list = available(guild);
  if (!list.length) return null;
  const has = (s) => (ticked ? ticked.has(s.key) : Boolean(member?.roles?.cache?.has(db.roleId(guild.id, s.key))));
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder('🔔 Wybierz powiadomienia – możesz kilka')
    .setMinValues(0)
    .setMaxValues(list.length)
    .addOptions(list.map((s) => ({ label: s.label, value: s.key, description: s.description.slice(0, 100), emoji: ce(guild, s.icon), default: has(s) })));
  return new ActionRowBuilder().addComponents(menu);
}

/** The ticked notification roles are given, the others taken away (nothing else is touched). → { picked, broken } */
async function applyPick(guild, member, chosen) {
  const add = [];
  const remove = [];
  const broken = [];
  for (const def of available(guild)) {
    const role = guild.roles.cache.get(db.roleId(guild.id, def.key));
    const want = chosen.has(def.key);
    if (!role || !isSafeSelfRole(role)) {
      if (want) broken.push(def.label);
      continue;
    }
    const has = member.roles.cache.has(role.id);
    if (want && !has) add.push(role);
    if (!want && has) remove.push(role);
  }
  if (add.length) await member.roles.add(add, 'Wybrane powiadomienia');
  if (remove.length) await member.roles.remove(remove, 'Wybrane powiadomienia');
  return { picked: available(guild).filter((s) => chosen.has(s.key) && !broken.includes(s.label)), broken };
}

/** What a pick says back: the pings chosen, or none, and a role that could not be given. */
function pickedText({ picked, broken }) {
  const problem = broken.length ? `\n⚠️ Nie mogę nadać: **${broken.join('**, **')}** – daj znać zespołowi.` : '';
  if (!picked.length) return `🔕 Bez pingów – nie dostaniesz żadnych powiadomień.${problem}`;
  return `🔔 Zapisane! Pingi dostaniesz o: ${picked.map((s) => `**${s.label}**`).join(', ')}.${problem}`;
}

/** The list above: the ticked roles are given, the others taken away (only notification roles – nothing else). */
async function handlePick(interaction) {
  const guild = interaction.guild;
  const chosen = new Set(interaction.values ?? []);
  // Discord gets its answer first (a burst of new members queues the role changes – see handleButton).
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const result = await applyPick(guild, interaction.member, chosen);
  const where = db.channelId(guild.id, 'roles') ? `\n-# Zmienisz to w każdej chwili na <#${db.channelId(guild.id, 'roles')}>.` : '';
  const answer = { embeds: [embed(result.picked.length ? COLORS.success : COLORS.muted).setDescription(pickedText(result) + where)] };
  return interaction.deferred ? interaction.editReply(answer) : interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
}

/*
 * „Powiadomienia” by DM: right after verifying the bot sends the list to the member's DMs and they pick there
 * (select id pings:pick:<guildId> – a DM has no server, so the id carries it). Only that member's own notification
 * roles change, and only while they are on the server and verified. Closed DMs → the list stays in the server's card.
 */
const DM_SCOPE = 'pings';

/** The DM card: what each ping is, the list (ticked = what they have), the latest answer, #role. */
function dmPanel(guild, member, { ticked = null, note = null } = {}) {
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(
    text(
      `# ${e(guild, 'bell')} Powiadomienia z ${config.brand.name}\n` +
        `Dzięki za weryfikację na **${guild.name}**! Wybierz z listy, o czym mamy dawać Ci znać pingiem – możesz kilka albo żadne. ` +
        'Bez wyboru nie dostaniesz żadnych pingów.\n' +
        available(guild).map((s) => `> ${e(guild, s.icon)} **${s.label}** – ${s.description}`).join('\n'),
    ),
  );
  c.addActionRowComponents(pickerRow(guild, member, { customId: `${DM_SCOPE}:pick:${guild.id}`, ticked }));
  if (note) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(text(note));
  }
  const rolesId = db.channelId(guild.id, 'roles');
  c.addTextDisplayComponents(text(`-# Zmienisz to w każdej chwili – tutaj${rolesId ? ' albo na kanale z rolami na serwerze' : ''}.`));
  if (rolesId) c.addActionRowComponents(row(linkBtn(channelUrl(guild.id, rolesId), 'Kanał z rolami', ce(guild, 'bell'))));
  return v2(c);
}

/** The DM above to a member who has just verified. → { sent, channelId } or { sent: false } (closed DMs, no roles). */
async function sendPickerDm(member) {
  const guild = member.guild;
  if (!available(guild).length) return { sent: false };
  try {
    const msg = await member.user.send(dmPanel(guild, member));
    return { sent: true, channelId: msg?.channelId ?? msg?.channel?.id ?? null };
  } catch (err) {
    if (err?.code !== 50007) console.warn('🔔 Powiadomienia: nie udało się wysłać listy na priv:', err?.message ?? err);
    return { sent: false };
  }
}

/** A pick in the DM: the same rules as on the server, then the card shows the answer and the new ticks. */
async function handleDmPick(interaction, action, [guildId] = []) {
  if (action !== 'pick') return null;
  const guild = interaction.client?.guilds?.cache?.get(guildId ?? '') ?? null;
  const tell = (color, msg) => {
    const answer = { embeds: [embed(color).setDescription(msg)], flags: MessageFlags.Ephemeral };
    return interaction.deferred || interaction.replied ? interaction.followUp(answer) : interaction.reply(answer);
  };
  if (!guild) return tell(COLORS.danger, '❌ Nie ma mnie już na tym serwerze, więc nie zmienię tam ról.');
  // Discord gets its answer first: the role changes can wait in a queue when many people join at once.
  await interaction.deferUpdate().catch(() => null);
  const userId = interaction.user.id;
  const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
  if (!member) return tell(COLORS.danger, `❌ Nie ma Cię już na serwerze **${guild.name}** – wróć, żeby dostawać pingi.`);
  const verified = require('./verification').memberRole(guild);
  if (verified && !member.roles.cache.has(verified.id)) return tell(COLORS.warning, `🛡️ Najpierw zweryfikuj się na serwerze **${guild.name}** – potem wybierzesz powiadomienia.`);
  const chosen = new Set(interaction.values ?? []);
  const result = await applyPick(guild, member, chosen);
  const ticked = new Set(result.picked.map((s) => s.key));
  return interaction.editReply(dmPanel(guild, member, { ticked, note: pickedText(result) }));
}

hooks.route(DM_SCOPE, { select: handleDmPick, dm: true });

/**
 * 🤝 Ping partnerski on a server built before it existed: made the moment the bot starts (the layout has it, so
 * /zbuduj makes it too), and the #role card is drawn again once so its button shows up. Only where the layout has it
 * (the launcher's server). → the role, or null.
 */
const PARTNER_PING = 'pingPartners';
async function ensurePartnerPing(guild) {
  if (!guild) return null;
  const def = require('../builder/layout').ROLES.find((r) => r.key === PARTNER_PING);
  if (!def || !db.build(guild.id)) return null; // not built yet – /zbuduj makes it with the rest
  const id = db.roleId(guild.id, PARTNER_PING);
  let role = id ? guild.roles.cache.get(id) ?? null : null;
  if (role) return role;
  // With role icons the emoji is the icon and the name is without it (src/builder/executor.js roleOptions).
  const names = new Set([def.name, def.name.replace(/^\S+\s+/, '')]);
  role = guild.roles.cache.find((r) => names.has(r.name)) ?? null;
  if (!role) {
    const { createRole } = require('../builder/executor');
    const roleIcons = config.server?.rolesWithIcons !== false && (guild.features ?? []).includes('ROLE_ICONS');
    role = await createRole(guild, def, { roleIcons, reason: 'Rola do pingów o partnerach (zamiast @everyone)' }).catch(
      (err) => (console.warn('🤝 Ping partnerski: nie udało się utworzyć roli (bot potrzebuje uprawnienia Zarządzanie rolami):', err.message), null),
    );
    if (!role) return null;
    console.log('🤝 Ping partnerski: utworzono rolę – pingi o partnerach idą już tylko do osób, które ją wybiorą.');
  }
  db.setBuild(guild.id, { ...db.build(guild.id), roles: { ...(db.build(guild.id).roles ?? {}), [PARTNER_PING]: role.id } });
  await redrawRolesCard(guild).catch((err) => console.warn('🤝 Ping partnerski: nie udało się odświeżyć karty na #role:', err.message));
  return role;
}

/** The #role card again, in place – so a new notification role gets its button. */
async function redrawRolesCard(guild) {
  const build = db.build(guild.id);
  const channel = guild.channels.cache.get(build?.channels?.roles ?? '');
  if (!channel?.messages) return false;
  const { syncPosts } = require('../builder/refresh');
  const res = { channels: 0, edited: 0, sent: 0, removed: 0, errors: [] };
  const posts = await syncPosts(channel, 'roles', build.posts?.roles, res);
  db.setBuild(guild.id, { ...db.build(guild.id), posts: { ...(db.build(guild.id).posts ?? {}), roles: posts } });
  return true;
}

hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  setTimeout(async () => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) await ensurePartnerPing(guild).catch((err) => console.warn('🤝 Ping partnerski:', err.message));
  }, 30_000).unref?.();
});

module.exports = { SELF_ROLES, PARTNER_PING, DM_SCOPE, available, rolesPanels, handleButton, pickerRow, handlePick, dmPanel, sendPickerDm, handleDmPick, ensurePartnerPing };
