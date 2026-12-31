'use strict';

// 💎 Hammer+ on Discord: the role follows the Hammer+ of the person's Minecraft account.
const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const plusrole = require('../src/features/plusrole');
const website = require('../src/features/website');
const layout = require('../src/builder/layout.launcher');

env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const DAY = 86_400_000;
const mc = () => crypto.randomBytes(16).toString('hex');
const roleOf = (guild) => guild.roles.cache.find((r) => r.name === '💎 Hammer+');
const has = (guild, id) => Boolean(roleOf(guild) && guild.members.cache.get(id)?.roles.cache.has(roleOf(guild).id));

test('the launcher server is built with the 💎 Hammer+ role, which nobody hands out by hand', () => {
  const r = layout.ROLES.find((x) => x.key === 'hammerPlus');
  assert.deepEqual([r.name, r.perms, r.hoist], ['💎 Hammer+', 'none', true]);
});

test('Hammer+ running → the role (made the first time it is needed); ended → the role goes', async () => {
  const guild = new FakeGuild();
  db.guild(guild.id);
  const now = Date.now();
  guild.addMember('300000000000000001');
  hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'Gracz', days: 30, now, discordId: '300000000000000001' });
  assert.equal(await plusrole.sync(guild, '300000000000000001', now), 'added');
  assert.ok(has(guild, '300000000000000001'));
  assert.equal(roleOf(guild).hoist, true);
  assert.equal(db.guild(guild.id).plusRoleId, roleOf(guild).id, 'remembered, so a renamed role is still found');
  assert.equal(await plusrole.sync(guild, '300000000000000001', now), 'kept');
  // 31 days later the month is over.
  assert.equal(await plusrole.sync(guild, '300000000000000001', now + 31 * DAY), 'removed');
  assert.equal(has(guild, '300000000000000001'), false);
  // Somebody without Hammer+ is left alone – and no role is made just for them.
  const other = new FakeGuild();
  other.addMember('300000000000000002');
  assert.equal(await plusrole.sync(other, '300000000000000002', now), 'none');
  assert.equal(roleOf(other), undefined);
});

test('time added later on the same Minecraft account (by anybody) keeps the role', async () => {
  const guild = new FakeGuild();
  const now = Date.now();
  const account = mc();
  guild.addMember('300000000000000003');
  hammerplus.grantKnown(guild.id, { mc: account, nick: 'Kowal', days: 30, now, discordId: '300000000000000003' });
  hammerplus.grantKnown(guild.id, { mc: account, nick: 'Kowal', days: 90, now, by: '1' }); // /hammerplus grant without "user"
  assert.equal(await plusrole.sync(guild, '300000000000000003', now + 40 * DAY), 'added');
});

test('bought but not on the server: nothing to give yet – the DM brings the invite; joining gives the role', async () => {
  const guild = new FakeGuild();
  const now = Date.now();
  guild.unknownMembers = new Set(['300000000000000004']);
  const { code, record } = hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'Nowy', days: 30, now, discordId: '300000000000000004' });
  assert.equal(await plusrole.sync(guild, '300000000000000004', now), 'not-member');
  env.web.invite = 'https://discord.gg/hammerlauncher';
  try {
    const order = { id: 'o1', amount: 1500 };
    const outside = textOf(website.plusDm(guild, order, code, record, 'not-member'));
    assert.match(outside, /dołącz do naszego serwera Discord – zaraz po wejściu dostaniesz ją automatycznie/);
    assert.match(JSON.stringify(website.plusDm(guild, order, code, record, 'not-member')), /discord\.gg\/hammerlauncher/);
    const inside = textOf(website.plusDm(guild, order, code, record, 'added'));
    assert.match(inside, /Masz też rangę \*\*💎 Hammer\+\*\* na naszym serwerze/);
    assert.doesNotMatch(JSON.stringify(website.plusDm(guild, order, code, record, 'added')), /discord\.gg\/hammerlauncher/, 'no invite for someone who is already there');
  } finally {
    env.web.invite = '';
  }
  // They join: the role comes with them.
  guild.unknownMembers.clear();
  guild.addMember('300000000000000004');
  assert.equal(await plusrole.sync(guild, '300000000000000004', now), 'added');
});

test('the sweep every 30 minutes: the role for all whose Hammer+ runs, off for all whose ended', async () => {
  const guild = new FakeGuild();
  const now = Date.now();
  for (const id of ['300000000000000005', '300000000000000006', '300000000000000007']) guild.addMember(id);
  hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'Aktywny', days: 0, now, discordId: '300000000000000005' });
  hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'Wygasly', days: 1, now: now - 5 * DAY, discordId: '300000000000000006' });
  const role = await plusrole.role(guild, { create: true });
  await guild.members.cache.get('300000000000000006').roles.add(role);
  await guild.members.cache.get('300000000000000007').roles.add(role); // given by hand, no Hammer+ at all
  assert.deepEqual(await plusrole.syncAll(guild, now), { added: 1, removed: 2 });
  assert.deepEqual(['300000000000000005', '300000000000000006', '300000000000000007'].map((id) => has(guild, id)), [true, false, false]);
  assert.deepEqual(await plusrole.syncAll(guild, now), { added: 0, removed: 0 }, 'nothing left to do');
});

test('/hammerplus grant can name the Discord account – that account counts for the role', async () => {
  const guild = new FakeGuild();
  hammerplus.setFetch(async (url) => ({ ok: true, status: 200, json: async () => ({ id: mc(), name: decodeURIComponent(String(url).split('/').pop()) }) }));
  try {
    const { record } = await hammerplus.grant(guild.id, { nick: 'Steve', days: 30, by: '1', discordId: '300000000000000008' });
    assert.equal(record.discordId, '300000000000000008');
    assert.ok(plusrole.hasPlus(guild.id, '300000000000000008'));
  } finally {
    hammerplus.setFetch(null);
  }
});

// ── A code pasted in the launcher (1.0.3+): the launcher reports it with the Discord account of the Discord app ──
const plusLib = require('../src/lib/plus');
const payloadOf = (code, now = Date.now()) => plusLib.verify(code, { now });

test('a code from the team without a Discord account: the launcher reports it → the role for exactly as long as it runs', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const user = '300000000000000011';
  guild.addMember(user);
  const { code } = hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'OdZespolu', days: 30, now, by: '1' }); // /hammerplus nadaj without "user"
  assert.equal(plusrole.hasPlus(guild.id, user, now), false, 'nobody knows whose Discord it is yet');
  assert.equal(await plusrole.held(payloadOf(code, now), user, now), 'added');
  assert.ok(has(guild, user));
  assert.equal(await plusrole.held(payloadOf(code, now), user, now + DAY), 'kept', 'reported again: nothing changes');
  // The 30 days are over: the sweep takes it away.
  assert.equal(await plusrole.sync(guild, user, now + 31 * DAY), 'removed');
  // No Discord app on the computer: the code is remembered, nobody gets the role from it.
  const other = hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'BezDiscorda', days: 30, now });
  assert.equal(await plusrole.held(payloadOf(other.code, now), null, now), 'no-discord');
});

test('a code „na zawsze”: the role stays forever – while the code is in a launcher', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const user = '300000000000000012';
  guild.addMember(user);
  const { code } = hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'NaZawsze', days: 0, now });
  assert.equal(await plusrole.held(payloadOf(code, now), user, now), 'added');
  // Two years later, the launcher still reporting it every few hours.
  const later = now + 730 * DAY;
  await plusrole.held(payloadOf(code, later), user, later);
  assert.equal(await plusrole.sync(guild, user, later), 'kept');
});

test('removed from the launcher → the role goes (the buyer’s too); pasted again → it is back', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const [buyer, pc] = ['300000000000000013', '300000000000000014'];
  guild.addMember(buyer);
  guild.addMember(pc);
  const account = mc();
  const { code } = hammerplus.grantKnown(guild.id, { mc: account, nick: 'Kupujacy', days: 90, now, discordId: buyer });
  assert.equal(await plusrole.sync(guild, buyer, now), 'added', 'bought: the role at once');
  assert.equal(await plusrole.held(payloadOf(code, now), pc, now), 'added');
  assert.equal(await plusrole.released(payloadOf(code, now), now), 2, 'both lose it');
  assert.deepEqual([has(guild, buyer), has(guild, pc)], [false, false]);
  assert.deepEqual(await plusrole.syncAll(guild, now), { added: 0, removed: 0 }, 'the sweep does not bring it back');
  assert.equal(await plusrole.held(payloadOf(code, now + DAY), pc, now + DAY), 'added', 'pasted again');
  assert.equal(await plusrole.sync(guild, buyer, now + DAY), 'added');
  // A new code for the account (a renewal) after a removal gives the role again by itself.
  await plusrole.released(payloadOf(code, now + 2 * DAY), now + 2 * DAY);
  hammerplus.grantKnown(guild.id, { mc: account, nick: 'Kupujacy', days: 120, now: now + 3 * DAY, discordId: buyer });
  assert.equal(await plusrole.sync(guild, buyer, now + 3 * DAY), 'added');
});

test('another Discord app on that computer takes the role over; a code not reported for 30 days stops counting', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const [first, second] = ['300000000000000015', '300000000000000016'];
  guild.addMember(first);
  guild.addMember(second);
  const { code } = hammerplus.grantKnown(guild.id, { mc: mc(), nick: 'Przesiadka', days: 0, now });
  await plusrole.held(payloadOf(code, now), first, now);
  assert.equal(await plusrole.held(payloadOf(code, now), second, now), 'added');
  assert.deepEqual([has(guild, first), has(guild, second)], [false, true], 'one code, one Discord account');
  // The launcher was uninstalled: 31 days without a word.
  assert.equal(await plusrole.sync(guild, second, now + 31 * DAY), 'removed');
  assert.equal(hammerplus.nextRoleChange(guild.id, now), now + hammerplus.HELD_STALE_MS, 'the sweep wakes up for it');
  // Opened again: back.
  assert.equal(await plusrole.held(payloadOf(code, now + 32 * DAY), second, now + 32 * DAY), 'added');
});

test('Discord closed when the launcher reports: the role stays – also when a longer code takes the place of the old one', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const user = '300000000000000018';
  guild.addMember(user);
  const account = mc();
  const trial = hammerplus.grantOnce(guild.id, { mc: account, nick: 'Probny', days: 3, ref: 'drop:start', source: 'gift', now });
  assert.equal(await plusrole.held(payloadOf(trial.code, now), user, now), 'added');
  assert.equal(await plusrole.held(payloadOf(trial.code, now), null, now + 3_600_000), 'kept', 'the launcher started before Discord');
  assert.ok(has(guild, user));
  // won: Hammer+ for good – a code the launcher holds without Discord running
  const forever = hammerplus.grantOnce(guild.id, { mc: account, nick: 'Probny', days: 0, ref: 'gift:win', source: 'gift', now: now + DAY });
  assert.equal(await plusrole.held(payloadOf(forever.code, now + DAY), null, now + DAY), 'kept');
  assert.equal(await plusrole.sync(guild, user, now + 4 * DAY), 'kept', 'the three days are over, Hammer+ is not');
  assert.deepEqual(plusrole.foreverOf(guild.id, user, now + 4 * DAY), { mc: account, nick: 'Probny' });
});

test('Hammer+ on trial for a new player: the sign-in in the launcher says whose Discord it is, the role comes with the present', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const [user, late, outside] = ['300000000000000019', '300000000000000020', '300000000000000021'];
  guild.addMember(user);
  guild.addMember(late);
  // Discord runs at the sign-in, the present comes after it
  const a = mc();
  assert.equal(await plusrole.seen(a, user, now), null, 'no Hammer+ yet: nothing to give');
  assert.equal(has(guild, user), false);
  hammerplus.grantOnce(guild.id, { mc: a, nick: 'Nowy', days: 3, ref: 'drop:a', source: 'gift', now });
  assert.equal(await plusrole.given(a, now), 1);
  assert.ok(has(guild, user));
  assert.equal(await plusrole.sync(guild, user, now + 4 * DAY), 'removed', 'for exactly as long as it runs');
  // the present first, Discord opened a few minutes later (the launcher asks again every five)
  const b = mc();
  hammerplus.grantOnce(guild.id, { mc: b, nick: 'Pozniej', days: 3, ref: 'drop:b', source: 'gift', now });
  assert.equal(await plusrole.given(b, now), 0, 'nobody knows whose Discord it is');
  assert.equal(await plusrole.seen(b, late, now + 300_000), 'added');
  // not on our Discord yet: the role waits for them at the door
  const c = mc();
  hammerplus.grantOnce(guild.id, { mc: c, nick: 'ZaDrzwiami', days: 3, ref: 'drop:c', source: 'gift', now });
  guild.unknownMembers = new Set([outside]);
  assert.equal(await plusrole.seen(c, outside, now), 'not-member');
  guild.unknownMembers.clear();
  guild.addMember(outside);
  assert.ok(plusrole.hasPlus(guild.id, outside, now));
  await plusrole.syncAll(guild, now);
  assert.ok(has(guild, outside));
  // another Discord app beside the same account: the role goes over; a code taken out of the launcher by hand gives none
  const next = '300000000000000022';
  guild.addMember(next);
  assert.equal(await plusrole.seen(b, next, now + DAY), 'added');
  assert.deepEqual([has(guild, late), has(guild, next)], [false, true]);
  await plusrole.released({ mc: b }, now + DAY);
  assert.equal(has(guild, next), false);
  assert.equal(await plusrole.seen(b, next, now + DAY), null);
  // nonsense is not written down
  assert.equal(hammerplus.noteDiscord(guild.id, 'nie-uuid', user), null);
  assert.equal(hammerplus.discordOf(guild.id, c, now + 31 * DAY), null, 'forgotten after 30 days without a word');
});

test('a code this server never wrote down (same key, issued elsewhere) still gives the role when a launcher holds it', async () => {
  const guild = new FakeGuild();
  website._setClient(guild.client);
  const now = Date.now();
  const user = '300000000000000017';
  guild.addMember(user);
  const code = plusLib.issue({ mc: mc(), days: 10, now });
  assert.equal(hammerplus.find(guild.id, payloadOf(code, now).id), null);
  assert.equal(await plusrole.held(payloadOf(code, now), user, now), 'added');
  assert.equal(hammerplus.nextRoleChange(guild.id, now), payloadOf(code, now).exp * 1000, 'it ends in 10 days');
  assert.equal(await plusrole.sync(guild, user, now + 11 * DAY), 'removed');
  assert.throws(() => hammerplus.hold(guild.id, { id: 'x', mc: 'nie', exp: 0 }, user), /Nieprawidłowy kod/);
});
