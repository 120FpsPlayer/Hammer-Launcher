'use strict';

// Partners and streamers as posts on a forum (the owner, 24 December: „żeby wszystkie partnerstwa były … kanał forum, bo
// inaczej tych kanałów się tyle narobi … a jak jest znany serwer, to opcja własny kanał”): everybody gets a post on 🤝
// partnerzy / 🎥 streamerzy – card, the one ping and „🔴 na żywo” as before; „Własny kanał” gives a channel of its own; the
// two can be swapped any time; and everybody who had a channel before the forums moves by itself at the bot's start –
// nothing a person wrote is deleted on the way. (The channels themselves: partners.test.js.)
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType, ForumLayoutType, PermissionFlagsBits, SortOrderType } = require('discord.js');
const { FakeGuild, addRemoteInvite } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const partners = require('../src/features/partners');
const streamers = require('../src/features/streamers');
const layoutsync = require('../src/features/layoutsync');

const OWNER = '1';

async function server() {
  const guild = new FakeGuild({ ownerId: OWNER, community: true });
  await buildServer({ guild, mode: 'add', invokerId: OWNER });
  return guild;
}
const at = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const forum = (guild) => at(guild, 'partnersForum');
const streamersForum = (guild) => at(guild, 'streamersForum');
const place = (guild, p) => guild.channels.cache.get(p.discord.channelId);
const discordPartner = (over = {}) => {
  const name = over.name ?? 'Kraina Craftu';
  return { name, kind: 'discord', description: 'Przyjazny serwer survival.', invite: addRemoteInvite({ name, members: 1250 }).url, ...over };
};
const streamer = (over = {}) => ({ name: 'Streamik', kind: 'streamer', description: 'Streamuje survival.', twitch: 'streamik', ...over });
const add = async (guild, body) => (await partners.add(guild, body, OWNER)).partner;
const words = (channel) => channel.messageList.map((m) => textOf(m.body)).join('\n');
const logs = (guild) => words(at(guild, 'serverLogs'));

/** A server as it was before the forums: everybody with a channel of their own, no forum, no „Własny kanał” known. */
async function before() {
  const guild = await server();
  const list = [await add(guild, discordPartner({ ownChannel: true })), await add(guild, discordPartner({ name: 'Wioska', ownChannel: true })), await add(guild, streamer({ ownChannel: true }))];
  for (const p of list) {
    delete p.ownChannel;
    delete p.discord.post;
    delete p.pinged;
    p.discord.look = 2;
    p.discord.ping = { messageId: place(guild, p).messageList[1].id, slot: '2026-12-24' }; // (the evening ping they had then)
  }
  await forum(guild).delete();
  await streamersForum(guild).delete();
  const { partnersForum: _p, streamersForum: _s, ...channels } = db.build(guild.id).channels;
  db.setBuild(guild.id, { ...db.build(guild.id), channels });
  return { guild, list, old: list.map((p) => place(guild, p)) };
}

test('/zbuduj makes the two forums: under #o-partnerstwach and #o-streamerach, read-only for members, the newest post on top', async () => {
  const guild = await server();
  const cats = db.build(guild.id).categories;
  for (const [f, info, cat, name] of [[forum(guild), 'partnerships', 'catPartnerships', /^🤝┃/], [streamersForum(guild), 'streamers', 'catStreamers', /^🎥┃/]]) {
    assert.equal(f.type, ChannelType.GuildForum);
    assert.match(f.name, name);
    assert.equal(f.parentId, cats[cat]);
    assert.ok(f.position > at(guild, info).position, 'right under the card that says how to join');
    assert.match(f.topic, /każdy ma tu swój post/);
    assert.deepEqual([f.data.defaultSortOrder, f.data.defaultForumLayout, f.data.defaultAutoArchiveDuration], [SortOrderType.CreationDate, ForumLayoutType.ListView, 10080]);
    const member = guild.addMember(`20000000000000050${f === forum(guild) ? 1 : 2}`, [db.roleId(guild.id, 'member')]);
    const support = guild.addMember(`20000000000000051${f === forum(guild) ? 1 : 2}`, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'support')]);
    const can = (who, flag) => f.permissionsFor(who).has(PermissionFlagsBits[flag]);
    assert.deepEqual([can(member, 'ViewChannel'), can(member, 'SendMessages'), can(member, 'SendMessagesInThreads'), can(member, 'CreatePublicThreads')], [true, false, false, false], 'members read: no posts and no answers of theirs');
    assert.deepEqual([can(support, 'SendMessages'), can(support, 'SendMessagesInThreads')], [true, true], 'the team writes');
  }
  assert.match(words(at(guild, 'partnerships')), new RegExp(`Każdy partner z serwerem Discord ma swój post na <#${forum(guild).id}>.*największe serwery mają w tej kategorii własny kanał`));
  assert.match(words(at(guild, 'streamers')), new RegExp(`Każdy streamer ma swój post na <#${streamersForum(guild).id}>`));
});

test('a new partner is a post on the forum with the same card – no channel; saved again it is edited in place, ending deletes the post', async () => {
  const guild = await server();
  const channels = guild.channels.cache.filter((c) => !c.isThread()).size;
  const p = await add(guild, discordPartner());
  const post = place(guild, p);
  assert.equal(guild.channels.cache.filter((c) => !c.isThread()).size, channels, 'not one channel more');
  assert.deepEqual([post.isThread(), post.parentId, post.name, post.autoArchiveDuration], [true, forum(guild).id, 'Kraina Craftu', 10080]);
  assert.deepEqual([p.discord.post, p.ownChannel, p.discord.messageId], [true, false, post.id], 'the post and its first message have one id');
  assert.match(words(post), /^# 🤝 Kraina Craftu\nPrzyjazny serwer survival\.[\s\S]*\*\*1250 osób\*\* na serwerze Discord|1\s?250 osób/);
  assert.match(JSON.stringify(post.messageList[0].body.components.map((c) => c.toJSON())), /Dołącz do serwera/);
  const row = partners.panelRow(guild, p);
  assert.deepEqual([row.ownChannel, row.discord.channel], [false, { id: post.id, name: 'Kraina Craftu', url: `https://discord.com/channels/${guild.id}/${post.id}`, category: forum(guild).name, post: true }]);
  // Renamed and changed: the same post, the same message.
  await partners.update(guild, p.id, discordPartner({ name: 'Kraina Craftu 2', invite: p.discord.invite, description: 'Nowy opis.' }), OWNER);
  assert.deepEqual([p.discord.channelId, post.name, post.messageList.length], [post.id, 'Kraina Craftu 2', 2], 'the card, edited, and the one ping under it');
  assert.match(words(post), /^# 🤝 Kraina Craftu 2\nNowy opis\./);
  // The announcement links the post.
  await partners.announce(guild, p, 'start', OWNER);
  assert.match(words(at(guild, 'announcements')), new RegExp(`Ich serwer Discord: <#${post.id}>`));
  // The post deleted by hand: the panel says so after the bot asked, the next save makes it again.
  await post.delete();
  await partners.refreshCounts(guild);
  assert.equal(partners.panelRow(guild, p).discord.channel, null);
  await partners.update(guild, p.id, discordPartner({ name: 'Kraina Craftu 2', invite: p.discord.invite }), OWNER);
  const again = place(guild, p);
  assert.ok(again && again.id !== post.id);
  assert.ok(partners.panelRow(guild, p).discord.channel);
  // Only its first message deleted: an empty shell – a new post takes its place.
  await again.messageList[0].delete();
  await partners.update(guild, p.id, discordPartner({ name: 'Kraina Craftu 2', invite: p.discord.invite }), OWNER);
  assert.notEqual(p.discord.channelId, again.id);
  assert.equal(guild.channels.cache.has(again.id), false);
  assert.equal(forum(guild).threads.cache.size, 1);
  await partners.remove(guild, p.id);
  assert.equal(forum(guild).threads.cache.size, 0);
});

test('„Własny kanał”: ticked – a channel in the category and the post goes; unticked – back to a post and the channel goes; not said – as it was', async () => {
  const guild = await server();
  const p = await add(guild, discordPartner());
  const post = place(guild, p);
  const save = (over) => partners.update(guild, p.id, discordPartner({ invite: p.discord.invite, ...over }), OWNER);
  await save({ ownChannel: true });
  const own = place(guild, p);
  assert.deepEqual([own.type, own.parentId, own.isThread(), p.ownChannel, p.discord.post], [ChannelType.GuildText, db.build(guild.id).categories.catPartnerships, false, true, false]);
  assert.match(own.name, /^🤝┃/);
  assert.match(words(own), /^# 🤝 Kraina Craftu\n/);
  assert.equal(guild.channels.cache.has(post.id), false, 'the post is gone');
  assert.equal(p.discord.leaving, undefined);
  await save({ description: 'Inny opis.' });
  assert.deepEqual([place(guild, p).id, p.ownChannel], [own.id, true], 'a save that says nothing about it changes nothing');
  assert.equal(partners.status(guild).ownChannels, 1);
  await save({ ownChannel: false });
  assert.deepEqual([place(guild, p).isThread(), p.discord.post, guild.channels.cache.has(own.id)], [true, true, false]);
  // Discord refuses the new place: an error, and everything stays as it was.
  const now = place(guild, p);
  const create = guild.channels.create;
  guild.channels.create = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
  await assert.rejects(save({ ownChannel: true }), /Nie udało się utworzyć kanału partnera/);
  guild.channels.create = create;
  assert.deepEqual([p.discord.channelId, p.ownChannel, guild.channels.cache.has(now.id)], [now.id, false, true]);
  // 45 channels of their own on the list: the 46th is told about the forum.
  const list = partners.list(guild.id);
  for (let i = 0; i < partners.MAX_OWN; i += 1) list.push({ ...structuredClone(p), id: `x${i}`, name: `x ${i}`, discord: null, ownChannel: true });
  await assert.rejects(save({ ownChannel: true }), /Własny kanał ma już 45 partnerów .* Odznacz „Własny kanał”, a bot zrobi post na forum\./);
});

test('a partner who becomes a streamer gets a post on the other forum, the old one goes – and a Minecraft-only partner has none', async () => {
  const guild = await server();
  const p = await add(guild, discordPartner({ name: 'Zmienny' }));
  const first = place(guild, p);
  await partners.update(guild, p.id, streamer({ name: 'Zmienny' }), OWNER);
  assert.equal(place(guild, p).parentId, streamersForum(guild).id);
  assert.match(words(place(guild, p)), /^# 🎥 Zmienny\n/);
  assert.equal(guild.channels.cache.has(first.id), false);
  await partners.update(guild, p.id, { name: 'Zmienny', kind: 'minecraft', description: 'x', address: 'mc.zmienny.pl', ownChannel: true }, OWNER);
  assert.deepEqual([p.discord, p.ownChannel, streamersForum(guild).threads.cache.size], [null, false, 0]);
});

test('the ping about a new one and „🔴 na żywo” work in posts – also in one Discord archived and the bot forgot', async () => {
  const guild = await server();
  const p = await add(guild, discordPartner());
  const s = await add(guild, streamer());
  const [post, live] = [place(guild, p), place(guild, s)];
  assert.match(post.messageList[1].body.content, new RegExp(`^<@&${db.roleId(guild.id, 'pingPartners')}> 🤝 Nowy partner`));
  assert.match(live.messageList[1].body.content, /🎥 Nowy streamer/);
  // A quiet week: archived, out of discord.js's cache. The panel still has it, and the card is refreshed there – opened again for it.
  post.sweep();
  assert.equal(partners.panelRow(guild, p).discord.channel.name, 'Kraina Craftu');
  p.discord.look = 1;
  assert.equal((await partners.refreshCounts(guild)).updated, 1);
  assert.equal(post.archived, false);
  assert.equal(post.messageList.length, 2, 'the card and one ping – never two');
  // „🔴 na żywo”: posted in the streamer's post, deleted when the stream is over.
  process.env.TWITCH_CLIENT_ID = 'id';
  process.env.TWITCH_CLIENT_SECRET = 'tajny';
  let on = true;
  streamers.setFetch(async (url) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => (String(url).includes('oauth2') ? { access_token: 't', expires_in: 3600 } : { data: on ? [{ type: 'live', user_login: 'streamik', title: 'Budujemy zamek', started_at: '2026-12-24T17:00:00Z' }] : [] }) }));
  try {
    assert.equal((await streamers.round(guild)).started, 1);
    assert.match(words(live), /🔴 Streamik jest teraz na żywo na Twitchu!/);
    live.sweep();
    on = false;
    await streamers.round(guild);
    assert.equal((await streamers.round(guild)).ended, 1);
    assert.doesNotMatch(words(live), /jest teraz na żywo/);
  } finally {
    streamers.setFetch(null);
    delete process.env.TWITCH_CLIENT_ID;
    delete process.env.TWITCH_CLIENT_SECRET;
  }
});

test('after „Wdróż” everybody who had a channel moves to the forum by itself: the forums made, a post each (the newest on top), the channels gone, one log line, no new ping', async () => {
  const { guild, list, old } = await before();
  await layoutsync.syncLayout(guild.client);
  assert.deepEqual([forum(guild).type, streamersForum(guild).type], [ChannelType.GuildForum, ChannelType.GuildForum]);
  assert.deepEqual(list.map((p) => [place(guild, p).parentId, place(guild, p).name, p.discord.post, Boolean(p.ownChannel)]), [[forum(guild).id, 'Kraina Craftu', true, false], [forum(guild).id, 'Wioska', true, false], [streamersForum(guild).id, 'Streamik', true, false]]);
  assert.ok(BigInt(list[0].discord.channelId) < BigInt(list[1].discord.channelId), 'the oldest partner first – the forum shows the newest on top');
  for (const p of list) assert.match(words(place(guild, p)), new RegExp(`^# (🤝|🎥) ${p.name}\\n`));
  assert.deepEqual(old.map((c) => guild.channels.cache.has(c.id)), [false, false, false]);
  assert.match(logs(guild), /Partnerzy i streamerzy mają teraz posty na forum: \*\*Kraina Craftu\*\*, \*\*Wioska\*\*, \*\*Streamik\*\*\. Duży serwer może dostać własny kanał: \/admin → „Partnerstwa”/);
  for (const p of list) assert.equal(place(guild, p).messageList.length, 1, 'the card alone – they had their pings on the old channels');
  // The next start: nothing left to do – and a channel of their own given later stays.
  const posts = list.map((p) => p.discord.channelId);
  await layoutsync.syncLayout(guild.client);
  assert.deepEqual(list.map((p) => p.discord.channelId), posts);
  await partners.update(guild, list[1].id, discordPartner({ name: 'Wioska', invite: list[1].discord.invite, ownChannel: true }), OWNER);
  const own = list[1].discord.channelId;
  await layoutsync.syncLayout(guild.client);
  assert.equal(list[1].discord.channelId, own);
  assert.equal(place(guild, list[1]).type, ChannelType.GuildText);
});

test('the move never deletes what a person wrote, and nobody is lost when Discord fails halfway', async () => {
  const { guild, list, old } = await before();
  old[0].userMessage('200000000000000777', 'Regulamin eventu: …');
  // Discord will not delete Wioska's channel right now.
  const remove = old[1].delete.bind(old[1]);
  old[1].delete = async () => { throw Object.assign(new Error('Internal Server Error'), { status: 500 }); };
  await layoutsync.syncLayout(guild.client);
  assert.ok(list.every((p) => p.discord.post), 'all three have their posts');
  assert.equal(guild.channels.cache.has(old[0].id), true, 'the channel someone wrote on stays');
  assert.match(words(old[0]), /Regulamin eventu/);
  assert.doesNotMatch(words(old[0]), /Ping partnerski|Nowy partner/, 'without the ping nobody would take off any more');
  assert.match(logs(guild), new RegExp(`Te stare kanały zostały, bo ktoś z zespołu na nich pisał – usuń je, gdy nie są już potrzebne: <#${old[0].id}>`));
  // The next round deletes what was left – once Discord answers.
  assert.equal(list[1].discord.leaving, old[1].id);
  old[1].delete = remove;
  await partners.refreshCounts(guild);
  assert.deepEqual([list[1].discord.leaving, guild.channels.cache.has(old[1].id)], [undefined, false]);

  // No posts can be made: everybody keeps the channel, and the next try moves them.
  const second = await before();
  second.guild.refusePosts = true;
  await layoutsync.syncLayout(second.guild.client);
  assert.deepEqual(second.list.map((p) => p.discord.channelId), second.old.map((c) => c.id));
  assert.ok(second.old.every((c) => second.guild.channels.cache.has(c.id)));
  second.guild.refusePosts = false;
  const moved = await partners.moveToForums(second.guild);
  assert.deepEqual([moved.moved.length, moved.kept.length, moved.failed], [3, 0, 0]);
});

test('a forum someone deleted comes back with the next partner; one Discord refuses says „Własny kanał” works without it', async () => {
  const guild = await server();
  await forum(guild).delete();
  const p = await add(guild, discordPartner());
  assert.equal(place(guild, p).parentId, forum(guild).id);
  await streamersForum(guild).delete();
  const create = guild.channels.create;
  guild.channels.create = async function (data) {
    if (data.type === ChannelType.GuildForum) throw Object.assign(new Error('Community required'), { code: 50024 });
    return create.call(this, data);
  };
  await assert.rejects(add(guild, streamer()), /Nie udało się utworzyć forum streamerów.*„Własny kanał” – wtedy forum nie jest potrzebne/);
  assert.equal(partners.list(guild.id).length, 1, 'nothing half-made on the list');
  const s = await add(guild, streamer({ ownChannel: true }));
  assert.equal(place(guild, s).type, ChannelType.GuildText);
});

test('„Bump”: a new post on top of the forum with one ping, the old one gone – a partner, a streamer, a channel of their own; a second click waits a minute', async () => {
  const guild = await server();
  const role = db.roleId(guild.id, 'pingPartners');
  const p = await add(guild, discordPartner());
  const other = await add(guild, discordPartner({ name: 'Wioska' }));
  const s = await add(guild, streamer());
  const old = place(guild, p);
  p.discord.missing = true;
  const { warning, pinged } = await partners.bump(guild, p.id);
  assert.deepEqual([warning, pinged], [null, true]);
  const now = place(guild, p);
  assert.notEqual(now.id, old.id);
  assert.ok(BigInt(now.id) > BigInt(place(guild, other).id), 'the newest post stands on top');
  assert.equal(now.parentId, forum(guild).id);
  assert.equal(guild.channels.cache.has(old.id), false, 'the old post is gone');
  assert.equal(p.discord.leaving, undefined);
  assert.equal(p.discord.messageId, now.id);
  assert.equal(now.messageList.length, 2, 'the card and one ping');
  assert.match(textOf(now.messageList[0].body), /Kraina Craftu/);
  const ping = now.messageList[1].body;
  assert.match(ping.content, new RegExp(`^<@&${role}> 🤝 Zajrzyj do naszego partnera \\*\\*Kraina Craftu\\*\\*!`));
  assert.deepEqual(ping.allowedMentions, { roles: [role] });
  assert.ok(Math.abs(partners.panelRow(guild, p).bumpedAt - Date.now()) < 5000);
  // the same hand once more: nothing happens; a minute later it works again, and a save pings nobody
  await assert.rejects(partners.bump(guild, p.id), (e) => e.status === 429 && /przed chwilą/.test(e.message));
  assert.equal(place(guild, p).id, now.id);
  p.bumpedAt -= partners.BUMP_PAUSE;
  assert.equal((await partners.bump(guild, p.id)).pinged, true);
  await partners.update(guild, p.id, { ...discordPartner(), name: p.name, invite: p.discord.invite }, OWNER);
  assert.equal(place(guild, p).messageList.length, 2);

  // a streamer: „🔴 na żywo” is posted again in the new place by the next look
  s.streamer.live = { twitch: { channelId: s.discord.channelId, messageId: '1', url: 'x', title: 'x', since: 1, missed: 0 } };
  await partners.bump(guild, s.id);
  assert.deepEqual(s.streamer.live, {});
  assert.match(place(guild, s).messageList[1].body.content, /🎥 Zajrzyj do streamera \*\*Streamik\*\*!/);
  assert.equal(place(guild, s).parentId, streamersForum(guild).id);

  // „Własny kanał”: a new channel right over the others, under the info card and the forum
  const big = [];
  for (const name of ['Duzy A', 'Duzy B', 'Duzy C']) big.push(await add(guild, discordPartner({ name, ownChannel: true })));
  const before = place(guild, big[2]);
  await partners.bump(guild, big[2].id);
  assert.equal(guild.channels.cache.has(before.id), false);
  const top = place(guild, big[2]);
  assert.equal(top.type, ChannelType.GuildText);
  const inside = [...guild.channels.cache.values()].filter((c) => c.parentId === top.parentId && !c.isThread?.()).sort((a, b) => a.position - b.position).map((c) => c.id);
  assert.deepEqual(inside.slice(-3), [top.id, place(guild, big[0]).id, place(guild, big[1]).id]);
  assert.deepEqual(new Set(inside.slice(0, -3)), new Set([at(guild, 'partnerships').id, forum(guild).id]));

  // only a Minecraft server: nothing to bump; nobody: null; no role: done without a ping, and said
  const mc = await add(guild, { name: 'Tylko MC', kind: 'minecraft', description: 'Serwer.', address: 'mc.example.com', mc: '1.21.8' });
  await assert.rejects(partners.bump(guild, mc.id), (e) => e.status === 409 && /tylko serwer Minecraft/.test(e.message));
  assert.equal(await partners.bump(guild, 'nie-ma'), null);
  guild.roles.cache.delete(role);
  const quiet = await partners.bump(guild, other.id);
  assert.equal(quiet.pinged, false);
  assert.match(quiet.warning, /bez pingu/);
  assert.equal(place(guild, other).messageList.length, 1);
});

test('„Bump” when Discord fails: no new post → the old one stays; the old one will not go → both are kept and it goes later', async () => {
  const guild = await server();
  const p = await add(guild, discordPartner());
  const old = place(guild, p);
  guild.refusePosts = true;
  await assert.rejects(partners.bump(guild, p.id), (e) => e.status === 502);
  assert.equal(place(guild, p).id, old.id);
  assert.equal(p.bumpedAt, undefined, 'and it can be tried again at once');
  guild.refusePosts = false;
  const remove = old.delete;
  old.delete = async () => { throw new Error('Internal Server Error'); };
  const { warning, pinged } = await partners.bump(guild, p.id);
  assert.equal(pinged, true);
  assert.match(warning, /Discord nie pozwolił jeszcze usunąć starego/);
  assert.equal(p.discord.leaving, old.id);
  old.delete = remove;
  await partners.refreshCounts(guild);
  assert.equal(guild.channels.cache.has(old.id), false);
});
