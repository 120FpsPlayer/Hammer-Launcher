'use strict';

// /admin → „Przedmioty” in a real browser at 1366 and 390 px (the owner, 26 December): „Daj graczom” with the picker, whom and
// until when, what will happen said before anything does, the list with „Cofnij”, the date of OG, one thing’s editor (price,
// date, who has it), one player – no console errors, nothing wider than the screen. THINGS_SHOTS=<dir> also saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { openTab } = require('./helpers/panelNav');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const drops = require('../src/web/drops');
const titles = require('../src/web/titles');
const sessions = require('../src/web/launcherSession');
const hammerplus = require('../src/features/hammerplus');
const { env } = require('../src/env');
env.plusPrivateKey = require('node:crypto').generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'); // (a key of this test only)
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const DAY = 86_400_000;
const MC = { Kamyk: '8667ba71b85a4004af54457a9734eed7', Zuzia: '6ab4317889fd490597f60f67d9d76fd9', Bartek: '069a79f444e94726a5befca90e38aaf5', Nowy: '853c80ef3c3749fdaa49938b674adae6' };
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

/** Three players; one thing was given to everybody last week, an item on a code exists. */
async function seed(now = Date.now()) {
  const d = webStore.shop(true);
  for (const k of ['drops', 'titleRules', 'limited', 'welcome']) delete d[k];
  d.wallets = {};
  webStore.codes(true).items = [];
  const players = webStore.communityPart('players', () => ({}));
  for (const k of Object.keys(players)) delete players[k];
  sessions.remember(MC.Kamyk, 'Kamyk', now - 40 * DAY);
  sessions.remember(MC.Kamyk, 'Kamyk', now - 3_600_000);
  sessions.remember(MC.Zuzia, 'Zuzia', now - 2 * DAY);
  sessions.remember(MC.Bartek, 'Bartek', now - 25 * DAY);
  titles.forget();
  codes.addItem({ type: 'cosmetic', slot: 'cape', ref: 'galaxy', name: 'Peleryna premierowa', code: 'PREMIERA', og: true, maxPeople: 50, price: 400 }, OWNER.id);
  const offers = require('../src/web/offers');
  if (!offers.list().length) offers.add({ name: 'Pakiet startowy', price: 1500, billing: 'once', plus: 'days', plusDays: 45, hammers: 500, things: ['pet/duck'], active: false }, OWNER.id);
  await drops.create({ parts: [{ type: 'thing', key: 'pet/duck' }, { type: 'hammers', amount: 100 }], who: { type: 'all' }, name: 'Na dobry początek', until: now + 5 * DAY }, { by: OWNER.id, now: now - 7 * DAY });
}

test('/admin → „Przedmioty” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  db.guild(guild.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: website.panelLog, creators: website.panelCreators, plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals, giveaways: website.panelGiveaways });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  hammerplus.setFetch(async (url) => {
    const nick = decodeURIComponent(String(url).split('/').pop());
    const hit = Object.keys(MC).find((n) => n.toLowerCase() === nick.toLowerCase());
    return hit ? { ok: true, status: 200, json: async () => ({ id: MC[hit], name: hit }) } : { ok: false, status: 404, json: async () => ({}) };
  });
  t.after(() => {
    hammerplus.setFetch(null);
    browser.close();
    site.close();
    fakes.server.close();
  });
  const shots = process.env.THINGS_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    await seed();
    const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 2 }) });
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.92.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    const narrow = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: ${what} – no sideways scrolling`);
    const shot = async (name, target) => (shots ? page.locator(target).screenshot({ path: path.join(shots, `${name}-${w}.png`) }) : null);
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#daj`);
    await page.locator('.things-drop').first().waitFor();
    assert.equal(await page.locator('#things-players').textContent(), 'w launcherze: 3 osoby');
    assert.match(await page.locator('.things-drop').first().textContent(), /Na dobry początek.*Trwa.*100 🔨.*Zwierzak: Kaczuszka.*wszyscy gracze launchera · nowi gracze do .+dostało 3 osoby/s);
    await narrow('the tab');

    // „Prezent na start”: a tab of its own – a switch, days of Hammer+, młotki, a thing, or a set taken from an offer
    await openTab(page, 'nastart');
    assert.equal(await page.locator('#nowi-state').textContent(), 'Wyłączony');
    assert.equal(await page.locator('#things-give').isVisible(), false, 'nothing of „Daj graczom” beside it');
    await page.locator('#nowi-on').check();
    await page.locator('#nowi-save').click();
    assert.match(await page.locator('#nowi-error').textContent(), /Wybierz, co dostaje nowy gracz/);
    await page.locator('#nowi-offer').selectOption({ label: 'Pakiet startowy' });
    assert.deepEqual([await page.locator('#nowi-plus').inputValue(), await page.locator('#nowi-hammers').inputValue(), await page.locator('#nowi-parts .things-chip').count()], ['45', '500', 3]);
    await page.locator('#nowi-plus').selectOption('3');
    await page.locator('#nowi-pick-open').click();
    await page.locator('#nowi-pick-search').fill('korona');
    await page.locator('#nowi-pick-list .gw-thing[data-key="hat/crown"]').click();
    await page.locator('#nowi-text').fill('Miło, że jesteś! Baw się dobrze.');
    assert.equal(await page.locator('#nowi-dirty').isVisible(), true);
    await narrow('„Prezent na start”');
    await shot('nastart', '#nowi-form');
    await page.locator('#nowi-save').click();
    await page.locator('#nowi-state', { hasText: 'Działa' }).waitFor();
    assert.equal(await page.locator('#nowi-dirty').isVisible(), false);
    assert.equal(await page.locator('#nowi-count').textContent(), 'Czeka na pierwszego nowego gracza.');
    assert.deepEqual(webStore.shop().welcome.parts.map((x) => x.key ?? x.days ?? x.amount), [3, 500, 'pet/duck', 'hat/crown']);
    // off again: the set waits
    await page.locator('#nowi-on').uncheck();
    await page.locator('#nowi-save').click();
    await page.locator('#nowi-state', { hasText: 'Wyłączony' }).waitFor();
    assert.equal(await page.locator('#nowi-parts .things-chip').count(), 4);
    webStore.shop(true).drops.splice(0, 1); // (the list below starts with what was given before)
    await page.reload();
    await openTab(page, 'daj');
    await page.locator('.things-drop').first().waitFor();

    // „Daj graczom”: nothing picked is said; the OG title and młotki for everybody, new players until a day
    await page.locator('#things-send').click();
    assert.match(await page.locator('#things-error').textContent(), /Wybierz, co chcesz dać/);
    await page.locator('#things-pick-open').click();
    await page.locator('#things-pick-search').fill('korona');
    await page.locator('#things-pick-list .gw-thing[data-key="hat/crown"]').click();
    await page.locator('#things-hammers').fill('250');
    await page.locator('#things-until').click();
    await page.locator('.dt-pop:visible .dt-chip', { hasText: 'Za tydzień' }).click();
    await page.locator('.dt-pop:visible .dt-done').click();
    await page.locator('#things-name').fill('Prezent na święta');
    await page.locator('#things-text').fill('Dzięki, że jesteście z nami!');
    await page.locator('#things-effect li', { hasText: 'nowy gracz' }).waitFor(); // (said a moment after the last change)
    const effect = await page.locator('#things-effect').textContent();
    assert.match(effect, /Od razu dostanie to 3 osoby \(wszyscy gracze launchera\)/);
    assert.match(effect, /Razem to 750 młotków/);
    assert.match(effect, /dostanie to też każdy nowy gracz/);
    // „Wyślij też powiadomienie na ekran”: off until it is ticked, then the note exactly as the player will see it
    const bell = page.locator('#things-notify');
    assert.equal(await bell.locator('.things-notify-on').isChecked(), false);
    assert.equal(await bell.locator('.things-notify-more').isVisible(), false);
    await bell.locator('.things-notify-on').check();
    assert.equal(await bell.locator('.things-note-title').textContent(), 'Masz prezent!');
    assert.match(await bell.locator('.things-note-body').textContent(), /^Czeka na Ciebie: Czapka: .+, \+250 młotków\. Kliknij, żeby zobaczyć\.$/);
    await bell.locator('.things-notify-title').fill('Wesołych świąt!');
    await bell.locator('.things-notify-text').fill('Korona i 250 młotków czekają na Ciebie. Kliknij i odbierz.');
    assert.deepEqual([await bell.locator('.things-note-title').textContent(), await bell.locator('.things-note-body').textContent()], ['Wesołych świąt!', 'Korona i 250 młotków czekają na Ciebie. Kliknij i odbierz.']);
    assert.equal(await bell.locator('.things-why').isVisible(), false, 'nothing published here is older than the launcher that shows it');
    await narrow('the form');
    await shot('przedmioty-daj', '#things-give');
    assert.equal(drops.list().length, 1, 'nothing is given before the button');
    await page.locator('#things-send').click();
    await page.locator('#confirm-yes').waitFor();
    assert.match(await page.locator('#confirm-title').textContent(), /Dać teraz: .*250 młotków/);
    assert.match(await page.locator('#confirm-text').textContent(), /dostanie też powiadomienie na ekran/);
    await page.locator('#confirm-yes').click();
    await page.locator('#toast', { hasText: 'Gotowe! Dostało 3 osoby.' }).waitFor();
    assert.ok(Object.values(MC).slice(0, 3).every((mc) => shop.heldKeys(mc).has('hat/crown') && shop.balanceOf(mc) === 350));
    assert.equal(await page.locator('#things-parts .things-chip').count(), 0, 'the form is empty again');
    assert.equal(await bell.locator('.things-notify-on').isChecked(), false, '…and the box is off again');
    assert.deepEqual(drops.list()[0].notify, { title: 'Wesołych świąt!', text: 'Korona i 250 młotków czekają na Ciebie. Kliknij i odbierz.' });
    assert.match(await page.locator('.things-drop').first().textContent(), /🔔 z powiadomieniem/);
    await page.locator('.things-drop').first().getByRole('button', { name: /Kto dostał/ }).click();
    await page.locator('.things-drop .code-owners', { hasText: 'Zuzia' }).waitFor();
    await shot('przedmioty-rozdane', '#things-drops');
    // „Cofnij”
    await page.locator('.things-drop').first().getByRole('button', { name: 'Cofnij' }).click();
    assert.match(await page.locator('#confirm-text').textContent(), /Z młotków wróci tyle, ile gracz jeszcze ma.+Kto miał rzecz wcześniej, dalej ją ma/);
    await page.locator('#confirm-yes').click();
    await page.locator('.things-drop.undone').waitFor();
    assert.ok(!shop.heldKeys(MC.Zuzia).has('hat/crown') && shop.balanceOf(MC.Zuzia) === 100);

    // a nick nobody has: said, nothing given
    await page.locator('input[name="things-who"][value="nicks"]').check();
    await page.locator('#things-nicks').fill('NieMaTakiego');
    await page.locator('#things-hammers').fill('10');
    await page.locator('#things-send').click();
    await page.locator('#things-error', { hasText: 'Nie ma takich kont Minecraft: NieMaTakiego' }).waitFor();
    await page.locator('#things-clear').click();

    // OG: its date moved – how many have it now and after is said before saving
    await openTab(page, 'tytuly');
    const og = page.locator('.things-title[data-id="title_og"]');
    assert.match(await og.textContent(), /przed 2027 rokiem.*zdobyło 3 osoby/s);
    await og.getByRole('button', { name: 'Zmień warunek i datę' }).click();
    const date = og.locator('input[type="datetime-local"]').first();
    await date.fill('2026-01-01T12:00');
    await og.locator('.things-said', { hasText: 'Teraz ma go 3 osoby, po zapisaniu: 3 osoby.' }).waitFor();
    assert.match(await og.locator('.things-said').textContent(), /3 osoby nie spełnia nowego warunku, ale zatrzyma tytuł/);
    await narrow('the title form');
    await shot('przedmioty-og', '.things-title[data-id="title_og"]');
    await og.locator('button[type="submit"]').click();
    await page.locator('#toast', { hasText: 'Tytuł „OG” zapisany – ma go 3 osoby.' }).waitFor();
    assert.match(await og.textContent(), /zmieniony.*przed: 1 stycznia 2026, 12:00/s);
    await shot('przedmioty-tytuly', '#things-titles');

    // every thing: one opened – a price, a date, a player who gets it, who has it, „Zabierz”
    await openTab(page, 'przedmioty');
    await page.locator('#things-search').fill('kaczuszka');
    await page.locator('#things-list .gw-thing[data-key="pet/duck"]').click();
    const ed = page.locator('#things-editor');
    assert.match(await ed.textContent(), /Kaczuszka.*ma 3 osoby · 800 🔨.*Kto ma \(3\)/s);
    await ed.locator('input[type="number"]').fill('650');
    await ed.locator('fieldset', { hasText: 'Cena w młotkach' }).getByRole('button', { name: 'Zapisz' }).click();
    await page.locator('#toast', { hasText: 'Zapisane.' }).waitFor();
    assert.equal(shop.settingsJson().things.find((x) => x.key === 'pet/duck').price, 650);
    await ed.locator('input[type="datetime-local"]').nth(1).fill('2028-01-31T18:00');
    await ed.getByRole('button', { name: 'Zapisz datę' }).click();
    await page.locator('#toast', { hasText: 'Data zapisana.' }).waitFor();
    assert.equal(shop.editionOf('pet/duck').until, new Date('2028-01-31T18:00:00+01:00').getTime());
    await ed.locator('.things-now input').fill('Nowy');
    await ed.getByRole('button', { name: 'Daj temu graczowi' }).click();
    await page.locator('#toast', { hasText: 'Gotowe – Nowy ma „Zwierzak: Kaczuszka”.' }).waitFor();
    await ed.locator('.stack-tight .row', { hasText: 'Nowy' }).waitFor();
    await narrow('the editor');
    await shot('przedmioty-rzecz', '#things-all');
    await ed.locator('.stack-tight .row', { hasText: 'Nowy' }).getByRole('button', { name: 'Zabierz' }).click();
    await page.locator('#confirm-yes').click();
    await page.locator('#toast', { hasText: 'Zabrane.' }).waitFor();
    assert.ok(!shop.heldKeys(MC.Nowy).has('pet/duck'));
    // an item on a code opens its own form in „Kody”
    await page.locator('#things-search').fill('premierowa');
    await page.locator('#things-list .gw-thing').first().click();
    assert.match(await ed.textContent(), /Przedmiot na kod · PREMIERA/);
    await ed.getByRole('button', { name: /Edytuj wszystko/ }).click();
    await page.locator('#item-form-title', { hasText: 'Edycja: Peleryna premierowa' }).waitFor();

    // one player
    await openTab(page, 'gracz');
    await page.locator('#things-player-nick').fill('kamyk');
    await page.locator('#things-player-form button').click();
    await page.locator('#things-player .things-own').first().waitFor();
    assert.match(await page.locator('#things-player').textContent(), /Kamyk.*100 🔨 · bez Hammer\+ · w launcherze od .*Kaczuszka.*OG.*Weteran Zagraj 100 godzin/s);
    await narrow('the player');
    await shot('przedmioty-gracz', '#things-player');
    // Hammer+ and młotki taken: asked first, then said – the rest of the wallet and the things stay
    hammerplus.grantKnown(website.guildOf().id, { mc: MC.Kamyk, nick: 'Kamyk', days: 30 });
    await page.locator('#things-player-form button').click();
    const takes = page.locator('#things-player .things-takes:not(.things-passes)');
    await takes.getByRole('button', { name: 'Zabierz Hammer+' }).waitFor();
    await narrow('what can be taken');
    await shot('przedmioty-zabierz', '#things-player');
    await takes.locator('.things-amount').fill('30');
    await takes.getByRole('button', { name: 'Zabierz młotki' }).click();
    assert.match(await page.locator('#confirm-title').textContent(), /Zabrać 30 🔨 graczowi Kamyk/);
    assert.match(await page.locator('#confirm-text').textContent(), /Zostanie mu 70 🔨/);
    await page.locator('#confirm-yes').click();
    await page.locator('#things-player .things-head', { hasText: '70 🔨' }).waitFor();
    await takes.getByRole('button', { name: 'Zabierz Hammer+' }).click();
    assert.match(await page.locator('#confirm-text').textContent(), /kod przestanie działać.+Rzeczy kupione za młotki zostają/);
    if (shots) await page.screenshot({ path: path.join(shots, `przedmioty-zabierz-pytanie-${w}.png`) });
    await page.locator('#confirm-yes').click();
    await page.locator('#things-player .things-head', { hasText: 'bez Hammer+' }).waitFor();
    assert.deepEqual([shop.balanceOf(MC.Kamyk), website.panelPlus.running(MC.Kamyk)], [70, false]);
    assert.equal(await takes.getByRole('button', { name: 'Zabierz Hammer+' }).count(), 0);
    // a battle pass for free, and taken back (src/web/battlepass.js)
    const passes = page.locator('#things-player .things-passes');
    assert.match(await passes.textContent(), /Nie ma żadnego\.🎟️ Daj za darmo: Sezon \d+/);
    await passes.getByRole('button', { name: /Daj za darmo/ }).click();
    await page.locator('#confirm-yes').click();
    await passes.locator('.row', { hasText: 'od nas' }).waitFor();
    const held = require('../src/web/battlepass').listFor(MC.Kamyk);
    assert.deepEqual(held.map((x) => x.via), ['gift']);
    await narrow('battle passes');
    await shot('przedmioty-battle-pass', '#things-player');
    await passes.getByRole('button', { name: 'Zabierz' }).click();
    await page.locator('#confirm-yes').click();
    await passes.getByText('Nie ma żadnego.').waitFor();
    assert.equal(require('../src/web/battlepass').listFor(MC.Kamyk).length, 0);
    if (shots) await page.screenshot({ path: path.join(shots, `przedmioty-cala-${w}.png`), fullPage: true });
    assert.deepEqual(problems, [], `${w}: the panel`);
    shop.setSettings({ items: { 'pet/duck': null } });
    await context.close();
  }
});
