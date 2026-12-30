'use strict';

// 🎥 Streamer – the add-on to a partnership with Discord: the partner's Twitch / YouTube / Kick / TikTok, a post on the
// partner's channel when a stream starts and the post deleted when it ends. The platforms are faked (nothing leaves the
// computer); the Discord server is the fake one.
process.env.HS_TEST_PROFILE = 'launcher';

const { db } = require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { textOf } = require('./helpers/fakeInteraction');
const streamers = require('../src/features/streamers');

const KEYS = { TWITCH_CLIENT_ID: 'twitch-id', TWITCH_CLIENT_SECRET: 'twitch-secret', YOUTUBE_API_KEY: 'yt-key', KICK_CLIENT_ID: 'kick-id', KICK_CLIENT_SECRET: 'kick-secret' };
const setKeys = (keys = KEYS) => {
  for (const k of Object.keys(KEYS)) delete process.env[k];
  Object.assign(process.env, keys);
};
const YT_ID = 'UCabcdefghijklmnopqrstuv'; // 24 characters: UC + 22

/** What the platforms answer now – the test changes it between rounds. */
const live = { twitch: new Set(), kick: new Set(), youtube: new Set(), tiktok: new Set() };
let tiktokSays = null; // what TikTok answers instead of a proper answer
const calls = [];
let refuseTwitchToken = 0;
const feedErrors = {}; // YouTube channel id → the status its feed answers with instead
const json = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body) });
const xml = (body) => ({ ok: true, status: 200, headers: { get: () => 'application/atom+xml' }, text: async () => body, json: async () => null });

async function fakeFetch(url, init = {}) {
  const u = new URL(url);
  calls.push(`${u.host}${u.pathname}`);
  if (u.host === 'id.twitch.tv') return json({ access_token: `tw-${calls.length}`, expires_in: 3600 });
  if (u.host === 'id.kick.com') return json({ access_token: 'kick-token', expires_in: 3600 });
  if (u.host === 'api.twitch.tv') {
    if (refuseTwitchToken > 0) {
      refuseTwitchToken -= 1;
      return json({ message: 'Invalid OAuth token' }, 401);
    }
    assert.equal(init.headers['client-id'], 'twitch-id');
    const data = u.searchParams.getAll('user_login').filter((l) => live.twitch.has(l)).map((l) => ({ user_login: l, type: 'live', title: 'Budujemy zamek!', game_name: 'Minecraft', started_at: '2026-12-09T18:00:00Z', thumbnail_url: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${l}-{width}x{height}.jpg` }));
    return json({ data });
  }
  if (u.host === 'api.kick.com') {
    const data = u.searchParams.getAll('slug').map((s) => ({ slug: s, stream_title: 'Kick live', category: { name: 'Minecraft' }, stream: { is_live: live.kick.has(s), start_time: '2026-12-09T18:00:00Z', thumbnail: null } }));
    return json({ data });
  }
  if (u.host === 'www.googleapis.com' && u.pathname.endsWith('/channels')) return json({ items: u.searchParams.get('forHandle') === '@krainalive' ? [{ id: YT_ID }] : [] });
  if (u.host === 'www.youtube.com' && u.pathname === '/feeds/videos.xml') {
    const broken = feedErrors[u.searchParams.get('channel_id')];
    if (broken) return json('', broken);
    assert.equal(u.searchParams.get('channel_id'), YT_ID);
    return xml('<feed><entry><yt:videoId>live1234567</yt:videoId></entry><entry><yt:videoId>old12345678</yt:videoId></entry></feed>');
  }
  if (u.host === 'www.googleapis.com' && u.pathname.endsWith('/videos')) {
    const items = u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { channelId: YT_ID, title: id === 'live1234567' ? 'Stream na YouTube' : 'Stary film', liveBroadcastContent: id === 'live1234567' && live.youtube.has(YT_ID) ? 'live' : 'none', thumbnails: { high: { url: 'https://i.ytimg.com/vi/live1234567/hqdefault.jpg' } } }, liveStreamingDetails: { actualStartTime: '2026-12-09T18:00:00Z' } }));
    return json({ items });
  }
  if (u.host === 'www.tiktok.com' && u.pathname === '/api-live/user/room/') {
    if (tiktokSays) return tiktokSays();
    const name = u.searchParams.get('uniqueId');
    if (name === 'nigdy') return json({ data: null, message: 'user_not_found', statusCode: 19881007 });
    const status = live.tiktok.has(name) ? 2 : 4; // as the real answers of 30 December 2026
    return json({ data: { user: { uniqueId: name, status }, liveRoom: { title: 'Budujemy na żywo', startTime: 1798225901, status, coverUrl: 'https://p16-common-sign.tiktokcdn-us.com/okladka.webp', squareCoverImg: '' } }, message: '', statusCode: 0 });
  }
  throw new Error(`unexpected address in the test: ${url}`);
}

let guild;
let channel;
test.before(async () => {
  streamers.setFetch(fakeFetch);
  guild = new FakeGuild();
  channel = await guild.channels.create({ name: 'kraina-craftu' });
});
test.after(() => streamers.setFetch(null));
test.beforeEach(() => {
  setKeys();
  streamers._reset();
  calls.length = 0;
  tiktokSays = null;
  for (const s of Object.values(live)) s.clear();
  channel.messageList = [];
});

function partner(names) {
  const p = { id: 'p1', name: 'Kraina Craftu', kind: 'discord', discord: { channelId: channel.id }, minecraft: null, streamer: streamers.carry(null, names).streamer };
  db.guild(guild.id).partners = [p];
  return p;
}
const posts = () => channel.messageList.map((m) => textOf(m.body));
const buttons = () => channel.messageList.flatMap((m) => JSON.stringify(m.body.components?.map((c) => c.toJSON?.() ?? c) ?? []).match(/"url":"[^"]+"/g) ?? []);

test('the panel fields: a link or a bare name for each platform – kept as the bare name; at least one; Polish errors', () => {
  assert.deepEqual(streamers.fieldsOf({ twitch: 'https://www.twitch.tv/KrainaLive/', youtube: 'https://youtube.com/@krainalive/streams', kick: 'kick.com/Kraina_Live', tiktok: 'https://www.tiktok.com/@kraina.craft/live' }), { twitch: 'krainalive', youtube: '@krainalive', kick: 'kraina_live', tiktok: 'kraina.craft' });
  assert.deepEqual(streamers.fieldsOf({ twitch: 'kraina', youtube: `https://www.youtube.com/channel/${YT_ID}` }), { twitch: 'kraina', youtube: YT_ID, kick: null, tiktok: null });
  assert.deepEqual(streamers.fieldsOf({ tiktok: '@kraina' }), { twitch: null, youtube: null, kick: null, tiktok: 'kraina' });
  assert.throws(() => streamers.fieldsOf({}), /Wpisz przynajmniej jeden kanał streamera: Twitch, YouTube, Kick albo TikTok\./);
  assert.throws(() => streamers.fieldsOf({ twitch: 'https://twitch.tv/a b' }), /Kanał na Twitchu wpisz jako link/);
  assert.throws(() => streamers.fieldsOf({ youtube: 'https://youtube.com/watch?v=abc' }), /Kanał na YouTubie wpisz jako link/);
  assert.throws(() => streamers.fieldsOf({ tiktok: 'https://example.com/x/y' }), /Konto na TikToku wpisz jako link/);
  // The channel addresses for the card and the page.
  assert.deepEqual(streamers.links({ twitch: 'kraina', youtube: '@krainalive', kick: null, tiktok: 'kraina' }).map((l) => l.url), ['https://www.twitch.tv/kraina', 'https://www.youtube.com/@krainalive', 'https://www.tiktok.com/@kraina']);
  assert.equal(streamers.channelUrl('youtube', YT_ID), `https://www.youtube.com/channel/${YT_ID}`);
});

test('a stream starts: one post on the partner\'s channel with the title, the game and „Oglądaj na Twitchu” – none while it goes on; deleted when it ends', async () => {
  const p = partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: null });
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 }, 'not live: nothing');
  assert.equal(channel.messageList.length, 0);

  live.twitch.add('krainalive');
  assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 });
  assert.equal(channel.messageList.length, 1);
  assert.match(posts()[0], /^## 🔴 Kraina Craftu jest teraz na żywo na Twitchu!\n> \*\*Budujemy zamek!\*\*\n-# 🎮 Minecraft/);
  assert.match(posts()[0], /ta wiadomość zniknie, gdy stream się skończy/);
  assert.ok(buttons().includes('"url":"https://www.twitch.tv/krainalive"'), 'a button to the stream');
  assert.match(JSON.stringify(channel.messageList[0].body.components.map((c) => c.toJSON())), /Oglądaj na Twitchu/);
  assert.deepEqual(streamers.liveNow(p.streamer), ['twitch']);

  // Still live: the same post, nothing new.
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
  assert.equal(channel.messageList.length, 1);

  // It ends: one round without it changes nothing (a hiccup), the second deletes the post.
  live.twitch.clear();
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
  assert.equal(channel.messageList.length, 1, 'one missed round keeps the post');
  assert.deepEqual(streamers.liveNow(p.streamer), [], 'but the page no longer says „na żywo”');
  live.twitch.add('krainalive');
  await streamers.round(guild);
  assert.equal(channel.messageList.length, 1, 'back again: the same post, no second one');
  assert.equal(p.streamer.live.twitch.missed, 0);
  live.twitch.clear();
  await streamers.round(guild);
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 1 });
  assert.equal(channel.messageList.length, 0, 'the channel is clean again');
  assert.deepEqual(p.streamer.live, {});
});

test('a streamer of our own (the kind „streamer”, a channel under 🎥 STREAMERZY and no Discord server of their own): the live post lands on their channel and goes when the stream ends', async () => {
  const own = await guild.channels.create({ name: 'streamik' });
  const p = {
    id: 's1',
    name: 'Streamik',
    kind: 'streamer',
    // What partners.js keeps for a streamer without a server: our channel and its card, nothing about an invite.
    discord: { invite: null, code: null, guildId: null, guildName: null, guildIcon: null, memberCount: null, channelId: own.id, messageId: '1', look: 2 },
    minecraft: null,
    streamer: streamers.carry(null, { twitch: 'streamik', youtube: null, kick: 'streamik', tiktok: null }).streamer,
  };
  // Next to a partner with the add-on: each one's post goes to its own channel.
  const addOn = partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: null });
  db.guild(guild.id).partners.push(p);
  live.twitch.add('streamik');
  assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 });
  assert.equal(channel.messageList.length, 0, 'nothing on the partner\'s channel');
  assert.equal(own.messageList.length, 1, 'on the streamer\'s own channel');
  assert.match(textOf(own.messageList[0].body), /^## 🔴 Streamik jest teraz na żywo na Twitchu!\n> \*\*Budujemy zamek!\*\*\n-# 🎮 Minecraft/);
  assert.ok(JSON.stringify(own.messageList[0].body.components.map((c) => c.toJSON())).includes('"url":"https://www.twitch.tv/streamik"'));
  assert.deepEqual(p.streamer.live.twitch.channelId, own.id);
  assert.deepEqual(streamers.liveNow(p.streamer), ['twitch']);
  assert.deepEqual(streamers.liveNow(addOn.streamer), []);
  // Both go live elsewhere too: one more post each, on the right channels.
  live.kick.add('streamik');
  live.twitch.add('krainalive');
  assert.deepEqual(await streamers.round(guild), { started: 2, ended: 0 });
  assert.deepEqual([own.messageList.length, channel.messageList.length], [2, 1]);
  // The streams end: after two rounds without them the streamer's channel is clean again.
  live.twitch.clear();
  live.kick.clear();
  await streamers.round(guild);
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 3 });
  assert.deepEqual([own.messageList.length, channel.messageList.length], [0, 0]);
  assert.deepEqual(p.streamer.live, {});
});

test('YouTube: the @handle is turned into the channel id once; a live among the newest videos is posted with its own link', async () => {
  const p = partner({ twitch: null, youtube: '@krainalive', kick: null, tiktok: null });
  live.youtube.add(YT_ID);
  assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 });
  assert.equal(p.streamer.youtubeId, YT_ID);
  assert.match(posts()[0], /^## 🔴 Kraina Craftu jest teraz na żywo na YouTubie!\n> \*\*Stream na YouTube\*\*/);
  assert.ok(buttons().includes('"url":"https://www.youtube.com/watch?v=live1234567"'));
  calls.length = 0;
  await streamers.round(guild);
  assert.ok(!calls.some((c) => c.endsWith('/youtube/v3/channels')), 'the handle is not looked up again');
  assert.equal(calls.filter((c) => c.endsWith('/youtube/v3/videos')).length, 1, 'one videos.list for everyone');
});

test('YouTube: one channel that was deleted, or whose feed fails, does not switch the others off', async () => {
  const GONE = `UC${'g'.repeat(22)}`;
  const names = (youtube) => streamers.carry(null, { twitch: null, youtube, kick: null, tiktok: null }).streamer;
  const place = { channelId: channel.id };
  const good = { id: 'p1', name: 'Kraina Craftu', kind: 'discord', discord: place, minecraft: null, streamer: names(YT_ID) };
  const gone = { id: 'p2', name: 'Skasowany', kind: 'discord', discord: place, minecraft: null, streamer: names(GONE) };
  db.guild(guild.id).partners = [gone, good];
  live.youtube.add(YT_ID);
  feedErrors[GONE] = 404;
  try {
    assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 }, 'the live of the channel that works is posted');
    // A feed that only fails for the moment says nothing: a live post of that channel stays until YouTube answers.
    gone.streamer.live = { youtube: { channelId: channel.id, messageId: '999', missed: 0 } };
    feedErrors[GONE] = 500;
    for (let i = 0; i < streamers.MISSED_TO_END + 1; i += 1) await streamers.round(guild);
    assert.equal(gone.streamer.live.youtube?.missed, 0);
    // The channel does not exist any more: not live – its post goes like after any stream.
    feedErrors[GONE] = 404;
    for (let i = 0; i < streamers.MISSED_TO_END; i += 1) await streamers.round(guild);
    assert.equal(gone.streamer.live.youtube, undefined);
    assert.ok(good.streamer.live.youtube, 'the other one is still live');
    // No feed opens at all (YouTube is down): nothing changes.
    feedErrors[GONE] = 503;
    feedErrors[YT_ID] = 503;
    for (let i = 0; i < streamers.MISSED_TO_END + 1; i += 1) await streamers.round(guild);
    assert.equal(good.streamer.live.youtube.missed, 0);
  } finally {
    for (const id of Object.keys(feedErrors)) delete feedErrors[id];
  }
});

test('Kick and Twitch at once – one post each; the TikTok that is not on gets none', async () => {
  partner({ twitch: 'krainalive', youtube: null, kick: 'krainalive', tiktok: 'kraina' });
  live.twitch.add('krainalive');
  live.kick.add('krainalive');
  assert.deepEqual(await streamers.round(guild), { started: 2, ended: 0 });
  assert.equal(posts().filter((t) => /na Kicku!/.test(t)).length, 1);
  assert.equal(posts().filter((t) => /na Twitchu!/.test(t)).length, 1);
  assert.equal(calls.filter((c) => /tiktok/.test(c)).length, 1, 'asked once');
});

test('TikTok (the owner, 30 December): by the name alone, no key – a post while the live is on, gone after it', async () => {
  setKeys({});
  const p = partner({ twitch: null, youtube: null, kick: null, tiktok: 'kraina' });
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 }, 'the last live is over');
  live.tiktok.add('kraina');
  assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 });
  const card = JSON.stringify(channel.messageList[0].components ?? channel.messageList[0]);
  assert.match(card, /jest teraz na żywo na TikToku!/);
  assert.match(card, /Budujemy na żywo/);
  assert.match(card, /https:\/\/www\.tiktok\.com\/@kraina\/live/);
  assert.equal(p.streamer.live.tiktok.since, 1798225901000);
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 }, 'once');
  live.tiktok.clear();
  await streamers.round(guild);
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 1 });
  assert.equal(channel.messageList.length, 0);
  // an account that never went live is no error
  partner({ twitch: null, youtube: null, kick: null, tiktok: 'nigdy' });
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
  assert.equal(streamers.status().tiktok.trouble, undefined);
});

test('TikTok refuses: nothing is posted or deleted on a guess, the bot rests, the panel says so; a live nobody can confirm for an hour goes', async () => {
  const p = partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: 'kraina' });
  live.tiktok.add('kraina');
  const start = Date.now();
  await streamers.round(guild, start);
  assert.ok(p.streamer.live.tiktok);
  live.twitch.add('krainalive');
  for (const says of [() => json('', 403), () => ({ ok: true, status: 200, headers: { get: () => 'text/html' }, json: async () => { throw new Error('no JSON'); }, text: async () => '<html>' }), () => json({ statusCode: 10201, message: 'blocked', data: {} })]) {
    streamers._reset();
    tiktokSays = says;
    await streamers.round(guild, start + 60_000);
    assert.ok(p.streamer.live.tiktok, 'the post stays');
    assert.match(streamers.status().tiktok.trouble.message, /HTTP 403|nie odpowiedział/);
  }
  assert.ok(p.streamer.live.twitch, 'the other platforms go on');
  const asked = () => calls.filter((c) => /tiktok/.test(c)).length;
  const before = asked();
  await streamers.round(guild, start + 120_000);
  assert.equal(asked(), before, 'left alone for a while');
  await streamers.round(guild, start + 60_000 + streamers.TIKTOK_REST_MS);
  assert.equal(asked(), before + 1, 'then tried again');
  assert.deepEqual(await streamers.round(guild, start + streamers.STALE_MS + 1000), { started: 0, ended: 1 });
  assert.equal(p.streamer.live.tiktok, undefined);
  tiktokSays = null;
  await streamers.round(guild, start + 2 * streamers.STALE_MS);
  assert.ok(p.streamer.live.tiktok, 'back when TikTok answers again');
  assert.equal(streamers.status().tiktok.trouble, undefined);
});

test('many TikTok names take turns, a part each round – who was not asked keeps what is known', async () => {
  const names = Array.from({ length: streamers.TIKTOK_ROUND + 5 }, (_, i) => `tworca${i}`);
  db.guild(guild.id).partners = names.map((n, i) => ({ id: `p${i}`, name: n, kind: 'streamer', discord: { channelId: channel.id }, minecraft: null, streamer: streamers.carry(null, { twitch: null, youtube: null, kick: null, tiktok: n }).streamer }));
  live.tiktok.add(names.at(-1));
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
  assert.equal(calls.length, streamers.TIKTOK_ROUND);
  assert.deepEqual(await streamers.round(guild), { started: 1, ended: 0 });
});

test('without keys a platform is not asked – the panel says what is missing; keys taken out of .env take the live post away', async () => {
  partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: null });
  setKeys({});
  live.twitch.add('krainalive');
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
  assert.equal(calls.length, 0, 'nothing asked');
  const st = streamers.status();
  assert.deepEqual(st.twitch, { label: 'Twitch', followed: false, keys: ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'], missing: ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'], possible: true });
  assert.deepEqual(st.tiktok, { label: 'TikTok', followed: true, keys: [], missing: [], possible: true });
  // A saved .env works without a restart.
  setKeys();
  assert.equal(streamers.status().twitch.followed, true);
  assert.equal((await streamers.round(guild)).started, 1);
  setKeys({ YOUTUBE_API_KEY: 'yt-key' });
  assert.deepEqual(await streamers.round(guild), { started: 0, ended: 1 });
  assert.equal(channel.messageList.length, 0);
});

test('a platform that fails changes nothing that round; a refused token is fetched again once', async () => {
  const p = partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: null });
  live.twitch.add('krainalive');
  refuseTwitchToken = 1;
  assert.equal((await streamers.round(guild)).started, 1, 'the 401 got a new token and went on');
  assert.equal(calls.filter((c) => c === 'id.twitch.tv/oauth2/token').length, 2);
  // Twitch down: the post stays and the miss is not counted.
  streamers.setFetch(async () => {
    throw new Error('ECONNRESET');
  });
  const warn = console.warn;
  const said = [];
  console.warn = (...a) => said.push(a.join(' '));
  try {
    assert.deepEqual(await streamers.round(guild), { started: 0, ended: 0 });
    await streamers.round(guild);
  } finally {
    console.warn = warn;
    streamers.setFetch(fakeFetch);
  }
  assert.equal(channel.messageList.length, 1);
  assert.equal(p.streamer.live.twitch.missed, 0);
  assert.equal(said.length, 1, 'said once, not every round');
  assert.match(said[0], /🎥 Streamerzy: nie udało się sprawdzić, kto ma live na Twitchu/);
});

test('a post deleted by hand, or the channel gone: the bot does not choke – the stream\'s end just clears the state', async () => {
  const p = partner({ twitch: 'krainalive', youtube: null, kick: null, tiktok: null });
  live.twitch.add('krainalive');
  await streamers.round(guild);
  await channel.messageList[0].delete();
  live.twitch.clear();
  await streamers.round(guild);
  assert.equal((await streamers.round(guild)).ended, 1);
  assert.deepEqual(p.streamer.live, {});
});

test('changing the names in the panel: the live post of a channel that changed goes, the others stay; taking the add-on off drops all', async () => {
  const before = { twitch: 'krainalive', youtube: '@krainalive', kick: null, tiktok: null, youtubeId: YT_ID, youtubeFor: '@krainalive', live: { twitch: { channelId: '1', messageId: '2' }, youtube: { channelId: '1', messageId: '3' } } };
  const same = streamers.carry(before, { twitch: 'krainalive', youtube: '@innykanal', kick: null, tiktok: null });
  assert.deepEqual(Object.keys(same.streamer.live), ['twitch']);
  assert.deepEqual(same.dropped, [{ channelId: '1', messageId: '3' }]);
  assert.equal(same.streamer.youtubeId, null, 'a new handle is looked up again');
  const kept = streamers.carry(before, { twitch: 'krainalive', youtube: '@krainalive', kick: null, tiktok: null });
  assert.equal(kept.streamer.youtubeId, YT_ID);
  assert.deepEqual(kept.dropped, []);
  const off = streamers.carry(before, null);
  assert.equal(off.streamer, null);
  assert.equal(off.dropped.length, 2);
});
