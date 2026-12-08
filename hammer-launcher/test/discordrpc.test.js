'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { createPresence, frame, reader, userOf } = require('../src/main/discordrpc');
const { tmpDir } = require('./helpers');

/** A stand-in Discord on discord-ipc-0: answers the hello with READY (or refuses it) and keeps every command. */
async function fakeDiscord({ refuse = false, user = undefined } = {}) {
  const dir = tmpDir('ipc');
  const got = [];
  const server = net.createServer((c) => {
    c.on('data', reader((op, data) => {
      got.push({ op, data });
      if (op === 0) c.write(refuse ? frame(2, { code: 4000, message: 'Invalid Client ID' }) : frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, ...(user && { user }) } }));
    }));
  });
  await new Promise((resolve) => server.listen(path.join(dir, 'discord-ipc-0'), resolve));
  const before = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = dir;
  return { got, close: () => { process.env.XDG_RUNTIME_DIR = before; server.close(); } };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('Discord status: says hello with the application ID, waits for READY, then shows the activity and clears it', { skip: process.platform === 'win32' }, async () => {
  const discord = await fakeDiscord();
  try {
    const presence = createPresence('1570806668910927972');
    assert.equal(await presence.set({ details: 'Minecraft 1.21.1 · Fabric' }), true);
    await wait(50);
    assert.deepEqual(discord.got[0], { op: 0, data: { v: 1, client_id: '1570806668910927972' } });
    assert.equal(discord.got[1].data.cmd, 'SET_ACTIVITY');
    assert.deepEqual(discord.got[1].data.args, { pid: process.pid, activity: { details: 'Minecraft 1.21.1 · Fabric' } });
    await presence.clear();
    await wait(50);
    assert.deepEqual(discord.got[2].data.args, { pid: process.pid }, 'no activity = Discord takes the status away');
    presence.close();
  } finally {
    discord.close();
  }
});

test('Discord status: an application Discord refuses, no ID or no Discord at all – nothing breaks', { skip: process.platform === 'win32' }, async () => {
  const discord = await fakeDiscord({ refuse: true });
  try {
    assert.equal(await createPresence('123').set({ details: 'x' }), false);
    assert.equal(await createPresence('').set({ details: 'x' }), false);
  } finally {
    discord.close();
  }
  const before = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = tmpDir('none');
  try {
    assert.equal(await createPresence('1570806668910927972').set({ details: 'x' }), false);
  } finally {
    process.env.XDG_RUNTIME_DIR = before;
  }
});

test('Discord status: it belongs to the game\'s process, is sent again every minute while the game runs and is cleared for that process', { skip: process.platform === 'win32' }, async () => {
  const discord = await fakeDiscord();
  try {
    const presence = createPresence('1570806668910927972', { refreshMs: 40 });
    assert.equal(await presence.set({ details: 'Gra' }, { pid: 4242 }), true);
    await wait(130);
    const sets = discord.got.filter((g) => g.data?.cmd === 'SET_ACTIVITY');
    assert.ok(sets.length >= 3, `sent again while the game runs (${sets.length})`);
    assert.ok(sets.every((g) => g.data.args.pid === 4242 && g.data.args.activity?.details === 'Gra'), 'always for the game\'s process');
    // Another game (a new process): the old process's status goes first – only one of ours at a time.
    await presence.set({ details: 'Druga' }, { pid: 4343 });
    await wait(10);
    const tail = discord.got.slice(-2).map((g) => g.data.args);
    assert.deepEqual(tail, [{ pid: 4242 }, { pid: 4343, activity: { details: 'Druga' } }]);
    await presence.clear();
    await wait(100);
    const after = discord.got.length;
    assert.deepEqual(discord.got.at(-1).data.args, { pid: 4343 }, 'cleared for the process it was shown for');
    await wait(100);
    assert.equal(discord.got.length, after, 'nothing is sent again after it was cleared');
    presence.close();
  } finally {
    discord.close();
  }
});

test('whoami: the Discord account READY names – for the 💎 Hammer+ role; nothing without Discord', { skip: process.platform === 'win32' }, async () => {
  const discord = await fakeDiscord({ user: { id: '300000000000000042', username: 'kowal', global_name: 'Kowal ⚒', avatar: null } });
  try {
    const presence = createPresence('1570806668910927972');
    assert.deepEqual(await presence.whoami(), { id: '300000000000000042', name: 'Kowal ⚒' });
    assert.equal(discord.got.filter((g) => g.data?.cmd === 'SET_ACTIVITY').length, 0, 'asking sets no status');
    presence.close();
  } finally {
    discord.close();
  }
  const quiet = await fakeDiscord();
  try {
    const presence = createPresence('1570806668910927972');
    assert.equal(await presence.whoami(), null, 'READY without a user');
    presence.close();
  } finally {
    quiet.close();
  }
  assert.equal(await createPresence('').whoami(), null);
  assert.deepEqual(userOf({ id: '300000000000000043', username: 'gracz' }), { id: '300000000000000043', name: 'gracz' });
  assert.equal(userOf({ id: '12', username: 'x' }), null);
});
