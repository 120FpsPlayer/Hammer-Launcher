'use strict';

// A saved .env is read again without a restart (src/env.js → reloadEnv, watched by the bot from src/index.js):
// the settings read when they are used change at once, the start-up ones (login, port…) wait for a restart and are
// named, the hosting's own variables win as at the start, and only key names are ever kept – never values.
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { env, reloadEnv, envReloadInfo, parseEnv, RESTART_ONLY } = require('../src/env');
const hooks = require('../src/lib/hooks');

const KEYS = ['GROQ_API_KEY', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'STRIPE_SECRET_KEY', 'MAIL_USER', 'OWNER_IDS', 'PUBLIC_URL', 'PANEL_URL'];
let dir;
let file;
const write = (text) => fs.writeFileSync(file, text);
const saved = {};

test.before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-env-'));
  file = path.join(dir, '.env');
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  saved.port = env.web.port;
  saved.enabled = env.web.enabled;
  saved.publicUrl = env.web.publicUrl;
});
test.after(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  reloadEnv({ files: [path.join(dir, 'missing')] }); // whatever this test put in is taken out again
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the parser: comments, quotes, export, "=" in values, an inline comment, a Windows BOM', () => {
  assert.deepEqual(parseEnv('﻿# c\nexport A=1\nB="x=y # z"\nC=v # note\n\nbad line\nD=\'q\''), [['A', '1'], ['B', 'x=y # z'], ['C', 'v'], ['D', 'q']]);
});

test('saved .env → applied without a restart: new keys, changed keys, deleted keys; the settings object follows in place', () => {
  const mail = env.mail;
  const web = env.web;
  write('GROQ_API_KEY=gsk_one\nTIKTOK_CLIENT_KEY=ck\nTIKTOK_CLIENT_SECRET=cs\nSTRIPE_SECRET_KEY=sk_test_1\nMAIL_USER=a@example.com\nOWNER_IDS=123456789012345678\nPUBLIC_URL=https://example.com/\n');
  const first = reloadEnv({ files: [file], now: 1000 });
  assert.deepEqual(first.applied.sort(), ['GROQ_API_KEY', 'MAIL_USER', 'OWNER_IDS', 'PUBLIC_URL', 'STRIPE_SECRET_KEY', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET']);
  assert.deepEqual(first.needRestart, []);
  assert.equal(process.env.GROQ_API_KEY, 'gsk_one');
  assert.equal(env.stripeKey, 'sk_test_1');
  assert.deepEqual(env.ownerIds, ['123456789012345678']);
  assert.equal(env.mail, mail, 'the same object – modules holding it see the change');
  assert.equal(env.mail.user, 'a@example.com');
  assert.equal(env.web, web);
  assert.equal(env.web.publicUrl, 'https://example.com');
  assert.equal(require('../src/web/tiktok').ready(), true, 'TikTok sees its keys at once');

  // nothing changed → nothing to report
  assert.deepEqual(reloadEnv({ files: [file] }), { applied: [], needRestart: [] });

  write('GROQ_API_KEY=gsk_two\nTIKTOK_CLIENT_KEY=ck\nSTRIPE_SECRET_KEY=sk_test_1\nMAIL_USER=a@example.com\nOWNER_IDS=123456789012345678\nPUBLIC_URL=https://example.com/\nWEB_PORT=1\nAUTO_DEPLOY_COMMANDS=x.y.z\n');
  const second = reloadEnv({ files: [file], now: 2000 });
  assert.deepEqual(second.applied.sort(), ['GROQ_API_KEY', 'TIKTOK_CLIENT_SECRET']);
  assert.deepEqual(second.needRestart.sort(), ['AUTO_DEPLOY_COMMANDS', 'WEB_PORT']);
  assert.equal(process.env.GROQ_API_KEY, 'gsk_two');
  assert.equal(process.env.TIKTOK_CLIENT_SECRET, undefined, 'a key deleted from .env is gone');
  assert.equal(require('../src/web/tiktok').ready(), false);
  assert.equal(env.web.port, saved.port, 'the site keeps the port it listens on');
  assert.equal(env.web.enabled, saved.enabled);
  assert.notEqual(process.env.WEB_PORT, '1', 'start-up settings are not changed under the running bot');

  const info = envReloadInfo();
  assert.equal(info.at, 2000);
  assert.ok(!/gsk_|sk_test|x\.y\.z/.test(JSON.stringify(info)), 'names only – never a value');
});

test('a variable the hosting itself sets wins, as at the start; the start-up keys are the ones a restart is for', () => {
  process.env.PANEL_URL = 'https://hosting.example.com';
  write('PANEL_URL=https://other.example.com\n');
  const r = reloadEnv({ files: [file] });
  assert.ok(!r.applied.includes('PANEL_URL'));
  assert.equal(process.env.PANEL_URL, 'https://hosting.example.com');
  for (const k of ['DISCORD_TOKEN', 'GUILD_ID', 'WEB_PORT', 'BOT_PROFILE', 'HS_DATA_DIR', 'TRUSTED_PROXIES']) assert.ok(RESTART_ONLY.has(k), k);
  for (const k of ['GROQ_API_KEY', 'TIKTOK_CLIENT_KEY', 'STRIPE_SECRET_KEY', 'GITHUB_TOKEN', 'MAIL_PASS', 'OWNER_IDS']) assert.ok(!RESTART_ONLY.has(k), k);
});

test('the bot watches its .env from the start (src/index.js) and tells the AI assistant, whose break over a rejected key ends', async () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.js'), 'utf8');
  assert.match(index, /watchEnv\(\{/);
  assert.match(index, /emit\('envReload'/);
  require('../src/features/aiassistant');
  // a listener is there for the event (the break itself is covered by the assistant's own tests)
  await hooks.emit('envReload', { applied: ['GROQ_API_KEY'], needRestart: [] });
});
