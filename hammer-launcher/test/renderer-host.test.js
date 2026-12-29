'use strict';

/* „Mój serwer” (src/renderer/views/host.js) in Chromium on the fake launcher of scripts/preview.js: making a server, its
   address through playit.gg, people who knock, the console, plugins, the world and the settings – and what the rest of
   the window shows of it. Needs Playwright's Chromium – without it the tests are skipped. */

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
const asset = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', file), 'utf8'));
const DICTIONARY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));

const SERVER = { id: 'ekipa', name: 'Survival z ekipą', kind: 'paper', kindName: 'Paper', mcVersion: '1.21.8', beta: false, memoryMb: 4096, port: 25565, autoAddress: true, showFriends: true, instanceId: null, state: 'running', progress: null, working: null, startedAt: Date.now() - 60e3, stoppingSince: null, lastStarted: 1, players: [{ name: 'Kowal', since: Date.now() - 60e3 }], knocking: [{ name: 'Marek2012', at: 1 }], maxPlayers: 10, whitelist: true, onlineMode: true, error: null, restart: false, address: { local: 'localhost', lan: '192.168.1.14' }, domain: { name: null, address: null, ready: false, waiting: false }, world: true };
const OWN = { name: 'ekipa', address: 'ekipa.hammerclient.com', ready: true, waiting: false };
const LINKED = { linked: true, phase: 'online', address: 'ekipa.gl.joinmc.link' };

let browser = null;
async function withLauncher({ hosts = [], tunnel = null, zone = 'hammerclient.com', width = 1240, height = 780, lang = 'pl' } = {}, walk) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript(
      ([capes, cosmetics, itemskins, styles, h, t, z]) => Object.assign(window, { __zone: z, __capes: capes, __cosmetics: cosmetics, __itemskins: itemskins, __styles: styles, __hosts: h, __tunnel: t }),
      [asset('capes/capes.json'), asset('cosmetics/cosmetics.json'), asset('itemskins/itemskins.json').items, asset('styles/styles.json'), hosts, tunnel, zone],
    );
    await page.addInitScript(mock);
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    await page.goto(PAGE, { timeout: 40000 }); // (a machine busy with other things)
    await page.waitForSelector('#app:not(.booting)');
    await page.locator('.nav-item[data-page="servers"]').click();
    await page.locator('#subtabs .subtab[data-page="host"]').click();
    const until = (fn, value) => page.waitForFunction(fn, value, { timeout: 30000 });
    const tab = (id) => page.locator(`.hub-tab[data-tab="${id}"]`).click();
    await walk({ page, until, tab });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}

const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

ui('the server\'s own name: made from what is typed, copied and sent instead of the one from playit.gg, changed in one window', async () => {
  await withLauncher({ hosts: [], tunnel: LINKED }, async ({ page }) => {
    await page.locator('[data-act="create"]').click();
    const name = page.locator('.host-form label.field input').first();
    await name.fill('Żółty Smok!');
    assert.equal(await page.locator('.host-nice').textContent(), 'zolty-smok.hammerclient.com');
    await name.fill('☠');
    assert.equal(await page.locator('.host-nice').count(), 0, 'no address can be made of it – none is promised');
  });
  await withLauncher({ hosts: [{ ...SERVER, name: 'Ekipa', domain: OWN }], tunnel: LINKED }, async ({ page, until, tab }) => {
    assert.equal(await page.locator('.host-address code').textContent(), 'ekipa.hammerclient.com');
    assert.deepEqual(await page.locator('.host-lan code').allTextContents(), ['ekipa.gl.joinmc.link', '192.168.1.14', 'localhost']);
    await page.locator('.host-acts button', { hasText: 'Kopiuj adres' }).click();
    await page.locator('#toasts .toast', { hasText: 'Adres serwera skopiowany.' }).waitFor();
    // a taken name is refused in the window, the next one is on its way until DNS knows it
    await page.locator('.host-address [data-act="domain"]').click();
    const go = page.locator('.modal-foot .btn.primary');
    assert.equal(await go.isDisabled(), true, 'the same name again');
    await page.locator('.host-domain input').fill('zajęty');
    await go.click();
    await page.locator('#toasts .toast', { hasText: 'jest już zajęty – wolny jest np. zajety2' }).waitFor();
    await page.locator('.host-domain input').fill('Nasz Świat');
    await page.locator('.host-domain input').press('Enter');
    await page.locator('.host-soon b', { hasText: 'nasz-swiat.hammerclient.com' }).waitFor();
    assert.equal(await page.locator('.host-address code').textContent(), 'ekipa.gl.joinmc.link', 'the one that works stays on top');
    // the settings; another name of the server: the address stays unless the player says so
    await tab('settings');
    await until(() => document.querySelector('.host-own')?.textContent === 'nasz-swiat.hammerclient.com');
    const title = page.locator('.host-settings input').first();
    await title.fill('Nowa Ekipa');
    await title.press('Tab');
    await page.locator('.modal', { hasText: 'Zmienić też adres?' }).getByRole('button', { name: 'Zostaw stary' }).click();
    assert.equal(await page.locator('.host-own').textContent(), 'nasz-swiat.hammerclient.com');
    await page.locator('.host-settings input').first().fill('Druga Ekipa');
    await page.locator('.host-settings input').first().press('Tab');
    await page.locator('.modal').getByRole('button', { name: 'Zmień adres' }).click();
    await until(() => document.querySelector('.host-own')?.textContent === 'druga-ekipa.hammerclient.com');
  });
});

ui('a website that gives no names: only the address from playit.gg, no word of another one', async () => {
  await withLauncher({ hosts: [SERVER], tunnel: LINKED, zone: null }, async ({ page, tab }) => {
    assert.equal(await page.locator('.host-address code').textContent(), 'ekipa.gl.joinmc.link');
    await tab('settings');
    await page.locator('.host-settings .set-row').first().waitFor();
    assert.equal(await page.locator('.host-own, [data-act="domain"]').count(), 0);
  });
});

ui('the first server: the window asks for the EULA, offers the version played now, and starts it', async () => {
  await withLauncher({}, async ({ page, until }) => {
    await page.locator('[data-act="create"]').click();
    const go = page.locator('.modal-foot .btn.primary');
    await until(() => document.querySelector('.host-form .select')?.value);
    assert.equal(await page.locator('.host-form .select').first().inputValue(), await page.evaluate(() => HS.state.instance.mcVersion), 'friends and the player can come in at once');
    assert.equal(await go.isDisabled(), true, 'not without the player’s own tick');
    await page.locator('.host-eula input').check();
    assert.equal(await go.isDisabled(), false);
    await page.locator('.host-form .input').first().fill('  ');
    assert.equal(await go.isDisabled(), true, 'a server needs a name');
    await page.locator('.host-form .input').first().fill('Nasz serwer');
    await page.locator('[data-kind="vanilla"]').click();
    await until(() => !document.querySelector('.modal-foot .btn.primary').disabled);
    await go.click();
    await until(() => document.querySelector('.hub-name h1')?.textContent === 'Nasz serwer');
    await until(() => document.querySelector('.host-state')?.classList.contains('running'));
    const made = await page.evaluate(() => window.__hostCreated);
    assert.deepEqual([made.kind, made.eula, made.fields, made.world], ['vanilla', true, { 'white-list': true }, null]);
    assert.equal(await page.locator('.hub-tab[data-tab="addons"]').count(), 0, 'plain Minecraft has no plugins');
    // the rest of the window knows about it
    assert.equal(await page.locator('.nav-item[data-page="servers"] .nav-live').count(), 1);
    assert.equal(await page.locator('.act-row[data-act="host"]').count(), 0, 'not over its own page, which says it all');
    await page.evaluate(() => HS.go('friends'));
    assert.equal(await page.locator('.act-row[data-act="host"] b').textContent(), 'Nasz serwer');
    await page.locator('.act-row[data-act="host"] .act-main').click();
    await until(() => document.querySelector('.hub-name h1')?.textContent === 'Nasz serwer' && !document.querySelector('.act-row[data-act="host"]'));
    // the address: the page of playit.gg opens once, and the address comes by itself
    await page.locator('[data-act="link"]').click();
    await until(() => document.querySelector('.host-address.on code')?.textContent.includes('.joinmc.link'));
    await page.locator('.host-acts .btn.primary').click();
    await until(() => /^https:\/\/hammerclient\.com\/join\?server=/.test(window.__clipboard ?? ''));
  });
});

ui('a running server: a knock is let in, the console takes commands, plugins are added, stopping asks when someone plays', async () => {
  await withLauncher({ hosts: [SERVER], tunnel: LINKED }, async ({ page, until, tab }) => {
    await page.locator('.host-knock .btn.primary').click();
    await until(() => !document.querySelector('.host-knock') && window.__host.people.whitelist.includes('Marek2012'));

    await tab('console');
    await until(() => document.querySelector('.host-console')?.textContent.includes('Kowal joined the game'));
    await page.locator('.host-command .input').fill('say hej');
    await page.keyboard.press('Enter');
    await until(() => document.querySelector('.host-console').lastElementChild.textContent === '> say hej');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.locator('.host-command .input').inputValue(), 'say hej', 'the last command comes back');

    await tab('addons');
    const pick = page.locator('.host-pick', { hasText: 'ViaVersion' }).first();
    await pick.locator('.btn').click();
    await until(() => window.__host.addons.some((a) => a.projectId === 'viaversion'));
    await until(() => ![...document.querySelectorAll('.host-pick b')].some((b) => b.textContent === 'ViaVersion'));

    await tab('players');
    await page.locator('.host-person', { hasText: 'Kowal' }).first().locator('.btn', { hasText: 'Zbanuj' }).click();
    await until(() => window.__host.people.banned.includes('Kowal'));

    await tab('settings');
    const premium = page.locator('.set-row', { hasText: 'Tylko konta premium' }).locator('input');
    await premium.click({ force: true });
    await page.locator('.modal-foot .btn.ghost').click();
    await until(() => !document.querySelector('.modal'));
    assert.equal(await page.evaluate(() => window.__host.fields['online-mode']), true, 'the warning was read and nothing changed');
    assert.equal(await page.locator('.set-row', { hasText: 'Tylko konta premium' }).locator('input').isChecked(), true);

    await page.evaluate(() => window.__emit('host:state', { ...window.__host.servers[0], players: [{ name: 'Ola', since: 1 }] }));
    await page.locator('[data-act="stop"]').click();
    await until(() => document.querySelector('.modal')?.textContent.includes('Ola'));
    await page.locator('.modal-foot .btn').last().click();
    await until(() => document.querySelector('.host-state')?.classList.contains('stopped'));
  });
});

ui('a server that stopped by itself says why; its world comes back from a copy; deleting leaves the welcome', async () => {
  await withLauncher({ hosts: [{ ...SERVER, state: 'stopped', players: [], knocking: [], error: 'Serwerowi skończyła się pamięć. Ustaw mu więcej pamięci w Ustawieniach serwera.' }] }, async ({ page, until, tab }) => {
    assert.match(await page.locator('.hub-note.err').textContent(), /skończyła się pamięć/);
    await tab('world');
    await page.locator('.installed-row .btn', { hasText: 'Przywróć' }).first().click();
    await page.locator('.modal .btn.primary').click();
    await until(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Świat przywrócony')));
    await tab('settings');
    await page.locator('.set-row', { hasText: 'Razem ze światem' }).locator('.btn').click();
    await page.locator('.modal .btn.danger').click();
    await until(() => document.querySelector('.host-hero'));
    assert.equal(await page.locator('.act-row[data-act="host"]').count(), 0);
  });
});

ui('English: no Polish is left on any tab', async () => {
  await withLauncher({ hosts: [{ ...SERVER, name: 'Test' }], lang: 'en' }, async ({ page, until, tab }) => {
    for (const id of ['overview', 'console', 'players', 'addons', 'world', 'settings']) {
      await tab(id);
      await until(() => !document.querySelector('.hub-pane .skeleton'));
      // (the English goes in right before the next frame is painted, so nobody sees the Polish – `flush` does it at once)
      const polish = await page.evaluate(() => {
        window.HS_I18N.flush();
        const out = [];
        const walk = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) if (/[ąćęłńśźż]|(?<!\p{L})(z|w|i|kopie|pluginy|listy|nick|serwer)(?!\p{L})/iu.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest('[data-no-i18n],.console')) out.push(walk.currentNode.data);
        return out;
      });
      // the labels nobody sees (screen readers, tooltips): each one is the English of a text of the dictionary, or a name
      const labels = await page.evaluate(() => (window.HS_I18N.flush(), [...document.querySelectorAll('#view [placeholder], #view [title], #view [aria-label]')].filter((el) => !el.closest('[data-no-i18n]')).flatMap((el) => ['placeholder', 'title', 'aria-label'].map((a) => el.getAttribute(a) ?? '')).filter(Boolean)));
      const words = labels.join(' ').toLowerCase().split(/[^\p{L}]+/u);
      polish.push(...new Set(words.filter((w) => /[ąćęłńśźż]/.test(w) || ['szukaj', 'pluginy', 'mody', 'nick', 'serwer', 'gracz', 'komenda', 'opis', 'pokaz', 'kopie', 'listy', 'usun', 'folder serwera'].includes(w))));
      assert.deepEqual(polish, [], id);
    }
  });
});

ui('a small window: nothing is wider than the page and the menu does not scroll', async () => {
  await withLauncher({ hosts: [SERVER], tunnel: LINKED, width: 1040, height: 660 }, async ({ page, until, tab }) => {
    for (const id of ['overview', 'console', 'players', 'addons', 'world', 'settings']) {
      await tab(id);
      await until(() => !document.querySelector('.hub-pane .skeleton'));
      assert.ok(await page.evaluate(() => document.getElementById('view').scrollWidth <= document.getElementById('view').clientWidth), id);
    }
    assert.ok(await page.evaluate(() => { const nav = document.getElementById('nav'); return nav.scrollHeight <= nav.clientHeight + 1; }), 'the menu fits with the server under it');
  });
});

ui('the settings show what the server really has: a switch goes back when saving failed, 500 players become the 100 it takes; a nickname being typed stays when somebody comes in', async () => {
  await withLauncher({ hosts: [{ ...SERVER, state: 'stopped', players: [], knocking: [], startedAt: null }], tunnel: LINKED }, async ({ page, until, tab }) => {
    await page.evaluate(() => {
      const real = window.hs.host.set;
      const clamp = (n, min, max) => Math.min(max, Math.max(min, Math.round(n)));
      // (as src/main/hostprops.js: a number out of range is brought back into it)
      window.hs.host.set = async (id, patch) => {
        if (window.__fail) throw new Error('Nie udało się zapisać server.properties.');
        const f = { ...patch.fields };
        if ('max-players' in f) f['max-players'] = clamp(f['max-players'], 1, 100);
        if ('view-distance' in f) f['view-distance'] = clamp(f['view-distance'], 3, 32);
        return real(id, { ...patch, ...(patch.fields && { fields: f }) });
      };
    });
    await tab('settings');
    const row = (title) => page.locator('.set-row', { has: page.locator('b', { hasText: title }) }).first();
    const value = (title, want) => until(([t, w]) => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent.includes(t))?.querySelector('input,select').value === w, [title, want]);
    const checked = (title, want) => until(([t, w]) => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent.includes(t))?.querySelector('input').checked === w, [title, want]);
    const typed = async (title, text) => {
      await row(title).locator('input').fill(text);
      await row(title).locator('input').press('Tab');
    };
    await row('Najwięcej graczy').waitFor();
    await typed('Najwięcej graczy', '500');
    await value('Najwięcej graczy', '100');
    await typed('Zasięg widzenia', '1');
    await value('Zasięg widzenia', '3');
    await page.evaluate(() => (window.__fail = true));
    for (const title of ['Hardcore', 'Latanie', 'Wpuszczaj tylko graczy z listy', 'Adres dla znajomych (playit.gg)', 'Pokazuj znajomym z launchera']) {
      const was = await row(title).locator('input').isChecked();
      await page.evaluate(() => document.getElementById('toasts').replaceChildren());
      await row(title).locator('.switch').click();
      await until(() => document.querySelector('.toast.err'));
      await checked(title, was);
    }
    const mode = await row('Tryb gry').locator('select').inputValue();
    await row('Tryb gry').locator('select').selectOption(mode === 'creative' ? 'survival' : 'creative');
    await value('Tryb gry', mode);
    await typed('Najwięcej graczy', '20');
    await value('Najwięcej graczy', '100');
    await page.evaluate(() => (window.__fail = false));
    await row('Hardcore').locator('.switch').click();
    await until(() => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('b')?.textContent.includes('Hardcore')).querySelector('input').checked);

    await tab('players');
    const nick = page.locator('.host-add input');
    await nick.click();
    await page.keyboard.type('Jan');
    await page.keyboard.press('ArrowLeft');
    await page.evaluate((server) => window.__emit('host:state', { ...server, players: [{ name: 'Ktos', since: 1 }], knocking: [{ name: 'Nowy', at: 1 }] }), { ...SERVER });
    await until(() => document.querySelector('.hub-pane')?.textContent.includes('Nowy'));
    await until(() => [...document.querySelectorAll('.host-person b')].some((b) => b.textContent === 'Kowal'));
    await page.keyboard.type('X');
    assert.equal(await nick.inputValue(), 'JaXn', 'typed on in the same place');
  });
});

test('„Mój serwer” in the window', { skip }, async (t) => {
  browser = await chromium.launch();
  try {
    // each walk has its own page – three at a time
    const queue = [...walks];
    await Promise.all([1, 2, 3].map(async () => {
      while (queue.length) {
        const [name, walk] = queue.shift();
        await t.test(name, walk);
      }
    }));
  } finally {
    await browser.close();
  }
});
