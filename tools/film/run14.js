'use strict';
/**
 * Real Minecraft (Fabric + Hammer Client) for filming, installed and started through the launcher's own services
 * (a copy of the repo's hammer-launcher in work/src – the repo itself is never touched).
 *
 *   node mc.js prepare                       downloads the game, Fabric, Fabric API and Hammer Client into work/mc
 *   DISPLAY=:77 node mc.js start [--world=Film] [--width=720 --height=1280] [--jvm="-Dkey=value ..."] [--clock=0.05]
 *
 * --clock=0.05: the game's clock runs 20 times slower than the real one (libfaketime is preloaded into the game's
 * process only). Everything in the game – ticks, the mod's animations, menus – is then in slow motion, and a screen
 * recording played 20 times faster is smooth even though software OpenGL draws only a few frames per second.
 *
 * Environment: MC_VERSION (default 1.21.1), OPTIMIZED=1 (the launcher adds its performance mods: Sodium, Lithium…),
 * LIBGL_ALWAYS_SOFTWARE=1 for machines without a graphics card. The game log goes to work/mc/game.log.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const FILM = process.env.FILM_LIVE || path.join(__dirname, '..', 'live'); // the prepared game instances (shared, used only under the lock)
const LAUNCHER = '/home/user/ironfront/hammer-launcher';
const CLIENT_DIR = process.env.CLIENT_DIR || '/home/user/ironfront/hammer-client/build/dist';
const ROOT = path.join(FILM, 'mc-' + (process.env.MC_VERSION || '1.21.1'));
const MC = process.env.MC_VERSION || '1.21.1';
const [, , MODE = 'prepare', ...REST] = process.argv;
const opt = (name, fallback) => (REST.find((a) => a.startsWith(`--${name}=`)) ?? `=${fallback ?? ''}`).split('=').slice(1).join('=');

const { createServices } = require(path.join(LAUNCHER, 'src', 'main', 'services'));
const { loadConfig } = require(path.join(LAUNCHER, 'src', 'main', 'config'));
const { useSystemProxy } = require(path.join(LAUNCHER, 'src', 'main', 'proxy'));
const { launch } = require(path.join(LAUNCHER, 'node_modules', '@xmcl', 'core'));
useSystemProxy();

fs.mkdirSync(ROOT, { recursive: true });
const logFile = fs.createWriteStream(path.join(ROOT, 'game.log'), { flags: 'w' });
let lastLabel = '';
const emit = (ch, p) => {
  if (ch === 'game:progress' || ch === 'task:progress') {
    const label = `${p.label ?? p.stage}`;
    if (label !== lastLabel) console.log(`   · ${label}`);
    lastLabel = label;
  }
  if (ch === 'toast') console.log(`   ! ${p.text}`);
  if (ch === 'game:log') logFile.write(`${p.line}\n`);
  if (ch === 'game:state') {
    console.log(`   state: ${p.state}${p.code != null ? ` (${p.code})` : ''}`);
    if (p.state === 'exited' || p.state === 'crashed') setTimeout(() => process.exit(p.state === 'crashed' ? 1 : 0), 300);
  }
};

const width = Number(opt('width', 720));
const height = Number(opt('height', 1280));
const extraJvm = opt('jvm', '').split(/\s+/).filter(Boolean);
const world = opt('world', '');
const server = opt('server', '');
const clock = opt('clock', '');
const FAKETIME_LIB = '/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1';

const launchFn = async (options) => {
  if (MODE === 'prepare') {
    fs.writeFileSync(path.join(ROOT, 'launch-options.json'), JSON.stringify({ ...options, accessToken: '0' }, null, 1));
    return spawn(options.javaPath, ['-version'], { stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const exec = { ...(options.extraExecOption ?? {}) };
  if (clock) exec.env = { ...(exec.env ?? process.env), LD_PRELOAD: FAKETIME_LIB, FAKETIME: `+0 x${clock}`, FAKETIME_DONT_RESET: '1' };
  return launch({ ...options, resolution: { width, height }, extraJVMArgs: [...(options.extraJVMArgs ?? []), ...extraJvm], extraExecOption: exec });
};

// A placeholder profile only to start the game for filming (the launcher itself always signs in with Microsoft).
const profile = { launchAuth: async () => ({ id: process.env.PLAYER_ID || '0123456789abcdef0123456789abcdef', name: process.env.PLAYER_NAME || 'HammerGracz', accessToken: process.env.FAKE_TOKEN || '0' }) };
const config = loadConfig(path.join(LAUNCHER, 'launcher.config.json'));
if (process.env.SHOP_API) config.shopApi = process.env.SHOP_API;
const services = createServices({ root: ROOT, config: { ...config, server: { address: '' } }, accounts: profile, emit, clientDir: CLIENT_DIR, launchFn });

async function main() {
  services.settings.set({ concurrentDownloads: 16, gpuPreference: false, processPriority: 'normal', ...(process.env.MEM_MB ? { memoryMb: Number(process.env.MEM_MB) } : {}) });
  let inst = services.instances.list().find((i) => i.name === 'Film');
  if (!inst) inst = services.instances.create({ name: 'Film', mcVersion: MC, loader: 'fabric', optimized: process.env.OPTIMIZED === '1', hammerClient: true });
  console.log(`Instancja: ${services.instances.dir(inst.id)}`);
  fs.writeFileSync(path.join(ROOT, 'instance-dir.txt'), services.instances.dir(inst.id));
  await services.launch(inst.id, server ? { server } : world ? { world } : {});
  if (MODE === 'prepare') {
    console.log('Gotowe – gra jest pobrana.');
    setTimeout(() => process.exit(0), 500);
  }
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
