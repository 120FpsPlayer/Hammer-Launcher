'use strict';

/**
 * „Status usług” on Discord – the alarm. When the services Hammer Launcher depends on stop working (src/web/status.js:
 * Microsoft's sign-in, Mojang's downloads and Java, Modrinth, Fabric), players get one message on #📶 status: what does
 * not work, since when, that it is an outage on Microsoft's / Mojang's / Modrinth's side and not their computer, and what
 * they can do meanwhile – with the /status page as a button. When it works again, the same message is edited to
 * „Naprawione” (how long it lasted) and a short reply under it tells everybody who saw the alarm. The team's log
 * (#📋 logi-serwera – sendLog) gets both, with what exactly did not answer.
 *
 * Without spam:
 *   - one message per outage. Components that go down together (Mojang's file servers take Minecraft and Java with
 *     them) share one message; one that recovers while others are still down is marked ✅ in it, silently.
 *   - „Naprawione” waits until everything in the message has worked for QUIET_MS. A service that fails again within
 *     that time carries on in the same message („z przerwami”) instead of a new alarm every few minutes.
 *   - what was posted is remembered in db.json (statusAlarm: the message ids and which outages they are about), so a
 *     restart never posts it again; the check that runs right after a start stays quiet – the alarm waits for the
 *     first fresh round of checks (a stale outage from before the restart that has ended meanwhile is only marked fixed).
 *
 * The board: #📶 status's card (/build's – src/builder/content.launcher.js) shows what works right now – each service,
 * how fast it answers, its last 24 hours and when it was last checked. `keepBoard` keeps it the NEWEST message of the
 * channel – after an alarm or a „naprawione” reply it is sent again under them and the old one goes (build.posts.status
 * follows, so /zbuduj tylko:update keeps editing the right one) – and edits it when what it shows changes (once per
 * round of checks: the time of the last check is the proof the checks run).
 *
 * Where: #📶 status (the channel key 'status' of the Hammer Launcher layout – src/builder/layout.launcher.js; a server
 * built before it existed gets it with /zbuduj tylko:update). Until then only the team's log hears about it, with that
 * hint. Hammer Launcher's server only (BOT_PROFILE=launcher) – the checks run there.
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const status = require('../web/status');
const { env } = require('../env');
const { COLORS } = require('../lib/theme');
const { embed, logEmbed, sendLog, duration, truncate } = require('../lib/utils');
const { slash } = require('../lib/commandsPl');
const { linkBtn, row } = require('../lib/v2');

const QUIET_MS = 5 * 60_000; // everything in a message must work this long before „Naprawione”
const SYNC_MS = 60_000;

/** What was posted, per server: { posts: [{ id, at, channelId, messageId, parts: { component: { incident, start, end, again } } }] } */
function alarms(guild) {
  const g = db.guild(guild.id);
  if (!g.statusAlarm || !Array.isArray(g.statusAlarm.posts)) g.statusAlarm = { posts: [] };
  return g.statusAlarm;
}

/** #📶 status – null when the server does not have it (yet). */
function statusChannel(guild) {
  const channel = guild.channels.cache.get(db.channelId(guild.id, 'status') ?? '');
  return channel?.isTextBased?.() ? channel : null;
}

/** The /status page – only with an https PUBLIC_URL (a link button needs a real address). */
function pageUrl() {
  const base = env.web.publicUrl;
  return /^https:\/\//.test(base ?? '') ? `${base}${require('../web/pages').pathOf('status')}` : null;
}

const at = (ms, style = 't') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const labels = (parts) => parts.map((p) => p.c.label).join(', ');
/** The parts of a post with their component (a component that is no longer checked is left out). */
const partsOf = (post) =>
  Object.entries(post.parts)
    .map(([id, part]) => ({ id, ...part, c: status.component(id) }))
    .filter((p) => p.c);

/** The players' message: what is down (and what already works again), whose outage it is, what to do. */
function render(post) {
  const parts = partsOf(post);
  const open = parts.filter((p) => p.end == null);
  const fixed = parts.filter((p) => p.end != null);
  const url = pageUrl();
  if (!open.length) {
    const lines = fixed.map((p) => `**✅ ${p.c.label}** – nie działało od ${at(p.start, 'f')} do ${at(p.end)} (${duration(p.end - p.start)}).`);
    const e = embed(COLORS.success)
      .setTitle(truncate(`✅ Naprawione: ${labels(fixed)}`, 256))
      .setDescription(`${lines.join('\n')}\n\nWszystko działa normalnie – możesz grać dalej. Dzięki za cierpliwość! 🧡`);
    if (url) e.setURL(url);
    return { embeds: [e], components: url ? [row(linkBtn(url, 'Status na stronie', '📶'))] : [] };
  }
  const down = open.map((p) => {
    const since = `${p.again ? 'Nie działa (z przerwami)' : 'Nie działa'} od ${at(p.start)} (${at(p.start, 'R')}).`;
    return `**🔴 ${p.c.label}**\n${since} ${p.c.impact}\n-# To awaria po stronie ${p.c.side} – nie Twojego komputera ani launchera.`;
  });
  const back = fixed.map((p) => `**✅ ${p.c.label}**\nDziała znowu od ${at(p.end)} – awaria trwała ${duration(p.end - p.start)}.`);
  const tips = [...new Set(open.flatMap((p) => p.c.tips))];
  const what = ['Nie reinstaluj launchera ani Minecrafta – to nic nie da, problem nie jest u Ciebie.', ...tips].map((t) => `> ${t}`).join('\n');
  const e = embed(COLORS.danger)
    .setTitle(truncate(`🔴 ${open.length === 1 ? 'Nie działa' : 'Nie działają'}: ${labels(open)}`, 256))
    .setDescription(truncate(`${[...down, ...back].join('\n\n')}\n\n**Co możesz zrobić?**\n${what}\n\n-# To potwierdzona awaria: zanim napisaliśmy, usługa kilka razy z rzędu nie odpowiedziała. Sprawdzamy dalej co 2–3 minuty – gdy znowu zadziała, napiszemy tutaj.`, 4000));
  if (url) e.setURL(url);
  return { embeds: [e], components: url ? [row(linkBtn(url, 'Status na stronie', '📶'))] : [] };
}

/** The team's log: the same, with what exactly did not answer (hosts and errors – never on the public page). */
function logDown(guild, parts, sent, channel) {
  const lines = parts.map((p) => {
    const details = status.problems(p.id).map((x) => `${x.host} – ${x.reason}`).join(' · ');
    return `**${p.c.label}** (${p.c.owner}) – od ${at(p.start)}${details ? `\n-# ${truncate(details, 300)}` : ''}`;
  });
  const where = sent
    ? `Wiadomość dla graczy: ${sent.url}`
    : channel
      ? `⚠️ Nie udało się napisać na ${channel} – sprawdź uprawnienia bota.`
      : `⚠️ Na serwerze nie ma kanału #📶 status, więc gracze nie dostali wiadomości – dodaj go komendą ${slash('build')} tylko:update.`;
  return sendLog(guild, { embeds: [logEmbed(COLORS.danger, '🔴 Status usług: awaria').setDescription(truncate(`${lines.join('\n')}\n\n${where}`, 4000))] }).catch(() => null);
}

/** A message of a post, when it is still there. */
async function messageOf(guild, post) {
  if (!post.channelId || !post.messageId) return null;
  const channel = guild.channels.cache.get(post.channelId);
  return channel?.messages ? channel.messages.fetch(post.messageId).catch(() => null) : null;
}

/** New outages → one message (and one line in the log). */
async function announce(guild, incidents, now) {
  const post = { id: `${incidents[0].id}-${now.toString(36)}`, at: now, channelId: null, messageId: null, parts: {} };
  for (const i of incidents) post.parts[i.component] = { incident: i.id, start: i.start, end: null, again: 0 };
  const channel = statusChannel(guild);
  const sent = channel ? await channel.send({ ...render(post), allowedMentions: { parse: [] } }).catch((err) => console.warn('[status] alarm na Discordzie:', err.message)) : null;
  Object.assign(post, { channelId: channel?.id ?? null, messageId: sent?.id ?? null });
  alarms(guild).posts.push(post);
  db.save(); // before anything else can fail: posted is posted, also after a restart
  await logDown(guild, partsOf(post), sent, channel);
}

/** Everything in the post has worked for QUIET_MS: „Naprawione”, a reply for everybody who saw the alarm, the log. */
async function close(guild, post) {
  const parts = partsOf(post);
  const message = await messageOf(guild, post);
  if (message) await message.edit(render(post)).catch(() => null);
  const longest = Math.max(...parts.map((p) => p.end - p.start), 0);
  const channel = post.channelId ? guild.channels.cache.get(post.channelId) : null;
  if (channel?.isTextBased?.()) {
    const text = `✅ **${labels(parts)}** ${parts.length === 1 ? 'działa' : 'działają'} znowu – awaria trwała **${duration(longest)}**. Możesz grać dalej!`;
    await channel
      .send({ content: text, allowedMentions: { parse: [], repliedUser: false }, ...(post.messageId && { reply: { messageReference: post.messageId, failIfNotExists: false } }) })
      .catch((err) => console.warn('[status] „naprawione” na Discordzie:', err.message));
  }
  const lines = parts.map((p) => `**${p.c.label}** – od ${at(p.start)} do ${at(p.end)} (${duration(p.end - p.start)})`);
  await sendLog(guild, { embeds: [logEmbed(COLORS.success, '✅ Status usług: naprawione').setDescription(truncate(`${lines.join('\n')}${message ? `\n\nWiadomość dla graczy: ${message.url}` : ''}`, 4000))] }).catch(() => null);
}

const boards = new Map(); // server → what its board shows now (the payload as JSON) – the same is never edited again

/**
 * The board (#📶 status's card) as the newest message of the channel, showing the latest checks. A board that is not the
 * newest is sent again at the bottom and the old one deleted. → 'moved' | 'edited' | null (nothing to do / no channel)
 */
async function keepBoard(guild) {
  const channel = statusChannel(guild);
  const build = db.build(guild.id);
  if (!channel?.messages || !build) return null;
  const item = require('../builder/content').postsFor('status', guild).find((i) => i.payload);
  if (!item) return null;
  const shows = JSON.stringify(item.payload);
  const entry = (build.posts?.status ?? []).find((e) => e.type === 'card');
  // Only „Unknown Message” means the board is gone (deleted by hand). Discord not answering just now is no reason to send a
  // second one and forget the first – the next round asks again.
  let board = null;
  if (entry) {
    try {
      board = await channel.messages.fetch(entry.id);
    } catch (err) {
      if (err?.code !== 10008) return null;
    }
  }
  if (board) {
    const newest = await channel.messages.fetch({ limit: 1 }).catch(() => null);
    // (Discord did not say which is the newest: better an edit in place than a board sent twice)
    if (!newest?.size || newest.first().id === board.id) {
      if (boards.get(guild.id) === shows) return null;
      const ok = await board.edit(item.payload).then(() => true, (err) => console.warn('[status] tablica:', err.message));
      if (!ok) return null;
      boards.set(guild.id, shows);
      return 'edited';
    }
  }
  const sent = await channel.send({ ...item.payload, allowedMentions: { parse: [] } }).catch((err) => console.warn('[status] tablica na Discordzie:', err.message));
  if (!sent) return null;
  boards.set(guild.id, shows);
  const now = db.build(guild.id) ?? build;
  db.setBuild(guild.id, { ...now, posts: { ...(now.posts ?? {}), status: [{ type: 'card', id: sent.id }] } });
  if (board) await board.delete().catch(() => null);
  return 'moved';
}

const busy = new Set(); // servers being synced right now (a slow Discord never makes two runs overlap)

/**
 * Brings one server's alarm in line with the checks: posts new outages, marks what works again, closes what has worked
 * for QUIET_MS. Nothing before the first round of checks since the start. → { posted, edited, closed } (counts)
 */
async function sync(guild, now = Date.now()) {
  const done = { posted: 0, edited: 0, closed: 0 };
  if (!profile.launcher || !guild || guild.available === false || !db.build(guild.id) || !status.freshRounds() || busy.has(guild.id)) return done;
  busy.add(guild.id);
  try {
    const state = alarms(guild);
    const open = status.openIncidents();
    const changed = new Set();
    // A part that ended and failed again before its post was closed: the same message carries on.
    for (const post of state.posts) {
      for (const [id, part] of Object.entries(post.parts)) {
        const again = part.end != null && open.find((i) => i.component === id && i.id !== part.incident && i.start >= part.start);
        if (!again) continue;
        Object.assign(part, { incident: again.id, end: null, again: (part.again ?? 0) + 1 });
        changed.add(post);
      }
    }
    // Outages nobody has heard of yet: one message for all of them.
    const known = new Set(state.posts.flatMap((post) => Object.values(post.parts).map((part) => part.incident)));
    const fresh = open.filter((i) => !known.has(i.id));
    if (fresh.length) {
      await announce(guild, fresh, now);
      done.posted += 1;
    }
    for (const post of [...state.posts]) {
      if (fresh.length && post === state.posts.at(-1)) continue; // (just posted)
      for (const part of Object.values(post.parts)) {
        if (part.end != null) continue;
        const incident = status.incident(part.incident);
        if (incident && incident.end == null) continue;
        part.end = incident?.end ?? now; // (an incident no longer kept counts as over)
        changed.add(post);
      }
      const ends = Object.values(post.parts).map((part) => part.end);
      if (ends.every((end) => end != null) && now - Math.max(...ends) >= QUIET_MS) {
        await close(guild, post);
        state.posts = state.posts.filter((p) => p !== post);
        db.save();
        done.closed += 1;
      } else if (changed.has(post)) {
        db.save();
        const message = await messageOf(guild, post);
        if (message) await message.edit(render(post)).catch(() => null);
        done.edited += 1;
      }
    }
    // Last: the board goes under whatever was just posted and shows this round.
    await keepBoard(guild).catch((err) => console.warn('[status] tablica:', err.message));
    return done;
  } finally {
    busy.delete(guild.id);
  }
}

let bot = null; // the client the timer gave – for the sync right after a round

/** Every server the bot built (Hammer Launcher's has one). */
async function syncAll(client, now = Date.now()) {
  bot = client ?? bot;
  if (!profile.launcher || !status.freshRounds()) return;
  for (const guild of client?.guilds?.cache?.values?.() ?? []) await sync(guild, now).catch((err) => console.warn('[status] alarm:', err.message));
}

hooks.every('statusAlarm', SYNC_MS, (client) => syncAll(client), 45_000);
// Right after every round too, not up to a minute later: an outage is posted at once and the board shows the round.
status.onChange(() => {
  if (bot) syncAll(bot).catch(() => null);
});

module.exports = { sync, syncAll, render, keepBoard, statusChannel, QUIET_MS };
