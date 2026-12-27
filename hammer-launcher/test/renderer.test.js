'use strict';

/* The interface itself: the real pages of src/renderer in Chromium, with the preview's fake launcher behind
   window.hs (scripts/preview.js → mock) – no Electron, no network. Each test walks one path the way a player
   does and looks at what is on the screen; where the order of answers matters, the test holds an answer back
   and lets it go itself (no waiting on a clock).
   Needs Playwright's Chromium (npx playwright install chromium) – without it the tests are skipped. */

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
const EFFECTS = Object.fromEntries(['effects', 'pictures'].map((f) => [f, JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'effects', `${f}.json`), 'utf8'))]));
EFFECTS.effects = EFFECTS.effects.effects;
const STYLES = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8'));

let browser = null;
const walks = []; // [name, walk] – run at the bottom of the file, a few windows at a time
const ui = (name, walk) => walks.push([name, walk]);

/**
 * Opens the launcher's window on the fake launcher and runs `walk({ page, nav, until })` in it. `patch(arg)` (one
 * function or a list of them) runs inside the page right after the fake launcher is set up – it may replace its
 * answers. `lang: 'en'` starts the page in English. An error in the page's console fails the test.
 */
async function withLauncher({ patch = null, arg = null, width = 1240, height = 780, lang = 'pl', calm = true } = {}, walk) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(10000); // (a step that never comes fails the test soon, not after Playwright's half minute)
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript((list) => (window.__capes = list), CAPES);
    await page.addInitScript((list) => (window.__cosmetics = list), COSMETICS);
    await page.addInitScript((list) => (window.__itemskins = list), ITEM_SKINS);
    await page.addInitScript((list) => (window.__styles = list), STYLES);
    await page.addInitScript((d) => (window.__effects = d), EFFECTS);
    await page.addInitScript(mock);
    if (calm) await page.addInitScript(() => window.hs.settings.set({ glassBlur: false, themeMotion: false })); // (four windows at once without a graphics card: the blur is not what is looked at here)
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    for (const fn of [patch].flat().filter(Boolean)) await page.addInitScript(fn, arg);
    await page.goto(PAGE, { timeout: 40000 }); // (a machine busy with other things)
    await page.waitForSelector('#app:not(.booting)');
    const nav = (title, opts) => openPage(page, title, opts);
    /** Waits until fn() – run in the page – answers something true, and returns it. */
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 10000 }).then((handle) => handle.jsonValue());
    await walk({ page, nav, until });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}

/** The page is translated in the frame after it changed (js/i18n.js) – on a busy computer the Polish text can be read before that. */
const translated = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** Waits until the page has stopped drawing itself again: the element `selector` finds has been the same one for 0.8 s (the fake launcher answers within 0.3 s). */
const quiet = (page, selector) =>
  page.evaluate(async (s) => {
    for (let el = null; el !== document.querySelector(s) || !el; ) {
      el = document.querySelector(s);
      await new Promise((done) => setTimeout(done, 800));
    }
  }, selector);

/** A click with one progress event of a downloading game between the press and the release of the mouse button. */
async function clickDuringDownload(page, locator) {
  await locator.first().scrollIntoViewIfNeeded();
  const box = await locator.first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.__emit('game:progress', { instanceId: 'survival', stage: 'minecraft', label: 'Pobieranie Minecrafta', done: 412, total: 1000, percent: 41 }));
  await page.mouse.up();
}

/* The loader lists of the fake launcher, with Forge held back until the test lets it answer – the way its big
   Maven list arrives after Fabric's in real life. Forge has nothing for the newest game version. */
function slowForge() {
  const forge = Array.from({ length: 120 }, (_, n) => ({ version: `47.4.${119 - n}`, stable: true }));
  const lists = { fabric: () => [{ version: '0.16.10', stable: true }, { version: '0.16.9', stable: true }], quilt: () => [{ version: '0.27.1', stable: true }], neoforge: () => [{ version: '21.1.77', stable: true }], forge: (mc) => (mc === '1.20.1' ? forge : []) };
  window.__held = [];
  window.__letGo = () => window.__held.splice(0).forEach((answer) => answer());
  window.hs.versions.loaders = (loader, mc) =>
    new Promise((resolve) => {
      const answer = () => resolve(lists[loader]?.(mc) ?? []);
      if (loader === 'forge' && !window.__forgeAtOnce) window.__held.push(answer);
      else answer();
    });
}

ui('Skórka → Efekty: every effect with its tiles and options, picked, set, switched off – and changed in the game while the page is open', async () => {
  await withLauncher({ width: 1366, height: 768 }, async ({ page, until }) => {
    await page.evaluate(() => HS.skinUi.open('effects', 'killfx'));
    await page.locator('.effects-card').waitFor();
    const tiles = () => page.locator('.hcos.fxt').count();
    const picked = (id) => page.evaluate((i) => window.__effectsPicked?.[i] ?? null, id);
    assert.equal(await tiles(), 10, '„Bez efektu” and nine kill effects');
    assert.equal(await page.locator('.hcos.fxt.on[data-effect="killfx:none"]').count(), 1);
    assert.equal(await page.locator('.fxo').count(), 0, 'nothing to set while it is off');
    // the whole bar of tabs fits: no name is cut
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.wr-tab span')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []);
    // every picture is there and moves (a transform by whole frames)
    assert.deepEqual(await page.evaluate(() => Promise.all([...document.querySelectorAll('.fxp>i')].map((e) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth === i.naturalHeight * Number(e.parentElement.style.getPropertyValue('--frames')) && getComputedStyle(e).animationName === 'fxp-play'); i.onerror = () => r(false); i.src = e.style.backgroundImage.slice(5, -2); })))), Array(9).fill(true));
    await page.locator('[data-effect="kill_cards"]').click();
    await page.locator('.hcos.fxt.on[data-effect="kill_cards"]').waitFor();
    assert.deepEqual((({ on, set }) => ({ on, set }))(await picked('killfx')), { on: true, set: { kill_style: 'kill_cards' } });
    await page.locator('.worn-effects.on', { hasText: 'Zabójstwo' }).waitFor();
    // its options: the colour comes with „Własny kolor”, the slider is saved when it is let go
    assert.equal(await page.locator('[data-option="kill_color"]').count(), 0);
    await page.locator('[data-option="kill_own_color"] input').evaluate((e) => e.click());
    await page.locator('[data-option="kill_color"] .swatch[title="Błękitny"]').click();
    await until(() => window.__effectsPicked.killfx.set.kill_color === 0xff38d8ff);
    await page.locator('[data-option="kill_color"] .swatch.rainbow').click();
    await until(() => window.__effectsPicked.killfx.set['kill_color.chroma'] === true);
    await page.locator('[data-option="kill_amount"] input').evaluate((e) => ((e.value = '2'), e.dispatchEvent(new Event('input')), e.dispatchEvent(new Event('change'))));
    await until(() => window.__effectsPicked.killfx.set.kill_amount === 2);
    await page.locator('.fxo-head .btn').click();
    await until(() => window.__effectsPicked.killfx.set.kill_amount === 1 && window.__effectsPicked.killfx.set['kill_color.chroma'] === false);
    assert.equal((await picked('killfx')).set.kill_style, 'kill_cards', '„Przywróć domyślne” keeps the picked effect');
    // the other places open one by one, each with „bez …” and its own tiles
    for (const [id, n] of [['hitfx', 9], ['swordtrail', 7], ['aura', 5], ['jumpring', 5], ['dissolve', 3], ['glintcolor', 10]]) {
      await page.locator(`.hcos-slot[data-slot="${id}"]`).click();
      await until((i) => document.querySelector('.effects-card')?.dataset.effectCard === i, id);
      assert.equal(await tiles(), n, id);
    }
    // the glint is Hammer+: locked without it, and a click leads there
    assert.equal(await page.locator('.hcos.fxt.locked').count(), 9);
    // changed in the game's panel meanwhile: the open page shows it by itself
    await page.locator('.hcos-slot[data-slot="hitfx"]').click();
    await page.evaluate(async () => {
      window.__effectsPicked.hitfx = { at: 9, on: true, set: { hit_style: 'hit_notes', hit_sound: 'snd_ding' } };
      window.__emit('effects:changed', await window.hs.effects.state());
    });
    await page.locator('.hcos.fxt.on[data-effect="hit_notes"]').waitFor();
    assert.equal(await page.locator('[data-option="hit_volume"]').count(), 1, 'a sound has its volume');
    await page.locator('[data-effect="hitfx:none"]').click();
    await until(() => window.__effectsPicked.hitfx.on === false && !document.querySelector('.fxo'));
  });
});

ui('a download in progress does not eat clicks: progress moves only the progress bar, the lists stay as they are', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    // Another instance is being downloaded: the launcher sends its progress ten times a second.
    await page.evaluate(() => {
      HS.state.running.set('survival', 'preparing');
      HS.state.progress.set('survival', { label: 'Przygotowanie…', percent: null });
      HS.bus.emit('game');
    });

    await clickDuringDownload(page, page.locator('.instance-pick'));
    await page.locator('.menu').waitFor();
    await page.locator('.tb-drag').click(); // (a click anywhere else closes the menu)

    await nav('Instancje');
    await clickDuringDownload(page, page.locator('.inst-card .more'));
    await page.locator('.menu').waitFor();
    await page.locator('.tb-drag').click();

    await nav('Serwery');
    await until(() => document.querySelectorAll('.server-row').length > 0 && document.querySelectorAll('.server-row .spinner').length <= 1); // (the rows have their ping answers; one server of the fake list never answers)
    await clickDuringDownload(page, page.locator('.server-row button[title="Edytuj"]'));
    await page.locator('.modal').waitFor();
    await page.keyboard.press('Escape');

    await nav('Światy');
    await clickDuringDownload(page, page.locator('.world-row button[title="Zmień nazwę"]'));
    await page.locator('.modal').waitFor();
    await page.keyboard.press('Escape');

    await nav('Ustawienia');
    await page.locator('.set-cat', { hasText: 'Miejsce na dysku' }).click(); // (Ustawienia shows one category at a time)
    const box = page.locator('.clean-row input[type=checkbox]').first();
    await until(() => document.querySelector('.disk-bar') && document.querySelector('.clean-row')); // (the disk card has both its parts)
    const before = await box.isChecked();
    await clickDuringDownload(page, box);
    assert.equal(await page.locator('.clean-row input[type=checkbox]').first().isChecked(), !before, 'Ustawienia → Sprzątanie: the box was ticked');

    // The progress itself still shows: on the start screen for the selected instance…
    await page.evaluate(() => HS.state.selectInstance('survival'));
    await nav('Graj');
    await page.evaluate(() => window.__emit('game:progress', { instanceId: 'survival', stage: 'java', label: 'Pobieranie Javy', done: 70, total: 100, percent: 70 }));
    assert.equal(await until(() => document.querySelector('.play-progress .label')?.textContent), 'Pobieranie Javy70%');
    assert.equal((await page.locator('.play-btn').innerText()).trim(), 'PRZYGOTOWANIE');
    // …and in the „Test FPS” card while the game of a test is being prepared.
    await page.evaluate(() => {
      HS.state.running.clear();
      HS.state.selectInstance('hammershop');
    });
    await nav('Optymalizacja');
    await page.locator('.opt-tab[data-section="fps"]').click(); // (the test's card lives in the section „Test FPS”)
    await page.locator('.bench .bench-form').waitFor();
    await page.evaluate(() => {
      HS.state.running.set('hammershop', 'preparing');
      HS.state.progress.set('hammershop', { label: 'Przygotowanie…', percent: null });
      HS.state.benchmarks.add('hammershop');
      HS.bus.emit('game');
    });
    assert.equal(await until(() => document.querySelector('.bench-run small')?.textContent), 'Przygotowanie…');
    await page.evaluate(() => window.__emit('game:progress', { instanceId: 'hammershop', stage: 'minecraft', label: 'Pobieranie Minecrafta', done: 1, total: 100, percent: 1 }));
    assert.equal(await until(() => document.querySelector('.bench-run small')?.textContent !== 'Przygotowanie…' && document.querySelector('.bench-run small')?.textContent), 'Pobieranie Minecrafta');
  });
});

ui('instance editor: a late answer for a loader the player has already left never replaces the list', async () => {
  await withLauncher({ patch: slowForge }, async ({ page, nav, until }) => {
    const loaderList = () => page.evaluate(() => [...document.querySelectorAll('.modal select')[1].options].slice(0, 3).map((o) => o.textContent));
    const pick = (name) => page.locator('.modal .seg button', { hasText: new RegExp(`^${name}$`) }).click();
    const settled = () => until(() => !document.querySelectorAll('.modal select')[1].disabled);
    await nav('Instancje');
    await page.locator('.page-head .new-inst').click();
    await settled();

    // Forge (slow, and it has nothing for the newest game version), then straight back to Fabric.
    await pick('Forge');
    await pick('Fabric');
    await settled();
    await page.evaluate(() => window.__letGo());
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    assert.deepEqual(await loaderList(), ['Najnowsza zalecana', '0.16.10', '0.16.9']);
    assert.equal(await page.locator('.modal .warn').count(), 0, 'no „Fabric nie ma jeszcze wersji…” from Forge\'s empty list');

    // The same on a game version Forge does have: its builds must not end up under Fabric.
    await page.locator('.modal select').first().selectOption('1.20.1');
    await settled();
    await pick('Forge');
    await pick('Fabric');
    await settled();
    await page.evaluate(() => window.__letGo());
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    assert.deepEqual(await loaderList(), ['Najnowsza zalecana', '0.16.10', '0.16.9']);

    // Forge picked and waited for: its list does arrive.
    await pick('Forge');
    await page.evaluate(() => window.__letGo());
    await settled();
    assert.deepEqual(await loaderList(), ['Najnowsza zalecana', '47.4.119', '47.4.118']);
  });
});

ui('instance editor: „pokaż snapshoty” ticked while the first list is still loading keeps the snapshots', async () => {
  const patch = () => {
    const releases = ['1.21.1', '1.20.1'].map((id) => ({ id, type: 'release' }));
    let first = true;
    window.hs.versions.minecraft = ({ snapshots } = {}) =>
      new Promise((resolve) => {
        const answer = () => resolve(snapshots ? [{ id: '26w01a', type: 'snapshot' }, ...releases] : releases);
        if (first) window.__letGo = answer; // the very first question (without snapshots) is answered last
        else answer();
        first = false;
      });
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Instancje');
    await page.locator('.page-head .new-inst').click();
    await page.locator('.modal label', { hasText: 'pokaż snapshoty' }).locator('input').check();
    await until(() => !document.querySelector('.modal select').disabled);
    await page.evaluate(() => window.__letGo());
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    assert.deepEqual(await page.evaluate(() => [...document.querySelector('.modal select').options].map((o) => o.textContent)), ['26w01a (snapshot)', '1.21.1', '1.20.1']);
  });
});

ui('instance editor: a loader version that is not among the newest 80 stays selected – not „Najnowsza zalecana”', async () => {
  const patch = () => {
    window.__forgeAtOnce = true;
    // A modpack asked for an older Forge build (the list has 120 – only the newest 80 are offered).
    const list = window.hs.instances.list;
    window.hs.instances.list = async () => (await list()).map((i) => (i.id === 'survival' ? { ...i, loaderVersion: '47.4.5' } : i));
  };
  await withLauncher({ patch: [slowForge, patch] }, async ({ page, nav, until }) => {
    await nav('Instancje');
    await page.locator('.inst-card h3', { hasText: 'Survival z ekipą' }).dblclick();
    await until(() => document.querySelectorAll('.modal select')[1] && !document.querySelectorAll('.modal select')[1].disabled);
    const shown = await page.evaluate(() => {
      const sel = document.querySelectorAll('.modal select')[1];
      return { selected: sel.selectedOptions[0].textContent, value: sel.value, first: sel.options[0].textContent, count: sel.options.length };
    });
    assert.deepEqual(shown, { selected: '47.4.5', value: '47.4.5', first: 'Najnowsza zalecana', count: 82 });
  });
});

ui('invitation: the window closed while the modpack downloads – the new instance still shows up, with a message', async () => {
  const patch = () => {
    window.hs.invite.accept = () =>
      new Promise((resolve) => {
        window.__letGo = () => {
          const made = { id: 'z-zaproszenia', name: 'Serwer Oli', mcVersion: '1.19.4', loader: 'fabric', icon: 'star', playTimeMs: 0, lastPlayed: null };
          const list = window.hs.instances.list;
          window.hs.instances.list = async () => [...(await list()), made];
          resolve({ instance: made, created: true, added: true, name: 'Serwer Oli', server: 'ola.example.pl' });
        };
      });
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Instancje');
    const cards = page.locator('.inst-card:not(.new-card)');
    const before = await cards.count();
    await page.evaluate(() => HS.inviteUi.fromLink('hammer://join?server=ola.example.pl&name=Serwer%20Oli&mc=1.19.4&loader=fabric'));
    await page.locator('.modal label.pick-row', { hasText: 'Utwórz nową instancję' }).click();
    await page.locator('.modal .modal-foot .btn.primary').click();
    await page.keyboard.press('Escape'); // the download takes minutes – the player goes on with something else
    await page.locator('.modal').waitFor({ state: 'detached' });
    await page.evaluate(() => window.__letGo());
    await page.locator('.inst-card h3', { hasText: 'Serwer Oli' }).waitFor();
    assert.equal(await cards.count(), before + 1);
    assert.match(await page.locator('.toast.ok').innerText(), /^Instancja „Serwer Oli” jest gotowa – serwer „Serwer Oli” jest na jej liście\.\s*Graj$/);
  });
});

ui('Mody: after „Zmień loader” the page is drawn for the new loader, not left on „czysty Minecraft”', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => HS.state.selectInstance('pvp')); // a vanilla instance
    await nav('Mody');
    await page.locator('.empty h3', { hasText: 'Ta instancja to czysty Minecraft' }).waitFor();
    await page.locator('button', { hasText: 'Zmień loader' }).click();
    await until(() => !document.querySelector('.modal select').disabled);
    await page.locator('.modal .seg button', { hasText: /^Fabric$/ }).click();
    await page.locator('.modal .modal-foot .btn.primary').click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    await page.locator('.project').first().waitFor(); // the mods to browse
    assert.equal(await page.locator('.empty h3', { hasText: 'Ta instancja to czysty Minecraft' }).count(), 0);
    assert.equal(await page.locator('.instance-pick small').innerText(), 'Minecraft 1.8.9 · Fabric');
  });
});

ui('a crash of an instance that is not the selected one: Konsola opens on that instance, with the explanation', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await page.evaluate(() => {
      HS.state.running.set('survival', 'running');
      HS.bus.emit('game');
    });
    await nav('Mody'); // „Hammer” is selected, „Survival z ekipą” is in the game
    await page.evaluate(() => window.__emit('game:state', { instanceId: 'survival', state: 'crashed', crash: { title: 'Zabrakło pamięci RAM', hints: ['Zwiększ pamięć RAM w zakładce Optymalizacja.'], details: 'java.lang.OutOfMemoryError: Java heap space' } }));
    await page.locator('.crash h3', { hasText: 'Zabrakło pamięci RAM' }).waitFor();
    assert.equal(await page.locator('.page-head h1').innerText(), 'Konsola');
    assert.equal(await page.locator('.instance-pick b').innerText(), 'Survival z ekipą');
  });
});

ui('Escape closes only the window on top', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Mody');
    await page.locator('.seg button', { hasText: 'Paczki modów' }).click();
    await page.locator('.project h3').first().click();
    await page.locator('.modal .installed-row .btn.sm').first().click(); // „Zainstalować …?” over the modpack's window
    await until(() => document.querySelectorAll('#modal-root .overlay').length === 2);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#modal-root .overlay').count(), 1, 'the question is gone, the window under it stays');
    assert.equal(await page.locator('.modal h2', { hasText: 'Zainstalować' }).count(), 0);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#modal-root .overlay').count(), 0);
  });
});

ui('Optymalizacja: the summary names the instance that was optimised, also when another one was picked meanwhile', async () => {
  const patch = () => {
    const apply = window.hs.optimizer.apply;
    window.hs.optimizer.apply = (...args) => new Promise((resolve) => (window.__letGo = () => resolve(apply(...args))));
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Optymalizacja');
    // the page's own button – the FPS test's advice below may show another one with the same words a moment later
    await page.locator('button[data-install="all"]').click();
    await until(() => typeof window.__letGo === 'function');
    await page.evaluate(() => HS.state.selectInstance('survival'));
    await page.evaluate(() => window.__letGo());
    await page.locator('.modal').waitFor();
    assert.equal(await page.locator('.modal .muted').first().innerText(), 'Oto, co launcher zrobił dla „Hammer” – i po co:');
  });
});

ui('Optymalizacja: „Szybko” with the state of the instance and six sections – every old card is still there, in both window sizes', async () => {
  for (const [width, height] of [[1366, 768], [1040, 660]]) {
    await withLauncher({ width, height }, async ({ page, nav, until }) => {
      await nav('Optymalizacja');
      await until(() => document.querySelectorAll('.opt-stat').length === 6 && !/Sprawdzam/.test(document.querySelector('.opt-stats').textContent));
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-stat small')].map((x) => x.textContent)), ['Mody FPS', 'Grafika', 'Pamięć', 'Flagi Javy', 'Kontrola modów', 'Przed startem']);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-tab')].map((b) => b.dataset.section)), ['mods', 'extras', 'gfx', 'java', 'system', 'fps']);
      assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.opt-tab')].map((b) => Math.round(b.getBoundingClientRect().top))).size), 1, `${width} px: the tabs stand in one row`);
      // the one big button is on the first screen, and a healthy instance has no „Do sprawdzenia”
      const all = await page.locator('button[data-install="all"]').boundingBox();
      assert.ok(all.y + all.height < height, `${width}×${height}: „Zoptymalizuj wszystko” without scrolling`);
      assert.equal(await page.locator('.opt-notes').count(), 0);
      // each section shows its own cards – nothing of the old page is lost
      const marks = {
        mods: ['.tier-head', 'label.check'],
        extras: ['.opt-extra'],
        gfx: ['.preset', '.shader-card'],
        java: ['.ram input', '.opt-ram-how', 'button:has-text("Pokaż flagi")'],
        system: ['[data-tour="priority"]', '[data-tour="gpu"]', '[data-tour="laptop"]', '[data-tour="laptop-level"]', '[data-tour="power"]', '[data-tour="after"]'],
        fps: ['.bench'],
      };
      for (const [key, list] of Object.entries(marks)) {
        await page.locator(`.opt-tab[data-section="${key}"]`).click();
        await until((k) => document.querySelector('.opt-section')?.dataset.section === k && document.querySelector('.opt-tab.on')?.dataset.section === k, key);
        for (const mark of list) {
          await page.locator('.opt-section').locator(mark).first().waitFor({ state: 'attached' });
        }
        assert.equal(await page.evaluate(() => { const v = document.getElementById('view'); return v.scrollWidth <= v.clientWidth + 1; }), true, `${key} at ${width} px: nothing wider than the page`);
        assert.equal(await page.evaluate(() => [...document.querySelectorAll('#view .card')].every((c) => c.getBoundingClientRect().right <= document.getElementById('view').getBoundingClientRect().right + 1)), true, `${key} at ${width} px: no card sticks out`);
      }
      // a tile of the state leads to its section; the section is remembered when the page is opened again
      // (the six tiles and the computer are behind one line with six lights: it says at once how many are fine)
      assert.equal(await page.locator('.opt-more').getAttribute('open'), null);
      assert.equal(await page.locator('.opt-lights i').count(), 6);
      assert.match(await page.locator('.opt-more-text').textContent(), /^(W porządku: \d z 6|Wszystko w porządku)$/);
      await page.locator('.opt-more > summary').click();
      await page.locator('.opt-stat', { hasText: 'Grafika' }).click();
      await until(() => document.querySelector('.opt-tab.on')?.dataset.section === 'gfx');
      await nav('Graj');
      await nav('Optymalizacja');
      await until(() => document.querySelector('.opt-tab.on')?.dataset.section === 'gfx');
    });
  }
});

ui('Optymalizacja: „Słaby komp / laptop” and „Potato graphics” – what they do and cost, a report, and one click back', async () => {
  const patch = () => {
    const boost = window.hs.optimizer.boost;
    window.__boosts = [];
    window.hs.optimizer.boost = async (id, opts) => {
      window.__boosts.push({ id, ...opts });
      if (window.__boostFails) throw new Error('Najpierw zamknij grę – zapisuje ustawienia jeszcze raz przy wyjściu.');
      return boost(id, opts);
    };
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Optymalizacja');
    await until(() => document.querySelectorAll('.opt-boost').length === 2);
    const texts = await page.evaluate(() => [...document.querySelectorAll('.opt-boost p')].map((p) => p.textContent));
    assert.match(texts[0], /Tracisz ładny obraz i daleki widok/, 'the price is said before the click');
    for (const t of texts) assert.doesNotMatch(t, /\+?\d+ ?(%|FPS)/, 'no numbers nobody measured on this computer');
    // the mode: asked once, then a report with every mod and its reason
    await page.locator('.opt-boost.weak button.primary').click();
    await page.locator('.modal .opt-added li').first().waitFor();
    assert.deepEqual(await page.evaluate(() => window.__boosts), [{ id: 'hammershop', weak: true }]);
    const report = await page.locator('.modal').innerText();
    assert.match(report, /Twoje poprzednie ustawienia są zapisane/);
    assert.match(report, /RenderScale/);
    assert.match(report, /Świat widać tylko z bliska/);
    assert.doesNotMatch(report, /\+\d+ FPS|\d+ FPS więcej/);
    await page.keyboard.press('Escape');
    await until(() => document.querySelector('.opt-boost.weak.on') && /Najniższa/.test(document.querySelector('.opt-stats').textContent));
    await page.locator('.opt-more > summary').click();
    assert.match(await page.locator('.opt-stats').innerText(), /3 GB · z trybu/, 'the memory is the mode’s, not „ręcznie”');
    // Potato is a switch of its own; a refusal puts it back
    await page.evaluate(() => (window.__boostFails = true));
    await page.locator('.opt-boost.potato label.switch').click();
    await page.locator('.toast', { hasText: 'Najpierw zamknij grę' }).waitFor();
    assert.equal(await page.locator('.opt-boost.potato input').isChecked(), false);
    await page.evaluate(() => (window.__boostFails = false));
    await page.locator('.opt-boost.potato label.switch').click();
    await until(() => document.querySelector('.opt-boost.potato.on') && document.querySelector('.opt-boost.potato input').checked);
    // „Zoptymalizuj wszystko” would take the mode's place: it asks, and „Anuluj” changes nothing
    await page.locator('button[data-install="all"]').click();
    await page.locator('.modal button', { hasText: 'Anuluj' }).click();
    assert.equal(await page.locator('.opt-boost.weak.on').count(), 1);
    // one click back
    await page.locator('.opt-boost.weak button', { hasText: 'Wróć do poprzednich ustawień' }).click();
    await page.locator('.toast', { hasText: 'Wróciły Twoje poprzednie ustawienia' }).waitFor();
    await until(() => !document.querySelector('.opt-boost.weak.on') && document.querySelector('.opt-boost.potato.on'));
    assert.match(await page.locator('.opt-stats').innerText(), /4 GB · auto/);
    assert.deepEqual((await page.evaluate(() => window.__boosts)).at(-1), { id: 'hammershop', weak: false });
  });
});

ui('Szukaj finds the cards of Optymalizacja in whatever section they are', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    for (const [words, mark] of [['potato', '.opt-boost.potato.spotlit'], ['slaby komp', '.opt-boost.weak.spotlit'], ['flagi javy', '.opt-section[data-section="java"] .card.spotlit']]) {
      await nav('Graj');
      await page.keyboard.press('Control+k');
      await page.keyboard.type(words);
      await page.waitForTimeout(250);
      await page.keyboard.press('Enter');
      await until((m) => document.querySelector(m), mark);
    }
  });
});

ui('Optymalizacja: „Ulepszenia gry” are switches of their own – „Zoptymalizuj wszystko” reports what it added and why, and adds none of them', async () => {
  const record = () => {
    const apply = window.hs.optimizer.apply;
    window.__applied = [];
    window.hs.optimizer.apply = (id, opts) => (window.__applied.push(JSON.parse(JSON.stringify(opts))), apply(id, opts));
  };
  await withLauncher({ patch: record }, async ({ page, nav, until }) => {
    await nav('Optymalizacja');
    await page.locator('.opt-tab[data-section="extras"]').click();
    await until(() => document.querySelectorAll('.opt-extra').length >= 10);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-section .tier-head b')].map((b) => b.textContent)), ['Wygląd', 'Dźwięk', 'Wygoda']);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-extra.on')].map((r) => r.dataset.extra)), ['modmenu', 'appleskin']);
    // a mod with no build for this game version has no switch, only the reason
    assert.equal(await page.locator('.opt-extra.na label.switch').count(), 0);
    assert.match(await page.locator('.opt-extra.na .state').first().innerText(), /^Brak dla /);
    // the honest warning beside a heavy one
    assert.match(await page.locator('.opt-extra[data-extra="distanthorizons"] .opt-extra-note').innerText(), /Tylko mocny komputer/);

    await page.locator('.opt-extra[data-extra="fallingleaves"] label.switch').click();
    await until(() => document.querySelector('.opt-extra.on[data-extra="fallingleaves"]'));
    assert.deepEqual(await page.evaluate(() => window.__applied), [{ extras: { on: ['fallingleaves'] } }], 'one switch – one small job, nothing else');
    await page.locator('.toast', { hasText: 'Włączono: Falling Leaves.' }).waitFor();
    assert.match(await page.locator('.opt-tab[data-section="extras"]').innerText(), /3/, 'the tab counts what is on');

    // „Zoptymalizuj wszystko”: never an „Ulepszenie gry”, and a report that says what and why
    await page.evaluate(() => ((window.__applied = []), (document.getElementById('view').scrollTop = 0)));
    await page.locator('button[data-install="all"]').click();
    await page.locator('.modal .opt-added li').first().waitFor();
    const sent = await page.evaluate(() => window.__applied);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].extras, undefined);
    assert.equal(sent[0].mods, true);
    const added = await page.evaluate(() => [...document.querySelectorAll('.modal .opt-added li')].map((li) => [li.querySelector('b').textContent, li.querySelector('span').textContent]));
    assert.ok(added.length >= 3 && added.every(([name, why]) => name.length > 2 && why.length > 15), `each added mod with its reason: ${JSON.stringify(added)}`);
    assert.ok(!added.some(([name]) => /Falling Leaves|AppleSkin|Mod Menu/.test(name)));
    const report = await page.locator('.modal').innerText();
    assert.match(report, /Oto, co launcher zrobił dla „Hammer” – i po co:/);
    assert.match(report, /Kontrola modów: bez problemów/);
    assert.doesNotMatch(report, /\d ?%|\+\d+ FPS/, 'no promised numbers');
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-extra.on')].map((r) => r.dataset.extra).sort()), ['appleskin', 'fallingleaves', 'modmenu']);

    // off: the file is only switched off
    await page.evaluate(() => (window.__applied = []));
    await page.locator('.opt-extra[data-extra="fallingleaves"] label.switch').click();
    await until(() => !document.querySelector('.opt-extra.on[data-extra="fallingleaves"]'));
    assert.deepEqual(await page.evaluate(() => window.__applied), [{ extras: { off: ['fallingleaves'] } }]);
  });

  // a game version or loader the set was never started on: no switches, and the page says where it was
  const untested = () => {
    const plan = window.hs.optimizer.plan;
    window.hs.optimizer.plan = async (id, opts) => (opts?.extras ? { supported: false, untested: true, started: { loaders: ['fabric'], versions: ['1.21.1', '26.4.1'] }, groups: [], mods: [] } : plan(id, opts));
  };
  for (const lang of ['pl', 'en']) {
    await withLauncher({ patch: untested, lang }, async ({ page, nav, until }) => {
      await nav(lang === 'en' ? 'Optimization' : 'Optymalizacja');
      await page.locator('.opt-tab[data-section="extras"]').click();
      const text = await until(() => {
        const t = document.querySelector('.opt-section .empty')?.innerText ?? '';
        return /1\.21\.1, 26\.4\.1/.test(t) && (document.documentElement.lang !== 'en' || /Checked so far/.test(t)) ? t : null;
      });
      assert.equal(await page.locator('.opt-extra').count(), 0);
      if (lang === 'pl') assert.match(text, /Jeszcze nie dla tej instancji[\s\S]*Na razie sprawdziliśmy Fabric na Minecrafcie 1\.21\.1, 26\.4\.1\. Ta instancja ma Fabric /);
      else assert.doesNotMatch(await page.locator('.opt-section').innerText(), /[ąćęłńóśźż]|Jeszcze|sprawdzi/i, 'no Polish left');
    });
  }
});

ui('Optymalizacja: „Do sprawdzenia” – mods that fight each other fixed with one click, warnings before a start with their own fix', async () => {
  const jar = (file, modId, title, versionNumber) => ({ file, modId, title, versionNumber, enabled: true });
  const health = {
    conflicts: require('../src/main/modcheck').check(
      { id: 'hammershop', loader: 'fabric', mcVersion: '1.21.1', dir: '/nowhere' },
      [jar('hammer-client-2.7.2.jar', 'hammerclient', 'Hammer Client', '2.7.2'), jar('OptiFine_1.21.1_HD_U_J1.jar', 'optifine', 'OptiFine', 'HD_U_J1'), jar('sodium-fabric-0.6.5+mc1.21.1.jar', 'sodium', 'Sodium', '0.6.5'), jar('lithium-fabric-0.13.0.jar', 'lithium', 'Lithium', '0.13.0'), jar('lithium-fabric-0.14.3.jar', 'lithium', 'Lithium', '0.14.3')],
      { loaders: () => ['fabric'] },
    ),
    warnings: require('../src/main/preflight').check({ memoryMb: 12288, advisedMb: 4096, totalMem: 16 * 1024 ** 3, freeMem: 14 * 1024 ** 3, diskFree: 3.8 * 1024 ** 3, modCount: 16, viewDistance: 24, gpuClass: 'integrated', packs: [] }),
  };
  assert.deepEqual(health.conflicts.map((c) => c.key), ['old-hammer', 'optifine-sodium', 'duplicate:lithium']);
  assert.deepEqual(health.warnings.map((w) => w.key), ['ram-over', 'disk', 'view']);
  const patch = (h) => {
    window.__optHealth = h;
    window.__calls = [];
    const update = window.hs.instances.update;
    window.hs.instances.update = (id, p) => (window.__calls.push(['memory', p.memoryMb]), update(id, p));
    window.hs.gameOptions.write = async (id, p) => (window.__calls.push(['view', p.renderDistance]), {});
  };
  for (const lang of ['pl', 'en']) {
    await withLauncher({ patch, arg: health, lang }, async ({ page, nav, until }) => {
      await nav(lang === 'en' ? 'Optimization' : 'Optymalizacja');
      await until(() => document.querySelectorAll('.opt-note').length === 6);
      if (lang === 'en') {
        await until(() => /Needs a look/.test(document.querySelector('.opt-notes')?.innerText ?? '') && !/Kontrola|Napraw|Ustaw/.test(document.querySelector('.opt-notes').innerText));
        const text = await page.locator('.opt-notes').innerText();
        assert.match(text, /Mod check/i);
        assert.match(text, /Before you start/i);
        assert.match(text, /OptiFine and Sodium together/);
        assert.match(text, /Set distance 10/);
        assert.doesNotMatch(text.replace(/[^\n]*\.jar[^\n]*/g, ''), /[ąćęłńóśźż]/i, 'no Polish left');
        return;
      }
      // the state tiles say it too, and lead to the list
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-stat')].slice(4).map((t) => [t.className.replace('opt-stat ', ''), t.querySelector('b').textContent])), [['bad', 'Napraw: 3'], ['warn', 'Uwagi: 2']]);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-note b')].map((b) => b.textContent)), [...health.conflicts.map((c) => c.title), ...health.warnings.map((w) => w.title)]);
      assert.equal(await page.evaluate(() => { const n = document.querySelector('.opt-notes').getBoundingClientRect(); const v = document.getElementById('view').getBoundingClientRect(); return n.right <= v.right + 1; }), true);
      // one finding fixed: only its file is switched off
      await page.locator('.opt-note', { hasText: 'OptiFine i Sodium naraz' }).locator('button[data-install="fix"]').click();
      await until(() => document.querySelectorAll('.opt-note').length === 5);
      await page.locator('.toast', { hasText: 'Wyłączono: OptiFine. Włączysz je z powrotem w Mody → Zainstalowane.' }).waitFor();
      // „Napraw wszystko (2)” takes the rest of the mod problems; the warnings stay
      await page.locator('.opt-notes .card-head button[data-install="fix"]', { hasText: 'Napraw wszystko (2)' }).click();
      await until(() => document.querySelectorAll('.opt-note').length === 3 && !document.querySelector('.opt-notes button[data-install="fix"]'));
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.opt-stat')].slice(4).map((t) => t.querySelector('b').textContent)), ['W porządku', 'Uwagi: 2']);
      // a warning's own fix: the advised memory, the advised render distance
      await page.locator('.opt-note', { hasText: 'Gra ma 12 GB z 16 GB całej pamięci' }).locator('button', { hasText: 'Ustaw 4 GB' }).click();
      await until(() => window.__calls.length === 1);
      await page.locator('.opt-note', { hasText: 'Zasięg widzenia 24' }).locator('button', { hasText: 'Ustaw zasięg 10' }).click();
      assert.deepEqual(await until(() => window.__calls.length === 2 && window.__calls), [['memory', 4096], ['view', 10]]);
    });
  }
});

ui('Optymalizacja: the game drew on the weak card – the steps to give Java the fast one, also from the note above the game', async () => {
  const weakCard = () => {
    const info = window.hs.optimizer.info;
    window.hs.optimizer.info = async (id) => ({ ...(await info(id)), gameGpu: { name: 'Intel UHD Graphics 620', kind: 'integrated', strong: 'NVIDIA GeForce RTX 3060 Laptop GPU', wrong: true, java: 'C:\\hl\\runtime\\java-21\\bin\\javaw.exe', at: 1 } });
    window.hs.app.gpuSettings = async () => (window.__gpuSettings = (window.__gpuSettings ?? 0) + 1);
  };
  for (const lang of ['pl', 'en']) {
    await withLauncher({ patch: weakCard, lang }, async ({ page, nav, until }) => {
      await nav(lang === 'en' ? 'Optimization' : 'Optymalizacja');
      const help = page.locator('.gpu-help');
      await help.waitFor();
      // (the English words are put in by the translation pass a moment after the plate is drawn)
      if (lang === 'en') await until(() => /weaker graphics card/.test(document.querySelector('.gpu-help')?.innerText ?? '') && !/Ostatnio/.test(document.querySelector('.gpu-help').innerText));
      const text = await help.innerText();
      if (lang === 'pl') {
        assert.match(text, /Gra działa na słabszej karcie graficznej/);
        assert.match(text, /Ostatnio: Intel UHD Graphics 620 – a komputer ma też NVIDIA GeForce RTX 3060 Laptop GPU\./);
        assert.match(text, /Wysoka wydajność/);
        await help.locator('button', { hasText: 'Ustawienia grafiki Windows' }).click();
        assert.equal(await until(() => window.__gpuSettings), 1, 'Windows’ own graphics page');
        assert.equal(await help.locator('button', { hasText: 'Kopiuj ścieżkę Javy' }).count(), 1);
      } else {
        assert.match(text, /The game runs on the weaker graphics card/);
        assert.match(text, /Last time: Intel UHD Graphics 620 – but the computer also has NVIDIA GeForce RTX 3060 Laptop GPU\./);
        assert.doesNotMatch(text, /[ąćęłńóśźż]|Ostatnio|Kliknij|karta/i, 'no Polish left');
      }
      // Nothing wider than its card.
      assert.equal(await page.evaluate(() => { const b = document.querySelector('.gpu-help'); return b.scrollWidth <= b.clientWidth + 1; }), true);
    });
  }
  // From the note above the game: another page → straight to Optymalizacja, the steps on the screen.
  await withLauncher({ patch: weakCard }, async ({ page, nav, until }) => {
    await nav('Skórka');
    await page.evaluate(() => window.__emit('gpu:help', { instanceId: 'hammershop' }));
    await page.locator('.gpu-help').waitFor();
    assert.equal(await until(() => { const r = document.querySelector('.gpu-help').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), true, 'scrolled into view');
    // In front of the launcher the window says it itself, with a way to the steps.
    await nav('Graj');
    await page.evaluate(() => window.__emit('game:gpu', { instanceId: 'hammershop', name: 'Intel UHD Graphics 620', strong: 'NVIDIA GeForce RTX 3060 Laptop GPU', wrong: true }));
    const toast = page.locator('.toast', { hasText: 'słabszej karcie graficznej' });
    await toast.waitFor();
    await toast.locator('button', { hasText: 'Jak naprawić' }).click();
    await page.locator('.gpu-help').waitFor();
    // The fast card: only a quiet line which card it was.
  });
  const fastCard = () => {
    const info = window.hs.optimizer.info;
    window.hs.optimizer.info = async (id) => ({ ...(await info(id)), gameGpu: { name: 'NVIDIA GeForce RTX 3060 Laptop GPU', kind: 'highend', strong: 'NVIDIA GeForce RTX 3060 Laptop GPU', wrong: false, java: null, at: 1 } });
  };
  await withLauncher({ patch: fastCard }, async ({ page, nav }) => {
    await nav('Optymalizacja');
    assert.equal(await page.locator('.opt-tab.on').getAttribute('data-section'), 'mods', 'the fast card: the page opens as always');
    await page.locator('.opt-tab[data-section="system"]').click(); // (the graphics card's row lives in „System i laptop”)
    await page.locator('.gpu-seen').waitFor();
    assert.equal(await page.locator('.gpu-seen').innerText(), 'Ostatnio gra rysowała na: NVIDIA GeForce RTX 3060 Laptop GPU');
    assert.equal(await page.locator('.gpu-help').count(), 0);
  });
});

ui('Optymalizacja without any instance: after „Nowa instancja” the page is there for it', async () => {
  const patch = () => {
    window.hs.instances.list = async () => window.__made ?? [];
    window.hs.instances.create = async (data) => (window.__made = [{ id: 'nowa', playTimeMs: 0, lastPlayed: null, ...data }])[0];
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Optymalizacja');
    await page.locator('.empty button', { hasText: 'Nowa instancja' }).click();
    await until(() => !document.querySelector('.modal select').disabled);
    await page.locator('.modal .modal-foot .btn.primary').click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    await page.locator('button[data-install="all"]', { hasText: 'Zoptymalizuj wszystko' }).waitFor();
    assert.equal(await page.locator('.empty h3', { hasText: 'Brak instancji' }).count(), 0);
  });
});

ui('GRAJ clicked twice in a row starts the game once', async () => {
  const patch = () => {
    // A slow disk: saving the selected instance takes a moment – long enough for the second click.
    const set = window.hs.settings.set;
    window.hs.settings.set = (p) => new Promise((resolve) => (window.__held ??= []).push(() => resolve(set(p))));
    window.__launches = 0;
    let preparing = false;
    window.hs.game.launch = async () => {
      window.__launches += 1;
      if (preparing) throw new Error('Gra jest już przygotowywana.'); // what the launcher answers to a second start
      preparing = true;
      return new Promise(() => {});
    };
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await page.locator('.play-btn').dblclick();
    await page.evaluate(() => window.__held.splice(0).forEach((save) => save()));
    await until(() => window.__launches > 0);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    assert.equal(await page.evaluate(() => window.__launches), 1);
    assert.equal(await page.evaluate(() => HS.state.running.get('hammershop')), 'preparing');
    assert.equal((await page.locator('.play-btn').innerText()).trim(), 'PRZYGOTOWANIE');
    assert.equal(await page.locator('.toast.err').count(), 0);
  });
});

ui('a long instance name at the smallest window: the switcher is cut with „…”, nothing runs off the page', async () => {
  const patch = () => {
    const list = window.hs.instances.list;
    window.hs.instances.list = async () => (await list()).map((i) => (i.id === 'hammershop' ? { ...i, name: 'M'.repeat(48) } : i)); // 48 = the longest name an instance can have
  };
  await withLauncher({ patch, width: 1040, height: 660 }, async ({ page, nav, until }) => {
    for (const title of ['Graj', 'Mody', 'Serwery', 'Światy', 'Optymalizacja', 'Galeria', 'Konsola']) {
      await nav(title);
      // (Mody, Światy and Galeria are tabs of the instance's own page: its name is the switcher there)
      const own = ['Mody', 'Światy', 'Galeria'].includes(title) ? '.hub-switch' : '.instance-pick';
      await page.locator(own).first().waitFor();
      const box = await page.evaluate((sel) => {
        const view = document.getElementById('view').getBoundingClientRect();
        const pick = document.querySelector(`#view ${sel}`).getBoundingClientRect();
        const head = document.querySelector('#view .page-head h1')?.getBoundingClientRect();
        return { scroll: document.getElementById('view').scrollWidth - document.getElementById('view').clientWidth, over: Math.round(pick.right - view.right), headWidth: head && head.width > 1 ? Math.round(head.width) : null };
      }, own);
      assert.equal(box.scroll, 0, `${title}: the page does not scroll sideways`);
      assert.ok(box.over <= 0, `${title}: the instance switcher ends inside the page (${box.over}px over)`);
      if (box.headWidth != null) assert.ok(box.headWidth >= 120, `${title}: the heading keeps its room (${box.headWidth}px)`);
    }
  });
});

ui('a name without spaces wraps in a window and in a message – the close button stays, nothing scrolls sideways', async () => {
  const patch = () => {
    const instances = window.hs.instances.list;
    const worlds = window.hs.worlds.list;
    window.hs.instances.list = async () => (await instances()).map((i) => (i.id === 'hammershop' ? { ...i, name: 'M'.repeat(48) } : i));
    window.hs.worlds.list = async (id) => (await worlds(id)).map((w, n) => (n === 0 ? { ...w, name: 'W'.repeat(64), folder: 'W'.repeat(64) } : w));
  };
  await withLauncher({ patch, width: 1040, height: 660 }, async ({ page, nav, until }) => {
    /** How far the newest window's content reaches past its right edge, and how far its text scrolls sideways. */
    const spill = () =>
      page.evaluate(() => {
        const box = [...document.querySelectorAll('#modal-root .modal')].at(-1);
        const body = box.querySelector('.modal-body');
        const right = Math.max(...[...box.querySelectorAll('.modal-head *')].map((el) => el.getBoundingClientRect().right));
        return { head: Math.max(0, Math.round(right - box.getBoundingClientRect().right)), body: body.scrollWidth - body.clientWidth };
      });
    await page.evaluate(() => HS.editInstance(HS.state.instance)); // „Edytuj: MMMM…”
    await page.locator('.modal').waitFor();
    assert.deepEqual(await spill(), { head: 0, body: 0 }, 'the title of „Edytuj”');
    await page.keyboard.press('Escape');

    await nav('Światy');
    await page.locator('.world-row .row-acts .danger').first().click(); // „Usunąć świat?” with the name in its text
    await page.locator('.modal').waitFor();
    assert.deepEqual(await spill(), { head: 0, body: 0 }, 'the text of „Usunąć świat?”');
    await page.locator('.modal .btn.danger').click();
    await page.locator('.toast.ok').waitFor(); // „Świat „WWWW…” jest w koszu.”
    const toast = await page.evaluate(() => {
      const el = document.querySelector('.toast.ok');
      return Math.round(Math.max(...[...el.querySelectorAll('*')].map((x) => x.getBoundingClientRect().right)) - el.getBoundingClientRect().right);
    });
    assert.ok(toast <= 0, `the message keeps its text inside (${toast}px over)`);
  });
});

ui('Enter after a click on „Usuń” does not ask the same question again on top (nor confirm it); the same for the screenshot viewer', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Serwery');
    await until(() => document.querySelectorAll('.server-row').length > 0 && document.querySelectorAll('.server-row .spinner').length <= 1);
    const servers = await page.locator('.server-row').count();
    await page.locator('.server-row .row-acts .danger').first().click(); // the click leaves the keyboard on that button
    await page.locator('.modal').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    assert.equal(await page.locator('#modal-root .overlay').count(), 1, 'one „Usunąć serwer z listy?”');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.server-row').count(), servers, 'nothing was removed');

    await nav('Galeria');
    await page.locator('.shot').first().click();
    await page.locator('.lightbox').waitFor();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.lightbox').count(), 1, 'one viewer');
  });
});

ui('English: a name the player typed stays as typed, also when it is a word of the dictionary („Mody”, „Serwery”)', async () => {
  const patch = () => {
    const list = window.hs.instances.list;
    const read = window.hs.invite.read;
    const named = (i) => (i.id === 'hammershop' ? { ...i, name: 'Mody' } : i.id === 'survival' ? { ...i, name: 'Serwery' } : i);
    window.hs.instances.list = async () => (await list()).map(named);
    window.hs.invite.read = async (input) => {
      const info = await read(input);
      return { ...info, fits: info.fits.map(named) };
    };
  };
  await withLauncher({ patch, lang: 'en' }, async ({ page, nav, until }) => {
    const texts = (selector) => page.evaluate((sel) => (window.HS_I18N.flush(), [...document.querySelectorAll(sel)].map((el) => el.textContent.trim())), selector);
    // (through texts(): the page is translated on the next frame, which a busy machine may not have drawn yet)
    assert.deepEqual(await texts('.play-btn'), ['PLAY'], 'the page is in English');
    assert.deepEqual(await texts('.instance-pick b'), ['Mody']);
    await page.locator('.instance-pick').click();
    assert.deepEqual((await texts('.menu button span.ellipsis')).slice(0, 2), ['Mody', 'Serwery']);
    await page.locator('.tb-drag').click();
    await page.evaluate(() => HS.inviteUi.fromLink('hammer://join?server=ola.example.pl&name=Serwer%20Oli&mc=1.21.1&loader=fabric'));
    assert.deepEqual(await texts('.modal .pick-row b'), ['Mody', 'Fabulously Optimized', 'Create a new instance']);
  });
});

/* „Duplikuj” on a big instance: the launcher answers when the copy is complete; meanwhile it says the copy exists
   ('instances:changed') and how far it is ('task:progress', scope 'copy'). The test lets the copy end itself. */
function slowDuplicate() {
  const list = window.hs.instances.list;
  window.__made = null;
  window.__asked = [];
  window.hs.instances.list = async () => [...(await list()), ...(window.__made ? [{ ...window.__made }] : [])];
  window.hs.instances.duplicate = (id) =>
    new Promise((resolve) => {
      window.__asked.push(id);
      window.__made = { id: 'hammer-kopia', name: 'Hammer (kopia)', mcVersion: '1.21.1', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, playTimeMs: 0, lastPlayed: null, pending: 'copy' };
      window.__emit('instances:changed', { instanceId: 'hammer-kopia' });
      window.__emit('task:progress', { scope: 'copy', instanceId: 'hammer-kopia', label: 'Kopiowanie instancji „Hammer”', done: 0, total: 0 });
      window.__letGo = () => {
        delete window.__made.pending;
        window.__emit('task:progress', { scope: 'copy', instanceId: 'hammer-kopia', label: 'Kopiowanie instancji „Hammer”', done: 1, total: 1 });
        window.__emit('instances:changed', { instanceId: 'hammer-kopia' });
        resolve({ ...window.__made });
      };
    });
}

ui('„Duplikuj”: says what stays with the original, then the copy is on the list – „Kopiowanie…”, its bar moving, Graj and Usuń blocked until it is done', async () => {
  await withLauncher({ patch: slowDuplicate }, async ({ page, nav, until }) => {
    await nav('Instancje');
    const original = page.locator('.inst-card', { hasText: 'Hammer' }).first();
    await original.locator('.more').click();
    await page.locator('.menu button', { hasText: 'Duplikuj' }).click();
    const ask = page.locator('.modal');
    await ask.waitFor();
    assert.match(await ask.innerText(), /Zduplikować instancję\?[\s\S]*Launcher skopiuje „Hammer” razem z modami, światami i ustawieniami\. Logi, raporty awarii, kopie zapasowe światów, zrzuty ekranu i wyniki testów FPS zostają przy oryginale\./);
    await ask.locator('.btn.primary', { hasText: 'Duplikuj' }).click();
    const copy = page.locator('.inst-card.making');
    await copy.waitFor();
    assert.match(await copy.innerText(), /Hammer \(kopia\)[\s\S]*Kopiowanie…/);
    assert.equal(await copy.locator('.foot .btn.primary').isDisabled(), true, 'Graj waits for the copy');
    assert.equal(await copy.locator('.making-bar .progress.indeterminate').count(), 1, 'the files are still being counted');
    // The bar follows the launcher – and only the bar changes (the card under the mouse stays the same element).
    const card = await copy.elementHandle();
    await page.evaluate(() => window.__emit('task:progress', { scope: 'copy', instanceId: 'hammer-kopia', label: 'Kopiowanie instancji „Hammer”', done: 450, total: 1000 }));
    assert.equal((await copy.locator('.making-bar span').innerText()).trim(), '45%');
    assert.equal(await card.evaluate((el) => el.isConnected), true);
    // Its menu: only the folder opens; Graj, Duplikuj and Usuń wait.
    await copy.locator('.more').click();
    const item = (label) => page.locator('.menu button', { hasText: label }).first();
    for (const label of ['Graj', 'Edytuj', 'Duplikuj', 'Usuń']) assert.equal(await item(label).isDisabled(), true, label);
    assert.equal(await item('Otwórz folder').isDisabled(), false);
    assert.equal(await item('Usuń').getAttribute('title'), 'Poczekaj, aż launcher skończy kopiować tę instancję.');
    await page.keyboard.press('Escape');
    await page.locator('.tb-drag').click();
    // The Graj screen: the copy can be picked, but GRAJ waits for it.
    await page.evaluate(() => HS.state.selectInstance('hammer-kopia'));
    await nav('Graj');
    assert.equal((await page.locator('.play-btn').innerText()).trim(), 'KOPIOWANIE');
    assert.equal(await page.locator('.play-btn').isDisabled(), true);
    assert.match(await page.locator('.play-progress').innerText(), /Launcher kopiuje tę instancję…/);
    // Done: an instance like the others, and a message says so.
    await page.evaluate(() => window.__letGo());
    await until(() => document.querySelector('.play-btn')?.textContent.trim() === 'GRAJ');
    assert.equal(await page.locator('.play-btn').isDisabled(), false);
    assert.match(await page.locator('.toast.ok').innerText(), /Gotowe – kopia „Hammer \(kopia\)” jest na liście instancji\./);
    await nav('Instancje');
    assert.equal(await page.locator('.inst-card.making').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.__asked), ['hammershop'], 'one copy');
  });
});

ui('a modpack being installed: „Instalowanie…” on its card and in the Graj switcher, GRAJ waits until it is done', async () => {
  const patch = () => {
    const list = window.hs.instances.list;
    window.hs.instances.list = async () => [...(await list()), { id: 'cobblemon', name: 'Cobblemon Official', mcVersion: '1.21.1', loader: 'fabric', icon: 'star', playTimeMs: 0, lastPlayed: null, modpack: { name: 'Cobblemon Official', version: '1.6.1' }, pending: 'modpack' }];
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await page.locator('.instance-pick').click();
    assert.match(await page.locator('.menu button', { hasText: 'Cobblemon Official' }).innerText(), /instalowanie…/);
    await page.locator('.menu button', { hasText: 'Cobblemon Official' }).click();
    await until(() => document.querySelector('.play-btn')?.textContent.trim() === 'INSTALOWANIE');
    assert.equal(await page.locator('.play-btn').isDisabled(), true);
    assert.match(await page.locator('.play-progress').innerText(), /Launcher instaluje tę paczkę modów…\s*GRAJ zadziała, gdy skończy/);
    await nav('Instancje');
    const card = page.locator('.inst-card.making');
    assert.match(await card.innerText(), /Cobblemon Official[\s\S]*Instalowanie…/);
    assert.equal(await card.locator('.foot .btn.primary').isDisabled(), true);
    await page.evaluate(() => window.__emit('task:progress', { scope: 'modpack', instanceId: 'cobblemon', label: 'Pobieranie plików paczki (61/148)', done: 61, total: 148 }));
    assert.equal((await card.locator('.making-bar span').innerText()).trim(), '41%');
    await card.locator('.more').click();
    assert.equal(await page.locator('.menu button', { hasText: 'Usuń' }).getAttribute('title'), 'Poczekaj, aż launcher skończy instalować tę paczkę modów.');
  });
});

/* A brand-new player: no instance, nobody signed in. The launcher makes the first instance, the player signs in on
   the start screen and plays – the window must stay alive through the sign-in (it used to freeze for good: the start
   screen draws itself again on 'accounts', and the event bus then called the new screen's listener, and so on). */
function newPlayer() {
  window.__noAccount = true;
  const first = { id: 'hammer', name: 'Hammer', mcVersion: '26.3', loader: 'fabric', icon: 'hammer', optimized: true, hammerClient: true, playTimeMs: 0, lastPlayed: null, createdAt: Date.now() };
  let made = false;
  window.__started = [];
  window.hs.instances.list = async () => (made ? [{ ...first }] : []);
  window.hs.instances.ensureDefault = async () => ((made = true), { ...first });
  const login = window.hs.accounts.login;
  window.hs.accounts.login = async () => ((window.__noAccount = false), login());
  window.hs.game.launch = async (id) => (window.__started.push(id), new Promise(() => {}));
}

ui('a new player: the first instance is made, „Zaloguj się” on the start screen signs in and the window keeps working – GRAJ starts the game', async () => {
  await withLauncher({ patch: newPlayer }, async ({ page, until }) => {
    await until(() => document.querySelector('.play-btn')?.textContent.trim() === 'GRAJ');
    assert.match(await page.locator('#toasts').innerText(), /Gotowa instancja „Hammer” \(Minecraft 26\.3\)\. Kliknij GRAJ!/);
    await page.locator('.login-cta button', { hasText: 'Zaloguj się' }).click();
    await until(() => document.querySelector('.account-chip .name b')?.textContent === 'HammerGracz');
    assert.match(await page.locator('#toasts').innerText(), /Zalogowano jako HammerGracz\. Miłej gry!/);
    assert.equal(await page.locator('.login-cta').count(), 0, 'the start screen is drawn again for the signed-in player');
    await page.locator('.play-btn').click();
    await until(() => window.__started.length === 1);
    assert.deepEqual(await page.evaluate(() => window.__started), ['hammer']);
  });
});

ui('a new player who clicks GRAJ before signing in gets the Microsoft sign-in – and the window keeps working after it', async () => {
  await withLauncher({ patch: newPlayer }, async ({ page, until }) => {
    await until(() => document.querySelector('.play-btn')?.textContent.trim() === 'GRAJ');
    await page.locator('.play-btn').click();
    await until(() => document.querySelector('.account-chip .name b')?.textContent === 'HammerGracz');
    assert.match(await page.locator('#toasts').innerText(), /Najpierw zaloguj się kontem Microsoft\./);
    assert.deepEqual(await page.evaluate(() => window.__started), [], 'the game waits for the next GRAJ');
    await page.locator('.play-btn').click();
    await until(() => window.__started.length === 1);
  });
});

ui('Hammer+: „Kup Hammer+” and „Przedłuż Hammer+” open Sklep → „Hammer+ i młotki” – the website only when the bot sells no plans', async () => {
  const patch = () => {
    window.__opened = [];
    window.hs.app.openExternal = async (url) => (window.__opened.push(url), true);
  };
  await withLauncher({ patch }, async ({ page, until }) => {
    await page.evaluate(() => HS.go('plus'));
    await page.locator('.plus-acts button', { hasText: 'Kup Hammer+' }).click();
    await until(() => document.querySelector('.shop-tab.on')?.dataset.tab === 'hammers' && document.querySelectorAll('#view .sm-plan[data-plan]').length === 4);
    await page.evaluate(() => window.__plus(true));
    await page.evaluate(() => HS.go('plus'));
    await until(() => document.querySelector('.plus-acts button')?.textContent.includes('Przedłuż Hammer+'));
    await page.locator('.plus-acts button', { hasText: 'Przedłuż Hammer+' }).click();
    await until(() => document.querySelector('.shop-tab.on')?.dataset.tab === 'hammers');
    assert.deepEqual(await page.evaluate(() => window.__opened), [], 'nothing opened in the browser');
  });
  // a bot that sells no plans: Hammer+ on the launcher's page of the website – not the plugin shop
  await withLauncher({ patch: [patch, () => (window.__noPlans = true)] }, async ({ page, until }) => {
    await page.evaluate(() => HS.go('plus'));
    await page.locator('.plus-acts button', { hasText: 'Kup Hammer+' }).click();
    await until(() => window.__opened.length === 1);
    assert.deepEqual(await page.evaluate(() => window.__opened), ['https://hammerclient.com/launcher#plus']);
  });
});

/* Samouczek (views/tour.js): the number of the step on the card, e.g. 4 for „4 / 19” – 0 while there is none. */
const tourStep = () => Number(/^(\d+) \//.exec(document.querySelector('.tour-count')?.textContent ?? '')?.[1] ?? 0);

ui('Samouczek: once for a player who has not seen it – Enter / arrows go through it, a click beside the card changes nothing, Esc skips it for good', async () => {
  const patch = () => window.hs.settings.set({ tutorialDone: false });
  await withLauncher({ patch }, async ({ page, until }) => {
    const step = (n) => until((k) => window.__tourStep() === k, n);
    await page.evaluate(`window.__tourStep = ${tourStep}`);
    await step(1);
    assert.equal(await page.locator('.tour-title').textContent(), 'Witaj w Hammer Launcherze!');
    assert.equal(await page.locator('.tour-count').textContent(), `1 / ${await page.evaluate(() => HS.tourUi.steps())}`);
    await page.keyboard.press('Enter');
    await step(2); // the account: cut out of the dim layer, with the ring around it
    await until(() => document.querySelectorAll('.tour-ring').length === 1 && document.querySelectorAll('.tour-dim mask g rect').length === 1);
    await page.keyboard.press('ArrowRight');
    await step(3);
    await page.keyboard.press('ArrowLeft');
    await step(2);
    await page.keyboard.press('ArrowRight');
    await step(3); // the rail
    assert.equal(await page.locator('.tour-title').textContent(), 'Osiem miejsc');
    await page.keyboard.press('ArrowRight');
    await step(4); // Szukaj in the title bar
    assert.equal(await page.locator('.tour-title').textContent(), 'Szukaj – wszystko pod ręką');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await step(6); // Instancje: the tour opened the tab
    await until(() => document.querySelector('.nav-item.active')?.textContent.includes('Instancje'));
    // the page behind does not take clicks while the tour is open – the card glows instead
    const tab = await page.locator('.nav-item', { hasText: 'Sklep' }).boundingBox();
    await page.mouse.click(tab.x + 30, tab.y + tab.height / 2);
    await until(() => document.querySelector('.tour-card.nudge') !== null);
    assert.match(await page.locator('.nav-item.active').textContent(), /Instancje/);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.tour'));
    assert.equal(await page.evaluate(() => window.hs.settings.get().then((s) => s.tutorialDone)), true, 'skipped = seen');
    await until(() => document.querySelector('.nav-item.active')?.textContent.includes('Graj')); // back where it started
  });
});

ui('Samouczek: „Pokaż samouczek” in Ustawienia plays it again, all the way to „Zaczynamy!”', async () => {
  await withLauncher({ width: 1040, height: 660 }, async ({ page, nav, until }) => {
    await page.evaluate(`window.__tourStep = ${tourStep}`);
    assert.equal(await page.locator('.tour').count(), 0, 'seen before: no tour at the start');
    await nav('Ustawienia');
    await page.locator('.set-cat', { hasText: 'O launcherze' }).click();
    await page.locator('button', { hasText: 'Pokaż samouczek' }).click();
    await until(() => window.__tourStep() === 1);
    const total = await page.evaluate(() => HS.tourUi.steps());
    for (let n = 1; n < total; ) {
      await page.keyboard.press('Enter');
      n = await until((k) => window.__tourStep() > k && window.__tourStep(), n);
    }
    assert.equal(await page.locator('.tour-title').textContent(), 'Gotowe – czas grać!');
    // the card stands inside the window, below the title bar – where it is going, at the smallest window
    const box = await page.evaluate(() => {
      const card = document.querySelector('.tour-card');
      return { x: parseFloat(card.style.left), y: parseFloat(card.style.top), w: card.offsetWidth, h: card.offsetHeight };
    });
    assert.ok(box.x >= 0 && box.y >= 62 && box.x + box.w <= 1040 && box.y + box.h <= 660, JSON.stringify(box));
    await page.locator('.tour-next', { hasText: 'Zaczynamy!' }).click();
    await until(() => !document.querySelector('.tour'));
    assert.equal(await page.evaluate(() => window.hs.settings.get().then((s) => s.tutorialDone)), true);
    await until(() => document.querySelector('.nav-item.active')?.textContent.includes('Graj'));
  });
});

ui('Samouczek after the update: once more, „nowy” on the first card – „Więcej FPS” goes through Optymalizacja card by card (laptop mode too) and can be skipped', async () => {
  const patch = () => window.hs.settings.set({ tutorialDone: false, tutorialAgain: true });
  await withLauncher({ patch }, async ({ page, until }) => {
    await page.evaluate(`window.__tourStep = ${tourStep}`);
    await until(() => window.__tourStep() === 1);
    assert.match(await page.locator('.tour-text').textContent(), /^Samouczek jest nowy/);
    assert.deepEqual(await page.evaluate(() => HS.tourUi.parts()), ['Start', 'Granie', 'Więcej FPS', 'Wygląd i Sklep', 'Na koniec']);
    const part = () => page.evaluate(() => document.querySelector('.tour-part')?.textContent ?? '');
    const next = async () => {
      const n = await page.evaluate(() => window.__tourStep());
      await page.keyboard.press('Enter');
      await until((k) => window.__tourStep() > k, n);
    };
    while ((await part()) !== 'Więcej FPS') await next();
    assert.equal(await page.locator('.tour-title').textContent(), 'Więcej FPS – najprościej');
    await until(() => document.querySelector('.nav-item.active')?.textContent.includes('Więcej FPS'));
    assert.equal(await page.locator('.tour-skip-part').count(), 1, 'a long chapter can be skipped');
    // card by card – each step lights up its own part of the page
    const seen = [];
    const where = {};
    while ((await part()) === 'Więcej FPS') {
      const title = await page.locator('.tour-title').textContent();
      seen.push(title);
      where[title] = await page.evaluate(() => HS.optimizeUi.section());
      await next();
    }
    // the page is in sections now: a step opens the section its card lives in
    assert.deepEqual(
      ['Mody wydajnościowe', 'Ulepszenia gry', 'Ustawienia grafiki', 'Shadery', 'Pamięć RAM', 'Flagi Javy', 'Priorytet i karta graficzna', 'Tryb laptopa', 'Po uruchomieniu gry', 'Test FPS'].map((t) => where[t]),
      ['mods', 'extras', 'gfx', 'gfx', 'java', 'java', 'system', 'system', 'system', 'fps'],
    );
    assert.deepEqual(seen.slice(0, 5), ['Więcej FPS – najprościej', 'Słaby komp i Potato graphics', 'Stan tej instancji', 'Twój komputer', 'Sekcje']);
    assert.equal(seen.at(-1), 'Test FPS', 'the chapter ends with the measurement');
    assert.equal(seen.length, 17);
    for (const t of ['Twój komputer', 'Test FPS', 'Pamięć RAM', 'Flagi Javy', 'Ustawienia grafiki', 'Mody wydajnościowe', 'Shadery', 'Priorytet i karta graficzna', 'Tryb laptopa', 'Moc trybu laptopa', 'Plan zasilania na czas gry', 'Po uruchomieniu gry']) assert.ok(seen.includes(t), `${t} in ${seen.join(', ')}`);
    // back to „Tryb laptopa”: the ring stands around the switch's row, a tip under the text
    while ((await page.locator('.tour-title').textContent()) !== 'Tryb laptopa') {
      const n = await page.evaluate(() => window.__tourStep());
      await page.keyboard.press('ArrowLeft');
      await until((k) => window.__tourStep() < k, n);
    }
    await until(() => {
      const row = document.querySelector('#view [data-tour="laptop"]')?.getBoundingClientRect();
      const ring = document.querySelector('.tour-ring:not(.sub)')?.getBoundingClientRect();
      return row && ring && ring.left <= row.left && ring.right >= row.right && ring.top <= row.top && ring.bottom >= row.bottom && ring.height < row.height + 40;
    });
    assert.match(await page.locator('.tour-tip').textContent(), /komputer stacjonarny/);
    // „Pomiń ten rozdział”: straight to the next chapter
    await page.locator('.tour-skip-part').click();
    await until(() => document.querySelector('.tour-title')?.textContent === 'Skórka – Twoja szafa');
    assert.equal(await part(), 'Wygląd i Sklep');
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.tour'));
    assert.deepEqual(await page.evaluate(() => window.hs.settings.get().then((s) => [s.tutorialDone, s.tutorialAgain])), [true, false]);
  });
});

ui('Samouczek waits for the window on top („Co nowego” after an update) and starts once it is closed', async () => {
  const patch = () => {
    window.hs.settings.set({ tutorialDone: false });
    window.__whatsNew = { version: '2.6.1', from: '2.6.0', notes: 'Poprawki.' };
  };
  await withLauncher({ patch }, async ({ page, until }) => {
    await until(() => document.querySelector('.modal h2')?.textContent.includes('Co nowego'));
    await page.waitForTimeout(1600); // (the tour looks for a calm moment every 0.4 s)
    assert.equal(await page.locator('.tour').count(), 0, 'no tour over the dialog');
    await page.locator('.modal .btn.primary', { hasText: 'Super, gramy!' }).click();
    await until(() => document.querySelector('.tour-count')?.textContent.startsWith('1 /'));
  });
});

ui('Skórka → Przedmioty: a locked skin opens the Sklep, a bought one is in the hand without Hammer+, Hammer+ opens its set only', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="items"]').click();
    // the six swords: dark, each with its price – the fire one plays its frames
    await until(() => document.querySelectorAll('.items-card .hcos.locked .hm-amt').length === 6);
    assert.equal(await page.locator('.hcos[data-cosmetic="sword_fire"] .isk-pic.moving').count(), 1);
    assert.equal(await page.locator('.worn-row.worn-items.on').count(), 0);
    await page.locator('.hcos.locked[data-cosmetic="sword_fire"]').click();
    await page.locator('.modal .shop-stage .isk-pic').waitFor();
    await page.locator('.shop-buy-foot .btn.primary').click(); // „Kup za 450”
    await page.locator('.modal .shop-buy-own').waitFor();
    await page.locator('.shop-buy-foot .btn.primary').click(); // „Załóż teraz”
    await until(() => !document.querySelector('.modal') && document.querySelector('.hcos.on[data-cosmetic="sword_fire"]:not(.locked)'));
    await until(() => document.querySelector('.worn-row.worn-items.on'));
    assert.equal(await page.locator('.worn-items .worn-trio .isk-pic:not(.ghost)').count(), 1);
    // the pickaxes are still locked; Hammer+ opens the four of its set (the owner's decision, 16 December) – the
    // emerald and the cosmic one stay in the Sklep, for half the price with Hammer+
    await page.locator('.hcos-slot[data-slot="pickaxe"]').click();
    assert.equal(await page.locator('.items-card .hcos.locked').count(), 6);
    await page.evaluate(() => window.__plus(true));
    await nav('Graj');
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="items"]').click();
    await page.locator('.hcos-slot[data-slot="pickaxe"]').click();
    await until(() => document.querySelector('.hcos[data-cosmetic="pickaxe_ice"]:not(.locked)') && document.querySelectorAll('.items-card .hcos.locked').length === 2);
    assert.deepEqual(await page.locator('.items-card .hcos.locked').evaluateAll((els) => els.map((el) => el.dataset.cosmetic)), ['pickaxe_emerald', 'pickaxe_cosmic']);
    await until(() => [...document.querySelectorAll('.items-card .hcos.locked .hm-amt')].map((el) => el.textContent).join() === '225,225');
    await page.locator('.hcos[data-cosmetic="pickaxe_ice"]').click();
    await until(() => document.querySelector('.hcos.on[data-cosmetic="pickaxe_ice"]'));
    assert.equal(await page.locator('.worn-items .worn-trio .isk-pic:not(.ghost)').count(), 2);
    // the Sklep says it too: the set is marked, the rest shows its Hammer+ price beside the old one
    await nav('Sklep');
    await page.locator('.shop-tab[data-tab="items"]').click();
    await until(() => document.querySelector('.shop-item[data-key="pickaxe/pickaxe_cosmic"] .shop-price s')?.textContent === '450');
    assert.equal(await page.locator('.shop-item[data-key="pickaxe/pickaxe_cosmic"] .shop-price b').textContent(), '225');
    // what Hammer+ gives is had, not sold: „Masz w Hammer+” instead of a price (the owner, 19 December)
    assert.equal(await page.locator('.shop-item.owned.inplus[data-key="pickaxe/pickaxe_ice"] .chip.ok').textContent(), 'Masz w Hammer+');
    assert.equal(await page.locator('.shop-item[data-key="pickaxe/pickaxe_ice"] .shop-price').count(), 0);
    assert.equal(await page.locator('.shop-item[data-key="pickaxe/pickaxe_cosmic"].inplus').count(), 0);
  });
});

ui('Skórka → Styl: a title is bought and worn, an earned one is worn at once, a goal shows how far one is, graffiti says where it is used', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="styles"]').click();
    // 20 titles for sale, every one with a price; the 8 to earn stand under them and cannot be bought
    await until(() => document.querySelectorAll('.styles-card .hcos.ttl.locked .hm-amt').length === 20);
    assert.equal(await page.locator('.ttl-goal').count(), 8);
    assert.equal(await page.locator('.ttl-goal.done:not([disabled])').count(), 2);
    assert.equal(await page.locator('.ttl-goal[data-cosmetic="title_veteran"] small').innerText(), '41 / 100');
    assert.ok(await page.locator('.ttl-goal[data-cosmetic="title_creator"]').isDisabled());
    // an earned one: one click, over the figure and in „Na sobie”
    await page.locator('.ttl-goal[data-cosmetic="title_og"]').click();
    await until(() => document.querySelector('.ttl-goal.on[data-cosmetic="title_og"]') && document.querySelector('.skin-title .ttl-tag') && document.querySelector('.worn-styles.on'));
    // one from the Sklep: the window shows it over the nickname; bought and put on it takes the other's place
    await page.locator('.hcos.locked[data-cosmetic="title_ninja"]').click();
    await page.locator('.modal .shop-stage .sty-figure .ttl-nick').waitFor();
    await page.locator('.shop-buy-foot .btn.primary').click(); // „Kup za 200”
    await page.locator('.modal .shop-buy-own').waitFor();
    await page.locator('.shop-buy-foot .btn.primary').click(); // „Załóż teraz”
    await until(() => !document.querySelector('.modal') && document.querySelector('.hcos.ttl.on[data-cosmetic="title_ninja"]:not(.locked)') && !document.querySelector('.ttl-goal.on'));
    // Hammer+ opens the four entrances of its set
    await page.locator('.hcos-slot[data-slot="entrance"]').click();
    assert.equal(await page.locator('.styles-card .hcos.ent.locked').count(), 12);
    await page.evaluate(() => window.__plus(true));
    await nav('Graj');
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="styles"]').click();
    await page.locator('.hcos-slot[data-slot="entrance"]').click();
    await until(() => document.querySelectorAll('.styles-card .hcos.ent.locked').length === 8);
    await page.locator('.hcos[data-cosmetic="entrance_portal"]').click();
    await until(() => document.querySelector('.hcos.on[data-cosmetic="entrance_portal"]'));
    // graffiti: four free ones, the set's four, the rest dark; what one has is used in the game
    await page.locator('.hcos-slot[data-slot="spray"]').click();
    await until(() => document.querySelectorAll('.styles-card .hcos.spr').length === 24);
    assert.equal(await page.locator('.styles-card .hcos.spr.locked').count(), 16);
    await page.locator('.hcos[data-cosmetic="spray_gg"]').click();
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('wciśnij V')));
    // „CEO” is one account's title: nobody else's list, count or goals have it
    await page.locator('.hcos-slot[data-slot="title"]').click();
    assert.equal(await page.locator('[data-cosmetic="title_ceo"]').count(), 0);
    assert.equal(await page.locator('.hcos-slot[data-slot="title"] i').innerText(), '28');
    await page.evaluate(() => (window.__ceo = true));
    await nav('Graj');
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="styles"]').click();
    await page.locator('.hcos-slot[data-slot="title"]').click();
    await until(() => document.querySelector('.hcos.ttl[data-cosmetic="title_ceo"]:not(.locked)')?.textContent.includes('Tylko Twój'));
    assert.equal(await page.locator('.ttl-goal').count(), 8);
    // what was earned is not a thing „from a code”
    await page.locator('.wr-tab[data-tab="codes"]').click();
    assert.equal(await page.locator('.code-item').count(), 0);
  });
});

ui('Sklep without Hammer+: the set is marked „Hammer+”, every other thing shows what it costs with Hammer+, the window adds up both discounts', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-tab[data-tab="cape"]').click();
    const forSale = CAPES.filter((c) => !c.free).length + 2; // + „Kreator peleryny” and a cape from one's own picture
    await until((n) => document.querySelectorAll('.shop-item').length === n, forSale);
    // four still capes and the two makers of one's own come with Hammer+, the moving ones do not: 600 młotki, 300 with Hammer+
    assert.equal(await page.locator('.shop-item .shop-badge.plus').count(), 6);
    assert.deepEqual(await page.locator('.shop-item').evaluateAll((els) => els.slice(0, 2).map((el) => el.dataset.key)), ['cape/design', 'cape/custom'], 'one\'s own cape stands first');
    assert.equal(await page.locator('.shop-item[data-key="cape/gold"] .shop-badge.plus').count(), 1);
    assert.equal(await page.locator('.shop-item[data-key="cape/flame"] .shop-plusprice b').textContent(), '300');
    assert.equal(await page.locator('.shop-item[data-key="cape/flame"] .shop-price b').textContent(), '600');
    assert.equal(await page.locator('.shop-item[data-key="cape/gold"] .shop-plusprice').count(), 0, 'in the set: it comes with Hammer+');
    assert.equal(await page.locator('.shop-plus:not(.on) .shop-plus-txt b').first().textContent(), 'Zestaw Hammer+ i niższe ceny');
    // the day's deal (the fox, −30 %): its window names the deal and the price with Hammer+ on top of it
    await page.locator('.shop-tab[data-tab="pet"]').click();
    await page.locator('.shop-item[data-key="pet/fox"]').click();
    await page.locator('.modal .shop-buy').waitFor();
    assert.equal(await page.locator('.modal .shop-buy-line.off').count(), 1, 'only the deal – no Hammer+ discount without Hammer+');
    assert.equal(await page.locator('.modal .shop-buy-line.plus .hm-amt b').textContent(), '280');
    assert.equal(await page.locator('.modal .shop-buy-plus').count(), 1);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    // with Hammer+: the fox is in its set – had, not sold (the owner, 19 December: „żeby pisało, że posiadasz już”):
    // no price, no „Kup”, only „Przywołaj”; the deal card says „Masz w Hammer+” too. A pet outside the set: −50 %.
    await page.evaluate(() => window.__plus(true));
    await nav('Graj');
    await nav('Sklep');
    await until(() => document.querySelector('.shop-deal.owned .chip.ok')?.textContent === 'Masz w Hammer+');
    await page.locator('.shop-tab[data-tab="pet"]').click();
    assert.equal(await page.locator('.shop-item.owned.inplus[data-key="pet/fox"] .chip.ok').textContent(), 'Masz w Hammer+');
    await page.locator('.shop-item[data-key="pet/fox"]').click();
    await page.locator('.modal .shop-buy').waitFor();
    assert.equal(await page.locator('.modal .shop-buy-own.plus b').textContent(), 'Masz to już w Hammer+');
    assert.equal(await page.locator('.modal .shop-buy-line').count(), 0, 'no price at all');
    assert.deepEqual(await page.locator('.modal .shop-buy-foot .btn').allTextContents(), ['Zamknij', 'Przywołaj']);
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    await page.locator('.shop-item[data-key="pet/minihammer"]').click();
    await page.locator('.modal .shop-buy').waitFor();
    assert.equal(await page.locator('.modal .shop-buy-line.off').count(), 1, 'the Hammer+ discount');
    assert.equal(await page.locator('.modal .shop-buy-val .hm-amt b').textContent(), '400');
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
    // „Ukryj to, co masz” hides the set as well as what was bought
    await page.locator('.shop-filter .switch').click();
    await until(() => !document.querySelector('.shop-item[data-key="pet/fox"]') && document.querySelector('.shop-item[data-key="pet/minihammer"]'));
    await page.locator('.shop-filter .switch').click();
    assert.equal(await page.locator('.shop-plus.on .shop-plus-txt b').first().textContent(), 'Twój zestaw Hammer+');
    await page.locator('.shop-tab[data-tab="cape"]').click();
    assert.equal(await page.locator('.shop-item[data-key="cape/gold"] .shop-badge.plus').getAttribute('title'), 'Masz to teraz w Hammer+');
    assert.equal(await page.locator('.shop-item[data-key="cape/flame"] .shop-badge.plus').count(), 0);
    // 98 = the Hammer+ set (96 keys: 4 capes and the first four of every kind) + the two makers of one's own cape; the Sklep holds no skies (Hammer+ covers every sky)
    assert.match(await page.locator('.shop-plus.on .shop-plus-txt small').textContent(), /98 rzeczy z tej listy masz w Hammer\+\. Resztę Sklepu kupujesz 50% taniej\./);
  });
});

ui('Skórka → „Mam kod” with a gift code: one window shows the młotki, Hammer+ and every thing – the wallet, Hammer+ and the wardrobe follow; entered again it says so', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Skórka');
    assert.equal(await page.evaluate(() => window.HS.plusOn()), false, 'no Hammer+ before the code');
    await page.locator('.wr-tab[data-tab="codes"]').click();
    await page.locator('.code-input').fill('hg-zima-2026-wygr');
    await page.locator('.code-redeem button').click();
    await page.locator('.modal .cg').waitFor();
    assert.equal(await page.locator('.modal h2').textContent(), 'Kod-prezent odebrany!');
    assert.equal(await page.locator('.modal .cg-code').textContent(), 'HG-ZIMA-2026-WYGR');
    assert.match(await page.locator('.modal .cg-row.coins').textContent(), /\+500 młotków[\s\S]*Masz teraz 2[\s\u00a0]?150 młotków/);
    assert.match(await page.locator('.modal .cg-row.plus').textContent(), /Hammer\+ na 30 dni[\s\S]*Działa do 11 grudnia 2026/);
    assert.equal(await page.locator('.modal .cg-row:not(.coins):not(.plus)').count(), 2, 'the wings and the cape');
    assert.equal(await page.locator('.modal .cg-row .cg-pic canvas.cape-view').count(), 1, 'the item on a code with its own picture');
    assert.match(await page.locator('.modal .cg-list').textContent(), /Peleryna Zimy 2026 #4/);
    assert.equal(await page.locator('.modal .cg-row.bad').count(), 0);
    // the wallet in the title bar and Hammer+ followed, the wardrobe holds the new things
    await until(() => /2[\s\u00a0]?150/.test(document.getElementById('tb-hammers').textContent));
    await until(() => window.HS.plusOn()); // (the title bar has no Hammer+ button any more – Hammer+ lives in the Sklep)
    await page.locator('.modal button', { hasText: 'Do szafy' }).click();
    await until(() => !document.querySelector('.modal') && document.querySelector('.wr-tab.on[data-tab="extras"]'));
    await page.locator('.wr-tab[data-tab="codes"]').click();
    await until(() => document.querySelector('.codes-card .code-item.og'));
    // entered again: the same window, „already”
    await page.locator('.code-input').fill('HG-ZIMA-2026-WYGR');
    await page.locator('.code-redeem button').click();
    await page.locator('.modal .cg').waitFor();
    assert.equal(await page.locator('.modal h2').textContent(), 'Ten kod już wpisałeś(-aś)');
    await page.keyboard.press('Escape');
    await until(() => !document.querySelector('.modal'));
  });
});

ui('„Prezent dla Ciebie!”: what the team gave comes up by itself, once, never over another window – and is on the shelves', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Skórka');
    await page.evaluate(() => { window.HS.confirmDialog({ title: 'Pytanie', text: 'Coś ważnego' }); window.__present(); });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.modal').count(), 1, 'it waits for the window that is open');
    await page.keyboard.press('Escape');
    await page.locator('.modal .cg.present').waitFor();
    assert.equal(await page.locator('.modal h2').textContent(), 'Prezent dla Ciebie!');
    assert.match(await page.locator('.modal .cg-title').textContent(), /Prezent na święta„Dzięki, że jesteście z nami!”/);
    assert.match(await page.locator('.modal .cg-row.coins').textContent(), /\+250 młotków/);
    assert.match(await page.locator('.modal .cg-list').textContent(), /Tytuł: OG[\s\S]*Mikołaja[\s\S]*już to miałeś/);
    assert.doesNotMatch(await page.locator('.modal').textContent(), /[Kk]od/, 'no code is spoken of – nothing was typed');
    if (process.env.SHOTS) await page.locator('.modal').screenshot({ path: `${process.env.SHOTS}/prezent.png` });
    assert.deepEqual(await page.evaluate(() => window.__presentsSeen), ['aa11bb22cc']);
    await page.locator('.modal button', { hasText: 'Super!' }).click();
    await until(() => !document.querySelector('.modal'));
    // told again (the website asked twice): not shown a second time – nor is one the team told of with a note alone
    await page.evaluate(() => { window.__present(); window.__present({ id: 'cc11bb22cc', notify: { title: 'Hej!', text: '' }, window: false }); });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.modal').count(), 0);
    // its note on the screen was clicked: the page where the thing lies; with a window about it nothing is changed under it
    await page.evaluate(() => window.__emit('gifts:open', { page: 'shop' }));
    await until(() => document.querySelector('.nav-item.active')?.dataset.page === 'shop');
    await page.evaluate(() => window.__emit('gifts:open', { page: null }));
    assert.equal(await page.locator('.nav-item.active').getAttribute('data-page'), 'shop');
    // Ustawienia: the player can switch these notes off
    await page.evaluate(() => { HS.go('settings'); HS.settingsUi.show('all'); });
    const row = page.locator('.set-row, .setting, .row', { hasText: 'Prezent od Hammer Launchera' }).last();
    await row.locator('input[type="checkbox"], [role="switch"], .toggle').first().click();
    await until(() => window.hs.settings.get().then((x) => x.giftNotify === false));
  });
});

ui('Skórka → „Mam kod”: a title, clothes, an entrance and a graffiti on a code – each with its own name and picture, put on at once', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="codes"]').click();
    const redeem = async (code) => {
      await page.locator('.code-input').fill(code);
      await page.locator('.code-redeem button').click();
      await page.locator('.modal .code-got').waitFor();
    };
    for (const [code, kind, slot, ref] of [['TYTUL', 'Tytuł nad nickiem', 'title', 'title_legend'], ['BLUZA', 'Koszulka / bluza', 'shirt', 'hoodie'], ['PORTAL', 'Wejście z efektem', 'entrance', 'entrance_portal']]) {
      await redeem(code);
      assert.equal(await page.locator('.modal .code-got-chips .chip').first().textContent(), kind);
      assert.ok(await page.locator('.modal .code-got-pic img').first().evaluate((img) => img.complete && img.naturalWidth > 0), `${code}: its picture`);
      await page.locator('.modal button', { hasText: 'Załóż teraz' }).click();
      await until(() => !document.querySelector('.modal'));
      assert.equal(await page.evaluate(async (place) => (await window.hs.plus.cosmetics())[place], slot), ref);
    }
    // a graffiti is picked in the game: nothing to put on
    await redeem('PIZZA');
    assert.equal(await page.locator('.modal .code-got-chips .chip').first().textContent(), 'Graffiti');
    assert.equal(await page.locator('.modal button', { hasText: 'Załóż teraz' }).count(), 0);
    await page.locator('.modal button', { hasText: 'Super!' }).click();
    await until(() => !document.querySelector('.modal'));
    const list = await page.locator('.codes-card .code-item small').allTextContents();
    assert.deepEqual(list.map((t) => t.split(' · ')[0]), ['Graffiti', 'Wejście z efektem', 'Koszulka / bluza', 'Tytuł nad nickiem']);
    assert.equal(await page.locator('.codes-card .code-item.on').count(), 3, 'worn: the title, the hoodie and the entrance');
  });
});

/* Sklep → the offers' banner (views/shopplus.js): the 10 s of a turn are made 300 ms here, so the test sees it turn. */
const quickTurns = () => {
  const every = window.setInterval;
  window.setInterval = (fn, ms, ...rest) => every(fn, ms === 10_000 ? 300 : ms, ...rest);
};
/**
 * The window before Stripe: „Przejdź do płatności” waits until the box „Chcę dostać zakup od razu…” – never ticked in
 * advance – is ticked; then it goes on to the payment.
 */
async function consentAndPay(page) {
  await page.locator('.modal .sm-consent').waitFor();
  assert.equal(await page.locator('.modal .sm-consent-input').isChecked(), false, 'never ticked in advance');
  assert.equal(await page.locator('.modal .sm-consent-pay').isDisabled(), true, 'the pay button waits for the box');
  await page.locator('.modal .sm-consent-input').check();
  assert.equal(await page.locator('.modal .sm-consent-pay').isDisabled(), false);
  await page.locator('.modal .sm-consent-pay').click();
}
/** Which slide of the banner is on (its offer id), from the page. */
const slideOn = () => document.querySelector('.shop-banner .sb-slide.on')?.dataset.offer ?? null;

ui('Sklep: the featured offers turn in the banner at the top with dots, stop under the mouse and stand still for reduced motion; no Hammer+ pill in the title bar', async () => {
  await withLauncher({ patch: [quickTurns, () => (window.__featuredOffers = 3)] }, async ({ page, nav, until }) => {
    assert.equal(await page.locator('#tb-plus').count(), 0, 'the title bar has no Hammer+ button');
    await nav('Sklep');
    await until(() => document.querySelectorAll('.shop-banner .sb-slide').length === 3);
    assert.equal(await page.locator('.shop-banner .sb-dot').count(), 3);
    assert.equal(await page.locator('.shop-banner .sb-slide[aria-hidden="true"]').count(), 2, 'only the slide on shows to a screen reader');
    // the banner stands above the page's own head; the balance and „Odśwież” stay in the head
    assert.equal(await page.locator('.shop-wallet').count(), 1);
    assert.equal(await page.locator('.page-head .btn.icon[aria-label="Odśwież Sklep"]').count(), 1);
    // it turns by itself (every 10 s – 300 ms here)
    await page.evaluate(`window.__slideOn = ${slideOn}`);
    const first = await page.evaluate(slideOn);
    await until((was) => window.__slideOn() !== was, first);
    // under the mouse it waits
    await page.locator('.shop-banner .sb-name').first().hover({ force: true });
    await until(() => document.querySelector('.shop-banner.paused'));
    const held = await page.evaluate(slideOn);
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(slideOn), held, 'no turn while the mouse is on the banner');
    await page.mouse.move(5, 700);
    await until(() => !document.querySelector('.shop-banner.paused'));
    // a dot shows its offer; clicked with the mouse it does not hold the turning once the mouse has left
    await page.locator('.shop-banner .sb-dot').nth(2).click();
    await until(() => document.querySelectorAll('.shop-banner .sb-dot')[2].classList.contains('on'));
    await page.mouse.move(5, 700);
    await until(() => !document.querySelector('.shop-banner.paused') && !document.querySelectorAll('.shop-banner .sb-dot')[2].classList.contains('on'));
    await page.locator('.shop-banner .sb-dot').nth(2).click();
    await until(() => document.querySelectorAll('.shop-banner .sb-dot')[2].classList.contains('on'));
    // just dots – one per offer, the one shown a gold pill – no arrows and no numbers (the owner's wish)
    assert.equal(await page.locator('.shop-banner .sb-arrow, .shop-banner .sb-count').count(), 0);
    assert.equal(await page.locator('.shop-banner .sb-dot.on').count(), 1);
    await until(() => document.querySelector('.shop-banner .sb-dot.on').offsetWidth > 2 * document.querySelector('.shop-banner .sb-dot:not(.on)').offsetWidth); // the lit dot is a wide pill
    // ← / → with the keyboard on a dot switch too, round the ends
    await page.locator('.shop-banner .sb-dot.on').focus();
    await page.keyboard.press('ArrowRight');
    await until(() => document.querySelectorAll('.shop-banner .sb-dot')[0].classList.contains('on'));
    await page.keyboard.press('ArrowLeft');
    await until(() => document.querySelectorAll('.shop-banner .sb-dot')[2].classList.contains('on'));
    await page.keyboard.press('ArrowLeft');
    await until(() => document.querySelectorAll('.shop-banner .sb-dot')[1].classList.contains('on') && document.activeElement?.classList.contains('sb-dot'));
    // with the keyboard on it, it waits even without the mouse
    await page.mouse.move(5, 700);
    await until(() => document.querySelector('.shop-banner.paused'));
    // prefers-reduced-motion: no turning at all
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await nav('Graj');
    await nav('Sklep');
    await until(() => document.querySelector('.shop-banner.still'));
    const still = await page.evaluate(slideOn);
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(slideOn), still, 'it stands still');
  });
  // the owner features nothing: Hammer+ and the młotki stand at the top, and lead to „Hammer+ i młotki”
  await withLauncher({ patch: () => (window.__featuredOffers = 0) }, async ({ page, nav, until }) => {
    await nav('Sklep');
    await until(() => document.querySelector('.shop-banner.fallback'));
    assert.equal(await page.locator('.shop-banner .sb-dot').count(), 0);
    await page.locator('.shop-banner .btn', { hasText: 'Zobacz Hammer+ i młotki' }).click();
    await until(() => document.querySelector('.shop-tab.on')?.dataset.tab === 'hammers' && document.querySelector('.sm-plus-card'));
    await page.locator('.shop-banner .link-btn', { hasText: 'Co daje Hammer+?' }).click();
    await until(() => document.querySelector('.plus-page'));
  });
});

ui('Sklep → „Hammer+ i młotki”: no „Masz kod?” card – the code goes in the window before paying, a creator code there lowers the price, goes along to Stripe and starts „Wspieraj twórcę”; „Zaproś znajomego” stands where the card was', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-tab[data-tab="hammers"]').click();
    await until(() => document.querySelectorAll('.sm-plan[data-plan]').length === 4 && document.querySelectorAll('.sm-offer[data-offer]').length === 4 && document.querySelectorAll('.shop-pack[data-pack]').length === 3);
    assert.equal(await page.locator('.shop-money .shop-code').count(), 0, 'no promo code card on the tab any more („Mam kod” takes Hammer+ and młotki only)');
    // „Zaproś znajomego” in the side column: +1 day of Hammer+ (this account has no Hammer+ forever)
    await until(() => document.querySelector('.sm-side .refer-card'));
    assert.match(await page.locator('.sm-side .refer-card').innerText(), /\+1 dzień Hammer\+ za każdego znajomego/);
    assert.equal(await page.locator('.sm-side .refer-card .btn', { hasText: 'Mój link polecający' }).count(), 1);
    // the window before Stripe: what, for whom, the code field right above the box – and the box above the pay button
    await page.locator('.sm-plan[data-plan="p30"] .btn.gold').click();
    await page.locator('.modal .sm-buy.k-plan').waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('.modal .sm-buy-codebox')?.nextElementSibling?.classList.contains('sm-consent')), true, 'the code field stands right above the consent box');
    assert.match(await page.locator('.modal .sm-buy-price').innerText(), /14,00 zł/);
    assert.match(await page.locator('.modal .sm-consent-text').innerText(), /tracę prawo odstąpienia od umowy i nie ma zwrotów/);
    // a code that works on nothing in the Sklep says why, under the field
    await page.locator('.modal .shop-code-form .input').fill('zima10');
    await page.locator('.modal .shop-code-form .btn').click();
    await until(() => document.querySelector('.modal .shop-code-error:not([hidden])')?.textContent.includes('nie działa na nic'));
    // „Anuluj” leaves it there – nothing is asked
    await page.locator('.modal-foot .btn', { hasText: 'Anuluj' }).click();
    await until(() => !document.querySelector('.modal'));
    assert.equal(await page.evaluate(() => window.__paidFor ?? null), null);
    // a creator code: the price with the code at once, the creator named
    await page.locator('.sm-plan[data-plan="p30"] .btn.gold').click();
    await page.locator('.modal .sm-buy.k-plan').waitFor();
    await page.locator('.modal .shop-code-form .input').fill('stream10');
    assert.equal(await page.locator('.modal .shop-code-form .input').inputValue(), 'STREAM10');
    await page.locator('.modal .shop-code-form .btn').click();
    await until(() => document.querySelector('.modal .sm-buy-on'));
    assert.match(await page.locator('.modal .sm-buy-price').innerText(), /14,00 zł\s*12,60 zł/);
    assert.match(await page.locator('.modal .sm-buy-on').innerText(), /STREAM10[\s\S]*−10%[\s\S]*StreamerPL/);
    // a plan with the code: Stripe opens with it, Hammer+ comes by itself to this account
    await consentAndPay(page);
    await page.locator('.modal .shop-pay.k-plan').waitFor();
    assert.deepEqual(await page.evaluate(() => [window.__paidFor, window.__paidWith, window.__paidConsent]), [{ plan: 'p30' }, 'STREAM10', true]);
    // …and, since the account supports nobody yet, it starts „Wspieraj twórcę” in the Sklep by itself
    await until(() => /Wspierasz też StreamerPL w Sklepie przez 14 dni – ceny kosmetyków się nie zmieniają/.test(document.getElementById('toasts')?.innerText ?? ''));
    assert.deepEqual(await page.evaluate(() => window.__supportTyped), ['STREAM10']);
    await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
    await page.waitForTimeout(400);
    await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
    await until(() => !document.querySelector('.modal') && document.querySelector('.plus-badge'));
    assert.match(await page.locator('#toasts').innerText(), /Hammer\+ działa na Twoim koncie/);
    await until(() => document.querySelector('.support-btn.on')?.textContent.includes('StreamerPL'));
    // the next window: the supported creator's code is in by itself („Wpisany sam”); „Usuń kod” takes it off
    await page.locator('.shop-pack[data-pack="p2500"] .btn').click();
    await until(() => document.querySelector('.modal .sm-buy-on .shop-code-from'));
    assert.match(await page.locator('.modal .sm-buy-price').innerText(), /22,00 zł\s*18,70 zł/);
    await page.locator('.modal .sm-buy-on .btn', { hasText: 'Usuń kod' }).click();
    await until(() => !document.querySelector('.modal .sm-buy-on') && !document.querySelector('.modal .sm-buy-price s'));
    await page.locator('.modal-foot .btn', { hasText: 'Anuluj' }).click();
    await until(() => !document.querySelector('.modal'));
    // a code typed but not „Użyj”-ed is tried at „Przejdź do płatności”; a wrong one stops there and nothing is paid
    await page.locator('.shop-pack[data-pack="p1000"] .btn').click();
    await until(() => document.querySelector('.modal .sm-buy-on'));
    await page.locator('.modal .sm-buy-on .btn', { hasText: 'Usuń kod' }).click();
    await page.locator('.modal .shop-code-form .input').fill('niema123');
    await page.locator('.modal .sm-consent').click();
    await page.locator('.modal .sm-consent-pay').click();
    await until(() => document.querySelector('.modal .shop-code-error:not([hidden])')?.textContent.includes('Nie ma takiego kodu twórcy ani promocyjnego'));
    assert.equal(await page.locator('.modal .shop-pay').count(), 0);
    // a pack without a code
    await page.locator('.modal .shop-code-form .input').fill('');
    await page.locator('.modal .sm-consent-pay').click();
    await page.locator('.modal .shop-pay.k-pack').waitFor();
    assert.deepEqual(await page.evaluate(() => [window.__paidFor, window.__paidWith]), [{ pack: 'p1000' }, '']);
    await page.locator('.modal-foot .btn', { hasText: 'Zamknij' }).click();
    await until(() => !document.querySelector('.modal'));
  });
});

ui('Sklep → „Hammer+ i młotki”: „Mam kod” right above „Zaproś znajomego” takes a Hammer+ code and a code for młotki – any other code is told where it goes', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-tab[data-tab="hammers"]').click();
    await until(() => document.querySelector('.sm-side .sm-mycode-card'));
    assert.equal(await page.evaluate(() => document.querySelector('.sm-side .sm-mycode-card').nextElementSibling?.classList.contains('refer-card')), true, 'right above „Zaproś znajomego”');
    assert.match(await page.locator('.sm-mycode-card').innerText(), /Mam kod[\s\S]*kod na Hammer\+ albo na młotki[\s\S]*Trafi na konto: HammerGracz/);
    const say = () => page.evaluate(() => {
      const card = document.querySelector('.sm-mycode-card');
      const bad = card?.querySelector('.shop-code-error:not([hidden])')?.textContent ?? '';
      const good = card?.querySelector('.sm-mycode-got:not([hidden])')?.textContent ?? '';
      return bad || good;
    });
    // an item code and a creator code: where they go – nothing is taken here
    await page.locator('.sm-mycode-input').fill('korona');
    assert.equal(await page.locator('.sm-mycode-input').inputValue(), 'KORONA');
    await page.locator('.sm-mycode-form .btn.gold').click();
    await until(() => document.querySelector('.sm-mycode-card .shop-code-error:not([hidden])'));
    assert.equal(await say(), 'To kod na przedmiot – wpisz go w Skórka → „Mam kod”.');
    await page.locator('.sm-mycode-input').fill('stream10');
    await page.locator('.sm-mycode-form .btn.gold').click();
    await until(() => document.querySelector('.sm-mycode-card .shop-code-error:not([hidden])')?.textContent.includes('kod twórcy'));
    assert.deepEqual(await page.evaluate(() => window.__redeemed), [['KORONA', 'shop'], ['STREAM10', 'shop']], 'asked with from: shop');
    // a Hammer+ code (HP1.…) stays as pasted and switches Hammer+ on – the note stays after the page draws itself again
    await page.locator('.sm-mycode-form .btn.icon').click();
    await until(() => document.querySelector('.sm-mycode-input')?.value.startsWith('HP1.eyJ'));
    await page.locator('.sm-mycode-form .btn.gold').click();
    await until(() => document.querySelector('.sm-mycode-card .sm-mycode-got:not([hidden])')?.textContent.includes('Hammer+ jest aktywny'));
    assert.equal(await page.evaluate(() => window.__plusStatus().active), true);
    // the page draws itself again between the press and the release of the mouse (Hammer+ ran out, an answer from the
    // website came): the click still counts, and the answer stands on the new card
    await page.locator('.sm-mycode-input').fill('korona');
    await quiet(page, '.sm-mycode-card');
    const use = page.locator('.sm-mycode-form .btn.gold');
    await use.scrollIntoViewIfNeeded();
    const box = await use.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.evaluate(() => {
      document.querySelector('.sm-mycode-card').dataset.before = '1';
      return HS.setPlus({ ...window.__plusStatus(), active: false });
    });
    await page.mouse.up();
    await until(() => document.querySelector('.sm-mycode-card:not([data-before]) .shop-code-error:not([hidden])')?.textContent.startsWith('To kod na przedmiot'));
    await page.evaluate(() => HS.setPlus(window.__plusStatus()));
    // a gift code with młotki and Hammer+: the gift window, without „Do Sklepu” (the player is in the Sklep)
    await page.locator('.sm-mycode-input').fill('hg-zima-2026-wygr');
    await page.locator('.sm-mycode-form .btn.gold').click();
    await page.locator('.modal .cg').waitFor();
    assert.match(await page.locator('.modal .cg-list').innerText(), /\+500 młotków[\s\S]*Hammer\+ na 30 dni/);
    assert.equal(await page.locator('.modal-foot .btn', { hasText: 'Do Sklepu' }).count(), 0);
    assert.equal(await page.locator('.modal-foot .btn', { hasText: 'Do szafy' }).count(), 1);
    await page.locator('.modal-foot .btn', { hasText: 'Super!' }).click();
    await until(() => !document.querySelector('.modal') && document.querySelector('.sm-mycode-card .sm-mycode-got:not([hidden])')?.textContent.startsWith('Kod-prezent:'));
    // Skórka → „Mam kod” sends a Hammer+ code here
    await page.locator('.sm-mycode-hint .link-btn').click();
    await until(() => document.querySelector('.wr-tab.on')?.dataset.tab === 'codes');
    await page.locator('.code-redeem .input').fill('HP1.abc');
    await until(() => /To kod Hammer\+ – wpisz go w Sklep → „Hammer\+ i młotki” → „Mam kod”/.test(document.getElementById('toasts')?.innerText ?? ''));
    assert.equal(await page.locator('.code-redeem .input').inputValue(), '');
  });
});

ui('Sklep → „Hammer+ i młotki”: a monthly offer says it renews before Stripe; its subscription shows with „Anuluj subskrypcję” and „Wznów”', async () => {
  await withLauncher({ width: 1040, height: 660 }, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-tab[data-tab="hammers"]').click();
    await until(() => document.querySelectorAll('.sm-offer[data-offer]').length === 4);
    assert.equal(await page.locator('.sm-subs-card').count(), 0, 'no subscription yet');
    await page.locator('.sm-offer[data-offer="o0000000002"] .btn.gold').click();
    await page.locator('.modal-head h2', { hasText: 'Subskrypcja co miesiąc' }).waitFor();
    assert.match(await page.locator('.modal').innerText(), /12,99 zł co miesiąc/);
    await consentAndPay(page);
    await page.locator('.modal .shop-pay.k-offer').waitFor();
    assert.deepEqual(await page.evaluate(() => [window.__paidFor, window.__paidWith]), [{ offer: 'o0000000002' }, '']);
    await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
    await page.waitForTimeout(400);
    await page.locator('.modal-foot .btn', { hasText: 'Sprawdź teraz' }).click();
    await until(() => !document.querySelector('.modal') && document.querySelector('.sm-sub.active[data-sub]'));
    assert.match(await page.locator('.sm-offer[data-offer="o0000000002"]').innerText(), /Masz tę subskrypcję/);
    const id = await page.locator('.sm-sub').getAttribute('data-sub');
    // cancel: asked first, then it runs to the end of the paid month
    await page.locator('.sm-sub-cancel').click();
    await page.locator('.modal-head h2', { hasText: 'Anulować subskrypcję?' }).waitFor();
    await page.locator('.modal-foot .btn.danger').click();
    await until(() => document.querySelector('.sm-sub.ending .sm-sub-resume'));
    assert.match(await page.locator('.sm-sub').innerText(), /Anulowana – działa do/);
    await page.locator('.sm-sub-resume').click();
    await until(() => document.querySelector('.sm-sub.active .sm-sub-cancel'));
    assert.deepEqual(await page.evaluate(() => window.__subActions), [
      [id, 'cancel'],
      [id, 'resume'],
    ]);
    // at the smallest window nothing runs off the page
    assert.ok(await page.evaluate(() => document.getElementById('view').scrollWidth <= document.getElementById('view').clientWidth + 1));
  });
});

ui('Znajomi → „Dołącz do gry”: every friend in a game has it with the version; the window puts that version first, warns about another and starts the game into the server', async () => {
  const patch = () => {
    window.__launched = [];
    window.hs.game.launch = async (id, opts) => (window.__launched.push([id, opts?.server ?? null]), new Promise(() => {}));
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Znajomi');
    await page.locator('.friends .friend', { hasText: 'Bartek2010' }).waitFor();
    // every friend in a game – a world, a server, a hidden server – and nobody else
    assert.equal(await page.locator('.friends .join-game').count(), 3);
    assert.equal(await page.locator('.friend', { hasText: 'CelinaPL' }).locator('.join-game').count(), 0, 'online, not in a game');
    assert.match(await page.locator('.friend', { hasText: 'Bartek2010' }).locator('small').first().innerText(), /^W grze · Minecraft 1\.21\.1 · mc\.hypixel\.net$/);
    assert.match(await page.locator('.friend', { hasText: 'Kuba_Gra' }).locator('small').first().innerText(), /^W grze · Minecraft 1\.21\.8$/);

    await page.locator('.friend', { hasText: 'Bartek2010' }).locator('.join-game').click();
    await page.locator('.modal .fj-hero').waitFor();
    assert.equal(await page.locator('.modal-head h2').innerText(), 'Dołącz do gry: Bartek2010');
    assert.match(await page.locator('.modal .fj-ver').innerText(), /Polecana wersja[\s\S]*Minecraft 1\.21\.1[\s\S]*Fabric[\s\S]*taka jak u Bartek2010/i);
    assert.match(await page.locator('.modal .fj-where').innerText(), /mc\.hypixel\.net/);
    // [name, „Pasuje”, picked, the new-instance row] in the order shown
    const rows = await page.locator('.modal .pick-row').evaluateAll((list) => list.map((r) => [r.querySelector('b').textContent.trim(), Boolean(r.querySelector('.chip.ok')), r.querySelector('input').checked, Boolean(r.querySelector('.fj-new'))]));
    const firstOther = rows.findIndex(([, fits]) => !fits);
    assert.ok(firstOther > 1, `the instances with the friend's version come first: ${JSON.stringify(rows)}`);
    assert.ok(rows.slice(0, firstOther - 1).every(([, fits, , fresh]) => fits && !fresh));
    assert.deepEqual(rows[firstOther - 1], ['Utwórz nową instancję – Minecraft 1.21.1 (Fabric)', true, false, true], 'then a new one with that version');
    assert.ok(rows.slice(firstOther).every(([, fits, , fresh]) => !fits && !fresh), 'then only the others');
    assert.ok(rows.some(([name]) => name === 'PvP 1.8.9') && rows.some(([name]) => name === 'Survival z ekipą'));
    assert.deepEqual(rows[0].slice(1), [true, true, false], 'the first matching one is picked');
    assert.equal(await page.locator('.modal .fj-group').count(), 2);
    assert.match(await page.locator('.modal .fj-group.other').innerText(), /Inne wersje – mogą się nie połączyć/);
    assert.equal(await page.locator('.modal .cloud-note.warn').count(), 0);
    await page.locator('.modal .pick-row', { hasText: 'PvP 1.8.9' }).click();
    assert.match(await page.locator('.modal .cloud-note.warn').innerText(), /Ta instancja ma Minecrafta 1\.8\.9, a Bartek2010 gra na 1\.21\.1/);
    await page.locator('.modal .pick-row', { hasText: 'Hammer' }).first().click();
    assert.equal(await page.locator('.modal .cloud-note.warn').count(), 0);
    await page.locator('.modal-foot .btn.primary', { hasText: 'Dołącz' }).click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    assert.deepEqual(await until(() => window.__launched.length && window.__launched), [['hammershop', 'mc.hypixel.net']]);
  });
});

ui('Znajomi → „Dołącz do gry” for a friend with an older launcher: no version – it says so, nothing marked „Pasuje”, a typed server', async () => {
  const patch = () => {
    window.__launched = [];
    window.hs.game.launch = async (id, opts) => (window.__launched.push([id, opts?.server ?? null]), new Promise(() => {}));
    const list = window.hs.social.friends;
    window.hs.social.friends = async () => {
      const answer = await list();
      const kuba = answer.friends.find((f) => f.name === 'Kuba_Gra');
      Object.assign(kuba, { version: '', loader: '', place: '' });
      return answer;
    };
    const friend = window.hs.invite.friend;
    window.hs.invite.friend = async (mc, opts) => {
      const info = await friend(mc, opts);
      // what services.js answers for a friend whose launcher sends no version and no place
      return { ...info, where: 'unknown', game: { mc: null, loader: null, from: null, serverText: null }, instances: info.instances.map((i) => ({ ...i, match: 'unknown' })), create: { mc: '26.4.1', loader: 'fabric' } };
    };
  };
  await withLauncher({ patch }, async ({ page, nav, until }) => {
    await nav('Znajomi');
    await page.locator('.friend', { hasText: 'Kuba_Gra' }).waitFor();
    assert.match(await page.locator('.friend', { hasText: 'Kuba_Gra' }).locator('small').first().innerText(), /^W grze$/);
    await page.locator('.friend', { hasText: 'Kuba_Gra' }).locator('.join-game').click();
    await page.locator('.modal .fj-hero').waitFor();
    assert.match(await page.locator('.modal .fj-ver').innerText(), /Nieznana[\s\S]*Kuba_Gra nie przesłał wersji – zapytaj, na jakiej gra/);
    assert.match(await page.locator('.modal .cloud-note').first().innerText(), /Nie widać, gdzie gra Kuba_Gra – ma starszą wersję launchera/);
    assert.equal(await page.locator('.modal .fj-group').count(), 0, 'no groups without a version');
    assert.equal(await page.locator('.modal .pick-row input:checked').count(), 1);
    assert.equal(await page.locator('.modal .pick-row').first().locator('input').isChecked(), true, 'the first instance of the list (the selected one, by main) is picked');
    assert.match(await page.locator('.modal .pick-row').last().innerText(), /Utwórz nową instancję – Minecraft 26\.4\.1 \(Fabric\)/);
    assert.equal(await page.locator('.modal .chip.ok').count(), 0, 'nothing is marked „Pasuje” without a version');
    assert.equal(await page.locator('.modal .fj-field input').count(), 1);
    await page.locator('.modal .fj-field input').fill('mc.kubagra.pl');
    await page.locator('.modal-foot .btn.primary').click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    const [[id, server]] = await until(() => window.__launched.length && window.__launched);
    assert.equal(server, 'mc.kubagra.pl');
    assert.ok(id);
  });
});

/* ── the wardrobe (22 December): clothes, a thing on the face and the back, an aura – Skórka → Dodatki and the Sklep's shelves ── */
ui('Skórka → Dodatki: three groups – Ubrania, Dodatki, Efekty; clothes go on the figure, „Na sobie” counts them by group, the smallest window holds it all', async () => {
  await withLauncher({ width: 1040, height: 660 }, async ({ page, nav, until }) => {
    await page.evaluate(() => window.__plus(true));
    await nav('Skórka');
    await page.locator('.wr-tab[data-tab="extras"]').click();
    // the clothes are open first: four places, the shirts under them (24 and „Bez koszulki”)
    await until(() => document.querySelectorAll('.hcos-group').length === 3 && document.querySelector('.hcos-group.on')?.dataset.group === 'clothes');
    const places = () => page.locator('.hcos-slot').evaluateAll((els) => els.map((el) => el.dataset.slot));
    assert.deepEqual(await places(), ['shirt', 'pants', 'shoes', 'hands']);
    assert.equal(await page.locator('.hcos-grid .hcos').count(), 25);
    // Hammer+'s set: the first four are open, the other twenty carry their price
    assert.deepEqual(await page.locator('.hcos-grid .hcos:not(.locked)').evaluateAll((els) => els.map((el) => el.dataset.cosmetic)), ['shirt:none', 'hoodie', 'suit', 'leather', 'tracksuit']);
    assert.equal(await page.locator('.hcos-grid .hcos.locked .hm-amt').count(), 20);
    await page.locator('.hcos[data-cosmetic="hoodie"]').click();
    await until(() => document.querySelector('.hcos.on[data-cosmetic="hoodie"]'));
    await page.locator('.hcos-slot[data-slot="pants"]').click();
    await page.locator('.hcos[data-cosmetic="jeans"]').click();
    await until(() => document.querySelector('.hcos.on[data-cosmetic="jeans"]'));
    // „Na sobie”: the group's line counts and names them, the buttons of the two places are lit (and the cape's)
    await until(() => document.querySelector('.worn-line[data-group="clothes"] .worn-cap-top i')?.textContent === '2 / 4');
    assert.match(await page.locator('.worn-line[data-group="clothes"] small').innerText(), /Bluza Hammer · Jeansy/);
    assert.deepEqual(await page.locator('.worn-line[data-group="clothes"] .worn-row.on').evaluateAll((els) => els.map((el) => [el.dataset.worn, el.title])), [['shirt', 'Koszulka · Bluza Hammer'], ['pants', 'Spodnie · Jeansy']]);
    assert.equal(await page.locator('.hcos-group[data-group="clothes"] > i').innerText(), '2 / 4');
    // the figure wears them: both previews got the room Dodatki need (taller than the plain 34 skin pixels)
    await until(() => [...document.querySelectorAll('.skin-stage canvas')].every((c) => c.height / c.width > 34 / 18 + 0.2) && document.querySelectorAll('.skin-stage canvas').length === 2);
    // a place of another group: its button in „Na sobie” opens that group on it
    await page.locator('.worn-row[data-worn="aura"]').click();
    await until(() => document.querySelector('.hcos-group.on')?.dataset.group === 'effects' && document.querySelector('.hcos-slot.on')?.dataset.slot === 'aura');
    assert.deepEqual(await places(), ['halo', 'aura', 'trail']);
    await page.locator('.hcos[data-cosmetic="stars"]').click();
    await until(() => document.querySelector('.worn-line[data-group="effects"] .worn-cap-top i')?.textContent === '1 / 3');
    // the middle group has the cape's button too (it opens the Peleryny tab), six places of its own
    await page.locator('.hcos-group[data-group="extras"]').click();
    assert.deepEqual(await places(), ['hat', 'face', 'neck', 'back', 'wings', 'pet']);
    assert.deepEqual(await page.locator('.worn-line[data-group="extras"] .worn-row').evaluateAll((els) => els.map((el) => el.dataset.worn)), ['cape', 'hat', 'face', 'neck', 'back', 'wings', 'pet']);
    // a thing outside the set opens the Sklep's window with its price – nothing is put on
    await page.locator('.hcos-slot[data-slot="back"]').click();
    await page.locator('.hcos.locked[data-cosmetic="quiver"]').click();
    await page.locator('.modal .shop-buy').waitFor();
    assert.match(await page.locator('.modal .shop-buy').innerText(), /Kołczan[\s\S]*Na plecy/);
    await page.keyboard.press('Escape');
    await page.locator('.modal').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.worn-row.on[data-worn="back"]').count(), 0);
    // nothing sticks out of the smallest window
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.skin-page *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).map((el) => el.className)), []);
  });
});

ui('Sklep: the wardrobe stands on three shelves – Ubrania, Akcesoria, Aury; a thing of Hammer+\'s set is „Masz w Hammer+”, the rest is half price; English names', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await until(() => document.querySelector('.shop-tab[data-tab="clothes"]'));
    const counts = await page.locator('.shop-tab').evaluateAll((els) => Object.fromEntries(els.map((el) => [el.dataset.tab, el.querySelector('i')?.textContent ?? ''])));
    assert.deepEqual([counts.clothes, counts.gear, counts.aura, counts.hat, counts.pet, counts.wings, counts.halo, counts.trail], ['64', '36', '12', '32', '25', '15', '12', '16']);
    await page.locator('.shop-tab[data-tab="clothes"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 64);
    // shirts, then trousers, then shoes – each says what it is and costs its kind's price
    const tile = (key) => page.locator(`.shop-item[data-key="${key}"]`).innerText();
    assert.match(await tile('shirt/hoodie'), /Bluza Hammer[\s\S]*Koszulka \/ bluza[\s\S]*500/);
    assert.match(await tile('pants/hakama'), /Hakama[\s\S]*Spodnie[\s\S]*400[\s\S]*200/);
    assert.match(await tile('shoes/wingedshoes'), /Skrzydlate sandały[\s\S]*Buty[\s\S]*250[\s\S]*125/);
    // … then what goes on the hands; a thing for the neck stands with the accessories
    assert.match(await tile('hands/watch'), /Zegarek i bransoletka[\s\S]*Na dłonie[\s\S]*250[\s\S]*125/);
    // the window of one thing: on the player's skin from the front and from behind
    await page.locator('.shop-item[data-key="shirt/puffer"]').click();
    await page.locator('.modal .shop-buy').waitFor();
    await until(() => document.querySelectorAll('.modal .shop-stage .skin-view').length === 2);
    assert.match(await page.locator('.modal .shop-buy').innerText(), /Puchówka[\s\S]*Leży na tułowiu i rękach Twojej skórki/);
    await page.keyboard.press('Escape');
    await page.locator('.modal').waitFor({ state: 'detached' });
    // with Hammer+: the set's four of each kind are not sold, the rest shows the lower price
    await page.evaluate(() => window.__plus(true));
    await until(() => /Masz w Hammer\+/.test(document.querySelector('.shop-item[data-key="shirt/hoodie"]')?.textContent ?? ''));
    assert.equal(await page.locator('.shop-item', { hasText: 'Masz w Hammer+' }).count(), 16);
    await page.locator('.shop-tab[data-tab="aura"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 12);
    assert.equal(await page.locator('.shop-item', { hasText: 'Masz w Hammer+' }).count(), 4);
    assert.match(await tile('aura/firering'), /Krąg ognia[\s\S]*Aura[\s\S]*300/);
    await page.locator('.shop-tab[data-tab="gear"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 36);
    assert.match(await tile('back/quiver'), /Kołczan[\s\S]*Na plecy/);
    assert.match(await tile('neck/medal'), /Medal[\s\S]*Na szyję[\s\S]*250/);
  });
  await withLauncher({ lang: 'en' }, async ({ page, nav, until }) => {
    await nav('Shop');
    await page.locator('.shop-tab[data-tab="clothes"]').click();
    await until(() => document.querySelectorAll('.shop-item').length === 64);
    await translated(page);
    assert.match(await page.locator('.shop-item[data-key="shirt/leather"]').innerText(), /Leather jacket[\s\S]*Shirt \/ hoodie/);
    assert.match(await page.locator('.shop-tab[data-tab="gear"]').innerText(), /Accessories/);
    await nav('Skin');
    await page.locator('.wr-tab[data-tab="extras"]').click();
    await until(() => document.querySelectorAll('.hcos-group').length === 3);
    await translated(page);
    assert.deepEqual(await page.locator('.hcos-group b').allInnerTexts(), ['Clothes', 'Cosmetics', 'Glow']);
    assert.deepEqual(await page.locator('.hcos-slot b').allInnerTexts(), ['Shirt', 'Trousers', 'Shoes', 'On the hands']);
    assert.equal(await page.locator('.hcos[data-cosmetic="spacesuit"] > b').innerText(), 'Space suit');
  });
});

/* ── „Edycja limitowana” (js/limited.js) ── */
ui('Edycje limitowane: the countdown in words – days and hours, hours and minutes, the last hour in minutes; warmer on the last day; Polish plurals and English', async () => {
  const said = async (lang) => {
    let out = null;
    await withLauncher({ lang }, async ({ page }) => {
      out = await page.evaluate(() => {
        const [M, H, D] = [60_000, 3_600_000, 86_400_000];
        const L = window.HS.limited;
        const times = [30 * D, 5 * D + 3 * H, 2 * D + 5 * H, 2 * D, D + H, D, 23 * H + 59 * M, 5 * H, H + M, H, 59 * M, 1 * M, 5_000, -5];
        return {
          words: times.map((t) => L.words(t)),
          short: times.slice(0, 9).map((t) => L.words(t, true)),
          heat: times.map((t) => L.heat(t)),
          states: [L.stateOf(null), L.stateOf({ until: 10 }, 9), L.stateOf({ until: 10 }, 10), L.stateOf({ until: 10, from: 5 }, 4), L.stateOf({ until: 10, from: 5 }, 5)],
          open: [L.open(null), L.open({ until: Date.now() + D }), L.open({ until: Date.now() - 1 }), L.open({ from: Date.now() + H, until: Date.now() + D })],
        };
      });
      const shown = await page.evaluate(async () => {
        const el = window.HS.limited.countdown(Date.now() + 2 * 86_400_000 + 5 * 3_600_000 + 20_000);
        document.body.append(el);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // (translated in the frame after it was added)
        const text = el.innerText.replace(/\s+/g, ' ').trim();
        el.remove();
        return text;
      });
      out.shown = shown;
    });
    return out;
  };
  const pl = await said('pl');
  assert.deepEqual(pl.words, ['30 dni', '5 dni 3 h', '2 dni 5 h', '2 dni', '1 dzień 1 h', '1 dzień', '23 h 59 min', '5 h', '1 h 1 min', '1 h', '59 min', '1 min', '1 min', '1 min']);
  assert.deepEqual(pl.short, ['30 dni', '5 dni', '2 dni', '2 dni', '1 dzień', '1 dzień', '23 h', '5 h', '1 h']);
  assert.deepEqual(pl.heat, ['', '', '', '', '', 'warm', 'warm', 'warm', 'warm', 'hot', 'hot', 'hot', 'hot', 'hot']);
  assert.deepEqual(pl.states, [null, 'runs', 'over', 'waits', 'runs']);
  assert.deepEqual(pl.open, [true, true, false, false]);
  assert.equal(pl.shown, 'Jeszcze 2 dni 5 h');
  assert.equal((await said('en')).shown, 'Ends in 2 days 5 h');
});

ui('Sklep → „Limitowane”: the shelf at the top, the window says until when, bought it is „Twoja od…”; nothing limited – no shelf and no tab', async () => {
  const HOUR = 3_600_000;
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-items .shop-item').first().waitFor();
    assert.equal(await page.locator('.shop-limited, .shop-tab[data-tab="limited"], .shop-badge.lim').count(), 0, 'as before while nothing is limited');
    await page.evaluate((H) => window.__limited({ 'wings/galaxy': { until: Date.now() + 53 * H + 30_000 }, 'hat/pirate': { from: Date.now() + H, until: Date.now() + 80 * H }, 'pet/unicorn': { until: Date.now() - H } }), HOUR);
    const shelf = page.locator('.shop-limited');
    await shelf.waitFor();
    assert.deepEqual(await shelf.locator('.shop-item').evaluateAll((x) => x.map((e) => e.dataset.key)), ['wings/galaxy'], 'only what can be got now');
    assert.match(await shelf.innerText(), /Limitowane[\s\S]*LIMITOWANA[\s\S]*Galaktyczne skrzydła[\s\S]*700[\s\S]*Jeszcze\s+2 dni 5 h/i);
    await page.locator('.shop-tab[data-tab="pet"]').click();
    assert.equal(await page.locator('.shop-item[data-key="pet/unicorn"]').count(), 0, 'what is over is on no shelf');
    await page.locator('.shop-tab[data-tab="limited"]').click();
    assert.equal(await page.locator('.shop-items .shop-item').count(), 1);
    await page.locator('.shop-item[data-key="wings/galaxy"]').click();
    const box = page.locator('.modal .lim-box');
    assert.match(await box.innerText(), /Do kupienia do \d+ \p{L}+( \d{4})?, \d\d:\d\d[\s\S]*Potem mają ją tylko ci, którzy zdążyli\.[\s\S]*2 dni 5 h/u);
    await page.locator('.modal .btn.primary', { hasText: 'Kup za' }).click();
    await page.locator('.modal .lim-box.own').waitFor();
    assert.match(await page.locator('.modal .lim-box.own').innerText(), /Twoja od \d+ \p{L}+ \d{4}/u);
    await page.locator('.modal-head button').click();
    // the wardrobe: the player's own says so with the day; one that is over has no price and no „Kup”; one to come waits
    await page.evaluate(() => window.HS.skinUi.open('extras', 'wings'));
    const mine = page.locator('.hcos[data-cosmetic="galaxy"]');
    await mine.waitFor();
    await until(() => document.querySelector('.hcos[data-cosmetic="galaxy"] .lim-mark.own'));
    assert.match(await mine.innerText(), /Od \d+ \p{L}+\s+Limitowana/u);
    assert.match(await mine.getAttribute('title'), /^Edycja limitowana – masz ją od /);
    await page.evaluate(() => window.HS.skinUi.open('extras', 'pet'));
    const gone = page.locator('.hcos[data-cosmetic="unicorn"]');
    await until(() => /Już niedostępna/.test(document.querySelector('.hcos[data-cosmetic="unicorn"]')?.innerText ?? ''));
    assert.doesNotMatch(await gone.innerText(), /800|Hammer\+/);
    await gone.click();
    await page.locator('.modal .lim-box.over').waitFor();
    assert.match(await page.locator('.modal').innerText(), /Już niedostępna[\s\S]*Mają ją tylko ci, którzy zdążyli\./);
    assert.deepEqual(await page.locator('.modal-foot button').allInnerTexts(), ['Zamknij'], 'no dead „Kup”');
    await page.locator('.modal-head button').click();
    await page.evaluate(() => window.HS.skinUi.open('extras', 'hat'));
    await until(() => /Wkrótce/.test(document.querySelector('.hcos[data-cosmetic="pirate"]')?.innerText ?? ''));
    await page.locator('.hcos[data-cosmetic="pirate"]').click();
    assert.match(await page.locator('.modal .lim-box.waits').innerText(), /Wkrótce – od /);
  });
});

ui('A page left open past the end: the shelf and the open window change by themselves, by the website\'s clock, and the Sklep is asked again', async () => {
  await withLauncher({}, async ({ page, nav, until }) => {
    await nav('Sklep');
    await page.locator('.shop-items .shop-item').first().waitFor();
    // this computer's clock is an hour behind: the website's end is an hour and two seconds ahead of it
    await page.evaluate(() => {
      const st = window.__limited({ 'wings/galaxy': { until: Date.now() + 3_602_000 } });
      const send = (skew) => window.__emit('hammers:update', { ...st, skew });
      send(3_600_000);
      window.__asked = 0;
      const refresh = window.hs.hammers.refresh;
      window.hs.hammers.refresh = async (...args) => ((window.__asked += 1), window.__limited({ 'wings/galaxy': { until: Date.now() - 1 } }), refresh(...args));
    });
    await page.locator('.shop-limited .shop-item[data-key="wings/galaxy"]').click();
    await page.locator('.modal .btn.primary', { hasText: 'Kup za' }).waitFor();
    assert.match(await page.locator('.modal .lim-box-left').innerText(), /1 min/);
    await page.locator('.modal .lim-box.over').waitFor();
    assert.equal(await page.locator('.modal .btn', { hasText: 'Kup za' }).count(), 0);
    assert.equal(await page.locator('.shop-limited').count(), 0, 'the shelf is gone too');
    assert.equal(await page.evaluate(() => window.__asked), 0, 'before the Sklep was asked');
    await page.waitForFunction(() => window.__asked >= 1, null, { timeout: 30_000 });
    await until(() => document.querySelector('.modal .lim-box.over'));
  });
});

ui('Polecane serwery: „Serwer specjalny” first in a golden frame with a light, the bumped one right under it', async () => {
  const special = () => (window.__featured = [
    { id: 'zloty', name: 'Złota Kraina', address: 'mc.zlota-kraina.pl', description: 'Partner z ramką.', tags: ['partner'], icon: null, mc: '1.21.4', loader: 'fabric', pack: null, special: true },
    { id: 'zwykly', name: 'Zwykły', address: 'mc.zwykly.pl', description: 'Drugi na liście.', tags: ['partner'], icon: null, mc: '1.21.4', loader: null, pack: null, bumped: true, bumpedUntil: Date.now() + 3600e3 },
    { id: 'trzeci', name: 'Trzeci', address: 'mc.trzeci.pl', description: 'Trzeci na liście.', tags: ['partner'], icon: null, mc: null, loader: null, pack: null },
  ]);
  await withLauncher({ patch: special }, async ({ page, nav, until }) => {
    await nav('Serwery');
    const first = page.locator('.feat.special');
    await first.locator('.fx-ring i').waitFor({ state: 'attached' });
    assert.match(await first.innerText(), /Złota Kraina[\s\S]*Serwer specjalny/);
    assert.equal(await page.locator('.feat.special').count(), 1);
    assert.match(await page.locator('.feat-grid .feat').first().innerText(), /Zwykły[\s\S]*Podbity/);
    assert.equal(await page.locator('.feat-grid .feat').count(), 2, 'the others take turns under it');
    assert.equal(await page.locator('.feat-turns').count(), 1, 'the turns of the others are still said');
    // above everything else on the page – the player's own list and the other servers – and across its whole width
    await page.locator('.server-row').first().waitFor();
    const at0 = await page.evaluate(() => { const box = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top, r.bottom, r.width]; }; return { gold: box('.feat.special'), grid: box('.feat-grid'), own: box('.server-row'), page: box('.split-page')[2] }; });
    assert.ok(at0.gold[1] <= at0.grid[0] && at0.gold[1] <= at0.own[0] && Math.abs(at0.gold[2] - at0.page) < 2, JSON.stringify(at0));
    // (measured inside the page in one go: the cards are drawn anew with every ping answer)
    await until(() => {
      const grid = document.querySelector('.feat-grid');
      const card = grid?.querySelector('.feat.special');
      return Boolean(card) && Math.abs(card.getBoundingClientRect().width - grid.getBoundingClientRect().width) < 2; // the whole width
    });
    // the light runs round
    const turn = () => page.evaluate(() => getComputedStyle(document.querySelector('.feat.special .fx-ring i')).transform);
    const at = await turn();
    await until((was) => getComputedStyle(document.querySelector('.feat.special .fx-ring i')).transform !== was, at);
    // on Graj it stands by itself too, small, with the same frame – not behind a tab
    await nav('Graj');
    await page.locator('.home-side .feat.compact.special .fx-ring i').waitFor({ state: 'attached' });
    assert.ok(await page.locator('.home-side .feat.compact.special').isVisible());
  });
});

/* One Chromium for the whole file; every test has a window (and a fake launcher) of its own. */
test.describe('the interface in Chromium', { concurrency: 4 }, () => {
  test.before(async () => {
    if (available) browser = await chromium.launch();
  });
  test.after(async () => {
    await browser?.close();
  });
  for (const [name, walk] of walks) test(name, { skip }, walk);
});
