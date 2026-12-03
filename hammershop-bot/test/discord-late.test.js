'use strict';

// Discord cannot be reached when the bot starts (its outage, the hosting's network): the website and the launcher's
// backend start anyway – pages, news, updates, the installer. What needs Discord says so, nothing crashes; when Discord
// comes back the same server carries on with it.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { Client } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hooks = require('../src/lib/hooks');
const website = require('../src/features/website');
const webAuth = require('../src/web/discord');
const releases = require('../src/web/releases');

const FILE = 'Hammer-Launcher-Setup-2.11.6.exe';
let fakes;
let base;
const offline = new Client({ intents: [] }); // never logged in: no guilds, no user, not ready

test.before(async () => {
  fakes = await startFakes();
  useFakes(env, fakes.base, 'http://127.0.0.1', { port: 0, clientId: '' });
  await hooks.emit('discordLate', offline);
  const server = website._server();
  assert.ok(server, 'the site started without Discord');
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  server.unref();
  base = `http://127.0.0.1:${server.address().port}`;
  env.web.publicUrl = base;
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf(FILE), crypto.randomBytes(2048));
  await releases.publish({ version: '2.11.6', file: FILE, notes: 'Premiera!' });
});
test.after(() => {
  website.stop();
  fakes?.server.close();
  offline.destroy().catch(() => null);
});

const get = (p, options = {}) => fetch(`${base}${p}`, { redirect: 'manual', ...options });

test('without Discord: pages, the news, updates and the installer are served; nothing answers 500', async () => {
  assert.equal(offline.isReady(), false);
  for (const p of ['/', '/hammer-plus', '/partnerzy', '/kontakt', '/admin', '/api/launcher/health', '/api/launcher/news', '/api/launcher/featured', '/api/launcher/capes?ids=8667ba71b85a4004af54457a9734eed7', '/api/shop/health', '/api/shop/store', '/api/shop/session', '/api/shop/plus', '/api/shop/referrals', '/updates/latest.yml', '/sitemap.xml', '/robots.txt']) {
    const res = await get(p);
    assert.ok(res.status < 500 && res.status !== 404, `${p} → ${res.status}`);
    await res.arrayBuffer();
  }
  const news = await (await get('/api/launcher/news')).json();
  assert.equal(news.release.version, '2.11.6');
  // No application id yet (it comes from the bot once it is in) → no Discord sign-in → the installer straight away.
  const dl = await get('/download');
  assert.match(dl.headers.get('location'), new RegExp(`^/updates/_v/[0-9a-f]{16}/${FILE}$`));
  assert.equal((await get(dl.headers.get('location'))).status, 200);
  const session = await (await get('/api/shop/session')).json();
  assert.equal(session.user, null);
});

test('Discord comes back: the same site carries on with it – the sign-in is offered again', async () => {
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  const server = website._server();
  await hooks.emit('ready', guild.client);
  assert.equal(website._server(), server, 'not a second server');
  assert.equal(website.guildOf()?.id, guild.id);
  assert.ok(webAuth.clientId(), 'the bot\'s application id is known');
  const dl = await get('/download');
  assert.match(dl.headers.get('location'), /\/discord\/authorize\?/);
});
