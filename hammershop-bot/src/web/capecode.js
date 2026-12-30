'use strict';

/**
 * Codes of designed capes (Kreator peleryny – Hammer+, or bought in the Sklep as cape/design). A design is no picture but a short code the
 * launcher and Hammer Client draw the same cape from. Two kinds:
 *   - the first Kreator: pattern-base-accent-emblem-emblemColour-trim (hammer-client/tools/gen_capedesign.py),
 *   - the one with layers (30 December): "k2" + the ground + up to 16 shapes, each with a place, a size, a turn, a colour and a look – described
 *     in hammer-launcher/src/renderer/js/capedesign2.js (hammer-client/tools/gen_capedesign2.py).
 * The website draws nothing: it only checks that a code is one Hammer Client can draw. test/capecode.test.js compares the lists and the
 * numbers here with what the mod carries.
 */
const FIRST = Object.freeze({
  patterns: ['solid', 'gradient', 'stripes', 'vstripes', 'split', 'diagonal', 'checker', 'chevron', 'dots', 'stars'],
  emblems: ['none', 'hammer', 'star', 'heart', 'sword', 'crown', 'diamond', 'bolt', 'skull', 'flame', 'moon'],
  trims: ['none', 'gold', 'silver', 'accent', 'dark'],
});
const FIRST_CODE = /^([a-z]+)-[0-9a-f]{6}-[0-9a-f]{6}-([a-z]+)-[0-9a-f]{6}-([a-z]+)$/;

/** How many of each the layered Kreator has (a code names them by their place in the list). */
const LAYERED = Object.freeze({ patterns: 34, frames: 12, shapes: 87, layers: 16 });
const HEAD = 24;
const LAYER = 20;
const LAYERED_CODE = /^k2[0-9a-z]{2}[0-9a-f]{12}[1-5][0-9a-z][0-9a-f]{6}(?:-[0-9a-z]{12}[0-9a-f]{6}[0-9a-z]{2})*$/;
const MAX_CODE = HEAD + LAYERED.layers * (LAYER + 1);

const number = (code, at, len) => parseInt(code.slice(at, at + len), 36);

/** Its frame – 18 more in the code says that it lies under the shapes. */
const frameOf = (code) => number(code, 17, 1) % 18;

/** The layers of a "k2" code – null when Hammer Client could not draw it. */
function layersOf(code) {
  if (typeof code !== 'string' || code.length > MAX_CODE || !LAYERED_CODE.test(code)) return null;
  if (number(code, 2, 2) >= LAYERED.patterns || frameOf(code) >= LAYERED.frames) return null;
  const layers = [];
  for (let at = HEAD + 1; at < code.length; at += LAYER + 1) {
    const [shape, x, y, w, h, turn] = [0, 2, 4, 6, 8, 10].map((o) => number(code, at + o, 2));
    if (shape >= LAYERED.shapes || x > 160 || y > 208 || w < 3 || w > 240 || h < 3 || h > 240 || turn > 359 || number(code, at + 18, 2) > 255) return null;
    layers.push({ shape, w, h, colour: code.slice(at + 12, at + 18) });
  }
  return layers;
}

/** Is this a design code the newest Hammer Client can draw? */
function valid(code) {
  if (typeof code !== 'string') return false;
  if (code.startsWith('k2')) return layersOf(code) !== null;
  const m = code.length <= 64 ? FIRST_CODE.exec(code) : null;
  return Boolean(m) && FIRST.patterns.includes(m[1]) && FIRST.emblems.includes(m[2]) && FIRST.trims.includes(m[3]);
}

/** The place of a pattern / a shape in the layered lists → its like in the first Kreator. */
const PATTERN_LIKE = Object.freeze({
  1: 'gradient', 2: 'split', 3: 'gradient', 4: 'gradient', 6: 'stripes', 7: 'vstripes', 8: 'split', 9: 'gradient', 10: 'vstripes', 11: 'checker', 12: 'diagonal', 13: 'diagonal',
  14: 'checker', 15: 'checker', 16: 'chevron', 17: 'chevron', 18: 'stripes', 19: 'dots', 21: 'stars', 26: 'checker', 29: 'gradient', 30: 'gradient', 32: 'stars', 33: 'dots',
});
const EMBLEM_LIKE = Object.freeze({ 11: 'star', 12: 'star', 13: 'star', 21: 'moon', 30: 'heart', 31: 'hammer', 32: 'crown', 33: 'diamond', 34: 'bolt', 35: 'skull', 36: 'flame', 51: 'sword', 52: 'sword' });
const TRIMS = Object.freeze({ gold: 'e0a92e', silver: 'c3ccd6', dark: '1a1412' });

const away = (a, b) => [0, 2, 4].reduce((sum, k) => sum + (parseInt(a.slice(k, k + 2), 16) - parseInt(b.slice(k, k + 2), 16)) ** 2, 0);

/**
 * What a Hammer Client from before the layers is told: a design of the first kind that comes near – the colours, a pattern like it, the
 * biggest sign it knows and the trim of the nearest colour. A code of the first kind stays as it is.
 */
function forOlder(code) {
  if (!code.startsWith('k2')) return code;
  const [base, accent, frame] = [code.slice(4, 10), code.slice(10, 16), code.slice(18, 24)];
  const sign = (layersOf(code) ?? []).filter((l) => EMBLEM_LIKE[l.shape]).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const trim = frameOf(code) === 0 ? 'none' : [...Object.entries(TRIMS), ['accent', accent]].sort((a, b) => away(a[1], frame) - away(b[1], frame))[0][0];
  return [PATTERN_LIKE[number(code, 2, 2)] ?? 'solid', base, accent, sign ? EMBLEM_LIKE[sign.shape] : 'none', sign?.colour ?? accent, trim].join('-');
}

module.exports = { FIRST, LAYERED, PATTERN_LIKE, EMBLEM_LIKE, TRIMS, MAX_CODE, valid, forOlder };
