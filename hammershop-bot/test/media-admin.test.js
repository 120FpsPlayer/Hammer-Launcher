'use strict';

// /admin → „Media” in a real browser at 1366 and 390 px (the owner, 20 December: „na admin panelu … muszę wpisać tam
// jego dane, nicki z youtube i tiktoka … potem link zatwierdzić trzeba, w panelu admin lub na kanale w logach serwera”):
// the films waiting for the team with the account check, „Zatwierdź” from the panel, a creator added with the picker by
// nick, no console errors, nothing wider than the screen. MEDIA_SHOTS=<dir> also saves screenshots.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const { navLines } = require('./helpers/panelNav');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild, FakeMessage } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const website = require('../src/features/website');
const media = require('../src/features/media');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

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

/** Three creators with films this month: approved, waiting (one with someone else's account, one Short), rejected. */
async function seed(guild) {
  const role = db.roleId(guild.id, 'media');
  const people = [
    ['200000000000000401', 'Kreska', { tiktok: '@kreska.mc', youtube: '@KreskaGra' }, 'KreskaMC'],
    ['200000000000000402', 'Blokowy', { tiktok: 'blokowy' }, 'Blokowy_'],
    ['200000000000000403', 'NowyTwórca', null, null],
  ];
  for (const [id, name, accounts, mc] of people) {
    const m = guild.addMember(id, [role]);
    m.displayName = name;
    m.user.username = name.toLowerCase();
    m.user.globalName = name;
    if (accounts) media.saveCreator(guild.id, { discord: id, mc, accounts }, { by: OWNER.id });
  }
  guild.addMember('200000000000000404', []).user.username = 'kreatywny';
  const channel = guild.channels.cache.get(db.channelId(guild.id, 'mediaVideos'));
  let n = 0;
  const post = async (author, content) => {
    const m = new FakeMessage(channel, { content }, author);
    m.member = guild.members.cache.get(author);
    m.createdTimestamp = Date.now() - (20 - (n += 1)) * 60_000; // (minutes: twenty hours would reach into the month before on the 1st)
    channel.messageList.push(m);
    await media.onMessage(m);
  };
  for (let i = 1; i <= 5; i += 1) await post('200000000000000401', `https://www.tiktok.com/@kreska.mc/video/74${i}000`);
  for (const f of Object.values(db.guild(guild.id).media.films)) await media.decide(guild, f.id, 'ok', { by: OWNER.id });
  await post('200000000000000402', 'https://www.tiktok.com/@blokowy/video/7450001 nowy odcinek!');
  await post('200000000000000402', 'https://www.tiktok.com/@ktos.inny/video/7450002');
  await post('200000000000000401', 'https://youtube.com/shorts/Ab12Cd34');
  await post('200000000000000403', 'https://www.instagram.com/reel/C9xYz/');
  const wrong = Object.values(db.guild(guild.id).media.films).find((f) => f.link.includes('ktos.inny'));
  await post('200000000000000402', 'https://www.tiktok.com/@blokowy/video/7450003');
  await media.decide(guild, Object.values(db.guild(guild.id).media.films).find((f) => f.link.endsWith('7450003')).id, 'no', { by: OWNER.id });
  return { wrong };
}

test('/admin → „Media” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  // (a fixed day: what a season, a month or a year changes must not depend on when the tests run)
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') });
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id, humans: 0 });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  await seed(guild);
  // two streamers from „Partnerzy i streamerzy” whose Discord accounts nobody has said (30 December: streamer = Media)
  for (const [n, name] of [['1', 'Gwiazda'], ['2', 'Pixelowa']]) {
    const m = guild.addMember(`20000000000000041${n}`, []);
    Object.assign(m.user, { username: name.toLowerCase(), globalName: name });
    m.displayName = name;
    await website.panelPartners.add({ name: `${name} TV`, kind: 'streamer', description: 'Streamuje survival.', twitch: `${name.toLowerCase()}tv` }, OWNER.id);
  }
  const site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: website.panelLog, media: website.panelMedia, partners: website.panelPartners });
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
  const shots = process.env.MEDIA_SHOTS;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    const w = viewport.width;
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce', ...(w < 500 && { isMobile: true, hasTouch: true }), ...(shots && { deviceScaleFactor: 2 }) });
    await context.route(/cdn\.discordapp\.com/, (route) => route.fulfill({ status: 404, body: '' }));
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.81.0.${w % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#media`);
    await page.locator('#media-pending .media-film').first().waitFor();
    assert.equal(await page.locator('#media-count').textContent(), w === 1366 ? '4' : '3', 'pending films on the tab');
    if (w > 1000) assert.deepEqual(await navLines(page), [1, 1], 'the parts and the tabs each on one line');
    assert.match(await page.locator('#media-pending').textContent(), /W linku jest @ktos\.inny, a w panelu TikTok @blokowy/);
    assert.match(await page.locator('#media-pending').textContent(), /Z tego linku nie widać konta/);
    assert.match(await page.locator('#media-pending').textContent(), /Tego twórcy nie ma w panelu/);
    assert.match(await page.locator('#media-creators').textContent(), /5 \/ 7 zatwierdzonych/);
    assert.match(await page.locator('#media-creators').textContent(), /brak kont w panelu/);
    if (shots) await page.screenshot({ path: path.join(shots, `media-${w}.png`), fullPage: true });
    // who a streamer is on Discord: one click – the rank, and the accounts from their card
    const [name, id] = w === 1366 ? ['Gwiazda', '200000000000000411'] : ['Pixelowa', '200000000000000412'];
    const unknown = page.locator('#media-unknown .media-unknown-row', { hasText: `${name} TV` });
    assert.match(await page.locator('#media-unknown').textContent(), w === 1366 ? /Ci streamerzy nie są jeszcze w Media/ : /Ten streamer nie jest jeszcze w Media/);
    await unknown.getByRole('button', { name: `To ${name}` }).click();
    const linked = page.locator('#media-creators .media-creator', { hasText: name });
    await linked.waitFor();
    assert.match(await linked.textContent(), /🎥 streamer/);
    assert.deepEqual([media.creatorOf(guild.id, id).accounts, guild.members.cache.get(id).roles.cache.has(db.roleId(guild.id, 'media'))], [{ twitch: `${name.toLowerCase()}tv` }, true]);
    assert.equal(await unknown.count(), 0);
    // approve one from the panel (the first time only – the second width sees it done)
    if (w === 1366) {
      const item = page.locator('#media-pending .media-film', { hasText: 'tiktok.com/@blokowy/video/7450001' });
      await item.getByRole('button', { name: '✅ Zatwierdź' }).click();
      await page.locator('#media-recent .media-film', { hasText: 'tiktok.com/@blokowy/video/7450001' }).waitFor();
      assert.equal(Object.values(db.guild(guild.id).media.films).find((f) => f.link.endsWith('7450001')).status, 'ok');
      // a new creator through the picker by nick
      await page.locator('#media-search').fill('kreat');
      await page.locator('#media-results .creator-hit').first().click();
      await page.locator('#media-acc-tiktok').fill('https://www.tiktok.com/@kreatywny_mc');
      await page.locator('#media-acc-youtube').fill('@Kreatywny');
      await page.locator('#media-mc').fill('Kreatywny');
      // a reward of their own (30 December): młotki for each film and stream, no Hammer+ – said in words as it is typed
      assert.match(await page.locator('#media-terms-say').textContent(), /Co miesiąc 1000 młotków i Hammer\+ na 31 dni – za 7 filmów/);
      await page.locator('#media-terms-mode').selectOption('own');
      await page.locator('#media-terms-min').fill('4');
      await page.locator('#media-terms-hammers').fill('600');
      await page.locator('#media-terms-film').fill('50');
      await page.locator('#media-terms-stream').fill('150');
      assert.equal(await page.locator('#media-terms-say').innerText(), 'Ta osoba dostaje:\n600 młotków – gdy w miesiącu będzie co najmniej 4 filmy (streamy też się liczą)\n50 młotków za każdy zatwierdzony film\n150 młotków za każdy zatwierdzony stream\nbez Hammer+');
      if (shots) await page.locator('#media-form').screenshot({ path: path.join(shots, 'media-form-1366.png') });
      await page.locator('#media-save').click();
      await page.locator('#media-creators .media-creator', { hasText: '@kreatywny_mc' }).waitFor();
      assert.equal(media.creatorOf(guild.id, '200000000000000404').accounts.tiktok, 'kreatywny_mc');
      assert.ok(guild.members.cache.get('200000000000000404').roles.cache.has(db.roleId(guild.id, 'media')), 'the role from the panel');
      assert.deepEqual(media.creatorOf(guild.id, '200000000000000404').terms, { hammers: 600, plusDays: 0, min: 4, streams: true, perFilm: 50, perStream: 150 });
      const made = page.locator('#media-creators .media-creator', { hasText: '@kreatywny_mc' });
      assert.match(await made.textContent(), /0 \/ 4 zatwierdzonych.*Własna nagroda: 600 młotków/);
      assert.equal(await page.locator('#media-terms-own').isVisible(), false, 'the empty form is „jak wszyscy” again');
      // editing shows what they have
      await made.getByRole('button', { name: 'Edytuj' }).click();
      assert.equal(await page.locator('#media-terms-stream').inputValue(), '150');
      assert.equal(await page.locator('#media-terms-plus').inputValue(), '0');
      if (shots) await page.locator('#media-form').screenshot({ path: path.join(shots, 'media-form-own.png') });
      await page.locator('#media-cancel').click();
    }
    if (w === 390) {
      // what the bot found by itself, and an account it cannot see (30 December)
      const mc = db.guild(guild.id).media;
      const c = mc.creators['200000000000000404'];
      mc.watch = { [c.id]: { tiktok: { for: c.accounts.tiktok, at: Date.now(), state: 'empty' }, youtube: { for: c.accounts.youtube, at: Date.now(), state: 'ok' } } };
      await media.found(guild, c.id, [{ link: 'youtube.com/shorts/abcdefghijk', url: 'https://www.youtube.com/shorts/abcdefghijk', at: Date.now(), title: 'Gram na Hammer Client #hammerclient', platform: 'youtube', marks: { tag: true, at: false, ours: true } }]);
      await page.reload();
      await page.locator('#media-pending .media-film', { hasText: 'znalazł bot' }).waitFor();
      const auto = page.locator('#media-pending .media-film', { hasText: 'znalazł bot' });
      assert.match(await auto.textContent(), /Gram na Hammer Client #hammerclient.*To jego film.*nie ma @hammerlauncherclient/);
      if (shots) await auto.screenshot({ path: path.join(shots, 'media-auto.png') });
      const who = page.locator('#media-creators .media-creator', { hasText: '@kreatywny_mc' });
      assert.match(await who.textContent(), /TikTok nie pokazuje botowi filmów z tego konta/);
      if (shots) await who.screenshot({ path: path.join(shots, 'media-who.png') });
      await page.locator('#media-terms-mode').selectOption('own');
      if (shots) await page.locator('#media-form').screenshot({ path: path.join(shots, 'media-form-390.png') });
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${w}: no sideways scrolling`);
    assert.deepEqual(problems, [], `${w}: the panel`);
    await context.close();
  }
});
