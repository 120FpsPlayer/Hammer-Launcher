'use strict';

/**
 * PNG pictures read and written without a library – what „Potato graphics” (potato.js) needs for the game's own
 * textures: every colour type and bit depth Minecraft's artists use (grey, palette, true colour, with and without
 * transparency), no interlacing. A picture this cannot read throws – the caller then leaves that texture alone.
 */

const zlib = require('node:zlib');
const { crc32 } = require('./zipstream');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const MAX_SIDE = 16384;

/** { width, height, data } – data: RGBA, 8 bits each, row by row. */
function decode(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('to nie jest obrazek PNG');
  let at = 8;
  let head = null;
  let palette = null;
  let trns = null;
  const parts = [];
  while (at + 12 <= buf.length) {
    const size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const body = buf.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') head = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], type: body[9], interlace: body[12] };
    else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') trns = body;
    else if (type === 'IDAT') parts.push(body);
    else if (type === 'IEND') break;
    at += 12 + size;
  }
  if (!head || !parts.length || !(head.type in CHANNELS) || head.interlace) throw new Error('nieobsługiwany obrazek PNG');
  const { width, height, depth, type } = head;
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE || ![1, 2, 4, 8, 16].includes(depth) || (type === 3 && !palette)) throw new Error('nieobsługiwany obrazek PNG');
  const bits = CHANNELS[type] * depth;
  const step = Math.max(1, bits >> 3); // bytes per whole pixel, for the filters
  const line = Math.ceil((width * bits) / 8);
  const raw = zlib.inflateSync(Buffer.concat(parts));
  if (raw.length < (line + 1) * height) throw new Error('uszkodzony obrazek PNG');

  // the five row filters, undone in place
  const rows = Buffer.alloc(line * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (line + 1)];
    const from = y * (line + 1) + 1;
    const to = y * line;
    for (let x = 0; x < line; x += 1) {
      const left = x >= step ? rows[to + x - step] : 0;
      const up = y ? rows[to + x - line] : 0;
      const corner = y && x >= step ? rows[to + x - line - step] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - corner);
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      rows[to + x] = raw[from + x] + add;
    }
  }

  const max = 2 ** Math.min(depth, 8) - 1;
  /** Sample n of row y, brought to 8 bits (palette indexes stay as they are). */
  const sample = (y, n) => {
    if (depth === 8) return rows[y * line + n];
    if (depth === 16) return rows[y * line + n * 2];
    const bit = n * depth;
    return (rows[y * line + (bit >> 3)] >> (8 - depth - (bit & 7))) & max;
  };
  const wide = (v) => (depth >= 8 ? v : Math.round((v * 255) / max));
  // tRNS of a picture without an alpha channel: the one colour that is see-through (compared before it is widened)
  const clear = trns && type !== 3 ? [0, 1, 2].slice(0, CHANNELS[type]).map((i) => (depth === 16 ? trns[i * 2] : trns.readUInt16BE(i * 2))) : null;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const out = (y * width + x) * 4;
      if (type === 3) {
        const i = sample(y, x);
        data[out] = palette[i * 3] ?? 0;
        data[out + 1] = palette[i * 3 + 1] ?? 0;
        data[out + 2] = palette[i * 3 + 2] ?? 0;
        data[out + 3] = trns && i < trns.length ? trns[i] : 255;
      } else if (type === 0 || type === 4) {
        const n = CHANNELS[type];
        const v = sample(y, x * n);
        data[out] = data[out + 1] = data[out + 2] = wide(v);
        data[out + 3] = type === 4 ? wide(sample(y, x * n + 1)) : clear && v === clear[0] ? 0 : 255;
      } else {
        const n = CHANNELS[type];
        const rgb = [sample(y, x * n), sample(y, x * n + 1), sample(y, x * n + 2)];
        data[out] = wide(rgb[0]);
        data[out + 1] = wide(rgb[1]);
        data[out + 2] = wide(rgb[2]);
        data[out + 3] = type === 6 ? wide(sample(y, x * n + 3)) : clear && rgb.every((v, i) => v === clear[i]) ? 0 : 255;
      }
    }
  }
  return { width, height, data };
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'latin1');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)) >>> 0, 8 + body.length);
  return out;
}

/** RGBA pixels → a PNG: with an alpha channel only when something is see-through. */
function encode({ width, height, data }) {
  let alpha = false;
  for (let i = 3; i < width * height * 4 && !alpha; i += 4) alpha = data[i] !== 255;
  const n = alpha ? 4 : 3;
  const raw = Buffer.alloc((width * n + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.copy(raw, y * (width * n + 1) + 1 + x * n, (y * width + x) * 4, (y * width + x) * 4 + n);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = alpha ? 6 : 2;
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { decode, encode };
