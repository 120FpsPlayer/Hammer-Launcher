'use strict';

// The młotek – our own currency sign instead of the system's hammer emoji (hammer-launcher/scripts/gen-mlotek.js):
// the coin's pictures and the colour font are served, the Hammer Launcher pages put the font first, and in a real
// browser the hammer emoji in a text of the panel and of the website is drawn by our font. HammerShop's own pages do
// not load it.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ASSETS = path.join(__dirname, '..', 'web', 'public', 'assets');
const LAUNCHER = path.join(__dirname, '..', '..', 'hammer-launcher');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

let fakes;
let site;
let base;

test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: async (id) => (id === OWNER.id ? 'owner' : null), log: async () => {}, plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

test('the coin and its font are served; the Hammer Launcher pages load the font first in their lists', async () => {
  for (const [file, type] of [['mlotek.svg', /image\/svg\+xml/], ['mlotek-s.svg', /image\/svg\+xml/], ['fonts/mlotek.woff2', /font\/woff2/], ['mlotek.css', /text\/css/]]) {
    const res = await fetch(`${base}/assets/${file}`);
    assert.equal(res.status, 200, file);
    assert.match(res.headers.get('content-type'), type, file);
  }
  const css = fs.readFileSync(path.join(ASSETS, 'mlotek.css'), 'utf8');
  assert.match(css, /@font-face \{ font-family: HammerMlotek;[^}]*url\(\/assets\/fonts\/mlotek\.woff2\)[^}]*unicode-range: U\+1F528; \}/);
  // every font list of the pages starts with it (a list without it would show the system's emoji again)
  for (const sheet of ['site.css', 'launcher.css', 'admin.css', 'agent.css']) {
    const text = fs.readFileSync(path.join(ASSETS, sheet), 'utf8');
    const lists = text.match(/[^;{}]*(?:sans-serif)[^;{}]*/g) ?? [];
    for (const list of lists) assert.match(list, /HammerMlotek,/, `${sheet}: ${list.trim()}`);
  }
  for (const page of ['/', '/mlotki', '/admin', '/agent']) {
    const html = await (await fetch(base + page, { redirect: 'manual' })).text();
    // (the pages get their assets under a versioned address: /assets/_v/<hash>/…)
    if (html) assert.ok(/<link rel="stylesheet" href="\/assets\/(?:_v\/[0-9a-f]+\/)?mlotek\.css">/.test(html), `${page} loads mlotek.css`);
  }
  // the pictures are a coin with the logo's hammer – no emoji inside, nothing loaded from outside
  for (const file of ['mlotek.svg', 'mlotek-s.svg']) {
    const svg = fs.readFileSync(path.join(ASSETS, file), 'utf8');
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100">/);
    assert.doesNotMatch(svg, /🔨|<text|<image|href="http/);
  }
});

test('the website\'s copies are the launcher\'s own files', { skip: !fs.existsSync(path.join(LAUNCHER, 'scripts', 'gen-mlotek.js')) && 'the launcher is not beside the bot' }, () => {
  const own = path.join(LAUNCHER, 'src', 'renderer', 'assets');
  for (const file of ['mlotek.svg', 'mlotek-s.svg', path.join('fonts', 'mlotek.woff2')]) assert.equal(sha(path.join(ASSETS, file)), sha(path.join(own, file)), file);
  assert.equal(sha(path.join(__dirname, '..', 'assets', 'emojis-launcher', 'mlotek.svg')), sha(path.join(own, 'mlotek.svg')), 'the Discord emoji is drawn from the same coin');
});

test('Discord: the launcher server gets :hs_mlotek: – our coin – and texts about młotki use it', async () => {
  const { syncEmojis } = require('../src/builder/emojis');
  const theme = require('../src/lib/theme');
  const png = fs.readFileSync(path.join(__dirname, '..', 'assets', 'emojis-launcher', 'mlotek.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [128, 128], 'the emoji picture is 128 × 128');
  assert.ok(png.length < 256 * 1024, 'small enough for Discord');
  assert.equal(theme.EMOJI_PRIORITY[1], 'mlotek', 'uploaded right after the logo – it always fits');

  const guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  assert.equal(theme.e(guild, 'mlotek'), '🔨', 'the system hammer until the emoji is uploaded');
  assert.equal(theme.mlotki(guild, 'Masz 150 🔨'), 'Masz 150 🔨');
  await syncEmojis(guild);
  const em = [...guild.emojis.cache.values()].find((x) => x.name === 'hs_mlotek');
  assert.ok(em, 'the bot uploaded :hs_mlotek:');
  const own = `<:hs_mlotek:${em.id}>`;
  assert.equal(theme.e(guild, 'mlotek'), own);
  assert.equal(theme.mlotki(guild, '+10 🔨 · masz 1 650 🔨'), `+10 ${own} · masz 1 650 ${own}`);
  // a log line of Hammer+ keeps the brand's hammer in front, only the amounts become coins
  assert.equal(theme.mlotki(guild, '🔨 Paczki młotków: 1 000 🔨 – 10,00 zł · 2 500 🔨 – 22,00 zł', { amounts: true }), `🔨 Paczki młotków: 1 000 ${own} – 10,00 zł · 2 500 ${own} – 22,00 zł`);

  // The creator's DMs speak of młotki only: every hammer in them is our coin.
  const { textOf } = require('./helpers/fakeInteraction');
  const creators = require('../src/features/creatorCodes');
  const promo = {
    code: 'STREAM10', kind: 'creator', percent: 10, amount: null, plus: true, plans: [], hammers: true, packs: ['p1000'], active: true, oncePerPerson: true,
    reward: { type: 'fixed', value: 200 }, creator: { name: 'StreamerPL', discordId: '1', mc: 'a'.repeat(32), nick: 'StreamerPL' }, uses: [{ reward: 200 }],
  };
  const packs = [{ id: 'p1000', hammers: 1000, price: 1000 }];
  const details = textOf(creators.detailsCard(guild, promo, { currency: 'pln', site: 'https://hammerclient.com', plans: [], packs }));
  assert.ok(details.includes(`**młotki ${own}**`) && details.includes(`> ${own} **Twoja nagroda:** 200 ${own} za każdy zakup`) && details.includes(`1000 ${own}`), details);
  assert.ok(!details.includes('🔨'), 'no system hammer is left in the details');
  const bought = textOf(creators.purchaseCard(guild, promo, { kind: 'hammers', hammers: { amount: 1000 } }, { reward: { amount: 200, hammers: 450 } }));
  assert.ok(bought.includes(`paczka **1000 ${own}**`) && bought.includes(`> ${own} **+200 młotków**`) && !bought.includes('🔨'), bought);
});

function playwright() {
  try {
    return require('playwright');
  } catch {
    // (the pages are still checked above)
  }
  return null;
}
const pw = playwright();

test('in a real browser at 1366 and 390 px: the hammer emoji in the panel and on the website is our coin', { skip: !pw && 'Playwright is not installed' }, async () => {
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }) });
      await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.96.0.${w % 250}` });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      const failed = [];
      page.on('response', (r) => /mlotek/.test(r.url()) && r.status() !== 200 && failed.push(`${r.status()} ${r.url()}`));
      /** Is the hammer emoji inside this element drawn by our font? (the browser says which font it used) */
      const ours = async (selector) => {
        const client = await context.newCDPSession(page);
        await client.send('DOM.enable');
        await client.send('CSS.enable');
        const { root } = await client.send('DOM.getDocument');
        const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        assert.ok(nodeId, `${selector} is on the page`);
        const { fonts } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
        await client.detach();
        return fonts.map((f) => f.familyName);
      };

      // The website: the heading of /mlotki carries the detailed coin as a picture, the footer's „Młotki 🔨” the font.
      await page.goto(`${base}/mlotki`);
      await page.locator('#hammer-packs .plan.pack').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.match(await page.locator('#page-h .mlotek').evaluate((el) => getComputedStyle(el).backgroundImage), /\/assets\/(?:_v\/[0-9a-f]+\/)?mlotek\.svg/);
      assert.equal(await page.locator('#hammer-packs .pack-name .mlotek').count(), 3, 'a coin beside every pack');
      assert.equal(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'HammerMlotek' && f.status === 'loaded')), true, 'the młotek font is loaded on the website');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `/mlotki fits ${w} px`);
      if (shots) await page.screenshot({ path: `${shots}/mlotek-strona-${w}.png` });
      const nav = '.foot-links a[href$="/mlotki"]';
      assert.ok((await ours(nav)).includes('Hammer Mlotek'), `the footer's hammer is ours: ${await ours(nav)}`);

      // The panel: „Sklep” – amounts written with the hammer emoji are drawn by our font.
      fakes.state.user = OWNER;
      await page.goto(`${base}/api/shop/auth/start?next=admin`);
      await page.goto(`${base}/admin#sklep`);
      await page.locator('#tab-sklep h2').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.ok((await ours('#tab-sklep h2')).includes('Hammer Mlotek'), `the panel's hammer is ours: ${await ours('#tab-sklep h2')}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `the panel fits ${w} px`);
      if (shots) await page.screenshot({ path: `${shots}/mlotek-panel-sklep-${w}.png` });

      assert.deepEqual(failed, [], 'every młotek file answers');
      assert.deepEqual(problems, [], `no errors at ${w} px`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test('HammerShop\'s own pages do not load the coin (it is the launcher\'s currency)', () => {
  for (const file of ['admin.html', 'agent.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', file), 'utf8');
    assert.match(html, /<!--launcher--><link rel="stylesheet" href="\/assets\/mlotek\.css"><!--\/launcher-->/, file);
  }
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'web', 'pages', 'layout.html'), 'utf8'), /<!--launcher--><link rel="stylesheet" href="\/assets\/mlotek\.css"><!--\/launcher-->/);
});
