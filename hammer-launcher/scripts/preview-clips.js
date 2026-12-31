'use strict';

/**
 * „Montaż” in the preview and the tests: the launcher's own src/main/clipedit.js behind the fake launcher's page, working on real films in a
 * folder – bytes cross as base64. Chromium on Linux packs H.264 but no AAC (Windows does): there ffmpeg stands in for the encoder, so the
 * sound is really made too; without ffmpeg the film is made without sound.
 *
 *   await exposeClips(page, { dir, projects, pick })   → { edit, clips() }      before page.goto – or on an open page
 *   sampleClip(file, { seconds, width, height, fps })  a film to work on, made by ffmpeg; false when there is no ffmpeg
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createClipEdit } = require('../src/main/clipedit');
const { listClips } = require('../src/main/clips');

const run = (args, input) => spawnSync('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
const hasFfmpeg = () => run(['-version']).status === 0;

function sampleClip(file, { seconds = 6, width = 1280, height = 720, fps = 30, b = 0 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // moving colours with a patch in two corners, and a tone that begins after a second: a cut can be heard and measured
  return run(['-f', 'lavfi', '-i', `testsrc2=s=${width}x${height}:r=${fps}:d=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:d=${seconds}`,
    '-vf', `drawbox=x=0:y=0:w=${width >> 3}:h=${height >> 2}:color=red:t=fill,drawbox=x=${width - (width >> 3)}:y=0:w=${width >> 3}:h=${height >> 2}:color=0x2040c0:t=fill,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-af', "volume='if(lt(t,1),0,1)':eval=frame", '-c:v', 'libx264', '-preset', 'veryfast', '-bf', String(b), '-g', String(fps), '-c:a', 'aac', '-ac', '2', '-b:a', '128k', file]).status === 0;
}

/** A „game” to work on: a picture of the real game with a moving camera and a rumble under it. */
function gameClip(file, picture, { seconds = 14 } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return run(['-loop', '1', '-framerate', '30', '-i', picture, '-f', 'lavfi', '-i', `anoisesrc=color=brown:amplitude=0.5:sample_rate=48000:d=${seconds},tremolo=f=0.7:d=0.9`, '-t', String(seconds),
    '-vf', "scale=2560:-2,zoompan=z='1.12+0.1*sin(on/40)':x='(iw-iw/zoom)*(0.5+0.45*sin(on/55))':y='(ih-ih/zoom)*(0.5+0.4*cos(on/47))':d=1:s=1280x720:fps=30,format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '5M', '-g', '30', '-c:a', 'aac', '-ac', '2', file]).status === 0;
}

/** Runs in the page: bytes, and an AudioEncoder that asks ffmpeg. */
function pageSide(fake) {
  const un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const en = (u) => {
    let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  };
  window.__montage = async (name, args) => {
    const res = await window.__montageCall(name, args.map((a) => (a instanceof Uint8Array ? { base64: en(a) } : a)));
    if (res.error) throw new Error(res.error);
    const { data } = res;
    return data?.base64 !== undefined ? un(data.base64) : data?.bytes?.base64 !== undefined ? { ...data, bytes: un(data.bytes.base64) } : data;
  };
  if (!fake) return;
  window.AudioEncoder = class {
    static async isConfigSupported(config) {
      return { supported: config.codec === 'mp4a.40.2' && window.__noAac !== true, config };
    }
    constructor(o) {
      Object.assign(this, { o, state: 'unconfigured', encodeQueueSize: 0, heard: [] });
    }
    configure() {
      this.state = 'configured';
    }
    encode(d) {
      const n = d.numberOfFrames;
      const [a, b, both] = [new Float32Array(n), new Float32Array(n), new Float32Array(n * 2)];
      d.copyTo(a, { planeIndex: 0 });
      d.copyTo(b, { planeIndex: 1 });
      for (let i = 0; i < n; i += 1) [both[i * 2], both[i * 2 + 1]] = [a[i], b[i]];
      this.heard.push(both);
    }
    async flush() {
      const all = new Float32Array(this.heard.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const x of this.heard.splice(0)) (all.set(x, at), (at += x.length));
      const adts = un(await window.__montageAac(en(new Uint8Array(all.buffer))));
      for (let i = 0, k = 0; i + 7 < adts.length; k += 1) {
        const size = ((adts[i + 3] & 3) << 11) | (adts[i + 4] << 3) | (adts[i + 5] >> 5);
        const data = adts.slice(i + 7, i + size);
        this.o.output({ byteLength: data.length, copyTo: (to) => to.set(data), timestamp: Math.round(((k * 1024) / 48000) * 1e6), type: 'key' }, k ? {} : { decoderConfig: { description: new Uint8Array([0x11, 0x90]).buffer } });
        i += size;
      }
    }
    close() {
      this.state = 'closed';
    }
  };
}

async function exposeClips(page, { dir, projects = path.join(dir, '.projects'), pick = async () => null } = {}) {
  const edit = createClipEdit({ folder: () => dir, dir: projects, pickFile: pick });
  const pack = (x) => (x instanceof Uint8Array ? { base64: Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('base64') } : x);
  await page.exposeFunction('__montageCall', async (name, args) => {
    try {
      const data = await edit[name === 'pick' ? 'pickMusic' : name](...args.map((a) => (a?.base64 !== undefined ? new Uint8Array(Buffer.from(a.base64, 'base64')) : a)));
      return { data: data?.bytes ? { ...data, bytes: pack(data.bytes) } : pack(data) };
    } catch (err) {
      return { error: err.message };
    }
  });
  await page.exposeFunction('__montageAac', (s) => run(['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', '160k', '-f', 'adts', '-'], Buffer.from(s, 'base64')).stdout.toString('base64'));
  await page.addInitScript(pageSide, hasFfmpeg());
  if (page.url() !== 'about:blank') await page.evaluate(pageSide, hasFfmpeg());
  return { edit, clips: () => listClips(dir) };
}

module.exports = { exposeClips, sampleClip, gameClip, hasFfmpeg };
