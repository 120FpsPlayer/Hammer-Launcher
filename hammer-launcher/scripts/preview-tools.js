'use strict';

/**
 * The part of the preview (scripts/preview.js) for three tools: „Montaż klipów” on real little films (ffmpeg makes them; without it that part is left out),
 * „Skaner modów” and „Test internetu” – every page of them, big and in the smallest window.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { exposeClips, gameClip, hasFfmpeg } = require('./preview-clips');

const GAME = path.join(__dirname, '..', '..', 'hammershop-bot', 'web', 'public', 'assets', 'launcher', 'gra');

async function walk({ page, shot, errors }) {
  const size = page.viewportSize();
  /** Nothing sticks out of the window, nothing scrolls sideways. */
  const fits = async (where, root) => {
    const bad = await page.evaluate((sel) => [...document.querySelectorAll(`${sel} *`)].filter((el) => {
      const r = el.getBoundingClientRect();
      return el.getClientRects().length && (r.right > innerWidth + 1 || r.left < -1 || (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'auto'));
    }).map((el) => el.className?.baseVal ?? el.className).slice(0, 4), root);
    if (bad.length) errors.push(`${where}: wystaje ${bad.join(', ')}`);
  };
  const both = async (name, where, root) => {
    await shot(name);
    await fits(where, root);
    await page.setViewportSize({ width: 1040, height: 660 });
    await page.waitForTimeout(250);
    await shot(`${name}-male-okno`);
    await fits(`${where}, małe okno`, root);
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
  };

  /* ── Skaner modów ── */
  const open = (res) => page.evaluate((r) => ((window.__modscan = r), HS.modScanUi.open()), res);
  const file = (title, verdict, more = {}) => ({ file: `${title.replace(/ /g, '-')}.jar`, enabled: true, title, version: '1.0', icon: null, verdict, signs: [], like: null, known: null, allowed: false, ...more });
  const answer = (items, offline = false) => ({ at: 1, offline, items, counts: Object.fromEntries(['danger', 'changed', 'unknown', 'unchecked', 'known', 'ours'].map((v) => [v, items.filter((i) => i.verdict === v).length])) });
  const known = ['Sodium', 'Lithium', 'Fabric API', 'Mod Menu'].map((t) => file(t, 'known'));
  await open(null);
  await page.locator('.ms-head:not(.busy)').waitFor();
  await both('420-skaner-modow', 'Skaner modów', '.modal');
  await page.keyboard.press('Escape');
  const thief = file('Super FPS Boost', 'danger', { signs: [{ id: 'tokens', level: 'danger' }, { id: 'autostart', level: 'danger' }] });
  await open(answer([thief, file('Zoomify', 'changed', { like: { id: 'z', title: 'Zoomify', slug: 'zoomify' } }), file('Muzyka w grze', 'unknown', { signs: [{ id: 'program', level: 'note' }] }), ...known]));
  await page.locator('.ms-row.danger').waitFor();
  await both('421-skaner-modow-niebezpieczny', 'Skaner modów – niebezpieczny', '.modal');
  await page.keyboard.press('Escape');
  await open(answer(known));
  await page.locator('.ms-head.ok').waitFor();
  await shot('422-skaner-modow-wszystko-znane');
  await page.keyboard.press('Escape');
  await page.evaluate((r) => ((window.__risk = [r]), void HS.play(HS.state.instance.id)), thief);
  await page.locator('.ms-ask').waitFor();
  await shot('423-skaner-modow-przed-startem');
  await page.locator('[data-act="stay"]').click();
  await page.evaluate(() => ((window.__risk = []), (window.__modscan = null)));

  /* ── Test internetu ── */
  await page.evaluate(() => ((window.__netPace = 900), HS.netTestUi.open()));
  await page.waitForTimeout(2100);
  await shot('424-test-internetu-mierzy');
  await page.locator('.nt-table').waitFor();
  await both('425-test-internetu-wifi', 'Test internetu', '.modal');
  await page.keyboard.press('Escape');

  /* ── Montaż klipów ── */
  const pictures = ['klimat-golden.webp', 'efekt-piorun.webp'].map((f) => path.join(GAME, f)).filter((f) => fs.existsSync(f));
  if (!hasFfmpeg() || !pictures.length) return void console.log('– Montaż klipów: bez ffmpeg nie ma na czym');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-podglad-klipy-'));
  try {
    pictures.forEach((p, i) => gameClip(path.join(dir, `Hammer 2026-12-3${i} 18.04.12.mp4`), p));
    const { clips } = await exposeClips(page, { dir });
    await page.evaluate((list) => ((window.__clips = list), HS.openClips()), clips());
    await page.locator('.shot.clip').last().click();
    await page.waitForTimeout(600);
    await shot('426-klip');
    await page.locator('[data-act="montage"]').click();
    await page.locator('.ce-cover').waitFor({ state: 'detached' });
    await page.waitForTimeout(2500); // the small pictures along the line
    const tab = async (id) => {
      await page.locator(`.ce-tab[data-tab="${id}"]`).click();
      await page.locator(`.ce-pane.${id}`).waitFor();
    };
    await both('427-montaz-przytnij', 'Montaż – przytnij', '.ce-box');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('i');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Shift+ArrowRight');
    await tab('speed');
    await page.locator('.ce-pane.speed .btn').click();
    await page.locator('.ce-item').waitFor();
    await both('428-montaz-tempo', 'Montaż – tempo', '.ce-box');
    await tab('format');
    await page.locator('[data-format="tall"]').click();
    await both('429-montaz-pionowo', 'Montaż – format', '.ce-box');
    await tab('text');
    await page.locator('.chip.add').click();
    await page.locator('.ce-pane textarea').fill('ALE HIT!');
    await page.locator('.ce-fonts button').nth(2).click();
    await page.locator('.ce-colors button').nth(1).click();
    await page.waitForTimeout(400);
    await both('430-montaz-napisy', 'Montaż – napisy', '.ce-box');
    await tab('sound');
    await page.locator('[data-song="neon"]').click();
    await page.waitForTimeout(700);
    await page.keyboard.press(' ');
    await both('431-montaz-dzwiek', 'Montaż – dźwięk', '.ce-box');
    await page.locator('.ce-top .btn.primary').click();
    await page.waitForTimeout(1200);
    await shot('432-montaz-zapisuje');
    await page.locator('.ce-card-pic.ok').waitFor({ timeout: 120_000 });
    await page.waitForTimeout(600);
    await both('433-montaz-gotowe', 'Montaż – gotowe', '.ce-box');
    await page.evaluate(() => HS.clipEditor.close());
    await page.evaluate(() => (window.__clips = []));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { walk };
