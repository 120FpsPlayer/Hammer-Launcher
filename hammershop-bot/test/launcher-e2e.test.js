'use strict';

// End to end, the two real programs: Hammer Launcher's own website client (hammer-launcher/src/main/shopapi.js) against
// this bot's real website server – the release the owner publishes, the premiere switch, the featured servers, and the
// update feed the installed launchers read (latest.yml + the installer's bytes). Nothing faked between the two.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const webStore = require('../src/web/store');
const releases = require('../src/web/releases');
const { createWebServer } = require('../src/web/server');

const LAUNCHER = path.join(__dirname, '..', '..', 'hammer-launcher');
const haveLauncher = fs.existsSync(path.join(LAUNCHER, 'src', 'main', 'shopapi.js'));
const FILE = 'Hammer-Launcher-Setup-2.14.0.exe';

let site;
let base;
let shop;
const bytes = crypto.randomBytes(256 * 1024);

test.before(async () => {
  webStore.load();
  site = createWebServer({ level: async () => null, log: () => {} });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  if (haveLauncher) {
    const { createShopApi } = require(path.join(LAUNCHER, 'src', 'main', 'shopapi.js'));
    shop = createShopApi({ config: { website: base }, version: '2.14.0' }); // plain http is allowed for a site on this computer
  }
});
test.after(() => site?.close());

test('the launcher reads the site: no release yet → news without one; featured servers answer', { skip: !haveLauncher && 'hammer-launcher is not next to the bot' }, async () => {
  assert.equal(shop.base(), `${base}/api/launcher`);
  const news = await shop.getNews();
  assert.equal(news.release, null);
  assert.deepEqual(news.premiere, { locked: false, label: null });
  assert.ok(Array.isArray(news.news));
  const featured = await shop.getFeatured();
  assert.ok(Array.isArray(featured.servers ?? featured), JSON.stringify(featured).slice(0, 200));
});

test('published + locked for the premiere: the launcher sees the version, installed launchers update with the exact bytes; open → the same', { skip: !haveLauncher && 'hammer-launcher is not next to the bot' }, async () => {
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf(FILE), bytes);
  await releases.publish({ version: '2.14.0', file: FILE, notes: 'Premiera' });
  webStore.setPremiere(true, '1');

  const news = await shop.getNews();
  assert.equal(news.release.version, '2.14.0');
  assert.equal(news.premiere.locked, true);

  // latest.yml – what electron-updater's generic provider reads (selfupdate.js): version, file and its sha512
  const yml = await (await fetch(`${base}/updates/latest.yml`)).text();
  assert.match(yml, /^version: 2\.14\.0$/m);
  const sha512 = crypto.createHash('sha512').update(bytes).digest('base64');
  assert.ok(yml.includes(`sha512: ${sha512}`), 'the hash the updater checks is the installer\'s');
  assert.match(yml, new RegExp(`url: ${FILE.replace(/\./g, '\\.')}`));
  // the installer itself, whole and resumed (Range) – while the premiere is locked: for the launcher's own updater (the
  // very User-Agent selfupdate.js sends) – a link passed around goes to the start page until the premiere
  const { userAgent } = require(path.join(LAUNCHER, 'src', 'main', 'net.js'));
  const updater = { 'user-agent': userAgent('2.13.0') };
  const whole = Buffer.from(await (await fetch(`${base}/updates/${FILE}`, { headers: updater })).arrayBuffer());
  assert.ok(whole.equals(bytes), 'the bytes the hash names');
  const passedAround = await fetch(`${base}/updates/${FILE}`, { redirect: 'manual' });
  assert.equal(passedAround.headers.get('location'), '/?download=soon', 'not the file before the premiere');
  const part = await fetch(`${base}/updates/${FILE}`, { headers: { ...updater, range: 'bytes=1000-1999' } });
  assert.equal(part.status, 206);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(bytes.subarray(1000, 2000)));
  // the website's button waits, the launcher's update does not
  const button = await fetch(`${base}/download`, { redirect: 'manual' });
  assert.equal(button.headers.get('location'), '/?download=soon');

  webStore.setPremiere(false, '1');
  assert.equal((await shop.getNews()).premiere.locked, false);
  const open = await fetch(`${base}/download`, { redirect: 'manual' });
  assert.notEqual(open.headers.get('location'), '/?download=soon');
  assert.ok(Buffer.from(await (await fetch(`${base}/updates/${FILE}`)).arrayBuffer()).equals(bytes), 'after the premiere: for everybody');
});
