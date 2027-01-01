'use strict';

// /sezon – the season's page (src/web/seasonpage.js – the owner, 31 December: „sezon (liczba) (imię sezonu)”): its name in the title, the
// description and the h1, all 30 levels with both paths, the countdown before a season, what is not shown yet, what follows when the
// owner changes a date or a reward – over real HTTP, and in a real browser at 1366 and 390 px. SEASON_SHOTS=<dir> also saves pictures.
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
const seasons = require('../src/web/seasons');
const seasonpage = require('../src/web/seasonpage');
const pages = require('../src/web/pages');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const at = (text) => Date.parse(text);
const NYE = at('2026-12-31T18:00:00+01:00');
const JAN = at('2027-01-13T18:00:00+01:00');
const plain = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const page = (now) => pages.render(pages.PAGES.find((p) => p.id === 'sezon'), 'https://hammerclient.com', { now });
const meta = (html, name) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1];
const pw = (() => {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
})();
const fresh = () => {
  webStore.load();
  const d = webStore.shop(true);
  delete d.seasons;
  delete d.battlePass;
};

test('before Sezon 1: its name everywhere, the countdown and its rewards ahead', () => {
  fresh();
  const html = page(NYE);
  assert.match(html, /<title>Sezon 1 · Kuźnia Feniksa – Hammer Launcher<\/title>/);
  assert.equal(meta(html, 'og:title'), 'Sezon 1 · Kuźnia Feniksa');
  assert.match(meta(html, 'description'), /^Start 1 stycznia 2027: 30 poziomów za samo granie w Minecrafta\. Do wbicia m\.in\. Skrzydła Feniksa/);
  assert.match(meta(html, 'og:image'), /^https:\/\/hammerclient\.com\/assets\/_v\/[0-9a-f]{8}\/launcher\/hala-1\.jpg$/);
  assert.match(plain(/<h1[\s\S]*?<\/h1>/.exec(html)[0]), /Sezon 1 · Kuźnia Feniksa/);
  assert.match(html, new RegExp(`id="season-clock"[^>]*data-to="${at('2027-01-01T00:00:00+01:00')}" data-now="${NYE}"`));
  assert.match(plain(html), /Sezon 1 startuje za 0 dni 06 godzin 00 min 00 s/);
  assert.equal((html.match(/class="ss-level/g) ?? []).length, 30);
  assert.doesNotMatch(html, /Następny sezon|Poprzednie sezony|Trwa –/);
});

test('while it runs: how long is left, every reward of both paths with its picture; the next season by name and date only', () => {
  fresh();
  const html = page(JAN);
  const text = plain(html);
  assert.match(text, /Trwa – zostało 19 dni/);
  assert.match(text, /Od 1 stycznia 2027 do 31 stycznia 2027/);
  assert.doesNotMatch(html, /season-clock/);
  const s = seasons.season(1);
  for (const [free, plus] of s.levels) for (const r of [...free, ...plus]) if (r.type === 'thing') assert.ok(text.includes(seasons.publicReward(r).name), r.key);
  const pictures = [...html.matchAll(/<img src="(\/assets\/_v\/[0-9a-f]{8}\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(pictures.length > 26);
  for (const p of pictures) assert.ok(fs.existsSync(path.join(__dirname, '..', 'web', 'public', 'assets', p.replace(/^\/assets\/_v\/[0-9a-f]{8}\//, ''))), p);
  assert.doesNotMatch(html, /ss-noimg/, 'every thing has its picture');
  assert.match(text, /Następny sezon Sezon 2 · Lodowe Serce Startuje 1 lutego 2027 – za 19 dni/);
  for (const secret of ['Królowej Lodu', 'Śnieżny wilk', 'Zamieć', 'Królestwo Głębin']) assert.ok(!text.includes(secret), `${secret} is not told yet`);
  // XP by its minutes, never by its amount
  assert.match(text, /raz dziennie za 10, 20, 30 i 60 minut/);
  assert.match(text, /Za każde 30 minut/);
  assert.doesNotMatch(text, /\d+ XP/);
  // nothing the page's rules refuse: no inline style, no inline script
  assert.doesNotMatch(html, / style="|<script>/);
});

test('Sezon 2 takes the page over by itself; between two seasons the next one keeps its prizes to itself and the last one stands below', () => {
  fresh();
  const feb = page(at('2027-02-10T12:00:00+01:00'));
  assert.match(feb, /<title>Sezon 2 · Lodowe Serce – Hammer Launcher<\/title>/);
  assert.match(feb, /hala-2\.webp/);
  assert.match(plain(feb), /Poprzednie sezony[\s\S]*1 stycznia 2027 – 31 stycznia 2027 Sezon 1 · Kuźnia Feniksa/);

  seasons.save(1, { until: at('2027-02-01T00:00:00+01:00') }, { now: JAN });
  seasons.save(2, { from: at('2027-02-10T18:00:00+01:00') }, { now: JAN });
  const gap = page(at('2027-02-05T12:00:00+01:00'));
  const text = plain(gap);
  assert.match(gap, /<title>Sezon 2 · Lodowe Serce – Hammer Launcher<\/title>/);
  assert.match(text, /Startuje 10 lutego 2027, 18:00/);
  assert.match(gap, /hala-2-start\.webp/);
  assert.match(meta(gap, 'og:image'), /hala-2-start\.jpg$/);
  assert.ok(!text.includes('Królowej Lodu') && !meta(gap, 'description').includes('Królowej Lodu'));
  assert.match(text, /Ostatni sezon Sezon 1 · Kuźnia Feniksa Trwał do 31 stycznia 2027/);
  assert.equal((gap.match(/class="ss-level/g) ?? []).length, 30, 'the last one, whole');
  assert.doesNotMatch(text, /Poprzednie sezony/, 'it is not named twice');
});

test("the owner's changes are there at once – and what they type is only text", () => {
  fresh();
  const levels = seasons.season(2).levels.map(([free, plus]) => ({ free: free.map(seasons.publicReward), plus: plus.map(seasons.publicReward) }));
  levels[1].plus = [{ type: 'hammers', amount: 77 }];
  seasons.save(2, { name: 'Lód <b>& {{base}}', line: '/assets/launcher.js "x"', colors: ['#112233', '#445566'], levels }, { now: JAN });
  const html = page(at('2027-02-10T12:00:00+01:00'));
  assert.match(html, /<title>Sezon 2 · Lód &lt;b&gt;&amp; \{\{base\}\} – Hammer Launcher<\/title>/);
  assert.match(html, /Lód &lt;b&gt;&amp; \{\{base\}\}/);
  assert.match(html, /data-c1="#112233" data-c2="#445566"/);
  assert.match(plain(html), /77 młotków/);
  // a month nobody made: młotki only, no hall of its own – the page still stands
  const april = page(at('2027-04-10T12:00:00+02:00'));
  assert.match(april, /<title>Sezon 4 · Sezon 4 –|<title>Sezon 4 –/);
  assert.match(april, /og\.jpg/);
  assert.equal((april.match(/class="ss-level/g) ?? []).length, 30);
});

test('the countdown in words', () => {
  const H = 3_600_000;
  assert.deepEqual([31 * 24 * H, 25 * H, 24 * H, 23 * H, 5 * H, 2.5 * H, 90 * 60_000, 60_000].map(seasonpage.leftText), ['zostało 31 dni', 'zostało 2 dni', 'został 1 dzień', 'zostały 23 godziny', 'zostało 5 godzin', 'zostały 3 godziny', 'zostały 2 godziny', 'została ostatnia godzina']);
});

test('the address: the menu, the sitemap, the other pages lead there; HammerShop has no such page', async () => {
  fresh();
  const map = pages.sitemap('https://hammerclient.com');
  assert.match(map, /<loc>https:\/\/hammerclient\.com\/sezon<\/loc>/);
  for (const id of ['start', 'funkcje', 'pomoc']) assert.match(pages.render(pages.PAGES.find((p) => p.id === id), ''), /href="\/sezon"/, id);
  assert.match(page(JAN), /<a href="\/sezon" aria-current="page">Sezon<\/a>/);
  const { spawnSync } = require('node:child_process');
  const out = spawnSync(process.execPath, ['-e', "require('./test/helpers/setup'); const p = require('./src/web/pages'); console.log(JSON.stringify([p.PAGES.some((x) => x.id === 'sezon'), p.render(p.PAGES[0], '').includes('/sezon')]))"], { cwd: path.join(__dirname, '..'), env: { ...process.env, HS_TEST_PROFILE: 'shop' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out.stdout.trim().split('\n').at(-1)), [false, false]);
});

test('in a real browser at 1366 and 390 px: before it starts, while it runs, with the level of who is signed in', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  fresh();
  test.mock.timers.enable({ apis: ['Date'], now: NYE });
  const site = createWebServer({ catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/x' }), onLogin: async () => ({}), isMember: async () => true, plus: { ...website.panelPlus, running: () => true } });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => {
    test.mock.timers.reset();
    browser.close();
    site.close();
    fakes.server.close();
  });
  const mc = '8667ba71b85a4004af54457a9734eed7';
  const shots = process.env.SEASON_SHOTS;
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', locale: 'pl-PL', ...(w < 500 && { isMobile: true, hasTouch: true }) });
    const tab = await context.newPage();
    const problems = [];
    tab.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    tab.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    // (a full-page picture: what loads only when one scrolls to it has to be there)
    const shot = async (name) => {
      await tab.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 500) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await tab.waitForLoadState('networkidle');
      await tab.screenshot({ path: path.join(shots, `${name}-${w}.png`), fullPage: true });
    };
    const fits = async (what) => assert.deepEqual(await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, `${w}: ${what}`);
    test.mock.timers.setTime(NYE);
    await tab.goto(`${base}/sezon`);
    assert.equal(await tab.locator('.ss-level').count(), 30);
    // the clock goes by the server's time – the visitor's own computer says something else here
    const first = await tab.locator('#season-clock').innerText();
    assert.match(first.replace(/\s+/g, ' '), /^0 dni 0[56] godzin \d\d min \d\d s$/);
    await tab.waitForFunction((before) => document.getElementById('season-clock').innerText !== before, first, { timeout: 5000 });
    assert.equal(await tab.evaluate(() => getComputedStyle(document.querySelector('.ss-page')).getPropertyValue('--c1').trim()), '#ffb347');
    await fits('before');
    if (shots) await shot('sezon-przed');

    test.mock.timers.setTime(JAN);
    require('../src/web/battlepass').setSettings({ percent: 30, until: JAN + 3 * 86_400_000 }, { now: JAN });
    seasons.current();
    for (let i = 0; i < 40; i += 1) seasons.play({ mc, name: 'Ola' }, 30, { now: JAN - (40 - i) * 40 * 60_000 });
    webStore.communityPart('links', () => ({}));
    fakes.state.user = { id: '111222333444555666', username: 'ola', global_name: 'Ola', avatar: null };
    await tab.goto(`${base}/api/shop/auth/start?next=sezon`);
    assert.match(tab.url(), /\/sezon/);
    await tab.locator('#season-me:visible').waitFor();
    assert.match(await tab.locator('#season-me').innerText(), /Połącz konto Minecraft/);
    // … and once it is linked: the level, and the levels it has are ticked
    const profiles = require('../src/web/profiles');
    const real = profiles.accountsOf;
    profiles.accountsOf = () => [{ mc, name: 'Ola', at: 1 }];
    try {
      await tab.goto(`${base}/sezon`);
      await tab.locator('.ss-me-row').waitFor();
    } finally {
      profiles.accountsOf = real;
    }
    const level = seasons.levelOf(seasons.season(1), seasons.playerOf(1, mc));
    assert.ok(level > 2, String(level));
    assert.match(await tab.locator('.ss-me-row').innerText(), new RegExp(`${level}[\\s\\S]*Ola[\\s\\S]*Twój poziom: ${level} z 30`));
    assert.equal(await tab.locator('.ss-level.got').count(), level);
    assert.match((await tab.locator('.ss-pass').innerText()).replace(/\s+/g, ' '), /Battle pass – cała złota ścieżka tego sezonu bez Hammer\+ 600 420 🔨 −30% promocja do 16 stycznia 2027, 18:00/);
    if (shots) await tab.locator('.ss-pass').screenshot({ path: path.join(shots, `battlepass-${w}.png`) });
    assert.match(await tab.locator('#season-left').innerText(), /zostało 19 dni/);
    await fits('running');
    if (shots) await shot('sezon-trwa');
    assert.deepEqual(problems, []);
    await context.close();
  }
});
