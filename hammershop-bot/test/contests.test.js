'use strict';

// The screenshot contest on Hammer Launcher's own site (src/web/contests.js): the admin creates and closes it, players
// enter their own approved gallery screenshot (one per Minecraft account), vote (one vote per Discord account, never
// for their own entry), and the confirmed winners get days of Hammer+ onto the entry's Minecraft account. Over real
// HTTP against a local copy of the website, with a fake Discord.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { env } = require('../src/env');
const hammerplus = require('../src/features/hammerplus');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const sessions = require('../src/web/launcherSession');
const contests = require('../src/web/contests');
const { createWebServer } = require('../src/web/server');

const person = (id, name) => ({ id, username: name.toLowerCase(), global_name: name, avatar: null });
const OWNER = person('1', 'Szef');
const ALA = person('300000000000000051', 'Ala');
const BOLEK = person('300000000000000052', 'Bolek');
const CELA = person('300000000000000053', 'Cela');
const DAREK = person('300000000000000054', 'Darek'); // never links an account
const EWA = person('300000000000000055', 'Ewa');
const mcOf = (name) => crypto.createHash('md5').update(`mc:${name}`).digest('hex');
const HOUR = 3_600_000;
const DAY = 86_400_000;

let fakes;
let site;
let base;
let guild;
let ip = 0;
const sid = {};

test.before(async () => {
  fakes = await startFakes();
  guild = new FakeGuild({ ownerId: OWNER.id });
  db.guild(guild.id);
  for (const u of [ALA, BOLEK, CELA, DAREK, EWA]) guild.addMember(u.id);
  env.plusPrivateKey = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    onLogin: website.onLogin, isMember: website.isMember, level: website.panelLevel, log: website.panelLog, plus: website.panelPlus,
    profiles: website.panelProfiles,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const u of [OWNER, ALA, BOLEK, CELA, DAREK, EWA]) sid[u.global_name] = await signIn(u);
  for (const [who, names] of [[ALA, ['Ala1', 'Ala2']], [BOLEK, ['Bolek1']], [CELA, ['Cela1']], [EWA, ['Ewa1']]]) for (const name of names) await link(sid[who.global_name], name);
});
test.after(() => {
  site?.close();
  fakes?.server.close();
});

const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';

async function call(method, pathname, { as = '', body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: { 'x-forwarded-for': `10.40.${Math.floor(++ip / 250)}.${ip % 250}`, ...(as && { cookie: sid[as] }), ...(method !== 'GET' && { origin: base }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed, headers: res.headers };
}

async function signIn(user) {
  fakes.state.user = user;
  const first = await fetch(`${base}/api/shop/auth/start`, { redirect: 'manual' });
  const state = new URL(first.headers.get('location')).searchParams.get('state');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: [cookieOf(first, 'hs_oauth'), cookieOf(first, 'hs_next')].filter(Boolean).join('; ') }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}

/** `name` linked to the signed-in `cookie` – the launcher's code, confirmed on the page. */
async function link(cookie, name) {
  const { session } = sessions.issue({ mc: mcOf(name), name });
  const started = await fetch(`${base}/api/launcher/link/start`, { method: 'POST', headers: { 'x-hammer-session': session, 'x-forwarded-for': `10.41.0.${++ip % 250}` } });
  const { code } = await started.json();
  const res = await fetch(`${base}/api/profile/link`, { method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json', 'x-forwarded-for': `10.41.1.${++ip % 250}` }, body: JSON.stringify({ kod: code }) });
  assert.equal(res.status, 200, await res.text());
}

const GALLERY = path.join(db.dataDir, 'gallery');
/** A gallery picture of the Minecraft account `name` → its id. */
function addPicture(name, title, { state = 'approved' } = {}) {
  const id = `g_${crypto.randomBytes(6).toString('hex')}`;
  const file = `${id}.jpg`;
  fs.mkdirSync(GALLERY, { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher', 'graj.jpg'), path.join(GALLERY, file));
  webStore.communityPart('gallery', () => []).unshift({ id, mc: mcOf(name), name, title, world: 'Survival', file, width: 1280, height: 720, bytes: 1, state, at: Date.now() });
  webStore.communitySave();
  return id;
}

const newContest = (body) => call('POST', '/api/admin/contests', { as: 'Szef', body: { description: 'Opis konkursu.', start: null, end: Date.now() + 2 * DAY, prizes: [30, 14, 7], ...body } });
const enter = (as, contest, picture) => call('POST', '/api/contest/entry', { as, body: { contest, picture } });
const vote = (as, contest, entry) => call('POST', '/api/contest/vote', { as, body: { contest, entry } });
const entryOf = (id, picture) => contests.get(id).entries.find((e) => e.picture === picture)?.id;
const votesOf = (body, entry) => body.current.entries.find((e) => e.id === entry)?.votes;

test('the admin creates a contest: checked fields, one at a time; the launcher and the page see it', async () => {
  assert.deepEqual((await call('GET', '/api/launcher/contest')).body, { active: false });
  assert.equal((await call('GET', '/api/contest')).body.current, null);

  // only the panel's people
  assert.equal((await call('GET', '/api/admin/contests', { as: 'Ala' })).status, 403);
  assert.equal((await call('POST', '/api/admin/contests', { as: 'Ala', body: { title: 'Konkurs Ali', end: Date.now() + DAY, prizes: [1] } })).status, 403);
  assert.equal((await call('GET', '/api/admin/contests', { as: 'Szef' })).body.contests.length, 0);

  // the fields
  for (const [body, why] of [
    [{ title: 'ab' }, 'a title of 2 characters'],
    [{ title: 'Konkurs', end: Date.now() - HOUR }, 'the end in the past'],
    [{ title: 'Konkurs', end: Date.now() + 30 * 60_000 }, 'shorter than an hour'],
    [{ title: 'Konkurs', end: Date.now() + 61 * DAY }, 'longer than 60 days'],
    [{ title: 'Konkurs', end: 'jutro' }, 'no date'],
    [{ title: 'Konkurs', prizes: [400, 0, 0] }, 'more than 365 days'],
    [{ title: 'Konkurs', prizes: [1.5, 0, 0] }, 'part of a day'],
    [{ title: 'Konkurs', prizes: [1, 1, 1, 1] }, 'four places'],
  ]) {
    const res = await newContest(body);
    assert.equal(res.status, 400, why);
    assert.equal(typeof res.body.error, 'string', why);
  }
  assert.equal(contests.all().length, 0);

  // a contest that starts in an hour: the launcher's banner shows it, nobody can enter or vote yet
  const start = Date.now() + HOUR;
  const made = await newContest({ title: '  Zimowy   klimat ', description: 'Śnieg i lód.\n<b>Nagrody</b> dla trzech!', start, end: start + 3 * DAY, prizes: [30, 14, 7] });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const c = contests.all()[0];
  assert.equal(c.title, 'Zimowy klimat');
  assert.equal(c.description.includes('<b>'), true, 'kept as text – the pages escape it');
  assert.equal((await newContest({ title: 'Drugi konkurs' })).status, 409, 'one contest at a time');
  const banner = await call('GET', '/api/launcher/contest');
  assert.equal(banner.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(banner.body, { active: true, id: c.id, title: 'Zimowy klimat', description: c.description, start, ends: start + 3 * DAY, state: 'upcoming', prize: { first: 30, second: 14, third: 7 }, entries: 0, url: `${base}/konkurs` });
  assert.equal((await call('POST', '/api/launcher/contest', { body: {} })).status, 405);
  const pic = addPicture('Ala1', 'Igloo');
  assert.equal((await enter('Ala', c.id, pic)).status, 409, 'not started yet');
  const page = await call('GET', '/api/contest', { as: 'Ala' });
  assert.equal(page.body.current.state, 'upcoming');
  assert.deepEqual(page.body.me, { linked: 2, canVote: true, vote: null, pictures: [{ id: pic, title: 'Igloo', url: page.body.me.pictures[0].url, name: 'Ala1' }], entered: [] });
  assert.equal(JSON.stringify(page.body).includes(ALA.id), false, 'never a Discord id');

  // the admin edits it; then it starts
  assert.equal((await call('PUT', `/api/admin/contests/${c.id}`, { as: 'Szef', body: { title: 'Zimowy klimat 2026' } })).status, 200);
  assert.equal(contests.get(c.id).title, 'Zimowy klimat 2026');
  assert.equal((await call('PUT', `/api/admin/contests/${c.id}`, { as: 'Szef', body: { end: c.start + 10 * 60_000 } })).status, 400);
  contests.get(c.id).start = Date.now() - 1000;
  assert.equal((await call('GET', '/api/launcher/contest')).body.state, 'running');
});

test('entries: only your own approved gallery screenshot, from a linked account – one per Minecraft account', async () => {
  const c = contests.current();
  const ala1 = addPicture('Ala1', 'Zamek');
  const ala1b = addPicture('Ala1', 'Las');
  const ala2 = addPicture('Ala2', 'Wioska');
  const waiting = addPicture('Ala2', 'Jeszcze nie sprawdzony', { state: 'pending' });
  const bolek = addPicture('Bolek1', 'Most');
  const stranger = addPicture('Nieznajomy', 'Cudzy zrzut');

  assert.equal((await call('POST', '/api/contest/entry', { body: { contest: c.id, picture: ala1 } })).status, 401, 'signed out');
  assert.equal((await enter('Darek', c.id, ala1)).status, 403, 'no linked account');
  assert.equal((await call('POST', '/api/contest/entry', { as: 'Ala', body: { contest: c.id, picture: ala1 }, headers: { origin: 'https://evil.example' } })).status, 403, 'another site');
  assert.equal((await call('POST', '/api/contest/entry', { as: 'Ala', body: [c.id] })).status, 400);
  assert.equal((await enter('Ala', c.id, bolek)).status, 404, 'Bolek\'s screenshot');
  assert.equal((await enter('Ala', c.id, stranger)).status, 404, 'an account nobody linked');
  assert.equal((await enter('Ala', 'k_nope', ala1)).status, 404, 'no such contest');
  assert.equal((await enter('Ala', c.id, waiting)).status, 409, 'not approved yet');

  const ok = await enter('Ala', c.id, ala1);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.current.entries.map((e) => [e.title, e.name, e.mine, e.votes]), [['Zamek', 'Ala1', true, 0]]);
  assert.deepEqual(ok.body.me.entered, ['Ala1']);
  assert.equal(ok.body.me.pictures.some((p) => p.name === 'Ala1'), false, 'Ala1 has entered – its screenshots are not offered again');
  const again = await enter('Ala', c.id, ala1b);
  assert.equal(again.status, 409, 'a second screenshot of the same account');
  assert.match(again.body.error, /jedno konto, jeden zrzut/);
  assert.equal((await enter('Ala', c.id, ala2)).status, 200, 'her second account may enter too');
  assert.equal((await enter('Bolek', c.id, bolek)).status, 200);

  // the others see the entries, not as theirs
  const seen = (await call('GET', '/api/contest', { as: 'Cela' })).body.current.entries;
  assert.equal(seen.length, 3);
  assert.equal(seen.some((e) => e.mine), false);
  assert.equal((await call('GET', '/api/launcher/contest')).body.entries, 3);

  // a screenshot the team removes from the gallery no longer counts
  const gallery = webStore.communityPart('gallery', () => []);
  gallery.find((p) => p.id === ala2).state = 'rejected';
  assert.equal((await call('GET', '/api/contest')).body.current.entries.length, 2);
  gallery.find((p) => p.id === ala2).state = 'approved';
});

test('votes: one per Discord account, a linked account needed, never your own entry, changeable while the contest runs', async () => {
  const c = contests.current();
  const gallery = webStore.communityPart('gallery', () => []);
  const pictureOf = (title) => gallery.find((p) => p.title === title).id;
  const zamek = entryOf(c.id, pictureOf('Zamek'));
  const wioska = entryOf(c.id, pictureOf('Wioska'));
  const most = entryOf(c.id, pictureOf('Most'));

  assert.equal((await call('POST', '/api/contest/vote', { body: { contest: c.id, entry: zamek } })).status, 401, 'signed out');
  assert.equal((await vote('Darek', c.id, zamek)).status, 403, 'no linked account');
  assert.equal((await vote('Ala', c.id, zamek)).status, 409, 'her own entry');
  assert.equal((await vote('Ala', c.id, wioska)).status, 409, 'her other account\'s entry is hers too');
  assert.equal((await vote('Bolek', c.id, 'e_nope')).status, 404);
  assert.equal((await vote('Bolek', c.id, undefined)).status, 404);

  let r = await vote('Bolek', c.id, zamek);
  assert.equal(r.status, 200);
  assert.equal(votesOf(r.body, zamek), 1);
  assert.equal(r.body.me.vote, zamek);
  assert.equal(r.body.current.entries.find((e) => e.id === zamek).voted, true);
  // a second vote moves the one vote – never two
  r = await vote('Bolek', c.id, wioska);
  assert.deepEqual([votesOf(r.body, zamek), votesOf(r.body, wioska)], [0, 1]);
  r = await vote('Bolek', c.id, null);
  assert.equal(votesOf(r.body, wioska), 0);
  assert.equal(r.body.me.vote, null);

  for (const who of ['Bolek', 'Cela', 'Ewa']) assert.equal((await vote(who, c.id, zamek)).status, 200, who);
  assert.equal((await vote('Ala', c.id, most)).status, 200);
  r = await call('GET', '/api/contest');
  assert.deepEqual(r.body.current.entries.map((e) => [e.title, e.votes]), [['Zamek', 3], ['Most', 1], ['Wioska', 0]]);
  assert.equal(r.body.current.entries.some((e) => e.voted || e.mine), false, 'signed out: nothing is „yours”');

  // withdrawing an entry takes its votes with it; only its owner can do it
  assert.equal((await call('DELETE', `/api/contest/entry?contest=${c.id}&entry=${most}`, { as: 'Cela' })).status, 404, 'not Cela\'s');
  r = await call('DELETE', `/api/contest/entry?contest=${c.id}&entry=${most}`, { as: 'Bolek' });
  assert.equal(r.status, 200);
  assert.equal(r.body.current.entries.some((e) => e.id === most), false);
  assert.equal(contests.get(c.id).votes[ALA.id], undefined, 'Ala\'s vote went with it');
  assert.equal((await enter('Bolek', c.id, pictureOf('Most'))).status, 200, 'a withdrawn account may enter again');

  // after the voting ends: no entries, no votes, no changes
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/close`, { as: 'Szef', body: {} })).status, 200);
  assert.equal((await vote('Ala', c.id, entryOf(c.id, pictureOf('Most')))).status, 409);
  assert.equal((await vote('Bolek', c.id, null)).status, 409);
  assert.equal((await enter('Cela', c.id, addPicture('Cela1', 'Za późno'))).status, 409);
  assert.equal((await call('GET', '/api/contest')).body.current.state, 'ended');
  assert.deepEqual((await call('GET', '/api/launcher/contest')).body, { active: false });
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/close`, { as: 'Szef', body: {} })).status, 409);
  // the admin takes this one out of the way (nothing was granted)
  assert.equal((await call('DELETE', `/api/admin/contests/${c.id}`, { as: 'Szef' })).status, 200);
  assert.equal(contests.get(c.id), null);
});

test('the winners: most votes first, a tie goes to the earlier entry, no vote – no place; each prize through the grant (mocked)', async () => {
  const now = Date.now();
  const c = contests.create({ title: 'Najpiękniejsza budowla', description: '', start: null, end: now + DAY, prizes: [30, 0, 7] }, OWNER.id, now);
  const pics = { bolek: addPicture('Bolek1', 'B'), ala: addPicture('Ala1', 'A'), cela: addPicture('Cela1', 'C'), ala2: addPicture('Ala2', 'A2'), ewa: addPicture('Ewa1', 'E') };
  const user = (u) => ({ id: u.id });
  contests.enter(user(ALA), c.id, pics.ala, now + 1);
  contests.enter(user(BOLEK), c.id, pics.bolek, now + 2);
  contests.enter(user(CELA), c.id, pics.cela, now + 3);
  contests.enter(user(ALA), c.id, pics.ala2, now + 4);
  contests.enter(user(EWA), c.id, pics.ewa, now + 5);
  const e = Object.fromEntries(Object.entries(pics).map(([k, p]) => [k, entryOf(c.id, p)]));
  contests.vote(user(ALA), c.id, e.bolek, now + 10);
  contests.vote(user(CELA), c.id, e.bolek, now + 10);
  contests.vote(user(BOLEK), c.id, e.cela, now + 10); // Cela 1 vote, entered after Ala…
  contests.vote(user(EWA), c.id, e.ala, now + 10); // …Ala 1 vote, entered first – the tie goes to Ala
  // Ala2 and Ewa: no votes – no place even with a free one

  const granted = [];
  const grant = async (prize) => {
    granted.push(prize);
    if (prize.place === 1) throw new Error('**Brak** klucza Hammer+');
    return { codeId: 'abc123', codeDays: prize.days, from: now, exp: Math.floor(now / 1000) + prize.days * 86_400, dm: true };
  };
  await assert.rejects(contests.settle(c.id, { grant, now: now + 20 }), { status: 409 }, 'still running');
  assert.equal(granted.length, 0);

  contests.close(c.id, now + 30);
  const settled = await contests.settle(c.id, { by: OWNER.id, grant, now: now + 40 });
  assert.deepEqual(settled.winners.map((w) => [w.place, w.name, w.votes, w.days]), [[1, 'Bolek1', 2, 30], [2, 'Ala1', 1, 0], [3, 'Cela1', 1, 7]]);
  // the 2nd place has no prize (0 days): no grant; the 1st place's grant failed – written down, the 3rd still went out
  assert.deepEqual(granted, [
    { mc: mcOf('Bolek1'), name: 'Bolek1', days: 30, discordId: BOLEK.id, contest: 'Najpiękniejsza budowla', place: 1 },
    { mc: mcOf('Cela1'), name: 'Cela1', days: 7, discordId: CELA.id, contest: 'Najpiękniejsza budowla', place: 3 },
  ]);
  const [first, second, third] = settled.winners;
  assert.deepEqual([first.granted, first.error], [false, 'Brak klucza Hammer+']);
  assert.equal(second.granted, false);
  assert.deepEqual([third.granted, third.codeId, third.codeDays, third.dm], [true, 'abc123', 7, true]);
  assert.equal(contests.stateOf(contests.get(c.id)), 'settled');
  await assert.rejects(contests.settle(c.id, { grant, now: now + 50 }), { status: 409 }, 'only once');
  assert.equal(granted.length, 2);

  // a contest that gave a prize stays in the history; its entries and fields stay as they were
  assert.throws(() => contests.remove(c.id), { status: 409 });
  assert.throws(() => contests.update(c.id, { title: 'Inny tytuł' }), { status: 409 });
  assert.throws(() => contests.removeEntry(c.id, e.ala2), { status: 409 });
  assert.deepEqual(contests.winsOf(mcOf('Cela1')).map((w) => [w.place, w.days]), [[3, 7]]);
  const page = (await call('GET', '/api/contest')).body;
  assert.equal(page.current, null, 'a settled contest is history');
  assert.deepEqual(page.past[0].winners.map((w) => [w.place, w.name, w.votes, w.days, w.title]), [[1, 'Bolek1', 2, 30, 'B'], [2, 'Ala1', 1, 0, 'A'], [3, 'Cela1', 1, 7, 'C']]);
  assert.equal(JSON.stringify(page).includes(CELA.id), false, 'never a Discord id');

  // a contest without a single vote: no winners, nothing granted
  const quiet = contests.create({ title: 'Cisza', description: '', start: null, end: now + DAY, prizes: [5, 5, 5] }, OWNER.id, now);
  contests.enter(user(ALA), quiet.id, addPicture('Ala1', 'Q'), now + 1);
  contests.close(quiet.id, now + 2);
  assert.deepEqual((await contests.settle(quiet.id, { grant, now: now + 3 })).winners, []);
  assert.equal(granted.length, 2);
});

test('the admin confirms the winners: a real Hammer+ code onto the entry\'s Minecraft account – added to the time it has, by DM, on „Mój profil”', async () => {
  // Ala1 has 5 days of Hammer+ already – the prize adds 10 more
  const now = Date.now();
  hammerplus.grantKnown(guild.id, { mc: mcOf('Ala1'), nick: 'Ala1', days: 5, now });
  const made = await newContest({ title: 'Nocne światła', prizes: [10, 3, 0] });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const c = contests.current();
  const pics = { ala: addPicture('Ala1', 'Latarnie'), ewa: addPicture('Ewa1', 'Gwiazdy') };
  assert.equal((await enter('Ala', c.id, pics.ala)).status, 200);
  assert.equal((await enter('Ewa', c.id, pics.ewa)).status, 200);
  for (const who of ['Bolek', 'Cela', 'Ewa']) assert.equal((await vote(who, c.id, entryOf(c.id, pics.ala))).status, 200, who);
  assert.equal((await vote('Ala', c.id, entryOf(c.id, pics.ewa))).status, 200);

  assert.equal((await call('POST', `/api/admin/contests/${c.id}/winners`, { as: 'Szef', body: {} })).status, 409, 'still running');
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/close`, { as: 'Szef', body: {} })).status, 200);
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/winners`, { as: 'Ala', body: {} })).status, 403, 'not for players');
  const dmsBefore = guild.dms.length;
  const done = await call('POST', `/api/admin/contests/${c.id}/winners`, { as: 'Szef', body: { announce: false } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const listed = done.body.contests.find((x) => x.id === c.id);
  assert.equal(listed.state, 'settled');
  assert.deepEqual(listed.winners.map((w) => [w.place, w.name, w.votes, w.days, w.granted]), [[1, 'Ala1', 3, 10, true], [2, 'Ewa1', 1, 3, true]]);

  // the codes: written down like /hammerplus grant (source „contest”), Ala1's runs 5 + 10 days from now
  const records = hammerplus.codes(guild.id).filter((r) => r.source === 'contest');
  assert.deepEqual(records.map((r) => [r.nick, r.mc]).sort(), [['Ala1', mcOf('Ala1')], ['Ewa1', mcOf('Ewa1')]]);
  const until = hammerplus.runningUntil(guild.id, mcOf('Ala1'));
  assert.ok(Math.abs(until * 1000 - (now + 15 * DAY)) < 2 * 60_000, `15 days from now, got ${new Date(until * 1000).toISOString()}`);
  assert.ok(Math.abs(hammerplus.runningUntil(guild.id, mcOf('Ewa1')) * 1000 - (now + 3 * DAY)) < 2 * 60_000);
  assert.match(hammerplus.line(records.find((r) => r.nick === 'Ala1')), /nagroda w konkursie/);

  // the DMs: each winner gets the code of their account
  const dms = guild.dms.slice(dmsBefore);
  assert.deepEqual(dms.map((d) => d.to).sort(), [ALA.id, EWA.id].sort());
  const dmCode = JSON.stringify(dms.find((d) => d.to === ALA.id).payload).match(/HP1\.[A-Za-z0-9_.-]+/)?.[0];
  assert.ok(dmCode, 'the code is in the DM');
  assert.match(JSON.stringify(dms[0].payload), /miejsce w konkursie „Nocne światła”/);

  // „Mój profil” shows the same code again – only to its owner
  const me = (await call('GET', '/api/profile/me', { as: 'Ala' })).body;
  const prize = me.prizes.find((p) => p.title === 'Nocne światła');
  assert.deepEqual([prize.place, prize.days, prize.name, prize.code], [1, 10, 'Ala1', dmCode]);
  assert.ok(Math.abs(prize.until - (now + 15 * DAY)) < 2 * 60_000);
  assert.equal((await call('GET', '/api/profile/me', { as: 'Bolek' })).body.prizes.some((p) => p.code === dmCode), false);
  assert.equal(JSON.stringify((await call('GET', '/api/contest')).body).includes('HP1.'), false, 'never a code on the public page');

  // twice is refused; the contest stays in the history
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/winners`, { as: 'Szef', body: {} })).status, 409);
  assert.equal((await call('DELETE', `/api/admin/contests/${c.id}`, { as: 'Szef' })).status, 409);
  assert.equal(hammerplus.codes(guild.id).filter((r) => r.source === 'contest').length, 2);
});

test('a place can win a gift code: one code per winning place, by DM and in the panel – the account it lands on is the one that types it', async () => {
  const giftcodes = require('../src/web/giftcodes');
  const shop = require('../src/web/shop');
  // the prizes by name, as the panel's fields send them; a mistake is said in Polish
  const wrong = await newContest({ title: 'Zła nagroda', prizes: [0, 0, 0], gifts: ['smok z kosmosu', '', ''] });
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /Kod-prezent za 1\. miejsce: Nie znam nagrody „smok z kosmosu”/);
  const made = await newContest({ title: 'Zimowy zamek', prizes: [7, 0, 0], gifts: ['1000 młotków, Skrzydła: Smocze', 'Hammer+ 30 dni', ''] });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const c = contests.current();
  const row = made.body.contests.find((x) => x.id === c.id);
  assert.deepEqual(row.gifts, [['1000 🔨', 'Skrzydła: Smocze'], ['Hammer+ 30 dni'], []]);
  assert.deepEqual(row.giftWords, ['1000 młotków, Skrzydła: Smocze', 'Hammer+ 30 dni', '']);
  assert.deepEqual((await call('GET', '/api/contest')).body.current.prize.gifts, [['1000 🔨', 'Skrzydła: Smocze'], ['Hammer+ 30 dni'], []], 'the page says what each place wins');

  const pics = { bolek: addPicture('Bolek1', 'Zamek'), cela: addPicture('Cela1', 'Lód') };
  assert.equal((await enter('Bolek', c.id, pics.bolek)).status, 200);
  assert.equal((await enter('Cela', c.id, pics.cela)).status, 200);
  for (const who of ['Ala', 'Ewa']) assert.equal((await vote(who, c.id, entryOf(c.id, pics.bolek))).status, 200);
  assert.equal((await vote('Bolek', c.id, entryOf(c.id, pics.cela))).status, 200);
  assert.equal((await call('POST', `/api/admin/contests/${c.id}/close`, { as: 'Szef', body: {} })).status, 200);
  const dmsBefore = guild.dms.length;
  const done = await call('POST', `/api/admin/contests/${c.id}/winners`, { as: 'Szef', body: { announce: false } });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  const [first, second] = done.body.contests.find((x) => x.id === c.id).winners;
  assert.deepEqual([first.name, first.granted, first.gift.used, first.gift.dm], ['Bolek1', true, false, true]);
  assert.match(first.gift.code, /^HG-/);
  assert.deepEqual([second.name, second.days, second.gift.dm], ['Cela1', 0, true]);
  assert.notEqual(first.gift.code, second.gift.code);

  // the DM: the place, the code, what is in it and where to type it
  const dm = guild.dms.slice(dmsBefore).find((d) => d.to === BOLEK.id && JSON.stringify(d.payload).includes(first.gift.code));
  assert.ok(dm, 'the gift code by DM');
  assert.match(JSON.stringify(dm.payload), /1\. miejsce w konkursie „Zimowy zamek”[\s\S]*kod-prezent[\s\S]*1000 młotków, Skrzydła: Smocze[\s\S]*Skórka[\s\S]*„Mam kod”/);
  assert.equal(JSON.stringify((await call('GET', '/api/contest')).body).includes('HG-'), false, 'never a code on the public page');

  // typed in the launcher: everything onto the account signed in there
  const used = await giftcodes.redeem(first.gift.code, { mc: mcOf('Bolek1'), name: 'Bolek1' });
  assert.deepEqual([used.result.hammers.amount, used.result.things.map((t) => t.key)], [1000, ['wings/dragon']]);
  assert.equal(shop.balanceOf(mcOf('Bolek1')), 1000);
  const after = (await call('GET', '/api/admin/contests', { as: 'Szef' })).body.contests.find((x) => x.id === c.id).winners[0];
  assert.deepEqual([after.gift.used, after.gift.nick], [true, 'Bolek1']);
  assert.equal((await call('DELETE', `/api/admin/contests/${c.id}`, { as: 'Szef' })).status, 409, 'a contest that gave codes stays in the history');
});
