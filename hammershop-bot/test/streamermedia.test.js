'use strict';

// Streamer = Media (the owner, 30 December: „żeby media i streamer były jedną rangą … i żeby streamerzy automatycznie też
// dostali te swoje … daj po prostu kategorię Media i pod tym zostań-media, forum streamerzy, filmy-media, a pod tym kanałem
// będą kanały streamerskie”; src/features/streamermedia.js): a server built before gets one role and one category by itself,
// nobody loses a rank or a message, and every streamer from „Partnerzy i streamerzy” is in „Media” with the accounts from
// their card – found among those who hold the rank already, never by a name anybody could take. Fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType } = require('discord.js');
const { FakeGuild, addRemoteInvite } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const layoutsync = require('../src/features/layoutsync');
const media = require('../src/features/media');
const partners = require('../src/features/partners');
const streamermedia = require('../src/features/streamermedia');
const { removeRetired } = require('../src/builder/update');

const OWNER = '1';
let n = 0;
const id = () => `2000000000000${String((n += 1) + 70000)}`;
const clientOf = (guild) => ({ guilds: { cache: new Map([[guild.id, guild]]) } });
const at = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logs = (guild) => at(guild, 'serverLogs').messageList.map((m) => m.content ?? textOf(m.body ?? m)).join('\n');
const roleOf = (guild) => db.roleId(guild.id, 'media');
const has = (guild, user, role = roleOf(guild)) => guild.members.cache.get(user).roles.cache.has(role);
const streamer = (over = {}) => ({ name: 'Streamik', kind: 'streamer', description: 'Streamuje survival.', twitch: 'streamik', ...over });
const add = async (guild, body) => (await partners.add(guild, body, OWNER)).partner;
const inside = (guild, category) => [...guild.channels.cache.values()].filter((c) => c.parentId === category && !(c.type === ChannelType.PublicThread)).sort((a, b) => a.position - b.position);

function person(guild, name, roles = []) {
  const m = guild.addMember(id(), roles);
  m.displayName = name;
  m.user.username = name.toLowerCase().replace(/\W/g, '');
  return m.id;
}
async function server() {
  const guild = new FakeGuild({ ownerId: OWNER, community: true });
  await buildServer({ guild, mode: 'add', invokerId: OWNER });
  return guild;
}

/** A server as it was until 30 December: 🎥 Streamer and 🎬 Media, 🎥 STREAMERZY with #o-streamerach, the forum and own channels. */
async function before() {
  const guild = await server();
  const role = await guild.roles.create({ name: '🎥 Streamer', permissions: 0n });
  guild.roles.cache.get(roleOf(guild)).name = '🎬 Media';
  const category = await guild.channels.create({ name: '〔 🎥 STREAMERZY 〕', type: ChannelType.GuildCategory });
  const info = await guild.channels.create({ name: '🎬┃o-streamerach', type: ChannelType.GuildText, parent: category.id });
  const card = await info.send({ content: 'karta bota' });
  const forum = at(guild, 'streamersForum');
  const own = (await add(guild, streamer({ name: 'Kanałowy', twitch: 'kanalowy', ownChannel: true }))).discord.channelId;
  for (const c of [forum, guild.channels.cache.get(own)]) await c.setParent(category.id);
  const b = db.build(guild.id);
  const { mediaMerged: _m, ...rest } = b;
  db.setBuild(guild.id, { ...rest, creatorsPlaced: true, categories: { ...b.categories, catStreamers: category.id }, channels: { ...b.channels, streamers: info.id }, posts: { ...b.posts, streamers: [{ id: card.id }] }, roles: { ...b.roles, streamer: role.id } });
  return { guild, role, category, info, forum, own: guild.channels.cache.get(own) };
}

test('a server built before: one role, one category in the owner\'s order – nobody loses a rank, a post or a channel', async () => {
  const { guild, role, category, info, forum, own } = await before();
  const [a, b, c] = [person(guild, 'Tylko Streamer', [role.id]), person(guild, 'Tylko Media', [roleOf(guild)]), person(guild, 'Oboje', [role.id, roleOf(guild)])];
  const stranger = person(guild, 'Ktoś');
  // a channel the owner once opened for streamers only
  const secret = await guild.channels.create({ name: 'dla-streamerów', type: ChannelType.GuildText });
  await secret.permissionOverwrites.edit(role.id, { ViewChannel: true, SendMessages: false });
  const post = forum.posts?.length ?? null;

  await layoutsync.syncLayout(clientOf(guild));

  const now = db.build(guild.id);
  assert.equal(guild.roles.cache.get(roleOf(guild)).name, '🎬 Streamer / Media');
  assert.equal(guild.roles.cache.has(role.id), false, 'the old 🎥 Streamer role is gone');
  assert.equal(now.roles.streamer, undefined);
  assert.deepEqual([a, b, c, stranger].map((x) => has(guild, x)), [true, true, true, false]);
  const opened = secret.permissionOverwrites.cache.get(roleOf(guild));
  assert.deepEqual([opened.allow.has('ViewChannel'), opened.deny.has('SendMessages')], [true, true], 'open for the same people');

  assert.equal(guild.channels.cache.has(category.id), false, '🎥 STREAMERZY is gone');
  assert.equal(guild.channels.cache.has(info.id), false, '#o-streamerach too – only the bot\'s card was on it');
  assert.deepEqual([now.categories.catStreamers, now.channels.streamers, now.posts.streamers, now.mediaMerged], [undefined, undefined, undefined, true]);
  assert.deepEqual(inside(guild, now.categories.catMedia).map((x) => x.id), [at(guild, 'media').id, forum.id, at(guild, 'mediaVideos').id, own.id], 'zostań-media, streamerzy, filmy-media, the streamers\' own channels');
  assert.equal(forum.posts?.length ?? null, post);
  assert.equal(own.messageList.length, 2, 'the card and the ping');

  // once: a second start changes nothing, and what the owner moves by hand stays
  await own.setParent(now.categories.catCommunity);
  await layoutsync.syncLayout(clientOf(guild));
  assert.equal(own.parentId, now.categories.catCommunity);
});

test('nothing is lost when Discord refuses something: the old role stays until everybody has the new one', async () => {
  const { guild, role, category } = await before();
  const a = person(guild, 'Uparty', [role.id]);
  const member = guild.members.cache.get(a);
  const give = member.roles.add;
  member.roles.add = async () => { throw new Error('Missing Permissions'); };
  const move = guild.channels.setPositions;
  guild.channels.setPositions = async () => { throw new Error('Missing Permissions'); };
  assert.equal(await streamermedia.mergeAll(clientOf(guild)), 0);
  assert.ok(guild.roles.cache.has(role.id) && member.roles.cache.has(role.id), 'still a streamer');
  assert.equal(db.build(guild.id).mediaMerged, undefined);
  member.roles.add = give;
  guild.channels.setPositions = move;
  assert.equal(await streamermedia.mergeAll(clientOf(guild)), 1, 'the next round does it');
  assert.deepEqual([guild.roles.cache.has(role.id), has(guild, a), guild.channels.cache.has(category.id)], [false, true, false]);
});

test('#o-streamerach with somebody\'s own message on it stays – in the new category, and the log says so', async () => {
  const { guild, info } = await before();
  await info.send({ content: 'ważne od zespołu' });
  info.messageList.at(-1).author = { id: OWNER };
  await layoutsync.syncLayout(clientOf(guild));
  assert.equal(info.parentId, db.build(guild.id).categories.catMedia);
  assert.equal(inside(guild, info.parentId).at(-1).id, info.id, 'under everything else');
  assert.match(logs(guild), new RegExp(`Kanał <#${info.id}> został, bo ktoś na nim pisał`));
});

test('/zbuduj tylko:update never deletes 🎥 Streamer without moving its people first', async () => {
  const { guild, role } = await before();
  const a = person(guild, 'Tylko Streamer', [role.id]);
  const res = await removeRetired(guild);
  assert.deepEqual(res.errors, []);
  assert.deepEqual([guild.roles.cache.has(role.id), has(guild, a)], [false, true]);
});

test('streamers are in „Media” by themselves – found among those who already hold the rank, with the accounts from their card', async () => {
  const guild = await server();
  const rank = roleOf(guild);
  const same = person(guild, 'LiveHaribo', [rank]);
  const part = person(guild, 'xKubaTV', [rank]);
  const maker = person(guild, 'Zupełnie Inny', [rank]);
  const byAccount = person(guild, 'Nagrywam', [rank]);
  const fake = person(guild, 'Gwiazda'); // the same name, but nobody gave them the rank
  media.saveCreator(guild.id, { discord: byAccount, accounts: { tiktok: 'nagrywajka' } }, { by: OWNER });
  // the cards made before all this: no Discord account on them
  const list = [
    streamer({ name: 'Live Haribo', twitch: 'liveharibo', tiktok: '@LiveHaribo' }),
    streamer({ name: 'Kuba', twitch: 'kubatv' }),
    streamer({ name: 'Serwerowy', kick: 'serwerowy', twitch: '', invite: addRemoteInvite({ name: 'Jego serwer', inviterId: maker }).url }),
    streamer({ name: 'Coś innego', twitch: 'cosinnego', tiktok: 'nagrywajka' }),
    streamer({ name: 'Gwiazda', twitch: 'gwiazda' }),
  ];
  const keep = streamermedia.link;
  const made = [];
  for (const body of list) made.push((await partners.add(guild, body, OWNER)).partner);
  for (const p of made) { delete p.member; delete p.memberFrom; }
  db.guild(guild.id).media.creators = { [byAccount]: db.guild(guild.id).media.creators[byAccount] };
  at(guild, 'serverLogs').messageList.length = 0;

  const out = await keep(guild, { now: Date.parse('2026-12-30T20:00:00Z') });
  const [haribo, kuba, serwer, inny, gwiazda] = made;
  assert.deepEqual([haribo.member, kuba.member, serwer.member, inny.member, gwiazda.member], [same, part, maker, byAccount, undefined]);
  assert.deepEqual(media.creatorOf(guild.id, same).accounts, { twitch: 'liveharibo', tiktok: 'liveharibo' });
  assert.equal(media.creatorOf(guild.id, same).auto, haribo.id);
  assert.deepEqual(media.creatorOf(guild.id, byAccount).accounts, { tiktok: 'nagrywajka', twitch: 'cosinnego' }, 'the card adds what the team had not typed');
  assert.equal(media.creatorOf(guild.id, byAccount).auto, undefined, 'the team\'s own entry');
  assert.deepEqual([out.added.length, out.unknown.map((p) => p.name)], [3, ['Gwiazda']], '(the one the team had is not new)');
  assert.equal(media.creatorOf(guild.id, fake), null, 'a name is not enough: nobody gave them the rank');
  assert.match(logs(guild), new RegExp(`bot sam dopisał do Media: <@${same}> \\(\\*\\*Live Haribo\\*\\*\\)`));
  assert.match(logs(guild), /Nie wiem, kto na Discordzie to: \*\*Gwiazda\*\*/);

  // the panel shows who it probably is – one click
  const view = await media.overview(guild);
  assert.deepEqual(view.unknown.map((x) => [x.name, x.guesses[0].id]), [['Gwiazda', fake]]);
  assert.deepEqual(view.creators.find((c) => c.id === same).streamer, { id: haribo.id, name: 'Live Haribo' });
  const row = partners.panelRow(guild, gwiazda);
  assert.deepEqual([row.member, row.guesses[0].id], [null, fake]);
  const r = await partners.member(guild, gwiazda.id, fake, OWNER);
  assert.deepEqual([r.role, has(guild, fake), media.creatorOf(guild.id, fake).accounts], ['given', true, { twitch: 'gwiazda' }]);
  assert.equal((await media.overview(guild)).unknown.length, 0);

  // said once, and nothing changes when nothing is new
  const lines = at(guild, 'serverLogs').messageList.length;
  const again = await streamermedia.link(guild);
  assert.deepEqual([again.added.length, again.unknown.length, at(guild, 'serverLogs').messageList.length], [0, 0, lines]);
});

test('two people who could both be the streamer: nobody is picked, the panel asks', async () => {
  const guild = await server();
  for (const name of ['Streamik PL', 'Streamik TV']) person(guild, name, [roleOf(guild)]);
  const p = await add(guild, streamer());
  assert.equal(p.member, undefined);
  assert.equal(streamermedia.guesses(guild, p).length, 2);
  assert.deepEqual(Object.keys(db.guild(guild.id).media?.creators ?? {}), []);
});

test('a new streamer with their Discord account chosen: the rank and „Media” in the same save; the card\'s changes follow, what the team typed stays', async () => {
  const guild = await server();
  const who = person(guild, 'Ktokolwiek');
  const { partner: p, warning } = await partners.add(guild, streamer({ youtube: '@Streamik', member: who }), OWNER);
  assert.equal(warning, null);
  assert.deepEqual([p.member, has(guild, who), media.creatorOf(guild.id, who).accounts], [who, true, { twitch: 'streamik', youtube: 'streamik' }]);
  assert.equal(partners.panelRow(guild, p).member.name, 'Ktokolwiek');

  await partners.update(guild, p.id, streamer({ youtube: '', kick: 'streamik_kick', member: who }), OWNER);
  assert.deepEqual(media.creatorOf(guild.id, who).accounts, { twitch: 'streamik', kick: 'streamik_kick' }, 'the card changed – the same here');

  // the team edits them in „Media”: another TikTok, no Twitch, terms of their own – later saves of the card keep that
  media.saveCreator(guild.id, { discord: who, accounts: { kick: 'streamik_kick', tiktok: 'reczny' }, terms: { hammers: 500, min: 3 } }, { by: OWNER });
  await partners.update(guild, p.id, streamer({ kick: 'streamik_kick', tiktok: 'zkarty', description: 'Nowy opis.', member: who }), OWNER);
  await streamermedia.link(guild);
  const c = media.creatorOf(guild.id, who);
  assert.deepEqual([c.accounts, c.terms.hammers], [{ kick: 'streamik_kick', tiktok: 'reczny' }, 500]);

  // off the streamers' list: an entry the team changed stays in „Media”
  const gone = await partners.remove(guild, p.id);
  assert.deepEqual([gone.media.removed, has(guild, who), Boolean(media.creatorOf(guild.id, who))], [false, true, true]);
});

test('the wrong person clicked: the next choice takes the rank back; a streamer who leaves goes from „Media” too; taken out by hand stays out', async () => {
  const guild = await server();
  const [wrong, right] = [person(guild, 'Pomyłka'), person(guild, 'Właściwy')];
  const p = await add(guild, streamer({ member: wrong }));
  assert.equal(has(guild, wrong), true);
  await partners.member(guild, p.id, right, OWNER);
  assert.deepEqual([has(guild, wrong), media.creatorOf(guild.id, wrong), has(guild, right)], [false, null, true]);

  // somebody else's, not on the server, not a streamer
  const other = await add(guild, streamer({ name: 'Drugi', twitch: 'drugi' }));
  await assert.rejects(partners.member(guild, other.id, right, OWNER), /ma już streamer „Streamik”/);
  guild.unknownMembers = new Set(['299999999999999999']);
  await assert.rejects(partners.member(guild, other.id, '299999999999999999', OWNER), /nie ma na naszym serwerze/);
  await assert.rejects(partners.member(guild, other.id, 'nick', OWNER), /z listy/);
  assert.equal(await partners.member(guild, 'nie-ma', right, OWNER), null);

  // „Usuń z Media”: not put back by the next round
  await media.panelRemove(guild, right, { role: true });
  assert.deepEqual([p.member, p.memberOff], [undefined, true]);
  await streamermedia.link(guild);
  assert.deepEqual([media.creatorOf(guild.id, right), has(guild, right)], [null, false]);
  await partners.member(guild, p.id, right, OWNER);
  assert.equal(has(guild, right), true, 'chosen again by hand: back');

  const gone = await partners.remove(guild, p.id);
  assert.deepEqual([gone.media, media.creatorOf(guild.id, right), has(guild, right)], [{ removed: true, role: 'taken' }, null, false]);
});

test('whoever came into the programme during a month gets no „za mało filmów” for it – but does get a reward they earned', async () => {
  const { guild, role } = await before();
  const quiet = person(guild, 'Cichy', [role.id]);
  const busy = person(guild, 'Pracowity', [role.id]);
  await streamermedia.mergeRole(guild, { now: Date.parse('2026-12-30T20:00:00Z') });
  const films = db.guild(guild.id).media.films ??= {};
  for (let i = 0; i < 7; i += 1) films[`f${i}`] = { id: `f${i}`, user: busy, link: `twitch.tv/videos/${i}`, month: '2026-12', at: Date.parse('2026-12-31T10:00:00Z'), status: 'ok' };
  guild.dms.length = 0;
  await media.payMonth(guild, '2026-12', { now: Date.parse('2027-01-01T11:30:00Z'), gap: 0 });
  assert.equal(guild.dms.filter((d) => d.to === quiet).length, 0, 'one day in the programme is no month');
  assert.match(guild.dms.find((d) => d.to === busy).payload.content, /Twój kod/, 'seven streams – streams count');
  await media.payMonth(guild, '2027-01', { now: Date.parse('2027-02-01T11:30:00Z'), gap: 0 });
  assert.match(guild.dms.find((d) => d.to === quiet).payload.content, /filmy albo streamy/i, 'a whole month: reminded');
});
