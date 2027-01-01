'use strict';
/**
 * Renders the film frame by frame: serves this folder to headless Chromium, asks the page (render/film.html) for
 * every frame and saves it as a JPEG.
 *
 *   node render.js                     every frame → work/frames/f00000.jpg … (4 browsers in parallel)
 *   node render.js --frames=0,21,30    only these frames (→ work/stills/)
 *   node render.js --from=84 --to=168  a range
 *   node render.js --every=15          every 15th frame (a quick contact sheet: work/stills/)
 *   node render.js --cover             the cover picture → work/cover.png
 *   node render.js --film=5 …          the same for TikTok #5: render/film5.html, 1344 frames → work/frames5,
 *                                      stills → work/stills5, cover → work/cover5.png
 *   node render.js --film=6 …          TikTok #6: render/film6.html, 1248 frames → work/frames6, work/stills6, work/cover6.png
 *   node render.js --film=7 …          TikTok #7 „KONIEC NUDY”: render/film7.html, 1176 frames → work/frames7, work/stills7, work/cover7.png
 *   node render.js --film=8 …          TikTok #8 „GIVEAWAY”: render/film8.html, 1400 frames → work/frames8, work/stills8, work/cover8.png
 *   node render.js --film=9 …          TikTok #9 „TWÓJ SERWER. WSZĘDZIE.”: render/film9.html, 1404 frames → work/frames9, work/stills9, work/cover9.png
 *   node render.js --film=10 …         TikTok #10 „MAPA ŚWIATA POD M”: render/film10.html, 1352 frames → work/frames10, work/stills10, work/cover10.png
 *   node render.js --film=11 …         TikTok #11 „SMUGA ZA TOBĄ”: render/film11.html, 1288 frames → work/frames11, work/stills11, work/cover11.png
 *   node render.js --film=12 …         TikTok #12 „PRZENIEŚ SWOJE PACZKI”: render/film12.html, 1496 frames → work/frames12, work/stills12, work/cover12.png
 *   node render.js --film=13 …         TikTok #13 „ZNAJOMY WSZEDŁ DO GRY”: render/film13.html, 1188 frames → work/frames13, work/stills13, work/cover13.png
 *   node render.js --film=14 …         TikTok #14 „ZMIEŃ NIEBO”: render/film14.html, 1392 frames → work/frames14, work/stills14, work/cover14.png
 *   node render.js --film=18 …         TikTok #18 „ODPOWIADAM HEJTEROM”: render/film18.html, 1560 frames → work/frames18, work/stills18, work/cover18.png
 *                                      (#19 „KIEDY NON PREMIUM?!” 1399, #20 „WŁASNY SERWER. ZA DARMO.” 1128, #21 „JAK TY TO MASZ?!” 1248 the same way)
 *   node render.js --film=15 …         TikTok #15 „GITARA W MINECRAFCIE?!”: render/film15.html, 1344 frames → work/frames15, work/stills15, work/cover15.png
 *   node render.js --film=16 …         TikTok #16 „WEJŚCIE Z EFEKTEM”: render/film16.html, 1500 frames → work/frames16, work/stills16, work/cover16.png
 *   node render.js --film=17 …         TikTok #17 „KAŻDY KILL = EFEKT”: render/film17.html, 1408 frames → work/frames17, work/stills17, work/cover17.png
 *   node render.js --film=21 …         TikTok #21 „JAK TY TO MASZ?!”: render/film21.html, 1248 frames → work/frames21, work/stills21, work/cover21.png
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const FILM = __dirname;
const arg = (name, fallback) => (process.argv.slice(2).find((a) => a.startsWith(`--${name}=`)) ?? `=${fallback}`).split('=').slice(1).join('=');
// which film: '' = TikTok #4 (render/film.html, work/frames …), '5' = TikTok #5 (render/film5.html, work/frames5 …), '6' = TikTok #6
const WHICH = arg('film', '');
const TOTAL = { '': 1092, 5: 1344, 6: 1248, 7: 1176, 8: 1400, 9: 1404, 10: 1352, 11: 1288, 12: 1496, 13: 1188, 14: 1392, 15: 1344, 16: 1500, 17: 1408, 18: 1560, 19: 1399, 20: 1128, 21: 1248, 22: 2424, 23: 1456, 24: 1440, 25: 1440, 26: 1440, 27: 1440, 28: 1080, 29: 1344 }[WHICH];
const PAGE = `/render/film${WHICH}.html`;
const WORKERS = Number(arg('workers', 4));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.normalize(path.join(FILM, decodeURIComponent(req.url.split('?')[0])));
    if (!file.startsWith(FILM) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function clipCounts() {
  const dir = path.join(FILM, 'takes', 'clips');
  const out = {};
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const d = path.join(dir, name);
    if (fs.statSync(d).isDirectory()) out[name] = fs.readdirSync(d).filter((f) => f.endsWith('.jpg')).length;
  }
  return out;
}

async function worker(port, frames, outDir, id) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(`[${id}] page error: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !/GPU stall/.test(m.text()) && console.error(`[${id}] ${m.text()}`));
  await page.addInitScript((counts) => (window.CLIP_COUNTS = counts), clipCounts());
  if (process.argv.includes('--draft')) await page.addInitScript(() => (window.DRAFT = true)); // the 3D shots from work/story/draft (every 6th picture)
  await page.goto(`http://127.0.0.1:${port}${PAGE}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => window.ready);
  const started = Date.now();
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const data = await page.evaluate(async (n) => {
      await window.renderFrame(n);
      return window.grab(0.96);
    }, f);
    fs.writeFileSync(path.join(outDir, `f${String(f).padStart(5, '0')}.jpg`), Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    if (id === 0 && i % 20 === 19) process.stdout.write(`\r  ${Math.round(((i + 1) / frames.length) * 100)} %  (${(((Date.now() - started) / (i + 1)) / 1000).toFixed(2)} s na klatkę)`);
  }
  await browser.close();
}

async function cover(port) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(`page error: ${e.message}`));
  await page.addInitScript((counts) => (window.CLIP_COUNTS = counts), clipCounts());
  if (process.argv.includes('--draft')) await page.addInitScript(() => (window.DRAFT = true)); // the 3D shots from work/story/draft (every 6th picture)
  await page.goto(`http://127.0.0.1:${port}${PAGE}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => window.ready);
  const data = await page.evaluate(() => window.renderCover());
  const out = path.join(FILM, 'work', `cover${WHICH}.png`);
  fs.writeFileSync(out, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
  await browser.close();
  console.log(`okładka → ${out}`);
}

async function main() {
  if (process.argv.includes('--cover')) {
    const server = await serve();
    await cover(server.address().port);
    return server.close();
  }
  const list = arg('frames', '');
  const every = Number(arg('every', 0));
  let frames;
  let outDir = path.join(FILM, 'work', `frames${WHICH}`);
  if (list) {
    frames = list.split(',').map(Number);
    outDir = path.join(FILM, 'work', `stills${WHICH}`);
  } else {
    const from = Number(arg('from', 0));
    const to = Number(arg('to', TOTAL));
    frames = [];
    for (let f = from; f < to; f += every || 1) frames.push(f);
    if (every) outDir = path.join(FILM, 'work', `stills${WHICH}`);
  }
  outDir = arg('out', outDir);
  fs.mkdirSync(outDir, { recursive: true });
  const server = await serve();
  const port = server.address().port;
  const n = Math.min(WORKERS, frames.length);
  // interleaved shares: every browser walks through the film in order (the pictures it needs stay cached)
  const shares = Array.from({ length: n }, (_, k) => frames.filter((_, i) => Math.floor((i * n) / frames.length) === k));
  const started = Date.now();
  await Promise.all(shares.map((share, k) => worker(port, share, outDir, k)));
  server.close();
  console.log(`\n${frames.length} klatek w ${Math.round((Date.now() - started) / 1000)} s → ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
