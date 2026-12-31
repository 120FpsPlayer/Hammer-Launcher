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
  { key: 'pingAnnouncements', label: 'Ogłoszenia', icon: 'bell', description: profile.launcher ? 'ważne ogłoszenia i nowości od zespołu' : 'ważne nowości, aktualizacje i otwarcia', channel: 'announcements' },
  // On the launcher's server it is „🎉 Ping giveaway”, like the two pings below (the owner, 19 December).
  { key: 'pingGiveaways', label: profile.launcher ? 'Ping giveaway' : 'Giveawaye', icon: 'gift', description: 'każdy nowy giveaway', channel: 'giveaways' },
  // The third one is the server's own: the shop pings for restocks, the launcher's server for new versions.
  profile.launcher ? { key: 'pingUpdates', label: 'Aktualizacje', icon: 'rocket', description: 'każda nowa wersja launchera', channel: 'updates' } : { key: 'pingRestocks', label: 'Dostawy', icon: 'box', description: 'nowe produkty i dostawy' },
  // The launcher's server has partners: one ping when a new one is added – for this role, not @everyone (src/features/partnerpings.js).
  ...(profile.launcher ? [{ key: 'pingPartners', label: 'Ping partnerski', icon: 'group', description: 'nowy partner albo streamer i bump jego posta', where: 'w jego poście' }] : []),
  // …and the Sklep: one ping a day at 12:00 on #🔥 oferty-dnia (src/features/offersping.js).
  ...(profile.launcher ? [{ key: 'pingShop', label: 'Ping sklep', icon: 'cart', description: 'codziennie o 12:00 – oferty dnia w Sklepie', channel: 'offers' }] : []),
  // …and what goes on: a mission for młotki, a new season, an event – when it starts (src/features/events.js).
  ...(profile.launcher ? [{ key: 'pingEvents', label: 'Ping wydarzenia', icon: 'calendar', description: 'misje za młotki, nowy sezon i wydarzenia – gdy się zaczynają', channel: 'events' }] : []),
];

/** The notification roles this server really has. */
const available = (guild) => SELF_ROLES.filter((s) => db.roleId(guild.id, s.key));

/** Where a ping lands, for the lists on #role and in DMs: „ · na #giveawaye”, or '' when the channel is gone. */
function whereOf(guild, s) {
  if (s.where) return ` · ${s.where}`;
  const id = s.channel ? db.channelId(guild.id, s.channel) : null;
  return id ? ` · na <#${id}>` : '';
}

/** One line of a notification list: icon, name, what it pings for and where. */
const pingLine = (guild, s) => `> ${e(guild, s.icon)} **${s.label}** – ${s.description}${whereOf(guild, s)}`;

/** Who-is-who card + the notification role buttons (posted in #roles). */
function rolesPanels(guild) {
  const r = (key) => (db.roleId(guild.id, key) ? `<@&${db.roleId(guild.id, key)}>` : null);
  const line = (key, desc) => (r(key) ? `> ${r(key)} – ${desc}` : null);
  const lines = (list) => list.map(([k, d]) => line(k, d)).filter(Boolean).join('\n');
  const ch = (key, fallback = '') => (db.channelId(guild.id, key) ? `<#${db.channelId(guild.id, key)}>` : fallback);
  const on = (key) => (ch(key) ? ` na ${ch(key)}` : '');

  const guide = container(COLORS.brand);
  guide.addTextDisplayComponents(text(`# ${e(guild, 'crown')} Role na serwerze\nKto jest kim na **${config.brand.name}** i jak zdobyć każdą rolę.`));
  guide.addSeparatorComponents(divider());
  guide.addTextDisplayComponents(
    text(
      `### ${e(guild, 'shield')} Zespół\n` +
        lines([
          ['brand', profile.launcher ? `sam bot ${config.brand.name} – przez niego działają tickety, weryfikacja, giveawaye, pingi i ogłoszenia nowych wersji` : `sam bot ${config.brand.name} – przez niego działają sklep, tickety i zamówienia`],
          ['founder', profile.launcher ? `właściciel ${config.brand.name} – prowadzi projekt i giveawaye` : `właściciel ${config.brand.name}`],
          ['coowner', profile.launcher ? 'prowadzi projekt i giveawaye razem z CEO' : 'prowadzi sklep razem z CEO'],
          ['developer', 'tworzy launcher i Hammer Client'],
          ['manager', profile.launcher ? 'zarządza zespołem i serwerem' : 'zarządza zespołem i sklepem'],
          ['admin', 'administracja serwera'],
          ['moderator', 'dba o bezpieczeństwo czatu i obsługuje zgłoszenia'],
          ['support', `odpowiada na tickety i pytania${on('tickets')}`],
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
          ['booster', `nadawana automatycznie, dopóki boostujesz serwer – dziękujemy!${ch('boosters') ? ` (${ch('boosters')})` : ''}`],
          ['tester', 'testuje nowe wersje przed wydaniem – nadaje ją zespół'],
          [
            'partner',
            profile.launcher
              ? `osoby z serwerów, z którymi współpracujemy – nadaje ją zespół; każdy partner ma swój post na ${ch('partnersForum') || 'forum w kategorii 🤝 PARTNERSTWA'}${ch('partnerships') ? `, a jak nim zostać, przeczytasz na ${ch('partnerships')}` : ''}`
              : 'osoby z serwerów, z którymi współpracujemy – nadaje ją zespół',
          ],
          [
            'media',
            `streamerzy i twórcy filmów z Hammer Launcherem – nadaje ją zespół po tickecie 🎬 Streamer / Media; co miesiąc Hammer+ i 1000 młotków za 2–3 filmy albo streamy tygodniowo${ch('streamersForum') ? `, streamerzy mają swój post na ${ch('streamersForum')}` : ''}${ch('media') ? ` (więcej na ${ch('media')})` : ''}`,
          ],
          ['collab', `osoby, z którymi robimy coś razem: grafiki, pomysły, wspólne akcje – nadaje ją zespół; masz propozycję? Otwórz ticket${on('tickets')}`],
          ['hammerPlus', 'nadawana automatycznie, dopóki działa Twój Hammer+ – kupisz go w launcherze: Sklep → „Hammer+ i młotki”'],
          ['bots', 'boty, które pomagają na serwerze'],
          ['member', `każdy po weryfikacji${on('verify')}`],
        ]),
    ),
  );

  const pings = container(COLORS.brand);
  pings.addTextDisplayComponents(
    text(
      `# ${e(guild, 'bell')} Powiadomienia\nWybierz, o czym chcesz dostawać pingi. Kliknij jeszcze raz, żeby zdjąć rolę.\n` +
        available(guild).map((s) => pingLine(guild, s)).join('\n'),
    ),
  );
  const buttons = available(guild).map((s) => btn(`sr:${s.key}`, s.label, ce(guild, s.icon), ButtonStyle.Secondary));
  for (let i = 0; i < buttons.length; i += 5) pings.addActionRowComponents(row(...buttons.slice(i, i + 5))); // Discord: 5 buttons a row
  return [v2(guide), v2(pings)];
}

async function handleButton(interaction) {
  const key = interaction.customId.split(':')[1];
  if (key === 'open') return openOwnList(interaction);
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
  if (interaction.customId === OWN_LIST) return pickOwnList(interaction, chosen);
  // Discord gets its answer first (a burst of new members queues the role changes – see handleButton).
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const result = await applyPick(guild, interaction.member, chosen);
  const where = db.channelId(guild.id, 'roles') ? `\n-# Zmienisz to w każdej chwili na <#${db.channelId(guild.id, 'roles')}>.` : '';
  const answer = { embeds: [embed(result.picked.length ? COLORS.success : COLORS.muted).setDescription(pickedText(result) + where)] };
  return interaction.deferred ? interaction.editReply(answer) : interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
}

/*
 * „Wybierz powiadomienia” – the button on a card the owner can post on any channel (src/features/pingsdm.js post):
 * a click opens the member's own list, private, with what they have now ticked (sr:mine); a pick updates that list.
 */
const OWN_LIST = 'sr:mine';
const ownListReply = (guild, member, { ticked = null, note = null } = {}) => {
  const where = db.channelId(guild.id, 'roles') ? `\n-# Zmienisz to w każdej chwili tutaj albo na <#${db.channelId(guild.id, 'roles')}>.` : '';
  return {
    embeds: [embed(note ? COLORS.success : COLORS.brand).setDescription(`${note ?? `${e(guild, 'bell')} Zaznacz, o czym chcesz dostawać pingi – możesz kilka albo żadne. To, co masz teraz, jest już zaznaczone.`}${where}`)],
    components: [pickerRow(guild, member, { customId: OWN_LIST, ticked })],
  };
};
async function openOwnList(interaction) {
  const guild = interaction.guild;
  if (!available(guild).length) return interaction.reply({ embeds: [embed(COLORS.danger).setDescription('❌ Na serwerze nie ma ról z powiadomieniami. Daj znać zespołowi.')], flags: MessageFlags.Ephemeral });
  const verified = require('./verification').memberRole(guild);
  if (verified && !interaction.member.roles.cache.has(verified.id)) return interaction.reply({ embeds: [embed(COLORS.warning).setDescription('🛡️ Najpierw zweryfikuj się na serwerze – potem wybierzesz powiadomienia.')], flags: MessageFlags.Ephemeral });
  return interaction.reply({ ...ownListReply(guild, interaction.member), flags: MessageFlags.Ephemeral });
}
async function pickOwnList(interaction, chosen) {
  const guild = interaction.guild;
  await interaction.deferUpdate().catch(() => null); // (a burst of picks queues the role changes – see handleButton)
  const result = await applyPick(guild, interaction.member, chosen);
  return interaction.editReply(ownListReply(guild, interaction.member, { ticked: new Set(result.picked.map((s) => s.key)), note: pickedText(result) }));
}

/*
 * „Powiadomienia” by DM: right after verifying the bot sends the list to the member's DMs and they pick there
 * (select id pings:pick:<guildId> – a DM has no server, so the id carries it). Only that member's own notification
 * roles change, and only while they are on the server and verified. Closed DMs → the list stays in the server's card.
 */
const DM_SCOPE = 'pings';

/**
 * The DM card: what each ping is, the list (ticked = what they have), the latest answer, #role. broadcast: the list the
 * owner sent to members who verified before (src/features/pingsdm.js) – no „thanks for verifying”, their own first
 * sentence (intro) if they wrote one; the select's id ends in :b so the card stays that way after a pick.
 */
function dmPanel(guild, member, { ticked = null, note = null, broadcast = false, intro = '' } = {}) {
  const c = container(COLORS.brand);
  const hasAny = available(guild).some((s) => (ticked ? ticked.has(s.key) : member?.roles?.cache?.has(db.roleId(guild.id, s.key))));
  const first = broadcast
    ? `${String(intro ?? '').trim() || `Cześć! Wybierz z listy, o czym mamy dawać Ci znać pingiem na **${guild.name}** – możesz kilka albo żadne.`} ` +
      (hasAny ? 'To, co masz teraz, jest już zaznaczone.\n' : 'Teraz nie dostajesz żadnych pingów.\n')
    : `Dzięki za weryfikację na **${guild.name}**! Wybierz z listy, o czym mamy dawać Ci znać pingiem – możesz kilka albo żadne. Bez wyboru nie dostaniesz żadnych pingów.\n`;
  c.addTextDisplayComponents(text(`# ${e(guild, 'bell')} Powiadomienia z ${config.brand.name}\n${first}` + available(guild).map((s) => pingLine(guild, s)).join('\n')));
  c.addActionRowComponents(pickerRow(guild, member, { customId: `${DM_SCOPE}:pick:${guild.id}${broadcast ? ':b' : ''}`, ticked }));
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
    require('./pingsdm').markSent(guild.id, member.id); // a later send to everyone does not repeat it
    return { sent: true, channelId: msg?.channelId ?? msg?.channel?.id ?? null };
  } catch (err) {
    if (err?.code !== 50007) console.warn('🔔 Powiadomienia: nie udało się wysłać listy na priv:', err?.message ?? err);
    return { sent: false };
  }
}

/** A pick in the DM: the same rules as on the server, then the card shows the answer and the new ticks. */
async function handleDmPick(interaction, action, [guildId, kind] = []) {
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
  const broadcast = kind === 'b' ? { broadcast: true, intro: require('./pingsdm').record(guild.id).job?.text ?? '' } : {};
  return interaction.editReply(dmPanel(guild, member, { ticked, note: pickedText(result), ...broadcast }));
}

/*
 * One notification role as a yes / no question by DM (the owner, 19 December: „wyślij każdemu z Discorda na pv embed z
 * wybraniem roli ping giveaway … Czy chcesz dostawać powiadomienia o giveawayach?”) – sent by src/features/pingsdm.js
 * (ask mode). Buttons pings:yes|no:<guildId>:<key>; the card shows the answer and a button to change it.
 */
const ASK = Object.freeze({
  pingAnnouncements: { question: 'Czy chcesz dostawać powiadomienia o ważnych ogłoszeniach?', detail: 'Pingniemy Cię przy ważnych nowościach, aktualizacjach i otwarciach.' },
  pingGiveaways: {
    question: 'Czy chcesz dostawać powiadomienia o giveawayach?',
    detail: profile.launcher ? 'Pingniemy Cię przy każdym nowym giveawayu – do wygrania są młotki, Hammer+ i rzeczy ze Sklepu.' : 'Pingniemy Cię przy każdym nowym giveawayu.',
  },
  pingUpdates: { question: 'Czy chcesz dostawać powiadomienia o nowych wersjach launchera?', detail: 'Pingniemy Cię, gdy wyjdzie nowa wersja.' },
  pingRestocks: { question: 'Czy chcesz dostawać powiadomienia o nowych produktach i dostawach?', detail: 'Pingniemy Cię przy nowych produktach i dostawach.' },
  pingPartners: { question: 'Czy chcesz dostawać ping o naszych partnerach i streamerach?', detail: 'Pingniemy Cię, gdy dołączy do nas nowy partner albo streamer – i czasem, gdy podbijemy jego post.' },
  pingShop: { question: 'Czy chcesz dostawać ping o ofertach dnia w Sklepie?', detail: 'Raz dziennie o 12:00 – Okazja dnia i oferty w Sklepie.' },
  pingEvents: { question: 'Czy chcesz dostawać ping o wydarzeniach?', detail: 'Pingniemy Cię, gdy zaczyna się misja za młotki (najwyżej raz dziennie), nowy sezon albo wydarzenie.' },
});

/** The notification role a question is about. → its SELF_ROLES entry or null */
const askable = (key) => SELF_ROLES.find((s) => s.key === key) ?? null;

/**
 * The question card: the role's name as the title, the question (or the owner's own text), what the ping is, then
 * „Tak, chcę” / „Nie, dzięki”. answered: 'yes' | 'no' → the answer and one button to change it instead.
 */
function askPanel(guild, key, { answered = null, intro = '', note = null } = {}) {
  const def = askable(key);
  if (!def) return null;
  const about = ASK[key] ?? { question: `Czy chcesz dostawać pingi: ${def.description}?`, detail: '' };
  const c = container(COLORS.brand);
  const question = String(intro ?? '').trim() || about.question;
  c.addTextDisplayComponents(text(`# ${e(guild, def.icon)} ${def.label}
**${question}**${about.detail ? `
${about.detail}` : ''}
-# Z serwera **${guild.name}**.`));
  const id = (answer) => `${DM_SCOPE}:${answer}:${guild.id}:${key}`;
  if (answered) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(
      text(note ?? (answered === 'yes' ? `🔔 Gotowe! Masz rolę **${def.label}** – będziesz dostawać pingi: **${def.description}**.` : `🔕 Okej, bez pingów **${def.label}**. Jeśli zmienisz zdanie, kliknij niżej.`)),
    );
    c.addActionRowComponents(row(answered === 'yes' ? btn(id('no'), 'Jednak nie chcę', '🔕', ButtonStyle.Secondary) : btn(id('yes'), 'Jednak chcę', ce(guild, def.icon), ButtonStyle.Success)));
  } else {
    c.addActionRowComponents(row(btn(id('yes'), 'Tak, chcę', ce(guild, def.icon), ButtonStyle.Success), btn(id('no'), 'Nie, dzięki', '🔕', ButtonStyle.Secondary)));
  }
  const rolesId = db.channelId(guild.id, 'roles');
  c.addTextDisplayComponents(text(`-# Zmienisz to w każdej chwili – tutaj${rolesId ? ' albo na kanale z rolami na serwerze' : ''}.`));
  if (rolesId) c.addActionRowComponents(row(linkBtn(channelUrl(guild.id, rolesId), 'Kanał z rolami', ce(guild, 'bell'))));
  return v2(c);
}

/** „Tak, chcę” / „Nie, dzięki” in the DM: that one role is given or taken away – the same rules as the list. */
async function handleDmAsk(interaction, action, [guildId, key] = []) {
  if (action !== 'yes' && action !== 'no') return null;
  const guild = interaction.client?.guilds?.cache?.get(guildId ?? '') ?? null;
  const def = askable(key);
  const tell = (color, msg) => {
    const answer = { embeds: [embed(color).setDescription(msg)], flags: MessageFlags.Ephemeral };
    return interaction.deferred || interaction.replied ? interaction.followUp(answer) : interaction.reply(answer);
  };
  if (!guild) return tell(COLORS.danger, '❌ Nie ma mnie już na tym serwerze, więc nie zmienię tam ról.');
  if (!def) return tell(COLORS.danger, '❌ Tej roli już nie ma. Daj znać zespołowi.');
  // Discord gets its answer first: the role changes can wait in a queue when many people click at once.
  await interaction.deferUpdate().catch(() => null);
  const userId = interaction.user.id;
  const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
  if (!member) return tell(COLORS.danger, `❌ Nie ma Cię już na serwerze **${guild.name}** – wróć, żeby dostawać pingi.`);
  const verified = require('./verification').memberRole(guild);
  if (verified && !member.roles.cache.has(verified.id)) return tell(COLORS.warning, `🛡️ Najpierw zweryfikuj się na serwerze **${guild.name}** – potem wybierzesz powiadomienia.`);
  const role = guild.roles.cache.get(db.roleId(guild.id, key) ?? '') ?? null;
  if (!role || !isSafeSelfRole(role)) return tell(COLORS.danger, `❌ Nie mogę nadać roli **${def.label}**. Daj znać zespołowi.`);
  const has = member.roles.cache.has(role.id);
  if (action === 'yes' && !has) await member.roles.add(role, 'Powiadomienia – odpowiedź na priv');
  if (action === 'no' && has) await member.roles.remove(role, 'Powiadomienia – odpowiedź na priv');
  const pings = require('./pingsdm');
  pings.markAsked(guild.id, key, userId);
  return interaction.editReply(askPanel(guild, key, { answered: action, intro: pings.askText(guild.id, key) }));
}

hooks.route(DM_SCOPE, { select: handleDmPick, button: handleDmAsk, dm: true });

/**
 * A notification role on a server built before it existed (🤝 Ping partnerski, 🛒 Ping sklep, 📅 Ping wydarzenia): made the moment the bot
 * starts (the layout has it, so /zbuduj makes it too). Only where the layout has it (the launcher's server). → the
 * role and whether it was new, or null.
 */
const PARTNER_PING = 'pingPartners';
const SHOP_PING = 'pingShop';
const EVENTS_PING = 'pingEvents';
const LATER_PINGS = Object.freeze({
  [PARTNER_PING]: { log: '🤝 Ping partnerski', reason: 'Rola do pingów o partnerach (zamiast @everyone)', made: 'pingi o partnerach idą już tylko do osób, które ją wybiorą' },
  [SHOP_PING]: { log: '🛒 Ping sklep', reason: 'Rola do pingu o ofertach dnia (zamiast @everyone)', made: 'ping o ofertach dnia idzie tylko do osób, które ją wybiorą' },
  [EVENTS_PING]: { log: '📅 Ping wydarzenia', reason: 'Rola do pingów o wydarzeniach (zamiast @everyone)', made: 'pingi o misjach, sezonie i wydarzeniach idą tylko do osób, które ją wybiorą' },
});
async function ensurePingRole(guild, key) {
  const about = LATER_PINGS[key];
  if (!guild || !about) return null;
  const def = require('../builder/layout').ROLES.find((r) => r.key === key);
  if (!def || !db.build(guild.id)) return null; // not built yet – /zbuduj makes it with the rest
  const id = db.roleId(guild.id, key);
  let role = id ? guild.roles.cache.get(id) ?? null : null;
  if (role) return { role, made: false };
  // With role icons the emoji is the icon and the name is without it (src/builder/executor.js roleOptions).
  const names = new Set([def.name, def.name.replace(/^\S+\s+/, '')]);
  role = guild.roles.cache.find((r) => names.has(r.name)) ?? null;
  if (!role) {
    const { createRole } = require('../builder/executor');
    const roleIcons = config.server?.rolesWithIcons !== false && (guild.features ?? []).includes('ROLE_ICONS');
    role = await createRole(guild, def, { roleIcons, reason: about.reason }).catch(
      (err) => (console.warn(`${about.log}: nie udało się utworzyć roli (bot potrzebuje uprawnienia Zarządzanie rolami):`, err.message), null),
    );
    if (!role) return null;
    console.log(`${about.log}: utworzono rolę – ${about.made}.`);
  }
  db.setBuild(guild.id, { ...db.build(guild.id), roles: { ...(db.build(guild.id).roles ?? {}), [key]: role.id } });
  return { role, made: true };
}

/**
 * Every notification role added after the server was built – and the #role card drawn again once (in place) when one
 * was new, so its button shows up. → { [key]: role | null }
 */
async function ensurePingRoles(guild) {
  const out = {};
  let made = false;
  for (const key of Object.keys(LATER_PINGS)) {
    const got = await ensurePingRole(guild, key).catch((err) => (console.warn(`${LATER_PINGS[key].log}:`, err.message), null));
    out[key] = got?.role ?? null;
    made ||= Boolean(got?.made);
  }
  if (made) await redrawRolesCard(guild).catch((err) => console.warn('Powiadomienia: nie udało się odświeżyć karty na #role:', err.message));
  return out;
}

/** 🤝 Ping partnerski alone (kept for its callers) → the role, or null. */
async function ensurePartnerPing(guild) {
  const got = await ensurePingRole(guild, PARTNER_PING);
  if (got?.made) await redrawRolesCard(guild).catch((err) => console.warn('🤝 Ping partnerski: nie udało się odświeżyć karty na #role:', err.message));
  return got?.role ?? null;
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

/*
 * A notification role the layout renamed (🎉 Giveawaye → 🎉 Ping giveaway, 19 December): renamed on a server built
 * before, at start – only while it still carries one of the layout's old names (`was`), so a name given by hand stays.
 * /zbuduj tylko:update does the same for every role (src/builder/update.js restyleRoles). → the keys renamed
 */
const RENAMED_PINGS = Object.freeze(['pingGiveaways']);
async function renameOldPings(guild) {
  const renamed = [];
  if (!guild || !db.build(guild.id)) return renamed;
  const { ROLES } = require('../builder/layout');
  const { roleOptions } = require('../builder/executor');
  const roleIcons = config.server?.rolesWithIcons !== false && (guild.features ?? []).includes('ROLE_ICONS');
  for (const key of RENAMED_PINGS) {
    const def = ROLES.find((r) => r.key === key);
    const role = guild.roles.cache.get(db.roleId(guild.id, key) ?? '') ?? null;
    if (!def?.was?.length || !role || role.managed || role.editable === false) continue;
    const name = roleOptions(def, { roleIcons }).name;
    const old = new Set(def.was.flatMap((n) => [n, n.replace(/^\S+\s+/, '')]));
    if (role.name === name || !old.has(role.name)) continue;
    const done = await role.edit({ name, reason: 'Nowa nazwa roli z powiadomieniami' }).then(
      () => true,
      (err) => (console.warn(`Powiadomienia: nie udało się zmienić nazwy roli „${role.name}” na „${name}”:`, err.message), false),
    );
    if (done) {
      console.log(`Powiadomienia: rola „${def.was[0]}” nazywa się teraz „${name}”.`);
      renamed.push(key);
    }
  }
  return renamed;
}

hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  setTimeout(async () => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      await renameOldPings(guild).catch((err) => console.warn('Powiadomienia:', err.message));
      await ensurePingRoles(guild).catch((err) => console.warn('Powiadomienia:', err.message));
    }
  }, 30_000).unref?.();
});

module.exports = {
  SELF_ROLES, PARTNER_PING, SHOP_PING, EVENTS_PING, DM_SCOPE, OWN_LIST, ASK, available, pingLine, rolesPanels, handleButton, pickerRow, handlePick, dmPanel, sendPickerDm, handleDmPick, askPanel, handleDmAsk,
  ensurePartnerPing, ensurePingRoles, renameOldPings,
};
