'use strict';

// 🎬 Media (the owner, 20 December: „media dostaje hammer+ i 1000 młotków miesięcznie … musi najmniej 2-3 video wysłać
// … z hashtagiem #hammerclient i tagiem @hammerlauncherclient”): the role, #🎬 zostań-media and #📹 filmy-media, the
// 🎬 Media ticket, film links counted per Polish month, and from the 1st at 12:00 one gift code by DM (1000 młotków +
// Hammer+ 31 days) for each Media member with at least 2 films – a reminder for the rest. Fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild, FakeMessage } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const store = require('../src/web/store');
const config = require('../src/lib/config');
const gifts = require('../src/web/giftcodes');
const media = require('../src/features/media');

const at = (iso) => Date.parse(iso);
let guild;
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const textOf = (msg) => JSON.stringify(msg.body ?? msg);

function post(authorId, content, when = at('2026-11-10T12:00:00Z')) {
  const m = new FakeMessage(ch('mediaVideos'), { content }, authorId);
  m.member = guild.members.cache.get(authorId) ?? null;
  m.createdTimestamp = when;
  m.reacted = [];
  m.react = async (e) => m.reacted.push(e);
  return m;
}

test.before(async () => {
  store.load();
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  const role = db.roleId(guild.id, 'media');
  guild.addMember('201', [role]);
  guild.addMember('202', [role]);
  guild.addMember('203', [role]);
  guild.addMember('204', []);
  guild.closedDms.add('203');
});

test('the role, both channels with their cards, and the ticket type', () => {
  const role = guild.roles.cache.get(db.roleId(guild.id, 'media'));
  assert.ok(role, 'the 🎬 Media role exists');
  assert.match(role.name, /Media/);
  assert.ok(ch('media') && ch('mediaVideos'), 'both channels exist');
  const info = textOf(ch('media').messageList.at(-1));
  for (const words of ['1000 młotków', 'Hammer+ na 31 dni', '#hammerclient', '@hammerlauncherclient', '2–3 filmy tygodniowo', 'Mam kod', 'ticket **🎬 Media**']) assert.ok(info.includes(words), words);
  assert.match(textOf(ch('mediaVideos').messageList.at(-1)), /Filmy twórców Media/);
  const type = config.ticketTypes.find((t) => t.id === 'media');
  assert.ok(type && type.questions.length <= 5, 'the 🎬 Media ticket');
  assert.ok(gifts.KINDS.includes('media'));
});

test('film links: one way of writing, only video platforms', () => {
  assert.equal(media.normalize('https://www.tiktok.com/@nick/video/123?is_from_webapp=1'), 'tiktok.com/@nick/video/123');
  assert.equal(media.normalize('https://youtube.com/watch?v=abc&t=3'), 'youtube.com/watch?v=abc');
  assert.equal(media.normalize('https://youtu.be/abc.'), 'youtu.be/abc');
  assert.equal(media.normalize('https://www.tiktok.com/'), null, 'a bare platform address is no film');
  assert.equal(media.normalize('https://example.com/video/1'), null);
  assert.deepEqual(media.linksOf('a https://tiktok.com/@a/video/1 b https://www.tiktok.com/@a/video/1/ c https://instagram.com/reel/X'), ['tiktok.com/@a/video/1', 'instagram.com/reel/X']);
});

test('only 🎬 Media members on #filmy-media count; the same film once; a deleted post stops counting', async () => {
  assert.deepEqual(await media.onMessage(post('201', 'Mój film https://www.tiktok.com/@a/video/1')), ['tiktok.com/@a/video/1']);
  const second = post('201', 'https://www.instagram.com/reel/AbC/ i znowu https://tiktok.com/@a/video/1');
  assert.deepEqual(await media.onMessage(second), ['instagram.com/reel/AbC']);
  assert.deepEqual(second.reacted, ['✅']);
  assert.deepEqual(await media.onMessage(post('201', 'https://tiktok.com/@a/video/1')), [], 'the same film again');
  assert.deepEqual(await media.onMessage(post('204', 'https://tiktok.com/@b/video/9')), [], 'no Media role');
  assert.deepEqual(await media.onMessage(post('202', 'bez linku')), []);
  assert.equal(media.countOf(guild.id, '2026-11', '201'), 2);
  const third = post('202', 'https://youtu.be/one');
  await media.onMessage(third);
  await media.onMessage(post('202', 'https://youtu.be/two'));
  assert.equal(media.countOf(guild.id, '2026-11', '202'), 2);
  assert.equal(media.onDelete({ id: third.id, guildId: guild.id }), true);
  assert.equal(media.countOf(guild.id, '2026-11', '202'), 1);
  await media.onMessage(post('203', 'https://kick.com/x/videos/1 https://twitch.tv/videos/2'));
  assert.equal(media.countOf(guild.id, '2026-11', '203'), 2);
  // 2–3 a week: 7 films a month earn the code
  for (let i = 1; i <= 5; i += 1) {
    await media.onMessage(post('201', `https://www.tiktok.com/@a/video/10${i}`));
    await media.onMessage(post('203', `https://kick.com/x/videos/10${i}`));
  }
  assert.equal(media.countOf(guild.id, '2026-11', '201'), 7);
  assert.equal(media.countOf(guild.id, '2026-11', '203'), 7);
});

test('the 1st at 12:00 Polish time pays the month before: a code by DM, a reminder, closed DMs counted – once', async () => {
  assert.equal(media.dueMonth(at('2026-12-01T10:59:00Z')), null, 'not before 12:00 on the 1st');
  assert.equal(media.dueMonth(at('2026-12-01T11:00:00Z')), '2026-11');
  assert.equal(media.dueMonth(at('2026-12-14T09:00:00Z')), '2026-11', 'a bot down on the 1st catches up');
  assert.equal(media.dueMonth(at('2027-01-01T11:30:00Z')), '2026-12');

  const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
  guild.dms.length = 0;
  const done = await media.tick(client, { now: at('2026-12-01T11:05:00Z'), gap: 0 });
  assert.deepEqual(done.map(({ month, sent, closed, reminded, total }) => ({ month, sent, closed, reminded, total })), [{ month: '2026-11', sent: 1, closed: 1, reminded: 1, total: 3 }]);
  const to201 = guild.dms.filter((d) => d.to === '201');
  assert.equal(to201.length, 1);
  const code = /`([A-Z0-9-]+)`/.exec(to201[0].payload.content)[1];
  const gift = gifts.byCode(code);
  assert.deepEqual(gift.parts.find((x) => x.type === 'hammers'), { type: 'hammers', amount: 1000 });
  assert.deepEqual(gift.parts.find((x) => x.type === 'plus'), { type: 'plus', days: 31 });
  assert.equal(gift.parts.length, 2);
  assert.equal(gift.maxUses, 1);
  assert.equal(gift.source.kind, 'media');
  assert.match(to201[0].payload.content, /Sklep → „Hammer\+ i młotki” → „Mam kod”/);
  assert.match(guild.dms.find((d) => d.to === '202').payload.content, /\*\*2–3 filmy tygodniowo\*\*/, 'one film → a reminder');
  assert.equal(guild.dms.some((d) => d.to === '204'), false, 'no role → nothing');
  assert.ok(gifts.bySource(`media:${guild.id}:203:2026-11`), 'closed DMs still have their code for the team');
  const log = ch('serverLogs').messageList.at(-1).content;
  assert.match(log, /Program Media za listopad 2026/);
  assert.equal(log.includes(code), false, 'never a code in the log');
  for (const d of guild.dms) assert.equal(/w miesiącu|min\. 7|co najmniej \*\*7/.test(d.payload.content), false, 'only „2–3 filmy tygodniowo”');

  assert.deepEqual(await media.tick(client, { now: at('2026-12-01T11:10:00Z'), gap: 0 }), [], 'paid once');
  assert.equal(guild.dms.filter((d) => d.to === '201').length, 1);
});
