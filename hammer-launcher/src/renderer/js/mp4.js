'use strict';

/**
 * A small MP4 writer for „Klipy z gry” (recorder.js): encoded H.264 pictures and AAC sound that are already there go into one file
 * that plays everywhere – the index first, so a player starts at once and TikTok / Discord take it as it is. No re-encoding, no library.
 *
 * mp4({ video: { width, height, description (avcC), chunks }, audio: { rate, channels, description (AudioSpecificConfig), chunks } | null })
 *   → Uint8Array. A chunk: { data: Uint8Array, at (µs), key? }. Times start where the first picture stands; sound from before it is left out
 *   by the caller. The first picture must be a key frame. video.color: { primaries, transfer, matrix, full } – the numbers of H.264; without
 *   it BT.709, as the graphics card packs the pictures of a recorded window.
 * pieces(…) – the same file as { head, data: [Uint8Array], size }: „Montaż” writes a long film piece by piece instead of holding it twice.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_MP4 = make();
})(typeof self === 'undefined' ? this : self, () => {
  const SCALE = 90_000; // ticks a second of the picture's track
  const text = (s) => [...s].map((c) => c.charCodeAt(0));
  const u16 = (n) => [(n >>> 8) & 255, n & 255];
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const zeros = (n) => new Array(n).fill(0);
  const bytes = (part) => (part instanceof Uint8Array ? part : Uint8Array.from(part));

  function join(parts) {
    const all = parts.map(bytes);
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
  /** A box: its length, its four letters, what is in it. */
  const box = (type, ...parts) => {
    const inside = join(parts);
    return join([u32(inside.length + 8), text(type), inside]);
  };
  const full = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);
  const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

  /** Equal neighbours counted: [[how many, value], …] – the tables of an MP4 are written so. */
  function runs(values) {
    const out = [];
    for (const v of values) {
      if (out.length && out.at(-1)[1] === v) out.at(-1)[0] += 1;
      else out.push([1, v]);
    }
    return out;
  }

  /** One after another: how long each picture stands (the last one like the one before). */
  function lengths(chunks, scale, usual) {
    const at = chunks.map((c) => Math.round(((c.at - chunks[0].at) / 1e6) * scale));
    return at.map((t, i) => (i + 1 < at.length ? Math.max(1, at[i + 1] - t) : i ? Math.max(1, t - at[i - 1]) : usual));
  }

  const descriptor = (tag, inside) => [tag, 0x80, 0x80, 0x80, inside.length, ...inside]; // (all of ours are shorter than 128 bytes)
  function esds(config, bitrate) {
    const specific = descriptor(0x05, [...config]);
    const decoder = descriptor(0x04, [0x40, 0x15, 0, 0, 0, ...u32(bitrate), ...u32(bitrate), ...specific]);
    return full('esds', 0, 0, descriptor(0x03, [...u16(1), 0, ...decoder, ...descriptor(0x06, [2])]));
  }

  function track({ id, kind, scale, durations, chunks, offsets, entry, width = 0, height = 0, movie }) {
    const total = durations.reduce((n, d) => n + d, 0);
    const keys = chunks.map((c, i) => (c.key ? i + 1 : 0)).filter(Boolean);
    const table = box(
      'stbl',
      full('stsd', 0, 0, u32(1), entry),
      full('stts', 0, 0, u32(runs(durations).length), runs(durations).flatMap(([n, d]) => [...u32(n), ...u32(d)])),
      ...(kind === 'vide' ? [full('stss', 0, 0, u32(keys.length), keys.flatMap(u32))] : []),
      full('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1)), // every picture is a block of its own
      full('stsz', 0, 0, u32(0), u32(chunks.length), join(chunks.map((c) => u32(c.data.length)))),
      full('stco', 0, 0, u32(offsets.length), join(offsets.map(u32))),
    );
    return box(
      'trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(Math.round((total / scale) * movie)), zeros(8), u16(0), u16(0), u16(kind === 'soun' ? 0x0100 : 0), u16(0), MATRIX, u32(width * 65536), u32(height * 65536)),
      box(
        'mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(total), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), text(kind), zeros(12), text('Hammer'), [0]),
        box('minf', kind === 'vide' ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table),
      ),
    );
  }

  function pieces({ video, audio = null }) {
    if (!video?.chunks?.length || !video.chunks[0].key) throw new Error('mp4: the first picture has to be a key frame');
    const sound = audio?.chunks?.length ? audio : null;
    // picture and sound beside each other in the file, in the order they are played
    const order = [...video.chunks.map((c) => ({ c, v: true })), ...(sound ? sound.chunks.map((c) => ({ c, v: false })) : [])].sort((a, b) => a.c.at - b.c.at || Number(b.v) - Number(a.v));
    const MOVIE = 1000;
    const durations = { v: lengths(video.chunks, SCALE, SCALE / 60), a: sound ? sound.chunks.map(() => 1024) : [] };
    const { primaries = 1, transfer = 1, matrix = 1, full: whole = false } = video.color ?? {};
    const visual = box(
      'avc1',
      zeros(6), u16(1), zeros(16), u16(video.width), u16(video.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(0x18), [0xff, 0xff],
      box('avcC', video.description),
      box('colr', text('nclx'), u16(primaries), u16(transfer), u16(matrix), [whole ? 128 : 0]),
    );
    const audible = sound ? box('mp4a', zeros(6), u16(1), zeros(8), u16(sound.channels), u16(16), u32(0), u32(sound.rate * 65536), esds(sound.description, 160_000)) : null;
    // the sound may start a moment after the first picture: an empty stretch before it
    const index = (from) => {
      let at = from;
      const v = [];
      const a = [];
      for (const { c, v: isVideo } of order) {
        (isVideo ? v : a).push(at);
        at += c.data.length;
      }
      const seconds = (d, scale) => Math.round((d.reduce((n, x) => n + x, 0) / scale) * MOVIE);
      const wait = sound ? Math.max(0, Math.round((sound.chunks[0].at - video.chunks[0].at) / 1000)) : 0;
      const length = Math.max(seconds(durations.v, SCALE), sound ? wait + seconds(durations.a, sound.rate) : 0);
      let soundTrack = null;
      if (sound) {
        soundTrack = track({ id: 2, kind: 'soun', scale: sound.rate, durations: durations.a, chunks: sound.chunks, offsets: a, entry: audible, movie: MOVIE });
        if (wait > 0) {
          const edit = box('edts', full('elst', 0, 0, u32(2), u32(wait), u32(0xffffffff), u32(0x10000), u32(seconds(durations.a, sound.rate)), u32(0), u32(0x10000)));
          const head = new DataView(soundTrack.buffer, soundTrack.byteOffset).getUint32(8); // the track's header comes first, the edit after it
          soundTrack = box('trak', soundTrack.subarray(8, 8 + head), edit, soundTrack.subarray(8 + head));
        }
      }
      return box(
        'moov',
        full('mvhd', 0, 0, u32(0), u32(0), u32(MOVIE), u32(length), u32(0x10000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(3)),
        track({ id: 1, kind: 'vide', scale: SCALE, durations: durations.v, chunks: video.chunks, offsets: v, entry: visual, width: video.width, height: video.height, movie: MOVIE }),
        ...(soundTrack ? [soundTrack] : []),
      );
    };
    const type = box('ftyp', text('isom'), u32(512), text('isom'), text('iso2'), text('avc1'), text('mp41'));
    const size = index(0).length; // (the offsets change nothing about its length)
    const data = order.reduce((n, { c }) => n + c.data.length, 0);
    const start = type.length + size + 8;
    const head = join([type, index(start), u32(data + 8), text('mdat')]);
    return { head, data: order.map(({ c }) => c.data), size: head.length + data };
  }
  function mp4(film) {
    const { head, data } = pieces(film);
    return join([head, ...data]);
  }

  /**
   * The part of the window's picture that is the game: Windows gives the window with its title bar and its thin edges. inner { w, h } is
   * what the game says about itself; when that cannot be the inside of this window, the whole picture stays. Even numbers – the picture's
   * colours are kept for pairs of pixels.
   */
  function crop(width, height, inner) {
    const whole = { x: 0, y: 0, width, height, whole: true };
    const [side, top] = [width - inner?.w, height - inner?.h];
    if (!(side >= 0 && side <= 40 && top >= 0 && top <= 120) || (!side && !top)) return whole;
    const edge = side >> 1; // left, right and below alike
    const x = edge + (edge & 1);
    const above = Math.max(0, top - edge);
    const y = above + (above & 1);
    return { x, y, width: (edge + inner.w - x) & ~1, height: (above + inner.h - y) & ~1, whole: false };
  }

  return { mp4, pieces, crop, runs, lengths };
});
