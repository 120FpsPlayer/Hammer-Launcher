'use strict';

/**
 * „Klipy z gry”: the hidden window that keeps the last seconds of the game (main: src/main/clips.js; the bridge: recorder-preload.js).
 *
 * The picture of the game's own window – never the whole screen – goes straight into the graphics card's H.264 encoder; only what is
 * already packed is kept, in memory, and whatever is older than the wanted seconds falls out. Nothing touches the disk until the
 * player asks; then the kept pieces go into an MP4 (js/mp4.js) without being encoded again.
 *
 *   start { source, seconds, fps, height, bitrate, sound }  → 'state' { on, width, height, hardware, sound } | 'state' { on: false, error }
 *   size  { w, h }                                         the game's picture inside its window: the window's frame is cut off
 *   save  { id, seconds }                                   → 'file' { id, bytes, seconds, width, height, sound } | 'file' { id, error }
 *   stop
 *
 * When the card cannot keep up, frames are left out here, so the game is never held back.
 */
(() => {
  const bridge = window.hammerClips;
  const CODECS = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033']; // high, main, baseline – up to 1440p60
  const KEY_US = 1_000_000; // a picture that stands on its own once a second: a clip can start there
  const QUEUE = 4; // more than this waiting for the encoder: the next picture is left out
  let rec = null;

  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const copy = (chunk) => {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    return data;
  };

  /** Times of a track in one clock for picture and sound: µs of performance.now(), by the earliest it ever arrived after being taken. */
  function clock() {
    let shift = null;
    let left = 60; // (it settles within the first second)
    return (stamp) => {
      const here = performance.now() * 1000 - stamp;
      if (shift === null || (left > 0 && here < shift)) shift = here;
      left -= 1;
      return stamp + shift;
    };
  }

  async function config(width, height, r) {
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
      for (const codec of CODECS) {
        const c = { codec, width, height, bitrate: r.bitrate, framerate: r.fps, hardwareAcceleration, latencyMode: 'realtime', avc: { format: 'avc' } };
        const ok = await VideoEncoder.isConfigSupported(c).catch(() => null);
        if (ok?.supported) return { ...c, hardware: hardwareAcceleration === 'prefer-hardware' };
      }
    }
    return null;
  }

  function fail(r, error) {
    if (rec !== r) return;
    stop();
    bridge.send('state', { on: false, error: String(error?.message ?? error).slice(0, 300) });
  }

  /** What is older than the wanted seconds goes – only whole stretches from one key picture to the next. */
  function trim(r) {
    const oldest = performance.now() * 1000 - (r.seconds + 1.5) * 1e6;
    const next = r.video.findIndex((c, i) => i > 0 && c.key);
    if (next > 0 && r.video[next].at <= oldest) {
      r.video.splice(0, next);
      const from = r.video[0].at;
      const heard = r.audio.findIndex((c) => c.at >= from - 100_000);
      if (heard > 0) r.audio.splice(0, heard);
    }
  }

  async function pictures(r, track) {
    const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 3 }).readable.getReader();
    r.readers.push(reader);
    const at = clock();
    let encoder = null;
    let size = '';
    let lastKey = -Infinity;
    let last = -Infinity;
    for (;;) {
      const { value: frame, done } = await reader.read();
      if (done || rec !== r) return void frame?.close();
      const time = at(frame.timestamp);
      if (time - last < (1e6 / r.fps) * 0.7) {
        frame.close(); // more pictures than wanted
        continue;
      }
      const part = window.HS_MP4.crop(frame.displayWidth, frame.displayHeight, r.inner);
      const now = `${frame.displayWidth}x${frame.displayHeight} ${part.width}x${part.height}`;
      if (now !== size) {
        // another size (the first picture, a resized window, full screen): one file holds one size, so it starts anew
        size = now;
        const scale = Math.min(1, r.height / part.height, (r.height * 32) / 9 / part.width);
        const [width, height] = [even(part.width * scale), even(part.height * scale)];
        const c = width >= 128 && height >= 128 ? await config(width, height, r) : null;
        if (rec !== r) return frame.close();
        if (!c) {
          frame.close();
          if (width < 128 || height < 128) {
            size = ''; // (a window that is being minimised)
            continue;
          }
          throw new Error('Ten komputer nie umie nagrywać H.264.');
        }
        if (encoder && encoder.state !== 'closed') encoder.close();
        const { hardware, ...real } = c;
        const mine = { width, height, description: null };
        r.video = [];
        r.audio = [];
        r.shape = mine;
        encoder = new VideoEncoder({
          output(chunk, meta) {
            if (rec !== r || r.shape !== mine) return;
            if (meta?.decoderConfig?.description) mine.description = new Uint8Array(meta.decoderConfig.description).slice();
            r.video.push({ data: copy(chunk), at: chunk.timestamp, key: chunk.type === 'key' });
            if (!r.told) {
              r.told = true;
              bridge.send('state', { on: true, width, height, hardware, sound: r.hears });
            }
            trim(r);
          },
          error: (e) => fail(r, e),
        });
        encoder.configure(real);
        r.encoder = encoder;
        lastKey = -Infinity;
      }
      if (encoder.encodeQueueSize > QUEUE) {
        frame.close();
        continue;
      }
      const keyFrame = time - lastKey >= KEY_US;
      if (keyFrame) lastKey = time;
      last = time;
      const mineTime = new VideoFrame(frame, part.whole ? { timestamp: Math.round(time) } : { timestamp: Math.round(time), visibleRect: { x: part.x, y: part.y, width: part.width, height: part.height } });
      encoder.encode(mineTime, { keyFrame });
      mineTime.close();
      frame.close();
    }
  }

  async function sounds(r, track) {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    r.readers.push(reader);
    const at = clock();
    let encoder = null;
    for (;;) {
      const { value: data, done } = await reader.read();
      if (done || rec !== r) return void data?.close();
      if (!encoder) {
        const c = { codec: 'mp4a.40.2', sampleRate: data.sampleRate, numberOfChannels: data.numberOfChannels, bitrate: 160_000 };
        const ok = await AudioEncoder.isConfigSupported(c).catch(() => null);
        if (!ok?.supported || rec !== r) {
          data.close();
          r.hears = false;
          return;
        }
        r.heard = { rate: data.sampleRate, channels: data.numberOfChannels, description: null };
        encoder = new AudioEncoder({
          output(chunk, meta) {
            if (rec !== r) return;
            if (meta?.decoderConfig?.description) r.heard.description = new Uint8Array(meta.decoderConfig.description).slice();
            r.audio.push({ data: copy(chunk), at: chunk.timestamp });
          },
          error: () => (r.hears = false), // the picture goes on without it
        });
        encoder.configure(c);
        r.soundEncoder = encoder;
      }
      if (encoder.state !== 'configured') return void data.close();
      const planes = new Float32Array(data.numberOfFrames * data.numberOfChannels);
      for (let c = 0; c < data.numberOfChannels; c++) data.copyTo(planes.subarray(c * data.numberOfFrames, (c + 1) * data.numberOfFrames), { planeIndex: c, format: 'f32-planar' });
      const mine = new AudioData({ format: 'f32-planar', sampleRate: data.sampleRate, numberOfFrames: data.numberOfFrames, numberOfChannels: data.numberOfChannels, timestamp: Math.round(at(data.timestamp)), data: planes });
      encoder.encode(mine);
      mine.close();
      data.close();
    }
  }

  function open({ source, fps, height }, sound) {
    return navigator.mediaDevices.getUserMedia({
      audio: sound ? { mandatory: { chromeMediaSource: 'desktop' } } : false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: source, maxFrameRate: fps, maxHeight: Math.max(height, 2160), maxWidth: 7680 } },
    });
  }

  async function start(options) {
    stop();
    const r = { ...options, video: [], audio: [], readers: [], stream: null, shape: null, heard: null, hears: Boolean(options.sound), told: false };
    rec = r;
    try {
      r.stream = await open(r, r.hears).catch((err) => {
        if (!r.hears) throw err;
        r.hears = false; // no sound card, or a system that does not give it: the picture alone
        return open(r, false);
      });
      if (rec !== r) return void r.stream.getTracks().forEach((t) => t.stop());
      const [picture] = r.stream.getVideoTracks();
      const [sound] = r.stream.getAudioTracks();
      picture.addEventListener('ended', () => fail(r, 'okno gry zniknęło'));
      if (!sound) r.hears = false;
      if (sound) sounds(r, sound).catch(() => (r.hears = false));
      await pictures(r, picture);
    } catch (err) {
      fail(r, err);
    }
  }

  async function save({ id, seconds }) {
    const r = rec;
    try {
      if (!r?.shape || !r.video.length) throw new Error('Nagrywanie jeszcze się nie zaczęło.');
      await Promise.race([Promise.all([r.encoder?.state === 'configured' && r.encoder.flush(), r.soundEncoder?.state === 'configured' && r.soundEncoder.flush()]), new Promise((ok) => setTimeout(ok, 1500))]);
      const from = performance.now() * 1000 - seconds * 1e6;
      let first = r.video.findIndex((c) => c.key);
      for (const [i, c] of r.video.entries()) if (c.key && c.at <= from) first = i;
      const video = r.video.slice(first);
      if (first < 0 || !r.shape.description || video.length < 2) throw new Error('Nagrywanie jeszcze się nie zaczęło.');
      const audio = r.hears && r.heard?.description ? { ...r.heard, chunks: r.audio.filter((c) => c.at >= video[0].at) } : null;
      const bytes = window.HS_MP4.mp4({ video: { ...r.shape, chunks: video }, audio });
      bridge.send('file', { id, bytes, seconds: Math.round((video.at(-1).at - video[0].at) / 1e5) / 10, width: r.shape.width, height: r.shape.height, sound: Boolean(audio?.chunks.length) });
    } catch (err) {
      bridge.send('file', { id, error: String(err?.message ?? err).slice(0, 300) });
    }
  }

  function stop() {
    const r = rec;
    rec = null;
    if (!r) return;
    for (const reader of r.readers) reader.cancel().catch(() => {});
    r.stream?.getTracks().forEach((t) => t.stop());
    for (const e of [r.encoder, r.soundEncoder]) if (e && e.state !== 'closed') e.close();
  }

  bridge.on('start', start);
  bridge.on('size', (inner) => rec && (rec.inner = inner));
  bridge.on('save', save);
  bridge.on('stop', stop);
  bridge.send('ready', {});
})();
