'use strict';

/* How the launcher is organised, in Chromium on the fake launcher of scripts/preview.js (like renderer.test.js): the
   menu in groups with „Teraz” under it, Szukaj (the palette – Ctrl+K), the instance's own page, Ustawienia in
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
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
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
async function withLauncher({ patch = null, width = 1240, height = 780, lang = 'pl' } = {}, walk) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(10000);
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
    await page.goto(PAGE);
    await page.waitForSelector('#app:not(.booting)');
    const nav = (title) => page.locator('.nav-item', { hasText: title }).click();
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 10000 }).then((handle) => handle.jsonValue());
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

/* ── the menu ── */
ui('the menu: five named groups, every page under the same id as before, Ctrl+digit in the order of the menu', async () => {
  await withLauncher({}, async ({ page, until }) => {
    const groups = await page.evaluate(() => [...document.querySelectorAll('#nav .nav-group')].map((g) => [g.querySelector('.nav-label').textContent.trim(), [...g.querySelectorAll('.nav-item')].map((b) => b.dataset.page)]));
    assert.deepEqual(groups, [
      ['Gra', ['home', 'instances', 'servers', 'host', 'friends', 'chat']],
      ['Zawartość', ['mods', 'worlds', 'gallery']],
      ['Więcej FPS', ['optimize']],
      ['Wygląd', ['skin', 'shop']],
      ['Launcher', ['console', 'settings']],
    ]);
    assert.deepEqual(await page.evaluate(() => HS.nav.order()), groups.flatMap((g) => g[1]));
    // every page of the menu opens, and its own row is the lit one
    for (const id of groups.flatMap((g) => g[1])) {
      await page.locator(`.nav-item[data-page="${id}"]`).click();
      assert.equal(await activePage(page), id);
      assert.equal(await page.locator('.nav-item.active').getAttribute('data-page'), id);
      assert.equal(await page.locator('.nav-group:has(.nav-item.active)').count(), 1);
    }
    // the keyboard: Ctrl+1 is the first row, Ctrl+6 the sixth, Ctrl+0 the tenth, Ctrl+, Ustawienia, Alt+← the page before
    await page.keyboard.press('Control+1');
    assert.equal(await activePage(page), 'home');
    await page.keyboard.press('Control+6');
    assert.equal(await activePage(page), 'chat');
    await page.keyboard.press('Control+0');
    assert.equal(await activePage(page), 'optimize');
    await page.keyboard.press('Control+,');
    assert.equal(await activePage(page), 'settings');
    await page.keyboard.press('Alt+ArrowLeft');
    assert.equal(await activePage(page), 'optimize');
    await page.keyboard.press('Alt+ArrowLeft');
    assert.equal(await activePage(page), 'chat');
    // a page that is not in the menu lights the row it belongs to
    await page.evaluate(() => HS.go('plus'));
    await until(() => document.querySelector('.nav-item.active')?.dataset.page === 'shop');
  });
});

for (const [width, height] of [[1040, 660], [1240, 780], [1366, 768]]) {
  ui(`the menu fits a ${width}×${height} window without scrolling – also with a game and a download under it`, async () => {
    await withLauncher({ width, height }, async ({ page, until }) => {
      const fit = () =>
        page.evaluate(() => {
          const nav = document.getElementById('nav');
          const side = document.querySelector('.sidebar');
          const rows = [...nav.querySelectorAll('.nav-item')].map((el) => el.getBoundingClientRect());
          const foot = document.getElementById('sidebar-foot').getBoundingClientRect();
          return { nav: nav.scrollHeight - nav.clientHeight, side: side.scrollHeight - side.clientHeight, row: Math.round(Math.min(...rows.map((r) => r.height))), over: Math.round(rows.at(-1).bottom - foot.top), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
      const check = async (what) => {
        const m = await fit();
        assert.ok(m.nav <= 0 && m.side <= 0 && m.over <= 0 && m.wide <= 0, `${what}: ${JSON.stringify(m)}`);
        assert.ok(m.row >= 24, `${what}: a row of the menu is ${m.row} px high`);
      };
      await check('plain');
      await page.evaluate(() => (HS.state.running.set('hammershop', 'running'), HS.bus.emit('game')));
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
    });
  });
}

ui('„Teraz” under the menu: the running game with its name, a way to its Konsola and „Zatrzymaj grę”; the download beside it', async () => {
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
    assert.equal(await page.locator('.nav-item[data-page="console"] .nav-badge').innerText(), '1');
    // a download of the launcher's own: a second row, the game's row stays as it is
    await page.evaluate(() => window.__emit('task:progress', { label: 'Instalacja: Sodium', done: 3, total: 8 }));
    await page.locator('#activity .act-row.task').waitFor();
    assert.match(await page.locator('#activity .act-row.task').innerText(), /Instalacja: Sodium/);
    assert.equal(await row.count(), 1);
    // the row leads to that game's Konsola (and selects its instance)…
    await row.locator('.act-main').click();
    await until(() => HS.nav.current() === 'console');
    assert.equal(await page.evaluate(() => HS.state.instance.id), 'survival');
    // …and its button stops the game
    await row.locator('.act-stop').click();
    assert.deepEqual(await until(() => window.__stopped.length && window.__stopped), ['survival']);
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'exited', code: 0 }));
    await until(() => !document.querySelector('#activity .act-row.game'));
    assert.equal(await page.locator('.nav-live').count(), 0);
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
    for (const [typed, found] of [['swiaty', 'Światy'], ['skorka', 'Skórka'], ['galeria', 'Galeria'], ['zglos blad', 'Zgłoś błąd'], ['instancja nowa', 'Nowa instancja'], ['screeny', 'Galeria'], ['tnie', 'Optymalizacja'], ['logi', 'Konsola']]) {
      await page.locator('.pal-input').fill(typed);
      await until((want) => document.querySelector('.pal-row.on .pal-txt b')?.textContent === want, found);
    }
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
    assert.equal(await page.evaluate(() => new Set(HS.settingsUi.index().map((s) => s.cat)).size), 10);

    // „?” – not while typing
    await page.locator('.set-search input').click();
    await page.keyboard.type('?');
    assert.equal(await page.locator('.key-sheet').count(), 0);
    await page.locator('.set-search input').fill('');
    await page.locator('.page-head h1').click();
    await page.keyboard.press('?');
    await page.locator('.key-sheet').waitFor();
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.key-group h3')].map((g) => g.textContent)), ['Wszędzie w launcherze', 'Strony z menu', 'W wyszukiwarce', 'W grze z Hammer Client']);
    assert.equal(await page.locator('.key-pages .key-row').count(), 10);
    await page.keyboard.press('?');
    assert.equal(await page.locator('.key-sheet').count(), 1, 'one sheet at a time');
    await page.locator('.modal-foot .btn.primary', { hasText: 'Gotowe' }).click();
    await until(() => !document.querySelector('.key-sheet'));
    // the same sheet from the line under the account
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
    assert.deepEqual(await inside(), { tab: 'shots', embed: true, title: false, picker: false, wide: 0 });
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
    await page.locator('.hub-actions .btn.icon[aria-label="Więcej opcji instancji"]').click();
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
    await page.locator('.hub-play', { hasText: 'Graj' }).waitFor();
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'hammershop', state: 'running' }));
    await page.locator('.hub-play', { hasText: 'Zatrzymaj grę' }).waitFor();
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
ui('Ustawienia: ten categories on the left, one card at a time, remembered; the search finds rows in every category and Esc gives the page back', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Ustawienia');
    const cats = await page.evaluate(() => [...document.querySelectorAll('.set-cat:not(.set-all)')].map((c) => c.textContent));
    assert.deepEqual(cats, ['Konta Microsoft', 'Gra', 'Java i pamięć', 'Dźwięk i powiadomienia', 'Pobieranie i pliki', 'Wygląd', 'Kopie światów i chmura', 'Miejsce na dysku', 'Aktualizacje launchera', 'O launcherze']);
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
      await page.locator('.settings > .card:not([hidden]) .set-row', { hasText: row }).locator('.switch').click();
    };
    await flip('Gra', 'Pełny ekran');
    await flip('Gra', 'Zamknij launcher po wyjściu z gry');
    await flip('Pobieranie i pliki', 'Sprawdzaj aktualizacje modów w tle');
    await flip('Dźwięk i powiadomienia', 'Dźwięki przycisków');
    const saved = await until(() => window.__saved.length >= 4 && window.__saved);
    // (the keys of the version before the categories: „Pełny ekran” lives inside `resolution`)
    assert.deepEqual([...new Set(saved)].sort(), ['closeOnExit', 'modUpdateCheck', 'resolution', 'uiSounds']);
  });
});

/* ── Graj ── */
ui('Graj in its order: GRAJ, what needs a look, „Wróć do gry”, friends in a game, Polecane serwery, Aktualności – and nothing is gone', async () => {
  await withLauncher({ patch: recordGames }, async ({ page, until }) => {
    await page.locator('.home-friends').waitFor();
    await page.locator('.feat-strip, .feat-grid').first().waitFor();
    const order = await page.evaluate(() => {
      const top = (sel) => document.querySelector(`#view ${sel}`)?.getBoundingClientRect().top ?? null;
      return ['.hero', '.home-notes', '.home-recent', '.home-friends', '.feat-strip, #view .feat-grid', '.home-grid'].map(top);
    });
    assert.ok(order.every((y) => y != null), JSON.stringify(order));
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'top to bottom in this order');
    // what was on the page before is still there
    for (const sel of ['.play-bar .instance-pick', '.play-btn', '.newer-line', '.contest-line']) assert.equal(await page.locator(`#view ${sel}`).count(), 1, sel);
    for (const title of ['Aktualności', 'Wybrana instancja', 'Hammer Client w grze', 'Polecane serwery']) assert.equal(await page.locator('#view .card-head h2', { hasText: title }).count(), 1, title);

    // „Wróć do gry”: the instances played last come first; one click plays, the name opens the instance's page
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.recent b')].map((b) => b.textContent)), ['Hammer', 'Survival z ekipą', 'Fabulously Optimized', 'PvP 1.8.9']);
    assert.equal(await page.locator('.recent.selected b').textContent(), 'Hammer');
    await page.locator('.recent', { hasText: 'Survival z ekipą' }).locator('button[aria-label="Graj"]').click();
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['survival', null]]);
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'running' }));
    await page.locator('.recent.live', { hasText: 'Survival z ekipą' }).locator('button[aria-label="Zatrzymaj grę"]').waitFor();
    // friends who play: a status line each and „Dołącz”
    assert.ok((await page.locator('.home-friend').count()) >= 1);
    assert.match(await page.locator('.home-friend small').first().textContent(), /^W grze/);
    assert.equal(await page.locator('.home-friend').first().locator('button', { hasText: 'Dołącz' }).count(), 1);
    // „Wybrana instancja” leads to the instance's page (the game that was started is the selected instance now)
    assert.equal(await page.evaluate(() => HS.state.instance.name), 'Survival z ekipą');
    await page.locator('.home-open').click();
    await until(() => HS.nav.current() === 'instance' && document.querySelector('.hub-name h1')?.textContent === 'Survival z ekipą');
  });
});

/* ── the keyboard ── */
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
    assert.deepEqual([at('Menu w grupach')?.n, at('Szukaj – wszystko pod ręką')?.n], [3, 4]);
    assert.equal(at('Strona instancji')?.page, 'instance');
    assert.ok(at('Strona instancji').ring && at('Strona instancji').ring.w > 300, 'the tabs of the instance’s page are ringed');
    assert.deepEqual(['Ustawienia w kategoriach', 'Ustawienia gry', 'Wygląd i język', 'Aktualizacje'].map((t) => [at(t)?.page, at(t)?.cat]), [['settings', 'accounts'], ['settings', 'java'], ['settings', 'look'], ['settings', 'updates']]);
    for (const t of ['Menu w grupach', 'Szukaj – wszystko pod ręką', 'Ustawienia w kategoriach', 'Ustawienia gry', 'Wygląd i język', 'Aktualizacje', 'Pomoc']) assert.ok(at(t)?.ring, `„${t}” points at something`);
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
    const polish = (sel) => page.evaluate((s) => (window.HS_I18N.flush?.(), [...document.querySelectorAll(s)].flatMap((el) => [el.innerText, ...[...el.querySelectorAll('[title],[aria-label],[placeholder]')].flatMap((x) => [x.title, x.getAttribute('aria-label'), x.getAttribute('placeholder')])]).map((t) => (t ?? '').replaceAll('Survival z ekipą', '')).filter((t) => /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(t))), sel);
    // (the English text is put in a moment after something is drawn – `settle` does it at once)
    const settle = () => page.evaluate(() => window.HS_I18N.flush());
    await until(() => document.querySelector('.nav-label')?.textContent.trim() === 'Game');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.nav-label')].map((l) => l.textContent.trim())), ['Game', 'Content', 'More FPS', 'Appearance', 'Launcher']);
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
    await settle();
    assert.equal(await page.locator('.pal-row.on .pal-kind').textContent(), 'Page');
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
    await page.locator('.home-recent').waitFor();
    assert.deepEqual(await polish('.home-recent, .home-friends .card-head, #activity, .version-tag'), []);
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
