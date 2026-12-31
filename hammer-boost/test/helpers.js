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
  const exec = async (file, args) => {
    calls.push([file, args]);
    if (file === 'cmd.exe') {
      const key = /query "(.+)""$/.exec(args[3])[1];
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
  return { reg: createRegistry({ exec }), exec, dump, calls, put, refuse: (fn) => (refuse = fn) };
}

function fakePs(start = {}) {
  const s = { nic: [{ key: '*EEE', value: '1' }, { key: 'EnableGreenEthernet', value: '1' }, { key: 'ULPMode', value: '0' }], qos: [], live: [], ...start };
  const ps = async (name, input) => {
    if (name === 'live') return s.live.push(input.what), { ok: true };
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

const FACTS = { build: 26200, laptop: true, ramGb: 8, gpus: ['Intel(R) UHD Graphics', 'NVIDIA GeForce RTX 4060 Laptop GPU'], hagsCard: true, frameGenCard: true, nic: { guid: '{12345678-90AB-CDEF-1234-567890ABCDEF}', index: 5, kind: 'wifi', list: [{ key: '*EEE', value: '1' }], saving: [{ key: '*EEE', value: '1' }] }, gameExes: ['C:\\Gry\\Żółty Wóz\\gra.exe', 'D:\\Steam\\cs2.exe'] };

module.exports = { fakeRegistry, fakePs, createOps, FACTS };
