'use strict';

const { SlashCommandBuilder, InteractionContextType, ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const giveaways = require('../features/giveaways');
const rewardsLib = require('../features/giveawayrewards');
const invites = require('../features/invites');
const { COLORS } = require('../lib/theme');
const { embed, reply, replyError, parseDuration, ts, truncate, count } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');
const { isMod, isAdmin, isOwner } = require('../lib/permissions');
const { e, mlotki } = require('../lib/theme');

/** The prizes the bot hands out by itself, picked from the suggestions – three fields, each one prize. */
const REWARD_OPTIONS = ['reward', 'reward_2', 'reward_3'];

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
        // Any prize the bot hands out itself – młotki, Hammer+, a look of the Sklep, an item on a code – for each winner
        // (src/features/giveawayrewards.js; per place: the admin panel or Hammer AI).
        REWARD_OPTIONS.forEach((name, i) =>
          s.addStringOption((o) => o.setName(name).setDescription(i ? `Prize the bot hands out #${i + 1} (optional)` : 'Prize the bot hands out: młotki, Hammer+ or a launcher look (pick from the list)').setMaxLength(100).setAutocomplete(true)),
        );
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
    const focused = interaction.options.getFocused(true);
    if (sub === 'start' && REWARD_OPTIONS.includes(focused?.name)) {
      return interaction.respond(rewardsLib.suggest(focused.value, { hammers: isOwner(interaction.member) }));
    }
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
      // the prizes picked from the suggestions (or typed: „1000 młotków”, „Hammer+ 30 dni”, a key or an item's code)
      const picked = [];
      for (const value of REWARD_OPTIONS.map((name) => o.getString(name)).filter(Boolean)) {
        const r = rewardsLib.resolve(value);
        if (r.error) return replyError(interaction, `${r.error}${r.candidates.length ? `\nMoże chodzi o: ${r.candidates.slice(0, 6).join(', ')}` : ''}`);
        picked.push(r.part);
      }
      if ((hammers || picked.some((p) => p.type === 'hammers')) && !isOwner(interaction.member)) {
        return replyError(interaction, 'Młotki to waluta Sklepu – giveaway z młotkami może zacząć tylko właściciel serwera. Bez młotków zaczniesz go normalnie.');
      }
      // A look of the Sklep or an item on a code: like the admin panel's „Kody” – administrators and the owner.
      if (picked.some((p) => p.type === 'thing') && !isAdmin(interaction.member)) {
        return replyError(interaction, 'Rzeczy ze Sklepu i przedmioty na kod mogą dawać w giveawayu administratorzy i właściciel. Hammer+ dasz normalnie.');
      }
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
        rewards: picked.length ? { all: picked } : null,
      });
      // Without Manage Server new joins have no inviter – min_invites would only count the invites from before.
      const blind = gw.minInvites && !invites.isReadable(guild.id) ? '\n⚠️ Nie widzę zaproszeń tego serwera (potrzebuję uprawnienia **Zarządzanie serwerem**) – do czasu naprawy nowe zaproszenia nie są liczone.' : '';
      const coins = gw.rewards
        ? mlotki(guild, `\n🎁 Bot wyda sam – na konto Minecraft, które poda zwycięzca: ${rewardsLib.summary(gw.rewards, gw.winnersCount)}${rewardsLib.paysHammers(gw.rewards) ? ` (razem najwyżej ${giveaways.hammersText(rewardsLib.hammersTotal(gw.rewards, gw.winnersCount))})` : ''}.`)
        : giveaways.hammersOf(gw)
          ? `\n${e(guild, 'mlotek')} Każdy zwycięzca dostanie **${giveaways.hammersText(gw.hammers)}** – bot wpłaci je sam na konto Minecraft, które poda zwycięzca (razem najwyżej ${giveaways.hammersText(gw.hammers * gw.winnersCount)}).`
          : '';
      return reply(interaction, `Giveaway z nagrodą **${gw.prize}** wystartował na <#${gw.channelId}> – kończy się ${ts(gw.endsAt, 'R')}. [Przejdź](${message.url})${coins}${blind}`);
    }

    if (sub === 'end' || sub === 'reroll') {
      // (a giveaway that is not there, one that already ended, one that still runs – the same sentences as in the panel)
      const gw = giveaways.pick(guild.id, o.getString('giveaway'), { reroll: sub === 'reroll', hint: 'Wybierz jeden z listy podpowiedzi.' });
      // A reroll gives the młotki to one more person (who claimed keeps theirs) – the owner's call, like starting it.
      if (sub === 'reroll' && giveaways.paysHammers(gw) && !isOwner(interaction.member)) return replyError(interaction, 'W tym giveawayu nagrodą są młotki – ponowne losowanie może zrobić tylko właściciel serwera.');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const winners = await giveaways.end(guild, gw, { reroll: sub === 'reroll', count: sub === 'reroll' ? o.getInteger('winners') ?? 1 : null });
      return reply(interaction, winners.length ? `${winners.length > 1 ? 'Zwycięzcy' : 'Zwycięzca'}: ${winners.map((id) => `<@${id}>`).join(', ')}` : 'Brak ważnych zgłoszeń – nie udało się nikogo wylosować.');
    }

    const list = giveaways.all(guild.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    const lines = list.map((g) => `${g.ended ? '✅' : '🎉'} **${truncate(g.prize, 60)}** – ${count(g.entries.length, 'uczestnik', 'uczestników', 'uczestników')} · ${g.ended ? 'zakończony' : 'koniec'} ${ts(g.endsAt, 'R')} · <#${g.channelId}>`);
    return reply(interaction, { embeds: [embed(COLORS.brand).setTitle('🎉 Giveawaye').setDescription(lines.join('\n') || `Nie ma jeszcze giveawayów – zacznij od \`${slash('giveaway start')}\`.`)] });
  },
};
