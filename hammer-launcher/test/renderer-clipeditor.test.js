'use strict';

/* „Montaż” (src/renderer/views/clipeditor.js, js/clipexport.js) in Chromium, on a film made for it: cut, slowed, upright, with a caption and our
   music – and the MP4 that comes out is looked at with ffprobe and ffmpeg. The launcher's own clipedit.js does the disk's part (scripts/preview-clips.js);
   the sound is packed by ffmpeg here, because Chromium on Linux has no AAC (Windows has – klipy.yml proves that half). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { tmpDir } = require('./helpers');

const ROOT = path.join(__dirname, '..');
let chromium = null;
let mock = null;
let PAGE = null;
let io = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
  io = require('../scripts/preview-clips');
  available = fs.existsSync(chromium.executablePath()) && io.hasFfmpeg();
} catch {
  // a machine without Playwright or ffmpeg runs every other test
}
const skip = available ? false : 'Chromium (Playwright) or ffmpeg is not installed here';
const asset = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', file), 'utf8'));
const DICTIONARY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));
const NAME = 'Hammer 2026-12-30 18.04.12.mp4';

let browser = null;
let sample = null;
async function withClip({ width = 1366, height = 768, lang = 'pl', pick = undefined } = {}, walk) {
  const dir = path.join(tmpDir('klipy'), 'Hammer Klipy');
  fs.mkdirSync(dir);
  fs.copyFileSync(sample, path.join(dir, NAME));
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    const { clips } = await io.exposeClips(page, { dir, pick });
    await page.addInitScript(([capes, cosmetics, itemskins, styles, list]) => Object.assign(window, { __capes: capes, __cosmetics: cosmetics, __itemskins: itemskins, __styles: styles, __clips: list }), [asset('capes/capes.json'), asset('cosmetics/cosmetics.json'), asset('itemskins/itemskins.json').items, asset('styles/styles.json'), clips()]);
    await page.addInitScript(mock);
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    await page.goto(PAGE, { timeout: 40_000 });
    await page.waitForSelector('#app:not(.booting)');
    const open = async () => {
      await page.evaluate(() => HS.openClips());
      await page.locator('.shot.clip').first().click();
      await page.locator('[data-act="montage"]').click();
      await page.locator('.ce-cover').waitFor({ state: 'detached' });
      await page.locator('.ce-pane').waitFor();
    };
    const tab = async (id) => {
      await page.locator(`.ce-tab[data-tab="${id}"]`).click();
      await page.locator(`.ce-pane.${id}`).waitFor();
    };
    const save = async () => {
      await page.locator('.ce-top .btn.primary').click();
      await page.locator('.ce-card-pic.ok').waitFor({ timeout: 90_000 });
      return path.join(dir, await page.locator('.ce-name').textContent());
    };
    await open();
    await walk({ page, dir, tab, save, open });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}

const probe = (file) => {
  const { streams } = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]).stdout);
  return { video: streams.find((s) => s.codec_type === 'video'), audio: streams.find((s) => s.codec_type === 'audio') };
};
/** One picture of the film as RGB: at(x, y) of 0–1. */
function picture(file, second, { width, height }) {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(second), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
  assert.equal(stdout.length, width * height * 3);
  return (x, y) => [...stdout.subarray((Math.floor(y * (height - 1)) * width + Math.floor(x * (width - 1))) * 3).subarray(0, 3)];
}
const loud = (file, from, to) => Number(/mean_volume: (-?[\d.]+|-inf)/.exec(spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-ss', String(from), '-t', String(to - from), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1].replace('-inf', '-99') ?? -99);
const close = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) <= by);

const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

ui('a film as it was recorded: every picture there, the colours the same, the sound where it was', async () => {
  await withClip({}, async ({ page, tab, save, dir }) => {
    await tab('format');
    await page.locator('.ce-switch .switch').click(); // without the mark
    const file = await save();
    assert.equal(path.basename(file), NAME.replace('.mp4', ' (montaż).mp4'));
    const { video, audio } = probe(file);
    assert.deepEqual([video.codec_name, video.width, video.height, Number(video.nb_read_frames), video.r_frame_rate], ['h264', 1280, 720, 180, '30/1']);
    assert.equal(audio.codec_name, 'aac');
    assert.ok(Math.abs(audio.duration - 6) < 0.08);
    const before = picture(path.join(dir, NAME), 2, { width: 1280, height: 720 });
    const after = picture(file, 2, { width: 1280, height: 720 });
    for (const at of [[0.05, 0.1], [0.95, 0.1], [0.3, 0.3], [0.5, 0.6]]) assert.ok(close(before(...at), after(...at), 14), `${at}: ${before(...at)} → ${after(...at)}`);
    assert.ok(loud(file, 0, 0.9) < -60 && loud(file, 1.2, 5) > -30, 'the tone begins after a second, as in the clip');
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.part')), []);
    await page.keyboard.press('Escape');
    await page.locator('.ce-curtain').waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('.ce-box').waitFor({ state: 'detached' });
  });
});

ui('for TikTok: a cut, a slowed moment, upright over a blurred copy, a caption moved by the mouse, our music – kept for another day', async () => {
  await withClip({ width: 1040, height: 660 }, async ({ page, tab, save, open, dir }) => {
    // from 1 s to 4 s, by the keyboard
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('i');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('o');
    await page.locator('.ce-facts .gold', { hasText: '0:03,0' }).waitFor();
    // the second from 2 to 3 at half the speed
    await tab('speed');
    for (let i = 0; i < 2; i += 1) await page.keyboard.press('Shift+ArrowLeft');
    await page.locator('.ce-pane.speed .btn').click();
    await page.locator('.ce-item').waitFor();
    assert.equal(await page.locator('.ce-bar.part').count(), 1);
    await tab('format');
    await page.locator('[data-format="tall"]').click();
    await page.locator('.ce-pane .seg button', { hasText: 'Cały na rozmytym tle' }).click();
    await page.locator('.ce-safe').waitFor();
    // a caption: written, painted yellow, pulled down
    await tab('text');
    await page.keyboard.press('Home');
    await page.locator('.chip.add').click();
    await page.locator('.ce-pane textarea').fill('ZAŻÓŁĆ!');
    await page.locator('.ce-colors button').nth(1).click();
    const cap = page.locator('.ce-cap.on:not([hidden])');
    await cap.waitFor();
    const box = await cap.boundingBox();
    const frame = await page.locator('.ce-frame').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 2, frame.y + frame.height * 0.8, { steps: 5 });
    await page.locator('.ce-mid.x').waitFor(); // it settles in the middle
    await page.mouse.up();
    await tab('sound');
    await page.locator('[data-song="kuznia"]').click();
    await page.locator('.ce-song.on[data-song="kuznia"]').waitFor();
    await page.locator('.ce-slide', { hasText: 'Zacznij muzykę od' }).waitFor();
    // nothing sticks out of a small window
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.ce-box *')].filter((el) => !el.closest('.ce-panel') && el.getClientRects().length && (el.getBoundingClientRect().right > innerWidth + 1 || el.getBoundingClientRect().bottom > innerHeight + 1)).map((el) => el.className)), []);
    assert.equal(await page.evaluate(() => { const p = document.querySelector('.ce-panel'); return p.scrollWidth - p.clientWidth; }), 0);

    const file = await save();
    const { video, audio } = probe(file);
    assert.deepEqual([video.width, video.height, Number(video.nb_read_frames)], [720, 1280, 120], '3 s and one of them twice as long: 4 s');
    assert.ok(Math.abs(audio.duration - 4) < 0.08);
    const at = picture(file, 0.8, { width: 720, height: 1280 });
    const yellow = [];
    for (let x = 0.2; x < 0.8; x += 0.004) if (close(at(x, 0.8), [255, 216, 77], 30)) yellow.push(x);
    assert.ok(yellow.length > 8, 'the caption stands where the mouse left it');
    assert.ok(close(at(0.05, 0.4), [255, 0, 0], 40), `the clip's own corner lies in the middle of the film: ${at(0.05, 0.4)}`);
    const gone = picture(file, 3.8, { width: 720, height: 1280 });
    assert.ok(!Array.from({ length: 150 }, (_, i) => gone(0.2 + i * 0.004, 0.8)).some((c) => close(c, [255, 216, 77], 30)), 'and is gone after its time');
    assert.ok(loud(file, 0, 2) > -30);

    // it is still there on another day, the clip is as it was
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('.ce-box').waitFor({ state: 'detached' });
    await page.evaluate(() => (window.__clips = window.__clips.filter((c) => !c.file.includes('montaż'))));
    await open();
    await page.locator('.ce-facts .gold', { hasText: '0:04,0' }).waitFor();
    assert.equal(await page.locator('.ce-bar.cap').textContent(), 'ZAŻÓŁĆ!');
    await page.locator('.ce-top .btn', { hasText: 'Zacznij od nowa' }).click();
    await page.locator('.ce-facts .gold', { hasText: '0:06,0' }).waitFor();
    await page.keyboard.press('Control+z');
    await page.locator('.ce-facts .gold', { hasText: '0:04,0' }).waitFor();
    assert.equal(fs.statSync(path.join(dir, NAME)).size, fs.statSync(sample).size);
  });
});

ui('given up in the middle: nothing stays; a computer without AAC is asked first; a file that is no film says so', async () => {
  await withClip({}, async ({ page, dir }) => {
    await page.locator('.ce-top .btn.primary').click();
    await page.locator('.ce-card .progress').waitFor();
    await page.locator('.ce-card .btn').click();
    await page.locator('.ce-curtain').waitFor({ state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('.ce-top .btn.primary').disabled);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f !== NAME && !f.startsWith('.')), []);
    await page.evaluate(() => (window.__noAac = true));
    await page.locator('.ce-top .btn.primary').click();
    await page.locator('.modal', { hasText: 'Film będzie bez dźwięku' }).locator('.btn.primary').click();
    await page.locator('.ce-card-pic.ok').waitFor({ timeout: 90_000 });
    const { video, audio } = probe(path.join(dir, await page.locator('.ce-name').textContent()));
    assert.ok(video && !audio);
    await page.evaluate(() => HS.clipEditor.close());
    fs.writeFileSync(path.join(dir, 'Zepsuty.mp4'), 'to nie jest film');
    await page.evaluate(() => void HS.clipEditor.open({ file: 'Zepsuty.mp4', url: 'file:///nie-ma.mp4' }));
    await page.locator('.ce-cover', { hasText: 'Tego filmu nie da się wczytać' }).waitFor();
    await page.locator('.ce-cover .btn').click();
    await page.locator('.ce-box').waitFor({ state: 'detached' });
  });
});

ui('in English no Polish is left on any of its pages', async () => {
  await withClip({ lang: 'en' }, async ({ page, tab }) => {
    const polish = () => page.evaluate(() => {
      const out = [];
      const walk = document.createTreeWalker(document.querySelector('.ce-box'), NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) if (/[ąćęłńóśźż]/i.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest('[data-no-i18n]')) out.push(walk.currentNode.data);
      for (const el of document.querySelectorAll('.ce-box [title],.ce-box [placeholder],.ce-box [aria-label]')) for (const a of ['title', 'placeholder', 'aria-label']) if (/[ąćęłńóśźż]/i.test(el.getAttribute(a) ?? '')) out.push(el.getAttribute(a));
      return out;
    });
    for (const id of ['cut', 'speed', 'format', 'text', 'sound']) {
      await tab(id);
      if (id === 'speed') await page.locator('.ce-pane.speed .btn').click();
      if (id === 'format') await page.locator('[data-format="tall"]').click();
      if (id === 'text') await page.locator('.chip.add').click();
      if (id === 'sound') await page.locator('[data-song="luz"]').click();
      await page.waitForTimeout(250);
      assert.deepEqual(await polish(), [], id);
    }
  });
});

test('the clip editor in Chromium', { skip, timeout: 420_000 }, async (t) => {
  browser = await chromium.launch();
  sample = path.join(tmpDir('klip'), 'x.mp4');
  assert.ok(io.sampleClip(sample, { b: 2 }));
  try {
    for (const [name, walk] of walks) await t.test(name, walk);
  } finally {
    await browser.close();
  }
});
