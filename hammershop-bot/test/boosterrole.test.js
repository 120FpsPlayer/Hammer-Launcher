'use strict';

// 🚀 Booster: the role #boosterzy promises follows the member's boost.
const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const booster = require('../src/features/boosterrole');
const launcherLayout = require('../src/builder/layout.launcher');
const shopLayout = require('../src/builder/layout');

const roleOf = (guild) => guild.roles.cache.find((r) => r.name === '🚀 Booster');
const has = (guild, id) => Boolean(roleOf(guild) && guild.members.cache.get(id)?.roles.cache.has(roleOf(guild).id));

test('both servers are built with a hoisted 🚀 Booster role that nobody hands out by hand', () => {
  for (const layout of [launcherLayout, shopLayout]) {
    const r = layout.ROLES.find((x) => x.key === 'booster');
    assert.deepEqual([r.name, r.perms, r.hoist], ['🚀 Booster', 'none', true]);
    // listed before the community / customer roles
    const keys = layout.ROLES.map((x) => x.key);
    assert.ok(keys.indexOf('booster') === keys.indexOf('sepSpecial') + 1);
  }
});

test('the role exists before anybody boosts, sits above 💎 Hammer+ and follows the boost', async () => {
  const guild = new FakeGuild();
  db.guild(guild.id);
  const plus = await guild.roles.create({ name: '💎 Hammer+', permissions: 0n });
  plus.position = 5;
  db.guild(guild.id).build = { roles: { hammerPlus: plus.id } };
  guild.addMember('400000000000000001');
  const fan = guild.addMember('400000000000000002');

  // nobody boosts yet: the role is made anyway (the team can see it), nobody gets it
  assert.deepEqual(await booster.syncAll(guild), { added: 0, removed: 0 });
  const r = roleOf(guild);
  assert.ok(r, 'made at the first check');
  assert.equal(r.hoist, true);
  assert.equal(r.color, booster.ROLE_COLOR);
  assert.ok(r.position > plus.position, 'above 💎 Hammer+');
  assert.equal(db.roleId(guild.id, 'booster'), r.id, 'remembered, so a renamed role is still found');

  // a boost: the role comes; the boost ends: it goes
  fan.premiumSince = new Date();
  assert.equal(await booster.sync(fan), 'added');
  assert.ok(has(guild, '400000000000000002'));
  assert.equal(await booster.sync(fan), 'kept');
  fan.premiumSince = null;
  assert.equal(await booster.sync(fan), 'removed');
  assert.equal(has(guild, '400000000000000002'), false);

  // handed out by hand without a boost: taken back by the sweep
  await guild.members.cache.get('400000000000000001').roles.add(r);
  assert.deepEqual(await booster.syncAll(guild), { added: 0, removed: 1 });
  // only one role, however often it runs
  await booster.syncAll(guild);
  assert.equal(guild.roles.cache.filter((x) => x.name === '🚀 Booster').size, 1);
});

test('bots are left alone', async () => {
  const guild = new FakeGuild();
  const bot = guild.addMember('400000000000000009', [], { bot: true });
  bot.premiumSince = new Date();
  assert.equal(await booster.sync(bot), 'none');
});
