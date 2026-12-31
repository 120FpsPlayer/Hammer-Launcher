'use strict';

// /admin → „Discord” → „Wydarzenia” in a real browser at 1366 and 390 px (the owner, 31 December): what runs, the random missions with their
// numbers, the plan with another hour, the owner's own event from the form to the history – and an admin of the team who only looks.
// No console errors, nothing wider than the screen. EVENTS_SHOTS=<dir> also saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openTab, navLines } = require('./helpers/panelNav');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const events = require('../src/web/events');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const HELPER = { id: '200000000000000041', username: 'pomocnik', global_name: 'Pomocnik', avatar: null };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const mc = (i) => i.toString(16).padStart(32, '0');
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
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A mission that runs with thirty players, a plan for two weeks, an event of the owner's to come, two in the history. */
function seed(now = Date.now()) {
  const d = webStore.shop(true);
  delete d.events;
  delete d.seasons;
  d.wallets = {};
  events.plan({ now, rnd: rnd(5) });
  const list = d.events.list;
  for (let i = list.length - 1; i >= 0; i -= 1) if (Math.abs(list[i].from - now) < DAY) list.splice(i, 1);
  const got = (n, done) => Object.fromEntries(Array.from({ length: n }, (_, i) => [mc(i + 1), i < done ? { s: 1800, at: now, done: now, h: 100 } : { s: 600, at: now }]));
  list.push({ id: 'aaaaaaaaaa', source: 'random', kind: 'play', minutes: 30, hammers: 100, xp: 0, from: now - 2 * HOUR, until: now + 5 * HOUR, ping: true, at: now - DAY, by: null, begun: now - 2 * HOUR, said: now, got: got(30, 12) });
  list.push({ id: 'bbbbbbbbbb', source: 'random', kind: 'play', minutes: 45, hammers: 75, xp: 250, from: now - 9 * DAY, until: now - 9 * DAY + 6 * HOUR, ping: true, at: now - 12 * DAY, by: null, begun: now - 9 * DAY, said: now, ended: now, got: got(41, 27) });
  list.push({ id: 'cccccccccc', source: 'owner', kind: 'info', title: 'Świąteczne granie', text: 'Gramy razem.', from: now - 12 * DAY, until: now - 12 * DAY + 6 * HOUR, ping: true, at: now - 13 * DAY, by: '1', begun: now - 12 * DAY, said: now, ended: now, got: {} });
  events.create({ title: 'Turniej budowania', text: 'Budujemy zimowy domek. Zrzuty wrzuć do galerii w launcherze.', from: now + 2 * DAY, until: now + 2 * DAY + 4 * HOUR }, { by: '1', now });
}

test('/admin → „Wydarzenia” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  db.guild(guild.id);
  const admin = await guild.roles.create({ name: 'Admin', permissions: 0n });
  db.setBuild(guild.id, { roles: { admin: admin.id } });
  guild.addMember(HELPER.id, [admin.id]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const logs = [];
  const site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: async (l) => logs.push(l), plus: website.panelPlus });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => {
    browser.close();
    site.close();
    fakes.server.close();
  });
  const shots = process.env.EVENTS_SHOTS;
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    seed();
    const open = async (user) => {
      const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce' });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      fakes.state.user = user;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#wydarzenia`);
      await page.locator('#ev-now .ev-item').waitFor();
      return { page, problems, context };
    };
    const { page, problems, context } = await open(OWNER);
    const wide = () => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.match(await page.locator('#ev-now').innerText(), /Zagraj 30 minut[\s\S]*Gra już 30 osób, nagrodę ma 12 osób \(razem 1200/);
    assert.match(await page.locator('#ev-week').innerText(), /z 200/);
    assert.ok((await page.locator('#ev-plan .ev-item').count()) >= 3);
    assert.match(await page.locator('#ev-coming').innerText(), /Turniej budowania/);
    assert.match(await page.locator('#ev-history').innerText(), /Zagraj 45 minut[\s\S]*41[\s\S]*27[\s\S]*2700/);
    assert.equal(await page.locator('[data-minutes="30"] [data-f="hammers"]').inputValue(), '100');
    if (w > 1000) assert.deepEqual(await navLines(page), [1, 1]);
    let [scroll, client] = await wide();
    assert.ok(scroll <= client, `${w}: ${scroll} > ${client}`);
    if (shots) await page.screenshot({ path: path.join(shots, `panel-${w}.png`), fullPage: true });

    // the numbers: too many młotki are refused in words, a good change draws the plan anew
    await page.locator('[data-minutes="30"] [data-f="hammers"]').fill('150');
    await page.locator('#ev-settings-save').click();
    await page.locator('#ev-settings-error:visible').waitFor();
    assert.match(await page.locator('#ev-settings-error').innerText(), /od 0 do 100/);
    await page.locator('[data-minutes="30"] [data-f="hammers"]').fill('80');
    await page.locator('#ev-week-count').selectOption('5');
    await page.locator('#ev-settings-save').click();
    await page.waitForFunction(() => /wylosowany od nowa/.test(document.getElementById('toast')?.textContent ?? ''));
    assert.deepEqual([events.settings().perWeek, events.settings().plays[30].hammers], [5, 80]);

    // another day and hour for a planned one
    const planned = events.list().filter((e) => e.source === 'random' && !e.begun).sort((a, b) => a.from - b.from).at(-1);
    await page.locator('#ev-plan .ev-item').last().getByRole('button', { name: 'Zmień godzinę' }).click();
    const input = page.locator('.ev-move input[type="datetime-local"]');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(planned.from);
    await page.waitForFunction(() => document.querySelector('.ev-move input')?.value);
    await input.fill(`${day}T15:15`);
    await page.locator('.ev-move').getByRole('button', { name: 'Zapisz' }).click();
    await page.waitForFunction(() => !document.querySelector('.ev-move'));
    assert.equal(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(events.byId(planned.id).from), '15:15');

    // a second mission does not start while one runs
    await page.locator('#ev-random').click();
    await page.locator('dialog[open]').getByRole('button', { name: /Losuj/ }).click();
    await page.waitForFunction(() => /jedna naraz/.test(document.getElementById('toast')?.textContent ?? ''));

    // the owner's own event, with a reward: added, changed, taken off
    await page.locator('#ev-title').fill('Sobotni maraton');
    const at = (ms) => page.evaluate((v) => window.HSDates.local(v), ms);
    await page.locator('#ev-from').fill(await at(Date.now() + 20 * DAY));
    await page.locator('#ev-until').fill(await at(Date.now() + 20 * DAY + 6 * HOUR));
    assert.equal(await page.locator('#ev-task-box').isVisible(), false);
    await page.locator('#ev-task').check();
    await page.locator('#ev-minutes').fill('60');
    await page.locator('#ev-hammers').fill('90');
    if (shots) await page.locator('#ev-form').screenshot({ path: path.join(shots, `form-${w}.png`) });
    await page.locator('#ev-save').click();
    await page.locator('#ev-coming .ev-item', { hasText: 'Sobotni maraton' }).waitFor();
    const mine = events.list().find((e) => e.title === 'Sobotni maraton');
    assert.deepEqual([mine.minutes, mine.hammers, mine.ping, mine.source], [60, 90, true, 'owner']);
    assert.equal(await page.locator('#ev-title').inputValue(), '', 'the form is empty again');
    await page.locator('#ev-coming .ev-item', { hasText: 'Sobotni maraton' }).getByRole('button', { name: /Edytuj/ }).click();
    assert.equal(await page.locator('#ev-minutes').inputValue(), '60');
    await page.locator('#ev-title').fill('Niedzielny maraton');
    await page.locator('#ev-save').click();
    await page.locator('#ev-coming .ev-item', { hasText: 'Niedzielny maraton' }).waitFor({ timeout: 5000 }).catch(async (err) => assert.fail(`${await page.locator('#ev-error').innerText()} | ${await page.locator('#toast').innerText()} | ${err.message}`));
    assert.equal(events.byId(mine.id).hammers, 90);
    await page.locator('#ev-coming .ev-item', { hasText: 'Niedzielny maraton' }).getByRole('button', { name: 'Usuń' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Usuń' }).click();
    await page.waitForFunction(() => !/Niedzielny/.test(document.getElementById('ev-coming').textContent));

    // „Zakończ teraz”: it is in the history, who has done it keeps the reward
    await page.locator('#ev-now').getByRole('button', { name: 'Zakończ teraz' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Zakończ' }).click();
    await page.locator('#ev-now .empty').waitFor();
    assert.match(await page.locator('#ev-history').innerText(), /zakończone przed czasem/);
    [scroll, client] = await wide();
    assert.ok(scroll <= client);
    assert.deepEqual(problems, []);
    await context.close();

    // an admin of the team sees all of it and changes nothing
    seed();
    const helper = await open(HELPER);
    assert.equal(await helper.page.locator('#ev-readonly').isVisible(), true);
    assert.equal(await helper.page.locator('#ev-settings-save').isDisabled(), true);
    assert.equal(await helper.page.locator('#ev-save').isDisabled(), true);
    assert.equal(await helper.page.locator('#tab-wydarzenia .item button').count(), 0);
    await openTab(helper.page, 'ogloszenia');
    await openTab(helper.page, 'wydarzenia');
    assert.equal(await helper.page.locator('#ev-save').isDisabled(), true);
    assert.deepEqual(helper.problems, []);
    await helper.context.close();
  }
  assert.ok(logs.some((l) => /^📅 Nowe wydarzenie: \*\*Sobotni maraton\*\*/.test(l)));
});
