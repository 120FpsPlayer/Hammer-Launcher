'use strict';

/* The short look at the files of an installed game (src/main/filecheck.js): what lets it say „all there”, and everything that
   brings the long check back. */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stillThere, remember, forget, SEAL, MAX_AGE_MS } = require('../src/main/filecheck');
const { ensureMinecraft } = require('../src/main/installer');
const { createServices } = require('../src/main/services');

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return { sha1: sha1(text), size: Buffer.byteLength(text) };
};

/** A tiny installed Minecraft: a jar, two libraries, three sounds – and a loader version on top with a library of its own. */
function installed(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const paths = { root, versions: path.join(root, 'versions') };
  const jar = put(path.join(paths.versions, '1.0', '1.0.jar'), 'the game');
  const lib = (name, text) => {
    const file = `org/x/${name}/1/${name}-1.jar`;
    return { name: `org.x:${name}:1`, downloads: { artifact: { path: file, url: `https://libraries.minecraft.net/${file}`, ...put(path.join(root, 'libraries', file), text) } } };
  };
  const sounds = ['one', 'two', 'three'];
  const objects = {};
  for (const s of sounds) {
    objects[`${s}.ogg`] = { hash: sha1(s), size: s.length };
    put(path.join(root, 'assets', 'objects', sha1(s).slice(0, 2), sha1(s)), s);
  }
  const index = JSON.stringify({ objects });
  put(path.join(root, 'assets', 'indexes', '1.json'), index);
  put(path.join(root, 'assets', 'indexes', `${sha1(index)}.json`), index);
  const json = {
    id: '1.0', type: 'release', mainClass: 'x.Main', minecraftArguments: '', assets: '1', assetIndex: { id: '1', sha1: sha1(index), size: index.length, totalSize: 9, url: 'https://piston-meta.mojang.com/x.json' },
    downloads: { client: { ...jar, url: 'https://piston-data.mojang.com/client.jar' } }, libraries: [lib('a', 'lib a'), lib('b', 'lib b')], javaVersion: { component: 'jre-legacy', majorVersion: 8 },
  };
  put(path.join(paths.versions, '1.0', '1.0.json'), JSON.stringify(json));
  const loader = { id: '1.0-loader', inheritsFrom: '1.0', type: 'release', mainClass: 'y.Main', arguments: { game: [], jvm: [] }, libraries: [lib('loader', 'the loader')] };
  put(path.join(paths.versions, '1.0-loader', '1.0-loader.json'), JSON.stringify(loader));
  return { root, paths, sound: path.join(root, 'assets', 'objects', sha1('two').slice(0, 2), sha1('two')), library: (n) => path.join(root, 'libraries', 'org', 'x', n, '1', `${n}-1.jar`) };
}

test('after one long check the files are only looked at – until one of them is not as it was', async (t) => {
  const g = installed(t);
  assert.equal(await stillThere(g.paths, '1.0'), false, 'never checked yet');
  await remember(g.paths, '1.0');
  assert.equal(await stillThere(g.paths, '1.0'), true);

  fs.renameSync(g.sound, `${g.sound}.gone`);
  assert.equal(await stillThere(g.paths, '1.0'), false, 'a sound an antivirus took away');
  assert.equal(await stillThere(g.paths, '1.0', { assets: false }), true, '(not asked about)');
  fs.renameSync(`${g.sound}.gone`, g.sound);
  assert.equal(await stillThere(g.paths, '1.0'), true);

  fs.appendFileSync(g.library('a'), '!');
  assert.equal(await stillThere(g.paths, '1.0'), false, 'a library that is longer');
  await remember(g.paths, '1.0');
  assert.equal(await stillThere(g.paths, '1.0'), true);
  fs.utimesSync(g.library('b'), new Date(), new Date(Date.now() - 5000));
  assert.equal(await stillThere(g.paths, '1.0'), false, 'a library somebody wrote again');
});

test('a crash, a month, another clock or a damaged note: everything is read again', async (t) => {
  const g = installed(t);
  await remember(g.paths, '1.0');
  forget(g.paths, '1.0', null, undefined, 'never-there');
  assert.equal(await stillThere(g.paths, '1.0'), false, 'forgotten');
  await remember(g.paths, '1.0');
  assert.equal(await stillThere(g.paths, '1.0', { now: Date.now() + MAX_AGE_MS + 1000 }), false, '30 days');
  assert.equal(await stillThere(g.paths, '1.0', { now: Date.now() - 3 * 24 * 3600 * 1000 }), false, 'the clock went back');
  fs.writeFileSync(path.join(g.paths.versions, '1.0', SEAL), '{"format":1,');
  assert.equal(await stillThere(g.paths, '1.0'), false);
  await remember(g.paths, '1.0-loader');
  assert.equal(await stillThere(g.paths, '1.0-loader', { assets: false }), true, 'the loader has a note of its own …');
  fs.rmSync(g.library('loader'));
  assert.equal(await stillThere(g.paths, '1.0-loader', { assets: false }), false, '… with its own library');
  await remember(g.paths, '1.0-loader');
  assert.equal(fs.existsSync(path.join(g.paths.versions, '1.0-loader', SEAL)), false, 'nothing is written down while a file is missing');
});

test('an installed game starts without the internet and without reading its files again', async (t) => {
  const g = installed(t);
  const dispatcher = { dispatch: () => assert.fail('nothing may be asked of the network'), close: async () => null };
  await remember(g.paths, '1.0');
  const stages = [];
  const progress = { stage: (s) => stages.push(s), context: () => assert.fail('the long check began') };
  assert.equal((await ensureMinecraft(g.paths, '1.0', { progress, dispatcher })).id, '1.0');
  assert.deepEqual(stages, ['minecraft']);
});

test('a game that crashed, or never started, has its files read again at the next start; an ordinary end does not', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hammer-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const s = createServices({ root, config: { brand: 'HammerShop' }, accounts: { list: () => [] }, emit: () => null, launchFn: async () => null });
  const { id } = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  s.instances.patchInternal(id, { versionId: 'fabric-loader-1-1.21.1' });
  const notes = ['1.21.1', 'fabric-loader-1-1.21.1'].map((v) => path.join(root, 'versions', v, SEAL));
  const write = () => notes.forEach((f) => put(f, '{}'));
  for (const [state, stays] of [[{ state: 'exited', code: 0, playedMs: 5000 }, true], [{ state: 'crashed', code: 1, playedMs: 5000 }, false], [{ state: 'exited', code: null, playedMs: 0, failed: true }, false]]) {
    write();
    s.games.emit('state', { instanceId: id, ...state });
    assert.deepEqual(notes.map((f) => fs.existsSync(f)), [stays, stays], JSON.stringify(state));
  }
});
