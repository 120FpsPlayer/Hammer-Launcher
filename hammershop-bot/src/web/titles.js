'use strict';

/**
 * Tytuły do zdobycia: the titles over the nickname nobody can buy – an account gets them by itself, from what the website
 * already knows about it (Hammer Client 3.0.3 / launcher 2.0.6). The rest of the titles is sold in the Sklep
 * (codes.UNLOCKS.title, shop.js). An earned title counts wherever an item on a code counts: this module is one of the
 * sources of codes.ownedBy, so the look, the launcher's `unlocked` list and the players around need nothing of their own.
 * Looks only: a title gives nothing in the game, so the play time a launcher reports is proof enough.
 *
 *   progress(mc) → [{ id, name, how, have, need, done }] – GET /api/launcher/items → `titles`
 */

const crypto = require('node:crypto');
const store = require('./store');
const codes = require('./codes');
const sessions = require('./launcherSession');

/** „OG”: the account signed in to Hammer Launcher before 2027 (Polish time). */
const OG_BEFORE = Date.parse('2027-01-01T00:00:00+01:00');
const HOUR = 60; // the play time is counted in minutes
const KEEP_MS = 60_000; // an account's numbers are worked out once a minute (GET capes asks for every player on a server)
const MAX_KEPT = 5000;

const profiles = () => require('./profiles');
const hours = (mc) => Math.floor(profiles().playtimeOf(mc) / HOUR);
/** The friends „Zaproś znajomego” counted for the Discord account behind this Minecraft account. */
const friends = (mc) => {
  const discord = profiles().linkOf(mc);
  return discord ? store.referralStats(discord).joined : 0;
};
const firstSeen = (mc) => {
  const p = sessions.player(mc);
  return p ? p.first ?? p.seen : Infinity;
};

/** Every title to earn: how (what the player reads) and how far the account is. */
const EARNED = Object.freeze([
  { id: 'title_og', how: 'Zaloguj się w Hammer Launcherze przed 2027 rokiem', need: 1, have: (mc) => (firstSeen(mc) < OG_BEFORE ? 1 : 0) },
  { id: 'title_regular', how: 'Zagraj 10 godzin z Hammer Launcherem', need: 10, have: hours },
  { id: 'title_veteran', how: 'Zagraj 100 godzin z Hammer Launcherem', need: 100, have: hours },
  { id: 'title_nolife', how: 'Zagraj 500 godzin z Hammer Launcherem', need: 500, have: hours },
  { id: 'title_recruiter', how: 'Zaproś 5 znajomych – liczy się znajomy, który zagra', need: 5, have: friends },
  { id: 'title_photographer', how: 'Miej 3 zrzuty ekranu w galerii na stronie', need: 3, have: (mc) => require('./community').picturesOf(mc).length },
  { id: 'title_champion', how: 'Wygraj konkurs na zrzut ekranu', need: 1, have: (mc) => require('./contests').winsOf(mc).length },
  { id: 'title_creator', how: 'Miej własny kod twórcy', need: 1, have: (mc) => (codes.promos().some((p) => p.kind === 'creator' && p.active && p.creator?.mc === mc) ? 1 : 0) },
]);

/**
 * „CEO”: the title of the launcher's owner, 120FpsPlayer (the owner, 23 December: „tylko ja mogę go mieć”). It goes with the
 * Minecraft account, not with the nickname – a nickname can be changed and taken by somebody else.
 */
const OWNER = Object.freeze({ mc: '79f21091fb7646c6ba2e6e0ff22c223b', title: 'title_ceo' });

const kept = new Map(); // mc → { at, list }

/** How far an account is with every title to earn. */
function progress(mc, now = Date.now()) {
  const known = kept.get(mc);
  if (known && now - known.at < KEEP_MS && now >= known.at) return known.list;
  const list = EARNED.map((t) => {
    let have = 0;
    try {
      have = Math.max(0, Math.min(t.need, Math.floor(Number(t.have(mc)) || 0)));
    } catch (err) {
      console.warn(`[tytuły] ${t.id}:`, err.message); // one number missing must not take the others
    }
    return { id: t.id, name: codes.NAMES.title[t.id], how: t.how, have, need: t.need, done: have >= t.need };
  });
  if (kept.size >= MAX_KEPT) kept.clear();
  kept.set(mc, { at: now, list });
  return list;
}

/** The earned titles as items codes.ownedBy hands out – ids made from the key, so every part of the site can name them. */
const ITEMS = new Map([...EARNED.map((t) => t.id), OWNER.title].map((id) => [id, Object.freeze({
  id: crypto.createHash('sha1').update(`title:${id}`).digest('hex').slice(0, 10), name: `${codes.SLOT_NAMES.title}: ${codes.NAMES.title[id]}`, description: '', og: false, plusOnly: false,
  owners: [], type: 'cosmetic', ref: Object.freeze({ slot: 'title', id }), earned: true,
})]));
const earnedBy = (mc, now) => [...(mc === OWNER.mc ? [OWNER.title] : []), ...progress(mc, now).filter((t) => t.done).map((t) => t.id)]
  .map((id) => ({ item: ITEMS.get(id), owner: { mc, nick: '', at: null, n: null, until: null, earned: true } }));
codes.addSource(earnedBy);

/** Something about the account changed (a new code, a contest settled) – work its titles out again at the next call. */
const forget = (mc = null) => (mc ? kept.delete(mc) : kept.clear());

module.exports = { EARNED, OWNER, OG_BEFORE, progress, forget };
