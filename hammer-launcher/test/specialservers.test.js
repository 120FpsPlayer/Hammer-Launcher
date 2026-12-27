'use strict';

// „Serwer specjalny” on the server list inside the game (src/main/specialservers.js): added once per instance before a
// start, never again after the player deleted it, and never in the way of a start.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { tmpDir, mockFetch } = require('./helpers');
const { createServices } = require('../src/main/services');
const { createSpecialServers, FILE } = require('../src/main/specialservers');
const serverList = require('../src/main/servers');

const GOLD = { id: 'zloty', name: 'Złota Kraina', address: 'mc.zlota.pl', special: true };
const PLAIN = { id: 'zwykly', name: 'Zwykły', address: 'mc.zwykly.pl' };
const at = (dir) => serverList.list({ dir }).map((s) => s.address);

test('added once: not twice, not again after the player deleted it – in any instance', () => {
  const root = tmpDir();
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, dir: tmpDir() }));
  let on = true;
  const special = createSpecialServers({ root, serverList, on: () => on });
  serverList.add(a, { name: 'Mój', address: 'moj.example.pl' });
  assert.deepEqual(special.before(a, [GOLD, PLAIN]), ['Złota Kraina'], 'only the special one');
  assert.deepEqual(at(a.dir), ['moj.example.pl', 'mc.zlota.pl'], 'under what the player has');
  assert.deepEqual(special.before(a, [GOLD, PLAIN]), []);
  assert.deepEqual(at(a.dir), ['moj.example.pl', 'mc.zlota.pl']);
  // One they have already is left as it is (whatever the case of its letters).
  serverList.add(b, { name: 'Moja nazwa', address: 'MC.Zlota.pl' });
  assert.deepEqual(special.before(b, [GOLD]), []);
  assert.deepEqual(serverList.list({ dir: b.dir }).map((s) => s.name), ['Moja nazwa']);
  // Deleted in one instance: not there again, and not in a new one either.
  serverList.remove(a, 1, 'mc.zlota.pl');
  assert.deepEqual(special.before(a, [GOLD]), []);
  assert.deepEqual(special.before(c, [GOLD]), []);
  assert.deepEqual([at(a.dir), at(c.dir)], [['moj.example.pl'], []]);
  // Another special server is another question; switched off in the settings – nothing.
  const other = { ...GOLD, name: 'Druga', address: 'mc.druga.pl' };
  on = false;
  assert.deepEqual(special.before(c, [other]), []);
  on = true;
  assert.deepEqual(special.before(c, [other, null, { special: true }]), ['Druga']);
  // A damaged file is an empty one.
  fs.writeFileSync(path.join(root, FILE), '{');
  assert.deepEqual(special.before(c, [other]), [], 'on the list already');
});

test('services: a start puts it on the list of the instance with a word to the player; a website that is away changes nothing', async () => {
  const play = async (featured) => {
    const events = [];
    let child = null;
    const s = createServices({
      root: tmpDir(),
      config: { brand: 'HammerShop', website: 'https://hammer.test', server: { address: '' } },
      accounts: { list: () => [{ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' }], launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: 'token' }) },
      emit: (channel, payload) => events.push({ channel, payload }),
      fetchFn: mockFetch(featured),
      prepareFn: async () => ({ versionId: '1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
      launchFn: async () => {
        child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.kill = () => child.emit('exit', null, 'SIGTERM');
        return child;
      },
    });
    const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'vanilla' });
    await s.launch(instance.id);
    child.emit('exit', 0, null);
    return { list: at(instance.dir), said: events.filter((e) => e.channel === 'toast' && /serwer partnera/.test(e.payload.text)).length };
  };
  assert.deepEqual(await play([{ match: /\/featured$/, json: { servers: [GOLD, PLAIN] } }]), { list: ['mc.zlota.pl'], said: 1 });
  assert.deepEqual(await play([{ match: /\/featured$/, status: 503, json: { error: 'x' } }]), { list: [], said: 0 });
});
