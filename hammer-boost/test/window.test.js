'use strict';

/** The window itself, in Chromium with a made-up computer (scripts/fake.js): what a player clicks, and what the app is then asked to do. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { serve, made, open } = require('../scripts/preview');

let chromium;
try {
  chromium = require('playwright').chromium;
} catch {
  // not installed: the tests below are skipped
}
let browser;
let server;
test.before(async () => {
  server = await serve();
  browser = await chromium?.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }).catch(() => null);
});
test.after(async () => {
  await browser?.close();
  server.close();
});
const quick = (change = () => {}) => made((d) => {
  d.speed = 0.05;
  d.settings.motion = false;
  change(d);
});
const screen = (name, change, fn, size) => test(name, async (t) => {
  if (!browser) return t.skip('brak Chromium');
  const { page, errors } = await open(browser, server.url, quick(change), size);
  await page.waitForFunction(() => window.HB?.state.tweaks);
  await fn(page);
  assert.deepEqual(errors, []);
  await page.close();
  return undefined;
});
const calls = (page, name) => page.evaluate((n) => window.fakeCalls.filter((c) => c[0] === n).map((c) => c[1]), name);
const text = (page, sel) => page.locator(sel).first().innerText();

screen('BOOST: lista, odznaczenie jednego, włączenie, gotowe', undefined, async (page) => {
  const n = await page.evaluate(() => window.HB.todo().length);
  assert.ok(n >= 5);
  assert.match(await text(page, '.say h1'), new RegExp(`${n}\\s+ustawie`));
  await page.click('.dock .go');
  await page.click('.sheet .tick >> nth=1');
  assert.match(await text(page, '.sheet .foot .hot'), new RegExp(`Włącz ${n - 1} `));
  await page.click('.sheet .foot .hot');
  await page.waitForFunction(() => window.HB.todo().length === 1);
  const [asked] = await calls(page, 'apply');
  assert.equal(asked.ids.length, n - 1);
  // the graphics of the game one plays went along, and the summary says what happened and what only hands can do
  assert.deepEqual(await calls(page, 'configApply'), [{ game: 'fortnite', preset: 'sharp', scale: null }]);
  await page.waitForSelector('.doneList');
  assert.match(await text(page, '.sheet'), /Grafika w Fortnite: Ostro i płynnie[\s\S]*ustawie[\s\S]*W każdej grze, samo[\s\S]*musisz zrobić to sam/);
  await page.click('.sheet .foot .hot');
  await page.waitForFunction(() => /1\s+ustawienie czeka/.test(document.querySelector('.say h1').innerText));
  await page.click('.dock .go:not(:disabled)');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.sheet').count(), 0);
  assert.equal((await calls(page, 'apply')).length, 1, 'Esc niczego nie włącza');
});

screen('grafika gry: zestaw, rozdzielczość 3D i powrót do swoich', undefined, async (page) => {
  await page.evaluate(() => window.HB.go('games', { id: 'fortnite' }));
  await page.click('.gfx .row:has-text("Maks. FPS") .btn');
  await page.waitForSelector('.gfx .row.on:has-text("Maks. FPS")');
  await page.click('.gfx .scale button:has-text("80%")');
  await page.waitForSelector('.gfx .scale .on:has-text("80%")');
  assert.deepEqual(await calls(page, 'configApply'), [{ game: 'fortnite', preset: 'fps', scale: null }, { game: 'fortnite', preset: 'fps', scale: 80 }]);
  await page.click('.gfx .btn:has-text("Przywróć moje")');
  await page.waitForFunction(() => !document.querySelector('.gfx .row.on'));
  assert.deepEqual(await calls(page, 'configRestore'), [{ game: 'fortnite' }]);
});

screen('Cofnij: grafika w grze stoi na liście i wraca razem z resztą', undefined, async (page) => {
  await page.evaluate(() => window.boost.call('configApply', { game: 'fortnite', preset: 'fps', scale: null }));
  await page.evaluate(() => window.boost.call('apply', { ids: ['gamedvr'] }));
  await page.evaluate(() => window.HB.go('history'));
  await page.waitForSelector('.thing:has-text("Grafika w Fortnite")');
  assert.match(await text(page, '.two h2'), /Boost: 2/);
  await page.click('.right .btn');
  await page.click('.sheet .foot .hot');
  await page.waitForFunction(() => /Nic nie jest zmienione/.test(document.querySelector('.two h2').innerText));
  assert.deepEqual(await calls(page, 'revert'), [{ ids: null }]);
});

screen('zajęte łącze: pomiar, naprawa jednym kliknięciem, przed i po, i z powrotem', undefined, async (page) => {
  await page.evaluate(() => window.HB.go('ping'));
  await page.click('.line .right .btn');
  await page.click('.line .verdict .hot');
  await page.waitForSelector('.vs.small');
  assert.deepEqual([await calls(page, 'load'), await calls(page, 'capSet')], [[undefined, { only: 'up' }], [{ mbps: 37 }]]);
  assert.match(await text(page, '.line'), /164[\s\S]*−145 ms[\s\S]*19[\s\S]*włączone/);
  await page.click('.line .btn:has-text("Wyłącz")');
  await page.waitForFunction(() => !/włączone/.test(document.querySelector('.line').innerText));
  assert.deepEqual((await calls(page, 'capSet')).at(-1), { mbps: null });
});

screen('co hamuje: dowód ze źródłem, „Zrobione” chowa to, czego komputer nie widzi', (d) => {
  d.findings = [{ id: 'laptopmode', level: 'big', icon: 'rocket', title: 'Sprawdź tryb', text: 'x', manual: true, steps: ['a'], proof: { gives: '+2–20% FPS', text: 'Ten sam laptop', name: 'Notebookcheck', url: 'https://www.notebookcheck.net/x' } }];
}, async (page) => {
  await page.click('.find .proof');
  assert.match(await text(page, '.sheet'), /\+2–20% FPS[\s\S]*Źródło: Notebookcheck/);
  await page.keyboard.press('Escape');
  await page.click('.find .btn:has-text("Zrobione")');
  await page.waitForFunction(() => !document.querySelector('.find'));
  assert.deepEqual(await calls(page, 'checked'), [{ id: 'laptopmode' }]);
});

const door = (o) => (d) => {
  d.settings.motion = false;
  Object.assign(d.access, { until: null, kind: null, code: null, devices: null, trial: { days: 3, used: o.state !== 'new' } }, o);
};
screen('wejście: bez dostępu nie ma nic poza drzwiami, darmowe dni otwierają aplikację', door({ state: 'new' }), async (page) => {
  assert.equal(await page.evaluate(() => document.body.dataset.page), 'enter');
  assert.equal(await page.locator('#rail').isVisible(), false);
  await page.keyboard.press('Control+3');
  await page.evaluate(() => window.HB.go('tweaks'));
  assert.equal(await page.evaluate(() => document.body.dataset.page), 'enter');
  assert.deepEqual(await page.locator('.plan h2').allInnerTexts(), ['1 miesiąc', 'Subskrypcja', '1 rok']);
  assert.match(await text(page, '#bar .credit'), /by Hammer Launcher[\s\S]*developed by 120FpsPlayer/i);
  await page.click('.start .btn:has-text("3 dni za darmo")');
  await page.waitForSelector('.dock .go');
  assert.match(await text(page, '#pass'), /Próba: 3 dni/);
  await page.evaluate(() => window.fakeSay('access', { ...window.HB.state.access, ok: false, state: 'over', left: 0 }));
  await page.waitForSelector('.enter h1:has-text("Darmowe dni się skończyły")');
  assert.equal(await page.locator('.start .btn').count(), 0, 'darmowych dni nie ma drugi raz');
});
screen('zakup: bez zgody nie ma płatności; po zapłacie kod i wejście', (d) => (door({ state: 'over' })(d), (d.pays = 120)), async (page) => {
  await page.click('.plan:has-text("Subskrypcja") .btn');
  assert.equal(await page.locator('.sheet .foot .hot').isDisabled(), true);
  await page.click('.agree span');
  await page.click('.sheet .foot .hot');
  await page.waitForSelector('.waiting');
  assert.deepEqual(await calls(page, 'accessBuy'), [{ plan: 'sub', consent: true }]);
  await page.waitForSelector('.paid code:has-text("HB-7K2M-9QXR-4TWZ")');
  await page.click('.sheet .foot .hot');
  await page.waitForSelector('.dock .go');
  await page.click('#rail [data-page=settings]');
  assert.match(await text(page, '.door'), /Subskrypcja[\s\S]*Odnowi się/);
  await page.click('.door .btn:has-text("Anuluj subskrypcję")');
  await page.click('.sheet .foot .btn:has-text("Anuluj subskrypcję")');
  await page.waitForSelector('.door .btn:has-text("Wznów")');
});
screen('kod: zły jest odrzucony, dobry wpuszcza', door({ state: 'over' }), async (page) => {
  await page.fill('.code input', 'nic');
  await page.click('.code .btn');
  await page.waitForSelector('.toast.bad:has-text("Nie ma takiego kodu")');
  await page.fill('.code input', 'hb-abcd-efgh-jkmn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.dock .go');
});

screen('wybór gry w doku: menu, Esc, druga gra zostaje', undefined, async (page) => {
  await page.click('.pickgame');
  assert.ok((await page.locator('.menu button').count()) >= 7);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.menu').count(), 0);
  await page.click('.pickgame');
  await page.click('.menu button:has-text("VALORANT")');
  assert.match(await text(page, '.pickgame'), /VALORANT/);
});

test('pierwszy raz: sprawdzanie, dopóki nic nie wiadomo', async (t) => {
  if (!browser) return t.skip('brak Chromium');
  const { page, errors } = await open(browser, server.url, quick((d) => (d.fresh = true)));
  await page.waitForSelector('.say h1');
  assert.match(await text(page, '.say h1'), /Sprawdzam/);
  assert.equal(await page.locator('.find').count(), 0);
  assert.deepEqual(errors, []);
  await page.close();
  return undefined;
});

test('Windows nie odpowiedział: widać to i można spróbować jeszcze raz', async (t) => {
  if (!browser) return t.skip('brak Chromium');
  const { page } = await open(browser, server.url, quick((d) => Object.assign(d, { fresh: true, lookFails: 1 })));
  await page.click('.say .btn:has-text("Spróbuj ponownie")');
  await page.waitForSelector('.dock .go:has-text("BOOST")');
  await page.close();
  return undefined;
});

screen('wszystko włączone: Graj uruchamia ostatnią grę', (d) => d.tweaks.forEach((t) => t.advised && (t.on = true)), async (page) => {
  await page.click('.dock .go:has-text("GRAJ")');
  assert.deepEqual(await calls(page, 'play'), [{ id: 'fortnite' }]);
});

screen('bez żadnego boosta: GRAJ stoi obok BOOST i uruchamia grę', undefined, async (page) => {
  assert.match(await text(page, '.dock .go'), /BOOST/);
  await page.click('.dock .free:has-text("GRAJ")');
  assert.deepEqual(await calls(page, 'play'), [{ id: 'fortnite' }]);
  assert.equal((await calls(page, 'apply')).length, 0, 'nic się przy tym nie włącza');
  for (const width of [1040, 1320]) {
    await page.setViewportSize({ width, height: 660 });
    const over = await page.evaluate(() => {
      const d = document.querySelector('.dock').getBoundingClientRect();
      const all = [...document.querySelector('.dock').children].map((x) => x.getBoundingClientRect());
      return all.some((r, i) => r.right > d.right || (i > 0 && r.left < all[i - 1].right - 1));
    });
    assert.equal(over, false, `dok mieści się przy ${width} px`);
  }
});

test('komputer jeszcze się sprawdza, a w grę można już grać', async (t) => {
  if (!browser) return t.skip('brak Chromium');
  const { page } = await open(browser, server.url, quick((d) => Object.assign(d, { fresh: true })));
  await page.waitForSelector('.dock .go:has-text("Sprawdzam")');
  await page.evaluate(() => window.fakeSay('games', [{ id: 'cs2', name: 'Counter-Strike 2', from: 'steam', canStart: true, color: '#de9b35', tips: [], servers: [] }]));
  await page.click('.dock .free:has-text("GRAJ")');
  assert.deepEqual(await calls(page, 'play'), [{ id: 'cs2' }]);
  await page.close();
  return undefined;
});

screen('gra, której nie umiemy uruchomić: bez martwego przycisku', (d) => d.games.forEach((g) => (g.canStart = false)), async (page) => {
  assert.equal(await page.locator('.dock .free').count(), 0);
});

screen('gra działa: napis, a potem tło stoi', undefined, async (page) => {
  await page.evaluate(() => window.fakeSay('session', { id: 'cs2', name: 'Counter-Strike 2', at: Date.now(), done: [{ ok: true, text: 'Pełna moc procesora' }] }));
  assert.match(await text(page, '.say h1'), /Counter-Strike 2/);
  assert.match(await text(page, '#status'), /Counter-Strike 2/);
  await page.waitForFunction(() => window.HB.stage.held());
  await page.evaluate(() => window.fakeSay('session', null));
  assert.equal(await page.evaluate(() => window.HB.stage.held()), false);
});

/** Counts what the background paints; card: what the computer says it draws with. */
const counting = (card) => `(() => {
  const g = WebGL2RenderingContext.prototype;
  const { drawElements, getParameter } = g;
  window.painted = 0;
  g.drawElements = function (...a) { window.painted += 1; return drawElements.apply(this, a); };
  g.getParameter = function (n) { return n === 37446 ? ${JSON.stringify(card)} : getParameter.call(this, n); };
})()`;
const painted = (page) => page.evaluate(() => window.painted);
/** Waits until nothing is painted for half a second. */
const stands = (page) => page.waitForFunction(() => {
  const w = window;
  if (w.lastPainted !== w.painted) [w.lastPainted, w.since] = [w.painted, Date.now()];
  return Date.now() - w.since > 500;
}, null, { polling: 100 });
const flows = async (page) => {
  const n = await painted(page);
  await page.waitForFunction((m) => window.painted > m + 24, n);
};

screen('tło płynie; stoi podczas gry, z wyłączonym ruchem i schowane', (d) => (d.settings.motion = true), async (page) => {
  await page.waitForSelector('#stage.on');
  await flows(page);
  for (const id of ['games', 'tweaks', 'ping', 'clean', 'fps', 'history', 'settings', 'start']) {
    await page.evaluate((p) => window.HB.go(p), id);
    await flows(page);
  }
  await page.evaluate(() => window.fakeSay('session', { id: 'cs2', name: 'Counter-Strike 2', at: Date.now(), done: [] }));
  await page.waitForFunction(() => window.HB.stage.held());
  await stands(page);
  await page.evaluate(() => window.fakeSay('session', null));
  await flows(page);
  await page.evaluate(() => window.fakeSay('seen', false));
  await stands(page);
  await page.evaluate(() => window.fakeSay('seen', true));
  await flows(page);
  await page.evaluate(() => window.HB.go('settings'));
  await page.click('.row:has-text("Ruchome tło") [role=switch]');
  await stands(page);
  const n = await painted(page);
  await page.evaluate(() => window.HB.go('ping'));
  await page.waitForFunction((m) => window.painted > m, n); // another page has a picture of its own …
  await stands(page); // … only a still one
}, { width: 1040, height: 660, before: counting('ANGLE (NVIDIA, GeForce RTX 4060)') });

screen('komputer, który rysuje procesorem: jeden obraz na stronę', (d) => (d.settings.motion = true), async (page) => {
  await page.waitForSelector('#stage.on');
  await stands(page);
  assert.ok((await painted(page)) > 0);
}, { width: 1040, height: 660, before: counting('ANGLE (Microsoft, Microsoft Basic Render Driver)') });

screen('bez WebGL: zwykłe ciepłe tło, wszystko działa', undefined, async (page) => {
  assert.equal(await page.locator('#stage.plain.on').count(), 1);
  await page.click('#rail [data-page=tweaks]');
  await page.click('#rail [data-page=start]');
  assert.match(await text(page, '.dock .go'), /BOOST/);
}, { before: 'HTMLCanvasElement.prototype.getContext = () => null' });

screen('monitor na 60 Hz: ustawienie i „Wróć”, gdy obraz zniknął', undefined, async (page) => {
  await page.click('.find .btn >> nth=0');
  await page.waitForSelector('.sheet');
  await page.click('.sheet .btn.quiet');
  await page.waitForFunction(() => window.fakeCalls.filter((c) => c[0] === 'fix').length === 2);
  assert.deepEqual((await calls(page, 'fix')).map((c) => c.hz), [165, 60]);
});

screen('tweaki: przełącznik, szczegóły, cudze ustawienie nie jest „cofane”', undefined, async (page) => {
  await page.evaluate(() => window.HB.go('tweaks'));
  const row = (name) => page.locator('.tw', { hasText: name });
  await row('Bez nagrywania w tle').click();
  assert.match(await text(page, '.detail h2'), /Bez nagrywania/);
  await row('Bez nagrywania w tle').locator('.switch').click();
  await page.waitForFunction(() => window.HB.state.tweaks.find((t) => t.id === 'gamedvr').on);
  await row('Bez nagrywania w tle').locator('.switch').click();
  await page.waitForFunction(() => !window.HB.state.tweaks.find((t) => t.id === 'gamedvr').on);
  await row('Tryb gry Windowsa').locator('.switch').click();
  await page.waitForSelector('.toast');
  assert.deepEqual((await calls(page, 'revert')).map((c) => c.ids), [['gamedvr']]);
  await page.click('.tabs button:has-text("Tego nie ruszamy")');
  assert.ok((await page.locator('.myths .panel').count()) >= 6);
});

screen('gry: lista, strona gry, własny adres, ukrycie', undefined, async (page) => {
  await page.click('#rail [data-page=games]');
  await page.click('.game:has-text("Counter-Strike 2")');
  await page.waitForFunction(() => /ms/.test(document.querySelector('.servers b')?.textContent));
  await page.fill('.field[aria-label="Adres serwera"]', '185.12.44.10:27015');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.servers li:has-text("185.12.44.10:27015")');
  await page.click('.servers .x');
  await page.waitForFunction(() => !document.querySelector('.servers .x'));
  await page.click('.cover .btn:has-text("Ukryj")');
  await page.click('.sheet .foot .btn >> nth=1');
  await page.waitForFunction(() => document.querySelector('.shelf') && !/Counter-Strike/.test(document.querySelector('.shelf').textContent));
});

screen('ping: na żywo, gdzie jest lag, pod obciążeniem, DNS', undefined, async (page) => {
  await page.click('#rail [data-page=ping]');
  await page.waitForFunction(() => /\d/.test(document.querySelector('.live .ms').textContent));
  for (const b of await page.$$('.tools .right .btn')) await b.click();
  await page.waitForSelector('.waypath .bad');
  await page.waitForSelector('.verdict b');
  assert.match(await text(page, '.verdict b'), /dostawcy/);
  await page.waitForSelector('.grade');
  await page.click('.dns li:has-text("Cloudflare") .btn');
  await page.waitForSelector('.dns .tag.good');
  await page.click('#rail [data-page=start]');
  assert.equal((await calls(page, 'unwatch')).length, 1, 'poza stroną nic już nie pinguje');
});

screen('porządki: autostart, programy, pliki', undefined, async (page) => {
  await page.click('#rail [data-page=clean]');
  await page.locator('.thing', { hasText: 'OneDrive' }).locator('.switch').click();
  await page.waitForFunction(() => window.fakeCalls.some((c) => c[0] === 'startupSet' && c[1].on === false));
  await page.click('.tabs button >> nth=1');
  await page.locator('.thing', { hasText: 'Wallpaper Engine' }).locator('.tick').click();
  assert.deepEqual((await calls(page, 'closeApps'))[0].list.sort(), ['onedrive.exe', 'wallpaper64.exe']);
  await page.click('.tabs button >> nth=2');
  await page.click('.btn.hot:has-text("Usuń")');
  await page.click('.sheet .foot .hot');
  await page.waitForSelector('.toast.good');
  assert.equal((await calls(page, 'cleanRun'))[0].ids.includes('shaders'), false, 'shaderów nie kasujemy bez pytania');
});

screen('test FPS: przed i po', undefined, async (page) => {
  await page.click('#rail [data-page=fps]');
  for (const label of ['before', 'after']) {
    await page.click('.fpsgo .btn.hot');
    await page.click('.sheet .foot .hot');
    await page.waitForFunction((l) => window.fakeCalls.some((c) => c[0] === 'measure' && c[1].label === l), label);
    await page.waitForFunction(() => !document.querySelector('.fpsgo .btn').disabled);
  }
  assert.equal(await page.locator('.test').count(), 2);
  assert.match(await text(page, '.vs .plus'), /0%/);
});

screen('cofnij: jedno, a potem wszystko', undefined, async (page) => {
  await page.evaluate(() => window.boost.call('apply', { ids: ['gamedvr', 'mouse', 'p2p'] }));
  await page.click('#rail [data-page=history]');
  await page.waitForFunction(() => document.querySelectorAll('.two .thing').length === 3);
  await page.click('.two .thing .btn >> nth=0');
  await page.waitForFunction(() => document.querySelectorAll('.two .thing').length === 2);
  await page.click('.head .btn');
  await page.click('.sheet .foot .hot');
  await page.waitForFunction(() => document.querySelectorAll('.two .thing').length === 0);
  assert.equal((await calls(page, 'revert')).at(-1).ids, null);
});

for (const [w, h] of [[1040, 660], [1320, 840]]) {
  for (const state of ['new', 'over', 'ask']) {
    screen(`drzwi mieszczą się w oknie: ${state}, ${w}×${h}`, door({ state }), async (page) => {
      const r = await page.evaluate(() => {
        const v = document.getElementById('view');
        return { high: v.scrollHeight - v.clientHeight, wide: v.scrollWidth - v.clientWidth, cut: [...v.querySelectorAll('.btn,h1,h2,b,small')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent) };
      });
      assert.ok(r.high <= 1 && r.wide <= 1, JSON.stringify(r));
      assert.deepEqual(r.cut, []);
    }, { width: w, height: h });
  }
}
for (const [w, h] of [[1040, 660], [1320, 840], [1829, 983]]) {
  screen(`nic nie wystaje poza okno: ${w}×${h}`, (d) => Object.assign(d.facts, { os: { ...d.facts.os, name: 'Windows 11 Pro for Workstations Insider Preview' }, gpu: { ...d.facts.gpu, name: 'GeForce RTX 5070 Ti Laptop GPU with Max-Q Design' } }), async (page) => {
    for (const id of ['start', 'games', 'tweaks', 'ping', 'clean', 'fps', 'history', 'settings']) {
      await page.evaluate((p) => window.HB.go(p), id);
      await page.waitForTimeout(120);
      const r = await page.evaluate(() => {
        const v = document.getElementById('view');
        const rail = document.getElementById('rail');
        const cut = [...v.querySelectorAll('.btn,h1,h2,.dock .n b')].filter((n) => n.offsetParent && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent.slice(0, 40));
        const box = v.getBoundingClientRect();
        const foot = v.querySelector('.dock')?.getBoundingClientRect().top ?? box.bottom;
        const right = v.querySelector('.side')?.getBoundingClientRect().left ?? innerWidth;
        for (const n of v.querySelectorAll('.side .panel,.say,.say h1')) {
          const b = n.getBoundingClientRect();
          if (b.height && (b.top < box.top - 1 || b.bottom > foot + 1 || b.right > (n.closest('.side') ? innerWidth : right) + 1)) cut.push(`${n.className}: ${Math.round(b.top)}–${Math.round(b.bottom)}`);
        }
        return { wide: v.scrollWidth - v.clientWidth, rail: rail.scrollHeight - rail.clientHeight, cut, start: document.body.dataset.page === 'start' ? v.scrollHeight - v.clientHeight : 0 };
      });
      assert.ok(r.wide <= 1 && r.rail <= 1 && r.start <= 1, `${id}: ${JSON.stringify(r)}`);
      assert.deepEqual(r.cut, [], `${id}: ucięte napisy`);
    }
  }, { width: w, height: h });
}
