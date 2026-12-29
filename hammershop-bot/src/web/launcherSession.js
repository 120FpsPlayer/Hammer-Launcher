'use strict';

/**
 * Hammer Launcher's sign-in to the community part of the website (friends, the FPS ranking, „Zgłoś błąd”, the gallery
 * – src/web/community.js). The launcher proves once which Minecraft account it plays with – its own Minecraft sign-in
 * in the X-Minecraft-Token header, checked with Mojang and never stored (launcher.js minecraftProfile) – and gets a
 * session for that account:
 *
 *   POST /api/launcher/session   X-Minecraft-Token → { session, mc, name, until }
 *
 * session = "HL1.<payload>.<signature>": the payload is base64url JSON { mc, n (the name), i (issued), e (expires) –
 * unix seconds }, the signature an HMAC-SHA256 of "HL1.<payload>" with the community's own secret (data/web.json
 * community.secret, made the first time – nothing to set up). It holds 7 days; the launcher asks for a new one before
 * that. Every community call carries it in the X-Hammer-Session header, so the Minecraft sign-in itself travels only
 * once a week instead of with every friends list.
 */

const crypto = require('node:crypto');
const store = require('./store');

const VERSION = 'HL1';
const DAYS = 7;
const TOKEN = /^HL1\.([A-Za-z0-9_-]{10,600})\.([A-Za-z0-9_-]{43})$/;
const MC = /^[0-9a-f]{32}$/;

const sign = (body) => crypto.createHmac('sha256', store.communitySecret()).update(`${VERSION}.${body}`).digest('base64url');

/** A new session for a Minecraft account → { session, mc, name, until (ms) }; the account is remembered as a player. */
function issue({ mc, name = '' }, now = Date.now()) {
  if (!MC.test(String(mc))) throw new Error('Nieprawidłowe konto Minecraft.');
  const iat = Math.floor(now / 1000);
  const exp = iat + DAYS * 86_400;
  const body = Buffer.from(JSON.stringify({ mc, n: String(name).slice(0, 16), i: iat, e: exp })).toString('base64url');
  remember(mc, name, now);
  return { session: `${VERSION}.${body}.${sign(body)}`, mc, name: String(name).slice(0, 16), until: exp * 1000 };
}

/** The account of a session → { mc, name, until } – null for anything that is not a valid, running one. */
function verify(token, now = Date.now()) {
  const m = TOKEN.exec(String(token ?? '').trim());
  if (!m) return null;
  const want = Buffer.from(sign(m[1]));
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || !MC.test(String(payload.mc)) || !Number.isFinite(payload.e) || payload.e * 1000 <= now) return null;
  return { mc: payload.mc, name: typeof payload.n === 'string' ? payload.n : '', until: payload.e * 1000 };
}

/** players[mc] = { name, seen, first } – a name change on Mojang's side shows up with the next session or heartbeat. */
function remember(mc, name, now = Date.now(), { later = false } = {}) {
  const players = store.communityPart('players', () => ({}));
  const known = Object.hasOwn(players, mc) ? players[mc] : null;
  const clean = /^\w{1,16}$/.test(String(name)) ? String(name) : known?.name || '';
  // first: when the account came for the first time (an account from before this was kept: the last time it was seen)
  players[mc] = { name: clean, seen: now, first: known?.first ?? known?.seen ?? now };
  if (later && known?.name === clean) store.communitySaveLater();
  else store.communitySave();
}

/** What the website knows about a player: { mc, name, seen } | null. */
function player(mc) {
  const players = store.communityPart('players', () => ({}));
  return Object.hasOwn(players, mc) ? { mc, ...players[mc] } : null;
}

/** A player by their Minecraft nickname (any letter case) – only accounts that signed in to the community. */
function playerByName(name) {
  const wanted = String(name ?? '').trim().toLowerCase();
  if (!/^\w{1,16}$/.test(wanted)) return null;
  const players = store.communityPart('players', () => ({}));
  let best = null;
  for (const [mc, p] of Object.entries(players)) if (p.name && p.name.toLowerCase() === wanted && (!best || p.seen > best.seen)) best = { mc, ...p };
  return best;
}

/**
 * Many nicknames at once (any letter case) → { "<name as asked>": mc } – only accounts seen (a session or a launcher
 * heartbeat) within `days`; a name two accounts had goes to the one seen last. One pass over the players.
 * always: Map(mc → nickname | null) – accounts that count whenever they were seen last (Hammer+ is running on them); one
 * that never signed in to the community is found by the nickname written there.
 */
function accountsByName(names, { days = 30, now = Date.now(), always = new Map() } = {}) {
  const wanted = new Map();
  for (const name of names) {
    const key = String(name ?? '').trim().toLowerCase();
    if (/^\w{1,16}$/.test(key)) wanted.set(key, [...(wanted.get(key) ?? []), name]);
  }
  const found = {};
  if (!wanted.size) return found;
  const since = now - days * 86_400_000;
  const best = new Map();
  const players = store.communityPart('players', () => ({}));
  for (const [mc, p] of Object.entries(players)) {
    const key = p?.name ? p.name.toLowerCase() : '';
    if (!wanted.has(key) || !(p.seen >= since || always.has(mc))) continue;
    if (!best.has(key) || p.seen > best.get(key).seen) best.set(key, { mc, seen: p.seen });
  }
  for (const [mc, nick] of always) {
    const key = nick && !(Object.hasOwn(players, mc) && players[mc]?.name) ? String(nick).toLowerCase() : '';
    if (wanted.has(key) && !best.has(key)) best.set(key, { mc, seen: 0 });
  }
  for (const [key, { mc }] of best) for (const asked of wanted.get(key)) found[asked] = mc;
  return found;
}

module.exports = { issue, verify, remember, player, playerByName, accountsByName, DAYS, VERSION };
