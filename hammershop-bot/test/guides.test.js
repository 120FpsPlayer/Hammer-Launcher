'use strict';

// „Poradniki” (the owner, 23 December: „np. „Jak zwiększyć FPS w Minecrafcie”. Mogą ściągać nowych graczy z Google za
// darmo”): src/web/guides.js, /poradniki and /poradniki/<slug>. Every guide is a page a search engine can use, its
// links lead somewhere, and what it says about RAM, graphics, mods, shaders and Java is what the launcher really does.
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch;
require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startFakes, useFakes } = require('./helpers/webFakes');
const website = require('../src/features/website');
const store = require('../src/web/store');
const guides = require('../src/web/guides');
const pages = require('../src/web/pages');
const { env } = require('../src/env');
const { createWebServer } = require('../src/web/server');

const ASSETS = path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher');
const LAUNCHER = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'main');
const textOf = (slug) => fs.readFileSync(path.join(guides.DIR, `${slug}.html`), 'utf8');
/** The rows of the table with this id: the cells' words. */
const rowsOf = (slug, id) => {
  const table = new RegExp(`<table[^>]*id="${id}"[^>]*>([\\s\\S]*?)</table>`).exec(textOf(slug));
  assert.ok(table, `${slug}: the table ${id}`);
  return [...table[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]*>/g, ''))).filter((r) => r.length);
};

let fakes;
let site;
let base;
let ip = 0;
const get = async (address) => {
  const res = await fetch(base + address, { redirect: 'manual', headers: { 'x-forwarded-for': `10.9.0.${++ip}` } });
  return { status: res.status, headers: res.headers, body: await res.text() };
};

test.before(async () => {
  store.load();
  fakes = await startFakes();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onPaid: website.onPaid, onLogin: website.onLogin, isMember: website.isMember, currency: () => 'pln',
    level: website.panelLevel, log: website.panelLog, plus: website.panelPlus, featuredAdmin: website.panelFeatured, referrals: website.panelReferrals,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

test('the list: every guide has a text, a group, a way on – and every text is on the list', () => {
  const slugs = guides.GUIDES.map((g) => g.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.deepEqual(fs.readdirSync(guides.DIR).sort(), slugs.map((s) => `${s}.html`).sort());
  for (const g of guides.GUIDES) {
    assert.match(g.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, g.slug);
    assert.ok(guides.GROUPS.some((x) => x.id === g.group), `${g.slug}: group`);
    assert.match(g.updated, /^\d{4}-\d{2}-\d{2}$/, g.slug);
    assert.ok(g.title.length <= 60, `${g.slug}: a search result cuts a title of ${g.title.length} characters`);
    assert.ok(g.description.length >= 90 && g.description.length <= 200, `${g.slug}: a description of ${g.description.length} characters`);
    assert.ok(g.short.length >= 3 && g.short.length <= 4, `${g.slug}: „W skrócie”`);
    assert.equal(g.next.length, 3, g.slug);
    for (const n of g.next) assert.ok(n !== g.slug && slugs.includes(n), `${g.slug} → ${n}`);
  }
  assert.equal(new Set(guides.GUIDES.map((g) => g.title)).size, slugs.length);
  assert.equal(new Set(guides.GUIDES.map((g) => g.description)).size, slugs.length);
});

test('every guide is a page of its own: title, description, one <h1>, contents that lead somewhere, data for search engines', async () => {
  const sitemap = (await get('/sitemap.xml')).body;
  const index = (await get('/poradniki')).body;
  const known = new Set(pages.PAGES.map((p) => pages.pathOf(p.id)).concat(guides.GUIDES.map((g) => `/poradniki/${g.slug}`)));
  for (const g of guides.GUIDES) {
    const address = `/poradniki/${g.slug}`;
    const res = await get(address);
    const html = res.body;
    assert.equal(res.status, 200, address);
    assert.equal(res.headers.get('x-robots-tag'), null, address);
    const title = /<title>([^<]*)<\/title>/.exec(html)[1];
    assert.ok(title.startsWith(g.title), `${address}: ${title}`);
    assert.ok(html.includes(`<link rel="canonical" href="${base}${address}">`), `${address}: canonical`);
    assert.equal(html.match(/<h1[ >]/g).length, 1, address);
    // Nothing of the sources' markers is left, nothing inline (the CSP forbids it) but the data block below.
    assert.doesNotMatch(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''), /\{\{|\[\[|\]\]|<!--|data-nav=|<style|style="|undefined|<script(?! src="\/assets\/_v\/[0-9a-f]{8}\/launcher(?:-head)?\.js"><\/script>)/, address);
    // The ids are unique, and every link into the page finds its part.
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${address}: an id twice`);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `${address}: #${id}`);
    const toc = /<nav class="guide-toc"[\s\S]*?<\/nav>/.exec(html)[0];
    assert.equal(toc.match(/<a /g).length, textOf(g.slug).match(/<h2 id=/g).length, `${address}: contents`);
    // Links inside the site lead to pages there are, and to parts there are.
    for (const [, to] of html.matchAll(/href="(\/[a-z][^"]*)"/g)) {
      const [where, part] = to.split('#');
      if (/^\/(assets|api|download|updates)\//.test(where)) continue;
      assert.ok(known.has(where.split('?')[0]) || (await get(where)).status < 400, `${address} → ${to}`);
      if (part && where.startsWith('/poradniki/')) assert.ok(textOf(where.slice(11)).includes(`id="${part}"`), `${address} → ${to}`);
    }
    // Every picture and clip is there.
    for (const [, file] of html.matchAll(/(?:src|poster|data-src)="\/assets\/(?:_v\/[0-9a-f]{8}\/)?launcher\/([^"]+)"/g)) assert.ok(fs.existsSync(path.join(ASSETS, file)), `${address}: ${file}`);
    const data = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    const article = data['@graph'].find((x) => x['@type'] === 'TechArticle');
    assert.equal(article.headline, g.title);
    assert.equal(article.dateModified, g.updated);
    assert.equal(data['@graph'].find((x) => x['@type'] === 'BreadcrumbList').itemListElement.at(-1).name, g.title);
    // Found from the list and by search engines; the sign-in comes back to the guide.
    assert.ok(index.includes(`href="${address}"`), `${address}: on the list`);
    assert.ok(sitemap.includes(`<loc>${base}${address}</loc><lastmod>${g.updated}</lastmod>`), `${address}: sitemap`);
    assert.ok(html.includes('/api/shop/auth/start?next=poradnik-'), `${address}: sign-in returns here`);
  }
});

test('an address that is no guide is a 404, and nothing outside the folder can be read', async () => {
  for (const address of ['/poradniki/nie-ma', '/poradniki/..%2Fstart', '/poradniki/ile-ram-do-minecrafta/x', '/poradnik-ile-ram-do-minecrafta']) assert.equal((await get(address)).status, 404, address);
  const slash = await get('/poradniki/ile-ram-do-minecrafta/');
  assert.equal(slash.status, 200);
});

test('three guides stand on the start page, and Pomoc leads to the list', async () => {
  const start = (await get('/')).body;
  assert.equal(start.match(/class="guide-card[ "]/g).length, 3);
  assert.ok(start.includes('href="/poradniki"'));
  assert.ok((await get('/pomoc')).body.includes('class="go-card" href="/poradniki"'));
});

test('facts: RAM, graphics, Java, mods and shaders are what the launcher uses', { skip: !fs.existsSync(LAUNCHER) }, () => {
  const { recommendMemory } = require(path.join(LAUNCHER, 'jvm.js'));
  const { PERFORMANCE_MODS, OPTION_PRESETS } = require(path.join(LAUNCHER, 'optimizer.js'));
  const { MAJOR } = require(path.join(LAUNCHER, 'java.js'));
  const { SHADER_PACKS } = require(path.join(LAUNCHER, 'shaders.js'));
  const gb = (s) => Number(String(s).replace(',', '.').replace(/[^\d.]/g, ''));
  for (const [ram, none, some, many] of rowsOf('ile-ram-do-minecrafta', 'ram-tabela')) {
    const of = (o) => recommendMemory(gb(ram) * 1024 ** 3, o) / 1024;
    assert.deepEqual([gb(none), gb(some), gb(many)], [of({}), of({ loader: 'fabric', modCount: 15 }), of({ loader: 'fabric', modCount: 100 })], ram);
  }
  const weak = Object.fromEntries(rowsOf('minecraft-na-slabym-komputerze', 'slaby-tabela').map(([k, ...v]) => [k, v]));
  const [low, fps] = [OPTION_PRESETS.low.values, OPTION_PRESETS.fps.values];
  assert.deepEqual(weak['Zasięg renderowania'], [low.renderDistance, fps.renderDistance]);
  assert.deepEqual(weak['Zasięg symulacji'], [low.simulationDistance, fps.simulationDistance]);
  assert.deepEqual(weak['Poziomy mipmappingu'], [low.mipmapLevels, fps.mipmapLevels]);
  assert.deepEqual(weak['Odległość renderowania bytów'], [low, fps].map((v) => `${Math.round(Number(v.entityDistanceScaling) * 100)}%`));
  for (const v of [low, fps]) assert.deepEqual([v.particles, v.renderClouds, v.entityShadows, v.ao, v.biomeBlendRadius, v.enableVsync], ['2', '"false"', 'false', 'false', '0', 'false']);
  assert.deepEqual([...new Set(rowsOf('minecraft-sie-nie-wlacza', 'java-tabela').map((r) => Number(r[1])))], [...new Set(Object.values(MAJOR))].sort((a, b) => a - b));
  const mods = textOf('najlepsze-mody-na-fps');
  for (const name of ['Sodium', 'Embeddium', 'Lithium', 'FerriteCore', 'ModernFix', 'Entity Culling', 'ImmediatelyFast']) {
    assert.ok(mods.includes(name) && PERFORMANCE_MODS.some((m) => m.name === name), name);
  }
  const shaders = textOf('shadery-do-minecrafta');
  const named = SHADER_PACKS.filter((p) => shaders.includes(p.name));
  assert.ok(named.length >= 3, `only ${named.map((p) => p.name)}`);
});

test('honest and in Polish: no promised numbers, no version of the launcher, Polish quotes', () => {
  for (const g of guides.GUIDES) {
    const text = `${JSON.stringify(g)} ${textOf(g.slug)}`;
    assert.doesNotMatch(text, /\+\s?\d+\s?%\s?FPS|\d+\s?(?:razy|x|×) więcej FPS|gwarant/i, g.slug);
    assert.doesNotMatch(text, /Hammer (?:Launcher|Client) \d/, `${g.slug}: a version`);
    assert.doesNotMatch(textOf(g.slug).replace(/<[^>]*>/g, ''), /"/, `${g.slug}: Polish quotes are „…”`);
  }
});
