'use strict';
// The drawn pictures of TikTok #22: three boring clips for the feed (own drawings).   node ui.js → work/story/ui/{a,b,c}.jpg
const path = require('node:path'), fs = require('node:fs'); const { chromium } = require('playwright'); const OUT = path.join(__dirname, '..', 'work', 'story', 'ui'); fs.mkdirSync(OUT, { recursive: true });
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1.5 });
  for (const k of ['a', 'b', 'c']) { await p.goto(`file://${__dirname}/ui.html?clip=${k}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150); await p.screenshot({ path: `${OUT}/${k}.jpg`, type: 'jpeg', quality: 92 }); } await b.close(); })();
