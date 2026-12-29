'use strict';

// „Układ HUD na kod” (src/web/hudcodes.js – the owner, 29 December: „wysyłasz znajomemu krótki kod i ma taki sam ekran jak Ty”):
// the same layout – the same code, nothing of a person in it, codes nobody uses go. Over real HTTP.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const hudcodes = require('../src/web/hudcodes');
const { createWebServer } = require('../src/web/server');

const MC = { Ola: '8667ba71b85a4004af54457a9734eed7', Kuba: '6ab4317889fd490597f60f67d9d76fd9' };
let site;
let base;
let ip = 0;

test.before(async () => {
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  website._setClient(guild.client);
  webStore.load();
  launcher.setProfileFetch(async () => ({ ok: true, status: 200, json: async () => ({ id: MC.Ola, name: 'Ola' }) }));
  site = createWebServer({ catalog: website.catalog, info: () => ({}), log: async () => null, plus: website.panelPlus });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => {
  site?.close();
  launcher.setProfileFetch(null);
});

async function call(method, pathname, { nick, body, headers = {} } = {}) {
  const res = await fetch(`${base}/api/launcher/${pathname}`, {
    method,
    headers: { 'x-forwarded-for': `10.9.${Math.floor(++ip / 250)}.${ip % 250}`, ...(nick && { 'x-hammer-session': sessions.issue({ mc: MC[nick], name: nick }).session }), ...(body && { 'content-type': 'application/json' }), ...headers },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}
const LOOK = { accent: 'orange', font: 'hammer', style: 'classic', glass: 'light', blur: 70, clear: 55, round: 80, shine: 62, shadow: 40, color: 0xffffff };
const layout = (more = {}) => ({
  v: 1, h: 540, scale: 1, look: { ...LOOK },
  m: { fps: { on: true, x: -1, y: -1 }, coords: { on: false, x: 0.12345678, y: 1, s: { scale: 1.25, layout: 'three_lines', 'text_color.chroma': true, text_color: 4294945600 } }, streamer: { x: 0.5, y: 0 } },
  ...more,
});
const files = () => fs.readdirSync(path.join(db.dataDir, 'hud')).sort();

test('a layout gets a short code, the friend gets the very same layout – and the same layout always has the same code', async () => {
  const { status, body } = await call('POST', 'hud', { nick: 'Ola', body: { layout: layout() } });
  assert.equal(status, 200, JSON.stringify(body));
  assert.match(body.code, /^HUD-[2-9BCDFGHJKMNPQRSTVWXZ]{4}-[2-9BCDFGHJKMNPQRSTVWXZ]{4}$/);
  assert.deepEqual(files(), [`${body.code}.json`]);
  // no sign-in is needed to look; small letters, no dashes, spaces – as people type
  for (const typed of [body.code, body.code.toLowerCase(), body.code.replaceAll('-', ''), ` ${body.code.replaceAll('-', ' ')} `]) {
    const got = await call('GET', `hud?code=${encodeURIComponent(typed)}`);
    assert.equal(got.status, 200, typed);
    assert.equal(got.body.code, body.code);
    const want = layout();
    want.m.coords.x = 0.1235; // (a tenth of a pixel is enough)
    assert.deepEqual(got.body.layout, want);
  }
  // another player with the same screen, the fields in another order: one file, one code
  const other = layout();
  other.m = Object.fromEntries(Object.entries(other.m).reverse());
  assert.equal((await call('POST', 'hud', { nick: 'Kuba', body: { layout: other } })).body.code, body.code);
  assert.equal(files().length, 1);
  assert.notEqual((await call('POST', 'hud', { nick: 'Ola', body: { layout: layout({ scale: 1.1 }) } })).body.code, body.code);
});

test('nothing but ids, numbers and switches is kept; what is no layout is refused', async () => {
  const bad = [
    null, [], {}, layout({ v: 2 }), layout({ h: 'x' }), layout({ scale: 9 }), layout({ m: {} }), layout({ m: [] }), layout({ look: { ...LOOK, color: -1 } }), layout({ look: { ...LOOK, accent: 'Ola z Krakowa' } }),
    layout({ m: { fps: { on: 'yes', x: 0, y: 0 } } }), layout({ m: { fps: { on: true, x: 2, y: 0 } } }), layout({ m: { fps: { on: true, x: 0 } } }), layout({ m: { 'my server': { x: 0, y: 0 } } }),
    layout({ m: { fps: { x: 0, y: 0, s: { alias: 'Mój nick' } } } }), layout({ m: { fps: { x: 0, y: 0, s: { a: { b: 1 } } } } }), layout({ m: { fps: { x: 0, y: 0, s: { a: null } } } }),
    layout({ m: Object.fromEntries(Array.from({ length: 121 }, (_, i) => [`m${i}`, { x: 0, y: 0 }])) }),
  ];
  const before = files().length;
  for (const b of bad) {
    const res = await call('POST', 'hud', { nick: 'Ola', body: { layout: b } });
    assert.equal(res.status, 400, JSON.stringify(b));
    assert.match(res.body.error, /^Nieprawidłowy układ HUD/);
  }
  assert.equal(files().length, before);
  // fields nobody knows are left out
  const extra = layout({ scale: 0.8, nick: 'Ola', server: 'mc.example.com' });
  extra.m.fps.note = 'x';
  const { code } = (await call('POST', 'hud', { nick: 'Ola', body: { layout: extra } })).body;
  assert.doesNotMatch(fs.readFileSync(path.join(db.dataDir, 'hud', `${code}.json`), 'utf8'), /Ola|example|note|8667ba71/);
});

test('who has no sign-in makes no code; a code that is not there says so; too many in a day wait for tomorrow', async () => {
  assert.equal((await call('POST', 'hud', { body: { layout: layout() } })).status, 401);
  for (const typed of ['HUD-2222-2222', 'HUD-0000-1111', 'HUD-../../web', '', 'KORONA']) {
    const res = await call('GET', `hud?code=${encodeURIComponent(typed)}`);
    assert.deepEqual([res.status, res.body.error], [404, hudcodes.NONE], typed);
  }
  const now = Date.now();
  hudcodes.forget();
  for (let i = 0; i < hudcodes.A_DAY; i += 1) hudcodes.save(MC.Kuba, layout({ h: 600 + i }), now);
  assert.throws(() => hudcodes.save(MC.Kuba, layout({ h: 5000 }), now), { status: 429 });
  assert.match(hudcodes.save(MC.Kuba, layout({ h: 600 }), now), /^HUD-/, 'one that is there already is no new one');
  assert.match(hudcodes.save(MC.Kuba, layout({ h: 5000 }), now + 86_400_000), /^HUD-/);
});

test('a code lives as long as somebody uses it; the ones used longest ago make room', () => {
  hudcodes.forget();
  fs.rmSync(path.join(db.dataDir, 'hud'), { recursive: true, force: true });
  const day = 86_400_000;
  const start = Date.now() - 400 * day;
  const old = hudcodes.save(MC.Ola, layout({ h: 700 }), start);
  const liked = hudcodes.save(MC.Ola, layout({ h: 701 }), start);
  const at = (code) => path.join(db.dataDir, 'hud', `${code}.json`);
  for (const code of [old, liked]) fs.utimesSync(at(code), start / 1000, start / 1000);
  hudcodes.forget(); // the bot was started again: the times are read from the files
  assert.ok(hudcodes.find(liked, start + 300 * day));
  hudcodes.sweep(start + 390 * day);
  assert.equal(fs.existsSync(at(old)), false);
  assert.ok(hudcodes.find(liked, start + 390 * day));
  assert.equal(hudcodes.find(old), null);
  // a file somebody has broken is no layout
  fs.writeFileSync(at(liked), '{"v":1');
  assert.equal(hudcodes.find(liked), null);
});

test('two layouts never share a code, also when the first eight signs are the same', () => {
  hudcodes.forget();
  const mine = layout({ h: 811 });
  const text = JSON.stringify(hudcodes.clean(mine));
  const code = hudcodes.codeFor(text);
  fs.mkdirSync(path.join(db.dataDir, 'hud'), { recursive: true });
  fs.writeFileSync(path.join(db.dataDir, 'hud', `${code}.json`), JSON.stringify(hudcodes.clean(layout({ h: 812 }))));
  const second = hudcodes.save(MC.Ola, mine);
  assert.equal(second, hudcodes.codeFor(text, 1));
  assert.equal(hudcodes.find(second).h, 811);
  assert.equal(hudcodes.find(code).h, 812);
});

test('typed into the launcher\'s „Mam kod”, it says where it goes', async () => {
  for (const from of [undefined, 'shop']) {
    const res = await call('POST', 'items/redeem', { headers: { 'x-minecraft-token': 'token' }, body: { code: 'hud-7k2m-9qxr', from } });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /^To kod układu HUD – wklej go w grze: Edytor HUD → „Kod”/);
  }
});
