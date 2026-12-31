'use strict';

// Voice rooms on demand (src/features/voicerooms.js – the owner, 31 December): „➕ Stwórz pokój” makes a room and moves its owner in, it
// goes when the last one leaves (also after a restart), the longest there takes it over, the owner's buttons, and the limits.
process.env.HS_TEST_PROFILE = 'launcher';
const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionsBitField } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const rooms = require('../src/features/voicerooms');
const webStore = require('../src/web/store');

const START = Date.parse('2027-01-08T18:00:00+01:00');
let guild;
let ids = 0;
const clock = (ms) => test.mock.timers.setTime(ms);
const lobby = () => guild.channels.cache.get(db.channelId(guild.id, 'voiceCreate'));
const list = () => guild.channels.cache.filter((c) => c.parentId === lobby().parentId && c.id !== lobby().id);
const person = (name) => {
  const m = guild.addMember(`3100000000000${String(++ids).padStart(5, '0')}`, [db.roleId(guild.id, 'member')]);
  m.displayName = name;
  return m;
};
/** Somebody goes to a voice channel (null: leaves) – Discord tells the bot; what the bot moves is told back too. */
async function go(member, channel) {
  const before = member.voiceChannelId ?? null;
  member.voiceChannelId = channel?.id ?? null;
  const moves = (guild.voiceMoves ??= []).length;
  await rooms.onVoice({ guild, member, channelId: before }, { guild, member, channelId: member.voiceChannelId });
  for (const [id, from, to] of guild.voiceMoves.slice(moves)) await rooms.onVoice({ guild, member: guild.members.cache.get(id), channelId: from }, { guild, member: guild.members.cache.get(id), channelId: to });
}
async function press(member, room, kind, customId, more = {}) {
  const i = createInteraction({ guild, member, kind, customId, channel: room, ...more });
  await handle(i, new Map());
  return textOf(lastResponse(i));
}

test.before(async () => {
  test.mock.timers.enable({ apis: ['Date'], now: START });
  webStore.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: '1' });
});
test.after(() => test.mock.timers.reset());

test('only this server asks Discord for voice states', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  assert.match(index, /profile\.launcher \? \[GatewayIntentBits\.GuildVoiceStates\] : \[\]/);
  assert.match(index, /VoiceStateUpdate\]: 'voiceState'/);
});

test('whoever joins „➕ Stwórz pokój” gets a room of their own and its card; the last one out – it is gone', async () => {
  const ola = person('Ola');
  await go(ola, lobby());
  assert.equal(list().size, 1);
  const room = list().first();
  assert.equal(room.name, '🔊 Ola');
  assert.equal(ola.voiceChannelId, room.id);
  assert.equal(room.messageList.length, 1);
  assert.match(textOf(room.messageList[0].body), new RegExp(`<@${ola.id}>, to Twój pokój!`));
  const kuba = person('Kuba');
  await go(kuba, room);
  assert.equal(room.messageList.length, 1, 'one card');

  // the owner leaves: who has been there the longest takes it
  const iga = person('Iga');
  clock(START + 60_000);
  await go(iga, room);
  await go(ola, null);
  assert.equal(rooms.rooms(guild.id)[room.id].owner, kuba.id);
  assert.match(room.messageList.at(-1).content, new RegExp(`<@${kuba.id}>, pokój jest teraz Twój`));
  await go(kuba, null);
  assert.equal(rooms.rooms(guild.id)[room.id].owner, iga.id);
  await go(iga, null);
  assert.equal(list().size, 0);
  assert.deepEqual(rooms.rooms(guild.id), {});
});

test('the buttons: only the owner (and the team) changes the room', async () => {
  clock(START + 10 * 60_000);
  const [szef, gosc, obcy] = ['Szef', 'Gość', 'Obcy'].map(person);
  await go(szef, lobby());
  const room = list().first();
  await go(gosc, room);
  assert.match(await press(gosc, room, 'button', 'vroom:lock'), /tylko właściciel pokoju/);

  assert.match(await press(szef, room, 'button', 'vroom:lock'), /Pokój zamknięty/);
  assert.equal(obcy.permissionsIn(room).has('Connect'), false);
  assert.equal(szef.permissionsIn(room).has('Connect'), true);
  assert.match(textOf(room.messageList[0].body), /Zamknięty/);
  assert.match(await press(szef, room, 'button', 'vroom:lock'), /Pokój otwarty/);
  assert.equal(obcy.permissionsIn(room).has('Connect'), true);

  assert.match(await press(szef, room, 'select', 'vroom:limit', { values: ['4'] }), /najwyżej \*\*4\*\*/);
  assert.equal(room.userLimit, 4);
  const open = createInteraction({ guild, member: szef, kind: 'button', customId: 'vroom:name', channel: room });
  await handle(open, new Map());
  assert.equal(open.state.modals[0].custom_id, 'vroom:name');
  assert.match(await press(szef, room, 'modal', 'vroom:name', { fields: { name: 'kurwa' } }), /nie można użyć/);
  assert.match(await press(szef, room, 'modal', 'vroom:name', { fields: { name: 'discord.gg/abc' } }), /nie można użyć/);
  assert.match(await press(szef, room, 'modal', 'vroom:name', { fields: { name: 'Bedwars z ekipą' } }), /Bedwars z ekipą/);
  assert.equal(room.name, '🔊 Bedwars z ekipą');

  assert.match(await press(szef, room, 'userselect', 'vroom:kick', { values: [obcy.id] }), /nie ma teraz w pokoju/);
  assert.match(await press(szef, room, 'userselect', 'vroom:kick', { values: [szef.id] }), /Siebie nie wyrzucisz/);
  assert.match(await press(szef, room, 'userselect', 'vroom:kick', { values: [gosc.id] }), /\*\*Gość\*\* wyleciała/);
  assert.equal(gosc.voiceChannelId, null);
  assert.equal(gosc.permissionsIn(room).has('Connect'), false, 'and does not come back');
  await go(szef, null);
});

test('one room per person, a pause between two, a nick with a bad word, no more than 25 rooms', async () => {
  clock(START + 20 * 60_000);
  rooms._forget();
  const ola = person('kurwa');
  await go(ola, lobby());
  const room = list().first();
  assert.equal(room.name, '🔊 Pokój gracza');
  const kuba = person('Kuba');
  await go(kuba, room);
  await go(ola, lobby());
  assert.equal(ola.voiceChannelId, room.id, 'the owner on „➕ Stwórz pokój” again: back in the room they have');
  await go(ola, null);
  await go(ola, lobby()); // Kuba has that room now, hers is a new one – after a pause
  assert.equal(list().size, 1);
  assert.match(lobby().messageList.at(-1).content, /co 30 sekund/);
  clock(Date.now() + 31_000);
  await go(ola, null);
  await go(ola, lobby());
  assert.equal(list().size, 2);
  const mine = ola.voiceChannelId;
  const iga = person('Iga');
  await go(iga, guild.channels.cache.get(mine));
  rooms.rooms(guild.id)[mine].owner = ola.id;
  assert.equal((await rooms.open(ola)).channel.id, mine);

  for (let i = list().size; i < rooms.MAX_ROOMS; i += 1) await go(person(`G${i}`), lobby());
  assert.equal(list().size, rooms.MAX_ROOMS);
  const late = person('Spóźniony');
  await go(late, lobby());
  assert.equal(list().size, rooms.MAX_ROOMS);
  assert.equal(late.voiceChannelId, lobby().id, 'they stay where they are');
  assert.match(lobby().messageList.at(-1).content, /wszystkie pokoje są teraz zajęte/);
});

test('after a restart: empty rooms go, a room deleted by hand is forgotten, one whose owner left has a new owner', async () => {
  const all = [...list().values()];
  for (const m of guild.members.cache.values()) m.voiceChannelId = null;
  const [keep, byHand] = all;
  const stay = person('Zostaje');
  stay.voiceChannelId = keep.id;
  guild.channels.cache.delete(byHand.id);
  await rooms.sweep(guild);
  assert.deepEqual([...list().keys()], [keep.id]);
  assert.deepEqual(Object.keys(rooms.rooms(guild.id)), [keep.id]);
  assert.equal(rooms.rooms(guild.id)[keep.id].owner, stay.id);
  stay.voiceChannelId = null;
  await rooms.sweep(guild);
  assert.equal(list().size, 0);
});

test('a right is missing: the log channel hears of it once, nothing breaks', async () => {
  rooms._forget();
  const botRole = guild.roles.cache.find((r) => r.managed);
  const kept = botRole.permissions;
  const brand = guild.me.roles.cache;
  const others = [...brand.values()].filter((r) => r !== botRole);
  others.forEach((r) => brand.delete(r.id));
  botRole.permissions = new PermissionsBitField(['ViewChannel', 'SendMessages', 'ManageChannels', 'Connect']);
  try {
    const logs = () => guild.channels.cache.get(db.channelId(guild.id, 'serverLogs')).messageList.filter((m) => /Pokoje głosowe/.test(m.content));
    const before = logs().length;
    await go(person('A'), lobby());
    await go(person('B'), lobby());
    assert.equal(list().size, 0);
    assert.equal(logs().length, before + 1);
    assert.match(logs().at(-1).content, /Przenoszenie członków/);
  } finally {
    botRole.permissions = kept;
    others.forEach((r) => brand.set(r.id, r));
  }
});
