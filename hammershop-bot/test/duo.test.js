'use strict';

// Emotki w duecie and Reakcje – POST /api/launcher/duo, POST /api/launcher/react and what GET /api/launcher/emotes
// says about them (src/web/launcher.js): one Hammer Client player invites another to a duo emote, the invited one
// accepts and both play it from the same moment; a reaction pops up above a player's head. Over real HTTP (a local
// server), so keep the real fetch the test setup replaces.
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
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const sessions = require('../src/web/launcherSession');
const { createWebServer } = require('../src/web/server');

/** A Minecraft account nobody has used yet – a real (version 4) one, as Hammer Launcher accounts are. */
const account = () => {
  const hex = crypto.randomBytes(16).toString('hex');
  return `${hex.slice(0, 12)}4${hex.slice(13)}`;
};
const dashed = (mc) => `${mc.slice(0, 8)}-${mc.slice(8, 12)}-${mc.slice(12, 16)}-${mc.slice(16, 20)}-${mc.slice(20)}`;
const running = new Set(); // the accounts whose Hammer+ runs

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
  from = `10.71.0.${++ip}`;
}

/** → { status, body, headers } */
async function call(method, where, { session, body, headers = {} } = {}) {
  const res = await fetch(base + where, {
    method,
    headers: { 'x-forwarded-for': from, 'user-agent': 'HammerClient/2.9.0', ...(session && { 'x-hammer-session': session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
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

let n = 0;
/** A player with the community session; plus: Hammer+ runs; playing: announced as playing on Hammer Client. */
async function player({ plus = false, playing = true } = {}) {
  const mc = account();
  if (plus) running.add(mc);
  const { session } = sessions.issue({ mc, name: `Duet${++n}` });
  const me = {
    mc,
    session,
    announce: () => call('PUT', '/api/launcher/presence', { session, body: { me: mc, uuids: [] } }),
    emote: (emote) => call('POST', '/api/launcher/emote', { session, body: { emote } }),
    invite: (emote, to) => call('POST', '/api/launcher/duo', { session, body: { invite: emote, ...(to !== undefined && { to }) } }),
    accept: (who) => call('POST', '/api/launcher/duo', { session, body: { accept: who } }),
    react: (reaction) => call('POST', '/api/launcher/react', { session, body: { reaction } }),
    /** What this player's Hammer Client learns from its poll about the others (it sends its own session along). */
    poll: (...who) => call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`, { session }),
  };
  if (playing) assert.equal((await me.announce()).status, 200);
  return me;
}
const emotes = async (...who) => call('GET', `/api/launcher/emotes?uuids=${who.join(',')}`);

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

test('the lists: three duo emotes (one free), eight reactions – the same as in Hammer Client, and the paid duo emotes are sold and go on codes', () => {
  assert.deepEqual(launcher.FREE_DUO_EMOTES, ['highfive']);
  assert.deepEqual(launcher.DUO_EMOTES, ['highfive', 'hug', 'duodance']);
  assert.deepEqual(launcher.REACTIONS, ['gg', 'heart', 'laugh', 'thumbsup', 'wow', 'sad', 'fire', 'hammer']);
  assert.ok(Object.isFrozen(launcher.DUO_EMOTES) && Object.isFrozen(launcher.FREE_DUO_EMOTES) && Object.isFrozen(launcher.REACTIONS));
  for (const id of launcher.DUO_EMOTES) assert.ok(!launcher.EMOTES.includes(id), `${id} is not an emote to start alone`);
  // Sold one by one and handed out on codes, with Polish names; the free one is neither.
  for (const id of ['hug', 'duodance']) {
    assert.ok(codes.UNLOCK_EMOTES.includes(id), id);
    assert.match(codes.NAMES.emote[id], /^[A-ZŁŚŻ]/);
    const entry = shop.BUILT_IN.find((e) => e.key === `emote/${id}`);
    assert.equal(entry?.kind, 'emote');
    assert.equal(entry.name, codes.NAMES.emote[id]);
    assert.equal(shop.KINDS[entry.priceKind].price, 150, 'the default price of an emote');
  }
  assert.deepEqual([codes.NAMES.emote.hug, codes.NAMES.emote.duodance], ['Przytulas', 'Taniec we dwoje']);
  assert.deepEqual(codes.DUO_EMOTES, launcher.DUO_EMOTES.filter((e) => !launcher.FREE_DUO_EMOTES.includes(e)));
  assert.ok(!codes.UNLOCK_EMOTES.includes('highfive') && !shop.BUILT_IN.some((e) => e.id === 'highfive'), 'the free one is not for sale');
  // the launcher marks them „w duecie” on the shelves: only they carry `duo`
  const shelf = shop.catalogue({ mc: account(), name: 'Półka' }).filter((e) => e.kind === 'emote');
  assert.deepEqual(shelf.filter((e) => e.duo).map((e) => e.id), ['hug', 'duodance']);
  assert.ok(shelf.filter((e) => !e.duo).every((e) => !Object.hasOwn(e, 'duo')));
  // The mod's own lists (hammer-client/…/core/Emotes.java and Reactions.java) – a new one needs both sides.
  const core = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core');
  const list = (file, name) => {
    const src = fs.readFileSync(path.join(core, file), 'utf8');
    return [...src.match(new RegExp(`List<String> ${name} = List\\.of\\(([^)]*)\\)`))[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  };
  if (fs.existsSync(path.join(core, 'Reactions.java'))) {
    assert.deepEqual(list('Emotes.java', 'FREE_DUO'), launcher.FREE_DUO_EMOTES);
    assert.deepEqual(list('Emotes.java', 'DUO'), launcher.DUO_EMOTES);
    assert.deepEqual(list('Reactions.java', 'IDS'), launcher.REACTIONS);
  }
});

test('a duo: the invite waits for the invited player\'s poll, accepting starts the emote for both at the same moment, each with their role', async () => {
  reset();
  const a = await player();
  const b = await player();
  const c = await player();
  const invited = await a.invite('highfive', dashed(b.mc).toUpperCase());
  assert.equal(invited.status, 200, JSON.stringify(invited.body));
  assert.deepEqual(invited.body, { ok: true, expires: launcher.DUO_INVITE_MS });
  assert.equal(invited.headers.get('cache-control'), 'no-store');

  // Only the invited player's poll carries it; nobody plays anything yet.
  const seen = await b.poll(a.mc, c.mc);
  assert.deepEqual(Object.keys(seen.body).sort(), ['emotes', 'invite', 'now']);
  assert.deepEqual(seen.body.emotes, {});
  assert.equal(seen.body.invite.from, a.mc);
  assert.equal(seen.body.invite.emote, 'highfive');
  assert.ok(seen.body.invite.ago >= 0 && seen.body.invite.ago < 3000);
  assert.equal(seen.body.invite.left, launcher.DUO_INVITE_MS - seen.body.invite.ago);
  assert.deepEqual(Object.keys((await c.poll(a.mc, b.mc)).body).sort(), ['emotes', 'now'], 'nothing for a bystander');
  assert.deepEqual(Object.keys((await a.poll(b.mc)).body).sort(), ['emotes', 'now'], 'nor for who invited');
  assert.deepEqual(Object.keys((await emotes(a.mc, b.mc)).body).sort(), ['emotes', 'now'], 'a poll without the session (an older Hammer Client) gets the answer it always got');
  assert.deepEqual(Object.keys((await call('GET', `/api/launcher/emotes?uuids=${a.mc}&me=${b.mc}`)).body).sort(), ['emotes', 'now'], 'nobody else learns who invites b');
  assert.deepEqual(Object.keys((await call('GET', `/api/launcher/emotes?uuids=${a.mc}`, { session: 'HL1.nieprawda.xyz' })).body).sort(), ['emotes', 'now'], 'a false session: no invite, no error');

  // Only the invited account can accept – and only that invite.
  isError(await c.accept(a.mc), 410, /zaproszenie już wygasło/);
  isError(await a.accept(b.mc), 410, /zaproszenie już wygasło/);
  isError(await b.accept(c.mc), 410, /zaproszenie już wygasło/);
  isError(await b.accept('nie-uuid'), 410, /zaproszenie już wygasło/);
  isError(await b.accept({ mc: a.mc }), 410, /zaproszenie już wygasło/);
  assert.deepEqual((await emotes(a.mc, b.mc, c.mc)).body.emotes, {}, 'a refused accept starts nothing');

  const accepted = await b.accept(a.mc);
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  assert.deepEqual(accepted.body, { ok: true, emote: 'highfive', with: a.mc, role: 1, in: launcher.DUO_LEAD_MS });
  // Told at once, a moment before it starts: `ago` is below zero and the same for both.
  const now = (await c.poll(a.mc, b.mc)).body;
  assert.deepEqual(Object.keys(now).sort(), ['emotes', 'now'], 'the invite is used up');
  assert.deepEqual(Object.keys(now.emotes).sort(), [a.mc, b.mc].sort());
  assert.deepEqual({ ...now.emotes[a.mc], ago: 0 }, { emote: 'highfive', ago: 0, with: b.mc, role: 0 });
  assert.deepEqual({ ...now.emotes[b.mc], ago: 0 }, { emote: 'highfive', ago: 0, with: a.mc, role: 1 });
  assert.equal(now.emotes[a.mc].ago, now.emotes[b.mc].ago, 'one start for both');
  assert.ok(now.emotes[a.mc].ago < 0 && now.emotes[a.mc].ago >= -launcher.DUO_LEAD_MS, `ago ${now.emotes[a.mc].ago}`);
  isError(await b.accept(a.mc), 410, /wygasło/); // an invite is accepted once
  await later(launcher.DUO_LEAD_MS + 500, async () => {
    const playing = (await emotes(a.mc, b.mc)).body.emotes;
    assert.ok(playing[a.mc].ago >= 500 && playing[a.mc].ago < 3000 && playing[a.mc].ago === playing[b.mc].ago);
  });
  // Shown for as long as any emote, then forgotten.
  await later(launcher.DUO_LEAD_MS + launcher.EMOTE_MS + 100, async () => assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {}));
});

test('a duo: when one of the two stops or starts another emote, the partner\'s half ends too', async () => {
  reset();
  const a = await player({ plus: true });
  const b = await player();
  // the two paid duo emotes are not in Hammer+ (src/web/plusset.js): bought in the Sklep, at the Hammer+ price
  shop.grant({ mc: a.mc, name: 'Duet' }, 1000);
  for (const key of ['emote/hug', 'emote/duodance']) assert.equal(shop.buy({ mc: a.mc, name: 'Duet' }, key, { plus: true }).price, 75);
  assert.equal((await a.invite('hug', b.mc)).status, 200);
  assert.equal((await b.accept(a.mc)).status, 200);
  isError(await b.emote('nod'), 429, /Zwolnij/); // nothing else before it has begun (a change per EMOTE_GAP_MS, as always)
  await later(launcher.DUO_LEAD_MS + 1300, async () => {
    assert.deepEqual(Object.keys((await emotes(a.mc, b.mc)).body.emotes).sort(), [a.mc, b.mc].sort());
    assert.equal((await b.emote(null)).status, 200); // the invited one walks off
    assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {}, 'nobody hugs the air');
  });
  // Walking off right after accepting – before it has begun – ends it for both too.
  await later(10_000, async () => {
    assert.equal((await a.invite('hug', b.mc)).status, 200);
    assert.equal((await b.accept(a.mc)).status, 200);
    assert.equal((await a.emote(null)).status, 200, 'stopping a duo is never too fast');
    assert.deepEqual((await emotes(a.mc, b.mc)).body.emotes, {});
  });
  await later(20_000, async () => {
    assert.equal((await a.invite('duodance', b.mc)).status, 200);
    assert.equal((await b.accept(a.mc)).status, 200);
  });
  await later(20_000 + launcher.DUO_LEAD_MS + 1300, async () => {
    assert.equal((await a.emote('wave')).status, 200); // who invited starts an emote of their own
    const left = (await emotes(a.mc, b.mc)).body.emotes;
    assert.deepEqual(Object.keys(left), [a.mc]);
    assert.deepEqual({ ...left[a.mc], ago: 0 }, { emote: 'wave', ago: 0 }, 'no partner on an emote played alone');
  });
  // A duo with a third player takes over: the one left behind stops.
  const c = await player();
  await later(40_000, async () => {
    assert.equal((await a.invite('highfive', b.mc)).status, 200);
    assert.equal((await b.accept(a.mc)).status, 200);
    assert.equal((await c.invite('highfive', a.mc)).status, 200);
    assert.equal((await a.accept(c.mc)).status, 200);
    const now = (await emotes(a.mc, b.mc, c.mc)).body.emotes;
    assert.deepEqual(Object.keys(now).sort(), [a.mc, c.mc].sort());
    assert.deepEqual([now[a.mc].with, now[a.mc].role, now[c.mc].with, now[c.mc].role], [c.mc, 1, a.mc, 0]);
  });
});

test('a duo: only who invites must own the emote – the free one needs just the session, the others the emote itself (or Hammer+ when its set has it)', async () => {
  reset();
  const free = await player();
  const other = await player();
  isError(await free.invite('hug', other.mc), 403, /„Przytulas” kupisz w Sklepie/);
  isError(await free.invite('duodance', other.mc), 403, /„Taniec we dwoje” kupisz w Sklepie/);
  assert.deepEqual(Object.keys((await other.poll(free.mc)).body).sort(), ['emotes', 'now'], 'a refused invite is not shown');
  assert.equal((await free.invite('highfive', other.mc)).status, 200, 'the free one right after a refused one');
  assert.equal((await other.accept(free.mc)).status, 200);

  // Hammer+ alone gives none of the paid two (its set has no duo emote) – until the owner switches one into it.
  const rich = await player({ plus: true });
  isError(await rich.invite('hug', other.mc), 403, /„Przytulas” nie wchodzi w Hammer\+/);
  shop.setSettings({ plus: { 'emote/hug': true, 'emote/duodance': true } });
  try {
    for (const [k, id] of launcher.DUO_EMOTES.entries()) {
      await later(20_000 * (k + 1), async () => {
        assert.equal((await rich.invite(id, other.mc)).status, 200, id);
        assert.equal((await other.poll(rich.mc)).body.invite.emote, id);
        assert.equal((await other.accept(rich.mc)).body.emote, id);
      });
    }
  } finally {
    shop.setSettings({ plus: { 'emote/hug': false, 'emote/duodance': false } });
  }
  // Bought in the Sklep (or from a code): that one emote, without Hammer+.
  const buyer = await player();
  shop.grant({ mc: buyer.mc, name: 'Kupiec' }, 1000);
  assert.equal(shop.buy({ mc: buyer.mc, name: 'Kupiec' }, 'emote/hug').price, 150);
  await later(100_000, async () => {
    assert.equal((await buyer.invite('hug', other.mc)).status, 200);
    assert.equal((await other.accept(buyer.mc)).status, 200);
  });
  await later(120_000, async () => isError(await buyer.invite('duodance', other.mc), 403, /kupisz w Sklepie/));
  // A duo emote is never started alone.
  isError(await rich.emote('hug'), 400, /Nieznana emotka/);
  isError(await free.emote('highfive'), 400, /Nieznana emotka/);
});

test('a duo: an invite only to a player on Hammer Client, one waiting invite per invited and per inviting account, taken back with null', async () => {
  reset();
  const a = await player();
  const b = await player();
  const c = await player();
  const d = await player();
  const away = await player({ playing: false });
  isError(await a.invite('highfive', away.mc), 404, /nie gra teraz na Hammer Client/);
  isError(await a.invite('highfive', account()), 404, /nie gra teraz na Hammer Client/);
  isError(await a.invite('highfive', a.mc), 400, /Brakuje pola „to”/);
  isError(await a.invite('highfive'), 400, /Brakuje pola „to”/);
  isError(await a.invite('highfive', 'nie-uuid'), 400, /Brakuje pola „to”/);
  isError(await a.invite('highfive', ['x']), 400, /Brakuje pola „to”/);
  for (const emote of ['wave', 'HUG', '', 5, true, ['hug'], '__proto__']) isError(await a.invite(emote, b.mc), 400, /Nieznana emotka w duecie\. Do wyboru: highfive, hug, duodance – albo null/);
  isError(await call('POST', '/api/launcher/duo', { session: a.session, body: {} }), 400, /Brakuje pola „invite”/);
  isError(await call('POST', '/api/launcher/duo', { session: a.session, body: ['highfive'] }), 400, /obiekt JSON/);
  isError(await call('POST', '/api/launcher/duo', { session: a.session, body: { invite: 'highfive', to: b.mc, pad: 'x'.repeat(2000) } }), 413, /Za dużo danych/);
  isError(await call('POST', '/api/launcher/duo', { body: { invite: 'highfive', to: b.mc } }), 401, /Sesja launchera wygasła/);
  isError(await call('POST', '/api/launcher/duo', { session: 'HL1.nieprawda.xyz', body: { accept: a.mc } }), 401, /Sesja launchera wygasła/);
  isError(await call('GET', '/api/launcher/duo'), 405, /Niedozwolona metoda/);
  isError(await call('PUT', '/api/launcher/duo', { session: a.session, body: { invite: 'highfive', to: b.mc } }), 405, /Niedozwolona metoda/);
  assert.deepEqual(Object.keys((await b.poll(a.mc)).body).sort(), ['emotes', 'now'], 'nothing was stored by a refused call');

  // b holds one waiting invite: a second player's is refused while it waits; the same player may send it again.
  assert.equal((await a.invite('highfive', b.mc)).status, 200);
  isError(await c.invite('highfive', b.mc), 409, /ma już zaproszenie/);
  assert.equal((await b.poll(a.mc, c.mc)).body.invite.from, a.mc);
  // a invites somebody else: the earlier invite is taken back (one waiting invite per inviting account).
  await later(launcher.DUO_GAP_MS + 100, async () => {
    assert.equal((await a.invite('highfive', d.mc)).status, 200);
    assert.equal((await b.poll(a.mc)).body.invite, undefined);
    assert.equal((await d.poll(a.mc)).body.invite.from, a.mc);
    isError(await b.accept(a.mc), 410, /wygasło/);
    assert.equal((await c.invite('highfive', b.mc)).status, 200, 'b is free for another invite');
    // null takes one's own invite back – and nobody else's.
    assert.deepEqual((await a.invite(null)).body, { ok: true });
    assert.equal((await d.poll(a.mc)).body.invite, undefined);
    assert.deepEqual((await d.invite(null)).body, { ok: true });
    assert.equal((await b.poll(c.mc)).body.invite.from, c.mc);
    isError(await d.accept(a.mc), 410, /wygasło/);
  });
});

test('a duo: an invite runs out after 15 seconds, one invite per 4 seconds per account – and a limit per address', async () => {
  reset();
  assert.deepEqual([launcher.DUO_INVITE_MS, launcher.DUO_GAP_MS, launcher.DUO_LEAD_MS], [15_000, 4000, 1200]);
  const a = await player();
  const b = await player();
  const c = await player();
  assert.equal((await a.invite('highfive', b.mc)).status, 200);
  isError(await a.invite('highfive', c.mc), 429, /Zwolnij trochę/);
  isError(await a.invite('highfive', b.mc), 429, /Zwolnij trochę/);
  await later(3900, async () => isError(await a.invite('highfive', c.mc), 429, /Zwolnij/));
  assert.equal((await b.poll(a.mc)).body.invite.from, a.mc, 'the refused ones changed nothing');
  assert.deepEqual((await a.invite(null)).body, { ok: true });
  isError(await a.invite('highfive', b.mc), 429, /Zwolnij/); // taking it back does not open the gap
  await later(4100, async () => {
    assert.equal((await a.invite('highfive', b.mc)).status, 200);
    assert.equal((await c.invite('highfive', a.mc)).status, 200, 'another account is not slowed down');
  });
  await later(4100 + 14_500, async () => {
    const { invite } = (await b.poll(a.mc)).body;
    assert.ok(invite.left > 0 && invite.left <= 600, `left ${invite.left}`);
  });
  await later(4100 + 15_100, async () => {
    assert.equal((await b.poll(a.mc)).body.invite, undefined, 'run out: not shown');
    isError(await b.accept(a.mc), 410, /wygasło/);
    assert.equal((await c.invite('highfive', b.mc)).status, 200, 'and it does not hold another one back');
  });
  // Long after (a sweep runs) everything is forgotten.
  await later(120_000, async () => {
    assert.equal((await a.invite('highfive', b.mc)).status, 200);
    assert.equal((await b.accept(a.mc)).status, 200);
  });

  // Per address: 60 calls a minute, then 429 for every account behind it.
  reset();
  const crowd = await Promise.all(Array.from({ length: 60 }, () => player({ playing: false })));
  const answers = await Promise.all(crowd.map((p) => p.invite(null)));
  assert.ok(answers.every((r) => r.status === 200));
  isError(await crowd[0].invite(null), 429, /Zwolnij trochę/);
  assert.equal((await crowd[0].react('gg')).status, 200, 'reactions have their own limit');
});

test('a reaction: any player with the session sends one, the players around see it for four seconds – one per 1.5 s per account', async () => {
  reset();
  assert.deepEqual([launcher.REACT_MS, launcher.REACT_GAP_MS], [4000, 1500]);
  const a = await player({ playing: false });
  const b = await player({ playing: false });
  const sent = await a.react('gg');
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.deepEqual(sent.body, { ok: true });
  assert.equal(sent.headers.get('cache-control'), 'no-store');
  const seen = await emotes(a.mc, b.mc, 'nie-uuid', '__proto__');
  assert.deepEqual(Object.keys(seen.body).sort(), ['emotes', 'now', 'reactions']);
  assert.deepEqual(seen.body.emotes, {});
  assert.deepEqual(Object.keys(seen.body.reactions), [a.mc], 'only who shows one');
  assert.equal(seen.body.reactions[a.mc].reaction, 'gg');
  assert.ok(seen.body.reactions[a.mc].ago >= 0 && seen.body.reactions[a.mc].ago < 3000);
  const spelled = dashed(a.mc).toUpperCase(); // under the spelling asked for
  assert.deepEqual(Object.keys((await emotes(spelled)).body.reactions), [spelled]);
  // Sending one says „I play on Hammer Client”, as an emote does: the player can be invited to a duo.
  assert.deepEqual((await call('PUT', '/api/launcher/presence', { body: { me: null, uuids: [a.mc, b.mc] } })).body.players, { [a.mc]: 'h' });

  isError(await a.react('heart'), 429, /Zwolnij trochę/);
  await later(1400, async () => isError(await a.react('heart'), 429, /Zwolnij/));
  assert.equal((await b.react('fire')).status, 200, 'another account is not slowed down');
  await later(1600, async () => {
    assert.equal((await a.react('heart')).status, 200);
    const both = (await emotes(a.mc, b.mc)).body.reactions;
    assert.deepEqual([both[a.mc].reaction, both[b.mc].reaction], ['heart', 'fire']);
    assert.ok(both[a.mc].ago < 1000 && both[b.mc].ago >= 1600, 'a new one starts again');
  });
  await later(1600 + 3900, async () => assert.equal((await emotes(a.mc)).body.reactions[a.mc].reaction, 'heart'));
  await later(1600 + 4100, async () => assert.deepEqual(Object.keys((await emotes(a.mc, b.mc)).body).sort(), ['emotes', 'now'], 'over: the answer is as it always was'));
  // Every reaction is free and taken; an emote and a reaction go together.
  for (const [k, id] of launcher.REACTIONS.entries()) {
    await later(10_000 + k * 1600, async () => {
      assert.equal((await a.react(id)).status, 200, id);
      assert.equal((await emotes(a.mc)).body.reactions[a.mc].reaction, id);
    });
  }
  await later(60_000, async () => {
    assert.equal((await a.emote('nod')).status, 200);
    assert.equal((await a.react('hammer')).status, 200);
    const { body } = await emotes(a.mc);
    assert.equal(body.emotes[a.mc].emote, 'nod');
    assert.equal(body.reactions[a.mc].reaction, 'hammer');
  });
});

test('a reaction: 401 without a session, 400 for anything but a reaction id, POST only – and a limit per address', async () => {
  reset();
  const a = await player({ playing: false });
  isError(await call('POST', '/api/launcher/react', { body: { reaction: 'gg' } }), 401, /Sesja launchera wygasła/);
  for (const reaction of ['lol', 'GG', '', 5, true, null, ['gg'], { id: 'gg' }, '__proto__', 'constructor']) {
    isError(await a.react(reaction), 400, /Nieznana reakcja\. Do wyboru: gg, heart, laugh, thumbsup, wow, sad, fire, hammer\./);
  }
  isError(await call('POST', '/api/launcher/react', { session: a.session, body: {} }), 400, /Nieznana reakcja/);
  isError(await call('POST', '/api/launcher/react', { session: a.session, body: { reaction: 'gg', pad: 'x'.repeat(2000) } }), 413, /Za dużo danych/);
  isError(await call('GET', '/api/launcher/react'), 405, /Niedozwolona metoda/);
  assert.deepEqual(Object.keys((await emotes(a.mc)).body).sort(), ['emotes', 'now'], 'nothing was stored by a refused call');
  const preflight = await call('OPTIONS', '/api/launcher/react', { headers: { origin: 'app://x', 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-hammer-session, content-type' } });
  assert.equal(preflight.status, 204);

  reset();
  const crowd = await Promise.all(Array.from({ length: 120 }, () => player({ playing: false })));
  const answers = await Promise.all(crowd.map((p) => p.react('gg')));
  assert.ok(answers.every((r) => r.status === 200));
  isError(await (await player({ playing: false })).react('gg'), 429, /Zwolnij trochę/);
  from = '10.72.0.1';
  assert.equal((await (await player({ playing: false })).react('gg')).status, 200, 'another address is not affected');
});

test('duo invites and reactions are never written down', async () => {
  reset();
  const a = await player();
  const b = await player();
  assert.equal((await a.invite('highfive', b.mc)).status, 200);
  assert.equal((await b.accept(a.mc)).status, 200);
  assert.equal((await a.react('thumbsup')).status, 200);
  webStore.flush();
  const file = fs.readFileSync(path.join(process.env.HS_DATA_DIR, 'web.json'), 'utf8');
  assert.ok(!file.includes('highfive') && !file.includes('thumbsup'), 'nothing about them in data/web.json');
});
