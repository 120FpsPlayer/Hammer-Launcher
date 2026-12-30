'use strict';

// /admin → „Sezony” in a real browser at 1366 and 390 px (the owner, 27 December): the season that runs with how many reached
// each level, a coming one changed level by level, a new month, the archive with „Dodaj do Sklepu” – and the prices of
// „Przekuwanie” in „Sklep”. No console errors, nothing wider than the screen. SEASON_SHOTS=<dir> also saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const shop = require('../src/web/shop');
const seasons = require('../src/web/seasons');
const xp = require('../src/web/seasonxp');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const HELPER = { id: '200000000000000041', username: 'pomocnik', global_name: 'Pomocnik', avatar: null };
const at = (text) => Date.parse(text);
const NOW = at('2027-02-12T15:00:00+01:00');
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
const mc = (i) => i.toString(16).padStart(32, '0');

/** January played by 40 and over, February running with 25 players up to level 11. */
function seed() {
  const d = webStore.shop(true);
  for (const k of ['seasons', 'seasonShelf', 'reforge', 'limited']) delete d[k];
  d.wallets = {};
  const fill = (n, count, levelOf, when) => {
    seasons.current(when);
    const people = (webStore.shop(true).seasons.players[n] ??= {});
    for (let i = 1; i <= count; i += 1) people[mc(i)] = { nick: `Gracz${i}`, x: levelOf(i) * 1000, s: 0, d: null, t: 0, b: [], y: 0, r: 0, m: 0, z: [], at: when, p: i % 3 === 0, f: [], g: [] };
  };
  fill(1, 40, (i) => (i % 5 === 0 ? 30 : i % 30), at('2027-01-20T12:00:00+01:00'));
  fill(2, 25, (i) => i % 12, NOW);
  seasons.tick({ now: NOW });
  for (let i = 1; i <= 25; i += 2) seasons.claim({ mc: mc(i), name: `Gracz${i}` }, { all: true }, { plus: i % 3 === 0, now: NOW });
}

test('/admin → „Sezony” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  guild.addMember(HELPER.id);
  db.guild(guild.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const logs = [];
  const site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: async (id) => (id === OWNER.id ? 'owner' : 'admin'), log: async (x) => logs.push(x), plus: website.panelPlus, creators: website.panelCreators });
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
  const shots = process.env.SEASON_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    seed();
    logs.length = 0;
    const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 1.5 }) });
    await context.clock.setFixedTime(NOW);
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.93.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    const narrow = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: ${what} – no sideways scrolling`);
    const shot = async (name, target) => (shots ? page.locator(target).screenshot({ path: path.join(shots, `${name}-${w}.png`) }) : null);
    const toast = (text) => page.locator('#toast', { hasText: text }).waitFor();
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#sezony`);

    // what runs now: the head, the numbers, 30 levels with both paths
    const now = page.locator('#sezony-now');
    await now.locator('.sz-level').nth(29).waitFor();
    assert.match(await now.textContent(), /Teraz trwa.*zostało 16 dni.*SEZON2.*Lodowe Serce.*Trwa.*luty 2027 · Mróz skuł cały świat.*25graczy w tym sezonie.*1000 XP.*na poziom; przy 90 min dziennie cały sezon w 12 dni/s);
    assert.equal(await now.locator('.sz-slot').count(), 60);
    assert.match(await now.locator('.sz-level[data-level="11"]').textContent(), /11.*Serce w lodzie.*👥 2/s);
    assert.match(await now.locator('.sz-level[data-level="1"]').textContent(), /Biały wilk.*odebrało 13.*odebrało 4.*👥 23/s);
    await narrow('the running season');
    await shot('sezony-teraz', '#sezony-now');
    if (w > 1000) assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.tabs button')].map((b) => b.offsetTop)).size), 1, 'all the tabs on one line at 1366 px');

    // its own form: the levels somebody has reached are locked, the ones above change
    await now.getByRole('button', { name: 'Edytuj' }).click();
    const form = page.locator('#sezony-form');
    const spot = (level, pathOf, at = 0) => form.locator(`.sz-level[data-level="${level}"] [data-path="${pathOf}"][data-at="${at}"]`);
    assert.deepEqual([await spot(11, 'plus').isDisabled(), await spot(12, 'plus').isDisabled()], [true, false]);
    assert.match(await page.locator('#sezony-form-note').textContent(), /Ten sezon już trwa/);
    await spot(13, 'plus').click();
    const pick = page.locator('#sezony-pick');
    assert.equal(await page.locator('#sezony-pick-title').textContent(), 'Poziom 13 – złota ścieżka');
    assert.equal(await pick.getByRole('button', { name: 'Bez nagrody' }).count(), 0, 'the golden path always has something');
    await page.locator('#sezony-pick-amount').fill('75');
    await pick.getByRole('button', { name: 'Wstaw' }).click();
    assert.match(await spot(13, 'plus').textContent(), /75 🔨/);
    await page.locator('#sezony-save').click();
    await toast('Zapisane: Sezon 2 „Lodowe Serce”.');
    assert.equal(seasons.season(2).levels[12][1][0].amount, 75);
    assert.match(logs.at(-1), /🏅 Zmieniony \*\*Sezon 2 „Lodowe Serce”\*\* \(luty 2027\)/);

    // „Zmień daty” on the running one: only its end moves – with the calendar, which opens above the window
    const dates = page.locator('#sezony-dates');
    assert.match(await now.locator('.sz-when').textContent(), /Trwa od1 lutego 2027 00:00.*Do1 marca 2027 00:00.*28 dni/s);
    await now.getByRole('button', { name: 'Zmień daty' }).click();
    assert.deepEqual([await page.locator('#sezony-from').isDisabled(), await page.locator('#sezony-until').inputValue(), await page.locator('#sezony-dates-auto').isVisible()], [true, '2027-03-01T00:00', false]);
    await dates.locator('.dt-open').last().click();
    const calendar = dates.locator('.dt-pop:not([hidden])');
    await calendar.getByRole('gridcell', { name: 'sobota, 6 marca 2027' }).click();
    if (shots) await page.screenshot({ path: path.join(shots, `sezony-kalendarz-${w}.png`) });
    await calendar.getByRole('button', { name: 'Gotowe' }).click();
    assert.match(await page.locator('#sezony-dates-said').textContent(), /Battle pass będzie czynny 33 dni\. Sezon 3 „Królestwo Głębin” ruszy od razu po nim\./);
    await shot('sezony-daty', '#sezony-dates');
    await page.locator('#sezony-dates-yes').click();
    await toast('Zapisane: Sezon 2 od 1 lutego 2027');
    assert.deepEqual([seasons.untilOf(2), seasons.fromOf(3)], [at('2027-03-06T00:00:00+01:00'), at('2027-03-06T00:00:00+01:00')]);
    assert.match(logs.at(-1), /🏅 Zmieniony \*\*Sezon 2 „Lodowe Serce”\*\* \(1 lutego – 5 marca 2027\) – trwa od 1 lutego 2027, 00:00 do 6 marca 2027, 00:00/);
    assert.match(await page.locator('.sz-card[data-season="3"]').textContent(), /6 marca – 31 marca 2027/);
    // a coming one that would start before it ends: said in the window, nothing changed
    await page.locator('.sz-card[data-season="3"]').getByRole('button', { name: 'Zmień daty' }).click();
    await page.locator('#sezony-from').fill('2027-03-02T12:00');
    await page.locator('#sezony-dates-yes').click();
    await page.locator('#sezony-dates-error', { hasText: 'Sezon 2 „Lodowe Serce” trwa do 6 marca 2027, 00:00' }).waitFor();
    await page.locator('#sezony-dates-no').click();
    await now.getByRole('button', { name: 'Zmień daty' }).click();
    await page.locator('#sezony-dates-auto').click();
    await toast('znów trwa tak, jak wychodzi z kalendarza');
    assert.deepEqual([seasons.untilOf(2), seasons.fromOf(3)], [at('2027-03-01T00:00:00+01:00'), at('2027-03-01T00:00:00+01:00')]);

    // „Zmień młotki”: every młotki reward in one window – on a level somebody has only more
    await now.getByRole('button', { name: 'Zmień młotki' }).click();
    const coin = (key) => page.locator(`#sezony-coins input[data-coin="${key}"]`);
    assert.deepEqual([await page.locator('#sezony-coins-list-free input').count(), await page.locator('#sezony-coins-free').textContent(), await page.locator('#sezony-coins-note').isVisible()], [8, '300 🔨', true]);
    await coin('free3').fill('5');
    await page.locator('#sezony-coins-yes').click();
    assert.match(await page.locator('#sezony-coins-error').textContent(), /Poziom 3 ktoś już wbił – można tam tylko dodać młotków \(jest 20\)/);
    await coin('free3').fill('25');
    await coin('plus29').fill('100');
    assert.equal(await page.locator('#sezony-coins-free').textContent(), '305 🔨');
    assert.equal(await page.evaluate(() => { const d = document.querySelector('#sezony-coins'); return d.scrollWidth <= d.clientWidth; }), true, 'the młotki window fits');
    await shot('sezony-mlotki', '#sezony-coins');
    await page.locator('#sezony-coins-yes').click();
    await toast('Kto już je odebrał, dostał dopłatę');
    assert.deepEqual([seasons.season(2).levels[2][0][0].amount, seasons.season(2).levels[28][1][0].amount], [25, 100]);
    assert.match(logs.at(-1), /– nagrody · dopłata dla graczy: \d+ 🔨/);
    await narrow('dates and młotki');

    // the coming ones: March is ready; one of its things goes out, an ordinary one comes in
    const march = page.locator('.sz-card[data-season="3"]');
    assert.match(await march.textContent(), /Królestwo Głębin.*gotowy.*marzec 2027/s);
    await shot('sezony-nadchodzace', '#sezony-coming');
    await march.getByRole('button', { name: 'Zobacz i zmień' }).click();
    await spot(30, 'plus').click();
    await pick.locator('[data-kind="thing"]').click();
    await page.locator('#sezony-pick-search').fill('korona');
    await pick.locator('.gw-thing[data-key="hat/crown"]').waitFor();
    assert.equal(await page.evaluate(() => { const d = document.querySelector('#sezony-pick'); return d.scrollWidth <= d.clientWidth; }), true, 'the picker fits');
    await shot('sezony-wybor', '#sezony-pick');
    await pick.locator('.gw-thing[data-key="hat/crown"]').click();
    assert.match(await spot(30, 'plus').textContent(), /Korona/);
    // the wings are free now: they are among the season's things, and can stand elsewhere
    await spot(2, 'plus').click();
    await pick.locator('[data-kind="season"]').click();
    assert.equal(await pick.locator('.gw-thing:not(:disabled)').count(), 1);
    await pick.locator('.gw-thing[data-key="wings/s3manta"]').click();
    await page.locator('#sezony-name').fill('Królestwo Głębin II');
    assert.match(await page.locator('#sezony-preview').textContent(), /SEZON 3.*Królestwo Głębin II/s);
    assert.match(await page.locator('#sezony-math').textContent(), /^Cały sezon to 18 godzin gry\. Przy 90 min dziennie da się go skończyć w 12 dni \(z Hammer\+ w 11 dni\)\. Razem 30\s?000 XP; kto gra 30 min dziennie, potrzebuje 27 dni\.$/);
    await narrow('the form');
    await shot('sezony-edycja', '#sezony-form');
    await page.locator('#sezony-save').click();
    await toast('Królestwo Głębin II');
    assert.deepEqual([seasons.season(3).name, seasons.season(3).levels[29][1][0].key, seasons.season(3).levels[1][1][0].key], ['Królestwo Głębin II', 'hat/crown', 'wings/s3manta']);
    await march.getByRole('button', { name: 'Cofnij zmiany' }).click();
    assert.match(await page.locator('#confirm-text').textContent(), /będzie znów taki, jak był przygotowany/);
    await page.locator('#confirm-yes').click();
    await toast('Zmiany cofnięte.');
    assert.equal(seasons.season(3).name, 'Królestwo Głębin');

    // a new month: the first one nobody made, from młotki; an error is said in the form
    await page.locator('#sezony-new').click();
    assert.equal(await page.locator('#sezony-month').inputValue(), '2027-04');
    await page.locator('#sezony-save').click();
    assert.match(await page.locator('#sezony-error').textContent(), /Nazwij sezon/);
    await page.locator('#sezony-name').fill('Kwitnąca Wiosna');
    await page.locator('#sezony-line').fill('Zakwitły wiśnie.');
    await page.locator('#sezony-xp [data-xp="level"]').fill('3');
    await page.locator('#sezony-save').click();
    await page.locator('#sezony-error', { hasText: 'XP na poziom: liczba od 100 do 20000.' }).waitFor();
    assert.deepEqual([seasons.season(4).name, seasons.season(4).xp.level], ['Sezon 4', 1000], 'not before it is right');
    await page.locator('#sezony-xp-standard').click();
    assert.equal(await page.locator('#sezony-xp [data-xp="level"]').inputValue(), '1000');
    await page.locator('#sezony-xp [data-xp="each"]').fill('700');
    // (the page counts like the website)
    const rules = { ...xp.rulesOf(null), each: 700 };
    assert.ok((await page.locator('#sezony-math').textContent()).includes(`da się go skończyć w ${xp.daysAt(rules, 90)} dni (z Hammer+ w ${xp.daysAt(rules, 90, { plus: true })} dni)`));
    await spot(1, 'free').click();
    await pick.locator('[data-kind="none"]').click();
    await spot(5, 'free').click();
    await pick.locator('[data-kind="thing"]').click();
    await page.locator('#sezony-pick-search').fill('kaczuszka');
    await pick.locator('.gw-thing[data-key="pet/duck"]').click();
    // the second and the third reward of the same place – the button says which, after the third there is none
    const add = form.locator('[data-add="free5"]');
    assert.equal(await add.textContent(), '+ druga');
    await add.click();
    assert.equal(await page.locator('#sezony-pick-title').textContent(), 'Poziom 5 – za darmo, druga nagroda');
    await page.locator('#sezony-pick-amount').fill('35');
    await pick.getByRole('button', { name: 'Wstaw' }).click();
    assert.equal(await add.textContent(), '+ trzecia');
    await add.click();
    await page.locator('#sezony-pick-amount').fill('5');
    await pick.getByRole('button', { name: 'Wstaw' }).click();
    assert.equal(await add.count(), 0);
    assert.match(await spot(5, 'free', 1).textContent(), /35 🔨/);
    // golden: a second one in, and out again
    await form.locator('[data-add="plus5"]').click();
    await pick.getByRole('button', { name: 'Wstaw' }).click();
    await spot(5, 'plus', 1).click();
    await pick.locator('[data-kind="none"]').click();
    assert.equal(await spot(5, 'plus', 1).count(), 0);
    await narrow('three rewards in a place');
    await shot('sezony-trzy', '#sezony-levels');
    await page.locator('#sezony-save').click();
    await toast('Zapisane: Sezon 4 „Kwitnąca Wiosna”.');
    assert.deepEqual([seasons.isReady(4), seasons.season(4).xp.each, seasons.season(4).levels[4][0]], [true, 700, [{ type: 'thing', key: 'pet/duck' }, { type: 'hammers', amount: 35 }, { type: 'hammers', amount: 5 }]]);
    assert.match(await page.locator('.sz-card[data-season="4"]').textContent(), /Kwitnąca Wiosna.*Twój.*kwiecień 2027/s);

    // the archive: January with all of it, one thing into the Sklep and out again
    const january = page.locator('#sezony-archive .sz-card[data-season="1"]');
    assert.match(await january.textContent(), /Kuźnia Feniksa.*Skończony.*styczeń 2027.*grało 40 graczy/s);
    await january.getByRole('button', { name: 'Pokaż 30 poziomów' }).click();
    const last = january.locator('.sz-level[data-level="30"]');
    assert.match(await last.textContent(), /Mistrz kuźni.*ma 8.*Skrzydła Feniksa.*ma 2.*Dodaj do Sklepu/s);
    await narrow('the archive');
    await shot('sezony-archiwum', '#sezony-archive');
    await last.getByRole('button', { name: 'Dodaj do Sklepu' }).last().click();
    const shelf = page.locator('#sezony-shelf');
    assert.match(await shelf.textContent(), /Skrzydła Feniksa.*OG · Sezon 1 „Kuźnia Feniksa”/s);
    assert.equal(await page.locator('#sezony-shelf-price').getAttribute('placeholder'), 'zwykle 700');
    await page.locator('#sezony-shelf-yes').click();
    assert.match(await page.locator('#sezony-shelf-error').textContent(), /Wpisz cenę/);
    await page.locator('#sezony-shelf-price').fill('1200');
    await page.locator('#sezony-shelf-until').fill('2027-02-20T18:00');
    await shot('sezony-do-sklepu', '#sezony-shelf');
    await page.locator('#sezony-shelf-yes').click();
    await toast('„Skrzydła Feniksa” jest w Sklepie za 1200 🔨');
    assert.deepEqual([shop.shelfOf('wings/s1phoenix').price, shop.shelfOf('wings/s1phoenix').until], [1200, at('2027-02-20T18:00:00+01:00')]);
    assert.match(logs.at(-1), /🏅 Rzecz z sezonu w Sklepie: \*\*Skrzydła Feniksa\*\* \(OG – Sezon 1\) za 1200 🔨 · do 20 lutego 2027, 18:00/);
    await last.getByRole('button', { name: 'Zdejmij ze Sklepu' }).click();
    await page.locator('#confirm-yes').click();
    await toast('Zdjęta ze Sklepu: Skrzydła Feniksa.');
    assert.equal(shop.shelfOf('wings/s1phoenix'), null);
    if (shots) await page.screenshot({ path: path.join(shots, `sezony-cala-${w}.png`), fullPage: true });

    // „Sklep” → „Przekuwanie”: the prices and the switch; a title's switch „W Hammer+” stands off for good
    await page.locator('.tabs button[data-tab="sklep"]').click();
    await page.locator('#shop-things .shop-thing').first().waitFor();
    assert.equal(await page.locator('#reforge-color').getAttribute('placeholder'), '100');
    await page.locator('#reforge-color').fill('80');
    await shot('sklep-przekuwanie', '#shop-reforge-form');
    await page.locator('#shop-reforge-form button[type="submit"]').click();
    await toast('Ceny przekuwania zapisane');
    assert.deepEqual(shop.settingsJson().reforge, { on: true, color: 80, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 });
    assert.match(logs.at(-1), /przekuwanie: kolor 80 🔨, blask 100 🔨/);
    await page.waitForFunction(() => document.querySelector('#reforge-color').value === '80' && !document.querySelector('#shop-things input[data-plus]').disabled);
    assert.deepEqual(await page.evaluate(() => ['title/title_legend', 'cape/galaxy'].map((k) => { const n = document.querySelector(`#shop-things input[data-plus="${k}"]`); return [n.checked, n.disabled]; })), [[false, true], [true, false]]);
    assert.match(await page.locator('#shop-plus-sum').textContent(), new RegExp(`Z Hammer\\+ gracz nosi: ${shop.settingsJson().things.filter((t) => t.plus).length} z ${shop.FOR_SALE.length} rzeczy katalogu – wszystko oprócz tytułów i limitowanych\\. Na zawsze kupuje o 50% taniej`));
    await page.locator('#shop-prices-form button[type="submit"]').click(); // every switch and price at once: nothing changes
    await toast('Ceny zapisane');
    assert.deepEqual(webStore.shop().plusSet, {});
    await narrow('Sklep');
    assert.deepEqual(problems, [], `${w}: the panel`);
    await context.close();
  }

  // An administrator sees it all and changes nothing.
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': '10.93.1.1' });
  const page = await context.newPage();
  fakes.state.user = HELPER;
  await page.goto(`${base}/api/shop/auth/start?next=admin`);
  await page.goto(`${base}/admin#sezony`);
  await page.locator('#sezony-now .sz-level').first().waitFor();
  assert.deepEqual([await page.getByRole('button', { name: /Edytuj|Zobacz i zmień|Cofnij zmiany|Zmień daty|Zmień młotki/ }).count(), await page.locator('#sezony-new').isVisible()], [0, false]);
  const answer = await page.evaluate(() => fetch('/api/admin/seasons/3', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Mój' }) }).then((r) => r.status));
  assert.equal(answer, 403);
  await context.close();
});
