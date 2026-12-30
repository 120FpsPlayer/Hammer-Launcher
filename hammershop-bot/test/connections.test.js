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
    plus: website.panelPlus, featuredAdmin: website.panelFeatured, announcements: website.panelAnnouncements, partners: website.panelPartners, creators: website.panelCreators, pings: website.panelPings, discord: website.panelDiscord,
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
  const opened = ok(await call('POST', '/api/launcher/shop/checkout', { who: null, body: { consent: true, pack: 'p1000', requestId: crypto.randomUUID() }, headers: sessionOf('Jeb') }));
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

// ───────────── „Połączenia”: Discord, the launcher, Hammer AI, Stripe ─────────────

const fs = require('node:fs');
const path = require('node:path');
const releases = require('../src/web/releases');
const { emojiName } = require('../src/lib/theme');
const connections = async (who = 'owner') => ok(await admin('GET', 'connections', { who }));
const rowOf = (c, id) => c.rows.find((r) => r.id === id);
const journalLines = (source) => webStore.activityList().filter((i) => !source || i.source === source);

test('„Połączenia”: admins and the owner only; the owner gets all four rows, an admin no Hammer AI row and no buttons that change anything', async () => {
  assert.equal((await admin('GET', 'connections', { who: null })).status, 401);
  assert.equal((await admin('GET', 'connections', { who: 'member' })).status, 403);
  const mine = await connections();
  assert.deepEqual(mine.rows.map((r) => r.id), ['discord', 'launcher', 'agent', 'servers', 'payments']);
  for (const r of mine.rows) {
    assert.ok(['ok', 'warn', 'bad', 'off'].includes(r.state), r.id);
    assert.ok(r.title && r.text.length > 20 && /[.!]$/.test(r.text), `${r.id}: one plain sentence`);
    assert.ok(Array.isArray(r.notes));
  }
  const theirs = await connections('admin');
  assert.deepEqual(theirs.rows.map((r) => r.id), ['discord', 'launcher', 'payments']);
  assert.ok(theirs.rows.every((r) => !r.action?.post), 'no button that changes the server for an admin');
  // Nothing of a secret – only yes / no and the name of the .env line.
  const text = JSON.stringify(mine);
  assert.doesNotMatch(text, /sk_test|sk_live|whsec_|fire-token|x{20}/);
});

test('„Połączenia” → Discord: the bot on its server, the missing coin emoji and the button that uploads it – the owner\'s, asked first, logged once', async () => {
  // A freshly built server without boosts: 50 slots, filled from the top of the bot's list – that is not a fault.
  let d = rowOf(await connections(), 'discord');
  assert.equal(d.state, 'ok', d.text);
  assert.match(d.text, new RegExp(`^Bot działa na serwerze „${guild.name}” \\(\\d+ (osoba|osoby|osób)\\) – kanały, role i emotki bota \\(50 z \\d+, tyle mieści się bez boostów\\) są na miejscu\\.$`));
  assert.equal(d.action, null);
  // With boosts there is room for the rest: the button uploads them (the same sync as /zbuduj tylko:emojis).
  guild.premiumTier = 1;
  d = rowOf(await connections(), 'discord');
  assert.equal(d.state, 'warn');
  assert.match(d.text, /brakuje na nim \d+ emotek bota \(:hs_\w+:, :hs_\w+:, :hs_\w+: i \d+ więcej\), więc w ich miejscu widać zwykłe emoji\.$/);
  ok(await admin('POST', 'connections/emojis', { body: {} }));
  d = rowOf(await connections(), 'discord');
  assert.equal(d.state, 'ok', d.text);
  assert.match(d.text, /– kanały, role i wszystkie emotki bota \(\d+\) są na miejscu\.$/);
  // Someone deleted the coin (or the bot got it in an update and nobody ran /zbuduj tylko:emojis).
  const coin = [...guild.emojis.cache.values()].find((em) => em.name === emojiName('mlotek'));
  assert.ok(coin, 'the launcher server has the młotek coin');
  guild.emojis.cache.delete(coin.id);
  d = rowOf(await connections(), 'discord');
  assert.equal(d.state, 'warn');
  assert.match(d.text, /brakuje na nim 1 emotki bota \(:hs_mlotek:\) – w tym monety młotka, więc w jej miejscu widać zwykłe emoji\.$/);
  assert.deepEqual([d.action.label, d.action.post, d.action.confirm.title, d.action.confirm.yes], ['Wgraj brakujące emotki', 'connections/emojis', 'Wgrać brakujące emotki?', 'Wgraj']);
  assert.equal(d.action.confirm.text, `Bot wgra na serwer „${guild.name}” 1 emotkę – to samo robi komenda /zbuduj tylko:emojis. Emotek dodanych przez ludzi nie rusza.`);
  // an admin reads who can fix it – and cannot
  const asAdmin = rowOf(await connections('admin'), 'discord');
  assert.equal(asAdmin.action, null);
  assert.match(asAdmin.text, /wgrać je może właściciel/);
  assert.equal((await admin('POST', 'connections/emojis', { who: 'admin', body: {} })).status, 403);
  assert.equal((await admin('POST', 'connections/emojis', { who: null, body: {} })).status, 401);
  assert.equal((await admin('POST', 'connections/emojis', { body: {}, origin: 'https://evil.example' })).status, 403, 'only from the panel itself');
  assert.equal([...guild.emojis.cache.values()].some((em) => em.name === emojiName('mlotek')), false, 'nothing was uploaded by those');
  // the owner's click
  const own = '900000000000000001';
  guild.emojis.cache.set(own, { id: own, name: 'moja_emotka', animated: false, available: true, guild, delete: async () => guild.emojis.cache.delete(own) });
  const before = logChannel().messageList.length;
  const lines = journalLines().length;
  const done = ok(await admin('POST', 'connections/emojis', { body: {} }));
  assert.equal(done.result.uploaded, 1);
  assert.match(done.text, /^wgrane: 1 · już były: \d+$/);
  assert.equal(rowOf(done.connections, 'discord').state, 'ok', 'the answer carries the card as it is now');
  assert.ok([...guild.emojis.cache.values()].some((em) => em.name === emojiName('mlotek')), 'the coin is back');
  assert.ok(guild.emojis.cache.has(own), 'emojis people uploaded are never touched');
  assert.equal(db.emojiIds(guild.id).mlotek, [...guild.emojis.cache.values()].find((em) => em.name === emojiName('mlotek')).id, 'the bot remembers it – cards use it at once');
  assert.equal(journalLines().length, lines + 1, 'one line in the journal');
  const [line] = await journal();
  assert.deepEqual([line.area, line.label, line.source, line.by.id], ['discord', 'Discord', 'panel', OWNER.id]);
  assert.match(line.text, /^😀 Emotki serwera z panelu: wgrane: 1/);
  assert.equal(logChannel().messageList.length, before + 1, 'one line on Discord');
  guild.emojis.cache.delete(own);
});

test('„Połączenia” → Discord: a /zbuduj in progress is not run over; a full server and missing channels say what to do instead of a button', async () => {
  const { running } = require('../src/builder/session');
  const coin = [...guild.emojis.cache.values()].find((em) => em.name === emojiName('mlotek'));
  guild.emojis.cache.delete(coin.id);
  running.set(guild.id, { abort: false });
  try {
    const busy = rowOf(await connections(), 'discord');
    assert.equal(busy.action, null, 'no button while the server is being built');
    assert.ok(busy.notes.some((n) => /trwa właśnie \/zbuduj/.test(n)));
    const refused = await admin('POST', 'connections/emojis', { body: {} });
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /trwa właśnie budowa albo aktualizacja/);
  } finally {
    running.delete(guild.id);
  }
  // No free slot (the boosts are gone) and the coin is missing while less important emojis of the bot are there: the
  // row says what to delete first and offers no button that could only fail.
  guild.premiumTier = 0;
  const full = rowOf(await connections(), 'discord');
  assert.equal(full.state, 'warn');
  assert.equal(full.action, null);
  assert.match(full.text, /brakuje na nim ważnej emotki bota \(:hs_mlotek:\) – w tym monety młotka, a serwer nie ma wolnego miejsca na emotki \(limit 50\) – usuń na Discordzie jedną mniej ważną, np\. :hs_\w+:, i wróć tutaj: pojawi się przycisk, który wgra brakującą\.$/);
  guild.premiumTier = 1;
  ok(await admin('POST', 'connections/emojis', { body: {} }));
  // A channel the layout has is gone (deleted, or added by a bot update): the command that adds it, not a button.
  const id = db.channelId(guild.id, 'announcements');
  const channel = guild.channels.cache.get(id);
  guild.channels.cache.delete(id);
  try {
    const d = rowOf(await connections(), 'discord');
    assert.equal(d.state, 'warn');
    assert.match(d.text, /nie ma na nim jednej rzeczy, którą bot już umie zrobić \(kanał: #[^)]+\) – po komendzie \/zbuduj tylko:update bot je doda\.$/);
    assert.deepEqual(d.action, { label: 'Wpisz na Discordzie', command: '/zbuduj tylko:update' });
  } finally {
    guild.channels.cache.set(id, channel);
  }
  assert.equal(rowOf(await connections(), 'discord').state, 'ok');
  // The bot is not connected at all.
  website._setClient(null);
  try {
    const off = rowOf(await connections(), 'discord');
    assert.equal(off.state, 'bad');
    assert.match(off.text, /^Bot nie jest teraz połączony z serwerem Discord/);
    // (the owner is known from OWNER_IDS or the built server – here the panel itself would not open; the card's builder is asked directly)
  } catch (err) {
    assert.match(String(err.message), /403|401/); // without the bot nobody is an admin: the panel is closed – nothing to show
  } finally {
    website._setClient(guild.client);
  }
  const { overview } = require('../src/web/connections');
  const offline = overview({ discord: { status: () => ({ connected: false }) }, paymentsReady: () => true, webhookReady: () => true }, { owner: true }).rows[0];
  assert.deepEqual([offline.id, offline.state, offline.action], ['discord', 'bad', null]);
});

test('„Połączenia” → launcher: the published version, a newer installer that waits, and who runs it today', async () => {
  let l = rowOf(await connections(), 'launcher');
  assert.equal(l.state, 'bad');
  assert.match(l.text, /^Na stronie nie ma opublikowanej wersji launchera/);
  assert.deepEqual(l.action, { label: 'Wgraj instalator', tab: 'wersje' });
  assert.equal(rowOf(await connections('admin'), 'launcher').action, null, 'publishing is the owner\'s');
  webStore.saveRelease({ version: '1.0.9', file: 'Hammer-Launcher-Setup-1.0.9.exe', at: Date.parse('2026-12-13T10:35:00Z'), size: 1 });
  webStore.setCurrentRelease('1.0.9');
  webStore.countLaunch?.('1.0.9', 'a');
  l = rowOf(await connections(), 'launcher');
  assert.equal(l.state, 'ok');
  assert.match(l.text, /^Strona wydaje launcherom wersję 1\.0\.9 \(od 13 grudnia\) – zainstalowane launchery sprawdzają ją co godzinę i aktualizują się same\.$/);
  assert.match(l.notes[0], /^Dziś launcher uruchomiono na \d+ (komputerze|komputerach), na Hammer Client (gra|grają) teraz \d+ (osoba|osoby|osób)\.$/);
  // An installer of a newer version is on the server, not published yet.
  fs.mkdirSync(releases.DIR(), { recursive: true });
  const waiting = path.join(releases.DIR(), 'Hammer-Launcher-Setup-1.0.10.exe');
  const older = path.join(releases.DIR(), 'Hammer-Launcher-Setup-1.0.8.exe');
  fs.writeFileSync(waiting, 'x');
  fs.writeFileSync(older, 'x');
  try {
    l = rowOf(await connections(), 'launcher');
    assert.equal(l.state, 'warn');
    assert.equal(l.text, 'Launchery dostają wersję 1.0.9, a na serwerze czeka nowszy instalator 1.0.10 – gracze zobaczą go dopiero po publikacji.');
    assert.deepEqual(l.action, { label: 'Opublikuj 1.0.10', tab: 'wersje' });
    fs.rmSync(waiting);
    assert.equal(rowOf(await connections(), 'launcher').state, 'ok', 'an older file left on the server is nothing to publish');
  } finally {
    fs.rmSync(waiting, { force: true });
    fs.rmSync(older, { force: true });
  }
});

test('„Połączenia” → Hammer AI and Stripe: set up or not – yes / no, the last deploy, plans that wait', async () => {
  const agent = require('../src/web/agent');
  const ai = require('../src/features/ai/client');
  const saved = {};
  for (const k of ['GROQ_API_KEY', 'ANTHROPIC_API_KEY', 'AI_PROVIDER', 'AI_MODEL', 'AI_BASE_URL', 'AI_API_KEY', 'AGENT_FIRE_URL', 'AGENT_FIRE_TOKEN', 'AGENT_INBOX_TOKEN']) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  try {
    ai.setClient(null);
    let a = rowOf(await connections(), 'agent');
    assert.equal(a.state, 'warn');
    assert.match(a.text, /^Hammer AI nie ma jeszcze klucza do AI w pliku \.env/);
    assert.deepEqual(a.action, { label: 'Otwórz Hammer AI', href: '/agent#bot' });
    assert.match(a.notes[0], /^Bot został wgrany ręcznie – pierwsze „Wdróż” w Hammer AI zapamięta/);
    // The AI answers, Claude Code is not wired.
    ai.setClient({ messages: { create: async () => ({ content: [], stop_reason: 'end_turn' }) } });
    a = rowOf(await connections(), 'agent');
    assert.equal(a.state, 'warn');
    assert.match(a.text, /Claude Code nie jest podłączony/);
    process.env.AGENT_FIRE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_01Tasks/fire';
    process.env.AGENT_FIRE_TOKEN = 'fire-token';
    process.env.AGENT_INBOX_TOKEN = 'x'.repeat(40);
    a = rowOf(await connections(), 'agent');
    assert.equal(a.state, 'ok', a.text);
    assert.equal(a.action, null);
    // A plan from Claude Code waits for the owner's yes.
    agent._reset();
    agent.setFetch(async () => new Response('{}', { status: 200 }));
    const task = ok(await call('POST', '/api/agent/tasks', { body: { text: 'Popraw literówkę na stronie' } })).task;
    ok(await call('POST', '/api/agent/report', { who: null, origin: null, body: { task: task.id, state: 'proposal', text: 'Plan: jedna linia.', session: 's1' }, headers: { 'x-agent-token': 'x'.repeat(40) } }));
    a = rowOf(await connections(), 'agent');
    assert.equal(a.state, 'warn');
    assert.equal(a.text, 'Hammer AI działa – 1 plan od Claude Code czeka na Twoją zgodę.');
    assert.deepEqual(a.action, { label: 'Zobacz plan', href: '/agent#claude' });
    agent._reset();
  } finally {
    ai.setClient(null);
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  // Stripe: the tests run on a test key with the webhook secret set → „tryb testowy”, and the last payment's day.
  const p = rowOf(await connections(), 'payments');
  assert.equal(p.state, 'warn');
  assert.match(p.text, /^Płatności są w trybie testowym Stripe/);
  assert.match(p.notes[0], /^Ostatnia wpłata: \d+ \p{L}+,? \d\d:\d\d\.$/u);
  assert.deepEqual(p.action, { label: 'Zapytaj Hammer AI, jak to ustawić', href: '/agent?temat=platnosci' });
  assert.equal(rowOf(await connections('admin'), 'payments').action, null);
  const { overview } = require('../src/web/connections');
  const rows = (h) => overview({ discord: { status: () => ({ connected: false }) }, ...h }, { owner: true }).rows;
  assert.deepEqual(rows({ paymentsReady: () => false }).at(-1).state, 'bad');
  assert.match(rows({ paymentsReady: () => false }).at(-1).text, /brakuje klucza Stripe \(STRIPE_SECRET_KEY\)\.$/);
  assert.match(rows({ paymentsReady: () => true, paymentsTest: () => false, webhookReady: () => false }).at(-1).text, /brakuje STRIPE_WEBHOOK_SECRET/);
  const live = rows({ paymentsReady: () => true, paymentsTest: () => false, webhookReady: () => true }).at(-1);
  assert.deepEqual([live.state, live.action], ['ok', null]);
});

test('what the panel tells about the launcher is what the launcher really does: its refresh times, read from its own files', { skip: !fs.existsSync(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'news.js')) && 'the launcher is not in this checkout' }, () => {
  const { LAUNCHER_REFRESH, refreshNotes } = require('../src/web/connections');
  const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', ...parts), 'utf8');
  const minutes = (source, re) => {
    const m = re.exec(source);
    assert.ok(m, `not found: ${re}`);
    return m.slice(1).reduce((product, n) => product * Number(String(n).replace(/_/g, '')), 1) / 60_000;
  };
  assert.equal(minutes(read('main', 'news.js'), /const REFRESH_EVERY = (\d+) \* (\d+) \* (\d+);/), LAUNCHER_REFRESH.news);
  assert.match(read('main', 'main.js'), /win\.on\('focus', \(\) => services\?\.news\.refresh\(\)/, 'the launcher asks again when its window comes back');
  assert.equal(minutes(read('main', 'featured.js'), /const TTL = (\d+) \* (\d+) \* (\d+);/), LAUNCHER_REFRESH.featured);
  assert.equal(minutes(read('main', 'social.js'), /contestCache\.at < (\d+) \* ([\d_]+)\)/), LAUNCHER_REFRESH.contest);
  assert.equal(minutes(read('main', 'selfupdate.js'), /const CHECK_EVERY = (\d+) \* (\d+) \* (\d+);/), LAUNCHER_REFRESH.update);
  assert.equal(minutes(read('renderer', 'views', 'shop.js'), /const FRESH_MS = ([\d_]+);/), LAUNCHER_REFRESH.shop);
  const notes = refreshNotes();
  assert.match(notes.news, /zwykle w ciągu 10 minut, a od razu, gdy gracz wróci do okna launchera\.$/);
  assert.match(notes.featured, /zwykle w ciągu 5 minut\.$/);
  assert.match(notes.shop, /gdy gracz otworzy Sklep/);
  assert.deepEqual(Object.keys(notes).sort(), ['alert', 'contest', 'featured', 'news', 'releases', 'season', 'shop', 'things']);
});

// ───────────── In a real browser (screenshots with HS_SHOTS=<dir>) ─────────────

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
const shots = process.env.HS_SHOTS;
const VIEWPORTS = [{ width: 1366, height: 900 }, { width: 390, height: 844 }];
const noSideScroll = (page) =>
  page.evaluate(() => {
    if (document.documentElement.scrollWidth <= window.innerWidth) return true;
    // name what sticks out, so a failure says where to look
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && e.getClientRects().length)
      .slice(0, 6)
      .map((e) => `${e.tagName.toLowerCase()}#${e.id}.${String(e.className).slice(0, 40)} → ${Math.round(e.getBoundingClientRect().right)}`)
      .join(' | ');
  });
/** A signed-in browser page of the owner (or another user) that collects console errors. */
async function openAs(browser, viewport, user = OWNER) {
  const context = await browser.newContext({ viewport });
  await context.route(/^https:\/\/cdn\.discordapp\.com\//, (route) => route.fulfill({ status: 204, body: '' }));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}${process.env.HS_DEBUG ? `\n${e.stack}` : ''}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  fakes.state.user = user;
  await page.goto(`${base}/api/shop/auth/start?next=admin`);
  return { context, page, problems };
}
const launch = () => pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});

test('the Pulpit in a real browser: „Połączenia” with its dots, the button that uploads the coin (asked first), the journal with kinds – also on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await launch();
  try {
    for (const viewport of VIEWPORTS) {
      const w = viewport.width;
      // the coin is missing again
      const coin = [...guild.emojis.cache.values()].find((em) => em.name === emojiName('mlotek'));
      if (coin) guild.emojis.cache.delete(coin.id);
      const { context, page, problems } = await openAs(browser, viewport);
      await page.goto(`${base}/admin`);
      await page.locator('#links .link-row').first().waitFor();
      assert.deepEqual(await page.locator('#links .link-row').evaluateAll((rows) => rows.map((r) => r.dataset.id)), ['discord', 'launcher', 'agent', 'servers', 'payments']);
      assert.match(await page.locator('#links-badge').textContent(), /^\d do sprawdzenia$/);
      const discord = page.locator('#links .link-row[data-id="discord"]');
      assert.equal(await discord.evaluate((n) => n.classList.contains('s-warn')), true);
      assert.equal(await discord.locator('.link-state').textContent(), 'do zrobienia');
      assert.match(await discord.locator('.link-text').textContent(), /brakuje na nim 1 emotki bota \(:hs_mlotek:\)/);
      assert.equal(await page.locator('#links .link-row[data-id="launcher"] .link-state').textContent(), 'działa');
      // every row: a dot that is really drawn, in the state's colour
      const dots = await page.locator('#links .link-row .dot').evaluateAll((list) => list.map((d) => [d.getBoundingClientRect().width, getComputedStyle(d).backgroundColor]));
      assert.ok(dots.every(([width, color]) => width >= 10 && color !== 'rgba(0, 0, 0, 0)'), JSON.stringify(dots));
      assert.equal(await noSideScroll(page), true, 'no sideways scrolling');
      await page.locator('#journal li .j-kind').first().waitFor();
      assert.ok((await page.locator('#journal li .j-label').allTextContents()).includes('Sklep i młotki'));
      assert.ok((await page.locator('#journal li .src').allTextContents()).includes('Bot'));
      if (shots) {
        await page.screenshot({ path: `${shots}/pulpit-${w}.png`, fullPage: true });
        await page.locator('#links-card').screenshot({ path: `${shots}/polaczenia-${w}.png` });
        await page.locator('.journal-card').screenshot({ path: `${shots}/dziennik-panel-${w}.png` });
      }
      // The button asks first; „Anuluj” changes nothing.
      await discord.locator('button', { hasText: 'Wgraj brakujące emotki' }).click();
      await page.locator('#confirm[open]').waitFor();
      assert.equal(await page.locator('#confirm-title').textContent(), 'Wgrać brakujące emotki?');
      assert.match(await page.locator('#confirm-text').textContent(), /Bot wgra na serwer „.+” 1 emotkę – to samo robi komenda \/zbuduj tylko:emojis\./);
      if (shots) await page.screenshot({ path: `${shots}/polaczenia-pytanie-${w}.png` });
      await page.locator('#confirm-no').click();
      assert.equal([...guild.emojis.cache.values()].some((em) => em.name === emojiName('mlotek')), false);
      await discord.locator('button', { hasText: 'Wgraj brakujące emotki' }).click();
      await page.locator('#confirm-yes').click();
      await page.locator('#links .link-row[data-id="discord"].s-ok').waitFor();
      assert.equal([...guild.emojis.cache.values()].some((em) => em.name === emojiName('mlotek')), true, 'uploaded');
      assert.equal(await page.locator('#links .link-row[data-id="discord"] button').count(), 0, 'nothing left to click');
      assert.match(await page.locator('#toast').textContent(), /^Gotowe – wgrane: 1/);
      // the journal shows it within its next look
      await page.locator('#journal li .j-label', { hasText: 'Discord' }).first().waitFor({ timeout: 15_000 });
      assert.equal(await noSideScroll(page), true);
      if (shots) await page.locator('#links-card').screenshot({ path: `${shots}/polaczenia-po-${w}.png` });
      assert.deepEqual(problems, []);
      await context.close();
    }
    // An admin: the same card without the owner's button and without the Hammer AI row.
    const { context, page, problems } = await openAs(browser, VIEWPORTS[0], ADMIN);
    await page.goto(`${base}/admin`);
    await page.locator('#links .link-row').first().waitFor();
    assert.deepEqual(await page.locator('#links .link-row').evaluateAll((rows) => rows.map((r) => r.dataset.id)), ['discord', 'launcher', 'payments']);
    assert.equal(await page.locator('#links .link-row button.primary').count(), 0);
    assert.deepEqual(problems, []);
    await context.close();
  } finally {
    await browser.close();
  }
});

// ───────────── Ways across: every tab ⇄ Hammer AI ─────────────

test('ways across in a real browser: a tab → Hammer AI already on that subject, a card of Hammer AI → the right tab; the launcher note beside the save buttons', { skip: !pw && 'Playwright is not installed' }, async () => {
  const agent = require('../src/web/agent');
  const browser = await launch();
  try {
    for (const viewport of VIEWPORTS) {
      const w = viewport.width;
      const { context, page, problems } = await openAs(browser, viewport);
      page.on('dialog', (d) => d.accept());
      // ── the panel: a strip on the tab, the launcher's times beside the save buttons ──
      await page.goto(`${base}/admin#kody`);
      await page.locator('#tab-kody:not([hidden]) .ai-strip').waitFor();
      const strip = page.locator('#tab-kody > .ai-strip');
      assert.equal(await strip.locator('.ai-strip-text').textContent(), 'Hammer AI zrobi kod rabatowy, kod twórcy z nagrodą i przedmiot na kod.');
      assert.equal(await strip.locator('a').textContent(), 'Zrób to z Hammer AI →');
      assert.equal(await strip.locator('a').getAttribute('href'), '/agent?temat=kody');
      assert.equal(await page.locator('#tab-partnerstwa > .ai-strip a').evaluate((a) => `${a.textContent}|${a.getAttribute('href')}`), 'Zapytaj Hammer AI →|/agent?temat=partnerstwa');
      assert.equal(await page.locator('.tab > .ai-strip').count(), 13, 'every tab but the Pulpit (it has the Hammer AI card)');
      assert.equal(await noSideScroll(page), true);
      if (shots) await page.screenshot({ path: `${shots}/zakladka-kody-${w}.png` });
      const eta = (form) => page.locator(`#${form} .launcher-eta`).textContent();
      assert.equal(await eta('news-form'), 'Launcher zobaczy to przy następnym odświeżeniu – zwykle w ciągu 10 minut, a od razu, gdy gracz wróci do okna launchera.');
      assert.equal(await eta('alert-form'), await eta('news-form'));
      assert.match(await eta('season-form'), /Gra z Hammer Client dostaje motyw przy starcie\.$/);
      assert.equal(await eta('server-form'), 'Launcher zobaczy to przy następnym odświeżeniu listy serwerów – zwykle w ciągu 5 minut.');
      assert.match(await eta('release-form'), /^Zainstalowane launchery sprawdzają nową wersję kilka sekund po starcie i potem co 60 minut/);
      assert.equal(await eta('contest-form'), 'Launcher zobaczy to przy następnym odświeżeniu banera konkursu – zwykle w ciągu 5 minut.');
      for (const form of ['shop-packs-form', 'shop-gift-form', 'shop-prices-form']) assert.match(await eta(form), /^Launcher zobaczy to, gdy gracz otworzy Sklep/);
      assert.equal(await page.locator('.launcher-eta').count(), 10);
      // a link from elsewhere into the open panel (/admin#sklep) opens that tab
      await page.evaluate(() => { location.hash = '#sklep'; });
      await page.locator('#tab-sklep:not([hidden])').waitFor();
      assert.deepEqual(await page.locator('.tabs [aria-selected="true"], .tabs [aria-pressed="true"]').evaluateAll((n) => n.map((b) => b.textContent.replace(/^[^A-Z]+/, ''))), ['Sklep', 'Zniżki, prezent i okazja dnia']);
      await page.locator('#shop-gift-form .launcher-eta').scrollIntoViewIfNeeded();
      assert.equal(await noSideScroll(page), true);
      if (shots) await page.screenshot({ path: `${shots}/zakladka-sklep-launcher-${w}.png` });
      await page.evaluate(() => { location.hash = '#nie-ma-takiej'; });
      assert.equal(await page.locator('#tab-sklep').isHidden(), false, 'an unknown tab changes nothing');
      // ── the strip leads to Hammer AI, pointed at the subject ──
      agent.chatClear();
      agent.chatPush([
        { role: 'owner', text: 'Daj Notchowi 100 młotków i zrób kod LATO.' },
        { role: 'ai', text: 'Przygotowałem dwie karty.', id: 'c0ffee000001', actions: [
          { kind: 'panel', type: 'hammers', fields: { nick: 'Notch', amount: 100, note: 'za pomoc' } },
          { kind: 'panel', type: 'promo', fields: { code: 'LATO' }, done: { note: 'Dodano kod LATO (−20%)', at: Date.now() } },
        ] },
      ]);
      await page.goto(`${base}/admin#kody`);
      await page.locator('#tab-kody > .ai-strip a').click();
      await page.waitForURL(/\/agent\?temat=kody$/);
      await page.locator('#topic:not([hidden])').waitFor();
      assert.equal(await page.locator('#topic-title').textContent(), 'Kody');
      assert.equal(await page.locator('#topic-can').textContent(), 'Hammer AI zrobi kod rabatowy, kod twórcy z nagrodą w młotkach i przedmiot na kod.');
      assert.equal(await page.locator('#topic-back').getAttribute('href'), '/admin#kody');
      assert.equal(await page.locator('#ask').inputValue(), 'Jakie kody rabatowe i kody twórców są aktywne i ile było z nich zakupów?', 'the question waits in the box – nothing was sent');
      assert.equal(agent.chatList().length, 2, 'opening the page asks nothing');
      // a question to finish goes into the box, with the cursor at its end
      await page.locator('#topic-chips .chip', { hasText: 'Kod twórcy' }).click();
      assert.equal(await page.locator('#ask').inputValue(), 'Zrób kod twórcy dla ');
      // ── Hammer AI's cards lead back to the right tab ──
      const cards = page.locator('#chat .draft.action');
      await cards.first().waitFor();
      assert.equal(await cards.nth(0).locator('a.panel-go').evaluate((a) => `${a.textContent}|${a.getAttribute('href')}`), 'albo zrób to w panelu →|/admin#mlotki');
      assert.equal(await cards.nth(1).locator('a.panel-go').evaluate((a) => `${a.textContent}|${a.getAttribute('href')}`), 'Otwórz w panelu →|/admin#kody');
      assert.equal(await noSideScroll(page), true);
      if (shots) await page.screenshot({ path: `${shots}/hammer-ai-temat-${w}.png` });
      // „Zrób to” → done, and the way to see it in the panel
      await cards.nth(0).locator('button', { hasText: 'Zrób to' }).click();
      await cards.nth(0).locator('a.panel-go', { hasText: 'Zobacz to w panelu →' }).waitFor();
      assert.equal(await cards.nth(0).locator('a.panel-go').getAttribute('href'), '/admin#mlotki');
      // the journal in Hammer AI: the same list, kinds with icons, links into the panel
      await page.goto(`${base}/agent?temat=kody#panel`);
      await page.locator('#journal li .j-kind').first().waitFor();
      const firstLine = page.locator('#journal li').first();
      assert.deepEqual([await firstLine.locator('.j-label').textContent(), await firstLine.locator('.src').textContent(), await firstLine.locator('a').getAttribute('href')], ['Sklep i młotki', 'Hammer AI', '/admin#sklep']);
      assert.ok((await page.locator('#journal li .src').allTextContents()).includes('Bot'));
      await page.locator('#journal-filter button[data-source="bot"]').click();
      assert.deepEqual([...new Set(await page.locator('#journal li .src').allTextContents())], ['Bot']);
      await page.locator('#journal-filter button[data-source=""]').click();
      assert.equal(await noSideScroll(page), true);
      if (shots) {
        await page.locator('#journal').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${shots}/hammer-ai-dziennik-${w}.png` });
      }
      // „✕” puts the strip away and cleans the address; an unknown subject or markup in the address shows nothing
      await page.locator('#topic-close').click();
      assert.equal(await page.locator('#topic').isHidden(), true);
      assert.equal(new URL(page.url()).search, '');
      for (const bad of ['nie-ma', '<img src=x onerror=alert(1)>', 'kody"><b>x', '__proto__', 'constructor']) {
        await page.goto(`${base}/agent?temat=${encodeURIComponent(bad)}`);
        await page.locator('#chips').waitFor();
        assert.equal(await page.locator('#topic').isHidden(), true, bad);
        assert.equal(await page.locator('#ask').inputValue(), '', bad);
        assert.equal(await page.locator('#topic img, #topic-chips *').count(), 0);
      }
      assert.deepEqual(problems, []);
      await context.close();
    }
    // An admin has no Hammer AI: no strips – the launcher notes are there for everybody.
    const { context, page, problems } = await openAs(browser, VIEWPORTS[0], ADMIN);
    await page.goto(`${base}/admin#aktualnosci`);
    await page.locator('#news-form .launcher-eta').waitFor();
    assert.equal(await page.locator('.ai-strip').count(), 0);
    assert.deepEqual(problems, []);
    await context.close();
  } finally {
    agent.chatClear();
    await browser.close();
  }
});

// ───────────── Hammer AI knows the whole panel (src/web/agentmore.js) ─────────────

test('a long answer of stan_panelu stays whole JSON: the longest lists are shortened and named, nothing is cut mid-text', () => {
  const more = require('../src/web/agentmore');
  const small = { a: 1, lista: ['x', 'y'] };
  assert.equal(more.fit(small), JSON.stringify(small), 'what fits goes out untouched');
  const big = {
    waluta: 'PLN',
    kody_rabatowe: Array.from({ length: 40 }, (_, i) => ({ kod: `KOD${i}`, rabat: '−10%', opis: 'x'.repeat(120) })),
    partnerstwa: { partnerzy: 30, lista: Array.from({ length: 30 }, (_, i) => ({ nazwa: `Partner ${i}`, opis: 'y'.repeat(90) })) },
    gdzie_kliknac: more.WHERE,
  };
  assert.ok(JSON.stringify(big).length > 9000);
  const text = more.fit(big);
  assert.ok(text.length <= more.LIMIT, `fits (${text.length})`);
  const back = JSON.parse(text); // (the old answer was sliced at 6000 characters – broken JSON)
  assert.equal(back.waluta, 'PLN');
  assert.deepEqual(back.gdzie_kliknac, more.WHERE, 'what is not a list is never shortened');
  assert.ok(back.kody_rabatowe.length >= 1 && back.kody_rabatowe.length < 40);
  assert.deepEqual(back.kody_rabatowe[0], big.kody_rabatowe[0], 'the first entries stay as they were');
  assert.equal(back.skrocone.jak_zobaczyc_calosc, 'dzial_panelu z nazwą działu');
  assert.equal(back.skrocone.listy.kody_rabatowe, `${back.kody_rabatowe.length} z 40`);
  assert.equal(back.skrocone.listy['partnerstwa.lista'], `${back.partnerstwa.lista.length} z 30`);
  assert.equal(big.kody_rabatowe.length, 40, 'the caller\'s own object is not touched');
  // nothing to shorten: a short, whole answer that says what to ask for instead
  const flat = JSON.parse(more.fit({ a: 'z'.repeat(9000), b: 1 }));
  assert.deepEqual(flat.dzialy, ['a', 'b']);
});

test('Hammer AI knows the whole panel: connections, partners and streamers, contests, featured servers, the season and orders in stan_panelu; one area in full; cards for a featured server and the season – the launcher gets them at once', async () => {
  const ai = require('../src/features/ai/client');
  const agent = require('../src/web/agent');
  const agentPanel = require('../src/web/agentpanel');
  const more = require('../src/web/agentmore');
  const partnersLib = require('../src/features/partners');
  agent.chatClear();
  // In the panel: a streamer of their own and a partner with a Minecraft server (it goes to the featured list by itself).
  ok(await admin('POST', 'partners', { body: { name: 'Streamik', kind: 'streamer', description: 'Streamuje survival i budowanie – wieczorami, prawie codziennie.', twitch: 'https://twitch.tv/Streamik' } }));
  ok(await admin('POST', 'partners', { body: { name: 'Blokowo', kind: 'minecraft', description: 'Skyblock z ekonomią i działkami.', address: 'Play.Blokowo.pl', mc: '1.21.4', loader: 'fabric', tags: 'skyblock' } }));
  try {
    assert.deepEqual(agentPanel.TOOLS.map((t) => t.name).slice(-3), ['dzial_panelu', 'polecany_serwer', 'motyw_sezonowy']);
    for (const t of more.TOOLS) {
      assert.equal(t.strict, true);
      assert.deepEqual(t.input_schema.required, Object.keys(t.input_schema.properties), `${t.name}: a strict schema names every field`);
    }
    const asked = [];
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a1', name: 'stan_panelu', input: {} }, { type: 'tool_use', id: 'a2', name: 'dzial_panelu', input: { dzial: 'partnerstwa' } }, { type: 'tool_use', id: 'a3', name: 'dzial_panelu', input: { dzial: '__proto__' } }] },
      {
        stop_reason: 'tool_use',
        content: [
          { type: 'tool_use', id: 'a4', name: 'polecany_serwer', input: { operacja: 'dodaj', nazwa: 'Hammer SMP', adres: 'Play.HammerSMP.pl:25566', opis: 'Survival bez gryfów.', tagi: 'survival, SMP', wersja_minecrafta: '1.21.8', loader: 'fabric' } },
          { type: 'tool_use', id: 'a5', name: 'motyw_sezonowy', input: { tryb: 'normal' } },
          { type: 'tool_use', id: 'a6', name: 'polecany_serwer', input: { operacja: 'usun', nazwa: 'blokowo', adres: '', opis: '', tagi: '', wersja_minecrafta: '', loader: '' } },
          { type: 'tool_use', id: 'a7', name: 'polecany_serwer', input: { operacja: 'dodaj', nazwa: 'Drugi', adres: 'play.blokowo.pl', opis: 'Ten sam adres.', tagi: '', wersja_minecrafta: '', loader: '' } },
          { type: 'tool_use', id: 'a8', name: 'polecany_serwer', input: { operacja: 'dodaj', nazwa: 'Zły adres', adres: 'https://x', opis: 'Opis.', tagi: '', wersja_minecrafta: '', loader: '' } },
          { type: 'tool_use', id: 'a9', name: 'polecany_serwer', input: { operacja: 'usun', nazwa: 'Nie ma takiego', adres: '', opis: '', tagi: '', wersja_minecrafta: '', loader: '' } },
          { type: 'tool_use', id: 'a10', name: 'motyw_sezonowy', input: { tryb: 'auto' } },
        ],
      },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Trzy karty czekają pod odpowiedzią.' }] },
    ];
    ai.setClient({ beta: { messages: { create: async (params) => (asked.push(structuredClone(params)), { model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
    const res = ok(await call('POST', '/api/agent/chat', { body: { text: 'Co słychać w panelu? Dodaj Hammer SMP do polecanych, wyłącz święta i zdejmij Blokowo.' } }));
    assert.match(asked[0].system[0].text, /stan_panelu mówi też o połączeniach[\s\S]*dzial_panelu[\s\S]*polecany_serwer[\s\S]*motyw_sezonowy[\s\S]*gdzie_kliknac/);
    const answers = Object.fromEntries(asked.slice(1).flatMap((a) => a.messages.at(-1).content).map((r) => [r.tool_use_id, r.content]));

    // ── stan_panelu: the old areas and the newer ones, whole JSON ──
    assert.ok(answers.a1.length <= more.LIMIT);
    if (process.env.HS_DEBUG) console.log(answers.a1.length, answers.a1);
    const state = JSON.parse(answers.a1);
    for (const key of ['waluta', 'plany_hammer_plus', 'kody_rabatowe', 'sklep', 'polaczenia', 'partnerstwa', 'konkursy', 'polecane_serwery', 'motyw_sezonowy', 'ostatnie_ogloszenia', 'zamowienia', 'wiadomosci', 'galeria', 'gdzie_kliknac']) assert.ok(key in state, key);
    assert.deepEqual(state.polaczenia.map((r) => r.co), ['Discord', 'Launcher', 'Hammer AI', 'Adresy serwerów graczy', 'Płatności (Stripe)'], 'the very rows of the Pulpit\'s card');
    assert.ok(state.polaczenia.every((r) => ['działa', 'działa, ale coś czeka', 'nie działa', 'nieużywane'].includes(r.stan) && r.opis));
    assert.deepEqual([state.partnerstwa.partnerzy, state.partnerstwa.streamerzy], [1, 1]);
    assert.match(state.partnerstwa.miejsce_na_discordzie, /posty na forum.*własny kanał ma 0.*Edytuj → „Własny kanał”/);
    const streamik = state.partnerstwa.lista.find((p) => p.nazwa === 'Streamik');
    assert.deepEqual([streamik.rodzaj, streamik.streamy, streamik.na_discordzie], ['Streamer / Media', ['Twitch'], 'post na forum']);
    const blokowo = state.partnerstwa.lista.find((p) => p.nazwa === 'Blokowo');
    assert.deepEqual([blokowo.serwer_minecraft, blokowo.w_polecanych], ['play.blokowo.pl', true]);
    assert.deepEqual(state.polecane_serwery.lista.map((s) => [s.nazwa, s.adres, s.tagi.includes('partner')]), [['Blokowo', 'play.blokowo.pl', true]]);
    assert.equal(state.motyw_sezonowy.ustawienie, 'Automatycznie (1 grudnia – 6 stycznia)');
    assert.match(state.motyw_sezonowy.teraz, /wygląd$/);
    assert.equal(state.konkursy.ile, 0);
    assert.equal(typeof state.zamowienia.oplacone_30_dni.ile, 'number');
    assert.equal(state.gdzie_kliknac['partner albo streamer (dodanie, zmiana, bump, usunięcie, logo)'], 'Discord → Partnerzy i streamerzy');
    assert.ok(!/giveaway/i.test(answers.a1), 'giveaways come with their own change – nothing is said about them here');
    // never a secret: states are words
    for (const secret of [env.stripeKey, env.token, env.web?.clientSecret, process.env.HAMMER_PLUS_PRIVATE_KEY].filter((s) => typeof s === 'string' && s.length > 5)) assert.ok(!JSON.stringify(answers).includes(secret));
    // ── one area in full; a name that is not an area is answered with the list ──
    const area = JSON.parse(answers.a2);
    assert.deepEqual(Object.keys(area), ['partnerstwa']);
    assert.deepEqual(area.partnerstwa.lista.map((p) => p.nazwa).sort(), ['Blokowo', 'Streamik']);
    assert.match(answers.a3, /^Nie ma działu „__proto__”\. Działy: waluta, /);

    // ── the cards ──
    assert.match(answers.a4, /^Karta „Polecany serwer Hammer SMP \(play\.hammersmp\.pl:25566\)” jest pod Twoją odpowiedzią/);
    assert.match(answers.a5, /^Karta „Motyw sezonowy: Zwykły”/);
    assert.match(answers.a6, /^Karta „Zdejmij polecany serwer Blokowo”[\s\S]*To serwer partnera albo streamera/);
    assert.equal(answers.a7, 'Serwer play.blokowo.pl jest już na liście polecanych jako „Blokowo”.');
    assert.match(answers.a8, /^Podaj adres serwera jako host albo host:port/);
    assert.match(answers.a9, /^Nie ma takiego serwera na liście polecanych\. Są: Blokowo \(play\.blokowo\.pl\)\./);
    assert.match(answers.a10, /jest już ustawiony na „Automatycznie/);
    const cards = res.answer.actions;
    assert.deepEqual(cards.map((c) => [c.kind, c.type, c.op ?? null]), [['panel', 'featured', 'add'], ['panel', 'season', null], ['panel', 'featured', 'remove']]);
    assert.deepEqual(cards[0].fields, { name: 'Hammer SMP', address: 'play.hammersmp.pl:25566', description: 'Survival bez gryfów.', tags: 'survival, smp', mc: '1.21.8', loader: 'fabric' });
    assert.deepEqual([cards[0].refresh, cards[1].refresh], [5, 10], 'the launcher\'s own refresh times go with the cards');
    assert.deepEqual(cards[1].fields, { mode: 'normal', before: 'auto' });
    assert.deepEqual([cards[2].fields.name, cards[2].fields.partner], ['Blokowo', true]);
    // Nothing changed yet – a card is a proposal.
    assert.deepEqual(ok(await call('GET', '/api/launcher/featured', { who: null })).servers.map((s) => s.name), ['Blokowo']);
    assert.equal(webStore.getSeason().mode, 'auto');

    // ── „Zrób to”: what the page sends for each card – the panel's own API, and the launcher's API has it at once ──
    const f = cards[0].fields;
    ok(await admin('POST', 'featured', { body: { name: f.name, address: f.address, description: f.description, tags: f.tags, mc: f.mc, loader: f.loader } }));
    assert.deepEqual(ok(await call('GET', '/api/launcher/featured', { who: null })).servers.map((s) => [s.name, s.address, s.mc, s.loader]), [['Blokowo', 'play.blokowo.pl', '1.21.4', 'fabric'], ['Hammer SMP', 'play.hammersmp.pl:25566', '1.21.8', 'fabric']]);
    ok(await admin('DELETE', `featured/${encodeURIComponent(cards[2].fields.id)}`));
    assert.deepEqual(ok(await call('GET', '/api/launcher/featured', { who: null })).servers.map((s) => s.name), ['Hammer SMP']);
    assert.equal(ok(await admin('PUT', 'season', { body: { mode: cards[1].fields.mode } })).mode, 'normal');
    const lines = (await journal()).map((i) => i.text).join('\n');
    assert.match(lines, /⭐ Polecany serwer w launcherze: \*\*Hammer SMP\*\*/);
    assert.match(lines, /⭐ Usunięto polecany serwer: \*\*Blokowo\*\*/);
    assert.match(lines, /🎄 Motyw sezonowy: Zwykły/);
    // an admin and a stranger have no Hammer AI
    assert.equal((await call('POST', '/api/agent/chat', { who: 'admin', body: { text: 'stan' } })).status, 403);
    assert.equal((await call('POST', '/api/agent/chat', { who: null, body: { text: 'stan' } })).status, 401);
  } finally {
    ai.setClient(null);
    agent.chatClear();
    ok(await admin('PUT', 'season', { body: { mode: 'auto' } }));
    for (const s of website.panelFeatured.list()) await website.panelFeatured.remove(s.id);
    for (const p of [...partnersLib.list(guild.id)]) await partnersLib.remove(guild, p.id);
  }
});

test('the two more cards in a real browser: a featured server added and taken off, the season theme – fields to correct, „Zrób to”, the way to the right tab, when the launcher shows it', { skip: !pw && 'Playwright is not installed' }, async () => {
  const agent = require('../src/web/agent');
  const browser = await launch();
  try {
    for (const viewport of VIEWPORTS) {
      const w = viewport.width;
      const old = ok(await admin('POST', 'featured', { body: { name: `Stary ${w}`, address: `stary${w}.example.pl`, description: 'Do zdjęcia.', tags: 'survival' } })).server;
      agent.chatClear();
      agent.chatPush([
        { role: 'owner', text: 'Dodaj Hammer SMP do polecanych, zdejmij stary serwer i wyłącz święta.' },
        { role: 'ai', text: 'Trzy karty czekają – popraw pola, jeśli trzeba.', id: `c0ffee0002${w}`.slice(0, 12).padEnd(12, '0'), actions: [
          { kind: 'panel', type: 'featured', op: 'add', refresh: 5, loaders: ['fabric', 'quilt', 'forge', 'neoforge', 'vanilla'], fields: { name: `Hammer SMP ${w}`, address: `smp${w}.example.pl:25566`, description: 'Survival bez gryfów.', tags: 'survival, smp', mc: '1.21.8', loader: 'fabric' } },
          { kind: 'panel', type: 'featured', op: 'remove', refresh: 5, fields: { id: old.id, name: old.name, address: old.address, partner: false } },
          { kind: 'panel', type: 'season', refresh: 10, labels: { auto: 'Automatycznie (1 grudnia – 6 stycznia)', christmas: 'Świąteczny', normal: 'Zwykły' }, fields: { mode: 'normal', before: 'auto' } },
        ] },
      ]);
      const { context, page, problems } = await openAs(browser, viewport);
      page.on('dialog', (d) => d.accept());
      await page.goto(`${base}/agent`);
      const cards = page.locator('#chat .draft.action');
      await cards.nth(2).waitFor();
      assert.deepEqual(await cards.locator('> b').allTextContents(), ['⭐ Polecany serwer w launcherze', '⭐ Polecany serwer w launcherze', '🎄 Motyw sezonowy']);
      assert.deepEqual(await cards.locator('a.panel-go').evaluateAll((list) => list.map((a) => a.getAttribute('href'))), ['/admin#serwery', '/admin#serwery', '/admin#motyw']);
      assert.deepEqual(await cards.locator('.card-eta').allTextContents(), [
        'Launcher pokaże go przy następnym odświeżeniu – zwykle w ciągu 5 minut.',
        'Launcher przestanie go pokazywać przy następnym odświeżeniu – zwykle w ciągu 5 minut.',
        'Launcher zmieni wygląd przy następnym odświeżeniu – zwykle w ciągu 10 minut.',
      ]);
      assert.equal(await cards.nth(0).locator('select').inputValue(), 'fabric');
      assert.equal(await cards.nth(2).locator('.hint').textContent(), 'Teraz: Automatycznie (1 grudnia – 6 stycznia).');
      assert.equal(await noSideScroll(page), true);
      if (shots) {
        await cards.nth(0).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${shots}/hammer-ai-karty-${w}.png` });
      }
      // the owner corrects a field, then „Zrób to” (the browser's question is answered „OK”)
      await cards.nth(0).locator('input').nth(2).fill('Survival bez gryfów – popraw.');
      await cards.nth(0).locator('button', { hasText: 'Zrób to' }).click();
      await cards.nth(0).locator('a.panel-go', { hasText: 'Zobacz to w panelu →' }).waitFor();
      assert.match(await cards.nth(0).textContent(), new RegExp(`✓ Polecany serwer Hammer SMP ${w} \\(smp${w}\\.example\\.pl:25566\\) jest na liście launchera`));
      await cards.nth(1).locator('button', { hasText: 'Zrób to' }).click();
      await cards.nth(1).locator('a.panel-go', { hasText: 'Zobacz to w panelu →' }).waitFor();
      await cards.nth(2).locator('button', { hasText: 'Zrób to' }).click();
      await cards.nth(2).locator('a.panel-go', { hasText: 'Zobacz to w panelu →' }).waitFor();
      assert.match(await cards.nth(2).textContent(), /✓ Motyw sezonowy: Zwykły/);
      // the launcher's API has all of it at once
      const servers = ok(await call('GET', '/api/launcher/featured', { who: null })).servers;
      assert.deepEqual(servers.filter((s) => s.name.endsWith(` ${w}`)).map((s) => [s.name, s.description]), [[`Hammer SMP ${w}`, 'Survival bez gryfów – popraw.']]);
      assert.equal(webStore.getSeason().mode, 'normal');
      // the way back lands on the tab, where the new server is listed
      await cards.nth(0).locator('a.panel-go').click();
      await page.waitForURL(/\/admin#serwery$/);
      await page.locator('#tab-serwery:not([hidden])').waitFor();
      await page.locator('#tab-serwery').getByText(`Hammer SMP ${w}`).first().waitFor();
      assert.deepEqual(problems, []);
      await context.close();
      ok(await admin('PUT', 'season', { body: { mode: 'auto' } }));
    }
  } finally {
    agent.chatClear();
    for (const s of website.panelFeatured.list()) await website.panelFeatured.remove(s.id);
    await browser.close();
  }
});

// ───────────── The launcher gets a save at once ─────────────
// (last in the file: its lines would push the bot's own lines off the Pulpit's short journal the browser tests look at)

test('a save in the panel is in the launcher\'s API with the very next request – nothing to restart, nothing kept back on the server: news, the alert bar, the season theme, the shop', async () => {
  const feed = async () => await call('GET', '/api/launcher/news', { who: null });
  const shopOf = async () => await call('GET', '/api/launcher/shop', { who: null, headers: sessionOf('Notch') });
  const dealBefore = ok(await admin('GET', 'shop')).deal;
  let newsId = null;
  try {
    // a news item
    const item = ok(await admin('POST', 'news', { body: { title: 'Zgranie panelu z launcherem', body: 'Zapis w panelu – launcher ma to od razu.', discord: false } })).item;
    newsId = item.id;
    const first = await feed();
    assert.equal(ok(first).news[0].title, 'Zgranie panelu z launcherem');
    assert.equal(first.headers.get('cache-control'), 'no-cache', 'the launcher is never handed an old copy');
    // the alert bar: on, then off
    ok(await admin('PUT', 'alert', { body: { text: 'Przerwa techniczna o 20:00', level: 'warning', hours: null } }));
    const alert = ok(await feed()).alert;
    assert.deepEqual([alert.text, alert.level], ['Przerwa techniczna o 20:00', 'warning']);
    ok(await admin('DELETE', 'alert'));
    assert.equal(ok(await feed()).alert, null);
    // the season theme
    ok(await admin('PUT', 'season', { body: { mode: 'christmas' } }));
    assert.equal(ok(await feed()).season, 'christmas');
    ok(await admin('PUT', 'season', { body: { mode: 'normal' } }));
    assert.equal(ok(await feed()).season, null);
    // the shop: „Okazja dnia” switched off and on – the launcher asks when the player opens the Sklep
    ok(await admin('PUT', 'shop/settings', { body: { deal: 0 } }));
    const off = await shopOf();
    assert.equal(ok(off).shop.deal, null);
    assert.equal(off.headers.get('cache-control'), 'no-store');
    ok(await admin('PUT', 'shop/settings', { body: { deal: 45 } }));
    assert.equal(ok(await shopOf()).shop.deal.percent, 45);
    // the featured list may be kept by the launcher's own HTTP cache for as long as the panel says – not longer
    const { LAUNCHER_REFRESH } = require('../src/web/connections');
    assert.equal((await call('GET', '/api/launcher/featured', { who: null })).headers.get('cache-control'), `public, max-age=${LAUNCHER_REFRESH.featured * 60}`);
  } finally {
    if (newsId) await admin('DELETE', `news/${newsId}`);
    await admin('DELETE', 'alert');
    await admin('PUT', 'season', { body: { mode: 'auto' } });
    await admin('PUT', 'shop/settings', { body: { deal: dealBefore } });
  }
});
