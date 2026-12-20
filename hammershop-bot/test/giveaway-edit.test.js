'use strict';

// „Edytuj” on a running giveaway and the calendar for its end (the owner, 20 December: „zrób, że mogę zmienić,
// edytować giveaway, datę itd., i że mogę wybrać datę lepiej – taki kalendarz mi wyskakuje i godzina”). Over real HTTP
// against the admin API (PUT giveaways/<id>, POST giveaways { endsAt }) with the fake Discord server, then the form in a
// real browser at 1366 and 390 px: the calendar picks a day and an hour, „Edytuj” fills the form, „Zapisz zmiany”
// changes the card. GW_SHOTS=<dir> also saves screenshots.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild, validateMessage } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const giveaways = require('../src/features/giveaways');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const DEV = { id: '200000000000000212', username: 'dev', global_name: 'Dev', avatar: null }; // an admin, but not CEO
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const role = (guild, key) => db.roleId(guild.id, key);
const ch = (guild, key) => guild.channels.cache.get(db.channelId(guild.id, key));
const logText = (guild) => (ch(guild, 'serverLogs')?.messageList ?? []).map((m) => textOf(m.body)).join('\n');
const stored = (guild) => Object.values(db.guild(guild.id).giveaways);
const cardOf = (guild, gw) => ch(guild, 'giveaways').messageList.find((m) => m.id === gw.messageId);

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

/** The built launcher server, the site on a local port, the owner and an admin who is not CEO signed in. */
async function panel(t) {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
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
  const sids = { owner: await signIn(OWNER), dev: await signIn(DEV) };
  let ip = 0;
  const call = async (method, route, { who = 'owner', body } = {}) => {
    const res = await fetch(`${base}/api/admin/${route}`, {
      method,
      headers: { 'x-forwarded-for': `10.78.0.${++ip}`, ...(who && { cookie: sids[who] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };
  return { guild, call, base, fakes };
}

test('the calendar’s end: POST giveaways takes endsAt (ms) instead of „1d” – the old duration still works for Hammer AI', async (t) => {
  const { guild, call } = await panel(t);
  const at = Date.now() + 2 * DAY + 3 * HOUR;
  const started = await call('POST', 'giveaways', { body: { prize: 'Kalendarz', endsAt: at, winners: 1, ping: false } });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const gw = stored(guild)[0];
  assert.ok(Math.abs(gw.endsAt - at) < 2_000, 'the end is the picked time');
  for (const [endsAt, said] of [[Date.now() - HOUR, /co najmniej 1 minutę/], [Date.now() + 61 * DAY, /najwyżej 60 dni/], ['jutro', /Wybierz w kalendarzu/]]) {
    const bad = await call('POST', 'giveaways', { body: { prize: 'Zły', endsAt } });
    assert.equal(bad.status, 400, String(endsAt));
    assert.match(bad.body.error, said);
  }
  assert.match((await call('POST', 'giveaways', { body: { prize: 'Bez końca' } })).body.error, /Wybierz datę i godzinę w kalendarzu/);
  const old = await call('POST', 'giveaways', { body: { prize: 'Po staremu', duration: '2h', ping: false } });
  assert.equal(old.status, 200, 'Hammer AI’s card still sends how long');
  assert.equal(stored(guild).length, 2);
});

test('„Edytuj”: the end, the name, the description, the winners, who may join – the card on Discord follows, the log says what changed', async (t) => {
  const { guild, call } = await panel(t);
  const started = await call('POST', 'giveaways', { body: { prize: 'Świąteczny giveaway', endsAt: Date.now() + DAY, winners: 1, description: 'Stary opis.', ping: false } });
  const gw = stored(guild).find((g) => g.id === started.body.started.id);
  gw.entries.push('200000000000000301', '200000000000000302');
  const row = started.body.giveaways.find((g) => g.id === gw.id);
  assert.deepEqual([row.spec, row.requiredRoleId, row.editedAt], [null, null, null], 'the list gives the form what it needs');

  const later = Date.now() + 5 * DAY + 2 * HOUR;
  const edited = await call('PUT', `giveaways/${gw.id}`, {
    body: { endsAt: later, prize: 'Wielki świąteczny giveaway', description: 'Nowy opis – **pogrubiony**.', winners: 3, requiredRole: role(guild, 'member'), minInvites: 2 },
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.deepEqual(edited.body.edited.changes.sort(), ['description', 'endsAt', 'minInvites', 'prize', 'requiredRoleId', 'winnersCount']);
  assert.deepEqual([gw.prize, gw.description, gw.winnersCount, gw.requiredRoleId, gw.minInvites, gw.editedBy], ['Wielki świąteczny giveaway', 'Nowy opis – **pogrubiony**.', 3, role(guild, 'member'), 2, OWNER.id]);
  assert.ok(Math.abs(gw.endsAt - later) < 2_000);
  assert.deepEqual(gw.entries, ['200000000000000301', '200000000000000302'], 'who joined stays in');
  const card = cardOf(guild, gw).body;
  validateMessage(card, guild);
  const said = textOf(card);
  assert.match(said, /# .* Wielki świąteczny giveaway\nNowy opis – \*\*pogrubiony\*\*\./);
  assert.match(said, new RegExp(`<t:${Math.floor(gw.endsAt / 1000)}:R>`), 'the card counts down to the new end');
  assert.match(said, /\*\*Zwycięzcy:\*\* 3\s·\s\*\*Uczestnicy:\*\* 2/);
  assert.match(said, new RegExp(`\\*\\*Wymagana rola:\\*\\* <@&${role(guild, 'member')}>`));
  assert.match(said, /Trzeba zaprosić co najmniej \*\*2\*\* osoby/);
  assert.match(logText(guild), /🎉 Giveaway \*\*Wielki świąteczny giveaway\*\* zmieniony z panelu – nazwa: „Świąteczny giveaway” → „Wielki świąteczny giveaway” · koniec: \d\d\.\d\d\.\d{4} \d\d:\d\d → \d\d\.\d\d\.\d{4} \d\d:\d\d · zwycięzców: 1 → 3 · opis: „Stary opis\.” → „Nowy opis[^”]*” · kto może dołączyć: każdy → <@&\d+> · min\. zaproszeń: bez wymogu → 2/);
  assert.equal(edited.body.giveaways.find((g) => g.id === gw.id).editedAt, gw.editedAt);

  // Nothing changed → nothing written, no log line; everyone again with '' for the role.
  const lines = logText(guild).split('\n').length;
  const same = await call('PUT', `giveaways/${gw.id}`, { body: { prize: 'Wielki świąteczny giveaway', winners: 3 } });
  assert.deepEqual([same.status, same.body.edited.changes], [200, []]);
  assert.equal(logText(guild).split('\n').length, lines);
  assert.equal((await call('PUT', `giveaways/${gw.id}`, { body: { requiredRole: '', minInvites: 0, description: '' } })).status, 200);
  assert.deepEqual([gw.requiredRoleId, gw.minInvites, gw.description], [null, null, null]);

  // What is typed wrong is said; the giveaway stays as it was.
  for (const [body, re] of [
    [{ endsAt: Date.now() - HOUR }, /co najmniej minutę od teraz/],
    [{ endsAt: Date.now() + 61 * DAY }, /najpóźniej za 60 dni/],
    [{ endsAt: 'sobota' }, /Wybierz w kalendarzu/],
    [{ winners: 0 }, /od 1 do 20/],
    [{ requiredRole: 'Nie ma takiej' }, /Nie ma takiej roli/],
    [{ prize: '' }, /Wpisz, co można wygrać/],
  ]) {
    const bad = await call('PUT', `giveaways/${gw.id}`, { body });
    assert.equal(bad.status, 400, JSON.stringify(body));
    assert.match(bad.body.error, re);
  }
  assert.equal(gw.prize, 'Wielki świąteczny giveaway');

  // Only 👑 CEO and 🔱 Co-CEO; an unknown one; an ended one cannot change.
  assert.equal((await call('PUT', `giveaways/${gw.id}`, { who: 'dev', body: { winners: 5 } })).status, 403);
  assert.equal(gw.winnersCount, 3);
  assert.equal((await call('PUT', 'giveaways/nie-ma', { body: { winners: 2 } })).status, 404);
  await call('POST', `giveaways/${gw.id}/end`, { body: {} });
  const late = await call('PUT', `giveaways/${gw.id}`, { body: { winners: 1 } });
  assert.equal(late.status, 400);
  assert.match(late.body.error, /zmienić można tylko trwający/);
  assert.equal(late.body.giveaways, undefined);
});

test('„Edytuj” the prizes: the picker’s set comes back, places are checked against the winners, an old /giveaway with młotki keeps its flow', async (t) => {
  const { guild, call } = await panel(t);
  const started = await call('POST', 'giveaways', { body: { prize: '', endsAt: Date.now() + DAY, winners: 2, rewards: { all: [{ type: 'hammers', amount: 100 }] }, asCode: true, ping: false } });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const gw = stored(guild).find((g) => g.id === started.body.started.id);
  assert.deepEqual(started.body.giveaways.find((g) => g.id === gw.id).spec, { all: [{ type: 'hammers', amount: 100 }] });

  const perPlace = { places: [[{ type: 'plus', days: 0 }, { type: 'thing', key: 'wings/angel' }]], all: [{ type: 'hammers', amount: 250 }] };
  const edited = await call('PUT', `giveaways/${gw.id}`, { body: { rewards: perPlace, prize: '' } });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.deepEqual(gw.rewards.places[0].map((p) => p.key ?? p.type), ['plus', 'wings/angel']);
  assert.equal(gw.prize, 'Hammer+ na zawsze + Skrzydła: Anielskie i więcej', 'an empty name is made from the prizes again');
  assert.equal(gw.asCode, true, '„Nagroda jako kod” stays');
  assert.match(textOf(cardOf(guild, gw).body), /🥇 \*\*1\. miejsce:\*\* Hammer\+ na zawsze · Skrzydła: Anielskie/);
  assert.match(logText(guild), /zmieniony z panelu – [^\n]*nagrody: „100 młotków” → „Hammer\+ na zawsze \+ Skrzydła: Anielskie i więcej”/);
  const spec = edited.body.giveaways.find((g) => g.id === gw.id).spec;
  assert.deepEqual(spec.places[0].map((p) => p.key ?? p.type), ['plus', 'wings/angel']);

  // Fewer winners than places → said, nothing changes; the same set in another order is no change.
  const tooFew = await call('PUT', `giveaways/${gw.id}`, { body: { winners: 1, rewards: { ...perPlace, places: [...perPlace.places, [{ type: 'thing', key: 'cape/gold' }]] } } });
  assert.equal(tooFew.status, 400);
  assert.match(tooFew.body.error, /Nagrody są dla 2 miejsc, a zwycięzców jest 1/);
  assert.equal(gw.winnersCount, 2);
  const reordered = { places: [[...perPlace.places[0]].reverse()], all: perPlace.all };
  assert.deepEqual((await call('PUT', `giveaways/${gw.id}`, { body: { rewards: reordered } })).body.edited.changes, []);
  assert.equal((await call('PUT', `giveaways/${gw.id}`, { body: { rewards: null, prize: 'Nagrody wydaje zespół', asCode: false } })).status, 200);
  assert.deepEqual([gw.rewards, gw.asCode, gw.hammers], [undefined, undefined, null], 'no bot-given prize any more');

  // An old /giveaway with młotki (no picked set): its młotki are in the form's set; a new end leaves its flow alone.
  const old = (await giveaways.start(guild, { id: OWNER.id }, { prize: '300 młotków', durationMs: DAY, winners: 1, hammers: 300, ping: false })).gw;
  const list = await call('GET', 'giveaways');
  assert.deepEqual(list.body.giveaways.find((g) => g.id === old.id).spec, { all: [{ type: 'hammers', amount: 300 }] });
  const moved = await call('PUT', `giveaways/${old.id}`, { body: { endsAt: Date.now() + 2 * DAY, rewards: { all: [{ type: 'hammers', amount: 300 }] }, asCode: false } });
  assert.deepEqual(moved.body.edited.changes, ['endsAt']);
  assert.deepEqual([old.hammers, old.rewards], [300, undefined], 'the old claim flow stays');
  // … „Nagroda jako kod” turns its młotki into the picked set
  assert.equal((await call('PUT', `giveaways/${old.id}`, { body: { asCode: true } })).status, 200);
  assert.deepEqual([old.hammers, old.rewards.all, old.asCode], [null, [{ type: 'hammers', amount: 300 }], true]);
});

test('/admin → Konkursy in a real browser: the calendar picks the end, „Edytuj” fills the form and saves', { skip: !pw && 'no Playwright' }, async (t) => {
  const { guild, base, fakes } = await panel(t);
  const shots = process.env.GW_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const running = (await giveaways.start(guild, { id: OWNER.id }, { prize: 'Hammer+ na zawsze', durationMs: 3 * DAY, winners: 2, rewards: { all: [{ type: 'plus', days: 0 }] }, asCode: true, ping: false })).gw;
  running.entries.push('200000000000000301');

  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => browser.close());
  for (const w of [1366, 390]) {
    const context = await browser.newContext({ viewport: { width: w, height: w > 1000 ? 900 : 844 }, locale: 'pl-PL', timezoneId: 'Europe/Warsaw' });
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.98.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#konkursy`);
    await page.locator('#gw-list .item').first().waitFor();

    // The end: a field with a calendar; by default tomorrow, on a full hour.
    const ends = page.locator('#gw-ends');
    const first = new Date(await ends.inputValue());
    assert.ok(first.getTime() > Date.now() + 23 * HOUR && first.getMinutes() === 0, `default end: ${await ends.inputValue()}`);
    assert.match(await page.locator('#gw-ends-said').textContent(), /za (1 dzień|23 godz\.|24 godz\.)/);
    await page.locator('#gw-ends + .dt-open').click();
    const pop = page.locator('.dt-pop:not([hidden])');
    await pop.waitFor();
    assert.match(await pop.locator('.dt-month').textContent(), /\d{4}/);
    // a quick chip, then a day of the next month and an hour
    await pop.locator('.dt-quick button', { hasText: 'Za tydzień' }).click();
    assert.ok(new Date(await ends.inputValue()).getTime() > Date.now() + 6.9 * DAY);
    await pop.locator('.dt-next').click();
    await pop.locator('.dt-day:not(.out):not([disabled])', { hasText: /^15$/ }).click();
    await pop.locator('.dt-hour').selectOption('18');
    await pop.locator('.dt-minute').selectOption('30');
    if (shots && w === 1366) await page.locator('#gw-form').screenshot({ path: path.join(shots, 'gw-calendar-1366.png') });
    if (shots && w === 390) await page.screenshot({ path: path.join(shots, 'gw-calendar-390.png') });
    await pop.locator('.dt-done').click();
    assert.equal(await page.locator('.dt-pop:not([hidden])').count(), 0, 'the calendar closes');
    const picked = new Date(await ends.inputValue());
    assert.deepEqual([picked.getDate(), picked.getHours(), picked.getMinutes()], [15, 18, 30]);
    assert.match(await page.locator('#gw-ends-said').textContent(), /15 [a-ząćęłńóśźż]+ \d{4}, 18:30/);

    // „Edytuj” on the running one: the form takes its values, the channel is fixed.
    const item = page.locator('#gw-list .item', { hasText: running.prize }).first();
    await item.locator('button', { hasText: 'Edytuj' }).click();
    assert.equal(await page.locator('#gw-editing').isVisible(), true);
    assert.equal(await page.locator('#gw-prize').inputValue(), running.prize);
    assert.equal(await page.locator('#gw-winners').inputValue(), String(running.winnersCount));
    assert.equal(await page.locator('#gw-channel').isDisabled(), true);
    assert.equal(await page.locator('#gw-start').textContent(), 'Zapisz zmiany');
    assert.match(await page.locator('#gw-sets').textContent(), /Hammer\+ na zawsze/);
    assert.equal(await ends.inputValue(), await page.evaluate((ms) => window.HSDates.local(ms), running.endsAt), 'its end, in the browser’s time');
    // a later end with the calendar, three winners, save
    await page.locator('#gw-ends + .dt-open').click();
    await page.locator('.dt-pop:not([hidden]) .dt-quick button', { hasText: 'Za tydzień' }).click();
    await page.locator('.dt-pop:not([hidden]) .dt-done').click();
    await page.locator('#gw-winners').fill(w === 1366 ? '3' : '4');
    if (shots) await page.locator('#gw-form').screenshot({ path: path.join(shots, `gw-edit-${w}.png`) });
    await page.locator('#gw-start').click();
    await page.locator('.toast', { hasText: 'Zapisano' }).first().waitFor();
    assert.equal(running.winnersCount, w === 1366 ? 3 : 4);
    assert.ok(running.endsAt > Date.now() + 6.9 * DAY, 'the new end is saved');
    assert.equal(await page.locator('#gw-editing').isVisible(), false, 'the form is a new giveaway again');
    assert.equal(await page.locator('#gw-start').textContent(), 'Zacznij giveaway');
    assert.equal(await page.locator('#gw-channel').isDisabled(), false);

    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(wide <= 0, `nothing wider than the screen (${wide}px)`);
    assert.deepEqual(problems, []);
    await context.close();
  }
});
