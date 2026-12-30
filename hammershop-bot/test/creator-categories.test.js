'use strict';

// 🎥 STREAMERZY and 🤝 PARTNERSTWA under 💬 SPOŁECZNOŚĆ, streamers first (the owner, 19 December: „daj kategorie
// partnerstw i streamerów pod kategorię społeczność, i żeby streamer był nad partnerstwami”): where /zbuduj puts them
// now, and the one move at the next start on a server built with the old order (src/features/layoutsync.js) – once,
// so categories the owner moves by hand later stay where he puts them.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const { CATEGORIES } = require('../src/builder/layout');
const layoutsync = require('../src/features/layoutsync');

const ORDER = ['catStats', 'catWelcome', 'catLauncher', 'catPartner', 'catSupport', 'catCommunity', 'catMedia', 'catStreamers', 'catPartnerships', 'catStaff', 'catLogs', 'catTickets', 'catClosed'];
/** The order of 17–19 December: the creators' categories right after 🛒 HAMMERSHOP, partners first. */
const OLD = ['catStats', 'catWelcome', 'catLauncher', 'catPartner', 'catPartnerships', 'catStreamers', 'catSupport', 'catCommunity', 'catMedia', 'catStaff', 'catLogs', 'catTickets', 'catClosed'];

async function built() {
  const guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  return guild;
}
const clientOf = (guild) => ({ guilds: { cache: new Map([[guild.id, guild]]) } });
/** The server's categories from the top down – the bot's by their layout keys, others by name. */
function categoryOrder(guild) {
  const keyOf = Object.fromEntries(Object.entries(db.build(guild.id).categories).map(([key, id]) => [id, key]));
  return [...guild.channels.cache.values()]
    .filter((c) => c.type === ChannelType.GuildCategory)
    .sort((a, b) => a.position - b.position || (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    .map((c) => keyOf[c.id] ?? c.name);
}
/** Puts the server's categories in `keys` order (as a server built before 19 December has them). */
async function arrange(guild, keys) {
  const { categories } = db.build(guild.id);
  const others = [...guild.channels.cache.values()].filter((c) => c.type === ChannelType.GuildCategory && !Object.values(categories).includes(c.id));
  const ids = [...keys.map((k) => categories[k]).filter((id) => guild.channels.cache.has(id)), ...others.map((c) => c.id)];
  await guild.channels.setPositions(ids.map((channel, position) => ({ channel, position })));
}

test('/zbuduj: 🎥 STREAMERZY and then 🤝 PARTNERSTWA right under 💬 SPOŁECZNOŚĆ', async () => {
  assert.deepEqual(CATEGORIES.map((c) => c.key), ORDER);
  const guild = await built();
  assert.deepEqual(categoryOrder(guild), ORDER);
  const name = (key) => guild.channels.cache.get(db.build(guild.id).categories[key]).name;
  assert.deepEqual(['catCommunity', 'catStreamers', 'catPartnerships'].map(name), ['〔 💬 SPOŁECZNOŚĆ 〕', '〔 🎥 STREAMERZY 〕', '〔 🤝 PARTNERSTWA 〕']);
  // The channel guide in #informacje lists them in the same order.
  const info = guild.channels.cache.get(db.channelId(guild.id, 'information')).messageList.map((m) => textOf(m.body)).join('\n');
  const at = (heading) => info.search(new RegExp(`### \\S+ ${heading}\\n`));
  const order = ['Pomoc', 'Społeczność', 'Streamerzy', 'Partnerstwa'].map(at);
  assert.ok(order.every((i) => i >= 0), JSON.stringify(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'Pomoc → Społeczność → Streamerzy → Partnerstwa');
});

test('a server built with the old order: both move under 💬 SPOŁECZNOŚĆ at the next start – once; the channels stay in them', async () => {
  const guild = await built();
  const own = await guild.channels.create({ name: 'MOJA KATEGORIA', type: ChannelType.GuildCategory });
  await arrange(guild, OLD);
  assert.deepEqual(categoryOrder(guild), [...OLD, own.name]);
  const b = db.build(guild.id);
  const inside = (key) => guild.channels.cache.filter((c) => c.parentId === b.categories[key]).map((c) => c.id);
  const before = { streamers: inside('catStreamers'), partners: inside('catPartnerships') };

  await layoutsync.syncLayout(clientOf(guild));
  assert.deepEqual(categoryOrder(guild), [...ORDER, own.name], 'streamers above partners, both under Społeczność; an own category keeps its place');
  assert.equal(db.build(guild.id).creatorsPlaced, true);
  assert.deepEqual({ streamers: inside('catStreamers'), partners: inside('catPartnerships') }, before, 'the channels moved with their categories');

  // The owner puts them somewhere else by hand – a later start leaves them there.
  await arrange(guild, OLD);
  assert.equal(await layoutsync.placeCreatorCategories(clientOf(guild)), 0);
  assert.deepEqual(categoryOrder(guild), [...OLD, own.name], 'moved only once');
});

test('a server without 🎥 STREAMERZY yet: 🤝 PARTNERSTWA goes under 💬 SPOŁECZNOŚĆ, and the first streamer\'s category lands above it', async () => {
  const guild = await built();
  const b = db.build(guild.id);
  await guild.channels.cache.get(b.channels.streamers).delete();
  await guild.channels.cache.get(b.categories.catStreamers).delete();
  const { catStreamers: _c, ...categories } = b.categories;
  const { streamers: _ch, ...channels } = b.channels;
  db.setBuild(guild.id, { ...b, categories, channels });
  const old = OLD.filter((k) => k !== 'catStreamers');
  await arrange(guild, old);
  assert.deepEqual(categoryOrder(guild), old);

  assert.equal(await layoutsync.placeCreatorCategories(clientOf(guild)), 1);
  assert.deepEqual(categoryOrder(guild), ORDER.filter((k) => k !== 'catStreamers'));

  // A streamer added later: Discord makes the category at the bottom, the bot puts it right above PARTNERSTWA.
  const created = await guild.channels.create({ name: '〔 🎥 STREAMERZY 〕', type: ChannelType.GuildCategory });
  const now = { ...db.build(guild.id).categories, catStreamers: created.id };
  db.setBuild(guild.id, { ...db.build(guild.id), categories: now });
  await require('../src/builder/update').placeCategory(guild, 'catStreamers', now);
  assert.deepEqual(categoryOrder(guild), ORDER);
});

test('no permission to move them right now: nothing is marked, the next start tries again', async () => {
  const guild = await built();
  await arrange(guild, OLD);
  const setPositions = guild.channels.setPositions;
  guild.channels.setPositions = async () => {
    throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
  };
  try {
    assert.equal(await layoutsync.placeCreatorCategories(clientOf(guild)), 0);
  } finally {
    guild.channels.setPositions = setPositions;
  }
  assert.equal(db.build(guild.id).creatorsPlaced, undefined);
  assert.deepEqual(categoryOrder(guild), OLD);
  assert.equal(await layoutsync.placeCreatorCategories(clientOf(guild)), 1);
  assert.deepEqual(categoryOrder(guild), ORDER);
});

test('🎬 MEDIA (30 December): #zostań-media and #filmy-media in a category of their own under 💬 SPOŁECZNOŚĆ – moved there once on a server built before', async () => {
  const guild = await built();
  const b = db.build(guild.id);
  const [info, videos] = ['media', 'mediaVideos'].map((key) => guild.channels.cache.get(b.channels[key]));
  assert.equal(guild.channels.cache.get(b.categories.catMedia).name, '〔 🎬 MEDIA 〕');
  assert.deepEqual([info.parentId, videos.parentId], [b.categories.catMedia, b.categories.catMedia]);

  // as it was before: both in 💬 SPOŁECZNOŚĆ, no 🎬 MEDIA
  for (const c of [info, videos]) c.parentId = b.categories.catCommunity;
  await guild.channels.cache.get(b.categories.catMedia).delete();
  const { catMedia: _c, ...categories } = b.categories;
  const { mediaPlaced: _m, ...rest } = b;
  db.setBuild(guild.id, { ...rest, categories });
  const cards = videos.messageList.length;
  await layoutsync.syncLayout(clientOf(guild));
  const now = db.build(guild.id);
  assert.deepEqual([info.parentId, videos.parentId], [now.categories.catMedia, now.categories.catMedia]);
  assert.ok(info.position < videos.position, 'zostań-media first');
  assert.equal(videos.messageList.length, cards, 'the same channel with everything in it');
  assert.deepEqual(categoryOrder(guild), ORDER);

  // moved by hand later: it stays there
  info.parentId = now.categories.catCommunity;
  assert.equal(await layoutsync.placeMediaCategory(clientOf(guild)), 0);
  assert.equal(info.parentId, now.categories.catCommunity);
});
