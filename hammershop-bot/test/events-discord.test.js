'use strict';

// „Wydarzenia” on Discord (src/features/events.js – the owner, 31 December): #📅 wydarzenia with its one live card, a card and one
// ping when something starts, the calendar the bot keeps – and never touches what a person made –, and a server built before all this.
// Against the fake server, which checks everything like Discord does.
process.env.HS_TEST_PROFILE = 'launcher';
const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const webStore = require('../src/web/store');
const web = require('../src/web/events');
const shop = require('../src/web/shop');
const events = require('../src/features/events');
const layoutsync = require('../src/features/layoutsync');
const selfroles = require('../src/features/selfroles');
const website = require('../src/features/website');
const refresh = require('../src/builder/refresh');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const at = (text) => Date.parse(text);
const NYE = at('2026-12-31T12:00:00+01:00');
const MC = 'a'.repeat(32);
let guild;
const clock = (ms) => test.mock.timers.setTime(ms);
const channel = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const cards = () => channel('events').messageList;
const calendar = () => [...guild.scheduledEvents.cache.values()].sort((a, b) => a.scheduledStartTime - b.scheduledStartTime);
const round = () => events.round(guild.client);
/** The calendar without the seasons. */
const plain = () => calendar().filter((e) => !/Sezon/.test(e.name));
const mentions = (m) => m.body.allowedMentions?.roles ?? [];

test.before(async () => {
  test.mock.timers.enable({ apis: ['Date'], now: NYE });
  env.web.publicUrl = 'https://hammerclient.com';
  webStore.load();
  guild = new FakeGuild({ ownerId: '1' });
  website._setClient(guild.client);
  await buildServer({ guild, mode: 'add', invokerId: '1' });
});
test.after(() => test.mock.timers.reset());
function fresh(now) {
  clock(now);
  const d = webStore.shop(true);
  for (const k of ['events', 'seasons', 'prizes']) delete d[k];
  d.wallets = {};
  const weeks = Object.fromEntries([now, now + 7 * DAY].map((t) => [web.weekOf(t), now]));
  d.events = { settings: { on: false }, weeks, list: [] };
}

test('the pictures of every card are there', () => {
  for (const kind of [...Object.keys(events.BANNERS)]) assert.ok(fs.statSync(events.bannerPath(kind)).size > 10_000, kind);
  assert.ok(fs.statSync(require('../src/features/lfg').bannerPath).size > 10_000);
});

test('New Year: the calendar knows Sezon 1 ahead; at midnight one card with one ping, and the calendar shows it as running', async () => {
  fresh(NYE);
  await round();
  assert.equal(cards().length, 1, 'only the live card');
  const live = cards()[0];
  assert.match(textOf(live.body), /Teraz nic nie trwa/);
  assert.match(textOf(live.body), /Sezon 1 · Kuźnia Feniksa\*\* – start <t:1798758000:f>/);
  assert.deepEqual(calendar().map((e) => [e.name, +e.scheduledStartTime, +e.scheduledEndTime, e.status, e.entityMetadata.location]), [['🏅 Sezon 1 · Kuźnia Feniksa', at('2027-01-01T00:00:00+01:00'), at('2027-01-02T00:00:00+01:00'), 1, 'hammerclient.com/sezon']]);
  const edits = live.edits ?? 0;
  await round();
  assert.equal(live.edits ?? 0, edits, 'nothing changed – nothing is edited');
  assert.equal(calendar()[0].edits, undefined);

  clock(at('2027-01-01T00:00:30+01:00'));
  await round();
  assert.equal(cards().length, 2);
  const [news, board] = cards();
  assert.match(textOf(news.body), /Sezon 1 · Kuźnia Feniksa/);
  assert.match(textOf(news.body), /Na 30\. poziomie czeka: \*\*Skrzydła/);
  assert.match(textOf(news.body), /raz dziennie za 10, 20, 30 i 60 minut/);
  assert.doesNotMatch(textOf(news.body), /\d+ XP/);
  assert.deepEqual(mentions(news), [db.roleId(guild.id, 'pingEvents')]);
  assert.ok(textOf(news.body).includes(`<@&${db.roleId(guild.id, 'pingEvents')}>`));
  assert.ok(JSON.stringify(news.components).includes('https://hammerclient.com/sezon'));
  assert.notEqual(board.id, live.id, 'the live card is the newest message again');
  assert.match(textOf(board.body), /Teraz trwa\n> 🏅 \*\*Sezon 1 · Kuźnia Feniksa/);
  assert.equal(calendar()[0].status, 2, 'running');
  await round();
  assert.equal(cards().length, 2, 'told once');
  clock(at('2027-01-02T00:01:00+01:00'));
  await round();
  assert.deepEqual(calendar().map((e) => e.name), ['🏅 Sezon 2 · Lodowe Serce'], 'a day later the start is over; the next one is known');
});

test('a server that hears of it in the middle of a season: no late „wystartował”', async () => {
  fresh(at('2027-01-10T12:00:00+01:00'));
  delete db.guild(guild.id).eventsBoard.season;
  await round();
  assert.equal(cards().length, 1, 'the live card only – the news of 1 January left after its week');
  assert.doesNotMatch(textOf(cards()[0].body), /wystartował/);
  assert.equal(db.guild(guild.id).eventsBoard.season, 1);
});

test('a mission: nowhere before it starts, then a card with a ping, on the live card and in the calendar; its end says who did it', async () => {
  const start = at('2027-01-12T16:35:00+01:00');
  fresh(start - 2 * HOUR);
  const list = webStore.shop(true).events.list;
  list.push({ id: 'aaaaaaaaaa', source: 'random', kind: 'play', minutes: 30, hammers: 100, xp: 0, from: start, until: at('2027-01-12T23:59:00+01:00'), ping: true, at: start, by: null });
  await round();
  const quiet = cards().length;
  assert.doesNotMatch(cards().map((m) => textOf(m.body)).join('\n'), /Zagraj 30 minut|Niespodzianka/);
  assert.equal(plain().length, 0);

  clock(start + 20_000);
  const lines = await round();
  assert.deepEqual(lines, ['📅 Ruszyło: **Zagraj 30 minut** – 100 młotków, do 12 stycznia 2027, 23:59']);
  assert.equal(cards().length, quiet + 1);
  const news = cards().at(-2);
  assert.match(textOf(news.body), /# 🎯 Misja: zagraj 30 minut/);
  assert.match(textOf(news.body), /\*\*100 (?:🔨|<:hs_mlotek:\d+>)\*\* za \*\*30 minut\*\* gry/);
  assert.deepEqual(mentions(news), [db.roleId(guild.id, 'pingEvents')]);
  assert.match(textOf(cards().at(-1).body), /🎯 \*\*Zagraj 30 minut\*\*/);
  assert.deepEqual(plain().map((e) => [e.name, e.status]), [['🎯 Zagraj 30 minut', 2]]);
  await round();
  assert.equal(cards().length, quiet + 1);

  web.play({ mc: MC, name: 'Ola' }, 5, { now: start + 6 * MIN });
  for (let t = 11; t <= 36; t += 5) web.play({ mc: MC, name: 'Ola' }, 5, { now: start + t * MIN });
  assert.equal(shop.balanceOf(MC), 100);
  clock(at('2027-01-13T00:06:00+01:00'));
  assert.deepEqual(await round(), ['📅 Koniec: **Zagraj 30 minut** – grało 1, nagrodę ma 1 (razem 100 🔨)']);
  assert.match(textOf(news.body), /zakończone\nZrobiło ją \*\*1 gracz\*\*/);
  assert.deepEqual(mentions(news), [], 'nobody is pinged by the edit');
  assert.equal(news.files.length, 0, 'the picture went with it');
  assert.equal(plain().length, 0);
  clock(at('2027-01-20T12:00:00+01:00'));
  await round();
  assert.ok(!cards().includes(news), 'a week later the card is gone');
});

test("the owner's event: in the calendar and under „Wkrótce” at once, changed and taken off with it; without a ping when they say so", async () => {
  const now = at('2027-01-22T12:00:00+01:00');
  fresh(now);
  const e = web.create({ title: 'Turniej *budowania*', text: 'Wpadnij na czat!', from: now + 2 * DAY, until: now + 2 * DAY + 3 * HOUR, ping: false }, { by: '1', now });
  await round();
  assert.match(textOf(cards().at(-1).body), /Wkrótce[\s\S]*Turniej \\\*budowania\\\*/);
  assert.deepEqual(calendar().map((x) => [x.name, +x.scheduledStartTime, x.description]), [['📣 Turniej *budowania*', now + 2 * DAY, 'Wpadnij na czat!'], ['🏅 Sezon 2 · Lodowe Serce', at('2027-02-01T00:00:00+01:00'), calendar()[1].description]]);
  web.edit(e.id, { from: now + 3 * DAY, until: now + 3 * DAY + 3 * HOUR }, { now });
  await round();
  assert.equal(+calendar()[0].scheduledStartTime, now + 3 * DAY);
  clock(now + 3 * DAY + 10_000);
  await round();
  const news = cards().at(-2);
  assert.match(textOf(news.body), /# 📣 Turniej/);
  assert.deepEqual(mentions(news), []);
  assert.equal(calendar()[0].status, 2);
  web.remove(e.id);
  await round();
  assert.deepEqual(calendar().map((x) => x.name), ['🏅 Sezon 2 · Lodowe Serce']);
  assert.match(textOf(news.body), /zakończone/);
});

test('giveaways are in the calendar until their end; what a person made or deleted there is left alone', async () => {
  const now = at('2027-01-25T12:00:00+01:00');
  fresh(now);
  const hand = await guild.scheduledEvents.create({ name: 'Impreza Oli', scheduledStartTime: new Date(now + DAY), scheduledEndTime: new Date(now + DAY + HOUR), privacyLevel: 2, entityType: 3, entityMetadata: { location: 'u Oli' } });
  db.guild(guild.id).giveaways.gw1 = { id: 'gw1', prize: '**1000** młotków', endsAt: now + 5 * HOUR, createdAt: now - HOUR, ended: false, entries: [], winners: [] };
  await round();
  assert.deepEqual(calendar().map((x) => [x.name, x.status]), [['🎉 Giveaway: 1000 młotków', 2], ['Impreza Oli', 1], ['🏅 Sezon 2 · Lodowe Serce', 1]]);
  db.guild(guild.id).giveaways.gw1.endsAt = now + 8 * HOUR;
  await round();
  assert.equal(+calendar()[0].scheduledEndTime, now + 8 * HOUR);
  // somebody of the team takes the season off the calendar: it stays off
  guild.scheduledEvents.cache.delete(calendar().at(-1).id);
  require('../src/web/seasons').save(2, { line: 'Inne zdanie.' }, { by: '1', now });
  await round();
  await round();
  assert.deepEqual(calendar().map((x) => x.name), ['🎉 Giveaway: 1000 młotków', 'Impreza Oli']);
  db.guild(guild.id).giveaways.gw1.ended = true;
  await round();
  assert.deepEqual(calendar().map((x) => x.id), [hand.id]);
  delete db.guild(guild.id).giveaways.gw1;
  await guild.scheduledEvents.delete(hand.id);
});

test('Discord refuses the calendar: said once on the log channel, the channel goes on', async () => {
  const now = at('2027-01-26T12:00:00+01:00');
  fresh(now);
  db.guild(guild.id).eventsBoard.calendar = {};
  guild.scheduledEvents.refuse = true;
  const logs = () => channel('serverLogs').messageList.filter((m) => /Kalendarz wydarzeń/.test(m.content)).length;
  await round();
  await round();
  guild.scheduledEvents.refuse = false;
  assert.equal(logs(), 1);
});

test('no role on the server: a card without a ping, never @everyone', async () => {
  const now = at('2027-01-27T12:00:00+01:00');
  fresh(now);
  const build = db.build(guild.id);
  const { pingEvents: _role, ...roles } = build.roles;
  db.setBuild(guild.id, { ...build, roles });
  web.create({ title: 'Bez roli', from: now, until: now + HOUR }, { now });
  await round();
  const news = cards().at(-2);
  assert.match(textOf(news.body), /Bez roli/);
  assert.deepEqual([news.body.allowedMentions.parse ?? [], mentions(news)], [[], []]);
  assert.doesNotMatch(textOf(news.body), /@everyone|<@&/);
  db.setBuild(guild.id, build);
});

test('a server built before: the channels, the category with „➕ Stwórz pokój” and the role come once at the start; deleted by hand they stay away', async () => {
  const old = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild: old, mode: 'add', invokerId: '1' });
  const b = db.build(old.id);
  for (const key of ['events', 'lfg', 'voiceCreate']) await old.channels.cache.get(b.channels[key]).delete();
  await old.channels.cache.get(b.categories.catVoice).delete();
  old.roles.cache.delete(b.roles.pingEvents);
  const without = (map, keys) => Object.fromEntries(Object.entries(map).filter(([k]) => !keys.includes(k)));
  db.setBuild(old.id, { ...b, channels: without(b.channels, ['events', 'lfg', 'voiceCreate']), posts: without(b.posts, ['events', 'lfg']), categories: without(b.categories, ['catVoice']), roles: without(b.roles, ['pingEvents']) });
  const client = { guilds: { cache: new Map([[old.id, old]]) } };
  await layoutsync.syncLayout(client);
  await selfroles.ensurePingRoles(old);
  const now = db.build(old.id);
  const get = (key) => old.channels.cache.get(now.channels[key]);
  assert.match(get('events').messageList[0] && textOf(get('events').messageList[0].body), /# 📅 Wydarzenia/);
  assert.match(textOf(get('lfg').messageList[0].body), /Szukasz ludzi do gry/);
  assert.equal(get('voiceCreate').parentId, now.categories.catVoice);
  const order = [...old.channels.cache.values()].filter((c) => c.type === 4).sort((x, y) => x.position - y.position).map((c) => c.id);
  assert.equal(order[order.indexOf(now.categories.catPartnerships) + 1], now.categories.catVoice, 'under 🤝 PARTNERSTWA');
  assert.ok(old.roles.cache.has(now.roles.pingEvents));
  const inLauncher = old.channels.cache.filter((c) => c.parentId === now.categories.catLauncher).map((c) => c).sort((x, y) => x.position - y.position).map((c) => c.id);
  assert.equal(inLauncher[inLauncher.indexOf(now.channels.offers) + 1], now.channels.events);
  // everybody verified may write in the threads under the cards, not on the channel itself
  const member = old.addMember('300000000000000555', [now.roles.member]);
  const rights = member.permissionsIn(get('lfg'));
  assert.deepEqual([rights.has('ViewChannel'), rights.has('SendMessages'), rights.has('SendMessagesInThreads')], [true, false, true]);
  assert.equal(member.permissionsIn(get('voiceCreate')).has('Connect'), true);

  const size = old.channels.cache.size;
  await get('events').delete();
  await layoutsync.syncLayout(client);
  assert.equal(old.channels.cache.size, size - 1, 'not made again');
  // the texts' own round leaves the two live cards alone
  assert.deepEqual((await refresh.refreshChanged(old)).errors, []);
});
