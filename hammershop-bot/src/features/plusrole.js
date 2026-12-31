'use strict';

/**
 * Hammer+ on Discord: whoever has Hammer+ running gets the 💎 Hammer+ role on the server, and loses it when it ends.
 *
 * Who is who: a Hammer+ bought on the website remembers the buyer's Discord account (you sign in with Discord before
 * you can buy), and /hammerplus grant can name one (option "user"). A Discord account counts for as long as its
 * Minecraft account has Hammer+ running – also when the time was added later by someone else. A Minecraft account
 * linked to a Discord account on the website's profile (src/web/profiles.js – proven in the launcher, confirmed with the
 * Discord sign-in) counts for that Discord account, however its Hammer+ was bought. And a code pasted in a launcher
 * (1.0.3+) counts for the Discord account of the Discord app on that computer – the launcher reports the code it holds
 * (hammerplus.hold), so a code from the team gives the role too, for exactly as long as it runs (0 = forever). That
 * account is remembered beside the Minecraft account, from its sign-in in the launcher on (hammerplus.noteDiscord), so
 * Hammer+ that comes while Discord is closed – a present for a new player – gives the role as well.
 *
 * Removed from the launcher (hammerplus.release) → that account's Hammer+ gives nobody the role any more, until a code
 * of it is in a launcher again. A held code no launcher reported for 30 days stops counting the same way.
 *
 * The role is given right after the purchase, when a launcher reports a code, when the buyer joins the server later,
 * when they sign in on the website, and by a sweep every 30 minutes (sooner when a code ends before that) – which also
 * takes it away from those whose Hammer+ ended. /build creates the role (layout.launcher.js); a server built earlier
 * gets it made here the first time somebody needs it.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');

const ROLE_KEY = 'hammerPlus';
const ROLE_NAME = '💎 Hammer+';
const ROLE_COLOR = 0xffd166;
const SWEEP_MS = 30 * 60_000;

const hp = () => require('./hammerplus');
const siteGuild = () => require('./website').guildOf?.() ?? null;
/** The profile links (Hammer Launcher's site only): [{ mc, discord }]. */
const links = () => (require('../lib/profile').launcher ? require('../web/profiles').allLinks() : []);

/**
 * Discord user IDs whose Hammer+ is running now: the buyer / named account of a running code, the Discord account a
 * launcher holding a running code reported, and the profile links of an account with a running code – the time added
 * later by someone else counts for all of them. Nothing of an account whose code was removed from a launcher.
 */
function activeUsers(guildId, now = Date.now()) {
  const { discord, accounts } = hp().roleHolders(guildId, now);
  const out = new Set(discord);
  // The buyer of an earlier code of the account keeps the role while a later one (by anybody) runs.
  for (const c of hp().codes(guildId)) if (c.discordId && !c.removedAt && accounts.has(c.mc)) out.add(c.discordId);
  for (const l of links()) if (l.discord && accounts.has(l.mc)) out.add(l.discord);
  return out;
}

const hasPlus = (guildId, userId, now = Date.now()) => activeUsers(guildId, now).has(String(userId));

/**
 * The Minecraft account of this Discord user that has Hammer+ forever → { mc, nick } | null. The same ties as the role
 * (a code written for their Discord account, a code their launcher reports holding, the website's profile link), but
 * only Hammer+ that never ends – a giveaway for Hammer+ gives such a member nothing (src/features/giveaways.js).
 */
function foreverOf(guildId, userId, now = Date.now()) {
  const id = String(userId);
  const all = hp().codes(guildId);
  const nickOf = (mc) => all.filter((c) => c.mc === mc && c.nick).sort((a, b) => b.at - a.at)[0]?.nick ?? null;
  const forever = (mc) => hp().runningUntil(guildId, mc, now) === 0;
  for (const c of [...all].sort((a, b) => b.at - a.at)) if (c.discordId === id && forever(c.mc)) return { mc: c.mc, nick: c.nick ?? nickOf(c.mc) };
  for (const h of Object.values(hp().held(guildId))) {
    if (h.discord === id && h.exp === 0 && Number.isFinite(h.seen) && now - h.seen <= hp().HELD_STALE_MS) return { mc: h.mc, nick: nickOf(h.mc) };
  }
  for (const c of all) if (hp().discordOf(guildId, c.mc, now) === id && forever(c.mc)) return { mc: c.mc, nick: nickOf(c.mc) };
  for (const l of links()) if (l.discord === id && forever(l.mc)) return { mc: l.mc, nick: nickOf(l.mc) };
  return null;
}
const storedId = (guild) => db.roleId(guild.id, ROLE_KEY) ?? db.guild(guild.id).plusRoleId ?? null;

/** The 💎 Hammer+ role – found by its saved ID or its name, made when `create` and missing. null: none / no permission. */
async function role(guild, { create = false } = {}) {
  const id = storedId(guild);
  let r = id ? guild.roles.cache.get(id) ?? (await guild.roles.fetch(id).catch(() => null)) : null;
  r ??= guild.roles.cache.find((x) => x.name === ROLE_NAME) ?? null;
  if (!r && create) {
    r = await guild.roles
      .create({ name: ROLE_NAME, color: ROLE_COLOR, hoist: true, mentionable: false, permissions: 0n, reason: 'Hammer+ – ranga dla graczy z Hammer+' })
      .catch((err) => (console.warn('💎 Hammer+: nie udało się utworzyć rangi (bot potrzebuje uprawnienia Zarządzanie rolami):', err.message), null));
  }
  if (r && storedId(guild) !== r.id) {
    const g = db.guild(guild.id);
    if (g.build?.roles) g.build.roles[ROLE_KEY] = r.id;
    else g.plusRoleId = r.id;
    db.save();
  }
  return r;
}

/**
 * One person's role to match their Hammer+ → 'added' | 'removed' | 'kept' | 'none' (no Hammer+, no role)
 * | 'not-member' | 'failed' (no role / no permission). Never throws.
 */
async function sync(guild, userId, now = Date.now()) {
  if (!guild || !userId) return 'failed';
  const want = hasPlus(guild.id, userId, now);
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  if (!member) return 'not-member';
  const r = await role(guild, { create: want });
  if (!r) return want ? 'failed' : 'none';
  const has = member.roles.cache.has(r.id);
  try {
    if (want && !has) {
      await member.roles.add(r, 'Hammer+ aktywny');
      return 'added';
    }
    if (!want && has) {
      await member.roles.remove(r, 'Hammer+ wygasł');
      return 'removed';
    }
  } catch (err) {
    console.warn(`💎 Hammer+: ranga dla ${member.user?.tag ?? userId}:`, err.message);
    return 'failed';
  }
  return want ? 'kept' : 'none';
}

/** Everyone at once: the role for all who have Hammer+ running, off for all whose Hammer+ ended. → { added, removed } */
async function syncAll(guild, now = Date.now()) {
  const result = { added: 0, removed: 0 };
  if (!guild) return result;
  const active = activeUsers(guild.id, now);
  const r = await role(guild, { create: active.size > 0 });
  if (!r) return result;
  await guild.members.fetch().catch(() => null);
  for (const member of guild.members.cache.filter((m) => m.roles.cache.has(r.id)).values()) {
    if (active.has(member.id)) continue;
    if (await member.roles.remove(r, 'Hammer+ wygasł').then(() => true, () => false)) result.removed += 1;
  }
  for (const id of active) {
    const member = guild.members.cache.get(id);
    if (!member || member.roles.cache.has(r.id)) continue;
    if (await member.roles.add(r, 'Hammer+ aktywny').then(() => true, () => false)) result.added += 1;
  }
  return result;
}

let timer = null;
let soon = null;
/** The sweep: everyone at once, then a wake-up for the next code that ends before the next sweep would come. */
function sweep() {
  const guild = siteGuild();
  if (!guild || !(hp().anyRoleSource(guild.id) || links().length)) return;
  syncAll(guild)
    .catch((err) => console.warn('💎 Hammer+: rangi:', err.message))
    .finally(() => plan(guild.id));
}
function plan(guildId, now = Date.now()) {
  clearTimeout(soon);
  soon = null;
  const at = hp().nextRoleChange(guildId, now);
  if (at === null) return;
  const wait = Math.max(at - now + 5_000, 60_000);
  if (wait >= SWEEP_MS) return; // the regular sweep comes first
  soon = setTimeout(sweep, wait);
  soon.unref?.();
}
hooks.on('ready', () => {
  setTimeout(sweep, 15_000).unref?.();
  timer ??= setInterval(sweep, SWEEP_MS);
  timer.unref?.();
});

/**
 * A launcher reported the code it holds (src/web/launcher.js → PUT plus/holder): the role for that Discord account now,
 * and off the one this code gave it to before (another Discord app on that computer). → the sync answer for `discord`
 * ('added' | 'kept' | 'not-member' | 'none' | 'failed'), 'no-discord' when nobody knows one, 'offline' without the server.
 */
async function held(payload, discord, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) return 'offline';
  const { previous, discord: who } = hp().hold(guild.id, payload, discord, now);
  if (previous) await sync(guild, previous, now).catch(() => null);
  plan(guild.id, now);
  return who ? sync(guild, who, now) : 'no-discord';
}

/**
 * A sign-in in the launcher named the Discord account beside this Minecraft account (POST welcome): remembered, and the
 * role follows when the account has Hammer+ already. → the sync answer, or null (nothing to give, no server).
 */
async function seen(mc, discord, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) return null;
  const previous = hp().noteDiscord(guild.id, mc, discord, now);
  if (previous) await sync(guild, previous, now).catch(() => null);
  return hasPlus(guild.id, discord, now) ? sync(guild, discord, now) : null;
}

/** Hammer+ was given to this Minecraft account just now (a present, a gift code, bought in the launcher): the role at once. */
async function given(mc, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) return 0;
  const ids = new Set(hp().codes(guild.id).filter((c) => c.mc === mc && c.discordId).map((c) => c.discordId));
  for (const h of Object.values(hp().held(guild.id))) if (h.mc === mc && h.discord) ids.add(h.discord);
  for (const l of links()) if (l.mc === mc && l.discord) ids.add(l.discord);
  const known = hp().discordOf(guild.id, mc, now);
  if (known) ids.add(known);
  let added = 0;
  for (const id of ids) if ((await sync(guild, id, now).catch(() => 'failed')) === 'added') added += 1;
  plan(guild.id, now);
  return added;
}

/** The account's code was removed from a launcher (DELETE plus): the role goes from everyone it came from that account. */
async function released(payload, now = Date.now()) {
  const guild = siteGuild();
  if (!guild) return 0;
  const ids = new Set(hp().release(guild.id, payload, now));
  for (const l of links()) if (l.mc === payload.mc && l.discord) ids.add(l.discord);
  let removed = 0;
  for (const id of ids) if ((await sync(guild, id, now).catch(() => 'failed')) === 'removed') removed += 1;
  return removed;
}

/** The owner took Hammer+ from an account (hammerplus.takeAway): the role goes with it. → { until } | null (it had none) */
async function taken(guildId, mc, now = Date.now()) {
  const gone = hp().takeAway(guildId, mc, now);
  if (!gone) return null;
  const guild = siteGuild();
  const ids = new Set([...gone.discord, ...links().filter((l) => l.mc === mc && l.discord).map((l) => l.discord)]);
  if (guild) for (const id of ids) await sync(guild, id, now).catch(() => null);
  return { until: gone.until };
}

// Joined the server after buying (or came back): the role straight away.
hooks.on('memberAdd', (member) => {
  if (member.user?.bot || siteGuild()?.id !== member.guild.id) return;
  if (hasPlus(member.guild.id, member.id)) sync(member.guild, member.id).catch(() => null);
});

module.exports = { ROLE_KEY, ROLE_NAME, activeUsers, hasPlus, foreverOf, role, sync, syncAll, held, seen, given, released, taken, sweep };
