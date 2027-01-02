'use strict';

/* Going live (onair.js): a program such as TikTok LIVE Studio is recognised by its name alone, and the game then gets a full screen
   without a frame – unless the player has picked „Zawsze” or „Nigdy” for it. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { onAir, programIn } = require('../src/main/onair');
const { launcherFile } = require('../src/main/hammerclient');
const { createServices } = require('../src/main/services');
const { tmpDir, mockFetch } = require('./helpers');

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

test('services: going live is told to the game and once to the player; who has picked „Zawsze” or „Nigdy” is left alone', async () => {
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
  // the switch of 2.1.2, tried and put back: going live still helps (the streamer of 2 January)
  runs = 'OBS Studio';
  s.settings.set({ borderless: { on: false } });
  await s.hammerClient.sync(i.id);
  assert.deepEqual([read().live, read().borderless.on], [true, false]);
  // „Nigdy”: it stays as the game does it, and nobody looks at what runs any more – „Zawsze” needs nobody to look either
  for (const [pick, on] of [[{ on: false, never: true }, false], [{ on: true }, true]]) {
    s.settings.set({ borderless: pick });
    const before = asked;
    await s.hammerClient.sync(i.id);
    assert.deepEqual(['live' in read(), read().borderless.on, asked], [false, on, before]);
  }
  assert.equal(said.length, 1, 'said once, whatever is picked afterwards');
});

test('a game without Hammer Client: a streamer hears once that the full screen will cover their chat', async () => {
  const gracz = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
  const said = [];
  let runs = 'TikTok LIVE Studio';
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [gracz], launchAuth: async () => ({ ...gracz, accessToken: 'token' }) },
    emit: (ch, p) => ch === 'toast' && /LIVE Studio|OBS/.test(p.text) && said.push(p.text),
    fetchFn: mockFetch([]),
    prepareFn: async () => ({ versionId: '1.21.4', javaPath: '/java/bin/java', javaMajor: 21 }),
    onAir: async () => runs,
    launchFn: async () => {
      child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.kill = () => child.emit('exit', null, 'SIGTERM');
      return child;
    },
  });
  const play = async (id) => {
    await s.launch(id);
    child.emit('exit', 0, null);
    await new Promise((r) => setTimeout(r, 20));
    return said.length;
  };
  const make = (name, mcVersion = '1.21.4') => s.instances.create({ name, mcVersion, loader: 'vanilla' }).id;
  const [a, b, c, d] = [make('A'), make('B'), make('C'), make('D', '26.4.1')];
  assert.equal(await play(a), 0, 'a game in a window hides nothing');
  s.settings.set({ resolution: { width: 1280, height: 720, fullscreen: true } });
  assert.equal(await play(a), 1);
  assert.match(said[0], /^Działa TikTok LIVE Studio, a w tej instancji nie ma Hammer Client – na pełnym ekranie gra zasłoni okno czatu/);
  assert.equal(await play(a), 1, 'once per instance');
  assert.equal(await play(d), 1, 'from 26.3 on the game’s own full screen has no frame');
  runs = null;
  assert.equal(await play(b), 1, 'nobody goes live');
  runs = 'OBS Studio';
  s.settings.set({ borderless: { on: false, never: true } });
  assert.equal(await play(b), 1, '„Nigdy”: they know');
  s.settings.set({ borderless: { on: false } });
  assert.equal(await play(c), 2);
});

/** A launcher with a game that starts at once; `live` is the program that runs, `asked` how often anybody looked. */
function streamer({ clientDir = null, every = 25 } = {}) {
  const gracz = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
  const now = { live: null, asked: 0, child: null, toasts: [], notes: [] };
  const services = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', server: { address: '' } },
    accounts: { list: () => [gracz], launchAuth: async () => ({ ...gracz, accessToken: 'token' }) },
    emit: (ch, p) => (ch === 'toast' && /LIVE Studio|OBS/.test(p.text) && now.toasts.push(p.text), ch === 'game:live' && now.notes.push(p)),
    fetchFn: mockFetch([]),
    clientDir,
    prepareFn: async () => ({ versionId: '1.21.4', javaPath: '/java/bin/java', javaMajor: 21 }),
    onAir: async () => ((now.asked += 1), now.live),
    airEvery: every,
    launchFn: async () => {
      now.child = new EventEmitter();
      now.child.stdout = new EventEmitter();
      now.child.kill = () => now.child.emit('exit', null, 'SIGTERM');
      return now.child;
    },
  });
  services.settings.set({ resolution: { width: 1280, height: 720, fullscreen: true } });
  return { services, now };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(15)) if (what()) return true;
  return what();
}

test('Minecraft first, the live program afterwards: found while the game runs, told to the game and above every window – once', async () => {
  const clientDir = tmpDir('hammer-client');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '4.0.1', jars: [{ file: 'x.jar', minecraft: ['1.21.4'], java: 21 }] }));
  fs.writeFileSync(path.join(clientDir, 'x.jar'), 'jar');
  const { services: s, now } = streamer({ clientDir });
  s.settings.set({ borderless: { on: false } }); // the switch of 2.1.2, tried and put back
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.4', loader: 'fabric' });
  fs.writeFileSync(path.join(i.dir, 'mods', 'fabric-api-0.119.0+1.21.4.jar'), 'api');
  const live = () => JSON.parse(fs.readFileSync(path.join(i.dir, 'config', 'hammerclient-launcher.json'), 'utf8')).live === true;
  await s.launch(i.id);
  await until(() => now.asked > 3);
  assert.deepEqual([live(), now.toasts.length, now.notes.length], [false, 0, 0], 'nobody goes live yet');
  now.live = 'TikTok LIVE Studio';
  assert.equal(await until(live), true, 'the running game hears about it');
  assert.equal(now.toasts.length, 1);
  assert.match(now.toasts[0], /^Działa TikTok LIVE Studio, więc pełny ekran gry będzie bez ramki/);
  assert.deepEqual(now.notes, [{ hides: false }]);
  const { asked } = now;
  await wait(150);
  assert.equal(now.asked, asked, 'known: nobody looks any more');
  now.child.emit('exit', 0, null);
});

test('… and a game without Hammer Client: why the chat will be gone is said above it, once; after the game nobody looks', async () => {
  const { services: s, now } = streamer();
  const i = s.instances.create({ name: 'A', mcVersion: '1.21.4', loader: 'vanilla' });
  await s.launch(i.id);
  await until(() => now.asked > 3);
  assert.deepEqual([now.toasts.length, now.notes.length], [0, 0]);
  now.live = 'OBS Studio';
  assert.equal(await until(() => now.notes.length > 0), true);
  await wait(150);
  assert.deepEqual([now.toasts.length, now.notes], [1, [{ hides: true }]]);
  assert.match(now.toasts[0], /^Działa OBS Studio, a w tej instancji nie ma Hammer Client/);
  now.child.emit('exit', 0, null);
  await wait(60);
  const { asked } = now;
  await wait(150);
  assert.equal(now.asked, asked);
});

test('how often it is looked for: the player is hardly back in the game before it is known', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'services.js'), 'utf8');
  assert.match(src, /airEvery = 20_000/);
  // said above the game too, and without a sound: it would be heard on the live
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /channel === 'game:live'\) liveNote\(payload\)/);
  assert.match(main, /kind: 'live', sound: false/);
});
