'use strict';

/**
 * „Motyw sezonowy” on Discord (the switch: src/lib/season.js, the admin panel's Komunikat tab). While the Christmas
 * look is on, the server gets the festive icon – assets/brand/logo-<config.server.logo>-christmas.png, when the logo
 * has one (Hammer Launcher's has: the voxel hammer under snow) – and a 🎄 in front of its name.
 *
 * Before the first change the bot keeps what is there now: the name, and the icon as a file in data/season/. Switching
 * back (the panel's „Zwykły”, or the end of the automatic window on 6 January) puts exactly that back – also when
 * someone changed the name or the icon in the meantime, the look from before the holidays returns. Checked a moment
 * after the start, every 10 minutes (the automatic window starts and ends by itself) and at once when the switch
 * changes in the panel. Every change goes to the bot's log channel.
 */

const fs = require('node:fs');
const path = require('node:path');
const db = require('../lib/db');
const config = require('../lib/config');
const hooks = require('../lib/hooks');
const season = require('../lib/season');
const { ASSETS, COLORS } = require('../lib/theme');
const { sendLog, logEmbed } = require('../lib/utils');

const TREE = '🎄';
const REASON = 'Motyw sezonowy (panel admina strony)';
const NAME_MAX = 100; // Discord's limit for a server name

const backupDir = () => path.join(db.dataDir, 'season');
const backupFile = (guildId) => path.join(backupDir(), `ikona-${guildId}.png`);

/** The festive icon of the configured logo – null when that logo has none. */
function festiveIcon() {
  const name = String(config.server?.logo || 'hammer').replace(/[^a-z-]/gi, '');
  const file = path.join(ASSETS, 'brand', `logo-${name}-christmas.png`);
  return fs.existsSync(file) ? file : null;
}

/** The name with the tree in front (once), within Discord's limit. */
const festiveName = (name) => (String(name).startsWith(TREE) ? String(name) : `${TREE} ${name}`.slice(0, NAME_MAX));

/** What the bot remembers per server: { look: 'christmas', name, icon (file | null), at } while the festive look is on. */
const saved = (guild) => db.guild(guild.id).season ?? null;
function remember(guild, value) {
  const g = db.guild(guild.id);
  if (value) g.season = value;
  else delete g.season;
  db.save();
}

async function downloadIcon(guild) {
  const url = guild.iconURL?.({ extension: 'png', size: 1024 });
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 10 * 1024 * 1024) return null;
    fs.mkdirSync(backupDir(), { recursive: true });
    fs.writeFileSync(backupFile(guild.id), bytes);
    return backupFile(guild.id);
  } catch {
    return null;
  }
}

/**
 * Puts the look that should be on now on one server. → { changed: false } when it already is, otherwise
 * { changed: true, look: 'christmas' | null, errors: [] }.
 */
async function sync(guild, now = Date.now()) {
  if (!guild || guild.available === false || !db.build(guild.id)) return { changed: false }; // a server the bot did not build is not dressed up
  const want = season.current(require('../web/store').getSeason().mode, now);
  const have = saved(guild);
  if (want === season.CHRISTMAS && !have) {
    const errors = [];
    // What was there before the holidays – kept first, so it can always come back.
    const before = { look: season.CHRISTMAS, name: guild.name, icon: await downloadIcon(guild), at: now };
    remember(guild, before);
    const icon = festiveIcon();
    if (icon) await guild.setIcon(icon, REASON).catch((err) => errors.push(`Ikona: ${err.message}`));
    await guild.edit({ name: festiveName(guild.name), reason: REASON }).catch((err) => errors.push(`Nazwa: ${err.message}`));
    return { changed: true, look: season.CHRISTMAS, errors };
  }
  if (!want && have) {
    const errors = [];
    if (have.name) await guild.edit({ name: have.name, reason: REASON }).catch((err) => errors.push(`Nazwa: ${err.message}`));
    const icon = have.icon && fs.existsSync(have.icon) ? have.icon : require('../builder/executor').logoPath(config.server?.logo);
    await guild.setIcon(icon, REASON).catch((err) => errors.push(`Ikona: ${err.message}`));
    if (!errors.length) {
      remember(guild, null);
      fs.rmSync(backupFile(guild.id), { force: true });
    }
    return { changed: true, look: null, errors };
  }
  return { changed: false };
}

/** sync() with a line on the log channel when something changed. */
async function syncAndLog(guild, now = Date.now()) {
  const res = await sync(guild, now).catch((err) => ({ changed: true, look: undefined, errors: [err.message] }));
  if (!res.changed) return res;
  const title = res.look === season.CHRISTMAS ? '🎄 Świąteczny wygląd serwera' : res.look === null ? '🔨 Zwykły wygląd serwera wrócił' : '⚠️ Motyw sezonowy';
  const text =
    res.look === season.CHRISTMAS
      ? `Serwer ma świąteczną ikonę i ${TREE} przed nazwą. Poprzednia nazwa i ikona są zapisane – wrócą same, gdy motyw się skończy (panel admina → Komunikat → „Motyw sezonowy”).`
      : res.look === null
        ? 'Nazwa i ikona serwera są takie jak przed świętami.'
        : 'Nie udało się zmienić wyglądu serwera.';
  const errors = res.errors?.length ? `\n\n⚠️ ${res.errors.join(' · ')}` : '';
  await sendLog(guild, { embeds: [logEmbed(COLORS.brand, title).setDescription(`${text}${errors}`)] }).catch(() => null);
  return res;
}

/** Every built server (a client with its guilds). */
async function syncAll(client, now = Date.now()) {
  for (const guild of client?.guilds?.cache?.values?.() ?? []) await syncAndLog(guild, now);
}

/** For the panel: does the Discord server wear the festive look now, and can it (a festive icon exists)? */
const discordInfo = (guild) => (guild ? { festive: Boolean(saved(guild)), icon: Boolean(festiveIcon()) } : null);

hooks.every('season', 10 * 60_000, (client) => syncAll(client), 30_000);

module.exports = { sync, syncAndLog, syncAll, discordInfo, festiveIcon, festiveName, TREE };
