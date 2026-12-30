'use strict';

/* „Przekuwanie”: the colour formula shared with Hammer Client (js/forgecolor.js – the mod's core/ForgeColor.java, tied by
   test/fixtures/forge-colors.json), the launcher's part (src/main/reforge.js) against a stand-in of the website's API, and
   what the game's file says of it (hammerclient.js `forge`). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const FORGE = require('../src/renderer/js/forgecolor');
const { createReforge, wornForge, kindOf } = require('../src/main/reforge');
const { launcherFile } = require('../src/main/hammerclient');

const FIXTURE = path.join(__dirname, 'fixtures', 'forge-colors.json');
const MODS = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'test', 'resources', 'forge-colors.json');

test('a colour is laid over a picture exactly like in Hammer Client – pixel by pixel', () => {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  // (the mod writes this file – core/ForgeTest; the copy here is the launcher's test's own)
  if (fs.existsSync(MODS)) assert.deepEqual(fixture, JSON.parse(fs.readFileSync(MODS, 'utf8')), 'the mod\'s numbers changed: copy its forge-colors.json here');
  let n = 0;
  for (const [color, wants] of Object.entries(fixture.colors)) {
    const data = new Uint8ClampedArray(fixture.pixels.flatMap((p) => [2, 4, 6, 0].map((o) => parseInt(p.slice(o, o + 2), 16))));
    FORGE.recolor(data, color);
    wants.forEach((want, i) => {
      const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
      assert.equal([a, r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''), want, `${fixture.pixels[i]} in ${color}`);
      n += 1;
    });
  }
  assert.ok(n > 500);
});

test('what a thing takes: engravings and their letters on an item and on wings, a name in letters of its own on a pet, colour, glow and specks on every cosmetic, only a colour on a trail, none on a title', () => {
  const look = ['color', 'glow', 'pulse', 'specks'];
  assert.deepEqual(['sword', 'wings', 'pet', 'cape', 'trail', 'title', 'emote'].map((k) => FORGE.extrasOf(k)), [[...look, 'text', 'font', 'text2', 'text3'], [...look, 'text', 'font', 'text2', 'text3'], [...look, 'font', 'name'], look, ['color'], [], []]);
  assert.deepEqual([FORGE.name('  Pan   Żbik! '), FORGE.name('Szesnaście znakó'), FORGE.name('siedemnaście znak'), FORGE.name('a.b'), FORGE.name(5)], ['Pan Żbik!', 'Szesnaście znakó', null, null, null]);
  assert.deepEqual([FORGE.text('  Żółty   Smok '), FORGE.text('trzynaście zna'), FORGE.text('<b>'), FORGE.text(''), FORGE.hex('#FF9F43'), FORGE.hex('red')], ['Żółty Smok', null, null, null, 'ff9f43', null]);
  assert.deepEqual([kindOf('wings/angel'), kindOf('cape/design'), kindOf('cape/custom'), kindOf('title/title_boss'), kindOf('item/0123456789')], ['wings', null, null, null, null]);
});

test('what a glow does with the time: the same colours and the same strength as in Hammer Client', () => {
  const { lights } = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  assert.ok(lights.length > 90);
  for (const [pulse, glow, ms, color, strong] of lights) {
    const now = FORGE.light(pulse, glow, ms);
    assert.deepEqual([now.color, Math.round(now.strong * 1000)], [color, strong], `${pulse} at ${ms}`);
  }
});

test('the lists of the forge – specks, letters, what a glow does, prices and what stands on what – are the same in the launcher, the game and on the website', () => {
  const root = path.join(__dirname, '..', '..');
  const java = path.join(root, 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Forge.java');
  const site = path.join(root, 'hammershop-bot', 'src', 'web', 'reforge.js');
  if (!fs.existsSync(java) || !fs.existsSync(site)) return;
  const words = (text) => [...text.matchAll(/["']([a-z0-9]+)["']/g)].map((m) => m[1]);
  const mod = fs.readFileSync(java, 'utf8');
  const bot = fs.readFileSync(site, 'utf8');
  for (const [name, ours] of [['SPECKS', FORGE.SPECKS], ['PULSES', FORGE.PULSES], ['FONTS', Object.keys(FORGE.FONTS)]]) {
    assert.deepEqual(words(new RegExp(`List<String> ${name} = List\\.of\\(([^)]+)\\)`).exec(mod)[1]), ours, `the game: ${name}`);
    assert.deepEqual(words(new RegExp(`const ${name} = Object\\.freeze\\(\\[([^\\]]+)\\]`).exec(bot)[1]), ours, `the website: ${name}`);
  }
  assert.deepEqual(words(/const EXTRAS = Object\.freeze\(\[([^\]]+)\]/.exec(bot)[1]), FORGE.EXTRAS);
  const { PRICES } = require('../src/main/reforge');
  assert.deepEqual(Object.fromEntries([.../const PRICES = Object\.freeze\(\{([^}]+)\}/.exec(bot)[1].matchAll(/([a-z0-9]+): (\d+)/g)].map((m) => [m[1], Number(m[2])])), { ...PRICES });
  assert.deepEqual(JSON.parse(`{${/const NEEDS = Object\.freeze\(\{([^}]+)\}/.exec(bot)[1].replace(/'/g, '"').replace(/([a-z0-9]+):/g, '"$1":').trim()}}`), FORGE.NEEDS);
  // … and every font is there to be drawn with
  for (const id of Object.keys(FORGE.FONTS)) assert.ok(fs.statSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'fonts', `forge-${id}.woff2`)).size > 1500, id);
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'styles.css'), 'utf8');
  for (const id of Object.keys(FORGE.FONTS)) assert.ok(css.includes(`font-family:'Hammer Forge ${id}';src:url(assets/fonts/forge-${id}.woff2)`), id);
});

test('more engravings and their letters: sent, kept, written for the game; a design under a code – both ways, every part checked', async (t) => {
  const full = { has: ['glow', 'pulse', 'text', 'font', 'text2'], glow: '40c8e0', pulse: 'rainbow', text: 'GG', ink: 'ff0000', font: 'gothic', text2: 'PRO', at2: [100, 0, 45], color: null, specks: null };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-forge-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const answers = { 'POST /reforge': () => ({ forge: full, hammers: 10 }), 'GET /reforge': () => ({ on: true, prices: {}, things: { 'sword/sword_fire': full } }), 'POST /forge': () => ({ code: 'KU-7K2M-9QXR' }) };
  let found = null;
  const f = createReforge({ dir, account: () => ({ id: 'ab-cd' }), call: async (method, where, body) => (calls.push([method, where, body]), where.startsWith('/forge?') ? found : answers[`${method} ${where}`]()) });
  await f.refresh();
  assert.deepEqual(f.worn({ sword: 'sword_fire' }), { sword: { glow: '40c8e0', pulse: 'rainbow', text: 'GG', font: 'gothic', text2: 'PRO', at2: [100, 0, 45], ink: 'ff0000' } });
  assert.deepEqual(launcherFile({ forge: f.worn({ sword: 'sword_fire' }) }).forge.sword, f.worn({ sword: 'sword_fire' }).sword, 'the game gets all of it');
  await f.apply('sword/sword_fire', { buy: ['glow', 'pulse', 'text2', 'name'], set: { glow: '#40C8E0', pulse: 'rainbow', text2: ' PRO ', at2: [100, 0, 45], ink: '#FF0000', font: null } });
  assert.deepEqual(calls.at(-1)[2], { key: 'sword/sword_fire', buy: ['glow', 'pulse', 'text2'], set: { glow: '40c8e0', pulse: 'rainbow', font: null, text2: 'PRO', at2: [100, 0, 45], ink: 'ff0000' } });
  for (const [set, say] of [[{ pulse: 'disco' }, /z listy/], [{ font: 'arial' }, /z listy/], [{ text3: '<b>' }, /1 do 12/]]) await assert.rejects(f.apply('sword/sword_fire', { set }), say);
  // a design under a code
  assert.deepEqual(await f.share({ v: 1, kind: 'sword', color: 'ffffff' }), { code: 'KU-7K2M-9QXR' });
  found = { code: 'KU-7K2M-9QXR', design: { v: 1, kind: 'sword', color: 'FF0000', glow: 'x', text: 'GG', at: [0, 0, 80], font: 'comic', specks: 'dragons' } };
  assert.deepEqual(await f.find(' ku 7k2m 9qxr '), { code: 'KU-7K2M-9QXR', design: { kind: 'sword', color: 'ff0000', text: 'GG', at: [0, 0, 80], font: 'comic' } });
  assert.equal(calls.at(-1)[1], '/forge?code=ku%207k2m%209qxr');
  await assert.rejects(f.find('  '), /Wpisz kod projektu/);
  found = { code: '<img>', design: { v: 1, kind: 'sword', color: 'ff0000' } };
  await assert.rejects(f.find('KU-1'), /Nie ma takiego kodu projektu/);
});

function make(t, site) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-forge-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const seen = { calls: [], changes: 0, paid: [] };
  const forge = () => createReforge({
    dir, account: () => ({ id: 'ab-cd' }), onChange: () => (seen.changes += 1), onPaid: async (b) => seen.paid.push(b),
    call: async (method, pathname, body) => {
      seen.calls.push([method, pathname, body]);
      if (site.fail) throw Object.assign(new Error(site.fail), { status: 402 });
      return method === 'GET' ? { on: true, prices: { color: 80, glow: 100, specks: 'x' }, things: site.things ?? {} } : { forge: site.forge, hammers: 400 };
    },
  });
  return { dir, forge, seen };
}

test('asking, paying and changing; the last answer stays for a start without a connection', async (t) => {
  const site = { things: { 'wings/angel': { has: ['color'], color: '4F7BFF', glow: 'ffffff', specks: null, text: null }, 'title/title_boss': { has: ['color'] }, 'sword/sword_fire': { has: ['text', 'color'], text: 'Nick', color: null } } };
  const { forge, seen } = make(t, site);
  const f = forge();
  assert.equal(f.state(), null);
  const st = await f.refresh();
  assert.deepEqual(st.prices, { color: 80, glow: 100, pulse: 75, specks: 150, text: 50, font: 50, text2: 75, text3: 100, name: 100 });
  assert.deepEqual(st.things, { 'wings/angel': { has: ['color'], color: '4f7bff', glow: null, specks: null, text: null }, 'sword/sword_fire': { has: ['color', 'text'], color: null, glow: null, specks: null, text: 'Nick' } });
  assert.equal(seen.changes, 1);
  // a new launcher, no connection: what was reforged is still there
  site.fail = 'offline';
  const again = forge();
  assert.deepEqual(again.worn({ wings: 'angel', sword: 'sword_ice', cape: '' }), { wings: { color: '4f7bff' } });
  await assert.rejects(again.refresh());
  site.fail = null;
  site.forge = { has: ['color', 'glow'], color: '4f7bff', glow: 'ff00aa' };
  const res = await again.apply('wings/angel', { buy: ['glow', 'name', 'x'], set: { glow: '#FF00AA' } });
  assert.deepEqual(seen.calls.at(-1), ['POST', '/reforge', { key: 'wings/angel', buy: ['glow'], set: { glow: 'ff00aa' } }], 'wings take no name');
  assert.deepEqual([res.hammers, res.state.things['wings/angel'].glow, seen.paid], [400, 'ff00aa', [400]]);
  // the website's own words come through; nonsense is stopped before it is asked
  site.fail = 'Brakuje Ci 40 młotków.';
  await assert.rejects(again.apply('wings/angel', { set: { color: '112233' } }), /Brakuje Ci 40/);
  await assert.rejects(again.apply('wings/angel', { set: { color: 'zielony' } }), /Wybierz kolor/);
  await assert.rejects(again.apply('sword/sword_fire', { set: { text: 'za długi napis!' } }), /1 do 12/);
  await assert.rejects(again.apply('title/title_boss', { buy: ['color'] }), /nie da się przekuć/);
});

test('styles: every one checked, a new one, another one worn, the original', async (t) => {
  const list = [{ id: 1, has: ['color'], color: '38B6FF' }, { id: 4, has: ['glow'], glow: 'ff00aa' }, { id: 'x', has: ['color'] }, null];
  const site = { things: { 'wings/angel': { has: ['color'], color: '38b6ff' } } };
  const { forge, seen, dir } = make(t, site);
  const answers = { 'GET /reforge': () => ({ on: true, prices: {}, things: site.things, styles: { 'wings/angel': { on: 1, list }, 'title/title_boss': { on: 1, list }, 'hat/crown': { on: 7, list: [] } } }) };
  const f = createReforge({ dir, account: () => ({ id: 'ab-cd' }), onChange: () => (seen.changes += 1), call: async (method, where, body) => (seen.calls.push([method, where, body]), answers[`${method} ${where}`](body)) });
  const st = await f.refresh();
  assert.equal(st.maxStyles, 3);
  assert.deepEqual(Object.keys(st.styles), ['wings/angel'], 'only things of the forge, only with styles');
  assert.deepEqual([st.styles['wings/angel'].on, st.styles['wings/angel'].list.map((s) => [s.id, s.color, s.glow])], [1, [[1, '38b6ff', null], [4, null, 'ff00aa']]]);
  // another one is worn: the figure and the game's file follow at once
  answers['POST /reforge'] = () => ({ forge: { has: ['glow'], glow: 'ff00aa' }, styles: { on: 4, list }, hammers: 5 });
  const res = await f.wearStyle('wings/angel', 4);
  assert.deepEqual(seen.calls.at(-1), ['POST', '/reforge', { key: 'wings/angel', wear: 4 }]);
  assert.equal(res.state.styles['wings/angel'].on, 4);
  assert.deepEqual(f.worn({ wings: 'angel' }), { wings: { glow: 'ff00aa' } });
  // the original
  answers['POST /reforge'] = () => ({ forge: { has: [] }, styles: { on: 0, list }, hammers: 5 });
  await f.wearStyle('wings/angel', 0);
  assert.equal(f.worn({ wings: 'angel' }), null);
  // a new one, and changing one that is there
  await f.apply('wings/angel', { style: 'new', buy: ['color'], set: { color: '#112233' } });
  assert.deepEqual(seen.calls.at(-1)[2], { key: 'wings/angel', style: 'new', buy: ['color'], set: { color: '112233' } });
  await f.apply('wings/angel', { style: 4, buy: [], set: { glow: '#112233' } });
  assert.equal(seen.calls.at(-1)[2].style, 4);
  // a website from before styles: nothing is missing
  answers['GET /reforge'] = () => ({ on: true, prices: {}, things: site.things });
  assert.deepEqual((await f.refresh()).styles, {});
  assert.ok(forge().state().things['wings/angel'], 'kept for a start without a connection');
});

test('the game\'s file: only what is worn, by its slot, every value checked – and nothing at all without it', () => {
  const things = { 'cape/gold': { has: ['color'], color: 'ff0000' }, 'sword/sword_fire': { has: ['text', 'glow'], glow: '00ffff', text: 'Kowal' }, 'hat/crown': { has: ['color'], color: null } };
  assert.deepEqual(wornForge(things, { cape: 'gold', sword: 'sword_fire', hat: 'crown', wings: 'angel' }), { cape: { color: 'ff0000' }, sword: { glow: '00ffff', text: 'Kowal' } });
  assert.equal(wornForge(things, { hat: 'crown' }), null);
  assert.deepEqual(launcherFile({ forge: { cape: { color: '#FF0000' }, sword: { text: 'Kowal', glow: 'x' }, title: { color: 'ffffff' }, trail: { color: '00ff00', glow: '00ff00' } } }).forge, { cape: { color: 'ff0000' }, trail: { color: '00ff00' }, sword: { text: 'Kowal' } });
  assert.equal('forge' in launcherFile({}), false, 'the file stays as it was');
  assert.equal('forge' in launcherFile({ forge: { hat: { color: 'nope' } } }), false);
});

test('where the engraving stands: the same places and limits as in the mod, sent and kept, never without words', async (t) => {
  // the numbers of core/ItemMesh PLACES (without the last two: how far from the middle of the item they lie)
  const java = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'ItemMesh.java');
  if (fs.existsSync(java)) {
    const found = Object.fromEntries([...fs.readFileSync(java, 'utf8').matchAll(/ItemSkins\.([A-Z]+), new float\[\] \{([^}]+)\}/g)].map(([, slot, list]) => [slot.toLowerCase(), list.split(',').map((n) => parseFloat(n)).slice(0, 8)]));
    const wings = /float\[\] PLACE = \{([^}]+)\}/.exec(fs.readFileSync(path.join(path.dirname(java), 'WingWords.java'), 'utf8'))[1].split(',').map((n) => parseFloat(n));
    assert.deepEqual({ ...found, wings }, FORGE.PLACES);
  }
  assert.deepEqual(FORGE.at([10, -20, 130]), [10, -20, 130]);
  for (const bad of [null, [0, 0], [101, 0, 100], [0, 0, 39], [0, 0.5, 100], 'x']) assert.equal(FORGE.at(bad), null);
  const usual = FORGE.place('sword', null, 5);
  assert.deepEqual([usual.x, usual.y, usual.scale], [9.9, 9.9, 1]);
  assert.ok(Math.abs(FORGE.place('shield', null, 5).y - 6.6) < 1e-9, 'a shield: over its middle, as always');
  const far = (wide) => FORGE.place('sword', [100, 0, 100], wide).x - 9.9;
  assert.ok(far(3) > far(10) && far(10) > 0, 'long words move less');
  assert.ok(FORGE.place('sword', [0, 0, 130], 11).scale * 11 <= 11.81, 'and grow only as far as they fit');

  const site = { forge: { has: ['text'], text: 'GG', at: [10, 0, 120] } };
  const { forge, seen } = make(t, site);
  const f = forge();
  await f.refresh();
  assert.deepEqual((await f.apply('sword/sword_fire', { set: { at: [10, 0, 120] } })).forge.at, [10, 0, 120]);
  assert.deepEqual(seen.calls.at(-1)[2], { key: 'sword/sword_fire', buy: [], set: { at: [10, 0, 120] } });
  assert.deepEqual(f.worn({ sword: 'sword_fire' }), { sword: { text: 'GG', at: [10, 0, 120] } });
  assert.deepEqual(launcherFile({ forge: { sword: { text: 'GG', at: [10, 0, 120] }, bow: { color: 'ffffff', at: [1, 1, 100] } } }).forge, { bow: { color: 'ffffff' }, sword: { text: 'GG', at: [10, 0, 120] } });
  // a hat has no words, so no place either
  await f.apply('hat/crown', { set: { color: null, at: [1, 1, 100] } }).catch(() => null);
  assert.deepEqual(seen.calls.at(-1)[2].set, { color: null });
});

test('a pet\'s name: sent with its colour, kept, written for the game – and never on anything else', async (t) => {
  const site = { forge: { has: ['name'], color: null, glow: null, specks: null, text: null, at: null, name: 'Pan Żbik', tint: '3ae07a' } };
  const { forge, seen } = make(t, site);
  const f = forge();
  await f.refresh();
  const res = await f.apply('pet/fox', { buy: ['name', 'text'], set: { name: ' Pan  Żbik ', tint: '#3AE07A', text: 'x' } });
  assert.deepEqual(seen.calls.at(-1)[2], { key: 'pet/fox', buy: ['name'], set: { name: 'Pan Żbik', tint: '3ae07a' } });
  assert.deepEqual(res.forge, { has: ['name'], color: null, glow: null, specks: null, text: null, name: 'Pan Żbik', tint: '3ae07a' });
  assert.deepEqual(f.worn({ pet: 'fox' }), { pet: { name: 'Pan Żbik', tint: '3ae07a' } });
  assert.deepEqual(launcherFile({ forge: { pet: { name: 'Pan Żbik', tint: '3ae07a' }, hat: { name: 'Nie', color: 'ffffff' } } }).forge, { hat: { color: 'ffffff' }, pet: { name: 'Pan Żbik', tint: '3ae07a' } });
  await f.apply('pet/fox', { set: { name: null, tint: null } });
  assert.deepEqual(seen.calls.at(-1)[2].set, { name: null, tint: null });
  await assert.rejects(f.apply('pet/fox', { set: { name: 'x'.repeat(17) } }), /Imię: od 1 do 16/);
  await f.apply('wings/angel', { set: { color: null, tint: 'ffffff' } }).catch(() => null);
  assert.deepEqual(seen.calls.at(-1)[2].set, { color: null });
});

test('things from a code are named by the website: kept with the answer, nonsense left out', async (t) => {
  const { cleanState } = require('../src/main/reforge');
  assert.deepEqual(cleanState({ on: true, prices: {}, things: {}, locked: ['wings/dragon', 'title/title_boss', 'x', 5] }).locked, ['wings/dragon']);
  assert.deepEqual(cleanState({ on: true, prices: {}, things: {} }).locked, [], 'an older website says nothing');
});
