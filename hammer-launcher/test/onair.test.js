'use strict';

/* Going live (onair.js): a program such as TikTok LIVE Studio is recognised by its name alone, and the game then gets a full screen
   without a frame – only while the player has never touched that switch. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { onAir, programIn } = require('../src/main/onair');
const { launcherFile } = require('../src/main/hammerclient');
const { createServices } = require('../src/main/services');
const { tmpDir } = require('./helpers');

const list = (...names) => names.map((n) => `"${n}","1234","Console","1","84 512 K"`).join('\r\n');

test('the program is found by its name in the list of what runs', () => {
  assert.equal(programIn(list('explorer.exe', 'TikTok LIVE Studio.exe', 'Discord.exe')), 'TikTok LIVE Studio');
  assert.equal(programIn(list('obs64.exe')), 'OBS Studio');
  assert.equal(programIn(list('Streamlabs Desktop.exe')), 'Streamlabs');
  assert.equal(programIn(list('Streamlabs OBS.exe')), 'Streamlabs');
  // watching is not going live, and a name that only looks like one is none
  for (const other of ['TikTok.exe', 'Discord.exe', 'obsidian.exe', 'Medal.exe', 'chrome.exe', 'Hammer Launcher.exe']) assert.equal(programIn(list(other)), null, other);
  assert.equal(programIn(''), null);
  assert.equal(programIn(undefined), null);
});

test('asked with tasklist on Windows only; an answer that does not come is no answer', async () => {
  const asked = [];
  const run = (cmd, args, opts, done) => (asked.push([cmd, ...args].join(' ')), done(null, list('obs64.exe')));
  assert.equal(await onAir({ run, platform: 'win32' }), 'OBS Studio');
  assert.deepEqual(asked, ['tasklist /FO CSV /NH']);
  assert.equal(await onAir({ run, platform: 'linux' }), null);
  assert.equal(await onAir({ run: (c, a, o, done) => done(new Error('nope')), platform: 'win32' }), null);
  assert.equal(await onAir({ run: () => { throw new Error('nope'); }, platform: 'win32' }), null);
});

test('the game\u2019s file says it only when it is so', () => {
  assert.equal(launcherFile({ live: true }).live, true);
  assert.equal('live' in launcherFile({}), false);
  assert.equal('live' in launcherFile({ live: 'TikTok LIVE Studio' }), false);
});

test('services: going live is told to the game and once to the player; who has picked anything about the frame is left alone', async () => {
  const clientDir = tmpDir('hammer-client');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '4.0.1', jars: [{ file: 'x.jar', minecraft: ['1.21.1'], java: 21 }] }));
  fs.writeFileSync(path.join(clientDir, 'x.jar'), 'jar');
  const said = [];
  let asked = 0;
  let runs = 'TikTok LIVE Studio';
  const s = createServices({ root: tmpDir(), config: { brand: 'HammerShop' }, accounts: { list: () => [] }, clientDir, emit: (ch, p) => ch === 'toast' && said.push(p.text), fetchFn: async () => Promise.reject(new TypeError('offline')), onAir: async () => (asked++, runs) });
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.116.0+1.21.1.jar'), 'api');
  const read = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  await s.hammerClient.sync(i.id);
  assert.equal(read().live, true);
  assert.equal(said.filter((t) => t.includes('TikTok LIVE Studio') && t.includes('bez ramki')).length, 1);
  // the next game: said already; the program is closed meanwhile → an ordinary game again
  await s.hammerClient.sync(i.id);
  assert.deepEqual([read().live, said.length], [true, 1]);
  runs = null;
  await s.hammerClient.sync(i.id);
  assert.equal('live' in read(), false);
  // the player has switched it off: it stays off, and nobody looks at what runs any more
  runs = 'OBS Studio';
  s.settings.set({ borderless: { on: false } });
  const before = asked;
  await s.hammerClient.sync(i.id);
  assert.deepEqual(['live' in read(), read().borderless.on, asked], [false, false, before]);
});
