'use strict';

/** Games, internet, tidying, the session, the power plan, Fortnite's file, frames, the catalogue. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { fakeRegistry } = require('./helpers');
const { createGames, vdf, publisherId, appOf, NOT_A_GAME } = require('../src/main/games');
const catalogs = require('../src/main/catalog');
const raw = require('../src/catalog/catalog.json');
const { createNet, pingTimes, blame, sum, sick, gradeOf } = require('../src/main/net');
const { createClean, programs } = require('../src/main/clean');
const { createStartup, isOn, mark, exeOf, APPROVED_HKCU } = require('../src/main/startup');
const { createPowerPlan, HIGH, BALANCED, BEST, ONCE } = require('../src/main/powerplan');
const { createSession, tasks } = require('../src/main/session');
const { createCalm, LEAVE, SOFT } = require('../src/main/calm');
const { createGameConfig, find } = require('../src/main/gameconfig');
const gamefile = require('../src/main/gamefile');
const fps = require('../src/main/fpstest');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hb-'));
const put = (f, text = '') => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.writeFileSync(f, text), f);
const SZ = (data) => ({ type: 'REG_SZ', data });

test('katalog gier jest poprawny i nic z niego nie ginie przy sprawdzaniu', () => {
  const c = catalogs.clean(raw);
  assert.equal(c.games.length, raw.games.length);
  for (const g of raw.games) {
    const k = c.games.find((x) => x.id === g.id);
    for (const f of ['exe', 'rel', 'servers', 'tips', 'also']) assert.equal(k[f].length, (g[f] ?? []).length, `${g.id}.${f}`);
    for (const f of ['steam', 'epic', 'launch', 'uninstall', 'shop']) assert.equal(k[f], g[f], `${g.id}.${f}`);
  }
  assert.equal(c.myths.length, raw.myths.length);
});
test('katalog ze strony nie przemyci niczego groźnego', () => {
  const evil = { version: 9, games: [{ id: 'x', name: 'X' }, { id: 'gra', name: 'Gra', exe: ['..\\cmd.exe', 'a&b.exe', 'ok.exe'], rel: ['../../cmd.exe'], start: { url: 'file:///C:/zly.exe' }, launch: '"; calc', servers: [{ id: 'a', name: 'A', how: 'icmp', host: '-t 1.1.1.1' }, { id: 'b', name: 'B', how: 'icmp', host: 'dobry.pl' }] }], myths: [{ id: 'm' }] };
  const c = catalogs.merge(raw, evil);
  assert.deepEqual(c.games.map((g) => g.id), ['gra']);
  assert.deepEqual([c.games[0].exe, c.games[0].rel, c.games[0].start, c.games[0].launch, c.games[0].servers.length], [['ok.exe'], [], undefined, undefined, 1]);
  assert.equal(catalogs.merge(raw, { version: 0, games: evil.games }).games.length, raw.games.length, 'starszy nie zastąpi naszego');
});

test('Steam, Epic i dodane ręcznie: gry znalezione, śmieci pominięte', async () => {
  const d = tmp();
  const steam = path.join(d, 'Steam');
  const lib = path.join(d, 'Biblioteka Żółta');
  put(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0" { "path" "${steam.replace(/\\/g, '\\\\')}" }\n "1" { "path" "${lib.replace(/\\/g, '\\\\')}" }\n}`);
  const app = (l, id, name, dir) => put(path.join(l, 'steamapps', `appmanifest_${id}.acf`), `"AppState"\n{\n "appid" "${id}"\n "name" "${name}"\n "installdir" "${dir}"\n}`);
  app(steam, 730, 'Counter-Strike 2', 'CS');
  put(path.join(steam, 'steamapps', 'common', 'CS', 'game', 'bin', 'win64', 'cs2.exe'), 'x');
  app(lib, 999, 'Mało Znana Gra', 'Gra');
  put(path.join(lib, 'steamapps', 'common', 'Gra', 'Gra.exe'), 'x'.repeat(500));
  put(path.join(lib, 'steamapps', 'common', 'Gra', 'UnityCrashHandler64.exe'), 'x'.repeat(5000));
  put(path.join(lib, 'steamapps', 'common', 'Gra', '_CommonRedist', 'vcredist_x64.exe'), 'x'.repeat(9000));
  app(steam, 228980, 'Steamworks Common Redistributables', 'Steamworks Shared');
  app(steam, 5, 'Usunięta', 'nie ma');
  put(path.join(steam, 'appcache', 'librarycache', '730', 'library_600x900.jpg'), 'x');
  const fn = path.join(d, 'Epic', 'Fortnite');
  put(path.join(fn, 'FortniteGame', 'Binaries', 'Win64', 'FortniteClient-Win64-Shipping.exe'), 'x');
  put(path.join(d, 'PD', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', 'A.item'), JSON.stringify({ DisplayName: 'Fortnite', AppName: 'Fortnite', InstallLocation: fn, LaunchExecutable: 'FortniteGame/Binaries/Win64/FortniteLauncher.exe', AppCategories: ['public', 'games'] }));
  put(path.join(d, 'PD', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', 'B.item'), '{zepsute');
  const { reg } = fakeRegistry({ 'HKCU\\Software\\Valve\\Steam': { SteamPath: SZ(steam.replace(/\\/g, '/')) } });
  // (on Linux the launcher's „/” → „\” must not break the test's own paths)
  const games = createGames({ reg: { ...reg, get: async (k, n) => { const v = await reg.get(k, n); return v && os.platform() !== 'win32' ? { ...v, data: { replace: () => steam } } : v; } }, catalog: () => catalogs.clean(raw).games, env: { ProgramData: path.join(d, 'PD'), LOCALAPPDATA: path.join(d, 'L'), APPDATA: path.join(d, 'R') }, own: () => [{ id: 'own-1', name: 'Moja', exe: 'C:\\Moja\\gra.exe' }] });
  const l = await games.find();
  assert.deepEqual(l.map((g) => g.id).sort(), ['cs2', 'fortnite', 'own-1', 'steam-mało-znana-gra']);
  const by = Object.fromEntries(l.map((g) => [g.id, g]));
  assert.equal(path.basename(by.cs2.exe), 'cs2.exe');
  assert.equal(by.cs2.start.url, 'steam://rungameid/730');
  assert.ok(by.cs2.art.endsWith('library_600x900.jpg'));
  assert.equal(path.basename(by.fortnite.exe), 'FortniteClient-Win64-Shipping.exe');
  assert.equal(path.basename(by['steam-mało-znana-gra'].exe), 'Gra.exe');
  for (const n of ['CrashBandicootNSaneTrilogy.exe', 'Peace.exe', 'cs2.exe', 'icefield.exe']) assert.equal(NOT_A_GAME.test(n), false, n);
  for (const n of ['UnityCrashHandler64.exe', 'EasyAntiCheat_EOS_Setup.exe', 'unins000.exe', 'CefSharp.exe']) assert.equal(NOT_A_GAME.test(n), true, n);
  assert.deepEqual(vdf('"a" { "b" "c\\\\d" "e" { "f" "1" } }'), { a: { b: 'c\\d', e: { f: '1' } } });
});

test('EA, Ubisoft, Battle.net i GOG z listy programów Windowsa; Game Pass i Roblox', async () => {
  const d = tmp();
  const U = 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
  const entry = (name, publisher, dir, exe) => (exe && put(path.join(dir, exe), 'x'.repeat(400)), { DisplayName: SZ(name), Publisher: SZ(publisher), InstallLocation: SZ(`${dir}${path.sep}`) });
  const at = (n) => path.join(d, n);
  fs.mkdirSync(at('EA app'), { recursive: true });
  const { reg } = fakeRegistry({
    [`${U}\\{fc26}`]: entry('EA SPORTS FC™ 26', 'Electronic Arts', at('FC 26'), 'FC26.exe'),
    [`${U}\\{ea}`]: entry('EA app', 'Electronic Arts', at('EA app'), 'EADesktop.exe'),
    [`${U}\\Uplay Install 13504`]: entry('Anno 1800', 'Ubisoft', at('Anno 1800'), 'Bin/Win64/Anno1800.exe'),
    [`${U}\\Battle.net`]: entry('Battle.net', 'Blizzard Entertainment', at('Battle.net'), 'Battle.net.exe'),
    [`${U}\\Overwatch`]: entry('Overwatch', 'Blizzard Entertainment', at('Overwatch'), '_retail_/Overwatch.exe'),
    [`${U}\\1207658924_is1`]: entry('Wiedźmin 3', 'GOG.com', at('W3'), 'bin/x64/witcher3.exe'),
    [`${U}\\7-Zip`]: entry('7-Zip', 'Igor Pavlov', at('7-Zip'), '7zFM.exe'),
    [`${U}\\pusty`]: { DisplayName: SZ('Bez folderu'), Publisher: SZ('Electronic Arts') },
  });
  const rb = (folder, age) => {
    const f = put(path.join(d, 'L', folder, 'RobloxPlayerBeta.exe'), 'x');
    fs.utimesSync(f, new Date(Date.now() - age), new Date(Date.now() - age));
    return f;
  };
  rb('Roblox/Versions/version-stara', 9e8);
  const newest = rb('Bloxstrap/Versions/version-nowa', 1e3);
  const l = await createGames({ reg, catalog: () => catalogs.clean(raw).games, env: { ProgramData: at('PD'), LOCALAPPDATA: at('L'), APPDATA: at('R') } }).find();
  const by = Object.fromEntries(l.map((g) => [g.name, g]));
  assert.deepEqual(Object.keys(by).sort(), ['Anno 1800', 'EA SPORTS FC', 'Overwatch 2', 'Roblox', 'Wiedźmin 3']);
  assert.deepEqual([by['EA SPORTS FC'].from, by['Anno 1800'].start.url, by['Wiedźmin 3'].from], ['ea', 'uplay://launch/13504/0', 'gog']);
  assert.deepEqual([path.basename(by['Overwatch 2'].start.exe), by['Overwatch 2'].start.args], ['Battle.net.exe', ['--exec=launch Pro']]);
  assert.equal(by.Roblox.exe, newest);
  // how Windows names a Store package: the publisher everybody knows
  assert.equal(publisherId('CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US'), '8wekyb3d8bbwe');
  assert.equal(appOf('<?xml version="1.0"?><Package><!-- <Identity Name="zly"/> --><Identity Name="Microsoft.624F8B84B80" Version="1.0.0.0" Publisher="CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US"/><Applications><Application Id="Game" Executable="x.exe"/></Applications></Package>'), 'Microsoft.624F8B84B80_8wekyb3d8bbwe!Game');
  assert.equal(appOf('<Identity Name="a b&amp;calc" Publisher="CN=x"/><Application Id="Game"/>'), null);
  assert.equal(appOf(''), null);
});

test('ping Windowsa w kilku językach', () => {
  assert.deepEqual(pingTimes('Badanie 1.1.1.1 z 32 bajtami danych:\r\nOdpowiedź z 1.1.1.1: bajtów=32 czas=12ms TTL=57\r\nUpłynął limit czasu żądania.\r\nOdpowiedź z 1.1.1.1: bajtów=32 czas<1 ms TTL=57\r\n\r\nStatystyka', 3), [12, 0.5, null]);
  assert.deepEqual(pingTimes('Reply from 1.1.1.1: bytes=32 time=9ms TTL=57', 1), [9]);
  assert.deepEqual(pingTimes('Antwort von 1.1.1.1: Bytes=32 Zeit=8ms TTL=57', 1), [8]);
  assert.deepEqual(pingTimes('Odpowiedź z 192.168.1.5: Host docelowy jest nieosiągalny.', 2), [null, null]);
  assert.deepEqual(pingTimes('Ответ от 1.1.1.1: число байт=32 время=14мс TTL=57\r\nВідповідь від 1.1.1.1: байтів=32 час<1мс TTL=57', 2), [14, 0.5]);
  assert.deepEqual(pingTimes('1.1.1.1 \u306b\u3088\u308b\u5fdc\u7b54: \u30d0\u30a4\u30c8\u6570 =32 \u6642\u9593 =7ms TTL=57', 1), [7]);
  assert.deepEqual(sum([10, 14, null, 10]), { ms: 10, jitter: 4, worst: 14, best: 10, spikes: 0, loss: 25, sent: 4 });
  // one lost question or one spike in half a minute is nobody's fault; three are
  const even = Array.from({ length: 30 }, (_, i) => 20 + (i % 2));
  assert.equal(sick(sum([...even.slice(1), null])), false);
  assert.equal(sick(sum([...even.slice(1), 70])), false);
  assert.equal(sick(sum([...even.slice(3), 70, 80, 90])), true);
  assert.equal(sick(sum([...even.slice(3), null, null, null])), true);
});
test('kto jest winny laga', () => {
  const good = (ms) => ({ ms, jitter: 1, worst: ms + 4, best: ms, loss: 0 });
  const bad = (ms) => ({ ms, jitter: 19, worst: ms + 120, best: ms, loss: 8 });
  assert.equal(blame({ router: good(1), provider: good(8), internet: good(12), server: good(30) }).level, 'ok');
  assert.equal(blame({ router: bad(3), provider: bad(8), internet: bad(12), server: bad(30) }).who, 'router');
  assert.equal(blame({ router: bad(3), provider: good(8), internet: good(12), server: good(30) }).who, 'router');
  assert.equal(blame({ router: good(1), provider: bad(8), internet: bad(12), server: bad(30) }).who, 'provider');
  assert.equal(blame({ router: good(1), provider: null, internet: bad(12), server: bad(30) }).who, 'provider');
  assert.equal(blame({ router: good(1), provider: good(8), internet: bad(12), server: bad(30) }).who, 'internet');
  assert.equal(blame({ router: good(1), provider: good(8), internet: good(12), server: bad(30) }).who, 'server');
  assert.equal(blame({ router: good(1), provider: good(8), internet: good(12), server: good(130) }).level, 'far');
  assert.equal(blame({ router: null, provider: null, internet: null, server: null }).title, 'Brak internetu');
  assert.deepEqual([0, 12, 30, 70, 150, 900].map(gradeOf), ['A+', 'A', 'B', 'C', 'D', 'F']);
});
test('serwery: prawdziwe połączenie, Valve z listy, zły adres nic nie uruchamia', async () => {
  const srv = net.createServer((s) => s.end()).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const ran = [];
  const n = createNet({ exec: async (...a) => (ran.push(a), { out: 'Reply from x: bytes=32 time=21ms TTL=50\n'.repeat(4), code: 0 }), fetchFn: async () => ({ json: async () => ({ pops: { waw: { relays: [{ ipv4: '155.133.230.98' }] }, fra2: { relays: [{ ipv4: '10.1.1.1' }] } } }) }), platform: 'win32' });
  const r = await n.servers([{ id: 'a', how: 'tcp', host: `127.0.0.1:${srv.address().port}` }, { id: 'b', how: 'sdr', pop: 'waw' }, { id: 'c', how: 'sdr', pop: 'fra' }, { id: 'd', how: 'icmp', host: '-t zly' }, { id: 'e', how: 'sdr', pop: 'nie' }]);
  srv.close();
  assert.ok(r[0].ms < 50 && r[0].loss === 0);
  assert.deepEqual(r.slice(1).map((x) => x.ms), [21, 21, null, null]);
  assert.deepEqual(ran.map((x) => x[1].at(-1)), ['155.133.230.98', '10.1.1.1']);
});

test('ping przy zajętym łączu: osobno pobieranie i wysyłanie; limit zostawia miejsce grze', async () => {
  const http = require('node:http');
  let got = 0;
  const srv = http.createServer((q, a) => {
    q.on('data', (d) => (got += d.length));
    q.on('end', () => a.end('ok'));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  let phase = 'calm';
  const seen = [];
  const n = createNet({
    connect: async () => ({ calm: 10, full: 45, up: 170 })[phase],
    fetchFn: async (_u, { signal }) => ((phase = 'full'), { ok: true, body: (async function* () {
      while (!signal.aborted) {
        await new Promise((r) => setTimeout(r, 5));
        yield Buffer.alloc(50_000);
      }
    })() }),
    upFn: (_u, o) => ((phase = 'up'), http.request({ host: '127.0.0.1', port: srv.address().port, ...o })), loadMs: 400,
  });
  const r = await n.load((s) => seen.push(s.phase));
  assert.deepEqual([r.calm.ms, r.full.ms, r.more, r.grade, r.up.full.ms, r.up.more, r.up.grade], [10, 45, 35, 'B', 170, 160, 'D']);
  assert.ok(r.mbps > 1 && r.up.mbps > 1 && got > 1e5 && ['calm', 'full', 'up'].every((p) => seen.includes(p)));
  phase = 'calm';
  const again = n.load(() => {}, { only: 'up' });
  const only = await again;
  assert.equal(only.full, undefined);
  assert.equal(only.up.grade, 'D');
  srv.close();
  srv.closeAllConnections();
  // the limit itself: numbers from outside are checked before anybody with administrator rights sees them
  const { cleanCtx } = require('../src/main/elevated');
  assert.deepEqual([cleanCtx({ cap: 33_000_000 }).cap, cleanCtx({ cap: '33; calc' }).cap, cleanCtx({ cap: 5 }).cap], [33_000_000, undefined, undefined]);
});

test('sprzątanie: tylko swoje foldery, stare pliki, nigdy przez skrót', async () => {
  const d = tmp();
  const L = path.join(d, 'Local');
  const old = new Date(Date.now() - 9 * 86_400_000);
  const aged = (f, n) => (put(f, 'x'.repeat(n)), fs.utimesSync(f, old, old), f);
  const a = aged(path.join(L, 'Temp', 'stary.tmp'), 100);
  const b = put(path.join(L, 'Temp', 'nowy.tmp'), 'x'.repeat(100));
  const mine = aged(path.join(d, 'Dokumenty', 'praca.docx'), 50);
  fs.symlinkSync(path.join(d, 'Dokumenty'), path.join(L, 'Temp', 'link'), 'junction');
  const dump = put(path.join(L, 'CrashDumps', 'x.dmp'), 'x'.repeat(30));
  const shader = put(path.join(L, 'NVIDIA', 'DXCache', 'a.bin'), 'x'.repeat(10));
  const portable = aged(path.join(L, 'Temp', 'nsk3', 'PresentMon.exe'), 70); // a program that unpacked itself there and still runs
  const running = async () => [path.join(L, 'Temp', 'nsk3', 'app', 'Gra.exe')];
  const c = createClean({ env: { LOCALAPPDATA: L, TEMP: path.join(L, 'Temp') }, running, now: () => Date.now() });
  // (a file made just now is „born” now whatever its date says – so the clock is moved instead)
  const later = createClean({ env: { LOCALAPPDATA: L, TEMP: path.join(L, 'Temp') }, running, now: () => Date.now() + 8 * 86_400_000 });
  fs.utimesSync(b, new Date(Date.now() + 7.9 * 86_400_000), new Date(Date.now() + 7.9 * 86_400_000));
  assert.equal((await c.scan()).find((x) => x.id === 'dumps').bytes, 30);
  const s = Object.fromEntries((await later.scan()).map((x) => [x.id, x]));
  assert.deepEqual([s.temp.bytes, s.temp.count, s.shaders.base], [100, 1, false]);
  const r = await later.run(['temp', 'dumps', '../../zle']);
  assert.deepEqual([r.bytes, r.count, r.held], [130, 2, 0]);
  assert.deepEqual([a, b, mine, dump, shader, portable].map((f) => fs.existsSync(f)), [false, true, true, false, true, true]);
});
test('programy w tle: razem, bez systemu i bez gier', () => {
  const p = (name, pathName, mb, ms = 0) => ({ name, path: pathName, mb, ms, text: '' });
  const l = programs({ cores: 8, list: [p('chrome.exe', 'C:\\P\\chrome.exe', 300, 400), p('chrome.exe', 'C:\\P\\chrome.exe', 500, 400), p('svchost.exe', 'C:\\Windows\\System32\\svchost.exe', 900), p('explorer.exe', 'C:\\Windows\\explorer.exe', 200), p('cs2.exe', 'D:\\cs2.exe', 4000), p('maly.exe', 'C:\\maly.exe', 5), p('bez.exe', '', 500)] }, ['cs2.exe']);
  assert.deepEqual(l.map((x) => [x.id, x.mb, x.count, x.cpu]), [['chrome.exe', 800, 2, 10]]);
});
test('autostart: czyta i wyłącza tak jak Menedżer zadań', async () => {
  const d = tmp();
  put(path.join(d, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Coś.lnk'));
  const R = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const f = fakeRegistry({ [`HKCU\\${R}`]: { Discord: SZ('"C:\\Discord\\Update.exe" --start'), OneDrive: SZ('C:\\OneDrive.exe /background') }, [`HKLM\\${R}`]: { Dzwiek: SZ('C:\\rtk.exe') }, [APPROVED_HKCU.run]: { OneDrive: { type: 'REG_BINARY', data: '030000001122334455667788' } } });
  const asked = [];
  const s = createStartup({ reg: f.reg, elevate: async (j) => (asked.push(...j), [{ ok: true }]), env: { APPDATA: d } });
  const l = await s.list();
  assert.deepEqual(l.map((x) => [x.name, x.on, x.all]), [['Coś.lnk', true, false], ['Discord', true, false], ['Dzwiek', true, true], ['OneDrive', false, false]]);
  assert.equal(l[1].exe, 'C:\\Discord\\Update.exe');
  assert.equal((await s.set('me:run:Discord', false)).find((x) => x.name === 'Discord').on, false);
  assert.equal((await s.set('me:run:Discord', true)).find((x) => x.name === 'Discord').on, true);
  await s.set('all:run:Dzwiek', false);
  assert.deepEqual([asked[0].do, asked[0].where, asked[0].value.data.slice(0, 8)], ['startup', 'run', '03000000']);
  assert.deepEqual([isOn(null), isOn({ data: '06' }), isOn({ data: '07' }), isOn(mark(false)), exeOf('C:\\A B\\c.exe -x')], [true, true, false, false, 'C:\\A B\\c.exe']);
});

/** A powercfg that remembers. */
function powercfg({ dup = true } = {}) {
  const s = { active: BALANCED, list: [BALANCED, HIGH], names: {}, values: 0 };
  return { s, run: async (_f, a) => {
    if (a[0] === '/getactivescheme') return { code: 0, out: `GUID schematu zasilania: ${s.active}  (x)` };
    if (a[0] === '/list') return { code: 0, out: s.list.join('\n') };
    if (a[0] === '/duplicatescheme') {
      if (!dup) return { code: 1, out: '' };
      const g = '11111111-2222-3333-4444-555555555555';
      s.list.push(g);
      return { code: 0, out: `GUID: ${g}` };
    }
    if (a[0] === '/setactive') s.active = a[1];
    if (a[0] === '/changename') s.names[a[1]] = a[2];
    if (a[0] === '/setacvalueindex') s.values += 1;
    if (a[0] === '/delete') s.list = s.list.filter((g) => g !== a[1]);
    return { code: 0, out: '' };
  } };
}
test('plan zasilania: nasz tylko na czas gry, plan gracza zawsze wraca', async () => {
  const p = powercfg();
  const file = path.join(tmp(), 'p.json');
  let facts = { laptop: false };
  const { reg, dump } = fakeRegistry();
  let battery = false;
  const mode = { now: '00000000-0000-0000-0000-000000000000', asked: 0 };
  const ps = async (name, input) => {
    assert.equal(name, 'powermode');
    const before = mode.now;
    if (input?.to) [mode.now, mode.asked] = [input.to, mode.asked + 1];
    return { ok: true, before, now: mode.now };
  };
  const make = () => createPowerPlan({ file, run: p.run, ps, reg, facts: () => facts, battery: async () => battery, platform: 'win32' });
  assert.equal((await make().raise()).on, true);
  assert.deepEqual([p.s.active.slice(0, 4), p.s.list.length, p.s.values], ['1111', 3, 11]);
  assert.equal(dump()[ONCE].HammerBoostPlan.data, `powercfg.exe /setactive ${BALANCED}`, 'komputer zgaśnie w trakcie: Windows sam odda plan gracza');
  await make().lower(); // (the app was closed and opened again in the middle)
  assert.equal(p.s.active, BALANCED);
  assert.deepEqual(dump(), {});
  await make().raise();
  assert.equal(p.s.list.length, 3, 'drugi raz ten sam plan');
  p.s.active = HIGH; // the player picked another one while playing
  await make().lower();
  assert.equal(p.s.active, HIGH);
  // the plan the player had is gone when the game ends
  await make().raise();
  p.run = ((was) => async (f, a) => (a[0] === '/setactive' && a[1] === HIGH ? { code: 1, out: '' } : was(f, a)))(p.run);
  await make().lower();
  assert.equal(p.s.active, BALANCED);
  // a laptop: Windows' own power mode, on mains only
  facts = { laptop: true };
  battery = true;
  assert.match((await make().raise()).why, /baterii/);
  battery = false;
  assert.equal((await make().raise()).on, true);
  assert.deepEqual([mode.now, p.s.active], [BEST, BALANCED]);
  await make().lower();
  assert.equal(mode.now, '00000000-0000-0000-0000-000000000000');
  mode.now = BEST;
  await make().raise();
  await make().lower();
  assert.equal(mode.now, BEST, 'kto sam ma najlepszą wydajność, ma ją dalej');
  facts = { twoHalves: true };
  assert.match((await make().raise()).why, /Ryzen/);
  await make().remove();
  assert.equal(p.s.list.length, 2);
  const no = createPowerPlan({ file: path.join(tmp(), 'q.json'), run: powercfg({ dup: false }).run, facts: () => ({}), platform: 'win32' });
  assert.equal((await no.raise()).on, false);
});
test('gra: zauważona, z pierwszeństwem, po niej wszystko wraca', async () => {
  let list = '"cs2.exe","77","Console","1","9 K"\r\n';
  const ran = [];
  const power = { ups: 0, downs: 0, raise: async () => ((power.ups += 1), { on: true }), lower: async () => ((power.downs += 1), { on: false }) };
  let live = true;
  const ends = [];
  let clock = 1000;
  const started = [];
  let drive = true;
  const s = createSession({ startExe: (f, a) => started.push([f, a]), settle: 1, games: () => [{ id: 'cs2', name: 'CS2', exes: ['cs2.exe'] }, { id: 'minecraft', name: 'Minecraft', exes: ['javaw.exe'] }], settings: () => ({ session: true, power: true, priority: true, closeApps: ['onedrive.exe', 'cs2.exe', 'x"&calc.exe'] }), run: async (f, a) => {
    ran.push([f, a.join(' ')]);
    if (f === 'taskkill.exe') drive = false;
    return { code: 0, out: `${list}${drive ? '"OneDrive.exe","9","Console","1","9 K"\r\n' : ''}` };
  }, power, whois: async (pid) => (pid === 9 ? { path: 'C:\\OneDrive\\OneDrive.exe', title: '' } : { path: 'C:\\IDE\\javaw.exe', title: 'IntelliJ' }), isAlive: () => live, raisePriority: () => { throw new Error('EACCES'); }, onEnd: (e) => ends.push(e), now: () => (clock += 60_000), every: 1e8, watch: 1e8 });
  s.start();
  await s.tick();
  assert.equal(s.state().id, 'cs2');
  assert.deepEqual(s.state().done.map((d) => [d.what, d.ok]), [['power', true], ['priority', false], ['close', true]]);
  assert.deepEqual(ran.filter((r) => r[0] === 'taskkill.exe').map((r) => r[1]), ['/im onedrive.exe'], 'nigdy na siłę i nigdy gry');
  await s.tick();
  assert.ok(s.state());
  live = false;
  await s.tick();
  assert.equal(s.state(), null);
  assert.ok(ends[0].seconds >= 60 && power.downs >= 1);
  assert.deepEqual(started, [['C:\\OneDrive\\OneDrive.exe', ['/background']]], 'kopia plików wraca po grze');
  list = '"javaw.exe","5","Console","1","9 K"\r\n';
  await s.tick();
  assert.equal(s.state(), null, 'program w Javie to nie Minecraft');
  await s.stop();
  assert.deepEqual(tasks('INFO: brak\r\n"A b.exe","12","x"'), [{ name: 'a b.exe', pid: 12 }]);
});

test('programy w tle ustępują grze i wracają – także po nagłym zamknięciu aplikacji', async () => {
  const file = path.join(tmp(), 'calm.json');
  const asked = [];
  const ps = async (name, i) => {
    assert.equal(name, 'calm');
    asked.push(i);
    return { list: i.do === 'on' ? [{ pid: 100 + asked.length, name: 'chrome.exe', start: '1', control: 0, state: 0, eco: false }, { pid: 200 + asked.length, name: 'updater.exe', start: '2', control: 0, state: 0, eco: true }] : i.list };
  };
  assert.deepEqual(await createCalm({ file, ps }).on({ pid: 7, exes: ['gra.exe'] }), { programs: 2, processes: 2 });
  assert.ok(asked[0].game === 7 && asked[0].leave.includes('gra.exe') && asked[0].leave.includes('discord.exe') && asked[0].soft.includes('chrome.exe'));
  const again = createCalm({ file, ps }); // (the app fell over and was opened again in the middle of the game)
  assert.deepEqual(await again.on({ pid: 7 }), { programs: 2, processes: 4 });
  assert.deepEqual(asked[1].skip, [101, 201]);
  assert.deepEqual([await again.off(), fs.existsSync(file), await again.off()], [{ back: 4 }, false, { back: 0 }]);
  assert.deepEqual(asked[2].list.map((x) => x.pid), [101, 201, 102, 202]);
  assert.equal(LEAVE.some((x) => SOFT.includes(x)), false);
  // in a game: at the start, for what is opened later, and back at the end
  let clock = 0;
  let live = true;
  const log = [];
  const s = createSession({ games: () => [{ id: 'cs2', name: 'CS2', exes: ['cs2.exe'] }], settings: () => ({ session: true, calm: true }), run: async () => ({ code: 0, out: '"cs2.exe","5","c"' }), power: { raise: async () => ({}), lower: async () => ({}) }, calm: { on: async (g) => (log.push(g.pid), { programs: 12, processes: 40 }), off: async () => log.push('off') }, whois: async () => null, isAlive: () => live, now: () => clock, every: 1e8, watch: 1e8, settle: 1 });
  s.start();
  await s.tick();
  assert.deepEqual(s.state().done, [{ what: 'calm', ok: true, text: 'Ustępuje grze: 12 programów w tle' }]);
  clock = 61_000;
  await s.tick();
  clock = 122_000;
  await s.tick();
  live = false;
  await s.tick();
  assert.deepEqual(log, ['off', 5, 5, 'off']);
  await s.stop();
});

test('gra: prawdziwa przed narzędziem ze Steama, serwer w Javie to nie gra, kabel laptopa w trakcie', async () => {
  let list = '"lossless.exe","3","c"\r\n"java.exe","4","c"\r\n';
  const line = (n, pid) => `"${n}","${pid}","c"\r\n`;
  let clock = 0;
  const asked = [];
  const ends = [];
  const titles = { 4: '', 6: 'Minecraft 1.21.4', 8: 'Minecraft server' };
  const power = { log: [], raise: async () => (power.log.push('up'), { on: true }), lower: async () => (power.log.push('down'), { on: false }) };
  const s = createSession({ games: () => [{ id: 'steam-x', name: 'Coś', exes: ['lossless.exe'], known: false }, { id: 'cs2', name: 'CS2', exes: ['cs2.exe'], known: true }, { id: 'minecraft', name: 'Minecraft', exes: ['java.exe', 'javaw.exe'], known: true }], settings: () => ({ session: true, power: true, priority: true, closeApps: ['discord.exe'] }), run: async () => ({ code: 0, out: list }), power, whois: async (pid) => (asked.push(pid), { path: 'C:\\.hammer-launcher\\runtime\\java.exe', title: titles[pid] }), isAlive: (pid) => list.includes(`"${pid}"`), raisePriority: () => {}, onEnd: (e) => ends.push(e.id), now: () => clock, every: 1e8, watch: 1e8, settle: 1 });
  s.start();
  await s.tick();
  assert.equal(s.state().id, 'steam-x');
  list += line('cs2.exe', 5) + line('Discord.exe', 11);
  await s.tick();
  assert.equal(s.state().id, 'steam-x', 'lista jest oglądana co pół minuty, nie co chwilę');
  clock += 31_000;
  await s.tick();
  assert.deepEqual([s.state().id, ends], ['cs2', ['steam-x']]);
  assert.deepEqual(s.state().done.find((d) => d.what === 'close'), { what: 'close', ok: false, text: 'Discord działa dalej w tle' });
  await s.cable(true);
  assert.deepEqual([power.log.at(-1), s.state().done.find((d) => d.what === 'power').ok], ['down', false]);
  await s.cable(false);
  assert.deepEqual([power.log.at(-1), s.state().done.filter((d) => d.what === 'power').map((d) => d.ok)], ['up', [true]]);
  // Windows gave the game's number to another program
  list = line('notepad.exe', 5);
  clock += 31_000;
  await s.tick();
  assert.equal(s.state(), null);
  // servers at home, then the real Minecraft; PowerShell is not asked about the same one every time
  list = line('java.exe', 4) + line('java.exe', 8);
  asked.length = 0;
  await s.tick();
  await s.tick();
  assert.deepEqual([s.state(), asked], [null, [4, 8]]);
  list += line('javaw.exe', 6);
  await s.tick();
  assert.equal(s.state().id, 'minecraft');
  await s.stop();
});

test('Fortnite: zmienia tylko linie, które gra już ma, i oddaje plik co do znaku', async () => {
  const d = tmp();
  const ini = '[ScalabilityGroups]\r\nsg.ResolutionQuality=100.000000\r\nsg.ShadowQuality=3\r\nsg.TextureQuality=3\r\n\r\n[/Script/FortniteGame.FortGameUserSettings]\r\nbMotionBlur=True\r\nbShowGrass=False\r\nFrameRateLimit=240.000000\r\n; sg.EffectsQuality=3\r\n';
  const file = put(path.join(d, 'FortniteGame', 'Saved', 'Config', 'WindowsClient', 'GameUserSettings.ini'), ini);
  let on = false;
  const c = createGameConfig({ dir: path.join(d, 'kopie'), places: async () => ({ local: d }), running: async (exe) => on && exe === 'f.exe', exesOf: () => ['f.exe'] });
  const r = await c.apply({ game: 'fortnite', preset: 'fps' });
  assert.deepEqual([r.changed, r.active, r.scale.now, r.copy], [3, 'fps', 100, true]);
  const fast = ini.replace('sg.ShadowQuality=3', 'sg.ShadowQuality=0').replace('sg.TextureQuality=3', 'sg.TextureQuality=0').replace('bMotionBlur=True', 'bMotionBlur=False');
  assert.equal(fs.readFileSync(file, 'utf8'), fast);
  // another set and a lower 3D resolution: counted from what the player had, not from our first try
  const two = await c.apply({ game: 'fortnite', preset: 'sharp', scale: 80 });
  assert.deepEqual([two.active, two.scale.now, two.scale.set], ['sharp', 80, 80]);
  assert.match(fs.readFileSync(file, 'utf8'), /ResolutionQuality=80\.000000\r\n.*ShadowQuality=0\r\nsg\.TextureQuality=2/);
  // the game has written its file anew since, with a key the player changed
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('FrameRateLimit=240.000000', 'FrameRateLimit=120.000000'));
  on = true;
  await assert.rejects(c.restore({ game: 'fortnite' }), /zamknij Fortnite/);
  await assert.rejects(c.apply({ game: 'fortnite', preset: 'fps' }), /zamknij Fortnite/);
  on = false;
  const back = await c.restore({ game: 'fortnite' });
  assert.equal(fs.readFileSync(file, 'utf8'), ini.replace('FrameRateLimit=240.000000', 'FrameRateLimit=120.000000'), 'wraca to, co my zmieniliśmy; nowy limit gracza zostaje');
  assert.deepEqual([back.copy, back.active, fs.readdirSync(path.join(d, 'kopie'))], [false, null, []]);
  await assert.rejects(c.restore({ game: 'fortnite' }), /Nie ma czego/);
  for (const bad of [{ game: 'nie ma', preset: 'fps' }, { game: 'fortnite', preset: 'zly' }, { game: 'fortnite', preset: 'fps', scale: 33 }]) await assert.rejects(c.apply(bad), /Nie ma takiego/);
  // the newest of several accounts, and letters of any kind stay as they are
  put(path.join(d, 'konta', '111', 'x.cfg'), 'a');
  fs.utimesSync(path.join(d, 'konta', '111', 'x.cfg'), new Date(1e12), new Date(1e12));
  put(path.join(d, 'konta', '222', 'x.cfg'), 'b');
  assert.deepEqual(find(`${d}\\konta\\*\\x.cfg`).map((f) => path.basename(path.dirname(f))), ['222', '111']);
  assert.deepEqual(find(`${d}\\nie\\ma\\*.cfg`), []);
});

test('pliki ustawień gier: każdy format, nic poza wskazanymi liniami', () => {
  const go = (format, text, want) => gamefile.change(text, format, want).text;
  assert.equal(go('ini', '[A]\r\nX=1\r\n[B]\r\nX = 2.000000 \r\n;X=3', { 'b/x': 5 }), '[A]\r\nX=1\r\n[B]\r\nX = 5.000000 \r\n;X=3');
  assert.equal(go('kv', '\t"setting.mat_vsync"\t\t"1"\n}', { 'setting.mat_vsync': 0 }), '\t"setting.mat_vsync"\t\t"0"\n}');
  assert.equal(go('colon', 'maxFps:120\ngraphicsMode:"fancy"\n', { maxFps: 260, graphicsMode: 'fast' }), 'maxFps:260\ngraphicsMode:"fast"\n');
  assert.equal(go('space', 'graphics.quality "3"\neffects.ao True', { 'graphics.quality': 0, 'effects.ao': 'False' }), 'graphics.quality "0"\neffects.ao False');
  assert.equal(go('cod', 'VSync@0;1;2 = 1 // 0 to 1\nRes = 100', { VSync: 0 }), 'VSync@0;1;2 = 0 // 0 to 1\nRes = 100');
  assert.equal(go('xmlval', '<ShadowQuality value="3" /><Fov value="1"/>', { shadowquality: 0 }), '<ShadowQuality value="0" /><Fov value="1"/>');
  assert.equal(go('xmlname', '<int name="FramerateCap">60</int>', { FramerateCap: 240 }), '<int name="FramerateCap">240</int>');
  assert.equal(go('xmltag', '<S> 1 </S><T>2</T>', { S: 4 }), '<S> 4 </S><T>2</T>');
  assert.equal(go('json', '{"a":{"Shadow":"high","n":1.5},"v":true}', { shadow: 'low', v: false }), '{"a":{"Shadow":"low","n":1.5},"v":false}');
  assert.deepEqual(gamefile.change('a=1\nb=2', 'ini', { b: 3, c: 4 }), { text: 'a=1\nb=3', changed: [{ section: '', key: 'b', n: 0, from: '2', to: '3' }], seen: 1 });
  assert.equal(gamefile.change('a=True', 'ini', { a: 'true' }).changed.length, 0);
  // bytes that are no text at all come through untouched
  const f = path.join(tmp(), 'x.ini');
  fs.writeFileSync(f, Buffer.from([0x61, 0x3d, 0x31, 0x0a, 0xb9, 0xff, 0x00, 0x0a]));
  const r = gamefile.read(f);
  gamefile.write(f, gamefile.change(r.text, 'ini', { a: 2 }).text, r.enc);
  assert.deepEqual([...fs.readFileSync(f)], [0x61, 0x3d, 0x32, 0x0a, 0xb9, 0xff, 0x00, 0x0a]);
});

test('klatki: PresentMon 1.x i 2.x, średnia, najgorszy 1%, co ogranicza', () => {
  const rows = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('\n');
  const v1 = fps.parse(`Application,ProcessID,SwapChainAddress,Runtime,msBetweenPresents,msGPUActive\n${rows(1000, (i) => `g.exe,1,0xA,DXGI,${i % 100 === 0 ? 40 : 5},4.8`)}\n${rows(20, () => 'g.exe,1,0xB,DXGI,16,1')}`);
  assert.equal(v1.frames.length, 1000);
  const j = fps.judge(v1);
  assert.deepEqual([j.avg, j.low1, j.stutters, j.limit], [187, 25, 10, 'gpu']);
  const v2 = fps.parse(`\uFEFFApplication,SwapChainAddress,FrameTime,GPUBusy\n${rows(200, (i) => `g.exe,0x1,${8 + (i % 5)},3`)}`);
  assert.deepEqual([fps.judge(v2).avg, fps.judge(v2).limit], [100, 'cpu']);
  const with60 = fps.parse(`Application,SwapChainAddress,FrameTime,GPUBusy\n${rows(600, (i) => `g.exe,0x1,${16.67 + (i % 7) / 20},6`)}`);
  assert.equal(fps.judge(with60).limit, 'cap', 'limit FPS to nie wina procesora');
  const free = fps.parse(`Application,SwapChainAddress,FrameTime,GPUBusy\n${rows(600, (i) => `g.exe,0x1,${6 + (i % 13) / 2},4`)}`);
  assert.equal(fps.judge(free).limit, 'cpu');
  assert.equal(fps.judge(fps.parse('')), null);
  assert.equal(fps.judge(fps.parse('a,b\n1,2')), null);
});

test('co hamowało grę: liczy się tylko to, co trwa; każda karta mówi po swojemu', () => {
  const { brakes, card } = require('../src/main/brakes');
  const line = ({ temp = 70, busy = 97, why = '0x0000000000000004', gen = 4, width = 16, free = 2000 } = {}) => `${temp}, ${busy}, 1900, 2100, 160.5, 170.00, ${why}, ${gen}, 4, ${width}, 16, 8192, ${8192 - free}, ${free}`;
  const look = (list, result, facts) => brakes(list, result, facts).brakes.map((b) => b.id);
  const five = (x) => Array.from({ length: 5 }, () => x);
  assert.deepEqual(look(five({ nv: line() })), [], 'limit mocy przy pełnym obciążeniu to nic złego');
  assert.deepEqual(look(five({ nv: line({ temp: 88, why: '0x0000000000000020' }) })), ['gpuheat']);
  assert.deepEqual(look([{ nv: line({ why: '0x0000000000000040' }) }, ...five({ nv: line() })]), [], 'jedna gorąca chwila się nie liczy');
  assert.deepEqual(look(five({ nv: line({ width: 4 }) })), ['slot']);
  assert.deepEqual(look(five({ nv: line({ width: 8 }) })), [], 'osiem linii to zwykła rzecz');
  assert.deepEqual(look(five({ nv: line({ width: 1, gen: 1, busy: 3 }) })), [], 'na pulpicie każda karta zwalnia łącze');
  assert.deepEqual(look(five({ nv: line({ free: 90 }) })), ['vram']);
  assert.deepEqual(look(five({ card: { own: 7900, lent: 2400 } }), null, { gpu: { vramGb: 8 } }), ['vram'], 'AMD i Intel: gra pożycza zwykły RAM');
  assert.deepEqual(look(five({ card: { own: 3000, lent: 200 } }), null, { gpu: { vramGb: 8 } }), []);
  assert.deepEqual(look(five({ heat: { cap: 70, why: 1 }, cpu: { busy: 90, speed: 60, cap: 100 } })), ['cpuheat']);
  assert.deepEqual(look(five({ heat: { cap: 100, why: 0 }, cpu: { busy: 90, speed: 120, cap: 100 }, freeMb: 8000, others: [{ name: 'chrome', cpu: 3 }], othersAll: 5 })), []);
  const b = brakes(five({ others: [{ name: 'chrome', cpu: 11 }, { name: 'updater', cpu: 3 }, { name: 'x', cpu: 1 }], othersAll: 16 }), { limit: 'cpu' });
  assert.deepEqual([b.brakes[0].level, b.brakes[0].text, b.load.others], ['big', 'Najwięcej: Google Chrome 11%, updater 3%.', 16]);
  assert.deepEqual(look(five({ freeMb: 300 })), ['ramfull']);
  assert.deepEqual([card('[N/A], 1'), card('[N/A], 5, [N/A], 1, [N/A], 2, 0x1, 1, 1, 1, 1, 8192, 1, 2').temp], [null, null]);
  for (const nothing of [null, [], [{}], [{ nv: 'No devices were found' }]]) assert.deepEqual(look(nothing), []);
});

test('pomiar: sprawdzona kopia programu, prosty pomiar ratuje pełny, po sobie sprząta', async () => {
  const d = tmp();
  const tool = put(path.join(d, 'PresentMon.exe'), 'program');
  const sha = require('node:crypto').createHash('sha256').update('program').digest('hex');
  const keep = fps.PRESENTMON.sha256;
  const csv = (n) => `Application,SwapChainAddress,MsBetweenPresents,MsGPUBusy\n${Array.from({ length: n }, () => 'g.exe,0x1,8,7.9').join('\n')}`;
  let full = 0;
  const ran = [];
  const run = async (f, a) => {
    ran.push(a);
    const out = a[a.indexOf('--output_file') + 1];
    const n = out.endsWith('full.csv') ? full : 500;
    if (n) fs.writeFileSync(out, csv(n));
    return { code: 0, out: '', err: '' };
  };
  const work = path.join(d, 'Temp');
  fs.mkdirSync(work);
  const measure = fps.createMeasure({ tool, run, tmp: work });
  await assert.rejects(measure({ exe: 'g.exe', delay: 0, seconds: 5 }), /uszkodzony/);
  assert.equal(ran.length, 0, 'zły plik nigdy nie rusza');
  fps.PRESENTMON.sha256 = sha;
  try {
    assert.equal((await measure({ exe: 'g.exe', delay: 0, seconds: 5 })).result.avg, 125);
    full = 500;
    assert.equal((await measure({ exe: 'g.exe', delay: 0, seconds: 5 })).result.limit, 'gpu');
    assert.notEqual(ran[0][ran[0].indexOf('--session_name') + 1], ran[1][ran[1].indexOf('--session_name') + 1]);
  } finally {
    fps.PRESENTMON.sha256 = keep;
  }
  assert.deepEqual(fs.readdirSync(work), []);
});
