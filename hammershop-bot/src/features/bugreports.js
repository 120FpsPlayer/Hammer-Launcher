'use strict';

/**
 * „Zgłoś błąd” from Hammer Launcher on Discord – the report itself arrives at src/web/community.js (POST
 * /api/launcher/report) and is handed over here. Where it goes:
 *
 *   1. the launcher account is linked to a Discord account (its owner confirmed it once, below) and that person is on
 *      the server → a ticket of theirs in the „Błąd” category (config.launcher.json ticketTypes → bug) with the report,
 *      the computer and the logs as a file. The launcher shows „Ticket otwarty” with a link to it.
 *   2. the player gave their Discord name in the form → the bot finds them on the server and asks in a DM: „Is this
 *      report yours?” – [Tak, otwórz ticket] links the accounts and opens the ticket, [To nie ja] does not (the team
 *      still gets the report). The launcher says „Potwierdź na Discordzie”.
 *   3. otherwise (no name, nobody by that name, closed DMs) → the team's log channel gets the report with its file, so
 *      nothing is lost. The launcher shows the report's number to quote in a ticket.
 *
 * The same for the gallery: a new picture waiting for the team is announced on the log channel (approve or reject it
 * in the admin panel → Społeczność).
 */

const fs = require('node:fs');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags } = require('discord.js');
const config = require('../lib/config');
const hooks = require('../lib/hooks');
const { COLORS } = require('../lib/theme');
const { embed, sendLog, logEmbed } = require('../lib/utils');
const community = require('../web/community');

const KINDS = { bug: '🐞 Błąd', crash: '💥 Gra się wyłącza', idea: '💡 Pomysł', other: '❓ Inne' };
const SCOPE = 'lbug';

/** The ticket type for launcher reports: „bug”, else „support”, else the first one there is. */
const ticketType = () => config.getType?.('bug') ?? config.getType?.('support') ?? config.ticketTypes?.[0] ?? null;

/** A member of the server by their Discord name (username, display name or global name, any letter case). */
async function findMember(guild, name) {
  const wanted = String(name ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!wanted || wanted.length > 40) return null;
  const match = (m) => [m.user?.username, m.user?.globalName, m.displayName, m.nickname].some((n) => typeof n === 'string' && n.toLowerCase() === wanted);
  const cached = [...(guild.members?.cache?.values?.() ?? [])].find(match);
  if (cached) return cached;
  const found = await guild.members?.fetch?.({ query: wanted, limit: 10 }).catch(() => null);
  return found ? ([...found.values()].find((m) => m.user?.username?.toLowerCase() === wanted) ?? [...found.values()].find(match) ?? null) : null;
}

const fileOf = (report, file) => (file && fs.existsSync(file) ? new AttachmentBuilder(file, { name: `zgloszenie-${report.id}.txt` }) : null);

/** The report as an embed (for the ticket, the DM question and the team's channel). */
function reportEmbed(report, { title = `${KINDS[report.kind] ?? KINDS.bug} · zgłoszenie z launchera`, color = COLORS.brand } = {}) {
  const e = embed(color)
    .setTitle(title)
    .setDescription(report.text.slice(0, 3500))
    .addFields(
      { name: 'Numer', value: `\`${report.id}\``, inline: true },
      { name: 'Konto Minecraft', value: report.name ? `\`${report.name}\`` : '—', inline: true },
      { name: 'Launcher', value: report.version || '—', inline: true },
    );
  if (report.game) e.addFields({ name: 'Gra', value: report.game.slice(0, 200), inline: true });
  const system = Object.entries(report.system ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n');
  if (system) e.addFields({ name: 'Komputer', value: system.slice(0, 1000) });
  e.addFields({ name: 'Logi', value: report.hasLogs ? 'W załączonym pliku.' : 'Gracz nie dołączył logów.' });
  return e.setTimestamp(new Date(report.at));
}

/** Opens the ticket of `member` with the report in it → its channel. */
async function openTicketFor(member, report, file) {
  const tickets = require('../tickets/tickets');
  const type = ticketType();
  if (!type) throw new Error('Brak kategorii ticketów dla zgłoszeń.');
  const answers = [
    { label: 'Co nie działa?', value: report.text.split('\n')[0].slice(0, 100) },
    { label: 'Wersja launchera i Minecrafta', value: [report.version, report.game].filter(Boolean).join(' · ').slice(0, 100) || '—' },
    { label: 'Zgłoszenie z launchera', value: report.id },
  ];
  const channel = await tickets.openTicket(member, type, answers, { launcherReport: report.id }, { force: true });
  const attachment = fileOf(report, file);
  await channel.send({ content: `${member} – Twoje zgłoszenie z Hammer Launchera jest tutaj. Zespół odpowie w tym tickecie.`, embeds: [reportEmbed(report)], files: attachment ? [attachment] : [] }).catch(() => null);
  return channel;
}

/** Where a report goes – see the top of the file. → { state, url? } for the launcher. */
async function deliver(guild, report, file) {
  // The owner's Claude agent counts it (anonymised – src/web/agent.js); never in the way of the report itself.
  Promise.resolve()
    .then(() => require('./agentwatch').fromReport(guild, report))
    .catch(() => null);
  if (!guild) return { state: 'saved' };
  const linked = community.linkOf(report.mc);
  const member = linked ? await guild.members.fetch(linked).catch(() => null) : null;
  if (member) {
    const channel = await openTicketFor(member, report, file).catch((err) => (console.warn('[bugreports]', err?.message ?? err), null));
    if (channel) return { state: 'ticket', url: channel.url };
  }
  const named = report.discord ? await findMember(guild, report.discord) : null;
  if (named && !named.user?.bot) {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${SCOPE}:yes:${report.id}`).setStyle(ButtonStyle.Success).setLabel('Tak, to ja – otwórz ticket').setEmoji('🎫'),
      new ButtonBuilder().setCustomId(`${SCOPE}:no:${report.id}`).setStyle(ButtonStyle.Secondary).setLabel('To nie ja'),
    );
    const asked = await named
      .send({
        embeds: [
          reportEmbed(report, { title: '🐞 Zgłoszenie z Hammer Launchera – czy to Twoje?' }).setFooter({ text: `Ktoś podał Twój nick Discord w zgłoszeniu z konta Minecraft ${report.name || '?'}. Potwierdź, a otworzymy ticket na serwerze ${guild.name}.` }),
        ],
        components: [row],
      })
      .catch(() => null);
    if (asked) {
      await teamNote(guild, report, file, `Czeka na potwierdzenie przez ${named} w wiadomości prywatnej.`);
      return { state: 'confirm' };
    }
  }
  await teamNote(guild, report, file, report.discord ? `Nie udało się znaleźć „${report.discord}” na serwerze albo ma wyłączone wiadomości prywatne.` : 'Gracz nie podał nicku Discord.');
  return { state: 'staff' };
}

/** The report on the team's log channel – always there, whatever happens with the ticket. */
async function teamNote(guild, report, file, note) {
  const attachment = fileOf(report, file);
  await sendLog(guild, { embeds: [reportEmbed(report, { title: `${KINDS[report.kind] ?? KINDS.bug} · zgłoszenie z launchera` }).addFields({ name: 'Co dalej', value: note.slice(0, 1000) })], files: attachment ? [attachment] : [] }).catch(() => null);
}

/** [Tak, to ja] / [To nie ja] in the DM. */
async function onButton(interaction, action, [id]) {
  const report = community.getReport(id);
  if (!report) return interaction.reply({ content: 'To zgłoszenie już nie istnieje.', flags: MessageFlags.Ephemeral }).catch(() => null);
  if (report.state === 'ticket' && report.url) return interaction.reply({ content: `Ticket jest już otwarty: ${report.url}`, flags: MessageFlags.Ephemeral }).catch(() => null);
  const guild = guildFor(interaction);
  if (action === 'no') {
    community.updateReport(id, { state: 'staff', denied: interaction.user.id });
    await interaction.update({ components: [], content: 'W porządku – nie otworzyliśmy ticketu. Zespół i tak zobaczy to zgłoszenie.' }).catch(() => null);
    if (guild) await sendLog(guild, { embeds: [logEmbed(COLORS.warning, '🐞 Zgłoszenie z launchera – „to nie ja”', interaction.user).setDescription(`${interaction.user} zaprzeczył, że zgłoszenie \`${id}\` (konto Minecraft \`${report.name || '?'}\`) jest jego.`)] }).catch(() => null);
    return;
  }
  const member = guild ? await guild.members.fetch(interaction.user.id).catch(() => null) : null;
  if (!member) return interaction.reply({ content: 'Nie widzimy Cię na naszym serwerze Discord – dołącz do niego i kliknij ponownie.', flags: MessageFlags.Ephemeral }).catch(() => null);
  await interaction.deferUpdate().catch(() => null);
  community.setLink(report.mc, interaction.user.id); // next time straight into a ticket
  const channel = await openTicketFor(member, report, community.reportPath(id)).catch((err) => (console.warn('[bugreports]', err?.message ?? err), null));
  if (!channel) return interaction.editReply({ components: [], content: 'Nie udało się otworzyć ticketu – zespół dostał zgłoszenie i odezwie się do Ciebie.' }).catch(() => null);
  community.updateReport(id, { state: 'ticket', url: channel.url });
  await interaction.editReply({ components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(channel.url).setLabel('Przejdź do ticketu').setEmoji('🎫'))], content: '✅ Ticket otwarty. Następne zgłoszenia z tego konta Minecraft trafią prosto do ticketu.' }).catch(() => null);
}

/** The server the website belongs to – the same one the website feature uses. */
function guildFor(interaction) {
  try {
    return require('./website').guildOf() ?? interaction.client?.guilds?.cache?.first?.() ?? null;
  } catch {
    return null;
  }
}

/** A new picture for the gallery: the team hears about it on the log channel. */
async function galleryNotice(guild, picture) {
  if (!guild) return;
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.brand, '🖼️ Nowy zrzut do galerii graczy')
        .setDescription(`**${picture.title}**${picture.world ? ` · ${picture.world}` : ''}\nOd gracza \`${picture.name || '?'}\` (${picture.width}×${picture.height}).\n\nZatwierdź albo odrzuć w panelu admina → **Społeczność**.`),
    ],
  }).catch(() => null);
}

/** Somebody reported a message of the launcher's chat: the team hears that one waits – what it says is in the panel only. */
async function chatNotice(guild, entry) {
  if (!guild) return;
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.warning, '🚩 Zgłoszona wiadomość na czacie')
        .setDescription(`Powód: **${require('../web/chat').REPORT_REASONS[entry.reason] ?? entry.reason}**\nAutor wiadomości: \`${entry.message.name || '?'}\` · zgłasza: \`${entry.byName || '?'}\`\n\nTreść i decyzja: panel admina → **Społeczność** → „Zgłoszenia z czatu”.`),
    ],
  }).catch(() => null);
}

hooks.route(SCOPE, { button: onButton, dm: true });

module.exports = { deliver, galleryNotice, chatNotice, findMember, reportEmbed, onButton, ticketType };
