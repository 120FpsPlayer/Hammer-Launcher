'use strict';

// „Przekuwanie” (src/web/reforge.js – the owner, 27 December): an own colour, glow, specks and an engraved word on a thing one
// has for good – paid once each, changed as often as one likes, seen by other players on what is worn. Over real HTTP.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const launcher = require('../src/web/launcher');
const sessions = require('../src/web/launcherSession');
const codes = require('../src/web/codes');
const shop = require('../src/web/shop');
const reforge = require('../src/web/reforge');
const { createWebServer } = require('../src/web/server');

const MC = { Ola: '8667ba71b85a4004af54457a9734eed7', Kuba: '6ab4317889fd490597f60f67d9d76fd9', Iga: '069a79f444e94726a5befca90e38aaf5' };
const plusUntil = new Map(); // mc → unix s, 0 = forever
let site;
let base;
let ip = 0;

test.before(async () => {
  // (a fixed day before the first season: what a season or a year changes must not depend on when the tests run)
  test.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T12:00:00+01:00') });
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const guild = new FakeGuild({ ownerId: '1' });
  db.guild(guild.id);
  website._setClient(guild.client);
  webStore.load();
  launcher.setProfileFetch(async (url, { headers }) => ({ ok: true, status: 200, json: async () => ({ id: MC[String(headers.authorization).replace('Bearer token-', '')], name: 'Gracz' }) }));
  site = createWebServer({ catalog: website.catalog, info: () => ({}), log: async () => null, plus: { ...website.panelPlus, running: (mc) => plusUntil.has(mc), until: (mc) => (plusUntil.has(mc) ? plusUntil.get(mc) : null) } });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
});
test.after(() => {
  test.mock.timers.reset();
  site?.close();
  launcher.setProfileFetch(null);
});
const who = (nick) => ({ mc: MC[nick], name: nick });
async function call(method, route, { nick, body, headers = {} } = {}) {
  const res = await fetch(`${base}/api/launcher/${route}`, {
    method,
    headers: { 'x-forwarded-for': `10.62.0.${++ip % 250}`, ...(nick && { 'x-hammer-session': sessions.issue(who(nick)).session }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: await res.json() };
}
/** An answer that went well – without the XP of the season, which is there only while one runs (so the day of the test does not matter). */
const ok = (res) => {
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { season: _xp, ...told } = res.body;
  return told;
};
const refused = (res, status, pattern) => (assert.equal(res.status, status, JSON.stringify(res.body)), assert.match(res.body.error, pattern));
const forge = (nick, body) => call('POST', 'reforge', { nick, body });
/** An answer without the list of styles (that has tests of its own). */
const plain = ({ styles, ...rest }) => (assert.ok(Array.isArray(styles.list)), rest);
const wear = (nick, body) => call('PUT', 'cape', { body, headers: { 'x-minecraft-token': `token-${nick}` } });
const looks = async (nick, client = '3.0.5') => (await call('GET', `capes?uuids=${MC[nick]}`, { headers: { 'user-agent': `HammerClient/${client} (1.21.8)` } })).body.looks?.[MC[nick]] ?? null;

test('bought once per thing, then changed, switched off and on for nothing', async () => {
  shop.giveThing(who('Ola'), 'sword/sword_fire');
  assert.deepEqual(ok(await call('GET', 'reforge', { nick: 'Ola' })), { on: true, prices: { color: 100, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 }, things: {}, styles: {}, maxStyles: 3, locked: [], hammers: 0 });
  refused(await forge('Ola', { key: 'sword/sword_fire', buy: ['color'], set: { color: '#FF9F43' } }), 402, /Brakuje Ci 100 🔨 – to kosztuje 100 🔨, a masz 0 🔨/);
  assert.deepEqual(reforge.thingsOf(MC.Ola), {}, 'nothing was written');
  shop.grant(who('Ola'), 1000);
  const first = ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['color', 'text'], set: { color: '#FF9F43', text: '  Żółw  _1! ', at: null } }));
  assert.deepEqual(plain(first), { forge: { has: ['color', 'text'], color: 'ff9f43', glow: null, specks: null, text: 'Żółw _1!', at: null }, hammers: 850 });
  // paid for already: changing is free, also when the launcher says „buy” again
  assert.deepEqual(plain(ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['color'], set: { color: '00ff00', text: null, at: null } }))), { forge: { has: ['color', 'text'], color: '00ff00', glow: null, specks: null, text: null, at: null }, hammers: 850 });
  assert.equal(ok(await forge('Ola', { key: 'sword/sword_fire', set: { text: 'OLA', at: null } })).hammers, 850);
  assert.deepEqual(plain(ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['glow', 'specks'], set: { glow: '#ffffff', specks: 'embers' } }))), { forge: { has: ['color', 'glow', 'specks', 'text'], color: '00ff00', glow: 'ffffff', specks: 'embers', text: 'OLA', at: null }, hammers: 600 });
  assert.deepEqual(shop.walletOf(MC.Ola).ledger.slice(0, 2).map((l) => [l.d, l.why, l.text, l.key]), [[-250, 'reforge', 'Przekuwanie: Skórka miecza: Ognisty (blask, cząsteczki)', 'sword/sword_fire'], [-150, 'reforge', 'Przekuwanie: Skórka miecza: Ognisty (kolor, napis)', 'sword/sword_fire']]);
  assert.deepEqual(Object.keys(ok(await call('GET', 'reforge', { nick: 'Ola' })).things), ['sword/sword_fire']);
  refused(await call('GET', 'reforge'), 401, /Sesja/);
  refused(await call('DELETE', 'reforge', { nick: 'Ola' }), 405, /metoda/);
});

test('bad values and things that cannot be reforged take nothing', async () => {
  const before = shop.balanceOf(MC.Ola);
  const say = async (body, status, pattern) => refused(await forge('Ola', { key: 'sword/sword_fire', ...body }), status, pattern);
  await say({ set: { color: 'red' } }, 400, /Kolor: kolor w zapisie #rrggbb/);
  await say({ set: { glow: '#12345' } }, 400, /Blask/);
  await say({ set: { specks: 'dragons' } }, 400, /Cząsteczki: sparks/);
  await say({ set: { text: 'x'.repeat(13) } }, 400, /od 1 do 12 znaków/);
  await say({ set: { text: 'a<b' } }, 400, /tylko litery/);
  await say({ set: { text: '😀' } }, 400, /tylko litery/);
  for (const bad of ['KURWA', 'k-u-r-w-a', 'Kur wa']) await say({ set: { text: bad } }, 400, /Tego napisu nie można użyć/);
  await say({}, 400, /Wybierz, co zmienić/);
  await say({ buy: ['wings'] }, 400, /Nie ma takiego dodatku/);
  // only its own extras: a trail has a colour, a word goes on the six items
  for (const key of ['trail/flame', 'wings/angel', 'title/title_legend', 'emote/guitar', 'spray/spray_crown', 'entrance/entrance_portal']) shop.giveThing(who('Ola'), key);
  refused(await forge('Ola', { key: 'trail/flame', buy: ['glow'] }), 400, /nie ma dodatku „blask”/);
  refused(await forge('Ola', { key: 'trail/flame', buy: ['text'], set: { text: 'OLA' } }), 400, /Napis da się wykuć tylko na skrzydłach, mieczu/);
  refused(await forge('Ola', { key: 'wings/angel', set: { color: 'ffffff' } }), 400, /nie ma jeszcze dodatku „kolor” – najpierw go wykuj/);
  for (const key of ['title/title_legend', 'emote/guitar', 'spray/spray_crown', 'entrance/entrance_portal', 'sky/sky_neon']) refused(await forge('Ola', { key, buy: ['color'] }), 400, /Tego nie da się przekuć/);
  refused(await forge('Ola', { key: 'cape/design', buy: ['color'] }), 400, /Własnej peleryny się nie przekuwa/);
  refused(await forge('Ola', { key: 'item/0123456789', buy: ['color'] }), 400, /Peleryny z obrazka nie da się przekuć/);
  refused(await forge('Ola', { key: 'wings/nic', buy: ['color'] }), 400, /Nie ma takiej rzeczy/);
  assert.equal(shop.balanceOf(MC.Ola), before);
  assert.deepEqual(reforge.KINDS.trail, ['color']);
  assert.deepEqual(Object.keys(reforge.KINDS).sort(), ['cape', 'wings', 'halo', 'hat', 'pet', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'trail', 'sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident', 'rod'].sort());
});

test('what one has: for good, or lent by Hammer+ while it runs – then the styles wait for Hammer+ or for the thing (the owner, 30 December); never a thing from a code', async () => {
  shop.grant(who('Kuba'), 1000);
  refused(await forge('Kuba', { key: 'wings/angel', buy: ['color'], set: { color: 'ff0000' } }), 403, /„Skrzydła: Anielskie” przekujesz, gdy masz Hammer\+ albo kupisz tę rzecz na zawsze w Sklepie\.$/);
  plusUntil.set(MC.Kuba, Math.floor(Date.now() / 1000) + 86_400);
  const item = codes.addItem({ type: 'cosmetic', slot: 'wings', ref: 'angel', name: 'Na tydzień', code: 'TYDZIEN', days: 7 }, '1');
  codes.redeem('TYDZIEN', who('Kuba'));
  refused(await forge('Kuba', { key: 'wings/angel', buy: ['color'], set: { color: 'ff0000' } }), 403, /masz z kodu/);
  codes.removeItem(item.id);
  const good = codes.addItem({ type: 'cosmetic', slot: 'hat', ref: 'crown', name: 'Korona', code: 'KORONA27' }, '1');
  codes.redeem('KORONA27', who('Kuba'));
  refused(await forge('Kuba', { key: 'hat/crown', buy: ['color'], set: { color: 'ff0000' } }), 403, /masz z kodu – takich rzeczy nie da się przekuć/);
  codes.removeItem(good.id);
  shop.grant(who('Kuba'), -100);
  plusUntil.set(MC.Kuba, 0);
  assert.equal(ok(await forge('Kuba', { key: 'wings/angel', buy: ['color'], set: { color: 'ff0000' } })).hammers, 800);
  // Hammer+ is over: the style is kept, neither changed nor put on – only the original; with Hammer+ again it is all there
  ok(await call('POST', 'reforge', { nick: 'Kuba', body: { key: 'wings/angel', wear: 0 } }));
  plusUntil.set(MC.Kuba, Math.floor(Date.now() / 1000) - 60);
  for (const body of [{ wear: 1 }, { style: 1, set: { color: '00ff00' } }, { style: 'new', buy: ['glow'], set: { glow: '00ff00' } }]) refused(await forge('Kuba', { key: 'wings/angel', ...body }), 403, /Twoje style są zapisane i wrócą razem z tą rzeczą/);
  ok(await forge('Kuba', { key: 'wings/angel', wear: 0 }));
  assert.deepEqual(ok(await call('GET', 'reforge', { nick: 'Kuba' })).styles['wings/angel'].list.map((x) => x.color), ['ff0000']);
  plusUntil.set(MC.Kuba, Math.floor(Date.now() / 1000) + 86_400);
  assert.equal(ok(await forge('Kuba', { key: 'wings/angel', wear: 1 })).forge.color, 'ff0000');
  plusUntil.set(MC.Kuba, 0);
  refused(await forge('Kuba', { key: 'wings/s1phoenix', buy: ['color'] }), 403, /Najpierw zdobądź „Skrzydła Feniksa”/);
  shop.giveThing(who('Kuba'), 'wings/s1phoenix', { season: 1 });
  assert.equal(ok(await forge('Kuba', { key: 'wings/s1phoenix', buy: ['specks'], set: { specks: 'embers' } })).hammers, 650, 'a thing won in a season');
  plusUntil.delete(MC.Kuba);
  // … or the thing bought for good, without Hammer+
  refused(await forge('Kuba', { key: 'wings/angel', style: 1, set: { color: '00ff00' } }), 403, /Twoje style są zapisane/);
  shop.giveThing(who('Kuba'), 'wings/angel');
  assert.equal(ok(await forge('Kuba', { key: 'wings/angel', style: 1, set: { color: '00ff00' } })).hammers, 650);
});

test('a thing out of a code is not for the forge – not even with Hammer+ forever; bought with młotki it is', async () => {
  const mc = MC.Iga;
  shop.grant(who('Iga'), 2000);
  const item = codes.addItem({ type: 'cosmetic', slot: 'wings', ref: 'dragon', name: 'Smocze', code: 'SMOK27' }, '1');
  codes.redeem('SMOK27', who('Iga'));
  // a code-gift: its thing goes into the wallet like a bought one, but it came with a code
  shop.prizeThing(`gift:g1:${mc}:thing:halo/halofire`, who('Iga'), 'halo/halofire');
  shop.prizeThing(`giveaway:x:1:${mc}:0`, who('Iga'), 'hat/tophat');
  shop.buy(who('Iga'), 'pet/ghost');
  const list = ok(await call('GET', 'reforge', { nick: 'Iga' }));
  assert.deepEqual([...list.locked].sort(), ['halo/halofire', 'wings/dragon']);
  plusUntil.set(mc, 0);
  for (const key of ['wings/dragon', 'halo/halofire']) refused(await forge('Iga', { key, buy: ['color'], set: { color: 'ff0000' } }), 403, /masz z kodu/);
  for (const key of ['hat/tophat', 'pet/ghost']) ok(await forge('Iga', { key, buy: ['color'], set: { color: 'ff0000' } }));
  // taken away and bought later: an ordinary thing again
  shop.takeThing(mc, 'halo/halofire');
  test.mock.timers.setTime(Date.now() + 3);
  shop.buy(who('Iga'), 'halo/halofire', { plus: true });
  assert.deepEqual(ok(await call('GET', 'reforge', { nick: 'Iga' })).locked, ['wings/dragon']);
  codes.removeItem(item.id);
  plusUntil.delete(mc);
});

test('where the engraving stands: chosen for nothing, inside its limits; „Przywróć wygląd” takes everything off and keeps what was paid', async () => {
  const key = 'sword/sword_fire';
  const paid = shop.balanceOf(MC.Ola);
  const moved = ok(await forge('Ola', { key, set: { at: [40, -100, 120] } }));
  assert.deepEqual([moved.forge.at, moved.forge.text, moved.hammers], [[40, -100, 120], 'OLA', paid]);
  for (const at of [[101, 0, 100], [0, 0, 39], [0, 0, 131], [0, 0.5, 100], [0, 0], 'x', { x: 1 }]) refused(await forge('Ola', { key, set: { at } }), 400, /Miejsce napisu/);
  ok(await wear('Ola', { cape: null, cosmetics: { sword: 'sword_fire' } }));
  assert.deepEqual((await looks('Ola')).forge.sword, { c: '00ff00', g: 'ffffff', s: 'embers', t: 'OLA', p: [40, -100, 120] });
  const back = ok(await forge('Ola', { key, set: { color: null, glow: null, specks: null, text: null, at: null } }));
  assert.deepEqual(plain(back), { forge: { has: ['color', 'glow', 'specks', 'text'], color: null, glow: null, specks: null, text: null, at: null }, hammers: paid }, 'nothing comes back, nothing is lost');
  assert.equal((await looks('Ola'))?.forge, undefined);
  const again = ok(await forge('Ola', { key, set: { color: '00ff00', glow: 'ffffff', specks: 'embers', text: 'OLA' } }));
  assert.deepEqual([again.hammers, again.forge.at], [paid, null], 'switched on again for nothing');
  // a thing reforged before it was found to come from a code can still be put back
  shop.prizeThing(`gift:g2:${MC.Ola}:thing:hat/wizard`, who('Ola'), 'hat/wizard');
  shop.walletOf(MC.Ola).forge['hat/wizard'] = { has: ['color'], color: 'ff0000', at: 1 };
  refused(await forge('Ola', { key: 'hat/wizard', set: { color: '00ff00' } }), 403, /masz z kodu/);
  assert.equal(ok(await forge('Ola', { key: 'hat/wizard', set: { color: null } })).forge.color, null);
});

test('more engravings, their letters and what a glow does: each paid once, only with what it belongs to; others get them in short keys', async () => {
  const key = 'sword/sword_ice';
  shop.giveThing(who('Ola'), key);
  shop.grant(who('Ola'), 2000 - shop.balanceOf(MC.Ola));
  const say = async (body, pattern) => refused(await forge('Ola', { key, ...body }), 400, pattern);
  // nothing without what it stands on
  await say({ buy: ['pulse'], set: { pulse: 'breath' } }, /razem z blaskiem/);
  await say({ buy: ['font'], set: { font: 'gothic' } }, /dodaj też napis/);
  await say({ buy: ['text2'], set: { text2: 'PRO' } }, /najpierw pierwszy/);
  await say({ buy: ['text', 'text3'], set: { text: 'A', text3: 'C' } }, /najpierw drugi/);
  await say({ buy: ['glow', 'pulse'], set: { glow: 'ffffff', pulse: 'disco' } }, /Efekt blasku: breath, rainbow, flash/);
  await say({ buy: ['text', 'font'], set: { text: 'A', font: 'arial' } }, /Krój pisma: pixel/);
  assert.equal(shop.balanceOf(MC.Ola), 2000);
  const all = ok(await forge('Ola', { key, buy: ['glow', 'pulse', 'text', 'font', 'text2', 'text3'], set: { glow: '40c8e0', pulse: 'rainbow', text: 'GG', ink: '#FF0000', font: 'gothic', text2: 'PRO', at2: [100, 0, 45], text3: 'Żuk' } }));
  assert.equal(all.hammers, 2000 - 100 - 75 - 50 - 50 - 75 - 100);
  assert.deepEqual(all.forge, { has: ['glow', 'pulse', 'text', 'font', 'text2', 'text3'], color: null, glow: '40c8e0', specks: null, text: 'GG', at: null, pulse: 'rainbow', font: 'gothic', ink: 'ff0000', text2: 'PRO', at2: [100, 0, 45], text3: 'Żuk', at3: null });
  assert.match(shop.walletOf(MC.Ola).ledger[0].text, /\(6 dodatków\)$/);
  ok(await wear('Ola', { cape: null, cosmetics: { sword: 'sword_ice' } }));
  assert.deepEqual((await looks('Ola')).forge.sword, { g: '40c8e0', t: 'GG', e: 'rainbow', f: 'gothic', i: 'ff0000', u: 'PRO', q: [100, 0, 45], v: 'Żuk' });
  // changed for nothing; a word put together out of two engravings is refused
  assert.equal(ok(await forge('Ola', { key, set: { text2: null, pulse: 'flash', ink: null } })).hammers, all.hammers);
  assert.deepEqual((await looks('Ola')).forge.sword, { g: '40c8e0', t: 'GG', e: 'flash', f: 'gothic', v: 'Żuk' });
  await say({ set: { text: 'kur', text2: 'wa' } }, /Tych napisów razem nie można użyć/);
  // the team takes every word off at once
  assert.deepEqual(reforge.wordsBy(MC.Ola).find((w) => w.key === key)?.words, 'GG · Żuk');
  assert.equal(reforge.wipe(MC.Ola, key), 'GG · Żuk');
  assert.deepEqual((await looks('Ola')).forge.sword, { g: '40c8e0', e: 'flash' });
  // letters for a pet's name, too – also on a pet Hammer+ only lends
  shop.giveThing(who('Ola'), 'pet/fox');
  assert.deepEqual(ok(await forge('Ola', { key: 'pet/fox', buy: ['name', 'font'], set: { name: 'Rudy', font: 'script' } })).forge, { has: ['font', 'name'], color: null, glow: null, specks: null, text: null, at: null, font: 'script', name: 'Rudy', tint: null });
  shop.takeThing(MC.Ola, 'pet/fox');
});

test('„Kod projektu”: how a thing is reforged under a short code – the same design has the same code, nothing of a person in it, nothing for free', async () => {
  const share = (nick, design) => call('POST', 'forge', { nick, body: { design } });
  const find = (code, nick = 'Kuba') => call('GET', `forge?code=${encodeURIComponent(code)}`, { nick });
  const design = { v: 1, kind: 'sword', color: '#FF5A1F', glow: 'ff9a2a', pulse: 'breath', specks: 'embers', text: 'GG', at: [10, 0, 80], font: 'comic', ink: 'ffffff', name: 'Reksio', tint: '00ff00', who: 'Ola' };
  const { code } = ok(await share('Ola', design));
  assert.match(code, /^KU-[2-9B-DF-HJ-NP-TV-XZ]{4}-[2-9B-DF-HJ-NP-TV-XZ]{4}$/);
  assert.equal(ok(await share('Kuba', { ...design, color: 'ff5a1f', name: undefined })).code, code, 'the same design');
  const clean = { v: 1, kind: 'sword', color: 'ff5a1f', glow: 'ff9a2a', pulse: 'breath', specks: 'embers', text: 'GG', font: 'comic', at: [10, 0, 80], ink: 'ffffff' };
  assert.deepEqual(ok(await find(code)), { code, design: clean });
  assert.deepEqual(ok(await find(code.toLowerCase().replace(/-/g, ' '))).design, clean, 'typed any way');
  // what only goes with something else is not in a design without it; a later engraving moves up
  assert.deepEqual(ok(await find(ok(await share('Ola', { v: 1, kind: 'bow', pulse: 'flash', font: 'rock', text2: 'PRO', at2: [100, 0, 45] })).code)).design, { v: 1, kind: 'bow', text: 'PRO', font: 'rock', at: [100, 0, 45] });
  refused(await share('Ola', { v: 1, kind: 'sword' }), 400, /pusty/);
  refused(await share('Ola', { v: 1, kind: 'title', color: 'ffffff' }), 400, /Nieprawidłowy projekt/);
  refused(await share('Ola', { ...design, text: 'k-u-r-w-a' }), 400, /Tego napisu nie można użyć/);
  refused(await call('POST', 'forge', { body: { design } }), 401, /Sesja/);
  refused(await find('KU-2222-2222'), 404, /Nie ma takiego kodu projektu/);
  refused(await find('HUD-2222-2222'), 404, /Nie ma takiego kodu projektu/);
  // typed where the other codes go: told where it belongs
  refused(await call('POST', 'items/redeem', { body: { code }, headers: { 'x-minecraft-token': 'token-Ola' } }), 409, /Sklep → Przekuwanie → „Projekty”/);
});

test('a pet\'s own name: paid once per pet, its colour for nothing, clean words, also on a pet Hammer+ only lends – and only while it does', async () => {
  shop.giveThing(who('Iga'), 'pet/fox');
  shop.grant(who('Iga'), 5000);
  const before = shop.balanceOf(MC.Iga);
  refused(await forge('Iga', { key: 'pet/fox', set: { name: 'Reksio' } }), 400, /nie ma jeszcze dodatku „imię”/);
  refused(await forge('Iga', { key: 'hat/tophat', buy: ['name'], set: { name: 'Reksio' } }), 400, /Imię może mieć tylko zwierzak/);
  for (const [name, why] of [['x'.repeat(17), /Imię: od 1 do 16 znaków/], ['a.b', /tylko litery/], ['k-u-r-w-a', /Tego imienia nie można użyć/], ['   ', /od 1 do 16|Wybierz, co zmienić/]]) refused(await forge('Iga', { key: 'pet/fox', buy: ['name'], set: { name } }), 400, why);
  refused(await forge('Iga', { key: 'pet/fox', buy: ['name'], set: { name: 'Reksio', tint: 'zielony' } }), 400, /Kolor imienia/);
  assert.equal(shop.balanceOf(MC.Iga), before, 'nothing was taken');
  const named = ok(await forge('Iga', { key: 'pet/fox', buy: ['name'], set: { name: ' Pan  Żbik! ', tint: '#3AE07A' } }));
  assert.deepEqual(named, { styles: { on: 0, list: [] }, forge: { has: ['name'], color: null, glow: null, specks: null, text: null, at: null, name: 'Pan Żbik!', tint: '3ae07a' }, hammers: before - 100 });
  assert.equal(ok(await forge('Iga', { key: 'pet/fox', set: { name: 'Reksio', tint: null } })).hammers, before - 100, 'another name costs nothing');
  ok(await wear('Iga', { cape: null, cosmetics: { pet: 'fox' } }));
  assert.deepEqual((await looks('Iga')).forge, { pet: { n: 'Reksio' } });
  ok(await forge('Iga', { key: 'pet/fox', set: { tint: 'ff5cc8' } }));
  assert.deepEqual((await looks('Iga')).forge, { pet: { n: 'Reksio', k: 'ff5cc8' } });
  // lent by a running Hammer+: reforged like one's own, for as long as it runs
  refused(await forge('Iga', { key: 'pet/bee', buy: ['name'], set: { name: 'Maja' } }), 403, /na zawsze/);
  plusUntil.set(MC.Iga, Math.floor(Date.now() / 1000) + 86_400);
  assert.equal(ok(await forge('Iga', { key: 'pet/bee', buy: ['name'], set: { name: 'Maja' } })).forge.name, 'Maja');
  plusUntil.set(MC.Iga, Math.floor(Date.now() / 1000) - 60);
  refused(await forge('Iga', { key: 'pet/bee', set: { name: 'Gucio' } }), 403, /na zawsze/);
  plusUntil.delete(MC.Iga);
  // the team takes a word off: the extra stays paid
  assert.deepEqual(reforge.wordsBy(MC.Iga).map((w) => [w.key, w.what, w.words]).sort(), [['pet/bee', 'imię', 'Maja'], ['pet/fox', 'imię', 'Reksio']]);
  assert.equal(reforge.wipe(MC.Iga, 'pet/fox'), 'Reksio');
  assert.equal(reforge.wipe(MC.Iga, 'pet/fox'), null);
  assert.equal((await looks('Iga'))?.forge, undefined);
  assert.equal(ok(await forge('Iga', { key: 'pet/fox', set: { name: 'Azor' } })).hammers, before - 200);
});

test('several styles on one thing: each paid and kept for good, the original stays – which one is worn is picked for nothing (the owner, 30 December)', async () => {
  const key = 'wings/blackwings';
  shop.giveThing(who('Kuba'), key);
  shop.grant(who('Kuba'), 5000);
  ok(await wear('Kuba', { cape: null, cosmetics: { wings: 'blackwings' } }));
  const start = shop.balanceOf(MC.Kuba);
  const seen = async () => (await looks('Kuba'))?.forge?.wings ?? null;
  // the first one: no style is named, so it is a new one
  const one = ok(await forge('Kuba', { key, buy: ['color', 'glow'], set: { color: 'ff0000', glow: 'ffaa00' } }));
  assert.deepEqual([one.styles.on, one.styles.list.map((s) => [s.id, s.color, s.glow]), one.hammers], [1, [[1, 'ff0000', 'ffaa00']], start - 200]);
  // a second one is paid like the first and worn at once; the first stays as it is
  const two = ok(await forge('Kuba', { key, style: 'new', buy: ['color', 'specks'], set: { color: '0000ff', specks: 'snow' } }));
  assert.deepEqual([two.styles.on, two.styles.list.map((s) => [s.id, s.color, s.glow, s.specks, s.has]), two.hammers], [2, [[1, 'ff0000', 'ffaa00', null, ['color', 'glow']], [2, '0000ff', null, 'snow', ['color', 'specks']]], start - 450]);
  assert.deepEqual([two.forge.color, await seen()], ['0000ff', { c: '0000ff', s: 'snow' }]);
  // the original, and back: free, seen by others
  const plainOne = ok(await forge('Kuba', { key, wear: 0 }));
  assert.deepEqual([plainOne.styles.on, plainOne.styles.list.length, plainOne.forge.color, plainOne.forge.has, plainOne.hammers, await seen()], [0, 2, null, [], start - 450, null]);
  assert.deepEqual([ok(await forge('Kuba', { key, wear: 1 })).styles.on, await seen()], [1, { c: 'ff0000', g: 'ffaa00' }]);
  // a style is changed for nothing, what it has not yet is paid – and it is worn from then on
  const changed = ok(await forge('Kuba', { key, style: 2, buy: ['color', 'glow'], set: { color: '00ffff', glow: 'ffffff' } }));
  assert.deepEqual([changed.styles.on, changed.styles.list.map((s) => s.color), changed.hammers], [2, ['ff0000', '00ffff'], start - 550]);
  // with the original worn, no style named: a new one again
  ok(await forge('Kuba', { key, wear: 0 }));
  refused(await forge('Kuba', { key, set: { color: '123456' } }), 400, /nie ma jeszcze dodatku „kolor”/);
  assert.equal(ok(await forge('Kuba', { key, buy: ['color'], set: { color: '123456' } })).styles.on, 3);
  // what is not there, words that may not stand together, too many
  for (const body of [{ wear: 9 }, { wear: 'x' }, { wear: 1.5 }]) refused(await forge('Kuba', { key, ...body }), 404, /Nie ma takiego stylu/);
  refused(await forge('Kuba', { key, style: 9, set: { color: null } }), 404, /Nie ma takiego stylu/);
  refused(await forge('Kuba', { key: 'wings/phoenix', wear: 0 }), 404, /Nie ma takiego stylu/);
  refused(await forge('Kuba', { key, style: 'new', set: {} }), 400, /Wybierz, co zmienić/);
  const had = shop.balanceOf(MC.Kuba);
  assert.equal(reforge.MAX_STYLES, 3, 'three beside the original (the owner)');
  refused(await forge('Kuba', { key, style: 'new', buy: ['color'], set: { color: 'abcdef' } }), 409, /ma już 3 style – więcej się nie zmieści/);
  assert.equal(shop.balanceOf(MC.Kuba), had, 'nothing was taken');
  const now = ok(await call('GET', 'reforge', { nick: 'Kuba' }));
  assert.deepEqual([now.styles[key].list.length, now.maxStyles], [3, 3]);
  // the team takes words off every style
  ok(await forge('Kuba', { key, style: 1, buy: ['text'], set: { text: 'RAZ' } }));
  ok(await forge('Kuba', { key, style: 2, buy: ['text'], set: { text: 'DWA' } }));
  assert.equal(reforge.wordsBy(MC.Kuba).find((w) => w.key === key).words, 'RAZ · DWA');
  assert.equal(reforge.wipe(MC.Kuba, key), 'RAZ · DWA');
  assert.deepEqual([reforge.wipe(MC.Kuba, key), reforge.stylesOf(MC.Kuba)[key].list[0].color], [null, 'ff0000']);
});

test('a pet: its name stays with it whichever style is worn; a record from before the styles reads as style 1', async () => {
  shop.giveThing(who('Kuba'), 'pet/cat');
  ok(await forge('Kuba', { key: 'pet/cat', buy: ['name', 'font'], set: { name: 'Mruczek', font: 'comic' } }));
  const red = ok(await forge('Kuba', { key: 'pet/cat', buy: ['color'], set: { color: 'ff0000' } }));
  assert.deepEqual([red.styles.on, red.styles.list.map((s) => [s.color, s.name, s.font])], [1, [['ff0000', 'Mruczek', 'comic']]]);
  const blue = ok(await forge('Kuba', { key: 'pet/cat', style: 'new', buy: ['name', 'color'], set: { color: '0000ff', name: 'Filemon' } }));
  assert.deepEqual([blue.styles.list.map((s) => [s.color, s.name]), blue.forge.has], [[['ff0000', 'Filemon'], ['0000ff', 'Filemon']], ['color', 'font', 'name']], 'the name is paid once per pet');
  const plainOne = ok(await forge('Kuba', { key: 'pet/cat', wear: 0 }));
  assert.deepEqual([plainOne.forge.color, plainOne.forge.name, plainOne.styles.on], [null, 'Filemon', 0]);
  ok(await wear('Kuba', { cape: null, cosmetics: { pet: 'cat' } }));
  assert.deepEqual((await looks('Kuba')).forge, { pet: { n: 'Filemon', f: 'comic' } });

  Object.assign(shop.walletOf(MC.Kuba).forge, { 'pet/dog': { has: ['color', 'name'], color: '00ff00', name: 'Reksio', tint: 'ffffff', at: 1 }, 'hat/crown': { has: ['color', 'glow'], color: 'ffcc00', glow: null, at: 1 }, 'pet/panda': { has: ['name'], name: 'Bambus', at: 1 } });
  for (const k of ['pet/dog', 'hat/crown', 'pet/panda']) shop.giveThing(who('Kuba'), k);
  const all = ok(await call('GET', 'reforge', { nick: 'Kuba' }));
  assert.deepEqual([all.styles['pet/dog'].on, all.things['pet/dog'].color, all.things['pet/dog'].name, all.styles['hat/crown'].on, all.things['hat/crown'].color, all.styles['pet/panda'], all.things['pet/panda'].name], [1, '00ff00', 'Reksio', 1, 'ffcc00', undefined, 'Bambus']);
  const next = ok(await forge('Kuba', { key: 'hat/crown', style: 'new', buy: ['color'], set: { color: 'ffffff' } }));
  assert.deepEqual(next.styles.list.map((s) => [s.id, s.color]), [[1, 'ffcc00'], [2, 'ffffff']]);
});

test('others see it: on what is worn in that slot, in short keys – an older Hammer Client is not told', async () => {
  shop.giveThing(who('Ola'), 'cape/gold');
  shop.giveThing(who('Ola'), 'halo/halofire');
  shop.giveThing(who('Ola'), 'bow/bow_ice');
  ok(await forge('Ola', { key: 'cape/gold', buy: ['glow'], set: { glow: '123456' } }));
  ok(await forge('Ola', { key: 'halo/halofire', buy: ['color'], set: { color: 'abcdef' } }));
  ok(await wear('Ola', { cape: 'gold', cosmetics: { halo: true, haloStyle: 'halofire', sword: 'sword_fire', bow: 'bow_ice' } }));
  const seen = await looks('Ola');
  assert.deepEqual(seen.forge, { cape: { g: '123456' }, sword: { c: '00ff00', g: 'ffffff', s: 'embers', t: 'OLA' }, halo: { c: 'abcdef' } });
  assert.equal((await looks('Ola', '3.0.4')).forge, undefined);
  // a plain cape alone, but reforged: a look of its own
  ok(await wear('Ola', { cape: 'gold', cosmetics: null }));
  assert.deepEqual(await looks('Ola'), { cape: 'gold', forge: { cape: { g: '123456' } } });
  // everything switched off: nothing said
  ok(await forge('Ola', { key: 'cape/gold', set: { glow: null } }));
  assert.equal(await looks('Ola'), null);
});

test('the owner’s prices and the switch; a supported creator gets their part', async () => {
  assert.throws(() => shop.setSettings({ reforge: { color: -1 } }), /Przekuwanie – kolor: liczba młotków/);
  assert.throws(() => shop.setSettings({ reforge: { text: 'x' } }), /napis/);
  const saved = shop.setSettings({ reforge: { color: 40, specks: 0 } });
  assert.deepEqual([saved.reforge, saved.reforgeStandard], [{ ...reforge.PRICES, on: true, color: 40, specks: 0 }, { ...reforge.PRICES }]);
  assert.deepEqual(webStore.shop().reforge, { color: 40, specks: 0 });
  codes.addPromo({ code: 'IGA10', kind: 'creator', percent: 10, creatorName: 'Iga', creatorNick: 'Iga', creatorMc: MC.Iga }, '1', { currency: 'pln' });
  shop.support(who('Ola'), 'IGA10');
  const [mine, hers] = [shop.balanceOf(MC.Ola), shop.balanceOf(MC.Iga)];
  assert.equal(ok(await forge('Ola', { key: 'bow/bow_ice', buy: ['color', 'specks'], set: { color: '112233', specks: 'snow' } })).hammers, mine - 40);
  assert.equal(shop.balanceOf(MC.Iga), hers + 4);
  shop.setSettings({ reforge: { on: false } });
  refused(await forge('Ola', { key: 'bow/bow_ice', set: { color: '445566' } }), 409, /wyłączone. To, co masz przekute, zostaje/);
  assert.equal(ok(await call('GET', 'reforge', { nick: 'Ola' })).on, false);
  shop.setSettings({ reforge: { on: true, color: '', specks: null } });
  assert.deepEqual(webStore.shop().reforge, {});
});
