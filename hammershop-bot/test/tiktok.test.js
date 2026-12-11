'use strict';

// Hammer AI's „TikTok” tab (src/web/tiktok.js): the owner connects the official account (Login Kit), puts videos in the
// queue (Claude Code too – drafts only, over its own token), and publishes each one himself with TikTok's publish form –
// nothing chosen for him, checked against what TikTok allows the account – now, at a time he picks, or as a draft to the
// TikTok app's inbox. The token never reaches the page. TikTok's API is a fake here.
process.env.HS_TEST_PROFILE = 'launcher';

const realFetch = global.fetch;
const { db } = require('./helpers/setup');
global.fetch = realFetch;

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FakeGuild } = require('./helpers/fakeDiscord');
const { startFakes, useFakes } = require('./helpers/webFakes');
const { buildServer } = require('../src/builder/executor');
const { env } = require('../src/env');
const website = require('../src/features/website');
const webStore = require('../src/web/store');
const webAuth = require('../src/web/discord');
const tiktok = require('../src/web/tiktok');
const { createWebServer } = require('../src/web/server');

const OWNER = { id: '1', username: 'szef', global_name: 'Szef', avatar: null };
const ADMIN = { id: '300000000000000801', username: 'devka', global_name: 'Devka', avatar: null };
const TOKEN = 'y'.repeat(40);
const UPLOAD = 'https://open-upload.tiktokapis.com/video/?upload_id=1&upload_token=abc';

let fakes;
let site;
let base;
const sids = {};

test.before(async () => {
  fakes = await startFakes();
  const guild = new FakeGuild({ ownerId: OWNER.id });
  await buildServer({ guild, mode: 'add', invokerId: guild.ownerId });
  guild.addMember(ADMIN.id, [db.roleId(guild.id, 'member'), db.roleId(guild.id, 'developer')]);
  website._setClient(guild.client);
  webAuth.setClientId('123');
  webStore.load();
  site = createWebServer({
    catalog: website.catalog, info: () => ({ invite: 'https://discord.gg/hammerlauncher' }), onLogin: website.onLogin, isMember: website.isMember, currency: () => 'eur',
    level: website.panelLevel, announce: website.announce, log: website.panelLog,
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  site.unref();
  base = `http://127.0.0.1:${site.address().port}`;
  fakes.state.siteBase = base;
  useFakes(env, fakes.base, base);
  for (const [name, user] of Object.entries({ owner: OWNER, admin: ADMIN })) sids[name] = await signIn(user);
});
test.after(() => {
  tiktok._reset();
  site?.close();
  fakes?.server.close();
  for (const k of ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'AGENT_INBOX_TOKEN']) delete process.env[k];
});

let ip = 0;
const cookieOf = (res, name) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0].trim()).find((c) => c.startsWith(`${name}=`)) ?? '';
async function signIn(user) {
  fakes.state.user = user;
  const start = await fetch(`${base}/api/shop/auth/start?next=agent`, { redirect: 'manual' });
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const jar = [cookieOf(start, 'hs_oauth'), cookieOf(start, 'hs_next')].filter(Boolean).join('; ');
  const back = await fetch(`${base}/api/shop/auth/callback?code=good&state=${state}`, { headers: { cookie: jar }, redirect: 'manual' });
  return cookieOf(back, 'hs_sid');
}
async function call(method, pathname, { who = 'owner', body, raw, origin = base, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    redirect: 'manual',
    headers: {
      'x-forwarded-for': `10.88.${Math.floor(++ip / 250)}.${ip % 250}`,
      ...(who && { cookie: sids[who] }),
      ...(origin && method !== 'GET' && { origin }),
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    ...(raw !== undefined && { body: raw }),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, body: parsed, text, headers: res.headers };
}
const page = (method, route, opts) => call(method, `/api/agent/${route}`, opts);
const claude = (method, route, opts = {}, token = TOKEN) => call(method, `/api/agent/${route}`, { ...opts, who: null, origin: null, headers: token ? { 'x-agent-token': token } : {} });

/** A tiny MP4: ftyp, moov → mvhd (the length), mdat. */
function mp4(seconds = 12, pad = 2000, brand = 'isom') {
  const box = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16);
  return Buffer.concat([box('ftyp', Buffer.concat([Buffer.from(brand, 'latin1'), Buffer.alloc(4), Buffer.from('isomiso2mp41')])), box('moov', box('mvhd', mvhd)), box('mdat', Buffer.alloc(pad, 7))]);
}

/* ── the fake TikTok ── */
const tt = { calls: [], status: 'PROCESSING_UPLOAD', failReason: null, initError: null, creator: {}, accessN: 0 };
function ok(data) {
  return new Response(JSON.stringify({ data, error: { code: 'ok', message: '', log_id: 'l1' } }), { status: 200, headers: { 'content-type': 'application/json' } });
}
function fakeTikTok(url, init = {}) {
  const u = new URL(String(url));
  const call = { url: String(url), path: u.pathname, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body };
  tt.calls.push(call);
  const auth = String(call.headers.authorization ?? '');
  if (u.pathname === '/v2/oauth/token/') {
    const form = new URLSearchParams(String(init.body));
    call.form = form;
    if (form.get('client_secret') !== 'sekret-sandbox') return new Response(JSON.stringify({ error: 'invalid_client', error_description: 'bad client' }), { status: 400 });
    if (form.get('grant_type') === 'authorization_code' && form.get('code') !== 'dobry-kod') return new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'bad code' }), { status: 400 });
    tt.accessN += 1;
    return new Response(JSON.stringify({ access_token: `act.tajny-token-${tt.accessN}`, expires_in: 86400, open_id: 'open-123', refresh_token: 'rft.tajny-odswiezajacy', refresh_expires_in: 31536000, scope: 'user.info.basic,video.publish,video.upload', token_type: 'Bearer' }), { status: 200 });
  }
  if (u.pathname === '/v2/oauth/revoke/') return new Response('{}', { status: 200 });
  if (u.hostname === 'open-upload.tiktokapis.com') return new Response('', { status: 201 });
  if (!auth.startsWith('Bearer act.tajny-token-')) return new Response(JSON.stringify({ error: { code: 'access_token_invalid', message: 'bad token' } }), { status: 401 });
  if (u.pathname === '/v2/user/info/') return ok({ user: { open_id: 'open-123', display_name: 'Hammer Launcher', avatar_url: 'https://p16-sign.tiktokcdn.com/avatar.jpg' } });
  if (u.pathname === '/v2/post/publish/creator_info/query/') {
    return ok({ creator_avatar_url: 'https://p16-sign.tiktokcdn.com/avatar.jpg', creator_username: 'hammerlauncher', creator_nickname: 'Hammer Launcher', privacy_level_options: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'], comment_disabled: false, duet_disabled: true, stitch_disabled: false, max_video_post_duration_sec: 600, ...tt.creator });
  }
  if (u.pathname === '/v2/post/publish/video/init/' || u.pathname === '/v2/post/publish/inbox/video/init/') {
    call.json = JSON.parse(init.body);
    if (tt.initError) return new Response(JSON.stringify({ data: {}, error: { code: tt.initError, message: 'nope' } }), { status: 403 });
    return ok({ publish_id: `v_pub_file~v2.${tt.calls.length}`, upload_url: UPLOAD });
  }
  if (u.pathname === '/v2/post/publish/status/fetch/') {
    call.json = JSON.parse(init.body);
    return ok({ status: tt.status, fail_reason: tt.failReason, publicaly_available_post_id: tt.status === 'PUBLISH_COMPLETE' ? [7445566778899] : [], uploaded_bytes: 1 });
  }
  return new Response('{}', { status: 404 });
}
const callsTo = (p) => tt.calls.filter((c) => c.path === p);

function fresh({ keys = true } = {}) {
  tiktok._reset();
  tiktok.setFetch(async (url, init) => fakeTikTok(url, init));
  Object.assign(tt, { calls: [], status: 'PROCESSING_UPLOAD', failReason: null, initError: null, creator: {}, accessN: 0 });
  if (keys) {
    process.env.TIKTOK_CLIENT_KEY = 'aw-klucz-sandbox';
    process.env.TIKTOK_CLIENT_SECRET = 'sekret-sandbox';
  } else {
    delete process.env.TIKTOK_CLIENT_KEY;
    delete process.env.TIKTOK_CLIENT_SECRET;
  }
  process.env.AGENT_INBOX_TOKEN = TOKEN;
}
/** Connect the account the way the page does: /connect → TikTok → /callback. */
async function connect() {
  const go = await page('GET', 'tiktok/connect');
  assert.equal(go.status, 302);
  const to = new URL(go.headers.get('location'));
  const back = await page('GET', `tiktok/callback?code=dobry-kod&scopes=user.info.basic%2Cvideo.publish%2Cvideo.upload&state=${encodeURIComponent(to.searchParams.get('state'))}`);
  assert.equal(back.status, 302);
  assert.equal(back.headers.get('location'), '/agent?tiktok=connected#tiktok');
}
/** A video in the queue: the post, then its file in pieces of `piece` bytes. */
async function queued({ caption = 'Hammer Launcher już jest! #minecraft', seconds = 12, piece = 1000, file = mp4(seconds) } = {}) {
  const made = await page('POST', 'tiktok/posts', { body: { caption, name: 'film.mp4' } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.post.id;
  let last = null;
  for (let at = 0; at < file.length; at += piece) {
    last = await page('PUT', `tiktok/posts/${id}/video?offset=${at}&total=${file.length}`, { raw: file.subarray(at, at + piece), headers: { 'content-type': 'application/octet-stream' } });
    assert.equal(last.status, 200, JSON.stringify(last.body));
  }
  assert.equal(last.body.done, true);
  return { id, file };
}
const SELF = { mode: 'direct', privacy: 'SELF_ONLY', comment: false, duet: false, stitch: false, disclose: false, aigc: false };

test('without the app keys: nothing to connect, and the page says what to put in .env', async () => {
  fresh({ keys: false });
  const r = await page('GET', 'tiktok');
  assert.equal(r.status, 200);
  assert.equal(r.body.ready, false);
  assert.equal(r.body.redirect, `${base}/api/agent/tiktok/callback`);
  assert.deepEqual(r.body.scopes, ['user.info.basic', 'video.publish', 'video.upload']);
  const go = await page('GET', 'tiktok/connect');
  assert.equal(go.status, 302);
  assert.match(decodeURIComponent(go.headers.get('location')), /^\/agent\?tiktok=error&message=Brak TIKTOK_CLIENT_KEY/);
  assert.equal(tt.calls.length, 0);
});

test('only the owner: admins, strangers and other sites are turned away; Claude Code needs its token', async () => {
  fresh();
  assert.equal((await page('GET', 'tiktok', { who: null })).status, 401);
  assert.equal((await page('GET', 'tiktok', { who: 'admin' })).status, 403);
  assert.equal((await page('GET', 'tiktok/connect', { who: 'admin' })).status, 403);
  assert.equal((await page('POST', 'tiktok/posts', { body: { caption: 'x' }, origin: 'https://evil.example' })).status, 403);
  assert.equal((await page('POST', 'tiktok/disconnect', { origin: null })).status, 403, 'a change needs the page as its origin');
  assert.equal((await claude('GET', 'tiktok/drafts', {}, null)).status, 401);
  assert.equal((await claude('GET', 'tiktok/drafts', {}, 'z'.repeat(40))).status, 401);
  delete process.env.AGENT_INBOX_TOKEN;
  assert.equal((await claude('GET', 'tiktok/drafts')).status, 404, 'no token set – no door');
});

test('connecting: TikTok’s sign-in with our keys and scopes, the state checked, the token kept on the server only', async () => {
  fresh();
  const go = await page('GET', 'tiktok/connect');
  assert.equal(go.status, 302);
  const to = new URL(go.headers.get('location'));
  assert.equal(to.origin + to.pathname, 'https://www.tiktok.com/v2/auth/authorize/');
  assert.equal(to.searchParams.get('client_key'), 'aw-klucz-sandbox');
  assert.equal(to.searchParams.get('response_type'), 'code');
  assert.equal(to.searchParams.get('scope'), 'user.info.basic,video.publish,video.upload');
  assert.equal(to.searchParams.get('redirect_uri'), `${base}/api/agent/tiktok/callback`);
  assert.ok(to.searchParams.get('state').length >= 20);
  assert.equal(to.searchParams.get('client_secret'), null, 'the secret never leaves the server');

  // a forged / stale state is refused (and the real one is used up by that attempt)
  const forged = await page('GET', 'tiktok/callback?code=dobry-kod&state=podrobiony');
  assert.equal(forged.status, 302);
  assert.match(decodeURIComponent(forged.headers.get('location')), /tiktok=error&message=To łączenie wygasło/);
  const late = await page('GET', `tiktok/callback?code=dobry-kod&state=${encodeURIComponent(to.searchParams.get('state'))}`);
  assert.match(decodeURIComponent(late.headers.get('location')), /tiktok=error/);
  assert.equal(callsTo('/v2/oauth/token/').length, 0);
  // the owner cancelled on TikTok
  await page('GET', 'tiktok/connect');
  const denied = await page('GET', 'tiktok/callback?error=access_denied&error_description=user+cancelled&state=x');
  assert.match(decodeURIComponent(denied.headers.get('location')), /Połączenie anulowane w TikToku/);

  await connect();
  const exchange = callsTo('/v2/oauth/token/').at(-1).form;
  assert.equal(exchange.get('grant_type'), 'authorization_code');
  assert.equal(exchange.get('code'), 'dobry-kod');
  assert.equal(exchange.get('redirect_uri'), `${base}/api/agent/tiktok/callback`);

  const r = await page('GET', 'tiktok');
  assert.equal(r.body.account.name, 'Hammer Launcher');
  assert.equal(r.body.account.username, 'hammerlauncher');
  assert.equal(r.body.account.avatar, 'https://p16-sign.tiktokcdn.com/avatar.jpg');
  assert.deepEqual(r.body.account.missing, []);
  assert.deepEqual(r.body.creator.privacy, ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY']);
  assert.equal(r.body.creator.duetOff, true);
  assert.equal(r.body.creator.maxSeconds, 600);
  assert.doesNotMatch(r.text, /tajny|rft\.|act\.|sekret/, 'no token, no secret on the page');
  const file = path.join(db.dataDir, 'tiktok.json');
  assert.match(fs.readFileSync(file, 'utf8'), /act\.tajny-token-1/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

test('a video in the queue: sent in pieces, resumed where the server is, checked to be MP4 / MOV, previewed with Range', async () => {
  fresh();
  const file = mp4(31.5, 2500);
  const made = await page('POST', 'tiktok/posts', { body: { caption: '  Premiera dziś o 20:00!  ', name: 'premiera.mp4' } });
  const id = made.body.post.id;
  assert.match(id, /^t_[0-9a-f]{10}$/);
  assert.equal(made.body.post.state, 'upload');
  assert.equal(made.body.post.caption, 'Premiera dziś o 20:00!');
  const put = (at, end, total = file.length) => page('PUT', `tiktok/posts/${id}/video?offset=${at}&total=${total}`, { raw: file.subarray(at, end), headers: { 'content-type': 'application/octet-stream' } });
  assert.deepEqual((await put(0, 1000)).body, { offset: 1000, done: false });
  const skipped = await put(2000, 3000);
  assert.equal(skipped.status, 409);
  assert.equal(skipped.body.offset, 1000, 'the page resumes from here');
  assert.equal((await put(1000, 2000)).body.offset, 2000);
  const done = await put(2000, file.length);
  assert.equal(done.status, 200);
  assert.equal(done.body.done, true);
  assert.equal(done.body.post.state, 'draft');
  assert.equal(done.body.post.seconds, 31.5);
  assert.equal(done.body.post.size, file.length);
  assert.equal((await put(0, 10)).status, 409, 'it has its file');

  const whole = await page('GET', `tiktok/posts/${id}/video`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'video/mp4');
  const part = await fetch(`${base}/api/agent/tiktok/posts/${id}/video`, { headers: { cookie: sids.owner, range: 'bytes=4-11' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 4-11/${file.length}`);
  assert.equal(Buffer.from(await part.arrayBuffer()).toString('latin1'), 'ftypisom');
  assert.equal((await page('GET', `tiktok/posts/${id}/video`, { who: 'admin' })).status, 403);

  // not a video
  const bad = await page('POST', 'tiktok/posts', { body: { caption: 'x' } });
  const junk = Buffer.from('to nie jest film, tylko tekst udający film.mp4');
  const r = await page('PUT', `tiktok/posts/${bad.body.post.id}/video?offset=0&total=${junk.length}`, { raw: junk, headers: { 'content-type': 'application/octet-stream' } });
  assert.equal(r.status, 415);
  // a MOV keeps its type
  const mov = await queued({ file: mp4(5, 100, 'qt  ') });
  assert.equal((await page('GET', `tiktok/posts/${mov.id}/video`)).headers.get('content-type'), 'video/quicktime');
  // too long a caption
  assert.equal((await page('POST', 'tiktok/posts', { body: { caption: 'x'.repeat(2201) } })).status, 400);
});

test('the publish form is checked against TikTok: who can watch must be picked from its list, branded content is never „Tylko ja”', async () => {
  fresh();
  await connect();
  const { id } = await queued();
  const publish = (body) => page('POST', `tiktok/posts/${id}/publish`, { body });
  assert.match((await publish({})).body.error, /opublikować od razu czy wysłać jako szkic/);
  assert.match((await publish({ mode: 'direct' })).body.error, /kto może oglądać/, 'no default privacy');
  assert.match((await publish({ ...SELF, privacy: 'FOLLOWER_OF_CREATOR' })).body.error, /nie pozwala teraz na to ustawienie/);
  assert.match((await publish({ ...SELF, disclose: true })).body.error, /promujesz swoją markę, czy to treść sponsorowana/);
  assert.match((await publish({ ...SELF, disclose: true, branded: true })).body.error, /Treści sponsorowanej nie można ustawić jako „Tylko ja”/);
  assert.match((await publish({ ...SELF, at: Date.now() - 3_600_000 })).body.error, /Ta godzina już minęła/);
  assert.match((await publish({ ...SELF, at: Date.now() + 90 * 86_400_000 })).body.error, /najwyżej 60 dni/);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0, 'nothing went to TikTok');
  // the account allows 10 s only
  tt.creator = { max_video_post_duration_sec: 10 };
  assert.match((await publish(SELF)).body.error, /trwa 12 s, a to konto może publikować najwyżej 10 s/);
});

test('publishing now (Direct Post): the form’s choices go to TikTok as they are, the file follows, then TikTok’s status', async () => {
  fresh();
  await connect();
  const { id, file } = await queued({ caption: 'Hammer Launcher już jest! #minecraft #hammerlauncher' });
  const r = await page('POST', `tiktok/posts/${id}/publish`, { body: { mode: 'direct', privacy: 'PUBLIC_TO_EVERYONE', comment: true, duet: true, stitch: false, disclose: true, yourBrand: true, branded: false, aigc: true, caption: 'Hammer Launcher już jest! #minecraft' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.post.state, 'sending');
  await tiktok._settle();

  const init = callsTo('/v2/post/publish/video/init/');
  assert.equal(init.length, 1);
  assert.deepEqual(init[0].json.post_info, {
    title: 'Hammer Launcher już jest! #minecraft',
    privacy_level: 'PUBLIC_TO_EVERYONE',
    disable_comment: false,
    disable_duet: true, // switched off in the account's settings – asked for, still off
    disable_stitch: true,
    brand_content_toggle: false,
    brand_organic_toggle: true,
    is_aigc: true,
  });
  assert.deepEqual(init[0].json.source_info, { source: 'FILE_UPLOAD', video_size: file.length, chunk_size: file.length, total_chunk_count: 1 });
  const puts = tt.calls.filter((c) => c.url === UPLOAD);
  assert.equal(puts.length, 1);
  assert.equal(puts[0].method, 'PUT');
  assert.equal(puts[0].headers['content-range'], `bytes 0-${file.length - 1}/${file.length}`);
  assert.equal(puts[0].headers['content-type'], 'video/mp4');
  assert.ok(Buffer.from(puts[0].body).equals(file), 'the whole file, byte for byte');

  let list = (await page('GET', 'tiktok?light=1')).body;
  assert.equal(list.creator, null, 'the polling does not ask TikTok about the account');
  let post = list.posts.find((p) => p.id === id);
  assert.equal(post.state, 'processing');
  assert.equal(post.caption, 'Hammer Launcher już jest! #minecraft');
  assert.equal(post.settings.privacy, 'PUBLIC_TO_EVERYONE');
  assert.equal(post.settings.duet, false);
  assert.equal(post.editable, false);
  assert.equal((await page('PATCH', `tiktok/posts/${id}`, { body: { caption: 'x' } })).status, 409);
  assert.equal((await page('DELETE', `tiktok/posts/${id}`)).status, 409, 'not while TikTok works on it');

  tt.status = 'PUBLISH_COMPLETE';
  list = (await page('POST', 'tiktok/refresh')).body;
  post = list.posts.find((p) => p.id === id);
  assert.equal(post.state, 'published');
  assert.deepEqual(post.postIds, ['7445566778899']);
  assert.equal(callsTo('/v2/post/publish/status/fetch/').at(-1).json.publish_id, tiktok._state().posts.find((p) => p.id === id).publishId);
  assert.match(tiktok._state().posts.find((p) => p.id === id).publishId, /^v_pub_file~v2\./);
  assert.equal((await page('POST', `tiktok/posts/${id}/publish`, { body: SELF })).status, 409, 'once only');
  assert.equal((await page('DELETE', `tiktok/posts/${id}`)).status, 200, 'off the list – it stays on TikTok');
});

test('a draft to the TikTok app (video.upload): the inbox init, no post settings, then „W skrzynce aplikacji TikTok”', async () => {
  fresh();
  await connect();
  const { id } = await queued();
  const r = await page('POST', `tiktok/posts/${id}/publish`, { body: { mode: 'inbox' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await tiktok._settle();
  const init = callsTo('/v2/post/publish/inbox/video/init/');
  assert.equal(init.length, 1);
  assert.equal(init[0].json.post_info, undefined);
  assert.equal(init[0].json.source_info.source, 'FILE_UPLOAD');
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0);
  tt.status = 'SEND_TO_USER_INBOX';
  const post = (await page('POST', 'tiktok/refresh')).body.posts.find((p) => p.id === id);
  assert.equal(post.state, 'inbox');
  assert.equal(post.stateLabel, 'W skrzynce aplikacji TikTok');
});

test('planned: kept until its time, the timer sends it then; cancelled or edited before', async () => {
  fresh();
  await connect();
  const { id } = await queued();
  const at = Date.now() + 3 * 3_600_000;
  const r = await page('POST', `tiktok/posts/${id}/publish`, { body: { ...SELF, at } });
  assert.equal(r.body.post.state, 'scheduled');
  assert.equal(r.body.post.at, at);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0);

  assert.equal((await page('PATCH', `tiktok/posts/${id}`, { body: { caption: 'Nowy opis', at: at + 60_000 } })).body.post.caption, 'Nowy opis');
  await tiktok.tick(Date.now());
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0, 'not yet');
  await tiktok.tick(at + 60_000 - 90_000);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0, 'a minute and a half early – not yet');
  await tiktok.tick(at + 60_000 - 45_000);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 1, 'its time came');
  assert.equal(callsTo('/v2/post/publish/video/init/')[0].json.post_info.title, 'Nowy opis');
  assert.equal(tiktok._state().posts.find((p) => p.id === id).state, 'processing');

  const second = await queued();
  await page('POST', `tiktok/posts/${second.id}/publish`, { body: { ...SELF, at } });
  const back = await page('POST', `tiktok/posts/${second.id}/cancel`);
  assert.equal(back.body.post.state, 'draft');
  assert.equal(back.body.post.at, null);
  await tiktok.tick(at + 61_000);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 1, 'the cancelled one stays');
});

test('TikTok says no: its reason in Polish, the post failed and can be tried again', async () => {
  fresh();
  await connect();
  const { id } = await queued();
  tt.initError = 'spam_risk_too_many_posts';
  await page('POST', `tiktok/posts/${id}/publish`, { body: SELF });
  await tiktok._settle();
  let post = tiktok._state().posts.find((p) => p.id === id);
  assert.equal(post.state, 'failed');
  assert.match(post.error, /za dużo publikacji/);
  tt.initError = null;
  tt.status = 'FAILED';
  tt.failReason = 'duration_check_failed';
  await page('POST', `tiktok/posts/${id}/publish`, { body: SELF });
  await tiktok._settle();
  post = tiktok._state().posts.find((p) => p.id === id);
  assert.equal(post.state, 'failed');
  assert.match(post.error, /za długi albo za krótki/);
});

test('Claude Code: drafts in the queue over its own token – it can never publish', async () => {
  fresh();
  await connect();
  assert.match((await claude('POST', 'tiktok/drafts', { body: { caption: 'x', coverMs: 'okładka' } })).body.error, /Okładka: podaj moment filmu/);
  const made = await claude('POST', 'tiktok/drafts', { body: { caption: 'Nowa aktualizacja launchera 🔥', note: 'Wersja 1.0.2 – szybszy start', coverMs: 0 } });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.post.id;
  assert.equal(made.body.post.source, 'claude');
  assert.equal(made.body.post.coverMs, 0, 'the film’s own cover frame');
  const file = mp4(8);
  const up = await claude('PUT', `tiktok/drafts/${id}/video?offset=0&total=${file.length}`, { raw: file });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.equal(up.body.post.state, 'draft');
  assert.equal((await claude('GET', 'tiktok/drafts')).body.posts[0].note, 'Wersja 1.0.2 – szybszy start');

  // what Claude Code cannot do
  assert.equal((await claude('POST', `tiktok/posts/${id}/publish`, { body: SELF })).status, 401);
  assert.equal((await claude('GET', 'tiktok')).status, 401);
  const mine = await page('POST', 'tiktok/posts', { body: { caption: 'właściciela' } });
  assert.equal((await claude('PUT', `tiktok/drafts/${mine.body.post.id}/video?offset=0&total=${file.length}`, { raw: file })).status, 403);
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 0);

  // the owner sees it and publishes it
  const owner = await page('GET', 'tiktok');
  assert.equal(owner.body.posts.find((p) => p.id === id).source, 'claude');
  assert.equal((await page('POST', `tiktok/posts/${id}/publish`, { body: SELF })).status, 200);
  await tiktok._settle();
  assert.equal(callsTo('/v2/post/publish/video/init/').length, 1);
  assert.equal(callsTo('/v2/post/publish/video/init/')[0].json.post_info.video_cover_timestamp_ms, 0, 'TikTok gets the cover frame');
});

test('the token is refreshed before it runs out; disconnecting revokes it', async () => {
  fresh();
  await connect();
  tiktok._state().token.accessExp = Date.now() + 60_000; // a minute left
  await tiktok.creatorInfo();
  const refresh = callsTo('/v2/oauth/token/').at(-1).form;
  assert.equal(refresh.get('grant_type'), 'refresh_token');
  assert.equal(refresh.get('refresh_token'), 'rft.tajny-odswiezajacy');
  assert.equal(tiktok._state().token.access, 'act.tajny-token-2');
  assert.match(String(callsTo('/v2/post/publish/creator_info/query/').at(-1).headers.authorization), /act\.tajny-token-2$/);

  const r = await page('POST', 'tiktok/disconnect');
  assert.equal(r.status, 200);
  assert.equal(r.body.account, null);
  const revoke = new URLSearchParams(String(callsTo('/v2/oauth/revoke/').at(-1).body));
  assert.equal(revoke.get('token'), 'act.tajny-token-2');
  assert.equal(tiktok._state().token, null);
  const { id } = await queued();
  assert.equal((await page('POST', `tiktok/posts/${id}/publish`, { body: SELF })).status, 409, 'not connected');
});

test('a restart in the middle of an upload: the video is marked failed, not stuck as „Wysyłam”', () => {
  fresh();
  const file = path.join(db.dataDir, 'tiktok.json');
  fs.writeFileSync(file, JSON.stringify({ posts: [{ id: 't_0123456789', state: 'sending', caption: 'x', source: 'owner', createdAt: 1 }] }));
  const posts = tiktok._state().posts; // (fresh() emptied the module's memory – this is its first read of the file)
  assert.equal(posts[0].state, 'failed');
  assert.match(posts[0].error, /restart bota/);
});

test('big files go to TikTok in chunks of 16 MB, the last one takes the rest', () => {
  const MB = 1024 * 1024;
  assert.deepEqual(tiktok.chunking(30 * MB), { chunk: 30 * MB, count: 1 });
  assert.deepEqual(tiktok.chunking(64 * MB), { chunk: 64 * MB, count: 1 });
  assert.deepEqual(tiktok.chunking(100 * MB), { chunk: 16 * MB, count: 6 });
  assert.deepEqual(tiktok.chunking(70 * MB), { chunk: 16 * MB, count: 4 });
});

test('the page: the TikTok tab is there, with its script', async () => {
  const html = await call('GET', '/agent', { who: null });
  assert.match(html.body, /data-deck="tiktok"/);
  assert.match(html.body, /id="deck-tiktok"/);
  assert.match(html.body, /<script src="\/assets\/(_v\/[0-9a-f]+\/)?agent-tiktok\.js"><\/script>/);
  const js = await call('GET', '/assets/agent-tiktok.js', { who: null });
  assert.equal(js.status, 200);
  assert.match(js.text, /Music Usage Confirmation|music-usage-confirmation/);
});

/** The day in Poland ('YYYY-MM-DD') and a Polish wall-clock time → ms – what the page computes. */
const WALL = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const wallOf = (ms) => Object.fromEntries(WALL.formatToParts(new Date(ms)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
const polishDay = (ms) => {
  const w = wallOf(ms);
  return `${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
};
function polishTime(day, hour, minute) {
  const [y, m, d] = day.split('-').map(Number);
  const target = Date.UTC(y, m - 1, d, hour, minute);
  let ms = target;
  for (let i = 0; i < 3; i++) {
    const w = wallOf(ms);
    ms = target - (Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - ms);
  }
  return ms;
}
test('Polish time: 20:00 in Poland is 19:00 UTC in winter and 18:00 UTC in summer', () => {
  assert.equal(new Date(polishTime('2026-12-07', 20, 0)).toISOString(), '2026-12-07T19:00:00.000Z');
  assert.equal(new Date(polishTime('2027-07-07', 20, 0)).toISOString(), '2027-07-07T18:00:00.000Z');
});

function playwright() {
  for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright', '/usr/lib/node_modules/playwright']) {
    try {
      return require(p);
    } catch {
      // next
    }
  }
  return null;
}
const pw = playwright();

test('the tab in a real browser: connected account shown, the publish form starts with nothing chosen and says what is missing – also on a phone', { skip: !pw && 'Playwright is not installed' }, async () => {
  fresh();
  require('../src/web/agentpanel').setFetch(async () => new Response('{}', { status: 404 })); // no GitHub / Mojang from the other tabs
  await connect();
  const { id } = await queued({ caption: 'Hammer Launcher już jest! Pobierz na hammerclient.com #minecraft' });
  // the premiere is over („Startujemy” clicked) – Hammer AI shows nothing about it any more
  webStore.setPremiere(true, OWNER.id);
  webStore.setPremiere(false, OWNER.id);
  const browser = await pw.chromium.launch(fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
  const shots = process.env.HS_SHOTS;
  try {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const w = viewport.width;
      const context = await browser.newContext({ viewport });
      await context.route(/^https:\/\/[^/]*tiktokcdn\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'assets', 'launcher-icon.png')) }));
      await context.addCookies([{ name: 'hs_sid', value: sids.owner.slice(sids.owner.indexOf('=') + 1), url: base }]);
      const tab = await context.newPage();
      const problems = [];
      tab.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
      tab.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
      await tab.goto(`${base}/agent?tiktok=connected#tiktok`);
      await tab.locator('#tt-account-name').waitFor({ timeout: 8000 }).catch(async (err) => {
        throw new Error(`${err.message}\n${problems.join('\n')}\naccount: ${await tab.locator('#tt-account-body').textContent()}\ngate: ${await tab.locator('#gate').textContent()}`);
      });
      assert.equal(await tab.locator('#tt-account-name').textContent(), 'Hammer Launcher');
      assert.equal(await tab.locator('#tt-badge').textContent(), 'połączone');
      assert.match(await tab.locator('#toasts').textContent(), /Połączono konto TikTok/);
      assert.equal(new URL(tab.url()).search, '', 'the ?tiktok= is gone from the address');
      await tab.locator('#strip .tile').first().waitFor();
      assert.doesNotMatch(await tab.locator('#strip').textContent(), /Premiera/, 'no premiere tile after the premiere');
      assert.equal(await tab.locator('#strip .tile').count(), 5);
      assert.equal(await tab.locator('#premiere-card').isHidden(), true);
      assert.equal(await tab.locator('#chip-premiere').isHidden(), true);
      const item = tab.locator(`#tt-post-${id}`);
      await item.waitFor();
      assert.match(await item.textContent(), /W kolejce/);
      await item.getByRole('button', { name: 'Publikuj…' }).click();
      const form = item.locator('form.tt-publish');
      await form.waitFor({ timeout: 8000 }).catch(async (err) => {
        throw new Error(`${err.message}\n${problems.join('\n')}\ntoasts: ${await tab.locator('#toasts').textContent()}`);
      });
      assert.match(await form.textContent(), /Publikujesz na koncie\s*Hammer Launcher \(@hammerlauncher\)/);
      // nothing chosen: no privacy, interactions off, Duet off for good (the account's setting), the button waits
      assert.equal(await form.locator('select[name="privacy"]').inputValue(), '');
      for (const name of ['Pozwól komentować', 'Pozwól na Duet', 'Pozwól na Stitch']) assert.equal(await form.getByLabel(name).isChecked(), false);
      assert.equal(await form.getByLabel('Pozwól na Duet').isDisabled(), true);
      assert.equal(await form.getByRole('button', { name: 'Publikuj', exact: true }).isDisabled(), true);
      assert.match(await form.locator('.tt-declare').textContent(), /Potwierdzenie korzystania z muzyki/);
      // the disclosure: nothing ticked → says so; branded content → „Tylko ja” unavailable, the Branded Content Policy appears
      await form.getByLabel(/Ujawnij treści komercyjne/).check();
      assert.match(await form.textContent(), /Zaznacz, czy film promuje Ciebie, kogoś innego, czy oba/);
      await form.getByLabel(/Treści sponsorowane/).check();
      assert.match(await form.locator('.tt-label-note').textContent(), /Płatna współpraca/);
      assert.equal(await form.locator('option[value="SELF_ONLY"]').evaluate((o) => o.disabled), true, '„Tylko ja” greyed out');
      assert.match(await form.locator('.tt-declare').textContent(), /Politykę treści markowych i Potwierdzenie korzystania z muzyki/);
      await form.getByLabel(/Treści sponsorowane/).uncheck();
      await form.getByLabel(/Twoja marka/).check();
      assert.match(await form.locator('.tt-label-note').textContent(), /Treść promocyjna/);
      await form.getByLabel(/Ujawnij treści komercyjne/).uncheck();
      await form.locator('select[name="privacy"]').selectOption('SELF_ONLY');
      await form.getByLabel('Pozwól komentować').check();
      assert.equal(await form.getByRole('button', { name: 'Publikuj', exact: true }).isDisabled(), false);
      // the inbox: the post settings go away (they are chosen in the TikTok app)
      await form.getByLabel(/Wyślij jako szkic do aplikacji TikTok/).check();
      assert.equal(await form.locator('.tt-direct').isHidden(), true);
      assert.equal(await form.getByRole('button', { name: 'Wyślij do aplikacji TikTok' }).isVisible(), true);
      await form.getByLabel(/Opublikuj na profilu/).check();
      if (shots) await tab.screenshot({ path: path.join(shots, `tiktok-form-${w}.png`), fullPage: true });
      const scroll = await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(scroll <= 1, `no sideways scrolling at ${w}px (${scroll})`);
      if (w === 1366) {
        await form.getByRole('button', { name: 'Publikuj', exact: true }).click();
        await item.locator('.badge', { hasText: /Wysyłam do TikToka|TikTok przetwarza/ }).waitFor();
        await tiktok._settle();
        const init = callsTo('/v2/post/publish/video/init/').at(-1).json.post_info;
        assert.equal(init.privacy_level, 'SELF_ONLY');
        assert.equal(init.disable_comment, false);
        assert.equal(init.disable_duet, true);
        assert.equal(init.disable_stitch, true);
        assert.equal(init.brand_organic_toggle, false);
        assert.equal(init.title, 'Hammer Launcher już jest! Pobierz na hammerclient.com #minecraft');
        tt.status = 'PUBLISH_COMPLETE';
        await item.getByRole('button', { name: 'Sprawdź teraz' }).click();
        await tab.locator(`#tt-post-${id} .badge`, { hasText: 'Opublikowany' }).waitFor();
        if (shots) await tab.screenshot({ path: path.join(shots, 'tiktok-published.png'), fullPage: true });
        // put it back for the phone round
        const post = tiktok._state().posts.find((p) => p.id === id);
        Object.assign(post, { state: 'draft', publishId: null, settings: null });
      } else {
        // planned: a quick pick sets the day and the hour (Polish time), the form says when and how long until then
        const tomorrow = polishDay(Date.now() + 86_400_000);
        await form.locator('select[name="privacy"]').selectOption('SELF_ONLY');
        await form.getByRole('button', { name: 'Jutro 20:00' }).click();
        assert.equal(await form.getByLabel(/Zaplanuj/).isChecked(), true);
        assert.equal(await form.locator('select[name="day"]').inputValue(), tomorrow);
        assert.equal(await form.locator('select[name="hour"]').inputValue(), '20');
        assert.match(await form.locator('.tt-when-note').textContent(), /^Film wyjdzie: jutro – \S+, \d+ \S+ o 20:00 \(za \d+ godz\./);
        // or any day and minute by hand
        await form.locator('select[name="minute"]').selectOption('35');
        assert.match(await form.locator('.tt-when-note').textContent(), /o 20:35/);
        await form.locator('select[name="minute"]').selectOption('0');
        if (shots) await tab.screenshot({ path: path.join(shots, 'tiktok-plan-390.png'), fullPage: true });
        await form.getByRole('button', { name: 'Zaplanuj na 20:00' }).click();
        await item.locator('.badge', { hasText: 'Zaplanowany' }).waitFor();
        const post = tiktok._state().posts.find((p) => p.id === id);
        assert.equal(post.state, 'scheduled');
        assert.equal(post.at, polishTime(tomorrow, 20, 0), 'tomorrow 20:00 in Poland, whatever the computer’s zone');
        assert.match(await item.textContent(), /Wyjdzie jutro – .+ o 20:00/);
        // „Zmień godzinę…” opens with the planned time
        await item.getByRole('button', { name: 'Zmień godzinę…' }).click();
        await item.locator('form.tt-publish select[name="hour"]').waitFor();
        assert.equal(await item.locator('form.tt-publish select[name="hour"]').inputValue(), '20');
        assert.equal(await item.locator('form.tt-publish select[name="day"]').inputValue(), tomorrow);
      }
      assert.deepEqual(problems, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
