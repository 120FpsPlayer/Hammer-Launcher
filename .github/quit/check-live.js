'use strict';

/* A streamer's chat over the game, on Windows (the job „live” of zamykanie-gry.yml). The owner, 1 January – a friend who streams: „jak np. z Minecrafta idę
   na dc, to mi się [czat] usuwa z MC … tak, próbowałem [pełnego ekranu bez ramki], no nie działa”.

   The evening of somebody who goes live, step by step, with real clicks: the chat is popped out first (a see-through window that stays on top, as TikTok LIVE
   Studio's is – and our program here is called like it, so the launcher has to find it among everything that runs), then the game starts in full screen with
   the whole FPS set in it. Nothing is switched on by hand: the switch of 2.1.2 was tried the day before and put back (2 January: that is what that friend had
   done). A click on the game, over to another program and back, F11 twice. Then „Nigdy” – the ordinary full screen, for comparison: it hides the chat, and
   itself as soon as another program is clicked. „Zawsze” is picked right then, while the game is hidden: that is how it always is for somebody who leaves the
   game to change it in the launcher. Back through the taskbar, a click on the game, another program, back.
   FIRST=game: the other order („mam Minecrafta 1 odpalonego”) – the game runs in its ordinary full screen, the live program is opened afterwards, and the
   player is back in the game before the launcher has noticed; it has to put that right by itself within half a minute.
   After every step the screen is looked at: is the chat seen over the game? The game must not hide itself, and without a frame its window has to be one
   pixel wider than the monitor (exactly as large, a graphics driver takes it for a real full screen – and this machine has no driver to show that).

   Windows only; MC=1.21.4 FIRST=live|game SET=turbo|plain SHOTS=<folder for the pictures> node check-live.js */

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const L = path.join(__dirname, '..', '..', 'hammer-launcher');
const { createServices } = require(path.join(L, 'src/main/services'));
const { loadConfig } = require(path.join(L, 'src/main/config'));
const { onAir } = require(path.join(L, 'src/main/onair'));
const { launch } = require(path.join(L, 'node_modules/@xmcl/core'));

const MC = process.env.MC || '1.21.4';
const SET = process.env.SET || 'turbo';
const FIRST = process.env.FIRST || 'live'; // what is opened first
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'live-shots');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'live-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let child = null;
let ready = false;
let told = 0; // when the player heard that somebody goes live
const looks = []; // how long each look at the running programs took
const lines = [];

const SOURCE = String.raw`
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Forms;
class Quiet : Form { protected override bool ShowWithoutActivation { get { return true; } } }
class Live {
  [StructLayout(LayoutKind.Sequential)] struct Box { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetTopWindow(IntPtr w);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr w, uint how);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint what, UIntPtr more);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, uint x, uint y, uint data, UIntPtr more);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint m, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr w, int how);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  static Form chat, other; static int pid; static string shots;
  static IntPtr Game() { try { return pid == 0 ? IntPtr.Zero : System.Diagnostics.Process.GetProcessById(pid).MainWindowHandle; } catch { return IntPtr.Zero; } }
  static string Who(IntPtr w) { return w == IntPtr.Zero ? "none" : w == chat.Handle ? "chat" : w == other.Handle ? "other" : w == Game() ? "game" : "else"; }
  static void Pop() {
    if (chat != null) chat.Close();
    chat = new Quiet(); chat.Text = "Czat LIVE"; chat.FormBorderStyle = FormBorderStyle.None; chat.ShowInTaskbar = false; chat.StartPosition = FormStartPosition.Manual; chat.Bounds = new Rectangle(200, 200, 300, 220);
    chat.BackColor = Color.FromArgb(255, 0, 200); chat.Opacity = 0.85; chat.TopMost = true; chat.Show();
  }
  static void Click(int x, int y, bool right) {
    SetCursorPos(x, y); Thread.Sleep(60); mouse_event(right ? 8u : 2u, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(50); mouse_event(right ? 16u : 4u, 0, 0, 0, UIntPtr.Zero);
  }
  static string Shot(string name) {
    var s = Screen.PrimaryScreen.Bounds; var shot = new Bitmap(s.Width, s.Height);
    using (var g = Graphics.FromImage(shot)) g.CopyFromScreen(0, 0, 0, 0, shot.Size);
    shot.Save(System.IO.Path.Combine(shots, name + ".png"));
    var p = shot.GetPixel(350, 310); bool seen = p.R > 200 && p.G < 60 && p.B > 140;
    var game = Game(); Box b; GetWindowRect(game, out b); int style = GetWindowLong(game, -16), ex = GetWindowLong(game, -20);
    var order = new List<string>(); for (var w = GetTopWindow(IntPtr.Zero); w != IntPtr.Zero; w = GetWindow(w, 2)) { var who = Who(w); if (who != "else" && IsWindowVisible(w)) order.Add("\"" + who + "\""); }
    return "{\"chat\":" + (seen ? "true" : "false") + ",\"pixel\":\"" + p.R + " " + p.G + " " + p.B + "\",\"front\":\"" + Who(GetForegroundWindow()) + "\",\"order\":[" + string.Join(",", order.ToArray()) + "],\"game\":{\"frame\":" +
      ((style & 0xC00000) == 0xC00000 ? "true" : "false") + ",\"top\":" + ((ex & 8) != 0 ? "true" : "false") + ",\"hidden\":" + (IsIconic(game) ? "true" : "false") + ",\"box\":[" + b.l + "," + b.t + "," + (b.r - b.l) + "," + (b.b - b.t) + "]},\"screen\":[" + s.Width + "," + s.Height + "]}";
  }
  static string Do(string line) {
    var a = line.Split(' ');
    switch (a[0]) {
      case "pid": pid = int.Parse(a[1]); return "{}";
      case "pop": Pop(); return "{}";
      // (on one monitor the other program lies under the game: brought up as Alt+Tab does it – with a key of ours held, Windows lets us)
      case "other": other.Show(); other.WindowState = FormWindowState.Normal; keybd_event(0x12, 0, 0, UIntPtr.Zero); SetForegroundWindow(other.Handle); keybd_event(0x12, 0, 2, UIntPtr.Zero); Thread.Sleep(300); Click(other.Left + 250, other.Top + 300, false); return "{}";
      case "game": { var s = Screen.PrimaryScreen.Bounds; Click(s.Width / 2, 8, true); return "{}"; }
      // (its button on the taskbar: a hidden game comes back)
      case "bar": { var w = Game(); if (IsIconic(w)) ShowWindowAsync(w, 9); Thread.Sleep(300); keybd_event(0x12, 0, 0, UIntPtr.Zero); SetForegroundWindow(w); keybd_event(0x12, 0, 2, UIntPtr.Zero); return "{}"; }
      case "f11": { var w = Game(); PostMessage(w, 0x100, (IntPtr) 0x7A, (IntPtr) 0x00570001); Thread.Sleep(120); PostMessage(w, 0x101, (IntPtr) 0x7A, unchecked((IntPtr) (int) 0xC0570001)); return "{}"; }
      case "shot": return Shot(a[1]);
      default: return "{\"failed\":\"" + a[0] + "\"}";
    }
  }
  [STAThread] static void Main(string[] args) {
    SetProcessDPIAware(); shots = args[0];
    other = new Form(); other.Text = "Discord"; other.StartPosition = FormStartPosition.Manual; var s = Screen.PrimaryScreen.Bounds; other.Bounds = new Rectangle(s.Width - 620, s.Height - 560, 560, 460); other.BackColor = Color.FromArgb(40, 60, 220);
    Pop(); var h = other.Handle; var one = chat.Handle;
    var read = new Thread(delegate () {
      string line; while ((line = Console.ReadLine()) != null) { var l = line; string said = null;
        try { said = (string) other.Invoke((Func<string>) delegate { return Do(l); }); } catch (Exception e) { said = "{\"failed\":\"" + e.GetType().Name + "\"}"; }
        Console.WriteLine(said); Console.Out.Flush(); }
      Environment.Exit(0);
    }); read.IsBackground = true; read.Start();
    Application.Run();
  }
}`;

const services = createServices({
  root,
  config: { ...loadConfig(path.join(L, 'launcher.config.json')), server: { address: '' } },
  accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: '0' }) },
  onAir: async () => {
    const since = Date.now();
    const found = await onAir();
    looks.push(Date.now() - since);
    return found;
  },
  emit: (ch, p) => {
    if (ch === 'toast') console.log(`   the launcher says: ${p.text}`);
    if (ch === 'game:live') told = Date.now();
    if (ch !== 'game:log') return;
    lines.push(p.line);
    if (/Menu główne Hammer otwarte/.test(p.line)) ready = true;
  },
  clientDir: process.env.CLIENT_DIR || path.join(L, 'resources', 'hammer-client'),
  launchFn: async (o) => {
    if (process.env.MESA) for (const f of fs.readdirSync(process.env.MESA)) if (/\.dll$/i.test(f)) fs.copyFileSync(path.join(process.env.MESA, f), path.join(path.dirname(o.javaPath), f));
    child = await launch(o);
    return child;
  },
});

(async () => {
  const src = path.join(root, 'live.cs');
  const exe = path.join(root, 'TikTok LIVE Studio.exe');
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(src, SOURCE);
  const csc = path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const made = spawnSync(csc, ['/nologo', '/codepage:65001', `/out:${exe}`, '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Core.dll', src], { encoding: 'utf8' });
  if (!fs.existsSync(exe)) throw new Error(made.stdout);
  services.settings.set({ gpuPreference: false, processPriority: 'normal', memoryMb: 2560, concurrentDownloads: 24, resolution: { width: 1280, height: 720, fullscreen: true } });
  const inst = services.instances.create({ name: 'Live', mcVersion: MC, loader: 'fabric', optimized: false, hammerClient: true });
  // the switch of 2.1.2, tried yesterday and put back – in the launcher and in the game
  const yesterday = Date.now() - 86_400_000;
  services.settings.set({ borderless: { at: yesterday, on: false } });
  fs.mkdirSync(path.join(inst.dir, 'config'), { recursive: true });
  fs.writeFileSync(path.join(inst.dir, 'config', 'hammerclient.json'), JSON.stringify({ borderless: false, borderlessAt: yesterday }));
  if (SET === 'turbo') await services.boost(inst.id, { weak: true }).catch((e) => console.log(' ! the set:', e.message));

  // the live program with its chat popped out – and the eyes and hands of this test
  let ask;
  const goLive = () => {
    const helper = spawn(exe, [SHOTS], { stdio: ['pipe', 'pipe', 'inherit'] });
    const waiting = [];
    let rest = '';
    helper.stdout.on('data', (d) => {
      rest += d;
      for (let at; (at = rest.indexOf('\n')) >= 0; rest = rest.slice(at + 1)) waiting.shift()?.(JSON.parse(rest.slice(0, at)));
    });
    ask = (line) => Promise.race([new Promise((r) => (waiting.push(r), helper.stdin.write(`${line}\n`))), sleep(20_000).then(() => ({ failed: 'no answer' }))]);
    return helper;
  };
  let helper = FIRST === 'live' ? goLive() : null;
  const steps = [];
  const step = async (name, must, ...what) => {
    const front = /inny-program$/.test(name) ? 'other' : 'game';
    for (const w of what) (await ask(w), await sleep(w === 'f11' ? 3500 : 1800));
    const s = await ask(`shot ${MC}-${String(steps.length + 1)}-${name}`);
    const [wide, high] = s.screen ?? [];
    const place = must !== 'bare' || JSON.stringify(s.game?.box) === JSON.stringify([0, 0, wide + 1, high]);
    steps.push({ name, good: !must || Boolean(s.chat && s.front === front && !s.game?.hidden && place), ...s });
    console.log(`${s.chat ? 'seen    ' : 'NOT SEEN'} ${name}${s.game?.hidden ? ' (the game hid itself)' : ''}${place ? '' : ' (WRONG PLACE OR SIZE)'}${s.front === front ? '' : ` (THE TEST did not get there: in front is ${s.front})`}: ${JSON.stringify(s)}`);
  };
  const pick = async (borderless) => (services.settings.set({ borderless }), await sleep(6000)); // in the launcher, while the game runs

  await services.launch(inst.id, {});
  for (let i = 0; i < 900 && !ready && child.exitCode === null; i += 1) await sleep(300);
  await sleep(5000);
  if (FIRST === 'game') {
    // Minecraft runs in its ordinary full screen; the live program is opened now (the game hides itself), and the player is back before anybody noticed
    const since = Date.now();
    helper = goLive();
    await ask(`pid ${child.pid}`);
    await step('program-do-live-otwarty', null, 'other');
    await step('powrot-za-wczesnie', null, 'bar');
    while (!told && Date.now() - since < 70_000) await sleep(200);
    const took = Math.round(((told || Date.now()) - since) / 1000);
    steps.push({ name: 'launcher-zauwazyl', good: Boolean(told) && took <= 30, seconds: took });
    console.log(`the launcher ${told ? `noticed after ${took} s` : 'DID NOT NOTICE'}; a look takes ${looks.join(', ')} ms`);
    await sleep(5000);
  } else await ask(`pid ${child.pid}`);
  // „Tylko na live”, nothing picked by hand – and nothing clicked either: the chat is over the game by itself
  await step('live-samo', 'bare');
  await step('klik-w-gre', 'bare', 'game');
  await step('inny-program', 'bare', 'other');
  await step('powrot-do-gry', 'bare', 'game');
  await step('f11-okno', 'window', 'f11');
  await step('f11-pelny-ekran', 'bare', 'f11', 'game');
  await step('czat-odpiety-jeszcze-raz', 'bare', 'pop', 'game');
  // „Nigdy”: the ordinary full screen – what it looked like to that friend
  await pick({ on: false, never: true });
  await step('nigdy', null, 'game');
  await step('nigdy-inny-program', null, 'other');
  // „Zawsze”, picked in the launcher – the game has hidden itself
  await pick({ on: true });
  await step('zawsze-z-paska', 'bare', 'bar');
  await step('zawsze-klik', 'bare', 'game');
  await step('zawsze-inny-program', 'bare', 'other');
  await step('zawsze-powrot', 'bare', 'game');
  helper.stdin.end();
  child.kill('SIGKILL');
  const bad = steps.filter((s) => !s.good);
  if (!ready) console.log(lines.slice(-60).join('\n'));
  console.log(lines.filter((l) => /\[Hammer|hammerclient|okn[oa] gry|bez ramki/i.test(l)).slice(-25).join('\n'));
  const text = `${ready && !bad.length ? '✅' : '❌'} ${MC} ${SET}, ${FIRST === 'game' ? 'Minecraft first' : 'the live program first'}: ${ready ? (bad.length ? `wrong after: ${bad.map((s) => s.name).join(', ')}` : 'the chat is seen over the game after every step') : 'the menu did not open'}`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n\`\`\`\n${steps.map((s) => JSON.stringify(s)).join('\n')}\n\`\`\`\n`);
  process.exit(ready && !bad.length ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
