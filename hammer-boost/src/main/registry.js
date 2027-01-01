'use strict';

/**
 * The registry, through Windows' own reg.exe. A value is { type: 'REG_DWORD', data: '1' } or null when there is none – so „there was
 * nothing here” can be put back just as well as a number.
 *   DWORD / QWORD: a decimal number as text · SZ / EXPAND_SZ: the text · BINARY: hexadecimal digits, upper case · MULTI_SZ: with \0 between
 */

const { run } = require('./sys');

const HIVES = { HKCU: 'HKEY_CURRENT_USER', HKLM: 'HKEY_LOCAL_MACHINE', HKU: 'HKEY_USERS' };
const TYPES = ['REG_DWORD', 'REG_QWORD', 'REG_SZ', 'REG_EXPAND_SZ', 'REG_BINARY', 'REG_MULTI_SZ'];

/** What „reg query <key>” prints → Map(name in lower case → { name, type, data }). Only this key's own values. */
function parse(text) {
  const out = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^ {4}(\S.*?) {4}(REG_[A-Z_]+)(?: {4}(.*))?$/.exec(line);
    if (!m) continue;
    let data = m[3] ?? '';
    if (m[2] === 'REG_DWORD' || m[2] === 'REG_QWORD') data = /^0x[0-9a-f]+$/i.test(data) ? BigInt(data).toString() : data;
    if (m[2] === 'REG_BINARY') data = data.toUpperCase();
    out.set(m[1].toLowerCase(), { name: m[1], type: m[2], data });
  }
  return out;
}

const SAFE_KEY = /^(HKCU|HKLM|HKU)\\[^"%^&|<>\r\n]{1,300}$/;

/** exec: a stand-in for tests: exec(file, args) → { code, out }. */
function createRegistry({ exec = run } = {}) {
  /** A key's values; an empty map when there is no such key. Read through a code page of all letters (names of games have ł and ż). */
  async function key(k) {
    if (!SAFE_KEY.test(k)) throw new Error(`Zły klucz rejestru: ${k}`);
    // (cmd takes the whole line between the outer quotes as it is; Node must not put a \ before the inner ones)
    const r = await exec('cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & reg.exe query "${k}""`], { timeout: 15_000, verbatim: true });
    // (1: there is no such key – anything else means that nobody answered, and „there was nothing here” would be a lie in the journal)
    if (r.timedOut || r.missing || ![0, 1].includes(r.code)) throw Object.assign(new Error('Windows nie odpowiedział na pytanie o ustawienia. Spróbuj ponownie.'), { code: 'REG' });
    return parse(r.out);
  }
  /** A key with everything under it → [{ key: the last part of its name, values: Map }] (the list of installed programs). Empty when there is no such key. */
  async function tree(k) {
    if (!SAFE_KEY.test(k)) throw new Error(`Zły klucz rejestru: ${k}`);
    const r = await exec('cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & reg.exe query "${k}" /s"`], { timeout: 30_000, verbatim: true });
    return String(r.out).split(/\r?\n(?=HKEY_)/).map((part) => ({ key: /^\s*(HKEY_[^\r\n]*)/.exec(part)?.[1]?.split('\\').pop() ?? '', values: parse(part) })).filter((x) => x.key && x.values.size);
  }
  async function get(k, name) {
    const v = (await key(k)).get(name.toLowerCase());
    return v ? { type: v.type, data: v.data } : null;
  }
  async function set(k, name, value) {
    if (!SAFE_KEY.test(k) || !TYPES.includes(value?.type)) throw new Error(`Zły wpis rejestru: ${k}`);
    const r = await exec('reg.exe', ['add', k, '/v', name, '/t', value.type, '/d', String(value.data), '/f'], { timeout: 15_000 });
    if (r.code !== 0) throw Object.assign(new Error(`Windows nie pozwolił zmienić: ${name}`), { code: 'REG' });
  }
  async function remove(k, name) {
    if (!SAFE_KEY.test(k)) throw new Error(`Zły klucz rejestru: ${k}`);
    if ((await get(k, name)) === null) return;
    const r = await exec('reg.exe', ['delete', k, '/v', name, '/f'], { timeout: 15_000 });
    if (r.code !== 0) throw Object.assign(new Error(`Windows nie pozwolił usunąć: ${name}`), { code: 'REG' });
  }
  /** Puts a value back the way it was, also „there was none”. */
  const restore = (k, name, value) => (value ? set(k, name, value) : remove(k, name));
  return { key, tree, get, set, remove, restore };
}

const same = (a, b) => (!a && !b) || Boolean(a && b && a.data === b.data && (a.type === b.type || (/SZ$/.test(a.type) && /SZ$/.test(b.type))));

module.exports = { createRegistry, parse, same, HIVES };
