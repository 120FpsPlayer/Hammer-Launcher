'use strict';

/**
 * „Zaproś znajomego” on the launcher's side. A friend who downloads the launcher from somebody's referral link and
 * signs in in it earns that somebody 1 day of Hammer+ – the website counts it (hammershop-bot src/web/referrals.js):
 *
 *   - right after a Microsoft sign-in the launcher says so: POST <shop API>/welcome with the account's Minecraft
 *     sign-in in the X-Minecraft-Token header (the website asks Mojang whose account it is and forgets the token);
 *     the answer is { counted: true } (it counted – now or before) or { counted: false, ticket };
 *   - it counts by itself, from any network: a referred friend's installer is saved as
 *     Hammer-Launcher-Setup-<version>-hl<key>.exe (the website names it so), the installer writes its own name down
 *     (build/installer.nsh → installer.txt in the launcher's folder) and the launcher sends just the 12-character key
 *     with the sign-in (X-Hammer-Download). No installer note (renamed, an older installer) → the newest such installer
 *     in the Downloads folder. Neither → the website still matches the network the download came from;
 *   - only when nothing matched is there a ticket: the „Zaproś znajomego” card then shows „Potwierdź”, which opens
 *     <website>/launcher/polecaj?potwierdz=<ticket>, where the friend – signed in with Discord – confirms with one
 *     click. A ticket works 7 days.
 *
 * Only accounts signed in on this launcher from this version on are told (an account that was here before is no new
 * friend), each once: an answer is final. Without a connection it is tried again at the next start, for 7 days.
 * Nothing here ever blocks a sign-in or a game; nothing about the player is kept but the account id and the answer.
 *
 * welcome.json: { accounts: { "<uuid>": { at, state: 'waiting' | 'counted' | 'ticket', ticket?, until?, opened? } } }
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

/** The end of a ticket (ms) – read from its own payload; null for anything that is not one. */
function ticketEnd(ticket) {
  const m = /^([A-Za-z0-9_-]{20,300})\.[A-Za-z0-9_-]{43}$/.exec(String(ticket ?? ''));
  if (!m) return null;
  try {
    const e = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'))?.e;
    return Number.isFinite(e) ? e * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * file: welcome.json · accounts: { launchAuth(id) → { id, accessToken } } · shop: the shop API (welcome(token, key)) ·
 * website: the launcher's website (https) for the „Potwierdź” page · downloadKey: () → the installer's download key
 * or null (findDownloadKey).
 */
function createReferral({ file, accounts, shop, website = '', now = () => Date.now(), downloadKey = () => null }) {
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
  const site = String(website ?? '').trim().replace(/\/+$/, '');
  const siteOk = /^https:\/\/[^\s/]+$/.test(site);

  async function send(uuid, accountId) {
    const entry = state.accounts[uuid];
    if (!entry || entry.state === 'counted' || (entry.state === 'waiting' && now() - entry.at > WINDOW_MS)) return entry?.state ?? null;
    if (entry.state === 'ticket' && !entry.opened) return 'ticket'; // asked again only after „Potwierdź” was clicked
    const auth = await accounts.launchAuth(accountId);
    if (!auth?.accessToken) return entry.state;
    let key = null;
    try {
      key = entry.state === 'waiting' ? downloadKey() : null; // the first answer only – a ticket is confirmed on the page
    } catch {
      key = null;
    }
    const answer = await shop.welcome(auth.accessToken, key);
    if (answer.counted) {
      state.accounts[uuid] = { at: entry.at, state: 'counted' };
    } else if (answer.ticket && entry.state !== 'ticket') {
      const until = Math.min(ticketEnd(answer.ticket) ?? now() + WINDOW_MS, now() + WINDOW_MS);
      state.accounts[uuid] = { at: entry.at, state: 'ticket', ticket: answer.ticket, until };
    }
    save();
    return state.accounts[uuid].state;
  }

  /** One account → its request (shared while one is in flight). Never throws: → the state, or null when it could not ask. */
  function tell(accountId) {
    const uuid = clean(accountId);
    if (!sending.has(uuid)) {
      sending.set(
        uuid,
        send(uuid, accountId)
          .catch(() => null) // offline, a refused sign-in, the shop not there yet: next start
          .finally(() => sending.delete(uuid)),
      );
    }
    return sending.get(uuid);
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

    /**
     * At start: the accounts the website has not answered for yet (offline at the sign-in) – and those whose
     * „Potwierdź” was opened, to learn whether it counted. ids: the accounts on this launcher.
     */
    async retry(ids = []) {
      for (const id of ids) {
        const entry = state.accounts[clean(id)];
        if (entry?.state === 'waiting' || (entry?.state === 'ticket' && entry.opened && entry.until > now())) await tell(id);
      }
    },

    /** What the „Zaproś znajomego” card shows for this account: { confirm: true, opened } while a ticket works, else { confirm: false }. */
    status(accountId) {
      const entry = state.accounts[clean(accountId)];
      const live = siteOk && entry?.state === 'ticket' && entry.until > now();
      return live ? { confirm: true, opened: Boolean(entry.opened) } : { confirm: false };
    },

    /** „Potwierdź”: the website's page with this account's ticket (the window opens it in the browser). → the address, or null. */
    confirm(accountId) {
      const uuid = clean(accountId);
      const entry = state.accounts[uuid];
      if (!siteOk || entry?.state !== 'ticket' || !(entry.until > now())) return null;
      entry.opened = now();
      save();
      return `${site}/launcher/polecaj?potwierdz=${encodeURIComponent(entry.ticket)}`;
    },

    /** When it has been confirmed on the page: asks the website again (the card's „Sprawdź”). → the state. */
    check(accountId) {
      return tell(accountId);
    },
  };
}

module.exports = { createReferral, ticketEnd, findDownloadKey, keyOfName };
