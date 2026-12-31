'use strict';

/**
 * Screenshots and links in tickets – and only there.
 *
 * Everyone in a ticket – its author, the people added to it and the team – may attach files and post links
 * (OWNER_PERMS in tickets.js), and the chat filter never checks links in a ticket (src/features/chatfilter.js). What is
 * left is Discord's own AutoMod: a rule against spam or against links / server invites would block a link, a
 * screenshot or a partner's invite in a ticket as well. So tickets are exempt from those rules:
 *   - the bot's „Filtr spamu” and „Zaproszenia na Discorda”,
 *   - any spam rule (Discord allows one per server – when the server had its own, /zbuduj did not make the bot's),
 *   - a keyword rule someone made by hand whose words or patterns are about links or invites (http, www, discord.gg…).
 * Exempt are the ticket categories (the open one and its overflow categories) and, as well, every open ticket's own
 * channel – so it works even where Discord does not carry a category's exemption over to its channels. A closed or
 * deleted ticket is taken off again. Scam links, slurs and mention spam stay blocked in tickets too, and the rest of the
 * server keeps every rule. Only the exempt channels of a rule are changed, nothing else about it.
 *
 * #📹 filmy-media is exempt the same way (the owner, 31 December: „na kanale filmy-media ludzie z rangą Streamer / Media
 * mogą wysyłać linki … bo teraz im to usuwa przez czat moda”): only that role and the team can write there, and what they
 * write is links – to films, streams and their profiles. There a hand-made rule against single platforms or endings
 * (tiktok, twitch.tv, .com) is left out as well. Every other channel keeps every rule, also for them.
 *
 * Done when /zbuduj makes the rules (executor.automodRules), on start, when a ticket is opened, reopened, closed or
 * deleted, when a new overflow category is made and when /setup changes the ticket category. Channels someone exempted
 * by hand are kept.
 */

const { AutoModerationRuleTriggerType: T, AutoModerationRuleEventType: E } = require('discord.js');
const db = require('../lib/db');
const hooks = require('../lib/hooks');

/** The bot's AutoMod rules (named „<brand> · …”) that leave tickets alone. */
const TICKET_FREE = ['Filtr spamu', 'Zaproszenia na Discorda'];
/** The bot's rules that stay on in tickets too. */
const STAY_ON = ['Oszukańcze linki', 'Wulgaryzmy, obelgi i treści seksualne', 'Spam wzmianek i raidy', 'Oszukańcze nicki i profile'];
const MAX_EXEMPT = 50; // Discord's limit of exempt channels per rule

/** A keyword or regex of a hand-made rule that is about links or server invites. */
const LINKISH = /https?|:\/\/|\bwww\b|\binvite\b|discord(?:app)?\W{0,3}(?:gg|com\W{0,3}invite)|\.gg\b|\bdsc\W{0,3}gg/i;

/** What a hand-made rule against whole platforms or endings is made of – it would block a creator's own links. */
const PLATFORM = /tiktok|youtu\W{0,3}be|twitch|\bkick\W{0,3}com|instagram|facebook|\bfb\W{0,3}watch|twitter|\bx\W{0,3}com\b|^\W*(?:com|pl|tv|be|net|org|gg|me|eu|io)\W*$/i;
const MEDIA_CHANNEL = 'mediaVideos';

const named = (name, ends) => ends.some((s) => String(name ?? '').endsWith(` · ${s}`));

/**
 * Whether tickets are exempt from this rule. Takes the rule (from Discord) or, for the bot's own rules, just its name.
 */
function ticketFree(rule) {
  const name = typeof rule === 'string' ? rule : rule?.name;
  if (named(name, TICKET_FREE)) return true;
  if (typeof rule === 'string' || !rule || named(name, STAY_ON)) return false;
  if (rule.eventType != null && rule.eventType !== E.MessageSend) return false;
  if (rule.triggerType === T.Spam) return true;
  if (rule.triggerType !== T.Keyword) return false; // slurs presets, mention spam, member profiles: never
  return wordsOf(rule).some((k) => LINKISH.test(k));
}
const wordsOf = (rule) => [...(rule.triggerMetadata?.keywordFilter ?? []), ...(rule.triggerMetadata?.regexPatterns ?? [])].map(String);

/** Whether #📹 filmy-media is exempt from this rule: whatever leaves tickets alone, and a hand-made rule against platforms. */
function mediaFree(rule) {
  if (ticketFree(rule)) return true;
  if (typeof rule === 'string' || !rule || named(rule.name, STAY_ON) || rule.triggerType !== T.Keyword) return false;
  if (rule.eventType != null && rule.eventType !== E.MessageSend) return false;
  return wordsOf(rule).some((k) => PLATFORM.test(k));
}

/** #📹 filmy-media, when this server has it. */
function mediaChannel(guild) {
  const id = db.channelId(guild.id, MEDIA_CHANNEL);
  return id && guild.channels.cache.has(id) ? id : null;
}

/** The categories open tickets live in (the closed one is not needed – nobody but the team writes there). */
function ticketCategories(guild) {
  const s = db.settings(guild.id);
  return [...new Set([s.categoryId, ...(s.overflowCategoryIds ?? [])])].filter((id) => id && guild.channels.cache.has(id));
}

/** The open tickets' channels, the newest first. */
function openTicketChannels(guild) {
  return db
    .tickets((t) => t.guildId === guild.id && t.status === 'open' && guild.channels.cache.has(t.channelId))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .map((t) => t.channelId);
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Brings the exempt channels of every ticket-free AutoMod rule up to date: the ticket categories, #📹 filmy-media and the
 * open tickets in, closed and deleted tickets out, channels exempted by hand kept (the categories and filmy-media first,
 * then those, then the newest tickets – at most 50).
 * @returns {Promise<{ updated: string[], errors: string[] }>}
 */
async function exemptTickets(guild, { reason = 'Linki w ticketach i na filmy-media' } = {}) {
  const res = { updated: [], errors: [] };
  if (!guild?.autoModerationRules) return res;
  const cats = ticketCategories(guild);
  const open = openTicketChannels(guild);
  const media = mediaChannel(guild);
  const rules = await guild.autoModerationRules.fetch().catch((err) => {
    res.errors.push(`Reguły AutoMod: ${err?.message ?? err}`);
    return null;
  });
  for (const rule of rules?.values() ?? []) {
    const tickets = ticketFree(rule);
    if (!tickets && !(media && mediaFree(rule))) continue;
    const fixed = [...(tickets ? cats : []), ...(media ? [media] : [])];
    const ours = (id) => fixed.includes(id) || (tickets && db.getTicket(id)?.guildId === guild.id);
    const have = [...(rule.exemptChannels?.keys?.() ?? [])];
    const byHand = have.filter((id) => !ours(id) && guild.channels.cache.has(id));
    const next = [...new Set([...fixed, ...byHand, ...(tickets ? open : [])])].slice(0, MAX_EXEMPT);
    // Only our own part decides – a rule is not edited just because a channel exempted by hand is gone.
    if (sameSet(next.filter(ours), have.filter(ours))) continue;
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
  if (res.updated.length) console.log(`🎫 AutoMod: screeny, linki i zaproszenia przechodzą w ticketach i na filmy-media (${res.updated.map((n) => `„${n}”`).join(', ')}).`);
  for (const e of res.errors) console.warn(`🎫 Tickety – nie udało się zwolnić ticketów z reguły AutoMod ${e}`);
  return res;
}

// One run at a time per server, so two tickets opened together never write over each other's exemption; a run asked
// for while another is going happens once after it (later asks join it).
const lanes = new Map(); // guildId → { running, queued }

/** Starts exemptTicketsQuietly for this server as soon as the run before it is done; resolves with its outcome. */
function exemptTicketsSoon(guild) {
  if (!guild?.id) return Promise.resolve({ updated: [], errors: [] });
  const lane = lanes.get(guild.id) ?? {};
  lanes.set(guild.id, lane);
  if (lane.queued) return lane.queued;
  const run = Promise.resolve(lane.running)
    .catch(() => null)
    .then(() => {
      lane.queued = null;
      return exemptTicketsQuietly(guild);
    });
  lane.queued = run;
  lane.running = run;
  run
    .finally(() => {
      if (lane.running === run && !lane.queued) lanes.delete(guild.id);
    })
    .catch(() => null);
  return run;
}

/** Waits until the runs asked for this server so far are done (for tests and shutdown). */
const settled = (guild) => Promise.resolve(lanes.get(guild?.id)?.running).catch(() => null);

hooks.on('ready', async (client) => {
  for (const guild of client?.guilds?.cache?.values?.() ?? []) await exemptTicketsSoon(guild);
});
// A new ticket in, a closed or deleted one out (reopening calls exemptTicketsSoon in tickets.js).
hooks.on('ticketOpened', ({ guild }) => {
  exemptTicketsSoon(guild);
});
hooks.on('ticketClosed', ({ channel }) => {
  exemptTicketsSoon(channel?.guild);
});

module.exports = { TICKET_FREE, STAY_ON, MAX_EXEMPT, LINKISH, PLATFORM, ticketFree, mediaFree, mediaChannel, ticketCategories, openTicketChannels, exemptTickets, exemptTicketsQuietly, exemptTicketsSoon, settled };
