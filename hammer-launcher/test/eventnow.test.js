'use strict';

/* „Wydarzenia” in the launcher: the website's answer checked field by field, the mission's minutes from the season's clock (src/main/eventnow.js)
   and the plate on Graj (src/renderer/views/event.js) at the sizes of real screens. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createEventNow, clean } = require('../src/main/eventnow');

const T = 1.8e12;
const PLAY = { id: 'aabbccdd11', kind: 'play', title: 'Misja: zagraj 30 minut', text: '', from: T - 1000, until: T + 5e6, minutes: 30, reward: { hammers: 100 }, me: { minutes: 4, done: false } };

test('the answer: an event, what comes next – nonsense is dropped', () => {
  assert.equal(clean(null), null);
  assert.equal(clean({ ok: true }), null);
  assert.deepEqual(clean({ now: T, event: null, next: { kind: 'season', title: 'Sezon 2', from: T + 9e6 } }), { event: null, next: { kind: 'season', title: 'Sezon 2', from: T + 9e6 }, time: T });
  const e = clean({ now: T, event: { ...PLAY, title: 'Misja\n<b>', reward: { hammers: 100, xp: -4, double: 1 }, me: { minutes: 99, done: 1 } }, next: { kind: 'x' } });
  assert.deepEqual([e.event.title, e.event.reward, e.event.me, e.next], ['Misja <b>', { hammers: 100 }, { minutes: 30, done: false }, null]);
  assert.equal(clean({ event: { ...PLAY, until: T - 5000 } }).event, null);
  assert.equal(clean({ event: { ...PLAY, id: '../x' } }).event, null);
});

test('the minutes come with the season’s own report; a new mission is asked for', async () => {
  const said = [];
  let asked = 0;
  let answer = { now: T, event: PLAY, next: null };
  const ev = createEventNow({ call: async (m, p) => (asked++, assert.deepEqual([m, p], ['GET', '/event']), answer), emit: (ch, p) => said.push(p.event?.me ?? null), now: () => T });
  ev.heard({ me: {} });
  await ev.refresh();
  ev.heard({ event: { id: PLAY.id, minutes: 9, done: false, need: 30 } });
  ev.heard({ event: { id: PLAY.id, minutes: 31, done: true, need: 30, hammers: 100 } });
  assert.deepEqual(said, [{ minutes: 4, done: false }, { minutes: 9, done: false }, { minutes: 30, done: true, hammers: 100 }]);
  answer = { now: T, event: { ...PLAY, id: 'ffffffffff' }, next: null };
  ev.heard({ event: { id: 'ffffffffff', minutes: 1, done: false } });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(asked, 2);
  assert.equal(ev.state().event.id, 'ffffffffff');
  // an older website: nothing, and nothing breaks
  answer = null;
  const old = createEventNow({ call: async () => { throw Object.assign(new Error('nie ma'), { status: 404 }); } });
  assert.equal(await old.refresh(), null);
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

test('the plate on Graj: in the free corner, never over the side or the dock; closed once, gone', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(mock);
    await page.goto(PAGE);
    await page.waitForFunction(() => window.HS?.eventUi && document.querySelector('.dock'));
    assert.equal(await page.locator('.ev-plate').count(), 0, 'nothing goes on: no plate');
    for (const kind of ['play', 'done', 'double', 'info']) {
      await page.evaluate((k) => window.__event(k), kind);
      await page.locator(`.ev-plate.k-${kind === 'done' ? 'play' : kind}`).waitFor();
      for (const [w, h] of [[1366, 768], [1040, 660], [1829, 983]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(120);
        const boxes = await page.evaluate(() => ['.ev-plate', '.home-side', '.dock'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
        assert.ok(boxes[0].right <= boxes[1].left - 6 && boxes[0].bottom < boxes[2].top, `${kind} at ${w}×${h}: ${JSON.stringify(boxes[0])}`);
        const wide = await page.evaluate(() => { const e = document.querySelector('.ev-plate'); return e.scrollWidth - e.clientWidth; });
        assert.ok(wide <= 1, `${kind} at ${w}: nothing sticks out`);
      }
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.waitForTimeout(500);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${kind}.png` });
    }
    await page.locator('.ev-close').click();
    await page.evaluate(() => window.__event('info'));
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.ev-plate').count(), 0, 'closed: not again for the same one');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
