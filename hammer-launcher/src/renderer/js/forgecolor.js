'use strict';
/* „Przekuwanie” – what a reforged thing looks like: how its colour is laid over a picture, which extras a kind of thing
   takes, the specks and the engraved text. One place for the window (js/figure3d.js, views/reforge.js) and the main
   process (reforge.js). Hammer Client works a colour out the same way (hammer-client … core/ForgeColor) – the numbers of
   test/fixtures/forge-colors.json tie the two together. */

((root, make) => {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_FORGE = make();
})(typeof window === 'undefined' ? globalThis : window, () => {
  /** The extras, in the order they stand on the page (the last place: words on an item, a name for a pet). */
  const EXTRAS = ['color', 'glow', 'specks', 'text', 'name'];
  /** What a thing may give off. */
  const SPECKS = ['sparks', 'snow', 'hearts', 'stars', 'bubbles', 'leaves', 'notes', 'embers'];
  const ITEM_SLOTS = ['sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident'];
  /** The kinds of things that can be reforged. (Not: titles, entrances, graffiti, emotes.) */
  const KINDS = ['cape', 'wings', 'halo', 'hat', 'pet', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'trail', ...ITEM_SLOTS];
  const TEXT_MAX = 12;
  /** 1–12 characters: letters (the Polish ones too), digits, space, „-”, „_” and „!”. */
  const TEXT = /^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż \-_!]{1,12}$/;
  const NAME_MAX = 16; // a pet's own name: the same characters
  const HEX = /^[0-9a-f]{6}$/;

  /** The extras a kind of thing takes: a trail only its colour, the engraving only what is held in the hand, a name only a pet. */
  const extrasOf = (kind) => (!KINDS.includes(kind) ? [] : kind === 'trail' ? ['color'] : EXTRAS.filter((x) => (x === 'text' ? ITEM_SLOTS.includes(kind) : x !== 'name' || kind === 'pet')));
  /** „#FF9F43” → „ff9f43”; null for what is no colour. */
  const hex = (v) => {
    const s = typeof v === 'string' ? v.trim().replace(/^#/, '').toLowerCase() : '';
    return HEX.test(s) ? s : null;
  };
  /** The engraving as it may stand: single spaces, none at the ends – null when it holds anything else. */
  const text = (v) => {
    const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    return s && TEXT.test(s) ? s : null;
  };
  /** A pet's name as it may stand – null when it holds anything else. */
  const name = (v) => {
    const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    return s && s.length <= NAME_MAX && [...s].every((c) => TEXT.test(c)) ? s : null;
  };
  /**
   * Where the engraving may stand on each item, in 1/16 of a block on the item itself – the same numbers as Hammer Client's
   * (core/ItemMesh PLACES; test/reforge.test.js compares them): the middle x, y, the way the words run (degrees), the longest
   * and the tallest they may be, how far they may move along that way and across it, the usual place across (−100 … 100).
   */
  const PLACES = { sword: [9.9, 9.9, 45, 10.2, 2.7, 3, 1.1, 0], pickaxe: [6.7, 6.7, 45, 9.4, 2.4, 3.4, 2.2, 0], axe: [6.3, 6.3, 45, 8.8, 2.4, 3.8, 2.6, 0], bow: [6.6, 9.4, 45, 9.5, 2.3, 2.6, 1.8, 0], shield: [0, 0, 0, 9.4, 3.2, 2.6, 8.8, 75], trident: [0, -2.4, 90, 7.4, 1.5, 5.4, 0.4, 0] };
  /** The chosen place [along, across, size] – −100 … 100 each way and 70 … 130 %; null for the usual one (and for nonsense). */
  const at = (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isInteger) && Math.abs(v[0]) <= 100 && Math.abs(v[1]) <= 100 && v[2] >= 70 && v[2] <= 130 ? [...v] : null);
  const SIZE = [70, 130];
  const usual = (slot) => [0, PLACES[slot]?.[7] ?? 0, 100];
  /**
   * Where words of that size stand on an item: { x, y (the middle), turn (radians), scale }. wide: how long they are at 100 %.
   * They move only as far as they still lie on the thing – long words less than short ones.
   */
  function place(slot, value, wide) {
    const p = PLACES[slot];
    if (!p) return null;
    const [along, across, size] = at(value) ?? usual(slot);
    const scale = Math.min(size / 100, (p[3] + 1.6) / Math.max(0.1, wide));
    const far = Math.min(p[5], Math.max(0.4, (p[3] + 1.6 - wide * scale) / 2 + p[5] * 0.35));
    const [a, b] = [(along / 100) * far, (across / 100) * p[6]];
    const turn = (p[2] * Math.PI) / 180;
    return { x: p[0] + a * Math.cos(turn) - b * Math.sin(turn), y: p[1] + a * Math.sin(turn) + b * Math.cos(turn), turn, scale };
  }
  /** A reforging, checked part by part: { has, color, glow, specks, text, at? (where the words stand), name?, tint? (a pet's name and its colour) } – null when nothing of it is left. */
  function clean(raw, kind = null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const may = kind ? extrasOf(kind) : EXTRAS;
    const has = EXTRAS.filter((x) => may.includes(x) && Array.isArray(raw.has) && raw.has.includes(x));
    const on = (x, v) => (has.includes(x) ? v : null);
    const out = { has, color: on('color', hex(raw.color)), glow: on('glow', hex(raw.glow)), specks: on('specks', SPECKS.includes(raw.specks) ? raw.specks : null), text: on('text', text(raw.text)) };
    if (out.text && at(raw.at)) out.at = at(raw.at);
    if (has.includes('name')) out.name = name(raw.name);
    if (out.name && hex(raw.tint)) out.tint = hex(raw.tint);
    return has.length ? out : null;
  }
  /** Is there anything to see of it? */
  const shows = (forge) => Boolean(forge && (forge.color || forge.glow || forge.specks || forge.text || forge.name));

  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  /** [hue 0–6, saturation 0–1, value 0–1] of red, green and blue 0–1. */
  function hsv(r, g, b) {
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    let h = 0;
    if (d > 0) {
      if (max === r) h = (g - b) / d;
      else if (max === g) h = 2 + (b - r) / d;
      else h = 4 + (r - g) / d;
      if (h < 0) h += 6;
    }
    return [h, max > 0 ? d / max : 0, max];
  }
  /** Red, green and blue 0–1 of a hue 0–6, a saturation and a value. */
  function rgb(h, s, v) {
    const i = Math.floor(h) % 6;
    const f = h - Math.floor(h);
    const p = v * (1 - s);
    const q = v * (1 - s * f);
    const t = v * (1 - s * (1 - f));
    return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  }
  const parts = (color) => [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);

  /**
   * Lays a colour over pixels (RGBA, 8 bits each) in place: the hue is the colour's own; the saturation 0.35 of the
   * pixel's and 0.75 of the colour's; the brightness follows the picture, so every shade and edge stays; what is nearly
   * white (a highlight) keeps 70 % of itself. A colour without a hue of its own (white, a grey) leaves every pixel its
   * own hue. Transparency is never touched.
   */
  function recolor(data, color) {
    const c = hex(color);
    if (!c) return data;
    const [h, cs, cv] = hsv(...parts(c));
    const grey = cs === 0;
    const lift = 0.55 + 0.6 * cv;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const [own, s, v] = hsv(r, g, b);
      let out = rgb(grey ? own : h, clamp(0.35 * s + 0.75 * cs), clamp(v * lift));
      if (s < 0.12 && v > 0.85) out = [0.7 * r + 0.3 * out[0], 0.7 * g + 0.3 * out[1], 0.7 * b + 0.3 * out[2]];
      data[i] = Math.floor(out[0] * 255 + 0.5);
      data[i + 1] = Math.floor(out[1] * 255 + 0.5);
      data[i + 2] = Math.floor(out[2] * 255 + 0.5);
    }
    return data;
  }

  return { EXTRAS, SPECKS, KINDS, ITEM_SLOTS, TEXT_MAX, NAME_MAX, name, SIZE, PLACES, at, usual, place, extrasOf, hex, text, clean, shows, recolor, hsv, rgb };
});
