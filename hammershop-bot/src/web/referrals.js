'use strict';

/**
 * „Zaproś znajomego” on the website – the referral programme, for everybody: a friend downloads Hammer Launcher from
 * your link and signs in in it (with their Minecraft account) → you get 1 day of Hammer+ for free, for every such
 * friend – or, when you already have Hammer+ forever, 20 młotki on that account (src/features/referrals.js gives it).
 *
 *   GET  /r/<code>                    a personal link: remembers who invited (cookie hs_ref, 30 days) → the start page
 *   GET  /api/shop/referrals          { signedIn, rewardDays, rewardHammers, forever, link, stats { invited, downloaded,
 *                                     joined, earned, balance, hammers }, latest (the newest reward code that still works) }
 *   POST /api/shop/referrals/claim    { nick } – the days kept as a balance become a Hammer+ code for that Minecraft account
 *                                     (an account with Hammer+ forever gets młotki for them instead: rewardHammers a day)
 *   POST /api/shop/referrals/confirm  { ticket } – the friend's own „yes, that launcher is mine” (see below)
 *   POST /api/launcher/welcome        the launcher, right after a Minecraft sign-in (src/web/launcher.js → welcome here)
 *
 * Who a friend is: somebody who signs in with Discord on the site for the very first time with the cookie set
 * (onFirstSignIn). Against abuse: not yourself; only accounts that never signed in here before (nobody can be claimed
 * later); the friend's Discord account is at least 30 days old (read from its ID); one referrer per friend, for good.
 *
 * When it counts: the friend downloads the installer while signed in (downloading always needs the Discord sign-in)
 * and then signs in in Hammer Launcher. The two are joined like this – on their own, without anybody confirming
 * anything (the owner, 18 December: „bez potwierdzania, automatycznie wszystko”):
 *   1. the friend's installer carries a download key in its file name (Hammer-Launcher-Setup-1.0.1-hl<key>.exe,
 *      fileName); the launcher finds that file and sends the key with its Minecraft sign-in (checked at Mojang, never
 *      stored) – the key names the friend: it counts, from any network (welcome);
 *   2. the Discord account of the Discord app running beside the launcher (X-Discord-User, read by the launcher from
 *      the app itself): when that account is a referred friend who downloaded the launcher and has not counted yet,
 *      it counts. Not proof on its own – but it still needs a real Minecraft account that never counted and a friend
 *      who downloaded, exactly like the address match below;
 *   3. without either (an older launcher, the installer renamed, no Discord app) the download is matched by a salted
 *      hash of the address it came from, kept 7 days (onDownload): the same address → it counts;
 *   4. only when all fail does the launcher get a signed ticket. A launcher from 2.0.2 on simply asks again later (at
 *      its next start, or when the Discord app comes up); an older one offers „Potwierdź”, which opens
 *      /polecaj?potwierdz=<ticket> – that page confirms by itself once the friend is signed in with Discord (confirm).
 * Each friend counts once and each Minecraft account counts once, for good – a reward always needs a real, bought
 * Minecraft account.
 */

const crypto = require('node:crypto');
const net = require('node:net');
const store = require('./store');
const pages = require('./pages');
const plusLib = require('../lib/plus');

const COOKIE = 'hs_ref';
const COOKIE_DAYS = 30;
const REWARD_DAYS = 1;
const REWARD_HAMMERS = 20; // instead of the day, for a referrer who has Hammer+ forever (a day adds nothing to it)
const MIN_ACCOUNT_DAYS = 30; // a fresh alt account can't be used to farm the reward
const WINDOW_DAYS = 7; // a download waits this long for the launcher sign-in; a ticket works this long
const DAY_MS = 86_400_000;
const DISCORD_EPOCH = 1_420_070_400_000n;
const TICKET = /^([A-Za-z0-9_-]{20,300})\.([A-Za-z0-9_-]{43})$/;

/** When a Discord account was made – its ID (a snowflake) carries the time. null when it is not one. */
function accountCreatedAt(id) {
  if (!/^\d{15,22}$/.test(String(id ?? ''))) return null;
  return Number((BigInt(id) >> 22n) + DISCORD_EPOCH);
}

/**
 * The very first sign-in of user on the site, with the hs_ref cookie's code → 'recorded', or why not: 'none' (no
 * known link), 'self', 'young' (the Discord account is less than 30 days old), 'taken' (already referred).
 */
function onFirstSignIn(user, code, now = Date.now()) {
  const referrer = store.referrerOf(code);
  if (!referrer) return 'none';
  if (referrer === String(user.id)) return 'self';
  const created = accountCreatedAt(user.id);
  if (created === null || now - created < MIN_ACCOUNT_DAYS * DAY_MS) return 'young';
  return store.addReferral(user.id, referrer, now) ? 'recorded' : 'taken';
}

/**
 * The part of an address that stays the same for one home: an IPv4 address as it is, an IPv6 one cut to its /64
 * network (the rest changes by itself, privacy extensions) → a string, '' for anything that is not an address.
 */
function network(ip) {
  const a = String(ip ?? '').trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  const family = net.isIP(a);
  if (family === 4) return a;
  if (family !== 6) return '';
  const [head, tail = ''] = a.toLowerCase().split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = a.includes('::') && tail ? tail.split(':') : [];
  const full = a.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return full.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

const hmac = (text) => crypto.createHmac('sha256', store.referralSecret()).update(text).digest('base64url');
/** The salted hash an address is remembered by – never the address itself. '' without one. */
const addressKey = (ip) => {
  const n = network(ip);
  return n ? hmac(`ip:${n}`).slice(0, 22) : '';
};

/** A referred friend downloaded the installer (signed in) from ip – remembered for 7 days. → true when remembered. */
function onDownload(user, ip, now = Date.now()) {
  return user ? store.addPendingDownload(user.id, addressKey(ip), now) : false;
}

/**
 * The installer's file name for this download: with the friend's download key while their launcher sign-in has not
 * counted yet (see above), else the release's own name. → { name, key } (key: null without one).
 */
function fileName(user, file, now = Date.now()) {
  const key = user ? store.downloadKey(user.id, now) : null;
  const name = String(file ?? '');
  if (!key || !/\.exe$/i.test(name)) return { name, key: null };
  return { name: name.replace(/\.exe$/i, `-hl${key}.exe`), key };
}

/** The download key in a file name a launcher sent (a second copy's „ (1)” too) or the bare key → the key, or null. */
function keyOf(text) {
  const m = /(?:^|-hl)([a-z0-9]{12})(?: ?\(\d+\))?(?:\.exe)?$/.exec(String(text ?? '').trim().toLowerCase());
  return m ? m[1] : null;
}

/** A ticket for the friend's „Potwierdź”: the Minecraft account it is for, signed with the programme's secret, 7 days. */
function makeTicket({ mc, name }, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ mc, n: String(name ?? '').slice(0, 16), e: Math.floor(now / 1000) + WINDOW_DAYS * 86_400 })).toString('base64url');
  return `${body}.${hmac(`ticket:${body}`)}`;
}

/** → { mc, name } of a ticket made here and still valid; null for anything else. */
function readTicket(ticket, now = Date.now()) {
  const m = TICKET.exec(String(ticket ?? '').trim());
  if (!m) return null;
  const sig = Buffer.from(hmac(`ticket:${m[1]}`));
  const given = Buffer.from(m[2]);
  if (sig.length !== given.length || !crypto.timingSafeEqual(sig, given)) return null;
  try {
    const t = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    if (!plusLib.normalizeUuid(t.mc) || !(t.e * 1000 > now)) return null;
    return { mc: plusLib.normalizeUuid(t.mc), name: typeof t.n === 'string' ? t.n : '' };
  } catch {
    return null;
  }
}

/**
 * The launcher signed in with a Minecraft account (account: { mc, name }, checked at Mojang) from ip, with the download
 * key it found in its installer's file name (or null) and the Discord account of the Discord app beside it (or null).
 * → { counted: true, referrer, friend } when it counted now – the caller rewards the referrer;
 *   { counted: true } when that Minecraft account counted before (nothing more to do);
 *   { counted: false, ticket } otherwise – a newer launcher asks again later, an older one keeps it for „Potwierdź”.
 */
function welcome(account, ip, now = Date.now(), downloadKey = null, discordId = null) {
  if (store.launcherCounted(account.mc)) return { counted: true };
  // the key from the installer's name first (any network), then the Discord app's account, then the download's address
  for (const friend of [store.friendOfDownloadKey(keyOf(downloadKey)), discordFriend(discordId), store.pendingDownloadAt(addressKey(ip), now)]) {
    if (!friend) continue;
    const result = store.countLauncher(friend, account.mc, now);
    if (result.referrer) return { counted: true, referrer: result.referrer, friend };
  }
  return { counted: false, ticket: makeTicket(account, now) };
}

/** A Discord account (the launcher's Discord app) that is a referred friend who downloaded and has not counted yet → its ID, else null. */
function discordFriend(discordId) {
  const id = String(discordId ?? '');
  if (!/^\d{15,22}$/.test(id)) return null;
  const friend = store.referralOf(id);
  return friend?.by && !friend.launcherAt && store.hasDownloaded(id) ? id : null;
}

const CONFIRM_ERRORS = {
  ticket: [400, 'Ten link potwierdzenia jest nieprawidłowy albo wygasł. Nie musisz niczego potwierdzać: Hammer Launcher liczy zaproszenie sam, gdy się w nim zalogujesz.'],
  none: [409, 'Twoje konto Discord nie ma zaproszenia od znajomego. Potwierdzenie działa tylko dla osób, które pierwszy raz weszły na stronę z linku polecającego.'],
  download: [409, 'Najpierw pobierz Hammer Launchera z tej strony, będąc zalogowanym przez Discord – dopiero wtedy logowanie w launcherze się liczy.'],
  done: [409, 'Twoje logowanie w Hammer Launcherze już się liczy – znajomy dostał za nie swój dzień Hammer+.'],
  minecraft: [409, 'To konto Minecraft już raz liczyło się w programie „Zaproś znajomego”.'],
};

/**
 * POST confirm: the friend (signed in with Discord) says the launcher behind the ticket is theirs → it counts, the
 * referrer is rewarded (h.reward(referrer, friendId, account), in the background).
 */
async function confirm(req, res, user, h, now = Date.now()) {
  if (h.limited(req, 'referral-confirm', 10)) return h.fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const body = await h.jsonBody(req);
  const account = readTicket(body.ticket, now);
  const no = (key) => h.fail(res, CONFIRM_ERRORS[key][0], CONFIRM_ERRORS[key][1]);
  if (!account) return no('ticket');
  const friend = store.referralOf(user.id);
  if (!friend?.by) return no('none');
  if (friend.launcherAt) return no('done');
  if (!store.hasDownloaded(user.id)) return no('download');
  const result = store.countLauncher(user.id, account.mc, now);
  if (!result.referrer) return no(result.reason);
  Promise.resolve()
    .then(() => h.reward(result.referrer, String(user.id), account))
    .catch((err) => console.warn(`[web] nagroda za polecenie (${user.id}):`, err.message));
  return h.send(res, 200, { ok: true, nick: account.name || null, rewardDays: REWARD_DAYS, rewardHammers: REWARD_HAMMERS });
}

/** /r/<code>: the code is remembered for 30 days (a newer link wins) and the visitor lands on the start page (the download). */
function visit(res, code, h) {
  const known = store.referrerOf(code);
  return h.redirect(res, known ? `${pages.HOME}?invited=1` : pages.HOME, known ? [h.cookie(COOKIE, String(code).toLowerCase(), COOKIE_DAYS * 86_400)] : []);
}

/** The reward code a page shows again – signed anew from what it was issued from, never stored. null without a key. */
function rewardCode(r) {
  if (!plusLib.ready()) return null;
  try {
    return plusLib.issue({ mc: r.mc, days: r.days, now: r.at, id: r.id });
  } catch {
    return null;
  }
}

/**
 * What the page's referral card shows. publicUrl: the site's own address (the link is absolute when it is known).
 * forever: this Discord account has Hammer+ forever on a Minecraft account – its rewards are młotki, not days.
 */
function pageJson(user, publicUrl = '', now = Date.now(), { forever = false } = {}) {
  if (!user) return { signedIn: false, rewardDays: REWARD_DAYS, rewardHammers: REWARD_HAMMERS };
  const code = store.referralCode(user.id);
  const latest = [...(store.referralOf(user.id)?.rewards ?? [])].sort((a, b) => b.at - a.at)[0] ?? null;
  const exp = latest ? (latest.days ? Math.floor(latest.at / 1000) + latest.days * 86_400 : 0) : null;
  const live = latest && (exp === 0 || exp * 1000 > now);
  return {
    signedIn: true,
    rewardDays: REWARD_DAYS,
    rewardHammers: REWARD_HAMMERS,
    forever: Boolean(forever),
    link: `${publicUrl}/r/${code}`,
    stats: store.referralStats(user.id),
    latest: live ? { nick: latest.nick, days: latest.days, until: exp === 0 ? 0 : exp * 1000, code: rewardCode(latest) } : null,
    claimReady: plusLib.ready(),
  };
}

/** POST claim: the bot turns the balance into a code (hooks.claim) – the answer has the code for the page. */
async function claim(req, res, user, h) {
  if (h.limited(req, 'referral-claim', 10)) return h.fail(res, 429, 'Zbyt wiele prób – odczekaj minutę i spróbuj ponownie.');
  const body = await h.jsonBody(req);
  if (!(store.referralOf(user.id)?.balance > 0)) return h.fail(res, 409, 'Nie masz teraz dni Hammer+ do odebrania.');
  const granted = await h.claim(user, String(body.nick ?? '').trim().slice(0, 20));
  return h.send(res, 200, { ...granted, stats: store.referralStats(user.id) });
}

module.exports = { COOKIE, REWARD_DAYS, REWARD_HAMMERS, MIN_ACCOUNT_DAYS, WINDOW_DAYS, accountCreatedAt, onFirstSignIn, network, onDownload, fileName, keyOf, discordFriend, welcome, makeTicket, readTicket, confirm, visit, pageJson, claim, rewardCode };
