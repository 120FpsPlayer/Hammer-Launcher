'use strict';

// „Premiera” (src/web/premiere.js): the owner locks the downloads until launch day – the start page says when, the
// download button sends visitors back with ?download=soon, the team still downloads, installed launchers still update –
// and opens them with one confirmed click in Hammer AI („Startujemy”), optionally with the premiere announcement on
// Discord. The AI only prepares the button. Over real HTTP with a fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const releases = require('../src/web/releases');
const premiere = require('../src/web/premiere');
const agent = require('../src/web/agent');
const panel = require('../src/web/agentpanel');
const ai = require('../src/features/ai/client');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000801', username: 'devka', global_name: 'Devka', avatar: null };
const PLAYER = { id: '300000000000000802', username: 'gracz', global_name: 'Gracz', avatar: null };
const FILE = 'Hammer-Launcher-Setup-2.14.0.exe';

let fakes;
let site;
let base;
let guild;
const sids = {};

test.before(async () => {
  for (const k of ['GROQ_API_KEY', 'ANTHROPIC_API_KEY', 'AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'AI_API_KEY']) delete process.env[k];
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]);
  guild.addMember(PLAYER.id, [db.roleId(guild.id, 'member')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    level: website.panelLevel, announce: website.announce, log: website.panelLog, announcements: website.panelAnnouncements,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, admin: ADMIN, player: PLAYER })) sids[name] = await signIn(user);
});
test.after(() => {
  ai.setClient(null);
  site?.close();
  fakes?.server.close();
});

let ip = 0;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=agent`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
async function call(method, pathname, { who = 'owner', body } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.88.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(who && { cookie: sids[who] }),
      ...(method !== 'GET' && { origin: base }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // a page
  }
  return { status: res.status, body: parsed, location: res.headers.get('location') };
}
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logText = () => ch('serverLogs').messageList.map((m) => textOf(m.body)).join('\n');
function publish() {
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf(FILE), crypto.randomBytes(2048));
  return releases.publish({ version: '2.14.0', file: FILE, notes: 'Premiera!' });
}

test('the switch: owner only; the checklist says what is missing; no start without an installer', async () => {
  assert.equal((await call('GET', '/api/agent/premiere', { who: 'admin' })).status, 403);
  assert.equal((await call('POST', '/api/agent/premiere/lock', { who: 'admin', body: {} })).status, 403);
  assert.equal((await call('GET', '/api/agent/premiere', { who: null })).status, 401);

  const view = await call('GET', '/api/agent/premiere');
  assert.equal(view.status, 200);
  assert.equal(view.body.premiere.locked, false);
  assert.equal(view.body.premiere.public, 'none', 'no installer yet');
  const item = (id) => view.body.checklist.find((c) => c.id === id);
  assert.equal(item('release').ok, false);
  assert.match(item('release').hint, /Wersje launchera/);
  assert.equal(item('date').ok, true, 'config.launcher.json has the premiere day');
  assert.equal(item('auth').ok, true);
  assert.equal(item('discord').ok, true);
  assert.equal(item('announce').ok, true);
  assert.match(view.body.draft.title, /Hammer Launcher jest już dostępny/);
  assert.match(view.body.draft.text, new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const early = await call('POST', '/api/agent/premiere/open', { body: {} });
  assert.equal(early.status, 409);
  assert.match(early.body.error, /wgraj instalator/);
});

test('locked: visitors and players wait (?download=soon, no Discord detour), the team downloads, launchers still update; „Startujemy” opens it for all', async () => {
  await publish();
  const locked = await call('POST', '/api/agent/premiere/lock', { body: {} });
  assert.equal(locked.status, 200);
  assert.equal(locked.body.premiere.locked, true);
  assert.equal(locked.body.premiere.public, 'soon');
  assert.match(logText(), /🔒 Premiera: pobieranie launchera czeka na start/);
  assert.equal((await call('POST', '/api/agent/premiere/lock', { body: {} })).body.already, true, 'twice is fine');

  // the start page's feed tells the button
  const feed = await call('GET', '/api/launcher/news', { who: null });
  assert.equal(feed.body.premiere.locked, true);
  assert.match(feed.body.premiere.label, /^\d{1,2} \S+ \d{4}$/);
  assert.equal(feed.body.release.version, '2.14.0', 'the version is shown – only the download waits');

  const before = webStore.currentRelease().downloads ?? 0;
  for (const who of [null, 'player']) {
    const r = await call('GET', '/download', { who });
    assert.equal(r.status, 302, String(who));
    assert.equal(r.location, '/?download=soon', `${who}: back to the start page, not to Discord's sign-in`);
  }
  for (const who of ['owner', 'admin']) {
    const r = await call('GET', '/download', { who });
    assert.equal(r.status, 302, who);
    assert.match(r.location, /^\/updates\/_v\/[0-9a-f]{16}\/Hammer-Launcher-Setup-2\.14\.0\.exe$/, `${who} tests the real installer`);
  }
  assert.equal(webStore.currentRelease().downloads, before + 2, 'only the real downloads are counted');
  const yml = await call('GET', '/updates/latest.yml', { who: null });
  assert.equal(yml.status, 200, 'installed launchers keep updating');
  assert.match(yml.body, /version: 2\.14\.0/);

  // „Startujemy” with the announcement – @everyone needs no second question here: the owner confirmed on the page
  const posts = ch('announcements').messageList.length;
  const draft = (await call('GET', '/api/agent/premiere')).body.draft;
  const bad = await call('POST', '/api/agent/premiere/open', { body: { announce: { ...draft, title: '', ping: 'none' } } });
  assert.equal(bad.status, 400, 'a broken announcement stops the start before anything changes');
  assert.equal(webStore.getPremiere().locked, true);
  const go = await call('POST', '/api/agent/premiere/open', { body: { announce: { ...draft, ping: 'everyone', confirmEveryone: true } } });
  assert.equal(go.status, 200, JSON.stringify(go.body));
  assert.equal(go.body.premiere.locked, false);
  assert.equal(go.body.premiere.public, 'open');
  assert.ok(go.body.premiere.openedAt);
  assert.equal(go.body.wasLocked, true);
  assert.ok(go.body.announced, go.body.announceError ?? 'announced');
  assert.equal(ch('announcements').messageList.length, posts + 1, 'the premiere announcement is on Discord');
  const card = ch('announcements').messageList.at(-1);
  assert.match(textOf(card.body), /Hammer Launcher jest już dostępny/);
  assert.match(logText(), /🚀 \*\*Premiera!\*\* Pobieranie Hammer Launchera jest otwarte dla wszystkich \(wersja 2\.14\.0\)/);
  assert.equal(webStore.announcementList().at(-1).ping, 'everyone', 'in the panel\'s history too');

  // open: a player downloads (signed in), a visitor goes through Discord's sign-in as before
  const player = await call('GET', '/download', { who: 'player' });
  assert.match(player.location, /^\/updates\/_v\//);
  const visitor = await call('GET', '/download', { who: null });
  assert.doesNotMatch(visitor.location, /download=soon/);
  assert.equal((await call('GET', '/api/launcher/news', { who: null })).body.premiere.locked, false);
  // the checklist after the premiere
  const after = await call('GET', '/api/agent/premiere');
  assert.equal(after.body.checklist.find((c) => c.id === 'switch').ok, true);
  assert.match(after.body.checklist.find((c) => c.id === 'switch').label, /premiera ruszyła/);
});

test('Hammer AI: „startujemy” – the AI prepares the button, nothing flips by itself; the live panel carries the premiere', async () => {
  webStore.setPremiere(true, OWNER.id);
  agent._reset();
  panel._reset();
  const asked = [];
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'p1', name: 'gotowosc_premiery', input: {} }, { type: 'tool_use', id: 'p2', name: 'akcja_premiery', input: { akcja: 'start' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Wszystko gotowe. Kliknij **Startujemy**.' }] },
  ];
  ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
  const res = await call('POST', '/api/agent/chat', { body: { text: 'Startujemy z premierą!' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.answer.actions, [{ kind: 'open' }]);
  assert.deepEqual(res.body.messages.at(-1).actions, [{ kind: 'open' }], 'the button stays in the conversation');
  assert.equal(webStore.getPremiere().locked, true, 'the AI never opens it itself');
  assert.ok(asked[0].tools.some((t) => t.name === 'akcja_premiery'));
  const results = asked[1].messages.at(-1).content;
  assert.match(results[0].content, /"gotowosc":\[/);
  assert.match(results[1].content, /Startujemy/);

  const live = await call('GET', '/api/agent/live');
  assert.equal(live.body.premiere.locked, true);
  assert.ok(Array.isArray(live.body.checklist));

  // already locked → no second lock button
  replies.push({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'p3', name: 'akcja_premiery', input: { akcja: 'blokada' } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Już jest zablokowane.' }] });
  const again = await call('POST', '/api/agent/chat', { body: { text: 'Zablokuj pobieranie' } });
  assert.deepEqual(again.body.answer.actions, []);
  webStore.setPremiere(false, OWNER.id);
});

test('premiere.blocks: only while locked, never the team', () => {
  webStore.setPremiere(true, OWNER.id);
  assert.equal(premiere.blocks(null), true);
  // the start page's button: the day itself says „any moment now”, the day before – the date
  const config = require('../src/lib/config');
  const saved = config.launch;
  config.launch = { date: '2026-12-06', time: '' };
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-06T10:00:00+01:00')), { locked: true, label: '6 grudnia 2026', today: true });
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-05T10:00:00+01:00')), { locked: true, label: '6 grudnia 2026', today: false });
  config.launch = saved;
  assert.equal(premiere.blocks('admin'), false);
  assert.equal(premiere.blocks('owner'), false);
  webStore.setPremiere(false, OWNER.id);
  assert.equal(premiere.blocks(null), false);
});

test('a version published before the premiere: „Zablokuj do premiery” locks with it, and the Discord post waits for the start', async () => {
  const config = require('../src/lib/config');
  const saved = config.launch;
  config.launch = { date: '2099-01-01', time: '' };
  try {
    webStore.setPremiere(false, OWNER.id);
    const form = (await call('GET', '/api/admin/releases')).body.premiere;
    assert.deepEqual({ locked: form.locked, label: form.label, ahead: form.ahead }, { locked: false, label: '1 stycznia 2099', ahead: true }, 'the form offers the lock before the day');

    const posts = () => ['updates', 'launcher', 'announcements', 'news'].reduce((n, k) => n + (ch(k)?.messageList.length ?? 0), 0);
    const before = posts();
    const early = 'Hammer-Launcher-Setup-2.14.1.exe';
    fs.writeFileSync(releases.fileOf(early), crypto.randomBytes(1024));
    const pub = await call('POST', '/api/admin/releases', { body: { version: '2.14.1', file: early, notes: 'Przed premierą', discord: true, premiereLock: true } });
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.announceHeld, true);
    assert.equal(pub.body.premiere.locked, true);
    assert.equal(webStore.getPremiere().locked, true, 'locked together with the publish');
    assert.equal(posts(), before, 'no „already downloadable” on Discord before the premiere');
    assert.match(logText(), /zablokowane razem z publikacją/);
    assert.match(logText(), /2\.14\.1.*ogłoszenie na Discordzie poczeka na premierę/);
    assert.equal((await call('GET', '/download', { who: null })).location, '/?download=soon');

    // after the start a new version is announced as always
    webStore.setPremiere(false, OWNER.id);
    const next = 'Hammer-Launcher-Setup-2.14.2.exe';
    fs.writeFileSync(releases.fileOf(next), crypto.randomBytes(1024));
    const pub2 = await call('POST', '/api/admin/releases', { body: { version: '2.14.2', file: next, discord: true } });
    assert.equal(pub2.status, 200, JSON.stringify(pub2.body));
    assert.equal(pub2.body.announceHeld, false);
    assert.equal(posts(), before + 1, 'announced on Discord');
  } finally {
    config.launch = saved;
    webStore.setPremiere(false, OWNER.id);
  }
});
