'use strict';

// The Discord side of the pre-launch review: what would have gone wrong on the server on day one.
require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const db = require('../src/lib/db');
const config = require('../src/lib/config');
const hooks = require('../src/lib/hooks');
const website = require('../src/features/website');
const format = require('../src/features/ai/format');
const { asksForHuman } = require('../src/features/ai/human');

/** A Discord ID of an account made `ageMs` ago. */
const snowflake = (ageMs) => ((BigInt(Date.now() - ageMs) - 1420070400000n) << 22n).toString();
const DAY = 86_400_000;

test("the assistant's answer made of thousands of dashes is tidied in milliseconds – the bot does not freeze", () => {
  for (const line of ['-'.repeat(40), '—'.repeat(3000), `${'- '.repeat(1500)}x`, `${'🙂'.repeat(60)} pozdrawiam ${'-'.repeat(60)}`]) {
    const started = process.hrtime.bigint();
    format.tidy(`Oto odpowiedź.\n${line}`);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 200, `${line.length} znaków: ${ms.toFixed(0)} ms`);
  }
  // …and a real sign-off still goes.
  assert.equal(format.tidy('Kliknij Pobierz na stronie.\n\nPozdrawiam,\nAsystent Hammer'), 'Kliknij Pobierz na stronie.');
  assert.equal(format.tidy('Gotowe.\n— Asystent AI Hammera'), 'Gotowe.');
  assert.equal(format.tidy('Gotowe.\n🤖 Pozdrawiam!'), 'Gotowe.');
});

test('a question about mods is not a call for a moderator; a real call for the team still is', () => {
  for (const text of ['brak modów w launcherze', 'nie mam modów po instalacji', 'potrzebuję moda na fps', 'gdzie jest support modów', 'chcę modów do 1.21', 'daj mi mody']) {
    assert.equal(Boolean(asksForHuman(text)), false, text);
  }
  for (const text of ['chcę rozmawiać z człowiekiem', 'zawołaj moderatora', 'potrzebuję admina', 'daj mi kogoś z obsługi', 'poproszę support']) {
    assert.equal(Boolean(asksForHuman(text)), true, text);
  }
});

test('the account-age rule of #weryfikacja holds for the sign-in on the website too', async () => {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  website._setClient(guild.client);
  const memberRole = db.roleId(guild.id, 'member');
  const before = config.verification.minAccountAgeDays;
  const verified = [];
  const onVerified = (member) => verified.push(member.id);
  hooks.on('verified', onVerified);
  config.verification.minAccountAgeDays = 3;
  try {
    assert.equal(website.tooYoung(snowflake(2 * 3_600_000)), true, 'two hours old');
    assert.equal(website.tooYoung(snowflake(4 * DAY)), false, 'four days old');
    assert.equal(website.tooYoung('not-an-id'), false, 'an odd ID never blocks a sign-in');

    // A brand-new account signs in on the website: onto the server, without the Member role.
    const fresh = { id: snowflake(3_600_000), username: 'swiezy' };
    guild.unknownMembers = new Set([fresh.id]);
    assert.deepEqual(await website.onLogin(fresh, 'tok'), { added: true, member: true });
    assert.deepEqual(guild.oauthJoins.at(-1), { id: fresh.id, accessToken: 'tok', roles: [] }, 'added without roles');
    assert.equal(guild.members.cache.get(fresh.id).roles.cache.has(memberRole), false);
    assert.deepEqual(verified, []);

    // …one already on the server (unverified) does not get the role by signing in either.
    const waiting = guild.addMember(snowflake(2 * 3_600_000), []);
    await website.onLogin({ id: waiting.id, username: 'czeka' }, 'tok');
    assert.equal(waiting.roles.cache.has(memberRole), false);
    assert.deepEqual(verified, []);

    // An account old enough: as before, with the role.
    const old = { id: snowflake(30 * DAY), username: 'stary' };
    guild.unknownMembers = new Set([old.id]);
    assert.deepEqual(await website.onLogin(old, 'tok'), { added: true, member: true });
    assert.deepEqual(guild.oauthJoins.at(-1), { id: old.id, accessToken: 'tok', roles: [memberRole] });
    assert.deepEqual(verified, [old.id]);

    // The rule switched off (0 days): everyone gets it.
    config.verification.minAccountAgeDays = 0;
    assert.equal(website.tooYoung(snowflake(60_000)), false);
  } finally {
    config.verification.minAccountAgeDays = before;
    hooks.off?.('verified', onVerified);
  }
});

test('a damaged data/db.json: the bot starts from the last good copy instead of empty', () => {
  const file = path.join(db.dataDir, 'db.json');
  db.guild('900000000000000001').stats.marker = 'przed awarią';
  db.flush();
  db.load(); // a start: the file is whole → the spare copy is made
  assert.ok(fs.existsSync(`${file}.bak`), 'db.json.bak next to the file');

  const error = console.error;
  const said = [];
  console.error = (...a) => said.push(a.join(' '));
  try {
    for (const damaged of ['{"guilds": {"9000', '', 'null', '[]']) {
      fs.writeFileSync(file, damaged); // cut off by a full disk / the hosting's crash
      db.load();
      assert.equal(db.guild('900000000000000001').stats.marker, 'przed awarią', `after ${JSON.stringify(damaged)}`);
    }
    assert.ok(said.every((s) => /ostatniej dobrej kopii/.test(s)), said.join('\n'));
    assert.ok(fs.readdirSync(db.dataDir).some((f) => f.startsWith('db.json.broken-')), 'the damaged file is kept for a look');

    // No spare either: says loudly that it starts empty.
    fs.rmSync(`${file}.bak`);
    fs.writeFileSync(file, '{"guilds"');
    said.length = 0;
    db.load();
    assert.match(said.join('\n'), /startuje PUSTY/);
  } finally {
    console.error = error;
  }
});

const t = require('../src/tickets/tickets');
const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
let n = 930000000000000000n;
const uid = () => String(++n);

async function builtGuild() {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  return guild;
}

test('tickets opened in the same second at the 50-channel limit: one overflow category, nobody is refused', async () => {
  const guild = await builtGuild();
  const member = () => guild.addMember(uid(), [db.roleId(guild.id, 'member')]);
  const openId = db.settings(guild.id).categoryId;
  for (let i = 0; i < 48; i += 1) await t.openTicket(member(), config.getType('support'), []);
  const burst = await Promise.all(Array.from({ length: 6 }, () => t.openTicket(member(), config.getType('support'), [])));
  assert.equal(guild.channels.cache.filter((c) => c.parentId === openId).size, 50, 'never more than Discord allows in a category');
  const elsewhere = new Set(burst.map((c) => c.parentId).filter((id) => id !== openId));
  assert.equal(elsewhere.size, 1, 'one overflow category, not one per ticket');
  assert.equal(db.settings(guild.id).overflowCategoryIds.length, 1);
  assert.equal(new Set(burst.map((c) => db.getTicket(c.id).number)).size, 6, 'six tickets, six numbers');

  // Discord's own "no more channels" is said as it is – not as missing permissions.
  const create = guild.channels.create;
  guild.channels.create = async () => {
    throw Object.assign(new Error('Maximum number of guild channels reached (500)'), { code: 30013 });
  };
  try {
    await assert.rejects(t.openTicket(member(), config.getType('support'), []), /System ticketów jest teraz pełny/);
  } finally {
    guild.channels.create = create;
  }
  // …and the queue is not stuck after a failure.
  assert.ok(await t.openTicket(member(), config.getType('support'), []));
});

test('"Tak, zamknij" pressed by the team is not recorded as the author\'s confirmation', async () => {
  const handle = require('../src/handlers/interactions');
  const commands = require('../src/commands')();
  const guild = await builtGuild();
  const close = async (who) => {
    const author = guild.addMember(uid(), [db.roleId(guild.id, 'member')]);
    const staff = guild.addMember(uid(), [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'support')]);
    const channel = await t.openTicket(author, config.getType('support'), [{ label: 'Temat', value: 'x' }]);
    await t.requestClose(channel, staff);
    await handle(createInteraction({ guild, member: who === 'author' ? author : staff, kind: 'button', customId: 'ticket:closereq_yes', channel, message: channel.messageList.at(-1) }), commands);
    const ticket = db.getTicket(channel.id);
    assert.equal(ticket.status, 'closed');
    return ticket.closeReason;
  };
  assert.match(await close('author'), /potwierdzone przez autora/);
  const byStaff = await close('staff');
  assert.doesNotMatch(byStaff, /potwierdzone przez autora/);
  assert.match(byStaff, /zamknięte przez zespół/);
});

test('/zbuduj: a first card Discord refuses does not leave the server "being built" until a restart', async () => {
  const session = require('../src/builder/session');
  const guild = new FakeGuild();
  const owner = guild.members.cache.get(guild.ownerId);
  const refused = createInteraction({ guild, member: owner, kind: 'button', customId: 'build:go' });
  refused.update = async () => {
    throw new Error('Unknown interaction');
  };
  await assert.rejects(session.handle(refused), /Unknown interaction/);
  assert.equal(session.running.has(guild.id), false, 'the lock is released');
  // The next press builds.
  const again = createInteraction({ guild, member: owner, kind: 'button', customId: 'build:go' });
  await session.handle(again);
  assert.ok(db.build(guild.id).channels.rules ?? Object.keys(db.build(guild.id).channels).length, 'built');
  assert.doesNotMatch(textOf(lastResponse(again)), /trwa już budowa/);
});

test('/zbuduj tylko:update leaves a channel you moved to your own category where you put it', async () => {
  const handle = require('../src/handlers/interactions');
  const commands = require('../src/commands')();
  const { ChannelType } = require('discord.js');
  const { CATEGORIES } = require('../src/builder/layout');
  const guild = await builtGuild();
  const b = db.build(guild.id);
  // A category with at least three channels: one is deleted (the update brings it back), one was moved away by the owner.
  const cat = CATEGORIES.find((c) => c.channels.filter((ch) => guild.channels.cache.has(b.channels[ch.key])).length >= 3);
  const [gone, moved] = cat.channels.filter((ch) => guild.channels.cache.has(b.channels[ch.key]));
  const mine = await guild.channels.create({ name: 'moje', type: ChannelType.GuildCategory });
  const movedChannel = guild.channels.cache.get(b.channels[moved.key]);
  movedChannel.parentId = mine.id;
  await guild.channels.cache.get(b.channels[gone.key]).delete();
  delete b.channels[gone.key];
  delete b.posts?.[gone.key];
  db.setBuild(guild.id, b);

  const owner = guild.members.cache.get(guild.ownerId);
  const i = createInteraction({ guild, member: owner, kind: 'command', commandName: 'build', options: { only: 'update' } });
  await handle(i, commands);
  assert.match(textOf(lastResponse(i)), /Serwer zaktualizowany/);
  const now = db.build(guild.id);
  assert.equal(guild.channels.cache.get(now.channels[gone.key]).parentId, now.categories[cat.key], 'the missing channel is back in its category');
  assert.equal(movedChannel.parentId, mine.id, 'the moved channel stays in the owner\'s category');
});
