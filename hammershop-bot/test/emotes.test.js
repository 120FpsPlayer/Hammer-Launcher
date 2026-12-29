'use strict';

// Emotki – POST /api/launcher/emote and GET /api/launcher/emotes (src/web/launcher.js): Hammer Client says which emote
// its player shows (a few free for everyone, four with Hammer+, the rest bought in the Sklep), other Hammer Clients
// nearby ask about once a second.
// Over real HTTP (a local server), so keep the real fetch the test setup replaces.
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const shop = require('../src/web/shop');
const plusset = require('../src/web/plusset');
const { plain, theirs } = require('./helpers/seasonIds');
const { createWebServer } = require('../src/web/server');

const account = () => crypto.randomBytes(16).toString('hex'); // a Minecraft UUID nobody has used yet
const dashed = (mc) => `${mc.slice(0, 8)}-${mc.slice(8, 12)}-${mc.slice(12, 16)}-${mc.slice(16, 20)}-${mc.slice(20)}`;
const running = new Set(); // the accounts whose Hammer+ runs (the website's panelPlus.running)

let site;
let base;
let ip = 0;
let from; // every test calls from its own address, so the per-IP limits of one never reach another

test.before(async () => {
  webStore.load();
  site = createWebServer({ featured: () => [], plus: { running: (mc) => running.has(mc) } });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => site?.close());

function reset() {
  from = `10.61.0.${++ip}`;
}

/** → { status, body, headers } */
async function call(method, path, { session, body, raw, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'x-forwarded-for': from, 'user-agent': 'HammerClient/2.6.0', ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: raw ? body : JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed, headers: res.headers };
}
const isError = (res, status, pattern) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body), ['error'], 'errors are { error }');
  assert.match(res.body.error, pattern);
};

/** A player signed in to the community (the session the mod already uses for friends); plus: Hammer+ runs. */
function player({ plus = true } = {}) {
  const mc = account();
  if (plus) running.add(mc);
  const { session } = sessions.issue({ mc, name: `Gracz${ip}` });
  return { mc, session, emote: (emote) => call('POST', '/api/launcher/emote', { session, body: { emote } }) };
}
const emotes = async (...who) => call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`);
/** The emotes a player needs Hammer+ or a purchase for: all but the free ones and the seasons'. Hammer+ lends every one (src/web/plusset.js). */
const PLUS_EMOTES = plain('emote', launcher.EMOTES).filter((id) => !launcher.FREE_EMOTES.includes(id));
/** Buys every one of them, with młotki – at the Hammer+ price. */
function ownAll(p) {
  shop.grant({ mc: p.mc, name: 'Kolekcjoner' }, 100_000);
  for (const id of PLUS_EMOTES) shop.buy({ mc: p.mc, name: 'Kolekcjoner' }, `emote/${id}`, { plus: true });
}

/** Runs fn with Date.now moved ms ahead of the real clock. */
async function later(ms, fn) {
  const clock = Date.now;
  Date.now = () => clock() + ms;
  try {
    return await fn();
  } finally {
    Date.now = clock;
  }
}

const OLD_EMOTES = ['wave', 'dance', 'clap', 'cheer', 'bow', 'facepalm', 'point', 'dab']; // all an older Hammer Client knows

test('the emote lists: the free ones first, the first eight Hammer+ ones as they were – and the same as in Hammer Client', () => {
  assert.deepEqual(launcher.FREE_EMOTES, ['nod', 'headshake', 'shrug']);
  assert.ok(Object.isFrozen(launcher.FREE_EMOTES) && Object.isFrozen(launcher.EMOTES));
  assert.deepEqual(launcher.EMOTES.slice(0, launcher.FREE_EMOTES.length), launcher.FREE_EMOTES, 'free first, as on the wheel');
  assert.deepEqual(launcher.EMOTES.slice(3, 11), OLD_EMOTES, 'older clients keep working');
  assert.equal(new Set(launcher.EMOTES).size, launcher.EMOTES.length, 'no emote twice');
  assert.equal(plain('emote', launcher.EMOTES).length, 24, '3 free + 21 Hammer+ – three full pages of the wheel');
  assert.deepEqual(launcher.EMOTES.slice(24), ['s1forging', 's2skate', 's3swim'], 'then the seasons’');
  for (const id of launcher.EMOTES) assert.match(id, /^[a-z0-9]{2,16}$/);
  // The mod's own lists (hammer-client/…/core/Emotes.java: FREE and IDS) – a new emote needs both sides.
  const mod = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Emotes.java');
  if (fs.existsSync(mod)) {
    const src = fs.readFileSync(mod, 'utf8');
    const list = (name) => [...src.match(new RegExp(`List<String> ${name} = List\\.of\\(([^)]*)\\)`))[1].matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]);
    assert.deepEqual(list('FREE'), launcher.FREE_EMOTES);
    assert.deepEqual(theirs('emote', list('IDS')), plain('emote', launcher.EMOTES));
  }
});

test('POST emote: a free emote needs only the session – without Hammer+ too; the rest need Hammer+ or the Sklep; an unknown one is refused', async (t) => {
  reset();
  const free = player({ plus: false });
  const other = player({ plus: false });
  for (const [n, id] of launcher.FREE_EMOTES.entries()) {
    await later(n * 1300, async () => {
      const res = await free.emote(id);
      assert.equal(res.status, 200, id);
      assert.deepEqual(res.body, { ok: true });
      assert.equal((await emotes(free.mc, other.mc)).body.emotes[free.mc].emote, id, 'others see it');
    });
  }
  await later(4000, async () => {
    isError(await other.emote('floss'), 403, /„Floss” jest w Hammer\+ .+ albo kup to w Sklepie/);
    isError(await other.emote('wave'), 403, /„Machanie” jest w Hammer\+/);
    assert.deepEqual((await emotes(other.mc)).body.emotes, {}, 'a refused one is not shown');
    isError(await other.emote('moonwalk'), 400, /Nieznana emotka/);
    assert.equal((await other.emote('shrug')).status, 200, 'a free one right after a refused one');
    isError(await call('POST', '/api/launcher/emote', { body: { emote: 'nod' } }), 401, /Sesja launchera wygasła/);
  });
  // With Hammer+ all of them play – but one the owner took out only once bought (with Hammer+ for less).
  shop.setSettings({ plus: { 'emote/floss': false } });
  t.after(() => shop.setSettings({ plus: { 'emote/floss': true } }));
  assert.deepEqual(launcher.EMOTES.filter((id) => plusset.coversSlot('emote', id)), PLUS_EMOTES.filter((id) => id !== 'floss'));
  const plusPlayer = player();
  for (const [n, id] of ['wave', 'chicken', 'nod'].entries()) {
    await later(n * 1300, async () => assert.equal((await plusPlayer.emote(id)).status, 200, id));
  }
  await later(7 * 1300, async () => isError(await plusPlayer.emote('floss'), 403, /„Floss” nie wchodzi w Hammer\+ – kupisz to w Sklepie/));
  shop.grant({ mc: plusPlayer.mc, name: 'Gracz' }, 75);
  assert.equal(shop.buy({ mc: plusPlayer.mc, name: 'Gracz' }, 'emote/floss', { plus: true }).price, 75);
  await later(8 * 1300, async () => assert.equal((await plusPlayer.emote('floss')).status, 200, 'bought'));
  // A free player who bought one plays that one – Hammer+ or not.
  shop.grant({ mc: other.mc, name: 'Gracz' }, 150);
  assert.equal(shop.buy({ mc: other.mc, name: 'Gracz' }, 'emote/robot').price, 150);
  await later(9 * 1300, async () => assert.equal((await other.emote('robot')).status, 200));
});

test('POST emote: a Hammer+ player starts one, others see it with how long ago it started, null stops it', async () => {
  reset();
  const a = player();
  const b = player();
  ownAll(a);
  ownAll(b);
  const before = Date.now();
  const res = await a.emote('wave');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const seen = await emotes(a.mc, b.mc, 'nie-uuid', '__proto__');
  assert.equal(seen.status, 200);
  assert.equal(seen.headers.get('cache-control'), 'no-store');
  assert.equal(seen.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(Object.keys(seen.body).sort(), ['emotes', 'now']);
  assert.ok(seen.body.now >= before && seen.body.now <= Date.now(), 'now is the server\'s time in ms');
  assert.deepEqual(Object.keys(seen.body.emotes), [a.mc], 'only who shows one – nothing for the rest');
  assert.equal(seen.body.emotes[a.mc].emote, 'wave');
  assert.ok(seen.body.emotes[a.mc].ago >= 0 && seen.body.emotes[a.mc].ago < 5000);

  // Under the spelling asked for (with dashes, capital letters).
  const spelled = dashed(a.mc).toUpperCase();
  assert.deepEqual(Object.keys((await emotes(spelled)).body.emotes), [spelled]);

  // Every emote id is taken; a new one replaces the old (after the gap); null stops it at once.
  await later(1300, async () => {
    assert.equal((await b.emote('dab')).status, 200);
    assert.equal((await a.emote('dance')).status, 200);
    const both = (await emotes(a.mc, b.mc)).body.emotes;
    assert.deepEqual([both[a.mc].emote, both[b.mc].emote], ['dance', 'dab']);
    assert.ok(both[a.mc].ago >= 0 && both[a.mc].ago < 1000, 'a new emote starts again');
  });
  await later(2600, async () => {
    assert.deepEqual((await a.emote(null)).body, { ok: true });
    assert.deepEqual(Object.keys((await emotes(a.mc, b.mc)).body.emotes), [b.mc], 'stopped: gone for the others');
    assert.equal((await b.emote(null)).status, 200);
    assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {});
  });
  for (const [n, id] of plain('emote', launcher.EMOTES).entries()) {
    await later(4000 + n * 1300, async () => {
      assert.equal((await a.emote(id)).status, 200, id);
      assert.equal((await emotes(a.mc)).body.emotes[a.mc].emote, id);
    });
  }
});

test('POST emote: 401 without a session, 403 without Hammer+ (stopping still works), 400 for anything but an emote id', async () => {
  reset();
  isError(await call('POST', '/api/launcher/emote', { body: { emote: 'wave' } }), 401, /Sesja launchera wygasła/);
  isError(await call('POST', '/api/launcher/emote', { session: 'HL1.nieprawda.xyz', body: { emote: 'wave' } }), 401, /Sesja launchera wygasła/);
  const old = sessions.issue({ mc: account(), name: 'Stary' }, Date.now() - 8 * 86_400_000).session; // a week and a day old
  isError(await call('POST', '/api/launcher/emote', { session: old, body: { emote: 'wave' } }), 401, /Sesja launchera wygasła/);

  const free = player({ plus: false });
  isError(await free.emote('wave'), 403, /„Machanie” jest w Hammer\+/);
  assert.deepEqual((await emotes(free.mc)).body.emotes, {});
  assert.deepEqual((await free.emote(null)).body, { ok: true }, 'stopping never needs Hammer+');

  // Hammer+ ends in the middle of an emote: stopping it works, a new one is refused.
  const ending = player();
  assert.equal((await ending.emote('cheer')).status, 200);
  running.delete(ending.mc);
  await later(1300, async () => {
    isError(await ending.emote('dance'), 403, /„Taniec” jest w Hammer\+/);
    assert.equal((await ending.emote(null)).status, 200);
    assert.deepEqual((await emotes(ending.mc)).body.emotes, {});
  });

  const a = player();
  for (const emote of ['taniec', 'WAVE', '', 5, true, ['wave'], { id: 'wave' }, '__proto__', 'constructor']) {
    isError(await a.emote(emote), 400, new RegExp(`Nieznana emotka\\. Do wyboru: ${launcher.EMOTES.join(', ')} – albo null`));
  }
  isError(await call('POST', '/api/launcher/emote', { session: a.session, body: {} }), 400, /Brakuje pola „emote”/);
  isError(await call('POST', '/api/launcher/emote', { session: a.session, body: ['wave'] }), 400, /obiekt JSON/);
  isError(await call('POST', '/api/launcher/emote', { session: a.session, body: '{"emote":', raw: true }), 400, /Nieprawidłowy JSON/);
  isError(await call('POST', '/api/launcher/emote', { session: a.session, body: { emote: 'wave', pad: 'x'.repeat(2000) } }), 413, /Za dużo danych/);
  assert.deepEqual((await emotes(a.mc)).body.emotes, {}, 'nothing was stored by a refused call');
  // The methods: POST emote, GET emotes – nothing else.
  isError(await call('GET', '/api/launcher/emote'), 405, /Niedozwolona metoda/);
  isError(await call('POST', '/api/launcher/emotes', { body: {} }), 405, /Niedozwolona metoda/);
  isError(await call('PUT', '/api/launcher/emote', { session: a.session, body: { emote: 'wave' } }), 405, /Niedozwolona metoda/);
  // The launcher's window may send the session header.
  const preflight = await call('OPTIONS', '/api/launcher/emote', { headers: { origin: 'app://x', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-hammer-session, content-type' } });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /x-hammer-session/);
});

test('POST emote: a start 1.2 s after the last start or stop at the soonest, a stop always – and a limit per address', async () => {
  reset();
  const a = player();
  assert.equal(launcher.EMOTE_GAP_MS, 1200);
  assert.equal((await a.emote('wave')).status, 200);
  isError(await a.emote('dance'), 429, /Zwolnij trochę/);
  assert.equal((await emotes(a.mc)).body.emotes[a.mc].emote, 'wave', 'the refused change changed nothing');
  await later(900, async () => isError(await a.emote('dance'), 429, /Zwolnij/));
  await later(1250, async () => assert.equal((await a.emote('dance')).status, 200));
  // Stopped a moment after it started (the player walked off): taken at once, nobody sees them dance on.
  await later(1400, async () => {
    assert.equal((await a.emote(null)).status, 200);
    assert.deepEqual((await emotes(a.mc)).body.emotes, {});
    // stopping again and again does not open the gap for the next start
    assert.equal((await a.emote(null)).status, 200);
    isError(await a.emote('wave'), 429, /Zwolnij/);
  });
  await later(2700, async () => {
    assert.equal((await a.emote('wave')).status, 200);
    assert.equal((await emotes(a.mc)).body.emotes[a.mc].emote, 'wave');
  });
  // Another account is not slowed down by this one.
  const b = player();
  assert.equal((await b.emote('clap')).status, 200);
  // A stop when nothing runs (any more) changes nothing – and does not hold the next start back.
  const c = player();
  assert.equal((await c.emote(null)).status, 200);
  assert.equal((await c.emote('clap')).status, 200);

  // Per address: 120 changes a minute (many accounts behind one address), then 429 for all of them.
  reset();
  const crowd = Array.from({ length: 120 }, () => player());
  const answers = await Promise.all(crowd.map((p) => p.emote('wave')));
  assert.ok(answers.every((r) => r.status === 200));
  isError(await player().emote('wave'), 429, /Zwolnij trochę/);
  from = '10.62.0.1';
  assert.equal((await player().emote('wave')).status, 200, 'another address is not affected');
});

test('GET emotes: an emote is shown for 10 seconds after it started, then forgotten – public, at most 100 accounts', async () => {
  reset();
  assert.equal(launcher.EMOTE_MS, 10_000);
  const a = player();
  const b = player();
  assert.equal((await a.emote('clap')).status, 200);
  await later(9_000, async () => {
    const { body } = await emotes(a.mc);
    assert.equal(body.emotes[a.mc].emote, 'clap');
    assert.ok(body.emotes[a.mc].ago >= 9_000 && body.emotes[a.mc].ago < 10_000, `ago ${body.emotes[a.mc].ago}`);
    assert.equal((await b.emote('cheer')).status, 200);
  });
  await later(10_500, async () => {
    const { body } = await emotes(a.mc, b.mc);
    assert.deepEqual(Object.keys(body.emotes), [b.mc], 'more than 10 s old: gone');
  });
  await later(19_100, async () => assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {}));
  // Long after (a sweep runs), the account can start the next one at once.
  await later(60_000, async () => {
    assert.equal((await a.emote('wave')).status, 200);
    assert.equal((await emotes(a.mc)).body.emotes[a.mc].emote, 'wave');
  });

  // Nobody asked: an empty answer. More than 100 accounts: 400; exactly 100: fine.
  assert.deepEqual((await call('GET', '/api/launcher/emotes')).body.emotes, {});
  isError(await emotes(...Array.from({ length: 101 }, account)), 400, /Najwyżej 100 kont/);
  assert.equal((await emotes(...Array.from({ length: 100 }, account))).status, 200);
  assert.equal((await call('HEAD', `/api/launcher/emotes?uuids=${a.mc}`)).status, 200);
});

test('GET emotes: Hammer Client asks every second – 900 a minute per address (players near each other behind one address), outside the general launcher limit', async () => {
  reset();
  const a = player();
  assert.equal((await a.emote('dance')).status, 200);
  const asks = await Promise.all(Array.from({ length: 900 }, () => emotes(a.mc)));
  assert.ok(asks.every((r) => r.status === 200 && r.body.emotes[a.mc]?.emote === 'dance'));
  isError(await emotes(a.mc), 429, /Zwolnij trochę/);
  // The launcher's other calls from the same home still work (the general 120 a minute is untouched).
  assert.equal((await call('GET', '/api/launcher/health')).status, 200);
  from = '10.62.0.2';
  assert.equal((await emotes(a.mc)).status, 200, 'another address is not affected');
});

test('emotes are never written down', async () => {
  reset();
  const a = player();
  assert.equal((await a.emote('cheer')).status, 200);
  webStore.flush();
  const file = JSON.parse(require('node:fs').readFileSync(require('node:path').join(process.env.HS_DATA_DIR, 'web.json'), 'utf8'));
  delete file.shop; // (what was bought in the tests above)
  assert.ok(!JSON.stringify(file).includes('cheer'), 'nothing about emotes in data/web.json');
});
