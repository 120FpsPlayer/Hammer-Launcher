'use strict';

/**
 * The Hammer Launcher server layout (BOT_PROFILE=launcher) – what /build creates there. Same rules as layout.js
 * (keys, kinds, profiles, posts); the channels are the launcher's: download, new versions, news, Hammer+, bug
 * reports and ideas instead of a shop. Keys the bot's features look for (verify, rules, welcome, announcements,
 * tickets, chat, giveaways, leaderboard, the log channels…) are the same as on the shop server.
 */

const SEPARATOR = (key, label) => ({ key, name: `━━━━━ ${label} ━━━━━`, color: 0, perms: 'none', separator: true, was: [] });

const ROLES = [
  // The bot's own role – only the bot has it (src/features/brandrole.js), right under its integration role.
  { key: 'brand', name: '🔨 Hammer Launcher', color: 0xffc233, perms: 'none', hoist: true, icon: '🔨', botOnly: true },
  { key: 'founder', name: '👑 CEO', color: 0xffe0b8, perms: 'owner', hoist: true, icon: '👑', staff: true },
  { key: 'coowner', name: '🔱 Co-CEO', color: 0xffcf96, perms: 'owner', hoist: true, icon: '🔱', staff: true },
  { key: 'developer', name: '💻 Developer', color: 0xffd166, perms: 'admin', hoist: true, icon: '💻', staff: true },
  // A small team: no Manager / Administrator / Moderator / Stażysta here (/build only:update removes the ones it made).
  { key: 'support', name: '🎧 Support', color: 0xf97d1f, perms: 'support', hoist: true, icon: '🎧', staff: true },
  SEPARATOR('sepSpecial', 'SPOŁECZNOŚĆ'),
  // Given and taken by the bot while someone boosts the server (src/features/boosterrole.js) – the reward #boosterzy promises.
  { key: 'booster', name: '🚀 Booster', color: 0xf47fff, perms: 'none', hoist: true, icon: '🚀' },
  { key: 'tester', name: '🧪 Tester', color: 0xffad66, perms: 'none', hoist: true, icon: '🧪' },
  // The people behind our partner servers – handed out by the team. No permissions of its own (a member like everyone
  // else), only listed above 💎 Hammer+; src/features/partnerrole.js makes it when the bot starts.
  { key: 'partner', name: '🤝 Partner', color: 0x4ade80, perms: 'none', hoist: true, icon: '🤝' },
  // Everybody who shows us to their viewers – films and streams alike (the owner, 20 December: „media dostaje hammer+ i 1000
  // młotków miesięcznie … musi najmniej 2-3 video wysłać na tiktoka/instagrama … z hashtagiem #hammerclient i tagiem
  // @hammerlauncherclient”; 30 December: „żeby media i streamer były jedną rangą … media to też streamer, a streamer to też
  // media”). Given in /admin → „Media” or with a streamer in „Partnerzy i streamerzy” (src/features/streamermedia.js), no
  // permissions of its own; it may post on #📹 filmy-media, and src/features/media.js pays its holders a monthly gift code.
  // The old 🎥 Streamer role of a server built before goes into this one at the next start.
  { key: 'media', name: '🎬 Streamer / Media', was: ['🎬 Media'], color: 0xff4d8d, perms: 'none', hoist: true, icon: '🎬' },
  // People who work with us in another way than a partner server, streams or films (the owner, 28 December: „dodaj rolę
  // współpraca do Discorda też”) – handed out by the team, no permissions of its own. Made at start by partnerrole.js.
  { key: 'collab', name: '💼 Współpraca', color: 0x2dd4bf, perms: 'none', hoist: true, icon: '💼' },
  // Given and taken by the bot while someone's Hammer+ runs (src/features/plusrole.js) – nobody hands it out by hand.
  { key: 'hammerPlus', name: '💎 Hammer+', color: 0xffd166, perms: 'none', hoist: true, icon: '💎' },
  SEPARATOR('sepMembers', 'CZŁONKOWIE'),
  { key: 'bots', name: '🤖 Boty', color: 0xd9894a, perms: 'bot', hoist: true, icon: '🤖' },
  { key: 'member', name: '✅ Członek', color: 0xf0c9a3, perms: 'member', hoist: true, icon: '✅' },
  SEPARATOR('sepPings', 'POWIADOMIENIA'),
  { key: 'pingAnnouncements', name: '📢 Ogłoszenia', color: 0, perms: 'none' },
  { key: 'pingUpdates', name: '🚀 Aktualizacje', color: 0, perms: 'none' },
  // „Ping giveaway” (the owner, 19 December) – named like 🤝 Ping partnerski and 🛒 Ping sklep; a server built before has
  // „🎉 Giveawaye”, renamed once at start while it still carries that name (src/features/selfroles.js renameOldPings).
  { key: 'pingGiveaways', name: '🎉 Ping giveaway', color: 0, perms: 'none', was: ['🎉 Giveawaye', '🎉 Giveaways'] },
  // The ping about a new partner or streamer mentions this role instead of @everyone (src/features/partnerpings.js).
  { key: 'pingPartners', name: '🤝 Ping partnerski', color: 0, perms: 'none' },
  // The daily ping on #🔥 oferty-dnia at 12:00 mentions this role instead of @everyone (src/features/offersping.js).
  { key: 'pingShop', name: '🛒 Ping sklep', color: 0, perms: 'none' },
  // A mission, a new season, the owner's own event on #📅 wydarzenia (src/features/events.js – the owner, 31 December).
  { key: 'pingEvents', name: '📅 Ping wydarzenia', color: 0, perms: 'none' },
];

const text = (key, name, opts = {}) => ({ key, name, kind: 'text', profile: 'public', ...opts });
const news = (key, name, opts = {}) => ({ key, name, kind: 'announcement', profile: 'readonly', ...opts });
const voice = (key, name, opts = {}) => ({ key, name, kind: 'voice', profile: 'public', ...opts });
/** A forum: the topic is its „wskazówki”, one post per thing – only the team and the bot add posts (readonly). */
const forum = (key, name, opts = {}) => ({ key, name, kind: 'forum', profile: 'readonly', ...opts });

const CATEGORIES = [
  {
    key: 'catStats',
    name: '📊 STATYSTYKI',
    profile: 'stats',
    channels: [
      voice('statMembers', '👥 Członkowie: 0', { profile: 'stats' }),
      voice('statVersion', '🚀 Wersja: beta', { profile: 'stats' }), // the newest published launcher – src/features/stats.js
      voice('statDownloads', '📥 Pobrania: 0', { profile: 'stats' }),
      // „Gra teraz” was here until its number proved unreliable – src/features/stats.js deletes the old channel.
    ],
  },
  {
    key: 'catWelcome',
    name: '👋 WITAMY',
    profile: 'public',
    channels: [
      text('verify', '✅ weryfikacja', { profile: 'verify', topic: 'Zweryfikuj się tutaj, żeby odblokować cały serwer.', post: 'verify' }),
      text('rules', '📜 regulamin', { profile: 'rules', topic: 'Zasady serwera i launchera – przeczytaj je na start.', post: 'rules' }),
      // Readable before verifying (like #rules) – otherwise the ping in a newcomer's welcome card never reaches them.
      text('welcome', '👋 powitania', { profile: 'rules', topic: 'Przywitaj naszych nowych członków 🧡', post: 'welcome' }),
      text('information', '📌 informacje', { profile: 'readonly', topic: 'O Hammer Launcherze, kanały, zespół i kontakt.', post: 'information' }),
      news('announcements', '📢 ogłoszenia', { topic: 'Oficjalne ogłoszenia.', post: 'announcements' }),
      text('roles', '🎭 role', { profile: 'readonly', topic: 'Role na serwerze i role z powiadomieniami.', post: 'roles' }),
    ],
  },
  {
    key: 'catLauncher',
    name: '🔨 LAUNCHER',
    profile: 'public',
    channels: [
      // topicWas: the topics the bot wrote before – a channel that still has one gets the new topic by itself at the next
      // start (src/features/cardsync.js); a topic someone wrote by hand stays.
      text('launcher', '📥 pobierz', { profile: 'readonly', topic: 'Pobierz Hammer Launcher i poznaj Hammer Client – nasz mod w grze.', topicWas: ['Pobierz Hammer Launcher – zawsze aktualna wersja.'], post: 'launcher' }),
      // The admin panel of the website posts here: new versions (with the 🚀 Aktualizacje ping) and the launcher's news.
      news('updates', '🚀 aktualizacje', { topic: 'Nowe wersje launchera i Hammer Client z listą zmian.', topicWas: ['Nowe wersje launchera i lista zmian.'], post: 'updates' }),
      news('news', '📰 aktualności', { topic: 'Wiadomości, które widać też na ekranie głównym launchera.', post: 'news' }),
      // (#🗺️ plany is gone – the owner did not need it; src/features/roadmap.js deletes the old channel once.)
      // Hammer+ and the launcher's Sklep with młotki – two cards (content.launcher.js plus / shop). nameWas: the names the
      // bot gave it before – a channel that still has one gets the new name by itself (refresh.syncNames, a minute after
      // a start); a name someone gave it by hand stays.
      text('plus', '⭐ hammer-plus-i-młotki', { profile: 'readonly', topic: 'Hammer+, Sklep i młotki 🔨 – co dają i jak je zdobyć.', topicWas: ['Hammer+ – co daje i jak go zdobyć.'], nameWas: ['⭐ hammer-plus'], post: 'plus' }),
      // What the Sklep has today: one live card (src/features/offersboard.js – posted anew every Polish day, edited when
      // the shop changes) and short cards about new offers, packs and price cuts. On a server built before it, the bot
      // makes it once at the next start (src/features/layoutsync.js).
      text('offers', '🔥 oferty-dnia', { profile: 'readonly', topic: 'Co dziś jest w Sklepie: okazja dnia, nowe paczki młotków, oferty Hammer+ i przeceny.', post: 'offers' }),
      // What goes on now: the missions („zagraj 30 minut → 100 młotków”), the season, giveaways, the owner's own events – one live
      // card and a card when something starts (src/features/events.js, which also keeps Discord's own calendar).
      text('events', '📅 wydarzenia', { profile: 'readonly', topic: 'Co się teraz dzieje: misje za młotki, sezon, giveawaye i wydarzenia. Ping: rola Ping wydarzenia na #role.', post: 'events' }),
      text('faq', '❓ faq', { profile: 'readonly', topic: 'Najczęściej zadawane pytania o launcher, Hammer Client, Hammer+ i młotki.', topicWas: ['Najczęściej zadawane pytania o launcher.'], post: 'faq' }),
      // „Status usług”: when Microsoft's sign-in, Mojang's downloads, Modrinth or Fabric stop working, the bot posts it
      // here by itself (src/features/statusalarm.js) – and edits it to „Naprawione” when it works again. A server built
      // before this channel existed gets it with /zbuduj tylko:update; until then the alarm only reaches the team's log.
      text('status', '📶 status', { profile: 'readonly', topic: 'Czy logowanie Microsoft i pobieranie Minecrafta teraz działają – bot pisze tu sam przy awarii.', post: 'status' }),
    ],
  },
  {
    // Our co-creator has a category of its own, between the launcher's channels and the help channels.
    key: 'catPartner',
    name: '🛒 HAMMERSHOP',
    profile: 'public',
    channels: [
      // What HammerShop is and where to find it (config.launcher.json → partner). The channel was in LAUNCHER for a
      // moment (movedFrom): /build only:update takes it from there into this category.
      text('hammershop', '🤝 hammershop', { profile: 'readonly', topic: 'HammerShop – współtwórca Hammer Launchera: pluginy, skrypty i wiele więcej.', post: 'hammershop', movedFrom: ['catLauncher'] }),
    ],
  },
  {
    key: 'catSupport',
    name: '🎧 POMOC',
    profile: 'public',
    channels: [
      text('tickets', '🎫 tickety', { profile: 'readonly', topic: 'Otwórz ticket – pomoc z launcherem, błędy, Hammer+, młotki i nagrody. Zrzuty ekranu i linki wyślesz w tickecie.', topicWas: ['Otwórz ticket – pomoc z launcherem, błędy, Hammer+ i więcej.'], post: 'tickets' }),
      text('bugs', '🐛 zgłoś-błąd', { profile: 'readonly', topic: 'Jak zgłosić błąd, żebyśmy mogli go szybko naprawić.', post: 'bugs' }),
      text('suggestions', '💡 propozycje', { topic: 'Pomysły na nowe funkcje launchera i Hammer Client – jeden pomysł na wiadomość.', slowmode: 60, post: 'suggestions' }),
    ],
  },
  {
    key: 'catCommunity',
    name: '💬 SPOŁECZNOŚĆ',
    profile: 'public',
    channels: [
      // A chat channel carries no bot cards – just the conversation.
      text('chat', '💬 czat', { topic: 'Ogólny czat – piszemy kulturalnie i po polsku.', slowmode: 3 }),
      // „Szukam ekipy”: a form, a card with „Dołączam”, a thread for those who join (src/features/lfg.js – the owner, 31 December).
      text('lfg', '🎮 szukam-ekipy', { profile: 'board', topic: 'Nie masz z kim grać? Kliknij „Szukam ekipy” na karcie – napisz, w co gracie i ilu ludzi szukasz.', post: 'lfg' }),
      // (#🎮 serwery is gone – the owner, 17 December; src/features/layoutsync.js deletes the old channel once.)
      text('giveaways', '🎉 giveawaye', { profile: 'readonly', topic: 'Giveawaye – młotki, Hammer+ i rzeczy ze Sklepu. Kliknij Dołącz, żeby wziąć udział!', topicWas: ['Giveawaye – kliknij Dołącz, żeby wziąć udział!'], post: 'giveaways' }),
      text('leaderboard', '🏆 ranking', { profile: 'readonly', topic: 'Najaktywniejsi członkowie.', post: 'leaderboard' }),
      text('boosters', '💎 boosterzy', { profile: 'readonly', topic: 'Dziękujemy za boosty!', post: 'boosters' }),
    ],
  },
  {
    // One category for everybody who films or streams (the owner, 30 December: „daj po prostu kategorię Media i pod tym
    // zostań-media, forum streamerzy, filmy-media, a pod tym kanałem będą kanały streamerskie”). Under 💬 SPOŁECZNOŚĆ, above
    // the partners' category (19 December). On a server built before, src/features/layoutsync.js puts 🎬 MEDIA and
    // 🎥 STREAMERZY together once.
    //   zostań-media   what a Streamer / Media gets and is asked for
    //   streamerzy     a post per streamer from the panel's „Partnerzy i streamerzy” (the kind „Streamer / Media”,
    //                  src/features/partners.js): stream channels, their own Discord and Minecraft server, „🔴 na żywo” while
    //                  they stream (src/features/streamers.js)
    //   filmy-media    the creators' own films and streams – src/features/media.js counts them for the monthly reward
    //   🎥┃nick         under them: a streamer with „Własny kanał” – made by the bot, not part of this layout, so
    //                  /build only:update never removes them
    key: 'catMedia',
    name: '🎬 MEDIA',
    profile: 'public',
    channels: [
      text('media', '🎬 zostań-media', { profile: 'readonly', posters: ['support'], topic: 'Nagrywasz filmy albo streamujesz z Hammer Launcherem? Co miesiąc Hammer+ i 1000 młotków. Jak dołączyć – w karcie.', topicWas: ['Program Media – nagrywasz filmy o Hammer Launcher? Co miesiąc Hammer+ i 1000 młotków. Jak dołączyć – w karcie.'], post: 'media' }),
      forum('streamersForum', '🎥 streamerzy', { posters: ['support'], movedFrom: ['catStreamers'], topic: 'Nasi streamerzy – każdy ma tu swój post: linki do streamów i informacja „🔴 na żywo”, gdy streamuje. Posty dodaje zespół. Chcesz dołączyć? Napisz ticket „Streamer / Media”.', topicWas: ['Nasi streamerzy – każdy ma tu swój post: linki do streamów i informacja „🔴 na żywo”, gdy streamuje. Posty dodaje zespół. Chcesz dołączyć? Napisz ticket „Partnerstwo”.'] }),
      text('mediaVideos', '📹 filmy-media', { profile: 'readonly', posters: ['media', 'support'], topic: 'Filmy i streamy naszych twórców – z #hammerclient i @hammerlauncherclient. Wrzucać mogą osoby z rangą 🎬 Streamer / Media.', topicWas: ['Filmy naszych twórców Media – link do filmu z #hammerclient i @hammerlauncherclient. Wrzucać mogą osoby z rangą 🎬 Media.'], post: 'mediaVideos' }),
    ],
  },
  {
    // Partnerships from the admin panel's „Partnerstwa” tab (src/features/partners.js): each partner with a Discord
    // server gets a post on the forum – the big ones, with „Własny kanał” ticked, a read-only channel here, made by the
    // bot (not part of this layout – /build only:update never removes them). Members read; the team and the bot post. Right under 🎬 MEDIA.
    key: 'catPartnerships',
    name: '🤝 PARTNERSTWA',
    profile: 'public',
    channels: [
      text('partnerships', '📋 o-partnerstwach', { nameWas: ['📋 współpraca'], profile: 'readonly', posters: ['support'], topic: 'Nasi partnerzy – i jak zostać jednym z nich. Ping o nowym partnerze: rola Ping partnerski na #role.', topicWas: ['Nasi partnerzy – i jak zostać jednym z nich.', 'Nasi partnerzy – i jak zostać jednym z nich. Ping partnerski codziennie o 18:00 – rola na #role.'], post: 'partnerships' }),
      forum('partnersForum', '🤝 partnerzy', { posters: ['support'], topic: 'Nasi partnerzy – każdy ma tu swój post z zaproszeniem na serwer. Posty dodaje zespół. Chcesz dołączyć? Napisz ticket „Partnerstwo”.' }),
    ],
  },
  {
    // Voice rooms on demand (src/features/voicerooms.js – the owner, 31 December): whoever joins „➕ Stwórz pokój” gets a room of
    // their own under it, gone when the last one leaves. The rooms are made by the bot, not part of this layout.
    key: 'catVoice',
    name: '🔊 POKOJE GŁOSOWE',
    profile: 'public',
    channels: [voice('voiceCreate', '➕ Stwórz pokój')],
  },
  {
    key: 'catStaff',
    name: '🔒 ZESPÓŁ',
    profile: 'staff',
    channels: [
      text('staffChat', '💼 czat-zespołu', { profile: 'staff', topic: 'Czat zespołu.', post: 'staff' }),
      text('staffCommands', '🔧 komendy-zespołu', { profile: 'staff', topic: 'Komendy bota dla zespołu.' }),
      text('discordUpdates', '📣 aktualizacje-discorda', { profile: 'admins', topic: 'Komunikaty od Discorda dla administracji serwera.' }),
      voice('staffVoice', '🔒 Pokój zespołu', { profile: 'staff' }),
    ],
  },
  {
    key: 'catLogs',
    name: '📁 LOGI',
    profile: 'logs',
    channels: [
      text('ticketLogs', '📁 logi-ticketów', { profile: 'staffLogs' }),
      text('transcripts', '📄 transkrypcje', { profile: 'staffLogs' }),
      text('verifyLogs', '✅ logi-weryfikacji', { profile: 'logs' }),
      text('serverLogs', '📋 logi-serwera', { profile: 'logs' }),
      text('automodLogs', '🤖 logi-automod', { profile: 'staffLogs' }), // Support moderates here too (blocked messages → timeout)
      text('backups', '💾 kopie-zapasowe', { profile: 'admins', topic: 'Automatyczne kopie zapasowe danych bota – ten kanał musi zostać prywatny.' }),
    ],
  },
  { key: 'catTickets', name: '🎫 TICKETY', profile: 'hidden', channels: [] },
  { key: 'catClosed', name: '🔐 ZAMKNIĘTE TICKETY', profile: 'hidden', channels: [] },
];

/** The Community welcome screen: channels everyone can read before verifying (description max 42 characters). */
const WELCOME_SCREEN = [
  { channel: 'verify', emoji: '✅', description: 'Zweryfikuj się, żeby odblokować serwer' },
  { channel: 'rules', emoji: '📜', description: 'Przeczytaj zasady serwera i launchera' },
];

module.exports = { ROLES, CATEGORIES, WELCOME_SCREEN, OLD_COLORS: [] };
