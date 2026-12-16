'use strict';

// The same control room on HammerShop's own site (the default profile – test/connections.test.js has Hammer Launcher's):
// the Pulpit's „Połączenia” card works without Hammer AI – three rows, nothing that points at /agent, no strips in the
// tabs – and the journal keeps its kinds.
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const fs = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const profile = require('../src/lib/profile');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const MEMBER = { id: '300000000000000902', username: 'gracz', global_name: 'Gracz', avatar: null };

let fakes;
let site;
let base;
let guild;
const sids = {};

test.before(async () => {
  assert.equal(profile.launcher, false, 'this file runs on the HammerShop profile');
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(MEMBER.id, [db.roleId(guild.id, 'member')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammershop' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    featured: website.featuredServers, level: website.panelLevel, announce: website.announce, log: website.panelLog,
    plus: website.panelPlus, featuredAdmin: website.panelFeatured, announcements: website.panelAnnouncements, partners: website.panelPartners, creators: website.panelCreators, pings: website.panelPings, discord: website.panelDiscord,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, member: MEMBER })) sids[name] = await signIn(user);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
let ip = 0;
async function call(method, pathname, { who = 'owner', body, origin = base } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.89.0.${++ip % 250}`, ...(who && { cookie: sids[who] }), ...(origin && method !== 'GET' && { origin }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

test('HammerShop: „Połączenia” has Discord, the launcher and Stripe – no Hammer AI row and nothing that leads to /agent', async () => {
  const res = await call('GET', '/api/admin/connections');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.rows.map((r) => r.id), ['discord', 'launcher', 'payments']);
  for (const r of res.body.rows) {
    assert.ok(['ok', 'warn', 'bad', 'off'].includes(r.state), `${r.id}: ${r.state}`);
    assert.ok(r.title && r.text, r.id);
    assert.ok(!JSON.stringify(r).includes('/agent'), `${r.id} does not send anyone to Hammer AI`);
  }
  assert.equal(res.body.rows[0].state === 'bad', false, 'the bot is on its server');
  // members and strangers see nothing; the emoji button stays the owner's
  assert.equal((await call('GET', '/api/admin/connections', { who: 'member' })).status, 403);
  assert.equal((await call('GET', '/api/admin/connections', { who: null })).status, 401);
  assert.equal((await call('POST', '/api/admin/connections/emojis', { who: 'member', body: {} })).status, 403);
  // Hammer AI's pages and API are Hammer Launcher's – not here
  const ai = await call('GET', '/api/agent/me');
  assert.ok(ai.status !== 200 || typeof ai.body === 'string', 'no Hammer AI API on this profile (the address answers like any unknown one)');
});

test('HammerShop: the panel\'s page carries no Hammer AI link, so its tabs get no „Hammer AI” strips; the journal still answers with kinds', async () => {
  const page = await call('GET', '/admin');
  assert.equal(page.status, 200);
  assert.ok(!page.body.includes('id="agent-link"'), 'the link is in the launcher\'s block only');
  assert.ok(page.body.includes('id="links-card"'), 'the „Połączenia” card is there');
  // the strips are drawn only where that link exists (web/public/assets/admin.js – hasAgent)
  const script = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', 'public', 'assets', 'admin.js'), 'utf8');
  assert.match(script, /function hasAgent\(\) \{[^}]*agent-link/);
  assert.match(script, /function aiStrips\(\) \{\s+if \(!hasAgent\(\)\) return;/);
  const me = await call('GET', '/api/admin/me');
  assert.equal(me.body.level, 'owner');
  const feed = await call('GET', '/api/admin/activity?limit=5');
  assert.equal(feed.status, 200);
  assert.ok(Array.isArray(feed.body.items));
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

test('HammerShop in a real browser: the Pulpit shows „Połączenia” (three rows), no tab has a „Hammer AI” strip, nothing breaks – also on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport });
      await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 204, body: '' }));
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.locator('#links .link-row').first().waitFor();
      assert.equal(await page.locator('#links .link-row').count(), 3);
      assert.equal(await page.locator('.ai-strip').count(), 0);
      assert.equal(await page.locator('a[href^="/agent"]:visible').count(), 0, 'nothing on the page leads to Hammer AI');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
      if (process.env.HS_SHOTS) await page.screenshot({ path: `${process.env.HS_SHOTS}/sklep-profil-pulpit-${viewport.width}.png`, fullPage: true });
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
