'use strict';

/* „Pełny ekran” and the windows of the other programs, on Windows (a job of zamykanie-gry.yml). The owner, 29 December: „jak
   włącza się Minecraft, to wszystkie inne aplikacje robią się małe”. A little window of ours stands on the desktop and writes
   down every change of the monitor's resolution and of its own size while the game starts – once the old way (--fullscreen on
   the game's command line), once the way the launcher does it now (a line in options.txt). Only the second must be quiet. */

const { spawnSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const L = path.join(__dirname, '..', '..', 'hammer-launcher');
const { createServices } = require(path.join(L, 'src/main/services'));
const { loadConfig } = require(path.join(L, 'src/main/config'));
const { launch } = require(path.join(L, 'node_modules/@xmcl/core'));

const MC = process.env.MC || '1.21.4';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let child = null;
let ready = false;
let old = false;
const lines = [];

const SOURCE = `
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
class Watch : Form {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)] struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; public short a, b, c, d; public int f; public int x, y, o, fo; public short g, h, i, j, k;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public short log; public int bits, w, hh, flags, hz; public int m1, m2, m3, m4, m5, m6, m7, m8;
  }
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] static extern bool EnumDisplaySettingsA(string device, int n, ref Mode m);
  string was = "";
  Watch() {
    Text = "Inny program"; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(40, 40, 900, 650);
    var t = new Timer(); t.Interval = 15; t.Tick += delegate { Look(); }; t.Start();
  }
  void Look() {
    var m = new Mode(); EnumDisplaySettingsA(null, -1, ref m);
    string now = "monitor " + m.w + "x" + m.hh + " @" + m.hz + " · window " + Width + "x" + Height;
    if (now != was) { was = now; Console.WriteLine(DateTime.Now.ToString("HH:mm:ss.fff") + " " + now); Console.Out.Flush(); }
  }
  [STAThread] static void Main() { Application.Run(new Watch()); }
}`;

const services = createServices({
  root,
  config: { ...loadConfig(path.join(L, 'launcher.config.json')), server: { address: '' } },
  accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: '0' }) },
  emit: (ch, p) => {
    if (ch !== 'game:log') return;
    lines.push(p.line);
    if (/Menu główne Hammer otwarte/.test(p.line)) ready = true;
  },
  clientDir: process.env.CLIENT_DIR || path.join(L, 'resources', 'hammer-client'),
  launchFn: async (o) => {
    if (process.env.MESA) for (const f of fs.readdirSync(process.env.MESA)) if (/\.dll$/i.test(f)) fs.copyFileSync(path.join(process.env.MESA, f), path.join(path.dirname(o.javaPath), f));
    child = await launch(old ? { ...o, resolution: { fullscreen: true } } : o);
    return child;
  },
});

(async () => {
  const src = path.join(root, 'watch.cs');
  const exe = path.join(root, 'watch.exe');
  fs.writeFileSync(src, SOURCE);
  const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const made = spawnSync(csc, ['/nologo', '/codepage:65001', `/out:${exe}`, '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', src], { encoding: 'utf8' });
  if (!fs.existsSync(exe)) throw new Error(made.stdout);
  services.settings.set({ gpuPreference: false, processPriority: 'normal', memoryMb: 2560, concurrentDownloads: 24 });
  const inst = services.instances.create({ name: 'Screen', mcVersion: MC, loader: 'fabric', optimized: false, hammerClient: true });
  const changes = {};
  for (const way of ['old', 'new']) {
    old = way === 'old';
    ready = false;
    services.settings.set({ resolution: { width: 1280, height: 720, fullscreen: !old } });
    const seen = [];
    const watch = spawn(exe, [], { stdio: ['ignore', 'pipe', 'inherit'] });
    watch.stdout.on('data', (d) => seen.push(...String(d).split(/\r?\n/).filter(Boolean)));
    await sleep(2500);
    await services.launch(inst.id, {});
    for (let i = 0; i < 700 && !ready && child.exitCode === null; i += 1) await sleep(300);
    await sleep(4000);
    const full = spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; $p = Get-Process -Id ${child.pid}; "$($p.MainWindowTitle) | screen " + [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size`], { encoding: 'utf8' });
    child.kill('SIGKILL');
    for (let i = 0; i < 60 && services.games.isRunning(inst.id); i += 1) await sleep(200);
    await sleep(1500);
    watch.kill();
    changes[way] = seen;
    console.log(`── ${way === 'old' ? 'the old way: --fullscreen' : 'now: a line in options.txt'} (menu ${ready ? 'opened' : 'DID NOT OPEN'}; ${(full.stdout || '').trim()})\n${seen.join('\n')}`);
    if (!ready) console.log(lines.slice(-60).join('\n'));
  }
  const ok = ready && changes.new.length === 1;
  const text = `${ok ? '✅' : '❌'} ${MC} „Pełny ekran”: before ${changes.old.length - 1} changes of the monitor or of another program's window, now ${changes.new.length - 1}`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n\`\`\`\n${changes.old.join('\n')}\n--\n${changes.new.join('\n')}\n\`\`\`\n`);
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
