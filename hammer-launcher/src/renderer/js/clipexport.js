'use strict';

/**
 * „Montaż” – makes the finished film: unpacks the clip picture by picture (WebCodecs), draws each one (clippaint.js), packs it again as H.264
 * and hands it over in pieces (mp4.js). Only a handful of pictures is ever open at once, whatever the length; what is kept is the packed film
 * itself – about as big as the file that comes out.
 *
 *   source(api, file, size) → { film (mp4read.js), read, feed }
 *   sound(source, { signal }) → { rate, left, right, start } | null      the clip's own sound, unpacked (also for the wave under the timeline)
 *   music(bytes, seconds?) → { rate, left, right, loops, buffer }       a loop of ours or the player's file
 *   able(W, H, fps, hears) → { video: config | null, audio: config | null }   what this computer can pack
 *   film({ project, source, sound, music, write, onProgress, signal }) → { seconds, width, height, fps, frames, bytes, sound }
 */
(() => {
  const M = window.HS_CLIPMATH;
  const MP4 = window.HS_MP4;
  const READ = window.HS_MP4READ;
  const PAINT = window.HS_CLIPPAINT;
  const CODECS = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033']; // high, main, baseline
  const RATE = 48_000;
  const OPEN = 8; // packed pictures given to the unpacker ahead
  const HELD = 5; // unpacked ones waiting to be drawn (a graphics card has only a few places for them)
  const QUEUE = 4; // drawn ones waiting to be packed
  const PIECE = 1024 * 1024;
  /** How long our own loops are – without the few samples a packed file adds, so they go round without a gap. */
  const LOOP_SECONDS = { kuznia: 658286 / 48000, neon: 822857 / 48000, luz: 548571 / 48000 };

  const stopped = () => Object.assign(new Error('Przerwano.'), { name: 'AbortError' });

  async function source(api, file, size) {
    const read = (offset, length) => api.read(file, offset, length);
    const film = await READ.open(read, size);
    return { film, read, size };
  }

  /** A little bell: wait() until somebody ring()s. */
  function bell() {
    let ring = () => {};
    let next = new Promise((ok) => (ring = ok));
    return {
      ring() {
        const r = ring;
        next = new Promise((ok) => (ring = ok));
        r();
      },
      wait: () => next,
    };
  }

  async function sound({ film, read, size }, { signal = null } = {}) {
    const t = film.audio;
    if (!t || typeof AudioDecoder === 'undefined') return null;
    const config = { codec: t.codec, sampleRate: t.rate, numberOfChannels: Math.max(1, t.channels), description: t.description };
    if (!(await AudioDecoder.isConfigSupported(config).catch(() => null))?.supported) return null;
    const start = t.samples[0].at / 1e6;
    let rate = 0;
    let left = null;
    let right = null;
    let at = 0;
    let failed = null;
    const b = bell();
    const decoder = new AudioDecoder({
      output(data) {
        const n = data.numberOfFrames;
        if (!left) {
          rate = data.sampleRate;
          const all = Math.ceil((film.duration + 2) * rate) + n;
          left = new Float32Array(all);
          right = data.numberOfChannels > 1 ? new Float32Array(all) : left;
        }
        const want = Math.round((data.timestamp / 1e6 - start) * rate);
        if (Math.abs(want - at) > rate / 20) at = Math.max(0, want); // (a hole in the recording: what comes after it stays where it was heard)
        const room = Math.min(n, left.length - at);
        if (room > 0) {
          data.copyTo(left.subarray(at, at + room), { planeIndex: 0, frameCount: room, format: 'f32-planar' });
          if (right !== left) data.copyTo(right.subarray(at, at + room), { planeIndex: 1, frameCount: room, format: 'f32-planar' });
          at += room;
        }
        data.close();
      },
      error: (err) => ((failed = err), b.ring()),
    });
    decoder.ondequeue = () => b.ring();
    try {
      decoder.configure(config);
      const feed = READ.feeder(read, size, t.samples);
      for (let i = 0; i < t.samples.length && !failed; i += 1) {
        if (signal?.aborted) throw stopped();
        decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: t.samples[i].at, data: await feed(i) }));
        while (decoder.decodeQueueSize > 64 && !failed) await b.wait();
      }
      if (!failed) await decoder.flush();
    } catch (err) {
      if (err.name === 'AbortError' && signal?.aborted) throw err;
      if (!left) return null; // a sound nobody here can unpack: the picture is there all the same
    } finally {
      if (decoder.state !== 'closed') decoder.close();
    }
    if (!left) return null;
    const both = right === left;
    left = left.subarray(0, at);
    return { rate, left, right: both ? left : right.subarray(0, at), start };
  }

  async function music(bytes, loop = null) {
    // (its own copy: unpacking takes the bytes away)
    const buffer = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes.slice().buffer).catch(() => null);
    if (!buffer?.length) throw new Error('Tego pliku z muzyką nie da się odtworzyć. Wybierz inny – najlepiej MP3.');
    const n = loop && LOOP_SECONDS[loop] ? Math.min(buffer.length, Math.round(LOOP_SECONDS[loop] * RATE)) : buffer.length;
    const left = buffer.getChannelData(0).subarray(0, n);
    return { rate: RATE, left, right: buffer.numberOfChannels > 1 ? buffer.getChannelData(1).subarray(0, n) : left, loops: Boolean(loop), buffer, seconds: n / RATE };
  }

  async function able(width, height, fps, hears = true) {
    let video = null;
    if (typeof VideoEncoder !== 'undefined') {
      for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
        for (const codec of CODECS) {
          const c = { codec, width, height, bitrate: M.bitrate(width, height, fps), framerate: fps, hardwareAcceleration, latencyMode: 'quality', avc: { format: 'avc' } };
          if (!video && (await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported) video = c;
        }
      }
    }
    const a = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 160_000 };
    const audio = hears && typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(a).catch(() => null))?.supported ? a : null;
    return { video, audio };
  }

  /** The names WebCodecs gives the colours, as the numbers an MP4 writes. */
  const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6 };
  const TRANSFER = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
  const MATRIX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
  const colorOf = (c) => ({ primaries: PRIMARIES[c?.primaries] ?? 1, transfer: TRANSFER[c?.transfer] ?? 1, matrix: MATRIX[c?.matrix] ?? 1, full: c?.fullRange === true });

  const copy = (chunk) => {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    return data;
  };

  /**
   * The clip's pictures in the order they are shown, from the second `from` to the second `to` – asked for one at a time: next() → VideoFrame |
   * null. Whoever takes one closes it.
   */
  function pictures({ film, read, size }, from, to) {
    const { samples, codec, description, width, height } = film.video;
    let first = 0;
    samples.forEach((s, i) => s.key && s.at <= from * 1e6 + 1 && s.at >= samples[first].at && (first = i));
    let last = first;
    samples.forEach((s, i) => i > last && s.at < to * 1e6 && (last = i));
    const feed = READ.feeder(read, size, samples);
    const waiting = [];
    const b = bell();
    let failed = null;
    let over = false;
    let n = first;
    let feeding = false;
    const decoder = new VideoDecoder({ output: (f) => (waiting.push(f), b.ring()), error: (err) => ((failed = err), b.ring()) });
    decoder.ondequeue = () => b.ring();
    decoder.configure({ codec, description, codedWidth: width, codedHeight: height, optimizeForLatency: false });
    async function push() {
      if (feeding || over) return;
      feeding = true;
      try {
        while (n <= last && decoder.state === 'configured' && decoder.decodeQueueSize < OPEN && waiting.length < HELD) {
          const s = samples[n];
          const data = await feed(n);
          if (decoder.state !== 'configured') return;
          decoder.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.at, data }));
          n += 1;
        }
        if (n > last && !over && decoder.state === 'configured') {
          over = true;
          decoder.flush().then(() => ((over = 'all'), b.ring()), () => ((over = 'all'), b.ring()));
        }
      } catch (err) {
        failed = err;
        b.ring();
      } finally {
        feeding = false;
      }
    }
    return {
      async next(signal) {
        for (;;) {
          if (failed) throw new Error('Tego klipu nie da się rozpakować do końca – plik jest uszkodzony.', { cause: failed });
          if (signal?.aborted) throw stopped();
          const wait = b.wait();
          push();
          if (waiting.length) return waiting.shift();
          if (over === 'all') return null;
          await wait;
        }
      },
      close() {
        for (const f of waiting.splice(0)) f.close();
        if (decoder.state !== 'closed') decoder.close();
      },
    };
  }

  /** The finished sound, packed as AAC. */
  async function packSound(config, { list, project, clip, song, signal }) {
    const all = Math.ceil(M.total(list) * RATE);
    const chunks = [];
    let description = null;
    let failed = null;
    const b = bell();
    const encoder = new AudioEncoder({
      output(chunk, meta) {
        if (meta?.decoderConfig?.description) description = new Uint8Array(meta.decoderConfig.description).slice();
        chunks.push({ data: copy(chunk), at: chunk.timestamp });
      },
      error: (err) => ((failed = err), b.ring()),
    });
    encoder.ondequeue = () => b.ring();
    try {
      encoder.configure(config);
      const n = 4800;
      const planes = new Float32Array(n * 2);
      for (let at = 0; at < all && !failed; at += n) {
        if (signal?.aborted) throw stopped();
        const count = Math.min(n, all - at);
        M.mix({ list, project, clip, music: song, rate: RATE, first: at, n: count, left: planes.subarray(0, count), right: planes.subarray(count, count * 2) });
        const data = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: count, numberOfChannels: 2, timestamp: Math.round((at / RATE) * 1e6), data: planes.subarray(0, count * 2) });
        encoder.encode(data);
        data.close();
        while (encoder.encodeQueueSize > 32 && !failed) await b.wait();
      }
      if (failed) throw failed;
      await encoder.flush();
      if (failed) throw failed;
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
    if (!description || !chunks.length) throw new Error('AAC');
    const from = chunks[0].at;
    return { rate: RATE, channels: 2, description, chunks: chunks.map((c) => ({ ...c, at: Math.max(0, c.at - from) })) };
  }

  async function film({ project, source: src, sound: clip = null, music: song = null, write, onProgress = () => {}, signal = null }) {
    const v = src.film.video;
    const across = v.turned % 180 !== 0;
    const [width, height] = across ? [v.height, v.width] : [v.width, v.height];
    const list = M.stretches(project);
    const seconds = M.total(list);
    const fps = READ.pace(v.samples);
    const { width: W, height: H } = M.outSize(project.format, width, height);
    const hears = Boolean((clip && project.clip > 0) || (song && project.music?.volume > 0));
    const can = await able(W, H, fps, hears);
    if (!can.video) throw new Error('Ten komputer nie umie zapisywać filmów H.264, więc montażu nie da się tu zapisać. Pomaga nowszy sterownik karty graficznej.');
    await PAINT.ready(project);
    if (signal?.aborted) throw stopped();

    const audio = hears && can.audio ? await packSound(can.audio, { list, project, clip, song, signal }) : null;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d', { alpha: false });
    let turned = null; // a phone's film lies on its side in the file
    if (v.turned) {
      turned = document.createElement('canvas');
      [turned.width, turned.height] = [width, height];
    }
    const upright = (frame) => {
      if (!turned) return frame;
      const t = turned.getContext('2d');
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.translate(width / 2, height / 2);
      t.rotate((v.turned * Math.PI) / 180);
      t.drawImage(frame, -v.width / 2, -v.height / 2, v.width, v.height);
      return turned;
    };

    const chunks = [];
    let description = null;
    let color = null;
    let failed = null;
    const b = bell();
    const encoder = new VideoEncoder({
      output(chunk, meta) {
        if (meta?.decoderConfig?.description) {
          description = new Uint8Array(meta.decoderConfig.description).slice();
          color = colorOf(meta.decoderConfig.colorSpace);
        }
        chunks.push({ data: copy(chunk), at: chunk.timestamp, key: chunk.type === 'key' });
      },
      error: (err) => ((failed = err), b.ring()),
    });
    encoder.ondequeue = () => b.ring();
    const shown = pictures(src, project.from, project.to);
    let now = null;
    let next = null;
    const frames = Math.max(1, Math.round(seconds * fps));
    try {
      encoder.configure(can.video);
      now = await shown.next(signal);
      next = now && (await shown.next(signal));
      if (!now) throw new Error('W tym klipie nie ma obrazu.');
      for (let k = 0; k < frames; k += 1) {
        if (signal?.aborted) throw stopped();
        const s = M.toClip(list, k / fps);
        while (next && next.timestamp <= s * 1e6 + 1000) {
          now.close();
          now = next;
          next = await shown.next(signal);
        }
        PAINT.paint(g, upright(now), width, height, project, s, W, H);
        const picture = new VideoFrame(canvas, { timestamp: Math.round((k / fps) * 1e6), duration: Math.round(1e6 / fps), alpha: 'discard' });
        encoder.encode(picture, { keyFrame: k % (fps * 2) === 0 });
        picture.close();
        while (encoder.encodeQueueSize > QUEUE && !failed) await b.wait();
        if (failed) throw failed;
        if (k % 5 === 0) onProgress({ done: k, total: frames });
      }
      await encoder.flush();
      if (failed) throw failed;
    } catch (err) {
      if (signal?.aborted) throw stopped();
      throw failed === err ? new Error('Nie udało się zapisać obrazu filmu. Zamknij grę i inne programy, które nagrywają, i spróbuj jeszcze raz.', { cause: err }) : err;
    } finally {
      now?.close();
      next?.close();
      shown.close();
      if (encoder.state !== 'closed') encoder.close();
      canvas.width = canvas.height = 1; // (its memory goes at once)
    }

    const whole = MP4.pieces({ video: { width: W, height: H, description, color, chunks }, audio });
    let part = [whole.head];
    let held = whole.head.length;
    let bytes = 0;
    const send = async () => {
      if (signal?.aborted) throw stopped();
      const out = new Uint8Array(held);
      let at = 0;
      for (const p of part) {
        out.set(p, at);
        at += p.length;
      }
      part = [];
      held = 0;
      bytes += out.length;
      await write(out);
    };
    for (const d of whole.data) {
      part.push(d);
      held += d.length;
      if (held >= PIECE) await send();
    }
    if (held) await send();
    onProgress({ done: frames, total: frames });
    return { seconds, width: W, height: H, fps, frames, bytes, sound: Boolean(audio), hears };
  }

  window.HS_CLIPEXPORT = { source, sound, music, able, film, LOOP_SECONDS };
})();
