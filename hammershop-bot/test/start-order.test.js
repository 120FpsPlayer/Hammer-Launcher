'use strict';

/**
 * The first moments after a start (24 December: „zresetowały się, było 61” – after a deploy the bot was moving every
 * partner to the forum before the website had read web.json, and the counters were renamed to „Wersja: beta” and
 * „Pobrania: 0”): the website starts before everything else, and numbers that are not read yet are never shown.
 */

process.env.HS_TEST_PROFILE = 'launcher';
const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const hooks = require('../src/lib/hooks');
const { buildServer } = require('../src/builder/executor');
const stats = require('../src/features/stats');
const store = require('../src/web/store');

test('the counters keep their names until the website\'s data is read, and are right after it', async () => {
  const release = { version: '2.0.5', at: 1, downloads: 40 };
  fs.writeFileSync(path.join(db.dataDir, 'web.json'), JSON.stringify({ releases: { current: '2.0.5', list: [release], gone: 21 } }));
  const guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  const channel = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
  const client = { guilds: { cache: new Map([[guild.id, guild]]) } };
  await channel('statVersion').setName(stats.STAT_NAMES.statVersion('2.0.5'));
  await channel('statDownloads').setName(stats.STAT_NAMES.statDownloads(61));

  assert.equal(store.isLoaded(), false, 'the bot has just started');
  await stats.updateStatChannels(client);
  assert.deepEqual([channel('statVersion').name, channel('statDownloads').name], [stats.STAT_NAMES.statVersion('2.0.5'), stats.STAT_NAMES.statDownloads(61)], 'never „beta” and 0');
  const { wantedNames } = require('../src/builder/rename');
  assert.equal(wantedNames(guild).find((x) => x.id === channel('statDownloads').id).name, stats.STAT_NAMES.statDownloads(61), '/zbuduj tylko:names keeps them too');

  // A counter that went wrong before: the next round after the data is read puts it right.
  channel('statVersion').name = stats.STAT_NAMES.statVersion(null); // (set straight: Discord takes two renames per ten minutes)
  channel('statDownloads').name = stats.STAT_NAMES.statDownloads(0);
  store.load();
  await stats.updateStatChannels(client);
  assert.deepEqual([channel('statVersion').name, channel('statDownloads').name], [stats.STAT_NAMES.statVersion('2.0.5'), stats.STAT_NAMES.statDownloads(61)]);
});

test('„ready”: a listener marked first runs before the ones registered earlier – and the website is that one', async () => {
  const order = [];
  hooks.on('test-start', async () => { await new Promise((r) => setTimeout(r, 20)); order.push('slow'); });
  hooks.on('test-start', () => order.push('website'), { first: true });
  await hooks.emit('test-start');
  assert.deepEqual(order, ['website', 'slow']);
  const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'features', 'website.js'), 'utf8');
  assert.match(code, /hooks\.on\('ready', start, \{ first: true \}\);/);
  const others = fs.readdirSync(path.join(__dirname, '..', 'src', 'features')).filter((f) => f.endsWith('.js') && f !== 'website.js' && /first: true/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'features', f), 'utf8')));
  assert.deepEqual(others, [], 'nothing goes before it');
});
