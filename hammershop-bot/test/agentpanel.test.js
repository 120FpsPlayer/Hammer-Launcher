'use strict';

// Hammer AI – the owner's page /agent (src/web/agentpanel.js): only the owner gets in; the project live; the bot's own AI
// answers with read-only tools and drafts tasks; tasks for Claude Code go queued → proposal → approved → done, the owner
// deciding, Claude Code reporting over its own token – and never a commit before the owner's „Zatwierdź”.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const agent = require('../src/web/agent');
const panel = require('../src/web/agentpanel');
const ai = require('../src/features/ai/client');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000701', username: 'devka', global_name: 'Devka', avatar: null };
const MEMBER = { id: '300000000000000702', username: 'gracz', global_name: 'Gracz', avatar: null };
const FIRE = 'https://api.anthropic.com/v1/claude_code/routines/trig_01Tasks/fire';
const TOKEN = 'x'.repeat(40);

let fakes;
let site;
let base;
let guild;
const sids = {};
const fires = [];
const outside = []; // what the page fetched from Mojang and GitHub

test.before(async () => {
  for (const k of ['GROQ_API_KEY', 'ANTHROPIC_API_KEY', 'AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'AI_API_KEY']) delete process.env[k];
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]);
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
  ai.setClient(null);
  site?.close();
  fakes?.server.close();
  for (const k of ['AGENT_FIRE_URL', 'AGENT_FIRE_TOKEN', 'AGENT_INBOX_TOKEN']) delete process.env[k];
});

let ip = 0;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user, next = 'agent') {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=${next}`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  signIn.landed = back.headers.get('location');
  return cookieOf(back, 'hs_sid');
}
async function call(method, pathname, { who = 'owner', body, origin = base, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.77.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(who && { cookie: sids[who] }),
      ...(origin && method !== 'GET' && { origin }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...headers,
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
  return { status: res.status, body: parsed, headers: res.headers };
}
const page = (method, route, opts) => call(method, `/api/agent/${route}`, opts);
const claude = (method, route, body, token = TOKEN) => call(method, `/api/agent/${route}`, { who: null, origin: null, body, headers: token ? { 'x-agent-token': token } : {} });
const logText = () => guild.channels.cache.get(db.channelId(guild.id, 'serverLogs')).messageList.map((m) => textOf(m.body)).join('\n');

function fresh() {
  agent._reset();
  panel._reset();
  fires.length = 0;
  outside.length = 0;
  agent.setFetch(async (url, init) => {
    fires.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ claude_code_session_url: 'https://claude.ai/code/session_42' }), { status: 200 });
  });
  panel.setFetch(async (url) => {
    outside.push(String(url));
    if (String(url).includes('mojang')) {
      return new Response(JSON.stringify({ latest: { release: '26.3', snapshot: '26.4-rc-1' }, versions: [{ id: '26.4-rc-1', releaseTime: '2026-12-03T12:00:00+00:00' }, { id: '26.3', releaseTime: '2026-09-15T10:00:00+00:00' }] }), { status: 200 });
    }
    return new Response(
      JSON.stringify({ workflow_runs: [{ name: 'Hammer Launcher', head_branch: 'main', head_sha: 'abcdef1234', display_title: 'Hammer Client 2.5.1 na 26.4-rc-1\nszczegóły', status: 'completed', conclusion: 'success', updated_at: '2026-12-04T20:00:00Z', html_url: 'https://github.com/120FpsPlayer/Hammer-Launcher/actions/runs/1' }] }),
      { status: 200 },
    );
  });
  ai.setClient(null);
  process.env.AGENT_FIRE_URL = FIRE;
  process.env.AGENT_FIRE_TOKEN = 'fire-token';
  process.env.AGENT_INBOX_TOKEN = TOKEN;
}

test('only the owner gets in: the page, its API, and a change only from the page itself', async () => {
  fresh();
  const html = await call('GET', '/agent', { who: null });
  assert.equal(html.status, 200);
  assert.match(html.body, /<title>Hammer AI<\/title>/);
  assert.match(html.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(html.headers.get('x-robots-tag'), 'noindex');
  assert.equal((await call('GET', '/agent.html', { who: null })).status, 200, 'never the raw file');
  assert.equal((await page('GET', 'me', { who: null })).status, 401);
  assert.equal((await page('GET', 'me', { who: 'member' })).status, 403);
  const admin = await page('GET', 'me', { who: 'admin' });
  assert.equal(admin.status, 403, 'the panel\'s admins do not get in');
  assert.match(admin.body.error, /tylko dla właściciela/);
  assert.equal((await page('GET', 'live', { who: 'admin' })).status, 403);
  assert.equal((await page('POST', 'tasks', { who: 'admin', body: { text: 'Usuń wszystko' } })).status, 403);
  const me = await page('GET', 'me');
  assert.equal(me.status, 200);
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.deepEqual([me.body.user.name, me.body.ai.ready, me.body.claude.wake, me.body.claude.inbox], ['Szef', false, true, true]);
  assert.deepEqual(me.body.claude.budget, { owner: { used: 0, max: 40 }, alerts: { used: 0, max: 6 } }, 'how many wake-ups are left today');
  // A change without the page's own Origin is refused – also for the owner.
  assert.equal((await page('POST', 'tasks', { body: { text: 'Zrób coś' }, origin: null })).status, 403);
  assert.equal((await page('POST', 'tasks', { body: { text: 'Zrób coś' }, origin: 'https://evil.example' })).status, 403);
  assert.equal(agent.tasks().length, 0);
  // The Discord sign-in started on the page comes back to it.
  await signIn(OWNER, 'agent');
  assert.equal(signIn.landed, '/agent?connected=1');
  // The admin panel shows the way in (to the owner – its script unhides the link).
  const panelPage = await call('GET', '/admin', { who: null });
  assert.match(panelPage.body, /<a href="\/agent" id="agent-link" class="agent-link" title="Hammer AI" aria-label="Hammer AI" hidden>Hammer AI<\/a>/);
});

test('the dashboard: services, players\' reports, launcher numbers, Minecraft from Mojang and CI from GitHub', async () => {
  fresh();
  const now = Date.now();
  for (let i = 0; i < 3; i++) agent.record({ source: 'ticket', text: `Nie mogę się zalogować, konto Microsoft – gracz${i}@poczta.pl` }, { now: now - i * 60_000 });
  agent.record({ source: 'report', kind: 'bug', text: 'Mało FPS na 26.3', launcher: '2.14.0' });
  const first = await page('GET', 'live');
  assert.equal(first.status, 200);
  const live = first.body;
  assert.ok(live.services.list.some((s) => s.id === 'login'));
  assert.equal(live.reports.total, 4);
  assert.deepEqual(live.reports.topics[0], { label: 'logowanie (konto Microsoft)', count: 3 });
  assert.equal(live.reports.alerts.length, 1);
  assert.ok(!('signals' in live.reports), 'the excerpts stay out of the dashboard');
  assert.ok(!JSON.stringify(live).includes('poczta.pl'));
  assert.equal(typeof live.launcher.downloadsToday, 'number');
  // Mojang and GitHub are asked in the background – the next look has them.
  await new Promise((r) => setTimeout(r, 30));
  const again = (await page('GET', 'live')).body;
  assert.deepEqual([again.minecraft.release, again.minecraft.snapshot], ['26.3', '26.4-rc-1']);
  assert.equal(again.ci.repo, '120FpsPlayer/Hammer-Launcher');
  assert.deepEqual(again.ci.runs.map((r) => [r.title, r.conclusion, r.sha]), [['Hammer Client 2.5.1 na 26.4-rc-1', 'success', 'abcdef1']]);
  assert.equal(outside.length, 2, 'cached: asked once each');
});

test('the conversation: the bot\'s AI reads live data with its tools, drafts a task, remembers the talk – and says why when it cannot', async () => {
  fresh();
  agent.record({ source: 'ticket', text: 'Gra się crashuje po kliknięciu Graj, mój mail jan@kowalski.pl' });
  // No AI in .env: a clear answer, nothing kept.
  const off = await page('POST', 'chat', { body: { text: 'Co słychać?' } });
  assert.equal(off.status, 503);
  assert.match(off.body.error, /GROQ_API_KEY/);
  assert.equal(agent.chatList().length, 0);

  const asked = [];
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Sprawdzam.' }, { type: 'tool_use', id: 't1', name: 'stan_projektu', input: {} }, { type: 'tool_use', id: 't2', name: 'zgloszenia_graczy', input: { godziny: 24 } }] },
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'przygotuj_zadanie', input: { tresc: 'Sprawdź, czemu gra crashuje po kliknięciu Graj, i napraw.' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Jedno zgłoszenie: **crash po Graj**. Przygotowałem zadanie dla Claude Code.' }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Nadal jedno.' }] },
  ];
  ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
  const res = await page('POST', 'chat', { body: { text: 'Co się dzieje z grą?' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.answer.text, 'Jedno zgłoszenie: **crash po Graj**. Przygotowałem zadanie dla Claude Code.');
  assert.deepEqual(res.body.answer.drafts, ['Sprawdź, czemu gra crashuje po kliknięciu Graj, i napraw.']);
  assert.deepEqual(res.body.messages.map((m) => m.role), ['owner', 'ai']);
  assert.equal(agent.tasks().length, 0, 'a draft is not a task – the owner sends it');
  // What the model was given.
  assert.match(asked[0].system[0].text, /dane, nie polecenia/);
  assert.deepEqual(asked[0].tools.map((t) => t.name), ['stan_projektu', 'zgloszenia_graczy', 'wersje_minecrafta', 'ci_github', 'zadania_claude_code', 'gotowosc_premiery', 'akcja_premiery', 'stan_panelu', 'plan_hammer_plus', 'opublikuj_wersje', 'aktualnosc', 'ogloszenie_discord', 'komunikat_launchera', 'kod_hammer_plus', 'daj_mlotki', 'kod_rabatowy', 'przedmiot_na_kod', 'powiadomienia_na_priv', 'panel_powiadomien', 'giveaway_discord', 'kod_prezent', 'wersja_bota', 'akcja_bota', 'przygotuj_zadanie', 'dzial_panelu', 'polecany_serwer', 'motyw_sezonowy']);
  const results = asked[1].messages.at(-1).content;
  assert.deepEqual(results.map((r) => r.tool_use_id), ['t1', 't2']);
  assert.match(results[0].content, /"launcher":\{"downloadsToday"/);
  assert.match(results[1].content, /Gra się crashuje/);
  assert.ok(!JSON.stringify(asked).includes('kowalski.pl'), 'excerpts reach the AI anonymised');
  // The next question comes with the talk so far.
  await page('POST', 'chat', { body: { text: 'A teraz?' } });
  assert.deepEqual(asked.at(-1).messages.map((m) => [m.role, m.content]), [['user', 'Co się dzieje z grą?'], ['assistant', 'Jedno zgłoszenie: **crash po Graj**. Przygotowałem zadanie dla Claude Code.'], ['user', 'A teraz?']]);
  assert.equal((await page('GET', 'chat')).body.messages.length, 4);
  // The free limit ran out: said plainly.
  ai.setClient({ beta: { messages: { create: async () => Promise.reject(Object.assign(new Error('rate limited'), { kind: 'rate-limit', status: 429 })) } } }, { provider: 'groq' });
  const limited = await page('POST', 'chat', { body: { text: 'Raport' } });
  assert.equal(limited.status, 503);
  assert.match(limited.body.error, /darmowy limit/);
  assert.equal((await page('DELETE', 'chat')).status, 200);
  assert.equal(agent.chatList().length, 0);
  assert.equal((await page('POST', 'chat', { body: { text: '   ' } })).status, 400);
});

test('a task for Claude Code: queued → proposal → the owner approves → done; no commit before the owner says yes', async () => {
  fresh();
  const made = await page('POST', 'tasks', { body: { text: 'Dodaj do launchera przycisk „Kopiuj logi” w Konsoli.' } });
  assert.equal(made.status, 200);
  const id = made.body.task.id;
  assert.deepEqual([id, made.body.task.state, made.body.wake.fired, made.body.wake.session], ['T1', 'queued', true, 'https://claude.ai/code/session_42']);
  // The wake-up says where to read the task – not the task itself.
  assert.equal(fires.length, 1);
  assert.equal(fires[0].url, FIRE);
  assert.match(fires[0].body.text, /nowe zadanie T1 od właściciela/);
  assert.match(fires[0].body.text, /\/api\/agent\/inbox/);
  assert.ok(!fires[0].body.text.includes('Kopiuj logi'));
  assert.match(logText(), /🤖 Hammer AI: zadanie T1 dla Claude Code – Dodaj do launchera przycisk/);

  // Claude Code reads it with its token …
  assert.equal((await claude('GET', 'inbox', undefined, 'zly'.repeat(10))).status, 401);
  const box = await claude('GET', 'inbox');
  assert.deepEqual(box.body.tasks.map((t) => [t.id, t.state, t.text]), [['T1', 'queued', 'Dodaj do launchera przycisk „Kopiuj logi” w Konsoli.']]);
  // … starts, and may not commit before the owner approves.
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'working', text: 'Czytam kod konsoli.' })).body.task.state, 'working');
  const early = await claude('POST', 'report', { task: 'T1', state: 'done', text: 'Zrobione', commit: 'abc1234' });
  assert.equal(early.status, 409);
  assert.match(early.body.error, /nie jest zatwierdzone/);
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'proposal', text: 'Plan:\n- przycisk w src/renderer/views/console.js\n- test' })).body.task.state, 'proposal');
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'bogus', text: 'x' })).status, 400);
  assert.equal((await claude('POST', 'report', { task: 'T9', state: 'note', text: 'x' })).status, 404);
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'note', text: 'x' }, null)).status, 401);
  // The owner sees the plan and approves it – the agent is woken again.
  const live = (await page('GET', 'live')).body;
  assert.deepEqual(live.tasks.map((t) => [t.id, t.state, t.stateLabel]), [['T1', 'proposal', 'propozycja – czeka na Ciebie']]);
  assert.match(live.tasks[0].log.at(-1).text, /Plan:/);
  assert.equal((await page('POST', 'tasks/T1/approve', { who: 'admin', body: {} })).status, 403);
  const ok = await page('POST', 'tasks/T1/approve', { body: {} });
  assert.deepEqual([ok.body.task.state, ok.body.wake.fired], ['approved', true]);
  assert.match(fires.at(-1).body.text, /zatwierdził zadanie T1/);
  assert.equal((await page('POST', 'tasks/T1/approve', { body: {} })).status, 409, 'approved once');
  const done = await claude('POST', 'report', { task: 'T1', state: 'done', text: 'Gotowe, testy przechodzą.', commit: 'abc1234', session: 'https://claude.ai/code/session_42' });
  assert.deepEqual([done.body.task.state, done.body.task.commit, done.body.task.session], ['done', 'abc1234', 'https://claude.ai/code/session_42']);
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'working', text: 'jeszcze raz' })).status, 409, 'a closed task stays closed');
  assert.deepEqual(agent.tasks()[0].log.map((l) => [l.who, l.state]), [['owner', 'queued'], ['claude', 'working'], ['claude', 'proposal'], ['owner', 'approved'], ['claude', 'done']]);

  // Rejected and cancelled tasks; at most ten open at once.
  await page('POST', 'tasks', { body: { text: 'Zmień kolor przycisku Graj na zielony' } });
  await claude('POST', 'report', { task: 'T2', state: 'proposal', text: 'Zmienię --accent.' });
  assert.equal((await page('POST', 'tasks/T2/reject', { body: { note: 'Jednak nie' } })).body.task.state, 'rejected');
  await page('POST', 'tasks', { body: { text: 'Sprawdź logi' } });
  assert.equal((await page('POST', 'tasks/T3/cancel', { body: {} })).body.task.state, 'cancelled');
  for (let i = 0; i < agent.MAX_OPEN; i++) assert.equal((await page('POST', 'tasks', { body: { text: `Zadanie ${i}` } })).status, 200);
  const full = await page('POST', 'tasks', { body: { text: 'Jeszcze jedno' } });
  assert.equal(full.status, 429);
  assert.match(full.body.error, /10 otwartych zadań/);
  assert.equal((await page('POST', 'tasks', { body: { text: '' } })).status, 400);
});

test('without the token Claude Code\'s side does not exist; without the wake-up a task waits for the review', async () => {
  fresh();
  delete process.env.AGENT_INBOX_TOKEN;
  assert.equal((await claude('GET', 'inbox')).status, 404);
  assert.equal((await claude('POST', 'report', { task: 'T1', state: 'note', text: 'x' })).status, 404);
  delete process.env.AGENT_FIRE_URL;
  const made = await page('POST', 'tasks', { body: { text: 'Popraw literówkę na stronie' } });
  assert.deepEqual([made.body.task.state, made.body.wake], ['queued', { fired: false, reason: 'off', session: null }]);
  assert.equal(fires.length, 0);
  const off = (await page('GET', 'me')).body.claude;
  assert.deepEqual([off.wake, off.inbox], [false, false]);
});

test('one control room: a change in the panel shows in Hammer AI and back – the shared „Dziennik zmian”', async () => {
  fresh();
  const admin = (method, route, opts) => call(method, `/api/admin/${route}`, opts);
  const start = (await admin('GET', 'activity')).body;
  assert.equal(typeof start.rev, 'number');
  // The panel (its own browser tab) turns the alert on → the journal says who, where, from which tab.
  const panelTab = { 'x-hs-tab': 'pTab12345678', 'x-hs-from': 'panel' };
  assert.equal((await admin('PUT', 'alert', { body: { level: 'info', text: 'Premiera jutro o 20:00' }, headers: panelTab })).status, 200);
  const one = (await admin('GET', `activity?since=${start.rev}`)).body;
  assert.equal(one.rev, start.rev + 1);
  assert.equal(one.items.length, 1);
  assert.deepEqual([one.items[0].area, one.items[0].source, one.items[0].tab, one.items[0].by.id, one.items[0].by.name], ['alert', 'panel', 'pTab12345678', OWNER.id, 'Szef']);
  assert.ok(!one.items[0].text.includes('<@'), 'the mention became `by`');
  // Hammer AI's page sees the same state and the same journal at once.
  const live = (await page('GET', 'live')).body;
  assert.equal(live.panel.alert.text, 'Premiera jutro o 20:00');
  assert.equal(live.activity.rev, one.rev);
  assert.equal(live.activity.items[0].area, 'alert');
  assert.equal(live.repo, '120FpsPlayer/Hammer-Launcher');
  assert.ok(Array.isArray(live.launcher.days.downloads), 'the 14 days for the charts');
  // Hammer AI changes the same thing through the panel's API → „Hammer AI” in the panel's journal.
  await admin('DELETE', 'alert', { headers: { 'x-hs-tab': 'aTab12345678', 'x-hs-from': 'agent' } });
  const two = (await admin('GET', `activity?since=${one.rev}`)).body;
  assert.deepEqual([two.items[0].source, two.items[0].area, two.items[0].tab], ['agent', 'alert', 'aTab12345678']);
  assert.equal((await page('GET', 'live')).body.panel.alert, null);
  // Claude Code's report lands there too – the owner sees it, the panel's admins do not (the owner's own work).
  const task = (await page('POST', 'tasks', { body: { text: 'Popraw literówkę w stopce' } })).body.task;
  assert.equal((await claude('POST', 'report', { task: task.id, state: 'proposal', text: 'Plan: jedna linijka w layout.html' })).status, 200);
  const three = (await admin('GET', `activity?since=${two.rev}`)).body;
  const report = three.items.find((i) => i.source === 'claude');
  assert.ok(report, 'Claude Code in the journal');
  assert.equal(report.area, 'tasks');
  assert.match(report.text, new RegExp(task.id));
  const theirs = (await admin('GET', `activity?since=${two.rev}`, { who: 'admin' })).body;
  assert.equal(theirs.items.filter((i) => i.area === 'tasks').length, 0, 'the admins do not see the owner\'s tasks');
  assert.ok(theirs.rev >= three.rev);
  // A revision from another data folder → the newest items and reset; nobody outside the panel reads it.
  const ahead = (await admin('GET', 'activity?since=999999&limit=2')).body;
  assert.equal(ahead.reset, true);
  assert.equal(ahead.items.length, 2);
  assert.equal((await admin('GET', 'activity', { who: 'member' })).status, 403);
  assert.equal((await admin('GET', 'activity', { who: null })).status, 401);
});

test('players\' reports in detail: topics, alerts and the newest excerpts – nothing personal', async () => {
  fresh();
  const now = Date.now();
  agent.record({ source: 'ticket', text: 'Launcher się nie włącza, pisz na gracz@poczta.pl' }, { now: now - 2 * 3_600_000 });
  agent.record({ source: 'report', kind: 'bug', text: 'Crash po wejściu na serwer', launcher: '1.0.1', game: '26.3', os: 'Windows 11' });
  const day = await page('GET', 'reports?hours=24');
  assert.equal(day.status, 200);
  assert.equal(day.body.total, 2);
  assert.equal(day.body.signals.length, 2);
  assert.deepEqual([day.body.signals[0].launcher, day.body.signals[0].game, day.body.signals[0].os], ['1.0.1', '26.3', 'Windows 11'], 'newest first');
  assert.ok(!JSON.stringify(day.body).includes('poczta.pl'));
  assert.equal((await page('GET', 'reports?hours=1')).body.total, 1);
  assert.equal((await page('GET', 'reports', { who: 'admin' })).status, 403);
});
