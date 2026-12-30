'use strict';

// 🎬 Media: films count by themselves (the owner, 30 December: „żeby sprawdzało jakoś, czy to ich film … żeby nie musieli
// wklejać linku … ten kod jakoś patrzył na ich stronę”): the bot looks at the creators' accounts – TikTok's page for showing
// a profile elsewhere, YouTube's public feed, who is live – and gives what is new and about us to the team; a pasted link is
// read too. The answers below have the shape of the real ones of that day. Fake Discord, no network.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild, FakeMessage } = require('./helpers/fakeDiscord');
const { buildServer } = require('../src/builder/executor');
const media = require('../src/features/media');
const watch = require('../src/features/mediawatch');
const streamers = require('../src/features/streamers');

const at = (iso) => Date.parse(iso);
const NOW = at('2026-12-30T18:00:00Z');
const A = '200000000000000501';
const B = '200000000000000502';
const TEAM = '200000000000000599';
const YT = 'UCabcdefghijklmnopqrstuv';
/** A TikTok film's number made at a moment. */
const number = (iso, n = 1) => String((BigInt(at(iso) / 1000) << 32n) + BigInt(n));

const asked = [];
const answer = { embed: {}, video: {}, short: {}, feed: null, oembed: {}, live: {}, refuse: null };
const page = (id, data, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'text/html' }, text: async () => `<html><script id="${id}" type="application/json">${JSON.stringify(data)}</script></html>`, json: async () => null });
const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body) });
async function fakeFetch(url, init = {}) {
  const u = new URL(url);
  asked.push(`${u.host}${u.pathname}`);
  if (answer.refuse) return answer.refuse();
  let m;
  if (u.host === 'www.tiktok.com' && (m = /^\/embed\/@(.+)$/.exec(u.pathname))) {
    const nick = decodeURIComponent(m[1]);
    const list = answer.embed[nick];
    if (!list) return page('__FRONTITY_CONNECT_STATE__', { source: { data: { [`/embed/@${nick}`]: { isError: true, errorStatus: 400, userInfo: { uniqueId: nick } } } } }, 400);
    if (list === 'private') return page('__FRONTITY_CONNECT_STATE__', { source: { data: { [`/embed/@${nick}`]: { userInfo: { uniqueId: nick, privateAccount: true }, videoList: [] } } } });
    return page('__FRONTITY_CONNECT_STATE__', { source: { data: { [`/embed/@${nick}`]: { userInfo: { uniqueId: nick, privateAccount: false }, videoList: list.map(([id, desc]) => ({ id, desc, privateItem: false, authorUniqueId: nick })) } } } });
  }
  if (u.host === 'www.tiktok.com' && (m = /^\/@_\/video\/(\d+)$/.exec(u.pathname))) {
    const film = answer.video[m[1]];
    return page('__UNIVERSAL_DATA_FOR_REHYDRATION__', { __DEFAULT_SCOPE__: { 'webapp.video-detail': film ? { statusCode: 0, itemInfo: { itemStruct: { id: m[1], desc: film.desc, author: { uniqueId: film.by }, textExtra: film.extra ?? [] } } } : { statusCode: 10204 } } });
  }
  if (u.host === 'vm.tiktok.com') {
    assert.equal(init.redirect, 'manual');
    return { ok: false, status: 301, headers: { get: () => answer.short[u.pathname.replaceAll('/', '')] ?? null }, text: async () => '' };
  }
  if (u.host === 'www.tiktok.com' && u.pathname === '/api-live/user/room/') {
    const nick = u.searchParams.get('uniqueId');
    const on = answer.live[nick];
    return json({ statusCode: 0, message: '', data: { user: { uniqueId: nick }, liveRoom: on ? { status: 2, title: on.title, startTime: at(on.since) / 1000, coverUrl: '' } : { status: 4 } } });
  }
  if (u.host === 'www.youtube.com' && u.pathname === '/@tworcaa') return { ok: true, status: 200, headers: { get: () => 'text/html' }, text: async () => `<link rel="canonical" href="https://www.youtube.com/channel/${YT}">` };
  if (u.host === 'www.youtube.com' && u.pathname === '/feeds/videos.xml') {
    assert.equal(u.searchParams.get('channel_id'), YT);
    return { ok: true, status: 200, headers: { get: () => 'application/xml' }, text: async () => answer.feed, json: async () => null };
  }
  if (u.host === 'www.youtube.com' && u.pathname === '/oembed') {
    const film = answer.oembed[new URL(u.searchParams.get('url')).searchParams.get('v')];
    return film ? json({ title: film.title, author_url: `https://www.youtube.com/@${film.by}` }) : json('Bad Request', 400);
  }
  throw new Error(`unexpected address in the test: ${url}`);
}

let guild;
const ch = (key) => guild.channels.cache.get(db.channelId(guild.id, key));
const films = (user) => Object.values(db.guild(guild.id).media.films).filter((f) => !user || f.user === user);
const card = (film) => { const m = ch('serverLogs').messageList.find((x) => x.id === film.logMessageId); return JSON.stringify(m.body ?? m); };
const client = () => ({ guilds: { cache: new Map([[guild.id, guild]]) } });
function post(authorId, content, when = NOW) {
  const m = new FakeMessage(ch('mediaVideos'), { content }, authorId);
  m.member = guild.members.cache.get(authorId) ?? null;
  m.createdTimestamp = when;
  m.reactions = { cache: new Map() };
  m.react = async (e) => { m.reactions.cache.set(e, { users: { remove: async () => m.reactions.cache.delete(e) } }); };
  ch('mediaVideos').messageList.push(m);
  return m;
}

test.before(async () => {
  delete process.env.YOUTUBE_API_KEY;
  guild = new FakeGuild({ ownerId: '1' });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  const role = db.roleId(guild.id, 'media');
  guild.addMember(A, [role]);
  guild.addMember(B, [role]);
  watch.setFetch(fakeFetch);
  streamers.setFetch(fakeFetch);
});
test.after(() => {
  watch.setFetch(null);
  streamers.setFetch(null);
});
test.beforeEach(() => {
  watch._reset();
  streamers._reset();
  asked.length = 0;
  Object.assign(answer, { embed: {}, video: {}, short: {}, feed: null, oembed: {}, live: {}, refuse: null });
  const m = (db.guild(guild.id).media ??= {});
  Object.assign(m, { creators: {}, films: {}, paid: {}, watch: {} });
  media.saveCreator(guild.id, { discord: A, mc: 'TworcaA', accounts: { tiktok: '@TworcaA', youtube: '@TworcaA' } }, { now: at('2026-12-10T12:00:00Z') });
  ch('mediaVideos').messageList.length = 0;
});

test('what counts as „about us”: the hashtag, our account, the name – not any hammer', () => {
  assert.deepEqual(watch.marksOf('Gram na tym #HammerClient @hammerlauncherclient'), { tag: true, at: true, ours: true });
  assert.deepEqual(watch.marksOf('#hammerlauncher jest spoko'), { tag: true, at: false, ours: true });
  assert.deepEqual(watch.marksOf('Najlepszy Hammer Launcher'), { tag: false, at: false, ours: true });
  assert.deepEqual(watch.marksOf('mój #hammer i #hammerclientfake'), { tag: false, at: false, ours: false });
});

test('TikTok: a new film with the hashtag is added by itself – the post, the card with „to jego film”, once; the rest of the account is left alone', async () => {
  const good = number('2026-12-29T15:00:00Z', 7);
  answer.embed.tworcaa = [
    [good, 'Ten client daje aurę 🔥 #hammerclient @hammerlauncherclient'],
    [number('2026-12-28T15:00:00Z'), 'Mój kot'],
    [number('2026-12-01T15:00:00Z'), 'Stary film #hammerclient'], // from before they were on the list
  ];
  const turn = watch.next(guild, NOW);
  assert.deepEqual([turn.platform, turn.nick], ['tiktok', 'tworcaa']);
  const added = await watch.look(guild, turn, NOW);
  assert.equal(added.length, 1);
  const [film] = films(A);
  assert.deepEqual([film.link, film.month, film.at, film.status, film.auto], [`tiktok.com/@tworcaa/video/${good}`, '2026-12', at('2026-12-29T15:00:00Z'), 'pending', true]);
  const [sent] = ch('mediaVideos').messageList;
  assert.match(sent.content ?? sent.body.content, new RegExp(`📹 <@${A}> – nowy film na TikToku:\\nhttps://www\\.tiktok\\.com/@tworcaa/video/${good}\\n-# Znalazł go bot, linku nie trzeba wklejać`));
  assert.deepEqual((sent.body ?? sent).allowedMentions, { parse: [] }, 'nobody is pinged');
  assert.equal(film.messageId, sent.id);
  assert.match(card(film), /To jego film – jest na koncie TikTok \*\*@tworcaa\*\*/);
  assert.match(card(film), /W opisie jest #hammerclient i @hammerlauncherclient/);
  assert.match(card(film), /Film znalazł bot/);

  // half an hour later: nothing twice; the creator who pastes it anyway sees where it stands
  assert.equal(watch.next(guild, NOW + 60_000).platform, 'youtube', 'the other account first');
  assert.equal((await watch.look(guild, turn, NOW + watch.EVERY_MS)).length, 0);
  const pasted = post(A, `https://www.tiktok.com/@tworcaa/video/${good}?is_from_webapp=1`);
  assert.deepEqual(await media.onMessage(pasted), []);
  assert.deepEqual([...pasted.reactions.cache.keys()], ['⏳']);
  // the team decides as always, and a post taken away by the team does not come back
  await media.decide(guild, film.id, 'ok', { by: TEAM });
  assert.equal(media.countOf(guild.id, '2026-12', A), 1);
  await media.onDelete({ id: sent.id, guild });
  assert.equal((await watch.look(guild, turn, NOW + 2 * watch.EVERY_MS)).length, 0);
});

test('a small, private or wrong TikTok account shows nothing – the panel says so; a refusal rests, and nothing is lost', async () => {
  const turn = watch.next(guild, NOW);
  const creator = () => media.creatorOf(guild.id, A);
  answer.embed.tworcaa = [];
  await watch.look(guild, turn, NOW);
  assert.equal(watch.stateOf(guild.id, creator()).tiktok.state, 'empty');
  answer.embed.tworcaa = 'private';
  await watch.look(guild, turn, NOW);
  assert.equal(watch.stateOf(guild.id, creator()).tiktok.state, 'private');
  delete answer.embed.tworcaa;
  await watch.look(guild, turn, NOW);
  assert.equal(watch.stateOf(guild.id, creator()).tiktok.state, 'missing');
  answer.refuse = () => ({ ok: false, status: 429, headers: { get: () => 'text/plain' }, text: async () => 'ratelimit triggered' });
  await watch.look(guild, turn, NOW + watch.EVERY_MS);
  const later = NOW + 2 * watch.EVERY_MS;
  assert.match(db.guild(guild.id).media.watch[A].tiktok.refused, /429/);
  await watch.look(guild, turn, later);
  assert.equal(watch.next(guild, later + 1000).platform, 'youtube', 'TikTok is left alone');
  assert.equal(watch.next(guild, later + watch.EVERY_MS).platform, 'youtube');
});

test('YouTube: the channel is found once, its feed is read – Shorts too, the hashtag may stand in the description', async () => {
  const entry = (id, title, words, when, short) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><link rel="alternate" href="https://www.youtube.com/${short ? `shorts/${id}` : `watch?v=${id}`}"/><published>${when}</published><media:group><media:description>${words}</media:description></media:group></entry>`;
  answer.feed = `<feed>${entry('aaaaaaaaaaa', 'Jaki client? &amp; dlaczego', 'Gram na #hammerclient @hammerlauncherclient', '2026-12-29T10:00:00+00:00', true)}${entry('bbbbbbbbbbb', 'Vlog', 'nic', '2026-12-28T10:00:00+00:00')}</feed>`;
  const turn = { creator: media.creatorOf(guild.id, A), platform: 'youtube', nick: 'tworcaa' };
  const [film] = await watch.look(guild, turn, NOW);
  assert.deepEqual([film.link, film.title], ['youtube.com/shorts/aaaaaaaaaaa', 'Jaki client? & dlaczego']);
  assert.match(card(film), /jest na koncie YouTube \*\*@tworcaa\*\*/);
  await watch.look(guild, turn, NOW + watch.EVERY_MS);
  assert.equal(asked.filter((x) => x === 'www.youtube.com/@tworcaa').length, 1, 'the channel number is remembered');
  // the same film pasted another way is the same film
  assert.deepEqual(await media.onMessage(post(A, 'https://youtu.be/aaaaaaaaaaa')), []);
});

test('a pasted link is read: the short one is followed, whose it is and what is missing stands on the card; somebody else\'s film is named', async () => {
  const mine = number('2026-12-29T15:00:00Z', 11);
  const theirs = number('2026-12-29T16:00:00Z', 12);
  answer.short.ZMabc = `https://www.tiktok.com/@tworcaa/video/${mine}?_t=1`;
  answer.video[mine] = { by: 'TworcaA', desc: 'Klatki jak marzenie', extra: [{ hashtagName: 'hammerclient' }] };
  answer.video[theirs] = { by: 'ktosinny', desc: '#hammerclient @hammerlauncherclient' };
  await media.onMessage(post(A, `https://vm.tiktok.com/ZMabc/ https://www.tiktok.com/@tworcaa/video/${theirs}`));
  const [a, b] = films(A);
  assert.match(card(a), /Z tego linku nie widać konta/);
  assert.equal(watch.unread(guild, NOW).id, a.id);
  assert.equal(await watch.verify(guild, a, NOW), true);
  assert.equal(a.link, `tiktok.com/@tworcaa/video/${mine}`);
  assert.match(card(a), /To jego film – jest na koncie TikTok \*\*@tworcaa\*\*/);
  assert.match(card(a), /W opisie nie ma @hammerlauncherclient/);
  await watch.verify(guild, b, NOW);
  assert.match(card(b), /Ten film jest z konta \*\*@ktosinny\*\*, a w panelu TikTok \*\*@tworcaa\*\* – to może nie być jego film/, 'a nick typed into the link fools nobody');
  assert.equal(watch.unread(guild, NOW), null);

  // the bot had found the film before the short link was followed: it counts once
  answer.short.ZMdef = `https://www.tiktok.com/@tworcaa/video/${mine}`;
  await media.onMessage(post(A, 'https://vm.tiktok.com/ZMdef/'));
  const again = films(A).at(-1);
  await watch.verify(guild, again, NOW);
  assert.equal(again.status, 'gone');
  assert.match(card(again), /To ten sam film, który jest już na liście – liczy się raz/);

  // YouTube says whose film it is, never what the description holds
  answer.oembed.ccccccccccc = { by: 'TworcaA', title: 'Mój film' };
  await media.onMessage(post(A, 'https://www.youtube.com/watch?v=ccccccccccc'));
  const yt = films(A).at(-1);
  await watch.verify(guild, yt, NOW);
  assert.match(card(yt), /To jego film/);
  assert.equal(/Oznaczenie/.test(card(yt)), false);
});

test('a link nobody can read is tried a few times, then left to the team; only TikTok\'s own hosts are followed', async () => {
  answer.short.ZMzzz = 'https://example.com/@tworcaa/video/123';
  await media.onMessage(post(A, 'https://vm.tiktok.com/ZMzzz/'));
  const [film] = films(A);
  for (let i = 0; i < watch.TRIES; i += 1) assert.equal(await watch.verify(guild, film, NOW), false);
  assert.equal(watch.unread(guild, NOW), null);
  assert.equal(film.status, 'pending');
  assert.ok(!asked.some((x) => x.startsWith('example.com')));
  for (const bad of ['http://vm.tiktok.com/x', 'https://vm.tiktok.com:8080/x', 'https://tiktok.com.evil.pl/x', 'nic']) assert.equal(await watch.follow(bad), null, bad);
});

test('a stream that names us counts by itself, one stream once – also over midnight; another one does not', async () => {
  answer.live.tworcaa = { title: 'Gramy na #hammerclient', since: '2026-12-30T17:00:00Z' };
  const [film] = await watch.streams(guild, NOW);
  assert.deepEqual([film.link, media.kindOf(film.link)], ['tiktok.com/@tworcaa/live', 'stream']);
  assert.match(ch('mediaVideos').messageList[0].content ?? ch('mediaVideos').messageList[0].body.content, /– stream na TikToku:/);
  assert.equal((await watch.streams(guild, NOW + 5 * 60_000)).length, 0);
  assert.equal((await watch.streams(guild, at('2026-12-31T00:30:00Z'))).length, 0, 'the same stream after midnight');
  answer.live.tworcaa = { title: 'Pogaduchy', since: '2026-12-31T17:00:00Z' };
  assert.equal((await watch.streams(guild, at('2026-12-31T18:00:00Z'))).length, 0);
});

test('the timer: a pasted film first, then one account at a time; who lost the role is not looked at; a paid month takes nothing in', async () => {
  answer.embed.tworcaa = [[number('2026-12-29T15:00:00Z', 7), '#hammerclient']];
  answer.feed = '<feed></feed>';
  const id = number('2026-12-29T18:00:00Z', 21);
  answer.video[id] = { by: 'tworcaa', desc: '#hammerclient @hammerlauncherclient' };
  await media.onMessage(post(A, `https://www.tiktok.com/@tworcaa/video/${id}`));
  await watch.tick(client(), { now: NOW });
  assert.ok(films(A)[0].checkedAt, 'the pasted one');
  await watch.tick(client(), { now: NOW + 60_000 });
  await watch.tick(client(), { now: NOW + 120_000 });
  assert.equal(films(A).length, 2);
  assert.equal(watch.stateOf(guild.id, media.creatorOf(guild.id, A)).youtube.state, 'ok');
  assert.equal(watch.next(guild, NOW + 180_000), null, 'both were just looked at');
  media.saveCreator(guild.id, { discord: '200000000000000777', accounts: { tiktok: 'bezrangi' } }, { now: NOW });
  guild.addMember('200000000000000777', []);
  assert.equal(watch.next(guild, NOW + 180_000), null);
  db.guild(guild.id).media.paid['2026-12'] = { done: true, at: NOW, sent: {}, reminded: {}, closed: [] };
  answer.embed.tworcaa.push([number('2026-12-30T10:00:00Z', 33), '#hammerclient']);
  assert.equal((await watch.look(guild, { creator: media.creatorOf(guild.id, A), platform: 'tiktok', nick: 'tworcaa' }, at('2027-01-05T10:00:00Z'))).length, 0);
});
