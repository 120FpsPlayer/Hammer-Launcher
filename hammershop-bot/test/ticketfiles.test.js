'use strict';

// Screenshots and links in tickets – and only there: the ticket's people may attach files and post links, the chat
// filter leaves links in a ticket alone, and the bot's AutoMod rules for spam and invites skip the ticket categories.
// Everywhere else the old rules stay. The Discord server is the fake one.
const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits: P, AutoModerationRuleTriggerType: T } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { buildServer, automodRules } = require('../src/builder/executor');
const t = require('../src/tickets/tickets');
const ticketAutomod = require('../src/tickets/automod');
const chatfilter = require('../src/features/chatfilter');
const config = require('../src/lib/config');

let n = 930000000000000000n;
const uid = () => String(++n);
const role = (guild, key) => db.roleId(guild.id, key);

async function builtGuild() {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  return guild;
}
const ruleNamed = (guild, end) => [...guild.autoModerationRules.cache.values()].find((r) => r.name.endsWith(` · ${end}`));
const exempt = (rule) => [...rule.exemptChannels.keys()];

test('in a ticket the author and the people added may send screenshots and links; in the public chat members still cannot send files', async () => {
  const guild = await builtGuild();
  const author = guild.addMember(uid(), [role(guild, 'member')]);
  const helper = guild.addMember(uid(), [role(guild, 'member')]);
  const staff = guild.addMember(uid(), [role(guild, 'member'), role(guild, 'support')]);
  const ticket = await t.openTicket(author, config.getType('support'), [{ label: 'Temat', value: 'x' }]);
  await t.addUsers(ticket, [helper.user], staff);
  for (const who of [author, helper, staff]) {
    for (const perm of ['SendMessages', 'AttachFiles', 'EmbedLinks']) assert.ok(ticket.permissionsFor(who).has(P[perm]), `${perm} in the ticket`);
  }
  // the same after closing and opening again
  await t.closeTicket(ticket, staff);
  await t.reopenTicket(ticket, staff);
  assert.ok(ticket.permissionsFor(author).has(P.AttachFiles) && ticket.permissionsFor(author).has(P.EmbedLinks), 'files and links after reopening');

  const chat = guild.channels.cache.get(db.channelId(guild.id, 'chat'));
  assert.ok(chat, 'the server has #chat');
  assert.ok(!chat.permissionsFor(author).has(P.AttachFiles), 'no files in #chat');
});

test('the chat filter: a link to another site is fine in a ticket, still blocked in #chat; slurs stay blocked in a ticket', async () => {
  const guild = await builtGuild();
  const author = guild.addMember(uid(), [role(guild, 'member')]);
  const ticket = await t.openTicket(author, config.getType('support'), []);
  const chat = guild.channels.cache.get(db.channelId(guild.id, 'chat'));
  const msg = (channel, content) => ({ content, channel, embeds: [] });
  const link = 'zobacz https://imgur.com/a/abc123 i https://pastebin.com/xyz';
  assert.equal(chatfilter.inTicket(ticket), true);
  assert.equal(chatfilter.inTicket(chat), false);
  assert.equal(chatfilter.verdict(msg(ticket, link)), null, 'links in a ticket');
  assert.equal(chatfilter.verdict(msg(chat, link))?.reason, 'Link', 'links in #chat');
  assert.equal(chatfilter.verdict(msg(ticket, 'ty nigger'))?.reason, 'Obelgi / mowa nienawiści');
});

test('/zbuduj: the spam and invite rules skip the ticket category; scam links, swearing and mention spam do not', async () => {
  const guild = await builtGuild();
  const cat = db.settings(guild.id).categoryId;
  assert.ok(cat);
  for (const end of ticketAutomod.TICKET_FREE) assert.deepEqual(exempt(ruleNamed(guild, end)), [cat], end);
  for (const end of ['Oszukańcze linki', 'Wulgaryzmy, obelgi i treści seksualne', 'Spam wzmianek i raidy']) {
    const rule = ruleNamed(guild, end);
    assert.ok(rule, end);
    assert.deepEqual(exempt(rule), [], `${end} – also in tickets`);
  }
  // without ticket categories nothing is exempt
  for (const rule of automodRules(null, [])) assert.equal(rule.exemptChannels, undefined, rule.name);
  assert.deepEqual(
    automodRules(null, [], ['1']).filter((r) => r.exemptChannels).map((r) => r.triggerType).sort(),
    [T.Keyword, T.Spam].sort(),
  );
});

test('rules made before: on start the ticket categories are added once, channels exempted by hand are kept, an overflow category is added when it is made', async () => {
  const guild = await builtGuild();
  const settings = db.settings(guild.id);
  // the server's rules as they were made before – no exempt channels
  const invites = ruleNamed(guild, 'Zaproszenia na Discorda');
  const spam = ruleNamed(guild, 'Filtr spamu');
  const scam = ruleNamed(guild, 'Oszukańcze linki');
  const media = await guild.channels.create({ name: 'media' });
  await invites.edit({ exemptChannels: [media.id] }); // someone exempted a channel by hand
  await spam.edit({ exemptChannels: [] });
  const editsBefore = scam.edits;

  const res = await ticketAutomod.exemptTickets(guild);
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.updated.sort(), [invites.name, spam.name].sort());
  assert.deepEqual(exempt(invites).sort(), [settings.categoryId, media.id].sort());
  assert.deepEqual(exempt(spam), [settings.categoryId]);
  assert.equal(scam.edits, editsBefore, 'the scam-link rule is not touched');

  // nothing to do the second time
  const edits = [invites.edits, spam.edits];
  assert.deepEqual(await ticketAutomod.exemptTickets(guild), { updated: [], errors: [] });
  assert.deepEqual([invites.edits, spam.edits], edits);

  // 50 open tickets fill the category – the overflow category is exempt as soon as it is made
  for (let i = 0; i < 51; i += 1) await t.openTicket(guild.addMember(uid(), [role(guild, 'member')]), config.getType('support'), []);
  await ticketAutomod.settled(guild);
  const overflow = db.settings(guild.id).overflowCategoryIds?.[0];
  assert.ok(overflow, 'an overflow category was made');
  assert.ok(exempt(invites).includes(overflow) && exempt(spam).includes(overflow));
  assert.ok(!exempt(scam).includes(overflow));
  // the categories and the hand-picked channel first, then the newest tickets – never more than Discord's 50
  assert.equal(exempt(invites).length, ticketAutomod.MAX_EXEMPT);
  assert.deepEqual(exempt(invites).slice(0, 3), [settings.categoryId, overflow, media.id]);
});

test('every open ticket is exempt by its own channel too: in when opened or reopened, out when closed or deleted', async () => {
  const guild = await builtGuild();
  const cat = db.settings(guild.id).categoryId;
  const invites = ruleNamed(guild, 'Zaproszenia na Discorda');
  const spam = ruleNamed(guild, 'Filtr spamu');
  const scam = ruleNamed(guild, 'Oszukańcze linki');
  const swear = ruleNamed(guild, 'Wulgaryzmy, obelgi i treści seksualne');
  const staff = guild.addMember(uid(), [role(guild, 'member'), role(guild, 'support')]);
  const free = (id) => [invites, spam].every((r) => exempt(r).includes(id));

  // two partners open their tickets at the same moment – neither run writes over the other
  const [a, b] = await Promise.all(
    [0, 1].map(() => t.openTicket(guild.addMember(uid(), [role(guild, 'member')]), config.getType('support'), [])),
  );
  await ticketAutomod.settled(guild);
  assert.ok(free(a.id) && free(b.id), 'both new tickets are exempt');
  assert.ok(free(cat), 'the category stays');
  assert.deepEqual(exempt(scam), [], 'scam links stay blocked in tickets');
  assert.deepEqual(exempt(swear), [], 'slurs stay blocked in tickets');

  await t.closeTicket(a, staff);
  await ticketAutomod.settled(guild);
  assert.ok(!exempt(invites).includes(a.id) && !exempt(spam).includes(a.id), 'a closed ticket is taken off');
  assert.ok(free(b.id), 'the other ticket stays');

  await t.reopenTicket(a, staff);
  await ticketAutomod.settled(guild);
  assert.ok(free(a.id), 'reopened – exempt again');

  await t.deleteTicket(b, staff);
  await ticketAutomod.settled(guild);
  assert.ok(!exempt(invites).includes(b.id) && !exempt(spam).includes(b.id), 'a deleted ticket is taken off');

  // nothing changed → no edit
  const edits = [invites.edits, spam.edits];
  assert.deepEqual(await ticketAutomod.exemptTickets(guild), { updated: [], errors: [] });
  assert.deepEqual([invites.edits, spam.edits], edits);
});

test('rules made by hand: a spam rule and a keyword rule against links or invites leave tickets alone, other hand-made rules stay as they are', async () => {
  const guild = await builtGuild();
  const cat = db.settings(guild.id).categoryId;
  // the server had its own spam rule, so /zbuduj could not make the bot's (Discord allows one)
  await ruleNamed(guild, 'Filtr spamu').delete();
  const make = (name, triggerType, triggerMetadata = {}) =>
    guild.autoModerationRules.create({ name, eventType: 1, triggerType, triggerMetadata, actions: [{ type: 1, metadata: {} }] });
  const spam = await make('Block Suspected Spam Content', T.Spam);
  const links = await make('Bez linków', T.Keyword, { keywordFilter: ['*https://*', '*www.*'] });
  const invites = await make('Reklamy', T.Keyword, { regexPatterns: ['discord\\.gg/\\w+'] });
  const words = await make('Brzydkie słowa', T.Keyword, { keywordFilter: ['*kurwa*', '*free nitro*'] });
  const mentions = ruleNamed(guild, 'Spam wzmianek i raidy');
  const author = guild.addMember(uid(), [role(guild, 'member')]);
  const ticket = await t.openTicket(author, config.getType('support'), []);
  await ticketAutomod.settled(guild);
  for (const rule of [spam, links, invites]) assert.deepEqual(exempt(rule).sort(), [cat, ticket.id].sort(), rule.name);
  for (const rule of [words, mentions]) assert.deepEqual(exempt(rule), [], `${rule.name} – not touched`);
  assert.equal(words.edits, 0);
});

test('which hand-made words count as links or invites', () => {
  const { LINKISH } = ticketAutomod;
  for (const k of ['*https://*', 'http', '*www.*', '*discord.gg*', 'discord.com/invite', '*.gg/*', 'dsc.gg', '(?i)(discord\\.(gg|io|me|li)|discord(app)?\\.com/invite|dsc\\.gg)/[a-z0-9-]+']) {
    assert.ok(LINKISH.test(k), k);
  }
  for (const k of ['*free nitro*', '*discordgift*', '*discord-nitro*', '*kurwa*', '*steamcommunlty*', 'gg', 'wwwa']) assert.ok(!LINKISH.test(k), k);
});

test('a server without tickets or AutoMod rules: nothing happens, no error', async () => {
  const guild = new FakeGuild();
  assert.deepEqual(await ticketAutomod.exemptTickets(guild), { updated: [], errors: [] });
  assert.equal(ticketAutomod.ticketFree('Hammer Launcher · Filtr spamu'), true);
  assert.equal(ticketAutomod.ticketFree('Hammer Launcher · Oszukańcze linki'), false);
  assert.equal(ticketAutomod.ticketFree('Moja reguła'), false);
});
