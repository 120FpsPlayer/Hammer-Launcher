'use strict';

/**
 * The Discord side of the admin panel's „Połączenia” card (src/web/connections.js): is the bot on its server, and is
 * the server missing anything the bot already knows how to make – its custom emojis (the młotek coin, the logo…),
 * roles, categories and channels added to the layout since the server was built?
 *
 * status(guild) only looks (at what discord.js has in memory – no request to Discord). The one thing it can do is
 * syncEmojis(guild, by): the very sync `/zbuduj tylko:emojis` runs, for the panel's „Wgraj brakujące emotki” button
 * (owner only – the web route checks). Roles and channels stay with `/zbuduj tylko:update`: that command also removes
 * and moves things, so it is not a button on a web page.
 */

const config = require('../lib/config');
const db = require('../lib/db');
const { slash } = require('../lib/commandsPl');
const { ROLES, CATEGORIES } = require('../builder/layout');

const emojis = () => require('../builder/emojis');
const builder = () => require('../builder/session');
const problem = (status, message) => Object.assign(new Error(message), { status });

/** Roles, categories and channels of the layout that this (built) server does not have → their names as the layout has them. */
function missingOf(guild) {
  const build = db.build(guild.id);
  if (!build) return { roles: [], categories: [], channels: [] };
  const { channelWanted } = require('../builder/executor');
  const has = (cache, id) => Boolean(id && cache.has(id));
  const roles = ROLES.filter((r) => !has(guild.roles.cache, build.roles?.[r.key])).map((r) => r.name);
  const categories = CATEGORIES.filter((c) => !has(guild.channels.cache, build.categories?.[c.key])).map((c) => c.name);
  const channels = CATEGORIES.flatMap((c) => c.channels.filter(channelWanted).filter((ch) => !has(guild.channels.cache, build.channels?.[ch.key])).map((ch) => ch.name));
  return { roles, categories, channels };
}

/**
 * → { connected, name, members, built, busy (a /zbuduj is running), emojis { wanted, have, missing, outdated, limit,
 *     used, room } | null, missing { roles, categories, channels }, commands { update, emojis, build } }
 * – guild: null while the bot is not connected.
 */
function status(guild) {
  const commands = { update: `${slash('build')} tylko:update`, emojis: `${slash('build')} tylko:emojis`, build: slash('build') };
  if (!guild) return { connected: false, name: null, members: null, built: false, busy: false, emojis: null, missing: { roles: [], categories: [], channels: [] }, commands };
  const built = Boolean(db.build(guild.id));
  let emojiState = null;
  try {
    emojiState = emojis().emojiState(guild);
  } catch {
    emojiState = null; // (the card then simply says nothing about emojis)
  }
  return { connected: true, name: guild.name ?? config.brand.name, members: guild.memberCount ?? null, built, busy: builder().running.has(guild.id), emojis: emojiState, missing: missingOf(guild), commands };
}

/**
 * „Wgraj brakujące emotki”: the same sync as `/zbuduj tylko:emojis` – uploads what is missing, replaces the bot's own
 * outdated ones, never touches emojis people uploaded. One build at a time per server, like the command.
 * → { result, text (the same summary the command shows), status }
 */
async function syncEmojis(guild, by) {
  const running = builder().running;
  if (running.has(guild.id)) throw problem(409, `Na serwerze trwa właśnie budowa albo aktualizacja (${slash('build')}) – poczekaj, aż się skończy, i kliknij ponownie.`);
  running.set(guild.id, { abort: false });
  try {
    const result = await emojis().syncEmojis(guild, { reason: `Emotki ${config.brand.name} (z panelu admina, na prośbę ${by})` });
    return { result, text: emojis().describeEmojiResult(result), status: null };
  } catch (err) {
    throw problem(502, `Discord nie pozwolił wgrać emotek: ${String(err.message).slice(0, 200)}. Sprawdź, czy bot ma uprawnienie „Zarządzanie wyrażeniami”.`);
  } finally {
    running.delete(guild.id);
  }
}

module.exports = { status, syncEmojis, missingOf };
