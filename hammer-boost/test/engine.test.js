'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fakeRegistry, fakePs, createOps, FACTS } = require('./helpers');
const { createEngine } = require('../src/main/engine');
const { doJobs, serve, createElevate, FLAG, SUM } = require('../src/main/elevated');
const { TWEAKS, byId, fits, advised } = require('../src/main/tweaks');
const { parse } = require('../src/main/registry');
const { withField, fieldOf } = require('../src/main/ops');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hb-'));
function make(start = {}, { facts = FACTS, ps: psStart } = {}) {
  const r = fakeRegistry(start);
  const p = fakePs(psStart);
  const ops = createOps({ reg: r.reg, ps: p.ps });
  const d = dir();
  const file = path.join(d, 'journal.json');
  const asked = [];
  const elevate = async (jobs) => {
    asked.push(JSON.parse(JSON.stringify(jobs)));
    return doJobs(JSON.parse(JSON.stringify(jobs)), { ops, reg: r.reg, ps: p.ps, run: async () => ({ code: 0 }) });
  };
  return { ...r, p: p.s, ops, file, asked, engine: createEngine({ file, ops, facts: () => facts, elevate }), journal: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
}
const DW = (n) => ({ type: 'REG_DWORD', data: String(n) });
const SZ = (t) => ({ type: 'REG_SZ', data: t });

test('reg.exe: liczby, teksty, spacje w nazwach i polskie litery', () => {
  const m = parse('\r\nHKEY_CURRENT_USER\\X\r\n    A B    REG_DWORD    0xffffffff\r\n    C:\\Gry\\Żółw\\gra.exe    REG_SZ    GpuPreference=2;\r\n    Pusty    REG_SZ    \r\n    Bin    REG_BINARY    0300ab\r\n\r\nHKEY_CURRENT_USER\\X\\Pod\r\n');
  assert.equal(m.get('a b').data, '4294967295');
  assert.equal(m.get('c:\\gry\\żółw\\gra.exe').data, 'GpuPreference=2;');
  assert.deepEqual([m.get('pusty').data, m.get('bin').data], ['', '0300AB']);
});

test('jedno pole w tekście DirectX, reszta zostaje', () => {
  assert.equal(withField('VRROptimizeEnable=0;SwapEffectUpgradeEnable=0;', 'SwapEffectUpgradeEnable', '1'), 'VRROptimizeEnable=0;SwapEffectUpgradeEnable=1;');
  assert.equal(withField('AutoHDREnable=1;', 'GpuPreference', null), 'AutoHDREnable=1;');
  assert.equal(withField(undefined, 'GpuPreference', '2'), 'GpuPreference=2;');
  assert.equal(fieldOf('A=1;gpupreference=2', 'GpuPreference'), '2');
});

test('każdy tweak: włączenie działa, cofnięcie oddaje dokładnie to, co było', async () => {
  // three computers: an empty registry, one full of other values, one where everything is set already
  const other = {};
  const done = {};
  for (const t of TWEAKS) for (const op of t.ops(FACTS)) {
    if (op.k === 'reg') {
      (other[op.key] ??= {})[op.name] = op.type === 'REG_DWORD' ? DW(7) : SZ('77');
      (done[op.key] ??= {})[op.name] = { type: op.type, data: op.data };
    }
    if (op.k === 'pair') {
      (other[op.key] ??= {})[op.name] = SZ(`AutoHDREnable=1;${op.field}=0;`);
      (done[op.key] ??= {})[op.name] = SZ(`${op.field}=${op.data};`);
    }
  }
  for (const [name, start] of [['pusty', {}], ['inny', other], ['gotowy', done]]) {
    for (const t of TWEAKS) {
      const c = make(start);
      const before = c.dump();
      const nic = JSON.stringify(c.p.nic);
      const a = await c.engine.apply([t.id]);
      assert.deepEqual([a.done, a.failed], [[t.id], []], `${t.id} (${name})`);
      const s = (await c.engine.state()).find((x) => x.id === t.id);
      assert.equal(s.on, true, `${t.id} (${name}) jest włączony`);
      const r = await c.engine.revert([t.id]);
      if (s.ours) assert.deepEqual([r.done, r.failed, r.theirs], [[t.id], [], 0], `${t.id} (${name}) cofnięty`);
      assert.deepEqual(c.dump(), before, `${t.id} (${name}): rejestr jak przedtem`);
      assert.equal(JSON.stringify(c.p.nic), nic);
      assert.deepEqual(c.p.qos, []);
    }
  }
});

test('wszystko naraz: jedno pytanie o zgodę i jedno „Cofnij wszystko”', async () => {
  const c = make({ 'HKCU\\System\\GameConfigStore': { GameDVR_Enabled: DW(1), Win32_AutoGameModeDefaultProfile: { type: 'REG_BINARY', data: '0200' } } });
  const before = c.dump();
  const steps = [];
  const r = await c.engine.apply(TWEAKS.map((t) => t.id), (s) => steps.push(s));
  assert.equal(r.failed.length, 0);
  assert.equal(c.asked.length, 1);
  assert.ok(c.asked[0].every((j) => byId.get(j.id).scope === 'machine'));
  assert.ok(steps.some((s) => s.admin));
  assert.ok((await c.engine.state()).every((t) => t.on));
  const back = await c.engine.revert(null);
  assert.equal(back.failed.length, 0);
  assert.equal(c.asked.length, 2);
  assert.deepEqual(c.dump(), before);
  assert.deepEqual(c.engine.history().ours, []);
  assert.deepEqual(c.engine.history().log.map((l) => l.what), ['off', 'on']);
});

test('to, co ktoś zmienił po nas, zostaje jego', async () => {
  const k = 'HKCU\\System\\GameConfigStore';
  const c = make({ [k]: { GameDVR_Enabled: DW(1) } });
  await c.engine.apply(['gamedvr']);
  c.put(k, 'GameDVR_Enabled', DW(5));
  const r = await c.engine.revert(['gamedvr']);
  assert.equal(r.theirs, 1);
  assert.equal(c.dump()[k].GameDVR_Enabled.data, '5');
});

test('włączony drugi raz pamięta to, co było przed pierwszym', async () => {
  const k = 'HKCU\\System\\GameConfigStore';
  const c = make({ [k]: { GameDVR_Enabled: DW(1) } });
  await c.engine.apply(['gamedvr']);
  c.put(k, 'GameDVR_Enabled', DW(3)); // Windows put something else there
  await c.engine.apply(['gamedvr']);
  await c.engine.revert(['gamedvr']);
  assert.equal(c.dump()[k].GameDVR_Enabled.data, '1');
  assert.equal(c.dump()['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR'], undefined);
});

test('awaria w połowie: dziennik jest zapisany wcześniej i wszystko da się cofnąć', async () => {
  const c = make({ 'HKCU\\Control Panel\\Mouse': { MouseSpeed: SZ('1'), MouseThreshold1: SZ('6'), MouseThreshold2: SZ('10') } });
  const before = c.dump();
  c.refuse((what, _k, name) => what === 'add' && name === 'MouseThreshold2');
  const r = await c.engine.apply(['mouse', 'mmcss']);
  assert.deepEqual(r.failed.map((f) => f.id), ['mouse']);
  assert.deepEqual(r.done, ['mmcss']);
  assert.ok(c.journal().tweaks.mouse);
  c.refuse(() => false);
  assert.equal((await c.engine.revert(null)).failed.length, 0);
  assert.deepEqual(c.dump(), before);
});

test('bez zgody administratora: reszta działa, a tamte dalej czekają', async () => {
  const r0 = fakeRegistry();
  const ops = createOps({ reg: r0.reg, ps: fakePs().ps });
  const e = createEngine({ file: path.join(dir(), 'j.json'), ops, facts: () => FACTS, elevate: async () => ({ cancelled: true, why: 'nie' }) });
  const r = await e.apply(['mouse', 'mmcss']);
  assert.deepEqual([r.done, r.cancelled, r.failed], [['mouse'], true, [{ id: 'mmcss', why: 'nie' }]]);
});

test('czytanie wszystkiego pyta o każdy klucz tylko raz', async () => {
  const c = make();
  await c.engine.state();
  const keys = c.calls.map((x) => x[1][3]);
  assert.equal(new Set(keys).size, keys.length);
});

test('dla kogo co: jedna karta, Windows 10, brak gier', () => {
  const f = { ...FACTS, build: 19045, gpus: ['NVIDIA GeForce RTX 3060'], gameExes: [], nic: null, ramGb: 32, frameGenCard: false };
  assert.match(fits(byId.get('gpupref'), f), /jedną kartę/);
  assert.match(fits(byId.get('windowed'), f), /Windows 11/);
  assert.equal(typeof fits(byId.get('nagle'), f), 'string');
  assert.equal(advised(byId.get('hags'), f), false);
  assert.equal(advised(byId.get('visuals'), f), false);
  assert.equal(advised(byId.get('visuals'), { ...f, ramGb: 8 }), true);
  for (const t of TWEAKS.filter((x) => x.level === 'adv')) assert.equal(advised(t, FACTS), false, `${t.id} nigdy sam`);
  for (const t of TWEAKS) for (const op of t.ops(FACTS)) if (op.key) assert.equal(op.key.startsWith('HKCU'), t.scope === 'user', `${t.id}: ${op.key}`);
});

test('pomocnik z prawami administratora robi tylko to, co zna', async () => {
  const r = fakeRegistry();
  const p = fakePs();
  const ran = [];
  const tools = { ops: createOps({ reg: r.reg, ps: p.ps }), reg: r.reg, ps: async (n, i) => (n === 'dns' ? { dns: i.servers } : p.ps(n, i)), run: async (...a) => (ran.push(a), { code: 0 }), measure: async (x) => x };
  const evil = { k: 'reg', key: 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run', name: 'zly', type: 'REG_SZ', data: 'x' };
  const out = await doJobs([
    { do: 'on', id: 'mouse' }, { do: 'on', id: '__proto__' }, { do: 'cmd', what: 'format' },
    { do: 'off', id: 'mmcss', ctx: {}, ops: [{ op: evil, before: SZ('C:\\zly.exe') }] },
    { do: 'dns', index: 3, servers: ['1.1.1.1', '1.1.1.1; calc', '2606:4700:4700::1111'] }, { do: 'dns', index: '3; x', servers: [] },
    { do: 'startup', where: 'run', name: 'Steam', value: { type: 'REG_SZ', data: 'calc' } }, { do: 'startup', where: 'zle', name: 'x', value: null },
    { do: 'on', id: 'nagle', ctx: { nic: { guid: '{x}\\..\\..\\Run' } } }, { do: 'measure', exe: 'a&b|c.exe' }, { do: 'measure', exe: 'cs2.exe', delay: 999, seconds: 1 },
  ], tools);
  assert.deepEqual(out.map((x) => Boolean(x.error)), [true, true, true, false, false, true, true, true, false, true, false]);
  assert.deepEqual(r.dump(), {});
  assert.deepEqual(out[4].dns, ['1.1.1.1', '2606:4700:4700::1111']);
  assert.deepEqual(out[10], { exe: 'cs2.exe', delay: 60, seconds: 5 });
});

test('zadanie dla pomocnika idzie przez plik z sumą – zmienione po drodze nie rusza', async () => {
  const d = path.join(dir(), 'admin');
  const r = fakeRegistry();
  const p = fakePs();
  const tools = { ops: createOps({ reg: r.reg, ps: p.ps }), reg: r.reg, ps: p.ps };
  const argvOf = (a) => [...a.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  let bend = false;
  const ps = async (name, input) => {
    assert.equal(name, 'elevate');
    const argv = argvOf(input.args);
    const file = argv.find((a) => a.startsWith(FLAG)).slice(FLAG.length);
    if (bend) fs.appendFileSync(file, ' ');
    await serve(argv, tools).catch(() => null);
    return { code: 0 };
  };
  const elevate = createElevate({ dir: d, exe: 'x.exe', args: ['app'], ps, admin: async () => false });
  const ok = await elevate([{ do: 'on', id: 'mmcss', ctx: {} }]);
  assert.equal(ok[0].plan.length, 4);
  assert.deepEqual(fs.readdirSync(d), [], 'po sobie sprząta');
  bend = true;
  const bad = await elevate([{ do: 'on', id: 'throttle', ctx: {} }]);
  assert.match(bad[0].error, /przerwana/);
  assert.equal(r.dump()['HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile'].NetworkThrottlingIndex, undefined);
  const no = await createElevate({ dir: d, exe: 'x', ps: async () => ({ cancelled: true }), admin: async () => false })([{ do: 'on', id: 'mmcss' }]);
  assert.equal(no.cancelled, true);
  await assert.rejects(serve([`${FLAG}${__filename}`, `${SUM}${'0'.repeat(64)}`], tools), /nie zgadza/);
});
