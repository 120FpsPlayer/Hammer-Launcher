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
 *   json   "Key": value                    (anywhere in it; numbers, true / false, „texts”)
 *   cod    Key@0;1;2 = value // one of a, b (Call of Duty – what is not in the list is never written)
 *   named  { "name": "Key", "value": …, "index": n, "values": […] }   (Cyberpunk 2077 – value and its place in the list go together)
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
    const to = see(now, m[1], m[3], m[4]);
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
/** Objects that say their own name; the chosen value stands there twice, as a word and as its place in the list of values. */
const named = (text, see) => text.replace(/\{[^{}]*\}/g, (all) => {
  const key = /"name"\s*:\s*"([^"]+)"/.exec(all)?.[1];
  const was = /("value"\s*:\s*)("(?:[^"\\]|\\.)*"|-?[\d.]+|true|false)/.exec(all);
  if (!key || !was) return all;
  const list = /"values"\s*:\s*\[([^\]]*)\]/.exec(all)?.[1].match(/"(?:[^"\\]|\\.)*"|-?[\d.]+/g);
  const to = see('', key, was[2]);
  if (to === undefined) return all;
  const at = list?.indexOf(to) ?? -1;
  if (/^"/.test(was[2]) && at < 0) return all; // (this version of the game knows no such value, or does not say which ones it knows)
  const out = all.replace(was[0], () => `${was[1]}${to}`);
  return list ? out.replace(/("index"\s*:\s*)\d+/, `$1${at}`) : out;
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
  named,
  json: byMatch(/(")([^"\\]+)("\s*:\s*)("(?:[^"\\]|\\.)*"|-?[\d.]+(?:[eE][-+]?\d+)?|true|false)()/g),
};
const allowed = (format, after, to) => format !== 'cod' || !/one of /.test(after ?? '') || after.split(/one of /)[1].split(',').map((x) => low(x)).includes(low(to));
/** „60” and „60.000000”, „True” and „true” are the same thing. */
const same = (a, b) => low(a) === low(b) || (/^-?\d+(\.\d+)?$/.test(String(a).trim()) && /^-?\d+(\.\d+)?$/.test(String(b).trim()) && Number(a) === Number(b));
/** A number is written the way the game writes it: with its decimals, its quotes. JSON stays JSON: a switch gets true / false, a number a number – or null: cannot be. */
function like(was, to, strict = false) {
  const t = String(to);
  if (strict && /^(true|false)$/.test(was)) return /^(true|false)$/i.test(t) ? t.toLowerCase() : /^off$/i.test(t) ? 'false' : null;
  if (strict && /^-?[\d.]/.test(was) && !/^-?\d+(\.\d+)?$/.test(t)) return null;
  if (/^".*"$/s.test(was)) return /^".*"$/s.test(t) ? t : `"${t}"`;
  const digits = /^-?\d+\.(\d+)$/.exec(was.trim())?.[1].length;
  return digits && /^-?\d+(\.\d+)?$/.test(t) ? Number(t).toFixed(digits) : t;
}

/** The same key can stand in a file more than once: every place has a name of its own (section, key, which one in a row). */
function walk(text, format, see) {
  const seen = new Map();
  return FORMATS[format](String(text), (section, full, value, after) => {
    const key = format === 'cod' ? full.split(';')[0] : full; // (the numbers behind it change from one version of the game to the next)
    const id = `${low(section)}/${low(key)}`;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    return see({ section, key, n, id: `${id}#${n}` }, value, after);
  });
}
/**
 * wanted: { key: value | (now) => value | undefined } (a function may look at what stands there). → { text, changed: [{ section, key, n, from, to }], seen: how many of the keys the file has }
 */
function change(text, format, wanted) {
  const want = new Map(Object.entries(wanted).map(([k, v]) => [low(k), { k, v }]));
  const changed = [];
  const seen = new Set();
  const out = walk(text, format, (at, value, after) => {
    const w = want.get(`${low(at.section)}/${low(at.key)}`) ?? want.get(low(at.key)) ?? (format === 'cod' ? want.get(low(at.key.split('@')[0])) : undefined);
    if (!w) return undefined;
    seen.add(w.k);
    const v = typeof w.v === 'function' ? w.v(value.replace(/^"|"$/g, '')) : w.v;
    if (v === undefined || v === null) return undefined;
    const to = like(value, v, format === 'json' || format === 'named');
    if (to === null || same(value, to) || !allowed(format, after, to)) return undefined;
    changed.push({ section: at.section, key: at.key, n: at.n, from: value, to });
    return to;
  });
  return { text: out, changed: format === 'named' ? changed.filter((c) => values(out, format, [c.key])[c.key] === c.to.replace(/^"|"$/g, '')) : changed, seen: seen.size };
}
/** Takes back what change() did – only where our value still stands. → { text, left: how many places still hold our value } */
function undo(text, format, changes) {
  const was = new Map(changes.map((c) => [`${low(c.section)}/${low(c.key)}#${c.n}`, c]));
  let left = 0;
  const out = walk(text, format, (at, value) => {
    const c = was.get(at.id);
    if (!c || !same(value, c.to)) return undefined;
    left += 1;
    return c.from;
  });
  return { text: out, left };
}
/** What stands there now → { key: value } for the asked keys (the first place counts). */
function values(text, format, keys) {
  const want = new Map(keys.map((k) => [low(k), k]));
  const out = {};
  walk(text, format, (at, value) => {
    const k = want.get(`${low(at.section)}/${low(at.key)}`) ?? want.get(low(at.key)) ?? want.get(low(at.key.split('@')[0]));
    if (k !== undefined) out[k] ??= value.replace(/^"|"$/g, '');
    return undefined;
  });
  return out;
}

/** Files byte for byte: what is not ours to change comes back exactly as it was, whatever letters are in it. */
function read(file) {
  const raw = fs.readFileSync(file);
  const wide = raw[0] === 0xff && raw[1] === 0xfe;
  return { raw, text: wide ? raw.toString('utf16le') : raw.toString('latin1'), enc: wide ? 'utf16le' : 'latin1' };
}
const write = (file, text, enc) => fs.writeFileSync(file, Buffer.from(text, enc));

module.exports = { change, undo, values, read, write, same, FORMATS };
