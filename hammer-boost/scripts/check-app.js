'use strict';

/**
 * The finished installer on a real Windows: installs it quietly, opens the installed app, presses BOOST like a player, looks into the registry,
 * takes everything back, asks the elevated copy for a job, and takes pictures on the way (okno/*.png).
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const sys = require('../src/main/sys');
const { createRegistry } = require('../src/main/registry');
const { createElevate } = require('../src/main/elevated');

const DIST = path.join(__dirname, '..', 'dist');
const OUT = path.join(__dirname, '..', 'okno');
const EXE = path.join(process.env.LOCALAPPDATA, 'Programs', 'hammer-boost', 'Hammer Boost.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const ok = (name, cond, more = '') => {
  console.log(`${cond ? '✓' : '✗'} ${name}${more ? `  ${more}` : ''}`);
  if (!cond) bad.push(name);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const setup = fs.readdirSync(DIST).find((f) => /^Hammer-Boost-Setup-.*\.exe$/.test(f));
  const inst = await sys.run(path.join(DIST, setup), ['/S'], { full: true, timeout: 180_000 });
  const root = path.join(process.env.LOCALAPPDATA, 'Programs');
  const exe = fs.existsSync(EXE) ? EXE : fs.readdirSync(root).map((d) => path.join(root, d, 'Hammer Boost.exe')).find((f) => fs.existsSync(f));
  ok('instalator', inst.code === 0 && Boolean(exe), `${setup} ${Math.round(fs.statSync(path.join(DIST, setup)).size / 1048576)} MB → ${exe}`);

  const t0 = Date.now();
  const child = spawn(exe, ['--remote-debugging-port=9333'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (said += d));
  let browser = null;
  for (let i = 0; i < 60 && !browser; i += 1) {
    await sleep(500);
    browser = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null);
  }
  if (!browser) throw new Error(`Okno się nie otworzyło.\n${said.slice(0, 2000)}`);
  const page = browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].waitForEvent('page'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.waitForSelector('.enter h1', { timeout: 20_000 });
  ok('okno', true, `${Date.now() - t0} ms od kliknięcia`);
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '0-wejscie.png') });
  ok('bez dostępu nic się nie włączy', await page.evaluate(() => window.boost.call('apply', { ids: ['gamedvr'] }).then(() => false, (e) => /dostęp/.test(e.message))));
  console.log(`OBRAZ wejscie ${(await page.screenshot({ type: 'jpeg', quality: 45, scale: 'css' })).toString('base64')}`);
  await page.click('.start .btn');
  await page.waitForSelector('.say h1', { timeout: 30_000 });
  ok('3 dni za darmo otwierają aplikację', await page.evaluate(() => window.HB.state.access.state === 'trial' && !document.getElementById('pass').hidden), await page.evaluate(() => document.getElementById('pass').innerText));
  await page.waitForFunction(() => window.HB.state.known && window.HB.state.tweaks && !window.HB.state.looking, null, { timeout: 60_000 });
  ok('komputer sprawdzony', true, `${Date.now() - t0} ms · ${await page.evaluate(() => JSON.stringify({ todo: window.HB.todo().map((t) => t.id), findings: window.HB.state.findings.map((f) => f.id), gl: Boolean(document.createElement('canvas').getContext('webgl')) }))}`);
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '1-start.png') });

  const reg = createRegistry();
  const dvr = () => reg.get('HKCU\\System\\GameConfigStore', 'GameDVR_Enabled');
  const before = await dvr();
  await page.click('.dock .go');
  await page.waitForSelector('.sheet .foot .btn.hot');
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, '2-lista.png') });
  await page.click('.sheet .foot .btn.hot');
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT, '3-boost.png') });
  await page.waitForFunction(() => window.HB.todo().length === 0, null, { timeout: 90_000 }).catch(() => null);
  ok('BOOST włączył wszystko', await page.evaluate(() => window.HB.todo().length === 0), await page.evaluate(() => JSON.stringify(window.HB.todo().map((t) => t.id)) + [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ')));
  ok('widać to w rejestrze', (await dvr())?.data === '0');
  await sleep(2000);
  await page.screenshot({ path: path.join(OUT, '4-gotowe.png') });
  const look = async (name) => console.log(`OBRAZ ${name} ${(await page.screenshot({ type: 'jpeg', quality: 45, scale: 'css' })).toString('base64')}`); // (to be seen from the log too)
  await look('gotowe');
  for (const [i, id] of ['games', 'tweaks', 'ping', 'clean', 'fps', 'history', 'settings'].entries()) {
    await page.evaluate((p) => window.HB.go(p), id);
    await sleep(id === 'ping' ? 5000 : 2500);
    await page.screenshot({ path: path.join(OUT, `${5 + i}-${id}.png`) });
    if (id === 'tweaks' || id === 'clean') await look(id);
  }
  const back = await page.evaluate(() => window.boost.call('revert', { ids: null }));
  ok('„Cofnij wszystko”', back.failed.length === 0 && back.history.ours.length === 0, JSON.stringify(back.failed));
  ok('rejestr jak przedtem', JSON.stringify(await dvr()) === JSON.stringify(before));
  ok('okno bez błędów', errors.length === 0, errors.join(' | ').slice(0, 800));
  const mem = await sys.run(sys.POWERSHELL, ['-NoProfile', '-Command', "(Get-Process 'Hammer Boost' | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB"], { full: true });
  console.log('  pamięć całej aplikacji:', mem.out.trim(), 'MB');

  // the second copy with administrator rights, the way it goes on a player's computer (here Windows does not ask)
  const elevate = createElevate({ dir: path.join(OUT, 'admin'), exe, ps: sys.ps, admin: async () => false });
  const t1 = Date.now();
  const r = await elevate([{ do: 'on', id: 'throttle', ctx: {} }, { do: 'on', id: 'mouse' }], { timeout: 60_000 });
  const v = await reg.get('HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile', 'NetworkThrottlingIndex');
  ok('pomocnik z prawami administratora', r[0]?.plan?.length === 1 && v?.data === '4294967295' && Boolean(r[1]?.error), `${Date.now() - t1} ms ${JSON.stringify(r).slice(0, 300)}`);
  const off = await elevate([{ do: 'off', id: 'throttle', ctx: {}, ops: r[0]?.plan ?? [] }], { timeout: 60_000 });
  ok('i cofnięcie przez niego', off[0]?.theirs === 0, JSON.stringify(off));
  fs.rmSync(path.join(OUT, 'admin'), { recursive: true, force: true });

  // real frames of a real window
  await page.evaluate(() => window.HB.go('start'));
  const { doJobs } = require('../src/main/elevated');
  const { helperTools } = require('../src/main/app');
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100, clientY: 100 })));
  const [fps] = await doJobs([{ do: 'measure', exe: process.env.FPS_EXE || 'Hammer Boost.exe', delay: 0, seconds: 8 }], helperTools({ tool: path.join(path.dirname(exe), 'resources', 'tools', 'PresentMon.exe') }));
  console.log('  klatki tego okna:', JSON.stringify(fps).slice(0, 500));

  await page.evaluate(() => window.boost.call('set', { key: 'tray', value: false }));
  await page.evaluate(() => window.boost.call('window', 'close')).catch(() => null);
  await browser.close().catch(() => null);
  const gone = await Promise.race([new Promise((r) => child.once('exit', () => r(true))), sleep(12_000).then(() => child.exitCode !== null)]);
  ok('zamyka się do końca', gone);
  if (!gone) child.kill();
  // what the access part wrote down is sealed (Windows' own encryption for this user), and it is there after a start
  const sealed = path.join(process.env.APPDATA, 'Hammer Boost', 'boost', 'access.bin');
  ok('dostęp zapisany i zaszyfrowany', fs.existsSync(sealed) && !/trial|device/.test(fs.readFileSync(sealed, 'latin1')));

  // gone as quietly as it came
  const un = fs.readdirSync(path.dirname(exe)).find((f) => /^Uninstall .*\.exe$/.test(f));
  await sys.run(path.join(path.dirname(exe), un), ['/S'], { full: true, timeout: 60_000 });
  let left = true;
  for (let i = 0; i < 60 && left; i += 1) {
    await sleep(500);
    left = fs.existsSync(exe);
  }
  ok('odinstalowanie', !left);
  console.log(bad.length ? `\nNIE DZIAŁA: ${bad.join(', ')}` : '\nZAINSTALOWANA APLIKACJA DZIAŁA');
  process.exit(bad.length ? 1 : 0);
})().catch((err) => {
  console.error(err.stack);
  process.exit(1);
});
