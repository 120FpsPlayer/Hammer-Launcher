'use strict';

// Bumps of the featured servers (src/features/featured.js – bump, launcherList): every 2 hours the next server of the
// round stands first in the launcher's „Polecane serwery”, so each one gets its time at the top.

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const featured = require('../src/features/featured');

const H = featured.BUMP_MS;
const T0 = 1_800_000_000_000 - (1_800_000_000_000 % H); // the start of a turn
/** A new server with its own guild list – the servers are added `gap` ms apart, so the round is the order of adding. */
function guildWith(names, { at = T0 - 30 * 86_400_000, gap = 60_000 } = {}) {
  const guild = new FakeGuild();
  db.guild(guild.id);
  for (const [i, name] of names.entries()) add(guild, name, at + i * gap);
  return guild;
}
function add(guild, name, addedAt) {
  const s = featured.add(guild.id, { name, address: `${name.toLowerCase()}.example.pl`, description: `Serwer ${name}.` });
  s.addedAt = addedAt; // (add() stamps Date.now() – the round needs fixed times here)
  return s;
}
const top = (guild, now) => featured.bump(guild.id, now)?.server.id ?? null;

test('bump: fewer than two servers – no turn, nothing marked, no times', () => {
  const guild = guildWith([]);
  assert.equal(featured.bump(guild.id, T0), null);
  assert.deepEqual(featured.launcherList(guild.id, T0), { servers: [], bumpedAt: null, nextBumpAt: null });
  add(guild, 'Alfa', T0);
  assert.equal(featured.bump(guild.id, T0), null);
  const one = featured.launcherList(guild.id, T0);
  assert.deepEqual([one.servers.map((s) => [s.id, s.bumped]), one.bumpedAt, one.nextBumpAt], [[['alfa', false]], null, null]);
  assert.equal(db.guild(guild.id).featuredBump, null, 'nothing kept');
});

test('bump: every 2 hours the next server of the round is on top – each one equally often, in the order of adding', () => {
  assert.equal(featured.BUMP_HOURS, 2);
  assert.equal(featured.BUMP_EVERY, 'co 2 godziny');
  const guild = guildWith(['Alfa', 'Beta', 'Gamma']);
  const first = top(guild, T0);
  const order = ['alfa', 'beta', 'gamma'];
  const start = order.indexOf(first);
  assert.equal(start, (T0 / H) % 3, 'the first turn starts where the slot number points – not always at the oldest server');
  // Within a turn it stays; at the next even UTC hour the next one comes – and the round goes on.
  assert.equal(top(guild, T0 + H - 1), first);
  const tops = [];
  for (let k = 0; k < 30; k += 1) tops.push(top(guild, T0 + k * H + 17 * 60_000));
  assert.deepEqual(tops.slice(0, 4), [0, 1, 2, 3].map((k) => order[(start + k) % 3]));
  for (const id of order) assert.equal(tops.filter((x) => x === id).length, 10, `${id}: 10 turns of 30`);
  assert.deepEqual(db.guild(guild.id).featuredBump, { id: tops.at(-1), addedAt: featured.find(guild.id, tops.at(-1)).addedAt, slot: T0 / H + 29 }, 'who is on top is kept in the database');
});

test('bump: the list for the launcher is the round from the server on top – bumped on it, the times of this turn and the next', () => {
  const guild = guildWith(['Alfa', 'Beta', 'Gamma', 'Delta']);
  db.guild(guild.id).featuredBump = { id: 'gamma', addedAt: featured.find(guild.id, 'gamma').addedAt, slot: T0 / H };
  const now = T0 + 25 * 60_000;
  const answer = featured.launcherList(guild.id, now);
  assert.deepEqual(answer.servers.map((s) => [s.id, s.bumped]), [['gamma', true], ['delta', false], ['alfa', false], ['beta', false]]);
  assert.equal(answer.bumpedAt, new Date(T0).toISOString());
  assert.equal(answer.nextBumpAt, new Date(T0 + H).toISOString());
  // Exactly the fields of the API, plus `bumped` – nothing about who added what.
  assert.deepEqual(Object.keys(answer.servers[0]), ['id', 'name', 'address', 'description', 'tags', 'icon', 'mc', 'loader', 'pack', 'bumped']);
  // The plain list (the panel, /featured, Hammer AI) keeps the order of adding.
  assert.deepEqual(featured.publicList(guild.id).map((s) => s.id), ['alfa', 'beta', 'gamma', 'delta']);
  assert.deepEqual(featured.launcherList(guild.id, T0 + H).servers.map((s) => s.id), ['delta', 'alfa', 'beta', 'gamma']);
});

test('bump: a server added later joins the end of the round and moves nobody; a removed one drops out', () => {
  const guild = guildWith(['Alfa', 'Beta', 'Gamma']);
  db.guild(guild.id).featuredBump = { id: 'beta', addedAt: featured.find(guild.id, 'beta').addedAt, slot: T0 / H };
  assert.equal(top(guild, T0), 'beta');
  add(guild, 'Delta', T0 + 5 * 60_000);
  assert.equal(top(guild, T0 + 10 * 60_000), 'beta', 'the new server changes nothing now');
  assert.deepEqual([1, 2, 3, 4].map((k) => top(guild, T0 + k * H)), ['gamma', 'delta', 'alfa', 'beta'], 'it waits for its turn after the others');
  // Removing a server that is not on top changes nothing either; its turn simply goes.
  featured.remove(guild.id, 'gamma');
  assert.equal(top(guild, T0 + 4 * H + 1), 'beta');
  assert.deepEqual([5, 6, 7].map((k) => top(guild, T0 + k * H)), ['delta', 'alfa', 'beta']);
});

test('bump: the server on top removed → the next one of the round takes over at once, and the round goes on from there', () => {
  const guild = guildWith(['Alfa', 'Beta', 'Gamma', 'Delta']);
  db.guild(guild.id).featuredBump = { id: 'beta', addedAt: featured.find(guild.id, 'beta').addedAt, slot: T0 / H };
  featured.remove(guild.id, 'beta');
  assert.equal(top(guild, T0 + 60_000), 'gamma');
  assert.equal(top(guild, T0 + H), 'delta');
  // The last one of the round removed while on top (and nobody asked for a few turns): the round starts again.
  const other = guildWith(['Alfa', 'Beta', 'Gamma']);
  db.guild(other.id).featuredBump = { id: 'gamma', addedAt: featured.find(other.id, 'gamma').addedAt, slot: T0 / H };
  featured.remove(other.id, 'gamma');
  assert.equal(top(other, T0 + 3 * H), 'alfa', '1 turn: alfa would have been next, then beta, alfa');
  // (asked three turns later: alfa at T0+H, beta at T0+2H, alfa at T0+3H)
});

test('bump: nobody asked for hours – the round has gone on all the same; a clock that went back changes nothing', () => {
  const guild = guildWith(['Alfa', 'Beta', 'Gamma']);
  db.guild(guild.id).featuredBump = { id: 'alfa', addedAt: featured.find(guild.id, 'alfa').addedAt, slot: T0 / H };
  assert.equal(top(guild, T0 + 7 * H + 1), 'beta', '7 turns later: alfa + 7 → beta');
  assert.equal(top(guild, T0 + 2 * H), 'beta', 'the clock went back: the same server, no turn backwards');
  assert.equal(db.guild(guild.id).featuredBump.slot, T0 / H + 7);
  assert.equal(top(guild, T0 + 8 * H), 'gamma');
  // A kept record that makes no sense starts the round afresh.
  db.guild(guild.id).featuredBump = { id: 'x', slot: 'nie' };
  assert.equal(top(guild, T0), ['alfa', 'beta', 'gamma'][(T0 / H) % 3]);
});

test('„Serwer specjalny”: always above the others, the turns go on under it', () => {
  const guild = guildWith(['Alfa', 'Beta', 'Gamma']);
  db.guild(guild.id).featuredBump = { id: 'alfa', addedAt: featured.find(guild.id, 'alfa').addedAt, slot: T0 / H };
  add(guild, 'Omega', T0 + 60_000);
  featured.update(guild.id, 'omega', { name: 'Omega', address: 'omega.example.pl', description: 'Serwer Omega.', special: true });
  for (let k = 0; k < 6; k += 1) {
    const { servers, bumpedAt } = featured.launcherList(guild.id, T0 + k * H + 5);
    assert.equal(servers[0].id, 'omega', `turn ${k}`);
    assert.deepEqual([servers[0].special, servers[0].bumped], [true, false]);
    assert.equal(servers[1].id, ['alfa', 'beta', 'gamma'][k % 3], 'the next one of the round is right under it');
    assert.deepEqual([servers[1].bumped, servers[1].special], [true, undefined]);
    assert.ok(bumpedAt);
  }
  // Two of them take the first place in turns; the others stay under both.
  add(guild, 'Sigma', T0 + 120_000);
  featured.update(guild.id, 'sigma', { name: 'Sigma', address: 'sigma.example.pl', description: 'Serwer Sigma.', special: true });
  const firsts = [0, 1, 2, 3].map((k) => featured.launcherList(guild.id, T0 + k * H).servers.slice(0, 2).map((s) => s.id));
  assert.notEqual(firsts[0][0], firsts[1][0]);
  assert.equal(firsts[0][0], firsts[2][0]);
  for (const two of firsts) assert.deepEqual([...two].sort(), ['omega', 'sigma']);
  // Taken off again: back in the round like everybody.
  for (const id of ['omega', 'sigma']) featured.update(guild.id, id, { name: id, address: `${id}.example.pl`, description: 'Znowu zwykły.' });
  assert.equal(featured.launcherList(guild.id, T0).servers.some((s) => s.special), false);
});

test('„Serwer specjalny” and a launcher from before it: the order as sent, nobody marked as bumped (it would put that one first)', () => {
  const guild = guildWith(['Alfa', 'Beta']);
  const plain = featured.launcherList(guild.id, T0, { knowsSpecial: false });
  assert.ok(plain.nextBumpAt, 'without a special server nothing changes for it');
  add(guild, 'Omega', T0 + 60_000).special = true;
  const old = featured.launcherList(guild.id, T0, { knowsSpecial: false });
  assert.deepEqual([old.servers[0].id, old.servers.some((s) => s.bumped), old.bumpedAt, old.nextBumpAt], ['omega', false, null, null]);
  assert.equal(featured.launcherList(guild.id, T0).servers[1].bumped, true);
  // One special and one other: nobody to take turns with, the special one is first all the same.
  const small = guildWith(['Alfa']);
  add(small, 'Omega', T0).special = true;
  assert.deepEqual(featured.launcherList(small.id, T0).servers.map((s) => s.id), ['omega', 'alfa']);
});
