'use strict';

/* Muzyka w launcherze: the settings it keeps (src/main/settings.js) and the sound files it plays
   (src/renderer/assets/audio – made in code by scripts/gen-sounds.py, small enough to ship with the launcher). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { sanitize, DEFAULT_SETTINGS } = require('../src/main/settings');

const AUDIO = path.join(__dirname, '..', 'src', 'renderer', 'assets', 'audio');

test('settings: the music is on and quiet by default, the speaker is not muted, the button sounds are on', () => {
  assert.equal(DEFAULT_SETTINGS.soundMuted, false);
  assert.equal(DEFAULT_SETTINGS.musicOn, true);
  assert.equal(DEFAULT_SETTINGS.musicVolume, 25);
  assert.equal(DEFAULT_SETTINGS.uiSounds, true);
});

test('settings: the switches are kept as yes / no, the volume as a whole number from 0 to 100', () => {
  const s = sanitize({ soundMuted: 1, musicOn: 0, uiSounds: '', musicVolume: 42.6 });
  assert.equal(s.soundMuted, true);
  assert.equal(s.musicOn, false);
  assert.equal(s.uiSounds, false);
  assert.equal(s.musicVolume, 43);
  assert.equal(sanitize({ musicVolume: 900 }).musicVolume, 100);
  assert.equal(sanitize({ musicVolume: -5 }).musicVolume, 0);
  assert.equal(sanitize({ musicVolume: 'głośno' }).musicVolume, 25, 'not a number: the volume stays as it was');
  assert.equal(sanitize({ musicVolume: 'x' }, { ...DEFAULT_SETTINGS, musicVolume: 70 }).musicVolume, 70);
  assert.equal(sanitize({ memoryMb: 2048 }, { ...DEFAULT_SETTINGS, soundMuted: true }).soundMuted, true, 'a patch without it does not touch it');
});

test('the sound files: our own OGG files, all of them together well under 2 MB', () => {
  const files = ['ambient.ogg', 'click.ogg', 'hover.ogg'];
  let total = 0;
  for (const name of files) {
    const data = fs.readFileSync(path.join(AUDIO, name));
    assert.equal(data.subarray(0, 4).toString('latin1'), 'OggS', name);
    total += data.length;
  }
  assert.ok(total < 2 * 1024 * 1024, `${total} bytes`);
  // the player plays exactly these files
  const player = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'sound.js'), 'utf8');
  assert.match(player, /assets\/audio\/ambient\.ogg/);
  for (const name of ['click', 'hover']) assert.match(player, new RegExp(`blip\\('${name}'`));
});
