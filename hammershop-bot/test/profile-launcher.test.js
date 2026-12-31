'use strict';

// The Hammer Launcher server (BOT_PROFILE=launcher): the same bot with its own name, logo, channels, roles, rules and
// website – and nothing of the shop. This file runs in its own process, so the profile is set before anything loads.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const config = require('../src/lib/config');
const profile = require('../src/lib/profile');
const handle = require('../src/handlers/interactions');
const loadCommands = require('../src/commands');
const tickets = require('../src/tickets/tickets');
const stats = require('../src/features/stats');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { CATEGORIES, ROLES } = require('../src/builder/layout');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const commands = loadCommands();
let fakes;
let site;
let base;
let guild;
let ownerSid;

const channel = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const channelText = (key) => channel(key).messageList.map((m) => textOf(m.body)).join('\n');
const everything = () => guild.channels.cache.map((c) => (c.messageList ?? []).map((m) => textOf(m.body)).join('\n')).join('\n');
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    featured: website.featuredServers, level: website.panelLevel, announce: website.announce, log: website.panelLog, plus: website.panelPlus, featuredAdmin: website.panelFeatured,
    seasonChanged: website.seasonChanged, seasonDiscord: website.seasonDiscord,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  fakes.state.user = OWNER;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].join('; ') }, redirect: 'manual' });
  ownerSid = cookieOf(back, 'hs_sid');
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

const admin = async (method, route, body, raw) => {
  const res = await fetch(`${base}/api/admin/${route}`, {
    method,
    headers: { cookie: ownerSid, origin: base, ...(body && { 'content-type': 'application/json' }), ...(raw && { 'content-type': 'application/octet-stream' }) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

test('the profile: its own name, logo, rules and ticket types laid over the shop\'s settings', () => {
  assert.deepEqual([profile.name, profile.launcher, profile.shop], ['launcher', true, false]);
  assert.equal(config.brand.name, 'Hammer Launcher');
  assert.equal(config.server.logo, 'launcher');
  assert.equal(config.rules.file, 'regulamin-launcher.md');
  assert.deepEqual(config.ticketTypes.map((t) => t.id), ['order', 'support', 'bug', 'plus', 'reward', 'partner', 'apply', 'media', 'other']);
  assert.equal(config.getType('order').shopOnly, true);
  // What only a shop needs is off; the rest keeps the shop's well-tried settings.
  for (const key of ['shopStatus', 'salesReport', 'welcomeDiscount', 'promos', 'affiliates', 'balance', 'gifts', 'cart', 'deals', 'abandonedOrders']) assert.equal(Boolean(config[key].enabled), false, key);
  assert.equal(config.backups.enabled, true);
  assert.equal(config.verification.captcha, true);
  assert.deepEqual(config.overlay({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3] }, e: 2 }), { a: { b: 1, c: [3] }, d: 1, e: 2 });
});

test('/build makes the Hammer Launcher server: its name, its mark as the icon, its own channels and roles – no shop', () => {
  assert.equal(guild.name, 'Hammer Launcher');
  assert.equal(path.basename(guild.iconSet), 'logo-launcher.png');
  for (const key of ['verify', 'rules', 'welcome', 'information', 'announcements', 'roles', 'launcher', 'updates', 'news', 'plus', 'offers', 'events', 'lfg', 'voiceCreate', 'faq', 'status', 'hammershop', 'partnerships', 'partnersForum', 'media', 'streamersForum', 'mediaVideos', 'tickets', 'bugs', 'suggestions', 'chat', 'giveaways', 'leaderboard', 'boosters', 'statMembers', 'statVersion', 'statDownloads', 'ticketLogs', 'backups']) {
    assert.ok(channel(key), `#${key}`);
  }
  for (const key of ['shop', 'howToBuy', 'payments', 'restocks', 'vouches', 'proofs', 'sales', 'statShop', 'statVouches', 'roadmap', 'servers', 'streamers']) assert.equal(db.channelId(guild.id, key), null, `no #${key}`);
  assert.equal(CATEGORIES.reduce((n, c) => n + c.channels.length, 0), 42); // + 📅 wydarzenia, 🎮 szukam-ekipy, ➕ Stwórz pokój, 🤝 partnerzy and 🎥 streamerzy (forums), 📋 o-partnerstwach, 📶 status, 🔥 oferty-dnia, 🎬 zostań-media, 📹 filmy-media (🕹️ Gra teraz, 🗺️ plany, 🎮 serwery and 🎬 o-streamerach are gone)
  // No #zrzuty-ekranu; the download channel has the 📥 tray; #czat is for talking – no bot cards there.
  assert.equal(db.channelId(guild.id, 'screenshots'), null, 'no #zrzuty-ekranu');
  assert.match(channel('launcher').name, /📥/);
  assert.match(channel('statDownloads').name, /^📥/);
  assert.equal(channel('chat').messageList.length, 0, 'no cards in #czat');
  assert.deepEqual(CATEGORIES.map((c) => c.key), ['catStats', 'catWelcome', 'catLauncher', 'catPartner', 'catSupport', 'catCommunity', 'catMedia', 'catPartnerships', 'catVoice', 'catStaff', 'catLogs', 'catTickets', 'catClosed']);

  const names = guild.roles.cache.map((r) => r.name);
  for (const name of ['🔨 Hammer Launcher', '👑 CEO', '💻 Developer', '🧪 Tester', '✅ Członek', '🚀 Aktualizacje']) assert.ok(names.includes(name), name);
  for (const name of ['🔨 HammerShop', '💼 Sprzedawca', '🛍️ Klient', '🧡 Stały Klient', '📦 Dostawy']) assert.ok(!names.includes(name), `no ${name}`);
  // A small team: the bot, CEO, Co-CEO, Developer and Support – then Tester, Hammer+, Boty, Członek and the pings.
  for (const name of ['🔥 Manager', '🛡️ Administrator', '⚔️ Moderator', '🌱 Stażysta']) assert.ok(!names.includes(name), `no ${name}`);
  assert.deepEqual(ROLES.filter((r) => !r.separator).map((r) => r.name), ['🔨 Hammer Launcher', '👑 CEO', '🔱 Co-CEO', '💻 Developer', '🎧 Support', '🚀 Booster', '🧪 Tester', '🤝 Partner', '🎬 Streamer / Media', '💼 Współpraca', '💎 Hammer+', '🤖 Boty', '✅ Członek', '📢 Ogłoszenia', '🚀 Aktualizacje', '🎉 Ping giveaway', '🤝 Ping partnerski', '🛒 Ping sklep', '📅 Ping wydarzenia']);
  assert.equal(ROLES[0].key, 'brand');
  // A developer is one of the bot's admins.
  const dev = guild.addMember('300000000000000001', [db.roleId(guild.id, 'developer')]);
  assert.equal(require('../src/lib/permissions').isAdmin(dev), true);
});

test('🤝 Partner: no permissions of its own, listed above 💎 Hammer+ – and made when the bot starts on a server built before it', async () => {
  const id = (key) => db.roleId(guild.id, key);
  const partner = guild.roles.cache.get(id('partner'));
  assert.ok(partner, '/build makes it');
  assert.equal(partner.permissions.bitfield, 0n, 'a member like everyone else');
  assert.equal(partner.hoist, true);
  const pos = (key) => guild.roles.cache.get(id(key)).position;
  assert.ok(pos('tester') > pos('partner') && pos('partner') > pos('hammerPlus') && pos('hammerPlus') > pos('member'), 'between 🧪 Tester and 💎 Hammer+');
  assert.match(channelText('roles'), new RegExp(`<@&${partner.id}> – osoby z serwerów, z którymi współpracujemy – nadaje ją zespół`));
  assert.match(channelText('partnerships'), new RegExp(`a Ty dostaniesz rangę <@&${partner.id}>`));

  // A server built before the role existed: the bot makes it once, right above 💎 Hammer+, and remembers it.
  const partnerRole = require('../src/features/partnerrole');
  const old = new FakeGuild();
  const plus = await old.roles.create({ name: '💎 Hammer+', permissions: 0n });
  plus.position = 5;
  db.guild(old.id).build = { roles: { hammerPlus: plus.id } };
  const made = await partnerRole.role(old);
  assert.equal(made.name, '🤝 Partner');
  assert.equal(made.permissions.bitfield, 0n);
  assert.equal(made.position, plus.position + 1, 'right above 💎 Hammer+');
  assert.equal(db.roleId(old.id, 'partner'), made.id);
  // renamed by the team: still found by its ID, never a second one
  made.name = 'Partnerzy';
  assert.equal((await partnerRole.role(old)).id, made.id);
  assert.equal(old.roles.cache.filter((r) => /Partner/.test(r.name)).size, 1);
  // with role icons the emoji is the icon, so a role named just „Partner” is the same role
  const iconic = new FakeGuild({ features: ['ROLE_ICONS'] });
  db.guild(iconic.id);
  const r = await partnerRole.role(iconic);
  assert.equal(r.name, 'Partner');
  assert.equal((await partnerRole.role(iconic)).id, r.id);

  // 🎬 Streamer / Media: the same kind of role, right under 🤝 Partner – one for films and streams (30 December) – /build
  // makes it, and the bot on a server without it; one still called 🎬 Media is the same role (streamermedia.js renames it).
  const streamer = guild.roles.cache.get(id('media'));
  assert.ok(streamer, '/build makes 🎬 Streamer / Media');
  assert.equal(id('streamer'), null, 'no 🎥 Streamer beside it');
  assert.equal(streamer.permissions.bitfield, 0n);
  assert.ok(pos('partner') > pos('media') && pos('media') > pos('hammerPlus'), 'between 🤝 Partner and 💎 Hammer+');
  assert.match(channelText('roles'), new RegExp(`<@&${streamer.id}> – streamerzy i twórcy filmów z Hammer Launcherem – nadaje ją zespół[\\s\\S]*2–3 filmy albo streamy tygodniowo, streamerzy mają swój post na <#${db.channelId(guild.id, 'streamersForum')}>`));
  assert.match(channelText('partnerships'), new RegExp(`🎥 \\*\\*Streamujesz albo nagrywasz filmy\\?\\*\\* To ranga <@&${streamer.id}>`));
  const s = await partnerRole.role(old, 'media');
  assert.equal(s.name, '🎬 Streamer / Media');
  assert.equal(s.position, plus.position + 1, 'right above 💎 Hammer+ (Discord pushes 🤝 Partner, made before it, one up)');
  assert.equal(db.roleId(old.id, 'media'), s.id);
  assert.equal((await partnerRole.role(old, 'media')).id, s.id, 'never a second one');
  const earlier = new FakeGuild({});
  db.guild(earlier.id);
  const byName = await earlier.roles.create({ name: '🎬 Media', permissions: 0n });
  assert.equal((await partnerRole.role(earlier, 'media')).id, byName.id);

  // 💼 Współpraca (the owner, 28 December): the same kind again – under 🎬 Streamer / Media, above 💎 Hammer+; one made by hand is taken over.
  const collab = guild.roles.cache.get(id('collab'));
  assert.ok(collab, '/build makes 💼 Współpraca');
  assert.equal(collab.permissions.bitfield, 0n);
  assert.ok(pos('media') > pos('collab') && pos('collab') > pos('hammerPlus'), 'between 🎬 Streamer / Media and 💎 Hammer+');
  assert.match(channelText('roles'), new RegExp(`<@&${collab.id}> – osoby, z którymi robimy coś razem`));
  const byHand = await old.roles.create({ name: 'Współpraca', permissions: 0n });
  assert.equal((await partnerRole.role(old, 'collab')).id, byHand.id, 'the one the team made already');
});

test('every card is the launcher\'s: its own banners, download, Hammer+, bug reports – and not a word about a shop', () => {
  const files = (key) => channel(key).messageList.flatMap((m) => m.files.map((f) => f.name));
  assert.deepEqual(files('launcher'), ['hammerlauncher-launcher.png']);
  assert.deepEqual(files('plus'), ['hammerlauncher-plus.png']);
  assert.deepEqual(files('bugs'), ['hammerlauncher-bugs.png']);
  // The banners with the launcher's mark in the corner come from assets/banners-launcher/.
  assert.match(require('../src/lib/theme').bannerPath('launcher'), /banners-launcher[\\/]launcher\.png$/);
  assert.match(require('../src/lib/theme').bannerPath('tickets'), /banners[\\/]tickets\.png$/, 'a banner the launcher server has no own version of is shared');

  assert.match(channelText('launcher'), /Hammer Launcher[\s\S]*za darmo[\s\S]*FPS boost jednym kliknięciem[\s\S]*Hammer Client – nasz mod w grze/);
  assert.match(channelText('welcome'), /Witamy w Hammer Launcher[\s\S]*pobierz launcher na <#\d+>/);
  assert.match(channelText('plus'), /Hammer\+[\s\S]*Nie daje żadnej przewagi w grze[\s\S]*„Mam kod”/);
  assert.match(channelText('bugs'), /Zgłoś błąd[\s\S]*Konsola → Wyślij logi/);
  assert.match(channelText('faq'), /Skąd pobrać launcher\?[\s\S]*SmartScreen[\s\S]*Java Edition/);
  assert.match(channelText('status'), /Status usług[\s\S]*Microsoft[\s\S]*Naprawione/); // (the bot posts the outages there itself – src/features/statusalarm.js)
  assert.match(channelText('updates'), /każdą nową wersję/);
  assert.match(channelText('rules'), /Regulamin Hammer Launcher[\s\S]*§4 · Hammer\+[\s\S]*§7 · Prywatność/);
  assert.match(channelText('information'), /O Hammer Launcher[\s\S]*Przewodnik po kanałach[\s\S]*tworzy launcher i Hammer Client/);
  assert.match(channelText('staffChat'), /Poradnik zespołu[\s\S]*hammerplus nadaj[\s\S]*Panel admina/);
  // The ticket panel: the launcher's categories, and not the shop's "Zakup".
  const panel = `${channelText('tickets')}\n${JSON.stringify(channel('tickets').messageList.map((m) => m.body.components?.map((c) => (c.toJSON ? c.toJSON() : c))))}`; // (the kinds are in the dropdown)
  assert.match(panel, /Pomoc z launcherem[\s\S]*Zgłoś błąd[\s\S]*Hammer\+ i płatności[\s\S]*Rekrutacja/);
  assert.doesNotMatch(panel, /Zakup w sklepie|Przejdź do sklepu|🛒/);
  // The notification roles: Ogłoszenia, Ping giveaway and – instead of the shop's Dostawy – Aktualizacje.
  assert.match(channelText('roles'), /Aktualizacje\*\* – każda nowa wersja launchera/);
  assert.doesNotMatch(channelText('roles'), /Dostawy|Klient/);

  // HammerShop is named only as our co-creator: on its own channel (#hammershop) and under its heading in the channel guide.
  assert.match(channelText('hammershop'), /HammerShop – nasz współtwórca[\s\S]*Pluginy/);
  assert.deepEqual(files('hammershop'), ['hammerlauncher-hammershop.png']);
  const partner = channel('hammershop').id;
  const all = [...guild.channels.cache.values()]
    .filter((c) => c.id !== partner)
    .map((c) => (c.messageList ?? []).map((m) => textOf(m.body)).join('\n'))
    .join('\n')
    .replace(/### \S+ HammerShop\n> <#\d+> – HammerShop, nasz współtwórca/, '');
  for (const shopWord of [/HammerShop/, /PaysafeCard/, /Kup\*\*/, /opini[eę]/i, /koszyk/i, /saldo/i]) assert.doesNotMatch(all, shopWord);
  // „Sklep” on this server is only the launcher's own one, where looks are bought with młotki – never a shop of products.
  assert.match(channelText('plus'), /Sklep jest w launcherze[\s\S]*młotkami/);
  for (const line of all.split('\n').filter((l) => /\bSklep/.test(l))) assert.doesNotMatch(line, /pluginy|rangi na serwer|zamówieni|dostaw/i, line);
});

test('a newcomer is welcomed and, once verified, sent to the download – not to a shop', async () => {
  const welcome = require('../src/features/welcome');
  const member = guild.addMember('300000000000000009', []);
  const card = textOf(welcome.welcomeCard(member));
  assert.match(card, /Witaj w Hammer Launcher[\s\S]*Zweryfikuj się na <#\d+>[\s\S]*pobierz launcher na <#\d+>/);
  assert.match(card, /Pobierz launcher/);
  assert.doesNotMatch(card, /Sklep/);
});

test('the launcher\'s own logo emoji; everything else is the shop\'s emoji set', () => {
  const emojis = require('../src/builder/emojis');
  const ASSETS = require('../src/lib/theme').ASSETS;
  assert.ok(require('node:fs').existsSync(path.join(ASSETS, 'emojis-launcher', 'logo.png')));
  assert.ok(require('node:fs').existsSync(path.join(ASSETS, 'brand', 'logo-launcher.png')));
  assert.ok(require('node:fs').existsSync(path.join(ASSETS, 'brand', 'server-banner-launcher.png')));
  assert.ok(emojis); // the module loads with the profile's file lookup
});

test('tickets: a bug report opens like any ticket; the shop\'s commands are gone, /help and /launcher speak launcher', async () => {
  const member = guild.addMember('300000000000000002', [db.roleId(guild.id, 'member')]);
  const opened = await tickets.openTicket(member, config.getType('bug'), [{ label: 'Co nie działa?', value: 'Edytor HUD nie zapisuje pozycji' }, { label: 'Wersja launchera i Minecrafta', value: '2.6.0, 1.21.4 Fabric' }]);
  assert.match(opened.name, /^🐛.*0001$/u);
  assert.match(opened.messageList.map((m) => textOf(m.body)).join('\n'), /Edytor HUD nie zapisuje pozycji/);

  assert.deepEqual([...commands.keys()].sort(), ['announce', 'assistant', 'backup', 'blacklist', 'build', 'featured', 'giveaway', 'hammerplus', 'help', 'invites', 'knowledge', 'launcher', 'lockdown', 'panel', 'profile', 'reply', 'setup', 'stats', 'ticket', 'ticket-types', 'unlock']);
  for (const shopCommand of loadCommands.SHOP_ONLY) assert.equal(commands.has(shopCommand), false, shopCommand);

  const help = createInteraction({ guild, member: guild.members.cache.get(OWNER.id), kind: 'command', commandName: 'help' });
  await handle(help, commands);
  const helpText = textOf(lastResponse(help));
  assert.match(helpText, /Hammer Launcher – pomoc[\s\S]*\/launcher[\s\S]*Hammer\+ i launcher[\s\S]*panelu admina/);
  assert.doesNotMatch(helpText, /produkt|promocj|Kup|sklep/i);

  const card = createInteraction({ guild, member, kind: 'command', commandName: 'launcher' });
  await handle(card, commands);
  const buttons = JSON.stringify(lastResponse(card).components.map((c) => (c.toJSON ? c.toJSON() : c)));
  assert.ok(buttons.includes(`"${base}/"`) && buttons.includes(`"${base}/hammer-plus"`), 'on the launcher\'s own site the start page is the front page and Hammer+ has its own page');
});

test('the website: the front page is the launcher\'s, with its mark and the name Hammer Launcher – no shop page', async () => {
  for (const page of ['/', '/funkcje', '/hammer-plus', '/kontakt', '/hammershop']) {
    const res = await fetch(base + page);
    const html = await res.text();
    assert.equal(res.status, 200, page);
    assert.match(html, /class="logo h"[^>]*>.*Hammer<b>Launcher<\/b>/, page);
    assert.match(html, /launcher-icon(-xmas)?\.png/);
    // Nothing of the shop's own page – HammerShop appears only as the co-creator (× HammerShop next to the logo).
    assert.doesNotMatch(html, /<!--|Nowość od HammerShop|© HammerShop|aria-label="HammerShop – strona główna"|>Sklep<|href="\/launcher/, page);
    assert.match(html, /class="collab"[^>]*>.*Hammer<b>Shop<\/b>/, page);
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  }
  assert.match(await (await fetch(`${base}/`)).text(), /<title>Hammer Launcher – nasz własny launcher Minecrafta<\/title>/);
  // HammerShop has its own page here: the co-creator, what it sells, its address from config.launcher.json → partner.
  const partner = await (await fetch(`${base}/hammershop`)).text();
  assert.match(partner, /<h1[^>]*>HammerShop – współtwórca Hammer Launchera<\/h1>[\s\S]*współtworzy Hammer Launcher[\s\S]*Pluginy[\s\S]*Skrypty[\s\S]*Boty Discord[\s\S]*Serwery/);
  assert.match(partner, new RegExp(`href="${config.partner.url}"[^>]*>Odwiedź HammerShop`));
  assert.doesNotMatch(partner, /niezależny projekt|każdy prowadzi swoje|od pierwszej linijki kodu/);
  // The page's old addresses lead to the front page (test/pages-launcher.test.js has the rest); nothing → a real 404.
  for (const old of ['/launcher', '/launcher.html', '/index.html']) {
    const res = await fetch(base + old, { redirect: 'manual' });
    assert.deepEqual([res.status, res.headers.get('location')], [301, '/'], old);
  }
  assert.equal((await fetch(`${base}/cokolwiek`)).status, 404);
  for (const page of ['/admin', '/admin.html']) {
    const adminPage = await (await fetch(base + page)).text();
    assert.match(adminPage, /<title>Panel admina – Hammer Launcher<\/title>/, page);
    assert.doesNotMatch(adminPage, /HammerShop|<!--shop|<!--launcher/, page);
  }
  // „Join this server” links go out to people: the launcher's own name and mark there too.
  const join = await (await fetch(`${base}/join?server=mc.example.pl&name=Serwer`)).text();
  assert.match(join, /class="logo h"[^>]*>.*Hammer<b>Launcher<\/b>/);
  assert.match(join, /launcher-icon(-xmas)?\.png/);
  assert.doesNotMatch(join, /HammerShop|Hammer<b>Shop/);
  assert.equal((await fetch(`${base}/assets/launcher-mark.png`)).status, 200);
  assert.equal((await fetch(`${base}/assets/nie-ma.png`)).status, 404);
  assert.deepEqual((await (await fetch(`${base}/api/shop/store`)).json()).products, [], 'nothing is sold as a shop product');
});

test('the admin panel posts where the launcher server expects it, and the stat channels follow the releases', async () => {
  assert.deepEqual([stats.statNames(guild).statVersion, stats.statNames(guild).statDownloads], [stats.STAT_NAMES.statVersion(null), stats.STAT_NAMES.statDownloads(0)]);
  await admin('PUT', 'releases/file?name=Hammer-Launcher-Setup-2.6.0.exe', null, Buffer.from('MZ launcher'));
  const published = await admin('POST', 'releases', { version: '2.6.0', file: 'Hammer-Launcher-Setup-2.6.0.exe', notes: 'Pierwsza beta.', discord: true });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  const release = channel('updates').messageList.at(-1);
  assert.match(textOf(release.body), /Hammer Launcher 2\.6\.0[\s\S]*Pierwsza beta\./);
  assert.ok(JSON.stringify(release.body.allowedMentions ?? release.body.allowed_mentions ?? {}).includes(db.roleId(guild.id, 'pingUpdates')), 'the 🚀 Aktualizacje role is pinged');
  assert.equal(channel('launcher').messageList.length, 3, 'the download channel keeps just its cards (banner, launcher, Hammer Client)');

  const news = await admin('POST', 'news', { title: 'Nowy sezon', body: 'Start w piątek.', discord: true });
  assert.match(news.body.discord, /^https:\/\/discord\.com\/channels\//);
  assert.match(textOf(channel('news').messageList.at(-1).body), /Nowy sezon[\s\S]*Start w piątek\./);

  await fetch(`${base}/download`, { redirect: 'manual', headers: { cookie: ownerSid } }); // downloading needs a Discord sign-in
  const names = stats.statNames(guild);
  assert.deepEqual([names.statVersion, names.statDownloads], [stats.STAT_NAMES.statVersion('2.6.0'), stats.STAT_NAMES.statDownloads(1)]);
  assert.match(names.statVersion, /2\.6\.0$/);
  assert.equal('statShop' in names, false);

  const feed = await (await fetch(`${base}/api/launcher/news`)).json();
  assert.deepEqual([feed.release.version, feed.release.url, feed.news[0].title], ['2.6.0', `${base}/updates/Hammer-Launcher-Setup-2.6.0.exe`, 'Nowy sezon']);
});

test('„📥 Pobrania” never goes down when an old release is deleted; downloads lost that way come back once', async () => {
  const before = webStore.downloadsTotal();
  assert.ok(before >= 1);
  await admin('PUT', 'releases/file?name=Hammer-Launcher-Setup-2.6.1.exe', null, Buffer.from('MZ launcher 2'));
  assert.equal((await admin('POST', 'releases', { version: '2.6.1', file: 'Hammer-Launcher-Setup-2.6.1.exe', notes: 'Poprawki.' })).status, 200);
  await fetch(`${base}/download`, { redirect: 'manual', headers: { cookie: ownerSid } });
  assert.equal(webStore.downloadsTotal(), before + 1);
  // the owner tidies up: the old installer goes – its downloads stay in the total
  assert.equal((await admin('DELETE', 'releases/2.6.0')).status, 200);
  assert.deepEqual(webStore.releases().map((r) => r.version), ['2.6.1']);
  assert.equal(webStore.downloadsTotal(), before + 1);
  assert.equal(stats.statNames(guild).statDownloads, stats.STAT_NAMES.statDownloads(before + 1));
  assert.equal((await admin('GET', 'overview')).body.downloads.total, before + 1, 'the panel says the same');
  // and survives a restart
  webStore.flush();
  webStore.load();
  assert.equal(webStore.downloadsTotal(), before + 1);

  // A file written before the count was kept: a deleted release took its downloads away (39 → 12) – the downloads per
  // day still hold every one of them, so the missing ones come back once.
  const raw = webStore._state();
  const kept = raw.releases.gone;
  delete raw.releases.gone;
  raw.releases.list[0].downloads = 0; // as if deleted releases had all the downloads
  webStore.flush();
  webStore.load();
  const days = Object.values(webStore._state().stats.downloads).reduce((s, n) => s + n, 0);
  assert.equal(webStore.downloadsTotal(), days, 'the total is the downloads per day again');
  assert.equal(webStore._state().releases.gone, days);
  // once: the recovered number is kept, a later download adds one
  await fetch(`${base}/download`, { redirect: 'manual', headers: { cookie: ownerSid } });
  webStore.flush();
  webStore.load();
  assert.equal(webStore.downloadsTotal(), days + 1);
  assert.ok(kept >= 1);
});

test('„Motyw sezonowy”: the panel switch → the launcher feed and the Discord server (festive icon, 🎄 in the name), and back', async () => {
  const name = guild.name;
  const on = await admin('PUT', 'season', { mode: 'christmas' });
  assert.equal(on.status, 200);
  assert.deepEqual([on.body.mode, on.body.current], ['christmas', 'christmas']);
  assert.equal((await (await fetch(`${base}/api/launcher/news`)).json()).season, 'christmas');
  assert.equal(guild.name, `🎄 ${name}`);
  assert.match(guild.iconSet, /logo-launcher-christmas\.png$/);
  assert.equal((await admin('GET', 'season')).body.discord.festive, true);
  // The public pages go festive (snow, lights, the hammer in the Santa hat); the admin panel and Hammer AI keep their look.
  const home = await (await fetch(`${base}/`)).text();
  assert.match(home, /<html [^>]*data-season="christmas"/);
  assert.match(home, /favicon-32-xmas\.png/);
  assert.match(home, /launcher-icon-xmas\.png/);
  assert.doesNotMatch(await (await fetch(`${base}/admin`)).text(), /data-season|-xmas\./);

  const off = await admin('PUT', 'season', { mode: 'normal' });
  assert.deepEqual([off.body.mode, off.body.current], ['normal', null]);
  assert.equal((await (await fetch(`${base}/api/launcher/news`)).json()).season, null);
  assert.equal(guild.name, name);
  assert.doesNotMatch(guild.iconSet, /christmas/);
  const plain = await (await fetch(`${base}/`)).text();
  assert.doesNotMatch(plain, /data-season|-xmas\./);
  assert.match(plain, /favicon-32\.png/);
  assert.equal((await admin('PUT', 'season', { mode: 'zima' })).status, 400);
  await admin('PUT', 'season', { mode: 'auto' });
});
