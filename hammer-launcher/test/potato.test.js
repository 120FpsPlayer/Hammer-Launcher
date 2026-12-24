'use strict';

/* „Potato graphics”: the resource pack the launcher makes out of the player's own game jar (potato.js) and the small
   PNG reader / writer under it (png.js). The „game” here is a jar made up in the test – never Mojang's pictures. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const AdmZip = require('adm-zip');
const png = require('../src/main/png');
const { createPotato, build, icon, potato, firstFrame, packFormat, packMeta, withPack, withoutPack, listed, PACK_FILE } = require('../src/main/potato');
const { createPaths } = require('../src/main/paths');
const { crc32 } = require('../src/main/zipstream');
const { createContent } = require('../src/main/content');
const { tmpDir } = require('./helpers');

/** A picture from a function of (x, y) → [r, g, b, a]. */
function picture(width, height, at) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(at(x, y), (y * width + x) * 4);
  return { width, height, data };
}
const pixel = (img, x, y) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

/** A PNG of any colour type and depth, written by hand: rows = [[sample, …], …] (samples of one pixel after another). */
function rawPng({ width, height, depth, type, rows, palette = null, trns = null, filter = 0 }) {
  const chunk = (name, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(name, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, tail]);
  };
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const line = Math.ceil((width * channels * depth) / 8);
  const packed = rows.map((samples) => {
    const out = Buffer.alloc(line);
    samples.forEach((v, i) => {
      if (depth === 16) out.writeUInt16BE(v, i * 2);
      else out[(i * depth) >> 3] |= v << (8 - depth - ((i * depth) & 7));
    });
    return out;
  });
  const step = Math.max(1, (channels * depth) >> 3);
  const raw = Buffer.concat(packed.map((row, y) => {
    const out = Buffer.alloc(line + 1);
    out[0] = filter;
    for (let x = 0; x < line; x += 1) {
      const left = x >= step ? row[x - step] : 0;
      const up = y ? packed[y - 1][x] : 0;
      const corner = y && x >= step ? packed[y - 1][x - step] : 0;
      const p = left + up - corner;
      const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
      out[x + 1] = row[x] - [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][filter];
    }
    return out;
  }));
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = depth;
  head[9] = type;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []), ...(trns ? [chunk('tRNS', Buffer.from(trns))] : []), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

test('PNG: every colour type and depth the game uses is read, with every row filter', () => {
  const two = (rows, more) => png.decode(rawPng({ width: 2, height: 2, rows, ...more }));
  assert.deepEqual([...two([[0, 3], [1, 2]], { type: 0, depth: 2 }).data], [0, 0, 0, 255, 255, 255, 255, 255, 85, 85, 85, 255, 170, 170, 170, 255]);
  assert.deepEqual(pixel(two([[0, 1], [1, 0]], { type: 3, depth: 1, palette: [10, 20, 30, 200, 100, 50], trns: [0] }), 0, 0), [10, 20, 30, 0]);
  assert.deepEqual(pixel(two([[0, 1], [1, 0]], { type: 3, depth: 4, palette: [10, 20, 30, 200, 100, 50], trns: [0] }), 1, 0), [200, 100, 50, 255]);
  assert.deepEqual(pixel(two([[7, 90, 8, 255], [9, 0, 10, 128]], { type: 4, depth: 8 }), 1, 1), [10, 10, 10, 128]);
  assert.deepEqual(pixel(two([[0xff00, 0, 0x8000, 1, 2, 3], [4, 5, 6, 7, 8, 9]], { type: 2, depth: 16 }), 0, 0), [255, 0, 128, 255]);
  assert.deepEqual(pixel(two([[5, 9], [5, 5]], { type: 0, depth: 8, trns: [0, 9] }), 1, 0), [9, 9, 9, 0], 'one colour named as see-through');
  const img = picture(7, 5, (x, y) => [x * 30, y * 50, (x * y * 13) % 256, (x + y) % 3 ? 255 : 90]);
  for (const filter of [0, 1, 2, 3, 4]) {
    const rows = Array.from({ length: 5 }, (_, y) => [...img.data.subarray(y * 28, (y + 1) * 28)]);
    assert.deepEqual(png.decode(rawPng({ width: 7, height: 5, type: 6, depth: 8, rows, filter })).data, img.data, `filter ${filter}`);
  }
  assert.deepEqual(png.decode(png.encode(img)).data, img.data, 'there and back');
  const solid = picture(3, 3, () => [1, 2, 3, 255]);
  assert.equal(png.encode(solid)[25], 2, 'no alpha channel when nothing is see-through');
  for (const bad of [Buffer.alloc(0), Buffer.from('GIF89a'), png.encode(solid).subarray(0, 40)]) assert.throws(() => png.decode(bad));
});

const checker = (n) => picture(16, 16, (x, y) => ((Math.floor(x / n) + Math.floor(y / n)) % 2 ? [200, 100, 0, 255] : [0, 100, 200, 255]));

test('blocks: a solid picture becomes 4×4, see-through ones keep their size and holes, leaves become solid', () => {
  const stone = potato('block', 'stone', checker(1));
  assert.deepEqual([stone.width, stone.height, ...pixel(stone, 2, 1)], [4, 4, 100, 100, 100, 255], 'the mean of what a pixel covers');
  // glass: a frame with nothing inside
  const glass = picture(16, 16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? [220, 240, 250, 255] : [0, 0, 0, 0]));
  const g = potato('block', 'glass', glass);
  assert.deepEqual([g.width, g.height], [16, 16]);
  for (let i = 3; i < g.data.length; i += 4) assert.equal(g.data[i], glass.data[i], 'every hole is where it was');
  assert.deepEqual(pixel(g, 8, 8).slice(0, 3), [220, 240, 250], 'no black under the holes – it would shine through at the edges');
  // a stick two pixels wide in the middle (a torch): the model points at exactly those pixels
  const torch = picture(16, 16, (x, y) => (x > 6 && x < 9 && y > 5 ? [120, 80, 40, 255] : [0, 0, 0, 0]));
  assert.deepEqual(pixel(potato('block', 'torch', torch), 7, 10), [120, 80, 40, 255]);
  const leaves = potato('block', 'oak_leaves', picture(16, 16, (x, y) => ((x + y) % 2 ? [100, 200, 100, 255] : [0, 0, 0, 0])));
  assert.equal(leaves.width, 4);
  for (let i = 3; i < leaves.data.length; i += 4) assert.equal(leaves.data[i], 255);
  assert.ok(pixel(leaves, 1, 1)[1] < 200 && pixel(leaves, 1, 1)[1] > 100, 'a little darker than the leaf itself');
  // coloured glass, ice, water: thin everywhere – fewer pixels, the same see-through
  assert.deepEqual(pixel(potato('block', 'ice', picture(16, 16, () => [10, 20, 30, 120])), 3, 3), [10, 20, 30, 120]);
  assert.equal(potato('block', 'destroy_stage_3', checker(2)), null);
});

test('moving textures stand still: the first frame only – flowing water keeps its double size', () => {
  const strip = picture(16, 64, (x, y) => [Math.floor(y / 16) * 60, 0, 0, 255]);
  const still = potato('block', 'lava_still', strip, { animation: { frametime: 2 } });
  assert.deepEqual([still.width, still.height, ...pixel(still, 0, 0)], [4, 4, 0, 0, 0, 255]);
  assert.deepEqual(pixel(firstFrame(strip, { animation: { frames: [2, 1, 0] } }), 5, 5), [120, 0, 0, 255], 'the frame the animation begins with');
  assert.deepEqual(pixel(firstFrame(strip, { animation: { frames: [{ index: 3, time: 5 }] } }), 5, 5), [180, 0, 0, 255]);
  const flow = potato('block', 'water_flow', picture(32, 128, () => [180, 180, 180, 180]), { animation: {} });
  assert.deepEqual([flow.width, flow.height], [8, 8]);
  // the clock and the compass of old versions are strips the game itself turns: they stay
  assert.equal(potato('item', 'clock', strip, { animation: {} }), null);
  assert.equal(potato('item', 'some_moving_item', strip, { animation: {} }), null);
});

test('items 8×8, creatures coarse at the same size – text, interface and skins are not even looked at', async () => {
  const sword = potato('item', 'diamond_sword', picture(16, 16, (x, y) => (Math.abs(x + y - 15) < 2 ? [50, 220, 220, 255] : [0, 0, 0, 0])));
  assert.deepEqual([sword.width, sword.height], [8, 8]);
  assert.equal(pixel(sword, 0, 7)[3], 255);
  assert.equal(pixel(sword, 0, 0)[3], 0);
  const cow = potato('entity', 'cow/cow', picture(64, 32, (x) => [x % 2 ? 200 : 0, 0, 0, 255]));
  assert.deepEqual([cow.width, cow.height, ...pixel(cow, 9, 9)], [64, 32, 100, 0, 0, 255]);
  for (const [kind, name] of [['entity', 'steve'], ['entity', 'player/wide/steve'], ['entity', 'banner/cross'], ['entity', 'beacon_beam'], ['item', 'compass_07'], ['item', 'clock_00'], ['item', 'empty_armor_slot_helmet'], ['entity', 'elytra'], ['entity', 'equipment/wings/elytra']]) {
    if (name.startsWith('equipment/wings')) continue; // (its picture is an ordinary one, only the trims are cut-outs)
    assert.equal(potato(kind, name, checker(2)), null, name);
  }
});

const grass = { parent: 'block/block', textures: { side: 'block/grass_block_side', overlay: 'block/grass_block_side_overlay' }, elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { up: { texture: '#top' }, north: { texture: '#side' } } }, { from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: '#overlay', tintindex: 0 } } }] };
/** A made-up game jar. */
function gameJar({ pack = { resource: 34, data: 48 }, folder = ['block', 'item'], grassModel = grass } = {}) {
  const zip = new AdmZip();
  const add = (name, data) => zip.addFile(name, Buffer.isBuffer(data) ? data : Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)));
  const tex = 'assets/minecraft/textures';
  if (pack != null) add('version.json', { id: 'test', pack_version: pack });
  add(`${tex}/${folder[0]}/stone.png`, png.encode(checker(2)));
  add(`${tex}/${folder[0]}/lava_still.png`, png.encode(picture(16, 64, () => [200, 90, 10, 255])));
  add(`${tex}/${folder[0]}/lava_still.png.mcmeta`, { animation: { frametime: 2 } });
  add(`${tex}/${folder[0]}/broken.png`, 'not a picture');
  add(`${tex}/${folder[1]}/apple.png`, png.encode(checker(4)));
  add(`${tex}/entity/cow/cow.png`, png.encode(picture(64, 32, () => [90, 60, 40, 255])));
  add(`${tex}/gui/icons.png`, png.encode(checker(2)));
  add(`${tex}/font/ascii.png`, png.encode(checker(2)));
  add(`${tex}/painting/kebab.png`, png.encode(checker(2)));
  add('assets/minecraft/models/block/grass_block.json', grassModel);
  add('net/minecraft/client/Main.class', 'code');
  return zip.toBuffer();
}

test('the pack: only blocks, items and creatures, the format of that very game, grass without its second layer', async () => {
  const { zip, textures } = await build(gameJar(), { mcVersion: '1.21.1' });
  const pack = new AdmZip(zip);
  for (const e of pack.getEntries()) assert.equal(crc32(e.getData()) >>> 0, e.header.crc, `${e.entryName}: a sound archive`);
  assert.deepEqual(pack.getEntries().map((e) => e.entryName).sort(), ['assets/minecraft/models/block/grass_block.json', 'assets/minecraft/textures/block/lava_still.png', 'assets/minecraft/textures/block/stone.png', 'assets/minecraft/textures/entity/cow/cow.png', 'assets/minecraft/textures/item/apple.png', 'pack.mcmeta', 'pack.png']);
  assert.equal(textures, 4, 'the picture nobody can read is left to the game');
  assert.deepEqual(JSON.parse(pack.readAsText('pack.mcmeta')), { pack: { pack_format: 34, description: 'Potato graphics – Hammer Launcher' } });
  const model = JSON.parse(pack.readAsText('assets/minecraft/models/block/grass_block.json'));
  assert.deepEqual([model.elements.length, model.parent, model.textures], [1, grass.parent, grass.textures]);
  assert.equal(png.decode(pack.readFile('assets/minecraft/textures/block/lava_still.png')).height, 4);
  assert.deepEqual(await build(gameJar(), { mcVersion: '1.21.1' }), { zip, textures }, 'the same game – the same bytes');
  // a grass block made differently one day: its model is left alone
  const other = await build(gameJar({ grassModel: { ...grass, elements: [grass.elements[0], { ...grass.elements[1], faces: { north: { texture: '#side' } } }] } }));
  assert.ok(!new AdmZip(other.zip).getEntry('assets/minecraft/models/block/grass_block.json'));
  await assert.rejects(build(new AdmZip().toBuffer()), /nie ma tekstur|zip/);
});

test('the pack format: from the jar, for old games by the version – and the new way of writing it from 65', () => {
  assert.deepEqual(packFormat({ pack_version: 6 }, '1.16.5'), [6, 0]);
  assert.deepEqual(packFormat({ pack_version: { resource: 15, data: 15 } }, '1.20.1'), [15, 0]);
  assert.deepEqual(packFormat({ pack_version: { resource_major: 104, resource_minor: 2, data_major: 1, data_minor: 0 } }, '26.4.1'), [104, 2]);
  assert.deepEqual(['1.8.9', '1.10.2', '1.12.2', '1.13.2'].map((v) => packFormat(null, v)[0]), [1, 2, 3, 4]);
  assert.deepEqual(packMeta([104, 2]).pack, { description: 'Potato graphics – Hammer Launcher', min_format: [104, 2], max_format: [104, 2] });
  assert.equal(packMeta([64, 0]).pack.pack_format, 64);
});

test('options.txt: the pack goes on top and comes off again – the player’s packs and their order stay', () => {
  const id = `file/${PACK_FILE}`;
  const at = (mcVersion, loader = 'fabric') => ({ mcVersion, loader });
  assert.equal(withPack(undefined, at('1.21.1', 'vanilla')), JSON.stringify(['vanilla', id]));
  assert.equal(withPack(undefined, at('1.21.1')), JSON.stringify(['vanilla', 'fabric', id]), 'over what the mods bring – Sodium has leaves of its own');
  const mine = '["vanilla","fabric","file/Ładna paczka.zip","file/Druga.zip"]';
  const on = withPack(mine, at('1.21.1'));
  assert.deepEqual(JSON.parse(on), ['vanilla', 'fabric', 'file/Ładna paczka.zip', 'file/Druga.zip', id]);
  assert.equal(withPack(on, at('1.21.1')), null, 'already on top');
  assert.equal(withoutPack(on, mine), mine);
  assert.equal(withoutPack(mine, mine), undefined, 'nothing of ours in there');
  // word for word what stood there, however the game wrote its own list since („[]” and no „fabric” on 26.4.1)
  for (const was of [null, '[]', '["vanilla"]', '["fabric","vanilla"]', '[ ]', 'nonsense']) {
    assert.equal(withoutPack(withPack(was, at('26.4.1')), was), was);
    assert.equal(withoutPack(JSON.stringify(['vanilla', id]), was), was);
  }
  // packs the player changed since stay – only our entry goes, and the mods' one that was named because of it
  const added = JSON.stringify(['vanilla', 'fabric', 'file/Nowa.zip', id]);
  assert.equal(withoutPack(added, '["vanilla"]'), '["vanilla","file/Nowa.zip"]');
  assert.equal(withoutPack(added, '["vanilla","fabric"]'), '["vanilla","fabric","file/Nowa.zip"]', 'named by the player: it stays');
  assert.equal(withoutPack(JSON.stringify(['vanilla', id]), '["vanilla","file/Stara.zip"]'), '["vanilla"]', 'a pack the player took off does not come back');
  assert.equal(withPack('["Stara.zip"]', at('1.8.9')), JSON.stringify(['Stara.zip', PACK_FILE]), 'before 1.13 the bare file name');
  assert.equal(withPack('[]', at('1.8.9', 'forge')), JSON.stringify([PACK_FILE]));
  assert.equal(withoutPack('nonsense', null), undefined, 'a line nobody can read is left alone');
  assert.deepEqual([listed(on), listed(mine), listed(null)], [true, false, false]);
});

test('one pack per game version in the cache, made once, copied into the instance and hidden from its list of packs', async () => {
  const paths = createPaths(tmpDir());
  const dir = tmpDir();
  const p = createPotato({ paths });
  const instance = { dir, mcVersion: '1.21.1', loader: 'fabric' };
  assert.equal(await p.put(instance), false, 'the game is not on this computer yet');
  assert.equal(p.ready('1.21.1'), false);
  fs.mkdirSync(path.join(paths.versions, '1.21.1'), { recursive: true });
  fs.writeFileSync(path.join(paths.versions, '1.21.1', '1.21.1.jar'), gameJar());
  assert.deepEqual(await Promise.all([p.put(instance), p.put({ ...instance, dir: tmpDir() })]), [true, true]);
  const made = await p.ensure('1.21.1');
  assert.ok(made.startsWith(path.join(paths.cache, 'potato')));
  const target = path.join(dir, 'resourcepacks', PACK_FILE);
  assert.ok(fs.readFileSync(target).equals(fs.readFileSync(made)));
  // no list of packs shows it, so nobody deletes, shares or updates it by accident
  fs.writeFileSync(path.join(dir, 'resourcepacks', 'Moja.zip'), new AdmZip().toBuffer());
  assert.deepEqual(createContent({ modrinth: {} }).list(instance, 'resourcepack').map((x) => x.file), ['Moja.zip']);
  p.take(instance);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'resourcepacks')), ['Moja.zip']);
  for (const bad of ['../x', '', null, 'a/b']) assert.equal(await p.ensure(bad), null);
  // the little picture on the page is the pack's own
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'potato.png')).equals(icon()));
});
