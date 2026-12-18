'use strict';

// Hammer AI's „TikTok” tab is gone (TikTok for Developers refused the app): the page has no tab, the bot no routes,
// and at the next start the old access token goes while the queued films stay, listed (src/web/tiktokretired.js).
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { retireTikTok } = require('../src/web/tiktokretired');

const ROOT = path.join(__dirname, '..');

test('the token goes, the films stay with a list, half-sent pieces go, nothing else is touched; a second start does nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-tt-'));
  try {
    assert.equal(retireTikTok(dir), null, 'nothing left from the tab → nothing to do');
    const films = path.join(dir, 'tiktok');
    fs.mkdirSync(films);
    fs.writeFileSync(path.join(dir, 'tiktok.json'), JSON.stringify({
      account: { name: 'Hammer' },
      token: { access: 'secret-access', refresh: 'secret-refresh' },
      posts: [
        { id: 't_aaaa', caption: 'Zmień niebo! #minecraft', note: 'TikTok #14', state: 'draft', createdAt: Date.UTC(2026, 11, 14, 12) },
        { id: 't_bbbb', caption: 'Gitara', state: 'scheduled', ext: '.mov', createdAt: Date.UTC(2026, 11, 15) },
        { id: 't_cccc', caption: 'Bez pliku', state: 'upload' },
        { id: '../db', caption: 'not a film id' },
      ],
    }));
    fs.writeFileSync(path.join(films, 't_aaaa.mp4'), 'film-a');
    fs.writeFileSync(path.join(films, 't_bbbb.mov'), 'film-b');
    fs.writeFileSync(path.join(films, 't_cccc.part'), 'half');
    fs.writeFileSync(path.join(dir, 'tiktok.json.123.tmp'), '{}');
    fs.writeFileSync(path.join(dir, 'db.json'), '{"keep":true}');

    assert.deepEqual(retireTikTok(dir), { films: 2 });
    assert.equal(fs.existsSync(path.join(dir, 'tiktok.json')), false, 'the token file is gone');
    assert.equal(fs.existsSync(path.join(dir, 'tiktok.json.123.tmp')), false);
    assert.equal(fs.readFileSync(path.join(films, 't_aaaa.mp4'), 'utf8'), 'film-a', 'films stay');
    assert.equal(fs.readFileSync(path.join(films, 't_bbbb.mov'), 'utf8'), 'film-b');
    assert.equal(fs.existsSync(path.join(films, 't_cccc.part')), false, 'a half-sent piece is no film');
    assert.equal(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'), '{"keep":true}');
    const list = JSON.parse(fs.readFileSync(path.join(films, 'filmy.json'), 'utf8'));
    assert.deepEqual(list, [
      { plik: 't_aaaa.mp4', opis: 'Zmień niebo! #minecraft', notatka: 'TikTok #14', stan: 'draft', dodany: '2026-12-14T12:00:00.000Z' },
      { plik: 't_bbbb.mov', opis: 'Gitara', notatka: '', stan: 'scheduled', dodany: '2026-12-15T00:00:00.000Z' },
    ]);
    assert.doesNotMatch(JSON.stringify(list), /secret/, 'no token in the list');
    assert.equal(retireTikTok(dir), null, 'once only');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a broken data file: the token file still goes and nothing throws', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-tt-'));
  try {
    fs.writeFileSync(path.join(dir, 'tiktok.json'), '{not json');
    assert.deepEqual(retireTikTok(dir), { films: 0 });
    assert.equal(fs.existsSync(path.join(dir, 'tiktok.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Hammer AI has no TikTok tab any more and the bot no TikTok routes or timer', () => {
  const html = fs.readFileSync(path.join(ROOT, 'web', 'public', 'agent.html'), 'utf8');
  assert.doesNotMatch(html, /data-deck="tiktok"|deck-tiktok|agent-tiktok|TikTok/);
  const page = fs.readFileSync(path.join(ROOT, 'web', 'public', 'assets', 'agent.js'), 'utf8');
  assert.doesNotMatch(page, /HammerTikTok|'tiktok'\]|tiktok: \['tiktok'/);
  assert.equal(fs.existsSync(path.join(ROOT, 'web', 'public', 'assets', 'agent-tiktok.js')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'web', 'tiktok.js')), false);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'src', 'web', 'agentpanel.js'), 'utf8'), /tiktok/i);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'src', 'features', 'website.js'), 'utf8'), /web\/tiktok'\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'web', 'public', 'assets', 'admin.js'), 'utf8'), /tiktok: 'tiktok'/);
  // the privacy policy no longer speaks of a TikTok app or token
  const policy = fs.readFileSync(path.join(ROOT, 'web', 'pages', 'prywatnosc.html'), 'utf8');
  assert.doesNotMatch(policy, /TikTok for Developers|token dostępu do tego konta|access token/);
  assert.match(policy, /nie korzystamy z&nbsp;API TikToka/);
});
