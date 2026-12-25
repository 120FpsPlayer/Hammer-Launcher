'use strict';

/**
 * Does the game close when the player quits? A real game, started by the launcher's own code with the mods of
 * „Zoptymalizuj wszystko” / „Słaby komp / laptop”, its window closed like a player does it – and how the process ends:
 * how long it takes, the exit code, what the launcher says of it. A process that stays gets its threads written down.
 *
 *   MC=1.21.4 SET=turbo|plain WITHOUT=ixeris,fastquit node check-quit.js
 *   MESA=<folder with Mesa's opengl32.dll> – Windows without a graphics card (GitHub)
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const L = path.join(__dirname, '..', '..', 'hammer-launcher');
const { createServices } = require(path.join(L, 'src/main/services'));
const { loadConfig } = require(path.join(L, 'src/main/config'));
require(path.join(L, 'src/main/proxy')).useSystemProxy();
const { launch } = require(path.join(L, 'node_modules/@xmcl/core'));

const MC = process.env.MC || '1.21.4';
const SET = process.env.SET || 'turbo';
const WITHOUT = (process.env.WITHOUT || '').split(',').filter(Boolean);
const WAIT = Number(process.env.WAIT_MS || 40_000);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quit-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log(...a);
const lines = [];
const states = [];
let child = null;
let java = null;
let ready = null;
const emit = (ch, p) => {
  if (ch === 'game:log') {
    lines.push(p.line);
    if (/Menu główne Hammer otwarte|Sound engine started|Created: \d+x\d+x\d+ minecraft:textures\/atlas\/gui/.test(p.line)) ready ??= Date.now();
    if (/Menu główne Hammer otwarte/.test(p.line)) ready = Date.now();
  }
  if (ch === 'game:state') states.push(`${p.state}${p.code == null ? '' : ` code ${p.code}`}${p.crash ? ` „${p.crash.title}”` : ''}`);
  if (ch === 'toast') say(' ! ' + p.text);
};
const services = createServices({
  root,
  config: { ...loadConfig(path.join(L, 'launcher.config.json')), server: { address: '' } },
  accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: '0' }) },
  emit,
  clientDir: path.join(L, 'resources', 'hammer-client'),
  launchFn: async (o) => {
    java = o.javaPath;
    if (process.env.MESA) for (const f of fs.readdirSync(process.env.MESA)) if (/\.dll$/i.test(f)) fs.copyFileSync(path.join(process.env.MESA, f), path.join(path.dirname(o.javaPath), f));
    child = await launch({ ...o, resolution: { width: 1000, height: 640 } });
    return child;
  },
});

const alive = () => child && child.exitCode === null && child.signalCode === null;
const run = (cmd, args, ms = 25_000) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: ms });
  return `$ ${path.basename(cmd)} ${args.join(' ')} → ${r.status ?? r.signal ?? r.error?.message}\n${r.stdout ?? ''}${r.stderr ?? ''}`;
};
function threads() {
  const jdk = Object.entries(process.env).find(([k]) => /^JAVA_HOME_21/.test(k))?.[1] ?? process.env.JAVA_HOME;
  const exe = (n) => path.join(jdk, 'bin', process.platform === 'win32' ? `${n}.exe` : n);
  say(run(exe('jstack'), ['-l', String(child.pid)]).slice(0, 40_000));
  say(run(exe('jhsdb'), ['jstack', '--mixed', '--pid', String(child.pid)], 60_000).slice(0, 60_000));
}

(async () => {
  services.settings.set({ gpuPreference: false, processPriority: 'normal', memoryMb: 2560, concurrentDownloads: 24 });
  const inst = services.instances.create({ name: 'Quit', mcVersion: MC, loader: 'fabric', optimized: false, hammerClient: true });
  const dir = services.instances.dir(inst.id);
  if (SET === 'turbo') {
    await services.boost(inst.id, { weak: true });
    if (process.env.IRIS !== '0') await services.content.install(services.instances.get(inst.id), { projectId: 'iris', type: 'mod' }).catch((e) => say(' ! iris:', e.message));
  }
  for (const f of fs.existsSync(path.join(dir, 'mods')) ? fs.readdirSync(path.join(dir, 'mods')) : []) if (WITHOUT.some((w) => f.toLowerCase().includes(w))) { fs.rmSync(path.join(dir, 'mods', f)); say(' – without', f); }
  await services.launch(inst.id);
  const t0 = Date.now();
  while (Date.now() - t0 < 300_000 && alive() && !(ready && Date.now() - ready > 9000)) await sleep(500);
  if (!alive() || !ready) {
    say(lines.slice(-60).join('\n'));
    say(`RESULT ${MC} ${SET}: the game did not open (${states.join(', ')})`);
    process.exit(2);
  }
  say(`the menu is open after ${Math.round((Date.now() - t0) / 1000)} s; mods: ${fs.readdirSync(path.join(dir, 'mods')).length}; quitting`);
  const asked = Date.now();
  if (process.platform === 'win32') say(run('taskkill', ['/PID', String(child.pid)]).trim());
  else {
    const w = spawnSync('xdotool', ['search', '--onlyvisible', '--name', 'Minecraft'], { encoding: 'utf8' }).stdout.trim().split('\n').pop();
    say(run('xdotool', ['windowquit', w]).trim());
  }
  let stopping = null;
  while (Date.now() - asked < WAIT && alive()) {
    stopping ??= lines.some((l) => /Stopping!$/.test(l)) ? Date.now() - asked : null;
    await sleep(100);
  }
  const ms = Date.now() - asked;
  const hung = alive();
  if (hung) threads();
  await sleep(1500);
  say('── last lines ──\n' + lines.slice(-14).join('\n'));
  for (const f of fs.readdirSync(dir).filter((n) => /^hs_err/.test(n))) say(fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 9000));
  const out = `RESULT ${MC} ${SET}${WITHOUT.length ? ` without ${WITHOUT.join(', ')}` : ''}: ${hung ? `STILL RUNNING ${ms} ms after quitting` : `closed after ${ms} ms, exit code ${child.exitCode}`} („Stopping!” after ${stopping} ms); the launcher: ${states.join(' → ')}`;
  say(out);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${hung || child.exitCode ? '❌' : '✅'} ${out}\n\n`);
  if (hung) child.kill('SIGKILL');
  process.exit(hung || child.exitCode !== 0 || states.some((s) => /^crashed/.test(s)) ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
