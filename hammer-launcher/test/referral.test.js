'use strict';

// „Zaproś znajomego”: right after a Microsoft sign-in the launcher tells the website (POST /welcome with the account's
// Minecraft sign-in), so the friend who invited this player gets 1 day of Hammer+. From another network than the
// download the website answers with a ticket – the Hammer+ card then offers „Potwierdź” on the website.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServices } = require('../src/main/services');
const { createReferral, ticketEnd, findDownloadKey, keyOfName } = require('../src/main/referral');
const { createShopApi } = require('../src/main/shopapi');
const { tmpDir } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const DRUGI = { id: 'fedcba9876543210fedcba9876543210', name: 'Drugi' };
const BASE = 'https://hammerclient.com/api/launcher';
const NOW = 1_800_000_000_000; // ms
const DAY_MS = 86_400_000;
/** A ticket like the website's: base64url JSON { mc, n, e } . a 43-character signature. */
const ticketOf = (e = NOW / 1000 + 7 * 86_400) => `${Buffer.from(JSON.stringify({ mc: GRACZ.id, n: GRACZ.name, e })).toString('base64url')}.${'s'.repeat(43)}`;

function setup({ answer = () => ({ counted: true }), accounts = [GRACZ], selected = GRACZ.id } = {}) {
  const root = tmpDir();
  const asked = [];
  let clock = NOW;
  const fetchFn = async (url, init = {}) => {
    if (String(url) === `${BASE}/welcome`) {
      asked.push({ method: init.method, token: init.headers?.['x-minecraft-token'] ?? null, auth: init.headers?.authorization ?? null });
      const body = answer(init.headers?.['x-minecraft-token']);
      if (body instanceof Error) throw body;
      return new Response(JSON.stringify(body), { status: body.status ?? 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ error: 'nie ma' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', server: { address: '' } },
    accounts: { list: () => accounts, launchAuth: async (id) => ({ id, name: 'x', accessToken: `mc-token-${id.slice(0, 4)}` }) },
    fetchFn,
    now: () => clock,
  });
  s.settings.set({ selectedAccount: selected });
  return { s, root, asked, tick: (ms) => (clock += ms) };
}

test('a sign-in from the network of the download: told once, with the Minecraft sign-in only – no card line', async () => {
  const { s, root, asked } = setup();
  assert.equal(await s.referral.signedIn(GRACZ.id), 'counted');
  assert.deepEqual(asked, [{ method: 'POST', token: 'mc-token-0123', auth: null }], 'the sign-in token in its own header, never a Hammer+ code');
  assert.deepEqual(s.referral.status(), { confirm: false });
  // Final: the same account signing in again, a start, a check – nothing is asked again.
  await s.referral.signedIn(GRACZ.id);
  await s.referral.retry();
  assert.equal(asked.length, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'welcome.json'), 'utf8'));
  assert.deepEqual(saved, { accounts: { [GRACZ.id]: { at: NOW, state: 'counted' } } }, 'only the account id and the answer – never the token');
});

test('another network: a ticket → „Potwierdź” opens the website\'s page; „Sprawdź” asks again and the line goes when it counted', async () => {
  let counted = false;
  const ticket = ticketOf();
  const { s, asked, tick } = setup({ answer: () => (counted ? { counted: true } : { counted: false, ticket }) });
  assert.equal(await s.referral.signedIn(GRACZ.id), 'ticket');
  assert.deepEqual(s.referral.status(), { confirm: true, opened: false });
  // Not opened yet: a start does not ask again (the answer would be the same).
  await s.referral.retry();
  assert.equal(asked.length, 1);
  // „Potwierdź”: the page with the ticket (on both kinds of website the /launcher/polecaj address leads there).
  assert.equal(s.referral.confirm(), `https://hammerclient.com/launcher/polecaj?potwierdz=${encodeURIComponent(ticket)}`);
  assert.deepEqual(s.referral.status(), { confirm: true, opened: true });
  // „Sprawdź” before it was confirmed on the page: still there.
  assert.deepEqual(await s.referral.check(), { confirm: true, opened: true });
  assert.equal(asked.length, 2);
  // Confirmed on the page → the next check (or a start) hears it counted – the line goes.
  counted = true;
  tick(60_000);
  assert.deepEqual(await s.referral.check(), { confirm: false });
  assert.equal(s.referral.confirm(), null);
});

test('a ticket works 7 days – then the line goes by itself; another selected account has its own state', async () => {
  const { s, tick } = setup({ answer: () => ({ counted: false, ticket: ticketOf(NOW / 1000 + 30 * 86_400) }), accounts: [GRACZ, DRUGI] });
  await s.referral.signedIn(GRACZ.id);
  assert.equal(s.referral.status().confirm, true);
  s.settings.set({ selectedAccount: DRUGI.id });
  assert.deepEqual(s.referral.status(), { confirm: false }, 'the other account was never signed in here');
  s.settings.set({ selectedAccount: GRACZ.id });
  tick(7 * DAY_MS - 1000);
  assert.equal(s.referral.status().confirm, true);
  tick(2000);
  assert.deepEqual(s.referral.status(), { confirm: false }, 'never longer than 7 days, whatever the ticket says');
});

test('offline at the sign-in (or an older website): tried again at the next start, for 7 days – nothing ever throws', async () => {
  let mode = 'offline';
  const { s, asked, tick } = setup({ answer: () => (mode === 'offline' ? new TypeError('fetch failed') : mode === 'old' ? { error: 'Nie znaleziono', status: 404 } : { counted: true }) });
  assert.equal(await s.referral.signedIn(GRACZ.id), null);
  mode = 'old';
  await s.referral.retry();
  assert.equal(asked.length, 2);
  mode = 'online';
  await s.referral.retry();
  assert.equal(asked.length, 3);
  await s.referral.retry();
  assert.equal(asked.length, 3, 'answered – not asked again');
  // A sign-in the website never heard of within 7 days is let go.
  const late = setup({ answer: () => new TypeError('fetch failed') });
  await late.s.referral.signedIn(GRACZ.id);
  late.tick(7 * DAY_MS + 1);
  await late.s.referral.retry();
  assert.equal(late.asked.length, 1);
  void tick;
});

test('accounts signed in before this version are not told; a sign-in that cannot be refreshed is tried later', async () => {
  const root = tmpDir();
  const asked = [];
  const shop = { welcome: async (token) => (asked.push(token), { counted: true }) };
  let failing = true;
  const accounts = { launchAuth: async (id) => (failing ? Promise.reject(new Error('Sesja wygasła')) : { id, accessToken: 'tok' }) };
  const r = createReferral({ file: path.join(root, 'welcome.json'), accounts, shop, website: 'https://hammerclient.com', now: () => NOW });
  await r.retry([DRUGI.id]); // here before: never signed in on this version
  assert.deepEqual(asked, []);
  assert.equal(await r.signedIn(`${GRACZ.id.slice(0, 8)}-${GRACZ.id.slice(8, 12)}-${GRACZ.id.slice(12, 16)}-${GRACZ.id.slice(16, 20)}-${GRACZ.id.slice(20)}`), null, 'a UUID with dashes is the same account');
  failing = false;
  await r.retry([GRACZ.id]);
  assert.deepEqual(asked, ['tok']);
  // Without an https website there is nothing to confirm on.
  const plain = createReferral({ file: path.join(root, 'w2.json'), accounts, shop: { welcome: async () => ({ counted: false, ticket: ticketOf() }) }, website: 'http://example.com', now: () => NOW });
  await plain.signedIn(GRACZ.id);
  assert.deepEqual(plain.status(GRACZ.id), { confirm: false });
  assert.equal(plain.confirm(GRACZ.id), null);
});

test('the shop API: POST /welcome with the token in X-Minecraft-Token; a refusal says the shop\'s own words', async () => {
  const seen = [];
  const shop = createShopApi({
    config: { website: 'https://hammerclient.com' },
    version: '2.12.0',
    fetchFn: async (url, init) => {
      seen.push([String(url), init.method, init.headers['x-minecraft-token'], init.headers.authorization, init.headers['user-agent']]);
      if (init.headers['x-minecraft-token'] === 'zly') return new Response(JSON.stringify({ error: 'Mojang nie przyjął logowania tego konta – zaloguj się ponownie w launcherze.' }), { status: 401 });
      return new Response(JSON.stringify({ counted: false, ticket: ticketOf() }), { status: 200 });
    },
  });
  assert.deepEqual(await shop.welcome('tok'), { counted: false, ticket: ticketOf() });
  assert.deepEqual(seen[0].slice(0, 4), [`${BASE}/welcome`, 'POST', 'tok', undefined]);
  assert.match(seen[0][4], /^Hammer-Launcher\/2\.12\.0/);
  await assert.rejects(shop.welcome('zly'), /Mojang nie przyjął logowania/);
  assert.equal(ticketEnd(ticketOf(123)), 123_000);
  assert.equal(ticketEnd('nie-bilet'), null);
});

test('on its own: the key in the installer\'s name goes with the first sign-in only – from the installer\'s note, else Downloads', async () => {
  const root = tmpDir();
  const downloads = path.join(root, 'Pobrane');
  fs.mkdirSync(downloads);
  // The names a browser saves: the website's, a second copy, an older one; anything else is not ours.
  assert.equal(keyOfName('Hammer-Launcher-Setup-1.0.1-hlabc123def456.exe'), 'abc123def456');
  assert.equal(keyOfName('C:\\Users\\x\\Downloads\\Hammer-Launcher-Setup-1.0.1-hlABC123DEF456 (1).exe'), 'abc123def456');
  for (const other of ['Hammer-Launcher-Setup-1.0.1.exe', 'Hammer-Launcher-Setup-1.0.1-hlabc.exe', 'inny-hlabc123def456.exe', '']) assert.equal(keyOfName(other), null, other);
  assert.equal(findDownloadKey({ note: path.join(root, 'installer.txt'), downloads }), null, 'nothing yet');
  fs.writeFileSync(path.join(downloads, 'Hammer-Launcher-Setup-1.0.1-hlaaaaaaaaaaaa.exe'), 'MZ');
  fs.utimesSync(path.join(downloads, 'Hammer-Launcher-Setup-1.0.1-hlaaaaaaaaaaaa.exe'), new Date(Date.now() - 5 * DAY_MS), new Date(Date.now() - 5 * DAY_MS));
  fs.writeFileSync(path.join(downloads, 'Hammer-Launcher-Setup-1.0.1-hlbbbbbbbbbbbb (1).exe'), 'MZ');
  fs.writeFileSync(path.join(downloads, 'Hammer-Launcher-Setup-1.0.1.exe'), 'MZ');
  assert.equal(findDownloadKey({ note: path.join(root, 'installer.txt'), downloads }), 'bbbbbbbbbbbb', 'the newest one in Downloads');
  fs.writeFileSync(path.join(root, 'installer.txt'), 'Hammer-Launcher-Setup-1.0.1-hlcccccccccccc.exe');
  assert.equal(findDownloadKey({ note: path.join(root, 'installer.txt'), downloads }), 'cccccccccccc', 'the installer\'s own note first');
  assert.equal(findDownloadKey({ note: path.join(root, 'nie-ma.txt'), downloads: path.join(root, 'nie-ma') }), null, 'never throws');

  // The first answer gets the key; a ticket's „Sprawdź” later does not need it.
  const sent = [];
  let answer = { counted: false, ticket: ticketOf() };
  const shop = { welcome: async (token, key) => (sent.push([token, key]), answer) };
  const accounts = { launchAuth: async (id) => ({ id, accessToken: 'tok' }) };
  const r = createReferral({ file: path.join(root, 'welcome.json'), accounts, shop, website: 'https://hammerclient.com', now: () => NOW, downloadKey: () => 'cccccccccccc' });
  assert.equal(await r.signedIn(GRACZ.id), 'ticket');
  r.confirm(GRACZ.id);
  answer = { counted: true };
  assert.equal(await r.check(GRACZ.id), 'counted');
  assert.deepEqual(sent, [['tok', 'cccccccccccc'], ['tok', null]]);
  // A lookup that breaks never stops the sign-in from being told.
  const broken = createReferral({ file: path.join(root, 'w3.json'), accounts, shop, website: 'https://hammerclient.com', now: () => NOW, downloadKey: () => { throw new Error('dysk'); } });
  assert.equal(await broken.signedIn(DRUGI.id), 'counted');
  assert.deepEqual(sent.at(-1), ['tok', null]);
});

test('the shop API sends the download key in X-Hammer-Download – only a real key, never a path', async () => {
  const seen = [];
  const shop = createShopApi({
    config: { website: 'https://hammerclient.com' },
    version: '2.13.0',
    fetchFn: async (url, init) => (seen.push(init.headers['x-hammer-download'] ?? null), new Response(JSON.stringify({ counted: true }), { status: 200 })),
  });
  assert.deepEqual(await shop.welcome('tok', 'abc123def456'), { counted: true, ticket: null });
  await shop.welcome('tok', 'C:\\Users\\x\\Downloads\\Hammer-Launcher-Setup-1.0.1-hlabc123def456.exe');
  await shop.welcome('tok');
  assert.deepEqual(seen, ['abc123def456', null, null]);
});
