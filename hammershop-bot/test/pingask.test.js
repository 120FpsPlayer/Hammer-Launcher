'use strict';

// „Ping giveaway” (the owner, 19 December: „wyślij każdemu z Discorda na pv embed z wybraniem roli ping giveaway … Czy
// chcesz dostawać powiadomienia o giveawayach?”): the role's new name (and the old one renamed once at start), one
// notification role as a yes / no question by DM (src/features/pingsdm.js ask mode → selfroles.js askPanel), the „Tak,
// chcę” / „Nie, dzięki” buttons in the DM, and Hammer AI's powiadomienia_na_priv with `pytanie`. The Discord server is
// the fake one.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const loadCommands = require('../src/commands');
const pingsdm = require('../src/features/pingsdm');
const selfroles = require('../src/features/selfroles');
const website = require('../src/features/website');
const panelActions = require('../src/web/agentactions');

pingsdm.setGap(0); // no 3-second gaps in tests

const commands = loadCommands();
let n = 960000000000000000n;
const uid = () => String(++n);
const role = (guild, key) => db.roleId(guild.id, key);
const ch = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const dmsTo = (guild, member) => guild.dms.filter((d) => d.to === member.id);
const logText = (guild) => (ch(guild, 'serverLogs')?.messageList ?? []).map((m) => textOf(m.body)).join('\n');
const QUESTION = 'Czy chcesz dostawać powiadomienia o giveawayach?';

/** A built server: verified members (one already with 🎉 Ping giveaway, some with closed DMs), one unverified, a bot. */
async function server({ verified = 3, closed = 1, withRole = 1 } = {}) {
  const guild = new FakeGuild({ humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  const member = role(guild, 'member');
  for (const m of guild.members.cache.values()) m.roles.cache.delete(member);
  const people = { open: [], closed: [], has: [] };
  for (let i = 0; i < verified; i++) people.open.push(guild.addMember(uid(), [member]));
  for (let i = 0; i < closed; i++) {
    const m = guild.addMember(uid(), [member]);
    guild.closedDms.add(m.id);
    people.closed.push(m);
  }
  for (let i = 0; i < withRole; i++) people.has.push(guild.addMember(uid(), [member, role(guild, 'pingGiveaways')]));
  people.unverified = guild.addMember(uid(), []);
  people.bot = guild.addMember(uid(), [member], { bot: true });
  return { guild, people };
}

/** A click on a button of a DM card (a DM has no server: guild, member and channel are empty). */
async function clickInDm(guild, member, customId) {
  const i = createInteraction({ guild, member, kind: 'button', customId });
  Object.assign(i, { guild: null, guildId: null, member: null, channel: null, channelId: null, inGuild: () => false });
  await handle(i, commands);
  return i;
}

test('the role is „🎉 Ping giveaway”; a server built with „🎉 Giveawaye” gets the new name once – a name given by hand stays', async () => {
  const { guild } = await server({ verified: 0, closed: 0, withRole: 0 });
  const ping = guild.roles.cache.get(role(guild, 'pingGiveaways'));
  assert.equal(ping.name, '🎉 Ping giveaway');
  assert.ok(selfroles.SELF_ROLES.some((s) => s.key === 'pingGiveaways' && s.label === 'Ping giveaway'));

  for (const old of ['🎉 Giveawaye', 'Giveawaye']) {
    ping.name = old;
    assert.deepEqual(await selfroles.renameOldPings(guild), ['pingGiveaways'], old);
    assert.equal(ping.name, '🎉 Ping giveaway');
  }
  assert.deepEqual(await selfroles.renameOldPings(guild), [], 'nothing to do the second time');
  ping.name = '🎁 Konkursy';
  assert.deepEqual(await selfroles.renameOldPings(guild), []);
  assert.equal(ping.name, '🎁 Konkursy', 'renamed by hand – left alone');

  // the #role card names it too
  const card = selfroles.rolesPanels(guild).map(textOf).join('\n');
  assert.match(card, /\*\*Ping giveaway\*\* – każdy nowy giveaway/);
});

test('a notification role by a word: „giveaway”, „ping giveaway”, „konkursy”, the key; the others too', async () => {
  const { guild } = await server({ verified: 0, closed: 0, withRole: 0 });
  for (const word of ['giveaway', 'Ping giveaway', 'ping GIVEAWAY', 'giveawaye', 'konkursy', 'pingGiveaways']) assert.equal(pingsdm.findPing(guild, word)?.key, 'pingGiveaways', word);
  assert.equal(pingsdm.findPing(guild, 'sklep')?.key, 'pingShop');
  assert.equal(pingsdm.findPing(guild, 'oferty dnia')?.key, 'pingShop');
  assert.equal(pingsdm.findPing(guild, 'partnerzy')?.key, 'pingPartners');
  assert.equal(pingsdm.findPing(guild, 'ogłoszenia')?.key, 'pingAnnouncements');
  assert.equal(pingsdm.findPing(guild, 'aktualizacje')?.key, 'pingUpdates');
  assert.equal(pingsdm.findPing(guild, 'smoki'), null);
  assert.equal(pingsdm.findPing(guild, ''), null);
});

test('the question goes by DM to every verified member without the role – once; the list is a separate thing', async () => {
  const { guild, people } = await server();
  const preview = await pingsdm.preview(guild, '', { ask: 'giveaway' });
  assert.equal(preview.members, 5, 'three open, one with closed DMs, one with the role');
  assert.equal(preview.has, 1);
  assert.equal(preview.toSend, 4);
  assert.deepEqual(preview.ask, { key: 'pingGiveaways', label: 'Ping giveaway', question: QUESTION });
  assert.equal((await pingsdm.preview(guild, '', { ask: 'smoki' })).askUnknown, true);
  await assert.rejects(() => pingsdm.start(guild, { role: '', ask: 'smoki' }), /Nie ma roli z powiadomieniami „smoki”\. Są: Ogłoszenia, Ping giveaway/);

  const job = await pingsdm.start(guild, { role: 'CZŁONEK', ask: 'giveaway', by: guild.ownerId });
  assert.equal(job.total, 4);
  assert.equal(job.ask, 'pingGiveaways');
  await pingsdm.idle(guild.id);
  const done = pingsdm.status(guild);
  assert.equal(done.state, 'done');
  assert.equal(done.sent, 3);
  assert.equal(done.closed, 1);
  assert.equal(dmsTo(guild, people.has[0]).length, 0, 'has the role already – not asked');
  assert.equal(dmsTo(guild, people.unverified).length, 0);
  assert.equal(dmsTo(guild, people.bot).length, 0);

  const dm = dmsTo(guild, people.open[0])[0].payload;
  const text = textOf(dm);
  assert.match(text, /^# .* Ping giveaway$/m, 'the role\'s name is the title');
  assert.match(text, new RegExp(`\\*\\*${QUESTION.replace('?', '\\?')}\\*\\*`));
  assert.match(text, /młotki, Hammer\+ i rzeczy ze Sklepu/);
  assert.match(text, new RegExp(`Z serwera \\*\\*${guild.name}\\*\\*`));
  assert.doesNotMatch(text, /<@&/, 'no role mentions in a DM');
  assert.deepEqual(customIds(dm), [`pings:yes:${guild.id}:pingGiveaways`, `pings:no:${guild.id}:pingGiveaways`]);
  assert.match(text, /Tak, chcę[\s\S]*Nie, dzięki/);

  assert.match(logText(guild), /Rusza wysyłka pytania o rolę „Ping giveaway” na priv do \*\*4\*\* osób .*1 ma już rolę „Ping giveaway” – ich nie pytam/);
  assert.match(logText(guild), /Gotowe – pytanie o rolę „Ping giveaway” poszło na priv .*wysłano \*\*3\*\*, zamknięte DM: \*\*1\*\*/);

  // nobody is asked twice …
  assert.equal((await pingsdm.preview(guild, '', { ask: 'giveaway' })).toSend, 0);
  await pingsdm.start(guild, { role: '', ask: 'ping giveaway' });
  await pingsdm.idle(guild.id);
  assert.equal(pingsdm.status(guild).total, 0);
  for (const m of people.open) assert.equal(dmsTo(guild, m).length, 1);
  // … the list „Powiadomienia” still goes to everybody (its own record) …
  assert.equal((await pingsdm.preview(guild, '')).toSend, 5);
  // … and „again” asks once more – still not who has the role.
  await pingsdm.start(guild, { role: '', ask: 'giveaway', again: true, text: 'Wielki giveaway w sobotę – chcesz ping?' });
  await pingsdm.idle(guild.id);
  assert.equal(pingsdm.status(guild).total, 4);
  const again = dmsTo(guild, people.open[1]);
  assert.equal(again.length, 2);
  assert.match(textOf(again[1].payload), /\*\*Wielki giveaway w sobotę – chcesz ping\?\*\*/, 'the owner\'s own question');
  assert.doesNotMatch(textOf(again[1].payload), new RegExp(QUESTION.replace('?', '\\?')));
  assert.equal(dmsTo(guild, people.has[0]).length, 0);
});

test('„Tak, chcę” in the DM gives the role, „Jednak nie chcę” takes it away; nobody unverified; the owner\'s question stays', async () => {
  const { guild, people } = await server({ verified: 1, closed: 0, withRole: 0 });
  const [m] = people.open;
  const ping = role(guild, 'pingGiveaways');
  await pingsdm.start(guild, { role: '', ask: 'giveaway', text: 'Chcesz ping o giveawayach?' });
  await pingsdm.idle(guild.id);
  const [yes, no] = customIds(dmsTo(guild, m)[0].payload);

  const i = await clickInDm(guild, m, yes);
  assert.equal(i.state.deferredAs, 'update', 'the DM card itself changes');
  assert.ok(m.roles.cache.has(ping), 'the role is given');
  let card = lastResponse(i);
  assert.match(textOf(card), /Gotowe! Masz rolę \*\*Ping giveaway\*\* – będziesz dostawać pingi: \*\*każdy nowy giveaway\*\*/);
  assert.match(textOf(card), /\*\*Chcesz ping o giveawayach\?\*\*/, 'the question stays as the owner wrote it');
  assert.deepEqual(customIds(card), [no], 'one button to change the answer');
  assert.match(textOf(card), /Jednak nie chcę/);
  assert.ok(pingsdm.record(guild.id).asked.pingGiveaways[m.id], 'answered = asked');

  const j = await clickInDm(guild, m, no);
  assert.ok(!m.roles.cache.has(ping), 'the role is taken away');
  card = lastResponse(j);
  assert.match(textOf(card), /Okej, bez pingów \*\*Ping giveaway\*\*/);
  assert.deepEqual(customIds(card), [yes]);
  assert.match(textOf(card), /Jednak chcę/);
  assert.deepEqual([...m.roles.cache.keys()], [role(guild, 'member')], 'nothing else touched');

  // a second „Nie” changes nothing; a click from someone not verified any more is refused
  await clickInDm(guild, m, no);
  assert.ok(!m.roles.cache.has(ping));
  m.roles.cache.delete(role(guild, 'member'));
  const refused = await clickInDm(guild, m, yes);
  assert.match(textOf(lastResponse(refused)), /Najpierw zweryfikuj się/);
  assert.ok(!m.roles.cache.has(ping));
  // a member who left the server
  const gone = guild.addMember(uid(), [role(guild, 'member')]);
  guild.removeMember(gone.id);
  assert.match(textOf(lastResponse(await clickInDm(guild, gone, yes))), /Nie ma Cię już na serwerze/);
});

test('Hammer AI: „wyślij każdemu na pv pytanie o ping giveaway” → a card with the question; stan_panelu tells it', async () => {
  const { guild } = await server({ verified: 2, closed: 1, withRole: 1 });
  website._setClient(guild.client);
  const ctx = { actions: [], currency: () => 'pln', pings: website.panelPings };
  const say = await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: 'ping giveaway', ponownie: false, tekst: '' }, ctx);
  assert.match(say, /Karta „Pytanie o rolę „Ping giveaway” na priv – rola ✅ Członek”/);
  assert.match(say, /Pójdzie do 3 osób \(1 ma już rolę „Ping giveaway” – ich nie pytam; 0 już dostało to pytanie – pominięci\)/);
  assert.match(say, /Czy chcesz dostawać powiadomienia o giveawayach\?/);
  const card = ctx.actions[0];
  assert.equal(card.type, 'pingsdm');
  assert.equal(card.fields.ask, 'pingGiveaways');
  assert.equal(card.fields.askLabel, 'Ping giveaway');
  assert.equal(card.fields.question, QUESTION);
  assert.equal(card.fields.has, 1);
  assert.equal(card.fields.toSend, 3);

  const own = { ...ctx, actions: [] };
  await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: 'giveaway', ponownie: false, tekst: 'Hej! Chcesz pingi o giveawayach?' }, own);
  assert.equal(own.actions[0].fields.question, 'Hej! Chcesz pingi o giveawayach?');

  const unknown = await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: 'smoki', ponownie: false, tekst: '' }, { ...ctx, actions: [] });
  assert.match(unknown, /Nie ma roli z pingami „smoki”\. Są: Ogłoszenia, Ping giveaway, Aktualizacje, Ping partnerski, Ping sklep/);
  // "" = the whole list, as before
  const list = { ...ctx, actions: [] };
  assert.match(await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: '', ponownie: false, tekst: '' }, list), /Lista „Powiadomienia” na priv/);
  assert.equal(list.actions[0].fields.ask, undefined);

  await pingsdm.start(guild, { role: '', ask: 'giveaway' });
  await pingsdm.idle(guild.id);
  const state = JSON.parse(await panelActions.prepare('stan_panelu', {}, ctx));
  assert.equal(state.powiadomienia_na_priv.co, 'pytanie o rolę „Ping giveaway”');
  assert.equal(state.powiadomienia_na_priv.maja_juz_te_role, 1);
  assert.equal(state.powiadomienia_na_priv.wyslano, 2);
  assert.match(await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: 'giveaway', ponownie: false, tekst: '' }, { ...ctx, actions: [] }), /już dostali pytanie o rolę „Ping giveaway”/);

  // everybody has the role → nobody to ask
  for (const m of guild.members.cache.values()) if (m.roles.cache.has(role(guild, 'member'))) await m.roles.add(role(guild, 'pingGiveaways'));
  assert.match(await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', pytanie: 'giveaway', ponownie: true, tekst: '' }, { ...ctx, actions: [] }), /mają już rolę „Ping giveaway” – nie ma kogo pytać/);
});
