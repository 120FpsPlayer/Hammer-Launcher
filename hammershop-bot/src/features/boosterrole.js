'use strict';

/**
 * 🚀 Booster – the reward the #boosterzy card promises: a hoisted role near the top of the member list for everyone who
 * boosts the server. Discord makes its own "Server Booster" role only after the very first boost, so the bot keeps a
 * role of its own: made when the bot starts (so the team sees it before anybody boosts), placed above the community
 * roles (🧪 Tester / 💎 Hammer+, on the shop server 🧡 Stały Klient), given the moment someone boosts and taken away when the boost ends. Nobody hands it
 * out by hand – a member who is given it without boosting loses it at the next check.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');

const ROLE_KEY = 'booster';
const ROLE_NAME = '🚀 Booster';
const ROLE_COLOR = 0xf47fff; // Discord's own boost pink
const SWEEP_MS = 30 * 60_000;
/** Roles the booster role goes above, if the server has them (the highest one found wins). */
const ABOVE = ['tester', 'partner', 'hammerPlus', 'loyal', 'customer'];

const boosting = (member) => Boolean(member?.premiumSince ?? member?.premiumSinceTimestamp);

const storedId = (guild) => db.roleId(guild.id, ROLE_KEY) ?? db.guild(guild.id).boosterRoleId ?? null;

function remember(guild, role) {
  if (storedId(guild) === role.id) return;
  const g = db.guild(guild.id);
  if (g.build?.roles) g.build.roles[ROLE_KEY] = role.id;
  else g.boosterRoleId = role.id;
  db.save();
}

/** Above the community roles (🧪 Tester, 💎 Hammer+, 🧡 Stały Klient), so boosters are listed first. Never throws. */
async function place(guild, role) {
  let anchor = null;
  for (const key of ABOVE) {
    const r = guild.roles.cache.get(db.roleId(guild.id, key) ?? '');
    if (r && r.id !== role.id && (!anchor || r.position > anchor.position)) anchor = r;
  }
  const top = guild.members.me?.roles?.highest?.position ?? 0;
  if (!anchor || role.position > anchor.position || anchor.position + 1 >= top) return false;
  return guild.roles
    .setPositions([{ role: role.id, position: anchor.position + 1 }])
    .then(() => true)
    .catch(() => false);
}

/** The 🚀 Booster role – found by its saved ID or name, made (and placed) when missing. null: no permission. */
async function role(guild) {
  const id = storedId(guild);
  let r = id ? guild.roles.cache.get(id) ?? (await guild.roles.fetch?.(id).catch(() => null)) ?? null : null;
  r ??= guild.roles.cache.find((x) => x.name === ROLE_NAME) ?? null;
  if (!r) {
    r = await guild.roles
      .create({ name: ROLE_NAME, colors: { primaryColor: ROLE_COLOR }, hoist: true, mentionable: false, permissions: 0n, reason: 'Ranga dla boosterów serwera' })
      .catch((err) => (console.warn('🚀 Booster: nie udało się utworzyć rangi (bot potrzebuje uprawnienia Zarządzanie rolami):', err.message), null));
    if (r) await place(guild, r);
  }
  if (r) remember(guild, r);
  return r;
}

/** One member's role to match their boost → 'added' | 'removed' | 'kept' | 'none' | 'failed'. Never throws. */
async function sync(member) {
  if (!member?.guild || member.user?.bot) return 'none';
  const want = boosting(member);
  const r = await role(member.guild);
  if (!r) return 'failed';
  const has = member.roles.cache.has(r.id);
  try {
    if (want && !has) {
      await member.roles.add(r, 'Boost serwera');
      return 'added';
    }
    if (!want && has) {
      await member.roles.remove(r, 'Boost serwera się skończył');
      return 'removed';
    }
  } catch (err) {
    console.warn(`🚀 Booster: ranga dla ${member.user?.tag ?? member.id}:`, err.message);
    return 'failed';
  }
  return want ? 'kept' : 'none';
}

/** Everybody on one server: the role for each booster, off for everyone else. → { added, removed } */
async function syncAll(guild) {
  const result = { added: 0, removed: 0 };
  const r = guild ? await role(guild) : null;
  if (!r) return result;
  await guild.members.fetch?.().catch(() => null);
  for (const member of guild.members.cache.values()) {
    if (member.user?.bot) continue;
    const want = boosting(member);
    const has = member.roles.cache.has(r.id);
    if (want && !has && (await member.roles.add(r, 'Boost serwera').then(() => true, () => false))) result.added += 1;
    if (!want && has && (await member.roles.remove(r, 'Boost serwera się skończył').then(() => true, () => false))) result.removed += 1;
  }
  return result;
}

let timer = null;
hooks.on('ready', (client) => {
  const run = () => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) syncAll(guild).catch((err) => console.warn('🚀 Booster: rangi:', err.message));
  };
  setTimeout(run, 20_000).unref?.();
  timer ??= setInterval(run, SWEEP_MS);
  timer.unref?.();
});

// Boosted, or the boost ended (or someone handed the role out by hand): fixed right away.
hooks.on('memberUpdate', (before, after) => {
  if (!after?.guild || after.user?.bot) return;
  const id = storedId(after.guild);
  const changed = boosting(before) !== boosting(after) || (id && before?.roles?.cache?.has(id) !== after.roles?.cache?.has(id));
  if (changed) sync(after).catch(() => null);
});

module.exports = { ROLE_KEY, ROLE_NAME, ROLE_COLOR, boosting, role, sync, syncAll };
