'use strict';

/**
 * Młotki 🔨 from a giveaway – what the winner sees.
 *
 * The prize itself is handed out by src/features/ai/prizes.js: every check (a current winner, the giveaway ended, in
 * time, not claimed yet), the amount (the giveaway's own number) and the one claim record live there. This file has
 * what both routes share – the text the winner reads once the młotki are in, and the one line for the log – and the
 * short route:
 *
 *   „Odbierz młotki” under the winners' card (only when the whole prize is młotki – giveaways.js) → a window asking
 *   for the Minecraft nick (the one account linked on the website is filled in; the winner sends it or corrects it)
 *   → paid, answered privately.
 *
 * The other route is the 🎁 „Odbierz nagrodę” ticket (src/features/aiassistant.js). Both write the same claim record,
 * so a win is paid once whichever is used, and one after the other says „already claimed”.
 *
 * Who clicks is who Discord says clicked (interaction.user): the window takes a nick and nothing else.
 */

const { ModalBuilder, MessageFlags, ButtonStyle } = require('discord.js');
const config = require('../lib/config');
const hooks = require('../lib/hooks');
const giveaways = require('./giveaways');
const prizes = require('./ai/prizes');
const { e, ce, mlotki, COLORS } = require('../lib/theme');
const { UserError, embed, reply, sendLog, logEmbed, truncate } = require('../lib/utils');
const { btn, row } = require('../lib/v2');

const NICK = /^[A-Za-z0-9_]{1,16}$/;
const SPEND = 'Wydasz je w **Hammer Launcherze → Sklep** – zaloguj się tam tym kontem Minecraft.';

/** „+500 młotków – masz ich teraz 1 250”, on which account, and where they are spent. */
function wonText(guild, r) {
  const coin = e(guild, 'mlotek');
  const now = `masz ich teraz **${giveaways.numberPl(r.balance)}**`;
  if (r.again) {
    return `${coin} Młotki z tej wygranej (**${giveaways.hammersText(r.hammers)}**) są już na koncie Minecraft \`${r.nick}\` – drugi raz ich nie dodajemy. Na tym koncie ${now}.\n${SPEND}`;
  }
  return `${coin} **+${giveaways.hammersText(r.hammers)}** – ${now}.\nSą w portfelu konta Minecraft \`${r.nick}\`. ${SPEND}`;
}

/** One line for the log channel, whichever route paid. where: „ticket #0042” / „przycisk pod wynikami”. */
async function logWin(guild, userId, r, { where }) {
  const line =
    `<@${userId}> odebrał(a) wygraną z giveawayu **${truncate(r.gw.prize, 80)}** (\`${r.gw.id}\`): **${giveaways.numberPl(r.hammers)} 🔨** na konto Minecraft \`${r.nick}\`` +
    ` · w portfelu ${giveaways.numberPl(r.balance)} 🔨 · ${where}` +
    (r.again ? ' · wypłacone już wcześniej – teraz tylko zapisany odbiór' : '');
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  await sendLog(guild, { embeds: [logEmbed(COLORS.success, '🎉 Giveaway – młotki wypłacone', user).setDescription(mlotki(guild, line))] }).catch(() => null);
}

// ───────────── „Odbierz młotki” under the winners' card ─────────────

const REFUSED = {
  'not-found': 'Tego giveawayu już nie ma.',
  'not-ended': 'Ten giveaway jeszcze trwa – zwycięzców bot wylosuje, gdy skończy się czas.',
  'not-winner': 'Ten przycisk jest dla zwycięzców tego giveawayu – tym razem nie ma Cię wśród nich.',
  busy: 'Ta nagroda jest właśnie wypłacana – poczekaj chwilę.',
  rerolled: 'Po ponownym losowaniu ta nagroda przeszła na inną osobę, więc nie możesz już jej odebrać.',
};

/** Why this prize needs the ticket instead (nothing was paid, nothing written). */
const TICKET = {
  late: 'Minęło **48 godzin** na odbiór – o wydaniu nagrody decyduje teraz zespół.',
  'rerolled-unclear': 'Ten giveaway był losowany ponownie i bot nie jest pewien, kto jest teraz zwycięzcą – zespół to sprawdzi.',
  'no-shop': 'Portfele z młotkami są chwilowo niedostępne. Spróbuj za kilka minut – a jeśli to nie pomoże, napisz do zespołu.',
  more: 'Ta nagroda to nie tylko młotki – odbiera się ją w tickecie.',
};

function alreadyText(guild, claim) {
  if (claim.status !== 'granted') return 'Ta nagroda jest już zgłoszona zespołowi – wyda ją ręcznie.';
  if (!claim.hammers) return 'Ta nagroda została już odebrana.';
  return `${e(guild, 'mlotek')} Ta nagroda jest już odebrana – **${giveaways.hammersText(claim.hammers)}** trafiło na konto Minecraft \`${claim.nick}\`. ${SPEND}`;
}

/** The answer to whatever prizes.claim / precheck said – always private. */
async function answer(interaction, r) {
  const guild = interaction.guild;
  const say = (color, text, buttons = []) => reply(interaction, { embeds: [embed(color).setDescription(text)], components: buttons.length ? [row(...buttons)] : [] });
  if (r.result === 'granted') {
    await logWin(guild, interaction.user.id, r, { where: 'przycisk pod wynikami giveawayu' });
    return say(COLORS.success, `### 🎉 Nagroda odebrana\nGratulacje wygranej w giveawayu **${r.gw.prize}**!\n${wonText(guild, r)}`);
  }
  if (r.result === 'ticket') {
    const type = config.getType('reward');
    const open = type ? [btn(`ticket:open:${type.id}`, 'Odbierz nagrodę', ce(guild, 'gift'), ButtonStyle.Success)] : [];
    return say(COLORS.warning, `${TICKET[r.why] ?? TICKET.more}${type ? `\nOtwórz ticket **${type.emoji ?? '🎁'} ${type.label}** – tam dokończymy.` : ''}`, open);
  }
  if (r.result === 'already') return say(COLORS.muted, alreadyText(guild, r.claim));
  if (r.result === 'bad-nick') throw new UserError(`${r.error}\nKliknij **Odbierz młotki** jeszcze raz i popraw nick – nic nie zostało wypłacone.`);
  if (r.result === 'need-nick') throw new UserError('Potrzebny jest nick Minecraft – kliknij **Odbierz młotki** jeszcze raz.');
  throw new UserError(REFUSED[r.result] ?? 'Nie udało się odebrać nagrody.');
}

function nickForm(gw, userId) {
  const known = prizes.linkedNick(userId);
  const { labeledInput } = require('../tickets/tickets'); // here – tickets.js loads features itself
  return new ModalBuilder()
    .setCustomId(`gwc:nick:${gw.id}`)
    .setTitle('🎁 Odbierz młotki')
    .addLabelComponents(
      labeledInput(
        {
          id: 'nick',
          label: 'Twój nick w Minecraft (Java Edition)',
          description: known ? 'To konto połączono na stronie – zmień nick, jeśli młotki mają trafić na inne.' : 'Młotki trafią do portfela tego konta – sprawdź, czy nick jest dobry.',
          style: 'short',
          placeholder: 'Np. Notch',
          maxLength: 16,
        },
        { value: known ?? undefined },
      ),
    );
}

/** „Odbierz młotki”: the checks first (nobody but a winner gets as far as the window), then the nick. */
async function claimButton(interaction, gwId) {
  const userId = interaction.user.id;
  const check = prizes.precheck({ guildId: interaction.guild.id, userId, giveawayId: gwId });
  if (check.result !== 'ok') return answer(interaction, check);
  if (check.needsNick && check.hammers) return interaction.showModal(nickForm(check.gw, userId));
  // Late, an unclear reroll, the wallets away, not a młotki prize: prizes.claim says which – and pays nothing here.
  return answer(interaction, await prizes.claim({ guildId: interaction.guild.id, userId, giveawayId: gwId, nick: '', direct: true }));
}

async function nickSubmit(interaction, gwId) {
  const nick = String(interaction.fields.getTextInputValue('nick') ?? '').trim();
  if (!NICK.test(nick)) throw new UserError('Nick Minecraft ma najwyżej 16 znaków: litery, cyfry i podkreślenie (_).');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }); // asking Mojang can take a few seconds
  const r = await prizes.claim({ guildId: interaction.guild.id, userId: interaction.user.id, giveawayId: gwId, nick, botId: interaction.client?.user?.id ?? null, direct: true });
  return answer(interaction, r);
}

hooks.route('gwc', {
  async button(interaction, action, args = []) {
    if (action === 'claim') return claimButton(interaction, args[0]);
    return null;
  },
  async modal(interaction, action, args = []) {
    if (action === 'nick') return nickSubmit(interaction, args[0]);
    return null;
  },
});

module.exports = { wonText, logWin, claimButton, nickSubmit };
