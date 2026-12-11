'use strict';

// „@everyone” on the partners' channels: at 00:00, 08:00 and 16:00 Polish time, once per channel, the ping before deleted
// first so nothing piles up. The Discord server is the fake one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const pings = require('../src/features/partnerpings');

let guild;
let kraina;
let wioska;
test.before(async () => {
  guild = new FakeGuild();
  kraina = await guild.channels.create({ name: 'kraina-craftu' });
  wioska = await guild.channels.create({ name: 'wioska' });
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

// Polish time in December is UTC+1: 08:00 in Warsaw = 07:00 UTC.
const at = (iso) => Date.parse(iso);
const pingsIn = (channel) => channel.messageList.map((m) => m.content);

test('the period in Polish time: 00:00, 08:00 and 16:00 start one; only the first hour of it pings – also across the time change', () => {
  assert.deepEqual(pings.periodOf(at('2026-12-11T07:00:30Z')), { slot: '2026-12-11 08', first: true });
  assert.deepEqual(pings.periodOf(at('2026-12-11T07:59:00Z')), { slot: '2026-12-11 08', first: true });
  assert.deepEqual(pings.periodOf(at('2026-12-11T08:00:00Z')), { slot: '2026-12-11 08', first: false });
  assert.deepEqual(pings.periodOf(at('2026-12-11T14:59:00Z')), { slot: '2026-12-11 08', first: false });
  assert.deepEqual(pings.periodOf(at('2026-12-11T15:00:00Z')), { slot: '2026-12-11 16', first: true });
  assert.deepEqual(pings.periodOf(at('2026-12-11T23:10:00Z')), { slot: '2026-12-12 00', first: true });
  // summer time (UTC+2): 08:00 in Warsaw = 06:00 UTC; the night of the change keeps one period for the whole night
  assert.deepEqual(pings.periodOf(at('2026-07-01T06:05:00Z')), { slot: '2026-07-01 08', first: true });
  assert.equal(pings.periodOf(at('2026-03-29T00:30:00Z')).slot, '2026-03-29 00');
  assert.deepEqual(pings.periodOf(at('2026-03-29T03:30:00Z')), { slot: '2026-03-29 00', first: false });
});

test('at 08:00 every partner channel gets one @everyone ping – the same period never twice, even when the bot looks every minute', async () => {
  const res = await pings.round(guild, at('2026-12-11T07:00:10Z'));
  assert.deepEqual(res, { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  const msg = kraina.messageList[0];
  assert.match(msg.content, /^@everyone 🤝 Poznaj partnera .+ – \*\*Kraina \\\*Craftu\\\*\*\*! Zaproszenie na ich serwer znajdziesz na karcie wyżej\.$/);
  assert.deepEqual(msg.body.allowedMentions, { parse: ['everyone'] }, 'the ping really notifies');
  assert.deepEqual(db.guild(guild.id).partners[0].discord.ping, { messageId: msg.id, slot: '2026-12-11 08' });
  for (const minute of ['01', '15', '59']) assert.deepEqual(await pings.round(guild, at(`2026-12-11T07:${minute}:00Z`)), { pinged: 0, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.equal(wioska.messageList.length, 1);
});

test('at 16:00 the 08:00 ping is deleted and a new one sent – one ping on the channel, no spam', async () => {
  await pings.round(guild, at('2026-12-11T07:00:00Z'));
  const first = kraina.messageList[0].id;
  // nothing between the periods' first hours
  assert.deepEqual(await pings.round(guild, at('2026-12-11T11:00:00Z')), { pinged: 0, skipped: 0 });
  assert.deepEqual(await pings.round(guild, at('2026-12-11T15:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.notEqual(kraina.messageList[0].id, first);
  assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-11 16');
  await pings.round(guild, at('2026-12-11T23:00:00Z'));
  assert.deepEqual([pingsIn(kraina).length, pingsIn(wioska).length], [1, 1]);
  assert.equal(db.guild(guild.id).partners[1].discord.ping.slot, '2026-12-12 00');
});

test('a bot restarted at 08:20 catches up; one started at 10:00 waits for 16:00', async () => {
  assert.deepEqual(await pings.round(guild, at('2026-12-11T09:00:00Z')), { pinged: 0, skipped: 0 }, '10:00 – not at odd hours');
  assert.equal(kraina.messageList.length, 0);
  assert.deepEqual(await pings.round(guild, at('2026-12-11T07:20:00Z')), { pinged: 2, skipped: 0 });
});

test('the old ping deleted by hand, or the channel gone: no error; Discord not answering: no second ping until it can delete the old one', async () => {
  await pings.round(guild, at('2026-12-11T07:00:00Z'));
  await kraina.messageList[0].delete(); // someone deleted it
  assert.deepEqual(await pings.round(guild, at('2026-12-11T15:00:00Z')), { pinged: 2, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);

  // Discord does not answer when the old ping is fetched – the old one stays, no new one
  const fetch = kraina.messages.fetch;
  kraina.messages.fetch = async () => Promise.reject(Object.assign(new Error('Service Unavailable'), { status: 503 }));
  try {
    assert.deepEqual(await pings.round(guild, at('2026-12-11T23:00:00Z')), { pinged: 1, skipped: 1 });
    assert.equal(kraina.messageList.length, 1);
    assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-11 16');
  } finally {
    kraina.messages.fetch = fetch;
  }
  // a minute later it works
  assert.deepEqual(await pings.round(guild, at('2026-12-11T23:01:00Z')), { pinged: 1, skipped: 0 });
  assert.equal(kraina.messageList.length, 1);
  assert.equal(db.guild(guild.id).partners[0].discord.ping.slot, '2026-12-12 00');

  // the channel deleted by hand – skipped quietly
  db.guild(guild.id).partners[1].discord.channelId = '999';
  assert.deepEqual(await pings.round(guild, at('2026-12-12T07:00:00Z')), { pinged: 1, skipped: 0 });
});
