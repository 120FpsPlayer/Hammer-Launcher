'use strict';

// Contracts between the website / bot and Hammer Launcher that broke where the two meet (fala K, integracja): what the
// owner can enter on this side must be something the launcher can use.

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { isSeason } = require('./helpers/seasonIds');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const releases = require('../src/web/releases');
const store = require('../src/web/store');
const featured = require('../src/features/featured');

test('releases: the portable exe from the build artifact is refused as a release – installed launchers would "update" to it forever', async () => {
  store.load();
  fs.mkdirSync(releases.DIR(), { recursive: true });
  // The GitHub Actions artifact "Hammer-Launcher-Windows" holds both (package.json → build.nsis / build.portable).
  for (const name of ['Hammer-Launcher-Setup-2.11.4.exe', 'Hammer-Launcher-2.11.4-portable.exe', 'Hammer-Launcher-2.11.4-Portable.exe']) fs.writeFileSync(releases.fileOf(name), Buffer.from(`MZ ${name}`));
  // The panel guesses the version from the file name (web/public/assets/admin.js) – for the portable one "2.11.4-portable".
  await assert.rejects(releases.publish({ version: '2.11.4-portable', file: 'Hammer-Launcher-2.11.4-portable.exe' }), (err) => err.status === 400 && /przenośna \(portable\)/.test(err.message) && /Hammer-Launcher-Setup-/.test(err.message));
  await assert.rejects(releases.publish({ version: '2.11.4', file: 'Hammer-Launcher-2.11.4-Portable.exe' }), /przenośna/);
  assert.equal(store.currentRelease(), null, 'nothing was published');
  const release = await releases.publish({ version: '2.11.4', file: 'Hammer-Launcher-Setup-2.11.4.exe' });
  assert.equal(release.file, 'Hammer-Launcher-Setup-2.11.4.exe');
  assert.match(releases.latestYml(), /^path: Hammer-Launcher-Setup-2\.11\.4\.exe$/m);
});

test('featured servers: the modpack is a Modrinth slug / id the launcher can install – a pasted Modrinth link gives its slug, a display name is refused', () => {
  const guild = new FakeGuild();
  db.guild(guild.id);
  const base = { name: 'Paczka', description: 'Serwer z paczką modów.' };
  const add = (address, pack) => featured.add(guild.id, { ...base, name: `Paczka ${address.split('.')[0]}`, address, pack });
  assert.equal(add('a.example.com', 'fabulously-optimized').pack, 'fabulously-optimized');
  assert.equal(add('b.example.com', 'https://modrinth.com/modpack/cobblemon-fabric').pack, 'cobblemon-fabric');
  assert.equal(add('c.example.com', 'modrinth.com/modpack/1KVo5zza/version/5.0.0').pack, '1KVo5zza');
  assert.equal(add('d.example.com', 'https://www.modrinth.com/project/AANobbMI?x=1').pack, 'AANobbMI');
  assert.equal(add('e.example.com', '').pack, null);
  for (const bad of ['Fabulously Optimized', 'https://www.curseforge.com/minecraft/modpacks/rlcraft', 'ab']) {
    assert.throws(() => add(`x${bad.length}.example.com`, bad), /link z Modrinth/, bad);
  }
  // Whatever is stored passes the launcher's own check (hammer-launcher/src/main/featured.js drops anything else).
  const launcherInvite = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'invite.js');
  if (fs.existsSync(launcherInvite)) {
    const { PACK } = require(launcherInvite);
    for (const s of featured.publicList(guild.id)) if (s.pack) assert.ok(PACK.test(s.pack), s.pack);
  }
});

test('the panel refuses a version that is not the one in the installer\'s name (no endless „update” loop on players\' PCs)', async () => {
  store.load();
  fs.mkdirSync(releases.DIR(), { recursive: true });
  fs.writeFileSync(releases.fileOf('Hammer-Launcher-Setup-2.11.5.exe'), Buffer.from('MZ 2.11.5'));
  await assert.rejects(releases.publish({ version: '2.12.0', file: 'Hammer-Launcher-Setup-2.11.5.exe' }), (err) => err.status === 400 && /wersja 2\.11\.5/.test(err.message));
  const release = await releases.publish({ version: '2.11.5', file: 'Hammer-Launcher-Setup-2.11.5.exe' });
  assert.equal(release.version, '2.11.5');
});

test('featured servers take turns: the launcher reads the bot\'s answer as it is (the bumped one first and marked) and says the same "every N hours"', () => {
  const guild = new FakeGuild();
  db.guild(guild.id);
  const base = { description: 'Serwer na zmianę na górze.' };
  featured.add(guild.id, { ...base, name: 'Pierwszy', address: 'one.example.com' });
  featured.add(guild.id, { ...base, name: 'Drugi', address: 'two.example.com' });
  featured.add(guild.id, { ...base, name: 'Trzeci', address: 'three.example.com' });
  const now = Date.UTC(2026, 11, 16, 13, 10);
  const answer = JSON.parse(JSON.stringify(featured.launcherList(guild.id, now)));
  const launcherFeatured = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'featured.js');
  const launcherInvite = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer', 'views', 'invite.js');
  if (!fs.existsSync(launcherFeatured)) return;
  const { cleanAnswer } = require(launcherFeatured);
  const { servers } = cleanAnswer(answer, now);
  assert.equal(servers.length, 3);
  assert.equal(servers[0].address, answer.servers.find((s) => s.bumped).address);
  assert.equal(servers[0].bumped, true);
  assert.equal(servers[0].bumpedUntil, Date.parse(answer.nextBumpAt));
  assert.deepEqual(servers.map((s) => s.address), answer.servers.map((s) => s.address), 'the launcher keeps the bot\'s order');
  assert.ok(servers.slice(1).every((s) => !s.bumped));
  // (both sides know the same limit, or a part of the list would never be shown)
  assert.equal(require(launcherFeatured).MAX_SERVERS, featured.MAX_SERVERS);
  // The launcher's own line about the turns names the bot's interval.
  const text = fs.readFileSync(launcherInvite, 'utf8');
  assert.ok(text.includes(featured.BUMP_EVERY), `launcher says „${featured.BUMP_EVERY}”`);
});

test('the website describes the wardrobe, the Hammer+ set and the moods as the shop, the launcher and the mod have them', () => {
  const shop = require('../src/web/shop');
  const plusset = require('../src/web/plusset');
  const page = (name) => fs.readFileSync(path.join(__dirname, '..', 'web', 'pages', `${name}.html`), 'utf8').replace(/&nbsp;/g, ' ');
  const funkcje = page('funkcje');
  const things = shop.FOR_SALE;
  const count = (kind) => things.filter((t) => t.kind === kind && shop.onShelf(t)).length;
  // (the seasons' things are none of what the page sells – they stand at the end of the launcher's lists)
  const capes = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'capes', 'capes.json'), 'utf8')).filter((c) => !isSeason('cape', c.id));
  // the cape wall: the numbers of its heading, real names, a picture of each – and moving where the cape moves
  assert.match(funkcje, new RegExp(`${capes.length} peleryn, w tym ${capes.filter((c) => c.frames).length} ruchomych`));
  const wall = [...funkcje.matchAll(/<li( class="moving")?><i aria-hidden="true"><img loading="lazy" src="\/assets\/launcher\/cape-([a-z]+)\.png"[^>]*><\/i><b>([^<]+)<\/b><\/li>/g)].map((m) => [m[2], m[3], Boolean(m[1])]);
  assert.equal(wall.length, 20);
  // the emotes: as many as the game has – alone, in two and in a crew, the seasons' too
  const emotes = fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'Emotes.java'), 'utf8');
  const listOf = (name) => [...new RegExp(`${name} = List\\.of\\(([^)]*)\\)`).exec(emotes)[1].matchAll(/"(\w+)"/g)].length;
  assert.match(funkcje, new RegExp(`data-emotes>${listOf('IDS') + listOf('DUO') + listOf('CREW') + listOf('SEASON')} emotek<`));
  assert.deepEqual(wall, wall.map(([id]) => capes.find((c) => c.id === id)).map((c) => [c.id, c.name, Boolean(c.frames)]));
  // every cape has its picture on the site (the wall, and the panel's list of prizes)
  for (const c of capes) assert.ok(fs.existsSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', `cape-${c.id}.png`)), `cape-${c.id}.png – python3 tools/render-capes.py`);
  // „12 koszulek i bluz, 10 par spodni…”: the numbers of the wardrobe strip are the catalogue's own
  const pages = require('../src/web/pages');
  const shown_ = pages.render(pages.PAGES.find((p) => p.id === 'funkcje'), 'https://example.test').replace(/&nbsp;/g, ' ');   // (the page counts by itself: <!--count hat-->)
  const strip = Object.fromEntries([...shown_.match(/<ul class="kinds[^>]*>([\s\S]*?)<\/ul>/)[1].matchAll(/<li><b>(\d+)<\/b><span>([^<]+)<\/span><\/li>/g)].map((m) => [m[2], Number(m[1])]));
  assert.deepEqual(strip, {
    'koszulek i bluz': count('shirt'), 'par spodni': count('pants'), 'par butów': count('shoes'), 'rzeczy na dłonie': count('hands'), 'rzeczy na szyję': count('neck'), 'rzeczy na twarz': count('face'), 'rzeczy na plecy': count('back'), aur: count('aura'),
    czapek: count('hat'), zwierzaków: count('pet'), peleryn: capes.length, skrzydeł: count('wings'), aureol: count('halo'), smug: count('trail'),
    wędek: count('rod'), elytr: count('elytra'), łódek: count('boat'), 'strojów dla konia': count('horse'),
  });
  // Styl: every graffiti and every title of the launcher stands on the page with its picture, the earned ones apart
  const styles = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'styles', 'styles.json'), 'utf8'));
  styles.sprays = styles.sprays.filter((x) => !isSeason('spray', x.id));
  const earned = require('../src/web/titles').EARNED.map((t) => t.id);
  const styl = funkcje.slice(funkcje.indexOf('id="styl"'), funkcje.indexOf('</section>', funkcje.indexOf('id="styl"')));
  const sprayWall = [...styl.matchAll(/styl\/(spray_[a-z]+)\.webp"[^>]*><b>([^<]+)<\/b>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(sprayWall, styles.sprays.map((x) => [x.id, x.name]));
  assert.match(styl, new RegExp(`${styles.sprays.length} graffiti na ścianę`));
  const styled = (slot) => styles.items.filter((x) => x.slot === slot).length;
  assert.ok(styl.replace(/&nbsp;/g, ' ').includes(`${styled('walk')} sposobów chodzenia i ${styled('pose')} póz`));
  const titleWall = [...styl.matchAll(/styl\/(title_[a-z]+)\.webp"[^>]*alt="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(titleWall.map(([id]) => id), [...things.filter((t) => t.kind === 'title').map((t) => t.key.split('/')[1]), ...earned, ...require('../src/web/codes').PLUS_TITLES]);
  for (const [id, name] of titleWall) assert.equal(name, require('../src/web/codes').NAMES.title[id], id);
  assert.match(styl, new RegExp(`${titleWall.length} tytułów nad nickiem[\\s\\S]*${count('title')} kupisz w Sklepie za młotki, a ${earned.length} da się tylko`));
  // every thing named under an outfit picture is a real thing of the catalogue (the launcher's names are the same – shop.test.js)
  const names = new Set(things.map((t) => t.name));
  const worn = [...funkcje.matchAll(/<figure class="look-card[^>]*>[\s\S]*?<figcaption><b>[^<]+<\/b><span>([^<]+)<\/span>/g)].flatMap((m) => m[1].replace(/&nbsp;/g, ' ').split(' · '));
  assert.ok(worn.length >= 30, `${worn.length} things under the outfits`);
  for (const name of worn) assert.ok(names.has(name) || names.has(name.replace(/^Skrzydła /, '')) || names.has(name.replace(/ aureola$/, '')) || names.has({ 'Aureola z kwiatów wiśni': 'Kwiaty wiśni', 'Aureola z czarną dziurą': 'Czarna dziura' }[name]), `„${name}” is in the shop's catalogue`);
  // what /hammer-plus gives as examples of the set is in the default Hammer+ set
  const inSet = new Set(things.filter((t) => plusset.DEFAULT_KEYS.includes(t.key)).map((t) => t.name));
  const examples = page('hammer-plus').match(/Garderoba w cenie[^<]*– np\. ([^<]+)/)[1].replace(/ i /g, ', ').split(', ').map((s) => s.trim()).filter(Boolean);
  assert.deepEqual(examples.filter((name) => !inSet.has(name)), [], 'every example is in the Hammer+ set');
  assert.equal(examples.length, 6);
  // the ten moods of the strip (start page and Funkcje) carry the mod's own names
  const lang = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'lang', 'pl_pl.json'), 'utf8'));
  const moods = Object.keys(lang).filter((k) => /^hammerclient\.option\.mood_[a-z]+$/.test(k)).map((k) => lang[k]).sort();
  assert.equal(moods.length, 10);
  for (const html of [funkcje, page('start')]) {
    const shown = [...html.matchAll(/<button type="button" class="mood-pick"[^>]*>[\s\S]*?<span>([^<]+)<\/span><\/button>/g)].map((m) => m[1]);
    assert.equal(shown[0], 'Bez klimatu');
    assert.deepEqual(shown.slice(1).sort(), moods);
  }
  // the loading screens: as many tips as the mod has
  assert.match(funkcje, new RegExp(`<b>${Object.keys(lang).filter((k) => /^hammerclient\.loading\.tip\.\d+$/.test(k)).length} podpowied`));
  // „Słaby komp / laptop”: the numbers the site and the help say are the mode's
  const { WEAK_OPTIONS, RENDER_SCALE } = require('../../hammer-launcher/src/main/maxfps');
  const plain = (html) => html.replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, '');
  const guide = fs.readFileSync(path.join(__dirname, '..', 'web', 'pages', 'poradniki', 'minecraft-na-slabym-komputerze.html'), 'utf8');
  assert.ok(plain(funkcje).includes(`Świat widać na ${WEAK_OPTIONS.renderDistance} chunki`));
  for (const text of [plain(page('pomoc')), plain(guide)]) assert.match(text, new RegExp(`zasięg widzenia ${WEAK_OPTIONS.renderDistance}\\b[^.]*${RENDER_SCALE * 100}% rozdzielczości`));
  // and every picture and clip the two pages name is a file of the site
  for (const html of [funkcje, page('start')]) {
    for (const [url] of html.matchAll(/\/assets\/launcher\/[A-Za-z0-9._/-]+\.(?:webp|jpg|png|mp4|webm)/g)) assert.ok(fs.existsSync(path.join(__dirname, '..', 'web', 'public', url)), url);
  }
});

test('„Czat”: the site, the help and the rules say what the launcher, the game and the website really do', () => {
  const at = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8').replace(/&nbsp;/g, ' ');
  const chat = require('../src/web/chat');
  const { KEEP_DAYS } = require('../src/web/chatstore');
  const view = at('..', 'hammer-launcher', 'src', 'renderer', 'views', 'chat.js');
  const help = at('web', 'pages', 'pomoc.html');
  for (const label of ['Nowa grupa', 'Osoby', 'Dołącz', 'Zablokuj', 'Zgłoś wiadomość']) {
    assert.ok(view.includes(`'${label}'`), `the launcher has „${label}”`);
    assert.ok(help.includes(`„${label}”`), `/pomoc says „${label}”`);
  }
  assert.equal(KEEP_DAYS, 30);
  for (const page of ['funkcje.html', 'regulamin.html', 'prywatnosc.html']) assert.match(at('web', 'pages', page), /(?:po|najwyżej) (?:<b>)?30 dni/);
  for (const page of ['funkcje.html', 'pomoc.html']) assert.match(at('web', 'pages', page), new RegExp(`do ${chat.GROUP_MEMBERS} osób`));
  // the game's key, its module's name, and the same pictures for groups everywhere
  const mod = (...parts) => at('..', 'hammer-client', 'common', 'src', 'main', ...parts);
  assert.match(mod('java', 'pl', 'hammershop', 'client', 'api', 'Keys.java'), /CHAT\("chat", 78\)/); // N
  assert.match(at('web', 'pages', 'funkcje.html'), /pod klawiszem <b>N<\/b>/);
  const lang = JSON.parse(mod('resources', 'assets', 'hammerclient', 'lang', 'pl_pl.json'));
  assert.ok(help.includes(`„${lang['hammerclient.module.friendchat']}”`));
  assert.deepEqual(require('../../hammer-launcher/src/main/chat').ICONS, chat.ICONS);
  const icons = JSON.parse(mod('resources', 'assets', 'hammerclient', 'icons.json')).icons;
  for (const icon of chat.ICONS) assert.ok((icon === 'bolt' ? 'sprint' : icon) in icons, icon);
  assert.deepEqual(require('../../hammer-launcher/src/main/chat').REASONS, Object.keys(chat.REPORT_REASONS));
});

test('„Mój serwer”: the site, the help, the Discord and the assistant name the launcher’s own buttons', () => {
  const at = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8').replace(/&nbsp;/g, ' ');
  const view = at('..', 'hammer-launcher', 'src', 'renderer', 'views', 'host.js');
  const help = at('web', 'pages', 'pomoc.html');
  for (const label of ['Stwórz serwer', 'Utwórz i uruchom', 'Połącz z playit.gg', 'Wpuść', 'W tej samej sieci Wi-Fi']) {
    assert.ok(view.includes(`'${label}'`), `the launcher has „${label}”`);
    assert.ok(help.includes(`„${label}”`), `/pomoc says „${label}”`);
  }
  const features = at('web', 'pages', 'funkcje.html');
  assert.match(features, /id="moj-serwer"/);
  assert.ok(features.includes('„Utwórz i uruchom”'));
  for (const text of [at('web', 'pages', 'prywatnosc.html'), at('web', 'pages', 'regulamin.html'), at('src', 'features', 'ai', 'prompt.js'), at('src', 'builder', 'content.launcher.js'), at('config.launcher.json')]) assert.match(text, /Mój serwer/);
  // the server's own name on this domain (src/web/serveraddress.js): a month without a start, said the same everywhere
  assert.equal(require('../src/web/serveraddress').FREE_DAYS, 30);
  for (const page of ['prywatnosc.html', 'regulamin.html']) assert.match(at('web', 'pages', page), /30 dni/);
  for (const page of ['funkcje.html', 'pomoc.html', path.join('poradniki', 'jak-grac-ze-znajomymi-bez-serwera.html')]) assert.match(at('web', 'pages', page), /moj-survival\.hammerclient\.com/);
  assert.ok(require('../src/web/serveraddress').EXAMPLES.includes('moj-survival'), 'the example is nobody\'s server');
  assert.ok(view.includes("title: 'Zmień adres'") && help.includes('ołówkiem obok adresu') && view.includes("'Zapasowy z playit.gg'"));
  // once a day and the last five – as the launcher does it
  const host = at('..', 'hammer-launcher', 'src', 'main', 'host.js');
  assert.match(host, /AUTO_BACKUP_EVERY = 20 \* 3600_000/);
  assert.match(features, /kopie robią się same raz dziennie/);
});

test('„Wyślij też powiadomienie na ekran”: the panel previews the note in the words the launcher uses, within what the note holds', () => {
  const panel = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'admin-things.js'), 'utf8');
  const notice = fs.readFileSync(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'giftnotice.js'), 'utf8');
  for (const words of ['Masz prezent!', 'Czeka na Ciebie:', 'Kliknij, żeby zobaczyć.', 'Kliknij, żeby zobaczyć, co dostałeś(-aś).', 'Hammer+ na zawsze']) assert.ok(panel.includes(words) && notice.includes(words), words);
  const { NOTIFY, NOTIFY_FROM } = require('../src/web/drops');
  assert.ok(NOTIFY.text <= require(path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main', 'overlaynote')).MAX_TEXT);
  const { version } = require(path.join(__dirname, '..', '..', 'hammer-launcher', 'package.json'));
  assert.equal(require('../src/web/shop').olderThan(version, NOTIFY_FROM), false, 'the launcher here shows it');
});

test('2.1.1: the site speaks of the seasons, reforging, the glass and the Kuźnia stylów as the code has them', () => {
  const at = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8').replace(/&nbsp;/g, ' ');
  const features = at('web', 'pages', 'funkcje.html');
  const help = at('web', 'pages', 'pomoc.html');
  // what gives XP: the same minutes as the website counts, wherever people read of it
  const seasonXp = require('../src/web/seasonxp');
  const goals = seasonXp.DAILY_MINUTES;
  const said = `${goals.slice(0, -1).join(', ')} i ${goals.at(-1)} minut`;
  const words = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/&nbsp;/g, ' ').replace(/<\/?b>/g, '');
  for (const file of ['web/pages/pomoc.html', 'web/pages/funkcje.html', 'src/builder/content.launcher.js', 'src/features/ai/prompt.js']) {
    assert.ok(words(file).includes(said), `${file}: ${said}`);
    assert.ok(words(file).includes(`każde ${seasonXp.EVERY} minut`), `${file}: every ${seasonXp.EVERY} minutes`);
  }
  // the three seasons that are ready, each under the month it runs in (Sezon 1 = January)
  const seasons = require('../src/web/seasons');
  assert.equal(seasons.LEVELS ?? 30, 30);
  const source = at('src', 'web', 'seasons.js');
  for (const [month, name] of [['Styczeń', 'Kuźnia Feniksa'], ['Luty', 'Lodowe Serce'], ['Marzec', 'Królestwo Głębin']]) {
    assert.ok(features.includes(`<b>${month}</b>${name}</figcaption>`), `${name} stands under ${month}`);
    assert.ok(source.includes(`name: '${name}'`), `${name} is a season of the website`);
  }
  for (const text of [features, help, at('web', 'pages', 'start.html')]) assert.match(text, /30 (?:nowych )?poziomów/);
  // the names of the game's panel and of the launcher's places
  const lang = JSON.parse(at('..', 'hammer-client', 'common', 'src', 'main', 'resources', 'assets', 'hammerclient', 'lang', 'pl_pl.json'));
  for (const key of ['menu.glass', 'menu.style_forge']) for (const text of [features, help]) assert.ok(text.includes(lang[`hammerclient.${key}`]), key);
  for (const tab of ['hud', 'combat', 'music', 'performance']) assert.ok(features.includes(lang[`hammerclient.category.${tab}`]), tab);
  // „Układ HUD na kod”: the buttons as the game calls them, and the same letters in a code on both sides
  for (const key of ['editor.code', 'editor.code.copy', 'editor.code.paste', 'editor.code.use', 'editor.code.back']) for (const text of [features, help]) assert.ok(text.replaceAll('&nbsp;', ' ').includes(`„${lang[`hammerclient.${key}`]}”`) || text.includes(`„${lang['hammerclient.editor.code']}” → „${lang[`hammerclient.${key}`]}”`), key);
  const signs = /ABC = '([2-9A-Z]+)'/.exec(at('src', 'web', 'sharedcodes.js'))[1];
  assert.ok(at('..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core', 'HudCodes.java').includes(`SIGN = "[${signs}]"`), 'the game reads the codes the website makes');
  const shell = at('..', 'hammer-launcher', 'src', 'renderer', 'js', 'app.js');
  for (const label of ['Instancje', 'Serwery', 'Znajomi', 'Szafa', 'Sklep', 'Więcej FPS', 'Ustawienia', 'Mój serwer', 'Czat', 'Konsola', 'Przekuwanie', 'Sezon']) {
    assert.ok(shell.includes(`label: '${label}'`), `the launcher has „${label}”`);
    assert.ok(help.includes(label), `/pomoc says where „${label}” is`);
  }
  // nobody is sent to a place that has another name now
  for (const file of ['web/pages/pomoc.html', 'web/pages/funkcje.html', 'web/pages/regulamin.html', 'src/features/ai/prompt.js', 'src/builder/content.launcher.js', 'config.launcher.json'].map((f) => f.split('/'))) {
    assert.doesNotMatch(at(...file), /Skórka(?:<\/b>)? →|Optymalizacja(?:<\/b>)? →|lewy dolny róg/, file.join('/'));
  }
  // a partner's „Serwer specjalny” is said on the help and on the privacy page, with the launcher's own switch
  assert.match(at('..', 'hammer-launcher', 'src', 'renderer', 'views', 'settings.js'), /row\('Serwer specjalny na liście'/);
  assert.ok(help.includes('„Serwer specjalny na liście”') && at('web', 'pages', 'prywatnosc.html').includes('„Serwer specjalny”'));
});

test('Pingi and „Wygląd menu w grze”: the site, the help and the privacy page say what the game and the launcher have', () => {
  const read = (...f) => fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8').replace(/&nbsp;/g, ' ');
  const mod = path.join('..', 'hammer-client', 'common', 'src', 'main');
  const lang = JSON.parse(read(mod, 'resources', 'assets', 'hammerclient', 'lang', 'pl_pl.json'));
  const page = read('web', 'pages', 'funkcje.html');
  const help = read('web', 'pages', 'pomoc.html');
  for (const kind of require('../src/web/pings').KINDS) assert.ok(page.includes(lang[`hammerclient.pings.kind.${kind}`].replace('!', '')), `Funkcje names „${lang[`hammerclient.pings.kind.${kind}`]}”`);
  assert.match(read(mod, 'java', 'pl', 'hammershop', 'client', 'api', 'Keys.java'), /PING\("ping", 88\)/, 'the key is X, as the pages say');
  for (const text of [page, help]) assert.match(text, /wciśnij <b>X<\/b>/);
  assert.match(read('web', 'pages', 'prywatnosc.html'), /<b>Pingi<\/b>/);
  const settings = read('..', 'hammer-launcher', 'src', 'renderer', 'views', 'settings.js');
  for (const name of ['Wygląd menu w grze', 'Klasyczny']) {
    assert.ok(settings.includes(`'${name}'`), name);
    assert.ok(help.includes(`„${name}”`), `Pomoc names „${name}” as the launcher does`);
  }
  assert.ok(help.includes(`„${lang['hammerclient.module.pings']}”`));
  assert.ok(page.includes(`<b>${lang['hammerclient.module.colorsaturation']}</b>`));
});

test('Klipy z gry: the pages say the key, the lengths, the switch and the folder as the game and the launcher have them', () => {
  const read = (...f) => fs.readFileSync(path.join(__dirname, '..', ...f), 'utf8').replace(/&nbsp;/g, ' ');
  const { SECONDS, DEFAULTS, QUALITY } = require('../../hammer-launcher/src/main/clips');
  const [page, help] = [read('web', 'pages', 'funkcje.html'), read('web', 'pages', 'pomoc.html')];
  assert.match(read('..', 'hammer-client', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'api', 'Keys.java'), /CLIP\("clip", 297\)/, 'the key is F8');
  assert.match(page, /Wciśnij <b>F8<\/b>/);
  assert.match(help, /wciśnij <b>F8<\/b>/);
  assert.ok(page.includes(`Od ${SECONDS[0]} do ${SECONDS.at(-1)} sekund, do ${QUALITY.high.height}p i ${QUALITY.high.fps} klatek`));
  assert.equal(DEFAULTS.on, false, '„wyłączone, dopóki sam ich nie włączysz”');
  const settings = `${read('..', 'hammer-launcher', 'src', 'renderer', 'views', 'settings.js')}${read('..', 'hammer-launcher', 'src', 'renderer', 'views', 'clips.js')}`;
  for (const name of ['Klipy z gry', 'Dźwięk w klipach']) assert.ok(settings.includes(`'${name}'`) && help.includes(`„${name}”`), name);
  assert.ok(help.includes('Filmy → Hammer Klipy') && read('..', 'hammer-launcher', 'src', 'main', 'main.js').includes("app.getPath('videos'), 'Hammer Klipy'"));
  assert.match(read('web', 'pages', 'prywatnosc.html'), /<b>Klipy z gry<\/b>/);
});
