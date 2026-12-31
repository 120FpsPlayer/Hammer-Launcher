'use strict';

// The Hammer Launcher server (BOT_PROFILE=launcher): the stat channels without „Gra teraz” (the players-now number is
// the admin panel's now – over real HTTP against a local copy of the website), and the channels that are gone –
// „Gra teraz” and #🗺️ plany – deleted once at the next start and by /zbuduj tylko:update on an older server.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { openTab } = require('./helpers/panelNav');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { ChannelType } = require('discord.js');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { CATEGORIES } = require('../src/builder/layout');
const { env } = require('../src/env');
const stats = require('../src/features/stats');
const roadmapFeature = require('../src/features/roadmap');
/** Who plays right now – the admin panel's number (src/web/launcher.js), no longer a Discord stat. */
const playingNow = () => require('../src/web/launcher').onlineNow();
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const pages = require('../src/web/pages');
const { createWebServer } = require('../src/web/server');
const handle = require('../src/handlers/interactions');
const commands = require('../src/commands')();

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000501', username: 'devka', global_name: 'Devka', avatar: null };
const MEMBER = { id: '300000000000000502', username: 'gracz', global_name: 'Gracz', avatar: null };

let fakes;
let site;
let base;
let guild;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]); // one of the bot's admins
  guild.addMember(MEMBER.id, [db.roleId(guild.id, 'member')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    level: website.panelLevel, announce: website.announce, log: website.panelLog,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, admin: ADMIN, member: MEMBER })) sids[name] = await signIn(user);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

let ip = 0;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
/** → { status, body }. who: 'owner' | 'admin' | 'member' | null. */
async function call(method, pathname, { who = 'admin', body, origin = base } = {}) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      'x-forwarded-for': `10.88.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(who && { cookie: sids[who] }),
      ...(origin && method !== 'GET' && { origin }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const channel = (key, g = guild) => g.channels.cache.get(db.channelId(g.id, key));
/** Channels of a category from the top down, by layout key. */
function order(g, catKey) {
  const keyOf = Object.fromEntries(Object.entries(db.build(g.id).channels).map(([k, id]) => [id, k]));
  const parent = db.build(g.id).categories[catKey];
  return [...g.channels.cache.values()].filter((c) => c.parentId === parent).sort((a, b) => a.position - b.position).map((c) => keyOf[c.id] ?? c.name);
}
const uuid4 = () => crypto.randomUUID().replace(/-/g, '');
/** n accounts say "I am playing on a server with Hammer Client" – like the in-game client every 90 s. */
async function playing(n) {
  for (let i = 0; i < n; i += 1) {
    const res = await fetch(`${base}/api/launcher/presence`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': 'HammerClient/2.5.2', 'x-forwarded-for': `10.99.0.${++ip % 250}` }, body: JSON.stringify({ me: uuid4(), uuids: [] }) });
    assert.equal(res.status, 200);
  }
}

test('layout: no „Gra teraz” among the stats and no #🗺️ plany any more – on a fresh server and in the channel guide', () => {
  assert.deepEqual(CATEGORIES.find((c) => c.key === 'catStats').channels.map((c) => c.key), ['statMembers', 'statVersion', 'statDownloads']);
  assert.deepEqual(order(guild, 'catStats'), ['statMembers', 'statVersion', 'statDownloads']);
  assert.equal(stats.STAT_NAMES.statPlaying, undefined);
  assert.deepEqual(order(guild, 'catLauncher'), ['launcher', 'updates', 'news', 'plus', 'offers', 'events', 'faq', 'status']);
  assert.equal(db.channelId(guild.id, 'roadmap'), null);
  assert.equal([...guild.channels.cache.values()].some((c) => /plany/.test(c.name)), false);
  assert.deepEqual(db.panels(guild.id, 'roadmap'), []);
  assert.equal(db.build(guild.id).posts.roadmap, undefined);
  const guide = channel('information').messageList.map((m) => textOf(m.body)).join('\n');
  assert.doesNotMatch(guide, /plany|nad czym pracujemy/i);
  assert.match(guide, /nowe wersje i lista zmian/);
});

test('the admin panel has no „Plany” tab (launcher and shop) and no roadmap API', async () => {
  const html = pages.forProfile(fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'admin.html'), 'utf8'));
  assert.doesNotMatch(html, /data-tab="plany"|id="tab-plany"|#plany/);
  assert.match(html, /data-tab="partnerstwa"/, 'the launcher\'s other tabs stay');
  const script = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'admin.js'), 'utf8');
  assert.doesNotMatch(script, /roadmap|tab-plany/);
  for (const [method, route] of [['GET', 'roadmap'], ['POST', 'roadmap'], ['POST', 'roadmap/publish']]) {
    const r = await call(method, `/api/admin/${route}`, { who: 'owner', body: method === 'GET' ? undefined : { section: 'now', title: 'x' } });
    assert.equal(r.status, 404, `${method} ${route}`);
  }
  const out = spawnSync(process.execPath, ['-e', `
    require('./test/helpers/setup');
    const keys = require('./src/builder/layout').CATEGORIES.flatMap((c) => c.channels.map((ch) => ch.key));
    const html = require('./src/web/pages').forProfile(require('node:fs').readFileSync('web/public/admin.html', 'utf8'));
    console.log(JSON.stringify({ keys, tab: html.includes('data-tab="plany"'), section: html.includes('id="tab-plany"'), hints: require('./src/lib/config').chatHints.enabled }));
  `], { cwd: path.join(__dirname, '..'), env: { ...process.env, HS_TEST_PROFILE: 'shop' }, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  const shop = JSON.parse(out.stdout.trim().split('\n').at(-1));
  assert.ok(shop.keys.includes('statMembers') && shop.keys.includes('chat'), 'the shop layout');
  assert.ok(!shop.keys.includes('statPlaying') && !shop.keys.includes('roadmap'));
  assert.deepEqual([shop.tab, shop.section, shop.hints], [false, false, false]);
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();

test('the panel in a real browser: no „Plany” tab, the other tabs work – on a computer and on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 404, body: '' }));
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.95.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#plany`); // an old bookmark: the panel opens on its first tab
      await page.locator('#panel').waitFor();
      const tabs = await page.locator('.tabs button').allTextContents();
      assert.ok(tabs.length > 5 && !tabs.some((t) => /Plany/.test(t)), tabs.join(' · '));
      assert.equal(await page.locator('#tab-plany').count(), 0);
      assert.equal(await page.locator('section.tab:not([hidden])').count(), 1, 'one tab shown');
      for (const tab of ['ogloszenia', 'komunikat', 'partnerstwa']) {
        await openTab(page, tab);
        assert.equal(await page.locator(`#tab-${tab}`).isVisible(), true, tab);
      }
      await openTab(page, 'ogloszenia');
      if (shots) await page.screenshot({ path: `${shots}/panel-bez-planow-${w}.png`, fullPage: w > 500 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'nothing wider than the screen');
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('„Gra teraz” is gone: the channel the bot made for it is deleted at the next start, once – nothing else is touched', async () => {
  const cat = guild.channels.cache.get(db.build(guild.id).categories.catStats);
  const old = await guild.channels.create({ name: '🕹️・Gra teraz: 7', type: ChannelType.GuildVoice, parent: cat.id });
  const mine = await guild.channels.create({ name: '🕹️・Gra teraz: 7', type: ChannelType.GuildVoice, parent: cat.id }); // the owner's own copy
  db.setBuild(guild.id, { ...db.build(guild.id), channels: { ...db.build(guild.id).channels, statPlaying: old.id } });
  const before = guild.channels.cache.size;
  await stats.removeRetiredStats(guild.client);
  assert.equal(guild.channels.cache.has(old.id), false, 'deleted');
  assert.equal(guild.channels.cache.has(mine.id), true, 'a channel the bot does not remember stays');
  assert.equal(guild.channels.cache.size, before - 1);
  assert.equal(db.channelId(guild.id, 'statPlaying'), null, 'forgotten');
  assert.ok(db.channelId(guild.id, 'statDownloads'), 'the other stats stay');
  // Already deleted by hand: only forgotten. The next start finds nothing to do.
  db.setBuild(guild.id, { ...db.build(guild.id), channels: { ...db.build(guild.id).channels, statPlaying: '999999999999999999' } });
  await stats.removeRetiredStats(guild.client);
  assert.equal(db.channelId(guild.id, 'statPlaying'), null);
  await stats.removeRetiredStats(guild.client);
  assert.equal(guild.channels.cache.size, before - 1);
  await mine.delete();
  // The stat names have no „Gra teraz” – the 10-minute update never brings it back.
  assert.equal(stats.statNames(guild).statPlaying, undefined);
});

/** A launcher says a game runs (or ended) – PUT playing with its random session id. */
async function report(session, playing = true, from = `10.98.0.${++ip % 250}`, agent = 'Hammer-Launcher/1.0.1 (hammershop.pl)') {
  return fetch(`${base}/api/launcher/playing`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-forwarded-for': from, ...(agent && { 'user-agent': agent }) }, body: JSON.stringify({ session, playing }) });
}

test('the players-now number counts the games launchers report – singleplayer and vanilla too – and Hammer Client players from older launchers, never both twice', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60 * 60_000 }); // everybody from the test above is gone
  assert.equal(playingNow(), 0);
  const a = crypto.randomUUID();
  const b = crypto.randomUUID();
  const homeA = '10.98.1.1'; // each launcher reports from its own home, every two minutes from the same one
  const homeB = '10.98.1.2';
  assert.equal((await report(a, true, homeA)).status, 200);
  assert.equal((await report(b, true, homeB)).status, 200);
  assert.equal((await report(a, true, homeA)).status, 200, 'the same game again (every two minutes) – still one');
  assert.equal(playingNow(), 2);
  // Two Hammer Client players on a server: they are launcher games too – the larger number counts, not the sum.
  await playing(2);
  assert.equal(playingNow(), 4, 'from two other homes here (the test sends each from its own address)');
  t.mock.timers.tick(5 * 60_000 + 1000);
  await report(a, true, homeA);
  await report(b, true, homeB);
  await fetch(`${base}/api/launcher/presence`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': 'HammerClient/2.5.2', 'x-forwarded-for': homeA }, body: JSON.stringify({ me: uuid4(), uuids: [] }) });
  assert.equal(playingNow(), 2, 'a Hammer Client player in a home whose launcher reports the game: one, not two');
  // A game ends: the launcher says so at once.
  t.mock.timers.tick(5 * 60_000 + 1000);
  assert.equal(playingNow(), 0, 'nobody said anything for 5 minutes');
  await report(a, true, homeA);
  await report(b, true, homeB);
  assert.equal(playingNow(), 2);
  assert.equal((await report(b, false, homeB)).status, 200);
  assert.equal(playingNow(), 1);
  // Only a random id goes in – nothing else is accepted, and one address cannot report a crowd.
  for (const bad of ['', 'krótkie', 'a'.repeat(65), 'zła spacja w środku ok', null, 12]) assert.equal((await report(bad)).status, 400, String(bad));
  const many = [];
  for (let i = 0; i < 9; i += 1) many.push((await report(crypto.randomUUID(), true, '10.97.0.1')).status);
  assert.deepEqual(many, [200, 200, 200, 200, 200, 200, 200, 200, 400]);
});

test('the players-now number stays true: one home adds 3 at most, IPv6 addresses of one computer are one home, only the launcher and the mod report', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 3 * 60 * 60_000 }); // everybody from the tests above is gone
  assert.equal(playingNow(), 0);
  // eight made-up games from one address: 3 (a household), not 8
  for (let i = 0; i < 8; i += 1) assert.equal((await report(crypto.randomUUID(), true, '10.96.0.1')).status, 200);
  assert.equal(playingNow(), 3);
  // a computer's IPv6 addresses change by themselves inside its /64: still one home – 3 at most, 8 accepted at most
  const v6 = [];
  for (let i = 1; i <= 9; i += 1) v6.push((await report(crypto.randomUUID(), true, `2001:db8:5:6::${i.toString(16)}`)).status);
  assert.deepEqual(v6, [200, 200, 200, 200, 200, 200, 200, 200, 400]);
  assert.equal(playingNow(), 6);
  // Hammer Client players from that same home don't add on top of its games (the larger number, still at most 3)
  for (let i = 0; i < 5; i += 1) {
    const res = await fetch(`${base}/api/launcher/presence`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': 'HammerClient/2.5.2', 'x-forwarded-for': '10.96.0.1' }, body: JSON.stringify({ me: uuid4(), uuids: [] }) });
    assert.equal(res.status, 200);
  }
  assert.equal(playingNow(), 6);
  // without the launcher's own User-Agent there is no game; „me” without Hammer Client's is not counted
  assert.equal((await report(crypto.randomUUID(), true, '10.96.0.2', '')).status, 400);
  assert.equal((await report(crypto.randomUUID(), true, '10.96.0.2', 'curl/8.5.0')).status, 400);
  const curl = await fetch(`${base}/api/launcher/presence`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': 'curl/8.5.0', 'x-forwarded-for': '10.96.0.3' }, body: JSON.stringify({ me: uuid4(), uuids: [] }) });
  assert.equal(curl.status, 200);
  assert.equal(playingNow(), 6);
  // somebody else's game cannot be ended or taken over from another home
  const mine = crypto.randomUUID();
  await report(mine, true, '10.96.0.4');
  assert.equal(playingNow(), 7);
  assert.equal((await report(mine, false, '10.96.0.5')).status, 200);
  assert.equal(playingNow(), 7, 'a guessed id from elsewhere ends nothing');
  assert.equal((await report(mine, true, '10.96.0.5')).status, 400);
  assert.equal((await report(mine, false, '10.96.0.4')).status, 200);
  assert.equal(playingNow(), 6);
  // a „game” that has been running for more than 12 hours without a break stops counting (a launcher that missed its end)
  const stuck = crypto.randomUUID();
  await report(stuck, true, '10.96.0.9');
  assert.equal(playingNow(), 7);
  for (let h = 0; h < 12 * 30; h += 1) {
    t.mock.timers.tick(2 * 60_000); // its beat every two minutes (the others stop)
    await report(stuck, true, '10.96.0.9');
  }
  assert.equal(playingNow(), 1, 'the others went quiet; this one still counts at 12 hours');
  t.mock.timers.tick(2 * 60_000);
  assert.equal((await report(stuck, true, '10.96.0.9')).status, 200);
  t.mock.timers.tick(4 * 60_000);
  assert.equal(playingNow(), 0, 'past 12 hours its beats are not counted any more');
});

/** An older server's #🗺️ plany as the bot left it: the channel, its card as a live panel and as the /build post. */
async function oldPlany(g) {
  const ch = await g.channels.create({ name: '🗺️・plany', type: ChannelType.GuildText, parent: db.build(g.id).categories.catLauncher });
  const msg = await ch.send({ content: '# 🗺️ Plany' });
  db.addPanel(g.id, { kind: 'roadmap', channelId: ch.id, messageId: msg.id });
  const b = db.build(g.id);
  db.setBuild(g.id, { ...b, channels: { ...b.channels, roadmap: ch.id }, posts: { ...b.posts, roadmap: [{ type: 'panel', id: msg.id, kind: 'roadmap' }] } });
  return ch;
}

test('#🗺️ plany is gone: the channel the bot made, its card and its records go at the next start, once – nothing else is touched', async () => {
  const plany = await oldPlany(guild);
  const mine = await guild.channels.create({ name: '🗺️・plany', type: ChannelType.GuildText }); // the owner's own copy
  const before = guild.channels.cache.size;
  const keep = { ...db.build(guild.id).channels };
  delete keep.roadmap;
  await roadmapFeature.removeRetiredRoadmap(guild.client);
  assert.equal(guild.channels.cache.has(plany.id), false, 'deleted');
  assert.equal(guild.channels.cache.has(mine.id), true, 'a channel the bot does not remember stays');
  assert.equal(guild.channels.cache.size, before - 1);
  assert.equal(db.channelId(guild.id, 'roadmap'), null, 'forgotten');
  assert.equal(db.build(guild.id).posts.roadmap, undefined, 'its /build post too');
  assert.deepEqual(db.panels(guild.id, 'roadmap'), [], 'and its live panel');
  assert.deepEqual(db.build(guild.id).channels, keep, 'every other channel stays remembered');
  assert.ok(db.build(guild.id).posts.news?.length, 'other posts stay');
  // Already deleted by hand: only forgotten. The next start finds nothing to do.
  db.setBuild(guild.id, { ...db.build(guild.id), channels: { ...db.build(guild.id).channels, roadmap: '999999999999999999' } });
  await roadmapFeature.removeRetiredRoadmap(guild.client);
  assert.equal(db.channelId(guild.id, 'roadmap'), null);
  await roadmapFeature.removeRetiredRoadmap(guild.client);
  assert.equal(guild.channels.cache.size, before - 1);
  // No permission right now: it stays remembered and the next start tries again.
  const stuck = await oldPlany(guild);
  const del = stuck.delete;
  stuck.delete = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
  await roadmapFeature.removeRetiredRoadmap(guild.client);
  assert.equal(db.channelId(guild.id, 'roadmap'), stuck.id, 'kept for the next try');
  stuck.delete = del;
  await roadmapFeature.removeRetiredRoadmap(guild.client);
  assert.equal(guild.channels.cache.has(stuck.id), false);
  assert.equal(db.channelId(guild.id, 'roadmap'), null);
  await mine.delete();
});

test('/zbuduj tylko:update on a server built before: #🗺️ plany and „Gra teraz” go, nothing new appears', async () => {
  const old = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild: old, mode: 'add', invokerId: old.ownerId });
  // The server as it was: „Gra teraz” among the stats, #plany with its card after #aktualności.
  const stat = await old.channels.create({ name: '🕹️・Gra teraz: 3', type: ChannelType.GuildVoice, parent: db.build(old.id).categories.catStats });
  db.setBuild(old.id, { ...db.build(old.id), channels: { ...db.build(old.id).channels, statPlaying: stat.id } });
  const plany = await oldPlany(old);

  const i = createInteraction({ guild: old, member: old.members.cache.get(old.ownerId) ?? old.addMember(old.ownerId), kind: 'command', commandName: 'build', options: { only: 'update' } });
  await handle(i, commands);
  const out = textOf(lastResponse(i));
  assert.match(out, /Serwer zaktualizowany/, out);
  assert.deepEqual(order(old, 'catStats'), ['statMembers', 'statVersion', 'statDownloads']);
  assert.equal(old.channels.cache.has(stat.id), false, '„Gra teraz” removed');
  assert.equal(old.channels.cache.has(plany.id), false, '#plany removed');
  assert.deepEqual(order(old, 'catLauncher'), ['launcher', 'updates', 'news', 'plus', 'offers', 'events', 'faq', 'status']);
  assert.equal(db.channelId(old.id, 'roadmap'), null);
  assert.equal(db.build(old.id).posts.roadmap, undefined);
  // Run again: nothing new.
  const size = old.channels.cache.size;
  const j = createInteraction({ guild: old, member: old.members.cache.get(old.ownerId), kind: 'command', commandName: 'build', options: { only: 'update' } });
  await handle(j, commands);
  assert.equal(old.channels.cache.size, size);
  assert.equal([...old.channels.cache.values()].some((c) => /plany/.test(c.name)), false);
});
