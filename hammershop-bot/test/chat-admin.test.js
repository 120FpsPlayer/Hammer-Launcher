'use strict';

// /admin → „Społeczność” → „Zgłoszenia z czatu” in a real browser at 1366 and 390 px: a reported message with the few before it, a
// player kept off the chat and let back. CHAT_SHOTS=<dir> also saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const chat = require('../src/web/chat');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

function playwright() {
  for (const from of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
    try {
      return require(from);
    } catch {
      // the next place
    }
  }
  return null;
}
const pw = playwright();
const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ALA = 'a'.repeat(32);
const BARTEK = 'b'.repeat(32);

function seed() {
  chat._reset({ wipe: true });
  for (const [mc, name] of [[ALA, 'Ala_Buduje'], [BARTEK, 'Bartek_99']]) sessions.remember(mc, name);
  const friends = webStore.communityPart('friends', () => ({}));
  friends[ALA] = { friends: { [BARTEK]: 1 }, incoming: {}, outgoing: {} };
  friends[BARTEK] = { friends: { [ALA]: 1 }, incoming: {}, outgoing: {} };
  const { room } = chat.send(ALA, { to: BARTEK, text: 'oddasz mi te diamenty?' });
  chat.send(BARTEK, { room: room.id, text: 'nie' });
  const { message } = chat.send(BARTEK, { room: room.id, text: 'spadaj, jesteś beznadziejna' });
  chat.report(ALA, { room: room.id, id: message.i, reason: 'obraza', note: 'tak jest codziennie' });
}

test('/admin → „Zgłoszenia z czatu” in a real browser at 1366 and 390 px', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  if (!env.ownerIds.includes(OWNER.id)) env.ownerIds.push(OWNER.id);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  const site = createWebServer({ catalog: website.catalog, info: () => ({}), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln', level: website.panelLevel, log: async () => null });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  const browser = await pw.chromium.launch();
  t.after(async () => {
    await browser.close();
    site.closeAllConnections?.();
    site.close();
    fakes.server.close();
    chat._reset({ wipe: true });
  });
  for (const w of [1366, 390]) {
    seed();
    const context = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && problems.push(m.text()));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await page.goto(`${base}/admin#spolecznosc`);
    const card = page.locator('.chat-report').first();
    await card.waitFor();
    assert.match(await card.textContent(), /Obraża albo grozi · Bartek_99.*czeka.*rozmowa dwóch osób · zgłasza Ala_Buduje.*oddasz mi te diamenty\?.*spadaj, jesteś beznadziejna.*Dopisek: tak jest codziennie/s);
    assert.equal(await page.locator('#community-count').textContent(), '1');
    assert.equal(await page.locator('#chat-stats').textContent(), 'rozmów: 1 · grup: 0 · aktywnych dziś: 1');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${w}: no sideways scrolling`);
    if (process.env.CHAT_SHOTS) await page.locator('#chat-reports-card').screenshot({ path: path.join(process.env.CHAT_SHOTS, `czat-zgloszenia-${w}.png`) });
    await card.getByRole('button', { name: 'Na 7 dni' }).click();
    await page.locator('#confirm-yes').click();
    await page.locator('.chat-report.done').waitFor();
    assert.match(await card.textContent(), /załatwione.*wiadomość usunięta · blokada na 7 dni/s);
    assert.throws(() => chat.send(BARTEK, { to: ALA, text: 'x' }), /Nie możesz teraz pisać/);
    assert.equal(await page.locator('#community-count').isVisible(), false);
    await page.locator('#chat-bans .item', { hasText: 'Bartek_99' }).getByRole('button', { name: 'Pozwól pisać' }).click();
    await page.locator('#chat-bans-box').waitFor({ state: 'hidden' });
    chat.send(BARTEK, { to: ALA, text: 'przepraszam' });
    assert.deepEqual(problems, [], `${w}: the panel`);
    await context.close();
  }
});
