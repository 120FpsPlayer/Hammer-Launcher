'use strict';

// „Wdróż nową wersję bota”: the branch's .tar.gz from GitHub → only hammershop-bot/ (never data/, .env, node_modules),
// checked (required files, every .js parses, the new code's own `npm run check`) before the running files change,
// a backup for „Cofnij”, and the restart through WispByte's API (or the process ending for the panel to start it).
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const deploy = require('../src/web/deploy');

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const TOP = `Hammer-Launcher-${SHA.slice(0, 7)}`;

/** One tar entry (ustar), with a pax „path” record first when the name is long. */
function entry(name, content = '', type = '0') {
  const body = Buffer.from(content);
  const header = (n, size, t) => {
    const h = Buffer.alloc(512);
    h.write(n.slice(0, 100), 0);
    h.write('0000644\0', 100);
    h.write('0000000\0', 108);
    h.write('0000000\0', 116);
    h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    h.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136);
    h.write('        ', 148);
    h.write(t, 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    return h;
  };
  const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
  const parts = [];
  if (name.length > 100) {
    const rec = (k, v) => {
      let line = ` ${k}=${v}\n`;
      let len = line.length;
      while (`${len}${line}`.length !== len) len = `${len}${line}`.length;
      return `${len}${line}`;
    };
    const pax = Buffer.from(rec('path', name));
    parts.push(header('PaxHeader', pax.length, 'x'), pad(pax));
  }
  parts.push(header(name, body.length, type), pad(body));
  return Buffer.concat(parts);
}
const tarball = (files) => zlib.gzipSync(Buffer.concat([entry(`${TOP}/`, '', '5'), ...Object.entries(files).map(([n, c]) => entry(`${TOP}/${n}`, c)), Buffer.alloc(1024)]));

const BOT = {
  'index.js': "require('./src/env');\n",
  'package.json': JSON.stringify({ name: 'bot', dependencies: { 'discord.js': '^14' } }),
  'src/env.js': 'module.exports = {};\n',
  'src/web/server.js': 'module.exports = { v: 2 };\n',
  'src/web/deploy.js': 'module.exports = {};\n',
  'scripts/check.js': "console.log('All good ✅');\n",
};

let root;
let data;
let archive;
let commits;
const asked = [];
function fakeFetch(url, init = {}) {
  asked.push({ url: String(url), init });
  if (/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/tarball\//.test(String(url))) return Promise.resolve(new Response(archive, { status: 200 }));
  if (String(url).startsWith('https://api.github.com/')) return Promise.resolve(new Response(JSON.stringify(commits), { status: 200 }));
  if (String(url).startsWith('https://codeload.github.com/')) return Promise.resolve(new Response(archive, { status: 200 }));
  if (String(url).startsWith('https://panel.example.com/')) return Promise.resolve(new Response(null, { status: 204 }));
  return Promise.resolve(new Response('nope', { status: 404 }));
}
const live = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-deploy-root-'));
  data = path.join(root, 'data');
  for (const [rel, c] of Object.entries({ ...BOT, 'src/web/server.js': 'module.exports = { v: 1 };\n', 'src/old.js': '// stays\n', '.env': 'DISCORD_TOKEN=secret\n', 'data/db.json': '{"keep":true}' })) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), c);
  }
  commits = [
    { sha: SHA, commit: { message: 'Nowa wersja\n\nopis', committer: { date: '2026-12-05T20:00:00Z' } } },
    { sha: OLD, commit: { message: 'Poprzednia', committer: { date: '2026-12-05T10:00:00Z' } } },
  ];
  asked.length = 0;
  deploy._setup({ root, data, fetch: fakeFetch, exit: () => {} });
  for (const k of ['PANEL_URL', 'PANEL_API_KEY', 'PANEL_SERVER_ID', 'P_SERVER_UUID', 'GITHUB_TOKEN']) delete process.env[k];
});
test.afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('a good version: only hammershop-bot/ is applied (data, .env, node_modules and escapes stay out), with a backup; „Cofnij” brings the old files back', async () => {
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'deploy.json'), JSON.stringify({ commit: OLD, message: 'Poprzednia' }));
  const long = `src/${'bardzo-dluga-nazwa-'.repeat(6)}plik.js`;
  archive = tarball({
    ...Object.fromEntries(Object.entries(BOT).map(([k, v]) => [`hammershop-bot/${k}`, v])),
    [`hammershop-bot/${long}`]: 'module.exports = 1;\n',
    'hammershop-bot/data/db.json': '{"keep":false}',
    'hammershop-bot/.env': 'DISCORD_TOKEN=evil\n',
    'hammershop-bot/node_modules/x/index.js': 'evil',
    'hammershop-bot/../../escape.js': 'evil',
    'hammer-launcher/package.json': '{}',
  });
  const st = await deploy.status({ force: true });
  assert.equal(st.current.short, OLD.slice(0, 7));
  assert.deepEqual(st.pending.map((c) => c.short), [SHA.slice(0, 7)], 'what a deploy brings');
  assert.equal(st.pending[0].message, 'Nowa wersja');
  assert.equal(st.upToDate, false);
  assert.equal(st.restart, 'exit');

  const steps = [];
  const r = await deploy.deploy({ sha: SHA, by: '1', onStep: (s) => steps.push(s) });
  assert.equal(r.commit, SHA);
  assert.equal(r.needsRestart, true, 'server code changed → restart');
  assert.equal(r.changed, 1, 'server.js');
  assert.equal(r.added, 1, 'the long-named file');
  assert.ok(steps.some((s) => /Sprawdzam/.test(s)));
  assert.equal(live('src/web/server.js'), 'module.exports = { v: 2 };\n');
  assert.equal(live(long), 'module.exports = 1;\n', 'a pax long name');
  assert.equal(live('.env'), 'DISCORD_TOKEN=secret\n', '.env is never touched');
  assert.equal(live('data/db.json'), '{"keep":true}', 'data/ is never touched');
  assert.equal(live('src/old.js'), '// stays\n', 'files GitHub no longer has are left alone');
  assert.ok(!fs.existsSync(path.join(root, 'node_modules')));
  assert.ok(!fs.existsSync(path.join(root, '..', 'escape.js')));
  assert.ok(!fs.existsSync(path.join(data, 'deploy', 'stage')), 'the staging folder is cleaned up');
  assert.equal(deploy.current().commit, SHA);
  assert.equal(deploy.canRollback(), true);
  assert.equal((await deploy.status({ force: true })).upToDate, true);
  assert.match(asked.find((a) => a.url.includes('codeload')).url, new RegExp(`/tar.gz/${SHA}$`), 'the exact commit the owner saw');

  const back = deploy.rollback({ by: '1' });
  assert.equal(back.commit, OLD);
  assert.equal(back.needsRestart, true);
  assert.equal(live('src/web/server.js'), 'module.exports = { v: 1 };\n');
  assert.ok(!fs.existsSync(path.join(root, long)), 'what the deploy added is gone');
  assert.equal(deploy.current().commit, OLD);
  assert.equal(deploy.canRollback(), false);
  assert.throws(() => deploy.rollback(), /Nie ma czego cofać/);
});

test('a file that cannot be put in place: everything put before it is taken back – never half a version', async (t) => {
  archive = tarball({ ...Object.fromEntries(Object.entries({ ...BOT, 'src/env.js': 'module.exports = { nowe: true };\n', 'src/dodany.js': 'module.exports = 1;\n' }).map(([k, v]) => [`hammershop-bot/${k}`, v])) });
  const real = { copy: fs.copyFileSync, rename: fs.renameSync };
  let puts = 0;
  // the disk is full at the 2nd file that goes live – a copy leaves it cut off, as a real one does
  const full = (fn, cut) => (from, to, ...rest) => {
    const rel = path.relative(root, String(to));
    if (rel.startsWith('data') || rel.startsWith('..') || !String(from).includes(`${path.sep}stage${path.sep}`) || (puts += 1) !== 2) return fn(from, to, ...rest);
    if (cut) fs.writeFileSync(to, '');
    throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
  };
  t.after(() => Object.assign(fs, { copyFileSync: real.copy, renameSync: real.rename }));
  Object.assign(fs, { copyFileSync: full(real.copy, true), renameSync: full(real.rename, false) });
  await assert.rejects(deploy.deploy({ sha: SHA, by: 'tester' }), (err) => {
    assert.match(err.message, /zabrakło miejsca\) – przywróciłem poprzednie, bot działa dalej jak był\./);
    return true;
  });
  Object.assign(fs, { copyFileSync: real.copy, renameSync: real.rename });
  for (const [rel, text] of Object.entries({ ...BOT, 'src/web/server.js': 'module.exports = { v: 1 };\n' })) assert.equal(live(rel), text, rel);
  assert.equal(fs.existsSync(path.join(root, 'src/dodany.js')), false);
  assert.equal(deploy.canRollback(), false, 'nothing was deployed');
  assert.equal(deploy.current(), null);
  // The disk has room again: the same version goes in.
  const r = await deploy.deploy({ sha: SHA, by: 'tester' });
  assert.equal(r.commit, SHA);
  assert.equal(live('src/env.js'), 'module.exports = { nowe: true };\n');
  assert.equal(live('src/dodany.js'), 'module.exports = 1;\n');
});

test('too little room on the disk: said before anything is touched', async (t) => {
  archive = tarball(Object.fromEntries(Object.entries(BOT).map(([k, v]) => [`hammershop-bot/${k}`, v])));
  const real = fs.statfsSync;
  t.after(() => (fs.statfsSync = real));
  fs.statfsSync = () => ({ blocks: 100, bavail: 3, bsize: 1024 * 1024 });
  await assert.rejects(deploy.deploy({ sha: SHA }), /za mało miejsca \(wolne 3 MB, potrzeba 21 MB\) – nic nie zmieniono/);
  assert.equal(live('src/web/server.js'), 'module.exports = { v: 1 };\n');
  fs.statfsSync = () => ({ blocks: 0, bavail: 0, bsize: 0 }); // a system that does not know: no reason to refuse
  assert.equal((await deploy.deploy({ sha: SHA })).commit, SHA);
});

test('a private repository: with GITHUB_TOKEN the code comes through the API (token sent, never to codeload); without it a clear hint', async () => {
  archive = tarball(Object.fromEntries(Object.entries(BOT).map(([k, v]) => [`hammershop-bot/${k}`, v])));
  process.env.GITHUB_TOKEN = 'github_pat_test';
  try {
    const r = await deploy.deploy({ sha: SHA, by: '1' });
    assert.equal(r.commit, SHA);
    const list = asked.find((a) => a.url.includes('/commits?'));
    assert.equal(list.init.headers.authorization, 'Bearer github_pat_test', 'the commit list asks with the token');
    const tar = asked.find((a) => a.url.includes('/tarball/'));
    assert.match(tar.url, new RegExp(`^https://api\\.github\\.com/repos/120FpsPlayer/Hammer-Launcher/tarball/${SHA}$`));
    assert.equal(tar.init.headers.authorization, 'Bearer github_pat_test');
    assert.ok(!asked.some((a) => a.url.includes('codeload')), 'the token never goes to another host');
  } finally {
    delete process.env.GITHUB_TOKEN;
  }
  // No token and GitHub hides the repository (private → 404): the owner learns what to add, nothing changes.
  deploy._setup({ root, data, fetch: (url) => Promise.resolve(new Response('{"message":"Not Found"}', { status: 404 })), exit: () => {} });
  await assert.rejects(deploy.status({ force: true }), /Prywatne repozytorium wymaga GITHUB_TOKEN/);
  process.env.GITHUB_TOKEN = 'github_pat_old';
  try {
    await assert.rejects(deploy.status({ force: true }), /GitHub odrzucił GITHUB_TOKEN \(HTTP 404\) – token musi mieć odczyt „Contents”/);
  } finally {
    delete process.env.GITHUB_TOKEN;
  }
});

test('only the site changed (pages, styles, scripts, pictures – read from disk on every request): no restart needed; code, package.json or config: restart', async () => {
  assert.equal(deploy.needsRestart(['web/public/assets/agent.js', 'web/public/agent.html', 'web/pages/layout.html', 'web/public/assets/launcher/logo.png', 'test/x.test.js', 'docs/a.md', 'README.md']), false);
  for (const rel of ['src/web/server.js', 'index.js', 'package.json', 'config.json', 'scripts/check.js', 'web/other.js']) assert.equal(deploy.needsRestart(['web/public/a.js', rel]), true, rel);

  // a whole deploy that only touches the site, then its rollback – neither restarts
  const site = { ...BOT, 'src/web/server.js': 'module.exports = { v: 1 };\n' };
  for (const [rel, c] of Object.entries({ 'web/public/agent.html': '<p>stara</p>\n' })) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), c);
  }
  archive = tarball(Object.fromEntries(Object.entries({ ...site, 'web/public/agent.html': '<p>nowa</p>\n', 'web/public/assets/new.js': '1;\n' }).map(([k, v]) => [`hammershop-bot/${k}`, v])));
  const r = await deploy.deploy({ sha: SHA, by: '1' });
  assert.deepEqual([r.changed, r.added, r.needsRestart], [1, 1, false]);
  assert.equal(live('web/public/agent.html'), '<p>nowa</p>\n');
  const back = deploy.rollback({ by: '1' });
  assert.equal(back.needsRestart, false);
  assert.equal(live('web/public/agent.html'), '<p>stara</p>\n');
});

test('a broken version never reaches the running bot: a .js that does not parse, a missing file, a failing „npm run check”', async () => {
  for (const [what, files, pattern] of [
    ['syntax', { ...BOT, 'src/web/server.js': 'module.exports = {;\n' }, /server\.js/],
    ['missing', Object.fromEntries(Object.entries(BOT).filter(([k]) => k !== 'src/web/server.js')), /brak pliku src\/web\/server\.js/],
    ['check', { ...BOT, 'scripts/check.js': "console.error('✖ config.json: zły kanał'); process.exit(1);\n" }, /npm run check.*\n[\s\S]*zły kanał/],
  ]) {
    archive = tarball(Object.fromEntries(Object.entries(files).map(([k, v]) => [`hammershop-bot/${k}`, v])));
    await assert.rejects(deploy.deploy({ sha: SHA }), (err) => err.status === 422 && pattern.test(err.message), what);
    assert.equal(live('src/web/server.js'), 'module.exports = { v: 1 };\n', `${what}: the running bot is untouched`);
    assert.equal(deploy.current(), null, what);
    assert.equal(deploy.canRollback(), false, what);
  }
  await assert.rejects(deploy.deploy({ sha: 'c'.repeat(40) }), /Tej wersji nie ma już na gałęzi/);
  await assert.rejects(deploy.deploy({ sha: 'nie-sha' }), /którą wersję/);
});

test('the check never sees the bot\'s .env: no tokens, no GUILD_ID (it renders against its own test server) – only the profile', async () => {
  const saved = { GUILD_ID: process.env.GUILD_ID, BOT_PROFILE: process.env.BOT_PROFILE, STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY };
  Object.assign(process.env, { GUILD_ID: '1570462098696314943', BOT_PROFILE: 'launcher', STRIPE_SECRET_KEY: 'sk_live_secret' });
  try {
    const check =
      "const leak = ['GUILD_ID', 'DISCORD_TOKEN', 'STRIPE_SECRET_KEY'].filter((k) => process.env[k]);\n" +
      "if (leak.length || process.env.BOT_PROFILE !== 'launcher' || process.env.HS_NO_DOTENV !== '1') { console.error('✖ widzę: ' + leak.join(',') + ' / ' + process.env.BOT_PROFILE); process.exit(1); }\n";
    archive = tarball(Object.fromEntries(Object.entries({ ...BOT, 'scripts/check.js': check }).map(([k, v]) => [`hammershop-bot/${k}`, v])));
    assert.equal((await deploy.deploy({ sha: SHA })).commit, SHA);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('npm run check on the bot\'s server: its .env (GUILD_ID of the real Discord server, tokens) does not break the checks', () => {
  const { spawnSync } = require('node:child_process');
  const env = { ...process.env, BOT_PROFILE: 'launcher', GUILD_ID: '1570462098696314943', OWNER_IDS: '731478953222602822', PUBLIC_URL: 'https://hammerclient.com', DISCORD_TOKEN: 'real.looking.token', HS_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'hs-check-')) };
  delete env.HS_TEST_PROFILE;
  const r = spawnSync(process.execPath, ['scripts/check.js'], { cwd: path.join(__dirname, '..'), env, encoding: 'utf8', timeout: 240_000 });
  fs.rmSync(env.HS_DATA_DIR, { recursive: true, force: true });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`.slice(-3000));
  assert.match(r.stdout, /All good/);
  assert.match(r.stdout, /✔ the admin panel posts where the launcher server expects it/);
});

test('restart: through WispByte\'s API when PANEL_* is set, otherwise the process ends (after the answer) for the panel to start it', async () => {
  let exited = null;
  deploy._setup({ exit: (code) => (exited = code) });
  const r = await deploy.restart();
  assert.equal(r.method, 'exit');
  assert.equal(exited, null, 'not before the answer has gone');
  for (let waited = 0; exited === null && waited < 8000; waited += 100) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(exited, 0);

  Object.assign(process.env, { PANEL_URL: 'https://panel.example.com/', PANEL_API_KEY: 'ptlc_test', P_SERVER_UUID: '1a2b3c4d-0000-1111-2222-333344445555' });
  assert.equal(deploy.restartMethod(), 'panel');
  exited = null;
  assert.deepEqual(await deploy.restart(), { method: 'panel' });
  const call = asked.at(-1);
  assert.equal(call.url, 'https://panel.example.com/api/client/servers/1a2b3c4d-0000-1111-2222-333344445555/power');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.authorization, 'Bearer ptlc_test');
  assert.deepEqual(JSON.parse(call.init.body), { signal: 'restart' });
  await new Promise((resolve) => setTimeout(resolve, 1700));
  assert.equal(exited, null, 'the panel restarts it – the bot does not end itself');
  process.env.PANEL_URL = 'http://not-https.example.com';
  assert.equal(deploy.restartMethod(), 'exit', 'only https');
});
