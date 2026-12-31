'use strict';

// #🎮 szukam-ekipy (src/features/lfg.js – the owner, 31 December): the form with its filter, the card with „Dołączam” / „Rezygnuję”, the
// thread where the author hears of everybody once, the last place taken once, a room for the group, and the clock that closes and
// clears. Against the fake server, which checks every message and form like Discord does.
process.env.HS_TEST_PROFILE = 'launcher';
const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const lfg = require('../src/features/lfg');
const rooms = require('../src/features/voicerooms');
const webStore = require('../src/web/store');

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = Date.parse('2027-01-08T18:00:00+01:00');
let guild;
let author;
const people = [];
const channel = () => guild.channels.cache.get(db.channelId(guild.id, 'lfg'));
const clock = (ms) => test.mock.timers.setTime(ms);
const post = () => db.guild(guild.id).lfg.at(-1);
const card = () => channel().messageList.find((m) => m.id === post().message);
const thread = () => guild.channels.cache.get(post().thread);

test.before(async () => {
  test.mock.timers.enable({ apis: ['Date'], now: START });
  webStore.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: '1' });
  const member = db.roleId(guild.id, 'member');
  author = guild.addMember('300000000000000100', [member]);
  for (let i = 1; i <= 5; i += 1) people.push(guild.addMember(`30000000000000020${i}`, [member]));
});
test.after(() => test.mock.timers.reset());

async function press(member, id) {
  const i = createInteraction({ guild, member, kind: 'button', customId: id, channel: channel() });
  await handle(i, new Map());
  return i;
}
async function send(member, { game = 'Bedwars', where = 'mc.hypixel.net', need = '2', note = '' } = {}) {
  const i = createInteraction({ guild, member, kind: 'modal', customId: 'lfg:new', fields: { game, where, note }, selects: { need: [need] }, channel: channel() });
  await handle(i, new Map());
  return i;
}
const said = (i) => textOf(lastResponse(i));

test('the menu card opens the form; what is typed goes through the filter', async () => {
  assert.equal(channel().messageList.length, 1);
  assert.deepEqual(customIds(channel().messageList[0].body), ['lfg:new']);
  const open = await press(author, 'lfg:new');
  const [modal] = open.state.modals;
  assert.equal(modal.title, 'Szukam ekipy');
  assert.deepEqual(modal.components.map((c) => c.component.custom_id), ['game', 'where', 'need', 'note']);
  assert.deepEqual(modal.components[2].component.options.map((o) => o.value), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  for (const [bad, why] of [
    [{ note: 'wbijaj na discord.gg/abcdef' }, /bez zaproszeń/],
    [{ game: 'https://zlo.example.com' }, /bez linków/],
    [{ where: 'www.strona.pl/pobierz' }, /bez linków/],
    [{ note: 'szukam, kurwa, ludzi' }, /bez przekleństw/],
    [{ game: 'Discord . gg / abc' }, /bez zaproszeń/],
  ]) {
    assert.match(said(await send(author, bad)), why);
  }
  assert.equal(channel().messageList.length, 1, 'nothing was put up');
});

test('a card goes up, the menu card is under it; one open card per person', async () => {
  const menu = channel().messageList[0].id;
  assert.match(said(await send(author, { game: 'Bedwars *rankedy*', note: 'Gramy na luzie, @everyone', need: '2' })), /Gotowe! Twoja karta/);
  assert.equal(channel().messageList.length, 2);
  assert.equal(channel().messageList[0], card());
  assert.notEqual(channel().messageList[1].id, menu);
  assert.deepEqual(customIds(channel().messageList[1].body), ['lfg:new']);
  const text = textOf(card().body);
  assert.match(text, /🎮 Bedwars \\\*rankedy\\\*/);
  assert.match(text, /\*\*Gdzie:\*\* `mc\.hypixel\.net`/, 'an address is plain text, not a link');
  assert.match(text, /0 z 2.*brakuje \*\*2\*\* osób/);
  assert.deepEqual(card().body.allowedMentions, { parse: [] }, 'nobody is pinged by what is typed');
  assert.match(said(await press(author, 'lfg:new')), /Masz już kartę/);
  assert.match(said(await send(author)), /Masz już kartę/);
});

test('who joins is told to the author in the thread under the card – once; the channel stays quiet', async () => {
  const [ola, kuba, iga] = people;
  assert.match(said(await press(author, `lfg:join:${post().id}`)), /To Twoja ekipa/);
  assert.match(said(await press(ola, `lfg:join:${post().id}`)), /Dołączasz do ekipy/);
  assert.equal(thread().parentId, channel().id);
  assert.equal(thread().messageList.length, 1);
  assert.deepEqual(thread().messageList[0].body.allowedMentions, { users: [author.id, ola.id] });
  assert.match(thread().messageList[0].content, /Brakuje jeszcze: \*\*1\*\*/);
  assert.match(textOf(card().body), new RegExp(`Grają:\\*\\* <@${ola.id}>`));
  assert.match(said(await press(kuba, `lfg:leave:${post().id}`)), /Nie ma Cię/);
  await press(ola, `lfg:leave:${post().id}`);
  assert.match(textOf(card().body), /0 z 2/);
  await press(ola, `lfg:join:${post().id}`);
  assert.equal(thread().messageList.length, 1, 'there and back: told once');
  assert.equal(channel().messageList.length, 2);

  // two people click at the same moment: one place, one of them
  const both = await Promise.all([press(kuba, `lfg:join:${post().id}`), press(iga, `lfg:join:${post().id}`)]);
  assert.equal(post().joined.length, 2);
  assert.equal(both.filter((i) => /Komplet – ta ekipa/.test(said(i))).length, 1);
  assert.equal(post().state, 'full');
  assert.match(textOf(card().body), /komplet!/);
  assert.ok(card().components[0].components.find((c) => c.type === 1).components[0].disabled, '„Dołączam” is off');
  await press(kuba, `lfg:leave:${post().id}`);
  assert.equal(post().state, 'open', 'a place is free again');
  await press(kuba, `lfg:join:${post().id}`);
});

test('„Pokój głosowy”: the author gets a room for the whole group, the others only its link', async () => {
  const [, kuba] = people;
  assert.match(said(await press(kuba, `lfg:room:${post().id}`)), /tylko autor karty/);
  const i = await press(author, `lfg:room:${post().id}`);
  assert.match(said(i), /Pokój głosowy jest gotowy/);
  const room = guild.channels.cache.get(post().room);
  assert.equal(room.parentId, db.build(guild.id).categories.catVoice);
  assert.equal(room.userLimit, 3, 'two and the author');
  assert.match(textOf(card().body), new RegExp(`<#${room.id}>`));
  assert.match(said(await press(kuba, `lfg:room:${post().id}`)), new RegExp(`<#${room.id}>`));
  // nobody comes: it waits ten minutes, then it is gone
  assert.equal(await rooms.sweep(guild, START + 5 * MIN), 0);
  assert.equal(await rooms.sweep(guild, START + 11 * MIN), 1);
  assert.ok(!guild.channels.cache.has(room.id));
});

test('it closes half an hour after the group is complete; a day later the card and its thread are gone', async () => {
  const full = post().fullAt;
  clock(full + 29 * MIN);
  assert.deepEqual(await lfg.round(guild), { closed: 0, removed: 0 });
  clock(full + 31 * MIN);
  assert.deepEqual(await lfg.round(guild), { closed: 1, removed: 0 });
  assert.match(textOf(card().body), /✅ Ekipa zebrana/);
  assert.deepEqual(customIds(card().body), []);
  assert.match(said(await press(people[3], `lfg:join:${post().id}`)), /już się zebrała/);
  const [message, wasThread] = [card(), thread()];
  clock(full + 31 * MIN + 25 * HOUR);
  assert.deepEqual(await lfg.round(guild), { closed: 0, removed: 1 });
  assert.ok(message.deleted && !guild.channels.cache.has(wasThread.id));
  assert.deepEqual(db.guild(guild.id).lfg, []);
});

test('nobody came for three hours: „Zakończone”; the author or the team may end it sooner; after a restart all goes on', async () => {
  const now = Date.now();
  await send(people[0], { need: '9' });
  db.guild(guild.id).lfg = JSON.parse(JSON.stringify(db.guild(guild.id).lfg)); // (as read back from the disk)
  clock(now + 3 * HOUR + MIN);
  assert.equal((await lfg.round(guild)).closed, 1);
  assert.match(textOf(card().body), /⌛ Zakończone/);
  await send(people[1]);
  assert.match(said(await press(people[2], `lfg:end:${post().id}`)), /tylko autor/);
  await press(guild.members.cache.get('1'), `lfg:end:${post().id}`);
  assert.equal(post().state, 'over');
  assert.match(said(await send(people[1])), /za dwie minuty/);
});

test('no right to make a thread: the author hears of it by DM', async () => {
  clock(Date.now() + 5 * MIN);
  await send(people[3], { need: '1' });
  guild.refuseThreads = true;
  await press(people[4], `lfg:join:${post().id}`);
  guild.refuseThreads = false;
  assert.equal(post().thread, undefined);
  const dm = guild.dms.at(-1);
  assert.equal(dm.to, people[3].id);
  assert.match(dm.payload.content, /Ktoś dołączył do Twojej ekipy/);
});

test('the menu card deleted by hand comes back', async () => {
  const [entry] = db.build(guild.id).posts.lfg;
  await channel().messageList.find((m) => m.id === entry.id).delete();
  await lfg.round(guild);
  assert.deepEqual(customIds(channel().messageList.at(-1).body), ['lfg:new']);
});
