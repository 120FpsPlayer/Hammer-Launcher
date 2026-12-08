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
const path = require('node:path');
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
    assert.equal(r.location, `/updates/${FILE}`, `${who} tests the real installer – at the plain address, which Cloudflare never keeps`);
  }
  assert.equal(webStore.currentRelease().downloads, before + 2, 'only the real downloads are counted');
  const yml = await call('GET', '/updates/latest.yml', { who: null });
  assert.equal(yml.status, 200, 'installed launchers keep updating');
  assert.match(yml.body, /version: 2\.14\.0/);
  // The start page knows who is the team: the owner's and the admins' button downloads, everybody else's says when.
  for (const [who, team] of [['owner', true], ['admin', true], ['player', false], [null, false]]) assert.equal((await call('GET', '/api/shop/session', { who })).body.premiereTeam, team, String(who));
  // The installer's own address (its name is in latest.yml): the team and installed launchers – nobody else before the start.
  const fileGet = async (pathname, { who = null, ua } = {}) => fetch(base + pathname, { redirect: 'manual', headers: { 'x-forwarded-for': `10.89.0.${++ip % 250}`, ...(who && { cookie: sids[who] }), ...(ua && { 'user-agent': ua }) } });
  const pinnedPath = releases.downloadPath(webStore.currentRelease());
  for (const [label, path, opts] of [['a visitor', `/updates/${FILE}`, {}], ['a player', `/updates/${FILE}`, { who: 'player' }], ['the pinned address', pinnedPath, {}], ['a browser pretending', `/updates/${FILE}`, { ua: 'Mozilla/5.0 Hammer-Launcher/1.0.1' }]]) {
    const r = await fileGet(path, opts);
    assert.equal(r.status, 302, label);
    assert.equal(r.headers.get('location'), '/?download=soon', label);
  }
  for (const [label, opts] of [['the owner', { who: 'owner' }], ['an admin', { who: 'admin' }], ['an installed launcher', { ua: 'Hammer-Launcher/1.0.0 (hammershop.pl)' }]]) {
    const r = await fileGet(`/updates/${FILE}`, opts);
    assert.equal(r.status, 200, label);
    assert.equal(r.headers.get('cache-control'), 'private, no-store', `${label}: nothing in between keeps a copy before the premiere`);
    assert.equal((await r.arrayBuffer()).byteLength, 2048);
  }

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
  const opened = await fetch(base + player.location, { redirect: 'manual' });
  assert.equal(opened.status, 200, 'the installer for everybody now');
  assert.equal(opened.headers.get('cache-control'), 'public, max-age=31536000, immutable', 'Cloudflare may keep it for the rush');
  assert.equal((await call('GET', '/api/shop/session', { who: 'owner' })).body.premiereTeam, false, 'no team button after the start');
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

test('after „Startujemy” the premiere is history: `finished` for the pages (they hide its cards), no premiere tools for the AI', async () => {
  webStore.setPremiere(true, OWNER.id);
  assert.equal((await call('GET', '/api/agent/live')).body.premiere.finished, false, 'locked – the start button stays');
  webStore.setPremiere(false, OWNER.id);
  assert.equal((await call('GET', '/api/agent/live')).body.premiere.finished, true);
  assert.equal((await call('GET', '/api/agent/premiere')).body.premiere.finished, true, 'the admin panel’s Pulpit reads this one');
  agent._reset();
  panel._reset();
  const asked = [];
  ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Wszystko działa.' }] }) } } }, { provider: 'groq' });
  assert.equal((await call('POST', '/api/agent/chat', { body: { text: 'Jak idzie?' } })).status, 200);
  assert.ok(!asked[0].tools.some((t) => /premiery/.test(t.name)), 'nothing left to switch');
  assert.match(asked[0].system[0].text, /Premiera launchera już się odbyła/);
  assert.doesNotMatch(asked[0].system[0].text, /akcja_premiery/);
  // the pages: Hammer AI and the panel hide the premiere's card, tile, chat chip and „Start od zera”
  const js = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'agent.js'), 'utf8');
  assert.match(js, /p\.finished \? null : tile\('Premiera'/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'admin.js'), 'utf8'), /startBox\.hidden = Boolean\(p\.finished\)/);
});

test('premiere.blocks: only while locked, never the team', () => {
  webStore.setPremiere(true, OWNER.id);
  assert.equal(premiere.blocks(null), true);
  // the start page's button: the day itself says „any moment now”, the day before – the date
  const config = require('../src/lib/config');
  const saved = config.launch;
  config.launch = { date: '2026-12-06', time: '' };
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-06T10:00:00+01:00')), { locked: true, label: '6 grudnia 2026', time: '', today: true, when: null });
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-05T10:00:00+01:00')), { locked: true, label: '6 grudnia 2026', time: '', today: false, when: 'jutro' });
  // with an hour: the day itself waits for it
  config.launch = { date: '2026-12-06', time: '20:00' };
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-06T10:00:00+01:00')), { locked: true, label: '6 grudnia 2026', time: '20:00', today: false, when: 'dziś o 20:00' });
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-06T20:01:00+01:00')), { locked: true, label: '6 grudnia 2026', time: '20:00', today: true, when: null });
  assert.deepEqual(premiere.publicInfo(Date.parse('2026-12-05T21:00:00+01:00')), { locked: true, label: '6 grudnia 2026', time: '20:00', today: false, when: 'jutro o 20:00' });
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

test('Hammer AI prepares panel changes – a Hammer+ plan, publishing an uploaded installer; the click goes through the admin API and the card says „done”', async () => {
  agent._reset();
  panel._reset();
  webStore.setPlusPlans([]);
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a1', name: 'stan_panelu', input: {} }, { type: 'tool_use', id: 'a2', name: 'plan_hammer_plus', input: { operacja: 'dodaj', plan: '', nazwa: 'Hammer+ na 30 dni', dni: 30, cena: 30 } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Przygotowałem plan – kliknij **Zrób to**.' }] },
  ];
  const asked = [];
  ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
  const res = await call('POST', '/api/agent/chat', { body: { text: 'Dodaj plan Hammer+ na 30 dni za 30 zł' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const [card] = res.body.answer.actions;
  assert.deepEqual(card, { kind: 'panel', type: 'plan', op: 'add', currency: 'eur', fields: { id: '', name: 'Hammer+ na 30 dni', days: 30, price: 30 } });
  assert.deepEqual(webStore.plusPlans(), [], 'nothing changed by the AI itself');
  const state = JSON.parse(asked[1].messages.at(-1).content[0].content);
  assert.equal(state.waluta, 'EUR');
  assert.ok(Array.isArray(state.plany_hammer_plus));
  const msg = res.body.messages.at(-1);
  assert.match(msg.id, /^[0-9a-f]{12}$/);

  // the click: what the page sends (the admin panel's API), then „done” on the card
  const saved = await call('PUT', '/api/admin/plus/plans', { body: { plans: [{ name: card.fields.name, days: card.fields.days, price: Math.round(card.fields.price * 100) }] } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(webStore.plusPlans().map((p) => [p.name, p.days, p.price]), [['Hammer+ na 30 dni', 30, 3000]]);
  const done = await call('POST', '/api/agent/actions/done', { body: { id: msg.id, index: 0, note: 'Dodano plan „Hammer+ na 30 dni”' } });
  assert.equal(done.status, 200);
  assert.match(done.body.messages.at(-1).actions[0].done.note, /Dodano plan/);
  assert.equal((await call('POST', '/api/agent/actions/done', { body: { id: msg.id, index: 0 } })).status, 404, 'once only');
  assert.equal((await call('POST', '/api/agent/actions/done', { who: 'admin', body: { id: msg.id, index: 0 } })).status, 403);

  // changing and removing find the plan by its name
  replies.push({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a3', name: 'plan_hammer_plus', input: { operacja: 'zmien', plan: 'Hammer+ na 30 dni', nazwa: '', dni: 30, cena: 25 } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'OK.' }] });
  const edit = await call('POST', '/api/agent/chat', { body: { text: 'Obniż go do 25' } });
  assert.deepEqual(edit.body.answer.actions[0].fields, { id: webStore.plusPlans()[0].id, name: 'Hammer+ na 30 dni', days: 30, price: 25 });
  assert.equal(edit.body.answer.actions[0].op, 'edit');

  // publishing: nothing uploaded → the AI is told to have it uploaded first; uploaded → a card with the version from the name
  replies.push({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a4', name: 'opublikuj_wersje', input: { plik: '', wersja: '', co_nowego: '', ogloszenie_discord: true } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Najpierw wgraj plik.' }] });
  const none = await call('POST', '/api/agent/chat', { body: { text: 'Opublikuj nową wersję' } });
  assert.deepEqual(none.body.answer.actions, []);
  const told = asked.at(-1).messages.at(-1).content[0].content;
  assert.match(told, /Wgraj instalator/);

  const exe = 'Hammer-Launcher-Setup-1.0.1.exe';
  fs.writeFileSync(releases.fileOf(exe), crypto.randomBytes(1024));
  fs.writeFileSync(releases.fileOf(`${exe}.blockmap`), crypto.randomBytes(64));
  replies.push({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a5', name: 'opublikuj_wersje', input: { plik: '', wersja: '', co_nowego: '– Premiera!', ogloszenie_discord: false } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Gotowe do publikacji.' }] });
  const rel = await call('POST', '/api/agent/chat', { body: { text: 'Opublikuj wersję launchera' } });
  const r = rel.body.answer.actions[0];
  assert.equal(r.type, 'release');
  assert.deepEqual({ file: r.fields.file, version: r.fields.version, blockmap: r.fields.blockmap, notes: r.fields.notes }, { file: exe, version: '1.0.1', blockmap: `${exe}.blockmap`, notes: '– Premiera!' });
  const pub = await call('POST', '/api/admin/releases', { body: { version: r.fields.version, file: r.fields.file, blockmap: r.fields.blockmap, notes: r.fields.notes, discord: false, premiereLock: false } });
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(webStore.currentRelease().version, '1.0.1');

  // a Hammer+ code: a nick that is not one is refused before any card
  replies.push({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a6', name: 'kod_hammer_plus', input: { nick: 'zły nick!', dni: 30 } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Podaj nick.' }] });
  assert.deepEqual((await call('POST', '/api/agent/chat', { body: { text: 'Daj kod' } })).body.answer.actions, []);
  ai.setClient(null);
  webStore.setPlusPlans([]);
});

test('Hammer AI and the bot itself: what runs and what waits on GitHub, „wdróż” (checked, in the background), restart, „cofnij”, the installer from GitHub Actions', async () => {
  const os = require('node:os');
  const path = require('node:path');
  const zlib = require('node:zlib');
  const deploy = require('../src/web/deploy');
  const artifacts = require('../src/web/artifacts');
  const SHA = 'd'.repeat(40);
  // a bot folder of its own (never the real one) and GitHub's archive of the new version
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-bot-'));
  const files = { 'index.js': '1;\n', 'package.json': '{"name":"bot"}', 'src/env.js': '1;\n', 'src/web/server.js': 'module.exports = 1;\n', 'src/web/deploy.js': '1;\n' };
  for (const [rel, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), c);
  }
  const tarEntry = (name, content) => {
    const body = Buffer.from(content);
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('0', 156);
    h.write('ustar\0', 257);
    return Buffer.concat([h, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
  };
  const tgz = zlib.gzipSync(Buffer.concat([...Object.entries({ ...files, 'src/web/server.js': 'module.exports = 2;\n' }).map(([rel, c]) => tarEntry(`Hammer-Launcher-x/hammershop-bot/${rel}`, c)), Buffer.alloc(1024)]));
  // the installer GitHub Actions built: a .zip (stored entries) with the .exe and its .blockmap
  const zipOf = (entries) => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, data] of entries) {
      const n = Buffer.from(name);
      const l = Buffer.alloc(30);
      l.writeUInt32LE(0x04034b50, 0);
      l.writeUInt32LE(data.length, 18);
      l.writeUInt32LE(data.length, 22);
      l.writeUInt16LE(n.length, 26);
      locals.push(l, n, data);
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt32LE(data.length, 20);
      c.writeUInt32LE(data.length, 24);
      c.writeUInt16LE(n.length, 28);
      c.writeUInt32LE(offset, 42);
      centrals.push(c, n);
      offset += 30 + n.length + data.length;
    }
    const cd = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(cd.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, end]);
  };
  const exe = crypto.randomBytes(5000);
  // signed in CI with the owner's key (a test pair here): the .sig travels in the artifact next to the installer
  const owner = crypto.generateKeyPairSync('ed25519');
  const sha = (buf) => crypto.createHash('sha512').update(buf).digest('base64');
  const sig = crypto.sign(null, Buffer.from(`1.0.2\n${sha(exe)}`), owner.privateKey).toString('base64');
  const zip = zipOf([['Hammer-Launcher-Setup-1.0.2.exe', exe], ['Hammer-Launcher-Setup-1.0.2.exe.blockmap', Buffer.from('map')], ['Hammer-Launcher-Setup-1.0.2.exe.sig', Buffer.from(`${sig}\n`)], ['latest.yml', Buffer.from('x')]]);
  const gh = [];
  let zip2 = null;
  const fake = (url, init = {}) => {
    gh.push({ url: String(url), auth: init.headers?.authorization ?? null });
    if (String(url).includes('/commits?')) return Promise.resolve(new Response(JSON.stringify([{ sha: SHA, commit: { message: 'Poprawka na premierę', committer: { date: '2026-12-06T12:00:00Z' } } }]), { status: 200 }));
    if (String(url).startsWith('https://codeload.github.com/')) return Promise.resolve(new Response(tgz, { status: 200 }));
    if (String(url).includes('/actions/artifacts?')) return Promise.resolve(new Response(JSON.stringify({ artifacts: [{ id: 77, size_in_bytes: zip.length, created_at: '2026-12-06T11:00:00Z', expired: false, workflow_run: { id: 5, head_branch: 'claude/zen-volta-dkj3ze', head_sha: SHA } }] }), { status: 200 }));
    if (String(url).includes('/actions/artifacts/77/zip')) return Promise.resolve(new Response(zip, { status: 200 }));
    if (String(url).includes('/actions/artifacts/78/zip')) return Promise.resolve(new Response(zip2, { status: 200 }));
    return Promise.resolve(new Response('?', { status: 404 }));
  };
  let exited = 0;
  deploy._setup({ root, data: path.join(root, 'data'), fetch: fake, exit: () => (exited += 1) });
  artifacts._setup({ fetch: fake });
  delete process.env.GITHUB_TOKEN;
  agent._reset();
  panel._reset();
  try {
    assert.equal((await call('GET', '/api/agent/bot', { who: 'admin' })).status, 403);
    const before = await call('GET', '/api/agent/bot');
    assert.equal(before.status, 200);
    assert.equal(before.body.current, null, 'uploaded from a ZIP – not known');
    assert.equal(before.body.github.latest.sha, SHA);
    assert.equal(before.body.restart, 'exit');
    assert.equal(before.body.installer, false, 'no GITHUB_TOKEN');
    assert.equal((await call('GET', '/api/agent/live')).body.bot.current, null);

    // the AI prepares the card; nothing runs by itself
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'b1', name: 'wersja_bota', input: {} }, { type: 'tool_use', id: 'b2', name: 'akcja_bota', input: { akcja: 'wdroz' } }, { type: 'tool_use', id: 'b3', name: 'akcja_bota', input: { akcja: 'instalator' } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Jest nowa wersja – kliknij **Wdróż**.' }] },
    ];
    const asked = [];
    ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
    const chat = await call('POST', '/api/agent/chat', { body: { text: 'Wdróż nową wersję bota i pobierz instalator' } });
    assert.equal(chat.status, 200, JSON.stringify(chat.body));
    const [card] = chat.body.answer.actions;
    assert.deepEqual({ kind: card.kind, op: card.op, sha: card.sha, pending: card.pending }, { kind: 'bot', op: 'deploy', sha: SHA, pending: [{ short: SHA.slice(0, 7), message: 'Poprawka na premierę' }] });
    assert.equal(chat.body.answer.actions.length, 1, 'no installer card without GITHUB_TOKEN');
    assert.match(asked[1].messages.at(-1).content[2].content, /GITHUB_TOKEN/);
    assert.equal(fs.readFileSync(path.join(root, 'src/web/server.js'), 'utf8'), 'module.exports = 1;\n', 'nothing deployed by the AI');

    // the click: in the background, then the job says how it went
    const started = await call('POST', '/api/agent/bot/deploy', { body: { sha: SHA, restart: false } });
    assert.equal(started.status, 202);
    let job;
    for (let i = 0; i < 50; i += 1) {
      job = (await call('GET', '/api/agent/bot/job')).body.deploy;
      if (job.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(job.state, 'done', job.error ?? '');
    assert.equal(job.result.short, SHA.slice(0, 7));
    assert.equal(job.result.needsRestart, true, 'server code changed');
    assert.equal(fs.readFileSync(path.join(root, 'src/web/server.js'), 'utf8'), 'module.exports = 2;\n');
    assert.match(logText(), /wdrożono nową wersję bota \*\*ddddddd\*\* – Poprawka na premierę/);
    assert.equal((await call('GET', '/api/agent/live')).body.bot.current.short, SHA.slice(0, 7));
    assert.equal((await call('GET', '/api/agent/bot')).body.canRollback, true);

    // restart (the process would end a moment after the answer) and „cofnij”
    const rs = await call('POST', '/api/agent/bot/restart', { body: {} });
    assert.deepEqual(rs.body, { method: 'exit' });
    const rb = await call('POST', '/api/agent/bot/rollback', { body: {} });
    assert.equal(rb.status, 200);
    assert.equal(rb.body.restarting, true, 'the code goes back → restart');
    assert.equal(fs.readFileSync(path.join(root, 'src/web/server.js'), 'utf8'), 'module.exports = 1;\n');
    await new Promise((r) => setTimeout(r, 3300));
    assert.ok(exited >= 1, 'restarted');

    // with GITHUB_TOKEN: the installer straight from GitHub Actions → data/releases, then the release card
    process.env.GITHUB_TOKEN = 'github_pat_test';
    process.env.UPDATE_PUBLIC_KEY = owner.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
    fs.writeFileSync(releases.fileOf('Hammer-Launcher-Setup-1.0.2.exe.sig'), 'stary podpis innego pliku\n'); // left over from an earlier build
    const inst = await call('POST', '/api/agent/bot/installer', { body: { id: 77 } });
    assert.equal(inst.status, 202, JSON.stringify(inst.body));
    for (let i = 0; i < 50; i += 1) {
      job = (await call('GET', '/api/agent/bot/job')).body.installer;
      if (job.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(job.state, 'done', job.error ?? '');
    assert.deepEqual(job.result.files, ['Hammer-Launcher-Setup-1.0.2.exe', 'Hammer-Launcher-Setup-1.0.2.exe.blockmap', 'Hammer-Launcher-Setup-1.0.2.exe.sig']);
    assert.ok(fs.readFileSync(releases.fileOf('Hammer-Launcher-Setup-1.0.2.exe')).equals(exe), 'the exact bytes');
    assert.equal(job.result.action.type, 'release');
    assert.equal(job.result.action.fields.version, '1.0.2');
    assert.equal(job.result.action.fields.blockmap, 'Hammer-Launcher-Setup-1.0.2.exe.blockmap');
    assert.equal(job.result.action.fields.signed, true, 'the card says the installer is signed');
    assert.equal(gh.find((g) => g.url.includes('/artifacts/77/zip')).auth, 'Bearer github_pat_test');

    // publishing the card (it sends no signature): the one from the .sig goes into latest.yml – checked first
    const f = job.result.action.fields;
    const pub = await call('POST', '/api/admin/releases', { body: { version: f.version, file: f.file, blockmap: f.blockmap, notes: '', discord: false, premiereLock: false } });
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.release.signed, true);
    assert.equal(webStore.getRelease('1.0.2').signature, sig);
    assert.ok(releases.latestYml().endsWith(`signature: '${sig}'\n`));

    // the same version built again and fetched again: the published release follows the new file and its signature
    const exe2 = crypto.randomBytes(5000);
    const sig2 = crypto.sign(null, Buffer.from(`1.0.2\n${sha(exe2)}`), owner.privateKey).toString('base64');
    zip2 = zipOf([['Hammer-Launcher-Setup-1.0.2.exe', exe2], ['Hammer-Launcher-Setup-1.0.2.exe.sig', Buffer.from(sig2)]]);
    assert.equal((await call('POST', '/api/agent/bot/installer', { body: { id: 78 } })).status, 202);
    for (let i = 0; i < 50; i += 1) {
      job = (await call('GET', '/api/agent/bot/job')).body.installer;
      if (job.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(job.state, 'done', job.error ?? '');
    assert.deepEqual([webStore.getRelease('1.0.2').sha512, webStore.getRelease('1.0.2').signature], [sha(exe2), sig2]);
    assert.ok(releases.latestYml().includes(`sha512: ${sha(exe2)}`));

    // a .sig that does not fit the installer is refused before it reaches the launchers
    zip2 = zipOf([['Hammer-Launcher-Setup-1.0.3.exe', exe2], ['Hammer-Launcher-Setup-1.0.3.exe.sig', Buffer.from(sig2)]]);
    assert.equal((await call('POST', '/api/agent/bot/installer', { body: { id: 78 } })).status, 202);
    for (let i = 0; i < 50; i += 1) {
      job = (await call('GET', '/api/agent/bot/job')).body.installer;
      if (job.state !== 'running') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(job.state, 'done', job.error ?? '');
    const bad = await call('POST', '/api/admin/releases', { body: { version: '1.0.3', file: 'Hammer-Launcher-Setup-1.0.3.exe', discord: false } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /Podpis nie pasuje/);
    assert.equal(webStore.getRelease('1.0.3'), null);
    // deleting a waiting installer takes its .sig along
    assert.equal((await call('DELETE', '/api/admin/releases/file?name=Hammer-Launcher-Setup-1.0.3.exe')).status, 200);
    assert.equal(fs.existsSync(releases.fileOf('Hammer-Launcher-Setup-1.0.3.exe.sig')), false);
  } finally {
    delete process.env.GITHUB_TOKEN;
    delete process.env.UPDATE_PUBLIC_KEY;
    ai.setClient(null);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
