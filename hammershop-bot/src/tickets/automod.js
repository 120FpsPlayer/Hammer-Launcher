'use strict';

/**
 * Screenshots and links in tickets – and only there.
 *
 * The ticket's owner and the people added to it may attach files and post links (OWNER_PERMS in tickets.js), and the
 * chat filter never checks links in a ticket (src/features/chatfilter.js). What is left is Discord's own AutoMod: the
 * bot's rules „Filtr spamu” and „Zaproszenia na Discorda” would block a link – or a server invite in a partnership
 * ticket – there as well. So the ticket categories (the open one and its overflow categories; an exempt category
 * exempts every channel in it) are exempt from those two rules. Scam links, slurs and mention spam stay blocked in
 * tickets too, and the rest of the server keeps every rule.
 *
 * Done when /zbuduj makes the rules (executor.automodRules), on start for rules made before, when a new overflow
 * category is made and when /setup changes the ticket category. Channels someone exempted by hand are kept.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');

/** The bot's AutoMod rules (named „<brand> · …”) that leave tickets alone. */
const TICKET_FREE = ['Filtr spamu', 'Zaproszenia na Discorda'];
const MAX_EXEMPT = 50; // Discord's limit of exempt channels per rule

const ticketFree = (name) => TICKET_FREE.some((s) => String(name ?? '').endsWith(` · ${s}`));

/** The categories open tickets live in (the closed one is not needed – nobody but the team writes there). */
function ticketCategories(guild) {
  const s = db.settings(guild.id);
  return [...new Set([s.categoryId, ...(s.overflowCategoryIds ?? [])])].filter((id) => id && guild.channels.cache.has(id));
}

/**
 * Adds the ticket categories to the exempt channels of the bot's ticket-free AutoMod rules.
 * @returns {Promise<{ updated: string[], errors: string[] }>}
 */
async function exemptTickets(guild, { reason = 'Screeny i linki w ticketach' } = {}) {
  const res = { updated: [], errors: [] };
  const cats = ticketCategories(guild);
  if (!cats.length || !guild.autoModerationRules) return res;
  const rules = await guild.autoModerationRules.fetch().catch((err) => {
    res.errors.push(`Reguły AutoMod: ${err?.message ?? err}`);
    return null;
  });
  for (const rule of rules?.values() ?? []) {
    if (!ticketFree(rule.name)) continue;
    const have = [...(rule.exemptChannels?.keys?.() ?? [])];
    const missing = cats.filter((id) => !have.includes(id));
    if (!missing.length) continue;
    // The tickets first, so they always fit; channels deleted since are let go.
    const next = [...missing, ...have.filter((id) => guild.channels.cache.has(id))].slice(0, MAX_EXEMPT);
    try {
      await rule.edit({ exemptChannels: next, reason });
      res.updated.push(rule.name);
    } catch (err) {
      res.errors.push(`${rule.name}: ${err?.message ?? err}`);
    }
  }
  return res;
}

/** exemptTickets with its outcome in the console – for the moments nobody waits for an answer. */
async function exemptTicketsQuietly(guild) {
  const res = await exemptTickets(guild).catch((err) => ({ updated: [], errors: [err?.message ?? String(err)] }));
  if (res.updated.length) console.log(`🎫 Tickety: AutoMod nie blokuje już screenów i linków w ticketach (${res.updated.map((n) => `„${n}”`).join(', ')}).`);
  for (const e of res.errors) console.warn(`🎫 Tickety – nie udało się zwolnić ticketów z reguły AutoMod ${e}`);
  return res;
}

hooks.on('ready', async (client) => {
  for (const guild of client?.guilds?.cache?.values?.() ?? []) await exemptTicketsQuietly(guild);
});

module.exports = { TICKET_FREE, MAX_EXEMPT, ticketFree, ticketCategories, exemptTickets, exemptTicketsQuietly };
