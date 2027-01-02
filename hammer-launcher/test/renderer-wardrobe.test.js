'use strict';

/* What a player wears and buys (from 2.1.1), in Chromium on the fake launcher of scripts/preview.js (like renderer.test.js):
   the Szafa with the live figure, the Sklep's Witryna and Katalog, „Kup na zawsze”, limited editions, the season with its
   track, reforging – and the figure itself: stopped while a game runs, let go when nobody shows it, flat without WebGL.
   Needs Playwright's Chromium – without it the tests are skipped. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let chromium = null;
let mock = null;
let PAGE = null;
let openPage = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE, openPage } = require('../scripts/preview'));
  available = fs.existsSync(chromium.executablePath());
} catch {
  // Playwright is a development tool – a machine without it still runs every other test
}
const skip = available ? false : 'Chromium (Playwright) is not installed here – npx playwright install chromium';
const read = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', ...p), 'utf8'));
const DICTIONARY = read('i18n', 'en.json');
const COSMETICS = read('assets', 'cosmetics', 'cosmetics.json');
const CAPES = read('assets', 'capes', 'capes.json');
const ITEM_SKINS = read('assets', 'itemskins', 'itemskins.json').items;
const STYLES = read('assets', 'styles', 'styles.json');
const EFFECTS = { effects: read('assets', 'effects', 'effects.json').effects, pictures: read('assets', 'effects', 'pictures.json') };
const sold = (list, slot) => list.filter((c) => c.slot === slot && !c.season && !c.earned && !c.owner && !c.plus);

let browser = null;
let flat = null; // a Chromium without WebGL
const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

/** The launcher's window on the fake launcher; an error in the page's console fails the test. webgl: false – a computer that has none. */
async function withLauncher({ patch = null, width = 1366, height = 768, lang = 'pl', webgl = true, reducedMotion = null } = {}, walk) {
  if (!webgl) flat ??= await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] });
  const page = await (webgl ? browser : flat).newPage({ viewport: { width, height }, ...(reducedMotion && { reducedMotion }) });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    for (const [name, data] of Object.entries({ __capes: CAPES, __cosmetics: COSMETICS, __itemskins: ITEM_SKINS, __styles: STYLES, __effects: EFFECTS })) await page.addInitScript(([n, d]) => (window[n] = d), [name, data]);
    await page.addInitScript(mock);
    await page.addInitScript(() => window.hs.settings.set({ glassBlur: false, themeMotion: false })); // (no graphics card here: the blur is not what is looked at)
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    for (const fn of [patch].flat().filter(Boolean)) await page.addInitScript(fn);
    await page.goto(PAGE, { timeout: 40000 }); // (a machine busy with other things)
    await page.waitForSelector('#app:not(.booting)');
    await page.evaluate(() => HS.figure3d.tune({ quality: 0, slow: true })); // (drawn by the processor: small and rarely)
    const nav = (title, opts) => openPage(page, title, opts);
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 30000 }).then((handle) => handle.jsonValue());
    await walk({ page, nav, until });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}
/** The page is translated in the frame after it changed. */
const translated = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
/** Nothing is cut off at the window's right edge and nothing on the page is wider than it. */
const fits = async (page, where) => assert.deepEqual(await page.evaluate(() => [document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]), [0, 0], where);
const thing = (key) => `.wd-tile[data-thing="${key}"]`;

/* ── Kreator peleryny ── */
ui('„Gotowe zestawy”: one click puts the whole outfit on and one takes it off again; without Hammer+ the window says what is missing and what it costs', async () => {
  const body = () => window.hs.plus.cosmetics().then((c) => ({ wings: c.wings || '', hat: c.hat || '', pet: c.pet || '', aura: c.aura || '', back: c.back || '', trail: c.trail || '' }));
  await withLauncher({ patch: () => window.hs.plus }, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await page.evaluate(() => window.hs.plus.setCosmetic('hat', 'crown'));
    await nav('Graj');
    await nav('Szafa');
    await page.locator('.wd-sets').click();
    const ids = await page.evaluate(() => HS_SETS.SETS.map((s) => s.id));
    await until((n) => document.querySelectorAll('[data-ready]').length === n, ids.length);
    // on: everything of it, and what it does not name there comes off
    await page.locator('[data-ready="hell"] button', { hasText: 'Załóż' }).click();
    await until(() => document.querySelector('[data-ready="hell"].on'));
    assert.deepEqual(await page.evaluate(body), { wings: 'demonwings', hat: 'ramhorns', pet: 'cerberus', aura: 'hellgate', back: '', trail: '' });
    // … and the way back
    const back = page.locator('.toast', { hasText: 'Masz na sobie zestaw „Władca piekieł”' }).locator('button', { hasText: 'Cofnij' });
    await back.evaluate((b) => b.focus()); // (it stays as long as somebody is at it – a slow machine needs longer than the message lasts)
    await page.waitForTimeout(9500);
    await back.evaluate((b) => b.click());
    await until(() => !document.querySelector('[data-ready].on'));
    assert.deepEqual(await page.evaluate(body), { wings: '', hat: 'crown', pet: '', aura: '', back: '', trail: '' });
    // the window: every thing by name, and the same button
    await page.locator('[data-ready="arcade"] .wd-pic').click();
    await until(() => document.querySelectorAll('.set-thing').length === 7);
    assert.match(await page.locator('.set-things').innerText(), /Automat na plecach[\s\S]*Mimik/);
    assert.equal(await page.locator('.set-thing.locked').count(), 0);
    await page.locator('.modal button', { hasText: 'Załóż cały zestaw' }).click();
    await until(() => !document.querySelector('.modal') && document.querySelector('[data-ready="arcade"].on'));
    assert.equal((await page.evaluate(body)).back, 'arcade');
  });
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Szafa');
    await page.locator('.wd-sets').click();
    await until(() => document.querySelectorAll('[data-ready]').length > 10);
    assert.match(await page.locator('[data-ready="hell"]').innerText(), /Masz 0 z 9[\s\S]*Zobacz/);
    await page.locator('[data-ready="hell"] button', { hasText: 'Zobacz' }).click();
    await until(() => document.querySelectorAll('.set-thing.locked').length === 9);
    const words = await page.locator('.modal').innerText();
    assert.match(words, /Brakuje: 9 rzeczy/);
    assert.match(words, /Z aktywnym Hammer\+ nosisz wszystkie te rzeczy od razu/);
    assert.equal(await page.locator('.modal button.primary').isDisabled(), true, 'nothing of it to put on');
    // the price leads to the thing's own window in the Sklep
    await page.locator('.set-thing[data-part="pet/cerberus"] button').click();
    await page.locator('.modal', { hasText: 'Mały cerber' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  });
  // in English: the names of the outfits and of what is missing too – in the tiles, the tips and what is said
  await withLauncher({ lang: 'en' }, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await page.locator('.wd-sets').click();
    await until(() => document.querySelectorAll('[data-ready]').length > 10);
    // (the layer that translates comes right after the page: it is waited for, not read at once)
    await until(() => {
      const tile = document.querySelector('[data-ready="hell"]');
      return /Lord of hell/.test(tile?.innerText ?? '') && tile.querySelector('button')?.title === 'Put on the ready outfit “Lord of hell”';
    });
    await page.locator('[data-ready="hell"] button').click();
    await page.locator('.toast', { hasText: 'You are wearing the outfit “Lord of hell”.' }).waitFor();
    assert.equal(await page.evaluate(() => HS.t('Założono „Władca piekieł” – bez: Mały cerber, Rogi władcy ognia.')), 'Put on “Lord of hell” – without: Little Cerberus, Horns of the fire lord.');
  });
});

ui('Kreator peleryny: a shape is added, dragged, stretched, turned and layered right on the cape; undone, kept when the window closes, saved', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(() => window.__plus(true));
    const open = async () => {
      await page.evaluate(() => void HS.openCapeDesigner());
      await page.waitForSelector('.cdz-cape');
    };
    await open();
    const D = "window.HS_CAPE_DESIGN2";
    const names = () => page.locator('.cdz-layer-name span').allInnerTexts();
    const slide = (id) => page.locator(`[data-slide="${id}"]`).inputValue().then(Number);
    assert.deepEqual(await names(), ['Błysk', 'Młotek', 'Słońce'], 'the topmost first');
    assert.equal(await page.locator('.cdz-shape').count(), await page.evaluate(`${D}.DATA.shapes.length`), 'every shape to add');
    await page.locator('.cdz-chip[data-group="animals"]').click();
    assert.ok((await page.locator('.cdz-shape').count()) < 20);
    await page.locator('.cdz-shape[data-shape="cat"]').click();
    assert.deepEqual(await names(), ['Kot', 'Błysk', 'Młotek', 'Słońce']);

    // dragged with the mouse: to the left edge of the cape and near its middle line, which holds it
    const board = await page.locator('.cdz-board').boundingBox();
    const at = (x, y) => [board.x + (x / 80) * board.width, board.y + (y / 128) * board.height];
    const drag = async (from, to) => {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
      await page.mouse.move(...to);
      await page.mouse.up();
    };
    const middle = async (sel) => page.locator(sel).boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height / 2]);
    let [x, y] = [await slide('x'), await slide('y')];
    await drag(at(x + 0.5, y + 6.5), at(20.5, 71.5));
    assert.deepEqual([await slide('x'), await slide('y')], [20, 64], 'moved with the mouse, and held by the middle line');
    // the corner makes it bigger, the side wider, the circle turns it
    const size = await slide('size');
    await drag(await middle('.cdz-frame:not(.twin) .cdz-grip.br'), at(20 + 34, 64 + 34));
    assert.ok((await slide('size')) > size * 1.5, 'stretched by the corner');
    const [w, ht] = [await slide('w'), await slide('h')];
    await drag(await middle('.cdz-frame:not(.twin) .cdz-grip.e'), at(20 + 10, 64));
    assert.ok((await slide('w')) < w / 2 && (await slide('h')) === ht, 'only narrower');
    await drag(await middle('.cdz-turn'), at(20 + 40, 64));
    assert.equal(await slide('r'), 90, 'a quarter turn');
    // the keyboard moves it by a pixel
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await until(() => document.querySelector('[data-slide="x"]').value === '21' && document.querySelector('[data-slide="y"]').value === '72');

    // both sides, a colour, the look; one place lower among the layers
    await page.locator('[data-do="mirror"]').click();
    await page.waitForSelector('.cdz-frame.twin:not([hidden])');
    await page.locator('.cdz-swatch[title="#5ad1ff"]').click();
    await page.locator('.cdz-look .seg button', { hasText: 'Poświata' }).click();
    await page.locator('.cdz-layer.on [data-do="down"]').click();
    assert.deepEqual(await names(), ['Błysk', 'Kot', 'Młotek', 'Słońce']);
    // a click on the cape picks what lies there, one beside everything picks nothing
    await page.mouse.click(...at(76, 124));
    assert.equal(await page.locator('.cdz-layer.on').count(), 0);
    await page.mouse.click(...at(40, 45));
    assert.equal(await page.locator('.cdz-layer.on').innerText(), 'Młotek');
    await page.keyboard.press('Delete');
    assert.deepEqual(await names(), ['Błysk', 'Kot', 'Słońce']);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await names(), ['Błysk', 'Kot', 'Młotek', 'Słońce'], 'undone');

    // the ground and the trim
    await page.locator('.cdz-tab[data-tab="ground"]').click();
    await page.locator('.cdz-tile[data-id="scales"]').click();
    await page.locator('.cdz-tab[data-tab="trim"]').click();
    await page.locator('.cdz-tile[data-id="studs"]').click();
    await page.locator('.cdz-panel .seg button', { hasText: 'Kształty na wierzchu' }).click();

    // closed without saving: the design is there again; saved, it is worn exactly so
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.cdz').count(), 0);
    await open();
    assert.deepEqual(await names(), ['Błysk', 'Kot', 'Młotek', 'Słońce']);
    await page.locator('.cdz-foot .btn.primary').click();
    await until(() => !document.querySelector('.cdz'));
    const saved = await page.evaluate(`HS.api.plus.capes().then((c) => ({ on: c.selected, d: ${D}.parse(c.design) }))`);
    assert.equal(saved.on, 'design');
    const cat = saved.d.layers[2];
    assert.deepEqual([saved.d.pattern, saved.d.frame, saved.d.frameUnder, saved.d.layers.map((l) => l.shape)], ['scales', 'studs', true, ['sun', 'hammer', 'cat', 'sparkle']]);
    assert.deepEqual([cat.x, cat.y, cat.r, cat.mirror, cat.color, cat.edge], [21, 72, 90, true, '5ad1ff', 'glow']);
    // … and opening it again shows the saved one
    await open();
    assert.deepEqual(await names(), ['Błysk', 'Kot', 'Młotek', 'Słońce']);
  });
});

ui('Kreator peleryny: a design from before the layers opens as layers; ready ones, the limit, and a small window in English', async () => {
  await withLauncher({ width: 1040, height: 660, lang: 'en' }, async ({ page }) => {
    await page.evaluate(() => (window.__plus(true), HS.api.plus.saveDesign('stripes-1b2a4a-ffbd78-crown-ffd166-silver')));
    await page.evaluate(() => void HS.openCapeDesigner());
    await page.waitForSelector('.cdz-cape');
    await translated(page);
    assert.deepEqual(await page.locator('.cdz-layer-name span').allInnerTexts(), ['Crown']);
    for (const tab of ['shapes', 'one', 'ground', 'trim', 'ready']) {
      await page.locator(`.cdz-tab[data-tab="${tab}"]`).click();
      await translated(page);
      const seen = await page.evaluate(() => {
        const m = document.querySelector('.modal');
        const r = m.getBoundingClientRect();
        const body = m.querySelector('.modal-body');
        const texts = [m.innerText, ...[...m.querySelectorAll('[title],[aria-label]')].flatMap((e) => [e.title, e.getAttribute('aria-label') ?? ''])].join(' ');
        return { inside: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, over: [body.scrollWidth - body.clientWidth, body.scrollHeight - body.clientHeight, m.querySelector('.cdz-panel').scrollWidth - m.querySelector('.cdz-panel').clientWidth, m.querySelector('.cdz-tabs').scrollWidth - m.querySelector('.cdz-tabs').clientWidth], polish: texts.match(/[^ ]*[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ][^ ]*/g) };
      });
      assert.deepEqual([seen.inside, seen.over, seen.polish], [true, [0, 0, 0, 0], null], tab);
    }
    await page.locator('.cdz-tile[data-ready]').nth(2).click();
    assert.deepEqual(await page.locator('.cdz-layer-name span').allInnerTexts().then((l) => l.length), 3);
    // sixteen shapes and no more
    await page.locator('.cdz-layer-name').first().click();
    for (let k = 0; k < 15; k++) await page.locator('[data-do="twice"]').click();
    assert.equal(await page.locator('.cdz-layer').count(), 16);
    await page.locator('[data-do="random"]').click();
    assert.ok((await page.locator('.cdz-layer').count()) >= 1);
  });
});

/* ── Szafa ── */
ui('Szafa: the player\'s own figure wears what is put on; under the mouse a thing is tried on; „Na sobie” takes it off; Graj hears it', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears));
    assert.equal(await page.locator('.wd-name b').innerText(), 'HammerGracz');
    // eight calm tabs in one line, „Mam kod” beside the search
    assert.deepEqual(await page.locator('.wd-tabs .wd-tab').evaluateAll((b) => b.map((x) => x.dataset.tab)), ['skins', 'capes', 'clothes', 'extras', 'glow', 'items', 'styles', 'effects']);
    assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.wd-tabs .wd-tab')].map((b) => b.offsetTop)).size), 1);
    await page.locator('.wd-place[data-slot="wings"]').click();
    const wears = () => page.evaluate(() => HS.figure3d.debug().stages.flatMap((s) => s.wears ?? []));
    // tried on: on the figure, not saved
    await page.locator(thing('wings/dragon')).hover();
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('wings/dragon')));
    assert.equal(await page.evaluate(async () => (await window.hs.plus.cosmetics()).wings), '');
    await page.mouse.move(300, 300);
    await until(() => !HS.figure3d.debug().stages.some((s) => s.wears?.includes('wings/dragon')));
    // put on: gold with a tick, in the dock, on the figure
    await page.evaluate(() => { window.__looks = 0; HS.bus.on('looks', () => (window.__looks += 1)); });
    await page.locator(thing('wings/angel')).click();
    await page.locator(`${thing('wings/angel')}.on.gold .ok-dot`).waitFor();
    await page.locator('.wd-worn[data-worn="wings"]').waitFor();
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('wings/angel')));
    assert.ok(await page.evaluate(() => window.__looks > 0), 'the other pages\' figures follow');
    // a pet and a sword too: everything at once
    await page.locator('.wd-place[data-slot="pet"]').click();
    await page.locator(thing('pet/fox')).click();
    await page.locator('.wd-tab[data-tab="items"]').click();
    await page.locator(thing('sword/sword_ice')).click();
    await until(() => ['wings/angel', 'pet/fox', 'sword/sword_ice'].every((k) => HS.figure3d.debug().stages.some((s) => s.wears?.includes(k))));
    // a click on it in the dock opens its place, the cross takes it off
    await page.locator('.wd-worn[data-worn="pet"] .wd-worn-pic').click();
    await until(() => document.querySelector('.wd-place.on')?.dataset.slot === 'pet');
    await page.locator('.wd-worn[data-worn="pet"]').hover();
    await page.locator('.wd-worn[data-worn="pet"] .wd-worn-off').click();
    await until(() => !document.querySelector('.wd-worn[data-worn="pet"]') && !HS.figure3d.debug().stages.some((s) => s.wears?.includes('pet/fox')));
    assert.ok((await wears()).includes('wings/angel'));
    await fits(page, 'Szafa');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/szafa.png` });
  });
});

ui('Szafa: „W drodze” – the elytra is on the figure while its place is open, a boat and a horse stand beside it; the fishing rod lies in the hand; the Sklep shows them', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears));
    await page.locator('.wd-tab[data-tab="extras"]').click();
    assert.deepEqual(await page.locator('.wd-place').evaluateAll((b) => b.map((x) => x.dataset.slot)), ['wings', 'hat', 'face', 'neck', 'back', 'pet', 'elytra', 'boat', 'horse']);
    assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.wd-place')].map((b) => b.offsetTop)).size), 1, 'nine places in one line');
    await page.locator(thing('wings/angel')).click();
    await page.locator(`${thing('wings/angel')}.on`).waitFor();
    // the elytra lies where the wings and the cape are: they make room for it, only here
    await page.locator('.wd-place[data-slot="elytra"]').click();
    assert.equal(await page.locator('.wd-tile .ely-pic').count(), sold(COSMETICS, 'elytra').length);
    await page.locator(thing('elytra/elytra_dragon')).click();
    await page.locator(`${thing('elytra/elytra_dragon')}.on`).waitFor();
    await page.mouse.move(300, 300);
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('elytra/elytra_dragon') && !s.wears.includes('cape') && !s.wears.includes('wings/angel')));
    await page.locator('.wd-place[data-slot="hat"]').click();
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('wings/angel') && !s.wears.includes('elytra/elytra_dragon')));
    // a boat and a horse: a picture of the thing beside the figure – under the mouse, and once it is picked
    await page.locator('.wd-place[data-slot="boat"]').click();
    await page.locator(thing('boat/boat_duck')).hover();
    await until(() => document.querySelector('.wd-show:not([hidden]) .ride-pic img')?.getAttribute('src') === 'assets/rides/boat_duck.webp');
    // … whole: in front of the figure, and the big wings behind which it stood make room (the owner, 1 January: „nie widać stylu łódek … za skrzydłami”)
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears && !s.wears.includes('wings/angel')));
    assert.deepEqual(await page.evaluate(() => { const el = document.querySelector('.wd-show'); const b = el.getBoundingClientRect(); return [el === el.parentElement.lastElementChild, b.right <= document.querySelector('.wd-panel').getBoundingClientRect().left, b.width >= 200]; }), [true, true, true]);
    await page.locator(thing('boat/boat_drakkar')).click();
    await page.locator('.wd-worn[data-worn="boat"]').waitFor();
    await page.mouse.move(300, 300);
    await until(() => document.querySelector('.wd-show:not([hidden]) .ride-pic img')?.getAttribute('src') === 'assets/rides/boat_drakkar.webp');
    await page.locator('.wd-place[data-slot="horse"]').click();
    await until(() => !document.querySelector('.wd-show .ride-pic'));
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('wings/angel')), null); // (nothing to ride is looked at: the wings are back)
    await page.locator('.wd-tab[data-tab="capes"]').click();
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears && !s.wears.includes('wings/angel'))); // (and a cape is seen whole)
    assert.deepEqual(await page.evaluate(async () => { const c = await window.hs.plus.cosmetics(); return [c.elytra, c.boat, c.horse]; }), ['elytra_dragon', 'boat_drakkar', '']);
    // the rod like every other item; it can be reforged, the other three cannot
    await page.locator('.wd-tab[data-tab="items"]').click();
    await page.locator('.wd-place[data-slot="rod"]').click();
    await page.locator(thing('rod/rod_neon')).click();
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('rod/rod_neon')));
    assert.deepEqual(await page.evaluate(() => ['rod', 'elytra', 'boat', 'horse'].map((k) => window.HS_FORGE.KINDS.includes(k))), [true, false, false, false]);
    await fits(page, 'Szafa');
    // the Sklep: a shelf of their own, and the window of a boat with it from the front and from behind
    await nav('Sklep');
    await page.evaluate(() => HS.shopUi.openCatalog('travel'));
    await until((n) => document.querySelectorAll('.shop-item').length === n, ['elytra', 'boat', 'horse'].reduce((n, slot) => n + sold(COSMETICS, slot).length, 0));
    await page.evaluate(() => void HS.shopUi.itemDialog('boat/boat_shark'));
    await until(() => [...document.querySelectorAll('.modal .shop-stage.k-ride img')].map((i) => i.getAttribute('src')).join() === 'assets/rides/boat_shark.webp,assets/rides/boat_shark-back.webp');
    assert.match(await page.locator('.modal .shop-buy').innerText(), /Rekin ludojad[\s\S]*Stoi wokół każdej łódki i tratwy/);
  });
});

ui('Szafa: Hammer+ wears everything but titles – with „Kup na zawsze” under what is on; without it every thing has its price; a purchase stays', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Szafa');
    await page.locator('.wd-tab[data-tab="clothes"]').click();
    const shirts = sold(COSMETICS, 'shirt').length;
    await until((n) => document.querySelectorAll('.wd-tile.locked .hm-amt').length === n, shirts);
    assert.deepEqual(await page.locator('.wd-place').evaluateAll((b) => b.map((x) => x.dataset.slot)), ['shirt', 'pants', 'shoes', 'hands']);
    // the locked one opens the Sklep's window: the thing on the player's own figure, its price; bought it is worn without Hammer+
    await page.locator(thing('shirt/puffer')).click();
    await page.locator('.modal .shop-stage.live3d canvas.fig3').waitFor();
    assert.match(await page.locator('.modal .shop-buy').innerText(), /Puchówka[\s\S]*Leży na tułowiu i rękach Twojej skórki[\s\S]*500/);
    await page.locator('.modal .shop-buy-foot .btn.primary', { hasText: 'Kup za' }).click();
    await page.locator('.modal .shop-buy-own').waitFor();
    await page.locator('.modal .shop-buy-foot .btn.primary').click(); // „Załóż teraz”
    await until(() => !document.querySelector('.modal') && document.querySelector('.wd-tile.on[data-thing="shirt/puffer"]:not(.locked)'));
    assert.match(await page.locator('.wd-strip').innerText(), /Puchówka[\s\S]*Jest Twoje na zawsze[\s\S]*Przekuj/);
    // Hammer+ on: nothing of the clothes is locked; what is on may be kept for good, for half the price
    await page.evaluate(() => window.__plus(true));
    await nav('Graj');
    await nav('Szafa');
    await until((n) => document.querySelectorAll('.wd-tile:not(.locked)').length === n + 1, shirts);
    assert.equal(await page.locator('.wd-status.on').innerText(), 'Hammer+ aktywny – nosisz wszystko');
    await page.locator(thing('shirt/hoodie')).click();
    await until(() => document.querySelector('.wd-strip[data-strip="shirt/hoodie"]'));
    assert.match(await page.locator('.wd-strip').innerText(), /Masz to, dopóki działa Hammer\+[\s\S]*Kup na zawsze\s*250/);
    await page.locator('.wd-strip .btn', { hasText: 'Kup na zawsze' }).click();
    await page.locator('.modal .shop-buy-lent').waitFor();
    // … asked first, because one has it anyway: „Nie, wróć” leads back to the thing and nothing is taken
    const had = await page.evaluate(() => HS.shopUi.current().hammers);
    const keep = page.locator('.modal .shop-buy-foot .btn', { hasText: 'Kup na zawsze' });
    await keep.click();
    assert.match(await page.locator('.shop-sure').innerText(), /Masz ten produkt w Hammer\+[\s\S]*dopóki działa Hammer\+[\s\S]*Na pewno chcesz go kupić\?/);
    await until(() => document.activeElement?.textContent === 'Nie, wróć'); // (Enter pressed once more buys nothing)
    await page.keyboard.press('Enter');
    await until(() => !document.querySelector('.shop-sure'));
    assert.deepEqual([await keep.isEnabled(), await page.locator('.modal .shop-buy-own').count(), await page.evaluate(() => HS.shopUi.current().hammers)], [true, 0, had]);
    await keep.click();
    await page.locator('.modal .btn.primary', { hasText: /Tak, kup za\s*250/ }).click();
    await page.locator('.modal .shop-buy-own').waitFor();
    assert.equal(await page.evaluate(() => HS.shopUi.current().hammers), had - 250);
    await page.keyboard.press('Escape');
    await until(() => /Jest Twoje na zawsze/.test(document.querySelector('.wd-strip')?.textContent ?? ''));
    // titles always cost: every one is still locked
    await page.locator('.wd-tab[data-tab="effects"]').click();
    await page.locator('.wd-place[data-slot="title"]').click();
    await until((n) => document.querySelectorAll('.wd-tile.k-title.locked .hm-amt').length === n, sold(STYLES.items, 'title').length);
    // … but „Hammer+” itself: it comes with Hammer+ and is put on at once
    await page.locator('.wd-tile[data-thing="title/title_plus"]:not(.locked)', { hasText: 'Tylko z Hammer+' }).click();
    await until(() => document.querySelector('.wd-tile[data-thing="title/title_plus"].on'));
    // Hammer+ over: the one that was kept is worn on, the rest is locked again
    await page.evaluate(() => window.__plus(false));
    await nav('Graj');
    await nav('Szafa');
    await page.locator('.wd-tab[data-tab="clothes"]').click();
    await until((n) => document.querySelectorAll('.wd-tile.locked').length === n, shirts - 2);
    assert.equal(await page.locator(`${thing('shirt/hoodie')}.on`).count(), 1);
  });
});

ui('Szafa → Efekty → Tytuł: a title is bought and stands over the nickname, an earned one is worn at once, a goal shows how far one is; Styl: graffiti says where it is used; „CEO” is one player\'s', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Szafa');
    await page.locator('.wd-tab[data-tab="effects"]').click();
    // (the owner, 29 December: „tytuł i wejście dodaj do zakładki efekty, a graffiti i emotki zostaw w styl”)
    assert.deepEqual(await page.locator('.wd-place').evaluateAll((b) => b.map((x) => x.dataset.slot)), ['killfx', 'hitfx', 'swordtrail', 'aura', 'jumpring', 'dissolve', 'glintcolor', 'title', 'entrance']);
    assert.equal(await page.locator('.wd-bar .chip').innerText(), 'Za darmo');
    assert.equal(await page.locator('.wd-mine').count(), 0);
    await page.locator('.wd-place[data-slot="title"]').click();
    // (they have a price on the tile: „Tylko moje” stands where „Za darmo” was)
    assert.deepEqual([await page.locator('.wd-bar .chip').count(), await page.locator('.wd-mine').count()], [0, 1]);
    await until((n) => document.querySelectorAll('.wd-tile.k-title.locked').length === n, sold(STYLES.items, 'title').length + 1); // (and „Hammer+”, for who has it)
    assert.equal(await page.locator('.ttl-goal').count(), 8);
    assert.equal(await page.locator('.ttl-goal.done:not([disabled])').count(), 2);
    assert.equal(await page.locator('.ttl-goal[data-thing="title/title_veteran"] small').innerText(), '41 / 100');
    assert.ok(await page.locator('.ttl-goal[data-thing="title/title_creator"]').isDisabled());
    await page.locator('.ttl-goal[data-thing="title/title_og"]').click();
    await until(() => document.querySelector('.ttl-goal.on[data-thing="title/title_og"]') && document.querySelector('.wd-name .wd-title') && document.querySelector('.wd-worn[data-worn="title"]'));
    await page.locator(thing('title/title_ninja')).click();
    await page.locator('.modal .shop-stage-tag .ttl-nick').waitFor();
    // (over the head: in the upper half of the stage, in the middle – not under the figure's feet)
    await until(() => {
      const [stage, tag] = ['.modal .shop-stage', '.modal .shop-stage-tag'].map((q) => document.querySelector(q)?.getBoundingClientRect());
      return stage && tag && tag.bottom < stage.top + stage.height / 2 && Math.abs(tag.left + tag.width / 2 - stage.left - stage.width / 2) < 12;
    });
    await page.locator('.shop-buy-foot .btn.primary').click();
    await page.locator('.modal .shop-buy-own').waitFor();
    await page.locator('.shop-buy-foot .btn.primary').click();
    await until(() => !document.querySelector('.modal') && document.querySelector('.wd-tile.on[data-thing="title/title_ninja"]') && !document.querySelector('.ttl-goal.on'));
    // graffiti: four free ones, used in the game
    await page.locator('.wd-tab[data-tab="styles"]').click();
    assert.deepEqual(await page.locator('.wd-place').evaluateAll((b) => b.map((x) => [x.dataset.slot, x.innerText])), [['walk', 'Chód'], ['pose', 'Poza'], ['spray', 'Graffiti'], ['emote', 'Emotki']]);
    await page.locator('.wd-place[data-slot="spray"]').click();
    await until(() => document.querySelectorAll('.wd-tile.k-spray:not(.locked)').length === 4);
    await page.locator(thing('spray/spray_gg')).click();
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('wciśnij V')));
    // the title over the nickname leads to its place, wherever one is
    await page.locator('.wd-name .wd-title').click();
    await until(() => document.querySelector('.wd-tab.on')?.dataset.tab === 'effects' && document.querySelector('.wd-place.on')?.dataset.slot === 'title');
    assert.equal(await page.locator('[data-thing="title/title_ceo"]').count(), 0);
    await page.evaluate(() => (window.__ceo = true));
    await nav('Graj');
    await nav('Szafa');
    await until(() => document.querySelector('.wd-tile[data-thing="title/title_ceo"]:not(.locked)')?.textContent.includes('Tylko Twój'));
    assert.equal(await page.locator('.ttl-goal').count(), 8);
    // what was earned or bought is no thing „from a code”
    await page.locator('.wd-code').click();
    await page.locator('.codes-card').waitFor();
    assert.equal(await page.locator('.code-item').count(), 0);
  });
});

ui('Szafa → Styl: a walk and a pose are seen on the own figure – under the mouse at once, worn from then on; an outfit keeps them; the Sklep shows them moving', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    const moves = () => page.evaluate(() => HS.figure3d.debug().stages.map((s) => s.moves));
    await nav('Szafa');
    await page.locator('.wd-tab[data-tab="styles"]').click();
    await page.locator('.wd-place[data-slot="walk"]').click();
    const n = (slot) => sold(STYLES.items, slot).length;
    assert.deepEqual([n('walk'), n('pose')], [10, 8]);
    await until((k) => document.querySelectorAll('.wd-tile.k-emote.locked').length === k && document.querySelectorAll('.wd-tile .hemote-ico.has-fig canvas').length === k, n('walk'));
    await until(() => HS.figure3d.debug().stages[0]?.moves === 'show');
    // under the mouse: the figure walks like that; away again: it stands
    await page.locator(thing('walk/walk_zombie')).hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'walk_zombie');
    await page.locator('.wd-tabs').hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'show');
    // with Hammer+ it is put on with a click: a few steps, and then it stands as before
    await page.evaluate(() => window.__plus(true));
    await nav('Graj');
    await nav('Szafa');
    await until(() => document.querySelectorAll('.wd-tile.k-emote:not(.locked)').length >= 10);
    await page.locator(thing('walk/walk_king')).click();
    await until(() => document.querySelector('.wd-tile.on[data-thing="walk/walk_king"]') && document.querySelector('.wd-worn[data-worn="walk"]'));
    assert.equal(await page.evaluate(async () => (await hs.plus.cosmetics()).walk), 'walk_king');
    await page.locator('.wd-place[data-slot="pose"]').click();
    await page.locator(thing('pose/pose_think')).click();
    await until(() => document.querySelector('.wd-tile.on[data-thing="pose/pose_think"]') && document.querySelector('.wd-worn[data-worn="pose"]'));
    await page.locator('.wd-tabs').hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'pose_think'); // (the steps of the king are over)
    // a hat under the mouse is looked at on a plain figure, and the pose comes back
    await page.locator('.wd-tab[data-tab="extras"]').click();
    await page.locator('.wd-place[data-slot="hat"]').click();
    await page.locator(thing('hat/crown')).hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'show' && HS.figure3d.debug().stages[0].wears.includes('hat/crown'));
    await page.locator('.wd-tabs').hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'pose_think');
    // an outfit holds both
    await page.locator('.wd-save-btn').click();
    await page.locator('.modal .input').fill('Król');
    await page.locator('.modal .btn.primary').click();
    await until(() => [...document.querySelectorAll('.k-outfit b')].some((b) => b.textContent === 'Król'));
    for (const slot of ['walk', 'pose']) {
      await page.locator(`.wd-worn[data-worn="${slot}"]`).hover();
      await page.locator(`.wd-worn[data-worn="${slot}"] .wd-worn-off`).click();
      await until((s) => !document.querySelector(`.wd-worn[data-worn="${s}"]`), slot);
    }
    await until(() => HS.figure3d.debug().stages[0].moves === 'show');
    await page.locator('.k-outfit[data-outfit]', { hasText: 'Król' }).locator('.btn.primary').click();
    await until(() => document.querySelector('.wd-worn[data-worn="walk"]') && document.querySelector('.wd-worn[data-worn="pose"]'));
    // the own figure on Graj stands like that too
    await nav('Graj');
    await until(() => HS.figure3d.debug().stages.some((s) => s.moves === 'pose_think'));
    // the Sklep: a shelf of their own, and the window plays the walk all the time
    await page.evaluate(() => HS.shopUi.openCatalog('moves'));
    await until((k) => document.querySelectorAll('.shop-item').length === k, n('walk') + n('pose'));
    await page.locator('.shop-item[data-key="walk/walk_robot"]').click();
    await page.locator('.modal .shop-stage.live3d').waitFor();
    await until(() => HS.figure3d.debug().stages.some((s) => s.moves === 'walk_robot'));
    assert.ok(!(await moves()).includes('pose_think'), 'the thing alone, not the pose one wears');
    await page.keyboard.press('Escape');
  });
});

ui('less motion asked for: a pose stands still at its telling moment, a picked walk is not played', async () => {
  await withLauncher({ reducedMotion: 'reduce' }, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await page.evaluate(() => hs.plus.setCosmetic('pose', 'pose_crossed'));
    await nav('Szafa');
    await page.locator('.wd-tab[data-tab="styles"]').click();
    await page.locator('.wd-place[data-slot="walk"]').click();
    await until(() => HS.figure3d.debug().stages[0]?.moves === 'pose_crossed');
    await page.locator(thing('walk/walk_ninja')).click();
    await until(() => document.querySelector('.wd-tile.on[data-thing="walk/walk_ninja"]'));
    await page.locator('.wd-tabs').hover();
    await until(() => HS.figure3d.debug().stages[0].moves === 'pose_crossed');
    assert.equal(await page.evaluate(() => HS.figure3d.debug().looping), false);
  });
});

ui('Szafa: the search goes over every kind, „Tylko moje” leaves what can be put on; „Zapisz zestaw” keeps everything worn and puts it all back on', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await page.locator('.wd-place[data-slot="hat"]').click();
    await page.locator(thing('hat/crown')).click();
    await until(() => document.querySelector('.wd-worn[data-worn="hat"]'));
    await page.locator('.wd-panel .wd-search-input').fill('ognist');
    await until(() => document.querySelectorAll('.wd-tile').length >= 8 && [...document.querySelectorAll('.wd-tile')].every((t) => /ognist/i.test(t.querySelector('b').title)));
    assert.ok(await page.locator(`${thing('sword/sword_fire')} .wd-kind`).innerText() === 'Skórka miecza', 'each says its kind');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('wd-search-input')), true, 'typing goes on');
    await page.locator('.wd-panel .wd-search-input').press('Escape');
    await until(() => document.querySelector('.wd-place.on')?.dataset.slot === 'hat');
    // titles: with Hammer+ still locked – „Tylko moje” hides them all but the earned ones, which have a place of their own
    await page.locator('.wd-tab[data-tab="effects"]').click();
    await page.locator('.wd-place[data-slot="title"]').click();
    await page.locator('.wd-mine .switch').click();
    await until(() => document.querySelectorAll('.wd-tile.locked').length === 0);
    await page.locator('.wd-mine .switch').click();
    // an outfit: the skin with everything worn
    await page.locator('.wd-save-btn').click();
    await page.locator('.modal .input').fill('Na PvP 2');
    await page.locator('.modal .btn.primary').click();
    await until(() => [...document.querySelectorAll('.k-outfit b')].some((b) => b.textContent === 'Na PvP 2'));
    const mine = page.locator('.k-outfit', { hasText: 'Na PvP 2' });
    assert.match(await mine.innerText(), /3 rzeczy/); // the skin, the cape, the crown
    await page.locator('.wd-worn[data-worn="hat"]').hover();
    await page.locator('.wd-worn[data-worn="hat"] .wd-worn-off').click();
    await until(() => !document.querySelector('.wd-worn[data-worn="hat"]'));
    await mine.locator('.btn.primary').click();
    await until(() => document.querySelector('.wd-worn[data-worn="hat"]'));
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('hat/crown')));
  });
});

ui('Szafa → Efekty: every effect with its tiles and options, picked, set, switched off – and changed in the game while the page is open', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(() => HS.skinUi.open('effects', 'killfx'));
    await page.locator('.effects-card').waitFor();
    const tiles = () => page.locator('.wd-tile.fxt').count();
    const picked = (id) => page.evaluate((i) => window.__effectsPicked?.[i] ?? null, id);
    assert.equal(await tiles(), 10, '„Bez efektu” and nine kill effects');
    assert.equal(await page.locator('.wd-tile.fxt.on[data-effect="killfx:none"]').count(), 1);
    assert.equal(await page.locator('.fxo').count(), 0, 'nothing to set while it is off');
    // every picture is there and moves (a transform by whole frames)
    // (what the page says of them is read at one go: it may draw itself anew while the pictures still load)
    const strips = await page.evaluate(() => {
      const said = [...document.querySelectorAll('.fxp>i')].map((e) => [getComputedStyle(e).backgroundImage.slice(5, -2), Number(e.parentElement.style.getPropertyValue('--frames')), getComputedStyle(e).animationName]);
      const measured = ([src, frames, moves]) =>
        new Promise((done) => {
          const i = new Image();
          i.onload = () => done(i.naturalWidth === i.naturalHeight * frames && moves === 'fxp-play' ? 'ok' : `${src}: ${i.naturalWidth}×${i.naturalHeight}, ${frames} frames, ${moves}`);
          i.onerror = () => done(`${src}: no picture`);
          i.src = src;
        });
      return Promise.all(said.map(measured));
    });
    assert.ok(strips.length >= 9, `${strips.length} moving pictures`);
    assert.deepEqual(strips.filter((s) => s !== 'ok'), []);
    await page.locator('[data-effect="kill_cards"]').click();
    await page.locator('.wd-tile.fxt.on[data-effect="kill_cards"]').waitFor();
    assert.deepEqual((({ on, set }) => ({ on, set }))(await picked('killfx')), { on: true, set: { kill_style: 'kill_cards' } });
    await until(() => document.querySelector('.wd-worn[data-worn="effects"]')?.title.includes('Zabójstwo'));
    // its options: the colour comes with „Własny kolor”, the slider is saved when it is let go
    assert.equal(await page.locator('[data-option="kill_color"]').count(), 0);
    await page.locator('[data-option="kill_own_color"] input').evaluate((e) => e.click());
    await page.locator('[data-option="kill_color"] .swatch[title="Błękitny"]').click();
    await until(() => window.__effectsPicked.killfx.set.kill_color === 0xff38d8ff);
    await page.locator('[data-option="kill_color"] .swatch.rainbow').click();
    await until(() => window.__effectsPicked.killfx.set['kill_color.chroma'] === true);
    await page.locator('[data-option="kill_amount"] input').evaluate((e) => ((e.value = '2'), e.dispatchEvent(new Event('input')), e.dispatchEvent(new Event('change'))));
    await until(() => window.__effectsPicked.killfx.set.kill_amount === 2);
    await page.locator('.fxo-head .btn').click();
    await until(() => window.__effectsPicked.killfx.set.kill_amount === 1 && window.__effectsPicked.killfx.set['kill_color.chroma'] === false);
    assert.equal((await picked('killfx')).set.kill_style, 'kill_cards', '„Przywróć domyślne” keeps the picked effect');
    // a tile pressed while the answer to the last pick is still on its way: the page waits for the release, the click counts
    await page.locator('.wd-tile.fxt[data-effect="kill_hearts"]').hover();
    const hearts = await page.locator('.wd-tile.fxt[data-effect="kill_hearts"]').boundingBox();
    await page.mouse.move(hearts.x + hearts.width / 2, hearts.y + hearts.height / 2);
    await page.evaluate(() => document.querySelector('.wd-tile.fxt[data-effect="killfx:none"]').click());
    await page.mouse.down();
    await until(() => window.__effectsPicked.killfx.on === false);
    await page.waitForTimeout(200);
    await page.mouse.up();
    await until(() => window.__effectsPicked.killfx.on && window.__effectsPicked.killfx.set.kill_style === 'kill_hearts');
    for (const [id, n] of [['hitfx', 9], ['swordtrail', 7], ['aura', 5], ['jumpring', 5], ['dissolve', 3], ['glintcolor', 10]]) {
      await page.locator(`.wd-places .wd-place[data-slot="${id}"]`).click();
      await until((i) => document.querySelector('.effects-card')?.dataset.effectCard === i, id);
      assert.equal(await tiles(), n, id);
    }
    assert.equal(await page.locator('.wd-tile.fxt.locked').count(), 9, 'the glint is Hammer+');
    // changed in the game's panel meanwhile: the open page shows it by itself
    await page.locator('.wd-places .wd-place[data-slot="hitfx"]').click();
    await page.evaluate(async () => {
      window.__effectsPicked.hitfx = { at: 9, on: true, set: { hit_style: 'hit_notes', hit_sound: 'snd_ding' } };
      window.__emit('effects:changed', await window.hs.effects.state());
    });
    await page.locator('.wd-tile.fxt.on[data-effect="hit_notes"]').waitFor();
    assert.equal(await page.locator('[data-option="hit_volume"]').count(), 1, 'a sound has its volume');
    await page.locator('[data-effect="hitfx:none"]').click();
    await until(() => window.__effectsPicked.hitfx.on === false && !document.querySelector('.fxo'));
  });
});

ui('Szafa: every old way to a title, an entrance, a graffiti and the emotes still leads there – and „Aura” is not „Energia”', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Szafa');
    await page.locator('.wd-panel .wd-place').first().waitFor();
    for (const [ask, tab, slot] of [[['styles', 'title'], 'effects', 'title'], [['styles', 'entrance'], 'effects', 'entrance'], [['effects', 'entrance'], 'effects', 'entrance'], [['emotes'], 'styles', 'emote'], [['styles', 'spray'], 'styles', 'spray'], [['effects', 'aura'], 'effects', 'aura'], [['extras', 'aura'], 'glow', 'aura'], [['glow', 'aura'], 'glow', 'aura'], [['extras', 'title'], 'effects', 'title']]) {
      await page.evaluate((a) => HS.skinUi.open(...a), ask);
      await until(([t, s]) => document.querySelector('.wd-tab.on')?.dataset.tab === t && document.querySelector('.wd-place.on')?.dataset.slot === s, [tab, slot]);
    }
    assert.deepEqual(await page.evaluate(() => ['title', 'entrance', 'spray', 'emote', 'aura', 'cape', 'wings', 'bow'].map((k) => HS.skinUi.whereOf(k)[0])), ['effects', 'effects', 'styles', 'styles', 'glow', 'capes', 'extras', 'items']);
    // Ctrl+K knows them by their names
    for (const [words, slot] of [['wejscia', 'entrance'], ['tytuly', 'title'], ['emotki', 'emote']]) {
      await page.keyboard.press('Control+k');
      await page.locator('.palette input, .pal-input').first().fill(words);
      await page.keyboard.press('Enter');
      await until((s) => document.querySelector('.wd-place.on')?.dataset.slot === s, slot);
    }
  });
});

ui('Szafa → Efekty: in the entrances and in „Energia” stands the player\'s own skin; another skin or no WebGL is seen at once', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await page.evaluate(() => HS.skinUi.open('effects', 'entrance'));
    const n = sold(STYLES.items, 'entrance').length;
    await until((all) => document.querySelectorAll('.wd-tile.k-entrance .own-fig.there canvas').length === all, n);
    // two layers and the player between them, each picture a file that is there
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.wd-tile.k-entrance .ent-art')].every((a) => [...a.children].map((c) => c.tagName).join() === 'IMG,SPAN,IMG' && [...a.querySelectorAll('img')].every((i) => i.naturalWidth === 288))));
    assert.equal(await page.locator('.wd-panel img[src$=".png"][src*="entrances"]').count(), 0, 'no robot');
    // (what is drawn: the colours of the player's own skin – the orange cap and the blue shirt of the fake one)
    const seen = () => page.evaluate(() => {
      const c = document.querySelector('.wd-tile[data-thing="entrance/entrance_meteor"] .own-fig canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      return sum.map((v) => Math.round((v / (sum[0] + sum[1] + sum[2])) * 100));
    });
    const mine = await seen();
    // another skin is put on: every picture follows
    await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#10e020';
      g.fillRect(0, 0, 64, 64);
      HS.figureFx.skin({ src: c.toDataURL(), slim: false });
    });
    await until(() => {
      const c = document.querySelector('.wd-tile[data-thing="entrance/entrance_meteor"] .own-fig canvas');
      const d = c.getContext('2d').getImageData(Math.floor(c.width / 2), Math.floor(c.height * 0.45), 1, 1).data;
      return d[3] > 200 && d[1] > d[0] * 2 && d[1] > d[2] * 2;
    });
    assert.notDeepEqual(await seen(), mine);
    // „Energia” and the jump ring: the same, moving; the dummy of the others stays
    await page.evaluate(() => HS.skinUi.open('effects', 'aura'));
    await until(() => document.querySelectorAll('.wd-tile.fxt .fxp>.own-fig.there').length === 4 && document.querySelectorAll('.wd-tile.fxt .fxp>i').length === 8);
    await page.evaluate(() => HS.skinUi.open('effects', 'jumpring'));
    await until(() => document.querySelectorAll('.wd-tile.fxt .fxp>.own-fig.hop.there').length === 4);
    await until(() => [...document.querySelectorAll('.fxp>.own-fig.hop')].map((e) => getComputedStyle(e).animationName).join() === 'fxp-hop,fxp-hop,fxp-hop,fxp-hop');
    await page.evaluate(() => HS.skinUi.open('effects', 'hitfx'));
    await until(() => document.querySelectorAll('.wd-tile.fxt .fxp').length === 8);
    assert.equal(await page.locator('.wd-panel .own-fig').count(), 0);
  });
  await withLauncher({ webgl: false }, async ({ page, nav, until }) => {
    await nav('Szafa');
    await page.evaluate(() => HS.skinUi.open('effects', 'entrance'));
    await until((n) => document.querySelectorAll('.wd-tile.k-entrance .own-fig.flat canvas.skin-view').length === n, sold(STYLES.items, 'entrance').length);
  });
});

ui('Szafa → Efekty: what is picked is seen on the big figure – „Energia” on every tab, the ring under a jump, a kill beside it, an entrance round it', async () => {
  await withLauncher({ width: 1506, height: 809 }, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    const layer = () => page.evaluate(() => HS.figure3d.debug().stages.find((s) => s.wears)?.layer ?? null);
    await nav('Szafa');
    await until(() => HS.figure3d.debug().stages.some((s) => s.wears));
    assert.equal(await layer(), null, 'nothing is picked: nothing runs');
    await page.evaluate(() => HS.skinUi.open('effects', 'aura'));
    // under the mouse: tried on, not saved
    await page.locator('[data-effect="aura_flame"]').hover();
    await until(() => HS.figure3d.debug().stages.some((s) => s.layer?.energy?.style === 'aura_flame' && s.layer.specks > 10));
    assert.equal(await page.evaluate(() => window.__effectsPicked?.aura?.on ?? false), false);
    await page.locator('[data-effect="aura_circle"]').click();
    await page.mouse.move(300, 400);
    await until(() => HS.figure3d.debug().stages.some((s) => s.layer?.energy?.style === 'aura_circle' && s.layer.rings > 0));
    // a colour and the amount show at once
    await page.locator('[data-option="aura_color"] .swatch[title="Zielony"]').click();
    await until(() => HS.figure3d.debug().stages.some((s) => s.layer?.energy?.color === 0x3ae07a));
    await page.locator('[data-option="aura_amount"] input').evaluate((e) => ((e.value = '2'), e.dispatchEvent(new Event('change'))));
    await until(() => HS.figure3d.debug().stages.some((s) => s.layer?.energy?.amount === 2));
    // … and it stays on every tab
    await page.locator('.wd-tab[data-tab="clothes"]').click();
    assert.equal((await layer()).energy.style, 'aura_circle');
    // the jump ring: only while its place is open
    assert.equal((await layer()).ring, null);
    await page.evaluate(() => HS.skinUi.open('effects', 'jumpring'));
    await page.locator('[data-effect="ring_shock"]').click();
    await until(() => HS.figure3d.debug().stages.some((s) => s.layer?.ring?.style === 'ring_shock' && s.layer.airborne));
    assert.equal(await page.locator('.wd-show:not([hidden])').count(), 0);
    // a kill: its moving picture on the ledge, between the figure and the panel
    await page.evaluate(() => HS.skinUi.open('effects', 'killfx'));
    await page.locator('[data-effect="kill_bolt"]').click();
    await page.locator('.wd-show[data-what="kill_bolt"] .fxp.big').waitFor();
    assert.equal((await layer()).ring, null);
    const [show, panel, x] = await page.evaluate(() => [document.querySelector('.wd-show').getBoundingClientRect().toJSON(), document.querySelector('.wd-panel').getBoundingClientRect().toJSON(), parseFloat(document.querySelector('.wd-figure').style.getPropertyValue('--fig-x'))]);
    assert.ok(show.left > x + 60 && show.right < panel.left + 2 && show.width >= 180, JSON.stringify([show, panel, x]));
    assert.ok(await page.evaluate(() => Boolean(document.querySelector('.wd-show').compareDocumentPosition(document.querySelector('.wd-figure canvas.fig3')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'behind the figure and its pet');
    await page.locator('[data-effect="killfx:none"]').click();
    await until(() => document.querySelector('.wd-show').hidden);
    // an entrance: under the mouse, then for good, in front of the figure and behind it
    await page.evaluate(() => HS.skinUi.open('effects', 'entrance'));
    await page.locator(thing('entrance/entrance_portal')).hover();
    await until(() => document.querySelectorAll('.wd-figure>.ent-stage[data-entrance="entrance_portal"]').length === 2);
    await page.locator(thing('entrance/entrance_beam')).click();
    await page.mouse.move(300, 400);
    await until(() => [...document.querySelector('.wd-figure').children].map((c) => c.className.split(' ').slice(0, 2).join(' ')).join('|') === 'wd-show|ent-stage back|fig3 drag|ent-stage front');
    await until(() => [...document.querySelectorAll('.ent-stage img')].every((i) => i.naturalWidth === 640 && i.src.includes('entrance_beam'))); // (the pictures take a moment to load)
    // another place: it goes
    await page.locator('.wd-tab[data-tab="extras"]').click();
    await until(() => !document.querySelector('.ent-stage'));
    await fits(page, 'Szafa → Efekty');
    // switched off in the game's panel while the page is open: the figure is calm again
    await page.evaluate(async () => {
      window.__effectsPicked.aura = { ...window.__effectsPicked.aura, at: Date.now() + 1, on: false };
      window.__emit('effects:changed', await window.hs.effects.state());
    });
    await until(() => HS.figure3d.debug().stages.every((s) => !s.layer));
  });
});

/* ── Sklep ── */
ui('Sklep: four tabs; Witryna with the day\'s deal on the player\'s own figure, offers and a few things of the day; „Cały katalog” with every shelf, the search and the prices', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    assert.deepEqual(await page.locator('#subtabs .subtab').evaluateAll((b) => b.map((x) => x.dataset.page)), ['season', 'shop', 'money', 'reforge']);
    await until(() => document.querySelectorAll('.shop-podium.figured').length === 3 && document.querySelectorAll('.shop-mini').length === 5);
    assert.match(await page.locator('.shop-podium.main .shop-plate').innerText(), /OKAZJA DNIA\s*−30%[\s\S]*Lisek[\s\S]*800[\s\S]*560/i);
    assert.ok(await page.evaluate(() => HS.figure3d.debug().stages.some((s) => s.wears?.includes('pet/fox'))));
    // the same few things all day: opened again they are the same, no two alike
    const today = () => page.locator('.shop-mini, .shop-podium .shop-plate').evaluateAll((x) => x.map((e) => e.dataset.key));
    const first = await today();
    assert.equal(new Set(first).size, 8);
    await fits(page, 'Witryna');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/witryna.png` });
    await nav('Graj');
    await nav('Sklep');
    await until(() => document.querySelectorAll('.shop-mini').length === 5);
    assert.deepEqual((await today()).sort(), first.sort());
    // the whole catalogue behind one button
    await page.locator('.shop-all').click();
    await until(() => document.querySelectorAll('.shop-item').length === 60);
    const sold = (slot) => COSMETICS.filter((c) => c.slot === slot && !c.season).length;
    const counts = await page.locator('.shop-tab').evaluateAll((els) => Object.fromEntries(els.map((el) => [el.dataset.tab, el.querySelector('i')?.textContent ?? ''])));
    assert.deepEqual([counts.clothes, counts.gear, counts.aura, counts.hat, counts.pet, counts.wings, counts.halo, counts.trail], [...[['shirt', 'pants', 'shoes', 'hands'], ['face', 'neck', 'back']].map((slots) => slots.reduce((n, slot) => n + sold(slot), 0)), ...['aura', 'hat', 'pet', 'wings', 'halo', 'trail'].map(sold)].map(String));
    assert.equal(counts.limited ?? counts.og ?? null, null, 'nothing limited, nothing from a past season: no such tabs');
    // scrolled to the end every thing is there
    await page.locator('.shop-scroll').evaluate(async (el, all) => {
      for (let i = 0; i < 400 && el.querySelectorAll('.shop-item').length < all; i += 1) { el.scrollTop = el.scrollHeight; await new Promise((r) => setTimeout(r, 60)); }
    }, Number(counts.all));
    assert.equal(await page.locator('.shop-item').count(), Number(counts.all));
    await page.locator('.shop-tab[data-tab="cape"]').click();
    await until((n) => document.querySelectorAll('.shop-item').length === n, CAPES.filter((c) => !c.free && !c.season).length + 2);
    assert.deepEqual(await page.locator('.shop-item').evaluateAll((els) => els.slice(0, 2).map((el) => el.dataset.key)), ['cape/design', 'cape/custom'], 'one\'s own cape stands first');
    assert.equal(await page.locator('.shop-item[data-key="cape/flame"] .shop-price b').textContent(), '600');
    assert.equal(await page.locator('.shop-item .shop-plusprice').count(), 0, 'Hammer+ wears them all');
    // a title is no part of Hammer+: what it costs with it stands beside the price
    await page.locator('.shop-tab[data-tab="title"]').click();
    await until(() => document.querySelector('.shop-item[data-key="title/title_ninja"] .shop-plusprice b')?.textContent === '100');
    // the search goes over every shelf
    await page.locator('.shop-panel .wd-search-input').fill('smocz');
    await until(() => document.querySelector('.shop-item[data-key="wings/dragon"]') && document.querySelectorAll('.shop-item').length < 40);
    assert.equal(await page.locator('.shop-tab.on').count(), 0);
    // bought: „Twoje”, hidden by „Ukryj kupione”
    await page.locator('.shop-item[data-key="wings/dragon"]').click();
    await page.locator('.modal .btn.primary', { hasText: 'Kup za' }).click();
    await page.locator('.modal .shop-buy-own').waitFor();
    await page.keyboard.press('Escape');
    await until(() => document.querySelector('.shop-item.owned[data-key="wings/dragon"] .chip.ok')?.textContent === 'Twoje');
    await page.locator('.shop-filter .switch').click();
    await until(() => !document.querySelector('.shop-item[data-key="wings/dragon"]'));
    await fits(page, 'Katalog');
  });
});

ui('Sklep with Hammer+: a thing it lends keeps its price – „Kup na zawsze” – and can be put on at once; the day\'s deal and Hammer+ add up; the daily młotki', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    // without it: only the deal, and the price with Hammer+ named
    await nav('Sklep');
    await page.locator('.shop-podium.main .shop-plate').click();
    await page.locator('.modal .shop-buy').waitFor();
    assert.equal(await page.locator('.modal .shop-buy-line.off').count(), 1, 'only the deal');
    assert.equal(await page.locator('.modal .shop-buy-line.plus .hm-amt b').textContent(), '280');
    assert.match(await page.locator('.modal .shop-buy-plus').innerText(), /Albo Hammer\+ – z nim nosisz to od razu/);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    assert.match(await page.locator('.shop-plus-card').innerText(), /Cała szafa od razu[\s\S]*Złota ścieżka sezonu[\s\S]*Od 8 zł/);
    await page.evaluate(() => window.__plus(true));
    await until(() => document.querySelector('.shop-podium.main .shop-price b')?.textContent === '280' && document.querySelector('.shop-daily.ready'));
    await page.locator('.shop-daily .btn').click();
    await until(() => document.querySelector('.shop-daily.done'));
    await page.locator('.shop-podium.main .shop-plate').click();
    await page.locator('.modal .shop-buy-lent').waitFor();
    assert.equal(await page.locator('.modal .shop-buy-line.off').count(), 2, 'the deal and Hammer+');
    assert.deepEqual((await page.locator('.modal .shop-buy-foot .btn').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()), ['Zamknij', 'Na listę życzeń', 'Podaruj', 'Przywołaj', 'Kup na zawsze 280']);
    await page.locator('.modal .shop-buy-foot .btn', { hasText: 'Przywołaj' }).click();
    await until(() => !document.querySelector('.modal'));
    assert.equal(await page.evaluate(async () => (await window.hs.plus.cosmetics()).pet), 'fox');
    // the catalogue marks what is lent with a crown; a title is not
    await page.evaluate(() => HS.shopUi.openCatalog('title'));
    await until(() => document.querySelectorAll('.shop-item').length > 5);
    assert.equal(await page.locator('.shop-item.inplus').count(), 0);
    await page.locator('.shop-tab[data-tab="aura"]').click();
    await until((n) => document.querySelectorAll('.shop-item.inplus .shop-lent').length === n, sold(COSMETICS, 'aura').length);
  });
});

ui('„Podaruj”: a thing for a friend – who has it is said, the full price also with Hammer+, a refused word keeps the window, one click gives; „Podaruj coś” beside a friend; what the friend sees', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => (window.__plus(true), await HS.shopUi.load({ force: true }), await HS.shopUi.loadLists(), HS.shopUi.itemDialog('wings/angel')));
    assert.match(await page.locator('.shop-buy-foot .btn.primary').last().innerText(), /350/, 'one\'s own: cheaper with Hammer+');
    await page.locator('.gf-open').click();
    await page.locator('.gf-friend').first().waitFor();
    const rows = await page.$$eval('.gf-friend', (list) => list.map((b) => [b.querySelector('b').textContent, b.querySelector('small').textContent, b.disabled]));
    assert.deepEqual(rows, [['Ala_Buduje', 'W grze', false], ['Kuba_Gra', 'W grze', false], ['CelinaPL', 'W launcherze', false], ['Dawid_Kopie', 'Offline', false], ['Bartek2010', 'Ma to już na zawsze', true]]);
    assert.equal(await page.locator('.gf-send').isDisabled(), true, 'nobody picked yet');
    await page.locator('.gf-friend', { hasText: 'CelinaPL' }).click();
    assert.match(await page.locator('.gf-send').innerText(), /Podaruj za\s*700/, 'a friend\'s: the full price');
    await page.locator('.gf-note input').fill('www.zla-strona.pl');
    await page.locator('.gf-send').click();
    await page.locator('.toast.err', { hasText: 'linków' }).waitFor();
    assert.equal(await page.evaluate(() => (window.__given ?? []).length), 0);
    await page.locator('.gf-note input').fill('Sto lat!');
    await page.locator('.gf-send').click();
    await page.locator('.gf-sent').waitFor();
    assert.match(await page.locator('.gf-sent h3').innerText(), /Prezent wysłany do CelinaPL!/);
    assert.deepEqual(await page.evaluate(() => window.__given.map(({ key, text, price, requestId }) => [key, text, price, requestId.length])), [['wings/angel', 'Sto lat!', 700, 36]]);
    assert.equal(await page.evaluate(() => HS.shopUi.entryOf('wings/angel').owned), false);
    await page.locator('.modal .btn.primary').click();
    // the wallet's history says for whom
    await page.evaluate(() => HS.shopUi.openPacks());
    await page.locator('.shop-hist-row').first().waitFor();
    assert.match(await page.locator('.shop-hist-row').first().innerText(), /Prezent dla CelinaPL: Anielskie skrzydła/);
    // from the friends' list: the shelves, a search, then the same window with the friend picked already
    await page.evaluate(() => HS.go('friends'));
    await page.locator('.friend', { hasText: 'Dawid_Kopie' }).locator('.friend-gift').click();
    await page.locator('.gf-item').first().waitFor();
    await page.locator('.gf-for input').fill('korona');
    await until(() => document.querySelectorAll('.gf-item').length < 12 && document.querySelector('.gf-item[data-key="hat/crown"]') !== null);
    assert.match(await page.locator('.gf-item[data-key="hat/crown"]').innerText(), /350/);
    await page.locator('.gf-item[data-key="hat/crown"]').click();
    await page.locator('.gf-friend.on').waitFor();
    assert.equal(await page.locator('.gf-friend.on b').textContent(), 'Dawid_Kopie');
    await page.keyboard.press('Escape');
    // „Prezent od…”: the friend's own launcher
    await page.evaluate(() => HS.codeGift.presents([{ id: 'aabbccddee', code: '', name: 'Prezent od Steve', text: 'Sto lat!', from: { mc: 'a'.repeat(32), name: 'Steve' }, hammers: null, plus: null, failed: [], things: [{ key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Skrzydła: Anielskie', had: false }] }]));
    await page.locator('.cg.present').waitFor();
    assert.match(await page.locator('.cg-title').innerText(), /Prezent od Steve\s+Sto lat!/);
    assert.equal(await page.locator('.cg-friend').count(), 1);
  });
  // nobody to give anything to yet
  await withLauncher({ patch: () => (window.__noFriends = true), lang: 'en' }, async ({ page }) => {
    await page.evaluate(async () => (await HS.shopUi.load(), HS.giftUi.open('hat/crown')));
    await page.locator('.gf-side .empty').waitFor();
    await translated(page);
    assert.match(await page.locator('.gf-side').innerText(), /Add a friend/);
    await page.locator('.gf-side .btn.primary').click();
    await page.locator('.friend-add').waitFor();
  });
});

ui('Edycje limitowane: they come on the podiums, have a shelf of their own, the window says until when, bought it is „Twoja od…”; over or still to come in the Szafa', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await until(() => document.querySelectorAll('.shop-podium.figured').length === 3);
    await page.evaluate((H) => window.__limited({ 'wings/galaxy': { until: Date.now() + 53 * H + 30_000 }, 'hat/pirate': { from: Date.now() + H, until: Date.now() + 80 * H }, 'pet/unicorn': { until: Date.now() - H } }), 3_600_000);
    await until(() => document.querySelector('.shop-podium.left .shop-plate')?.dataset.key === 'wings/galaxy');
    assert.match(await page.locator('.shop-podium.left .shop-plate').innerText(), /LIMITOWANA[\s\S]*Galaktyczne skrzydła[\s\S]*700[\s\S]*Jeszcze\s+2 dni 5 h/i);
    await nav('Katalog');
    await page.locator('.shop-tab[data-tab="pet"]').click();
    assert.equal(await page.locator('.shop-item[data-key="pet/unicorn"]').count(), 0, 'what is over is on no shelf');
    await page.locator('.shop-tab[data-tab="limited"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 1);
    await page.locator('.shop-item[data-key="wings/galaxy"]').click();
    assert.match(await page.locator('.modal .lim-box').innerText(), /Do kupienia do \d+ \p{L}+( \d{4})?, \d\d:\d\d[\s\S]*Potem mają ją tylko ci, którzy zdążyli\.[\s\S]*2 dni 5 h/u);
    await page.locator('.modal .btn.primary', { hasText: 'Kup za' }).click();
    await page.locator('.modal .lim-box.own').waitFor();
    assert.match(await page.locator('.modal .lim-box.own').innerText(), /Twoja od \d+ \p{L}+ \d{4}/u);
    await page.locator('.modal-head button').click();
    // the wardrobe: the player's own says so with the day; one that is over has no price and no „Kup”; one to come waits
    await page.evaluate(() => HS.skinUi.open('extras', 'wings'));
    await until(() => document.querySelector('[data-thing="wings/galaxy"] .lim-mark.own'));
    assert.match(await page.locator(thing('wings/galaxy')).innerText(), /Od \d+ \p{L}+\s+Limitowana/u);
    assert.match(await page.locator(thing('wings/galaxy')).getAttribute('title'), /^Edycja limitowana – masz ją od /);
    await page.evaluate(() => HS.skinUi.open('extras', 'pet'));
    await until(() => /Już niedostępna/.test(document.querySelector('[data-thing="pet/unicorn"]')?.innerText ?? ''));
    assert.doesNotMatch(await page.locator(thing('pet/unicorn')).innerText(), /800|Hammer\+/);
    await page.locator(thing('pet/unicorn')).click();
    await page.locator('.modal .lim-box.over').waitFor();
    assert.deepEqual(await page.locator('.modal-foot button').allInnerTexts(), ['Zamknij'], 'no dead „Kup”');
    await page.locator('.modal-head button').click();
    await page.evaluate(() => HS.skinUi.open('extras', 'hat'));
    await until(() => /Wkrótce/.test(document.querySelector('[data-thing="hat/pirate"]')?.innerText ?? ''));
    await page.locator(thing('hat/pirate')).click();
    assert.match(await page.locator('.modal .lim-box.waits').innerText(), /Wkrótce – od /);
  });
});

ui('A page left open past the end of an edition: the podium and the open window change by themselves, by the website\'s clock, and the Sklep is asked again', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await until(() => document.querySelectorAll('.shop-podium.figured').length === 3);
    // this computer's clock is an hour behind: the website's end is an hour and fifteen seconds ahead of it (a window opens in several on
    // a machine that draws with its processor, and the button has to be seen before the end)
    await page.evaluate(() => {
      const st = window.__limited({ 'wings/galaxy': { until: Date.now() + 3_615_000 } });
      window.__emit('hammers:update', { ...st, skew: 3_600_000 });
      window.__asked = 0;
      const refresh = window.hs.hammers.refresh;
      window.hs.hammers.refresh = async (...args) => ((window.__asked += 1), window.__limited({ 'wings/galaxy': { until: Date.now() - 1 } }), refresh(...args));
      HS.shopUi.itemDialog('wings/galaxy');
    });
    await page.locator('.modal .btn.primary', { hasText: 'Kup za' }).waitFor();
    await page.locator('.modal .lim-box.over').waitFor({ timeout: 40_000 });
    assert.equal(await page.locator('.modal .btn', { hasText: 'Kup za' }).count(), 0);
    assert.equal(await page.locator('.shop-plate[data-key="wings/galaxy"]').count(), 0, 'off the podium too');
    assert.equal(await page.evaluate(() => window.__asked), 0, 'before the Sklep was asked');
    await page.waitForFunction(() => window.__asked >= 1, null, { timeout: 30_000 });
  });
});

ui('OG: a thing of a past season the owner put back stands on a shelf of its own and says which season it comes from', async () => {
  const og = () => (window.__ogThings = [['wings/crystalwings', 'Skrzydła Feniksa', 1]]);
  await withLauncher({ patch: og }, async ({ page, nav, until }) => {
    await nav('Katalog');
    await page.locator('.shop-tab[data-tab="og"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 1);
    assert.match(await page.locator('.shop-item .shop-badge.og').innerText(), /OG · Sezon 1/);
    await page.locator('.shop-item').click();
    assert.match(await page.locator('.modal .shop-buy-note.og').innerText(), /To nagroda z sezonu „Kuźnia Feniksa” – wróciła do Sklepu\./);
    assert.match(await page.locator('.modal .shop-buy-chips').innerText(), /OG · Sezon 1/);
  });
});

/* ── Sezon ── */
ui('Sezon: the rail opens it; the track with two paths, what waits is taken with a click and shown; „Odbierz wszystko”; Hammer+ opens the golden path', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await until(() => document.querySelector('.nav-item[data-page="shop"] .nav-badge')?.textContent === '1'); // (one reward waits)
    await page.locator('.nav-item[data-page="shop"]').click();
    await until(() => HS.nav.current() === 'season' && document.querySelectorAll('.sn-slot.plus').length === 30);
    assert.match(await page.locator('.sn-text').innerText(), /SEZON 1 · ZOSTAŁO 18 DNI[\s\S]*Kuźnia Feniksa/i);
    assert.match(await page.locator('.sn-dock-head').innerText(), /Poziom 12 z 30[\s\S]*640 \/ 1000 XP – brakuje 360 XP do poziomu 13/);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sn-bar>i')).getPropertyValue('--w').trim()), '64.0%');
    // today: three goals done, the hour still to come, the half hour that runs
    assert.match(await page.locator('.sn-xp').innerText(), /Dzisiejsze XP\s+\+1150 XP[\s\S]*\+200[\s\S]*\+250[\s\S]*\+300[\s\S]*60\s*min[\s\S]*\+550[\s\S]*Co 30 min gry\s+\+400 XP\s+następne za 18 min/);
    assert.deepEqual([await page.locator('.sn-goal.done').count(), await page.locator('.sn-goal.now').count()], [3, 1]);
    await page.locator('.sn-xp-more').click();
    assert.match(await page.locator('.modal').innerText(), /Skąd biorę XP\?[\s\S]*Raz dziennie[\s\S]*1 godzina gry\s+Masz już 42 min\s+\+550 XP[\s\S]*Hammer\+\s+Więcej XP za wszystko\s+\+10%[\s\S]*Za każde 100 młotków\s+\+50 XP[\s\S]*najwyżej 5000 XP na sezon – masz z nich 150 XP/);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    assert.equal(await page.locator('.sn-top .sn-slot.last[data-reward="30:plus"]').count(), 1, 'level 30 is always in sight');
    // the figure wears the prize of level 30, with the season's sword raised
    const prize = await page.evaluate(() => { const l = HS.seasonUi.current().season.levels; return [l[29].plus[0].key, l[26].plus[0].key]; });
    await until((keys) => HS.figure3d.debug().stages.some((s) => keys.every((k) => s.wears?.includes(k))), prize);
    // the track came to the level one is on
    assert.ok(await page.evaluate(() => { const t = document.querySelector('.sn-track').getBoundingClientRect(); const c = document.querySelector('.sn-col.here').getBoundingClientRect(); return c.left > t.left && c.right < t.right; }));
    // the two prizes beside the figure stand whole in the page – also in a narrower window
    for (const width of [1366, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await until((w) => innerWidth === w && [...document.querySelectorAll('.sn-prize')].length === 2, width);
      await until(() => { const p = document.querySelector('.sn-page').getBoundingClientRect(); return [...document.querySelectorAll('.sn-prize .plate')].every((el) => { const r = el.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right; }); });
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    // the free path: taken ones have a tick, one is open – a click takes it
    assert.equal(await page.locator('.sn-slot.free.taken .ok-dot').count(), 5);
    assert.equal(await page.locator('.sn-slot.open').count(), 1);
    await page.locator('.sn-slot.open[data-reward="12:free"]').click();
    await until(() => document.querySelector('.sn-slot.taken[data-reward="12:free"]') && /1[\s\u00a0]?670/.test(document.getElementById('tb-hammers').textContent));
    await until(() => !document.querySelector('.nav-item[data-page="shop"] .nav-badge:not(.gift)'));
    // the golden path without Hammer+: reached, but locked – the window says what it needs
    assert.equal(await page.locator('.sn-slot.plus.locked .sn-lock').count(), 12);
    assert.match(await page.locator('.shop-plus-card').innerText(), /12 nagród już czeka/);
    await page.locator('.sn-slot[data-reward="12:plus"]').click();
    assert.match(await page.locator('.modal').innerText(), /Tylko w Sezonie 1[\s\S]*Poziom już wbity\. Z battle passem albo Hammer\+ odbierzesz to od razu\./);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    // Hammer+ on: twelve open at once, all taken with one button
    await page.evaluate(() => window.__plus(true));
    await until(() => document.querySelectorAll('.sn-slot.plus.open').length === 12);
    await page.locator('.sn-all').click();
    await until(() => document.querySelectorAll('.modal .sn-got-card').length >= 9 && document.querySelectorAll('.sn-slot.open').length === 0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/nagrody.png` });
    await page.locator('.modal .btn', { hasText: 'Zobacz w Szafie' }).click();
    await until(() => HS.nav.current() === 'skin');
    // what the season gave is worn without Hammer+ and says where it is from
    await page.evaluate(() => window.__plus(false));
    const hat = await page.evaluate(() => HS.seasonUi.current().season.levels[11].plus[0]);
    await page.evaluate(() => HS.skinUi.open('extras', 'hat'));
    await until((key) => /Sezon 1/.test(document.querySelector(`[data-thing="${key}"]:not(.locked)`)?.textContent ?? ''), hat.key);
    await nav('Sezon');
    await until(() => document.querySelector('.sn-dock'));
    await fits(page, 'Sezon');
  });
});

ui('Battle pass: bought for młotki on the season\'s page – its price, a promotion, what one is short of – and the golden path opens, without Hammer+', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__season({ pass: { price: 420, full: 600, percent: 30, until: Date.now() + 2 * 864e5 + 3600e3 } }));
    // the promotion is seen on Graj already
    await nav('Graj');
    await until(() => /Battle pass −30%/.test(document.querySelector('.sn-mini-off')?.textContent ?? ''));
    await nav('Sezon');
    const card = page.locator('.sn-pass');
    await card.waitFor();
    assert.match(await card.innerText(), /Złota ścieżka\s*12 nagród już czeka\s*−30%\s*Battle pass\s*600\s*420/);
    // the card stands clear of the levels and the words stay inside the button – a long price too (the light that runs over the button is not measured: it may rest beyond its edge)
    const inside = () => {
      const [card, dock, button] = ['.sn-pass', '.sn-dock', '.sn-pass .shop-plus-go'].map((q) => document.querySelector(q)?.getBoundingClientRect());
      const words = [...document.querySelectorAll('.sn-pass .shop-plus-go > *')].map((x) => x.getBoundingClientRect());
      return card && words.length === 2 && card.bottom <= dock.top && words[0].left >= button.left + 4 && words[1].right <= button.right - 4;
    };
    for (const [price, full] of [[14_000, 20_000], [980, 1400], [420, 600]]) {
      await page.evaluate(([a, b]) => window.__season({ pass: { price: a, full: b, percent: 30, until: Date.now() + 2 * 864e5 + 3600e3 } }), [price, full]);
      await page.evaluate(() => HS.go('season'));
      await until((text) => document.querySelector('.sn-pass .bp-price')?.textContent.replace(/\D/g, '') === text, `${full}${price}30`); // (30: the percent)
      for (const size of [{ width: 1040, height: 660 }, { width: 1506, height: 809 }]) {
        await page.setViewportSize(size);
        await until(inside);
      }
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    // a locked reward leads to it too; too few młotki: the window says how many are missing and nothing can be bought
    await page.evaluate(() => window.__wallet({ hammers: 400 }));
    await page.locator('.sn-slot[data-reward="12:plus"]').click();
    await page.locator('.modal .bp-buy').click();
    await until(() => /brakuje Ci/.test(document.querySelector('.modal .bp-wallet')?.textContent ?? ''));
    assert.deepEqual([await page.locator('.modal .bp-wallet.short').innerText(), await page.locator('.modal .bp-buy').isDisabled()].map((x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ') : x)), ['Masz 400 – brakuje Ci 20', true]);
    assert.match(await page.locator('.modal').innerText(), /Promocja jeszcze 2 dni[\s\S]*Cała złota ścieżka tego sezonu[\s\S]*12 nagród czeka już teraz[\s\S]*400 młotków wraca do Ciebie[\s\S]*To nie jest Hammer\+[\s\S]*Kup młotki/);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    // enough: bought at the price on the button, the golden path is open and „Odbierz wszystko” takes it
    await page.evaluate(() => window.__wallet({ hammers: 1000 }));
    await card.locator('.shop-plus-go').click();
    await until(() => /zostanie Ci/.test(document.querySelector('.modal .bp-wallet')?.textContent ?? ''));
    await page.locator('.modal .bp-buy').click();
    await until(() => !document.querySelector('.modal') && document.querySelectorAll('.sn-slot.plus.open').length === 12);
    await until(() => [...document.querySelectorAll('.toast')].some((t) => /Battle pass odblokowany! 13 nagród czeka na Ciebie\./.test(t.textContent)));
    assert.match(await page.locator('.sn-mine').innerText(), /Masz battle pass tego sezonu/);
    assert.equal(await page.locator('#tb-hammers').innerText(), '580');
    assert.equal(await page.locator('.sn-pass').count(), 0);
    assert.equal(await page.evaluate(() => HS.plusOn()), false, 'nothing else of Hammer+');
    await page.locator('.sn-all').click();
    await until(() => document.querySelectorAll('.sn-slot.open').length === 0);
    await page.keyboard.press('Escape');
    // „Hammer+ i młotki”: the card says one has it; without it, it sells it; and an offer with a pass says for which season it is
    await page.evaluate(() => HS.shopUi.openPacks());
    await until(() => /Złota ścieżka jest Twoja do końca sezonu/.test(document.querySelector('.bp-card')?.textContent ?? ''));
    await page.evaluate(() => { window.__season({ hasPass: false }); });
    await page.locator('.bp-card .btn.gold').click();
    await page.locator('.modal .bp').waitFor();
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    await page.evaluate(() => { window.__passOffer = true; window.__season({ hasPass: true }); window.__wallet({ hammers: 580 }); });
    await page.locator('.sm-offer[data-offer="o0000000006"]').waitFor();
    assert.match(await page.locator('.sm-offer[data-offer="o0000000006"] .sb-gives').innerText(), /1[\s\u00a0]?000[\s\S]*Battle pass/);
    await page.locator('.sm-offer[data-offer="o0000000006"] .btn.gold').click();
    await page.locator('.modal .sm-buy').waitFor();
    assert.match(await page.locator('.modal').innerText(), /Battle pass na teraz już masz – ten będzie na Sezon 2 – Lodowe Serce\./);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    await page.evaluate(() => window.__season({ hasPass: false }));
    await fits(page, 'Hammer+ i młotki');
    // Hammer+ has the golden path in itself: nothing to sell
    await page.evaluate(() => window.__plus(true));
    await until(() => !document.querySelector('.bp-card'));
    // switched off by the owner: the page is as it was before
    await page.evaluate(() => { window.__plus(false); window.__season({ pass: null }); });
    await nav('Sezon');
    await until(() => /Hammer\+/.test(document.querySelector('.sn-gold')?.textContent ?? '') && !document.querySelector('.sn-pass'));
  });
});

ui('Sezon: one thing taken is shown on the player\'s own figure and put on from there; a level won while playing says so', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => { window.__plus(true); window.__season({ level: 30, claimed: { free: [], plus: [] } }); });
    await nav('Sezon');
    await until(() => document.querySelectorAll('.sn-slot.plus.open').length === 30);
    assert.match(await page.locator('.sn-next').innerText(), /Wszystkie poziomy wbite!/);
    await page.locator('.sn-slot[data-reward="30:plus"]').click();
    await page.locator('.modal .sn-got-figure canvas.fig3').waitFor();
    assert.match(await page.locator('.modal').innerText(), /Nagroda odebrana![\s\S]*Jest Twoje na zawsze – także bez Hammer\+ i po tym sezonie\./);
    await page.locator('.modal .btn.primary', { hasText: 'Załóż teraz' }).click();
    await until(() => !document.querySelector('.modal'));
    const [kind, id] = await page.evaluate(() => HS.seasonUi.current().season.levels[29].plus[0].key.split('/'));
    assert.equal(await page.evaluate(async (k) => (await window.hs.plus.cosmetics())[k], kind), id);
    await page.evaluate(() => window.__emit('season:level', { level: 13, waiting: 2, locked: 0, name: 'Kuźnia Feniksa', n: 1 }));
    await until(() => [...document.querySelectorAll('.toast')].some((t) => /Poziom 13 sezonu wbity! 2 nagrody czekają na Ciebie\./.test(t.textContent)));
  });
});

ui('Sezon: a place with two and three rewards – all of them in the slot, one click takes them, the window shows each; a purchase gives XP; Hammer+ gives 10% more', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__season({ xp: 900, more: { '12:free': [['hat/crown', 'Korona']], '13:plus': [['pet/fox', 'Lisek'], 60], '30:plus': [500] } }));
    await nav('Sezon');
    await until(() => document.querySelectorAll('.sn-slot.plus').length === 30);
    const pics = (reward) => page.locator(`.sn-slot[data-reward="${reward}"] .sn-slot-pic`).count();
    assert.deepEqual([await pics('12:free'), await pics('13:plus'), await pics('30:plus'), await pics('14:plus')], [2, 3, 2, 1]);
    // nothing in the slot sticks out of it, and the level is as wide as it needs
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sn-slot:has(.sn-slot-pic+.sn-slot-pic)')].map((el) => { const b = el.getBoundingClientRect(); return [...el.querySelectorAll('.sn-slot-pic')].every((p) => { const r = p.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1 && r.width > 40; }); })), [true, true, true]);
    await page.locator('.sn-slot[data-reward="13:plus"]').click();
    assert.match(await page.locator('.modal').innerText(), /Na tym poziomie dostajesz 3 rzeczy naraz:[\s\S]*Brakuje Ci 100 XP – to 1 poziom\.\s*Potrzebny jest też battle pass albo Hammer\+\./);
    assert.equal(await page.locator('.modal .sn-both-one').count(), 3);
    await page.locator('.modal .sn-both-one').nth(1).click();
    await until(() => /Lisek/.test(document.querySelector('.modal h3')?.textContent ?? '') && document.querySelectorAll('.modal').length === 1);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    await page.locator('.sn-slot[data-reward="12:free"]').click();
    await until(() => document.querySelectorAll('.modal .sn-got-card, .modal .sn-got-name').length > 0 && document.querySelector('.sn-slot.taken[data-reward="12:free"]'));
    await page.keyboard.press('Escape');
    // młotki spent in the Sklep: half as many XP – and the level that comes with them
    await page.evaluate(() => window.__wallet({ hammers: 3000 }));
    const said = await page.evaluate(async () => (await window.hs.hammers.buy('hat/tophat')).bought.season).catch(() => null);
    assert.ok(said?.xp > 0);
    await until(() => HS.seasonUi.current().me.level === 13 && /Poziom 13 z 30/.test(document.querySelector('.sn-level').textContent));
    await page.evaluate((x) => HS.seasonUi.gained(x), said);
    await until((xp) => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes(`+${xp} XP w sezonie za ten zakup.`)), said.xp);
    await page.evaluate(() => window.__plus(true));
    await until(() => /\+440 XP/.test(document.querySelector('.sn-xp')?.textContent ?? ''));
    await fits(page, 'Sezon');
  });
});

ui('Sezon before it starts, a month nobody made, what the last one gave, and a website that does not answer – with the countdown all the same', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__season('before'));
    await nav('Sezon');
    await until(() => document.querySelectorAll('.sn-count').length === 4);
    assert.match(await page.locator('.sn-text').innerText(), /SEZON 1 · JUŻ WKRÓTCE[\s\S]*Kuźnia Feniksa[\s\S]*04\s*dni/i);
    assert.equal(await page.locator('.sn-step').count(), 4, 'how it works');
    assert.match(await page.locator('.sn-steps').innerText(), /Zbierasz XP[\s\S]*Raz dziennie za 10, 20, 30 i 60 minut gry/);
    const second = await page.locator('.sn-count b').last().innerText();
    await until((was) => [...document.querySelectorAll('.sn-count b')].pop().textContent !== was, second);
    // the bar on Graj counts too
    await nav('Graj');
    await until(() => /Sezon 1 – Kuźnia Feniksa[\s\S]*Rusza za/.test(document.querySelector('.sn-mini')?.textContent ?? ''));
    await page.evaluate(() => window.__season({ mode: 'plain', level: 4, claimed: { free: [], plus: [] }, last: { n: 6, name: 'Letni sezon', level: 22, got: [{ type: 'hammers', amount: 40 }, { type: 'thing', key: 'wings/angel', kind: 'wings', id: 'angel', name: 'Skrzydła' }] } }));
    await until(() => /Poziom\s*4/.test(document.querySelector('.sn-mini')?.textContent ?? ''));
    // the bar on Graj says the XP whole at every width – where it is narrow, in place of the season's name
    for (const [width, name] of [[1506, true], [1366, false], [1280, false], [1040, true]]) {
      await page.setViewportSize({ width, height: 768 });
      await until(([w, named]) => {
        const mini = document.querySelector('.sn-mini');
        const [b, small] = mini.querySelectorAll('.sn-mini-line b, .sn-mini-line small');
        const [box, r] = [mini.querySelector('.sn-mini-txt').getBoundingClientRect(), small.getBoundingClientRect()];
        return innerWidth === w && Boolean(b.offsetWidth) === named && small.textContent === '640 / 1000 XP' && r.width > 60 && r.right <= box.right + 0.5 && r.left >= box.left - 0.5;
      }, [width, name]);
    }
    // … and beside an instance with a long name: the games played last give way, never the XP
    await page.evaluate(() => { const i = HS.state.instance; i.name = 'Survival z całą ekipą na serwerze'; HS.state.selectInstance(i.id); });
    for (const width of [1480, 1430, 1366, 1300, 1280, 1250, 1040]) {
      await page.setViewportSize({ width, height: 768 });
      await until((w) => {
        const mini = document.querySelector('.sn-mini');
        const [box, xp, last] = [mini, mini.querySelector('.sn-mini-line small'), mini.lastElementChild].map((el) => el.getBoundingClientRect());
        return innerWidth === w && document.querySelector('.instance-pick b').textContent.startsWith('Survival z całą') && xp.width > 60 && xp.right <= last.left && last.right <= box.right && box.right <= document.querySelector('.dock-mid').getBoundingClientRect().right + 0.5;
      }, width);
    }
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('.sn-mini').click();
    await until(() => HS.nav.current() === 'season' && document.querySelectorAll('.sn-slot .sn-coins').length === 40);
    assert.match(await page.locator('.sn-last').innerText(), /Sezon 6 – Letni sezon[\s\S]*na poziomie 22/);
    await page.locator('.sn-last .note-close').click();
    await until(() => !document.querySelector('.sn-last'));
  });
  // from before the website knew seasons: nothing is broken, the page counts to 1 January by itself (or says it is not there after that day)
  await withLauncher({ patch: () => { window.__season('offline'); const at = Date.UTC(2026, 11, 27, 12); const now = Date.now; const from = now(); Date.now = () => at + (now() - from); } }, async ({ page, nav, until }) => {
    await nav('Sezon');
    await until(() => document.querySelectorAll('.sn-count').length === 4);
    assert.match(await page.locator('.sn-text').innerText(), /Rusza 1 stycznia 2027 o północy/);
  });
});

/* ── Przekuwanie ── */
ui('Przekuwanie: before and after on two figures, live; paid once per extra, then changed for free; a refused word; trying on a thing that is not one\'s own', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Przekuwanie');
    // nothing of one's own: something to try, and the way to have it
    await until(() => document.querySelectorAll('.rf-figure.figured').length === 2);
    assert.match(await page.locator('.rf-pick').innerText(), /Smocze skrzydła[\s\S]*Na próbę/);
    assert.match(await page.locator('.rf-go').innerText(), /Najpierw kup tę rzecz\s*700/);
    assert.equal(await page.locator('.rf-extra.x-text.off').count(), 0, 'a word on wings too');
    await page.evaluate(() => HS.reforgeUi.open('hat/crown'));
    await until(() => /Korona/.test(document.querySelector('.rf-pick').textContent));
    assert.match(await page.locator('.rf-extra.x-text.off').innerText(), /na skrzydłach i przedmiotach w ręce/, '… and on nothing else one wears');
    await page.evaluate(async () => { window.__wallet({ hammers: 900 }); await window.hs.hammers.buy('sword/sword_fire'); HS.bus.emit('codes'); });
    await page.locator('.rf-pick').click();
    await until(() => document.querySelectorAll('.rf-list .wd-tile').length === 1);
    await page.locator('.rf-list .wd-tile[data-thing="sword/sword_fire"]').click();
    await until(() => document.querySelector('.rf-list').hidden && /Ognisty miecz/.test(document.querySelector('.rf-pick').textContent));
    assert.ok(await page.locator('.rf-go').isDisabled(), 'nothing picked yet');
    // picked: on the right figure at once, the price adds up
    await page.locator('.x-color [data-color="38b6ff"]').click();
    await page.locator('.x-specks [data-speck="snow"]').click();
    await page.locator('.rf-word').fill('Mistrz');
    await until(() => /Przekuj za\s*300/.test(document.querySelector('.rf-go').innerText));
    assert.match(await page.locator('.rf-plate.right').innerText(), /Twoje: kolor, cząsteczki, napis/);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/przekuwanie.png` });
    await page.locator('.rf-go').click();
    await until(() => document.querySelectorAll('.rf-extra .chip.ok').length === 3 && /\b150\b/.test(document.getElementById('tb-hammers').textContent)); // 900 − 450 − 300
    assert.deepEqual(await page.evaluate(async () => (({ has, color, specks, text }) => ({ has, color, specks, text }))((await window.hs.reforge.state()).things['sword/sword_fire'])), { has: ['color', 'specks', 'text'], color: '38b6ff', specks: 'snow', text: 'Mistrz' });
    // changed later: costs nothing
    await page.locator('.x-color [data-color="ff5cc8"]').click();
    await until(() => /^\s*Zapisz\s*$/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => window.hs.reforge.state().then((s) => s.things['sword/sword_fire'].color === 'ff5cc8'));
    assert.match(await page.locator('#tb-hammers').textContent(), /\b150\b/);
    // a word that may not be used: the website's own words, nothing is lost
    await page.locator('.rf-word').fill('admin');
    await page.locator('.rf-go').click();
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Tego słowa nie da się wykuć')));
    // too few młotki for the last extra
    await page.evaluate(() => window.__wallet({ hammers: 40 }));
    await page.locator('.rf-word').fill('Mistrz');
    await page.locator('.x-glow [data-color="ffc83a"]').click();
    await until(() => /Brakuje Ci\s*60/.test(document.querySelector('.rf-go').innerText));
    await fits(page, 'Przekuwanie');
    // worn, it looks so in the Szafa too
    await page.evaluate(async () => { await window.hs.plus.setCosmetic('sword', 'sword_fire'); });
    assert.deepEqual(await page.evaluate(() => window.hs.reforge.worn()), { sword: { color: 'ff5cc8', specks: 'snow', text: 'Mistrz' } });
  });
});

ui('Przekuwanie: a second engraving, letters and their colour, what the glow does – each paid once; „Cofnij”; ready designs, „Losuj”; a design under a code goes to another thing and is paid for', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => { window.__wallet({ hammers: 3000 }); for (const k of ['sword/sword_fire', 'bow/bow_ice', 'hat/crown']) await window.hs.hammers.buy(k); HS.bus.emit('codes'); HS.reforgeUi.open('sword/sword_fire'); });
    await until(() => /Ognisty miecz/.test(document.querySelector('.rf-pick')?.textContent ?? '') && !document.querySelector('.rf-word').disabled);
    const cost = (n) => until((want) => new RegExp(`Przekuj za\\s*${want}$`).test(document.querySelector('.rf-go').innerText.trim()), n);
    assert.ok(await page.locator('[data-pulse="breath"]').isDisabled() && await page.locator('[data-say="text2"]').isDisabled(), 'an effect needs a glow, a second engraving a first one');
    await page.locator('.x-glow [data-color="ffc83a"]').click();
    await page.locator('[data-pulse="rainbow"]').click();
    await cost(175);
    await page.locator('.rf-word').fill('GG');
    await page.locator('[data-say="text2"]').click();
    await page.locator('.rf-word').fill('PRO');
    await cost(300);
    assert.match(await page.locator('.rf-plate.right').innerText(), /Twoje: blask, 2 napisy/);
    // the window with the letters: a font for all of them, their colour for nothing, the place of this one
    await page.locator('.rf-where').click();
    await until(() => document.querySelector('.rf-place-view.figured'));
    assert.equal(await page.locator('.rf-place .rf-font').count(), 9);
    await page.locator('.rf-place [data-font="gothic"]').click();
    await page.locator('.rf-place [data-ink="ff3b46"]').click();
    await cost(350);
    assert.deepEqual(await page.locator('.rf-slide input').evaluateAll((i) => i.map((x) => x.value)), ['100', '0', '45'], 'beside the first one, smaller');
    assert.ok(await page.evaluate(() => document.fonts.check("20px 'Hammer Forge gothic'", 'Żó')), 'written in its own letters');
    await page.locator('.rf-place footer .btn.primary').click();
    // taken back step by step: the colour, the font
    await page.locator('.rf-back').click();
    await page.locator('.rf-back').click();
    await cost(300);
    await page.locator('.rf-where').click();
    await page.locator('.rf-place [data-font="comic"]').click();
    await page.keyboard.press('Escape');
    await cost(350);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/przekuwanie-2.png` });
    await page.locator('.rf-go').click();
    await until(() => document.querySelectorAll('.rf-extra .chip.ok').length === 3); // the glow, its effect, the second engraving
    const made = await page.evaluate(async () => (await window.hs.reforge.state()).things['sword/sword_fire']);
    assert.deepEqual([[...made.has].sort(), made.glow, made.pulse, made.text, made.text2, made.at2, made.ink ?? null], [['font', 'glow', 'pulse', 'text', 'text2'], 'ffc83a', 'rainbow', 'GG', 'PRO', [100, 0, 45], null]);
    await until(() => document.querySelector('.rf-go').disabled);
    // its design as a code …
    await page.locator('.rf-book').click();
    await page.locator('.rf-designs .btn.primary').click();
    const code = await page.locator('.rf-made code').innerText();
    assert.match(code, /^KU-/);
    await fits(page, 'Projekty');
    // … typed in on a bow: seen at once, paid for like anywhere; on a hat without the words
    await page.evaluate(() => HS.reforgeUi.open('bow/bow_ice'));
    await until(() => /Lodowy łuk/.test(document.querySelector('.rf-pick').textContent));
    await page.locator('.rf-book').click();
    await page.locator('.rf-code').fill(code.toLowerCase());
    await page.locator('.rf-typed .btn').click();
    await cost(350);
    assert.equal(await page.locator('.rf-word').inputValue(), 'GG');
    await page.locator('.rf-code').fill('KU-0000-0000');
    await page.locator('.rf-typed .btn').click();
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Nie ma takiego kodu projektu')));
    await page.evaluate(() => HS.reforgeUi.open('hat/crown'));
    await until(() => /Korona/.test(document.querySelector('.rf-pick').textContent));
    await page.locator('.rf-book').click();
    await page.locator('.rf-code').fill(code);
    await page.locator('.rf-typed .btn').click();
    await cost(175);
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('nie ma miejsca na: napis')));
    // a ready design, a look by chance: only tried on
    await page.locator('[data-design="Burza"]').click();
    await cost(425);
    assert.equal(await page.locator('.rf-design.on').count(), 1);
    const before = await page.evaluate(async () => (await window.hs.hammers.state()).hammers);
    await page.locator('.rf-luck').click();
    await until(() => document.querySelector('.x-specks .rf-speck.on[data-speck]'));
    assert.equal(await page.evaluate(async () => (await window.hs.hammers.state()).hammers), before);
    await page.keyboard.press('Escape');
    await until(() => document.querySelector('.rf-designs').hidden);
  });
});

ui('Przekuwanie: a pet\'s own name – over the pet on the right figure at once, in its colour, also on a pet Hammer+ lends; in the Szafa it stands over the pet too', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => { window.__plus(true); await HS.shopUi.load({ force: true }); await window.hs.plus.setCosmetic('pet', 'fox'); });
    await page.evaluate(() => HS.reforgeUi.open('pet/fox'));
    await page.locator('.x-name .rf-word').waitFor();
    assert.equal(await page.locator('.rf-extra.x-text').count(), 0, 'a name in the place of the word');
    assert.match(await page.locator('.rf-pick').innerText(), /Lisek[\s\S]*Masz z Hammer\+/);
    await page.locator('.x-name .rf-word').fill('Pan Żbik');
    await page.locator('.x-name [data-tint="3ae07a"]').click();
    await until(() => document.querySelector('.rf-figure.right .fig3-name')?.textContent === 'Pan Żbik');
    assert.equal(await page.locator('.rf-figure.left .fig3-name').count(), 0, 'before: no name');
    const seat = await page.evaluate(() => { const r = document.querySelector('.rf-figure.right .fig3-name').getBoundingClientRect(); return [r.left >= 0, r.right <= innerWidth, r.top > 100, r.bottom < document.querySelector('.rf-dock').getBoundingClientRect().top]; });
    assert.deepEqual(seat, [true, true, true, true], 'whole, over the dock');
    // a lent pet is reforged like one's own while Hammer+ runs
    await page.locator('.x-color [data-color="38b6ff"]').click();
    await until(() => /Przekuj za\s*200/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.x-color .swatch.none').click();
    await until(() => /Przekuj za\s*100/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => window.hs.reforge.state().then((s) => s.things['pet/fox']?.name === 'Pan Żbik' && s.things['pet/fox'].tint === '3ae07a'));
    // another name costs nothing
    await page.locator('.x-name .rf-word').fill('Rudy');
    await until(() => /^\s*Zapisz\s*$/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => window.hs.reforge.state().then((s) => s.things['pet/fox'].name === 'Rudy'));
    await page.evaluate(() => HS.go('skin'));
    await until(() => document.querySelector('.wd-figure .fig3-name, .page .fig3-name')?.textContent === 'Rudy');
    // the name goes: on the figure too
    await page.evaluate(() => window.__forge({ 'pet/fox': { has: ['name'], name: null, tint: null } }));
    await page.evaluate(() => HS.bus.emit('looks'));
    await until(() => !document.querySelector('.fig3-name'));
  });
});

ui('Przekuwanie: a word typed in the first moment stays when the lists and the website\'s answer come – and so does the field', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => {
      window.__wallet({ hammers: 900 });
      await window.hs.hammers.buy('sword/sword_fire');
      HS.bus.emit('codes');
      // a slow computer: both answers come one after the other, later than the first letters
      const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
      const { state, refresh } = window.hs.reforge;
      Object.assign(window.hs.reforge, { state: async () => (await wait(700), state()), refresh: async () => (await wait(700), refresh()) });
      HS.reforgeUi.open('sword/sword_fire');
    });
    const field = page.locator('.rf-word');
    await field.click();
    await page.keyboard.type('Mis', { delay: 20 });
    await field.evaluate((el) => (window.__field = el));
    await page.waitForTimeout(900);
    await page.keyboard.type('trz', { delay: 20 });
    await page.waitForTimeout(900);
    assert.deepEqual(await page.evaluate(() => [document.querySelector('.rf-word').value, document.activeElement === window.__field]), ['Mistrz', true]);
    await until(() => !document.querySelector('.rf-go').disabled && !document.querySelector('.rf-where').disabled);
  });
  // only clicked into, nothing typed yet: the website's answer must not put another field in its place
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => {
      window.__wallet({ hammers: 900 });
      await window.hs.hammers.buy('sword/sword_fire');
      const { refresh } = window.hs.reforge;
      Object.assign(window.hs.reforge, { refresh: async () => (await new Promise((r) => { window.__answer = r; }), refresh()) });
      HS.reforgeUi.open('sword/sword_fire');
    });
    await until(() => window.__answer && document.querySelector('.rf-word') && !document.querySelector('.rf-word').disabled);
    await page.locator('.rf-word').click();
    await page.evaluate(() => { window.__field = document.activeElement; window.__answer(); });
    await page.waitForTimeout(600);
    await page.keyboard.type('Mistrz', { delay: 10 });
    assert.deepEqual(await page.evaluate(() => [document.querySelector('.rf-word').value, document.querySelector('.rf-word') === window.__field]), ['Mistrz', true]);
  });
});

ui('Przekuwanie: where the word stands is one\'s own choice; the original is one click away; a thing from a code is not for the forge', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => { window.__wallet({ hammers: 900 }); await window.hs.hammers.buy('sword/sword_fire'); HS.bus.emit('codes'); HS.reforgeUi.open('sword/sword_fire'); });
    await until(() => /Ognisty miecz/.test(document.querySelector('.rf-pick')?.textContent ?? ''));
    assert.ok(await page.locator('.rf-where').isDisabled(), 'no word yet');
    assert.equal(await page.locator('.rf-styles').count(), 0, 'no style yet');
    await page.locator('.rf-word').fill('Mistrz');
    await page.locator('.rf-where').click();
    // the item up close, live, with three sliders under it – the way the words run on a sword
    await until(() => document.querySelector('.rf-place-view.figured'));
    assert.deepEqual(await page.locator('.rf-slide > span').allInnerTexts(), ['Wzdłuż', 'W poprzek', 'Wielkość']);
    assert.ok(await page.locator('.rf-place footer .btn').first().isDisabled(), 'it is on its usual place');
    await page.locator('.rf-slide input').nth(0).fill('40');
    await page.locator('.rf-slide input').nth(2).fill('120');
    assert.equal(await page.locator('.rf-slide output').innerText(), '120%');
    await page.locator('.rf-place footer .btn.primary').click();
    await until(() => document.querySelector('.rf-place').hidden);
    await page.locator('.rf-go').click();
    await until(() => window.hs.reforge.state().then((s) => JSON.stringify(s.things['sword/sword_fire']?.at) === '[40,0,120]'));
    // moved later: for nothing, and back to the usual place with one click
    await until(() => document.querySelector('.rf-go').disabled);
    await page.locator('.rf-where').click();
    await page.locator('.rf-place footer .btn', { hasText: 'Na zwykłe miejsce' }).click();
    await page.keyboard.press('Escape');
    await until(() => document.querySelector('.rf-place').hidden && /^\s*Zapisz\s*$/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => window.hs.reforge.state().then((s) => s.things['sword/sword_fire'].at === null));
    // the original again: for nothing, and what was paid for waits in its style
    const had = await page.evaluate(async () => (await window.hs.hammers.state()).hammers);
    await page.locator('.rf-styles [data-style="0"]').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '0' && document.querySelector('.rf-word').value === '');
    const after = await page.evaluate(async () => ({ state: await window.hs.reforge.state(), hammers: (await window.hs.hammers.state()).hammers }));
    assert.deepEqual([after.state.things['sword/sword_fire'] ?? null, after.state.styles['sword/sword_fire'].list.map((f) => f.text), after.hammers], [null, ['Mistrz'], had]);
    // from a code: shown apart, tried on, never changed
    await page.evaluate(() => { window.__forgeLocked = ['sword/sword_fire']; return window.hs.reforge.refresh(); });
    await until(() => /Rzecz z kodu/.test(document.querySelector('.rf-go').innerText) && document.querySelector('.rf-go').disabled);
    assert.match(await page.locator('.rf-pick').innerText(), /Z kodu – nie do przekucia/);
    await page.locator('.rf-pick').click();
    await until(() => document.querySelector('.rf-list .wd-tile.coded[data-thing="sword/sword_fire"]'));
    assert.match(await page.locator('.rf-list').innerText(), /Z kodu – nie do przekucia/i);
  });
});

ui('styles from the Kuźnia: several on one thing, each paid for and kept, the original stays; „Twoje style z Kuźni” in the list; the Szafa picks which one is worn', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    const styles = (key = 'wings/blackwings') => page.evaluate(async (k) => { const s = (await window.hs.reforge.state()).styles[k]; return s && [s.on, s.list.map((f) => f.color)]; }, key);
    const balance = () => page.evaluate(async () => (await window.hs.hammers.state()).hammers);
    await page.evaluate(async () => { window.__wallet({ hammers: 2000 }); for (const k of ['wings/blackwings', 'hat/crown']) await window.hs.hammers.buy(k); HS.bus.emit('codes'); HS.reforgeUi.open('wings/blackwings'); });
    await until(() => /Czarne skrzydła/.test(document.querySelector('.rf-pick')?.textContent ?? '') && !document.querySelector('.x-color .swatch[disabled]'));
    const start = await balance();
    await page.locator('.x-color [data-color="38b6ff"]').click();
    await until(() => /Przekuj za\s*100/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '1');
    // a new one: nothing on it, the full price again, the first stays as it was
    await page.locator('.rf-style.new').click();
    await until(() => document.querySelector('.rf-style.new.on') && document.querySelectorAll('.rf-extra .chip.ok').length === 0);
    await page.locator('.x-color [data-color="ff3b46"]').click();
    // looked at the first one in between: what was being picked is still there
    await page.locator('.rf-style[data-style="1"]').click();
    await until(() => document.querySelector('.rf-style[data-style="1"].on'));
    await page.locator('.rf-style.new').click();
    await until(() => /Przekuj za\s*100/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '2');
    assert.deepEqual([await styles(), start - (await balance())], [[2, ['38b6ff', 'ff3b46']], 200]);
    // the third is the last one: „Nowy styl” is gone, each of the three can still be changed
    await page.locator('.rf-style.new').click();
    await until(() => document.querySelector('.rf-style.new.on'));
    await page.locator('.x-color [data-color="3ae07a"]').click();
    await until(() => /Przekuj za\s*100/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '3' && !document.querySelector('.rf-style.new'));
    await page.locator('.rf-style[data-style="0"]').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '0');
    await page.locator('.x-color [data-color="ffc83a"]').click();
    await until(() => /Masz już 3 style/.test(document.querySelector('.rf-go').innerText) && document.querySelector('.rf-go').disabled);
    await page.evaluate(() => { const r = window.__forge; r({ 'wings/blackwings': [{ has: ['color'], color: '38b6ff' }, { has: ['color'], color: 'ff3b46' }] }); HS.reforgeUi.open('wings/blackwings'); });
    await until(() => document.querySelectorAll('.rf-style[data-style]').length === 4 && document.querySelector('.rf-style.worn')?.dataset.style === '2'); // (two again for the rest)
    // a website that answers late does not close the list one has opened meanwhile
    await page.evaluate(() => {
      const { refresh } = window.hs.reforge;
      window.hs.reforge.refresh = async () => { await new Promise((r) => (window.__late = r)); window.hs.reforge.refresh = refresh; return refresh(); };
      HS.reforgeUi.open('wings/blackwings');
    });
    await until(() => window.__late && document.querySelectorAll('.rf-style[data-style]').length === 4);
    await page.locator('.rf-pick').click();
    await until(() => !document.querySelector('.rf-list').hidden);
    await page.evaluate(() => window.__late());
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.rf-list').isVisible(), true, 'still open');
    await page.keyboard.press('Escape');
    await until(() => document.querySelector('.rf-list').hidden);
    // the list: every style made, then the things for a new one
    await page.locator('.rf-pick').click();
    await until(() => document.querySelectorAll('.rf-list .rf-mine').length === 2);
    assert.match(await page.locator('.rf-list').innerText(), /Twoje style z Kuźni\s*2[\s\S]*Zrób nowy styl/);
    assert.match(await page.locator('.rf-list .wd-tile[data-thing="wings/blackwings"]').innerText(), /2 style/);
    await page.locator('.rf-mine[data-made="wings/blackwings#1"]').click();
    await until(() => document.querySelector('.rf-list').hidden && document.querySelector('.rf-style.worn')?.dataset.style === '1');
    await fits(page, 'Przekuwanie');
    // the Szafa: the same row under the tiles – for nothing, on the figure at once
    await page.evaluate(() => window.hs.plus.setCosmetic('wings', 'blackwings'));
    await nav('Szafa');
    await page.locator('.wd-panel .rf-styles').waitFor();
    assert.ok(await page.locator('.wd-tile[data-thing="wings/blackwings"] .wd-forged').count(), 'the tile says it has styles');
    await page.locator('.wd-panel .rf-style[data-style="0"]').click();
    await until(() => document.querySelector('.wd-panel .rf-style.worn')?.dataset.style === '0');
    assert.deepEqual([await page.evaluate(() => window.hs.reforge.worn()), await styles()], [null, [0, ['38b6ff', 'ff3b46']]]);
    await page.locator('.wd-panel .rf-style[data-style="2"]').click();
    await until(() => window.hs.reforge.worn().then((w) => w?.wings?.color === 'ff3b46'));
    assert.equal(start - (await balance()), 300, 'changing costs nothing');
    await fits(page, 'Szafa');
    // „Nowy styl” leads to the anvil, with a new one on it
    await page.locator('.wd-panel .rf-style.new').click();
    await until(() => HS.nav.current() === 'reforge' && document.querySelector('.rf-style.new.on'));
    // a thing with no style has no row
    await page.evaluate(() => HS.reforgeUi.open('hat/crown'));
    await until(() => /Korona/.test(document.querySelector('.rf-pick').textContent) && !document.querySelector('.rf-styles'));
  });
});

ui('styles made with Hammer+: while it runs what it lends is reforged; when it ends they are saved but locked, and come back with Hammer+ or with the thing bought for good', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(async () => { window.__wallet({ hammers: 3000 }); window.__plus(true); await HS.shopUi.load({ force: true }); HS.reforgeUi.open('wings/angel'); });
    await until(() => /Anielskie skrzydła[\s\S]*Masz z Hammer\+/.test(document.querySelector('.rf-pick')?.innerText ?? ''));
    assert.match(await page.locator('.rf-pay p').innerText(), /nosisz go, dopóki działa Hammer\+/, 'said before anything is paid');
    await page.locator('.x-color [data-color="38b6ff"]').click();
    await until(() => /Przekuj za\s*100/.test(document.querySelector('.rf-go').innerText));
    await page.locator('.rf-go').click();
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '1');
    await page.locator('.rf-pick').click();
    await until(() => document.querySelector('.rf-list .rf-mine:not(.locked)') && /Masz z Hammer\+ – style działają/.test(document.querySelector('.rf-list').innerText));
    await page.locator('.rf-list .wd-head .btn.icon').click();
    // Hammer+ ends
    await page.evaluate(async () => { window.__plus(false); await HS.shopUi.load({ force: true }); HS.reforgeUi.open('wings/angel'); });
    await until(() => /Zablokowane – potrzebny Hammer\+/.test(document.querySelector('.rf-pick')?.innerText ?? ''));
    assert.match(await page.locator('.rf-pay p').innerText(), /zapisane, ale zablokowane[\s\S]*kupisz tę rzecz na zawsze/);
    assert.match(await page.locator('.rf-go').innerText(), /Kup na zawsze\s*700/);
    assert.deepEqual([await page.locator('.rf-style.worn').count(), await page.locator('.rf-style.new').count()], [0, 0]);
    await page.locator('.rf-pick').click();
    await page.locator('.rf-list .rf-mine.locked .wd-lock').waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/przekuwanie-zablokowane.png` });
    // a click opens it to look at – nothing is worn, nothing is asked of the website
    await page.locator('.rf-list .rf-mine.locked').click();
    await until(() => document.querySelector('.rf-list').hidden && document.querySelector('.rf-style[data-style="1"].on'));
    await fits(page, 'Przekuwanie');
    // the thing bought for good: the style is there again, without Hammer+
    await page.evaluate(async () => { await window.hs.hammers.buy('wings/angel'); HS.bus.emit('codes'); await HS.shopUi.load({ force: true }); });
    await page.evaluate(() => HS.reforgeUi.open('wings/angel'));
    await until(() => document.querySelector('.rf-style.worn')?.dataset.style === '1' && !/Zablokowane/.test(document.querySelector('.rf-pick').innerText));
  });
});

/* ── the figure itself ── */
ui('the figure: still while a game runs, one context for all, let go when a game begins; the Szafa stands where the room has its podium', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await until(() => HS.figure3d.debug().stages.filter((s) => s.painted).length === 3);
    assert.equal(await page.evaluate(() => HS.figure3d.debug().made), 1, 'three figures, one context');
    await until(() => HS.figure3d.debug().looping);
    await page.evaluate(() => document.documentElement.classList.add('fx-hold'));
    await until(() => !HS.figure3d.debug().looping && !HS.figure3d.debug().context);
    const frames = await page.evaluate(() => HS.figure3d.debug().frames);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => HS.figure3d.debug().frames), frames, 'nothing is drawn');
    assert.equal(await page.locator('.shop-podium canvas.fig3').count(), 3, 'the last picture stays');
    await page.evaluate(() => document.documentElement.classList.remove('fx-hold'));
    await until(() => HS.figure3d.debug().looping);
    await nav('Szafa');
    await until(() => document.querySelector('.wd-figure.figured'));
    const off = await page.evaluate(() => { const box = document.querySelector('.wd-figure').style; const at = HS.scene.figure('szafa'); return [parseFloat(box.getPropertyValue('--fig-x')) - at.x, parseFloat(box.getPropertyValue('--fig-y')) - at.y].map(Math.abs); });
    assert.ok(off.every((d) => d < 2), `the feet are on the podium: ${off}`);
    await nav('Ustawienia');
    await until(() => !HS.figure3d.debug().stages.length && !HS.figure3d.debug().looping);
    // the next page with a figure finds it ready – and a game that begins in between has the graphics card to itself
    assert.equal(await page.evaluate(() => HS.figure3d.debug().context), true);
    const { made } = await page.evaluate(() => HS.figure3d.debug());
    await nav('Szafa');
    await until(() => document.querySelector('.wd-figure.figured'));
    assert.equal(await page.evaluate(() => HS.figure3d.debug().made), made, 'the same context');
    await nav('Ustawienia');
    await page.evaluate(() => document.documentElement.classList.add('fx-hold'));
    await until(() => !HS.figure3d.debug().context);
  });
});

ui('without WebGL: the flat figures stand on the same spots with everything worn, and every page works', async () => {
  await withLauncher({ webgl: false }, async ({ page, nav, until }) => {
    assert.equal(await page.evaluate(() => HS.figure3d.works()), false);
    await page.evaluate(() => window.__plus(true));
    await nav('Szafa');
    await page.locator(thing('wings/angel')).click();
    await until(() => document.querySelector('.wd-tile.on[data-thing="wings/angel"]') && document.querySelectorAll('.wd-flat .skin-view, .wd-flat canvas').length >= 2);
    await nav('Sklep');
    await until(() => document.querySelectorAll('.shop-podium .fig3-flat.placed canvas, .shop-podium .fig3-flat.placed .skin-view').length >= 3);
    await page.locator('.shop-podium.main .shop-plate').click();
    await until(() => document.querySelector('.modal .shop-stage:not(.live3d) .skin-view, .modal .shop-stage:not(.live3d) canvas'));
    await page.keyboard.press('Escape');
    await nav('Sezon');
    await until(() => document.querySelector('.sn-figure .fig3-flat') && document.querySelectorAll('.sn-slot.plus').length === 30);
    await nav('Przekuwanie');
    await until(() => document.querySelectorAll('.rf-figure .fig3-flat').length === 2);
  });
});

ui('the smallest window (1040×660) holds every page, in Polish and in English – and nothing Polish is left on the English ones', async () => {
  for (const lang of ['pl', 'en']) {
    await withLauncher({ width: 1040, height: 660, lang }, async ({ page, until }) => {
      await page.evaluate(() => window.__plus(true));
      for (const id of ['skin', 'season', 'shop', 'catalog', 'money', 'reforge']) {
        await page.evaluate((to) => HS.go(to), id);
        await until((to) => HS.nav.current() === to && !document.querySelector('#view .skeleton') && document.querySelector('#view .dock:not([hidden]), #view .shop-items, #view .shop-money'), id);
        await page.waitForTimeout(350);
        await translated(page);
        await fits(page, `${id} (${lang})`);
        // the dock and what stands over it are inside the window
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#view .dock, #view .wd-panel, #view .shop-panel, #view .shop-side')].filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < 90); }).map((el) => el.className)), [], `${id} (${lang})`);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/maly-${lang}-${id}.png` });
        if (lang === 'en') {
          const polish = await page.evaluate(() => {
            const out = [];
            const walk = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const el = walk.currentNode.parentElement;
              if (/[ąćęłńóśźż]/i.test(walk.currentNode.nodeValue) && el.offsetParent && !el.closest('[data-no-i18n]')) out.push(walk.currentNode.nodeValue.trim());
            }
            return [...new Set(out)];
          });
          assert.deepEqual(polish, [], id);
        }
      }
      if (lang === 'en') {
        await page.evaluate(() => window.__season('before'));
        await page.evaluate(() => HS.go('season'));
        // (the owner sets when a season starts: midnight in Poland is said in a word, any other moment with its hour)
        await until(() => /How does it work\?/.test(document.querySelector('.sn-dock')?.innerText ?? '') && /Starts on \d+ \p{L}+ \d{4} at \d\d:\d\d/u.test(document.querySelector('.sn-text')?.innerText ?? ''));
        await page.evaluate(() => (window.__season({ mode: 'before', from: Date.UTC(2031, 0, 31, 23) }), HS.go('home'), HS.go('season')));
        await until(() => /Starts on 1 February 2031 at midnight/.test(document.querySelector('.sn-text')?.innerText ?? ''));
      }
    });
  }
});

ui('Sklep: the price that changed while the window was open – the window shows the new one and says so, the website is asked with the price on the button, nothing dearer is taken', async () => {
  const patch = () => {
    const buy = window.hs.hammers.buy;
    window.__asked = [];
    window.hs.hammers.buy = (key, price) => (window.__asked.push([key, price]), buy(key, price));
  };
  await withLauncher({ patch }, async ({ page, until }) => {
    const KEY = 'wings/butterfly';
    await page.evaluate(() => (window.__plus(true), HS.shopUi.load()));
    await until((key) => HS.shopUi.entryOf(key)?.plusOff, KEY); // (with Hammer+ it costs less)
    await page.evaluate((key) => void HS.shopUi.itemDialog(key), KEY);
    await page.locator('.modal .shop-buy-foot .btn.primary').waitFor();
    const price = () => page.evaluate(() => Number(document.querySelector('.modal .shop-buy-foot .btn.primary:last-child .hm-amt').textContent.replace(/\D/g, '')));
    const first = await price();
    assert.equal(await page.locator('.shop-buy-line.moved').count(), 0);
    // Hammer+ ran out: its discount goes with it
    await page.evaluate(() => (window.__plus(false), window.__wallet({})));
    await page.locator('.shop-buy-line.moved').waitFor();
    const second = await price();
    assert.ok(second > first, `${first} → ${second}`);
    assert.match((await page.locator('.shop-buy-line.moved').textContent()).replace(/\s/g, ''), new RegExp(`Cenasięzmieniła${first}.*${second}`));
    // the wallet changed, the price did not: nothing is drawn anew (the thing being tried on does not start again)
    await page.evaluate(() => (document.querySelector('.modal .shop-buy-info').dataset.same = '1', window.__wallet({ hammers: 5000 })));
    assert.equal(await page.locator('.modal .shop-buy-info[data-same]').count(), 1);
    // dearer on the website only (this window has not heard of it): refused with the price that was on the button
    await page.evaluate(async (key) => {
      const state = window.hs.hammers.state;
      window.__dearer = true;
      const real = window.hs.hammers.buy;
      window.hs.hammers.buy = async (k, p) => {
        if (!window.__dearer) return real(k, p);
        window.__asked.push([k, p]);
        // (as src/main/hammers.js: refused with 409, the Sklep is loaded anew and the window hears of it)
        const st = await state();
        st.catalogue = st.catalogue.map((e) => (e.key === key ? { ...e, price: e.price + 200 } : e));
        window.__emit('hammers:update', st);
        throw new Error(`Cena się zmieniła – teraz to ${st.catalogue.find((e) => e.key === key).price} młotków. Sprawdź i kup jeszcze raz.`);
      };
    }, KEY);
    await page.locator('.modal .shop-buy-foot .btn.primary:last-child').click();
    await until((want) => document.querySelector('.modal .shop-buy-foot .btn.primary:last-child .hm-amt')?.textContent.replace(/\D/g, '') === String(want), second + 200);
    assert.deepEqual(await page.evaluate(() => window.__asked.at(-1)), [KEY, second], 'asked with the price the player saw');
    assert.match(await page.locator('.toast.err').last().textContent(), /Cena się zmieniła/);
    assert.equal(await page.locator('.shop-buy-line.moved s').textContent(), String(second));
    await page.evaluate(() => ((window.__dearer = false), window.__wallet({})));
    await until((want) => document.querySelector('.modal .shop-buy-foot .btn.primary:last-child .hm-amt')?.textContent.replace(/\D/g, '') === String(want), second);
    await page.locator('.modal .shop-buy-foot .btn.primary:last-child').click();
    await until(() => document.querySelector('.modal .shop-buy-own b')?.textContent === 'Kupione!');
    assert.deepEqual(await page.evaluate(() => window.__asked.at(-1)), [KEY, second]);
  });
});

ui('Sklep, small things: the whole hint in the search field, „Wspieraj twórcę” with nothing to scroll sideways, the comma of „Mam kod” stays with its link, prices that break into a line of their own', async () => {
  for (const lang of ['pl', 'en']) {
    for (const [width, height] of [[1506, 809], [1040, 660]]) {
      await withLauncher({ width, height, lang }, async ({ page }) => {
        const where = `${width}×${height} ${lang}`;
        await page.evaluate(() => HS.shopUi.openCatalog());
        await page.locator('.shop-panel .wd-search-input').waitFor();
        await translated(page);
        const field = await page.locator('.shop-panel .wd-search-input').evaluate((el) => {
          const s = getComputedStyle(el);
          const pen = document.createElement('canvas').getContext('2d');
          pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          return { room: el.offsetWidth - 2 - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), text: pen.measureText(el.placeholder).width, hint: el.placeholder };
        });
        assert.ok(field.room >= field.text, `${where}: „${field.hint}” is cut (${JSON.stringify(field)})`);
        await page.evaluate(() => HS.go('shop'));
        await page.locator('.support-btn').click();
        await page.locator('.support-dlg').waitFor();
        assert.deepEqual(await page.evaluate(() => { const b = document.querySelector('.modal-body'); return b.scrollWidth - b.clientWidth; }), 0, where);
        await page.keyboard.press('Escape');
        await page.evaluate(() => HS.go('money'));
        await page.locator('.sm-mycode-hint').waitFor();
        await translated(page);
        const hint = await page.evaluate(() => { const el = document.querySelector('.sm-mycode-hint'); return [el.textContent.replace(/\s+/g, ' '), getComputedStyle(el.querySelector('.stick')).whiteSpace, el.querySelector('.stick').textContent.endsWith(',')]; });
        assert.match(hint[0], lang === 'pl' ? /wpiszesz w Szafa → „Mam kod”, a kod twórcy – w okienku/ : /goes in Wardrobe → “I have a code”, and a creator code – in the window/);
        assert.deepEqual(hint.slice(1), ['nowrap', true]);
      });
    }
  }
});

/* One Chromium for the whole file; every test has a window (and a fake launcher) of its own. */
test.describe('what a player wears and buys, in Chromium', { concurrency: 3 }, () => {
  test.before(async () => {
    if (available) browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  });
  test.after(async () => {
    await browser?.close();
    await flat?.close();
  });
  for (const [name, walk] of walks) test(name, { skip }, walk);
});
