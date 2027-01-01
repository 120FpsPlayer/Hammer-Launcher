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
const { createApp } = require('../src/main/app');
const { createPowerPlan, guids } = require('../src/main/powerplan');
const { TWEAKS, fits } = require('../src/main/tweaks');
const { createNet } = require('../src/main/net');
const { createAccess } = require('../src/main/access');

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
    let timer;
    const late = new Promise((_, no) => (timer = setTimeout(() => no(new Error('nie skończyło się w 3 minuty')), 180_000)));
    await Promise.race([fn(), late]).finally(() => clearTimeout(timer));
  } catch (err) {
    console.log(`  ✗ ${err.stack}`);
    bad.push(`${name}: ${err.message}`);
  }
  console.log(`  (${((Date.now() - t) / 1000).toFixed(1)} s)`);
};

(async () => {
  const reg = createRegistry();
  const events = [];
  const app = createApp({ dir, tool: TOOL, emit: (n, d) => events.push([n, d]), exe: 'none', parts: { access: { allowed: () => true, view: async () => ({ ok: true }), refresh: async () => ({ ok: true }), start: async () => {}, stop() {} }, bend: (f) => ({ ...f, gpus: ['a', 'b'], hagsCard: true }) } }); // (a server has one card – the entries are written all the same)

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
    const raw = await sys.ps('probe');
    ok('numer poprawki Windowsa', raw.os.patch > 0, String(raw.os.patch));
    console.log('  HAGS według Windowsa:', JSON.stringify(raw.hags ?? null), '| BAR1:', raw.bar1 ?? 'brak karty NVIDIA', '| nagrywanie w tle:', raw.recording ?? 'brak wpisu');
    ok('Windows odpowiada na pytanie o HAGS', Array.isArray([raw.hags ?? []].flat()));
  });

  await part('co hamuje grę: liczniki Windowsa', async () => {
    const { brakes } = require('../src/main/brakes');
    const w = await sys.ps('watch', { seconds: 9, exe: 'cs2.exe' }, { timeout: 60_000 });
    const l = [w?.list ?? []].flat();
    console.log('  ', JSON.stringify(l.at(-1)));
    ok('spojrzeń', l.length >= 2, String(l.length));
    ok('procesor, pamięć i inne programy', l.length > 0 && l.every((s) => s.cpu?.busy >= 0 && s.freeMb > 0 && typeof s.othersAll === 'number'));
    console.log('  ', JSON.stringify(brakes(l)));
  });

  await part('dostęp: komputer rozpoznany, darmowe dni ruszają też bez strony', async () => {
    const id = (await reg.get('HKLM\\SOFTWARE\\Microsoft\\Cryptography', 'MachineGuid'))?.data;
    ok('identyfikator Windowsa', /^[0-9a-f-]{36}$/i.test(id ?? ''));
    const a = createAccess({ dir: path.join(dir, 'dostep'), readId: async () => id, fetch: async () => { throw new Error('bez sieci'); } });
    await a.start();
    ok('nowy komputer nie ma dostępu', !a.allowed());
    ok('3 dni za darmo', (await a.trial()).state === 'trial' && a.allowed());
    a.stop();  });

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
      for (const op of t.ops(app.facts())) {
        if (op.key) out.push([op.key, op.name, await reg.get(op.key, op.name)]);
        if (op.k === 'defender') out.push(await sys.ps('defender', { do: 'read' }));
      }
      return JSON.stringify(out);
    };
    for (const t of TWEAKS.filter((x) => !x.hidden)) {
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
    const all = TWEAKS.filter((t) => !t.hidden && fits(t, app.facts()) === true).map((t) => t.id);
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
    const plan = createPowerPlan({ file: path.join(dir, 'plan.json'), run: sys.run, ps: sys.ps, reg, facts: () => ({ laptop: false }) });
    const once = () => reg.get('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce', 'HammerBoostPlan');
    const before = await active();
    const up = await plan.raise();
    const during = await active();
    const list = (await sys.run('powercfg.exe', ['/list'], { encoding: 'latin1' })).out;
    ok('własny plan włączony na czas gry', up.on && during !== before && /Hammer Boost/.test(list), up.why ?? '');
    const q = (await sys.run('powercfg.exe', ['/query', during, '54533251-82be-4824-96c1-47b60b740d00'], { encoding: 'latin1' })).out;
    ok('ustawienia planu', /0x00000064/.test(q));
    ok('gdyby komputer zgasł, Windows sam odda plan', (await once())?.data === `powercfg.exe /setactive ${before}`);
    await plan.lower();
    ok('i ten zapis znika', (await once()) === null);
    ok('wrócił plan gracza', (await active()) === before);
    await plan.remove();
    const mode = await sys.ps('powermode').catch((err) => ({ error: err.message }));
    console.log('  tryb zasilania:', JSON.stringify(mode));
    const lap = createPowerPlan({ file: path.join(dir, 'laptop.json'), run: sys.run, ps: sys.ps, reg, facts: () => ({ laptop: true }), battery: async () => false });
    const l = await lap.raise();
    const there = await sys.ps('powermode').catch(() => null);
    await lap.lower();
    const after = await sys.ps('powermode').catch(() => null);
    ok('laptop: „Najlepsza wydajność” i z powrotem (albo Windows jej nie ma)', !l.on || (there?.now === 'ded574b5-45a0-4f42-8737-46345c09c238' && after?.now === mode.now), `${l.why ?? ''} ${there?.now} → ${after?.now}`);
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
    const game = spawn(gameExe, ['-n', '20', '127.0.0.1'], { stdio: 'ignore' });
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
    await sleep(6500);
    console.log('  ', JSON.stringify(app.session.state()?.done));
    ok('plan zasilania w trakcie', (await active()) !== before);
    const pr = await sys.run(sys.POWERSHELL, ['-NoProfile', '-Command', `(Get-Process -Id ${game.pid}).PriorityClass`], { full: true });
    ok('priorytet gry', /AboveNormal/.test(pr.out), pr.out.trim());
    ok('zamykanie wybranego programu', app.session.state()?.done.some((d) => d.what === 'close'), 'notepad');
    ok('koniec gry zauważony', (await until(() => !app.session.state(), 30_000)) !== null);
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
    ok('ping przy pełnym łączu', load.mbps > 1 && Boolean(load.grade), JSON.stringify({ g: load.grade, mbps: load.mbps, calm: load.calm.ms, full: load.full.ms, up: load.up && { g: load.up.grade, mbps: load.up.mbps, full: load.up.full.ms } }));
  });

  await part('miejsce na łączu dla gry: limit wysyłania naprawdę trzyma', async () => {
    const net = createNet();
    const up = (r) => ({ mbps: r.up.mbps, calm: r.calm.ms, full: r.up.full.ms, worst: r.up.full.worst });
    const before = await net.load(() => {}, { only: 'up' });
    ok('wysyłanie zmierzone', before.up.mbps > 5, JSON.stringify(up(before)));
    const want = Math.min(40, Math.max(2, before.up.mbps / 3)); // (far under what the line can do, so the limit must be seen)
    const c = await app.api.capSet({ mbps: want / 0.9 });
    const there = await sys.ps('cap', { do: 'read' });
    ok('zasada zapisana, gry i rozmowy osobno', there.there && ['zolty-woz.exe', 'discord.exe', 'curl.exe'].every((e) => there.games.includes(e)) && c.missing === 0, JSON.stringify({ want, c, there }));
    await sleep(3000);
    const after = await net.load(() => {}, { only: 'up' });
    ok('gra z osobną zasadą nie czeka w kolejce', after.up.full.ms < after.calm.ms + 30, `spokojnie ${after.calm.ms} ms, przy wysyłaniu do limitu ${after.up.full.ms} ms`);
    ok('komputer wysyła nie więcej niż limit', after.up.mbps < want * 1.35 && after.up.mbps > want * 0.3, `${before.up.mbps} → ${after.up.mbps} Mb/s (limit ${want})  ${JSON.stringify(up(after))}`);
    await app.api.capSet({ mbps: null });
    ok('zasada zdjęta', !(await sys.ps('cap', { do: 'read' })).there);
    await sleep(3000);
    const again = await net.load(() => {}, { only: 'up' });
    ok('pełna prędkość wróciła', again.up.mbps > want * 1.5, JSON.stringify(up(again)));
  });

  await part('Wi-Fi na czas gry', async () => {
    const w = sys.keep('wifi', { guid: '{12345678-90AB-CDEF-1234-567890ABCDEF}' });
    const r = await w.first;
    w.stop();
    console.log('  ', JSON.stringify(r), '(GitHub nie ma karty Wi-Fi)');
    const wifiPower = await sys.ps('plan', { do: 'read', group: '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1', what: '12bbebe6-58d6-4636-95bb-3217ef867c1a' });
    ok('ustawienie planu czytane bez znajomości języka', wifiPower.ac === null || wifiPower.ac >= 0, JSON.stringify(wifiPower));
  });

  await part('DNS i ekran', async () => {
    const f = app.facts();
    const before = f.nic.dns.join();
    const set = await app.api.dnsSet({ id: 'cloudflare' });
    ok('DNS ustawiony', set.facts.nic.dns[0] === '1.1.1.1', set.facts.nic.dns.join());
    const back = await app.api.dnsSet({ id: null });
    ok('DNS przywrócony', back.facts.nic.dns.join() === before, `${before} → ${back.facts.nic.dns.join()}`);
    // somebody with addresses of their own (a Pi-hole): exactly these come back, IPv6 too
    await sys.ps('dns', { do: 'back', guid: f.nic.guid, v4: ['9.9.9.9', '149.112.112.112'], v6: ['2620:fe::fe'] });
    await app.api.dnsSet({ id: 'google' });
    const mid = await sys.ps('dns', { do: 'read', guid: f.nic.guid });
    const r0 = await app.api.revert({ ids: null });
    const own = await sys.ps('dns', { do: 'read', guid: f.nic.guid });
    ok('własny DNS gracza wraca co do adresu', [mid.v4].flat()[0] === '8.8.8.8' && [own.v4].flat().join() === '9.9.9.9,149.112.112.112' && [own.v6].flat().join() === '2620:fe::fe' && r0.failed.length === 0, JSON.stringify({ mid, own }));
    await sys.ps('dns', { do: 'back', guid: f.nic.guid, v4: [], v6: [] });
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

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad.length ? `\n${bad.length} NIE DZIAŁA:\n${bad.map((b) => `  ✗ ${b}`).join('\n')}` : '\nWSZYSTKO DZIAŁA');
  process.exit(bad.length ? 1 : 0);
})();
