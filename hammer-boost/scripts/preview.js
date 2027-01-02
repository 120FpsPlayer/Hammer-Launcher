'use strict';

/**
 * The window in Chromium with a made-up computer: pictures of every page and a check that nothing breaks on the way.
 *   node scripts/preview.js [folder] [width]x[height] [--only=start,games]
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const fake = require('./fake');
const { TWEAKS, fits, advised } = require('../src/main/tweaks');
const { describe } = require('../src/main/engine');
const { factsOf, judge } = require('../src/main/facts');
const { clean } = require('../src/main/catalog');
const GAMES = require('../src/main/gamepresets');
const { RESOLVERS } = require('../src/main/net');
const { places } = require('../src/main/clean');
const { adviceFor } = require('../src/main/startup');
const { PLANS, DAY } = require('../src/main/access');

const ROOT = path.join(__dirname, '..', 'src', 'renderer');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

function serve() {
  const server = http.createServer((req, res) => {
    const f = path.join(ROOT, path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    return fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}/index.html`, close: () => server.close() })));
}

const PROBE = {
  os: { name: 'Microsoft Windows 11 Home', build: 26200, upHours: 30, totalMb: 32600, freeMb: 14000 }, cpu: { name: 'AMD Ryzen 5 7600X 6-Core Processor', cores: 6, threads: 12, mhz: 4701 }, board: { maker: 'MSI', model: 'B650' }, laptop: false,
  ram: [{ gb: 16, speed: 4800, now: 4800, type: 34, part: 'KF560C36-16', slot: 'DIMM 1' }, { gb: 16, speed: 4800, now: 4800, type: 34, part: 'KF560C36-16', slot: 'DIMM 2' }],
  gpus: [{ name: 'NVIDIA GeForce RTX 4060 Ti', driver: '32.0.15.6636', date: '2026-02-11', vramMb: 8188, pnp: 'PCI' }, { name: 'AMD Radeon(TM) Graphics', driver: '1', date: '2026-10-01', vramMb: 512, pnp: 'PCI' }],
  disks: [{ letter: 'C', gb: 930, freeGb: 212, media: 'SSD', bus: 'NVMe' }], nic: { guid: '{12345678-1234-1234-1234-123456789012}', index: 7, card: 'Realtek Gaming 2.5GbE', kind: 'cable', mbps: 1000, gateway: '192.168.1.1', dns: ['192.168.1.1'], dnsFixed: false },
  autotuning: 'Normal', vbs: { running: true, hvci: true }, secureBoot: true, pagefile: true,
  screens: [{ id: '\\\\.\\DISPLAY1', card: 'NVIDIA GeForce RTX 4060 Ti', monitor: 'Monitor', w: 2560, h: 1440, hz: 60, maxHz: 165, main: true, all: [60, 120, 144, 165] }],
};
/** Everything the made-up computer knows. change(d) may bend it for one picture. */
function made(change = () => {}) {
  const catalog = clean(require('../src/catalog/catalog.json'));
  const has = ['fortnite', 'cs2', 'valorant', 'minecraft', 'rocketleague', 'gta5', 'apex'];
  const from = { fortnite: 'epic', cs2: 'steam', valorant: 'riot', minecraft: 'hammer', rocketleague: 'epic', gta5: 'steam', apex: 'steam' };
  const games = has.map((id) => catalog.games.find((g) => g.id === id)).map((g) => ({ id: g.id, name: g.name, from: from[g.id], exe: `C:\\Gry\\${g.exe[0]}`, exes: g.exe.map((e) => e.toLowerCase()), dir: 'C:\\Gry', art: null, hammer: g.id === 'minecraft', canStart: true, color: g.color, tips: g.tips, net: g.net, launch: g.launch ?? null, config: GAMES.some((x) => x.game === g.id), servers: g.servers }));
  const facts = factsOf(PROBE, { gameExes: games.map((g) => g.exe), games, nicList: [{ key: '*EEE', value: '1' }] });
  const on = ['gamemode', 'ads', 'sticky'];
  const tweaks = TWEAKS.map((t) => {
    const fit = fits(t, facts);
    const { ops, fits: _, advised: __, ...words } = t;
    return { ...words, gain: typeof t.gain === 'function' ? t.gain(facts) : t.gain, fit: fit === true ? null : fit, advised: advised(t, facts), on: on.includes(t.id), unknown: false, ours: null, changes: fit === true ? describe(ops(facts)) : [] };
  });
  const app = (name, exe, isOn, all = false) => ({ id: `me:run:${name}`, where: 'run', all, name, exe, on: isOn, ...adviceFor(`${name} ${exe}`) });
  const d = {
    facts, findings: judge(facts, { now: Date.parse('2026-12-31') }), games, tweaks,
    catalog: { myths: catalog.myths, hidden: [], games: catalog.games.map((g) => ({ id: g.id, name: g.name, color: g.color, servers: g.servers })), dns: RESOLVERS },
    settings: { session: true, power: true, priority: true, calm: true, wifi: true, closeApps: ['onedrive.exe'], tray: true, login: false, sounds: false, motion: true, own: [], hidden: [], servers: {}, last: 'fortnite' },
    played: { fortnite: { seconds: 48_000, last: 1, times: 20 }, cs2: { seconds: 9400, last: 1, times: 5 } }, graphics: Object.fromEntries(GAMES.filter((g) => has.includes(g.game)).map((g) => [g.game, { game: g.game, there: true, copy: false, active: null, presets: Object.entries(g.presets).map(([id, p]) => ({ id, name: p.name, what: p.what })), scale: g.scale ? { now: 100, set: null, name: g.scale.name ?? 'Rozdzielczość 3D', list: [100, 90, 80, 70, 60, 50] } : null, note: g.note ?? null, gives: g.gives ?? null }])), pingNow: true,
    places: places({ LOCALAPPDATA: '/x/Local' }).map((p, i) => ({ id: p.id, name: p.name, what: p.what, base: p.base, bytes: [3_420_000_000, 512_000_000, 88_000_000, 640_000_000, 5_100_000_000][i], count: [4210, 6, 48, 902, 3100][i] })),
    startup: [app('Discord', 'C:\\Users\\Gracz\\AppData\\Local\\Discord\\Update.exe', true), app('EpicGamesLauncher', 'C:\\Epic\\EpicGamesLauncher.exe', true), app('OneDrive', 'C:\\OneDrive.exe', true), app('RiotClient', 'C:\\Riot Games\\RiotClientServices.exe', true), app('SecurityHealth', 'C:\\Windows\\SecurityHealthSystray.exe', true, true), app('Steam', 'C:\\Steam\\steam.exe', false), app('Spotify', 'C:\\Spotify.exe', true)],
    programs: [['chrome.exe', 'Google Chrome', 'Każda karta to osobny kawałek pamięci.', 2140, 3.4], ['discord.exe', 'Discord', 'Zostaw, jeśli gadasz z ekipą. Nakładkę w grze możesz wyłączyć w ustawieniach Discorda.', 612, 0.8], ['wallpaper64.exe', 'Wallpaper Engine', 'Ruchoma tapeta korzysta z karty graficznej.', 388, 2.1], ['epicgameslauncher.exe', 'Epic Games Launcher', 'Po uruchomieniu gry nie jest już potrzebny.', 341, 0.2], ['onedrive.exe', 'OneDrive', 'Wysyła pliki do chmury, także w środku meczu.', 126, 0]].map(([id, name, note, mb, cpu]) => ({ id, name, note, path: 'C:\\x', mb, cpu, count: 1, advice: true })),
    fps: [], speed: 1, proofs: require('../src/catalog/proof'),
    access: { state: 'active', until: Date.now() + 200 * DAY, kind: 'year', code: 'HB-7K2M-9QXR-4TWZ', devices: 1, maxDevices: 2, trial: { days: 3, used: true }, sub: null, plans: PLANS, ready: true, there: true, waiting: null },
  };
  change(d);
  return d;
}

/** Opens the window with it; errors → everything the page complained about. before: a script that runs in the page ahead of everything else. */
async function open(browser, url, data, { width = 1320, height = 840, scale = 1, before = null } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'pl-PL' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|WebGL.*performance|GL Driver/i.test(m.text()) && errors.push(m.text()));
  page.on('requestfailed', (r) => errors.push(`${r.url()} ${r.failure()?.errorText}`));
  await page.addInitScript(fake, data);
  if (before) await page.addInitScript(before);
  await page.goto(url);
  return { page, errors };
}
module.exports = { serve, made, open, fake };

if (require.main === module) {
  (async () => {
    const [dir = 'preview', dims = '1320x840'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
    const [width, height] = dims.split('x').map(Number);
    fs.mkdirSync(dir, { recursive: true });
    const server = await serve();
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    let bad = 0;
    const shot = async (name, data, steps, wait = 1500) => {
      if (only && !only.includes(name)) return;
      const { page, errors } = await open(browser, server.url, data, { width, height });
      await page.waitForTimeout(700);
      await steps?.(page);
      await page.waitForTimeout(wait);
      await page.screenshot({ path: path.join(dir, `${name}.png`) });
      const wide = await page.evaluate(() => {
        const v = document.getElementById('view');
        return v.scrollWidth > v.clientWidth + 1 ? v.scrollWidth - v.clientWidth : 0;
      });
      if (wide) errors.push(`strona szersza od okna o ${wide} px`);
      if (errors.length) bad += 1;
      console.log(errors.length ? `✗ ${name}\n   ${errors.join('\n   ')}` : `✓ ${name}`);
      await page.close();
    };
    const go = (id, input) => (page) => page.evaluate(([a, b]) => window.HB.go(a, b), [id, input]);
    const ready = (d) => d.tweaks.forEach((t) => t.advised && (t.on = true));
    const door = (o) => made((d) => Object.assign(d.access, { until: null, kind: null, code: null, devices: null, trial: { days: 3, used: o.state !== 'new' } }, o));
    const pick = async (p) => {
      await p.click('.plan.best .btn');
      await p.waitForTimeout(250);
    };
    const agree = async (p) => {
      await pick(p);
      await p.click('.agree .tick');
      await p.click('.sheet .foot .hot');
    };
    await shot('wejscie', door({ state: 'new' }), null, 1200);
    await shot('wejscie-koniec', door({ state: 'over', kind: 'trial', until: Date.now() - 1000 }), null, 1200);
    await shot('wejscie-zakup', door({ state: 'new' }), pick, 300);
    await shot('wejscie-czekam', door({ state: 'new' }), agree, 500);
    await shot('wejscie-zaplacone', { ...door({ state: 'new' }), pays: 200 }, agree, 900);
    await shot('start-proba', door({ state: 'trial', kind: 'trial', until: Date.now() + 2.4 * DAY }), null, 2000);
    await shot('start-sprawdzam', made((d) => Object.assign(d, { fresh: true })), (p) => p.evaluate((g) => window.fakeSay('games', g), made().games), 900);
    await shot('start', made(), null, 2500);
    await shot('start-gotowe', made((d) => (ready(d), (d.findings = d.findings.filter((f) => f.id === 'xmp')))), null, 2600);
    await shot('start-gra', made((d) => (ready(d), (d.session = { id: 'fortnite', name: 'Fortnite', at: Date.now() - 2_460_000, done: [{ ok: true, text: 'Pełna moc procesora' }, { ok: false, text: 'Anti-cheat pilnuje tej gry i nie pozwala zmienić jej priorytetu. To normalne.' }, { ok: true, text: 'Zamknięto: onedrive' }] }))), null, 2600);
    await shot('boost', made(), async (p) => { await p.click('.dock .go'); });
    await shot('boost-gotowe', made(), async (p) => {
      await p.click('.dock .go');
      await p.click('.sheet .foot .hot');
      await p.waitForSelector('.doneList', { timeout: 20_000 });
    });
    await shot('start-grafika', made((d) => ready(d)));
    await shot('gry', made(), go('games'));
    await shot('gra', made(), go('games', { id: 'fortnite' }), 2200);
    await shot('tweaki', made(), go('tweaks'));
    await shot('tweaki-net', made(), go('tweaks', { cat: 'net' }));
    await shot('mity', made(), go('tweaks', { cat: 'myths' }));
    await shot('ping', made(), async (p) => {
      await go('ping')(p);
      for (const b of await p.$$('.tools .right .btn')) await b.click();
    }, 2600);
    for (const [name, mend] of [['ping-lacze', false], ['ping-naprawione', true]]) await shot(name, made(), async (p) => {
      await go('ping')(p);
      await p.click('.line .right .btn');
      await p.waitForSelector('.grades');
      if (mend) {
        await p.click('.line .verdict .hot');
        await p.waitForSelector('.vs.small', { timeout: 15_000 });
      }
      await p.evaluate(() => document.querySelector('.line').scrollIntoView({ block: 'center' }));
    });
    await shot('porzadki', made(), go('clean'));
    await shot('porzadki-teraz', made(), go('clean', { tab: 'programs' }));
    await shot('porzadki-pliki', made(), go('clean', { tab: 'files' }));
    const test = (id, label, avg, at) => ({ id, game: 'fortnite', name: 'Fortnite', at: Date.now() - at, label, avg, low1: Math.round(avg * 0.66), low01: 50, frames: 1, seconds: 30, stutters: label === 'before' ? 11 : 2, limit: 'cpu', graph: Array.from({ length: 120 }, (_, i) => Math.round(avg + Math.sin(i / 7) * 9 - (i % 31 === 9 ? avg / 3 : 0))) });
    const { brakes } = require('../src/main/brakes');
    const look = brakes(Array.from({ length: 5 }, () => ({ nv: '86, 74, 1650, 2100, 150, 170, 0x0000000000000020, 4, 4, 16, 16, 8192, 6100, 1800', cpu: { busy: 81, speed: 118, cap: 100 }, freeMb: 5200, others: [{ name: 'chrome', cpu: 9 }, { name: 'Discord', cpu: 5 }], othersAll: 17 })), { limit: 'cpu' });
    await shot('fps', made((d) => (d.fps = [{ ...test('b', 'after', 184, 1e6), ...look }, test('a', 'before', 151, 4e6)])), go('fps'));
    await shot('cofnij', made(), async (p) => {
      await p.evaluate(() => window.boost.call('apply', { ids: ['gamedvr', 'mouse', 'p2p', 'nicpower'] }));
      await go('history')(p);
    });
    await shot('ustawienia', made(), go('settings'));
    await browser.close();
    server.close();
    process.exit(bad ? 1 : 0);
  })();
}
