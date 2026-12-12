'use strict';

/**
 * „Powiadomienia” for members who verified before the list came by DM – asked for in Hammer AI (the owner, 12 December:
 * „wyślij ten panel z rolami do wybrania do każdego z rolą CZŁONEK na pv” / „albo zrób jakiś przycisk, aby każdy mógł
 * wybrać”). Two things, both started by the owner from the admin API (src/web/admin.js → pings/…):
 *
 *   send   the notification-role list (src/features/selfroles.js dmPanel) by DM to every member with a role – slowly,
 *          one DM every few seconds, because Discord treats a burst of DMs from a bot as spam ("opening direct messages
 *          too fast" → the bot waits and slows down). Everybody gets it once: who got it (or has closed DMs) is kept
 *          per server, the list after verifying counts too; „again” sends it once more to everyone. The job survives a
 *          restart (it goes on where it stopped) and can be stopped. The log channel gets the start and the result.
 *   post   a card with one button („Wybierz powiadomienia”) on any channel: a click opens the member's own list –
 *          private, with what they have now already ticked (selfroles.js sr:open → sr:mine).
 *
 * Only verified members get the DM (the pick in the DM works only for them); bots never.
 */

const { ButtonStyle, ChannelType, PermissionFlagsBits } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const { e, ce, COLORS } = require('../lib/theme');
const { logEmbed, sendLog, truncate } = require('../lib/utils');
const { container, text, btn, row, v2 } = require('../lib/v2');

const GAP_MS = 3000; // one DM every 3 s – about 1200 an hour, slow enough not to look like spam
const TOO_FAST_WAIT = 60_000; // Discord said "too fast" (40003): a minute's break, then on, a little slower
const MAX_SLOWDOWNS = 6; // after that many "too fast" the job pauses – the owner can start it again later
const MEMBERS_FRESH = 5 * 60_000; // the member list is fetched again after 5 minutes
const MAX_TEXT = 500;

const jobs = new Map(); // guildId → { stop } of the job running now
const fetchedAt = new Map(); // guildId → when the whole member list was last fetched
let testGap = null; // tests: no waiting

/** The server's record: who got the list (userId → when) and the last job. */
function record(guildId) {
  const g = db.guild(guildId);
  g.pingsDm ??= { done: {}, job: null };
  g.pingsDm.done ??= {};
  return g.pingsDm;
}

/** The list after verifying went out (selfroles.sendPickerDm) – a later „send” does not repeat it. */
function markSent(guildId, userId) {
  if (!guildId || !userId) return;
  record(guildId).done[userId] = Date.now();
  db.save();
}

/** The server's channel names are in small capitals (src/builder/style.js: „💬┃ᴄᴢᴀᴛ”) – back to plain letters. */
const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢᴌ';
const PLAIN = 'abcdefghijklmnopqrstuvwyzl';
/** „CZŁONEK”, „✅ Członek”, „💬┃ᴄᴢᴀᴛ” → „czlonek”, „czat”: names compared without emoji, case, small caps and Polish letters. */
const plain = (value) =>
  String(value ?? '')
    .replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢᴌ]/g, (c) => PLAIN[SMALL.indexOf(c)])
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

async function members(guild, { fresh = false } = {}) {
  if (fresh || Date.now() - (fetchedAt.get(guild.id) ?? 0) > MEMBERS_FRESH) {
    await guild.members.fetch().catch((err) => console.warn('🔔 Powiadomienia na priv: nie udało się pobrać listy członków:', err.message));
    fetchedAt.set(guild.id, Date.now());
  }
  return [...guild.members.cache.values()].filter((m) => m?.user && !m.user.bot);
}

const verifiedRole = (guild) => require('./verification').memberRole(guild);
const isVerified = (guild, member) => {
  const v = verifiedRole(guild);
  return !v || member.roles.cache.has(v.id);
};

/** The roles a send can go to, highest first: { id, name, members, member (the verified role) }. */
async function roles(guild) {
  const list = await members(guild);
  const verified = verifiedRole(guild);
  return [...guild.roles.cache.values()]
    .filter((r) => r.id !== guild.id && !r.managed && !r.tags?.botId && !/^━/.test(r.name)) // (not the „━━━━━ SPOŁECZNOŚĆ ━━━━━” dividers)
    .sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
    .map((r) => ({ id: r.id, name: r.name, members: list.filter((m) => m.roles.cache.has(r.id)).length, member: r.id === verified?.id }));
}

/** A role by id, by name („CZŁONEK” finds „👤 Członek”), or the verified role for "" / „member”. → { id, name } | null */
function findRole(guild, wanted) {
  const raw = String(wanted ?? '').trim().replace(/^<@&(\d+)>$/, '$1').replace(/^@/, '');
  const verified = verifiedRole(guild);
  if (!raw || ['member', 'czlonek', 'czlonkowie', 'zweryfikowani', 'wszyscy'].includes(plain(raw))) return verified ? { id: verified.id, name: verified.name } : null;
  const all = [...guild.roles.cache.values()].filter((r) => r.id !== guild.id && !r.managed);
  const want = plain(raw);
  const hit = all.find((r) => r.id === raw) ?? all.find((r) => plain(r.name) === want) ?? (want ? all.find((r) => plain(r.name).includes(want)) : null);
  return hit ? { id: hit.id, name: hit.name } : null;
}

/** Channels a card can go to (text and announcement channels the bot may write in), in the server's order. */
function channels(guild) {
  const me = guild.members.me;
  return [...guild.channels.cache.values()]
    .filter((c) => (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement) && canWrite(c, me))
    .sort((a, b) => (a.parent?.rawPosition ?? a.parent?.position ?? -1) - (b.parent?.rawPosition ?? b.parent?.position ?? -1) || (a.rawPosition ?? a.position ?? 0) - (b.rawPosition ?? b.position ?? 0))
    .map((c) => ({ id: c.id, name: c.name, category: c.parent?.name ?? null }));
}
const canWrite = (channel, me) => {
  const p = me ? channel.permissionsFor?.(me) : null;
  return Boolean(p?.has?.(PermissionFlagsBits.ViewChannel) && p.has(PermissionFlagsBits.SendMessages));
};

/** A channel by id, <#id>, or name („chat” finds „💬・chat”). → { id, name } | null */
function findChannel(guild, wanted) {
  const raw = String(wanted ?? '').trim().replace(/^<#(\d+)>$/, '$1').replace(/^#/, '');
  if (!raw) return null;
  const list = channels(guild);
  const want = plain(raw);
  const byKey = /^[A-Za-z]+$/.test(raw) ? db.channelId(guild.id, raw) : null; // the layout's key: chat → „💬 czat”
  return list.find((c) => c.id === raw) ?? list.find((c) => plain(c.name) === want) ?? (byKey ? list.find((c) => c.id === byKey) : null) ?? (want ? list.find((c) => plain(c.name).includes(want)) : null) ?? null;
}

/** Who a send to this role reaches: verified members with the role, without bots – and who got the list already. */
async function targets(guild, roleId, since, { fresh = false } = {}) {
  const done = record(guild.id).done;
  const all = (await members(guild, { fresh })).filter((m) => m.roles.cache.has(roleId) && isVerified(guild, m));
  const waiting = all.filter((m) => !(done[m.id] >= since));
  return { all, waiting };
}

const minutes = (count, gap = GAP_MS) => Math.max(1, Math.ceil((count * gap) / 60_000));

/** What a send would do, for the card before „Zrób to”. → { role, members, toSend, already, minutes } */
async function preview(guild, wanted, { again = false } = {}) {
  const role = findRole(guild, wanted);
  if (!role) return null;
  const { all, waiting } = await targets(guild, role.id, again ? Infinity : 0);
  return { role, members: all.length, toSend: waiting.length, already: all.length - waiting.length, minutes: minutes(waiting.length) };
}

/** The job as the panel and Hammer AI show it. */
function status(guild) {
  const job = guild ? record(guild.id).job : null;
  if (!job) return null;
  const left = job.state === 'running' ? Math.max(0, job.total - job.sent - job.closed - job.failed) : 0;
  return { ...job, running: jobs.has(guild.id) || job.state === 'running', left, minutesLeft: left ? minutes(left, testGap ?? GAP_MS) : 0 };
}

const wait = (ms, control) =>
  new Promise((resolve) => {
    const end = Date.now() + ms;
    const tick = () => (control.stop || Date.now() >= end ? resolve() : setTimeout(tick, Math.min(1000, end - Date.now())).unref?.());
    tick();
  });

async function log(guild, line, color = COLORS.brand) {
  await sendLog(guild, { embeds: [logEmbed(color, '🔔 Powiadomienia na priv', guild.client?.user).setDescription(truncate(line, 1500))] }).catch(() => null);
}

const summary = (job) =>
  `wysłano **${job.sent}**` +
  (job.closed ? `, zamknięte DM: **${job.closed}**` : '') +
  (job.failed ? `, błędy: **${job.failed}**` : '') +
  (job.skipped ? `, pominięto **${job.skipped}** (już dostali listę)` : '');

/**
 * Starts the send to every verified member with the role. → the job (status) – it goes on in the background.
 * again: also to those who got the list before; text: the owner's own first sentence instead of the usual one.
 */
async function start(guild, { role: wanted, again = false, text: own = '', by = null } = {}) {
  if (jobs.has(guild.id) || record(guild.id).job?.state === 'running') throw Object.assign(new Error('Wysyłka już trwa – poczekaj, aż się skończy, albo ją zatrzymaj.'), { status: 409 });
  const selfroles = require('./selfroles');
  if (!selfroles.available(guild).length) throw Object.assign(new Error('Na serwerze nie ma ról z powiadomieniami – dodaj je komendą /zbuduj tylko:update.'), { status: 409 });
  const role = findRole(guild, wanted);
  if (!role) throw Object.assign(new Error(`Nie ma roli „${truncate(String(wanted ?? ''), 60)}” na serwerze.`), { status: 404 });
  const since = again ? Date.now() : 0;
  const { all, waiting } = await targets(guild, role.id, since, { fresh: true });
  const rec = record(guild.id);
  rec.job = {
    state: 'running', roleId: role.id, roleName: role.name, again: Boolean(again), since, by, text: String(own ?? '').trim().slice(0, MAX_TEXT),
    startedAt: Date.now(), finishedAt: null, total: waiting.length, members: all.length, skipped: all.length - waiting.length, sent: 0, closed: 0, failed: 0, slowdowns: 0,
  };
  db.save();
  await log(guild, `Rusza wysyłka listy „Powiadomienia” na priv do **${waiting.length}** ${waiting.length === 1 ? 'osoby' : 'osób'} z rolą <@&${role.id}>${rec.job.skipped ? ` (${rec.job.skipped} już ją dostało – pominięci)` : ''} – potrwa ok. ${minutes(waiting.length)} min.${by ? ` · <@${by}>` : ''}`);
  run(guild).catch((err) => console.warn('🔔 Powiadomienia na priv:', err.message));
  return status(guild);
}

/** Stops the running send (the ones sent stay sent; „send” again goes on with the rest). → the job */
function stop(guild) {
  const control = jobs.get(guild.id);
  const job = record(guild.id).job;
  if (!control && job?.state !== 'running') throw Object.assign(new Error('Teraz nic się nie wysyła.'), { status: 409 });
  if (control) control.stop = true;
  else {
    job.state = 'stopped';
    job.finishedAt = Date.now();
    db.save();
  }
  return status(guild);
}

/** The loop: one member at a time, a few seconds apart; the record is saved after each one. */
async function run(guild) {
  if (jobs.has(guild.id)) return;
  const control = { stop: false };
  jobs.set(guild.id, control);
  const rec = record(guild.id);
  const job = rec.job;
  const selfroles = require('./selfroles');
  try {
    const { waiting } = await targets(guild, job.roleId, job.since);
    /** One member → 'sent' | 'closed' | 'failed' | 'paused' (Discord keeps saying "too fast") | 'stopped'. */
    const sendTo = async (member) => {
      for (let tries = 0; ; tries++) {
        try {
          await member.user.send(selfroles.dmPanel(guild, member, { broadcast: true, intro: job.text }));
          return 'sent';
        } catch (err) {
          if (err?.code === 50007) return 'closed';
          if (err?.code !== 40003) {
            console.warn('🔔 Powiadomienia na priv:', err?.message ?? err);
            return 'failed';
          }
          if (tries >= 2 || job.slowdowns >= MAX_SLOWDOWNS) return 'paused';
          job.slowdowns += 1;
          db.save();
          await wait(testGap ?? TOO_FAST_WAIT, control);
          if (control.stop) return 'stopped';
        }
      }
    };
    for (const member of waiting) {
      if (control.stop) break;
      if (rec.done[member.id] >= job.since) continue; // (got it meanwhile – after verifying)
      const result = await sendTo(member);
      if (result === 'paused') control.paused = true;
      if (result === 'paused' || result === 'stopped') break;
      job[result] += 1;
      rec.done[member.id] = Date.now();
      db.save();
      await wait((testGap ?? GAP_MS) * (1 + job.slowdowns * 0.5), control);
    }
    job.state = control.paused ? 'paused' : control.stop ? 'stopped' : 'done';
  } catch (err) {
    job.state = 'failed';
    job.error = truncate(err?.message ?? String(err), 200);
  } finally {
    job.finishedAt = Date.now();
    jobs.delete(guild.id);
    db.save();
  }
  const role = `<@&${job.roleId}>`;
  if (job.state === 'done') await log(guild, `Gotowe – lista „Powiadomienia” poszła na priv do osób z rolą ${role}: ${summary(job)}.`, COLORS.success);
  else if (job.state === 'stopped') await log(guild, `Wysyłka do osób z rolą ${role} zatrzymana: ${summary(job)}. Reszta dostanie listę, gdy wyślesz ją jeszcze raz.`, COLORS.warning);
  else if (job.state === 'paused') await log(guild, `Discord uznał, że bot pisze na priv za szybko – wysyłka do osób z rolą ${role} wstrzymana: ${summary(job)}. Wyślij ją jeszcze raz za godzinę – pójdzie do reszty.`, COLORS.warning);
  else await log(guild, `Wysyłka do osób z rolą ${role} przerwana błędem: ${job.error}. ${summary(job)}.`, COLORS.danger);
}

/** The card with one button on a channel – a click opens the member's own list (selfroles.js sr:open). → { url, channelId, messageId } */
async function post(guild, { channel: wanted, text: own = '' } = {}) {
  const selfroles = require('./selfroles');
  const list = selfroles.available(guild);
  if (!list.length) throw Object.assign(new Error('Na serwerze nie ma ról z powiadomieniami – dodaj je komendą /zbuduj tylko:update.'), { status: 409 });
  const found = findChannel(guild, wanted);
  if (!found) throw Object.assign(new Error(`Nie ma kanału „${truncate(String(wanted ?? ''), 60)}”, na którym bot może pisać.`), { status: 404 });
  const channel = guild.channels.cache.get(found.id);
  const intro = String(own ?? '').trim().slice(0, MAX_TEXT) || 'Wybierz, o czym chcesz dostawać pingi – kliknij przycisk i zaznacz na liście (możesz kilka albo żadne). Listę widzisz tylko Ty, a to, co masz teraz, jest już zaznaczone.';
  const c = container(COLORS.brand);
  c.addTextDisplayComponents(text(`# ${e(guild, 'bell')} Powiadomienia z ${config.brand.name}\n${intro}\n` + list.map((s) => `> ${e(guild, s.icon)} **${s.label}** – ${s.description}`).join('\n')));
  c.addActionRowComponents(row(btn('sr:open', 'Wybierz powiadomienia', ce(guild, 'bell'), ButtonStyle.Primary)));
  const sent = await channel.send(v2(c, { mentions: { parse: [] } }));
  return { url: sent?.url ?? null, channelId: channel.id, channelName: channel.name, messageId: sent?.id ?? null };
}

/** A send that was running when the bot stopped (a deploy, a restart) goes on with the rest. */
hooks.on('ready', (client) => {
  setTimeout(() => {
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (record(guild.id).job?.state === 'running' && !jobs.has(guild.id)) run(guild).catch((err) => console.warn('🔔 Powiadomienia na priv:', err.message));
    }
  }, 20_000).unref?.();
});

module.exports = {
  GAP_MS, record, markSent, plain, roles, findRole, channels, findChannel, preview, status, start, stop, run, post,
  /** Tests: no gaps between DMs (null = the real ones). */
  setGap: (ms) => {
    testGap = ms;
  },
  /** Tests: the running job is over. */
  idle: async (guildId) => {
    while (jobs.has(guildId)) await new Promise((r) => setTimeout(r, 5));
  },
};
