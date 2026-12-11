'use strict';

/**
 * TikTok – Hammer AI's „TikTok” tab (Hammer Launcher's site only, owner only): our app in TikTok for Developers publishes
 * videos to the official Hammer Launcher TikTok account. The owner connects the account once (Login Kit), puts videos
 * in the queue (or Claude Code does – as drafts), and publishes each one himself: the TikTok publish form (who can watch,
 * comments / Duet / Stitch, the commercial-content disclosure, the AI label) with nothing chosen for him – TikTok's
 * Content Sharing Guidelines ask for exactly that – now or at a time he picks. Nothing is posted without his click.
 *
 *   .env: TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET (the app's keys – the Sandbox's while TikTok has not approved it);
 *         TIKTOK_AUDITED=1 once TikTok has approved the app (the page stops saying „Tylko ja” only); TIKTOK_MAX_MB (500).
 *   TikTok for Developers: Login Kit → Web → Redirect URI  <site>/api/agent/tiktok/callback;
 *                          Content Posting API (Direct Post on); scopes user.info.basic, video.publish, video.upload.
 *
 * Owner routes (/api/agent/tiktok…, signed in through Discord, src/web/agentpanel.js):
 *   GET    tiktok[?light=1]             → { ready, audited, redirect, account, creator, posts, limits } (light: no creator)
 *   GET    tiktok/connect               → 302 to TikTok's sign-in;   GET tiktok/callback ← TikTok sends the owner back
 *   POST   tiktok/disconnect            → the token revoked and forgotten
 *   POST   tiktok/posts                 { caption } → { post } – a new video in the queue (its file comes next)
 *   PUT    tiktok/posts/<id>/video?offset=&total=   the file, a piece at a time (the body is the bytes)
 *   GET    tiktok/posts/<id>/video      the file (the page's preview; Range works)
 *   PATCH  tiktok/posts/<id>            { caption?, at? } – while it is not being sent
 *   POST   tiktok/posts/<id>/publish    { mode: 'direct'|'inbox', privacy, comment, duet, stitch, disclose, yourBrand,
 *                                         branded, aigc, at? } → sent now, or at `at` (ms)
 *   POST   tiktok/posts/<id>/cancel     a planned post back to the queue;   DELETE tiktok/posts/<id>
 *   POST   tiktok/refresh               asks TikTok about the posts it is working on → the light overview
 * Claude Code's side (X-Agent-Token = AGENT_INBOX_TOKEN, src/web/agent.js) – drafts only, it can never publish:
 *   GET    tiktok/drafts                → { posts } (what happened to its drafts)
 *   POST   tiktok/drafts                { caption, note, coverMs? } → { post } (coverMs: the cover frame, ms into the film);   PUT tiktok/drafts/<id>/video?offset=&total=
 *
 * The video goes to TikTok from this server (FILE_UPLOAD – TikTok never fetches anything from the site), in pieces of
 * CHUNK bytes; then the server asks TikTok how far it is until it says published (or sent to the TikTok app's inbox, or
 * failed). TikTok's own API cannot edit or delete a published video – that is done in the TikTok app.
 *
 * The tokens live in data/tiktok.json (written to a temp file and renamed) and never leave the server: the page gets
 * the account's name and picture only. The videos are in data/tiktok/.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../lib/db');

const API = 'https://open.tiktokapis.com';
const AUTHORIZE = 'https://www.tiktok.com/v2/auth/authorize/';
const SCOPES = ['user.info.basic', 'video.publish', 'video.upload'];
const CAPTION = 2200;
const NOTE = 1000;
const MAX_POSTS = 60;
const MAX_MB = () => Math.max(10, Number(process.env.TIKTOK_MAX_MB) || 500);
const PIECE = 16 * 1024 * 1024; // the most one browser request may carry (Cloudflare takes up to 100 MB)
const CHUNK = 16 * 1024 * 1024; // TikTok: 5–64 MB a chunk, the last one up to 128 MB; a video ≤ 64 MB goes whole
const STATE_TTL = 10 * 60_000;
const TICK_MS = 15_000;
const LEAD_MS = 60_000; // a planned video starts its upload a minute early – TikTok needs a moment to process it
const WATCH_MS = 2 * 3_600_000; // asking TikTok how a post is going stops after this long
const PRIVACY = { PUBLIC_TO_EVERYONE: 'Wszyscy', MUTUAL_FOLLOW_FRIENDS: 'Znajomi (wzajemnie obserwujący)', FOLLOWER_OF_CREATOR: 'Obserwujący', SELF_ONLY: 'Tylko ja' };
const STATES = {
  upload: 'Czeka na plik',
  draft: 'W kolejce',
  scheduled: 'Zaplanowany',
  sending: 'Wysyłam do TikToka',
  processing: 'TikTok przetwarza',
  inbox: 'W skrzynce aplikacji TikTok',
  published: 'Opublikowany',
  failed: 'Nie udało się',
};
/** TikTok's error codes → what the owner should hear. */
const ERRORS = {
  spam_risk_too_many_posts: 'TikTok: dziś na tym koncie było już za dużo publikacji – spróbuj jutro.',
  spam_risk_too_many_pending_share: 'TikTok: w skrzynce czeka już 5 nieopublikowanych szkiców – opublikuj albo usuń któryś w aplikacji.',
  spam_risk_user_banned_from_posting: 'TikTok: to konto ma blokadę publikowania.',
  reached_active_user_cap: 'TikTok: aplikacja przed audytem może publikować z najwyżej 5 kont dziennie.',
  unaudited_client_can_only_post_to_private_accounts: 'TikTok: dopóki aplikacja nie przejdzie audytu, konto musi być prywatne, a film – „Tylko ja”.',
  privacy_level_option_mismatch: 'TikTok nie pozwala na to ustawienie „Kto może oglądać” – wybierz inne.',
  url_ownership_unverified: 'TikTok: domena nie jest zweryfikowana w aplikacji (URL properties).',
  access_token_invalid: 'TikTok nie przyjął połączenia – połącz konto jeszcze raz.',
  scope_not_authorized: 'TikTok: brak uprawnienia – połącz konto jeszcze raz i zaznacz wszystkie zgody.',
  scope_permission_missed: 'TikTok: aplikacja nie ma tego uprawnienia – sprawdź zakresy w TikTok for Developers.',
  rate_limit_exceeded: 'TikTok: za dużo zapytań – spróbuj za chwilę.',
  file_format_check_failed: 'TikTok nie przyjął pliku – wyślij MP4 albo MOV.',
  duration_check_failed: 'TikTok: film jest za długi albo za krótki dla tego konta.',
  frame_rate_check_failed: 'TikTok: nieobsługiwana liczba klatek – wyślij film 23–60 kl./s.',
  picture_size_check_failed: 'TikTok: zła rozdzielczość – film musi mieć co najmniej 360 px.',
};

const problem = (status, message) => Object.assign(new Error(message), { status });
const FILE = () => path.join(db.dataDir, 'tiktok.json');
const DIR = () => path.join(db.dataDir, 'tiktok');
let state = null;
let fetcher = null;
let timer = null;
let ticking = false;
const doFetch = (...a) => (fetcher ?? fetch)(...a);

function empty() {
  return { account: null, token: null, oauth: null, posts: [] };
}
function load() {
  if (state) return state;
  try {
    state = { ...empty(), ...JSON.parse(fs.readFileSync(FILE(), 'utf8')) };
    if (!Array.isArray(state.posts)) state.posts = [];
    // a fresh start: an upload that was running when the bot stopped is not running any more
    for (const p of state.posts.filter((x) => x.state === 'sending')) {
      p.state = 'failed';
      p.error = 'Wysyłanie przerwał restart bota – kliknij „Spróbuj ponownie…”.';
    }
  } catch {
    state = empty();
  }
  return state;
}
function save() {
  fs.mkdirSync(db.dataDir, { recursive: true });
  const tmp = `${FILE()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(load(), null, 2), { mode: 0o600 });
  fs.renameSync(tmp, FILE());
}

/* ── the app's keys and the account ── */
function keys(env = process.env) {
  const key = String(env.TIKTOK_CLIENT_KEY ?? '').trim();
  const secret = String(env.TIKTOK_CLIENT_SECRET ?? '').trim();
  return key && secret ? { key, secret } : null;
}
const ready = () => Boolean(keys());
const redirectUri = (site) => `${String(site || '').replace(/\/+$/, '')}/api/agent/tiktok/callback`;

/** The address TikTok's sign-in starts at; `state` ties the answer to this owner and these 10 minutes. */
function connectUrl(site, by, now = Date.now()) {
  const k = keys();
  if (!k) throw problem(409, 'Brak TIKTOK_CLIENT_KEY i TIKTOK_CLIENT_SECRET w .env bota – wpisz klucze aplikacji z TikTok for Developers (z Sandboxa) i zapisz plik; bot wczyta je sam w kilka sekund.');
  if (!site) throw problem(409, 'Ustaw PUBLIC_URL w .env – bez adresu strony TikTok nie odeśle Cię z powrotem.');
  const st = crypto.randomBytes(18).toString('base64url');
  load().oauth = { state: st, by, at: now };
  save();
  const q = new URLSearchParams({ client_key: k.key, response_type: 'code', scope: SCOPES.join(','), redirect_uri: redirectUri(site), state: st });
  return `${AUTHORIZE}?${q}`;
}

async function tiktokJson(res) {
  const data = await res.json().catch(() => ({}));
  return data ?? {};
}
function apiError(data, fallback = 'TikTok odpowiedział błędem.') {
  const code = data?.error?.code ?? data?.error ?? null;
  const known = code && ERRORS[code];
  const message = known || (data?.error?.message || data?.error_description ? `${fallback} (${data?.error?.message || data?.error_description})` : fallback);
  return Object.assign(problem(502, message), { code });
}

async function tokenCall(params) {
  const k = keys();
  const res = await doFetch(`${API}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'cache-control': 'no-cache' },
    body: new URLSearchParams({ client_key: k.key, client_secret: k.secret, ...params }).toString(),
  });
  const data = await tiktokJson(res);
  if (!res.ok || !data.access_token) throw apiError(data, 'TikTok nie wydał dostępu');
  return data;
}
function keepToken(data, now = Date.now()) {
  load().token = {
    access: data.access_token,
    accessExp: now + (Number(data.expires_in) || 86_400) * 1000,
    refresh: data.refresh_token ?? load().token?.refresh ?? null,
    refreshExp: data.refresh_expires_in ? now + Number(data.refresh_expires_in) * 1000 : (load().token?.refreshExp ?? null),
    scope: String(data.scope ?? ''),
    openId: data.open_id ?? load().token?.openId ?? null,
  };
}

/** TikTok sent the owner back: the code for a token, then who the account is. */
async function callback(params, by, site, now = Date.now()) {
  const s = load();
  const expected = s.oauth;
  s.oauth = null;
  save();
  if (params.get('error')) throw problem(400, params.get('error') === 'access_denied' ? 'Połączenie anulowane w TikToku.' : `TikTok: ${params.get('error_description') || params.get('error')}`);
  const st = params.get('state') ?? '';
  if (!expected || expected.by !== by || now - expected.at > STATE_TTL || !st || !crypto.timingSafeEqual(crypto.createHash('sha256').update(st).digest(), crypto.createHash('sha256').update(expected.state).digest())) {
    throw problem(400, 'To łączenie wygasło albo nie zaczęło się tutaj – kliknij „Połącz z TikTokiem” jeszcze raz.');
  }
  const code = params.get('code');
  if (!code) throw problem(400, 'TikTok nie przysłał kodu – spróbuj jeszcze raz.');
  const data = await tokenCall({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(site) });
  keepToken(data, now);
  const granted = String(data.scope ?? '').split(',').map((x) => x.trim());
  const missing = SCOPES.filter((x) => !granted.includes(x));
  let profile = {};
  try {
    profile = await userInfo();
  } catch {
    // the name comes from the creator info later
  }
  s.account = { openId: data.open_id ?? null, name: profile.display_name ?? null, avatar: profile.avatar_url ?? null, connectedAt: now, by, missing };
  save();
  return s.account;
}

/** A token that works now – refreshed when it is about to run out. */
async function accessToken(now = Date.now()) {
  const t = load().token;
  if (!t) throw problem(409, 'TikTok nie jest połączony – kliknij „Połącz z TikTokiem”.');
  if (t.accessExp - now > 5 * 60_000) return t.access;
  if (!t.refresh || (t.refreshExp && t.refreshExp < now)) throw problem(409, 'Połączenie z TikTokiem wygasło – połącz konto jeszcze raz.');
  const data = await tokenCall({ grant_type: 'refresh_token', refresh_token: t.refresh });
  keepToken(data, now);
  save();
  return load().token.access;
}

async function authed(method, route, body) {
  const token = await accessToken();
  const res = await doFetch(`${API}${route}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined && { 'content-type': 'application/json; charset=UTF-8' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const data = await tiktokJson(res);
  if (!res.ok || (data.error && data.error.code && data.error.code !== 'ok')) throw apiError(data);
  return data.data ?? {};
}
async function userInfo() {
  const d = await authed('GET', '/v2/user/info/?fields=open_id,avatar_url,display_name');
  return d.user ?? {};
}
/** What TikTok allows this account right now: who can watch, what is switched off, how long a video may be. */
async function creatorInfo() {
  const d = await authed('POST', '/v2/post/publish/creator_info/query/', {});
  return {
    username: d.creator_username ?? null,
    nickname: d.creator_nickname ?? null,
    avatar: d.creator_avatar_url ?? null,
    privacy: (Array.isArray(d.privacy_level_options) ? d.privacy_level_options : []).filter((p) => p in PRIVACY),
    commentOff: Boolean(d.comment_disabled),
    duetOff: Boolean(d.duet_disabled),
    stitchOff: Boolean(d.stitch_disabled),
    maxSeconds: Number(d.max_video_post_duration_sec) || null,
  };
}

async function disconnect() {
  const s = load();
  const k = keys();
  if (k && s.token?.access) {
    try {
      await doFetch(`${API}/v2/oauth/revoke/`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_key: k.key, client_secret: k.secret, token: s.token.access }).toString() });
    } catch {
      // forgotten here anyway
    }
  }
  s.token = null;
  s.account = null;
  save();
}

/* ── the queue ── */
const postOf = (id) => load().posts.find((p) => p.id === id) ?? null;
const fileOf = (p) => path.join(DIR(), `${p.id}${p.ext ?? '.mp4'}`);
const partOf = (p) => path.join(DIR(), `${p.id}.part`);
function needPost(id) {
  const p = postOf(String(id ?? ''));
  if (!p) throw problem(404, 'Nie ma takiego filmu w kolejce.');
  return p;
}
function cleanCaption(text) {
  const caption = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if ([...caption].length > CAPTION) throw problem(400, `Opis może mieć najwyżej ${CAPTION} znaków.`);
  return caption;
}
function view(p, now = Date.now()) {
  if (!p) return null;
  return {
    id: p.id,
    state: p.state,
    stateLabel: STATES[p.state] ?? p.state,
    caption: p.caption,
    note: p.note ?? null,
    coverMs: p.coverMs ?? null,
    source: p.source,
    size: p.size ?? null,
    seconds: p.seconds ?? null,
    name: p.name ?? null,
    createdAt: p.createdAt,
    at: p.at ?? null,
    settings: p.settings ?? null,
    error: p.error ?? null,
    publishedAt: p.publishedAt ?? null,
    postIds: p.postIds ?? [],
    video: p.state !== 'upload',
    editable: ['upload', 'draft', 'scheduled', 'failed'].includes(p.state),
    due: p.state === 'scheduled' && p.at ? Math.max(0, p.at - now) : null,
  };
}
/** The cover: the moment of the film (in ms) TikTok shows as its picture – null leaves it to TikTok. */
function coverOf(ms) {
  if (ms === undefined || ms === null || ms === '') return null;
  const n = Math.round(Number(ms));
  if (!Number.isFinite(n) || n < 0 || n > 10 * 60_000) throw problem(400, 'Okładka: podaj moment filmu w milisekundach.');
  return n;
}
function addPost({ caption, note, source, by, name, coverMs }, now = Date.now()) {
  const s = load();
  const open = s.posts.filter((p) => !['published', 'inbox'].includes(p.state));
  if (open.length >= MAX_POSTS) throw problem(409, `W kolejce jest już ${MAX_POSTS} filmów – opublikuj albo usuń któryś.`);
  const p = { id: `t_${crypto.randomBytes(5).toString('hex')}`, state: 'upload', caption: cleanCaption(caption), note: note ? String(note).slice(0, NOTE) : null, source: source === 'claude' ? 'claude' : 'owner', by: by ?? null, name: name ? String(name).slice(0, 120) : null, coverMs: coverOf(coverMs), createdAt: now };
  s.posts.unshift(p);
  // the oldest finished ones go first when the list grows
  const done = s.posts.filter((x) => ['published', 'inbox'].includes(x.state));
  for (const old of done.slice(20)) dropPost(old);
  save();
  return p;
}
function dropPost(p) {
  for (const f of [fileOf(p), partOf(p)]) {
    try {
      fs.rmSync(f, { force: true });
    } catch {
      // nothing to remove
    }
  }
  load().posts = load().posts.filter((x) => x.id !== p.id);
}

/** MP4 / MOV: the first box is „ftyp”; the length comes from moov → mvhd. → { ext, seconds | null } or null. */
function inspectVideo(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(16);
    const box = (at) => {
      if (at + 8 > size) return null;
      fs.readSync(fd, head, 0, 16, at);
      let len = head.readUInt32BE(0);
      const type = head.toString('latin1', 4, 8);
      let header = 8;
      if (len === 1) {
        len = Number(head.readBigUInt64BE(8));
        header = 16;
      } else if (len === 0) len = size - at;
      return len >= header ? { type, at, len, header } : null;
    };
    const first = box(0);
    if (!first || first.type !== 'ftyp') return null;
    fs.readSync(fd, head, 0, 4, 8);
    const brand = head.toString('latin1', 0, 4);
    const ext = brand === 'qt  ' ? '.mov' : '.mp4';
    let seconds = null;
    for (let at = 0, n = 0; at < size && n < 64; n++) {
      const b = box(at);
      if (!b) break;
      if (b.type === 'moov') {
        for (let inner = b.at + b.header, m = 0; inner < b.at + b.len && m < 256; m++) {
          const c = box(inner);
          if (!c) break;
          if (c.type === 'mvhd') {
            const body = Buffer.alloc(32);
            fs.readSync(fd, body, 0, 32, c.at + c.header);
            const v = body[0];
            const scale = v === 1 ? body.readUInt32BE(20) : body.readUInt32BE(12);
            const dur = v === 1 ? Number(body.readBigUInt64BE(24)) : body.readUInt32BE(16);
            if (scale > 0) seconds = Math.round((dur / scale) * 10) / 10;
            break;
          }
          inner += c.len;
        }
        break;
      }
      at += b.len;
    }
    return { ext, seconds };
  } finally {
    fs.closeSync(fd);
  }
}

/** One piece of a video (offset, total); the last one checks the file. → { offset, done } (409 with the server's offset). */
async function receive(req, id, offset, total) {
  const p = needPost(id);
  if (p.state !== 'upload') throw problem(409, 'Ten film ma już plik.');
  const max = MAX_MB() * 1024 * 1024;
  if (!Number.isSafeInteger(total) || total <= 0) throw problem(400, 'Podaj rozmiar pliku.');
  if (total > max) throw problem(413, `Film może mieć najwyżej ${MAX_MB()} MB.`);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= total) throw problem(400, 'Zły fragment pliku.');
  fs.mkdirSync(DIR(), { recursive: true });
  const part = partOf(p);
  const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (offset === 0 && have) fs.rmSync(part, { force: true });
  else if (offset !== have) throw Object.assign(problem(409, 'Wysyłanie poszło dalej albo się urwało – wznawiam od miejsca, w którym jest serwer.'), { offset: have });
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && (declared > PIECE || offset + declared > total)) throw problem(413, 'Za duży fragment pliku.');
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(part, { flags: 'a' });
    let got = 0;
    req.on('data', (c) => {
      got += c.length;
      if (got > PIECE || offset + got > total) {
        req.destroy();
        out.destroy();
        reject(problem(413, 'Za duży fragment pliku.'));
      }
    });
    req.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
    req.pipe(out);
  });
  const now = fs.statSync(part).size;
  if (now < total) return { offset: now, done: false };
  if (now !== total) {
    fs.rmSync(part, { force: true });
    throw problem(400, 'Plik dotarł niekompletny – wyślij go jeszcze raz.');
  }
  const info = inspectVideo(part);
  if (!info) {
    fs.rmSync(part, { force: true });
    throw problem(415, 'To nie jest film MP4 ani MOV.');
  }
  p.ext = info.ext;
  fs.renameSync(part, fileOf(p));
  p.size = total;
  p.seconds = info.seconds;
  p.state = 'draft';
  save();
  return { offset: total, done: true, post: view(p) };
}

function edit(id, body, now = Date.now()) {
  const p = needPost(id);
  if (!['upload', 'draft', 'scheduled', 'failed'].includes(p.state)) throw problem(409, 'Tego filmu nie można już zmienić tutaj – opublikowany film zmienisz w aplikacji TikTok.');
  if (body.caption !== undefined) p.caption = cleanCaption(body.caption);
  if (body.at !== undefined && p.state === 'scheduled') p.at = whenOf(body.at, now);
  save();
  return p;
}
function whenOf(at, now = Date.now()) {
  const t = Number(at);
  if (!Number.isFinite(t) || t < now - 60_000) throw problem(400, 'Ta godzina już minęła.');
  if (t > now + 60 * 86_400_000) throw problem(400, 'Zaplanuj najwyżej 60 dni naprzód.');
  return Math.round(t);
}

/** The owner's choices against what TikTok allows this account now – nothing chosen for him. */
function checkSettings(body, creator, post) {
  const mode = body.mode === 'inbox' ? 'inbox' : body.mode === 'direct' ? 'direct' : null;
  if (!mode) throw problem(400, 'Wybierz: opublikować od razu czy wysłać jako szkic do aplikacji TikTok.');
  const caption = body.caption !== undefined ? cleanCaption(body.caption) : post.caption;
  if (creator.maxSeconds && post.seconds && post.seconds > creator.maxSeconds) throw problem(400, `Ten film trwa ${Math.round(post.seconds)} s, a to konto może publikować najwyżej ${creator.maxSeconds} s.`);
  if (mode === 'inbox') return { mode, caption };
  const privacy = String(body.privacy ?? '');
  if (!privacy) throw problem(400, 'Wybierz, kto może oglądać film.');
  if (!creator.privacy.includes(privacy)) throw problem(400, 'TikTok nie pozwala teraz na to ustawienie „Kto może oglądać” – wybierz z listy.');
  const disclose = body.disclose === true;
  const yourBrand = disclose && body.yourBrand === true;
  const branded = disclose && body.branded === true;
  if (disclose && !yourBrand && !branded) throw problem(400, 'Zaznacz, czy promujesz swoją markę, czy to treść sponsorowana – albo wyłącz ujawnianie.');
  if (branded && privacy === 'SELF_ONLY') throw problem(400, 'Treści sponsorowanej nie można ustawić jako „Tylko ja”.');
  return {
    mode,
    caption,
    privacy,
    comment: !creator.commentOff && body.comment === true,
    duet: !creator.duetOff && body.duet === true,
    stitch: !creator.stitchOff && body.stitch === true,
    disclose,
    yourBrand,
    branded,
    aigc: body.aigc === true,
  };
}

/** The owner pressed „Publikuj” (or „Zaplanuj”): checked against TikTok now, then sent now or at `at`. */
async function publish(id, body, by, now = Date.now()) {
  const p = needPost(id);
  if (!['draft', 'scheduled', 'failed'].includes(p.state)) throw problem(409, p.state === 'upload' ? 'Najpierw wyślij plik filmu.' : 'Ten film jest już wysyłany albo opublikowany.');
  const wanted = body?.at !== undefined && body?.at !== null ? whenOf(body.at, now) : null; // a time that has passed is refused
  const creator = await creatorInfo();
  const settings = checkSettings(body ?? {}, creator, p);
  p.caption = settings.caption;
  delete settings.caption;
  p.settings = settings;
  p.consent = { by, at: now }; // the owner saw the form and pressed the button – TikTok's guidelines ask for that
  p.error = null;
  if (wanted && wanted > now + 60_000) {
    p.at = wanted;
    p.state = 'scheduled';
    save();
    return p;
  }
  p.at = null;
  p.state = 'sending'; // the upload runs on in the background – a big video takes longer than a page may wait
  save();
  track(send(p, now));
  return p;
}
/** Uploads running in the background (the tests wait for them with _settle). */
const inflight = new Set();
function track(promise) {
  const run = promise.catch((err) => console.warn(`[tiktok] ${err.message}`)).finally(() => inflight.delete(run));
  inflight.add(run);
  return run;
}
const _settle = () => Promise.all([...inflight]);
function cancel(id) {
  const p = needPost(id);
  if (p.state !== 'scheduled') throw problem(409, 'Ten film nie jest zaplanowany.');
  p.state = 'draft';
  p.at = null;
  save();
  return p;
}
function remove(id) {
  const p = needPost(id);
  if (['sending', 'processing'].includes(p.state)) throw problem(409, 'Ten film jest właśnie wysyłany do TikToka – poczekaj chwilę.');
  dropPost(p);
  save();
}

const chunking = (size) => {
  if (size <= 64 * 1024 * 1024) return { chunk: size, count: 1 };
  const count = Math.floor(size / CHUNK);
  return { chunk: CHUNK, count };
};

/** The upload itself: init (Direct Post or the inbox), the file in chunks, then TikTok works on it. */
async function send(p, now = Date.now()) {
  p.state = 'sending';
  p.sentAt = now;
  save();
  try {
    const creator = await creatorInfo();
    const s = p.settings;
    if (s.mode === 'direct' && !creator.privacy.includes(s.privacy)) throw problem(409, ERRORS.privacy_level_option_mismatch);
    const file = fileOf(p);
    const size = fs.statSync(file).size;
    const { chunk, count } = chunking(size);
    const source_info = { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: count };
    const init =
      s.mode === 'inbox'
        ? await authed('POST', '/v2/post/publish/inbox/video/init/', { source_info })
        : await authed('POST', '/v2/post/publish/video/init/', {
            post_info: {
              title: p.caption,
              privacy_level: s.privacy,
              disable_comment: !s.comment,
              disable_duet: !s.duet,
              disable_stitch: !s.stitch,
              brand_content_toggle: s.branded,
              brand_organic_toggle: s.yourBrand,
              is_aigc: s.aigc,
              ...(Number.isInteger(p.coverMs) && { video_cover_timestamp_ms: p.coverMs }), // the film's own cover frame
            },
            source_info,
          });
    if (!init.publish_id || !init.upload_url) throw problem(502, 'TikTok nie dał adresu do wysłania filmu.');
    p.publishId = init.publish_id;
    save();
    const fd = fs.openSync(file, 'r');
    try {
      for (let i = 0; i < count; i++) {
        const start = i * chunk;
        const end = i === count - 1 ? size - 1 : start + chunk - 1;
        const buf = Buffer.alloc(end - start + 1);
        fs.readSync(fd, buf, 0, buf.length, start);
        const res = await doFetch(init.upload_url, {
          method: 'PUT',
          headers: { 'content-type': p.ext === '.mov' ? 'video/quicktime' : 'video/mp4', 'content-range': `bytes ${start}-${end}/${size}` }, // (fetch sets Content-Length)
          body: buf,
        });
        if (!res.ok && res.status !== 206 && res.status !== 201) throw problem(502, `TikTok nie przyjął części filmu (${res.status}).`);
      }
    } finally {
      fs.closeSync(fd);
    }
    p.state = 'processing';
    save();
    await check(p).catch(() => null);
  } catch (err) {
    p.state = 'failed';
    p.error = err.message;
    save();
    throw err;
  }
}

/** How far TikTok is with a post. */
async function check(p, now = Date.now()) {
  if (!p.publishId) return p;
  const d = await authed('POST', '/v2/post/publish/status/fetch/', { publish_id: p.publishId });
  const st = String(d.status ?? '');
  if (st === 'PUBLISH_COMPLETE') {
    p.state = p.settings?.mode === 'inbox' ? 'inbox' : 'published';
    p.publishedAt = now;
    p.postIds = (d.publicaly_available_post_id ?? d.publicly_available_post_id ?? []).map(String);
  } else if (st === 'SEND_TO_USER_INBOX') {
    p.state = 'inbox';
    p.publishedAt = now;
  } else if (st === 'FAILED') {
    p.state = 'failed';
    p.error = ERRORS[d.fail_reason] ?? `TikTok: ${d.fail_reason || 'nie udało się'}`;
  } else if (now - (p.sentAt ?? now) > WATCH_MS) {
    p.state = 'failed';
    p.error = 'TikTok długo nie odpowiada, co z filmem – sprawdź w aplikacji TikTok.';
  }
  save();
  return p;
}

/** Every TICK_MS: planned posts whose time has come (a minute early – LEAD_MS) go out; posts TikTok is working on are checked. */
async function tick(now = Date.now()) {
  if (ticking || !ready()) return;
  ticking = true;
  try {
    for (const p of load().posts.filter((x) => x.state === 'scheduled' && x.at && x.at - LEAD_MS <= now)) {
      await track(send(p, now));
    }
    for (const p of load().posts.filter((x) => x.state === 'processing')) {
      await check(p, now).catch(() => null);
    }
  } finally {
    ticking = false;
  }
}
function start() {
  if (timer) return;
  timer = setInterval(() => tick().catch(() => null), TICK_MS);
  timer.unref?.();
}
function stop() {
  clearInterval(timer);
  timer = null;
}

/** GET tiktok: everything the tab shows – never a token. `light` (the page's polling) skips asking TikTok about the account. */
async function overview(site, { light = false } = {}) {
  const s = load();
  let creator = null;
  let creatorError = null;
  if (!light && ready() && s.token) {
    try {
      creator = await creatorInfo();
    } catch (err) {
      creatorError = err.message;
    }
  }
  return {
    ready: ready(),
    audited: /^(1|true|tak|yes)$/i.test(String(process.env.TIKTOK_AUDITED ?? '')), // until TikTok approves the app: private account, „Tylko ja”
    redirect: site ? redirectUri(site) : null,
    scopes: SCOPES,
    account: s.account ? { name: creator?.nickname ?? s.account.name, username: creator?.username ?? null, avatar: creator?.avatar ?? s.account.avatar, connectedAt: s.account.connectedAt, missing: s.account.missing ?? [] } : null,
    creator: creator ? { ...creator, privacyLabels: creator.privacy.map((x) => ({ id: x, label: PRIVACY[x] })) } : null,
    creatorError,
    posts: s.posts.map((p) => view(p)),
    limits: { caption: CAPTION, maxMb: MAX_MB(), piece: PIECE },
  };
}

/** The file for the page's preview, with Range. */
function serveVideo(req, res, id, headers) {
  const p = needPost(id);
  if (p.state === 'upload') throw problem(404, 'Ten film nie ma jeszcze pliku.');
  const file = fileOf(p);
  const size = fs.statSync(file).size;
  const type = p.ext === '.mov' ? 'video/quicktime' : 'video/mp4';
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  const base = { ...headers, 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' };
  if (range) {
    let start = range[1] === '' ? size - Number(range[2]) : Number(range[1]);
    let end = range[1] === '' || range[2] === '' ? size - 1 : Number(range[2]);
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      res.writeHead(416, { ...base, 'content-range': `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { ...base, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...base, 'content-length': size });
  return fs.createReadStream(file).pipe(res);
}

const pieceArgs = (url) => ({ offset: Number(url.searchParams.get('offset')), total: Number(url.searchParams.get('total')) });

/** /api/agent/tiktok… for the owner (agentpanel has checked who it is). */
async function ownerApi(req, res, url, route, h, user, log) {
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const site = h.publicUrl?.() || '';
  const ok = (body) => h.send(res, 200, body, { 'cache-control': 'no-store' });
  if (route === 'tiktok' && method === 'GET') return ok(await overview(site, { light: url.searchParams.get('light') === '1' }));
  if (route === 'tiktok/connect' && method === 'GET') {
    try {
      return h.send(res, 302, '', { location: connectUrl(site, user.id), 'cache-control': 'no-store' });
    } catch (err) {
      return h.send(res, 302, '', { location: `/agent?tiktok=error&message=${encodeURIComponent(err.message)}#tiktok`, 'cache-control': 'no-store' });
    }
  }
  if (route === 'tiktok/callback' && method === 'GET') {
    try {
      const account = await callback(url.searchParams, user.id, site);
      await log(`🎵 Hammer AI: połączono konto TikTok${account.name ? ` **${account.name}**` : ''}`);
      return h.send(res, 302, '', { location: '/agent?tiktok=connected#tiktok', 'cache-control': 'no-store' });
    } catch (err) {
      return h.send(res, 302, '', { location: `/agent?tiktok=error&message=${encodeURIComponent(err.status ? err.message : 'Nie udało się połączyć z TikTokiem.')}#tiktok`, 'cache-control': 'no-store' });
    }
  }
  if (route === 'tiktok/disconnect' && method === 'POST') {
    await disconnect();
    await log('🎵 Hammer AI: rozłączono konto TikTok');
    return ok(await overview(site));
  }
  if (route === 'tiktok/posts' && method === 'POST') {
    const body = (await h.jsonBody(req)) ?? {};
    return ok({ post: view(addPost({ caption: body.caption, name: body.name, source: 'owner', by: user.id })) });
  }
  const m = /^tiktok\/posts\/(t_[0-9a-f]{10})(?:\/(video|publish|cancel))?$/.exec(route);
  if (m) {
    const [, id, what] = m;
    if (what === 'video' && method === 'PUT') {
      const { offset, total } = pieceArgs(url);
      try {
        return ok(await receive(req, id, offset, total));
      } catch (err) {
        if (err.offset !== undefined) return h.send(res, 409, { error: err.message, offset: err.offset });
        throw err;
      }
    }
    if (what === 'video' && method === 'GET') return serveVideo(req, res, id, h.headers ?? {});
    if (what === 'publish' && method === 'POST') {
      const body = (await h.jsonBody(req)) ?? {};
      const p = await publish(id, body, user.id);
      await log(p.state === 'scheduled' ? `🎵 Hammer AI: film na TikToka zaplanowany na ${new Date(p.at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}` : `🎵 Hammer AI: film wysłany na TikToka${p.settings.mode === 'inbox' ? ' (szkic w aplikacji)' : ''}`);
      return ok({ post: view(p) });
    }
    if (what === 'cancel' && method === 'POST') return ok({ post: view(cancel(id)) });
    if (!what && method === 'PATCH') return ok({ post: view(edit(id, (await h.jsonBody(req)) ?? {})) });
    if (!what && method === 'DELETE') {
      remove(id);
      return ok({ removed: id });
    }
  }
  if (route === 'tiktok/refresh' && method === 'POST') {
    for (const p of load().posts.filter((x) => x.state === 'processing')) await check(p).catch(() => null);
    return ok(await overview(site, { light: true }));
  }
  return h.fail(res, 404, 'Nie znaleziono');
}

/** /api/agent/tiktok/drafts… – Claude Code with its own token: drafts in the queue, never a publish. */
async function claudeApi(req, res, url, route, h) {
  const agent = require('./agent');
  const token = agent.inboxToken();
  if (!token) return h.fail(res, 404, 'Nie znaleziono');
  if (h.limited(req, 'agent-tiktok', 60)) return h.fail(res, 429, 'Zwolnij trochę i spróbuj ponownie.');
  if (!agent.tokenOk(req, token)) return h.fail(res, 401, 'Brak dostępu');
  const ok = (body) => h.send(res, 200, body, { 'cache-control': 'no-store' });
  try {
    if (route === 'tiktok/drafts' && req.method === 'GET') return ok({ posts: load().posts.filter((p) => p.source === 'claude').map((p) => view(p)) });
    if (route === 'tiktok/drafts' && req.method === 'POST') {
      const body = (await h.jsonBody(req)) ?? {};
      const p = addPost({ caption: body.caption, note: body.note, name: body.name, coverMs: body.coverMs, source: 'claude' });
      require('./activity').record(`🎵 Claude Code: nowy film do TikToka czeka w Hammer AI – ${p.caption.split('\n')[0].slice(0, 80) || 'bez opisu'}`, { source: 'claude' });
      return ok({ post: view(p) });
    }
    const m = /^tiktok\/drafts\/(t_[0-9a-f]{10})\/video$/.exec(route);
    if (m && req.method === 'PUT') {
      const p = needPost(m[1]);
      if (p.source !== 'claude') throw problem(403, 'To nie jest szkic Claude Code.');
      const { offset, total } = pieceArgs(url);
      try {
        return ok(await receive(req, m[1], offset, total));
      } catch (err) {
        if (err.offset !== undefined) return h.send(res, 409, { error: err.message, offset: err.offset });
        throw err;
      }
    }
    return h.fail(res, 404, 'Nie znaleziono');
  } catch (err) {
    return h.fail(res, err.status ?? 500, err.status ? err.message : 'Coś poszło nie tak.');
  }
}

function _reset() {
  stop();
  state = null;
  fetcher = null;
  ticking = false;
  for (const f of [FILE(), DIR()]) {
    try {
      fs.rmSync(f, { recursive: true, force: true });
    } catch {
      // nothing
    }
  }
}
const setFetch = (fn) => (fetcher = fn);

module.exports = {
  SCOPES, PRIVACY, STATES, CAPTION, CHUNK, keys, ready, redirectUri, connectUrl, callback, accessToken, creatorInfo, disconnect,
  addPost, receive, edit, publish, cancel, remove, send, check, tick, start, stop, overview, inspectVideo, chunking, checkSettings,
  ownerApi, claudeApi, _reset, _settle, setFetch, _state: load,
};
