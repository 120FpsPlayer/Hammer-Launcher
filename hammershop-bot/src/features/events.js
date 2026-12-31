'use strict';

/**
 * „Wydarzenia” on the Hammer Launcher server (the owner, 31 December: „kalendarz wydarzeń … na tych wydarzeniach np. randomowo, że
 * zagraj 30 min, a dostaniesz 100 młotków, albo że jest nowy sezon”). What an event is, the random missions and their rewards are
 * the website's (src/web/events.js); this file is their clock and their voice on Discord:
 *
 *   #📅 wydarzenia   ONE live card (boardPayload): what runs now, what comes, how to take part – edited in place when something changes
 *                    (the countdowns are Discord's own timestamps), always the newest message of the bot there. When a mission, the
 *                    owner's event or a new season starts, a card of its own comes with one ping of the 📅 Ping wydarzenia role
 *                    (key pingEvents; no role – no ping, never @everyone). Missions come at most once a day, so do their pings. When a
 *                    mission is over its card says how many people did it; cards go after NEWS_DAYS (at most MAX_NEWS stay).
 *   the calendar     Discord's own scheduled events (guild.scheduledEvents, „external”): the next season's start (the date from
 *                    src/web/seasons.js, never worked out from the month), every running giveaway until its end, the owner's events, and a
 *                    mission once it has started – a coming one is a surprise and stands nowhere. The bot makes, changes and removes only
 *                    what it made itself; one a person deleted is not made again, one a person made is never touched.
 *
 * db.guild(id).eventsBoard = { season (the last one announced), news [{ id, at, event, over? }], calendar { <key>: { id, hash, start } | { gone: true } },
 *   noRight? (Discord refused the calendar – said once on the log channel) }
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { AttachmentBuilder, GuildScheduledEventEntityType, GuildScheduledEventPrivacyLevel, GuildScheduledEventStatus, escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { ASSETS, COLORS, ce, e, mlotki } = require('../lib/theme');
const { container, text, divider, gallery, linkBtn, row, v2, channelUrl } = require('../lib/v2');

const KEY = 'events';
const ROLE_KEY = 'pingEvents';
const LOOK_MS = 60_000;
const FIRST_LOOK_MS = 55_000; // after the start-up work (the channel, the role – layoutsync.js, selfroles.js)
const HOUR = 3_600_000;
const DAY = 86_400_000;
const NEWS_DAYS = 7;
const MAX_NEWS = 8;
const LATE_MS = 12 * HOUR; // a start older than this is not told any more (the bot was away)
const SEASON_LATE_MS = 24 * HOUR;
const CALENDAR_DAYS = 45; // how far ahead the calendar looks
const MAX_COMING = 6;
const MAX_CALENDAR = 40;

/** The pictures (tools/render-event-banners.js). */
const BANNERS = Object.freeze({ board: 'Wydarzenia w Hammer Launcherze', play: 'Misja za młotki', double: 'Podwójne XP sezonu', info: 'Wydarzenie', season: 'Nowy sezon' });
const bannerPath = (kind) => path.join(ASSETS, 'banners-launcher', 'events', `${kind}.jpg`);
const bannerName = (kind) => `hammerlauncher-events-${kind}.jpg`;
const bannerFile = (kind) => new AttachmentBuilder(bannerPath(kind), { name: bannerName(kind), description: `${config.brand.name} – ${BANNERS[kind]}` });

// web modules are read lazily: the builder loads this file while the website's own modules may still be loading
const web = () => require('../web/events');
const seasons = () => require('../web/seasons');
const webStore = () => require('../web/store');
const page = (id) => require('./launcherinfo').page(id);
const stamp = (ms, style) => `<t:${Math.floor(ms / 1000)}:${style}>`;
/** „do 23:59 (za 4 godziny)” in the reader's own time – with the day when it is not today's. */
const untilText = (ms, now) => `do ${stamp(ms, ms - now < DAY ? 't' : 'f')} (${stamp(ms, 'R')})`;
const clean = (value, max = 200) => escapeMarkdown(String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max));
const shortHash = (value) => crypto.createHash('sha1').update(JSON.stringify(value)).digest('base64url').slice(0, 16);
const reward = (ev) => (ev.kind === 'double' ? '**2× XP sezonu** za granie' : [ev.hammers && `**${ev.hammers} 🔨**`, ev.xp && `**${ev.xp} XP** sezonu`].filter(Boolean).join(' i '));

function record(guildId) {
  const g = db.guild(guildId);
  if (!g.eventsBoard || typeof g.eventsBoard !== 'object') g.eventsBoard = {};
  g.eventsBoard.news ??= [];
  g.eventsBoard.calendar ??= {};
  return g.eventsBoard;
}
const warn = (what) => (err) => {
  console.warn(`[wydarzenia] ${what}:`, err?.message ?? err);
  return null;
};
const channelOf = (guild) => guild.channels.cache.get(db.channelId(guild.id, KEY) ?? '') ?? null;
const runningGiveaways = (guild, now) => Object.values(db.guild(guild.id).giveaways ?? {}).filter((g) => !g.ended && g.endsAt > now).sort((a, b) => a.endsAt - b.endsAt);
/** The season that runs now, as it stands – null before Sezon 1 and between two. */
function seasonNow(now) {
  const n = seasons().numberAt(now);
  return n >= 1 && seasons().stateAt(n, now) === 'running' ? seasons().season(n) : null;
}

// ───────────── The live card ─────────────
function boardPayload(guild, now = Date.now()) {
  const E = (name) => e(guild, name);
  const T = (value) => text(mlotki(guild, value));
  const ch = (key, fallback) => (db.channelId(guild.id, key) ? `<#${db.channelId(guild.id, key)}>` : fallback);
  const { task, info } = web().current(now);
  const c = container(COLORS.brand);
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName('board')}`));
  c.addTextDisplayComponents(text(`# 📅 Wydarzenia\nCo się teraz dzieje w **${config.brand.name}** – i co możesz na tym zyskać.`));
  c.addSeparatorComponents(divider(true));

  const on = [];
  if (task) on.push(`> 🎯 **${clean(web().titleOf(task), 80)}** – ${reward(task)}\n> ${task.minutes ? 'Czas masz ' : 'Trwa '}${untilText(task.until, now)}`);
  for (const ev of info.slice(0, 3)) on.push(`> 📣 **${clean(ev.title, 80)}** – ${untilText(ev.until, now)}${ev.text ? `\n> ${clean(ev.text, 160)}` : ''}`);
  const season = seasonNow(now);
  if (season) on.push(`> 🏅 **Sezon ${season.n} · ${clean(season.name, 60)}** – ${untilText(season.until, now)}\n> 30 poziomów za samo granie, część nagród każdy dostaje za darmo`);
  const giveaways = runningGiveaways(guild, now);
  for (const gw of giveaways.slice(0, 3)) on.push(`> 🎉 **Giveaway: ${clean(gw.prize, 80)}** – losowanie ${stamp(gw.endsAt, 'R')}`);
  if (giveaways.length > 3) on.push(`-# …i jeszcze ${giveaways.length - 3} na ${ch('giveaways', '#giveawaye')}`);
  c.addTextDisplayComponents(T(`### ${E('flame')} Teraz trwa\n${on.length ? on.join('\n') : '> Teraz nic nie trwa – ale to się szybko zmienia. Zajrzyj tu później!'}`));

  const coming = web().coming(now);
  const lines = coming.slice(0, MAX_COMING).map((ev) =>
    ev.kind === 'season'
      ? `> 🏅 **${clean(ev.title, 80)}** – start ${stamp(ev.from, 'f')} (${stamp(ev.from, 'R')})`
      : `> 📣 **${clean(ev.title, 80)}** – ${stamp(ev.from, 'f')} (${stamp(ev.from, 'R')})${ev.reward ? ` · ${reward({ ...ev, ...ev.reward, kind: ev.kind })}` : ''}`,
  );
  const s = web().settings();
  if (s.on && s.perWeek && !web().waits()) lines.push(`> 🎲 **Misje niespodzianki** – ${s.perWeek === 1 ? 'raz w tygodniu' : 'kilka razy w tygodniu'}, o losowej porze. Zaczynają się bez zapowiedzi!`);
  if (lines.length) {
    c.addSeparatorComponents(divider());
    c.addTextDisplayComponents(T(`### ${E('clock')} Wkrótce\n${lines.join('\n')}`));
  }

  c.addSeparatorComponents(divider());
  c.addTextDisplayComponents(
    T(
      `### ${E('question')} Jak wziąć udział w misji\n` +
        '> **1.** Uruchom grę przez **Hammer Launcher**, zalogowany swoim kontem Minecraft\n' +
        '> **2.** Graj – czas liczy się sam, od chwili, gdy misja się zaczęła. Możesz grać na raty, gdzie chcesz\n' +
        '> **3.** Nagroda przychodzi **sama** na Twoje konto: w launcherze zobaczysz „Prezent dla Ciebie!”\n' +
        '-# Jedna nagroda na konto Minecraft. Nagrody są małe – to dodatek do wspólnej zabawy, a nie sposób na zarabianie.' +
        (db.roleId(guild.id, ROLE_KEY) ? `\n-# ${E('bell')} Nie chcesz przegapić? Wybierz rolę **📅 Ping wydarzenia** na ${ch('roles', '#role')} – ping dostaje tylko ta rola.` : ''),
    ),
  );
  const giveawaysUrl = db.channelId(guild.id, 'giveaways') ? channelUrl(guild.id, db.channelId(guild.id, 'giveaways')) : null;
  const buttons = [
    page('sezon') && linkBtn(page('sezon'), 'Nagrody sezonu', ce(guild, 'trophy')),
    page() && linkBtn(page(), 'Pobierz launcher', ce(guild, 'download')),
    giveawaysUrl && linkBtn(giveawaysUrl, 'Giveawaye', ce(guild, 'gift')),
  ].filter(Boolean);
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  return v2(c, { files: [bannerFile('board')] });
}
/** The content.launcher.js item of the channel: the live card. */
const boardItem = (guild) => ({ payload: boardPayload(guild) });

// ───────────── The cards when something starts ─────────────
/** The role to ping – null when the server has none (then nobody is pinged, never @everyone). */
function pingRole(guild) {
  const id = db.roleId(guild.id, ROLE_KEY);
  return id && guild.roles?.cache?.has(id) ? id : null;
}
const pinged = (roleId) => (roleId ? { mentions: { roles: [roleId] } } : {});

/** A mission or the owner's event begins. */
function startPayload(guild, ev, now = Date.now(), { ping = true } = {}) {
  const E = (name) => e(guild, name);
  const T = (value) => text(mlotki(guild, value));
  const role = ping && ev.ping !== false ? pingRole(guild) : null;
  const kind = ev.kind === 'info' || (ev.source === 'owner' && !ev.minutes) ? 'info' : ev.kind;
  const title = web().titleOf(ev);
  const c = container(ev.kind === 'info' ? COLORS.brand : COLORS.success);
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName(kind)}`));
  const mission = ev.kind === 'play' && ev.source === 'random';
  c.addTextDisplayComponents(T(`# ${ev.kind === 'info' ? '📣' : ev.kind === 'double' ? '⚡' : '🎯'} ${mission ? `Misja: ${title.charAt(0).toLowerCase()}${title.slice(1)}` : clean(title, 80)}${role ? `\n<@&${role}> właśnie się zaczęło!` : '\nWłaśnie się zaczęło!'}`));
  c.addSeparatorComponents(divider());
  const lines = [];
  if (ev.text) lines.push(clean(ev.text, 300));
  if (ev.kind !== 'info') lines.push(`### ${E('gift')} Nagroda\n> ${reward(ev)}${ev.kind === 'double' ? ' – każda minuta liczy się podwójnie' : ` za **${web().minutesText(ev.minutes)}** gry przez Hammer Launcher`}`);
  lines.push(`### ${E('clock')} Do kiedy\n> ${stamp(ev.until, 'f')} (${stamp(ev.until, 'R')})`);
  if (ev.kind === 'play') lines.push('-# Uruchom grę przez Hammer Launcher i graj – czas liczy się sam, także na raty. Nagroda przyjdzie sama, raz na konto Minecraft.');
  if (ev.kind === 'double') lines.push('-# Uruchom grę przez Hammer Launcher i wbijaj poziomy sezonu dwa razy szybciej. Nic nie trzeba klikać.');
  c.addTextDisplayComponents(T(lines.join('\n')));
  const buttons = [ev.kind === 'double' && page('sezon') && linkBtn(page('sezon'), 'Nagrody sezonu', ce(guild, 'trophy')), page() && linkBtn(page(), 'Pobierz launcher', ce(guild, 'download'))].filter(Boolean);
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  return v2(c, { files: [bannerFile(kind)], ...pinged(role) });
}
/** The same card once it is over. */
function endPayload(guild, ev) {
  const T = (value) => text(mlotki(guild, value));
  const sum = web().sumsOf(ev);
  const c = container(COLORS.muted);
  const people = (n) => `${n} ${n === 1 ? 'gracz' : 'graczy'}`;
  const did = ev.kind === 'play' ? (sum.done ? `Zrobiło ją **${people(sum.done)}**${sum.hammers ? ` – razem dostali **${sum.hammers} 🔨**` : ''}. Gratulacje!` : 'Tym razem nikt nie zdążył – następna misja niedługo.') : 'Dzięki, że byliście!';
  c.addTextDisplayComponents(T(`### ✅ ${clean(web().titleOf(ev), 80)} – zakończone\n${did}\n-# Trwało do ${stamp(ev.until, 'f')}`));
  return v2(c);
}
/** A new season has started. */
function seasonPayload(guild, s) {
  const E = (name) => e(guild, name);
  const T = (value) => text(mlotki(guild, value));
  const role = pingRole(guild);
  const c = container(parseInt(s.colors[0].slice(1), 16));
  c.addMediaGalleryComponents(gallery(`attachment://${bannerName('season')}`));
  c.addTextDisplayComponents(T(`# 🏅 Sezon ${s.n} · ${clean(s.name, 60)}\n${role ? `<@&${role}> ` : ''}Nowy sezon właśnie wystartował!${s.line ? `\n*${clean(s.line, 140)}*` : ''}`));
  c.addSeparatorComponents(divider());
  // the last level's prizes, and what is won with it on the way – in names only
  const { rewardWords } = seasons();
  const last = s.levels.at(-1);
  const prizes = [...last[1], ...last[0]].filter((r) => r.type !== 'hammers').slice(0, 3).map((r) => `**${clean(rewardWords(r), 60)}**`);
  c.addTextDisplayComponents(
    T(
      `### ${E('trophy')} 30 nowych poziomów\n` +
        (prizes.length ? `> Na 30. poziomie czeka: ${prizes.join(' i ')}\n` : '') +
        '> Wbijasz je samym graniem: raz dziennie za 10, 20, 30 i 60 minut, a potem za każde 30 minut\n' +
        '> Część nagród każdy dostaje za darmo, z Hammer+ nagroda jest na każdym poziomie\n' +
        '> Co wbijesz, zostaje na zawsze – po sezonie nikt nowy tych rzeczy nie zdobędzie\n' +
        `### ${E('clock')} Do kiedy\n> ${stamp(s.until, 'f')} (${stamp(s.until, 'R')})\n` +
        '-# Swój poziom i nagrody masz w launcherze: **Sklep → „Sezon”**.',
    ),
  );
  const buttons = [page('sezon') && linkBtn(page('sezon'), 'Zobacz wszystkie nagrody', ce(guild, 'trophy')), page() && linkBtn(page(), 'Pobierz launcher', ce(guild, 'download'))].filter(Boolean);
  if (buttons.length) c.addActionRowComponents(row(...buttons));
  return v2(c, { files: [bannerFile('season')], ...pinged(role) });
}

/** Sends what started since the last look. → how many cards */
async function tell(guild, channel, rec, now) {
  let sent = 0;
  const known = new Set(rec.news.map((n) => n.event));
  for (const ev of web().list()) {
    if (!ev.begun || ev.told || now >= ev.until || now - ev.begun > LATE_MS || known.has(ev.id)) continue;
    const msg = await channel.send(startPayload(guild, ev, now)).catch(warn('karta wydarzenia'));
    if (!msg) continue; // Discord did not take it – the next minute tries again
    ev.told = now;
    webStore().saveShop();
    rec.news.push({ id: msg.id, at: now, event: ev.id });
    db.save();
    sent += 1;
  }
  const s = seasonNow(now);
  if (s && (rec.season ?? 0) < s.n) {
    // (a server that hears of seasons for the first time in the middle of one: only noted)
    const fresh = now - s.from <= SEASON_LATE_MS;
    const msg = fresh ? await channel.send(seasonPayload(guild, s)).catch(warn('karta sezonu')) : null;
    if (msg || !fresh) {
      rec.season = s.n;
      if (msg) rec.news.push({ id: msg.id, at: now, event: `season-${s.n}` });
      db.save();
      sent += msg ? 1 : 0;
    }
  }
  return sent;
}
/** Cards of what is over say how it went; old cards go. */
async function tidy(guild, channel, rec, now) {
  const fetchCard = (n) => channel.messages.fetch(n.id).catch((err) => (err?.code === 10008 ? 'gone' : null));
  for (const n of [...rec.news]) {
    if (n.over || n.event.startsWith('season-')) continue;
    const ev = web().byId(n.event);
    if (ev && !ev.ended) continue;
    const msg = await fetchCard(n);
    if (!msg) continue; // Discord did not answer – the next minute tries again
    // (the picture goes with it: attachments [] – an edit keeps the old files otherwise)
    if (msg !== 'gone' && ev && !(await msg.edit({ ...endPayload(guild, ev), attachments: [] }).then(() => true, warn('koniec wydarzenia')))) continue;
    if (msg === 'gone' || !ev) rec.news = rec.news.filter((x) => x !== n);
    else n.over = now;
    db.save();
  }
  const old = rec.news.filter((n, i) => now - n.at >= NEWS_DAYS * DAY || i < rec.news.length - MAX_NEWS);
  for (const n of old) {
    const msg = await fetchCard(n);
    if (!msg || (msg !== 'gone' && !(await msg.delete().then(() => true, (err) => err?.code === 10008)))) continue;
    rec.news = rec.news.filter((x) => x !== n);
    db.save();
  }
}

/** The live card: edited in place when it says something else now, sent anew under a card the bot just posted. → 'posted' | 'moved' | 'edited' | null */
async function keepBoard(guild, channel, now, { toBottom = false } = {}) {
  const build = db.build(guild.id);
  if (!build) return null;
  const entry = (build.posts?.[KEY] ?? []).find((x) => x.type === 'card');
  const board = entry ? await channel.messages.fetch(entry.id).catch((err) => (err?.code === 10008 ? null : undefined)) : null;
  if (board === undefined) return null; // Discord did not answer
  const payload = boardPayload(guild, now);
  const hash = require('../builder/executor').cardHash(payload);
  const keep = (id) => db.setBuild(guild.id, { ...db.build(guild.id), posts: { ...(db.build(guild.id).posts ?? {}), [KEY]: [{ type: 'card', id, hash }] } });
  if (board && !toBottom) {
    if (entry.hash === hash) return null;
    if (!(await board.edit({ ...payload, attachments: [] }).then(() => true, warn('karta')))) return null;
    keep(board.id);
    return 'edited';
  }
  const sent = await channel.send(payload).catch(warn('karta'));
  if (!sent) return null;
  keep(sent.id);
  if (board) await board.delete().catch(() => null);
  return board ? 'moved' : 'posted';
}

// ───────────── Discord's calendar ─────────────
const bare = (value, max) => String(value ?? '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
/** What the calendar should hold now: Map(key → { name, description, start, end, location }). */
function wanted(guild, now) {
  const out = new Map();
  const site = page() ? page().replace(/^https?:\/\//, '').replace(/\/+$/, '') : config.brand.name;
  const put = (key, ev) => out.size < MAX_CALENDAR && ev.end - Math.max(ev.start, now) >= 5 * 60_000 && out.set(key, { ...ev, name: bare(ev.name, 100), description: bare(ev.description, 1000) });
  // the next season – and the one that has just started, for its first day
  for (const s of [seasonNow(now), seasons().season(seasons().numberAt(now) + 1)]) {
    if (!s || s.from > now + CALENDAR_DAYS * DAY || s.from + DAY <= now) continue;
    put(`season-${s.n}`, { name: `🏅 Sezon ${s.n} · ${s.name}`, description: `${s.line ? `${s.line} ` : ''}Startuje nowy sezon: 30 poziomów za samo granie przez Hammer Launcher. Część nagród każdy dostaje za darmo.`, start: s.from, end: s.from + DAY, location: page('sezon') ? `${site}/sezon` : site });
  }
  for (const ev of web().list()) {
    if (now >= ev.until || (ev.source === 'random' && !ev.begun) || ev.from > now + CALENDAR_DAYS * DAY) continue; // (a mission that comes is a surprise)
    const gives = ev.kind === 'info' ? '' : ` Nagroda: ${web().rewardText(ev)}.`;
    put(`event-${ev.id}`, { name: `${ev.kind === 'info' ? '📣' : ev.kind === 'double' ? '⚡' : '🎯'} ${web().titleOf(ev)}`, description: `${web().textOf(ev)}${ev.source === 'owner' ? gives : ''}`, start: ev.begun ?? ev.from, end: ev.until, location: `Hammer Launcher – ${site}` });
  }
  for (const gw of runningGiveaways(guild, now)) {
    if (gw.endsAt > now + 60 * DAY) continue;
    put(`giveaway-${gw.id}`, { name: `🎉 Giveaway: ${gw.prize}`, description: 'Kliknij „Dołącz” pod giveawayem na naszym Discordzie. Zwycięzców bot losuje sam, gdy skończy się czas.', start: gw.createdAt ?? now, end: gw.endsAt, location: 'Kanał #giveawaye na naszym Discordzie' });
  }
  return out;
}

/** The bot's own entries of Discord's calendar follow `wanted`. → { made, changed, removed } */
async function syncCalendar(guild, rec, now) {
  const done = { made: 0, changed: 0, removed: 0 };
  const manager = guild.scheduledEvents;
  if (!manager?.create) return done;
  const gone = (err) => err?.code === 10070 || err?.status === 404;
  const refused = async (err) => {
    if (err?.code !== 50013 && err?.code !== 50001) return warn('kalendarz')(err);
    if (rec.noRight) return null;
    rec.noRight = true;
    db.save();
    return require('../lib/utils').sendLog(guild, { content: '📅 **Kalendarz wydarzeń:** Discord nie pozwala mi dodawać wydarzeń. Daj mojej roli uprawnienie **Tworzenie wydarzeń** i **Zarządzanie wydarzeniami** (albo **Administrator**).', allowedMentions: { parse: [] } });
  };
  const list = wanted(guild, now);
  for (const [key, ev] of list) {
    const kept = rec.calendar[key];
    if (kept?.gone) continue; // a person took it off the calendar – it stays off
    const hash = shortHash([ev.name, ev.description, ev.end, ev.location, ev.start > now ? ev.start : 0]);
    if (kept && kept.hash === hash && (kept.active || ev.start > now)) continue;
    const running = ev.start <= now;
    try {
      if (!kept) {
        // (Discord takes no start in the past: what runs already starts in a minute and is switched on at once)
        const start = Math.max(ev.start, now + LOOK_MS);
        const made = await manager.create({
          name: ev.name, description: ev.description, scheduledStartTime: new Date(start), scheduledEndTime: new Date(Math.max(ev.end, start + 60_000)), privacyLevel: GuildScheduledEventPrivacyLevel.GuildOnly,
          entityType: GuildScheduledEventEntityType.External, entityMetadata: { location: ev.location.slice(0, 100) }, reason: 'Kalendarz wydarzeń Hammer Launchera',
        });
        rec.calendar[key] = { id: made.id, hash };
        db.save();
        done.made += 1;
        if (running) {
          await manager.edit(made.id, { status: GuildScheduledEventStatus.Active });
          rec.calendar[key].active = true;
          db.save();
        }
        continue;
      }
      const turnOn = running && !kept.active;
      await manager.edit(kept.id, {
        ...(kept.hash !== hash && { name: ev.name, description: ev.description, scheduledEndTime: new Date(ev.end), entityMetadata: { location: ev.location.slice(0, 100) }, ...(!running && { scheduledStartTime: new Date(ev.start) }) }),
        ...(turnOn && { status: GuildScheduledEventStatus.Active }),
      });
      Object.assign(kept, { hash, ...(turnOn && { active: true }) });
      db.save();
      done.changed += 1;
    } catch (err) {
      if (kept && gone(err)) rec.calendar[key] = { gone: true };
      // (switched on by Discord itself, or by somebody of the team, a moment before)
      else if (kept && running && !kept.active && err?.code === 50035) Object.assign(kept, { hash, active: true });
      else await refused(err);
      db.save();
    }
  }
  for (const [key, kept] of Object.entries(rec.calendar)) {
    if (list.has(key)) continue;
    if (!kept.gone) {
      const ok = await manager.delete(kept.id).then(() => true, (err) => gone(err) || (warn('kalendarz')(err), false));
      if (!ok) continue; // tried again at the next look
      done.removed += 1;
    }
    delete rec.calendar[key];
    db.save();
  }
  return done;
}

// ───────────── The clock ─────────────
const busy = new Set();
/** One look at one server: cards for what started, the live card, the calendar. → what was done | null (not now) */
async function sync(guild, now = Date.now()) {
  if (!profile.launcher || !guild || guild.available === false || !webStore().isLoaded() || busy.has(guild.id)) return null;
  if (!db.build(guild.id) || require('../builder/session').running.has(guild.id)) return null;
  busy.add(guild.id);
  try {
    const rec = record(guild.id);
    const channel = channelOf(guild);
    let told = 0;
    let board = null;
    if (channel?.messages) {
      told = await tell(guild, channel, rec, now);
      await tidy(guild, channel, rec, now);
      board = await keepBoard(guild, channel, now, { toBottom: told > 0 });
    }
    return { told, board, calendar: await syncCalendar(guild, rec, now) };
  } finally {
    busy.delete(guild.id);
  }
}

/** Once a minute: the website's events move on, the team's log hears of it, Discord follows. */
async function round(client, now = Date.now()) {
  if (!webStore().isLoaded()) return [];
  const { started, ended, dropped } = web().tick({ now });
  const { titleOf, rewardText, sumsOf, hasTask } = web();
  const { moment } = require('../web/limited');
  const lines = [
    ...started.map((ev) => `📅 Ruszyło: **${titleOf(ev)}**${hasTask(ev) ? ` – ${rewardText(ev)}` : ''}, do ${moment(ev.until)}`),
    ...ended.map((ev) => `📅 Koniec: **${titleOf(ev)}**${ev.kind === 'play' ? ` – grało ${sumsOf(ev).people}, nagrodę ma ${sumsOf(ev).done} (razem ${sumsOf(ev).hammers} 🔨)` : ''}`),
    ...dropped.map(({ event, why }) => `📅 Misja odwołana: **${titleOf(event)}** – ${why}`),
  ];
  const { guildOf, panelLog } = require('./website');
  for (const line of lines) {
    require('../web/activity').record(line, { source: 'bot' });
    await panelLog(line, { coin: true }).catch(() => null);
  }
  for (const guild of client?.guilds?.cache?.values?.() ?? [guildOf()].filter(Boolean)) await sync(guild, now).catch(warn(guild.name));
  return lines;
}

let known = null; // the client, once the bot is ready
let timer = null;
/** Something changed in the panel: Discord follows now, not in a minute. */
const soon = () => (known ? round(known).catch(warn('po zmianie w panelu')) : null);

hooks.on('ready', (client) => {
  if (!profile.launcher || timer) return;
  known = client;
  const look = () => round(client).catch(warn('zegar'));
  setTimeout(look, FIRST_LOOK_MS).unref?.();
  timer = setInterval(look, LOOK_MS);
  timer.unref?.();
});

module.exports = { KEY, ROLE_KEY, BANNERS, NEWS_DAYS, MAX_NEWS, bannerPath, boardPayload, boardItem, startPayload, endPayload, seasonPayload, wanted, syncCalendar, keepBoard, sync, round, soon };
