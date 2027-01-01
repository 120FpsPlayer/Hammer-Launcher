'use strict';

/**
 * What the app asks Windows' own programs. Always the ones in System32 (never one of the same name from another folder), always
 * without a window, always with a limit of time. Values go into PowerShell through the environment (HB_IN, JSON) – never into the text of a script.
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const WIN = process.platform === 'win32';
const ROOT = process.env.SystemRoot || 'C:\\Windows';
const system = (file) => (WIN ? path.join(ROOT, 'System32', file) : file);
const POWERSHELL = path.join(ROOT, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** run('reg.exe', ['query', …]) → { code, out, err }. Never throws: a program that is not there is a code of its own. */
function run(file, args = [], { timeout = 20_000, encoding = 'utf8', env, input, full = false, verbatim = false, codepage = false } = {}) {
  if (codepage && WIN) { // their letters (ą, ł, ж) come out right only in a console of all letters
    const line = [`"${system(file)}"`, ...args.map((a) => (/^[\w/:.-]+$/.test(a) ? a : `"${a.replace(/["%]/g, '')}"`))].join(' ');
    return run('cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & ${line}"`], { timeout, env, verbatim: true });
  }
  return new Promise((resolve) => {
    const child = execFile(full ? file : system(file), args, { windowsHide: true, windowsVerbatimArguments: verbatim, timeout, encoding, maxBuffer: 32 * 1024 * 1024, env: env ? { ...process.env, ...env } : process.env }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out: String(stdout ?? ''), err: String(stderr ?? ''), missing: err?.code === 'ENOENT', timedOut: Boolean(err?.killed) }),
    );
    if (input !== undefined) child.stdin?.end(input);
  });
}

const HEAD = "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding $false;$in=$null;if($env:HB_IN){$in=ConvertFrom-Json $env:HB_IN};\n";
const scripts = new Map();
const scriptText = (name) => {
  if (!scripts.has(name)) scripts.set(name, fs.readFileSync(path.join(__dirname, '..', 'ps', `${name}.ps1`), 'utf8').replace(/^\uFEFF/, ''));
  return scripts.get(name);
};

/**
 * ps('probe', { … }) runs src/ps/probe.ps1 and gives back what it says in JSON – or throws with PowerShell's own words. The text of the
 * script is handed over as it is (nothing is written to the disk first, so nobody can change it on the way to an elevated run).
 */
async function ps(name, input = null, { timeout = 60_000 } = {}) {
  if (!WIN) throw Object.assign(new Error('To działa tylko w Windowsie.'), { code: 'PLATFORM' });
  const r = await run(POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', HEAD + scriptText(name)], { full: true, timeout, env: { HB_IN: input === null ? '' : JSON.stringify(input) } });
  const text = r.out.trim();
  if (r.code !== 0) throw Object.assign(new Error(r.timedOut ? 'Windows nie odpowiedział na czas.' : (r.err.trim().split(/\r?\n/)[0] || `PowerShell: kod ${r.code}`).slice(0, 300)), { code: r.timedOut ? 'TIMEOUT' : 'PS' });
  if (!text) return null;
  const line = text.slice(Math.min(...['{', '['].map((c) => text.indexOf(c)).filter((i) => i >= 0), text.length));
  try {
    return JSON.parse(line);
  } catch {
    throw Object.assign(new Error('Niezrozumiała odpowiedź Windowsa.'), { code: 'PS', out: text.slice(0, 400) });
  }
}

/** At most `n` of the jobs at once, the answers in the order of the list. */
async function pool(list, n, job) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await job(list[i], i);
    }
  }));
  return out;
}

let admin = null;
/** Does this very process have administrator rights? („net session” answers only to them.) */
async function isAdmin() {
  if (!WIN) return false;
  admin ??= (await run('fltmc.exe', [], { timeout: 8000 })).code === 0;
  return admin;
}

module.exports = { WIN, ROOT, POWERSHELL, system, run, ps, pool, isAdmin };
