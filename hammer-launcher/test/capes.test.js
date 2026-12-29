'use strict';

// Peleryny: two Hammer capes for everybody, the rest with Hammer+ or bought, one's own (a picture, Kreator peleryny) with
// Hammer+ or bought once for młotki, and the on/off switch.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const BASE = 'https://hammerclient.com/api/launcher';
const DESIGN = 'stripes-1b2a4a-ffbd78-hammer-ffd166-gold';

/** A real (tiny) PNG of the given size. */
function png(width, height) {
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc(64))), chunk('IEND', Buffer.alloc(0))]);
}

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', 0, null);
  return child;
}

/** The shop's PUT /cape – it records how the account proved itself (Hammer+ code or Minecraft sign-in). */
function fakeShop() {
  const shop = { calls: [] };
  shop.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    shop.calls.push({ url: String(url), method: init.method ?? 'GET', code: init.headers?.authorization ?? null, minecraft: init.headers?.['x-minecraft-token'] ?? null, body });
    if (String(url) === `${BASE}/cape`) return new Response(JSON.stringify({ cape: body.cape }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ error: 'nie ma' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  shop.last = () => shop.calls.filter((c) => c.url === `${BASE}/cape`).at(-1);
  return shop;
}

/** bought: ids of the capes the account bought in the Sklep („design” = Kreator peleryny, „custom” = one's own picture). */
function setup({ plus = false, bought = [] } = {}) {
  const keys = plusKeys();
  const shop = fakeShop();
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.3.1', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let file = null;
  let child = null;
  const root = tmpDir();
  if (bought.length) {
    fs.mkdirSync(path.join(root, 'items'), { recursive: true });
    const items = bought.map((ref, i) => ({ id: `000000000${i}`, type: 'cosmetic', slot: 'cape', ref, name: ref, at: 1, shop: true }));
    fs.writeFileSync(path.join(root, 'items', 'owned.json'), JSON.stringify({ [GRACZ.id]: { at: 1, items } }));
  }
  const s = createServices({
    root,
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token-minecrafta' }) },
    fetchFn: shop.fetch,
    clientDir,
    pickFile: async () => file,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
  });
  const code = keys.code({ mc: GRACZ.id });
  if (plus) s.plus.activate(code);
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  const pick = (buf) => {
    file = buf ? path.join(tmpDir('pic'), 'peleryna.png') : null;
    if (buf) fs.writeFileSync(file, buf);
  };
  const launcherFile = () => JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  const capePng = path.join(instance.dir, 'config', 'hammerclient', 'cape.png');
  /** One start of the game – it is closed again right away. */
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
    await s.afterSessions();
  };
  return { s, shop, instance, code, pick, launcherFile, capePng, play };
}

test('without Hammer+: Hammer and Żar are for everybody – shown to others through the account\'s own Minecraft sign-in', async () => {
  const { s, shop, play, launcherFile } = setup();
  const state = s.plus.capes();
  assert.equal(state.plus, false);
  assert.deepEqual(state.capes.filter((c) => c.free).map((c) => c.id), ['hammer', 'ember']);
  const res = await s.plus.setCape('ember');
  assert.deepEqual([res.selected, res.on, res.shared], ['ember', true, true]);
  assert.deepEqual([shop.last().method, shop.last().code, shop.last().minecraft, shop.last().body], ['PUT', null, 'token-minecrafta', { cape: 'ember' }]);
  // The others and one's own picture are Hammer+.
  await assert.rejects(s.plus.setCape('gold'), /Peleryny Hammer\+/);
  await assert.rejects(s.plus.pickCape(), /Własną pelerynę z obrazka masz z Hammer\+ albo po jednym zakupie w Sklepie/);
  await assert.rejects(s.plus.saveDesign(DESIGN), /Kreator peleryny masz z Hammer\+ albo po jednym zakupie w Sklepie/);
  assert.deepEqual([state.mayDesign, state.mayCustom], [false, false]);
  // The game draws it.
  await play();
  assert.equal(launcherFile().cape, 'ember');
  assert.equal(launcherFile().plusUrl, 'https://hammerclient.com/launcher#plus', 'the mod\'s Hammer+ button opens Hammer+ on the website');
});

test('the switch: off – no cape in the game and none for others; on – the same one again (and the Mojang cape to bring back)', async () => {
  const { s, shop, play, launcherFile } = setup({ plus: true });
  await s.plus.setCape('frost');
  const off = await s.plus.setCapeOn(false, 'migrator');
  assert.deepEqual([off.on, off.selected, off.lastMojang], [false, 'frost', 'migrator'], 'the choice is kept');
  assert.equal(shop.last().body.cape, null, 'others no longer see it');
  await play();
  assert.equal(launcherFile().cape, '');
  const on = await s.plus.setCapeOn(true);
  assert.deepEqual([on.on, on.selected, on.lastMojang], [true, 'frost', 'migrator']);
  assert.equal(shop.last().body.cape, 'frost');
  // Picking a cape while it is off turns it on.
  await s.plus.setCapeOn(false, '');
  assert.equal((await s.plus.setCape('gold')).on, true);
});

test('one\'s own cape (Hammer+): only the cape layout, at most 512 KB – it goes into the game, nobody else is sent it', async () => {
  const { s, shop, play, pick, launcherFile, capePng } = setup({ plus: true });
  assert.equal((await s.plus.setCape('hammer')).selected, 'hammer');
  await assert.rejects(s.plus.setCape('custom'), /Najpierw wgraj własną pelerynę/);
  pick(null);
  assert.equal(await s.plus.pickCape(), null, 'the dialog was cancelled');
  pick(png(64, 64));
  await assert.rejects(s.plus.pickCape(), /układ peleryny Minecrafta.*64×64/);
  pick(png(100, 50));
  await assert.rejects(s.plus.pickCape(), /100×50/);
  pick(Buffer.from('to nie jest obrazek'));
  await assert.rejects(s.plus.pickCape(), /To nie jest obraz PNG/);
  pick(Buffer.concat([png(64, 32), Buffer.alloc(600 * 1024)]));
  await assert.rejects(s.plus.pickCape(), /za duży/);

  const picture = png(128, 64);
  pick(picture);
  const res = await s.plus.pickCape();
  assert.deepEqual([res.selected, res.on], ['custom', true]);
  assert.match(res.custom, /^data:image\/png;base64,/);
  assert.match(res.note, /widzisz tylko Ty/);
  assert.equal(shop.last().body.cape, null, 'the picture itself never leaves the computer');
  await play();
  assert.equal(launcherFile().cape, 'custom');
  assert.ok(fs.readFileSync(capePng).equals(picture), 'the game gets config/hammerclient/cape.png');
  // Another cape: the picture leaves the instance at the next start.
  await s.plus.setCape('royal');
  await play();
  assert.equal(fs.existsSync(capePng), false);
  assert.equal(launcherFile().cape, 'royal');
  // Removing it is always possible; without Hammer+ it cannot be worn.
  await s.plus.setCape('custom');
  const gone = await s.plus.removeCape();
  assert.deepEqual([gone.custom, gone.selected], [null, '']);
  pick(picture);
  await s.plus.pickCape();
  s.plus.remove();
  assert.equal(s.plus.capes().selected, '', 'without Hammer+ one\'s own cape counts as none');
  await play();
  assert.equal(launcherFile().cape, '');
  assert.equal(fs.existsSync(capePng), false);
});

test('one\'s own cape picked while the game runs: the picture is there before the game is told to draw it', async () => {
  const { s, instance, pick, launcherFile, capePng } = setup({ plus: true });
  await s.plus.setCape('gold');
  await s.launch(instance.id);
  assert.deepEqual([launcherFile().cape, fs.existsSync(capePng)], ['gold', false]);
  const first = png(128, 64);
  pick(first);
  const real = fs.renameSync;
  let there = null;
  fs.renameSync = (from, to) => {
    if (String(to).endsWith('hammerclient-launcher.json')) there ??= fs.existsSync(capePng);
    return real(from, to);
  };
  try {
    await s.plus.pickCape();
  } finally {
    fs.renameSync = real;
  }
  assert.equal(there, true, 'the picture comes first');
  assert.equal(launcherFile().cape, 'custom');
  assert.ok(fs.readFileSync(capePng).equals(first));
  const second = png(256, 128);
  pick(second);
  await s.plus.pickCape();
  assert.ok(fs.readFileSync(capePng).equals(second), 'another picture reaches the same game');
  s.games.stop(instance.id);
  await s.afterSessions();
});

test('Kreator peleryny bought for młotki: works without Hammer+ – others see the design, one\'s own picture is still not bought', async () => {
  const { s, shop, play, launcherFile } = setup({ bought: ['design'] });
  const state = s.plus.capes();
  assert.deepEqual([state.plus, state.mayDesign, state.mayCustom], [false, true, false]);
  await assert.rejects(s.plus.setCape('design'), /Najpierw zaprojektuj pelerynę w kreatorze/);
  await assert.rejects(s.plus.pickCape(), /Własną pelerynę z obrazka masz z Hammer\+/, 'each of the two is bought on its own');
  await assert.rejects(s.plus.setCape('gold'), /Peleryny Hammer\+/, 'it is not a Hammer+');
  const res = await s.plus.saveDesign(DESIGN);
  assert.deepEqual([res.selected, res.on, res.design, res.shared], ['design', true, DESIGN, true]);
  assert.deepEqual([shop.last().method, shop.last().code, shop.last().minecraft, shop.last().body], ['PUT', null, 'token-minecrafta', { cape: 'design', design: DESIGN }], 'told with the account\'s own sign-in');
  const told = shop.calls.length;
  await s.plus.setCape('design');
  assert.equal(shop.calls.length, told, 'the same design is not told twice');
  await s.plus.saveDesign('stars-3b1f7a-ffd166-moon-ffd166-silver');
  assert.equal(shop.last().body.design, 'stars-3b1f7a-ffd166-moon-ffd166-silver', 'a new design is told again');
  await play();
  assert.deepEqual([launcherFile().cape, launcherFile().capeDesign], ['design', 'stars-3b1f7a-ffd166-moon-ffd166-silver']);
  assert.deepEqual(launcherFile().unlocked.capes, ['design'], 'the mod draws it without Hammer+');
});

test('one\'s own picture bought for młotki: worn without Hammer+, never sent to anybody; the designer is still not bought', async () => {
  const { s, shop, play, pick, launcherFile, capePng } = setup({ bought: ['custom'] });
  assert.deepEqual([s.plus.capes().mayDesign, s.plus.capes().mayCustom], [false, true]);
  await assert.rejects(s.plus.setCape('custom'), /Najpierw wgraj własną pelerynę/);
  await assert.rejects(s.plus.saveDesign(DESIGN), /Kreator peleryny masz z Hammer\+/);
  const picture = png(128, 64);
  pick(picture);
  const res = await s.plus.pickCape();
  assert.deepEqual([res.selected, res.on], ['custom', true]);
  assert.ok(!shop.calls.some((c) => c.body?.cape), 'the picture and its name stay on this computer');
  await play();
  assert.equal(launcherFile().cape, 'custom');
  assert.ok(fs.readFileSync(capePng).equals(picture));
});

test('bought and with Hammer+: what was bought stays when Hammer+ ends', async () => {
  const { s, pick } = setup({ plus: true, bought: ['design'] });
  pick(png(64, 32));
  await s.plus.pickCape();
  s.plus.remove();
  assert.equal(s.plus.capes().selected, '', 'the picture was only there with Hammer+');
  await s.plus.saveDesign(DESIGN);
  assert.equal(s.plus.capes().selected, 'design');
});
