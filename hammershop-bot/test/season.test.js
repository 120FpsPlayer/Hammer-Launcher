'use strict';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const season = require('../src/lib/season');
const store = require('../src/web/store');
const feature = require('../src/features/season');

const at = (iso) => Date.parse(iso);

test('„Automatycznie”: Christmas from 1 December to 6 January, Polish time', () => {
  assert.equal(season.current('auto', at('2026-11-30T22:59:00Z')), null, '30 Nov 23:59 in Poland');
  assert.equal(season.current('auto', at('2026-11-30T23:00:00Z')), 'christmas', '1 Dec 00:00 in Poland');
  assert.equal(season.current('auto', at('2026-12-24T18:00:00Z')), 'christmas');
  assert.equal(season.current('auto', at('2027-01-06T22:59:00Z')), 'christmas', '6 Jan 23:59 in Poland');
  assert.equal(season.current('auto', at('2027-01-06T23:00:00Z')), null, '7 Jan 00:00 in Poland');
  assert.equal(season.current('auto', at('2026-07-15T12:00:00Z')), null);
});

test('„Świąteczny” is on all year, „Zwykły” is off also at Christmas, anything else counts as „Automatycznie”', () => {
  assert.equal(season.current('christmas', at('2026-07-15T12:00:00Z')), 'christmas');
  assert.equal(season.current('normal', at('2026-12-24T12:00:00Z')), null);
  assert.equal(season.current('???', at('2026-12-24T12:00:00Z')), 'christmas');
  assert.equal(season.cleanMode('???'), 'auto');
  assert.deepEqual(store.getSeason().mode, 'auto', 'nobody picked yet → automatic');
});

test('Discord: the festive look is put on once and the look from before comes back exactly', async () => {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  await guild.edit({ name: 'Mój serwer' });
  store.setSeason('christmas');
  const on = await feature.sync(guild);
  assert.equal(on.changed, true);
  assert.equal(guild.name, '🎄 Mój serwer');
  assert.equal(db.guild(guild.id).season.name, 'Mój serwer', 'the old name is kept');
  assert.equal((await feature.sync(guild)).changed, false, 'nothing to do the next time');

  store.setSeason('normal');
  const off = await feature.sync(guild);
  assert.deepEqual([off.changed, off.look, off.errors], [true, null, []]);
  assert.equal(guild.name, 'Mój serwer');
  assert.equal(db.guild(guild.id).season, undefined);
  assert.ok(guild.iconSet, 'an icon is put back (the saved one, or the logo)');
  assert.equal((await feature.sync(guild)).changed, false);
});

test('Discord: the automatic window starts and ends by itself; servers the bot did not build are left alone', async () => {
  const guild = new FakeGuild();
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  store.setSeason('auto');
  const name = guild.name;
  assert.equal((await feature.sync(guild, at('2026-11-20T12:00:00Z'))).changed, false);
  await feature.sync(guild, at('2026-12-03T12:00:00Z'));
  assert.equal(guild.name, `🎄 ${name}`);
  await feature.sync(guild, at('2027-01-07T12:00:00Z'));
  assert.equal(guild.name, name);
  const stranger = new FakeGuild();
  assert.equal((await feature.sync(stranger, at('2026-12-03T12:00:00Z'))).changed, false);
});

test('the tree is added only once and the name stays within Discord\'s 100 characters', () => {
  assert.equal(feature.festiveName('🎄 Już jest'), '🎄 Już jest');
  assert.equal(feature.festiveName('x'.repeat(100)).length, 100);
});
