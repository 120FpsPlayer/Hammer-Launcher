'use strict';

/**
 * 🤝 Partner – a role for the people behind our partner servers (the 🤝 PARTNERSTWA category, src/features/partners.js).
 * It gives nothing a verified member does not already have (no permissions of its own): it only lists partners on
 * their own, above 💎 Hammer+. The team hands it out by hand. The layout has it (src/builder/layout.launcher.js), so
 * /build only:update makes it too – this makes it the moment the bot starts, so nobody has to rebuild the server for
 * one role. Only on a server whose layout has the role (the launcher's); placed once, when it is made – a role the
 * team moves later stays where they put it.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const config = require('../lib/config');

const ROLE_KEY = 'partner';
/** Roles the partner role goes above, if the server has them (the highest one found wins). */
const ABOVE = ['hammerPlus', 'loyal', 'customer'];

/** The role as the server layout describes it – null when this profile's layout has none. */
const definition = () => require('../builder/layout').ROLES.find((r) => r.key === ROLE_KEY) ?? null;

const storedId = (guild) => db.roleId(guild.id, ROLE_KEY) ?? db.guild(guild.id).partnerRoleId ?? null;

function remember(guild, role) {
  if (storedId(guild) === role.id) return;
  const g = db.guild(guild.id);
  if (g.build?.roles) g.build.roles[ROLE_KEY] = role.id;
  else g.partnerRoleId = role.id;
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

/** The 🤝 Partner role – found by its saved ID or name, made (and placed) when missing. null: not on this server's layout, or no permission. */
async function role(guild) {
  const def = definition();
  if (!guild || !def) return null;
  const id = storedId(guild);
  let r = id ? guild.roles.cache.get(id) ?? (await guild.roles.fetch?.(id).catch(() => null)) ?? null : null;
  // With role icons the emoji is the icon and the name is without it (src/builder/executor.js roleOptions).
  const names = new Set([def.name, def.name.replace(/^\S+\s+/, '')]);
  r ??= guild.roles.cache.find((x) => names.has(x.name)) ?? null;
  if (!r) {
    const { createRole } = require('../builder/executor');
    const roleIcons = config.server?.rolesWithIcons !== false && (guild.features ?? []).includes('ROLE_ICONS');
    r = await createRole(guild, def, { roleIcons, reason: 'Ranga dla partnerów' }).catch(
      (err) => (console.warn('🤝 Partner: nie udało się utworzyć rangi (bot potrzebuje uprawnienia Zarządzanie rolami):', err.message), null),
    );
    if (r) await place(guild, r);
  }
  if (r) remember(guild, r);
  return r;
}

hooks.on('ready', (client) => {
  if (!definition()) return;
  setTimeout(() => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) role(guild).catch((err) => console.warn('🤝 Partner: ranga:', err.message));
  }, 25_000).unref?.();
});

module.exports = { ROLE_KEY, role };
