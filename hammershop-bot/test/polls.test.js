'use strict';

// „Głosowanie” (the owner, 23 December: „gracze wybierają, co dodasz następne”): src/web/polls.js, /glosowanie and
// /admin → „Głosowanie” – the rules, the routes, and both pages in a real browser at 1366 and 390 px.
// VOTE_SHOTS=<dir> also saves screenshots.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const store = require('../src/web/store');
const webAuth = require('../src/web/discord');
const polls = require('../src/web/polls');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const PLAYER = { id: '700000000000000001', username: 'gracz', global_name: 'Gracz', avatar: null };
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-23T12:00:00Z');
const draft = (over = {}) => ({
  title: 'Co dodać do Hammer Clienta?', text: 'Dwa pomysły z największą liczbą głosów zrobimy najpierw.', picks: 2, end: null,
  options: [
    { icon: '📸', title: 'Auto-album', text: 'Gra sama robi zdjęcie w ważnym momencie.', area: 'client' },
    { icon: '🪽', title: 'Kreator skrzydeł i aureoli', text: 'Zaprojektuj własne skrzydła, tak jak pelerynę.', area: 'launcher' },
    { icon: '🌌', title: 'Więcej nieb', text: 'Kolejne nieba do zakładki „Świat”.', area: 'client' },
    { icon: '💃', title: 'Więcej emotek', text: 'Nowe tańce i emotki w duecie.', area: 'client' },
  ],
  ...over,
});
const wipe = () => { store.communityPart('polls', () => []).length = 0; };
const throws = (fn, status, re) => assert.throws(fn, (e) => e.status === status && re.test(e.message));

test.before(() => store.load());

test('a voting: one at a time, sensible ideas, an end in the future', () => {
  wipe();
  throws(() => polls.create(draft({ title: ' ' }), '1', NOW), 400, /tytuł/);
  throws(() => polls.create(draft({ options: [{ title: 'Jeden' }, { title: ' ' }] }), '1', NOW), 400, /przynajmniej 2/);
  throws(() => polls.create(draft({ options: [{ title: 'Nieba' }, { title: 'nieba' }, { title: 'Emotki' }] }), '1', NOW), 400, /dwa razy/);
  throws(() => polls.create(draft({ options: Array.from({ length: 11 }, (_, i) => ({ title: `P${i}` })) }), '1', NOW), 400, /najwyżej 10/);
  throws(() => polls.create(draft({ picks: 4 }), '1', NOW), 400, /mniej pomysłów/);
  throws(() => polls.create(draft({ end: NOW + 60_000 }), '1', NOW), 400, /godzinę/);
  throws(() => polls.create(draft({ end: NOW + 200 * 24 * HOUR }), '1', NOW), 400, /120 dni/);
  const p = polls.create(draft({ end: NOW + 24 * HOUR }), '1', NOW);
  assert.equal(p.options.length, 4);
  throws(() => polls.create(draft(), '1', NOW), 409, /już trwa/);
  assert.equal(polls.running(NOW).id, p.id);
  assert.equal(polls.running(NOW + 25 * HOUR), null, 'its end ends it');
  assert.ok(polls.create(draft(), '1', NOW + 25 * HOUR), 'then the next one may start');
});

test('votes: up to `picks`, can be changed and taken back, results only after voting, nobody sees who', () => {
  wipe();
  const p = polls.create(draft({ end: NOW + 24 * HOUR }), '1', NOW);
  const [a, b, c] = p.options.map((o) => o.id);
  throws(() => polls.vote(PLAYER, p.id, [a, b, c], NOW), 400, /najwyżej 2/);
  throws(() => polls.vote(PLAYER, p.id, ['o_x'], NOW), 400, /się zmieniła/);
  throws(() => polls.vote(PLAYER, 'v_x', [a], NOW), 404, /już nie ma/);
  polls.vote({ id: '2' }, p.id, [b], NOW);
  polls.vote({ id: '3' }, p.id, [b, c], NOW);
  let seen = polls.publicJson(PLAYER, NOW).poll;
  assert.equal(seen.results, false);
  assert.equal(seen.people, 2);
  assert.ok(seen.options.every((o) => !('votes' in o)), 'no numbers before one votes');
  assert.deepEqual(seen.options.map((o) => o.id), p.options.map((o) => o.id));
  polls.vote(PLAYER, p.id, [a, a, b], NOW);
  seen = polls.publicJson(PLAYER, NOW).poll;
  assert.deepEqual([seen.results, seen.people, seen.mine], [true, 3, [a, b]]);
  assert.deepEqual(seen.options.map((o) => [o.id, o.votes, o.percent]).slice(0, 2), [[b, 3, 100], [a, 1, 33]]);
  assert.ok(!seen.options[0].first, 'nobody has won before the end');
  assert.ok(!JSON.stringify(polls.publicJson(null, NOW)).includes(PLAYER.id) && !JSON.stringify(polls.adminJson(NOW)).includes(PLAYER.id));
  polls.vote(PLAYER, p.id, [], NOW);
  assert.equal(polls.publicJson(PLAYER, NOW).poll.people, 2);
  // the end: results for everybody, no more votes
  throws(() => polls.vote(PLAYER, p.id, [a], NOW + 24 * HOUR), 409, /skończyło/);
  const after = polls.publicJson(null, NOW + 24 * HOUR);
  assert.equal(after.poll, null);
  assert.deepEqual(after.past[0].options.filter((o) => o.first).map((o) => o.id), [b]);
});

test('the owner changes a running voting: an idea taken off takes its votes along, states stay', () => {
  wipe();
  const p = polls.create(draft(), '1', NOW);
  const [a, b, c, d] = p.options;
  polls.vote({ id: '2' }, p.id, [a.id], NOW);
  polls.vote({ id: '3' }, p.id, [a.id, b.id], NOW);
  polls.setState(p.id, b.id, 'doing');
  throws(() => polls.setState(p.id, b.id, 'kiedyś'), 400, /stan/);
  polls.update(p.id, draft({ picks: 1, options: [{ ...b, title: 'Kreator skrzydeł' }, c, d, { title: 'Nowy' }] }), NOW);
  const now = polls.get(p.id);
  assert.deepEqual(now.options.map((o) => [o.title, o.state]), [['Kreator skrzydeł', 'doing'], ['Więcej nieb', null], ['Więcej emotek', null], ['Nowy', null]]);
  assert.deepEqual(Object.fromEntries(Object.entries(now.votes).map(([k, v]) => [k, v.picks])), { 3: [b.id] });
  polls.close(p.id, NOW + HOUR);
  throws(() => polls.update(p.id, draft(), NOW + 2 * HOUR), 409, /skończyło/);
  polls.setState(p.id, b.id, 'done');
  assert.equal(polls.publicJson(null, NOW + 2 * HOUR).past[0].options[0].stateName, 'Już jest');
  polls.remove(p.id);
  assert.equal(polls.all().length, 0);
});

// ── The routes and the pages ──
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

test('the voting from the panel to the page, in a browser', { skip: pw ? false : 'Playwright is not installed' }, async (t) => {
  wipe();
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: '1' });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  const site = createWebServer({ catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: website.panelLog });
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
  // the routes without a sign-in
  const anon = await realFetch(`${base}/api/vote`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: '{}' });
  assert.equal(anon.status, 401);
  assert.equal((await realFetch(`${base}/api/admin/votes`)).status, 401);
  assert.equal((await realFetch(`${base}/glosowanie`)).status, 200);

  const shots = process.env.VOTE_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    const open = async (ip) => {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 2 }) });
      await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.82.${ip}.${w % 250}` });
      const page = await context.newPage();
      page.problems = [];
      page.on('pageerror', (e) => page.problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && page.problems.push(`console: ${m.text()}`));
      page.fits = async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what} at ${w}px is not wider than the screen`);
      page.shot = (name) => shots && page.screenshot({ path: path.join(shots, `${name}-${w}.png`), fullPage: true });
      return page;
    };
    const admin = await open(1);
    fakes.state.user = OWNER;
    await admin.goto(`${base}/api/shop/auth/start?next=admin`);
    await admin.goto(`${base}/admin#glosowanie`);
    await admin.locator('#votes-list .empty, #votes-list .votes-item').first().waitFor();
    if (w > 1000) assert.equal(await admin.evaluate(() => new Set([...document.querySelectorAll('.tabs button')].map((b) => b.offsetTop)).size), 1, 'all the tabs on one line');
    if (w === 1366) {
      // a voting made with two ready ideas and two of one's own
      const visitor = await open(2);
      await visitor.goto(`${base}/glosowanie`);
      await visitor.locator('#vote-none').waitFor();
      await visitor.shot('empty');
      await visitor.context().close();
      await admin.locator('#votes-title').fill('Co dodać do Hammer Clienta?');
      await admin.locator('#votes-text').fill('Dwa pomysły z największą liczbą głosów zrobimy najpierw.');
      await admin.locator('#votes-picks').selectOption('2');
      await admin.locator('#votes-ready button', { hasText: 'Auto-album' }).click();
      await admin.locator('#votes-ready button', { hasText: 'Kreator skrzydeł' }).click();
      await admin.locator('#votes-rows .votes-row').nth(2).locator('[data-f="title"]').fill('Więcej emotek');
      await admin.locator('#votes-rows .votes-row').nth(2).locator('[data-f="icon"]').fill('💃');
      assert.equal(await admin.locator('#votes-count').textContent(), '3 z 10');
      await admin.shot('admin-form');
      await admin.locator('#votes-save').click();
      await admin.locator('.votes-item').waitFor();
      assert.equal(polls.running().options.length, 3, 'the empty row is left out');
      // the end picked from the calendar's field through „Edytuj”
      await admin.locator('.votes-item button', { hasText: 'Edytuj' }).click();
      assert.equal(await admin.locator('#votes-rows .votes-row').count(), 3);
      await admin.locator('#votes-end').evaluate((n) => { window.HSDates.of(n).set(Date.now() + 5 * 86400000); });
      await admin.locator('#votes-save').click();
      await admin.locator('#votes-form-title', { hasText: 'Nowe głosowanie' }).waitFor();
      assert.ok(polls.running().end > Date.now() + 4 * 86_400_000);
      for (let i = 0; i < 11; i++) polls.vote({ id: `90000000000000000${i}` }, polls.running().id, [polls.running().options[i % 3 === 0 ? 1 : 0].id], Date.now());
    }
    // the player: picks before the sign-in are kept through it
    const page = await open(3);
    await page.goto(`${base}/glosowanie`);
    await page.locator('.vote-option').first().waitFor();
    assert.equal(await page.locator('.vote-score').count(), 0, 'no results before voting');
    await page.locator('.vote-option', { hasText: 'Kreator skrzydeł' }).click();
    assert.equal(await page.locator('#vote-hint').textContent(), 'Wybrane: 1 z 2.');
    await page.shot('page-pick');
    fakes.state.user = { ...PLAYER, id: `70000000000000000${w % 7}` };
    await page.locator('#vote-send', { hasText: 'Zaloguj się' }).click();
    await page.waitForURL(/\/glosowanie/);
    await page.locator('.vote-option[aria-pressed="true"]', { hasText: 'Kreator skrzydeł' }).waitFor();
    await page.locator('.vote-option', { hasText: 'Więcej emotek' }).click();
    await page.locator('.vote-option', { hasText: 'Auto-album' }).click();
    assert.match(await page.locator('#toast').textContent(), /najwyżej 2/);
    await page.locator('#vote-send', { hasText: 'Oddaj głos' }).click();
    await page.locator('.vote-score').first().waitFor();
    assert.equal(await page.locator('.vote-option.mine').count(), 2);
    await page.shot('page-results');
    await page.fits('the results');
    await page.locator('#vote-change').click();
    await page.locator('.vote-option', { hasText: 'Więcej emotek' }).click();
    await page.locator('#vote-send', { hasText: 'Zapisz zmianę' }).click();
    await page.locator('.vote-score').first().waitFor();
    assert.equal(await page.locator('.vote-option.mine').count(), 1);
    assert.deepEqual(page.problems, []);
    // the panel sees the numbers; the last width ends the voting and marks the idea
    await admin.reload();
    await admin.locator('.votes-item').waitFor();
    await admin.shot('admin-running');
    await admin.fits('the panel');
    if (w === 390) {
      await admin.locator('.votes-item button', { hasText: 'Zakończ teraz' }).click();
      await admin.locator('dialog[open] button, .modal button', { hasText: 'Zakończ' }).last().click();
      await admin.locator('.votes-item .pill', { hasText: 'Zakończone' }).waitFor();
      await admin.locator('.votes-result', { hasText: 'Auto-album' }).getByRole('button', { name: 'Robimy' }).click();
      await admin.locator('.votes-result', { hasText: 'Auto-album' }).locator('button[aria-pressed="true"]').waitFor();
      await page.goto(`${base}/glosowanie`);
      await page.locator('.vote-past-item .vote-option.first', { hasText: 'Auto-album' }).waitFor();
      assert.match(await page.locator('.vote-past-item').textContent(), /Robimy/);
      await page.shot('page-past');
      await page.fits('the past votings');
    }
    assert.deepEqual(admin.problems, []);
    await page.context().close();
    await admin.context().close();
  }
});
