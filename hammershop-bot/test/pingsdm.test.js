'use strict';

// „Powiadomienia” from Hammer AI (src/features/pingsdm.js): the notification list by DM to every verified member with a
// role – once each, slowly, closed DMs counted, „too fast” from Discord respected – and a card with the „Wybierz
// powiadomienia” button on any channel (a click opens the member's own private list). Then the two Hammer AI tools
// (src/web/agentactions.js) and the admin API behind their „Zrób to” (src/web/admin.js pings/…), over real HTTP.
// The Discord server is the fake one.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const loadCommands = require('../src/commands');
const pingsdm = require('../src/features/pingsdm');
const website = require('../src/features/website');
const panelActions = require('../src/web/agentactions');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

pingsdm.setGap(0); // no 3-second gaps in tests

const commands = loadCommands();
let n = 950000000000000000n;
const uid = () => String(++n);
const role = (guild, key) => db.roleId(guild.id, key);
const ch = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const run = async (args) => {
  const i = createInteraction(args);
  await handle(i, commands);
  return i;
};
const PINGS = ['pingAnnouncements', 'pingGiveaways', 'pingUpdates', 'pingPartners', 'pingShop'];
const dmsTo = (guild, member) => guild.dms.filter((d) => d.to === member.id);
const logText = (guild) => (ch(guild, 'serverLogs')?.messageList ?? []).map((m) => textOf(m.body)).join('\n');

/** The first select menu in a payload, as Discord gets it. */
function selectIn(payload) {
  let found = null;
  const walk = (c) => {
    const d = c?.toJSON ? c.toJSON() : c;
    if (!d || found) return;
    if (d.type === 3) found = d;
    for (const x of d.components ?? []) walk(x);
  };
  for (const c of payload?.components ?? []) walk(c);
  return found;
}

/** A built server with verified members (some with closed DMs), one who is not verified and a bot with the role. */
async function server({ verified = 3, closed = 1 } = {}) {
  const guild = new FakeGuild({ humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  const member = role(guild, 'member');
  for (const m of guild.members.cache.values()) m.roles.cache.delete(member); // (the owner – counts stay simple)
  const people = { open: [], closed: [] };
  for (let i = 0; i < verified; i++) people.open.push(guild.addMember(uid(), [member]));
  for (let i = 0; i < closed; i++) {
    const m = guild.addMember(uid(), [member]);
    guild.closedDms.add(m.id);
    people.closed.push(m);
  }
  people.unverified = guild.addMember(uid(), []);
  people.bot = guild.addMember(uid(), [member], { bot: true });
  return { guild, people };
}

test('„CZŁONEK”, „członek”, the role\'s id or "" all mean the verified role; other roles by name', async () => {
  const { guild } = await server();
  const member = role(guild, 'member');
  for (const wanted of ['CZŁONEK', 'członek', 'Członkowie', '', member, `<@&${member}>`]) assert.equal(pingsdm.findRole(guild, wanted)?.id, member, wanted);
  assert.equal(pingsdm.findRole(guild, 'partner')?.id, role(guild, 'partner'));
  assert.equal(pingsdm.findRole(guild, 'nie ma takiej roli'), null);
  const list = await pingsdm.roles(guild);
  const row = list.find((r) => r.id === member);
  assert.equal(row.members, 4, 'the four verified people – the bot with the role is not counted');
});

test('the list goes by DM to every verified member with the role – once; closed DMs counted; bots and unverified never', async () => {
  const { guild, people } = await server();
  const preview = await pingsdm.preview(guild, 'CZŁONEK');
  assert.equal(preview.members, 4);
  assert.equal(preview.toSend, 4);

  const job = await pingsdm.start(guild, { role: 'CZŁONEK', by: guild.ownerId });
  assert.equal(job.total, 4);
  assert.equal(job.running, true);
  await assert.rejects(() => pingsdm.start(guild, { role: 'CZŁONEK' }), /Wysyłka już trwa/);
  await pingsdm.idle(guild.id);

  const done = pingsdm.status(guild);
  assert.equal(done.state, 'done');
  assert.equal(done.sent, 3);
  assert.equal(done.closed, 1);
  assert.equal(done.failed, 0);
  for (const m of people.open) assert.equal(dmsTo(guild, m).length, 1, 'one DM each');
  assert.equal(dmsTo(guild, people.unverified).length, 0, 'not verified – the pick would not work for them');
  assert.equal(dmsTo(guild, people.bot).length, 0, 'never a bot');

  const dm = dmsTo(guild, people.open[0])[0].payload;
  assert.match(textOf(dm), /Powiadomienia z /);
  assert.doesNotMatch(textOf(dm), /Dzięki za weryfikację/, 'they verified long ago');
  assert.match(textOf(dm), new RegExp(`Wybierz z listy, o czym mamy dawać Ci znać pingiem na \\*\\*${guild.name}\\*\\*`));
  assert.match(textOf(dm), /Teraz nie dostajesz żadnych pingów/);
  assert.equal(selectIn(dm).custom_id, `pings:pick:${guild.id}:b`);

  assert.match(logText(guild), /Rusza wysyłka listy „Powiadomienia” na priv do \*\*4\*\* osób/);
  assert.match(logText(guild), /Gotowe – lista „Powiadomienia” poszła na priv .*wysłano \*\*3\*\*, zamknięte DM: \*\*1\*\*/);

  // Again: nobody gets it twice …
  const second = await pingsdm.preview(guild, 'CZŁONEK');
  assert.equal(second.toSend, 0);
  assert.equal(second.already, 4);
  await pingsdm.start(guild, { role: 'CZŁONEK' });
  await pingsdm.idle(guild.id);
  assert.equal(pingsdm.status(guild).total, 0);
  for (const m of people.open) assert.equal(dmsTo(guild, m).length, 1);
  // … unless the owner says so – and their own first sentence goes in.
  await pingsdm.start(guild, { role: 'CZŁONEK', again: true, text: 'Hej! Nowe pingi o partnerach – wybierz, co chcesz.' });
  await pingsdm.idle(guild.id);
  assert.equal(pingsdm.status(guild).sent, 3);
  const again = dmsTo(guild, people.open[1]);
  assert.equal(again.length, 2);
  assert.match(textOf(again[1].payload), /Hej! Nowe pingi o partnerach – wybierz, co chcesz\./);
});

test('a member who got the list after verifying is not sent it again; someone with pings sees them ticked', async () => {
  const { guild, people } = await server({ verified: 2, closed: 0 });
  const [a, b] = people.open;
  assert.equal((await selfroles().sendPickerDm(a)).sent, true);
  await b.roles.add(role(guild, 'pingGiveaways'));
  await pingsdm.start(guild, { role: '' });
  await pingsdm.idle(guild.id);
  assert.equal(dmsTo(guild, a).length, 1, 'only the one after verifying');
  assert.equal(pingsdm.status(guild).skipped, 1);
  const dm = dmsTo(guild, b)[0].payload;
  assert.match(textOf(dm), /To, co masz teraz, jest już zaznaczone/);
  assert.deepEqual(selectIn(dm).options.filter((o) => o.default).map((o) => o.value), ['pingGiveaways']);
});
const selfroles = () => require('../src/features/selfroles');

test('a pick in that DM sets the roles and the card stays the same kind (no „thanks for verifying”)', async () => {
  const { guild, people } = await server({ verified: 1, closed: 0 });
  const [m] = people.open;
  await pingsdm.start(guild, { role: 'członek', text: 'Własne zdanie właściciela.' });
  await pingsdm.idle(guild.id);
  const customId = selectIn(dmsTo(guild, m)[0].payload).custom_id;
  const i = createInteraction({ guild, member: m, kind: 'select', customId, values: ['pingAnnouncements', 'pingPartners'] });
  Object.assign(i, { guild: null, guildId: null, member: null, channel: null, channelId: null, inGuild: () => false });
  await handle(i, commands);
  assert.deepEqual(PINGS.filter((k) => m.roles.cache.has(role(guild, k))), ['pingAnnouncements', 'pingPartners']);
  const card = lastResponse(i);
  assert.match(textOf(card), /Zapisane! Pingi dostaniesz o: \*\*Ogłoszenia\*\*, \*\*Ping partnerski\*\*/);
  assert.match(textOf(card), /Własne zdanie właściciela\./);
  assert.doesNotMatch(textOf(card), /Dzięki za weryfikację/);
  assert.equal(selectIn(card).custom_id, customId);
});

test('Discord says „too fast”: the bot waits and goes on; when it keeps saying so, the send pauses and nobody is lost', async () => {
  const { guild, people } = await server({ verified: 3, closed: 0 });
  const [a, b, c] = people.open;
  let refusals = 1;
  const send = b.user.send;
  b.user.send = async (payload) => {
    if (refusals-- > 0) throw Object.assign(new Error('You are opening direct messages too fast'), { code: 40003 });
    return send(payload);
  };
  await pingsdm.start(guild, { role: '' });
  await pingsdm.idle(guild.id);
  let job = pingsdm.status(guild);
  assert.equal(job.state, 'done');
  assert.equal(job.sent, 3, 'after one refusal it went through');
  assert.equal(job.slowdowns, 1);

  // Now it never stops refusing: the send pauses at that member – who still counts as waiting.
  b.user.send = async () => {
    throw Object.assign(new Error('You are opening direct messages too fast'), { code: 40003 });
  };
  await pingsdm.start(guild, { role: '', again: true });
  await pingsdm.idle(guild.id);
  job = pingsdm.status(guild);
  assert.equal(job.state, 'paused');
  assert.ok(job.sent < 3);
  assert.match(logText(guild), /Discord uznał, że bot pisze na priv za szybko/);
  assert.ok(!(pingsdm.record(guild.id).done[b.id] >= job.since), 'the refused member is not marked as done');
  assert.ok(dmsTo(guild, a).length >= 1 && dmsTo(guild, c).length >= 1);
});

test('stop: the send ends, the rest get it next time; a send left running by a restart goes on', async () => {
  const { guild, people } = await server({ verified: 4, closed: 0 });
  pingsdm.setGap(300);
  try {
    await pingsdm.start(guild, { role: '' });
    while (pingsdm.status(guild).sent < 1) await new Promise((r) => setTimeout(r, 2));
    pingsdm.stop(guild);
    await pingsdm.idle(guild.id);
  } finally {
    pingsdm.setGap(0);
  }
  const stopped = pingsdm.status(guild);
  assert.equal(stopped.state, 'stopped');
  assert.ok(stopped.sent >= 1 && stopped.sent < 4, `sent ${stopped.sent}`);
  assert.throws(() => pingsdm.stop(guild), /Teraz nic się nie wysyła/);
  assert.match(logText(guild), /zatrzymana/);

  // The bot restarted in the middle of a send: the record says „running”, the loop picks the rest up.
  const rec = pingsdm.record(guild.id);
  rec.job.state = 'running';
  await pingsdm.run(guild);
  assert.equal(pingsdm.status(guild).state, 'done');
  for (const m of people.open) assert.equal(dmsTo(guild, m).length, 1, 'everybody exactly once');
});

test('the „Wybierz powiadomienia” card on a channel: a click opens the member\'s own list, a pick changes only their pings', async () => {
  const { guild, people } = await server({ verified: 1, closed: 0 });
  const [m] = people.open;
  await m.roles.add(role(guild, 'pingUpdates'));
  const chat = ch(guild, 'chat');
  assert.ok(chat, 'the server has #chat');
  assert.equal(pingsdm.findChannel(guild, 'czat')?.id, chat.id, 'by name');
  assert.equal(pingsdm.findChannel(guild, 'chat')?.id, chat.id, 'by the layout key');
  assert.equal(pingsdm.findChannel(guild, `<#${chat.id}>`)?.id, chat.id);
  const before = chat.messageList.length;
  const posted = await pingsdm.post(guild, { channel: 'chat' });
  assert.equal(posted.channelId, chat.id);
  const card = chat.messageList.at(-1).body;
  assert.equal(chat.messageList.length, before + 1);
  assert.match(textOf(card), /Powiadomienia z /);
  assert.match(textOf(card), /\*\*Ping partnerski\*\* – nowy partner albo streamer \(raz, zaraz po dodaniu\)/);
  assert.deepEqual(customIds(card), ['sr:open']);

  const open = await run({ guild, member: m, kind: 'button', customId: 'sr:open', channel: chat });
  const list = lastResponse(open);
  assert.ok(list.flags, 'private (ephemeral)');
  const select = selectIn(list);
  assert.equal(select.custom_id, 'sr:mine');
  assert.deepEqual(select.options.filter((o) => o.default).map((o) => o.value), ['pingUpdates'], 'what they have is ticked');

  const pick = await run({ guild, member: m, kind: 'select', customId: 'sr:mine', values: ['pingGiveaways', 'pingUpdates'], channel: chat });
  assert.equal(pick.state.deferredAs, 'update', 'the private list itself changes');
  assert.deepEqual(PINGS.filter((k) => m.roles.cache.has(role(guild, k))), ['pingGiveaways', 'pingUpdates']);
  assert.match(textOf(lastResponse(pick)), /Zapisane! Pingi dostaniesz o: \*\*Ping giveaway\*\*, \*\*Aktualizacje\*\*/);
  assert.deepEqual(selectIn(lastResponse(pick)).options.filter((o) => o.default).map((o) => o.value), ['pingGiveaways', 'pingUpdates']);

  // Not verified: first verify.
  const stranger = guild.addMember(uid(), []);
  const no = await run({ guild, member: stranger, kind: 'button', customId: 'sr:open', channel: chat });
  assert.match(textOf(lastResponse(no)), /Najpierw zweryfikuj się/);
  await assert.rejects(() => pingsdm.post(guild, { channel: 'nie-ma-takiego' }), /Nie ma kanału/);
});

test('Hammer AI: „wyślij panel z rolami każdemu z rolą CZŁONEK na pv” → a card; a channel → a card; stan_panelu shows the send', async () => {
  const { guild } = await server({ verified: 2, closed: 1 });
  website._setClient(guild.client);
  const ctx = { actions: [], currency: () => 'pln', pings: website.panelPings };
  const say = await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: 'CZŁONEK', ponownie: false, tekst: '' }, ctx);
  assert.match(say, /Karta „Lista „Powiadomienia” na priv – rola ✅ Członek”/);
  assert.match(say, /Pójdzie do 3 osób/);
  const card = ctx.actions[0];
  assert.equal(card.type, 'pingsdm');
  assert.equal(card.op, 'send');
  assert.equal(card.fields.role, role(guild, 'member'));
  assert.equal(card.fields.toSend, 3);
  assert.equal(card.fields.gapSeconds, 3);

  const unknown = await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: 'Smoki', ponownie: false, tekst: '' }, { ...ctx, actions: [] });
  assert.match(unknown, /Nie ma roli „Smoki”\. Role na serwerze \(ile osób\): .*✅ Członek \(3\)/);
  assert.match(await panelActions.prepare('powiadomienia_na_priv', { operacja: 'zatrzymaj', rola: '', ponownie: false, tekst: '' }, { ...ctx, actions: [] }), /Teraz nic się nie wysyła/);

  const panelCtx = { ...ctx, actions: [] };
  assert.match(panelActions.prepare('panel_powiadomien', { kanal: 'chat', tekst: '' }, panelCtx), /Przycisk „Wybierz powiadomienia” na #/);
  assert.equal(panelCtx.actions[0].type, 'pingspanel');
  assert.equal(panelCtx.actions[0].fields.channel, ch(guild, 'chat').id);
  assert.ok(panelCtx.actions[0].channels.some((c) => c.id === ch(guild, 'chat').id));
  assert.match(panelActions.prepare('panel_powiadomien', { kanal: 'kosmos', tekst: '' }, { ...ctx, actions: [] }), /Nie ma kanału „kosmos”/);

  await pingsdm.start(guild, { role: '' });
  await pingsdm.idle(guild.id);
  const state = JSON.parse(await panelActions.prepare('stan_panelu', {}, ctx));
  assert.equal(state.powiadomienia_na_priv.stan, 'skończona');
  assert.equal(state.powiadomienia_na_priv.wyslano, 2);
  assert.equal(state.powiadomienia_na_priv.zamkniete_dm, 1);
  assert.match(await panelActions.prepare('powiadomienia_na_priv', { operacja: 'wyslij', rola: '', ponownie: false, tekst: '' }, { ...ctx, actions: [] }), /już dostali listę/);
  for (const name of ['powiadomienia_na_priv', 'panel_powiadomien']) assert.ok(panelActions.NAMES.has(name));
});

// ── The admin API behind „Zrób to” (owner only), over HTTP ──
const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '200000000000000201', username: 'adminka', global_name: 'Adminka', avatar: null };

test('the admin API: owner only; GET lists roles and channels; POST pings/dm starts the send, pings/panel posts the card', async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [role(guild, 'coowner')]);
  const member = role(guild, 'member');
  for (const m of guild.members.cache.values()) m.roles.cache.delete(member);
  const people = [guild.addMember(uid(), [member]), guild.addMember(uid(), [member])];
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({
    catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: website.panelLog, pings: website.panelPings,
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
  const sids = { owner: await signIn(OWNER), admin: await signIn(ADMIN) };
  let ip = 0;
  const call = async (method, path, { who = 'owner', body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'x-forwarded-for': `10.88.0.${++ip}`, cookie: sids[who], ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };

  assert.equal((await call('GET', '/api/admin/pings', { who: 'admin' })).status, 403, 'mass DMs are the owner\'s call');
  assert.equal((await call('POST', '/api/admin/pings/dm', { who: 'admin', body: { role: '' } })).status, 403);
  const info = await call('GET', '/api/admin/pings');
  assert.equal(info.status, 200, JSON.stringify(info.body));
  // (the two members + the owner and the admin, who signed in on the website and got the role there)
  assert.ok(info.body.roles.some((r) => r.id === member && r.member && r.members === 4), JSON.stringify(info.body.roles.filter((r) => r.member)));
  assert.ok(!info.body.roles.some((r) => /^━/.test(r.name)), 'no divider roles');
  assert.ok(info.body.channels.some((c) => c.id === ch(guild, 'chat').id));
  assert.equal(info.body.job, null);

  assert.equal((await call('POST', '/api/admin/pings/dm', { body: { role: 'Smoki' } })).status, 404);
  const started = await call('POST', '/api/admin/pings/dm', { body: { role: 'CZŁONEK', again: false, text: '' } });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(started.body.job.total, 4);
  await pingsdm.idle(guild.id);
  for (const m of people) assert.equal(dmsTo(guild, m).length, 1);
  assert.equal((await call('POST', '/api/admin/pings/dm/stop', { body: {} })).status, 409, 'nothing to stop');

  // ask: one notification role as a yes / no question („Ping giveaway”) – Hammer AI's card sends the key
  assert.equal((await call('POST', '/api/admin/pings/dm', { body: { role: '', ask: 'smoki' } })).status, 404);
  const asked = await call('POST', '/api/admin/pings/dm', { body: { role: 'CZŁONEK', ask: 'pingGiveaways', again: false, text: '' } });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.equal(asked.body.job.ask, 'pingGiveaways');
  assert.equal(asked.body.job.total, 4);
  await pingsdm.idle(guild.id);
  for (const m of people) assert.deepEqual(customIds(dmsTo(guild, m).at(-1).payload), [`pings:yes:${guild.id}:pingGiveaways`, `pings:no:${guild.id}:pingGiveaways`]);
  assert.match(logText(guild), /Pytanie o rolę „Ping giveaway” na priv dla roli \*\*✅ Członek\*\* – do 4 osób/);

  const posted = await call('POST', '/api/admin/pings/panel', { body: { channel: ch(guild, 'chat').id, text: 'Kliknij i wybierz!' } });
  assert.equal(posted.status, 200, JSON.stringify(posted.body));
  assert.equal(posted.body.channelId, ch(guild, 'chat').id);
  assert.match(textOf(ch(guild, 'chat').messageList.at(-1).body), /Kliknij i wybierz!/);
  assert.equal((await call('POST', '/api/admin/pings/panel', { body: { channel: 'kosmos' } })).status, 404);
  assert.match(logText(guild), /Lista „Powiadomienia” na priv dla roli \*\*✅ Członek\*\* – do 4 osób/);
  assert.match(logText(guild), /Przycisk „Wybierz powiadomienia” na kanale/);
});
