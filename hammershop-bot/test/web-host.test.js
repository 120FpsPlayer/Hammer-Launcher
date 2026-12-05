'use strict';

// The site on its own domain only: asked under the hosting's subdomain, the bare IP:port or www., it sends the visitor
// (and the launcher's requests, method kept) to PUBLIC_URL; the domain itself, the server's own localhost, a plain-http
// PUBLIC_URL and WEB_ANY_HOST=1 are answered as before.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

let site;
let port;
const saved = { publicUrl: env.web.publicUrl, anyHost: env.web.anyHost };

test.before(async () => {
  site = createWebServer({ level: () => null, log: () => {} });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  port = site.address().port;
});
test.after(() => {
  Object.assign(env.web, saved);
  site.close();
});
test.beforeEach(() => Object.assign(env.web, { publicUrl: 'https://hammerclient.com', anyHost: false }));

/** One raw request with the Host header a visitor's browser (or Cloudflare) would send. */
function ask(host, { method = 'GET', path = '/' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location ?? null }));
    });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  });
}

test('another address → the same page on hammerclient.com (method kept); the domain itself is answered', async () => {
  for (const host of ['hammerlauncher.freesrv.com', '144.217.75.212:9629', 'www.hammerclient.com', 'HAMMERLAUNCHER.FREESRV.COM']) {
    const r = await ask(host, { path: '/launcher?ref=abc' });
    assert.equal(r.status, 308, host);
    assert.equal(r.location, 'https://hammerclient.com/launcher?ref=abc', host);
  }
  const post = await ask('144.217.75.212:9629', { method: 'POST', path: '/api/launcher/bug' });
  assert.deepEqual(post, { status: 308, location: 'https://hammerclient.com/api/launcher/bug' }, 'a launcher POST is sent on as a POST');

  for (const host of ['hammerclient.com', 'Hammerclient.com', 'hammerclient.com:443', `127.0.0.1:${port}`, `localhost:${port}`]) {
    const r = await ask(host, { path: '/robots.txt' });
    assert.notEqual(r.status, 308, host);
    assert.equal(r.location, null, host);
  }
});

test('left alone: WEB_ANY_HOST=1, a plain-http PUBLIC_URL, no PUBLIC_URL', async () => {
  env.web.anyHost = true;
  assert.equal((await ask('hammerlauncher.freesrv.com', { path: '/robots.txt' })).status, 200);
  env.web.anyHost = false;
  for (const publicUrl of ['http://144.217.75.212:9629', '']) {
    env.web.publicUrl = publicUrl;
    assert.equal((await ask('hammerlauncher.freesrv.com', { path: '/robots.txt' })).status, 200, publicUrl || '(none)');
  }
});
