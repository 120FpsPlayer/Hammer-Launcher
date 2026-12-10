'use strict';

/* Skróty (src/main/shortcuts.js): „Skrót na pulpicie” and the Jump List start the launcher with its own switches –
   read only before the "--" of a hammer:// link, so nothing in a web link can start a game. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { shortcutFromArgs, shortcutArgs, joinArgs, launchTarget, shortcutName, jumpList, rememberServer } = require('../src/main/shortcuts');
const { sanitize, cleanRecentServers, DEFAULT_SETTINGS } = require('../src/main/settings');

test('shortcutFromArgs: the switches of a shortcut, checked', () => {
  assert.deepEqual(shortcutFromArgs(['C:\\Hammer Launcher.exe', '--hammer-play=survival']), { instanceId: 'survival', server: null });
  assert.deepEqual(shortcutFromArgs(['electron', 'app', '--hammer-play=survival', '--hammer-server=MC.Example.net:25566']), { instanceId: 'survival', server: 'mc.example.net:25566' });
  assert.deepEqual(shortcutFromArgs(['x', '"--hammer-play=survival"'.replace(/"/g, ''), '--hammer-server="mc.example.net"']), { instanceId: 'survival', server: 'mc.example.net' });
  assert.equal(shortcutFromArgs(['x']), null);
  assert.equal(shortcutFromArgs(['x', '--background']), null);
  assert.equal(shortcutFromArgs(['x', '--hammer-play=../../etc']), null, 'only an instance id');
  assert.equal(shortcutFromArgs(['x', '--hammer-play=']), null);
  assert.deepEqual(shortcutFromArgs(['x', '--hammer-play=a', '--hammer-server=evil host;rm']), { instanceId: 'a', server: null }, 'a broken address is dropped');
  assert.equal(shortcutFromArgs(null), null);
});

test('shortcutFromArgs: nothing after "--" counts – a hammer:// link can never start a game', () => {
  assert.equal(shortcutFromArgs(['exe', '--', '--hammer-play=survival']), null);
  assert.equal(shortcutFromArgs(['exe', '--', 'hammer://join?x=1 --hammer-play=survival']), null);
  assert.deepEqual(shortcutFromArgs(['exe', '--hammer-play=a', '--', '--hammer-server=mc.example.net']), { instanceId: 'a', server: null });
});

test('shortcutArgs / joinArgs: the switches for a shortcut, one Windows command line', () => {
  assert.deepEqual(shortcutArgs('survival'), ['--hammer-play=survival']);
  assert.deepEqual(shortcutArgs('survival', 'MC.example.net'), ['--hammer-play=survival', '--hammer-server=mc.example.net']);
  assert.throws(() => shortcutArgs('../x'), /Nie ma takiej instancji/);
  assert.throws(() => shortcutArgs('a', 'bad host'), /Nieprawidłowy adres/);
  assert.equal(joinArgs(['C:\\Program Files\\app', '--hammer-play=a']), '"C:\\Program Files\\app" --hammer-play=a');
  // round trip through the parser
  assert.deepEqual(shortcutFromArgs(['exe', ...shortcutArgs('pvp-1', 'play.example.org:25565')]), { instanceId: 'pvp-1', server: 'play.example.org:25565' });
});

test('launchTarget: the installed exe, the portable file the player keeps, Electron with the app folder in development', () => {
  assert.deepEqual(launchTarget({ execPath: 'C:\\L\\Hammer Launcher.exe' }), { target: 'C:\\L\\Hammer Launcher.exe', args: [] });
  assert.deepEqual(launchTarget({ execPath: 'C:\\Temp\\x.exe', portable: 'D:\\Hammer.exe' }), { target: 'D:\\Hammer.exe', args: [] });
  assert.deepEqual(launchTarget({ execPath: 'electron.exe', defaultApp: true, appPath: 'C:\\dev\\launcher' }), { target: 'electron.exe', args: ['C:\\dev\\launcher'] });
});

test('shortcutName: a file name Windows accepts', () => {
  assert.equal(shortcutName('Survival'), 'Survival – Hammer Launcher.lnk');
  assert.equal(shortcutName('PvP: 1.8 / "best"?'), 'PvP 1.8 best – Hammer Launcher.lnk');
  assert.equal(shortcutName('...'), 'Minecraft – Hammer Launcher.lnk');
  assert.equal(shortcutName('con'), 'con gra – Hammer Launcher.lnk');
  assert.ok(shortcutName('x'.repeat(200)).length < 90);
});

test('jumpList: „Graj” with the instances played last, „Dołącz” with the servers joined last', () => {
  const instances = [
    { id: 'old', name: 'Stara', mcVersion: '1.20.1', lastPlayed: 10 },
    { id: 'new', name: 'Nowa', mcVersion: '1.21.4', lastPlayed: 50 },
    { id: 'never', name: 'Nigdy', mcVersion: '1.21.4', lastPlayed: null },
    { id: 'copying', name: 'Kopia', mcVersion: '1.21.4', lastPlayed: 99, pending: 'copy' },
  ];
  const recentServers = [
    { instance: 'new', address: 'mc.example.net', at: 3 },
    { instance: 'gone', address: 'play.example.org', at: 2 },
  ];
  const list = jumpList({ instances, recentServers, target: 'C:\\L\\Hammer.exe', baseArgs: [], icon: 'C:\\L\\Hammer.exe', serverName: (i, a) => (a === 'mc.example.net' ? 'Mój serwer' : null), T: (t) => `[${t}]` });
  assert.equal(list.length, 2);
  assert.equal(list[0].name, '[Graj]');
  assert.deepEqual(list[0].items.map((i) => i.title), ['Nowa', 'Stara', 'Nigdy'], 'played last first, never played after, no unfinished copy');
  assert.equal(list[0].items[0].args, '--hammer-play=new');
  assert.equal(list[0].items[0].program, 'C:\\L\\Hammer.exe');
  assert.equal(list[0].items[0].iconIndex, 0);
  assert.match(list[0].items[0].description, /^\[Uruchom grę\]: Nowa \(Minecraft 1\.21\.4\)$/);
  assert.equal(list[1].name, '[Dołącz]');
  assert.equal(list[1].items.length, 1, 'a server of a removed instance is left out');
  assert.equal(list[1].items[0].title, 'Mój serwer');
  assert.equal(list[1].items[0].args, '--hammer-play=new --hammer-server=mc.example.net');
  // development: Electron gets the app folder first
  assert.equal(jumpList({ instances, target: 'electron', baseArgs: ['C:\\dev app'] })[0].items[0].args, '"C:\\dev app" --hammer-play=new');
  assert.deepEqual(jumpList({ instances: [], target: 'x' }), []);
});

test('rememberServer and the recentServers setting: newest first, one per address, at most five, checked', () => {
  let list = [];
  for (const [i, address] of ['a.example.net', 'b.example.net', 'A.example.net', 'c.example.net', 'd.example.net', 'e.example.net', 'f.example.net'].entries()) list = rememberServer(list, { instance: 'inst', address, at: i + 1 });
  assert.deepEqual(list.map((s) => s.address), ['f.example.net', 'e.example.net', 'd.example.net', 'c.example.net', 'a.example.net']);
  assert.equal(rememberServer(list, { instance: '../x', address: 'z.example.net' }), list, 'a broken entry changes nothing');
  assert.deepEqual(DEFAULT_SETTINGS.recentServers, []);
  const clean = sanitize({ recentServers: [{ instance: 'a', address: 'MC.Example.net:25565', at: 5 }, { instance: 'a', address: 'mc.example.net:25565', at: 4 }, { instance: 'BAD ID', address: 'x.net' }, { instance: 'b', address: 'evil host' }, 'junk', { instance: 'c', address: 'ok.net', at: -1 }] }).recentServers;
  assert.deepEqual(clean, [{ instance: 'a', address: 'mc.example.net:25565', at: 5 }, { instance: 'c', address: 'ok.net', at: 0 }]);
  assert.deepEqual(cleanRecentServers('nonsense'), []);
  assert.equal(cleanRecentServers(Array.from({ length: 20 }, (_, i) => ({ instance: 'a', address: `s${i}.net`, at: i }))).length, 5);
});
