'use strict';

/* „Lista życzeń” (src/renderer/views/shop.js heart, views/gifting.js) and „Taniej z Twojej listy życzeń” (src/main/wishwatch.js):
   the heart on a tile and in a thing's window, the tab of the catalogue, what a friend's present window makes of it – in Chromium
   on the fake launcher of scripts/preview.js – and when the note is told. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWishWatch, words, FORGET_MS } = require('../src/main/wishwatch');
const { cleanState } = require('../src/main/hammers');

test('told once for a thing and its price, and again for a new price or a new fortnight', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wish-'));
  const file = path.join(dir, 'items', 'wishes.json');
  const said = [];
  let clock = 1e12;
  let on = true;
  const make = () => createWishWatch({ file, emit: (ch, p) => said.push([ch, p.things.map((t) => `${t.key} ${t.price}`)]), on: () => on, now: () => clock });
  let w = make();
  const state = (...cheaper) => ({ account: { id: 'acc' }, wishes: { keys: [], hidden: false, cheaper } });
  const cat = { key: 'pet/cat', name: 'Kotek', price: 560, was: 800 };
  const dog = { key: 'pet/dog', name: 'Piesek', price: 560, was: 800 };
  w.heard(state(cat));
  w.heard(state(cat, dog));
  w = make(); // the launcher was started again
  w.heard(state(cat, dog));
  assert.deepEqual(said, [['wish:cheaper', ['pet/cat 560']], ['wish:cheaper', ['pet/dog 560']]]);
  w.heard(state({ ...cat, price: 400 }));
  assert.equal(said.length, 3);
  on = false;
  w.heard(state({ ...cat, price: 300 }));
  on = true;
  clock += FORGET_MS + 1;
  w.heard(state(cat));
  assert.equal(said.length, 4);
  for (const nothing of [null, {}, { wishes: null }, { account: { id: 'x' }, wishes: {} }]) assert.equal(w.heard(nothing), null);
  assert.deepEqual(words([cat, dog]), { title: 'Taniej z Twojej listy życzeń', body: 'Kotek: 560 zamiast 800 młotków · i jeszcze 1' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the website’s answer is checked field by field; an older website has no list', () => {
  const base = { hammers: 5, catalogue: [] };
  assert.equal(cleanState(base).wishes, null);
  assert.deepEqual(cleanState({ ...base, wishes: { keys: ['pet/cat', 7, '../x', 'item/aabbccddee'], hidden: 1, cheaper: [{ key: 'pet/cat', name: 'Kotek', price: 1, was: 2 }, { key: 'pet/dog', price: 5 }, null] } }).wishes, {
    keys: ['pet/cat', 'item/aabbccddee'], hidden: false, cheaper: [{ key: 'pet/cat', name: 'Kotek', price: 1, was: 2 }],
  });
});

let chromium = null;
let mock = null;
let PAGE = null;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
} catch {
  // Playwright is a development tool
}
const skip = chromium && fs.existsSync(chromium.executablePath()) ? false : 'Chromium (Playwright) is not installed here';

test('the heart: on a tile, in the window, on the tab – and a friend’s list when giving', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(mock);
    await page.goto(PAGE);
    await page.waitForFunction(() => window.HS?.shopUi && document.querySelector('.page'));
    await page.evaluate(() => window.HS.shopUi.openCatalog('all'));
    const tile = page.locator('.shop-item[data-key="emote/magic"]');
    await tile.waitFor();
    await tile.hover();
    await tile.locator('.wish-heart').click();
    await page.locator('.shop-item[data-key="emote/magic"] .wish-heart.on').waitFor();
    assert.equal(await page.locator('.modal, .modal-box').filter({ hasText: 'Magik' }).count(), 0, 'the click on the heart opens no window');
    await page.waitForFunction(() => window.__wishes.keys.length > 0); // (the heart is lit at once, the website hears of it a moment later)
    assert.deepEqual(await page.evaluate(() => window.__wishes.keys), ['emote/magic']);
    // in the window of another thing
    await page.locator('.shop-item[data-key="emote/dj"]').click();
    await page.locator('.wish-wide').click();
    await page.locator('.wish-wide.on').waitFor();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-okno.png` });
    await page.keyboard.press('Escape');
    // the tab
    await page.locator('.shop-tab[data-tab="wish"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.shop-items .shop-item').length === 2);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-lista.png` });
    await page.locator('.shop-filter input, .shop-filter button, .shop-filter [role=switch]').first().click({ force: true });
    await page.waitForFunction(() => window.__wishes.hidden === true);
    // „Podaruj coś” beside a friend: their wishes first
    const friend = await page.evaluate(() => {
      window.__friendWishes = ['cape/gold', 'emote/dj'];
      return true;
    });
    assert.ok(friend);
    await page.evaluate(async () => {
      const list = (await window.launcher?.social?.state?.()) ?? null;
      void list;
      window.HS.giftUi.pick({ mc: 'x'.repeat(32), name: 'Alex' });
    });
    await page.locator('.gf-pick .wd-tab.on[data-tab="wish"]').waitFor();
    assert.deepEqual((await page.locator('.gf-item').evaluateAll((els) => els.map((e) => e.dataset.key))).sort(), ['cape/gold', 'emote/dj']);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-dla-znajomego.png` });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
