'use strict';

/**
 * „Zaproś znajomego” – the bot's side of the referral programme (the website's side is src/web/referrals.js):
 * a friend who downloads Hammer Launcher from your link and signs in in it → you get 1 day of Hammer+ for free, for
 * every such friend – or 20 młotki when you already have Hammer+ forever (a day would add nothing to it).
 *
 * Extra time on a Minecraft account reaches the launcher the way a second purchase does (src/features/website.js
 * deliverPlus): the launcher checks codes offline and each code is signed with its end date, so a NEW code is issued for
 * that account – ending exactly the reward later than the old one – and sent by DM; the launcher picks it up by itself
 * (GET /api/launcher/plus, see src/web/launcher.js) or the player pastes it in Sklep → „Hammer+ i młotki” → „Mam kod” and the launcher
 * keeps the longer code. The website shows the same code again (signed anew from what was issued).
 *
 *   - you have Hammer+ running on an account tied to your Discord (a purchase on the website, or /hammerplus grant with
 *     "user"): the day goes onto that account right away – new code by DM, the 💎 Hammer+ role kept in sync
 *   - you have Hammer+ forever on an account tied to your Discord: 20 młotki go onto that account instead (the wallet of
 *     src/web/shop.js, once per friend – shop.prize under referral:<you>:<friend>), with a DM; it wins over a running
 *     Hammer+ with an end on another account, as the owner asked („jak masz Hammer+ na zawsze – +10 młotków”, raised to 20 on 17 December: „20 młotków a nie 10”)
 *   - you don't: the days wait as a balance; you claim them on the website by typing your Minecraft nick (checked at
 *     Mojang, like a purchase) – the code shows on the page and comes by DM; an account with Hammer+ forever named there
 *     gets młotki for the days instead (10 a day)
 */

const webStore = require('../web/store');
const { COLORS, e, ce, mlotki } = require('../lib/theme');
const { container, header, text, divider, linkBtn, row, v2 } = require('../lib/v2');
const { logEmbed, sendLog } = require('../lib/utils');
const { REWARD_DAYS, REWARD_HAMMERS } = require('../web/referrals');

const hp = () => require('./hammerplus');
const siteGuild = () => require('./website').guildOf();
/** The website's „Zaproś znajomego” page – where the link, the numbers and the claim are. */
const cardUrl = () => require('./launcherinfo').page('polecaj');
const plural = (n) => (n === 1 ? 'dzień' : 'dni');
const days = (n) => `${n} ${plural(n)}`;
const RULE = `Zaproś znajomego: +${days(REWARD_DAYS)} Hammer+ za każdego znajomego, który pobierze launcher z Twojego linku i się w nim zaloguje – a z Hammer+ na zawsze +${REWARD_HAMMERS} młotków 🔨.`;

/**
 * The account a reward goes onto: the Minecraft account of this Discord user whose Hammer+ is running and has an end
 * (the most recently issued first) → { mc, nick, until } | null.
 */
function accountOf(guildId, discordId, now = Date.now()) {
  const mine = hp().codes(guildId).filter((c) => c.discordId === String(discordId)).sort((a, b) => b.at - a.at);
  for (const c of mine) {
    const until = hp().runningUntil(guildId, c.mc, now);
    if (until) return { mc: c.mc, nick: c.nick, until };
  }
  return null;
}

/**
 * The account with Hammer+ forever of this Discord user (the most recently issued first) → { mc, nick } | null – its
 * referral rewards are młotki, not days.
 */
function foreverOf(guildId, discordId, now = Date.now()) {
  const mine = hp().codes(guildId).filter((c) => c.discordId === String(discordId)).sort((a, b) => b.at - a.at);
  for (const c of mine) if (hp().runningUntil(guildId, c.mc, now) === 0) return { mc: c.mc, nick: c.nick };
  return null;
}

/** For the website's card: does this Discord user have Hammer+ forever (its rewards are młotki)? */
function hasForever(discordId, now = Date.now()) {
  const guild = siteGuild();
  return Boolean(guild && foreverOf(guild.id, discordId, now));
}

/**
 * `add` days of Hammer+ on the account, after the time it still has – a new code, written down like any other.
 * friend: whose launcher sign-in earned it (null for claimed days). → { code, record, days (in the code), replaces (the
 * account had Hammer+) }
 *
 * The new code ends exactly `add` days after the old one. Codes are signed with whole days from when they are issued,
 * so when the old one ends in the middle of a day, the new one counts from a moment earlier today (never later than
 * now): rounding the time left up would give away up to a day with every reward – with 1-day rewards almost double.
 */
function grantOnto(guild, { mc, nick }, add, discordId, now, friend = null) {
  const until = hp().runningUntil(guild.id, mc, now);
  const nowS = Math.floor(now / 1000);
  const end = Math.max(until || 0, nowS) + add * 86_400;
  const total = Math.min(hp().MAX_DAYS, Math.ceil((end - nowS) / 86_400));
  const from = Math.min(now, (end - total * 86_400) * 1000);
  const { code, record } = hp().grantKnown(guild.id, { mc, nick, days: total, now: from, source: 'referral', discordId });
  webStore.addReferralReward(discordId, { id: record.id, mc, nick: record.nick, days: total, at: from, friend: friend ? String(friend) : null });
  return { code, record, days: total, replaces: Boolean(until) };
}

/** The DM with a code from the programme – a reward that went straight onto the account, or claimed days. */
function codeDm(guild, { title, lead, code, record, replaces }) {
  const c = container(COLORS.success);
  header(c, `## ${title}\n${lead}`, guild?.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`\`\`\`\n${code}\n\`\`\``));
  c.addTextDisplayComponents(
    text(
      `**Konto Minecraft:** \`${record.nick}\` · **Ważny:** ${hp().validity(record.exp)}\n` +
        `**Jak go użyć:** Hammer Launcher → **Sklep → „Hammer+ i młotki” → „Mam kod”** → wklej kod → **Użyj kodu**. ${replaces ? 'Zastąpi poprzedni kod na tym koncie – a jeśli masz już kod w launcherze, launcher sam pobierze nowy w ciągu kilku godzin.' : 'Działa tylko na tym koncie Minecraft.'}\n` +
        mlotki(guild, `-# ${RULE}`),
    ),
  );
  if (cardUrl()) c.addActionRowComponents(row(linkBtn(cardUrl(), 'Twój link polecający', ce(guild, 'gift'))));
  return v2(c);
}

const REWARD_TITLE = `🎁 Twój znajomy zalogował się w Hammer Launcherze – dostajesz +${days(REWARD_DAYS)} Hammer+!`;
const HAMMERS_TITLE = `🎁 Twój znajomy zalogował się w Hammer Launcherze – dostajesz +${REWARD_HAMMERS} młotków 🔨!`;
const hammerWord = (n) => (n === 1 ? 'młotek' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'młotki' : 'młotków');

/** The DM about młotki from the programme – for a friend (Hammer+ forever) or for days claimed onto such an account. */
function hammersDm(guild, { title, lead, nick, balance }) {
  const c = container(COLORS.success);
  header(c, mlotki(guild, `## ${title}\n${lead}`), guild?.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      mlotki(
        guild,
        `**Konto Minecraft:** \`${nick}\` · **Masz teraz:** ${balance} 🔨\n` +
          `Młotki wydasz w Hammer Launcherze → **Sklep** – na peleryny, dodatki, emotki i skórki przedmiotów na zawsze.\n` +
          `-# ${RULE}`,
      ),
    ),
  );
  if (cardUrl()) c.addActionRowComponents(row(linkBtn(cardUrl(), 'Twój link polecający', ce(guild, 'gift'))));
  return v2(c);
}

/** The DM when the days wait to be claimed on the website. */
function balanceDm(guild, balance) {
  const c = container(COLORS.success);
  header(c, `## ${REWARD_TITLE}\nDziękujemy, że polecasz Hammer Launchera.`, guild?.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    text(
      `Masz **${days(balance)} Hammer+** do odebrania. Wejdź na stronę launchera → **Zaproś znajomego**, wpisz swój nick z Minecrafta i odbierz kod.\n` +
        mlotki(guild, `-# Dni nie przepadają – odbierzesz je, kiedy chcesz. ${RULE}`),
    ),
  );
  if (cardUrl()) c.addActionRowComponents(row(linkBtn(cardUrl(), 'Odbierz na stronie', ce(guild, 'gift'))));
  return v2(c);
}

async function dm(guild, userId, payload) {
  const user = await guild?.client?.users?.fetch?.(String(userId)).catch(() => null);
  return Promise.resolve()
    .then(() => user.send(payload))
    .then(() => true, () => false); // closed DMs: the website still shows everything
}

/**
 * A paid Hammer+ order on the website (src/features/website.js onPaid): the buyer's first one is written down for the
 * admin panel's numbers – a purchase earns no reward any more (the launcher sign-in does). → null. Never throws.
 */
async function onPurchase(order, now = Date.now()) {
  try {
    if (order?.kind === 'plus' && order.status === 'paid') webStore.referralPurchase(order.userId, order.id, now);
  } catch (err) {
    console.warn(`[referrals] zakup ${order?.id}:`, err.message);
  }
  return null;
}

/**
 * A friend who came through referrerId's link signed in in Hammer Launcher (src/web/referrals.js counted it; account:
 * { mc, name } – their Minecraft account) → +1 day of Hammer+ for referrerId (20 młotki with Hammer+ forever). →
 * 'granted' | 'balance' | 'hammers' | 'own' (it was one of the referrer's own Minecraft accounts – nothing given) |
 * null. Never throws.
 */
async function onLauncherSignIn(referrerId, friendId, account = {}, now = Date.now()) {
  try {
    const guild = siteGuild();
    if (guild && hp().codes(guild.id).some((c) => c.mc === account.mc && c.discordId === String(referrerId))) {
      await sendLog(guild, { embeds: [logEmbed(COLORS.warning, '🎁 Zaproś znajomego – bez nagrody', guild.client.user).addFields({ name: 'Polecający', value: `<@${referrerId}>`, inline: true }, { name: 'Znajomy', value: `<@${friendId}>`, inline: true }, { name: 'Dlaczego', value: `Konto Minecraft \`${account.name || account.mc}\` ma kod Hammer+ polecającego – to jego własne konto.`, inline: false })] }).catch(() => null);
      return 'own';
    }
    return await reward(referrerId, friendId, now, account);
  } catch (err) {
    console.warn(`[referrals] nagroda dla ${referrerId}:`, err.message);
    return null;
  }
}

/**
 * Hammer+ forever: REWARD_HAMMERS młotki onto that account, once per friend (a second call gives the first answer back).
 * → 'hammers' | null (the wallet refused – the caller gives the day instead, so nothing is lost).
 */
async function rewardHammers(guild, forever, referrerId, friendId, now, account) {
  let paid;
  try {
    paid = require('../web/shop').prize(`referral:${referrerId}:${friendId}`, { mc: forever.mc, name: forever.nick }, REWARD_HAMMERS, { note: 'Zaproś znajomego', now });
  } catch (err) {
    console.warn(`[referrals] młotki dla ${forever.nick}:`, err.message);
    return null;
  }
  if (paid.already) return 'hammers';
  webStore.addReferralHammers(referrerId, REWARD_HAMMERS);
  const sent = await dm(guild, referrerId, hammersDm(guild, { title: HAMMERS_TITLE, lead: 'Dziękujemy, że polecasz Hammer Launchera. Masz Hammer+ na zawsze, więc zamiast dnia Hammer+ dostajesz młotki:', nick: paid.nick || forever.nick, balance: paid.hammers }));
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.success, '🎁 Zaproś znajomego – nagroda', guild.client.user).addFields(
        { name: 'Polecający', value: `<@${referrerId}>`, inline: true },
        { name: 'Znajomy', value: `<@${friendId}> – zalogował się w launcherze${account.name ? ` (\`${account.name}\`)` : ''}`, inline: true },
        { name: 'Nagroda', value: mlotki(guild, `+${REWARD_HAMMERS} 🔨 na konto \`${paid.nick || forever.nick}\` (ma Hammer+ na zawsze) – razem ${paid.hammers} 🔨`), inline: false },
        { name: 'DM', value: sent ? 'wysłany' : 'nie doszedł – młotki są na koncie', inline: true },
      ),
    ],
  }).catch(() => null);
  return 'hammers';
}

async function reward(referrerId, friendId, now, account = {}) {
  const guild = siteGuild();
  const forever = guild ? foreverOf(guild.id, referrerId, now) : null;
  if (forever) {
    const paid = await rewardHammers(guild, forever, referrerId, friendId, now, account);
    if (paid) return paid;
  }
  const target = guild ? accountOf(guild.id, referrerId, now) : null;
  let granted = null;
  if (target) {
    try {
      granted = grantOnto(guild, target, REWARD_DAYS, referrerId, now, friendId);
    } catch (err) {
      console.warn(`[referrals] kod dla ${target.nick}:`, err.message); // no key, …: the days wait on the website instead
    }
  }
  webStore.addReferralDays(referrerId, REWARD_DAYS, { balance: !granted });
  const balance = webStore.referralOf(referrerId)?.balance ?? 0;
  let sent = false;
  if (granted) {
    sent = await dm(guild, referrerId, codeDm(guild, { title: REWARD_TITLE, lead: `Dziękujemy, że polecasz Hammer Launchera. Oto Twój nowy kod – ma już doliczony ${days(REWARD_DAYS)}:`, ...granted }));
    await require('./plusrole').sync(guild, referrerId, now).catch(() => null); // 💎 Hammer+
  } else if (guild) {
    sent = await dm(guild, referrerId, balanceDm(guild, balance));
  }
  if (guild) {
    await sendLog(guild, {
      embeds: [
        logEmbed(COLORS.success, '🎁 Zaproś znajomego – nagroda', guild.client.user).addFields(
          { name: 'Polecający', value: `<@${referrerId}>`, inline: true },
          { name: 'Znajomy', value: `<@${friendId}> – zalogował się w launcherze${account.name ? ` (\`${account.name}\`)` : ''}`, inline: true },
          { name: 'Nagroda', value: granted ? `+${days(REWARD_DAYS)} na konto \`${granted.record.nick}\` (${hp().validity(granted.record.exp)})` : `+${days(REWARD_DAYS)} do odebrania na stronie (razem ${balance})`, inline: false },
          { name: 'DM', value: sent ? 'wysłany' : 'nie doszedł – wszystko jest na stronie', inline: true },
        ),
      ],
    }).catch(() => null);
  }
  return granted ? 'granted' : 'balance';
}

/**
 * The website's „Odbierz” (POST /api/shop/referrals/claim): the whole balance becomes Hammer+ on the account behind
 * nick – looked up at Mojang first, added after the time it still has. → { code, nick, until (ms, 0 = never), days }.
 * An account with Hammer+ forever gets młotki for the days instead (claimHammers → { hammers, balance, nick, days }).
 * Throws (said on the page) for a wrong nick; the balance then stays.
 */
async function claim(user, nick, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) throw Object.assign(new Error('Bot nie jest jeszcze połączony z Discordem – spróbuj ponownie za chwilę.'), { status: 503 });
  const account = await hp().lookup(nick);
  if (hp().runningUntil(guild.id, account.mc, now) === 0) return claimHammers(guild, user, account, now);
  hp().requireKey();
  const taken = webStore.takeReferralBalance(user.id);
  if (!taken) throw Object.assign(new Error('Nie masz teraz dni Hammer+ do odebrania.'), { status: 409 });
  let granted;
  try {
    granted = grantOnto(guild, account, taken, user.id, now);
  } catch (err) {
    webStore.addReferralDays(user.id, taken, { earned: false, balance: true }); // nothing was issued: the days stay
    throw err;
  }
  const sent = await dm(guild, user.id, codeDm(guild, { title: `${e(guild, 'check')} Odebrano ${days(taken)} Hammer+`, lead: granted.days > taken ? 'Oto Twój kod do **Hammer Launchera** – razem z czasem, który konto już miało:' : 'Oto Twój kod do **Hammer Launchera**:', ...granted }));
  await require('./plusrole').sync(guild, user.id, now).catch(() => null);
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.success, '🎁 Zaproś znajomego – odebrane dni', guild.client.user).addFields(
        { name: 'Kto', value: `<@${user.id}>`, inline: true },
        { name: 'Konto Minecraft', value: `\`${granted.record.nick}\``, inline: true },
        { name: 'Ważny', value: hp().validity(granted.record.exp), inline: true },
        { name: 'Kod na DM', value: sent ? 'wysłany' : 'nie doszedł – widać go na stronie', inline: true },
      ),
    ],
  }).catch(() => null);
  return { code: granted.code, nick: granted.record.nick, until: granted.record.exp ? granted.record.exp * 1000 : 0, days: taken, total: granted.days };
}

/**
 * The days claimed onto an account with Hammer+ forever: a day adds nothing to it, so they become młotki – REWARD_HAMMERS
 * for each day, in that account's wallet. → { hammers, balance, nick, days, until: 0 }.
 */
async function claimHammers(guild, user, account, now) {
  const taken = webStore.takeReferralBalance(user.id);
  if (!taken) throw Object.assign(new Error('Nie masz teraz dni Hammer+ do odebrania.'), { status: 409 });
  const amount = taken * REWARD_HAMMERS;
  let paid;
  try {
    paid = require('../web/shop').prize(`referral-claim:${user.id}:${now}`, { mc: account.mc, name: account.nick }, amount, { note: 'Zaproś znajomego – odebrane dni', now });
  } catch (err) {
    webStore.addReferralDays(user.id, taken, { earned: false, balance: true }); // nothing was given: the days stay
    throw err;
  }
  webStore.addReferralHammers(user.id, amount);
  const sent = await dm(guild, user.id, hammersDm(guild, { title: `${e(guild, 'check')} Odebrano ${days(taken)} jako ${amount} ${hammerWord(amount)} 🔨`, lead: `Konto **${account.nick}** ma Hammer+ na zawsze, więc zamiast dni dostajesz młotki – ${REWARD_HAMMERS} za każdy dzień:`, nick: paid.nick || account.nick, balance: paid.hammers }));
  await sendLog(guild, {
    embeds: [
      logEmbed(COLORS.success, '🎁 Zaproś znajomego – odebrane dni', guild.client.user).addFields(
        { name: 'Kto', value: `<@${user.id}>`, inline: true },
        { name: 'Konto Minecraft', value: `\`${paid.nick || account.nick}\` (Hammer+ na zawsze)`, inline: true },
        { name: 'Nagroda', value: mlotki(guild, `${days(taken)} → +${amount} 🔨 (razem ${paid.hammers} 🔨)`), inline: false },
        { name: 'DM', value: sent ? 'wysłany' : 'nie doszedł – młotki są na koncie', inline: true },
      ),
    ],
  }).catch(() => null);
  return { hammers: amount, balance: paid.hammers, nick: paid.nick || account.nick, days: taken, until: 0 };
}

module.exports = { onPurchase, onLauncherSignIn, claim, accountOf, foreverOf, hasForever, REWARD_DAYS, REWARD_HAMMERS };
