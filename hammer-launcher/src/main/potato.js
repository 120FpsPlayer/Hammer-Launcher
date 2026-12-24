'use strict';

/**
 * „Potato graphics” (Optymalizacja): the game looks like a potato and has less to draw. It is a resource pack the
 * launcher makes on the player's own computer out of the game jar of that very Minecraft version – nothing of
 * Mojang's is in the launcher, the repository or on our website, and nothing is downloaded:
 *
 *   blocks    a solid 16×16 picture becomes 4×4 (each pixel the mean of what it covers); leaves become solid too;
 *   see-through blocks (glass, doors, plants, rails, torches…) keep their size and their holes – the models point at
 *             single pixels of them – and only their colours are made coarse;
 *   items     8×8 instead of 16×16, so an item lying on the ground or held in the hand has about half the edges;
 *   creatures, chests, beds, signs: coarse colours, the same size (their models are laid out on the picture);
 *   nothing moves: a moving texture is replaced by its first frame, so nothing is uploaded to the card every tick;
 *   grass blocks lose the second layer on their sides (four faces less on every one of them).
 *
 * Never touched: text, the interface, maps, the sky, particles, paintings, player skins – and the clock and the
 * compass, which would stop showing anything. The pack goes on top of the player's own packs in options.txt and only
 * its own entry is ever added or taken out again.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const png = require('./png');
const { crc32 } = require('./zipstream');
const { readZip } = require('./clientpack');

/** The pack's file in resourcepacks/ (hidden from the launcher's own list of packs – content.js). */
const PACK_FILE = 'Hammer-Potato.zip';
/** Raised whenever the pack is made differently: packs of an older make are made again. */
const MAKE = 1;

const TEXTURE = /^assets\/minecraft\/textures\/(blocks?|items?|entity)\/(.+)\.png$/;
/** Pictures that are no block, item or creature, that other pictures are cut out with, or that must stay exact. */
const SKIP = {
  block: /^(debug|destroy_stage)/,
  item: /(^|\/)(empty_|clock|compass|recovery_compass|light_|structure_void|barrier)|(_|\/)(overlay|trim)$|trim/,
  entity: /^(player\/|steve|alex|banner|shield|enchanted|end_portal|beacon_beam|cape|elytra|experience_orb|equipment\/trim|trident_riptide|.*glint)|trims?\//,
};
const GRASS_MODELS = ['grass_block', 'grass', 'grass_normal'].map((n) => `assets/minecraft/models/block/${n}.json`);

/* ── pictures ── */

/** Splits a picture into cells of `cell` pixels and calls fn(cell x, cell y, { r, g, b, a, cover, clear }) for each. */
function cells(img, cell, fn) {
  const { width, height, data } = img;
  for (let cy = 0; cy * cell < height; cy += 1) {
    for (let cx = 0; cx * cell < width; cx += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let weight = 0;
      let alpha = 0;
      let seen = 0;
      let n = 0;
      for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 1) {
        for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 1) {
          const i = (y * width + x) * 4;
          const a = data[i + 3];
          n += 1;
          if (!a) continue;
          seen += 1;
          alpha += a;
          weight += a;
          r += data[i] * a;
          g += data[i + 1] * a;
          b += data[i + 2] * a;
        }
      }
      fn(cx, cy, weight ? { r: Math.round(r / weight), g: Math.round(g / weight), b: Math.round(b / weight), a: Math.round(alpha / n), cover: seen / n } : { r: 0, g: 0, b: 0, a: 0, cover: 0 });
    }
  }
}

/** The mean colour of everything that is not see-through (what lies under holes – it must not shine through as black). */
function mean(img) {
  let all = { r: 0, g: 0, b: 0 };
  cells(img, Math.max(img.width, img.height), (x, y, c) => (x || y ? null : (all = c)));
  return all;
}

/** Fewer pixels. `keep` = from what share of filled pixels a new one is filled (null: transparency is averaged as it is). */
function shrink(img, cell, { keep = null, solid = false } = {}) {
  const width = Math.max(1, Math.ceil(img.width / cell));
  const height = Math.max(1, Math.ceil(img.height / cell));
  const data = Buffer.alloc(width * height * 4);
  const under = mean(img);
  cells(img, cell, (x, y, c) => {
    const i = (y * width + x) * 4;
    if (solid) {
      // leaves without holes: what showed between them was the dark inside of the tree
      const lit = 0.55 + 0.45 * c.cover;
      const from = c.cover ? c : under;
      data[i] = Math.round(from.r * lit);
      data[i + 1] = Math.round(from.g * lit);
      data[i + 2] = Math.round(from.b * lit);
      data[i + 3] = 255;
      return;
    }
    const filled = keep == null ? c.a > 0 : c.cover >= keep;
    const from = filled ? c : under;
    data[i] = from.r;
    data[i + 1] = from.g;
    data[i + 2] = from.b;
    data[i + 3] = keep == null ? c.a : filled ? 255 : 0;
  });
  return { width, height, data };
}

/** The same size and the same holes, only coarser colours. */
function coarse(img, cell) {
  const { width, height } = img;
  const data = Buffer.from(img.data);
  const under = mean(img);
  cells(img, cell, (cx, cy, c) => {
    for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += 1) {
      for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += 1) {
        const i = (y * width + x) * 4;
        const from = data[i + 3] ? c : under;
        data[i] = from.r;
        data[i + 1] = from.g;
        data[i + 2] = from.b;
      }
    }
  });
  return { width, height, data };
}

/** A moving texture is a strip of frames: its first one (meta: the parsed .mcmeta beside it). */
function firstFrame(img, meta) {
  const a = meta?.animation;
  if (!a) return img;
  const side = Math.min(img.width, img.height);
  const width = Number.isInteger(a.width) && a.width > 0 ? Math.min(a.width, img.width) : a.height ? img.width : side;
  const height = Number.isInteger(a.height) && a.height > 0 ? Math.min(a.height, img.height) : a.width ? img.height : side;
  const first = Array.isArray(a.frames) ? (typeof a.frames[0] === 'object' ? a.frames[0]?.index : a.frames[0]) : 0;
  const perRow = Math.max(1, Math.floor(img.width / width));
  const count = perRow * Math.max(1, Math.floor(img.height / height));
  const n = Number.isInteger(first) && first >= 0 && first < count ? first : 0;
  const [fx, fy] = [(n % perRow) * width, Math.floor(n / perRow) * height];
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) img.data.copy(data, y * width * 4, ((fy + y) * img.width + fx) * 4, ((fy + y) * img.width + fx + width) * 4);
  return { width, height, data };
}

/** One texture of the game as a potato, or null when it stays as it is. kind: 'block' | 'item' | 'entity'. */
function potato(kind, name, img, meta = null) {
  if (SKIP[kind].test(name)) return null;
  if (kind === 'item') return meta?.animation || Math.min(img.width, img.height) < 16 ? null : shrink(img, 2, { keep: 0.5 });
  if (kind === 'entity') return meta?.animation ? null : coarse(img, 2);
  const one = firstFrame(img, meta);
  // Four pixels across a block. Flowing water and lava are pictures of 32×32 a block shows half of: eight there.
  const side = Math.min(one.width, one.height);
  const cell = Math.max(1, Math.floor(side / (side > 16 ? 8 : 4)));
  if (cell < 2) return one === img ? null : one;
  if (/leaves/.test(name)) return shrink(one, cell, { solid: true });
  if (/^grass(_block)?_side$/.test(name)) {
    // Without the second layer (below) the rim of grass is not coloured by the biome any more: a shade darker, so it
    // neither shines in a dark forest nor looks burnt on a plain.
    const side4 = shrink(one, cell);
    for (let i = 0; i < side4.data.length; i += 4) if (side4.data[i + 1] > side4.data[i]) for (let k = 0; k < 3; k += 1) side4.data[i + k] = Math.round(side4.data[i + k] * 0.8);
    return side4;
  }
  let holes = false;
  for (let i = 3; i < one.data.length && !holes; i += 4) holes = one.data[i] === 0;
  return holes ? coarse(one, cell) : shrink(one, cell);
}

/* ── the pack ── */

const DESCRIPTION = 'Potato graphics – Hammer Launcher';

/**
 * The pack format of a game version: what the jar's own version.json says (1.14 and newer: a number, { resource } or
 * { resource_major, resource_minor }), else by the version – [major, minor].
 */
function packFormat(versionJson, mcVersion) {
  const v = versionJson?.pack_version;
  if (Number.isInteger(v)) return [v, 0];
  if (Number.isInteger(v?.resource)) return [v.resource, 0];
  if (Number.isInteger(v?.resource_major)) return [v.resource_major, Number.isInteger(v.resource_minor) ? v.resource_minor : 0];
  const minor = Number(/^1\.(\d+)/.exec(String(mcVersion ?? ''))?.[1] ?? 0);
  return [minor >= 13 ? 4 : minor >= 11 ? 3 : minor >= 9 ? 2 : 1, 0];
}

/** pack.mcmeta: from format 65 (Minecraft 1.21.9) a pack names the first and the last format it is for. */
const packMeta = ([major, minor]) => ({ pack: major >= 65 ? { description: DESCRIPTION, min_format: [major, minor], max_format: [major, minor] } : { pack_format: major, description: DESCRIPTION } });

/** The pack's little picture: a potato, of course. */
const ICON = ['................', '................', '.....ooooo......', '....obbbbbo.....', '...obllbbbbo....', '..obllbbbdbbo...', '..oblbbbbbbbbo..', '.obbbbdbbbbbbo..', '.obbbbbbbbbdbbo.', '.obbdbbbbbbbbbo.', '.obbbbbbblbbbbo.', '..obbbbdbbbbbo..', '...obbbbbbbdo...', '....ooobbboo....', '.......ooo......', '................'];
const ICON_COLORS = { o: [84, 52, 24, 255], b: [196, 146, 82, 255], l: [226, 184, 122, 255], d: [146, 98, 48, 255] };
function icon() {
  const data = Buffer.alloc(16 * 16 * 4);
  ICON.forEach((row, y) => [...row].forEach((c, x) => ICON_COLORS[c]?.forEach((v, i) => (data[(y * 16 + x) * 4 + i] = v))));
  return png.encode({ width: 16, height: 16, data });
}

/** A small zip of files kept as they are (the pictures are packed already): [[name, Buffer]] → Buffer. */
function zipOf(files) {
  const body = [];
  const directory = [];
  let at = 0;
  for (const [name, data] of files) {
    const label = Buffer.from(name, 'utf8');
    const crc = crc32(data) >>> 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6);
    head.writeUInt16LE(0x5a21, 12); // 1 January 2025 – the same bytes from the same game every time
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(label.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    head.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(at, 42);
    body.push(head, label, data);
    directory.push(entry, label);
    at += 30 + label.length + data.length;
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, ...directory, end]);
}

/**
 * The pack for one game version out of its jar (a Buffer): { zip, textures } – textures: how many pictures it has.
 * A picture that cannot be read is left out – the game then shows its own. `pause` (async) is awaited now and then,
 * so the launcher's window stays alive while it works.
 */
async function build(jar, { mcVersion = null, pause = () => new Promise((r) => setImmediate(r)) } = {}) {
  const { entries } = readZip(jar);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const read = (name) => {
    const e = byName.get(name);
    if (!e) return null;
    const method = e.record.readUInt16LE(10);
    const packed = e.record.readUInt32LE(20);
    const from = e.from + 30 + jar.readUInt16LE(e.from + 26) + jar.readUInt16LE(e.from + 28);
    const raw = jar.subarray(from, from + packed);
    return method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
  };
  const json = (name) => {
    try {
      const data = read(name);
      return data ? JSON.parse(data.toString('utf8').replace(/^﻿/, '')) : null;
    } catch {
      return null;
    }
  };
  const files = [
    ['pack.mcmeta', Buffer.from(`${JSON.stringify(packMeta(packFormat(json('version.json'), mcVersion)), null, 2)}\n`)],
    ['pack.png', icon()],
  ];
  let textures = 0;
  let rested = Date.now();
  for (const name of byName.keys()) {
    const m = TEXTURE.exec(name);
    if (!m) continue;
    const kind = m[1].replace(/s$/, '');
    if (SKIP[kind].test(m[2])) continue;
    try {
      const made = potato(kind, m[2], png.decode(read(name)), json(`${name}.mcmeta`));
      if (!made) continue;
      files.push([name, png.encode(made)]);
      textures += 1;
    } catch {
      // a picture we cannot read: the game's own stays
    }
    if (Date.now() - rested > 24) {
      await pause();
      rested = Date.now();
    }
  }
  if (!textures) throw new Error('w pliku gry nie ma tekstur');
  for (const name of GRASS_MODELS) {
    const model = json(name);
    const [cube, second, ...more] = model?.elements ?? [];
    const layer = second && !more.length && Object.values(second.faces ?? {}).every((f) => f?.texture === '#overlay');
    if (cube && layer) files.push([name, Buffer.from(JSON.stringify({ ...model, elements: [cube] }))]);
  }
  return { zip: zipOf(files), textures };
}

/* ── the pack in the game's list of resource packs ── */

const oldList = (mcVersion) => {
  const minor = /^1\.(\d+)/.exec(String(mcVersion ?? ''));
  return Boolean(minor && Number(minor[1]) < 13);
};
/** The pack's name in options.txt: „file/…” since Minecraft 1.13, the bare file name before. */
const packId = (mcVersion) => (oldList(mcVersion) ? PACK_FILE : `file/${PACK_FILE}`);
const isOurs = (id) => id === PACK_FILE || id === `file/${PACK_FILE}`;

function packList(value) {
  try {
    const list = JSON.parse(String(value ?? '[]'));
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : null;
  } catch {
    return null;
  }
}
/** Is the pack switched on in this value of `resourcePacks`? */
const listed = (value) => Boolean(packList(value)?.some(isOurs));

/**
 * The game's own name for „the resources inside the mods”. When the list does not name it, the loader puts it on the
 * very top – and Sodium brings leaves of its own that would then lie over ours (seen on 1.21.1). Named right below
 * our pack it stays where it was for everything else. A name the game does not know is simply dropped by it.
 */
const MOD_PACK = { fabric: 'fabric', quilt: 'fabric', forge: 'mod_resources', neoforge: 'mod_resources' };

/**
 * `resourcePacks` of options.txt with the pack on top of the list (the last entry wins) – the player's packs and their
 * order stay. null: nothing to change.
 */
function withPack(value, { mcVersion, loader } = {}) {
  const old = oldList(mcVersion);
  const rest = (packList(value) ?? []).filter((x) => !isOurs(x));
  if (!rest.length && !old) rest.push('vanilla');
  if (!old && MOD_PACK[loader] && !rest.includes(MOD_PACK[loader])) rest.push(MOD_PACK[loader]);
  const next = JSON.stringify([...rest, packId(mcVersion)]);
  return next === value ? null : next;
}

/**
 * The line for the time after the pack: `was`, letter for letter (null: there was no such line), as long as the player's
 * own packs are the ones from back then. Packs changed since stay as they are now – only without our entry and without
 * the mods' one when it was us who named it. undefined: our pack is not in the list, nothing to take out.
 */
function withoutPack(value, was) {
  const list = packList(value);
  if (!list?.some(isOurs)) return undefined;
  const mods = Object.values(MOD_PACK);
  const own = (l) => JSON.stringify((l ?? []).filter((x) => !isOurs(x) && x !== 'vanilla' && !mods.includes(x)));
  const before = packList(was);
  if (own(list) === own(before)) return was ?? null;
  return JSON.stringify(list.filter((x) => !isOurs(x) && (!mods.includes(x) || before?.includes(x))));
}

/**
 * The packs of this computer: one per game version, kept in <launcher>/cache/potato/ (made again when the launcher
 * makes them differently, or when „Miejsce na dysku” emptied the cache).
 *   ensure(mcVersion)          the file of the pack, made when it is not there – null when the game is not downloaded yet
 *   put(instance) / take(instance)   the pack into the instance's resourcepacks/ and out of it
 */
function createPotato({ paths }) {
  const folder = path.join(paths.cache, 'potato');
  const jarOf = (mcVersion) => path.join(paths.versions, String(mcVersion), `${mcVersion}.jar`);
  const plain = (mcVersion) => /^[\w.+-]{1,40}$/.test(String(mcVersion ?? '')) && !String(mcVersion).includes('..');
  const file = (mcVersion) => path.join(folder, `${mcVersion}-${MAKE}.zip`);
  const making = new Map(); // game version → the work in progress (two instances asking at once share it)

  async function ensure(mcVersion) {
    if (!plain(mcVersion)) return null;
    const target = file(mcVersion);
    if (fs.existsSync(target)) return target;
    if (!fs.existsSync(jarOf(mcVersion))) return null;
    if (!making.has(mcVersion)) {
      making.set(
        mcVersion,
        (async () => {
          const { zip } = await build(await fs.promises.readFile(jarOf(mcVersion)), { mcVersion });
          fs.mkdirSync(folder, { recursive: true });
          const tmp = `${target}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, zip);
          fs.renameSync(tmp, target);
          // packs of this version made the old way
          for (const f of fs.readdirSync(folder)) if (f.startsWith(`${mcVersion}-`) && f !== path.basename(target)) fs.rmSync(path.join(folder, f), { force: true });
          return target;
        })().finally(() => making.delete(mcVersion)),
      );
    }
    return making.get(mcVersion);
  }

  const inInstance = (instance) => path.join(instance.dir, 'resourcepacks', PACK_FILE);
  const same = (a, b) => {
    try {
      return fs.readFileSync(a).equals(fs.readFileSync(b));
    } catch {
      return false;
    }
  };
  /** → true when the pack is in the instance's folder; false when the game version is not downloaded yet. */
  async function put(instance) {
    const made = await ensure(instance.mcVersion);
    if (!made) return false;
    const target = inInstance(instance);
    if (!same(made, target)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(made, target);
    }
    return true;
  }
  function take(instance) {
    fs.rmSync(inInstance(instance), { force: true });
  }
  return { ensure, put, take, ready: (mcVersion) => plain(mcVersion) && (fs.existsSync(file(mcVersion)) || fs.existsSync(jarOf(mcVersion))) };
}

module.exports = { createPotato, build, icon, potato, shrink, coarse, firstFrame, packFormat, packMeta, withPack, withoutPack, listed, zipOf, PACK_FILE, MAKE };
