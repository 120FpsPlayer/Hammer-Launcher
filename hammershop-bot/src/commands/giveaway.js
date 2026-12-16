'use strict';

const { SlashCommandBuilder, InteractionContextType, ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const giveaways = require('../features/giveaways');
const invites = require('../features/invites');
const { COLORS } = require('../lib/theme');
const { embed, reply, replyError, parseDuration, ts, truncate, count } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');
const { isMod, isOwner } = require('../lib/permissions');
const { e } = require('../lib/theme');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Run giveaways (moderators)')
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((s) => {
      s
        .setName('start')
        .setDescription('Start a giveaway')
        .addStringOption((o) => o.setName('prize').setDescription('What can people win?').setRequired(true).setMaxLength(120))
        .addStringOption((o) => o.setName('duration').setDescription('How long? e.g. 30m, 2h, 1d, 1w, 1d12h').setRequired(true).setMaxLength(20))
        .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners (default 1)').setMinValue(1).setMaxValue(20))
        .addStringOption((o) => o.setName('description').setDescription('Extra info shown on the giveaway').setMaxLength(600))
        .addChannelOption((o) => o.setName('channel').setDescription('Channel (default: #giveaways)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
        .addRoleOption((o) => o.setName('required_role').setDescription('Only members with this role can enter'));
      // Customers = completed shop orders: the Hammer Launcher server sells nothing on Discord, so nobody could enter.
      if (!require('../lib/profile').launcher) s.addBooleanOption((o) => o.setName('buyers_only').setDescription('Only customers (at least one completed order) can enter'));
      s
        .addIntegerOption((o) =>
          o.setName('min_invites').setDescription('Only members who invited at least this many members (still on the server)').setMinValue(1).setMaxValue(100),
        )
        .addBooleanOption((o) => o.setName('ping').setDescription('Ping the Giveaways role? (default: yes)'))
        // The AI assistant hands out a Hammer+ prize by itself when it knows how long it is (src/features/ai/prizes.js).
        .addIntegerOption((o) => o.setName('plus_days').setDescription('The prize is Hammer+? For how many days (0 = forever)').setMinValue(0).setMaxValue(3650));
      // Młotki – the currency of the launcher's „Sklep” – for EACH winner; the bot pays them itself (src/features/ai/prizes.js).
      // Money's worth, so only the owner can set them (checked in execute). Hammer Launcher's server only.
      if (require('../lib/profile').launcher) {
        s.addIntegerOption((o) => o.setName('hammers').setDescription('Młotki for EACH winner (owner only)').setMinValue(1).setMaxValue(giveaways.MAX_HAMMERS));
      }
      return s;
    })
    .addSubcommand((s) =>
      s
        .setName('end')
        .setDescription('End a giveaway now')
        .addStringOption((o) => o.setName('giveaway').setDescription('Giveaway').setRequired(true).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('reroll')
        .setDescription('Draw new winner(s) for an ended giveaway')
        .addStringOption((o) => o.setName('giveaway').setDescription('Giveaway').setRequired(true).setAutocomplete(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('How many new winners (default 1)').setMinValue(1).setMaxValue(20)),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Active and recent giveaways')),

  autocomplete(interaction) {
    const sub = interaction.options.getSubcommand();
    return giveaways.autocomplete(interaction, { active: sub === 'end' ? true : sub === 'reroll' ? false : null });
  },

  async execute(interaction) {
    if (!isMod(interaction.member)) return replyError(interaction, 'Giveawaye mogą prowadzić tylko moderatorzy i administratorzy.');
    const o = interaction.options;
    const sub = o.getSubcommand();
    const guild = interaction.guild;

    if (sub === 'start') {
      const durationMs = parseDuration(o.getString('duration'));
      if (!durationMs) return replyError(interaction, 'Nieprawidłowy czas. Przykłady: `30m`, `2h`, `1d`, `1w`, `1d12h`.');
      const hammers = o.getInteger('hammers');
      if (hammers && !isOwner(interaction.member)) return replyError(interaction, 'Młotki to waluta Sklepu – giveaway z młotkami może zacząć tylko właściciel serwera. Bez opcji `mlotki` zaczniesz go normalnie.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const { gw, message } = await giveaways.start(guild, interaction.member, {
        prize: o.getString('prize'),
        durationMs,
        winners: o.getInteger('winners') ?? 1,
        description: o.getString('description'),
        channel: o.getChannel('channel'),
        requiredRole: o.getRole('required_role'),
        buyersOnly: o.getBoolean('buyers_only') ?? false,
        minInvites: o.getInteger('min_invites'),
        ping: o.getBoolean('ping') ?? true,
        plusDays: o.getInteger('plus_days'),
        hammers,
      });
      // Without Manage Server new joins have no inviter – min_invites would only count the invites from before.
      const blind = gw.minInvites && !invites.isReadable(guild.id) ? '\n⚠️ Nie widzę zaproszeń tego serwera (potrzebuję uprawnienia **Zarządzanie serwerem**) – do czasu naprawy nowe zaproszenia nie są liczone.' : '';
      const coins = giveaways.hammersOf(gw)
        ? `\n${e(guild, 'mlotek')} Każdy zwycięzca dostanie **${giveaways.hammersText(gw.hammers)}** – bot wpłaci je sam na konto Minecraft, które poda zwycięzca (razem najwyżej ${giveaways.hammersText(gw.hammers * gw.winnersCount)}).`
        : '';
      return reply(interaction, `Giveaway z nagrodą **${gw.prize}** wystartował na <#${gw.channelId}> – kończy się ${ts(gw.endsAt, 'R')}. [Przejdź](${message.url})${coins}${blind}`);
    }

    if (sub === 'end' || sub === 'reroll') {
      const gw = giveaways.find(guild.id, o.getString('giveaway'));
      if (!gw) return replyError(interaction, 'Nie ma takiego giveawayu. Wybierz jeden z listy podpowiedzi.');
      if (sub === 'end' && gw.ended) return replyError(interaction, `Ten giveaway już się zakończył – użyj \`${slash('giveaway reroll')}\`, żeby wylosować nowego zwycięzcę.`);
      if (sub === 'reroll' && !gw.ended) return replyError(interaction, 'Ten giveaway wciąż trwa – najpierw go zakończ.');
      // A reroll gives the młotki to one more person (who claimed keeps theirs) – the owner's call, like starting it.
      if (sub === 'reroll' && giveaways.hammersOf(gw) && !isOwner(interaction.member)) return replyError(interaction, 'W tym giveawayu nagrodą są młotki – ponowne losowanie może zrobić tylko właściciel serwera.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const winners = await giveaways.end(guild, gw, { reroll: sub === 'reroll', count: sub === 'reroll' ? o.getInteger('winners') ?? 1 : null });
      return reply(interaction, winners.length ? `${winners.length > 1 ? 'Zwycięzcy' : 'Zwycięzca'}: ${winners.map((id) => `<@${id}>`).join(', ')}` : 'Brak ważnych zgłoszeń – nie udało się nikogo wylosować.');
    }

    const list = giveaways.all(guild.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    const lines = list.map((g) => `${g.ended ? '✅' : '🎉'} **${truncate(g.prize, 60)}** – ${count(g.entries.length, 'uczestnik', 'uczestników', 'uczestników')} · ${g.ended ? 'zakończony' : 'koniec'} ${ts(g.endsAt, 'R')} · <#${g.channelId}>`);
    return reply(interaction, { embeds: [embed(COLORS.brand).setTitle('🎉 Giveawaye').setDescription(lines.join('\n') || `Nie ma jeszcze giveawayów – zacznij od \`${slash('giveaway start')}\`.`)] });
  },
};
