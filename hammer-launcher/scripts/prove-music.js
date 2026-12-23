'use strict';

/**
 * The whole way of „Co teraz gra” with a real player: this small Electron app plays a quiet made-up tone called
 * „Neonowa noc” with a cover, and the launcher's own code (mediasource.js → mediasession.js → nowplaying.js) has to
 * find it and write the game's file.
 *
 *   npx electron scripts/prove-music.js        Windows; CI runs it as information only – a server may have no sound card
 *   HAMMER_MEDIA_MODULES=<folder with now-playing-media> dbus-run-session xvfb-run npx electron --no-sandbox scripts/prove-music.js
 *                                              Linux (the same reader over MPRIS, no covers) – for developing only
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, nativeImage, utilityProcess } = require('electron');
const { createMediaSource } = require('../src/main/mediasource');
const { createNowPlaying, squarePicture, REQUEST, ANSWER } = require('../src/main/nowplaying');

const PAGE = `<!doctype html><meta charset="utf-8"><title>Neonowa noc</title><audio loop></audio><script>
const rate = 8000, n = rate * 30, b = new DataView(new ArrayBuffer(44 + n));
const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
s(0, 'RIFF'); b.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
b.setUint32(24, rate, true); b.setUint32(28, rate, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); s(36, 'data'); b.setUint32(40, n, true);
for (let i = 0; i < n; i++) b.setUint8(44 + i, 128 + 6 * Math.sin(i / rate * 2 * Math.PI * 220));
const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
g.fillStyle = '#ff7a1a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#7a2cff'; g.fillRect(64, 64, 128, 128);
const a = document.querySelector('audio'); a.src = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
navigator.mediaSession.metadata = new MediaMetadata({ title: 'Neonowa noc', artist: 'Hammer Beats', album: 'Kuźnia', artwork: [{ src: c.toDataURL('image/png'), sizes: '256x256', type: 'image/png' }] });
a.play().then(() => console.log('gra'), (e) => console.log('nie gra: ' + e));
</script>`;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-audio-output'); // a build machine has no sound card; the song still „plays”
app.whenReady().then(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muzyka-'));
  fs.mkdirSync(path.join(dir, 'config'));
  const page = path.join(dir, 'strona.html');
  fs.writeFileSync(page, PAGE);
  const win = new BrowserWindow({ width: 320, height: 200 });
  win.webContents.on('console-message', (e) => console.log('strona:', e.message));
  await win.loadFile(page);

  const modules = process.env.HAMMER_MEDIA_MODULES;
  const source = createMediaSource({ fork: (...a) => utilityProcess.fork(...a), ...(modules ? { env: { HAMMER_MEDIA_MODULES: modules } } : {}) });
  console.log('obsługiwane:', source.supported);
  const start = source.start;
  let raw = [];
  source.start = (h) => start({ ...h, sessions: (list, at) => { raw = list; h.sessions(list, at); } });
  const music = createNowPlaying({ source, square: (b) => squarePicture(nativeImage, b), lyrics: { find: async () => ({ state: 'none', lines: [] }) } });
  music.started('proba', dir);
  fs.writeFileSync(path.join(dir, 'config', REQUEST), JSON.stringify({ want: true, lyrics: true, at: Date.now() }));
  let answer = null;
  for (let i = 0; i < 30; i += 1) {
    await new Promise((done) => setTimeout(done, 1000));
    try {
      answer = JSON.parse(fs.readFileSync(path.join(dir, 'config', ANSWER), 'utf8'));
    } catch {
      // not written yet
    }
    if (answer?.title && (answer.cover || process.platform !== 'win32')) break;
  }
  console.log('odtwarzacze:', JSON.stringify(raw));
  console.log('gra dostała:', JSON.stringify(answer));
  console.log('pliki:', fs.readdirSync(path.join(dir, 'config')).join(', '));
  music.stop();
  fs.rmSync(dir, { recursive: true, force: true });
  app.exit(answer?.title === 'Neonowa noc' ? 0 : 1);
});
