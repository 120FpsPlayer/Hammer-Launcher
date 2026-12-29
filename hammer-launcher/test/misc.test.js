'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { ping, motdText, varInt, mcString, packet, readVarInt } = require('../src/main/serverping');
const { createInstances, slug } = require('../src/main/instances');
const { createSettings, sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');
const { createPaths } = require('../src/main/paths');
const { createAccounts, createCrypt, loginError } = require('../src/main/accounts');
const { loadNews, BUILT_IN } = require('../src/main/news');
const { loadConfig } = require('../src/main/config');
const { readModsToml } = require('../src/main/jarmeta');
const { neoForgeMinecraft, pickLoaderVersion } = require('../src/main/versions');
const { tmpDir, mockFetch } = require('./helpers');

test('server status: a real Server List Ping exchange with a local fake server', async () => {
  const server = net.createServer((socket) => {
    let got = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      got = Buffer.concat([got, chunk]);
      if (got.includes(Buffer.from([0x01, 0x00]))) {
        const json = JSON.stringify({ version: { name: 'Paper 1.21.1', protocol: 767 }, players: { online: 42, max: 500, sample: [{ name: 'Gracz' }] }, description: { text: '§6HammerShop ', extra: [{ text: '– zapraszamy!' }] } });
        socket.write(packet(0x00, mcString(json)));
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const status = await ping(`127.0.0.1:${server.address().port}`);
  server.close();
  assert.equal(status.online, true);
  assert.deepEqual([status.version, status.players.online, status.players.max, status.players.sample], ['Paper 1.21.1', 42, 500, ['Gracz']]);
  assert.equal(status.motd, 'HammerShop – zapraszamy!');
  // a server that is just starting: it takes the connection and hangs up without a word – the ping must end too
  const silent = net.createServer((s) => s.end());
  await new Promise((r) => silent.listen(0, '127.0.0.1', r));
  assert.equal((await ping(`127.0.0.1:${silent.address().port}`)).online, false);
  silent.close();
  // „Mój serwer” under its own name: DNS leads to playit.gg, and playit.gg knows only its own name for that server
  const heard = [];
  const router = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.once('data', (chunk) => {
      const asked = ['moj-survival.hammerclient.com', '127.0.0.1'].find((name) => chunk.includes(Buffer.from(name)));
      heard.push(asked);
      if (asked !== '127.0.0.1') return socket.destroy();
      return socket.write(packet(0x00, mcString(JSON.stringify({ version: { name: '1.21.4', protocol: 769 }, players: { online: 3, max: 10 }, description: 'Mój survival' }))));
    });
  });
  await new Promise((r) => router.listen(0, '127.0.0.1', r));
  const resolveSrv = async (name) => (assert.equal(name, '_minecraft._tcp.moj-survival.hammerclient.com'), [{ name: '127.0.0.1', port: router.address().port }]);
  try {
    const own = await ping('moj-survival.hammerclient.com', { resolveSrv });
    assert.deepEqual([own.online, own.players.online, heard], [true, 3, ['moj-survival.hammerclient.com', '127.0.0.1']]);
  } finally {
    router.close();
  }
  const offline = await ping('127.0.0.1:1', { timeout: 1000 });
  assert.equal(offline.online, false);
  assert.equal(readVarInt(varInt(300)).value, 300);
  assert.equal(motdText('§aZielony §ltekst'), 'Zielony tekst');
});

test('server status: a DNS that never tells about SRV records does not hold the ping up', async () => {
  const at = Date.now();
  const res = await ping('127.0.0.1', { timeout: 300, srvMs: 50, resolveSrv: () => new Promise(() => {}) }); // (nobody plays on 25565 here – it only has to end)
  assert.equal(typeof res.online, 'boolean');
  assert.ok(Date.now() - at < 2000, `${Date.now() - at} ms`);
});

test('server status: the ping shown is one round trip, like in the game – not the two that connecting and asking take together', async (t) => {
  const TRIP = 80;
  t.mock.method(net, 'createConnection', () => {
    const socket = new (require('node:events').EventEmitter)();
    let sent = 0;
    Object.assign(socket, { setTimeout: () => {}, destroy: () => {}, write: () => (sent += 1) === 2 && setTimeout(() => socket.emit('data', packet(0x00, mcString(JSON.stringify({ version: { name: '26.4.1' }, players: {} })))), TRIP) });
    setTimeout(() => socket.emit('connect'), TRIP);
    return socket;
  });
  const { online, latency } = await ping('10.0.0.1:25565');
  assert.equal(online, true);
  assert.ok(latency >= TRIP - 5 && latency < TRIP * 1.7, `${latency} ms`);
});

test('instances: create (game in Polish), edit (new version = install again), duplicate, remove', async () => {
  const instances = createInstances(createPaths(tmpDir()));
  assert.throws(() => instances.create({ name: 'Bez wersji' }), /Wybierz wersję/);
  const a = instances.create({ name: 'Moja Żółta Instancja', mcVersion: '1.21.1', loader: 'fabric', icon: 'diamond', memoryMb: 6000 });
  assert.equal(a.id, 'moja-zolta-instancja');
  assert.equal(fs.readFileSync(path.join(a.dir, 'options.txt'), 'utf8'), 'lang:pl_pl\nonboardAccessibility:false\n');
  assert.ok(fs.existsSync(path.join(a.dir, 'mods')) && fs.existsSync(path.join(a.dir, 'shaderpacks')));
  instances.patchInternal(a.id, { versionId: 'fabric-loader-x-1.21.1', installedFor: 'k' });
  const same = instances.update(a.id, { name: 'Nowa nazwa' });
  assert.equal(same.versionId, 'fabric-loader-x-1.21.1', 'renaming keeps the install');
  const moved = instances.update(a.id, { mcVersion: '1.20.4', loader: 'neoforge', icon: 'not-an-icon', evil: 1 });
  assert.deepEqual([moved.mcVersion, moved.loader, moved.versionId, moved.icon, moved.evil], ['1.20.4', 'neoforge', null, 'diamond', undefined]);
  const b = instances.create({ name: 'Moja Żółta Instancja', mcVersion: '1.21.1' });
  assert.notEqual(b.id, a.id);
  fs.writeFileSync(path.join(a.dir, 'mods', 'x.jar'), 'x');
  const copy = await instances.duplicate(a.id);
  assert.ok(fs.existsSync(path.join(copy.dir, 'mods', 'x.jar')));
  assert.equal(copy.name, 'Nowa nazwa (kopia)');
  assert.deepEqual([moved.contentFrom, copy.contentFrom], ['1.21.1|fabric', '1.21.1|fabric'], 'the copy knows too that its mods are still those of the old version');
  instances.remove(copy.id);
  assert.equal(instances.list().length, 2);
  assert.equal(slug('Łódź & Kraków!'), 'lodz-krakow');
  assert.equal(instances.get('../../etc'), null, 'ids never escape the folder');
});

test('settings keep only valid values and survive a restart', () => {
  const file = path.join(tmpDir(), 'settings.json');
  const s = createSettings(file);
  s.set({ memoryMb: 999999, jvmPreset: 'zgc', afterLaunch: 'teleport', resolution: { width: 100, height: 99999, fullscreen: 1 }, hacker: true });
  const again = createSettings(file).get();
  assert.deepEqual([again.memoryMb, again.jvmPreset, again.afterLaunch, again.resolution], [65536, 'zgc', 'hide', { width: 640, height: 4320, fullscreen: true }]);
  assert.equal(again.hacker, undefined);
  assert.equal(sanitize({ memoryMb: null }).memoryMb, null);
  assert.equal(DEFAULT_SETTINGS.jvmPreset, 'recommended');
});

test('settings: the tutorial plays once – also for an install from before it existed – and stays seen after a restart', () => {
  assert.equal(DEFAULT_SETTINGS.tutorialDone, false);
  // a settings file written by an older launcher has no such key: that player gets the tour too
  const file = path.join(tmpDir(), 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ settingsVersion: 2, memoryMb: 4096, newsSeenAt: 5 }));
  const s = createSettings(file);
  assert.equal(s.get().tutorialDone, false);
  assert.equal(s.set({ tutorialDone: true }).tutorialDone, true); // finished or skipped
  assert.equal(createSettings(file).get().tutorialDone, true);
  assert.equal(createSettings(file).get().memoryMb, 4096);
  // „Pokaż samouczek” sets it back; anything else is read as a plain yes / no
  assert.equal(createSettings(file).set({ tutorialDone: false }).tutorialDone, false);
  assert.equal(sanitize({ tutorialDone: 'tak' }).tutorialDone, true);
  assert.equal(sanitize({ tutorialDone: 0 }, { ...DEFAULT_SETTINGS, tutorialDone: true }).tutorialDone, false);
  assert.equal(sanitize({ memoryMb: 2048 }, { ...DEFAULT_SETTINGS, tutorialDone: true }).tutorialDone, true);
});

test('settings: the tutorial shows once more for everybody after the launcher was rebuilt – a player who saw the old one is told what changed', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'settings.json');
  // seen with a launcher before (the first tour or the longer one): it comes back once, its first card says why
  for (const settingsVersion of [2, 3]) {
    fs.writeFileSync(file, JSON.stringify({ settingsVersion, tutorialDone: true, memoryMb: 4096 }));
    assert.deepEqual([createSettings(file).get().tutorialDone, createSettings(file).get().tutorialAgain], [false, true], `version ${settingsVersion}`);
  }
  // (closed before the tour was seen: the next start still waits for it)
  const s = createSettings(file);
  assert.equal(s.get().tutorialDone, false);
  s.set({ tutorialDone: true, tutorialAgain: false }); // finished or skipped
  const after = createSettings(file).get();
  assert.deepEqual([after.tutorialDone, after.tutorialAgain, after.memoryMb], [true, false, 4096], 'seen – not again');
  // never seen (or a file from before the tour): the tour as for a new player
  fs.writeFileSync(file, JSON.stringify({ settingsVersion: 2, tutorialDone: false }));
  assert.deepEqual([createSettings(file).get().tutorialDone, createSettings(file).get().tutorialAgain], [false, false]);
  fs.writeFileSync(file, JSON.stringify({ memoryMb: 2048 }));
  assert.deepEqual([createSettings(file).get().tutorialDone, createSettings(file).get().tutorialAgain], [false, false]);
  assert.equal(DEFAULT_SETTINGS.tutorialAgain, false);
  assert.equal(sanitize({ tutorialAgain: 1 }).tutorialAgain, true);
});

class FakeAuth {
  constructor(prompt) {
    this.prompt = prompt;
    FakeAuth.made.push(prompt);
  }
  async launch() {
    if (FakeAuth.fail) throw FakeAuth.fail;
    return FakeAuth.xbox('refresh-1', 'mc-token-1');
  }
  async refresh(token) {
    FakeAuth.refreshed.push(token);
    if (FakeAuth.refreshFail) throw FakeAuth.refreshFail;
    return FakeAuth.xbox('refresh-2', 'mc-token-2');
  }
  static xbox(refresh, mcToken) {
    return { save: () => refresh, getMinecraft: async () => ({ mcToken, exp: Date.now() + 3600e3, xuid: '1', profile: FakeAuth.profile }) };
  }
}
FakeAuth.made = [];
FakeAuth.refreshed = [];
FakeAuth.profile = { id: 'uuid-1', name: 'Gracz', skins: [{ state: 'ACTIVE', url: 'https://textures.minecraft.net/texture/abc', variant: 'SLIM' }] };

test('accounts: login stores encrypted tokens, the game token is reused and refreshed, refusals in Polish', async () => {
  let key = null;
  const crypt = createCrypt({ keyFile: 'k', readKey: () => key, writeKey: (f, k) => (key = k) });
  const file = path.join(tmpDir(), 'accounts.json');
  const accounts = createAccounts({ file, crypt, config: { microsoft: { clientId: '' } }, AuthClass: FakeAuth });
  const acc = await accounts.login();
  assert.deepEqual([acc.id, acc.name, acc.skinUrl, acc.skinVariant], ['uuid-1', 'Gracz', 'https://textures.minecraft.net/texture/abc', 'SLIM']);
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('refresh-1') && !raw.includes('mc-token-1'), 'no tokens in plain text');
  assert.deepEqual(await accounts.launchAuth('uuid-1'), { id: 'uuid-1', name: 'Gracz', accessToken: 'mc-token-1' });
  assert.deepEqual(FakeAuth.refreshed, []);
  const data = JSON.parse(raw);
  data.accounts[0].exp = Date.now() - 1;
  fs.writeFileSync(file, JSON.stringify(data));
  const reloaded = createAccounts({ file, crypt, AuthClass: FakeAuth });
  assert.equal((await reloaded.launchAuth('uuid-1')).accessToken, 'mc-token-2');
  assert.deepEqual(FakeAuth.refreshed, ['refresh-1']);
  const d2 = JSON.parse(fs.readFileSync(file, 'utf8'));
  d2.accounts[0].exp = 0;
  fs.writeFileSync(file, JSON.stringify(d2));
  const expired = createAccounts({ file, crypt, AuthClass: FakeAuth });
  // No internet, or Xbox Live busy for a moment: the login still holds – no new sign-in is demanded.
  FakeAuth.refreshFail = new TypeError('fetch failed');
  await assert.rejects(expired.launchAuth('uuid-1'), /sprawdź internet/);
  FakeAuth.refreshFail = { ts: 'error.auth.xboxLive' };
  await assert.rejects(expired.launchAuth('uuid-1'), /Nie udało się połączyć z Xbox Live/);
  assert.equal(expired.list()[0].needsLogin, false);
  // Microsoft takes the connection and never answers: after the time limit it is „no connection”, not a wait for ever.
  FakeAuth.refreshFail = null;
  const real = FakeAuth.prototype.refresh;
  FakeAuth.prototype.refresh = () => new Promise(() => {});
  const stalled = createAccounts({ file, crypt, AuthClass: FakeAuth, timeoutMs: 30 });
  const asked = Date.now();
  await assert.rejects(stalled.launchAuth('uuid-1'), /sprawdź internet/);
  assert.ok(Date.now() - asked < 2000);
  assert.equal(stalled.list()[0].needsLogin, false, 'the stored sign-in is kept');
  FakeAuth.prototype.refresh = real;
  // Microsoft refuses the stored login (it was revoked, the password changed): only then a new sign-in.
  FakeAuth.refreshFail = { ts: 'error.auth.microsoft' };
  await assert.rejects(expired.launchAuth('uuid-1'), /wygasła – zaloguj się ponownie/);
  assert.equal(expired.list()[0].needsLogin, true);
  FakeAuth.refreshFail = null;
  FakeAuth.fail = 'error.gui.closed';
  await assert.rejects(accounts.login(), /Okno logowania zostało zamknięte/);
  FakeAuth.fail = null;
  FakeAuth.profile = { id: 'demo', demo: true };
  await assert.rejects(accounts.login(), /nie ma kupionego Minecraft/);
  assert.equal(loginError({ ts: 'error.auth.xsts.child' }).startsWith('To konto dziecka'), true);
  await assert.rejects(createAccounts({ file: path.join(tmpDir(), 'a.json'), crypt, AuthClass: FakeAuth }).launchAuth(null), /Zaloguj się kontem Microsoft/);
  assert.equal(FakeAuth.made[0], 'select_account', 'without an own Azure app: the standard login');
  createAccounts({ file, crypt, config: { microsoft: { clientId: 'my-app' } }, AuthClass: FakeAuth });
});

test('accounts: many questions at once for an expired token – one sign-in at Microsoft, one answer for all', async () => {
  let asked = 0;
  class SlowAuth {
    async refresh() {
      asked += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { getMinecraft: async () => ({ mcToken: `mc-token-${asked}`, profile: { id: 'uuid-1', name: 'Gracz' }, exp: Date.now() + 3600_000 }), save: () => `refresh-${asked}` };
    }
  }
  const file = path.join(tmpDir(), 'accounts.json');
  const crypt = { encrypt: (text) => `!${text}`, decrypt: (text) => text.slice(1) };
  fs.writeFileSync(file, JSON.stringify({ accounts: [{ id: 'uuid-1', name: 'Gracz', refresh: '!refresh-0', token: '!old', exp: 1 }] }));
  const accounts = createAccounts({ file, crypt, AuthClass: SlowAuth });
  const got = await Promise.all([accounts.launchAuth('uuid-1'), accounts.launchAuth('uuid-1', { force: true }), accounts.launchAuth(null), accounts.launchAuth('uuid-1')]);
  assert.deepEqual([asked, got.map((a) => a.accessToken)], [1, Array(4).fill('mc-token-1')]);
  assert.equal((await accounts.launchAuth('uuid-1', { force: true })).accessToken, 'mc-token-2', 'a refresh that is over does not answer the next one');
});

test('news: the config list (only https links) or the built-in tips; config defaults', async () => {
  assert.equal(await loadNews(''), BUILT_IN);
  const fetchFn = mockFetch([{ match: /news/, json: [{ title: 'Nowa paczka!', body: 'Opis', url: 'javascript:alert(1)', image: 'https://cdn.example/x.png' }] }]);
  const [item] = await loadNews('https://hammershop.pl/news.json', { fetchFn });
  assert.deepEqual([item.title, item.url, item.image], ['Nowa paczka!', null, 'https://cdn.example/x.png']);
  assert.equal(await loadNews('https://x', { fetchFn: async () => { throw new Error('offline'); } }), BUILT_IN);
  const cfg = loadConfig(path.join(tmpDir(), 'missing.json'));
  assert.equal(cfg.brand, 'HammerShop');
  assert.equal(cfg.defaultInstance.loader, 'fabric');
});

test('versions: NeoForge → Minecraft mapping and the default loader version', () => {
  assert.equal(neoForgeMinecraft('21.1.77'), '1.21.1');
  assert.equal(neoForgeMinecraft('21.0.10-beta'), '1.21');
  assert.equal(neoForgeMinecraft('26.1.0.5'), '26.1');
  assert.equal(pickLoaderVersion([{ version: 'b', stable: false }, { version: 'a', stable: true }]), 'a');
  assert.equal(pickLoaderVersion([{ version: 'x', stable: true }, { version: 'r', recommended: true }]), 'r');
  assert.equal(pickLoaderVersion([]), null);
  const toml = readModsToml("modLoader=\"javafml\"\n[[mods]]\nmodId=\"create\"\nversion=\"0.5.1\"\ndisplayName=\"Create\"\ndescription='''\nBuilding tools\n'''\n[[dependencies.create]]\nmodId=\"forge\"");
  assert.deepEqual([toml.modId, toml.version, toml.displayName], ['create', '0.5.1', 'Create']);
});

test('settings: the accent colour is one of the known ones; instances keep their own process priority', async () => {
  const { ACCENTS } = require('../src/main/settings');
  assert.deepEqual(ACCENTS, ['orange', 'gold', 'red', 'blue', 'green', 'purple']);
  assert.equal(DEFAULT_SETTINGS.accent, 'orange');
  const file = path.join(tmpDir(), 'settings.json');
  const s = createSettings(file);
  assert.equal(s.set({ accent: 'blue' }).accent, 'blue');
  assert.equal(s.set({ accent: 'url(javascript:alert(1))' }).accent, 'blue', 'anything else is ignored');
  assert.equal(createSettings(file).get().accent, 'blue');
  const instances = createInstances(createPaths(tmpDir()));
  const a = instances.create({ name: 'A', mcVersion: '1.21.1' });
  assert.equal(a.processPriority, undefined, 'new instances follow the launcher setting');
  assert.equal(instances.update(a.id, { processPriority: 'high' }).processPriority, 'high');
  assert.equal(instances.update(a.id, { processPriority: 'realtime' }).processPriority, null);
  assert.equal(instances.update(a.id, { processPriority: '' }).processPriority, null);
  assert.equal((await instances.duplicate(instances.update(a.id, { processPriority: 'normal' }).id)).processPriority, 'normal');
});

test('accounts: the skin shown in the launcher can be updated, a forced refresh skips the stored token', async () => {
  let key = null;
  const crypt = createCrypt({ keyFile: 'k', readKey: () => key, writeKey: (f, k) => (key = k) });
  FakeAuth.profile = { id: 'uuid-1', name: 'Gracz', skins: [] };
  FakeAuth.refreshed.length = 0;
  const file = path.join(tmpDir(), 'accounts.json');
  const accounts = createAccounts({ file, crypt, AuthClass: FakeAuth });
  await accounts.login();
  assert.equal((await accounts.launchAuth('uuid-1')).accessToken, 'mc-token-1');
  assert.equal((await accounts.launchAuth('uuid-1', { force: true })).accessToken, 'mc-token-2');
  assert.deepEqual(FakeAuth.refreshed, ['refresh-1']);
  assert.equal((await accounts.launchAuth('uuid-1')).accessToken, 'mc-token-2', 'the fresh token is stored');
  const changed = accounts.setSkin('uuid-1', { skinUrl: 'http://textures.minecraft.net/texture/abc', skinVariant: 'slim' });
  assert.deepEqual([changed.skinUrl, changed.skinVariant], ['https://textures.minecraft.net/texture/abc', 'SLIM']);
  assert.deepEqual([createAccounts({ file, crypt, AuthClass: FakeAuth }).list()[0].skinUrl, accounts.setSkin('uuid-1').skinUrl, accounts.setSkin('nie-ma', {})], ['https://textures.minecraft.net/texture/abc', null, null]);
});
