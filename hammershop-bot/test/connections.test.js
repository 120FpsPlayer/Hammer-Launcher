'use strict';

// One control room (the Hammer Launcher server): the admin panel, Hammer AI, the launcher and Discord working together –
// the shared „Dziennik zmian” with its kinds and the bot's own lines, the Pulpit's „Połączenia” card, the ways across
// between /admin and /agent, what Hammer AI knows about the panel, and what the launcher gets after a save.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const activity = require('../src/web/activity');
const sessions = require('../src/web/launcherSession');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000801', username: 'adminka', global_name: 'Adminka', avatar: null };
const MEMBER = { id: '300000000000000802', username: 'gracz', global_name: 'Gracz', avatar: null };
const MC = { Notch: '069a79f444e94726a5befca90e38aaf5', Jeb: '853c80ef3c3749fdaa49938b674adae6' };

let fakes;
let site;
let base;
let guild;
const sids = {};
const logged = []; // [text, opts] – what the panel handed to the team's log channel

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]);
  guild.addMember(MEMBER.id, [db.roleId(guild.id, 'member')]);
  // Mojang, faked: two accounts exist.
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    featured: website.featuredServers, level: website.panelLevel, announce: website.announce,
    log: (text, opts) => (logged.push([text, opts]), website.panelLog(text, opts)),
    plus: website.panelPlus, featuredAdmin: website.panelFeatured, announcements: website.panelAnnouncements, partners: website.panelPartners, creators: website.panelCreators, pings: website.panelPings,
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
async function signIn(user, next = 'admin') {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=${next}`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
async function call(method, pathname, { who = 'owner', body, origin = base, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.88.${Math.floor(++ip / 250)}.${ip % 250}`,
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
const admin = (method, route, opts) => call(method, `/api/admin/${route}`, opts);
const ok = (res) => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const logChannel = () => guild.channels.cache.get(db.channelId(guild.id, 'serverLogs'));
const logText = () => logChannel().messageList.map((m) => textOf(m.body)).join('\n');
const journal = async (who = 'owner') => ok(await admin('GET', 'activity?limit=50', { who })).items;
/** The launcher of one player: its community session in X-Hammer-Session. */
const sessionOf = (nick) => ({ 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session });

// ───────────── „Dziennik zmian”: one list for the panel, Hammer AI and the bot ─────────────

test('the journal knows the kind of every line: its area, icon, name and the panel\'s tab', () => {
  const look = (text) => {
    const l = activity.lookOf({ text, area: activity.areaOf(text) });
    return [l.area, l.icon, l.label, l.go];
  };
  assert.deepEqual(look('🔨 Paczki młotków: 1 000 🔨 – 10,00 zł'), ['shop', '🔨', 'Sklep i młotki', 'sklep']);
  assert.deepEqual(look('🔨 Sklep launchera – 10 🔨 dziennie z Hammer+'), ['shop', '🔨', 'Sklep i młotki', 'sklep']);
  assert.deepEqual(look('🔨 **1 000 młotków** dla `Notch` (ma teraz 1 000 🔨)'), ['shop', '🔨', 'Sklep i młotki', 'sklep']);
  assert.deepEqual(look('🔨 Zabrano **50 młotków** z konta `Notch` (zostało 0 🔨)'), ['shop', '🔨', 'Sklep i młotki', 'sklep']);
  assert.deepEqual(look('🔨 Kod Hammer+ dla `Notch` (30 dni) wystawiony w panelu'), ['plus', '💎', 'Hammer+', 'plus']);
  assert.deepEqual(look('🔨 Cennik Hammer+ na stronie: sprzedaż wyłączona'), ['plus', '💎', 'Hammer+', 'plus']);
  assert.deepEqual(look('🏷️ Kod promocyjny **LATO**: −20%'), ['codes', '🏷️', 'Kody', 'kody']);
  assert.deepEqual(look('🎬 Kod twórcy **STREAM10** – −10%'), ['codes', '🏷️', 'Kody', 'kody']);
  assert.deepEqual(look('🎁 Przedmiot na kod **OG1**: Peleryna OG'), ['codes', '🏷️', 'Kody', 'kody']);
  assert.deepEqual(look('🎥 Nowy streamer: **Streamik**'), ['partners', '🎥', 'Streamerzy', 'partnerstwa'], 'the same tab as the partners, its own kind');
  assert.deepEqual(look('🤝 Nowe partnerstwo: **Kraina** (Discord)'), ['partners', '🤝', 'Partnerstwa', 'partnerstwa']);
  assert.deepEqual(look('🚀 Opublikowano Hammer Launcher **1.0.10**'), ['releases', '📦', 'Wersje launchera', 'wersje']);
  assert.deepEqual(look('🔔 Komunikat w launcherze (info): przerwa'), ['alert', '🔔', 'Komunikat', 'komunikat']);
  assert.deepEqual(look('🔔 Lista „Powiadomienia” na priv dla roli **CZŁONEK** – do 12 osób'), ['pings', '🔔', 'Powiadomienia', null], 'not the alert bar');
  assert.deepEqual(look('🔔 Przycisk „Wybierz powiadomienia” na kanale <#1>'), ['pings', '🔔', 'Powiadomienia', null]);
  assert.deepEqual(look('🏆 Nowy konkurs na zrzut ekranu: **Zima**'), ['contests', '🏆', 'Konkursy', 'konkursy']);
  assert.deepEqual(look('⭐ Polecany serwer w launcherze: **Kraina**'), ['featured', '⭐', 'Polecane serwery', 'serwery']);
  assert.deepEqual(look('😀 Emotki serwera z panelu: wgrane: 3'), ['discord', '💬', 'Discord', 'pulpit']);
  assert.deepEqual(look('⚠️ **Płatność do sprawdzenia** – zamówienie `o1`'), ['orders', '💳', 'Zamówienia i płatności', 'zamowienia']);
  assert.deepEqual(look('🎵 film wysłany na TikToka'), ['tiktok', '🎵', 'TikTok', null]);
  assert.deepEqual(look('coś zupełnie innego'), ['other', '•', 'Inne', null]);
  // A line filed before the list knew its kind (a shop line under Hammer+, a code under „other”) is sorted again when shown.
  assert.equal(activity.lookOf({ text: '🔨 Paczki młotków: 1000', area: 'plus' }).area, 'shop');
  assert.equal(activity.lookOf({ text: '🏷️ Usunięto kod **LATO**', area: 'other' }).area, 'codes');
  assert.equal(activity.lookOf({ text: '🤖 Claude Code: zadanie', area: 'tasks' }).area, 'tasks', 'the owner\'s tasks stay the owner\'s');
});

test('młotki given in the panel: one line in the journal (kind „Sklep”), one on Discord – with the coin switch the panel asked for', async () => {
  const before = logChannel().messageList.length;
  logged.length = 0;
  const given = ok(await admin('POST', 'shop/grant', { body: { nick: 'notch', amount: 250, note: 'test' }, headers: { 'x-hs-tab': 'pTab87654321', 'x-hs-from': 'panel' } }));
  assert.equal(given.hammers, 250);
  const [first] = await journal();
  assert.deepEqual([first.area, first.icon, first.label, first.go, first.source, first.tab, first.by.id], ['shop', '🔨', 'Sklep i młotki', 'sklep', 'panel', 'pTab87654321', OWNER.id]);
  assert.match(first.text, /^🔨 \*\*250 młotków\*\* dla `Notch`/);
  assert.equal(logged.length, 1, 'said once');
  assert.deepEqual(logged[0][1], { coin: true }, 'the panel\'s options reach the bot (every 🔨 of a shop line is the coin)');
  assert.equal(logChannel().messageList.length, before + 1, 'once on Discord');
  assert.match(textOf(logChannel().messageList.at(-1).body), /250 młotków/);
  // The same from Hammer AI's card (it goes through the panel's API): „Hammer AI” in the same list.
  ok(await admin('POST', 'shop/grant', { body: { nick: 'notch', amount: -50, note: '' }, headers: { 'x-hs-tab': 'aTab87654321', 'x-hs-from': 'agent' } }));
  const [second] = await journal();
  assert.deepEqual([second.area, second.source, second.label], ['shop', 'agent', 'Sklep i młotki']);
  assert.equal(logChannel().messageList.length, before + 2);
});

test('what the bot does by itself is in the same list: a paid pack of młotki reads „Bot” – and Discord hears about it once', async () => {
  const opened = ok(await call('POST', '/api/launcher/shop/checkout', { who: null, body: { pack: 'p1000', requestId: crypto.randomUUID() }, headers: sessionOf('Jeb') }));
  const before = logChannel().messageList.length;
  fakes.pay(opened.url.split('/').pop());
  const shop = ok(await call('GET', '/api/launcher/shop?check=1', { who: null, headers: sessionOf('Jeb') })).shop;
  assert.equal(shop.hammers, 1000);
  const items = await journal('admin');
  const line = items.find((i) => i.source === 'bot');
  assert.ok(line, 'the bot\'s line is there – for the admins too');
  assert.deepEqual([line.area, line.icon, line.label, line.go, line.by], ['shop', '🔨', 'Sklep i młotki', 'sklep', null]);
  assert.match(line.text, /^🔨 Paczka \*\*1000 młotków\*\* kupiona w launcherze za 10,00 zł \(konto `Jeb`\)$/);
  // asked again (the buyer's page, the webhook): still one line
  ok(await call('GET', '/api/launcher/shop?check=1', { who: null, headers: sessionOf('Jeb') }));
  assert.equal((await journal()).filter((i) => i.source === 'bot').length, 1);
  // Discord: the bot's own card about the money – once, and no second „Panel admina” line for it
  const added = logChannel().messageList.slice(before).map((m) => textOf(m.body));
  assert.equal(added.filter((t) => /Młotki kupione w launcherze/.test(t)).length, 1);
  assert.equal(added.filter((t) => /Panel admina/.test(t)).length, 0);
});

test('the journal over HTTP: admins and the owner only', async () => {
  assert.equal((await admin('GET', 'activity', { who: null })).status, 401);
  assert.equal((await admin('GET', 'activity', { who: 'member' })).status, 403);
  assert.ok(logText().length > 0);
});
