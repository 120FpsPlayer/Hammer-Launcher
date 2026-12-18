'use strict';

// „Ping sklep” (the owner, 18 December): once a day at 12:00 Polish time, one ping on #🔥 oferty-dnia for the
// 🛒 Ping sklep role only – never @everyone – the role and the owner's line, the deal of the day and where to take the
// role off, the ping before deleted first. Members pick the
// role in #role or in the „Powiadomienia” list; a server built before gets the role at the next start. Fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const store = require('../src/web/store');
const shop = require('../src/web/shop');
const ping = require('../src/features/offersping');
const selfroles = require('../src/features/selfroles');
const board = require('../src/features/offersboard');

// Polish time in December is UTC+1: 12:00 in Warsaw = 11:00 UTC.
const at = (iso) => Date.parse(iso);
let guild;
const channel = () => guild.channels.cache.get(db.channelId(guild.id, 'offers'));
const pingsOn = () => channel().messageList.filter((m) => /Zobacz dzisiejszy sklep/.test(m.content ?? ''));

test.before(async () => {
  store.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

test('the day in Polish time; only 12:00–12:59 pings – also in summer time', () => {
  assert.equal(ping.HOUR, 12);
  assert.deepEqual(ping.periodOf(at('2026-12-18T11:00:30Z')), { slot: '2026-12-18', first: true });
  assert.deepEqual(ping.periodOf(at('2026-12-18T11:59:00Z')), { slot: '2026-12-18', first: true });
  assert.equal(ping.periodOf(at('2026-12-18T12:00:00Z')).first, false);
  assert.equal(ping.periodOf(at('2026-12-18T10:59:00Z')).first, false);
  assert.equal(ping.periodOf(at('2026-12-18T23:10:00Z')).slot, '2026-12-19', 'the day turns at Polish midnight');
  assert.deepEqual(ping.periodOf(at('2026-07-01T10:05:00Z')), { slot: '2026-07-01', first: true }, 'summer: 12:00 = 10:00 UTC');
});

test('the role is in the layout, among the notification roles, and /zbuduj makes it', () => {
  const role = guild.roles.cache.get(db.roleId(guild.id, 'pingShop'));
  assert.ok(role, 'made with the server');
  assert.match(role.name, /Ping sklep$/);
  assert.ok(selfroles.SELF_ROLES.some((s) => s.key === 'pingShop' && /12:00/.test(s.description)));
  assert.ok(selfroles.available(guild).some((s) => s.key === 'pingShop'));
});

test('at 12:00 one ping on #oferty-dnia: the role, the owner\'s line, the deal, where to take the role off – never twice the same day', async () => {
  const roleId = db.roleId(guild.id, 'pingShop');
  assert.equal(await ping.round(guild, at('2026-12-18T10:30:00Z')), 'hour', 'not before 12:00');
  assert.equal(await ping.round(guild, at('2026-12-18T11:00:20Z')), 'pinged');
  const [msg] = pingsOn();
  assert.ok(msg);
  const lines = msg.content.split('\n');
  assert.equal(lines[0], `<@&${roleId}> Zobacz dzisiejszy sklep! Może znajdziesz coś ciekawego w promocji!`, 'the owner\'s line first');
  const deal = shop.dealOf(at('2026-12-18T11:00:20Z'));
  assert.ok(deal, 'the test shop has a deal of the day');
  assert.match(lines[1], new RegExp(`^🔥 Okazja dnia: \\*\\*.+\\*\\* −${deal.percent}% – ~~`));
  assert.equal(lines.at(-1), `-# Nie chcesz tych pingów? Zdejmij rolę na <#${db.channelId(guild.id, 'roles')}>.`);
  assert.equal(lines.length, 3);
  assert.doesNotMatch(msg.content, /@everyone|@here/);
  assert.deepEqual(msg.body.allowedMentions, { roles: [roleId] }, 'only the role is notified');
  assert.deepEqual(db.guild(guild.id).offersPing, { messageId: msg.id, slot: '2026-12-18' });
  for (const minute of ['01', '30', '59']) assert.equal(await ping.round(guild, at(`2026-12-18T11:${minute}:00Z`)), 'done');
  assert.equal(pingsOn().length, 1);
});

test('the next day at 12:00 the old ping goes and a new one comes – one ping on the channel; a ping deleted by hand is fine', async () => {
  const first = pingsOn()[0].id;
  for (const iso of ['2026-12-18T23:00:00Z', '2026-12-19T07:00:00Z', '2026-12-19T10:59:00Z']) assert.equal(await ping.round(guild, at(iso)), 'hour', iso);
  assert.equal(await ping.round(guild, at('2026-12-19T11:05:00Z')), 'pinged');
  assert.equal(pingsOn().length, 1);
  assert.notEqual(pingsOn()[0].id, first);
  // someone deleted it by hand – the next day simply sends a new one
  channel().messageList = channel().messageList.filter((m) => m.id !== pingsOn()[0].id);
  assert.equal(await ping.round(guild, at('2026-12-20T11:00:00Z')), 'pinged');
  assert.equal(pingsOn().length, 1);
  assert.equal(db.guild(guild.id).offersPing.slot, '2026-12-20');
});

test('no role, no ping (never @everyone instead); no offers channel – nothing either', async () => {
  const build = db.build(guild.id);
  db.setBuild(guild.id, { ...build, roles: { ...build.roles, pingShop: '424242' } });
  assert.equal(await ping.round(guild, at('2026-12-21T11:00:00Z')), 'noRole');
  db.setBuild(guild.id, { ...build, channels: { ...build.channels, offers: '434343' } });
  assert.equal(await ping.round(guild, at('2026-12-21T11:00:00Z')), 'noChannel');
  db.setBuild(guild.id, build);
  assert.equal(pingsOn().length, 1);
});

test('without the shop\'s deal or a #role channel the ping is the role and the owner\'s line alone; only that role is notified', () => {
  const real = shop.dealOf;
  shop.dealOf = () => null;
  try {
    assert.deepEqual(ping.pingBody(guild, '777', at('2026-12-18T11:00:00Z'), null), {
      content: '<@&777> Zobacz dzisiejszy sklep! Może znajdziesz coś ciekawego w promocji!',
      allowedMentions: { roles: ['777'] },
    });
  } finally {
    shop.dealOf = real;
  }
});

test('a server built before: 🛒 Ping sklep is made at the next start and #role gets its button in place – once', async () => {
  const old = db.roleId(guild.id, 'pingShop');
  guild.roles.cache.delete(old);
  const build = db.build(guild.id);
  const roles = { ...build.roles };
  delete roles.pingShop;
  db.setBuild(guild.id, { ...build, roles });
  const rolesChannel = guild.channels.cache.get(db.channelId(guild.id, 'roles'));
  const card = rolesChannel.messageList.find((m) => JSON.stringify(m.body).includes('sr:pingAnnouncements'));
  await card.edit(selfroles.rolesPanels(guild)[1]);
  assert.ok(!JSON.stringify(card.body).includes('sr:pingShop'));
  const before = rolesChannel.messageList.length;

  const made = await selfroles.ensurePingRoles(guild);
  assert.ok(made.pingShop);
  assert.match(made.pingShop.name, /Ping sklep$/);
  assert.equal(db.roleId(guild.id, 'pingShop'), made.pingShop.id);
  assert.ok(made.pingPartners, 'the partner ping stays as it was');
  assert.ok(JSON.stringify(card.body).includes('sr:pingShop'), 'the same message got the button');
  assert.equal(rolesChannel.messageList.length, before, 'edited in place – nothing new posted');
  const count = guild.roles.cache.size;
  assert.equal((await selfroles.ensurePingRoles(guild)).pingShop.id, made.pingShop.id);
  assert.equal(guild.roles.cache.size, count, 'no second role');
});

test('the „Dziś w Sklepie” card says where to get the 12:00 ping – no mention that would notify anybody', () => {
  const card = textOf(board.boardPayload(guild, at('2026-12-18T11:00:00Z')));
  assert.match(card, /ping codziennie o \*\*12:00\*\*, żeby nie przegapić promocji\? Wybierz rolę \*\*🛒 Ping sklep\*\*/);
  assert.doesNotMatch(card, /<@&/);
});
