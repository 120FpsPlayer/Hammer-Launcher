'use strict';

/**
 * „Zaproś znajomego” on the launcher's side. A friend who downloads the launcher from somebody's referral link and
 * signs in in it earns that somebody 1 day of Hammer+ – the website counts it (hammershop-bot src/web/referrals.js).
 * It all happens by itself – nobody confirms anything (the owner, 18 December: „bez potwierdzania, automatycznie
 * wszystko”):
 *
 *   - right after a Microsoft sign-in the launcher says so: POST <shop API>/welcome with the account's Minecraft
 *     sign-in in the X-Minecraft-Token header (the website asks Mojang whose account it is and forgets the token);
 *     the answer is { counted: true } (it counted – now or before) or { counted: false } (nothing matched yet);
 *   - with it go two hints of who the friend is: the download key from the installer's name (a referred friend's
 *     installer is saved as Hammer-Launcher-Setup-<version>-hl<key>.exe, the installer writes its own name down –
 *     build/installer.nsh → installer.txt – else the newest such installer in Downloads; X-Hammer-Download) and the
 *     Discord account of the Discord app on this computer (discordrpc.js whoami; X-Discord-User). The website also
 *     matches the network the download came from;
 *   - when nothing matched, it is asked again by itself for 7 days from the sign-in: at every start (another network,
 *     the installer found after all) and, while the launcher runs, as soon as the Discord app names an account it was
 *     not asked with yet (watch, every few minutes – nothing is sent when nothing is new).
 *
 * Only accounts signed in on this launcher after it got the programme are told (one that was here before is no new
 * friend).
 * Nothing here ever blocks a sign-in or a game; nothing about the player is kept but the account id, the answer and
 * the Discord account it was last asked with.
 *
 * welcome.json: { accounts: { "<uuid>": { at, state: 'waiting' | 'counted' | 'ticket', discord? } } } – 'ticket': the
 * website answered and nothing matched yet (2.0.1 kept the website's ticket for its „Potwierdź” here; gone).
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');

const WINDOW_MS = 7 * 86_400_000;
/** A referred friend's installer: …-hl<download key>.exe, also a browser's second copy „ (1)”. */
const INSTALLER = /^Hammer-Launcher-Setup-[\w.-]*?-hl([a-z0-9]{12})(?: ?\(\d+\))?\.exe$/i;

/** The download key in an installer's file name (or a whole path) → the key, or null. */
function keyOfName(name) {
  const m = INSTALLER.exec(path.basename(String(name ?? '').trim().replace(/\\/g, '/')));
  return m ? m[1].toLowerCase() : null;
}

/**
 * The download key of the installer this launcher came from: the name the installer wrote down (note), else the
 * newest referred installer in the Downloads folder (downloads). → the 12-character key, or null. Never throws.
 */
function findDownloadKey({ note = null, downloads = null } = {}) {
  try {
    const key = note ? keyOfName(fs.readFileSync(note, 'utf8').split(/\r?\n/)[0]) : null;
    if (key) return key;
  } catch {
    // no note: installed by an older installer, or the file is gone
  }
  try {
    if (!downloads) return null;
    let best = null;
    for (const name of fs.readdirSync(downloads)) {
      const key = keyOfName(name);
      if (!key) continue;
      const at = fs.statSync(path.join(downloads, name)).mtimeMs;
      if (!best || at > best.at) best = { key, at };
    }
    return best?.key ?? null;
  } catch {
    return null; // no Downloads folder, no right to read it
  }
}
const clean = (id) => String(id ?? '').replace(/-/g, '').toLowerCase();

/**
 * file: welcome.json · accounts: { launchAuth(id) → { id, accessToken } } · shop: the shop API (welcome(token, key,
 * discord)) · downloadKey: () → the installer's download key or null (findDownloadKey) · discordId: async () → the
 * Discord app's account id or null.
 */
function createReferral({ file, accounts, shop, now = () => Date.now(), downloadKey = () => null, discordId = async () => null }) {
  let state = readJson(file, { accounts: {} });
  if (!state || typeof state !== 'object' || !state.accounts || typeof state.accounts !== 'object') state = { accounts: {} };
  const save = () => {
    try {
      writeJson(file, state);
    } catch {
      // a full or read-only disk: told again next time
    }
  };
  const sending = new Map(); // uuid → the request in flight (one at a time per account)
  /** Still worth asking: answered „nothing matched” (or never answered) and within 7 days of the sign-in. */
  const open = (entry) => Boolean(entry) && entry.state !== 'counted' && Number.isFinite(entry.at) && now() - entry.at <= WINDOW_MS;
  const safe = async (fn) => {
    try {
      return (await fn()) ?? null;
    } catch {
      return null; // no Downloads folder, no Discord app: asked without that hint
    }
  };

  /** force: ask whatever happens (a sign-in, a start); else only when the Discord app names an account not asked with yet. */
  async function send(uuid, accountId, force) {
    const entry = state.accounts[uuid];
    if (!open(entry)) return entry?.state ?? null;
    const raw = await safe(discordId);
    const discord = /^\d{15,22}$/.test(String(raw ?? '')) ? String(raw) : null;
    if (!force && (!discord || discord === entry.discord)) return entry.state; // nothing new to match with
    const auth = await accounts.launchAuth(accountId);
    if (!auth?.accessToken) return entry.state;
    const key = await safe(downloadKey);
    const answer = await shop.welcome(auth.accessToken, key, discord);
    const asked = discord ?? entry.discord ?? null;
    state.accounts[uuid] = answer.counted ? { at: entry.at, state: 'counted' } : { at: entry.at, state: 'ticket', ...(asked && { discord: asked }) };
    save();
    return state.accounts[uuid].state;
  }

  /** One account → its request (shared while one is in flight). Never throws: → the state, or null when it could not ask. */
  function tell(accountId, force = true) {
    const uuid = clean(accountId);
    if (!sending.has(uuid)) {
      sending.set(
        uuid,
        send(uuid, accountId, force)
          .catch(() => null) // offline, a refused sign-in, the shop not there yet: next time
          .finally(() => sending.delete(uuid)),
      );
    }
    return sending.get(uuid);
  }

  /** The accounts among ids still worth asking, one after another (the website allows a few a minute). */
  async function each(ids, force) {
    for (const id of ids) if (open(state.accounts[clean(id)])) await tell(id, force);
  }

  return {
    /** A Microsoft sign-in has just finished on this launcher: tell the website (in the background – never throws). */
    signedIn(accountId) {
      const uuid = clean(accountId);
      if (!uuid) return Promise.resolve(null);
      if (!state.accounts[uuid]) {
        state.accounts[uuid] = { at: now(), state: 'waiting' };
        save();
      }
      return tell(accountId);
    },

    /** At start: every account signed in here within 7 days that has not counted – asked again. ids: the launcher's accounts. */
    retry(ids = []) {
      return each(ids, true);
    },

    /** While the launcher runs (every few minutes): asked again only when the Discord app names a new account. */
    watch(ids = []) {
      return each(ids, false);
    },
  };
}

module.exports = { createReferral, findDownloadKey, keyOfName, WINDOW_MS };
