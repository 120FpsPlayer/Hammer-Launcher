'use strict';

// Dodatki na postać (Hammer+): wings, a halo, a hat and a pet for Hammer Client – next to the capes, and the moving capes.
// An active Hammer+ gives its set only (src/main/plusset.js – four of every kind, the four still capes); the rest is
// bought in the Sklep (test/codeitems.test.js has the set the website sends).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createServices } = require('../src/main/services');
const { loadCosmetics, fileOf, cleanLook, idsOf, ITEM_SKIN_SLOTS, STYLE_SLOTS } = require('../src/main/cosmetics');
const { loadCapes } = require('../src/main/capes');
const { sanitize, plusOnly } = require('../src/main/settings');
const { tmpDir, plusKeys } = require('./helpers');

const GRACZ = { id: '0123456789abcdef0123456789abcdef', name: 'HammerGracz' };
const BASE = 'https://hammerclient.com/api/launcher';
const NONE = { wings: '', halo: '', hat: '', pet: '' };

function fakeChild() {
  const child = new EventEmitter();
  child.kill = () => child.emit('exit', 0, null);
  return child;
}

/** The shop's PUT /cape – the bodies it was sent. */
function fakeShop() {
  const shop = { calls: [] };
  shop.fetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    shop.calls.push({ url: String(url), method: init.method ?? 'GET', code: init.headers?.authorization ?? null, body });
    if (String(url) === `${BASE}/session`) return new Response(JSON.stringify({ session: `HL1.${Buffer.from(JSON.stringify({ mc: GRACZ.id, n: 1 })).toString('base64url')}.${'s'.repeat(43)}`, mc: GRACZ.id, name: GRACZ.name, until: Date.now() + 86_400_000 }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url) === `${BASE}/gallery`) return new Response(JSON.stringify({ id: 'g_0123456789ab' }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url) === `${BASE}/cape`) return new Response(JSON.stringify({ cape: body.cape, ...(body.cosmetics !== undefined && { cosmetics: body.cosmetics }) }), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ error: 'nie ma' }), { status: 404, headers: { 'content-type': 'application/json' } });
  };
  shop.capeCalls = () => shop.calls.filter((c) => c.url === `${BASE}/cape`);
  shop.last = () => shop.capeCalls().at(-1);
  return shop;
}

function setup({ plus = false, copyImage = null, emit = undefined } = {}) {
  const keys = plusKeys();
  const shop = fakeShop();
  const clientDir = tmpDir('hc');
  fs.writeFileSync(path.join(clientDir, 'versions.json'), JSON.stringify({ version: '2.4.0', jars: [{ file: 'hammer-client-1.21.1.jar', minecraft: ['1.21.1'] }] }));
  fs.writeFileSync(path.join(clientDir, 'hammer-client-1.21.1.jar'), 'jar');
  let child = null;
  const s = createServices({
    root: tmpDir(),
    config: { brand: 'HammerShop', website: 'https://hammerclient.com', plusPublicKey: keys.publicKey, server: { address: '' } },
    accounts: { list: () => [GRACZ], launchAuth: async () => ({ ...GRACZ, accessToken: 'token-minecrafta' }) },
    fetchFn: shop.fetch,
    clientDir,
    prepareFn: async () => ({ versionId: 'fabric-loader-0.16.10-1.21.1', javaPath: '/java/bin/java', javaMajor: 21 }),
    launchFn: async () => (child = fakeChild()),
    copyImage,
    ...(emit && { emit }),
  });
  const code = keys.code({ mc: GRACZ.id });
  if (plus) s.plus.activate(code);
  const instance = s.instances.create({ name: 'Hammer', mcVersion: '1.21.1', loader: 'fabric' });
  fs.writeFileSync(path.join(instance.dir, 'mods', 'fabric-api-0.110.jar'), 'api');
  const launcherFile = () => JSON.parse(fs.readFileSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json'), 'utf8'));
  const play = async () => {
    await s.launch(instance.id);
    child.emit('exit', 0, null);
    await s.afterSessions();
  };
  return { s, shop, code, launcherFile, play, instance, child: () => child };
}

const look = (state) => ({ wings: state.wings, halo: state.halo, hat: state.hat, pet: state.pet });
const PETS = ['fox', 'babydragon', 'ghost', 'bee', 'minihammer', 'cat', 'dog', 'panda', 'penguin', 'owl', 'axolotl', 'slime', 'robot', 'turtle', 'bat', 'bunny', 'duck', 'hedgehog', 'parrot', 'unicorn', 'ufo', 'snowman', 'frog', 'capybara', 'jellyfish'];
/** The pets that walk: they stand on the ground by the foot, the others fly by the shoulder. */
const WALKERS = ['fox', 'cat', 'dog', 'panda', 'penguin', 'axolotl', 'slime', 'turtle', 'bunny', 'duck', 'hedgehog', 'unicorn', 'snowman', 'frog', 'capybara'];
const WINGS = ['angel', 'dragon', 'butterfly', 'phoenix', 'icewings', 'batwings', 'fairy', 'mech', 'galaxy', 'dragonfly', 'leafwings', 'crystalwings', 'bonewings', 'pixelwings', 'cloudwings'];
const HALOS = ['halo', 'halofrost', 'halofire', 'halorainbow', 'halovoid', 'haloneon', 'halonature', 'halostar', 'halocandy', 'haloroyal', 'halocyber', 'haloheart'];
const HATS = ['crown', 'tophat', 'santa', 'wizard', 'viking', 'headphones', 'catears', 'devilhorns', 'partyhat', 'cap', 'flowercrown', 'strawhat', 'astronaut', 'bunnyears', 'pirate', 'chef', 'cowboy', 'beanie', 'propeller', 'mushroom', 'knighthelm', 'kabuto', 'beret', 'unicornhorn', 'dinohood', 'froghat', 'cakehat', 'antlers', 'ushanka', 'hardhat', 'tvhead', 'sombrero'];
const TRAILS = ['sparkle', 'flame', 'hearts', 'snow', 'rainbow', 'notes', 'electric', 'magic', 'cherry', 'stardust', 'souls', 'leaves', 'fireflies', 'shadow', 'ocean', 'toxic'];
// the wardrobe (22 December): clothes over the skin, things on the hands, round the neck, on the face and on the back, an aura
const WARDROBE = {
  shirt: ['hoodie', 'suit', 'leather', 'tracksuit', 'kimono', 'spacesuit', 'xmassweater', 'tshirt', 'jersey', 'neonvest', 'flannel', 'puffer', 'knightarmor', 'samuraiarmor', 'piratecoat', 'varsity', 'basketball', 'cybersuit', 'labcoat', 'hawaiian', 'wizardrobe', 'racing', 'skeletonhoodie', 'candysweater'],
  pants: ['jeans', 'joggers', 'camo', 'shorts', 'suitpants', 'trackpants', 'rippedjeans', 'spacepants', 'hakama', 'neonpants', 'knightlegs', 'samurailegs', 'piratepants', 'basketshorts', 'cyberpants', 'racingpants', 'plaidpants', 'wizardpants'],
  shoes: ['sneakers', 'boots', 'goldshoes', 'neonkicks', 'bunnyslippers', 'wingedshoes', 'knightboots', 'samuraisandals', 'pirateboots', 'basketshoes', 'cyberboots', 'cowboyboots', 'flipflops', 'rocketboots'],
  hands: ['mittens', 'boxinggloves', 'goldbracelets', 'cybergauntlets', 'knightgauntlets', 'studbands', 'fingerless', 'watch'],
  neck: ['scarf', 'goldchain', 'tie', 'bowtie', 'kerchief', 'medal', 'neckphones', 'lei'],
  face: ['glasses', 'sunglasses', 'ninjamask', 'bandana', 'eyepatch', 'cybervisor', 'respirator', 'monocle', 'skigoggles', 'glasses3d', 'heartglasses', 'onimask', 'beard', 'vrheadset'],
  back: ['backpack', 'katana', 'jetpack', 'backguitar', 'quiver', 'backshield', 'turtleshell', 'balloons', 'skateboard', 'teddy', 'banner', 'anchor', 'boombox', 'battleaxe'],
  aura: ['magiccircle', 'stars', 'planets', 'bubble', 'lanterns', 'firering', 'energyrings', 'stormcloud', 'heartaura', 'blizzard', 'butterflies', 'musicaura'],
};
const BARE = { ...({ shirt: '', pants: '', shoes: '', hands: '', neck: '', face: '', back: '', aura: '' }), shield: '', axe: '', trident: '', title: '', entrance: '', walk: '', pose: '' };

test("a season's things: an id belongs to its slot, their pictures have a name of their own, the season is passed on", () => {
  const dir = tmpDir('season');
  const file = path.join(dir, 'cosmetics.json');
  const place = { x: 0, y: 0, w: 4, h: 4 };
  fs.writeFileSync(file, JSON.stringify([
    { id: 's1phoenix', slot: 'wings', file: 'wings_s1phoenix', season: 1, name: 'Skrzydła Feniksa', front: place, back: place },
    { id: 's1phoenix', slot: 'pet', file: 'pet_s1phoenix', season: 1, name: 'Mały feniks', front: place, back: place },
    { id: 's1phoenix', slot: 'pet', name: 'jeszcze raz', front: place, back: place },
    { id: 'angel', slot: 'wings', name: 'Anielskie', file: '../../x', season: -1, front: place, back: place },
  ]));
  const list = loadCosmetics(file);
  assert.deepEqual(list.map((c) => [c.slot, c.id, fileOf(c), c.season]), [['wings', 's1phoenix', 'wings_s1phoenix', 1], ['pet', 's1phoenix', 'pet_s1phoenix', 1], ['wings', 'angel', 'angel', undefined]]);
  assert.deepEqual(['wings', 'pet'].map((slot) => cleanLook({ wings: 's1phoenix', pet: 's1phoenix' }, list)[slot]), ['s1phoenix', 's1phoenix']);
  const capes = path.join(dir, 'capes.json');
  fs.writeFileSync(capes, JSON.stringify([{ id: 's1phoenix', name: 'Peleryna Feniksa', frames: 24, fps: 12, season: 1 }, { id: 'gold', name: 'Złota' }]));
  assert.deepEqual(loadCapes(capes).map((c) => c.season), [1, undefined]);
});

test('the seasons\' things: all 78 of the website\'s list, marked with their season, each with its pictures', () => {
  const { BY_KEY } = require('../../hammershop-bot/src/web/seasonthings');
  const assets = path.join(__dirname, '..', 'src', 'renderer', 'assets');
  const json = (...file) => JSON.parse(fs.readFileSync(path.join(assets, ...file), 'utf8'));
  const styles = json('styles', 'styles.json');
  const mine = [
    ...loadCosmetics().map((c) => ({ ...c, kind: c.slot })), // the cosmetics, the item skins, the titles and entrances
    ...loadCapes().map((c) => ({ ...c, kind: 'cape' })),
    ...styles.sprays.map((s) => ({ ...s, kind: 'spray' })),
  ].filter((c) => c.season);
  const site = [...BY_KEY.values()];
  assert.equal(site.length, 78);
  // (a skin's full name is the website's; the three emotes are moved by the game's own code and have no list here)
  assert.deepEqual(new Map(mine.map((c) => [`${c.kind}/${c.id}`, [c.season, c.full || c.name]]).sort()), new Map(site.filter((t) => t.kind !== 'emote').map((t) => [t.key, [t.season, t.name]]).sort()));
  for (const c of mine.filter((x) => x.front || x.back)) {
    for (const view of ['front', 'back'].filter((v) => c[v])) {
      assert.ok(fs.existsSync(path.join(assets, 'cosmetics', `${fileOf(c)}-${view}.png`)), `${fileOf(c)}-${view}.png`);
      const p = c[view];
      assert.ok(p.x >= -12 && p.x + p.w <= 30 && p.y >= -12 && p.y + p.h <= 34, `${fileOf(c)} ${view} beside or on the figure`);
      assert.equal(p.skin === true, ['shirt', 'pants', 'shoes'].includes(c.slot), `${fileOf(c)} ${view}: on the skin`);
    }
  }
  assert.equal(mine.filter((c) => c.front || c.back).length, 13 * 3, 'twelve to wear and a trail a season');
  // the pictures of the season's page: 256 × 256, one of each thing, none of anything else
  assert.deepEqual(fs.readdirSync(path.join(assets, 'season')).filter((f) => f.endsWith('.webp')).sort(), site.map((t) => `${t.kind}-${t.id}.webp`).sort());
});

test('the list: wings, a halo, hats, pets and trails from cosmetics.json – the pictures for the tiles and the skin preview are there', () => {
  // (the titles, entrances, walks and poses after them: test/plusset.test.js)
  // (and what the seasons gave: the test after this one)
  const all = loadCosmetics().filter((c) => !STYLE_SLOTS.includes(c.slot) && !c.season);
  const list = all.filter((c) => !ITEM_SKIN_SLOTS.includes(c.slot));
  // the item skins come after them, from their own file, with no picture on the figure
  const skins = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'itemskins', 'itemskins.json'), 'utf8')).items.filter((i) => !i.season);
  assert.deepEqual(all.slice(list.length).map((c) => [c.id, c.slot, c.name, c.full, c.front, c.back]), skins.map((i) => [i.id, i.slot, i.name, i.full, null, null]));
  for (const i of skins) assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'itemskins', `${i.id}.png`)), `${i.id}.png`);
  // a moving one is a strip of its frames side by side (128 px each), a still one a single picture
  assert.deepEqual(all.slice(list.length).map((c) => [c.id, c.frames, c.frameMs]), skins.map((i) => [i.id, i.frames ?? 1, i.frameMs ?? 200]));
  for (const i of skins) assert.equal(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'itemskins', `${i.id}.png`)).readUInt32BE(16), 128 * (i.frames ?? 1), `${i.id}.png width`);
  assert.deepEqual(list.map((c) => [c.id, c.slot]), [...WINGS.map((id) => [id, 'wings']), ...HALOS.map((id) => [id, 'halo']), ...HATS.map((id) => [id, 'hat']), ...PETS.map((id) => [id, 'pet']), ...Object.entries(WARDROBE).flatMap(([slot, ids]) => ids.map((id) => [id, slot])), ...TRAILS.map((id) => [id, 'trail'])]);
  assert.deepEqual(list.map((c) => c.name), [
    'Anielskie', 'Smocze', 'Motyle', 'Ogniste', 'Lodowe', 'Nietoperza', 'Wróżki', 'Mechaniczne', 'Galaktyczne', 'Ważki',
    'Liściaste', 'Kryształowe', 'Kościane', 'Pikselowe', 'Chmurkowe', 'Złota', 'Lodowa', 'Ognista', 'Tęczowa', 'Mroczna',
    'Neonowa', 'Leśna', 'Gwiezdna', 'Cukierkowa', 'Królewska', 'Cyfrowa', 'Serduszkowa', 'Korona', 'Cylinder', 'Czapka Mikołaja',
    'Kapelusz czarodzieja', 'Hełm wikinga', 'Słuchawki', 'Kocie uszy', 'Diabelskie rogi', 'Imprezowa czapka', 'Czapka z daszkiem', 'Wianek', 'Kapelusz słomkowy', 'Hełm astronauty',
    'Uszy królika', 'Kapelusz pirata', 'Czapka kucharza', 'Kapelusz kowboja', 'Czapka z pomponem', 'Czapka ze śmigłem', 'Kapelusz muchomora', 'Hełm rycerza', 'Hełm samuraja', 'Beret',
    'Róg jednorożca', 'Kaptur dinozaura', 'Czapka żabka', 'Tort na głowie', 'Rogi renifera', 'Uszatka', 'Kask budowlańca', 'Telewizor na głowie', 'Sombrero', 'Lisek',
    'Smoczek', 'Duszek', 'Pszczółka', 'Młotek', 'Kotek', 'Piesek', 'Panda', 'Pingwin', 'Sowa', 'Aksolotl',
    'Glutek', 'Robocik', 'Żółwik', 'Nietoperz', 'Króliczek', 'Kaczuszka', 'Jeżyk', 'Papuga', 'Jednorożec', 'Mały UFO',
    'Bałwanek', 'Żabka', 'Kapibara', 'Meduza', 'Bluza Hammer', 'Garnitur', 'Skórzana kurtka', 'Bluza dresowa', 'Kimono', 'Skafander',
    'Sweter świąteczny', 'T-shirt z sercem', 'Koszulka piłkarska', 'Neonowa bluza', 'Koszula w kratę', 'Puchówka', 'Zbroja rycerza', 'Zbroja samuraja', 'Płaszcz pirata', 'Kurtka baseballowa',
    'Koszulka koszykarska', 'Cyber pancerz', 'Fartuch naukowca', 'Koszula hawajska', 'Szata czarodzieja', 'Kombinezon rajdowca', 'Bluza szkielet', 'Sweter z pączkiem', 'Jeansy', 'Dresy',
    'Bojówki moro', 'Szorty', 'Spodnie od garnituru', 'Spodnie dresowe', 'Dziurawe jeansy', 'Spodnie skafandra', 'Hakama', 'Neonowe spodnie', 'Nogawice rycerza', 'Spodnie samuraja',
    'Spodnie pirata', 'Spodenki koszykarskie', 'Cyber spodnie', 'Spodnie rajdowca', 'Spodnie w kratę', 'Dół szaty czarodzieja', 'Trampki', 'Glany', 'Złote buty', 'Neonowe buty',
    'Kapcie króliczki', 'Skrzydlate sandały', 'Buty rycerza', 'Sandały samuraja', 'Buty pirata', 'Buty koszykarskie', 'Cyber buty', 'Kowbojki z ostrogami', 'Klapki', 'Buty rakietowe',
    'Zimowe rękawiczki', 'Rękawice bokserskie', 'Złote bransolety', 'Cyber rękawice', 'Rękawice rycerza', 'Opaski z ćwiekami', 'Rękawiczki bez palców', 'Zegarek i bransoletka', 'Szalik', 'Złoty łańcuch',
    'Krawat', 'Muszka', 'Chusta kowboja', 'Medal', 'Słuchawki na szyi', 'Wieniec hawajski', 'Okulary', 'Okulary przeciwsłoneczne', 'Maska ninja', 'Bandana',
    'Opaska pirata', 'Cyber wizjer', 'Cyber maska', 'Monokl', 'Gogle narciarskie', 'Okulary 3D', 'Okulary serduszka', 'Maska oni', 'Broda pirata', 'Gogle VR',
    'Plecak', 'Miecz na plecach', 'Plecak odrzutowy', 'Gitara na plecach', 'Kołczan', 'Tarcza na plecach', 'Skorupa żółwia', 'Balony', 'Deskorolka na plecach', 'Miś w plecaku',
    'Sztandar samuraja', 'Kotwica na plecach', 'Boombox na plecach', 'Topór na plecach', 'Magiczny krąg', 'Gwiezdny wir', 'Układ planetarny', 'Tarcza energii', 'Lampiony', 'Krąg ognia',
    'Pierścienie energii', 'Burzowa chmura', 'Wir serduszek', 'Śnieżna zamieć', 'Rój motyli', 'Winyl i nutki', 'Iskierki', 'Ogień', 'Serduszka', 'Śnieżynki',
    'Tęcza', 'Nutki', 'Błyskawice', 'Magia', 'Płatki wiśni', 'Gwiezdny pył', 'Dusze', 'Jesienne liście', 'Świetliki', 'Cień',
    'Morska bryza', 'Toksyczna',
  ]);
  assert.ok(list.every((c) => c.front && c.back), 'every placement is usable (pets beside the figure too)');
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'assets', 'cosmetics');
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'cosmetics.json'), 'utf8')).filter((c) => !c.season);
  for (const c of raw) {
    for (const view of ['front', 'back']) {
      assert.ok(fs.existsSync(path.join(dir, `${c.id}-${view}.png`)), `${c.id}-${view}.png`);
      const place = c[view];
      assert.ok(place && [place.x, place.y, place.w, place.h].every(Number.isFinite), `${c.id} ${view}: where it goes on the figure`);
      if (c.slot === 'pet') {
        // a pet goes beside the figure on its right: left of it from the front, right of it from behind – the preview
        // widens on that side (at most 14 skin pixels); the fox stands by the foot, the others fly by the shoulder
        assert.ok(view === 'front' ? place.x >= -15 && place.x + place.w <= 4 : place.x >= 12 && place.x + place.w <= 31, `${c.id} ${view} beside the figure`);
        if (WALKERS.includes(c.id)) assert.ok(place.y >= 14 && Math.abs(place.y + place.h - 32) < 0.01, `${c.id} ${view}: on the ground by the foot`);
        else assert.ok(place.y >= -9 && place.y + place.h <= 20, `${c.id} ${view}: by the shoulder`);
      } else if (c.slot === 'trail') {
        // a trail lies at the feet: behind the legs from the front, in front of them from behind
        assert.ok(place.x >= -1 && place.x + place.w <= 17 && place.y >= 20 && place.y + place.h <= 34, `${c.id} ${view} at the feet`);
        assert.equal(place.under === true, view === 'front', `${c.id} ${view}: behind the legs only from the front`);
      } else if (c.slot === 'aura') {
        // an aura goes round the whole figure: the preview widens on both sides for it (at most 14 skin pixels each)
        assert.ok(place.x >= -8 && place.x + place.w <= 24 && place.y >= -11 && place.y + place.h <= 34, `${c.id} ${view} round the figure`);
      } else if (c.slot === 'back') {
        // a thing on the back may stand out past a shoulder (the neck of a guitar): from the front it is behind the figure
        assert.ok(place.x >= -4 && place.x + place.w <= 20 && place.y >= -11, `${c.id} ${view} on the back`);
        assert.equal(place.under === true, view === 'front', `${c.id} ${view}: behind the figure only from the front`);
      } else {
        // the skin preview has one skin pixel of room on each side and 8 above the head – up to 14 for a tall hat
        // (core.js lookRoom), with a halo floating over it
        assert.ok(place.x >= -1 && place.x + place.w <= 17 && place.y >= -11, `${c.id} ${view} fits the preview`);
        // clothes lie right on the skin (under the cape and the rest), nothing else does
        assert.equal(place.skin === true, ['shirt', 'pants', 'shoes'].includes(c.slot), `${c.id} ${view}: on the skin`);
      }
    }
  }
  const bought = (slot) => [...idsOf(slot)].filter((id) => !/^s\d/.test(id)); // (s1…: a season's)
  assert.deepEqual(bought('hat'), HATS);
  assert.deepEqual(bought('pet'), PETS);
  assert.deepEqual(bought('trail'), TRAILS);
  assert.deepEqual(cleanLook({ wings: 'crown', halo: 'yes', hat: 'santa', pet: 'angel' }), { wings: '', halo: '', hat: 'santa', pet: '', trail: '', sword: '', pickaxe: '', bow: '', ...BARE }, 'only ids of the right slot');
  assert.deepEqual(cleanLook({ pet: 'ghost' }), { wings: '', halo: '', hat: '', pet: 'ghost', trail: '', sword: '', pickaxe: '', bow: '', ...BARE });
  assert.deepEqual(cleanLook({ trail: 'rainbow', pet: 'rainbow' }), { wings: '', halo: '', hat: '', pet: '', trail: 'rainbow', sword: '', pickaxe: '', bow: '', ...BARE });
  assert.deepEqual(cleanLook({ halo: true }), { wings: '', halo: 'halo', hat: '', pet: '', trail: '', sword: '', pickaxe: '', bow: '', ...BARE }, 'true (launchers before 1.0.3) is the golden halo');
  assert.deepEqual(cleanLook({ halo: 'halofire', hat: 'halofire' }), { wings: '', halo: 'halofire', hat: '', pet: '', trail: '', sword: '', pickaxe: '', bow: '', ...BARE });
  assert.deepEqual(cleanLook({ sword: 'sword_fire', pickaxe: 'bow_ice', bow: 'bow_ice' }), { wings: '', halo: '', hat: '', pet: '', trail: '', sword: 'sword_fire', pickaxe: '', bow: 'bow_ice', ...BARE }, 'item skins: only those of their slot');
  // the wardrobe: one id per slot, only an id of that very slot
  assert.deepEqual(cleanLook({ shirt: 'hoodie', pants: 'hoodie', shoes: 'sneakers', face: 'crown', back: 'backpack', aura: 'stars' }), { wings: '', halo: '', hat: '', pet: '', trail: '', sword: '', pickaxe: '', bow: '', shirt: 'hoodie', pants: '', shoes: 'sneakers', hands: '', neck: '', face: '', back: 'backpack', aura: 'stars', shield: '', axe: '', trident: '', title: '', entrance: '', walk: '', pose: '' });
  // the title and the entrance: worn the same way, no picture on the figure
  const styles = cleanLook({ title: 'title_og', entrance: 'entrance_portal', sword: 'title_og', walk: 'walk_ninja', pose: 'walk_ninja' });
  assert.deepEqual([styles.title, styles.entrance, styles.sword, styles.walk, styles.pose], ['title_og', 'entrance_portal', '', 'walk_ninja', '']);
  assert.equal(cleanLook({ title: 'entrance_portal' }).title, '');
  for (const [slot, ids] of Object.entries(WARDROBE)) assert.deepEqual(bought(slot), ids, slot);
  assert.deepEqual(loadCosmetics(path.join(dir, 'nie-ma.json')), []);
  // The moving capes are in the cape list, not free: the first five are strips of 16 frames, 10 per second, the newer ten of 24, 12 per second.
  const moving = loadCapes().filter((c) => c.frames && !c.season);
  assert.deepEqual(moving.slice(5).map((c) => c.id), ['lava', 'digital', 'winternight', 'storm', 'portal', 'rainbow', 'neoncity', 'reef', 'equalizer', 'fireworks']);
  assert.ok(moving.slice(5).every((c) => !c.free && c.frames === 24 && c.fps === 12));
  // every picture is there and is as big as its entry says: a strip of frames one under another, each twice as wide as high
  for (const c of loadCapes()) {
    const buf = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'assets', 'capes', `${c.id}.png`));
    assert.equal(buf.readUInt32BE(16), 2 * (buf.readUInt32BE(20) / (c.frames ?? 1)), `${c.id}.png`);
  }
  assert.deepEqual(moving.slice(0, 5), [{ id: 'flame', name: 'Płomień', free: false, frames: 16, fps: 10 }, { id: 'sparks', name: 'Iskry', free: false, frames: 16, fps: 10 }, { id: 'waves', name: 'Fale', free: false, frames: 16, fps: 10 }, { id: 'aurora', name: 'Zorza', free: false, frames: 16, fps: 10 }, { id: 'galaxy', name: 'Galaktyka', free: false, frames: 16, fps: 10 }]);
});

test('settings: the cosmetics are Hammer+ (only switching them on) and only ids that exist are kept', () => {
  const base = sanitize({});
  assert.deepEqual([base.cosmeticWings, base.cosmeticHalo, base.cosmeticHat, base.cosmeticPet], ['', false, '', '']);
  const next = sanitize({ cosmeticWings: 'dragon', cosmeticHalo: 1, cosmeticHat: 'tophat', cosmeticPet: 'bee' }, base);
  assert.deepEqual([next.cosmeticWings, next.cosmeticHalo, next.cosmeticHat, next.cosmeticPet], ['dragon', true, 'tophat', 'bee']);
  assert.deepEqual(plusOnly(base, next), ['Dodatki na postać', 'Dodatki na postać', 'Dodatki na postać', 'Dodatki na postać']);
  assert.deepEqual(plusOnly(next, base), [], 'taking them off never needs Hammer+');
  const wrong = sanitize({ cosmeticWings: 'santa', cosmeticHat: '../x', cosmeticHalo: false, cosmeticPet: 'crown' }, next);
  assert.deepEqual([wrong.cosmeticWings, wrong.cosmeticHalo, wrong.cosmeticHat, wrong.cosmeticPet], ['dragon', false, 'tophat', 'bee']);
  assert.equal(sanitize({ cosmeticPet: 5 }, next).cosmeticPet, 'bee');
  assert.equal(sanitize({ cosmeticPet: '' }, next).cosmeticPet, '');
  // the trail: Hammer+, only the five that exist
  assert.equal(base.cosmeticTrail, '');
  const trail = sanitize({ cosmeticTrail: 'rainbow' }, base);
  assert.equal(trail.cosmeticTrail, 'rainbow');
  assert.deepEqual(plusOnly(base, trail), ['Dodatki na postać']);
  assert.deepEqual(plusOnly(trail, base), []);
  assert.equal(sanitize({ cosmeticTrail: 'fox' }, trail).cosmeticTrail, 'rainbow');
  assert.equal(sanitize({ cosmeticTrail: '' }, trail).cosmeticTrail, '');
});

test('without Hammer+: the Dodatki are visible but locked – putting one on is refused, nothing reaches the game or the shop', async () => {
  const { s, shop, play, launcherFile } = setup();
  const state = s.plus.cosmetics();
  assert.equal(state.plus, false);
  assert.equal(state.items.filter((c) => !STYLE_SLOTS.includes(c.slot)).length, 212 + 39 + idsOf('sword').size * ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident'].filter((slot) => idsOf(slot).size).length); // the Dodatki (with the wardrobe, and 13 a season) and the item skins
  assert.deepEqual(look(state), NONE);
  await assert.rejects(s.plus.setCosmetic('wings', 'angel'), /Dodatki na postać/);
  await assert.rejects(s.plus.setCosmetic('halo', true), /Dodatki na postać/);
  await assert.rejects(s.plus.setCosmetic('pet', 'fox'), /Dodatki na postać/);
  assert.deepEqual(look(await s.plus.setCosmetic('pet', null)), NONE, 'sending a pet away always works');
  await assert.rejects(s.plus.setCape('gold'), /Peleryny Hammer\+/, 'the still capes are Hammer+');
  await assert.rejects(s.plus.setCape('flame'), /Peleryny Hammer\+/, 'and so are the moving ones');
  await assert.rejects(s.plus.setCosmetic('title', 'title_boss'), /„Szef” kupisz w Sklepie za młotki\./, 'a title is bought in the Sklep, whatever one has');
  assert.deepEqual(look(await s.plus.setCosmetic('hat', '')), NONE, 'taking one off always works');
  await play();
  assert.equal(launcherFile().cosmetics, undefined, 'the file stays as it was');
  assert.ok(shop.capeCalls().every((c) => c.body.cosmetics === undefined));
});

test('with Hammer+: one per slot – the game draws them, the shop shows them to others together with the cape', async () => {
  const { s, shop, code, play, launcherFile } = setup({ plus: true });
  await assert.rejects(s.plus.setCosmetic('title', 'title_boss'), /„Szef” nie wchodzi w Hammer\+ – kupisz to w Sklepie za młotki \(z Hammer\+ taniej\)\./, 'titles are not in it');
  await s.plus.setCape('royal');
  assert.deepEqual(shop.last().body, { cape: 'royal' }, 'without cosmetics the shop hears what it always did');
  assert.equal(shop.last().code, `Bearer ${code}`);

  let res = await s.plus.setCosmetic('wings', 'angel');
  assert.deepEqual([look(res), res.plus, res.shared], [{ wings: 'angel', halo: '', hat: '', pet: '' }, true, true]);
  assert.deepEqual(shop.last().body, { cape: 'royal', cosmetics: { wings: 'angel', halo: false, haloStyle: null, hat: null, pet: null, trail: null, sword: null, pickaxe: null, bow: null } });
  await s.plus.setCosmetic('halo', true);
  await s.plus.setCosmetic('hat', 'crown');
  res = await s.plus.setCosmetic('hat', 'tophat');
  assert.deepEqual(look(res), { wings: 'angel', halo: 'halo', hat: 'tophat', pet: '' }, 'a new hat replaces the old one; true is the golden halo');
  assert.deepEqual(shop.last().body, { cape: 'royal', cosmetics: { wings: 'angel', halo: true, haloStyle: 'halo', hat: 'tophat', pet: null, trail: null, sword: null, pickaxe: null, bow: null } });
  const n = shop.capeCalls().length;
  await s.plus.setCosmetic('hat', 'tophat');
  assert.equal(shop.capeCalls().length, n, 'the shop is not told twice');

  await assert.rejects(s.plus.setCosmetic('hat', 'angel'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('halo', 'crown'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('cape', 'flame'), /Nie ma takiego miejsca/);
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: 'angel', halo: true, haloStyle: 'halo', hat: 'tophat', pet: '' });
  assert.equal(launcherFile().cape, 'royal');
  // Which halo: the game and the shop hear „halo: true” (older ones show the golden one) and its style.
  res = await s.plus.setCosmetic('halo', 'halorainbow');
  assert.equal(res.halo, 'halorainbow');
  assert.deepEqual(shop.last().body.cosmetics, { wings: 'angel', halo: true, haloStyle: 'halorainbow', hat: 'tophat', pet: null, trail: null, sword: null, pickaxe: null, bow: null });
  assert.deepEqual([s.settings.get().cosmeticHalo, s.settings.get().cosmeticHaloStyle], [true, 'halorainbow']);
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: 'angel', halo: true, haloStyle: 'halorainbow', hat: 'tophat', pet: '' });

  // All off: the shop is told once (null), then the request is the old one again.
  await s.plus.setCosmetic('wings', null);
  await s.plus.setCosmetic('halo', false);
  await s.plus.setCosmetic('hat', '');
  assert.deepEqual(shop.last().body, { cape: 'royal', cosmetics: null });
  await s.plus.setCape('crimson');
  assert.deepEqual(shop.last().body, { cape: 'crimson' });
  await play();
  assert.equal(launcherFile().cosmetics, undefined);
});

test('when Hammer+ ends the cosmetics and the Hammer+ cape count as none – the choice comes back with the next code', async () => {
  const { s, code, play, launcherFile } = setup({ plus: true });
  await s.plus.setCape('frost');
  await s.plus.setCosmetic('wings', 'dragon');
  await s.plus.setCosmetic('hat', 'santa');
  s.plus.remove();
  assert.deepEqual([look(s.plus.cosmetics()), s.plus.cosmetics().plus], [NONE, false]);
  assert.equal(s.plus.capes().selected, '');
  await play();
  assert.deepEqual([launcherFile().cape, launcherFile().cosmetics], ['', undefined]);
  assert.deepEqual([s.settings.get().cosmeticWings, s.settings.get().cosmeticHat], ['dragon', 'santa'], 'kept for later');
  s.plus.activate(code);
  assert.deepEqual(look(s.plus.cosmetics()), { wings: 'dragon', halo: '', hat: 'santa', pet: '' });
  await play();
  assert.deepEqual([launcherFile().cape, launcherFile().cosmetics], ['frost', { wings: 'dragon', halo: false, hat: 'santa', pet: '' }]);
});

test('the pet (Hammer+): one of the set follows the player – the game gets cosmetics.pet, the shop shows it to others', async () => {
  const { s, shop, play, launcherFile } = setup({ plus: true });
  // A pet alone is enough for the shop and the game to hear about the cosmetics.
  let res = await s.plus.setCosmetic('pet', 'fox');
  assert.deepEqual([look(res), res.shared], [{ wings: '', halo: '', hat: '', pet: 'fox' }, true]);
  assert.deepEqual(shop.last().body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: 'fox', trail: null, sword: null, pickaxe: null, bow: null } });
  assert.equal(s.settings.get().cosmeticPet, 'fox');
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: 'fox' });
  // One pet at a time: a new one replaces the old; only pets fit the slot. Hammer+ gives every one.
  for (const pet of PETS.slice(0, 4)) {
    res = await s.plus.setCosmetic('pet', pet);
    assert.equal(res.pet, pet);
    assert.equal(shop.last().body.cosmetics.pet, pet);
  }
  assert.equal((await s.plus.setCosmetic('pet', 'jellyfish')).pet, 'jellyfish');
  await s.plus.setCosmetic('pet', 'bee');
  await assert.rejects(s.plus.setCosmetic('pet', 'crown'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('hat', 'fox'), /Nie ma takiego dodatku/);
  await s.plus.setCosmetic('hat', 'crown');
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: 'crown', pet: 'bee' });
  // Sent away – with the hat off too the shop hears null once and the file has no cosmetics again.
  res = await s.plus.setCosmetic('pet', '');
  assert.equal(res.pet, '');
  assert.deepEqual(shop.last().body.cosmetics, { wings: null, halo: false, haloStyle: null, hat: 'crown', pet: null, trail: null, sword: null, pickaxe: null, bow: null });
  await s.plus.setCosmetic('hat', null);
  assert.deepEqual(shop.last().body, { cape: null, cosmetics: null });
  await play();
  assert.equal(launcherFile().cosmetics, undefined);
});

test('the trail (Hammer+): particles behind the walking player – the game gets cosmetics.trail, the shop shows it to others', async () => {
  const locked = setup();
  await assert.rejects(locked.s.plus.setCosmetic('trail', 'hearts'), /Dodatki na postać/, 'no trail without Hammer+');
  assert.equal(locked.s.plus.cosmetics().trail, '');

  const { s, shop, play, launcherFile } = setup({ plus: true });
  let res = await s.plus.setCosmetic('trail', 'hearts');
  assert.deepEqual([res.trail, res.shared], ['hearts', true]);
  assert.deepEqual(shop.last().body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null, trail: 'hearts', sword: null, pickaxe: null, bow: null } });
  assert.equal(s.settings.get().cosmeticTrail, 'hearts');
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', trail: 'hearts' });
  // every one of them comes with Hammer+
  for (const trail of TRAILS.slice(0, 4)) assert.equal((await s.plus.setCosmetic('trail', trail)).trail, trail);
  assert.equal((await s.plus.setCosmetic('trail', 'rainbow')).trail, 'rainbow');
  await s.plus.setCosmetic('trail', 'snow');
  await assert.rejects(s.plus.setCosmetic('trail', 'fox'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('pet', 'rainbow'), /Nie ma takiego dodatku/);
  // Hammer+ ends: no trail in the game, the pick is kept for the next code
  s.plus.remove();
  assert.equal(s.plus.cosmetics().trail, '');
  await play();
  assert.equal(launcherFile().cosmetics, undefined);
  assert.equal(s.settings.get().cosmeticTrail, 'snow');
  res = await s.plus.setCosmetic('trail', '');
  assert.equal(res.trail, '', 'taking it off always works');
});

test('item skins (Hammer+): the sword, the pickaxe and the bow in the hand – the game gets cosmetics.sword …, the shop shows them to others', async () => {
  const locked = setup();
  await assert.rejects(locked.s.plus.setCosmetic('sword', 'sword_fire'), /Skórki przedmiotów/, 'no item skin without Hammer+');

  const { s, shop, play, launcherFile, instance, child } = setup({ plus: true });
  let res = await s.plus.setCosmetic('sword', 'sword_fire');
  assert.deepEqual([res.sword, res.pickaxe, res.bow, res.shared], ['sword_fire', '', '', true]);
  assert.deepEqual(shop.last().body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null, trail: null, sword: 'sword_fire', pickaxe: null, bow: null } });
  assert.equal((await s.plus.setCosmetic('bow', 'bow_cosmic')).bow, 'bow_cosmic', 'all six looks come with it');
  await s.plus.setCosmetic('bow', 'bow_neon');
  assert.deepEqual([s.settings.get().cosmeticSword, s.settings.get().cosmeticBow], ['sword_fire', 'bow_neon']);
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', sword: 'sword_fire', bow: 'bow_neon' });
  // only a skin of that item fits its slot
  await assert.rejects(s.plus.setCosmetic('pickaxe', 'sword_ice'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('sword', 'angel'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('wings', 'sword_ice'), /Nie ma takiego dodatku/);
  // picked while the game runs: in the running game's file at once
  await s.launch(instance.id);
  await s.plus.setCosmetic('pickaxe', 'pickaxe_ice');
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', sword: 'sword_fire', pickaxe: 'pickaxe_ice', bow: 'bow_neon' });
  child().emit('exit', 0, null);
  await s.afterSessions();
  // Hammer+ ends: the game draws the plain items, the pick is kept for the next code
  s.plus.remove();
  assert.equal(s.plus.cosmetics().sword, '');
  await play();
  assert.equal(launcherFile().cosmetics, undefined);
  assert.equal(s.settings.get().cosmeticSword, 'sword_fire');
  res = await s.plus.setCosmetic('sword', '');
  assert.equal(res.sword, '', 'taking it off always works');
});

test('the wardrobe (Hammer+): a shirt, trousers, shoes, a thing on the face and the back, an aura – the game gets cosmetics.shirt …, the shop shows them to others', async () => {
  const locked = setup();
  await assert.rejects(locked.s.plus.setCosmetic('shirt', 'hoodie'), /Ubrania i dodatki/, 'no clothes without Hammer+');

  const { s, shop, play, launcherFile, instance, child } = setup({ plus: true });
  let res = await s.plus.setCosmetic('shirt', 'hoodie');
  assert.deepEqual([res.shirt, res.pants, res.shoes, res.face, res.back, res.aura, res.shared], ['hoodie', '', '', '', '', '', true]);
  // only what is worn goes to the shop – a slot left out is an empty one there
  assert.deepEqual(shop.last().body, { cape: null, cosmetics: { wings: null, halo: false, haloStyle: null, hat: null, pet: null, trail: null, sword: null, pickaxe: null, bow: null, shirt: 'hoodie' } });
  // everything of the wardrobe comes with Hammer+ (the owner, 27 December)
  for (const [slot, id] of [['shirt', 'puffer', 'Puchówka'], ['pants', 'hakama', 'Hakama'], ['shoes', 'wingedshoes', 'Skrzydlate sandały'], ['face', 'cybervisor', 'Cyber wizjer'], ['back', 'quiver', 'Kołczan'], ['aura', 'firering', 'Krąg ognia']]) {
    assert.equal((await s.plus.setCosmetic(slot, id))[slot], id, `${slot}/${id}`);
  }
  await s.plus.setCosmetic('shirt', 'hoodie');
  await s.plus.setCosmetic('pants', 'jeans');
  await s.plus.setCosmetic('shoes', 'sneakers');
  await s.plus.setCosmetic('face', 'sunglasses');
  await s.plus.setCosmetic('back', 'backpack');
  res = await s.plus.setCosmetic('aura', 'stars');
  assert.deepEqual([res.shirt, res.pants, res.shoes, res.face, res.back, res.aura], ['hoodie', 'jeans', 'sneakers', 'sunglasses', 'backpack', 'stars']);
  assert.deepEqual(shop.last().body.cosmetics, { wings: null, halo: false, haloStyle: null, hat: null, pet: null, trail: null, sword: null, pickaxe: null, bow: null, shirt: 'hoodie', pants: 'jeans', shoes: 'sneakers', face: 'sunglasses', back: 'backpack', aura: 'stars' });
  assert.deepEqual(['cosmeticShirt', 'cosmeticPants', 'cosmeticShoes', 'cosmeticFace', 'cosmeticBack', 'cosmeticAura'].map((key) => s.settings.get()[key]), ['hoodie', 'jeans', 'sneakers', 'sunglasses', 'backpack', 'stars']);
  await play();
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', shirt: 'hoodie', pants: 'jeans', shoes: 'sneakers', face: 'sunglasses', back: 'backpack', aura: 'stars' });
  // the game learns what Hammer+ gives of each kind – never a season's thing
  const sold = (slot) => [...idsOf(slot)].filter((id) => !/^s\d/.test(id));
  assert.deepEqual([launcherFile().plusSet.shirt, launcherFile().plusSet.aura, launcherFile().plusSet.title], [sold('shirt'), sold('aura'), ['title_plus']]);
  // only a thing of that slot fits it
  await assert.rejects(s.plus.setCosmetic('pants', 'hoodie'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('shirt', 'crown'), /Nie ma takiego dodatku/);
  await assert.rejects(s.plus.setCosmetic('hat', 'sneakers'), /Nie ma takiego dodatku/);
  // changed while the game runs: in the running game's file at once
  await s.launch(instance.id);
  await s.plus.setCosmetic('shirt', 'suit');
  await s.plus.setCosmetic('aura', '');
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', shirt: 'suit', pants: 'jeans', shoes: 'sneakers', face: 'sunglasses', back: 'backpack' });
  // the hands and the neck are places of their own: worn like the rest
  await assert.rejects(s.plus.setCosmetic('neck', 'mittens'), /Nie ma takiego dodatku/);
  await s.plus.setCosmetic('hands', 'mittens');
  res = await s.plus.setCosmetic('neck', 'scarf');
  assert.deepEqual([res.hands, res.neck, s.settings.get().cosmeticHands, s.settings.get().cosmeticNeck], ['mittens', 'scarf', 'mittens', 'scarf']);
  assert.deepEqual([shop.last().body.cosmetics.hands, shop.last().body.cosmetics.neck], ['mittens', 'scarf']);
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', shirt: 'suit', pants: 'jeans', shoes: 'sneakers', hands: 'mittens', neck: 'scarf', face: 'sunglasses', back: 'backpack' });
  assert.deepEqual([launcherFile().plusSet.hands, launcherFile().plusSet.neck], [sold('hands'), sold('neck')]);
  await s.plus.setCosmetic('hands', '');
  await s.plus.setCosmetic('neck', '');
  assert.deepEqual(launcherFile().cosmetics, { wings: '', halo: false, hat: '', pet: '', shirt: 'suit', pants: 'jeans', shoes: 'sneakers', face: 'sunglasses', back: 'backpack' });
  child().emit('exit', 0, null);
  await s.afterSessions();
  // Hammer+ ends: nothing is drawn, the pick is kept for the next code; taking a thing off always works
  s.plus.remove();
  assert.deepEqual([s.plus.cosmetics().shirt, s.plus.cosmetics().pants], ['', '']);
  await play();
  assert.equal(launcherFile().cosmetics, undefined);
  assert.equal(s.settings.get().cosmeticShirt, 'suit');
  res = await s.plus.setCosmetic('shirt', '');
  assert.equal(res.shirt, '');
});

test('picked while the game runs: the running game\'s file is written again at once (Hammer Client 2.7.2 reads it again), after it closes nothing is', async () => {
  const { s, code, instance, launcherFile, child } = setup({ plus: true });
  await s.plus.setCosmetic('wings', 'angel');
  await s.launch(instance.id);
  const started = launcherFile();
  assert.deepEqual(started.cosmetics, { wings: 'angel', halo: false, hat: '', pet: '' });
  // the Skórka page while playing: a trail on, the wings off, a cape – each goes into the game's file straight away
  await s.plus.setCosmetic('trail', 'hearts');
  assert.deepEqual(launcherFile().cosmetics, { wings: 'angel', halo: false, hat: '', pet: '', trail: 'hearts' });
  await s.plus.setCosmetic('wings', '');
  await s.plus.setCape('gold');
  let now = launcherFile();
  assert.deepEqual([now.cape, now.cosmetics], ['gold', { wings: '', halo: false, hat: '', pet: '', trail: 'hearts' }]);
  assert.deepEqual([now.discordUrl, now.api, now.plus], [started.discordUrl, started.api, started.plus], 'the rest stays as at the start');
  assert.ok(!fs.existsSync(path.join(instance.dir, 'config', 'hammerclient-launcher.json.tmp')), 'no temporary file left');
  // Hammer+ removed while playing: the game loses the Hammer+ look at once
  s.plus.remove();
  now = launcherFile();
  assert.deepEqual([now.plus.active, now.cape, now.cosmetics], [false, '', undefined]);
  s.plus.activate(code);
  assert.equal(launcherFile().cosmetics.trail, 'hearts');
  // the game closed: its file is left alone until the next start
  child().emit('exit', 0, null);
  await s.afterSessions();
  await s.plus.setCosmetic('trail', 'snow');
  assert.equal(launcherFile().cosmetics.trail, 'hearts');
});

test('„Efekty”: a running game gets a pick at once, and a change made in its panel comes back to the launcher', async () => {
  const events = [];
  const { s, instance, launcherFile, child } = setup({ emit: (channel, payload) => events.push([channel, payload]) });
  assert.deepEqual(s.effects.state().picked, {});
  assert.equal(s.effects.state().effects.length, 7);
  // free for everybody; the colour of the glint is Hammer+ (switching it off never is)
  s.effects.set('killfx', { on: true, set: { kill_style: 'kill_hearts' } });
  assert.throws(() => s.effects.set('glintcolor', { on: true }), /„Kolor połysku” to funkcja Hammer\+/);
  assert.equal(s.effects.set('glintcolor', { on: false }).picked.glintcolor.on, false);
  await s.launch(instance.id);
  assert.equal(launcherFile().effects.killfx.set.kill_style, 'kill_hearts');
  // picked while playing
  const before = launcherFile().effects.killfx.at;
  s.effects.set('hitfx', { on: true, set: { hit_style: 'hit_snow' } });
  assert.deepEqual([launcherFile().effects.hitfx.on, launcherFile().effects.hitfx.set], [true, { hit_style: 'hit_snow' }]);
  assert.equal(launcherFile().effects.killfx.at, before, 'the others are as they were');
  // changed in the game's own panel: the launcher hears about it within two seconds, and its page is told
  const told = path.join(instance.dir, 'config', 'hammerclient-effects.json');
  const at = Date.now() + 5000;
  fs.writeFileSync(told, JSON.stringify({ effects: { killfx: { at, on: true, set: { kill_style: 'kill_coins', kill_amount: 2 } } } }));
  for (let i = 0; i < 60 && s.effects.state().picked.killfx.set.kill_style !== 'kill_coins'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(s.effects.state().picked.killfx, { at, on: true, set: { kill_style: 'kill_coins', kill_amount: 2 } });
  assert.equal(events.filter(([c]) => c === 'effects:changed').at(-1)[1].picked.killfx.set.kill_style, 'kill_coins');
  // … also what was changed in the last moment before the game closed
  fs.writeFileSync(told, JSON.stringify({ effects: { hitfx: { at: at + 10, on: false, set: {} } } }));
  child().emit('exit', 0, null);
  await s.afterSessions();
  assert.equal(s.effects.state().picked.hitfx.on, false);
  // … and with the launcher closed meanwhile: read before the next start, so the file for the game says the same
  fs.writeFileSync(told, JSON.stringify({ effects: { aura: { at: at + 20, on: true, set: { aura_style: 'aura_flame' } } } }));
  await s.launch(instance.id);
  assert.equal(launcherFile().effects.aura.set.aura_style, 'aura_flame');
  child().emit('exit', 0, null);
  await s.afterSessions();
});

test('„Kuźnia stylów” in the game and the Szafa are one: a skin put on there is worn here, told to the website, and written back', async () => {
  const events = [];
  const { s, shop, instance, launcherFile, child, code } = setup({ emit: (channel, payload) => events.push([channel, payload]) });
  s.plus.activate(code);
  await s.plus.setCosmetic('sword', 'sword_ice');
  await s.launch(instance.id);
  assert.deepEqual([launcherFile().cosmetics.sword, launcherFile().itemsAt], ['sword_ice', undefined]);
  const told = path.join(instance.dir, 'config', 'hammerclient-look.json');
  const pick = (items) => fs.writeFileSync(told, JSON.stringify({ items }));
  const wears = () => s.settings.get().cosmeticSword;
  const until = async (ok) => {
    for (let i = 0; i < 60 && !ok(); i++) await new Promise((r) => setTimeout(r, 100));
  };
  const at = Date.now();
  const shared = shop.calls.length;
  pick({ sword: { at, id: 'sword_fire' }, bow: { at, id: 'bow_nothing' }, hat: { at, id: 'crown' } });
  await until(() => launcherFile().itemsAt);
  assert.equal(wears(), 'sword_fire');
  assert.deepEqual([launcherFile().cosmetics.sword, launcherFile().itemsAt], ['sword_fire', { sword: at, bow: at }], 'the game learns that its pick was heard');
  assert.equal(s.settings.get().cosmeticBow, '', 'a skin nobody knows is left out');
  assert.ok(events.some(([c]) => c === 'look:changed'), 'an open Szafa hears of it');
  await until(() => shop.calls.slice(shared).some((c) => c.body?.sword === 'sword_fire' || c.body?.cosmetics?.sword === 'sword_fire'));
  assert.ok(shop.calls.slice(shared).some((c) => JSON.stringify(c.body ?? {}).includes('sword_fire')), 'other players see it too');
  // a newer pick in the Szafa is not undone by the old one of the game
  await s.plus.setCosmetic('sword', 'sword_neon');
  child().emit('exit', 0, null);
  await s.afterSessions();
  assert.equal(wears(), 'sword_neon');
  // the launcher was closed while the game picked: read before the next start; taking it off works the same way
  pick({ sword: { at: at + 10, id: '' } });
  await s.launch(instance.id);
  assert.deepEqual([wears(), launcherFile().cosmetics?.sword ?? ''], ['', '']);
  child().emit('exit', 0, null);
  await s.afterSessions();
  fs.writeFileSync(told, '{"items": {"sword"');
  await s.launch(instance.id);
  assert.equal(wears(), '', 'a half-written file changes nothing');
  child().emit('exit', 0, null);
  await s.afterSessions();
});

test('„Kopiuj obrazek” in the game\'s chat: while the game runs the launcher copies the screenshot, after it closes nobody answers', async () => {
  const copied = [];
  const { s, shop, instance, child } = setup({ copyImage: async (file) => copied.push(file) });
  await s.launch(instance.id);
  const shots = path.join(instance.dir, 'screenshots');
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, '2026-12-10_12.00.00.png'), 'png');
  const request = path.join(instance.dir, 'config', 'hammerclient-share.json');
  const answer = path.join(instance.dir, 'config', 'hammerclient-share-done.json');
  fs.writeFileSync(request, JSON.stringify({ id: 'a1', action: 'copy', file: path.join(shots, '2026-12-10_12.00.00.png'), at: Date.now() }));
  const deadline = Date.now() + 4000;
  while (!fs.existsSync(answer) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(JSON.parse(fs.readFileSync(answer, 'utf8')), { id: 'a1', ok: true });
  assert.deepEqual(copied, [path.join(shots, '2026-12-10_12.00.00.png')]);
  // „Wyślij do galerii”: the picture goes to Galeria graczy under a plain title
  fs.rmSync(answer);
  fs.writeFileSync(request, JSON.stringify({ id: 'b2', action: 'gallery', file: path.join(shots, '2026-12-10_12.00.00.png'), at: Date.now() }));
  while (!fs.existsSync(answer) && Date.now() < deadline + 4000) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(JSON.parse(fs.readFileSync(answer, 'utf8')), { id: 'b2', ok: true });
  const sent = shop.calls.find((c) => c.url === `${BASE}/gallery`);
  assert.deepEqual([sent.method, sent.body.title, Buffer.from(sent.body.image, 'base64').toString()], ['POST', 'Zrzut z gry', 'png']);

  child().emit('exit', 0, null);
  await s.afterSessions();
  fs.rmSync(answer);
  fs.writeFileSync(request, JSON.stringify({ id: 'a2', action: 'copy', file: path.join(shots, '2026-12-10_12.00.00.png'), at: Date.now() }));
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(fs.existsSync(answer), false, 'the game is closed – the launcher stopped looking');
  assert.equal(copied.length, 1);
});

test('the models: no sheet without thickness (it flickers), no hat over the eyes, every pet in one piece', () => {
  // the mod's own definitions – the launcher's figure and pictures are drawn from the very same ones. The long check (every
  // drawn pixel of every thing) is hammer-client/tools/check_cosmetics.py, run after a change to a model.
  const { items } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client/common/src/main/resources/assets/hammerclient/cosmetics.json'), 'utf8'));
  assert.ok(items.length > 200);
  for (const it of items) {
    for (const p of it.parts) {
      for (const b of p.boxes) {
        // the owner's recording of 29 December: glasses are a sheet, and its front and back lay in the very same place
        if (Math.min(...b.size) === 0) assert.ok((b.inflate ?? 0) * (p.scale ?? 1) >= 0.02, `${it.slot} ${it.id}: a sheet with no thickness (${b.origin})`);
      }
    }
  }
  const hat = (id) => items.find((i) => i.slot === 'hat' && i.id === id);
  // „skróć trochę tę uszatkę”: a skin's eyes start four pixels under the top of the head
  for (const id of ['ushanka', 'beanie', 'kabuto', 'froghat', 'hardhat']) {
    const front = hat(id).parts.filter((p) => !p.anim).flatMap((p) => p.boxes).filter((b) => b.origin[2] - (b.inflate ?? 0) < -4 && b.origin[0] < 0 && b.origin[0] + b.size[0] > 0);
    const low = Math.max(...front.map((b) => b.origin[1] + b.size[1] + (b.inflate ?? 0)));
    assert.ok(low <= -4.2, `${id} hangs down to ${low}`);
  }
  // the dog's tag hangs from its collar, not beside its legs
  const dog = items.find((i) => i.slot === 'pet' && i.id === 'dog');
  const spans = dog.parts.flatMap((p) => p.boxes.map((b) => [0, 1, 2].map((k) => [p.pivot[k] + b.origin[k], p.pivot[k] + b.origin[k] + b.size[k]])));
  for (const [i, a] of spans.entries()) assert.ok(spans.some((b, j) => i !== j && a.every(([lo, hi], k) => lo <= b[k][1] + 1.2 && hi >= b[k][0] - 1.2)), `the dog: a piece at ${JSON.stringify(a)} touches nothing`);
});
