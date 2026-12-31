'use strict';

/**
 * Does the game close when the player quits? A real game, started by the launcher's own code with the mods of
 * „Zoptymalizuj wszystko” / „Słaby komp / laptop”, its window closed like a player does it – and how the process ends:
 * how long it takes, the exit code, what the launcher says of it. A process that stays gets its threads written down.
 * Three times: out of a server the player is on, out of the player's own world (the game saves it first) and out of the
 * main menu. The server is a real one of „Mój serwer”, its world is the player's afterwards.
 *
 *   MC=1.21.4 SET=turbo|plain WITHOUT=ixeris,fastquit FROM=server,world,menu node check-quit.js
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
const WAIT = Number(process.env.WAIT_MS || 100_000);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quit-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (...a) => console.log(...a);
const lines = [];
const states = [];
let child = null;
const state = { ready: null, inside: null, from: null }; // since when the menu is open / the player stands in a world
const emit = (ch, p) => {
  if (ch === 'game:log') {
    lines.push(p.line);
    if (/Menu główne Hammer otwarte/.test(p.line)) state.ready ??= Date.now();
    // („Loaded 2 advancements” from 1.12, a line of chat – „HammerGracz joined the game” – before)
    // (an own world: „Loaded … advancements” is only its data – a slow machine still had the loading screen open ten seconds later)
    if (state.from === 'world' ? /logged in with entity id/.test(p.line) : /Loaded \d+ advancements|\[CHAT\]/.test(p.line)) state.inside ??= Date.now();
  }
  if (ch === 'game:state') states.push(`${p.state}${p.code == null ? '' : ` code ${p.code}`}${p.crash ? ` „${p.crash.title}”` : ''}`);
  if (ch === 'toast') say(' ! ' + p.text);
};
const services = createServices({
  root,
  config: { ...loadConfig(path.join(L, 'launcher.config.json')), server: { address: '' } },
  accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: '0' }) },
  emit,
  clientDir: process.env.CLIENT_DIR || path.join(L, 'resources', 'hammer-client'),
  launchFn: async (o) => {
    if (process.env.MESA) for (const f of fs.readdirSync(process.env.MESA)) if (/\.dll$/i.test(f)) fs.copyFileSync(path.join(process.env.MESA, f), path.join(path.dirname(o.javaPath), f));
    Object.assign(state, { ready: null, inside: null }); // (the launcher may start a game that stumbled once more by itself)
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

/**
 * What clicks the window's X on Windows: WM_SYSCOMMAND with SC_CLOSE, as a real click does (taskkill's bare WM_CLOSE never reaches a
 * game on LWJGL 2). A small program made once, before a game runs: PowerShell compiling it beside a game that eats every core took
 * longer than half a minute, and then nobody had asked the game to close at all.
 */
let closerExe = null;
function closer() {
  if (closerExe) return closerExe;
  const exe = path.join(os.tmpdir(), `hammer-close-${process.pid}.exe`);
  const cs = `using System; using System.Diagnostics; using System.Runtime.InteropServices; public class W { [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); public static void Main(string[] a) { Process p = Process.GetProcessById(int.Parse(a[0])); Console.WriteLine("window: " + p.MainWindowTitle + " " + (p.MainWindowHandle != IntPtr.Zero && PostMessage(p.MainWindowHandle, 0x0112, new IntPtr(0xF060), IntPtr.Zero))); } }`;
  const ps = `$ProgressPreference = 'SilentlyContinue'; Add-Type -TypeDefinition '${cs}' -OutputAssembly '${exe}' -OutputType ConsoleApplication`;
  const out = run('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], 180_000);
  if (!fs.existsSync(exe)) throw new Error(`the program that clicks the X was not made: ${out.split('\n').slice(1).join(' ')}`);
  return (closerExe = exe);
}

const { createHost } = require(path.join(L, 'src/main/host'));
// (1.16.4 – 1.16.5 ask Microsoft whether the account may play online and leave --server alone when it may not: the made-up
// account of this test ends in the menu there; with no connection to Microsoft – on our own machine – they do join.)
const FROM = (process.env.FROM || (/^1\.16\.[45]$/.test(MC) ? 'menu' : 'server,world,menu')).split(',');
const results = [];

/** A real server of this version for one player without a Microsoft account. → { address, world, stop } */
async function server() {
  const { ensureJava } = require(path.join(L, 'src/main/java'));
  const { createProgress } = require(path.join(L, 'src/main/progress'));
  const { createDispatcher } = require(path.join(L, 'src/main/installer'));
  const dir = path.join(root, 'hosting');
  const host = createHost({
    dir, content: services.content, modrinth: services.modrinth, versionsApi: require(path.join(L, 'src/main/versions')),
    instances: { list: () => [], get: () => null }, owner: () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' }),
    prepareJava: async (component) => (await ensureJava(services.paths, component, { dispatcher: createDispatcher(16), progress: createProgress(() => {}) })).replace(/javaw\.exe$/i, 'java.exe'),
  });
  const s = await host.create({ name: 'Test', kind: 'vanilla', mcVersion: MC, memoryMb: 1024, eula: true, seed: 'hammer', fields: { 'online-mode': false, 'white-list': false, 'view-distance': 5 } });
  await host.start(s.id);
  // (four minutes: on a busy runner two were not always enough – the server is only this test's help, moj-serwer.yml is about servers)
  for (let i = 0; i < 480 && host.get(s.id).state !== 'running' && host.get(s.id).state !== 'stopped'; i += 1) await sleep(500);
  if (host.get(s.id).state !== 'running') throw new Error(`the server did not start: ${host.get(s.id).error ?? `still „${host.get(s.id).state}” after four minutes`}\n${host.log(s.id).slice(-15).map((l) => l.line ?? l).join('\n')}`);
  return { said: () => host.log(s.id).slice(-25).map((l) => l.line ?? l).join('\n'), joined: () => host.log(s.id).some((l) => /HammerGracz joined the game/.test(l.line ?? l)), address: 'localhost:25565', world: path.join(dir, s.id, 'server', 'world'), stop: () => host.stop(s.id, { ms: 240_000 }) };
}

async function play(inst, from, opts) {
  const dir = services.instances.dir(inst.id);
  Object.assign(state, { ready: null, inside: null, from });
  child = null;
  lines.length = 0;
  states.length = 0;
  await services.launch(inst.id, { server: opts.server, world: opts.world });
  // The server runs on the same machine, and a game without a graphics card takes every processor for its pictures: on 31 December the
  // server of 26.4 let the player in only when the game was gone, four minutes later. So the game steps back a little there.
  if (from === 'server') try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* (then it is only slower) */ }
  const t0 = Date.now();
  const there = () => {
    if (from === 'server' && !state.inside && opts.joined?.()) state.inside = Date.now(); // (1.8.9 does not write the chat into its log)
    return from === 'menu' ? state.ready : state.inside;
  };
  while (Date.now() - t0 < 240_000 && alive() && !(there() && Date.now() - there() > 9000)) await sleep(300);
  if (!alive() || !there()) {
    const args = child?.spawnargs ?? [];
    say('started with', args.filter((a, i) => /^--(server|port|quickPlay)/.test(a) || /^--(server|port|quickPlay)/.test(args[i - 1] ?? '')).join(' ') || 'no server');
    say(lines.slice(-260).join('\n'));
    if (alive()) child.kill('SIGKILL');
    for (let i = 0; i < 50 && services.games.isRunning(inst.id); i += 1) await sleep(200);
    return results.push({ ok: false, text: `from the ${from}: the game did not get there (${states.join(', ')})` });
  }
  say(`there after ${Math.round((there() - t0) / 1000)} s; mods: ${fs.readdirSync(path.join(dir, 'mods')).filter((f) => f.endsWith('.jar')).length}; quitting from the ${from}`);
  // what the player just did in the world has to be on the disk afterwards: level.dat is written last
  const level = path.join(dir, 'saves', 'World', 'level.dat');
  const writtenAt = () => (fs.existsSync(level) ? fs.statSync(level).mtimeMs : 0);
  const before = writtenAt();
  let clicked = true;
  const asked = Date.now();
  if (process.platform === 'win32') {
    for (let i = 0; i < 4 && alive(); i += 1) {
      const r = spawnSync(closer(), [String(child.pid)], { encoding: 'utf8', timeout: 15_000 });
      clicked = /True/.test(r.stdout ?? '');
      say((r.stdout ?? '').trim() || `window: no answer (${r.status ?? r.signal ?? r.error?.message}) ${r.stderr ?? ''}`);
      if (clicked) break;
      await sleep(1500);
    }
  } else {
    const w = spawnSync('xdotool', ['search', '--onlyvisible', '--name', 'Minecraft'], { encoding: 'utf8' }).stdout.trim().split('\n').pop();
    say(run('python3', [path.join(__dirname, 'close-window.py'), w]).trim());
  }
  while (Date.now() - asked < WAIT && alive()) await sleep(100);
  const ms = Date.now() - asked;
  const hung = alive();
  if (hung) threads();
  await sleep(1500);
  const said = lines.some((l) => /Stopping!$/.test(l));
  const saved = from !== 'world' || writtenAt() > Math.max(before, asked - 2000);
  if (from === 'world') say(`level.dat: ${new Date(before).toISOString()} → ${new Date(writtenAt()).toISOString()}, asked to close at ${new Date(asked).toISOString()}; the log ${lines.some((l) => /All (?:dimensions|chunks) are saved|Saving chunks for level/.test(l)) ? 'says it was saved' : 'does not say it was saved'}`);
  const closed = lines.some((l) => /proces został w tle/.test(l)); // the launcher had to do it
  const ok = !hung && said && saved && !closed && child.exitCode === 0 && states.at(-1) === 'exited code 0';
  if (!ok) say('── last lines ──\n' + lines.slice(-40).join('\n'));
  for (const f of fs.readdirSync(dir).filter((n) => /^hs_err/.test(n))) say(fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 9000));
  if (hung) child.kill('SIGKILL');
  for (let i = 0; i < 50 && services.games.isRunning(inst.id); i += 1) await sleep(200);
  return results.push({ ok, text: `from the ${from}: ${hung ? `STILL RUNNING after ${ms} ms` : `closed after ${ms} ms, code ${child.exitCode}`}${said ? '' : ', never said „Stopping!”'}${saved ? '' : ', the world was not saved'}${closed ? ', the launcher had to end it' : ''}${clicked ? '' : ' (THE TEST could not click the X)'}; the launcher: ${states.join(' → ')}` });
}

(async () => {
  if (process.platform === 'win32') closer();
  services.settings.set({ gpuPreference: false, processPriority: 'normal', memoryMb: 2560, concurrentDownloads: 24 });
  const inst = services.instances.create({ name: 'Quit', mcVersion: MC, loader: 'fabric', optimized: false, hammerClient: true });
  const dir = services.instances.dir(inst.id);
  if (SET === 'turbo') {
    await services.boost(inst.id, { weak: true });
    if (process.env.IRIS !== '0') await services.content.install(services.instances.get(inst.id), { projectId: 'iris', type: 'mod' }).catch((e) => say(' ! iris:', e.message));
  }
  for (const f of fs.existsSync(path.join(dir, 'mods')) ? fs.readdirSync(path.join(dir, 'mods')) : []) if (WITHOUT.some((w) => f.toLowerCase().includes(w))) { fs.rmSync(path.join(dir, 'mods', f)); say(' – without', f); }
  // (1.8.9 on Linux: the network code of 2015 breaks its own native transport on Java 17 – Windows has none)
  if (process.platform === 'linux' && MC === '1.8.9') fs.appendFileSync(path.join(dir, 'options.txt'), 'useNativeTransport:false\n');
  let home = null;
  if (FROM.includes('server') || FROM.includes('world')) home = await server();
  if (FROM.includes('server')) await play(inst, 'server', { server: home.address, joined: home.joined });
  if (results.some((x) => !x.ok)) say('── the server ──\n' + home.said());
  if (home) {
    // (its world is copied next: while the server still saves – over a minute on a busy machine – Windows keeps the files locked)
    const t0 = Date.now();
    const closed = await home.stop();
    if (Date.now() - t0 > 20_000) say(`the server of this test took ${Math.round((Date.now() - t0) / 1000)} s to close`);
    if (!closed) throw new Error(`THE TEST's own server did not close within 4 minutes (this says nothing about the game):\n${home.said()}`);
  }
  const { supportsQuickPlay } = require(path.join(L, 'src/main/launch'));
  if (FROM.includes('world') && supportsQuickPlay(MC)) {
    fs.cpSync(home.world, path.join(dir, 'saves', 'World'), { recursive: true });
    await play(inst, 'world', { world: 'World' });
  }
  if (FROM.includes('menu')) await play(inst, 'menu', {});
  const bad = results.filter((r) => !r.ok);
  for (const r of results) say(`RESULT ${r.ok ? 'ok ' : 'BAD'} ${MC} ${SET} ${r.text}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, results.map((r) => `${r.ok ? '✅' : '❌'} ${MC} ${SET} ${r.text}\n\n`).join(''));
  process.exit(bad.length || !results.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
