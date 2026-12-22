'use strict';

// 🎮 „Tylko Minecraft premium” in Discord giveaways (the owner, 22 December: members without a paid Minecraft joined,
// won and could not take the prize): a giveaway with the option lets in only members whose Discord account is linked
// to a Minecraft account – the link the launcher proves with the account's own Microsoft sign-in (src/web/profiles.js).
// Who clicks „Dołącz” without it is told how to link; the draw skips them; a winner without it cannot claim. The option
// is the owner's per giveaway (off = everyone, for prizes from outside the launcher), on by default in /giveaway, the
// panel and Hammer AI; an ended giveaway gets „Losuj za osoby bez premium”. Over the fake Discord, then the admin API
// over real HTTP and the form in a real browser at 1366 and 390 px. GW_SHOTS=<dir> also saves screenshots.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const fakes = require('./helpers/aiFakes');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { db } = require('./helpers/setup');
const { FakeGuild, validateMessage } = require('./helpers/fakeDiscord');
const { createInteraction, lastResponse, textOf, customIds } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const handle = require('../src/handlers/interactions');
const giveaways = require('../src/features/giveaways');
const prizes = require('../src/features/ai/prizes');
const website = require('../src/features/website');
const profiles = require('../src/web/profiles');
const panelActions = require('../src/web/agentactions');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const { uid, role, click } = fakes;
let guild;
const mcOf = (nick) => crypto.createHash('md5').update(nick).digest('hex');
const member = () => guild.addMember(uid(), [role('member')]);
const owner = () => guild.members.cache.get(guild.ownerId);
const ch = (key, g = guild) => g.channels.cache.get(db.channelId(g.id, key));
const said = (i) => textOf(lastResponse(i));
/** The member's Discord account linked to a Minecraft account – what the launcher's „Zobacz swój profil” does. */
const link = (who, nick) => profiles.useCode({ id: who.id }, profiles.issueCode({ mc: mcOf(nick), name: nick }).code);
const command = async (who, subcommand, options) => {
  const i = createInteraction({ guild, member: who, kind: 'command', commandName: 'giveaway', subcommand, options });
  await handle(i, fakes.commands);
  return i;
};
test.before(() => webStore.load()); // the linked accounts live with the website

/** The giveaway ends now; the draw takes the entries in their order (the first entry first). */
async function drawn(gw, run = () => giveaways.end(guild, gw)) {
  const real = crypto.randomInt;
  crypto.randomInt = () => 0;
  try {
    return await run();
  } finally {
    crypto.randomInt = real;
  }
}

test('a premium-only giveaway: no linked Minecraft account – no entry, with the steps to link; linked – in; the draw skips who lost the link', async () => {
  guild = await fakes.server({});
  const [bez, premka, potem] = [member(), member(), member()];
  link(premka, 'Premka');
  const { gw } = await giveaways.start(guild, owner(), { prize: 'Hammer+ na zawsze', durationMs: 3_600_000, winners: 2, premiumOnly: true });
  assert.equal(gw.premiumOnly, true);
  const card = giveaways.card(guild, gw);
  validateMessage(card, guild);
  assert.match(textOf(card), /🎮 Tylko dla graczy z \*\*Minecraft premium\*\* – konto Minecraft połączone z Discordem/);

  const no = await click(bez, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.match(said(no), /Ten giveaway jest tylko dla graczy z \*\*Minecraft premium\*\*/);
  assert.match(said(no), /Otwórz \*\*Hammer Launcher\*\* i zaloguj się kontem Microsoft/);
  assert.match(said(no), /\*\*Ustawienia → Konta Microsoft\*\* i kliknij \*\*„Zobacz swój profil”\*\*/);
  assert.match(said(no), /Wróć tutaj i kliknij \*\*Dołącz\*\* jeszcze raz/);
  assert.deepEqual(gw.entries, []);

  await click(premka, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.deepEqual(gw.entries, [premka.id]);

  // linked after the refusal → the same button lets them in
  link(bez, 'JuzPremka');
  await click(bez, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.deepEqual(gw.entries, [premka.id, bez.id]);

  // someone who joined and then took the link off is not drawn
  link(potem, 'Odlaczony');
  await click(potem, ch('giveaways'), `gw:enter:${gw.id}`);
  profiles.unlink(mcOf('Odlaczony'));
  gw.entries = [potem.id, premka.id, bez.id];
  const winners = await drawn(gw);
  assert.deepEqual(winners, [premka.id, bez.id], 'the unlinked entry is passed over');
});

test('the option off: everyone may join and win – the card says nothing about Minecraft; it cannot be turned on away from the launcher’s website', async () => {
  guild = await fakes.server({});
  const [bez, premka] = [member(), member()];
  link(premka, 'Premka2');
  const { gw } = await giveaways.start(guild, owner(), { prize: 'Discord Nitro', durationMs: 3_600_000, winners: 2 });
  assert.equal(gw.premiumOnly, undefined);
  assert.doesNotMatch(textOf(giveaways.card(guild, gw)), /Minecraft premium/);
  await click(bez, ch('giveaways'), `gw:enter:${gw.id}`);
  await click(premka, ch('giveaways'), `gw:enter:${gw.id}`);
  assert.deepEqual(gw.entries, [bez.id, premka.id]);
  assert.deepEqual(await drawn(gw), [bez.id, premka.id]);
  assert.equal(giveaways.overview && (await giveaways.overview(guild)).find((g) => g.id === gw.id).premiumOnly, false);
});

test('/giveaway: „tylko-premium” is on by default, „nie” lets everyone in', async () => {
  guild = await fakes.server({});
  await command(owner(), 'start', { prize: 'Tylko premki', duration: '1h', hammers: 300 });
  await command(owner(), 'start', { prize: 'Dla wszystkich', duration: '1h', premium_only: false });
  const [strict, open] = ['Tylko premki', 'Dla wszystkich'].map((p) => giveaways.find(guild.id, p));
  assert.equal(strict.premiumOnly, true);
  assert.equal(open.premiumOnly, undefined);
  const bez = member();
  assert.match(said(await click(bez, ch('giveaways'), `gw:enter:${strict.id}`)), /tylko dla graczy z \*\*Minecraft premium\*\*/);
  await click(bez, ch('giveaways'), `gw:enter:${open.id}`);
  assert.deepEqual([strict.entries, open.entries], [[], [bez.id]]);
});

test('„Edytuj” switches a running giveaway to premium-only: the card says it, who is in without a link is skipped at the draw', async () => {
  guild = await fakes.server({});
  const [bez, premka] = [member(), member()];
  link(premka, 'Premka3');
  const { gw } = await giveaways.start(guild, owner(), { prize: '500 młotków', durationMs: 3_600_000, winners: 1, hammers: 500 });
  await click(bez, ch('giveaways'), `gw:enter:${gw.id}`);
  await click(premka, ch('giveaways'), `gw:enter:${gw.id}`);
  const { changes } = await giveaways.edit(guild, gw, { premiumOnly: true }, { by: guild.ownerId });
  assert.deepEqual(changes.map((c) => [c.what, c.from, c.to]), [['premiumOnly', false, true]]);
  assert.equal(gw.premiumOnly, true);
  assert.match(textOf(ch('giveaways').messageList.find((m) => m.id === gw.messageId).body), /Tylko dla graczy z \*\*Minecraft premium\*\*/);
  assert.deepEqual(await drawn(gw), [premka.id], 'the entry without a link stays on the list but cannot win');
  // and back off again for the next one
  const second = (await giveaways.start(guild, owner(), { prize: 'Nitro', durationMs: 3_600_000, winners: 1, premiumOnly: true })).gw;
  await giveaways.edit(guild, second, { premiumOnly: false }, { by: guild.ownerId });
  assert.equal(second.premiumOnly, undefined);
  await click(bez, ch('giveaways'), `gw:enter:${second.id}`);
  assert.deepEqual(second.entries, [bez.id]);
});

test('an ended giveaway with winners without premium: „Losuj za osoby bez premium” replaces only them, keeps the linked and the claimed', async () => {
  guild = await fakes.server({});
  const [bezA, premka, bezB, odebral, nowyA, nowyBez, nowyB] = Array.from({ length: 7 }, member);
  for (const [who, nick] of [[premka, 'Wygral'], [nowyA, 'NowyA'], [nowyB, 'NowyB']]) link(who, nick);
  // the giveaway from before: everyone could join – four winners, two of them without Minecraft premium
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 4, rewards: { all: [{ type: 'hammers', amount: 1000 }] }, asCode: true });
  gw.entries = [bezA, premka, bezB, odebral, nowyA, nowyBez, nowyB].map((m) => m.id);
  assert.deepEqual(await drawn(gw), [bezA.id, premka.id, bezB.id, odebral.id]);
  // one winner without a link already took the code – a claimed prize stays
  const got = await click(odebral, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(said(got), /Nagroda odebrana/);
  assert.deepEqual(giveaways.unverifiedWinners(gw), [bezA.id, bezB.id]);
  const row = (await giveaways.overview(guild)).find((g) => g.id === gw.id);
  assert.deepEqual([row.premiumOnly, row.noPremium], [false, 2]);
  assert.deepEqual(row.winners.map((w) => w.premium), [false, true, false, false]);

  const { winners, replaced } = await drawn(gw, () => giveaways.rerollPremium(guild, gw));
  assert.deepEqual(replaced, [bezA.id, bezB.id]);
  assert.deepEqual(winners, [nowyA.id, nowyB.id], 'one new winner for each, only among the linked');
  assert.equal(gw.premiumOnly, true);
  assert.deepEqual(giveaways.current(gw).sort(), [premka.id, odebral.id, nowyA.id, nowyB.id].sort());
  const body = ch('giveaways').messageList.at(-1).body;
  validateMessage(body, guild);
  const text = textOf(body);
  assert.match(text, /Nowi zwycięzcy/);
  assert.match(text, new RegExp(`tylko dla graczy z \\*\\*Minecraft premium\\*\\*[\\s\\S]*<@${bezA.id}>, <@${bezB.id}>[\\s\\S]*losujemy za te osoby jeszcze raz`));
  assert.ok(customIds(body).includes(`gwc:claim:${gw.id}`));

  // the replaced cannot claim; the linked winner from the first draw and the new ones can
  assert.match(said(await click(bezA, ch('giveaways'), `gwc:claim:${gw.id}`)), /Po ponownym losowaniu ta nagroda przeszła na inną osobę/);
  assert.match(said(await click(premka, ch('giveaways'), `gwc:claim:${gw.id}`)), /Nagroda odebrana/);
  assert.match(said(await click(nowyA, ch('giveaways'), `gwc:claim:${gw.id}`)), /Nagroda odebrana/);
  // nothing left to replace
  await assert.rejects(giveaways.rerollPremium(guild, gw), /nie ma kogo wymieniać/);
  assert.equal((await giveaways.overview(guild)).find((g) => g.id === gw.id).noPremium, 0);
  // a running one is switched with „Edytuj”, not rerolled
  const running = (await giveaways.start(guild, owner(), { prize: 'Trwa', durationMs: 3_600_000 })).gw;
  await assert.rejects(giveaways.rerollPremium(guild, running), /jeszcze trwa – włącz w nim „Tylko Minecraft premium” przyciskiem „Edytuj”/);
});

test('a premium-only prize is not handed to a winner without a link: the button explains how to link, then gives the prize', async () => {
  guild = await fakes.server({});
  const [zwyciezca, premka] = [member(), member()];
  link(premka, 'Premka5');
  const { gw } = await giveaways.start(guild, owner(), { prize: '', durationMs: 3_600_000, winners: 2, rewards: { all: [{ type: 'hammers', amount: 500 }] }, asCode: true });
  gw.entries = [zwyciezca.id, premka.id];
  await drawn(gw);
  gw.premiumOnly = true; // switched after the draw (e.g. by a reroll for others)
  assert.equal(prizes.precheck({ guildId: guild.id, userId: zwyciezca.id, giveawayId: gw.id }).result, 'no-premium');
  const no = await click(zwyciezca, ch('giveaways'), `gwc:claim:${gw.id}`);
  assert.match(said(no), /Ta nagroda jest tylko dla graczy z Minecraft premium/);
  assert.match(said(no), /kliknij \*\*Odbierz nagrodę\*\* jeszcze raz/);
  assert.equal(gw.claims?.[zwyciezca.id], undefined, 'nothing written – the win waits');
  link(zwyciezca, 'TerazPremka');
  assert.match(said(await click(zwyciezca, ch('giveaways'), `gwc:claim:${gw.id}`)), /Nagroda odebrana/);
});

// ───────────── The admin panel and Hammer AI ─────────────
const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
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

/** The built launcher server, the site on a local port, the owner signed in. */
async function panel(t) {
  const web = await startFakes();
  const g = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild: g, mode: 'add', invokerId: g.ownerId });
  website._setClient(g.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({
    catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: website.panelLog, giveaways: website.panelGiveaways,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  web.state.siteBase = base;
  useFakes(env, web.base, base);
  t.after(() => {
    site.close();
    web.server.close();
  });
  const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
  web.state.user = OWNER;
  const start = await fetch(`${base}/api/shop/auth/start?next=admin`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  const sid = cookieOf(back, 'hs_sid');
  let ip = 0;
  const call = async (method, route, body) => {
    const res = await fetch(`${base}/api/admin/${route}`, {
      method,
      headers: { 'x-forwarded-for': `10.79.0.${++ip}`, cookie: sid, ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };
  const people = (n) => Array.from({ length: n }, () => g.addMember(uid(), [db.roleId(g.id, 'member')]));
  return { guild: g, call, base, web, people };
}
const logText = (g) => (ch('serverLogs', g)?.messageList ?? []).map((m) => textOf(m.body)).join('\n');

test('the admin API: premiumOnly at the start and in „Edytuj”, the list says who has no premium, reroll { premium: true } replaces them', async (t) => {
  const { guild: g, call, people } = await panel(t);
  guild = g;
  const list = await call('GET', 'giveaways');
  assert.equal(list.body.premium, true, 'the linked accounts are there – the option can be used');

  const made = await call('POST', 'giveaways', { prize: 'Dla premek', duration: '1d', winners: 2, premiumOnly: true });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const strict = giveaways.find(g.id, made.body.started.id);
  assert.equal(strict.premiumOnly, true);
  const open = giveaways.find(g.id, (await call('POST', 'giveaways', { prize: 'Nitro dla każdego', duration: '1d', winners: 3 })).body.started.id);
  assert.equal(open.premiumOnly, undefined, 'not sent (an older page) – everyone, as before');
  assert.deepEqual((await call('GET', 'giveaways')).body.giveaways.map((x) => [x.prize, x.premiumOnly]).sort(), [['Dla premek', true], ['Nitro dla każdego', false]]);

  // „Edytuj”: on, with the log line
  const edited = await call('PUT', `giveaways/${open.id}`, { premiumOnly: true });
  assert.deepEqual(edited.body.edited.changes, ['premiumOnly']);
  assert.equal(open.premiumOnly, true);
  assert.match(logText(g), /Giveaway \*\*Nitro dla każdego\*\* zmieniony z panelu – tylko Minecraft premium: nie → tak/);
  await call('PUT', `giveaways/${open.id}`, { premiumOnly: false });
  assert.equal(open.premiumOnly, undefined);

  // the ended one: three winners, two without a linked account
  const [a, b, c, d, e] = people(5);
  link(b, 'PanelPremka');
  link(d, 'PanelNowy');
  open.entries = [a.id, b.id, c.id, d.id, e.id];
  await drawn(open);
  const row = (await call('GET', 'giveaways')).body.giveaways.find((x) => x.id === open.id);
  assert.deepEqual([row.ended, row.noPremium, row.winners.map((w) => w.premium)], [true, 2, [false, true, false]]);
  const real = crypto.randomInt;
  crypto.randomInt = () => 0;
  let again;
  try {
    again = await call('POST', `giveaways/${open.id}/reroll`, { premium: true });
  } finally {
    crypto.randomInt = real;
  }
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.deepEqual([again.body.replaced, again.body.winners], [[a.id, c.id], [d.id]], 'only one linked entry was left to draw');
  assert.equal(open.premiumOnly, true);
  assert.match(logText(g), new RegExp(`ponowne losowanie za osoby bez Minecraft premium \\(<@${a.id}>, <@${c.id}>\\) – nowi zwycięzcy: <@${d.id}>`));
  const after = (await call('GET', 'giveaways')).body.giveaways.find((x) => x.id === open.id);
  assert.deepEqual([after.premiumOnly, after.noPremium], [true, 0]);
  assert.equal((await call('POST', `giveaways/${open.id}/reroll`, { premium: true })).status, 400);
});

test('Hammer AI giveaway_discord: premium-only is the default of the card, „tylko_premium: false” opens it, a reroll for the ones without premium', async (t) => {
  const { guild: g, people } = await panel(t);
  guild = g;
  const ctx = () => ({ actions: [], currency: () => 'pln', giveaways: website.panelGiveaways });
  const blank = { operacja: 'lista', giveaway: '', nagroda: '', mlotki: 0, hammer_plus_dni: -1, czas: '', zwyciezcy: 1, kanal: '', opis: '', wymagana_rola: '', min_zaproszen: 0, ping: true };
  const strict = ctx();
  await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', mlotki: 500, czas: '1d' }, strict);
  assert.deepEqual([strict.actions[0].fields.premiumOnly, strict.actions[0].canPremium], [true, true]);
  const open = ctx();
  await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'start', nagroda: 'Nitro', czas: '1d', tylko_premium: false }, open);
  assert.equal(open.actions[0].fields.premiumOnly, false);

  const { gw } = await giveaways.start(g, { id: OWNER.id }, { prize: 'Stary giveaway', durationMs: 3_600_000, winners: 2, ping: false });
  const [a, b, c] = people(3);
  link(b, 'AiPremka');
  link(c, 'AiNowy');
  gw.entries = [a.id, b.id, c.id];
  await drawn(gw);
  const listed = JSON.parse(await panelActions.prepare('giveaway_discord', blank, ctx())).giveawaye.find((x) => x.id === gw.id);
  assert.equal(listed.tylko_minecraft_premium, 'nie – każdy może dołączyć');
  assert.match(listed.zwyciezcy_bez_minecraft_premium, /^1 – nie odbiorą nagrody/);
  const again = ctx();
  assert.match(await panelActions.prepare('giveaway_discord', { ...blank, operacja: 'losuj_ponownie', giveaway: gw.id, tylko_premium: true }, again), /Ponowne losowanie za osoby bez Minecraft premium: Stary giveaway/);
  assert.deepEqual([again.actions[0].op, again.actions[0].fields.premium, again.actions[0].fields.noPremium], ['reroll', true, 1]);
  assert.deepEqual(giveaways.current(gw), [a.id, b.id], 'a card only – nothing drawn yet');
});

test('/admin → Konkursy in a real browser: the „Tylko Minecraft premium” box, the badge, „Losuj za osoby bez premium”', { skip: !pw && 'no Playwright' }, async (t) => {
  const { guild: g, base, web, people } = await panel(t);
  guild = g;
  const shots = process.env.GW_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => browser.close());
  for (const w of [1366, 390]) {
    // an ended giveaway from before: four winners, three without a linked Minecraft account
    const old = (await giveaways.start(g, { id: OWNER.id }, { prize: `Hammer+ na zawsze i 5000 młotków (${w})`, durationMs: 3_600_000, winners: 4, rewards: { all: [{ type: 'plus', days: 0 }, { type: 'hammers', amount: 5000 }] }, asCode: true, ping: false })).gw;
    const crowd = people(7);
    crowd.forEach((m, i) => {
      m.user.username = ['kacper_bez', 'ola_premium', 'bartek_bez', 'zuza_bez', 'kuba_premium', 'maja_premium', 'igor_premium'][i];
      m.displayName = m.user.username;
    });
    [1, 4, 5, 6].forEach((i) => link(crowd[i], `Premka${w}x${i}`));
    old.entries = crowd.map((m) => m.id);
    await drawn(old);

    const context = await browser.newContext({ viewport: { width: w, height: w > 1000 ? 900 : 844 }, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.97.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    web.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#konkursy`);
    await page.locator('#gw-list .item').first().waitFor();

    // a new giveaway: the box is ticked by default
    const box = page.locator('#gw-premium');
    assert.equal(await box.isChecked(), true);
    assert.match(await page.locator('label.gw-premium').textContent(), /Tylko Minecraft premium[\s\S]*Odznacz, gdy nagroda nie jest z launchera/);
    await page.locator('#gw-prize').fill(`Tylko dla premek (${w})`);
    await page.locator('label.gw-premium').scrollIntoViewIfNeeded();
    if (shots) await page.locator('#gw-form').screenshot({ path: path.join(shots, `gw-premium-form-${w}.png`) });
    await page.locator('#gw-start').click();
    await page.locator('.toast', { hasText: 'wystartował' }).first().waitFor();
    const strict = giveaways.find(g.id, `Tylko dla premek (${w})`);
    assert.equal(strict.premiumOnly, true);
    assert.equal(await box.isChecked(), true, 'still ticked for the next one');

    // „for everyone”: unticked → no rule; the list says which is which
    await page.locator('#gw-prize').fill(`Nitro dla wszystkich (${w})`);
    await box.uncheck();
    await page.locator('#gw-start').click();
    await page.locator('#gw-list .item', { hasText: `Nitro dla wszystkich (${w})` }).first().waitFor();
    assert.equal(giveaways.find(g.id, `Nitro dla wszystkich (${w})`).premiumOnly, undefined);
    assert.match(await page.locator('#gw-list .item', { hasText: `Tylko dla premek (${w})` }).first().textContent(), /🎮 tylko Minecraft premium/);
    assert.match(await page.locator('#gw-list .item', { hasText: `Nitro dla wszystkich (${w})` }).first().textContent(), /dla wszystkich \(także bez premium\)/);

    // „Edytuj” takes the giveaway's own value and saves the switch
    await page.locator('#gw-list .item', { hasText: `Nitro dla wszystkich (${w})` }).first().locator('button', { hasText: 'Edytuj' }).click();
    assert.equal(await box.isChecked(), false);
    await box.check();
    await page.locator('#gw-start').click();
    await page.locator('.toast', { hasText: 'Zapisano' }).first().waitFor();
    assert.equal(giveaways.find(g.id, `Nitro dla wszystkich (${w})`).premiumOnly, true);

    // the ended one: the winners without premium are marked, one button draws for them
    const item = page.locator('#gw-list .item', { hasText: old.prize }).first();
    assert.equal(await item.locator('.gw-nopremium').count(), 3);
    const button = item.locator('button', { hasText: 'Losuj za osoby bez premium (3)' });
    await button.scrollIntoViewIfNeeded();
    if (shots) await item.screenshot({ path: path.join(shots, `gw-premium-ended-${w}.png`) });
    const real = crypto.randomInt;
    crypto.randomInt = () => 0;
    try {
      await button.click();
      await page.locator('.confirm, dialog, .modal').locator('button', { hasText: 'Losuj' }).last().click();
      await page.locator('.toast', { hasText: 'Wymieniono: 3' }).first().waitFor();
    } finally {
      crypto.randomInt = real;
    }
    assert.equal(old.premiumOnly, true);
    assert.deepEqual(giveaways.current(old).sort(), [crowd[1], crowd[4], crowd[5], crowd[6]].map((m) => m.id).sort());
    const done = page.locator('#gw-list .item', { hasText: old.prize }).first();
    await done.locator('.gw-winner.gone').first().waitFor();
    assert.equal(await done.locator('button', { hasText: 'Losuj za osoby bez premium' }).count(), 0);
    if (shots) await done.screenshot({ path: path.join(shots, `gw-premium-rerolled-${w}.png`) });

    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(wide <= 0, `nothing wider than the screen (${wide}px)`);
    assert.deepEqual(problems, []);
    await context.close();
  }
});
