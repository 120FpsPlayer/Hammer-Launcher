'use strict';

/**
 * Draws „Hammer Bot” – the buddy who plays the other half of a duo emote in the launcher's previews (Sklep, Skórka →
 * „Emotki”): a friendly robot in the launcher's own colours – dark plates, orange and gold trim, a glowing visor and
 * our hammer on the chest and on the back. A plain 64×64 Minecraft skin (wide arms, both layers), our own art, pixel
 * by pixel from this file.
 *
 *   node scripts/gen-hammerbot.js            writes src/renderer/assets/emotes/hammer-bot.png and hammer-bot.js
 *   node scripts/gen-hammerbot.js --check    fails when a written picture differs from what this script draws
 *
 * hammer-bot.js is the same PNG as a data URL (window.HS_HAMMER_BOT): the launcher's window is a local file, and a
 * picture read from another local file may not be given to WebGL – one that comes with a script may.
 *
 * The same pixels every time (no randomness – the plates' grain is a hash of the pixel's place).
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'src', 'renderer', 'assets', 'emotes', 'hammer-bot.png');
const OUT_JS = path.join(__dirname, '..', 'src', 'renderer', 'assets', 'emotes', 'hammer-bot.js');
const SIZE = 64;

/* The launcher's palette (styles.css :root) and the logo's hammer (hammer-client/tools/brand/mark.svg). */
const C = {
  plate: '#2b211a', plateHi: '#3a2d23', plateLo: '#1c1510', seam: '#120d09',
  steel: '#4b3d31', steelHi: '#64523f',
  orange: '#ff9f43', orangeHi: '#ffd4a3', orangeLo: '#f07a1c', orangeDeep: '#b8560f',
  gold: '#ffc83d', goldHi: '#ffe9a6', goldLo: '#c98a14',
  glass: '#0b0705', glow: '#ffb65c', core: '#fff3d6',
  wood: '#9a6436', woodHi: '#c08a52', woodLo: '#6a4222',
};

/** Where each box of the player model lies on the skin: [u, v, width, height, depth]; the second layer at [ou, ov]. */
const PARTS = {
  head: { at: [0, 0], over: [32, 0], box: [8, 8, 8] },
  body: { at: [16, 16], over: [16, 32], box: [8, 12, 4] },
  rightArm: { at: [40, 16], over: [40, 32], box: [4, 12, 4] },
  leftArm: { at: [32, 48], over: [48, 48], box: [4, 12, 4] },
  rightLeg: { at: [0, 16], over: [0, 32], box: [4, 12, 4] },
  leftLeg: { at: [16, 48], over: [0, 48], box: [4, 12, 4] },
};

function draw() {
  const px = new Uint8Array(SIZE * SIZE * 4);
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  /** A little grain so plates do not look flat: the same for the same pixel, always. */
  const grain = (x, y) => (((x * 73856093) ^ (y * 19349663) ^ ((x + y) * 83492791)) >>> 0) % 7 - 3;
  const set = (x, y, color, { flat = false } = {}) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) throw new Error(`outside the skin: ${x}, ${y}`);
    const [r, g, b] = hex(color);
    const k = flat ? 0 : grain(x, y) * 1.6;
    const i = (y * SIZE + x) * 4;
    px[i] = Math.max(0, Math.min(255, Math.round(r + k)));
    px[i + 1] = Math.max(0, Math.min(255, Math.round(g + k)));
    px[i + 2] = Math.max(0, Math.min(255, Math.round(b + k)));
    px[i + 3] = 255;
  };
  /** The rectangle of one side of a part on the skin: top, bottom, right (the figure's own right), front, left, back. */
  const side = (part, name, over = false) => {
    const p = PARTS[part];
    const [u, v] = over ? p.over : p.at;
    const [w, hh, d] = p.box;
    return {
      top: [u + d, v, w, d], bottom: [u + d + w, v, w, d], right: [u, v + d, d, hh], front: [u + d, v + d, w, hh], left: [u + d + w, v + d, d, hh], back: [u + d + w + d, v + d, w, hh],
    }[name];
  };
  /** Paints inside a side: (x, y) from its top left corner; w × h pixels. */
  const fill = (part, name, x, y, w, hh, color, opt = {}) => {
    const [sx, sy, sw, sh] = side(part, name, opt.over);
    if (x < 0 || y < 0 || x + w > sw || y + hh > sh) throw new Error(`outside ${part}.${name}: ${x}, ${y}, ${w}, ${hh}`);
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) set(sx + x + i, sy + y + j, color, opt);
  };
  const all = (part, name, color, opt) => {
    const [, , sw, sh] = side(part, name, opt?.over);
    fill(part, name, 0, 0, sw, sh, color, opt);
  };
  const round = ['right', 'front', 'left', 'back'];

  /* ── every plate: dark metal, lit from above (a lighter top edge, a darker bottom one) ── */
  for (const part of Object.keys(PARTS)) {
    all(part, 'top', C.plateHi);
    all(part, 'bottom', C.plateLo);
    for (const name of round) {
      const [, , sw, sh] = side(part, name);
      all(part, name, C.plate);
      fill(part, name, 0, 0, sw, 1, C.plateHi);
      fill(part, name, 0, sh - 1, sw, 1, C.plateLo);
    }
  }

  /* ── head: a dark glass visor with two glowing eyes, a little mouth light, ear bolts, a lamp on top ── */
  fill('head', 'front', 0, 2, 8, 4, C.glass, { flat: true }); // the visor, from ear to ear
  for (const x of [1, 5]) {
    fill('head', 'front', x, 3, 2, 2, C.glow, { flat: true }); // an eye
    fill('head', 'front', x, 3, 1, 1, C.core, { flat: true });
    fill('head', 'front', x + 1, 4, 1, 1, C.orange, { flat: true });
  }
  fill('head', 'front', 0, 6, 8, 1, C.steel); // the jaw
  fill('head', 'front', 3, 6, 2, 1, C.orange, { flat: true }); // mouth light
  fill('head', 'front', 0, 7, 8, 1, C.plateLo);
  for (const name of ['right', 'left']) {
    const front = name === 'right' ? 6 : 0; // the two columns next to the face: the visor goes round the corner
    fill('head', name, front, 2, 2, 4, C.glass, { flat: true });
    fill('head', name, 3, 3, 2, 2, C.orange); // ear bolt
    fill('head', name, 3, 3, 1, 1, C.orangeHi);
    fill('head', name, 4, 4, 1, 1, C.orangeLo);
    fill('head', name, 0, 6, 8, 1, C.steel);
  }
  fill('head', 'back', 2, 2, 4, 1, C.seam, { flat: true }); // vents
  fill('head', 'back', 2, 4, 4, 1, C.seam, { flat: true });
  fill('head', 'back', 0, 6, 8, 1, C.steel);
  fill('head', 'back', 3, 6, 2, 1, C.orangeLo);
  fill('head', 'top', 0, 0, 8, 8, C.plateHi);
  fill('head', 'top', 1, 1, 6, 6, C.plate);
  fill('head', 'top', 3, 3, 2, 2, C.orange); // lamp
  fill('head', 'bottom', 2, 2, 4, 4, C.seam, { flat: true });
  // the second layer: an orange brow over the visor (it stands out like a cap's peak), the ear bolts, the lamp
  for (const name of ['front', 'right', 'left']) fill('head', name, 0, 1, 8, 1, C.orange, { over: true });
  fill('head', 'front', 1, 1, 6, 1, C.orangeHi, { over: true });
  fill('head', 'front', 3, 1, 2, 1, C.gold, { over: true });
  fill('head', 'back', 0, 1, 8, 1, C.orangeLo, { over: true });
  fill('head', 'right', 3, 3, 2, 2, C.orange, { over: true });
  fill('head', 'left', 3, 3, 2, 2, C.orange, { over: true });
  fill('head', 'right', 3, 3, 1, 1, C.orangeHi, { over: true });
  fill('head', 'left', 3, 3, 1, 1, C.orangeHi, { over: true });
  fill('head', 'top', 3, 3, 2, 2, C.gold, { over: true });
  fill('head', 'top', 3, 3, 1, 1, C.goldHi, { over: true });

  /* ── body: a gold collar, the hammer on the chest, a gold belt; vents and a small hammer on the back ── */
  for (const name of round) {
    const [, , sw] = side('body', name);
    fill('body', name, 0, 0, sw, 1, C.orangeLo); // the shoulders' edge
    fill('body', name, 0, 10, sw, 1, C.gold); // belt
    fill('body', name, 0, 11, sw, 1, C.plateLo);
  }
  fill('body', 'front', 3, 10, 2, 1, C.goldHi); // buckle
  fill('body', 'front', 1, 1, 6, 9, C.plateHi); // chest plate
  // the hammer: an amber head (lit on top, its striking face lighter), a wooden handle
  fill('body', 'front', 1, 2, 6, 3, C.orange, { flat: true });
  fill('body', 'front', 1, 2, 6, 1, C.orangeHi, { flat: true });
  fill('body', 'front', 1, 4, 6, 1, C.orangeLo, { flat: true });
  fill('body', 'front', 6, 3, 1, 1, C.orangeLo, { flat: true });
  fill('body', 'front', 3, 5, 2, 4, C.woodHi, { flat: true });
  fill('body', 'front', 4, 5, 1, 4, C.wood, { flat: true });
  fill('body', 'front', 3, 8, 2, 1, C.woodLo, { flat: true });
  fill('body', 'back', 1, 2, 6, 1, C.seam, { flat: true }); // vents
  fill('body', 'back', 1, 4, 6, 1, C.seam, { flat: true });
  fill('body', 'back', 2, 6, 4, 2, C.orange, { flat: true }); // a small hammer
  fill('body', 'back', 2, 6, 4, 1, C.orangeHi, { flat: true });
  fill('body', 'back', 3, 8, 2, 2, C.woodHi, { flat: true });
  fill('body', 'right', 1, 3, 2, 5, C.steel);
  fill('body', 'left', 1, 3, 2, 5, C.steel);
  fill('body', 'top', 0, 0, 8, 4, C.orangeLo);
  fill('body', 'top', 2, 1, 4, 2, C.plateLo); // the neck's socket
  // the second layer: the hammer's head and the buckle stand out
  fill('body', 'front', 1, 2, 6, 3, C.orange, { over: true, flat: true });
  fill('body', 'front', 1, 2, 6, 1, C.orangeHi, { over: true, flat: true });
  fill('body', 'front', 1, 4, 6, 1, C.orangeLo, { over: true, flat: true });
  fill('body', 'front', 6, 3, 1, 1, C.orangeLo, { over: true, flat: true });
  fill('body', 'front', 3, 10, 2, 1, C.goldHi, { over: true });

  /* ── arms: an orange shoulder, a joint at the elbow, a gold gauntlet ── */
  for (const arm of ['rightArm', 'leftArm']) {
    const outer = arm === 'rightArm' ? 'right' : 'left';
    for (const name of round) {
      fill(arm, name, 0, 0, 4, 2, C.orange);
      fill(arm, name, 0, 2, 4, 1, C.orangeLo);
      fill(arm, name, 0, 6, 4, 1, C.seam, { flat: true }); // elbow
      fill(arm, name, 0, 9, 4, 3, C.gold); // gauntlet
      fill(arm, name, 0, 9, 4, 1, C.goldLo);
      fill(arm, name, 0, 11, 4, 1, C.goldLo);
    }
    fill(arm, outer, 1, 4, 2, 1, C.steelHi); // a bolt on the outside
    fill(arm, 'front', 1, 7, 2, 1, C.steel);
    all(arm, 'top', C.orange);
    fill(arm, 'top', 1, 1, 2, 2, C.orangeLo);
    all(arm, 'bottom', C.goldLo);
    // the second layer: the shoulder pad stands out
    for (const name of round) fill(arm, name, 0, 0, 4, 2, C.orange, { over: true });
    fill(arm, outer, 0, 0, 4, 1, C.orangeHi, { over: true });
    fill(arm, 'top', 0, 0, 4, 4, C.orange, { over: true });
  }

  /* ── legs: a knee plate, an orange boot with a gold cuff and a dark sole ── */
  for (const leg of ['rightLeg', 'leftLeg']) {
    for (const name of round) {
      fill(leg, name, 0, 0, 4, 1, C.plateLo);
      fill(leg, name, 0, 8, 4, 1, C.gold); // cuff
      fill(leg, name, 0, 9, 4, 2, C.orange); // boot
      fill(leg, name, 0, 10, 4, 1, C.orangeLo);
      fill(leg, name, 0, 11, 4, 1, C.seam, { flat: true }); // sole
    }
    fill(leg, 'front', 1, 3, 2, 2, C.orangeLo); // knee
    fill(leg, 'front', 1, 3, 2, 1, C.orange);
    fill(leg, 'back', 1, 5, 2, 1, C.steel);
    all(leg, 'bottom', C.seam, { flat: true });
    fill(leg, 'front', 1, 3, 2, 2, C.orangeLo, { over: true }); // the knee plate stands out
    fill(leg, 'front', 1, 3, 2, 1, C.orange, { over: true });
  }
  return px;
}

/* ── PNG: 8-bit RGBA, no filter (the picture is tiny) ── */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
function png(px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
  for (let y = 0; y < SIZE; y++) Buffer.from(px.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * (SIZE * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** The pixels (RGBA) of a PNG this script wrote – zlib may pack the same picture into other bytes on another Node. */
function pixelsOf(file) {
  const buf = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  const data = [];
  for (let at = 8; at < buf.length; ) {
    const len = buf.readUInt32BE(at);
    if (buf.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(buf.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(data));
  const px = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    if (raw[y * (SIZE * 4 + 1)] !== 0) throw new Error('hammer-bot.png: not written by gen-hammerbot.js');
    px.set(raw.subarray(y * (SIZE * 4 + 1) + 1, (y + 1) * (SIZE * 4 + 1)), y * SIZE * 4);
  }
  return px;
}

/** The data-URL script around a PNG, and the PNG back out of it. */
const script = (bytes) =>
  `'use strict';\n/* Generated by scripts/gen-hammerbot.js – Hammer Bot's skin (assets/emotes/hammer-bot.png) as a data URL. Do not edit by hand. */\n(function (data) {\n  if (typeof module === 'object' && module.exports) module.exports = data;\n  if (typeof window === 'object') window.HS_HAMMER_BOT = data;\n})('data:image/png;base64,${bytes.toString('base64')}');\n`;
const pngOfScript = (file) => Buffer.from(/data:image\/png;base64,([A-Za-z0-9+/=]+)/.exec(fs.readFileSync(file, 'utf8'))[1], 'base64');

module.exports = { draw, png, pixelsOf, pngOfScript, OUT, OUT_JS, SIZE, PARTS };

if (require.main === module) {
  const px = draw();
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.existsSync(OUT_JS) && Buffer.from(pixelsOf(OUT)).equals(Buffer.from(px)) && Buffer.from(pixelsOf(pngOfScript(OUT_JS))).equals(Buffer.from(px));
    if (!same) {
      console.error('hammer-bot.png / hammer-bot.js differ from what scripts/gen-hammerbot.js draws – run: node scripts/gen-hammerbot.js');
      process.exit(1);
    }
    console.log('hammer-bot.png, hammer-bot.js: up to date');
  } else {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    const bytes = png(px);
    fs.writeFileSync(OUT, bytes);
    fs.writeFileSync(OUT_JS, script(bytes));
    console.log(`written ${path.relative(process.cwd(), OUT)} and hammer-bot.js`);
  }
}
