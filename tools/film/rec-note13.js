'use strict';
/**
 * TikTok #13 („ZNAJOMY WSZEDŁ DO GRY”): the launcher's real „Powiadomienie nad grą” (src/renderer/note.html, note.css,
 * js/note.js of work/src13/hammer-launcher – launcher 1.0.6), recorded frame by frame on the virtual clock.
 *
 * The page is opened exactly as src/main/overlaynote.js opens it: noteUrl() puts the texts in the address (title, body,
 * sound, ms) and the window is 392×108 and transparent. The texts are the ones friendnotice.js friendNote() writes for a
 * friend who opened a world for friends („<nick> gra teraz” / „Gra w świecie „<name>”. Kliknij, żeby dołączyć.”);
 * the friend is made up (Ziomek_Buduje, world „Wyspa”). The chime is not played here (sound=0) – the film's mix plays
 * the real assets/audio/notify.ogg at the frame the note appears.
 *
 *   node rec-note13.js              → takes/note13/f00000.png …  (1176×324 with alpha: the window drawn at 3×)
 *   node rec-note13.js --still      → work/probe/note13.png (the note after it settled)
 *
 * Virtual time: Playwright's clock drives the page's timers, every CSS animation (the slide-in, the shine, the glow,
 * the ping of the green dot) and the time bar (Web Animations) are paused and moved forward by hand, 1/60 s per picture.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const FILM = __dirname;
const LAUNCHER = path.join(FILM, 'work', 'src13', 'hammer-launcher');
const { noteUrl, WIDTH, HEIGHT, SHOW_MS } = require(path.join(LAUNCHER, 'src', 'main', 'overlaynote.js'));
const { friendNote } = require(path.join(LAUNCHER, 'src', 'main', 'friendnotice.js'));
const SCALE = 3;
const FRAMES = Number((process.argv.find((a) => a.startsWith('--frames=')) ?? '--frames=330').split('=')[1]);

function stepAnimations(dt) {
  const seen = (window.__vt ??= new WeakMap());
  for (const a of document.getAnimations()) {
    let t = seen.get(a);
    try {
      if (t === undefined) {
        t = 0;
        a.pause();
      } else t += dt;
      seen.set(a, t);
      const end = a.effect?.getComputedTiming().endTime;
      if (Number.isFinite(end) && t >= end) a.finish();
      else a.currentTime = t;
    } catch {
      // gone
    }
  }
}

async function main() {
  const note = friendNote([{ mc: 'a'.repeat(32), name: 'Ziomek_Buduje', place: { kind: 'world', name: 'Wyspa', domain: 'x' } }]);
  console.log('note:', JSON.stringify(note));
  const url = noteUrl(path.join(LAUNCHER, 'src', 'renderer', 'note.html'), { title: note.title, body: note.body, sound: false, ms: SHOW_MS });
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE, locale: 'pl-PL' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.clock.install({ time: new Date('2026-12-12T18:30:00+01:00') });
  await page.clock.pauseAt(new Date('2026-12-12T18:30:01+01:00'));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  if (process.argv.includes('--still')) {
    for (let t = 0; t < 1500; t += 50) {
      await page.clock.runFor(50);
      await page.evaluate(stepAnimations, 50);
    }
    const out = path.join(FILM, 'work', 'probe');
    fs.mkdirSync(out, { recursive: true });
    await page.screenshot({ path: path.join(out, 'note13.png'), omitBackground: true });
    console.log('→ work/probe/note13.png', errors.length ? errors : '');
    return browser.close();
  }
  const dir = path.join(FILM, 'takes', 'note13');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^f\d+\.png$/.test(f)) fs.unlinkSync(path.join(dir, f));
  // frame 0: the first picture the window shows (the slide-in starts)
  await page.evaluate(stepAnimations, 0);
  for (let n = 0; n < FRAMES; n++) {
    await page.screenshot({ path: path.join(dir, `f${String(n).padStart(5, '0')}.png`), omitBackground: true });
    await page.clock.runFor(n % 3 === 2 ? 16 : 17);
    await page.evaluate(stepAnimations, 1000 / 60);
  }
  fs.writeFileSync(path.join(dir, 'marks.json'), JSON.stringify({ frames: FRAMES, width: WIDTH * SCALE, height: HEIGHT * SCALE, title: note.title, body: note.body }, null, 1));
  console.log(`✓ note13: ${FRAMES} klatek${errors.length ? ` – błędy: ${errors.join(' | ')}` : ''}`);
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
