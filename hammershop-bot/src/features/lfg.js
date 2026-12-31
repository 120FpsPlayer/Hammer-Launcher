'use strict';

/**
 * #🎮 szukam-ekipy on the Hammer Launcher server (the owner, 31 December: „szukam ekipy”). The bot alone writes there:
 *
 *   • the menu card with „Szukam ekipy” – always the newest message of the channel (posted again under a new card, the old one goes);
 *   • a click opens a form (what they play, which version or server, how many people they look for, anything else) → a card of its own with
 *     „Dołączam” / „Rezygnuję”, the list of who joins, „Pokój głosowy” (the author's: a room for the group – src/features/voicerooms.js)
 *     and „Zakończ” (the author or the team).
 *
 * Whoever joins is told to the author in a thread under the card: the bot opens it with the first one, brings both in and writes one
 * line per person – once, also when somebody clicks there and back. That thread is where the group talks; the channel stays quiet.
 *
 * One open card per person. It closes by itself after OPEN_MS, or FULL_MS after the group is complete („Ekipa zebrana”); a day later it is
 * deleted with its thread. Everything typed goes through the chat's filter: no swearing, no links, no invites (the address of a Minecraft
 * server is fine in its own field – it is shown as plain text, not as a link).
 *
 * db.guild(id).lfg = [{ id, by, name, game, where, need (1–9), note, at, joined [user id], told [user id], message, thread?, room?, state: 'open' |
 *   'full' | 'over', fullAt?, overAt? }] – kept in db.json, so a restart changes nothing.
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { AttachmentBuilder, ButtonStyle, LabelBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, ThreadAutoArchiveDuration, escapeMarkdown } = require('discord.js');
const config = require('../lib/config');
const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { isStaff } = require('../lib/permissions');
const { ASSETS, COLORS, ce, e } = require('../lib/theme');
const { embed } = require('../lib/utils');
const { container, header, text, divider, gallery, btn, linkBtn, row, v2, channelUrl } = require('../lib/v2');
const { findBadWord, findLink, allowedDomains } = require('./chatfilter');

const KEY = 'lfg';
const HOUR = 3_600_000;
const OPEN_MS = 3 * HOUR;
const FULL_MS = 30 * 60_000;
const KEEP_MS = 24 * HOUR;
const AGAIN_MS = 2 * 60_000; // between two cards of one person
const MAX_OPEN = 50;
const LIMITS = Object.freeze({ game: 60, where: 60, note: 200 });
const NEED = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]);
const bannerPath = path.join(ASSETS, 'banners-launcher', 'events', 'lfg.jpg');
const BANNER = 'hammerlauncher-szukam-ekipy.jpg';

const list = (guildId) => {
  const g = db.guild(guildId);
  if (!Array.isArray(g.lfg)) g.lfg = [];
  return g.lfg;
};
const find = (guildId, id) => list(guildId).find((p) => p.id === id) ?? null;
const channelOf = (guild) => guild.channels.cache.get(db.channelId(guild.id, KEY) ?? '') ?? null;
const live = (p) => p.state !== 'over';
const stamp = (ms, style) => `<t:${Math.floor(ms / 1000)}:${style}>`;
const warn = (what) => (err) => {
  console.warn(`[szukam-ekipy] ${what}:`, err?.message ?? err);
  return null;
};
/** When the card closes by itself. */
const endOf = (p) => (p.state === 'full' ? Math.min(p.at + OPEN_MS, p.fullAt + FULL_MS) : p.at + OPEN_MS);

// ───────────── What people type ─────────────
const line = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
const INVITE = /discord(?:app)?\s*\.\s*(?:gg|com|io|me|li)|dsc\s*\.\s*gg|discord\s*gg/i;
/** Why a text cannot go on the card – Polish words, or null. address: it may name a Minecraft server (mc.example.pl:25565). */
function problemOf(value, { address = false } = {}) {
  if (!value) return null;
  if (findBadWord(value)) return 'bez przekleństw i obraźliwych słów';
  if (INVITE.test(value)) return 'bez zaproszeń na Discorda';
  // the bare host of a server is no link here – anything with a protocol, a path or www. still is
  const rest = address ? value.replace(/(?<![\w./@-])(?!www\.)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)+(?::\d{2,5})?(?![\w/:-])/gi, ' ') : value;
  return findLink(rest, { allowGifs: false, allowedDomains: allowedDomains() }) ? 'bez linków' : null;
}
const hasHost = (value) => /[a-z0-9-]+\.[a-z0-9-]+/i.test(value) && /[a-z]{2,}(?::\d+)?$/i.test(value.split(/\s/).find((w) => w.includes('.')) ?? '');

// ───────────── The cards ─────────────
function menuPayload(guild) {
  const E = (name) => e(guild, name);
  const c = container(COLORS.brand);
  c.addMediaGalleryComponents(gallery(`attachment://${BANNER}`));
  c.addTextDisplayComponents(
    text(
      '# 🎮 Szukasz ludzi do gry?\n' +
        'Napisz, w co gracie i ilu osób szukasz – inni dołączą jednym kliknięciem.\n' +
        `> ${E('pencil')} **1.** Kliknij **Szukam ekipy** i wypełnij krótki formularz\n` +
        `> ${E('group')} **2.** Kto kliknie **Dołączam**, trafia z Tobą do wątku pod kartą – tam się dogadacie\n` +
        `> 🔊 **3.** Chcecie pogadać? Pod kartą zrobisz **pokój głosowy** dla ekipy\n` +
        '-# Jedna karta na osobę. Znika sama po 3 godzinach albo gdy ekipa się zbierze. Piszemy kulturalnie, bez linków i zaproszeń.',
    ),
  );
  c.addActionRowComponents(row(btn('lfg:new', 'Szukam ekipy', '🎮', ButtonStyle.Primary)));
  return v2(c, { files: [new AttachmentBuilder(bannerPath, { name: BANNER, description: `${config.brand.name} – Szukam ekipy` })] });
}
/** The content.launcher.js item of the channel: the menu card. */
const menuItem = (guild) => ({ payload: menuPayload(guild) });

function cardPayload(guild, p, author = null) {
  const E = (name) => e(guild, name);
  const over = p.state === 'over';
  const full = p.state === 'full';
  const c = container(over ? COLORS.muted : full ? COLORS.success : COLORS.brand);
  const who = p.joined.map((id) => `<@${id}>`).join(', ');
  const complete = p.joined.length >= p.need;
  const title = over ? `### ${complete ? '✅ Ekipa zebrana' : '⌛ Zakończone'} – ${escapeMarkdown(p.game)}` : `## 🎮 ${escapeMarkdown(p.game)}`;
  header(
    c,
    `${title}\n<@${p.by}> szuka ekipy${over ? ` · ${stamp(p.at, 'f')}` : ''}\n` +
      `> ${E('pin')} **Gdzie:** ${hasHost(p.where) ? `\`${p.where.replace(/`/g, '')}\`` : escapeMarkdown(p.where)}\n` +
      `> ${E('group')} **Ekipa:** ${p.joined.length} z ${p.need}${full ? ' – **komplet!**' : over ? '' : ` – ${p.need - p.joined.length === 1 ? 'brakuje **jednej osoby**' : `brakuje **${p.need - p.joined.length}** osób`}`}`,
    author?.displayAvatarURL?.({ size: 128 }) ?? null,
  );
  const more = [];
  if (p.note) more.push(`> ${E('chat')} ${escapeMarkdown(p.note)}`);
  if (who) more.push(`> ${E('check')} **${over ? 'Grali' : 'Grają'}:** ${who}`);
  if (!over && p.room && guild.channels.cache.has(p.room)) more.push(`> 🔊 **Pokój głosowy:** <#${p.room}>`);
  if (more.length) c.addTextDisplayComponents(text(more.join('\n')));
  if (over) return v2(c);
  c.addTextDisplayComponents(text(`-# ${full ? `Ekipa zebrana! Karta zamknie się ${stamp(endOf(p), 'R')}.` : `Karta zamknie się sama ${stamp(endOf(p), 'R')}.`}${p.thread ? ' Dogadujecie się w wątku pod kartą.' : ''}`));
  c.addSeparatorComponents(divider());
  c.addActionRowComponents(
    row(
      btn(`lfg:join:${p.id}`, full ? 'Komplet' : 'Dołączam', full ? '🔒' : '🙋', ButtonStyle.Success).setDisabled(full),
      btn(`lfg:leave:${p.id}`, 'Rezygnuję', '🚪'),
      btn(`lfg:room:${p.id}`, 'Pokój głosowy', '🔊'),
      btn(`lfg:end:${p.id}`, 'Zakończ', ce(guild, 'x')),
    ),
  );
  return v2(c);
}

const authorOf = (guild, p) => guild.members.cache.get(p.by) ?? null;
async function redraw(guild, p) {
  const msg = await channelOf(guild)?.messages?.fetch(p.message).catch(() => null);
  if (!msg) return false;
  return msg.edit(cardPayload(guild, p, authorOf(guild, p))).then(() => true, (err) => (warn('karta')(err), false));
}
/** The menu card is the newest message again: a fresh one, then the old one goes. */
async function menuToBottom(guild) {
  const channel = channelOf(guild);
  const build = db.build(guild.id);
  if (!channel?.messages || !build) return null;
  const old = (build.posts?.[KEY] ?? []).find((x) => x.type === 'card');
  const payload = menuPayload(guild);
  const sent = await channel.send(payload).catch(warn('karta z przyciskiem'));
  if (!sent) return null;
  db.setBuild(guild.id, { ...db.build(guild.id), posts: { ...(db.build(guild.id).posts ?? {}), [KEY]: [{ type: 'card', id: sent.id, hash: require('../builder/executor').cardHash(payload) }] } });
  if (old) await channel.messages.fetch(old.id).then((m) => m.delete()).catch(() => null);
  return sent;
}

// ───────────── The form ─────────────
const say = (interaction, color, words, more = {}) => {
  const answer = { embeds: [embed(color).setDescription(words)], ...more };
  return interaction.deferred || interaction.replied ? interaction.editReply(answer) : interaction.reply({ ...answer, flags: MessageFlags.Ephemeral });
};
/** Why this person cannot put up a card now – Polish words, or null. */
function refusal(guild, member, now = Date.now()) {
  const mine = list(guild.id).filter((p) => p.by === member.id);
  const open = mine.find(live);
  if (open) return `Masz już kartę: **${escapeMarkdown(open.game)}**${open.message ? ` – [zobacz ją](${channelUrl(guild.id, db.channelId(guild.id, KEY))}/${open.message})` : ''}. Zakończ ją, a potem dodaj nową.`;
  if (mine.some((p) => now - p.at < AGAIN_MS)) return 'Chwila – nową kartę możesz dodać za dwie minuty.';
  if (list(guild.id).filter(live).length >= MAX_OPEN) return 'Na kanale jest teraz za dużo kart – spróbuj za chwilę.';
  return null;
}
function form() {
  const field = (id, label, hint, max, { required = true, style = TextInputStyle.Short } = {}) =>
    new LabelBuilder().setLabel(label).setTextInputComponent(new TextInputBuilder().setCustomId(id).setStyle(style).setPlaceholder(hint).setMaxLength(max).setRequired(required));
  return new ModalBuilder()
    .setCustomId('lfg:new')
    .setTitle('Szukam ekipy')
    .addLabelComponents(
      field('game', 'W co gracie?', 'np. Bedwars, survival, budowanie bazy', LIMITS.game),
      field('where', 'Wersja albo serwer', 'np. 1.21.4 albo mc.hypixel.net', LIMITS.where),
      new LabelBuilder().setLabel('Ilu osób szukasz?').setStringSelectMenuComponent(new StringSelectMenuBuilder().setCustomId('need').setPlaceholder('Wybierz').setRequired(true).addOptions(NEED.map((n) => ({ label: `${n} ${n === 1 ? 'osoba' : n < 5 ? 'osoby' : 'osób'}`, value: String(n), default: n === 3 })))),
      field('note', 'Coś jeszcze? (możesz pominąć)', 'np. gramy na luzie, od 18:00, najlepiej z mikrofonem', LIMITS.note, { required: false, style: TextInputStyle.Paragraph }),
    );
}

async function onForm(interaction, action) {
  if (action !== 'new') return null;
  const { guild, member } = interaction;
  const read = (id) => {
    try {
      return line(interaction.fields.getTextInputValue(id));
    } catch {
      return '';
    }
  };
  const p = { game: read('game').slice(0, LIMITS.game), where: read('where').slice(0, LIMITS.where), note: read('note').slice(0, LIMITS.note), need: Number(interaction.fields.getStringSelectValues('need')[0]) };
  if (!p.game || !p.where || !NEED.includes(p.need)) return say(interaction, COLORS.warning, '✋ Wpisz, w co gracie, gdzie i ilu osób szukasz.');
  for (const [key, name] of [['game', 'W co gracie'], ['where', 'Wersja albo serwer'], ['note', 'Coś jeszcze']]) {
    const why = problemOf(p[key], { address: key === 'where' });
    if (why) return say(interaction, COLORS.warning, `✋ **${name}:** ${why}. Kliknij **Szukam ekipy** i napisz to inaczej.`);
  }
  const why = refusal(guild, member);
  if (why) return say(interaction, COLORS.warning, `✋ ${why}`);
  const channel = channelOf(guild);
  if (!channel?.messages) return say(interaction, COLORS.danger, '❌ Nie ma teraz kanału na karty – daj znać zespołowi.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  const post = { id: crypto.randomBytes(4).toString('hex'), by: member.id, name: member.displayName ?? '', ...p, at: Date.now(), joined: [], told: [], message: null, state: 'open' };
  list(guild.id).push(post); // (before anything is sent: a second form at the same moment finds it)
  const sent = await channel.send(cardPayload(guild, post, member)).catch(warn('nowa karta'));
  if (!sent) {
    db.guild(guild.id).lfg = list(guild.id).filter((x) => x !== post);
    return say(interaction, COLORS.danger, '❌ Discord nie przyjął karty – spróbuj za chwilę.');
  }
  post.message = sent.id;
  db.save();
  await menuToBottom(guild);
  return say(interaction, COLORS.success, `🎮 Gotowe! Twoja karta jest na <#${channel.id}>. Gdy ktoś dołączy, bot napisze Ci w wątku pod nią.`);
}

// ───────────── The buttons ─────────────
/** The author hears of a new one – in the thread under the card, once per person. */
async function tellAuthor(guild, p, userId) {
  if (p.told.includes(userId)) return;
  p.told.push(userId);
  db.save();
  try {
    let thread = p.thread ? guild.channels.cache.get(p.thread) ?? (await guild.channels.fetch(p.thread).catch(() => null)) : null;
    if (!thread) {
      const msg = await channelOf(guild).messages.fetch(p.message);
      thread = await msg.startThread({ name: `🎮 ${p.game}`.slice(0, 100), autoArchiveDuration: ThreadAutoArchiveDuration.OneDay, reason: 'Szukam ekipy' });
      p.thread = thread.id;
      db.save();
    }
    const left = p.need - p.joined.length;
    await thread.send({ content: `🙋 <@${userId}> dołącza do ekipy <@${p.by}>! ${left > 0 ? `Brakuje jeszcze: **${left}**.` : '**Komplet** – możecie grać!'}${p.told.length === 1 ? '\n-# Dogadajcie się tutaj. Pokój głosowy zrobi autor karty przyciskiem „Pokój głosowy”.' : ''}`, allowedMentions: { users: [p.by, userId] } });
  } catch (err) {
    // no thread (a right is missing): by DM, and if those are closed the card still shows who joined
    warn('wątek')(err);
    const author = await guild.members.fetch(p.by).catch(() => null);
    await author?.send({ content: `🙋 Ktoś dołączył do Twojej ekipy (**${escapeMarkdown(p.game)}**) na serwerze ${escapeMarkdown(guild.name)}: <@${userId}>\n${channelUrl(guild.id, db.channelId(guild.id, KEY))}/${p.message}`, allowedMentions: { parse: [] } }).catch(() => null);
  }
}

async function finish(guild, p, now = Date.now()) {
  Object.assign(p, { state: 'over', overAt: now });
  db.save();
  await redraw(guild, p);
}

const queue = new Map(); // card id → the click that is being done: two clicks at once must not both take the last place
const inTurn = (id, fn) => {
  const next = (queue.get(id) ?? Promise.resolve()).catch(() => null).then(fn);
  queue.set(id, next);
  return next.finally(() => queue.get(id) === next && queue.delete(id));
};

async function onButton(interaction, action, [id] = []) {
  const { guild, member } = interaction;
  if (action === 'new') {
    const why = refusal(guild, member);
    return why ? say(interaction, COLORS.warning, `✋ ${why}`) : interaction.showModal(form());
  }
  const p = find(guild.id, id);
  if (!p || !live(p)) return say(interaction, COLORS.muted, '⌛ Ta ekipa już się zebrała albo karta jest zakończona. Dodaj swoją – przycisk **Szukam ekipy** jest na dole kanału.');
  if (action === 'join' || action === 'leave') return inTurn(p.id, () => (action === 'join' ? join(interaction, p) : leave(interaction, p)));
  if (action === 'room') return room(interaction, p);
  if (action !== 'end') return null;
  if (p.by !== member.id && !isStaff(member)) return say(interaction, COLORS.warning, '🔒 Zakończyć może tylko autor karty.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  await finish(guild, p);
  return say(interaction, COLORS.success, '✅ Karta zakończona – udanej gry!');
}
async function join(interaction, p) {
  const { guild, member } = interaction;
  if (p.by === member.id) return say(interaction, COLORS.warning, '🙃 To Twoja ekipa – już w niej jesteś.');
  if (p.joined.includes(member.id)) return say(interaction, COLORS.success, `✅ Jesteś już w tej ekipie.${p.thread ? ` Piszcie w <#${p.thread}>.` : ''}`);
  if (!live(p) || p.joined.length >= p.need) return say(interaction, COLORS.warning, '🔒 Komplet – ta ekipa ma już wszystkich. Dodaj swoją kartę przyciskiem **Szukam ekipy**.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  p.joined.push(member.id);
  if (p.joined.length >= p.need) Object.assign(p, { state: 'full', fullAt: Date.now() });
  db.save();
  await tellAuthor(guild, p, member.id);
  await redraw(guild, p);
  return say(interaction, COLORS.success, `🙋 Dołączasz do ekipy <@${p.by}>!${p.thread ? ` Piszcie w <#${p.thread}>.` : ''}`);
}
async function leave(interaction, p) {
  const { guild, member } = interaction;
  if (!p.joined.includes(member.id)) return say(interaction, COLORS.muted, p.by === member.id ? '🙃 To Twoja karta – zamkniesz ją przyciskiem **Zakończ**.' : 'Nie ma Cię w tej ekipie.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  p.joined = p.joined.filter((id) => id !== member.id);
  if (p.state === 'full') {
    p.state = 'open';
    delete p.fullAt;
  }
  db.save();
  await redraw(guild, p);
  return say(interaction, COLORS.muted, '🚪 Zrezygnowano – miejsce jest znowu wolne.');
}
async function room(interaction, p) {
  const { guild, member } = interaction;
  const has = p.room && guild.channels.cache.has(p.room);
  if (p.by !== member.id) return say(interaction, has ? COLORS.success : COLORS.warning, has ? `🔊 Pokój ekipy: <#${p.room}>` : '🔒 Pokój głosowy może zrobić tylko autor karty.');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => null);
  if (!has) {
    // everybody of the group fits, and the author
    const limit = [2, 3, 4, 5, 8, 10].find((n) => n >= p.need + 1) ?? 10;
    const { channel, reason } = await require('./voicerooms').open(member, { waiting: true, limit });
    if (!channel) return say(interaction, COLORS.warning, `✋ ${reason}`);
    p.room = channel.id;
    db.save();
    await redraw(guild, p);
    const thread = p.thread ? guild.channels.cache.get(p.thread) : null;
    await thread?.send({ content: `🔊 Pokój głosowy ekipy: <#${channel.id}>`, allowedMentions: { parse: [] } }).catch(() => null);
  }
  return say(interaction, COLORS.success, `🔊 Pokój głosowy jest gotowy: <#${p.room}>. Wejdźcie w ciągu 10 minut – pusty znika sam.`, { components: [row(linkBtn(channelUrl(guild.id, p.room), 'Wejdź do pokoju', '🔊'))] });
}

// ───────────── The clock ─────────────
/** Cards whose time is over close, old ones go with their threads, the menu card is there. → { closed, removed } */
async function round(guild, now = Date.now()) {
  const done = { closed: 0, removed: 0 };
  const channel = channelOf(guild);
  if (!channel?.messages) return done;
  for (const p of [...list(guild.id)]) {
    if (live(p)) {
      if (now < endOf(p)) continue;
      await inTurn(p.id, () => finish(guild, p, now));
      done.closed += 1;
      continue;
    }
    if (now - (p.overAt ?? 0) < KEEP_MS) continue;
    const thread = p.thread ? guild.channels.cache.get(p.thread) ?? (await guild.channels.fetch(p.thread).catch(() => null)) : null;
    if (thread) await thread.delete('Szukam ekipy – karta wygasła').catch(() => null);
    const msg = await channel.messages.fetch(p.message).catch((err) => (err?.code === 10008 ? 'gone' : null));
    if (!msg || (msg !== 'gone' && !(await msg.delete().then(() => true, (err) => err?.code === 10008)))) continue; // the next look tries again
    db.guild(guild.id).lfg = list(guild.id).filter((x) => x !== p);
    db.save();
    done.removed += 1;
  }
  // the menu card was deleted by hand, or its words changed with a new version of the bot
  const entry = (db.build(guild.id)?.posts?.[KEY] ?? []).find((x) => x.type === 'card');
  if (entry) {
    const card = await channel.messages.fetch(entry.id).catch((err) => (err?.code === 10008 ? null : undefined));
    const payload = menuPayload(guild);
    const hash = require('../builder/executor').cardHash(payload);
    if (card === null) await menuToBottom(guild);
    else if (card && entry.hash !== hash && (await card.edit({ ...payload, attachments: [] }).then(() => true, warn('karta z przyciskiem')))) db.setBuild(guild.id, { ...db.build(guild.id), posts: { ...(db.build(guild.id).posts ?? {}), [KEY]: [{ ...entry, hash }] } });
  }
  return done;
}

hooks.route('lfg', { button: onButton, modal: onForm });
hooks.every(
  'lfg',
  60_000,
  async (client) => {
    if (!profile.launcher) return;
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (guild.available === false || !db.build(guild.id) || require('../builder/session').running.has(guild.id)) continue;
      await round(guild).catch(warn(guild.name));
    }
  },
  40_000,
);

module.exports = { KEY, OPEN_MS, FULL_MS, KEEP_MS, AGAIN_MS, MAX_OPEN, LIMITS, bannerPath, list, problemOf, menuPayload, menuItem, menuToBottom, cardPayload, form, onForm, onButton, round };
