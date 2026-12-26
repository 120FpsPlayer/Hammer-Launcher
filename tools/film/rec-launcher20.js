'use strict';
// The launcher's real page „Mój serwer” for TikTok #20, on the preview's backend with made-up players and our own example address:
// pictures of its three states and where the things to click stand → takes/launcher20/*.png + places.json.   node rec-launcher20.js
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const R = path.join(__dirname, '..', '..', 'hammer-launcher');
const { mock, PAGE } = require(path.join(R, 'scripts', 'preview'));
const A = (f) => JSON.parse(fs.readFileSync(path.join(R, 'src/renderer/assets', f), 'utf8'));
const OUT = path.join(__dirname, 'takes', 'launcher20');
const T = Date.now();
const server = { id: 'moj', name: 'Mój survival', kind: 'paper', kindName: 'Paper', mcVersion: '26.4', beta: false, memoryMb: 4096, port: 25565, autoAddress: true, showFriends: true, instanceId: null, state: 'running', progress: null, working: null, startedAt: T - 23 * 60e3, stoppingSince: null, lastStarted: T, players: [{ name: 'Kowal', since: T - 21 * 60e3 }, { name: 'Ola_xd', since: T - 14 * 60e3 }, { name: 'Bartek', since: T - 6 * 60e3 }], knocking: [], maxPlayers: 10, whitelist: true, onlineMode: true, error: null, restart: false, address: { local: 'localhost', lan: '192.168.1.14' }, domain: { name: 'moj-survival', address: 'moj-survival.hammerclient.com', ready: true, waiting: false }, world: true };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const places = {};
  const open = async (hosts) => {
    const p = await b.newPage({ viewport: { width: 1180, height: 780 }, deviceScaleFactor: 2 });
    p.on('pageerror', (e) => console.error(e.message));
    await p.addInitScript(([a, c, i, s, h, t]) => Object.assign(window, { __capes: a, __cosmetics: c, __itemskins: i, __styles: s, __hosts: h, __tunnel: t }), [A('capes/capes.json'), A('cosmetics/cosmetics.json'), A('itemskins/itemskins.json').items, A('styles/styles.json'), hosts, { linked: true, phase: 'online', address: 'zielony-lis.gl.joinmc.link' }]);
    await p.addInitScript(mock);
    await p.goto(PAGE);
    await p.waitForSelector('#app:not(.booting)');
    await p.evaluate(() => { HS.go('host'); document.querySelector('.version-tag').style.visibility = 'hidden'; });
    await p.waitForTimeout(700);
    return p;
  };
  const at = async (p, name, sel) => { const box = await p.locator(sel).first().boundingBox(); if (box) places[name] = [(box.x + box.width / 2) / 1180, (box.y + box.height / 2) / 780, box.width / 1180, box.height / 780]; else console.error('nie ma', sel); };
  const p1 = await open([]);
  await at(p1, 'create', '[data-act="create"]'); await at(p1, 'menu', '.nav [data-page="host"], [data-page="host"]');
  await p1.screenshot({ path: path.join(OUT, '1-pusto.png') });
  await p1.locator('[data-act="create"]').first().click(); await p1.locator('.host-form .select').first().waitFor(); await p1.locator('.host-form input').first().fill('Mój survival'); await p1.waitForTimeout(400);
  await p1.screenshot({ path: path.join(OUT, '2-nowy.png') });
  console.log(await p1.evaluate(() => [...document.querySelectorAll('.host-form *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => e.textContent.trim().slice(0, 40)).join(' | ')));
  const p2 = await open([server]);
  await p2.screenshot({ path: path.join(OUT, '3-dziala.png') });
  console.log(await p2.evaluate(() => [...document.querySelectorAll('#view button')].map((e) => `${e.dataset.act ?? ''}:${e.textContent.trim().slice(0, 30)}`).join(' | ')));
  await at(p2, 'link', 'button:has-text("Kopiuj link zaproszenia")');
  fs.writeFileSync(path.join(OUT, 'places.json'), JSON.stringify(places));
  console.log(places);
  await b.close();
})();
