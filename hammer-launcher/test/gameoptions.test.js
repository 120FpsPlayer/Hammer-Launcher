'use strict';

/* „Szybkie ustawienia gry” (src/main/gameoptions.js): options.txt read and changed without the game – only the keys
   asked for change, every other line stays exactly as it was, and the game's own numbers come out right. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseOptions, optionValues, setOptions, readOptionsFile, writeOptionsFile, readQuick, quickValues, changedQuick, legacyKeys, KEY_ACTIONS } = require('../src/main/gameoptions');
const { tmpDir } = require('./helpers');

const SAMPLE = ['version:3955', 'autoJump:false', 'fov:0.0', 'gamma:0.5', 'renderDistance:12', 'guiScale:0', 'lang:pl_pl', 'resourcePacks:["vanilla","file/Faithful.zip"]', 'soundCategory_master:0.75', 'key_key.forward:key.keyboard.w', 'key_key.jump:key.keyboard.space', 'modded_option:żółć:with:colons', 'a line without a colon', ''].join('\n');

test('parseOptions / optionValues: lines, line endings, keys with colons in the value', () => {
  const doc = parseOptions(SAMPLE);
  assert.equal(doc.eol, '\n');
  assert.equal(doc.endsWithEol, true);
  assert.equal(doc.lines.length, 13);
  assert.deepEqual(doc.lines[11], { key: 'modded_option', value: 'żółć:with:colons', raw: 'modded_option:żółć:with:colons' });
  assert.equal(doc.lines[12].key, null);
  const values = optionValues(SAMPLE);
  assert.equal(values.get('resourcePacks'), '["vanilla","file/Faithful.zip"]');
  assert.equal(optionValues('fov:0.1\nfov:0.2\n').get('fov'), '0.2', 'the last line wins, as in the game');
  assert.equal(parseOptions('a:1\r\nb:2').eol, '\r\n');
  assert.equal(parseOptions('a:1\r\nb:2').endsWithEol, false);
  assert.deepEqual(parseOptions('').lines, []);
});

test('setOptions: only the keys asked for change, the rest stays byte for byte', () => {
  const out = setOptions(SAMPLE, { fov: '0.25', renderDistance: '16' });
  const before = SAMPLE.split('\n');
  const after = out.split('\n');
  assert.equal(after.length, before.length);
  for (const [i, line] of before.entries()) {
    if (line.startsWith('fov:')) assert.equal(after[i], 'fov:0.25');
    else if (line.startsWith('renderDistance:')) assert.equal(after[i], 'renderDistance:16');
    else assert.equal(after[i], line, `line ${i} unchanged`);
  }
  // nothing to change → the same text
  assert.equal(setOptions(SAMPLE, {}), SAMPLE);
  // new keys at the end, null takes a line out
  assert.equal(setOptions('a:1\nb:2\n', { c: '3', a: null }), 'b:2\nc:3\n');
  // Windows line endings and a file without the last newline keep their shape
  assert.equal(setOptions('a:1\r\nb:2\r\n', { b: '5' }), 'a:1\r\nb:5\r\n');
  assert.equal(setOptions('a:1\nb:2', { b: '5' }), 'a:1\nb:5');
  // an empty file gets its lines with a newline at the end
  assert.equal(setOptions('', { lang: 'en_us' }), 'lang:en_us\n');
  // a key that is there twice is changed everywhere (the game would read the last one)
  assert.equal(setOptions('fov:0.1\nx:1\nfov:0.2\n', { fov: '0.5' }), 'fov:0.5\nx:1\nfov:0.5\n');
});

test('readOptionsFile / writeOptionsFile: a missing file is made, the file is replaced whole, nothing is left behind', () => {
  const dir = tmpDir();
  assert.equal(readOptionsFile(dir), '');
  assert.equal(writeOptionsFile(dir, { lang: 'pl_pl', fov: '0.0' }), 'lang:pl_pl\nfov:0.0\n');
  assert.equal(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), 'lang:pl_pl\nfov:0.0\n');
  fs.writeFileSync(path.join(dir, 'options.txt'), SAMPLE);
  writeOptionsFile(dir, { gamma: '1.0' });
  assert.equal(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8'), SAMPLE.replace('gamma:0.5', 'gamma:1.0'));
  assert.deepEqual(fs.readdirSync(dir), ['options.txt'], 'no temporary file left');
  // a folder that is not there yet (an instance never started) is made
  const deeper = path.join(dir, 'nowa');
  writeOptionsFile(deeper, { fov: '0.0' });
  assert.equal(readOptionsFile(deeper), 'fov:0.0\n');
  // a broken (huge) file is refused, not read
  fs.writeFileSync(path.join(dir, 'options.txt'), 'x'.repeat(1024 * 1024 + 10));
  assert.throws(() => readOptionsFile(dir), /uszkodzony albo za duży/);
});

test('readQuick: the game numbers – FOV in degrees, sensitivity and brightness in per cent, defaults when missing', () => {
  const q = readQuick('fov:0.25\nmouseSensitivity:0.5\ngamma:1.0\nguiScale:3\nrenderDistance:16\nlang:EN_US\nkey_key.forward:key.keyboard.up\nkey_key.jump:garbage\n');
  assert.equal(q.exists, true);
  assert.equal(q.fov, 80);
  assert.equal(q.sensitivity, 100);
  assert.equal(q.brightness, 100);
  assert.equal(q.guiScale, 3);
  assert.equal(q.renderDistance, 16);
  assert.equal(q.lang, 'en_us');
  assert.equal(q.keys['key.forward'], 'key.keyboard.up');
  assert.equal(q.keys['key.jump'], 'key.keyboard.space', 'a broken binding shows the default');
  assert.equal(q.legacyKeys, false);
  assert.equal(Object.keys(q.keys).length, KEY_ACTIONS.length);
  const empty = readQuick('');
  assert.deepEqual([empty.exists, empty.fov, empty.sensitivity, empty.brightness, empty.guiScale, empty.renderDistance, empty.lang], [false, 70, 100, 50, 0, 12, '']);
  // "Quake Pro" (fov 1.0) is 110°, a broken value stays in range
  assert.equal(readQuick('fov:1.0').fov, 110);
  assert.equal(readQuick('fov:-9').fov, 30);
  assert.equal(readQuick('renderDistance:99').renderDistance, 32);
});

test('quickValues: written the way the game writes them, checked and kept in range', () => {
  assert.deepEqual(quickValues({ fov: 80, sensitivity: 100, brightness: 100, guiScale: 2, renderDistance: 10, lang: 'de_de' }), { fov: '0.25', mouseSensitivity: '0.5', gamma: '1.0', guiScale: '2', renderDistance: '10', lang: 'de_de' });
  assert.deepEqual(quickValues({ fov: 70, brightness: 0 }), { fov: '0.0', gamma: '0.0' });
  assert.deepEqual(quickValues({ fov: 500, renderDistance: 1, guiScale: -3 }), { fov: '1.0', renderDistance: '2', guiScale: '0' });
  assert.deepEqual(quickValues({ lang: '../../evil', fov: 'abc' }), {}, 'junk is dropped');
  assert.deepEqual(quickValues({ keys: { 'key.forward': 'key.keyboard.up', 'key.attack': 'key.mouse.4', 'key.bogus': 'key.keyboard.x', 'key.jump': 'space\nfov:1.0' } }), { 'key_key.forward': 'key.keyboard.up', 'key_key.attack': 'key.mouse.4' });
  assert.deepEqual(quickValues({ keys: { 'key.forward': 'key.keyboard.up' } }, { legacy: true }), {}, 'old versions keep numbers – their keys are changed in the game');
  assert.deepEqual(quickValues({ keys: { 'key.drop': 'key.keyboard.unknown' } }), { 'key_key.drop': 'key.keyboard.unknown' }, 'a key can be left unbound');
});

test('quick settings round trip: read → change → write → read gives the new values and keeps the rest', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'options.txt'), SAMPLE.replace(/\n/g, '\r\n'));
  writeOptionsFile(dir, quickValues({ fov: 90, sensitivity: 150, brightness: 25, guiScale: 4, renderDistance: 20, lang: 'en_us', keys: { 'key.forward': 'key.keyboard.up', 'key.sprint': 'key.mouse.5' } }));
  const text = readOptionsFile(dir);
  const q = readQuick(text);
  assert.deepEqual([q.fov, q.sensitivity, q.brightness, q.guiScale, q.renderDistance, q.lang], [90, 150, 25, 4, 20, 'en_us']);
  assert.equal(q.keys['key.forward'], 'key.keyboard.up');
  assert.equal(q.keys['key.sprint'], 'key.mouse.5');
  assert.ok(text.includes('resourcePacks:["vanilla","file/Faithful.zip"]\r\n'));
  assert.ok(text.includes('modded_option:żółć:with:colons\r\n'));
  assert.ok(text.includes('a line without a colon\r\n'));
  assert.ok(text.includes('soundCategory_master:0.75\r\n'));
  assert.ok(!/[^\r]\n/.test(text), 'every line still ends with CRLF');
  assert.equal(text.split('\r\n').filter((l) => l.startsWith('fov:')).length, 1);
});

test('legacyKeys: numbers in the file, or a version before 1.13 without bindings yet', () => {
  assert.equal(legacyKeys(optionValues('key_key.forward:17\n'), '1.12.2'), true);
  assert.equal(legacyKeys(optionValues('key_key.forward:key.keyboard.w\n'), '1.12.2'), false, 'the file decides');
  assert.equal(legacyKeys(new Map(), '1.8.9'), true);
  assert.equal(legacyKeys(new Map(), '1.21.4'), false);
  assert.equal(legacyKeys(new Map(), '26.4'), false);
  assert.equal(readQuick('key_key.forward:17\n').legacyKeys, true);
});

test('changedQuick: only what the player changed – a rounded value is never rewritten by opening and saving', () => {
  const current = readQuick('fov:0.2725\nlang:pl_pl\nkey_key.forward:key.keyboard.w\n');
  assert.equal(current.fov, 81);
  assert.deepEqual(changedQuick(current, { fov: 81, sensitivity: 100, brightness: 50, guiScale: 0, renderDistance: 12, lang: 'pl_pl', keys: { ...current.keys } }), {});
  assert.deepEqual(changedQuick(current, { fov: 90, lang: 'en_us', keys: { ...current.keys, 'key.jump': 'key.keyboard.j' } }), { fov: 90, lang: 'en_us', keys: { 'key.jump': 'key.keyboard.j' } });
});

test('quickValues: versions before 1.11 get the language with a capital region', () => {
  assert.equal(quickValues({ lang: 'en_us' }, { mcVersion: '1.8.9' }).lang, 'en_US');
  assert.equal(quickValues({ lang: 'pl_pl' }, { mcVersion: '1.10.2' }).lang, 'pl_PL');
  assert.equal(quickValues({ lang: 'pl_pl' }, { mcVersion: '1.12.2' }).lang, 'pl_pl');
  assert.equal(quickValues({ lang: 'pl_pl' }, { mcVersion: '26.4' }).lang, 'pl_pl');
});
