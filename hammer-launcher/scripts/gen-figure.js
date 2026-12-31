'use strict';

/**
 * The models of the 3D figure (src/renderer/js/figure3d.js), taken from Hammer Client itself – never drawn a second time:
 *
 *   node scripts/gen-figure.js          writes src/renderer/assets/figure/
 *
 *   models.js            window.HS_FIGURE = { items, trails, capes, skins } – the boxes of cosmetics.json (what is as usual
 *                        left out; by '<slot>/<id>' – things of a season share an id across slots), the 3D shields and
 *                        tridents, how each cape and item skin moves
 *   textures.js          window.HS_FIGURE_PICS = { 'c/<file>': data URL, 'i/<id>': data URL } – the pictures of cosmetics and item skins
 *   season-<n>.js        window.HS_FIGURE_SEASON[n] – the same pictures of what season n gives, loaded when one of them is
 *                        worn or shown (models.js `from` says which picture is in which season)
 *   season-<id>.js       window.HS_FIGURE_SEASON['<id>'] – the same for one thing of the Sklep whose light moves (the big wings):
 *                        six or eight pictures that nobody who does not look at it has to wait for
 *   season-items-<look>.js  … and for the item skins of one look (sword_fire, bow_fire …)
 *   ../emotes/props.js   window.HS_EMOTE_PROPS = { items, pics } – what some emotes hold (a guitar, a drum kit), for js/emoteshow.js
 *   capes/<id>.js        window.HS_FIGURE_CAPES['<id>'] – one cape each, loaded when it is worn: only the part of the
 *                        picture a cape shows (the elytra beside it is left out)
 *
 * They are scripts with data URLs because the window runs from file://: a picture loaded from there may be shown but not
 * read, and WebGL refuses it. test/figure.test.js compares these files with the mod's – after a change to a cosmetic, an
 * item skin or a cape in hammer-client run this script and commit what it wrote.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { decode } = require('../src/main/png');
const { crc32 } = require('../src/main/zipstream');

const MOD = path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient');
const OUT = path.join(__dirname, '..', 'src', 'renderer', 'assets', 'figure');
/** The part of a cape picture (64 × 32 units) the cape itself uses: the unfolded 10 × 16 × 1 box. */
const CAPE = { w: 22, h: 17 };
/** What the figure cannot wear: a prop belongs to an emote; what stands round a boat and on a horse is shown as a picture (assets/rides). */
const SKIP = ['prop', 'boat', 'horse'];
/** … and worn things an emote puts on whoever has none of their own (EmoteEffects.propItem). */
const ALSO_PROPS = ['shoes/s2skates'];

const json = (...p) => JSON.parse(fs.readFileSync(path.join(MOD, ...p), 'utf8'));
const picture = (...p) => fs.readFileSync(path.join(MOD, 'textures', ...p));
const dataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const round = (v) => (Array.isArray(v) ? v.map(round) : typeof v === 'number' ? Number(v.toFixed(4)) : v);

/** One item of cosmetics.json without what is as usual – the short names are read back in figure3d.js (itemOf). */
function shortItem(item) {
  const zero = (a) => !a || a.every((v) => !v);
  return {
    s: item.slot,
    t: item.texture,
    d: item.density,
    ...(item.glow && { l: 1 }),
    ...(item.move === 'walk' && { m: 1 }),
    ...(item.gait && { g: item.gait }),
    ...(item.hover && { h: item.hover }),
    ...(item.wing && { w: item.wing }),
    ...(item.season && { season: item.season }),
    ...(item.file && { f: item.file }),
    ...(item.frames > 1 && { n: item.frames, fps: item.fps ?? 10 }),
    p: item.parts.map((p) => ({
      b: p.bone,
      o: round(p.pivot),
      ...(!zero(p.rot) && { r: round(p.rot) }),
      ...(p.scale !== undefined && p.scale !== 1 && { s: round(p.scale) }),
      ...(p.anim && { a: p.anim }),
      ...(p.parent !== undefined && p.parent >= 0 && { u: p.parent }),
      ...(p.phase && { f: round(p.phase) }),
      ...(p.rate !== undefined && p.rate !== 1 && { v: round(p.rate) }),
      ...(p.glow !== undefined && { l: p.glow ? 1 : 0 }),
      ...(p.clear && { c: 1 }),
      ...(p.arms && { w: p.arms }),
      x: p.boxes.map((b) => [...round(b.origin), ...round(b.size), ...round(b.uv), ...(b.inflate || b.mirror ? [round(b.inflate ?? 0)] : []), ...(b.mirror ? [1] : [])]),
    })),
  };
}

/**
 * A look of the elytra (textures/elytra/<id>.png: frames under one another, each the piece of the game's texture the two wings
 * show): the game's own two boxes, the right one the mirror of the left. Every second frame does for a figure this small.
 */
function elytraOf(e, pics) {
  const { width, height, data } = decode(picture('elytra', `${e.id}.png`));
  const h = height / e.frames;
  const n = e.frames > 4 ? Math.floor(e.frames / 2) : e.frames;
  const every = e.frames / n;
  for (let f = 0; f < n; f += 1) {
    const from = f * every * h * width * 4;
    pics[`c/${e.id}${f ? `_f${f}` : ''}`] = dataUrl(small({ width, height: h, data: Buffer.from(data.subarray(from, from + h * width * 4)) }));
  }
  const wing = (side) => ({ b: 'body', o: [side * 5, 0, 2], a: side > 0 ? 'elytraL' : 'elytraR', x: [[side > 0 ? -10 : 0, 0, 0, 10, 20, 2, 0, 0, 1, ...(side > 0 ? [] : [1])]] });
  return { s: 'elytra', t: [width, h], d: width / 24, ...(n > 1 && { n, fps: round(e.fps / every) }), p: [wing(1), wing(-1)] };
}

/** How an item skin's picture moves: { n (frames under one another), ms (each) }. */
function motionOf(id, buf) {
  const { width, height } = decode(buf);
  const n = Math.max(1, Math.round(height / width));
  if (n === 1) return null;
  const meta = path.join(MOD, 'textures', 'item', `${id}.png.mcmeta`);
  const ticks = fs.existsSync(meta) ? (JSON.parse(fs.readFileSync(meta, 'utf8')).animation?.frametime ?? 1) : 1;
  return { n, ms: ticks * 50 };
}

/** An item skin: { slot, n?, ms?, glow?, model? } – model: the boxes of a shield or a trident; the others are their picture, a pixel thick. */
function skinOf(slot, id, pics) {
  const file = path.join(MOD, 'models', 'item', `${id}.json`);
  const model = JSON.parse(fs.readFileSync(file, 'utf8'));
  const buf = picture('item', `${id}.png`);
  pics[`i/${id}`] = dataUrl(buf);
  const out = { slot, ...motionOf(id, buf) };
  if (!model.elements) return out;
  const glowId = `${id}_glow`;
  if (fs.existsSync(path.join(MOD, 'textures', 'item', `${glowId}.png`))) {
    pics[`i/${glowId}`] = dataUrl(picture('item', `${glowId}.png`));
    out.glow = 1;
  }
  const show = (name) => {
    const d = model.display?.[name];
    return d && { r: d.rotation ?? [0, 0, 0], t: d.translation ?? [0, 0, 0], s: d.scale ?? [1, 1, 1] };
  };
  out.model = {
    right: show('thirdperson_righthand'),
    left: show('thirdperson_lefthand'),
    boxes: model.elements.map((e) => ({
      f: round(e.from),
      t: round(e.to),
      ...(e.rotation && { r: [e.rotation.axis, e.rotation.angle, ...round(e.rotation.origin)] }),
      ...(e.light_emission || e.shade === false ? { l: 1 } : {}),
      u: Object.fromEntries(Object.entries(e.faces).map(([side, f]) => [side[0], [...round(f.uv), ...(f.texture === '#glow' ? [1] : [])]])),
    })),
  };
  return out;
}

/** A PNG as small as it gets without a library: a palette when 256 colours do, else the row filter that leaves the least per row. */
function small({ width, height, data }) {
  const colours = new Map();
  const index = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height && colours.size <= 256; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const c = data.readUInt32BE((y * width + x) * 4);
      if (!colours.has(c)) colours.set(c, colours.size);
      index[y * (width + 1) + 1 + x] = colours.get(c);
    }
  }
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)) >>> 0, 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const file = (type, raw, ...more) => {
    head[9] = type;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...more, chunk('IDAT', zlib.deflateSync(raw, { level: 9, memLevel: 9 })), chunk('IEND', Buffer.alloc(0))]);
  };
  if (colours.size <= 256) {
    const list = [...colours.keys()];
    const palette = Buffer.from(list.flatMap((c) => [(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255]));
    return file(3, index, chunk('PLTE', palette), chunk('tRNS', Buffer.from(list.map((c) => c & 255))));
  }
  let alpha = false;
  for (let i = 3; i < data.length && !alpha; i += 4) alpha = data[i] !== 255;
  const n = alpha ? 4 : 3;
  const line = width * n;
  const flat = Buffer.alloc(line * height);
  for (let i = 0; i < width * height; i += 1) data.copy(flat, i * n, i * 4, i * 4 + n);
  const raw = Buffer.alloc((line + 1) * height);
  const tries = [0, 1, 2, 3, 4].map(() => Buffer.alloc(line));
  for (let y = 0; y < height; y += 1) {
    const sums = [0, 0, 0, 0, 0];
    for (let x = 0; x < line; x += 1) {
      const v = flat[y * line + x];
      const a = x >= n ? flat[y * line + x - n] : 0;
      const b = y ? flat[(y - 1) * line + x] : 0;
      const c = y && x >= n ? flat[(y - 1) * line + x - n] : 0;
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c];
      for (let f = 0; f < 5; f += 1) {
        const d = (v - guess[f]) & 255;
        tries[f][x] = d;
        sums[f] += d < 128 ? d : 256 - d;
      }
    }
    const best = sums.indexOf(Math.min(...sums));
    raw[y * (line + 1)] = best;
    tries[best].copy(raw, y * (line + 1) + 1);
  }
  return file(alpha ? 6 : 2, raw);
}

/** The cape of a picture (every frame of a moving one), cut to what the cape shows: { png, frames }. */
function capeOf(buf, frames = 1) {
  const { width, height, data } = decode(buf);
  const k = width / 64;
  const w = CAPE.w * k;
  const h = CAPE.h * k;
  const step = height / frames;
  const out = Buffer.alloc(w * h * frames * 4);
  for (let f = 0; f < frames; f += 1) {
    for (let y = 0; y < h; y += 1) data.copy(out, (f * h + y) * w * 4, (f * step + y) * width * 4, ((f * step + y) * width + w) * 4);
  }
  return { png: small({ width: w, height: h * frames, data: out }), width: w, height: h * frames, data: out };
}

/** Everything the script writes: { 'models.js': text, 'textures.js': text, 'capes/<id>.js': text … }. */
function build() {
  const cosmetics = json('cosmetics.json');
  const pics = {};
  const seasons = {}; // { n – or the id of a thing with moving pictures: { key: data URL } }
  const of = (n) => (n ? (seasons[n] ??= {}) : pics);
  const items = {};
  const props = { items: {}, pics: {} };
  for (const item of cosmetics.items) {
    if (item.slot === 'prop' || ALSO_PROPS.includes(`${item.slot}/${item.id}`)) {
      props.items[`${item.slot}/${item.id}`] = shortItem(item);
      for (let n = 0; n < Math.max(1, item.frames ?? 1); n += 1) {
        const name = n ? `${item.file ?? item.id}_f${n}` : item.file ?? item.id;
        props.pics[name] = dataUrl(picture('cosmetics', `${name}.png`));
      }
    }
    if (SKIP.includes(item.slot)) continue;
    // (an id is only one within its slot – cape, wings and a pet of a season share theirs; the file's name is its own)
    items[`${item.slot}/${item.id}`] = shortItem(item);
    const file = item.file ?? item.id;
    for (let n = 0; n < Math.max(1, item.frames ?? 1); n += 1) {
      const name = n ? `${file}_f${n}` : file;
      of(item.season || (item.frames > 1 ? item.id : 0))[`c/${name}`] = dataUrl(picture('cosmetics', `${name}.png`));
    }
  }
  for (const e of json('elytra.json').elytra) items[`elytra/${e.id}`] = elytraOf(e, of(e.id));
  const skins = {};
  const held = json('itemskins.json'); // { sword: [ids] …, season: { id: n } }
  for (const [slot, ids] of Object.entries(held)) if (Array.isArray(ids)) for (const id of ids) skins[id] = skinOf(slot, id, of(held.season?.[id] || `items-${id.split('_').pop()}`));
  const moving = Object.fromEntries((cosmetics.capes ?? []).map((c) => [c.id, { n: c.frames, fps: c.fps }]));
  const still = json('capes.json').map((c) => c.id);
  const capes = Object.fromEntries([...new Set([...still, ...Object.keys(moving)])].map((id) => [id, moving[id] ?? {}]));
  const trails = Object.fromEntries((cosmetics.trails ?? []).map((t) => [t.id, t.particles]));
  const HEAD = '// Made by scripts/gen-figure.js from hammer-client – do not edit by hand.\n';
  const lines = (o) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
  const from = Object.fromEntries(Object.entries(seasons).flatMap(([n, list]) => Object.keys(list).map((key) => [key, Number(n) || n])));
  const files = {
    'models.js': `${HEAD}window.HS_FIGURE={\nitems:{\n${lines(items)}\n},\nskins:{\n${lines(skins)}\n},\ntrails:{\n${lines(trails)}\n},\ncapes:${JSON.stringify(capes)},\nfrom:${JSON.stringify(from)}\n};\n`,
    '../emotes/props.js': `${HEAD}window.HS_EMOTE_PROPS={\nitems:{\n${lines(props.items)}\n},\npics:{\n${lines(props.pics)}\n}\n};\n`,
    'textures.js': `${HEAD}window.HS_FIGURE_PICS={\n${lines(pics)}\n};\n`,
    ...Object.fromEntries(Object.entries(seasons).map(([n, list]) => [`season-${n}.js`, `${HEAD}(window.HS_FIGURE_SEASON??={})[${JSON.stringify(Number(n) || n)}]={\n${lines(list)}\n};\n`])),
  };
  const pixels = {};
  for (const id of Object.keys(capes)) {
    const cape = capeOf(picture('capes', `${id}.png`), capes[id].n ?? 1);
    pixels[id] = cape;
    files[`capes/${id}.js`] = `${HEAD}(window.HS_FIGURE_CAPES??={})[${JSON.stringify(id)}]=${JSON.stringify(dataUrl(cape.png))};\n`;
  }
  return { files, capes: pixels };
}

if (require.main === module) {
  const { files } = build();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'capes'), { recursive: true });
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), text);
  const size = Object.values(files).reduce((n, t) => n + t.length, 0);
  console.log(`${Object.keys(files).length} files, ${Math.round(size / 1024)} KB → ${path.relative(process.cwd(), OUT)}`);
}

module.exports = { build, OUT, MOD, CAPE };
