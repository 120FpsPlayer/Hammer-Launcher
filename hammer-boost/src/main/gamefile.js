'use strict';

/**
 * Settings files of games, whatever they are written in. change(text, format, wanted) changes only what the game has written there itself – nothing is
 * added, and every other character stays (order, empty lines, comments, ends of lines).
 *
 * A wanted key is written as it stands in the file; „section/key” when the same key stands in several sections. Formats:
 *   ini    [Section]  Key=Value            (Unreal, Overwatch, LoL, Siege …)
 *   kv     "key"   "value"                 (Valve's KeyValues: CS2, Dota 2, Apex)
 *   colon  key:value                       (Minecraft's options.txt)
 *   space  key value  /  key "value"       (Rust's client.cfg and alike)
 *   xmlval <Key value="…" />               (GTA V)
 *   xmlname <int name="Key">…</int>        (Roblox)
 *   xmltag <Key>…</Key>                    (World of Tanks …)
 *   json   "Key": value                    (anywhere in it, the last name counts; numbers, true / false, „texts”)
 *   cod    Key@0;1;2 = value // comment    (Call of Duty)
 */

const fs = require('node:fs');

const low = (s) => String(s).trim().toLowerCase();
/** One pass over the lines; find(line) → [before, key, between, value, after] or null. */
const byLine = (find, section = () => null) => (text, see) => {
  let now = '';
  return text.replace(/[^\r\n]+/g, (line) => {
    const s = section(line);
    if (s !== null) {
      now = s;
      return line;
    }
    const m = find(line);
    if (!m) return line;
    const to = see(now, m[1], m[3]);
    return to === undefined ? line : `${m[0]}${m[1]}${m[2]}${to}${m[4]}`;
  });
};
const pick = (re) => (line) => {
  const m = re.exec(line);
  return m ? m.slice(1).map((x) => x ?? '') : null;
};
/** <…> formats can have several on one line. */
const byMatch = (re) => (text, see) => text.replace(re, (all, a, key, b, value, c) => {
  const to = see('', key, value);
  return to === undefined ? all : `${a}${key}${b}${to}${c}`;
});
const head = (line) => /^\s*\[([^\]]+)\]\s*$/.exec(line)?.[1] ?? null;
const FORMATS = {
  ini: byLine(pick(/^(\s*)([^=;#[\]]+?)(\s*=\s*)(.*?)(\s*)$/), head),
  kv: byLine(pick(/^(\s*")([^"]+)("\s+")([^"]*)(".*)$/)),
  colon: byLine(pick(/^(\s*)([^:]+?)(\s*:\s*)(.*?)(\s*)$/)),
  space: byLine(pick(/^(\s*)([\w.]+)(\s+"?)([^"]*?)("?\s*)$/)),
  cod: byLine(pick(/^(\s*)([\w.]+(?:@[\d;]+)?)(\s*=\s*"?)([^"/]*?)("?\s*(?:\/\/.*)?)$/)),
  xmlval: byMatch(/(<)([\w.]+)(\s+value=")([^"]*)("\s*\/?>)/g),
  xmlname: byMatch(/(<\w+\s+name=")([^"]+)(">)([^<]*)(<\/\w+>)/g),
  xmltag: byMatch(/(<)([\w.]+)(>\s*)([^<>\s][^<>]*?)(\s*<\/[\w.]+>)/g),
  json: byMatch(/(")([^"\\]+)("\s*:\s*)("(?:[^"\\]|\\.)*"|-?[\d.]+(?:[eE][-+]?\d+)?|true|false)()/g),
};
/** „60” and „60.000000”, „True” and „true” are the same thing. */
const same = (a, b) => low(a) === low(b) || (/^-?\d+(\.\d+)?$/.test(String(a).trim()) && /^-?\d+(\.\d+)?$/.test(String(b).trim()) && Number(a) === Number(b));
/** A number is written the way the game writes it: with its decimals, its quotes. */
function like(was, to) {
  const t = String(to);
  if (/^".*"$/s.test(was)) return /^".*"$/s.test(t) ? t : `"${t}"`;
  const digits = /^-?\d+\.(\d+)$/.exec(was.trim())?.[1].length;
  return digits && /^-?\d+(\.\d+)?$/.test(t) ? Number(t).toFixed(digits) : t;
}

/**
 * wanted: { key: value | (now) => value | undefined } (a function may look at what stands there). → { text, changed: [{ key, from, to }], seen: how many of the keys the file has }
 */
function change(text, format, wanted) {
  const want = new Map(Object.entries(wanted).map(([k, v]) => [low(k), { k, v }]));
  const changed = [];
  const seen = new Set();
  const out = FORMATS[format](String(text), (section, key, value) => {
    const name = format === 'cod' ? key.split('@')[0] : key;
    const w = want.get(`${low(section)}/${low(name)}`) ?? want.get(low(name));
    if (!w) return undefined;
    seen.add(w.k);
    const v = typeof w.v === 'function' ? w.v(value.replace(/^"|"$/g, '')) : w.v;
    if (v === undefined || v === null) return undefined;
    const to = like(value, v);
    if (same(value, to)) return undefined;
    changed.push({ key: want.has(`${low(section)}/${low(name)}`) ? `${section}/${name}` : name, from: value, to });
    return to;
  });
  return { text: out, changed, seen: seen.size };
}
/** What stands there now → { key: value } for the asked keys. */
function values(text, format, keys) {
  const out = {};
  change(text, format, Object.fromEntries(keys.map((k) => [k, (now) => {
    out[k] ??= now;
    return undefined;
  }])));
  return out;
}

/** Files byte for byte: what is not ours to change comes back exactly as it was, whatever letters are in it. */
function read(file) {
  const raw = fs.readFileSync(file);
  const wide = raw[0] === 0xff && raw[1] === 0xfe;
  return { raw, text: wide ? raw.toString('utf16le') : raw.toString('latin1'), enc: wide ? 'utf16le' : 'latin1' };
}
const write = (file, text, enc) => fs.writeFileSync(file, Buffer.from(text, enc));

module.exports = { change, values, read, write, same, FORMATS };
