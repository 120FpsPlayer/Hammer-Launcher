'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { check, packsOf, packResolution, enabledPacks, diskFreeOf, pngWidth, zipNames, VIEW_LIMIT, VIEW_ADVISED, PACK_LIMIT } = require('../src/main/preflight');
const { tmpDir } = require('./helpers');

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const fine = { memoryMb: 4096, advisedMb: 4096, totalMem: 16 * GB, freeMem: 10 * GB, diskFree: 80 * GB, modCount: 20, viewDistance: 12, gpuClass: 'dedicated', packs: [] };
const keys = (found) => found.map((f) => f.key);
const one = (found, key) => found.find((f) => f.key === key);

/** The first bytes of a PNG that is `width` pixels wide. */
function png(width) {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(width, 20);
  return head;
}

test('preflight: a computer and an instance that are fine get no warning', () => {
  assert.deepEqual(check(fine), []);
  assert.deepEqual(check({}), []);
  assert.deepEqual(check(), []);
  // what cannot be read is not judged
  assert.deepEqual(check({ memoryMb: 4096 }), []);
});

test('preflight: memory – more than the computer can give, too little free, too little for the mods, far too much', () => {
  const over = check({ ...fine, memoryMb: 12288 });
  assert.deepEqual(keys(over), ['ram-over']);
  assert.deepEqual([over[0].level, over[0].fix], ['warning', { kind: 'memory', value: 4096, label: 'Ustaw 4 GB' }]);
  assert.match(over[0].title, /^Gra ma 12 GB z 16 GB całej pamięci$/);

  const free = check({ ...fine, freeMem: 3.1 * GB });
  assert.deepEqual(keys(free), ['ram-free']);
  assert.match(free[0].title, /^Wolne jest 3,1 GB pamięci, a gra dostaje 4 GB$/);
  assert.deepEqual(check({ ...fine, freeMem: 4.9 * GB }), [], 'the game’s memory and a little spare are free');

  const mods = check({ ...fine, memoryMb: 3072, advisedMb: 5632, modCount: 120 });
  assert.deepEqual(keys(mods), ['ram-mods']);
  assert.deepEqual(mods[0].fix, { kind: 'memory', value: 5632, label: 'Ustaw 5,5 GB' });
  assert.match(mods[0].title, /^Mało pamięci na 120 modów$/);
  assert.deepEqual(check({ ...fine, memoryMb: 3072, advisedMb: 4096, modCount: 39 }), [], 'few mods: the advice alone is no warning');
  assert.deepEqual(check({ ...fine, memoryMb: 5120, advisedMb: 5632, modCount: 120 }), [], 'half a gigabyte under the advice is fine');

  const much = check({ ...fine, memoryMb: 8192, totalMem: 32 * GB, freeMem: 20 * GB });
  assert.deepEqual([keys(much), much[0].level], [['ram-much'], 'info']);
  assert.deepEqual(keys(check({ ...fine, memoryMb: 14336 })), ['ram-over'], 'one memory note at a time');
});

test('preflight: the disk – nearly full is a note, under 1 GB a warning', () => {
  assert.deepEqual([one(check({ ...fine, diskFree: 3.8 * GB }), 'disk').level, one(check({ ...fine, diskFree: 3.8 * GB }), 'disk').title], ['info', 'Dysk jest prawie pełny – wolne 3,8 GB']);
  assert.deepEqual([one(check({ ...fine, diskFree: 400 * MB }), 'disk').level, one(check({ ...fine, diskFree: 400 * MB }), 'disk').title], ['warning', 'Na dysku zostało 400 MB']);
  assert.deepEqual(check({ ...fine, diskFree: 5 * GB }), []);
  assert.deepEqual(check({ ...fine, diskFree: null }), []);
  assert.ok(diskFreeOf(tmpDir()) > 0);
  assert.equal(diskFreeOf(path.join(tmpDir(), 'no', 'such', 'folder')), null);
});

test('preflight: render distance by graphics card, with a one-click value', () => {
  for (const kind of Object.keys(VIEW_LIMIT)) {
    assert.deepEqual(keys(check({ ...fine, gpuClass: kind, viewDistance: VIEW_LIMIT[kind] })), [], `${kind}: the limit itself is fine`);
    const found = one(check({ ...fine, gpuClass: kind, viewDistance: VIEW_LIMIT[kind] + 1 }), 'view');
    assert.deepEqual(found.fix, { kind: 'view', value: VIEW_ADVISED[kind], label: `Ustaw zasięg ${VIEW_ADVISED[kind]}` });
    assert.ok(VIEW_ADVISED[kind] <= VIEW_LIMIT[kind]);
    assert.equal(found.level, kind === 'highend' || kind === 'unknown' ? 'info' : 'warning');
  }
  assert.equal(one(check({ ...fine, gpuClass: 'integrated', viewDistance: 24 }), 'view').title, 'Zasięg widzenia 24 – za dużo na zintegrowanej karcie');
  assert.deepEqual(check({ ...fine, viewDistance: null }), [], 'options.txt without the key (the game’s default) is not judged');
  assert.deepEqual(keys(check({ ...fine, gpuClass: 'kosmos', viewDistance: 30 })), ['view'], 'an unknown kind of card counts as „unknown”');
});

test('preflight: a heavy resource pack on a weak card', () => {
  const packs = [{ name: 'Faithful 64x', size: 1, resolution: 64 }, { name: 'Ultra 512x', size: 1, resolution: 512 }, { name: 'Bez tekstur', size: 1, resolution: null }];
  const weak = one(check({ ...fine, gpuClass: 'integrated', packs }), 'packs');
  assert.deepEqual([weak.level, weak.title], ['warning', 'Paczka tekstur 512× – za ciężka na zintegrowanej karcie']);
  assert.match(weak.text, /^„Ultra 512x” ma tekstury 512×512\./);
  assert.equal(one(check({ ...fine, gpuClass: 'highend', packs }), 'packs').level, 'info');
  assert.deepEqual(check({ ...fine, gpuClass: 'integrated', packs: packs.slice(0, 1) }), [], '64× is light everywhere but without a card');
  assert.deepEqual(keys(check({ ...fine, gpuClass: 'software', viewDistance: 6, packs: packs.slice(0, 1) })), ['packs']);
  assert.ok(PACK_LIMIT.software < PACK_LIMIT.integrated && PACK_LIMIT.integrated < PACK_LIMIT.highend);
});

test('preflight: the texture size of a pack is read from a few bytes – zip (stored and deflated) and folder', () => {
  assert.deepEqual([pngWidth(png(512)), pngWidth(Buffer.from('nope')), pngWidth(null)], [512, null, null]);
  const dir = tmpDir();
  const packs = path.join(dir, 'resourcepacks');
  fs.mkdirSync(packs, { recursive: true });
  // a deflated zip with the usual block names (the picture is padded so that deflate really packs it)
  const big = new AdmZip();
  big.addFile('pack.mcmeta', Buffer.from('{}'));
  big.addFile('assets/minecraft/textures/block/stone.png', Buffer.concat([png(256), Buffer.alloc(5000, 7)]));
  big.addFile('assets/minecraft/textures/block/dirt.png', Buffer.concat([png(128), Buffer.alloc(5000, 7)]));
  big.writeZip(path.join(packs, 'Duza.zip'));
  // a pack of an old game version (textures/blocks) and one with unusual names
  const old = new AdmZip();
  old.addFile('assets/minecraft/textures/blocks/planks_oak.png', png(32));
  old.writeZip(path.join(packs, 'Stara.zip'));
  const odd = new AdmZip();
  odd.addFile('assets/minecraft/textures/block/copper_grate.png', png(64));
  odd.addFile('assets/minecraft/textures/item/apple.png', png(1024));
  odd.writeZip(path.join(packs, 'Dziwna.zip'));
  // an unpacked folder
  fs.mkdirSync(path.join(packs, 'Folder', 'assets', 'minecraft', 'textures', 'block'), { recursive: true });
  fs.writeFileSync(path.join(packs, 'Folder', 'assets', 'minecraft', 'textures', 'block', 'oak_planks.png'), png(16));
  fs.writeFileSync(path.join(packs, 'Zepsuta.zip'), 'to nie jest zip');
  const of = (name) => packResolution(path.join(packs, name));
  assert.deepEqual([of('Duza.zip'), of('Stara.zip'), of('Dziwna.zip'), of('Folder'), of('Zepsuta.zip'), of('Brak.zip')], [256, 32, 64, 16, null, null]);

  // only the packs switched on in options.txt count; the game's own entries and mods' packs are skipped
  assert.deepEqual(enabledPacks('["vanilla","fabric","file/Duza.zip","file/Folder","mod:sodium","programmer_art"]'), ['Duza.zip', 'Folder']);
  assert.deepEqual([enabledPacks('to nie json'), enabledPacks('{"a":1}'), enabledPacks(undefined)], [[], [], []]);
  const found = packsOf(dir, '["vanilla","file/Duza.zip","file/Folder","file/NieMa.zip","file/../../etc"]');
  assert.deepEqual(found.map((p) => [p.name, p.resolution]), [['Duza', 256], ['Folder', 16]]);
  assert.equal(one(check({ ...fine, gpuClass: 'integrated', packs: found }), 'packs').title, 'Paczka tekstur 256× – za ciężka na zintegrowanej karcie');
});

test('preflight: the list of files in a jar is read from its end – however big the jar is', () => {
  const dir = tmpDir();
  const zip = new AdmZip();
  zip.addFile('fabric.mod.json', Buffer.from('{"id":"x"}'));
  zip.addFile('assets/big.bin', Buffer.alloc(3 * 1024 * 1024, 1));
  zip.addFile('META-INF/MANIFEST.MF', Buffer.from('Manifest-Version: 1.0\n'));
  zip.writeZip(path.join(dir, 'mod.jar'));
  assert.deepEqual([...zipNames(path.join(dir, 'mod.jar'))].sort(), ['META-INF/MANIFEST.MF', 'assets/big.bin', 'fabric.mod.json']);
  fs.writeFileSync(path.join(dir, 'text.jar'), 'not a zip at all');
  fs.writeFileSync(path.join(dir, 'empty.jar'), '');
  assert.deepEqual([zipNames(path.join(dir, 'text.jar')), zipNames(path.join(dir, 'empty.jar')), zipNames(path.join(dir, 'missing.jar'))], [null, null, null]);
});
