'use strict';

// „Kto jest teraz online” (the owner, 30 December: „chcę widzieć, kto gra, nicki … 2 osobne: osoby w launcherze i osoby w Hammer Client, w
// grze już”): src/web/herenow.js, PUT /api/launcher/here, GET /api/admin/here and the two lists on the Pulpit. HERE_SHOTS=<dir> saves pictures.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { openTab } = require('./helpers/panelNav');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const herenow = require('../src/web/herenow');
const sessions = require('../src/web/launcherSession');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const mcOf = (n) => `${String(n).padStart(12, 'a')}4${'b'.repeat(19)}`; // (a real account's id is of version 4)
let pw = null;
for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) {
  try {
    pw ??= require(p);
  } catch {
    // next
  }
}

const clear = () => [herenow._here, herenow._heard, herenow._names].forEach((m) => m.clear());

test('who is where: what the launcher says itself, an older one from what else it asks; everybody by a name', () => {
  clear();
  const now = 1_798_650_000_000;
  const names = { a: 'Ala', b: 'Bartek', d: 'Darek', e: 'ełk', f: 'Felek', g: 'Gosia' };
  const nameOf = (mc) => names[mc] ?? '';
  herenow.say('a', { state: 'launcher' }, '2.1.1', now - 60_000);
  herenow.say('a', { state: 'launcher' }, '2.1.1', now);
  herenow.say('b', { state: 'game', client: true, version: '1.21.4' }, '2.1.1', now);
  herenow.say('c1234567890', { state: 'game', version: '<b>' }, '2.1.1', now);
  herenow.say('old', { state: 'game' }, '2.1.1', now - herenow.HERE_MS);
  assert.equal(herenow.say('a', { state: 'x' }), false);
  // an older launcher: any call of its own, or of Hammer Client in its game (also in a world of one's own); a newer one says it itself
  herenow.hear('f', { client: true }, now - 1000);
  herenow.hear('f', { launcher: '2.0.7' }, now);
  herenow.hear('g', { launcher: '2.0.7' }, now);
  herenow.hear('tray', { launcher: '2.1.1' }, now);
  herenow.hear('tray', { launcher: '2.2.0' }, now);
  herenow.hear('tray', {}, now);
  const h = herenow.snapshot({ present: [['d', now - 100], ['b', now]], activity: [['d', { state: 'playing', version: '1.8.9', at: now }], ['e', { state: 'online', at: now }], ['a', { state: 'online', at: now }]], games: 6, nameOf }, now);
  assert.deepEqual(h, {
    game: {
      count: 6, client: 3, unnamed: 2,
      people: [
        { mc: 'b', name: 'Bartek', client: true, version: '1.21.4', since: now },
        { mc: 'd', name: 'Darek', client: true, version: '1.8.9', since: null },
        { mc: 'f', name: 'Felek', client: true, version: '', since: null },
        { mc: 'c1234567890', name: 'c1234567', unknown: true, client: false, version: '', since: now },
      ],
    },
    launcher: { count: 3, unnamed: 0, people: [{ mc: 'a', name: 'Ala', launcher: '2.1.1', since: now - 60_000 }, { mc: 'e', name: 'ełk', launcher: null, since: null }, { mc: 'g', name: 'Gosia', launcher: '2.0.7', since: null }] },
  });
  // the game ended: the launcher says so, and what Hammer Client said before that counts no more
  herenow.say('b', { state: 'launcher' }, '2.1.1', now + 1000);
  const later = herenow.snapshot({ present: [['b', now]], nameOf }, now + 2000);
  assert.ok(later.launcher.people.some((p) => p.name === 'Bartek') && !later.game.people.some((p) => p.name === 'Bartek'));
  herenow.say('a', { state: 'gone' });
  assert.ok(!herenow.snapshot({ nameOf }, now + 2000).launcher.people.some((p) => p.name === 'Ala'));
  const end = herenow.snapshot({}, now + 1000 + herenow.HERE_MS);
  assert.deepEqual([end.game, end.launcher], [{ count: 0, client: 0, unnamed: 0, people: [] }, { count: 0, unnamed: 0, people: [] }], 'nobody says it any more: gone');
});

test('a nickname nobody told the website is asked from Mojang – once, and a silent Mojang breaks nothing', async (t) => {
  clear();
  t.after(() => herenow.setNameFetch(null));
  const asked = [];
  herenow.setNameFetch(async (url) => {
    asked.push(url.split('/').pop());
    if (url.endsWith('x2')) throw new Error('offline');
    return { ok: true, json: async () => ({ name: url.endsWith('x3') ? '<img>' : 'Nowy_Gracz' }) };
  });
  for (const mc of ['x1', 'x2', 'x3']) herenow.say(mc, { state: 'game' }, '2.1.1');
  await herenow.lookUp(['x1', 'x2', 'x3']);
  await herenow.lookUp(['x1', 'x2', 'x3']);
  assert.deepEqual(asked, ['x1', 'x2', 'x3']);
  assert.deepEqual(herenow.snapshot().game.people.map((p) => [p.name, p.unknown ?? false]), [['Nowy_Gracz', false], ['x2', true], ['x3', true]]);
});

async function start(t) {
  clear();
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
  t.after(() => {
    site.close();
    fakes.server.close();
  });
  const here = (body, { mc = null, name = '', ua = 'Hammer-Launcher/2.1.1 (test)', session = null } = {}) =>
    fetch(`${base}/api/launcher/here`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': ua, 'x-forwarded-for': '10.98.0.1', ...((mc || session) && { 'x-hammer-session': session ?? sessions.issue({ mc, name }).session }) }, body: JSON.stringify(body) });
  return { base, fakes, here };
}

test('only an account with its own session says it, and only the team reads it', async (t) => {
  const { base, here } = await start(t);
  assert.equal((await here({ state: 'launcher' })).status, 401);
  assert.equal((await here({ state: 'launcher' }, { session: 'made-up' })).status, 401);
  assert.equal((await here({ state: 'hacking' }, { mc: mcOf(1), name: 'Ala' })).status, 400);
  assert.equal((await here({ state: 'launcher' }, { mc: mcOf(1), name: 'Ala' })).status, 200);
  assert.equal(herenow._here.get(mcOf(1)).launcher, '2.1.1');
  assert.equal((await fetch(`${base}/api/admin/here`)).status, 401);
  assert.equal((await fetch(`${base}/api/launcher/here`)).status, 405);
});

test('the Pulpit: two tiles and two lists of nicknames; a click on one opens that player', { skip: !pw && 'Playwright is not installed' }, async (t) => {
  const { base, fakes, here } = await start(t);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  t.after(() => browser.close());
  const gamers = ['Kamyk', 'Zuzia_PL', 'xBartekPvPx', 'Oliwia2012', 'Mis_Uszatek', 'KrolBedwars'];
  const others = ['Ala', 'Szymon07', 'Gracz_Z_Dlugim_Ni'.slice(0, 16)];
  for (const [i, name] of gamers.entries()) await here({ state: 'game', client: i !== 2, version: ['1.21.4', '1.8.9', '26.4.1'][i % 3] }, { mc: mcOf(i + 1), name });
  for (const [i, name] of others.entries()) await here({ state: 'launcher' }, { mc: mcOf(i + 51), name });
  // „niewidoczny” is for friends: the older launcher of this player sends its Znajomi an empty word, and the team sees them all the same
  const shy = sessions.issue({ mc: mcOf(99), name: 'Niewidoczny' }).session;
  assert.equal((await fetch(`${base}/api/launcher/friends`, { method: 'PUT', headers: { 'content-type': 'application/json', 'user-agent': 'Hammer-Launcher/2.0.7 (test)', 'x-hammer-session': shy, 'x-forwarded-for': '10.98.0.2' }, body: JSON.stringify({ me: null }) })).status, 200);
  for (const width of [1366, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Europe/Warsaw', reducedMotion: 'reduce' });
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': `10.98.1.${width % 250}` });
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    fakes.state.user = OWNER;
    await page.goto(`${base}/api/shop/auth/start?next=admin`);
    await openTab(page, 'pulpit');
    await page.locator('#here .here-who').first().waitFor();
    assert.deepEqual(await page.locator('#here-game .here-who b').allTextContents(), [...gamers].sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base' })));
    assert.deepEqual(await page.locator('#here-launcher .here-who b').allTextContents(), ['Ala', 'Gracz_Z_Dlugim_N', 'Niewidoczny', 'Szymon07']);
    assert.equal(await page.locator('#here-game > p').isVisible(), false, 'nobody without a name');
    const tiles = await page.locator('#stats .stat').evaluateAll((all) => all.map((s) => [s.querySelector('b').textContent, s.querySelector('span').textContent]));
    assert.ok(tiles.some(([n, what]) => n === '6' && what === 'gra teraz w Minecrafta'), JSON.stringify(tiles));
    assert.ok(tiles.some(([n, what]) => n === '4' && what === 'ma otwarty launcher'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    if (process.env.HERE_SHOTS) {
      await page.locator('#here').scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${process.env.HERE_SHOTS}/kto-online-${width}.png` });
      await page.locator('#here').screenshot({ path: `${process.env.HERE_SHOTS}/kto-online-karta-${width}.png` });
    }
    // somebody closes the launcher: the next look does not show them
    await here({ state: 'gone' }, { mc: mcOf(51), name: 'Ala' });
    await page.locator('#here-refresh').click();
    await page.waitForFunction(() => document.querySelectorAll('#here-launcher .here-who').length === 3);
    await here({ state: 'launcher' }, { mc: mcOf(51), name: 'Ala' });
    await page.locator('#here-game .here-who', { hasText: 'Kamyk' }).click();
    await page.waitForFunction(() => location.hash === '#gracz' && document.querySelector('#things-player-nick').value === 'Kamyk');
    assert.deepEqual(problems, []);
    await context.close();
  }
});

test('the privacy page says it: how often, how long, who sees it, and that „niewidoczny” is for friends only', () => {
  const page = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', 'pages', 'prywatnosc.html'), 'utf8').replace(/&nbsp;/g, ' ');
  const line = /<li><b>Kto jest online<\/b>[^]*?<\/li>/.exec(page)?.[0] ?? '';
  const { EVERY } = require('../../hammer-launcher/src/main/herenow');
  assert.ok(line.includes(`co ${EVERY / 60_000} minuty`) && line.includes(`przez ${herenow.HERE_MS / 60_000} minut`), line);
  assert.match(line, /Widzi to tylko nasz zespół/);
  assert.match(line, /Tryb niewidoczny \(zakładka Znajomi\) ukrywa Cię przed znajomymi, ale nie przed naszym zespołem/);
  const launcher = fs.readFileSync(require('node:path').join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer', 'views', 'friends.js'), 'utf8');
  assert.ok(launcher.includes('Zespół Hammer Launchera dalej widzi, kto jest online.'), 'the switch in the launcher says the same');
});
