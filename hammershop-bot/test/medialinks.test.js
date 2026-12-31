'use strict';

// Links on #📹 filmy-media (the owner, 31 December: „żeby na kanale filmy-media ludzie z rangą Streamer / Media mogli wysyłać
// linki, bo teraz im to usuwa przez czat moda”): Discord's AutoMod rules against spam, links and invites skip that one
// channel, where only the role and the team can write; the bot's own chat filter leaves links there alone too. Scam links,
// slurs and mention spam stay blocked there, and every other channel keeps every rule. Fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits: P, AutoModerationRuleTriggerType: T } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const { addChannel } = require('../src/builder/update');
const automod = require('../src/tickets/automod');
const chatfilter = require('../src/features/chatfilter');

let guild;
const chan = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const rule = (end) => [...guild.autoModerationRules.cache.values()].find((r) => r.name.endsWith(` · ${end}`));
const exempt = (r) => [...r.exemptChannels.keys()];
const make = (name, triggerType, triggerMetadata = {}) =>
  guild.autoModerationRules.create({ name, eventType: 1, triggerType, triggerMetadata, actions: [{ type: 1, metadata: {} }] });

test.before(async () => {
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

test('only 🎬 Streamer / Media and the team can write on #filmy-media', () => {
  const creator = guild.addMember('310000000000000001', [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'media')]);
  const member = guild.addMember('310000000000000002', [db.roleId(guild.id, 'member')]);
  const may = (who, perm) => chan('mediaVideos').permissionsFor(who).has(P[perm]);
  assert.ok(may(creator, 'SendMessages') && may(creator, 'EmbedLinks'));
  assert.ok(!may(member, 'SendMessages'), 'nobody else – so nobody else gets past AutoMod there');
});

test('/zbuduj: the spam and invite rules skip #filmy-media, scam links, slurs and mention spam do not', () => {
  const id = chan('mediaVideos').id;
  for (const end of automod.TICKET_FREE) assert.ok(exempt(rule(end)).includes(id), end);
  for (const end of ['Oszukańcze linki', 'Wulgaryzmy, obelgi i treści seksualne', 'Spam wzmianek i raidy']) assert.deepEqual(exempt(rule(end)), [], end);
});

test('a server built before gets it by itself at the next start; rules made by hand too – and only there', async () => {
  const id = chan('mediaVideos').id;
  const cat = db.settings(guild.id).categoryId;
  const byHand = chan('chat').id;
  await rule('Filtr spamu').edit({ exemptChannels: [cat] });
  await rule('Zaproszenia na Discorda').edit({ exemptChannels: [cat, byHand] });
  const links = await make('Bez linków', T.Keyword, { keywordFilter: ['*https://*'] });
  const platforms = await make('Bez reklam', T.Keyword, { keywordFilter: ['*twitch.tv*', '*tiktok*'] });
  const endings = await make('Końcówki', T.Keyword, { keywordFilter: ['*.com*'] });
  const words = await make('Brzydkie słowa', T.Keyword, { keywordFilter: ['*kurwa*', '*kick go*'] });

  const res = await automod.exemptTickets(guild);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(exempt(rule('Filtr spamu')), [cat, id]);
  assert.deepEqual(exempt(rule('Zaproszenia na Discorda')), [cat, id, byHand], 'a channel exempted by hand stays');
  assert.deepEqual(exempt(links), [cat, id]);
  for (const r of [platforms, endings]) assert.deepEqual(exempt(r), [id], `${r.name} – only on filmy-media, not in tickets`);
  assert.deepEqual(exempt(words), []);
  assert.deepEqual(exempt(rule('Oszukańcze linki')), []);
  assert.deepEqual(await automod.exemptTickets(guild), { updated: [], errors: [] }, 'nothing to do the second time');
});

test('the channel made anew is exempt at once, the deleted one is forgotten', async () => {
  const old = chan('mediaVideos');
  await old.delete();
  const build = db.build(guild.id);
  const channels = { ...build.channels };
  delete channels.mediaVideos;
  db.setBuild(guild.id, { ...build, channels });
  const made = await addChannel(guild, 'mediaVideos');
  await new Promise((r) => setImmediate(r));
  await automod.settled(guild);
  assert.ok(made && made.id !== old.id);
  assert.ok(exempt(rule('Filtr spamu')).includes(made.id));
  assert.ok(!exempt(rule('Filtr spamu')).includes(old.id));
});

test('the bot\'s chat filter: every link passes on #filmy-media, an address is no swearing; words are still checked, #chat keeps its rule', () => {
  const v = (key, content) => chatfilter.verdict({ content, channel: chan(key), embeds: [] });
  for (const text of ['live! https://twitch.tv/nick', 'https://www.tiktok.com/@nick/live i https://kick.com/nick', 'mój dc: https://discord.gg/abc123', 'https://youtu.be/koeoyEWO9mF', 'https://vm.tiktok.com/TBxYP2Fag/']) {
    assert.equal(v('mediaVideos', text), null, text);
  }
  assert.equal(v('mediaVideos', 'ty nigger https://twitch.tv/nick')?.reason, 'Obelgi / mowa nienawiści');
  assert.equal(v('chat', 'https://twitch.tv/nick')?.reason, 'Link');
});
