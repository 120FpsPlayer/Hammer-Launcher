'use strict';

// The way through /admin (the owner, 30 December: „poukładaj wszystkie te rzeczy lepiej … jak tak, to twórz nowe”) and „Ceny rzeczy” („trzeba
// scrollować i za duża strona … w kategoriach”): parts on top, the tabs of the open part under them, a search, the map on the Pulpit; nearly
// five hundred prices one kind at a time. In a real browser at 1366 and 390 px. NAV_SHOTS=<dir> also saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { openTab, navLines } = require('./helpers/panelNav');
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
  for (const k of ['drops', 'titleRules', 'limited']) delete d[k];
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
  await drops.create({ parts: [{ type: 'thing', key: 'pet/duck' }, { type: 'hammers', amount: 100 }], who: { type: 'all' }, name: 'Na dobry początek', until: now + 5 * DAY }, { by: OWNER.id, now: now - 7 * DAY });
}


test('both panels (Hammer Launcher and HammerShop): no card and no section without a tab that leads there', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'admin.html'), 'utf8');
  for (const other of ['shop', 'launcher']) {
    const page = html.replace(new RegExp(`<!--${other}-->[\\s\\S]*?<!--/${other}-->`, 'g'), '');
    const all = (re) => new Set([...page.matchAll(re)].map((m) => m[1]));
    const tabs = all(/data-tab="([^"]+)"/g);
    const opened = new Set([...tabs, ...all(/data-in="([^"]+)"/g)]);
    assert.deepEqual([...all(/data-view="([^"]+)"/g)].filter((v) => !tabs.has(v)), [], `without ${other}: a card nobody can open`);
    assert.deepEqual([...all(/id="tab-([^"]+)"/g)].filter((v) => !opened.has(v)), [], `without ${other}: a section nobody can open`);
  }
});

test('/admin: every tab holds only its own cards, one finds them by a search too; the prices one kind at a time', { skip: !pw && 'Playwright is not installed' }, async (t) => {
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
  await seed();
  const shots = process.env.NAV_SHOTS;
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    const context = await browser.newContext({ viewport, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce' });
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.97.0.${w % 250}` }); // (every tab twice in a minute: more than one person asks for)
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    // a link straight to a tab that shares its section: its data is loaded too
    await page.goto(`${base}/admin#statystyki`);
    await page.locator('#reset-card').waitFor();
    assert.equal(await page.locator('#stats').isVisible(), false);

    // every tab: only cards of its own, each card of the panel is on one tab, nothing wider than the screen
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#nav [data-tab]')].map((b) => b.dataset.tab));
    assert.ok(tabs.length > 30, String(tabs.length));
    assert.equal(new Set(tabs).size, tabs.length);
    const views = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-view]')].map((n) => n.dataset.view))]);
    assert.deepEqual(views.filter((v) => !tabs.includes(v)), [], 'no card without a tab');
    for (const tab of tabs) {
      await openTab(page, tab);
      await page.waitForFunction(() => [...document.querySelectorAll('.tab:not([hidden]) :is(h2, h3)')].some((n) => n.offsetParent), null, { timeout: 5000 }).catch(() => null); // (some cards show once the server has answered)
      const st = await page.evaluate(() => ({ hash: location.hash, open: [...document.querySelectorAll('.tab')].filter((s) => !s.hidden).length, wrong: [...document.querySelectorAll('.tab:not([hidden]) [data-view]')].filter((n) => n.offsetParent && n.dataset.view !== location.hash.slice(1)).length, something: [...document.querySelectorAll('.tab:not([hidden]) :is(h2, h3)')].some((n) => n.offsetParent), wide: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
      assert.deepEqual(st, { hash: `#${tab}`, open: 1, wrong: 0, something: true, wide: false }, `${w}: ${tab}`);
      if (w > 1000) assert.ok((await navLines(page)).every((n) => n <= 1), `${tab}: the parts and the tabs each on one line`);
    }
    // the part remembers its tab
    await openTab(page, 'przekuwanie');
    await openTab(page, 'media');
    await page.locator('#nav [data-group="sklep"]').click();
    assert.equal(await page.evaluate(() => location.hash), '#przekuwanie');

    // the search: by the name of a tab, by what stands on it, without Polish letters; Enter opens the first
    const find = page.locator('#nav-find');
    await find.fill('mlotki');
    assert.ok((await page.locator('#nav-hits button').evaluateAll((l) => l.map((b) => b.dataset.go))).includes('mlotki'));
    await find.fill('sprawdz gracza');
    await find.press('Enter');
    await page.locator('#things-player-nick').waitFor();
    assert.equal(await page.evaluate(() => location.hash), '#gracz');
    await find.fill('nie ma czegoś takiego');
    await page.locator('#nav-hits', { hasText: 'Nie ma tego w panelu' }).waitFor();
    await find.press('Escape');
    // „Co gdzie jest”: every tab but the Pulpit's own
    await openTab(page, 'pulpit');
    assert.equal(await page.locator('#nav-map [data-go]').count(), tabs.length - 2);
    if (shots) await page.screenshot({ path: path.join(shots, `pulpit-${w}.png`), fullPage: true });
    await page.locator('#nav-map [data-go="ceny"]').click();

    // „Ceny rzeczy”: one kind on the screen, never the whole list
    const rows = page.locator('#shop-things .shop-thing:visible');
    await rows.first().waitFor();
    const all = shop.FOR_SALE.length;
    assert.equal(await page.locator('#shop-things .shop-thing').count(), all);
    const cats = page.locator('#prices-cats button');
    let seen = 0;
    for (let c = 0; c < (await cats.count()); c += 1) {
      await cats.nth(c).click();
      const kinds = page.locator('#prices-subs:visible button');
      for (let k = 0; k < Math.max(1, await kinds.count()); k += 1) {
        if (await kinds.count()) await kinds.nth(k).click();
        const n = await rows.count();
        assert.ok(n >= 1 && n <= 45, `one kind: ${n}`);
        assert.equal(await page.locator('#shop-things .shop-kind:visible').count(), 1);
        seen += n;
      }
    }
    assert.equal(seen, all, 'every thing is in one place');
    await page.locator('#prices-cats [data-id="extras"]').click();
    await page.locator('#prices-subs [data-id="hat"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    if (shots) await page.screenshot({ path: path.join(shots, `ceny-${w}.png`) });
    // changed in two kinds: said, marked, saved together – and „Zapisz ceny” is in sight all the time
    await page.locator('#shop-things input[data-key="hat/crown"]').fill('777');
    await page.locator('#prices-cats [data-id="cape"]').click();
    await page.locator('#shop-things .shop-thing:visible label').first().click();
    assert.equal(await page.locator('#shop-things-count').textContent(), 'Do zapisania: 2');
    assert.deepEqual(await page.locator('#prices-cats .dot').evaluateAll((l) => l.map((d) => d.parentNode.dataset.id)), ['extras', 'cape']);
    const save = await page.locator('#shop-prices-form button[type="submit"]').boundingBox();
    assert.ok(save.y > 0 && save.y + save.height <= viewport.height, 'the button is on the screen');
    await page.locator('#shop-prices-form button[type="submit"]').click();
    await page.locator('#toast', { hasText: 'Ceny zapisane' }).waitFor();
    await page.waitForFunction(() => document.querySelector('#shop-things-count').textContent === '1 z własną ceną');
    assert.equal(webStore.shop().items['hat/crown'], 777);
    assert.equal(Object.keys(webStore.shop().plusSet).length, 1);
    // the search looks through every kind, the filter shows what is not usual
    await page.locator('#shop-things-find').fill('smocz');
    assert.ok((await page.locator('#shop-things .shop-kind:visible').count()) > 1);
    await page.locator('#shop-things-find').fill('');
    await page.locator('#shop-things-kind').selectOption('own');
    assert.equal(await rows.count(), 1);
    await page.locator('#shop-things-kind').selectOption('');
    // one price for a whole kind, and back to the standard
    await page.locator('#prices-cats [data-id="extras"]').click();
    await page.locator('#prices-subs [data-id="neck"]').click();
    const kind = page.locator('.shop-kind[data-kind="neck"]');
    await kind.locator('.shop-kind-all input').fill('300');
    await kind.getByRole('button', { name: 'Wpisz wszystkim' }).click();
    assert.ok((await kind.locator('input[data-key]').evaluateAll((l) => l.map((n) => n.value))).every((v) => v === '300'));
    await kind.locator('.shop-kind-all input').fill('');
    await kind.getByRole('button', { name: 'Wpisz wszystkim' }).click();
    await page.locator('#shop-things input[data-key="hat/crown"]').evaluate((n) => { n.value = ''; n.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.locator('#shop-plus-default').evaluate((b) => b.click());
    await page.locator('#shop-prices-form button[type="submit"]').click();
    await page.waitForFunction(() => document.querySelector('#shop-things-count').textContent === 'wszystkie w cenie standardowej');
    assert.deepEqual([webStore.shop().items?.['hat/crown'], webStore.shop().plusSet], [undefined, {}]);
    assert.deepEqual(problems, [], `${w}: the panel`);
    await context.close();
  }
});
