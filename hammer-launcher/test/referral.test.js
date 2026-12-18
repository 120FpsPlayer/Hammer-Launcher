'use strict';

// „Zaproś znajomego”: right after a Microsoft sign-in the launcher tells the website (POST /welcome with the account's
// Minecraft sign-in), so the friend who invited this player gets 1 day of Hammer+. Nothing to confirm: with the
// installer's download key and the Discord app's account, and asked again by itself while nothing matched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServices } = require('../src/main/services');
const { createReferral, findDownloadKey, keyOfName } = require('../src/main/referral');
const { createShopApi } = require('../src/main/shopapi');
const { tmpDir } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const DRUGI = { id: 'fedcba9876543210fedcba9876543210', name: 'Drugi' };
const BASE = 'https://hammerclient.com/api/launcher';
const NOW = 1_800_000_000_000; // ms
const DAY_MS = 86_400_000;
/** A ticket like the website's: base64url JSON { mc, n, e } . a 43-character signature. */
const ticketOf = (e = NOW / 1000 + 7 * 86_400) => `${Buffer.from(JSON.stringify({ mc: GRACZ.id, n: GRACZ.name, e })).toString('base64url')}.${'s'.repeat(43)}`;

function setup({ answer = () => ({ counted: true }), accounts = [GRACZ], selected = GRACZ.id, discord = () => null } = {}) {
  const root = tmpDir();
  const asked = [];
  let clock = NOW;
  const fetchFn = async (url, init = {}) => {
    if (String(url) === `${BASE}/welcome`) {
      asked.push({ method: init.method, token: init.headers?.['x-minecraft-token'] ?? null, auth: init.headers?.authorization ?? null, ...(init.headers?.['x-discord-user'] && { discord: init.headers['x-discord-user'] }) });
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
    presence: { whoami: async () => (discord() ? { id: discord(), name: 'Kumpel' } : null), set: async () => true, clear: async () => null },
    now: () => clock,
  });
  s.settings.set({ selectedAccount: selected });
  return { s, root, asked, tick: (ms) => (clock += ms) };
}

test('a sign-in from the network of the download: told once, with the Minecraft sign-in only', async () => {
  const { s, root, asked } = setup();
  assert.equal(await s.referral.signedIn(GRACZ.id), 'counted');
  assert.deepEqual(asked, [{ method: 'POST', token: 'mc-token-0123', auth: null }], 'the sign-in token in its own header, never a Hammer+ code');
  // Final: the same account signing in again, a start, a look – nothing is asked again.
  await s.referral.signedIn(GRACZ.id);
  await s.referral.retry();
  await s.referral.watch();
  assert.equal(asked.length, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'welcome.json'), 'utf8'));
  assert.deepEqual(saved, { accounts: { [GRACZ.id]: { at: NOW, state: 'counted' } } }, 'only the account id and the answer – never the token');
});

test('nothing matched: no „Potwierdź” – asked again at every start and when the Discord app names a new account, for 7 days', async () => {
  let counted = false;
  let me = null;
  const { s, asked, tick } = setup({ answer: () => (counted ? { counted: true } : { counted: false, ticket: 'stary.bilet' }), discord: () => me });
  assert.equal(await s.referral.signedIn(GRACZ.id), 'ticket');
  assert.deepEqual(asked, [{ method: 'POST', token: 'mc-token-0123', auth: null }], 'no Discord app yet');
  assert.equal(s.referral.status, undefined, 'nothing for the card to show – no confirm, no check');
  // A look while nothing is new: nothing is sent.
  await s.referral.watch();
  assert.equal(asked.length, 1);
  // The Discord app comes up: asked once with its account; the same account again → nothing more.
  me = '200000000000000012';
  await s.referral.watch();
  assert.deepEqual(asked.at(-1), { method: 'POST', token: 'mc-token-0123', auth: null, discord: '200000000000000012' });
  await s.referral.watch();
  assert.equal(asked.length, 2);
  // A start asks again (another network now, the installer found after all) – with the Discord account it knows.
  tick(DAY_MS);
  await s.referral.retry();
  assert.equal(asked.length, 3);
  // Another Discord account in the app → asked; it counted → final.
  me = '200000000000000013';
  counted = true;
  assert.equal(await s.referral.watch(), undefined);
  assert.deepEqual(asked.at(-1).discord, '200000000000000013');
  me = '200000000000000014';
  await s.referral.watch();
  await s.referral.retry();
  assert.equal(asked.length, 4, 'counted – never asked again');
});

test('7 days from the sign-in, then it is let go; another account on the launcher has its own state', async () => {
  let me = '200000000000000012';
  const { s, asked, tick } = setup({ answer: () => ({ counted: false, ticket: 'stary.bilet' }), accounts: [GRACZ, DRUGI], discord: () => me });
  await s.referral.signedIn(GRACZ.id);
  assert.equal(asked.length, 1);
  await s.referral.retry();
  assert.equal(asked.length, 2, 'only GRACZ – DRUGI was never signed in here');
  tick(7 * DAY_MS - 1000);
  me = '200000000000000013';
  await s.referral.watch();
  assert.equal(asked.length, 3);
  tick(2000);
  me = '200000000000000014';
  await s.referral.watch();
  await s.referral.retry();
  assert.equal(asked.length, 3, 'past 7 days: let go');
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
  const r = createReferral({ file: path.join(root, 'welcome.json'), accounts, shop, now: () => NOW });
  await r.retry([DRUGI.id]); // here before: never signed in on this version
  assert.deepEqual(asked, []);
  assert.equal(await r.signedIn(`${GRACZ.id.slice(0, 8)}-${GRACZ.id.slice(8, 12)}-${GRACZ.id.slice(12, 16)}-${GRACZ.id.slice(16, 20)}-${GRACZ.id.slice(20)}`), null, 'a UUID with dashes is the same account');
  failing = false;
  await r.retry([GRACZ.id]);
  assert.deepEqual(asked, ['tok']);
  // A welcome.json of 2.0.1 with a ticket waiting for „Potwierdź”: simply asked again, the ticket is not kept.
  fs.writeFileSync(path.join(root, 'w2.json'), JSON.stringify({ accounts: { [DRUGI.id]: { at: NOW - DAY_MS, state: 'ticket', ticket: ticketOf(), until: NOW + DAY_MS, opened: NOW - 5000 } } }));
  const old = createReferral({ file: path.join(root, 'w2.json'), accounts, shop: { welcome: async () => ({ counted: false, ticket: ticketOf() }) }, now: () => NOW });
  assert.equal(await old.retry([DRUGI.id]), undefined);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'w2.json'), 'utf8')), { accounts: { [DRUGI.id]: { at: NOW - DAY_MS, state: 'ticket' } } });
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

  // Every ask carries the key and the Discord app's account (a key found later, a Discord app started later).
  const sent = [];
  let answer = { counted: false, ticket: ticketOf() };
  let me = null;
  const shop = { welcome: async (token, key, discord) => (sent.push([token, key, discord]), answer) };
  const accounts = { launchAuth: async (id) => ({ id, accessToken: 'tok' }) };
  const r = createReferral({ file: path.join(root, 'welcome.json'), accounts, shop, now: () => NOW, downloadKey: () => 'cccccccccccc', discordId: async () => me });
  assert.equal(await r.signedIn(GRACZ.id), 'ticket');
  me = '200000000000000012';
  answer = { counted: true };
  await r.watch([GRACZ.id]);
  assert.deepEqual(sent, [['tok', 'cccccccccccc', null], ['tok', 'cccccccccccc', '200000000000000012']]);
  // Lookups that break (no disk, no Discord, a made-up id) never stop the sign-in from being told.
  const broken = createReferral({ file: path.join(root, 'w3.json'), accounts, shop, now: () => NOW, downloadKey: () => { throw new Error('dysk'); }, discordId: async () => { throw new Error('discord'); } });
  assert.equal(await broken.signedIn(DRUGI.id), 'counted');
  assert.deepEqual(sent.at(-1), ['tok', null, null]);
  const odd = createReferral({ file: path.join(root, 'w4.json'), accounts, shop, now: () => NOW, discordId: async () => '../x' });
  await odd.signedIn(GRACZ.id);
  assert.deepEqual(sent.at(-1), ['tok', null, null]);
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

test('the shop API sends the Discord app\'s account in X-Discord-User – only a Discord ID', async () => {
  const seen = [];
  const shop = createShopApi({
    config: { website: 'https://hammerclient.com' },
    version: '2.0.2',
    fetchFn: async (url, init) => (seen.push(init.headers['x-discord-user'] ?? null), new Response(JSON.stringify({ counted: true }), { status: 200 })),
  });
  await shop.welcome('tok', null, '200000000000000012');
  await shop.welcome('tok', null, '12; DROP');
  await shop.welcome('tok', null, null);
  assert.deepEqual(seen, ['200000000000000012', null, null]);
});
