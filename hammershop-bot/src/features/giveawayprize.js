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
 *   A giveaway with picked prizes (src/features/giveawayrewards.js) has the same button – „Odbierz nagrodę”, or still
 *   „Odbierz młotki” when every prize is młotki – and everything for the winner's place is handed out the same way:
 *   młotki, looks for good, Hammer+ (its code on screen and by DM; the launcher signed in with the account fetches it
 *   by itself). The custom id stays gwc:claim:<id>, so the cards posted before keep working.
 *
 *   „Nagroda jako kod” (gw.asCode): the same button gives no window – the winner gets a one-use gift code at once,
 *   on screen and by DM (giftText / giftByDm), and types it in Hammer Launcher → Szafa → „Mam kod”. Clicked again,
 *   it shows the same code.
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
const hammerplus = require('./hammerplus');
const rewardsLib = require('./giveawayrewards');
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
    return `${coin} Młotki z tej wygranej (**${giveaways.hammersText(r.hammers)}**) są już na koncie Minecraft \`${r.nick}\` – drugi raz ich nie dodajemy. Na tym koncie ${now}.\n${SPEND}${r.plusSkipped ? `\n${PLUS_SKIPPED}` : ''}`;
  }
  return `${coin} **+${giveaways.hammersText(r.hammers)}** – ${now}.\nSą w portfelu konta Minecraft \`${r.nick}\`. ${SPEND}${r.plusSkipped ? `\n${PLUS_SKIPPED}` : ''}`;
}

const HOW_TO_CODE = 'Hammer Launcher pobierze go sam, gdy zalogujesz się tym kontem Minecraft – albo wpisz go: **Sklep → „Hammer+ i młotki” → „Mam kod”** → wklej → **Użyj kodu**.';

/**
 * What a winner of picked prizes got, part by part (both routes): młotki and the balance, each look, Hammer+ – with its
 * code unless `code: false` (the ticket posts the code in its own notice) – and what the team still hands out.
 */
function rewardsText(guild, r, { code = true } = {}) {
  const coin = e(guild, 'mlotek');
  const lines = r.parts.map((p) => {
    if (p.status === 'team') return `⚠️ **${p.name}** – tę część wyda zespół${p.reason ? ` (${truncate(p.reason.replace(/\s*–?\s*zespół wyda nagrodę ręcznie\.?/i, ''), 120)})` : ''}.`;
    if (p.type === 'hammers') {
      return p.again
        ? `${coin} **${giveaways.hammersText(p.amount)}** z tej wygranej są już na koncie – drugi raz ich nie dodajemy (masz ich teraz **${giveaways.numberPl(p.balance)}**).`
        : `${coin} **+${giveaways.hammersText(p.amount)}** – masz ich teraz **${giveaways.numberPl(p.balance)}**. ${SPEND}`;
    }
    if (p.type === 'plus' && p.status === 'had') return `✅ **${p.name}** – to konto Minecraft ma już Hammer+ na zawsze, więc nic nie dodajemy.`;
    if (p.type === 'plus') {
      const head = `💎 **${p.name}** – kod jest przypisany do tego konta, ważny ${hammerplus.validity(r.record.exp)}.`;
      return code ? `${head}\n\`\`\`\n${r.code}\n\`\`\`\n${HOW_TO_CODE}` : `${head} ${HOW_TO_CODE}`;
    }
    if (p.status === 'had') return `✅ **${p.name}** – to już masz na tym koncie na zawsze, więc nic nie dublujemy.`;
    return `🎁 **${p.name}**${p.n ? ` (sztuka #${p.n})` : ''} – jest Twoja na zawsze, także bez Hammer+. Znajdziesz ją w Hammer Launcherze i w grze.`;
  });
  if (r.plusSkipped) lines.push(PLUS_SKIPPED);
  return `${lines.join('\n')}\n-# Wszystko trafiło na konto Minecraft \`${r.nick}\`.`;
}

/** The Hammer+ code of a prize by DM (the button's answer is gone when the window closes) and the 💎 role. → DM delivered */
async function codeByDm(guild, userId, r) {
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  const dm = Boolean(
    await user
      ?.send?.({ embeds: [embed(COLORS.success).setDescription(`## 🎁 Hammer+ z giveawayu na ${guild.name}\nGratulacje! Nagroda z giveawayu **${r.gw.prize}** – Twój kod:\n\`\`\`\n${r.code}\n\`\`\`\n${HOW_TO_CODE}\n-# Kod działa tylko na koncie Minecraft \`${r.record.nick}\` · ważny ${hammerplus.validity(r.record.exp)}`)] })
      ?.then?.(() => true, () => false),
  );
  if (r.gw.claims?.[userId]) {
    r.gw.claims[userId].dm = dm;
    require('../lib/db').save();
  }
  await require('./plusrole').sync(guild, userId).catch(() => null);
  return dm;
}

const HOW_TO_GIFT = 'Wpisz go w Hammer Launcherze: **Szafa → „Mam kod”** → wklej → wszystko trafi na konto Minecraft, na którym jesteś tam zalogowany(-a). Kod działa raz, na jednym koncie.';

/** What a winner of „Nagroda jako kod” reads: the code, what is in it and how to use it. */
function giftText(guild, r, { dm = null } = {}) {
  const parts = r.gift.parts.map(rewardsLib.partWords).join(', ');
  const copy = dm === null ? '' : dm ? '\n-# Kod wysłaliśmy Ci też w wiadomości prywatnej.' : '\n-# ⚠️ Wiadomość prywatna z kodem nie doszła (zamknięte DM) – skopiuj kod stąd.';
  return mlotki(guild, `🎁 Twój **kod-prezent**:\n\`\`\`\n${r.gift.code}\n\`\`\`\n**Co w nim jest:** ${parts}.${r.plusSkipped ? `\n${PLUS_SKIPPED}` : ''}\n${HOW_TO_GIFT}${r.gift.typeBy ? `\n⏳ W kodzie jest **edycja limitowana** – wpisz go najpóźniej <t:${Math.floor(r.gift.typeBy / 1000)}:f>, potem kod już jej nie da.` : ''}${copy}`);
}

/** The gift code by DM (the button's answer is gone when the window closes). → DM delivered */
async function giftByDm(guild, userId, r) {
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  const dm = Boolean(
    await user
      ?.send?.({ embeds: [embed(COLORS.success).setDescription(truncate(`## 🎁 Nagroda z giveawayu na ${guild.name}\nGratulacje wygranej w giveawayu **${r.gw.prize}**!\n${giftText(guild, r)}`, 4000))] })
      ?.then?.(() => true, () => false),
  );
  if (r.gw.claims?.[userId]) {
    r.gw.claims[userId].dm = dm;
    require('../lib/db').save();
  }
  return dm;
}

/** One line for the log channel, whichever route paid. where: „ticket #0042” / „przycisk pod wynikami”. */
async function logWin(guild, userId, r, { where }) {
  if (r.gift) return logGift(guild, userId, r, { where });
  if (r.parts) return logRewards(guild, userId, r, { where });
  const line =
    `<@${userId}> odebrał(a) wygraną z giveawayu **${truncate(r.gw.prize, 80)}** (\`${r.gw.id}\`): **${giveaways.numberPl(r.hammers)} 🔨** na konto Minecraft \`${r.nick}\`` +
    ` · w portfelu ${giveaways.numberPl(r.balance)} 🔨 · ${where}` +
    (r.again ? ' · wypłacone już wcześniej – teraz tylko zapisany odbiór' : '');
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  await sendLog(guild, { embeds: [logEmbed(COLORS.success, '🎉 Giveaway – młotki wypłacone', user).setDescription(mlotki(guild, line))] }).catch(() => null);
}

/** The log line of „Nagroda jako kod”: what the code carries and where it was given – never the code itself. */
async function logGift(guild, userId, r, { where }) {
  const line =
    `<@${userId}> odebrał(a) wygraną z giveawayu **${truncate(r.gw.prize, 80)}** (\`${r.gw.id}\`${r.gw.rewards?.places?.length ? `, ${r.place}. miejsce` : ''}) jako **kod-prezent**: ` +
    `${r.gift.parts.map(rewardsLib.partWords).join(', ')} · ${where}\n-# Nagroda trafi na konto Minecraft, na którym zwycięzca wpisze kod w launcherze.`;
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  await sendLog(guild, { embeds: [logEmbed(COLORS.success, '🎉 Giveaway – kod-prezent wydany', user).setDescription(mlotki(guild, truncate(line, 4000)))] }).catch(() => null);
}

/** The log line of picked prizes: every part, the account, the route – and what the team must still hand out. */
async function logRewards(guild, userId, r, { where }) {
  const got = r.parts
    .filter((p) => p.status !== 'team')
    .map((p) => (p.type === 'hammers' ? `${giveaways.numberPl(p.amount)} 🔨${p.again ? ' (wypłacone już wcześniej)' : ''}` : p.status === 'had' ? `${p.name} (już miał(a) – nic nie dodano)` : p.type === 'plus' ? `${p.name} (kod \`${r.record?.id ?? '?'}\`)` : `${p.name}${p.n ? ` #${p.n}` : ''}`));
  const team = r.parts.filter((p) => p.status === 'team');
  const line =
    `<@${userId}> odebrał(a) wygraną z giveawayu **${truncate(r.gw.prize, 80)}** (\`${r.gw.id}\`${r.gw.rewards?.places?.length ? `, ${r.place}. miejsce` : ''}) na konto Minecraft \`${r.nick}\`: ${got.join(', ') || 'nic'} · ${where}` +
    (team.length ? `\n⚠️ **Do wydania ręcznie:** ${team.map((p) => `${p.name}${p.reason ? ` – ${truncate(p.reason.replace(/\.$/, ''), 100)}` : ''}`).join('; ')}` : '');
  const user = await guild.client?.users?.fetch?.(userId).catch(() => null);
  await sendLog(guild, { embeds: [logEmbed(team.length ? COLORS.warning : COLORS.success, '🎉 Giveaway – nagroda wydana', user).setDescription(mlotki(guild, truncate(line, 4000)))] }).catch(() => null);
}

// ───────────── „Odbierz młotki” under the winners' card ─────────────

const REFUSED = {
  'not-found': 'Tego giveawayu już nie ma.',
  'not-ended': 'Ten giveaway jeszcze trwa – zwycięzców bot wylosuje, gdy skończy się czas.',
  'not-winner': 'Ten przycisk jest dla zwycięzców tego giveawayu – tym razem nie ma Cię wśród nich.',
  busy: 'Ta nagroda jest właśnie wypłacana – poczekaj chwilę.',
  rerolled: 'Po ponownym losowaniu ta nagroda przeszła na inną osobę, więc nie możesz już jej odebrać.',
  forever: '💎 Masz już **Hammer+ na zawsze**, a nagrodą za Twoje miejsce w tym giveawayu był tylko Hammer+ – nic by Ci nie dał, więc nie ma czego odebrać. Jeśli coś się nie zgadza, napisz do zespołu.',
};
/** Under a won prize when its Hammer+ was left out (src/features/giveaways.js foreverOf). */
const PLUS_SKIPPED = '💎 Hammer+ z tej nagrody pomijamy – masz go już **na zawsze**, więc nic by Ci nie dał. Resztę nagrody masz w całości.';

/** Why this prize needs the ticket instead (nothing was paid, nothing written). */
const TICKET = {
  late: 'Minęło **48 godzin** na odbiór – o wydaniu nagrody decyduje teraz zespół.',
  'rerolled-unclear': 'Ten giveaway był losowany ponownie i bot nie jest pewien, kto jest teraz zwycięzcą – zespół to sprawdzi.',
  'no-shop': 'Portfele z młotkami są chwilowo niedostępne. Spróbuj za kilka minut – a jeśli to nie pomoże, napisz do zespołu.',
  more: 'Ta nagroda to nie tylko młotki – odbiera się ją w tickecie.',
  gift: 'Nie udało się zrobić kodu-prezentu z tą nagrodą (np. skończyły się sztuki przedmiotu) – zespół ją sprawdzi i wyda.',
  other: 'Tej nagrody bot nie wydaje sam – odbiera się ją w tickecie, a wyda ją zespół.',
};

function alreadyText(guild, claim) {
  if (claim.status !== 'granted') return 'Ta nagroda jest już zgłoszona zespołowi – wyda ją ręcznie.';
  if (claim.giftId) return giftAgain(claim);
  if (claim.parts) return mlotki(guild, `🎁 Ta nagroda jest już odebrana – na konto Minecraft \`${claim.nick}\` trafiło: ${prizes.partsText(claim)}.${claim.codeId ? ' Kod Hammer+ dostałeś/aś wtedy na ekranie i w wiadomości prywatnej – launcher pobiera go też sam.' : ''}`);
  if (!claim.hammers) return 'Ta nagroda została już odebrana.';
  return `${e(guild, 'mlotek')} Ta nagroda jest już odebrana – **${giveaways.hammersText(claim.hammers)}** trafiło na konto Minecraft \`${claim.nick}\`. ${SPEND}`;
}

/**
 * A gift-code win asked about again – only its winner gets this far (precheck reads their own claim): the same code,
 * and whether it was entered already.
 */
function giftAgain(claim) {
  const used = require('../web/giftcodes').usedBy(claim.giftId, { code: true });
  if (!used) return 'Ta nagroda została już odebrana jako kod-prezent.';
  if (used.used) return `🎁 Ta nagroda jest już odebrana – kod-prezent \`${used.code}\` został wpisany na koncie Minecraft \`${used.nick}\`.`;
  return `🎁 Ta nagroda jest już odebrana – Twój kod-prezent:\n\`\`\`\n${used.code}\n\`\`\`\n${HOW_TO_GIFT}`;
}

/** The answer to whatever prizes.claim / precheck said – always private. */
async function answer(interaction, r) {
  const guild = interaction.guild;
  const say = (color, text, buttons = []) => reply(interaction, { embeds: [embed(color).setDescription(text)], components: buttons.length ? [row(...buttons)] : [] });
  if (r.result === 'granted' && r.gift) {
    await logWin(guild, interaction.user.id, r, { where: 'przycisk pod wynikami giveawayu' });
    const dm = await giftByDm(guild, interaction.user.id, r);
    return say(COLORS.success, truncate(`### 🎉 Nagroda odebrana\nGratulacje wygranej w giveawayu **${r.gw.prize}**!\n${giftText(guild, r, { dm })}`, 4000));
  }
  if (r.result === 'granted' && r.parts) {
    await logWin(guild, interaction.user.id, r, { where: 'przycisk pod wynikami giveawayu' });
    const dm = r.code ? await codeByDm(guild, interaction.user.id, r) : null;
    const copy = r.code ? (dm ? '\n-# Kod Hammer+ wysłaliśmy Ci też w wiadomości prywatnej.' : '\n-# ⚠️ Wiadomość prywatna z kodem nie doszła (zamknięte DM) – skopiuj kod stąd.') : '';
    const team = r.team.length ? '\nZespół widzi, co zostało do wydania, i odezwie się – możesz też otworzyć ticket „Odbierz nagrodę”.' : '';
    return say(r.team.length ? COLORS.warning : COLORS.success, truncate(`### 🎉 Nagroda odebrana\nGratulacje wygranej w giveawayu **${r.gw.prize}**!\n${rewardsText(guild, r)}${copy}${team}`, 4000));
  }
  if (r.result === 'granted') {
    await logWin(guild, interaction.user.id, r, { where: 'przycisk pod wynikami giveawayu' });
    return say(COLORS.success, `### 🎉 Nagroda odebrana\nGratulacje wygranej w giveawayu **${r.gw.prize}**!\n${wonText(guild, r)}`);
  }
  if (r.result === 'ticket') {
    const type = config.getType('reward');
    const open = type ? [btn(`ticket:open:${type.id}`, 'Odbierz nagrodę', ce(guild, 'gift'), ButtonStyle.Success)] : [];
    return say(COLORS.warning, `${TICKET[r.why] ?? TICKET.more}${type ? `\nOtwórz ticket **${type.emoji ?? '🎁'} ${type.label}** – tam dokończymy.` : ''}`, open);
  }
  if (r.result === 'no-premium') {
    // a premium-only giveaway: the steps to link the Minecraft account, then the same button again
    const lib = require('./giveaways');
    if (r.away) return say(COLORS.warning, '⏳ Ten giveaway jest tylko dla graczy z **Minecraft premium**, a strona, która to sprawdza, ma teraz przerwę. Spróbuj za chwilę – nagroda na Ciebie czeka.');
    const site = lib.siteUrl();
    const { linkBtn } = require('../lib/v2');
    return say(
      COLORS.warning,
      `### 🎮 Ta nagroda jest tylko dla graczy z Minecraft premium\nTwoje konto Discord nie ma jeszcze połączonego konta Minecraft, więc bot nie może wydać nagrody z giveawayu **${r.gw.prize}**.\n\n${lib.PREMIUM_STEPS.replace('kliknij **Dołącz** jeszcze raz', `kliknij **${buttonName(r.gw)}** jeszcze raz`)}\n-# Masz na to czas do końca terminu odbioru. Bez Minecrafta premium tej nagrody nie da się odebrać.`,
      site ? [linkBtn(`${site}/`, 'Pobierz launcher', '⬇️'), linkBtn(`${site}/profil`, 'Mój profil', '🔗')] : [],
    );
  }
  if (r.result === 'already') return say(COLORS.muted, alreadyText(guild, r.claim));
  const button = buttonName(r.gw);
  if (r.result === 'bad-nick') throw new UserError(`${r.error}\nKliknij **${button}** jeszcze raz i popraw nick – nic nie zostało ${r.gw?.rewards ? 'wydane' : 'wypłacone'}.`);
  if (r.result === 'need-nick') throw new UserError(`Potrzebny jest nick Minecraft – kliknij **${button}** jeszcze raz.`);
  throw new UserError(REFUSED[r.result] ?? 'Nie udało się odebrać nagrody.');
}

/** The button's name on the winners' card: „Odbierz młotki” while every prize is młotki, else „Odbierz nagrodę”. */
const buttonName = (gw) => (gw?.asCode || (gw?.rewards && !rewardsLib.onlyHammers(gw.rewards)) ? 'Odbierz nagrodę' : 'Odbierz młotki');

function nickForm(gw, userId) {
  const known = prizes.linkedNick(userId);
  const { labeledInput } = require('../tickets/tickets'); // here – tickets.js loads features itself
  const coins = buttonName(gw) === 'Odbierz młotki';
  return new ModalBuilder()
    .setCustomId(`gwc:nick:${gw.id}`)
    .setTitle(`🎁 ${buttonName(gw)}`)
    .addLabelComponents(
      labeledInput(
        {
          id: 'nick',
          label: 'Twój nick w Minecraft (Java Edition)',
          description: coins
            ? known ? 'To konto połączono na stronie – zmień nick, jeśli młotki mają trafić na inne.' : 'Młotki trafią do portfela tego konta – sprawdź, czy nick jest dobry.'
            : known ? 'To konto połączono na stronie – zmień nick, jeśli nagroda ma trafić na inne.' : 'Cała nagroda trafi na to konto – sprawdź, czy nick jest dobry.',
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
  if (check.needsNick && (check.hammers || check.rewards?.length)) return interaction.showModal(nickForm(check.gw, userId));
  if (check.asCode) {
    // „Nagroda jako kod”: no window – the code at once (the DM can take a moment, so the answer waits)
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    return answer(interaction, await prizes.claim({ guildId: interaction.guild.id, userId, giveawayId: gwId, nick: '', botId: interaction.client?.user?.id ?? null, direct: true }));
  }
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

module.exports = { wonText, rewardsText, giftText, giftByDm, giftAgain, logWin, codeByDm, buttonName, claimButton, nickSubmit, HOW_TO_CODE, HOW_TO_GIFT };
