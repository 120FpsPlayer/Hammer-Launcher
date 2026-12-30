'use strict';

// /admin → „Sklep” → „Edycje limitowane” and the dates of an item on a code in „Kody”, in a real browser at 1366 and
// 390 px (the owner, 24 December): the list with its states, a new edition with the panel's picker and calendar, what
// will happen said before saving, the Hammer+ set, „Zakończ teraz”, the price list's filter – no console errors, nothing
// wider than the screen. LIMITED_SHOTS=<dir> also saves screenshots.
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
const limited = require('../src/web/limited');
const plusset = require('../src/web/plusset');
const shop = require('../src/web/shop');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MC = ['8667ba71b85a4004af54457a9734eed7', '6ab4317889fd490597f60f67d9d76fd9', '069a79f444e94726a5befca90e38aaf5'];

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

/** One edition that runs (two people have the thing), one that waits, one that is over; an OG piece, a plain code. */
function seed(now = Date.now()) {
  for (const x of limited.editions()) limited.clear(x.key);
  shop.setSettings({ plus: { 'wings/dragon': true } }); // (the first width took it out of the set)
  MC.slice(0, 2).forEach((mc, i) => shop.prizeThing(`seed:${i}`, { mc, name: `Gracz${i}` }, 'wings/galaxy'));
  shop.prizeThing('seed:over', { mc: MC[2], name: 'Notch' }, 'pet/unicorn');
  shop.setLimited({ outOfPlus: true, key: 'wings/galaxy', until: now + 7 * DAY }, { now: now - DAY });
  shop.setLimited({ outOfPlus: true, key: 'title/title_ninja', from: now + 2 * DAY, until: now + 9 * DAY }, { now });
  shop.setLimited({ outOfPlus: true, key: 'pet/unicorn', until: now - HOUR }, { now: now - 3 * DAY });
  if (!codes.itemByCode('PREMIERA')) {
    codes.addItem({ type: 'cosmetic', slot: 'cape', ref: 'galaxy', name: 'Peleryna premierowa', code: 'PREMIERA', og: true, maxPeople: 50, price: 400, expiresAt: now + 3 * DAY }, OWNER.id);
    codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'pirate', name: 'Kapelusz na kod', code: 'ZWYKLYKOD', expiresAt: now + 3 * DAY }, OWNER.id);
  }
}

test('/admin → „Edycje limitowane” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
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
  t.after(() => {
    browser.close();
    site.close();
    fakes.server.close();
  });
  const shots = process.env.LIMITED_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    seed();
    const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 2 }) });
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.83.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    const narrow = async (what) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: ${what} – no sideways scrolling`);
    const shot = async (name, target = '#limited-card') => (shots ? page.locator(target).screenshot({ path: path.join(shots, `${name}-${w}.png`) }) : null);
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#limitowane`);
    const row = (key) => page.locator(`.limited-row[data-key="${key}"]`);
    await row('wings/galaxy').waitFor();
    assert.deepEqual(await page.locator('.limited-row').evaluateAll((list) => list.map((n) => [n.dataset.key, n.querySelector('.pill').textContent])), [['wings/galaxy', 'Trwa'], ['title/title_ninja', 'Czeka'], ['pet/unicorn', 'Zakończona']]);
    assert.match(await row('wings/galaxy').textContent(), /do .+, \d\d:\d\d \(za \d+ dni.*700 🔨 · ma ją 2 osoby/);
    assert.match(await row('pet/unicorn').textContent(), /ma ją 1 osoba/);
    assert.equal(await page.locator('#limited-count').textContent(), 'trwa: 1 · razem 3');
    await shot('admin-limitowane');

    // the price list: the filter, the dates under the name, the Hammer+ switch of a limited thing stands off for good
    await openTab(page, 'ceny');
    await page.locator('#shop-things-kind').selectOption('limited');
    assert.equal(await page.locator('#shop-things .shop-thing:visible').count(), 3);
    assert.match(await page.locator('#shop-things .shop-thing:visible', { hasText: 'Galaktyczne' }).textContent(), /⏳ do \d\d\.\d\d, \d\d:\d\d/);
    assert.equal(await page.locator('#shop-things input[data-plus="wings/galaxy"]').isDisabled(), true);
    await narrow('the price list');
    await shot('admin-cennik', '#shop-prices-form');
    // the prices can still be saved as they stand
    await page.locator('#shop-prices-form button[type="submit"]').click();
    await page.locator('#toast', { hasText: 'Ceny zapisane' }).waitFor();

    // a new edition: nothing picked is said, the picker with a search, a thing Hammer+ lends now (nearly all of them)
    await openTab(page, 'limitowane');
    await page.locator('#limited-new').click();
    await page.locator('#limited-form button[type="submit"]').click();
    assert.match(await page.locator('#limited-error').textContent(), /Kliknij na liście rzecz/);
    await page.locator('#limited-search').fill('smocze');
    await page.locator('#limited-things .gw-thing[data-key="wings/dragon"]').click();
    await page.locator('#limited-until').click();
    await page.locator('.dt-pop:visible .dt-chip', { hasText: 'Za tydzień' }).click();
    await page.locator('.dt-pop:visible .dt-done').click();
    const effect = await page.locator('#limited-effect').textContent();
    assert.match(effect, /każdy może ją kupić w Sklepie za 700 🔨/);
    assert.match(effect, /Po tej dacie nikt nowy jej nie dostanie/);
    assert.match(effect, /zatrzymuje ją na zawsze/);
    assert.match(effect, /Jest teraz w Hammer\+\. .+przestanie ją mieć i musi ją kupić/);
    await narrow('the form');
    await shot('admin-nowa-edycja');
    await page.locator('#limited-plus').uncheck();
    await page.locator('#limited-form button[type="submit"]').click();
    assert.match(await page.locator('#limited-error').textContent(), /jest w Hammer\+ – zaznacz/);
    assert.equal(limited.isLimited('wings/dragon'), false);
    await page.locator('#limited-plus').check();
    await page.locator('#limited-form button[type="submit"]').click();
    await row('wings/dragon').waitFor();
    assert.equal(plusset.covers('wings/dragon'), false);
    assert.equal(await page.locator('#limited-form').isVisible(), false);
    const until = limited.editionOf('wings/dragon').until;
    assert.ok(Math.abs(until - (Date.now() + 7 * DAY)) <= HOUR + 60_000);

    // ⏳ in the price list opens the same form; the edition that is over warns before it is opened again
    await openTab(page, 'ceny');
    await page.locator('#shop-things-kind').selectOption('');
    await page.locator('#shop-things-find').fill('jednorożec');
    await page.locator('#shop-things .shop-thing:visible .shop-limit').first().click();
    assert.equal(await page.locator('#limited-form-title').textContent(), 'Otwórz tę edycję jeszcze raz');
    assert.match(await page.locator('#limited-effect').textContent(), /Ta edycja już się skończyła/);
    await page.locator('#limited-cancel').click();
    await openTab(page, 'ceny');
    await page.locator('#shop-things-find').fill('');
    await openTab(page, 'limitowane');

    // „Zakończ teraz”: said first who keeps it
    await row('wings/galaxy').getByRole('button', { name: 'Zakończ teraz' }).click();
    assert.match(await page.locator('#confirm-text').textContent(), /nikt nowy jej nie dostanie.+Ma ją 2 osoby i zatrzymuje ją na zawsze/);
    await page.locator('#confirm-yes').click();
    await page.locator('.limited-row.over[data-key="wings/galaxy"]').waitFor();
    assert.equal(limited.stateOf(limited.editionOf('wings/galaxy')), 'over');
    assert.equal(shop.ownersOf('wings/galaxy'), 2);
    await narrow('the tab');

    // „Kody”: what the date of an item means, said for this very item
    await openTab(page, 'kody-przedmioty');
    await page.locator('#item-list .code-item').first().waitFor();
    const list = await page.locator('#item-list').textContent();
    assert.match(list, /⏳ edycja limitowana do .+ – potem mają go tylko ci, którzy zdążyli/);
    assert.match(list, /na zawsze · kod do /, 'a plain code for a thing of the Sklep is no edition');
    await page.locator('#item-search').fill('unicorn');
    assert.equal(await page.locator('#item-things .gw-thing[data-key="pet/unicorn"]').count(), 0, 'an edition that is over goes on no new code');
    await page.locator('#item-search').fill('kapelusz pirata');
    await page.locator('#item-things .gw-thing').first().click();
    await page.locator('#item-until').fill('2030-01-31T18:00');
    assert.match(await page.locator('#item-window').textContent(), /kod przestanie działać.+Sama rzecz dalej jest w Sklepie/);
    await page.locator('#item-og').check();
    assert.match(await page.locator('#item-window').textContent(), /nikt nowy go nie dostanie – ani kodem, ani w Sklepie\. Mają go już tylko ci, którzy zdążyli/);
    await narrow('„Kody”');
    await shot('admin-przedmiot-data', '#item-form .code-who');
    await shot('admin-przedmioty', '#item-list');
    // the gift code says until when it gives a limited thing
    await openTab(page, 'kody-prezenty');
    await page.locator('#gift-search').fill('ninja');
    await page.locator('#gift-things .gw-thing[data-key="title/title_ninja"]').click();
    assert.match(await page.locator('#gift-limited').textContent(), /„Ninja” to edycja limitowana – kod da ją od .+ do .+ Reszta kodu działa dalej\./);
    assert.deepEqual(problems, [], `${w}: the panel`);

    // Hammer AI: the card „Edycja limitowana” – the dates can still be moved on it, one click sets the edition
    const ai = require('../src/features/ai/client');
    const year = new Date().getFullYear() + 1;
    const replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'edycja_limitowana', input: { operacja: 'ustaw', rodzaj: 'halo', ktory: 'haloneon', do_kiedy: `${year}-03-01 18:00`, od_kiedy: '' } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Karta jest gotowa – sprawdź datę i kliknij „Zrób to”.' }] },
    ];
    ai.setClient({ beta: { messages: { create: async () => ({ model: 'fake', usage: {}, ...replies.shift() }) } } }, { provider: 'groq' });
    try {
      await page.goto(`${base}/agent`);
      await page.locator('#ask').fill('Zrób neonową aureolę limitowaną do 1 marca');
      await page.locator('#composer button[type="submit"]').click();
      const card = page.locator('.pcard', { hasText: 'Edycja limitowana' }).last();
      await card.waitFor();
      assert.match(await card.textContent(), /Aureola: .+ 300 🔨.+Po tej dacie nikt nowy jej nie dostanie/s);
      assert.equal(await card.locator('input[type="datetime-local"]').nth(1).inputValue(), `${year}-03-01T18:00`);
      await narrow('Hammer AI');
      if (shots) await card.screenshot({ path: path.join(shots, `hammer-ai-edycja-${w}.png`) });
      let asked = '';
      page.once('dialog', (d) => ((asked = d.message()), d.accept()));
      await card.getByRole('button', { name: /Zrób to/ }).click();
      await page.locator('.draft.action.done', { hasText: /Edycja limitowana: Aureola: .+ do 1 marca/ }).first().waitFor();
      assert.match(asked, /Ustawić edycję limitowaną: Aureola: .+ do 1 marca/);
      // (the second time round the first round's card already says so: wait for the answer itself)
      for (let i = 0; i < 100 && !limited.editionOf('halo/haloneon'); i++) await page.waitForTimeout(50);
      assert.equal(limited.editionOf('halo/haloneon').until, limited.polishTime(`${year}-03-01 18:00`));
      assert.deepEqual(problems, [], `${w}: Hammer AI`);
    } finally {
      ai.setClient(null);
    }
    await context.close();
  }
});
