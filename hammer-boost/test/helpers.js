'use strict';

/** A Windows registry in memory that answers like reg.exe, and a PowerShell that remembers what it was asked. */

const { createRegistry } = require('../src/main/registry');
const { createOps } = require('../src/main/ops');

function fakeRegistry(start = {}) {
  const keys = new Map(); // key → Map(name → { type, data })
  const put = (k, n, v) => (keys.has(k) ? keys : keys.set(k, new Map())).get(k).set(n, v);
  for (const [k, vals] of Object.entries(start)) for (const [n, v] of Object.entries(vals)) put(k, n, v);
  const calls = [];
  let refuse = () => false;
  let silent = () => false;
  const exec = async (file, args) => {
    calls.push([file, args]);
    if (file === 'cmd.exe') {
      const all = /query "(.+)" \/s"$/.exec(args[3])?.[1];
      const show = (k, m) => `\r\n${k.replace(/^HKLM/, 'HKEY_LOCAL_MACHINE').replace(/^HKCU/, 'HKEY_CURRENT_USER')}\r\n${[...m].map(([n, v]) => `    ${n}    ${v.type}    ${v.data}`).join('\r\n')}\r\n`;
      if (all) return { code: 0, out: [...keys].filter(([k]) => k.startsWith(`${all}\\`)).map(([k, m]) => show(k, m)).join('') };
      const key = /query "(.+)""$/.exec(args[3])[1];
      if (silent(key)) return { code: -1, out: '', timedOut: true };
      const m = keys.get(key);
      if (!m) return { code: 1, out: '' };
      return { code: 0, out: `\r\n${key}\r\n${[...m].map(([n, v]) => `    ${n}    ${v.type}    ${/DWORD|QWORD/.test(v.type) ? `0x${BigInt(v.data).toString(16)}` : v.data}`).join('\r\n')}\r\n\r\n` };
    }
    const [what, key, , name, , type, , data] = args;
    if (refuse(what, key, name)) return { code: 1, out: '' };
    if (what === 'add') put(key, name, { type, data });
    if (what === 'delete') keys.get(key)?.delete(name);
    return { code: 0, out: '' };
  };
  const dump = () => Object.fromEntries([...keys].map(([k, m]) => [k, Object.fromEntries(m)]).filter(([, v]) => Object.keys(v).length));
  return { reg: createRegistry({ exec }), exec, dump, calls, put, refuse: (fn) => (refuse = fn), silence: (fn) => (silent = fn) };
}

function fakePs(start = {}) {
  const s = { nic: [{ key: '*EEE', value: '1' }, { key: 'EnableGreenEthernet', value: '1' }, { key: 'ULPMode', value: '0' }], qos: [], live: [], dns: {}, other: {}, defender: { low: false, load: 50, full: true }, cap: { there: false, bps: 0, games: 0 }, plan: 2, ...start };
  const ps = async (name, input) => {
    if (name === 'cap') {
      if (input.do !== 'read') s.cap = input.do === 'set' ? { there: true, bps: input.bps, games: input.exes.length } : { there: false, bps: 0, games: 0 };
      return { ...s.cap };
    }
    if (name === 'plan') {
      if (input.do === 'set') s.plan = input.value;
      return { ac: s.plan };
    }
    if (name === 'defender') {
      if (input.do === 'set') s.defender = { low: input.low, load: input.load, full: input.full };
      return { ...s.defender };
    }
    if (name === 'live') return s.live.push(input.what), { ok: true };
    if (name === 'dns') {
      const c = (s.dns[input.guid] ??= { v4: [], v6: [] });
      if (s.gone?.includes(input.guid)) return { gone: true };
      if (input.do === 'set') c.v4 = [...input.v4];
      if (input.do === 'back') Object.assign(c, { v4: [...input.v4], v6: [...input.v6] });
      return { v4: [...c.v4], v6: [...c.v6], now: c.v4.length ? [...c.v4] : ['192.168.1.1'] };
    }
    if (name === 'nic' && s.other[input.guid]) { // another card of the same computer
      if (s.gone?.includes(input.guid)) return { gone: true };
      if (input.do !== 'read') s.other[input.guid] = s.other[input.guid].map((p) => ({ ...p, value: input.do === 'off' ? '0' : input.list.find((x) => x.key === p.key)?.value ?? p.value }));
      return { list: s.other[input.guid].map((p) => ({ ...p })) };
    }
    if (name === 'nic') {
      if (input.do === 'off') s.nic = s.nic.map((p) => ({ ...p, value: '0' }));
      if (input.do === 'set') s.nic = s.nic.map((p) => ({ ...p, value: input.list.find((x) => x.key === p.key)?.value ?? p.value }));
      return { list: s.nic.map((p) => ({ ...p })) };
    }
    if (name === 'qos') {
      if (input.do === 'set') s.qos = [...input.exes];
      return { exes: [...s.qos] };
    }
    throw new Error(`nieznany skrypt ${name}`);
  };
  return { ps, s };
}

const FACTS = { build: 26200, wifiPower: 2, defender: { low: false, load: 50, full: true }, laptop: true, ramGb: 8, gpus: ['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 4060 Laptop GPU'], hagsCard: true, frameGenCard: true, nic: { guid: '{12345678-90AB-CDEF-1234-567890ABCDEF}', index: 5, kind: 'wifi', list: [{ key: '*EEE', value: '1' }], saving: [{ key: '*EEE', value: '1' }] }, gameExes: ['C:\\Gry\\Żółty Wóz\\gra.exe', 'D:\\Steam\\cs2.exe'] };

module.exports = { fakeRegistry, fakePs, createOps, FACTS };
