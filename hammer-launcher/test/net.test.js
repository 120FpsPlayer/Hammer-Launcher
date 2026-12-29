'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { download } = require('../src/main/net');
const { tmpDir } = require('./helpers');

const bodyOf = (...chunks) => new ReadableStream({ start: (c) => (chunks.forEach((x) => c.enqueue(x)), c.close()) });
const answer = (body) => async () => ({ ok: true, status: 200, headers: new Headers(), body });

test('a download: written to a temporary file, checked, then renamed; a wrong checksum leaves nothing behind', async () => {
  const dir = tmpDir();
  const dest = path.join(dir, 'mods', 'mod.jar');
  const data = Buffer.from('hammer');
  const sha1 = require('node:crypto').createHash('sha1').update(data).digest('hex');
  const got = await download('https://cdn.modrinth.com/x.jar', dest, { fetchFn: answer(bodyOf(new Uint8Array(data))), sha1 });
  assert.deepEqual([got.bytes, got.sha1, fs.readFileSync(dest, 'utf8')], [6, sha1, 'hammer']);
  await assert.rejects(download('https://cdn.modrinth.com/x.jar', path.join(dir, 'zly.jar'), { fetchFn: answer(bodyOf(new Uint8Array(data))), sha1: '0'.repeat(40) }), /zła suma kontrolna/);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['mods']);
});

test('a file that cannot be written is an error of the download – no crash of the launcher, no endless wait', async () => {
  const dir = tmpDir();
  const dest = path.join(dir, 'mod.jar');
  fs.mkdirSync(`${dest}.part`); // a folder where the temporary file should go
  const crashes = [];
  const onCrash = (err) => crashes.push(err);
  process.on('uncaughtException', onCrash);
  try {
    const err = await download('https://cdn.modrinth.com/x.jar', dest, { fetchFn: answer(bodyOf(new Uint8Array(10))) }).then(
      () => null,
      (e) => e,
    );
    assert.ok(err, 'it fails');
    assert.match(err.message, /mod\.jar/);
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(crashes, []);
  } finally {
    process.off('uncaughtException', onCrash);
  }
});

test('a full disk: the download ends with a plain sentence instead of waiting forever', { skip: !fs.existsSync('/dev/full') && 'needs /dev/full' }, async () => {
  const dir = tmpDir();
  const dest = path.join(dir, 'big.jar');
  fs.symlinkSync('/dev/full', `${dest}.part`);
  const chunk = new Uint8Array(1024 * 1024);
  const many = new ReadableStream({
    pull(c) {
      c.enqueue(chunk);
    },
  });
  const result = await Promise.race([
    download('https://cdn.modrinth.com/x.jar', dest, { fetchFn: answer(many), maxBytes: 64 * 1024 * 1024 }).then(
      () => 'resolved',
      (e) => e,
    ),
    new Promise((r) => setTimeout(() => r('still waiting'), 5000)),
  ]);
  assert.ok(result instanceof Error, String(result));
  assert.match(result.message, /zabrakło miejsca/);
});

test('the same file asked for twice at once comes once, for both; another file for the same place waits for its turn', async () => {
  const dir = tmpDir();
  const dest = path.join(dir, 'mods', 'fabric-api.jar');
  let asked = 0;
  const slowly = (text) => async () => {
    asked += 1;
    return answer(new ReadableStream({ async pull(c) { await new Promise((r) => setTimeout(r, 5)); if (this.n === 5) return c.close(); this.n = (this.n ?? 0) + 1; return c.enqueue(new Uint8Array(Buffer.from(text))); } }))();
  };
  const heard = [0, 0];
  const get = (i) => download('https://cdn.modrinth.com/api.jar', dest, { fetchFn: slowly('a'), onProgress: () => (heard[i] += 1) });
  const both = await Promise.allSettled([get(0), get(1)]);
  assert.deepEqual(both.map((r) => r.status), ['fulfilled', 'fulfilled'], 'two mods that need one library do not trip over each other');
  assert.equal(asked, 1);
  assert.ok(heard[0] > 0 && heard[1] > 0, 'both hear how far it is');
  const [first, second] = await Promise.all([get(0), download('https://cdn.modrinth.com/other.jar', dest, { fetchFn: slowly('b') })]);
  assert.deepEqual([first.bytes, second.bytes, fs.readFileSync(dest, 'utf8')], [5, 5, 'bbbbb']);
  assert.deepEqual(fs.readdirSync(path.dirname(dest)), ['fabric-api.jar']);
});

test('a server that says nothing, and a line that goes quiet in the middle: the download ends by itself', async () => {
  const dir = tmpDir();
  const dest = path.join(dir, 'mod.jar');
  const ended = (fetchFn) => {
    const at = Date.now();
    return assert.rejects(download('https://cdn.modrinth.com/x.jar', dest, { fetchFn, stallMs: 60, pauseMs: 5 }), /połączenie z internetem nie działa albo zostało przerwane/).then(() => assert.ok(Date.now() - at < 3000));
  };
  let signal = null;
  await ended((_url, init) => ((signal = init.signal), new Promise(() => {})));
  assert.equal(signal.aborted, true, 'the connection is let go');
  await ended(() => answer(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array(10)) }))()); // …and then nothing more, however often it is asked
  assert.deepEqual(fs.readdirSync(dir), []);
  // a slow line is no quiet one: every piece starts the wait anew
  const slow = new ReadableStream({ async pull(c) { await new Promise((r) => setTimeout(r, 30)); if (this.n === 6) return c.close(); this.n = (this.n ?? 0) + 1; return c.enqueue(new Uint8Array(1)); } });
  assert.equal((await download('https://cdn.modrinth.com/x.jar', dest, { fetchFn: answer(slow), stallMs: 80 })).bytes, 6);
});

test('weak internet: a line that breaks off goes on where it stopped, a busy server is asked again – against a real server', async (t) => {
  const file = crypto.randomBytes(3_000_000);
  const sha1 = crypto.createHash('sha1').update(file).digest('hex');
  const seen = [];
  let mood = {};
  const server = http.createServer((req, res) => {
    seen.push(req.headers.range ?? 'all');
    if (mood.busy) return (mood.busy -= 1), res.writeHead(503).end();
    const from = mood.parts === false ? 0 : Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0);
    const rest = file.subarray(from);
    res.writeHead(from ? 206 : 200, { 'content-length': mood.length === false ? undefined : rest.length, ...(from ? { 'content-range': `bytes ${from}-${file.length - 1}/${mood.other ?? file.length}` } : {}) });
    if (!mood.cut) return setTimeout(() => res.end(rest), mood.ping ?? 0); // (a long way: the answer takes its time)
    mood.cut -= 1;
    res.write(rest.subarray(0, mood.piece ?? 700_000), () => setTimeout(() => res.socket.destroy(), 40));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const fetchFn = (url, init) => fetch(String(url).replace('https://cdn.modrinth.com', `http://127.0.0.1:${server.address().port}`), init);
  const dir = tmpDir();
  const get = async (now) => {
    mood = now;
    seen.length = 0;
    fs.rmSync(path.join(dir, 'mod.jar'), { force: true });
    const shown = [];
    const got = await download('https://cdn.modrinth.com/mod.jar', path.join(dir, 'mod.jar'), { fetchFn, sha1, pauseMs: 5, stallMs: 2000, onProgress: (n) => shown.push(n) });
    assert.equal(got.bytes, file.length);
    assert.deepEqual(shown, [...shown].sort((a, b) => a - b), 'the bar never goes back');
    assert.deepEqual(fs.readdirSync(dir), ['mod.jar']);
    return [...seen];
  };
  assert.deepEqual(await get({ ping: 600 }), ['all'], 'a ping of 600 ms');
  const cut = await get({ cut: 3 });
  assert.equal(cut.length, 4);
  assert.ok(cut.slice(1).every((r) => /^bytes=[1-9]\d*-$/.test(r)), 'never from the start again');
  assert.equal((await get({ cut: 2, parts: false })).length, 3, 'a server that knows no parts');
  assert.deepEqual(await get({ busy: 2 }), ['all', 'all', 'all']);
  await assert.rejects(get({ cut: 9, piece: 100_000 }), /zostało przerwane/, 'a line that brings next to nothing is given up');
  await assert.rejects(get({ cut: 1, other: 12 }), /zostało przerwane/, 'the file on the server is another one by now');
  await assert.rejects(get({ busy: 9 }), /HTTP 503/);
  assert.deepEqual(fs.readdirSync(dir), []);
});
