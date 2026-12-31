'use strict';

// 🤝 Ping partnerski and „Powiadomienia” after verifying (the Hammer Launcher server): the partner ping goes to a role
// members pick themselves – right after verifying (one list with every notification role, sent by DM; on the server's
// card when DMs are closed) or with the buttons in #role.
// A server built before gets the role when the bot starts, and its #role card gets the button. The Discord server is
// the fake one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const loadCommands = require('../src/commands');
const selfroles = require('../src/features/selfroles');

const commands = loadCommands();
let n = 940000000000000000n;
const uid = () => String(++n);
const role = (guild, key) => db.roleId(guild.id, key);
const ch = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const run = async (args) => {
  const i = createInteraction(args);
  await handle(i, commands);
  return i;
};
const PINGS = ['pingAnnouncements', 'pingGiveaways', 'pingUpdates', 'pingPartners', 'pingShop', 'pingEvents']; // the order of SELF_ROLES

async function builtGuild() {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  return guild;
}

/** The first select menu in a payload, as Discord gets it. */
function selectIn(payload) {
  let found = null;
  const walk = (c) => {
    const d = c?.toJSON ? c.toJSON() : c;
    if (!d || found) return;
    if (d.type === 3) found = d;
    for (const x of d.components ?? []) walk(x);
  };
  for (const c of payload?.components ?? []) walk(c);
  return found;
}

/** Verifies a new member the way they would (button → math question → answer). → the reply with the verified card. */
async function verify(guild, visitor) {
  const channel = ch(guild, 'verify');
  const click = await run({ guild, member: visitor, kind: 'button', customId: 'verify:start', channel });
  const modalId = click.state.modals[0].custom_id;
  const [, , a, b] = modalId.split(':');
  return run({ guild, member: visitor, kind: 'modal', customId: modalId, fields: { answer: String(Number(a) + Number(b)) }, channel });
}

test('/zbuduj makes 🤝 Ping partnerski with the other notification roles, and #role has its button', async () => {
  const guild = await builtGuild();
  const id = role(guild, 'pingPartners');
  assert.ok(id, 'the role is in the build');
  const r = guild.roles.cache.get(id);
  assert.match(r.name, /Ping partnerski$/);
  assert.equal(BigInt(r.permissions?.bitfield ?? r.permissions ?? 0n), 0n, 'no permissions of its own');
  const ids = ch(guild, 'roles').messageList.flatMap((m) => customIds(m.body));
  for (const key of PINGS) assert.ok(ids.includes(`sr:${key}`), `#role button for ${key}`);
  assert.match(ch(guild, 'roles').messageList.map((m) => textOf(m.body)).join('\n'), /Ping partnerski\*\* – nowy partner albo streamer i bump jego posta · w jego poście/);
});

/** An interaction from a DM: no guild, no member – like Discord sends it. */
async function runDm(guild, member, args) {
  const i = createInteraction({ guild, member, ...args });
  Object.assign(i, { guild: null, guildId: null, member: null, channel: null, channelId: null, inGuild: () => false });
  await handle(i, commands);
  return i;
}

/** The DMs the bot sent to this member. */
const dmsTo = (guild, member) => guild.dms.filter((d) => d.to === member.id);

test('after verifying: the list of notification roles comes by DM; the card on the server says so', async () => {
  const guild = await builtGuild();
  const visitor = guild.addMember(uid(), []);
  const done = await verify(guild, visitor);
  const card = lastResponse(done);
  assert.match(textOf(card), /Konto zweryfikowane!/);
  assert.match(textOf(card), /Wysłałem Ci listę na \*\*priv\*\*/);
  assert.equal(selectIn(card), null, 'no list on the server – it is in the DM');

  const dms = dmsTo(guild, visitor);
  assert.equal(dms.length, 1, 'one DM');
  const dm = dms[0].payload;
  assert.match(textOf(dm), /Powiadomienia z /);
  assert.match(textOf(dm), new RegExp(`weryfikację na \\*\\*${guild.name}\\*\\*`));
  for (const label of ['Ogłoszenia', 'Ping giveaway', 'Aktualizacje', 'Ping partnerski', 'Ping sklep', 'Ping wydarzenia']) assert.match(textOf(dm), new RegExp(`\\*\\*${label}\\*\\*`));
  const select = selectIn(dm);
  assert.ok(select, 'the DM has the list');
  assert.equal(select.custom_id, `pings:pick:${guild.id}`, 'the id carries the server – a DM has none');
  assert.equal(select.min_values, 0, 'none is fine too');
  assert.equal(select.max_values, PINGS.length);
  assert.deepEqual(select.options.map((o) => o.value), PINGS);
  assert.ok(select.options.every((o) => !o.default), 'nothing ticked for a newcomer – nobody gets pinged unasked');
  assert.ok(customIds(dm).length >= 1);
});

test('picking in the DM sets exactly those roles on the server, and the DM card shows the answer and the ticks', async () => {
  const guild = await builtGuild();
  const visitor = guild.addMember(uid(), []);
  await verify(guild, visitor);
  const customId = selectIn(dmsTo(guild, visitor)[0].payload).custom_id;
  const pick = (values) => runDm(guild, visitor, { kind: 'select', customId, values });
  const has = () => PINGS.filter((key) => visitor.roles.cache.has(role(guild, key)));

  let res = await pick(['pingAnnouncements', 'pingPartners']);
  assert.equal(res.state.deferredAs, 'update', 'the DM card itself is updated');
  assert.deepEqual(has(), ['pingAnnouncements', 'pingPartners']);
  let card = lastResponse(res);
  assert.match(textOf(card), /Zapisane! Pingi dostaniesz o: \*\*Ogłoszenia\*\*, \*\*Ping partnerski\*\*/);
  assert.deepEqual(selectIn(card).options.filter((o) => o.default).map((o) => o.value), ['pingAnnouncements', 'pingPartners'], 'what was picked stays ticked');

  res = await pick(['pingUpdates']);
  assert.deepEqual(has(), ['pingUpdates'], 'unticked ones are taken away');
  assert.ok(visitor.roles.cache.has(role(guild, 'member')), 'other roles are never touched');

  res = await pick([]);
  assert.deepEqual(has(), []);
  card = lastResponse(res);
  assert.match(textOf(card), /Bez pingów/);
  assert.ok(selectIn(card).options.every((o) => !o.default));
});

test('the DM list does nothing for someone who is not verified, has left, or for a server the bot left', async () => {
  const guild = await builtGuild();
  const stranger = guild.addMember(uid(), []);
  const customId = `pings:pick:${guild.id}`;
  let res = await runDm(guild, stranger, { kind: 'select', customId, values: ['pingAnnouncements'] });
  assert.ok(!stranger.roles.cache.has(role(guild, 'pingAnnouncements')));
  assert.match(textOf(lastResponse(res)), /Najpierw zweryfikuj się/);

  const gone = guild.addMember(uid(), [role(guild, 'member')]);
  guild.members.cache.delete(gone.id);
  guild.unknownMembers = new Set([gone.id]);
  res = await runDm(guild, gone, { kind: 'select', customId, values: ['pingAnnouncements'] });
  assert.match(textOf(lastResponse(res)), /Nie ma Cię już na serwerze/);

  const member = guild.addMember(uid(), [role(guild, 'member')]);
  res = await runDm(guild, member, { kind: 'select', customId: 'pings:pick:123', values: ['pingAnnouncements'] });
  assert.match(textOf(lastResponse(res)), /Nie ma mnie już na tym serwerze/);
  assert.ok(!member.roles.cache.has(role(guild, 'pingAnnouncements')));
});

test('closed DMs: the list stays in the verified card on the server, and picking there works', async () => {
  const guild = await builtGuild();
  const visitor = guild.addMember(uid(), []);
  guild.closedDms.add(visitor.id);
  const done = await verify(guild, visitor);
  assert.ok(visitor.roles.cache.has(role(guild, 'member')), 'verified anyway');
  const card = lastResponse(done);
  assert.match(textOf(card), /Nie mogę napisać do Ciebie na priv/);
  const select = selectIn(card);
  assert.ok(select, 'the verified card has the list');
  assert.equal(select.custom_id, 'sr:pick');
  assert.deepEqual(select.options.map((o) => o.value), PINGS);
  assert.ok(select.options.every((o) => !o.default));
  const ids = customIds(card);
  assert.ok(ids.indexOf('sr:pick') === ids.length - 1, 'the list comes last, under the „zacznij tutaj” buttons');

  const pick = (values) => run({ guild, member: visitor, kind: 'select', customId: 'sr:pick', values });
  const has = () => PINGS.filter((key) => visitor.roles.cache.has(role(guild, key)));
  let res = await pick(['pingAnnouncements', 'pingPartners']);
  assert.deepEqual(has(), ['pingAnnouncements', 'pingPartners']);
  assert.match(textOf(lastResponse(res)), /Zapisane! Pingi dostaniesz o: \*\*Ogłoszenia\*\*, \*\*Ping partnerski\*\*/);
  assert.match(textOf(lastResponse(res)), new RegExp(`na <#${db.channelId(guild.id, 'roles')}>`));
  res = await pick([]);
  assert.deepEqual(has(), []);
  assert.match(textOf(lastResponse(res)), /Bez pingów/);

  // The list shown again ticks what the member already has.
  await pick(['pingGiveaways']);
  const again = selfroles.pickerRow(guild, visitor).toJSON().components[0];
  assert.deepEqual(again.options.filter((o) => o.default).map((o) => o.value), ['pingGiveaways']);
});

test('a server built before: the role is made when the bot starts, #role gets its button in place – once', async () => {
  const guild = await builtGuild();
  const old = role(guild, 'pingPartners');
  // as it was before: no such role, a #role card without the button
  guild.roles.cache.delete(old);
  const build = db.build(guild.id);
  const roles = { ...build.roles };
  delete roles.pingPartners;
  db.setBuild(guild.id, { ...build, roles });
  const card = ch(guild, 'roles').messageList.find((m) => customIds(m.body).includes('sr:pingAnnouncements'));
  await card.edit(selfroles.rolesPanels(guild)[1]);
  assert.ok(!customIds(card.body).includes('sr:pingPartners'));
  const before = ch(guild, 'roles').messageList.length;

  const made = await selfroles.ensurePartnerPing(guild);
  assert.ok(made);
  assert.match(made.name, /Ping partnerski$/);
  assert.equal(role(guild, 'pingPartners'), made.id);
  assert.ok(customIds(card.body).includes('sr:pingPartners'), 'the same message got the button');
  assert.equal(ch(guild, 'roles').messageList.length, before, 'edited in place – nothing new posted');

  const count = guild.roles.cache.size;
  assert.equal((await selfroles.ensurePartnerPing(guild)).id, made.id);
  assert.equal(guild.roles.cache.size, count, 'no second role');

  // the button works like the others
  const m = guild.addMember(uid(), [role(guild, 'member')]);
  await run({ guild, member: m, kind: 'button', customId: 'sr:pingPartners' });
  assert.ok(m.roles.cache.has(made.id));
});

test('a server not built yet: nothing is made – /zbuduj makes it with the rest', async () => {
  const guild = new FakeGuild();
  const count = guild.roles.cache.size;
  assert.equal(await selfroles.ensurePartnerPing(guild), null);
  assert.equal(guild.roles.cache.size, count);
  assert.equal(selfroles.pickerRow(guild), null, 'no notification roles – no list');
});
