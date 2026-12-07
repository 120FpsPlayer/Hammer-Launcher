'use strict';

/**
 * /profil [osoba] – a player's profile from Hammer Launcher's site (src/web/profiles.js): the Minecraft accounts linked
 * to a Discord account, their Hammer+, play time and best FPS test result. Your own: only you see it (with the links to
 * change it). Somebody else's: posted in the channel – but only when their profile is public AND they allowed their
 * Discord to be shown on it; otherwise the answer is the same "no public profile" for everybody, so nobody learns
 * which Minecraft accounts belong to a Discord account its owner kept apart.
 */

const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const { COLORS } = require('../lib/theme');
const { container, header, text, divider, linkBtn, row, v2, notice } = require('../lib/v2');
const { reply, ts } = require('../lib/utils');

const webProfiles = () => require('../web/profiles');
const community = () => require('../web/community');
const hp = () => require('../features/hammerplus');
const page = (id) => require('../features/launcherinfo').page(id);
const siteUrl = () => require('../env').env.web.publicUrl || null;

/** One account's lines: the nick, Hammer+, play time, the best FPS result. */
function accountLines(guildId, a) {
  let until = null;
  try {
    until = hp().runningUntil(guildId, a.mc);
  } catch {
    until = null;
  }
  const plus = until === null ? 'bez Hammer+' : until === 0 ? '💎 Hammer+ na zawsze' : `💎 Hammer+ do ${ts(until * 1000, 'D')}`;
  const s = webProfiles().statsOf(a.mc);
  const fps = s.fps ? `${s.fps.avg} FPS${s.fps.gpu ? ` (${String(s.fps.gpu).slice(0, 40)})` : ''}` : '—';
  return [`### \`${a.name || '?'}\``, `${plus}`, `⏱️ Czas gry w launcherze: **${webProfiles().hours(s.playtime)}** · 📊 Najlepszy wynik FPS: **${fps}**${s.wins ? ` · 🏆 Wygrane konkursy: **${s.wins}**` : ''}`].join('\n');
}

const profileUrl = (name) => (siteUrl() ? `${siteUrl()}/u/${encodeURIComponent(name)}` : null);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription("A player's Hammer Launcher profile: linked Minecraft accounts, Hammer+, play time, FPS record")
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('user').setDescription('Whose profile – leave empty for your own')),

  async execute(interaction) {
    const target = interaction.options.getUser('user') ?? interaction.user;
    const own = target.id === interaction.user.id;
    const settings = webProfiles().settingsOf(target.id);
    const accounts = webProfiles()
      .accountsOf(target.id)
      .filter((a) => own || !community().blocked(a.mc));

    if (own) {
      const c = container(COLORS.brand);
      header(c, `## 👤 Twój profil w Hammer Launcherze\n${accounts.length ? `Połączone konta Minecraft: **${accounts.length} z ${webProfiles().MAX_ACCOUNTS}**` : 'Nie masz jeszcze połączonego konta Minecraft. W Hammer Launcherze kliknij **„Połącz z Discordem”** i potwierdź na stronie – link działa 10 minut.'}`, target.displayAvatarURL?.({ size: 128 }));
      for (const a of accounts) {
        c.addSeparatorComponents(divider());
        c.addTextDisplayComponents(text(accountLines(interaction.guildId, a) + (community().blocked(a.mc) ? '\n⛔ Konto zablokowane w społeczności launchera' : '')));
      }
      c.addSeparatorComponents(divider());
      c.addTextDisplayComponents(text(`-# Profil: ${settings.public ? 'publiczny' : 'prywatny'} · Discord na profilu: ${settings.showDiscord ? 'widoczny' : 'ukryty'} – zmienisz to na stronie w „Mój profil”.`));
      const buttons = [page('profil') && linkBtn(page('profil'), 'Mój profil', '👤'), settings.public && accounts[0] && profileUrl(accounts[0].name) && linkBtn(profileUrl(accounts[0].name), 'Profil publiczny', '🌐')].filter(Boolean);
      if (buttons.length) c.addActionRowComponents(row(...buttons));
      return reply(interaction, v2(c));
    }

    // Somebody else: only a public profile that shows its Discord – the same answer for every other case.
    if (target.bot || !accounts.length || !settings.public || !settings.showDiscord) {
      return reply(interaction, notice(COLORS.info, `👤 **${target.username}** nie ma publicznego profilu w Hammer Launcherze połączonego z Discordem.`));
    }
    const c = container(COLORS.brand);
    header(c, `## 👤 Profil gracza: ${target.displayName ?? target.username}\nKonta Minecraft połączone z Hammer Launchera.`, target.displayAvatarURL?.({ size: 128 }));
    for (const a of accounts) {
      c.addSeparatorComponents(divider());
      c.addTextDisplayComponents(text(accountLines(interaction.guildId, a)));
    }
    if (settings.about) {
      c.addSeparatorComponents(divider());
      c.addTextDisplayComponents(text(`**O mnie:** ${settings.about.replace(/[*_`~|>#\\[\]()-]/g, (m) => `\\${m}`)}`));
    }
    const url = profileUrl(accounts[0].name);
    if (url) c.addActionRowComponents(row(linkBtn(url, 'Zobacz profil na stronie', '🌐')));
    return reply(interaction, v2(c), false);
  },
};
