'use strict';

// „Giveawaye na Discordzie” from the admin panel (Konkursy) and Hammer AI (giveaway_discord): start one – also with
// młotki for each winner –, see who entered, who won and who claimed, end it early, reroll. Over real HTTP against the
// admin API (src/web/admin.js giveaways…), with the fake Discord server; the functions behind are /giveaway's own
// (src/features/giveaways.js through website.panelGiveaways).
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild, validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const loadCommands = require('../src/commands');
const giveaways = require('../src/features/giveaways');
const website = require('../src/features/website');
const panelActions = require('../src/web/agentactions');
const activity = require('../src/web/activity');
const shop = require('../src/web/shop');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const commands = loadCommands();
const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '200000000000000201', username: 'adminka', global_name: 'Adminka', avatar: null };
const DEV = { id: '200000000000000202', username: 'dev', global_name: 'Dev', avatar: null }; // an admin, but not CEO
let n = 960000000000000000n;
const uid = () => String(++n);
const role = (guild, key) => db.roleId(guild.id, key);
const ch = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logText = (guild) => (ch(guild, 'serverLogs')?.messageList ?? []).map((m) => textOf(m.body)).join('\n');
const stored = (guild) => Object.values(db.guild(guild.id).giveaways);

/** The built launcher server, the site on a local port, and the owner and an admin signed in to the panel. */
async function panel(t) {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [role(guild, 'coowner')]);
  guild.addMember(DEV.id, [role(guild, 'developer')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({
    catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: website.panelLog, giveaways: website.panelGiveaways,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  t.after(() => {
    site.close();
    fakes.server.close();
  });
  const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
  const signIn = async (user) => {
    fakes.state.user = user;
    const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
    const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
    return cookieOf(back, 'hs_sid');
  };
  const sids = { owner: await signIn(OWNER), admin: await signIn(ADMIN), dev: await signIn(DEV) };
  let ip = 0;
  const call = async (method, route, { who = 'owner', body, origin = base } = {}) => {
    const res = await fetch(`${base}/api/admin/${route}`, {
      method,
      headers: { 'x-forwarded-for': `10.77.0.${++ip}`, ...(who && { cookie: sids[who] }), ...(method !== 'GET' && origin && { origin }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };
  return { guild, call, base };
}

test('the three limits of młotki in a giveaway are one number', () => {
  const read = (file) => Number(/MAX_GIVEAWAY_HAMMERS = ([\d_]+)/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'web', file), 'utf8'))[1].replaceAll('_', ''));
  assert.equal(giveaways.MAX_HAMMERS, shop.MAX_PRIZE);
  assert.equal(read('admin.js'), giveaways.MAX_HAMMERS);
  assert.equal(read('agentactions.js'), giveaways.MAX_HAMMERS);
});

test('the panel: the list, a plain giveaway from an admin, młotki only from the owner, what is typed wrong is said', async (t) => {
  const { guild, call } = await panel(t);
  assert.equal((await call('GET', 'giveaways', { who: null })).status, 401, 'nobody signed in');
  const empty = await call('GET', 'giveaways', { who: 'admin' });
  assert.equal(empty.status, 200, JSON.stringify(empty.body));
  assert.deepEqual([empty.body.connected, empty.body.giveaways.length, empty.body.owner, empty.body.canHammers, empty.body.maxHammers], [true, 0, false, true, 100_000]);
  assert.equal(empty.body.standard, ch(guild, 'giveaways').id, 'the giveaway channel is the one picked first');
  assert.ok(empty.body.channels.some((c) => c.id === ch(guild, 'chat').id));
  assert.ok(empty.body.roles.some((r) => r.id === role(guild, 'member')) && !empty.body.roles.some((r) => /^━/.test(r.name) || r.id === guild.id));
  assert.equal((await call('GET', 'giveaways')).body.owner, true);

  // An admin starts a plain one – as /giveaway start lets staff.
  const plain = await call('POST', 'giveaways', { who: 'admin', body: { prize: 'Discord Nitro', duration: '2h', winners: 2, description: 'Na start serwera.', ping: false } });
  assert.equal(plain.status, 200, JSON.stringify(plain.body));
  assert.equal(plain.body.started.prize, 'Discord Nitro');
  const first = stored(guild)[0];
  assert.deepEqual([first.prize, first.winnersCount, first.hammers, first.plusDays, first.hostId, first.channelId], ['Discord Nitro', 2, null, null, ADMIN.id, ch(guild, 'giveaways').id]);
  assert.ok(Math.abs(first.endsAt - Date.now() - 2 * 3_600_000) < 60_000);
  const card = ch(guild, 'giveaways').messageList.at(-1).body;
  validateMessage(card, guild);
  assert.match(textOf(card), /Discord Nitro[\s\S]*Na start serwera\./);
  assert.ok(customIds(card).some((id) => id.startsWith('gw:')), 'the card has its „Dołącz” button');
  assert.match(plain.body.started.url, new RegExp(`^https://discord\\.com/channels/${guild.id}/${first.channelId}/\\d+$`));
  const row = plain.body.giveaways[0];
  assert.deepEqual([row.id, row.prize, row.ended, row.entries, row.winnersCount, row.hammers, row.plusDays, row.channel, row.winners.length], [first.id, 'Discord Nitro', false, 0, 2, null, null, ch(guild, 'giveaways').name, 0]);
  assert.match(logText(guild), /🎉 Giveaway \*\*Discord Nitro\*\* wystartował na <#\d+> – zwycięzców: 2, koniec \d\d\.\d\d\.\d{4} \d\d:\d\d – https:\/\/discord\.com\/channels\//);
  assert.equal(activity.areaOf('🎉 Giveaway **Discord Nitro** wystartował'), 'contests', 'the journal files it under „Konkursy”');

  // Another site cannot start one with the owner's cookie.
  assert.equal((await call('POST', 'giveaways', { body: { prize: 'x', duration: '1h', hammers: 100_000 }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('POST', 'giveaways', { body: { prize: 'x', duration: '1h' }, origin: null })).status, 403);
  assert.equal(stored(guild).length, 1);

  // Młotki – 👑 CEO and 🔱 Co-CEO: another admin is refused and nothing starts.
  const refused = await call('POST', 'giveaways', { who: 'dev', body: { prize: '', duration: '1d', hammers: 500 } });
  assert.equal(refused.status, 403);
  assert.match(refused.body.error, /Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO/);
  assert.equal(stored(guild).length, 1);

  // The owner: młotki + Hammer+, on another channel, for a role, named by the bot.
  const rich = await call('POST', 'giveaways', { body: { prize: '', duration: '1d12h', winners: 3, hammers: 1000, plusDays: 30, channel: ch(guild, 'chat').id, requiredRole: role(guild, 'member'), minInvites: 0 } });
  assert.equal(rich.status, 200, JSON.stringify(rich.body));
  const second = stored(guild).find((g) => g.id === rich.body.started.id);
  assert.deepEqual([second.prize, second.hammers, second.plusDays, second.winnersCount, second.channelId, second.requiredRoleId, second.hostId], ['Hammer+ 30 dni + 1000 młotków', 1000, 30, 3, ch(guild, 'chat').id, role(guild, 'member'), OWNER.id]);
  assert.match(textOf(ch(guild, 'chat').messageList.at(-1).body), /\*\*1000 młotków\*\* do wydania w Sklepie Hammer Launchera – dla \*\*każdego\*\* zwycięzcy/);
  assert.match(logText(guild), /🎉 Giveaway \*\*Hammer\+ 30 dni \+ 1000 młotków\*\* wystartował[^\n]*bot wyda sam: 1000 (?:🔨|<:hs_mlotek:\d+>) dla każdego \(razem do 3000 (?:🔨|<:hs_mlotek:\d+>)\) \+ Hammer\+ 30 dni/);
  assert.deepEqual(rich.body.giveaways.map((g) => g.id), [first.id, second.id], 'running ones: the one that ends first comes first');
  assert.deepEqual([rich.body.giveaways[1].hammers, rich.body.giveaways[1].plusDays, rich.body.giveaways[1].requiredRole], [1000, 30, guild.roles.cache.get(role(guild, 'member')).name]);

  // Wrong input: a Polish sentence, nothing started.
  for (const [body, re] of [
    [{ prize: 'x', duration: 'jutro' }, /Jak długo ma trwać giveaway/],
    [{ prize: 'x', duration: '1h', winners: 21 }, /Liczba zwycięzców: liczba całkowita od 1 do 20/],
    [{ prize: 'x', duration: '1h', hammers: 100_001 }, /Młotki dla każdego zwycięzcy: liczba całkowita od 0 do 100[\s\u00a0]000/],
    [{ prize: 'x', duration: '1h', hammers: 12.5 }, /Młotki dla każdego zwycięzcy: liczba całkowita/],
    [{ prize: 'x', duration: '1h', hammers: '1e3x' }, /Młotki dla każdego zwycięzcy/],
    [{ prize: 'x', duration: '1h', plusDays: -1 }, /Hammer\+ \(dni, 0 = na zawsze\)/],
    [{ prize: '', duration: '1h' }, /Wpisz, co można wygrać/],
    [{ prize: 'x', duration: '1h', channel: 'kosmos' }, /Nie ma takiego kanału/],
    [{ prize: 'x', duration: '1h', requiredRole: 'Smoki' }, /Nie ma takiej roli/],
  ]) {
    const bad = await call('POST', 'giveaways', { body });
    assert.equal(bad.status, 400, JSON.stringify([body, bad.body]));
    assert.match(bad.body.error, re);
  }
  assert.equal(stored(guild).length, 2);
});

test('the panel’s prize picker: everything there is, combined and per place – młotki only from the owner, Hammer+ and looks from an admin', async (t) => {
  const { guild, call } = await panel(t);
  const codes = require('../src/web/codes');
  const crown = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona OG', og: true, code: 'KORONAPANEL', maxPeople: 3 }, OWNER.id);
  const list = await call('GET', 'giveaways', { who: 'admin' });
  assert.equal(list.status, 200);
  const { things, groups, limits } = list.body.prizes;
  assert.deepEqual(limits, { places: 10, parts: 5, hammers: 100_000, plusDays: 3650 });
  assert.equal(things.filter((x) => x.group !== 'item' && !x.earned).length, shop.FOR_SALE.length, 'every look of the Sklep');
  assert.equal(things.filter((x) => x.earned).length, codes.EARNED_TITLES.length, 'the titles to earn too');
  assert.ok(!things.some((x) => x.key.startsWith('sky/')), 'no sky – they are part of the client, not sold (18 December)');
  assert.ok(things.some((x) => x.key === `item/${crown.id}` && x.item.og && x.item.left === 3), 'the items on a code');
  assert.deepEqual(groups.map((g) => g.id), [...new Set(shop.FOR_SALE.map((e) => e.kind)), 'item']);
  assert.ok(things.find((x) => x.key === 'cape/gold').picture, 'with the website’s pictures where there are some');

  // An admin: Hammer+ (as „plus/grant” lets admins) and looks (as „codes/items”) – but no młotki, not even in a place.
  const perPlace = { places: [[{ type: 'plus', days: 0 }, { type: 'thing', key: 'wings/angel' }], [{ type: 'thing', key: `item/${crown.id}` }]], all: [{ type: 'thing', key: 'trail/hearts' }] };
  const ok = await call('POST', 'giveaways', { who: 'admin', body: { prize: '', duration: '1d', winners: 3, rewards: perPlace } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const gw = stored(guild).find((g) => g.id === ok.body.started.id);
  assert.equal(gw.prize, 'Hammer+ na zawsze + Skrzydła: Anielskie i więcej');
  assert.deepEqual(gw.rewards.places.map((set) => set.map((p) => p.key ?? p.type)), [['plus', 'wings/angel'], [`item/${crown.id}`]]);
  const row = ok.body.giveaways.find((g) => g.id === gw.id);
  assert.deepEqual(row.rewards, [
    { label: '1. miejsce', place: 1, parts: ['Hammer+ na zawsze', 'Skrzydła: Anielskie'] },
    { label: '2. miejsce', place: 2, parts: ['Korona OG'] },
    { label: 'Pozostali', place: null, parts: ['Smuga: Serduszka'] },
  ]);
  assert.equal(row.paysHammers, false);
  assert.match(logText(guild), /🎉 Giveaway \*\*Hammer\+ na zawsze \+ Skrzydła: Anielskie i więcej\*\* wystartował[^\n]*bot wyda sam: 1\. miejsce: Hammer\+ na zawsze \+ Skrzydła: Anielskie; 2\. miejsce: Korona OG; Pozostali: Smuga: Serduszka/);
  const card = textOf(ch(guild, 'giveaways').messageList.at(-1).body);
  assert.match(card, /🥇 \*\*1\. miejsce:\*\* Hammer\+ na zawsze · Skrzydła: Anielskie\n🥈 \*\*2\. miejsce:\*\* Korona OG\n🎁 \*\*Pozostali:\*\* Smuga: Serduszka/);

  // Młotki in the prizes: a Co-CEO may (the owner, 16 December: „Co-CEO też młotki”), another admin may not.
  for (const rewards of [{ all: [{ type: 'hammers', amount: 100 }] }, { places: [[{ type: 'hammers', amount: 5 }]], all: [{ type: 'thing', key: 'cape/gold' }] }]) {
    const refused = await call('POST', 'giveaways', { who: 'dev', body: { prize: 'x', duration: '1d', winners: 2, rewards } });
    assert.equal(refused.status, 403, JSON.stringify(rewards));
    assert.match(refused.body.error, /Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO/);
  }
  const coCeo = await call('POST', 'giveaways', { who: 'admin', body: { prize: '', duration: '1d', winners: 2, rewards: { all: [{ type: 'hammers', amount: 100 }] } } });
  assert.equal(coCeo.status, 200, JSON.stringify(coCeo.body));
  assert.deepEqual([coCeo.body.started.prize, stored(guild).find((g) => g.id === coCeo.body.started.id).hostId], ['100 młotków', ADMIN.id]);
  assert.equal(coCeo.body.giveaways.find((g) => g.id === coCeo.body.started.id).paysHammers, true);
  // Another site cannot, with the owner's cookie.
  assert.equal((await call('POST', 'giveaways', { body: { prize: '', duration: '1h', rewards: { all: [{ type: 'thing', key: 'cape/gold' }] } }, origin: 'https://evil.example' })).status, 403);

  // The owner: Hammer+ 30 days + 1000 młotków + a cape for each of two winners.
  const mixed = await call('POST', 'giveaways', { body: { prize: '', duration: '2h', winners: 2, rewards: { all: [{ type: 'thing', key: 'cape/gold' }, { type: 'hammers', amount: '1000' }, { type: 'plus', days: 30 }] } } });
  assert.equal(mixed.status, 200, JSON.stringify(mixed.body));
  assert.equal(mixed.body.started.prize, 'Hammer+ 30 dni + 1000 młotków + Peleryna: Złota');
  assert.match(logText(guild), /bot wyda sam: Każdy zwycięzca: Hammer\+ 30 dni \+ 1000 (?:🔨|<:hs_mlotek:\d+>) \+ Peleryna: Złota \(razem do 2000 (?:🔨|<:hs_mlotek:\d+>)\)/);
  assert.equal(mixed.body.giveaways.find((g) => g.id === mixed.body.started.id).paysHammers, true);

  // Wrong picks: a Polish sentence, nothing started.
  const before = stored(guild).length;
  for (const [rewards, winners, re] of [
    [{ all: [{ type: 'thing', key: 'cape/nie-ma' }] }, 1, /tego nie ma już w Sklepie/],
    [{ places: [[{ type: 'thing', key: 'cape/gold' }], [{ type: 'thing', key: 'cape/royal' }]] }, 1, /dla 2 miejsc, a zwycięzców jest 1/],
    [{ places: [[{ type: 'thing', key: 'cape/gold' }]] }, 3, /Zwycięzcy od 2\. miejsca nie dostaliby niczego/],
    [{ all: [{ type: 'plus', days: 4000 }] }, 1, /Hammer\+ – od 0 \(na zawsze\) do 3650 dni/],
    [{ all: [{ type: 'smok' }] }, 1, /nieznany rodzaj nagrody/],
    [[{ type: 'plus', days: 1 }], 1, /Nagrody: nieczytelna lista/],
    [{ all: [] }, 1, /Wpisz, co można wygrać – albo wybierz nagrodę z listy/],
  ]) {
    const bad = await call('POST', 'giveaways', { body: { prize: '', duration: '1h', winners, rewards } });
    assert.equal(bad.status, 400, JSON.stringify([rewards, bad.body]));
    assert.match(bad.body.error, re);
  }
  assert.equal(stored(guild).length, before);

  // A reroll – młotki in a place or looks only – a Co-CEO's too; another admin's never.
  const coinsPlace = await call('POST', 'giveaways', { body: { prize: 'Miejsca', duration: '1h', winners: 2, rewards: { places: [[{ type: 'hammers', amount: 50 }]], all: [{ type: 'thing', key: 'cape/royal' }] } } });
  const players = [1, 2, 3].map(() => guild.addMember(uid(), [role(guild, 'member')]));
  for (const id of [coinsPlace.body.started.id, gw.id]) {
    const g = stored(guild).find((x) => x.id === id);
    g.entries = players.map((p) => p.id);
    assert.equal((await call('POST', `giveaways/${id}/end`, { who: 'admin', body: {} })).status, 200);
  }
  const no = await call('POST', `giveaways/${coinsPlace.body.started.id}/reroll`, { who: 'dev', body: { winners: 1 } });
  assert.equal(no.status, 403);
  assert.match(no.body.error, /Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO/);
  const coinsAgain = await call('POST', `giveaways/${coinsPlace.body.started.id}/reroll`, { who: 'admin', body: { winners: 1 } });
  assert.equal(coinsAgain.status, 200, JSON.stringify(coinsAgain.body));
  const third = guild.addMember(uid(), [role(guild, 'member')]);
  stored(guild).find((x) => x.id === gw.id).entries.push(third.id);
  const yes = await call('POST', `giveaways/${gw.id}/reroll`, { who: 'admin', body: { winners: 1 } });
  assert.equal(yes.status, 200, JSON.stringify(yes.body));
  const after = yes.body.giveaways.find((g) => g.id === gw.id);
  assert.ok(after.winners.every((w) => Number.isInteger(w.place)), 'each winner with a place');
  codes.removeItem(crown.id);
});

test('the panel: end early draws the winners, the list shows who claimed, reroll – with młotki CEO and Co-CEO', async (t) => {
  const { guild, call } = await panel(t);
  const players = [1, 2, 3].map(() => guild.addMember(uid(), [role(guild, 'member')]));
  const started = await call('POST', 'giveaways', { body: { prize: '250 młotków', duration: '1d', winners: 1, hammers: 250 } });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const gw = stored(guild)[0];
  gw.entries.push(...players.map((p) => p.id));

  assert.equal((await call('POST', `giveaways/${gw.id}/reroll`, { body: {} })).status, 400, 'a running one cannot be rerolled');
  assert.equal((await call('POST', 'giveaways/nie-ma/end', { body: {} })).status, 400);
  const ended = await call('POST', `giveaways/${gw.id}/end`, { who: 'admin', body: {} });
  assert.equal(ended.status, 200, JSON.stringify(ended.body));
  assert.equal(ended.body.winners.length, 1);
  assert.equal(gw.ended, true);
  const winner = players.find((p) => p.id === ended.body.winners[0]);
  assert.ok(winner, 'the winner is one of those who entered');
  const results = ch(guild, 'giveaways').messageList.at(-1).body;
  assert.ok(customIds(results).includes(`gwc:claim:${gw.id}`), 'the winners\' card has „Odbierz młotki”');
  assert.match(logText(guild), new RegExp(`🎉 Giveaway \\*\\*250 młotków\\*\\* zakończony z panelu – zwycięzcy: <@${winner.id}>`));
  const row = ended.body.giveaways.find((g) => g.id === gw.id);
  assert.deepEqual([row.ended, row.entries, row.winners.length, row.winners[0].id, row.winners[0].name, row.winners[0].out, row.winners[0].claim], [true, 3, 1, winner.id, winner.displayName, false, null]);
  assert.ok(row.winners[0].deadline > Date.now() + 47 * 3_600_000, '48 hours to claim');
  const twice = await call('POST', `giveaways/${gw.id}/end`, { body: {} });
  assert.equal(twice.status, 400);
  assert.match(twice.body.error, /już się zakończył/);

  // The winner takes the młotki with the button – the panel then says so.
  require('../src/features/hammerplus').setFetch(async (url) => ({ ok: true, status: 200, json: async () => ({ id: 'ab'.repeat(16), name: decodeURIComponent(String(url).split('/').pop()) }) }));
  const form = createInteraction({ guild, member: winner, kind: 'modal', customId: `gwc:nick:${gw.id}`, fields: { nick: 'Wygrany_1' }, channel: ch(guild, 'giveaways') });
  await handle(form, commands);
  assert.match(textOf(lastResponse(form)), /\+250 młotków\*\* – masz ich teraz \*\*250\*\*/);
  assert.equal(shop.balanceOf('ab'.repeat(16)), 250);
  const after = (await call('GET', 'giveaways', { who: 'admin' })).body.giveaways.find((g) => g.id === gw.id);
  assert.deepEqual([after.winners[0].claim.status, after.winners[0].claim.hammers, after.winners[0].claim.nick, after.winners[0].claim.route, after.winners[0].claim.code], ['granted', 250, 'Wygrany_1', 'button', false]);

  // Reroll: one more person is paid – CEO's or Co-CEO's call, never another admin's; who claimed keeps the prize.
  const no = await call('POST', `giveaways/${gw.id}/reroll`, { who: 'dev', body: { winners: 1 } });
  assert.equal(no.status, 403);
  assert.match(no.body.error, /Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO/);
  assert.deepEqual(gw.winners, [winner.id]);
  assert.equal((await call('POST', `giveaways/${gw.id}/reroll`, { body: { winners: 0 } })).status, 400);
  assert.equal((await call('POST', `giveaways/${gw.id}/reroll`, { body: { winners: 'dwa' } })).status, 400);
  const rerolled = await call('POST', `giveaways/${gw.id}/reroll`, { body: { winners: 1 } });
  assert.equal(rerolled.status, 200, JSON.stringify(rerolled.body));
  assert.equal(rerolled.body.winners.length, 1);
  assert.notEqual(rerolled.body.winners[0], winner.id);
  assert.match(logText(guild), new RegExp(`🎉 Ponowne losowanie w giveawayu \\*\\*250 młotków\\*\\* – nowi zwycięzcy: <@${rerolled.body.winners[0]}>`));
  assert.equal(shop.balanceOf('ab'.repeat(16)), 250, 'nothing is paid by a reroll itself, nothing taken back');

  // A plain giveaway: an admin may reroll it.
  const plain = await call('POST', 'giveaways', { who: 'admin', body: { prize: 'Ranga VIP', duration: '1h' } });
  const other = stored(guild).find((g) => g.id === plain.body.started.id);
  other.entries.push(...players.map((p) => p.id));
  assert.equal((await call('POST', `giveaways/${other.id}/end`, { who: 'admin', body: {} })).status, 200);
  const again = await call('POST', `giveaways/${other.id}/reroll`, { who: 'admin', body: {} });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.winners.length, 1);
  // nobody entered: ended with no winners, said plainly
  const lonely = await call('POST', 'giveaways', { who: 'admin', body: { prize: 'Nic', duration: '1h' } });
  const none = await call('POST', `giveaways/${lonely.body.started.id}/end`, { who: 'admin', body: {} });
  assert.deepEqual(none.body.winners, []);
  assert.match(logText(guild), /🎉 Giveaway \*\*Nic\*\* zakończony z panelu – bez ważnych zgłoszeń, nikt nie wygrał/);
});

test('/giveaway end and reroll still say the same sentences (they now share giveaways.pick with the panel)', async (t) => {
  const { guild } = await panel(t);
  const owner = guild.members.cache.get(guild.ownerId);
  const run = async (subcommand, options) => {
    const i = createInteraction({ guild, member: owner, kind: 'command', commandName: 'giveaway', subcommand, options });
    await handle(i, commands);
    return textOf(lastResponse(i));
  };
  assert.match(await run('end', { giveaway: 'nie-ma' }), /Nie ma takiego giveawayu\. Wybierz jeden z listy podpowiedzi\./);
  const { gw } = await giveaways.start(guild, owner, { prize: 'Klucz', durationMs: 3_600_000, winners: 1 });
  assert.match(await run('reroll', { giveaway: gw.id }), /Ten giveaway wciąż trwa – najpierw go zakończ\./);
  assert.match(await run('end', { giveaway: gw.id }), /Brak ważnych zgłoszeń – nie udało się nikogo wylosować/);
  assert.equal(gw.ended, true);
  assert.match(await run('end', { giveaway: gw.id }), /Ten giveaway już się zakończył – użyj `\/giveaway losuj-ponownie`, żeby wylosować nowego zwycięzcę\./);
  assert.throws(() => giveaways.pick(guild.id, 'x'), /^UserError: Nie ma takiego giveawayu\.$|Nie ma takiego giveawayu\.$/);
  assert.equal(giveaways.prizeName({ hammers: 1, plusDays: 0 }), 'Hammer+ na zawsze + 1 młotek');
  assert.equal(giveaways.prizeName({ plusDays: 1 }), 'Hammer+ 1 dzień');
  assert.equal(giveaways.prizeName({}), '');
});

test('Hammer AI giveaway_discord: the list is read, start / end / reroll become cards – nothing happens before „Zrób to”', async (t) => {
  const { guild, call } = await panel(t);
  const ctx = () => ({ actions: [], currency: () => 'pln', giveaways: website.panelGiveaways });
  const blank = { operacja: 'lista', giveaway: '', nagroda: '', mlotki: 0, hammer_plus_dni: -1, czas: '', zwyciezcy: 1, kanal: '', opis: '', wymagana_rola: '', min_zaproszen: 0, ping: true };
  assert.ok(panelActions.NAMES.has('giveaway_discord'));
  assert.match(await panelActions.prepare('giveaway_discord', blank, { actions: [], currency: () => 'pln', giveaways: null }), /Bot nie jest połączony z Discordem/);

  const none = JSON.parse(await panelActions.prepare('giveaway_discord', blank, ctx()));
  assert.deepEqual(none.giveawaye, []);
  assert.match(none.mlotki_jako_nagroda, /^tak – do 100000/);

  // start: a card with everything filled in; the giveaway itself is not there yet
  const c = ctx();
  const said = await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', mlotki: 500, czas: '2 d', zwyciezcy: 3, opis: 'Dla widzów.' }, c);
  assert.match(said, new RegExp(`Karta „Giveaway na #${ch(guild, 'giveaways').name} – 500 młotków dla każdego z 3 zwycięzców \\(razem do 1500\\)”`));
  assert.equal(stored(guild).length, 0, 'a card only');
  const card = c.actions[0];
  assert.deepEqual([card.kind, card.type, card.op, card.maxHammers, card.canHammers], ['panel', 'giveaway', 'start', 100_000, true]);
  assert.deepEqual(card.fields, { prize: '', hammers: 500, plusDays: null, duration: '2d', winners: 3, channel: ch(guild, 'giveaways').id, channelName: ch(guild, 'giveaways').name, description: 'Dla widzów.', requiredRole: '', requiredRoleName: '', minInvites: 0, ping: true, asCode: true, premiumOnly: true });
  assert.ok(card.channels.some((x) => x.id === ch(guild, 'chat').id) && card.roles.some((x) => x.id === role(guild, 'member')));

  const plus = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', nagroda: 'Hammer+ dla trzech', hammer_plus_dni: 0, czas: '1w', kanal: 'chat', wymagana_rola: guild.roles.cache.get(role(guild, 'member')).name }, plus), /Giveaway na #.* – Hammer\+ na zawsze/);
  assert.deepEqual([plus.actions[0].fields.plusDays, plus.actions[0].fields.hammers, plus.actions[0].fields.channel, plus.actions[0].fields.requiredRole, plus.actions[0].fields.prize], [0, 0, ch(guild, 'chat').id, role(guild, 'member'), 'Hammer+ dla trzech']);

  // what the model must ask the owner about instead of guessing
  for (const [input, re] of [
    [{ operacja: 'start', nagroda: 'x', czas: 'niedługo' }, /Nie wiem, jak długo ma trwać giveaway/],
    [{ operacja: 'start', nagroda: 'x', czas: '90d' }, /od 1 minuty do 60 dni/],
    [{ operacja: 'start', czas: '1d' }, /Nie wiem, co jest nagrodą/],
    [{ operacja: 'start', czas: '1d', mlotki: 100_001 }, /najwyżej 100000/],
    [{ operacja: 'start', czas: '1d', hammer_plus_dni: 4000 }, /od 0 \(na zawsze\) do 3650 dni/],
    [{ operacja: 'start', nagroda: 'x', czas: '1d', kanal: 'kosmos' }, /Nie ma kanału „kosmos”/],
    [{ operacja: 'start', nagroda: 'x', czas: '1d', wymagana_rola: 'Smoki' }, /Nie ma roli „Smoki”/],
    [{ operacja: 'zakoncz', giveaway: 'nie-ma' }, /Nie ma giveawayu „nie-ma”\. Giveawaye: brak/],
  ]) {
    const x = ctx();
    assert.match(await panelActions.prepare('giveaway_discord', { ...blank, ...input }, x), re, JSON.stringify(input));
    assert.equal(x.actions.length, 0);
  }

  // „Zrób to” = the admin API with the card's fields
  const made = await call('POST', 'giveaways', { body: { prize: card.fields.prize, hammers: card.fields.hammers, plusDays: card.fields.plusDays, duration: card.fields.duration, winners: card.fields.winners, channel: card.fields.channel, requiredRole: card.fields.requiredRole, minInvites: card.fields.minInvites, description: card.fields.description, ping: card.fields.ping } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const gw = stored(guild)[0];
  assert.deepEqual([gw.prize, gw.hammers, gw.winnersCount, gw.description], ['500 młotków', 500, 3, 'Dla widzów.']);
  const players = [1, 2].map(() => guild.addMember(uid(), [role(guild, 'member')]));
  gw.entries.push(...players.map((p) => p.id));

  const list = JSON.parse(await panelActions.prepare('giveaway_discord', blank, ctx()));
  assert.deepEqual([list.giveawaye[0].id, list.giveawaye[0].nagroda, list.giveawaye[0].stan, list.giveawaye[0].uczestnicy, list.giveawaye[0].ilu_zwyciezcow, list.giveawaye[0].mlotki_dla_kazdego, list.giveawaye[0].zwyciezcy], [gw.id, '500 młotków', 'trwa', 2, 3, 500, undefined]);

  const reroll = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'losuj_ponownie', giveaway: gw.id }, reroll), /jeszcze trwa – najpierw trzeba go zakończyć/);
  const end = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'zakoncz', giveaway: '500 młotków' }, end), /Karta „Zakończ giveaway: 500 młotków”/);
  assert.deepEqual(end.actions[0], { kind: 'panel', type: 'giveaway', op: 'end', fields: { id: gw.id, prize: '500 młotków', entries: 2, winners: 3, hammers: 500 } });
  assert.equal(gw.ended, false, 'still running until the owner clicks');
  assert.equal((await call('POST', `giveaways/${end.actions[0].fields.id}/end`, { body: {} })).status, 200);
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'zakoncz', giveaway: gw.id }, ctx()), /już się zakończył – można w nim tylko losować ponownie/);

  const after = JSON.parse(await panelActions.prepare('giveaway_discord', blank, ctx()));
  assert.equal(after.giveawaye[0].stan, 'zakończony');
  assert.equal(after.giveawaye[0].zwyciezcy.length, 2);
  for (const w of after.giveawaye[0].zwyciezcy) assert.match(w.nagroda, /^jeszcze nie odebrał \(czas do /);
  assert.deepEqual(after.giveawaye[0].zwyciezcy.map((w) => w.kto).sort(), players.map((p) => p.displayName).sort());

  const again = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'losuj_ponownie', giveaway: gw.id, zwyciezcy: 2 }, again), /Karta „Ponowne losowanie: 500 młotków”/);
  assert.deepEqual([again.actions[0].op, again.actions[0].fields.winners, again.actions[0].fields.hammers], ['reroll', 2, 500]);

  // the wallets are away → no card with młotki (a plain giveaway would still get one)
  const real = website.panelGiveaways.info;
  website.panelGiveaways.info = async () => ({ ...(await real()), canHammers: false });
  t.after(() => (website.panelGiveaways.info = real));
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', mlotki: 100, czas: '1d' }, ctx()), /giveawayu z młotkami nie da się teraz zacząć/);
  website.panelGiveaways.info = real;
});

test('Hammer AI giveaway_discord with picked prizes: by name, per place, „nagrody” lists them – the card sends what is left', async (t) => {
  const { guild, call } = await panel(t);
  const codes = require('../src/web/codes');
  // its own name: the store is read again from disk by each test here, so an item of an earlier test can still be there
  const crown = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona AI', og: true, code: 'KORONAAI', maxPeople: 5 }, OWNER.id);
  const ctx = () => ({ actions: [], currency: () => 'pln', giveaways: website.panelGiveaways });
  // the input of a model that knows the new fields – and one that still sends the old ones only (both work)
  const old = { operacja: 'lista', giveaway: '', nagroda: '', mlotki: 0, hammer_plus_dni: -1, czas: '', zwyciezcy: 1, kanal: '', opis: '', wymagana_rola: '', min_zaproszen: 0, ping: true };
  const blank = { ...old, nagrody: '', nagrody_miejsc: '' };
  const tool = panelActions.TOOLS.find((x) => x.name === 'giveaway_discord');
  assert.ok(tool.input_schema.properties.nagrody && tool.input_schema.properties.nagrody_miejsc);
  assert.deepEqual(tool.input_schema.properties.operacja.enum, ['lista', 'nagrody', 'start', 'zakoncz', 'losuj_ponownie']);
  for (const kind of Object.values(shop.KINDS)) assert.match(tool.description, new RegExp(kind.name.toLowerCase()), `the description lists ${kind.name}`);

  const choices = JSON.parse(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'nagrody' }, ctx()));
  // the looks stand by name, one line per kind, every one of them – and the answer is whole JSON
  assert.match(choices.rzeczy.Peleryna, /(^|, )Złota, .*Kwitnąca wiśnia, .*Kreator peleryny, Własna peleryna z obrazka$/);
  assert.match(choices.rzeczy['Na dłonie'], /Zimowe rękawiczki/);
  assert.equal(Object.values(choices.rzeczy).filter((x) => typeof x === 'string').join(', ').split(', ').length, shop.FOR_SALE.length + require('../src/web/codes').EARNED_TITLES.length);
  assert.match(choices.jak_wpisac, /Peleryna: Złota/);
  assert.ok(choices.rzeczy['Przedmioty na kod'].some((x) => x.startsWith(`item/${crown.id} Korona AI (kod KORONAAI, OG, zostało 5)`)));
  assert.match(choices.hammer_plus, /Hammer\+ na zawsze/);

  // everyone the same: by name and key, młotki in their own field join the set
  const c = ctx();
  const said = await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', czas: '1d', zwyciezcy: 2, nagrody: 'Hammer+ 30 dni, Peleryna: Złota, korona ai', mlotki: 1000 }, c);
  assert.match(said, /Karta „Giveaway na #.* – Każdy zwycięzca: Hammer\+ 30 dni \+ 1000 młotków \+ Peleryna: Złota \+ Korona AI \(razem do 2000 młotków\)”/);
  const card = c.actions[0];
  assert.deepEqual([card.fields.hammers, card.fields.plusDays], [0, null], 'folded into the prizes');
  assert.deepEqual(card.fields.rewards.all.map((p) => [p.type, p.key ?? p.amount ?? p.days, p.label]), [['plus', 30, 'Hammer+ 30 dni'], ['hammers', 1000, '1000 🔨'], ['thing', 'cape/gold', 'Peleryna: Złota'], ['thing', `item/${crown.id}`, 'Korona AI']]);
  assert.equal(stored(guild).length, 0, 'a card only');

  // per place + the rest
  const places = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', czas: '2d', zwyciezcy: 5, nagroda: 'Finał', nagrody_miejsc: '1: Hammer+ na zawsze + 5000 młotków; 2: Skrzydła: Anielskie', nagrody: '500 młotków' }, places), /1\. miejsce: Hammer\+ na zawsze \+ 5000 młotków; 2\. miejsce: Skrzydła: Anielskie; Pozostali: 500 młotków \(razem do 6500 młotków\)/);
  assert.deepEqual(places.actions[0].fields.rewards.places.map((set) => set.map((p) => p.label)), [['Hammer+ na zawsze', '5000 🔨'], ['Skrzydła: Anielskie']]);

  // what the model has to ask about, nothing prepared
  for (const [input, re] of [
    [{ nagrody: 'złota' }, /„złota” pasuje do kilku rzeczy[\s\S]*Może chodzi o: Peleryna: Złota \(cape\/gold\)[\s\S]*Użyj operacji nagrody/],
    [{ nagrody: 'betonowa poduszka' }, /Nie znam nagrody „betonowa poduszka”/],
    [{ nagrody_miejsc: '1: cape/gold; 3: cape/royal', zwyciezcy: 3 }, /Brakuje 2\. miejsca/],
    [{ nagrody_miejsc: '1: cape/gold; 2: cape/royal', zwyciezcy: 1 }, /dla 2 miejsc, a zwycięzców jest 1/],
    [{ nagrody: 'cape/gold, cape/gold' }, /jest dwa razy/],
  ]) {
    const x = ctx();
    assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', czas: '1d', ...input }, x), re, JSON.stringify(input));
    assert.equal(x.actions.length, 0);
  }
  // an old-style input without the new fields still makes the old card
  const legacy = ctx();
  await panelActions.prepare('giveaway_discord', { ...old, operacja: 'start', czas: '1d', mlotki: 300 }, legacy);
  assert.equal(legacy.actions[0].fields.rewards, undefined);
  assert.equal(legacy.actions[0].fields.hammers, 300);

  // „Zrób to”: what the card sends after the owner took the crown out (✕)
  const sent = { prize: '', duration: card.fields.duration, winners: card.fields.winners, channel: card.fields.channel, hammers: null, plusDays: null, rewards: { all: card.fields.rewards.all.filter((p) => p.key !== `item/${crown.id}`).map(({ label, ...p }) => p) } };
  const made = await call('POST', 'giveaways', { body: sent });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const gw = stored(guild)[0];
  assert.equal(gw.prize, 'Hammer+ 30 dni + 1000 młotków + Peleryna: Złota');
  const list = JSON.parse(await panelActions.prepare('giveaway_discord', blank, ctx()));
  assert.equal(list.giveawaye[0].bot_wyda, 'Każdy zwycięzca: Hammer+ 30 dni + 1000 🔨 + Peleryna: Złota');
  const end = ctx();
  await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'zakoncz', giveaway: gw.id }, end);
  assert.deepEqual([end.actions[0].fields.gets, end.actions[0].fields.paysHammers], ['Każdy zwycięzca: Hammer+ 30 dni + 1000 🔨 + Peleryna: Złota', true]);
  codes.removeItem(crown.id);
});

test('the bot away from Discord: the list says „not connected”, starting is refused, Hammer AI says so', async (t) => {
  const { guild, call } = await panel(t);
  env.ownerIds.push(OWNER.id); // (the owner from .env stays the owner while the bot has no server to ask)
  website._setClient(null);
  t.after(() => {
    env.ownerIds.splice(env.ownerIds.indexOf(OWNER.id), 1);
    website._setClient(guild.client);
  });
  const list = await call('GET', 'giveaways');
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual([list.body.connected, list.body.giveaways, list.body.channels, list.body.canHammers, list.body.owner], [false, [], [], false, true]);
  const post = await call('POST', 'giveaways', { body: { prize: 'x', duration: '1h' } });
  assert.equal(post.status, 503);
  assert.match(post.body.error, /Bot nie jest jeszcze na serwerze Discord/);
  assert.equal((await call('POST', 'giveaways/abc/end', { body: {} })).status, 503);
  assert.equal(stored(guild).length, 0);
  assert.match(await panelActions.prepare('giveaway_discord', { operacja: 'lista' }, { actions: [], giveaways: website.panelGiveaways }), /Bot nie jest połączony z Discordem/);
});

test('the panel: only 👑 CEO and 🔱 Co-CEO run giveaways – another admin sees the list, starts, ends and rerolls nothing', async (t) => {
  const { guild, call } = await panel(t);
  const seen = await call('GET', 'giveaways', { who: 'dev' });
  assert.equal(seen.status, 200, JSON.stringify(seen.body));
  assert.equal(seen.body.leader, false);
  assert.equal((await call('GET', 'giveaways', { who: 'admin' })).body.leader, true, 'a Co-CEO');
  assert.equal((await call('GET', 'giveaways')).body.leader, true, 'the owner');
  const refused = await call('POST', 'giveaways', { who: 'dev', body: { prize: 'Discord Nitro', duration: '1h', winners: 1, ping: false } });
  assert.deepEqual([refused.status, refused.body.error], [403, 'Giveawaye prowadzą tylko 👑 CEO i 🔱 Co-CEO.']);
  assert.equal(stored(guild).length, 0, 'nothing started');
  const started = await call('POST', 'giveaways', { who: 'admin', body: { prize: 'Discord Nitro', duration: '1h', winners: 1, ping: false } });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const id = started.body.started.id;
  assert.equal((await call('POST', `giveaways/${id}/end`, { who: 'dev', body: {} })).status, 403);
  assert.equal(stored(guild)[0].ended, false, 'still running');
  assert.equal((await call('POST', `giveaways/${id}/end`, { who: 'admin', body: {} })).status, 200);
  assert.equal((await call('POST', `giveaways/${id}/reroll`, { who: 'dev', body: {} })).status, 403);
});

test('the panel: „Nagroda jako kod” ticked makes the bot-given prizes a gift code per winner, unticked keeps the nick', async (t) => {
  const { guild, call } = await panel(t);
  const coded = await call('POST', 'giveaways', { who: 'admin', body: { prize: '', duration: '1h', winners: 2, ping: false, asCode: true, rewards: { all: [{ type: 'thing', key: 'wings/angel' }, { type: 'plus', days: 7 }] } } });
  assert.equal(coded.status, 200, JSON.stringify(coded.body));
  const gw = stored(guild).find((g) => g.id === coded.body.started.id);
  assert.equal(gw.asCode, true);
  assert.match(textOf(ch(guild, 'giveaways').messageList.at(-1).body), /Zwycięzca dostanie kod-prezent – wpisze go w Hammer Launcherze: Szafa → „Mam kod”/);
  assert.equal(coded.body.giveaways.find((g) => g.id === gw.id).asCode, true, 'the list says so');
  // unticked (or an admin page from before that does not send it): the winner names the Minecraft account
  const nick = await call('POST', 'giveaways', { who: 'admin', body: { prize: '', duration: '1h', ping: false, asCode: false, rewards: { all: [{ type: 'thing', key: 'wings/angel' }] } } });
  const old = await call('POST', 'giveaways', { who: 'admin', body: { prize: '', duration: '1h', ping: false, rewards: { all: [{ type: 'thing', key: 'halo/halofire' }] } } });
  for (const res of [nick, old]) {
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(stored(guild).find((g) => g.id === res.body.started.id).asCode, undefined);
  }
  // a prize the bot does not give (Discord Nitro) has nothing to put in a code
  const nitro = await call('POST', 'giveaways', { who: 'admin', body: { prize: 'Discord Nitro', duration: '1h', ping: false, asCode: true } });
  assert.equal(stored(guild).find((g) => g.id === nitro.body.started.id).asCode, undefined);
});
