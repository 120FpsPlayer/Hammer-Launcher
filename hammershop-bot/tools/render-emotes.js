'use strict';
/*
 * The moving picture of the emotes on Funkcje (#emotki) – web/public/assets/launcher/clips/emotki.mp4 and its poster:
 *
 *     node tools/render-emotes.js
 *
 * Drawn by the launcher's own preview (hammer-launcher/src/renderer/js/emotefigure.js with the light shows of the game), frame by frame:
 * four emotes above, a band and a camp fire below. The film goes round without a seam – every emote starts and ends standing. After a
 * change to an emote run it again (about a minute; needs ffmpeg and Playwright).
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const RENDERER = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer');
const CLIPS = path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', 'clips');
const [W, H, FPS, SECONDS] = [1280, 800, 30, 9.6];
/** Which emote stands where: x, y, width, height; how often it goes round in the film. */
const CELLS = [
  ['guitar', 0, 0, 320, 400, 2], ['trumpet', 320, 0, 320, 400, 2], ['magic', 640, 0, 320, 400, 2], ['boom', 960, 0, 320, 400, 2],
  ['teamband', 0, 400, 640, 400, 1], ['teamcamp', 640, 400, 640, 400, 1],
];
/** The moment of the poster (seconds). */
const POSTER = 7.35;

(async () => {
  const file = path.join(RENDERER, `__emotes-${process.pid}.html`);
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#120e0c"><canvas id="c" width="${W}" height="${H}"></canvas><script>
window.HS = { state: {}, icon: () => document.createElement('i'), h: (sel, attrs) => { const e = document.createElement(sel.split('.')[0]); for (const [k, v] of Object.entries(attrs || {})) if (k in e) e[k] = v; else e.setAttribute(k, v); return e; } };
</script><script src="js/emoteshow.js"></script><script src="js/emotefigure.js"></script></body>`);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on('pageerror', (e) => console.error(e.message));
    await page.goto(`file://${file}`);
    const skin = `data:image/png;base64,${fs.readFileSync(path.join(RENDERER, 'assets', 'emotes', 'hammer-bot.png')).toString('base64')}`;
    const frame = (t) => page.evaluate(async ({ t, cells, W, H, seconds, skin }) => {
      const F = window.HS.emoteFigure;
      await F.load();
      const g = document.getElementById('c').getContext('2d');
      g.fillStyle = '#120d0b';
      g.fillRect(0, 0, W, H);
      for (const [id, x, y, w, h, rounds] of cells) {
        const light = g.createRadialGradient(x + w / 2, y + h * 0.62, 10, x + w / 2, y + h * 0.62, Math.max(w, h) * 0.62);
        light.addColorStop(0, '#38271c');
        light.addColorStop(1, '#130e0b');
        g.fillStyle = light;
        g.fillRect(x + 1, y + 1, w - 2, h - 2);
        const at = Math.min((t % (seconds / rounds)), F.clipOf(id).ms / 1000);
        const picture = await F.still(id, { at, whole: true, width: w, height: h, skin: { src: skin, slim: false } });
        g.save();
        g.beginPath();
        g.rect(x + 1, y + 1, w - 2, h - 2);
        g.clip();
        g.drawImage(picture, x, y, w, h);
        g.restore();
      }
      return document.getElementById('c').toDataURL('image/jpeg', 0.95).split(',')[1];
    }, { t, cells: CELLS, W, H, seconds: SECONDS, skin }).then((b) => Buffer.from(b, 'base64'));
    if (process.argv.includes('--poster')) return void fs.writeFileSync('/tmp/emotki.jpg', await frame(POSTER));
    const encoder = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '35', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(CLIPS, 'emotki.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let n = 0; n < SECONDS * FPS; n += 1) {
      const jpg = await frame(n / FPS);
      if (!encoder.stdin.write(jpg)) await new Promise((r) => encoder.stdin.once('drain', r));
    }
    encoder.stdin.end();
    await new Promise((r) => encoder.on('close', r));
    const poster = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-ss', String(POSTER), '-i', path.join(CLIPS, 'emotki.mp4'), '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', path.join(CLIPS, 'emotki-poster.webp')], { stdio: 'inherit' });
    await new Promise((r) => poster.on('close', r));
    console.log(`emotki.mp4: ${Math.round(fs.statSync(path.join(CLIPS, 'emotki.mp4')).size / 1024)} KB`);
  } finally {
    await browser.close();
    fs.rmSync(file, { force: true });
  }
})();
