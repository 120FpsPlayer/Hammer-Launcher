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

test('without Discord what was paid is not lost: it waits while the bot does not know its server, then is handed out – and from db.json alone everybody keeps their Hammer+', async () => {
  const sessions = require('../src/web/launcherSession');
  const launcher = require('../src/web/launcher');
  const store = require('../src/web/store');
  const shop = require('../src/web/shop');
  const offers = require('../src/web/offers');
  const hp = require('../src/features/hammerplus');
  const { recheckOffers } = require('../src/web/server');
  const MC = { Steve: '8667ba71b85a4004af54457a9734eed7', Alex: '6ab4317889fd490597f60f67d9d76fd9', Jeb: '853c80ef3c3749fdaa49938b674adae6' };
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  launcher.setProfileFetch(async (url, { headers }) => {
    const nick = String(headers.authorization).replace('Bearer token-', '');
    return { ok: true, status: 200, json: async () => ({ id: MC[nick], name: nick }) };
  });
  store.setPlusPlans([{ id: 'p30', name: 'Hammer+ na 30 dni', days: 30, price: 1400 }]);
  const once = offers.add({ name: 'Pakiet', billing: 'once', price: 1999, plus: 'days', plusDays: 30, hammers: 500 }, '1', { currency: 'pln' });
  const club = offers.add({ name: 'Klub', billing: 'month', price: 999, plus: 'month', hammers: 200 }, '1', { currency: 'pln' });
  const ask = async (nick, method, p, body) => {
    const res = await fetch(`${base}/api/launcher/${p}`, { method, headers: { 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session, 'x-minecraft-token': `token-${nick}`, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    assert.equal(res.status, 200, `${p} → ${res.status}`);
    return res.json();
  };
  const buy = async (nick, what) => {
    const opened = await ask(nick, 'POST', 'shop/checkout', { consent: true, requestId: crypto.randomUUID(), ...what });
    fakes.pay(opened.url.split('/').pop());
    await ask(nick, 'GET', 'shop?check=1');
    return store.getOrder(opened.order);
  };
  const quiet = console.warn;
  console.warn = () => {};
  try {
    // The very first start, no GUILD_ID, nothing built: nobody knows whose server this is. Paid – and it waits.
    assert.equal(website.guildIdOf(), null);
    const plan = await buy('Steve', { plan: 'p30' });
    assert.deepEqual([plan.status, plan.delivered ?? false, plan.plus.waiting, plan.mails ?? null], ['paid', false, true, null]);
    assert.match(plan.delivery, /przyjdzie samo za kilka minut/);
    const pack = await buy('Alex', { offer: once.id });
    assert.deepEqual([pack.status, pack.offer.waiting, shop.balanceOf(MC.Alex)], ['paid', true, 0]);
    const sub = await buy('Jeb', { offer: club.id });
    assert.deepEqual([sub.status, shop.balanceOf(MC.Jeb)], ['paid', 0]);
    assert.equal(await website.deliverWaiting(), 0, 'still nobody knows');
    await recheckOffers();
    assert.equal(shop.balanceOf(MC.Alex), 0);

    // Without GUILD_ID the one server built here is it.
    db.setBuild('900000000000000001', { channels: {}, roles: {}, categories: {}, posts: {} });
    assert.equal(website.guildIdOf(), '900000000000000001');
    db.setBuild('900000000000000001', null);
    // The server is known (GUILD_ID in .env) – Discord itself still does not answer.
    env.web.guildId = '900000000000000001';
    assert.equal(offline.isReady(), false);
    assert.equal(await website.deliverWaiting(), 1);
    await recheckOffers();
    for (const nick of ['Steve', 'Alex', 'Jeb']) {
      const got = await ask(nick, 'GET', 'plus');
      assert.ok(got.code?.startsWith('HP1.'), `${nick}: ${JSON.stringify(got)}`);
      assert.equal((await ask(nick, 'GET', 'shop')).shop.plus, true, nick);
    }
    assert.deepEqual([shop.balanceOf(MC.Alex), shop.balanceOf(MC.Jeb)], [500, 200]);
    assert.deepEqual([store.getOrder(plan.id).delivered, store.getOrder(plan.id).plus.waiting], [true, undefined]);
    // Once: the next rounds add nothing.
    const before = hp.recent('900000000000000001', 99).length;
    assert.equal(await website.deliverWaiting(), 0);
    await recheckOffers();
    await recheckOffers(Date.now() + 7 * 3_600_000);
    assert.deepEqual([hp.recent('900000000000000001', 99).length, shop.balanceOf(MC.Alex), shop.balanceOf(MC.Jeb)], [before, 500, 200]);

    // A purchase made while Discord is away: straight through, on top of the days the account still has.
    const until = hp.runningUntil('900000000000000001', MC.Steve);
    const more = await buy('Steve', { plan: 'p30' });
    assert.equal(more.delivered, true);
    const longer = hp.runningUntil('900000000000000001', MC.Steve) - until;
    assert.ok(Math.abs(longer - 30 * 86_400) <= 1, `30 days on top: ${longer} s`); // (a second may tick over between the two)
  } finally {
    console.warn = quiet;
    launcher.setProfileFetch(null);
    env.web.guildId = null;
    for (const o of [once, club]) offers.remove(o.id);
  }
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
