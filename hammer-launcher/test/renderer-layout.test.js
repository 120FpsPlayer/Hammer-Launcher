'use strict';

/* How the launcher is organised, in Chromium on the fake launcher of scripts/preview.js (like renderer.test.js): the
   rail with its eight places and their tabs, „Teraz” under the page, the scene behind it, the floating islands, Szukaj (the palette – Ctrl+K), the instance's own page, Ustawienia in
   categories with a search field, the order of the start screen, and the tutorial that walks through all of it.
   Needs Playwright's Chromium – without it the tests are skipped. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let chromium = null;
let mock = null;
let PAGE = null;
let openPage = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE, openPage } = require('../scripts/preview'));
  available = fs.existsSync(chromium.executablePath());
} catch {
  // Playwright is a development tool – a machine without it still runs every other test
}
const skip = available ? false : 'Chromium (Playwright) is not installed here – npx playwright install chromium';
const DICTIONARY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));
const COSMETICS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'cosmetics', 'cosmetics.json'), 'utf8'));
const CAPES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'capes', 'capes.json'), 'utf8'));
const ITEM_SKINS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'itemskins', 'itemskins.json'), 'utf8')).items;
const STYLES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8'));

let browser = null;
const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

/** The launcher's window on the fake launcher; an error in the page's console fails the test. */
async function withLauncher({ patch = null, width = 1240, height = 780, lang = 'pl', scale = 1, from = browser } = {}, walk) {
  const page = await from.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript((list) => (window.__capes = list), CAPES);
    await page.addInitScript((list) => (window.__cosmetics = list), COSMETICS);
    await page.addInitScript((list) => (window.__itemskins = list), ITEM_SKINS);
    await page.addInitScript((list) => (window.__styles = list), STYLES);
    await page.addInitScript(mock);
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    for (const fn of [patch].flat().filter(Boolean)) await page.addInitScript(fn);
    await page.goto(PAGE, { timeout: 40000 }); // (a machine busy with other things)
    await page.waitForSelector('#app:not(.booting)');
    const nav = (title, opts) => openPage(page, title, opts);
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 30000 }).then((handle) => handle.jsonValue());
    await walk({ page, nav, until });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}
/** What the fake launcher was asked to start and stop. */
const recordGames = () => {
  window.__launched = [];
  window.__stopped = [];
  window.hs.game.launch = async (id, opts) => (window.__launched.push([id, opts?.server ?? null]), new Promise(() => {}));
  window.hs.game.stop = async (id) => (window.__stopped.push(id), true);
};
const activePage = (page) => page.evaluate(() => HS.nav.current());

/* ── the rail ── */
ui('the rail: eight places, their tabs, every page under the same id as before, Ctrl+digit in the order of the places', async () => {
  await withLauncher({}, async ({ page, until }) => {
    const rail = await page.evaluate(() => [...document.querySelectorAll('#nav .nav-item')].map((b) => [b.dataset.page, b.textContent.trim().replace(/\d+$/, '')]));
    assert.deepEqual(rail, [['home', 'Graj'], ['instances', 'Instancje'], ['servers', 'Serwery'], ['friends', 'Znajomi'], ['skin', 'Szafa'], ['shop', 'Sklep'], ['optimize', 'Więcej FPS'], ['settings', 'Ustawienia']]);
    // every place opens, and its own icon is the lit one
    for (const [id] of rail) {
      await page.locator(`.nav-item[data-page="${id}"]`).click();
      // (the Sklep opens on „Sezon” – HS.views.shop.front)
      assert.equal(await activePage(page), id === 'shop' ? 'season' : id);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.nav-item.active')].map((x) => x.dataset.page)), [id]);
    }
    // the places with more than one page: tabs over the page, the open one lit; ← → walk them
    const tabs = () => page.evaluate(() => (document.getElementById('subtabs').hidden ? [] : [...document.querySelectorAll('#subtabs .subtab')].map((t) => `${t.textContent.trim().replace(/\d+$/, '')}${t.classList.contains('on') ? '*' : ''}`)));
    for (const [place, first, second, id] of [['servers', 'Serwery', 'Mój serwer', 'host'], ['friends', 'Znajomi', 'Czat', 'chat'], ['settings', 'Ustawienia', 'Konsola', 'console']]) {
      await page.locator(`.nav-item[data-page="${place}"]`).click();
      assert.deepEqual(await tabs(), [`${first}*`, second]);
      await page.locator('#subtabs .subtab', { hasText: second }).click();
      assert.equal(await activePage(page), id);
      assert.deepEqual(await tabs(), [first, `${second}*`]);
      assert.equal(await page.locator('.nav-item.active').getAttribute('data-page'), place, 'the place stays lit');
      await page.locator('#subtabs .subtab.on').focus();
      await page.keyboard.press('ArrowLeft');
      assert.equal(await activePage(page), place);
    }
    await page.locator('.nav-item[data-page="home"]').click();
    assert.deepEqual(await tabs(), [], 'a place with one page has no tabs');
    // a helper adds a tab to a place
    await page.evaluate(() => (HS.nav.addTab('skin', { id: 'a', page: 'skin', label: 'Szafa', order: 2 }), HS.nav.addTab('skin', { id: 'b', label: 'Druga', order: 1, on: () => window.__second, go: () => ((window.__second = true), HS.nav.drawTabs()) }), HS.go('skin')));
    assert.deepEqual(await tabs(), ['Druga', 'Szafa*']);
    // every page of before opens under its id – the ones that moved into the instance as its tabs
    for (const [id, tab] of [['mods', 'Mody'], ['worlds', 'Światy'], ['gallery', 'Zrzuty']]) {
      await page.evaluate((x) => HS.go(x), id);
      assert.equal(await activePage(page), id);
      assert.equal(await page.locator('.hub-tab.on').textContent(), tab);
      assert.equal(await page.locator('.nav-item.active').getAttribute('data-page'), 'instances');
      assert.deepEqual(await tabs(), [], 'the instance has tabs of its own');
    }
    // (asked for by name inside the instance's page as well: the sets of mods, not what the tab showed last)
    await page.evaluate(() => (HS.instanceUi.open(null, 'overview'), HS.modsUi.open('bundles'), HS.go('mods')));
    await page.locator('.hub-pane .seg button.on', { hasText: 'Zestawy' }).waitFor();
    // …and a tab clicked there is that page too („Wróć” leaves the instance, it does not walk its tabs)
    await page.locator('.hub-tab', { hasText: 'Światy' }).click();
    assert.equal(await activePage(page), 'worlds');
    // the keyboard: Ctrl+1 is the first place, Ctrl+6 the sixth, Ctrl+9 Czat, Ctrl+0 Konsola, Ctrl+, Ustawienia, Alt+← the page before
    for (const [key, id] of [['1', 'home'], ['6', 'shop'], ['9', 'chat'], ['0', 'console'], [',', 'settings']]) {
      await page.keyboard.press(`Control+${key}`);
      assert.equal(await activePage(page), id, `Ctrl+${key}`);
    }
    await page.keyboard.press('Alt+ArrowLeft');
    assert.equal(await activePage(page), 'console');
    await page.keyboard.press('Alt+ArrowLeft');
    assert.equal(await activePage(page), 'chat');
    // a page that is not in the rail lights the place it belongs to
    await page.evaluate(() => HS.go('plus'));
    await until(() => document.querySelector('.nav-item.active')?.dataset.page === 'shop');
  });
});

for (const [width, height] of [[1040, 660], [1240, 780], [1366, 768]]) {
  ui(`the frame fits a ${width}×${height} window – the rail, the title bar with its gold credit, also with everything running and a message over the page`, async () => {
    await withLauncher({ width, height }, async ({ page, until }) => {
      const fit = () =>
        page.evaluate(() => {
          const box = (sel) => document.querySelector(sel).getBoundingClientRect();
          const nav = document.getElementById('nav');
          const side = document.querySelector('.sidebar');
          const rows = [...nav.querySelectorAll('.nav-item')].map((el) => el.getBoundingClientRect());
          const words = [...nav.querySelectorAll('.nav-text')].filter((el) => el.scrollWidth > el.closest('.nav-item').clientWidth).map((el) => el.textContent);
          const credit = box('.tb-dev');
          const now = document.querySelector('.act-card')?.getBoundingClientRect() ?? null;
          return {
            nav: nav.scrollHeight - nav.clientHeight, side: side.scrollHeight - side.clientHeight, row: Math.round(Math.min(...rows.map((r) => r.height))), words,
            wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, bar: document.querySelector('.titlebar').scrollWidth - document.querySelector('.titlebar').clientWidth,
            credit: credit.width > 60 && credit.right < box('.tb-extra').left, buttons: box('.tb-buttons').right <= innerWidth && box('.account-chip').right <= box('.tb-buttons').left + 1,
            now: !now || (now.left >= box('.sidebar').right && now.right <= innerWidth && now.bottom <= innerHeight),
          };
        });
      const check = async (what) => {
        const m = await fit();
        assert.ok(m.nav <= 0 && m.side <= 0 && m.wide <= 0 && m.bar <= 0 && !m.words.length && m.credit && m.buttons && m.now, `${what}: ${JSON.stringify(m)}`);
        assert.ok(m.row >= 44, `${what}: a place of the rail is ${m.row} px high`);
      };
      await check('plain');
      await page.evaluate(() => (HS.state.running.set('survival', 'running'), HS.bus.emit('game')));
      await page.locator('.act-row.game').waitFor();
      await check('a game');
      await page.evaluate(() => window.__emit('task:progress', { label: 'Instalacja: Sodium', done: 3, total: 8 }));
      await page.locator('.act-row.task').waitFor();
      await check('a game and a download');
      await until(() => document.querySelectorAll('#activity .act-row').length === 2);
      // …and the player's own server beside them (Mój serwer)
      await page.evaluate(() => window.__emit('host:state', { id: 'ekipa', name: 'Survival z ekipą', state: 'running', players: [], knocking: [] }));
      await page.locator('.act-row[data-act="host"]').waitFor();
      await check('a server, a game and a download');
      // …and a message of the team over the page (Komunikat), which takes its height from everything under it
      await page.evaluate(() => window.__feed({ alert: { id: 'a_1', level: 'warning', text: 'Dziś między 22:00 a 23:30 przerwa techniczna: w tym czasie nie zadziała chmura Hammer+, polecane serwery ani aktualności. Granie działa normalnie – niczego nie musisz robić.', url: null, until: null } }));
      await page.locator('.alert-bar').waitFor();
      await check('a message, a server, a game and a download');
      // Graj keeps its big button free: nothing lies over it – not „Teraz”, not the messages in the corner
      await page.evaluate(() => (HS.toast('ok', 'Pierwsza wiadomość'), HS.toast('info', 'Druga wiadomość')));
      const over = await page.evaluate(() => {
        const go = document.querySelector('.home .play-btn').getBoundingClientRect();
        return [...document.querySelectorAll('.act-card, .toast')].filter((el) => { const r = el.getBoundingClientRect(); return r.left < go.right && r.right > go.left && r.top < go.bottom && r.bottom > go.top; }).length;
      });
      assert.equal(over, 0, 'nothing over GRAJ');
    });
  });
}

ui('„Teraz” under the page: the running game with its name, a way to its Konsola and „Zatrzymaj grę”; the download beside it', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, until }) => {
    assert.equal(await page.locator('#activity .act-card').count(), 0, 'nothing runs: nothing is shown');
    assert.equal(await page.locator('.nav-live').count(), 0);
    // a game of an instance that is not the selected one
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'running' }));
    const row = page.locator('#activity .act-row.game');
    await row.waitFor();
    assert.equal(await page.locator('#activity .act-card').getAttribute('aria-label'), 'Teraz');
    assert.match(await row.innerText(), /Survival z ekipą\s+W grze/);
    assert.equal(await page.locator('.nav-item[data-page="home"] .nav-live').count(), 1, 'the dot on Graj');
    // a download of the launcher's own: a second row, the game's row stays as it is
    await page.evaluate(() => window.__emit('task:progress', { label: 'Instalacja: Sodium', done: 3, total: 8 }));
    await page.locator('#activity .act-row.task').waitFor();
    assert.match(await page.locator('#activity .act-row.task').innerText(), /Instalacja: Sodium/);
    assert.equal(await row.count(), 1);
    // the row leads to that game's Konsola (and selects its instance)…
    await row.locator('.act-main').click();
    await until(() => HS.nav.current() === 'console');
    assert.equal(await page.evaluate(() => HS.state.instance.id), 'survival');
    assert.equal(await page.locator('#subtabs .subtab[data-page="console"] .nav-badge').innerText(), '1');
    // on Graj the dock itself speaks for the picked instance: no second row about the same game
    await page.evaluate(() => HS.go('home'));
    await until(() => document.querySelector('.home .play-btn.running') && !document.querySelector('#activity .act-row.game'));
    await page.evaluate(() => HS.go('servers'));
    await row.waitFor();
    // …and its button stops the game
    await row.locator('.act-stop').click();
    assert.deepEqual(await until(() => window.__stopped.length && window.__stopped), ['survival']);
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'exited', code: 0 }));
    await until(() => !document.querySelector('#activity .act-row.game'));
    assert.equal(await page.locator('.nav-live').count(), 0);
  });
});

ui('the account in the title bar opens its window: the accounts, Discord, „Zgłoś błąd”, the shortcuts and the version', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.locator('.account-chip').click();
    const menu = page.locator('.menu.account-menu');
    await menu.waitFor();
    const text = await menu.innerText();
    for (const what of ['HammerGracz', 'Dodaj konto', 'Zarządzaj kontami', 'Dołącz do Discorda', 'Zgłoś błąd', 'Skróty', 'Hammer Launcher v']) assert.ok(text.includes(what), what);
    const box = await menu.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 1240 && box.y + box.height <= 780, JSON.stringify(box));
    await menu.locator('.keys-link').click();
    await page.locator('.key-sheet').waitFor();
    assert.equal(await menu.count(), 0, 'the menu went away');
    await page.keyboard.press('Escape');
    await page.locator('.account-chip').click();
    await page.locator('.menu .report-link').click();
    await page.locator('.modal h2', { hasText: 'Zgłoś błąd' }).waitFor();
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    // „Zarządzaj kontami” opens that very category
    await page.locator('.account-chip').click();
    await page.locator('.menu button', { hasText: 'Zarządzaj kontami' }).click();
    await until(() => document.querySelector('.set-cat.on')?.dataset.cat === 'accounts');
    // the round button beside the search leads to the Discord too
    assert.match(await page.locator('#tb-discord').getAttribute('title'), /^Dołącz do Discorda/);
  });
});

/* ── the scene behind the pages ── */
ui('the scene: a picture of its own behind every page, „graj” where one is missing, dimmed behind pages of text, still while a game runs', async () => {
  await withLauncher({}, async ({ page, until }) => {
    const now = () => page.evaluate(() => ({ ...HS.scene.current(), lively: document.getElementById('scene').classList.contains('lively') }));
    const names = await page.evaluate(() => Object.keys(window.HS_SCENES));
    for (const id of ['home', 'instances', 'servers', 'host', 'friends', 'mods', 'worlds', 'gallery', 'skin', 'shop', 'optimize', 'settings', 'console']) {
      await page.evaluate((x) => HS.go(x), id);
      const want = await page.evaluate((x) => HS.scene.forPage(x), id);
      const seen = await now();
      assert.equal(seen.wanted, want, id);
      assert.ok(names.includes(want), `${id}: the picture „${want}” is there`);
      assert.equal(seen.name, want);
      assert.equal(seen.lively, ['home', 'instances', 'skin', 'shop'].includes(id), `${id}: dimmed or not`);
    }
    // only one picture stays on the page once the fade is over, and every file of the list is there (a missing one would be an error in the console)
    await until(() => document.querySelectorAll('.scene-pic').length === 1 && document.querySelector('.scene-pic.on')?.naturalWidth === 1920);
    await page.evaluate(() => HS.scene.show('nie-ma-takiej'));
    assert.deepEqual([(await now()).name, (await now()).wanted], ['graj', 'nie-ma-takiej']);
    assert.deepEqual(await page.evaluate(async () => Promise.all([...Object.keys(window.HS_SCENES).map((n) => `assets/scenes/${n}.webp`), ...HS.scene.ISLES.map((i) => HS.scene.isle(i))].map((src) => new Promise((done) => { const img = new Image(); img.onload = () => done(null); img.onerror = () => done(src); img.src = src; }))).then((l) => l.filter(Boolean))), [], 'every picture and island loads');
    // the figure's place follows the window
    const at = await page.evaluate(() => HS.scene.figure('graj'));
    assert.ok(at.x > 110 && at.x < 700 && at.y > 400 && at.h > 120, JSON.stringify(at));
    assert.equal(await page.evaluate(() => HS.scene.figure('konsola')), null);
    // a game: everything stands still; „Ruchome tło” off as well
    assert.equal((await now()).still, false);
    await page.evaluate(() => (HS.state.running.set('survival', 'running'), HS.bus.emit('game')));
    await until(() => HS.scene.current().still && document.getElementById('scene').classList.contains('still'));
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
    await until(() => !HS.scene.current().still);
    await page.evaluate(() => HS.state.setSettings({ themeMotion: false }));
    await until(() => HS.scene.current().still && document.getElementById('scene').classList.contains('still'));
    // „Rozmycie szkła” off: no blur anywhere
    await page.evaluate(() => HS.state.setSettings({ glassBlur: false }));
    await until(() => document.documentElement.classList.contains('no-blur') && getComputedStyle(document.querySelector('.sidebar')).backdropFilter === 'none');
  });
});

ui('the shines of the page move in the embers’ pictures: they rest between two shines, stop for a game and go on with „Ruchome tło” off', async () => {
  await withLauncher({ width: 1506, height: 809 }, async ({ page, until }) => {
    const glint = () => page.evaluate(() => document.getAnimations().filter((a) => a.animationName === 'tb-glint').map((a) => ({ state: a.playState, at: Number(a.currentTime) })));
    await until(() => document.getAnimations().some((a) => a.animationName === 'tb-glint' && a.playState === 'paused'));
    assert.equal((await glint()).length, 1);
    // (it rests for the first 62 % of its six seconds, then the light runs over the letters)
    await until(() => document.getAnimations().some((a) => a.animationName === 'tb-glint' && a.currentTime > 3720));
    const one = (await glint())[0];
    await until((was) => document.getAnimations().some((a) => a.animationName === 'tb-glint' && a.currentTime !== was), one.at);
    assert.equal((await glint())[0].state, 'paused', 'the browser itself never moves it');
    // the big button’s light is the graphics card’s own, but it too stands while it rests
    await until(() => document.getAnimations().some((a) => a.animationName === 'go-sheen' && a.playState === 'running'));
    await until(() => document.getAnimations().every((a) => a.animationName !== 'go-sheen' || (a.playState === 'paused' && Number(a.currentTime) === 0)));
    await page.evaluate(() => (HS.state.running.set('survival', 'running'), HS.bus.emit('game')));
    await until(() => HS.scene.current().still);
    const held = await glint();
    await page.waitForTimeout(400);
    assert.deepEqual(await glint(), held, 'a game runs: nothing moves');
    assert.ok(await page.evaluate(() => document.getAnimations().every((a) => a.animationName !== 'go-sheen' || a.playState === 'paused')));
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
    await page.evaluate(() => HS.state.setSettings({ themeMotion: false }));
    await until(() => HS.scene.current().still);
    await until((was) => document.getAnimations().some((a) => a.animationName === 'tb-glint' && a.currentTime !== was), (await glint())[0].at);
  });
});

/* ── Instancje ── */
ui('Instancje: every instance is a floating island – the picked one in the middle; arrows, the wheel, ← → and a click bring another one; the dock belongs to it', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, nav, until }) => {
    await nav('Instancje', { isles: true });
    const middle = () => page.evaluate(() => document.querySelector('.isle[data-at="0"] .plate b')?.textContent);
    assert.equal(await page.locator('.isle').count(), 4);
    assert.equal(await middle(), 'Hammer');
    assert.equal(await page.locator('.isle[aria-selected="true"]').count(), 1);
    // four instances on four different islands, the names say which
    assert.deepEqual(await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.isle')].map((el) => [el.dataset.id, el.dataset.isle]))), { hammershop: 'hammer', survival: 'survival', fo: await page.evaluate(() => HS.isleOf(HS.state.instances.find((i) => i.id === 'fo'))), pvp: 'pvp' });
    // → and ←: the next island comes to the middle and is the selected instance a moment later
    await page.locator('.isle-arrow.next').click();
    await until(() => document.querySelector('.isle[data-at="0"] .plate b')?.textContent === 'Survival z ekipą' && HS.state.instance.id === 'survival');
    await page.keyboard.press('ArrowLeft');
    await until(() => HS.state.instance.id === 'hammershop');
    await page.keyboard.press('ArrowLeft'); // (round: from the first to the last)
    await until(() => HS.state.instance.id === 'pvp');
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 120);
    await until(() => HS.state.instance.id === 'hammershop');
    // a neighbour clicked comes to the middle; the middle one clicked opens its page
    await page.locator('.isle[data-id="survival"] .plate').click();
    await until(() => HS.state.instance.id === 'survival');
    // the dock: how much is in it, its parts, GRAJ
    await until(() => /włączon|brak/.test(document.querySelector('.dock-tab[data-open="mods"] small')?.textContent ?? ''));
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.dock-tab b')].map((x) => x.textContent)), ['Mody', 'Światy', 'Zrzuty', 'Ustawienia']);
    await page.locator('.isle-dock .play-btn').click();
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['survival', null]]);
    await until(() => document.querySelector('.isle-dock .play-btn')?.disabled); // (being prepared)
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));
    await page.locator('.dock-tab[data-open="worlds"]').click();
    await until(() => HS.nav.current() === 'worlds' && document.querySelector('.hub-name h1')?.textContent === 'Survival z ekipą');
    await page.keyboard.press('Alt+ArrowLeft');
    await until(() => HS.nav.current() === 'instances');
    await page.locator('.isle[data-at="0"] .isle-pic').click();
    await until(() => HS.nav.current() === 'instance' || document.querySelector('.hub'));
    // everything else that was on this page: the menu of an island, the other ways to get an instance
    await nav('Instancje', { isles: true });
    await page.locator('.isle-dock .more').click();
    for (const what of ['Otwórz stronę instancji', 'Edytuj', 'Zmień wyspę', 'Otwórz folder', 'Duplikuj', 'Udostępnij', 'Napraw instancję', 'Usuń']) assert.equal(await page.locator('.menu button', { hasText: what }).count(), 1, what);
    await page.keyboard.press('Escape');
    await page.locator('.isle[data-at="0"] .plate').click({ button: 'right' });
    await page.locator('.menu button', { hasText: 'Zmień wyspę' }).click();
    // another island: saved at once, the picture changes behind the window
    await page.evaluate(() => { const update = window.hs.instances.update; window.hs.instances.update = async (id, patch) => ((window.__patch = [id, patch]), update(id, patch)); });
    await page.locator('.isle-pick [data-isle="winter"]').click();
    assert.deepEqual(await until(() => window.__patch), ['survival', { isle: 'winter' }]);
    await until(() => document.querySelector('.isle[data-id="survival"]')?.dataset.isle === 'winter');
    await page.keyboard.press('Escape');
    await page.locator('.more-ways').click();
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.menu button span')].map((x) => x.textContent)), ['Nowa instancja', 'Z kodu lub pliku', 'Z innego launchera', 'Importuj .mrpack', 'Otwórz folder instancji']);
    await page.keyboard.press('Escape');
    await page.locator('.new-inst').click();
    await page.locator('.modal h2', { hasText: 'Nowa instancja' }).waitFor();
    await page.keyboard.press('Escape');
    // the other view: every instance at once – kept for the next visit
    await page.locator('[data-view="grid"]').click();
    assert.equal(await page.locator('.inst-card:not(.new-card)').count(), 4);
    assert.equal(await page.evaluate(() => window.hs.settings.get().then((s) => s.instancesView)), 'grid');
    await page.evaluate(() => (HS.go('home'), HS.go('instances')));
    assert.equal(await page.locator('.inst-card:not(.new-card)').count(), 4);
  });
});

/* ── Szukaj ── */
ui('Szukaj: Ctrl+K and the field in the title bar open it; typing finds pages without Polish marks; Enter opens, Esc clears and closes', async () => {
  await withLauncher({}, async ({ page, until }) => {
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.pal-row')].map((r) => r.querySelector('.pal-txt b').textContent));
    const first = () => page.locator('.pal-row.on .pal-txt b').textContent();
    await page.keyboard.press('Control+k');
    await page.locator('.palette').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('pal-input')), true, 'the keyboard is in the field');
    // nothing typed: what was played last, the pages, the actions
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.pal-group')].map((g) => g.textContent)), ['Ostatnio grane', 'Strony', 'Akcje']);
    await page.locator('.pal-input').fill('opt');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Optymalizacja');
    await page.keyboard.press('Enter');
    await until(() => HS.nav.current() === 'optimize');
    assert.equal(await page.locator('.palette').count(), 0, 'closed after the choice');

    // the field in the title bar; no Polish marks needed, words in any order, a slip of a letter forgiven
    await page.locator('#tb-search').click();
    await page.locator('.palette').waitFor();
    for (const [typed, found] of [['swiaty', 'Światy'], ['skorka', 'Skórki'], ['szafa', 'Szafa'], ['battle pass', 'Sezon'], ['galeria', 'Galeria'], ['zglos blad', 'Zgłoś błąd'], ['instancja nowa', 'Nowa instancja'], ['screeny', 'Galeria'], ['tnie', 'Optymalizacja'], ['logi', 'Konsola']]) {
      await page.locator('.pal-input').fill(typed);
      await until((want) => document.querySelector('.pal-row.on .pal-txt b')?.textContent === want, found);
    }
    // a whole word before the beginning of another one: „ram” is the memory, not „bez ramki”
    await page.locator('.pal-input').fill('ram');
    await until(() => /RAM$/.test(document.querySelector('.pal-row.on .pal-txt b')?.textContent ?? ''));
    assert.ok((await rows()).some((t) => t === 'Pełny ekran bez ramki'), 'it is still there, further down');
    // ↓ ↑ walk the results, the chosen one is marked for a screen reader too
    await page.locator('.pal-input').fill('mody');
    await until(() => document.querySelectorAll('.pal-row').length > 2);
    const list = await rows();
    assert.equal(await first(), list[0]);
    await page.keyboard.press('ArrowDown');
    assert.equal(await first(), list[1]);
    assert.equal(await page.locator('.pal-row[aria-selected="true"]').count(), 1);
    await page.keyboard.press('ArrowUp');
    assert.equal(await first(), list[0]);
    // (↑ from the first goes round to the last; Home and End stay with the typed text)
    await page.keyboard.press('ArrowUp');
    assert.equal(await first(), list.at(-1));
    await page.keyboard.press('ArrowDown');
    assert.equal(await first(), list[0]);
    // nothing found: it says so
    await page.locator('.pal-input').fill('qqqzzzxx');
    await page.locator('.pal-empty').waitFor();
    assert.match(await page.locator('.pal-empty').innerText(), /Nic nie znaleziono/);
    // Esc: first the words go, then the window – and the page behind is the one it was
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.pal-input').inputValue(), '');
    assert.equal(await page.locator('.palette').count(), 1);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.palette'));
    assert.equal(await activePage(page), 'optimize');
    // Ctrl+K again closes it
    await page.keyboard.press('Control+k');
    await page.locator('.palette').waitFor();
    await page.keyboard.press('Control+k');
    await until(() => !document.querySelector('.palette'));
  });
});

ui('Szukaj: an instance opens its page (Ctrl+Enter plays it), an action runs, a setting opens its category and lights up, Tab filters', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, until }) => {
    const open = async (typed) => {
      await page.keyboard.press('Control+k');
      await page.locator('.palette').waitFor();
      if (typed) await page.locator('.pal-input').fill(typed);
    };
    // an instance: Enter → its own page
    await open('survival');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Survival z ekipą');
    assert.equal(await page.locator('.pal-row.on .pal-kind').textContent(), 'Instancja');
    assert.equal(await page.locator('.pal-row.on .pal-alt').innerText(), 'Graj');
    await page.keyboard.press('Enter');
    await until(() => HS.nav.current() === 'instance');
    assert.equal(await page.locator('.hub-name h1').textContent(), 'Survival z ekipą');
    // …Ctrl+Enter → the game starts
    await open('fabulously');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Fabulously Optimized');
    await page.keyboard.press('Control+Enter');
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['fo', null]]);
    await until(() => !document.querySelector('.palette'));

    // an action
    await open('nowa instancja');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Nowa instancja');
    assert.equal(await page.locator('.pal-row.on .pal-kind').textContent(), 'Akcja');
    await page.keyboard.press('Enter');
    await page.locator('.modal h2', { hasText: 'Nowa instancja' }).waitFor();
    // (a window is open: Ctrl+K waits)
    await page.keyboard.press('Control+k');
    assert.equal(await page.locator('.palette').count(), 0);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));

    // „Zoptymalizuj wszystko”: the page opens and its big button is pressed
    await page.evaluate(() => {
      window.__optimized = [];
      const apply = window.hs.optimizer.apply;
      window.hs.optimizer.apply = async (...args) => (window.__optimized.push(args[0]), apply(...args));
    });
    await open('zoptymalizuj');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Zoptymalizuj wszystko');
    await page.keyboard.press('Enter');
    await until(() => HS.nav.current() === 'optimize');
    assert.deepEqual(await until(() => window.__optimized.length > 0 && window.__optimized), [await page.evaluate(() => HS.state.instance.id)]);
    await page.locator('.modal').waitFor(); // (the summary of what was done)
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));

    // a single setting: its category of Ustawienia, the row lit up
    await open('pelny ekran');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Pełny ekran');
    assert.equal(await page.locator('.pal-row.on .pal-kind').textContent(), 'Ustawienie');
    assert.equal(await page.locator('.pal-row.on .pal-txt small').textContent(), 'Gra');
    await page.keyboard.press('Enter');
    await until(() => HS.nav.current() === 'settings');
    await until(() => document.querySelector('.set-row.spotlit .txt b')?.textContent.trim().startsWith('Pełny ekran'));
    assert.equal(await page.locator('.set-cat.on').textContent(), 'Gra');
    assert.equal(await page.locator('.settings > .card:not([hidden])').count(), 1);

    // Tab walks the filters: only that kind is listed
    await page.evaluate(() => HS.state.selectInstance('hammershop')); // (its servers are the ones listed)
    await open('');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.pal-filter.on').getAttribute('data-filter'), 'page');
    assert.deepEqual(await page.evaluate(() => [...new Set([...document.querySelectorAll('.pal-row .pal-kind')].map((k) => k.textContent))]), ['Strona']);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.pal-filter.on').getAttribute('data-filter'), 'instance');
    assert.equal(await page.locator('.pal-row').count(), 4);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.locator('.pal-filter.on').getAttribute('data-filter'), 'page');
    await page.locator('.pal-filter[data-filter="server"]').click();
    await until(() => document.querySelectorAll('.pal-row').length > 0 && [...document.querySelectorAll('.pal-row .pal-kind')].every((k) => k.textContent === 'Serwer'));
    await page.locator('.pal-filter[data-filter="friend"]').click();
    await until(() => document.querySelectorAll('.pal-row').length > 0 && [...document.querySelectorAll('.pal-row .pal-kind')].every((k) => k.textContent === 'Znajomy'));
    // a click beside the window closes it
    await page.mouse.click(8, 400);
    await until(() => !document.querySelector('.palette'));
  });
});

ui('Szukaj finds every setting that Ustawienia shows, and the sheet with the shortcuts opens with „?”', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Ustawienia');
    await until(() => document.querySelector('.disk-bar') && document.querySelector('.clean-row'));
    // every row on the page has an entry in the index Szukaj reads (same category, the name starts the row's name)
    const lost = await page.evaluate(() => {
      const index = HS.settingsUi.index();
      return [...document.querySelectorAll('.settings > [data-cat]')].flatMap((card) =>
        [...card.querySelectorAll('.set-row .txt b')]
          .map((b) => b.textContent.trim())
          .filter((name) => !name.startsWith('Hammer Launcher ')) // (the row with the version number)
          .filter((name) => !index.some((s) => s.cat === card.dataset.cat && name.startsWith(s.title)))
          .map((name) => `${card.dataset.cat}: ${name}`),
      );
    });
    assert.deepEqual(lost, []);
    assert.equal(await page.evaluate(() => new Set(HS.settingsUi.index().map((s) => s.cat)).size), 11);

    // „?” – not while typing
    await page.locator('.set-search input').click();
    await page.keyboard.type('?');
    assert.equal(await page.locator('.key-sheet').count(), 0);
    await page.locator('.set-search input').fill('');
    await page.locator('.page-head p').click();
    await page.keyboard.press('?');
    await page.locator('.key-sheet').waitFor();
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.key-group h3')].map((g) => g.textContent)), ['Wszędzie w launcherze', 'Strony z menu', 'W wyszukiwarce', 'W grze z Hammer Client']);
    assert.equal(await page.locator('.key-pages .key-row').count(), 10);
    await page.keyboard.press('?');
    assert.equal(await page.locator('.key-sheet').count(), 1, 'one sheet at a time');
    await page.locator('.modal-foot .btn.primary', { hasText: 'Gotowe' }).click();
    await until(() => !document.querySelector('.key-sheet'));
    // the same sheet from the account's window
    await page.locator('.account-chip').click();
    await page.locator('.keys-link').click();
    await page.locator('.key-sheet').waitFor();
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.key-sheet'));
  });
});

/* ── the instance's own page ── */
ui('an instance has a page of its own: tabs with its mods, worlds, servers, screenshots, console and settings; the name switches to another', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, nav, until }) => {
    await nav('Instancje');
    const card = page.locator('.inst-card', { hasText: 'Survival z ekipą' });
    await card.locator('.inst-open').click();
    await until(() => HS.nav.current() === 'instance');
    assert.equal(await page.locator('.hub-name h1').textContent(), 'Survival z ekipą');
    assert.equal(await page.evaluate(() => HS.state.instance.id), 'survival', 'the page shows the selected instance');
    assert.equal(await page.locator('.nav-item.active').getAttribute('data-page'), 'instances', 'lit under Instancje');
    assert.match(await page.locator('.hub-name small').textContent(), /Minecraft 1\.20\.1 · Forge/);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.hub-tab')].map((t) => t.textContent)), ['Przegląd', 'Mody', 'Światy', 'Serwery', 'Zrzuty', 'Konsola', 'Ustawienia']);
    assert.equal(await page.locator('.hub-tab.on').textContent(), 'Przegląd');
    assert.equal(await page.locator('.hub-stat').count(), 4);

    // GRAJ of this instance
    await page.locator('.hub-play').click();
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['survival', null]]);
    await page.evaluate(() => (HS.state.running.clear(), HS.bus.emit('game')));

    // the launcher's own pages inside: no second title, no second instance picker
    const inside = () =>
      page.evaluate(() => {
        const pane = document.querySelector('.hub-pane');
        const seen = (el) => Boolean(el && el.getClientRects().length);
        return { tab: pane.dataset.tab, embed: pane.classList.contains('embed'), title: seen(pane.querySelector('.page-title')), picker: seen(pane.querySelector('.instance-pick, .gallery-pick')), wide: document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth };
      });
    await page.locator('.hub-tab', { hasText: 'Mody' }).click();
    await page.locator('.hub-pane .seg button.on', { hasText: 'Zainstalowane' }).waitFor();
    assert.deepEqual(await inside(), { tab: 'mods', embed: true, title: false, picker: false, wide: 0 });
    await page.locator('.hub-tab', { hasText: 'Światy' }).click();
    await page.locator('.hub-pane[data-tab="worlds"] .world-row, .hub-pane[data-tab="worlds"] .empty').first().waitFor();
    assert.deepEqual(await inside(), { tab: 'worlds', embed: true, title: false, picker: false, wide: 0 });
    await page.locator('.hub-tab', { hasText: 'Serwery' }).click();
    await page.locator('.hub-pane[data-tab="servers"] .server-row, .hub-pane[data-tab="servers"] .empty').first().waitFor();
    assert.deepEqual(await inside(), { tab: 'servers', embed: true, title: false, picker: false, wide: 0 });
    assert.equal(await page.locator('.hub-pane .page-head .btn.primary', { hasText: 'Dodaj serwer' }).count(), 1, 'the page keeps its own actions');
    await page.locator('.hub-tab', { hasText: 'Zrzuty' }).click();
    await until(() => document.querySelector('.hub-pane .gallery-pick') !== null);
    assert.equal(await page.locator('.hub-pane .gallery-pick').inputValue(), 'survival', 'only this instance’s screenshots');
    // (this one picker stays: „Wszystkie instancje” is where the Galeria of every instance is now)
    assert.deepEqual(await inside(), { tab: 'shots', embed: true, title: false, picker: true, wide: 0 });
    await page.locator('.hub-tab', { hasText: 'Konsola' }).click();
    await page.locator('.hub-pane .console').waitFor();
    assert.deepEqual(await inside(), { tab: 'console', embed: true, title: false, picker: false, wide: 0 });

    // ← → walk the tabs
    await page.locator('.hub-tab.on').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('.hub-tab.on').textContent(), 'Ustawienia');
    // Ustawienia of the instance: every row has a line of help and does its thing
    const rows = await page.evaluate(() => [...document.querySelectorAll('.hub-settings .set-row')].map((r) => [r.querySelector('.txt b').textContent, Boolean(r.querySelector('.txt small')?.textContent.trim()), r.querySelectorAll('.ctl button').length]));
    assert.ok(rows.length >= 8, JSON.stringify(rows));
    assert.deepEqual(rows.filter((r) => !r[1] || r[2] !== 1), [], 'a name, a line of help and one button in every row');
    for (const name of ['Edytuj', 'Szybkie ustawienia gry', 'Optymalizacja', 'Otwórz folder', 'Udostępnij', 'Graj ze znajomymi', 'Duplikuj', 'Napraw instancję', 'Usuń']) assert.ok(rows.some((r) => r[0] === name), `row „${name}”`);
    await page.locator('.hub-settings .set-row', { hasText: 'Nazwa, ikona, wersja Minecrafta' }).locator('button').click();
    await page.locator('.modal h2', { hasText: 'Edytuj: Survival z ekipą' }).waitFor();
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));

    // the name at the top is the switcher: another instance, the same tab
    await page.locator('.hub-switch').click();
    await page.locator('.menu button', { hasText: 'Hammer' }).first().click();
    await until(() => document.querySelector('.hub-name h1')?.textContent === 'Hammer');
    assert.equal(await page.evaluate(() => HS.state.instance.id), 'hammershop');
    assert.equal(await page.locator('.hub-tab.on').textContent(), 'Ustawienia');
    // „…” is the same menu as on the card – without „Otwórz stronę instancji”
    await page.locator('.hub-actions .glass-btn.icon[aria-label="Więcej opcji instancji"]').click();
    await page.locator('.menu').waitFor();
    assert.equal(await page.locator('.menu button', { hasText: 'Otwórz stronę instancji' }).count(), 0);
    assert.equal(await page.locator('.menu button', { hasText: 'Napraw instancję' }).count(), 1);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.menu'));

    // the way back: the crumb, and the tab is remembered for the next visit
    await page.locator('.crumbs button.crumb').click();
    await until(() => HS.nav.current() === 'instances');
    assert.equal(await page.locator('.menu button').count(), 0);
    await page.locator('.inst-card', { hasText: 'Hammer' }).first().locator('.more').click();
    await page.locator('.menu button', { hasText: 'Otwórz stronę instancji' }).click();
    await until(() => HS.nav.current() === 'instance');
    assert.equal(await page.locator('.hub-tab.on').textContent(), 'Ustawienia');
    await page.keyboard.press('Alt+ArrowLeft');
    await until(() => HS.nav.current() === 'instances');
    // the keyboard: Enter on a card opens its page (a double click still edits – renderer.test.js)
    await page.locator('.inst-card', { hasText: 'PvP 1.8.9' }).focus();
    await page.keyboard.press('Enter');
    await until(() => HS.nav.current() === 'instance' && document.querySelector('.hub-name h1')?.textContent === 'PvP 1.8.9');
  });
});

ui('the instance’s page keeps up: a running game shows „Zatrzymaj grę”, the Konsola tab gets a dot, a removed instance leaves no page behind', async () => {
  await withLauncher({ patch: recordGames, width: 1040, height: 660 }, async ({ page, until }) => {
    await page.evaluate(() => HS.instanceUi.open('hammershop', 'overview'));
    await page.locator('.hub-play', { hasText: 'GRAJ' }).waitFor();
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running' }));
    await page.locator('.hub-play', { hasText: 'ZATRZYMAJ' }).waitFor();
    assert.equal(await page.locator('.hub-tab[data-tab="console"] .hub-tab-dot').count(), 1);
    assert.equal(await page.locator('.hub-chips .chip', { hasText: 'W grze' }).count(), 1);
    await page.locator('.hub-play').click();
    assert.deepEqual(await until(() => window.__stopped.length && window.__stopped), ['hammershop']);
    // nothing is wider than the smallest window, on any tab
    for (const tab of ['overview', 'mods', 'worlds', 'servers', 'shots', 'console', 'settings']) {
      await page.locator(`.hub-tab[data-tab="${tab}"]`).click();
      await page.locator(`.hub-pane[data-tab="${tab}"]`).waitFor();
      const wide = await page.evaluate(() => [document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]);
      assert.deepEqual(wide, [0, 0], `tab ${tab}`);
    }
    // an instance opened by name, on a tab
    await page.evaluate(() => HS.instanceUi.open('survival', 'worlds'));
    await until(() => document.querySelector('.hub-name h1')?.textContent === 'Survival z ekipą' && document.querySelector('.hub-tab.on')?.dataset.tab === 'worlds');
    // no instance left: the page says so and offers a new one
    await page.evaluate(() => {
      HS.state.instances = [];
      HS.state.settings.selectedInstance = null;
      HS.bus.emit('settings');
    });
    await page.locator('#view .empty h3', { hasText: 'Brak instancji' }).waitFor();
  });
});

/* ── Ustawienia ── */
ui('Ustawienia: eleven categories on the left, one card at a time, remembered; the search finds rows in every category and Esc gives the page back', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Ustawienia');
    const cats = await page.evaluate(() => [...document.querySelectorAll('.set-cat:not(.set-all)')].map((c) => c.textContent));
    assert.deepEqual(cats, ['Konta Microsoft', 'Gra', 'Klipy z gry', 'Java i pamięć', 'Dźwięk i powiadomienia', 'Pobieranie i pliki', 'Wygląd', 'Kopie światów i chmura', 'Miejsce na dysku', 'Aktualizacje launchera', 'O launcherze']);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.settings > .card:not([hidden]) .card-head h2')].map((x) => x.firstChild.textContent.trim()));
    assert.deepEqual(await shown(), ['Konta Microsoft']);
    // every category has its card, and only that one
    for (const name of cats) {
      await page.locator('.set-cat', { hasText: name }).click();
      assert.deepEqual(await shown(), [name]);
      assert.equal(await page.locator('.set-cat.on').textContent(), name);
      const wide = await page.evaluate(() => document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth);
      assert.equal(wide, 0, `${name}: nothing wider than the window`);
    }
    // „Wszystkie naraz” under the categories: the whole page as it was, every card one under another
    assert.equal(await page.locator('.set-cat').last().textContent(), 'Wszystkie naraz');
    await page.locator('.set-cat.set-all').click();
    assert.deepEqual(await shown(), cats);
    assert.equal(await page.locator('.set-cat.on').textContent(), 'Wszystkie naraz');
    assert.equal(await page.evaluate(() => document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth), 0);
    // (other pages can ask for it too – and for a category again)
    await page.evaluate(() => HS.settingsUi.show('java'));
    assert.deepEqual(await shown(), ['Java i pamięć']);
    await page.evaluate(() => HS.settingsUi.show('all'));
    assert.deepEqual(await shown(), cats);
    // every setting has a line that says what it does
    for (const name of cats.slice(1, 6)) {
      await page.locator('.set-cat', { hasText: name }).click();
      const bare = await page.evaluate(() => [...document.querySelectorAll('.settings > .card:not([hidden]) .set-row')].filter((r) => r.querySelector('.txt b') && !r.querySelector('.txt small')?.textContent.trim()).map((r) => r.querySelector('.txt b').textContent));
      assert.deepEqual(bare, [], `${name}: rows without a line of help`);
    }
    // the category is remembered while the launcher runs
    await page.locator('.set-cat', { hasText: 'Wygląd' }).click();
    await nav('Graj');
    await nav('Ustawienia');
    assert.deepEqual(await shown(), ['Wygląd']);

    // the search: rows of every category, the hits marked, the rest of a card dimmed
    await page.locator('.set-search input').fill('ram');
    await until(() => document.querySelector('.settings.searching .set-row.hit') !== null);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.set-row.hit .txt b')].map((b) => b.textContent)), ['Domyślna pamięć RAM']);
    assert.deepEqual(await shown(), ['Java i pamięć']);
    assert.equal(await page.locator('.set-cat .set-cat-n').textContent(), '1');
    assert.equal(await page.locator('.set-cat.on').count(), 0);
    // a word nobody sees finds a row too, and no Polish marks are needed
    await page.locator('.set-search input').fill('fullscreen');
    await until(() => document.querySelector('.set-row.hit .txt b')?.textContent === 'Pełny ekran');
    await page.locator('.set-search input').fill('jezyk');
    await until(() => [...document.querySelectorAll('.set-row.hit .txt b')].some((b) => b.textContent.startsWith('Język')));
    // a category's own name shows its whole card, nothing dimmed
    await page.locator('.set-search input').fill('dźwięk');
    await until(() => document.querySelector('.settings > .card.no-dim:not([hidden])') !== null);
    assert.ok((await shown()).includes('Dźwięk i powiadomienia'));
    // nothing found
    await page.locator('.set-search input').fill('qqqzzzxx');
    await until(() => document.querySelector('.set-none') && !document.querySelector('.set-none').hidden);
    assert.deepEqual(await shown(), []);
    await page.locator('.set-none button', { hasText: 'Wyczyść szukanie' }).click();
    assert.deepEqual(await shown(), ['Wygląd']);
    // Esc in the field clears it (and does nothing else)
    await page.locator('.set-search input').fill('motyw');
    await until(() => document.querySelector('.settings.searching') !== null);
    await page.locator('.set-search input').press('Escape');
    assert.equal(await page.locator('.set-search input').inputValue(), '');
    assert.equal(await page.locator('.settings.searching').count(), 0);
    assert.deepEqual(await shown(), ['Wygląd']);
    // a click on a category while searching leaves the search
    await page.locator('.set-search input').fill('java');
    await until(() => document.querySelector('.settings.searching') !== null);
    await page.locator('.set-cat', { hasText: 'O launcherze' }).click();
    assert.equal(await page.locator('.set-search input').inputValue(), '');
    assert.deepEqual(await shown(), ['O launcherze']);
  });
});

ui('Ustawienia keeps every setting under the name it is stored by: the switches write the same keys as before', async () => {
  const patch = () => {
    window.__saved = [];
    const set = window.hs.settings.set;
    window.hs.settings.set = async (patch) => (window.__saved.push(...Object.keys(patch)), set(patch));
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Ustawienia');
    const flip = async (cat, row) => {
      await page.locator('.set-cat', { hasText: cat }).click();
      await page.locator('.settings > .card:not([hidden]) .set-row').filter({ has: page.getByText(row, { exact: true }) }).locator('.switch').click();
    };
    await flip('Gra', 'Pełny ekran');
    await flip('Gra', 'Zamknij launcher po wyjściu z gry');
    await flip('Pobieranie i pliki', 'Sprawdzaj aktualizacje modów w tle');
    await flip('Dźwięk i powiadomienia', 'Dźwięki przycisków');
    const saved = await until(() => window.__saved.length >= 4 && window.__saved);
    // (the keys of the version before the categories: „Pełny ekran” lives inside `resolution`)
    assert.deepEqual([...new Set(saved)].sort(), ['closeOnExit', 'modUpdateCheck', 'resolution', 'uiSounds']);
    // „Pełny ekran bez ramki”: three choices; „Zawsze” brings „Pełny ekran” along, the others leave that one as it is
    const both = () =>
      page.evaluate(() => {
        const at = (t) => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent === t);
        return [at('Pełny ekran').querySelector('input').checked, at('Pełny ekran bez ramki').querySelector('select').value];
      });
    const frame = (v) => page.locator('.settings > .card:not([hidden]) .set-row').filter({ has: page.getByText('Pełny ekran bez ramki', { exact: true }) }).locator('select').selectOption(v);
    await flip('Gra', 'Pełny ekran');
    await until(() => window.__saved.length >= 5);
    assert.deepEqual(await both(), [false, 'live']);
    await frame('always');
    await until(async () => (await window.hs.settings.get()).borderless?.on === true);
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent === 'Pełny ekran').querySelector('input').checked);
    assert.deepEqual(await both(), [true, 'always']);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/bez-ramki.png` });
    await frame('never');
    await until(async () => (await window.hs.settings.get()).borderless?.never === true);
    assert.deepEqual(await both(), [true, 'never']);
    await frame('live');
    await until(async () => ((b) => b?.on === false && !b.never)((await window.hs.settings.get()).borderless));
    assert.deepEqual(await both(), [true, 'live']);
  });
});

ui('Klipy z gry: off until switched on; Galeria → „Klipy” shows the videos, one opens, plays, goes to the trash – and a new one appears by itself', async () => {
  const film = require('node:url').pathToFileURL(path.join(__dirname, 'fixtures', 'klip.webm')).href;
  await withLauncher({ patch: `window.__clips = [1, 2, 3].map((n) => ({ file: 'Hammer 2026-12-30 18.0' + n + '.00.mp4', url: ${JSON.stringify(film)}, size: 30e6 + n, takenAt: Date.now() - n * 60000 }));` }, async ({ page, nav, until }) => {
    const settings = () => page.evaluate(async () => (await window.hs.settings.get()).clips);
    // Ustawienia → „Klipy z gry”: one switch, the rest only once it is on
    await page.evaluate(() => HS.settingsUi.show('clips'));
    const card = page.locator('.clip-card');
    await card.waitFor();
    assert.equal(await card.locator('.set-row').count(), 1);
    await card.locator('input[type=checkbox]').first().evaluate((e) => e.click());
    await until(() => document.querySelectorAll('.clip-card .set-row').length === 5);
    await card.locator('select').first().selectOption('60');
    await card.locator('select').nth(1).selectOption('light');
    await until(async () => (await window.hs.settings.get()).clips.quality === 'light');
    assert.deepEqual(await settings(), { on: true, seconds: 60, quality: 'light', sound: true });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/klipy-ustawienia.png` });
    // Galeria → Klipy
    await card.getByText('Zobacz klipy').click();
    await until(() => document.querySelectorAll('.shot.clip').length === 3);
    await until(() => [...document.querySelectorAll('.clip-time')].every((t) => t.textContent === '0:02'));
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/klipy-galeria.png` });
    await page.locator('.shot.clip').first().click();
    await until(() => document.querySelector('.clip-box video')?.readyState >= 2);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/klipy-podglad.png` });
    await page.locator('.clip-box').getByText('Pokaż w folderze').click();
    await until(() => window.__clipShown === 'Hammer 2026-12-30 18.01.00.mp4');
    await page.locator('.clip-box').getByText('Usuń').click();
    await page.locator('#modal-root .overlay').getByRole('button', { name: 'Usuń' }).click();
    await until(() => document.querySelectorAll('.shot.clip').length === 2);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.clip-box'));
    // one more saved in the game while the page is open
    await page.evaluate(() => {
      window.__clips = [{ ...window.__clips[0], file: 'Hammer 2026-12-30 19.00.00.mp4', takenAt: Date.now() }, ...window.__clips];
      window.__emit('clips:new', { file: 'x', seconds: 30, why: 'key' });
    });
    await until(() => document.querySelectorAll('.shot.clip').length === 3);
    // back to the screenshots, and an instance's own pictures always open there
    await page.getByRole('button', { name: 'Zrzuty' }).last().click();
    await until(() => document.querySelectorAll('.shot:not(.clip)').length > 0 && !document.querySelector('.shot.clip'));
    await nav('Graj');
  });
});

ui('Ustawienia → Gra → „Wygląd menu w grze”: two pictures, a click picks one; what was picked in the game shows here too', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Ustawienia');
    await page.locator('.set-cat', { hasText: 'Gra' }).first().click();
    const lit = () => page.locator('.menu-tile.on').evaluateAll((all) => all.map((t) => t.dataset.menus));
    assert.deepEqual(await lit(), ['hammer'], 'never picked: the Hammer screens, as the game has them');
    await until(() => [...document.querySelectorAll('.menu-tile img')].every((i) => i.complete && i.naturalWidth > 300));
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/menu-w-grze.png` });
    await page.locator('.menu-tile', { hasText: 'Klasyczny' }).click();
    await until(() => document.querySelector('.menu-tile.on')?.dataset.menus === 'classic');
    assert.equal(await page.evaluate(async () => (await window.hs.settings.get()).gameMenus.style), 'classic');
    // the game told: single screens were switched there by hand – no picture is lit, a line says why
    await page.evaluate(async () => {
      await window.hs.settings.set({ gameMenus: { at: Date.now() + 5, style: 'own' } });
      window.__emit('menus:changed', {});
    });
    await until(() => !document.querySelector('.menu-tile.on'));
    assert.match(await page.locator('.menu-pick .hint').textContent(), /W grze masz własny zestaw/);
    // found by the words a player would type
    await page.locator('.settings-page input[type=search], input[aria-label="Szukaj ustawienia"]').first().fill('klasyczny');
    await until(() => document.querySelector('.menu-pick .set-row.hit'));
  });
});

/* ── Graj ── */
ui('Graj on a screen with Windows\' scaling: the figure is as tall as the place in the scene says, whatever the pixels, and grows with the window', async () => {
  for (const scale of [1, 1.5])
    await withLauncher({ scale }, async ({ page, until }) => {
      const measure = () =>
        page.evaluate(() => {
          // (js/figure3d.js says where the player stands: the picture itself is bigger – wings, a pet, the glow)
          const host = document.querySelector('.home-figure');
          const px = (name) => parseFloat(host.style.getPropertyValue(name));
          const top = host.getBoundingClientRect().top;
          return { want: HS.scene.figure('graj').h, feet: HS.scene.figure('graj').y, tall: 32 * px('--fig-s'), bottom: top + px('--fig-y'), top: top + px('--fig-head'), plate: document.querySelector('.home-plate').getBoundingClientRect().bottom, pixels: host.querySelector('canvas').height };
        });
      await until(() => Boolean(document.querySelector('.home-figure canvas') && document.querySelector('.home-figure').style.getPropertyValue('--fig-s')));
      const small = await measure();
      assert.ok(Math.abs(small.tall / small.want - 1) < 0.02, `${small.tall} for ${small.want} at ${scale}`);
      assert.ok(Math.abs(small.bottom - small.feet) < 3, 'the feet stand on the ground');
      assert.ok(small.plate <= small.top + small.tall * 0.12, 'the nickname is over the head');
      // the window is made much bigger: the same, and drawn again with more pixels
      await page.setViewportSize({ width: 1765, height: 965 });
      await until((was) => document.querySelector('.home-figure canvas')?.height > was, small.pixels);
      const big = await measure();
      assert.ok(big.want > small.want * 1.2 && Math.abs(big.tall / big.want - 1) < 0.02, `${big.tall} for ${big.want} at ${scale}`);
      assert.equal(await page.locator('.home-figure canvas').count(), 1);
    });
});

ui('Graj: a title and a hat the website told of after the start stand on the figure at once – and go when Hammer+ that lends the hat ends', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await until(() => document.querySelector('.home-plate b')?.textContent === 'HammerGracz' && HS.figure3d.debug().stages.some((s) => s.wears));
    assert.equal(await page.locator('.home-plate .ttl-pic, .home-plate img, .home-plate canvas').count(), 0);
    // (the main process knows more now: what is worn is asked for again)
    await page.evaluate(async () => {
      const was = await window.hs.plus.cosmetics();
      window.hs.plus.cosmetics = async () => ({ ...was, title: 'title_og', hat: 'crown' });
      window.__emit('codes:changed');
    });
    await until(() => document.querySelector('.home-plate')?.children.length === 2 && HS.figure3d.debug().stages.some((s) => s.wears?.includes('hat/crown')));
  });
});

ui('Graj: the dock with GRAJ, „Wróć do gry”, friends in a game and one card with everything else – and nothing is gone', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, until }) => {
    await page.locator('.home-friends').waitFor();
    // the page is one picture: it does not scroll, and nothing lies over anything else
    const boxes = await page.evaluate(() => {
      const view = document.getElementById('view');
      const box = (sel) => { const r = document.querySelector(`#view ${sel}`).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      return { scroll: view.scrollHeight - view.clientHeight, dock: box('.dock'), board: box('.home-board'), friends: box('.home-friends'), figure: box('.home-figure'), plate: box('.home-plate') };
    });
    assert.ok(boxes.scroll <= 0, `the page does not scroll (${boxes.scroll})`);
    assert.ok(boxes.friends[3] <= boxes.board[1] && boxes.board[3] <= boxes.dock[1], JSON.stringify(boxes));
    assert.ok(boxes.plate[3] <= boxes.figure[3] && boxes.figure[2] < boxes.board[0], 'the figure with its name stands beside the cards');
    assert.equal(await page.locator('.home-plate b').textContent(), 'HammerGracz');
    // „Nowości”: what needs the player's eye first, then Aktualności; the number says how many notes wait
    for (const sel of ['.play-bar .instance-pick', '.play-btn', '.lan-btn', '.newer-line', '.contest-line']) assert.equal(await page.locator(`#view ${sel}`).count(), 1, sel);
    await until(() => document.querySelector('[data-board="news"] .nav-badge')?.textContent === '2');
    await page.locator('.home-board .news-item').first().waitFor();
    // „Serwery” and „Więcej”
    await page.locator('[data-board="servers"]').click();
    await page.locator('.home-board .feat-strip').waitFor();
    assert.equal(await page.locator('.home-board h2', { hasText: 'Polecane serwery' }).count(), 1);
    await page.locator('[data-board="more"]').click();
    assert.equal(await page.locator('.home-board h2', { hasText: 'Hammer Client w grze' }).count(), 1);
    await page.locator('.home-board .discord-card').waitFor();
    // folded to its head with one click, and it stays folded – a tab opens it again
    await page.locator('.board-fold').click();
    assert.equal(await page.locator('.home-board.folded .board-body').isVisible(), false);
    assert.equal(await page.evaluate(() => window.hs.settings.get().then((s) => s.homeFolded)), true);
    await page.evaluate(() => (HS.go('servers'), HS.go('home')));
    assert.equal(await page.locator('.home-board.folded').count(), 1);
    await page.locator('[data-board="news"]').click();
    assert.equal(await page.locator('.home-board.folded').count(), 0);

    // „Wróć do gry”: the instances played last (the picked one is the dock itself); one click plays
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.recent')].map((b) => b.getAttribute('aria-label'))), ['Graj: Survival z ekipą', 'Graj: Fabulously Optimized', 'Graj: PvP 1.8.9']);
    // (in a narrower window the season's bar takes its place)
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('.recent[data-id="survival"]').click();
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['survival', null]]);
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'running' }));
    // (the game that was started is the picked instance now: the dock says it runs and stops it)
    await page.locator('.home .play-btn.running', { hasText: 'ZATRZYMAJ' }).waitFor();
    assert.match(await page.locator('.dock-mid').innerText(), /Gra działa/);
    assert.equal(await page.locator('.instance-pick b').textContent(), 'Survival z ekipą');
    assert.equal(await page.locator('.dock-recent').isVisible(), false, 'the line about the game has the middle of the dock to itself');
    // friends who play: a status line each and „Dołącz”
    assert.ok((await page.locator('.home-friend').count()) >= 1);
    assert.match(await page.locator('.home-friend small').first().textContent(), /^W grze/);
    assert.equal(await page.locator('.home-friend').first().locator('button', { hasText: 'Dołącz' }).count(), 1);
    // the picker leads to the instance's page and to a new one
    await page.locator('.instance-pick').click();
    await page.locator('.menu button', { hasText: 'Otwórz stronę instancji' }).click();
    await until(() => document.querySelector('.hub-name h1')?.textContent === 'Survival z ekipą');
  });
});

/* ── the keyboard ── */
ui('a part that folds stays open when its page is drawn anew in the very moment of the click – and folds again when asked', async () => {
  await withLauncher({}, async ({ page, nav }) => {
    await nav('Znajomi');
    await page.locator('details.privacy > summary').waitFor();
    await page.waitForTimeout(600); // (the page asks the website at once and draws itself a second time)
    const click = async () => {
      const box = await page.evaluate(() => {
        const head = document.querySelector('details.privacy > summary');
        head.scrollIntoView({ block: 'center' });
        const r = head.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      // news of the friends between the press and the release: the page waits for the click and is drawn anew right after it
      await page.evaluate(async () => {
        const list = await window.hs.social.friends();
        window.__oldBox = document.querySelector('details.privacy');
        HS.bus.emit('friends', list);
      });
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('details.privacy') && document.querySelector('details.privacy') !== window.__oldBox);
      await page.waitForTimeout(150); // (the browser's own word about the old one comes late)
      return page.evaluate(() => document.querySelector('details.privacy').open);
    };
    assert.equal(await click(), true, 'opened, and open after the page was drawn again');
    assert.equal(await click(), false, 'folded, and folded after it');
    assert.equal(await click(), true);
    await nav('Graj');
    await nav('Znajomi');
    await page.locator('details.privacy[open]').waitFor(); // as it was left
  });
});

ui('menus work from the keyboard: opened with Enter the first item has the focus, ↑ ↓ walk, Esc closes and gives the focus back', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.locator('.instance-pick').first().focus();
    await page.keyboard.press('Tab'); // (the keyboard is in use: the focus ring shows)
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await page.locator('.menu').waitFor();
    const focused = () => page.evaluate(() => (document.activeElement?.closest('.menu') ? [...document.querySelectorAll('.menu button')].indexOf(document.activeElement) : -1));
    assert.equal(await focused(), 0, 'the selected instance – the first item – has the focus');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 1);
    await page.keyboard.press('End');
    assert.equal(await focused(), (await page.locator('.menu button').count()) - 1);
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused(), 0, 'round again');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    assert.equal(await focused(), 0);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.menu'));
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('instance-pick')), true, 'the focus is back on the button');
    // ↓ then Enter picks an item
    await page.keyboard.press('Enter');
    await page.locator('.menu').waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await until(() => !document.querySelector('.menu'));
    assert.equal(await page.evaluate(() => HS.state.instance.id), 'survival');
  });
});

/* ── Samouczek ── */
ui('Samouczek walks through everything that moved: the menu, Szukaj, the instance’s page and Ustawienia category by category – no step is passed over', async () => {
  const patch = () => window.hs.settings.set({ tutorialDone: false });
  await withLauncher({ patch }, async ({ page, until }) => {
    const step = () => page.evaluate(() => Number(/^(\d+) \//.exec(document.querySelector('.tour-count')?.textContent ?? '')?.[1] ?? 0));
    await until(() => document.querySelector('.tour-count') !== null);
    const total = await page.evaluate(() => HS.tourUi.steps());
    const seen = [];
    for (;;) {
      const n = await step();
      const title = await page.locator('.tour-title').textContent();
      // (the ring glides to its place: it is measured once it stands still)
      const ring = await page.evaluate(async () => {
        const read = () => {
          const r = document.querySelector('.tour-ring:not(.sub)')?.getBoundingClientRect();
          return r && r.width > 0 ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
        };
        let last = read();
        let still = 0;
        for (let i = 0; i < 60 && still < 6; i += 1) {
          await new Promise((done) => setTimeout(done, 60));
          const now = read();
          still = JSON.stringify(now) === JSON.stringify(last) ? still + 1 : 0;
          last = now;
        }
        return last;
      });
      seen.push({ n, title, page: await activePage(page), ring, cat: await page.evaluate(() => document.querySelector('.set-cat.on')?.dataset.cat ?? null) });
      if (title === 'Gotowe – czas grać!') break;
      await page.keyboard.press('Enter');
      await until((k) => Number(/^(\d+) \//.exec(document.querySelector('.tour-count')?.textContent ?? '')?.[1] ?? 0) > k, n);
    }
    const at = (title) => seen.find((s) => s.title === title);
    assert.equal(seen.at(-1).n, total);
    // the steps of the new places are shown (a step whose element is missing would be passed over), on the right page
    assert.deepEqual([at('Osiem miejsc')?.n, at('Szukaj – wszystko pod ręką')?.n], [3, 4]);
    assert.equal(at('Strona instancji')?.page, 'instance');
    assert.ok(at('Strona instancji').ring && at('Strona instancji').ring.w > 300, 'the tabs of the instance’s page are ringed');
    assert.deepEqual(['Ustawienia w kategoriach', 'Ustawienia gry', 'Wygląd i język', 'Aktualizacje'].map((t) => [at(t)?.page, at(t)?.cat]), [['settings', 'accounts'], ['settings', 'java'], ['settings', 'look'], ['settings', 'updates']]);
    for (const t of ['Osiem miejsc', 'Szukaj – wszystko pod ręką', 'Ustawienia w kategoriach', 'Ustawienia gry', 'Wygląd i język', 'Aktualizacje', 'Pomoc']) assert.ok(at(t)?.ring, `„${t}” points at something`);
    // on this fake launcher only the rows that exist on Windows alone are passed over
    assert.ok(seen.length >= total - 3, `${seen.length} of ${total} steps shown: ${seen.map((s) => s.title).join(' | ')}`);
    await page.locator('.tour-next', { hasText: 'Zaczynamy!' }).click();
    await until(() => !document.querySelector('.tour'));
    assert.equal(await activePage(page), 'home');
  });
});

/* ── English ── */
ui('in English the new places have no Polish left: the menu’s groups, Szukaj, the shortcut sheet, the instance’s page, Ustawienia', async () => {
  await withLauncher({ lang: 'en' }, async ({ page, until }) => {
    const polish = (sel) => page.evaluate((s) => (window.HS_I18N.flush?.(), [...document.querySelectorAll(s)].flatMap((el) => [el.innerText, ...[...el.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder')])]).map((t) => (t ?? '').replaceAll('Survival z ekipą', '').replaceAll('Hardcore – podejście trzecie', '')).filter((t) => /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(t))), sel);
    // (the English text is put in a moment after something is drawn – `settle` does it at once)
    const settle = () => page.evaluate(() => window.HS_I18N.flush());
    await until(() => document.querySelector('.nav-text')?.textContent.trim() === 'Play');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.nav-text')].map((l) => l.textContent.trim())), ['Play', 'Instances', 'Servers', 'Friends', 'Wardrobe', 'Shop', 'More FPS', 'Settings']);
    await settle();
    assert.equal(await page.locator('#tb-search span').textContent(), 'Search…');
    await page.keyboard.press('Control+k');
    await page.locator('.palette').waitFor();
    await until(() => document.querySelector('.pal-input')?.getAttribute('placeholder') === 'Search pages, instances, settings and actions…');
    await settle();
    // (the palette draws its chips again once its lists are in – on a slow machine after `settle`, and it can do so
    // between two looks: the wait itself hands back the chips it saw in English, nothing is read a second time)
    const chips = ['Everything', 'Pages', 'Instances', 'Servers', 'Friends', 'Settings', 'Actions'];
    const seen = await until((want) => {
      window.HS_I18N.flush();
      const now = [...document.querySelectorAll('.pal-filter')].map((f) => f.textContent);
      return now.join('|') === want && now;
    }, chips.join('|'));
    assert.deepEqual(seen, chips);
    // English words find the English names (and the Polish ones still work)
    await page.locator('.pal-input').fill('worlds');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Worlds');
    // (the rows may be drawn once more right after they are in English: the wait puts the words in itself, as for the chips)
    await until(() => (window.HS_I18N.flush(), document.querySelector('.pal-row.on .pal-kind')?.textContent === 'Page'));
    await page.locator('.pal-input').fill('swiaty');
    await until(() => document.querySelector('.pal-row.on .pal-txt b')?.textContent === 'Worlds');
    await page.locator('.pal-input').fill('');
    assert.deepEqual(await polish('.palette'), []);
    await page.keyboard.press('Escape');
    await page.evaluate(() => HS.paletteUi.shortcuts());
    await page.locator('.key-sheet').waitFor();
    assert.deepEqual(await polish('.modal'), []);
    await page.keyboard.press('Escape');
    await page.evaluate(() => HS.instanceUi.open('hammershop', 'overview'));
    await page.locator('.hub-overview').waitFor();
    assert.deepEqual(await polish('.hub'), []);
    await page.locator('.hub-tab[data-tab="settings"]').click();
    await page.locator('.hub-settings').waitFor();
    assert.deepEqual(await polish('.hub'), []);
    await page.evaluate(() => HS.go('settings'));
    await page.locator('.set-cats').waitFor();
    assert.deepEqual(await polish('.set-cats, .page-head'), []);
    await settle();
    assert.equal(await page.locator('.set-search input').getAttribute('placeholder'), 'Search settings…');
    // the search works on what the page shows – English here
    await page.locator('.set-search input').fill('fullscreen');
    await until(() => document.querySelector('.set-row.hit') !== null);
    await page.evaluate(() => HS.go('home'));
    await page.setViewportSize({ width: 1366, height: 768 }); // (in a narrower window the season's bar takes the place of „Wróć do gry”)
    await page.locator('.dock-recent .recent').first().waitFor();
    assert.deepEqual(await polish('.dock, .home-friends-head, .board-top, #activity, .titlebar'), []);
    await page.evaluate(() => HS.go('instances'));
    await until(() => !(document.querySelector('.dock-tab[data-open="mods"] small')?.textContent ?? '…').includes('…'));
    assert.deepEqual(await polish('.isles-page'), []);
  });
});

/* ── small things that looked or worked wrong (28 December) ── */
/** Where an element is on the page. */
const boxOf = (page, selector) => page.locator(selector).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });
/** The row of Ustawienia (or of another page) with this title. */
const rowOf = (page, title) => page.locator('.set-row', { has: page.locator('b', { hasText: title }) }).first();

ui('everything that scrolls has the launcher\'s own thin bar – never the system\'s thick grey one with arrows', async () => {
  // (Playwright hides the scroll bars of its Chromium – this one shows them like Electron does)
  const bars = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    await withLauncher({ from: bars }, async ({ page }) => {
      const seen = () => page.evaluate(() =>
        ['view', 'menu', 'console', 'chat-flow', 'chat-rooms', 'chat-pick', 'modal-body', 'bring-side', 'import-list', 'bench-rows', 'shop-hist', 'input'].map((cls) => {
          const el = document.createElement(cls === 'input' ? 'textarea' : 'div');
          el.className = cls;
          el.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:90px;min-height:0;max-height:none;flex:none;overflow-y:scroll;overflow-x:hidden;border:0';
          document.body.append(el);
          const thumb = getComputedStyle(el, '::-webkit-scrollbar-thumb');
          const out = [cls, el.offsetWidth - el.clientWidth, thumb.borderRadius, thumb.backgroundColor];
          el.remove();
          return out;
        }));
      const warm = await seen();
      for (const [cls, width, radius, colour] of warm) {
        assert.equal(width, 10, `.${cls}: the bar is ${width}px wide`);
        assert.equal(radius, '10px', `.${cls}: rounded`);
        assert.notEqual(colour, 'rgba(0, 0, 0, 0)', `.${cls}: it can be seen`);
      }
      // in another theme it follows the theme's colour, everywhere
      await page.evaluate(() => (document.documentElement.dataset.theme = 'end'));
      const purple = await seen();
      assert.equal(new Set(purple.map((x) => x[3])).size, 1, 'one colour for all of them');
      assert.notEqual(purple[1][3], warm[1][3]);
    });
  } finally {
    await bars.close();
  }
});

ui('„…” of an instance shows every entry – in the smallest window too –, stands beside its button and never on the title bar; in a lower window it scrolls', async () => {
  for (const [width, height] of [[1506, 809], [1366, 728], [1040, 660]]) {
    await withLauncher({ width, height }, async ({ page, until }) => {
      await page.evaluate(() => ((HS.state.settings.instancesView = 'grid'), HS.go('instances')));
      await page.locator('.inst-card .more').first().waitFor();
      const count = await page.locator('.inst-card .more').count();
      for (const n of [0, count - 1]) {
        const button = page.locator('.inst-card .more').nth(n);
        await button.scrollIntoViewIfNeeded();
        await button.click();
        const m = await page.evaluate(() => {
          const menu = document.querySelector('.menu');
          const r = menu.getBoundingClientRect();
          const b = [...menu.querySelectorAll('button')].at(-1).getBoundingClientRect();
          return { last: menu.textContent.trim().endsWith('Usuń'), scrolls: menu.scrollHeight - menu.clientHeight, top: r.top, bottom: r.bottom, left: r.left, right: r.right, lastBottom: b.bottom, bar: document.querySelector('.titlebar').getBoundingClientRect().bottom };
        });
        const at = await button.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
        const where = `${width}×${height}, card ${n + 1}: ${JSON.stringify(m)}`;
        assert.ok(m.last && m.scrolls <= 0 && m.lastBottom <= height, `all of it shows – ${where}`);
        assert.ok(m.top >= m.bar && m.bottom <= height && m.left >= 0 && m.right <= width, `inside the page, under the title bar – ${where}`);
        assert.ok(m.right <= at.left || m.left >= at.right || m.bottom <= at.top || m.top >= at.bottom, `not over its own button – ${where}`);
        await page.keyboard.press('Escape');
        await until(() => !document.querySelector('.menu'));
      }
      if (height !== 660) return;
      await page.setViewportSize({ width, height: 460 });
      await page.locator('.inst-card .more').first().click();
      const low = await page.evaluate(() => { const el = document.querySelector('.menu'); const r = el.getBoundingClientRect(); el.scrollTop = 9999; return { bottom: r.bottom, scrolled: el.scrollTop, last: [...el.querySelectorAll('button')].at(-1).getBoundingClientRect().bottom }; });
      assert.ok(low.bottom <= 460 && low.scrolled > 0 && low.last <= low.bottom, `it scrolls to its end: ${JSON.stringify(low)}`);
    });
  }
});

ui('Graj: the screenshots of „Podsumowanie gry” stand side by side, „Dołącz” of the friends keeps its glow – the list reaches to the edge of the card –, prices of „Więcej” stay on their cards', async () => {
  for (const [width, height] of [[1506, 809], [1040, 660]]) {
    await withLauncher({ width, height }, async ({ page }) => {
      await page.evaluate(() => window.__session(9));
      await page.locator('.summary-card .sum-shot').first().waitFor();
      await page.locator('.home-friends-list .home-friend').first().waitFor();
      const rows = await page.evaluate(() => [...document.querySelectorAll('.summary-card .sum-shot')].map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: Math.round(r.top) }; }));
      assert.ok(rows.length > 3);
      for (const [i, r] of rows.entries()) {
        const next = rows[i + 1];
        if (next && next.top === r.top) assert.ok(next.left >= r.right, `picture ${i + 1} lies over the next one: ${JSON.stringify([r, next])}`);
      }
      const list = await boxOf(page, '.home-friends-list');
      const card = await page.evaluate(() => { const r = document.querySelector('.home-friends-list').parentElement.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom }; });
      assert.ok(list.left - card.left <= 2 && card.right - list.right <= 2 && card.bottom - list.bottom <= 2, `the glow is cut before the edge: ${JSON.stringify([list, card])}`);
      const join = await boxOf(page, '.home-friends-list .btn');
      assert.ok(card.right - join.right >= 14, 'the button itself stays where it was');
      // „Więcej”: the price of a product and what stands beside it break into two lines before anything is cut
      await page.locator('.board-tab').nth(2).click();
      await page.locator('.product .price').first().waitFor();
      const cut = await page.evaluate(() => [...document.querySelectorAll('.product')].flatMap((p) => [...p.querySelectorAll('.price > *')].map((x) => Math.round(x.getBoundingClientRect().right - p.getBoundingClientRect().right))));
      assert.ok(cut.length && cut.every((n) => n <= 0), `a price runs off its card: ${cut}`);
    });
  }
});

ui('Instancje: long names – the plates of the neighbours end with „…” inside the window and never lie under the picked one\'s', async () => {
  const NAMES = ['Bardzo długa nazwa instancji do budowania z kumplami', 'Hammer Survival z przyjaciółmi i setką modów naraz', 'Skyblock z całą ekipą – sezon drugi, serwer główny', 'Drugi świat z bardzo długą nazwą na wszystkie wyspy'];
  for (const [width, height] of [[1829, 983], [1506, 809], [1366, 728], [1040, 660]]) {
    await withLauncher({ width, height }, async ({ page, until }) => {
      await page.evaluate((names) => (HS.state.instances.forEach((i, n) => (i.name = names[n % names.length])), HS.go('instances')), NAMES);
      const plates = await until(() => {
        const isles = [...document.querySelectorAll('.isles:not(.fresh) .isle')].filter((x) => ['-1', '0', '1'].includes(x.dataset.at));
        if (isles.length < 3 || document.getAnimations().some((a) => a.transitionProperty && isles.some((x) => x.contains(a.effect.target)))) return null;
        return Object.fromEntries(isles.map((x) => { const r = x.querySelector('.plate').getBoundingClientRect(); return [x.dataset.at, { left: r.left, right: r.right }]; }));
      });
      const rail = await boxOf(page, '#nav');
      const where = `${width}×${height}: ${JSON.stringify(plates)}`;
      assert.ok(plates['-1'].left >= rail.right, `cut by the rail – ${where}`);
      assert.ok(plates['1'].right <= width, `runs off the window – ${where}`);
      assert.ok(plates['-1'].right <= plates['0'].left && plates['1'].left >= plates['0'].right, `under the picked one's plate – ${where}`);
    });
  }
});

ui('Hammer+: a setting\'s buttons stand right under its text, and an arrow of „Co dostajesz” opens the setting itself – its category, lit up', async () => {
  await withLauncher({ width: 1506, height: 809 }, async ({ page, until }) => {
    await page.evaluate(() => (window.__plus(true), HS.go('plus')));
    await page.locator('.plus-page .set-row .ctl').first().waitFor();
    const gaps = await page.evaluate(() => [...document.querySelectorAll('.plus-page .set-row')].map((row) => {
      const [txt, ctl] = [row.querySelector('.txt'), row.querySelector('.ctl')].map((el) => el.getBoundingClientRect());
      const words = [...row.querySelectorAll('.txt > *')].at(-1).getBoundingClientRect();
      return { hole: ctl.top - words.bottom, side: ctl.left - txt.left };
    }));
    assert.ok(gaps.length >= 2);
    for (const g of gaps) assert.ok(g.hole < 24 && Math.abs(g.side) < 2, `a hole between the text and its control: ${JSON.stringify(gaps)}`);
    for (const [perk, title] of [['Motywy i własny kolor', 'Motyw'], ['Własne obrazy w tle', 'Własne tło launchera']]) {
      await page.evaluate(() => (HS.settingsUi.show('general'), HS.go('plus')));
      await page.locator(`.plus-page button[aria-label="Pokaż w launcherze: ${perk}"]`).click();
      await until(() => HS.nav.current() === 'settings');
      const lit = await until(() => { const el = document.querySelector('#view .spotlit'); return el && el.getClientRects().length && el.textContent; });
      assert.ok(lit.includes(title), `${perk} → ${title}, not „${lit.slice(0, 60)}”`);
    }
  });
});

ui('Tab goes round inside an open window, also backwards; under a big screenshot Ctrl+digit does not change the page', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(() => HS.go('servers'));
    await page.locator('.page-head .btn.primary').click();
    await page.locator('.overlay .modal').waitFor();
    const inside = () => page.evaluate(() => Boolean(document.activeElement.closest('.overlay')) && (document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label') || document.activeElement.placeholder || document.activeElement.tagName));
    const seen = [];
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press('Tab');
      const now = await inside();
      assert.ok(now, `Tab ${i + 1} left the window for the page behind`);
      seen.push(now);
    }
    assert.ok(new Set(seen).size > 3 && new Set(seen).size < 14, `it goes round all of them: ${seen}`);
    for (let i = 0; i < 9; i += 1) {
      await page.keyboard.press('Shift+Tab');
      assert.ok(await inside(), 'Shift+Tab stays inside too');
    }
    // a slow computer: a window's „keyboard here” comes only after another one has opened over it – and leaves that one alone
    assert.equal(await page.evaluate(() => {
      const real = window.setTimeout;
      const late = [];
      window.setTimeout = (fn, ms, ...rest) => (ms === 30 ? late.push(fn) : real(fn, ms, ...rest));
      const under = HS.modal({ title: 'Pod spodem', body: HS.h('input') });
      const over = HS.modal({ title: 'Na wierzchu', body: HS.h('input') });
      window.setTimeout = real;
      late.reverse().forEach((fn) => fn());
      const ok = over.box.contains(document.activeElement);
      over.close();
      under.close();
      return ok;
    }), true);
    // a question over the window: only that one answers, and after it the first one again
    await page.evaluate(() => void HS.confirmDialog({ title: 'Na pewno?', text: 'Pytanie nad oknem', confirm: 'Tak' }));
    await until(() => document.querySelectorAll('#modal-root > .overlay').length === 2);
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.querySelector('#modal-root').lastElementChild.contains(document.activeElement)));
    }
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.overlay'));
    await page.evaluate(() => HS.go('gallery'));
    await page.locator('.shot').first().click();
    await page.locator('.lightbox').waitFor();
    await page.keyboard.press('Control+5');
    assert.equal(await activePage(page), 'gallery', 'the page under the picture stays');
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.lightbox'));
    await page.keyboard.press('Control+5');
    assert.equal(await activePage(page), 'skin');
  });
});

ui('Ustawienia show what is saved: a switch goes back when saving failed, a list and a slider too, and a size out of range becomes the one the launcher took', async () => {
  const patch = () => {
    const set = window.hs.settings.set;
    window.__fail = false;
    window.hs.settings.set = async (p) => {
      if (window.__fail) throw new Error('na dysku zabrakło miejsca');
      const clamp = (n, min, max) => Math.min(max, Math.max(min, Math.round(n)));
      // (as src/main/settings.js: a window between 640×480 and 7680×4320)
      return set(p.resolution ? { ...p, resolution: { ...p.resolution, width: clamp(p.resolution.width, 640, 7680), height: clamp(p.resolution.height, 480, 4320) } } : p);
    };
  };
  await withLauncher({ patch, width: 1506, height: 809 }, async ({ page, until }) => {
    const show = async (cat) => {
      await page.evaluate((id) => (HS.go('settings'), HS.settingsUi.show(id)), cat);
    };
    const saved = (key) => page.evaluate((k) => HS.state.settings[k], key);
    const failing = (on) => page.evaluate((x) => (window.__fail = x), on);
    await show('game');
    const wide = rowOf(page, 'Rozdzielczość okna').locator('input').first();
    const high = rowOf(page, 'Rozdzielczość okna').locator('input').nth(1);
    await wide.fill('100');
    await wide.press('Tab');
    await until(() => HS.state.settings.resolution.width === 640);
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Rozdzielczość okna')).querySelector('input').value === '640');
    await high.fill('99999');
    await high.press('Enter');
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Rozdzielczość okna')).querySelectorAll('input')[1].value === '4320');
    // …and nothing is lost when the page is left with the keyboard while the field still has it
    await wide.fill('1600');
    await page.keyboard.press('Control+1');
    await until(() => HS.nav.current() === 'home' && HS.state.settings.resolution.width === 1600);
    await show('game');
    await failing(true);
    const toasts = async () => page.locator('.toast.err').count();
    for (const title of ['Zamknij launcher po wyjściu z gry', 'Status w Discordzie', 'Serwer specjalny na liście']) {
      const box = rowOf(page, title).locator('input');
      const was = await box.isChecked();
      const before = await toasts();
      await rowOf(page, title).locator('.switch').click();
      await until((n) => document.querySelectorAll('.toast.err').length > n || document.querySelectorAll('.toast').length >= 4, before);
      await until(([t, on]) => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent.includes(t)).querySelector('input').checked === on, [title, was]);
    }
    const after = rowOf(page, 'Po uruchomieniu gry').locator('select');
    await after.selectOption('keep');
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Po uruchomieniu gry')).querySelector('select').value === 'hide');
    assert.equal(await saved('afterLaunch'), 'hide');
    await show('java');
    await rowOf(page, 'Domyślna pamięć RAM').locator('.switch').click();
    await until(() => { const row = [...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Domyślna pamięć RAM')); return row.querySelector('input[type=checkbox]').checked && row.querySelector('input[type=range]').disabled; });
    // saved again: it works as before
    await failing(false);
    await rowOf(page, 'Domyślna pamięć RAM').locator('.switch').click();
    await until(() => HS.state.settings.memoryMb === 4096 && !document.querySelector('.set-row input[type=range]').disabled);
    const ram = rowOf(page, 'Domyślna pamięć RAM').locator('input[type=range]');
    await failing(true);
    await ram.focus();
    await page.keyboard.press('ArrowRight');
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Domyślna pamięć RAM')).querySelector('input[type=range]').value === '4096');
    assert.equal(await saved('memoryMb'), 4096);
  });
});

ui('Przegląd of an instance: the newest worlds with their own pictures; what could not be read is not „no worlds yet”', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.evaluate(() => HS.instanceUi.open('hammershop', 'overview'));
    await page.locator('.hub-row').first().waitFor();
    const [shown, sent] = await page.evaluate(async () => [[...document.querySelectorAll('.hub-list .hub-pic img')].map((i) => i.src), (await window.hs.worlds.list('hammershop')).filter((w) => w.iconUrl).map((w) => w.iconUrl)]);
    assert.ok(shown.length && shown.every((src) => sent.includes(src)), `${shown.length} pictures of ${sent.length}`);
    await page.evaluate(() => {
      window.hs.worlds.list = async () => { throw new Error('nie ma dostępu'); };
      window.hs.gallery.list = async () => { throw new Error('nie ma dostępu'); };
      HS.go('home');
      HS.instanceUi.open('hammershop', 'overview');
    });
    await until(() => document.querySelectorAll('.hub-none').length === 2);
    assert.deepEqual(await page.locator('.hub-none').allTextContents(), ['Nie udało się wczytać światów', 'Nie udało się wczytać zrzutów ekranu']);
  });
});

ui('the dock of an instance: „…” for what could not be counted – „brak światów” only when there are none', async () => {
  const patch = () => {
    window.hs.worlds.list = async () => { throw new Error('nie ma dostępu'); };
    window.hs.gallery.list = async () => [];
  };
  await withLauncher({ patch, width: 1506, height: 809 }, async ({ page, until }) => {
    await page.evaluate(() => HS.go('instances'));
    await until(() => document.querySelector('.dock-tab[data-open="shots"] small')?.textContent === 'brak zdjęć');
    assert.equal(await page.locator('.dock-tab[data-open="worlds"] small').textContent(), '…');
  });
});

/* One Chromium for the whole file; every test has a window (and a fake launcher) of its own. */
test.describe('how the launcher is organised, in Chromium', { concurrency: 4 }, () => {
  test.before(async () => {
    if (available) browser = await chromium.launch();
  });
  test.after(async () => {
    await browser?.close();
  });
  for (const [name, walk] of walks) test(name, { skip }, walk);
});
