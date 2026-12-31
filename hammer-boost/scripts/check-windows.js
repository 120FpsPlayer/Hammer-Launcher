'use strict';

/**
 * On a real Windows (GitHub Actions, .github/workflows/hammer-boost.yml): the app's own code against the real registry, power plans, network
 * card, programs and games' shops – every tweak is switched on, seen in Windows, taken back, and the old values must be there again.
 *   node scripts/check-windows.js
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const sys = require('../src/main/sys');
const { createRegistry } = require('../src/main/registry');
const { createApp, helperTools } = require('../src/main/app');
const { createPowerPlan, guids } = require('../src/main/powerplan');
const { TWEAKS, fits } = require('../src/main/tweaks');
const { createNet } = require('../src/main/net');
const { doJobs } = require('../src/main/elevated');

const TOOL = path.join(__dirname, '..', 'resources', 'tools', 'PresentMon.exe');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-check-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = [];
const ok = (name, cond, more = '') => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${name}${more ? `  ${more}` : ''}`);
  if (!cond) bad.push(name);
};
const part = async (name, fn) => {
  const t = Date.now();
  console.log(`\n── ${name}`);
  try {
    await fn();
  } catch (err) {
    console.log(`  ✗ ${err.stack}`);
    bad.push(`${name}: ${err.message}`);
  }
  console.log(`  (${((Date.now() - t) / 1000).toFixed(1)} s)`);
};

(async () => {
  const reg = createRegistry();
  const events = [];
  const app = createApp({ dir, tool: TOOL, emit: (n, d) => events.push([n, d]), exe: 'none', parts: { bend: (f) => ({ ...f, gpus: ['a', 'b'], hagsCard: true }) } }); // (a server has one card – the entries are written all the same)

  await part('rejestr z polskimi literami', async () => {
    const key = 'HKCU\\Software\\HammerBoostTest';
    const name = 'C:\\Gry\\Zażółć gęślą jaźń – „test”\\gra.exe';
    await reg.set(key, name, { type: 'REG_SZ', data: 'GpuPreference=2;' });
    ok('nazwa z ą ę ł ż wraca taka sama', (await reg.get(key, name))?.data === 'GpuPreference=2;', JSON.stringify([...(await reg.key(key)).keys()]));
    await reg.set(key, 'Żółw', { type: 'REG_SZ', data: 'ąęśćźżółń' });
    ok('treść z polskimi literami', (await reg.get(key, 'Żółw'))?.data === 'ąęśćźżółń', (await reg.get(key, 'Żółw'))?.data);
    await reg.set(key, 'n', { type: 'REG_DWORD', data: '4294967295' });
    ok('największa liczba', (await reg.get(key, 'n'))?.data === '4294967295');
    await reg.remove(key, name);
    ok('usunięte', (await reg.get(key, name)) === null);
    await sys.run('reg.exe', ['delete', key, '/f']);
  });

  await part('komputer', async () => {
    const r = await app.api.look();
    const f = r.facts;
    console.log(JSON.stringify({ ...f, gameExes: undefined }, null, 1).slice(0, 3500));
    console.log('  znalezione:', r.findings.map((x) => x.id).join(', ') || 'nic', '| gry:', r.games.map((g) => g.name).join(', ') || 'brak');
    ok('Windows', /Windows/.test(f.os?.name ?? '') && f.build > 17000);
    ok('procesor', Boolean(f.cpu?.name) && f.cpu.threads > 0);
    ok('pamięć', f.ramGb > 2);
    ok('ekran', f.screens.length > 0 && f.screens[0].hz > 0);
    ok('dysk C', f.disks.some((d) => d.letter === 'C' && d.gb > 10));
    ok('karta sieciowa', /^\{/.test(f.nic?.guid ?? '') && f.nic.index > 0 && Boolean(f.nic.gateway));
    ok('skalowanie TCP', Boolean(f.autotuning), String(f.autotuning));
  });

  // a „game” of our own, with a name like a real one, in a folder with Polish letters
  const gameDir = path.join(dir, 'Gry', 'Żółty Wóz');
  fs.mkdirSync(gameDir, { recursive: true });
  const gameExe = path.join(gameDir, 'zolty-woz.exe');
  fs.copyFileSync(path.join(sys.ROOT, 'System32', 'PING.EXE'), gameExe);

  await part('każdy tweak na prawdziwym Windowsie', async () => {
    app.saveSettings({ own: [{ id: 'own-test', name: 'Żółty Wóz', exe: gameExe }] });
    await app.api.games();
    const values = async (t) => {
      const out = [];
      for (const op of t.ops(app.facts())) if (op.key) out.push([op.key, op.name, await reg.get(op.key, op.name)]);
      return JSON.stringify(out);
    };
    for (const t of TWEAKS) {
      const fit = fits(t, app.facts());
      if (fit !== true) {
        console.log(`  – ${t.id}: ${fit}`);
        continue;
      }
      const before = await values(t);
      const a = await app.api.apply({ ids: [t.id] });
      const on = a.tweaks.find((x) => x.id === t.id);
      const now = await values(t);
      const r = await app.api.revert({ ids: [t.id] });
      const after = await values(t);
      ok(`${t.id}: włączony i cofnięty`, a.failed.length === 0 && on.on && (now !== before || !on.ours) && after === before && r.failed.length === 0, a.failed[0]?.why ?? r.failed[0]?.why ?? (after === before ? '' : `\n     było ${before}\n     jest ${after}`));
    }
    const all = TWEAKS.filter((t) => fits(t, app.facts()) === true).map((t) => t.id);
    const t0 = Date.now();
    const a = await app.api.apply({ ids: all });
    ok('wszystkie naraz', a.failed.length === 0 && a.tweaks.filter((t) => all.includes(t.id)).every((t) => t.on), `${((Date.now() - t0) / 1000).toFixed(1)} s ${JSON.stringify(a.failed)}`);
    const r = await app.api.revert({});
    ok('„Cofnij wszystko”', r.failed.length === 0 && r.history.ours.length === 0, JSON.stringify(r.failed));
  });

  await part('mysz: działający Windows wie od razu', async () => {
    const get = () => sys.ps('live', { what: 'none' }).then(() => sys.ps('live', { what: 'mouse' })).then((r) => r.now.join());
    const before = await get();
    await app.api.apply({ ids: ['mouse'] });
    const on = await get();
    await app.api.revert({ ids: ['mouse'] });
    const after = await get();
    ok('przyspieszenie 0,0,0 i z powrotem', on === '0,0,0' && after === before, `${before} → ${on} → ${after}`);
  });

  await part('plan zasilania', async () => {
    const active = async () => guids((await sys.run('powercfg.exe', ['/getactivescheme'], { encoding: 'latin1' })).out)[0];
    const plan = createPowerPlan({ file: path.join(dir, 'plan.json'), run: sys.run, facts: () => ({ laptop: false }) });
    const before = await active();
    const up = await plan.raise();
    const during = await active();
    const list = (await sys.run('powercfg.exe', ['/list'], { encoding: 'latin1' })).out;
    ok('własny plan włączony na czas gry', up.on && during !== before && /Hammer Boost/.test(list), up.why ?? '');
    const q = (await sys.run('powercfg.exe', ['/query', during, '54533251-82be-4824-96c1-47b60b740d00'], { encoding: 'latin1' })).out;
    ok('ustawienia planu', /0x00000064/.test(q));
    await plan.lower();
    ok('wrócił plan gracza', (await active()) === before);
    await plan.remove();
    ok('nasz plan usunięty', !/Hammer Boost/.test((await sys.run('powercfg.exe', ['/list'], { encoding: 'latin1' })).out));
  });

  await part('gra: zauważona, z pierwszeństwem, a potem wszystko wraca', async () => {
    const active = async () => guids((await sys.run('powercfg.exe', ['/getactivescheme'], { encoding: 'latin1' })).out)[0];
    const before = await active();
    app.saveSettings({ closeApps: ['notepad.exe'] });
    const note = spawn(path.join(sys.ROOT, 'System32', 'notepad.exe'), { stdio: 'ignore' });
    note.on('error', () => null);
    await sleep(2500);
    app.begin();
    const game = spawn(gameExe, ['-n', '14', '127.0.0.1'], { stdio: 'ignore' });
    const until = async (fn, ms) => {
      const t = Date.now();
      while (Date.now() - t < ms) {
        const v = await fn();
        if (v) return v;
        await sleep(300);
      }
      return null;
    };
    const s = await until(() => app.session.state(), 12_000);
    ok('gra zauważona', s?.id === 'own-test');
    await sleep(2500);
    console.log('  ', JSON.stringify(app.session.state()?.done));
    ok('plan zasilania w trakcie', (await active()) !== before);
    const pr = await sys.run(sys.POWERSHELL, ['-NoProfile', '-Command', `(Get-Process -Id ${game.pid}).PriorityClass`], { full: true });
    ok('priorytet gry', /High/.test(pr.out), pr.out.trim());
    ok('zamykanie wybranego programu', app.session.state()?.done.some((d) => d.what === 'close'), 'notepad');
    ok('koniec gry zauważony', (await until(() => !app.session.state(), 25_000)) !== null);
    await sleep(1500);
    ok('plan gracza wrócił', (await active()) === before);
    ok('czas gry zapisany', events.some(([n, d]) => n === 'played' && d.seconds > 3));
    await app.end();
    note.kill();
  });

  await part('ping, serwery, DNS', async () => {
    const net = createNet();
    const home = await net.icmp('127.0.0.1', 3);
    ok('ping.exe czytany poprawnie', home.length === 3 && home.every((x) => x !== null && x < 20), JSON.stringify(home));
    const lost = await net.icmp('192.0.2.1', 2);
    ok('brak odpowiedzi = zgubione', lost.length === 2 && lost.every((x) => x === null), JSON.stringify(lost));
    const seen = [];
    const w = await net.watch({ how: 'icmp', host: '127.0.0.1' }, (ms) => seen.push(ms));
    await sleep(3600);
    w.stop();
    ok('ping na żywo', seen.length >= 3 && seen.every((x) => x !== null), JSON.stringify(seen));
    const dead = [];
    const w2 = await net.watch({ how: 'icmp', host: '192.0.2.1' }, (ms) => dead.push(ms));
    await sleep(4500);
    w2.stop();
    ok('ping na żywo bez odpowiedzi', dead.length >= 2 && dead.every((x) => x === null), JSON.stringify(dead));
    const cat = require('../src/catalog/catalog.json').games;
    const dns = require('node:dns').promises;
    const servers = [...new Map(cat.flatMap((g) => g.servers).map((s) => [s.host ?? s.pop, s])).values()];
    for (const s of servers) {
      if (s.how === 'sdr') {
        const ip = await net.relay(s.pop);
        ok(`Valve ${s.name}`, Boolean(ip), ip ?? 'brak');
      } else if (s.how === 'icmp') {
        const a = await dns.lookup(s.host, { family: 4 }).then((r) => r.address, () => null);
        const r = await net.one(s, 3);
        ok(`${s.name}: ${s.host}`, Boolean(a), `${a} ping ${r.ms} (GitHub nie przepuszcza pingu)`);
      } else {
        const r = await net.one(s, 3);
        ok(`${s.name}: ${s.host}`, r.ms !== null, `${r.ms} ms`);
      }
    }
    const names = await net.dns(['168.63.129.16']);
    ok('porównanie DNS', names.length === 4 && names.filter((n) => n.ms !== null).length >= 2, names.map((n) => `${n.name} ${n.ms}`).join(', '));
    const where = await net.where({ how: 'tcp', host: 'dynamodb.us-east-1.amazonaws.com' });
    ok('gdzie jest lag', Boolean(where.verdict?.title), JSON.stringify(where));
    const load = await net.load();
    ok('ping przy pełnym łączu', load.mbps > 1 && Boolean(load.grade), JSON.stringify({ g: load.grade, mbps: load.mbps, calm: load.calm.ms, full: load.full.ms }));
  });

  await part('DNS i ekran', async () => {
    const f = app.facts();
    const before = f.nic.dns.join();
    const set = await app.api.dnsSet({ id: 'cloudflare' });
    ok('DNS ustawiony', set.nic.dns[0] === '1.1.1.1', set.nic.dns.join());
    const back = await app.api.dnsSet({ id: null });
    ok('DNS przywrócony', back.nic.dns.join() === before, `${before} → ${back.nic.dns.join()}`);
    const s = f.screens[0];
    const r = await app.api.fix({ what: 'hz', id: s.id, hz: s.hz });
    ok('częstotliwość ekranu', r.now === s.hz, `${s.hz} z ${s.all.join('/')}`);
  });

  await part('porządki', async () => {
    const st = await app.api.startupList();
    console.log('  ', st.map((x) => `${x.name}:${x.on}`).join(', '));
    await reg.set('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'HammerBoostTest', { type: 'REG_SZ', data: '"C:\\Test\\x.exe" -a' });
    const off = await app.api.startupSet({ id: 'me:run:HammerBoostTest', on: false });
    const v = await reg.get('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', 'HammerBoostTest');
    ok('program wyłączony z autostartu', off.find((x) => x.name === 'HammerBoostTest')?.on === false && v?.data.startsWith('03'), v?.data);
    ok('i włączony z powrotem', (await app.api.startupSet({ id: 'me:run:HammerBoostTest', on: true })).find((x) => x.name === 'HammerBoostTest')?.on === true);
    await reg.remove('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'HammerBoostTest');
    await reg.remove('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run', 'HammerBoostTest');
    const p = await app.api.programs();
    ok('programy w tle', Array.isArray(p), p.map((x) => `${x.name} ${x.mb} MB ${x.cpu}%`).join(', '));
    const c = await app.api.cleanScan();
    ok('zbędne pliki policzone', c.length === 5, c.map((x) => `${x.id} ${x.count}`).join(', '));
  });

  await part('PresentMon', async () => {
    if (!fs.existsSync(TOOL)) return void ok('jest PresentMon.exe', false);
    const help = await sys.run(TOOL, ['--help'], { full: true, timeout: 15_000 });
    console.log((help.out + help.err).split(/\r?\n/).slice(0, 90).join('\n'));
    const cs = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    const exe = path.join(dir, 'Klatki-Test.exe');
    const c = await sys.run(cs, ['/nologo', '/platform:x64', `/out:${exe}`, '/r:System.Windows.Forms.dll', path.join(__dirname, 'frames.cs')], { full: true });
    ok('mała gra zbudowana', fs.existsSync(exe), (c.out + c.err).slice(0, 300));
    let said = '';
    const game = spawn(exe, ['16'], { stdio: ['ignore', 'pipe', 'pipe'] });
    game.stdout.on('data', (d) => (said += d));
    await sleep(2500);
    const [a] = await doJobs([{ do: 'measure', exe: 'klatki-test.exe', delay: 1, seconds: 8 }], helperTools({ tool: TOOL }));
    await new Promise((r) => (game.exitCode === null ? game.once('exit', r) : r()));
    console.log('  gra mówi:', said.trim(), '| pomiar:', JSON.stringify(a).slice(0, 500));
    ok('policzone prawdziwe klatki', a.result?.avg > 60 && a.result.avg < 130 && a.result.seconds >= 6 && a.result.low1 < a.result.avg, a.error ?? `${a.result.avg} FPS, najgorszy 1% ${a.result.low1}, przycięcia ${a.result.stutters}`);
  });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad.length ? `\n${bad.length} NIE DZIAŁA:\n${bad.map((b) => `  ✗ ${b}`).join('\n')}` : '\nWSZYSTKO DZIAŁA');
  process.exit(bad.length ? 1 : 0);
})();
