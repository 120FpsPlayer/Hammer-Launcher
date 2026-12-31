'use strict';

/**
 * „Test FPS”: real frames of a real game, before and after. Measured by PresentMon (Intel, MIT licence), which listens to Windows' own
 * reports about frames – nothing goes into the game, so anti-cheats have nothing to say (CapFrameX and the reviews on the internet do it the
 * same way). It needs administrator rights, so it runs in the elevated helper. The program itself is only ever started with the checksum below.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');

const PRESENTMON = require('../catalog/presentmon.json'); // { version, sha256, url } – written by scripts/get-presentmon.js

/** A CSV of PresentMon 1.x or 2.x → { frames: [ms], gpu: [ms busy] } of the busiest swap chain. */
function parse(csv) {
  const lines = String(csv).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const head = (lines.shift() ?? '').split(',').map((h) => h.trim().toLowerCase());
  const col = (...names) => names.map((n) => head.indexOf(n.toLowerCase())).find((i) => i >= 0) ?? -1;
  const t = col('FrameTime', 'MsBetweenPresents', 'MsBetweenAppStart');
  const g = col('GPUBusy', 'MsGPUBusy', 'MsGPUActive', 'GPUTime');
  const chain = col('SwapChainAddress');
  if (t < 0) return { frames: [], gpu: [] };
  const by = new Map();
  for (const l of lines) {
    const c = l.split(',');
    const ms = Number(c[t]);
    if (!(ms > 0) || ms > 5000) continue;
    const id = chain < 0 ? '' : c[chain];
    if (!by.has(id)) by.set(id, { frames: [], gpu: [] });
    const e = by.get(id);
    e.frames.push(ms);
    const busy = g < 0 ? NaN : Number(c[g]);
    e.gpu.push(Number.isFinite(busy) ? busy : null);
  }
  return [...by.values()].sort((a, b) => b.frames.length - a.frames.length)[0] ?? { frames: [], gpu: [] };
}

const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** What one feels: the average, the worst 1 % and 0.1 %, and what holds the game back. graph: 120 points for the picture. */
function judge({ frames, gpu }) {
  if (frames.length < 60) return null;
  const slow = [...frames].sort((a, b) => b - a);
  const low = (share) => 1000 / avg(slow.slice(0, Math.max(1, Math.floor(frames.length * share))));
  const total = frames.reduce((a, b) => a + b, 0);
  const known = gpu.map((g, i) => [g, frames[i]]).filter(([g]) => g !== null && g > 0);
  const share = known.length > frames.length / 2 ? avg(known.map(([g, f]) => Math.min(1, g / f))) : null;
  const mid = [...frames].sort((a, b) => a - b)[frames.length >> 1];
  const step = total / 120;
  const graph = [];
  let sum = 0;
  let n = 0;
  for (const f of frames) {
    sum += f;
    n += 1;
    if (sum >= step) {
      graph.push(Math.round((1000 * n) / sum));
      sum = 0;
      n = 0;
    }
  }
  return { avg: Math.round(1000 / avg(frames)), low1: Math.round(low(0.01)), low01: Math.round(low(0.001)), frames: frames.length, seconds: Math.round(total / 1000), stutters: frames.filter((f) => f > mid * 2.5 && f > 20).length, gpuShare: share === null ? null : Math.round(share * 100), limit: share === null ? null : share > 0.9 ? 'gpu' : share < 0.75 ? 'cpu' : 'both', graph: graph.slice(0, 160) };
}

/** Runs in the elevated helper: a copy in Windows' own folder (nobody else can change it there), checked, started, deleted. */
function createMeasure({ tool, run, tmp = path.join(process.env.SystemRoot || 'C:\\Windows', 'Temp') }) {
  return async function measure({ exe, delay, seconds }) {
    const dir = path.join(tmp, `hammer-boost-${randomBytes(8).toString('hex')}`);
    fs.mkdirSync(dir);
    const file = path.join(dir, 'PresentMon.exe');
    const csv = path.join(dir, 'frames.csv');
    try {
      fs.copyFileSync(tool, file);
      if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== PRESENTMON.sha256) throw new Error('Program do pomiaru jest uszkodzony. Zainstaluj aplikację ponownie.');
      const r = await run(file, ['--process_name', exe, '--output_file', csv, '--delay', String(delay), '--timed', String(seconds), '--terminate_after_timed', '--no_console_stats', '--stop_existing_session', '--session_name', 'HammerBoost'], { full: true, timeout: (delay + seconds + 30) * 1000 });
      const names = fs.readdirSync(dir).filter((f) => /\.csv$/i.test(f));
      if (!names.length) throw new Error(r.code === 0 ? 'Gra nie narysowała ani jednej klatki.' : `Pomiar się nie udał (${(r.err || r.out).trim().split(/\r?\n/)[0]?.slice(0, 160) || r.code}).`);
      const data = parse(fs.readFileSync(path.join(dir, names[0]), 'utf8'));
      const result = judge(data);
      if (!result) throw new Error('Za mało klatek. Wróć do gry w ciągu 10 sekund i nie minimalizuj jej podczas pomiaru.');
      return { result };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

module.exports = { parse, judge, createMeasure, PRESENTMON };
