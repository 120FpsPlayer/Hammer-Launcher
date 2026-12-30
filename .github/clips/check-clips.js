'use strict';

/**
 * „Klipy z gry” for real: the launcher's own code (src/main/clips.js, recorder.js, renderer/js/recorder.js) records a window with moving
 * pictures and a tone, the „game” asks for a clip with its file, and the MP4 that comes out is looked at with ffprobe / ffmpeg.
 * Run by Electron: npx electron ../.github/clips/check-clips.js. With GAME_DIR (an instance's folder) and MC the window of the real game that
 * runs there is recorded, and the game itself has to ask (F8, or the test's own order after KEEP_MS when ASK=1).
 */
const { app, BrowserWindow, ipcMain, desktopCapturer } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SRC = path.join(__dirname, '..', '..', 'hammer-launcher', 'src');
const { createClips, STATE, ORDER } = require(path.join(SRC, 'main', 'clips'));
const { createRecorder } = require(path.join(SRC, 'main', 'recorder'));
const OUT = process.env.CLIPS_OUT || path.join(os.tmpdir(), 'hammer-klipy');
const VERSION = process.env.MC || '1.21.4';
const QUALITY = process.env.QUALITY || 'normal';
const REAL = process.env.GAME_DIR || '';
const game = REAL || path.join(os.tmpdir(), `hammer-klipy-gra-${process.pid}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.env.TONE) {
  // a machine without a sound card: the recorder gets a tone where the computer's sound would come, so the AAC half is really made too
  app.on('web-contents-created', (_e, contents) => contents.on('dom-ready', () => /recorder\.html/.test(contents.getURL()) && contents.executeJavaScript(`(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (o) => {
      const stream = await real({ ...o, audio: false });
      if (!o.audio) return stream;
      const a = new AudioContext({ sampleRate: 48000 }), tone = a.createOscillator(), to = a.createMediaStreamDestination();
      tone.frequency.value = 440; tone.connect(to); tone.start();
      return new MediaStream([...stream.getVideoTracks(), ...to.stream.getAudioTracks()]);
    };
    AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }).then((r) => console.log('AAC:', r.supported), (e) => console.log('AAC:', e.message));
  })()`)));
  app.on('web-contents-created', (_e, contents) => contents.on('console-message', (e) => /^AAC/.test(e.message ?? '') && console.log(e.message)));
}

const PAGE = `<!doctype html><title>Minecraft ${VERSION}</title><body style="margin:0;background:#102030;overflow:hidden"><canvas width=1280 height=720 style="width:100vw;height:100vh"></canvas><script>
const g=document.querySelector('canvas').getContext('2d');let n=0;(function f(){n++;g.fillStyle='#204060';g.fillRect(0,0,1280,720);for(let i=0;i<24;i++){g.fillStyle='hsl('+(i*15+n)+' 90% 55%)';g.fillRect(640+Math.cos(n/30+i)*500-40,360+Math.sin(n/23+i*1.7)*280-40,80,80)}
g.fillStyle='#fff';g.font='90px sans-serif';g.fillText(String(n),60,120);requestAnimationFrame(f)})();
const a=new AudioContext(),o=a.createOscillator(),v=a.createGain();v.gain.value=.2;o.frequency.value=440;o.connect(v).connect(a.destination);o.start();</script>`;

app.whenReady().then(async () => {
  let code = 1;
  try {
    fs.mkdirSync(path.join(game, 'config'), { recursive: true });
    if (!REAL) {
      const w = new BrowserWindow({ width: 1296, height: 759, backgroundColor: '#102030' });
      w.setMenu?.(null);
      await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`);
      await wait(1500);
    }
    const recorder = createRecorder({ BrowserWindow, ipcMain, desktopCapturer, page: path.join(SRC, 'renderer', 'recorder.html'), preload: path.join(SRC, 'recorder-preload.js') });
    console.log('okna:', (await recorder.windows()).map((w) => `${w.id} „${w.name}”`).join(' | '));
    const made = [];
    const clips = createClips({ recorder, folder: () => OUT, settings: () => ({ on: true, seconds: 15, quality: QUALITY, sound: true }), onClip: (c) => made.push(c), log: (l) => console.log('·', l) });
    clips.started('gra', game, VERSION);
    // INNER=1280x720: what the game says about its picture (a Hammer Client that does not say it yet)
    const [w, h] = (process.env.INNER || '').split('x').map(Number);
    if (h) fs.writeFileSync(path.join(game, 'config', ORDER), JSON.stringify({ id: 0, why: 'key', w, h }));
    const state = () => JSON.parse(fs.readFileSync(path.join(game, 'config', STATE), 'utf8'));
    for (let i = 0; i < 100 && !state().ready; i++) await wait(200);
    if (!state().ready) throw new Error('nagrywanie się nie zaczęło');
    if (process.env.TONE) {
      // (the recorder began before its page had the tone: once more, in the same window)
      await wait(1500);
      clips.changed();
      for (let i = 0; i < 100 && !state().ready; i++) await wait(200);
    }
    const cpu = () => app.getAppMetrics().reduce((n, m) => n + m.cpu.percentCPUUsage, 0);
    cpu();
    await wait(Number(process.env.KEEP_MS || 20_000));
    console.log('procesor:', Math.round(cpu()), '%');
    if (!REAL || process.env.ASK) fs.writeFileSync(path.join(game, 'config', ORDER), JSON.stringify({ id: Date.now(), why: 'key', ...(h && { w, h }) }));
    else console.log('czekam na klawisz w grze');
    for (let i = 0; i < 300 && !made.length; i++) await wait(200);
    await wait(1500); // the note in the game
    console.log(JSON.stringify(made[0]), JSON.stringify(state().done));
    if (!made[0]?.file) throw new Error(`nie ma klipu: ${made[0]?.error}`);
    fs.writeFileSync(path.join(OUT, 'ostatni.txt'), made[0].file);
    clips.stopped('gra');
    code = 0;
  } catch (err) {
    console.error('BŁĄD:', err.stack || err.message);
  }
  if (!REAL) fs.rmSync(game, { recursive: true, force: true });
  app.exit(code);
});
