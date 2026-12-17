'use strict';

// The Hammer Launcher server lets everyone in who verifies (the owner, 18 December: „nie trzeba mieć konta więcej niż
// 3 dni, nic takiego nie trzeba, trzeba tylko się zweryfikować, więc każdy może dołączyć”): no account-age rule in
// config.launcher.json, a brand-new Discord account verifies and signs in on the website like any other, the #weryfikacja
// card says nothing about account age, and Discord's own verification level comes down once to a verified e-mail.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const config = require('../src/lib/config');
const verification = require('../src/features/verification');
const website = require('../src/features/website');
const layoutsync = require('../src/features/layoutsync');

/** A Discord id made `ageMs` ago (the account's age is in its id). */
const snowflake = (ageMs) => ((BigInt(Date.now() - ageMs) - 1420070400000n) << 22n).toString();
let guild;

test.before(async () => {
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
});

test('the launcher server has no account-age rule – only the verification', () => {
  assert.equal(config.verification.minAccountAgeDays, 0);
  assert.equal(config.verification.captcha, true, 'the quick question stays');
  assert.equal(config.server.verificationLevel, 1, "Discord's level: a verified e-mail, nothing more");
  const card = JSON.stringify(verification.verifyPanel(guild));
  assert.doesNotMatch(card, /młodsze niż|konto musi mieć|dni/i, 'the card says nothing about account age');
  assert.match(card, /Zweryfikuj się/);
});

test('an account made a minute ago verifies at once', async () => {
  const newcomer = guild.addMember(snowflake(60_000), [], { createdTimestamp: Date.now() - 60_000 });
  const captcha = config.verification.captcha;
  config.verification.captcha = false;
  try {
    const i = createInteraction({ guild, member: newcomer, kind: 'button', customId: 'verify:start' });
    await verification.handleButton(i);
    assert.ok(newcomer.roles.cache.has(db.roleId(guild.id, 'member')), 'the Member role was given');
    assert.doesNotMatch(textOf(i.replies?.at?.(-1) ?? i.lastReply ?? ''), /za nowe/);
  } finally {
    config.verification.captcha = captcha;
  }
});

test('the captcha way: a new account gets the question, not „za nowe”', async () => {
  const newcomer = guild.addMember(snowflake(30_000), [], { createdTimestamp: Date.now() - 30_000 });
  let modal = null;
  const i = createInteraction({ guild, member: newcomer, kind: 'button', customId: 'verify:start' });
  i.showModal = async (m) => {
    modal = m;
  };
  await verification.handleButton(i);
  assert.ok(modal, 'the quick question opens');
});

test('a brand-new account signing in on the website gets the Member role too', async () => {
  assert.equal(website.tooYoung(snowflake(60_000)), false);
  website._setClient(guild.client);
  const fresh = { id: snowflake(120_000), username: 'swiezy' };
  guild.unknownMembers = new Set([fresh.id]);
  await website.onLogin(fresh, 'tok');
  assert.deepEqual(guild.oauthJoins.at(-1).roles, [db.roleId(guild.id, 'member')]);
});

test("Discord's verification level comes down once, never up, and a level set by hand later stays", async () => {
  const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
  const build = db.build(guild.id);
  db.setBuild(guild.id, { ...build, verificationOpened: undefined });
  guild.settings.verificationLevel = 2; // a server built before: an account older than five minutes
  assert.equal(await layoutsync.openVerification(client), 1);
  assert.equal(guild.verificationLevel, 1);
  assert.equal(db.build(guild.id).verificationOpened, true);

  guild.settings.verificationLevel = 3; // the owner raises it by hand later
  assert.equal(await layoutsync.openVerification(client), 0);
  assert.equal(guild.verificationLevel, 3, 'left as the owner set it');

  // A server already at the level (or lower) is only marked.
  db.setBuild(guild.id, { ...db.build(guild.id), verificationOpened: undefined });
  guild.settings.verificationLevel = 1;
  assert.equal(await layoutsync.openVerification(client), 0);
  assert.equal(db.build(guild.id).verificationOpened, true);
});
