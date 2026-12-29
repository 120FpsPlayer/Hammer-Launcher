'use strict';

// The website's own database (data/web.json) and the small helpers every request goes through.
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const db = require('../src/lib/db');
const store = require('../src/web/store');
const { createWebServer } = require('../src/web/server');

test('a write that fails (full disk, no permission) does not take the bot down: it is logged and tried again', async () => {
  store.load();
  const file = path.join(db.dataDir, 'web.json');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(tmp, { recursive: true }); // a folder where the temporary file goes – writing it fails
  const crashes = [];
  const onCrash = (err) => crashes.push(err);
  process.on('uncaughtException', onCrash);
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    store.upsertUser({ id: '700000000000000001', username: 'zapis', global_name: 'Zapis', avatar: null });
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(crashes, []);
    assert.ok(warned.some((w) => /Nie udało się zapisać bazy strony/.test(w)), warned.join('\n'));
    fs.rmSync(tmp, { recursive: true, force: true }); // the disk is fine again
    await new Promise((r) => setTimeout(r, 2500));
    assert.ok(JSON.parse(fs.readFileSync(file, 'utf8')).users['700000000000000001'], 'written once it could be');
  } finally {
    console.warn = warn;
    process.off('uncaughtException', onCrash);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('a broken cookie of another page on the domain breaks nothing; the client address comes from Cloudflare or the own proxy', async () => {
  const site = createWebServer({});
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  const base = `http://127.0.0.1:${site.address().port}`;
  try {
    const res = await realFetch(`${base}/api/shop/session`, { headers: { cookie: 'inna=100%; hs_sid=x%zz' } });
    assert.equal(res.status, 200);
    // 120 launcher calls a minute per address: a made-up first X-Forwarded-For entry does not make a new address.
    let limited = 0;
    for (let i = 0; i < 130; i += 1) {
      const r = await realFetch(`${base}/api/launcher/health`, { headers: { 'x-forwarded-for': `1.2.3.${i}, 10.0.0.9` } });
      if (r.status === 429) limited += 1;
    }
    assert.ok(limited > 0, 'the proxy-added entry counts');
    // Behind Cloudflare its own header names the visitor.
    const cf = await realFetch(`${base}/api/launcher/health`, { headers: { 'x-forwarded-for': '10.0.0.9', 'cf-connecting-ip': '203.0.113.7' } });
    assert.equal(cf.status, 200, 'another visitor – another limit');
  } finally {
    site.close();
  }
});

test('a damaged web.json does not keep the site from starting: it is put aside and the copy from the last good start is used', async () => {
  const file = path.join(db.dataDir, 'web.json');
  store.load();
  store.upsertUser({ id: '700000000000000002', username: 'kopia', global_name: 'Kopia', avatar: null });
  store.flush();
  store.load(); // a start that reads the file fine keeps a spare copy of it
  assert.ok(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).users['700000000000000002']);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(0, 40)); // cut off mid-write

  const error = console.error;
  const said = [];
  console.error = (...a) => said.push(a.join(' '));
  try {
    store.load();
    assert.ok(store.siteUserExists('700000000000000002'), 'the accounts from the last good start are back');
    assert.match(said.join('\n'), /web\.json .* jest uszkodzony.*startuje z ostatniej dobrej kopii/s);
    const aside = fs.readdirSync(db.dataDir).filter((f) => f.startsWith('web.json.broken-'));
    assert.equal(aside.length, 1, 'the damaged file is kept for a look');

    // No spare copy either: the site starts empty and says so – it never throws.
    fs.rmSync(`${file}.bak`);
    fs.writeFileSync(file, '{"users":');
    said.length = 0;
    store.load();
    assert.equal(store.siteUserExists('700000000000000002'), false);
    assert.match(said.join('\n'), /strona startuje pusta/);
  } finally {
    console.error = error;
    for (const f of fs.readdirSync(db.dataDir)) if (f.startsWith('web.json')) fs.rmSync(path.join(db.dataDir, f), { force: true });
    store.load();
  }
});

test('db.json: a change still waiting for its write is on the disk when the process ends by itself (a „Wdróż” that restarts, a crash)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hammershop-exit-'));
  const child = (last) =>
    require('node:child_process').spawnSync(process.execPath, ['-e', `const db = require('./src/lib/db'); db.load(); db.guild('1').plusCodes.push({ id: '${last}' }); db.save(); ${last === 'crash' ? "setImmediate(() => { throw new Error('padł'); });" : 'process.exit(0);'}`], {
      cwd: path.join(__dirname, '..'), env: { ...process.env, HS_DATA_DIR: dir, HS_NO_DOTENV: '1' },
    });
  try {
    child('exit');
    child('crash');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8')).guilds['1'].plusCodes.map((c) => c.id), ['exit', 'crash']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('db.json: a write that failed is tried again by itself, without waiting for the next change', (t) => {
  const db = require('../src/lib/db');
  db.flush();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const said = t.mock.method(console, 'error', () => {});
  const rename = t.mock.method(fs, 'renameSync', () => {
    throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  });
  db.guild('77').counter = 41;
  db.save();
  t.mock.timers.tick(500);
  assert.equal(rename.mock.callCount(), 1);
  assert.equal(said.mock.callCount(), 1);
  rename.mock.restore();
  t.mock.timers.tick(15_000);
  assert.equal(JSON.parse(fs.readFileSync(path.join(db.dataDir, 'db.json'), 'utf8')).guilds['77'].counter, 41);
});

test('the secret behind the launcher\'s sessions: replaced exactly once after the deploy that raises its number, then kept', () => {
  const sessions = require('../src/web/launcherSession');
  const MC = '8667ba71b85a4004af54457a9734eed7';
  const file = path.join(db.dataDir, 'web.json');
  const old = 'a'.repeat(64); // as the site had it until now – no number beside it, and in the copies on Discord
  fs.writeFileSync(file, JSON.stringify({ users: {}, community: { secret: old, players: { [MC]: { name: 'Steve', seen: 1, first: 1 } } } }));
  store.load();
  const fresh = store.communitySecret();
  assert.match(fresh, /^[0-9a-f]{64}$/);
  assert.notEqual(fresh, old);
  assert.equal(store.communitySecret(), fresh);
  assert.equal(store.communityPeek('players')[MC].name, 'Steve', 'nothing else is lost');
  const { session } = sessions.issue({ mc: MC, name: 'Steve' });
  store.flush();
  store.load(); // the next restart
  assert.equal(store.communitySecret(), fresh);
  assert.equal(sessions.verify(session)?.mc, MC, 'whoever signed in again stays signed in');
  store.startOver();
  assert.equal(store.communitySecret(), fresh, '„Start od zera” keeps it, as before');
});

test('an address over a limit loses only what is over it: a whole network that keeps asking is not shut out', async (t) => {
  store.load();
  const server = createWebServer({ catalog: () => [], info: () => ({}), currency: () => 'pln', featured: () => ({ servers: [] }) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 29, 12) });
  const minutes = [];
  for (let m = 0; m < 3; m += 1) {
    let good = 0;
    // 150 launchers behind one address, each asking once a minute (the limit is 120)
    for (let i = 0; i < 150; i += 1) {
      t.mock.timers.tick(400);
      const res = await fetch(`${base}/api/launcher/featured`, { headers: { 'x-forwarded-for': '198.51.100.7' } });
      await res.arrayBuffer();
      if (res.status === 200) good += 1;
      else assert.equal(res.status, 429);
    }
    minutes.push(good);
  }
  assert.equal(minutes[0], 120);
  for (const good of minutes.slice(1)) assert.ok(good >= 115 && good <= 121, `${minutes}`);
});

test('an update download that is broken off closes the installer file (several ranges at once too)', async (t) => {
  const releases = require('../src/web/releases');
  const NAME = 'Hammer-Launcher-Setup-9.9.9.exe';
  const size = 24 * 1024 * 1024; // more than any socket buffer takes at once
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf(NAME), Buffer.alloc(size, 7));
  await releases.publish({ version: '9.9.9', file: NAME, notes: 'test' });
  const real = fs.promises.open;
  let opened = 0;
  let closed = 0;
  t.mock.method(fs.promises, 'open', async (...args) => {
    const handle = await real.apply(fs.promises, args);
    opened += 1;
    const close = handle.close.bind(handle);
    handle.close = () => ((closed += 1), close());
    return handle;
  });
  const server = require('node:http').createServer((req, res) => releases.serve(req, res, NAME, { send: () => res.end(), fail: () => res.end(), headers: {} }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  await new Promise((resolve, reject) => {
    const socket = require('node:net').connect(server.address().port, '127.0.0.1', () => {
      socket.write(`GET / HTTP/1.1\r\nHost: x\r\nRange: bytes=0-${size / 2}, ${size / 2 + 10}-${size - 1}\r\n\r\n`);
    });
    socket.once('data', () => {
      socket.pause(); // the player's connection stops taking anything, then goes away
      setTimeout(() => (socket.destroy(), resolve()), 200);
    });
    socket.once('error', reject);
  });
  for (let i = 0; i < 40 && closed < opened; i += 1) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([opened, closed], [1, 1]);
});
