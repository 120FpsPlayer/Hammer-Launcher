'use strict';

const { SlashCommandBuilder, InteractionContextType, ChannelType, MessageFlags, PermissionFlagsBits } = require('discord.js');
const giveaways = require('../features/giveaways');
const rewardsLib = require('../features/giveawayrewards');
const invites = require('../features/invites');
const { COLORS } = require('../lib/theme');
const { embed, reply, replyError, parseDuration, ts, truncate, count } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');
const { isLeader } = require('../lib/permissions');
const { e, mlotki } = require('../lib/theme');

/** The prizes the bot hands out by itself, picked from the suggestions – three fields, each one prize. */
const REWARD_OPTIONS = ['reward', 'reward_2', 'reward_3'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Run giveaways (CEO and Co-CEO)')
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
      // Money's worth – like every giveaway, only 👑 CEO and 🔱 Co-CEO (checked in execute). Hammer Launcher's server only.
      if (require('../lib/profile').launcher) {
        s.addIntegerOption((o) => o.setName('hammers').setDescription('Młotki for EACH winner (CEO and Co-CEO)').setMinValue(1).setMaxValue(giveaways.MAX_HAMMERS));
        // Any prize the bot hands out itself – młotki, Hammer+, a look of the Sklep, an item on a code – for each winner
        // (src/features/giveawayrewards.js; per place: the admin panel or Hammer AI).
        REWARD_OPTIONS.forEach((name, i) =>
          s.addStringOption((o) => o.setName(name).setDescription(i ? `Prize the bot hands out #${i + 1} (optional)` : 'Prize the bot hands out: młotki, Hammer+ or a launcher look (pick from the list)').setMaxLength(100).setAutocomplete(true)),
        );
        // „Nagroda jako kod”: each winner gets a one-use gift code to type in the launcher – no Minecraft nick (src/web/giftcodes.js).
        s.addBooleanOption((o) => o.setName('as_code').setDescription('Prize as a gift code typed in the launcher, no nick (default: yes)'));
        // „Tylko Minecraft premium”: only members whose Discord account is linked to a Minecraft account (src/web/profiles.js).
        s.addBooleanOption((o) => o.setName('premium_only').setDescription('Only members with a linked Minecraft premium account can enter (default: yes)'));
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
        .addIntegerOption((o) => o.setName('winners').setDescription('How many new winners (default 1)').setMinValue(1).setMaxValue(20))
        .addBooleanOption((o) => o.setName('premium').setDescription('Replace only the winners without a linked Minecraft premium account')),
    )
    .addSubcommand((s) => s.setName('list').setDescription('Active and recent giveaways')),

  autocomplete(interaction) {
    const sub = interaction.options.getSubcommand();
    const focused = interaction.options.getFocused(true);
    if (sub === 'start' && REWARD_OPTIONS.includes(focused?.name)) {
      return interaction.respond(rewardsLib.suggest(focused.value, { hammers: isLeader(interaction.member) }));
    }
    return giveaways.autocomplete(interaction, { active: sub === 'end' ? true : sub === 'reroll' ? false : null });
  },

  async execute(interaction) {
    // Only 👑 CEO and 🔱 Co-CEO run giveaways (the owner's rule, 16 December) – with any prize, młotki included.
    if (!isLeader(interaction.member)) return replyError(interaction, 'Giveawaye mogą prowadzić tylko 👑 CEO i 🔱 Co-CEO.');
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
        asCode: o.getBoolean('as_code') ?? true,
        // on by default wherever it can be checked (the launcher's server with its website on)
        premiumOnly: o.getBoolean('premium_only') ?? giveaways.premiumReady(),
      });
      // Without Manage Server new joins have no inviter – min_invites would only count the invites from before.
      const blind = gw.minInvites && !invites.isReadable(guild.id) ? '\n⚠️ Nie widzę zaproszeń tego serwera (potrzebuję uprawnienia **Zarządzanie serwerem**) – do czasu naprawy nowe zaproszenia nie są liczone.' : '';
      const coins = gw.rewards
        ? mlotki(guild, `\n🎁 Bot wyda sam – ${gw.asCode ? 'jako kod-prezent do wpisania w launcherze (Skórka → „Mam kod”)' : 'na konto Minecraft, które poda zwycięzca'}: ${rewardsLib.summary(gw.rewards, gw.winnersCount)}${rewardsLib.paysHammers(gw.rewards) ? ` (razem najwyżej ${giveaways.hammersText(rewardsLib.hammersTotal(gw.rewards, gw.winnersCount))})` : ''}.`)
        : giveaways.hammersOf(gw)
          ? `\n${e(guild, 'mlotek')} Każdy zwycięzca dostanie **${giveaways.hammersText(gw.hammers)}** – bot wpłaci je sam na konto Minecraft, które poda zwycięzca (razem najwyżej ${giveaways.hammersText(gw.hammers * gw.winnersCount)}).`
          : '';
      return reply(interaction, `Giveaway z nagrodą **${gw.prize}** wystartował na <#${gw.channelId}> – kończy się ${ts(gw.endsAt, 'R')}. [Przejdź](${message.url})${coins}${blind}`);
    }

    if (sub === 'end' || sub === 'reroll') {
      // (a giveaway that is not there, one that already ended, one that still runs – the same sentences as in the panel)
      const gw = giveaways.pick(guild.id, o.getString('giveaway'), { reroll: sub === 'reroll', hint: 'Wybierz jeden z listy podpowiedzi.' });
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      if (sub === 'reroll' && o.getBoolean('premium')) {
        // only the winners without a linked Minecraft account are replaced – one new winner for each
        const { winners: fresh, replaced } = await giveaways.rerollPremium(guild, gw);
        return reply(interaction, `Wymienieni (bez Minecraft premium): ${replaced.map((id) => `<@${id}>`).join(', ')}\n${fresh.length ? `Nowi zwycięzcy: ${fresh.map((id) => `<@${id}>`).join(', ')}` : 'Nikogo z połączonym kontem Minecraft nie udało się wylosować.'}`);
      }
      const winners = await giveaways.end(guild, gw, { reroll: sub === 'reroll', count: sub === 'reroll' ? o.getInteger('winners') ?? 1 : null });
      return reply(interaction, winners.length ? `${winners.length > 1 ? 'Zwycięzcy' : 'Zwycięzca'}: ${winners.map((id) => `<@${id}>`).join(', ')}` : 'Brak ważnych zgłoszeń – nie udało się nikogo wylosować.');
    }

    const list = giveaways.all(guild.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 15);
    const lines = list.map((g) => `${g.ended ? '✅' : '🎉'} **${truncate(g.prize, 60)}** – ${count(g.entries.length, 'uczestnik', 'uczestników', 'uczestników')} · ${g.ended ? 'zakończony' : 'koniec'} ${ts(g.endsAt, 'R')} · <#${g.channelId}>`);
    return reply(interaction, { embeds: [embed(COLORS.brand).setTitle('🎉 Giveawaye').setDescription(lines.join('\n') || `Nie ma jeszcze giveawayów – zacznij od \`${slash('giveaway start')}\`.`)] });
  },
};
