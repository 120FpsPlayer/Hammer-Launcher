'use strict';

// Partnerships on the Hammer Launcher server: the 🤝 PARTNERSTWA category (/build, /build only:update, made by the
// feature itself), the admin panel's „Partnerstwa” tab – a partner's Discord server gets a channel with a card, its
// Minecraft server goes to the launcher's featured list – the logo upload, the announcements, and the website's
// „Partnerzy” page. And the streamers: the 🎬 MEDIA category right above it (both under 💬 SPOŁECZNOŚĆ – moved there
// once on a server built before, src/features/layoutsync.js), a channel per streamer (the kind
// „Streamer / Media”: stream channels required, their own Discord and Minecraft server optional), the kind change that moves
// the channel between the two categories, the two lists counted apart, the page's section „Streamerzy”. The partners here
// have „Własny kanał” ticked (`api` adds it) – the posts on the forums, what everybody gets without it, are in
// partner-forum.test.js. Over real HTTP
// against a local copy of the website with a fake Discord server; at the end the tab and the page in a real browser.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { navLines } = require('./helpers/panelNav');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { FakeGuild, addRemoteInvite } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { CATEGORIES, ROLES } = require('../src/builder/layout');
const { env } = require('../src/env');
const featured = require('../src/features/featured');
const partners = require('../src/features/partners');
const logos = require('../src/lib/partnerLogo');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const handle = require('../src/handlers/interactions');
const commands = require('../src/commands')();
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '200000000000000401', username: 'adminka', global_name: 'Adminka', avatar: null };
const MEMBER = { id: '200000000000000402', username: 'gracz', global_name: 'Gracz', avatar: null };
const ASSETS = path.join(__dirname, '..', 'web', 'public', 'assets');
const ICON = fs.readFileSync(path.join(ASSETS, 'launcher-icon.png')); // a real 256×256 PNG
const PHOTO = fs.readFileSync(path.join(ASSETS, 'hammershop-games.jpg')); // a real 1024×1024 JPEG

let fakes;
let site;
let base;
let guild;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, ROLES.find((r) => r.perms === 'admin').key)]);
  guild.addMember(MEMBER.id, [db.roleId(guild.id, 'member')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    featured: website.featuredForLauncher, level: website.panelLevel, log: website.panelLog, featuredAdmin: website.panelFeatured, announcements: website.panelAnnouncements, partners: website.panelPartners, media: website.panelMedia,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, admin: ADMIN, member: MEMBER })) sids[name] = await signIn(user);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});
test.afterEach(() => cleanUp()); // every test starts with no partners, whatever the one before did

let ip = 0;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';

async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}

/** → { status, body, headers, raw }. raw: bytes sent as they are (type: their content type); who: null – not signed in. */
async function call(method, pathname, { who = 'owner', body, raw, type, origin = base } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.95.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(who && { cookie: sids[who] }),
      ...(origin && method !== 'GET' && { origin }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(raw !== undefined && { 'content-type': type ?? 'application/octet-stream' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    ...(raw !== undefined && { body: raw }),
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  let parsed = null;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch {
    parsed = bytes.toString('utf8');
  }
  return { status: res.status, body: parsed, headers: res.headers, raw: bytes };
}
const api = (method, route, opts) => {
  const body = opts?.body;
  const wantsOwn = ((method === 'POST' && route === 'partners') || (method === 'PUT' && /^partners\/[^/]+$/.test(route))) && body && typeof body === 'object' && !Array.isArray(body) && !('ownChannel' in body);
  return call(method, `/api/admin/${route}`, wantsOwn ? { ...opts, body: { ...body, ownChannel: true } } : opts);
};
const channel = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const text = (ch) => ch.messageList.map((m) => textOf(m.body)).join('\n');
const logText = () => text(channel('serverLogs'));
const category = () => guild.channels.cache.get(db.build(guild.id).categories.catPartnerships);
/** The bot's categories from the top of the server down, by their layout keys. */
function categoryOrder(g = guild) {
  const keyOf = Object.fromEntries(Object.entries(db.build(g.id).categories).map(([key, id]) => [id, key]));
  return [...g.channels.cache.values()].filter((c) => c.type === ChannelType.GuildCategory).sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1)).map((c) => keyOf[c.id] ?? c.name);
}
const streamersCategory = () => guild.channels.cache.get(db.build(guild.id).categories.catMedia);
const ORDER = ['catStats', 'catWelcome', 'catLauncher', 'catPartner', 'catSupport', 'catCommunity', 'catMedia', 'catPartnerships', 'catVoice', 'catStaff', 'catLogs', 'catTickets', 'catClosed'];

/** A PNG of any size (a real one – zlib and CRCs). */
function png(width, height) {
  const chunk = (kind, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(kind, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits
  ihdr[9] = 2; // RGB
  const line = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([255, 154, 60]))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => line)))), chunk('IEND', Buffer.alloc(0))]);
}
/** A small GIF (64×64). */
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([64, 0, 64, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, 0x2c, 0, 0, 0, 0, 64, 0, 64, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b])]);

const discordPartner = (fields = {}) => ({ name: 'Kraina Craftu', kind: 'discord', description: 'Przyjazny serwer survival z eventami co tydzień.', invite: addRemoteInvite({ name: 'Kraina Craftu', icon: 'https://cdn.discordapp.com/icons/9/kraina.png', members: 1532 }).url, ...fields });
const mcPartner = (fields = {}) => ({ name: 'Blokowo', kind: 'minecraft', description: 'Skyblock z ekonomią i działkami.', address: 'Play.Blokowo.pl', mc: '1.21.4', loader: 'fabric', tags: 'skyblock, Ekonomia', ...fields });
/** A streamer of their own: only a Twitch channel – no Discord server, no Minecraft server. */
const streamer = (fields = {}) => ({ name: 'Streamik', kind: 'streamer', description: 'Streamuje survival i budowanie – wieczorami, prawie codziennie.', twitch: 'https://twitch.tv/Streamik', ...fields });
const add = (fields, opts) => api('POST', 'partners', { body: fields, ...opts });
const cleanUp = async () => {
  for (const p of [...partners.list(guild.id)]) await partners.remove(guild, p.id);
};

test('/build: 🤝 PARTNERSTWA under 💬 SPOŁECZNOŚĆ, right after 🎬 MEDIA – #o-partnerstwach in it, read-only for members, the team and the bot write', () => {
  assert.deepEqual(CATEGORIES.map((c) => c.key), ORDER);
  assert.deepEqual(categoryOrder(), ORDER);
  const cat = category();
  assert.equal(cat.name, '〔 🤝 PARTNERSTWA 〕'); // the server's category style, like the others
  const info = channel('partnerships');
  assert.equal(info.parentId, cat.id);
  assert.match(info.name, /^📋┃/);
  assert.match(text(info), new RegExp(`^# 🤝 Partnerstwa\\nWspółpracujemy z serwerami, które lubimy[\\s\\S]*Jak zostać partnerem\\?\\n> \\*\\*1\\.\\*\\* Napisz do nas – ticketem \\*\\*🤝 Partnerstwo\\*\\* na <#${channel('tickets').id}>[\\s\\S]*ogłaszamy na <#${channel('announcements').id}>`));
  // With the website's address set: the contact form (topic „Współpraca”) and the „Partnerzy” page too.
  const { postsFor } = require('../src/builder/content.launcher');
  const x = { guild, ch: (k) => `<#${db.channelId(guild.id, k)}>`, link: () => null, url: () => null, role: (k, fallback) => fallback, E: () => '•', icon: null, brand: 'Hammer Launcher' };
  const withSite = postsFor('partnerships', x, null)[0].payload;
  assert.match(textOf(withSite), /przez formularz kontaktowy na stronie \(temat \*\*Współpraca\*\*\) albo ticketem/);
  assert.ok(JSON.stringify(withSite.components.map((c) => c.toJSON())).includes(`"url":"${base}/partnerzy"`));
  const member = guild.members.cache.get(MEMBER.id);
  const support = guild.addMember('200000000000000403', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'support')]);
  assert.equal(info.permissionsFor(member).has(PermissionFlagsBits.ViewChannel), true, 'members read');
  assert.equal(info.permissionsFor(member).has(PermissionFlagsBits.SendMessages), false, 'members do not write');
  assert.equal(info.permissionsFor(support).has(PermissionFlagsBits.SendMessages), true, 'Support writes');
  assert.equal(info.permissionsFor(guild.members.cache.get(ADMIN.id)).has(PermissionFlagsBits.SendMessages), true, 'admins write');
  // The channel guide in #informacje and the staff guide name it.
  assert.match(text(channel('information')), new RegExp(`### \\S+ Partnerstwa\\n> <#${info.id}> – nasi partnerzy i jak zostać jednym z nich`));
  assert.match(text(channel('staffChat')), /\*\*Partnerstwa\*\* – zakładka w panelu/);
});

test('/build only:update on a server built before partnerships: the category and #o-partnerstwach appear in their place – once', async () => {
  const g = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild: g, mode: 'add', invokerId: g.ownerId });
  const b = db.build(g.id);
  await g.channels.cache.get(b.channels.partnerships).delete();
  await g.channels.cache.get(b.categories.catPartnerships).delete();
  const { catPartnerships: _c, ...categories } = b.categories;
  const { partnerships: _ch, ...channels } = b.channels;
  const { partnerships: _p, ...posts } = b.posts;
  db.setBuild(g.id, { ...b, categories, channels, posts });
  assert.deepEqual(categoryOrder(g).slice(5, 9), ['catCommunity', 'catMedia', 'catVoice', 'catStaff']);
  const run = async () => {
    const i = createInteraction({ guild: g, member: g.members.cache.get(g.ownerId) ?? g.addMember(g.ownerId), kind: 'command', commandName: 'build', options: { only: 'update' } });
    await handle(i, commands);
    return textOf(lastResponse(i));
  };
  const out = await run();
  assert.match(out, /Serwer zaktualizowany/);
  assert.match(out, /PARTNERSTWA/);
  assert.deepEqual(categoryOrder(g), ORDER, 'Discord puts a new category at the bottom – the bot moves it under MEDIA');
  const info = g.channels.cache.get(db.build(g.id).channels.partnerships);
  assert.equal(info.parentId, db.build(g.id).categories.catPartnerships);
  assert.match(text(info), /Jak zostać partnerem\?/);
  assert.match(await run(), /nic – serwer ma już wszystkie kanały i role/);
});

test('who may manage partners: the owner and admins, only from the panel – members and strangers never; Polish checks', async () => {
  const form = mcPartner();
  assert.equal((await api('GET', 'partners', { who: null })).status, 401);
  assert.equal((await api('GET', 'partners', { who: 'member' })).status, 403);
  assert.equal((await add(form, { who: 'member' })).status, 403);
  assert.equal((await add(form, { origin: null })).status, 403, 'CSRF: no Origin header');
  assert.equal((await add(form, { origin: 'https://evil.example' })).status, 403, 'CSRF: another site');
  assert.equal((await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png', origin: null })).status, 403);
  assert.equal((await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png', who: 'member' })).status, 403);
  assert.equal((await api('DELETE', 'partners/nie-ma', { origin: null })).status, 403);
  assert.deepEqual(partners.list(guild.id), []);
  const wrong = async (fields, message) => {
    const res = await add({ ...form, ...fields });
    assert.equal(res.status, 400, `${message}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.error, message);
  };
  await wrong({ name: '  ' }, 'Wpisz nazwę partnera.');
  await wrong({ name: 'x'.repeat(41) }, 'Nazwa może mieć najwyżej 40 znaków (teraz 41).');
  await wrong({ kind: 'facebook' }, 'Wybierz rodzaj współpracy: Discord, Minecraft, Discord + Minecraft albo Streamer / Media.');
  await wrong({ description: '' }, 'Napisz kilka słów o partnerze – opis pokaże się na karcie.');
  await wrong({ description: 'x'.repeat(2001) }, 'Opis może mieć najwyżej 2000 znaków (teraz 2001).');
  await wrong({ address: '' }, 'Wpisz adres serwera Minecraft partnera, np. mc.partner.pl.');
  await wrong({ address: 'https://blokowo.pl' }, 'Podaj adres serwera jako host albo host:port, np. mc.hammershop.pl albo mc.hammershop.pl:25566 – bez https:// i bez spacji.');
  await wrong({ tags: 'a, b, c, d, e, f' }, 'Podaj najwyżej 5 tagów – szósty, „partner”, bot dodaje sam.');
  await wrong({ icon: 'http://x.pl/a.png' }, 'Ikona musi być adresem obrazka zaczynającym się od https:// (najwyżej 300 znaków).');
  await wrong({ kind: 'discord', invite: '' }, 'Wklej link zaproszenia na serwer Discord partnera, np. https://discord.gg/abc123.');
  assert.equal((await api('POST', 'partners', { raw: 'null', type: 'application/json' })).status, 400, 'an empty form, not a crash');
  // An admin adds like the owner.
  const ok = await add(form, { who: 'admin' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.partner.addedBy, { id: ADMIN.id, name: 'Adminka' });
  await cleanUp();
});

const LONG = [
  '✦ BOTY DISCORD • GOTOWE ROZWIĄZANIA • STRONY WWW ✦',
  '',
  'Szukasz bota na serwer albo nowoczesnej strony internetowej? Ogarniemy to szybko i solidnie!',
  '',
  '► Boty Discord na zamówienie (ekonomia, tickety, weryfikacja)',
  '► Strony internetowe dla serwerów',
  '',
  'Zapraszamy na nasz serwer. '.repeat(64).trim(),
].join('\n');

test('a long description – up to 2000 characters, in lines: whole on the channel card and in the announcement, one line in the topic, its start in the launcher, folded on the page', async () => {
  assert.ok(LONG.length > 1800 && LONG.length <= 2000, String(LONG.length));
  const news = channel('announcements');
  const messy = `${LONG.replace('nowoczesnej strony', 'nowoczesnej   strony').replace(/\n/g, '\r\n')}\r\n\r\n\r\n\r\n`;
  const res = await add({ ...discordPartner({ name: 'Długi Opis' }), ...mcPartner({ name: 'Długi Opis', kind: 'both', address: 'mc.dlugi.pl' }), description: messy.replace('\r\n\r\n► Boty', '\r\n\r\n\r\n\r\n► Boty'), announce: true });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.find(guild.id, 'dlugi-opis');
  assert.equal(p.description, LONG, 'the lines kept – Windows line ends, doubled spaces and a pile of empty lines tidied');
  assert.equal(res.body.partner.description, LONG, 'the panel gets all of it');
  // The partner's channel: the whole description under the name; the topic is one line.
  const ch = guild.channels.cache.get(p.discord.channelId);
  const card = textOf(ch.messageList[0].body);
  assert.ok(card.startsWith(`# 🤝 Długi Opis\n${LONG}`), card.slice(0, 300));
  assert.ok(!ch.topic.includes('\n') && ch.topic.length <= 1024 && ch.topic.startsWith('Partner Hammer Launcher – ✦ BOTY DISCORD • GOTOWE ROZWIĄZANIA • STRONY WWW ✦ Szukasz bota'), ch.topic);
  // #ogłoszenia: every line of the description in the quote.
  const post = textOf(news.messageList.at(-1).body);
  assert.ok(post.includes(`zostaje naszym partnerem! 🧡\n${LONG.split('\n').map((l) => `> ${l}`).join('\n')}`), post.slice(0, 400));
  // The launcher's featured card holds 200 characters on one line: the start of the description.
  const server = featured.find(guild.id, p.minecraft.featuredId);
  assert.ok(server.description.length <= 200 && !server.description.includes('\n'), server.description);
  assert.match(server.description, /^✦ BOTY DISCORD • GOTOWE ROZWIĄZANIA • STRONY WWW ✦ Szukasz bota na serwer albo nowoczesnej strony internetowej\? .*…$/);
  // The website: the lines as typed, folded by the site script with „Pokaż cały opis”; a short description is not.
  await add(mcPartner({ name: 'Krótki', address: 'mc.krotki.pl' }));
  const html = (await call('GET', '/partnerzy', { who: null })).body;
  assert.ok(html.includes(`<p class="partner-desc long">✦ BOTY DISCORD • GOTOWE ROZWIĄZANIA • STRONY WWW ✦\n\nSzukasz bota`), 'the lines on the page');
  assert.equal((html.match(/<button type="button" class="partner-more" aria-expanded="false" hidden>Pokaż cały opis<\/button>/g) ?? []).length, 1, 'only the long one folds');
  assert.match(html, /<p class="partner-desc">Skyblock z ekonomią i działkami\.<\/p>/);
  // Edited back to a short one: the card, the topic and the launcher follow.
  const edit = await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Długi Opis' }), ...mcPartner({ name: 'Długi Opis', kind: 'both', address: 'mc.dlugi.pl', description: 'Teraz krótko.' }), invite: p.discord.invite } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal(featured.find(guild.id, partners.find(guild.id, p.id).minecraft.featuredId).description, 'Teraz krótko.');
  assert.match(textOf(ch.messageList[0].body), /^# 🤝 Długi Opis\nTeraz krótko\./);
  await cleanUp();
});

test('a Discord partnership: the invite is checked, a read-only channel under PARTNERSTWA with a card – name, description, people, „Dołącz do serwera”', async () => {
  const before = featured.list(guild.id).length;
  const res = await add(discordPartner());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.deepEqual([p.id, p.kind, p.discord.guildName, p.discord.memberCount, p.minecraft], ['kraina-craftu', 'discord', 'Kraina Craftu', 1532, null]);
  assert.match(p.discord.invite, /^https:\/\/discord\.gg\/p\d+$/);
  const ch = guild.channels.cache.get(p.discord.channelId);
  assert.equal(ch.parentId, category().id);
  assert.equal(ch.name, '🤝┃ᴋʀᴀɪɴᴀ-ᴄʀᴀꜰᴛᴜ', 'the server\'s channel style');
  assert.equal(ch.topic, 'Partner Hammer Launcher – Przyjazny serwer survival z eventami co tydzień.');
  const member = guild.members.cache.get(MEMBER.id);
  assert.equal(ch.permissionsFor(member).has(PermissionFlagsBits.ViewChannel), true);
  assert.equal(ch.permissionsFor(member).has(PermissionFlagsBits.SendMessages), false, 'members cannot write');
  assert.equal(ch.messageList.length, 2, 'the card and the one ping (partnerpings.test.js)');
  const card = ch.messageList[0].body;
  assert.match(textOf(card), /^# 🤝 Kraina Craftu\nPrzyjazny serwer survival z eventami co tydzień\.[\s\S]*\*\*1532 osoby\*\* na serwerze Discord[\s\S]*Discord · partner Hammer Launcher od <t:\d+:D>/);
  const json = JSON.stringify(card.components.map((c) => c.toJSON()));
  assert.ok(json.includes(`"url":"${p.discord.invite}"`) && json.includes('"label":"Dołącz do serwera"'));
  assert.ok(json.includes('"url":"https://cdn.discordapp.com/icons/9/kraina.png"'), 'the Discord server\'s icon as the thumbnail');
  assert.deepEqual(card.allowedMentions, { parse: [] });
  assert.equal(featured.list(guild.id).length, before, 'nothing in the launcher');
  assert.match(logText(), /Nowe partnerstwo: \*\*Kraina Craftu\*\* \(Discord\) · <@1>/);
  // The panel's list.
  const list = await api('GET', 'partners');
  assert.deepEqual(list.body.partners.map((x) => [x.name, x.kindLabel, x.discord.channel.id, x.image]), [['Kraina Craftu', 'Discord', ch.id, 'https://cdn.discordapp.com/icons/9/kraina.png']]);
  assert.deepEqual([list.body.info.category.id, list.body.info.max, list.body.info.featured.max], [category().id, partners.MAX_PARTNERS, 100]);
  // The same server twice, or the same name: refused.
  const again = await add(discordPartner({ name: 'Inna nazwa', invite: `https://discord.com/invite/${p.discord.code}` }));
  assert.deepEqual([again.status, again.body.error], [400, 'Serwer Discord z tego zaproszenia jest już partnerem jako „Kraina Craftu”.']);
  assert.equal((await add(discordPartner({ name: 'kraina craftu' }))).body.error, 'Partner o nazwie „Kraina Craftu” jest już na liście – wybierz inną nazwę albo edytuj tamtego partnera.');
  await cleanUp();
  assert.equal(guild.channels.cache.has(ch.id), false);
});

test('every two hours the member count is asked again: the card is edited in place (the same message), the page follows; a dead invite changes nothing', async () => {
  assert.equal(partners.REFRESH_MS, 2 * 3600_000);
  const res = await add(discordPartner());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  const ch = guild.channels.cache.get(p.discord.channelId);
  const id = ch.messageList[0].id;
  const again = (fields) => addRemoteInvite({ code: p.discord.code, guildId: p.discord.guildId, name: 'Kraina Craftu', icon: 'https://cdn.discordapp.com/icons/9/kraina.png', ...fields });
  // Nothing changed: nothing is edited.
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 0 });
  // People joined: the same card now says so.
  again({ members: 1600 });
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 1 });
  assert.equal(p.discord.memberCount, 1600);
  assert.equal(ch.messageList.length, 2, 'the card and the ping – no new message');
  assert.equal(ch.messageList[0].id, id, 'the same message, edited');
  assert.match(textOf(ch.messageList[0].body), /\*\*1600 osób\*\* na serwerze Discord/);
  assert.equal(partners.publicList(guild.id)[0].members, 1600, 'the „Partnerzy” page reads the same number');
  // Discord down, or the invite gone: the last number stays until the next round.
  again({ members: 1700, fail: Object.assign(new Error('Service Unavailable'), { status: 503 }) });
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 0, updated: 0 });
  assert.equal(p.discord.memberCount, 1600);
  again({ members: 1700, fail: Object.assign(new Error('Unknown Invite'), { status: 404, code: 10006 }) });
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 0, updated: 0 });
  // The card deleted by hand: the number is kept anyway (the next save in the panel puts the card back).
  again({ members: 1800 });
  ch.messageList.length = 0;
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 0 });
  assert.equal(p.discord.memberCount, 1800);
  await cleanUp();
});

test('Discord markdown in the description works: **bold** and the rest on the card and in the announcement, the same formatting on the page, plain words in the launcher – the name stays as typed', async () => {
  const news = channel('announcements');
  const description = '**Promo✗** – najlepsze *serwery* i __eventy__ ~~bez lagów~~\n- [Strona](https://kraina.pl) `play.kraina.pl`';
  const res = await add({ ...discordPartner({ name: 'Kraina *Craftu*' }), ...mcPartner({ name: 'Kraina *Craftu*', kind: 'both', address: 'mc.kraina.pl' }), description, announce: true });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.equal(p.description, description, 'kept as typed');
  // The channel card: the description as Discord markdown, the name still shown as typed (its stars escaped).
  const ch = guild.channels.cache.get(p.discord.channelId);
  const card = textOf(ch.messageList[0].body);
  assert.ok(card.startsWith(`# 🤝 Kraina \\*Craftu\\*\n${description}\n`), card.slice(0, 300));
  assert.equal(ch.topic, 'Partner Hammer Launcher – Promo✗ – najlepsze serwery i eventy bez lagów • Strona play.kraina.pl', 'the topic: one line, no markers');
  // #ogłoszenia: the same markdown in the quote.
  const post = textOf(news.messageList.at(-1).body);
  assert.ok(post.includes(`**Kraina \\*Craftu\\*** zostaje naszym partnerem! 🧡\n> **Promo✗** – najlepsze *serwery* i __eventy__ ~~bez lagów~~\n> - [Strona](https://kraina.pl) \`play.kraina.pl\``), post.slice(0, 400));
  // The launcher shows plain text: the words without the markers.
  assert.equal(featured.find(guild.id, p.minecraft.featuredId).description, 'Promo✗ – najlepsze serwery i eventy bez lagów • Strona play.kraina.pl');
  // The website: the same formatting as HTML, the name escaped as it is.
  const html = (await call('GET', '/partnerzy', { who: null })).body;
  assert.ok(html.includes('<h2>Kraina *Craftu*</h2>'), 'the name as typed');
  assert.ok(html.includes('<p class="partner-desc"><strong>Promo✗</strong> – najlepsze <em>serwery</em> i <u>eventy</u> <s>bez lagów</s>\n• <a href="https://kraina.pl" target="_blank" rel="noopener nofollow ugc">Strona</a> <code>play.kraina.pl</code></p>'), html.match(/<p class="partner-desc[\s\S]*?<\/p>/)?.[0]);
  // A code block left open does not swallow the rest of the card: it is closed right after the description.
  const open = await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Kraina *Craftu*' }), description: 'Adres: ```play.kraina.pl', invite: p.discord.invite } });
  assert.equal(open.status, 200, JSON.stringify(open.body));
  assert.ok(textOf(ch.messageList[0].body).startsWith('# 🤝 Kraina \\*Craftu\\*\nAdres: ```play.kraina.pl\n```'), textOf(ch.messageList[0].body).slice(0, 200));
  await cleanUp();
});

test('after a deploy the cards already on Discord are drawn again once with the new layout, and launcher entries lose the markers – nobody has to save every partner', async () => {
  const res = await add({ ...discordPartner(), ...mcPartner({ name: 'Kraina Craftu', kind: 'both', address: 'mc.kraina.pl' }), description: 'Serwer **z eventami**.' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  const ch = guild.channels.cache.get(p.discord.channelId);
  const id = ch.messageList[0].id;
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 0 }, 'a card drawn now is not drawn again');
  // As an older bot left them: a card with no layout mark, the launcher entry with the markers in it.
  delete p.discord.look;
  const entry = featured.find(guild.id, p.minecraft.featuredId);
  entry.description = 'Serwer **z eventami**.';
  ch.topic = 'Partner Hammer Launcher – Serwer **z eventami**.';
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 1 });
  assert.equal(ch.topic, 'Partner Hammer Launcher – Serwer z eventami.');
  assert.equal(ch.messageList.length, 2, 'the card and the ping – no new message');
  assert.equal(ch.messageList[0].id, id, 'the same message, edited');
  assert.equal(entry.description, 'Serwer z eventami.');
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 0 }, 'once');
  // An entry changed by hand (/featured) stays as it is.
  entry.description = 'Opis wpisany komendą /featured.';
  await partners.refreshCounts(guild);
  assert.equal(entry.description, 'Opis wpisany komendą /featured.');
  await cleanUp();
});

test('a bad invite is said in Polish – and nothing is made: a link that is no invite, a dead one, a temporary one, our own, Discord down', async () => {
  const channels = guild.channels.cache.size;
  const tryInvite = (invite) => add(discordPartner({ invite }));
  assert.equal((await tryInvite('https://example.com/abc')).body.error, 'To nie wygląda na link zaproszenia na Discorda. Wklej link w postaci https://discord.gg/abc123 albo https://discord.com/invite/abc123.');
  assert.equal((await tryInvite('discord.gg/')).status, 400);
  const dead = await tryInvite('https://discord.gg/nie-ma-takiego');
  assert.deepEqual([dead.status, dead.body.error], [400, 'To zaproszenie nie działa – wygasło albo zostało usunięte. Poproś partnera o nowe, bezterminowe zaproszenie (przy tworzeniu zaproszenia: „Wygasa po: Nigdy”).']);
  const week = addRemoteInvite({ expiresAt: Date.now() + 7 * 86_400_000 });
  assert.match((await tryInvite(week.url)).body.error, /^To zaproszenie wygaśnie \d{1,2} \S+ \d{4} – przycisk „Dołącz do serwera” przestałby wtedy działać\. Poproś partnera o zaproszenie bez terminu ważności/);
  const over = addRemoteInvite({ expiresAt: Date.now() - 1000 });
  assert.match((await tryInvite(over.url)).body.error, /^To zaproszenie nie działa/);
  const own = guild.addInvite({ code: 'naszserwer' });
  assert.equal((await tryInvite(`https://discord.gg/${own.code}`)).body.error, 'To zaproszenie prowadzi na nasz własny serwer – wklej zaproszenie na serwer partnera.');
  const down = addRemoteInvite({ fail: Object.assign(new Error('Service Unavailable'), { status: 503 }) });
  const res = await tryInvite(down.url);
  assert.equal(res.status, 502);
  assert.match(res.body.error, /^Discord nie odpowiada – nie udało się sprawdzić zaproszenia/);
  assert.deepEqual([partners.list(guild.id).length, guild.channels.cache.size], [0, channels], 'nothing kept, no channel');
});

test('a Minecraft partnership: on the launcher\'s featured list with the tag „partner” – the launcher\'s API has it at once; no channel', async () => {
  const channels = guild.channels.cache.size;
  const res = await add(mcPartner({ icon: 'https://cdn.example.com/blokowo.png' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.equal(p.discord, null);
  assert.equal(guild.channels.cache.size, channels, 'no Discord channel');
  const server = featured.find(guild.id, p.minecraft.featuredId);
  assert.deepEqual([server.name, server.address, server.tags, server.mc, server.loader, server.icon], ['Blokowo', 'play.blokowo.pl', ['partner', 'skyblock', 'ekonomia'], '1.21.4', 'fabric', null], 'no partner picture in the launcher (the owner wants logos only on the website and Discord)');
  const launcher = await call('GET', '/api/launcher/featured', { who: null });
  assert.ok(JSON.stringify(launcher.body).includes('"address":"play.blokowo.pl"'), 'the launcher reads it straight away');
  assert.equal(res.body.partner.minecraft.featured, true);
  // Its address taken by another partner – or by a featured server – is said.
  const same = await add(mcPartner({ name: 'Kopia', address: 'play.blokowo.pl' }));
  assert.equal(same.body.error, 'Serwer play.blokowo.pl jest już na liście polecanych jako Blokowo – usuń go najpierw, jeśli chcesz dodać go od nowa.');
  await cleanUp();
  assert.equal(featured.find(guild.id, server.id), null);
});

test('„Serwer specjalny”: a yes / no at the Minecraft part – first in the launcher whoever has the turn, kept by an edit that does not say it', async () => {
  const seen = async (launcher) => (await (await fetch(`${base}/api/launcher/featured`, { headers: { 'user-agent': launcher } })).json());
  for (const [i, name] of ['Pierwszy', 'Drugi'].entries()) await add(mcPartner({ name, address: `mc${i}.example.pl` }));
  const res = await add(mcPartner({ name: 'Złota Kraina', address: 'mc.zlota.pl', special: true }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.partner.minecraft.special, true);
  const now = await seen('Hammer-Launcher/2.1.1');
  assert.deepEqual([now.servers[0].name, now.servers[0].special, now.servers[0].bumped, now.servers[1].bumped], ['Złota Kraina', true, false, true]);
  assert.ok(now.nextBumpAt, 'the others go on taking turns');
  // A launcher from before it would put the bumped one first by itself – it gets the order and no mark.
  const old = await seen('Hammer-Launcher/2.0.7');
  assert.deepEqual([old.servers[0].name, old.servers.some((x) => x.bumped), old.nextBumpAt], ['Złota Kraina', false, null]);
  const id = res.body.partner.id;
  const kept = await api('PUT', `partners/${id}`, { body: mcPartner({ name: 'Złota Kraina', address: 'mc.zlota.pl', description: 'Nowy opis.' }) });
  assert.equal(kept.body.partner.minecraft.special, true, 'not said – as it was');
  const off = await api('PUT', `partners/${id}`, { body: mcPartner({ name: 'Złota Kraina', address: 'mc.zlota.pl', special: false }) });
  assert.equal(off.body.partner.minecraft.special, false);
  assert.equal((await seen('Hammer-Launcher/2.1.1')).servers.some((x) => x.special), false);
  assert.equal((await add(mcPartner({ name: 'Zwyczajny', address: 'mc.zwyczajny.pl' }))).body.partner.minecraft.special, false, 'nobody is special unless the box is ticked');
  await cleanUp();
});

test('„Discord + Minecraft”: both – the card shows the address too; the featured list being full is said before anything is made', async () => {
  const res = await add({ ...discordPartner({ name: 'Duet' }), ...mcPartner({ name: 'Duet', kind: 'both', description: 'Discord i serwer w jednym.' }) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.ok(p.discord.channelId && p.minecraft.featuredId);
  const card = textOf(guild.channels.cache.get(p.discord.channelId).messageList[0].body);
  assert.match(card, /🎮 \*\*Serwer Minecraft:\*\* `play\.blokowo\.pl` · 1\.21\.4 · Fabric/);
  assert.match(card, /znajdziesz też w Hammer Launcherze, w „Polecanych serwerach”/);
  assert.match(card, /Discord \+ Minecraft · partner Hammer Launcher/);
  // The launcher's list full: a clear sentence, no channel left behind.
  for (let i = featured.list(guild.id).length; i < featured.MAX_SERVERS; i += 1) featured.add(guild.id, { name: `Serwer ${i}`, address: `mc${i}.example.pl`, description: 'x' });
  const channels = guild.channels.cache.size;
  const full = await add({ ...discordPartner({ name: 'Za dużo' }), ...mcPartner({ name: 'Za dużo', kind: 'both', address: 'mc.zaduzo.pl' }) });
  assert.deepEqual([full.status, full.body.error], [400, 'Lista polecanych serwerów w launcherze jest pełna (100 z 100) – usuń któryś w zakładce „Polecane serwery” albo wybierz współpracę „Discord”.']);
  assert.equal(guild.channels.cache.size, channels);
  // …but an existing partner's own entry still changes.
  const edit = await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Duet' }), ...mcPartner({ name: 'Duet', kind: 'both', description: 'Nowy opis.', mc: '1.21.5' }), invite: p.discord.invite } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal(featured.find(guild.id, p.minecraft.featuredId).mc, '1.21.5');
  for (const s of [...featured.list(guild.id)]) if (s.name.startsWith('Serwer ')) featured.remove(guild.id, s.id);
  await cleanUp();
});

test('the Minecraft version from–to: one version or a range (1.26.3 read as 26.3); the launcher gets the newest; Polish checks', async () => {
  assert.deepEqual(partners.versionRange('1.21.4', '1.26.3'), { mc: '1.21.4', mcTo: '26.3' });
  assert.deepEqual(partners.versionRange('1.21.4', ''), { mc: '1.21.4', mcTo: null });
  assert.deepEqual(partners.versionRange('26.3', '26.3'), { mc: '26.3', mcTo: null }, 'the same twice is one version');
  assert.throws(() => partners.versionRange('26.3', '1.21.4'), /Wersja „do” \(1\.21\.4\) musi być nowsza niż „od” \(26\.3\)\./);
  const res = await add(mcPartner({ name: 'Zakres', address: 'mc.zakres.pl', mc: '1.21.4', mcTo: '1.26.3' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.deepEqual([p.minecraft.mc, p.minecraft.mcTo], ['1.21.4', '26.3']);
  assert.equal(featured.find(guild.id, p.minecraft.featuredId).mc, '26.3', 'a new instance from the launcher runs the newest version the server takes');
  const row = (await api('GET', 'partners')).body.partners.find((x) => x.id === p.id);
  assert.equal(row.minecraft.version, '1.21.4 – 26.3');
  assert.match((await call('GET', '/partnerzy', { who: null })).body, /Adres serwera · 1\.21\.4 – 26\.3 · Fabric/);
  const wrong = await add(mcPartner({ name: 'Zła', address: 'mc.zla.pl', mc: '26.3', mcTo: '1.20' }));
  assert.deepEqual([wrong.status, wrong.body.error], [400, 'Wersja „do” (1.20) musi być nowsza niż „od” (26.3).']);
  await cleanUp();
});

test('🎥 Streamer: an add-on to Discord (Discord + Streamer, Discord + Minecraft + Streamer) – buttons on the card, the page, the live state; never without Discord', async () => {
  const before = { ...process.env };
  process.env.TWITCH_CLIENT_ID = 'id';
  process.env.TWITCH_CLIENT_SECRET = 'secret';
  delete process.env.YOUTUBE_API_KEY;
  try {
    const res = await add(discordPartner({ name: 'Streamik', streamer: true, twitch: 'https://twitch.tv/Streamik', youtube: '@streamik', kick: '', tiktok: '@streamik' }));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const p = partners.list(guild.id)[0];
    assert.deepEqual([p.streamer.twitch, p.streamer.youtube, p.streamer.kick, p.streamer.tiktok], ['streamik', '@streamik', null, 'streamik']);
    const ch = guild.channels.cache.get(p.discord.channelId);
    const card = textOf(ch.messageList[0].body);
    assert.match(card, /> 🎥 \*\*Streamy:\*\* \[Twitch\]\(https:\/\/www\.twitch\.tv\/streamik\) · \[YouTube\]\(https:\/\/www\.youtube\.com\/@streamik\) · \[TikTok\]\(https:\/\/www\.tiktok\.com\/@streamik\)/);
    assert.match(card, /-# Gdy Streamik zacznie stream na Twitchu albo na TikToku, damy znać tutaj\./, 'only the platforms the bot follows (Twitch has keys, TikTok needs none, YouTube has not)');
    assert.match(card, /Discord \+ Streamer · partner Hammer Launcher/);
    const json = JSON.stringify(ch.messageList[0].body.components.map((c) => c.toJSON()));
    for (const url of ['https://www.twitch.tv/streamik', 'https://www.youtube.com/@streamik', 'https://www.tiktok.com/@streamik']) assert.ok(json.includes(`"url":"${url}"`), url);
    // The panel: the names, the links, what the bot follows.
    const list = (await api('GET', 'partners')).body;
    const row = list.partners.find((x) => x.id === p.id);
    assert.equal(row.kindLabel, 'Discord + Streamer');
    assert.deepEqual(row.streamer.live, []);
    assert.equal(list.info.streams.twitch.followed, true);
    assert.deepEqual(list.info.streams.youtube.missing, ['YOUTUBE_API_KEY']);
    // The page: the pill and a button per channel; a live one glows.
    p.streamer.live = { twitch: { channelId: ch.id, messageId: '1', missed: 0 } };
    const html = (await call('GET', '/partnerzy', { who: null })).body;
    assert.match(html, /<span class="pill stream">Streamer<\/span>/);
    assert.match(html, /<article class="partner-card reveal is-live">/);
    assert.match(html, /<span class="live-dot" aria-hidden="true"><\/span>Na żywo na Twitchu/);
    assert.match(html, /<a class="btn small partner-stream st-twitch on-air" href="https:\/\/www\.twitch\.tv\/streamik"[^>]*aria-label="Twitch – teraz na żywo"><svg class="ico" aria-hidden="true"><use href="#i-twitch"\/><\/svg>Twitch<span class="partner-live">na żywo<\/span><\/a>/);
    assert.match(html, /<a class="btn small partner-stream st-tiktok" href="https:\/\/www\.tiktok\.com\/@streamik"/);
    assert.match(html, /<symbol id="i-twitch"/);
    // Editing: a new Twitch name drops that live post; Discord + Minecraft + Streamer.
    const post = await ch.send({ content: '🔴 live' });
    p.streamer.live = { twitch: { channelId: ch.id, messageId: post.id, missed: 0 } };
    const edit = await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Streamik', streamer: true, twitch: 'nowykanal', tiktok: '@streamik' }), ...mcPartner({ name: 'Streamik', kind: 'both', address: 'mc.streamik.pl' }), invite: p.discord.invite } });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    assert.ok(!ch.messageList.includes(post), 'the old channel\'s live post is gone');
    const after = partners.list(guild.id)[0];
    assert.deepEqual([after.streamer.twitch, after.streamer.youtube, after.streamer.live], ['nowykanal', null, {}]);
    assert.equal(partners.kindLabel(after), 'Discord + Minecraft + Streamer');
    assert.match(textOf(ch.messageList[0].body), /Discord \+ Minecraft \+ Streamer · partner Hammer Launcher/);
    // Taking the add-on off.
    await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Streamik' }), invite: p.discord.invite } });
    assert.equal(partners.list(guild.id)[0].streamer, null);
    // Never without Discord, and never without a channel.
    const alone = await add(mcPartner({ name: 'Sam stream', address: 'mc.sam.pl', streamer: true, twitch: 'samstream' }));
    assert.deepEqual([alone.status, alone.body.error], [400, alone.body.error]);
    assert.match(alone.body.error, /Streamer działa razem z Discordem/);
    const none = await add(discordPartner({ name: 'Bez kanałów', streamer: true }));
    assert.deepEqual([none.status, none.body.error], [400, 'Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok.']);
  } finally {
    for (const k of ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET', 'YOUTUBE_API_KEY']) {
      if (before[k] === undefined) delete process.env[k];
      else process.env[k] = before[k];
    }
    await cleanUp();
  }
});

// ───────────── 🎥 Streamers: 🎬 MEDIA, together with the films (30 December) ─────────────
const childrenOf = (cat) => guild.channels.cache.filter((c) => c.parentId === cat.id).map((c) => c.id);
const labelsOf = (card) => [...JSON.stringify(card.components.map((c) => c.toJSON())).matchAll(/"label":"([^"]+)"/g)].map((m) => m[1]);

test('/build: 🎬 MEDIA right under 💬 SPOŁECZNOŚĆ, above 🤝 PARTNERSTWA – #zostań-media, the streamers\' forum, #filmy-media; the first says what a streamer gets; /build only:update adds them – once', async () => {
  const cat = streamersCategory();
  assert.equal(cat.name, '〔 🎬 MEDIA 〕');
  assert.deepEqual(categoryOrder().slice(5, 10), ['catCommunity', 'catMedia', 'catPartnerships', 'catVoice', 'catStaff']);
  const info = channel('media');
  const inOrder = (g, c) => [...g.channels.cache.values()].filter((x) => x.parentId === c.id).sort((x, y) => x.position - y.position).map((x) => x.id);
  assert.deepEqual(inOrder(guild, cat), [info.id, channel('streamersForum').id, channel('mediaVideos').id], 'the owner\'s order: zostań-media, streamerzy, filmy-media');
  assert.equal(db.build(guild.id).channels.streamers, undefined, 'no #o-streamerach any more');
  const post = text(info);
  assert.match(post, /^# 🎬 Streamer \/ Media\nNagrywasz filmy o Minecrafcie \*\*albo streamujesz\*\*\? To u nas jedna ranga\./);
  assert.match(post, /\*\*Streamy liczą się tak samo jak filmy\*\*/);
  assert.match(post, new RegExp(`Jak dołączyć\\?\\n> \\*\\*1\\.\\*\\* Otwórz ticket \\*\\*🎬 Streamer / Media\\*\\* na <#${channel('tickets').id}>[\\s\\S]*rangę <@&${db.roleId(guild.id, 'media')}>`));
  // the second card: the post on the forum, „🔴 na żywo”, their own server, one ping about a new streamer – the role, never @everyone
  assert.match(post, new RegExp(`# 🔴 Streamujesz\\? Masz u nas swój post\\nKażdy streamer ma post na <#${channel('streamersForum').id}>: linki do streamów`));
  assert.match(post, /### 🔴 Na żywo\n> Gdy zaczniesz stream na Twitchu, YouTubie, Kicku albo TikToku, w Twoim poście pojawi się \*\*„🔴 na żywo”\*\*/);
  assert.match(post, new RegExp(`> Gdy dołączy nowy streamer – i gdy podbijemy jego post – bot pinguje w nim rolę <@&${db.roleId(guild.id, 'pingPartners')}> – \\*\\*nigdy @everyone\\*\\*\\. Chcesz te pingi\\? Wybierz rolę na <#${channel('roles').id}>`));
  assert.match(post, new RegExp(`ogłaszamy na <#${channel('announcements').id}>`));
  // With the website's address set: the page's section.
  const { postsFor } = require('../src/builder/content.launcher');
  const x = { guild, ch: (k) => `<#${db.channelId(guild.id, k)}>`, link: () => null, url: () => null, role: (k, fallback) => fallback, E: () => '•', icon: null, brand: 'Hammer Launcher' };
  const [, streams] = postsFor('media', x, null);
  assert.ok(JSON.stringify(streams.payload.components.map((c) => c.toJSON())).includes(`"url":"${base}/partnerzy#streamerzy"`));
  const member = guild.members.cache.get(MEMBER.id);
  const support = guild.addMember('200000000000000404', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'support')]);
  assert.equal(info.permissionsFor(member).has(PermissionFlagsBits.ViewChannel), true, 'members read');
  assert.equal(info.permissionsFor(member).has(PermissionFlagsBits.SendMessages), false, 'members do not write');
  assert.equal(info.permissionsFor(support).has(PermissionFlagsBits.SendMessages), true, 'Support writes');
  // The channel guide in #informacje and the staff guide name them; #o-partnerstwach sends a streamer there.
  assert.match(text(channel('information')), new RegExp(`### 🎬 Media\\n> <#${info.id}> – nagrywasz albo streamujesz\\? Zobacz, co za to dostajesz\\n> <#${channel('streamersForum').id}> – nasi streamerzy i kto jest teraz na żywo\\n> <#${channel('mediaVideos').id}> – filmy i streamy naszych twórców`));
  assert.match(text(channel('staffChat')), /rodzaj \*\*Streamer \/ Media\*\* – post na forum streamerów[^\n]*duży serwer: zaznacz \*\*Własny kanał\*\*/);
  assert.match(text(channel('partnerships')), new RegExp(`Streamujesz albo nagrywasz filmy\\?\\*\\* To ranga <@&${db.roleId(guild.id, 'media')}> – co dostajesz i jak dołączyć, przeczytasz na <#${info.id}>`));

  // A server without them: /build only:update puts the category in its place, with the channels and their posts.
  const g = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild: g, mode: 'add', invokerId: g.ownerId });
  const b = db.build(g.id);
  const mine = ['media', 'streamersForum', 'mediaVideos'];
  for (const key of mine) await g.channels.cache.get(b.channels[key]).delete();
  await g.channels.cache.get(b.categories.catMedia).delete();
  const { catMedia: _c, ...categories } = b.categories;
  const without = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !mine.includes(k)));
  db.setBuild(g.id, { ...b, categories, channels: without(b.channels), posts: without(b.posts) });
  assert.deepEqual(categoryOrder(g).slice(5, 9), ['catCommunity', 'catPartnerships', 'catVoice', 'catStaff']);
  const run = async () => {
    const i = createInteraction({ guild: g, member: g.members.cache.get(g.ownerId) ?? g.addMember(g.ownerId), kind: 'command', commandName: 'build', options: { only: 'update' } });
    await handle(i, commands);
    return textOf(lastResponse(i));
  };
  const out = await run();
  assert.match(out, /Serwer zaktualizowany/);
  assert.match(out, /MEDIA/);
  assert.deepEqual(categoryOrder(g), ORDER, 'the new category goes right under SPOŁECZNOŚĆ, above PARTNERSTWA');
  const now = () => db.build(g.id).channels;
  const newCat = g.channels.cache.get(db.build(g.id).categories.catMedia);
  assert.deepEqual(inOrder(g, newCat), mine.map((key) => now()[key]));
  assert.match(text(g.channels.cache.get(now().media)), /Jak dołączyć\?/);
  assert.match(await run(), /nic – serwer ma już wszystkie kanały i role/);

  // „Własny kanał”: under the three, and the update leaves it alone.
  const { partner } = await partners.add(g, streamer({ ownChannel: true }), OWNER.id);
  const own = g.channels.cache.get(partner.discord.channelId);
  assert.equal(inOrder(g, newCat).at(-1), own.id, 'under #filmy-media');
  await run();
  assert.ok(g.channels.cache.has(own.id), 'the streamer\'s channel is not in the layout – the update leaves it');
  assert.equal(own.messageList.length, 2, 'the card and the ping');
  await partners.remove(g, partner.id);
});

test('a streamer with only a Twitch channel: a read-only channel 🎥┃nick under 🎬 MEDIA with a card that says „Streamer / Media” – no invite, no server in the launcher; the panel lists it with where its channel is', async () => {
  const before = { featured: featured.list(guild.id).length, partners: childrenOf(category()).length };
  const res = await add(streamer());
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.deepEqual([p.id, p.kind, p.minecraft], ['streamik', 'streamer', null]);
  // Our channel is kept in p.discord – what would describe a server of their own is all null.
  const { channelId, messageId, look, post, ...server } = p.discord;
  assert.equal(post, false, 'a channel of its own – not a post');
  assert.deepEqual(server, { invite: null, code: null, guildId: null, guildName: null, guildIcon: null, memberCount: null });
  assert.ok(channelId && messageId && Number.isInteger(look));
  assert.deepEqual([p.streamer.twitch, p.streamer.youtube, p.streamer.kick, p.streamer.tiktok], ['streamik', null, null, null]);
  const ch = guild.channels.cache.get(channelId);
  assert.equal(ch.parentId, streamersCategory().id, 'under 🎬 MEDIA');
  assert.equal(childrenOf(category()).length, before.partners, 'nothing new under 🤝 PARTNERSTWA');
  assert.equal(ch.name, '🎥┃ꜱᴛʀᴇᴀᴍɪᴋ', 'the server\'s channel style, with 🎥');
  assert.equal(ch.topic, 'Streamer Hammer Launcher – Streamuje survival i budowanie – wieczorami, prawie codziennie.');
  const member = guild.members.cache.get(MEMBER.id);
  const support = guild.addMember('200000000000000405', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'support')]);
  assert.equal(ch.permissionsFor(member).has(PermissionFlagsBits.ViewChannel), true);
  assert.equal(ch.permissionsFor(member).has(PermissionFlagsBits.SendMessages), false, 'members cannot write');
  assert.equal(ch.permissionsFor(support).has(PermissionFlagsBits.SendMessages), true, 'the team writes');
  assert.equal(ch.messageList.length, 2, 'the card and the ping');
  const card = ch.messageList[0].body;
  assert.equal(ch.messageList[0].id, messageId);
  const words = textOf(card);
  assert.match(words, /^# 🎥 Streamik\nStreamuje survival i budowanie – wieczorami, prawie codziennie\.[\s\S]*> 🎥 \*\*Streamy:\*\* \[Twitch\]\(https:\/\/www\.twitch\.tv\/streamik\)[\s\S]*-# Streamer \/ Media Hammer Launcher · z nami od <t:\d+:D>/);
  assert.doesNotMatch(words, /Serwer Discord|Serwer Minecraft|na serwerze Discord|partner Hammer Launcher|Polecanych serwerach/, 'only what the streamer has');
  assert.deepEqual(labelsOf(card), ['Twitch'], 'a button to the stream – no „Dołącz do serwera” without an invite');
  assert.ok(JSON.stringify(card.components.map((c) => c.toJSON())).includes('"url":"https://www.twitch.tv/streamik"'));
  assert.deepEqual(card.allowedMentions, { parse: [] });
  assert.equal(featured.list(guild.id).length, before.featured, 'nothing in the launcher');
  assert.match(logText(), /🎥 Nowy streamer: \*\*Streamik\*\* · <@1>/);
  // The panel's journal files a streamer's lines under the same tab as the partners'.
  const { areaOf } = require('../src/web/activity');
  assert.deepEqual(['🎥 Nowy streamer: **Streamik**', '🎥 Zmieniono streamera: **Streamik**', '🎥 Usunięto streamera **Streamik**', '🤝 Nowe partnerstwo: **Kraina** (Discord)'].map(areaOf), ['partners', 'partners', 'partners', 'partners']);
  // The panel's list: „Streamer / Media”, the channel and the category it sits in; both lists counted.
  const list = await api('GET', 'partners');
  const row = list.body.partners[0];
  assert.deepEqual([row.name, row.kind, row.kindLabel, row.discord.invite, row.discord.guildName, row.discord.memberCount, row.minecraft], ['Streamik', 'streamer', 'Streamer / Media', null, null, null, null]);
  assert.deepEqual(row.discord.channel, { id: ch.id, name: ch.name, url: `https://discord.com/channels/${guild.id}/${ch.id}`, category: '〔 🎬 MEDIA 〕', post: false });
  assert.deepEqual(row.streamer.links.map((l) => l.url), ['https://www.twitch.tv/streamik']);
  const info = list.body.info;
  assert.deepEqual([info.category.id, info.count, info.max], [category().id, 0, partners.MAX_PARTNERS], 'no partner');
  assert.deepEqual(info.streamers, { category: { id: streamersCategory().id, name: '〔 🎬 MEDIA 〕' }, forum: { id: channel('streamersForum').id, name: channel('streamersForum').name }, count: 1, max: partners.MAX_STREAMERS }, 'one streamer');
  // The form's checks speak of a streamer: a stream channel is the one thing they must have.
  const wrong = async (fields, message) => {
    const r = await add(streamer({ name: 'Inny Streamer', ...fields }));
    assert.deepEqual([r.status, r.body.error], [400, message]);
  };
  await wrong({ twitch: '' }, 'Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok.');
  await wrong({ name: '' }, 'Wpisz nazwę streamera.');
  await wrong({ description: ' ' }, 'Napisz kilka słów o streamerze – opis pokaże się na karcie.');
  await wrong({ mc: '1.21.4', tags: 'survival' }, 'Wpisz adres serwera Minecraft streamera – albo wyczyść pozostałe pola serwera, jeśli streamer nie ma własnego.');
  await wrong({ invite: 'https://example.com/abc' }, 'To nie wygląda na link zaproszenia na Discorda. Wklej link w postaci https://discord.gg/abc123 albo https://discord.com/invite/abc123.');
  await wrong({ invite: 'https://discord.gg/nie-ma-takiego' }, 'To zaproszenie nie działa – wygasło albo zostało usunięte. Poproś streamera o nowe, bezterminowe zaproszenie (przy tworzeniu zaproszenia: „Wygasa po: Nigdy”).');
  await wrong({ name: 'streamik' }, 'Streamer o nazwie „Streamik” jest już na liście – wybierz inną nazwę albo edytuj tamtego streamera.');
  assert.equal(partners.list(guild.id).length, 1, 'nothing kept from the refused forms');
  assert.equal(childrenOf(streamersCategory()).length, 4, '#zostań-media, the forum, #filmy-media and the one streamer – no channel left behind');
  // Taking the streamer off removes the channel.
  const gone = await api('DELETE', `partners/${p.id}`);
  assert.deepEqual([gone.status, gone.body], [200, { ok: true, announced: null }]);
  assert.equal(guild.channels.cache.has(ch.id), false);
  assert.match(logText(), /🎥 Usunięto streamera \*\*Streamik\*\* · <@1>/);
});

test('a streamer with a Discord server and a Minecraft server of their own: both on the card and its buttons, the server in the launcher with the tag „streamer”, the member count refreshed – and taken away again', async () => {
  const invite = addRemoteInvite({ name: 'Ekipa Streamika', icon: 'https://cdn.discordapp.com/icons/7/ekipa.png', members: 842 });
  const res = await add(streamer({ invite: invite.url, youtube: '@streamik', address: 'MC.Streamik.pl', mc: '1.21.4', mcTo: '26.3', loader: 'fabric', tags: 'survival, Streamer' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.list(guild.id)[0];
  assert.deepEqual([p.kind, p.discord.invite, p.discord.code, p.discord.guildName, p.discord.memberCount], ['streamer', invite.url, invite.code, 'Ekipa Streamika', 842]);
  const ch = guild.channels.cache.get(p.discord.channelId);
  assert.equal(ch.parentId, streamersCategory().id, 'a streamer\'s channel is under 🎬 MEDIA also with a server of their own');
  assert.equal(ch.name, '🎥┃ꜱᴛʀᴇᴀᴍɪᴋ');
  const card = ch.messageList[0].body;
  const words = textOf(card);
  // The streams first, then their Discord server by its own name with the people, then the Minecraft address.
  assert.match(words, /> 🎥 \*\*Streamy:\*\* \[Twitch\]\(https:\/\/www\.twitch\.tv\/streamik\) · \[YouTube\]\(https:\/\/www\.youtube\.com\/@streamik\)\n> \S+ \*\*Serwer Discord:\*\* Ekipa Streamika · 842 osoby\n> 🎮 \*\*Serwer Minecraft:\*\* `mc\.streamik\.pl` · 1\.21\.4 – 26\.3 · Fabric\n/);
  assert.match(words, /znajdziesz też w Hammer Launcherze, w „Polecanych serwerach”/);
  assert.match(words, /-# Streamer \/ Media Hammer Launcher · z nami od <t:\d+:D>/);
  assert.deepEqual(labelsOf(card), ['Twitch', 'YouTube', 'Dołącz do serwera'], 'the streams, then the invite');
  const json = JSON.stringify(card.components.map((c) => c.toJSON()));
  assert.ok(json.includes(`"url":"${invite.url}"`));
  assert.ok(json.includes('"url":"https://cdn.discordapp.com/icons/7/ekipa.png"'), 'their Discord server\'s icon as the thumbnail');
  // The launcher: the tag players see is „streamer” (a partner's server says „partner”).
  const server = featured.find(guild.id, p.minecraft.featuredId);
  assert.deepEqual([server.name, server.address, server.tags, server.mc, server.loader, server.icon], ['Streamik', 'mc.streamik.pl', ['streamer', 'survival'], '26.3', 'fabric', null]);
  assert.deepEqual(p.minecraft.tags, ['survival'], 'kept without the tag the bot adds');
  assert.ok(JSON.stringify((await call('GET', '/api/launcher/featured', { who: null })).body).includes('"address":"mc.streamik.pl"'));
  const row = (await api('GET', 'partners')).body.partners[0];
  assert.deepEqual([row.kindLabel, row.discord.invite, row.discord.guildName, row.discord.memberCount, row.minecraft.address, row.minecraft.featured], ['Streamer / Media', invite.url, 'Ekipa Streamika', 842, 'mc.streamik.pl', true]);
  // Their Discord server cannot be someone else's too, and a dead invite is said about a streamer.
  const again = await add(discordPartner({ name: 'Inna nazwa', invite: invite.url }));
  assert.deepEqual([again.status, again.body.error], [400, 'Serwer Discord z tego zaproszenia jest już na liście – to serwer streamera „Streamik”.']);
  assert.equal((await add(streamer({ name: 'Drugi', twitch: 'drugi', tags: 'a, b, c, d, e, f', address: 'mc.drugi.pl' }))).body.error, 'Podaj najwyżej 5 tagów – szósty, „streamer”, bot dodaje sam.');
  // People joined their server: the same card says so after the refresh round.
  const id = ch.messageList[0].id;
  addRemoteInvite({ code: invite.code, guildId: p.discord.guildId, name: 'Ekipa Streamika', icon: 'https://cdn.discordapp.com/icons/7/ekipa.png', members: 900 });
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 1, updated: 1 });
  assert.equal(ch.messageList[0].id, id, 'the same message, edited');
  assert.match(textOf(ch.messageList[0].body), /\*\*Serwer Discord:\*\* Ekipa Streamika · 900 osób/);
  // Edited without the invite and the server: the channel and its card stay, the launcher's entry goes.
  const edit = await api('PUT', `partners/${p.id}`, { body: streamer({ youtube: '@streamik' }) });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.deepEqual([p.discord.channelId, p.discord.messageId, p.discord.invite, p.discord.code, p.discord.guildId, p.discord.memberCount, p.minecraft], [ch.id, id, null, null, null, null, null]);
  assert.equal(featured.find(guild.id, server.id), null);
  assert.deepEqual(labelsOf(ch.messageList[0].body), ['Twitch', 'YouTube']);
  assert.doesNotMatch(textOf(ch.messageList[0].body), /Serwer Discord|Serwer Minecraft/);
  assert.match(logText(), /🎥 Zmieniono streamera: \*\*Streamik\*\* · <@1>/);
  // No invite to ask about – nothing to do in the refresh round…
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 0, updated: 0 });
  // …but a card left by an older layout is still drawn again, once.
  delete p.discord.look;
  ch.topic = 'stary temat';
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 0, updated: 1 });
  assert.equal(ch.topic, 'Streamer Hammer Launcher – Streamuje survival i budowanie – wieczorami, prawie codziennie.');
  assert.deepEqual([ch.messageList.length, ch.messageList[0].id, Number.isInteger(p.discord.look)], [2, id, true]);
  assert.deepEqual(await partners.refreshCounts(guild), { checked: 0, updated: 0 }, 'once');
  await cleanUp();
});

test('the streamer feature makes 🎬 MEDIA itself when the server has none – right above 🤝 PARTNERSTWA', async () => {
  const b = db.build(guild.id);
  const inside = ['media', 'streamersForum', 'mediaVideos'].map(channel);
  for (const c of inside) await c.setParent(null);
  await streamersCategory().delete();
  assert.equal(categoryOrder().includes('catMedia'), false);
  assert.equal((await api('GET', 'partners')).body.info.streamers.category, null, 'the tab says the category is not there yet');
  const res = await add(streamer({ name: 'Pierwszy Streamer' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(categoryOrder(), ORDER, 'in its place, not at the bottom of the server');
  assert.notEqual(db.build(guild.id).categories.catMedia, b.categories.catMedia);
  assert.equal(streamersCategory().name, '〔 🎬 MEDIA 〕');
  assert.equal(db.build(guild.id).categories.catPartnerships, b.categories.catPartnerships, 'the partners\' category is left alone');
  const ch = guild.channels.cache.get(partners.find(guild.id, 'pierwszy-streamer').discord.channelId);
  assert.equal(ch.parentId, streamersCategory().id);
  assert.equal(ch.permissionsFor(guild.members.cache.get(MEMBER.id)).has(PermissionFlagsBits.SendMessages), false, 'read-only there too');
  for (const c of inside) await c.setParent(streamersCategory().id);
  await cleanUp();
});

test('changing the kind between a partner and a streamer moves the channel to the other category and renames it (🤝 ↔ 🎥) – the same channel, the same card; streamer → Minecraft deletes it', async () => {
  const invite = addRemoteInvite({ name: 'Zmienny', icon: 'https://cdn.discordapp.com/icons/9/zmienny.png', members: 310 });
  const created = await add(discordPartner({ name: 'Zmienny', invite: invite.url }));
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const p = partners.find(guild.id, created.body.partner.id);
  const ch = guild.channels.cache.get(p.discord.channelId);
  const cardId = ch.messageList[0].id;
  assert.deepEqual([ch.parentId, ch.name], [category().id, '🤝┃ᴢᴍɪᴇɴɴʏ']);
  const member = guild.members.cache.get(MEMBER.id);
  const overwrites = () => JSON.stringify(ch.overwriteList.map((o) => [o.id, String(o.allow), String(o.deny)]));
  const readOnly = overwrites();
  // discord.js copies the new category's permissions onto a moved channel unless told not to – the channel must stay read-only.
  const moves = [];
  const { setParent } = ch;
  ch.setParent = function spied(id, options) {
    moves.push([id, options]);
    return setParent.call(this, id, options);
  };
  // Partner → streamer: the invite kept (their own server now), the channel under 🎬 MEDIA as 🎥┃zmienny.
  const toStreamer = await api('PUT', `partners/${p.id}`, { body: streamer({ name: 'Zmienny', invite: invite.url, twitch: 'zmienny' }) });
  assert.equal(toStreamer.status, 200, JSON.stringify(toStreamer.body));
  assert.equal(toStreamer.body.warning, null);
  assert.deepEqual([p.kind, p.discord.channelId, p.discord.messageId, p.discord.invite], ['streamer', ch.id, cardId, invite.url], 'the same channel and card');
  assert.deepEqual([ch.parentId, ch.name], [streamersCategory().id, '🎥┃ᴢᴍɪᴇɴɴʏ']);
  assert.equal(moves.length, 1);
  assert.equal(moves[0][0], streamersCategory().id);
  assert.equal(moves[0][1].lockPermissions, false, 'the channel keeps its own permissions');
  assert.equal(overwrites(), readOnly);
  assert.equal(ch.permissionsFor(member).has(PermissionFlagsBits.SendMessages), false, 'still read-only');
  assert.equal(ch.topic, 'Streamer Hammer Launcher – Streamuje survival i budowanie – wieczorami, prawie codziennie.');
  assert.deepEqual([ch.messageList[0].id, ch.messageList.length], [cardId, 2], 'the card edited in place, no second ping');
  assert.match(textOf(ch.messageList[0].body), /^# 🎥 Zmienny\n[\s\S]*\*\*Serwer Discord:\*\* Zmienny · 310 osób[\s\S]*-# Streamer \/ Media Hammer Launcher · z nami od/);
  assert.equal(toStreamer.body.partner.discord.channel.category, '〔 🎬 MEDIA 〕');
  assert.deepEqual(childrenOf(category()).includes(ch.id), false);
  // Saved again as a streamer: nothing moves.
  await api('PUT', `partners/${p.id}`, { body: streamer({ name: 'Zmienny', invite: invite.url, twitch: 'zmienny', description: 'Nowy opis.' }) });
  assert.equal(moves.length, 1);
  // Streamer → partner (Discord): back under 🤝 PARTNERSTWA. Discord allows two renames in ten minutes: the second
  // one worked, a third would wait – the panel says so, and the card is right anyway.
  const back = await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Zmienny', invite: invite.url, streamer: true, twitch: 'zmienny' }) });
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.deepEqual([p.kind, p.discord.channelId, p.discord.messageId, ch.parentId, ch.name], ['discord', ch.id, cardId, category().id, '🤝┃ᴢᴍɪᴇɴɴʏ']);
  assert.equal(moves.length, 2);
  assert.equal(moves[1][1].lockPermissions, false);
  assert.equal(overwrites(), readOnly);
  assert.equal(partners.kindLabel(p), 'Discord + Streamer', 'the channels stay as the add-on');
  assert.match(textOf(ch.messageList[0].body), /^# 🤝 Zmienny\n[\s\S]*\*\*310 osób\*\* na serwerze Discord[\s\S]*Discord \+ Streamer · partner Hammer Launcher od/);
  const third = await api('PUT', `partners/${p.id}`, { body: streamer({ name: 'Zmienny', twitch: 'zmienny' }) });
  assert.equal(third.status, 200, JSON.stringify(third.body));
  assert.equal(third.body.warning, 'Nazwa kanału na Discordzie zostaje na razie stara – Discord pozwala zmienić ją tylko 2 razy na 10 minut. Zapisz streamera ponownie za kilka minut.');
  assert.deepEqual([ch.parentId, p.discord.invite, p.discord.channelId], [streamersCategory().id, null, ch.id], 'moved all the same – without a server of their own now');
  assert.match(textOf(ch.messageList[0].body), /^# 🎥 Zmienny\n/);
  // A channel someone put elsewhere by hand stays where they want it.
  const own = await guild.channels.create({ name: 'MOJA KATEGORIA', type: ChannelType.GuildCategory });
  await setParent.call(ch, own.id);
  await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Zmienny', invite: invite.url }) });
  assert.equal(ch.parentId, own.id);
  assert.equal(moves.length, 3, 'no move');
  // Streamer → Minecraft: no channel of ours any more, the server in the launcher (tag „partner”).
  await api('PUT', `partners/${p.id}`, { body: streamer({ name: 'Zmienny', twitch: 'zmienny' }) });
  const mc = await api('PUT', `partners/${p.id}`, { body: mcPartner({ name: 'Zmienny', address: 'mc.zmienny.pl' }) });
  assert.equal(mc.status, 200, JSON.stringify(mc.body));
  assert.equal(guild.channels.cache.has(ch.id), false, 'the channel is deleted');
  assert.deepEqual([p.kind, p.discord, p.streamer], ['minecraft', null, null]);
  assert.deepEqual(featured.find(guild.id, p.minecraft.featuredId).tags, ['partner', 'skyblock', 'ekonomia']);
  // Minecraft → streamer with the same server: a new channel under 🎬 MEDIA, the launcher's entry now says „streamer”.
  const fid = p.minecraft.featuredId;
  const fresh = await api('PUT', `partners/${p.id}`, { body: streamer({ name: 'Zmienny', twitch: 'zmienny', address: 'mc.zmienny.pl', tags: 'skyblock' }) });
  assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
  assert.equal(guild.channels.cache.get(p.discord.channelId).parentId, streamersCategory().id);
  assert.deepEqual([p.minecraft.featuredId, featured.find(guild.id, fid).tags], [fid, ['streamer', 'skyblock']], 'the same entry');
  await own.delete();
  await cleanUp();
});

test('the two lists are counted apart – at most 300 partners and 300 streamers; each sentence says which list is full', async () => {
  const MAX = partners.MAX_PARTNERS;
  assert.deepEqual([MAX, partners.MAX_STREAMERS], [300, 300]);
  // (records put straight into the list – no channels are made)
  const fake = (i, kind) => ({ id: `${kind}-${i}`, name: `${kind} ${i}`, kind, description: 'x', icon: null, logo: null, discord: null, minecraft: null, streamer: null, addedBy: OWNER.id, addedAt: Date.now() });
  const list = partners.list(guild.id);
  for (let i = 0; i < MAX; i += 1) list.push(fake(i, 'minecraft'));
  // Partners full: no new partner of any kind – a streamer still fits.
  const fullPartners = 'Na liście może być najwyżej 300 partnerów – zakończ któreś partnerstwo, żeby dodać nowe.';
  assert.deepEqual([(await add(mcPartner())).status, (await add(mcPartner())).body.error], [400, fullPartners]);
  assert.equal((await add(discordPartner())).body.error, fullPartners);
  const s = await add(streamer());
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const p = partners.find(guild.id, 'streamik');
  const info = (await api('GET', 'partners')).body.info;
  assert.deepEqual([info.count, info.max, info.streamers.count, info.streamers.max], [MAX, MAX, 1, MAX]);
  // …but it cannot become a partner while that list is full (its channel stays where it is).
  const invite = addRemoteInvite({ name: 'Serwer Streamika' });
  const swap = await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Streamik', invite: invite.url }) });
  assert.deepEqual([swap.status, swap.body.error], [400, fullPartners]);
  assert.deepEqual([p.kind, guild.channels.cache.get(p.discord.channelId).parentId], ['streamer', streamersCategory().id]);
  // Streamers full: no new streamer, and no partner may become one – editing a streamer that is on the list still works.
  for (let i = 0; i < MAX - 1; i += 1) list.push(fake(i, 'streamer'));
  const fullStreamers = 'Na liście może być najwyżej 300 streamerów – usuń któregoś streamera, żeby dodać nowego.';
  const more = await add(streamer({ name: 'Za dużo', twitch: 'zaduzo' }));
  assert.deepEqual([more.status, more.body.error], [400, fullStreamers]);
  assert.equal((await api('PUT', 'partners/minecraft-0', { body: streamer({ name: 'minecraft 0', twitch: 'mczero' }) })).body.error, fullStreamers);
  const edit = await api('PUT', `partners/${p.id}`, { body: streamer({ description: 'Nowy opis.' }) });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  // Room on the partners' list again: the next partner is added.
  list.splice(list.findIndex((x) => x.id === 'minecraft-44'), 1);
  assert.equal((await add(mcPartner())).status, 200);
  await cleanUp();
});

test('„Ogłoś” for a streamer: „🎥 Nowy streamer” with the streams and „Ich kanał u nas” – no ping; taking them off says goodbye in their own words', async () => {
  const news = channel('announcements');
  const before = news.messageList.length;
  const invite = addRemoteInvite({ name: 'Ekipa Ogłaszanego', members: 120 });
  const res = await add(streamer({ name: 'Ogłaszany *Streamer*', invite: invite.url, kick: 'oglaszany', address: 'mc.oglaszany.pl', mc: '1.21.4', announce: true }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.announced.ok, true);
  assert.equal(news.messageList.length, before + 1);
  const post = news.messageList.at(-1);
  const p = partners.list(guild.id)[0];
  assert.match(textOf(post.body), new RegExp(`^# 🎥 Nowy streamer: Ogłaszany \\*Streamer\\*\\nZ radością ogłaszamy, że \\*\\*Ogłaszany \\\\\\*Streamer\\\\\\*\\*\\* dołącza do naszych streamerów! 🧡\\n> Streamuje survival i budowanie[\\s\\S]*> 🎥 Streamy: \\[Twitch\\]\\(https://www\\.twitch\\.tv/streamik\\) · \\[Kick\\]\\(https://kick\\.com/oglaszany\\)\\n> 🎥 Ich kanał u nas: <#${p.discord.channelId}>\\n> 🎮 Serwer Minecraft: \`mc\\.oglaszany\\.pl\` \\(1\\.21\\.4\\)`));
  assert.doesNotMatch(textOf(post.body), /Ich serwer Discord|zostaje naszym partnerem/);
  assert.deepEqual(post.body.allowedMentions, { parse: [] }, 'no ping');
  assert.ok(JSON.stringify(post.body.components.map((c) => c.toJSON())).includes(`"url":"${invite.url}"`), '„Dołącz do serwera” – they have a server of their own');
  assert.equal(webStore.announcementList()[0].title, '🎥 Nowy streamer: Ogłaszany *Streamer*');
  assert.match(logText(), /🎥 Nowy streamer: \*\*Ogłaszany Streamer\*\* – ogłoszone na Discordzie/);
  // Without a server of their own: no button to join.
  const quiet = await add(streamer({ name: 'Bez serwera', twitch: 'bezserwera', announce: true }));
  assert.equal(quiet.body.announced.ok, true);
  const second = news.messageList.at(-1);
  assert.match(textOf(second.body), new RegExp(`> 🎥 Streamy: \\[Twitch\\]\\(https://www\\.twitch\\.tv/bezserwera\\)\\n> 🎥 Ich kanał u nas: <#${partners.find(guild.id, 'bez-serwera').discord.channelId}>`));
  assert.ok(!JSON.stringify(second.body.components.map((c) => c.toJSON())).includes('Dołącz do serwera'));
  // The goodbye.
  const end = await api('DELETE', `partners/${p.id}?announce=1`);
  assert.deepEqual([end.status, end.body.announced.ok], [200, true]);
  const bye = news.messageList.at(-1);
  assert.match(textOf(bye.body), /^# 👋 Ogłaszany \*Streamer\* nie jest już naszym streamerem\n\*\*Ogłaszany \\\*Streamer\\\*\*\* nie jest już naszym streamerem\. Dziękujemy za wspólny czas i życzymy udanych streamów! 🧡/);
  assert.deepEqual(bye.body.allowedMentions, { parse: [] });
  assert.equal(guild.channels.cache.has(p.discord.channelId), false);
  assert.match(logText(), /🎥 Usunięto streamera \*\*Ogłaszany Streamer\*\* – ogłoszone na Discordzie/);
  await cleanUp();
});

test('the „Partnerzy” page: streamers in a section „Streamerzy” of their own under the partners – the same card, streams first, the live badge; publicList says who is who', async () => {
  const invite = addRemoteInvite({ name: 'Ekipa Streamika', icon: 'https://cdn.discordapp.com/icons/7/ekipa.png', members: 842 });
  await add(streamer({ invite: invite.url, youtube: '@streamik', address: 'mc.streamik.pl', mc: '1.21.4' }));
  await add(discordPartner({ name: 'Kraina Craftu', streamer: true, twitch: 'krainalive' }));
  await add(streamer({ name: 'Solo <b>', twitch: 'solo_gra' }));
  const list = partners.publicList(guild.id);
  assert.deepEqual(list.map((x) => [x.name, x.kind, x.kindLabel, x.invite, x.members, x.address]), [
    ['Solo <b>', 'streamer', 'Streamer / Media', null, null, null],
    ['Kraina Craftu', 'discord', 'Discord + Streamer', list[1].invite, 1532, null],
    ['Streamik', 'streamer', 'Streamer / Media', invite.url, 842, 'mc.streamik.pl'],
  ]);
  assert.deepEqual(list[0].streams, [{ platform: 'twitch', label: 'Twitch', url: 'https://www.twitch.tv/solo_gra', live: false }]);
  assert.ok(!('addedBy' in list[0]), 'nothing about who added what');
  // Streamik is live on Twitch right now (what the bot's last check found).
  const streamik = partners.find(guild.id, 'streamik');
  streamik.streamer.live = { twitch: { channelId: streamik.discord.channelId, messageId: '1', missed: 0 } };
  const html = (await call('GET', '/partnerzy', { who: null })).body;
  assert.equal((html.match(/<article class="partner-card/g) ?? []).length, 3);
  // The partners first; then the section with its own heading; the streamers' cards after it, newest first.
  const section = html.indexOf('<div class="sec-head partners-sec reveal" id="streamerzy">');
  assert.ok(section > 0, 'the section is there');
  assert.ok(html.indexOf('<h2>Kraina Craftu</h2>') < section, 'a partner server with the add-on stays among the partners');
  assert.ok(section < html.indexOf('<h3>Solo &lt;b&gt;</h3>') && html.indexOf('<h3>Solo &lt;b&gt;</h3>') < html.indexOf('<h3>Streamik</h3>'), 'the streamers under it');
  assert.match(html, /<p class="eyebrow stream on-air"><span class="live-dot" aria-hidden="true"><\/span>Teraz na żywo: 1<\/p><h2>Streamerzy<\/h2><p class="sub">Streamerzy, którzy grają z&nbsp;Hammer Launcherem\./);
  assert.equal((html.match(/<h2>Streamerzy<\/h2>/g) ?? []).length, 1);
  // A streamer's card: the pill first, the streams before their Discord server, the address last.
  const card = html.slice(html.indexOf('<article class="partner-card reveal is-streamer is-live">'), html.indexOf('</article>', html.indexOf('<h3>Streamik</h3>')));
  assert.match(card, /<p class="partner-kinds"><span class="pill stream">Streamer<\/span><span class="pill">Discord<\/span><span class="pill gold">Minecraft<\/span><\/p>/);
  assert.match(card, /<span class="live-dot" aria-hidden="true"><\/span>Na żywo na Twitchu/);
  assert.match(card, /<a class="btn small partner-stream st-twitch on-air" href="https:\/\/www\.twitch\.tv\/streamik"[^>]*aria-label="Twitch – teraz na żywo">/);
  assert.ok(card.indexOf('class="partner-streams"') < card.indexOf('class="partner-join"') && card.indexOf('class="partner-join"') < card.indexOf('class="partner-ip"'), 'streams, Discord, the address');
  assert.match(card, /Dołącz na Discorda<\/a><span class="partner-members">842 osoby na serwerze<\/span>/);
  assert.ok(card.includes('<code>mc.streamik.pl</code><button class="btn small" type="button" data-copy="mc.streamik.pl"'));
  // Without a server of their own: the pill and the stream, nothing to join or copy; no picture → the first letter.
  const solo = html.slice(html.indexOf('<h3>Solo &lt;b&gt;</h3>') - 400, html.indexOf('</article>', html.indexOf('<h3>Solo &lt;b&gt;</h3>')));
  assert.match(solo, /<article class="partner-card reveal is-streamer"><div class="partner-head"><span class="partner-logo none" aria-hidden="true">S<\/span>/);
  assert.match(solo, /<p class="partner-kinds"><span class="pill stream">Streamer<\/span><\/p>/);
  assert.doesNotMatch(solo, /partner-join|partner-ip"|Dołącz na Discorda/);
  assert.doesNotMatch(html, /<script>|style="/);
  // Only streamers: the section alone – no empty card, no partners' grid before it.
  await api('DELETE', `partners/${partners.find(guild.id, 'kraina-craftu').id}`);
  streamik.streamer.live = {};
  const only = (await call('GET', '/partnerzy', { who: null })).body;
  assert.doesNotMatch(only, /class="empty-card|Pierwsi partnerzy/);
  assert.match(only, /<div class="wrap partners-page">\s*<div class="sec-head partners-sec reveal" id="streamerzy"><p class="eyebrow stream"><svg class="ico" aria-hidden="true"><use href="#i-play"\/><\/svg>Streamy<\/p><h2>Streamerzy<\/h2>/);
  // Only partners: no section.
  await cleanUp();
  await add(mcPartner());
  assert.doesNotMatch((await call('GET', '/partnerzy', { who: null })).body, /id="streamerzy"|<h2>Streamerzy<\/h2>/);
  await cleanUp();
});

test('editing: the channel is renamed and its card edited in place; switching the kind adds or takes away the channel and the featured server', async () => {
  const created = await add(discordPartner({ name: 'Zmienny' }));
  const p = partners.find(guild.id, created.body.partner.id);
  const invite = p.discord.invite;
  const ch = guild.channels.cache.get(p.discord.channelId);
  const firstCard = ch.messageList[0].id;
  // A new name and description: the same channel, renamed; the same message, edited.
  const renamed = await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Zmienny Świat', description: 'Teraz z modami!', invite }) });
  assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
  assert.equal(renamed.body.warning, null);
  assert.equal(p.discord.channelId, ch.id);
  assert.equal(ch.name, '🤝┃ᴢᴍɪᴇɴɴʏ-ꜱᴡɪᴀᴛ');
  assert.deepEqual([ch.messageList[0].id, ch.messageList.length], [firstCard, 2]);
  assert.match(textOf(ch.messageList[0].body), /^# 🤝 Zmienny Świat\nTeraz z modami!/);
  assert.match(logText(), /Zmieniono partnerstwo: \*\*Zmienny Świat\*\*/);
  // Discord → both: the featured server appears, the channel stays.
  const both = await api('PUT', `partners/${p.id}`, { body: { ...discordPartner({ name: 'Zmienny Świat', invite }), ...mcPartner({ name: 'Zmienny Świat', kind: 'both', address: 'mc.zmienny.pl' }) } });
  assert.equal(both.status, 200, JSON.stringify(both.body));
  const fid = p.minecraft.featuredId;
  assert.ok(featured.find(guild.id, fid));
  assert.equal(p.discord.channelId, ch.id);
  // both → Minecraft: the channel goes, the featured server stays (the same entry).
  const mc = await api('PUT', `partners/${p.id}`, { body: mcPartner({ name: 'Zmienny Świat', address: 'mc.zmienny.pl' }) });
  assert.equal(mc.status, 200, JSON.stringify(mc.body));
  assert.equal(guild.channels.cache.has(ch.id), false);
  assert.deepEqual([p.discord, p.minecraft.featuredId], [null, fid]);
  // Minecraft → Discord: a new channel, the featured server goes.
  const dc = await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Zmienny Świat', invite }) });
  assert.equal(dc.status, 200, JSON.stringify(dc.body));
  assert.equal(featured.find(guild.id, fid), null);
  assert.equal(p.minecraft, null);
  const fresh = guild.channels.cache.get(p.discord.channelId);
  assert.equal(fresh.parentId, category().id);
  // Someone deleted the channel by hand: the panel says so, a save makes it again – and ending still works.
  await fresh.delete();
  assert.equal((await api('GET', 'partners')).body.partners[0].discord.channel, null);
  await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Zmienny Świat', invite }) });
  const again = guild.channels.cache.get(p.discord.channelId);
  assert.ok(again && again.id !== fresh.id);
  await again.delete();
  const gone = await api('DELETE', `partners/${p.id}`);
  assert.deepEqual([gone.status, gone.body], [200, { ok: true, announced: null }]);
  assert.equal(partners.find(guild.id, p.id), null);
  assert.equal((await api('PUT', `partners/${p.id}`, { body: discordPartner({ invite }) })).status, 404);
  assert.equal((await api('DELETE', `partners/${p.id}`)).status, 404);
});

test('ending each kind of partnership removes everything it made – the channel, the featured server, the card on the page', async () => {
  const d = (await add(discordPartner({ name: 'Do usunięcia D' }))).body.partner;
  const m = (await add(mcPartner({ name: 'Do usunięcia M', address: 'mc.usun.pl' }))).body.partner;
  const b = (await add({ ...discordPartner({ name: 'Do usunięcia B' }), ...mcPartner({ name: 'Do usunięcia B', kind: 'both', address: 'mc.oba.pl' }) })).body.partner;
  const page = async () => (await call('GET', '/partnerzy', { who: null })).body;
  for (const name of ['Do usunięcia D', 'Do usunięcia M', 'Do usunięcia B']) assert.ok((await page()).includes(name));
  const channelOf = (id) => partners.find(guild.id, id)?.discord?.channelId;
  const featuredOf = (id) => partners.find(guild.id, id)?.minecraft?.featuredId;
  const [dc, bc, mf, bf] = [channelOf(d.id), channelOf(b.id), featuredOf(m.id), featuredOf(b.id)];
  for (const p of [d, m, b]) assert.equal((await api('DELETE', `partners/${p.id}`)).status, 200);
  assert.equal(guild.channels.cache.has(dc) || guild.channels.cache.has(bc), false, 'the channels are gone');
  assert.equal(featured.find(guild.id, mf) || featured.find(guild.id, bf), null, 'the featured servers are gone');
  const html = await page();
  for (const name of ['Do usunięcia D', 'Do usunięcia M', 'Do usunięcia B']) assert.ok(!html.includes(name), name);
  assert.match(logText(), /Zakończono partnerstwo z \*\*Do usunięcia B\*\* · <@1>/);
});

test('the logo: checked by its bytes and pixels (not its name), kept with a hash in its name, served for good – replaced and deleted with the partner', async () => {
  const upload = (bytes, type = 'image/png') => api('PUT', 'partners/logo', { raw: bytes, type });
  // Not a picture – whatever the name or type says; too big; too small; a long strip.
  const fake = await upload(Buffer.from('to nie jest obrazek, tylko tekst udający logo.png'.repeat(3)));
  assert.deepEqual([fake.status, fake.body.error], [400, 'To nie jest obrazek PNG, JPG, WebP ani GIF – sama zmiana rozszerzenia pliku nie wystarczy. Zapisz logo w jednym z tych formatów.']);
  const big = await upload(Buffer.concat([ICON, Buffer.alloc(logos.MAX_BYTES)]));
  assert.deepEqual([big.status, big.body.error], [413, 'Ten plik ma więcej niż 2 MB – logo może mieć najwyżej 2 MB. Zmniejsz je (np. na squoosh.app) i spróbuj ponownie.']);
  assert.equal((await upload(png(16, 16))).body.error, 'Logo jest za małe (16×16 px) – wybierz obrazek co najmniej 32×32 px, najlepiej 256×256 albo większy.');
  assert.equal((await upload(png(400, 100))).body.error, 'Logo jest bardzo wydłużone (400×100 px) – na karcie byłoby cienkim paskiem. Wybierz kwadratowy obrazek, np. 512×512.');
  // A GIF sent as „image/png” (a renamed file): taken for what it is.
  const gif = await upload(GIF, 'image/png');
  assert.deepEqual([gif.status, gif.body.type, gif.body.width, gif.body.height], [200, 'gif', 64, 64]);
  const photo = await upload(PHOTO, 'image/jpeg');
  assert.deepEqual([photo.body.type, photo.body.width, photo.body.height], ['jpg', 1024, 1024]);
  // Saved with the partner: data/partners/<id>-<hash>.png, shown on the page, the panel and the Discord card.
  const first = await upload(ICON);
  assert.deepEqual([first.status, first.body.type, first.body.width], [200, 'png', 256]);
  const res = await add(discordPartner({ name: 'Z logo', logo: first.body.upload }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const p = partners.find(guild.id, 'z-logo');
  assert.match(p.logo, /^z-logo-[0-9a-f]{10}\.png$/);
  const file = path.join(db.dataDir, 'partners', p.logo);
  assert.deepEqual(fs.readFileSync(file), ICON);
  assert.equal(res.body.partner.logo, `/partnerzy/logo/${p.logo}`);
  assert.equal(res.body.partner.image, `/partnerzy/logo/${p.logo}`, 'the logo comes before the Discord icon');
  const served = await call('GET', `/partnerzy/logo/${p.logo}`, { who: null });
  assert.equal(served.status, 200);
  assert.deepEqual([served.headers.get('content-type'), served.headers.get('cache-control'), served.headers.get('x-content-type-options')], ['image/png', 'public, max-age=31536000, immutable', 'nosniff']);
  assert.deepEqual(served.raw, ICON);
  const card = guild.channels.cache.get(p.discord.channelId).messageList[0];
  assert.deepEqual(card.files.map((f) => f.name), ['partner-logo.png'], 'the card uploads the file itself');
  assert.ok(JSON.stringify(card.body.components.map((c) => c.toJSON())).includes('"url":"attachment://partner-logo.png"'));
  assert.match((await call('GET', '/partnerzy', { who: null })).body, new RegExp(`<img class="partner-logo" src="/partnerzy/logo/${p.logo}"`));
  // A token is used once it is known only; an unknown one is said.
  assert.match((await add(discordPartner({ name: 'Zły token', logo: 'abc' }))).body.error, /^Wybierz plik z logo jeszcze raz/);
  // Replaced: a new name (a new address for Cloudflare), the old file gone, the card edited with the new picture.
  const second = await upload(PHOTO, 'image/jpeg');
  const old = p.logo;
  const replaced = await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Z logo', invite: p.discord.invite, logo: second.body.upload }) });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.body));
  assert.match(p.logo, /^z-logo-[0-9a-f]{10}\.jpg$/);
  assert.equal(fs.existsSync(path.join(db.dataDir, 'partners', old)), false);
  assert.equal((await call('GET', `/partnerzy/logo/${old}`, { who: null })).status, 404);
  assert.equal((await call('GET', `/partnerzy/logo/${p.logo}`, { who: null })).headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(guild.channels.cache.get(p.discord.channelId).messageList[0].files.map((f) => f.name), ['partner-logo.jpg']);
  // Kept when the form leaves it out; taken off with null.
  await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Z logo', invite: p.discord.invite, description: 'Inny opis.' }) });
  assert.match(p.logo, /\.jpg$/);
  const kept = p.logo;
  await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Z logo', invite: p.discord.invite, logo: null }) });
  assert.equal(p.logo, null);
  assert.equal(fs.existsSync(path.join(db.dataDir, 'partners', kept)), false);
  assert.deepEqual(guild.channels.cache.get(p.discord.channelId).messageList[0].files, [], 'the card lost its picture too');
  // Deleted with the partner.
  const third = await upload(ICON);
  await api('PUT', `partners/${p.id}`, { body: discordPartner({ name: 'Z logo', invite: p.discord.invite, logo: third.body.upload }) });
  const last = p.logo;
  await api('DELETE', `partners/${p.id}`);
  assert.equal(fs.existsSync(path.join(db.dataDir, 'partners', last)), false);
  // Only names the bot makes are served – nothing else in the data folder.
  for (const bad of ['..%2Fdb.json', '%2E%2E/db.json', 'x.png', 'z-logo-0123456789.svg', `${last}%00`, '']) assert.equal((await call('GET', `/partnerzy/logo/${bad}`, { who: null })).status, 404, bad);
  assert.equal((await call('GET', '/partnerzy/logo/../../data/db.json', { who: null })).status, 404);
});

test('„Ogłoś”: a new partnership on #📢 ogłoszenia with its logo and links – no ping; ending it says goodbye (or nothing, when unticked)', async () => {
  const news = channel('announcements');
  const before = news.messageList.length;
  const logo = await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png' });
  const res = await add({ ...discordPartner({ name: 'Ogłaszany' }), ...mcPartner({ name: 'Ogłaszany', kind: 'both', address: 'mc.oglaszany.pl' }), logo: logo.body.upload, announce: true });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.announced.ok, true);
  assert.equal(news.messageList.length, before + 1);
  const post = news.messageList.at(-1);
  const p = partners.find(guild.id, 'oglaszany');
  assert.match(textOf(post.body), new RegExp(`^# 🤝 Nowe partnerstwo: Ogłaszany\\nZ radością ogłaszamy, że \\*\\*Ogłaszany\\*\\* zostaje naszym partnerem! 🧡\\n> Skyblock z ekonomią i działkami\\.[\\s\\S]*Ich serwer Discord: <#${p.discord.channelId}>[\\s\\S]*Serwer Minecraft: \`mc\\.oglaszany\\.pl\``));
  assert.deepEqual(post.body.allowedMentions, { parse: [] }, 'no ping');
  assert.ok(post.files.some((f) => f.name === 'partner-logo.png'), 'the logo next to the title');
  assert.ok(JSON.stringify(post.body.components.map((c) => c.toJSON())).includes(`"url":"${p.discord.invite}"`));
  assert.equal(webStore.announcementList()[0].url, post.url, 'in the „Ogłoszenia” tab\'s history');
  assert.match(logText(), /Nowe partnerstwo: \*\*Ogłaszany\*\* \(Discord \+ Minecraft\) – ogłoszone na Discordzie/);
  // Without the box: nothing on #ogłoszenia.
  await add(mcPartner({ name: 'Cichy', address: 'mc.cichy.pl' }));
  assert.equal(news.messageList.length, before + 1);
  // Discord will not delete the channel: nothing ends – and no goodbye goes out too early.
  const partnerChannel = guild.channels.cache.get(p.discord.channelId);
  const { delete: realDelete } = partnerChannel;
  partnerChannel.delete = async () => {
    throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
  };
  const refused = await api('DELETE', `partners/${p.id}?announce=1`);
  partnerChannel.delete = realDelete;
  assert.equal(refused.status, 502);
  assert.match(refused.body.error, /^Nie udało się usunąć kanału partnera z Discorda: botowi brakuje uprawnień/);
  assert.equal(news.messageList.length, before + 1, 'no goodbye');
  assert.ok(partners.find(guild.id, p.id), 'still a partner');
  // Ending with the goodbye: the partner is gone, its logo file not yet – the card still has it.
  const file = path.join(db.dataDir, 'partners', p.logo);
  const end = await api('DELETE', `partners/${p.id}?announce=1`);
  assert.deepEqual([end.status, end.body.announced.ok], [200, true]);
  const bye = news.messageList.at(-1);
  assert.match(textOf(bye.body), /^# 👋 Koniec partnerstwa z Ogłaszany\nNiestety nasze partnerstwo z \*\*Ogłaszany\*\* dobiegło końca\. Dziękujemy za wspólny czas i życzymy powodzenia! 🧡/);
  assert.deepEqual(bye.body.allowedMentions, { parse: [] });
  assert.deepEqual(bye.files.map((f) => f.name), ['partner-logo.png'], 'the logo, no banner');
  assert.equal(fs.existsSync(file), false, 'the file is gone afterwards');
  assert.equal(guild.channels.cache.has(p.discord.channelId), false);
  // Ending without it: no message.
  const quiet = partners.find(guild.id, 'cichy');
  const count = news.messageList.length;
  assert.deepEqual((await api('DELETE', `partners/${quiet.id}?announce=0`)).body, { ok: true, announced: null });
  assert.equal(news.messageList.length, count);
  // No #ogłoszenia: the partner is still added; the answer says why nothing was announced.
  const kept = news.id;
  guild.channels.cache.delete(kept);
  try {
    const noChannel = await add({ ...mcPartner({ name: 'Bez kanału', address: 'mc.bez.pl' }), announce: true });
    assert.equal(noChannel.status, 200);
    assert.deepEqual(noChannel.body.announced, { ok: false, error: 'Na serwerze nie ma kanału #📢 ogłoszenia – dodaj go na Discordzie komendą /zbuduj tylko:update.' });
  } finally {
    guild.channels.cache.set(kept, news);
  }
  await cleanUp();
});

test('the partner feature makes 🤝 PARTNERSTWA itself when the server has none – in its place', async () => {
  const b = db.build(guild.id);
  const info = channel('partnerships');
  await info.setParent(null);
  await category().delete();
  assert.equal(categoryOrder().includes('catPartnerships'), false);
  const res = await add(discordPartner({ name: 'Pierwszy' }));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(categoryOrder(), ORDER);
  assert.notEqual(db.build(guild.id).categories.catPartnerships, b.categories.catPartnerships);
  assert.equal(guild.channels.cache.get(partners.find(guild.id, 'pierwszy').discord.channelId).parentId, category().id);
  await info.setParent(category().id);
  await cleanUp();
});

test('the „Partnerzy” page: a friendly word before the first partner; then a card each – logo, name, description, Discord button, the address with „Kopiuj IP”', async () => {
  const empty = await call('GET', '/partnerzy', { who: null });
  assert.equal(empty.status, 200);
  assert.match(empty.body, /<title>Partnerzy – Hammer Launcher<\/title>/);
  assert.match(empty.body, /<meta name="description" content="Serwery Discord i Minecraft, z którymi współpracuje Hammer Launcher\./);
  assert.match(empty.headers.get('content-security-policy'), /^default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https: data: blob:;/);
  assert.match(empty.body, /Pierwsi partnerzy już niedługo[\s\S]*temat „Współpraca”[\s\S]*href="\/kontakt"/);
  assert.doesNotMatch(empty.body, /class="partner-card/);
  await add({ ...discordPartner({ name: 'Strona <b>&' }), ...mcPartner({ name: 'Strona <b>&', kind: 'both', description: 'Opis z <script>alert(1)</script> w środku.', address: 'mc.strona.pl' }) });
  await add(mcPartner({ name: 'Tylko MC', address: 'mc.tylko.pl', mc: '', loader: '' }));
  const html = (await call('GET', '/partnerzy', { who: null })).body;
  assert.equal((html.match(/<article class="partner-card/g) ?? []).length, 2);
  assert.ok(html.indexOf('Tylko MC') < html.indexOf('Strona &lt;b&gt;&amp;'), 'the newest first');
  assert.ok(html.includes('<h2>Strona &lt;b&gt;&amp;</h2>'));
  assert.ok(html.includes('Opis z &lt;script&gt;alert(1)&lt;/script&gt; w środku.'));
  assert.doesNotMatch(html, /<script>alert|style="/);
  assert.match(html, /<a class="btn primary small" href="https:\/\/discord\.gg\/p\d+" target="_blank" rel="noopener nofollow">[\s\S]*?Dołącz na Discorda<\/a><span class="partner-members">1532 osoby na serwerze<\/span>/);
  assert.ok(html.includes('<code>mc.strona.pl</code><button class="btn small" type="button" data-copy="mc.strona.pl"'));
  assert.ok(html.includes('Adres serwera · 1.21.4 · Fabric'));
  assert.match(html, /<span class="partner-logo none" aria-hidden="true">T<\/span>/, 'no picture: the first letter');
  assert.match(html, /<img class="partner-logo" src="https:\/\/cdn\.discordapp\.com\/icons\/9\/kraina\.png"/);
  // Linked in the main navigation (the owner looked for it there), the footer, from the /hammershop page – and in the sitemap.
  const start = (await call('GET', '/', { who: null })).body;
  assert.match(start, /<nav class="nav"[^>]*>[\s\S]*?<a href="\/polecaj">Polecaj<\/a>\s*<a href="\/partnerzy">Partnerzy<\/a>/, 'in the main navigation, visible on a laptop too');
  assert.match(start, /<nav class="foot-links"[^>]*>[\s\S]*<a href="\/partnerzy">Partnerzy<\/a>/);
  assert.match((await call('GET', '/hammershop', { who: null })).body, /<a href="\/partnerzy">zobacz naszych partnerów<\/a>/);
  assert.ok((await call('GET', '/sitemap.xml', { who: null })).body.includes(`<loc>${base}/partnerzy</loc>`));
  await cleanUp();
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();

test('the tab in a real browser: the kind chips switch the blocks, a logo goes up with a preview, the list, editing and ending – also on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  const logoFile = path.join(db.dataDir, 'logo-partnera.png');
  fs.writeFileSync(logoFile, ICON);
  const notPicture = path.join(db.dataDir, 'udaje-obrazek.png');
  fs.writeFileSync(notPicture, 'to nie jest obrazek – tylko tekst z końcówką .png, który udaje logo partnera');
  try {
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: ICON }));
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.96.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#partnerstwa`);
      await page.locator('#partner-list .empty').waitFor();
      if (w > 1000) assert.deepEqual(await navLines(page), [1, 1], 'the parts and the tabs each on one line');
      // The chips: Discord shows the invite, Minecraft the server fields, both – both.
      assert.deepEqual([await page.locator('#partner-discord').isVisible(), await page.locator('#partner-minecraft').isVisible()], [true, false]);
      await page.locator('#partner-kinds .ann-kind', { hasText: /^Minecraft$/ }).click();
      assert.deepEqual([await page.locator('#partner-discord').isVisible(), await page.locator('#partner-minecraft').isVisible()], [false, true]);
      await page.locator('#partner-kinds .ann-kind', { hasText: 'Discord + Minecraft' }).click();
      assert.deepEqual([await page.locator('#partner-discord').isVisible(), await page.locator('#partner-minecraft').isVisible()], [true, true]);
      // No „Streamer” tick on a partner any more (the owner, 16 December) – a streamer is the fourth kind.
      assert.deepEqual([await page.locator('#partner-streamer-row').isVisible(), await page.locator('#partner-streams').isVisible(), await page.locator('#partner-has').isVisible()], [false, false, false]);
      // Empty form: says what is missing.
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Wpisz nazwę partnera.');
      // A file that only pretends to be a picture: the server says no.
      await page.locator('#partner-logo-file').setInputFiles(notPicture);
      await page.waitForFunction(() => /To nie jest obrazek/.test(document.getElementById('partner-error').textContent));
      // A real logo: uploaded, previewed in the square.
      await page.locator('#partner-logo-file').setInputFiles(logoFile);
      await page.waitForFunction(() => /Logo gotowe \(256×256 px\)/.test(document.getElementById('partner-logo-hint').textContent));
      await page.waitForFunction(() => document.getElementById('partner-logo-img').complete && document.getElementById('partner-logo-img').naturalWidth === 256);
      assert.equal(await page.locator('#partner-logo-remove').isVisible(), true);
      const name = `Partner ${w}`;
      await page.locator('#partner-name').fill(name);
      await page.locator('#partner-description').fill('Survival z przyjazną społecznością i eventami w każdy weekend.');
      await page.locator('#partner-invite').fill(addRemoteInvite({ name, icon: 'https://cdn.discordapp.com/icons/1/a.png', members: 87 }).url);
      await page.locator('#partner-address').fill(`mc${w}.partner.pl`);
      await page.locator('#partner-mc').fill('1.21.4');
      await page.locator('#partner-mc-to').fill('26.3');
      await page.locator('#partner-loader').selectOption('fabric');
      await page.locator('#partner-tags').fill('survival, eventy');
      await page.locator('#partner-own').check(); // „Własny kanał” – a post on the forum without it (partner-forum.test.js)
      await page.locator('#partner-special').check(); // „Serwer specjalny” – the golden one in the launcher
      if (process.env.SHOTS) await page.locator('#partner-minecraft').screenshot({ path: `${process.env.SHOTS}-${w}.png` });
      await page.locator('#partner-announce').check();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) await page.screenshot({ path: `${shots}/partnerstwa-formularz-${w}.png`, fullPage: true });
      await page.locator('#partner-save').click();
      const item = page.locator('#partner-list .partner-item', { hasText: name });
      await item.waitFor();
      const p = partners.list(guild.id).find((x) => x.name === name);
      assert.ok(p.logo && p.discord.channelId && p.minecraft.featuredId);
      assert.equal(await item.locator('.partner-kind').textContent(), 'Discord + Minecraft');
      assert.deepEqual([p.minecraft.mc, p.minecraft.mcTo, p.streamer], ['1.21.4', '26.3', null]);
      assert.equal(p.minecraft.special, true);
      assert.match(await item.textContent(), /👑 serwer specjalny/);
      assert.equal(await item.locator('img.partner-thumb').getAttribute('src'), `/partnerzy/logo/${p.logo}`);
      assert.match(await item.locator('a.btn').first().textContent(), /^#🤝┃/);
      assert.equal(await item.locator('code.partner-ip').textContent(), `mc${w}.partner.pl · 1.21.4 – 26.3`);
      assert.equal(await page.locator('#partner-streams').isVisible(), false, 'no channels on a partner form');
      assert.match(await page.locator('#toast').textContent(), /Partner dodany i ogłoszony na Discordzie\./);
      // „Bump”: said first, then a new channel with one ping (what happens on Discord: partner-forum.test.js)
      const before = p.discord.channelId;
      await item.getByRole('button', { name: 'Bump' }).click();
      assert.match(await page.locator('#confirm-text').textContent(), /Bot usunie obecny kanał .*zrobi nowy nad kanałami innych i wyśle w nim jeden ping roli 🤝 Ping partnerski\.$/);
      await page.locator('#confirm-yes').click();
      await page.locator('#toast', { hasText: `${name} jest na samej górze – ping wysłany.` }).waitFor();
      await page.locator('#partner-list .partner-item', { hasText: name }).locator('.muted', { hasText: '· bump' }).waitFor();
      assert.notEqual(p.discord.channelId, before);
      await item.getByRole('button', { name: 'Bump' }).click();
      await page.locator('#confirm-yes').click();
      await page.locator('#toast', { hasText: 'był podbity przed chwilą' }).waitFor();
      assert.equal(await page.locator('#partner-name').inputValue(), '', 'the form is ready for the next one');
      assert.match(await page.locator('#partner-logo-hint').textContent(), /^PNG, JPG, WebP albo GIF/, 'the logo hint is back to its first words');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, 'no sideways scrolling');
      if (shots) {
        await item.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${shots}/partnerstwa-lista-${w}.png` });
      }
      // Editing: the form is filled in, the logo shown; a new description is saved.
      await item.locator('button', { hasText: 'Edytuj' }).click();
      assert.equal(await page.locator('#partner-form-title').textContent(), `Edycja: ${name}`);
      assert.equal(await page.locator('#partner-announce-row').isVisible(), false);
      assert.equal(await page.locator('#partner-logo-img').getAttribute('src'), `/partnerzy/logo/${p.logo}`);
      assert.deepEqual([await page.locator('#partner-streamer-row').isVisible(), await page.locator('#partner-mc-to').inputValue()], [false, '26.3']);
      if (shots) await page.screenshot({ path: `${shots}/partnerstwa-edycja-${w}.png`, fullPage: true });
      await page.locator('#partner-description').fill('Nowy opis po edycji.');
      await page.locator('#partner-save').click();
      await page.waitForFunction(() => /Zapisano/.test(document.getElementById('toast').textContent));
      assert.equal(partners.find(guild.id, p.id).description, 'Nowy opis po edycji.');
      // Ending: the dialog says what goes; the goodbye is ticked.
      await page.locator('#partner-list .partner-item', { hasText: name }).locator('button', { hasText: 'Zakończ' }).click();
      await page.locator('#partner-delete[open]').waitFor();
      assert.equal(await page.locator('#partner-delete-title').textContent(), `Zakończyć partnerstwo z ${name}?`);
      assert.match(await page.locator('#partner-delete-text').textContent(), new RegExp(`Bot usunie kanał #🤝┃\\S+ z Discorda i serwer mc${w}\\.partner\\.pl z polecanych w launcherze, kartę ze strony „Partnerzy” i logo\\.`));
      assert.equal(await page.locator('#partner-delete-announce').isChecked(), true);
      if (shots) await page.screenshot({ path: `${shots}/partnerstwa-zakoncz-${w}.png` });
      const posts = channel('announcements').messageList.length;
      await page.locator('#partner-delete-yes').click();
      await page.locator('#partner-list .empty').waitFor();
      assert.match(await page.locator('#toast').textContent(), /pożegnanie jest na #ogłoszenia/);
      assert.equal(channel('announcements').messageList.length, posts + 1);
      assert.equal(partners.find(guild.id, p.id), null);
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('the „Partnerzy” page in a real browser at 1366 and 390 px: no console errors, nothing wider than the screen, „Kopiuj IP” copies', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      await page.goto(`${base}/partnerzy`);
      await page.locator('.empty-card').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: empty – no sideways scrolling`);
      if (shots) await page.screenshot({ path: `${shots}/strona-partnerzy-pusta-${w}.png`, fullPage: true });
      await context.close();
    }
    const logo = await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png' });
    await add({ ...discordPartner({ name: 'Kraina Craftu' }), ...mcPartner({ name: 'Kraina Craftu', kind: 'both', address: 'mc.kraina-craftu.pl', mcTo: '26.3', description: 'Przyjazny serwer survival z eventami co tydzień i własnymi questami.' }), logo: logo.body.upload, streamer: true, twitch: 'krainacraftu', youtube: '@krainacraftu', tiktok: '@krainacraftu' });
    // live on Twitch right now (what the bot's last check found)
    const kraina = partners.list(guild.id).find((x) => x.name === 'Kraina Craftu');
    kraina.streamer.live = { twitch: { channelId: kraina.discord.channelId, messageId: '1', missed: 0 } };
    await add(mcPartner({ name: 'Blokowo', address: 'play.blokowo.pl', icon: 'https://cdn.discordapp.com/icons/2/blokowo.png' }));
    await add(discordPartner({ name: 'Ekipa Budowniczych', description: LONG }));
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: ICON }));
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      await page.goto(`${base}/partnerzy`);
      await page.locator('.partner-card').first().waitFor();
      assert.equal(await page.locator('.partner-card').count(), 3);
      assert.equal(await page.locator('.partner-card.is-live .partner-stream.on-air').textContent(), 'Twitchna żywo');
      assert.equal(await page.locator('.partner-card.is-live .partner-stream').count(), 3, 'Twitch, YouTube, TikTok');
      await page.waitForFunction(() => [...document.querySelectorAll('img.partner-logo')].every((i) => i.complete && i.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: no sideways scrolling`);
      if (shots) await page.screenshot({ path: `${shots}/strona-partnerzy-${w}.png`, fullPage: true });
      const copy = page.locator('.partner-card', { hasText: 'Kraina Craftu' }).locator('[data-copy]');
      await copy.click();
      await page.waitForFunction(() => document.querySelector('[data-copy="mc.kraina-craftu.pl"]').textContent === 'Skopiowano!');
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'mc.kraina-craftu.pl');
      assert.match(await page.locator('#toast').textContent(), /Adres mc\.kraina-craftu\.pl skopiowany/);
      // The long description: six lines and „Pokaż cały opis”, which opens it and folds it back.
      const long = page.locator('.partner-card', { hasText: 'Ekipa Budowniczych' });
      const desc = long.locator('.partner-desc');
      const more = long.locator('.partner-more');
      const lineHeight = await desc.evaluate((d) => parseFloat(getComputedStyle(d).lineHeight));
      const folded = await desc.evaluate((d) => d.clientHeight);
      assert.ok(folded <= lineHeight * 6 + 2, `${w}: folded to six lines (${folded}px)`);
      assert.equal(await more.isVisible(), true);
      assert.equal(await page.locator('.partner-more:visible').count(), 1, 'the short ones have no button');
      await more.click();
      assert.ok((await desc.evaluate((d) => d.clientHeight)) > folded * 2, `${w}: opened`);
      assert.deepEqual([await more.textContent(), await more.getAttribute('aria-expanded')], ['Zwiń opis', 'true']);
      if (shots) await page.screenshot({ path: `${shots}/strona-partnerzy-dlugi-opis-${w}.png`, fullPage: true });
      await more.click();
      assert.equal(await desc.evaluate((d) => d.clientHeight), folded);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: no sideways scrolling`);
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await cleanUp();
  }
});

test('the tab in a real browser, the kind „Streamer”: the stream channels first and required, Discord and Minecraft „opcjonalnie”, the list says „Streamer / Media” and where the channel is – also on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, ...(shots && { deviceScaleFactor: 2 }), ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: ICON }));
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.97.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      const shown = async (...ids) => Promise.all(ids.map((id) => page.locator(`#${id}`).isVisible()));
      fakes.state.user = OWNER;
      // A partner server already on the list: the streamer comes next to it.
      await add(discordPartner({ name: `Serwer ${w}`, streamer: true, kick: 'serwerlive' }));
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#partnerstwa`);
      await page.locator('#partner-list .partner-item').first().waitFor();
      assert.equal(await page.locator('#partner-count').textContent(), 'partnerzy: 1 · streamerzy: 0 · własny kanał: 1');
      assert.deepEqual(await page.locator('#partner-kinds .ann-kind').allTextContents(), ['Discord', 'Minecraft', 'Discord + Minecraft', 'Streamer / Media']);
      // The fourth chip: the channels (required) first; Discord and Minecraft only when their button is clicked; no add-on tick.
      await page.locator('#partner-kinds .ann-kind', { hasText: /^Streamer \/ Media$/ }).click();
      assert.deepEqual(await shown('partner-streams', 'partner-has', 'partner-discord', 'partner-minecraft', 'partner-streamer-row'), [true, true, false, false, false]);
      assert.deepEqual(await page.locator('#partner-has .ann-kind').allTextContents(), ['Discord', 'Minecraft']);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#partner-form > fieldset.partner-block')].map((f) => f.id)), ['partner-streams', 'partner-discord', 'partner-minecraft'], 'the channels come first');
      assert.deepEqual(await page.locator('#partner-form-title, #partner-save').allTextContents(), ['Nowy streamer / media', 'Dodaj streamera']);
      assert.deepEqual(
        await Promise.all(['name-label', 'streams-legend', 'discord-legend', 'invite-label', 'minecraft-legend', 'address-label', 'tags-hint', 'announce-label'].map((id) => page.locator(`#partner-${id}`).textContent())),
        ['Nazwa streamera', '🎥 Kanały streamera (przynajmniej jeden)', 'Discord streamera', 'Link zaproszenia na jego serwer', 'Serwer Minecraft streamera', 'Adres serwera', 'Do 5 – tag „streamer” bot dodaje sam.', 'Ogłoś nowego streamera na #📢 ogłoszenia (bez pingu)'],
      );
      assert.match(await page.locator('#partner-invite-hint').textContent(), /Nie ma własnego serwera\? Odznacz „Discord” wyżej\./);
      assert.equal(await page.locator('#partner-stream-status li').count(), 4, 'what the bot follows by itself');
      // What is missing, in a streamer's words – the channel before anything optional.
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Wpisz nazwę streamera.');
      const name = `Streamik ${w}`;
      // who they are on Discord: picked by nick – the rank and the entry in „Media” come with the same save
      const nick = `kanalowy${w}`;
      const who = guild.addMember(`2000000000000${w === 390 ? '11390' : '11366'}`, [db.roleId(guild.id, 'member')]);
      Object.assign(who.user, { username: nick, globalName: `Kanałowy ${w}` });
      who.displayName = `Kanałowy ${w}`;
      assert.equal(await page.locator('#partner-who').isVisible(), true);
      await page.locator('#partner-member-search').fill('kanalowy');
      await page.locator('#partner-member-results .creator-hit', { hasText: nick }).click();
      assert.equal(await page.locator('#partner-member-chosen-name').textContent(), `Kanałowy ${w}`);
      await page.locator('#partner-name').fill(name);
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Napisz kilka słów o streamerze – opis pokaże się na karcie.');
      await page.locator('#partner-description').fill('Streamuje survival i budowanie – **wieczorami**, prawie codziennie.');
      // „Minecraft” clicked: the server fields show – and then the address is needed.
      await page.locator('#partner-has .ann-kind', { hasText: 'Minecraft' }).click();
      assert.deepEqual(await shown('partner-discord', 'partner-minecraft'), [false, true]);
      await page.locator('#partner-mc').fill('1.21.4');
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok.');
      await page.locator('#partner-twitch').fill(`https://twitch.tv/streamik${w}`);
      await page.locator('#partner-youtube').fill(`@streamik${w}`);
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Wpisz adres serwera Minecraft streamera – albo odznacz „Minecraft”, jeśli nie ma własnego serwera.');
      // „Discord” clicked too: the invite is needed the same way.
      await page.locator('#partner-has .ann-kind', { hasText: 'Discord' }).click();
      assert.deepEqual(await shown('partner-discord', 'partner-minecraft'), [true, true]);
      await page.locator('#partner-save').click();
      assert.equal(await page.locator('#partner-error').textContent(), 'Wklej link zaproszenia na serwer Discord streamera – albo odznacz „Discord”, jeśli nie ma własnego serwera.');
      assert.equal(await wide(), true, `${w}: no sideways scrolling`);
      if (shots) await page.screenshot({ path: `${shots}/panel-streamer-formularz-${w}.png`, fullPage: true });
      // Both clicked off again: the fields go and what was typed in them is not sent – only the channels: enough.
      await page.locator('#partner-has .ann-kind', { hasText: 'Discord' }).click();
      await page.locator('#partner-has .ann-kind', { hasText: 'Minecraft' }).click();
      assert.deepEqual(await shown('partner-discord', 'partner-minecraft'), [false, false]);
      await page.locator('#partner-save').click();
      const item = page.locator('#partner-list .partner-item', { hasText: name });
      await item.waitFor();
      assert.match(await page.locator('#toast').textContent(), /Streamer dodany\./);
      const p = partners.list(guild.id).find((x) => x.name === name);
      assert.deepEqual([p.kind, p.discord.invite, p.minecraft, p.streamer.twitch, p.streamer.youtube], ['streamer', null, null, `streamik${w}`, `@streamik${w}`]);
      const media = require('../src/features/media');
      assert.deepEqual([p.member, who.roles.cache.has(db.roleId(guild.id, 'media')), media.creatorOf(guild.id, who.id)?.accounts], [who.id, true, { twitch: `streamik${w}`, youtube: `streamik${w}` }]);
      assert.match(await item.textContent(), new RegExp(`🎬 w Media jako Kanałowy ${w}`));
      const forum = channel('streamersForum');
      assert.deepEqual([guild.channels.cache.get(p.discord.channelId).parentId, p.ownChannel], [forum.id, false], 'nothing ticked: a post on the forum');
      // The list: the pill, the post with its forum, the streams – no invite, no address.
      assert.equal(await item.locator('.partner-kind').textContent(), 'Streamer / Media');
      assert.ok(await item.locator('.partner-kind.kind-streamer').count(), 'the pill has the streamer colour');
      assert.equal(await item.locator('a.btn').first().textContent(), 'Post na forum');
      assert.equal(await item.locator('.partner-where').textContent(), `#${forum.name}`);
      assert.equal(await item.locator('.partner-links a', { hasText: 'Twitch' }).getAttribute('href'), `https://www.twitch.tv/streamik${w}`);
      assert.equal(await item.locator('a[href*="discord.gg"]').count(), 0);
      assert.equal(await item.locator('code.partner-ip').count(), 0);
      const other = page.locator('#partner-list .partner-item', { hasText: `Serwer ${w}` });
      assert.equal(await other.locator('.partner-where').textContent(), 'w 〔 🤝 PARTNERSTWA 〕');
      assert.equal(await page.locator('#partner-count').textContent(), 'partnerzy: 1 · streamerzy: 1 · własny kanał: 1');
      // The cleared form is the partner one again.
      assert.deepEqual(await page.locator('#partner-form-title, #partner-save, #partner-name-label').allTextContents(), ['Nowe partnerstwo', 'Nazwa partnera', 'Dodaj partnera']);
      assert.deepEqual(await shown('partner-discord', 'partner-streams', 'partner-minecraft', 'partner-streamer-row', 'partner-has'), [true, false, false, false, false]);
      // A partner from before with the old add-on: editing shows its tick and channels – to keep it or take it off.
      await other.locator('button', { hasText: 'Edytuj' }).click();
      assert.deepEqual(await shown('partner-discord', 'partner-streamer-row', 'partner-streams'), [true, true, true]);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#partner-form > fieldset.partner-block')].map((f) => f.id)), ['partner-discord', 'partner-streams', 'partner-minecraft'], 'the add-on\'s channels under Discord');
      assert.deepEqual([await page.locator('#partner-streamer').isChecked(), await page.locator('#partner-kick').inputValue()], [true, 'serwerlive']);
      await page.locator('#partner-cancel').click();
      assert.deepEqual(await shown('partner-streamer-row', 'partner-streams'), [false, false], 'a new partner gets no add-on');
      // Editing the streamer: the form as a streamer's, the fields filled in; their own servers are added with the buttons.
      await item.locator('button', { hasText: 'Edytuj' }).click();
      assert.equal(await page.locator('#partner-form-title').textContent(), `Edycja: ${name}`);
      assert.equal(await page.locator('input[name="partner-kind"]:checked').inputValue(), 'streamer');
      assert.deepEqual(await shown('partner-streams', 'partner-has', 'partner-discord', 'partner-minecraft', 'partner-streamer-row'), [true, true, false, false, false]);
      assert.deepEqual([await page.locator('#partner-twitch').inputValue(), await page.locator('#partner-youtube').inputValue(), await page.locator('#partner-invite').inputValue(), await page.locator('#partner-address').inputValue()], [`streamik${w}`, `@streamik${w}`, '', '']);
      assert.equal(await page.locator('#partner-name-label').textContent(), 'Nazwa streamera');
      await page.locator('#partner-has .ann-kind', { hasText: 'Discord' }).click();
      await page.locator('#partner-has .ann-kind', { hasText: 'Minecraft' }).click();
      const invite = addRemoteInvite({ name: `Ekipa ${w}`, icon: 'https://cdn.discordapp.com/icons/7/ekipa.png', members: 842 });
      await page.locator('#partner-invite').fill(invite.url);
      await page.locator('#partner-address').fill(`mc.streamik${w}.pl`);
      await page.locator('#partner-mc').fill('1.21.4');
      await page.locator('#partner-tags').fill('survival');
      await page.locator('#partner-save').click();
      await page.waitForFunction(() => /Zapisano/.test(document.getElementById('toast').textContent));
      await item.locator('code.partner-ip').waitFor();
      assert.deepEqual([p.discord.invite, p.discord.memberCount, featured.find(guild.id, p.minecraft.featuredId).tags], [invite.url, 842, ['streamer', 'survival']]);
      assert.equal(await item.locator('.partner-kind').textContent(), 'Streamer / Media');
      assert.equal(await item.locator(`a[href="${invite.url}"]`).count(), 1, 'the invite is on the row now');
      assert.equal(await item.locator('code.partner-ip').textContent(), `mc.streamik${w}.pl · 1.21.4`);
      assert.equal(await wide(), true, `${w}: no sideways scrolling`);
      if (shots) {
        // The picture the owner sees: the kind „Streamer” chosen, a streamer on the list (the toast gone first).
        await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10_000 });
        await page.locator('#partner-kinds .ann-kind', { hasText: /^Streamer \/ Media$/ }).click();
        await page.locator('#partner-name').fill('Nowy Streamer');
        await page.locator('#partner-twitch').fill('https://twitch.tv/nowystreamer');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${shots}/panel-streamer-${w}.png`, fullPage: true });
        await item.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${shots}/panel-streamer-lista-${w}.png` });
        await page.locator('#partner-cancel').isVisible().then((v) => v && page.locator('#partner-cancel').click());
      }
      // Removing: the dialog speaks of a streamer and says what goes.
      assert.deepEqual([await item.locator('button.danger').textContent(), await other.locator('button.danger').textContent()], ['Usuń', 'Zakończ']);
      await item.locator('button', { hasText: 'Usuń' }).click();
      await page.locator('#partner-delete[open]').waitFor();
      assert.equal(await page.locator('#partner-delete-title').textContent(), `Usunąć streamera ${name}?`);
      assert.equal(await page.locator('#partner-delete-yes').textContent(), 'Usuń streamera');
      assert.match(await page.locator('#partner-delete-text').textContent(), new RegExp(`Bot usunie post z forum na Discordzie i serwer mc\\.streamik${w}\\.pl z polecanych w launcherze, kartę ze strony „Partnerzy”\\.`));
      if (shots) await page.screenshot({ path: `${shots}/panel-streamer-usun-${w}.png` });
      await page.locator('#partner-delete-announce').uncheck();
      await page.locator('#partner-delete-yes').click();
      await item.waitFor({ state: 'detached' });
      assert.match(await page.locator('#toast').textContent(), /Streamer usunięty\./);
      assert.equal(partners.find(guild.id, p.id), null);
      assert.equal(guild.channels.cache.has(p.discord.channelId), false);
      // The partner's dialog still speaks of a partnership.
      await other.locator('button', { hasText: 'Zakończ' }).click();
      await page.locator('#partner-delete[open]').waitFor();
      assert.deepEqual(await page.locator('#partner-delete-title, #partner-delete-yes').allTextContents(), [`Zakończyć partnerstwo z Serwer ${w}?`, 'Zakończ partnerstwo']);
      await page.locator('#partner-delete-announce').uncheck();
      await page.locator('#partner-delete-yes').click();
      await page.locator('#partner-list .empty').waitFor();
      assert.match(await page.locator('#partner-list .empty').textContent(), /^Nie ma jeszcze partnerów ani streamerów\./);
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await cleanUp();
  }
});

test('the „Partnerzy” page with streamers in a real browser at 1366 and 390 px: the section „Streamerzy” under the partners, the live card, no console errors, nothing wider than the screen', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    const logo = await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png' });
    await add({ ...discordPartner({ name: 'Kraina Craftu' }), ...mcPartner({ name: 'Kraina Craftu', kind: 'both', address: 'mc.kraina-craftu.pl', mcTo: '26.3', description: 'Przyjazny serwer survival z eventami co tydzień i własnymi questami.' }), logo: logo.body.upload });
    await add(mcPartner({ name: 'Blokowo', address: 'play.blokowo.pl', icon: 'https://cdn.discordapp.com/icons/2/blokowo.png' }));
    const invite = addRemoteInvite({ name: 'Ekipa Streamika', icon: 'https://cdn.discordapp.com/icons/7/ekipa.png', members: 842 });
    const face = await api('PUT', 'partners/logo', { raw: ICON, type: 'image/png' });
    await add(streamer({ description: 'Streamuje **survival** i budowanie – wieczorami, prawie codziennie. Wpadnij na czat i zagraj z nami!', invite: invite.url, youtube: '@streamik', tiktok: '@streamik', address: 'mc.streamik.pl', mc: '1.21.4', logo: face.body.upload }));
    await add(streamer({ name: 'Solo Gra', description: 'Hardcore bez ściemy. Każda śmierć to koniec serii.', twitch: '', kick: 'sologra' }));
    await add(streamer({ name: 'Nocna Zmiana', description: LONG, twitch: 'nocnazmiana' }));
    const streamik = partners.find(guild.id, 'streamik');
    streamik.streamer.live = { twitch: { channelId: streamik.discord.channelId, messageId: '1', missed: 0 } };
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(shots && { deviceScaleFactor: 2 }), ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: ICON }));
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      await page.goto(`${base}/partnerzy`);
      await page.locator('.partner-card').first().waitFor();
      assert.equal(await page.locator('.partner-card').count(), 5);
      assert.equal(await page.locator('.partner-card.is-streamer').count(), 3);
      // The heading sits between the two grids: every partner above it, every streamer below.
      const tops = await page.evaluate(() => ({
        head: document.querySelector('#streamerzy').getBoundingClientRect().top,
        partners: [...document.querySelectorAll('.partner-card:not(.is-streamer)')].map((c) => c.getBoundingClientRect().bottom),
        streamers: [...document.querySelectorAll('.partner-card.is-streamer')].map((c) => c.getBoundingClientRect().top),
      }));
      assert.ok(tops.partners.every((y) => y <= tops.head) && tops.streamers.every((y) => y >= tops.head), `${w}: partners, the heading, streamers`);
      assert.deepEqual(await page.locator('#streamerzy h2, #streamerzy .eyebrow').allTextContents(), ['Teraz na żywo: 1', 'Streamerzy']);
      assert.deepEqual(await page.locator('.partner-card.is-streamer h3').allTextContents(), ['Nocna Zmiana', 'Solo Gra', 'Streamik'], 'newest first');
      // The live card: the badge, the stream button lit, then their Discord server and the address.
      const live = page.locator('.partner-card.is-streamer.is-live');
      assert.equal(await live.count(), 1);
      assert.equal(await live.locator('.partner-stream.on-air').textContent(), 'Twitchna żywo');
      assert.equal(await live.locator('.partner-stream').count(), 3, 'Twitch, YouTube, TikTok');
      assert.equal(await live.locator('.partner-join a').getAttribute('href'), invite.url);
      assert.equal(await live.locator('.partner-members').textContent(), '842 osoby na serwerze');
      assert.equal(await live.locator('.partner-desc strong').textContent(), 'survival', 'the description keeps its formatting');
      await page.waitForFunction(() => [...document.querySelectorAll('img.partner-logo')].every((i) => i.complete && i.naturalWidth > 0));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: no sideways scrolling`);
      // Nothing of a card sticks out of it (long names, four stream buttons on a phone).
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.partner-card')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.querySelector('h2, h3').textContent)), []);
      if (shots) {
        // (down to the footer, without it: the footer has the site's contact address, which stays out of pictures)
        const height = await page.evaluate(() => Math.round(document.querySelector('footer.foot').getBoundingClientRect().top + window.scrollY));
        await page.screenshot({ path: `${shots}/strona-streamerzy-${w}.png`, fullPage: true, clip: { x: 0, y: 0, width: w, height } });
        // …and one screen of the section itself, from just above its heading.
        const top = await page.evaluate(() => Math.max(0, Math.round(document.querySelector('#streamerzy').getBoundingClientRect().top + window.scrollY) - 100));
        await page.screenshot({ path: `${shots}/strona-streamerzy-sekcja-${w}.png`, fullPage: true, clip: { x: 0, y: top, width: w, height: Math.min(viewport.height, height - top) } });
      }
      // „Kopiuj IP” works on a streamer's card too.
      await live.locator('[data-copy]').click();
      await page.waitForFunction(() => document.querySelector('[data-copy="mc.streamik.pl"]').textContent === 'Skopiowano!');
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'mc.streamik.pl');
      // /partnerzy#streamerzy (the link from Discord) lands on the section.
      await page.goto(`${base}/partnerzy#streamerzy`);
      await page.locator('#streamerzy').waitFor();
      await page.waitForFunction(() => { const r = document.querySelector('#streamerzy').getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight; });
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await cleanUp();
  }
});
