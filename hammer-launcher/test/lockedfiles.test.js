'use strict';

// On Windows a running game keeps its mods' .jar files open: switching a mod off or removing it is refused by the
// system. The player gets a Polish sentence with what to do – not a raw "EBUSY: resource busy or locked, rename …".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createModrinth } = require('../src/main/modrinth');
const { createContent } = require('../src/main/content');
const { createInstances } = require('../src/main/instances');
const { createPaths } = require('../src/main/paths');
const { createSettings } = require('../src/main/settings');
const { createAccounts } = require('../src/main/accounts');
const { tmpDir, fabricJar, mrVersion } = require('./helpers');

function setup() {
  const jars = Object.fromEntries(['0.6.0', '0.6.1'].map((v) => [`sodium-${v}.jar`, fabricJar({ id: 'sodium', name: 'Sodium', version: v })]));
  const versions = Object.fromEntries(Object.entries(jars).map(([name, body], n) => [`sod${n + 1}`, mrVersion({ id: `sod${n + 1}`, projectId: 'AANobbMI', number: name.slice(7, -4), file: { name, body } })]));
  const fetchFn = async (url) => {
    const last = String(url).split('/').at(-1);
    if (jars[last]) return new Response(jars[last]);
    const answer = versions[last] ?? (last === 'AANobbMI' ? { id: 'AANobbMI', slug: 'sodium', title: 'Sodium' } : null);
    return answer ? new Response(JSON.stringify(answer)) : new Response('nope', { status: 404 });
  };
  const instance = createInstances(createPaths(tmpDir())).create({ name: 'Test', mcVersion: '1.21.1', loader: 'fabric' });
  const content = createContent({ modrinth: createModrinth({ fetchFn, sleep: async () => {} }), fetchFn });
  const file = path.join(instance.dir, 'mods', 'sodium-0.6.0.jar');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, fabricJar({ id: 'sodium', name: 'Sodium', version: '0.6.0' }));
  const get = (versionId) => content.install(instance, { projectId: 'AANobbMI', versionId, type: 'mod' });
  return { content, instance, file, get };
}

/** Windows refusing a file the game holds: the call throws like the real one does. */
function locked(method, code, fn) {
  const real = fs[method];
  fs[method] = (target) => {
    throw Object.assign(new Error(`${code}: resource busy or locked, ${method} '${target}'`), { code });
  };
  try {
    return fn();
  } finally {
    fs[method] = real;
  }
}

test('switching off a mod the running game holds open: a Polish sentence with what to do, the file stays as it was', () => {
  const { content, instance, file } = setup();
  locked('renameSync', 'EBUSY', () => {
    assert.throws(() => content.setEnabled(instance, 'mod', 'sodium-0.6.0.jar', false), (err) => {
      assert.equal(err.message, 'Nie udało się wyłączyć pliku „sodium-0.6.0.jar”: plik jest używany przez inny program. Jeśli gra jest włączona, zamknij ją i spróbuj ponownie.');
      assert.equal(err.cause.code, 'EBUSY');
      return true;
    });
  });
  assert.equal(fs.existsSync(file), true);
  assert.deepEqual(content.list(instance, 'mod').map((m) => [m.file, m.enabled]), [['sodium-0.6.0.jar', true]]);
  // Once the game is closed the same click works.
  content.setEnabled(instance, 'mod', 'sodium-0.6.0.jar', false);
  assert.equal(fs.existsSync(`${file}.disabled`), true);
  locked('renameSync', 'EPERM', () => {
    assert.throws(() => content.setEnabled(instance, 'mod', 'sodium-0.6.0.jar', true), /^Error: Nie udało się włączyć pliku „sodium-0\.6\.0\.jar”: brak uprawnień .*zamknij ją i spróbuj ponownie\.$/);
  });
});

test('removing a mod the running game holds open: the same sentence, and the mod stays on the list', () => {
  const { content, instance, file } = setup();
  locked('rmSync', 'EPERM', () => {
    assert.throws(() => content.remove(instance, 'mod', 'sodium-0.6.0.jar'), /^Error: Nie udało się usunąć pliku „sodium-0\.6\.0\.jar”: brak uprawnień \(plik może być otwarty w innym programie albo blokuje go antywirus\)\. Jeśli gra jest włączona, zamknij ją i spróbuj ponownie\.$/);
  });
  assert.equal(fs.existsSync(file), true);
  assert.equal(content.list(instance, 'mod').length, 1);
  content.remove(instance, 'mod', 'sodium-0.6.0.jar');
  assert.equal(content.list(instance, 'mod').length, 0);
});

test('another version of a mod the running game holds open: the old one stays, the new one goes again – never both', async () => {
  const { content, instance, file, get } = setup();
  await get('sod1');
  assert.equal(fs.existsSync(file), true);
  const real = fs.rmSync;
  fs.rmSync = (target, options) => {
    if (String(target) === file) throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${target}'`), { code: 'EBUSY' });
    return real(target, options);
  };
  try {
    await assert.rejects(get('sod2'), /Nie udało się usunąć pliku „sodium-0\.6\.0\.jar”.*zamknij ją i spróbuj ponownie/);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['sodium-0.6.0.jar']);
    assert.deepEqual(content.list(instance, 'mod').map((m) => [m.file, m.versionId]), [['sodium-0.6.0.jar', 'sod1']]);
  } finally {
    fs.rmSync = real;
  }
  await get('sod2');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['sodium-0.6.1.jar'], 'with the game closed the same click works');
});

/** Windows refusing to let settings.json / accounts.json be read: `refuse()` → the code, or null to let it through. */
function unreadable(refuse, fn) {
  const real = fs.readFileSync;
  fs.readFileSync = (target, ...rest) => {
    const code = /(settings|accounts)\.json$/.test(String(target)) ? refuse() : null;
    if (code) throw Object.assign(new Error(`${code}: resource busy or locked, open '${target}'`), { code });
    return real(target, ...rest);
  };
  try {
    return fn();
  } finally {
    fs.readFileSync = real;
  }
}

test('settings.json held by another program at the start: read again a moment later – never written over with the standard ones', () => {
  const file = path.join(tmpDir(), 'settings.json');
  createSettings(file).set({ accent: 'gold', memoryMb: 6144 });
  // For a moment (an antivirus): nobody notices.
  let refused = 0;
  assert.equal(unreadable(() => (refused++ < 2 ? 'EBUSY' : null), () => createSettings(file)).get().accent, 'gold');
  // For longer: the launcher runs on the standard settings, and what is changed meanwhile goes on top of the player's.
  const settings = unreadable(() => 'EPERM', () => {
    const s = createSettings(file);
    assert.equal(s.set({ language: 'en' }).language, 'en');
    return s;
  });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).memoryMb, 6144, 'the file was left alone');
  assert.deepEqual([settings.get().accent, settings.get().memoryMb, settings.get().language], ['gold', 6144, 'en']);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([saved.accent, saved.memoryMb, saved.language], ['gold', 6144, 'en']);
});

test('accounts.json held by another program at the start: nobody is signed out for good', () => {
  const file = path.join(tmpDir(), 'accounts.json');
  const both = { accounts: [{ id: 'a1', name: 'Pierwszy', refresh: 'x' }, { id: 'a2', name: 'Drugi', refresh: 'x' }] };
  fs.writeFileSync(file, JSON.stringify(both));
  const crypt = { encrypt: (text) => text, decrypt: (text) => text };
  const accounts = unreadable(() => 'EBUSY', () => {
    const a = createAccounts({ file, crypt, AuthClass: class {} });
    assert.deepEqual(a.list(), []);
    a.remove('nobody'); // (any change at all used to write the empty list)
    return a;
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), both);
  assert.deepEqual(accounts.list().map((a) => a.id), ['a1', 'a2']);
  accounts.remove('a1');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).accounts.map((a) => a.id), ['a2']);
});
