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
const ok = (res) => (assert.equal(res.status, 200, JSON.stringify(res.body)), res.body);
const refused = (res, status, pattern) => (assert.equal(res.status, status, JSON.stringify(res.body)), assert.match(res.body.error, pattern));
const forge = (nick, body) => call('POST', 'reforge', { nick, body });
const wear = (nick, body) => call('PUT', 'cape', { body, headers: { 'x-minecraft-token': `token-${nick}` } });
const looks = async (nick, client = '3.0.5') => (await call('GET', `capes?uuids=${MC[nick]}`, { headers: { 'user-agent': `HammerClient/${client} (1.21.8)` } })).body.looks?.[MC[nick]] ?? null;

test('bought once per thing, then changed, switched off and on for nothing', async () => {
  shop.giveThing(who('Ola'), 'sword/sword_fire');
  assert.deepEqual(ok(await call('GET', 'reforge', { nick: 'Ola' })), { on: true, prices: { color: 100, glow: 100, specks: 150, text: 50, name: 100 }, things: {}, locked: [], hammers: 0 });
  refused(await forge('Ola', { key: 'sword/sword_fire', buy: ['color'], set: { color: '#FF9F43' } }), 402, /Brakuje Ci 100 🔨 – to kosztuje 100 🔨, a masz 0 🔨/);
  assert.deepEqual(reforge.thingsOf(MC.Ola), {}, 'nothing was written');
  shop.grant(who('Ola'), 1000);
  const first = ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['color', 'text'], set: { color: '#FF9F43', text: '  Żółw  _1! ', at: null } }));
  assert.deepEqual(first, { forge: { has: ['color', 'text'], color: 'ff9f43', glow: null, specks: null, text: 'Żółw _1!', at: null }, hammers: 850 });
  // paid for already: changing is free, also when the launcher says „buy” again
  assert.deepEqual(ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['color'], set: { color: '00ff00', text: null, at: null } })), { forge: { has: ['color', 'text'], color: '00ff00', glow: null, specks: null, text: null, at: null }, hammers: 850 });
  assert.equal(ok(await forge('Ola', { key: 'sword/sword_fire', set: { text: 'OLA', at: null } })).hammers, 850);
  assert.deepEqual(ok(await forge('Ola', { key: 'sword/sword_fire', buy: ['glow', 'specks'], set: { glow: '#ffffff', specks: 'embers' } })), { forge: { has: ['color', 'glow', 'specks', 'text'], color: '00ff00', glow: 'ffffff', specks: 'embers', text: 'OLA', at: null }, hammers: 600 });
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
  refused(await forge('Ola', { key: 'wings/angel', buy: ['text'], set: { text: 'OLA' } }), 400, /Napis da się wykuć tylko na mieczu/);
  refused(await forge('Ola', { key: 'wings/angel', set: { color: 'ffffff' } }), 400, /nie ma jeszcze dodatku „kolor” – najpierw go wykuj/);
  for (const key of ['title/title_legend', 'emote/guitar', 'spray/spray_crown', 'entrance/entrance_portal', 'sky/sky_neon']) refused(await forge('Ola', { key, buy: ['color'] }), 400, /Tego nie da się przekuć/);
  refused(await forge('Ola', { key: 'cape/design', buy: ['color'] }), 400, /Własnej peleryny się nie przekuwa/);
  refused(await forge('Ola', { key: 'item/0123456789', buy: ['color'] }), 400, /Peleryny z obrazka nie da się przekuć/);
  refused(await forge('Ola', { key: 'wings/nic', buy: ['color'] }), 400, /Nie ma takiej rzeczy/);
  assert.equal(shop.balanceOf(MC.Ola), before);
  assert.deepEqual(reforge.KINDS.trail, ['color']);
  assert.deepEqual(Object.keys(reforge.KINDS).sort(), ['cape', 'wings', 'halo', 'hat', 'pet', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'trail', 'sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident'].sort());
});

test('only what one has for good: not what Hammer+ lends for a month, nor a code for some days – Hammer+ forever may', async () => {
  shop.grant(who('Kuba'), 1000);
  refused(await forge('Kuba', { key: 'wings/angel', buy: ['color'], set: { color: 'ff0000' } }), 403, /„Skrzydła: Anielskie” kup w Sklepie \(„Kup na zawsze”\)/);
  plusUntil.set(MC.Kuba, Math.floor(Date.now() / 1000) + 86_400);
  refused(await forge('Kuba', { key: 'wings/angel', buy: ['color'], set: { color: 'ff0000' } }), 403, /na zawsze/);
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
  refused(await forge('Kuba', { key: 'wings/s1phoenix', buy: ['color'] }), 403, /Najpierw zdobądź „Skrzydła Feniksa”/);
  shop.giveThing(who('Kuba'), 'wings/s1phoenix', { season: 1 });
  assert.equal(ok(await forge('Kuba', { key: 'wings/s1phoenix', buy: ['specks'], set: { specks: 'embers' } })).hammers, 650, 'a thing won in a season');
  plusUntil.delete(MC.Kuba);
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
  await new Promise((r) => setTimeout(r, 3));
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
  for (const at of [[101, 0, 100], [0, 0, 60], [0, 0, 131], [0, 0.5, 100], [0, 0], 'x', { x: 1 }]) refused(await forge('Ola', { key, set: { at } }), 400, /Miejsce napisu/);
  ok(await wear('Ola', { cape: null, cosmetics: { sword: 'sword_fire' } }));
  assert.deepEqual((await looks('Ola')).forge.sword, { c: '00ff00', g: 'ffffff', s: 'embers', t: 'OLA', p: [40, -100, 120] });
  const back = ok(await forge('Ola', { key, set: { color: null, glow: null, specks: null, text: null, at: null } }));
  assert.deepEqual(back, { forge: { has: ['color', 'glow', 'specks', 'text'], color: null, glow: null, specks: null, text: null, at: null }, hammers: paid }, 'nothing comes back, nothing is lost');
  assert.equal((await looks('Ola'))?.forge, undefined);
  const again = ok(await forge('Ola', { key, set: { color: '00ff00', glow: 'ffffff', specks: 'embers', text: 'OLA' } }));
  assert.deepEqual([again.hammers, again.forge.at], [paid, null], 'switched on again for nothing');
  // a thing reforged before it was found to come from a code can still be put back
  shop.prizeThing(`gift:g2:${MC.Ola}:thing:hat/wizard`, who('Ola'), 'hat/wizard');
  shop.walletOf(MC.Ola).forge['hat/wizard'] = { has: ['color'], color: 'ff0000', at: 1 };
  refused(await forge('Ola', { key: 'hat/wizard', set: { color: '00ff00' } }), 403, /masz z kodu/);
  assert.equal(ok(await forge('Ola', { key: 'hat/wizard', set: { color: null } })).forge.color, null);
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
  assert.deepEqual(named, { forge: { has: ['name'], color: null, glow: null, specks: null, text: null, at: null, name: 'Pan Żbik!', tint: '3ae07a' }, hammers: before - 100 });
  assert.equal(ok(await forge('Iga', { key: 'pet/fox', set: { name: 'Reksio', tint: null } })).hammers, before - 100, 'another name costs nothing');
  ok(await wear('Iga', { cape: null, cosmetics: { pet: 'fox' } }));
  assert.deepEqual((await looks('Iga')).forge, { pet: { n: 'Reksio' } });
  ok(await forge('Iga', { key: 'pet/fox', set: { tint: 'ff5cc8' } }));
  assert.deepEqual((await looks('Iga')).forge, { pet: { n: 'Reksio', k: 'ff5cc8' } });
  // lent by a running Hammer+: the name may be bought, the colour of the pet may not
  refused(await forge('Iga', { key: 'pet/bee', buy: ['name'], set: { name: 'Maja' } }), 403, /na zawsze/);
  plusUntil.set(MC.Iga, Math.floor(Date.now() / 1000) + 86_400);
  assert.equal(ok(await forge('Iga', { key: 'pet/bee', buy: ['name'], set: { name: 'Maja' } })).forge.name, 'Maja');
  refused(await forge('Iga', { key: 'pet/bee', buy: ['color'], set: { color: 'ff0000' } }), 403, /na zawsze/);
  refused(await forge('Iga', { key: 'pet/bee', buy: ['name', 'color'], set: { name: 'Maja', color: 'ff0000' } }), 403, /na zawsze/);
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
  assert.deepEqual([saved.reforge, saved.reforgeStandard], [{ on: true, color: 40, glow: 100, specks: 0, text: 50, name: 100 }, { color: 100, glow: 100, specks: 150, text: 50, name: 100 }]);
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
