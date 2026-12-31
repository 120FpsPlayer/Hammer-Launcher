'use strict';

/**
 * The pictures on the cards of #📅 wydarzenia and #🎮 szukam-ekipy (Hammer Launcher server – src/features/events.js, lfg.js), in the
 * look of the ticket banners (tools/render-ticket-banners.js draws both).
 *
 *   node tools/render-event-banners.js   → assets/banners-launcher/events/<kind>.jpg   (1200 × 270, ~50 KB each)
 */

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { W, H, html } = require('./render-ticket-banners');

const OUT = path.join(__dirname, '..', 'assets', 'banners-launcher', 'events');
// kind → [title, the line under it, the icon], the colour of its light, the small label
const KINDS = {
  board: [['WYDARZENIA', 'Misje, sezon i giveawaye – co się teraz dzieje', 'calendar-days'], '255,154,60', 'NA ŻYWO'],
  play: [['MISJA', 'Zagraj i zgarnij nagrodę', 'bullseye'], '74,214,130', 'NIESPODZIANKA'],
  double: [['PODWÓJNE XP', 'Sezon wbijasz dwa razy szybciej', 'bolt'], '176,116,255', 'NIESPODZIANKA'],
  info: [['WYDARZENIE', 'Coś się dzieje – wpadaj!', 'bullhorn'], '62,190,255', 'WŁAŚNIE TERAZ'],
  season: [['NOWY SEZON', '30 poziomów za samo granie', 'trophy'], '255,106,43', 'WYSTARTOWAŁ'],
  lfg: [['SZUKAM EKIPY', 'Znajdź ludzi do wspólnej gry', 'users'], '74,160,255', 'GRAJMY RAZEM'],
};

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  let i = 20;
  for (const [id, [words, tint, label]] of Object.entries(KINDS)) {
    await page.setContent(html(words, tint, i++, label));
    await page.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map((m) => m.decode()))));
    const right = await page.evaluate(() => Math.max(...['h1', 'p'].map((q) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect().right; })));
    if (right > W - 260) throw new Error(`${id}: the text runs into the hammer (${Math.round(right)} px)`);
    await page.screenshot({ path: path.join(OUT, `${id}.jpg`), type: 'jpeg', quality: 88 });
    console.log('ok', id, Math.round(fs.statSync(path.join(OUT, `${id}.jpg`)).size / 1024), 'KB');
  }
  await browser.close();
}
if (require.main === module) main();
module.exports = { KINDS };
