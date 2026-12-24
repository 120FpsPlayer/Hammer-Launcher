'use strict';

/* Znajomi → „Dołącz do gry”: where a game is, read from its own log (src/main/gameplace.js), and what the window
   recommends for a friend in a game – the version, the instances in order (src/main/friendjoin.js). */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { parsePlace, createGamePlaces, isLocal } = require('../src/main/gameplace');
const { whereOf, gameOf, versionOfServer, rankInstances, loaderForNew } = require('../src/main/friendjoin');

test('parsePlace: the lines the game really writes – from 1.8.9 to 26.x', () => {
  assert.deepEqual(parsePlace('[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565'), { server: 'mc.hypixel.net' });
  assert.deepEqual(parsePlace('[14:05:12] [Server Connector #1/INFO] [minecraft/ConnectScreen]: Connecting to Play.Example.PL, 25570'), { server: 'play.example.pl:25570' }, 'Forge\'s header, another port');
  assert.deepEqual(parsePlace('[14:05:12] [Thread-5/INFO]: Connecting to 51.75.1.2, 25565'), { server: '51.75.1.2' }, '1.8.9 – an IP address');
  assert.deepEqual(parsePlace('\u001b[32m[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565\u001b[0m'), { server: 'mc.hypixel.net' }, 'colours of the console');
  assert.deepEqual(parsePlace('[14:07:40] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1'), { world: true });
  assert.deepEqual(parsePlace('[14:20:03] [Server thread/INFO]: Stopping server'), { left: true });
});

test('parsePlace: a home network has no address for friends; chat, junk and look-alikes are nothing', () => {
  for (const host of ['192.168.1.5', '10.0.0.2', '127.0.0.1', '172.20.1.1', '100.100.1.1', 'localhost', 'serwer.local', 'nas.lan']) {
    assert.deepEqual(parsePlace(`[14:05:12] [Server Connector #1/INFO]: Connecting to ${host}, 25565`), { server: null, port: 25565 }, host);
    assert.equal(isLocal(host), true, host);
  }
  assert.equal(isLocal('172.32.0.1'), false);
  assert.equal(isLocal('mc.example.pl'), false);
  for (const line of [
    '[14:06:00] [Render thread/INFO]: [CHAT] <Bob> Connecting to evil.example, 25565',
    '[14:06:00] [Render thread/INFO]: [System] [CHAT] [14:05:12] [Server Connector #1/INFO]: Connecting to evil.example, 25565',
    '<Bob> [14:05:12] [Server Connector #1/INFO]: Connecting to evil.example, 25565',
    '[14:05:12] [Server Connector #1/INFO]: Connecting to evil example, 25565',
    '[14:05:12] [Server Connector #1/INFO]: Connecting to evil.example, 99999',
    '[14:05:12] [Server Connector #1/INFO]: Connecting to -evil.example, 25565',
    '[14:05:12] [Server Connector #1/INFO]: Connecting to evil..example, 25565',
    `[14:05:12] [Server Connector #1/INFO]: Connecting to ${'a'.repeat(390)}.pl, 25565`,
    '[14:05:12] [Server Connector #1/INFO]: Connecting to mc.example.pl, 25565 and more',
    'Stopping server',
    '',
    null,
  ]) assert.equal(parsePlace(line), null, String(line).slice(0, 80));
});

test('createGamePlaces: per game – a server, a world, the menu again; FPS tests and continuation lines are left out', () => {
  const games = new EventEmitter();
  const changes = [];
  const places = createGamePlaces({ games, onChange: (id, place) => changes.push([id, place]) });
  const log = (instanceId, line, more = false) => games.emit('log', { instanceId, line, stream: 'stdout', ...(more ? { more } : {}) });
  games.emit('state', { instanceId: 'a', state: 'starting' });
  games.emit('state', { instanceId: 'bench', state: 'starting', benchmark: true });
  log('a', '[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565');
  log('bench', '[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565');
  log('nie-gra', '[14:05:12] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565');
  assert.deepEqual(places.get('a'), { kind: 'server', address: 'mc.hypixel.net' });
  assert.equal(places.get('bench'), null);
  assert.equal(places.get('nie-gra'), null);
  log('a', '[14:05:13] [Server Connector #1/INFO]: Connecting to mc.hypixel.net, 25565');
  assert.equal(changes.length, 1, 'the same place again is no change');
  log('a', '[14:06:01] [Render thread/INFO]: Connecting to evil.example, 25565', true);
  assert.equal(places.get('a').address, 'mc.hypixel.net', 'a continuation line never counts');
  log('a', '[14:20:03] [Server thread/INFO]: Stopping server');
  assert.equal(places.get('a').kind, 'server', 'a server is not left by a singleplayer world stopping');
  log('a', '[14:21:00] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1');
  assert.deepEqual(places.get('a'), { kind: 'world', address: null });
  log('a', '[14:30:00] [Server thread/INFO]: Stopping server');
  assert.equal(places.get('a'), null, 'back in the menu');
  log('a', '[14:31:00] [Server Connector #2/INFO]: Connecting to 192.168.0.10, 25565');
  assert.deepEqual(places.get('a'), { kind: 'server', address: null, port: 25565 });
  games.emit('state', { instanceId: 'a', state: 'exited', code: 0 });
  assert.equal(places.get('a'), null);
  log('a', '[14:32:00] [Server Connector #3/INFO]: Connecting to mc.hypixel.net, 25565');
  assert.equal(places.get('a'), null, 'nothing after the game closed');
  games.emit('state', { instanceId: 'a', state: 'starting' });
  assert.equal(places.get('a'), null, 'a new start begins in the menu');
  assert.deepEqual(changes.map(([id, p]) => [id, p?.kind ?? null, p?.address ?? null]), [['a', 'server', 'mc.hypixel.net'], ['a', 'world', null], ['a', null, null], ['a', 'server', null]]);
});

test('whereOf / gameOf: what a friend\'s launcher said – an older one says less', () => {
  assert.equal(whereOf({ hosting: { domain: 'x.e4mc.link' }, server: 'mc.example.pl' }), 'hosting');
  assert.equal(whereOf({ server: 'mc.example.pl', place: 'server' }), 'server');
  assert.equal(whereOf({ server: 'mc.example.pl' }), 'server', 'an older launcher: the server alone');
  assert.equal(whereOf({ place: 'world' }), 'world');
  assert.equal(whereOf({ place: 'hidden' }), 'hidden');
  assert.equal(whereOf({ place: 'server' }), 'unlisted');
  assert.equal(whereOf({ place: '' }), 'unknown');
  assert.equal(whereOf(null), 'unknown');
  assert.deepEqual(gameOf({ version: '1.21.8', loader: 'fabric' }), { mc: '1.21.8', loader: 'fabric' });
  assert.deepEqual(gameOf({ version: '', loader: '', hosting: { mc: '1.21.1', loader: 'neoforge' } }), { mc: '1.21.1', loader: 'neoforge' }, 'a hosted world names its game');
  assert.deepEqual(gameOf({ version: '1.21<b>', loader: 'minecraft' }), { mc: null, loader: null });
  assert.deepEqual(gameOf({}), { mc: null, loader: null });
});

test('versionOfServer: one real version in the ping answer – never a guess from a range', () => {
  const known = new Set(['26.4.1', '26.4', '1.21.8', '1.21.4', '1.21.1', '1.21', '1.20.1', '1.8.9', '1.8']);
  assert.equal(versionOfServer('Paper 1.21.8', known), '1.21.8');
  assert.equal(versionOfServer('1.21.4', known), '1.21.4');
  assert.equal(versionOfServer('Velocity 3.4.0-SNAPSHOT (1.21.1)', known), '1.21.1', 'the proxy\'s own version is not a Minecraft one');
  assert.equal(versionOfServer('26.4.1', [...known]), '26.4.1', 'an array works too');
  assert.equal(versionOfServer('Requires MC 1.8 / 1.21', known), null, 'two versions: none');
  assert.equal(versionOfServer('BungeeCord 1.8.x-1.21.x', known), null);
  assert.equal(versionOfServer('Spigot 1.99.9', known), null, 'no such version');
  assert.equal(versionOfServer('Paper 1.21.8 1.21.8', known), '1.21.8', 'the same one twice is one');
  assert.equal(versionOfServer('', known), null);
  assert.equal(versionOfServer(null, known), null);
  // without the version list: only what looks like a release
  assert.equal(versionOfServer('Paper 1.21.8'), '1.21.8');
  assert.equal(versionOfServer('26.4'), '26.4');
  assert.equal(versionOfServer('Waterfall 3.4'), null);
});

test('rankInstances: the friend\'s version first (its loader before others), then the rest by last played; no version – the selected first', () => {
  const list = [
    { id: 'pvp', name: 'PvP', mcVersion: '1.8.9', loader: 'vanilla', lastPlayed: 50 },
    { id: 'vanilla', name: 'Czysta', mcVersion: '1.21.8', loader: 'vanilla', lastPlayed: 90 },
    { id: 'fabric', name: 'Hammer', mcVersion: '1.21.8', loader: 'fabric', lastPlayed: 10 },
    { id: 'old', name: 'Stara', mcVersion: '1.21.1', loader: 'fabric', lastPlayed: 80 },
    { id: 'abc', name: 'Ala', mcVersion: '1.21.1', loader: 'quilt' },
  ];
  const ranked = rankInstances(list, { mc: '1.21.8', loader: 'fabric' });
  assert.deepEqual(ranked.map((r) => [r.instance.id, r.match]), [['fabric', 'same'], ['vanilla', 'same'], ['old', 'other'], ['pvp', 'other'], ['abc', 'other']]);
  assert.deepEqual(rankInstances(list, { mc: null }, { selected: 'pvp' }).map((r) => [r.instance.id, r.match]), [['pvp', 'unknown'], ['vanilla', 'unknown'], ['old', 'unknown'], ['fabric', 'unknown'], ['abc', 'unknown']]);
  assert.deepEqual(rankInstances(null, { mc: '1.21.8' }), []);
});

test('loaderForNew: a modded friend\'s own loader, else the usual Fabric', () => {
  assert.deepEqual(['forge', 'neoforge', 'quilt', 'fabric', 'vanilla', null, 'hack'].map(loaderForNew), ['forge', 'neoforge', 'quilt', null, null, null, null]);
});
