'use strict';

/* „Klipy z gry” on Windows (klipy.yml): the launcher's own code starts the real game – in a window, then in full screen – and check-clips.js
   records its window. The videos are looked at with ffmpeg: a black picture, or one that never changes, is a failure. */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const L = path.join(__dirname, '..', '..', 'hammer-launcher');
const { createServices } = require(path.join(L, 'src/main/services'));
const { loadConfig } = require(path.join(L, 'src/main/config'));
const { launch } = require(path.join(L, 'node_modules/@xmcl/core'));

const MC = process.env.MC || '1.21.4';
const OUT = process.env.CLIPS_OUT || path.join(os.tmpdir(), 'klipy');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'klipy-gra-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let child = null;
let ready = false;

const services = createServices({
  root,
  config: { ...loadConfig(path.join(L, 'launcher.config.json')), server: { address: '' } },
  accounts: { launchAuth: async () => ({ id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz', accessToken: '0' }) },
  emit: (ch, p) => ch === 'game:log' && /Menu główne Hammer otwarte/.test(p.line) && (ready = true),
  clientDir: process.env.CLIENT_DIR || path.join(L, 'resources', 'hammer-client'),
  launchFn: async (o) => {
    if (process.env.MESA) for (const f of fs.readdirSync(process.env.MESA)) if (/\.dll$/i.test(f)) fs.copyFileSync(path.join(process.env.MESA, f), path.join(path.dirname(o.javaPath), f));
    child = await launch(o);
    return child;
  },
});

/** How bright the picture is (0–255, the darkest and the brightest of the frames) and how much it moves. */
function look(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-vf', 'fps=2,signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const all = (key) => [...String(r.stdout).matchAll(new RegExp(`signalstats\\.${key}=([\\d.]+)`, 'g'))].map((m) => Number(m[1]));
  return { bright: Math.max(0, ...all('YAVG')), moves: Math.max(0, ...all('YDIF').slice(1)), frames: all('YAVG').length, about: /Stream.*Video.*/.exec(r.stderr)?.[0]?.trim(), sound: /Stream.*Audio.*/.exec(r.stderr)?.[0]?.trim() ?? 'bez dźwięku' };
}

(async () => {
  let sample = true;
  if (process.env.SAMPLE) {
    // a window of our own with moving pictures, and a tone where the computer's sound would come
    const out = path.join(OUT, 'probka');
    const { MESA: _m, ...env } = process.env;
    const r = spawnSync(require(path.join(L, 'node_modules/electron')), [path.join(__dirname, 'check-clips.js')], { encoding: 'utf8', timeout: 90_000, env: { ...env, TONE: '1', KEEP_MS: '17000', CLIPS_OUT: out } });
    console.log(`${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.trim() && !/ERROR:|WARNING:|OpenH264/.test(l)).join('\n'));
    const file = fs.existsSync(path.join(out, 'ostatni.txt')) ? fs.readFileSync(path.join(out, 'ostatni.txt'), 'utf8') : null;
    const seen = file ? look(file) : null;
    const loud = file ? /max_volume: (-?[\d.]+)/.exec(spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)?.[1] : null;
    const long = file ? spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,start_time,duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout.trim().replace(/\s+/g, ' | ') : null;
    sample = Boolean(seen && seen.bright > 6 && seen.moves > 0 && loud > -40);
    console.log(`${sample ? '✅' : '❌'} próbka z dźwiękiem: ${JSON.stringify({ ...seen, loud, long })}`);
  }
  services.settings.set({ gpuPreference: false, processPriority: 'normal', memoryMb: 2560, concurrentDownloads: 24 });
  const inst = services.instances.create({ name: 'Klipy', mcVersion: MC, loader: 'fabric', optimized: false, hammerClient: true });
  const said = [];
  let ok = sample;
  for (const full of [false, true]) {
    ready = false;
    services.settings.set({ resolution: { width: 1280, height: 720, fullscreen: full } });
    await services.launch(inst.id, {});
    for (let i = 0; i < 700 && !ready && child.exitCode === null; i += 1) await sleep(300);
    await sleep(4000);
    const out = path.join(OUT, `${MC}-${full ? 'pelny-ekran' : 'okno'}`);
    const r = spawnSync(require(path.join(L, 'node_modules/electron')), [path.join(__dirname, 'check-clips.js')], { encoding: 'utf8', timeout: 150_000, env: { ...process.env, GAME_DIR: services.instances.dir(inst.id), MC, ASK: '1', ...(!full && MC !== '1.8.9' && { INNER: '1280x720' }), KEEP_MS: '12000', CLIPS_OUT: out } });
    console.log(`${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.trim() && !/ERROR:|WARNING:|OpenH264/.test(l)).join('\n'));
    const file = fs.existsSync(path.join(out, 'ostatni.txt')) ? fs.readFileSync(path.join(out, 'ostatni.txt'), 'utf8') : null;
    const seen = file ? look(file) : null;
    const good = Boolean(seen && seen.bright > 6 && seen.moves > 0);
    ok &&= good;
    said.push(`${good ? '✅' : '❌'} ${MC} ${full ? 'pełny ekran' : 'okno'}: ${JSON.stringify(seen ?? 'brak filmu')}`);
    child.kill('SIGKILL');
    for (let i = 0; i < 60 && services.games.isRunning(inst.id); i += 1) await sleep(200);
    await sleep(1500);
  }
  console.log(said.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${said.join('\n\n')}\n`);
  process.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(3);
});
