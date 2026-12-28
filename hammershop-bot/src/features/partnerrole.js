'use strict';

/**
 * 🤝 Partner and 🎥 Streamer – roles for the people behind our partner servers (the 🤝 PARTNERSTWA category,
 * src/features/partners.js) and for those who stream: our streamers (the 🎥 STREAMERZY category) and the partners with
 * the 🎥 Streamer add-on (src/features/streamers.js). And 🎬 Media (20 December) – creators who post films about us and
 * get a monthly reward (src/features/media.js). And 💼 Współpraca (28 December) – everyone else who works with us.
 * Neither gives anything a verified member does not already have (no permissions of their own): they only list those
 * people on their own, above 💎 Hammer+ (🤝 Partner first, 🎥 Streamer under it). The team hands them out by hand. The
 * layout has them (src/builder/layout.launcher.js), so /build only:update makes them too – this makes them the moment
 * the bot starts, so nobody has to rebuild the server for one role. Only on a server whose layout has the role (the
 * launcher's); placed once, when made – a role the team moves later stays where they put it.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const config = require('../lib/config');

const ROLE_KEY = 'partner';
/** The roles this keeps on the server, in the order they are made: each new one goes right above 💎 Hammer+, so the one made first ends highest. */
const KINDS = {
  partner: { legacy: 'partnerRoleId', reason: 'Ranga dla partnerów', log: '🤝 Partner' },
  streamer: { legacy: 'streamerRoleId', reason: 'Ranga dla streamerów – naszych i partnerów, którzy streamują', log: '🎥 Streamer' },
  media: { legacy: 'mediaRoleId', reason: 'Ranga dla twórców Media', log: '🎬 Media' },
  collab: { legacy: 'collabRoleId', reason: 'Ranga dla osób, z którymi współpracujemy', log: '💼 Współpraca' },
};
/** Roles these roles go above, if the server has them (the highest one found wins). */
const ABOVE = ['hammerPlus', 'loyal', 'customer'];

/** The role as the server layout describes it – null when this profile's layout has none. */
const definition = (key = ROLE_KEY) => require('../builder/layout').ROLES.find((r) => r.key === key) ?? null;

const storedId = (guild, key) => db.roleId(guild.id, key) ?? db.guild(guild.id)[KINDS[key].legacy] ?? null;

function remember(guild, key, role) {
  if (storedId(guild, key) === role.id) return;
  const g = db.guild(guild.id);
  if (g.build?.roles) g.build.roles[key] = role.id;
  else g[KINDS[key].legacy] = role.id;
  db.save();
}

/** Right above 💎 Hammer+ (on the shop server 🧡 Stały Klient). Never throws. */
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

/**
 * The 🤝 Partner (key 'partner'), 🎥 Streamer ('streamer'), 🎬 Media ('media') or 💼 Współpraca ('collab') role – found by its saved ID or name, made (and placed)
 * when missing. null: not on this server's layout, or no permission.
 */
async function role(guild, key = ROLE_KEY) {
  const def = KINDS[key] ? definition(key) : null;
  if (!guild || !def) return null;
  const id = storedId(guild, key);
  let r = id ? guild.roles.cache.get(id) ?? (await guild.roles.fetch?.(id).catch(() => null)) ?? null : null;
  // With role icons the emoji is the icon and the name is without it (src/builder/executor.js roleOptions).
  const names = new Set([def.name, def.name.replace(/^\S+\s+/, '')]);
  r ??= guild.roles.cache.find((x) => names.has(x.name)) ?? null;
  if (!r) {
    const { createRole } = require('../builder/executor');
    const roleIcons = config.server?.rolesWithIcons !== false && (guild.features ?? []).includes('ROLE_ICONS');
    r = await createRole(guild, def, { roleIcons, reason: KINDS[key].reason }).catch(
      (err) => (console.warn(`${KINDS[key].log}: nie udało się utworzyć rangi (bot potrzebuje uprawnienia Zarządzanie rolami):`, err.message), null),
    );
    if (r) await place(guild, r);
  }
  if (r) remember(guild, key, r);
  return r;
}

hooks.on('ready', (client) => {
  if (!Object.keys(KINDS).some((key) => definition(key))) return;
  setTimeout(async () => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      for (const key of Object.keys(KINDS)) await role(guild, key).catch((err) => console.warn(`${KINDS[key].log}: ranga:`, err.message));
    }
  }, 25_000).unref?.();
});

module.exports = { ROLE_KEY, KINDS, role };
