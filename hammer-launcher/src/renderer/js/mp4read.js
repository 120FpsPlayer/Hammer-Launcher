'use strict';

/**
 * The other half of mp4.js, for „Montaż” (views/clipeditor.js): reads the index of an MP4 – where every packed picture and every packed bit of
 * sound lies in the file, when it is shown – so the film can be unpacked piece by piece. The files our own writer makes, and the ordinary
 * MP4s other programs make with the same two codecs (pictures out of order, an index at the end, an edit list). A film in fragments, HEVC, AV1: said plainly.
 *
 *   open(read, size) → { video, audio | null, duration (s) }          read(offset, length) → Promise<Uint8Array>
 *     video: { codec: 'avc1.…', width, height, turned (0 | 90 | 180 | 270), description (avcC), samples }
 *     audio: { codec: 'mp4a.40.2', rate, channels, description (AudioSpecificConfig), samples }
 *     samples: [{ at (µs, when it is shown), offset, size, key }] in the order they are unpacked
 *   feeder(read, size, samples) → (n) => Promise<Uint8Array>            the bytes of sample n – read ahead in big pieces, a little of the file at a time
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_MP4READ = make();
})(typeof self === 'undefined' ? this : self, () => {
  const MAX_INDEX = 48 * 1024 * 1024; // the index of a two-hour film is a few megabytes
  const AHEAD = 2 * 1024 * 1024;
  const MOST = 2_000_000; // samples of a track – more is no film but a broken file

  const broken = () => new Error('Tego filmu nie da się wczytać – plik jest uszkodzony albo niedokończony.');
  const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const letters = (b, at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

  /** The boxes inside a piece of the file: [{ type, body: Uint8Array }]. */
  function boxes(b, from = 0, to = b.length) {
    const out = [];
    const v = view(b);
    for (let at = from; at + 8 <= to; ) {
      let size = v.getUint32(at);
      let head = 8;
      if (size === 1) {
        if (at + 16 > to) break;
        size = Number(v.getBigUint64(at + 8));
        head = 16;
      } else if (size === 0) size = to - at;
      if (size < head || at + size > to) break; // (a tail of zeros, or a box that says more than there is)
      out.push({ type: letters(b, at + 4), body: b.subarray(at + head, at + size) });
      at += size;
    }
    return out;
  }
  const find = (list, type) => list.find((x) => x.type === type)?.body ?? null;
  /** find('moov' → …): the way down through boxes in boxes. */
  const deep = (b, ...way) => way.reduce((at, type) => (at ? find(boxes(at), type) : null), b);

  /** Where the index lies – looked for from box to box, without reading what is between. */
  async function findIndex(read, size) {
    let fragments = false;
    for (let at = 0; at + 8 <= size; ) {
      const head = await read(at, Math.min(16, size - at));
      const v = view(head);
      const type = letters(head, 4);
      let length = v.getUint32(0);
      let skip = 8;
      if (length === 1 && head.length >= 16) {
        length = Number(v.getBigUint64(8));
        skip = 16;
      } else if (length === 0) length = size - at;
      if (!/^[\x20-\x7e]{4}$/.test(type) || length < skip) throw broken();
      if (type === 'moov') {
        if (length > MAX_INDEX || at + length > size) throw broken();
        return read(at + skip, length - skip);
      }
      fragments ||= type === 'moof';
      at += length;
    }
    throw fragments ? new Error('Tego rodzaju filmu montaż nie umie otworzyć – zapisz go ponownie jako zwykły MP4.') : broken();
  }

  /** [[how many, value], …] of a table (stts, ctts). */
  function pairs(b, signed = false) {
    if (!b) return [];
    const v = view(b);
    const n = Math.min(v.getUint32(4), Math.floor((b.length - 8) / 8));
    return Array.from({ length: n }, (_, i) => [v.getUint32(8 + i * 8), signed ? v.getInt32(12 + i * 8) : v.getUint32(12 + i * 8)]);
  }
  const numbers = (b, from, n, wide = false) => {
    const v = view(b);
    return Array.from({ length: n }, (_, i) => (wide ? Number(v.getBigUint64(from + i * 8)) : v.getUint32(from + i * 4)));
  };

  /** How much later a track starts than its own times say, and what of its beginning is not shown – in seconds. */
  function edits(trak, movieScale, scale) {
    const b = deep(trak, 'edts', 'elst');
    if (!b) return { wait: 0, skip: 0 };
    const v = view(b);
    const wide = b[0] === 1;
    const n = v.getUint32(4);
    let wait = 0;
    for (let i = 0, at = 8; i < n && at + (wide ? 20 : 12) <= b.length; i += 1, at += wide ? 20 : 12) {
      const length = wide ? Number(v.getBigUint64(at)) : v.getUint32(at);
      const start = wide ? Number(v.getBigInt64(at + 8)) : v.getInt32(at + 4);
      if (start >= 0) return { wait, skip: start / scale };
      wait += length / movieScale;
    }
    return { wait, skip: 0 };
  }

  function samplesOf(stbl, scale, { wait, skip }) {
    const sizes = find(stbl, 'stsz');
    const places = find(stbl, 'stco');
    const far = find(stbl, 'co64');
    const groups = find(stbl, 'stsc');
    if (!sizes || !groups || !(places || far)) throw broken();
    const count = view(sizes).getUint32(8);
    const same = view(sizes).getUint32(4);
    if (count > MOST || (!same && 12 + count * 4 > sizes.length)) throw broken();
    const chunkAt = far ? numbers(far, 8, Math.min(view(far).getUint32(4), (far.length - 8) >> 3), true) : numbers(places, 8, Math.min(view(places).getUint32(4), (places.length - 8) >> 2));
    const g = view(groups);
    const perChunk = Array.from({ length: Math.min(g.getUint32(4), Math.floor((groups.length - 8) / 12)) }, (_, i) => [g.getUint32(8 + i * 12), g.getUint32(12 + i * 12)]);
    const keys = find(stbl, 'stss');
    const key = keys ? new Set(numbers(keys, 8, Math.min(view(keys).getUint32(4), (keys.length - 8) >> 2))) : null; // (no such table: every picture stands on its own)
    const times = pairs(find(stbl, 'stts'));
    const late = pairs(find(stbl, 'ctts'), true);
    const out = [];
    const s = view(sizes);
    let [t, tLeft, l, lLeft, clock] = [0, times[0]?.[0] ?? 0, 0, late[0]?.[0] ?? 0, 0];
    for (let c = 0, group = 0; c < chunkAt.length && out.length < count; c += 1) {
      while (group + 1 < perChunk.length && perChunk[group + 1][0] <= c + 1) group += 1;
      let at = chunkAt[c];
      for (let i = 0; i < (perChunk[group]?.[1] ?? 0) && out.length < count; i += 1) {
        const n = out.length;
        const size = same || s.getUint32(12 + n * 4);
        while (tLeft === 0 && t + 1 < times.length) tLeft = times[(t += 1)][0];
        while (lLeft === 0 && l + 1 < late.length) lLeft = late[(l += 1)][0];
        out.push({ at: Math.round(((clock + (late[l]?.[1] ?? 0)) / scale - skip + wait) * 1e6), offset: at, size, key: !key || key.has(n + 1), long: ((times[t]?.[1] ?? 0) / scale) * 1e6 });
        clock += times[t]?.[1] ?? 0;
        tLeft -= 1;
        lLeft -= 1;
        at += size;
      }
    }
    if (!out.length) throw broken();
    return out;
  }

  /** The AAC settings inside an 'esds' box – tags in tags, each with a length of one to four bytes. */
  function soundConfig(b) {
    const walk = (from, to) => {
      for (let at = from; at < to; ) {
        const tag = b[at++];
        let size = 0;
        for (let i = 0; i < 4 && at < to; i += 1) {
          const x = b[at++];
          size = (size << 7) | (x & 127);
          if (!(x & 128)) break;
        }
        const end = Math.min(to, at + size);
        if (tag === 0x05) return b.slice(at, end);
        const inside = tag === 0x03 ? walk(at + 3, end) : tag === 0x04 ? walk(at + 13, end) : null;
        if (inside) return inside;
        at = end;
      }
      return null;
    };
    return b ? walk(4, b.length) : null;
  }

  const hex = (n) => n.toString(16).padStart(2, '0');
  /** Which way up a phone held it: from the first numbers of the track's matrix. */
  function turnOf(tkhd) {
    const at = tkhd[0] === 1 ? 52 : 40;
    if (tkhd.length < at + 20) return 0;
    const v = view(tkhd);
    const [a, b] = [Math.sign(v.getInt32(at)), Math.sign(v.getInt32(at + 4))];
    return b === 1 ? 90 : b === -1 ? 270 : a === -1 ? 180 : 0;
  }

  async function open(read, size) {
    const moov = await findIndex(read, size);
    const top = boxes(moov);
    const mvhd = find(top, 'mvhd');
    if (!mvhd) throw broken();
    const movieScale = view(mvhd).getUint32(mvhd[0] === 1 ? 20 : 12) || 1000;
    let video = null;
    let audio = null;
    let other = null;
    for (const { type, body: trak } of top) {
      if (type !== 'trak') continue;
      const mdia = deep(trak, 'mdia');
      const hdlr = mdia && deep(mdia, 'hdlr');
      const mdhd = mdia && deep(mdia, 'mdhd');
      const table = mdia && deep(mdia, 'minf', 'stbl');
      if (!hdlr || !mdhd || !table) continue;
      const kind = letters(hdlr, 8);
      const stbl = boxes(table);
      const scale = view(mdhd).getUint32(mdhd[0] === 1 ? 20 : 12) || 1;
      const stsd = find(stbl, 'stsd');
      const [entry] = stsd ? boxes(stsd, 8) : [];
      if (!entry) continue;
      if (kind === 'vide' && !video) {
        const e = view(entry.body);
        const config = entry.body.length > 78 ? find(boxes(entry.body, 78), 'avcC') : null;
        if (!/^avc[13]$/.test(entry.type) || !config) {
          other = entry.type;
          continue;
        }
        video = { codec: `avc1.${hex(config[1])}${hex(config[2])}${hex(config[3])}`, width: e.getUint16(24), height: e.getUint16(26), turned: turnOf(find(boxes(trak), 'tkhd') ?? new Uint8Array(4)), description: config.slice(), samples: samplesOf(stbl, scale, edits(trak, movieScale, scale)) };
      } else if (kind === 'soun' && !audio && entry.type === 'mp4a' && entry.body.length > 28) {
        const e = view(entry.body);
        const description = soundConfig(find(boxes(entry.body, e.getUint16(8) === 1 ? 44 : 28), 'esds'));
        if (!description?.length) continue;
        const profile = description[0] >> 3;
        const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
        const rate = rates[((description[0] & 7) << 1) | (description[1] >> 7)] ?? e.getUint32(24) / 65536;
        audio = { codec: `mp4a.40.${profile || 2}`, rate, channels: (description[1] >> 3) & 15 || e.getUint16(16), description, samples: samplesOf(stbl, scale, edits(trak, movieScale, scale)) };
      }
    }
    if (!video) throw new Error(other ? 'Ten film nie jest w formacie H.264 – montaż otwiera klipy z launchera i zwykłe filmy MP4 H.264.' : 'W tym pliku nie ma obrazu.');
    const end = (list) => list.reduce((n, x) => Math.max(n, x.at + x.long), 0) / 1e6;
    return { video, audio, duration: end(video.samples) };
  }

  /** The bytes of the samples, one after another: a window of the file is kept, the next one read when it is left. */
  function feeder(read, size, samples) {
    let from = 0;
    let have = new Uint8Array(0);
    let waiting = Promise.resolve();
    const get = async (n) => {
      const s = samples[n];
      if (s.offset < from || s.offset + s.size > from + have.length) {
        if (s.offset + s.size > size) throw broken();
        from = s.offset;
        have = await read(from, Math.min(size - from, Math.max(AHEAD, s.size)));
        if (have.length < s.size) throw broken();
      }
      return have.subarray(s.offset - from, s.offset - from + s.size);
    };
    return (n) => (waiting = waiting.then(() => get(n))); // (one at a time: two askers must not swap the window under each other)
  }

  /** Pictures a second as the film is meant to be: 30 or 60 (a screen recording never keeps an exact pace), slower films as they are. */
  function pace(samples) {
    const span = (samples.reduce((n, s) => Math.max(n, s.at), 0) - samples.reduce((n, s) => Math.min(n, s.at), Infinity)) / 1e6;
    const real = samples.length > 1 && span > 0 ? (samples.length - 1) / span : 30;
    return real > 40 ? 60 : real > 27 ? 30 : real > 22 ? Math.round(real) : 30;
  }

  return { open, feeder, pace, boxes };
});
