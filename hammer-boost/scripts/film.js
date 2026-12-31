'use strict';

/**
 * How the window moves, as a film: the page's own clock is turned by hand, a picture every 1/30 s, so it is smooth on any computer.
 *   node scripts/film.js film.mp4 [--part=0/3]   (a part: only its pictures, for several at once; without it all of them and the film)
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { serve, made, open } = require('./preview');

const FPS = 30;
/* when (s) → what happens */
const STORY = [
  [3.2, (p) => p.mouse.move(900, 300, { steps: 1 })],
  [4.2, (p) => p.evaluate(() => window.HB.stage.show('start', true))],
  [6.4, (p) => p.evaluate(() => window.HB.stage.show('start', false))],
  [8, (p) => p.evaluate(() => window.HB.go('games'))],
  [10.4, (p) => p.evaluate(() => window.HB.go('tweaks'))],
  [12.8, (p) => p.evaluate(() => window.HB.go('ping'))],
  [15.2, (p) => p.evaluate(() => window.HB.go('fps'))],
  [17.4, (p) => p.evaluate(() => window.HB.go('start'))],
];
const END = 20;

/** The page's clock stands until it is moved; the card says it is a real one, or the background would stand too. */
const clock = `(() => {
  let now = 1000, list = [];
  performance.now = () => now;
  window.requestAnimationFrame = (f) => list.push(f);
  window.cancelAnimationFrame = () => {};
  window.turnClock = (blind) => { window.blind = blind; now += 1000 / 30; const l = list; list = []; l.forEach((f) => f(now)); };
  const { getParameter } = WebGL2RenderingContext.prototype;
  for (const n of ['drawElements', 'drawArrays']) { const f = WebGL2RenderingContext.prototype[n]; WebGL2RenderingContext.prototype[n] = function (...a) { if (!window.blind) f.apply(this, a); }; }
  WebGL2RenderingContext.prototype.getParameter = function (n) { return n === 37446 ? 'card' : getParameter.call(this, n); };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (k, o) { return get.call(this, k, { ...o, preserveDrawingBuffer: true }); };
})()`;

(async () => {
  const [out = 'film.mp4'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const [part, of] = (process.argv.find((a) => a.startsWith('--part='))?.slice(7) ?? '0/1').split('/').map(Number);
  const dir = `${out}.frames`;
  fs.mkdirSync(dir, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const { page, errors } = await open(browser, server.url, made(), { width: 1280, height: 800, before: clock });
  await page.waitForSelector('#stage.on');
  await page.waitForFunction(() => window.HB.state.tweaks);
  await page.evaluate(() => {
    const css = new CSSStyleSheet();
    css.replaceSync('*,*:before,*:after{animation:none!important}#stage{transition:none!important}');
    document.adoptedStyleSheets = [css];
  });
  const total = END * FPS;
  const [first, last] = [Math.floor((total * part) / of), Math.floor((total * (part + 1)) / of)];
  const story = [...STORY];
  for (let i = 0; i < last; i += 1) {
    while (story.length && story[0][0] * FPS <= i) await story.shift()[1](page);
    await page.evaluate((blind) => window.turnClock(blind), i < first - 1); // (ahead of its own part nothing is painted, only time goes by)
    if (i >= first) await page.screenshot({ path: path.join(dir, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 93 });
  }
  await browser.close();
  server.close();
  if (errors.length) console.log(errors.slice(0, 5).join('\n'));
  if (of === 1) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'), '-c:v', 'libx264', '-crf', '19', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  console.log(`${last - first} obrazów`);
})();
