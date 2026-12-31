'use strict';

/* „Pełny ekran” and the windows of the other programs, on Windows (a job of zamykanie-gry.yml). The owner, 29 December: „jak
   włącza się Minecraft, to wszystkie inne aplikacje robią się małe”. A little window of ours stands on the desktop and writes
   down every change of the monitor's resolution and of its own size while the game starts – once the old way (--fullscreen on
   the game's command line), once the way the launcher does it now (a line in options.txt). Only the second must be quiet.

   Then „Pełny ekran bez ramki” (31 December, a streamer: „chat mi się rozwala … nie widzę go na live”): the game fills the monitor as a window
   without a frame. A small window that stays on top – as a live chat does – must be seen over it, the game must not hide itself when that
   window is clicked, and F11 must give the ordinary window back and take it away again. */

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

const SOURCE = String.raw`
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
  [StructLayout(LayoutKind.Sequential)] struct Box { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  static string Game(IntPtr w) {
    Box b; GetWindowRect(w, out b); int style = GetWindowLong(w, -16), ex = GetWindowLong(w, -20);
    return "\"frame\":" + ((style & 0xC00000) == 0xC00000 ? "true" : "false") + ",\"top\":" + ((ex & 8) != 0 ? "true" : "false") + ",\"hidden\":" + (IsIconic(w) ? "true" : "false") +
      ",\"box\":[" + b.l + "," + b.t + "," + (b.r - b.l) + "," + (b.b - b.t) + "]";
  }
  /* „chat”: a window that stays on top, right over the game – is it seen there, and does the game stay where it is when it is clicked? */
  static void Chat(IntPtr game) {
    var pink = Color.FromArgb(255, 0, 200); var f = new Form();
    f.Text = "Czat z live'a"; f.FormBorderStyle = FormBorderStyle.None; f.StartPosition = FormStartPosition.Manual; f.Bounds = new Rectangle(200, 200, 300, 220); f.BackColor = pink; f.TopMost = true;
    f.Show(); f.Activate(); SetForegroundWindow(f.Handle);
    for (int i = 0; i < 150; i++) { Application.DoEvents(); System.Threading.Thread.Sleep(20); }
    var screen = Screen.PrimaryScreen.Bounds; var shot = new Bitmap(screen.Width, screen.Height);
    using (var g = Graphics.FromImage(shot)) g.CopyFromScreen(0, 0, 0, 0, shot.Size);
    var there = shot.GetPixel(350, 310); var beside = shot.GetPixel(screen.Width - 200, screen.Height - 150);
    Console.WriteLine("{\"over\":" + (there.ToArgb() == pink.ToArgb() ? "true" : "false") + ",\"beside\":\"" + beside.R + " " + beside.G + " " + beside.B + "\"," + Game(game) + ",\"screen\":[" + screen.Width + "," + screen.Height + "]}");
    shot.Save(System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "chat.png")); f.Close();
  }
  static IntPtr Window(string id) { return System.Diagnostics.Process.GetProcessById(int.Parse(id)).MainWindowHandle; }
  [STAThread] static void Main(string[] a) {
    if (a.Length < 2) { Application.Run(new Watch()); return; }
    var game = Window(a[1]);
    if (a[0] == "chat") { Chat(game); return; }
    if (a[0] == "f11") {
      SetForegroundWindow(game); System.Threading.Thread.Sleep(300);
      PostMessage(game, 0x100, (IntPtr) 0x7A, (IntPtr) 0x00570001); System.Threading.Thread.Sleep(120); PostMessage(game, 0x101, (IntPtr) 0x7A, unchecked((IntPtr) (int) 0xC0570001));
      System.Threading.Thread.Sleep(3500);
      game = Window(a[1]); // (up to 1.12 the game closes its window and opens another one)
    }
    Console.WriteLine("{" + Game(game) + "}");
  }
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
  const ask = (what) => {
    const out = spawnSync(exe, [what, String(child.pid)], { encoding: 'utf8', timeout: 40000 });
    try {
      return JSON.parse(out.stdout);
    } catch {
      return { failed: `${out.stdout} ${out.stderr}`.trim() };
    }
  };
  const bare = {};
  for (const way of ['old', 'new', 'bare']) {
    old = way === 'old';
    ready = false;
    services.settings.set({ resolution: { width: 1280, height: 720, fullscreen: !old }, ...(way === 'bare' && { borderless: { on: true } }) });
    const seen = [];
    const watch = spawn(exe, [], { stdio: ['ignore', 'pipe', 'inherit'] });
    watch.stdout.on('data', (d) => seen.push(...String(d).split(/\r?\n/).filter(Boolean)));
    await sleep(2500);
    await services.launch(inst.id, {});
    for (let i = 0; i < 700 && !ready && child.exitCode === null; i += 1) await sleep(300);
    await sleep(4000);
    const full = spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; $p = Get-Process -Id ${child.pid}; "$($p.MainWindowTitle) | screen " + [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Size`], { encoding: 'utf8' });
    if (ready && way !== 'old') {
      // (the ordinary full screen is only looked at, to have both side by side)
      const chat = ask('chat');
      console.log(`${way}: ${JSON.stringify(chat)}`);
      if (way === 'bare') {
        Object.assign(bare, { chat, window: ask('f11'), again: ask('f11') });
        console.log(`after F11: ${JSON.stringify(bare.window)}\nafter F11 again: ${JSON.stringify(bare.again)}`);
      }
      if (process.env.SHOTS && fs.existsSync(path.join(root, 'chat.png'))) (fs.mkdirSync(process.env.SHOTS, { recursive: true }), fs.copyFileSync(path.join(root, 'chat.png'), path.join(process.env.SHOTS, `${MC}-${way}.png`)));
    }
    child.kill('SIGKILL');
    for (let i = 0; i < 60 && services.games.isRunning(inst.id); i += 1) await sleep(200);
    await sleep(1500);
    watch.kill();
    changes[way] = seen;
    console.log(`── ${{ old: 'the old way: --fullscreen', new: 'now: a line in options.txt', bare: '„Pełny ekran bez ramki”' }[way]} (menu ${ready ? 'opened' : 'DID NOT OPEN'}; ${(full.stdout || '').trim()})\n${seen.join('\n')}`);
    if (!ready) console.log(lines.slice(-60).join('\n'));
  }
  // the monitor is the game's from edge to edge (one column more is a trick against drivers), never over the chat. Whether there is a
  // frame the box says: with one it begins beyond the edge – from 26.3 on Windows still says „frame” of a window whose frame nobody sees.
  const fills = (w) => w && !w.failed && !w.top && !w.hidden && w.box[0] === 0 && w.box[1] === 0 && w.box[2] - bare.chat.screen[0] >= 0 && w.box[2] - bare.chat.screen[0] <= 1 && w.box[3] === bare.chat.screen[1];
  const framed = (w) => w && !w.failed && w.frame && w.box[2] > 0 && !fills(w) && !w.hidden;
  const seen = Boolean(bare.chat?.screen) && bare.chat.over && fills(bare.chat);
  const bareOk = seen && framed(bare.window) && fills(bare.again) && changes.bare?.length === 1;
  const ok = ready && changes.new.length === 1 && bareOk;
  const text = `${ok ? '✅' : '❌'} ${MC} „Pełny ekran”: before ${changes.old.length - 1} changes of the monitor or of another program's window, now ${changes.new.length - 1}`;
  console.log(text);
  const words = `${bareOk ? '✅' : '❌'} ${MC} „Pełny ekran bez ramki”: the chat over the game ${bare.chat?.over ? 'is seen' : 'is NOT seen'}, F11 ${framed(bare.window) && fills(bare.again) ? 'goes out and in' : 'does NOT go out and in'}, ${(changes.bare?.length ?? 1) - 1} changes of the monitor`;
  console.log(words);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n${words}\n\n\`\`\`\n${changes.old.join('\n')}\n--\n${changes.new.join('\n')}\n--\n${(changes.bare ?? []).join('\n')}\n${JSON.stringify(bare)}\n\`\`\`\n`);
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
