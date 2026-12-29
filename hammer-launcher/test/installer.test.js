'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { download } = require('@xmcl/file-transfer');
const { createDispatcher, describeError, healing, validVersionJson, gameJarOk } = require('../src/main/installer');
const versions = require('../src/main/versions');
const { fetchRuntimeManifest, runtimePlatform } = require('../src/main/java');
const { tmpDir, mockFetch } = require('./helpers');

function serve(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

test('downloads through @xmcl work with our dispatcher, including redirects', async () => {
  const body = JSON.stringify({ id: '1.21.1', pad: 'x'.repeat(20000) });
  const { srv, base } = await serve((req, res) => {
    if (req.url === '/old.json') return res.writeHead(302, { location: '/new.json' }).end();
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }).end(body);
  });
  const dir = tmpDir();
  const dispatcher = createDispatcher(4);
  try {
    await download({ url: `${base}/old.json`, destination: path.join(dir, 'a.json'), dispatcher });
    assert.equal(fs.readFileSync(path.join(dir, 'a.json'), 'utf8'), body);
  } finally {
    await dispatcher.close().catch(() => null);
    srv.close();
  }
});

test('a download whose connection goes quiet is tried again – it does not wait for minutes', async () => {
  let asked = 0;
  const { srv, base } = await serve((_req, res) => {
    asked += 1;
    if (asked === 1) return; // takes the question and never answers
    res.writeHead(200, { 'content-length': 5 }).end('jest!');
  });
  const dir = tmpDir();
  const dispatcher = createDispatcher(4, { headersMs: 100 });
  try {
    await download({ url: `${base}/plik.jar`, destination: path.join(dir, 'plik.jar'), dispatcher });
    assert.deepEqual([asked, fs.readFileSync(path.join(dir, 'plik.jar'), 'utf8')], [2, 'jest!']);
  } finally {
    await dispatcher.destroy().catch(() => null);
    srv.closeAllConnections();
    srv.close();
  }
  assert.equal(describeError(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), 'Serwer nie odpowiada');
});

test('describeError turns an empty AggregateError into Polish reasons with hosts', () => {
  const dns = Object.assign(new Error('getaddrinfo ENOTFOUND piston-meta.mojang.com'), { code: 'ENOTFOUND' });
  const err = new AggregateError([Object.assign(new Error(''), { url: 'https://piston-meta.mojang.com/x.json', cause: dns }), Object.assign(new Error('bad'), { name: 'ChecksumNotMatchError', url: 'https://libraries.minecraft.net/a.jar' })]);
  assert.equal(err.message, '');
  const text = describeError(err);
  assert.match(text, /Brak internetu albo serwer jest nieosiągalny \(piston-meta\.mojang\.com\)/);
  assert.doesNotMatch(text, /uszkodzony/, 'a cut download also fails its checksum – the network reason is the real one');
  assert.match(describeError(new AggregateError([Object.assign(new Error('x'), { name: 'ChecksumNotMatchError', url: 'https://libraries.minecraft.net/a.jar' })])), /Pobrany plik jest uszkodzony \(libraries\.minecraft\.net\)/);
  assert.equal(describeError(new AggregateError([])), 'Nieznany błąd pobierania');
  assert.match(describeError(Object.assign(new Error('x'), { code: 'ENOSPC' })), /Brak miejsca na dysku/);
});

test('a game jar that is missing or cut off counts as not installed, so the next start downloads it again', () => {
  const root = tmpDir();
  const paths = { root, versions: path.join(root, 'versions') };
  const dir = path.join(paths.versions, '1.21.1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '1.21.1.json'), JSON.stringify({ id: '1.21.1', downloads: { client: { size: 10 } } }));
  assert.equal(gameJarOk(paths, '1.21.1'), false, 'no jar at all');
  fs.writeFileSync(path.join(dir, '1.21.1.jar'), 'abcd');
  assert.equal(gameJarOk(paths, '1.21.1'), false, 'a jar cut off after 4 bytes');
  fs.writeFileSync(path.join(dir, '1.21.1.jar'), '0123456789');
  assert.equal(gameJarOk(paths, '1.21.1'), true);
  // an old version file without sizes: any jar that is not empty passes
  fs.writeFileSync(path.join(dir, '1.21.1.json'), JSON.stringify({ id: '1.21.1' }));
  assert.equal(gameJarOk(paths, '1.21.1'), true);
  fs.writeFileSync(path.join(dir, '1.21.1.jar'), '');
  assert.equal(gameJarOk(paths, '1.21.1'), false);
  assert.equal(gameJarOk(paths, 'missing'), false);
});

test('validVersionJson removes an empty / cut-off version file so it is downloaded again', () => {
  const dir = tmpDir();
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, '');
  assert.equal(validVersionJson(bad), false);
  assert.equal(fs.existsSync(bad), false);
  const good = path.join(dir, 'good.json');
  fs.writeFileSync(good, JSON.stringify({ id: '1.20.1' }));
  assert.equal(validVersionJson(good), true);
  assert.equal(validVersionJson(path.join(dir, 'missing.json')), false);
});

test('Forge versions come from Maven metadata, marked with the recommended build', async () => {
  versions._cache.clear();
  const xml = '<metadata><versioning><versions><version>1.20.1-47.1.0</version><version>1.20.1-47.3.0</version><version>1.20.1-47.4.1</version><version>1.20.4-49.0.3</version><version>1.7.10-10.13.4.1614-1.7.10</version></versions></versioning></metadata>';
  const fetchFn = mockFetch([
    { match: /maven-metadata\.xml$/, body: xml },
    { match: /promotions_slim\.json$/, json: { promos: { '1.20.1-recommended': '47.3.0', '1.20.1-latest': '47.4.1' } } },
  ]);
  const list = await versions.forgeVersions('1.20.1', { fetchFn });
  assert.deepEqual(list.map((v) => v.version), ['47.4.1', '47.3.0', '47.1.0']);
  assert.equal(versions.pickLoaderVersion(list), '47.3.0');
  assert.deepEqual((await versions.forgeVersions('1.7.10', { fetchFn })).map((v) => v.version), ['10.13.4.1614-1.7.10']);
  versions._cache.clear();
});

test('Java runtime manifest is fetched from Mojang for this platform', async () => {
  assert.equal(runtimePlatform('win32', 'x64'), 'windows-x64');
  assert.equal(runtimePlatform('darwin', 'arm64'), 'mac-os-arm64');
  assert.equal(runtimePlatform('linux', 'x64'), 'linux');
  const fetchFn = mockFetch([
    { match: /all\.json$/, json: { 'windows-x64': { 'java-runtime-delta': [{ manifest: { url: 'https://piston-meta.mojang.com/v1/packages/abc/manifest.json' }, version: { name: '21.0.7' } }], 'jre-legacy': [] } } },
    { match: /manifest\.json$/, json: { files: { 'bin/javaw.exe': { type: 'file', downloads: { raw: { url: 'https://x/javaw.exe', sha1: 'a' } } } } } },
  ]);
  const m = await fetchRuntimeManifest('java-runtime-delta', { fetchFn, platform: 'win32', arch: 'x64' });
  assert.deepEqual([m.target, m.version.name, Object.keys(m.files)], ['java-runtime-delta', '21.0.7', ['bin/javaw.exe']]);
  await assert.rejects(fetchRuntimeManifest('jre-legacy', { fetchFn, platform: 'win32', arch: 'x64' }), /nie udostępnia Javy/);
  await assert.rejects(fetchRuntimeManifest('java-runtime-delta', { fetchFn: mockFetch([]), platform: 'win32', arch: 'x64' }), /błąd 404/);
});

test('a file that arrives damaged is fetched again by itself; any other trouble is an error at once', async () => {
  const good = Buffer.from('dzwiek '.repeat(4000));
  const hash = require('node:crypto').createHash('sha1').update(good).digest('hex');
  let asked = 0;
  let damaged = 1; // how many answers come damaged: the right length, one byte wrong
  const { srv, base } = await serve((req, res) => {
    asked += 1;
    const body = Buffer.from(good);
    if (asked <= damaged) body[100] ^= 1;
    res.writeHead(200, { 'content-length': body.length }).end(body);
  });
  const dir = tmpDir();
  const dispatcher = createDispatcher(4);
  const file = path.join(dir, 'a.ogg');
  const round = () => download({ url: `${base}/a.ogg`, destination: file, dispatcher, validator: { algorithm: 'sha1', hash } });
  try {
    await healing(round);
    assert.equal(asked, 2);
    assert.deepEqual(fs.readFileSync(file), good);
    // damaged every time: three rounds, then the player reads why
    fs.rmSync(file);
    asked = 0;
    damaged = 99;
    await assert.rejects(healing(round), (e) => /^Pobrany plik jest uszkodzony/.test(describeError(e)));
    assert.equal(asked, 3);
    // one damaged file among errors of another kind is not tried again
    let rounds = 0;
    const checksum = Object.assign(new Error('x'), { name: 'ChecksumNotMatchError' });
    await assert.rejects(healing(async () => { rounds += 1; throw new AggregateError([checksum, Object.assign(new Error('full'), { code: 'ENOSPC' })]); }), (e) => /Brak miejsca na dysku/.test(describeError(e)));
    assert.equal(rounds, 1);
    rounds = 0;
    await healing(async () => { rounds += 1; if (rounds < 3) throw new AggregateError([checksum, new AggregateError([checksum])]); });
    assert.equal(rounds, 3);
  } finally {
    srv.close();
    await dispatcher.close();
  }
});
