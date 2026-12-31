'use strict';

/**
 * Hammer+ – codes for the paid tier of Hammer Launcher, issued by the team with /hammerplus (src/commands/hammerplus.js).
 *
 * A code is signed for one Minecraft account (src/lib/plus.js): the nick is looked up at Mojang, the code is made, and
 * what was issued is written down – never the code itself, so the database holds nothing that works as a code:
 *
 *   db.guild(id).plusCodes = [{ id, mc, nick, exp, by, at }]
 *     id – the code's own ID (16 hex) · mc – the Minecraft UUID (32 hex) · nick – as Mojang spells it
 *     exp – unix seconds, 0 = never expires · by – the staff member's user ID · at – when it was issued (ms)
 *
 * The launcher checks codes offline. Hammer+ can still be taken from an account (takeAway – /admin → „Przedmioty” → „Sprawdź
 * gracza”, the owner, 30 December 2026): its records get takenAt, db.guild(id).plusTaken[mc] keeps the moment, and the website
 * refuses every code from before it from then on (plus.setRefused) – so nothing of Hammer+ works on the account, nobody sees it,
 * the role goes, and a launcher from 2.1.1 on deletes the code when the website tells it (an older one keeps only what it draws itself).
 */

const { env } = require('../env');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const plus = require('../lib/plus');
const { UserError, truncate, ts } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');

const MOJANG = 'https://api.mojang.com/users/profiles/minecraft/';
const NICK = /^[A-Za-z0-9_]{1,16}$/;
const TIMEOUT = 8_000;
const KEEP = 2000; // issued codes remembered per server – more only while more than that are still running
const KEEP_MOST = 50_000;
/**
 * The list within its limit: codes that have ended go first (the oldest of them), a running one never – its owner's
 * Hammer+ role, the extension of what they already have and „Hammer+ aktywne” all read it from here.
 */
function kept(list, now = Date.now()) {
  let over = list.length - KEEP;
  if (over <= 0) return list;
  const at = Math.floor(now / 1000);
  return list
    .filter((r) => {
      if (over <= 0 || (!r.takenAt && (r.exp === 0 || r.exp > at))) return true;
      over -= 1;
      return false;
    })
    .slice(-KEEP_MOST);
}
const MAX_DAYS = 3650;

const NO_CONNECTION = 'Nie udało się połączyć z Mojang, żeby sprawdzić ten nick – żaden kod nie został wystawiony. Spróbuj ponownie za chwilę.';
const unknownNick = (nick) => `Nie ma konta Minecraft o nicku **${nick}**. Sprawdź pisownię – Hammer+ działa na kontach premium (Java Edition).`;

/** Tests put their own fetch here (no network there); the bot uses the real one. */
let fetcher = null;
const setFetch = (fn) => (fetcher = fn ?? null);

/** What to do when the signing key is missing or broken – for every /hammerplus answer that needs it. */
function setupHelp() {
  const broken = plus.status() === 'invalid';
  return (
    `${broken ? '`HAMMER_PLUS_PRIVATE_KEY` w pliku `.env` jest nieprawidłowy – to musi być klucz Ed25519 (base64 z PKCS#8 DER).' : 'Hammer+ nie jest jeszcze skonfigurowany – w pliku `.env` brakuje klucza, którym bot podpisuje kody.'}\n` +
    // The launcher's installers carry the public key of the key that already exists – a new one would not work in them.
    (require('../lib/profile').launcher ? '**Masz już klucz** (jego klucz publiczny jest wbudowany w launcher)? Wklej do `.env` właśnie jego: `HAMMER_PLUS_PRIVATE_KEY=…` i uruchom bota ponownie – nowy klucz nie zadziała w zainstalowanych launcherach. Nowy tylko przy pierwszej konfiguracji:\n' : '') +
    '1. Uruchom w folderze bota `npm run plus-key` – wypisze gotową linię z nowym kluczem.\n' +
    '2. Wklej ją do `.env`: `HAMMER_PLUS_PRIVATE_KEY=…` (nikomu jej nie pokazuj) i uruchom bota ponownie.\n' +
    `3. \`${slash('hammerplus key')}\` pokaże wtedy klucz publiczny, który wpisujesz w Hammer Launcherze.`
  );
}

/** Throws the setup instructions when codes can't be signed. */
function requireKey() {
  if (!plus.ready()) throw new UserError(setupHelp());
}

/** "na zawsze" / "do <date> (<in 3 days>)" – how long a code works. */
const validity = (exp) => (exp === 0 ? 'na zawsze' : `do ${ts(exp * 1000, 'f')} (${ts(exp * 1000, 'R')})`);
const expired = (exp, now = Date.now()) => exp !== 0 && Math.floor(now / 1000) >= exp;
/** An issued code that gives nothing any more: it ended, or the owner took it back. */
const over = (c, now = Date.now()) => Boolean(c.takenAt) || expired(c.exp, now);

/**
 * A Minecraft nick → { mc (32 hex), nick (Mojang's spelling) }. Throws a UserError when there is no such account or
 * Mojang can't be reached. fetchFn: the fetch to use (default: the real one).
 */
async function lookup(nick, fetchFn = fetcher ?? globalThis.fetch) {
  const name = String(nick ?? '').trim();
  if (!NICK.test(name)) throw new UserError('Nick Minecraft ma najwyżej 16 znaków: litery, cyfry i podkreślenie (_).');
  let res;
  try {
    res = await fetchFn(`${MOJANG}${encodeURIComponent(name)}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
  } catch {
    throw new UserError(NO_CONNECTION);
  }
  if (res.status === 404 || res.status === 204) throw Object.assign(new UserError(unknownNick(name)), { missing: true }); // (missing: nobody has this nick – not „Mojang is away”)
  if (res.status === 429) throw new UserError('Mojang chwilowo ogranicza liczbę zapytań – żaden kod nie został wystawiony. Spróbuj ponownie za minutę.');
  if (!res.ok) throw new UserError(NO_CONNECTION);
  const body = await res.json().catch(() => null);
  const mc = plus.normalizeUuid(body?.id);
  if (!mc) throw new UserError(NO_CONNECTION);
  return { mc, nick: typeof body.name === 'string' && NICK.test(body.name) ? body.name : name };
}

const codes = (guildId) => db.guild(guildId).plusCodes;
let issuing = false; // a code is being made this very moment (grantKnown) – never one that was taken back
const find = (guildId, id) => codes(guildId).find((c) => c.id === id) ?? null;
/** The newest first. */
const recent = (guildId, limit = 15) => [...codes(guildId)].sort((a, b) => b.at - a.at).slice(0, limit);

/**
 * Issues a Hammer+ code for the account behind nick and writes down who got it. → { code, record }.
 * days: 0 = never expires. by: the staff member's user ID.
 */
async function grant(guildId, { nick, days, by, now = Date.now(), discordId = null }) {
  requireKey();
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) throw new UserError(`Podaj liczbę dni od 0 (na zawsze) do ${MAX_DAYS}.`);
  return grantKnown(guildId, { ...(await lookup(nick)), days, by, now, discordId });
}

/**
 * The same for an account that was already looked up ({ mc, nick } from lookup) – nothing here needs the network, so
 * a code for a paid website order can always be issued. source: where it came from ('website' for a Stripe purchase).
 * discordId: whose Discord account it is (the buyer on the website, or the user named in /hammerplus grant) – that
 * account gets the 💎 Hammer+ role while the Hammer+ runs (src/features/plusrole.js).
 */
function grantKnown(guildId, { mc, nick, days, by = null, now = Date.now(), source = null, discordId = null, ref = null }) {
  requireKey();
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) throw new UserError(`Podaj liczbę dni od 0 (na zawsze) do ${MAX_DAYS}.`);
  const account = { mc, nick };
  let code;
  let payload;
  try {
    code = plus.issue({ mc: account.mc, days, now });
    issuing = true; // (Hammer+ given again to an account it was taken from a moment ago: this code is not written down yet)
    payload = plus.verify(code, { now });
  } catch (err) {
    throw err instanceof plus.PlusError ? new UserError(err.message) : err;
  } finally {
    issuing = false;
  }
  const record = {
    id: payload.id, mc: payload.mc, nick: account.nick, exp: payload.exp, by: by ?? null, at: now, ...(source && { source }), ...(discordId && { discordId: String(discordId) }),
    ...(ref && { ref: String(ref).slice(0, 120) }), // what it was given for (a gift code's use) – grantOnce finds it again
  };
  const g = db.guild(guildId);
  g.plusCodes = kept([...g.plusCodes, record], now);
  db.save();
  return { code, record };
}

/**
 * Hammer+ for one thing given once – a gift code entered on an account (src/web/giftcodes.js): `ref` names it. Asked
 * again with the same ref (a redemption retried after a stop), the code written down then is built again – nothing is
 * added twice. Like a contest prize (src/features/profiles.js contestPrize), the days are added to the time the account
 * still has: a NEW code that ends exactly that much later (the launcher keeps the longer one). days 0: forever.
 * → { code, record, again } | { code: null, record: null, had: true } (the account has Hammer+ forever – nothing to add)
 */
function grantOnce(guildId, { mc, nick, days, ref, by = null, source = 'gift', discordId = null, now = Date.now() }) {
  requireKey();
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) throw new UserError(`Podaj liczbę dni od 0 (na zawsze) do ${MAX_DAYS}.`);
  const key = String(ref ?? '').slice(0, 120);
  if (!key) throw new UserError('Hammer+ bez klucza – nie wiadomo, za co jest.');
  const earlier = codes(guildId).find((c) => c.ref === key && c.mc === mc);
  if (earlier) {
    const iat = Math.floor(earlier.at / 1000);
    const was = earlier.exp === 0 ? 0 : Math.round((earlier.exp - iat) / 86_400);
    let code = null;
    try {
      code = plus.issue({ mc, days: was, now: earlier.at, id: earlier.id });
      if (plus.verify(code, { now }).exp !== earlier.exp) code = null; // written down differently – never guess
    } catch {
      code = null; // expired since: the record says it was given, the launcher fetches the account's newest code by itself
    }
    return { code, record: earlier, again: true };
  }
  const until = runningUntil(guildId, mc, now);
  if (until === 0) return { code: null, record: null, had: true };
  if (days === 0) return { ...grantKnown(guildId, { mc, nick, days: 0, by, now, source, discordId, ref: key }), again: false };
  const nowS = Math.floor(now / 1000);
  const end = Math.max(until || 0, nowS) + days * 86_400;
  const total = Math.min(MAX_DAYS, Math.ceil((end - nowS) / 86_400));
  const from = Math.min(now, (end - total * 86_400) * 1000);
  return { ...grantKnown(guildId, { mc, nick, days: total, by, now: from, source, discordId, ref: key }), again: false };
}

/**
 * Whose code is it and does it work? → { valid, payload, record, message }
 *   valid – signed by our key and not expired · payload – { id, mc, exp, iat } (also for an expired code)
 *   record – what this server wrote down when it issued it (null: issued elsewhere with the same key)
 *   message – why it doesn't work (Polish)
 */
function inspect(guildId, code, now = Date.now()) {
  requireKey();
  const text = String(code ?? '').replace(/[`\s]/g, ''); // pasted with its code block or a line break
  try {
    const payload = plus.verify(text, { now });
    return { valid: true, payload, record: find(guildId, payload.id), message: null };
  } catch (err) {
    if (!(err instanceof plus.PlusError)) throw err;
    return { valid: false, payload: err.payload, record: err.payload ? find(guildId, err.payload.id) : null, message: err.message };
  }
}

/** When the account's Hammer+ ends according to what was issued here: unix seconds, 0 = never, null = it has none running. */
function runningUntil(guildId, mc, now = Date.now()) {
  const live = codes(guildId).filter((c) => c.mc === mc && !over(c, now));
  if (!live.length) return null;
  return live.some((c) => c.exp === 0) ? 0 : Math.max(...live.map((c) => c.exp));
}

/**
 * The code that runs longest for the account, when it runs longer than `haveExp` (the code the launcher holds; 0 =
 * never; null = it holds none – a launcher on another computer signed in with the account, see src/web/launcher.js →
 * GET plus with X-Minecraft-Token) → { code (null: nothing longer), exp, until (runningUntil) } | null (no key).
 * Nothing new is issued: the code is rebuilt from what was written down when it was issued (same id, account, times
 * and key give the very same code – the one from the DM), or from a code a launcher reported holding (plusHeld keeps
 * its id and times – a code issued elsewhere with the same key), so the launcher can pick up a renewal, a referral
 * reward or the account's Hammer+ on a new computer by itself.
 */
function freshCode(guildId, mc, haveExp, now = Date.now()) {
  const have = haveExp === null ? -1 : haveExp;
  if (!plus.ready() || typeof mc !== 'string' || !Number.isInteger(have)) return null;
  const issued = codes(guildId)
    .filter((c) => c.mc === mc && !over(c, now) && Number.isInteger(c.at))
    .map((c) => ({ id: c.id, exp: c.exp, iat: Math.floor(c.at / 1000) }));
  const reported = Object.entries(held(guildId))
    .filter(([id, h]) => h.mc === mc && !expired(h.exp, now) && Number.isInteger(h.iat) && /^[0-9a-f]{16}$/.test(id))
    .map(([id, h]) => ({ id, exp: h.exp, iat: h.iat }));
  const live = [...issued, ...reported];
  const best = live.find((c) => c.exp === 0) ?? live.sort((a, b) => b.exp - a.exp)[0];
  const none = { code: null, exp: null, until: runningUntil(guildId, mc, now) ?? (best ? best.exp : null) };
  if (!best || have === 0 || (best.exp !== 0 && best.exp <= have)) return none;
  const days = best.exp === 0 ? 0 : Math.round((best.exp - best.iat) / 86_400);
  try {
    const code = plus.issue({ mc, days, now: best.iat * 1000, id: best.id });
    if (plus.verify(code, { now }).exp !== best.exp) return none; // written down differently than it was issued – never guess
    return { ...none, code, exp: best.exp };
  } catch {
    return none;
  }
}

// ───────────── Codes held in a launcher – what the 💎 Hammer+ role follows (src/features/plusrole.js) ─────────────
/**
 * A launcher (1.0.3+) tells the bot which code it holds and which Discord account the Discord app on that computer is
 * signed in to (src/web/launcher.js → PUT plus/holder): when the code is pasted, at start and every few hours. And it
 * says when the code is removed (DELETE plus). So the role is there for as long as the code runs and stays in the
 * launcher – also for a code handed out by the team without a Discord account, and for one this server did not write
 * down (issued elsewhere with the same key: the launcher's report carries the signed code).
 *
 *   db.guild(id).plusHeld = { "<code id>": { mc, exp (unix s, 0 = never), iat (unix s – the code can be signed again
 *   for its account on another computer, see freshCode), discord (user ID | null), at, seen (ms) } }
 *   a record of plusCodes gets removedAt (ms) when its account's code was removed from a launcher – that account's
 *   Hammer+ then gives nobody the role (the buyer's and the profile link's either) until a code of it is reported held
 *   again, or a new one is issued for it.
 *
 * A held code that no launcher has reported for HELD_STALE_MS (the launcher was uninstalled, the computer is gone…)
 * stops giving the role; the next report brings it back.
 *
 *   db.guild(id).plusDiscord = { "<Minecraft account>": { discord (user ID), at (ms – a launcher's last word) } }
 *   Which Discord account stands beside a Minecraft account – from the report above and from its sign-in in the launcher.
 *   Discord is often closed at the very moment Hammer+ comes (a present for a new player, a start before Discord's own):
 *   „no Discord app found” then means „not known now”, never „nobody's” (the owner, 31 December: three days of Hammer+ on
 *   trial and no role). Forgotten like a held code, HELD_STALE_MS after the last word.
 */
const HELD_STALE_MS = 30 * 86_400_000;
const HELD_MAX = 5000;
const DISCORD_ID = /^\d{17,20}$/;
const held = (guildId) => {
  const g = db.guild(guildId);
  if (!g.plusHeld || typeof g.plusHeld !== 'object' || Array.isArray(g.plusHeld)) g.plusHeld = {};
  return g.plusHeld;
};
const stale = (h, now = Date.now()) => !Number.isFinite(h?.seen) || now - h.seen > HELD_STALE_MS;
const beside = (guildId) => {
  const g = db.guild(guildId);
  if (!g.plusDiscord || typeof g.plusDiscord !== 'object' || Array.isArray(g.plusDiscord)) g.plusDiscord = {};
  return g.plusDiscord;
};

/** The Discord account a launcher last named beside this Minecraft account → its user ID | null (never, or too long ago). */
function discordOf(guildId, mc, now = Date.now()) {
  const known = Object.hasOwn(beside(guildId), mc) ? beside(guildId)[mc] : null;
  return known && now - known.at <= HELD_STALE_MS ? known.discord : null;
}

/** A launcher signed in to this Minecraft account named the Discord account beside it. → the one known before, when another; else null. */
function noteDiscord(guildId, mc, discord, now = Date.now()) {
  if (!/^[0-9a-f]{32}$/.test(String(mc)) || !DISCORD_ID.test(String(discord ?? ''))) return null;
  const list = beside(guildId);
  const before = discordOf(guildId, mc, now);
  for (const [key, k] of Object.entries(list)) if (!(now - k?.at <= HELD_STALE_MS)) delete list[key];
  list[mc] = { discord: String(discord), at: now };
  const keys = Object.keys(list);
  if (keys.length > HELD_MAX) keys.sort((a, b) => list[a].at - list[b].at).slice(0, keys.length - HELD_MAX).forEach((k) => delete list[k]);
  db.save();
  return before !== null && before !== String(discord) ? before : null;
}

/**
 * A launcher holds this code (payload of a verified, running code: { id, mc, exp }) and the Discord app on its computer
 * is signed in to `discord` (a user ID, or null – no Discord app found: then the one known before stays). → { previous
 * (the Discord ID this code gave the role to before, when another one), discord (the one it gives it to now) }. Clears removedAt of the account's records: Hammer+ is back in a launcher.
 */
function hold(guildId, { id, mc, exp, iat }, discord, now = Date.now()) {
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(String(mc)) || !Number.isInteger(exp)) throw new UserError('Nieprawidłowy kod Hammer+.');
  const list = held(guildId);
  const before = list[id] ?? null;
  const known = discordOf(guildId, mc, now);
  const who = DISCORD_ID.test(String(discord ?? '')) ? String(discord) : before?.discord ?? known;
  if (who) noteDiscord(guildId, mc, who, now);
  // Pruned here, not by a timer: ended codes, then the longest unseen, when there are too many.
  for (const [key, h] of Object.entries(list)) if (expired(h.exp, now)) delete list[key];
  list[id] = { mc, exp, ...(Number.isSafeInteger(iat) && iat >= 0 && { iat }), discord: who, at: before?.at ?? now, seen: now };
  const keys = Object.keys(list);
  if (keys.length > HELD_MAX) keys.sort((a, b) => list[a].seen - list[b].seen).slice(0, keys.length - HELD_MAX).forEach((k) => delete list[k]);
  for (const c of codes(guildId)) if (c.mc === mc && c.removedAt) delete c.removedAt;
  db.save();
  return { previous: [before?.discord, known].find((d) => d && d !== who) ?? null, discord: who };
}

/**
 * The account's code was removed from a launcher (payload of a genuine code, also an expired one): none of the
 * account's codes gives the role any more. → the Discord IDs that may lose it (to sync).
 */
function release(guildId, { mc }, now = Date.now()) {
  const ids = new Set();
  const list = held(guildId);
  for (const [key, h] of Object.entries(list)) {
    if (h.mc !== mc) continue;
    if (h.discord) ids.add(h.discord);
    delete list[key];
  }
  for (const c of codes(guildId)) {
    if (c.mc !== mc || over(c, now)) continue;
    c.removedAt = now;
    if (c.discordId) ids.add(c.discordId);
  }
  const known = discordOf(guildId, mc, now);
  if (known) ids.add(known);
  db.save();
  return [...ids];
}

/** When the owner took Hammer+ from the account (ms) – null: never. */
const takenAt = (guildId, mc) => (Object.hasOwn(db.guild(guildId).plusTaken, mc) ? db.guild(guildId).plusTaken[mc] : null);
/** Is this genuine code ({ id, mc, iat }) one the owner took back? A code written down here says so itself; any other by its time. */
function isTaken(guildId, { id, mc, iat }) {
  const at = issuing ? null : takenAt(guildId, mc);
  if (at === null) return false;
  const record = find(guildId, id);
  return record ? Boolean(record.takenAt) : iat * 1000 <= at;
}
plus.setRefused((payload) => db.allGuildIds().some((id) => isTaken(id, payload)));

/**
 * Hammer+ taken from an account: every code it has stops working at once, whatever it came from; a new one given later works.
 * → { until (what it had: unix s, 0 = forever), discord: the IDs that may lose the 💎 role } | null (it has no Hammer+)
 */
function takeAway(guildId, mc, now = Date.now()) {
  const g = db.guild(guildId);
  const reported = Object.values(held(guildId)).filter((h) => h.mc === mc && !expired(h.exp, now));
  const until = runningUntil(guildId, mc, now) ?? (reported.length ? (reported.some((h) => h.exp === 0) ? 0 : Math.max(...reported.map((h) => h.exp))) : null);
  if (until === null) return null;
  const discord = release(guildId, { mc }, now);
  for (const c of codes(guildId)) if (c.mc === mc) c.takenAt ??= now;
  g.plusTaken[mc] = now;
  db.save();
  return { until, discord };
}

/**
 * Who has Hammer+ that gives the role now → { discord: Set of user IDs, accounts: Set of Minecraft UUIDs } – the
 * accounts for the profile links. Running, not removed from a launcher; held codes also not stale.
 */
function roleHolders(guildId, now = Date.now()) {
  const discord = new Set();
  const accounts = new Set();
  for (const c of codes(guildId)) {
    if (over(c, now) || c.removedAt) continue;
    accounts.add(c.mc);
    if (c.discordId) discord.add(c.discordId);
  }
  for (const h of Object.values(held(guildId))) {
    if (expired(h.exp, now) || stale(h, now)) continue;
    accounts.add(h.mc);
    if (h.discord) discord.add(h.discord);
  }
  for (const mc of accounts) {
    const known = discordOf(guildId, mc, now);
    if (known) discord.add(known);
  }
  return { discord, accounts };
}

/**
 * Everybody whose Hammer+ runs now: Map(Minecraft account → the nickname it was written down with, null when unknown).
 * Codes issued here and codes a launcher reported holding (issued elsewhere with the same key); nothing of a code that was
 * taken out of a launcher by hand. For the H+ badge, which follows the account and not the game it plays.
 */
function holders(guildId, now = Date.now()) {
  const out = new Map();
  for (const c of [...codes(guildId)].sort((a, b) => a.at - b.at)) if (c.mc && !over(c, now) && !c.removedAt) out.set(c.mc, c.nick ?? out.get(c.mc) ?? null);
  for (const h of Object.values(held(guildId))) if (h.mc && !expired(h.exp, now) && !stale(h, now) && !out.has(h.mc)) out.set(h.mc, null);
  return out;
}

/** The next moment the role may have to go from somebody (a code ends, a held code goes stale): ms, or null. */
function nextRoleChange(guildId, now = Date.now()) {
  const times = [];
  for (const c of codes(guildId)) if (c.exp && !over(c, now) && !c.removedAt) times.push(c.exp * 1000);
  for (const h of Object.values(held(guildId))) {
    if (expired(h.exp, now) || stale(h, now)) continue;
    if (h.exp) times.push(h.exp * 1000);
    times.push(h.seen + HELD_STALE_MS);
  }
  return times.length ? Math.min(...times) : null;
}

/** Whether anything at all can give the role (so the sweep can skip a server that sells no Hammer+ yet). */
const anyRoleSource = (guildId) => codes(guildId).some((c) => c.discordId) || Object.keys(held(guildId)).length > 0 || Object.keys(beside(guildId)).length > 0;

/** How many Minecraft accounts have Hammer+ running right now. */
const activeAccounts = (guildId, now = Date.now()) => new Set(codes(guildId).filter((c) => !over(c, now)).map((c) => c.mc)).size;

/** One line of /hammerplus list: "🟢 `Notch` · na zawsze · wystawiony przez <@1> · 2 dni temu". */
function line(record, now = Date.now()) {
  const gone = over(record, now);
  const from =
    record.source === 'website' ? `kupiony na stronie${record.by ? ` przez <@${record.by}>` : ''}`
      : record.source === 'referral' ? `nagroda za polecenie${record.discordId ? ` dla <@${record.discordId}>` : ''}` // „Zaproś znajomego”
        : record.source === 'contest' ? `nagroda w konkursie${record.discordId ? ` dla <@${record.discordId}>` : ''}` // the screenshot contest (/konkurs)
        : record.source === 'gift' ? 'z kodu-prezentu' // a gift code entered in the launcher (src/web/giftcodes.js)
        : `wystawiony przez ${record.by ? `<@${record.by}>` : 'bota'}`;
  return `${gone ? '⌛' : '🟢'} \`${truncate(record.nick, 20)}\` · ${record.takenAt ? `zabrany ${ts(record.takenAt, 'R')}` : gone ? `wygasł ${ts(record.exp * 1000, 'R')}` : validity(record.exp)} · ${from} · ${ts(record.at, 'R')}`;
}

/** The start-up line about the signing key – null when all is well (or on the shop server, which sells no Hammer+). */
function keyWarning(launcher = require('../lib/profile').launcher) {
  if (env.plusPrivateKey && !plus.ready()) return '🔨 Hammer+: HAMMER_PLUS_PRIVATE_KEY w .env jest nieprawidłowy (potrzebny klucz Ed25519: base64 z PKCS#8 DER) – wygeneruj nowy: npm run plus-key';
  // The Hammer Launcher server sells Hammer+: without the key nothing issues a code and the website doesn't sell it.
  if (!env.plusPrivateKey && launcher) {
    return '🔨 Hammer+: brak HAMMER_PLUS_PRIVATE_KEY w .env – Hammer+ nie jest w sprzedaży na stronie, a bot nie wystawi żadnego kodu (/hammerplus nadaj, nagrody z giveawayów). ' +
      'Wklej klucz, którego klucz publiczny jest wbudowany w launcher – nowy klucz z npm run plus-key nie zadziała w zainstalowanych launcherach.';
  }
  return null;
}

hooks.on('ready', () => {
  const warning = keyWarning();
  if (warning) console.warn(warning);
});

module.exports = { lookup, grant, grantKnown, grantOnce, runningUntil, freshCode, activeAccounts, inspect, codes, find, recent, line, validity, expired, setupHelp, requireKey, setFetch, keyWarning, MAX_DAYS, KEEP, kept, hold, release, takeAway, takenAt, roleHolders, holders, nextRoleChange, anyRoleSource, held, discordOf, noteDiscord, HELD_STALE_MS };
