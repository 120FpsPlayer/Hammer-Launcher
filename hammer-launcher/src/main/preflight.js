'use strict';

/**
 * Optymalizacja → „Przed startem”: the few things about the computer and the instance that really spoil a game –
 * too little free memory for what the game was given, a disk that is nearly full, a view distance far beyond the
 * graphics card, a heavy resource pack on a weak card. Checked right before a start (one toast, once per launcher
 * run) and shown on the Optymalizacja page with a fix where one click can do it.
 *
 * Only what can be measured on this computer – no promises about FPS.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MB = 1024 ** 2;
const GB = 1024 ** 3;
const gb = (bytes) => `${(bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0).replace('.', ',').replace(/,0$/, '')} GB`;
const gbOfMb = (mb) => gb(mb * MB);

/** The view distance a card of this kind (optimizer.classifyGpu) usually copes with – above it the page warns. */
const VIEW_LIMIT = { software: 8, integrated: 12, unknown: 24, dedicated: 24, highend: 32 };
/** A comfortable view distance to go back to with one click. */
const VIEW_ADVISED = { software: 6, integrated: 10, unknown: 12, dedicated: 16, highend: 24 };
/** From which texture size (pixels per block side) a resource pack counts as heavy for a card of this kind. */
const PACK_LIMIT = { software: 64, integrated: 128, unknown: 256, dedicated: 256, highend: 512 };

/**
 * What stands in the way of a good start: [{ key, level: 'warning' | 'info', title, text, fix? }] – `fix`:
 * { kind: 'memory', value (MB), label } or { kind: 'view', value (chunks), label }.
 *   memoryMb    the heap the game will start with        advisedMb   what the launcher would pick itself
 *   totalMem / freeMem / diskFree   bytes (null = not known)
 *   viewDistance   options.txt renderDistance (null = the game's own default, not judged)
 *   gpuClass    optimizer.classifyGpu of the computer's cards
 *   packs       [{ name, size, resolution }] – the resource packs switched on in the game (heavyPacks below)
 */
function check({ memoryMb, advisedMb = null, totalMem = null, freeMem = null, diskFree = null, modCount = 0, viewDistance = null, gpuClass = 'unknown', packs = [] } = {}) {
  const found = [];
  const kind = gpuClass in VIEW_LIMIT ? gpuClass : 'unknown';
  const cardName = { software: 'bez karty graficznej', integrated: 'na zintegrowanej karcie', dedicated: 'na tej karcie', highend: 'nawet na mocnej karcie', unknown: 'na tym komputerze' }[kind];
  const memFix = advisedMb && advisedMb !== memoryMb ? { kind: 'memory', value: advisedMb, label: `Ustaw ${gbOfMb(advisedMb)}` } : null;

  // 1. Memory. More than about 70 % of the whole RAM for the game leaves Windows nothing to work with.
  if (memoryMb && totalMem && memoryMb * MB > totalMem * 0.7) {
    found.push({ key: 'ram-over', level: 'warning', title: `Gra ma ${gbOfMb(memoryMb)} z ${gb(totalMem)} całej pamięci`, text: 'Windows i inne programy też potrzebują miejsca. Gdy go zabraknie, system zrzuca pamięć na dysk i gra mocno przycina.', ...(memFix && { fix: memFix }) });
  } else if (memoryMb && freeMem != null && freeMem < (memoryMb + 768) * MB) {
    found.push({ key: 'ram-free', level: 'warning', title: `Wolne jest ${gb(freeMem)} pamięci, a gra dostaje ${gbOfMb(memoryMb)}`, text: 'Zamknij przeglądarkę i inne programy przed startem. Inaczej system zacznie zrzucać pamięć na dysk i gra będzie przycinać.' });
  }
  if (memoryMb && advisedMb && modCount >= 40 && memoryMb <= advisedMb - 1024) {
    found.push({ key: 'ram-mods', level: 'warning', title: `Mało pamięci na ${modCount} modów`, text: `Gra ma ${gbOfMb(memoryMb)}, a przy tylu modach zwykle potrzebuje około ${gbOfMb(advisedMb)}. Z za małą pamięcią przycina przy sprzątaniu pamięci albo się zamyka.`, ...(memFix && { fix: memFix }) });
  } else if (memoryMb && advisedMb && modCount < 40 && memoryMb >= advisedMb + 4096 && !found.some((f) => f.key === 'ram-over')) {
    found.push({ key: 'ram-much', level: 'info', title: `Gra ma ${gbOfMb(memoryMb)} – więcej, niż potrzebuje`, text: `Więcej pamięci nie daje więcej FPS. Z bardzo dużą pamięcią Java sprząta rzadziej, ale dłużej – stąd krótkie przycięcia. Przy ${modCount ? `${modCount} modach` : 'grze bez modów'} zwykle wystarcza ${gbOfMb(advisedMb)}.`, ...(memFix && { fix: memFix }) });
  }

  // 2. Disk: worlds, logs and downloads need room – a full disk can damage a world that is being saved.
  if (diskFree != null && diskFree < 1 * GB) {
    found.push({ key: 'disk', level: 'warning', title: `Na dysku zostało ${diskFree < GB ? `${Math.max(0, Math.round(diskFree / MB))} MB` : gb(diskFree)}`, text: 'Gra zapisuje świat i logi w trakcie gry. Na pełnym dysku zapis może się nie udać i świat może się uszkodzić. Zwolnij kilka GB, zanim zagrasz.' });
  } else if (diskFree != null && diskFree < 5 * GB) {
    found.push({ key: 'disk', level: 'info', title: `Dysk jest prawie pełny – wolne ${gb(diskFree)}`, text: 'Na razie wystarczy, ale nowe światy, mody i aktualizacje szybko to zjedzą. Warto zwolnić trochę miejsca.' });
  }

  // 3. View distance far beyond the card.
  const view = Number(viewDistance);
  if (Number.isFinite(view) && view > VIEW_LIMIT[kind]) {
    found.push({ key: 'view', level: kind === 'highend' || kind === 'unknown' ? 'info' : 'warning', title: `Zasięg widzenia ${view} – za dużo ${cardName}`, text: `Każde kilka chunków więcej to dużo więcej świata do narysowania i do trzymania w pamięci. Tutaj zwykle dobrze działa do ${VIEW_LIMIT[kind]}.`, fix: { kind: 'view', value: VIEW_ADVISED[kind], label: `Ustaw zasięg ${VIEW_ADVISED[kind]}` } });
  }

  // 4. A heavy resource pack on a card with little memory of its own.
  const heavy = packs.filter((p) => p?.resolution && p.resolution >= PACK_LIMIT[kind]);
  if (heavy.length) {
    const top = [...heavy].sort((a, b) => b.resolution - a.resolution)[0];
    found.push({ key: 'packs', level: kind === 'highend' ? 'info' : 'warning', title: `Paczka tekstur ${top.resolution}× – za ciężka ${cardName}`, text: `„${top.name}” ma tekstury ${top.resolution}×${top.resolution}. Takie tekstury zajmują pamięć karty graficznej – gdy jej zabraknie, gra przycina albo się zamyka. Lżejsza paczka (16× albo 32×) rozwiązuje sprawę.` });
  }
  return found;
}

/** The first bytes of one file inside a zip, read without loading the whole archive: { names, head(name, bytes) }. */
function openZip(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 66_000));
    fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    let end = -1;
    for (let i = tail.length - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        end = i;
        break;
      }
    }
    if (end < 0) return null;
    const dirSize = tail.readUInt32LE(end + 12);
    const dirAt = tail.readUInt32LE(end + 16);
    if (dirAt === 0xffffffff || dirSize > 32 * MB || dirAt + dirSize > size) return null; // zip64 or broken – not judged
    const dir = Buffer.alloc(dirSize);
    fs.readSync(fd, dir, 0, dirSize, dirAt);
    const entries = new Map();
    for (let p = 0; p + 46 <= dir.length && dir.readUInt32LE(p) === 0x02014b50; ) {
      const method = dir.readUInt16LE(p + 10);
      const packed = dir.readUInt32LE(p + 20);
      const nameLen = dir.readUInt16LE(p + 28);
      const extraLen = dir.readUInt16LE(p + 30);
      const commentLen = dir.readUInt16LE(p + 32);
      const at = dir.readUInt32LE(p + 42);
      entries.set(dir.toString('utf8', p + 46, p + 46 + nameLen), { method, packed, at });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return { entries, file };
  } finally {
    fs.closeSync(fd);
  }
}

function zipHead(zip, name, bytes = 32) {
  const e = zip.entries.get(name);
  if (!e || (e.method !== 0 && e.method !== 8)) return null;
  const fd = fs.openSync(zip.file, 'r');
  try {
    const local = Buffer.alloc(30);
    fs.readSync(fd, local, 0, 30, e.at);
    if (local.readUInt32LE(0) !== 0x04034b50) return null;
    const dataAt = e.at + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    const raw = Buffer.alloc(Math.min(e.packed, e.method === 0 ? bytes : 4096));
    fs.readSync(fd, raw, 0, raw.length, dataAt);
    if (e.method === 0) return raw;
    return zlib.inflateRawSync(raw, { finishFlush: zlib.constants.Z_SYNC_FLUSH }).subarray(0, bytes);
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/** The width of a PNG from its first bytes – null when it is not one. */
const pngWidth = (head) => (head && head.length >= 24 && head.readUInt32BE(0) === 0x89504e47 && head.toString('latin1', 12, 16) === 'IHDR' ? head.readUInt32BE(16) : null);

/** Block textures every pack that redraws the world has – their width is the pack's „×”. */
const SAMPLES = ['stone', 'dirt', 'cobblestone', 'oak_planks', 'planks_oak', 'sand', 'grass_block_side', 'grass_side', 'oak_log', 'log_oak'];
const sampleNames = SAMPLES.flatMap((n) => [`assets/minecraft/textures/block/${n}.png`, `assets/minecraft/textures/blocks/${n}.png`]);

/** The texture size of one resource pack (a .zip or a folder): 16, 32, … – null when it has no block textures. */
function packResolution(full) {
  try {
    if (fs.statSync(full).isDirectory()) {
      const widths = sampleNames.map((n) => {
        const file = path.join(full, n);
        if (!fs.existsSync(file)) return null;
        const fd = fs.openSync(file, 'r');
        try {
          const head = Buffer.alloc(32);
          fs.readSync(fd, head, 0, 32, 0);
          return pngWidth(head);
        } finally {
          fs.closeSync(fd);
        }
      });
      return Math.max(0, ...widths.filter(Boolean)) || null;
    }
    const zip = openZip(full);
    if (!zip) return null;
    let names = sampleNames.filter((n) => zip.entries.has(n));
    if (!names.length) names = [...zip.entries.keys()].filter((n) => /^assets\/minecraft\/textures\/blocks?\/[^/]+\.png$/.test(n)).slice(0, 6);
    return Math.max(0, ...names.map((n) => pngWidth(zipHead(zip, n))).filter(Boolean)) || null;
  } catch {
    return null;
  }
}

/** The resource packs switched on in options.txt (`resourcePacks:["vanilla","file/Pack.zip"]`): their file names. */
function enabledPacks(optionsValue) {
  let list;
  try {
    list = JSON.parse(String(optionsValue ?? '[]'));
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((x) => typeof x === 'string').map((x) => x.replace(/^file\//, '')).filter((x) => x && !['vanilla', 'fabric', 'programmer_art', 'high_contrast', 'mod_resources', 'server'].includes(x) && !x.includes(':'));
}

/**
 * The switched-on resource packs of an instance with their texture size: [{ name, size, resolution }]. Read once per
 * file and size (a pack does not change between two looks at the page).
 */
const packCache = new Map();
function packsOf(instanceDir, optionsValue) {
  const out = [];
  for (const name of enabledPacks(optionsValue).slice(0, 24)) {
    const full = path.join(instanceDir, 'resourcepacks', path.basename(name));
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    const key = `${full}|${stat.size}|${stat.mtimeMs}`;
    if (!packCache.has(key)) {
      if (packCache.size > 500) packCache.clear();
      packCache.set(key, packResolution(full));
    }
    out.push({ name: path.basename(name).replace(/\.zip$/i, ''), size: stat.isDirectory() ? null : stat.size, resolution: packCache.get(key) });
  }
  return out;
}

/** Free bytes on the disk a folder is on – null when the system does not say. */
function diskFreeOf(dir) {
  try {
    const s = fs.statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

/**
 * The names of the files inside a zip or jar – from its directory at the end of the file alone (a few kilobytes are
 * read, never the whole archive). null when the file is no zip we can read.
 */
function zipNames(file) {
  try {
    const zip = openZip(file);
    return zip ? new Set(zip.entries.keys()) : null;
  } catch {
    return null;
  }
}

module.exports = { check, packsOf, packResolution, enabledPacks, diskFreeOf, pngWidth, zipNames, VIEW_LIMIT, VIEW_ADVISED, PACK_LIMIT };
