'use strict';

/* „Skaner modów” (views/modscan.js) and „Test internetu” (views/nettest.js) in Chromium on the fake launcher of scripts/preview.js: what they say, what their
   buttons do, the question before a start with a dangerous file, both in Polish and English, nothing wider than its window. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let chromium = null;
let mock = null;
let PAGE = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
  available = fs.existsSync(chromium.executablePath());
} catch {
  // a machine without Playwright runs every other test
}
const skip = available ? false : 'Chromium (Playwright) is not installed here – npx playwright install chromium';
const asset = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', file), 'utf8'));
const DICTIONARY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));

const file = (name, verdict, more = {}) => ({ file: `${name}.jar`, enabled: true, title: name, version: '1.0', icon: null, verdict, signs: [], like: null, known: null, allowed: false, ...more });
const answer = (items, offline = false) => ({ at: 1, offline, items, counts: Object.fromEntries(['danger', 'changed', 'unknown', 'unchecked', 'known', 'ours'].map((v) => [v, items.filter((i) => i.verdict === v).length])) });
const THIEF = file('Super FPS Boost', 'danger', { signs: [{ id: 'tokens', level: 'danger', where: 'a.class' }, { id: 'webhook', level: 'note', where: 'b.class' }] });

let browser = null;
async function withLauncher({ width = 1366, height = 768, lang = 'pl' } = {}, walk) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript(([capes, cosmetics, itemskins, styles]) => Object.assign(window, { __capes: capes, __cosmetics: cosmetics, __itemskins: itemskins, __styles: styles, __netPace: 20 }), [asset('capes/capes.json'), asset('cosmetics/cosmetics.json'), asset('itemskins/itemskins.json').items, asset('styles/styles.json')]);
    await page.addInitScript(mock);
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    await page.goto(PAGE, { timeout: 40_000 });
    await page.waitForSelector('#app:not(.booting)');
    const wide = () => page.evaluate(() => [...document.querySelectorAll('.modal,.modal *')].filter((el) => el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1).map((el) => el.className).concat([...document.querySelectorAll('.modal-body')].filter((b) => b.scrollWidth > b.clientWidth + 1).map(() => 'modal-body')));
    await walk({ page, wide });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}
const polish = (page) => page.evaluate(() => {
  const out = [];
  const walk = document.createTreeWalker(document.querySelector('.modal'), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) if (/[ąćęłńóśźż]/i.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest('[data-no-i18n]')) out.push(walk.currentNode.data);
  return out;
});

/** (a busy machine translates a moment later) */
async function noPolish(page) {
  let left = [];
  for (let i = 0; i < 30; i += 1) {
    left = await polish(page);
    if (!left.length) break;
    await page.waitForTimeout(100);
  }
  return left;
}

const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

ui('Mody → „Skanuj mody”: what is worth a look first, the checked ones folded; the wrong file replaced or switched off', async () => {
  await withLauncher({}, async ({ page, wide }) => {
    await page.evaluate(() => (HS.modsUi.open('installed'), HS.go('mods')));
    await page.locator('#view [data-act="modscan"]').click();
    await page.locator('.ms-row.changed').waitFor();
    assert.equal(await page.locator('.ms-head h3').textContent(), 'Jeden mod nie zgadza się z Modrinth');
    assert.deepEqual(await page.locator('.ms-row').evaluateAll((l) => l.map((x) => x.dataset.file)), ['Zoomify-2.14.2-modified.jar', 'moj-mod-1.0.jar']);
    assert.deepEqual(await wide(), []);
    await page.locator('.ms-more').click();
    assert.equal(await page.locator('.ms-good .ms-row').count(), 6);
    await page.locator('.ms-row.changed .btn.primary').click();
    await page.locator('#toasts .toast', { hasText: '„Zoomify” jest teraz prosto z Modrinth' }).waitFor();
    await page.locator('.ms-row.unknown .btn').click();
    await page.locator('.ms-row.unknown.off').waitFor().catch(() => null);
    assert.deepEqual(await page.evaluate(() => window.__modscanned), [['replace', 'Zoomify-2.14.2-modified.jar'], ['off', 'moj-mod-1.0.jar']]);
  });
});

ui('every answer has its own words: danger, all known, offline, no mods', async () => {
  await withLauncher({ width: 1040, height: 660 }, async ({ page, wide }) => {
    const show = async (res) => {
      await page.evaluate((r) => ((window.__modscan = r), HS.modScanUi.open()), res);
      await page.locator('.ms-head:not(.busy)').waitFor();
      const said = [await page.locator('.ms-head').getAttribute('class'), await page.locator('.ms-head h3').textContent()];
      assert.deepEqual(await wide(), []);
      const signs = await page.locator('.ms-sign').allTextContents();
      await page.keyboard.press('Escape');
      return [...said, signs.length];
    };
    assert.deepEqual(await show(answer([THIEF, file('A', 'unknown'), file('B', 'known')])), ['ms-head bad', 'Jeden plik wygląda na niebezpieczny', 1]);
    assert.deepEqual(await show(answer([file('A', 'known'), file('Hammer Client', 'ours')])), ['ms-head ok', 'Wszystkie mody są znane', 0]);
    assert.deepEqual(await show(answer([file('A', 'unchecked'), file('B', 'known')], true)), ['ms-head idle', 'Brak połączenia z Modrinth', 0]);
    assert.deepEqual(await show(answer([file('A', 'unknown', { signs: [{ id: 'program', level: 'note', where: 'x.exe' }] }), file('B', 'unknown')])), ['ms-head idle', 'Pliki, których nikt nie zna: 2', 1]);
    assert.deepEqual(await show(answer([])), ['ms-head idle', 'W tej instancji nie ma modów', 0]);
  });
});

ui('before a start: a dangerous file is asked about – switch off and play, do not start, play anyway; without one nobody is asked', async () => {
  await withLauncher({}, async ({ page }) => {
    const risk = [{ file: THIEF.file, title: THIEF.title, signs: [THIEF.signs[0]] }];
    const running = () => page.evaluate(() => HS.state.running.get(HS.state.instance.id) ?? null);
    const play = (r) => page.evaluate((x) => ((window.__risk = x), (window.__modscanned = []), void HS.play(HS.state.instance.id)), r);
    await play(risk);
    await page.locator('.ms-ask').waitFor();
    assert.match(await page.locator('.ms-ask').textContent(), /Discord i przeglądarka trzymają/);
    await page.locator('[data-act="stay"]').click();
    await page.waitForFunction(() => !HS.state.running.size);
    assert.deepEqual(await page.evaluate(() => window.__modscanned), []);
    // the keyboard stands on the safe answer
    await play(risk);
    await page.waitForFunction(() => document.activeElement?.dataset.act === 'off');
    await page.keyboard.press('Enter');
    await page.locator('.ms-ask').waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.__modscanned), [['off', THIEF.file]]);
    assert.equal(await running(), 'preparing', 'and the game goes on');
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
    await play(risk);
    await page.locator('[data-act="anyway"]').click();
    await page.locator('.ms-ask').waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.__modscanned), [['allow', THIEF.file]]);
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
    await play(risk);
    await page.locator('.ms-ask').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !HS.state.running.size);
    await play([]);
    await page.waitForTimeout(200);
    assert.deepEqual([await page.locator('.ms-ask').count(), await running()], [0, 'preparing']);
  });
});

ui('a jar that appears by itself: one word about it, and the way to the scanner', async () => {
  await withLauncher({}, async ({ page }) => {
    await page.evaluate((i) => window.__emit('modscan:found', { instanceId: HS.state.instance.id, name: 'Hammer', items: [i] }), THIEF);
    await page.locator('#toasts .toast.err', { hasText: 'wygląda na niebezpieczny plik' }).locator('.btn').click();
    await page.locator('.ms-head').waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate((i) => window.__emit('modscan:found', { instanceId: HS.state.instance.id, name: 'Hammer', items: [i, i] }), file('Od kolegi', 'unknown'));
    await page.locator('#toasts .toast.info', { hasText: 'nie ma go na Modrinth (i jeszcze 1)' }).waitFor();
  });
});

ui('„Test internetu”: from Serwery, from Więcej FPS and from Szukaj – the way lights up, one sentence, what to do, the numbers', async () => {
  await withLauncher({ width: 1040, height: 660 }, async ({ page, wide }) => {
    await page.evaluate(() => HS.go('servers'));
    await page.locator('#view [data-act="nettest"]').click();
    await page.locator('.nt-table').waitFor();
    assert.equal(await page.locator('.nt-head h3').textContent(), 'Laguje Twoje Wi-Fi');
    assert.equal(await page.locator('.nt-tip').count(), 3);
    assert.match(await page.locator('[data-node="router"]').getAttribute('class'), /bad/);
    assert.equal(await page.locator('.nt-row').count(), 9);
    assert.deepEqual(await wide(), []);
    await page.locator('.modal-foot .btn', { hasText: 'Kopiuj wynik' }).click();
    const copied = await page.evaluate(() => window.__clipboard);
    assert.match(copied, /^Test internetu: Laguje Twoje Wi-Fi\nPołączenie: Wi-Fi 2,4 GHz · sygnał 47%\n/);
    assert.ok(!/a\.pl|hypixel\.net/.test(copied), 'no address in what is pasted for others to read');
    // once more, with another result
    await page.evaluate(() => (window.__net = { at: 1, link: { kind: 'cable', signal: null, band: null, vpn: false, hotspot: false, known: true }, router: { ms: 0.5, jitter: 0.1, loss: 0, worst: 1, sent: 10 }, internet: { ms: 12, jitter: 1, loss: 0, worst: 14, sent: 10, ok: true }, dns: { ms: 9, failed: 0, asked: 3 }, speed: null, servers: [], computer: { cpu: 0.1, freeMb: 9000, totalMb: 16000 } }));
    await page.locator('.modal-foot .btn', { hasText: 'Sprawdź jeszcze raz' }).click();
    await page.locator('.nt-head.ok', { hasText: 'Wszystko gra' }).waitFor();
    await page.keyboard.press('Escape');
    await page.evaluate(() => (HS.optimizeUi.open('fps'), HS.go('optimize')));
    await page.locator('.nt-card [data-act="nettest"]').waitFor();
    await page.keyboard.press('Control+k');
    await page.locator('.pal-input').fill('laguje wifi');
    await page.locator('.pal-row', { hasText: 'Test internetu' }).first().click();
    await page.locator('.nt-table').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.locator('.pal-input').fill('skaner modow');
    await page.locator('.pal-row', { hasText: 'Skanuj mody' }).first().click();
    await page.locator('.ms-head').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.locator('.pal-input').fill('montaz tiktok');
    await page.locator('.pal-row', { hasText: 'Klipy' }).first().click();
    await page.waitForFunction(() => HS.nav.current() === 'gallery');
  });
});

ui('closed in the middle of a test: nothing is drawn into a window that is gone', async () => {
  await withLauncher({}, async ({ page }) => {
    await page.evaluate(() => ((window.__netPace = 150), HS.netTestUi.open()));
    await page.locator('.nt-head.busy').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('.nt').count(), 0);
  });
});

ui('in English no Polish is left', async () => {
  await withLauncher({ lang: 'en' }, async ({ page }) => {
    await page.evaluate((r) => ((window.__modscan = r), HS.modScanUi.open()), answer([THIEF, file('Zoomify', 'changed', { like: { id: 'z', title: 'Zoomify', slug: 'zoomify' } }), file('Mine', 'unknown', { signs: [{ id: 'program', level: 'note', where: 'x' }, { id: 'webhook', level: 'note', where: 'x' }] }), file('A', 'unchecked'), file('B', 'known')]));
    await page.locator('.ms-row.danger').waitFor();
    assert.deepEqual(await noPolish(page), []);
    await page.keyboard.press('Escape');
    // every situation of the judge
    const nets = await page.evaluate(() => {
      const way = (ms, jitter = 1, loss = 0) => ({ ms, jitter, loss, worst: ms, sent: 10 });
      const good = { at: 1, link: { kind: 'wifi', signal: 88, band: '5', vpn: false, hotspot: false, known: true }, router: way(2), internet: { ...way(15), ok: true }, dns: { ms: 14, failed: 0, asked: 3 }, speed: { mbps: 120, loaded: 30 }, servers: [], computer: { cpu: 0.2, freeMb: 6000, totalMb: 16000 } };
      const s = (ms, j, loss) => [{ name: 'Hypixel', own: true, online: true, ...way(ms, j, loss) }];
      return [good, { ...good, router: way(9, 40, 0.2), link: { ...good.link, signal: 30, band: '2.4' } }, { ...good, link: { ...good.link, kind: 'cable' }, router: way(1, 40) }, { ...good, link: { ...good.link, hotspot: true }, router: way(1, 40) }, { ...good, internet: { ...way(60, 50, 0.2), ok: true } }, { ...good, internet: { ...way(200, 2), ok: true } }, { ...good, link: { ...good.link, vpn: true }, internet: { ...way(200, 2), ok: true } }, { ...good, internet: { ...way(0), ok: false }, dns: { ms: null, failed: 3, asked: 3 } }, { ...good, router: null, internet: { ...way(0), ok: false } }, { ...good, router: null, link: { ...good.link, signal: 30 }, internet: { ...way(60, 50, 0.2), ok: true } }, { ...good, computer: { cpu: 0.99, freeMb: 6000, totalMb: 1 } }, { ...good, computer: { cpu: 0.2, freeMb: 200, totalMb: 1 } }, { ...good, servers: s(90, 90, 0.4) }, { ...good, servers: s(200, 2, 0) }, { ...good, dns: { ms: 900, failed: 0, asked: 3 } }, { ...good, speed: { mbps: 50, loaded: 400 } }, { ...good, speed: { mbps: 1, loaded: 40 } }, { ...good, link: { ...good.link, signal: 30 } }, { ...good, computer: { cpu: 0.85, freeMb: 6000, totalMb: 1 } }];
    });
    await page.evaluate(() => (window.__netPace = 1));
    for (const net of nets) {
      await page.evaluate((n) => ((window.__net = n), HS.netTestUi.open()), net);
      await page.locator('.nt-table').waitFor();
      assert.deepEqual(await noPolish(page), [], await page.locator('.nt-head h3').textContent());
      await page.keyboard.press('Escape');
    }
  });
});

test('the scanner and the internet test in Chromium', { skip, timeout: 420_000 }, async (t) => {
  browser = await chromium.launch();
  try {
    for (const [name, walk] of walks) await t.test(name, walk);
  } finally {
    await browser.close();
  }
});
