'use strict';

/**
 * „Test FPS” on a real Windows: a little program that really draws (scripts/frames.cs, DirectX 11 on the processor) is measured by the very same code the app
 * uses – 60 to 100 pictures a second with one stutter a second. When it fails, PresentMon is asked in other ways too and says what it saw.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const sys = require('../src/main/sys');
const { doJobs } = require('../src/main/elevated');
const { helperTools } = require('../src/main/app');

const TOOL = path.join(__dirname, '..', 'resources', 'tools', 'PresentMon.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-klatki-'));
  const exe = path.join(dir, 'Klatki-Test.exe');
  const c = await sys.run(path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/platform:x64', `/out:${exe}`, '/r:System.Windows.Forms.dll', path.join(__dirname, 'frames.cs')], { full: true });
  if (!fs.existsSync(exe)) throw new Error(c.out + c.err);
  const game = spawn(exe, ['60'], { stdio: 'ignore' });
  await sleep(2500);
  const [a] = await doJobs([{ do: 'measure', exe: 'Klatki-Test.exe', delay: 1, seconds: 8 }], helperTools({ tool: TOOL }));
  console.log(JSON.stringify(a).slice(0, 700));
  const r = a.result;
  const ok = r && r.avg > 40 && r.avg < 110 && r.seconds >= 6 && r.low1 < r.avg && r.stutters >= 4;
  if (!ok) {
    const tries = {
      'jak w aplikacji': ['--process_name', 'Klatki-Test.exe', '--output_file', path.join(dir, '1.csv'), '--delay', '1', '--timed', '4', '--terminate_after_timed', '--no_console_stats', '--stop_existing_session'],
      'bez zwłoki': ['--process_name', 'Klatki-Test.exe', '--output_file', path.join(dir, '2.csv'), '--timed', '4', '--terminate_after_timed', '--no_console_stats', '--stop_existing_session'],
      'po numerze': ['--process_id', String(game.pid), '--output_file', path.join(dir, '3.csv'), '--timed', '4', '--terminate_after_timed', '--no_console_stats', '--stop_existing_session'],
      wszystko: ['--output_stdout', '--timed', '4', '--terminate_after_timed', '--stop_existing_session'],
      'bez ekranu': ['--output_stdout', '--no_track_display', '--no_track_input', '--timed', '4', '--terminate_after_timed', '--stop_existing_session'],
      'bez GPU i ekranu': ['--output_stdout', '--no_track_gpu', '--no_track_display', '--no_track_input', '--timed', '4', '--terminate_after_timed', '--stop_existing_session'],
    };
    for (const [name, args] of Object.entries(tries)) {
      const t = await sys.run(TOOL, args, { full: true, timeout: 30_000 });
      const lines = t.out.split(/\r?\n/);
      console.log(`\n── ${name}: kod ${t.code}, linii ${lines.length}, pliki: ${fs.readdirSync(dir).filter((f) => /csv/.test(f)).join(', ')}`);
      console.log(lines.slice(0, 5).join('\n').slice(0, 900), '\nERR', t.err.slice(0, 600));
    }
  }
  game.kill();
  console.log(ok ? `\nPOLICZONE DOBRZE: ${r.avg} FPS, najgorszy 1% ${r.low1}, przycięcia ${r.stutters}` : '\nNIE POLICZYŁ');
  process.exit(ok ? 0 : 1);
})().catch((err) => {
  console.error(err.stack);
  process.exit(1);
});
