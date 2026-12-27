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

test('what a thing takes: four extras on an item, three on a cosmetic, only a colour on a trail, none on a title', () => {
  assert.deepEqual(['sword', 'wings', 'cape', 'trail', 'title', 'emote'].map((k) => FORGE.extrasOf(k).length), [4, 3, 3, 1, 0, 0]);
  assert.deepEqual([FORGE.text('  Żółty   Smok '), FORGE.text('trzynaście zna'), FORGE.text('<b>'), FORGE.text(''), FORGE.hex('#FF9F43'), FORGE.hex('red')], ['Żółty Smok', null, null, null, 'ff9f43', null]);
  assert.deepEqual([kindOf('wings/angel'), kindOf('cape/design'), kindOf('cape/custom'), kindOf('title/title_boss'), kindOf('item/0123456789')], ['wings', null, null, null, null]);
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
  assert.deepEqual(st.prices, { color: 80, glow: 100, specks: 150, text: 50 });
  assert.deepEqual(st.things, { 'wings/angel': { has: ['color'], color: '4f7bff', glow: null, specks: null, text: null }, 'sword/sword_fire': { has: ['color', 'text'], color: null, glow: null, specks: null, text: 'Nick' } });
  assert.equal(seen.changes, 1);
  // a new launcher, no connection: what was reforged is still there
  site.fail = 'offline';
  const again = forge();
  assert.deepEqual(again.worn({ wings: 'angel', sword: 'sword_ice', cape: '' }), { wings: { color: '4f7bff' } });
  await assert.rejects(again.refresh());
  site.fail = null;
  site.forge = { has: ['color', 'glow'], color: '4f7bff', glow: 'ff00aa' };
  const res = await again.apply('wings/angel', { buy: ['glow', 'text', 'x'], set: { glow: '#FF00AA' } });
  assert.deepEqual(seen.calls.at(-1), ['POST', '/reforge', { key: 'wings/angel', buy: ['glow'], set: { glow: 'ff00aa' } }], 'wings take no text');
  assert.deepEqual([res.hammers, res.state.things['wings/angel'].glow, seen.paid], [400, 'ff00aa', [400]]);
  // the website's own words come through; nonsense is stopped before it is asked
  site.fail = 'Brakuje Ci 40 młotków.';
  await assert.rejects(again.apply('wings/angel', { set: { color: '112233' } }), /Brakuje Ci 40/);
  await assert.rejects(again.apply('wings/angel', { set: { color: 'zielony' } }), /Wybierz kolor/);
  await assert.rejects(again.apply('sword/sword_fire', { set: { text: 'za długi napis!' } }), /1 do 12/);
  await assert.rejects(again.apply('title/title_boss', { buy: ['color'] }), /nie da się przekuć/);
});

test('the game\'s file: only what is worn, by its slot, every value checked – and nothing at all without it', () => {
  const things = { 'cape/gold': { has: ['color'], color: 'ff0000' }, 'sword/sword_fire': { has: ['text', 'glow'], glow: '00ffff', text: 'Kowal' }, 'hat/crown': { has: ['color'], color: null } };
  assert.deepEqual(wornForge(things, { cape: 'gold', sword: 'sword_fire', hat: 'crown', wings: 'angel' }), { cape: { color: 'ff0000' }, sword: { glow: '00ffff', text: 'Kowal' } });
  assert.equal(wornForge(things, { hat: 'crown' }), null);
  assert.deepEqual(launcherFile({ forge: { cape: { color: '#FF0000' }, sword: { text: 'Kowal', glow: 'x' }, title: { color: 'ffffff' }, trail: { color: '00ff00', glow: '00ff00' } } }).forge, { cape: { color: 'ff0000' }, trail: { color: '00ff00' }, sword: { text: 'Kowal' } });
  assert.equal('forge' in launcherFile({}), false, 'the file stays as it was');
  assert.equal('forge' in launcherFile({ forge: { hat: { color: 'nope' } } }), false);
});
