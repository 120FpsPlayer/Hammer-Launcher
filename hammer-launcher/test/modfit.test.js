'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { parseVersion, compareVersions, matches, conflicts, QUARRELS, fit, beforeStart } = require('../src/main/modfit');
const { createContent } = require('../src/main/content');
const { tmpDir } = require('./helpers');

function jar(meta, inside = []) {
  const zip = new AdmZip();
  zip.addFile('fabric.mod.json', Buffer.from(JSON.stringify({ schemaVersion: 1, ...meta, ...(inside.length && { jars: inside.map((_, i) => ({ file: `META-INF/jars/${i}.jar` })) }) })));
  inside.forEach((m, i) => zip.addFile(`META-INF/jars/${i}.jar`, jar(m)));
  return zip.toBuffer();
}

test('versions are read and compared as Fabric Loader does', () => {
  const order = ['0.9.0-', '0.9.0-alpha.2', '0.9.0-beta.1', '0.9.0-beta.2', '0.9.0-beta.11', '0.9.0', '0.9.1', '0.10', '1'];
  for (let i = 1; i < order.length; i += 1) assert.ok(compareVersions(parseVersion(order[i - 1]), parseVersion(order[i])) < 0, `${order[i - 1]} < ${order[i]}`);
  assert.equal(compareVersions(parseVersion('1.21'), parseVersion('1.21.0+build.3')), 0);
  assert.equal(parseVersion('mc1.21-3'), null);
  const yes = [['0.9.4+mc26.1.2', '0.9.x'], ['0.9.0-beta.1', ['0.9.x']], ['0.9.0-beta.1', '>=0.9.0-beta.1'], ['1.21.4', '>=1.21.4- <1.21.5-'], ['1.21.4', ['=1.21.2', '=1.21.4']], ['26.4.1', '~26.4-'], ['26.4.1', '26.4.x'],
    ['1.21', ['1.21.0', '1.21.1']], ['1.21.11', '>=1.17 <1.22'], ['0.114.1+1.21.4', '>=0.114.1'], ['1.12.1+kotlin.2.0.20', '>=1.12.1+kotlin.2.0.20'], ['1.4', '^1.2'], ['5', '*'], ['whatever', '>=3'], ['1.0', '>=not-a-version']];
  const no = [['0.8.9+mc26.1.1', '0.9.x'], ['0.8.9+mc26.1.1', '>=0.9.0-beta.1'], ['0.4.10+build.27', '0.5.3'], ['0.5.8+mc1.20.6', ['0.5.9', '0.5.11']], ['1.20', '>=1.20.1'], ['26.4.1', '26.3.x'], ['26.4.1', '~26.3'], ['1.21.4', '>1.21.4'], ['2.0', '^1.2'], ['1.22', '1.21.x']];
  for (const [v, r] of yes) assert.equal(matches(v, r), true, `${v} meets ${JSON.stringify(r)}`);
  for (const [v, r] of no) assert.equal(matches(v, r), false, `${v} does not meet ${JSON.stringify(r)}`);
});

/** An instance and a Modrinth of these mods: { slug: [[version, fabric.mod.json, { game?, inside?, deps? }], …newest first] }. */
function world(mcVersion, mods) {
  const instance = { id: 'x', dir: tmpDir(), mcVersion, loader: 'fabric' };
  fs.mkdirSync(path.join(instance.dir, 'mods'));
  const files = new Map();
  const versions = {};
  for (const [slug, list] of Object.entries(mods)) {
    versions[slug] = list.map(([number, meta, { game = [mcVersion], inside, deps = [], type = 'release' } = {}]) => {
      const url = `https://cdn.modrinth.com/${slug}-${number}.jar`;
      files.set(url, jar({ id: slug, version: number, name: slug, ...meta }, inside));
      return { id: `${slug}@${number}`, project_id: slug, version_number: number, version_type: type, loaders: ['fabric'], game_versions: game, dependencies: deps.map((d) => ({ project_id: d.split('@')[0], version_id: d, dependency_type: 'required' })), files: [{ primary: true, url, filename: `${slug}-${number}.jar`, size: files.get(url).length, hashes: {} }] };
    });
  }
  const asked = [];
  const modrinth = { versions: async (slug) => (asked.push(slug), versions[slug] ?? []), project: async (slug) => ({ id: slug, slug, title: slug }), version: async (id) => Object.values(versions).flat().find((v) => v.id === id) };
  const content = createContent({ modrinth, fetchFn: async (url) => new Response(files.get(String(url)), { headers: { 'content-length': String(files.get(String(url)).length) } }) });
  const put = async (slug, number = null) => {
    const v = number ? versions[slug].find((x) => x.version_number === number) : versions[slug][0];
    await content.installVersion(instance, 'mod', v, { title: slug, slug });
  };
  return { instance, modrinth, content, put, asked, files: () => fs.readdirSync(path.join(instance.dir, 'mods')).sort() };
}

test('26.1.1: Iris and BBE for a newer Sodium are exchanged for the ones that fit – the mod made for this very Sodium first', async () => {
  const w = world('26.1.1', {
    sodium: [['0.8.9+mc26.1.1', {}]],
    iris: [['1.11.4', { depends: { sodium: ['0.9.x'] } }, { deps: ['sodium@0.9.4'] }], ['1.11.3', { depends: { sodium: ['0.9.x'] } }], ['1.10.9', { depends: { sodium: ['0.8.x'] } }, { deps: ['sodium@0.8.9+mc26.1.1'] }]],
    betterblockentities: [['1.3.6', { depends: { sodium: '>=0.9.0-beta.1', minecraft: '>=26.1' } }], ['1.3.3', { depends: { sodium: '>=0.8.0' } }]],
  });
  for (const m of ['sodium', 'iris', 'betterblockentities']) await w.put(m);
  assert.deepEqual(conflicts(w.instance).map((c) => `${c.mod.id} → ${c.id} ${c.have}`), ['betterblockentities → sodium 0.8.9+mc26.1.1', 'iris → sodium 0.8.9+mc26.1.1']);
  const done = await beforeStart(w.instance, { ...w, may: () => true });
  assert.deepEqual([done.changed.sort(), done.off, done.left], [['betterblockentities', 'iris'], [], []]);
  assert.deepEqual(w.files(), ['betterblockentities-1.3.3.jar', 'iris-1.10.9.jar', 'sodium-0.8.9+mc26.1.1.jar']);
  // the next start: nothing changed, nothing is read or asked
  w.asked.length = 0;
  assert.equal(await beforeStart(w.instance, { ...w, may: () => true }), null);
  assert.deepEqual(w.asked, []);
});

test('26.2: the newest Sodium refuses the newest Iris – an older Sodium keeps the shaders, and what wanted the newer one follows', async () => {
  const w = world('26.2', {
    sodium: [['0.9.4', { breaks: { iris: '<=1.11.4', 'fabric-api': '<9' } }], ['0.9.4-beta.1', { breaks: { iris: '<=1.11.4' } }, { type: 'beta' }], ['0.9.2', {}], ['0.9.1', {}]],
    iris: [['1.11.4', { depends: { sodium: ['0.9.x'] } }], ['1.11.3', { depends: { sodium: ['0.9.x'] } }]],
    betterblockentities: [['1.4.0', { depends: { sodium: '>=0.9.4' } }], ['1.3.6', { depends: { sodium: '>=0.9.0' } }]],
  });
  for (const m of ['sodium', 'iris', 'betterblockentities']) await w.put(m);
  const done = await fit(w.instance, { ...w, may: () => true });
  assert.deepEqual([done.changed.sort(), done.off, done.left], [['betterblockentities', 'sodium'], [], []]);
  assert.deepEqual(w.files(), ['betterblockentities-1.3.6.jar', 'iris-1.11.4.jar', 'sodium-0.9.2.jar']);
  // a Sodium that may not be changed: the shaders go off instead, the game starts
  const own = world('26.2', { sodium: [['0.9.4', { breaks: { iris: '*' } }], ['0.9.2', {}]], iris: [['1.11.4', {}]] });
  for (const m of ['sodium', 'iris']) await own.put(m);
  assert.deepEqual((await fit(own.instance, { ...own, may: (m) => m.slug !== 'sodium' })).off, ['iris']);
});

test('no version fits: the mod goes off with what needs it; a mod of the player is never touched', async () => {
  const mods = {
    sodium: [['0.4.10', {}]],
    config: [['0.2.2', { depends: { minecraft: '>=1.20.1' } }], ['0.2.1', { depends: { minecraft: '>=1.20.1' } }]],
    core: [['0.2', { depends: { config: '*' } }]],
    mine: [['1', { depends: { config: '*' } }]],
  };
  const w = world('1.20', mods);
  for (const m of ['sodium', 'config', 'core']) await w.put(m);
  const done = await fit(w.instance, { ...w, may: (m) => m.slug === 'core' });
  assert.deepEqual([done.changed, done.off.sort(), done.left], [[], ['config', 'core'], []]);
  assert.deepEqual(w.files(), ['config-0.2.2.jar.disabled', 'core-0.2.jar.disabled', 'sodium-0.4.10.jar']);

  const own = world('1.20', mods);
  for (const m of ['sodium', 'config', 'core', 'mine']) await own.put(m);
  const kept = await fit(own.instance, { ...own, may: (m) => m.slug === 'core' });
  assert.deepEqual([kept.changed, kept.off, kept.left.length], [[], [], 1], 'the library is the player\'s mod\'s too: said, not touched');
  assert.deepEqual(own.files(), ['config-0.2.2.jar', 'core-0.2.jar', 'mine-1.jar', 'sodium-0.4.10.jar']);
});

test('„does not work with”: the mod that is named gives way, Sodium and Fabric API never; a fitting copy inside another mod counts', async () => {
  const w = world('1.21.4', {
    sodium: [['0.6.13', { breaks: { moreculling: '<1.2.4', 'fabric-api': '<9' } }]],
    'fabric-api': [['0.119', { provides: ['fabric'] }]],
    moreculling: [['1.2.3', {}], ['1.2.2', {}]],
    extra: [['1', { depends: { mixinextras: '>=0.4' } }, { inside: [{ id: 'mixinextras', version: '0.5' }] }]],
    mixinextras: [['0.3', {}]],
  });
  for (const m of ['sodium', 'fabric-api', 'moreculling', 'extra', 'mixinextras']) await w.put(m);
  const done = await fit(w.instance, { ...w, may: () => true });
  assert.deepEqual(done.off, ['moreculling']);
  assert.deepEqual(done.left.map((c) => [c.mod.id, c.id]), [['sodium', 'fabric-api']]);
  assert.ok(w.files().includes('extra-1.jar') && w.files().includes('mixinextras-0.3.jar'));
});

test('a library inside a mod that wants another game: the mod is exchanged, or goes off', async () => {
  const inside = [{ id: 'fzzy_config', version: '0.2.2+1.20.1', depends: { minecraft: '>=1.20.1' } }];
  const w = world('1.20', {
    particle: [['0.2.0', { depends: { minecraft: '>=1.20', fzzy_config: '>=0.2.2' } }, { inside }], ['0.1.9', { depends: { minecraft: '>=1.20' } }]],
    other: [['1', { depends: { minecraft: '>=1.20' } }, { inside }]], // it carries one but does not need it: the loader leaves it out
  });
  for (const m of ['particle', 'other']) await w.put(m);
  assert.deepEqual(conflicts(w.instance).map((c) => [c.mod.id, c.id]), [['particle', 'fzzy_config']]);
  assert.deepEqual((await fit(w.instance, { ...w, may: () => true })).changed, ['particle']);
  assert.deepEqual(w.files(), ['other-1.jar', 'particle-0.1.9.jar']);
  const fine = world('1.20.1', { particle: [['0.2.0', { depends: { fzzy_config: '*' } }, { inside }]] });
  await fine.put('particle');
  assert.deepEqual(conflicts(fine.instance), []);
});

test('without a connection the start is still saved: the mod that does not fit goes off', async () => {
  const w = world('1.20.5', { sodium: [['0.5.8', {}]], iris: [['1.7.2', { depends: { sodium: ['0.5.9', '0.5.11'] } }]] });
  for (const m of ['sodium', 'iris']) await w.put(m);
  const done = await beforeStart(w.instance, { ...w, modrinth: { versions: async () => { throw new Error('offline'); } }, may: () => true });
  assert.deepEqual([done.off, w.files()], [['iris'], ['iris-1.7.2.jar.disabled', 'sodium-0.5.8.jar']]);
  assert.equal(await beforeStart({ ...w.instance, loader: 'forge' }, w), null, 'only Fabric mods say it in a way that is read here');
});

test('Krypton and e4mc: with both no world of one\'s own opens – Krypton rests while e4mc is there and comes back after it', async () => {
  const mods = { krypton: [['0.2.8', {}], ['0.2.7', {}]], e4mc: [['6.2.3', {}], ['5.5.4', {}]], sodium: [['0.6.13', {}]] };
  const w = world('1.21.4', mods);
  for (const m of ['krypton', 'e4mc', 'sodium']) await w.put(m);
  const tools = { ...w, may: (item) => item.slug !== 'e4mc' };
  const done = await beforeStart(w.instance, tools);
  assert.deepEqual([done.off, done.changed, Object.keys(done.why)], [['krypton'], [], ['krypton']]);
  assert.match(done.why.krypton, /e4mc/);
  assert.deepEqual(w.files(), ['e4mc-6.2.3.jar', 'krypton-0.2.8.jar.disabled', 'sodium-0.6.13.jar']);
  assert.deepEqual(w.asked, [], 'no other version is looked for – none helps');
  assert.equal(await beforeStart(w.instance, tools), null);

  w.content.setEnabled(w.instance, 'mod', 'sodium-0.6.13.jar', false); // something else changes: it goes on resting
  assert.deepEqual((await beforeStart(w.instance, tools)).back, []);
  assert.ok(w.files().includes('krypton-0.2.8.jar.disabled'));

  w.content.setEnabled(w.instance, 'mod', 'e4mc-6.2.3.jar', false);
  assert.deepEqual((await beforeStart(w.instance, tools)).back, ['krypton']);
  assert.ok(w.files().includes('krypton-0.2.8.jar'));
  w.content.setEnabled(w.instance, 'mod', 'krypton-0.2.8.jar', false); // now the player's own choice: it stays off
  assert.deepEqual((await beforeStart(w.instance, tools)).back, []);
  assert.ok(w.files().includes('krypton-0.2.8.jar.disabled'));

  const seen = world('1.21.4', mods); // looked at by a launcher that did not know this pair yet: looked at again
  for (const m of ['krypton', 'e4mc']) await seen.put(m);
  const known = QUARRELS.splice(0);
  assert.deepEqual((await beforeStart(seen.instance, { ...seen, may: tools.may })).off, []);
  assert.equal(await beforeStart(seen.instance, { ...seen, may: tools.may }), null);
  QUARRELS.push(...known);
  assert.deepEqual((await beforeStart(seen.instance, { ...seen, may: tools.may })).off, ['krypton']);

  const old = world('1.21.4', mods); // e4mc before 6.0 leaves the login alone
  await old.put('krypton');
  await old.put('e4mc', '5.5.4');
  assert.deepEqual(conflicts(old.instance), []);
  const quilt = { ...w.instance, loader: 'quilt' };
  w.content.setEnabled(w.instance, 'mod', 'krypton-0.2.8.jar', true);
  w.content.setEnabled(w.instance, 'mod', 'e4mc-6.2.3.jar', true);
  assert.deepEqual(conflicts(quilt).map((c) => c.other.id), ['krypton'], 'the same on Quilt');
});
