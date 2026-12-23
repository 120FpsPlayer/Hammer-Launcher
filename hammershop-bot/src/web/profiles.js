'use strict';

/**
 * Player profiles on Hammer Launcher's own site: a Discord account (the website's sign-in) with up to three Minecraft
 * accounts linked to it, what the player wrote („O mnie”), two switches, and what the site already knows about those
 * accounts – play time, the best FPS test result, approved screenshots, friends, Hammer+, contest wins.
 *
 * Nothing here can be faked. Only the launcher can prove a Minecraft account – its HL1 session (src/web/launcherSession.js,
 * made from a Minecraft sign-in Mojang checked) – and only the Discord sign-in gets anybody into a profile. Linking:
 * the launcher asks for a one-time code, opens /profil/polacz?kod=<code> in the browser, the player signs in with
 * Discord there and confirms. A Minecraft account belongs to one Discord account; linking it again (a fresh code from
 * the launcher) moves it. One Discord account holds at most MAX_ACCOUNTS of them.
 *
 * Without a click when it is plainly the same person: the code remembers the network the launcher asked from (a salted
 * hash of it, src/web/referrals.js network – memory only, like the code). Opened from that same network by somebody
 * already signed in with Discord (they had to be, to download the launcher), with nothing to move or over the limit,
 * the page links it at once and goes on to /profil – the launcher's „Zobacz swój profil” just shows the profile.
 * Anything else (another network, an account linked to another Discord) still asks „Tak, połącz”.
 *
 * The launcher (X-Hammer-Session header, like the rest of the community – src/web/community.js):
 *
 *   POST   /api/launcher/link/start   → { code, url, until } – the code holds 10 minutes and works once
 *   GET    /api/launcher/link         → { linked: false } | { linked: true, discord: { name, avatar } } – avatar: this
 *                                     site's address of the Discord avatar (PNG, no Discord ID in it) or null
 *   DELETE /api/launcher/link         → { linked: false }
 *   POST   /api/launcher/playtime     { minutes: 1…720 } → { added, today, total } – after each game session; at most
 *                                     PLAY_CALLS calls per account an hour count (more: added 0, ignored true) and
 *                                     at most 24 h a day (UTC)
 *
 * The website (the Discord sign-in's hs_sid cookie; every change needs this site's Origin and a JSON body):
 *
 *   GET    /api/profile/me              → the signed-in player's profile: accounts with their stats, settings, prizes,
 *                                         pictures – { user: null } when nobody is signed in
 *   PUT    /api/profile/me              { about?, public?, showDiscord? } → the same
 *   DELETE /api/profile/accounts/<mc>   → the same, without that account
 *   GET    /api/profile/link?kod=…      → what the code would link: { state: 'ok', account, you, already, moving,
 *                                         full, auto, until } | { state: 'expired' | 'used' | 'unknown' } – auto: link
 *                                         it without asking (the same network as the launcher, see above)
 *   POST   /api/profile/link            { kod } → { linked: { mc, name }, moved, already } – uses the code up
 *   GET    /api/profile/skin/<mc>       the account's skin through this site (PNG; a drawn face when there is none) –
 *                                       the page's CSS cuts the face out of it
 *   GET    /api/profile/avatar/<token>  a linked player's Discord avatar through this site (PNG | 404) – the launcher's
 *                                       address of it, without the Discord ID that Discord's own address has
 *
 * And the pages /profil (yours), /profil/polacz (confirming a link) and /u/<nick> – the public profile, drawn here
 * (playerPage) into src/web/pages.js's frame. A profile is public unless its owner switched it off; the Discord name
 * shows on it only when the owner allowed it. Discord IDs, e-mails and addresses never leave the server.
 *
 * Kept in data/web.json → community (src/web/store.js): accounts { mc: { discord, name, at } }, profiles { discordId:
 * { about, public, showDiscord, updatedAt } }, playtime { mc: { total, day, today } } (minutes). The codes live in
 * memory only: a restart takes them away and the launcher simply asks for a new one.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const store = require('./store');
const sessions = require('./launcherSession');
const community = require('./community');
const plusLib = require('../lib/plus');

const contests = () => require('./contests');
const referrals = () => require('./referrals');

const MAX_ACCOUNTS = 3;
const CODE_MS = 10 * 60_000;
const CODE_KEEP_MS = 60 * 60_000; // a used or expired code is remembered this long – so the page can say which it was
const CODE_LENGTH = 12;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i
const CODE = /^[a-hjkmnp-z2-9]{12}$/;
const CODES_PER_ACCOUNT = 3; // live codes of one Minecraft account – a new one pushes the oldest out
const MAX_CODES = 20_000;
const ABOUT_MAX = 200;
const PLAY_MAX = 720; // minutes one call may add: 12 hours, the longest believable game session
const PLAY_DAY = 1440;
const PLAY_CALLS = 30; // calls per account an hour that count
const MC = /^[0-9a-f]{32}$/;
const SLOW_DOWN = 'Zwolnij trochę i spróbuj ponownie.';
const PREFIX = '/api/profile/';

const problem = (status, message) => Object.assign(new Error(message), { status });
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : null);
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ───────────── What is stored ─────────────
const accountsAll = () => store.communityPart('accounts', () => ({}));
/** The links only read – nothing is created (a bot that only looks, e.g. the 💎 role's sweep, leaves the store as it was). */
const accountsSeen = () => store.communityPeek('accounts') ?? {};
const profilesAll = () => store.communityPart('profiles', () => ({}));
const playtimeAll = () => store.communityPart('playtime', () => ({}));

/** The Discord account (user ID) a Minecraft account is linked to – null when none. */
const linkOf = (mc) => own(accountsSeen(), String(mc))?.discord ?? null;
/** The account's nick: what its last launcher sign-in said, or what it was called when it was linked. */
const nameOf = (mc) => sessions.player(mc)?.name || own(accountsSeen(), mc)?.name || '';

/** The Minecraft accounts linked to a Discord account, the first linked first → [{ mc, name, at }]. */
function accountsOf(discordId) {
  const id = String(discordId ?? '');
  return Object.entries(accountsSeen())
    .filter(([, a]) => a.discord === id)
    .map(([mc, a]) => ({ mc, name: nameOf(mc), at: a.at }))
    .sort((x, y) => x.at - y.at);
}
/** Every link → [{ mc, discord }] (the 💎 Hammer+ role – src/features/plusrole.js). */
const allLinks = () => Object.entries(accountsSeen()).map(([mc, a]) => ({ mc, discord: a.discord }));

/** A Discord account's profile settings: { about, public (default on), showDiscord (default off) }. */
function settingsOf(discordId) {
  const p = own(profilesAll(), String(discordId ?? '')) ?? {};
  return { about: typeof p.about === 'string' ? p.about : '', public: p.public !== false, showDiscord: p.showDiscord === true };
}

/** The signed-in site user's Discord avatar (the same address the header shows). */
const avatarOf = (user) => (user?.avatar && /^\d{5,25}$/.test(String(user.id)) && /^(a_)?[0-9a-f]{32}$/.test(String(user.avatar)) ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : null);
const siteUser = (discordId) => own(store._state().users ?? {}, String(discordId)) ?? null;
const displayName = (user) => String(user?.name || user?.username || '');

// ───────────── The one-time codes ─────────────
const codes = new Map(); // code → { mc, name, until, used, net }

/** One home's network (an IPv4 address, an IPv6 /64), salted – never the address itself. '' without one. */
function netKey(ip) {
  const n = referrals().network(ip);
  return n ? crypto.createHmac('sha256', store.communitySecret()).update(`net:${n}`).digest('base64url').slice(0, 22) : '';
}
const CODE_TEXT = {
  unknown: 'Ten link do połączenia jest nieprawidłowy albo dawno wygasł. Wygeneruj nowy w Hammer Launcherze.',
  expired: 'Ten link do połączenia wygasł (działa 10 minut). Wygeneruj nowy w Hammer Launcherze.',
  used: 'Ten link do połączenia został już użyty. Jeśli konto nie jest połączone, wygeneruj nowy w Hammer Launcherze.',
};

function sweepCodes(now) {
  for (const [code, c] of codes) if (c.until + CODE_KEEP_MS <= now) codes.delete(code);
}

/** A new code for the launcher's account, asked for from ip → { code, until (ms) }. */
function issueCode(who, now = Date.now(), ip = null) {
  sweepCodes(now);
  if (codes.size >= MAX_CODES) throw problem(503, 'Za dużo próśb o połączenie naraz – spróbuj ponownie za kilka minut.');
  const mine = [...codes].filter(([, c]) => c.mc === who.mc && !c.used && c.until > now).sort((a, b) => a[1].until - b[1].until);
  for (const [old] of mine.slice(0, Math.max(0, mine.length - CODES_PER_ACCOUNT + 1))) codes.delete(old);
  let code;
  do code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
  while (codes.has(code));
  codes.set(code, { mc: who.mc, name: who.name || nameOf(who.mc), until: now + CODE_MS, used: false, net: netKey(ip) });
  return { code, until: now + CODE_MS };
}

/** What a code is now → { state: 'ok', key, mc, name, until, net } | { state: 'unknown' | 'expired' | 'used' }. */
function codeState(code, now = Date.now()) {
  const key = String(code ?? '').trim().toLowerCase();
  const c = CODE.test(key) ? codes.get(key) : null;
  if (!c) return { state: 'unknown' };
  if (c.used) return { state: 'used' };
  if (c.until <= now) return { state: 'expired' };
  return { state: 'ok', key, mc: c.mc, name: c.name, until: c.until, net: c.net ?? '' };
}
const isCode = (code) => CODE.test(String(code ?? ''));

/**
 * The code's Minecraft account onto the signed-in Discord account – the code is used up. → { mc, name, moved (the
 * Discord account it was linked to before | null), already (it was yours already) }. Throws 410 for a code that does
 * not work and 409 when the Discord account has MAX_ACCOUNTS already (the code then stays good for another try).
 */
function useCode(user, code, now = Date.now()) {
  const c = codeState(code, now);
  if (c.state !== 'ok') throw problem(410, CODE_TEXT[c.state]);
  const discord = String(user.id);
  const before = linkOf(c.mc);
  if (before !== discord && accountsOf(discord).length >= MAX_ACCOUNTS) {
    throw problem(409, `Masz już ${MAX_ACCOUNTS} połączone konta Minecraft – to limit. Odłącz jedno w „Mój profil” i kliknij „Połącz” jeszcze raz (link działa 10 minut).`);
  }
  codes.get(c.key).used = true;
  const all = accountsAll();
  all[c.mc] = { discord, name: c.name || nameOf(c.mc), at: before === discord ? own(all, c.mc).at : now };
  store.communitySave();
  return { mc: c.mc, name: nameOf(c.mc), moved: before && before !== discord ? before : null, already: before === discord };
}

/** The account off its Discord account → the Discord account it was linked to (null: it was not linked). */
function unlink(mc) {
  const before = linkOf(mc);
  if (!before) return null;
  delete accountsAll()[mc];
  store.communitySave();
  return before;
}

// ───────────── Play time ─────────────
const playCalls = new Map(); // mc → the times of its last calls (within an hour) – in memory only

/** Minutes of a game session onto the account → { added, today, total } (+ ignored: the hour's calls are used up). */
function addPlaytime(mc, minutes, now = Date.now()) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > PLAY_MAX) throw problem(400, `Czas gry to liczba minut od 1 do ${PLAY_MAX}.`);
  const all = playtimeAll();
  const p = own(all, mc) ?? { total: 0, day: null, today: 0 };
  const day = store.dayOf(now);
  if (p.day !== day) Object.assign(p, { day, today: 0 });
  if (playCalls.size > 50_000) for (const [k, times] of playCalls) if (now - times.at(-1) >= 3_600_000) playCalls.delete(k);
  const calls = (playCalls.get(mc) ?? []).filter((t) => now - t < 3_600_000);
  if (calls.length >= PLAY_CALLS) {
    playCalls.set(mc, calls);
    return { added: 0, today: p.today, total: p.total, ignored: true };
  }
  calls.push(now);
  playCalls.set(mc, calls);
  const added = Math.max(0, Math.min(minutes, PLAY_DAY - p.today));
  p.today += added;
  p.total += added;
  all[mc] = p;
  if (added) store.communitySaveLater();
  return { added, today: p.today, total: p.total };
}
const playtimeOf = (mc) => own(playtimeAll(), mc)?.total ?? 0;

// ───────────── What a profile shows ─────────────
/** The numbers of one Minecraft account. */
function statsOf(mc) {
  return {
    playtime: playtimeOf(mc),
    fps: community.bestResult(mc),
    pictures: community.picturesOf(mc).length,
    friends: community.friendCount(mc),
    wins: contests().winsOf(mc).length,
  };
}

/** Hammer+ of an account as the pages show it: null (none running) | { until: ms, 0 = forever }. */
function plusOf(mc, plusUntil) {
  let until = null;
  try {
    until = plusUntil?.(mc) ?? null;
  } catch {
    until = null;
  }
  return until === null || until === undefined ? null : { until: until === 0 ? 0 : until * 1000 };
}

/** The signed-in player's own profile (GET /api/profile/me). */
function meJson(user, { plusUntil, site = '', currency } = {}, now = Date.now()) {
  const accounts = accountsOf(user.id).map((a) => ({
    mc: a.mc,
    name: a.name,
    linkedAt: a.at,
    blocked: community.blocked(a.mc),
    plus: plusOf(a.mc, plusUntil),
    stats: statsOf(a.mc),
  }));
  const settings = settingsOf(user.id);
  const best = accounts.map((a) => a.stats.fps).filter(Boolean).sort((x, y) => y.avg - x.avg)[0] ?? null;
  return {
    user: { name: displayName(user), avatar: avatarOf(user) },
    settings,
    accounts,
    totals: {
      playtime: accounts.reduce((s, a) => s + a.stats.playtime, 0),
      fps: best,
      pictures: accounts.reduce((s, a) => s + a.stats.pictures, 0),
      friends: accounts.reduce((s, a) => s + a.stats.friends, 0),
      wins: accounts.reduce((s, a) => s + a.stats.wins, 0),
    },
    // the newest approved screenshots of all the accounts
    pictures: accounts
      .flatMap((a) => community.picturesOf(a.mc).map((p) => ({ id: p.id, title: p.title, url: p.url, width: p.width, height: p.height, at: p.at, name: a.name })))
      .sort((x, y) => y.at - x.at)
      .slice(0, 12),
    prizes: contests().prizesOf(accounts.map((a) => a.mc), now),
    // „Panel twórcy” – null without a creator code of their own (src/web/creators.js)
    creator: require('./creators').panelOf(user.id, accounts.map((a) => a.mc), { site, currency, now }),
    max: MAX_ACCOUNTS,
    limits: { about: ABOUT_MAX },
  };
}

/** „O mnie”: plain text, at most ABOUT_MAX characters, no swearing and no links (the chat filter's own lists). */
function cleanAbout(value) {
  if (typeof value !== 'string') throw problem(400, 'Pole „O mnie” musi być tekstem.');
  const text = community.block(value, ABOUT_MAX + 1);
  if (text.length > ABOUT_MAX) throw problem(400, `„O mnie” może mieć najwyżej ${ABOUT_MAX} znaków.`);
  const filter = require('../features/chatfilter');
  if (filter.findBadWord(text)) throw problem(400, 'W „O mnie” są słowa, których nie przepuszczamy – popraw tekst i zapisz jeszcze raz.');
  if (filter.findLink(text, { allowGifs: false })) throw problem(400, 'W „O mnie” nie może być linków ani adresów stron.');
  return text;
}

function saveSettings(user, body, now = Date.now()) {
  const all = profilesAll();
  const p = { ...settingsOf(user.id) };
  if (body.about !== undefined) p.about = cleanAbout(body.about);
  for (const key of ['public', 'showDiscord']) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== 'boolean') throw problem(400, 'Przełączniki profilu to true albo false.');
    p[key] = body[key];
  }
  all[String(user.id)] = { ...p, updatedAt: now };
  store.communitySave();
}

/** A public profile by Minecraft nick → { mc, name, discord, settings } | null (no such player, not linked, private, blocked). */
function publicOf(nick) {
  const p = sessions.playerByName(nick);
  if (!p) return null;
  const discord = linkOf(p.mc);
  if (!discord || community.blocked(p.mc)) return null;
  const settings = settingsOf(discord);
  if (!settings.public) return null;
  return { mc: p.mc, name: p.name, discord, settings };
}

// ───────────── The public page /u/<nick> ─────────────
const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const plDate = (ms) => {
  const p = require('../lib/intl').dateParts(ms, 'en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: 'numeric', day: 'numeric' });
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}`;
};
/** 0 → „—”, 75 → „1 h 15 min”, 40 → „40 min”. */
const hours = (minutes) => (!minutes ? '—' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`);
const icon = (name) => `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
/** The Minecraft head: the skin twice (the face and the hat layer), cut by .mc-head's CSS. */
const head = (mc, size = '') => `<span class="mc-head${size ? ` ${size}` : ''}" aria-hidden="true"><img src="${PREFIX}skin/${esc(mc)}" alt="" decoding="async"><img class="hat" src="${PREFIX}skin/${esc(mc)}" alt="" decoding="async"></span>`;

/**
 * The public profile page of a nick → { page (for pages.render), card (the HTML of its main part) } | null when there
 * is no public profile under that nick (the page is then a plain 404).
 */
function playerPage(nick, { plusUntil } = {}, now = Date.now()) {
  const found = publicOf(nick);
  if (!found) return null;
  const { mc, name, discord, settings } = found;
  const stats = statsOf(mc);
  const plus = plusOf(mc, plusUntil);
  const pictures = community.picturesOf(mc).slice(0, 6);
  const wins = contests().winsOf(mc);
  const who = settings.showDiscord ? siteUser(discord) : null;
  const pills = [
    plus ? `<span class="pill gold">${icon('crown')}Hammer+</span>` : '',
    wins.length ? `<span class="pill">${icon('spark')}${wins.length === 1 ? 'Zwycięzca konkursu' : `Zwycięzca konkursów: ${wins.length}`}</span>` : '',
  ].join('');
  const tile = (label, value, small = '') => `<div class="profile-stat"><span>${label}</span><b>${esc(value)}</b>${small ? `<small>${esc(small)}</small>` : ''}</div>`;
  const discordLine = who ? `<p class="profile-discord">${icon('discord')}<span>Discord: <b>${esc(displayName(who))}</b>${who.username && who.username !== who.name ? ` <span class="soft">@${esc(who.username)}</span>` : ''}</span></p>` : '';
  const about = settings.about ? `<div class="profile-about"><h2>O mnie</h2><p>${esc(settings.about)}</p></div>` : '';
  const shots = pictures.length
    ? `<div class="profile-shots"><h2>Zrzuty w galerii</h2><div class="profile-shot-grid">${pictures
        .map((p) => `<a class="profile-shot" href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.url)}" alt="${esc(p.title)}" loading="lazy" width="${Number(p.width) || 16}" height="${Number(p.height) || 9}"><span>${esc(p.title)}</span></a>`)
        .join('')}</div></div>`
    : '';
  const card = [
    '<section class="page-top profile-top" aria-labelledby="page-h"><div class="page-bg" aria-hidden="true"></div><div class="wrap">',
    `<div class="profile-head">${head(mc, 'big')}<div class="profile-title"><p class="eyebrow">Profil gracza</p><h1 id="page-h">${esc(name)}</h1>${pills ? `<p class="profile-pills">${pills}</p>` : ''}${discordLine}</div></div>`,
    '</div></section>',
    '<section class="section first" aria-label="Statystyki gracza"><div class="wrap profile-page">',
    '<div class="profile-stats">',
    tile('Czas gry w launcherze', hours(stats.playtime)),
    tile('Najlepszy wynik FPS', stats.fps ? `${stats.fps.avg} FPS` : '—', stats.fps ? stats.fps.gpu : ''),
    tile('Zrzuty w galerii', String(stats.pictures)),
    tile('Znajomi w launcherze', String(stats.friends)),
    '</div>',
    about,
    shots,
    `<p class="profile-foot">${plus ? `Hammer+ aktywny${plus.until ? ` do ${esc(plDate(plus.until))}` : ' na zawsze'}. ` : ''}Chcesz taki profil? Połącz konto Minecraft z&nbsp;Discordem w&nbsp;Hammer Launcherze – <a href="/profil">zobacz, jak to zrobić</a>.</p>`,
    '</div></section>',
  ].join('');
  return {
    page: {
      id: 'gracz', file: 'gracz.html', personal: true, next: 'profil', path: `/u/${encodeURIComponent(name)}`,
      title: `${name} – profil gracza – Hammer Launcher`,
      description: `Profil gracza ${name} w Hammer Launcherze: czas gry, najlepszy wynik testu FPS, zrzuty ekranu z galerii${plus ? ' i Hammer+' : ''}.`,
    },
    card,
  };
}

// ───────────── Skins (the head on the pages) ─────────────
const SESSION_SERVER = 'https://sessionserver.mojang.com/session/minecraft/profile/';
const TEXTURE = /^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{16,80}$/;
const SKIN_MAX = 64 * 1024;
const SKIN_MS = 6 * 3_600_000;
const SKIN_FAILED_MS = 15 * 60_000;
const MAX_SKINS = 1000;
const DEFAULT_SKIN = path.join(__dirname, '..', '..', 'web', 'public', 'assets', 'profile', 'head.svg');
let skinFetch = (...a) => fetch(...a);
/** Tests put their own fetch here (there is no network in tests). */
const setSkinFetch = (fn) => (skinFetch = fn ?? ((...a) => fetch(...a)));
const skins = new Map(); // mc → { until, png: Buffer | null }
const skinLoads = new Map(); // mc → the promise of a fetch on its way

async function fetchSkin(mc) {
  const profile = await skinFetch(`${SESSION_SERVER}${mc}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  if (!profile.ok) return null;
  const body = await profile.json().catch(() => null);
  const textures = (Array.isArray(body?.properties) ? body.properties : []).find((p) => p?.name === 'textures');
  let url = null;
  try {
    url = JSON.parse(Buffer.from(String(textures?.value ?? ''), 'base64').toString('utf8'))?.textures?.SKIN?.url ?? null;
  } catch {
    url = null;
  }
  if (!TEXTURE.test(String(url))) return null; // only Mojang's own texture server – never an address from elsewhere
  const res = await skinFetch(String(url).replace(/^http:/, 'https:'), { signal: AbortSignal.timeout(6000) });
  if (!res.ok || Number(res.headers?.get?.('content-length')) > SKIN_MAX) return null;
  const png = Buffer.from(await res.arrayBuffer());
  const info = png.length <= SKIN_MAX ? community.pictureInfo(png) : null;
  return info?.type === 'png' && info.width === 64 && (info.height === 64 || info.height === 32) ? png : null;
}

/** The account's skin PNG (null: none – the drawn face is shown). Remembered for hours; failures for a few minutes. */
async function skinOf(mc, now = Date.now()) {
  const known = skins.get(mc);
  if (known && known.until > now) return known.png;
  if (!skinLoads.has(mc)) {
    skinLoads.set(
      mc,
      fetchSkin(mc)
        .catch(() => null)
        .then((png) => {
          if (skins.size >= MAX_SKINS) skins.delete(skins.keys().next().value);
          skins.set(mc, { png, until: Date.now() + (png ? SKIN_MS : SKIN_FAILED_MS) });
          return png;
        })
        .finally(() => skinLoads.delete(mc)),
    );
  }
  return skinLoads.get(mc);
}

async function skinRoute(req, res, mc, ctx) {
  // Only players the site knows (they signed in from a launcher) – not a free proxy for any account.
  const png = sessions.player(mc) && !community.blocked(mc) ? await skinOf(mc) : null;
  const headers = { 'cache-control': 'public, max-age=21600', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" };
  if (png) return ctx.send(res, 200, png, { ...headers, 'content-type': 'image/png' });
  return ctx.send(res, 200, fs.readFileSync(DEFAULT_SKIN), { ...headers, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=900' });
}

// ───────────── The Discord avatar for the launcher (no Discord ID in its address) ─────────────
// A Discord avatar's own address carries the user's Discord ID, so the launcher gets this site's opaque one instead:
// /api/profile/avatar/<token>, token = a keyed hash of the ID. Only avatars of linked accounts are served.
const AVATAR_MAX = 256 * 1024;
const AVATAR_MS = 6 * 3_600_000;
const AVATAR_FAILED_MS = 5 * 60_000;
const MAX_AVATARS = 2000;
const avatars = new Map(); // token → { until, png: Buffer | null }
const avatarLoads = new Map(); // token → the promise of a fetch on its way
const avatarToken = (id) => crypto.createHmac('sha256', store.communitySecret()).update(`avatar:${id}`).digest('hex').slice(0, 32);
/** The launcher's address of a site user's Discord avatar – null without one. */
const launcherAvatar = (user, publicUrl = '') => (avatarOf(user) ? `${publicUrl}${PREFIX}avatar/${avatarToken(user.id)}` : null);
/** token → the linked Discord account it stands for (null: none). */
function avatarOwner(token) {
  const id = [...new Set(allLinks().map((l) => l.discord))].find((d) => avatarToken(d) === token);
  return id ? siteUser(id) : null;
}
async function fetchAvatar(user) {
  const res = await skinFetch(avatarOf(user), { signal: AbortSignal.timeout(6000) });
  if (!res.ok || Number(res.headers?.get?.('content-length')) > AVATAR_MAX) return null;
  const png = Buffer.from(await res.arrayBuffer());
  const info = png.length <= AVATAR_MAX ? community.pictureInfo(png) : null;
  return info?.type === 'png' && info.width <= 1024 && info.height <= 1024 ? png : null;
}
async function avatarRoute(req, res, token, ctx) {
  let known = avatars.get(token);
  if (!known || known.until <= Date.now()) {
    if (!avatarLoads.has(token)) {
      const user = avatarOwner(token);
      if (!avatarOf(user)) return ctx.fail(res, 404, 'Nie ma takiego awatara.'); // an unknown token is not remembered
      avatarLoads.set(
        token,
        fetchAvatar(user)
          .catch(() => null)
          .then((png) => {
            if (avatars.size >= MAX_AVATARS) avatars.delete(avatars.keys().next().value);
            avatars.set(token, { png, until: Date.now() + (png ? AVATAR_MS : AVATAR_FAILED_MS) });
          })
          .finally(() => avatarLoads.delete(token)),
      );
    }
    await avatarLoads.get(token);
    known = avatars.get(token);
  }
  if (!known?.png) return ctx.fail(res, 404, 'Nie ma takiego awatara.');
  return ctx.send(res, 200, known.png, { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600', 'content-security-policy': "default-src 'none'" });
}

// ───────────── The website's API: /api/profile/… ─────────────
/** ctx: { send, fail, jsonBody, userOf, limited, originOk, plusUntil, changed (discordIds → the 💎 role follows) }. */
async function api(req, res, url, ctx) {
  const route = url.pathname.slice(PREFIX.length).replace(/\/+$/, '');
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  if (ctx.limited(req, 'profile', 120)) return ctx.fail(res, 429, SLOW_DOWN);
  const skin = /^skin\/([0-9a-f]{32})$/.exec(route);
  if (skin) return method === 'GET' ? skinRoute(req, res, skin[1], ctx) : ctx.fail(res, 405, 'Niedozwolona metoda');
  const avatar = /^avatar\/([0-9a-f]{32})$/.exec(route);
  if (avatar) return method === 'GET' ? avatarRoute(req, res, avatar[1], ctx) : ctx.fail(res, 405, 'Niedozwolona metoda');
  if (method !== 'GET' && !ctx.originOk(req)) return ctx.fail(res, 403, 'Żądanie odrzucone.');
  const user = ctx.userOf(req);
  const noStore = { 'cache-control': 'no-store' };
  const changed = (ids) => Promise.resolve(ctx.changed?.(ids.filter(Boolean))).catch(() => null);

  if (route === 'me') {
    // (signed out: a plain answer, not an error – the page shows its sign-in button)
    if (!user) return method === 'GET' ? ctx.send(res, 200, { user: null }, noStore) : ctx.fail(res, 401, 'Zaloguj się przez Discord, żeby zmienić swój profil.');
    if (method === 'PUT') {
      if (ctx.limited(req, 'profile-save', 20)) return ctx.fail(res, 429, SLOW_DOWN);
      const body = await ctx.jsonBody(req);
      if (!isObject(body)) return ctx.fail(res, 400, 'Wyślij dane jako obiekt JSON.');
      saveSettings(user, body);
    } else if (method !== 'GET') return ctx.fail(res, 405, 'Niedozwolona metoda');
    return ctx.send(res, 200, meJson(user, ctx), noStore);
  }

  const account = /^accounts\/([0-9a-f]{32})$/.exec(route);
  if (account) {
    if (method !== 'DELETE') return ctx.fail(res, 405, 'Niedozwolona metoda');
    if (!user) return ctx.fail(res, 401, 'Najpierw zaloguj się przez Discord.');
    if (linkOf(account[1]) !== String(user.id)) return ctx.fail(res, 404, 'To konto nie jest połączone z Twoim Discordem.');
    unlink(account[1]);
    changed([String(user.id)]);
    return ctx.send(res, 200, meJson(user, ctx), noStore);
  }

  if (route === 'link') {
    if (method === 'GET') {
      if (!user) return ctx.send(res, 200, { signedIn: false }, noStore); // what a code links is for its owner's eyes only
      if (ctx.limited(req, 'profile-code', 30)) return ctx.fail(res, 429, SLOW_DOWN);
      const c = codeState(url.searchParams.get('kod'));
      if (c.state !== 'ok') return ctx.send(res, 200, { signedIn: true, state: c.state, message: CODE_TEXT[c.state] }, noStore);
      const before = linkOf(c.mc);
      const moving = Boolean(before) && before !== String(user.id);
      const full = before !== String(user.id) && accountsOf(user.id).length >= MAX_ACCOUNTS;
      return ctx.send(res, 200, {
        signedIn: true,
        state: 'ok',
        account: { mc: c.mc, name: c.name || nameOf(c.mc) },
        you: { name: displayName(user), avatar: avatarOf(user) },
        already: before === String(user.id),
        moving,
        full,
        // the same network the launcher asked from, nothing to move: the page links it without asking (see the top)
        auto: !before && !full && Boolean(c.net) && c.net === netKey(ctx.ip?.(req)),
        max: MAX_ACCOUNTS,
        until: c.until,
      }, noStore);
    }
    if (method !== 'POST') return ctx.fail(res, 405, 'Niedozwolona metoda');
    if (!user) return ctx.fail(res, 401, 'Najpierw zaloguj się przez Discord.');
    if (ctx.limited(req, 'profile-link', 10)) return ctx.fail(res, 429, SLOW_DOWN);
    const body = await ctx.jsonBody(req);
    const done = useCode(user, Object(body).kod);
    if (!done.already) changed([String(user.id), done.moved]);
    return ctx.send(res, 200, { linked: { mc: done.mc, name: done.name }, moved: Boolean(done.moved), already: done.already }, noStore);
  }
  return ctx.fail(res, 404, 'Nie znaleziono');
}

// ───────────── The launcher's API: /api/launcher/link…, /api/launcher/playtime ─────────────
const LAUNCHER_ROUTES = { 'link/start': ['POST'], link: ['GET', 'DELETE'], playtime: ['POST'] };

/** The HL1 session's account → { mc, name, until }; 401 without a running one. */
function launcherAccount(req) {
  const who = sessions.verify(req.headers[community.SESSION_HEADER]);
  if (!who) throw problem(401, 'Sesja launchera wygasła – zaloguj się ponownie.');
  return who;
}

/**
 * The paths above under /api/launcher/ (src/web/launcher.js asks here after the community). ctx: { send, fail, limited,
 * jsonBody, publicUrl, profileChanged, ip }. → true when the path was one of these.
 */
async function launcherApi(route, req, res, url, method, ctx) {
  if (!Object.hasOwn(LAUNCHER_ROUTES, route)) return false;
  if (!LAUNCHER_ROUTES[route].includes(method)) return ctx.fail(res, 405, 'Niedozwolona metoda'), true;
  const who = launcherAccount(req);
  const noStore = { 'cache-control': 'no-store' };
  if (route === 'link/start') {
    if (ctx.limited(req, 'launcher-link', 10)) return ctx.fail(res, 429, SLOW_DOWN), true;
    const { code, until } = issueCode(who, Date.now(), ctx.ip?.(req));
    return ctx.send(res, 200, { code, url: `${ctx.publicUrl?.() ?? ''}/profil/polacz?kod=${code}`, until }, noStore), true;
  }
  if (route === 'link') {
    if (method === 'DELETE') {
      if (ctx.limited(req, 'launcher-link', 10)) return ctx.fail(res, 429, SLOW_DOWN), true;
      const before = unlink(who.mc);
      if (before) Promise.resolve(ctx.profileChanged?.([before])).catch(() => null);
      return ctx.send(res, 200, { linked: false }, noStore), true;
    }
    const discord = linkOf(who.mc);
    if (!discord) return ctx.send(res, 200, { linked: false }, noStore), true;
    const u = siteUser(discord);
    return ctx.send(res, 200, { linked: true, discord: { name: displayName(u), avatar: launcherAvatar(u, ctx.publicUrl?.() ?? '') } }, noStore), true;
  }
  // playtime
  if (ctx.limited(req, 'launcher-playtime', 60)) return ctx.fail(res, 429, SLOW_DOWN), true;
  const body = await ctx.jsonBody(req, 1024);
  return ctx.send(res, 200, addPlaytime(who.mc, body.minutes), noStore), true;
}

module.exports = {
  PREFIX, MAX_ACCOUNTS, CODE_MS, ABOUT_MAX, PLAY_MAX, PLAY_DAY, PLAY_CALLS, LAUNCHER_ROUTES,
  api, launcherApi, playerPage, publicOf, linkOf, nameOf, accountsOf, allLinks, settingsOf, statsOf, meJson, saveSettings, cleanAbout,
  issueCode, codeState, useCode, unlink, isCode, netKey, addPlaytime, playtimeOf, skinOf, setSkinFetch, hours, head, esc,
  _codes: codes, _playCalls: playCalls, _skins: skins, _avatars: avatars,
};
