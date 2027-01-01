'use strict';

/**
 * The same questions as a PLAYER's account asks them: a user without administrator rights (the workflow makes one and starts this as them).
 * Everything the app reads on its own has to work for them, and what it changes without asking too. The answer goes to a file: node check-player.js <file>
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sys = require('../src/main/sys');
const { createApp } = require('../src/main/app');

const out = { ok: [], bad: [], said: [] };
const ok = (name, cond, more = '') => (cond ? out.ok : out.bad).push(`${name}${more ? `  ${more}` : ''}`);
(async () => {
  ok('konto bez praw administratora', !(await sys.isAdmin()), os.userInfo().username);
  const access = { allowed: () => true, view: async () => ({ ok: true }), refresh: async () => ({ ok: true }), start: async () => {}, stop() {} };
  const app = createApp({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'hb-gracz-')), tool: 'brak', exe: 'none', parts: { access, bend: (f) => ({ ...f, gpus: ['a', 'b'], hagsCard: true, gameExes: ['C:\\Gry\\Żółw\\gra.exe'] }) } });
  const { facts: f } = await app.api.look();
  out.said.push(JSON.stringify({ os: f.os, cpu: f.cpu?.name, ram: f.ramGb, nic: f.nic && { card: f.nic.card, saving: f.nic.saving?.length, dns: f.nic.dns }, autotuning: f.autotuning, hvci: f.hvci, hagsOn: f.hagsOn, screens: f.screens.length }));
  ok('komputer', Boolean(f.os?.name && f.cpu?.name && f.ramGb));
  ok('karta sieciowa', Boolean(f.nic?.guid));
  const list = await app.api.tweaks();
  out.said.push(list.map((t) => `${t.id}:${t.fit ? 'nie' : t.unknown ? '???' : t.on ? 'wł' : 'wył'}`).join(' '));
  ok('każde ustawienie da się odczytać', list.every((t) => !t.unknown), list.filter((t) => t.unknown).map((t) => t.id).join());
  ok('zasady QoS', Array.isArray([(await sys.ps('qos', { do: 'read' })).exes ?? []].flat()));
  ok('DNS', !(await sys.ps('dns', { do: 'read', guid: f.nic.guid })).gone);
  const mine = list.filter((t) => t.scope === 'user' && !t.fit).map((t) => t.id);
  const a = await app.api.apply({ ids: mine });
  ok('ustawienia gracza włączają się bez pytania', a.failed.length === 0 && mine.every((id) => a.tweaks.find((t) => t.id === id).on), JSON.stringify(a.failed));
  const r = await app.api.revert({ ids: null });
  ok('i wracają', r.failed.length === 0 && r.history.ours.length === 0, JSON.stringify(r.failed));
})().catch((err) => out.bad.push(err.stack)).finally(() => {
  fs.writeFileSync(process.argv[2], JSON.stringify(out));
  process.exit(0);
});
