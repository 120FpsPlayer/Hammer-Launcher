'use strict';
/**
 * Kreator peleryny 2: a cape made of layers. The code (no picture is sent anywhere): "k2", the ground – pattern (2), two colours (6 + 6),
 * the pattern's size 1–5, a frame (1; 18 more when it lies under the shapes) and its colour (6) – and up to 16 layers after a "-" each, 20 characters: the shape (2), its middle x and
 * y (2 + 2, moved by 40), width and height (2 + 2), turned by 0–359° (2), its colour (6) and its look (2: mirrored left-right 1, upside down 2,
 * once more on the other side 4, edge 0–3 × 8 (none, dark, light, glow), faded 0–3 × 32, relief 128). Numbers are written in base 36.
 *
 * This file and the mod's core/CapeDesign2.java take the same integer steps – capedesign2-fixture.json keeps them equal. A pattern, a frame
 * and a shape are named by their place in js/capedesign2-data.js (hammer-client/tools/gen_capedesign2.py): that order never changes.
 *
 * The texture is the Minecraft cape layout at eight times the usual size (512×256): the outside (what others see from behind) is 80×128
 * pixels at (8, 8), the inside at (96, 8), the edges around them and the elytra part at (176, 0).
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./capedesign2-data.js') : root.HS_CAPE_DESIGN2_DATA, node ? require('./capedesign.js') : root.HS_CAPE_DESIGN);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window === 'object') window.HS_CAPE_DESIGN2 = api;
})(typeof self === 'object' ? self : this, function (DATA, FIRST) {
  const W = 512;
  const H = 256;
  const FW = 80;
  const FH = 128;
  const OFF = 40; // a layer's middle may stand this far outside the cape
  const MAX_X = FW + 2 * OFF;
  const MAX_Y = FH + 2 * OFF;
  const MIN_SIZE = 3;
  const MAX_SIZE = 240;
  const MAX_LAYERS = DATA.maxLayers;
  const HEAD = 24;
  const UNDER = 18; // added to the frame's number: the frame lies under the shapes
  const LAYER = 20;
  const MAX_CODE = HEAD + MAX_LAYERS * (LAYER + 1);
  const CODE = /^k2[0-9a-z]{2}[0-9a-f]{12}[1-5][0-9a-z][0-9a-f]{6}(?:-[0-9a-z]{12}[0-9a-f]{6}[0-9a-z]{2})*$/;
  const EDGES = ['none', 'dark', 'light', 'glow'];
  const FADES = [255, 191, 128, 64];
  const UNITS = [5, 8, 10, 16, 20]; // the pattern's sizes – each fits the width a whole number of times

  const n36 = (s, at, len) => parseInt(s.slice(at, at + len), 36);
  const two = (n) => n.toString(36).padStart(2, '0');
  const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];

  /** { pattern, base, accent, size, frame, frameUnder, frameColor, layers: [{ shape, x, y, w, h, r, color, fx, fy, mirror, edge, fade, relief }] } – ids as words, colours as 'rrggbb' – or null. */
  function parse(code) {
    if (typeof code !== 'string' || code.length > MAX_CODE || !CODE.test(code)) return null;
    const pattern = DATA.patterns[n36(code, 2, 2)];
    const under = n36(code, 17, 1) >= UNDER;
    const frame = DATA.frames[n36(code, 17, 1) - (under ? UNDER : 0)];
    if (!pattern || !frame) return null;
    const layers = [];
    for (let at = HEAD + 1; at < code.length; at += LAYER + 1) {
      const shape = DATA.shapes[n36(code, at, 2)];
      const [x, y, w, h, r] = [2, 4, 6, 8, 10].map((o) => n36(code, at + o, 2));
      const look = n36(code, at + 18, 2);
      if (!shape || x > MAX_X || y > MAX_Y || w < MIN_SIZE || w > MAX_SIZE || h < MIN_SIZE || h > MAX_SIZE || r > 359 || look > 255) return null;
      layers.push({ shape: shape.id, x: x - OFF, y: y - OFF, w, h, r, color: code.slice(at + 12, at + 18), fx: Boolean(look & 1), fy: Boolean(look & 2), mirror: Boolean(look & 4), edge: EDGES[(look >> 3) & 3], fade: (look >> 5) & 3, relief: Boolean(look & 128) });
    }
    return { pattern: pattern.id, base: code.slice(4, 10), accent: code.slice(10, 16), size: Number(code[16]), frame: frame.id, frameUnder: under, frameColor: code.slice(18, 24), layers };
  }

  const within = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
  const hexOf = (c) => (/^#?[0-9a-f]{6}$/i.test(String(c)) ? String(c).replace('#', '').toLowerCase() : '000000');
  const place = (list, id) => Math.max(0, list.findIndex((x) => x.id === id));
  /** The code of a design; numbers outside what is allowed are brought back inside. */
  function format(d) {
    let out = `k2${two(place(DATA.patterns, d.pattern))}${hexOf(d.base)}${hexOf(d.accent)}${within(d.size, 1, 5)}${(place(DATA.frames, d.frame) + (d.frameUnder ? UNDER : 0)).toString(36)}${hexOf(d.frameColor)}`;
    for (const l of d.layers.slice(0, MAX_LAYERS)) {
      const look = (l.fx ? 1 : 0) | (l.fy ? 2 : 0) | (l.mirror ? 4 : 0) | (Math.max(0, EDGES.indexOf(l.edge)) << 3) | (within(l.fade, 0, 3) << 5) | (l.relief ? 128 : 0);
      out += `-${two(place(DATA.shapes, l.shape))}${two(within(l.x, -OFF, FW + OFF) + OFF)}${two(within(l.y, -OFF, FH + OFF) + OFF)}${two(within(l.w, MIN_SIZE, MAX_SIZE))}${two(within(l.h, MIN_SIZE, MAX_SIZE))}${two(((within(l.r, -3600, 3600) % 360) + 360) % 360)}${hexOf(l.color)}${two(look)}`;
    }
    return out;
  }

  // ───────────── the drawing: integer steps only, the same in CapeDesign2.java ─────────────
  const div = (a, b) => Math.floor(a / b);
  const mod = (a, b) => ((a % b) + b) % b;
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const sin = (deg) => {
    const a = mod(deg, 360);
    return a <= 90 ? DATA.sin[a] : a <= 180 ? DATA.sin[180 - a] : a <= 270 ? -DATA.sin[a - 180] : -DATA.sin[360 - a];
  };
  const cos = (deg) => sin(deg + 90);
  /** Looks random, is the same everywhere (every step stays far below 2^31): 0 … 9972. */
  const hash = (a, b, k) => {
    let n = (mod(a, 512) + 1) * 9282 + (mod(b, 512) + 1) * 6891 + k * 773;
    n = (n ^ (n >> 7)) % 9973;
    n = n * 2971 + k;
    return (n ^ (n >> 9)) % 9973;
  };
  /** Soft noise 0 … 255 with hills `u` pixels wide. */
  const noise = (i, j, u, k) => {
    const [a, b] = [div(i, u), div(j, u)];
    const [x, y] = [i - a * u, j - b * u];
    const at = (p, q) => hash(p, q, k) % 256;
    const top = at(a, b) * (u - x) + at(a + 1, b) * x;
    const low = at(a, b + 1) * (u - x) + at(a + 1, b + 1) * x;
    return div(top * (u - y) + low * y, u * u);
  };
  const saw = (v, u) => Math.abs(mod(v, 2 * u) - u); // u … 0 … u

  /** How much of the second colour stands at a pixel of the cape: 0 … 255. */
  function ground(kind, u, i, j) {
    switch (kind) {
      case 1: return div(j * 255, FH - 1);
      case 2: return div(i * 255, FW - 1);
      case 3: return div((i + j) * 255, FW + FH - 2);
      case 4: {
        const [x, y] = [2 * i - 79, 2 * j - 108];
        return 255 - Math.min(255, div((x * x + y * y) * 255, 4 * (30 + 2 * u) * (30 + 2 * u)));
      }
      case 5: {
        const n = [24, 20, 18, 12, 8][UNITS.indexOf(u)];
        const step = 360 / n;
        const [x, y] = [2 * i - 79, 2 * j - 108];
        for (let k = 0; k < n; k++) if (cos(k * step) * y - sin(k * step) * x >= 0 && cos((k + 1) * step) * y - sin((k + 1) * step) * x < 0) return k & 1 ? 255 : 0;
        return 0;
      }
      case 6: return div(j, u) & 1 ? 255 : 0;
      case 7: return div(i, u) & 1 ? 255 : 0;
      case 8: return i < 40 ? 0 : 255;
      case 9: return j < 64 ? 0 : 255;
      case 10: return Math.abs(2 * i - 79) < 4 * u ? 255 : 0;
      case 11: return i < 40 === j < 64 ? 0 : 255;
      case 12: return div(i + j, u) & 1 ? 255 : 0;
      case 13: return div(i - j + 1280, u) & 1 ? 255 : 0;
      case 14: return (div(i, u) + div(j, u)) & 1 ? 255 : 0;
      case 15: return saw(i, u) * 3 + saw(j, div(u * 3, 2)) * 2 < u * 3 ? 255 : 0;
      case 16: return div(j + div(Math.abs(2 * i - 79), 2), u) & 1 ? 255 : 0;
      case 17: return div(j + saw(i, u), u) & 1 ? 255 : 0;
      case 18: return div(j + 1280 + div(sin(div(i * 360, u * 4)) * u, 2560), u) & 1 ? 255 : 0;
      case 19: {
        const c = Math.max(8, u);
        const row = div(j, c);
        const [x, y] = [2 * mod(i + (row & 1) * (c >> 1), c) - c + 1, 2 * mod(j, c) - c + 1];
        return (x * x + y * y) * 9 < 4 * c * c ? 255 : 0;
      }
      case 20: {
        const [x, y] = [2 * i - 79, 2 * j - 108];
        const d = x * x + y * y;
        let k = 0;
        while (4 * (k + 1) * (k + 1) * u * u <= d) k++;
        return k & 1 ? 255 : 0;
      }
      case 21: return scatter(i, j, Math.max(6, u), 7);
      case 22: {
        const h = Math.max(4, u >> 1);
        const row = div(j, h);
        return mod(j, h) === 0 || mod(i + (row & 1) * h, 2 * h) === 0 ? 255 : u >= 10 && (mod(j, h) === 1 || mod(i + (row & 1) * h, 2 * h) === 1) ? 90 : 0;
      }
      case 23: {
        const row = div(j, u);
        for (const r of [row, row + 1]) {
          const x = mod(i + (r & 1) * u, 2 * u) - u;
          const y = j - r * u;
          const d = x * x + y * y;
          if (d < u * u) return d >= (u - 2) * (u - 2) ? 255 : r === row ? div((u - y) * 90, u) : div((2 * u - (y + u)) * 40, u);
        }
        return 255;
      }
      case 24: {
        const n = noise(i, j, 2 * u, 3) + div(noise(i, j, u, 5), 2);
        return n > 210 ? 255 : n > 165 ? 120 : 0;
      }
      case 25: return mod(i, u) === 0 || mod(j, u) === 0 ? 255 : u >= 10 && (mod(i, u) === 1 || mod(j, u) === 1) ? 80 : 0;
      case 26: return (div(i, u) & 1 ? 105 : 0) + (div(j, u) & 1 ? 105 : 0) + (mod(i, 2 * u) === div(u, 2) || mod(j, 2 * u) === div(u, 2) ? 45 : 0);
      case 27: return Math.abs(i * 128 - j * 80) < u * 72 || Math.abs((79 - i) * 128 - j * 80) < u * 72 ? 255 : 0;
      case 28: return Math.abs(2 * i - 79) < 2 * u || Math.abs(2 * j - 88) < 2 * u ? 255 : 0;
      case 29: {
        const c = 2 * u;
        const tall = 26 + (hash(div(i, c), 1, 11) % 34) + 2 * u;
        const up = tall - div(saw(i + (c >> 1), c >> 1) * tall, c) - (FH - 1 - j) - div(noise(i, j, 6, 13), 32);
        return up > 14 ? 255 : up > 0 ? 130 : 0;
      }
      case 30: {
        const c = Math.max(8, u);
        const long = 12 + (hash(div(i, c), 2, 17) % 58);
        const x = 2 * mod(i, c) - c + 1;
        return j * 2 < long * 2 - div(x * x, c) || j < 8 ? 255 : 0;
      }
      case 31: {
        const n = hash(div(i, u), div(j, u), 23) % 100;
        return n < 30 ? 255 : n < 50 ? 120 : 0;
      }
      case 32: {
        const n = noise(i, j, 24, 29) + noise(i, j, 11, 31);
        return Math.max(clamp(div((n - 200) * 3, 2)), scatter(i, j, Math.max(6, u), 37));
      }
      case 33: {
        const c = Math.max(6, u);
        const row = div(j, c);
        const [x, y] = [2 * mod(i + (row & 1) * (c >> 1), c) - c + 1, 2 * mod(j, c) - c + 1];
        const r = div(c * (j + 12), 118);
        return x * x + y * y < r * r ? 255 : 0;
      }
      default: return 0;
    }
  }
  /** One star in most of the cells: a point, a plus or a little diamond. */
  function scatter(i, j, c, k) {
    const [a, b] = [div(i, c), div(j, c)];
    const n = hash(a, b, k);
    if (n % 10 < 4) return 0;
    const r = n % 7 === 0 ? 2 : n % 3 === 0 ? 1 : 0;
    const room = c - 2 * r;
    const d = Math.abs(mod(i, c) - r - (div(n, 10) % room)) + Math.abs(mod(j, c) - r - (div(n, 97) % room));
    return d > r ? 0 : d === 0 ? 255 : 170;
  }

  /** Is a pixel of the outside on the frame? */
  function framed(kind, i, j) {
    const e = Math.min(i, j, FW - 1 - i, FH - 1 - j); // how far from the edge
    const low = FH - 1 - j;
    switch (kind) {
      case 1: return (e >= 4 && e < 8) || (j >= 108 && j < 112 && i >= 16 && i < 64);
      case 2: return e >= 3 && e < 5;
      case 3: return (e >= 2 && e < 4) || (e >= 6 && e < 9);
      case 4: return e < 7;
      case 5: return e >= 3 && e < 7 && Math.min(i, FW - 1 - i) < 24 && Math.min(j, low) < 24;
      case 6: return e >= 4 && e < 6 && (Math.min(j, low) >= 4 && Math.min(j, low) < 6 ? mod(i, 8) < 5 : mod(j, 8) < 5);
      case 7: {
        const row = Math.min(j, low) < 10;
        const [x, y] = row ? [2 * (i % 10) - 9, 2 * Math.min(j, low) - 9] : [2 * Math.min(i, FW - 1 - i) - 9, 2 * ((j - 10) % 12) - 11];
        return (row || Math.min(i, FW - 1 - i) < 10) && x * x + y * y <= 34;
      }
      case 8: return low < 16 && low !== 3 && low !== 12;
      case 9: return low < 8 + div(saw(i, 8) * 9, 8);
      case 10: return j < 12 && j !== 9;
      case 11: return low < 14 + div(sin(i * 18) * 4, 1024);
      default: return false;
    }
  }

  const BLACK = [0, 0, 0];
  const WHITE = [255, 255, 255];
  const OUTLINE = [10, 7, 5];
  const PALE = [250, 246, 240];
  /** Cloth over everything: a little grain, soft folds that open downwards, light at the top, shade at the bottom. */
  function light(i, j) {
    const [a, b] = [i >> 1, j >> 1];
    const grain = ((a * 7 + b * 13 + a * b * 3) % 5) - 2;
    const fold = saw(i + (j >> 4), 10) - 5;
    return grain * 2 + div(fold * (j + 24), 90) + (j < 4 ? 9 : 0) - (j >= 96 ? (j - 96) >> 2 : 0);
  }

  const masks = new Map(); // shape id → Uint8Array(48 × 48)
  function maskOf(id) {
    if (!masks.has(id)) {
      const hex = DATA.shapes.find((s) => s.id === id).mask;
      const m = new Uint8Array(48 * 48);
      for (let k = 0; k < m.length; k++) m[k] = (parseInt(hex[k >> 2], 16) >> (3 - (k & 3))) & 1;
      masks.set(id, m);
    }
    return masks.get(id);
  }

  /** Lays one layer over the outside of the cape (c: FW × FH × 3 numbers). */
  function lay(c, l) {
    const m = maskOf(l.shape);
    const [co, si] = [cos(l.r), sin(l.r)];
    const reach = ((l.w + l.h) >> 1) + 8;
    const cover = new Uint8Array(FW * FH); // how much of each pixel the shape covers: 0 … 16
    const sides = l.mirror ? [false, true] : [false];
    let [x0, x1, y0, y1] = [FW, -1, Math.max(0, l.y - reach), Math.min(FH - 1, l.y + reach)];
    for (const other of sides) {
      const mid = other ? FW - l.x : l.x;
      const [from, to] = [Math.max(0, mid - reach), Math.min(FW - 1, mid + reach)];
      x0 = Math.min(x0, from);
      x1 = Math.max(x1, to);
      for (let j = y0; j <= y1; j++) {
        for (let i = from; i <= to; i++) {
          let n = 0;
          for (let sy = 1; sy < 8; sy += 2) {
            const dy = 8 * (j - l.y) + sy;
            for (let sx = 1; sx < 8; sx += 2) {
              const dx = other ? 8 * (FW - 1 - i - l.x) + 8 - sx : 8 * (i - l.x) + sx;
              let u = div((dx * co + dy * si) * 3, 512 * l.w) + 24;
              let v = div((dy * co - dx * si) * 3, 512 * l.h) + 24;
              if (u < 0 || u > 47 || v < 0 || v > 47) continue;
              if (l.fx) u = 47 - u;
              if (l.fy) v = 47 - v;
              n += m[v * 48 + u];
            }
          }
          const o = j * FW + i;
          if (n > cover[o]) cover[o] = n;
        }
      }
    }
    const at = (i, j) => (i < 0 || j < 0 || i >= FW || j >= FH ? 0 : cover[j * FW + i]);
    const color = rgb(l.color);
    const bright = mix(color, WHITE, 95);
    const dark = mix(color, BLACK, 85);
    const op = FADES[l.fade];
    const put = (o, col, t) => {
      for (let k = 0; k < 3; k++) c[o + k] = div(c[o + k] * (255 - t) + col[k] * t + 127, 255);
    };
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const a = cover[j * FW + i];
        const o = (j * FW + i) * 3;
        if (l.edge !== 'none' && a < 16) {
          if (l.edge === 'glow') {
            let sum = 0;
            for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= 25) sum += at(i + x, j + y);
            if (sum) put(o, color, div(Math.min(170, div(sum, 4)) * op, 255));
          } else {
            let most = 0;
            for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 5) most = Math.max(most, at(i + x, j + y));
            if (most) put(o, l.edge === 'dark' ? OUTLINE : PALE, div(div(most * 225, 16) * op, 255));
          }
        }
        if (!a) continue;
        let col = color;
        if (l.relief) col = at(i - 2, j) < 8 || at(i, j - 2) < 8 ? bright : at(i + 2, j) < 8 || at(i, j + 2) < 8 ? dark : color;
        put(o, col, div(a * op, 16));
      }
    }
  }
  const mix = (a, b, t) => [0, 1, 2].map((k) => div(a[k] * (255 - t) + b[k] * t + 127, 255));

  function trim(c, d) {
    const frame = place(DATA.frames, d.frame);
    const f = rgb(d.frameColor);
    if (frame) for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) if (framed(frame, i, j)) c.set(f, (j * FW + i) * 3);
  }

  /** The ground and the first `n` layers, before the frame and the light: what the designer keeps while a layer above is dragged. */
  function under(d, n = d.layers.length) {
    const c = new Int32Array(FW * FH * 3);
    const kind = place(DATA.patterns, d.pattern);
    const u = UNITS[d.size - 1];
    const [a, b] = [rgb(d.base), rgb(d.accent)];
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) c.set(mix(a, b, ground(kind, u, i, j)), (j * FW + i) * 3);
    if (d.frameUnder) trim(c, d);
    for (const l of d.layers.slice(0, n)) lay(c, l);
    return c;
  }

  /** The outside of the cape: FW × FH × 3 numbers. kept: what under(d, n) gave for the same design. */
  function face(d, kept = null, n = 0) {
    const c = kept ? kept.slice() : under(d);
    if (kept) for (const l of d.layers.slice(n)) lay(c, l);
    if (!d.frameUnder) trim(c, d);
    for (let j = 0; j < FH; j++) {
      for (let i = 0; i < FW; i++) {
        const o = (j * FW + i) * 3;
        const v = light(i, j);
        for (let k = 0; k < 3; k++) c[o + k] = clamp(c[o + k] + v);
      }
    }
    return c;
  }

  /** The cape texture of a code (or a parsed design): RGBA bytes, 512×256 – null for an invalid code. */
  function pixels(code) {
    const d = typeof code === 'string' ? parse(code) : code;
    if (!d) return null;
    const out = new Uint8ClampedArray(W * H * 4);
    const front = face(d);
    const kind = place(DATA.patterns, d.pattern);
    const u = UNITS[d.size - 1];
    const [a, b] = [rgb(d.base), rgb(d.accent)];
    const edge = d.frame === 'none' ? mix(a, BLACK, 80) : rgb(d.frameColor);
    const cloth = (i, j) => mix(a, b, ground(kind, u, i, j)).map((v) => clamp(v + light(i, j)));
    const put = (x, y, c, o = 0) => {
      const p = (y * W + x) * 4;
      out[p] = c[o];
      out[p + 1] = c[o + 1];
      out[p + 2] = c[o + 2];
      out[p + 3] = 255;
    };
    for (let y = 0; y < 176; y++) {
      for (let x = 0; x < 368; x++) {
        if (x >= 8 && x < 88 && y >= 8 && y < 136) put(x, y, front, ((y - 8) * FW + x - 8) * 3); // outside
        else if (x >= 96 && x < 176 && y >= 8 && y < 136) put(x, y, mix(cloth(x - 96, y - 8), BLACK, 110)); // inside
        else if ((x < 8 || (x >= 88 && x < 96)) && y >= 8 && y < 136) put(x, y, edge); // the sides
        else if (y < 8 && x >= 8 && x < 168) put(x, y, edge); // top and bottom
        else if (x >= 176) put(x, y, cloth((x - 176) % FW, y % FH)); // elytra
      }
    }
    return out;
  }

  /** FNV-1a over the pixels, as 8 hex digits – what the fixture compares. */
  function hashOf(px) {
    let h = 0x811c9dc5;
    for (let k = 0; k < px.length; k++) h = Math.imul(h ^ px[k], 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** A new layer of this shape, in the middle of the cape. */
  const layer = (shape, more = {}) => ({ shape, x: 40, y: 56, w: 36, h: 36, r: 0, color: 'ffd166', fx: false, fy: false, mirror: false, edge: 'dark', fade: 0, relief: true, ...more });

  const OLD_PATTERN = { solid: 'solid', gradient: 'gradient', stripes: 'stripes', vstripes: 'vstripes', split: 'split', diagonal: 'diagonal', checker: 'checker', chevron: 'chevron', dots: 'dots', stars: 'stars' };
  const OLD_EMBLEM = { diamond: 'gem' };
  const OLD_TRIM = { gold: 'e0a92e', silver: 'c3ccd6', dark: '1a1412' };
  /** A design of the first Kreator as layers: the same pattern, colours, sign and trim. old: capedesign.js' parse(code). */
  function upgrade(old) {
    const hex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('');
    return {
      pattern: OLD_PATTERN[old.pattern] ?? 'solid', base: hex(old.base), accent: hex(old.accent), size: old.pattern === 'dots' ? 5 : 4,
      frame: old.trim === 'none' ? 'none' : 'classic', frameUnder: true, frameColor: old.trim === 'accent' ? hex(old.accent) : OLD_TRIM[old.trim] ?? 'ffd166',
      layers: old.emblem === 'none' ? [] : [layer(OLD_EMBLEM[old.emblem] ?? old.emblem, { w: 44, h: 48, color: hex(old.emblemColor) })],
    };
  }

  /** A random design (rnd: () => [0, 1)). */
  function random(rnd = Math.random) {
    const pick = (list) => list[Math.floor(rnd() * list.length) % list.length];
    const sw = DATA.swatches;
    const base = pick(sw);
    const other = (not) => pick(sw.filter((c) => !not.includes(c)));
    const accent = other([base]);
    const main = other([base, accent]);
    const signs = DATA.shapes.filter((s) => s.group !== 'basic').map((s) => s.id);
    const figures = DATA.shapes.filter((s) => s.group === 'basic').map((s) => s.id);
    const layers = [];
    if (rnd() < 0.55) layers.push(layer(pick(['circle', 'rhomb', 'hexagon', 'shield', 'star', 'burst', 'rounded']), { y: 54, w: 58, h: 58, color: other([base, main]), relief: false, edge: pick(['none', 'light', 'dark']) }));
    layers.push(layer(pick(signs), { y: 54, w: 40, h: 40, color: main, edge: pick(['dark', 'dark', 'glow']) }));
    if (rnd() < 0.6) layers.push(layer(pick(figures), { x: 14, y: 18, w: 12, h: 12, color: accent, mirror: true, relief: false }));
    if (rnd() < 0.6) layers.push(layer(pick([...figures, ...signs]), { x: 40, y: 104, w: 20, h: 20, color: accent }));
    return format({ pattern: pick(DATA.patterns).id, base, accent, size: 1 + Math.floor(rnd() * 5) % 5, frame: pick(DATA.frames).id, frameUnder: rnd() < 0.5, frameColor: other([base]), layers });
  }

  /** The pattern alone, half as big (40 × 64 × 3) – the designer's tiles. */
  function swatch(pattern, size, base, accent) {
    const c = new Int32Array((FW / 2) * (FH / 2) * 3);
    const kind = place(DATA.patterns, pattern);
    const [a, b] = [rgb(base), rgb(accent)];
    for (let j = 0; j < FH / 2; j++) for (let i = 0; i < FW / 2; i++) c.set(mix(a, b, ground(kind, UNITS[size - 1], 2 * i, 2 * j)), (j * (FW / 2) + i) * 3);
    return c;
  }

  /** The topmost layer drawn at a pixel of the cape (-1: none); `near` pixels around count too. twin: it is the one on the other side. */
  function hit(d, i, j, near = 1) {
    const inside = (l, x, y) => {
      const m = maskOf(l.shape);
      const [dx, dy] = [8 * (x - l.x) + 4, 8 * (y - l.y) + 4];
      let u = div((dx * cos(l.r) + dy * sin(l.r)) * 3, 512 * l.w) + 24;
      let v = div((dy * cos(l.r) - dx * sin(l.r)) * 3, 512 * l.h) + 24;
      if (u < 0 || u > 47 || v < 0 || v > 47) return false;
      if (l.fx) u = 47 - u;
      if (l.fy) v = 47 - v;
      return Boolean(m[v * 48 + u]);
    };
    for (let r = 0; r <= near; r++) {
      for (let k = d.layers.length - 1; k >= 0; k--) {
        const l = d.layers[k];
        for (const [x, y] of [[i, j], [i - r, j], [i + r, j], [i, j - r], [i, j + r]]) {
          if (inside(l, x, y)) return { at: k, twin: false };
          if (l.mirror && inside(l, FW - 1 - x, y)) return { at: k, twin: true };
        }
      }
    }
    return { at: -1, twin: false };
  }

  /** The texture as a PNG data URL (renderer only – a canvas). '' for an invalid code. */
  function dataUrl(code) {
    const px = pixels(code);
    if (!px || typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0);
    return canvas.toDataURL('image/png');
  }

  /** Codes of both kinds – this one's and the first Kreator's (js/capedesign.js), which players still wear. */
  const any = {
    valid: (code) => typeof code === 'string' && Boolean(parse(code) ?? FIRST.parse(code)),
    clean: (code) => (any.valid(code) ? code : ''),
    /** Any code as a design of layers – null for none. */
    parse: (code) => parse(code) ?? (FIRST.parse(code) ? upgrade(FIRST.parse(code)) : null),
    dataUrl: (code) => (parse(code) ? dataUrl(code) : FIRST.dataUrl(code)),
  };

  return { W, H, FW, FH, DATA, EDGES, FADES, MAX_LAYERS, MIN_SIZE, MAX_SIZE, OFF, MAX_CODE, parse, format, under, face, swatch, hit, maskOf, pixels, hash: hashOf, layer, upgrade, random, dataUrl, any };
});
