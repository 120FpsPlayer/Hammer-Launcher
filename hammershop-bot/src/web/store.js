'use strict';

/**
 * The website's own JSON database (data/web.json): users, sessions and orders – and what Hammer Launcher keeps online
 * (cloud sync, capes). Writes go to a temp file first and are then renamed, so a crash never leaves half a file. Fine for
 * a shop – thousands of orders, not millions.
 *
 * users[discordId]  = { id, name, username, avatar, createdAt, lastSeenAt }
 * sessions[token]   = { userId, createdAt, expiresAt }
 * orders[id]        = { id, userId, kind ('products'), items [{ id, name, price, quantity }], amount, currency,
 *                       status ('pending'|'paid'|'expired'|'failed'), stripe_id, requestId, created, paidAt,
 *                       delivery, ticketNumber, ticketUrl, delivered, email (the buyer's address from Stripe's page),
 *                       mails { buyer, owner: { state ('pending'|'sent'|'failed'|'off'|'none'), to, reason, at } },
 *                       dm (Hammer+: the code reached the buyer's Discord DMs) }
 * cloud[mc]         = { updatedAt (ms), data {…} } – a Hammer+ account's synced launcher data (mc: Minecraft UUID, 32 hex)
 * capes[mc]         = { cape, exp, updatedAt } – the cape a Hammer+ account picked; exp: when its Hammer+ ends (unix
 *                       seconds, 0 = never) – the cape is shown to others only until then
 * cosmetics[mc]     = { wings, halo, haloStyle?, hat, pet?, trail?, sword?, pickaxe?, bow?, exp, updatedAt } – the cosmetics
 *                       (Dodatki; sword / pickaxe / bow: item skins) a Hammer+ account wears,
 *                       shown like its cape until exp (pet only when one is worn); the key is there only once somebody
 *                       has worn any
 *
 * What the admin panel (src/web/admin.js) manages – Hammer Launcher shows it:
 * news[]            = { id, title, body, tag, url, image, pinned, at (ms), by (Discord user ID), discord (message link) }
 * alert             = { id, level ('info'|'warning'|'critical'), text, url, until (ms | null), at, by } | null
 * releases          = { current (version | null), list [{ version, file, size, sha512, blockmap, signature, notes,
 *                       minVersion, at, by, downloads }], gone } – the installers themselves are files in data/releases/;
 *                       gone: downloads of releases no longer on the list (deleted in the panel or pushed out by newer
 *                       ones) – they stay in the „📥 Pobrania” total (downloadsTotal)
 * plusPlans[]       = { id, name, days (0 = forever), price (smallest currency unit) } – Hammer+ as sold on the website
 * offers            = { list, subs, credited } – „Oferty i subskrypcje” (src/web/offers.js); orders of an offer have
 *                       kind 'offer' and offer { id, name, monthly, gives, mc, nick }; access to Hammer Boost: kind 'boost'
 *                       and boost { plan, device, monthly, code } (src/web/boost.js)
 * stats             = { downloads { 'YYYY-MM-DD': n }, launches { 'YYYY-MM-DD': { total, unique, versions { v: n } } } }
 *                       – total: how often launchers asked for news, unique: how many different launchers (addresses)
 *                       were seen that day, versions: which version each of them ran. No addresses, no accounts: only
 *                       counts (the last 90 days are kept)
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('../lib/db');

const FILE = () => path.join(db.dataDir, 'web.json'); // next to the bot's db.json
const SESSION_DAYS = 30;

const STATS_DAYS = 90;
const MAX_NEWS = 100;
const MAX_RELEASES = 30;

const empty = () => ({ users: {}, sessions: {}, orders: {}, cloud: {}, capes: {}, news: [], alert: null, releases: { current: null, list: [], gone: 0 }, plusPlans: [], stats: { downloads: {}, launches: {} } });
let state = empty();
let loaded = false; // load() ran in this process – only then may anybody write (a save before it would wipe web.json)
let timer = null;

/**
 * The file as it last was when it could be read – at the start, then refreshed once an hour while saving: what load()
 * falls back to when web.json is damaged.
 */
const SPARE = () => `${FILE()}.bak`;
const SPARE_EVERY = 3_600_000;
let diskGood = false; // web.json on disk is known to be whole (read at the start, or written by this process)
let spareAt = 0;
function keepSpare() {
  try {
    fs.copyFileSync(FILE(), SPARE());
    spareAt = Date.now();
  } catch {
    // no spare copy this time – the file itself is fine
  }
}
/**
 * web.json → what it holds. A damaged file (cut off by a full disk or a power cut) must not keep the site from
 * starting: it is put aside as web.json.broken-<time> and the copy from the last good start is used; without one the
 * site starts empty. The console says which, in plain words. → the parsed file | null (no file, or nothing readable)
 */
function readFile() {
  diskGood = false;
  if (!fs.existsSync(FILE())) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('to nie jest obiekt JSON');
    diskGood = true;
    keepSpare();
    return raw;
  } catch (err) {
    const aside = `${FILE()}.broken-${Date.now()}`;
    try {
      fs.copyFileSync(FILE(), aside);
    } catch {
      // the damaged file stays where it is until the first save
    }
    let spare = null;
    try {
      spare = JSON.parse(fs.readFileSync(SPARE(), 'utf8'));
    } catch {
      // no copy from an earlier start
    }
    console.error(
      `💾 Plik data/web.json (konta, zamówienia, wersje launchera, aktualności) jest uszkodzony: ${err.message}. Jego kopia: data/${path.basename(aside)}. ` +
        (spare ? 'Strona startuje z ostatniej dobrej kopii (data/web.json.bak, najwyżej sprzed godziny) – sprawdź w panelu ostatnie zamówienia i wersję launchera.' : 'Nie ma wcześniejszej kopii – strona startuje pusta. Przywróć plik z kopii zapasowej albo wgraj wersję launchera ponownie w panelu.'),
    );
    return spare && typeof spare === 'object' && !Array.isArray(spare) ? spare : null;
  }
}

/**
 * The downloads of releases that are no longer listed. Before `gone` was kept, deleting a release took its downloads
 * out of the total (16 December: 39 → 12 after old installers were deleted): those come back once from the downloads
 * per day – every download is counted there and on its release at the same time (countDownload), and the launcher is
 * younger than the 90 days kept – so the total is the downloads per day again.
 */
function goneOf(raw) {
  if (Number.isInteger(raw.releases?.gone) && raw.releases.gone >= 0) return raw.releases.gone;
  const sum = (values) => values.reduce((s, n) => s + (Number(n) || 0), 0);
  const listed = sum((Array.isArray(raw.releases?.list) ? raw.releases.list : []).map((r) => r?.downloads));
  const gone = Math.max(0, sum(Object.values(raw.stats?.downloads ?? {})) - listed);
  if (gone) console.log(`[web] Licznik pobrań: ${gone} pobrań usuniętych wersji wraca do sumy.`);
  return gone;
}

function load() {
  fs.mkdirSync(db.dataDir, { recursive: true });
  state = empty();
  const raw = readFile();
  if (raw) {
    state = {
      users: raw.users ?? {}, sessions: raw.sessions ?? {}, orders: raw.orders ?? {}, cloud: raw.cloud ?? {}, capes: raw.capes ?? {},
      news: Array.isArray(raw.news) ? raw.news : [],
      alert: raw.alert ?? null,
      releases: { current: raw.releases?.current ?? null, list: Array.isArray(raw.releases?.list) ? raw.releases.list : [], gone: goneOf(raw) },
      plusPlans: Array.isArray(raw.plusPlans) ? raw.plusPlans : [],
      stats: { downloads: raw.stats?.downloads ?? {}, launches: raw.stats?.launches ?? {} },
    };
    state.referrals = raw.referrals ?? null; // „Zaproś znajomego” – see its block below
    if (raw.cosmetics) state.cosmetics = raw.cosmetics; // Dodatki – see setCosmetics
    if (Array.isArray(raw.announcements)) state.announcements = raw.announcements; // the panel's „Ogłoszenia” – see its block below
    if (Array.isArray(raw.messages)) state.messages = raw.messages; // the contact form's messages – see their block below
    if (raw.status && typeof raw.status === 'object') state.status = raw.status; // „Status usług” – see its block below
    if (raw.codes && typeof raw.codes === 'object') state.codes = raw.codes; // „Kody” – promo codes and items on a code (src/web/codes.js)
    if (raw.shop && typeof raw.shop === 'object') state.shop = raw.shop; // „Sklep” – młotki, the wallets and the price list (src/web/shop.js)
    if (raw.offers && typeof raw.offers === 'object') state.offers = raw.offers; // „Oferty i subskrypcje” – offers for real money (src/web/offers.js)
    if (raw.serverAddresses && typeof raw.serverAddresses === 'object') state.serverAddresses = raw.serverAddresses; // „Mój serwer” under its own name (src/web/serveraddress.js)
    if (raw.season && typeof raw.season === 'object') state.season = raw.season; // „Motyw sezonowy” – see getSeason
    if (raw.premiere && typeof raw.premiere === 'object') state.premiere = raw.premiere; // „Premiera” – see getPremiere
    if (raw.community && typeof raw.community === 'object') state.community = raw.community; // the launcher's community – see its block below
    if (raw.activity && Array.isArray(raw.activity.items)) state.activity = { rev: Number(raw.activity.rev) || 0, items: raw.activity.items }; // „Dziennik zmian” – see its block below
  }
  // Old sessions out.
  const now = Date.now();
  for (const [token, s] of Object.entries(state.sessions)) if (s.expiresAt < now) delete state.sessions[token];
  loaded = true;
}

let lastWriteMs = 0; // how long the last write took – a big file is written less often (save below)
function flush() {
  clearTimeout(timer);
  timer = null;
  slow = false;
  const started = Date.now();
  const tmp = `${FILE()}.${process.pid}.tmp`;
  // One line, no indentation: with thousands of accounts the file is several megabytes and writing it stops every
  // request for as long as it takes – half the size is half the wait.
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(state));
    try {
      fs.fsyncSync(fd); // onto the disk for real before it takes the old file's place (the hosting's crash, a power cut)
    } catch {
      // a file system without fsync – the write itself is done
    }
  } finally {
    fs.closeSync(fd);
  }
  if (diskGood && Date.now() - spareAt > SPARE_EVERY) keepSpare(); // the whole file that is being replaced
  fs.renameSync(tmp, FILE());
  diskGood = true;
  lastWriteMs = Date.now() - started;
}
let failures = 0;
/**
 * The timed write. A file that cannot be written (a full disk, no permission) must not take the bot down: the data
 * stays in memory, the console says why, and the write is tried again a little later.
 */
function flushSoon() {
  try {
    flush();
    if (failures) console.log('💾 Baza strony (web.json) znowu się zapisuje.');
    failures = 0;
  } catch (err) {
    failures += 1;
    if (failures === 1 || failures % 20 === 0) console.warn(`💾 Nie udało się zapisać bazy strony (web.json): ${err.code ?? ''} ${err.message} – ${err.code === 'ENOSPC' ? 'na dysku serwera zabrakło miejsca' : 'sprawdź dysk i uprawnienia'}. Dane są w pamięci, próbuję ponownie.`);
    try {
      fs.rmSync(`${FILE()}.${process.pid}.tmp`, { force: true });
    } catch {
      // nothing to clean up
    }
    timer = setTimeout(flushSoon, Math.min(60_000, 2000 * failures));
    timer.unref?.();
  }
}
let slow = false; // the waiting write is one of the unhurried ones (counters)
/** Changes are written 0.2 s later, together; a file that takes long to write – at most about a tenth of the time (up to 3 s apart). */
const SAVE_MS = 200;
const save = () => {
  if (timer && !slow) return;
  clearTimeout(timer);
  slow = false;
  timer = setTimeout(flushSoon, Math.min(3000, Math.max(SAVE_MS, lastWriteMs * 10)));
};
/** For counters that change with every launcher start: written within half a minute, not on every request. */
const saveLater = () => {
  if (timer) return;
  slow = true;
  timer = setTimeout(flushSoon, 30_000);
  timer.unref?.();
};

// ── Users & sessions ──
function upsertUser(discordUser) {
  const id = String(discordUser.id);
  const now = Date.now();
  const user = state.users[id] ?? { id, createdAt: now };
  user.username = discordUser.username;
  user.name = discordUser.global_name || discordUser.username;
  user.avatar = discordUser.avatar ?? null;
  user.lastSeenAt = now;
  state.users[id] = user;
  save();
  return user;
}

let sessionsSwept = Date.now();
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  // Sessions that have ended go out once an hour too – not only at the start: the file is written whole on every change.
  if (now - sessionsSwept > 3_600_000) {
    sessionsSwept = now;
    for (const [old, s] of Object.entries(state.sessions)) if (s.expiresAt < now) delete state.sessions[old];
  }
  state.sessions[token] = { userId, createdAt: Date.now(), expiresAt: Date.now() + SESSION_DAYS * 86_400_000 };
  save();
  return token;
}

function sessionUser(token) {
  const s = token && state.sessions[token];
  if (!s) return null;
  if (s.expiresAt < Date.now()) {
    delete state.sessions[token];
    save();
    return null;
  }
  return state.users[s.userId] ?? null;
}

function endSession(token) {
  if (token && state.sessions[token]) {
    delete state.sessions[token];
    save();
  }
}

// ── Orders ──
const orderId = () => `HS-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

/**
 * consentAt: when the buyer ticked „Chcę dostać zakup od razu…” (ms – src/web/consent.js); left out for an order
 * without that box (the HammerShop basket, a pack from a launcher older than 2.0.1).
 */
function createOrder({ userId, kind, items, amount, currency, requestId, plus = null, promo = null, hammers = null, offer = null, boost: access = null, consentAt = null }) {
  const order = { id: orderId(), userId, kind, items, amount, currency, status: 'pending', stripe_id: null, requestId, created: Math.floor(Date.now() / 1000), paidAt: null, ...(plus && { plus }), ...(promo && { promo }), ...(hammers && { hammers }), ...(offer && { offer }), ...(access && { boost: access }), ...(Number.isInteger(consentAt) && consentAt > 0 && { consentAt }) };
  state.orders[order.id] = order;
  save();
  return order;
}

const getOrder = (id) => state.orders[id] ?? null;
const orderByStripe = (stripeId) => Object.values(state.orders).find((o) => o.stripe_id === stripeId) ?? null;
const orderByRequest = (userId, requestId) => Object.values(state.orders).find((o) => o.userId === userId && o.requestId === requestId) ?? null;
const ordersOf = (userId) => Object.values(state.orders).filter((o) => o.userId === userId).sort((a, b) => b.created - a.created);

function updateOrder(id, patch) {
  const order = state.orders[id];
  if (!order) return null;
  Object.assign(order, patch);
  save();
  return order;
}

/** Paid → the order is marked once. Returns { order, first } (first = just now). */
function markPaid(id, extra = {}) {
  const order = state.orders[id];
  if (!order) return { order: null, first: false };
  if (order.status === 'paid') return { order, first: false };
  Object.assign(order, extra, { status: 'paid', paidAt: Date.now() });
  save();
  return { order, first: true };
}

// ── Hammer Launcher: cloud sync and capes, one entry per Minecraft account (src/web/launcher.js) ──
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : null);
/** Hammer+ that ends at a is still running after one that ends at b (0 = never ends). */
const outlasts = (a, b) => b !== 0 && (a === 0 || a > b);
const running = (exp, now = Date.now()) => exp === 0 || exp * 1000 > now;

const cloudOf = (mc) => own(state.cloud, mc);

/** Stores the account's data. → { updatedAt, data } – updatedAt always moves forward, so it works as a version. */
function saveCloud(mc, data) {
  const entry = { updatedAt: Math.max(Date.now(), (cloudOf(mc)?.updatedAt ?? 0) + 1), data };
  state.cloud[mc] = entry;
  save();
  return entry;
}

/**
 * The account picks a cape (null takes it off). exp: when the Hammer+ code it was set with ends (0 = never).
 * free: one of the capes for everybody – shown for as long as it is picked, Hammer+ or not. design: the code of a
 * designed cape (cape 'design', Kreator peleryny – checked by the caller). item: a cape the account holds through a code
 * („Mam kod”, src/web/codes.js) or bought – exp is when that runs out, exactly; GET capes checks it is still held.
 */
function setCape(mc, cape, exp, { free = false, design = null, item = false } = {}) {
  const before = own(state.capes, mc);
  if (cape == null) delete state.capes[mc];
  else if (free) state.capes[mc] = { cape, exp: 0, free: true, updatedAt: Date.now() };
  else if (item) state.capes[mc] = { cape, ...(design && { design }), exp, item: true, updatedAt: Date.now() };
  else state.capes[mc] = { cape, ...(design && { design }), exp: before && !before.free && outlasts(before.exp, exp) ? before.exp : exp, updatedAt: Date.now() }; // a longer code seen earlier still counts
  save();
  return cape ?? null;
}

/** The account showed a working Hammer+ code that ends at exp – a renewed code keeps its cape and cosmetics visible. */
function seenPlus(mc, exp) {
  const entry = own(state.capes, mc);
  const look = state.cosmetics ? own(state.cosmetics, mc) : null;
  let changed = false;
  if (entry && !entry.free && !entry.item && outlasts(exp, entry.exp)) {
    entry.exp = exp;
    changed = true;
  }
  if (look && !look.item && outlasts(exp, look.exp)) {
    look.exp = exp;
    changed = true;
  }
  if (changed) save();
}

/** The owner took Hammer+ from the account: what was put on with it is no longer shown to others (what it owns comes back when its launcher tells the look again). */
function endPlus(mc) {
  const entry = own(state.capes, mc);
  const look = state.cosmetics ? own(state.cosmetics, mc) : null;
  if (entry && !entry.free && !entry.item) entry.exp = 1;
  if (look && !look.item) look.exp = 1;
  save();
}

/** The cape others see on this account – null without one, or once its Hammer+ has run out. */
function capeOf(mc, now = Date.now()) {
  const entry = own(state.capes, mc);
  return entry && running(entry.exp, now) ? entry.cape : null;
}

/** The code of the account's designed cape (Kreator peleryny) – null without one or once its Hammer+ has run out. */
function capeDesignOf(mc, now = Date.now()) {
  const entry = own(state.capes, mc);
  return entry && entry.cape === 'design' && typeof entry.design === 'string' && running(entry.exp, now) ? entry.design : null;
}

/**
 * Dodatki: the account wears these cosmetics – { wings, halo, haloStyle, hat, pet, trail, sword, pickaxe, bow } (ids
 * already checked; null / nothing takes them off; haloStyle: which halo – the golden 'halo' when left out; sword,
 * pickaxe, bow: item skins). exp: when the Hammer+ code they were set with ends (0 = never) – a longer code seen earlier
 * still counts. → what is stored: { wings, halo, haloStyle, hat, pet, trail?, skins? }.
 */
function setCosmetics(mc, look, exp, { item = false } = {}) {
  const before = state.cosmetics ? own(state.cosmetics, mc) : null;
  const wings = look?.wings || null;
  const hat = look?.hat || null;
  const pet = look?.pet || null;
  const trail = look?.trail || null;
  const skins = itemSkinsOf(look);
  const halo = look?.halo === true;
  const haloStyle = halo ? look?.haloStyle || 'halo' : null;
  if (!wings && !halo && !hat && !pet && !trail && !skins) {
    if (before) delete state.cosmetics[mc];
  } else {
    // item: worn without Hammer+, through codes – exp is exactly when the first of them runs out (GET capes checks them)
    (state.cosmetics ??= {})[mc] = { wings, halo, ...(haloStyle && haloStyle !== 'halo' && { haloStyle }), hat, ...(pet && { pet }), ...(trail && { trail }), ...skins, exp: !item && before && !before.item && outlasts(before.exp, exp) ? before.exp : exp, ...(item && { item: true }), updatedAt: Date.now() };
  }
  save();
  return { wings, halo, haloStyle, hat, pet, ...(trail && { trail }), ...skins };
}

/**
 * The cosmetics others see on this account – { wings?, halo?, haloStyle?, hat?, pet? } with only what it wears; null
 * without any or once its Hammer+ has run out. A halo is always `halo: true` (all Hammer Clients show one) and its style
 * when it is not the golden one (newer clients show that one).
 */
/** Were the account's cape / cosmetics picked through codes (not Hammer+)? Then GET capes checks they are still held. */
const wornThroughCodes = (mc) => ({ cape: Boolean(own(state.capes, mc)?.item), look: Boolean(state.cosmetics && own(state.cosmetics, mc)?.item) });

function cosmeticsOf(mc, now = Date.now()) {
  const entry = state.cosmetics ? own(state.cosmetics, mc) : null;
  if (!entry || !running(entry.exp, now)) return null;
  return {
    ...(entry.wings && { wings: entry.wings }),
    ...(entry.halo && { halo: true }),
    ...(entry.halo && entry.haloStyle && { haloStyle: entry.haloStyle }),
    ...(entry.hat && { hat: entry.hat }),
    ...(entry.pet && { pet: entry.pet }),
    ...(entry.trail && { trail: entry.trail }),
    ...itemSkinsOf(entry),
  };
}

/**
 * The slots of a look that came after the first ones – the item skins (sword, pickaxe, bow, shield, axe, trident, rod), the
 * style (title, entrance, walk, pose) and the wardrobe (shirt,
 * pants, shoes, hands, neck, face, back, aura) and what one travels with (elytra, boat, horse; ids already checked) – with only what is worn; null for none.
 */
const ITEM_SKIN_SLOTS = ['sword', 'pickaxe', 'bow', 'shield', 'axe', 'trident', 'rod', 'elytra', 'boat', 'horse', 'title', 'entrance', 'walk', 'pose', 'shirt', 'pants', 'shoes', 'hands', 'neck', 'face', 'back', 'aura'];
function itemSkinsOf(look) {
  const out = {};
  for (const slot of ITEM_SKIN_SLOTS) if (typeof look?.[slot] === 'string' && look[slot]) out[slot] = look[slot];
  return Object.keys(out).length ? out : null;
}

// ── The admin panel's content: news, the alert bar, launcher releases, Hammer+ plans ──
const newId = (prefix) => `${prefix}_${crypto.randomBytes(5).toString('hex')}`;

/** Pinned first, then the newest. */
const newsList = () => [...state.news].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.at - a.at);
const getNews = (id) => state.news.find((n) => n.id === id) ?? null;

function addNews(fields) {
  const item = { id: newId('n'), title: '', body: '', tag: null, url: null, image: null, pinned: false, by: null, discord: null, ...fields, at: fields.at ?? Date.now() };
  state.news = [...state.news, item].sort((a, b) => a.at - b.at).slice(-MAX_NEWS);
  save();
  return item;
}

function updateNews(id, patch) {
  const item = getNews(id);
  if (!item) return null;
  Object.assign(item, patch);
  save();
  return item;
}

function removeNews(id) {
  const before = state.news.length;
  state.news = state.news.filter((n) => n.id !== id);
  if (state.news.length !== before) save();
  return state.news.length !== before;
}

/** The alert bar – null when there is none or its time is up. */
const getAlert = (now = Date.now()) => (state.alert && (!state.alert.until || state.alert.until > now) ? state.alert : null);

function setAlert(fields) {
  state.alert = fields ? { id: newId('a'), level: 'info', text: '', url: null, until: null, by: null, ...fields, at: Date.now() } : null;
  save();
  return state.alert;
}

/** „Motyw sezonowy” (src/lib/season.js): { mode: 'auto' | 'christmas' | 'normal', by, at } – 'auto' until someone picks. */
const getSeason = () => ({ mode: require('../lib/season').cleanMode(state.season?.mode), by: state.season?.by ?? null, at: state.season?.at ?? null });
function setSeason(mode, by = null) {
  state.season = { mode: require('../lib/season').cleanMode(mode), by, at: Date.now() };
  save();
  return getSeason();
}

/**
 * „Premiera” (src/web/premiere.js): { locked, lockedAt, lockedBy, openedAt, openedBy } – while locked, the website's
 * download button waits for the premiere (the team can still download; installed launchers still update).
 */
const getPremiere = () => ({ locked: Boolean(state.premiere?.locked), lockedAt: state.premiere?.lockedAt ?? null, lockedBy: state.premiere?.lockedBy ?? null, openedAt: state.premiere?.openedAt ?? null, openedBy: state.premiere?.openedBy ?? null });
function setPremiere(locked, by = null, now = Date.now()) {
  const was = getPremiere();
  state.premiere = locked ? { ...was, locked: true, lockedAt: now, lockedBy: by } : { ...was, locked: false, openedAt: now, openedBy: by };
  save();
  return getPremiere();
}

const releases = () => [...state.releases.list].sort((a, b) => b.at - a.at);
const getRelease = (version) => state.releases.list.find((r) => r.version === version) ?? null;
const currentRelease = () => (state.releases.current && getRelease(state.releases.current)) || null;

/** Adds or replaces the release of this version. → { release, dropped (releases pushed out of the list) } */
function saveRelease(release) {
  const rest = state.releases.list.filter((r) => r.version !== release.version);
  const kept = [...rest, { downloads: 0, ...release }].sort((a, b) => a.at - b.at);
  const dropped = kept.slice(0, Math.max(0, kept.length - MAX_RELEASES)).filter((r) => r.version !== state.releases.current);
  state.releases.list = kept.filter((r) => !dropped.includes(r));
  for (const old of dropped) keepDownloads(old);
  save();
  return { release: getRelease(release.version), dropped };
}

function setCurrentRelease(version) {
  if (version !== null && !getRelease(version)) return null;
  state.releases.current = version;
  save();
  return currentRelease();
}

/** A release leaves the list: its downloads stay in the total. */
function keepDownloads(release) {
  state.releases.gone = (state.releases.gone ?? 0) + (Number(release?.downloads) || 0);
}
/** „📥 Pobrania”: every download of the installer – of the releases on the list and of those deleted since. */
const downloadsTotal = () => (state.releases.gone ?? 0) + state.releases.list.reduce((sum, r) => sum + (Number(r.downloads) || 0), 0);

function removeRelease(version) {
  const release = getRelease(version);
  if (!release) return null;
  state.releases.list = state.releases.list.filter((r) => r !== release);
  keepDownloads(release);
  if (state.releases.current === version) state.releases.current = null;
  save();
  return release;
}

const plusPlans = () => state.plusPlans;
function setPlusPlans(list) {
  state.plusPlans = list;
  save();
  return state.plusPlans;
}

// ── Counts for the admin panel (never who – only how many) ──
const dayOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const seen = { day: null, keys: new Set() }; // today's visitors, in memory only (hashed – src/web/launcher.js)

function prune(map, now) {
  const oldest = dayOf(now - STATS_DAYS * 86_400_000);
  for (const day of Object.keys(map)) if (day < oldest) delete map[day];
}

function countDownload(version, now = Date.now()) {
  const day = dayOf(now);
  state.stats.downloads[day] = (state.stats.downloads[day] ?? 0) + 1;
  prune(state.stats.downloads, now);
  const release = version && getRelease(version);
  if (release) release.downloads = (release.downloads ?? 0) + 1;
  save();
}

/**
 * A launcher asked for its news. The first time a visitorKey shows up on a day it counts as one more launcher of that
 * version (an open launcher asks again every few minutes – that only raises total).
 */
function countLaunch(version, visitorKey, now = Date.now()) {
  const day = dayOf(now);
  if (seen.day !== day) {
    seen.day = day;
    seen.keys = new Set();
  }
  const entry = (state.stats.launches[day] ??= { total: 0, unique: 0, versions: {} });
  entry.total += 1;
  if (visitorKey && !seen.keys.has(visitorKey) && seen.keys.size < 200_000) {
    seen.keys.add(visitorKey);
    entry.unique += 1;
    const v = version || '?';
    if (Object.keys(entry.versions).length < 40 || Object.hasOwn(entry.versions, v)) entry.versions[v] = (entry.versions[v] ?? 0) + 1;
  }
  prune(state.stats.launches, now);
  saveLater();
}

const stats = () => state.stats;
const allOrders = () => Object.values(state.orders).sort((a, b) => b.created - a.created);

// ── „Zaproś znajomego” – the referral programme (src/web/referrals.js, src/features/referrals.js) ──
/*
 * referrals.codes[code]        = discordId – whose personal link /r/<code> it is
 * referrals.people[discordId]  = { code, by, at, downloads, downloadedAt, launcherAt, launcherMc, boughtAt, boughtOrder,
 *                                  earned, balance, rewards }
 *   code         their own link – made the first time they open their referral card, then always the same
 *   by, at       who referred them and when – set once, at their very first sign-in on the site, never changed
 *   downloads    how often they downloaded the installer while signed in (downloadedAt: the first time; installerAt:
 *                the same, kept when the statistics are zeroed)
 *   launcherAt   their first sign-in in Hammer Launcher that counted (launcherMc: the Minecraft account) – the moment
 *                their referrer earned the reward (+1 day of Hammer+)
 *   boughtAt     their first paid Hammer+ (boughtOrder) – only a number for the admin panel now, no reward
 *   earned       Hammer+ days earned as a referrer · balance: of those, the days not added to any Hammer+ yet
 *   hammers      młotki earned as a referrer instead of days – somebody with Hammer+ forever gets młotki for a friend
 *   rewards      codes issued from rewards [{ id, mc, nick, days, at, friend }] – what they were signed from, so the page
 *                can show them again (the code itself is never stored, like the orders' codes)
 * referrals.minecraft[mc]      = discordId – a Minecraft account counts for one friend, once, for good
 * referrals.pending            = [{ who, ip, at }] – downloads of referred friends who have not signed in in the launcher
 *                                yet, kept 7 days; ip is a salted hash of the address (never the address itself)
 * referrals.secret             – random, made once: the salt of those hashes and the key of the launcher's confirmation links
 */
const REF_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i – easy to read and to type
const REF_CODE = /^[a-hjkmnp-z2-9]{8}$/;
const MAX_REWARDS = 50;
const refs = () => (state.referrals ??= { codes: {}, people: {} });
/** The referral entry of a Discord account – null when there is none. */
const referralOf = (userId) => (Object.hasOwn(refs().people, String(userId)) ? refs().people[String(userId)] : null);
function refEntry(userId) {
  const id = String(userId);
  if (!referralOf(id)) refs().people[id] = { code: null, by: null, at: null, downloads: 0, earned: 0, balance: 0, rewards: [] };
  return refs().people[id];
}

/** This account has signed in on the site before. */
const siteUserExists = (userId) => Object.hasOwn(state.users, String(userId));

/** The account's own link code – 8 letters and digits, made the first time it is asked for, then always the same. */
function referralCode(userId) {
  const person = refEntry(userId);
  if (!person.code) {
    let code;
    do code = Array.from(crypto.randomBytes(8), (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join('');
    while (Object.hasOwn(refs().codes, code));
    person.code = code;
    refs().codes[code] = String(userId);
    save();
  }
  return person.code;
}

/** Whose link a code is – null for anything that is not one of ours. */
function referrerOf(code) {
  const c = String(code ?? '').toLowerCase();
  return REF_CODE.test(c) && Object.hasOwn(refs().codes, c) ? refs().codes[c] : null;
}

/** friendId came through referrerId's link – recorded once, for good. → true when it was recorded now. */
function addReferral(friendId, referrerId, now = Date.now()) {
  if (String(friendId) === String(referrerId) || referralOf(friendId)?.by) return false;
  Object.assign(refEntry(friendId), { by: String(referrerId), at: now });
  save();
  return true;
}

/** A signed-in account downloaded the installer. */
function countUserDownload(userId, now = Date.now()) {
  const person = refEntry(userId);
  person.downloads = (person.downloads ?? 0) + 1;
  person.downloadedAt ??= now;
  person.installerAt ??= now; // the same, but not a statistic: „Wyzeruj statystyki” keeps it (the programme works from it)
  save();
}

/** This account downloaded the installer while signed in, at some point (also before the statistics were zeroed). */
const hasDownloaded = (userId) => Boolean(referralOf(userId)?.installerAt || referralOf(userId)?.downloads > 0);

/** The numbers on an account's referral card: how many came through its link, downloaded, signed in in the launcher; days earned / left; młotki earned. */
function referralStats(userId) {
  const id = String(userId);
  const friends = Object.values(refs().people).filter((p) => p.by === id);
  const me = referralOf(id);
  return { invited: friends.length, downloaded: friends.filter((p) => p.downloads > 0).length, joined: friends.filter((p) => p.launcherAt).length, earned: me?.earned ?? 0, balance: me?.balance ?? 0, hammers: me?.hammers ?? 0 };
}

// ── The launcher sign-in that earns the reward: a referred friend's download, then their first sign-in in Hammer Launcher ──
const PENDING_MS = 7 * 86_400_000;
const MAX_PENDING = 5000;

/** The programme's own random secret (hex) – made once, kept with the data. */
function referralSecret() {
  const r = refs();
  if (typeof r.secret !== 'string' || r.secret.length < 32) {
    r.secret = crypto.randomBytes(32).toString('hex');
    save();
  }
  return r.secret;
}

/** The Discord account whose launcher sign-in this Minecraft account already counted for – null when it never did. */
function launcherCounted(mc) {
  const owner = refs().minecraft?.[String(mc)];
  return typeof owner === 'string' ? owner : null;
}

const livePending = (now) => (refs().pending ?? []).filter((p) => p && now - p.at < PENDING_MS && !referralOf(p.who)?.launcherAt);

/**
 * A referred friend (signed in) downloaded the installer from `ip` (a hash) – remembered for 7 days, so their first
 * sign-in in the launcher from the same address counts. → false when there is nothing to remember (not referred, or
 * their sign-in counted already).
 */
function addPendingDownload(userId, ip, now = Date.now()) {
  const friend = referralOf(userId);
  if (!friend?.by || friend.launcherAt || !ip) return false;
  const kept = livePending(now).filter((p) => !(p.who === String(userId) && p.ip === ip));
  refs().pending = [...kept, { who: String(userId), ip, at: now }].slice(-MAX_PENDING);
  save();
  return true;
}

/**
 * The download key of a referred friend whose launcher sign-in has not counted yet: 12 letters/digits that go into the
 * installer's file name (Hammer-Launcher-Setup-1.0.1-hl<key>.exe). The launcher finds the file and sends the key with
 * its first sign-in, so it counts from any network – nobody has to confirm anything. One key per friend, kept until it
 * counts. → the key, or null for somebody who is not a waiting referred friend.
 */
function downloadKey(userId, now = Date.now()) {
  const friend = referralOf(userId);
  if (!friend?.by || friend.launcherAt) return null;
  if (!/^[a-z0-9]{12}$/.test(friend.dlKey ?? '')) {
    let key;
    do key = Array.from(crypto.randomBytes(12), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
    while (refs().keys?.[key]);
    friend.dlKey = key;
    friend.dlKeyAt = now;
    (refs().keys ??= {})[key] = String(userId);
    save();
  }
  return friend.dlKey;
}

/** The referred friend a download key belongs to (Discord ID) while their launcher sign-in has not counted – else null. */
function friendOfDownloadKey(key) {
  if (!/^[a-z0-9]{12}$/.test(String(key ?? ''))) return null;
  const id = refs().keys?.[key];
  const friend = id ? referralOf(id) : null;
  return friend?.by && !friend.launcherAt && friend.dlKey === key ? id : null;
}

/** The newest download from `ip` (a hash) of a friend whose launcher sign-in has not counted yet – their Discord ID, or null. */
function pendingDownloadAt(ip, now = Date.now()) {
  if (!ip) return null;
  return livePending(now).filter((p) => p.ip === ip).sort((a, b) => b.at - a.at)[0]?.who ?? null;
}

/**
 * friendId signed in in Hammer Launcher with the Minecraft account mc – counted once per friend and once per Minecraft
 * account, for good. → { referrer } when it counted now, else { reason: 'none' (not referred) | 'done' (their sign-in
 * counted already) | 'minecraft' (that Minecraft account counted before) }.
 */
function countLauncher(friendId, mc, now = Date.now()) {
  const friend = referralOf(friendId);
  if (!friend?.by) return { reason: 'none' };
  if (friend.launcherAt) return { reason: 'done' };
  if (launcherCounted(mc)) return { reason: 'minecraft' };
  Object.assign(friend, { launcherAt: now, launcherMc: String(mc) });
  (refs().minecraft ??= {})[String(mc)] = String(friendId);
  refs().pending = livePending(now);
  save();
  return { referrer: friend.by };
}

/** friendId's first paid Hammer+ → the ID of whoever referred them (once – null when nobody did, or it was not the first). */
function referralPurchase(friendId, orderId, now = Date.now()) {
  const friend = referralOf(friendId);
  if (!friend?.by || friend.boughtAt) return null;
  Object.assign(friend, { boughtAt: now, boughtOrder: orderId ?? null });
  save();
  return friend.by;
}

/** Reward days for an account: earned counts them, balance keeps them to be claimed on the page. */
function addReferralDays(userId, days, { earned = true, balance = false } = {}) {
  const person = refEntry(userId);
  if (earned) person.earned = (person.earned ?? 0) + days;
  if (balance) person.balance = (person.balance ?? 0) + days;
  save();
  return person;
}

/** Młotki a referrer got instead of days (Hammer+ forever) – only counted here; the wallet itself is src/web/shop.js. */
function addReferralHammers(userId, amount) {
  const person = refEntry(userId);
  person.hammers = (person.hammers ?? 0) + amount;
  save();
  return person;
}

/** The days waiting to be claimed – taken all at once (the balance is 0 afterwards). → how many there were. */
function takeReferralBalance(userId) {
  const person = referralOf(userId);
  const days = person?.balance ?? 0;
  if (days) {
    person.balance = 0;
    save();
  }
  return days;
}

/** A code issued from a reward: { id, mc, nick, days, at, friend } – what it was signed from. */
function addReferralReward(userId, reward) {
  const person = refEntry(userId);
  person.rewards = [...(person.rewards ?? []), reward].slice(-MAX_REWARDS);
  save();
}

/** For the admin panel: the totals and the accounts that brought the most people (who signed in in the launcher first). */
function referralOverview(limit = 10) {
  const people = Object.entries(refs().people);
  const by = new Map();
  for (const [, p] of people) if (p.by) by.set(p.by, [...(by.get(p.by) ?? []), p]);
  const top = [...by.entries()]
    .map(([id, friends]) => ({ id, name: state.users[id]?.name ?? state.users[id]?.username ?? null, invited: friends.length, downloaded: friends.filter((f) => f.downloads > 0).length, joined: friends.filter((f) => f.launcherAt).length, bought: friends.filter((f) => f.boughtAt).length, earned: referralOf(id)?.earned ?? 0, balance: referralOf(id)?.balance ?? 0, hammers: referralOf(id)?.hammers ?? 0 }))
    .sort((a, b) => b.joined - a.joined || b.invited - a.invited)
    .slice(0, limit);
  const all = people.map(([, p]) => p);
  return {
    links: all.filter((p) => p.code).length,
    invited: all.filter((p) => p.by).length,
    downloaded: all.filter((p) => p.by && p.downloads > 0).length,
    joined: all.filter((p) => p.by && p.launcherAt).length,
    bought: all.filter((p) => p.by && p.boughtAt).length,
    earned: all.reduce((s, p) => s + (p.earned ?? 0), 0),
    balance: all.reduce((s, p) => s + (p.balance ?? 0), 0),
    hammers: all.reduce((s, p) => s + (p.hammers ?? 0), 0),
    top,
  };
}

module.exports = {
  load, flush, upsertUser, createSession, sessionUser, endSession, createOrder, getOrder, orderByStripe, orderByRequest, ordersOf, updateOrder, markPaid,
  cloudOf, saveCloud, setCape, seenPlus, endPlus, capeOf, capeDesignOf, setCosmetics, cosmeticsOf, wornThroughCodes,
  newsList, getNews, addNews, updateNews, removeNews, getAlert, setAlert, getSeason, setSeason,
  releases, getRelease, currentRelease, saveRelease, setCurrentRelease, removeRelease,
  plusPlans, setPlusPlans, downloadsTotal, countDownload, countLaunch, stats, allOrders, dayOf,
  _state: () => state,
  /** web.json has been read – before that every number here is an empty start, not the truth. */
  isLoaded: () => loaded,
};
// „Zaproś znajomego” (its own block above).

/**
 * „Wyzeruj statystyki” (the admin panel, owner only): every counter that is only a statistic goes back to 0 – the
 * installer's downloads per day, per release and per signed-in account (the referral card's „pobrało launcher”), and
 * the launcher starts. Nothing that anything works from is touched: orders, Hammer+ codes, accounts and sessions,
 * referral links, who referred whom and the rewards, news, releases and their files, the price list, messages.
 * → what there was ({ downloads, launches, releases, people }) – for the log line.
 */
function resetStats() {
  const before = zeroStats();
  flushSoon(); // on the disk at once, not a moment later (a write that fails is tried again by itself)
  return before;
}
/** Every statistic back to 0 (in memory) → what there was. */
function zeroStats() {
  const sum = (values) => values.reduce((s, n) => s + (Number(n) || 0), 0);
  const people = Object.values(state.referrals?.people ?? {});
  const before = {
    downloads: sum(Object.values(state.stats.downloads)),
    launches: sum(Object.values(state.stats.launches).map((d) => d?.total)),
    releases: sum(state.releases.list.map((r) => r.downloads)) + (state.releases.gone ?? 0),
    people: people.filter((p) => p.downloads > 0).length,
  };
  state.stats = { downloads: {}, launches: {} };
  seen.day = null; // today's launchers count again from 0
  seen.keys = new Set();
  for (const r of state.releases.list) r.downloads = 0;
  state.releases.gone = 0;
  for (const p of people) {
    p.downloads = 0;
    delete p.downloadedAt;
  }
  return before;
}
module.exports.resetStats = resetStats;

// ── „Start od zera (przed premierą)” (the admin panel, owner only – src/web/admin.js) ──
const BACKUP_PREFIX = 'kopia-przed-startem-';

/**
 * Before anything is deleted: both databases – the bot's data/db.json and this data/web.json – exactly as they are now
 * (whatever waits in memory is written out first), copied into data/kopia-przed-startem-<YYYY-MM-DD-HHmm>/ (Polish
 * time). It is inside the data folder, which the website never serves. Putting the two files back (with the bot
 * switched off) undoes the reset. Throws when the copy cannot be made – and then nothing may be deleted.
 * → the folder's name
 */
function backupBeforeStart(now = Date.now()) {
  db.flush();
  flush();
  const p = require('../lib/intl').dateParts(now, 'en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const stamp = `${BACKUP_PREFIX}${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}`;
  let name = stamp;
  for (let n = 2; fs.existsSync(path.join(db.dataDir, name)); n += 1) name = `${stamp}-${n}`; // twice in one minute
  const dir = path.join(db.dataDir, name);
  try {
    fs.mkdirSync(dir);
    for (const file of ['db.json', 'web.json']) {
      const from = path.join(db.dataDir, file);
      fs.copyFileSync(from, path.join(dir, file));
      if (fs.statSync(path.join(dir, file)).size !== fs.statSync(from).size) throw Object.assign(new Error(`kopia ${file} jest niepełna`), { code: 'ESHORT' });
    }
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true }); // half a copy is no copy
    throw err;
  }
  return name;
}

/**
 * The website's part of „Start od zera”: what the test weeks left goes – every statistic (as „Wyzeruj statystyki”),
 * the orders, „Zaproś znajomego” (links, who referred whom, rewards, balances), the contact form's messages, the
 * Hammer+ cloud copies, the capes and cosmetics, the launcher's community (friends, the FPS ranking, bug reports, the
 * gallery and its pictures' entries, the profiles' links, play time and the screenshot contests), and every account and session (everybody signs in again – the owner too). What the owner set up stays: news, the alert bar, the releases and their files, the Hammer+ price list, the
 * announcements' history. Written to the disk at once. → how many of each there were.
 */
function startOver() {
  const count = (map) => Object.keys(map ?? {}).length;
  const stats = zeroStats();
  const before = {
    ...stats,
    orders: count(state.orders), users: count(state.users), sessions: count(state.sessions),
    referrals: count(state.referrals?.people), messages: (state.messages ?? []).length,
    cloud: count(state.cloud), capes: count(state.capes), cosmetics: count(state.cosmetics),
  };
  const people = state.community ?? {};
  Object.assign(before, { players: count(people.players), friends: count(people.friends), ranking: count(people.ranking), reports: (people.reports ?? []).length, gallery: (people.gallery ?? []).length });
  Object.assign(state, { users: {}, sessions: {}, orders: {}, cloud: {}, capes: {}, referrals: null });
  delete state.cosmetics;
  delete state.messages;
  // the launcher's community starts empty too – only its signing secret stays (the launchers' sessions keep working)
  if (state.community) state.community = { secret: state.community.secret, secretNo: state.community.secretNo };
  // „Dziennik zmian” starts empty (the team's log channel on Discord keeps the history); its revision keeps counting, so
  // an open panel / Hammer AI page simply sees nothing new
  if (state.activity) state.activity.items = [];
  flushSoon();
  return before;
}
Object.assign(module.exports, { BACKUP_PREFIX, backupBeforeStart, startOver, freshSpare: keepSpare });

Object.assign(module.exports, { siteUserExists, referralCode, referrerOf, referralOf, addReferral, countUserDownload, referralStats, hasDownloaded, referralSecret, launcherCounted, addPendingDownload, pendingDownloadAt, downloadKey, friendOfDownloadKey, countLauncher, referralPurchase, addReferralDays, addReferralHammers, takeReferralBalance, addReferralReward, referralOverview });

// ── The admin panel's „Ogłoszenia” tab: what it posted on Discord (#📢 ogłoszenia) ──
/*
 * announcements[] = { id, title, kind, ping ('none'|'role'|'everyone'), at, by (Discord user ID), url (the message),
 *                     channelId, messageId, crossposted, deletedAt, deletedBy } – the newest MAX_ANNOUNCEMENTS, newest first
 */
const MAX_ANNOUNCEMENTS = 20;
const announcementList = () => state.announcements ?? [];
const getAnnouncement = (id) => announcementList().find((a) => a.id === id) ?? null;
function addAnnouncement(fields) {
  const item = { deletedAt: null, deletedBy: null, ...fields, id: newId('ann'), at: Date.now() };
  state.announcements = [item, ...announcementList()].slice(0, MAX_ANNOUNCEMENTS);
  save();
  return item;
}
function updateAnnouncement(id, patch) {
  const item = getAnnouncement(id);
  if (!item) return null;
  Object.assign(item, patch, { id: item.id });
  save();
  return item;
}
Object.assign(module.exports, { MAX_ANNOUNCEMENTS, announcementList, getAnnouncement, addAnnouncement, updateAnnouncement });

// ── The contact form's messages (src/web/contact.js) – the admin panel's „Wiadomości” tab shows them ──
/*
 * messages[] = { id, at, name, email, topic, text, user ({ id, name, username } – the Discord account, when the
 *                visitor was signed in | null), read, readAt, readBy (Discord user ID),
 *                mail ('off' – not set up | 'pending' | 'sent' | 'failed'), mailError } – newest first
 */
const MAX_MESSAGES = 300;
const messageList = () => state.messages ?? [];
const getMessage = (id) => messageList().find((m) => m.id === id) ?? null;
const unreadMessages = () => messageList().filter((m) => !m.read).length;
function addMessage(fields) {
  const item = { user: null, read: false, readAt: null, readBy: null, mail: 'off', mailError: null, ...fields, id: newId('msg'), at: Date.now() };
  const list = [item, ...messageList()];
  // Over the limit the oldest one goes – one that has been read, as long as there is any: a flood of new messages
  // must not push out the ones nobody has seen yet.
  while (list.length > MAX_MESSAGES) {
    const read = list.findLastIndex((m) => m.read);
    list.splice(read === -1 ? list.length - 1 : read, 1);
  }
  state.messages = list;
  save();
  return item;
}
function updateMessage(id, patch) {
  const item = getMessage(id);
  if (!item) return null;
  Object.assign(item, patch, { id: item.id });
  save();
  return item;
}
function removeMessage(id) {
  const item = getMessage(id);
  if (!item) return null;
  state.messages = messageList().filter((m) => m !== item);
  save();
  return item;
}
Object.assign(module.exports, { MAX_MESSAGES, messageList, getMessage, unreadMessages, addMessage, updateMessage, removeMessage });

// ── „Kody”: promo / creator codes for Hammer+ and items on a code – the rules live in src/web/codes.js ──
/* codes = { promos [ … ], items [ … ] } – the key is there once somebody made a code: reading never adds it (create) */
const codes = (create = false) => state.codes ?? (create ? (state.codes = { promos: [], items: [] }) : { promos: [], items: [] });
Object.assign(module.exports, { codes, saveCodes: () => save() });

// ── „Sklep”: młotki 🔨 – the wallets, the packs and the prices; the rules live in src/web/shop.js ──
/*
 * shop = { wallets { mc: { nick, balance, owned { '<kind>/<id>': at }, day ('YYYY-MM-DD' of the last daily claim),
 *            got (młotki ever received), spent, ledger [{ at, d, why, text }] – the newest first, forge { '<kind>/<id>':
 *            the reforged extras – src/web/reforge.js } } },
 *          packs [{ id, hammers, price }] (unset: the defaults), daily, deal (percent), kinds { kind: price },
 *          items { '<kind>/<id>': price – 0 = not sold }, plusSet · plusPercent (src/web/plusset.js), limited (limited.js),
 *          drops (drops.js), titleRules (titles.js), reforge (the prices of przekuwanie), seasons { list, players, passes, warned }
 *          (seasons.js – every season there ever was), battlePass (battlepass.js – its price and promotion), seasonShelf (a past season's things the owner sells again) }
 * – the key is there once anybody used the shop: reading never adds it (create). „Start od zera” keeps it: players paid
 * for what is in the wallets.
 */
const shop = (create = false) => state.shop ?? (create ? (state.shop = { wallets: {} }) : { wallets: {} });
Object.assign(module.exports, { shop, saveShop: () => save(), saveShopLater: () => saveLater() });

// ── „Oferty i subskrypcje”: offers for real money and the subscriptions they started – the rules live in src/web/offers.js ──
/*
 * offers = { list [offer], subs { <Stripe subscription id>: sub }, credited { <invoice / order id>: at } } – the key is
 * there once the owner made an offer: reading never adds it (create). „Start od zera” keeps it: players pay for these.
 */
const offers = (create = false) => state.offers ?? (create ? (state.offers = { list: [], subs: {}, credited: {} }) : { list: [], subs: {}, credited: {} });
Object.assign(module.exports, { offers, saveOffers: () => save() });

// ── Hammer Boost: who may use the app – the rules live in src/web/boost.js ──
/*
 * boost = { settings { on, trialDays, prices { month, sub, year } }, keys { <code>: key }, devices { <device>: { at, seen,
 * trialAt, trialUntil } }, credited { <order / invoice>: at } } – the key is there once anybody used Hammer Boost or the owner
 * made a code: reading never adds it (create). „Start od zera” keeps it: people pay for these.
 */
const boost = (create = false) => state.boost ?? (create ? (state.boost = { keys: {}, devices: {}, credited: {} }) : { keys: {}, devices: {}, credited: {} });
Object.assign(module.exports, { boost, saveBoost: () => save(), saveBoostLater: () => saveLater() });

// ── „Mój serwer”: names of players' servers on this site's domain – the rules live in src/web/serveraddress.js ──
/*
 * serverAddresses = { names { <name>: { mc, nick, target, type, record, at, seen } }, blocked { <name>: at } } – every name
 * is a DNS record in Cloudflare, so „Start od zera” keeps them: forgotten here, the records would stay there for good.
 */
const serverAddresses = () => {
  const all = (state.serverAddresses ??= { names: {}, blocked: {} });
  all.names ??= {};
  all.blocked ??= {};
  return all;
};
Object.assign(module.exports, { serverAddresses, saveServerAddresses: () => save() });
/** Has web.json been read by this process? The bot's own features (a giveaway's młotki) ask before touching a wallet. */
Object.assign(module.exports, { isLoaded: () => loaded });
Object.assign(module.exports, { getPremiere, setPremiere });

// ── Hammer Launcher's community (src/web/community.js): sessions, friends, the FPS ranking, bug reports, the gallery ──
/*
 * community = {
 *   secret     signs the launcher's sessions (src/web/launcherSession.js) – made once, kept by „Start od zera”
 *   secretNo   which secret it is (SECRET_NO below) – another number there: a new secret is made once
 *   players    { mc: { name, seen (ms) } } – Minecraft accounts that signed in to the community from a launcher
 *   friends    { mc: { friends: { mc: since }, incoming: { mc: at }, outgoing: { mc: at }, hidden? } }
 *   ranking    { "<mc>:<gpu key>": { mc, name, gpu, gpuKey, cpu, ramGb, mc version, loader, preset, avg, low1, at } }
 *   reports    [{ id, mc, name, text, … }] – „Zgłoś błąd”, newest first
 *   links      { mc: discordUserId } – who confirmed on Discord that a launcher account is theirs (bug reports)
 *   gallery    [{ id, mc, name, title, file, width, height, state ('pending'|'approved'|'rejected'), at, … }]
 *   blocked    { mc: { at, by, reason } } – accounts the team shut out of the community (uploads, reports, invites)
 *   accounts   { mc: { discord, name, at } } – the player profiles' links: a Minecraft account proven in the launcher,
 *              confirmed with the website's Discord sign-in (src/web/profiles.js – up to 3 per Discord account)
 *   profiles   { discordUserId: { about, public, showDiscord, updatedAt } } – „O mnie” and the profile's switches
 *   playtime   { mc: { total, day, today } } – minutes of play the launcher reported (today: on that UTC day)
 *   contests   [{ id, title, …, entries, votes, winners }] – „Konkurs na zrzut ekranu” (src/web/contests.js)
 * } – the key is there once anybody used any of it. Pictures of the gallery are files in data/gallery/.
 */
const community = () => (state.community ??= {});
/**
 * Raised when the secret has to be replaced for everybody: the site then makes a new one once, at its first use after the
 * deploy, and every launcher and Hammer Client signs in again by itself (its old session answers 401). 2: the copies of
 * the data on the Discord channel had the first one in them (src/features/backups.js leaves it out since).
 */
const SECRET_NO = 2;
function communitySecret() {
  const c = community();
  if (typeof c.secret !== 'string' || c.secret.length < 32 || c.secretNo !== SECRET_NO) {
    c.secret = crypto.randomBytes(32).toString('hex');
    c.secretNo = SECRET_NO;
    save();
  }
  return c.secret;
}
/** One part of the community (created empty the first time): community.<key>. */
const communityPart = (key, empty) => (community()[key] ??= empty());
/** One part of the community, only read: community.<key> | null – nothing is created. */
const communityPeek = (key) => state.community?.[key] ?? null;
/** Written soon (a change somebody asked for) / a bit later (counters, „last seen”). */
const communitySave = () => save();
const communitySaveLater = () => saveLater();
Object.assign(module.exports, { communitySecret, communityPart, communityPeek, communitySave, communitySaveLater });
// ── „Status usług” (src/web/status.js): the outside services Hammer Launcher depends on, checked every few minutes ──
/*
 * status = { updatedAt (ms – the last counted round),
 *            components { id: { state ('ok'|'degraded'|'down'|'unknown'), since (ms), latencyMs, checkedAt,
 *                               history [[hour (ms / 3 600 000), ok, fail, slow]] – one bucket per hour, the last 7 days } },
 *            incidents [{ id, component, start (ms), end (ms | null while it goes on) }] – newest first, the last 30 }
 * – the key is there once the checks have run (Hammer Launcher's own site). „Start od zera” keeps it: it is about
 * Microsoft's, Mojang's, Modrinth's and Fabric's servers, not about anything people did during the test weeks – and an
 * outage that is still on keeps its Discord message (src/features/statusalarm.js).
 */
const statusData = () => (state.status ??= { updatedAt: null, components: {}, incidents: [] });
/** Written soon (an outage started or ended) / within half a minute (an ordinary round). */
Object.assign(module.exports, { statusData, statusSave: () => save(), statusSaveLater: () => saveLater() });

// ── „Dziennik zmian”: every change made through the admin panel, Hammer AI (/agent) and Claude Code – one list both
// pages show, and the revision they watch to refresh each other (src/web/activity.js) ──
/*
 * activity = { rev, items: [{ rev, at, text, source ('panel'|'agent'|'claude'|'bot'), area, by (Discord user ID | null),
 *              tab (the browser tab that made it | null) }] } – the newest MAX_ACTIVITY, newest first; rev only grows
 */
const MAX_ACTIVITY = 200;
const activityState = () => (state.activity ??= { rev: 0, items: [] });
function addActivity(fields) {
  const a = activityState();
  a.rev += 1;
  const item = { ...fields, rev: a.rev, at: Date.now() };
  a.items = [item, ...a.items].slice(0, MAX_ACTIVITY);
  save();
  return item;
}
const activityRev = () => activityState().rev;
const activityList = () => activityState().items;
Object.assign(module.exports, { MAX_ACTIVITY, addActivity, activityRev, activityList });
