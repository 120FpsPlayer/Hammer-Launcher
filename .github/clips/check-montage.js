'use strict';

/**
 * „Montaż klipów” for real (klipy.yml, after check-game.js): the launcher's own code cuts, slows and turns the clip that was just recorded, lays our
 * music under it and packs it with Windows' own encoders – H.264 on the card or the processor, AAC. Run by Electron:
 *   npx electron ../.github/clips/check-montage.js        CLIP = an MP4 (default: the one named in CLIPS_OUT/ostatni.txt)
 * What comes out is looked at with ffprobe / ffmpeg: upright, as long as it should be, both tracks there, sound that can be heard.
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SRC = path.join(process.env.LAUNCHER || path.join(__dirname, '..', '..', 'hammer-launcher'), 'src');
const { createClipEdit, registerClipEdit } = require(path.join(SRC, 'main', 'clipedit'));
const clip = process.env.CLIP || fs.readFileSync(path.join(process.env.CLIPS_OUT, 'ostatni.txt'), 'utf8').trim();
const edit = createClipEdit({ folder: () => path.dirname(clip), dir: fs.mkdtempSync(path.join(os.tmpdir(), 'montaz-')) });
const out = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 });

app.whenReady().then(async () => {
  let code = 1;
  try {
    ipcMain.on('i18n:boot', (e) => (e.returnValue = { lang: 'pl', dict: null }));
    registerClipEdit((channel, fn) => ipcMain.handle(channel, async (_e, ...a) => {
      try {
        return { ok: true, data: await fn(...a) };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }), () => edit);
    // the launcher's own page: its scripts, its rules about what a page may do – only the parts of the editor are used
    const page = path.join(os.tmpdir(), `montaz-${process.pid}.html`);
    const js = (f) => `<script src="file://${path.join(SRC, 'renderer', 'js', f).replace(/\\/g, '/')}"></script>`;
    fs.writeFileSync(page, `<!doctype html><link rel="stylesheet" href="file://${path.join(SRC, 'renderer', 'clipeditor.css').replace(/\\/g, '/')}"><body>${['mp4.js', 'mp4read.js', 'clipmath.js', 'clippaint.js', 'clipexport.js'].map(js).join('')}`);
    const w = new BrowserWindow({ show: false, webPreferences: { preload: path.join(SRC, 'preload.js'), contextIsolation: true, sandbox: true } });
    await w.loadFile(page);
    const r = JSON.parse(await w.webContents.executeJavaScript(`(async () => {
      const api = window.hs.clips.montage, E = HS_CLIPEXPORT, M = HS_CLIPMATH, file = ${JSON.stringify(path.basename(clip))};
      const info = await api.open(file);
      const source = await E.source(api, file, info.size);
      const d = source.film.duration, mid = d / 2;
      const project = M.clean({ from: 0.5, to: d - 0.5, format: 'tall', fit: 'blur', parts: [{ from: mid, to: mid + 1, rate: 0.5 }], captions: [{ text: 'ZAŻÓŁĆ!', from: 0.5, to: d, size: 0.1 }], music: { loop: 'kuznia', volume: 0.7 } }, d);
      const began = performance.now();
      const sound = await E.sound(source);
      const music = await E.music((await api.music({ loop: 'kuznia' })).bytes, 'kuznia');
      const can = await E.able(1080, 1920, 30);
      const { token } = await api.start(file);
      const film = await E.film({ project, source, sound, music, write: (b) => api.write(token, b) });
      return JSON.stringify({ ...film, made: await api.done(token), ms: Math.round(performance.now() - began), video: can.video && can.video.codec + ' ' + can.video.hardwareAcceleration, aac: Boolean(can.audio), heard: Boolean(sound) });
    })()`));
    const file = path.join(path.dirname(clip), r.made.file);
    const { streams } = JSON.parse(out('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file]).stdout);
    const v = streams.find((s) => s.codec_type === 'video');
    const a = streams.find((s) => s.codec_type === 'audio');
    const loud = Number(/max_volume: (-?[\d.]+)/.exec(out('ffmpeg', ['-hide_banner', '-nostdin', '-i', file, '-af', 'volumedetect', '-vn', '-f', 'null', '-']).stderr)?.[1] ?? -99);
    console.log(JSON.stringify({ ...r, out: `${v.width}x${v.height} ${v.nb_read_frames} klatek ${v.color_space}/${v.color_range}`, dźwięk: a ? `${a.codec_name} ${a.duration} s, ${loud} dB` : 'brak' }, null, 1));
    const good = v.codec_name === 'h264' && v.height > v.width && Math.abs(Number(v.nb_read_frames) - r.frames) <= 1 && (process.env.NO_AAC || (a?.codec_name === 'aac' && Math.abs(Number(a.duration) - r.seconds) < 0.2 && loud > -25));
    console.log(good ? '✅ montaż' : '❌ montaż');
    code = good ? 0 : 1;
  } catch (err) {
    console.error('BŁĄD:', err.stack || err.message);
  }
  app.exit(code);
});
