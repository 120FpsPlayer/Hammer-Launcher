'use strict';

/**
 * Player profiles on Hammer Launcher's site – the bot's side (the website's side is src/web/profiles.js and
 * src/web/contests.js):
 *
 *   - links changed (a Minecraft account linked, moved to another Discord account or unlinked): the 💎 Hammer+ role of
 *     those Discord accounts follows at once (src/features/plusrole.js counts a linked account's Hammer+ too)
 *   - a screenshot contest's prize: days of Hammer+ onto the Minecraft account the winning entry was sent with – a NEW
 *     code that ends exactly that much later than the time the account still has (the way „Zaproś znajomego” adds a
 *     day – src/features/referrals.js grantOnto), written down like /hammerplus grant and sent to the winner by DM. The
 *     launcher picks the longer code up by itself; the profile page shows it again (src/web/contests.js prizesOf).
 */

const { COLORS } = require('../lib/theme');
const { container, header, text, divider, linkBtn, row, v2 } = require('../lib/v2');

const hp = () => require('./hammerplus');
const siteGuild = () => require('./website').guildOf?.() ?? null;
const contestPage = () => require('./launcherinfo').page('konkurs');
const days = (n) => `${n} ${n === 1 ? 'dzień' : 'dni'}`;

/** Links of these Discord accounts changed → their 💎 Hammer+ role matches again. Never throws. */
async function changed(ids = []) {
  const guild = siteGuild();
  if (!guild) return null;
  const plusrole = require('./plusrole');
  for (const id of new Set(ids.filter(Boolean).map(String))) await plusrole.sync(guild, id).catch(() => null);
  return null;
}

/** The winner's DM: the place, the code and how to use it. */
function prizeDm(guild, { contest, place, nick, code, record, replaces, added }) {
  const c = container(COLORS.success);
  header(c, `## 🏆 ${place}. miejsce w konkursie „${contest}”!\n${place === 1 ? 'Twój zrzut ekranu zdobył najwięcej głosów' : `Twój zrzut ekranu zajął ${place}. miejsce w głosowaniu`} – gratulacje! Nagroda: **+${days(added)} Hammer+**.`, guild?.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`\`\`\`\n${code}\n\`\`\``));
  c.addTextDisplayComponents(
    text(
      `**Konto Minecraft:** \`${nick}\` · **Ważny:** ${hp().validity(record.exp)}\n` +
        `**Jak go użyć:** Hammer Launcher → **Sklep → „Hammer+ i młotki” → „Mam kod”** → wklej kod → **Użyj kodu**. ${replaces ? 'Zastępuje poprzedni kod na tym koncie – launcher sam pobierze nowy w ciągu kilku godzin.' : 'Działa tylko na tym koncie Minecraft.'}\n` +
        '-# Kod zobaczysz też na stronie w „Mój profil”.',
    ),
  );
  if (contestPage()) c.addActionRowComponents(row(linkBtn(contestPage(), 'Wyniki konkursu', '🏆')));
  return v2(c);
}

async function dm(guild, userId, payload) {
  const user = userId ? await guild?.client?.users?.fetch?.(String(userId)).catch(() => null) : null;
  if (!user) return false;
  return Promise.resolve()
    .then(() => user.send(payload))
    .then(() => true, () => false); // closed DMs: the profile page still shows the code
}

/**
 * A contest prize ({ mc, name, days, discordId, contest (its title), place }) → { codeId, codeDays, from, exp, dm }
 * (src/web/contests.js settle keeps it). An account with Hammer+ forever gets no new code (nothing to add): codeId null.
 */
async function contestPrize({ mc, name, days: add, discordId = null, contest, place }, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) throw Object.assign(new Error('Bot nie jest jeszcze na serwerze Discord – spróbuj ponownie za chwilę.'), { status: 503 });
  if (!Number.isInteger(add) || add < 1) throw new Error('Nagroda musi mieć co najmniej 1 dzień.');
  const until = hp().runningUntil(guild.id, mc, now);
  if (until === 0) return { codeId: null, codeDays: 0, from: now, exp: 0, dm: false };
  const nowS = Math.floor(now / 1000);
  const end = Math.max(until || 0, nowS) + add * 86_400;
  const total = Math.min(hp().MAX_DAYS, Math.ceil((end - nowS) / 86_400));
  const from = Math.min(now, (end - total * 86_400) * 1000);
  const nick = name || mc;
  const { code, record } = hp().grantKnown(guild.id, { mc, nick, days: total, now: from, source: 'contest', discordId });
  const sent = await dm(guild, discordId, prizeDm(guild, { contest, place, nick: record.nick, code, record, replaces: Boolean(until), added: add }));
  if (discordId) require('./plusrole').sync(guild, discordId).catch(() => null);
  return { codeId: record.id, codeDays: total, from, exp: record.exp, dm: sent };
}

/**
 * A contest place's gift code ({ discordId, code, parts, contest, place } – src/web/contests.js settle) by DM to the
 * Discord account the winning entry was sent from. → delivered (closed DMs: the panel shows the code to the team)
 */
async function contestGift({ discordId, code, parts, contest, place }) {
  const guild = siteGuild();
  if (!guild || !discordId) return false;
  const words = (parts ?? []).map((p) => require('./giveawayrewards').partWords(p)).join(', ');
  const c = container(COLORS.success);
  header(c, `## 🏆 ${place}. miejsce w konkursie „${contest}”!\n${place === 1 ? 'Twój zrzut ekranu zdobył najwięcej głosów' : `Twój zrzut ekranu zajął ${place}. miejsce w głosowaniu`} – gratulacje! Twoja nagroda to **kod-prezent**.`, guild.iconURL?.({ size: 128 }));
  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(text(`\`\`\`\n${code}\n\`\`\``));
  c.addTextDisplayComponents(
    text(
      require('../lib/theme').mlotki(guild, `**Co w nim jest:** ${words}\n`) +
        '**Jak go użyć:** Hammer Launcher → **Szafa** → **„Mam kod”** → wklej kod – wszystko trafi na konto Minecraft, na którym jesteś zalogowany(-a) w launcherze.\n' +
        '-# Kod działa raz, na jednym koncie.',
    ),
  );
  if (contestPage()) c.addActionRowComponents(row(linkBtn(contestPage(), 'Wyniki konkursu', '🏆')));
  return dm(guild, discordId, v2(c));
}

module.exports = { changed, contestPrize, contestGift, prizeDm };
