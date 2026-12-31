'use strict';

const { ActivityType, Client, Events, GatewayIntentBits, OAuth2Scopes, Partials, PermissionFlagsBits } = require('discord.js');
const { env, validateEnv, watchEnv } = require('./env');

const problems = validateEnv();
if (problems.length) {
  for (const p of problems) console.error(`❌ ${p}`);
  console.error('   Instrukcja konfiguracji: README.md');
  process.exit(1);
}

// A saved .env is read again by itself (no restart) – only the login, the port and a few other start-up settings wait for one.
watchEnv({
  onReload: ({ applied, needRestart }) => {
    if (applied.length) console.log(`🔧 .env: wczytano zmiany bez restartu – ${applied.join(', ')}`);
    if (needRestart.length) console.log(`🔧 .env: te ustawienia zadziałają dopiero po restarcie bota – ${needRestart.join(', ')}`);
    if (applied.length) require('./lib/hooks').emit('envReload', { applied, needRestart }).catch(() => null);
  },
});

const config = require('./lib/config');
const { localizeCommand, slash } = require('./lib/commandsPl');
const { count } = require('./lib/utils');
const db = require('./lib/db');
const panels = require('./lib/panels');
const loadCommands = require('./commands');
const handleInteraction = require('./handlers/interactions');
const tickets = require('./tickets/tickets');
const giveaways = require('./features/giveaways');
const welcome = require('./features/welcome');
const stats = require('./features/stats');
const { reportRoles } = require('./lib/permissions');
const { onEmojiChange } = require('./builder/emojis');
const { rejectOnRateLimit } = require('./lib/ratelimit');
const hooks = require('./lib/hooks');
const profile = require('./lib/profile');
require('./features/load');

db.load();
const commands = loadCommands();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildExpressions,
    GatewayIntentBits.GuildInvites,
    // who is in which voice channel – only for the voice rooms of the Hammer Launcher server (src/features/voicerooms.js); not a privileged one
    ...(profile.launcher ? [GatewayIntentBits.GuildVoiceStates] : []),
  ],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
  rest: {
    // Emoji uploads and channel renames have strict rate limits – fail fast instead of freezing /build for minutes.
    rejectOnRateLimit,
  },
});

const every = (ms, fn, firstDelay = ms) => {
  const run = () => Promise.resolve().then(fn).catch((err) => console.error('[timer]', err));
  setTimeout(run, firstDelay).unref?.();
  setInterval(run, ms).unref?.();
};

client.once(Events.ClientReady, async (c) => {
  console.log(`✅ Zalogowano jako ${c.user.tag} · serwery: ${c.guilds.cache.size} · komendy: ${commands.size}`);
  const off = config.turnedOff();
  if (off.length) console.log(`ℹ️  Wyłączone w config.json: ${off.join(', ')}.`);
  if (!String(config.rules?.seller ?? '').trim()) console.log('ℹ️  Regulamin: wpisz dane sprzedawcy w config.json → rules.seller (i rules.email) – pojawią się w §1 regulaminu na #regulamin.');
  reportRoles([...c.guilds.cache.values()], config.ticketTypes);

  if (env.autoDeployCommands) {
    // Discord gets the Polish names (/produkt, /sklep …) – src/lib/commandsPl.js; the code keeps the English ones.
    const body = [...commands.values()].map((cmd) => localizeCommand(cmd.data.toJSON()));
    try {
      if (env.guildId) {
        await c.application.commands.set(body, env.guildId);
        console.log(`✅ Komendy zarejestrowane na serwerze ${env.guildId} (dostępne od razu).`);
      } else {
        await c.application.commands.set(body);
        console.log('✅ Komendy zarejestrowane globalnie (mogą pojawić się dopiero po kilku minutach – ustaw GUILD_ID, żeby zmiany były widoczne od razu).');
      }
    } catch (err) {
      console.error('❌ Nie udało się zarejestrować komend:', err.message);
    }
  }

  const invite = c.generateInvite({ scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands], permissions: [PermissionFlagsBits.Administrator] });
  console.log(`🔗 Link do zaproszenia bota:\n   ${invite}`);
  if (!c.guilds.cache.size) console.log('ℹ️  Bot nie jest jeszcze na żadnym serwerze – otwórz link do zaproszenia powyżej.');
  for (const guild of c.guilds.cache.values()) {
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.Administrator)) {
      console.warn(`⚠️  ${guild.name}: bot nie ma uprawnienia Administrator – ${slash('build')} nie zadziała na tym serwerze.`);
    }
    await welcome.migrateWelcomeVisibility(guild).catch((err) => console.warn(`[welcome] ${guild.name}:`, err.message));
  }

  let presenceIndex = 0;
  const updatePresence = () => {
    const open = db.tickets((x) => x.status === 'open').length;
    const vouchCount = db.allGuildIds().reduce((n, id) => n + db.guild(id).vouches.length, 0);
    const list = [
      { name: `${profile.launcher ? '🔨' : '🛒'} ${config.brand.name} · ${slash('help')}`, type: ActivityType.Watching },
      { name: `🎫 ${count(open, 'otwarty ticket', 'otwarte tickety', 'otwartych ticketów')}`, type: ActivityType.Watching },
      ...(vouchCount ? [{ name: `⭐ ${count(vouchCount, 'opinia', 'opinie', 'opinii')}`, type: ActivityType.Watching }] : []),
    ];
    c.user.setActivity(list[presenceIndex++ % list.length]);
  };
  updatePresence();
  every(60_000, updatePresence);

  every(5 * 60_000, () => tickets.runInactivityCheck(c), 30_000);
  every(15_000, () => giveaways.tick(c), 10_000);
  every(10 * 60_000, () => stats.updateStatChannels(c), 20_000);
  every(10 * 60_000, () => panels.refreshAll(c, 'leaderboard'), 25_000);
  const panelMinutes = config.defaults.panelRefreshMinutes ?? 5;
  if (panelMinutes > 0) every(panelMinutes * 60_000, () => panels.refreshAll(c, 'tickets'), 15_000);
  for (const timer of hooks.timers()) every(timer.ms, () => timer.fn(c), timer.firstDelay);
  await hooks.emit('ready', c);
});

client.on(Events.InteractionCreate, (interaction) => handleInteraction(interaction, commands));

client.on(Events.MessageCreate, (message) => {
  if (!message.guild || message.author.bot) return;
  stats.trackMessage(message);
  tickets.trackMessage(message);
});

client.on(Events.GuildMemberAdd, (member) => welcome.onMemberAdd(member).catch((err) => console.warn('[welcome]', err.message)));
client.on(Events.GuildMemberRemove, (member) => welcome.onMemberRemove(member).catch((err) => console.warn('[leave]', err.message)));

// Discord events for features (src/features/*) – see src/lib/hooks.js
const DISCORD_EVENTS = {
  [Events.GuildMemberAdd]: 'memberAdd',
  [Events.GuildMemberRemove]: 'memberRemove',
  [Events.GuildMemberUpdate]: 'memberUpdate',
  [Events.UserUpdate]: 'userUpdate',
  [Events.InviteCreate]: 'inviteCreate',
  [Events.InviteDelete]: 'inviteDelete',
  [Events.MessageDelete]: 'messageDelete',
  [Events.MessageCreate]: 'messageCreate',
  [Events.MessageUpdate]: 'messageUpdate',
  [Events.VoiceStateUpdate]: 'voiceState', // (old state, new state) – comes only with the intent above
  [Events.GuildCreate]: 'guildCreate', // the bot was added (or re-added) to a server after the start
};
for (const [event, name] of Object.entries(DISCORD_EVENTS)) client.on(event, (...args) => hooks.emit(name, ...args));
client.on(Events.MessageDelete, (message) => welcome.onMessageDelete(message).catch(() => null));
client.on(Events.MessageUpdate, (before, after) => welcome.onMessageUpdate(before, after).catch(() => null));

client.on(Events.ChannelDelete, (channel) => {
  const ticket = db.getTicket(channel.id);
  if (ticket && ticket.status !== 'deleted') {
    db.updateTicket(channel.id, { status: 'deleted', deletedAt: Date.now() });
    tickets.schedulePanelRefresh(channel.guild);
  }
});

// A deleted / unavailable custom emoji in a button makes Discord reject the whole message.
client.on(Events.GuildEmojiDelete, (emoji) => onEmojiChange(emoji));
client.on(Events.GuildEmojiUpdate, (before, after) => {
  if (before.available !== after.available) onEmojiChange(after);
});

client.on(Events.GuildCreate, (guild) => console.log(`➕ Bot dodany do serwera: ${guild.name} (${guild.id}) – użyj tam ${slash('build')}, żeby go skonfigurować.`));
client.on(Events.Error, (err) => console.error('[discord]', err));

function shutdown() {
  console.log('Zapisuję dane i wyłączam bota…');
  try {
    db.flush();
  } catch (err) {
    console.error('[db]', err.message);
  }
  client.destroy().finally(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));

// Discord slow to let the bot in: the website and the launcher's backend (pages, news, updates, the installer) start
// without it – src/features/website.js. Once Discord is ready the rest joins in.
const LATE_MS = 30_000;
const RETRY_MS = 3 * 60_000;
setTimeout(() => {
  if (client.isReady()) return;
  console.warn('⏳ Discord nie odpowiada od 30 sekund – strona i zaplecze launchera startują bez niego.');
  hooks.emit('discordLate', client);
}, LATE_MS).unref?.();

client.login(env.token).catch(async (err) => {
  if (/disallowed intents/i.test(err.message)) {
    console.error(
      '❌ Discord odrzucił połączenie: uprzywilejowane intencje (privileged intents) nie są włączone.\n' +
        '   Rozwiązanie: https://discord.com/developers/applications → Twój bot → zakładka Bot → Privileged Gateway Intents →\n' +
        '   włącz „SERVER MEMBERS INTENT” i „MESSAGE CONTENT INTENT” → Save Changes, potem uruchom bota ponownie.',
    );
  } else if (err.code === 'TokenInvalid' || /token/i.test(err.message)) {
    console.error('❌ Nieprawidłowy DISCORD_TOKEN. Wygeneruj nowy (zakładka Bot → Reset Token), wklej go do .env i uruchom bota ponownie.');
  } else {
    // Not the settings: Discord could not be reached (its outage, the hosting's network). The site stays up meanwhile;
    // the process ends after a few minutes so the hosting starts it again and Discord gets another try. (Ending at once
    // would look like a crash loop to the hosting panel, which then leaves the server switched off.)
    console.error('❌ Nie udało się połączyć z Discordem:', err?.message ?? err);
    if (env.web.enabled) {
      console.warn(`🌐 Strona i zaplecze launchera działają dalej bez Discorda. Kolejna próba połączenia za ${RETRY_MS / 60_000} min (restart).`);
      await hooks.emit('discordLate', client);
      setTimeout(() => process.exit(1), RETRY_MS);
      return;
    }
  }
  process.exit(1);
});
