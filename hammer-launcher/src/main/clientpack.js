'use strict';

/**
 * Hammer Client in the installer: 22 jars, one per Minecraft version, and most of each is the same – the capes, the
 * skies, the cosmetics' textures. Packed as they are, every new cape weighs 22 times. So the installer carries what all
 * jars have in common ONCE (hammer-client-shared-<version>.zip, named in versions.json as `shared`) and the jars
 * without it; the launcher joins the two into the whole jar when it puts the mod into an instance (hammerclient.js).
 *
 *   split(dir)          packs a folder of whole jars that way, in place (scripts/pack-client.js, run by CI before the
 *                       live tests and before the installer is made). Every jar is joined again and compared first.
 *   join(jar, shared)   the whole jar again, as a Buffer.
 *
 * Entries are moved as the bytes they are (still compressed), so joining is copying – a few milliseconds.
 */

const fs = require('node:fs');
const path = require('node:path');

const END = 0x06054b50; // end of central directory
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const EMPTY_END = 22;

/** { entries: [{ name, crc, size, from, to (its bytes in the file), record (its line in the directory) }], start (where the directory begins) } */
function readZip(buf) {
  let end = -1;
  for (let i = buf.length - EMPTY_END; i >= Math.max(0, buf.length - EMPTY_END - 0xffff); i -= 1) {
    if (buf.readUInt32LE(i) === END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('to nie jest archiwum zip');
  const count = buf.readUInt16LE(end + 10);
  const start = buf.readUInt32LE(end + 16);
  if (count === 0xffff || start === 0xffffffff) throw new Error('archiwum zip64 nie jest obsługiwane');
  const entries = [];
  let at = start;
  for (let i = 0; i < count; i += 1) {
    if (buf.readUInt32LE(at) !== CENTRAL) throw new Error('uszkodzony spis plików w archiwum');
    const name = buf.readUInt16LE(at + 28);
    const length = 46 + name + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    const from = buf.readUInt32LE(at + 42);
    if (from >= start || buf.readUInt32LE(from) !== LOCAL) throw new Error('uszkodzony wpis w archiwum');
    entries.push({ name: buf.toString('utf8', at + 46, at + 46 + name), crc: buf.readUInt32LE(at + 16), size: buf.readUInt32LE(at + 24), from, to: start, record: buf.subarray(at, at + length) });
    at += length;
  }
  // an entry reaches to where the next one begins (its bytes, and the few after them that some writers add)
  const order = [...entries].sort((a, b) => a.from - b.from);
  for (let i = 0; i + 1 < order.length; i += 1) order[i].to = order[i + 1].from;
  return { entries, start };
}

/** One zip out of entries of several: parts = [{ buf, entries }], written in this order. */
function writeZip(parts) {
  const body = [];
  const directory = [];
  let at = 0;
  for (const { buf, entries } of parts) {
    for (const e of entries) {
      body.push(buf.subarray(e.from, e.to));
      const record = Buffer.from(e.record);
      record.writeUInt32LE(at, 42);
      directory.push(record);
      at += e.to - e.from;
    }
  }
  const size = directory.reduce((sum, r) => sum + r.length, 0);
  const end = Buffer.alloc(EMPTY_END);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(directory.length, 8);
  end.writeUInt16LE(directory.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, ...directory, end]);
}

/** The whole jar: its own entries, then the shared ones. */
function join(jar, shared) {
  const own = readZip(jar);
  const common = readZip(shared);
  const names = new Set(own.entries.map((e) => e.name));
  const twice = common.entries.find((e) => names.has(e.name));
  if (twice) throw new Error(`„${twice.name}” jest w obu częściach Hammer Client`);
  return writeZip([{ buf: jar, entries: own.entries }, { buf: shared, entries: common.entries }]);
}

const same = (a, b) => a.crc === b.crc && a.size === b.size;

/**
 * Packs a folder of whole jars (versions.json + *.jar) in place. Returns { shared (the file's name), entries, before,
 * after (bytes) } – or null when it is packed already or there are fewer than two jars.
 */
function split(dir) {
  const indexFile = path.join(dir, 'versions.json');
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const files = [...new Set((index.jars ?? []).map((j) => j.file))];
  if (index.shared || files.length < 2) return null;
  const jars = files.map((file) => {
    const buf = fs.readFileSync(path.join(dir, file));
    const zip = readZip(buf);
    return { file, buf, zip, byName: new Map(zip.entries.map((e) => [e.name, e])) };
  });
  const [first, ...others] = jars;
  const common = first.zip.entries.filter((e) => !e.name.endsWith('/') && !e.name.startsWith('META-INF/') && others.every((j) => j.byName.has(e.name) && same(j.byName.get(e.name), e)));
  if (!common.length) return null;
  const names = new Set(common.map((e) => e.name));
  const shared = writeZip([{ buf: first.buf, entries: common }]);
  const thin = jars.map((j) => ({ ...j, out: writeZip([{ buf: j.buf, entries: j.zip.entries.filter((e) => !names.has(e.name)) }]) }));
  // Nothing is written before every jar came back whole: the same names with the same contents.
  for (const j of thin) {
    const again = new Map(readZip(join(j.out, shared)).entries.map((e) => [e.name, e]));
    if (again.size !== j.byName.size || [...j.byName].some(([name, e]) => !again.has(name) || !same(again.get(name), e))) throw new Error(`${j.file}: po złożeniu nie jest taki sam`);
  }
  const name = `hammer-client-shared-${index.version}.zip`;
  fs.writeFileSync(path.join(dir, name), shared);
  for (const j of thin) fs.writeFileSync(path.join(dir, j.file), j.out);
  fs.writeFileSync(indexFile, `${JSON.stringify({ ...index, shared: name }, null, 2)}\n`);
  const sum = (list) => list.reduce((n, b) => n + b.length, 0);
  return { shared: name, entries: common.length, before: sum(jars.map((j) => j.buf)), after: sum(thin.map((j) => j.out)) + shared.length };
}

module.exports = { join, split, readZip, writeZip };
