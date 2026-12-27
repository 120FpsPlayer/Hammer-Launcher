'use strict';
/* „Przekuwanie” – what a reforged thing looks like: how its colour is laid over a picture, which extras a kind of thing
   takes, the specks and the engraved text. One place for the window (js/figure3d.js, views/reforge.js) and the main
   process (reforge.js). Hammer Client works a colour out the same way (hammer-client … core/ForgeColor) – the numbers of
   test/fixtures/forge-colors.json tie the two together. */

((root, make) => {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_FORGE = make();
})(typeof window === 'undefined' ? globalThis : window, () => {
  /** The four extras, in the order they stand on the page. */
  const EXTRAS = ['color', 'glow', 'specks', 'text'];
  /** What a thing may give off. */
  const SPECKS = ['sparks', 'snow', 'hearts', 'stars', 'bubbles', 'leaves', 'notes', 'embers'];
  const ITEM_SLOTS = ['sword', 'pickaxe', 'axe', 'bow', 'shield', 'trident'];
  /** The kinds of things that can be reforged. (Not: titles, entrances, graffiti, emotes.) */
  const KINDS = ['cape', 'wings', 'halo', 'hat', 'pet', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura', 'trail', ...ITEM_SLOTS];
  const TEXT_MAX = 12;
  /** 1–12 characters: letters (the Polish ones too), digits, space, „-”, „_” and „!”. */
  const TEXT = /^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż \-_!]{1,12}$/;
  const HEX = /^[0-9a-f]{6}$/;

  /** The extras a kind of thing takes: a trail only its colour, the engraving only what is held in the hand. */
  const extrasOf = (kind) => (!KINDS.includes(kind) ? [] : kind === 'trail' ? ['color'] : EXTRAS.filter((x) => x !== 'text' || ITEM_SLOTS.includes(kind)));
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
  /** A reforging, checked part by part: { has, color, glow, specks, text } – null when nothing of it is left. */
  function clean(raw, kind = null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const may = kind ? extrasOf(kind) : EXTRAS;
    const has = EXTRAS.filter((x) => may.includes(x) && Array.isArray(raw.has) && raw.has.includes(x));
    const on = (x, v) => (has.includes(x) ? v : null);
    const out = { has, color: on('color', hex(raw.color)), glow: on('glow', hex(raw.glow)), specks: on('specks', SPECKS.includes(raw.specks) ? raw.specks : null), text: on('text', text(raw.text)) };
    return has.length ? out : null;
  }
  /** Is there anything to see of it? */
  const shows = (forge) => Boolean(forge && (forge.color || forge.glow || forge.specks || forge.text));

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

  return { EXTRAS, SPECKS, KINDS, ITEM_SLOTS, TEXT_MAX, extrasOf, hex, text, clean, shows, recolor, hsv, rgb };
});
