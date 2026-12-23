'use strict';
/**
 * Kreator peleryny (Hammer+ or bought in the Sklep): a designed cape is a short code – pattern, two colours, an emblem, its colour and a trim,
 * e.g. "stripes-1b2a4a-ffbd78-hammer-ffd166-gold" – not a picture. Every Hammer Client draws the same pixels from it,
 * so other players see the design and nothing is uploaded: this file and the mod's core/CapeDesign.java take the same
 * integer steps (a fixture of pixel hashes – hammer-client/common/src/test/resources/capedesign-fixture.json – keeps
 * them equal). The patterns, emblem masks, trims and swatches come from js/capedesign-data.js
 * (hammer-client/tools/gen_capedesign.py).
 *
 * The texture is the Minecraft cape layout at twice the usual size (128×64): the outside (what others see from behind)
 * is 20×32 pixels at (2, 2), the inside at (24, 2), the edges around them and the elytra part at (44, 0).
 *
 * Works in the renderer (window.HS_CAPE_DESIGN, with dataUrl() for <img> / HS.capeView) and in Node – the main process
 * checks the codes with it (module.exports).
 */
(function (root, factory) {
  const data = typeof module === 'object' && module.exports ? require('./capedesign-data.js') : root.HS_CAPE_DESIGN_DATA;
  const api = factory(data);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window === 'object') window.HS_CAPE_DESIGN = api;
})(typeof self === 'object' ? self : this, function (DATA) {
  const W = 128;
  const H = 64;
  const FW = 20; // the outside of the cape, in texture pixels
  const FH = 32;
  const EX = 4; // where the emblem's 11×12 mask starts on the outside
  const EY = 8;
  const MAX_CODE = 64;
  const CODE = /^([a-z]+)-([0-9a-f]{6})-([0-9a-f]{6})-([a-z]+)-([0-9a-f]{6})-([a-z]+)$/;

  const PATTERNS = DATA.patterns.map((p) => p.id);
  const EMBLEMS = Object.fromEntries(DATA.emblems.map((e) => [e.id, e.mask ?? null]));
  const TRIMS = Object.fromEntries(DATA.trims.map((t) => [t.id, t.color ?? null]));

  const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const hex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('');

  /** The design of a code, or null when it is not a valid one: { pattern, base, accent, emblem, emblemColor, trim } (colours as [r, g, b]). */
  function parse(code) {
    if (typeof code !== 'string' || code.length > MAX_CODE) return null;
    const m = CODE.exec(code);
    if (!m) return null;
    const [, pattern, base, accent, emblem, emblemColor, trim] = m;
    if (!PATTERNS.includes(pattern) || !Object.hasOwn(EMBLEMS, emblem) || !Object.hasOwn(TRIMS, trim)) return null;
    return { pattern, base: rgb(base), accent: rgb(accent), emblem, emblemColor: rgb(emblemColor), trim };
  }

  /** The code of a design ({ pattern, base, accent, emblem, emblemColor, trim }, colours as [r, g, b] or 'rrggbb' / '#rrggbb'). */
  function format(d) {
    const col = (c) => (Array.isArray(c) ? hex(c) : String(c ?? '').replace(/^#/, '').toLowerCase());
    return `${d.pattern}-${col(d.base)}-${col(d.accent)}-${d.emblem}-${col(d.emblemColor)}-${d.trim}`;
  }

  /** The code if it is valid, else ''. */
  const clean = (code) => (parse(code) ? code : '');

  // ── the drawing: integer steps only, the same in CapeDesign.java ──
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  /** a + (b − a)·t/255, rounded the same way everywhere. */
  const mix = (a, b, t) => [0, 1, 2].map((k) => Math.floor((a[k] * (255 - t) + b[k] * t + 127) / 255));
  const BLACK = [0, 0, 0];
  const WHITE = [255, 255, 255];
  const OUTLINE = [10, 7, 5];

  function pattern(d, i, j) {
    const a = d.base;
    const b = d.accent;
    switch (d.pattern) {
      case 'gradient':
        return mix(a, b, Math.floor((j * 255) / (FH - 1)));
      case 'stripes':
        return (j >> 2) & 1 ? b : a;
      case 'vstripes':
        return (i >> 2) & 1 ? b : a;
      case 'split':
        return i < FW / 2 ? a : b;
      case 'diagonal':
        return ((i + j) >> 2) & 1 ? b : a;
      case 'checker':
        return ((i >> 2) + (j >> 2)) & 1 ? b : a;
      case 'chevron':
        return ((j + (Math.abs(2 * i - (FW - 1)) >> 1)) >> 2) & 1 ? b : a;
      case 'dots':
        return i % 5 >= 2 && i % 5 <= 3 && j % 5 >= 2 && j % 5 <= 3 ? b : a;
      case 'stars': {
        // a scatter that looks random but is the same everywhere (every step stays far below 2^31)
        let n = (i + 1) * 92821 + (j + 1) * 68917;
        n = ((n ^ (n >> 7)) % 9973) * 2971;
        const s = (n ^ (n >> 9)) % 101;
        return s < 6 ? b : s < 9 ? mix(a, b, 110) : a;
      }
      default:
        return a;
    }
  }

  /** Cloth: a little grain, a lighter top row and a darker bottom. */
  function cloth(c, i, j) {
    const v = (((i * 7 + j * 13 + i * j * 3) % 5) - 2) * 3 + (j === 0 ? 8 : 0) - (j >= 24 ? (j - 24) * 2 : 0);
    return [clamp(c[0] + v), clamp(c[1] + v), clamp(c[2] + v)];
  }

  const trimColor = (d) => (d.trim === 'none' ? null : d.trim === 'accent' ? d.accent : TRIMS[d.trim]);
  const onTrim = (i, j) => ((i === 1 || i === FW - 2) && j >= 1 && j <= FH - 2) || ((j === 1 || j === FH - 2) && i >= 1 && i <= FW - 2) || (j === 27 && i >= 4 && i <= 15);

  /** One pixel of the outside of the cape. */
  function face(d, mask, trim, i, j) {
    let c = cloth(pattern(d, i, j), i, j);
    if (trim && onTrim(i, j)) c = cloth(trim, i, j);
    if (!mask) return c;
    const filled = (x, y) => x >= EX && x < EX + 11 && y >= EY && y < EY + 12 && mask[y - EY][x - EX] === '#';
    if (filled(i, j)) {
      if (!filled(i, j - 1) || !filled(i - 1, j)) return mix(d.emblemColor, WHITE, 100);
      if (!filled(i, j + 1) || !filled(i + 1, j)) return mix(d.emblemColor, BLACK, 90);
      return d.emblemColor;
    }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (filled(i + dx, j + dy)) return mix(c, OUTLINE, 190);
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (filled(i + dx, j + dy)) n++;
    return n ? mix(c, d.emblemColor, Math.min(n * 12, 120)) : c;
  }

  /** The cape texture of a code (or a parsed design): RGBA bytes, 128×64 – null for an invalid code. */
  function pixels(code) {
    const d = typeof code === 'string' ? parse(code) : code;
    if (!d) return null;
    const out = new Uint8ClampedArray(W * H * 4);
    const mask = EMBLEMS[d.emblem];
    const trim = trimColor(d);
    const edge = trim ?? mix(d.base, BLACK, 80);
    const put = (x, y, c) => {
      const o = (y * W + x) * 4;
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = 255;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (x >= 2 && x < 22 && y >= 2 && y < 34) put(x, y, face(d, mask, trim, x - 2, y - 2)); // outside
        else if (x >= 24 && x < 44 && y >= 2 && y < 34) put(x, y, mix(cloth(pattern(d, x - 24, y - 2), x - 24, y - 2), BLACK, 110)); // inside
        else if ((x < 2 || (x >= 22 && x < 24)) && y >= 2 && y < 34) put(x, y, edge); // the sides
        else if (y < 2 && x >= 2 && x < 42) put(x, y, edge); // top and bottom
        else if (x >= 44 && x < 92 && y < 44) put(x, y, cloth(pattern(d, (x - 44) % FW, y % FH), (x - 44) % FW, y % FH)); // elytra
      }
    }
    return out;
  }

  /** FNV-1a over the pixels, as 8 hex digits – what the fixture compares. */
  function hash(px) {
    let h = 0x811c9dc5;
    for (let k = 0; k < px.length; k++) h = Math.imul(h ^ px[k], 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** A random design (rnd: () => [0, 1)), its emblem often the hammer. */
  function random(rnd = Math.random) {
    const pick = (list) => list[Math.floor(rnd() * list.length) % list.length];
    const emblems = DATA.emblems.map((e) => e.id);
    const sw = DATA.swatches;
    const base = pick(sw);
    let accent = pick(sw);
    if (accent === base) accent = sw[(sw.indexOf(base) + 5) % sw.length];
    return `${pick(PATTERNS)}-${base}-${accent}-${rnd() < 0.3 ? 'hammer' : pick(emblems)}-${pick(sw)}-${pick(Object.keys(TRIMS))}`;
  }

  /** The texture as a PNG data URL (renderer only – a canvas). '' for an invalid code. */
  function dataUrl(code) {
    const px = pixels(code);
    if (!px || typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(new ImageData(px, W, H), 0, 0);
    return canvas.toDataURL('image/png');
  }

  return { W, H, DATA, PATTERNS, parse, format, clean, pixels, hash, random, dataUrl, DEFAULT: DATA.default };
});
