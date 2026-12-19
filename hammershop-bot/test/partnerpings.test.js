'use strict';

// The partner ping on the partners' and streamers' channels: once a day at 18:00 Polish time, once per channel, the ping before
// deleted first so nothing piles up – for the 🤝 Ping partnerski role only, never @everyone. The Discord server is the
// fake one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const pings = require('../src/features/partnerpings');

let guild;
let kraina;
let wioska;
let pingRole;
let rolesChannel;
test.before(async () => {
  guild = new FakeGuild();
  kraina = await guild.channels.create({ name: 'kraina-craftu' });
  wioska = await guild.channels.create({ name: 'wioska' });
  rolesChannel = await guild.channels.create({ name: 'role' });
  pingRole = await guild.roles.create({ name: '🤝 Ping partnerski', permissions: 0n });
  db.setBuild(guild.id, { roles: { pingPartners: pingRole.id }, channels: { roles: rolesChannel.id } });
});
test.beforeEach(() => {
  kraina.messageList = [];
  wioska.messageList = [];
  db.guild(guild.id).partners = [
    { id: 'p1', name: 'Kraina *Craftu*', kind: 'discord', discord: { channelId: kraina.id } },
    { id: 'p2', name: 'Wioska', kind: 'both', discord: { channelId: wioska.id } },
    { id: 'p3', name: 'Tylko MC', kind: 'minecraft', discord: null },
  ];
});

// Polish time in December is UTC+1: 18:00 in Warsaw = 17:00 UTC.
const at = (iso) => Date.parse(iso);

test('the day in Polish time; only 18:00–18:59 pings – also in summer time', () => {
  assert.equal(pings.HOUR, 18);
  assert.deepEqual(pings.periodOf(at('2026-12-11T17:00:30Z')), { slot: '2026-12-11', first: true });
  assert.deepEqual(pings.periodOf(at('2026-12-11T17:59:00Z')), { slot: '2026-12-11', first: true });
  assert.deepEqual(pings.periodOf(at('2026-12-11T18:00:00Z')), { slot: '2026-12-11', first: false });
  assert.deepEqual(pings.periodOf(at('2026-12-11T16:59:00Z')), { slot: '2026-12-11', first: false });
  for (const hour of ['23', '07', '15']) assert.equal(pings.periodOf(at(`2026-12-11T${hour}:00:00Z`)).first, false, `${hour}:00 UTC – not the ping hour`);
  // the day turns at Polish midnight, not at UTC midnight
  assert.equal(pings.periodOf(at('2026-12-11T23:10:00Z')).slot, '2026-12-12');
  // summer time (UTC+2): 18:00 in Warsaw = 16:00 UTC
  assert.deepEqual(pings.periodOf(at('2026-07-01T16:05:00Z')), { slot: '2026-07-01', first: true });
  assert.equal(pings.periodOf(at('2026-07-01T17:05:00Z')).first, false);
});

test('at 18:00 every partner channel gets one @everyone ping – never twice the same day, even when the bot looks every minute', async () => {
  const res = await pings.round(guild, at('2026-12-11T17:00:10Z'));
  assert.deepEqual(res, { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  const msg = kraina.messageList[0];
  const [line, note] = msg.content.split('\n');
  assert.equal(line, `<@&${pingRole.id}> 🤝 Poznaj partnera ${require('../src/lib/config').brand.name} – **Kraina \\*Craftu\\***! Zaproszenie na ich serwer znajdziesz na karcie wyżej.`);
  assert.equal(note, `-# Nie chcesz tych pingów? Zdejmij rolę na <#${rolesChannel.id}>.`);
  assert.doesNotMatch(msg.content, /@everyone|@here/);
  assert.deepEqual(msg.body.allowedMentions, { roles: [pingRole.id] }, 'only the role is notified – never everyone');
  assert.deepEqual(db.guild(guild.id).partners[0].discord.ping, { messageId: msg.id, slot: '2026-12-11' });
  for (const minute of ['01', '15', '59']) assert.deepEqual(await pings.round(guild, at(`2026-12-11T17:${minute}:00Z`)), { pinged: 0, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.equal(wioska.messageList.length, 1);
});

test('nothing at other hours; the next day at 18:00 the old ping is deleted and a new one sent – one ping on the channel', async () => {
  await pings.round(guild, at('2026-12-11T17:00:00Z'));
  const first = kraina.messageList[0].id;
  // no ping at 00:00, 08:00, 16:00 or any other hour of the next day
  for (const iso of ['2026-12-11T23:00:00Z', '2026-12-12T07:00:00Z', '2026-12-12T15:00:00Z', '2026-12-12T16:30:00Z']) {
    assert.deepEqual(await pings.round(guild, at(iso)), { pinged: 0, skipped: 0 }, iso);
  }
  assert.equal(kraina.messageList[0].id, first);
  assert.deepEqual(await pings.round(guild, at('2026-12-12T17:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.notEqual(kraina.messageList[0].id, first);
  assert.equal(wioska.messageList.length, 1);
  assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-12');
});

test('a ping left from the old 0/8/16 schedule is replaced at 18:00', async () => {
  const old = await kraina.send({ content: '@everyone stary ping' });
  db.guild(guild.id).partners[0].discord.ping = { messageId: old.id, slot: '2026-12-11 16' };
  assert.deepEqual(await pings.round(guild, at('2026-12-11T17:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.notEqual(kraina.messageList[0].id, old.id);
});

test('a bot restarted at 18:20 catches up; one started at 19:00 waits for the next day', async () => {
  assert.deepEqual(await pings.round(guild, at('2026-12-11T18:00:00Z')), { pinged: 0, skipped: 0 }, '19:00 – not at odd hours');
  assert.equal(kraina.messageList.length, 0);
  assert.deepEqual(await pings.round(guild, at('2026-12-11T17:20:00Z')), { pinged: 2, skipped: 0 });
});

test('the old ping deleted by hand, or the channel gone: no error; Discord not answering: no second ping until it can delete the old one', async () => {
  await pings.round(guild, at('2026-12-11T17:00:00Z'));
  await kraina.messageList[0].delete(); // someone deleted it
  assert.deepEqual(await pings.round(guild, at('2026-12-12T17:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);

  // Discord does not answer when the old ping is fetched – the old one stays, no new one
  const fetch = kraina.messages.fetch;
  kraina.messages.fetch = async () => Promise.reject(Object.assign(new Error('Service Unavailable'), { status: 503 }));
  try {
    assert.deepEqual(await pings.round(guild, at('2026-12-13T17:00:00Z')), { pinged: 1, skipped: 1 });
    assert.equal(kraina.messageList.length, 1);
    assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-12');
  } finally {
    kraina.messages.fetch = fetch;
  }
  // a minute later it works
  assert.deepEqual(await pings.round(guild, at('2026-12-13T17:01:00Z')), { pinged: 1, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-13');

  // the channel deleted by hand – skipped quietly
  db.guild(guild.id).partners[1].discord.channelId = '999';
  assert.deepEqual(await pings.round(guild, at('2026-12-14T17:00:00Z')), { pinged: 1, skipped: 0 });
});

test('a streamer\'s channel (the kind „streamer”, under 🎥 STREAMERZY) gets the ping too – in its own words, with or without a server of their own', async () => {
  const solo = await guild.channels.create({ name: 'streamik' });
  const ekipa = await guild.channels.create({ name: 'ekipa' });
  db.guild(guild.id).partners.push(
    { id: 's1', name: 'Streamik', kind: 'streamer', discord: { invite: null, code: null, guildId: null, guildName: null, guildIcon: null, memberCount: null, channelId: solo.id, messageId: '1' }, streamer: { twitch: 'streamik' } },
    { id: 's2', name: 'Ekipa', kind: 'streamer', discord: { invite: 'https://discord.gg/ekipa', code: 'ekipa', guildId: '7', guildName: 'Ekipa', guildIcon: null, memberCount: 12, channelId: ekipa.id, messageId: '2' }, streamer: { kick: 'ekipa' } },
  );
  assert.deepEqual(await pings.round(guild, at('2026-12-11T17:00:10Z')), { pinged: 4, skipped: 0 }, 'the two partners and the two streamers');
  assert.deepEqual([kraina.messageList.length, wioska.messageList.length, solo.messageList.length, ekipa.messageList.length], [1, 1, 1, 1]);
  const [line, note] = solo.messageList[0].body.content.split('\n');
  assert.equal(line, `<@&${pingRole.id}> 🎥 Poznaj streamera ${require('../src/lib/config').brand.name} – **Streamik**! Linki do streamów znajdziesz na karcie wyżej.`);
  assert.equal(note, `-# Nie chcesz tych pingów? Zdejmij rolę na <#${rolesChannel.id}>.`);
  assert.deepEqual(solo.messageList[0].body.allowedMentions, { roles: [pingRole.id] }, 'only the role – never everyone');
  assert.match(kraina.messageList[0].body.content, /🤝 Poznaj partnera/);
  assert.equal(db.guild(guild.id).partners[3].discord.ping.slot, '2026-12-11');
  // once a day there too: the next minutes add nothing, the next day replaces the ping
  assert.deepEqual(await pings.round(guild, at('2026-12-11T17:30:00Z')), { pinged: 0, skipped: 0 });
  assert.deepEqual(await pings.round(guild, at('2026-12-12T17:00:00Z')), { pinged: 4, skipped: 0 });
  assert.deepEqual([solo.messageList.length, ekipa.messageList.length], [1, 1]);
  assert.equal(db.guild(guild.id).partners[4].discord.ping.slot, '2026-12-12');
});

test('a partner that became a streamer keeps its one ping of the day; the next day\'s ping says „Poznaj streamera” – and back', async () => {
  await pings.round(guild, at('2026-12-11T17:00:00Z'));
  const p = db.guild(guild.id).partners[0];
  const first = kraina.messageList[0].id;
  p.kind = 'streamer'; // changed in the panel: the channel moved to 🎥 STREAMERZY
  assert.deepEqual(await pings.round(guild, at('2026-12-11T17:20:00Z')), { pinged: 0, skipped: 0 }, 'no second ping the same day');
  assert.deepEqual(kraina.messageList.map((m) => m.id), [first]);
  assert.deepEqual(await pings.round(guild, at('2026-12-12T17:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1, 'the old ping deleted first');
  assert.match(kraina.messageList[0].body.content, /🎥 Poznaj streamera .* – \*\*Kraina \\\*Craftu\\\*\*\*!/);
  p.kind = 'discord';
  assert.deepEqual(await pings.round(guild, at('2026-12-13T17:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.match(kraina.messageList[0].body.content, /🤝 Poznaj partnera/);
});

test('no 🤝 Ping partnerski role on the server: no ping at all – never @everyone instead', async () => {
  const build = db.build(guild.id);
  db.setBuild(guild.id, { ...build, roles: {} });
  try {
    assert.deepEqual(await pings.round(guild, at('2026-12-11T17:00:00Z')), { pinged: 0, skipped: 0, noRole: true });
    assert.equal(kraina.messageList.length, 0);
    // the role deleted by hand: the same
    db.setBuild(guild.id, { ...build, roles: { pingPartners: '424242' } });
    assert.equal((await pings.round(guild, at('2026-12-11T17:00:00Z'))).noRole, true);
    assert.equal(wioska.messageList.length, 0);
  } finally {
    db.setBuild(guild.id, build);
  }
});
