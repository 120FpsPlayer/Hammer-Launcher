'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { tmpDir } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', 0, null);
  return child;
}

/** A game start with a stand-in Discord: returns what the launcher told Discord (shown.opts: the second arguments). */
async function startWith(config, { medal = false, events = [], root = tmpDir() } = {}) {
  const shown = [];
  shown.opts = [];
  const s = createServices({
    root,
    config: { server: { address: '' }, ...config },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token' }) },
    fetchFn: async () => Promise.reject(new Error('offline')),
    presence: { set: (activity, opts) => (shown.push(activity), shown.opts.push(opts)), clear: () => null },
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => Object.assign(fakeChild(), { pid: 31337 }),
    emit: (channel, payload) => events.push([channel, payload]),
    medalRunning: async () => medal,
  });
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  await s.launch(instance.id);
  return shown;
}

test('Discord status: while playing it shows the version and the launcher icon from the website', async () => {
  const [activity] = await startWith({ name: 'Hammer Launcher', website: 'https://hammerclient.com/' });
  assert.equal(activity.details, 'Minecraft 1.21.1 · Fabric');
  assert.equal(activity.state, 'Gra przez Hammer Launcher');
  assert.ok(activity.timestamps.start > 0);
  assert.deepEqual(activity.assets, { large_image: 'https://hammerclient.com/assets/launcher-icon.png', large_text: 'Hammer Launcher' });
});

test('Discord status: without a website the picture uploaded to the Discord application ("logo") is used', async () => {
  const [activity] = await startWith({ name: 'Hammer Launcher', website: '' });
  assert.equal(activity.assets.large_image, 'logo');
});

test('Discord status: the button under the card opens the launcher\'s website (hammerclient.com), not the shop', async () => {
  const [activity] = await startWith({ name: 'Hammer Launcher', brand: 'HammerShop', website: 'https://hammerclient.com', shopUrl: 'https://hammershop.pl' });
  assert.deepEqual(activity.buttons, [{ label: 'Strona HammerClient', url: 'https://hammerclient.com' }]);
  // no website → the shop, as before
  const [old] = await startWith({ brand: 'HammerShop', website: '', shopUrl: 'https://hammershop.pl' });
  assert.deepEqual(old.buttons, [{ label: 'Sklep HammerShop', url: 'https://hammershop.pl' }]);
});

test('launcher.config.json: the Discord application ID is a real one (otherwise Discord only shows "Minecraft")', () => {
  const config = require('../launcher.config.json');
  assert.match(config.discordClientId, /^\d{17,20}$/);
});

test('Discord status: it names the game\'s own process, so it is the running game\'s status', async () => {
  const shown = await startWith({ name: 'Hammer Launcher', website: 'https://hammerclient.com' });
  assert.deepEqual(shown.opts, [{ pid: 31337 }]);
});

test('Medal running: once, the launcher says where Medal stops showing „Minecraft with Medal” – never without Medal', async () => {
  const none = [];
  await startWith({ website: '' }, { events: none });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(none.filter(([c, p]) => c === 'toast' && /Medal/.test(p.text)).length, 0, 'no Medal, no tip');
  const root = tmpDir();
  const events = [];
  await startWith({ website: '' }, { medal: true, events, root });
  await new Promise((r) => setTimeout(r, 20));
  const tips = events.filter(([c, p]) => c === 'toast' && /Medal/.test(p.text));
  assert.equal(tips.length, 1);
  assert.match(tips[0][1].text, /Privacy & Visibility i wyłącz „Promote my Medal profile using Rich Presence”/);
  assert.equal(tips[0][1].ms, 20_000, 'long enough to read');
  // The next game on this launcher: said already.
  const again = [];
  await startWith({ website: '' }, { medal: true, events: again, root });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(again.filter(([c, p]) => c === 'toast' && /Medal/.test(p.text)).length, 0);
});

test('Medal is looked for on Windows only, by its process name – an error is „not running”', async () => {
  const { medalRunning } = require('../src/main/medal');
  const asked = [];
  const run = (out, err = null) => (cmd, args, opts, cb) => (asked.push([cmd, ...args]), cb(err, out));
  assert.equal(await medalRunning({ platform: 'win32', run: run('"Medal.exe","1234","Console","1","250 000 K"\r\n') }), true);
  assert.equal(await medalRunning({ platform: 'win32', run: run('INFO: No tasks are running which match the specified criteria.') }), false);
  assert.equal(await medalRunning({ platform: 'win32', run: run('', new Error('tasklist')) }), false);
  assert.equal(await medalRunning({ platform: 'linux', run: run('"Medal.exe"') }), false);
  assert.deepEqual(asked[0], ['tasklist', '/FI', 'IMAGENAME eq Medal.exe', '/FO', 'CSV', '/NH']);
});
