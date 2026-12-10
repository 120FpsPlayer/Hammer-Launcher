'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readRequest, handleOnce, REQUEST, ANSWER } = require('../src/main/gameshare');

function instance() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gameshare-'));
  fs.mkdirSync(path.join(dir, 'config'));
  fs.mkdirSync(path.join(dir, 'screenshots'));
  fs.writeFileSync(path.join(dir, 'screenshots', '2026-12-10_21.04.33.png'), 'png');
  return dir;
}

const ask = (dir, body) => fs.writeFileSync(path.join(dir, 'config', REQUEST), JSON.stringify(body));
const answer = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'config', ANSWER), 'utf8'));
const NOW = 1_800_000_000_000;

test('a copy request from the game: the picture goes to the clipboard and the game hears ok', async () => {
  const dir = instance();
  const shot = path.join(dir, 'screenshots', '2026-12-10_21.04.33.png');
  ask(dir, { id: 'a1b2', action: 'copy', file: shot, at: NOW });
  const copied = [];
  const res = await handleOnce(dir, { copy: (f) => copied.push(f), upload: () => assert.fail('no upload') }, NOW + 500);
  assert.deepEqual(res, { id: 'a1b2', ok: true });
  assert.deepEqual(copied, [shot]);
  assert.deepEqual(answer(dir), { id: 'a1b2', ok: true });
  assert.equal(fs.existsSync(path.join(dir, 'config', REQUEST)), false, 'the request is used up');
});

test('a gallery request uploads by file name; a failure comes back as a short reason', async () => {
  const dir = instance();
  const shot = path.join(dir, 'screenshots', '2026-12-10_21.04.33.png');
  ask(dir, { id: 'ff', action: 'gallery', file: shot, at: NOW });
  const sent = [];
  assert.deepEqual(await handleOnce(dir, { copy: () => {}, upload: async (n) => sent.push(n) }, NOW), { id: 'ff', ok: true });
  assert.deepEqual(sent, ['2026-12-10_21.04.33.png']);
  ask(dir, { id: 'ff2', action: 'gallery', file: shot, at: NOW });
  const res = await handleOnce(dir, { copy: () => {}, upload: async () => { throw new Error('Zaloguj się w launcherze (C:\\Users\\x\\a.png)'); } }, NOW);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'Zaloguj się w launcherze ()');
});

test('requests for files outside the screenshots folder, old ones and broken ones are ignored', () => {
  const dir = instance();
  const outside = [
    { id: 'a', action: 'copy', file: path.join(dir, 'options.txt'), at: NOW },
    { id: 'a', action: 'copy', file: path.join(dir, 'screenshots', '..', 'config', 'x.png'), at: NOW },
    { id: 'a', action: 'copy', file: path.join(dir, 'screenshots', 'sub', 'a.png'), at: NOW },
    { id: 'a', action: 'copy', file: path.join(os.tmpdir(), 'a.png'), at: NOW },
    { id: 'a', action: 'delete', file: path.join(dir, 'screenshots', 'a.png'), at: NOW },
    { id: 'NOT HEX', action: 'copy', file: path.join(dir, 'screenshots', 'a.png'), at: NOW },
    { id: 'a', action: 'copy', file: path.join(dir, 'screenshots', 'a.png'), at: NOW - 3 * 60 * 1000 },
  ];
  for (const body of outside) {
    ask(dir, body);
    assert.equal(readRequest(dir, NOW), null, JSON.stringify(body));
    assert.equal(fs.existsSync(path.join(dir, 'config', REQUEST)), false, 'a bad request is removed');
  }
  fs.writeFileSync(path.join(dir, 'config', REQUEST), '{"id": "a", ');
  assert.equal(readRequest(dir, NOW), null, 'half-written: read again later');
  assert.equal(readRequest(instance(), NOW), null, 'nothing asked');
});

test('a screenshot gone from the folder is told to the game', async () => {
  const dir = instance();
  ask(dir, { id: 'b', action: 'copy', file: path.join(dir, 'screenshots', 'gone.png'), at: NOW });
  const res = await handleOnce(dir, { copy: () => assert.fail('nothing to copy'), upload: () => {} }, NOW);
  assert.deepEqual(res, { id: 'b', ok: false, reason: 'nie ma już tego zrzutu' });
});
